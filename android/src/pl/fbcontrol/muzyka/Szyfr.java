package pl.fbcontrol.muzyka;

import java.security.SecureRandom;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** AES-GCM i base64url do wiadomości łącznika (te same co w zdalnie.js). Bez klas Androida. */
final class Szyfr {
    private static final String LITERY = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    private static final SecureRandom LOS = new SecureRandom();
    private final SecretKeySpec klucz;
    Szyfr(String k) { klucz = new SecretKeySpec(zB64(k), "AES"); }

    String zamknij(String tekst) throws Exception {
        byte[] iv = new byte[12]; LOS.nextBytes(iv);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, klucz, new GCMParameterSpec(128, iv));
        byte[] t = c.doFinal(tekst.getBytes("UTF-8")), o = new byte[12 + t.length];
        System.arraycopy(iv, 0, o, 0, 12); System.arraycopy(t, 0, o, 12, t.length);
        return doB64(o);
    }
    /** null: nie nasze albo uszkodzone. */
    String otworz(String x) {
        try {
            byte[] b = zB64(x); if (b.length < 29) return null;
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, klucz, new GCMParameterSpec(128, b, 0, 12));
            return new String(c.doFinal(b, 12, b.length - 12), "UTF-8");
        } catch (Exception e) { return null; }
    }
    static String los(int bajtow) { byte[] b = new byte[bajtow]; LOS.nextBytes(b); return doB64(b); }
    static String doB64(byte[] b) {
        StringBuilder o = new StringBuilder(b.length * 4 / 3 + 4);
        for (int i = 0; i < b.length; i += 3) {
            int ile = Math.min(3, b.length - i), v = (b[i] & 255) << 16 | (ile > 1 ? (b[i + 1] & 255) << 8 : 0) | (ile > 2 ? b[i + 2] & 255 : 0);
            for (int k = 0; k <= ile; k++) o.append(LITERY.charAt(v >> (18 - 6 * k) & 63));
        }
        return o.toString();
    }
    static byte[] zB64(String t) {
        byte[] o = new byte[t.length() * 3 / 4]; int n = 0, v = 0, bity = 0;
        for (int i = 0; i < t.length(); i++) {
            int x = LITERY.indexOf(t.charAt(i)); if (x < 0) throw new IllegalArgumentException("base64");
            v = v << 6 | x; bity += 6;
            if (bity >= 8) { bity -= 8; o[n++] = (byte) (v >> bity); v &= (1 << bity) - 1; }
        }
        return o;
    }
}
