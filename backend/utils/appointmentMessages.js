'use strict';

// پیام‌های نوبت: «تأیید رزرو» بعد از ثبت نوبت، و «تشکر و لینک نظر» فردای انجام آن.
// از روی داده ذخیره‌شده در سرور ساخته می‌شود، نه از دستگاه؛ پس فرقی ندارد نوبت را مدیر ثبت کرده یا پرسنل،
// و جابه‌جا شدن یا حذف نوبت پیام منتظر را عوض یا لغو می‌کند.
const db = require('../config/database');
const core = require('./autoMessagesCore');
const { logger } = require('./logger');
const { normalizeWorkspaceId } = require('./teamAccessSchema');
const { jalaliToZonedUTC, zonedTodayParts, storageKeyFor } = require('./pushDueIndex');
const { loadWorkspaceMeta, loadDocumentPartsAsync } = require('./documentStore');
const { ensureFeedbackSchema, ensureSurvey, publicServiceName, siteOrigin } = require('./feedbackStore');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const DEFAULT_BOOKING_TEMPLATE = 'سلام {نام} عزیز\nنوبت شما در {فروشگاه} {وضعیت}.\n{خدمت}\n{تاریخ}، ساعت {ساعت}\nنشانی: {آدرس}';
const DEFAULT_REVIEW_TEMPLATE = 'سلام {نام} عزیز\nممنون که مهمان ما بودید. نظرتان برای ما مهم است:\n{لینک}\n{فروشگاه}';
const CHANNELS = new Set(['sms', 'bale', 'bale_then_sms']);
const GAPS = [0, 30, 90];

const text = (value, max) => (typeof value === 'string' ? value : '').trim().slice(0, max);
const faDigits = value => String(value).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const enDigits = value => String(value ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

function ensureSchema(target = db) {
  core.ensureAutoMessagesSchema(target);
  target.exec(`
    CREATE TABLE IF NOT EXISTS appointment_message_settings (
      owner_account_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL DEFAULT 'default',
      config TEXT NOT NULL DEFAULT '{}',
      review_since_ms INTEGER NOT NULL DEFAULT 0,
      baseline_pending INTEGER NOT NULL DEFAULT 0,
      scan_etag TEXT NOT NULL DEFAULT '',
      next_scan_ms INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (owner_account_id, workspace_id)
    );
    CREATE TABLE IF NOT EXISTS appointment_message_state (
      owner_account_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      todo_id TEXT NOT NULL,
      at_ms INTEGER NOT NULL,
      PRIMARY KEY (owner_account_id, workspace_id, kind, todo_id)
    );
  `);
  const columns = target.prepare('PRAGMA table_info(appointment_message_settings)').all().map(c => c.name);
  if (!columns.includes('next_scan_ms')) target.exec('ALTER TABLE appointment_message_settings ADD COLUMN next_scan_ms INTEGER NOT NULL DEFAULT 0');
}

function cleanUrl(value) {
  const raw = text(value, 500);
  if (!raw) return '';
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') && !url.username
      ? url.href.replace(/^http:/, 'https:') : null;
  } catch { return null; }
}

function normalizeConfig(raw = {}) {
  const hour = Math.round(Number(raw.review_hour));
  const gap = Number(raw.review_gap_days);
  const delay = Math.round(Number(raw.booking_delay_min));
  return {
    booking_enabled: raw.booking_enabled === true,
    booking_channel: CHANNELS.has(raw.booking_channel) ? raw.booking_channel : 'bale_then_sms',
    booking_delay_min: [0, 5, 10, 15, 30, 60].includes(delay) ? delay : 5,
    booking_template: text(raw.booking_template, 1000) || DEFAULT_BOOKING_TEMPLATE,
    review_enabled: raw.review_enabled === true,
    review_channel: CHANNELS.has(raw.review_channel) ? raw.review_channel : 'bale_then_sms',
    review_hour: hour >= 9 && hour <= 21 ? hour : 11,
    review_gap_days: GAPS.includes(gap) ? gap : 30,
    review_template: text(raw.review_template, 1000) || DEFAULT_REVIEW_TEMPLATE,
    review_url: cleanUrl(raw.review_url) || '',
    address: text(raw.address, 200),
    form_ids: [...new Set((Array.isArray(raw.form_ids) ? raw.form_ids : []).map(String).filter(id => /^[\w-]{1,40}$/.test(id)))].slice(0, 50),
  };
}

function readRow(owner, ws, target) {
  ensureSchema(target);
  return target.prepare('SELECT * FROM appointment_message_settings WHERE owner_account_id=? AND workspace_id=?').get(String(owner), ws);
}

function getSettings(owner, workspaceId = 'default', target = db) {
  const row = readRow(owner, normalizeWorkspaceId(workspaceId) || 'default', target);
  let raw = {};
  try { raw = JSON.parse(row?.config || '{}') || {}; } catch {}
  return normalizeConfig(raw);
}

// masterTurnedOn: کلید اصلی «پیام خودکار» همین حالا روشن شده است.
function saveSettings(owner, workspaceId, patch = {}, { target = db, nowMs = Date.now(), masterTurnedOn = false } = {}) {
  const ws = normalizeWorkspaceId(workspaceId) || 'default';
  const old = getSettings(owner, ws, target);
  if (patch.review_url !== undefined && cleanUrl(patch.review_url) === null) {
    const error = new Error('لینک صفحه نظر درست نیست. نشانی کامل صفحه را بگذارید.');
    error.status = 400;
    throw error;
  }
  const next = normalizeConfig({ ...old, ...patch });
  const row = readRow(owner, ws, target);
  const added = next.form_ids.some(id => !old.form_ids.includes(id));
  // نوبت‌های پیش از روشن شدن نباید یک‌باره پیام بگیرند؛ فقط «دیده‌شده» علامت می‌خورند.
  const baseline = next.booking_enabled && (masterTurnedOn || !old.booking_enabled || added);
  const restartReview = next.review_enabled && (masterTurnedOn || !old.review_enabled || added);
  target.prepare(`
    INSERT INTO appointment_message_settings (owner_account_id, workspace_id, config, review_since_ms, baseline_pending, scan_etag)
    VALUES (?,?,?,?,?,'')
    ON CONFLICT(owner_account_id, workspace_id) DO UPDATE SET
      config=excluded.config, review_since_ms=excluded.review_since_ms, baseline_pending=excluded.baseline_pending, scan_etag=''
  `).run(String(owner), ws, JSON.stringify(next),
    restartReview ? nowMs : Number(row?.review_since_ms || 0), baseline || row?.baseline_pending ? 1 : 0);
  return next;
}

// خطی که همه متغیرهایش خالی است (مثلاً «نشانی: {آدرس}» بدون نشانی) در پیام نمی‌آید.
function renderLines(template, vars) {
  return String(template || '').split('\n').map(line => {
    const names = [...line.matchAll(/\{([^{}]+)\}/g)].map(m => m[1]).filter(name => name in vars);
    if (names.length && names.every(name => !vars[name])) return null;
    return line.replace(/\{([^{}]+)\}/g, (all, name) => (name in vars ? vars[name] : all)).trimEnd();
  }).filter(line => line !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function businessName(meta = {}) {
  const own = [meta.businessName, meta.companyName, meta.business_name, meta.invoice_branding?.seller_name, meta.appTitle]
    .map(v => text(v, 80)).find(v => v && !['TeamPulse', 'میزکار جدید', 'تیم‌پالس'].includes(v));
  return own || 'تیم ما';
}

function addressOf(todo, fallback) {
  const field = (todo.form?.fields || []).find(f => f?.type === 'location' && String(todo.form_values?.[f.id] ?? '').trim());
  if (!field) return fallback;
  const raw = String(todo.form_values[field.id]).trim();
  const url = raw.match(/https?:\/\/\S+/i)?.[0] || '';
  const words = raw.replace(url, '').replace(/\s+/g, ' ').replace(/^[\s،,|–-]+|[\s،,|–-]+$/g, '');
  return (words || url).slice(0, 200);
}

function dateText(ms, timeZone, gregorian) {
  const options = { weekday: 'long', day: 'numeric', month: 'long' };
  const locale = gregorian ? 'fa-IR-u-ca-gregory' : 'fa-IR-u-ca-persian';
  try { return new Intl.DateTimeFormat(locale, { ...options, timeZone: timeZone || 'Asia/Tehran' }).format(ms); }
  catch { return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'Asia/Tehran' }).format(ms); }
}

function shortDate(ms, timeZone, gregorian) {
  const options = { year: 'numeric', month: '2-digit', day: '2-digit' };
  const locale = gregorian ? 'fa-IR-u-ca-gregory' : 'fa-IR-u-ca-persian';
  let parts;
  try { parts = new Intl.DateTimeFormat(locale, { ...options, timeZone: timeZone || 'Asia/Tehran' }).formatToParts(ms); }
  catch { parts = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'Asia/Tehran' }).formatToParts(ms); }
  const get = type => parts.find(p => p.type === type)?.value || '';
  return `${get('year')}/${get('month')}/${get('day')}`;
}

// ساعت hour همان روز حساب (days=1 یعنی فردا)
function wallHour(ms, days, hour, timeZone) {
  const d = zonedTodayParts(new Date(ms + days * DAY), timeZone);
  const noonKey = Date.UTC(d.gy, d.gm - 1, d.gd);
  // جابه‌جایی منطقه را از خود تقویم حساب می‌گیریم تا ساعت تابستانی هم درست باشد.
  let guess = noonKey + hour * HOUR - 210 * 60000;
  for (let i = 0; i < 3; i++) guess += noonKey + hour * HOUR - wallMs(guess, timeZone);
  return guess;
}
function wallMs(ms, timeZone) {
  const safe = timeZone && !/^(?:UTC|GMT|Etc\/.*)$/i.test(timeZone) ? timeZone : 'Asia/Tehran';
  const read = zone => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
    .formatToParts(ms).map(x => [x.type, Number(x.value)]));
  let p;
  try { p = read(safe); } catch { p = read('Asia/Tehran'); }
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
}

// پیام تأیید نیمه‌شب نرود؛ مگر نوبت همان اول صبح باشد.
function avoidNight(ms, startMs, timeZone) {
  const hour = new Date(wallMs(ms, timeZone)).getUTCHours();
  if (hour >= 8 && hour < 22) return ms;
  const morning = wallHour(ms, hour >= 22 ? 1 : 0, 8, timeZone);
  return startMs - morning >= 2 * HOUR ? morning : ms;
}

function appointmentStart(todo, timeZone) {
  const time = enDigits(todo.time).match(/^([01]?\d|2[0-3]):([0-5]\d)/);
  const date = todo.scheduled_date || todo.scheduledDate || todo.date_jalali;
  if (!time || !date) return null;
  const at = jalaliToZonedUTC(String(date), `${time[1]}:${time[2]}`, timeZone);
  const ms = at ? at.getTime() : NaN;
  return Number.isFinite(ms) ? ms : null;
}

function isAppointment(todo, config) {
  return !!todo && todo.student_id != null && String(todo.student_id) !== '' && todo.form
    && config.form_ids.includes(String(todo.form.id));
}

/** صف پیام را با وضعیت فعلی نوبت‌ها یکی می‌کند. اجرای دوباره‌اش پیام تکراری نمی‌سازد. */
function reconcile({ owner, workspaceId = 'default', data, target = db, nowMs = Date.now() }) {
  const ws = normalizeWorkspaceId(workspaceId) || 'default';
  const id = String(owner);
  const row = readRow(id, ws, target);
  const config = getSettings(id, ws, target);
  const master = core.getSettings(id, ws, target).enabled;
  const result = { queued: 0, cancelled: 0, nextAt: 0 };
  const open = target.prepare(`SELECT * FROM auto_message_queue WHERE owner_account_id=? AND workspace_id=?
    AND event_type IN ('booking','review') AND ${core.WAITING_SQL} ORDER BY rowid`).all(id, ws);
  const cancel = (job, why) => {
    result.cancelled += target.prepare(`UPDATE auto_message_queue SET status='cancelled', error_message=? WHERE id=? AND ${core.WAITING_SQL}`).run(why, job.id).changes;
  };
  const bookingOn = master && config.booking_enabled;
  const reviewOn = master && config.review_enabled;
  const openBy = new Map();
  for (const job of open) {
    if (job.event_type === 'booking' ? !bookingOn : !reviewOn) cancel(job, 'این پیام در تنظیمات خاموش شد');
    else openBy.set(job.event_type + ':' + job.entity_id, job);
  }
  if (!bookingOn && !reviewOn) return result;

  const meta = data?.meta || {};
  const timeZone = String(meta.timezone || '');
  const gregorian = meta.calendarType === 'gregorian';
  const business = businessName(meta);
  const students = new Map((data?.students || []).filter(Boolean).map(s => [String(s.id), s]));
  const staff = new Map((data?.staff || []).filter(Boolean).map(s => [String(s.id), s]));
  const fullName = p => [p?.name, p?.lname].filter(Boolean).join(' ').trim();
  const state = new Map(target.prepare('SELECT kind, todo_id, at_ms FROM appointment_message_state WHERE owner_account_id=? AND workspace_id=?')
    .all(id, ws).map(s => [s.kind + ':' + s.todo_id, s.at_ms]));
  const remember = target.prepare(`INSERT INTO appointment_message_state (owner_account_id, workspace_id, kind, todo_id, at_ms)
    VALUES (?,?,?,?,?) ON CONFLICT(owner_account_id, workspace_id, kind, todo_id) DO UPDATE SET at_ms=excluded.at_ms`);
  const forget = target.prepare('DELETE FROM appointment_message_state WHERE owner_account_id=? AND workspace_id=? AND kind=? AND todo_id=?');
  const lastSent = target.prepare(`SELECT * FROM auto_message_queue WHERE owner_account_id=? AND workspace_id=? AND event_type=? AND entity_id=?
    AND status IN ('sent','sending') ORDER BY send_after DESC, rowid DESC LIMIT 1`);
  const startOf = job => { try { return Number(JSON.parse(job?.meta_json || '{}').start_ms) || 0; } catch { return 0; } };

  const tx = target.transaction(() => {
    const aliveBooking = new Set();
    const aliveReview = new Set();
    for (const todo of data?.todos || []) {
      if (!isAppointment(todo, config)) continue;
      const todoId = String(todo.id);
      const student = students.get(String(todo.student_id));
      if (!student) continue;
      const startMs = appointmentStart(todo, timeZone);
      const person = { ownerAccountId: id, workspaceId: ws, entityId: todoId, studentId: String(student.id),
        studentName: fullName(student), phone: student.phone, customerChannelOverride: student.auto_message_channel || '' };
      const off = person.customerChannelOverride === 'off';
      const vars = {
        'نام': fullName(student) || 'مشتری', 'فروشگاه': business, 'خدمت': publicServiceName(todo),
        'تاریخ': startMs ? dateText(startMs, timeZone, gregorian) : '', 'ساعت': startMs ? faDigits(enDigits(todo.time).slice(0, 5)) : '',
        'آدرس': addressOf(todo, config.address),
      };

      // ── تأیید رزرو: فقط نوبت یک‌باره، باز و آینده ──
      const repeating = todo.repeat && todo.repeat !== 'none';
      if (bookingOn && startMs && !repeating && !todo.done && !todo.archived && !todo._snapshot && !todo._occurrence && todo.status !== 'skipped') {
        const key = 'booking:' + todoId;
        const known = state.get(key);
        const waiting = openBy.get(key);
        aliveBooking.add(todoId);
        const sent = lastSent.get(id, ws, 'booking', todoId);
        const told = sent && sent.student_id === person.studentId ? startOf(sent) : 0;
        const wasChanged = (() => { try { return !!JSON.parse(waiting?.meta_json || '{}').changed; } catch { return false; } })();
        const build = (changed, sendAfter) => ({ ...person, eventType: 'booking', channel: config.booking_channel, sendAfter,
          messageText: renderLines(config.booking_template, { ...vars, 'وضعیت': changed ? 'تغییر کرد' : 'ثبت شد' }),
          meta: { start_ms: startMs, expires_ms: startMs, changed, date: shortDate(startMs, timeZone, gregorian), time: vars['ساعت'], business } });
        const send = changed => {
          if (core.enqueuePrepared(build(changed, avoidNight(nowMs + config.booking_delay_min * 60000, startMs, timeZone)), target).queued) result.queued++;
        };
        if (known === undefined) {
          remember.run(id, ws, 'booking', todoId, startMs);
          if (!row?.baseline_pending && startMs > nowMs) send(!!told && told !== startMs);
        } else if (known !== startMs) {
          remember.run(id, ws, 'booking', todoId, startMs);
          // کار عقب‌افتاده‌ای که به امروز منتقل می‌شود خبر تازه‌ای برای مشتری نیست.
          if (known <= nowMs || startMs <= nowMs || told === startMs) { if (waiting) cancel(waiting, 'زمان نوبت عوض شد'); }
          else send(told ? true : !waiting && !sent);
        } else if (waiting && startMs > nowMs) {
          // پیش از ارسال، شماره، کانال، نام، نشانی یا مشتری عوض شد
          if (off) cancel(waiting, 'پیام این مشتری خاموش شد');
          else if (waiting.student_id !== person.studentId) send(wasChanged && !!told);
          else core.refreshPrepared(waiting, build(wasChanged, waiting.send_after), target);
        } else if (sent && !told && startMs > nowMs) {
          send(false); // نوبت به مشتری دیگری داده شد
        }
      }

      // ── تشکر و نظر: فردای انجام ──
      // بایگانی مانع نیست: خود برنامه کار تیک‌خورده را روز بعد بایگانی می‌کند، یعنی پیش از ساعت ارسال.
      const doneMs = todo.done ? Date.parse(todo.done_at || todo.completed_at || '') : NaN;
      if (reviewOn && !repeating && startMs && Number.isFinite(doneMs) && todo.status !== 'skipped') {
        // تیک پیش از شروع نوبت شاید اشتباه باشد؛ تا ساعت نوبت چیزی ساخته نمی‌شود.
        if (startMs > nowMs) { result.nextAt = Math.min(result.nextAt || Infinity, startMs); continue; }
        const key = 'review:' + todoId;
        const waiting = openBy.get(key);
        const servedMs = Math.max(doneMs, startMs);
        aliveReview.add(todoId);
        if (!waiting && (state.has(key) || doneMs < Number(row?.review_since_ms || 0))) continue;
        if (off) { if (waiting) cancel(waiting, 'پیام این مشتری خاموش شد'); remember.run(id, ws, 'review', todoId, doneMs); continue; }
        remember.run(id, ws, 'review', todoId, doneMs);
        const same = waiting && waiting.student_id === person.studentId;
        if (!same) {
          if (waiting) cancel(waiting, 'مشتری نوبت عوض شد');
          // تیک زدن کار قدیمی پیام «دیروز مهمان ما بودید» نمی‌سازد.
          if (doneMs - startMs > 7 * DAY || nowMs - servedMs > 2 * DAY || lastSent.get(id, ws, 'review', todoId)) continue;
          if (config.review_gap_days && target.prepare(`SELECT 1 FROM auto_message_queue WHERE owner_account_id=? AND workspace_id=? AND event_type='review'
            AND student_id=? AND status IN ('pending','manual','sending','sent') AND send_after > ? LIMIT 1`)
            .get(id, ws, person.studentId, nowMs - config.review_gap_days * DAY)) continue;
          // نظری که با لینک دستی یا پیش از رسیدن پیام ثبت شده هم در همین فاصله حساب است.
          if (config.review_gap_days && target.prepare(`SELECT 1 FROM todo_feedback_surveys WHERE account_id=? AND workspace_id=? AND student_id=?
            AND submitted_at > ? LIMIT 1`).get(id, ws, person.studentId, new Date(nowMs - config.review_gap_days * DAY).toISOString())) continue;
        }
        const worker = staff.get(String(todo.assignee_id || todo.staff_id || ''));
        const survey = ensureSurvey(target, { accountId: id, workspaceId: ws, todoId, studentId: person.studentId,
          staffId: worker ? String(worker.id) : '', staffName: fullName(worker).slice(0, 150),
          customerName: person.studentName.slice(0, 150), businessName: business,
          taskTitle: text(todo.title, 250), publicTitle: vars['خدمت'] });
        if (survey.submitted_at) { if (same) cancel(waiting, 'مشتری نظرش را ثبت کرده'); continue; }
        const link = `${siteOrigin()}/r/${survey.short_code}`;
        const template = config.review_template.includes('{لینک}') ? config.review_template : config.review_template + '\n{لینک}';
        const planned = wallHour(servedMs, 1, config.review_hour, timeZone);
        // زمانی که گذشته، همان زمان صف می‌ماند تا هر بازبینی آن را جلو نبرد.
        const sendAfter = planned > nowMs ? planned : same ? Math.min(waiting.send_after, nowMs) : nowMs;
        const message = { ...person, eventType: 'review', channel: config.review_channel, sendAfter,
          messageText: renderLines(template, { ...vars, 'لینک': link }),
          meta: { start_ms: startMs, expires_ms: planned + 2 * DAY, code: survey.short_code, business } };
        if (same) core.refreshPrepared(waiting, message, target);
        else if (core.enqueuePrepared(message, target).queued) result.queued++;
      }
    }
    // نوبتی که حذف، لغو، انجام یا بایگانی شد، یا تیکش برداشته شد
    for (const [key, job] of openBy) {
      const alive = job.event_type === 'booking' ? aliveBooking : aliveReview;
      if (alive.has(job.entity_id)) continue;
      cancel(job, job.event_type === 'booking' ? 'نوبت حذف، انجام یا لغو شد' : 'تیک انجام نوبت برداشته شد');
      // اگر نوبت برگشت (مثلاً تیک اشتباهی برداشته شد) و مشتری هنوز خبری نگرفته، پیامش دوباره ساخته شود.
      if (!lastSent.get(id, ws, job.event_type, job.entity_id)) forget.run(id, ws, job.event_type, job.entity_id);
    }
    if (row?.baseline_pending && bookingOn) {
      target.prepare('UPDATE appointment_message_settings SET baseline_pending=0 WHERE owner_account_id=? AND workspace_id=?').run(id, ws);
    }
  });
  tx();
  return result;
}

async function scanOne(owner, ws, { target = db, nowMs = Date.now(), force = false } = {}) {
  const key = storageKeyFor(owner, ws);
  const loaded = loadWorkspaceMeta(target, key);
  if (!loaded) return null;
  // نسخه پیش از خواندن داده: تغییری که وسط خواندن برسد دور بعد دیده می‌شود.
  const etag = loaded.etag || '';
  const row = readRow(owner, ws, target);
  const due = row?.next_scan_ms > 0 && row.next_scan_ms <= nowMs;
  if (!force && !due && etag && row?.scan_etag === etag) return null;
  const data = loaded.layout === 'parts'
    // meta جزو بخش همیشگی سند است؛ اگر این‌جا خواسته شود با فهرست خالی جایگزین می‌شود.
    ? (await loadDocumentPartsAsync(target, key, ['todos', 'students', 'staff'])).data
    : JSON.parse(loaded.serialized || '{}');
  const result = reconcile({ owner, workspaceId: ws, data, target, nowMs });
  target.prepare('UPDATE appointment_message_settings SET scan_etag=?, next_scan_ms=? WHERE owner_account_id=? AND workspace_id=?').run(etag, result.nextAt, String(owner), ws);
  return result;
}

// درست پیش از هر ارسال: آخرین داده سرور. خطا یعنی «فعلاً نفرست».
async function beforeSend(job, { target = db, nowMs = Date.now() } = {}) {
  if (job.event_type === 'booking' || job.event_type === 'review') {
    await scanOne(job.owner_account_id, job.workspace_id, { target, nowMs });
    return;
  }
  const key = storageKeyFor(job.owner_account_id, job.workspace_id);
  const loaded = loadWorkspaceMeta(target, key);
  if (!loaded) return;
  const data = loaded.layout === 'parts'
    ? (await loadDocumentPartsAsync(target, key, ['students'])).data : JSON.parse(loaded.serialized || '{}');
  const student = (data.students || []).find(s => String(s?.id) === job.student_id);
  if (student?.auto_message_channel === 'off') {
    target.prepare("UPDATE auto_message_queue SET status='cancelled', error_message='پیام این مشتری خاموش شد' WHERE id=? AND status='pending'").run(job.id);
  }
}

let scanning = false;
async function scanAll({ target = db, nowMs, isActive = () => true } = {}) {
  if (scanning) return;
  scanning = true;
  try {
    ensureSchema(target);
    ensureFeedbackSchema(target);
    const rows = target.prepare(`
      SELECT s.owner_account_id AS owner, s.workspace_id AS ws, s.scan_etag AS seen
      FROM appointment_message_settings s
      INNER JOIN auto_message_settings m ON m.owner_account_id=s.owner_account_id AND m.workspace_id=s.workspace_id
      WHERE m.enabled=1 AND s.config LIKE '%_enabled":true%'`).all();
    for (const { owner, ws } of rows) {
      try {
        if (isActive(owner, ws)) await scanOne(owner, ws, { target, nowMs });
      } catch (error) {
        logger.warn('appointment_messages_scan_failed', { accountId: owner, error: error?.message || String(error) });
      }
    }
  } finally { scanning = false; }
}

module.exports = { DEFAULT_BOOKING_TEMPLATE, DEFAULT_REVIEW_TEMPLATE, ensureSchema, getSettings, saveSettings,
  reconcile, scanOne, scanAll, beforeSend, renderLines };
