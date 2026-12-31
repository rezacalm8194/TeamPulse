// درخواست مرخصی، تأخیر و هماهنگی پرسنل و پاسخ مدیر («صفحهٔ من»، قدم ۳)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const install = require('../routes/staffGuide');
const { trashWorkspace, purgeExpiredTrashedWorkspaces } = require('../utils/workspaceTrash');

const STAFF = [{ id: 1, name: 'الف', lname: 'یک' }, { id: 2, name: 'ب' }, { id: 3, name: 'پ', is_active: false }, { id: 5, name: 'دستیار' }];
const MEMBERS = {
  one: { email: 'one@x.ir', staffId: '1', permissions: ['todolist'] },
  two: { email: 'two@x.ir', staffId: '2', permissions: ['todolist'] },
  ended: { email: 'ended@x.ir', staffId: '3', permissions: ['todolist'] },
  unlinked: { email: 'un@x.ir', staffId: '', permissions: ['todolist'] },
  helper: { email: 'helper@x.ir', staffId: '5', permissions: ['staff'] },
};

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec("CREATE TABLE accounts(id TEXT PRIMARY KEY); INSERT INTO accounts VALUES('boss')");
  const routes = {};
  const router = Object.fromEntries(['get', 'post', 'patch', 'delete'].map(m => [m, (p, auth, fn) => { routes[`${m} ${p}`] = fn; }]));
  install(router, {
    db, auth: null,
    resolveWorkspace: req => ({ workspaceId: req.query.workspace || 'default', storageKey: 'k' }),
    canAccessWorkspace: (req, owner) => req.user.id === owner || req.user.id === 'admin' || !!MEMBERS[req.user.id],
    getTeamGrant: req => MEMBERS[req.user.id] || null,
    loadWorkspaceMetaAsync: async () => ({ serialized: JSON.stringify({ staff: STAFF }) }),
  });
  async function call(method, user, { id, body, query } = {}) {
    let status = 200, out;
    const res = { set() {}, status(c) { status = c; return res; }, sendStatus(c) { status = c; }, json(v) { out = v; } };
    const req = { user: { id: user }, params: { id: String(id) }, query: { account_id: 'boss', ...query }, body };
    await routes[`${method} /api/staff/requests${id === undefined ? '' : '/:id'}`](req, res, e => { throw e; });
    return { status, body: out };
  }
  const add = (user, body = {}) => call('post', user, { body: { kind: 'leave_day', date_jalali: '1405/10/05', ...body } });
  const list = (user, query) => call('get', user, { query });
  return { db, call, add, list };
}

test('active staff file a request for themselves only', async t => {
  const { add, list } = setup(t);
  const made = await add('one', { date_jalali: '۱۴۰۵/۱۰/۵', reason: ' سفر ', staff_id: '2', staff_name: 'ب', status: 'approved' });
  assert.equal(made.status, 201);
  assert.deepEqual([made.body.date_jalali, made.body.reason, made.body.status], ['1405/10/05', 'سفر', 'pending']);
  const [row] = (await list('boss')).body.rows;
  assert.deepEqual([row.staff_id, row.staff_name], ['1', 'الف یک'], 'identity comes from the server, not the body');
});

test('ended, unlinked and outside users cannot use requests; the owner does not file one', async t => {
  const { add, list } = setup(t);
  for (const user of ['ended', 'unlinked', 'admin', 'boss']) assert.equal((await add(user)).status, 403, user);
  for (const user of ['ended', 'admin']) assert.equal((await list(user)).status, 403, user);
  assert.deepEqual((await list('unlinked')).body.rows, []);
});

test('staff see only their own requests and no internal fields', async t => {
  const { add, list, call } = setup(t);
  await add('one', { reason: 'راز یک' });
  const { body: two } = await add('two');
  assert.deepEqual((await list('two')).body.rows.map(r => r.id), [two.id]);
  assert.doesNotMatch(JSON.stringify((await list('two', { staff_id: '1' })).body), /راز یک|@|decided_by|account_id/);
  assert.equal((await call('delete', 'one', { id: two.id })).status, 404);
});

test('staff cannot decide; a manager-teammate can, but never on their own request', async t => {
  const { add, call, list } = setup(t);
  const { body: mine } = await add('one');
  const { body: helpers } = await add('helper');
  const approve = (user, id) => call('patch', user, { id, body: { status: 'approved' } });
  assert.equal((await approve('one', mine.id)).status, 403);
  assert.equal((await approve('two', mine.id)).status, 403);
  assert.equal((await approve('helper', helpers.id)).status, 403);
  assert.equal((await approve('helper', mine.id)).status, 200);
  assert.equal((await approve('boss', helpers.id)).status, 200);
  assert.equal((await list('helper')).body.rows.length, 2);
  assert.deepEqual((await list('helper', { mine: '1' })).body.rows.map(r => r.id), [helpers.id]);
});

test('the manager answers with a note, and a stale screen does not overwrite an answer', async t => {
  const { db, add, call, list } = setup(t);
  const { body: { id } } = await add('one');
  const done = await call('patch', 'boss', { id, body: { status: 'rejected', manager_note: 'ن'.repeat(400) } });
  assert.deepEqual([done.body.status, done.body.manager_note.length], ['rejected', 300]);
  assert.equal(db.prepare('SELECT decided_by FROM staff_requests').get().decided_by, 'boss');
  assert.equal((await list('one')).body.rows[0].status, 'rejected');
  assert.equal((await call('patch', 'boss', { id, body: { status: 'approved' } })).status, 409);
  assert.equal((await call('patch', 'boss', { id, body: { status: 'approved', from: 'rejected' } })).status, 200);
  assert.equal((await call('patch', 'boss', { id, body: { status: 'pending' } })).status, 400);
  assert.equal((await call('patch', 'boss', { id: 99, body: { status: 'approved' } })).status, 404);
  assert.equal((await call('patch', 'boss', { id, query: { workspace: 'acc_two' }, body: { status: 'rejected', from: 'approved' } })).status, 404);
});

test('staff cancel only while pending; the manager can delete any time', async t => {
  const { add, call, list } = setup(t);
  const { body: a } = await add('one');
  const { body: b } = await add('one', { date_jalali: '1405/10/06' });
  assert.equal((await call('delete', 'one', { id: a.id })).status, 200);
  await call('patch', 'boss', { id: b.id, body: { status: 'approved' } });
  assert.equal((await call('delete', 'one', { id: b.id })).status, 409);
  assert.equal((await list('one')).body.rows.length, 1);
  assert.equal((await call('delete', 'boss', { id: b.id })).status, 200);
});

test('pending requests are listed first, then the newest', async t => {
  const { add, call, list } = setup(t);
  const ids = [];
  for (const day of ['01', '02', '03', '04']) ids.push((await add('one', { date_jalali: `1405/10/${day}` })).body.id);
  await call('patch', 'boss', { id: ids[3], body: { status: 'approved' } });
  await call('patch', 'boss', { id: ids[1], body: { status: 'approved' } });
  assert.deepEqual((await list('boss')).body.rows.map(r => r.id), [ids[2], ids[0], ids[3], ids[1]]);
  await add('two');
  assert.equal((await list('boss', { staff_id: '2' })).body.rows.length, 1);
});

test('dates, times and reasons are checked; hours are kept only where they belong', async t => {
  const { add } = setup(t);
  for (const body of [
    { kind: 'x' }, { date_jalali: '' }, { date_jalali: '1405/13/01' }, { date_jalali: '1405/07/31' }, { date_jalali: '2026-12-22' },
    { kind: 'leave_hour' }, { kind: 'leave_hour', from_time: '12:00', to_time: '10:00' }, { kind: 'leave_hour', from_time: '9', to_time: '10:00' },
    { kind: 'late', to_time: '25:00' }, { kind: 'other', reason: ' ' },
  ]) assert.equal((await add('one', body)).status, 400, JSON.stringify(body));
  const day = (await add('one', { from_time: '09:00', to_time: '10:00', reason: 'ر'.repeat(500) })).body;
  assert.deepEqual([day.from_time, day.to_time, day.reason.length], ['', '', 400]);
  assert.equal((await add('one', { kind: 'late', to_time: '۱۰:۳۰' })).body.to_time, '10:30');
  assert.equal((await add('one', { kind: 'late' })).status, 201);
  assert.equal((await add('one', { kind: 'late' })).status, 409, 'a double tap is not two requests');
});

test('purging a workspace removes its requests and leaves the others', async t => {
  const { db, add } = setup(t);
  await add('one');
  await add('one', {});
  db.prepare("INSERT INTO staff_requests(account_id,workspace_id,staff_id,member_email,kind,date_jalali,created_at) VALUES('boss','acc_shop01','1','one@x.ir','late','1405/10/01','x')").run();
  db.exec(`CREATE TABLE account_workspaces (owner_account_id TEXT, workspace_id TEXT, name TEXT, created_at TEXT, updated_at TEXT, PRIMARY KEY (owner_account_id, workspace_id));
    INSERT INTO account_workspaces VALUES('boss','acc_shop01','فروشگاه','','')`);
  db.transaction = fn => (...args) => fn(...args);
  const now = Date.UTC(2026, 10, 1);
  const deps = { workspaceStorageKey: (o, w) => `${o}:${w}`, deleteWorkspaceDocument() {}, deleteStoredFiles() {}, storageDriver: null };
  trashWorkspace(db, 'boss', 'acc_shop01', { now });
  assert.equal(purgeExpiredTrashedWorkspaces(db, deps, { now: now + 31 * 86400000 }), 1);
  assert.deepEqual(db.prepare('SELECT workspace_id w FROM staff_requests').all().map(r => r.w), ['default']);
});

test('the manager box appears only for pending requests and never offers a decision on the own one', () => {
  const extra = fs.readFileSync(path.join(__dirname, '../../app-extra.js'), 'utf8').replace(/\r\n/g, '\n');
  const cut = (from, to) => extra.slice(extra.indexOf(from), extra.indexOf(to));
  const box = new Function('fa', 'escapeHtml', 'DateService', '_feedbackScope', 'rows', `
    ${cut('const STAFF_REQUEST_KINDS', 'function _myPageRequestsHtml(')}
    let _staffRequests = { scope: 's', rows };
    ${cut('function _staffRequestsBoxHtml()', 'function _paintStaffRequests()')}
    return _staffRequestsBoxHtml();`);
  const render = rows => box(String, v => String(v).replace(/</g, '&lt;'), { disp: String }, () => 's', rows);
  const row = { id: 1, staff_name: '<b>الف', kind: 'leave_day', date_jalali: '1405/10/05', reason: '<img>', status: 'pending' };
  assert.equal(render([{ ...row, status: 'approved' }]), '');
  const html = render([row, { ...row, id: 2, own: true }]);
  assert.match(html, /بررسی \(2\)/);
  assert.match(html, /decideStaffRequest\(1,'approved'\)/);
  assert.doesNotMatch(html, /decideStaffRequest\(2|<img>|<b>الف/);
  // نوار «همه / پرسنل / همکاران» بین این کادر و فهرست آمده است؛ کادر درخواست‌ها هنوز بالاتر از هر دو فهرست است.
  assert.match(extra, /<div id="staff-requests">\$\{_staffRequestsBoxHtml\(\)\}<\/div>\n  \$\{peopleBar\}\n[\s\S]{0,900}<div class="table-card staff-accounts-table/, 'above the staff list');
});
