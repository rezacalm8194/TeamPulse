package ir.teampulse.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Parcel;
import android.os.RemoteException;

/**
 * تیم‌پالس را با کروم به شکل تمام‌صفحه باز می‌کند (Trusted Web Activity)؛ ورود، داده و اعلان‌ها همان کروم است.
 * قرارداد CustomTabs از کتابخانه androidx.browser است (ICustomTabsService.aidl: newSession = 2).
 * اگر هر جایش نشد، همان نشانی در مرورگر باز می‌شود.
 */
public final class LaunchActivity extends Activity {
  private static final String CHROME = "com.android.chrome";
  private static final String SERVICE = "android.support.customtabs.ICustomTabsService";
  private static final String EXTRA = "android.support.customtabs.extra.";
  private ServiceConnection connection;
  private boolean opened;
  private final Handler handler = new Handler();

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    if (state != null && state.getBoolean("opened")) { finish(); return; }
    String path = getIntent().getStringExtra("path");
    if (path == null && !new Store(this).paired()) {
      startActivity(new Intent(this, SetupActivity.class));
      finish();
      return;
    }
    // این صفحه برای همه برنامه‌ها باز است؛ فقط نشانی‌های خود برنامه پذیرفته می‌شود.
    boolean specificDeposit = path != null && path.matches("/app\\?bank_sms=inbox&bank_sms_item=[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}");
    final Uri url = Uri.parse("https://" + getString(R.string.host)
        + ("/app?bank_sms=1".equals(path) || "/app?bank_sms=inbox".equals(path) || specificDeposit ? path : "/app?installed=android"));
    connection = new ServiceConnection() {
      @Override public void onServiceConnected(ComponentName name, IBinder service) { open(url, newSession(service)); }
      @Override public void onServiceDisconnected(ComponentName name) {}
    };
    boolean bound = false;
    try {
      bound = getApplicationContext().bindService(new Intent("android.support.customtabs.action.CustomTabsService").setPackage(CHROME),
          connection, Context.BIND_AUTO_CREATE | Context.BIND_WAIVE_PRIORITY);
    } catch (RuntimeException e) { /* کروم نصب یا فعال نیست */ }
    if (!bound) { open(url, null); return; }
    handler.postDelayed(new Runnable() { @Override public void run() { open(url, null); } }, 2500);
  }

  private static IBinder newSession(IBinder service) {
    Binder callback = new Binder() {
      @Override protected boolean onTransact(int code, Parcel data, Parcel reply, int flags) throws RemoteException {
        if (code >= FIRST_CALL_TRANSACTION && code <= LAST_CALL_TRANSACTION) {
          if (reply != null && (flags & FLAG_ONEWAY) == 0) { reply.writeNoException(); reply.writeInt(0); }
          return true;
        }
        return super.onTransact(code, data, reply, flags);
      }
    };
    callback.attachInterface(null, "android.support.customtabs.ICustomTabsCallback");
    Parcel data = Parcel.obtain(), reply = Parcel.obtain();
    try {
      data.writeInterfaceToken(SERVICE);
      data.writeStrongBinder(callback);
      service.transact(IBinder.FIRST_CALL_TRANSACTION + 2, data, reply, 0);
      reply.readException();
      return reply.readInt() != 0 ? callback : null;
    } catch (RemoteException | RuntimeException e) {
      return null;
    } finally { data.recycle(); reply.recycle(); }
  }

  private void open(Uri url, IBinder session) {
    if (opened || isFinishing()) return;
    opened = true;
    handler.removeCallbacksAndMessages(null);
    Intent view = new Intent(Intent.ACTION_VIEW, url);
    if (session != null) {
      Bundle extras = new Bundle();
      extras.putBinder(EXTRA + "SESSION", session);
      view.setPackage(CHROME).putExtras(extras).putExtra(EXTRA + "LAUNCH_AS_TRUSTED_WEB_ACTIVITY", true)
          .putExtra(EXTRA + "TOOLBAR_COLOR", 0xFF0D0F14);
    }
    try { startActivity(view); } catch (ActivityNotFoundException e) {
      try { startActivity(new Intent(Intent.ACTION_VIEW, url)); } catch (ActivityNotFoundException none) {
        android.widget.Toast.makeText(this, "مرورگری روی گوشی پیدا نشد؛ کروم را نصب کنید", android.widget.Toast.LENGTH_LONG).show();
        finish();
      }
    }
  }

  @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); out.putBoolean("opened", opened); }
  /** برگشت از تیم‌پالس: این صفحه خالی است و بسته می‌شود. */
  @Override protected void onRestart() { super.onRestart(); if (opened) finish(); }
  @Override protected void onDestroy() {
    handler.removeCallbacksAndMessages(null);
    if (connection != null) try { getApplicationContext().unbindService(connection); } catch (RuntimeException e) { /* وصل نشده بود */ }
    super.onDestroy();
  }
}
