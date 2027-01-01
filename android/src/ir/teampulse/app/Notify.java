package ir.teampulse.app;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

final class Notify {
  private Notify() {}
  private static final String CHANNEL = "bank_sms";
  private static final int IMMUTABLE = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
  private static NotificationManager manager(Context c) { return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); }

  // برنامه با کتابخانه اندروید ۶ ساخته می‌شود؛ کانال اعلان (اندروید ۸ به بعد) با reflection صدا زده می‌شود.
  private static Notification.Builder builder(Context c) {
    Notification.Builder b = new Notification.Builder(c);
    if (Build.VERSION.SDK_INT >= 26) try {
      Class<?> type = Class.forName("android.app.NotificationChannel");
      Object channel = type.getConstructor(String.class, CharSequence.class, int.class).newInstance(CHANNEL, "تراکنش‌های بانک", 4);
      NotificationManager.class.getMethod("createNotificationChannel", type).invoke(manager(c), channel);
      Notification.Builder.class.getMethod("setChannelId", String.class).invoke(b, CHANNEL);
    } catch (Exception e) { android.util.Log.w("TeamPulse", "channel", e); }
    return b.setSmallIcon(R.drawable.ic_note).setColor(0xFF7C6AF7).setAutoCancel(true)
        .setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL).setVisibility(Notification.VISIBILITY_PRIVATE);
  }

  /** path خالی یعنی صفحه تنظیم خود برنامه. */
  static void show(Context c, String tag, String title, String body, String path) {
    Intent open = path == null ? new Intent(c, SetupActivity.class)
        : new Intent(c, LaunchActivity.class).putExtra("path", path);
    open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    manager(c).notify(tag, 1, builder(c).setContentTitle(title).setContentText(body)
        .setStyle(new Notification.BigTextStyle().bigText(body))
        .setContentIntent(PendingIntent.getActivity(c, tag.hashCode(), open, IMMUTABLE)).build());
  }

  static void askSender(Context c, String sender) {
    String body = "پیامکی شبیه تراکنش بانک از «" + sender + "» رسید. اگر بانک شماست، این پیامک و بعدی‌ها خودکار ثبت می‌شود.";
    manager(c).notify("ask:" + SmsText.sender(sender), 2, builder(c).setContentTitle("این فرستنده بانک شماست؟").setContentText(body)
        .setStyle(new Notification.BigTextStyle().bigText(body))
        .setContentIntent(PendingIntent.getActivity(c, 7, new Intent(c, SetupActivity.class), IMMUTABLE))
        .addAction(new Notification.Action.Builder(null, "بله، اضافه کن", answer(c, sender, true)).build())
        .addAction(new Notification.Action.Builder(null, "نه", answer(c, sender, false)).build()).build());
  }
  private static PendingIntent answer(Context c, String sender, boolean accept) {
    return PendingIntent.getBroadcast(c, (sender + accept).hashCode(),
        new Intent(c, SenderReceiver.class).putExtra("sender", sender).putExtra("accept", accept), IMMUTABLE);
  }
  static void cancel(Context c, String sender) { manager(c).cancel("ask:" + SmsText.sender(sender), 2); }
}
