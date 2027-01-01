package ir.teampulse.app;

import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import org.json.JSONArray;
import org.json.JSONException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * همه‌چیز در حافظه خصوصی برنامه؛ پشتیبان‌گیری اندروید هم خاموش است.
 * پیامک‌ها در پایگاه‌داده می‌مانند، نه در یک فهرست با سقف؛ قطعی طولانی اینترنت چیزی را حذف نمی‌کند.
 * هر پیامک با حسابی که هنگام رسیدنش وصل بود (owner) ذخیره می‌شود و فقط به همان حساب فرستاده می‌شود.
 */
final class Store {
  static final String QUEUE = "queue", ASK = "candidates";

  static final class Session { final String token, owner; Session(String token, String owner) { this.token = token; this.owner = owner; } }
  static final class Item { long id, at; String uid, sender, text; }

  private static final class Db extends SQLiteOpenHelper {
    Db(Context context) { super(context, "bank_sms.db", null, 1); }
    @Override public void onCreate(SQLiteDatabase db) {
      db.execSQL("CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, list TEXT NOT NULL, owner TEXT NOT NULL, uid TEXT NOT NULL, "
          + "sender TEXT NOT NULL, sender_key TEXT NOT NULL, body TEXT NOT NULL, received_at INTEGER NOT NULL, UNIQUE(owner, uid))");
    }
    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) {}
  }
  private static Db shared;

  private final SharedPreferences prefs;
  private final Db helper;
  Store(Context source) {
    Context context = source.getApplicationContext();
    prefs = context.getSharedPreferences("bank_sms", Context.MODE_PRIVATE);
    synchronized (Store.class) { if (shared == null) shared = new Db(context); helper = shared; }
  }

  // ── اتصال ──
  String owner() { return prefs.getString("owner", ""); }
  String account() { return prefs.getString("account", ""); }
  /** حسابی وصل بوده است؛ حتی اگر توکنش رد شده باشد، پیامک‌های تازه برای همان حساب نگه داشته می‌شود. */
  boolean linked() { return !owner().isEmpty(); }
  boolean paired() { return session() != null; }
  Session session() {
    synchronized (Store.class) {
      String token = prefs.getString("token", ""), owner = owner();
      return token.isEmpty() || owner.isEmpty() ? null : new Session(token, owner);
    }
  }
  /** حساب دیگر: پیامک‌ها و فرستنده‌های حساب قبلی پاک می‌شود. همان حساب: صف سر جایش می‌ماند. */
  void pair(String token, String account, String owner) {
    synchronized (Store.class) {
      SharedPreferences.Editor edit = prefs.edit();
      if (!owner.equals(owner())) edit.remove("senders").remove("last");
      helper.getWritableDatabase().delete("items", "owner<>?", new String[] { owner });
      edit.remove("queue").putString("token", token).putString("account", account).putString("owner", owner).commit();
    }
  }
  /** سرور این توکن را نپذیرفت. صف می‌ماند تا همان حساب دوباره وصل شود. */
  void dropToken(String token) {
    synchronized (Store.class) { if (token.equals(prefs.getString("token", ""))) prefs.edit().remove("token").commit(); }
  }
  /** قطع اتصال به خواست کاربر. */
  void unpair() {
    synchronized (Store.class) {
      helper.getWritableDatabase().delete("items", null, null);
      prefs.edit().remove("token").remove("account").remove("owner").remove("senders").remove("last").commit();
    }
  }

  String last() { return prefs.getString("last", ""); }
  void last(String text) { prefs.edit().putString("last", text).commit(); }

  // ── فرستنده‌ها ──
  Map<String, String> senders() {
    Map<String, String> out = new LinkedHashMap<String, String>();
    try {
      JSONArray rows = new JSONArray(prefs.getString("senders", "[]"));
      for (int i = 0; i < rows.length(); i++) { String name = rows.optString(i); out.put(SmsText.sender(name), name); }
    } catch (JSONException e) { /* فهرست خالی */ }
    return out;
  }
  void setSender(String name, boolean on) {
    synchronized (Store.class) {
      Map<String, String> all = senders();
      String key = SmsText.sender(name);
      if (key.isEmpty()) return;
      if (on) all.put(key, name.trim()); else all.remove(key);
      JSONArray rows = new JSONArray();
      for (String value : all.values()) rows.put(value);
      prefs.edit().putString("senders", rows.toString()).commit();
    }
  }
  boolean muted(String sender) { return prefs.getBoolean("muted:" + SmsText.sender(sender), false); }
  void mute(String sender, boolean on) { prefs.edit().putBoolean("muted:" + SmsText.sender(sender), on).commit(); }

  // ── پیامک‌ها ── QUEUE: منتظر رسیدن به سرور؛ ASK: منتظر اینکه کاربر فرستنده را بپذیرد.
  /** false یعنی ذخیره نشد (مثلاً حافظه گوشی پر است) و باید به کاربر گفته شود. */
  boolean add(String list, String uid, String sender, String text, long at) {
    synchronized (Store.class) {
      if (!linked()) return true;
      ContentValues row = new ContentValues();
      row.put("list", list);
      row.put("owner", owner());
      row.put("uid", uid);
      row.put("sender", sender);
      row.put("sender_key", SmsText.sender(sender));
      row.put("body", text);
      row.put("received_at", at);
      try {
        helper.getWritableDatabase().insertWithOnConflict("items", null, row, SQLiteDatabase.CONFLICT_IGNORE);
        return true;
      } catch (RuntimeException e) { return false; }
    }
  }
  /** پیامک بعدی صف همین حساب، به ترتیب رسیدن. */
  Item next(String owner, long after) {
    synchronized (Store.class) {
      Cursor row = helper.getReadableDatabase().rawQuery(
          "SELECT id, uid, sender, body, received_at FROM items WHERE list='queue' AND owner=? AND id>? ORDER BY id LIMIT 1", new String[] { owner, String.valueOf(after) });
      try {
        if (!row.moveToFirst()) return null;
        Item item = new Item();
        item.id = row.getLong(0);
        item.uid = row.getString(1);
        item.sender = row.getString(2);
        item.text = row.getString(3);
        item.at = row.getLong(4);
        return item;
      } finally { row.close(); }
    }
  }
  void remove(Item item) { synchronized (Store.class) { helper.getWritableDatabase().delete("items", "id=?", new String[] { String.valueOf(item.id) }); } }
  int waiting() {
    synchronized (Store.class) {
      Cursor row = helper.getReadableDatabase().rawQuery("SELECT COUNT(*) FROM items WHERE list='queue'", new String[0]);
      try { return row.moveToFirst() ? row.getInt(0) : 0; } finally { row.close(); }
    }
  }
  List<String> askedSenders() {
    synchronized (Store.class) {
      List<String> out = new ArrayList<String>();
      Cursor row = helper.getReadableDatabase().rawQuery("SELECT MIN(sender) FROM items WHERE list='candidates' GROUP BY sender_key ORDER BY MIN(id)", new String[0]);
      try { while (row.moveToNext()) out.add(row.getString(0)); } finally { row.close(); }
      return out;
    }
  }
  /** پاسخ کاربر درباره یک فرستنده: پیامک‌های نگه‌داشته‌اش به صف می‌رود یا پاک می‌شود. */
  void settle(String sender, boolean accept) {
    synchronized (Store.class) {
      String[] key = { SmsText.sender(sender) };
      if (!accept) { helper.getWritableDatabase().delete("items", "list='candidates' AND sender_key=?", key); return; }
      ContentValues row = new ContentValues();
      row.put("list", QUEUE);
      helper.getWritableDatabase().update("items", row, "list='candidates' AND sender_key=?", key);
    }
  }
}
