package ir.teampulse.app;

import java.nio.charset.Charset;
import java.security.MessageDigest;
import java.util.regex.Pattern;

/** تصمیم روی خود گوشی: چه پیامکی اصلاً از گوشی بیرون می‌رود. بدون وابستگی به اندروید تا جدا آزمایش شود. */
final class SmsText {
  private SmsText() {}

  private static final String NUM = "[0-9۰-۹٠-٩]";
  private static final Pattern SECRET = Pattern.compile(
      "(?<!کا)رمز(?!\\s*ارز)|کد\\s*(?:تایید|تأیید|ورود|فعال)|\\bOTP\\b|password|(?:verification|security|login)\\s+code", Pattern.CASE_INSENSITIVE);
  private static final Pattern BALANCE = Pattern.compile("(?:مانده|موجودی|موجودي)[^0-9۰-۹٠-٩]{0,25}" + NUM + "[0-9۰-۹٠-٩,٬،.]*[+-]?");
  private static final Pattern MOVE = Pattern.compile("واریز|واريز|برداشت|خرید|خريد|انتقال|نشست|کسر|كسر|پایا|ساتنا");
  private static final Pattern AMOUNT = Pattern.compile(NUM + "{1,3}(?:[,٬،]" + NUM + "{3})+|" + NUM + "{5,}");
  private static final Pattern ACCOUNT = Pattern.compile("مانده|موجودی|موجودي|حساب|کارت|كارت|ریال|ريال|بانک|بانك");

  static boolean isSecret(String body) { return SECRET.matcher(body).find(); }
  static boolean hasBalance(String body) { return BALANCE.matcher(body).find(); }
  /** مانده حساب لازم نیست و از گوشی بیرون نمی‌رود. */
  static String withoutBalance(String body) { return BALANCE.matcher(body).replaceAll(" ").trim(); }

  /** ‎+98، 0098 و 98 و فاصله‌ها یک شماره‌اند؛ نام‌ها بدون توجه به بزرگی حروف. */
  static String sender(String raw) {
    StringBuilder out = new StringBuilder();
    for (char c : String.valueOf(raw == null ? "" : raw).toCharArray()) {
      if (c >= '۰' && c <= '۹') c = (char) ('0' + (c - '۰'));
      else if (c >= '٠' && c <= '٩') c = (char) ('0' + (c - '٠'));
      if (!Character.isWhitespace(c) && c != '-' && c != '\u200e' && c != '\u200f') out.append(Character.toLowerCase(c));
    }
    String s = out.toString();
    if (s.matches("\\+?[0-9]+")) {
      if (s.startsWith("+98")) s = s.substring(3);
      else if (s.startsWith("0098")) s = s.substring(4);
      else if (s.startsWith("98") && s.length() > 8) s = s.substring(2);
      if (s.startsWith("0") && s.length() > 1) s = s.substring(1);
    }
    return s;
  }

  /** موبایل معمولی هیچ‌وقت به‌عنوان بانک پیشنهاد نمی‌شود؛ هر کسی می‌تواند متن شبیه بانک بفرستد. */
  static boolean isPersonalMobile(String raw) { return sender(raw).matches("9[0-9]{9}"); }

  static boolean looksLikeBank(String rawSender, String body) {
    return !isPersonalMobile(rawSender) && !isSecret(body) && MOVE.matcher(body).find()
        && ACCOUNT.matcher(body).find() && AMOUNT.matcher(body).find();
  }

  /** پیامکی که دوباره برسد یک شناسه می‌گیرد؛ اگر مانده ندارد، دو برداشت هم‌مبلغ با زمان از هم جدا می‌شوند. */
  static String uid(String rawSender, String body, long sentAt) {
    try {
      byte[] bytes = MessageDigest.getInstance("SHA-256").digest(
          (sender(rawSender) + "\n" + body + (hasBalance(body) ? "" : "\n" + sentAt)).getBytes(Charset.forName("UTF-8")));
      StringBuilder hex = new StringBuilder();
      for (byte b : bytes) hex.append(String.format(java.util.Locale.US, "%02x", b & 0xff));
      return hex.toString();
    } catch (Exception e) { throw new IllegalStateException(e); }
  }
}
