'use strict';
// گزارش تغییرات مالی و قفل دوره روی سرور واقعی: همگام‌سازی، فاکتور، بازگردانی نسخه و دسترسی.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const clone = value => JSON.parse(JSON.stringify(value));

test('real server: who did what, owner-only report, and the lock for sync, invoices and restores', async t => {
  const SECRET = 'finance-audit-lock-secret-finance-audit-lock';
  process.env.JWT_SECRET = SECRET;
  const Database = require('better-sqlite3');
  const { sign } = require('../utils/jwt');
  const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
  const { ensureDocumentStoreSchema, writeWorkspaceDocument, loadWorkspaceDocument } = require('../utils/documentStore');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-finance-audit-'));
  const file = path.join(dir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner', is_active INTEGER DEFAULT 1,
    token_version INTEGER DEFAULT 0, business_name TEXT, business_type TEXT, plan TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  require('../utils/accountTrash').ensureAccountTrashSchema(db);
  ensureTeamAccessSchema(db);
  ensureDocumentStoreSchema(db);
  for (const [id, name] of [['owner', 'فاطمه'], ['seller', 'هستی']]) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, `${id}@example.test`, 'x', name);
  db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
    VALUES ('owner','default','seller@example.test','1','inv','active',?)`).run(JSON.stringify(['payments', 'dashboard']));
  const key = workspaceStorageKey('owner', 'default');
  const seed = {
    team_members: [{ id: 'inv', email: 'seller@example.test', staff_id: '1', permissions: ['payments', 'dashboard'] }],
    students: [{ id: 1, name: 'علی', lname: 'رضایی' }], financial_accounts: [{ id: 3, name: 'بانک ملت', currency: 'تومان' }, { id: 4, name: 'صندوق', currency: 'تومان' }],
    package_types: [{ id: 6, label: 'مشاوره', unit: 'count' }], packages: [], invoices: [],
    payments: [{ id: 1, student_id: 1, amount: 100, account_id: 3, date_jalali: '1405/06/10', updated_at: '2026-01-01T00:00:00.000Z' }],
    expenses: [{ id: 2, amount: 40, category: 'اجاره', date_jalali: '1405/06/05', updated_at: '2026-01-01T00:00:00.000Z' }],
    account_transfers: [{ id: 9, amount: 5, from_account_id: 3, to_account_id: 4, date_jalali: '1405/06/20' }],
    meta: { modules: { invoices: true } },
  };
  writeWorkspaceDocument(db, key, seed, { replaceAll: true });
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
  const call = async (user, method, route, body) => {
    const res = await fetch(`${url}/api/data/owner${route}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${sign({ id: user })}` },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json() };
  };
  const stored = () => { const own = new Database(file, { readonly: true }); try { return loadWorkspaceDocument(own, key); } finally { own.close(); } };
  let clock = Date.parse('2027-01-01T00:00:00.000Z');
  const at = () => new Date(clock += 1000).toISOString();
  const delta = async (user, collections, gone) => call(user, 'POST', '/delta', { base_etag: stored().etag, collections,
    scalars: gone ? { _deletedItems: Object.fromEntries(Object.entries(gone).map(([name, ids]) => [name, Object.fromEntries(ids.map(id => [id, at()]))])) } : {} });
  const upsert = (collection, ...rows) => ({ [collection]: { upsert: rows.map(row => ({ ...row, updated_at: at() })), delete: [] } });
  const log = async (query = '') => (await call('owner', 'GET', '/finance-audit' + query)).body;
  const brief = row => [row.actor_name, row.action, row.doc_type, row.doc_id];
  const payment = id => stored().data.payments.find(row => row.id === id);

  // ── تاریخچه ──
  assert.equal((await delta('seller', upsert('payments', { ...seed.payments[0], amount: 150, account_id: 4 }, { id: 5, student_id: 1, amount: 70, date_jalali: '1405/07/02' }))).status, 200);
  assert.equal((await delta('owner', { expenses: { upsert: [], delete: ['2'] } }, { expenses: ['2'] })).status, 200);
  let page = await log();
  assert.deepEqual(page.items.map(brief), [['فاطمه', 'delete', 'expenses', '2'], ['هستی', 'create', 'payments', '5'], ['هستی', 'update', 'payments', '1']]);
  assert.deepEqual([page.items[2].title, page.items[2].before, page.items[2].after],
    ['علی رضایی', { amount: 100, account: 'بانک ملت' }, { amount: 150, account: 'صندوق' }]);
  assert.deepEqual([page.items[0].title, page.items[0].before.amount, page.items[0].before.date, page.items[0].after], ['اجاره', 40, '1405/06/05', null]);
  assert.deepEqual(page.actors.map(row => row.id).sort(), ['owner', 'seller']);
  // تغییری که پول را عوض نمی‌کند ردیف نمی‌سازد
  await delta('owner', upsert('payments', { ...payment(5), allocations: [] }));
  assert.equal((await log()).items.length, 3);
  assert.deepEqual((await log('?type=expenses')).items.map(brief), [['فاطمه', 'delete', 'expenses', '2']]);
  assert.equal((await log('?actor=seller')).items.length, 2);
  assert.deepEqual((await log('?docs=payments:1')).items.map(brief), [['هستی', 'update', 'payments', '1']]);
  assert.equal((await call('seller', 'GET', '/finance-audit?docs=payments:1')).status, 403);
  assert.equal((await log(`?from=${Date.now() + 60000}`)).items.length, 0);
  assert.equal((await log(`?from=${Date.now() - 600000}&to=${Date.now() + 60000}`)).items.length, 3);

  // ── فقط صاحب حساب، و بیرون از سند همگام‌شونده ──
  assert.equal((await call('seller', 'GET', '/finance-audit')).status, 403);
  assert.equal((await call('seller', 'POST', '/finance-lock', { date: '1405/06/31' })).status, 403);
  assert.equal(JSON.stringify(stored().data).includes('finance_audit'), false);

  // ── فاکتور ──
  const invoiceInput = (id, date, extra = {}) => ({ action: 'final', id, student_id: 1, currency: 'تومان', date_jalali: date,
    lines: [{ type_id: 6, quantity: 2, unit_price: 50 }, { type_id: 6, quantity: 1, unit_price: 20 }], ...extra });
  const oldInvoice = 'invoice-old-000000001';
  const made = await call('seller', 'POST', '/invoice-actions', invoiceInput(oldInvoice, '1405/06/15', { initial_payment: 110, payment_method: 'نقدی' }));
  assert.equal(made.status, 200, JSON.stringify(made.body));
  page = await log();
  // ردیف‌های فروش و دریافتِ تکه‌تکه جدا نوشته نمی‌شوند
  assert.equal(page.items.length, 5);
  assert.deepEqual(page.items.slice(0, 2).reverse().map(row => [row.action, row.doc_type, row.title, row.amount]),
    [['create', 'invoices', 'فاکتور 1 — علی رضایی', 120], ['create', 'payments', 'علی رضایی', 110]]);

  // ── بستن قفل ──
  assert.equal((await call('owner', 'POST', '/finance-lock', { date: '1405/06/31' })).body.lock.date, '1405/06/31');
  assert.equal((await call('seller', 'GET', '/status')).body.finance_lock, '1405/06/31');
  assert.equal((await log()).items[0].action, 'lock');
  // همکار: سند دوره قفل برمی‌گردد، سند دوره بازِ همان ذخیره می‌ماند
  const mixed = await delta('seller', upsert('payments', { id: 20, student_id: 1, amount: 9, date_jalali: '1405/06/31' }, { id: 21, student_id: 1, amount: 8, date_jalali: '1405/07/01' }));
  assert.equal(mixed.status, 200);
  assert.deepEqual(mixed.body.finance_rejected, [{ collection: 'payments', id: '20', action: 'create', row: null }]);
  assert.equal(mixed.body.finance_lock, '1405/06/31');
  // خود مدیر هم بدون باز کردن قفل نمی‌تواند: ویرایش، بیرون بردن تاریخ، حذف
  const first = payment(1);
  for (const change of [{ amount: 1 }, { date_jalali: '1405/08/01' }]) {
    const answer = await delta('owner', upsert('payments', { ...first, ...change }));
    assert.deepEqual([answer.status, answer.body.finance_rejected[0].row], [200, first]);
  }
  await delta('owner', { payments: { upsert: [], delete: ['1'] }, account_transfers: { upsert: [], delete: ['9'] }, students: { upsert: [], delete: ['1'] } },
    { payments: ['1'], account_transfers: ['9'], students: ['1'] });
  const after = stored().data;
  assert.deepEqual(after.payments.find(row => row.id === 1), first);
  assert.deepEqual([after.account_transfers, after.students.length, after._deletedItems?.payments?.['1'], after._deletedItems?.students?.['1']],
    [seed.account_transfers, 1, undefined, undefined]);
  assert.deepEqual(after.payments.map(row => row.id).filter(id => id === 20 || id === 21), [21]);
  // ذخیره سند کامل
  const whole = clone(stored().data);
  whole.payments = whole.payments.map(row => (row.id === 1 ? { ...row, amount: 7, updated_at: at() } : row));
  delete whole.account_transfers;
  assert.equal((await call('owner', 'PUT', '', { data: whole, base_etag: stored().etag })).status, 200);
  assert.deepEqual([payment(1).amount, stored().data.account_transfers], [150, seed.account_transfers]);
  assert.equal((await log('?type=payments')).items.filter(row => row.doc_id === '1').length, 1); // تلاش ناموفق، تغییر حساب نمی‌شود

  // ── فاکتور در دوره قفل: صدور، ابطال و حذف نه؛ شماره فاکتور هم نمی‌سوزد ──
  const action = body => call('owner', 'POST', '/invoice-actions', body);
  const refused = answer => assert.deepEqual([answer.status, answer.body.error], [409, 'finance_period_locked']);
  refused(await action(invoiceInput('invoice-late-00000001', '1405/06/01')));
  const { receipt_revision: revision } = (await action({ action: 'preview', id: oldInvoice })).body;
  refused(await action({ action: 'void', id: oldInvoice, reason: 'اشتباه', receipt_revision: revision }));
  refused(await action({ action: 'delete', id: oldInvoice }));
  assert.equal((await action(invoiceInput('invoice-new-000000001', '1405/07/05'))).body.invoice.number, 2);
  // پیش‌فاکتور و مرجوعی امروزِ فاکتور قدیمی آزاد است؛ مرجوعی با تاریخ دوره قفل نه
  assert.equal((await action({ ...invoiceInput('invoice-quote-0000001', '1405/06/01'), action: 'quote' })).status, 200);
  const giveBack = (date, id) => ({ action: 'return', id: oldInvoice, return_id: id, date_jalali: date, settlement: 'credit', lines: [{ line: 1, quantity: 1 }] });
  refused(await action(giveBack('1405/06/20', 'return-locked-000001')));
  assert.equal((await action(giveBack('1405/07/20', 'return-open-00000001'))).status, 200);
  assert.equal((await action({ action: 'cancel-return', id: oldInvoice, return_id: 'return-open-00000001' })).status, 200);
  assert.deepEqual((await log('?type=returns')).items.map(row => [row.action, row.doc_type, row.amount, row.doc_date]),
    [['cancel', 'invoice_returns', 20, '1405/07/20'], ['create', 'invoice_returns', 20, '1405/07/20']]);

  // ── باز کردن قفل و بازگردانی نسخه‌ای که دوره قفل را عوض می‌کند ──
  const version = (await call('owner', 'POST', '/versions', {})).body.version;
  assert.equal((await call('owner', 'POST', '/finance-lock', { date: '' })).body.error, 'finance_lock_confirm_required');
  assert.equal((await call('owner', 'POST', '/finance-lock', { date: '', confirm: true })).body.lock, null);
  assert.equal((await call('owner', 'GET', '/status')).body.finance_lock, '');
  assert.equal((await delta('owner', upsert('payments', { ...first, amount: 999 }))).body.finance_rejected, undefined);
  assert.equal(payment(1).amount, 999);
  await call('owner', 'POST', '/finance-lock', { date: '1405/06/31' });
  refused(await call('owner', 'POST', `/versions/${version.id}/restore`, {}));
  await call('owner', 'POST', '/finance-lock', { date: '', confirm: true });
  assert.equal((await call('owner', 'POST', `/versions/${version.id}/restore`, {})).status, 200);
  assert.deepEqual((await log()).items.slice(0, 2).map(row => row.action), ['restore', 'unlock']);

  // ── ویرایش و حذف با سند کامل ──
  const full = clone(stored().data);
  full.payments = full.payments.map(row => (row.id === 5 ? { ...row, amount: 71, updated_at: at() } : row)).filter(row => row.id !== 21);
  full._deletedItems = { ...full._deletedItems, payments: { ...full._deletedItems?.payments, 21: at() } };
  assert.equal((await call('owner', 'PUT', '', { data: full, base_etag: stored().etag })).status, 200);
  const lines = (await log('?type=payments')).items.filter(row => ['5', '21'].includes(row.doc_id)).slice(0, 2);
  // هر چه در گزارش آمده باید واقعاً در پایگاه‌داده هم باشد
  assert.equal(payment(5).amount, 71);
  assert.equal(lines.some(row => row.action === 'delete'), !payment(21));
});
