// اعلان «ساعت حرکت کن»: ۱۵ دقیقه پیش از حرکت، با ساعت منطقه زمانی حساب
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');
const { DatabaseSync } = require('node:sqlite');
const { computePushDueIndex, jalaliToZonedUTC, gregorianToJalali } = require('../utils/pushDueIndex');

const DAY = '۱۴۰۵/۱۰/۰۵'; // 2026-12-26
const todo = extra => ({ id: 5, title: 'آیشه', scheduled_date: DAY, time: '19:00', travel: { min: 105, from_label: 'محل ثابت', to_ll: [25.56, 55.55] }, ...extra });
const leaves = (t, now, extra = {}, options) => computePushDueIndex('o', { todos: [t], meta: { timezone: 'Asia/Dubai' }, ...extra }, new Date(now), new Set(), options)
  .items.filter(i => i.kind === 'todo-leave');

test('fires 15 minutes before leaving, in the account time zone', () => {
  const [item, ...rest] = leaves(todo(), '2026-12-26T06:00:00Z');
  assert.equal(rest.length, 0);
  assert.equal(new Date(item.dueMs).toISOString(), '2026-12-26T13:00:00.000Z'); // دبی ۱۷:۰۰؛ حرکت ۱۷:۱۵
  assert.deepEqual([item.payload.leave, item.payload.min, item.payload.to], ['17:15', 105, [25.56, 55.55]]);
  const at = meta => new Date(leaves(todo(), '2026-12-26T06:00:00Z', { meta })[0].dueMs).toISOString();
  assert.equal(at({ timezone: 'Asia/Tehran' }), '2026-12-26T13:30:00.000Z');
  assert.equal(at(undefined), '2026-12-26T13:30:00.000Z');
  assert.equal(at({ timezone: 'Not/AZone' }), '2026-12-26T13:30:00.000Z');
  assert.equal(jalaliToZonedUTC(DAY, '19:00', 'America/New_York').toISOString(), '2026-12-27T00:00:00.000Z');
});

test('only an open timed task with a travel time gets it', () => {
  const now = '2026-12-26T06:00:00Z';
  for (const extra of [{ done: true }, { archived: true }, { time: '' }, { travel: null }, { travel: { from: 'x' } }]) assert.equal(leaves(todo(extra), now).length, 0);
  // نوبت بعد از نیمه‌شب: حرکت شب قبل
  const [night] = leaves(todo({ time: '00:30' }), '2026-12-25T06:00:00Z');
  assert.deepEqual([night.payload.leave, new Date(night.dueMs).toISOString()], ['22:45', '2026-12-25T18:30:00.000Z']);
});

test('a new travel time gives a new alert; a late one is not sent after leaving', () => {
  const [a] = leaves(todo(), '2026-12-26T06:00:00Z');
  const [b] = leaves(todo({ travel: { min: 120 } }), '2026-12-26T06:00:00Z');
  assert.notEqual(a.deliveryKey, b.deliveryKey);
  const known = { knownKeys: new Set([a.deliveryKey]) };
  assert.equal(leaves(todo(), '2026-12-26T13:20:00Z', {}, known).length, 1);
  assert.equal(leaves(todo(), '2026-12-26T13:30:00Z', {}, known).length, 0);
});

test('the cron sends it once with a route link, and closes it when the task is done', async () => {
  const raw = new DatabaseSync(':memory:');
  const db = {
    prepare: sql => raw.prepare(sql), exec: sql => raw.exec(sql), pragma: () => [],
    transaction(run) { const tx = (...a) => { raw.exec('BEGIN'); try { const r = run(...a); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } }; tx.immediate = tx; return tx; },
  };
  db.exec("CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, is_active INTEGER DEFAULT 1, deleted_at TEXT); INSERT INTO accounts (id,email) VALUES ('o','o@x.test');"
    + 'CREATE TABLE user_data (account_id TEXT PRIMARY KEY, data TEXT, data_etag TEXT, updated_at TEXT)');
  const sent = [];
  let tick;
  const fakes = {
    '../config/database': db,
    'node-cron': { schedule: (_, run) => { tick = run; } },
    'web-push': { setVapidDetails() {}, sendNotification: async (sub, body, opts) => { sent.push({ ttl: opts?.TTL, ...JSON.parse(body) }); } },
    '../utils/vapid': { configureWebPush: () => true, readVapidKeys: () => ({}) },
    '../middleware/auth': (req, res, next) => next(),
  };
  const load = Module._load;
  Module._load = function (request, parent, ...rest) {
    if (parent?.filename?.endsWith(path.join('routes', 'reminders.js')) && fakes[request]) return fakes[request];
    return load.call(this, request, parent, ...rest);
  };
  try { delete require.cache[require.resolve('../routes/reminders')]; require('../routes/reminders'); } finally { Module._load = load; }
  db.prepare("INSERT INTO push_subscriptions (id,account_id,endpoint,subscription,subscriber_user_id,scope,can_dismiss) VALUES ('p','o','https://push/p','{}','o','owner',1)").run();
  // نوبتی که حرکتش (به وقت دبی) ۱۰ دقیقه‌ی دیگر است
  const wall = new Date(Date.now() + (4 * 60 + 10 + 105) * 60000);
  const date = gregorianToJalali(wall.getUTCFullYear(), wall.getUTCMonth() + 1, wall.getUTCDate()).map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('/');
  const t = todo({ scheduled_date: date, time: wall.toISOString().slice(11, 16), owner_id: 'o' });
  let version = 0;
  const save = todos => db.prepare("INSERT OR REPLACE INTO user_data VALUES ('o',?,?,'')").run(JSON.stringify({ todos, meta: { timezone: 'Asia/Dubai' } }), `e${++version}`);
  save([t]); await tick(); await tick();
  assert.equal(sent.length, 1);
  assert.match(sent[0].title, /^🚗 ساعت [۰-۹]{2}:[۰-۹]{2} حرکت کن$/);
  assert.match(sent[0].body, /^آیشه — [۰-۹:]{5} — ۱۰۵ دقیقه راه از محل ثابت$/);
  assert.deepEqual([sent[0].kind, sent[0].tag, sent[0].ttl], ['todo-leave', 'todo-leave-5', 1500]);
  assert.equal(sent[0].map, 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=25.56%2C55.55');
  save([{ ...t, done: true }]); await tick();
  assert.deepEqual([sent[1].kind, sent[1].tags], ['dismiss', ['todo-leave-5']]);
});

test('the button opens only a Google route; the notification itself opens the task', async () => {
  const handlers = {}; const opened = []; const posted = []; let shown;
  const client = { url: 'https://teampulse.ir/app', visibilityState: 'visible', focused: true, focus: async () => client, postMessage: m => posted.push(m) };
  const self = {
    location: { origin: 'https://teampulse.ir', href: 'https://teampulse.ir/sw.js' }, navigator: { userAgent: 'Android Mobile' },
    addEventListener: (type, run) => { handlers[type] = run; },
    clients: { matchAll: async () => [client], openWindow: async url => { opened.push(url); } },
    registration: { getNotifications: async () => [], showNotification: async (title, options) => { shown = { title, ...options, close() {} }; } },
  };
  const code = fs.readFileSync(path.join(__dirname, '../../sw.js'), 'utf8');
  vm.runInContext(code, vm.createContext({ self, clients: self.clients, URL, console, caches: {}, fetch: async () => {}, Response, setTimeout, clearTimeout }));
  const run = async (type, event) => { let work; handlers[type]({ ...event, waitUntil: p => { work = p; } }); await work; };
  const push = map => run('push', { data: { json: () => ({ kind: 'todo-leave', title: '🚗 ساعت ۱۷:۱۵ حرکت کن', body: 'آیشه', tag: 'todo-leave-5', todoId: 5, map }) } });
  const url = 'https://www.google.com/maps/dir/?api=1&destination=1,2';
  await push(url);
  assert.equal(shown.title, '🚗 ساعت ۱۷:۱۵ حرکت کن');
  assert.deepEqual(Array.from(shown.actions, a => a.action), ['map']);
  await run('notificationclick', { action: 'map', notification: shown });
  assert.deepEqual(opened, [url]);
  posted.length = 0;
  await run('notificationclick', { action: '', notification: shown });
  assert.deepEqual([posted[0].type, posted[0].todoId], ['TODO_NOTIFICATION_VIEW', '5']);
  await push('https://evil.example/');
  assert.equal(shown.actions.length, 0);
});
