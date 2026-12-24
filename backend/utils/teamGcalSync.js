// ۱۴۰۵/۰۹/۱۶: کاری که هم‌تیمی (پرسنل) در حساب صاحب کار می‌سازد یا عوض می‌کند،
// با اتصال گوگلِ خودِ صاحب حساب (refresh token ذخیره‌شده روی سرور) در تقویم او ثبت می‌شود.
// قبلاً این کار فقط روی دستگاه سازنده و با جیمیل خود پرسنل انجام می‌شد و عملاً هیچ‌وقت نمی‌رسید.
// فقط برای نوشتن هم‌تیمی صدا زده می‌شود؛ کارهای خود صاحب حساب مثل قبل از دستگاه خودش می‌رود.
const { logger } = require('./logger');
const { createHash } = require('crypto');

const GOOGLE_TIMEOUT_MS = 6000;
const FORM_MARK = '📝 اطلاعات کار:';
const DAY_CODES = { sat: 'SA', sun: 'SU', mon: 'MO', tue: 'TU', wed: 'WE', thu: 'TH', fri: 'FR' };
const DAY_ORDER = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'];

let gcalOauth = null;
function oauth() {
  if (!gcalOauth) gcalOauth = require('./googleCalendarOauth');
  return gcalOauth;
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

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function latinDigits(value) {
  return String(value || '').replace(/[۰-۹٠-٩]/g, ch => {
    const i = FA_DIGITS.indexOf(ch);
    return String(i >= 0 ? i : AR_DIGITS.indexOf(ch));
  });
}

function parseJalali(value) {
  const m = latinDigits(value).trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!m) return null;
  const jy = +m[1], jm = +m[2], jd = +m[3];
  if (jm < 1 || jm > 12 || jd < 1 || jd > 31) return null;
  return jalaliToGregorian(jy, jm, jd);
}

function parseTime(value) {
  const m = latinDigits(value).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  if (h > 23 || mi > 59) return null;
  return [h, mi];
}

const pad = n => String(n).padStart(2, '0');

function weekdayList(weekdays) {
  const set = new Set(String(weekdays || '').split(',').map(s => s.trim().toLowerCase()).filter(d => DAY_CODES[d]));
  return DAY_ORDER.filter(d => set.has(d));
}

function recurrenceRule(t) {
  const repeat = t?.repeat || 'none';
  if (repeat === 'daily') return 'RRULE:FREQ=DAILY';
  if (repeat === 'every2days') return 'RRULE:FREQ=DAILY;INTERVAL=2';
  if (repeat === 'weekly') return 'RRULE:FREQ=WEEKLY';
  if (repeat === 'custom_weekdays') {
    const days = weekdayList(t.weekdays);
    if (!days.length) return null;
    return 'RRULE:FREQ=WEEKLY;BYDAY=' + days.map(d => DAY_CODES[d]).join(',');
  }
  return null;
}

// همان امضای `_gcalSeriesSig` در app.js تا دستگاه صاحب حساب سری را «همان» بشناسد.
function seriesSig(t) {
  const repeat = t?.repeat || 'none';
  const days = repeat === 'custom_weekdays' ? weekdayList(t.weekdays).join(',') : '';
  const time = t?.time || '';
  const dur = time ? (Number(t.duration_min) || 30) : 0;
  return [repeat, days, time, dur].join('|');
}

function forgetSeries(t) {
  t.gcal_series_start = null;
  t.gcal_series_sig = '';
  t.gcal_series_rrule = '';
  t.gcal_series_allday = false;
}

function stripDone(title) {
  return String(title || '').replace(/^\s*✓\s*/, '');
}

function cleanNote(note) {
  const text = String(note || '');
  const at = text.indexOf(FORM_MARK);
  return (at >= 0 ? text.slice(0, at) : text).replace(/\n*Google Calendar: \S+\s*$/, '').trim();
}

// Match the owner's _todoFormLines and _todoFormLocation. Only export the
// task's saved form, never the linked customer's other records.
// ۱۴۰۵/۰۹/۲۴: در حساب میلادی، فیلد تاریخ فرم در توضیح رویداد میلادی نوشته شود (مثل _todoFormDateForAccount)
function formDateForAccount(value, gregorian) {
  if (!gregorian) return value;
  const y = Number((latinDigits(value).trim().match(/^(\d{4})/) || [])[1]);
  if (!(y >= 1300 && y <= 1600)) return value; // از قبل میلادی است یا تاریخ نیست
  const g = parseJalali(value);
  if (!g) return value;
  const [gy, gm, gd] = g;
  return `${gy}-${pad(gm)}-${pad(gd)}`;
}
// همان متن _todoTravelLine در app.js
function travelLine(t) {
  const min = Number(t?.travel?.min);
  const m = String(t?.time || '').match(/^(\d{1,2}):(\d{2})/);
  if (!(min > 0) || !m) return '';
  const at = ((Number(m[1]) * 60 + Number(m[2]) - min) % 1440 + 1440) % 1440;
  return `🚗 حرکت ${pad(Math.floor(at / 60))}:${pad(at % 60)} · ${min} دقیقه راه از ${String(t.travel.from_label || 'مبدا').slice(0, 60)}`;
}
function eventDetails(t, opts = {}) {
  const lines = [];
  let location = '';
  for (const field of Array.isArray(t.form?.fields) ? t.form.fields : []) {
    if (field?.id == null) continue;
    let value = String(t.form_values?.[field.id] ?? '').trim();
    if (value && field.type === 'date') value = formDateForAccount(value, !!opts.gregorian);
    if (!value) continue;
    const label = String(field.label ?? '').trim();
    lines.push(label ? label + ': ' + value : value);
    if (!location && field.type === 'location') location = value;
  }
  for (const extra of Array.isArray(t.form_extra) ? t.form_extra : []) {
    const label = String(extra?.label ?? '').trim();
    const value = String(extra?.value ?? '').trim();
    if (label || value) lines.push(label ? label + ': ' + value : value);
  }
  const drive = travelLine(t);
  if (drive) lines.push(drive);
  const description = [cleanNote(t.note), lines.length ? FORM_MARK + '\n' + lines.join('\n') : '']
    .filter(Boolean).join('\n\n');
  return location ? { description, location } : { description };
}

function buildEventBody(t, timeZone, opts = {}) {
  const g = parseJalali(t.date_jalali);
  if (!g) return null;
  const [gy, gm, gd] = g;
  const tm = parseTime(t.time);
  let start, end;
  if (tm) {
    const dur = Number(t.duration_min) > 0 ? Number(t.duration_min) : 30;
    // ساعت دیواری در منطقه‌ی زمانی حساب؛ گوگل خودش با timeZone تفسیرش می‌کند.
    const s = new Date(Date.UTC(gy, gm - 1, gd, tm[0], tm[1], 0));
    const e = new Date(s.getTime() + dur * 60000);
    const iso = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00`;
    start = { dateTime: iso(s), timeZone };
    end = { dateTime: iso(e), timeZone };
  } else {
    const next = new Date(Date.UTC(gy, gm - 1, gd + 1));
    start = { date: `${gy}-${pad(gm)}-${pad(gd)}` };
    end = { date: `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}` };
  }
  const title = stripDone(t.title || '') || 'بدون عنوان';
  const body = {
    summary: t.done ? '✓ ' + title : title,
    ...eventDetails(t, opts),
    start,
    end,
  };
  if (Number(t.remind_min) > 0) {
    body.reminders = { useDefault: false, overrides: [{ method: 'popup', minutes: Number(t.remind_min) }] };
  }
  return body;
}

// ۱۴۰۵/۰۹/۲۰: گوگل برای کار «تست» هستی (۲۱:۰۰، Asia/Dubai) «400 invalid · Invalid start time.» داد
// در حالی که همین بدنه در تست محلی معتبر است. برای اطمینان، اگر گوگل زمان را رد کرد، همان زمان را
// با offset صریح (‎+04:00) و بعد به UTC (Z) هم امتحان می‌کنیم و نتیجه را در پنل مدیر ثبت می‌کنیم.
function zoneOffsetMinutes(timeZone, utcMs) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(new Date(utcMs));
    const g = k => Number((parts.find(p => p.type === k) || {}).value);
    const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'));
    return Math.round((asUtc - utcMs) / 60000);
  } catch (_) {
    return null;
  }
}
function withExplicitTimes(body, timeZone, mode) {
  if (!body || !body.start || !body.start.dateTime) return null;
  const conv = side => {
    const m = String(side.dateTime).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/);
    if (!m) return null;
    const wallAsUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    let off = zoneOffsetMinutes(timeZone, wallAsUtc);
    if (off == null) return null;
    off = zoneOffsetMinutes(timeZone, wallAsUtc - off * 60000) ?? off; // دقیق‌تر نزدیک تغییر ساعت
    const utc = new Date(wallAsUtc - off * 60000);
    if (mode === 'utc') return { dateTime: utc.toISOString().replace(/\.\d{3}Z$/, 'Z') };
    const sign = off >= 0 ? '+' : '-';
    const a = Math.abs(off);
    return { dateTime: `${side.dateTime}${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`, timeZone };
  };
  const start = conv(body.start);
  const end = conv(body.end);
  if (!start || !end) return null;
  return { ...body, start, end };
}
function isTimeRejection(res, msg) {
  return res && res.status === 400 && /start|end|time/i.test(String(msg || ''));
}

// ۱۴۰۵/۰۹/۲۰: PATCH گوگل فیلدهای start/end را «ادغام» می‌کند. کاری که اول بدون ساعت (تمام‌روز، start.date)
// ساخته شده و بعد ساعت گرفته، با PATCH فقط dateTime می‌فرستد و date قبلی روی رویداد می‌ماند ←
// گوگل هر دو را با هم می‌بیند و «400 Invalid start time» می‌دهد (برای offset و UTC هم). در PATCH
// نوع دیگر تاریخ را صریحاً null می‌کنیم تا پاک شود؛ برعکسش (ساعت‌دار ← تمام‌روز) هم همین‌طور.
function forPatch(body) {
  if (!body) return body;
  const fix = side => {
    if (!side) return side;
    if (side.dateTime) return { date: null, ...side };
    if (side.date) return { dateTime: null, timeZone: null, ...side };
    return side;
  };
  const out = { ...body };
  if (body.start) out.start = fix(body.start);
  if (body.end) out.end = fix(body.end);
  return out;
}

function isCopyRow(t) {
  return !!(t && (t._snapshot || t._occurrence || t.recurrence_parent_id != null));
}

function wantsEvent(t) {
  return !!(t && t.sync_gcal && t.date_jalali && !t.archived && !isCopyRow(t) && parseJalali(t.date_jalali));
}

// منطقه‌ی زمانی معتبر IANA؛ نویسه‌های نامرئی (مثل علامت جهت) حذف می‌شوند — گوگل آن‌ها را رد می‌کند
function cleanTimeZone(raw) {
  const tz = String(raw || '').replace(/[^A-Za-z0-9_+\-\/]/g, '');
  if (!tz) return 'Asia/Tehran';
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch (_) { return 'Asia/Tehran'; }
}

// owner settings live in the workspace document (scalars)
function ownerCalendarSettings(ownerData) {
  if (!ownerData || !ownerData._gcal_enabled) return null;
  const calendarId = String(ownerData._gcal_calendar_id || '').trim() || 'primary';
  const timeZone = cleanTimeZone(ownerData.meta?.timezone);
  const importCalendars = Array.isArray(ownerData._gcal_import_calendars) ? ownerData._gcal_import_calendars.map(String) : [];
  return { calendarId, timeZone, rawTimeZone: String(ownerData.meta?.timezone || ''), importCalendars, gregorian: ownerData.meta?.calendarType === 'gregorian' };
}

const tokenCache = new Map();
async function ownerAccessToken(ownerAccountId, fetchImpl) {
  const hit = tokenCache.get(ownerAccountId);
  const st = oauth().readStatus(ownerAccountId);
  if (!st || !st.connected) return null;
  if (st.canWrite === false) { const e = new Error('owner_no_write_scope'); e.noWriteScope = true; throw e; }
  if (hit && hit.email === st.email && hit.expiresAt > Date.now()) return hit.token;
  const tokens = await oauth().refreshAccess(ownerAccountId, fetchImpl);
  if (!tokens?.access_token) return null;
  tokenCache.set(ownerAccountId, {
    token: tokens.access_token,
    email: st.email,
    expiresAt: Date.now() + Math.max(60, (Number(tokens.expires_in) || 3600) - 120) * 1000,
  });
  return tokens.access_token;
}

function eventsUrl(calendarId, path = '') {
  return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events${path}`;
}

async function googleFetch(fetchImpl, url, token, opts = {}) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), GOOGLE_TIMEOUT_MS) : null;
  try {
    return await fetchImpl(url, {
      ...opts,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (e) {
    // سرور به Google Calendar نرسید (قطعی، فیلتر، کندی) — جدا از «گوگل اجازه نداد»
    const err = new Error(e && e.name === 'AbortError' ? 'google_timeout' : 'google_unreachable');
    err.googleStatus = 0;
    err.googleReason = e && e.name === 'AbortError' ? 'timeout' : 'network';
    err.googleMessage = String((e && (e.cause && e.cause.code)) || (e && e.message) || '').slice(0, 120);
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function sameCalendar(a, b, ownerEmail = '') {
  const norm = v => {
    const x = String(v || '').trim().toLowerCase() || 'primary';
    return x === 'primary' && ownerEmail ? String(ownerEmail).toLowerCase() : x;
  };
  return norm(a) === norm(b);
}

// فیلدهای گوگل را فقط سرور و دستگاه صاحب حساب می‌نویسند؛ نسخه‌ی پرسنل ممکن است قدیمی یا خالی باشد.
const SERVER_OWNED_GCAL_FIELDS = [
  'gcal_delivery', 'gcal_insert_key', 'gcal_clear_location',
  'gcal_event_id', 'gcal_calendar_id', 'gcal_updated', 'gcal_import_id', 'gcal_instance_of',
  'gcal_series_start', 'gcal_series_sig', 'gcal_series_rrule', 'gcal_series_allday',
];
function restoreServerGcalFields(t, prev) {
  if (!t || !prev) return;
  SERVER_OWNED_GCAL_FIELDS.forEach(k => {
    if (Object.prototype.hasOwnProperty.call(prev, k)) t[k] = prev[k];
    else delete t[k];
  });
}

// Pushes one todo; mutates its gcal_* fields. Returns 'ok' | 'skip' | 'deleted'.
async function pushTodo(t, prev, settings, token, fetchImpl, operation) {
  let { calendarId, timeZone } = settings;
  if (!wantsEvent(t)) {
    // تیک گوگل برداشته شد: رویداد قبلی پاک شود
    if (t && !t.sync_gcal && prev && prev.sync_gcal && prev.gcal_event_id && t.gcal_event_id === prev.gcal_event_id && !isCopyRow(t)) {
      await deleteEvent(prev.gcal_event_id, prev.gcal_calendar_id || calendarId, token, fetchImpl);
      t.gcal_event_id = null;
      forgetSeries(t);
      return 'deleted';
    }
    return 'skip';
  }
  // ۱۴۰۵/۰۹/۲۱: کاری که از تقویم اضافه‌ی صاحب حساب وارد شده، در همان تقویم ویرایش شود
  const fromExtra = !!(t.gcal_event_id && t.gcal_calendar_id && (settings.importCalendars || []).some(c => sameCalendar(c, t.gcal_calendar_id, settings.ownerEmail)));
  if (fromExtra) { settings = { ...settings, calendarId: t.gcal_calendar_id }; calendarId = t.gcal_calendar_id; }
  if (!fromExtra && t.gcal_event_id && t.gcal_calendar_id && !sameCalendar(t.gcal_calendar_id, settings.calendarId, settings.ownerEmail)) {
    // صاحب حساب تقویم مقصد را عوض کرده: رویداد قبلی برود و در تقویم فعلی ساخته شود (مثل دستگاه صاحب حساب).
    try { await deleteEvent(t.gcal_event_id, t.gcal_calendar_id, token, fetchImpl); } catch (_) {}
    t.gcal_event_id = null;
    forgetSeries(t);
  }
  const rrule = recurrenceRule(t);
  const sig = rrule ? seriesSig(t) : '';
  if (operation !== 'retry' && t.gcal_event_id && rrule && t.gcal_series_sig === sig) {
    // سری تغییر نکرده: تیک زدن روزهای سری را دستگاه صاحب حساب با «mark» انجام می‌دهد.
    if (operation === 'complete' || operation === 'reopen') return 'skip';
    const unchanged = prev && ['title', 'remind_min'].every(k => String(prev[k] ?? '') === String(t[k] ?? '')) &&
      JSON.stringify(eventDetails(prev)) === JSON.stringify(eventDetails(t));
    if (unchanged) return 'skip';
  }
  const body = buildEventBody(t, timeZone, { gregorian: !!settings.gregorian });
  if (!body) return 'skip';
  if (t.gcal_event_id && !body.location && t.gcal_clear_location) body.location = '';
  const keepRule = !!(t.gcal_event_id && rrule && t.gcal_series_sig === sig);
  if (rrule && !keepRule) body.recurrence = [rrule];
  if (keepRule) {
    // start/end سری را جابه‌جا نکن (روز باز فعلی ممکن است وسط سری باشد)
    delete body.start;
    delete body.end;
  }
  if (!t.gcal_event_id && !rrule && t.done) return 'skip'; // کار تمام‌شده‌ی بدون رویداد: چیزی نساز
  let res;
  const send = b => t.gcal_event_id
    ? googleFetch(fetchImpl, eventsUrl(calendarId, '/' + encodeURIComponent(t.gcal_event_id)), token, { method: 'PATCH', body: JSON.stringify(forPatch(b)) })
    : googleFetch(fetchImpl, eventsUrl(calendarId), token, { method: 'POST', body: JSON.stringify({ ...b, id: t.gcal_insert_key }) });
  const attempts = [];
  const note = async (mode, r, b) => {
    let m = '';
    if (!r.ok) { try { const e = (await r.clone().json())?.error || {}; m = JSON.stringify(e.errors || e.message || e).slice(0, 160); } catch (_) {} }
    let hdr = '';
    try { hdr = [r.headers?.get?.('server'), r.headers?.get?.('via')].filter(Boolean).join('/'); } catch (_) {}
    attempts.push(`${mode}:${r.status}${hdr ? '@' + hdr : ''}${m ? ' ' + m : ''} sent=${JSON.stringify(b.start || null)}`);
  };
  res = await send(body);
  await note(t.gcal_event_id ? 'patch' : 'post', res, body);
  if (t.gcal_event_id && (res.status === 404 || res.status === 410)) {
    t.gcal_insert_key = createHash('sha256').update(t.gcal_insert_key + ':' + t.gcal_event_id).digest('hex');
    t.gcal_event_id = null;
    forgetSeries(t);
    return pushTodo(t, null, settings, token, fetchImpl, 'create');
  }
  if (res.status === 400 && body.start && body.start.dateTime) {
    let firstMsg = '';
    try { firstMsg = String((await res.clone().json())?.error?.message || ''); } catch (_) {}
    if (isTimeRejection(res, firstMsg)) {
      for (const mode of ['offset', 'utc']) {
        const alt = withExplicitTimes(body, timeZone, mode);
        if (!alt) continue;
        const r2 = await send(alt);
        await note(mode, r2, alt);
        if (r2.ok) {
          try {
            require('./googleOauthEvents').recordGoogleOauthEvent({
              accountId: String(settings.ownerAccountId || ''), service: 'calendar', event: 'push_recovered',
              reason: `${mode}: ${firstMsg} · sent ${JSON.stringify(body.start)} → ${JSON.stringify(alt.start)}`,
            });
          } catch (_) {}
          res = r2;
          break;
        }
        res = r2;
      }
    }
  }
  if (!t.gcal_event_id && res.status === 409 && t.gcal_insert_key) {
    // A previous POST may have committed before the response timed out.
    const url = eventsUrl(calendarId, '/' + t.gcal_insert_key);
    const found = await googleFetch(fetchImpl, url, token, { method: 'GET' });
    const event = found.ok ? await found.json() : null;
    if (event && event.id === t.gcal_insert_key && event.status !== 'cancelled') {
      res = await googleFetch(fetchImpl, url, token, { method: 'PATCH', body: JSON.stringify(forPatch(body)) });
    } else res = found.ok ? res : found;
  }
  if (!res.ok) {
    let why = '';
    let reason = '';
    let message = '';
    try {
      const e = (await res.json())?.error || {};
      why = JSON.stringify(e).slice(0, 300);
      reason = String((e.errors && e.errors[0] && e.errors[0].reason) || e.status || '').slice(0, 60);
      message = String(e.message || '').slice(0, 160);
    } catch (_) {}
    const err = new Error('google_' + res.status);
    err.detail = why;
    err.googleStatus = res.status;
    err.googleReason = reason;
    err.googleMessage = message;
    err.attempts = attempts;
    err.sentBody = JSON.stringify({ ...body, summary: undefined, description: undefined, location: undefined });
    throw err;
  }
  const j = await res.json();
  if (!j.id) throw new Error('missing_event_id');
  t.gcal_event_id = j.id;
  t.gcal_calendar_id = calendarId;
  t.gcal_updated = j.updated || '';
  if (rrule) {
    if (!keepRule) {
      t.gcal_series_start = t.date_jalali;
      t.gcal_series_rrule = rrule;
      t.gcal_series_allday = !parseTime(t.time);
    }
    t.gcal_series_sig = sig;
  } else {
    forgetSeries(t);
  }
  return 'ok';
}

async function deleteEvent(eventId, calendarId, token, fetchImpl) {
  if (!eventId) return;
  const res = await googleFetch(fetchImpl, eventsUrl(calendarId || 'primary', '/' + encodeURIComponent(eventId)), token, { method: 'DELETE' });
  if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error('google_' + res.status);
}

/**
 * Team write → owner's Google Calendar.
 * Mutates matching rows of `nextTodos` (gcal_event_id etc.) before they are saved.
 * The save path queues pending deliveries, including edits with an existing event ID.
 */
async function syncTeamTodosToOwnerCalendar({
  ownerAccountId,
  storageKey = ownerAccountId,
  ownerData,
  previousTodos = [],
  nextTodos = [],
  touchedIds = null,
  deletedIds = [],
  operation = 'upsert',
  requestId = null,
  fetchImpl = (typeof fetch === 'function' ? fetch : null),
} = {}) {
  const result = { pushed: 0, deleted: 0, failed: 0, skipped: 'none' };
  const pending = new Set();
  function report(t, event, reason) {
    try {
      require('./googleOauthEvents').recordGoogleOauthEvent({
        accountId: String(ownerAccountId), service: 'calendar', event,
        reason: 'todo=' + t.id + ' · ' + operation + ' · ' + (requestId || '') + ' · ' + reason,
      });
    } catch (_) {}
  }
  try {
    if (!ownerAccountId) { result.skipped = 'no_fetch'; return result; }
    const settings = ownerCalendarSettings(ownerData);
    const prevById = new Map((previousTodos || []).filter(Boolean).map(t => [String(t.id), t]));
    const touched = touchedIds ? new Set([...touchedIds].map(String)) : null;
    const work = (nextTodos || []).filter(t => {
      if (!t || t.id == null) return false;
      const id = String(t.id);
      if (touched && !touched.has(id)) return false;
      const prev = prevById.get(id);
      if (prev === t && operation !== 'retry') {
        if (touched && t.sync_gcal) report(t, 'push_skipped', 'unchanged');
        return false;
      }
      restoreServerGcalFields(t, prev);
      if (!prev && operation !== 'retry') SERVER_OWNED_GCAL_FIELDS.forEach(k => delete t[k]);
      if (operation !== 'retry' && prev && JSON.stringify(prev) === JSON.stringify(t)) {
        if (touched && t.sync_gcal) report(t, 'push_skipped', 'unchanged');
        return false;
      }
      if (!wantsEvent(t)) {
        if (!isCopyRow(t)) report(t, 'push_skipped', !t.sync_gcal ? 'unchecked' : t.archived ? 'archived' : 'invalid_date');
        if (t.sync_gcal && !isCopyRow(t) && !t.archived) t.gcal_delivery = 'failed';
        else delete t.gcal_delivery;
        if (!t.sync_gcal) delete t.gcal_insert_key;
        return !!(prev && prev.gcal_event_id && prev.sync_gcal && !t.sync_gcal);
      }
      if (!t.gcal_event_id && !recurrenceRule(t) && t.done) {
        delete t.gcal_delivery;
        report(t, 'push_skipped', 'completed');
        return false;
      }
      if (!/^[a-f0-9]{64}$/.test(t.gcal_insert_key || '')) {
        t.gcal_insert_key = createHash('sha256').update(JSON.stringify([
          storageKey, String(t.id), t.created_at || '', prev && !prev.sync_gcal ? t.updated_at : ''
        ])).digest('hex');
      }
      pending.add(t);
      if (t.gcal_event_id && prev && eventDetails(prev).location && !eventDetails(t).location) {
        t.gcal_clear_location = true;
      }
      return true;
    });
    const removed = (deletedIds || []).map(id => prevById.get(String(id)))
      .filter(t => t && t.gcal_event_id && !isCopyRow(t));
    if (!work.length && !removed.length) { result.skipped = 'nothing'; return result; }
    if (!fetchImpl) { result.skipped = 'no_fetch'; return result; }
    if (!settings) { result.skipped = 'owner_not_enabled'; return result; }
    let token;
    try { token = await ownerAccessToken(String(ownerAccountId), fetchImpl); }
    catch (e) {
      if (e && e.noWriteScope) { result.skipped = 'owner_no_write_scope'; return result; }
      logger.warn('team_gcal_token_failed', { requestId, owner: ownerAccountId, error: e.message });
      result.skipped = 'token';
      return result;
    }
    if (!token) { result.skipped = 'owner_not_connected'; return result; }
    try { settings.ownerEmail = oauth().readEmail(String(ownerAccountId)) || ''; } catch (_) { settings.ownerEmail = ''; }
    settings.ownerAccountId = String(ownerAccountId);
    for (const t of work) {
      try {
        const outcome = await pushTodo(t, prevById.get(String(t.id)) || null, settings, token, fetchImpl, operation);
        pending.delete(t);
        if (outcome === 'ok') {
          t.gcal_delivery = 'sent';
          delete t.gcal_clear_location;
        }
        else if (!t.gcal_event_id) delete t.gcal_delivery;
        report(t, outcome === 'skip' ? 'push_skipped' : 'push_success', outcome === 'skip' ? (t.done ? 'completed' : 'series_unchanged') : outcome);
        if (outcome === 'ok') result.pushed++;
        if (outcome === 'deleted') result.deleted++;
      } catch (e) {
        result.failed++;
        if (e.googleStatus === 401) tokenCache.delete(String(ownerAccountId));
        if (result.error) report(t, 'push_failed', [e.googleStatus, e.googleReason, e.googleMessage || e.message].join(' '));
        if (!result.error) {
          result.error = { status: e.googleStatus ?? null, reason: e.googleReason || e.message || '', message: e.googleMessage || '' };
          // ۱۴۰۵/۰۹/۲۰: متن کامل خطای گوگل در پنل مدیر (جزئیات کاربر ← اتصال گوگل) دیده شود
          try {
            require('./googleOauthEvents').recordGoogleOauthEvent({
              accountId: String(ownerAccountId), service: 'calendar', event: 'push_failed',
              reason: `todo=${t.id} · ${operation} · ${requestId || ''} · ${e.googleStatus ?? ''} ${e.googleReason || e.message || ''} ${e.googleMessage || ''} · tz=${settings.timeZone} cal=${settings.calendarId} date=${t.date_jalali} time=${t.time || ''} · ${(e.attempts || []).join(' | ')} · body=${e.sentBody || ''}`,
            });
          } catch (_) {}
        }
        logger.warn('team_gcal_push_failed', { requestId, owner: ownerAccountId, todo: t.id, error: e.message, detail: e.detail || '', reason: e.googleReason || '', message: e.googleMessage || '' });
      }
    }
    for (const t of removed) {
      try {
        await deleteEvent(t.gcal_event_id, t.gcal_calendar_id || settings.calendarId, token, fetchImpl);
        report(t, 'push_success', 'deleted');
        result.deleted++;
      } catch (e) {
        report(t, 'push_failed', e.message);
        result.failed++;
        logger.warn('team_gcal_delete_failed', { requestId, owner: ownerAccountId, todo: t.id, error: e.message });
      }
    }
  } catch (e) {
    logger.warn('team_gcal_sync_error', { requestId, owner: ownerAccountId, error: e.message });
    result.skipped = 'internal_error';
  } finally {
    if (result.skipped !== 'none') {
      for (const t of deletedIds || []) report({ id: t }, 'push_skipped', result.skipped);
    }
    for (const t of pending) {
      t.gcal_delivery = 'pending';
      if (result.skipped !== 'none') report(t, 'push_skipped', result.skipped);
    }
  }
  return result;
}

module.exports = {
  syncTeamTodosToOwnerCalendar,
  withExplicitTimes,
  forPatch,
  buildEventBody,
  recurrenceRule,
  seriesSig,
  ownerCalendarSettings,
  restoreServerGcalFields,
  _tokenCache: tokenCache,
  _setOauthForTest(o) { gcalOauth = o; },
};
