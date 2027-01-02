package pl.fbcontrol.muzyka;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

/**
 * Telewizor Samsung z własną aplikacją FBC Muzyka (tv/samsung). Jedno dotknięcie: budzi telewizor, uruchamia na nim Muzykę
 * (albo wyciąga ją na wierzch) i trzyma stałe połączenie. Gniazda są surowe, bo Android nie pozwala aplikacjom na zwykłe http. Bez klas Androida.
 *
 * Dwie drogi rozmowy. Zwykła to łącznik (internet, zaszyfrowane, ten sam co w zdalnie.js): telewizor o nic wtedy nie pyta, bo po domowej sieci
 * idzie tylko budzenie i „uruchom aplikację”. Zapasowa to kanał telewizora ws://telewizor:8001, przy którym Samsung potrafi zapytać „Zezwolić?”;
 * używamy jej, gdy telewizor nie ma jeszcze klucza łącznika albo nie ma internetu.
 */
final class RzutSamsung extends Rzut {
    static final String APLIKACJA = "FBCmuzyka1.Muzyka", KANAL = "pl.fbcontrol.muzyka", PRZEDROSTEK = "samsung:";
    static int PORT = 8001, PORT_POBUDKI = 9;
    static String SERWER = "wss://muzyka-lacznik.jarzynskimaciej.workers.dev/p/";
    /** {pokój, klucz} łącznika od strony odtwarzacza (Most pamięta je między uruchomieniami); null = jeszcze ich nie znamy. */
    static volatile String[] KLUCZ;
    private static final double EKRAN = 2.7;           // od tej wersji ekran na telewizorze słucha poleceń przez łącznik
    private static final class Koniec extends Exception { Koniec(String p) { super(p); } }

    private final Sluchacz s;
    private final long max;
    private final String mac;                          // do budzenia; bierzemy go z identyfikatora telewizora
    private final ExecutorService pisarz = Executors.newSingleThreadExecutor();
    private final Object sen = new Object();
    private final List<Object[]> zalegle = new ArrayList<Object[]>();
    private volatile String ip, tvId, koniec, bib = "", wersja = "";
    private volatile boolean stop, przezNas, budzik, uruchamiaj, jestem, kiedys, dolaczony, noc, przezKanal;
    private volatile Kanal g;
    private volatile long slyszano, uruchomiono, widac, start, znikl, wstal;
    private int bezNetu;

    /** uruchom = false: tylko dołącz, jeśli Muzyka już działa na telewizorze. */
    RzutSamsung(String ip, String id, boolean uruchom, long max, Sluchacz s) {
        super(ip, 0, null, max, s);
        this.ip = ip; this.mac = id != null && id.startsWith(PRZEDROSTEK) ? id.substring(PRZEDROSTEK.length()) : ""; this.uruchamiaj = uruchom; this.max = max; this.s = s;
    }
    @Override String sesja() { return "samsung"; }
    @Override String ip() { return ip; }
    @Override int port() { return 0; }
    @Override boolean polaczony() { return tvId != null; }
    private static long teraz() { return System.nanoTime() / 1000000L; }

    // ------------------------------------------------------------------ http na telewizorze
    /** {kod, treść}; kod 0 = nie odpowiada. */
    static String[] http(String metoda, String ip, String sciezka, int ms) { return http(metoda, ip, sciezka, ms, ms); }
    private static String[] http(String metoda, String ip, String sciezka, int ms, int czekaj) {
        Socket x = new Socket();
        try {
            x.connect(new InetSocketAddress(ip, PORT), ms); x.setSoTimeout(czekaj);
            x.getOutputStream().write((metoda + " " + sciezka + " HTTP/1.1\r\nHost: " + ip + ":" + PORT + "\r\nConnection: close\r\nContent-Length: 0\r\n\r\n").getBytes("UTF-8"));
            InputStream in = x.getInputStream(); ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192];
            for (int n; o.size() < 1 << 20; ) {
                try { n = in.read(b); } catch (IOException e) { if (o.size() == 0) throw e; break; }
                if (n <= 0) break;
                o.write(b, 0, n);
                String t = o.toString("UTF-8"); int k = t.indexOf("\r\n\r\n"), d = t.toLowerCase().indexOf("content-length:");      // telewizor nie zawsze zamyka połączenie
                if (k > 0 && d > 0 && d < k && o.size() - k - 4 >= Integer.parseInt(t.substring(d + 15, t.indexOf("\r\n", d)).trim())) break;
            }
            String t = o.toString("UTF-8"); int k = t.indexOf("\r\n\r\n");
            return new String[]{ t.split(" ")[1], k < 0 ? "" : t.substring(k + 4) };
        } catch (Exception e) { return new String[]{ "0", "" }; }
        finally { try { x.close(); } catch (IOException e) { /* nic */ } }
    }
    /** Opis telewizora albo null, gdy to nie Samsung lub nie odpowiada. */
    static JSONObject opis(String ip, int ms) {
        String[] o = http("GET", ip, "/api/v2/", ms); int a = o[1].indexOf('{'), b = o[1].lastIndexOf('}');
        try { return a < 0 || b < a ? null : new JSONObject(o[1].substring(a, b + 1)).optJSONObject("device"); } catch (JSONException e) { return null; }
    }
    static String id(JSONObject d) { return PRZEDROSTEK + d.optString("wifiMac").toLowerCase(); }
    /** Przy nieznanym telefonie telewizor może tu zapytać „Smart Device… Zezwól?” i trzymać odpowiedź do 30 s. Czekamy na nią, bo każde ponowienie to następne okienko (zdjęcie od Macieja, 02.01.2027). */
    private int uruchom() {
        final boolean[] juz = { false }; final long od = teraz();
        Thread p = new Thread(new Runnable() { @Override public void run() {
            try { Thread.sleep(teraz() - wstal < 40000 ? 9000 : 3500); } catch (InterruptedException e) { return; }
            if (!juz[0] && !stop && tvId == null) s.info("Jeśli telewizor pyta o pozwolenie, wybierz na nim „Zezwól”. Zapamięta ten telefon.");
        } }, "podpowiedz"); p.start();
        try { return Integer.parseInt(http("POST", ip, "/api/v2/applications/" + APLIKACJA, 5000, 35000)[0].trim()); } catch (NumberFormatException e) { return 0; }
        finally { juz[0] = true; p.interrupt(); if (teraz() - od > 5000) s.log("telewizor odpowiedział po " + (teraz() - od) / 1000 + " s"); }
    }

    // ------------------------------------------------------------------ budzenie
    private void pobudka() { pobudka(mac); for (String m : MACI) if (!m.equals(mac)) pobudka(m); }
    /** Adresy kart, które podała sama aplikacja na telewizorze (po kablu śpi z inną niż w swoim opisie). */
    private static final java.util.Set<String> MACI = new java.util.concurrent.CopyOnWriteArraySet<String>();
    private void pobudka(String mac) {
        String[] h = mac.split(":"); if (h.length != 6) return;
        byte[] p = new byte[102]; for (int i = 0; i < 6; i++) p[i] = (byte) 255;
        for (int i = 6; i < 102; i++) p[i] = (byte) Integer.parseInt(h[i % 6], 16);
        List<InetAddress> cele = new ArrayList<InetAddress>();
        try {
            cele.add(InetAddress.getByName(ip)); cele.add(InetAddress.getByName("255.255.255.255"));
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) if (n.isUp() && !n.isLoopback()) for (InterfaceAddress a : n.getInterfaceAddresses()) if (a.getBroadcast() != null) cele.add(a.getBroadcast());
        } catch (Exception e) { /* zostają te, które są */ }
        DatagramSocket u = null;
        try { u = new DatagramSocket(); u.setBroadcast(true); for (InetAddress c : cele) try { u.send(new DatagramPacket(p, p.length, c, PORT_POBUDKI)); } catch (IOException e) { /* ta droga nie działa */ } }
        catch (Exception e) { s.log("pobudka: " + e); }
        finally { if (u != null) u.close(); }
    }
    /** Budzi telewizor, jeśli śpi. true: można się łączyć. */
    private boolean wlacz() {
        long od = teraz(); int nr = 0;
        while (!stop && teraz() - od < 50000) {
            JSONObject d = opis(ip, 1500);
            if (d != null && !"standby".equalsIgnoreCase(d.optString("PowerState"))) { if (nr > 0) { wstal = teraz(); spij(1200); } return true; }
            if (nr++ == 0) { s.info("Włączam telewizor…"); s.log("budzę " + mac); }
            pobudka();
            if (nr % 5 == 0) { String[] a = s.nowyAdres(); if (a != null) ip = a[0]; }
            spij(1200);
        }
        return false;
    }

    // ------------------------------------------------------------------ pętla
    private void spij(long ms) { synchronized (sen) { if (!budzik && !stop) try { sen.wait(ms); } catch (InterruptedException e) { /* dalej */ } budzik = false; } }
    @Override void obudz() { synchronized (sen) { budzik = tvId == null; sen.notifyAll(); } }
    @Override void przywolaj() {
        if (tvId != null) wTle(new Runnable() { @Override public void run() { s.log("na wierzch: " + uruchom()); } });
        else { uruchamiaj = true; uruchomiono = 0; obudz(); }
    }
    @Override public void run() {
        String powod;
        try { powod = petla(); } catch (Throwable t) { powod = "nie połączył się przez błąd w aplikacji"; s.log("BŁĄD: " + t); Awaria.zapisz(Thread.currentThread(), t); }      // jeden błąd nie może zamknąć całej Muzyki
        zamknij();
        pisarz.shutdown();
        s.koniec(przezNas, przezNas ? "zatrzymano" : powod);
    }
    private String petla() {
        long dobrze = teraz(); int proba = 0; String powod = null;
        while (!stop) {
            boolean lacznik = KLUCZ != null && !przezKanal;
            try {
                if (lacznik) sluchajLacznika();
                else {
                    if (uruchamiaj && !wlacz()) { if (stop) break; if (!kiedys) { powod = "się nie włączył"; break; } uruchamiaj = false; s.info("Telewizor się nie włączył."); }
                    sluchaj();
                }
            } catch (Koniec k) { if (kiedys && "się nie włączył".equals(k.getMessage())) { uruchamiaj = false; s.info("Telewizor się nie włączył."); } else { powod = k.getMessage(); break; } }
            catch (Exception e) { if (!stop) s.log((lacznik ? "łącznik: " : "kanał: ") + e.getMessage()); }
            if (lacznik && !kiedys && bezNetu >= 2 && !przezKanal) { przezKanal = true; proba = 0; s.log("łącznik nie działa, łączę się po domowej sieci"); }
            zamknij();
            if (tvId != null) { dobrze = teraz(); proba = 0; tvId = null; }
            if (stop) break;
            if (dolaczony) { dolaczony = false; s.zerwano(); }
            if (!kiedys && proba >= 5) { powod = "nie odpowiada"; break; }
            if (teraz() - dobrze > max) { powod = "zgubiony"; break; }
            proba++;
            spij(Math.min(10000, 500L << Math.min(5, proba - 1)));
            if (!stop && proba % 4 == 0) { String[] a = s.nowyAdres(); if (a != null) ip = a[0]; }
        }
        return powod;
    }
    private void zamknij() { Kanal x = g; g = null; if (x != null) x.zamknij(); }

    private void sluchaj() throws Exception {
        final Kanal x = g = new Domowy(new Gniazdo(ip, PORT, false, "/api/v2/channels/" + KANAL + "?name=TXV6eWthIHcgdGVsZWZvbmll", 5000));     // „Muzyka w telefonie”
        if (stop) throw new IOException("zatrzymano");
        start = slyszano = teraz(); znikl = 0; jestem = false; koniec = null;
        Thread zegar = new Thread(new Runnable() { @Override public void run() {
            boolean pytano = false; long puls = teraz(); int glucho = 0;
            while (!stop && g == x) {
                try { Thread.sleep(300); } catch (InterruptedException e) { return; }
                if (stop || g != x) return;
                long t = teraz();
                if (!jestem) {
                    if (!pytano && t - start > (t - wstal < 40000 ? 15000 : 2500)) {      // tuż po włączeniu telewizor długo milczy, a o nic nie pyta
                         pytano = true; s.info("Jeśli telewizor pyta o pozwolenie, wybierz na nim „Zezwól”. Potem nie będzie już pytał."); }
                    if (t - start > 40000) { x.zamknij(); return; }
                } else if (tvId == null) {                 // kanał jest, ale Muzyka na telewizorze się nie odezwała
                    if (uruchamiaj) {
                        if (t - uruchomiono > 9000 && t - start > 900) {
                            uruchomiono = t; int k = uruchom(); s.log("uruchamiam Muzykę na telewizorze: " + k);
                            glucho = k == 0 ? glucho + 1 : 0;
                            if (glucho >= 2) { x.zamknij(); return; }     // telewizor nie słucha (zgasł): od nowa, z budzeniem
                            if (k == 404 && t - start < 60000) uruchomiono = t - 6000;     // tuż po włączeniu telewizor jeszcze nie zna swoich aplikacji
                            else if (k == 404) { koniec = "nie ma jeszcze aplikacji Muzyka. Wgraj ją raz programem Muzyka na laptopie"; x.zamknij(); return; }
                        }
                        if (t - start > 90000) { koniec = "nie uruchomił Muzyki"; x.zamknij(); return; }
                    } else if (t - Math.max(start, znikl) > 4000) { koniec = "zamknięty na telewizorze"; x.zamknij(); return; }
                } else if (t - slyszano > 16000) { x.zamknij(); return; }
                else if (t - puls > 5000) { puls = t; nadaj(json("puls")); }
            }
        } }, "samsung-zegar");
        zegar.start();
        try {
            while (!stop) {
                JSONObject m; try { m = new JSONObject(((Domowy) x).czytaj()); } catch (JSONException e) { continue; }
                String z = m.optString("event"), od = m.optString("from");
                if (z.equals("ms.channel.connect")) { jestem = true; start = teraz(); nadaj(json("czesc")); }
                else if (z.equals("ms.channel.unauthorized")) throw new Koniec("nie pozwolił się połączyć. Dotknij jeszcze raz i wybierz na nim „Zezwól”");
                else if (z.equals("ms.channel.timeOut")) throw new IOException("nikt nie odpowiedział na pytanie telewizora");
                else if (z.equals("ms.channel.clientDisconnect")) { JSONObject d = m.optJSONObject("data"); if (tvId != null && d != null && tvId.equals(d.optString("id"))) { tvId = null; znikl = teraz(); s.log("Muzyka na telewizorze zniknęła"); } }
                else if (z.equals("fbc.od")) { JSONObject d = m.optJSONObject("data"); if (d != null) odbierz(d, od); }
            }
        } catch (IOException e) { if (koniec != null) throw new Koniec(koniec); throw e; }
        finally { zegar.interrupt(); }
    }
    private static double ekran(String w) { try { return Double.parseDouble(w); } catch (NumberFormatException e) { return 1; } }

    // ------------------------------------------------------------------ łącznik: rozmowa przez internet, telewizor o nic nie pyta
    private void sluchajLacznika() throws Exception {
        final Internet x; bezNetu++; g = x = new Internet(KLUCZ); bezNetu = 0;
        if (stop) throw new IOException("zatrzymano");
        start = slyszano = teraz(); znikl = widac = 0; koniec = null;
        Thread zegar = new Thread(new Runnable() { @Override public void run() {
            long czesc = 0, puls = teraz(), pytano = 0, rozruch = 0; boolean spi = false;
            while (!stop && g == x) {
                long t = teraz();
                try {
                    if (pytano > 0 && x.odzew >= pytano) pytano = 0;
                    if (pytano > 0 && t - pytano > 8000) { x.zamknij(); return; }              // łącze zerwane: od nowa
                    if (pytano == 0 && t - x.odzew > 25000) { pytano = t; x.sprawdz(); }
                    if (tvId == null) {
                        if (x.jest) { x.jest = false; czesc = 0; }                              // telewizor właśnie wszedł
                        if (t - czesc > (spi && !uruchamiaj ? 15000 : t - start < 3000 ? 600 : 1500)) { czesc = t; nadaj(json("czesc")); }
                        if (uruchamiaj) {
                            if (rozruch == 0 && t - start > 1200) { rozruch = t; spi = false; rozruch(x); }
                            boolean stary = x.stary > 0 && t - x.stary > 3000, gluchy = widac > 0 && t - widac > 20000 || uruchomiono > 0 && t - uruchomiono > 60000;      // stary ekran albo bez klucza: raz kanałem po domowej sieci
                            if (stary || gluchy) { s.log("telewizor nie słucha łącznika" + (stary ? " (stary ekran)" : "")); przezKanal = true; x.zamknij(); return; }
                            if (koniec != null || rozruch > 0 && t - rozruch > 150000) { if (koniec == null) koniec = "nie uruchomił Muzyki"; x.zamknij(); return; }
                        } else if (spi) { if (t - znikl > max) { koniec = "zgubiony"; x.zamknij(); return; } }      // telewizor śpi: czekamy, a „graj” go obudzi
                        else if (t - Math.max(start, znikl) > (znikl > 0 ? 9000 : 5000)) {
                            JSONObject d = znikl > 0 ? opis(ip, 1500) : null;
                            if (znikl > 0 && (d == null || "standby".equalsIgnoreCase(d.optString("PowerState")))) spi = true;
                            else { koniec = "zamknięty na telewizorze"; x.zamknij(); return; }
                        }
                    } else {
                        if (t - slyszano > 50000 || x.wyszedl > 0 && t - x.wyszedl > 5000) { x.wyszedl = 0; tvId = null; znikl = t; czesc = rozruch = uruchomiono = widac = 0; s.log("Muzyka na telewizorze zniknęła"); if (dolaczony) { dolaczony = false; s.zerwano(); } }
                        else if (t - puls > 20000) { puls = t; nadaj(json("puls")); }
                    }
                    Thread.sleep(200);
                } catch (InterruptedException e) { return; }
                catch (Exception e) { s.log("łącznik: " + e); x.zamknij(); return; }
            }
        } }, "lacznik-zegar");
        zegar.start();
        try {
            while (!stop) { String[] m = x.odbierz(); odbierz(new JSONObject(m[1]), m[0]); }
        } catch (IOException e) { if (koniec != null) throw new Koniec(koniec); throw e; }
        finally { zegar.interrupt(); }
    }
    /** Włącza telewizor i Muzykę na nim; resztę mówi już łącznik. */
    private void rozruch(final Internet x) {
        new Thread(new Runnable() { @Override public void run() {
            try {
                if (!wlacz()) { if (g == x && tvId == null) { koniec = "się nie włączył"; x.zamknij(); } return; }
                long od = teraz(); int cisza = 0, odmowy = 0;
                while (!stop && g == x && tvId == null && uruchamiaj) {
                    int k = uruchom(); s.log("uruchamiam Muzykę na telewizorze: " + k); cisza = k == 0 ? cisza + 1 : 0;
                    if (k == 200) { if (uruchomiono == 0) { uruchomiono = teraz(); s.info("Uruchamiam Muzykę na telewizorze…"); } if (widac == 0 && http("GET", ip, "/api/v2/applications/" + APLIKACJA, 4000)[1].replace(" ", "").contains("\"visible\":true")) widac = teraz(); }
                    else if (k == 401 || k == 403) {       // telewizor pyta człowieka albo odmówił: nie ponawiamy co chwilę
                        if (++odmowy >= 3) { koniec = "nie pozwolił się połączyć. W jego ustawieniach połączeń zmień ten telefon na „Zezwól”"; x.zamknij(); return; }
                        s.info("Na telewizorze wybierz „Zezwól”. Zapamięta ten telefon.");
                        for (int i = 0; i < 100 && !stop && g == x && tvId == null; i++) Thread.sleep(200);
                        continue;
                    }
                    else if (k == 404 && teraz() - od > 60000) { koniec = "nie ma jeszcze aplikacji Muzyka. Wgraj ją raz programem Muzyka na laptopie"; x.zamknij(); return; }
                    else if (cisza >= 3) { cisza = 0; if (!wlacz()) { koniec = "się nie włączył"; x.zamknij(); return; } }
                    for (int i = 0; i < (k == 200 ? 30 : 15) && !stop && g == x && tvId == null; i++) Thread.sleep(200);
                }
            } catch (InterruptedException e) { /* koniec */ }
            catch (Exception e) { s.log("rozruch: " + e); }
        } }, "rozruch").start();
    }

    private interface Kanal { void pisz(JSONObject d, String komu) throws Exception; void zamknij(); }
    /** Kanał telewizora w domowej sieci. */
    private static final class Domowy implements Kanal {
        private final Gniazdo x; Domowy(Gniazdo x) { this.x = x; }
        String czytaj() throws IOException { return x.czytaj(); }
        @Override public void pisz(JSONObject d, String komu) throws Exception { x.pisz(new JSONObject().put("method", "ms.channel.emit").put("params", new JSONObject().put("event", "fbc.do").put("to", komu == null ? "broadcast" : komu).put("data", d)).toString()); }
        @Override public void zamknij() { x.zamknij(); }
    }
    /** Łącznik (lacznik/worker.js). Te same wiadomości co w kanale telewizora, w kopercie {t:'tv'} / {t:'tvo'}. */
    private final class Internet implements Kanal {
        private static final int NAJWIECEJ = 40000;
        private final Gniazdo x; private final Szyfr szyfr; private final String ja = "apk" + Szyfr.los(9) + "." + Szyfr.los(6);
        private volatile String znak = "";             // bez niego telewizor nie przyjmie polecenia (chroni przed powtórzeniem starych wiadomości)
        volatile long odzew = teraz(), wyszedl, stary; volatile boolean jest;
        Internet(String[] k) throws IOException {
            java.net.URI u = java.net.URI.create(SERWER + k[0]); boolean tls = "wss".equals(u.getScheme());
            szyfr = new Szyfr(k[1]); x = new Gniazdo(u.getHost(), u.getPort() > 0 ? u.getPort() : tls ? 443 : 80, tls, u.getPath(), 10000);
        }
        /** {od kogo, treść} następnej wiadomości z telewizora. */
        String[] odbierz() throws IOException, JSONException {
            while (true) {
                String t = x.czytaj(); odzew = teraz();
                if (t.equals("!")) continue;
                if (t.equals("-")) { if (tvId != null) { wyszedl = odzew; nadaj(json("puls")); } continue; }      // ktoś wyszedł: może telewizor
                String j = szyfr.otworz(t); if (j == null) continue;
                JSONObject m; try { m = new JSONObject(j); } catch (JSONException e) { continue; }
                String typ = m.optString("t");
                if (typ.equals("jestem")) jest = true;
                else if (typ.equals("stan")) { JSONObject o = m.optJSONObject("s"); if (o != null && "tv".equals(o.optString("kind"))) { if (ekran(m.optString("w", "1")) >= EKRAN) jest = true; else if (stary == 0) stary = odzew; } }
                else if (typ.equals("tvo")) {
                    String kto = m.optString("do"); JSONObject d = m.optJSONObject("d");
                    if (d == null || !kto.equals(ja) && !kto.equals("*")) continue;
                    String od = m.optString("i"); if (tvId == null && !d.optString("t").equals("stan")) continue;
                    if (tvId == null || tvId.equals(od)) { znak = m.optString("k"); wyszedl = 0; }      // odezwał się już po tym, jak ktoś wyszedł (kolejność wiadomości, nie zegar: pożegnalna pauza i wyjście przychodzą w tej samej milisekundzie)
                    return new String[]{ od, d.toString() };
                }
            }
        }
        void sprawdz() throws IOException { x.pisz("?"); }
        private JSONObject koperta(String komu) throws JSONException { return new JSONObject().put("t", "tv").put("do", komu == null ? "tv" : komu).put("k", znak).put("nr", Szyfr.los(9)).put("i", ja).put("n", "Muzyka w telefonie"); }
        @Override public void pisz(JSONObject d, String komu) throws Exception {
            String t = d.toString();
            if (t.length() <= NAJWIECEJ / 2) { x.pisz(szyfr.zamknij(koperta(komu).put("d", d).toString())); return; }
            String id = Szyfr.los(6); int n = NAJWIECEJ / 2, ile = (t.length() + n - 1) / n;      // serwer przyjmuje najwyżej 64 kB naraz
            for (int i = 0; i < ile; i++) x.pisz(szyfr.zamknij(koperta(komu).put("cz", i).put("z", ile).put("id", id).put("s", t.substring(i * n, Math.min(t.length(), i * n + n))).toString()));
        }
        @Override public void zamknij() { x.zamknij(); }
    }

    private void odbierz(JSONObject d, String od) throws Koniec {
        String t = d.optString("t"); slyszano = teraz();
        if (t.equals("stan")) {
            boolean nowy = tvId == null, naWierzch = nowy && uruchamiaj && uruchomiono == 0;
            boolean zLacznika = g instanceof Internet; if (zLacznika && tvId != null && !od.equals(tvId)) return;      // drugi telewizor w tym samym pokoju
            tvId = od; uruchamiaj = false; uruchomiono = 0; bib = d.optString("bib"); wersja = d.optString("tv", "1"); noc = d.optBoolean("noc");
            org.json.JSONArray mm = d.optJSONArray("mac"); for (int i = 0; mm != null && i < mm.length(); i++) MACI.add(mm.optString(i));
            s.glosnosc(d.optDouble("level", 1), d.optBoolean("muted"), d.optBoolean("fixed"));
            s.media(d.optJSONObject("media"));
            if (!dolaczony) { dolaczony = kiedys = true; s.dolaczono(); s.log("Muzyka na telewizorze " + wersja); }
            if (!zLacznika) przezKanal = ekran(wersja) < EKRAN;      // ma już nowy ekran i klucz: następnym razem bez pytania
            if (naWierzch && !zLacznika) przywolaj();      // Muzyka działała w tle pod innym programem
            List<Object[]> l; synchronized (zalegle) { l = new ArrayList<Object[]>(zalegle); zalegle.clear(); }
            for (Object[] x : l) if (teraz() - (Long) x[2] < 75000) media((JSONObject) x[0], (Integer) x[1]); else if ((Integer) x[1] >= 0) s.odpowiedz((Integer) x[1], false, "brak połączenia");
        }
        else if (!od.equals(tvId)) return;
        else if (t.equals("glos")) s.glosnosc(d.optDouble("level", 1), d.optBoolean("muted"), d.optBoolean("fixed"));
        else if (t.equals("media")) s.media(d.optJSONObject("s"));
        else if (t.equals("odp")) s.odpowiedz(d.optInt("id"), d.optBoolean("ok"), d.optString("r"));
        else if (t.equals("koniec")) { przezNas = d.optBoolean("user"); throw new Koniec(d.optString("r")); }
        else if (t.equals("noc")) { noc = d.optBoolean("on"); s.strona(d); }
        else if (t.equals("maBib")) { bib = d.optString("b"); s.strona(d); }
    }

    // ------------------------------------------------------------------ polecenia
    private static JSONObject json(String t) { try { return new JSONObject().put("t", t); } catch (JSONException e) { return new JSONObject(); } }
    private void wTle(Runnable r) { try { pisarz.execute(r); } catch (RejectedExecutionException e) { /* już koniec */ } }
    private void nadaj(final JSONObject d) {
        wTle(new Runnable() { @Override public void run() {
            Kanal x = g; if (x == null) return;
            try { x.pisz(d, tvId); }
            catch (Exception e) { s.log("wysyłanie: " + e); x.zamknij(); }
        } });
    }
    @Override void media(JSONObject m, int id) {
        if (tvId == null) {
            if (stop) { if (id >= 0) s.odpowiedz(id, false, "brak połączenia"); return; }
            String typ = m.optString("type");
            synchronized (zalegle) { if (typ.equals("LOAD")) zalegle.clear(); zalegle.add(new Object[]{ m, id, teraz() }); }
            if (kiedys && (typ.equals("PLAY") || typ.equals("QUEUE_UPDATE") || typ.equals("LOAD") && m.optBoolean("autoplay", true)) && !uruchamiaj) { s.log("kliknięto granie, a telewizor śpi: budzę"); uruchamiaj = true; uruchomiono = 0; }
            obudz(); return;
        }
        try { nadaj(json("media").put("id", id).put("m", m)); } catch (JSONException e) { /* nic */ }
    }
    @Override void ustawGlosnosc(Double poziom, Boolean cisza) {
        try { JSONObject o = json("glos"); if (poziom != null) o.put("level", Math.max(0, Math.min(1, poziom))); if (cisza != null) o.put("muted", cisza.booleanValue()); if (tvId != null) nadaj(o); } catch (JSONException e) { /* nic */ }
    }
    @Override void surowe(JSONObject o) { if (tvId != null) nadaj(o); }
    @Override void dodatki(JSONObject stan) throws JSONException { stan.put("tv", wersja.isEmpty() ? "1" : wersja).put("bib", bib).put("noc", noc); }
    @Override void zatrzymaj() {
        przezNas = true;
        if (tvId == null) { porzuc(); return; }
        nadaj(json("stop"));
        wTle(new Runnable() { @Override public void run() { try { Thread.sleep(1200); } catch (InterruptedException e) { /* nic */ } porzuc(); } });
    }
    @Override void porzuc() {
        stop = true; synchronized (sen) { sen.notifyAll(); }
        new Thread(new Runnable() { @Override public void run() { Kanal x = g; if (x != null) x.zamknij(); } }).start();
    }
    @Override void zerwij() { Kanal x = g; if (x != null) x.zamknij(); }

    /** Mały klient WebSocket (tylko tekst). */
    private static final class Gniazdo {
        private final Socket t = new Socket(); private volatile Socket w = t; private final InputStream in; private final OutputStream out; private final SecureRandom los = new SecureRandom();
        Gniazdo(String ip, int port, boolean tls, String sciezka, int ms) throws IOException {
            try {
                t.setTcpNoDelay(true); t.connect(new InetSocketAddress(ip, port), ms); t.setSoTimeout(ms);
                if (tls) {
                    javax.net.ssl.SSLSocket z = (javax.net.ssl.SSLSocket) ((javax.net.ssl.SSLSocketFactory) javax.net.ssl.SSLSocketFactory.getDefault()).createSocket(t, ip, port, true);
                    z.startHandshake();
                    if (!javax.net.ssl.HttpsURLConnection.getDefaultHostnameVerifier().verify(ip, z.getSession())) throw new IOException("zły certyfikat serwera");
                    w = z;
                }
                in = new java.io.BufferedInputStream(w.getInputStream()); out = w.getOutputStream();
                StringBuilder k = new StringBuilder(); String litery = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";      // 16 losowych bajtów w base64
                for (int i = 0; i < 21; i++) k.append(litery.charAt(los.nextInt(litery.length())));
                k.append("A==");
                out.write(("GET " + sciezka + " HTTP/1.1\r\nHost: " + ip + ":" + port + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: " + k + "\r\nSec-WebSocket-Version: 13\r\n\r\n").getBytes("UTF-8"));
                StringBuilder o = new StringBuilder();
                while (o.length() < 4 || !o.substring(o.length() - 4).equals("\r\n\r\n")) { int b = in.read(); if (b < 0 || o.length() > 16000) throw new IOException("połączenie zamknięte"); o.append((char) b); }
                if (!o.toString().startsWith("HTTP/1.1 101")) throw new IOException("odmowa: " + o.toString().split("\r")[0]);
                t.setSoTimeout(0);
            } catch (IOException e) { zamknij(); throw e; }
        }
        private byte[] wez(int n) throws IOException { byte[] b = new byte[n]; for (int i = 0; i < n; ) { int r = in.read(b, i, n - i); if (r <= 0) throw new IOException("połączenie zamknięte"); i += r; } return b; }
        String czytaj() throws IOException {
            ByteArrayOutputStream c = new ByteArrayOutputStream();
            while (true) {
                byte[] h = wez(2); int op = h[0] & 15; long n = h[1] & 127; boolean maska = (h[1] & 128) != 0;
                if (n == 126) { byte[] x = wez(2); n = (x[0] & 255) << 8 | x[1] & 255; } else if (n == 127) { n = 0; for (byte y : wez(8)) n = n << 8 | y & 255; }
                if (n < 0 || n > 16 << 20) throw new IOException("za długa wiadomość");
                byte[] m = maska ? wez(4) : null, d = wez((int) n);
                if (maska) for (int i = 0; i < d.length; i++) d[i] ^= m[i & 3];
                if (op == 8) throw new IOException("kanał zamknięty");
                if (op == 9) { ramka(10, d); continue; }
                if (op == 10) continue;
                c.write(d);
                if ((h[0] & 128) != 0) return c.toString("UTF-8");
            }
        }
        void pisz(String x) throws IOException { ramka(1, x.getBytes("UTF-8")); }
        private synchronized void ramka(int op, byte[] d) throws IOException {
            ByteArrayOutputStream b = new ByteArrayOutputStream(d.length + 14); b.write(128 | op);
            if (d.length < 126) b.write(128 | d.length); else if (d.length < 65536) { b.write(128 | 126); b.write(d.length >> 8); b.write(d.length); } else { b.write(128 | 127); for (int i = 7; i >= 0; i--) b.write((int) ((long) d.length >> (i * 8))); }
            byte[] m = new byte[4], x = new byte[d.length]; los.nextBytes(m); b.write(m); for (int i = 0; i < x.length; i++) x[i] = (byte) (d[i] ^ m[i & 3]); b.write(x);
            out.write(b.toByteArray()); out.flush();
        }
        void zamknij() { try { t.close(); } catch (Exception e) { /* nic */ } if (w != t) try { w.close(); } catch (Exception e) { /* nic */ } }
    }

    // ------------------------------------------------------------------ szukanie (SSDP, potem własny opis telewizora)
    static final String PYTANIE = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 1\r\nST: urn:dial-multiscreen-org:service:dial:1\r\n\r\n";
    /** Zwraca telewizor, jeśli pod tym adresem jest Samsung bez Google Cast. */
    static Szukaj.Tv sprawdz(String ip) {
        JSONObject d = opis(ip, 2500);
        if (d == null || !(d.optString("type") + d.optString("modelName")).contains("Samsung") || d.optString("wifiMac").isEmpty()) return null;
        Socket c = new Socket(); try { c.connect(new InetSocketAddress(ip, 8009), 1200); return null; } catch (IOException e) { /* nie ma Google Cast: gra przez własną aplikację */ } finally { try { c.close(); } catch (IOException e) { /* nic */ } }
        Szukaj.Tv t = new Szukaj.Tv(); t.id = id(d); t.nazwa = d.optString("name", "Telewizor Samsung").replace("[TV] ", ""); t.model = "Samsung " + d.optString("modelName"); t.ip = ip; t.port = 0;
        return t;
    }
}
