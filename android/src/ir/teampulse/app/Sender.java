package ir.teampulse.app;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** فرستادن صف به سرور. بار اول همان لحظه؛ اگر اینترنت نبود، اندروید با وصل شدن شبکه دوباره صدا می‌زند. */
final class Sender {
  private Sender() {}
  static final int JOB_ID = 1;
  static final class Reply { int code; JSONObject body = new JSONObject(); }

  static void start(Context source, final BroadcastReceiver.PendingResult pending) {
    final Context context = source.getApplicationContext();
    schedule(context); // پیش از تلاش فوری، تا اگر برنامه بسته شد چیزی جا نماند
    new Thread(new Runnable() { @Override public void run() {
      try { if (flush(context)) cancel(context); } finally { if (pending != null) pending.finish(); }
    } }).start();
  }
  static void schedule(Context context) {
    JobScheduler jobs = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
    jobs.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(context, SendJob.class))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setMinimumLatency(15000)
        .setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).build());
  }
  private static void cancel(Context context) { ((JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE)).cancel(JOB_ID); }

  /** true یعنی چیزی برای تلاش دوباره نمانده است. */
  static synchronized boolean flush(Context context) {
    Store store = new Store(context);
    JSONArray rows = store.all("queue");
    for (int i = 0; i < rows.length(); i++) {
      JSONObject item = rows.optJSONObject(i);
      if (item == null) continue;
      if (!store.paired()) return true;
      String uid = item.optString("uid");
      Reply reply;
      try { reply = post(context, "/api/bank-sms/ingest", item, store.token()); } catch (Exception e) { return false; }
      if (reply.code == 401) {
        store.unpair();
        Notify.show(context, "pair", "اتصال پیامک بانک قطع شده", "برای ثبت خودکار، گوشی را دوباره به تیم‌پالس وصل کنید.", null);
        return true;
      }
      if (reply.code == 400) { store.remove("queue", uid); continue; }
      if (reply.code != 200) return false;
      store.remove("queue", uid);
      String title = reply.body.optString("title");
      if (title.isEmpty() || reply.body.optBoolean("duplicate")) continue;
      store.last(title);
      Notify.show(context, uid, title, reply.body.optString("body"),
          "unreadable".equals(reply.body.optString("status")) ? "/app?bank_sms=1" : "/app?bank_sms=inbox");
    }
    return store.all("queue").length() == 0;
  }

  static Reply post(Context context, String path, JSONObject body, String token) throws IOException {
    HttpURLConnection http = (HttpURLConnection) new URL("https://" + context.getString(R.string.host) + path).openConnection();
    try {
      http.setConnectTimeout(7000);
      http.setReadTimeout(9000);
      http.setInstanceFollowRedirects(false);
      http.setRequestMethod("POST");
      http.setDoOutput(true);
      http.setRequestProperty("Content-Type", "application/json; charset=utf-8");
      if (token != null) http.setRequestProperty("Authorization", "Bearer " + token);
      OutputStream out = http.getOutputStream();
      out.write(body.toString().getBytes("UTF-8"));
      out.close();
      Reply reply = new Reply();
      reply.code = http.getResponseCode();
      InputStream in = reply.code < 400 ? http.getInputStream() : http.getErrorStream();
      if (in != null) {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        for (int n; (n = in.read(buffer)) > 0 && bytes.size() < 65536; ) bytes.write(buffer, 0, n);
        // پاسخ غیر JSON یعنی صفحه ورود وای‌فای یا فیلتر، نه سرور تیم‌پالس؛ پیامک در صف می‌ماند.
        try { reply.body = new JSONObject(bytes.toString("UTF-8")); } catch (org.json.JSONException e) { throw new IOException("not_teampulse"); }
      }
      return reply;
    } finally { http.disconnect(); }
  }
}
