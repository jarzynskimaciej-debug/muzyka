package pl.fbcontrol.muzyka;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.support.customtabs.ICustomTabsCallback;
import android.support.customtabs.ICustomTabsService;
import android.widget.Toast;

import java.util.List;

/**
 * Muzyka — aplikacja na Androida („Trusted Web Activity”): otwiera odtwarzacz na pełnym ekranie
 * w silniku Chrome. Granie w tle, przyciski na ekranie blokady i zapisane utwory obsługuje Chrome.
 */
public class MainActivity extends Activity {
    private static final Uri ADRES = Uri.parse("https://muzyka.fbcontrol.pl/");
    private static final String USLUGA = "android.support.customtabs.action.CustomTabsService";
    private static final String CHROME = "com.android.chrome";
    private static final String TWA = "androidx.browser.trusted.category.TrustedWebActivities";

    private final Handler glowny = new Handler(Looper.getMainLooper());
    private boolean polaczono;
    private boolean otwarto;
    private String przegladarka;

    private ICustomTabsCallback.Stub sesja;

    /** Żyje dłużej niż ekran startowy, więc nie trzyma go po otwarciu odtwarzacza. */
    private static final class Polaczenie implements ServiceConnection {
        MainActivity ekran; private ICustomTabsService chrome; private ICustomTabsCallback.Stub sesja;
        @Override public void onServiceConnected(ComponentName n, IBinder b) {
            boolean ok = false;
            try {
                chrome = ICustomTabsService.Stub.asInterface(b);
                chrome.warmup(0);
                sesja = Most.sesja(chrome, sesja);       // po restarcie Chrome — ta sama sesja
                ok = chrome.newSession(sesja);
            } catch (Exception e) { /* niżej otwarcie zwykłe */ }
            MainActivity m = ekran; ekran = null;
            if (m != null) { m.sesja = sesja; m.otworz(ok); }
        }
        @Override public void onServiceDisconnected(ComponentName n) { Most.rozlaczono(chrome); }
    }

    @Override protected void onCreate(Bundle stan) {
        super.onCreate(stan);
        Most.pilnuj(this);
        if (stan != null && stan.getBoolean("otwarto")) { finish(); return; }
        TvService.wznow(this);
        przegladarka = znajdzPrzegladarke();
        if (przegladarka == null) { otworzZwykle(); return; }
        try {
            Intent i = new Intent(USLUGA).setPackage(przegladarka);
            // przez kontekst aplikacji: rozmowa ze stroną (Most) trwa także po zamknięciu ekranu startowego
            Polaczenie polaczenie = new Polaczenie(); polaczenie.ekran = this;
            polaczono = getApplicationContext().bindService(i, polaczenie, Context.BIND_AUTO_CREATE | Context.BIND_WAIVE_PRIORITY);
            if (polaczono) Most.podlacz(this, polaczenie);
        } catch (Exception e) { polaczono = false; }
        if (!polaczono) { otworz(false); return; }
        // Gdyby przeglądarka nie odpowiedziała, nie zostajemy na ekranie startowym.
        glowny.postDelayed(new Runnable() { @Override public void run() { otworz(false); } }, 6000);
    }

    /** Chrome, a gdy go nie ma — inna przeglądarka, która umie otworzyć stronę jak aplikację. */
    private String znajdzPrzegladarke() {
        if (getPackageManager().resolveService(new Intent(USLUGA).setPackage(CHROME), 0) != null) return CHROME;
        List<ResolveInfo> l = getPackageManager().queryIntentServices(new Intent(USLUGA).addCategory(TWA), 0);
        return l == null || l.isEmpty() ? null : l.get(0).serviceInfo.packageName;
    }

    private void otworz(boolean pelnyEkran) {
        if (otwarto || isFinishing()) return;
        Bundle b = new Bundle();
        b.putBinder("android.support.customtabs.extra.SESSION", pelnyEkran ? sesja.asBinder() : null);
        Intent i = new Intent(Intent.ACTION_VIEW, ADRES).setPackage(przegladarka);
        i.putExtras(b);
        i.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", Color.BLACK);
        i.putExtra("androidx.browser.customtabs.extra.NAVIGATION_BAR_COLOR", Color.BLACK);
        i.putExtra("androidx.browser.customtabs.extra.COLOR_SCHEME", 2);
        i.putExtra("android.support.customtabs.extra.KEEP_ALIVE", new Intent().setClassName(this, "androidx.browser.customtabs.PostMessageService"));
        if (pelnyEkran) i.putExtra("android.support.customtabs.extra.LAUNCH_AS_TRUSTED_WEB_ACTIVITY", true);
        try {
            startActivity(i);
            otwarto = true;
        } catch (Exception e) { otworzZwykle(); }
    }

    private void otworzZwykle() {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, ADRES));
            otwarto = true;
        } catch (Exception e) {
            Toast.makeText(this, "Zainstaluj lub włącz przeglądarkę Chrome.", Toast.LENGTH_LONG).show();
            finish();
        }
    }

    @Override protected void onRestart() {
        super.onRestart();
        if (otwarto) finish(); // odtwarzacz zamknięty — zamykamy też ekran startowy
    }

    @Override protected void onSaveInstanceState(Bundle stan) {
        super.onSaveInstanceState(stan);
        stan.putBoolean("otwarto", otwarto);
    }

    @Override protected void onDestroy() {
        glowny.removeCallbacksAndMessages(null);
        super.onDestroy();
    }
}
