package ir.teampulse.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import org.json.JSONException;
import org.json.JSONObject;

public final class SmsReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context context, Intent intent) {
    if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
    Store store = new Store(context);
    if (!store.paired()) return;
    SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
    if (parts == null || parts.length == 0 || parts[0] == null) return;
    StringBuilder text = new StringBuilder();
    for (SmsMessage part : parts) if (part != null && part.getMessageBody() != null) text.append(part.getMessageBody());
    String sender = parts[0].getDisplayOriginatingAddress(), body = text.toString();
    if (sender == null || body.trim().isEmpty() || SmsText.isSecret(body)) return;

    boolean known = store.senders().containsKey(SmsText.sender(sender));
    if (!known && (store.muted(sender) || !SmsText.looksLikeBank(sender, body))) return;
    String sent = SmsText.withoutBalance(body);
    JSONObject item = new JSONObject();
    try {
      item.put("uid", SmsText.uid(sender, body, parts[0].getTimestampMillis())).put("sender", sender)
          .put("text", sent.substring(0, Math.min(sent.length(), 2000))).put("received_at", System.currentTimeMillis());
    } catch (JSONException e) { return; }
    if (!known) {
      // تا کاربر فرستنده را نپذیرد چیزی از گوشی بیرون نمی‌رود.
      store.add("candidates", item);
      Notify.askSender(context, sender);
      return;
    }
    store.add("queue", item);
    Sender.start(context, goAsync());
  }
}
