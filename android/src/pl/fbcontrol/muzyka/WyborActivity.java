package pl.fbcontrol.muzyka;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Bundle;
import android.os.PowerManager;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.LinkedHashMap;
import java.util.LinkedList;
import java.util.Map;

/** Okno „Wybierz telewizor” nad odtwarzaczem. Otwiera je strona: intent://tv/wybierz albo /ostatni (od razu z ostatnim). */
public class WyborActivity extends Activity {
    static volatile WyborActivity ja;
    private final Map<String, Szukaj.Tv> znalezione = new LinkedHashMap<String, Szukaj.Tv>();
    private LinearLayout lista;
    private TextView info, tytul, inny;
    private Szukaj szukaj;
    private NsdManager nsd; private NsdManager.DiscoveryListener nasluch;
    private final LinkedList<NsdServiceInfo> doSprawdzenia = new LinkedList<NsdServiceInfo>(); private boolean sprawdza;
    private boolean laczy, gotowe, ostatni, wTle;

    static void udaloSie() { final WyborActivity a = ja; if (a != null) a.runOnUiThread(new Runnable() { @Override public void run() { a.sukces(); } }); }
    /** false: okna już nie ma, więc wiadomość musi pokazać strona. */
    static boolean nieUdaloSie(final String powod) { final WyborActivity a = ja; if (a == null || a.wTle || a.isFinishing()) return false; a.runOnUiThread(new Runnable() { @Override public void run() { a.porazka(powod); } }); return true; }

    static void powiedz(final String t) { final WyborActivity a = ja; if (a != null) a.runOnUiThread(new Runnable() { @Override public void run() { if (a.laczy) a.info.setText(t); } }); }

    private int dp(float v) { return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics())); }
    private TextView tekst(String t, float sp, int kolor, boolean gruby) {
        TextView v = new TextView(this); v.setText(t); v.setTextSize(sp); v.setTextColor(kolor);
        if (gruby) v.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        return v;
    }

    @Override protected void onCreate(Bundle stan) {
        super.onCreate(stan);
        Most.pilnuj(this);
        ja = this;
        FrameLayout tlo = new FrameLayout(this);
        tlo.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { schowaj(); } });
        final LinearLayout arkusz = new LinearLayout(this); arkusz.setOrientation(LinearLayout.VERTICAL); arkusz.setClickable(true);
        GradientDrawable g = new GradientDrawable(); g.setColor(0xff282828); float r = dp(16); g.setCornerRadii(new float[]{ r, r, r, r, 0, 0, 0, 0 });
        arkusz.setBackground(g); arkusz.setPadding(0, dp(20), 0, dp(16));
        tytul = tekst("Wybierz telewizor", 20, Color.WHITE, true); tytul.setPadding(dp(20), 0, dp(20), dp(8)); arkusz.addView(tytul);
        lista = new LinearLayout(this); lista.setOrientation(LinearLayout.VERTICAL);
        ScrollView przewijanie = new ScrollView(this); przewijanie.addView(lista); arkusz.addView(przewijanie, new LinearLayout.LayoutParams(-1, -2, 1));
        info = tekst("Szukam telewizora…", 15, 0xffb3b3b3, false); info.setPadding(dp(20), dp(10), dp(20), dp(10)); info.setLineSpacing(0, 1.15f); arkusz.addView(info);
        inny = tekst("Inny telewizor", 16, Color.WHITE, true); inny.setGravity(Gravity.CENTER); inny.setMinHeight(dp(48)); klikalne(inny); inny.setVisibility(View.GONE);
        inny.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) {
            TvService t = TvService.ja; if (t != null) t.anuluj();
            laczy = ostatni = false; inny.setVisibility(View.GONE); lista.setVisibility(View.VISIBLE); tytul.setText("Wybierz telewizor"); info.setText(znalezione.isEmpty() ? "Szukam telewizora…" : "");
        } });
        arkusz.addView(inny, new LinearLayout.LayoutParams(-1, -2));
        TextView anuluj = tekst("Anuluj", 16, 0xffdcb766, true); anuluj.setGravity(Gravity.CENTER); anuluj.setMinHeight(dp(48)); klikalne(anuluj);
        anuluj.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { finish(); } });
        arkusz.addView(anuluj, new LinearLayout.LayoutParams(-1, -2));
        FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM); p.topMargin = dp(80);
        tlo.addView(arkusz, p);
        tlo.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() { @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets w) { arkusz.setPadding(0, dp(20), 0, dp(16) + w.getSystemWindowInsetBottom()); return w; } });
        setContentView(tlo);

        Uri u = getIntent().getData();
        ostatni = u != null && "ostatni".equals(u.getLastPathSegment());
        TvService t = TvService.ja;
        if (t != null && t.polaczono()) { Most.wyslij(t.stan()); gotowe = true; finish(); return; }
        SharedPreferences z = TvService.pamiec(this);
        if (z.getInt("port", 8009) == 0 && z.getString("ip", null) != null) {      // Samsung z naszą aplikacją: jedno dotknięcie włącza go i przenosi na Muzykę
            Szukaj.Tv tv = new Szukaj.Tv(); tv.id = z.getString("id", ""); tv.nazwa = z.getString("nazwa", "telewizor"); tv.model = ""; tv.ip = z.getString("ip", ""); tv.port = 0;
            ostatni = false; polacz(tv, null); inny.setVisibility(View.VISIBLE); szukajTv(); return;
        }
        if (ostatni && z.getString("ip", null) != null) {
            Szukaj.Tv tv = new Szukaj.Tv(); tv.id = z.getString("id", ""); tv.nazwa = z.getString("nazwa", "telewizor"); tv.model = ""; tv.ip = z.getString("ip", ""); tv.port = z.getInt("port", 8009);
            polacz(tv, z.getString("sesja", null));
        }
        szukajTv();
    }
    private void klikalne(View v) {
        TypedValue t = new TypedValue(); getTheme().resolveAttribute(android.R.attr.selectableItemBackground, t, true);
        v.setBackgroundResource(t.resourceId); v.setClickable(true);
    }

    // ------------------------------------------------------------------ szukanie: własne pytanie mDNS i systemowe wyszukiwanie naraz
    private void szukajTv() {
        final Szukaj s = szukaj = new Szukaj();
        new Thread(new Runnable() { @Override public void run() { s.szukaj(60000, new Szukaj.Znaleziono() { @Override public void tv(final Szukaj.Tv t) { runOnUiThread(new Runnable() { @Override public void run() { dodaj(t); } }); } }); } }, "szukaj").start();
        try {
            nsd = (NsdManager) getSystemService(NSD_SERVICE);
            nasluch = new NsdManager.DiscoveryListener() {
                @Override public void onDiscoveryStarted(String t) { }
                @Override public void onDiscoveryStopped(String t) { }
                @Override public void onStartDiscoveryFailed(String t, int e) { Most.log("szukanie: " + e); }
                @Override public void onStopDiscoveryFailed(String t, int e) { }
                @Override public void onServiceFound(final NsdServiceInfo i) { runOnUiThread(new Runnable() { @Override public void run() { doSprawdzenia.add(i); sprawdz(); } }); }
                @Override public void onServiceLost(NsdServiceInfo i) { }
            };
            nsd.discoverServices("_googlecast._tcp.", NsdManager.PROTOCOL_DNS_SD, nasluch);
        } catch (Exception e) { nasluch = null; }
        Most.glowny.postDelayed(podpowiedz, 7000);
    }
    private final Runnable podpowiedz = new Runnable() { @Override public void run() {
        if (ja == WyborActivity.this && !laczy && znalezione.isEmpty()) info.setText("Nie widzę telewizora. Włącz go i sprawdź, czy telefon jest w tym samym Wi-Fi. Szukam dalej…");
    } };
    private void sprawdz() {
        if (sprawdza || doSprawdzenia.isEmpty() || nsd == null || isFinishing()) return;
        sprawdza = true;
        try {
            nsd.resolveService(doSprawdzenia.removeFirst(), new NsdManager.ResolveListener() {
                @Override public void onResolveFailed(NsdServiceInfo i, int e) { dalej(); }
                @Override public void onServiceResolved(NsdServiceInfo i) {
                    try {
                        final Szukaj.Tv t = new Szukaj.Tv(); Map<String, byte[]> a = i.getAttributes();
                        t.ip = i.getHost().getHostAddress(); t.port = i.getPort(); t.id = pole(a, "id", i.getServiceName()); t.nazwa = pole(a, "fn", "Telewizor"); t.model = pole(a, "md", "");
                        if (t.ip.indexOf(':') < 0) runOnUiThread(new Runnable() { @Override public void run() { dodaj(t); } });
                    } catch (Exception e) { /* pomijamy */ }
                    dalej();
                }
                private void dalej() { runOnUiThread(new Runnable() { @Override public void run() { sprawdza = false; sprawdz(); } }); }
            });
        } catch (Exception e) { sprawdza = false; }
    }
    private static String pole(Map<String, byte[]> a, String k, String zamiast) { try { byte[] b = a.get(k); return b == null || b.length == 0 ? zamiast : new String(b, "UTF-8"); } catch (Exception e) { return zamiast; } }

    private void dodaj(final Szukaj.Tv t) {
        if (isFinishing() || znalezione.containsKey(t.id)) return;
        znalezione.put(t.id, t);
        if (!laczy) info.setText("");
        LinearLayout w = new LinearLayout(this); w.setGravity(Gravity.CENTER_VERTICAL); w.setMinimumHeight(dp(64)); w.setPadding(dp(20), dp(8), dp(20), dp(8)); klikalne(w);
        ImageView o = new ImageView(this); o.setImageResource(R.drawable.ic_tv); w.addView(o, new LinearLayout.LayoutParams(dp(28), dp(28)));
        LinearLayout n = new LinearLayout(this); n.setOrientation(LinearLayout.VERTICAL); n.setPadding(dp(16), 0, 0, 0);
        n.addView(tekst(t.nazwa, 17, Color.WHITE, true));
        if (!t.model.isEmpty() && !t.model.equals(t.nazwa)) n.addView(tekst(t.model, 14, 0xffb3b3b3, false));
        w.addView(n, new LinearLayout.LayoutParams(0, -2, 1));
        w.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { polacz(t, null); } });
        boolean uzywany = t.id.equals(TvService.pamiec(this).getString("id", ""));
        lista.addView(w, uzywany ? 0 : lista.getChildCount(), new LinearLayout.LayoutParams(-1, -2));
    }

    // ------------------------------------------------------------------ łączenie
    private void polacz(Szukaj.Tv t, String sesja) {
        laczy = true; lista.setVisibility(View.GONE); tytul.setText(t.nazwa); info.setText("Łączę…");
        if (!TvService.polacz(this, t.id, t.nazwa, t.ip, t.port, sesja)) porazka("nie połączył się, bo system nie pozwolił na działanie w tle");
    }
    /** Dotknięcie obok okna albo „wstecz” w czasie łączenia: okno znika, a telewizor włącza się dalej w tle. Przerywa tylko „Anuluj”. */
    private void schowaj() { if (laczy && !gotowe) { wTle = true; Most.wyslij(informacja()); } finish(); }
    private static org.json.JSONObject informacja() { try { return Most.json("info").put("txt", "Telewizor włącza się w tle. Muzyka zagra na nim, gdy się obudzi."); } catch (org.json.JSONException e) { return Most.json("info"); } }
    @Override public void onBackPressed() { schowaj(); }
    private void sukces() {
        if (gotowe) return;
        gotowe = true;
        // Raz: zgoda na działanie w tle, żeby oszczędzanie baterii nie zrywało połączenia.
        SharedPreferences p = TvService.pamiec(this);
        try {
            if (!p.getBoolean("pytanoOBaterie", false) && !((PowerManager) getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName())) {
                p.edit().putBoolean("pytanoOBaterie", true).apply();
                startActivity(new Intent("android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS", Uri.parse("package:" + getPackageName())));
            }
        } catch (Exception e) { /* bez tej zgody też działa, tylko mniej pewnie */ }
        // Gdy strona straciła kontakt z aplikacją, NIE otwieramy odtwarzacza od nowa (wyglądało to jak wyrzucenie z aplikacji, 02.01.2027):
        // most.js po powrocie na stronę sam to zauważa i przejmuje telewizor przez łącznik.
        if (!Most.poznany()) Most.log("strona nie ma kontaktu z aplikacją");
        finish();
    }
    private void porazka(String powod) {
        if (gotowe || isFinishing()) return;
        laczy = false; inny.setVisibility(View.GONE); lista.setVisibility(View.VISIBLE); tytul.setText("Wybierz telewizor");
        if (ostatni && "zamknięty na telewizorze".equals(powod)) {      // odtwarzacz na telewizorze już zamknięty: uruchamiamy go od nowa
            ostatni = false; SharedPreferences z = TvService.pamiec(this); Szukaj.Tv t = new Szukaj.Tv();
            t.id = z.getString("id", ""); t.nazwa = z.getString("nazwa", "telewizor"); t.model = ""; t.ip = z.getString("ip", ""); t.port = z.getInt("port", 8009);
            polacz(t, null); return;
        }
        info.setText("Telewizor " + (powod == null || powod.isEmpty() ? "nie odpowiada" : powod) + ". Włącz go i spróbuj jeszcze raz.\n\n" + Most.ostatnieLogi(3));
    }

    @Override protected void onDestroy() {
        if (ja == this) ja = null;
        Most.glowny.removeCallbacks(podpowiedz);
        if (szukaj != null) { final Szukaj s = szukaj; new Thread(new Runnable() { @Override public void run() { s.stop(); } }).start(); }
        if (nsd != null && nasluch != null) try { nsd.stopServiceDiscovery(nasluch); } catch (Exception e) { /* nic */ }
        if (!gotowe && !wTle) { TvService t = TvService.ja; if (t != null) t.anuluj(); Most.wyslij(Most.json("anulowano")); }
        super.onDestroy();
    }
}
