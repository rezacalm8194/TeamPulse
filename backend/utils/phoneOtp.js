'use strict';

// کد یک‌بارمصرف پیامکی (۱۴۰۵/۰۹/۱۱). برای بازیابی رمز، تأیید شماره و ورود با شماره.
// کد فقط به‌صورت هش ذخیره می‌شود، ۳ دقیقه اعتبار دارد و ۵ بار بیشتر نمی‌شود اشتباه وارد کرد.
// محدودیت‌ها برای شماره‌ی موجود و ناموجود یکسان شمرده می‌شود تا از پاسخ‌ها نشود فهمید شماره‌ای عضو است یا نه.

const crypto = require('crypto');

const CODE_TTL_MS = 3 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RESEND_GAP_MS = 90 * 1000;
const PER_PHONE_HOUR = 5;
const PER_PHONE_DAY = 10;
const PER_IP_HOUR = 20;
const PURPOSES = new Set(['reset', 'verify', 'login', 'register', 'change']);

function sqlTime(ms) {
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
}

function ensurePhoneOtpSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS phone_otps (
      id          TEXT PRIMARY KEY,
      phone       TEXT NOT NULL,
      purpose     TEXT NOT NULL,
      code_hash   TEXT,
      ip          TEXT NOT NULL DEFAULT '',
      created_at  TEXT NOT NULL,
      expires_at  TEXT NOT NULL,
      attempts    INTEGER NOT NULL DEFAULT 0,
      consumed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_phone_otps_phone ON phone_otps(phone, purpose, created_at);
    CREATE INDEX IF NOT EXISTS idx_phone_otps_ip ON phone_otps(ip, created_at);
  `);
  const cols = new Set(db.prepare('PRAGMA table_info(accounts)').all().map(c => c.name));
  if (!cols.has('phone_verified_at')) db.exec('ALTER TABLE accounts ADD COLUMN phone_verified_at TEXT');
}

class OtpError extends Error {
  constructor(code, status, extra = {}) {
    super(code);
    this.code = code;
    this.status = status;
    Object.assign(this, extra);
  }
}

function createPhoneOtpService({ db, send, secret, now = () => Date.now(), notConfiguredCode = 'sms_not_configured', failedCode = 'sms_failed' }) {
  if (!secret) throw new Error('phoneOtp: secret required');
  ensurePhoneOtpSchema(db);
  const hashCode = (phone, purpose, code) =>
    crypto.createHmac('sha256', secret).update(`${phone}|${purpose}|${code}`).digest('hex');

  // shouldSend=false: فقط شمارش محدودیت (برای شماره‌ای که حسابی ندارد)، بدون پیامک.
  async function requestCode({ phone, purpose, ip = '', shouldSend = true }) {
    if (!PURPOSES.has(purpose)) throw new OtpError('invalid_purpose', 400);
    if (typeof send !== 'function') throw new OtpError(notConfiguredCode, 503);
    const t = now();
    const last = db.prepare(`SELECT created_at FROM phone_otps WHERE phone=? AND purpose=? ORDER BY created_at DESC LIMIT 1`).get(phone, purpose);
    if (last) {
      const wait = Date.parse(last.created_at.replace(' ', 'T') + 'Z') + RESEND_GAP_MS - t;
      if (wait > 0) throw new OtpError('otp_too_soon', 429, { retryAfter: Math.ceil(wait / 1000) });
    }
    const count = (where, args, sinceMs) => db.prepare(`SELECT COUNT(*) AS n FROM phone_otps WHERE ${where} AND created_at > ?`).get(...args, sqlTime(t - sinceMs)).n;
    if (count('phone=?', [phone], 3600000) >= PER_PHONE_HOUR || count('phone=?', [phone], 86400000) >= PER_PHONE_DAY) {
      throw new OtpError('otp_limit', 429, { retryAfter: 3600 });
    }
    if (ip && count('ip=?', [ip], 3600000) >= PER_IP_HOUR) throw new OtpError('otp_limit', 429, { retryAfter: 3600 });
    const code = String(crypto.randomInt(0, 100000)).padStart(5, '0');
    const id = crypto.randomUUID();
    db.prepare(`INSERT INTO phone_otps (id, phone, purpose, code_hash, ip, created_at, expires_at) VALUES (?,?,?,?,?,?,?)`)
      .run(id, phone, purpose, shouldSend ? hashCode(phone, purpose, code) : null, String(ip || '').slice(0, 64), sqlTime(t), sqlTime(t + CODE_TTL_MS));
    if (!shouldSend) return { sent: false };
    try {
      await send(phone, code);
    } catch (err) {
      // ارسال نشد: کد باطل می‌شود و فاصله‌ی ارسال دوباره را نمی‌گیرد.
      db.prepare('DELETE FROM phone_otps WHERE id=?').run(id);
      const codeName = err && (err.code === 'sms_not_configured' || err.code === 'email_not_configured') ? err.code : failedCode;
      throw new OtpError(codeName, 503);
    }
    return { sent: true, ttl: CODE_TTL_MS / 1000 };
  }

  function verifyCode({ phone, purpose, code }) {
    const clean = String(code ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\D/g, '');
    const row = db.prepare(`SELECT * FROM phone_otps WHERE phone=? AND purpose=? AND consumed_at IS NULL AND code_hash IS NOT NULL
      ORDER BY created_at DESC LIMIT 1`).get(phone, purpose);
    if (!row || row.expires_at <= sqlTime(now())) return false;
    if (row.attempts >= MAX_ATTEMPTS) return false;
    db.prepare('UPDATE phone_otps SET attempts=attempts+1 WHERE id=?').run(row.id);
    const expected = Buffer.from(row.code_hash, 'hex');
    const got = Buffer.from(hashCode(phone, purpose, clean), 'hex');
    if (clean.length !== 5 || !crypto.timingSafeEqual(expected, got)) return false;
    const used = db.prepare('UPDATE phone_otps SET consumed_at=? WHERE id=? AND consumed_at IS NULL').run(sqlTime(now()), row.id);
    if (!used.changes) return false;
    // کدهای قبلیِ همین منظور هم باطل می‌شوند.
    db.prepare('UPDATE phone_otps SET consumed_at=? WHERE phone=? AND purpose=? AND consumed_at IS NULL').run(sqlTime(now()), phone, purpose);
    return true;
  }

  function purgeOld() {
    db.prepare('DELETE FROM phone_otps WHERE created_at < ?').run(sqlTime(now() - 7 * 86400000));
  }

  return { requestCode, verifyCode, purgeOld };
}

// ارسال با سرویس «اعتبارسنجی» کاوه‌نگار (verify/lookup) و یک قالب تأییدشده در پنل.
function createKavenegarSender({ apiKey, template, fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) {
  if (!apiKey || !template) return null;
  return async function sendKavenegar(phone, code) {
    const url = `https://api.kavenegar.com/v1/${encodeURIComponent(apiKey)}/verify/lookup.json`
      + `?receptor=${encodeURIComponent(phone)}&token=${encodeURIComponent(code)}&template=${encodeURIComponent(template)}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { method: 'GET', signal: ctrl.signal });
      let body = null;
      try { body = await res.json(); } catch (_) {}
      const status = body && body.return && Number(body.return.status);
      if (!res.ok || status !== 200) {
        const err = new Error(`kavenegar_${status || res.status}`);
        err.code = 'sms_failed';
        err.kavenegarStatus = status || res.status;
        err.kavenegarMessage = body && body.return && body.return.message;
        throw err;
      }
      return true;
    } finally {
      clearTimeout(timer);
    }
  };
}

function createEmailOtpSender({ smtpUrl, mailFrom, mailer } = {}) {
  let transport = null;
  if ((smtpUrl && mailFrom) || mailer) {
    try { transport = mailer || require('nodemailer').createTransport(smtpUrl); } catch (_) { transport = null; }
  }
  if (!transport || !mailFrom) return null;
  return async function sendEmailOtp(targetKey, code) {
    const to = String(targetKey || '').replace(/^email:/i, '').trim();
    if (!to) throw new OtpError('email_failed', 503);
    await transport.sendMail({
      from: mailFrom,
      to,
      subject: 'کد بازیابی رمز عبور تیم‌پالس',
      text: `کد بازیابی رمز عبور شما در تیم‌پالس: ${code}\nاین کد تا ۳ دقیقه اعتبار دارد.\nاگر شما این درخواست را ثبت نکرده‌اید، این ایمیل را نادیده بگیرید.`,
      html: `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.9;color:#111827">
        <p>کد بازیابی رمز عبور شما در <b>تیم‌پالس</b>:</p>
        <p style="font-size:24px;font-weight:700;letter-spacing:6px;direction:ltr;text-align:center;background:#f3f4f6;padding:12px 16px;border-radius:10px">${code}</p>
        <p style="font-size:12px;color:#6b7280">این کد تا ۳ دقیقه اعتبار دارد. اگر شما این درخواست را ثبت نکرده‌اید، این ایمیل را نادیده بگیرید.</p>
      </div>`,
    });
  };
}

module.exports = { ensurePhoneOtpSchema, createPhoneOtpService, createKavenegarSender, createEmailOtpSender, OtpError, _consts: { CODE_TTL_MS, MAX_ATTEMPTS, RESEND_GAP_MS } };
