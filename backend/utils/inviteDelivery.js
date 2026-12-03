'use strict';

// رساندن دعوت کار مشترک به کسی که هنوز عضو تیم‌پالس نیست (۱۴۰۵/۰۹/۱۲).
// پیامک: کاوه‌نگار verify/lookup با قالب جدا (KAVENEGAR_INVITE_TEMPLATE) که باید در پنل کاوه‌نگار تأیید شود:
//   %token10% شما را به یک کار مشترک در تیم‌پالس دعوت کرد: teampulse.ir/i/%token%
//   token = کد کوتاه لینک (بدون فاصله)، token10 = نام دعوت‌کننده (فاصله مجاز).
// ایمیل: nodemailer با SMTP_URL (مثلاً smtps://user:pass@smtp.example.com:465) و MAIL_FROM.
// بدون این تنظیمات هیچ چیزی فرستاده نمی‌شود و دعوت مثل قبل فقط برای عضوها دیده می‌شود.

function cleanName(value) {
  return String(value || '').replace(/[\u0000-\u001f\u007f%]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'یک همکار';
}
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function createInviteDelivery({ kavenegarApiKey, smsTemplate, smtpUrl, mailFrom, fetchImpl = globalThis.fetch, mailer, timeoutMs = 8000 } = {}) {
  const smsEnabled = !!(kavenegarApiKey && smsTemplate);
  let transport = null;
  if (smtpUrl && mailFrom) {
    try { transport = mailer || require('nodemailer').createTransport(smtpUrl); } catch (_) { transport = null; }
  }
  const emailEnabled = !!transport;

  async function sms(phone, { ownerName, code }) {
    if (!smsEnabled) return false;
    const url = `https://api.kavenegar.com/v1/${encodeURIComponent(kavenegarApiKey)}/verify/lookup.json`
      + `?receptor=${encodeURIComponent(phone)}&template=${encodeURIComponent(smsTemplate)}`
      + `&token=${encodeURIComponent(code)}&token10=${encodeURIComponent(cleanName(ownerName))}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { method: 'GET', signal: ctrl.signal });
      let body = null;
      try { body = await res.json(); } catch (_) {}
      const status = body && body.return && Number(body.return.status);
      if (!res.ok || status !== 200) {
        const err = new Error(`kavenegar_${status || res.status}`);
        err.kavenegarMessage = body && body.return && body.return.message;
        throw err;
      }
      return true;
    } finally {
      clearTimeout(timer);
    }
  }

  async function email(to, { ownerName, title, when, url }) {
    if (!emailEnabled) return false;
    const name = cleanName(ownerName);
    await transport.sendMail({
      from: mailFrom,
      to,
      subject: `${name} شما را به یک کار مشترک در تیم‌پالس دعوت کرد`,
      text: `${name} شما را به این کار دعوت کرده است:\n${title}${when ? '\n' + when : ''}\n\nبرای دیدن و پذیرفتن:\n${url}\n\nاگر این شخص را نمی‌شناسید، این ایمیل را نادیده بگیرید.`,
      html: `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.9;color:#222;max-width:520px">
        <p><b>${escapeHtml(name)}</b> شما را به این کار در تیم‌پالس دعوت کرده است:</p>
        <div style="padding:12px 14px;border-radius:10px;background:#f3f1ff;margin:10px 0"><b>${escapeHtml(title)}</b>${when ? `<br><span style="color:#666">${escapeHtml(when)}</span>` : ''}</div>
        <p><a href="${escapeHtml(url)}" style="display:inline-block;background:#7c6af7;color:#fff;text-decoration:none;padding:10px 22px;border-radius:9px">دیدن و پذیرفتن دعوت</a></p>
        <p style="font-size:12px;color:#888">لینک ۷ روز اعتبار دارد و فقط یک بار استفاده می‌شود. اگر این شخص را نمی‌شناسید، این ایمیل را نادیده بگیرید.</p>
      </div>`,
    });
    return true;
  }

  return { smsEnabled, emailEnabled, sms, email };
}

module.exports = { createInviteDelivery };
