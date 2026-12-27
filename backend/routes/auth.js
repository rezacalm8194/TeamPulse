const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { randomUUID } = require('crypto');
const db = require('../config/database');
const { sign } = require('../utils/jwt');
const auth = require('../middleware/auth');
const {
  ensureTokenRevocationSchema,
  currentTokenVersion,
  bumpTokenVersion,
  revokeJti,
  purgeExpiredRevokedTokens,
} = require('../utils/tokenRevocation');
const { ensureTeamAccessSchema, normalizeWorkspaceId, workspaceStorageKey } = require('../utils/teamAccessSchema');
const { loadWorkspaceMeta, loadDocumentParts } = require('../utils/documentStore');
const { logger } = require('../utils/logger');
const { createPhoneOtpService, createKavenegarSender, createEmailOtpSender, OtpError } = require('../utils/phoneOtp');
const { createDeviceSessions } = require('../utils/deviceSessions');
const googleLogin = require('../utils/googleLogin');
const googleOauth = require('../utils/googleDriveOauth');
const { isWorkspaceActive } = require('../utils/workspaceTrash');
const {
  ensureAccountTrashSchema,
  isAccountActive,
  ACCOUNT_DEACTIVATED_MESSAGE,
} = require('../utils/accountTrash');
const {
  normalizeTeamPermissions,
  parseJsonArray,
  pickResolvedTeamPermissions,
} = require('../utils/teamPermissions');

ensureTeamAccessSchema(db);
ensureTokenRevocationSchema(db);
ensureAccountTrashSchema(db);
try { db.exec('ALTER TABLE accounts ADD COLUMN phone TEXT'); } catch {}
try { db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_phone_unique ON accounts(phone) WHERE phone IS NOT NULL AND phone<>''"); } catch {}

function normalizeIranPhone(value) {
  let phone = String(value || '')
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .trim()
    .replace(/[^0-9+]/g, '');
  if (phone.startsWith('+98')) phone = '0' + phone.slice(3);
  else if (phone.startsWith('0098')) phone = '0' + phone.slice(4);
  else if (/^9\d{9}$/.test(phone)) phone = '0' + phone;
  return /^09\d{9}$/.test(phone) ? phone : '';
}

// ── کد یک‌بارمصرف پیامکی (کاوه‌نگار) و ایمیلی (SMTP) ──
// بدون KAVENEGAR_API_KEY و KAVENEGAR_OTP_TEMPLATE، مسیرهای کد پیامکی پاسخ sms_not_configured می‌دهند.
const otp = createPhoneOtpService({
  db,
  send: createKavenegarSender({ apiKey: process.env.KAVENEGAR_API_KEY, template: process.env.KAVENEGAR_OTP_TEMPLATE }),
  secret: process.env.OTP_SECRET || process.env.JWT_SECRET || 'teampulse-otp',
});
const emailOtp = createPhoneOtpService({
  db,
  send: createEmailOtpSender({ smtpUrl: process.env.SMTP_URL, mailFrom: process.env.MAIL_FROM }),
  secret: process.env.OTP_SECRET || process.env.JWT_SECRET || 'teampulse-otp',
  notConfiguredCode: 'email_not_configured',
  failedCode: 'email_failed',
});
const OTP_MESSAGES = {
  otp_too_soon: 'کد قبلی تازه فرستاده شده؛ کمی صبر کن و دوباره بخواه.',
  otp_limit: 'تعداد درخواست کد زیاد شده؛ یک ساعت دیگر امتحان کن.',
  sms_not_configured: 'ارسال پیامک هنوز راه‌اندازی نشده؛ با پشتیبانی تماس بگیر.',
  sms_failed: 'ارسال پیامک ممکن نشد؛ چند دقیقه بعد دوباره امتحان کن.',
  email_not_configured: 'ارسال ایمیل هنوز روی سرور راه‌اندازی نشده؛ از بازیابی با شماره موبایل استفاده کن یا با پشتیبانی تماس بگیر.',
  email_failed: 'ارسال ایمیل ممکن نشد؛ چند دقیقه بعد دوباره امتحان کن.',
  invalid_purpose: 'درخواست نامعتبر است.',
};
const OTP_SENT_MESSAGE = 'اگر این شماره در تیم‌پالس ثبت شده باشد، کد برایش پیامک شد.';
const EMAIL_OTP_SENT_MESSAGE = 'اگر این ایمیل در تیم‌پالس ثبت شده باشد، کد بازیابی برایش ایمیل شد.';
const INVALID_CODE = { error: 'invalid_code', message: 'کد درست نیست یا منقضی شده است.' };

function otpErrorResponse(req, res, e) {
  if (e instanceof OtpError) {
    if (e.code === 'sms_failed') logger.warn('otp_sms_failed', { requestId: req.requestId });
    if (e.retryAfter) res.set('Retry-After', String(e.retryAfter));
    return res.status(e.status).json({ error: e.code, message: OTP_MESSAGES[e.code] || e.code, retry_after: e.retryAfter || undefined });
  }
  logger.error('otp_error', { requestId: req.requestId, error: e });
  return res.status(500).json({ error: 'otp_error' });
}

// نشست ماندگار دستگاه به‌جای ذخیره‌ی رمز در مرورگر (utils/deviceSessions.js).
const devices = createDeviceSessions(db);
function issueDeviceToken(req, accountId) {
  if (req.body && req.body.remember === false) return undefined;
  return devices.create(accountId, req.get('user-agent') || '');
}

googleLogin.ensureGoogleLoginSchema(db);
try { db.exec('ALTER TABLE accounts ADD COLUMN discoverable INTEGER NOT NULL DEFAULT 1'); } catch {}
// شماره‌ای که کاربر می‌خواهد جایگزین کند تا کدش را بزند (کد پیامکی فقط برای همین حساب معتبر است).
try { db.exec('ALTER TABLE accounts ADD COLUMN phone_change_pending TEXT'); } catch {}

function activeAccountByPhone(phone) {
  return db.prepare('SELECT * FROM accounts WHERE phone=? AND is_active=1 AND deleted_at IS NULL').get(phone) || null;
}

function publicUser(user) {
  return {
    id: user.id, name: user.name, email: user.email, phone: user.phone || '',
    phone_verified: !!user.phone_verified_at, google_connected: !!user.google_sub,
    business_name: user.business_name, role: user.role,
  };
}

// شماره‌ی خارج از ایران (با کد کشور). فعلاً تأیید پیامکی ندارد؛ فقط برای تماس ذخیره می‌شود.
function normalizeIntlPhone(value) {
  let phone = String(value || '').trim().replace(/[^0-9+]/g, '');
  if (phone.startsWith('00')) phone = '+' + phone.slice(2);
  return /^\+[1-9]\d{7,14}$/.test(phone) && !phone.startsWith('+98') ? phone : '';
}

function phoneOwner(phone) {
  return db.prepare('SELECT id, phone_verified_at, deleted_at FROM accounts WHERE phone=?').get(phone) || null;
}
const PHONE_REGISTERED = { error: 'phone_registered', message: 'این شماره قبلاً روی یک حساب ثبت و تأیید شده؛ وارد شو یا «فراموشی رمز» را بزن.' };

// ثبت‌نام با شماره‌ی ایران، مرحله‌ی ۱: کد پیامکی. (۱۴۰۵/۰۹/۱۱)
router.post('/register/phone/request', async (req, res) => {
  const phone = normalizeIranPhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'invalid phone' });
  const owner = phoneOwner(phone);
  if (owner && owner.deleted_at) return res.status(403).json({ error: 'account_deactivated', message: ACCOUNT_DEACTIVATED_MESSAGE });
  if (owner && owner.phone_verified_at) return res.status(409).json(PHONE_REGISTERED);
  try {
    await otp.requestCode({ phone, purpose: 'register', ip: req.ip, shouldSend: true });
  } catch (e) {
    return otpErrorResponse(req, res, e);
  }
  res.json({ ok: true, ttl: 180 });
});

// ثبت‌نام. شماره‌ی ایران (۰۹…) فقط با کد پیامکی؛ خارج از ایران (foreign) بدون کد، شماره اختیاری با کد کشور.
// اگر شماره روی حسابی بوده که هیچ‌وقت تأیید نشده، با اثبات مالکیت (کد) به حساب تازه منتقل می‌شود و
// حساب قبلی فقط شماره‌اش را از دست می‌دهد (ورود با ایمیل و رمزش سر جایش است).
router.post('/register', async (req, res) => {
  try {
    const { name, password, business_name, business_type } = req.body;
    const email = String(req.body.email || '').trim().toLowerCase();
    const iranPhone = normalizeIranPhone(req.body.phone);
    const foreign = !iranPhone && req.body.foreign === true;
    const intlPhone = foreign ? normalizeIntlPhone(req.body.phone) : '';
    if (!name || !email || !password || (!iranPhone && !foreign))
      return res.status(400).json({ error: 'name, email, phone, password required' });
    if (foreign && String(req.body.phone || '').trim() && !intlPhone)
      return res.status(400).json({ error: 'invalid phone', message: 'شماره را با کد کشور بنویس، مثلاً +4915112345678' });
    if (password.length < 8) return res.status(400).json({ error: 'password too short' });
    const exists = db.prepare('SELECT id, deleted_at FROM accounts WHERE lower(email)=?').get(email);
    if (exists) {
      if (exists.deleted_at) {
        return res.status(403).json({ error: 'account_deactivated', message: ACCOUNT_DEACTIVATED_MESSAGE });
      }
      return res.status(409).json({ error: 'email already exists' });
    }
    const phone = iranPhone || intlPhone || null;
    const owner = phone ? phoneOwner(phone) : null;
    if (owner && owner.deleted_at) return res.status(403).json({ error: 'account_deactivated', message: ACCOUNT_DEACTIVATED_MESSAGE });
    if (owner && (owner.phone_verified_at || !iranPhone)) {
      return res.status(409).json(owner.phone_verified_at ? PHONE_REGISTERED : { error: 'phone already exists' });
    }
    if (iranPhone && !otp.verifyCode({ phone: iranPhone, purpose: 'register', code: req.body.code })) {
      return res.status(400).json(INVALID_CODE);
    }
    const id = randomUUID();
    const hash = await bcrypt.hash(password, 10);
    db.transaction(() => {
      if (owner) {
        db.prepare("UPDATE accounts SET phone=NULL, updated_at=datetime('now') WHERE id=? AND phone_verified_at IS NULL").run(owner.id);
        logger.audit('phone_reassigned', { requestId: req.requestId, actorUserId: id, targetUserId: owner.id, entityType: 'account', entityId: owner.id, metadata: { reason: 'verified_by_new_owner' } });
      }
      db.prepare(`INSERT INTO accounts (id,name,email,phone,phone_verified_at,password,business_name,business_type)
        VALUES (?,?,?,?,?,?,?,?)`).run(id, name, email, phone, iranPhone ? new Date().toISOString().replace('T', ' ').slice(0, 19) : null,
        hash, business_name || null, business_type || null);
    })();
    const token = sign({ id, tv: currentTokenVersion(db, id) });
    logger.info('registration_success', { requestId: req.requestId, userId: id, phone: iranPhone ? 'verified' : (intlPhone ? 'intl' : 'none') });
    res.status(201).json({ token, refresh_token: issueDeviceToken(req, id), user: { id, name, email, phone: phone || '', phone_verified: !!iranPhone, business_name, role: 'owner' } });
  } catch (e) {
    logger.error('registration_failed', { requestId: req.requestId, error: e });
    if (String(e.code || '').startsWith('SQLITE_CONSTRAINT')) {
      return res.status(409).json({ error: 'email already exists' });
    }
    res.status(500).json({ error: 'registration_failed' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const password = req.body.password;
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email || !password)
      return res.status(400).json({ error: 'email and password required' });
    // ورود با شماره موبایل + رمز (۱۴۰۵/۰۹/۱۱): همان فیلد «ایمیل یا شماره». پاسخ خطا با ایمیل یکسان است.
    if (!email.includes('@')) {
      const phone = normalizeIranPhone(email) || normalizeIntlPhone(email);
      const row = phone ? db.prepare('SELECT * FROM accounts WHERE phone=?').get(phone) : null;
      const ok = !!row && await bcrypt.compare(String(password), row.password);
      if (ok && row.deleted_at) return res.status(403).json({ error: 'account_deactivated', message: ACCOUNT_DEACTIVATED_MESSAGE });
      if (!ok || Number(row.is_active) !== 1) {
        logger.warn('login_failed', { requestId: req.requestId, ip: req.ip, reason: 'invalid_credentials', method: 'phone' });
        return res.status(401).json({ error: 'invalid credentials' });
      }
      const token = sign({ id: row.id, tv: currentTokenVersion(db, row.id) });
      logger.info('login_success', { requestId: req.requestId, userId: row.id, ip: req.ip, method: 'phone_password' });
      return res.json({ token, refresh_token: issueDeviceToken(req, row.id), user: publicUser(row) });
    }
    // Legacy databases may contain case-only duplicate emails because the old
    // UNIQUE constraint was case-sensitive. Check each candidate's existing
    // hash and prefer the oldest matching account; never rewrite a password.
    const trashed = db.prepare(`
      SELECT id FROM accounts WHERE lower(trim(email))=? AND deleted_at IS NOT NULL LIMIT 1
    `).get(email);
    if (trashed) {
      return res.status(403).json({ error: 'account_deactivated', message: ACCOUNT_DEACTIVATED_MESSAGE });
    }
    const candidates = db.prepare(`
      SELECT * FROM accounts
      WHERE lower(trim(email))=? AND is_active=1 AND deleted_at IS NULL
      ORDER BY datetime(created_at) ASC, rowid ASC
    `).all(email);
    let user = null;
    for (const candidate of candidates) {
      if (await bcrypt.compare(password, candidate.password)) {
        user = candidate;
        break;
      }
    }
    if (!user) {
      logger.warn('login_failed', { requestId: req.requestId, ip: req.ip, reason: 'invalid_credentials' });
      return res.status(401).json({ error: 'invalid credentials' });
    }
    const token = sign({ id: user.id, tv: currentTokenVersion(db, user.id) });
    logger.info('login_success', { requestId: req.requestId, userId: user.id, ip: req.ip });
    res.json({ token, refresh_token: issueDeviceToken(req, user.id), user: publicUser(user) });
  } catch (e) {
    logger.error('login_error', { requestId: req.requestId, error: e });
    res.status(500).json({ error: e.message });
  }
});

router.get('/me', auth, (req, res) => {
  try {
    const user = db.prepare('SELECT id,name,email,phone,phone_verified_at,discoverable,google_sub,google_email,business_name,business_type,role,plan,created_at,deleted_at FROM accounts WHERE id=?').get(req.user.id);
    if (!user) return res.status(404).json({ error: 'not found' });
    if (user.deleted_at) {
      return res.status(403).json({ error: 'account_deactivated', message: ACCOUNT_DEACTIVATED_MESSAGE });
    }
    const { phone_verified_at: verifiedAt, discoverable, google_sub: googleSub, ...rest } = user;
    res.json({ ...rest, phone_verified: !!verifiedAt, google_connected: !!googleSub, discoverable: Number(discoverable ?? 1) === 1 });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/team-invite/grant', auth, (req, res) => {
  try {
    const workspaceId = normalizeWorkspaceId(req.body?.accountId || 'default');
    const memberEmail = String(req.body?.email || '').trim().toLowerCase();
    const inviteId = String(req.body?.inviteId || '').trim();
    const staffId = String(req.body?.staffId || '').trim();
    const permissions = normalizeTeamPermissions(req.body?.permissions);
    const instructionFolders = Array.isArray(req.body?.instructionFolders) ? req.body.instructionFolders : [];
    if (!workspaceId || !memberEmail.includes('@') || !inviteId || !permissions.length) {
      return res.status(400).json({ error: 'invalid team grant' });
    }
    if (workspaceId !== 'default') {
      // Workspaces in the recycle bin cannot receive or accept team invites.
      const workspace = isWorkspaceActive(db, req.user.id, workspaceId);
      if (!workspace) return res.status(404).json({ error: 'workspace_not_found' });
    }
    db.prepare(`
      INSERT INTO team_access_grants
        (owner_account_id, workspace_id, member_email, staff_id, invite_id, permissions, instruction_folders, status, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', datetime('now'))
      ON CONFLICT(owner_account_id, workspace_id, member_email) DO UPDATE SET
        staff_id=excluded.staff_id,
        invite_id=excluded.invite_id,
        permissions=excluded.permissions,
        instruction_folders=excluded.instruction_folders,
        status='active',
        updated_at=datetime('now')
    `).run(req.user.id, workspaceId, memberEmail, staffId, inviteId,
      JSON.stringify(permissions), JSON.stringify(instructionFolders));
    logger.audit('permission_changed', {
      requestId: req.requestId, actorUserId: req.user.id, targetUserId: null,
      entityType: 'team_access_grant', entityId: inviteId,
      metadata: { workspaceId, action: 'granted', permissionKeys: permissions },
    });
    res.json({ success: true, permissions, instructionFolders });
  } catch (e) {
    logger.error('permission_change_failed', { requestId: req.requestId, userId: req.user.id, error: e });
    res.status(500).json({ error: e.message });
  }
});

// ── ورود با گوگل (۱۴۰۵/۰۹/۱۱) ──
const GOOGLE_LOGIN_MESSAGES = {
  google_oauth_not_configured: 'ورود با گوگل روی سرور تنظیم نشده است.',
  invalid_redirect_uri: 'آدرس بازگشت گوگل نامعتبر است.',
  invalid_grant: 'کد گوگل منقضی شده؛ دوباره «ورود با گوگل» را بزن.',
  email_not_verified: 'ایمیل این حساب گوگل تأیید نشده است.',
  google_unreachable: 'سرور فعلاً به گوگل دسترسی ندارد؛ کمی بعد دوباره امتحان کن.',
};
function googleLoginError(req, res, err) {
  const code = (err && err.code) || 'google_login_failed';
  logger.warn('google_login_failed', { requestId: req.requestId, error: code });
  res.status(Number(err && err.status) || 500).json({ error: code, message: GOOGLE_LOGIN_MESSAGES[code] || 'ورود با گوگل انجام نشد.' });
}
function loginResponse(req, res, user, extra = {}) {
  const token = sign({ id: user.id, tv: currentTokenVersion(db, user.id) });
  logger.info('login_success', { requestId: req.requestId, userId: user.id, ip: req.ip, method: 'google', ...extra });
  res.json({ token, refresh_token: issueDeviceToken(req, user.id), user: publicUser(user) });
}

router.post('/google', async (req, res) => {
  let identity;
  try {
    identity = await googleLogin.fetchGoogleIdentity({
      code: String(req.body.code || ''),
      redirectUri: String(req.body.redirect_uri || ''),
      codeVerifier: String(req.body.code_verifier || ''),
      clientId: googleOauth.clientId(),
      clientSecret: String(process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim(),
      allowedRedirect: googleOauth.allowedRedirect,
    });
  } catch (e) {
    return googleLoginError(req, res, e);
  }
  try {
    const bySub = db.prepare('SELECT * FROM accounts WHERE google_sub=?').get(identity.sub);
    if (bySub) {
      if (bySub.deleted_at) return res.status(403).json({ error: 'account_deactivated', message: ACCOUNT_DEACTIVATED_MESSAGE });
      if (Number(bySub.is_active) !== 1) return res.status(403).json({ error: 'account_inactive', message: 'این حساب غیرفعال است.' });
      return loginResponse(req, res, bySub);
    }
    const byEmail = db.prepare(`SELECT * FROM accounts WHERE lower(trim(email))=? ORDER BY datetime(created_at) ASC, rowid ASC LIMIT 1`).get(identity.email);
    if (byEmail) {
      if (byEmail.deleted_at) return res.status(403).json({ error: 'account_deactivated', message: ACCOUNT_DEACTIVATED_MESSAGE });
      if (byEmail.google_sub) return res.status(409).json({ error: 'google_mismatch', message: 'این ایمیل به حساب گوگل دیگری وصل است.' });
      // حساب قبلی با همین ایمیل: یک بار رمز همان حساب لازم است تا گوگل به آن وصل شود.
      const linkToken = googleLogin.createLinkToken(db, { accountId: byEmail.id, sub: identity.sub, email: identity.email });
      return res.json({ link_required: true, email: identity.email, link_token: linkToken });
    }
    // حساب تازه با ایمیل تأییدشده‌ی گوگل. رمز تصادفی (قابل استفاده نیست تا کاربر خودش رمز بگذارد یا بازیابی کند).
    const id = randomUUID();
    const name = identity.name || identity.email.split('@')[0];
    const hash = await bcrypt.hash(require('crypto').randomBytes(24).toString('base64url'), 10);
    db.prepare(`INSERT INTO accounts (id,name,email,password,google_sub,google_email,email_verified_at) VALUES (?,?,?,?,?,?,datetime('now'))`)
      .run(id, name, identity.email, hash, identity.sub, identity.email);
    logger.info('registration_success', { requestId: req.requestId, userId: id, method: 'google' });
    const user = db.prepare('SELECT * FROM accounts WHERE id=?').get(id);
    const token = sign({ id, tv: currentTokenVersion(db, id) });
    res.status(201).json({ token, refresh_token: issueDeviceToken(req, id), user: publicUser(user), created: true });
  } catch (e) {
    logger.error('google_login_error', { requestId: req.requestId, error: e });
    res.status(500).json({ error: 'google_login_failed', message: 'ورود با گوگل انجام نشد.' });
  }
});

// وصل کردن حساب گوگل از تنظیمات (کاربرِ واردشده). ایمیل گوگل ممکن است با ایمیل ورود فرق کند؛
// ایمیل ورود فقط وقتی «تأییدشده» حساب می‌شود که با ایمیل گوگل یکی باشد.
router.post('/google/connect', auth, async (req, res) => {
  let identity;
  try {
    identity = await googleLogin.fetchGoogleIdentity({
      code: String(req.body.code || ''),
      redirectUri: String(req.body.redirect_uri || ''),
      codeVerifier: String(req.body.code_verifier || ''),
      clientId: googleOauth.clientId(),
      clientSecret: String(process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim(),
      allowedRedirect: googleOauth.allowedRedirect,
    });
  } catch (e) {
    return googleLoginError(req, res, e);
  }
  try {
    const other = db.prepare('SELECT id FROM accounts WHERE google_sub=? AND id<>?').get(identity.sub, req.user.id);
    if (other) return res.status(409).json({ error: 'google_mismatch', message: 'این حساب گوگل به حساب تیم‌پالس دیگری وصل است.' });
    const me = db.prepare('SELECT email FROM accounts WHERE id=?').get(req.user.id);
    const sameEmail = String(me?.email || '').trim().toLowerCase() === identity.email;
    db.prepare(`UPDATE accounts SET google_sub=?, google_email=?,
      email_verified_at=CASE WHEN ? THEN COALESCE(email_verified_at, datetime('now')) ELSE email_verified_at END,
      updated_at=datetime('now') WHERE id=?`).run(identity.sub, identity.email, sameEmail ? 1 : 0, req.user.id);
    logger.info('google_connected', { requestId: req.requestId, userId: req.user.id, sameEmail });
    res.json({ ok: true, google_email: identity.email, google_connected: true });
  } catch (e) {
    logger.error('google_connect_error', { requestId: req.requestId, error: e });
    res.status(500).json({ error: 'google_connect_failed', message: 'اتصال گوگل انجام نشد.' });
  }
});

// اتصال گوگل به حساب موجود با رمز همان حساب (حداکثر ۵ تلاش، ۱۰ دقیقه).
router.post('/google/link', async (req, res) => {
  try {
    const link = googleLogin.takeLinkToken(db, req.body.link_token);
    if (!link) return res.status(410).json({ error: 'link_expired', message: 'مهلت اتصال تمام شده؛ دوباره «ورود با گوگل» را بزن.' });
    const user = db.prepare('SELECT * FROM accounts WHERE id=?').get(link.account_id);
    if (!user || user.deleted_at || Number(user.is_active) !== 1) return res.status(410).json({ error: 'link_expired' });
    if (!await bcrypt.compare(String(req.body.password || ''), user.password)) {
      logger.warn('google_link_bad_password', { requestId: req.requestId, ip: req.ip });
      return res.status(401).json({ error: 'invalid credentials', message: 'رمز درست نیست.' });
    }
    const taken = db.prepare('SELECT id FROM accounts WHERE google_sub=?').get(link.google_sub);
    if (taken && taken.id !== user.id) return res.status(409).json({ error: 'google_mismatch', message: 'این حساب گوگل به حساب دیگری وصل است.' });
    db.prepare("UPDATE accounts SET google_sub=?, google_email=?, email_verified_at=COALESCE(email_verified_at, datetime('now')), updated_at=datetime('now') WHERE id=?")
      .run(link.google_sub, link.email, user.id);
    googleLogin.dropLinkToken(db, link.hash);
    const fresh = db.prepare('SELECT * FROM accounts WHERE id=?').get(user.id);
    return loginResponse(req, res, fresh, { linked: true });
  } catch (e) {
    logger.error('google_link_error', { requestId: req.requestId, error: e });
    res.status(500).json({ error: 'google_link_failed' });
  }
});

// تمدید ورود با نشست ماندگار دستگاه (بدون رمز). توکن دستگاه هر بار عوض می‌شود.
router.post('/refresh', (req, res) => {
  try {
    const rotated = devices.rotate(req.body && req.body.refresh_token);
    if (!rotated) return res.status(401).json({ error: 'refresh_invalid' });
    const user = db.prepare('SELECT * FROM accounts WHERE id=?').get(rotated.accountId);
    if (!user || Number(user.is_active) !== 1 || user.deleted_at) {
      devices.revokeAll(rotated.accountId);
      if (user && user.deleted_at) return res.status(403).json({ error: 'account_deactivated', message: ACCOUNT_DEACTIVATED_MESSAGE });
      return res.status(401).json({ error: 'refresh_invalid' });
    }
    const token = sign({ id: user.id, tv: currentTokenVersion(db, user.id) });
    res.json({ token, refresh_token: rotated.token, user: publicUser(user) });
  } catch (e) {
    logger.error('refresh_failed', { requestId: req.requestId, error: e });
    res.status(500).json({ error: 'refresh_failed' });
  }
});

router.post('/logout', auth, (req, res) => {
  try {
    devices.revoke(req.body && req.body.refresh_token);
    revokeJti(db, { jti: req.user.jti, accountId: req.user.id, exp: req.user.exp });
    purgeExpiredRevokedTokens(db);
    logger.info('logout', { requestId: req.requestId, userId: req.user.id, ip: req.ip });
    res.json({ success: true });
  } catch (e) {
    logger.error('logout_failed', { requestId: req.requestId, userId: req.user.id, error: e });
    res.status(500).json({ error: e.message });
  }
});

router.delete('/team-invite/grant', auth, (req, res) => {
  try {
    const workspaceId = normalizeWorkspaceId(req.body?.accountId || 'default');
    const memberEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!workspaceId || !memberEmail) return res.status(400).json({ error: 'invalid team grant' });
    db.prepare(`
      INSERT INTO team_access_grants
        (owner_account_id,workspace_id,member_email,permissions,instruction_folders,status,updated_at)
      VALUES (?, ?, ?, '[]', '[]', 'revoked', datetime('now'))
      ON CONFLICT(owner_account_id,workspace_id,member_email) DO UPDATE SET
        status='revoked', updated_at=datetime('now')
    `).run(req.user.id, workspaceId, memberEmail);
    logger.audit('permission_changed', {
      requestId: req.requestId, actorUserId: req.user.id, targetUserId: null,
      entityType: 'team_access_grant', entityId: workspaceId,
      metadata: { workspaceId, action: 'revoked' },
    });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/team-invite/resolve', auth, (req, res) => {
  try {
    const ownerUserId = String(req.body?.ownerUserId || '').trim();
    const ownerEmail = String(req.body?.ownerEmail || '').trim().toLowerCase();
    const inviteId = String(req.body?.inviteId || '').trim();
    const invitedEmail = String(req.body?.email || '').trim().toLowerCase();
    const memberEmail = String(req.user.email || '').trim().toLowerCase();
    const workspaceId = normalizeWorkspaceId(req.body?.accountId || 'default');
    if ((!ownerEmail && !ownerUserId) || !memberEmail) return res.status(400).json({ error: 'owner required' });
    if (!workspaceId) return res.status(400).json({ error: 'invalid_workspace' });
    if (invitedEmail && invitedEmail !== memberEmail) return res.status(403).json({ error: 'invite email mismatch' });

    const owner = ownerUserId
      ? db.prepare('SELECT id,name,email FROM accounts WHERE id=? AND is_active=1 AND deleted_at IS NULL').get(ownerUserId)
      : db.prepare('SELECT id,name,email FROM accounts WHERE lower(email)=? AND is_active=1 AND deleted_at IS NULL').get(ownerEmail);
    if (!owner) return res.status(404).json({ error: 'owner not found' });
    if (!isAccountActive(db, owner.id)) {
      return res.status(403).json({ error: 'account_deactivated', message: ACCOUNT_DEACTIVATED_MESSAGE });
    }
    if (ownerEmail && String(owner.email || '').trim().toLowerCase() !== ownerEmail) {
      return res.status(403).json({ error: 'owner email mismatch' });
    }
    if (workspaceId !== 'default') {
      const workspace = isWorkspaceActive(db, owner.id, workspaceId);
      if (!workspace) return res.status(404).json({ error: 'workspace_not_found' });
    }

    const storedGrant = db.prepare(`
      SELECT member_email,staff_id,invite_id,permissions,instruction_folders
      FROM team_access_grants
      WHERE owner_account_id=? AND workspace_id=? AND member_email=? AND status='active'
    `).get(owner.id, workspaceId, memberEmail);
    // دسترسی به ایمیل ورود وصل است. دستگاهی که هنوز شناسه دعوت قبلی را دارد ولی مجوزش فعال است رد نمی‌شود:
    // برنامه این ۴۰۳ را «دسترسی برداشته شد» می‌فهمد و داده را از گوشی کارمند پاک می‌کند (۱۴۰۵/۱۰/۰۳).
    const currentInviteId = String(storedGrant?.invite_id || inviteId || '').trim();
    const storageKey = workspaceStorageKey(owner.id, workspaceId);
    const meta = loadWorkspaceMeta(db, storageKey);
    let members = [];
    if (meta?.layout === 'parts') {
      members = loadDocumentParts(db, storageKey, ['team_members']).collections.team_members || [];
    } else if (meta?.serialized) {
      try {
        const parsed = JSON.parse(meta.serialized);
        members = Array.isArray(parsed?.team_members) ? parsed.team_members : [];
      } catch {}
    }
    let documentMember = members.find(m => {
      const sameEmail = String(m.email || '').trim().toLowerCase() === memberEmail;
      const sameInvite = !currentInviteId || String(m.id || '').trim() === currentInviteId;
      return sameEmail && sameInvite && m.status !== 'حذف‌شده';
    });
    if (!documentMember) {
      documentMember = members.find(m =>
        String(m.email || '').trim().toLowerCase() === memberEmail &&
        m.status !== 'حذف‌شده'
      ) || null;
    }
    if (!documentMember && !storedGrant) return res.status(403).json({ error: 'team access not allowed' });
    // مدیر دسترسی را برداشته: باز شدن برنامه کارمند نباید آن را دوباره فعال کند، حتی اگر نامش هنوز
    // در سند مانده باشد. دعوت دوباره (POST /team-invite/grant یا شناسه دعوت تازه) راه برگشت است.
    if (!storedGrant) {
      const revoked = db.prepare(`
        SELECT invite_id FROM team_access_grants
        WHERE owner_account_id=? AND workspace_id=? AND member_email=? AND status='revoked'
      `).get(owner.id, workspaceId, memberEmail);
      if (revoked && (!revoked.invite_id || String(revoked.invite_id) === String(documentMember.id || ''))) {
        return res.status(403).json({ error: 'team access not allowed' });
      }
    }

    const roleKey = String(
      documentMember?.role_key || documentMember?.roleKey || documentMember?.team_role || 'staff_basic'
    ).trim() || 'staff_basic';
    const permissions = pickResolvedTeamPermissions(
      documentMember?.permissions,
      storedGrant?.permissions,
      roleKey
    );
    const staffId = String(
      documentMember?.staff_id || documentMember?.staffId || storedGrant?.staff_id || ''
    ).trim();
    const instructionFolders = Array.isArray(documentMember?.instruction_folders)
      ? documentMember.instruction_folders
      : (Array.isArray(documentMember?.instructionFolders)
        ? documentMember.instructionFolders
        : parseJsonArray(storedGrant?.instruction_folders));
    const inviteRecordId = String(documentMember?.id || storedGrant?.invite_id || inviteId || '');

    db.prepare(`
      INSERT INTO team_access_grants
        (owner_account_id, workspace_id, member_email, staff_id, invite_id, permissions, instruction_folders, status, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', datetime('now'))
      ON CONFLICT(owner_account_id, workspace_id, member_email) DO UPDATE SET
        staff_id=excluded.staff_id,
        invite_id=excluded.invite_id,
        permissions=excluded.permissions,
        instruction_folders=excluded.instruction_folders,
        status='active',
        updated_at=datetime('now')
    `).run(
      owner.id,
      workspaceId,
      memberEmail,
      staffId,
      inviteRecordId,
      JSON.stringify(permissions),
      JSON.stringify(instructionFolders || [])
    );

    res.json({
      ownerUserId: owner.id,
      ownerName: owner.name || '',
      ownerEmail: owner.email || '',
      accountId: workspaceId,
      staffId,
      roleKey,
      permissions,
      instructionFolders: instructionFolders || []
    });
  } catch (e) {
    if (String(e.code || '').startsWith('SQLITE_CONSTRAINT')) {
      return res.status(409).json({ error: 'email already exists' });
    }
    res.status(500).json({ error: e.message });
  }
});

// ── لیست حساب‌هایی که این کاربر در آن‌ها هم‌تیمی است (برای جابه‌جایی بین حساب‌ها) ──
// منبع: team_access_grants (بر اساس ایمیل). عضوی که مدیر حذفش کرده، حسابِ غیرفعال/حذف‌شده
// و میزکارِ حذف‌شده نشان داده نمی‌شوند.
function readWorkspaceDocForMembership(storageKey) {
  const meta = loadWorkspaceMeta(db, storageKey);
  if (meta?.layout === 'parts') {
    const parts = loadDocumentParts(db, storageKey, ['team_members']);
    return { meta: parts.scalars?.meta || {}, members: parts.collections.team_members || [] };
  }
  if (meta?.serialized) {
    try {
      const parsed = JSON.parse(meta.serialized);
      return { meta: parsed?.meta || {}, members: Array.isArray(parsed?.team_members) ? parsed.team_members : [] };
    } catch {}
  }
  return { meta: {}, members: [] };
}

router.get('/team-memberships', auth, (req, res) => {
  try {
    ensureTeamAccessSchema(db);
    const memberEmail = String(req.user.email || '').trim().toLowerCase();
    if (!memberEmail) return res.json({ memberships: [] });
    const rows = db.prepare(`
      SELECT g.owner_account_id, g.workspace_id, g.staff_id, g.invite_id, g.permissions, g.instruction_folders, g.updated_at,
             a.name AS owner_name, a.email AS owner_email
      FROM team_access_grants g
      JOIN accounts a ON a.id = g.owner_account_id
      WHERE g.member_email=? AND g.status='active' AND a.is_active=1 AND a.deleted_at IS NULL
      ORDER BY g.updated_at DESC
    `).all(memberEmail);
    const memberships = [];
    for (const row of rows) {
      const ownerId = String(row.owner_account_id);
      if (ownerId === String(req.user.id)) continue;
      if (!isAccountActive(db, ownerId)) continue;
      // شناسهٔ نامعتبر را رد کن (نه این‌که به میزکار اصلی صاحب حساب برگردد)
      const workspaceId = normalizeWorkspaceId(row.workspace_id || 'default');
      if (!workspaceId) continue;
      if (!isWorkspaceActive(db, ownerId, workspaceId)) continue;
      let doc = { meta: {}, members: [] };
      try { doc = readWorkspaceDocForMembership(workspaceStorageKey(ownerId, workspaceId)); } catch {}
      const sameEmail = m => String(m?.email || '').trim().toLowerCase() === memberEmail;
      const member = doc.members.find(m => sameEmail(m) && m.status !== 'حذف‌شده') || null;
      // مدیر عضو را حذف کرده (در سند فقط رکورد «حذف‌شده» مانده) → دیگر نشان نده
      if (!member && doc.members.some(sameEmail)) continue;
      const roleKey = String(member?.role_key || member?.roleKey || member?.team_role || 'staff_basic').trim() || 'staff_basic';
      let workspaceName = '';
      if (workspaceId !== 'default') {
        try {
          workspaceName = String(db.prepare('SELECT name FROM account_workspaces WHERE owner_account_id=? AND workspace_id=?').get(ownerId, workspaceId)?.name || '');
        } catch {}
      }
      memberships.push({
        ownerUserId: ownerId,
        ownerName: row.owner_name || '',
        ownerEmail: row.owner_email || '',
        accountId: workspaceId,
        businessName: String(doc.meta?.appTitle || '').trim() || workspaceName || row.owner_name || '',
        workspaceName,
        inviteId: String(member?.id || row.invite_id || ''),
        staffId: String(member?.staff_id || member?.staffId || row.staff_id || ''),
        roleKey,
        permissions: pickResolvedTeamPermissions(member?.permissions, row.permissions, roleKey),
        updatedAt: row.updated_at || '',
      });
    }
    res.json({ memberships });
  } catch (e) {
    logger.error('team_memberships_failed', { requestId: req.requestId, error: e });
    res.status(500).json({ error: e.message });
  }
});

// ریست رمز فقط با شماره و بدون کد امن نبود (هر کس شماره را داشت حساب را می‌گرفت). از ۱۴۰۵/۰۹/۱۱ بسته است.
router.post('/forgot-password', (req, res) => {
  res.status(410).json({ error: 'otp_required', message: 'برای بازیابی رمز، کد پیامکی لازم است. برنامه را تازه کنید.' });
});

// مرحله ۱: درخواست کد. پاسخ برای شماره‌ی ثبت‌شده و ثبت‌نشده یکسان است.
router.post('/forgot-password/request', async (req, res) => {
  const phone = normalizeIranPhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'invalid phone' });
  const user = activeAccountByPhone(phone);
  try {
    await otp.requestCode({ phone, purpose: 'reset', ip: req.ip, shouldSend: !!user });
  } catch (e) {
    return otpErrorResponse(req, res, e);
  }
  res.json({ ok: true, message: OTP_SENT_MESSAGE, ttl: 180 });
});

// مرحله ۲: کد + رمز تازه. موفقیت = شماره هم تأییدشده حساب می‌شود و همه‌ی نشست‌های قبلی بیرون می‌روند.
router.post('/forgot-password/verify', async (req, res) => {
  try {
    const phone = normalizeIranPhone(req.body.phone);
    const newPassword = String(req.body.new_password || '');
    if (!phone) return res.status(400).json({ error: 'invalid phone' });
    if (newPassword.length < 8) return res.status(400).json({ error: 'password too short' });
    const user = activeAccountByPhone(phone);
    if (!user || !otp.verifyCode({ phone, purpose: 'reset', code: req.body.code })) {
      logger.warn('password_reset_bad_code', { requestId: req.requestId, ip: req.ip });
      return res.status(400).json(INVALID_CODE);
    }
    const hash = await bcrypt.hash(newPassword, 10);
    db.transaction(() => {
      db.prepare("UPDATE accounts SET password=?, phone_verified_at=COALESCE(phone_verified_at, datetime('now')), updated_at=datetime('now') WHERE id=?").run(hash, user.id);
      bumpTokenVersion(db, user.id);
      devices.revokeAll(user.id);
    })();
    logger.info('password_reset_by_otp', { requestId: req.requestId, userId: user.id });
    res.json({ success: true });
  } catch (e) {
    logger.error('password_reset_failed', { requestId: req.requestId, error: e });
    res.status(500).json({ error: 'reset_failed' });
  }
});

// بازیابی رمز با ایمیل / جیمیل (با SMTP_URL و MAIL_FROM). پاسخ برای ایمیل ثبت‌شده و ثبت‌نشده یکسان است.
router.post('/forgot-password/email/request', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'invalid_email', message: 'نشانی ایمیل معتبر نیست.' });
  }
  const user = db.prepare('SELECT * FROM accounts WHERE lower(trim(email))=? AND is_active=1 AND deleted_at IS NULL ORDER BY datetime(created_at) ASC, rowid ASC LIMIT 1').get(email) || null;
  try {
    await emailOtp.requestCode({ phone: 'email:' + email, purpose: 'reset', ip: req.ip, shouldSend: !!user });
  } catch (e) {
    return otpErrorResponse(req, res, e);
  }
  res.json({ ok: true, message: EMAIL_OTP_SENT_MESSAGE, ttl: 180 });
});

router.post('/forgot-password/email/verify', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const newPassword = String(req.body?.new_password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'invalid_email', message: 'نشانی ایمیل معتبر نیست.' });
    }
    if (newPassword.length < 8) return res.status(400).json({ error: 'password too short' });
    const user = db.prepare('SELECT * FROM accounts WHERE lower(trim(email))=? AND is_active=1 AND deleted_at IS NULL ORDER BY datetime(created_at) ASC, rowid ASC LIMIT 1').get(email) || null;
    if (!user || !emailOtp.verifyCode({ phone: 'email:' + email, purpose: 'reset', code: req.body?.code })) {
      logger.warn('password_reset_email_bad_code', { requestId: req.requestId, ip: req.ip });
      return res.status(400).json(INVALID_CODE);
    }
    const hash = await bcrypt.hash(newPassword, 10);
    db.transaction(() => {
      db.prepare("UPDATE accounts SET password=?, email_verified_at=COALESCE(email_verified_at, datetime('now')), updated_at=datetime('now') WHERE id=?").run(hash, user.id);
      bumpTokenVersion(db, user.id);
      devices.revokeAll(user.id);
    })();
    logger.info('password_reset_by_email_otp', { requestId: req.requestId, userId: user.id });
    res.json({ success: true });
  } catch (e) {
    logger.error('password_reset_email_failed', { requestId: req.requestId, error: e });
    res.status(500).json({ error: 'reset_failed' });
  }
});

// ── ورود با شماره و کد (فقط برای شماره‌ی تأییدشده) ──
// شماره‌ای که هنوز تأیید نشده ممکن است مال صاحب حساب نباشد؛ پس ورود با کد فقط بعد از «تأیید شماره» فعال است.
router.post('/login/phone/request', async (req, res) => {
  const phone = normalizeIranPhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'invalid phone' });
  const user = activeAccountByPhone(phone);
  try {
    await otp.requestCode({ phone, purpose: 'login', ip: req.ip, shouldSend: !!(user && user.phone_verified_at) });
  } catch (e) {
    return otpErrorResponse(req, res, e);
  }
  res.json({ ok: true, message: OTP_SENT_MESSAGE, ttl: 180 });
});

router.post('/login/phone/verify', (req, res) => {
  try {
    const phone = normalizeIranPhone(req.body.phone);
    if (!phone) return res.status(400).json({ error: 'invalid phone' });
    const user = activeAccountByPhone(phone);
    if (!user || !user.phone_verified_at || !otp.verifyCode({ phone, purpose: 'login', code: req.body.code })) {
      logger.warn('login_failed', { requestId: req.requestId, ip: req.ip, reason: 'invalid_otp' });
      return res.status(400).json(INVALID_CODE);
    }
    const token = sign({ id: user.id, tv: currentTokenVersion(db, user.id) });
    logger.info('login_success', { requestId: req.requestId, userId: user.id, ip: req.ip, method: 'otp' });
    res.json({ token, refresh_token: issueDeviceToken(req, user.id), user: publicUser(user) });
  } catch (e) {
    logger.error('login_error', { requestId: req.requestId, error: e });
    res.status(500).json({ error: 'login_failed' });
  }
});

// ── تأیید شماره‌ی حساب (کاربر واردشده) ──
router.post('/phone/verify/request', auth, async (req, res) => {
  const user = db.prepare('SELECT phone, phone_verified_at FROM accounts WHERE id=?').get(req.user.id);
  const phone = normalizeIranPhone(user && user.phone);
  if (!phone) return res.status(400).json({ error: 'no_phone', message: 'اول شماره تماس حساب را ثبت کن.' });
  if (user.phone_verified_at) return res.json({ ok: true, already: true });
  try {
    await otp.requestCode({ phone, purpose: 'verify', ip: req.ip, shouldSend: true });
  } catch (e) {
    return otpErrorResponse(req, res, e);
  }
  res.json({ ok: true, phone, ttl: 180 });
});

router.post('/phone/verify/confirm', auth, (req, res) => {
  const user = db.prepare('SELECT phone FROM accounts WHERE id=?').get(req.user.id);
  const phone = normalizeIranPhone(user && user.phone);
  if (!phone || !otp.verifyCode({ phone, purpose: 'verify', code: req.body.code })) return res.status(400).json(INVALID_CODE);
  db.prepare("UPDATE accounts SET phone_verified_at=datetime('now'), updated_at=datetime('now') WHERE id=? AND phone=?").run(req.user.id, phone);
  logger.info('phone_verified', { requestId: req.requestId, userId: req.user.id });
  res.json({ ok: true, phone_verified: true });
});

// ── عوض‌کردن شماره‌ی حساب با کد پیامکی (۱۴۰۵/۰۹/۱۲) ──
// شماره‌ی قبلی تا وقتی کد شماره‌ی جدید زده نشده سر جایش می‌ماند؛ پس شماره‌ی اشتباه هم با این راه درست می‌شود.
// رمز فعلی لازم است؛ فقط حساب گوگلی که شماره‌اش هنوز تأیید نشده (رمز ندارد که بداند) بدون رمز می‌تواند.
router.post('/phone/change/request', auth, async (req, res) => {
  try {
    const phone = normalizeIranPhone(req.body.phone);
    if (!phone) return res.status(400).json({ error: 'invalid phone', message: 'شماره باید ۱۱ رقم و با ۰۹ شروع شود.' });
    const user = db.prepare('SELECT id, phone, phone_verified_at, password, google_sub FROM accounts WHERE id=?').get(req.user.id);
    if (!user) return res.status(404).json({ error: 'not found' });
    const currentPassword = String(req.body.current_password || '');
    if (currentPassword) {
      if (!await bcrypt.compare(currentPassword, user.password)) {
        return res.status(401).json({ error: 'current password wrong', message: 'رمز فعلی اشتباه است.' });
      }
    } else if (!(user.google_sub && !user.phone_verified_at)) {
      return res.status(401).json({ error: 'password_required', message: 'برای عوض‌کردن شماره، رمز فعلی را وارد کن.' });
    }
    if (user.phone === phone && user.phone_verified_at) return res.json({ ok: true, already: true, phone });
    const owner = phoneOwner(phone);
    if (owner && owner.id !== user.id && owner.phone_verified_at) {
      return res.status(409).json({ error: 'phone_registered', message: 'این شماره روی حساب دیگری ثبت و تأیید شده است.' });
    }
    db.prepare("UPDATE accounts SET phone_change_pending=?, updated_at=datetime('now') WHERE id=?").run(phone, user.id);
    try {
      await otp.requestCode({ phone, purpose: 'change', ip: req.ip, shouldSend: true });
    } catch (e) {
      return otpErrorResponse(req, res, e);
    }
    res.json({ ok: true, phone, ttl: 180 });
  } catch (e) {
    logger.error('phone_change_request_error', { requestId: req.requestId, error: e });
    res.status(500).json({ error: 'phone_change_failed' });
  }
});

router.post('/phone/change/confirm', auth, (req, res) => {
  try {
    const phone = normalizeIranPhone(req.body.phone);
    const user = db.prepare('SELECT id, phone_change_pending FROM accounts WHERE id=?').get(req.user.id);
    // کد فقط برای شماره‌ای که همین حساب درخواست داده پذیرفته می‌شود.
    if (!phone || !user || user.phone_change_pending !== phone
      || !otp.verifyCode({ phone, purpose: 'change', code: req.body.code })) {
      return res.status(400).json(INVALID_CODE);
    }
    db.transaction(() => {
      const owner = phoneOwner(phone);
      if (owner && owner.id !== user.id) {
        if (owner.phone_verified_at) throw Object.assign(new Error('phone_registered'), { code: 'PHONE_TAKEN' });
        db.prepare("UPDATE accounts SET phone=NULL, updated_at=datetime('now') WHERE id=? AND phone_verified_at IS NULL").run(owner.id);
        logger.audit('phone_reassigned', { requestId: req.requestId, actorUserId: user.id, targetUserId: owner.id, entityType: 'account', entityId: owner.id, metadata: { reason: 'verified_by_new_owner' } });
      }
      db.prepare(`UPDATE accounts SET phone=?, phone_verified_at=datetime('now'), phone_change_pending=NULL,
        updated_at=datetime('now') WHERE id=?`).run(phone, user.id);
    })();
    logger.info('phone_changed', { requestId: req.requestId, userId: user.id });
    res.json({ ok: true, phone, phone_verified: true });
  } catch (e) {
    if (e.code === 'PHONE_TAKEN') return res.status(409).json({ error: 'phone_registered', message: 'این شماره روی حساب دیگری ثبت و تأیید شده است.' });
    logger.error('phone_change_confirm_error', { requestId: req.requestId, error: e });
    res.status(500).json({ error: 'phone_change_failed' });
  }
});

router.put('/password', auth, async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    if (!current_password || String(new_password || '').length < 8) {
      return res.status(400).json({ error: 'password must be at least 8 characters' });
    }
    const user = db.prepare('SELECT * FROM accounts WHERE id=?').get(req.user.id);
    if (!user) return res.status(404).json({ error: 'not found' });
    if (!await bcrypt.compare(current_password, user.password))
      return res.status(401).json({ error: 'current password wrong' });
    const hash = await bcrypt.hash(new_password, 10);
    const tv = db.transaction(() => {
      db.prepare("UPDATE accounts SET password=?, updated_at=datetime('now') WHERE id=?").run(hash, req.user.id);
      // دستگاه‌های دیگر بیرون می‌روند؛ همین دستگاه نشست تازه می‌گیرد.
      devices.revokeAll(req.user.id);
      return bumpTokenVersion(db, req.user.id);
    })();
    const token = sign({ id: req.user.id, tv });
    res.json({ success: true, token, refresh_token: issueDeviceToken(req, req.user.id) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// «مرا با شماره و ایمیلم پیدا کنند» در صفحه‌ی «مشتریان عضو تیم‌پالس» کسب‌وکارهای دیگر (پیش‌فرض روشن).
router.put('/discoverable', auth, (req, res) => {
  const on = req.body && req.body.discoverable !== false;
  db.prepare("UPDATE accounts SET discoverable=?, updated_at=datetime('now') WHERE id=?").run(on ? 1 : 0, req.user.id);
  res.json({ ok: true, discoverable: on });
});

router.put('/phone', auth, async (req, res) => {
  try {
    const phone = normalizeIranPhone(req.body.phone);
    const currentPassword = String(req.body.current_password || '');
    if (!phone) return res.status(400).json({ error: 'invalid phone' });
    const user = db.prepare('SELECT password FROM accounts WHERE id=?').get(req.user.id);
    if (!user || !await bcrypt.compare(currentPassword, user.password)) {
      return res.status(401).json({ error: 'current password wrong' });
    }
    // شماره‌ی تازه دوباره باید تأیید شود (ورود با کد تا آن موقع خاموش است).
    db.prepare(`UPDATE accounts SET phone_verified_at=CASE WHEN phone=? THEN phone_verified_at ELSE NULL END,
      phone=?, updated_at=datetime('now') WHERE id=?`).run(phone, phone, req.user.id);
    res.json({ success: true, phone });
  } catch (e) {
    if (String(e.code || '').startsWith('SQLITE_CONSTRAINT')) {
      return res.status(409).json({ error: 'phone already exists' });
    }
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
