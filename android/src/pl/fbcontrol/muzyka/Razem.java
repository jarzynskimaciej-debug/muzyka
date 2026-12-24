package pl.fbcontrol.muzyka;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.MulticastSocket;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Wspólne słuchanie w jednej sieci Wi-Fi: telefony z Muzyką ogłaszają się (UDP) i łączą bezpośrednio ze sobą (TCP).
 * Ta klasa tylko przenosi zaszyfrowane napisy. Szyfruje i rozumie je strona, kluczem, który ma tylko ktoś z hasłem do biblioteki,
 * więc obcy w tym samym Wi-Fi nie zobaczą nawet imienia. Bez klas Androida (testy na komputerze).
 */
final class Razem {
    interface Sluchacz { void razem(JSONObject o); void log(String s); }
    static final String GRUPA = "239.255.71.77";
    static final int MAKS = 8, LINIA = 600000;
    static int UDP = 47823; static boolean petla;               // petla: testy na jednym komputerze
    private static final long CO_ILE = 2500, CISZA = 40000, PULS = 12000;

    private final Sluchacz w;
    final String ja = UUID.randomUUID().toString().substring(0, 13);
    private volatile String wizytowka = "";
    private volatile boolean dziala, nadaje;
    private ServerSocket serwer; private MulticastSocket radio;
    private final Map<Integer, Rozmowa> rozmowy = Collections.synchronizedMap(new HashMap<Integer, Rozmowa>());
    private int nr = 1;

    Razem(Sluchacz w) { this.w = w; }
    boolean dziala() { return dziala; }
    int ile() { return rozmowy.size(); }

    synchronized void start(String wiz) {
        wizytowka = wiz == null ? "" : wiz; nadaje = true;
        if (dziala) { ogloszenie(true); return; }
        try {
            serwer = new ServerSocket(); serwer.setReuseAddress(true); serwer.bind(new InetSocketAddress(0));
            radio = new MulticastSocket(null); radio.setReuseAddress(true); radio.bind(new InetSocketAddress(UDP));
            try { radio.setTimeToLive(1); radio.setBroadcast(true); } catch (IOException e) { /* nic */ }
            dziala = true;
        } catch (IOException e) { w.log("razem: " + e); zamknij(serwer); zamknij(radio); return; }
        dolaczDoGrupy();
        watek("razem-drzwi", new Runnable() { @Override public void run() { drzwi(serwer); } });
        watek("razem-slucha", new Runnable() { @Override public void run() { sluchaj(radio); } });
        watek("razem-nadaje", new Runnable() { @Override public void run() {
            boolean raz = true; int i = 0;
            while (dziala) {
                if (nadaje) { ogloszenie(raz); raz = false; }
                if (++i % 8 == 0) dolaczDoGrupy();             // telefon mógł zmienić sieć
                try { Thread.sleep(CO_ILE); } catch (InterruptedException e) { return; }
            }
        } });
    }
    /** Strona schowana: nie ogłaszamy się, ale trwające rozmowy zostają. Bez rozmów wyłączamy wszystko. */
    synchronized void cicho() { nadaje = false; if (rozmowy.isEmpty()) stop(); }
    synchronized void stop() {
        dziala = nadaje = false; zamknij(serwer); zamknij(radio);
        for (Rozmowa r : new ArrayList<Rozmowa>(rozmowy.values())) r.zamknij();
    }
    void wizytowka(String wiz) { if (!wiz.equals(wizytowka)) { wizytowka = wiz; if (dziala && nadaje) ogloszenie(false); } }

    /** Polecenie ze strony. Wołać poza głównym wątkiem (sieć). */
    void odStrony(JSONObject o) {
        String c = o.optString("co");
        if ("start".equals(c)) start(o.optString("d"));
        else if ("wizytowka".equals(c)) wizytowka(o.optString("d"));
        else if ("cicho".equals(c)) cicho();
        else if ("stop".equals(c)) stop();
        else if ("lacz".equals(c)) polacz(o.optString("ip"), o.optInt("port"), o.optInt("id"));
        else if ("wyslij".equals(c)) wyslij(o.optInt("do"), o.optString("d"));
        else if ("rozlacz".equals(c)) rozlacz(o.optInt("nr"));
    }

    // ------------------------------------------------------------------ kto jest obok
    private void dolaczDoGrupy() {
        MulticastSocket g = radio; if (g == null) return;
        try {
            InetSocketAddress a = new InetSocketAddress(InetAddress.getByName(GRUPA), UDP);
            for (NetworkInterface n : karty()) try { g.joinGroup(a, n); } catch (IOException e) { /* już w grupie */ }
        } catch (IOException e) { /* brak sieci */ }
    }
    private static List<NetworkInterface> karty() {
        List<NetworkInterface> o = new ArrayList<NetworkInterface>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isPointToPoint() || (n.isLoopback() && !petla)) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) if (a instanceof Inet4Address) { o.add(n); break; }
            }
        } catch (IOException e) { /* brak sieci */ }
        return o;
    }
    private void ogloszenie(final boolean pytam) {
        watek("razem-ogloszenie", new Runnable() { @Override public void run() { nadaj(pytam); } });
    }
    private synchronized void nadaj(boolean pytam) {
        ServerSocket s = serwer; MulticastSocket g = radio;
        if (!dziala || s == null || g == null || wizytowka.isEmpty()) return;
        try {
            byte[] b = new JSONObject().put("m", "fbcmuzyka").put("i", ja).put("p", s.getLocalPort()).put("q", pytam ? 1 : 0).put("d", wizytowka).toString().getBytes("UTF-8");
            if (b.length > 1400) return;
            for (NetworkInterface n : karty()) {
                try { g.setNetworkInterface(n); g.send(new DatagramPacket(b, b.length, InetAddress.getByName(GRUPA), UDP)); } catch (IOException e) { /* ta karta nie */ }
                for (InterfaceAddress a : n.getInterfaceAddresses()) if (a.getBroadcast() != null)   // niektóre routery gubią grupy, a rozgłaszanie przepuszczają
                    try { g.send(new DatagramPacket(b, b.length, a.getBroadcast(), UDP)); } catch (IOException e) { /* nic */ }
            }
        } catch (Exception e) { w.log("razem, ogłoszenie: " + e); }
    }
    private void sluchaj(MulticastSocket g) {
        byte[] b = new byte[2048];
        while (dziala) {
            DatagramPacket p = new DatagramPacket(b, b.length);
            try { g.receive(p); } catch (IOException e) { if (!dziala) return; try { Thread.sleep(500); } catch (InterruptedException x) { return; } continue; }
            try {
                JSONObject o = new JSONObject(new String(b, 0, p.getLength(), "UTF-8"));
                String i = o.optString("i"); int port = o.optInt("p");
                if (!"fbcmuzyka".equals(o.optString("m")) || i.equals(ja) || i.isEmpty() || port < 1 || port > 65535) continue;
                w.razem(co("widze").put("i", i).put("ip", p.getAddress().getHostAddress()).put("port", port).put("d", o.optString("d")));
                if (o.optInt("q") == 1 && nadaje) ogloszenie(false);
            } catch (Exception e) { /* cudzy pakiet */ }
        }
    }

    // ------------------------------------------------------------------ rozmowy
    private void drzwi(ServerSocket s) {
        while (dziala) {
            Socket g;
            try { g = s.accept(); } catch (IOException e) { if (!dziala) return; continue; }
            InetAddress a = g.getInetAddress();
            if (rozmowy.size() >= MAKS || !zTejSieci(a)) { zamknij(g); continue; }
            dodaj(g, false, 0);
        }
    }
    /** Wpuszczamy tylko urządzenia z tej samej sieci, nikogo z internetu. */
    private static boolean zTejSieci(InetAddress a) {
        byte[] x = a.getAddress();
        for (NetworkInterface n : karty()) for (InterfaceAddress i : n.getInterfaceAddresses()) {
            byte[] y = i.getAddress().getAddress(); int bity = i.getNetworkPrefixLength(), k = 0;
            if (y.length != x.length || bity < 8) continue;
            while (k < bity && ((x[k / 8] ^ y[k / 8]) >> (7 - k % 8) & 1) == 0) k++;
            if (k >= bity) return true;
        }
        return false;
    }
    /** Łączy się z telefonem obok; wynik przychodzi jako „jest” albo „nie”. */
    void polacz(final String ip, final int port, final int id) {
        watek("razem-laczy", new Runnable() { @Override public void run() {
            Socket g = new Socket();
            try { g.connect(new InetSocketAddress(ip, port), 5000); dodaj(g, true, id); }
            catch (Exception e) { zamknij(g); try { w.razem(co("nie").put("id", id).put("r", String.valueOf(e.getMessage()))); } catch (JSONException x) { /* nic */ } }
        } });
    }
    private void dodaj(Socket g, boolean moja, int id) {
        Rozmowa r; synchronized (this) { r = new Rozmowa(nr++, g); rozmowy.put(r.nr, r); }
        try { g.setTcpNoDelay(true); g.setSoTimeout((int) CISZA); w.razem(co("jest").put("nr", r.nr).put("moja", moja).put("id", id)); } catch (Exception e) { /* zamknie się sama */ }
        r.start();
    }
    void wyslij(int komu, String d) {
        if (d == null || d.isEmpty() || d.indexOf('\n') >= 0 || d.length() > LINIA) return;
        if (komu == 0) for (Rozmowa r : new ArrayList<Rozmowa>(rozmowy.values())) r.kolejka.offer(d);
        else { Rozmowa r = rozmowy.get(komu); if (r != null) r.kolejka.offer(d); }
    }
    void rozlacz(int kogo) { Rozmowa r = rozmowy.get(kogo); if (r != null) r.kolejka.offer(KONIEC); }
    private static final String KONIEC = "\n";

    private final class Rozmowa {
        final int nr; final Socket g; final LinkedBlockingQueue<String> kolejka = new LinkedBlockingQueue<String>(400); private boolean koniec;
        Rozmowa(int nr, Socket g) { this.nr = nr; this.g = g; }
        void start() {
            watek("razem-pisze-" + nr, new Runnable() { @Override public void run() {
                try {
                    OutputStream o = g.getOutputStream();
                    while (true) {
                        String d = kolejka.poll(PULS, TimeUnit.MILLISECONDS);
                        if (KONIEC.equals(d)) break;
                        o.write(((d == null ? "" : d) + "\n").getBytes("UTF-8")); o.flush();       // pusta linia = puls
                    }
                } catch (Exception e) { /* zerwane */ }
                zamknij();
            } });
            watek("razem-czyta-" + nr, new Runnable() { @Override public void run() {
                try {
                    InputStream we = new BufferedInputStream(g.getInputStream(), 16384); ByteArrayOutputStream b = new ByteArrayOutputStream();
                    for (int c; (c = we.read()) >= 0; ) {
                        if (c != '\n') { b.write(c); if (b.size() > LINIA) break; continue; }
                        if (b.size() > 0) w.razem(co("dane").put("nr", nr).put("d", b.toString("UTF-8")));
                        b.reset();
                    }
                } catch (Exception e) { /* zerwane albo cisza */ }
                zamknij();
            } });
        }
        void zamknij() {
            synchronized (this) { if (koniec) return; koniec = true; }
            Razem.zamknij(g); kolejka.offer(KONIEC); rozmowy.remove(nr);
            try { w.razem(co("koniec").put("nr", nr)); } catch (JSONException e) { /* nic */ }
            if (!nadaje) cicho();
        }
    }
    static JSONObject co(String c) throws JSONException { return new JSONObject().put("t", "razem").put("co", c); }
    private static void watek(String n, Runnable r) { Thread t = new Thread(r, n); t.setDaemon(true); t.start(); }
    private static void zamknij(java.io.Closeable c) { if (c != null) try { c.close(); } catch (IOException e) { /* nic */ } }
}
