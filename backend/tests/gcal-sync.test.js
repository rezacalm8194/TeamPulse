// Google Calendar two-way sync: runs the shipped _gcal object against an
// in-memory fake of the Calendar API. Run with TZ=Asia/Tehran.
process.env.TZ = 'Asia/Tehran';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8');
const todosSource = fs.readFileSync(path.join(__dirname, '../../app-todos.js'), 'utf8');

function fn(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}

const gcalStart = source.indexOf('const _gcal = {');
const helpersStart = source.indexOf('\n// ── Google Calendar sync helpers');
const helpersEnd = source.indexOf('\nfunction _consumeStoredGcalOAuthResult() {');
assert.ok(gcalStart > 0 && helpersStart > gcalStart && helpersEnd > helpersStart);

const TODAY = '۱۴۰۵/۰۹/۰۸'; // 2026-11-29

// ── fake Google Calendar ─────────────────────────────────────────────────────
function fakeGoogle() {
  const events = new Map(); // id -> event (masters, singles, exceptions)
  let seq = 0;
  let stamp = 0;
  const g = { events, calls: [], offline: false };
  const tehranDate = iso => {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
    return p; // YYYY-MM-DD
  };
  const datePart = ev => (ev.start.date || ev.start.dateTime).slice(0, 10);
  const addDay = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const codes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  function instancesOf(master) {
    const rule = {};
    String(master.recurrence[0]).replace(/^RRULE:/, '').split(';').forEach(kv => { const [k, v] = kv.split('='); rule[k] = v; });
    const interval = Number(rule.INTERVAL || 1);
    const byday = rule.BYDAY ? rule.BYDAY.split(',') : null;
    let until = null;
    if (rule.UNTIL) {
      until = rule.UNTIL.length === 8
        ? `${rule.UNTIL.slice(0, 4)}-${rule.UNTIL.slice(4, 6)}-${rule.UNTIL.slice(6, 8)}`
        : tehranDate(`${rule.UNTIL.slice(0, 4)}-${rule.UNTIL.slice(4, 6)}-${rule.UNTIL.slice(6, 8)}T${rule.UNTIL.slice(9, 11)}:${rule.UNTIL.slice(11, 13)}:${rule.UNTIL.slice(13, 15)}Z`);
    }
    const start = datePart(master);
    const out = [];
    for (let i = 0; i < 800; i++) {
      const d = addDay(start, i);
      if (until && d > until) break;
      const wd = new Date(d + 'T00:00:00Z').getUTCDay();
      let hit;
      if (rule.FREQ === 'DAILY') hit = i % interval === 0;
      else if (byday) hit = byday.includes(codes[wd]);
      else hit = i % (7 * interval) === 0;
      if (!hit) continue;
      const id = master.id + '_' + d.replace(/-/g, '');
      const exc = events.get(id);
      if (exc && exc.status === 'cancelled') continue;
      const time = master.start.dateTime ? master.start.dateTime.slice(10) : null;
      out.push(exc || {
        id, recurringEventId: master.id, summary: master.summary, status: 'confirmed',
        start: time ? { dateTime: d + time, timeZone: master.start.timeZone } : { date: d },
        end: time ? { dateTime: d + master.end.dateTime.slice(10), timeZone: master.end.timeZone } : { date: addDay(d, 1) },
      });
    }
    return out;
  }
  g.instancesOf = instancesOf;
  const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, clone() { return this; } });
  g.fetch = async (url, opts = {}) => {
    if (g.offline) throw new TypeError('Failed to fetch');
    const u = new URL(url);
    const method = opts.method || 'GET';
    g.calls.push(method + ' ' + u.pathname);
    const m = u.pathname.match(/\/calendars\/([^/]+)\/events(?:\/([^/]+))?(\/instances)?$/);
    if (!m) return json(404, {});
    const id = m[2] ? decodeURIComponent(m[2]) : null;
    const body = opts.body ? JSON.parse(opts.body) : null;
    if (m[3]) {
      const master = events.get(id);
      if (!master) return json(404, {});
      const from = tehranDate(u.searchParams.get('timeMin'));
      const to = u.searchParams.get('timeMax') ? tehranDate(u.searchParams.get('timeMax')) : '9999-12-31';
      return json(200, { items: instancesOf(master).filter(x => datePart(x) >= from && datePart(x) < to) });
    }
    if (method === 'GET' && !id) {
      return json(200, { items: [...events.values()].filter(e => e.status !== 'cancelled') });
    }
    if (method === 'POST') {
      const ev = { ...body, id: 'ev' + (++seq), status: 'confirmed', updated: 'u' + (++stamp), htmlLink: 'https://calendar.google.com/e/' + seq };
      events.set(ev.id, ev);
      return json(200, ev);
    }
    if (method === 'PATCH') {
      let ev = events.get(id);
      if (!ev) {
        // patching a not-yet-materialized instance creates an exception
        const base = id.replace(/_\d{8}$/, '');
        const master = events.get(base);
        const inst = master && instancesOf(master).find(x => x.id === id);
        if (!inst) return json(404, {});
        ev = { ...inst };
      }
      if (ev.status === 'cancelled') return json(410, {});
      Object.assign(ev, body, { updated: 'u' + (++stamp) });
      events.set(id, ev);
      return json(200, ev);
    }
    if (method === 'DELETE') {
      const ev = events.get(id);
      if (ev) { ev.status = 'cancelled'; return json(204, {}); }
      const base = id.replace(/_\d{8}$/, '');
      if (events.get(base)) { events.set(id, { id, recurringEventId: base, status: 'cancelled' }); return json(204, {}); }
      return json(404, {});
    }
    return json(400, {});
  };
  return g;
}

function setup() {
  const google = fakeGoogle();
  const store = new Map();
  let nextId = 100;
  const ctx = {
    console, URL, URLSearchParams, Intl, Date, JSON, Math, Promise, Set, Map, Number, String, Array, Object, RegExp, Error, TypeError,
    window: { _activeDBKey: 'k', addEventListener() {} },
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
    },
    document: { getElementById: () => null },
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    fetch: (...a) => google.fetch(...a),
    toasts: [],
    showToast: (m, k) => ctx.toasts.push([m, k]),
    _save: () => {}, _syncToServer: () => {}, renderTodoList: () => {}, _todosInit: () => {},
    _refreshTodoGcalCheckboxes: () => {}, _teamAccessSession: () => null,
    currentPage: '', fa: x => String(x),
    _allocateTodoId: () => ++nextId,
    _rememberDeletedTodos: () => {},
    _todayJalaliStr: () => TODAY,
    APP_GOOGLE_CLIENT_ID: 'test-client',
    _db: { todos: [], _gcal_calendars: [{ id: 'me@x.com', primary: true, summary: 'me@x.com', accessRole: 'owner' }], _gcal_calendar_id: 'me@x.com', _gcal_enabled: true },
  };
  vm.createContext(ctx);
  Object.assign(ctx, { _googleOauthAccountId: () => 'acc', _sbUser: null, _tpForgetGoogleState: () => {}, _refreshTodoCalendarDelivery: () => {} });
  const names = ['_tpGoogleAccountChanged', 'div', 'mod', 'gregorianToJalali', 'jalaliToGregorian', '_jalaliParse', '_jalaliKey', '_formatJalali',
    '_appTimeZone', '_timeZoneParts', '_zonedWallTimeToLocalDate', '_jalaliFromInstant', '_jalaliToday',
    '_todoScheduledDate', '_isTodoRecurring', '_todoDurationMinutes'];
  const code = names.map(fn).join('\n') + '\n' +
    source.slice(gcalStart, helpersStart).replace('const _gcal = {', 'var _gcal = {') + '\n' +
    source.slice(helpersStart, helpersEnd) + '\nglobalThis._gcal = _gcal;';
  vm.runInContext(code, ctx);
  const gcal = ctx._gcal;
  gcal.enabled = true;
  gcal.backgroundToken = async () => 'tok';
  return { ctx, gcal, google, db: ctx._db };
}

const todo = (over = {}) => ({
  id: over.id ?? 1, title: 'جلسه', note: '', date_jalali: TODAY, scheduled_date: TODAY, time: '10:00',
  duration_min: 60, repeat: 'none', weekdays: '', sync_gcal: true, gcal_event_id: null, done: false, archived: false, ...over,
});

// ── helpers ──────────────────────────────────────────────────────────────────
test('repeat rules map both ways and Jalali-only rules stay single events', () => {
  const { ctx } = setup();
  assert.equal(ctx._gcalRecurrenceRule({ repeat: 'daily' }), 'RRULE:FREQ=DAILY');
  assert.equal(ctx._gcalRecurrenceRule({ repeat: 'every2days' }), 'RRULE:FREQ=DAILY;INTERVAL=2');
  assert.equal(ctx._gcalRecurrenceRule({ repeat: 'custom_weekdays', weekdays: 'mon,sat' }), 'RRULE:FREQ=WEEKLY;BYDAY=SA,MO');
  assert.equal(ctx._gcalRecurrenceRule({ repeat: 'monthly' }), null);
  assert.equal(ctx._gcalRecurrenceRule({ repeat: 'yearly' }), null);
  const ev = { start: { date: '2026-11-28' } }; // Saturday
  assert.deepEqual({ ...ctx._gcalRepeatFromRule(['RRULE:FREQ=WEEKLY;BYDAY=SA'], ev) }, { repeat: 'weekly', weekdays: '' });
  assert.deepEqual({ ...ctx._gcalRepeatFromRule(['RRULE:FREQ=WEEKLY;BYDAY=MO,SA;WKST=SU'], ev) }, { repeat: 'custom_weekdays', weekdays: 'sat,mon' });
  assert.deepEqual({ ...ctx._gcalRepeatFromRule(['RRULE:FREQ=DAILY;INTERVAL=2'], ev) }, { repeat: 'every2days', weekdays: '' });
  assert.equal(ctx._gcalRepeatFromRule(['RRULE:FREQ=MONTHLY;BYMONTHDAY=5'], ev), null);
  assert.equal(ctx._gcalRepeatFromRule(['RRULE:FREQ=WEEKLY;INTERVAL=2'], ev), null);
});

test('the Google link is never stacked in the note', () => {
  const { ctx } = setup();
  const link = 'https://calendar.google.com/e/1';
  const once = ctx._gcalNoteWithLink('متن', link);
  const twice = ctx._gcalNoteWithLink(ctx._gcalCleanNote(once), link);
  assert.equal(twice, once);
  assert.equal(ctx._gcalNoteWithLink(once, link), once);
  assert.equal(ctx._gcalCleanNote(once), 'متن');
});

test('UNTIL ends a series on the day before', () => {
  const { ctx } = setup();
  assert.equal(ctx._gcalUntil(TODAY, true), '20261128');
  assert.equal(ctx._gcalUntil(TODAY, false, 'Asia/Tehran'), '20261128T202959Z');
});

// ── outbox ───────────────────────────────────────────────────────────────────
test('a todo saved offline reaches Google when the connection returns', async () => {
  const { gcal, google, db } = setup();
  const t = todo();
  db.todos.push(t);
  google.offline = true;
  gcal.upsertEvent(t);
  const r1 = await gcal.flushQueue();
  assert.equal(r1.left, 1);
  assert.equal(t.gcal_event_id, null);
  google.offline = false;
  const r2 = await gcal.flushQueue();
  assert.equal(r2.left, 0);
  assert.ok(t.gcal_event_id);
  const ev = google.events.get(t.gcal_event_id);
  assert.equal(ev.summary, 'جلسه');
  assert.equal(ev.start.dateTime, '2026-11-29T10:00:00');
  assert.equal(ev.end.dateTime, '2026-11-29T11:00:00');
});

test('ticking a single todo puts ✓ in Google, unticking removes it', async () => {
  const { gcal, google, db } = setup();
  const t = todo();
  db.todos.push(t);
  gcal.upsertEvent(t);
  await gcal.flushQueue();
  t.done = true;
  gcal.onTodoStateChanged(t);
  await gcal.flushQueue();
  assert.equal(google.events.get(t.gcal_event_id).summary, '✓ جلسه');
  t.done = false;
  gcal.onTodoStateChanged(t);
  await gcal.flushQueue();
  assert.equal(google.events.get(t.gcal_event_id).summary, 'جلسه');
});

test('an event id still used by a todo is never deleted', async () => {
  const { gcal, google, db } = setup();
  const t = todo();
  db.todos.push(t);
  gcal.upsertEvent(t);
  await gcal.flushQueue();
  gcal.deleteEvent(t.gcal_event_id);
  await gcal.flushQueue();
  assert.equal(google.events.get(t.gcal_event_id).status, 'confirmed');
  const id = t.gcal_event_id;
  db.todos = [];
  gcal.deleteEvent(id);
  await gcal.flushQueue();
  assert.equal(google.events.get(id).status, 'cancelled');
});

// ── repeating todos ──────────────────────────────────────────────────────────
test('a repeating todo becomes one Google series and a tick marks only that day', async () => {
  const { gcal, google, db } = setup();
  const t = todo({ repeat: 'daily' });
  db.todos.push(t);
  gcal.upsertEvent(t);
  await gcal.flushQueue();
  const series = google.events.get(t.gcal_event_id);
  assert.deepEqual(series.recurrence, ['RRULE:FREQ=DAILY']);
  // tick today: closed day record + template moves to tomorrow
  const record = { ...t, id: 2, repeat: 'none', done: true, archived: true, _snapshot: true, _occurrence: true, recurrence_parent_id: 1 };
  gcal.onOccurrenceCreated(t, record, 'completed');
  db.todos.push(record);
  t.date_jalali = t.scheduled_date = '۱۴۰۵/۰۹/۰۹';
  await gcal.flushQueue();
  assert.equal(record.gcal_event_id, null);
  assert.equal(record.gcal_instance_of, series.id);
  const today = google.instancesOf(series).find(x => x.id.endsWith('_20261129'));
  const tomorrow = google.instancesOf(series).find(x => x.id.endsWith('_20261130'));
  assert.equal(today.summary, '✓ جلسه');
  assert.equal(tomorrow.summary, 'جلسه');
  assert.equal(t.gcal_event_id, series.id, 'aligned next day keeps the same series');
  // undo the tick
  gcal.onOccurrenceUndone(record, t);
  await gcal.flushQueue();
  assert.equal(google.instancesOf(series).find(x => x.id.endsWith('_20261129')).summary, 'جلسه');
});

test('a late weekly tick that shifts the weekday splits the series, keeping the past', async () => {
  const { gcal, google, db } = setup();
  const t = todo({ repeat: 'weekly', date_jalali: '۱۴۰۵/۰۹/۰۱', scheduled_date: '۱۴۰۵/۰۹/۰۱' }); // 2026-11-22
  db.todos.push(t);
  gcal.upsertEvent(t);
  await gcal.flushQueue();
  const oldId = t.gcal_event_id;
  const record = { ...t, id: 2, repeat: 'none', done: true, archived: true, _snapshot: true, _occurrence: true, recurrence_parent_id: 1 };
  gcal.onOccurrenceCreated(t, record, 'late_completed');
  db.todos.push(record);
  t.date_jalali = t.scheduled_date = '۱۴۰۵/۰۹/۱۰'; // a Tuesday: not on the old weekday
  await gcal.flushQueue();
  assert.notEqual(t.gcal_event_id, oldId, 'new series from the new day');
  assert.match(google.events.get(oldId).recurrence[0], /UNTIL=20261130T/);
  const past = google.instancesOf(google.events.get(oldId));
  assert.equal(past.length, 2);
  assert.equal(past[0].summary, '✓ جلسه');
  const fresh = google.events.get(t.gcal_event_id);
  assert.equal(fresh.start.dateTime, '2026-12-01T10:00:00');
});

test('a Jalali monthly todo: the closed day keeps its ✓ event, the next day gets a new one', async () => {
  const { gcal, google, db } = setup();
  const t = todo({ repeat: 'monthly' });
  db.todos.push(t);
  gcal.upsertEvent(t);
  await gcal.flushQueue();
  const first = t.gcal_event_id;
  assert.equal(google.events.get(first).recurrence, undefined);
  const record = { ...t, id: 2, repeat: 'none', done: true, archived: true, _snapshot: true, _occurrence: true, recurrence_parent_id: 1 };
  gcal.onOccurrenceCreated(t, record, 'completed');
  db.todos.push(record);
  t.date_jalali = t.scheduled_date = '۱۴۰۵/۱۰/۰۸';
  await gcal.flushQueue();
  assert.equal(record.gcal_event_id, first);
  assert.equal(google.events.get(first).summary, '✓ جلسه');
  assert.notEqual(t.gcal_event_id, first);
  assert.equal(google.events.get(t.gcal_event_id).start.dateTime, '2026-12-29T10:00:00');
});

test('changing the time of a series keeps old days at the old time', async () => {
  const { gcal, google, db } = setup();
  const t = todo({ repeat: 'daily', date_jalali: '۱۴۰۵/۰۹/۰۶', scheduled_date: '۱۴۰۵/۰۹/۰۶' });
  db.todos.push(t);
  gcal.upsertEvent(t);
  await gcal.flushQueue();
  const oldId = t.gcal_event_id;
  t.date_jalali = t.scheduled_date = TODAY;
  t.time = '18:00';
  gcal.upsertEvent(t);
  await gcal.flushQueue();
  assert.notEqual(t.gcal_event_id, oldId);
  assert.equal(google.instancesOf(google.events.get(oldId)).length, 2); // 27 and 28 Nov
  assert.equal(google.events.get(t.gcal_event_id).start.dateTime, '2026-11-29T18:00:00');
});

test('renaming a series keeps its start and does not touch Google’s own rule', async () => {
  const { gcal, google, db } = setup();
  const t = todo({ repeat: 'daily', date_jalali: '۱۴۰۵/۰۹/۰۶', scheduled_date: '۱۴۰۵/۰۹/۰۶' });
  db.todos.push(t);
  gcal.upsertEvent(t);
  await gcal.flushQueue();
  const id = t.gcal_event_id;
  google.events.get(id).recurrence = ['RRULE:FREQ=DAILY;COUNT=50'];
  t.date_jalali = t.scheduled_date = TODAY;
  t.title = 'جلسه جدید';
  gcal.upsertEvent(t);
  await gcal.flushQueue();
  assert.equal(t.gcal_event_id, id);
  const ev = google.events.get(id);
  assert.equal(ev.summary, 'جلسه جدید');
  assert.equal(ev.start.dateTime, '2026-11-27T10:00:00');
  assert.deepEqual(ev.recurrence, ['RRULE:FREQ=DAILY;COUNT=50']);
});

// ── import ───────────────────────────────────────────────────────────────────
test('import: a repeating Google event arrives once, with its rule and next day', async () => {
  const { gcal, google, db } = setup();
  google.events.set('g1', {
    id: 'g1', summary: 'ورزش', status: 'confirmed', updated: 'x1', htmlLink: 'https://calendar.google.com/e/g1',
    start: { dateTime: '2026-11-21T07:00:00', timeZone: 'Asia/Tehran' }, end: { dateTime: '2026-11-21T08:00:00', timeZone: 'Asia/Tehran' },
    recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=SA,MO'],
  });
  const r = await gcal.importEvents({ silent: true });
  assert.equal(r.created, 1);
  assert.equal(db.todos.length, 1);
  const t = db.todos[0];
  assert.equal(t.repeat, 'custom_weekdays');
  assert.equal(t.weekdays, 'sat,mon');
  assert.equal(t.date_jalali, '۱۴۰۵/۰۹/۰۹', 'next day = Monday 30 Nov');
  assert.equal(t.time, '07:00');
  const r2 = await gcal.importEvents({ silent: true });
  assert.equal(r2.created, 0);
  assert.equal(db.todos.length, 1);
});

test('import never overwrites a TeamPulse edit, but takes real Google changes', async () => {
  const { gcal, google, db } = setup();
  google.events.set('g2', {
    id: 'g2', summary: 'تماس', status: 'confirmed', updated: 'x1', htmlLink: 'https://calendar.google.com/e/g2',
    start: { dateTime: '2026-12-02T09:00:00', timeZone: 'Asia/Tehran' }, end: { dateTime: '2026-12-02T09:30:00', timeZone: 'Asia/Tehran' },
  });
  await gcal.importEvents({ silent: true });
  const t = db.todos[0];
  t.title = 'تماس با مشتری'; // edited locally, not sent (sync off for the test)
  t.sync_gcal = false;
  await gcal.importEvents({ silent: true });
  assert.equal(t.title, 'تماس با مشتری', 'Google unchanged → local edit stays');
  google.events.get('g2').summary = 'تماس فوری';
  google.events.get('g2').updated = 'x2';
  await gcal.importEvents({ silent: true });
  assert.equal(t.title, 'تماس فوری', 'Google changed → Google wins');
  assert.equal((t.note.match(/Google Calendar:/g) || []).length, 1);
});

test('import: deleted in Google → imported todo removed, TeamPulse todo unlinked', async () => {
  const { gcal, google, db } = setup();
  google.events.set('g3', {
    id: 'g3', summary: 'از گوگل', status: 'confirmed', updated: 'x1',
    start: { date: '2026-12-03' }, end: { date: '2026-12-04' },
  });
  await gcal.importEvents({ silent: true });
  const own = todo({ id: 50, title: 'از تیم‌پالس' });
  db.todos.push(own);
  gcal.upsertEvent(own);
  await gcal.flushQueue();
  assert.equal(db.todos.length, 2);
  google.events.get('g3').status = 'cancelled';
  google.events.get(own.gcal_event_id).status = 'cancelled';
  const r = await gcal.importEvents({ silent: true });
  assert.equal(r.removed, 2);
  assert.deepEqual(db.todos.map(x => x.id), [50]);
  assert.equal(own.gcal_event_id, null);
  assert.equal(own.sync_gcal, false);
});

test('import: an empty answer from Google does not wipe linked todos', async () => {
  const { gcal, google, db } = setup();
  for (let i = 0; i < 5; i++) {
    google.events.set('h' + i, { id: 'h' + i, summary: 'x' + i, status: 'confirmed', updated: 'x', start: { date: '2026-12-05' }, end: { date: '2026-12-06' } });
  }
  await gcal.importEvents({ silent: true });
  assert.equal(db.todos.length, 5);
  google.events.clear();
  await gcal.importEvents({ silent: true });
  assert.equal(db.todos.length, 5);
});

test('old per-day copies of a Google series are replaced by the series', async () => {
  const { gcal, google, db } = setup();
  google.events.set('g4', {
    id: 'g4', summary: 'کلاس', status: 'confirmed', updated: 'x1',
    start: { date: '2026-11-29' }, end: { date: '2026-11-30' }, recurrence: ['RRULE:FREQ=DAILY'],
  });
  // what the old import (singleEvents=true) left behind
  db.todos.push(todo({ id: 70, title: 'کلاس', time: '', source: 'google_calendar', gcal_event_id: 'g4_20261130', gcal_import_id: 'g4_20261130', gcal_calendar_id: 'me@x.com', date_jalali: '۱۴۰۵/۰۹/۰۹', scheduled_date: '۱۴۰۵/۰۹/۰۹' }));
  db.todos.push(todo({ id: 71, title: 'کلاس', time: '', source: 'google_calendar', done: true, archived: true, gcal_event_id: 'g4_20261129', gcal_import_id: 'g4_20261129', gcal_calendar_id: 'me@x.com' }));
  await gcal.importEvents({ silent: true });
  const ids = db.todos.map(x => x.id);
  assert.ok(!ids.includes(70), 'open per-day copy removed');
  assert.ok(ids.includes(71), 'done history kept');
  assert.equal(db.todos.filter(x => x.gcal_event_id === 'g4').length, 1);
});

test('the old shared-event-id bug is repaired once', async () => {
  const { gcal, db } = setup();
  db.todos.push(todo({ id: 1, repeat: 'weekly', gcal_event_id: 'old1', gcal_calendar_id: 'me@x.com' }));
  db.todos.push(todo({ id: 2, _snapshot: true, _occurrence: true, archived: true, done: true, gcal_event_id: 'old1' }));
  gcal._migrateOnce();
  assert.equal(db.todos[1].gcal_event_id, null);
  assert.ok(gcal._readQueue().some(j => j.k === 'upsert' && j.id === 1));
});

test('hooks are wired into the todo code', () => {
  assert.match(source, /_gcal\.onOccurrenceCreated\(t, record, status\)/);
  assert.match(source, /_gcal\.onTodoStateChanged\(todo\)/);
  assert.match(todosSource, /_gcal\.onOccurrenceUndone\(t, template\)/);
  assert.match(todosSource, /_gcal\.onOccurrenceDetached\(t, originalScheduledDate\)/);
});
