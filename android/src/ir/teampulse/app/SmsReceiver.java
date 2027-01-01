package ir.teampulse.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

public final class SmsReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context context, Intent intent) {
    if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
    Store store = new Store(context);
    if (!store.linked()) return;
    SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
    if (parts == null || parts.length == 0 || parts[0] == null) return;
    StringBuilder text = new StringBuilder();
    for (SmsMessage part : parts) if (part != null && part.getMessageBody() != null) text.append(part.getMessageBody());
    String sender = parts[0].getDisplayOriginatingAddress(), body = text.toString();
    if (sender == null || body.trim().isEmpty() || SmsText.isSecret(body)) return;

    boolean known = store.senders().containsKey(SmsText.sender(sender));
    if (known ? !SmsText.isTransaction(body) : store.muted(sender) || !SmsText.looksLikeBank(sender, body)) return;
    String sent = SmsText.withoutBalance(body);
    // تا کاربر فرستنده را نپذیرد چیزی از گوشی بیرون نمی‌رود.
    boolean saved = store.add(known ? Store.QUEUE : Store.ASK, SmsText.uid(sender, body, parts[0].getTimestampMillis()), sender,
        sent.substring(0, Math.min(sent.length(), 2000)), System.currentTimeMillis());
    if (!saved) {
      Notify.show(context, "full", "پیامک بانک نگه داشته نشد", "حافظه گوشی پر است؛ این تراکنش را دستی ثبت کنید.", "/app?bank_sms=1");
      return;
    }
    if (known) Sender.start(context, goAsync()); else Notify.askSender(context, sender);
  }
}
