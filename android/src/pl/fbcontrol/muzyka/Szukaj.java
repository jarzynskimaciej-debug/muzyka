package pl.fbcontrol.muzyka;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Szuka telewizorów w domowej sieci: Google Cast (mDNS, usługa _googlecast._tcp) i Samsungi bez niego (SSDP, port 0). Bez klas Androida. */
final class Szukaj {
    static final class Tv {
        String id, nazwa, model, ip; int port = 8009;
        @Override public String toString() { return nazwa + " (" + model + ") " + ip + ":" + port + " " + id; }
    }
    interface Znaleziono { void tv(Tv t); }
    static final String GRUPA = "224.0.0.251"; static int PORT = 5353, PORT_SSDP = 1900;
    private volatile boolean stop;
    private final List<DatagramSocket> gniazda = new ArrayList<DatagramSocket>();
    void stop() { stop = true; synchronized (gniazda) { for (DatagramSocket g : gniazda) g.close(); } }

    /** Pyta przez podany czas i zgłasza każdy nowy telewizor. Blokuje. */
    void szukaj(final long ms, final Znaleziono z) {
        List<Thread> l = new ArrayList<Thread>();
        final Map<String, Boolean> bylo = Collections.synchronizedMap(new HashMap<String, Boolean>());
        try {
            for (final NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || (n.isLoopback() && PORT == 5353) || n.isPointToPoint()) continue;
                for (final InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (!(a instanceof Inet4Address)) continue;
                    Thread t = new Thread(new Runnable() { @Override public void run() { pytaj(a, ms, z, bylo); } }, "szukaj"); t.start(); l.add(t);
                    Thread u = new Thread(new Runnable() { @Override public void run() { samsung(a, ms, z, bylo); } }, "szukaj-samsung"); u.start(); l.add(u);
                }
            }
            for (Thread t : l) t.join(ms + 500);
        } catch (Exception e) { /* brak sieci */ }
    }
    private void pytaj(InetAddress a, long ms, Znaleziono z, Map<String, Boolean> bylo) {
        DatagramSocket g = null;
        try {
            g = new DatagramSocket(new InetSocketAddress(a, 0));
            synchronized (gniazda) { gniazda.add(g); }
            byte[] q = pytanie();
            DatagramPacket p = new DatagramPacket(q, q.length, InetAddress.getByName(PORT == 5353 ? GRUPA : "127.0.0.1"), PORT);
            byte[] b = new byte[9000];
            long start = System.nanoTime() / 1000000L, nast = 0; int ile = 0;
            while (!stop) {
                long t = System.nanoTime() / 1000000L - start;
                if (t > ms) break;
                if (t >= nast) { try { g.send(p); } catch (Exception e) { /* spróbujemy za chwilę */ } ile++; nast = t + (ile < 3 ? 350 : 1500); }
                g.setSoTimeout((int) Math.max(20, Math.min(nast - t, ms - t)));
                DatagramPacket o = new DatagramPacket(b, b.length);
                try { g.receive(o); } catch (SocketTimeoutException e) { continue; }
                for (Tv tv : czytaj(b, o.getLength(), o.getAddress().getHostAddress())) if (bylo.put(tv.id + tv.ip, true) == null) z.tv(tv);
            }
        } catch (Exception e) { /* ta karta sieciowa się nie nadaje */ }
        finally { if (g != null) g.close(); }
    }
    /** Samsung bez Google Cast: odpowiada na SSDP, a przedstawia się na porcie 8001. */
    private void samsung(InetAddress a, long ms, final Znaleziono z, final Map<String, Boolean> bylo) {
        DatagramSocket g = null;
        try {
            g = new DatagramSocket(new InetSocketAddress(a, 0));
            synchronized (gniazda) { gniazda.add(g); }
            byte[] q = RzutSamsung.PYTANIE.getBytes("UTF-8"), b = new byte[4000];
            DatagramPacket p = new DatagramPacket(q, q.length, InetAddress.getByName(PORT_SSDP == 1900 ? "239.255.255.250" : "127.0.0.1"), PORT_SSDP);
            long start = System.nanoTime() / 1000000L, nast = 0; int ile = 0;
            while (!stop) {
                long t = System.nanoTime() / 1000000L - start;
                if (t > ms) break;
                if (t >= nast) { try { g.send(p); } catch (Exception e) { /* spróbujemy za chwilę */ } ile++; nast = t + (ile < 3 ? 500 : 2500); }
                g.setSoTimeout((int) Math.max(20, Math.min(nast - t, ms - t)));
                DatagramPacket o = new DatagramPacket(b, b.length);
                try { g.receive(o); } catch (SocketTimeoutException e) { continue; }
                final String ip = o.getAddress().getHostAddress();
                if (bylo.put("ssdp " + ip, true) == null) { Tv tv = RzutSamsung.sprawdz(ip); if (tv != null && !stop) z.tv(tv); }
            }
        } catch (Exception e) { /* ta karta sieciowa się nie nadaje */ }
        finally { if (g != null) g.close(); }
    }
    private static byte[] pytanie() {
        java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
        byte[] h = { 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0 }; b.write(h, 0, 12);
        for (String s : new String[]{ "_googlecast", "_tcp", "local" }) { b.write(s.length()); for (char c : s.toCharArray()) b.write(c); }
        b.write(0); b.write(0); b.write(12); b.write(0x80); b.write(1);
        return b.toByteArray();
    }
    private static int s(byte[] b, int p) { return (b[p] & 255) << 8 | b[p + 1] & 255; }
    /** Nazwa DNS (ze skrótami); w koniec[0] miejsce za nazwą. */
    private static String nazwa(byte[] b, int n, int p, int[] koniec) {
        StringBuilder o = new StringBuilder(); int skoki = 0; boolean skok = false;
        while (true) {
            if (p >= n) throw new IllegalArgumentException();
            int d = b[p] & 255;
            if (d == 0) { if (!skok) koniec[0] = p + 1; return o.toString(); }
            if ((d & 0xC0) == 0xC0) { if (!skok) koniec[0] = p + 2; skok = true; if (++skoki > 40) throw new IllegalArgumentException(); p = (d & 63) << 8 | b[p + 1] & 255; continue; }
            if (o.length() > 0) o.append('.');
            try { o.append(new String(b, p + 1, d, "UTF-8")); } catch (java.io.UnsupportedEncodingException e) { throw new IllegalArgumentException(); }
            p += d + 1;
        }
    }
    static List<Tv> czytaj(byte[] b, int n, String skad) {
        List<Tv> wyn = new ArrayList<Tv>();
        try {
            if (n < 12 || (b[2] & 0x80) == 0) return wyn;
            int[] k = new int[1]; int p = 12;
            for (int i = 0; i < s(b, 4); i++) { nazwa(b, n, p, k); p = k[0] + 4; }
            Map<String, Tv> uslugi = new HashMap<String, Tv>(); Map<String, String> cele = new HashMap<String, String>(), adresy = new HashMap<String, String>();
            int ile = s(b, 6) + s(b, 8) + s(b, 10);
            for (int i = 0; i < ile && p < n; i++) {
                String nz = nazwa(b, n, p, k).toLowerCase(); p = k[0];
                int typ = s(b, p), dl = s(b, p + 8), d = p + 10; p = d + dl;
                if (p > n) break;
                boolean cast = nz.endsWith("._googlecast._tcp.local");
                if (cast && (typ == 33 || typ == 16) && !uslugi.containsKey(nz)) uslugi.put(nz, new Tv());
                if (cast && typ == 33) { uslugi.get(nz).port = s(b, d + 4); cele.put(nz, nazwa(b, n, d + 6, k).toLowerCase()); }
                else if (cast && typ == 16) {
                    Tv t = uslugi.get(nz);
                    for (int q = d; q < p; q += (b[q] & 255) + 1) {
                        String w = new String(b, q + 1, Math.min(b[q] & 255, p - q - 1), "UTF-8"); int r = w.indexOf('='); if (r < 1) continue;
                        String kl = w.substring(0, r), v = w.substring(r + 1);
                        if (kl.equals("fn")) t.nazwa = v; else if (kl.equals("md")) t.model = v; else if (kl.equals("id")) t.id = v;
                    }
                } else if (typ == 1 && dl == 4) adresy.put(nz, (b[d] & 255) + "." + (b[d + 1] & 255) + "." + (b[d + 2] & 255) + "." + (b[d + 3] & 255));
            }
            for (Map.Entry<String, Tv> e : uslugi.entrySet()) {
                Tv t = e.getValue(); String c = cele.get(e.getKey());
                if (c == null) continue;
                t.ip = adresy.containsKey(c) ? adresy.get(c) : skad;
                if (t.id == null) t.id = e.getKey(); if (t.nazwa == null) t.nazwa = "Telewizor"; if (t.model == null) t.model = "";
                wyn.add(t);
            }
        } catch (Exception e) { /* cudzy albo uszkodzony pakiet */ }
        return wyn;
    }
}
