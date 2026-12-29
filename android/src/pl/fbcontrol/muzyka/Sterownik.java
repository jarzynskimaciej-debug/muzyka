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
        void info(String s);
    }
    private final Wyjscie w;
    final String nazwa;
    private Rzut rzut;
    private JSONObject media;                         // złożony stan odtwarzacza w telewizorze
    private long mediaOd;
    private boolean polaczono, laczy = true;
    private double glos = 1; private boolean cisza, stala;
    // co strona wysłała na telewizor — żeby po błędzie grać dalej także wtedy, gdy telefon śpi
    private JSONObject ladowanie; private JSONArray kolejka; private boolean ratuje; private int bledy; private long bladOd;

    Sterownik(String nazwa, Wyjscie w) { this.nazwa = nazwa; this.w = w; }
    /** port 0: Samsung z własną aplikacją FBC Muzyka (id = jego adres do budzenia). */
    void start(String ip, int port, String id, String sesja, long maxSzukania) {
        rzut = port == 0 ? new RzutSamsung(ip, id, sesja == null, maxSzukania, this) : new Rzut(ip, port, sesja, maxSzukania, this);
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
            if (s != null && rzut.port() != 0 && "IDLE".equals(s.optString("playerState")) && "ERROR".equals(s.optString("idleReason"))) ratuj();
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
    @Override public void info(String s) { w.info(s); }
    @Override public void strona(JSONObject o) { w.doStrony(o); }

    // ------------------------------------------------------------------ strona
    synchronized JSONObject stan() {
        JSONObject o = new JSONObject();
        try {
            o.put("t", "stan").put("on", polaczono).put("laczy", laczy).put("name", nazwa).put("level", glos).put("muted", cisza).put("fixed", stala);
            rzut.dodatki(o);
            if (media != null) { JSONObject m = new JSONObject(media.toString()); m.put("currentTime", pozycja()); o.put("media", m); }
        } catch (JSONException e) { /* nic */ }
        return o;
    }
    private void stanDoStrony() { w.doStrony(stan()); }
    void odStrony(JSONObject o) {
        String t = o.optString("t");
        if ("media".equals(t) && o.optJSONObject("m") != null) { zapamietaj(o.optJSONObject("m")); rzut.media(o.optJSONObject("m"), o.optInt("id", -2)); }
        else if ("glos".equals(t)) rzut.ustawGlosnosc(o.has("level") ? Double.valueOf(o.optDouble("level")) : null, o.has("muted") ? Boolean.valueOf(o.optBoolean("muted")) : null);
        else if ("stop".equals(t)) rzut.zatrzymaj();
        else if ("przywolaj".equals(t)) rzut.przywolaj();
        else rzut.surowe(o);
    }

    // ------------------------------------------------------------------ telewizor nie wczytał utworu (np. chwilowy brak internetu)
    private static String idUtworu(JSONObject media) { JSONObject c = media == null ? null : media.optJSONObject("customData"); return c == null ? null : c.optString("id", null); }
    private int gdzie(String id) {
        for (int i = 0; id != null && kolejka != null && i < kolejka.length(); i++) { JSONObject x = kolejka.optJSONObject(i); if (x != null && id.equals(idUtworu(x.optJSONObject("media")))) return i; }
        return -1;
    }
    private synchronized void zapamietaj(JSONObject m) {
        try {
            String typ = m.optString("type");
            if ("LOAD".equals(typ) && m.optJSONObject("queueData") != null) { ladowanie = new JSONObject(m.toString()); kolejka = ladowanie.getJSONObject("queueData").optJSONArray("items"); }
            else if ("QUEUE_REMOVE".equals(typ) && kolejka != null) {       // strona wymienia wszystko po bieżącym utworze
                int g = gdzie(idUtworu(utwor())); JSONArray n = new JSONArray();
                for (int i = 0; i <= g; i++) n.put(kolejka.get(i));
                if (g >= 0) kolejka = n;
            } else if ("QUEUE_INSERT".equals(typ) && kolejka != null) {
                JSONArray a = m.optJSONArray("items");
                for (int i = 0; a != null && i < a.length(); i++) kolejka.put(a.get(i));
            }
        } catch (JSONException e) { /* bez ratowania */ }
    }
    private void ratuj() {
        if (ratuje || ladowanie == null || kolejka == null || kolejka.length() == 0) return;
        ratuje = true;
        new Thread(new Runnable() { @Override public void run() {
            try { Thread.sleep(1500); } catch (InterruptedException e) { /* od razu */ }
            nastepnyPoBledzie();
        } }, "ratunek").start();
    }
    private boolean bezFilmu() throws JSONException {
        boolean byl = false;
        for (int k = 0; k < kolejka.length(); k++) {
            JSONObject x = kolejka.getJSONObject(k).optJSONObject("media"); String u = x == null ? "" : x.optString("contentId"); int p = u.indexOf(".mp4?k=");
            if (p < 0) continue;
            int v = u.indexOf("&v="); byl = true;
            x.put("contentId", u.substring(0, p) + ".m4a" + (v > 0 ? u.substring(p + 4, v) : u.substring(p + 4))).put("contentType", "audio/mp4");
        }
        return byl;
    }
    private synchronized void nastepnyPoBledzie() {
        ratuje = false;
        if (!polaczono || jestMedia()) return;
        if (teraz() - bladOd > 120000) bledy = 0;
        bladOd = teraz();
        if (++bledy > 3) { w.log("telewizor nie wczytuje muzyki"); return; }
        try {
            int g = gdzie(idUtworu(utwor())), i = (g + 1) % kolejka.length();
            // telewizor nie pokazał filmu z tekstem: ten sam utwór, ale sam dźwięk (i tak już do końca tej kolejki)
            if (g >= 0 && bezFilmu()) i = g;
            JSONObject m = new JSONObject(ladowanie.toString());
            String powt = media == null ? "" : media.optString("repeatMode", "");
            JSONObject q = m.getJSONObject("queueData").put("items", kolejka).put("startIndex", i).put("startTime", 0);
            if (!powt.isEmpty()) q.put("repeatMode", powt);
            m.put("media", kolejka.getJSONObject(i).get("media")).put("currentTime", 0).put("autoplay", true);
            w.log("błąd wczytywania, gram następny");
            rzut.media(m, -2);
        } catch (JSONException e) { w.log("ratunek: " + e); }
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
    private JSONObject opis() {
        JSONObject u = utwor(), m = u == null ? null : u.optJSONObject("metadata");
        if (m == null && media != null && media.optJSONObject("media") != null) m = media.optJSONObject("media").optJSONObject("metadata");
        return m;
    }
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
