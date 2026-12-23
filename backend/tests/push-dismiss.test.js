// کار روی یک دستگاه انجام شد: اعلانش روی دستگاه‌های دیگر بسته شود
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');
const { DatabaseSync } = require('node:sqlite');
const { iranTodayParts, gregorianToJalali } = require('../utils/pushDueIndex');
const { pushedItemFinished } = require('../utils/pushShown');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const jalali = offset => {
  const { gy, gm, gd } = iranTodayParts(new Date(Date.now() + offset * 86400000));
  return gregorianToJalali(gy, gm, gd).map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('/');
};

test('done, deleted, moved and next-occurrence tasks are finished; an open one is not', () => {
  const row = { kind: 'todo', item_id: '5', occurrence: '1405/10/01' };
  const todo = extra => ({ todos: [{ id: 5, scheduled_date: '1405/10/01', ...extra }] });
  assert.equal(pushedItemFinished(row, todo()), false);
  assert.equal(pushedItemFinished(row, todo({ done: true })), true);
  assert.equal(pushedItemFinished(row, todo({ scheduled_date: '1405/10/02', repeat: 'daily' })), true);
  assert.equal(pushedItemFinished(row, todo({ scheduled_date: '1405/09/28', repeat: 'daily' })), false);
  assert.equal(pushedItemFinished(row, { todos: [] }), true);
  assert.equal(pushedItemFinished(row, {}), false, 'داده‌ی ناقص یعنی نمی‌دانیم');
  const habit = { kind: 'habit', item_id: '2', occurrence: '1405/10/01' };
  const logs = date => ({ habits: [{ id: 2 }], habit_logs: [{ habit_id: 2, date, done: true }] });
  assert.equal(pushedItemFinished(habit, logs('1405/10/01')), true);
  assert.equal(pushedItemFinished(habit, logs('1405/09/30')), false);
});

test('the server closes it only on devices that showed it, once, and drops the snooze', async () => {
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
    'web-push': { setVapidDetails() {}, sendNotification: async (sub, body) => { sent.push({ to: sub.endpoint, ...JSON.parse(body) }); } },
    '../utils/vapid': { configureWebPush: () => true, readVapidKeys: () => ({}) },
    '../middleware/auth': (req, res, next) => next(),
  };
  const load = Module._load;
  Module._load = function (request, parent, ...rest) {
    if (parent?.filename?.endsWith(path.join('routes', 'reminders.js')) && fakes[request]) return fakes[request];
    return load.call(this, request, parent, ...rest);
  };
  try { delete require.cache[require.resolve('../routes/reminders')]; require('../routes/reminders'); } finally { Module._load = load; }

  const sub = (id, dismiss) => db.prepare("INSERT INTO push_subscriptions (id,account_id,endpoint,subscription,subscriber_user_id,scope,can_dismiss) VALUES (?,'o',?,?,'o','owner',?)")
    .run(id, `https://push/${id}`, JSON.stringify({ endpoint: `https://push/${id}` }), dismiss);
  sub('phone', 1); sub('old', 0);
  let version = 0;
  const save = todos => db.prepare("INSERT OR REPLACE INTO user_data VALUES ('o',?,?,'')").run(JSON.stringify({ todos }), `e${++version}`);
  const at = new Date(Date.now() + 3.5 * 3600000 + 60000);
  const todo = { id: 5, title: 'تماس', scheduled_date: jalali(at.getUTCDate() === new Date(Date.now() + 3.5 * 3600000).getUTCDate() ? 0 : 1),
    time: at.toISOString().slice(11, 16), remind_min: 5, owner_id: 'o' };
  save([todo]);
  await tick();
  assert.deepEqual(sent.map(s => [s.to, s.kind, s.scope]), [['https://push/phone', 'todo', 'o|default'], ['https://push/old', 'todo', 'o|default']]);
  assert.equal(sent[0].date, todo.scheduled_date);

  db.prepare('INSERT INTO push_snoozes (id,endpoint,payload,due_ms) VALUES (?,?,?,?)').run('s', 'https://push/phone', JSON.stringify({ tag: 'todo-5' }), Date.now() + 1000);
  sub('late', 1);
  sent.length = 0;
  save([{ ...todo, note: 'x' }]);
  await tick();
  assert.deepEqual(sent, [], 'کار باز بسته نمی‌شود');
  save([{ ...todo, done: true }]);
  await tick();
  assert.deepEqual(sent, [{ to: 'https://push/phone', kind: 'dismiss', tags: ['todo-5'], scope: 'o|default' }]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM push_snoozes').get().n, 0);
  save([{ ...todo, done: true, note: 'y' }]);
  await tick();
  assert.equal(sent.length, 1);
});

function worker(userAgent, visible = false) {
  let shown = [];
  const handlers = {};
  const timers = [];
  const self = {
    location: { origin: 'https://teampulse.ir', href: 'https://teampulse.ir/sw.js' },
    navigator: { userAgent },
    addEventListener: (type, run) => { handlers[type] = run; },
    clients: { matchAll: async () => (visible ? [{ visibilityState: 'visible', focused: true, postMessage() {} }] : []) },
    registration: {
      getNotifications: async ({ tag } = {}) => shown.filter(n => !tag || n.tag === tag),
      showNotification: async (title, options) => {
        shown = shown.filter(n => n.tag !== options.tag);
        const n = { title, ...options, close() { shown = shown.filter(x => x !== n); } };
        shown.push(n);
      },
    },
  };
  vm.runInContext(read('sw.js'), vm.createContext({ self, URL, console, caches: {}, fetch: async () => {}, Response, setTimeout: run => { timers.push(run); return 0; }, clearTimeout() {} }));
  const push = async data => { let work; handlers.push({ data: { json: () => data }, waitUntil: p => { work = p; } }); await work; };
  return { push, titles: () => shown.map(n => n.title), bodies: () => shown.map(n => n.body), flush: async () => { timers.splice(0).forEach(run => run()); await new Promise(setImmediate); } };
}
const reminder = (id, time = '10:00') => ({ kind: 'todo', title: `📋 کار ${id}`, body: `ساعت ${time}`, tag: `todo-${id}`, todoId: id, date: '1405/10/01', scope: 'o|default' });
const dismiss = (...ids) => ({ kind: 'dismiss', tags: ids.map(id => `todo-${id}`), scope: 'o|default' });
const PHONE = 'Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile';

test('the phone closes only the finished task and leaves nothing behind', async () => {
  const phone = worker(PHONE);
  await phone.push(reminder(1));
  await phone.push(reminder(2, '11:00'));
  await phone.push(dismiss(1));
  assert.deepEqual(phone.titles(), ['📋 کار 2 — ۱۱:۰۰']);
  await phone.push({ ...dismiss(2), scope: 'o|acc_other01' });
  assert.equal(phone.titles().length, 1, 'کار هم‌شماره‌ی فضای کاری دیگر');
  await phone.push(dismiss(2));
  assert.deepEqual(phone.titles(), ['✅ انجام شد']);
  await phone.flush();
  assert.deepEqual(phone.titles(), []);
});

test('a grouped reminder loses only the finished task', async () => {
  const phone = worker(PHONE);
  for (const id of [1, 2, 3]) await phone.push(reminder(id));
  assert.deepEqual(phone.titles(), ['📋 ۳ کار — ۱۰:۰۰']);
  await phone.push(dismiss(2));
  assert.deepEqual(phone.titles(), ['📋 ۲ کار — ۱۰:۰۰']);
  assert.deepEqual(phone.bodies(), ['• کار 1\n• کار 3']);
  await phone.push(dismiss(1, 3));
  await phone.flush();
  assert.deepEqual(phone.titles(), []);
});

test('nothing extra pops up on a computer or while the app is open', async () => {
  for (const device of [worker('Mozilla/5.0 (Windows NT 10.0) Chrome/140'), worker(PHONE, true)]) {
    await device.push(reminder(1));
    await device.push(dismiss(1));
    assert.deepEqual(device.titles(), []);
  }
});

test('the open app closes its own finished reminders by workspace and day', async () => {
  const app = read('app.js');
  const cut = app.slice(app.indexOf('function _tpNotificationScope('), app.indexOf('function _showTodoReminder('));
  const posted = [];
  const n = (tag, data) => ({ tag, data: { scope: 'o|default', date: '1405/10/01', ...data } });
  const list = [n('todo-1', { kind: 'todo', todoId: 1 }), n('todo-2', { kind: 'todo', todoId: 2 }), n('todo-3', { kind: 'todo', todoId: 3 }),
    n('todo-1', { kind: 'todo', todoId: 1, scope: 'o|acc_other01' }), n('todo-9', { kind: 'todo', todoId: 9 }), n('habit-4', { kind: 'habit' }),
    { tag: 'todo-group-x', data: { kind: 'todo-group', items: [{ todoId: 6, date: '1405/10/01', scope: 'o|default' }, { todoId: 2, scope: 'o|default' }] } }];
  const reg = { active: { postMessage: m => posted.push(m) }, getNotifications: async () => list };
  const context = vm.createContext({
    navigator: { serviceWorker: { getRegistration: async () => reg } }, window: { Notification: 1 }, Notification: { permission: 'granted' },
    _sbSession: { token: 't' }, _sbUser: { id: 'o' }, _pushSubscriptionContext: () => ({ workspaceId: 'default' }),
    _jalaliKey: v => Number(String(v || '').replace(/\D/g, '')),
    _db: { todos: [{ id: 1, done: true }, { id: 2, date_jalali: '1405/10/01' }, { id: 3, date_jalali: '1405/10/02', repeat: 'daily' }, { id: 6, archived: true }], habit_logs: [{ habit_id: 4, date: '1405/10/01', done: true }] },
  });
  vm.runInContext(cut, context);
  await context._tpCloseDoneNotifications();
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), [{ type: 'DISMISS_NOTIFICATIONS', tags: ['todo-1', 'todo-3', 'habit-4', 'todo-6'], scope: 'o|default' }]);
});
