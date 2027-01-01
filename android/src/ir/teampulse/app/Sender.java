package ir.teampulse.app;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;

/** فرستادن صف به سرور. بار اول همان لحظه؛ اگر اینترنت نبود، اندروید با وصل شدن شبکه دوباره صدا می‌زند. */
final class Sender {
  private Sender() {}
  static final int JOB_ID = 1;
  private static final int WARN_AT = 20, SINGLE_NOTICES = 3;
  static final class Reply { int code; JSONObject body = new JSONObject(); }
  interface Post { Reply send(JSONObject body, String token) throws Exception; }

  static void start(Context source, final BroadcastReceiver.PendingResult pending) {
    final Context context = source.getApplicationContext();
    // پیش از تلاش فوری، تا اگر برنامه بسته شد یا وقت تمام شد چیزی جا نماند. با صف خالی، کار زمان‌بندی‌شده هیچ نمی‌کند.
    schedule(context);
    new Thread(new Runnable() { @Override public void run() {
      try { flush(context, 5000); } finally { if (pending != null) pending.finish(); }
    } }).start();
  }
  static void schedule(Context context) {
    JobScheduler jobs = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
    jobs.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(context, SendJob.class))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setMinimumLatency(15000)
        .setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).build());
  }

  static boolean flush(final Context context, long budgetMs) {
    return flush(context, new Store(context), budgetMs, new Post() {
      @Override public Reply send(JSONObject body, String token) throws Exception { return post(context, "/api/bank-sms/ingest", body, token); }
    });
  }

  /** true یعنی چیزی برای تلاش دوباره نمانده است. بعد از budgetMs پیامک تازه‌ای شروع نمی‌شود و بقیه به نوبت بعد می‌رود. */
  static synchronized boolean flush(Context context, Store store, long budgetMs, Post post) {
    long until = System.currentTimeMillis() + budgetMs, after = 0;
    boolean complete = true;
    List<String[]> notices = new ArrayList<String[]>();
    while (true) {
      // حساب و توکن هر بار با هم خوانده می‌شوند؛ اگر وسط کار حساب عوض شود، پیامک قبلی با توکن تازه نمی‌رود.
      Store.Session session = store.session();
      if (session == null) break;
      Store.Item item = store.next(session.owner, after);
      if (item == null) break;
      if (System.currentTimeMillis() > until) { complete = false; break; }
      Reply reply;
      try {
        reply = post.send(new JSONObject().put("uid", item.uid).put("sender", item.sender).put("text", item.text).put("received_at", item.at), session.token);
      } catch (Exception e) { complete = false; break; }
      if (reply.code == 401) {
        store.dropToken(session.token);
        int left = store.waiting();
        Notify.show(context, "pair", "اتصال پیامک بانک قطع شده",
            (left > 0 ? left + " پیامک نگه داشته شده است. " : "") + "برای ثبت خودکار، گوشی را دوباره به همان حساب وصل کنید.", null);
        break;
      }
      if (reply.code == 200 || reply.code == 400) {
        store.remove(item);
        String title = reply.body.optString("title");
        if (reply.code == 400) notices.add(new String[] { item.uid, "یک پیامک بانک ثبت نشد", "سرور متنش را نپذیرفت؛ تراکنش را دستی ثبت کنید.", "/app?bank_sms=1" });
        else if (!title.isEmpty() && !reply.body.optBoolean("duplicate")) {
          store.last(title);
          String itemId = reply.body.optString("item_id");
          String itemPath = "/app?bank_sms=inbox";
          if ("in".equals(reply.body.optString("kind")) && "pending".equals(reply.body.optString("status"))) {
            if (itemId.matches("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}")) itemPath += "&bank_sms_item=" + itemId;
            // Each deposit needs a person selected, so never collapse deposits into a batch notice.
            Notify.show(context, item.uid, title, reply.body.optString("body"), itemPath);
          } else notices.add(new String[] { item.uid, title, reply.body.optString("body"),
              "unreadable".equals(reply.body.optString("status")) ? "/app?bank_sms=1" : itemPath });
        }
        continue;
      }
      complete = false;
      if (reply.code == 429 || reply.code == 503) break;
      after = item.id; // خطای سرور روی یک پیامک جلوی بقیه را نگیرد؛ خودش در صف می‌ماند
    }
    if (notices.size() > SINGLE_NOTICES) Notify.show(context, "many", notices.size() + " پیامک بانک رسید", "برداشت‌های روشن ثبت شد؛ بقیه منتظر تأیید شماست.", "/app?bank_sms=inbox");
    else for (String[] row : notices) Notify.show(context, row[0], row[1], row[2], row[3]);
    int left = complete ? 0 : store.waiting();
    if (left >= WARN_AT) Notify.show(context, "waiting", left + " پیامک بانک منتظر اینترنت است", "چیزی پاک نشده؛ با وصل شدن اینترنت فرستاده می‌شود.", null);
    return complete;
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
