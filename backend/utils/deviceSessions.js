'use strict';

// نشست ماندگار دستگاه (۱۴۰۵/۰۹/۱۱): جایگزین ذخیره‌ی رمز عبور در مرورگر.
// بعد از ورود، دستگاه یک توکن تصادفی بلند می‌گیرد (در سرور فقط هشش). با آن، بدون رمز، توکن کوتاه‌مدت تازه می‌گیرد.
// هر بار استفاده: توکن عوض می‌شود (چرخش) و مهلتش ۹۰ روز دیگر تمدید می‌شود. توکن قبلی ۲ دقیقه هنوز پذیرفته می‌شود
// تا دو زبانه‌ی هم‌زمان همدیگر را بیرون نیندازند. خروج، تغییر/بازیابی رمز و حذف حساب آن را باطل می‌کنند.

const crypto = require('crypto');

const TTL_MS = 90 * 24 * 3600 * 1000;
const GRACE_MS = 2 * 60 * 1000;
const MAX_PER_ACCOUNT = 20;

const hash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const sqlTime = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
const newToken = () => crypto.randomBytes(32).toString('base64url');

function ensureDeviceSessionsSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS device_sessions (
      id               TEXT PRIMARY KEY,
      account_id       TEXT NOT NULL,
      token_hash       TEXT NOT NULL UNIQUE,
      prev_token_hash  TEXT,
      prev_valid_until TEXT,
      created_at       TEXT NOT NULL,
      last_used_at     TEXT NOT NULL,
      expires_at       TEXT NOT NULL,
      user_agent       TEXT NOT NULL DEFAULT '',
      revoked_at       TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_device_sessions_account ON device_sessions(account_id, revoked_at);
    CREATE INDEX IF NOT EXISTS idx_device_sessions_prev ON device_sessions(prev_token_hash);
  `);
}

function createDeviceSessions(db, { now = () => Date.now() } = {}) {
  ensureDeviceSessionsSchema(db);

  function create(accountId, userAgent = '') {
    const t = now();
    const token = newToken();
    db.prepare(`INSERT INTO device_sessions (id, account_id, token_hash, created_at, last_used_at, expires_at, user_agent)
      VALUES (?,?,?,?,?,?,?)`).run(crypto.randomUUID(), accountId, hash(token), sqlTime(t), sqlTime(t), sqlTime(t + TTL_MS), String(userAgent || '').slice(0, 200));
    // بیشتر از ۲۰ دستگاه فعال؟ قدیمی‌ترین‌ها کنار می‌روند.
    const extra = db.prepare(`SELECT id FROM device_sessions WHERE account_id=? AND revoked_at IS NULL ORDER BY last_used_at DESC LIMIT -1 OFFSET ?`).all(accountId, MAX_PER_ACCOUNT);
    extra.forEach(r => db.prepare('UPDATE device_sessions SET revoked_at=? WHERE id=?').run(sqlTime(t), r.id));
    return token;
  }

  // توکن معتبر → { accountId, token: توکن تازه }؛ نامعتبر → null.
  function rotate(token) {
    if (!/^[A-Za-z0-9_-]{30,100}$/.test(String(token || ''))) return null;
    const t = now();
    const h = hash(token);
    let row = db.prepare('SELECT * FROM device_sessions WHERE token_hash=?').get(h);
    let viaGrace = false;
    if (!row) {
      row = db.prepare('SELECT * FROM device_sessions WHERE prev_token_hash=? AND prev_valid_until > ?').get(h, sqlTime(t));
      viaGrace = !!row;
    }
    if (!row || row.revoked_at || row.expires_at <= sqlTime(t)) return null;
    const next = newToken();
    if (viaGrace) {
      // زبانه‌ی دوم با توکن قبلی آمد: توکن جاری عوض نمی‌شود، فقط یک توکن تازه برای همین دستگاه ساخته می‌شود.
      return { accountId: row.account_id, token: create(row.account_id, row.user_agent) };
    }
    db.prepare(`UPDATE device_sessions SET token_hash=?, prev_token_hash=?, prev_valid_until=?, last_used_at=?, expires_at=? WHERE id=?`)
      .run(hash(next), h, sqlTime(t + GRACE_MS), sqlTime(t), sqlTime(t + TTL_MS), row.id);
    return { accountId: row.account_id, token: next };
  }

  function revoke(token) {
    if (!token) return;
    const h = hash(token);
    db.prepare('UPDATE device_sessions SET revoked_at=? WHERE (token_hash=? OR prev_token_hash=?) AND revoked_at IS NULL').run(sqlTime(now()), h, h);
  }

  function revokeAll(accountId) {
    db.prepare('UPDATE device_sessions SET revoked_at=? WHERE account_id=? AND revoked_at IS NULL').run(sqlTime(now()), accountId);
  }

  function purgeOld() {
    db.prepare('DELETE FROM device_sessions WHERE expires_at < ? OR revoked_at < ?').run(sqlTime(now()), sqlTime(now() - 30 * 86400000));
  }

  return { create, rotate, revoke, revokeAll, purgeOld };
}

function deleteDeviceSessionsForAccount(db, accountId) {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='device_sessions'").get();
  if (has) db.prepare('DELETE FROM device_sessions WHERE account_id=?').run(accountId);
}

module.exports = { createDeviceSessions, ensureDeviceSessionsSchema, deleteDeviceSessionsForAccount, _consts: { TTL_MS, GRACE_MS } };
