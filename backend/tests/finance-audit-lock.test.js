'use strict';
// تاریخچه تغییرات مالی و قفل دوره: قاعده مشترک و واحدهای سرور. (سرور واقعی: finance-audit-lock.integration.test.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { financeDateKey, financeEditLocked } = require('../../app-allocations');
const audit = require('../utils/financeAudit');

const clone = value => JSON.parse(JSON.stringify(value));
const LOCK = financeDateKey('1405/06/31');

test('dates are compared as days, whatever digits or calendar they are written in', () => {
  assert.equal(financeDateKey('۱۴۰۵/۹/۱'), 14050901);
  assert.equal(financeDateKey('1405-09-01'), 14050901);
  assert.equal(financeDateKey('2026-12-30'), 14051009);
  assert.equal(financeDateKey('2026-12-30T08:05:00.000Z'), 14051009);
  for (const bad of ['', null, undefined, 'x', '1405/13/01', '1405']) assert.equal(financeDateKey(bad), 0);
});

test('the shared rule: what a closed period blocks and what stays possible', () => {
  const old = { id: 1, amount: 100, date_jalali: '1405/06/31', account_id: 3, student_id: 7 };
  const open = { ...old, date_jalali: '1405/07/01' };
  const locked = (a, b, c = 'payments') => financeEditLocked(c, a, b, LOCK);
  assert.equal(locked(null, old), true); // ثبت، در خود روز قفل
  assert.equal(locked(null, open), false);
  assert.equal(locked(old, null), true);
  assert.equal(locked(open, null), false);
  assert.equal(locked(old, { ...old, amount: 101 }), true);
  assert.equal(locked(old, { ...old, note: 'x' }), true);
  assert.equal(locked(old, open), true); // بیرون بردن از دوره
  assert.equal(locked(open, old), true); // آوردن به داخل دوره
  assert.equal(locked(open, { ...open, amount: 5 }), false);
  assert.equal(financeEditLocked('payments', old, null, 0), false); // بدون قفل
  // کارهای جانبی برنامه: وصل شدن به فاکتور، شکل دیگر همان مقدار
  assert.equal(locked(old, { ...old, package_id: 9, allocations: [], updated_at: 'now', account_id: '3', amount: '100' }), false);
  assert.equal(locked({ id: 1, start_date: '1405/01/01', total_amount: 5 }, { id: 1, start_date: '1405/01/01', total_amount: 5, quantity: 1, payment_due_date: '1405/12/01' }, 'packages'), false);
  // چک در جریانِ دوره بسته، امروز وصول می‌شود؛ ولی نه با تاریخ همان دوره، و چک وصول‌شده دست نمی‌خورد
  const cheque = { ...old, amount: 0, cheque: { status: 0, amount: 100 } };
  assert.equal(locked(cheque, { ...open, amount: 100, cheque: { status: 1, amount: 100 } }), false);
  assert.equal(locked(cheque, { ...old, amount: 100, cheque: { status: 1, amount: 100 } }), true);
  assert.equal(locked({ ...old, cheque: { status: 1 } }, cheque), true);
  assert.equal(locked(cheque, null), true);
  // پیش‌فاکتور و پیش‌نویس آزادند، فاکتور قطعی نه
  const invoice = { id: 'a', date_jalali: '1405/05/01', total_amount: 9, status: 'final' };
  assert.equal(locked(null, { ...invoice, status: 'quote' }, 'invoices'), false);
  assert.equal(locked({ ...invoice, status: 'draft' }, invoice, 'invoices'), true);
  assert.equal(locked(invoice, { ...invoice, status: 'void' }, 'invoices'), true);
  assert.equal(locked(invoice, { ...invoice, returns: [{}] }, 'invoices'), false);
  // قسط وام
  const loan = { id: 1, payments: [{ installment_no: 1, amount: 5, date_jalali: '1405/05/01' }] };
  assert.equal(locked(loan, { ...loan, title: 'x', payments: [...loan.payments, { installment_no: 2, amount: 5, date_jalali: '1405/08/01' }] }, 'loans'), false);
  assert.equal(locked(loan, { ...loan, payments: [] }, 'loans'), true);
  assert.equal(locked(loan, null, 'loans'), true);
});

test('a save keeps its allowed rows; the closed-period ones go back with everything that belonged to them', () => {
  const previous = {
    students: [{ id: 7, name: 'علی' }, { id: 8, name: 'رضا' }],
    payments: [{ id: 1, student_id: 7, amount: 100, date_jalali: '1405/06/01' }, { id: 2, student_id: 8, amount: 50, date_jalali: '1405/07/10' }],
    account_transfers: [{ id: 5, amount: 9, date_jalali: '1405/01/01' }], stock_moves: [{ id: 'old', ref_type: 'package', ref_id: 90 }],
  };
  const data = {
    students: [], payments: [{ id: 3, student_id: 8, amount: 70, date_jalali: '1405/08/01' }],
    packages: [{ id: 90, start_date: '1405/02/02', total_amount: 4 }, { id: 91, start_date: '1405/08/02', total_amount: 4 }],
    stock_moves: [{ id: 'old', ref_type: 'package', ref_id: 90 }, { id: 'm90', ref_type: 'package', ref_id: 90 }, { id: 'm91', ref_type: 'package', ref_id: 91 }],
    reminders: [{ id: 1, package_id: 90 }, { id: 2, package_id: 91 }],
    _deletedItems: { payments: { 1: 'x', 2: 'x' }, students: { 7: 'x', 8: 'x' } },
  };
  const rejected = audit.enforceFinanceLock(previous, data, { key: LOCK }, { replaceAll: true });
  assert.deepEqual(data.payments.map(row => row.id), [3, 1]);
  assert.deepEqual(data.students.map(row => row.id), [7]); // فقط صاحب سند قفل‌شده برگشت
  assert.deepEqual(data._deletedItems, { payments: { 2: 'x' }, students: { 8: 'x' } });
  assert.deepEqual(data.packages.map(row => row.id), [91]);
  assert.deepEqual(data.stock_moves.map(row => row.id), ['old', 'm91']);
  assert.deepEqual(data.reminders.map(row => row.id), [2]);
  assert.deepEqual(data.account_transfers, previous.account_transfers); // سندی که اصلاً این بخش را نداشت
  assert.deepEqual(rejected.filter(item => !item.related).map(item => [item.collection, item.id, item.action]),
    [['payments', '1', 'delete'], ['packages', '90', 'create'], ['account_transfers', '5', 'delete']]);
  assert.deepEqual(audit.enforceFinanceLock(previous, { payments: [] }, null), []);
  assert.deepEqual(audit.enforceFinanceLock(previous, { payments: clone(previous.payments) }, { key: LOCK }), []);
});

test('bulk imports become one line, unchanged rows none, and old lines are pruned per workspace', () => {
  const db = new Database(':memory:');
  require('../utils/documentStore').ensureDocumentStoreSchema(db);
  const transfers = (count, amount = 10) => Array.from({ length: count }, (_, i) => ({ id: i + 1, amount, date_jalali: '1405/07/' + String(i % 28 + 1).padStart(2, '0') }));
  audit.recordFinanceChanges(db, 'w', { id: 'u', name: 'مدیر' }, { account_transfers: [] }, { account_transfers: transfers(500) });
  const [line] = audit.listFinanceAudit(db, 'w').items;
  assert.deepEqual([line.action, line.doc_type, line.amount, line.after], ['create', 'account_transfers', 5000, { count: 500, from: '1405/07/01', to: '1405/07/28' }]);
  audit.recordFinanceChanges(db, 'w', { id: 'u' }, { account_transfers: transfers(500) }, { account_transfers: transfers(500) });
  assert.equal(audit.listFinanceAudit(db, 'w').items.length, 1);
  audit.recordFinanceChanges(db, 'w', { id: 'u' }, { account_transfers: transfers(40) }, { account_transfers: transfers(40, 11) });
  const edits = audit.listFinanceAudit(db, 'w', { limit: 200 }).items;
  assert.deepEqual([edits.length, edits[0].before, edits[0].after], [41, { amount: 10 }, { amount: 11 }]);
  // تاریخچه یک سند: فقط همان نوع و همان شناسه، و ورودی نامعتبر چیزی نشان نمی‌دهد
  const ofDoc = docs => audit.listFinanceAudit(db, 'w', { docs }).items.map(row => row.doc_type + ':' + row.doc_id);
  assert.deepEqual(ofDoc('account_transfers:7'), ['account_transfers:7']);
  assert.deepEqual(ofDoc('account_transfers:7,account_transfers:8').sort(), ['account_transfers:7', 'account_transfers:8']);
  for (const bad of ['payments:7', 'account_transfers:', "account_transfers:7' OR 1=1", 'x:7', 'account_transfers']) assert.deepEqual(ofDoc(bad), [], bad);
  assert.match(db.prepare("EXPLAIN QUERY PLAN SELECT * FROM workspace_finance_audit WHERE storage_key='w' AND ((doc_type='payments' AND doc_id='1') OR (doc_type='invoices' AND doc_id='2')) ORDER BY id DESC LIMIT 51").all().map(row => row.detail).join(), /idx_workspace_finance_audit/);
  // سقف ردیف‌ها
  const put = db.prepare("INSERT INTO workspace_finance_audit (storage_key,at,action,doc_type) VALUES (?,1,'create','payments')");
  db.transaction(() => { put.run('other'); for (let i = 0; i < audit.MAX_ROWS_PER_WORKSPACE; i++) put.run('w'); })();
  for (let i = 0; i < 11; i++) audit.recordFinanceChanges(db, 'w', { id: 'u' }, { account_transfers: transfers(49) }, { account_transfers: transfers(49, 12 + i) });
  const count = key => db.prepare('SELECT COUNT(*) n FROM workspace_finance_audit WHERE storage_key=?').get(key).n;
  assert.ok(count('w') <= audit.MAX_ROWS_PER_WORKSPACE + 550, String(count('w')));
  assert.equal(count('other'), 1);
  require('../utils/businessStore').deleteBusinessWorkspace(db, 'w');
  assert.equal(count('w'), 0);
});

test('opening or moving the lock back needs an explicit confirm, and both are written in the log', () => {
  const db = new Database(':memory:');
  const set = (date, confirm) => audit.setFinanceLock(db, 'w', { date, confirm, actor: { id: 'u', name: 'مدیر' } });
  assert.throws(() => set('1405/40/01'), /invalid_finance_lock_date/);
  assert.throws(() => set('1499/01/01'), /finance_lock_future/);
  assert.equal(set('۱۴۰۵/۶/۳۱').date, '1405/06/31');
  assert.equal(set('1405/06/31').date, '1405/06/31'); // تکرار، ردیف تازه نمی‌سازد
  assert.throws(() => set('1405/05/31'), /confirm_required/);
  assert.throws(() => set(''), /confirm_required/);
  assert.equal(set('1405/05/31', true).key, 14050531);
  assert.equal(set('', true), null);
  assert.deepEqual(audit.listFinanceAudit(db, 'w', { type: 'period_lock' }).items.reverse().map(row => [row.action, row.before.lock_date, row.after.lock_date]),
    [['lock', '', '1405/06/31'], ['unlock', '1405/06/31', '1405/05/31'], ['unlock', '1405/05/31', '']]);
});

// ── سمت برنامه ──
const read = file => require('node:fs').readFileSync(require('node:path').join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
function client({ team = null, lock = '1405/06/31', db }) {
  const store = new Map([['tp_finance_lock_acc', lock]]), calls = [], alerts = [];
  const method = name => (...args) => { calls.push([name, ...args]); return Promise.resolve({ ok: true }); };
  const group = (name, methods) => Object.fromEntries(methods.map(item => [item, method(name + '.' + item)]));
  const api = { payments: group('payments', ['add', 'update', 'delete']), packages: group('packages', ['add', 'update', 'delete']),
    purchases: group('purchases', ['add', 'update', 'delete']), students: group('students', ['add', 'update', 'delete', 'bulkArchiveAction']) };
  const context = require('node:vm').createContext({
    ...require('../../app-allocations'), console, window: { _activeDBKey: 'acc', api }, DB_KEY: 'acc', _db: db, calls, alerts, saved: [],
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) },
    DateService: { disp: value => value }, _faDigits: String, fa: String, fmt: String, _moneyCurrency: value => value || 'تومان',
    _teamAccessSession: () => team, tpAlert: message => { alerts.push(message); return Promise.resolve(); },
    _formatJalali: () => '1405/10/09', _todayJalali: () => [1405, 10, 9], _readDurableBusinessDeltaQueue: () => [], _canAutoRefresh: () => false,
    _writePartialServerSyncBaseline: patch => context.saved.push(patch), _persistDatabaseSnapshot: () => {},
  });
  require('node:vm').runInContext(app.slice(app.indexOf('// ── قفل دوره مالی ──'), app.indexOf('// ── Navigation ──')), context);
  return { context, api, calls, alerts };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('the app stops every closed-period path before saving, once, and lets the rest through', async () => {
  const db = { payments: [{ id: 1, student_id: 7, amount: 5, date_jalali: '1405/06/01' }, { id: 2, student_id: 8, amount: 5, date_jalali: '1405/07/01' }],
    packages: [{ id: 3, student_id: 7, total_amount: 9, start_date: '1405/05/01' }], purchases: [], expenses: [] };
  const { api, calls, alerts } = client({ db });
  const blocked = [() => api.payments.add({ amount: 1, date: '1405/06/31' }), () => api.payments.update({ id: 1, amount: 6 }), () => api.payments.update({ id: 2, date: '1405/06/01' }),
    () => api.payments.delete(1), () => api.packages.update({ id: 3, total_amount: 1 }), () => api.packages.delete(3), () => api.purchases.add({ date: '1405/01/01' }),
    () => api.students.delete(7), () => api.students.bulkArchiveAction({ action: 'delete', ids: [8, 7] }), () => api.students.update({ id: 7, packages: [], keep_package_ids: [] })];
  for (const run of blocked) { await assert.rejects(run(), error => error.financeLock === true); await flush(); }
  assert.equal(calls.length, 0);
  assert.equal(alerts.length, blocked.length);
  assert.match(alerts[0], /قفل را باز کن/);
  for (const run of [() => api.payments.add({ amount: 1, date: '1405/07/01' }), () => api.payments.update({ id: 1, package_id: 4 }), () => api.payments.delete(2),
    () => api.packages.update({ id: 3, payment_due_date: '1405/12/01' }), () => api.packages.add({}), () => api.students.delete(8), () => api.students.bulkArchiveAction({ action: 'category', ids: [7] }),
    () => api.students.update({ id: 7, pinned_note: 'x' }), () => api.students.update({ id: 7, packages: [], keep_package_ids: [3] })]) await run();
  assert.equal(calls.length, 9);
  assert.equal(alerts.length, blocked.length);
  const open = client({ db, lock: '' });
  await open.api.payments.delete(1);
  assert.equal(open.calls.length, 1);
  assert.match((() => { const staff = client({ db, team: { ownerUserId: 'x' } }); void staff.api.payments.delete(1).catch(() => {}); return staff.alerts[0]; })(), /به مدیر بگو/);
});

test('what the server refused goes back on this device and the person is told which one', () => {
  const kept = { id: 1, amount: 5, date_jalali: '1405/06/01' };
  const db = { payments: [{ ...kept, amount: 9 }, { id: 4, amount: 70, date_jalali: '1405/06/02' }], expenses: [], _deletedItems: { expenses: { 8: 'x', 9: 'x' } }, reminders: [{ id: 6 }] };
  const { context, alerts } = client({ db, lock: '' });
  context._applyFinanceLockAnswer({ success: true, finance_lock: '1405/06/31', finance_rejected: [
    { collection: 'payments', id: '1', action: 'update', row: kept }, { collection: 'payments', id: '4', action: 'create', row: null },
    { collection: 'expenses', id: '8', action: 'delete', row: { id: 8, amount: 3, date_jalali: '1405/01/01' } }, { collection: 'reminders', id: '6', action: 'create', row: null, related: true }] });
  assert.deepEqual(clone([db.payments, db.expenses.map(row => row.id), db._deletedItems, db.reminders]), [[kept], [8], { expenses: { 9: 'x' } }, []]);
  assert.equal(context._financeLockDate(), '1405/06/31');
  assert.equal((alerts[0].match(/•/g) || []).length, 3);
  assert.match(alerts[0], /ثبت دریافت 70 تومان · 1405\/06\/02/);
  assert.deepEqual(clone(context.saved[0].collections.payments), { upsert: [kept], delete: ['4'] });
  context._applyFinanceLockAnswer({ success: true, finance_lock: '' }); // قفل روی دستگاه دیگری باز شده
  assert.equal(context._financeLockDate(), '');
  context._applyFinanceLockAnswer({ success: true }); // سرور قدیمی
  assert.equal(alerts.length, 1);
});

test('each document form has its own history line, for the owner only', () => {
  const line = (team, ...docs) => {
    const { context } = client({ db: {}, team });
    Object.assign(context, { _sbUser: { id: 'u' }, _invoiceText: value => value });
    return context._financeDocHistoryHtml(...docs);
  };
  assert.match(line(null, ['invoices', 'a-1'], ['invoice_returns', 'r-1']), /data-docs="invoices:a-1,invoice_returns:r-1"[^>]*ontoggle="_faDocLogOpen\(this\)"/);
  assert.equal(line({ ownerUserId: 'x' }, ['payments', 1]), '');
  assert.equal(line(null, ['payments', null]), '');
  assert.equal(line(null, ['payments', '1" onclick="x']), '');
  for (const [file, docs] of [['app-finance.js', ['payments', 'packages']], ['app-suppliers.js', ['purchases', 'expenses']], ['app-extra.js', ['expenses']], ['app.js', ['invoices']]]) {
    for (const type of docs) assert.match(read(file), new RegExp(`_financeDocHistoryHtml(?:\\?\\.)?\\(\\['${type}'`), file + type);
  }
});

test('the report and lock tool are offered to the owner only, and direct writers are guarded too', () => {
  assert.match(app, /\.\.\.\(!_teamAccessSession\(\) \? \[\['history','گزارش تغییرات مالی'/);
  const extra = read('app-extra.js');
  const body = name => { const at = extra.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm')); assert.notEqual(at, -1, name); return extra.slice(at, extra.indexOf('\n}\n', at)); };
  for (const name of ['openFinanceAuditLog', 'openFinanceLockForm']) assert.match(body(name), /if \(_teamAccessSession\(\)\) \{ showToast\(/);
  // این‌ها window.api را صدا نمی‌زنند و مستقیم در داده می‌نویسند.
  for (const name of ['saveExpense', 'deleteExpense', 'saveAccountTransfer', 'deleteAccountTransfer', 'saveLoanPayment', 'deleteLoan']) assert.match(body(name), /_financeLockStops/, name);
  const css = read('app.css');
  assert.doesNotMatch(css.slice(css.indexOf('/* ── گزارش تغییرات مالی و قفل دوره ── */')), /(?:margin|padding)-(?:left|right)/);
});
