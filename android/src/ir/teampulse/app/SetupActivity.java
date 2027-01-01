package ir.teampulse.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONObject;

/** وصل کردن گوشی، اجازه پیامک و فهرست فرستنده‌های بانک. */
public final class SetupActivity extends Activity {
  private static final String NOTIFICATIONS = "android.permission.POST_NOTIFICATIONS";
  private LinearLayout page;
  private Store store;
  private String code = "";
  private boolean busy;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    store = new Store(this);
    page = new LinearLayout(this);
    page.setOrientation(LinearLayout.VERTICAL);
    page.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
    int pad = dp(20);
    page.setPadding(pad, pad, pad, dp(40));
    ScrollView scroll = new ScrollView(this);
    scroll.setFitsSystemWindows(true);
    scroll.addView(page);
    setContentView(scroll);
    readLink(getIntent());
  }
  @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); readLink(intent); }
  @Override protected void onResume() { super.onResume(); render(); }
  @Override public void onRequestPermissionsResult(int request, String[] names, int[] results) {
    render();
    if (!can(Manifest.permission.RECEIVE_SMS)) blocked();
  }

  // لینک فقط کد را در کادر می‌نویسد؛ وصل شدن همیشه با دست کاربر و بعد از دیدن نام حساب است.
  private void readLink(Intent intent) {
    Uri link = intent == null ? null : intent.getData();
    if (link == null || !"pair".equals(link.getHost())) return;
    String value = link.getQueryParameter("code");
    if (value != null && value.matches("[A-Za-z0-9]{8}")) code = value;
  }

  private void render() {
    page.removeAllViews();
    text(getString(R.string.app_name), 22, 0xFF1B1D29, true);
    text("ثبت خودکار پیامک بانک", 14, 0xFF666B80, false);
    button("باز کردن تیم‌پالس", true, new View.OnClickListener() { @Override public void onClick(View v) {
      startActivity(new Intent(SetupActivity.this, LaunchActivity.class).putExtra("path", "/app"));
    } });

    boolean paired = store.paired();
    heading("۱. اتصال به حساب");
    if (paired && code.isEmpty()) {
      text("✓ وصل به " + store.account(), 15, 0xFF12805C, false);
      button("قطع اتصال", false, new View.OnClickListener() { @Override public void onClick(View v) { askUnpair(); } });
    } else {
      text("در تیم‌پالس: هزینه‌ها ← «⚡ ثبت خودکار پیامک بانک» ← «+ وصل کردن گوشی اندروید». کد را اینجا بنویسید.", 14, 0xFF444A5E, false);
      final EditText field = field("کد ۸ حرفی", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
      field.setText(code);
      button(busy ? "در حال اتصال…" : "وصل شو", true, new View.OnClickListener() { @Override public void onClick(View v) { pair(field.getText().toString()); } });
    }
    if (!paired) {
      int kept = store.waiting();
      if (kept > 0) text(kept + " پیامک برای «" + store.account() + "» نگه داشته شده؛ با وصل شدن دوباره به همان حساب فرستاده می‌شود.", 14, 0xFFB3261E, false);
      return;
    }

    heading("۲. اجازه‌ها");
    boolean sms = can(Manifest.permission.RECEIVE_SMS), notes = Build.VERSION.SDK_INT < 33 || can(NOTIFICATIONS);
    text(sms ? "✓ اجازه دریافت پیامک داده شده" : "✗ بدون اجازه پیامک، چیزی ثبت نمی‌شود", 15, sms ? 0xFF12805C : 0xFFB3261E, false);
    text(notes ? "✓ اعلان‌ها روشن است" : "✗ اعلان خاموش است؛ خبر واریز را نمی‌بینید", 15, notes ? 0xFF12805C : 0xFFB3261E, false);
    if (!sms || !notes) button("دادن اجازه", true, new View.OnClickListener() { @Override public void onClick(View v) {
      requestPermissions(Build.VERSION.SDK_INT >= 33 ? new String[] { Manifest.permission.RECEIVE_SMS, NOTIFICATIONS } : new String[] { Manifest.permission.RECEIVE_SMS }, 1);
    } });

    heading("۳. فرستنده‌های بانک");
    for (final String name : store.askedSenders()) {
      text("پیامکی شبیه تراکنش از «" + name + "» رسیده؛ بانک شماست؟", 15, 0xFF1B1D29, false);
      button("بله، اضافه کن", true, answer(name, true));
      button("نه", false, answer(name, false));
    }
    if (store.senders().isEmpty()) text("هنوز فرستنده‌ای نیست. نام یا شماره‌ای که بالای پیامک بانک می‌بینید را بنویسید، یا منتظر پیامک بعدی بانک بمانید تا خودش بپرسد.", 14, 0xFF444A5E, false);
    for (final String name : store.senders().values()) button("✓ " + name + "   (حذف)", false, new View.OnClickListener() { @Override public void onClick(View v) {
      store.setSender(name, false);
      render();
    } });
    final EditText sender = field("مثلاً Bank Mellat یا 3000…", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
    button("اضافه کردن فرستنده", false, new View.OnClickListener() { @Override public void onClick(View v) {
      String name = sender.getText().toString().trim();
      if (name.isEmpty()) return;
      store.mute(name, false);
      store.setSender(name, true);
      store.settle(name, true);
      Sender.start(SetupActivity.this, null);
      render();
    } });

    heading("وضعیت");
    int left = store.waiting();
    text(store.last().isEmpty() ? "هنوز پیامکی ثبت نشده" : "آخرین: " + store.last(), 14, 0xFF444A5E, false);
    if (left > 0) {
      text(left + " پیامک منتظر اینترنت است", 14, 0xFFB3261E, false);
      button("تلاش دوباره", false, new View.OnClickListener() { @Override public void onClick(View v) { Sender.start(SetupActivity.this, null); toast("در حال فرستادن…"); } });
    }
    text("فقط پیامک فرستنده‌های این فهرست فرستاده می‌شود. پیامک رمز و مانده حساب از گوشی بیرون نمی‌رود.", 13, 0xFF666B80, false);
    text("در شیائومی، هواوی و سامسونگ: برنامه را «متوقف اجباری» نکنید و «Autostart» آن را روشن کنید.", 13, 0xFF666B80, false);
  }

  private View.OnClickListener answer(final String name, final boolean accept) {
    return new View.OnClickListener() { @Override public void onClick(View v) {
      sendBroadcast(new Intent(SetupActivity.this, SenderReceiver.class).putExtra("sender", name).putExtra("accept", accept));
      v.postDelayed(new Runnable() { @Override public void run() { render(); } }, 400);
    } };
  }

  private void pair(final String value) {
    if (busy) return;
    code = value;
    busy = true;
    render();
    new Thread(new Runnable() { @Override public void run() {
      String error = null, token = "", account = "", owner = "";
      try {
        Sender.Reply reply = Sender.post(SetupActivity.this, "/api/bank-sms/pair", new JSONObject().put("code", value).put("name", Build.MANUFACTURER + " " + Build.MODEL), null);
        token = reply.body.optString("token");
        account = reply.body.optString("account");
        owner = reply.body.optString("owner");
        if (reply.code == 429) error = "چند بار پشت هم زده‌اید؛ چند دقیقه بعد دوباره بزنید";
        else if (reply.code != 200 || token.isEmpty() || owner.isEmpty()) error = "کد درست نیست یا ۱۰ دقیقه‌اش گذشته؛ در تیم‌پالس کد تازه بگیرید";
      } catch (Exception e) { error = "به تیم‌پالس وصل نشد؛ اینترنت را بررسی کنید"; }
      final String fError = error, fToken = token, fAccount = account, fOwner = owner;
      runOnUiThread(new Runnable() { @Override public void run() {
        busy = false;
        if (fError != null) { if (!isFinishing()) { toast(fError); render(); } return; }
        if (isFinishing()) { drop(fToken); return; }
        confirm(fToken, fAccount, fOwner);
      } });
    } }).start();
  }

  private void confirm(final String token, final String account, final String owner) {
    final boolean other = store.linked() && !owner.equals(store.owner());
    int lost = other ? store.waiting() : 0;
    new AlertDialog.Builder(this).setCancelable(false).setTitle("این حساب شماست؟")
        .setMessage(account + "\n\nپیامک بانک‌هایی که اضافه کنید در همین حساب ثبت می‌شود."
            + (other ? "\n\nاین با حساب قبلی («" + store.account() + "») فرق دارد. فرستنده‌های بانک را باید دوباره اضافه کنید"
                + (lost > 0 ? " و " + lost + " پیامکِ فرستاده‌نشده‌ی حساب قبلی پاک می‌شود." : ".") : ""))
        .setPositiveButton("بله، وصل شو", new DialogInterface.OnClickListener() { @Override public void onClick(DialogInterface d, int w) {
          Store.Session old = store.session();
          store.pair(token, account, owner);
          if (old != null) drop(old.token);
          Sender.start(SetupActivity.this, null);
          code = "";
          render();
        } })
        .setNegativeButton("نه", new DialogInterface.OnClickListener() { @Override public void onClick(DialogInterface d, int w) { drop(token); code = ""; render(); } }).show();
  }
  private void askUnpair() {
    int lost = store.waiting();
    new AlertDialog.Builder(this).setMessage("اتصال قطع شود؟ پیامک‌های بعدی ثبت نمی‌شود." + (lost > 0 ? "\n\n" + lost + " پیامکِ فرستاده‌نشده هم پاک می‌شود." : ""))
        .setPositiveButton("قطع اتصال", new DialogInterface.OnClickListener() { @Override public void onClick(DialogInterface d, int w) { Store.Session old = store.session(); store.unpair(); if (old != null) drop(old.token); render(); } })
        .setNegativeButton("انصراف", null).show();
  }
  private void drop(final String token) {
    new Thread(new Runnable() { @Override public void run() {
      try { Sender.post(getApplicationContext(), "/api/bank-sms/unpair", new JSONObject(), token); } catch (Exception e) { /* از داخل تیم‌پالس هم قابل قطع است */ }
    } }).start();
  }
  // اندروید ۱۵ به بعد اجازه پیامک را برای برنامه‌ای که از فروشگاه نیامده، اول خاکستری می‌کند.
  private void blocked() {
    new AlertDialog.Builder(this).setTitle("اجازه پیامک داده نشد")
        .setMessage("اگر گوشی اجازه نمی‌دهد:\n۱. «باز کردن تنظیمات» را بزنید\n۲. از ⋮ بالای صفحه «Allow restricted settings» (اجازه تنظیمات محدودشده) را بزنید\n۳. در «Permissions» (مجوزها) ← «SMS» را روی اجازه بگذارید و برگردید")
        .setPositiveButton("باز کردن تنظیمات", new DialogInterface.OnClickListener() { @Override public void onClick(DialogInterface d, int w) {
          startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        } }).setNegativeButton("بعداً", null).show();
  }

  private boolean can(String permission) { return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED; }
  private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
  private void toast(String value) { Toast.makeText(this, value, Toast.LENGTH_LONG).show(); }
  private LinearLayout.LayoutParams row(int top) {
    LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    p.topMargin = dp(top);
    return p;
  }
  private void text(String value, int size, int color, boolean bold) {
    TextView t = new TextView(this);
    t.setText(value);
    t.setTextSize(size);
    t.setTextColor(color);
    t.setLineSpacing(0, 1.25f);
    t.setTextDirection(View.TEXT_DIRECTION_RTL);
    if (bold) t.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
    page.addView(t, row(6));
  }
  private void heading(String value) { page.addView(new View(this), new LinearLayout.LayoutParams(1, dp(18))); text(value, 17, 0xFF1B1D29, true); }
  private EditText field(String hint, int type) {
    EditText e = new EditText(this);
    e.setHint(hint);
    e.setInputType(type);
    e.setSingleLine(true);
    page.addView(e, row(8));
    return e;
  }
  private void button(String label, boolean primary, View.OnClickListener click) {
    Button b = new Button(this);
    b.setText(label);
    b.setAllCaps(false);
    b.setMinHeight(dp(50));
    GradientDrawable shape = new GradientDrawable();
    shape.setCornerRadius(dp(12));
    shape.setColor(primary ? 0xFF6552E8 : 0xFFEDEEF6);
    b.setBackground(shape);
    b.setStateListAnimator(null);
    b.setTextColor(primary ? 0xFFFFFFFF : 0xFF1B1D29);
    b.setOnClickListener(click);
    page.addView(b, row(10));
  }
}
