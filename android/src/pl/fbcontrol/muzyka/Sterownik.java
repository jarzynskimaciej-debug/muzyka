package pl.fbcontrol.muzyka;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Iterator;

/**
 * Łączy trzy rzeczy: telewizor ({@link Rzut}), stronę odtwarzacza (wiadomości JSON) i przyciski na ekranie blokady.
 * Pamięta, co telewizor gra, więc strona po odświeżeniu dostaje pełny obraz. Bez klas Androida (testy na komputerze).
 */
final class Sterownik implements Rzut.Sluchacz {
    interface Wyjscie {
        void doStrony(JSONObject o);
        void zmiana();                                // odśwież powiadomienie
        void koniec(boolean przezNas, String powod);
        String[] nowyAdres();
        void log(String s);
    }
    private final Wyjscie w;
    final String nazwa;
    private Rzut rzut;
    private JSONObject media;                         // złożony stan odtwarzacza w telewizorze
    private long mediaOd;
    private boolean polaczono, laczy = true;
    private double glos = 1; private boolean cisza, stala;

    Sterownik(String nazwa, Wyjscie w) { this.nazwa = nazwa; this.w = w; }
    void start(String ip, int port, String sesja, long maxSzukania) {
        rzut = new Rzut(ip, port, sesja, maxSzukania, this);
        Thread t = new Thread(rzut, "telewizor"); t.start();
    }
    Rzut rzut() { return rzut; }
    private static long teraz() { return System.nanoTime() / 1000000L; }

    // ------------------------------------------------------------------ od telewizora
    @Override public synchronized void dolaczono() { polaczono = true; laczy = false; stanDoStrony(); w.zmiana(); }
    @Override public synchronized void zerwano() { laczy = true; stanDoStrony(); w.zmiana(); }
    @Override public synchronized void glosnosc(double p, boolean c, boolean st) {
        if (p == glos && c == cisza && st == stala) return;
        glos = p; cisza = c; stala = st;
        if (polaczono) stanDoStrony();
        w.zmiana();
    }
    @Override public synchronized void media(JSONObject s) {
        try {
            if (s == null) media = null;
            else {
                if (media == null || media.optInt("mediaSessionId") != s.optInt("mediaSessionId")) media = new JSONObject();
                if (!s.has("idleReason")) media.remove("idleReason");
                for (Iterator<String> i = s.keys(); i.hasNext(); ) { String k = i.next(); media.put(k, s.get(k)); }
                if (s.has("currentTime") || s.has("playerState")) mediaOd = teraz();
            }
            if (polaczono) w.doStrony(new JSONObject().put("t", "media").put("s", s == null ? JSONObject.NULL : s));
        } catch (JSONException e) { w.log("media: " + e); }
        w.zmiana();
    }
    @Override public void odpowiedz(int id, boolean ok, String typ) {
        try { w.doStrony(new JSONObject().put("t", "odp").put("id", id).put("ok", ok).put("r", typ)); } catch (JSONException e) { /* nic */ }
    }
    @Override public void koniec(boolean przezNas, String powod) {
        boolean byl; synchronized (this) { byl = polaczono; polaczono = false; }
        if (byl) try { w.doStrony(new JSONObject().put("t", "koniec").put("user", przezNas).put("r", String.valueOf(powod))); } catch (JSONException e) { /* nic */ }
        w.koniec(przezNas, powod);
    }
    @Override public String[] nowyAdres() { return w.nowyAdres(); }
    @Override public void log(String s) { w.log(s); }

    // ------------------------------------------------------------------ strona
    synchronized JSONObject stan() {
        JSONObject o = new JSONObject();
        try {
            o.put("t", "stan").put("on", polaczono).put("laczy", laczy).put("name", nazwa).put("level", glos).put("muted", cisza).put("fixed", stala);
            if (media != null) { JSONObject m = new JSONObject(media.toString()); m.put("currentTime", pozycja()); o.put("media", m); }
        } catch (JSONException e) { /* nic */ }
        return o;
    }
    private void stanDoStrony() { w.doStrony(stan()); }
    void odStrony(JSONObject o) {
        String t = o.optString("t");
        if ("media".equals(t) && o.optJSONObject("m") != null) rzut.media(o.optJSONObject("m"), o.optInt("id", -2));
        else if ("glos".equals(t)) rzut.ustawGlosnosc(o.has("level") ? Double.valueOf(o.optDouble("level")) : null, o.has("muted") ? Boolean.valueOf(o.optBoolean("muted")) : null);
        else if ("stop".equals(t)) rzut.zatrzymaj();
    }

    // ------------------------------------------------------------------ to, co widać na ekranie blokady
    synchronized boolean polaczono() { return polaczono; }
    synchronized boolean laczy() { return laczy; }
    synchronized boolean jestMedia() { return media != null && !"IDLE".equals(media.optString("playerState", "IDLE")); }
    synchronized boolean gra() { return jestMedia() && !"PAUSED".equals(media.optString("playerState")); }
    synchronized double glos() { return cisza ? 0 : glos; }
    synchronized boolean stala() { return stala; }
    private JSONObject utwor() {
        if (media == null) return null;
        JSONArray a = media.optJSONArray("items"); int c = media.optInt("currentItemId", -1);
        for (int i = 0; a != null && i < a.length(); i++) { JSONObject x = a.optJSONObject(i); if (x != null && x.optInt("itemId", -2) == c && x.optJSONObject("media") != null) return x.optJSONObject("media"); }
        return media.optJSONObject("media");
    }
    private JSONObject opis() { JSONObject u = utwor(); return u == null ? null : u.optJSONObject("metadata"); }
    synchronized String tytul() { JSONObject m = opis(); return m == null ? "" : m.optString("title"); }
    synchronized String wykonawca() { JSONObject m = opis(); return m == null ? "" : m.optString("artist"); }
    synchronized String okladka() {
        JSONObject m = opis(); JSONArray a = m == null ? null : m.optJSONArray("images"); JSONObject x = a == null ? null : a.optJSONObject(0);
        return x == null ? null : x.optString("url", null);
    }
    synchronized double dlugosc() { JSONObject u = utwor(); double d = u == null ? 0 : u.optDouble("duration", 0); return Double.isNaN(d) ? 0 : d; }
    synchronized double pozycja() {
        if (media == null) return 0;
        double p = media.optDouble("currentTime", 0);
        if ("PLAYING".equals(media.optString("playerState"))) p += (teraz() - mediaOd) / 1000.0;
        double d = dlugosc();
        return d > 0 ? Math.min(p, d) : p;
    }
    private void polecenie(String typ, String k, Object v) {
        try { JSONObject m = new JSONObject().put("type", typ); if (k != null) m.put(k, v); rzut.media(m, -2); } catch (JSONException e) { /* nic */ }
    }
    void graj(boolean tak) { if (jestMedia() && gra() != tak) polecenie(tak ? "PLAY" : "PAUSE", null, null); }
    void przelacz() { graj(!gra()); }
    void nastepny() { polecenie("QUEUE_UPDATE", "jump", 1); }
    void poprzedni() { if (pozycja() > 3) przewin(0); else polecenie("QUEUE_UPDATE", "jump", -1); }
    void przewin(double t) { polecenie("SEEK", "currentTime", t); }
    void ustawGlos(double v) { rzut.ustawGlosnosc(v, cisza && v > 0 ? Boolean.FALSE : null); }
}
