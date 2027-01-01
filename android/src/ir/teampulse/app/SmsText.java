package ir.teampulse.app;

import java.nio.charset.Charset;
import java.security.MessageDigest;
import java.util.regex.Pattern;

/** تصمیم روی خود گوشی: چه پیامکی اصلاً از گوشی بیرون می‌رود. بدون وابستگی به اندروید تا جدا آزمایش شود. */
final class SmsText {
  private SmsText() {}

  private static final String NUM = "[0-9۰-۹٠-٩]", SEP = "[ ,٬،.٫'’_/-]";
  // «18 900 000» و «18/900/000» هم یک عددند؛ وگرنه تکه‌ای از مانده جا می‌ماند.
  private static final String GROUPS = "(?:" + SEP + NUM + "{3}(?!" + NUM + "))";
  private static final String NUMBER = "(?:" + NUM + "{1,3}" + GROUPS + "+|" + NUM + "[0-9۰-۹٠-٩,٬،.]*" + GROUPS + "*)";
  private static final int FLAGS = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;
  // هر «کد» یا code رمز فرض می‌شود، مگر کدهایی که می‌دانیم بی‌خطرند؛ جمله‌بندی تازه بانک‌ها نباید رمزی را بیرون بفرستد.
  private static final Pattern SECRET = Pattern.compile(
      "(?<!کا)رمز(?!\\s*ارز)|عبور|گذر\\s*واژه|پس\\s*ورد|نام\\s*کاربری|احراز\\s*هویت"
      + "|(?<![\\u0600-\\u06FF])کد(?:های|هاي)?(?![\\u0600-\\u06FF])(?!\\s*(?:ره?گیری|پیگیری|پی\\s+گیری|ارجاع|مرجع|سند|شعبه|پایانه|ترمینال|پذیرنده))"
      + "|(?:یک|1|۱)\\s*بار\\s*مصرف|(?<![\\u0600-\\u06FF])پین(?![\\u0600-\\u06FF])"
      + "|pass\\s*word|pass\\s*code|pass\\s*phrase|user\\s*name|one[\\s-]*time|\\b(?:otp|pin|pwd|cvv2?|tac)\\b"
      + "|(?<!tracking )(?<!reference )(?<!ref )(?<!branch )(?<!terminal )\\bcode\\b", FLAGS);
  private static final String LABEL = "(?:باقی\\s*)?مانده|موجودی|\\b(?:balance|bal|available|avbl|avl|mandeh?|mojoo?di|mojudi)\\b";
  private static final String BIG = "(?:" + NUM + "{1,3}(?:[ ,٬،.]" + NUM + "{3})+|" + NUM + "{5,})";
  private static final Pattern BALANCE = Pattern.compile("(?:" + LABEL + ")[^0-9۰-۹٠-٩]{0,40}" + NUMBER + "[+-]?", FLAGS);
  private static final Pattern BALANCE_SAME_LINE = Pattern.compile("(?:" + LABEL + ")[^0-9۰-۹٠-٩\n]{0,40}" + NUMBER + "[+-]?", FLAGS);
  // «۱۲٬۰۰۰٬۰۰۰ ریال مانده»: عددی که برچسبش بعد از خودش آمده است.
  private static final Pattern BALANCE_BEFORE = Pattern.compile("[+-]?" + NUMBER + "[+-]?[ \\t]*(?:ریال|تومان|irr|rials?)?[ \\t]*(?:" + LABEL + ")(?![^0-9۰-۹٠-٩]{0,40}" + BIG + ")", FLAGS);
  private static final Pattern MOVE = Pattern.compile("واریز|برداشت|خرید|انتقال|نشست|کسر|پایا|ساتنا|پرداخت|حواله|دریافت|deposit|withdraw|purchase|transfer|debit|credit", FLAGS);
  private static final String MONEY = "(?:" + NUM + "{1,3}(?:[ ,٬،]" + NUM + "{3})+|" + NUM + "{4,})";
  private static final Pattern AMOUNT = Pattern.compile(MONEY);
  private static final Pattern SIGNED = Pattern.compile("[+-] ?" + MONEY + "|" + MONEY + "[+-](?!" + NUM + ")");
  private static final Pattern ACCOUNT = Pattern.compile("مانده|موجودی|حساب|کارت|ریال|بانک|account|balance|bank", FLAGS);

  /** «كد»، «کد‌»، «کـد» و نویسه‌های نامرئی یکسان خوانده شوند تا هیچ‌کدام از فیلتر رد نشود. */
  static String plain(String body) {
    return body.replace('ي', 'ی').replace('ى', 'ی').replace('ك', 'ک').replace('أ', 'ا').replace('\u200c', ' ')
        .replaceAll("[\\u00a0\\u1680\\u2000-\\u200a\\u202f\\u205f\\u3000\\t]", " ")
        .replace('−', '-').replace('–', '-').replace('＋', '+')
        .replaceAll("[\\u0640\\u064b-\\u065f\\u200b\\u200d-\\u200f\\u202a-\\u202e\\u2060-\\u2069\\ufeff]", "");
  }

  static boolean isSecret(String body) { return SECRET.matcher(plain(body)).find(); }
  static boolean hasBalance(String body) { return BALANCE.matcher(plain(body)).find(); }
  /** مانده حساب لازم نیست و از گوشی بیرون نمی‌رود. */
  static String withoutBalance(String body) {
    String text = BALANCE_SAME_LINE.matcher(plain(body)).replaceAll(" ");
    return BALANCE.matcher(BALANCE_BEFORE.matcher(text).replaceAll(" ")).replaceAll(" ").trim();
  }
  /** فقط متنی فرستاده می‌شود که واقعاً شکل تراکنش دارد؛ تبلیغ و اطلاعیه بانک و پیام «فقط مانده» در گوشی می‌ماند. */
  static boolean isTransaction(String body) {
    String rest = withoutBalance(body);
    return AMOUNT.matcher(rest).find() && (MOVE.matcher(rest).find() || SIGNED.matcher(rest).find());
  }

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
    return !isPersonalMobile(rawSender) && !isSecret(body) && isTransaction(body) && ACCOUNT.matcher(plain(body)).find();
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
