'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const { keepOwnerRefunds } = require('../utils/teamRefundGuard');

const root = path.resolve(__dirname, '../..');
const clone = value => JSON.parse(JSON.stringify(value));
const refund = { id: 2, student_id: 1, package_id: 5, amount: -80, account_id: 3, note: 'استرداد' };
const stored = () => ({
  payments: [{ id: 1, student_id: 1, package_id: 5, amount: 100 }, { ...refund }],
  sale_returns: [{ id: 'sr1', student_id: 1, package_id: 5, mode: 'refund', amount: 80 }, { id: 'sr2', student_id: 1, package_id: 5, mode: 'credit', amount: 9 }],
});

test('a teammate save cannot add, change or remove a refund, and everything else in it is kept', () => {
  const next = {
    payments: [{ id: 1, student_id: 1, package_id: 5, amount: -100 }, { ...refund, amount: -1, account_id: 9 }, { id: 3, student_id: 1, amount: -500 }, { id: 4, student_id: 1, amount: 70 }],
    sale_returns: [{ ...stored().sale_returns[0], cancelled_at: 'x' }, { ...stored().sale_returns[1], cancelled_at: 'x' }, { id: 'sr3', mode: 'refund', amount: 500 }],
  };
  const out = keepOwnerRefunds(stored(), next);
  assert.deepEqual(out.payments, [...stored().payments, { id: 4, student_id: 1, amount: 70 }]);
  assert.deepEqual(out.sale_returns, [stored().sale_returns[0], { ...stored().sale_returns[1], cancelled_at: 'x' }]);

  const removed = keepOwnerRefunds(stored(), { payments: [], sale_returns: [], _deletedItems: { payments: { 1: 'x', 2: 'x' } } });
  assert.deepEqual([removed.payments, removed._deletedItems.payments], [[refund], { 1: 'x' }]);
  assert.deepEqual(removed.sale_returns.map(row => row.id), ['sr1']);
  // حذف خود مشتری، دریافت‌ها و استردادهایش را هم می‌برد
  assert.deepEqual(keepOwnerRefunds(stored(), { payments: [], _deletedItems: { students: { 1: 'x' } } }).payments, []);
  // فروش با شماره تازه برگشته: فقط وصل‌شدن عوض می‌شود، نه مبلغ و حساب
  assert.deepEqual(keepOwnerRefunds(stored(), { payments: [{ ...refund, package_id: 77, amount: -1, account_id: 9, updated_at: 'now' }] }).payments, [{ ...refund, package_id: 77, updated_at: 'now' }]);
  assert.deepEqual(keepOwnerRefunds(stored(), { packages: [] }), { packages: [] });
});

test('the app stops a teammate before editing or deleting a refund, and lets the owner', async () => {
  const src = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8').replace(/\r\n/g, '\n');
  const extract = name => { const at = src.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm')); const rest = src.slice(at); return rest.slice(0, rest.indexOf('\n}\n') + 2); };
  for (const owner of [false, true]) {
    const toasts = [], done = [];
    const ctx = vm.createContext({
      _canRefundMoney: () => owner, showToast: msg => toasts.push(msg), _ensureFinancePartsFreshForDecision: async () => true,
      _db: { payments: [clone(refund)], packages: [{ id: 5, student_id: 1 }] }, currentPage: '', _paymentsTab: '', allStudents: [], document: { getElementById: () => null },
      window: { api: { payments: { getAll: async () => [clone(refund)] }, students: { getAll: async () => [] } } },
      _tpUndoableDelete: async () => { done.push('delete'); }, _tpDialog: async () => 'both', openStudentDetail: async () => {}, renderPayments: async () => {}, fa: String, fmt: String, _curLabel: () => '',
    });
    vm.runInContext(['_isLockedRefund', 'deletePackage', 'deletePayment'].map(extract).join('\n'), ctx);
    await ctx.deletePayment(2, 'payments');
    await ctx.deletePackage(5);
    assert.deepEqual([toasts.length, done.length], owner ? [0, 2] : [2, 0]);
  }
  assert.match(extract('openEditPayment'), /if \(_isLockedRefund\(p\)\) return showToast/);
});

test('real server: small and whole-document staff saves keep refunds with the owner', async t => {
  const SECRET = 'team-refund-guard-secret-team-refund-guard';
  process.env.JWT_SECRET = SECRET;
  const Database = require('better-sqlite3');
  const { sign } = require('../utils/jwt');
  const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
  const { ensureDocumentStoreSchema, writeWorkspaceDocument, loadWorkspaceDocument } = require('../utils/documentStore');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-refund-guard-'));
  const file = path.join(dir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner', is_active INTEGER DEFAULT 1,
    token_version INTEGER DEFAULT 0, business_name TEXT, business_type TEXT, plan TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  require('../utils/accountTrash').ensureAccountTrashSchema(db);
  ensureTeamAccessSchema(db);
  ensureDocumentStoreSchema(db);
  for (const id of ['owner', 'seller']) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, `${id}@example.test`, 'x', id);
  db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
    VALUES ('owner','default','seller@example.test','1','inv','active',?)`).run(JSON.stringify(['payments']));
  const key = workspaceStorageKey('owner', 'default');
  writeWorkspaceDocument(db, key, { team_members: [{ id: 'inv', email: 'seller@example.test', staff_id: '1', permissions: ['payments'] }],
    students: [{ id: 1, name: 'مشتری' }], packages: [{ id: 5, student_id: 1, total_amount: 20 }], ...stored() }, { replaceAll: true });
  db.close();
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(root, 'backend'), stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), JWT_SECRET: SECRET, DB_PATH: file, DB_SNAPSHOT_DISABLED: '1',
      STORAGE_ROOT: path.join(dir, 'storage'), LOG_DIR: path.join(dir, 'logs') } });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => child.exitCode == null ? child.once('exit', resolve) : resolve());
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const url = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(url + '/api/health').then(res => res.ok, () => false);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready);
  const send = async (user, method, route, body) => {
    const res = await fetch(`${url}/api/data/owner${route}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${sign({ id: user })}` }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const read = () => { const own = new Database(file, { readonly: true }); try { return loadWorkspaceDocument(own, key); } finally { own.close(); } };
  const money = () => read().data.payments.map(row => [row.id, row.amount]).sort((a, b) => a[0] - b[0]);
  const at = '2027-01-01T00:00:00.000Z';
  const change = (upsert, gone = []) => ({ collections: { payments: { upsert, delete: gone } }, scalars: gone.length ? { _deletedItems: { payments: Object.fromEntries(gone.map(id => [id, at])) } } : {} });

  assert.equal((await send('seller', 'POST', '/delta', change([{ id: 3, student_id: 1, amount: -500, updated_at: at }, { id: 4, student_id: 1, amount: 70, updated_at: at }]))).status, 200);
  assert.deepEqual(money(), [[1, 100], [2, -80], [4, 70]]);
  assert.equal((await send('seller', 'POST', '/delta', change([{ ...refund, amount: -1, updated_at: at }]))).status, 200);
  assert.equal((await send('seller', 'POST', '/delta', change([], ['2', '4']))).status, 200);
  assert.deepEqual(money(), [[1, 100], [2, -80]]);
  assert.equal(read().data._deletedItems?.payments?.['2'], undefined);
  await send('seller', 'POST', '/delta', { collections: { sale_returns: { upsert: [{ ...stored().sale_returns[0], cancelled_at: at, updated_at: at }, { id: 'sr9', mode: 'refund', amount: 5, updated_at: at }], delete: [] } } });
  assert.deepEqual(read().data.sale_returns.map(row => [row.id, row.cancelled_at]), [['sr1', undefined], ['sr2', undefined]]);

  const whole = clone(read().data);
  whole.payments = [{ id: 1, student_id: 1, package_id: 5, amount: 100 }, { id: 6, student_id: 1, amount: -900 }];
  whole._deletedItems = { payments: { 2: at } };
  assert.equal((await send('seller', 'PUT', '', { data: whole })).status, 200);
  assert.deepEqual(money(), [[1, 100], [2, -80]]);

  // مدیر مثل قبل استرداد ثبت و حذف می‌کند
  const owner = async body => send('owner', 'POST', '/delta', { base_etag: read().etag, ...body });
  assert.equal((await owner(change([{ id: 7, student_id: 1, amount: -30, updated_at: at }], ['2']))).status, 200);
  assert.deepEqual(money(), [[1, 100], [7, -30]]);
});
