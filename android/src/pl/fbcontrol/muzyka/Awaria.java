package pl.fbcontrol.muzyka;

import java.io.PrintWriter;
import java.io.StringWriter;

/**
 * Zapis o błędzie, żeby po fakcie było wiadomo, co się stało. Błąd w wątku pobocznym (sieć, szukanie) nie zamyka już aplikacji:
 * dawniej jeden taki błąd w chwili łączenia z telewizorem wyrzucał z całej Muzyki. Bez klas Androida.
 */
final class Awaria {
    interface Zapis { void zapisz(String opis, boolean zamknieta); }
    static volatile Zapis gdzie;
    private static volatile boolean pilnuje;

    static void zapisz(Thread w, Throwable t) { zapisz(w, t, false); }
    private static void zapisz(Thread w, Throwable t, boolean zamknieta) {
        try { StringWriter s = new StringWriter(); t.printStackTrace(new PrintWriter(s, true)); String o = "wątek " + w.getName() + "\n" + s; Zapis z = gdzie; if (z != null) z.zapisz(o.length() > 6000 ? o.substring(0, 6000) : o, zamknieta); } catch (Throwable x) { /* zapis nie może zaszkodzić */ }
    }
    static synchronized void pilnuj(final Thread glowny) {
        if (pilnuje) return;
        pilnuje = true;
        final Thread.UncaughtExceptionHandler dotad = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() { @Override public void uncaughtException(Thread w, Throwable t) {
            boolean koniec = w == glowny || t instanceof OutOfMemoryError;
            zapisz(w, t, koniec);
            if (koniec && dotad != null) dotad.uncaughtException(w, t);
        } });
    }
}
