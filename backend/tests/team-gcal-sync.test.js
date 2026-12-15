// ۱۴۰۵/۰۹/۱۶: کار ساخته‌شده توسط هم‌تیمی با اتصال گوگلِ صاحب حساب در تقویم او ثبت می‌شود.
const test = require('node:test');
const assert = require('node:assert/strict');
const sync = require('../utils/teamGcalSync');

function fakeOauth({ connected = true, email = 'owner@gmail.com' } = {}) {
  return {
    readStatus: () => ({ connected }),
    refreshAccess: async () => ({ access_token: 'owner-token', expires_in: 3600 }),
    readEmail: () => email,
  };
}

function fakeGoogle() {
  const calls = [];
  let n = 0;
  const fetchImpl = async (url, opts) => {
    calls.push({ url, method: opts.method, body: opts.body ? JSON.parse(opts.body) : null, auth: opts.headers.Authorization });
    if (opts.method === 'DELETE') return { ok: true, status: 204, json: async () => ({}) };
    const id = opts.method === 'POST' ? 'ev' + (++n) : decodeURIComponent(url.split('/events/')[1]);
    return { ok: true, status: 200, json: async () => ({ id, updated: '2026-12-07T10:00:00Z' }) };
  };
  return { calls, fetchImpl };
}

const ownerData = { _gcal_enabled: true, _gcal_calendar_id: 'primary', meta: { timezone: 'Asia/Tehran' } };

test.beforeEach(() => { sync._tokenCache.clear(); sync._setOauthForTest(fakeOauth()); });

test('new staff todo with the Google tick is created in the owner calendar with the owner token', async () => {
  const g = fakeGoogle();
  const todo = { id: 501, title: 'تماس با مشتری', date_jalali: '1405/09/16', time: '10:30', duration_min: 45, sync_gcal: true, gcal_event_id: null, gcal_calendar_id: 'owner@gmail.com' };
  const r = await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData, previousTodos: [], nextTodos: [todo], touchedIds: [501], operation: 'create', fetchImpl: g.fetchImpl });
  assert.equal(r.pushed, 1);
  assert.equal(g.calls.length, 1);
  assert.equal(g.calls[0].method, 'POST');
  assert.equal(g.calls[0].auth, 'Bearer owner-token');
  assert.match(g.calls[0].url, /calendars\/primary\/events$/);
  assert.deepEqual(g.calls[0].body.start, { dateTime: '2026-12-07T10:30:00', timeZone: 'Asia/Tehran' });
  assert.deepEqual(g.calls[0].body.end, { dateTime: '2026-12-07T11:15:00', timeZone: 'Asia/Tehran' });
  assert.equal(todo.gcal_event_id, 'ev1');
  assert.equal(todo.gcal_calendar_id, 'primary');
});

test('nothing is sent when the owner has not connected Google Calendar', async () => {
  const g = fakeGoogle();
  const todo = { id: 1, title: 'x', date_jalali: '1405/09/16', sync_gcal: true };
  let r = await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData: { meta: {} }, nextTodos: [todo], fetchImpl: g.fetchImpl });
  assert.equal(r.skipped, 'owner_not_enabled');
  sync._setOauthForTest(fakeOauth({ connected: false }));
  r = await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData, nextTodos: [todo], fetchImpl: g.fetchImpl });
  assert.equal(r.skipped, 'owner_not_connected');
  assert.equal(g.calls.length, 0);
});

test('todo without the Google tick is not sent', async () => {
  const g = fakeGoogle();
  const r = await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData, nextTodos: [{ id: 2, title: 'x', date_jalali: '1405/09/16', sync_gcal: false }], fetchImpl: g.fetchImpl });
  assert.equal(r.pushed, 0);
  assert.equal(g.calls.length, 0);
});

test('staff edit with a stale copy patches the existing event instead of creating a duplicate', async () => {
  const g = fakeGoogle();
  const prev = { id: 3, title: 'قدیمی', date_jalali: '1405/09/16', sync_gcal: true, gcal_event_id: 'evX', gcal_calendar_id: 'primary' };
  const next = { id: 3, title: 'جدید', date_jalali: '1405/09/17', sync_gcal: true, gcal_event_id: null, gcal_calendar_id: 'owner@gmail.com' };
  const r = await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData, previousTodos: [prev], nextTodos: [next], touchedIds: [3], operation: 'edit', fetchImpl: g.fetchImpl });
  assert.equal(r.pushed, 1);
  assert.equal(g.calls[0].method, 'PATCH');
  assert.match(g.calls[0].url, /events\/evX$/);
  assert.deepEqual(g.calls[0].body.start, { dateTime: null, timeZone: null, date: '2026-12-08' });
  assert.equal(next.gcal_event_id, 'evX');
});

test('all-day event that gets a time is patched with date cleared (Google: Invalid start time)', async () => {
  const g = fakeGoogle();
  const prev = { id: 4, title: 'تست3', date_jalali: '1405/09/21', time: '', sync_gcal: true, gcal_event_id: 'evA', gcal_calendar_id: 'primary' };
  const next = { ...prev, time: '21:00', duration_min: 30 };
  const r = await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData: { ...ownerData, meta: { timezone: 'Asia/Dubai' } }, previousTodos: [prev], nextTodos: [next], touchedIds: [4], operation: 'edit', fetchImpl: g.fetchImpl });
  assert.equal(r.pushed, 1);
  assert.equal(g.calls[0].method, 'PATCH');
  assert.deepEqual(g.calls[0].body.start, { date: null, dateTime: '2026-12-12T21:00:00', timeZone: 'Asia/Dubai' });
  assert.deepEqual(g.calls[0].body.end, { date: null, dateTime: '2026-12-12T21:30:00', timeZone: 'Asia/Dubai' });
});

test('new events are posted without the null fields', async () => {
  const g = fakeGoogle();
  const next = { id: 5, title: 'x', date_jalali: '1405/09/21', time: '21:00', sync_gcal: true };
  await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData, previousTodos: [], nextTodos: [next], touchedIds: [5], fetchImpl: g.fetchImpl });
  assert.equal(g.calls[0].method, 'POST');
  assert.equal('date' in g.calls[0].body.start, false);
});

test('completing marks the event title; deleting removes the event', async () => {
  const g = fakeGoogle();
  const prev = { id: 4, title: 'کار', date_jalali: '1405/09/16', sync_gcal: true, gcal_event_id: 'ev4', gcal_calendar_id: 'primary' };
  const done = { ...prev, done: true };
  await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData, previousTodos: [prev], nextTodos: [done], touchedIds: [4], operation: 'complete', fetchImpl: g.fetchImpl });
  assert.equal(g.calls[0].body.summary, '✓ کار');
  await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData, previousTodos: [prev], nextTodos: [], deletedIds: [4], operation: 'delete', fetchImpl: g.fetchImpl });
  assert.equal(g.calls[1].method, 'DELETE');
  assert.match(g.calls[1].url, /events\/ev4$/);
});

test('repeating staff todo becomes a Google series; ticking a day does not move the series', async () => {
  const g = fakeGoogle();
  const t = { id: 6, title: 'هر روز', date_jalali: '1405/09/16', time: '08:00', repeat: 'daily', sync_gcal: true };
  await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData, nextTodos: [t], operation: 'create', fetchImpl: g.fetchImpl });
  assert.deepEqual(g.calls[0].body.recurrence, ['RRULE:FREQ=DAILY']);
  assert.equal(t.gcal_series_sig, 'daily||08:00|30');
  const prev = { ...t };
  const moved = { ...t, date_jalali: '1405/09/17' };
  await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData, previousTodos: [prev], nextTodos: [moved], operation: 'complete', fetchImpl: g.fetchImpl });
  assert.equal(g.calls.length, 1);
});

test('Google failure never throws and leaves the todo for the owner device to retry', async () => {
  const todo = { id: 7, title: 'x', date_jalali: '1405/09/16', sync_gcal: true };
  const r = await sync.syncTeamTodosToOwnerCalendar({
    ownerAccountId: 'u1', ownerData, nextTodos: [todo],
    fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'no' } }) }),
  });
  assert.equal(r.failed, 1);
  assert.equal(todo.gcal_event_id, undefined);
});

// ۱۴۰۵/۰۹/۲۰: نتیجه به هم‌تیمی برمی‌گردد و بی‌صدا رد نمی‌شود
test('todos/delta returns the owner-calendar result and the client explains a skip', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const data = fs.readFileSync(path.join(__dirname, '../routes/data.js'), 'utf8');
  assert.match(data, /gcal: gcalResult \?/);
  const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8');
  const start = app.indexOf('function _tpTeamGcalReport(');
  const body = app.slice(start, app.indexOf('\n}\n', start) + 2);
  const toasts = [];
  const store = {};
  const ctx = {
    showToast: (m, k) => toasts.push([m, k]), _tpLongToast: (m, k) => toasts.push([m, k]),
    sessionStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } }, Date,
  };
  vm.createContext(ctx);
  vm.runInContext(body, ctx);
  const todo = { sync_gcal: true, date_jalali: '1405/09/20' };
  ctx._tpTeamGcalReport({ pushed: 0, failed: 0, skipped: 'owner_not_connected' }, [todo]);
  assert.match(toasts[0][0], /وصل نکرده/);
  ctx._tpTeamGcalReport({ pushed: 0, failed: 0, skipped: 'owner_not_connected' }, [todo]);
  assert.equal(toasts.length, 1, 'same warning only once per day');
  ctx._tpTeamGcalReport({ pushed: 1, failed: 0, skipped: 'none' }, [todo]);
  assert.match(toasts[1][0], /ثبت شد/);
  ctx._tpTeamGcalReport({ pushed: 0, failed: 0, skipped: 'nothing' }, [{ sync_gcal: false }]);
  assert.equal(toasts.length, 2);
});

// ۱۴۰۵/۰۹/۲۰: «400 invalid · Invalid start time.» → همان زمان با offset صریح دوباره فرستاده می‌شود
test('when Google rejects the start time, the push retries with an explicit offset', async () => {
  const bodies = [];
  const mk = (ok, status, json) => ({ ok, status, json: async () => json, clone() { return mk(ok, status, json); } });
  const fetchImpl = async (url, opts) => {
    const b = JSON.parse(opts.body);
    bodies.push(b);
    if (!/[+-]\d\d:\d\d$|Z$/.test(b.start.dateTime)) return mk(false, 400, { error: { errors: [{ reason: 'invalid' }], message: 'Invalid start time.' } });
    return mk(true, 200, { id: 'evOK', updated: 'u' });
  };
  const todo = { id: 77, title: 'تست', date_jalali: '1405/09/21', time: '21:00', duration_min: 30, sync_gcal: true };
  const r = await sync.syncTeamTodosToOwnerCalendar({
    ownerAccountId: 'u1', ownerData: { _gcal_enabled: true, _gcal_calendar_id: 'f@gmail.com', meta: { timezone: 'Asia/Dubai' } },
    nextTodos: [todo], fetchImpl,
  });
  assert.equal(r.pushed, 1);
  assert.equal(todo.gcal_event_id, 'evOK');
  assert.equal(bodies[1].start.dateTime, '2026-12-12T21:00:00+04:00');
  assert.equal(bodies[1].end.dateTime, '2026-12-12T21:30:00+04:00');
});

// ۱۴۰۵/۰۹/۲۱: کاری که از تقویم اضافه‌ی صاحب حساب وارد شده، در همان تقویم ویرایش می‌شود (منتقل نمی‌شود)
test('a todo imported from an extra owner calendar is patched there, not moved', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push([opts.method, url]); return { ok: true, status: 200, json: async () => ({ id: 'evX', updated: 'u2' }), clone() { return this; }, headers: { get: () => null } }; };
  const prev = { id: 9, title: 'جلسه', date_jalali: '1405/09/25', time: '10:00', sync_gcal: true, gcal_event_id: 'evX', gcal_calendar_id: 'work@group.calendar.google.com', gcal_updated: 'u1' };
  const next = { ...prev, title: 'جلسه‌ی تیم' };
  const r = await sync.syncTeamTodosToOwnerCalendar({
    ownerAccountId: 'u1', ownerData: { _gcal_enabled: true, _gcal_calendar_id: 'f@gmail.com', _gcal_import_calendars: ['work@group.calendar.google.com'], meta: { timezone: 'Asia/Dubai' } },
    previousTodos: [prev], nextTodos: [next], fetchImpl,
  });
  assert.equal(r.pushed, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'PATCH');
  assert.match(calls[0][1], /work%40group\.calendar\.google\.com\/events\/evX/);
});

// ۱۴۰۵/۰۹/۲۴: تاریخ فرم در توضیح رویداد حساب میلادی، میلادی نوشته شود
test('form date field is written in Gregorian for a Gregorian owner account', async () => {
  const bodies = [];
  const fetchImpl = async (url, opts) => { bodies.push(JSON.parse(opts.body)); return { ok: true, status: 200, json: async () => ({ id: 'ev1', updated: 'u' }), clone() { return this; }, headers: { get: () => null } }; };
  const mk = () => ({ id: 31, title: 'مشتری دسامبر', date_jalali: '1405/09/27', time: '13:00', duration_min: 240, sync_gcal: true,
    form: { id: 'f', name: 'نوبت', fields: [{ id: 'd', label: 'تاریخ', type: 'date' }, { id: 'g', label: 'روز میلادی', type: 'date' }] },
    form_values: { d: '۱۴۰۵/۰۹/۲۷', g: '2026-12-18' } });
  const owner = cal => ({ _gcal_enabled: true, _gcal_calendar_id: 'f@gmail.com', meta: { timezone: 'Asia/Dubai', calendarType: cal } });
  await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData: owner('gregorian'), nextTodos: [mk()], fetchImpl });
  assert.match(bodies[0].description, /تاریخ: 2026-12-18/);
  assert.match(bodies[0].description, /روز میلادی: 2026-12-18/);
  await sync.syncTeamTodosToOwnerCalendar({ ownerAccountId: 'u1', ownerData: owner('jalali'), nextTodos: [mk()], fetchImpl });
  assert.match(bodies[1].description, /تاریخ: ۱۴۰۵\/۰۹\/۲۷/);
});
