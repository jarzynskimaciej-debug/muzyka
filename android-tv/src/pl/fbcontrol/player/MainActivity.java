package pl.fbcontrol.player;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.Collections;

/**
 * FBControl Player — Muzyka na telewizorze z Androidem. Pokazuje muzyka.fbcontrol.pl w trybie dużego ekranu (ekran.js)
 * i przekazuje mu klawisze pilota. Wygląd i działanie zmienia się na stronie, bez nowego APK.
 */
public class MainActivity extends Activity {
    private static final String HOST = "muzyka.fbcontrol.pl";
    private static final String ADRES = "https://" + HOST + "/";
    private static final String BRAK = "<html><body style='background:#000;color:#fff;font:28px sans-serif;display:flex;align-items:center;"
            + "justify-content:center;height:100vh;margin:0;text-align:center'><div>Brak internetu.<br>Próbuję ponownie…</div></body></html>";

    private final Handler glowny = new Handler(Looper.getMainLooper());
    private WebView web;
    private volatile boolean odtwarzacz;      // true: pilot steruje muzyką; false: zwykłe pole hasła
    private volatile ServerSocket serwer;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle stan) {
        super.onCreate(stan);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings u = web.getSettings();
        u.setJavaScriptEnabled(true);
        u.setDomStorageEnabled(true);
        u.setDatabaseEnabled(true);
        u.setMediaPlaybackRequiresUserGesture(false);
        u.setAllowFileAccess(false);
        u.setAllowContentAccess(false);
        u.setUserAgentString(u.getUserAgentString() + " FBControlTV/1.0");
        web.addJavascriptInterface(new Most(), "FBTV");
        web.setWebViewClient(new WebViewClient() {
            /* API 24; bez @Override, bo budujemy z biblioteką API 23 */
            public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { return obcy(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView w, String url) { return obcy(Uri.parse(url)); }
            @Override public void onReceivedError(WebView w, WebResourceRequest r, WebResourceError e) {
                if (!r.isForMainFrame()) return;
                odtwarzacz = false;
                w.loadDataWithBaseURL(null, BRAK, "text/html", "utf-8", null);
                glowny.postDelayed(new Runnable() { @Override public void run() { if (web != null) web.loadUrl(ADRES); } }, 5000);
            }
        });
        setContentView(web);
        web.requestFocus();
        web.loadUrl(ADRES);
    }

    private static boolean obcy(Uri u) { return !("https".equals(u.getScheme()) && HOST.equals(u.getHost())); }

    // ------------------------------------------------------------------ pilot
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        String k = odtwarzacz ? nazwa(e.getKeyCode()) : null;
        if (k == null) return super.dispatchKeyEvent(e);
        js("window.__pilot&&__pilot('" + k + "'," + (e.getAction() == KeyEvent.ACTION_DOWN) + "," + (e.getRepeatCount() > 0) + ")");
        return true;
    }

    private static String nazwa(int kod) {
        switch (kod) {
            case KeyEvent.KEYCODE_DPAD_LEFT: return "left";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "right";
            case KeyEvent.KEYCODE_DPAD_UP: return "up";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "down";
            case KeyEvent.KEYCODE_DPAD_CENTER: case KeyEvent.KEYCODE_ENTER: case KeyEvent.KEYCODE_NUMPAD_ENTER: case KeyEvent.KEYCODE_BUTTON_A: return "ok";
            case KeyEvent.KEYCODE_BACK: case KeyEvent.KEYCODE_ESCAPE: case KeyEvent.KEYCODE_BUTTON_B: return "back";
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: case KeyEvent.KEYCODE_HEADSETHOOK: return "playpause";
            case KeyEvent.KEYCODE_MEDIA_PLAY: return "play";
            case KeyEvent.KEYCODE_MEDIA_PAUSE: return "pause";
            case KeyEvent.KEYCODE_MEDIA_STOP: return "stop";
            case KeyEvent.KEYCODE_MEDIA_NEXT: case KeyEvent.KEYCODE_CHANNEL_UP: return "next";
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS: case KeyEvent.KEYCODE_CHANNEL_DOWN: return "prev";
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: return "ff";
            case KeyEvent.KEYCODE_MEDIA_REWIND: return "rew";
            default: return null;
        }
    }

    private void js(final String kod) {
        glowny.post(new Runnable() { @Override public void run() { if (web != null) web.evaluateJavascript(kod, null); } });
    }

    // ------------------------------------------------------------------ most dla strony (window.FBTV)
    public class Most {
        @JavascriptInterface public void mode(String m) { odtwarzacz = "player".equals(m); }
        @JavascriptInterface public void exit() { glowny.post(new Runnable() { @Override public void run() { finish(); } }); }
        @JavascriptInterface public void awake(final boolean tak) {
            glowny.post(new Runnable() { @Override public void run() {
                if (tak) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } });
        }
        /** Czeka w domowej sieci na telefon, który zeskanował kod. Zwraca adres (np. 192.168.1.5:8099) albo pusty tekst. */
        @JavascriptInterface public synchronized String listen() {
            stop();
            String ip = adresWSieci();
            if (ip == null) return "";
            for (int port = 8099; port < 8110; port++) {
                try {
                    final ServerSocket s = new ServerSocket(port, 4, InetAddress.getByName(ip));
                    serwer = s;
                    Thread t = new Thread(new Runnable() { @Override public void run() { obsluguj(s); } }, "logowanie");
                    t.setDaemon(true); t.start();
                    return ip + ":" + port;
                } catch (Exception e) { /* zajęty port — następny */ }
            }
            return "";
        }
        @JavascriptInterface public synchronized void stop() { zamknijSerwer(); }
    }

    private void zamknijSerwer() {
        ServerSocket s = serwer; serwer = null;
        if (s != null) try { s.close(); } catch (Exception e) { /* już zamknięty */ }
    }

    private static String adresWSieci() {
        String inny = null;
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback() || n.isPointToPoint()) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || !a.isSiteLocalAddress()) continue;
                    if (n.getName().startsWith("wlan") || n.getName().startsWith("eth")) return a.getHostAddress();
                    if (inny == null) inny = a.getHostAddress();
                }
            }
        } catch (Exception e) { /* brak sieci */ }
        return inny;
    }

    private void obsluguj(ServerSocket s) {
        while (serwer == s) {
            try (Socket k = s.accept()) {
                k.setSoTimeout(4000);
                BufferedReader r = new BufferedReader(new InputStreamReader(k.getInputStream(), "US-ASCII"), 8192);
                StringBuilder b = new StringBuilder();
                for (int c; b.length() < 4000 && (c = r.read()) >= 0 && c != '\n'; ) b.append((char) c);
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("^GET /l\\?d=([A-Za-z0-9_-]{100,3000}) HTTP/1\\.[01]\\s*$").matcher(b);
                boolean ok = m.find();
                if (ok) js("window.__telefon&&__telefon('" + m.group(1) + "')");
                byte[] tresc = ("<!DOCTYPE html><html lang=pl><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>FBControl Player</title>"
                        + "<body style='background:#121212;color:#fff;font:20px sans-serif;display:grid;place-items:center;min-height:90vh;text-align:center'><div>"
                        + (ok ? "<h2>Gotowe</h2><p>Spójrz na telewizor.</p>" : "<h2>Coś poszło nie tak</h2><p>Zeskanuj kod z telewizora jeszcze raz.</p>")
                        + "<p><a style='color:#dcb766' href='https://" + HOST + "/'>Wróć do Muzyki</a></p></div>").getBytes("UTF-8");
                OutputStream o = k.getOutputStream();
                o.write(("HTTP/1.1 " + (ok ? "200 OK" : "404 Not Found") + "\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + tresc.length
                        + "\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n").getBytes("US-ASCII"));
                o.write(tresc); o.flush();
            } catch (Exception e) { if (serwer != s || s.isClosed()) return; }
        }
    }

    // ------------------------------------------------------------------ życie aplikacji
    @Override protected void onStop() {
        super.onStop();
        js("window.__pilot&&__pilot('pause',true,false)");   // wyjście na ekran główny telewizora = pauza
    }
    @Override protected void onDestroy() {
        zamknijSerwer();
        glowny.removeCallbacksAndMessages(null);
        if (web != null) { WebView w = web; web = null; w.destroy(); }
        super.onDestroy();
    }
}
