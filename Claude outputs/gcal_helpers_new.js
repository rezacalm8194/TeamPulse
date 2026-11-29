
// ── Google Calendar sync helpers (pure; tested in gcal-sync.test.js) ─────────
const _GCAL_DAY_CODES = { sat: 'SA', sun: 'SU', mon: 'MO', tue: 'TU', wed: 'WE', thu: 'TH', fri: 'FR' };
const _GCAL_DAY_ORDER = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'];
const _GCAL_JS_DAY = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

function _gcalWeekdayList(weekdays) {
  const set = new Set(String(weekdays || '').split(',').map(s => s.trim().toLowerCase()).filter(d => _GCAL_DAY_CODES[d]));
  return _GCAL_DAY_ORDER.filter(d => set.has(d));
}

function _gcalJalaliToUtcDay(jalali) {
  const p = _jalaliParse(jalali);
  if (!p || p.length !== 3 || !p[0]) return null;
  const [gy, gm, gd] = jalaliToGregorian(p[0], p[1], p[2]);
  return Date.UTC(gy, gm - 1, gd);
}

function _gcalDayDiff(fromJalali, toJalali) {
  const a = _gcalJalaliToUtcDay(fromJalali);
  const b = _gcalJalaliToUtcDay(toJalali);
  if (a == null || b == null) return 0;
  return Math.round((b - a) / 86400000);
}

function _gcalJsWeekday(jalali) {
  const ms = _gcalJalaliToUtcDay(jalali);
  return ms == null ? -1 : new Date(ms).getUTCDay();
}

// TeamPulse repeat → Google RRULE. Jalali monthly/yearly have no Google
// equivalent, so those stay one event that moves to the next day.
function _gcalRecurrenceRule(t) {
  const repeat = t?.repeat || 'none';
  if (repeat === 'daily') return 'RRULE:FREQ=DAILY';
  if (repeat === 'every2days') return 'RRULE:FREQ=DAILY;INTERVAL=2';
  if (repeat === 'weekly') return 'RRULE:FREQ=WEEKLY';
  if (repeat === 'custom_weekdays') {
    const days = _gcalWeekdayList(t.weekdays);
    if (!days.length) return null;
    return 'RRULE:FREQ=WEEKLY;BYDAY=' + days.map(d => _GCAL_DAY_CODES[d]).join(',');
  }
  return null;
}

// What makes two versions of a series "the same schedule".
function _gcalSeriesSig(t) {
  const repeat = t?.repeat || 'none';
  const days = repeat === 'custom_weekdays' ? _gcalWeekdayList(t.weekdays).join(',') : '';
  const time = t?.time || '';
  const dur = time ? (Number(t.duration_min) || 30) : 0;
  return [repeat, days, time, dur].join('|');
}

function _gcalForgetSeries(t, asPatch = false) {
  if (!t) return t;
  t.gcal_series_start = null;
  t.gcal_series_sig = '';
  t.gcal_series_rrule = '';
  t.gcal_series_allday = false;
  return t;
}

// Is the todo's open day one of the series' days?
function _gcalSeriesAligned(t) {
  if (!t || !t.gcal_series_start || !t.date_jalali) return true;
  const diff = _gcalDayDiff(t.gcal_series_start, t.date_jalali);
  if (diff < 0) return false;
  const repeat = t.repeat || 'none';
  if (repeat === 'daily') return true;
  if (repeat === 'every2days') return diff % 2 === 0;
  if (repeat === 'weekly') return diff % 7 === 0;
  if (repeat === 'custom_weekdays') {
    const wd = _gcalJsWeekday(t.date_jalali);
    return _gcalWeekdayList(t.weekdays).some(d => _GCAL_JS_DAY[d] === wd);
  }
  return true;
}

// UNTIL value that ends a series on the day before `jalali`.
function _gcalUntil(jalali, allDay, timeZone) {
  const p = _jalaliParse(jalali);
  const [gy, gm, gd] = jalaliToGregorian(p[0], p[1], p[2]);
  const pad = n => String(n).padStart(2, '0');
  if (allDay) {
    const prev = new Date(Date.UTC(gy, gm - 1, gd - 1));
    return `${prev.getUTCFullYear()}${pad(prev.getUTCMonth() + 1)}${pad(prev.getUTCDate())}`;
  }
  const tz = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || _appTimeZone();
  const end = new Date(_zonedWallTimeToLocalDate(gy, gm, gd, 0, 0, 0, tz).getTime() - 1000);
  return `${end.getUTCFullYear()}${pad(end.getUTCMonth() + 1)}${pad(end.getUTCDate())}T${pad(end.getUTCHours())}${pad(end.getUTCMinutes())}${pad(end.getUTCSeconds())}Z`;
}

// [start, end) of a Jalali day in the given time zone, as ISO strings.
function _gcalDayBounds(jalali, timeZone) {
  const p = _jalaliParse(jalali);
  const [gy, gm, gd] = jalaliToGregorian(p[0], p[1], p[2]);
  const next = new Date(Date.UTC(gy, gm - 1, gd + 1));
  const tz = timeZone || _appTimeZone();
  return {
    from: _zonedWallTimeToLocalDate(gy, gm, gd, 0, 0, 0, tz).toISOString(),
    to: _zonedWallTimeToLocalDate(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, 0, 0, tz).toISOString(),
  };
}

// Google RRULE → TeamPulse repeat, or null when TeamPulse can't express it.
function _gcalRepeatFromRule(recurrence, ev) {
  const line = (Array.isArray(recurrence) ? recurrence : []).find(r => /^RRULE:/i.test(String(r)));
  if (!line) return null;
  const parts = {};
  String(line).replace(/^RRULE:/i, '').split(';').forEach(kv => {
    const [k, v] = kv.split('=');
    if (k) parts[k.toUpperCase()] = String(v || '').toUpperCase();
  });
  const interval = Number(parts.INTERVAL || 1) || 1;
  const extra = Object.keys(parts).filter(k => !['FREQ', 'INTERVAL', 'BYDAY', 'UNTIL', 'COUNT', 'WKST'].includes(k));
  if (extra.length) return null;
  if (parts.FREQ === 'DAILY' && !parts.BYDAY) {
    if (interval === 1) return { repeat: 'daily', weekdays: '' };
    if (interval === 2) return { repeat: 'every2days', weekdays: '' };
    return null;
  }
  if (parts.FREQ === 'WEEKLY' && interval === 1) {
    if (!parts.BYDAY) return { repeat: 'weekly', weekdays: '' };
    const codes = parts.BYDAY.split(',').filter(Boolean);
    if (codes.some(c => !/^(SA|SU|MO|TU|WE|TH|FR)$/.test(c))) return null;
    const names = _GCAL_DAY_ORDER.filter(d => codes.includes(_GCAL_DAY_CODES[d]));
    const startDay = _gcalEventStartWeekday(ev);
    if (names.length === 1 && startDay >= 0 && _GCAL_JS_DAY[names[0]] === startDay) return { repeat: 'weekly', weekdays: '' };
    return { repeat: 'custom_weekdays', weekdays: names.join(',') };
  }
  return null;
}

function _gcalEventStartWeekday(ev) {
  const raw = ev?.start?.date || ev?.start?.dateTime;
  if (!raw) return -1;
  if (ev.start.date) {
    const [y, m, d] = raw.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }
  const tz = ev.start.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || _appTimeZone();
  const p = _timeZoneParts(new Date(raw), tz);
  return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
}

function _gcalSeriesStartJalali(ev) {
  const raw = ev?.start?.date || ev?.start?.dateTime;
  if (!raw) return '';
  let y, m, d;
  if (ev.start.date) {
    [y, m, d] = raw.split('-').map(Number);
  } else {
    const tz = ev.start.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || _appTimeZone();
    const p = _timeZoneParts(new Date(raw), tz);
    y = p.year; m = p.month; d = p.day;
  }
  const [jy, jm, jd] = gregorianToJalali(y, m, d);
  return _formatJalali(jy, jm, jd);
}

const _GCAL_LINK_LINE = /^[ \t]*Google Calendar:[ \t]*https?:\/\/\S+[ \t]*$/gim;

function _gcalCleanNote(note) {
  return String(note || '').replace(_GCAL_LINK_LINE, '').replace(/\n{3,}/g, '\n\n').trim();
}

function _gcalNoteWithLink(description, link) {
  return [_gcalCleanNote(description), link ? `Google Calendar: ${link}` : ''].filter(Boolean).join('\n\n');
}

function _gcalStripDone(title) {
  return String(title || '').replace(/^\s*✓\s*/, '');
}

function _gcalDoneTitle(title) {
  return '✓ ' + _gcalStripDone(title);
}

function _jalaliKeyFromIso(iso) {
  const parts = _jalaliFromInstant(iso);
  return parts ? _jalaliKey(_formatJalali(...parts)) : 0;
}

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('online', () => {
    try { if (_gcal.enabled) _gcal.flushQueue().catch(() => {}); } catch (e) {}
  });
}
