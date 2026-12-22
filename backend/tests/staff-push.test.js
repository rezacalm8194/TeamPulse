// اعلان گوشی برای درخواست‌های پرسنل و امتیاز پایین مشتری
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const express = require('express');
const createStaffPush = require('../utils/staffPush');
const installGuide = require('../routes/staffGuide');
const createFeedbackRouter = require('../routes/feedback');

const read = name => fs.readFileSync(path.resolve(__dirname, '../..', name), 'utf8').replace(/\r\n/g, '\n');
const fnOf = (source, name) => source.match(new RegExp(`\\n(?:async )?function ${name}\\([\\s\\S]*?\\n}`))[0];
const reminders = read('backend/routes/reminders.js');
const isOwnerSubscription = new Function(`${fnOf(reminders, 'isOwnerSubscription')} return isOwnerSubscription;`)();

const STAFF = [{ id: 1, name: 'الف', lname: 'یک' }, { id: 2, name: 'ب' }, { id: 5, name: 'دستیار' }, { id: 6, name: 'رفته', is_active: false }];
const GRANTS = {
  'one@x.ir': { staffId: '1', permissions: ['todolist'] },
  'two@x.ir': { staffId: '2', permissions: ['todolist'] },
  'helper@x.ir': { staffId: '5', permissions: ['staff'] },
  'gone@x.ir': { staffId: '6', permissions: ['staff'] },
};
const settle = () => new Promise(resolve => setTimeout(resolve, 15));

function setup(t, { send, transport } = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY, email TEXT);
    INSERT INTO accounts VALUES('boss','boss@x.ir'),('one','one@x.ir'),('two','two@x.ir'),('helper','helper@x.ir'),('gone','gone@x.ir'),('revoked','revoked@x.ir');
    CREATE TABLE push_subscriptions(id TEXT PRIMARY KEY, account_id TEXT, endpoint TEXT, subscription TEXT, subscriber_user_id TEXT, subscriber_email TEXT, member_email TEXT, workspace_id TEXT, scope TEXT)`);
  const device = (id, user, { account = 'boss', workspace = 'default', endpoint = id } = {}) => {
    const email = `${user}@x.ir`;
    const team = user !== account;
    db.prepare('INSERT INTO push_subscriptions VALUES(?,?,?,?,?,?,?,?,?)').run(id, account, endpoint, '{}', user, email, team ? email : null, workspace, team ? 'team' : 'owner');
  };
  device('boss-phone', 'boss');
  device('one-phone', 'one');
  device('one-own-account', 'one', { account: 'one', endpoint: 'one-phone' });
  device('two-phone', 'two');
  device('helper-phone', 'helper');
  device('gone-phone', 'gone');
  device('revoked-phone', 'revoked');
  device('boss-other-shop', 'boss', { workspace: 'acc_two' });

  const sent = [];
  const deps = {
    db,
    canAccessWorkspace: (req, owner) => req.user.id === owner || !!GRANTS[req.user.email],
    getTeamGrant: (req, owner) => req.user.id === owner ? null : { email: req.user.email, ...GRANTS[req.user.email] },
  };
  const staffPush = createStaffPush({
    ...deps, loadStaff: async () => STAFF,
    transport: transport || (() => ({ isOwnerSubscription, send: send || (async (subs, title, body, options) => { if (subs.length) sent.push({ to: subs.map(s => s.id).sort(), title, body, ...options }); }) })),
  });
  const routes = {};
  installGuide(Object.fromEntries(['get', 'post', 'patch', 'delete'].map(m => [m, (p, auth, fn) => { routes[`${m} ${p}`] = fn; }])), {
    ...deps, staffPush, auth: null, resolveWorkspace: () => ({ workspaceId: 'default', storageKey: 'k' }),
    loadWorkspaceMetaAsync: async () => ({ serialized: JSON.stringify({ staff: STAFF }) }),
  });
  async function call(method, user, body, id) {
    let status = 200, out;
    const res = { set() {}, status(c) { status = c; return res; }, sendStatus(c) { status = c; }, json(v) { out = v; } };
    await routes[`${method} /api/staff/requests${id ? '/:id' : ''}`]({ user: { id: user, email: `${user}@x.ir` }, params: { id: String(id) }, query: { account_id: 'boss' }, body }, res, e => { throw e; });
    await settle();
    return { status, body: out };
  }
  return { db, sent, staffPush, call, device, deps };
}
const LEAVE = { kind: 'leave_hour', date_jalali: '1405/10/05', from_time: '10:00', to_time: '12:00', reason: 'وقت دکتر' };

test('a new request reaches the owner and permitted managers only, never the requester', async t => {
  const { sent, call } = setup(t);
  assert.equal((await call('post', 'one', LEAVE)).status, 201);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ['boss-phone', 'helper-phone'], 'no plain staff, ended or revoked manager, or other workspace');
  assert.deepEqual([sent[0].title, sent[0].url], ['📩 درخواست جدید از الف یک', '/app#staff']);
  assert.equal(sent[0].body, 'مرخصی ساعتی · ۱۴۰۵/۱۰/۰۵ از ۱۰:۰۰ تا ۱۲:۰۰ — وقت دکتر');
  assert.equal((await call('post', 'one', { kind: 'x' })).status, 400);
  assert.equal(sent.length, 1, 'a refused request sends nothing');
});

test('a manager-teammate is not notified of their own request, not even through an old owner login on the same phone', async t => {
  const { sent, call, device } = setup(t);
  device('boss-login-on-helper-phone', 'boss', { endpoint: 'helper-phone' });
  await call('post', 'helper', { ...LEAVE, kind: 'leave_day' });
  assert.deepEqual(sent[0].to, ['boss-phone']);
});

test('the answer goes only to that staff member, and only when the status really changes', async t => {
  const { sent, call } = setup(t);
  const { body: { id } } = await call('post', 'one', LEAVE);
  sent.length = 0;
  await call('patch', 'boss', { status: 'approved', manager_note: 'خبر بده' }, id);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ['one-phone']);
  assert.deepEqual([sent[0].title, sent[0].url], ['✓ درخواست شما تأیید شد', '/app#my-page']);
  assert.match(sent[0].body, /مرخصی ساعتی · ۱۴۰۵\/۱۰\/۰۵[\s\S]*پاسخ مدیر: خبر بده/);
  assert.equal((await call('patch', 'boss', { status: 'approved', from: 'approved' }, id)).status, 200);
  assert.equal((await call('patch', 'boss', { status: 'rejected' }, id)).status, 409);
  assert.equal(sent.length, 1);
  await call('patch', 'boss', { status: 'rejected', from: 'approved' }, id);
  assert.equal(sent[1].title, '✕ درخواست شما رد شد');
});

test('only a rating of 3 or less alerts the managers, once', async t => {
  const { db, sent, staffPush, deps } = setup(t);
  const app = express();
  app.use(express.json());
  app.use(createFeedbackRouter({ ...deps, db, staffPush, auth: (req, res, next) => next(), resolveWorkspace: () => null, isActive: () => true, getTodo: async () => null }));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise(resolve => server.once('listening', resolve));
  const token = n => String(n).repeat(32);
  for (const n of [1, 2, 3, 4, 5]) {
    db.prepare("INSERT INTO todo_feedback_surveys(token,account_id,workspace_id,todo_id,staff_id,staff_name,task_title) VALUES(?,'boss','default',?,'2','ب','تعمیر')").run(token(n), `t${n}`);
  }
  const rate = async (n, comment = '') => {
    const { status } = await fetch(`http://127.0.0.1:${server.address().port}/api/feedback/public/${token(n)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rating: n, comment }) });
    await settle();
    return status;
  };
  assert.deepEqual([await rate(4), await rate(5)], [200, 200]);
  assert.equal(sent.length, 0);
  assert.equal(await rate(3, 'ک'.repeat(300)), 200);
  assert.equal(await rate(3), 409);
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].title, sent[0].url, sent[0].to], ['⚠️ نظر با امتیاز ۳ از ۵ ثبت شد', '/app#staff', ['boss-phone', 'helper-phone']]);
  assert.match(sent[0].body, /^ب — ک+…$/);
  assert.ok(sent[0].body.length <= 124);
  assert.doesNotMatch(JSON.stringify(sent), new RegExp(token(3)), 'the survey link is a secret');
});

test('a failing, hanging or switched-off push service never affects the answer', async t => {
  t.mock.method(console, 'error', () => {});
  for (const options of [
    { send: async () => { throw new Error('push down'); } },
    { send: () => new Promise(() => {}) },
    { transport: () => { throw new Error('no vapid'); } },
    { transport: () => null },
  ]) {
    const { call } = setup(t, options);
    const { status, body } = await call('post', 'one', LEAVE);
    assert.equal(status, 201);
    assert.equal((await call('patch', 'boss', { status: 'approved' }, body.id)).status, 200);
  }
});

test('nothing is sent from staging or a test run', async t => {
  const before = { TP_ENV: process.env.TP_ENV, NODE_ENV: process.env.NODE_ENV };
  t.after(() => Object.entries(before).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; }));
  const logged = t.mock.method(console, 'error', () => {});
  const db = { prepare() { throw new Error('must not be reached'); } };
  for (const env of [{ TP_ENV: 'staging' }, { NODE_ENV: 'test' }]) {
    delete process.env.TP_ENV; delete process.env.NODE_ENV;
    Object.assign(process.env, env);
    await createStaffPush({ db }).requestCreated({ id: 1 });
  }
  assert.equal(logged.mock.callCount(), 0);
});

test('an expired subscription is removed and the exact title is kept', async () => {
  const removed = [];
  const payloads = [];
  const send = new Function('webpush', 'db', 'vapidReady', 'pushTtlSeconds', `${fnOf(reminders, 'sendPushSubscriptions')} return sendPushSubscriptions;`)(
    { async sendNotification(sub, payload) { payloads.push(JSON.parse(payload)); if (sub.code) throw Object.assign(new Error('gone'), { statusCode: sub.code }); } },
    { prepare: () => ({ run: id => removed.push(id) }) }, true, () => 60);
  const subs = [404, 410, 0].map((code, i) => ({ id: `s${i}`, endpoint: `e${i}`, subscription: JSON.stringify({ code }) }));
  assert.deepEqual(await send(subs, '📩 درخواست جدید از الف', 'متن', { kind: 'staff-request', url: '/app#staff', exactTitle: true }), { sent: 1, failed: 2 });
  assert.deepEqual(removed, ['s0', 's1']);
  assert.deepEqual([payloads[0].title, payloads[0].url], ['📩 درخواست جدید از الف', '/app#staff']);
});

test('tapping the notification opens or focuses the right page', async () => {
  async function tap(url, windows) {
    const handlers = {};
    const opened = [];
    const self = { location: { origin: 'https://teampulse.ir' }, addEventListener: (type, fn) => { handlers[type] = fn; }, registration: {}, navigator: {}, clients: {} };
    const clients = { matchAll: async () => windows, openWindow: async target => { opened.push(target); return null; } };
    vm.runInNewContext(read('sw.js'), { self, clients, URL, console, caches: {}, fetch: async () => {}, Response, setTimeout, clearTimeout });
    let work;
    handlers.notificationclick({ action: '', notification: { close() {}, tag: 'staff-request-1', data: { kind: 'staff-request', url } }, waitUntil: p => { work = p; } });
    await work;
    return opened;
  }
  const win = (url, fail) => ({ url, focused: 0, went: [], postMessage() {}, async focus() { this.focused++; }, async navigate(to) { if (fail) throw new TypeError('uncontrolled'); this.went.push(to); } });
  for (const page of ['staff', 'my-page']) {
    // `shortcut` makes the app open that page even when it was the last one visited.
    assert.deepEqual(await tap(`/app#${page}`, []), [`https://teampulse.ir/app?shortcut=1#${page}`]);
    const open = win('https://teampulse.ir/app#todolist');
    assert.deepEqual(await tap(`/app#${page}`, [open]), []);
    assert.deepEqual([open.went, open.focused], [[`https://teampulse.ir/app#${page}`], 1]);
    assert.equal((await tap(`/app#${page}`, [win('https://teampulse.ir/app#home', true)])).length, 1);
  }
});
