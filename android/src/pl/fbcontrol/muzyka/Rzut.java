package pl.fbcontrol.muzyka;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Stałe połączenie z telewizorem (Google Cast, protokół CASTV2) — bez pośrednictwa Chrome i bez rejestracji:
 * używa domyślnego odbiornika Google. Gdy sieć zniknie, łączy się od nowa i dołącza do tego, co telewizor już gra.
 * Zwykła Java, bez klas Androida — testy uruchamiają ją na komputerze.
 */
class Rzut implements Runnable {
    static final String ODBIORNIK = "CC1AD845";
    private static final String NS_POLACZENIE = "urn:x-cast:com.google.cast.tp.connection";
    private static final String NS_PULS = "urn:x-cast:com.google.cast.tp.heartbeat";
    private static final String NS_ODBIORNIK = "urn:x-cast:com.google.cast.receiver";
    private static final String NS_MEDIA = "urn:x-cast:com.google.cast.media";
    private static final String CEL = "receiver-0";

    interface Sluchacz {
        void dolaczono();                              // jesteśmy w odbiorniku i znamy jego stan
        void zerwano();                                // brak sieci; łączymy ponownie
        void glosnosc(double poziom, boolean cisza, boolean stala);
        void media(JSONObject stan);                   // null: telewizor nic nie gra
        void odpowiedz(int id, boolean ok, String typ);
        void koniec(boolean przezNas, String powod);
        /** Telewizor mógł dostać nowy adres. Zwraca {ip, port} albo null. */
        String[] nowyAdres();
        void log(String s);
        void info(String s);                           // krótkie zdanie dla człowieka (okno wyboru telewizora)
        void strona(JSONObject o);                     // wiadomość wprost dla strony
    }
    private static final class Koniec extends Exception { Koniec(String p) { super(p); } }

    private final Sluchacz s;
    private final long maxSzukania;
    private final String nadawca = "sender-" + Integer.toHexString(new SecureRandom().nextInt() & 0xffffff);
    private final ExecutorService pisarz = Executors.newSingleThreadExecutor();
    private final Object sen = new Object();
    private String ip; private int port;
    private volatile String sesja;            // identyfikator uruchomionego odbiornika
    private volatile String transport;        // jego adres w telewizorze; null, gdy nie jesteśmy dołączeni
    private volatile int mediaId;
    private volatile boolean stop, przezNas, budzik;
    private volatile SSLSocket gniazdo;
    private boolean uruchomiono, kiedys, zameldowano;
    private long startOd;
    private int nr = 1;
    private final Map<Integer, Integer> czekaja = new HashMap<Integer, Integer>();   // nasz numer -> numer ze strony
    private final List<Object[]> zalegle = new ArrayList<Object[]>();                // polecenia z chwili bez połączenia
    private static final int STAN_MEDIOW = -1, WEWNETRZNE = -2;

    /** sesja != null: tylko dołącz do tego odbiornika, nie uruchamiaj nowego. */
    Rzut(String ip, int port, String sesja, long maxSzukania, Sluchacz s) {
        this.ip = ip; this.port = port; this.sesja = sesja; this.s = s; this.maxSzukania = maxSzukania;
    }
    // własna aplikacja na telewizorze Samsung (RzutSamsung) ma tu więcej do powiedzenia
    void przywolaj() { obudz(); }
    void surowe(JSONObject o) { }
    void dodatki(JSONObject stan) throws JSONException { }
    String sesja() { return sesja; }
    String ip() { return ip; }
    int port() { return port; }
    boolean polaczony() { return transport != null; }

    // ------------------------------------------------------------------ pętla: połącz, słuchaj, a po zerwaniu od nowa
    @Override public void run() {
        String powod;
        try { powod = petla(); } catch (Throwable t) { powod = "nie połączył się przez błąd w aplikacji"; s.log("BŁĄD: " + t); Awaria.zapisz(Thread.currentThread(), t); }
        zamknij();
        pisarz.shutdown();
        s.koniec(przezNas, przezNas ? "zatrzymano" : powod);
    }
    private String petla() {
        long dobrze = teraz(); int proba = 0;
        String powod = null;
        while (!stop) {
            try {
                polacz();
                dobrze = teraz();
                sluchaj();
            } catch (Koniec k) { powod = k.getMessage(); break; }
            catch (Exception e) { if (!stop) s.log("połączenie: " + e); }
            boolean bylo = transport != null || zameldowano;
            if (transport != null) { dobrze = teraz(); proba = 0; }
            transport = null;
            zamknij();
            if (stop) break;
            if (bylo && zameldowano) { zameldowano = false; s.zerwano(); }
            if (!kiedys && proba >= 2) { powod = "nie odpowiada"; break; }
            if (teraz() - dobrze > maxSzukania) { powod = "zgubiony"; break; }
            proba++;
            spij(Math.min(10000, 400L << Math.min(5, proba - 1)));
            if (!stop && proba % 3 == 0) {
                String[] a = s.nowyAdres();
                if (a != null) { ip = a[0]; port = Integer.parseInt(a[1]); s.log("adres " + ip); }
            }
        }
        return powod;
    }
    private static long teraz() { return System.nanoTime() / 1000000L; }
    private void spij(long ms) {
        synchronized (sen) {
            if (!budzik && !stop) try { sen.wait(ms); } catch (InterruptedException e) { /* sprawdzamy od razu */ }
            budzik = false;
        }
    }
    /** Wróciła sieć: próbuj od razu. */
    void obudz() { synchronized (sen) { budzik = transport == null; sen.notifyAll(); } }

    private void polacz() throws Exception {
        SSLContext c = SSLContext.getInstance("TLS");
        // Telewizory mają własne, samodzielnie wystawione certyfikaty; łączymy się tylko w domowej sieci.
        c.init(null, new TrustManager[]{ new X509TrustManager() {
            @Override public void checkClientTrusted(X509Certificate[] x, String t) { }
            @Override public void checkServerTrusted(X509Certificate[] x, String t) { }
            @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        } }, null);
        Socket zwykle = new Socket();
        SSLSocket g;
        try {
            zwykle.connect(new InetSocketAddress(ip, port), 4000);
            zwykle.setTcpNoDelay(true);
            g = (SSLSocket) c.getSocketFactory().createSocket(zwykle, ip, port, true);
            g.setSoTimeout(6000);
            g.startHandshake();
        } catch (Exception e) { try { zwykle.close(); } catch (IOException x) { /* nic */ } throw e; }
        gniazdo = g;
        if (stop) throw new IOException("zatrzymano");
        uruchomiono = false;
        wyslij(NS_POLACZENIE, CEL, new JSONObject().put("type", "CONNECT").put("origin", new JSONObject()));
        zapytajOdbiornik();
    }
    private void zamknij() { SSLSocket g = gniazdo; gniazdo = null; if (g != null) try { g.close(); } catch (Exception e) { /* nic */ } }

    private void sluchaj() throws Exception {
        SSLSocket g = gniazdo;
        if (g == null) throw new IOException("zamknięte");
        InputStream in = g.getInputStream();
        g.setSoTimeout(2500);
        byte[] b = new byte[32768]; int n = 0;
        long ostatnio = teraz(), puls = teraz();
        startOd = teraz();
        while (!stop) {
            try {
                if (n == b.length) b = java.util.Arrays.copyOf(b, b.length * 2);
                int r = in.read(b, n, b.length - n);
                if (r < 0) throw new EOFException("telewizor zamknął połączenie");
                n += r; ostatnio = teraz();
                int od = 0;
                while (n - od >= 4) {
                    int dl = ((b[od] & 255) << 24) | ((b[od + 1] & 255) << 16) | ((b[od + 2] & 255) << 8) | (b[od + 3] & 255);
                    if (dl < 0 || dl > 4 << 20) throw new IOException("zła wiadomość");
                    if (n - od - 4 < dl) break;
                    wiadomosc(b, od + 4, dl);
                    od += 4 + dl;
                }
                if (od > 0) { System.arraycopy(b, od, b, 0, n - od); n -= od; }
            } catch (SocketTimeoutException e) { /* chwila ciszy */ }
            long t = teraz();
            if (t - ostatnio > 15000) throw new IOException("telewizor milczy");
            if (t - puls > 4500) { puls = t; wyslij(NS_PULS, CEL, new JSONObject().put("type", "PING")); }
            if (transport == null && t - startOd > 20000) { if (kiedys) throw new IOException("brak odpowiedzi odbiornika"); throw new Koniec("nie uruchomił odtwarzacza"); }
            if (transport != null && !zameldowano && t - startOd > 3000) zamelduj();
        }
    }
    private void zamelduj() {
        if (zameldowano) return;
        zameldowano = true; kiedys = true;
        s.dolaczono();
        List<Object[]> l;
        synchronized (zalegle) { l = new ArrayList<Object[]>(zalegle); zalegle.clear(); }
        for (Object[] x : l) if (teraz() - (Long) x[2] < 12000) media((JSONObject) x[0], (Integer) x[1]); else s.odpowiedz((Integer) x[1], false, "brak połączenia");
    }

    // ------------------------------------------------------------------ odbiór
    private void wiadomosc(byte[] b, int od, int dl) throws Exception {
        int p = od, k = od + dl;
        String skad = "", ns = "", tresc = null;
        long[] w = new long[2];
        while (p < k) {
            p = liczba(b, p, k, w); int pole = (int) (w[0] >>> 3), typ = (int) (w[0] & 7);
            if (typ == 0) p = liczba(b, p, k, w);
            else if (typ == 2) {
                p = liczba(b, p, k, w); int d = (int) w[0];
                if (d < 0 || d > k - p) throw new IOException("zła wiadomość");
                if (pole == 2) skad = new String(b, p, d, "UTF-8"); else if (pole == 4) ns = new String(b, p, d, "UTF-8"); else if (pole == 6) tresc = new String(b, p, d, "UTF-8");
                p += d;
            } else if (typ == 5) p += 4; else if (typ == 1) p += 8; else throw new IOException("zła wiadomość");
        }
        if (tresc == null) return;
        JSONObject j;
        try { j = new JSONObject(tresc); } catch (JSONException e) { return; }
        String typ = j.optString("type");
        if (NS_PULS.equals(ns)) { if ("PING".equals(typ)) wyslij(NS_PULS, skad, new JSONObject().put("type", "PONG")); return; }
        if (NS_POLACZENIE.equals(ns)) {
            if (!"CLOSE".equals(typ)) return;
            if (skad.equals(transport)) zapytajOdbiornik(); else if (CEL.equals(skad)) throw new IOException("telewizor rozłączył");
            return;
        }
        if (NS_ODBIORNIK.equals(ns)) {
            if ("RECEIVER_STATUS".equals(typ)) odbiornik(j.optJSONObject("status"));
            else if ("LAUNCH_ERROR".equals(typ)) throw new Koniec("nie uruchomił odtwarzacza (" + j.optString("reason") + ")");
            return;
        }
        if (NS_MEDIA.equals(ns)) mediaOdp(typ, j);
    }
    private static int liczba(byte[] b, int p, int k, long[] w) throws IOException {
        long v = 0; int prz = 0;
        while (true) {
            if (p >= k || prz > 63) throw new IOException("zła wiadomość");
            byte x = b[p++]; v |= (long) (x & 127) << prz; prz += 7;
            if (x >= 0) { w[0] = v; return p; }
        }
    }
    private void odbiornik(JSONObject st) throws Exception {
        if (st == null) return;
        JSONObject v = st.optJSONObject("volume");
        if (v != null) s.glosnosc(v.optDouble("level", 1), v.optBoolean("muted"), "fixed".equals(v.optString("controlType")));
        JSONObject app = null; JSONArray a = st.optJSONArray("applications");
        for (int i = 0; a != null && i < a.length(); i++) { JSONObject x = a.optJSONObject(i); if (x != null && ODBIORNIK.equals(x.optString("appId"))) app = x; }
        String id = app == null ? null : app.optString("sessionId");
        if (transport != null) { if (id == null || !id.equals(sesja)) throw new Koniec("zamknięty na telewizorze"); return; }
        if (id != null && (sesja == null || sesja.equals(id))) {
            sesja = id; transport = app.optString("transportId", id); startOd = teraz();
            wyslij(NS_POLACZENIE, transport, new JSONObject().put("type", "CONNECT").put("origin", new JSONObject()));
            zapytajMedia();
        } else if (sesja != null) throw new Koniec("zamknięty na telewizorze");
        else if (!uruchomiono) { uruchomiono = true; wyslij(NS_ODBIORNIK, CEL, numer(new JSONObject().put("type", "LAUNCH").put("appId", ODBIORNIK), WEWNETRZNE)); }
    }
    private void mediaOdp(String typ, JSONObject j) {
        Integer id; int r = j.optInt("requestId");
        synchronized (czekaja) { id = r == 0 ? null : czekaja.remove(r); }
        if ("MEDIA_STATUS".equals(typ)) {
            JSONArray a = j.optJSONArray("status");
            JSONObject st = a == null || a.length() == 0 ? null : a.optJSONObject(0);
            if (st != null) { mediaId = st.optInt("mediaSessionId", mediaId); s.media(st); }
            else if (id != null && id == STAN_MEDIOW) { mediaId = 0; s.media(null); }
            if (id != null && id == STAN_MEDIOW) zamelduj();
            if (id != null && id >= 0) s.odpowiedz(id, true, typ);
        } else if (id != null && id >= 0) {
            boolean ok = !typ.matches("LOAD_FAILED|LOAD_CANCELLED|INVALID_.*|ERROR|.*_ERROR");
            s.odpowiedz(id, ok, j.has("reason") ? typ + " " + j.optString("reason") : typ);
        }
    }

    // ------------------------------------------------------------------ polecenia
    private JSONObject numer(JSONObject o, int id) throws JSONException {
        synchronized (czekaja) { int n = nr++; o.put("requestId", n); if (id != WEWNETRZNE) czekaja.put(n, id); if (czekaja.size() > 200) czekaja.clear(); }
        return o;
    }
    private void zapytajOdbiornik() throws JSONException { wyslij(NS_ODBIORNIK, CEL, numer(new JSONObject().put("type", "GET_STATUS"), WEWNETRZNE)); }
    private void zapytajMedia() throws JSONException { String t = transport; if (t != null) wyslij(NS_MEDIA, t, numer(new JSONObject().put("type", "GET_STATUS"), STAN_MEDIOW)); }

    /** Polecenie dla odtwarzacza w telewizorze (LOAD, PLAY, PAUSE, SEEK, QUEUE_…). id: numer do odpowiedzi albo -2. */
    void media(JSONObject m, int id) {
        try {
            String t = transport;
            if (t == null || !zameldowano) {
                if (stop) { if (id >= 0) s.odpowiedz(id, false, "brak połączenia"); return; }
                synchronized (zalegle) { zalegle.add(new Object[]{ m, id, teraz() }); }
                obudz();
                return;
            }
            if ("LOAD".equals(m.optString("type"))) m.put("sessionId", sesja); else m.put("mediaSessionId", mediaId);
            wyslij(NS_MEDIA, t, numer(m, id));
        } catch (JSONException e) { if (id >= 0) s.odpowiedz(id, false, "zły format"); }
    }
    void ustawGlosnosc(Double poziom, Boolean cisza) {
        try {
            JSONObject v = new JSONObject();
            if (poziom != null) v.put("level", Math.max(0, Math.min(1, poziom)));
            if (cisza != null) v.put("muted", cisza.booleanValue());
            wyslij(NS_ODBIORNIK, CEL, numer(new JSONObject().put("type", "SET_VOLUME").put("volume", v), WEWNETRZNE));
        } catch (JSONException e) { /* nie zdarza się */ }
    }
    /** Zatrzymuje muzykę na telewizorze i kończy. */
    void zatrzymaj() {
        przezNas = true;
        try { if (sesja != null) wyslij(NS_ODBIORNIK, CEL, numer(new JSONObject().put("type", "STOP").put("sessionId", sesja), WEWNETRZNE)); } catch (JSONException e) { /* nic */ }
        try { pisarz.execute(new Runnable() { @Override public void run() { try { Thread.sleep(150); } catch (InterruptedException e) { /* nic */ } porzuc(); } }); } catch (RejectedExecutionException e) { porzuc(); }
    }
    /** Kończy bez zatrzymywania telewizora. */
    void porzuc() {
        stop = true; synchronized (sen) { sen.notifyAll(); }
        new Thread(new Runnable() { @Override public void run() { zamknij(); } }).start();   // Android nie pozwala ruszać sieci w głównym wątku
    }
    /** Do testów: udaje zniknięcie sieci. */
    void zerwij() { zamknij(); }

    // ------------------------------------------------------------------ wysyłanie
    private void wyslij(final String ns, final String cel, final JSONObject o) {
        final SSLSocket g = gniazdo;
        if (g == null) return;
        final byte[] w;
        try { w = zapakuj(nadawca, cel, ns, o.toString()); } catch (IOException e) { return; }
        try {
            pisarz.execute(new Runnable() { @Override public void run() {
                try { OutputStream out = g.getOutputStream(); out.write(w); out.flush(); }
                catch (Exception e) { try { g.close(); } catch (Exception x) { /* pętla połączy ponownie */ } }
            } });
        } catch (RejectedExecutionException e) { /* kończymy */ }
    }
    static byte[] zapakuj(String skad, String dokad, String ns, String tresc) throws IOException {
        java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream(tresc.length() + 200);
        b.write(new byte[4]);
        b.write(8); b.write(0);
        pole(b, 2, skad); pole(b, 3, dokad); pole(b, 4, ns);
        b.write(40); b.write(0);
        pole(b, 6, tresc);
        byte[] w = b.toByteArray(); int n = w.length - 4;
        w[0] = (byte) (n >>> 24); w[1] = (byte) (n >>> 16); w[2] = (byte) (n >>> 8); w[3] = (byte) n;
        return w;
    }
    private static void pole(java.io.ByteArrayOutputStream b, int nr, String t) throws IOException {
        byte[] x = t.getBytes("UTF-8"); int n = x.length;
        b.write(nr << 3 | 2);
        while (n > 127) { b.write(n & 127 | 128); n >>>= 7; }
        b.write(n); b.write(x);
    }
}
