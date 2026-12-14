'use strict';

// ورود با گوگل (۱۴۰۵/۰۹/۱۱). کد ورود (authorization code + PKCE) در سرور با client secret عوض می‌شود و
// id_token مستقیماً از گوگل (روی TLS) گرفته می‌شود؛ طبق OpenID Connect همین کانال اعتماد کافی است و
// فیلدهای iss / aud / exp / email_verified بررسی می‌شوند.

const crypto = require('crypto');

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const LINK_TTL_MS = 10 * 60 * 1000;
const LINK_MAX_TRIES = 5;

function fail(status, code) {
  const err = new Error(code);
  err.status = status;
  err.code = code;
  return err;
}

function decodeJwtPayload(jwt) {
  const part = String(jwt || '').split('.')[1];
  if (!part) throw fail(400, 'no_id_token');
  try {
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch (_) {
    throw fail(400, 'bad_id_token');
  }
}

async function fetchGoogleIdentity({ code, redirectUri, codeVerifier, clientId, clientSecret, allowedRedirect, fetchImpl = globalThis.fetch, now = Date.now, timeoutMs = 15000 }) {
  if (!clientId || !clientSecret) throw fail(503, 'google_oauth_not_configured');
  if (!code) throw fail(400, 'missing_code');
  if (typeof allowedRedirect === 'function' && !allowedRedirect(redirectUri)) throw fail(400, 'invalid_redirect_uri');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let json = {};
  try {
    const res = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code',
        ...(codeVerifier ? { code_verifier: codeVerifier } : {}),
      }).toString(),
      signal: ctrl.signal,
    });
    try { json = await res.json(); } catch (_) {}
    if (!res.ok) throw fail(400, json.error === 'invalid_grant' ? 'invalid_grant' : 'google_exchange_failed');
  } catch (err) {
    if (err.status) throw err;
    throw fail(502, 'google_unreachable');
  } finally {
    clearTimeout(timer);
  }
  const p = decodeJwtPayload(json.id_token);
  if (!ISSUERS.has(p.iss)) throw fail(400, 'bad_issuer');
  const aud = Array.isArray(p.aud) ? p.aud : [p.aud];
  if (!aud.includes(clientId)) throw fail(400, 'bad_audience');
  if (!(Number(p.exp) * 1000 > now())) throw fail(400, 'expired_id_token');
  if (!p.sub) throw fail(400, 'no_subject');
  const email = String(p.email || '').trim().toLowerCase();
  if (!email || !(p.email_verified === true || p.email_verified === 'true')) throw fail(400, 'email_not_verified');
  return { sub: String(p.sub), email, name: String(p.name || '').trim().slice(0, 80) };
}

function ensureGoogleLoginSchema(db) {
  const cols = new Set(db.prepare('PRAGMA table_info(accounts)').all().map(c => c.name));
  if (!cols.has('google_sub')) db.exec('ALTER TABLE accounts ADD COLUMN google_sub TEXT');
  if (!cols.has('email_verified_at')) db.exec('ALTER TABLE accounts ADD COLUMN email_verified_at TEXT');
  // ایمیل تأییدشده‌ی حساب گوگلِ وصل‌شده (ممکن است با ایمیل ورود تیم‌پالس فرق کند).
  if (!cols.has('google_email')) db.exec('ALTER TABLE accounts ADD COLUMN google_email TEXT');
  // حساب‌هایی که پیش از این ستون به گوگل وصل شدند فقط با ایمیل یکسان وصل شده بودند.
  db.exec("UPDATE accounts SET google_email=lower(trim(email)) WHERE google_sub IS NOT NULL AND (google_email IS NULL OR google_email='')");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_google_sub ON accounts(google_sub) WHERE google_sub IS NOT NULL");
  db.exec(`CREATE TABLE IF NOT EXISTS google_link_tokens (
    token_hash TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    google_sub TEXT NOT NULL,
    email      TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    tries      INTEGER NOT NULL DEFAULT 0
  )`);
}

// حسابی که قبلاً با همین ایمیل و رمز ساخته شده: اتصال گوگل فقط با یک بار وارد کردن رمز همان حساب.
// (ایمیل‌ها موقع ثبت‌نام تأیید نمی‌شدند؛ بدون این قدم، کسی که با ایمیل دیگری ثبت‌نام کرده بود و رمزش را دارد
// بعداً به داده‌های صاحب واقعی ایمیل دسترسی پیدا می‌کرد.)
function createLinkToken(db, { accountId, sub, email, now = Date.now }) {
  const token = crypto.randomBytes(24).toString('base64url');
  db.prepare('DELETE FROM google_link_tokens WHERE expires_at < ?').run(now());
  db.prepare('INSERT INTO google_link_tokens (token_hash, account_id, google_sub, email, expires_at) VALUES (?,?,?,?,?)')
    .run(crypto.createHash('sha256').update(token).digest('hex'), accountId, sub, email, now() + LINK_TTL_MS);
  return token;
}

function takeLinkToken(db, token, now = Date.now) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(String(token || ''))) return null;
  const h = crypto.createHash('sha256').update(String(token)).digest('hex');
  const row = db.prepare('SELECT * FROM google_link_tokens WHERE token_hash=?').get(h);
  if (!row || row.expires_at < now() || row.tries >= LINK_MAX_TRIES) return null;
  db.prepare('UPDATE google_link_tokens SET tries=tries+1 WHERE token_hash=?').run(h);
  return { ...row, hash: h };
}

function dropLinkToken(db, hash) {
  db.prepare('DELETE FROM google_link_tokens WHERE token_hash=?').run(hash);
}

module.exports = { fetchGoogleIdentity, ensureGoogleLoginSchema, createLinkToken, takeLinkToken, dropLinkToken, decodeJwtPayload, _consts: { LINK_TTL_MS, LINK_MAX_TRIES } };
