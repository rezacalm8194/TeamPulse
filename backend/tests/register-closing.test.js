'use strict';
process.env.JWT_SECRET ||= 'test-only-secret-for-register-closing-0001';
// بستن صندوق: شمارش نقد، کسری و اضافه، دسترسی همکار و همگام‌سازی روی سرور واقعی.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const { mergeAndApplyDeletedItems, patchLooksDestructive } = require('../utils/deletedItems');
const { teamCanReadCollection, teamWritableCollections, allowedTeamDocumentPatch, mergeAllowedTeamDocument } = require('../utils/teamTodoMerge');
const finance = read('app-finance.js'), app = read('app.js');
const between = (s, from, to) => { const a = s.indexOf(from), b = s.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return s.slice(a, b); };
const block = between(finance, '// ── بستن صندوق: پول شمرده‌شده هر روز ──', "async function openDailyRegisterModal(range = 'today') {").replace(/^(const|let) /gm, 'var ');
const plain = v => JSON.parse(JSON.stringify(v));
const fa = s => String(s).replace(/\d/g, x => '۰۱۲۳۴۵۶۷۸۹'[x]);
const DAY = fa('1405/10/11'), YDAY = fa('1405/10/10');

const DATA = () => ({
  financial_accounts: [{ id: 1, name: 'صندوق', type: 'cash' }, { id: 2, name: 'بانک', type: 'bank' }, { id: 3, name: 'دلاری', type: 'cash', currency: 'دلار' }],
  payments: [
    { id: 1, amount: 500, account_id: 1, method: 'نقدی', date_jalali: DAY },
    { id: 2, amount: 300, method: 'نقدی', date_jalali: DAY }, // بدون حساب
    { id: 3, amount: 900, account_id: 2, method: 'نقدی', date_jalali: DAY }, // نقد به بانک رفته
    { id: 4, amount: 700, method: 'کارت‌خوان', date_jalali: DAY },
    { id: 5, amount: -50, account_id: 1, date_jalali: DAY }, // عودت نقدی
    { id: 6, amount: 400, account_id: 1, cheque: { status: 0 }, date_jalali: DAY },
    { id: 7, amount: 9, account_id: 3, currency: 'دلار', method: 'نقدی', date_jalali: DAY },
    { id: 8, amount: 40, account_id: 1, date_jalali: YDAY },
  ],
  expenses: [
    { id: 1, amount: 120, account_id: 1, date_jalali: DAY }, { id: 2, amount: 80, payment_method: 'نقد', date_jalali: DAY },
    { id: 3, amount: 60, account_id: 2, date_jalali: DAY }, { id: 4, amount: 30, account_id: 1, cheque_handoff: {}, date_jalali: DAY },
  ],
  account_transfers: [{ id: 1, from_account_id: 1, to_account_id: 2, amount: 200, date_jalali: DAY }, { id: 2, from_account_id: 2, to_account_id: 1, amount: 10, date_jalali: YDAY }],
  loans: [{ id: 1, payments: [{ account_id: 1, amount: 25, date_jalali: DAY }, { account_id: 2, amount: 99, date_jalali: DAY }] }],
  register_closings: [],
});
function runtime({ perms = null, data = DATA(), ready = true, loaded = true, fields = {} } = {}) {
  const calls = { queue: [], toasts: [], modals: [], saves: 0, opened: [] };
  const can = key => !perms || perms.includes(key);
  const key = s => Number(String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\D/g, ''));
  const c = vm.createContext({ _appTimeZone: () => 'Asia/Tehran',
    console, _db: data, _sbUser: { name: 'رضا' }, _teamEmail: () => '', _mainCurrency: () => 'تومان', _moneyCurrency: v => v || 'تومان', fmt: String, fa: String, escapeHtml: String, escapeAttr: String, _tpOnclickStr: String,
    _jalaliKey: key, _jalaliDayNum: s => { const k = key(s); return Math.floor(k / 10000) * 365 + Math.floor(k / 100 % 100) * 30 + k % 100; },
    _dailyRegisterDatePredicate: range => { const sub = { today: DAY, yesterday: YDAY }[range]; return { sub, match: d => key(d) === key(sub) }; },
    _dailyRegisterOpenSales: () => ({ rows: [] }), _dailyRegisterRange: 'today', _teamPerm: can, _teamCan: can, _teamCanSeeFinanceAmounts: () => true, _isTeamGuest: () => !!perms,
    _tpPartLoaded: () => loaded, _businessPartCompleteAndFresh: () => ready, _tpLocalPartsWhole: () => false,
    _receiptAmountNumber: v => Number(String(v).replace(/,/g, '')), document: { getElementById: id => fields[id] || null },
    showToast: (...a) => calls.toasts.push(a), openModal: (...a) => calls.modals.push(a), openDailyRegisterModal: async r => { calls.opened.push(r); },
    _enqueueDurableBusinessDelta: (k, row, op) => calls.queue.push([k, op, row.id]), _save: () => { calls.saves++; }, tpConfirm: async () => true,
    _recordDeletedItems: () => {}, _tpUndoableDelete: async ({ run }) => run(),
  });
  vm.runInContext(block, c);
  return { c, calls, data, run: code => plain(vm.runInContext(code, c) ?? null) };
}
const form = (opening, counted, extra = {}) => ({ 'reg-close': { dataset: { day: '14051011', range: 'today', net: '', auto: '', ...extra } }, 'reg-opening': { value: opening }, 'reg-counted': { value: counted }, 'reg-note': { value: ' علت ' } });

test('only real cash of the day is counted: cash account, or cash method without an account', () => {
  const t = runtime();
  assert.deepEqual(t.run("_registerCashMoves(_dailyRegisterDatePredicate('today').match)"), { received: 800, paid: 275, moved: -200, net: 325 });
});

test('closing stores one new row, queues it, and the gap follows the count', async () => {
  const t = runtime({ fields: form('100', '400', { auto: '90' }) });
  await t.c.saveRegisterClose();
  const [row] = t.data.register_closings;
  assert.equal(row.expected, 425);
  assert.equal(row.opening_auto, 90, 'a hand-changed opening stays visible');
  assert.deepEqual([row.date_jalali, row.counted, row.note, row.closed_by], [DAY, 400, 'علت', 'رضا']);
  assert.deepEqual(plain(t.calls.queue), [['register_closings', 'upsert', row.id]]);
  assert.deepEqual(t.run('_registerGap(_db.register_closings[0])'), { expected: 425, gap: -25, changed: 0 });
  assert.match(t.run("_registerCloseHtml('today')"), /بسته شد[\s\S]*کسری 25/);
  t.data.payments.push({ id: 99, amount: 60, account_id: 1, date_jalali: DAY });
  assert.deepEqual(t.run('_registerGap(_db.register_closings[0])'), { expected: 485, gap: -85, changed: 60 });
  assert.match(t.run("_registerCloseHtml('today')"), /بعد از بستن، نقد این روز 60 تومان بیشتر/);
  await t.c.saveRegisterClose();
  assert.equal(t.data.register_closings.length, 2, 'closing again never rewrites the first count');
  assert.equal(t.run("_registerClosingsOf(14051011)[0].expected"), 485);
});

test('missing or invalid numbers store nothing; zero is a valid count', async () => {
  for (const [a, b] of [['', '5'], ['5', ''], ['-1', '5'], ['x', '5']]) {
    const t = runtime({ fields: form(a, b) });
    await t.c.saveRegisterClose();
    assert.equal(t.data.register_closings.length, 0, a + '|' + b);
    assert.equal(t.calls.toasts.length, 1);
  }
  const zero = runtime({ fields: form('0', '0') });
  await zero.c.saveRegisterClose();
  assert.equal(zero.data.register_closings[0].counted, 0);
  const late = runtime({ fields: form('1', '1', { day: '14051001' }) });
  await late.c.saveRegisterClose();
  assert.equal(late.data.register_closings.length, 0, 'a window left open for days cannot close another day');
});

test('opening comes from the last count, with skipped days and later documents', () => {
  const close = (date, counted, extra) => ({ id: 'rc' + date, date_jalali: fa(date), opening: 0, counted, expected: null, closed_at: '2026-12-31T18:00:00.000Z', ...extra });
  const opening = (rows, opts) => { const t = runtime({ data: { ...DATA(), register_closings: rows }, ...opts }); return t.run('_registerOpening(14051011).amount'); };
  assert.equal(opening([]), null);
  assert.equal(opening([close('1405/10/10', 300)]), 300);
  assert.equal(opening([close('1405/10/10', 300, { expected: 20 })]), 330, 'what moved after that closing is carried over');
  assert.equal(opening([close('1405/10/09', 300)]), 350, 'the unclosed day in between is added');
  assert.equal(opening([close('1405/10/10', 300)], { perms: ['payments'] }), 300);
  assert.equal(opening([close('1405/10/09', 300)], { perms: ['payments'] }), null, 'staff cannot see the day in between, so they are asked');
  assert.equal(opening([close('1405/10/09', 300)], { ready: false }), null);
});

test('staff counts blind: no expected amount, no gap; documents after a blind close are still told to the manager', async () => {
  const t = runtime({ perms: ['payments'], fields: form('100', '400') });
  await t.c.saveRegisterClose();
  assert.equal(t.data.register_closings[0].expected, null);
  assert.doesNotMatch(t.run("_registerCloseHtml('today')"), /کسری|اضافه|برابر/);
  t.c.openRegisterClose('today');
  assert.match(t.calls.modals.at(-1)[1], /کسری یا اضافه را مدیر می‌بیند/);
  assert.doesNotMatch(t.calls.modals.at(-1)[1], /reg-expected/);
  t.c.openRegisterClosings();
  assert.doesNotMatch(t.calls.modals.at(-1)[1], /deleteRegisterClose|is-short/);
  const row = { ...plain(t.data.register_closings[0]), closed_at: '2027-01-01T10:00:00.000Z' };
  const boss = runtime({ data: { ...DATA(), register_closings: [row] } });
  boss.data.payments.push({ id: 50, amount: 70, account_id: 1, date_jalali: DAY, created_at: '2027-01-01T11:00:00.000Z' });
  assert.equal(boss.run('_registerGap(_db.register_closings[0]).changed'), 70);
  const viewer = runtime({ perms: ['dashboard'] });
  assert.doesNotMatch(viewer.run("_registerCloseHtml('today')"), /openRegisterClose\(/, 'seeing finance is not permission to close');
  assert.equal(runtime({ perms: ['students'] }).run("_registerCloseHtml('today')"), '');
  assert.match(runtime({ loaded: false }).run("_registerCloseHtml('today')"), /هنوز نرسیده/);
  assert.equal(runtime().run("_registerCloseHtml('month')"), '');
});

test('cash recorded after closing is announced at once, one time per change, and without amounts for a blind cashier', async () => {
  const closing = { id: 'rc1', date_jalali: DAY, opening: 0, counted: 325, expected: 325, closed_at: '2027-01-01T10:00:00.000Z' };
  const start = (opts = {}) => {
    const t = runtime({ data: { ...DATA(), register_closings: [{ ...closing, ...opts.row }] }, ...opts });
    const store = {}, told = [];
    Object.assign(t.c, { localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, _ensureDocumentParts: async () => {}, _ensureCompleteBusinessParts: async () => {},
      _tpShowActionToast: (text, label, go) => told.push([text, go]) });
    return { ...t, told };
  };
  const late = (id, amount, extra) => ({ id, amount, account_id: 1, method: 'نقدی', date_jalali: DAY, created_at: '2027-01-01T11:00:00.000Z', ...extra });
  const t = start();
  await t.c._registerLateNotice();
  assert.equal(t.told.length, 0, 'nothing changed, nothing said');
  t.data.payments.push(late(90, 500, { account_id: 2 }));
  await t.c._registerLateNotice();
  assert.equal(t.told.length, 0, 'a bank receipt is not cash');
  t.data.payments.push(late(91, 80));
  await t.c._registerLateNotice();
  await t.c._registerLateNotice();
  assert.equal(t.told.length, 1);
  assert.match(t.told[0][0], /نقد صندوق امروز 80 تومان بیشتر/);
  t.told[0][1]();
  assert.deepEqual(t.calls.opened, ['today']);
  t.data.expenses.push(late(92, 100));
  await t.c._registerLateNotice();
  assert.match(t.told[1][0], /20 تومان کمتر/);
  t.data.payments.pop(); t.data.expenses.pop();
  await t.c._registerLateNotice();
  assert.equal(t.told.length, 2, 'back to the counted state is silent');

  const cashier = start({ perms: ['payments'], ready: false, row: { expected: null } });
  cashier.data.payments.push(late(91, 80));
  await cashier.c._registerLateNotice();
  assert.equal(cashier.told.length, 1);
  assert.doesNotMatch(cashier.told[0][0], /80|تومان|کسری/);

  assert.match(app, /\['payments', 'expenses', 'loans'\]\.includes\(String\(collection\)\)[^\n]*_registerNudge\(\)/);
  assert.match(app, /invoice\.status !== 'quote' && typeof _registerNudge/);
});

test('the collection is registered everywhere a stored collection must be', () => {
  for (const name of ['_SYNC_ID_COLLECTION_KEYS = new Set([', 'function _freshData() {', 'function _mergeLocalPendingChangesIntoOwnerData(']) assert.match(app.slice(app.indexOf(name), app.indexOf(name) + 9000), /register_closings/, name);
  assert.match(app, /_ensureOptionalPart\('register_closings'\)/);
  assert.match(finance, /SBI_NOT_MOVED = \{[^}]*register_closings/);
  const rows = ['a', 'b', 'c'].map(id => ({ id }));
  assert.equal(mergeAndApplyDeletedItems({ register_closings: rows }, { register_closings: [] }).register_closings.length, 3);
  assert.equal(patchLooksDestructive({ register_closings: rows }, { collections: { register_closings: { upsert: [], delete: ['a', 'b', 'c'] } } }), true);
  assert.equal(teamCanReadCollection(['students'], 'register_closings'), false);
  assert.ok(teamWritableCollections(['payments']).includes('register_closings') && !teamWritableCollections(['dashboard']).includes('register_closings'));
  assert.deepEqual(allowedTeamDocumentPatch({ collections: { register_closings: { upsert: [], delete: ['a'] } } }, { permissions: ['payments'] }).collections.register_closings.delete, []);
  const merged = mergeAllowedTeamDocument({ register_closings: [{ id: 'a', counted: 5, expected: 9 }], _deletedItems: { register_closings: { gone: 'x' } } },
    { register_closings: [{ id: 'a', counted: 999 }, { id: 'b', counted: 1, expected: 7 }, { id: 'gone' }] }, { permissions: ['payments'] });
  assert.deepEqual(merged.register_closings, [{ id: 'a', counted: 5, expected: 9 }, { id: 'b', counted: 1, expected: null }]);
});

test('on a real server: staff adds but cannot change, delete or see the gap; a deleted closing stays deleted', async t => {
  const Database = require('better-sqlite3');
  const { sign } = require('../utils/jwt');
  const { ensureAccountTrashSchema } = require('../utils/accountTrash');
  const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
  const { ensureDocumentStoreSchema, writeWorkspaceDocument } = require('../utils/documentStore');
  const { collectAccountAppBackup, restoreAccountAppBackup } = require('../utils/userBackup');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-register-'));
  const file = path.join(dir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner', is_active INTEGER DEFAULT 1, token_version INTEGER DEFAULT 0,
    business_name TEXT, business_type TEXT, plan TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  ensureAccountTrashSchema(db); ensureTeamAccessSchema(db); ensureDocumentStoreSchema(db);
  const members = [['manager', ['dashboard']], ['seller', ['payments']], ['clerk', ['students']]];
  for (const id of ['owner', ...members.map(m => m[0])]) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, id + '@example.test', 'x', id);
  for (const [id, perms] of members) db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
    VALUES ('owner','default',?,'1',?,'active',?)`).run(id + '@example.test', 'inv-' + id, JSON.stringify(perms));
  writeWorkspaceDocument(db, workspaceStorageKey('owner', 'default'), {
    team_members: members.map(([id, permissions]) => ({ id: 'inv-' + id, email: id + '@example.test', staff_id: '1', permissions })), students: [{ id: 1, name: 'مینا' }],
  }, { replaceAll: true });
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), DB_PATH: file, DB_SNAPSHOT_DISABLED: '1', STORAGE_ROOT: path.join(dir, 'storage'), LOG_DIR: path.join(dir, 'logs') } });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => (child.exitCode == null ? child.once('exit', resolve) : resolve()));
    db.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const call = async (user, url, method = 'GET', body) => {
    const res = await fetch(`http://127.0.0.1:${port}/api/data/owner${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${sign({ id: user })}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = await fetch(`http://127.0.0.1:${port}/api/health`).then(r => r.ok, () => false); if (!up) await new Promise(r => setTimeout(r, 100)); }
  assert.ok(up, 'server did not start');
  const delta = async (user, change, scalars) => call(user, '/delta', 'POST', { base_etag: (await call(user, '/status')).body.etag, collections: { register_closings: { upsert: [], delete: [], ...change } }, ...(scalars ? { scalars } : {}) });
  const seen = async user => ((await call(user, '?include=register_closings')).body.data?.register_closings || []).map(r => [r.id, r.counted, r.expected]).sort();
  const row = (id, counted, expected = null) => ({ id, counted, expected, opening: 0, date_jalali: DAY, closed_at: '2027-01-01T18:00:00.000Z', updated_at: '2027-01-01T18:00:00.000Z' });

  assert.equal((await delta('owner', { upsert: [row('r1', 100, 120)] })).status, 200);
  assert.equal((await delta('seller', { upsert: [row('r2', 50, 1)] })).status, 200);
  assert.deepEqual(await seen('owner'), [['r1', 100, 120], ['r2', 50, null]]);
  assert.deepEqual(await seen('manager'), [['r1', 100, 120], ['r2', 50, null]]);
  assert.deepEqual(await seen('seller'), [['r1', 100, null], ['r2', 50, null]], 'the expected amount never reaches the cashier');
  assert.deepEqual(await seen('clerk'), []);

  const later = { updated_at: '2027-01-02T18:00:00.000Z' };
  await delta('seller', { upsert: [{ ...row('r1', 999), ...later }, { ...row('r2', 999), ...later }], delete: ['r1'] }, { _deletedItems: { register_closings: { r1: later.updated_at } } });
  await delta('manager', { upsert: [row('m', 1)] });
  await delta('clerk', { upsert: [row('c', 1)] });
  assert.deepEqual(await seen('owner'), [['r1', 100, 120], ['r2', 50, null]]);

  await delta('owner', { delete: ['r2'] }, { _deletedItems: { register_closings: { r2: later.updated_at } } });
  await delta('seller', { upsert: [row('r2', 50)] });
  assert.deepEqual(await seen('owner'), [['r1', 100, 120]], 'a stale cashier phone does not bring it back');

  const backup = plain(collectAccountAppBackup(db, { id: 'owner' }));
  assert.equal(backup.meta.item_counts.register_closings, 1);
  await delta('owner', { delete: ['r1'] }, { _deletedItems: { register_closings: { r1: later.updated_at } } });
  restoreAccountAppBackup(db, 'owner', backup);
  assert.deepEqual(await seen('owner'), [['r1', 100, 120]]);
});

test('closing time is shown in the account time zone, not the browser one', () => {
  const src = between(finance, 'function _registerWhen(row) {', 'function _registerCloseHtml(');
  const at = (zone, closed_at) => {
    const ctx = vm.createContext({ _appTimeZone: () => zone });
    vm.runInContext(src, ctx);
    return ctx._registerWhen({ closed_at });
  };
  assert.equal(at('Asia/Tehran', '2027-01-01T08:06:00.000Z'), '۱۱:۳۶');
  assert.equal(at('Europe/Berlin', '2027-01-01T08:06:00.000Z'), '۰۹:۰۶');
  assert.equal(at('Asia/Tehran', 'x'), '');
});
