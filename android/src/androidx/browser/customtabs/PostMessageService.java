package androidx.browser.customtabs;

import android.app.Service;
import android.content.Intent;
import android.os.Bundle;
import android.os.IBinder;
import android.os.RemoteException;
import android.support.customtabs.ICustomTabsCallback;
import android.support.customtabs.IPostMessageService;

/**
 * Odbiera wiadomości ze strony. Chrome szuka usługi dokładnie o tej nazwie (jak w bibliotece androidx.browser)
 * i trzyma ją połączoną, dopóki odtwarzacz jest otwarty — dzięki temu system nie usypia naszej aplikacji.
 */
public class PostMessageService extends Service {
    private final IPostMessageService.Stub b = new IPostMessageService.Stub() {
        @Override public void onMessageChannelReady(ICustomTabsCallback c, Bundle e) throws RemoteException { if (c != null) c.onMessageChannelReady(e); }
        @Override public void onPostMessage(ICustomTabsCallback c, String m, Bundle e) throws RemoteException { if (c != null) c.onPostMessage(m, e); }
    };
    @Override public IBinder onBind(Intent i) { return b; }
}
