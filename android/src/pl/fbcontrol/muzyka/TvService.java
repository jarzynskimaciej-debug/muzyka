package pl.fbcontrol.muzyka;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.MediaMetadata;
import android.media.VolumeProvider;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.wifi.WifiManager;
import android.os.IBinder;
import android.os.PowerManager;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Stałe połączenie z telewizorem. Działa przy zgaszonym ekranie i po zamknięciu odtwarzacza:
 * jako usługa pierwszoplanowa z powiadomieniem, na którym (i na ekranie blokady) są przyciski do telewizora.
 */
public class TvService extends Service {
    static volatile TvService ja;
    private static final String POLACZ = "polacz", KLAWISZ = "klawisz";
    private static final long WAZNE = 12 * 3600000L, MAX_SZUKANIA = 20 * 60000L;
    private Sterownik st;
    private MediaSession ms;
    private PowerManager.WakeLock czuwaj;
    private WifiManager.WifiLock wifi;
    private ConnectivityManager.NetworkCallback siec;
    private VolumeProvider glos;
    private String id = "", nazwa = "telewizor", opisany = "", zapisana = "";
    private long zapisano; private int ostatniNr;
    private String okladkaUrl; private Bitmap okladka;

    // ------------------------------------------------------------------ uruchamianie
    static SharedPreferences pamiec(Context c) { return c.getSharedPreferences("telewizor", MODE_PRIVATE); }
    static boolean polacz(Context c, String id, String nazwa, String ip, int port, String sesja) {
        return uruchom(c, new Intent(c, TvService.class).setAction(POLACZ).putExtra("id", id).putExtra("nazwa", nazwa).putExtra("ip", ip).putExtra("port", port).putExtra("sesja", sesja));
    }
    private static boolean uruchom(Context c, Intent i) {
        try { Context.class.getMethod("startForegroundService", Intent.class).invoke(c, i); return true; }   // API 26; budujemy z biblioteką API 23
        catch (Exception e) { Most.log("usługa: " + (e.getCause() != null ? e.getCause() : e)); return false; }
    }
    /** Po otwarciu aplikacji: jeśli telewizor niedawno grał, sprawdź, czy gra dalej, i przejmij przyciski. */
    static void wznow(Context c) {
        SharedPreferences p = pamiec(c); String s = p.getString("sesja", null);
        if (ja != null || s == null || System.currentTimeMillis() - p.getLong("czas", 0) > WAZNE) return;
        polacz(c, p.getString("id", ""), p.getString("nazwa", "telewizor"), p.getString("ip", ""), p.getInt("port", 8009), s);
    }

    @Override public void onCreate() {
        super.onCreate();
        Most.pilnuj(this);
        ja = this;
        czuwaj = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Muzyka:telewizor");
        czuwaj.setReferenceCounted(false);
        wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(3 /* pełna wydajność */, "Muzyka:telewizor");
        wifi.setReferenceCounted(false);
        ms = new MediaSession(this, "Muzyka na telewizorze");
        ms.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        ms.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { if (st != null) st.graj(true); }
            @Override public void onPause() { if (st != null) st.graj(false); }
            @Override public void onSkipToNext() { if (st != null) st.nastepny(); }
            @Override public void onSkipToPrevious() { if (st != null) st.poprzedni(); }
            @Override public void onSeekTo(long t) { if (st != null) st.przewin(t / 1000.0); }
            @Override public void onStop() { if (st != null) st.rzut().zatrzymaj(); }
        }, Most.glowny);
        siec = new ConnectivityManager.NetworkCallback() { @Override public void onAvailable(Network n) { Sterownik s = st; if (s != null) s.rzut().obudz(); } };
        try { ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).registerNetworkCallback(new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build(), siec); }
        catch (Exception e) { siec = null; }
    }

    @Override public int onStartCommand(Intent i, int flagi, int nr) {
        ja = this; ostatniNr = nr;
        naPierwszyPlan();
        if (i == null) {                                   // system uruchomił usługę po przerwie
            SharedPreferences p = pamiec(this); String s = p.getString("sesja", null);
            if (st == null) { if (s == null) { zakoncz(); return START_NOT_STICKY; } zacznij(p.getString("id", ""), p.getString("nazwa", "telewizor"), p.getString("ip", ""), p.getInt("port", 8009), s); }
        } else if (POLACZ.equals(i.getAction())) {
            String nowe = i.getStringExtra("id");
            if (st != null && st.polaczono() && id.equals(nowe)) { st.rzut().przywolaj(); Most.wyslij(st.stan()); WyborActivity.udaloSie(); }
            else zacznij(nowe, i.getStringExtra("nazwa"), i.getStringExtra("ip"), i.getIntExtra("port", 8009), i.getStringExtra("sesja"));
        } else if (KLAWISZ.equals(i.getAction())) {
            if (st == null) { zakoncz(); return START_NOT_STICKY; }
            String co = i.getStringExtra("co");
            if ("nast".equals(co)) st.nastepny(); else if ("poprz".equals(co)) st.poprzedni(); else if ("stop".equals(co)) st.rzut().zatrzymaj(); else st.przelacz();
        }
        return START_STICKY;
    }
    private void zacznij(String nid, String nnazwa, String ip, int port, String sesja) {
        if (st != null) { Sterownik stary = st; st = null; stary.rzut().porzuc(); }
        id = nid == null ? "" : nid; nazwa = nnazwa == null ? "telewizor" : nnazwa; opisany = ""; zapisana = "";
        final Wyj w = new Wyj();
        st = w.s = new Sterownik(nazwa, w);
        czuwaj.acquire(); try { wifi.acquire(); } catch (Exception e) { /* i tak działa */ }
        ms.setActive(true);
        Most.log("łączę: " + nazwa + " " + ip + (sesja != null ? " (wznowienie)" : ""));
        st.start(ip, port, id, sesja, MAX_SZUKANIA);
        odswiez();
    }

    /** Zdarzenia z jednego połączenia; po rozpoczęciu nowego stare już nic nie zmienia. */
    private final class Wyj implements Sterownik.Wyjscie {
        Sterownik s;
        @Override public void doStrony(JSONObject o) { if (s == st) Most.wyslij(o); }
        @Override public void zmiana() { Most.glowny.removeCallbacks(odswiezanie); Most.glowny.postDelayed(odswiezanie, 60); }
        @Override public void koniec(final boolean przezNas, final String powod) {
            Most.glowny.post(new Runnable() { @Override public void run() {
                if (s != st) return;
                Most.log("koniec: " + powod);
                st = null;
                if (!"zgubiony".equals(powod)) pamiec(TvService.this).edit().remove("sesja").apply();
                if (!WyborActivity.nieUdaloSie(powod) && !przezNas) try { Most.wyslij(Most.json("anulowano").put("r", String.valueOf(powod))); } catch (Exception e) { /* nic */ }      // okno schowane: mówi to strona
                zakoncz();
            } });
        }
        @Override public String[] nowyAdres() {
            final String[][] a = new String[1][]; final Szukaj sz = new Szukaj();
            sz.szukaj(2500, new Szukaj.Znaleziono() { @Override public void tv(Szukaj.Tv t) { if (t.id.equals(id)) { a[0] = new String[]{ t.ip, String.valueOf(t.port) }; sz.stop(); } } });
            return a[0];
        }
        @Override public void log(String s) { Most.log(s); }
        @Override public void info(String t) { if (s == st) WyborActivity.powiedz(t); }
    }
    private final Runnable odswiezanie = new Runnable() { @Override public void run() { odswiez(); } };

    JSONObject stan() { Sterownik s = st; return s != null ? s.stan() : Most.json("stan"); }
    void odStrony(JSONObject o) { Sterownik s = st; if (s != null) s.odStrony(o); }
    boolean polaczono() { Sterownik s = st; return s != null && s.polaczono(); }

    // ------------------------------------------------------------------ powiadomienie i ekran blokady
    private void odswiez() {
        Sterownik s = st;
        if (s == null) return;
        if (s.polaczono()) {
            WyborActivity.udaloSie();
            String ses = s.rzut().sesja(); long t = System.currentTimeMillis();
            if (ses != null && (!ses.equals(zapisana) || t - zapisano > 60000)) {
                zapisana = ses; zapisano = t;
                pamiec(this).edit().putString("id", id).putString("nazwa", nazwa).putString("ip", s.rzut().ip()).putInt("port", s.rzut().port()).putString("sesja", ses).putLong("czas", t).apply();
            }
        }
        long dl = Math.round(s.dlugosc() * 1000);
        ms.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO | PlaybackState.ACTION_STOP)
                .setState(s.gra() ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, Math.round(s.pozycja() * 1000), s.gra() ? 1f : 0f).build());
        glosnosc(s);
        String obraz = s.okladka();
        if (obraz == null ? okladkaUrl != null : !obraz.equals(okladkaUrl)) { okladkaUrl = obraz; okladka = null; if (obraz != null) pobierz(obraz); }
        String o = s.tytul() + "|" + opis(s) + "|" + dl + "|" + s.gra() + "|" + (okladka != null) + "|" + okladkaUrl;
        if (o.equals(opisany)) return;
        opisany = o;
        MediaMetadata.Builder m = new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, tytul(s)).putString(MediaMetadata.METADATA_KEY_ARTIST, opis(s));
        if (dl > 0) m.putLong(MediaMetadata.METADATA_KEY_DURATION, dl);
        if (okladka != null) m.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, okladka);
        ms.setMetadata(m.build());
        naPierwszyPlan();
    }
    private String tytul(Sterownik s) { return s == null || s.tytul().isEmpty() ? "Muzyka" : s.tytul(); }
    private String opis(Sterownik s) { return (s == null || s.laczy() ? "Łączę z: " : !s.jestMedia() ? "Połączono z: " : s.gra() ? "Gra na: " : "Pauza na: ") + nazwa; }

    private void glosnosc(final Sterownik s) {
        if (s.stala()) { if (glos != null) { glos = null; ms.setPlaybackToLocal(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build()); } return; }
        final int ile = (int) Math.round(s.glos() * 25);
        if (glos == null) {
            // boczne przyciski telefonu zmieniają głośność telewizora
            glos = new VolumeProvider(VolumeProvider.VOLUME_CONTROL_ABSOLUTE, 25, ile) {
                @Override public void onSetVolumeTo(int v) { ustaw(v); }
                @Override public void onAdjustVolume(int d) { if (d != 0) ustaw(getCurrentVolume() + d); }
                private void ustaw(int v) { v = Math.max(0, Math.min(25, v)); setCurrentVolume(v); Sterownik x = st; if (x != null) x.ustawGlos(v / 25.0); }
            };
            ms.setPlaybackToRemote(glos);
        } else if (glos.getCurrentVolume() != ile) glos.setCurrentVolume(ile);
    }

    private PendingIntent klawisz(int nr, String co) {
        return PendingIntent.getService(this, nr, new Intent(this, TvService.class).setAction(KLAWISZ).putExtra("co", co), PendingIntent.FLAG_UPDATE_CURRENT | 0x04000000 /* IMMUTABLE */);
    }
    private Notification.Action przycisk(int obraz, String opis, int nr, String co) { return new Notification.Action.Builder(Icon.createWithResource(this, obraz), opis, klawisz(nr, co)).build(); }
    private void naPierwszyPlan() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            Class<?> kk = Class.forName("android.app.NotificationChannel");
            Object kanal = kk.getConstructor(String.class, CharSequence.class, int.class).newInstance("tv", "Telewizor", 2);
            kk.getMethod("setShowBadge", boolean.class).invoke(kanal, false);
            NotificationManager.class.getMethod("createNotificationChannel", kk).invoke(nm, kanal);
            Sterownik s = st; boolean gra = s != null && s.gra();
            Notification.Builder b = Notification.Builder.class.getConstructor(Context.class, String.class).newInstance(this, "tv");
            Intent otworz = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setClass(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
            b.setSmallIcon(R.drawable.ic_tv).setContentTitle(tytul(s)).setContentText(opis(s)).setLargeIcon(okladka).setOngoing(true).setShowWhen(false)
                    .setVisibility(Notification.VISIBILITY_PUBLIC).setCategory(Notification.CATEGORY_TRANSPORT).setColor(0xffdcb766)
                    .setContentIntent(PendingIntent.getActivity(this, 0, otworz, PendingIntent.FLAG_UPDATE_CURRENT | 0x04000000))
                    .addAction(przycisk(R.drawable.ic_poprz, "Poprzednia", 1, "poprz"))
                    .addAction(gra ? przycisk(R.drawable.ic_pauza, "Pauza", 2, "pauza") : przycisk(R.drawable.ic_graj, "Graj", 2, "pauza"))
                    .addAction(przycisk(R.drawable.ic_nast, "Następna", 3, "nast"))
                    .addAction(przycisk(R.drawable.ic_stop, "Zatrzymaj na telewizorze", 4, "stop"))
                    .setStyle(new Notification.MediaStyle().setMediaSession(ms.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
            startForeground(1, b.build());
        } catch (Exception e) { Most.log("powiadomienie: " + (e.getCause() != null ? e.getCause() : e)); }
    }
    private void pobierz(final String adres) {
        new Thread(new Runnable() { @Override public void run() {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(adres).openConnection();
                c.setConnectTimeout(8000); c.setReadTimeout(12000);
                InputStream in = c.getInputStream(); ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384];
                for (int n; (n = in.read(b)) > 0 && o.size() < 4 << 20; ) o.write(b, 0, n);
                in.close();
                byte[] d = o.toByteArray();
                BitmapFactory.Options op = new BitmapFactory.Options(); op.inJustDecodeBounds = true; BitmapFactory.decodeByteArray(d, 0, d.length, op);
                op.inJustDecodeBounds = false; op.inSampleSize = 1; while (Math.max(op.outWidth, op.outHeight) / op.inSampleSize > 640) op.inSampleSize *= 2;
                final Bitmap x = BitmapFactory.decodeByteArray(d, 0, d.length, op);
                Most.glowny.post(new Runnable() { @Override public void run() { if (x != null && adres.equals(okladkaUrl)) { okladka = x; odswiez(); } } });
            } catch (Exception e) { /* bez okładki */ }
        } }, "okladka").start();
    }

    // ------------------------------------------------------------------ koniec
    private void zakoncz() {
        Most.glowny.removeCallbacks(odswiezanie);
        ja = null;
        stopForeground(true);
        stopSelf(ostatniNr);           // jeśli właśnie przyszło nowe połączenie, usługa zostaje
    }
    /** Anulowanie z okna wyboru: przestań łączyć. */
    void anuluj() { if (st != null && !st.polaczono()) { Sterownik s = st; st = null; s.rzut().porzuc(); zakoncz(); } }
    @Override public void onDestroy() {
        if (ja == this) ja = null;
        if (st != null) { st.rzut().porzuc(); st = null; }
        if (siec != null) try { ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(siec); } catch (Exception e) { /* nic */ }
        if (czuwaj.isHeld()) czuwaj.release();
        if (wifi.isHeld()) wifi.release();
        ms.setActive(false); ms.release();
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent i) { return null; }
}
