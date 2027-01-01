// کنترل نهایی فروش در سرور: فروش هم‌زمان، سریال، انقضا، سپر قیمت و سریال بعد از مرجوعی (آزمون ۱۴۰۵/۱۰/۱۱)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const Database = require('better-sqlite3');
const shared = require('../../app-allocations');
const { transactInvoice } = require('../utils/invoices');
const { syncStockForRef, recordTeamSales } = require('../utils/stockLedger');
const { loadWorkspaceDocument, writeWorkspaceDocument, ensureDocumentStoreSchema } = require('../utils/documentStore');
const { ensureAccountTrashSchema } = require('../utils/accountTrash');
const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');

const SECRET = 'sale-integrity-test-secret';
process.env.JWT_SECRET = SECRET;
const { sign } = require('../utils/jwt');
const backendDir = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(backendDir, '..', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = name => {
  const start = app.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  return app.slice(start, app.indexOf('\n}', start) + 2);
};

const phone = { id: 1, label: 'گوشی A55', unit: 'count', track_stock: true, track_serial: true, warranty_months: 18, stock_qty: 1 };
const bought = (serials, extra = {}) => ({ id: 'buy-' + serials.join('-'), type_id: 1, delta: serials.length, serials, reason: 'purchase', created_at: '2026-12-01T00:00:00.000Z', ...extra });

function shop(t, { types = [phone], moves = [bought(['S1'])], meta = {}, ...extra } = {}) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  writeWorkspaceDocument(db, 'owner', { meta: { modules: { invoices: true }, mainCurrency: 'تومان', ...meta },
    students: [{ id: 1, name: 'سارا' }, { id: 2, name: 'علی' }], package_types: types, stock_moves: moves, packages: [], payments: [], ...extra });
  let n = 0;
  const data = () => loadWorkspaceDocument(db, 'owner').data;
  const act = (action, input, opts) => transactInvoice(db, 'owner', 'u', action, input, opts);
  const sell = (lines, { opts, ...more } = {}) => act('final', { id: `sale-request-${String(++n).padStart(4, '0')}`, student_id: 1, currency: 'تومان',
    date_jalali: '1405/10/11', lines: lines.map(line => ({ type_id: 1, quantity: 1, unit_price: 24500000, ...line })), ...more }, opts).invoice;
  const back = (invoice, lines, more = {}) => act('return', { id: invoice.id, return_id: `return-request-${++n}xx`, settlement: 'credit', date_jalali: '1405/10/11', lines, ...more });
  const serials = () => shared.computeSerialInventory(data().stock_moves, 1).available.map(row => row.serial).sort();
  const qty = (id = 1) => data().stock_moves.filter(row => row.type_id === id).reduce((sum, row) => sum + row.delta, 0);
  return { db, data, act, sell, back, serials, qty };
}
const refused = (run, code, status) => assert.throws(run, error => error.message === code && error.status === status);

test('the last serialized phone is sold once; the refused sale leaves nothing behind', t => {
  const { sell, data, qty, serials } = shop(t);
  const first = sell([{ serials: ['S1'] }]);
  assert.equal(first.lines[0].warranty_until, '1407/04/11');
  const before = data();
  refused(() => sell([{ serials: ['S1'] }]), 'invoice_stock_short', 409);
  assert.deepEqual(data(), before);
  assert.deepEqual([qty(), serials(), before.invoices.length, before.package_types[0].stock_qty], [0, [], 1, 0]);
});

test('a sold serial is refused even when other phones are in stock, also in two rows of one invoice or without stock tracking', t => {
  const { sell } = shop(t, { moves: [bought(['S1', 'S2', 'S3'])] });
  sell([{ serials: ['S1'] }]);
  refused(() => sell([{ serials: ['s1'] }]), 'invoice_serial_invalid', 409);
  refused(() => sell([{ serials: ['S2'] }, { serials: ['S2'] }]), 'invoice_serial_invalid', 409);
  refused(() => sell([{ serials: ['S9'] }]), 'invoice_serial_invalid', 409);
  sell([{ serials: ['S2'] }, { serials: ['S3'] }]);

  const loose = shop(t, { types: [{ ...phone, track_stock: false }], moves: [] });
  const made = loose.sell([{ serials: ['S1'] }]);
  refused(() => loose.sell([{ serials: ['S1'] }]), 'invoice_serial_invalid', 409);
  loose.back(made, [{ line: 0, quantity: 1 }]);
  loose.sell([{ serials: ['S1'] }]);
});

test('the number of serials must match the quantity', t => {
  const { sell, data } = shop(t, { moves: [bought(['S1', 'S2'])] });
  const before = data();
  refused(() => sell([{ quantity: 2, serials: ['S1'] }]), 'invoice_serial_invalid', 409);
  refused(() => sell([{ quantity: 2 }]), 'invoice_serial_invalid', 409);
  refused(() => sell([{ quantity: 1, serials: ['S1', 'S2'] }]), 'invoice_serial_invalid', 409);
  assert.deepEqual(data(), before);
  sell([{ quantity: 2, serials: ['S1', 'S2'] }]);
});

test('expired goods do not count as sellable: 20 healthy and 3 expired', t => {
  const lot = (batch_no, delta, expiry_date) => ({ id: batch_no, type_id: 1, delta, batch_no, expiry_date, reason: 'purchase', created_at: '2026-12-01T00:00:00.000Z' });
  const glue = { id: 1, label: 'چسب', unit: 'count', track_stock: true, track_expiry: true, stock_qty: 23 };
  const { sell, qty } = shop(t, { types: [glue], moves: [lot('A1', 12, '1499/01/01'), lot('B2', 8, '1499/06/01'), lot('C3', 3, '1404/01/01')] });
  assert.throws(() => sell([{ quantity: 21, unit_price: 180000 }]), error => error.message === 'invoice_stock_expired' && error.detail.available === 20 && error.detail.expired === 3);
  refused(() => sell([{ quantity: 20, unit_price: 1 }, { quantity: 1, unit_price: 1 }]), 'invoice_stock_expired', 409);
  assert.equal(qty(), 23);
  sell([{ quantity: 20, unit_price: 180000 }]);
  assert.equal(qty(), 3);
  refused(() => sell([{ quantity: 1, unit_price: 180000 }]), 'invoice_stock_expired', 409);
});

test('goods without stock tracking and quotes are never refused', t => {
  const { sell, act } = shop(t, { types: [{ id: 1, label: 'نصب', unit: 'count' }], moves: [] });
  sell([{ quantity: 500 }]);
  const other = shop(t);
  other.act('quote', { id: 'quote-request-00001', student_id: 1, currency: 'تومان', date_jalali: '1405/10/11', lines: [{ type_id: 1, quantity: 9, unit_price: 1 }] });
  assert.equal(other.qty(), 1);
});

test('below-cost shield holds for staff on the server, to the last toman, including discounts', t => {
  const rice = { id: 1, label: 'برنج', unit: 'kg', track_stock: true, stock_qty: 100, replacement_cost: 150000, buy_price: 140000 };
  const moves = [{ id: 'o', type_id: 1, delta: 100, reason: 'opening' }];
  const staff = { isStaff: true };
  for (const mode of ['strict', 'block_staff']) {
    const { sell, qty } = shop(t, { types: [rice], moves, meta: { finance_policy: { below_cost_mode: mode } } });
    assert.throws(() => sell([{ quantity: 3, unit_price: 100000 }], { opts: staff }), error => {
      assert.deepEqual([error.message, error.status, error.detail], ['invoice_below_floor', 403, { label: 'برنج' }]); // قیمت خرید لو نمی‌رود
      return true;
    });
    refused(() => sell([{ quantity: 1, unit_price: 149999 }], { opts: staff }), 'invoice_below_floor', 403);
    refused(() => sell([{ quantity: 3, unit_price: 220000 }], { discount: 210001, opts: staff }), 'invoice_below_floor', 403);
    refused(() => sell([{ quantity: 3, unit_price: 220000, discount: 210001 }], { opts: staff }), 'invoice_below_floor', 403);
    assert.equal(qty(), 100);
    sell([{ quantity: 1, unit_price: 150000 }], { opts: staff });
    sell([{ quantity: 3, unit_price: 220000 }], { discount: 210000, opts: staff });
    sell([{ quantity: 3, unit_price: 100000 }]); // مدیر در برنامه تأیید کرده است
  }
  const margin = shop(t, { types: [rice], moves, meta: { finance_policy: { below_cost_mode: 'strict', min_margin_pct: 10 } } });
  refused(() => margin.sell([{ quantity: 1, unit_price: 164999 }], { opts: staff }), 'invoice_below_floor', 403);
  margin.sell([{ quantity: 1, unit_price: 165000 }], { opts: staff });
  // حداقل سود دسته بر عدد عمومی مقدم است (تنظیمات ← فروش و مالی)
  if (shared.policyMinMarginFor) {
  const byCategory = shop(t, { types: [{ ...rice, category: 'خوراکی' }], moves, meta: { finance_policy: { below_cost_mode: 'strict', min_margin_pct: 10, category_margins: { 'خوراکی': 20 } } } });
  refused(() => byCategory.sell([{ quantity: 1, unit_price: 179999 }], { opts: staff }), 'invoice_below_floor', 403);
  byCategory.sell([{ quantity: 1, unit_price: 180000 }], { opts: staff });
  }
  const warn = shop(t, { types: [rice], moves });
  warn.sell([{ quantity: 3, unit_price: 100000 }], { opts: staff });
});

test('a returned phone can be sold again, its warranty closes, and cancelling the return takes it back', t => {
  const { sell, back, act, serials, qty, data } = shop(t);
  const first = sell([{ serials: ['S1'] }]);
  const entry = back(first, [{ line: 0, quantity: 1 }]).return;
  assert.deepEqual([entry.lines[0].serials, serials(), qty()], [['S1'], ['S1'], 1]);
  const found = shared.searchSerialHistory('S1', data())[0];
  assert.deepEqual([found.status, found.returned, found.warranty_until], ['in_stock', true, '']);

  act('cancel-return', { id: first.id, return_id: entry.id });
  assert.deepEqual([serials(), qty()], [[], 0]);
  refused(() => sell([{ serials: ['S1'] }]), 'invoice_stock_short', 409);

  const again = back(first, [{ line: 0, quantity: 1 }]).return;
  const second = sell([{ serials: ['S1'] }], { student_id: 2 });
  const sold = shared.searchSerialHistory('S1', data())[0];
  assert.deepEqual([sold.status, sold.customer_name, sold.warranty_until], ['sold', 'علی', '1407/04/11']);
  // دستگاه نزد خریدار دوم است؛ لغو مرجوعی اول یا ابطال فاکتور اول نباید آن را جابه‌جا کند.
  refused(() => act('cancel-return', { id: first.id, return_id: again.id }), 'invoice_return_resold', 409);
  const { receipt_revision } = act('preview', { id: first.id });
  act('void', { id: first.id, reason: 'آزمایش', receipt_revision });
  assert.deepEqual([serials(), qty()], [[], 0]);
  act('delete', { id: second.id });
  assert.deepEqual([serials(), qty()], [['S1'], 1]);
});

test('a partial return needs the serials that came back; void afterwards returns only the rest', t => {
  const { sell, back, act, serials, qty } = shop(t, { moves: [bought(['S1', 'S2', 'S3'])] });
  const sale = sell([{ quantity: 3, serials: ['S1', 'S2', 'S3'] }]);
  for (const picked of [undefined, ['S9'], ['S1', 'S2']]) refused(() => back(sale, [{ line: 0, quantity: 1, serials: picked }]), 'invoice_return_serials_required', 409);
  back(sale, [{ line: 0, quantity: 1, serials: ['S2'] }]);
  assert.deepEqual([serials(), qty()], [['S2'], 1]);
  refused(() => back(sale, [{ line: 0, quantity: 1, serials: ['S2'] }]), 'invoice_return_serials_required', 409);
  const { receipt_revision } = act('preview', { id: sale.id });
  act('void', { id: sale.id, reason: 'آزمایش', receipt_revision });
  assert.deepEqual([serials(), qty()], [['S1', 'S2', 'S3'], 3]);
  act('void', { id: sale.id, reason: 'آزمایش', receipt_revision });
  assert.equal(qty(), 3);
});

test('quick sales: partial return, delete and restore keep serials right, the same on server and app', () => {
  const ctx = vm.createContext({ ...shared, window: {}, _db: {}, _todayJalali: () => [1405, 10, 11], _formatJalali: (...p) => p.join('/') });
  vm.runInContext([app.match(/^const STOCK_MOVE_REASONS = .+$/m)[0],
    ...['_stockQty', '_stockMoveId', '_stockToday', '_recordStockMove', '_syncStockForRef'].map(fn)].join('\n'), ctx);
  const fresh = () => ({ package_types: [{ ...phone, stock_qty: 3 }], stock_moves: [bought(['S1', 'S2', 'S3'])] });
  const server = fresh(), local = fresh();
  for (const [qty, serials, left] of [[2, ['S1', 'S2'], 'S3'], [1, ['S1'], 'S2,S3'], [2, ['S1', 'S2'], 'S3'], [0, [], 'S1,S2,S3'], [1, ['S3'], 'S1,S2']]) {
    const lines = qty ? [{ type_id: 1, qty: -qty, serials }] : [];
    syncStockForRef(server, 'package', 7, lines);
    ctx._syncStockForRef('package', 7, lines, { db: local, reason: 'sale' });
    for (const d of [server, local]) {
      assert.equal(shared.computeSerialInventory(d.stock_moves, 1).available.map(row => row.serial).sort().join(), left);
      assert.equal(d.package_types[0].stock_qty, left.split(',').length);
    }
  }
  // حذف فروش توسط همکار از مسیر ذخیره عادی
  const sale = { id: 8, type_id: 1, quantity: 1, serials: ['S1'] };
  const store = fresh();
  recordTeamSales({ packages: [] }, Object.assign(store, { packages: [sale] }), () => store);
  recordTeamSales({ packages: [sale] }, Object.assign(store, { packages: [] }), () => store);
  assert.equal(shared.computeSerialInventory(store.stock_moves, 1).available.length, 3);
});

test('the invoice form offers the serial fields, and the return forms send the chosen serials', () => {
  assert.match(fn('addInvoiceLine'), /class="form-input invoice-line-serials"/);
  assert.match(fn('addInvoiceLine'), /class="form-input invoice-line-warranty"/);
  const ctx = vm.createContext({ ...shared, _invoiceText: value => value, escapeHtml: value => String(value).replace(/"/g, '&quot;').replace(/</g, '&lt;') });
  vm.runInContext(fn('_returnSerialsHtml'), ctx);
  assert.equal(ctx._returnSerialsHtml(['S1'], 0, 'x()'), '');
  const html = ctx._returnSerialsHtml(['S1', '"><b>'], 0, 'x()');
  assert.equal(html.match(/type="checkbox"/g).length, 2);
  assert.doesNotMatch(html, /"><b>/);
  assert.match(fn('saveInvoiceReturn'), /serials/);
  assert.match(fn('saveSaleReturn'), /pickReturnSerials/);
});

test('over HTTP, 2, 10 and 100 sellers at once get exactly the stock there is', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-sale-integrity-'));
  const file = path.join(dir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner',
    is_active INTEGER DEFAULT 1, token_version INTEGER DEFAULT 0, business_name TEXT, business_type TEXT, plan TEXT,
    created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  ensureAccountTrashSchema(db); ensureTeamAccessSchema(db); ensureDocumentStoreSchema(db);
  for (const id of ['owner', 'seller']) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, `${id}@example.test`, 'x', id);
  db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
    VALUES ('owner','default','seller@example.test','1','inv','active',?)`).run(JSON.stringify(['payments', 'students']));
  const key = workspaceStorageKey('owner', 'default');
  const ids = [1, 2, 3];
  writeWorkspaceDocument(db, key, { meta: { modules: { invoices: true }, mainCurrency: 'تومان' }, packages: [], payments: [], invoices: [],
    team_members: [{ id: 'inv', email: 'seller@example.test', staff_id: '1', permissions: ['payments', 'students'] }], students: [{ id: 1, name: 'مشتری' }],
    package_types: [...ids.map(id => ({ ...phone, id })), { id: 9, label: 'کابل', unit: 'count', track_stock: true, stock_qty: 7 }],
    stock_moves: [...ids.map(id => bought(['S' + id], { id: 'b' + id, type_id: id })), { id: 'c', type_id: 9, delta: 7, reason: 'opening' }] }, { replaceAll: true });
  db.close();
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], { cwd: backendDir, stdio: 'ignore', env: { ...process.env, NODE_ENV: 'test', PORT: String(port), JWT_SECRET: SECRET,
    DB_PATH: file, DB_SNAPSHOT_DISABLED: '1', STORAGE_ROOT: path.join(dir, 'storage'), LOG_DIR: path.join(dir, 'logs') } });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => child.exitCode == null ? child.once('exit', resolve) : resolve());
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(base + '/api/health').then(res => res.ok, () => false);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'server did not start');
  const sell = async (user, id, line) => {
    const res = await fetch(`${base}/api/data/owner/invoice-actions`, { method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${sign({ id: user })}` },
      body: JSON.stringify({ action: 'final', id, student_id: 1, currency: 'تومان', date_jalali: '1405/10/11', lines: [{ quantity: 1, unit_price: 24500000, ...line }] }) });
    return { status: res.status, body: await res.json() };
  };
  const read = () => { const own = new Database(file, { readonly: true }); try { return loadWorkspaceDocument(own, key).data; } finally { own.close(); } };
  for (const [i, sellers] of [2, 10, 100].entries()) {
    const type_id = ids[i];
    const results = await Promise.all(Array.from({ length: sellers }, (_, n) =>
      sell(n % 2 ? 'seller' : 'owner', `race-request-${type_id}-${String(n).padStart(4, '0')}`, { type_id, serials: ['S' + type_id] })));
    assert.equal(results.filter(r => r.status === 200).length, 1, JSON.stringify(results[0].body));
    assert.ok(results.filter(r => r.status !== 200).every(r => r.status === 409 && r.body.error === 'invoice_stock_short' && r.body.detail.label === 'گوشی A55'));
  }
  const cables = await Promise.all(Array.from({ length: 20 }, (_, n) => sell(n % 2 ? 'seller' : 'owner', `cable-request-${String(n).padStart(4, '0')}`, { type_id: 9, unit_price: 1000 })));
  assert.equal(cables.filter(r => r.status === 200).length, 7);
  const data = read();
  assert.deepEqual(data.package_types.map(row => row.stock_qty), [0, 0, 0, 0]);
  assert.equal(data.invoices.length, 10);
  assert.deepEqual(data.invoices.map(row => row.number).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); // رد شدن، شماره فاکتور را نمی‌سوزاند
  assert.equal(data.packages.length, 10);
});

// ── فروش تکی رد نمی‌شود، ولی مورد ناسازگار برای مدیر علامت می‌خورد ──
const quick = (id, serials, extra = {}) => ({ id, type_id: 1, student_id: id, quantity: 1, serials, start_date: '1405/10/11', created_at: `2026-12-31T10:00:0${id}.000Z`, ...extra });
const ledger = (stock, rows) => rows.forEach(row => syncStockForRef(stock, 'package', row.id, [{ type_id: row.type_id, qty: -row.quantity, serials: row.serials }]));

test('the same serial in two quick sales is flagged; returning one clears it and the phone stays with the other customer', () => {
  const data = { package_types: [{ ...phone, stock_qty: 2 }], stock_moves: [bought(['S1', 'S2'])], packages: [quick(1, ['S1']), quick(2, ['s1'])], invoices: [] };
  ledger(data, data.packages);
  const [row, ...rest] = shared.saleConflicts(data);
  assert.equal(rest.length, 0);
  assert.deepEqual([row.kind, row.serial, row.label, row.sales.map(s => s.id)], ['serial', 'S1', 'گوشی A55', [1, 2]]);
  data.packages.pop();
  syncStockForRef(data, 'package', 2, []);
  assert.deepEqual(shared.saleConflicts(data), []);
  // دستگاه هنوز نزد مشتری اول است و نباید دوباره قابل فروش دیده شود.
  assert.deepEqual(shared.computeSerialInventory(data.stock_moves, 1).available.map(item => item.serial), ['S2']);
  data.packages.pop();
  syncStockForRef(data, 'package', 1, []);
  assert.deepEqual(shared.computeSerialInventory(data.stock_moves, 1).available.map(item => item.serial), ['S1', 'S2']);
});

test('a quick sale against an invoice is flagged, a returned or void one is not, and old returns without serials accuse nobody', () => {
  const invoice = { id: 'inv', status: 'final', number: 4, student_id: 9, date_jalali: '1405/10/10', created_at: '2026-12-30', lines: [{ type_id: 1, quantity: 1, serials: ['S1'] }] };
  const data = more => ({ package_types: [phone], packages: [quick(1, ['S1']), { ...quick(5, ['S1']), invoice_id: 'inv' }], invoices: [{ ...invoice, ...more }] });
  const [row] = shared.saleConflicts(data());
  assert.deepEqual(row.sales.map(s => [s.kind, s.number]), [['invoice', 4], ['package', null]]);
  assert.deepEqual(shared.saleConflicts(data({ status: 'void' })), []);
  for (const serials of [['S1'], undefined]) assert.deepEqual(shared.saleConflicts(data({ returns: [{ id: 'r', lines: [{ line: 0, quantity: 1, serials }] }] })), []);
  assert.equal(shared.saleConflicts(data({ returns: [{ id: 'r', cancelled_at: 'x', lines: [{ line: 0, quantity: 1, serials: ['S1'] }] }] })).length, 1);
});

test('selling more than the stock is flagged with the sales that crossed it, until stock is corrected', () => {
  const cable = { id: 1, label: 'کابل', unit: 'count', track_stock: true, stock_qty: 1 };
  const move = (id, delta, extra = {}) => ({ id, type_id: 1, delta, created_at: `2026-12-31T10:00:0${id}.000Z`, reason: 'adjust', ...extra });
  const sold = (id, extra) => move(id, -1, { reason: 'sale', ref_type: 'package', ref_id: id, ...extra });
  const packages = [quick(2), quick(3), quick(4)];
  const data = { package_types: [cable], packages, invoices: [], stock_moves: [move(1, 1), sold(2), sold(3)] };
  const [row] = shared.saleConflicts(data, { sinceIso: '2026-12-01' });
  assert.deepEqual([row.kind, row.short, row.warehouse_id, row.sales.map(s => s.id)], ['stock', 1, 'main', [3]]);
  assert.deepEqual(shared.saleConflicts(data, { sinceIso: '2027-01-15' }), []); // منفی قدیمی
  assert.deepEqual(shared.saleConflicts({ ...data, stock_moves: [...data.stock_moves, move(5, 1)] }), []);
  assert.deepEqual(shared.saleConflicts({ ...data, stock_moves: [move(1, -5)] }), []); // منفی واردشده از اکسل، فروش نیست
  // کسری یک انبار با موجودی انبار دیگر پنهان نمی‌شود
  const wh = { warehouse_id: 'wh_shop' };
  assert.equal(shared.saleConflicts({ ...data, stock_moves: [move(1, 9), sold(2, wh)] })[0].warehouse_id, 'wh_shop');
  assert.deepEqual(shared.saleConflicts({ ...data, package_types: [{ ...cable, track_stock: false }] }), []);
});

test('only the owner sees conflicts, and every screen leads to the same window', () => {
  const read = name => fs.readFileSync(path.join(backendDir, '..', name), 'utf8').replace(/\r\n/g, '\n');
  const ctx = vm.createContext({ saleConflicts: () => [1], _db: {}, staff: false, _teamAccessSession: () => (ctx.staff ? {} : null) });
  vm.runInContext(fn('_ownerSaleConflicts'), ctx);
  assert.equal(ctx._ownerSaleConflicts().length, 1);
  ctx.staff = true;
  assert.equal(ctx._ownerSaleConflicts().length, 0);
  assert.match(read('app-extra.js'), /item\.kind === 'sale-conflict'\) return openSaleConflicts\(\)/);
  assert.match(read('app-finance.js'), /sale-conflict-mark" onclick="openSaleConflicts\(\)"/);
  assert.match(app, /'openSaleConflicts'/);
});

test('changing the product of an invoice row drops the old serial and warranty; picking the same product keeps them', () => {
  const field = value => ({ value, dataset: { autoType: '1' } });
  const nodes = { '.invoice-line-serials': field('S1'), '.invoice-line-warranty': field('18'), '[data-invoice-line="unit_price"]': field('0') };
  const item = { dataset: { serialFor: '1' }, querySelector: key => nodes[key] || null };
  const ctx = vm.createContext({ _db: { package_types: [{ id: 1 }, { id: 2 }] }, _pkgTypeEffectivePrice: () => 0, fmt: String, refreshInvoiceTotals() {} });
  vm.runInContext(fn('updateInvoiceProduct'), ctx);
  const pick = id => ctx.updateInvoiceProduct({ dataset: { selected: id }, closest: () => item });
  const now = () => [nodes['.invoice-line-serials'].value, nodes['.invoice-line-warranty'].value];
  pick('1');
  assert.deepEqual(now(), ['S1', '18']);
  pick('2');
  assert.deepEqual(now(), ['', '']);
  assert.equal(nodes['.invoice-line-warranty'].dataset.autoType, undefined);
  assert.match(fn('addInvoiceLine'), /dataset\.serialFor = /);
});
