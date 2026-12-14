// ۱۴۰۵/۰۹/۲۰ — تاریخچه‌ی وصل و قطع شدن Google Calendar / Drive هر حساب.
// قبلاً وقتی اتصال پاک می‌شد (قطع دستی یا رد اجازه از سوی گوگل) هیچ ردی نمی‌ماند و علت فقط حدس زده می‌شد.
// event: connected | disconnected | revoked | undecryptable | push_failed | push_recovered
// پایگاه داده دیر بار می‌شود تا تست‌ها بتوانند پایگاه داده‌ی خودشان را بدهند
const defaultDb = () => require('../config/database');

const KEEP_PER_ACCOUNT = 50;
const KEEP_DELIVERIES = 200;

function ensureGoogleOauthEventsSchema(database = defaultDb()) {
  database.prepare(`
    CREATE TABLE IF NOT EXISTS google_oauth_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      service TEXT NOT NULL,
      event TEXT NOT NULL,
      reason TEXT,
      actor_id TEXT,
      email TEXT,
      created_at INTEGER DEFAULT (strftime('%s','now'))
    )
  `).run();
  database.prepare('CREATE INDEX IF NOT EXISTS idx_google_oauth_events_account ON google_oauth_events(account_id, service, id)').run();
}

function recordGoogleOauthEvent({ accountId, service, event, reason = null, actorId = null, email = null }, database = defaultDb()) {
  try {
    if (!accountId || !service || !event) return;
    ensureGoogleOauthEventsSchema(database);
    if (event === 'undecryptable' || event === 'push_failed') {
      // یک‌بار کافی است؛ هر بار باز شدن تنظیمات دوباره ثبت نشود
      const last = lastGoogleOauthEvent(accountId, service, database);
      if (last && last.event === event && (event === 'undecryptable' || last.reason === (reason ? String(reason).slice(0, 1500) : null))) return;
    }
    database.prepare(`
      INSERT INTO google_oauth_events (account_id, service, event, reason, actor_id, email)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(String(accountId), String(service), String(event), reason ? String(reason).slice(0, 1500) : null,
      actorId ? String(actorId) : null, email ? String(email).slice(0, 200) : null);
    database.prepare(`
      DELETE FROM google_oauth_events WHERE account_id=? AND (event GLOB 'push_*')=? AND id NOT IN (
        SELECT id FROM google_oauth_events WHERE account_id=? AND (event GLOB 'push_*')=? ORDER BY id DESC LIMIT ?
      )
    `).run(String(accountId), Number(event.startsWith('push_')), String(accountId),
      Number(event.startsWith('push_')), event.startsWith('push_') ? KEEP_DELIVERIES : KEEP_PER_ACCOUNT);
  } catch (_) { /* never break OAuth because of the log */ }
}

function lastGoogleOauthEvent(accountId, service, database = defaultDb(), connectionsOnly = false) {
  try {
    ensureGoogleOauthEventsSchema(database);
    return database.prepare(`
      SELECT event, reason, actor_id, email, created_at FROM google_oauth_events
      WHERE account_id=? AND service=? AND (?=0 OR event NOT GLOB 'push_*') ORDER BY id DESC LIMIT 1
    `).get(String(accountId), String(service), Number(connectionsOnly)) || null;
  } catch (_) { return null; }
}

function listGoogleOauthEvents(accountId, { limit = 30 } = {}, database = defaultDb()) {
  try {
    ensureGoogleOauthEventsSchema(database);
    return database.prepare(`
      SELECT service, event, reason, actor_id, email, created_at FROM google_oauth_events
      WHERE account_id=? ORDER BY id DESC LIMIT ?
    `).all(String(accountId), Math.max(1, Math.min(100, Number(limit) || 30)));
  } catch (_) { return []; }
}

module.exports = { ensureGoogleOauthEventsSchema, recordGoogleOauthEvent, lastGoogleOauthEvent, listGoogleOauthEvents };
