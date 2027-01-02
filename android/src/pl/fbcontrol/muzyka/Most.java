package pl.fbcontrol.muzyka;

import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.support.customtabs.ICustomTabsCallback;
import android.support.customtabs.ICustomTabsService;
import android.util.Log;

import org.json.JSONObject;

import java.util.LinkedList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Rozmowa ze stroną odtwarzacza otwartą w Chrome (kanał postMessage z Trusted Web Activity).
 * Chrome sprawdza w .well-known/assetlinks.json („use_as_origin”), że strona i aplikacja należą do siebie.
 */
final class Most {
    static final String WERSJA = "2.7";
    private static final Uri STRONA = Uri.parse("https://muzyka.fbcontrol.pl");
    static final Handler glowny = new Handler(Looper.getMainLooper());
    private static final ExecutorService wysylka = Executors.newSingleThreadExecutor();
    private static final LinkedList<String> dziennik = new LinkedList<String>();
    private static Context app;
    private static ServiceConnection polaczenie;
    private static volatile ICustomTabsService usluga;
    private static volatile ICustomTabsCallback.Stub sesja;
    private static volatile boolean kanal, poznany;
    private static int proby;

    static void log(String s) {
        Log.i("Muzyka", s);
        synchronized (dziennik) { dziennik.add(new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.ROOT).format(new java.util.Date()) + " " + s); if (dziennik.size() > 40) dziennik.removeFirst(); }
    }
    // ------------------------------------------------------------------ co się stało, gdy aplikacja się wyłączyła
    /** Wołane na starcie każdego okna i usługi. Zapis czyta potem strona ({t:'awaria'}). */
    static void pilnuj(Context c) {
        final Context a = c.getApplicationContext(); app = a;
        Awaria.gdzie = new Awaria.Zapis() { @Override public void zapisz(String opis, boolean zamknieta) {
            a.getSharedPreferences("awaria", Context.MODE_PRIVATE).edit().putString("opis", "aplikacja " + WERSJA + (zamknieta ? " zamknięta" : " działała dalej") + "\n" + opis + "\n" + ostatnieLogi(25)).putLong("czas", System.currentTimeMillis()).commit();
        } };
        Awaria.pilnuj(Looper.getMainLooper().getThread());
        if (RzutSamsung.KLUCZ == null) { android.content.SharedPreferences p = a.getSharedPreferences("lacznik", Context.MODE_PRIVATE); String r = p.getString("r", null), k = p.getString("k", null); if (r != null && k != null) RzutSamsung.KLUCZ = new String[]{ r, k }; }
    }
    private static JSONObject awaria() {
        JSONObject o = json("awaria");
        try {
            android.content.SharedPreferences p = app.getSharedPreferences("awaria", Context.MODE_PRIVATE);
            if (p.contains("opis")) o.put("opis", p.getString("opis", "")).put("czas", p.getLong("czas", 0));
            o.put("wyjscia", wyjscia()).put("dziennik", ostatnieLogi(40));
        } catch (Exception e) { /* bez opisu */ }
        return o;
    }
    /** Dlaczego system kończył aplikację ostatnimi razami (Android 11+, sam to zapisuje). */
    private static org.json.JSONArray wyjscia() {
        org.json.JSONArray w = new org.json.JSONArray();
        try {
            Object am = app.getSystemService(Context.ACTIVITY_SERVICE);
            List<?> l = (List<?>) am.getClass().getMethod("getHistoricalProcessExitReasons", String.class, int.class, int.class).invoke(am, null, 0, 12);
            for (Object x : l) w.put(new JSONObject().put("czas", x.getClass().getMethod("getTimestamp").invoke(x)).put("powod", x.getClass().getMethod("getReason").invoke(x)).put("waga", x.getClass().getMethod("getImportance").invoke(x)).put("opis", String.valueOf(x.getClass().getMethod("getDescription").invoke(x))));
        } catch (Exception e) { /* starszy Android */ }
        return w;
    }
    /** Pokój i klucz łącznika od zalogowanej strony; pusty = wylogowano. */
    private static void klucz(JSONObject o) {
        String r = o.optString("r"), k = o.optString("k"); boolean jest = r.matches("[\\w-]{43}") && k.matches("[\\w-]{43}");
        RzutSamsung.KLUCZ = jest ? new String[]{ r, k } : null;
        android.content.SharedPreferences.Editor e = app.getSharedPreferences("lacznik", Context.MODE_PRIVATE).edit(); if (jest) e.putString("r", r).putString("k", k); else e.clear(); e.apply();
    }
    static String ostatnieLogi(int n) {
        StringBuilder b = new StringBuilder();
        synchronized (dziennik) { for (int i = Math.max(0, dziennik.size() - n); i < dziennik.size(); i++) b.append(b.length() > 0 ? "\n" : "").append(dziennik.get(i)); }
        return b.toString();
    }

    /** Połączenie z Chrome zostaje na cały czas życia aplikacji (kanał działa także po zamknięciu ekranu startowego). */
    static void podlacz(Context c, ServiceConnection nowe) {
        app = c.getApplicationContext();
        ServiceConnection stare = polaczenie; polaczenie = nowe;
        if (stare != null && stare != nowe) try { app.unbindService(stare); } catch (Exception e) { /* już rozłączone */ }
    }
    static ICustomTabsCallback.Stub sesja(ICustomTabsService s, ICustomTabsCallback.Stub dotychczasowa) {
        usluga = s; kanal = poznany = false; proby = 0;
        if (dotychczasowa != null) popros(3000);
        return sesja = dotychczasowa != null ? dotychczasowa : new Sesja();
    }
    /** Czy strona nas słyszy. Po zabiciu aplikacji przez system — nie, wtedy trzeba otworzyć odtwarzacz od nowa. */
    static boolean poznany() { return poznany; }
    static void rozlaczono(ICustomTabsService s) { if (usluga == s) { usluga = null; kanal = poznany = false; } }

    private static final class Sesja extends ICustomTabsCallback.Stub {
        @Override public void onNavigationEvent(int e, Bundle b) {
            if (sesja != this) return;
            // wczytana (nowa strona = nowy kanał) albo pokazana, a jeszcze się nie odezwała
            if (e == 2 || (e == 5 && !poznany)) { poznany = false; proby = 0; popros(0); }
        }
        @Override public void extraCallback(String n, Bundle b) { }
        @Override public void onMessageChannelReady(Bundle b) {
            if (sesja != this) return;
            kanal = true;
            wyslij(json("czesc"));
        }
        @Override public void onPostMessage(final String m, Bundle b) {
            if (sesja != this || m == null) return;
            glowny.post(new Runnable() { @Override public void run() { odbierz(m); } });
        }
        @Override public void onRelationshipValidationResult(int r, Uri o, boolean ok, Bundle b) { if (!ok) log("Chrome nie potwierdził strony"); }
    }

    private static final Runnable prosba = new Runnable() { @Override public void run() {
        if (poznany || proby >= 5) return;
        proby++;
        wysylka.execute(new Runnable() { @Override public void run() {
            ICustomTabsService u = usluga; ICustomTabsCallback.Stub s = sesja;
            if (u == null || s == null) return;
            try {
                Bundle b = new Bundle(); b.putParcelable("target_origin", STRONA);
                if (!u.requestPostMessageChannelWithExtras(s, STRONA, b)) log("Chrome odmówił kanału");
            } catch (Exception e) { log("kanał: " + e); }
        } });
        popros(4000);                                                 // gdyby strona nie odebrała portu
    } };
    private static void popros(long za) { glowny.removeCallbacks(prosba); glowny.postDelayed(prosba, za); }

    // ------------------------------------------------------------------ wspólne słuchanie w tym samym Wi-Fi
    private static final ExecutorService siec = Executors.newSingleThreadExecutor();
    private static Razem razem;
    private static WifiManager.MulticastLock odbior; private static WifiManager.WifiLock wifi;
    private static void razem(final JSONObject o) {
        siec.execute(new Runnable() { @Override public void run() {
            try {
                if (razem == null) {
                    if (!"start".equals(o.optString("co"))) return;
                    WifiManager m = (WifiManager) app.getSystemService(Context.WIFI_SERVICE);
                    odbior = m.createMulticastLock("Muzyka:razem"); odbior.setReferenceCounted(false);      // bez tego telefon nie słyszy ogłoszeń
                    wifi = m.createWifiLock(3 /* pełna wydajność */, "Muzyka:razem"); wifi.setReferenceCounted(false);
                    razem = new Razem(new Razem.Sluchacz() {
                        @Override public void razem(JSONObject x) { wyslij(x); if (!"dane".equals(x.optString("co")) && !"widze".equals(x.optString("co"))) blokady(); }
                        @Override public void log(String s) { Most.log(s); }
                    });
                }
                if ("start".equals(o.optString("co"))) odbior.acquire();
                razem.odStrony(o);
                blokady();
            } catch (Exception e) { log("razem: " + e); }
        } });
    }
    /** Wi-Fi na pełnej mocy tylko w czasie wspólnego słuchania, nasłuch tylko gdy aplikacja się ogłasza albo rozmawia. */
    private static synchronized void blokady() {
        if (razem == null) return;
        if (razem.ile() > 0) wifi.acquire(); else if (wifi.isHeld()) wifi.release();
        if (!razem.dziala() && odbior.isHeld()) odbior.release();
    }

    static JSONObject json(String t) { try { return new JSONObject().put("t", t).put("v", WERSJA); } catch (Exception e) { return new JSONObject(); } }
    static void wyslij(JSONObject o) {
        if (!kanal) return;
        final String m = o.toString();
        wysylka.execute(new Runnable() { @Override public void run() {
            ICustomTabsService u = usluga; ICustomTabsCallback.Stub s = sesja;
            if (u == null || s == null) return;
            try { int w = u.postMessage(s, m, new Bundle()); if (w < 0) { kanal = false; log("strona nie słyszy (" + w + ")"); } } catch (Exception e) { log("wiadomość: " + e); }
        } });
    }
    private static void odbierz(String m) {
        JSONObject o;
        try { o = new JSONObject(m); } catch (Exception e) { return; }
        String t = o.optString("t");
        TvService tv = TvService.ja;
        if ("razem".equals(t)) { razem(o); return; }
        if ("klucz".equals(t)) { klucz(o); return; }
        if ("awaria".equals(t)) { if (o.optBoolean("ok")) app.getSharedPreferences("awaria", Context.MODE_PRIVATE).edit().clear().apply(); else wyslij(awaria()); return; }
        if ("czesc".equals(t) || "stan".equals(t)) {
            poznany = true; glowny.removeCallbacks(prosba);
            wyslij(tv != null ? tv.stan() : json("stan"));
        } else if ("wybierz".equals(t)) {
            if (WyborActivity.ja == null) try { app.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("fbcmuzyka://tv/" + o.optString("co", "wybierz"))).setClass(app, WyborActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            catch (Exception e) { log("okno: " + e); wyslij(json("anulowano")); }
        } else if (tv != null) tv.odStrony(o);
    }
}
