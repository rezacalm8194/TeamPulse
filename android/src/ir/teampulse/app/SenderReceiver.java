package ir.teampulse.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** دکمه‌های اعلان «این فرستنده بانک شماست؟» */
public final class SenderReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context context, Intent intent) {
    String sender = intent.getStringExtra("sender");
    if (sender == null) return;
    boolean accept = intent.getBooleanExtra("accept", false);
    Store store = new Store(context);
    store.setSender(sender, accept);
    store.mute(sender, !accept);
    store.settleCandidates(sender, accept);
    Notify.cancel(context, sender);
    if (accept) Sender.start(context, goAsync());
  }
}
