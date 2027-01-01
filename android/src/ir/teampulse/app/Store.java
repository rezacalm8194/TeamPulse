package ir.teampulse.app;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.LinkedHashMap;
import java.util.Map;

/** همه‌چیز در حافظه خصوصی برنامه؛ پشتیبان‌گیری اندروید هم خاموش است. */
final class Store {
  private static final int MAX = 200;
  private final SharedPreferences prefs;
  Store(Context context) { prefs = context.getApplicationContext().getSharedPreferences("bank_sms", Context.MODE_PRIVATE); }

  String token() { return prefs.getString("token", ""); }
  String account() { return prefs.getString("account", ""); }
  boolean paired() { return !token().isEmpty(); }
  void pair(String token, String account) { prefs.edit().putString("token", token).putString("account", account).commit(); }
  void unpair() { synchronized (Store.class) { prefs.edit().remove("token").remove("account").remove("queue").remove("candidates").commit(); } }

  String last() { return prefs.getString("last", ""); }
  void last(String text) { prefs.edit().putString("last", text).apply(); }

  private JSONArray array(String key) {
    try { return new JSONArray(prefs.getString(key, "[]")); } catch (JSONException e) { return new JSONArray(); }
  }

  Map<String, String> senders() {
    Map<String, String> out = new LinkedHashMap<String, String>();
    JSONArray rows = array("senders");
    for (int i = 0; i < rows.length(); i++) { String name = rows.optString(i); out.put(SmsText.sender(name), name); }
    return out;
  }
  void setSender(String name, boolean on) {
    synchronized (Store.class) {
      Map<String, String> all = senders();
      String key = SmsText.sender(name);
      if (key.isEmpty()) return;
      if (on) all.put(key, name.trim()); else all.remove(key);
      prefs.edit().putString("senders", new JSONArray(all.values()).toString()).commit();
    }
  }

  boolean muted(String sender) { return prefs.getBoolean("muted:" + SmsText.sender(sender), false); }
  void mute(String sender, boolean on) { prefs.edit().putBoolean("muted:" + SmsText.sender(sender), on).commit(); }

  // queue: منتظر رسیدن به سرور؛ candidates: منتظر اینکه کاربر فرستنده را بپذیرد.
  void add(String list, JSONObject item) {
    synchronized (Store.class) {
      JSONArray rows = array(list), next = new JSONArray();
      for (int i = Math.max(0, rows.length() - MAX + 1); i < rows.length(); i++) {
        JSONObject row = rows.optJSONObject(i);
        if (row != null && !row.optString("uid").equals(item.optString("uid"))) next.put(row);
      }
      prefs.edit().putString(list, next.put(item).toString()).commit();
    }
  }
  JSONArray all(String list) { synchronized (Store.class) { return array(list); } }
  void remove(String list, String uid) {
    synchronized (Store.class) {
      JSONArray rows = array(list), next = new JSONArray();
      for (int i = 0; i < rows.length(); i++) {
        JSONObject row = rows.optJSONObject(i);
        if (row != null && !row.optString("uid").equals(uid)) next.put(row);
      }
      prefs.edit().putString(list, next.toString()).commit();
    }
  }
  /** پیامک‌های نگه‌داشته این فرستنده را برمی‌دارد؛ accept یعنی به صف ارسال بروند. */
  void settleCandidates(String sender, boolean accept) {
    JSONArray rows = all("candidates");
    for (int i = 0; i < rows.length(); i++) {
      JSONObject row = rows.optJSONObject(i);
      if (row == null || !SmsText.sender(row.optString("sender")).equals(SmsText.sender(sender))) continue;
      remove("candidates", row.optString("uid"));
      if (accept) add("queue", row);
    }
  }
}
