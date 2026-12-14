'use strict';

// کار مشترک بین حساب‌ها، مرحله ۱ (۱۴۰۵/۰۹/۱۲)
// سازنده یک کارِ خودش را با شماره یا ایمیل تأییدشده‌ی همکار به اشتراک می‌گذارد. کار کپی نمی‌شود:
// یک ردیف در shared_tasks (تصویری از عنوان، روز و ساعت) و یک ردیف برای هر دعوت‌شده. همکار بعد از
// پذیرفتن، کار را در فهرست کارهای خودش می‌بیند و تیک «انجام شد» او جدا از سازنده است.
// مثل درخواست صورتحساب: پاسخ دعوت هیچ‌وقت نمی‌گوید حسابی با آن شماره/ایمیل هست یا نه، و
// دعوت فقط به حسابی نشان داده می‌شود که همان شماره/ایمیل را تأیید کرده باشد.

const express = require('express');
const crypto = require('crypto');

const MAX_MEMBERS = 20;
const MESSAGE_MAX = 500;
const MESSAGES_PER_DAY = 200;
const LINK_TTL_DAYS = 7;
const hashToken = token => crypto.createHash('sha256').update(String(token)).digest('hex');
const INVITES_PER_DAY = 50;
const MEMBER_STATUSES = new Set(['accepted', 'declined', 'maybe']);
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
// چند دقیقه قبل از شروع کار (همان گزینه‌های گوگل کلندر).
const REMIND_CHOICES = new Set([10, 15, 30, 60, 120, 180, 1440, 2880]);
const MAX_REMINDERS = 3;
// یادآوری‌ای که سرور خاموش بوده و تا ۳۰ دقیقه بعد از موعدش فرستاده نشده، دیگر فرستاده نمی‌شود.
const REMIND_CATCH_UP_MS = 30 * 60 * 1000;
const IRAN_OFFSET_MS = 3.5 * 3600 * 1000;

function parseRemindMins(raw) {
  try {
    const list = JSON.parse(raw || '[]');
    return Array.isArray(list) ? list.map(Number).filter(n => REMIND_CHOICES.has(n)).slice(0, MAX_REMINDERS) : [];
  } catch (_) { return []; }
}
function jalaliToGregorian(jy, jm, jd) {
  jy += 1595;
  let days = -355668 + (365 * jy) + (~~(jy / 33) * 8) + ~~(((jy % 33) + 3) / 4) + jd + ((jm < 7) ? (jm - 1) * 31 : ((jm - 7) * 30) + 186);
  let gy = 400 * ~~(days / 146097);
  days %= 146097;
  if (days > 36524) { gy += 100 * ~~(--days / 36524); days %= 36524; if (days >= 365) days++; }
  gy += 4 * ~~(days / 1461);
  days %= 1461;
  if (days > 365) { gy += ~~((days - 1) / 365); days = (days - 1) % 365; }
  let gd = days + 1;
  const sal = [0, 31, ((gy % 4 === 0 && gy % 100 !== 0) || (gy % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  for (gm = 0; gm < 13 && gd > sal[gm]; gm++) gd -= sal[gm];
  return [gy, gm, gd];
}
// «1405/09/07» + «10:30» به وقت تهران → زمان UTC.
function taskStartMs(dateJalali, time) {
  const d = normalizeJalaliDate(dateJalali);
  const t = normalizeTime(time);
  if (!d || !t) return null;
  const [jy, jm, jd] = d.split('/').map(Number);
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
  const [h, mi] = t.split(':').map(Number);
  return Date.UTC(gy, gm - 1, gd, h, mi, 0) - IRAN_OFFSET_MS;
}
function remindLabel(min) {
  if (min >= 1440) return min === 1440 ? 'فردا' : `${(min / 1440).toLocaleString('fa-IR')} روز دیگر`;
  if (min >= 60) return `${(min / 60).toLocaleString('fa-IR')} ساعت دیگر`;
  return `${min.toLocaleString('fa-IR')} دقیقه دیگر`;
}

// هر دقیقه از server صدا زده می‌شود. کلید هر یادآوری روز، ساعت و فاصله را دارد؛
// پس اگر سازنده ساعت را عوض کند، یادآوری‌های تازه دوباره فعال می‌شوند.
async function processSharedReminders(db, push, now = new Date()) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='shared_task_members'").get()) return 0;
  const nowMs = now.getTime();
  const rows = db.prepare(`SELECT m.id, m.account_id, m.remind_mins, m.reminded_keys, t.title, t.date_jalali, t.time, t.owner_name
    FROM shared_task_members m JOIN shared_tasks t ON t.id=m.task_id
    WHERE m.account_id IS NOT NULL AND m.status IN ('accepted','maybe') AND m.done_at IS NULL
      AND t.status='active' AND t.date_jalali<>'' AND t.time<>'' AND m.remind_mins<>'[]'`).all();
  let sent = 0;
  for (const r of rows) {
    const start = taskStartMs(r.date_jalali, r.time);
    if (start == null || start < nowMs - 86400000) continue;
    let keys;
    try { keys = new Set(JSON.parse(r.reminded_keys || '[]')); } catch (_) { keys = new Set(); }
    let changed = false;
    for (const min of parseRemindMins(r.remind_mins)) {
      const key = `${r.date_jalali}|${r.time}|${min}`;
      if (keys.has(key)) continue;
      const due = start - min * 60000;
      if (due > nowMs) continue;
      keys.add(key);
      changed = true;
      if (nowMs - due > REMIND_CATCH_UP_MS) continue;
      try {
        await push(r.account_id, 'default', `⏰ ${r.title}`, `${remindLabel(min)} · ساعت ${r.time}${r.owner_name ? ' · با ' + r.owner_name : ''}`,
          { kind: 'todo', tag: 'shared-remind-' + r.id + '-' + min, url: '/app#todolist' });
        sent++;
      } catch (_) { /* push خراب نباید حلقه را بشکند */ }
    }
    if (changed) db.prepare('UPDATE shared_task_members SET reminded_keys=? WHERE id=?').run(JSON.stringify([...keys].slice(-30)), r.id);
  }
  return sent;
}

function nowSql(offsetMs = 0) {
  return new Date(Date.now() + offsetMs).toISOString().replace('T', ' ').slice(0, 19);
}
function cleanText(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function cleanNote(value, max) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max);
}
function normalizeIranMobile(value) {
  let p = String(value ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^0-9+]/g, '');
  if (p.startsWith('+98')) p = '0' + p.slice(3);
  else if (p.startsWith('0098')) p = '0' + p.slice(4);
  else if (/^9\d{9}$/.test(p)) p = '0' + p;
  return /^09\d{9}$/.test(p) ? p : '';
}
function normalizeWorkspaceId(value) {
  const id = String(value || 'default').trim();
  if (!id || id === 'default') return 'default';
  return /^acc_[a-zA-Z0-9_-]{6,80}$/.test(id) ? id : null;
}
// روز به شکل «۱۴۰۵/۰۹/۱۲» یا «1405/09/12»؛ همیشه با رقم لاتین و صفر جلو ذخیره می‌شود.
function normalizeJalaliDate(value) {
  const s = String(value ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).trim();
  const m = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!m) return '';
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (y < 1300 || y > 1600 || mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return `${y}/${String(mo).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
}
function normalizeTime(value) {
  const s = String(value ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).trim();
  if (!s) return '';
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return `${String(+m[1]).padStart(2, '0')}:${m[2]}`;
}

function ensureSharedTasksSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS shared_tasks (
      id                 TEXT PRIMARY KEY,
      owner_account_id   TEXT NOT NULL,
      owner_workspace_id TEXT NOT NULL,
      owner_todo_id      TEXT NOT NULL,
      owner_name         TEXT NOT NULL DEFAULT '',
      title              TEXT NOT NULL,
      note               TEXT NOT NULL DEFAULT '',
      date_jalali        TEXT NOT NULL DEFAULT '',
      time               TEXT NOT NULL DEFAULT '',
      duration_min       INTEGER NOT NULL DEFAULT 0,
      owner_done         INTEGER NOT NULL DEFAULT 0,
      status             TEXT NOT NULL DEFAULT 'active',
      created_at         TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_shared_tasks_owner_todo ON shared_tasks(owner_account_id, owner_workspace_id, owner_todo_id);
    CREATE TABLE IF NOT EXISTS shared_task_members (
      id            TEXT PRIMARY KEY,
      task_id       TEXT NOT NULL,
      target_email  TEXT,
      target_phone  TEXT,
      account_id    TEXT,
      member_name   TEXT NOT NULL DEFAULT '',
      status        TEXT NOT NULL DEFAULT 'pending',
      done_at       TEXT,
      invited_at    TEXT NOT NULL DEFAULT (datetime('now')),
      responded_at  TEXT,
      seen_version  TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_shared_task_members_task ON shared_task_members(task_id);
    CREATE INDEX IF NOT EXISTS idx_shared_task_members_email ON shared_task_members(target_email);
    CREATE INDEX IF NOT EXISTS idx_shared_task_members_phone ON shared_task_members(target_phone);
    CREATE INDEX IF NOT EXISTS idx_shared_task_members_account ON shared_task_members(account_id);
  `);
  // یادآوری برای همکار (مرحله ۲): هر همکار زمان‌های یادآوری خودش را دارد؛ پیش‌فرض ۲ ساعت قبل.
  const memCols = new Set(db.prepare('PRAGMA table_info(shared_task_members)').all().map(c => c.name));
  if (!memCols.has('remind_mins')) db.exec(`ALTER TABLE shared_task_members ADD COLUMN remind_mins TEXT NOT NULL DEFAULT '[120]'`);
  // دعوت با لینک (مرحله ۴): ردیف عضو بدون شماره/ایمیل؛ اولین حسابی که لینک را بپذیرد صاحبش می‌شود.
  if (!memCols.has('link_token_hash')) db.exec('ALTER TABLE shared_task_members ADD COLUMN link_token_hash TEXT');
  // رساندن دعوت به غیرعضو با پیامک/ایمیل (۱۴۰۵/۰۹/۱۲)؛ فقط داخلی، به سازنده نشان داده نمی‌شود.
  if (!memCols.has('delivered_at')) db.exec('ALTER TABLE shared_task_members ADD COLUMN delivered_at TEXT');
  if (!memCols.has('delivered_via')) db.exec('ALTER TABLE shared_task_members ADD COLUMN delivered_via TEXT');
  if (!memCols.has('link_expires_at')) db.exec('ALTER TABLE shared_task_members ADD COLUMN link_expires_at TEXT');
  if (!memCols.has('reminded_keys')) db.exec(`ALTER TABLE shared_task_members ADD COLUMN reminded_keys TEXT NOT NULL DEFAULT '[]'`);
  // پیام کوتاه روی کار مشترک (مرحله ۶)
  db.exec(`
    CREATE TABLE IF NOT EXISTS shared_task_messages (
      id          TEXT PRIMARY KEY,
      task_id     TEXT NOT NULL,
      account_id  TEXT NOT NULL,
      author_name TEXT NOT NULL DEFAULT '',
      body        TEXT NOT NULL,
      created_at  TEXT NOT NULL,
      deleted_at  TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_shared_task_messages_task ON shared_task_messages(task_id, created_at);
  `);
  const taskCols = new Set(db.prepare('PRAGMA table_info(shared_tasks)').all().map(c => c.name));
  if (!taskCols.has('owner_seen_at')) db.exec('ALTER TABLE shared_tasks ADD COLUMN owner_seen_at TEXT');
  const accCols = new Set(db.prepare('PRAGMA table_info(accounts)').all().map(c => c.name));
  if (!accCols.has('phone')) db.exec('ALTER TABLE accounts ADD COLUMN phone TEXT');
  if (!accCols.has('phone_verified_at')) db.exec('ALTER TABLE accounts ADD COLUMN phone_verified_at TEXT');
  if (!accCols.has('email_verified_at')) db.exec('ALTER TABLE accounts ADD COLUMN email_verified_at TEXT');
  if (!accCols.has('google_email')) db.exec('ALTER TABLE accounts ADD COLUMN google_email TEXT');
  if (!accCols.has('google_sub')) db.exec('ALTER TABLE accounts ADD COLUMN google_sub TEXT');
}

function deleteSharedTasksForAccount(db, accountId) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='shared_tasks'").get()) return;
  const ids = db.prepare('SELECT id FROM shared_tasks WHERE owner_account_id=?').all(accountId).map(r => r.id);
  ids.forEach(id => db.prepare('DELETE FROM shared_task_members WHERE task_id=?').run(id));
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='shared_task_messages'").get()) {
    ids.forEach(id => db.prepare('DELETE FROM shared_task_messages WHERE task_id=?').run(id));
    db.prepare('DELETE FROM shared_task_messages WHERE account_id=?').run(accountId);
  }
  db.prepare('DELETE FROM shared_tasks WHERE owner_account_id=?').run(accountId);
  db.prepare('DELETE FROM shared_task_members WHERE account_id=?').run(accountId);
}

function createSharedTasksRouter(deps) {
  const { db, requireAuth, isWorkspaceActive } = deps;
  ensureSharedTasksSchema(db);
  const router = express.Router();
  const newId = () => crypto.randomUUID();

  function notify(accountId, title, body) {
    if (typeof deps.push !== 'function' || !accountId) return;
    try {
      Promise.resolve(deps.push(accountId, 'default', title, body, { kind: 'todo', tag: 'shared-task-' + Date.now(), url: '/app#todolist' })).catch(() => {});
    } catch (_) {}
  }
  function workspaceOf(req, res, source) {
    const ws = normalizeWorkspaceId(source);
    if (!ws) { res.status(400).json({ error: 'invalid_workspace' }); return null; }
    if (!isWorkspaceActive(db, req.user.id, ws)) { res.status(404).json({ error: 'workspace_not_found' }); return null; }
    return ws;
  }
  function account(id) {
    return db.prepare('SELECT id, name, email, email_verified_at, google_email, google_sub, phone, phone_verified_at, is_active, deleted_at FROM accounts WHERE id=?').get(id) || null;
  }
  // شماره و ایمیل‌هایی که این حساب ثابت کرده مال خودش است.
  function verifiedIds(id) {
    const a = account(id);
    if (!a) return { emails: [], phone: '' };
    const emails = new Set();
    if (a.email && a.email_verified_at) emails.add(String(a.email).trim().toLowerCase());
    if (a.google_sub && a.google_email) emails.add(String(a.google_email).trim().toLowerCase());
    return { emails: [...emails], phone: a.phone_verified_at ? normalizeIranMobile(a.phone) : '' };
  }
  function findAccountByTarget(email, phone) {
    if (email) {
      return db.prepare(`SELECT id FROM accounts WHERE ((lower(trim(email))=? AND email_verified_at IS NOT NULL) OR (google_sub IS NOT NULL AND lower(google_email)=?))
        AND is_active=1 AND deleted_at IS NULL LIMIT 1`).get(email, email) || null;
    }
    return db.prepare('SELECT id FROM accounts WHERE phone=? AND phone_verified_at IS NOT NULL AND is_active=1 AND deleted_at IS NULL LIMIT 1').get(phone) || null;
  }
  function ownTask(req, res) {
    const task = db.prepare('SELECT * FROM shared_tasks WHERE id=? AND owner_account_id=?').get(String(req.params.id || ''), req.user.id);
    if (!task) { res.status(404).json({ error: 'not_found' }); return null; }
    return task;
  }
  function snapshotFrom(body) {
    const title = cleanText(body?.title, 200);
    if (!title) return { error: 'title_required' };
    const date = body?.date_jalali ? normalizeJalaliDate(body.date_jalali) : '';
    if (body?.date_jalali && !date) return { error: 'invalid_date' };
    const time = normalizeTime(body?.time);
    if (time === null) return { error: 'invalid_time' };
    const dur = Math.max(0, Math.min(24 * 60, Math.round(Number(body?.duration_min) || 0)));
    return { title, note: cleanNote(body?.note, 1000), date_jalali: date, time: time || '', duration_min: time ? dur : 0, owner_done: body?.done ? 1 : 0 };
  }
  function memberView(m) {
    return {
      id: m.id,
      target: m.target_email || m.target_phone || (m.link_token_hash ? 'لینک دعوت' : ''),
      via_link: !!(m.link_token_hash && !m.target_email && !m.target_phone),
      link_expired: !!(m.link_token_hash && !m.target_email && !m.target_phone && !m.account_id && m.link_expires_at && m.link_expires_at < nowSql()),
      name: m.status === 'accepted' || m.status === 'maybe' || m.status === 'declined' || (m.account_id && !m.target_email && !m.target_phone) ? m.member_name : '',
      status: m.status,
      done: !!m.done_at,
      done_at: m.done_at || null,
      invited_at: m.invited_at,
      responded_at: m.responded_at || null,
    };
  }
  // خوانده‌نشده = پیام دیگران بعد از آخرین باری که این نفر گفتگو را باز کرده.
  function messageStats(taskId, me, seenAt) {
    const total = db.prepare('SELECT COUNT(*) AS n FROM shared_task_messages WHERE task_id=? AND deleted_at IS NULL').get(taskId).n;
    const unread = db.prepare(`SELECT COUNT(*) AS n FROM shared_task_messages WHERE task_id=? AND deleted_at IS NULL AND account_id<>?
      AND created_at > ?`).get(taskId, me, seenAt || '').n;
    return { message_count: total, unread_count: unread };
  }
  function taskView(t) {
    return {
      id: t.id, title: t.title, note: t.note, date_jalali: t.date_jalali, time: t.time, duration_min: t.duration_min,
      owner_done: !!t.owner_done, status: t.status, owner_name: t.owner_name, updated_at: t.updated_at,
    };
  }

  // سازنده: ساختن یا به‌روز کردن تصویر کار (یک ردیف برای هر کار سازنده).
  router.post('/', requireAuth, (req, res) => {
    const ws = workspaceOf(req, res, req.body?.workspace);
    if (!ws) return;
    const todoId = cleanText(req.body?.todo_id, 64);
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(todoId)) return res.status(400).json({ error: 'invalid_todo' });
    const snap = snapshotFrom(req.body);
    if (snap.error) return res.status(400).json({ error: snap.error });
    const ownerName = cleanText(req.body?.owner_name, 80) || cleanText(account(req.user.id)?.name, 80);
    const at = nowSql();
    const existing = db.prepare('SELECT * FROM shared_tasks WHERE owner_account_id=? AND owner_workspace_id=? AND owner_todo_id=?').get(req.user.id, ws, todoId);
    if (existing) {
      const changed = existing.title !== snap.title || existing.date_jalali !== snap.date_jalali || existing.time !== snap.time;
      db.prepare(`UPDATE shared_tasks SET title=?, note=?, date_jalali=?, time=?, duration_min=?, owner_done=?, owner_name=?, status='active', updated_at=? WHERE id=?`)
        .run(snap.title, snap.note, snap.date_jalali, snap.time, snap.duration_min, snap.owner_done, ownerName, at, existing.id);
      if (changed && existing.status === 'active') {
        db.prepare("SELECT account_id FROM shared_task_members WHERE task_id=? AND account_id IS NOT NULL AND status IN ('accepted','maybe')").all(existing.id)
          .forEach(m => notify(m.account_id, `تغییر در کار مشترک: ${snap.title}`, `${ownerName || 'سازنده'} زمان یا عنوان کار را عوض کرد.`));
      }
      return res.json({ task: taskView(db.prepare('SELECT * FROM shared_tasks WHERE id=?').get(existing.id)) });
    }
    const id = newId();
    db.prepare(`INSERT INTO shared_tasks (id, owner_account_id, owner_workspace_id, owner_todo_id, owner_name, title, note, date_jalali, time, duration_min, owner_done, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, req.user.id, ws, todoId, ownerName, snap.title, snap.note, snap.date_jalali, snap.time, snap.duration_min, snap.owner_done, at, at);
    res.json({ task: taskView(db.prepare('SELECT * FROM shared_tasks WHERE id=?').get(id)) });
  });

  // سازنده: کارهای مشترکِ این فضای کاری با وضعیت دعوت‌شده‌ها.
  router.get('/mine', requireAuth, (req, res) => {
    const ws = workspaceOf(req, res, req.query?.workspace);
    if (!ws) return;
    const tasks = db.prepare("SELECT * FROM shared_tasks WHERE owner_account_id=? AND owner_workspace_id=? AND status='active' ORDER BY created_at DESC LIMIT 500").all(req.user.id, ws);
    const members = db.prepare("SELECT * FROM shared_task_members WHERE task_id=? AND status<>'removed' ORDER BY invited_at");
    res.json({ tasks: tasks.map(t => ({ ...taskView(t), todo_id: t.owner_todo_id, members: members.all(t.id).map(memberView),
      ...messageStats(t.id, req.user.id, t.owner_seen_at) })),
      delivery: { sms: !!deps.delivery?.smsEnabled, email: !!deps.delivery?.emailEnabled } });
  });

  // همکاران اخیر (مرحله ۵): کسانی که قبلاً دعوت کار مشترکِ همین سازنده را پذیرفته‌اند (یا «شاید» زده‌اند).
  // فقط همین‌ها با account_id دعوت می‌شوند؛ پس نمی‌شود هر حسابی را با شناسه‌اش هدف گرفت.
  function myContacts(userId) {
    const rows = db.prepare(`SELECT m.account_id, m.member_name, m.target_email, m.target_phone, MAX(COALESCE(m.responded_at, m.invited_at)) AS last_at, COUNT(*) AS n
      FROM shared_task_members m JOIN shared_tasks t ON t.id=m.task_id
      WHERE t.owner_account_id=? AND m.account_id IS NOT NULL AND m.account_id<>? AND m.status IN ('accepted','maybe')
      GROUP BY m.account_id ORDER BY last_at DESC LIMIT 30`).all(userId, userId);
    return rows.filter(r => {
      const a = account(r.account_id);
      return a && Number(a.is_active) === 1 && !a.deleted_at;
    }).map(r => ({ account_id: r.account_id, name: cleanText(account(r.account_id)?.name || r.member_name, 80) || 'همکار',
      target: r.target_email || r.target_phone || '', count: r.n }));
  }
  router.get('/contacts', requireAuth, (req, res) => {
    res.json({ contacts: myContacts(req.user.id) });
  });

  router.post('/:id/members', requireAuth, (req, res) => {
    const task = ownTask(req, res);
    if (!task) return;
    if (task.status !== 'active') return res.status(409).json({ error: 'task_cancelled' });
    if (req.body?.account_id != null) {
      const contact = myContacts(req.user.id).find(c => c.account_id === String(req.body.account_id));
      if (!contact) return res.status(404).json({ error: 'contact_not_found', message: 'این همکار در فهرست همکاران اخیر نیست.' });
      const active = db.prepare("SELECT * FROM shared_task_members WHERE task_id=? AND status<>'removed'").all(task.id);
      if (active.some(m => m.account_id === contact.account_id)) return res.status(409).json({ error: 'already_invited', message: 'این همکار قبلاً دعوت شده.' });
      if (active.length >= MAX_MEMBERS) return res.status(400).json({ error: 'too_many_members', message: `حداکثر ${MAX_MEMBERS} نفر.` });
      if (invitesToday(req.user.id) >= INVITES_PER_DAY) return res.status(429).json({ error: 'too_many_invites', message: 'تعداد دعوت‌های امروز زیاد شده؛ فردا دوباره امتحان کنید.' });
      const id = newId();
      db.prepare('INSERT INTO shared_task_members (id, task_id, account_id, member_name, invited_at) VALUES (?,?,?,?,?)')
        .run(id, task.id, contact.account_id, contact.name, nowSql());
      notify(contact.account_id, `دعوت به کار مشترک از ${task.owner_name || 'یک همکار'}`, `${task.title} — برای پذیرفتن، فهرست کارهای تیم‌پالس را باز کنید.`);
      const m = db.prepare('SELECT * FROM shared_task_members WHERE id=?').get(id);
      return res.json({ member: { ...memberView(m), name: contact.name, target: contact.target } });
    }
    const email = req.body?.email != null ? String(req.body.email).trim().toLowerCase() : '';
    if (req.body?.email != null && !EMAIL_RE.test(email)) return res.status(400).json({ error: 'invalid_email', message: 'ایمیل را درست وارد کنید.' });
    const phone = !email && req.body?.phone != null ? normalizeIranMobile(req.body.phone) : '';
    if (!email && !phone) return res.status(400).json({ error: 'invalid_target', message: 'شماره موبایل یا ایمیل را درست وارد کنید.' });
    const me = verifiedIds(req.user.id);
    const myEmail = String(account(req.user.id)?.email || '').trim().toLowerCase();
    if ((email && (email === myEmail || me.emails.includes(email))) || (phone && phone === me.phone)) {
      return res.status(400).json({ error: 'self_invite', message: 'این شماره یا ایمیل خودتان است.' });
    }
    const active = db.prepare("SELECT * FROM shared_task_members WHERE task_id=? AND status<>'removed'").all(task.id);
    if (active.some(m => (email && m.target_email === email) || (phone && m.target_phone === phone))) {
      return res.status(409).json({ error: 'already_invited', message: 'این همکار قبلاً دعوت شده.' });
    }
    if (active.length >= MAX_MEMBERS) return res.status(400).json({ error: 'too_many_members', message: `حداکثر ${MAX_MEMBERS} نفر.` });
    if (invitesToday(req.user.id) >= INVITES_PER_DAY) return res.status(429).json({ error: 'too_many_invites', message: 'تعداد دعوت‌های امروز زیاد شده؛ فردا دوباره امتحان کنید.' });
    const id = newId();
    db.prepare('INSERT INTO shared_task_members (id, task_id, target_email, target_phone, invited_at) VALUES (?,?,?,?,?)')
      .run(id, task.id, email || null, phone || null, nowSql());
    const target = findAccountByTarget(email, phone);
    if (target && target.id !== req.user.id) {
      notify(target.id, `دعوت به کار مشترک از ${task.owner_name || 'یک همکار'}`, `${task.title} — برای پذیرفتن، فهرست کارهای تیم‌پالس را باز کنید.`);
    }
    // ایمیل برای همه (هزینه‌ای ندارد و عضوی که push ندارد هم باخبر می‌شود)؛ پیامک فقط برای غیرعضو.
    if (email || !target) deliverToOutsider(req, task, id, { email, phone });
    // عمداً نمی‌گوییم حسابی با این شماره/ایمیل هست یا نه (پاسخ در هر حالت یکی است).
    res.json({ member: memberView(db.prepare('SELECT * FROM shared_task_members WHERE id=?').get(id)) });
  });

  // غیرعضو: لینک یک‌بارمصرف روی همین ردیف دعوت ساخته و با پیامک یا ایمیل فرستاده می‌شود.
  // فقط اگر پنل پیامک/ایمیل تنظیم شده باشد. سقف: ۲۰ پیامک و ۳۰ ایمیل در روز برای هر سازنده،
  // و برای هر شماره/ایمیل حداکثر ۲ دعوت در روز از همه‌ی سازنده‌ها (جلوی مزاحمت).
  function deliverToOutsider(req, task, memberId, { email, phone }) {
    const delivery = deps.delivery;
    if (!delivery || (phone ? !delivery.smsEnabled : !delivery.emailEnabled)) return;
    const base = typeof deps.publicBaseUrl === 'function' ? deps.publicBaseUrl(req) : '';
    if (!base) return;
    const via = phone ? 'sms' : 'email';
    const since = nowSql(-86400000);
    const ownerSent = db.prepare(`SELECT COUNT(*) AS n FROM shared_task_members m JOIN shared_tasks t ON t.id=m.task_id
      WHERE t.owner_account_id=? AND m.delivered_via=? AND m.delivered_at > ?`).get(req.user.id, via, since).n;
    if (ownerSent >= (phone ? 20 : 30)) return;
    const targetSent = db.prepare(`SELECT COUNT(*) AS n FROM shared_task_members WHERE ${phone ? 'target_phone' : 'target_email'}=?
      AND delivered_via=? AND delivered_at > ?`).get(phone || email, via, since).n;
    if (targetSent >= 2) return;
    const token = crypto.randomBytes(16).toString('base64url');
    db.prepare('UPDATE shared_task_members SET link_token_hash=?, link_expires_at=?, delivered_at=?, delivered_via=? WHERE id=?')
      .run(hashToken(token), nowSql(LINK_TTL_DAYS * 86400000), nowSql(), via, memberId);
    const ownerName = task.owner_name || account(req.user.id)?.name || '';
    const when = [task.date_jalali, task.time].filter(Boolean).join(' · ساعت ');
    const job = phone
      ? delivery.sms(phone, { ownerName, code: token })
      : delivery.email(email, { ownerName, title: task.title, when, url: `${base}/i/${token}` });
    Promise.resolve(job).catch(() => {
      try { db.prepare('UPDATE shared_task_members SET delivered_via=? WHERE id=?').run(via + '_failed', memberId); } catch (_) {}
    });
  }

  // سازنده: ارسال دوباره‌ی پیامک/ایمیل برای دعوتی که هنوز جواب نگرفته (همان سقف‌های روزانه).
  router.post('/:id/members/:memberId/resend', requireAuth, (req, res) => {
    const task = ownTask(req, res);
    if (!task) return;
    if (task.status !== 'active') return res.status(409).json({ error: 'task_cancelled' });
    const m = db.prepare("SELECT * FROM shared_task_members WHERE id=? AND task_id=? AND status='pending' AND account_id IS NULL").get(String(req.params.memberId || ''), task.id);
    if (!m || (!m.target_email && !m.target_phone)) return res.status(404).json({ error: 'not_found' });
    if (m.delivered_at && m.delivered_at > nowSql(-10 * 60000)) return res.status(429).json({ error: 'too_soon', message: 'چند دقیقه‌ی دیگر دوباره امتحان کن.' });
    const target = findAccountByTarget(m.target_email, m.target_phone);
    if (target) notify(target.id, `یادآوری دعوت به کار مشترک از ${task.owner_name || 'یک همکار'}`, `${task.title} — برای پذیرفتن، فهرست کارهای تیم‌پالس را باز کنید.`);
    if (m.target_email || !target) deliverToOutsider(req, task, m.id, { email: m.target_email || '', phone: m.target_phone || '' });
    // مثل دعوت: پاسخ در هر حالت یکی است.
    res.json({ ok: true });
  });

  function invitesToday(userId) {
    return db.prepare(`SELECT COUNT(*) AS n FROM shared_task_members m JOIN shared_tasks t ON t.id=m.task_id
      WHERE t.owner_account_id=? AND m.invited_at > ?`).get(userId, nowSql(-86400000)).n;
  }
  // سازنده: لینک یک‌بارمصرف (۷ روزه) که خودش در واتساپ/تلگرام می‌فرستد؛ برای کسی که هنوز عضو نیست هم کار می‌کند.
  router.post('/:id/link', requireAuth, (req, res) => {
    const task = ownTask(req, res);
    if (!task) return;
    if (task.status !== 'active') return res.status(409).json({ error: 'task_cancelled' });
    const base = typeof deps.publicBaseUrl === 'function' ? deps.publicBaseUrl(req) : '';
    if (!base) return res.status(503).json({ error: 'public_base_url_required', message: 'آدرس عمومی سرور تنظیم نشده است.' });
    const active = db.prepare("SELECT COUNT(*) AS n FROM shared_task_members WHERE task_id=? AND status<>'removed'").get(task.id).n;
    if (active >= MAX_MEMBERS) return res.status(400).json({ error: 'too_many_members', message: `حداکثر ${MAX_MEMBERS} نفر.` });
    if (invitesToday(req.user.id) >= INVITES_PER_DAY) return res.status(429).json({ error: 'too_many_invites', message: 'تعداد دعوت‌های امروز زیاد شده؛ فردا دوباره امتحان کنید.' });
    const token = crypto.randomBytes(24).toString('base64url');
    const id = newId();
    const expires = nowSql(LINK_TTL_DAYS * 86400000);
    db.prepare('INSERT INTO shared_task_members (id, task_id, link_token_hash, link_expires_at, invited_at) VALUES (?,?,?,?,?)')
      .run(id, task.id, hashToken(token), expires, nowSql());
    res.json({ url: `${base}/app.html?shared_task=${token}`, expires_at: expires, ttl_days: LINK_TTL_DAYS,
      member: memberView(db.prepare('SELECT * FROM shared_task_members WHERE id=?').get(id)) });
  });

  function linkMember(token) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(String(token || ''))) return null;
    return db.prepare(`SELECT m.*, t.title, t.note, t.date_jalali, t.time, t.duration_min, t.owner_name, t.owner_account_id, t.status AS task_status
      FROM shared_task_members m JOIN shared_tasks t ON t.id=m.task_id WHERE m.link_token_hash=?`).get(hashToken(token)) || null;
  }
  function linkProblem(m, me) {
    if (!m || m.status === 'removed') return { status: 404, error: 'link_not_found', message: 'این لینک دعوت معتبر نیست.' };
    if (m.owner_account_id === me) return { status: 400, error: 'own_task', message: 'این دعوت برای کار خودتان است.' };
    if (m.task_status !== 'active') return { status: 410, error: 'task_cancelled', message: 'این کار لغو شده است.' };
    if (m.account_id && m.account_id !== me) return { status: 410, error: 'link_used', message: 'این لینک قبلاً استفاده شده است. از سازنده‌ی کار لینک تازه بخواهید.' };
    if (!m.account_id && m.link_expires_at && m.link_expires_at < nowSql()) return { status: 410, error: 'link_expired', message: 'مهلت این لینک تمام شده است. از سازنده‌ی کار لینک تازه بخواهید.' };
    return null;
  }
  router.get('/link/:token', requireAuth, (req, res) => {
    const m = linkMember(req.params.token);
    const bad = linkProblem(m, req.user.id);
    if (bad) return res.status(bad.status).json(bad);
    // اگر همین حساب قبلاً از راه دیگری عضو همین کار شده، همان را نشان بده.
    res.json({ title: m.title, note: m.note, date_jalali: m.date_jalali, time: m.time, duration_min: m.duration_min,
      owner_name: m.owner_name, status: m.account_id ? m.status : 'pending' });
  });
  router.post('/link/:token/respond', requireAuth, (req, res) => {
    const m = linkMember(req.params.token);
    const bad = linkProblem(m, req.user.id);
    if (bad) return res.status(bad.status).json(bad);
    const status = String(req.body?.status || '');
    if (!MEMBER_STATUSES.has(status)) return res.status(400).json({ error: 'invalid_status' });
    const dup = db.prepare("SELECT id FROM shared_task_members WHERE task_id=? AND account_id=? AND id<>? AND status<>'removed'").get(m.task_id, req.user.id, m.id);
    if (dup) {
      // همکار قبلاً با شماره/ایمیل دعوت شده بود: همان ردیف را به‌روز کن و لینک را باطل.
      db.prepare("UPDATE shared_task_members SET status='removed', responded_at=? WHERE id=?").run(nowSql(), m.id);
    }
    const targetId = dup ? dup.id : m.id;
    const me = account(req.user.id);
    db.prepare('UPDATE shared_task_members SET account_id=?, member_name=?, status=?, responded_at=? WHERE id=?')
      .run(req.user.id, cleanText(me?.name || me?.email, 80), status, nowSql(), targetId);
    const word = status === 'accepted' ? 'پذیرفت' : status === 'declined' ? 'رد کرد' : '«شاید» زد';
    notify(m.owner_account_id, `${cleanText(me?.name || 'همکار', 80)} دعوت را ${word}`, m.title);
    const item = myMemberRows(req.user.id).find(x => x.id === targetId);
    res.json({ item: item ? incomingView(item) : { id: targetId, status, date_jalali: m.date_jalali } });
  });

  router.delete('/:id/members/:memberId', requireAuth, (req, res) => {
    const task = ownTask(req, res);
    if (!task) return;
    const m = db.prepare('SELECT * FROM shared_task_members WHERE id=? AND task_id=?').get(String(req.params.memberId || ''), task.id);
    if (!m) return res.status(404).json({ error: 'not_found' });
    db.prepare("UPDATE shared_task_members SET status='removed', responded_at=? WHERE id=?").run(nowSql(), m.id);
    res.json({ ok: true });
  });

  router.post('/:id/cancel', requireAuth, (req, res) => {
    const task = ownTask(req, res);
    if (!task) return;
    db.prepare("UPDATE shared_tasks SET status='cancelled', updated_at=? WHERE id=?").run(nowSql(), task.id);
    db.prepare("SELECT account_id FROM shared_task_members WHERE task_id=? AND account_id IS NOT NULL AND status IN ('accepted','maybe')").all(task.id)
      .forEach(m => notify(m.account_id, `کار مشترک لغو شد: ${task.title}`, `${task.owner_name || 'سازنده'} این کار را لغو کرد.`));
    res.json({ ok: true });
  });

  // دعوت‌شده: دعوت‌ها و کارهای پذیرفته‌شده.
  function myMemberRows(userId) {
    const ids = verifiedIds(userId);
    const clauses = ['m.account_id=?'];
    const params = [userId];
    if (ids.emails.length) {
      clauses.push(`(m.account_id IS NULL AND m.target_email IN (${ids.emails.map(() => '?').join(',')}))`);
      params.push(...ids.emails);
    }
    if (ids.phone) { clauses.push('(m.account_id IS NULL AND m.target_phone=?)'); params.push(ids.phone); }
    return db.prepare(`SELECT m.*, t.title, t.note, t.date_jalali, t.time, t.duration_min, t.owner_done, t.status AS task_status,
        t.owner_name, t.owner_account_id, t.updated_at AS task_updated_at
      FROM shared_task_members m JOIN shared_tasks t ON t.id=m.task_id
      WHERE (${clauses.join(' OR ')}) AND m.status<>'removed' AND t.owner_account_id<>?
      ORDER BY t.date_jalali, t.time LIMIT 500`).all(...params, userId);
  }
  function incomingView(r) {
    const accepted = db.prepare("SELECT COUNT(*) AS n FROM shared_task_members WHERE task_id=? AND status='accepted'").get(r.task_id).n;
    return {
      id: r.id, task_id: r.task_id, status: r.status, done: !!r.done_at,
      title: r.title, note: r.note, date_jalali: r.date_jalali, time: r.time, duration_min: r.duration_min,
      owner_name: r.owner_name, owner_done: !!r.owner_done, cancelled: r.task_status !== 'active',
      accepted_count: accepted, updated_at: r.task_updated_at, remind_mins: parseRemindMins(r.remind_mins),
      ...((r.status === 'accepted' || r.status === 'maybe') ? messageStats(r.task_id, r.account_id, r.seen_version) : { message_count: 0, unread_count: 0 }),
    };
  }
  router.get('/incoming', requireAuth, (req, res) => {
    const rows = myMemberRows(req.user.id)
      // دعوت ردشده یا کار لغوشده‌ای که هنوز پذیرفته نشده بود دیگر نشان داده نمی‌شود.
      .filter(r => !(r.status === 'declined') && !(r.task_status !== 'active' && r.status === 'pending'));
    res.json({ items: rows.map(incomingView) });
  });
  function myMember(req, res) {
    const r = myMemberRows(req.user.id).find(x => x.id === String(req.params.memberId || ''));
    if (!r) { res.status(404).json({ error: 'not_found' }); return null; }
    return r;
  }
  router.post('/incoming/:memberId/respond', requireAuth, (req, res) => {
    const r = myMember(req, res);
    if (!r) return;
    const status = String(req.body?.status || '');
    if (!MEMBER_STATUSES.has(status)) return res.status(400).json({ error: 'invalid_status' });
    if (r.task_status !== 'active') return res.status(409).json({ error: 'task_cancelled', message: 'این کار لغو شده است.' });
    const me = account(req.user.id);
    db.prepare('UPDATE shared_task_members SET account_id=?, member_name=?, status=?, responded_at=? WHERE id=?')
      .run(req.user.id, cleanText(me?.name || me?.email, 80), status, nowSql(), r.id);
    const word = status === 'accepted' ? 'پذیرفت' : status === 'declined' ? 'رد کرد' : '«شاید» زد';
    notify(r.owner_account_id, `${cleanText(me?.name || 'همکار', 80)} دعوت را ${word}`, r.title);
    res.json({ item: incomingView({ ...myMemberRows(req.user.id).find(x => x.id === r.id) }) });
  });
  router.post('/incoming/:memberId/done', requireAuth, (req, res) => {
    const r = myMember(req, res);
    if (!r) return;
    if (r.status !== 'accepted' && r.status !== 'maybe') return res.status(409).json({ error: 'not_accepted' });
    const done = req.body?.done !== false;
    db.prepare('UPDATE shared_task_members SET done_at=?, status=? WHERE id=?').run(done ? nowSql() : null, 'accepted', r.id);
    if (done) notify(r.owner_account_id, `✓ ${cleanText(account(req.user.id)?.name || 'همکار', 80)} انجام داد`, r.title);
    res.json({ ok: true, done });
  });

  router.post('/incoming/:memberId/reminders', requireAuth, (req, res) => {
    const r = myMember(req, res);
    if (!r) return;
    if (r.status !== 'accepted' && r.status !== 'maybe') return res.status(409).json({ error: 'not_accepted' });
    const raw = Array.isArray(req.body?.mins) ? req.body.mins.map(Number) : null;
    if (!raw || raw.some(n => !REMIND_CHOICES.has(n)) || raw.length > MAX_REMINDERS) return res.status(400).json({ error: 'invalid_reminders' });
    const mins = [...new Set(raw)].sort((a, b) => b - a);
    db.prepare('UPDATE shared_task_members SET remind_mins=? WHERE id=?').run(JSON.stringify(mins), r.id);
    res.json({ ok: true, remind_mins: mins });
  });

  // ── پیام کوتاه روی کار مشترک (مرحله ۶) ──
  // فقط سازنده و همکارانی که پذیرفته‌اند (یا «شاید» زده‌اند) می‌خوانند و می‌نویسند.
  function threadAccess(req, res) {
    const task = db.prepare('SELECT * FROM shared_tasks WHERE id=?').get(String(req.params.taskId || ''));
    if (!task) { res.status(404).json({ error: 'not_found' }); return null; }
    if (task.owner_account_id === req.user.id) return { task, member: null };
    const member = db.prepare("SELECT * FROM shared_task_members WHERE task_id=? AND account_id=? AND status IN ('accepted','maybe')").get(task.id, req.user.id);
    if (!member) { res.status(404).json({ error: 'not_found' }); return null; }
    return { task, member };
  }
  function participants(task) {
    const ids = new Set([task.owner_account_id]);
    db.prepare("SELECT account_id FROM shared_task_members WHERE task_id=? AND account_id IS NOT NULL AND status IN ('accepted','maybe')").all(task.id)
      .forEach(r => ids.add(r.account_id));
    return [...ids];
  }
  function markSeen(ctx, at) {
    if (ctx.member) db.prepare('UPDATE shared_task_members SET seen_version=? WHERE id=?').run(at, ctx.member.id);
    else db.prepare('UPDATE shared_tasks SET owner_seen_at=? WHERE id=?').run(at, ctx.task.id);
  }
  router.get('/tasks/:taskId/messages', requireAuth, (req, res) => {
    const ctx = threadAccess(req, res);
    if (!ctx) return;
    const rows = db.prepare(`SELECT id, account_id, author_name, body, created_at FROM shared_task_messages
      WHERE task_id=? AND deleted_at IS NULL ORDER BY created_at, rowid LIMIT 300`).all(ctx.task.id);
    markSeen(ctx, nowSql());
    res.json({
      title: ctx.task.title, cancelled: ctx.task.status !== 'active',
      messages: rows.map(m => ({ id: m.id, mine: m.account_id === req.user.id, author: m.author_name,
        is_owner: m.account_id === ctx.task.owner_account_id, body: m.body, created_at: m.created_at })),
    });
  });
  router.post('/tasks/:taskId/messages', requireAuth, (req, res) => {
    const ctx = threadAccess(req, res);
    if (!ctx) return;
    if (ctx.task.status !== 'active') return res.status(409).json({ error: 'task_cancelled', message: 'این کار لغو شده است.' });
    const body = cleanNote(req.body?.body, MESSAGE_MAX).replace(/\n{3,}/g, '\n\n');
    if (!body) return res.status(400).json({ error: 'empty_message' });
    const today = db.prepare('SELECT COUNT(*) AS n FROM shared_task_messages WHERE account_id=? AND created_at > ?').get(req.user.id, nowSql(-86400000)).n;
    if (today >= MESSAGES_PER_DAY) return res.status(429).json({ error: 'too_many_messages', message: 'تعداد پیام‌های امروز زیاد شده.' });
    const me = account(req.user.id);
    const author = ctx.member ? cleanText(me?.name || me?.email, 80) : (ctx.task.owner_name || cleanText(me?.name, 80));
    const id = newId();
    const at = nowSql();
    // ترتیب ثابت حتی برای دو پیام در یک ثانیه: rowid در ORDER BY.
    db.prepare('INSERT INTO shared_task_messages (id, task_id, account_id, author_name, body, created_at) VALUES (?,?,?,?,?,?)')
      .run(id, ctx.task.id, req.user.id, author, body, at);
    markSeen(ctx, at);
    participants(ctx.task).filter(a => a !== req.user.id)
      .forEach(a => notify(a, `💬 ${author || 'همکار'} · ${ctx.task.title}`, body.slice(0, 120)));
    res.json({ message: { id, mine: true, author, is_owner: !ctx.member, body, created_at: at } });
  });
  router.delete('/tasks/:taskId/messages/:messageId', requireAuth, (req, res) => {
    const ctx = threadAccess(req, res);
    if (!ctx) return;
    const m = db.prepare('SELECT * FROM shared_task_messages WHERE id=? AND task_id=? AND deleted_at IS NULL').get(String(req.params.messageId || ''), ctx.task.id);
    if (!m || m.account_id !== req.user.id) return res.status(404).json({ error: 'not_found' });
    db.prepare('UPDATE shared_task_messages SET deleted_at=? WHERE id=?').run(nowSql(), m.id);
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createSharedTasksRouter, ensureSharedTasksSchema, deleteSharedTasksForAccount, normalizeJalaliDate, processSharedReminders, taskStartMs, REMIND_CHOICES };
