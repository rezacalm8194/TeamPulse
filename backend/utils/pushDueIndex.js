// Lightweight due-index for the push reminder cron.
const { ensureAccountTrashSchema } = require('./accountTrash');
// The cron must not load every active account's JSON every minute.

const { isPaymentReminder, reminderPausedByArchive } = require('./reminderKind');
const { todoCustomerName } = require('./todoPushRecipients');
const { reminderBalances } = require('../../app-allocations');

const IRAN_OFFSET_MS = (3 * 60 + 30) * 60 * 1000;
const PUSH_CATCH_UP_MS = 6 * 60 * 60 * 1000;
const DEFAULT_MAX_UNINDEXED = 40;
// Accounts whose index has expired (daily horizon passed) and are rebuilt per
// cron tick. Habits/recurring todos keep a two-day lookahead, so a slow
// midnight backlog never makes a reminder late.
const DEFAULT_MAX_EXPIRED = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
// Failed deliveries back off instead of being retried every minute.
const RETRY_BASE_MS = 60 * 1000;
const RETRY_MAX_MS = 30 * 60 * 1000;
// A reminder whose time already passed when it first enters the index (task
// created/edited late) is only sent if it is at most this late. Items that
// were already indexed keep the full catch-up window (server downtime).
const FRESH_CATCH_UP_MS = 10 * 60 * 1000;
// «ساعت حرکت» نوبت: چند دقیقه زودتر خبر بده، و تا چند دقیقه بعد از ساعت حرکت هنوز به درد می‌خورد.
const LEAVE_LEAD_MS = 15 * 60 * 1000;
const LEAVE_LATE_MS = 10 * 60 * 1000;
const WORKSPACE_SEPARATOR = '::workspace::';

// Index rows are keyed by the document storage key: the owner id for the
// default workspace, `${owner}::workspace::${id}` for the others.
function parseStorageKey(storageKey) {
  const key = String(storageKey || '');
  const at = key.indexOf(WORKSPACE_SEPARATOR);
  if (at < 0) return { ownerId: key, workspaceId: 'default' };
  return { ownerId: key.slice(0, at), workspaceId: key.slice(at + WORKSPACE_SEPARATOR.length) || 'default' };
}

function storageKeyFor(ownerId, workspaceId) {
  const ws = String(workspaceId || 'default');
  return ws === 'default' ? String(ownerId) : `${ownerId}${WORKSPACE_SEPARATOR}${ws}`;
}

const SEP_LEN = WORKSPACE_SEPARATOR.length;
const ownerSql = col => `(CASE WHEN instr(${col}, '${WORKSPACE_SEPARATOR}') > 0 THEN substr(${col}, 1, instr(${col}, '${WORKSPACE_SEPARATOR}') - 1) ELSE ${col} END)`;
const workspaceSql = col => `(CASE WHEN instr(${col}, '${WORKSPACE_SEPARATOR}') > 0 THEN substr(${col}, instr(${col}, '${WORKSPACE_SEPARATOR}') + ${SEP_LEN}) ELSE 'default' END)`;

function jalaliToGregorian(jy, jm, jd) {
  const div = (a, b) => Math.floor(a / b);
  const mod = (a, b) => a - div(a, b) * b;
  let gy = (jy <= 979) ? 621 : 1600;
  jy -= (jy <= 979) ? 0 : 979;
  let days = (365 * jy) + (div(jy, 33) * 8) + div(mod(jy, 33) + 3, 4) + 78 + jd
    + ((jm < 7) ? (jm - 1) * 31 : ((jm - 7) * 30 + 186));
  gy += 400 * div(days, 146097);
  days = mod(days, 146097);
  if (days > 36524) { gy += 100 * div(--days, 36524); days = mod(days, 36524); if (days >= 365) days++; }
  gy += 4 * div(days, 1461);
  days = mod(days, 1461);
  if (days > 365) { gy += div(days - 1, 365); days = mod(days - 1, 365); }
  let gd = days + 1;
  const sal_a = [0,31,((gy%4===0&&gy%100!==0)||gy%400===0)?29:28,31,30,31,30,31,31,30,31,30,31];
  let gm = 0;
  for (gm = 1; gm <= 12 && gd > sal_a[gm]; gm++) gd -= sal_a[gm];
  return [gy, gm, gd];
}

function gregorianToJalali(gy, gm, gd) {
  const div = (a, b) => Math.floor(a / b);
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = (gm > 2) ? (gy + 1) : gy;
  let days = 355666 + (365 * gy) + div(gy2 + 3, 4) - div(gy2 + 99, 100) + div(gy2 + 399, 400) + gd + gdm[gm - 1];
  let jy = -1595 + (33 * div(days, 12053));
  days %= 12053;
  jy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    jy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  const jm = (days < 186) ? 1 + div(days, 31) : 7 + div(days - 186, 30);
  const jd = 1 + ((days < 186) ? (days % 31) : ((days - 186) % 30));
  return [jy, jm, jd];
}

function jalaliDaysInMonth(jy, jm) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  const [gy, gm, gd] = jalaliToGregorian(jy, 12, 30);
  const back = gregorianToJalali(gy, gm, gd);
  return back[0] === jy && back[1] === 12 && back[2] === 30 ? 30 : 29;
}

function formatJalaliFa(jy, jm, jd) {
  const fa = value => String(value).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  return `${fa(jy)}/${fa(String(jm).padStart(2, '0'))}/${fa(String(jd).padStart(2, '0'))}`;
}

function parseJalali(str) {
  if (!str) return null;
  const p = '۰۱۲۳۴۵۶۷۸۹';
  const s = str.split('').map(c => { const i = p.indexOf(c); return i >= 0 ? String(i) : c; }).join('');
  const parts = s.split('/').map(Number);
  return (parts.length === 3 && !parts.some(isNaN)) ? parts : null;
}

function jalaliToUTC(dateJalali, timeStr) {
  const parts = parseJalali(dateJalali);
  if (!parts) return null;
  const [jy, jm, jd] = parts;
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
  const [h, m] = (timeStr || '00:00').split(':').map(Number);
  return new Date(Date.UTC(gy, gm - 1, gd, h, m, 0) - IRAN_OFFSET_MS);
}

// ساعت‌ها در منطقه زمانی حساب (meta.timezone، مثلاً دبی) حساب می‌شوند، نه همیشه تهران.
// خالی، نامعتبر یا UTC (مرورگرهایی که منطقه واقعی را پنهان می‌کنند) = تهران.
const zoneFormats = new Map();
function zoneFormat(timeZone) {
  if (!timeZone || /^(?:Asia\/Tehran|Iran|UTC|GMT|Etc\/.*)$/i.test(timeZone)) return null;
  if (!zoneFormats.has(timeZone)) {
    let format = null;
    try {
      format = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
    } catch (_) { /* منطقه نامعتبر */ }
    if (zoneFormats.size > 500) zoneFormats.clear();
    zoneFormats.set(timeZone, format);
  }
  return zoneFormats.get(timeZone);
}

// همان لحظه روی ساعت دیواری آن منطقه (به شکل میلی‌ثانیه UTC)
function wallClockMs(ms, timeZone) {
  const format = zoneFormat(timeZone);
  if (!format || !Number.isFinite(ms)) return ms + IRAN_OFFSET_MS;
  const p = Object.fromEntries(format.formatToParts(new Date(ms)).map(x => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
}

function zonedWallTimeToUTC(gy, gm, gd, timeStr, timeZone) {
  const [h, m] = String(timeStr || '').split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  const wall = Date.UTC(gy, gm - 1, gd, h, m, 0);
  if (!zoneFormat(timeZone)) return new Date(wall - IRAN_OFFSET_MS);
  let ms = wall;
  for (let i = 0; i < 2; i++) ms += wall - wallClockMs(ms, timeZone);
  return new Date(ms);
}

function jalaliToZonedUTC(dateJalali, timeStr, timeZone) {
  if (!zoneFormat(timeZone)) return jalaliToUTC(dateJalali, timeStr);
  const parts = parseJalali(dateJalali);
  return parts ? zonedWallTimeToUTC(...jalaliToGregorian(...parts), timeStr || '00:00', timeZone) : null;
}

function zonedTodayParts(now = new Date(), timeZone) {
  const wall = new Date(wallClockMs(now.getTime(), timeZone));
  const [gy, gm, gd] = [wall.getUTCFullYear(), wall.getUTCMonth() + 1, wall.getUTCDate()];
  return { gy, gm, gd, key: `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}` };
}

function iranTodayParts(now = new Date()) {
  const iranNow = new Date(now.getTime() + IRAN_OFFSET_MS);
  const gy = iranNow.getUTCFullYear();
  const gm = iranNow.getUTCMonth() + 1;
  const gd = iranNow.getUTCDate();
  return {
    gy, gm, gd,
    key: `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`,
  };
}

function iranWallTimeToUTC(gy, gm, gd, timeStr) {
  const [h, m] = (timeStr || '').split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return new Date(Date.UTC(gy, gm - 1, gd, h, m, 0) - IRAN_OFFSET_MS);
}

function iranNineAmUtc(gy, gm, gd) {
  return new Date(Date.UTC(gy, gm - 1, gd, 9, 0, 0) - IRAN_OFFSET_MS);
}

function jalaliDayKey(value) {
  const parts = parseJalali(value);
  if (!parts) return null;
  const [gy, gm, gd] = jalaliToGregorian(parts[0], parts[1], parts[2]);
  return gy * 10000 + gm * 100 + gd;
}

function gregorianDayKeyToParts(dayKey) {
  const gy = Math.floor(dayKey / 10000);
  const gm = Math.floor((dayKey % 10000) / 100);
  const gd = dayKey % 100;
  return { gy, gm, gd };
}

function ensurePushDueIndexSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS push_due_index (
      account_id TEXT PRIMARY KEY,
      data_etag TEXT,
      next_timed_ms INTEGER,
      next_daily_ms INTEGER,
      indexed_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_push_due_index_timed
      ON push_due_index(next_timed_ms);
    CREATE INDEX IF NOT EXISTS idx_push_due_index_daily
      ON push_due_index(next_daily_ms);
    CREATE TABLE IF NOT EXISTS push_due_items (
      delivery_key TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      due_ms INTEGER NOT NULL,
      payload TEXT NOT NULL DEFAULT '{}'
    );
    CREATE INDEX IF NOT EXISTS idx_push_due_items_due
      ON push_due_items(due_ms, account_id);
    CREATE INDEX IF NOT EXISTS idx_push_due_items_account
      ON push_due_items(account_id, due_ms);
  `);
  try {
    db.exec('CREATE INDEX IF NOT EXISTS idx_push_subscriptions_account ON push_subscriptions(account_id)');
  } catch (_) { /* table is created by the reminders route */ }
  if (!migratedDbs.has(db)) {
    addColumnIfMissing(db, 'push_due_index', 'valid_until_ms', 'valid_until_ms INTEGER');
    addColumnIfMissing(db, 'push_due_items', 'attempts', 'attempts INTEGER NOT NULL DEFAULT 0');
    addColumnIfMissing(db, 'push_due_items', 'next_attempt_ms', 'next_attempt_ms INTEGER');
    addColumnIfMissing(db, 'push_subscriptions', 'workspace_id', "workspace_id TEXT DEFAULT 'default'");
    migratedDbs.add(db);
  }
}

const migratedDbs = new WeakSet();

function addColumnIfMissing(db, table, name, ddl) {
  try {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(col => col.name);
    if (cols.length && !cols.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  } catch (_) { /* best effort: older test schemas */ }
}

function loadDeliveredKeys(db, accountId) {
  try {
    return new Set(
      db.prepare('SELECT delivery_key FROM push_deliveries WHERE account_id=?')
        .all(accountId)
        .map(row => row.delivery_key)
    );
  } catch {
    return new Set();
  }
}

function loadIndexedKeys(db, accountId) {
  try {
    return new Set(
      db.prepare('SELECT delivery_key FROM push_due_items WHERE account_id=?')
        .all(accountId)
        .map(row => row.delivery_key)
    );
  } catch {
    return new Set();
  }
}

function upsertPushDueIndex(db, accountId, dataEtag, schedule) {
  ensurePushDueIndexSchema(db);
  db.prepare(`
    INSERT INTO push_due_index (account_id, data_etag, next_timed_ms, next_daily_ms, valid_until_ms, indexed_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(account_id) DO UPDATE SET
      data_etag=excluded.data_etag,
      next_timed_ms=excluded.next_timed_ms,
      next_daily_ms=excluded.next_daily_ms,
      valid_until_ms=excluded.valid_until_ms,
      indexed_at=datetime('now')
  `).run(
    accountId,
    dataEtag || '',
    schedule?.nextTimedMs ?? null,
    schedule?.nextDailyMs ?? null,
    schedule?.validUntilMs ?? null
  );
}

function todoScheduledDate(todo) {
  return todo?.scheduled_date || todo?.scheduledDate || todo?.date_jalali || '';
}

function todoBelongsToAccount(todo, accountId) {
  const taskOwnerId = String(todo?.owner_id || todo?.ownerId || '').trim();
  if (!taskOwnerId) return true;
  if (taskOwnerId === 'local-owner') return true;
  return taskOwnerId === String(accountId);
}

function isCatchableOrFuture(ms, nowMs, catchUpMs) {
  if (ms == null || Number.isNaN(ms)) return false;
  return (nowMs - ms) <= catchUpMs;
}

function takeMin(current, next) {
  if (next == null || Number.isNaN(next)) return current;
  if (current == null || next < current) return next;
  return current;
}

function tomorrowStartMs(today, timeZone) {
  const d = new Date(Date.UTC(today.gy, today.gm - 1, today.gd + 1));
  return zonedWallTimeToUTC(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), '00:00', timeZone).getTime();
}

function dailyFireMs(dueJalali, today) {
  const dueDayKey = jalaliDayKey(dueJalali);
  if (!dueDayKey) return null;
  const todayDayKey = today.gy * 10000 + today.gm * 100 + today.gd;
  if (dueDayKey > todayDayKey) {
    const { gy, gm, gd } = gregorianDayKeyToParts(dueDayKey);
    return iranNineAmUtc(gy, gm, gd).getTime();
  }
  return iranNineAmUtc(today.gy, today.gm, today.gd).getTime();
}

const WEEKDAY_NAMES = { sat: 6, sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5 };

function utcDayFromKey(dayKey) {
  const { gy, gm, gd } = gregorianDayKeyToParts(dayKey);
  return new Date(Date.UTC(gy, gm - 1, gd));
}

// Same rules the client uses to advance a recurring task (app.js
// _advanceTodoDate / _calcNextRepeatDate), evaluated for one calendar day.
function todoRepeatMatchesDay(todo, anchorDayKey, dayKey) {
  const repeat = String(todo?.repeat || 'none');
  if (dayKey === anchorDayKey) return true;
  if (dayKey < anchorDayKey) return false;
  const day = utcDayFromKey(dayKey);
  const anchor = utcDayFromKey(anchorDayKey);
  if (repeat === 'daily') return true;
  if (repeat === 'every2days') return Math.round((day - anchor) / DAY_MS) % 2 === 0;
  if (repeat === 'weekly') return day.getUTCDay() === anchor.getUTCDay();
  if (repeat === 'custom_weekdays') {
    const wanted = String(todo?.weekdays || '').split(',').map(v => v.trim()).filter(Boolean);
    if (!wanted.length) return false;
    return wanted.some(name => WEEKDAY_NAMES[name] === day.getUTCDay());
  }
  if (repeat === 'monthly') {
    const [ay, am, ad] = gregorianToJalali(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, anchor.getUTCDate());
    void ay; void am;
    const [jy, jm, jd] = gregorianToJalali(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
    return jd === Math.min(ad, jalaliDaysInMonth(jy, jm));
  }
  return false;
}

// Dates (jalali strings) a todo should be reminded on. A recurring task whose
// stored date is in the past (not ticked yet) still gets its next occurrences;
// before this, the server only looked at the stored date and went silent.
function todoReminderDates(todo, today) {
  const scheduledDate = todoScheduledDate(todo);
  const repeat = String(todo?.repeat || 'none');
  const anchorDayKey = jalaliDayKey(scheduledDate);
  if (!anchorDayKey || repeat === 'none') return [scheduledDate];
  const todayDayKey = today.gy * 10000 + today.gm * 100 + today.gd;
  const dates = [scheduledDate];
  if (anchorDayKey > todayDayKey + 2) return dates;
  // today .. today+2 covers remind_min up to one day before.
  for (let i = 0; i <= 2; i++) {
    const d = new Date(Date.UTC(today.gy, today.gm - 1, today.gd + i));
    const dayKey = d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    if (dayKey <= anchorDayKey) continue;
    if (!todoRepeatMatchesDay(todo, anchorDayKey, dayKey)) continue;
    const [jy, jm, jd] = gregorianToJalali(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    dates.push(formatJalaliFa(jy, jm, jd));
  }
  return dates;
}

function compactTodo(todo, students) {
  return {
    customer_name: todoCustomerName(todo, students),
    id: todo?.id,
    title: todo?.title,
    time: todo?.time,
    note: todo?.note,
    remind_min: todo?.remind_min,
    scheduled_date: todoScheduledDate(todo),
    category: todo?.category || '',
    owner_id: todo?.owner_id || todo?.ownerId || null,
    created_by: todo?.created_by || todo?.createdBy || null,
    created_by_email: todo?.created_by_email || todo?.createdByEmail || null,
    assignee_id: todo?.assignee_id ?? todo?.assigneeId ?? null,
    staff_id: todo?.staff_id ?? todo?.staffId ?? null,
    assignee_email: todo?.assignee_email || todo?.assigneeEmail || null,
  };
}

// Required fields of a todo's form (فرم کار) that are still empty. The todo
// carries its own copy of the form's fields, so no template is needed here.
function todoFormMissing(todo) {
  const fields = todo && todo.form && Array.isArray(todo.form.fields) ? todo.form.fields : [];
  const values = (todo && todo.form_values) || {};
  return fields
    .filter(f => f && f.required && !String(values[f.id] == null ? '' : values[f.id]).trim())
    .map(f => String(f.label || '').trim())
    .filter(Boolean);
}

// The evening before a todo's day, 20:00 in the account's time zone.
function todoFormWarningMs(dateJalali, timeZone) {
  const dayKey = jalaliDayKey(dateJalali);
  if (!dayKey) return null;
  const { gy, gm, gd } = gregorianDayKeyToParts(dayKey);
  const prev = new Date(Date.UTC(gy, gm - 1, gd - 1));
  const utc = zonedWallTimeToUTC(prev.getUTCFullYear(), prev.getUTCMonth() + 1, prev.getUTCDate(), '20:00', timeZone);
  return utc ? utc.getTime() : null;
}

// Fallback when the evening-before moment already passed (todo created late):
// same day, 3 hours before the todo's time, or 08:00 account time when it has no time.
function todoFormSameDayMs(dateJalali, timeStr, timeZone) {
  const hasTime = /^\d{1,2}:\d{2}/.test(String(timeStr || ''));
  const base = jalaliToZonedUTC(dateJalali, hasTime ? timeStr : '08:00', timeZone);
  if (!base) return null;
  return hasTime ? base.getTime() - 3 * 60 * 60 * 1000 : base.getTime();
}

function personNameFrom(rows, id) {
  const row = (rows || []).find(item => String(item?.id) === String(id));
  if (!row) return '';
  return `${row.name || ''} ${row.lname || ''}`.trim();
}

function pushItem(items, deliveryKey, kind, dueMs, payload) {
  if (dueMs == null || Number.isNaN(dueMs)) return;
  items.push({ deliveryKey, kind, dueMs, payload: payload || {} });
}

function computePushDueIndex(accountId, userData, now, deliveredKeys, options = {}) {
  const fullCatchUpMs = options.catchUpMs ?? PUSH_CATCH_UP_MS;
  const freshCatchUpMs = Math.min(fullCatchUpMs, options.freshCatchUpMs ?? FRESH_CATCH_UP_MS);
  // Without knownKeys (tests, first run) every item gets the full window.
  const knownKeys = options.knownKeys || null;
  const ownerId = options.ownerId || parseStorageKey(accountId).ownerId;
  const catchUpFor = key => (!knownKeys || knownKeys.has(key) ? fullCatchUpMs : freshCatchUpMs);
  const nowMs = now.getTime();
  // کار و عادت با ساعت حساب؛ یادآوری‌های روزانه ساعت ۹ (پرداخت، حقوق، رویداد) مثل قبل با ساعت تهران.
  const timeZone = String(userData?.meta?.timezone || '');
  const today = zonedTodayParts(now, timeZone);
  const iranToday = iranTodayParts(now);
  const delivered = deliveredKeys || new Set();
  const items = [];
  let nextTimedMs = null;
  let nextDailyMs = null;

  for (const t of (userData?.todos || [])) {
    const scheduledDate = todoScheduledDate(t);
    if (t.done || t.archived || !t.time || !scheduledDate || !(Number(t.remind_min) > 0)) continue;
    if (!todoBelongsToAccount(t, ownerId)) continue;
    for (const occurrenceDate of todoReminderDates(t, today)) {
      const taskUTC = jalaliToZonedUTC(occurrenceDate, t.time, timeZone);
      if (!taskUTC) continue;
      const notifMs = taskUTC.getTime() - t.remind_min * 60000;
      const key = `todo:${accountId}:${t.id}:${occurrenceDate}:${t.time}:${t.remind_min}`;
      if (delivered.has(key)) continue;
      if (!isCatchableOrFuture(notifMs, nowMs, catchUpFor(key))) continue;
      nextTimedMs = takeMin(nextTimedMs, notifMs);
      pushItem(items, key, 'todo', notifMs, {
        title: t.title,
        time: t.time,
        note: t.note || '',
        todo: { ...compactTodo(t, userData?.students), scheduled_date: occurrenceDate },
      });
    }
  }

  // نوبتی که زمان راه دارد (t.travel): ۱۵ دقیقه پیش از ساعت حرکت یک اعلان.
  // ساعت حرکت در کلید است؛ اگر زمان راه یا نوبت عوض شود، اعلان درست دوباره می‌آید.
  for (const t of (userData?.todos || [])) {
    const min = Number(t?.travel?.min);
    if (!t || t.done || t.archived || t._snapshot || !(min > 0) || !/^\d{1,2}:\d{2}/.test(String(t.time || ''))) continue;
    if (!todoBelongsToAccount(t, ownerId)) continue;
    for (const occurrenceDate of todoReminderDates(t, today)) {
      const start = jalaliToZonedUTC(occurrenceDate, t.time, timeZone);
      if (!start) continue;
      const leaveMs = start.getTime() - min * 60000;
      const fireMs = leaveMs - LEAVE_LEAD_MS;
      const [h, m] = String(t.time).split(':').map(Number);
      const at = ((h * 60 + m - min) % 1440 + 1440) % 1440;
      const leave = `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
      const key = `todo-leave:${accountId}:${t.id}:${occurrenceDate}:${leave}`;
      if (delivered.has(key)) continue;
      if (!isCatchableOrFuture(fireMs, nowMs, Math.min(catchUpFor(key), LEAVE_LEAD_MS + LEAVE_LATE_MS))) continue;
      const to = t.travel.to_ll;
      nextTimedMs = takeMin(nextTimedMs, fireMs);
      pushItem(items, key, 'todo-leave', fireMs, {
        title: t.title,
        time: t.time,
        leave,
        min,
        from: String(t.travel.from_label || '').slice(0, 60),
        to: Array.isArray(to) && to.length === 2 && to.every(Number.isFinite) ? to : null,
        expiresMs: leaveMs + LEAVE_LATE_MS,
        todo: { ...compactTodo(t, userData?.students), scheduled_date: occurrenceDate },
      });
    }
  }

  // Todos whose form still misses required info: one push the evening before.
  for (const t of (userData?.todos || [])) {
    if (!t || t.done || t.archived || t._snapshot) continue;
    if (!todoBelongsToAccount(t, ownerId)) continue;
    const missing = todoFormMissing(t);
    if (!missing.length) continue;
    const scheduledDate = todoScheduledDate(t);
    let fireMs = todoFormWarningMs(scheduledDate, timeZone);
    if (fireMs == null) continue;
    const key = `todo-form:${accountId}:${t.id}:${scheduledDate}`;
    if (delivered.has(key)) continue;
    let sameDay = false;
    if (!isCatchableOrFuture(fireMs, nowMs, catchUpFor(key))) {
      // شب قبل گذشته (مثلاً کار دیر ساخته شده): همان روز، ۳ ساعت قبل از کار یا ساعت ۸ صبح
      const alt = todoFormSameDayMs(scheduledDate, t.time, timeZone);
      if (alt == null || alt <= nowMs) continue;
      fireMs = alt;
      sameDay = true;
    }
    nextTimedMs = takeMin(nextTimedMs, fireMs);
    pushItem(items, key, 'todo-form', fireMs, {
      title: t.title,
      missing,
      sameDay,
      todo: { ...compactTodo(t, userData?.students), scheduled_date: scheduledDate },
    });
  }

  // Habits already ticked today do not need today's reminder.
  const todayDayKey = today.gy * 10000 + today.gm * 100 + today.gd;
  const habitsDoneToday = new Set(
    (userData?.habit_logs || [])
      .filter(log => log && log.done && jalaliDayKey(String(log.date || '')) === todayDayKey)
      .map(log => String(log.habit_id))
  );

  for (const h of (userData?.habits || [])) {
    if (h.archived) continue;
    const doneToday = habitsDoneToday.has(String(h.id));
    for (const rem of (h.custom_reminders || [])) {
      if (!rem || rem.done || !rem.time) continue;
      const action = String(rem.action || '').trim();
      const occurrences = [];
      if ((rem.repeat || 'once') === 'weekly' && rem.date) {
        const remParts = parseJalali(rem.date);
        let remDow = null;
        if (remParts) {
          const [rgy, rgm, rgd] = jalaliToGregorian(remParts[0], remParts[1], remParts[2]);
          remDow = new Date(Date.UTC(rgy, rgm - 1, rgd)).getUTCDay();
        }
        if (remDow != null) {
          for (let i = 0; i < 8; i++) {
            const d = new Date(Date.UTC(today.gy, today.gm - 1, today.gd + i));
            if (d.getUTCDay() !== remDow) continue;
            const gy = d.getUTCFullYear();
            const gm = d.getUTCMonth() + 1;
            const gd = d.getUTCDate();
            const utc = zonedWallTimeToUTC(gy, gm, gd, rem.time, timeZone);
            if (utc) occurrences.push({ dateKey: `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`, utc });
          }
        }
      } else if (rem.date) {
        const utc = jalaliToZonedUTC(rem.date, rem.time, timeZone);
        if (utc) occurrences.push({ dateKey: rem.date, utc });
      }
      for (const occ of occurrences) {
        const notifMs = occ.utc.getTime();
        if (doneToday && occ.utc.getTime() < tomorrowStartMs(today, timeZone)) continue;
        const key = `habit-custom:${accountId}:${h.id}:${rem.id}:${occ.dateKey}:${rem.time}`;
        if (delivered.has(key) || !isCatchableOrFuture(notifMs, nowMs, catchUpFor(key))) continue;
        nextTimedMs = takeMin(nextTimedMs, notifMs);
        pushItem(items, key, 'habit', notifMs, {
          title: h.title,
          time: rem.time,
          desc: action,
          action,
          habitId: h.id,
          timeZone,
          custom: true,
        });
      }
    }
    if (!h.time || !(h.remind_min > 0)) continue;
    const habitUTC = zonedWallTimeToUTC(today.gy, today.gm, today.gd, h.time, timeZone);
    if (!habitUTC) continue;
    const notifMs = habitUTC.getTime() - h.remind_min * 60000;
    const key = `habit:${accountId}:${h.id}:${today.key}:${h.time}:${h.remind_min}`;
    if (!doneToday && !delivered.has(key) && isCatchableOrFuture(notifMs, nowMs, catchUpFor(key))) {
      nextTimedMs = takeMin(nextTimedMs, notifMs);
      pushItem(items, key, 'habit', notifMs, {
        title: h.title,
        time: h.time,
        desc: h.desc || '',
        habitId: h.id,
        timeZone,
      });
    }
    const tomorrow = new Date(Date.UTC(today.gy, today.gm - 1, today.gd + 1));
    const nextHabit = zonedWallTimeToUTC(
      tomorrow.getUTCFullYear(),
      tomorrow.getUTCMonth() + 1,
      tomorrow.getUTCDate(),
      h.time,
      timeZone
    );
    if (nextHabit) {
      const nextMs = nextHabit.getTime() - h.remind_min * 60000;
      const tomorrowKey = `${tomorrow.getUTCFullYear()}-${String(tomorrow.getUTCMonth() + 1).padStart(2, '0')}-${String(tomorrow.getUTCDate()).padStart(2, '0')}`;
      const nextKey = `habit:${accountId}:${h.id}:${tomorrowKey}:${h.time}:${h.remind_min}`;
      nextTimedMs = takeMin(nextTimedMs, nextMs);
      if (!delivered.has(nextKey)) {
        pushItem(items, nextKey, 'habit', nextMs, {
          title: h.title,
          time: h.time,
          desc: h.desc || '',
          habitId: h.id,
          timeZone,
        });
      }
    }
  }

  const findChequePartyName = (r) => {
    if (r.cheque_collection === 'expenses' || r.cheque_collection === 'supplier_payments') {
      return personNameFrom(userData?.suppliers, r.student_id)
        || personNameFrom(userData?.students, r.student_id);
    }
    return personNameFrom(userData?.students, r.student_id)
      || personNameFrom(userData?.suppliers, r.student_id);
  };

  // اعلان هم مانده واقعی را می‌گوید و بدهی تسویه‌شده را نمی‌خواهد؛ بدون فروش و دریافت، همان مبلغ یادآوری.
  const balances = Array.isArray(userData?.packages) && Array.isArray(userData?.payments)
    ? reminderBalances((userData.reminders || []).filter(Boolean), userData.packages.filter(Boolean), userData.payments.filter(Boolean), {
      students: userData.students || [], mainCurrency: String(userData.meta?.mainCurrency || '').trim() || 'تومان',
      today: gregorianToJalali(iranToday.gy, iranToday.gm, iranToday.gd).join('/'),
    }) : new Map();
  for (const r of (userData?.reminders || [])) {
    if (r.done) continue;
    const live = r.source === 'cheque_due' ? null : balances.get(String(r.id));
    if (live && live.amount > 0 && live.remaining <= 0) continue;
    if (r.source !== 'cheque_due' && (!isPaymentReminder(r) || reminderPausedByArchive(r, userData))) continue;
    const key = `financial:${accountId}:${r.id}:${r.due_date_jalali}`;
    if (!delivered.has(key)) {
      const dueMs = dailyFireMs(r.due_date_jalali, iranToday);
      nextDailyMs = takeMin(nextDailyMs, dueMs);
      pushItem(items, key, 'financial-reminder', dueMs, {
        title: r.title,
        due_date_jalali: r.due_date_jalali,
        amount: live ? live.remaining : r.amount,
        note: r.note || '',
        reminderId: r.id,
        personName: findChequePartyName(r),
        currency: String(r.currency || userData?.meta?.mainCurrency || '').trim() || 'تومان',
      });
    }
    // یادآوری دوم حتمی در صبح خودِ روز سررسید چک (اگر یادآور اول برای چند روز قبل تنظیم شده باشد)
    if (r.source === 'cheque_due' && r.cheque_due_jalali && r.cheque_due_jalali !== r.due_date_jalali) {
      const dueDayKey = `cheque-due-day:${accountId}:${r.id}:${r.cheque_due_jalali}`;
      if (!delivered.has(dueDayKey)) {
        const dueDayMs = dailyFireMs(r.cheque_due_jalali, iranToday);
        nextDailyMs = takeMin(nextDailyMs, dueDayMs);
        const isOutgoing = r.cheque_collection === 'expenses' || r.cheque_collection === 'supplier_payments';
        const baseTitle = isOutgoing ? '⚠️ سررسید امروز: چک پرداختی' : '🔔 سررسید امروز: چک دریافتی';
        const extraWarn = r.cheque_sayad_pending ? ' · ⚠️ صیاد تأیید نشده' : '';
        pushItem(items, dueDayKey, 'financial-reminder', dueDayMs, {
          title: baseTitle,
          due_date_jalali: r.cheque_due_jalali,
          amount: r.amount,
          note: (r.note || '') + extraWarn,
          reminderId: r.id,
          personName: findChequePartyName(r),
          currency: String(r.currency || userData?.meta?.mainCurrency || '').trim() || 'تومان',
        });
      }
    }
  }
  for (const r of (userData?.staff_reminders || [])) {
    if (r.done) continue;
    const key = `staff:${accountId}:${r.id}:${r.due_date_jalali}`;
    if (delivered.has(key)) continue;
    const dueMs = dailyFireMs(r.due_date_jalali, iranToday);
    nextDailyMs = takeMin(nextDailyMs, dueMs);
    pushItem(items, key, 'staff-reminder', dueMs, {
      title: r.title,
      due_date_jalali: r.due_date_jalali,
      amount: r.amount,
      note: r.note || '',
      reminderId: r.id,
      personName: personNameFrom(userData?.staff, r.staff_id),
      currency: String(userData?.meta?.mainCurrency || '').trim() || 'تومان',
    });
  }
  for (const e of (userData?.key_events || [])) {
    if (e.remind_done) continue;
    const key = `key-event:${accountId}:${e.id}:${e.remind_date}`;
    if (delivered.has(key)) continue;
    const dueMs = dailyFireMs(e.remind_date, iranToday);
    nextDailyMs = takeMin(nextDailyMs, dueMs);
    pushItem(items, key, 'key-event', dueMs, {
      text: e.text || '',
      eventId: e.id,
      personName: personNameFrom(userData?.students, e.student_id),
    });
  }

  // Habits, weekly custom reminders and recurring todos only look a couple of
  // days ahead, so the index must be rebuilt every day even when the account's
  // data never changes (user did not open the app).
  const validUntilMs = Math.min(tomorrowStartMs(today, timeZone), tomorrowStartMs(iranToday)) + 60 * 1000;

  return { nextTimedMs, nextDailyMs, validUntilMs, items };
}

function replacePushDueItems(db, accountId, items) {
  ensurePushDueIndexSchema(db);
  const del = db.prepare('DELETE FROM push_due_items WHERE account_id=?');
  const ins = db.prepare(`
    INSERT INTO push_due_items (delivery_key, account_id, kind, due_ms, payload)
    VALUES (?, ?, ?, ?, ?)
  `);
  const tx = db.transaction(() => {
    del.run(accountId);
    for (const item of items || []) {
      if (!item?.deliveryKey || item.dueMs == null) continue;
      ins.run(
        item.deliveryKey,
        accountId,
        item.kind || 'reminder',
        item.dueMs,
        JSON.stringify(item.payload || {})
      );
    }
  });
  tx();
}

function deletePushDueItem(db, deliveryKey) {
  try {
    db.prepare('DELETE FROM push_due_items WHERE delivery_key=?').run(deliveryKey);
  } catch (_) { /* schema may be missing in isolated tests */ }
}

function refreshAccountScheduleFromItems(db, accountId) {
  ensurePushDueIndexSchema(db);
  const row = db.prepare(`
    SELECT
      MIN(CASE WHEN kind IN ('todo', 'habit') THEN due_ms END) AS next_timed_ms,
      MIN(CASE WHEN kind IN ('financial-reminder', 'staff-reminder', 'key-event') THEN due_ms END) AS next_daily_ms
    FROM push_due_items
    WHERE account_id=?
  `).get(accountId);
  db.prepare(`
    UPDATE push_due_index
    SET next_timed_ms=?, next_daily_ms=?, indexed_at=datetime('now')
    WHERE account_id=?
  `).run(row?.next_timed_ms ?? null, row?.next_daily_ms ?? null, accountId);
}

function parseDuePayload(raw) {
  try {
    const parsed = JSON.parse(raw || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function listDuePushItems(db, now, options = {}) {
  ensurePushDueIndexSchema(db);
  ensureAccountTrashSchema(db);
  const nowMs = now.getTime();
  const limit = options.limit ?? 250;
  const catchUpMs = options.catchUpMs ?? PUSH_CATCH_UP_MS;
  return db.prepare(`
    SELECT i.delivery_key AS deliveryKey, i.account_id AS accountId, i.kind AS kind,
           i.due_ms AS dueMs, i.payload AS payload, i.attempts AS attempts
    FROM push_due_items i
    INNER JOIN accounts a ON a.id = ${ownerSql('i.account_id')}
    WHERE a.is_active = 1
      AND a.deleted_at IS NULL
      AND i.due_ms <= ?
      AND i.due_ms >= ?
      AND COALESCE(i.next_attempt_ms, 0) <= ?
      AND EXISTS (
        SELECT 1 FROM push_subscriptions p
        WHERE p.account_id = a.id
          AND COALESCE(p.workspace_id, 'default') = ${workspaceSql('i.account_id')}
      )
    ORDER BY COALESCE(i.next_attempt_ms, i.due_ms) ASC
    LIMIT ?
  `).all(nowMs, nowMs - catchUpMs, nowMs, limit).map(row => ({
    ...row,
    ...parseStorageKey(row.accountId),
    payload: parseDuePayload(row.payload),
  }));
}

// A delivery that could not reach any device (no matching subscription, push
// service error) waits with exponential backoff instead of being retried every
// minute ahead of everybody else's reminders.
function markPushDueItemFailed(db, deliveryKey, now, options = {}) {
  ensurePushDueIndexSchema(db);
  const nowMs = now.getTime();
  const row = db.prepare('SELECT attempts FROM push_due_items WHERE delivery_key=?').get(deliveryKey);
  if (!row) return null;
  const attempts = Number(row.attempts || 0) + 1;
  const base = options.retryBaseMs ?? RETRY_BASE_MS;
  const max = options.retryMaxMs ?? RETRY_MAX_MS;
  const delay = Math.min(max, base * (2 ** Math.min(attempts - 1, 20)));
  const nextAttemptMs = nowMs + delay;
  db.prepare('UPDATE push_due_items SET attempts=?, next_attempt_ms=? WHERE delivery_key=?')
    .run(attempts, nextAttemptMs, deliveryKey);
  return { attempts, nextAttemptMs };
}

// Items older than the catch-up window can never be sent on time any more.
function pruneStalePushDueItems(db, now, options = {}) {
  ensurePushDueIndexSchema(db);
  const catchUpMs = options.catchUpMs ?? PUSH_CATCH_UP_MS;
  const result = db.prepare('DELETE FROM push_due_items WHERE due_ms < ?').run(now.getTime() - catchUpMs);
  return result.changes || 0;
}

// One target per (owner, workspace) that has at least one push subscription.
// Returned as storage keys; for the default workspace that is the owner id.
function listPushReindexAccountIds(db, now, options = {}) {
  ensurePushDueIndexSchema(db);
  ensureAccountTrashSchema(db);
  const maxUnindexed = options.maxUnindexed ?? DEFAULT_MAX_UNINDEXED;
  const maxExpired = options.maxExpired ?? DEFAULT_MAX_EXPIRED;
  const targets = `
    WITH targets AS (
      SELECT DISTINCT
        CASE WHEN COALESCE(p.workspace_id, 'default') = 'default'
          THEN p.account_id
          ELSE p.account_id || '${WORKSPACE_SEPARATOR}' || p.workspace_id END AS storage_key
      FROM push_subscriptions p
      INNER JOIN accounts a ON a.id = p.account_id
      WHERE a.is_active = 1 AND a.deleted_at IS NULL
    )`;

  const dirty = db.prepare(`${targets}
    SELECT t.storage_key AS id
    FROM targets t
    INNER JOIN push_due_index i ON i.account_id = t.storage_key
    LEFT JOIN user_data u ON u.account_id = t.storage_key
    WHERE IFNULL(i.data_etag, '') != IFNULL(u.data_etag, '')
  `).all();

  const unindexed = db.prepare(`${targets}
    SELECT t.storage_key AS id
    FROM targets t
    WHERE NOT EXISTS (SELECT 1 FROM push_due_index i WHERE i.account_id = t.storage_key)
    LIMIT ?
  `).all(maxUnindexed);

  const expired = db.prepare(`${targets}
    SELECT t.storage_key AS id
    FROM targets t
    INNER JOIN push_due_index i ON i.account_id = t.storage_key
    WHERE IFNULL(i.valid_until_ms, 0) <= ?
    ORDER BY IFNULL(i.valid_until_ms, 0) ASC
    LIMIT ?
  `).all(now.getTime(), maxExpired);

  const seen = new Set();
  const ids = [];
  for (const row of [...dirty, ...unindexed, ...expired]) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    ids.push(row.id);
  }
  return ids;
}

// Delivery bookkeeping for timed reminders can be dropped once it can never
// be re-indexed (older than a few days). Payment/salary/key-event keys stay,
// otherwise an overdue reminder would be sent again.
function prunePushDeliveries(db, now, options = {}) {
  const keepMs = options.keepMs ?? 3 * DAY_MS;
  const cutoff = new Date(now.getTime() - keepMs).toISOString().replace('T', ' ').slice(0, 19);
  try {
    return db.prepare(`
      DELETE FROM push_deliveries
      WHERE kind IN ('todo', 'habit', 'todo-created', 'todo-form') AND sent_at < ?
    `).run(cutoff).changes || 0;
  } catch (_) {
    return 0;
  }
}

function listPushScanAccountIds(db, now, options = {}) {
  return listPushReindexAccountIds(db, now, options);
}

module.exports = {
  jalaliToZonedUTC,
  zonedTodayParts,
  todoFormSameDayMs,
  IRAN_OFFSET_MS,
  PUSH_CATCH_UP_MS,
  DEFAULT_MAX_UNINDEXED,
  jalaliToGregorian,
  gregorianToJalali,
  parseJalali,
  jalaliToUTC,
  iranTodayParts,
  iranWallTimeToUTC,
  iranNineAmUtc,
  jalaliDayKey,
  ensurePushDueIndexSchema,
  loadDeliveredKeys,
  upsertPushDueIndex,
  computePushDueIndex,
  replacePushDueItems,
  deletePushDueItem,
  refreshAccountScheduleFromItems,
  listDuePushItems,
  listPushReindexAccountIds,
  listPushScanAccountIds,
  markPushDueItemFailed,
  pruneStalePushDueItems,
  prunePushDeliveries,
  todoReminderDates,
  todoFormMissing,
  todoFormWarningMs,
  loadIndexedKeys,
  parseStorageKey,
  storageKeyFor,
  FRESH_CATCH_UP_MS,
};
