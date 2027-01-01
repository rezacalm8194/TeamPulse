'use strict';
// فروشی که همکار ثبت می‌کند باید مثل فروش مدیر از موجودی کم شود، و هیچ فروشی دوبار کم نشود.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('node:vm');
const { spawn } = require('child_process');

const SECRET = 'staff-sale-stock-test-secret-staff-sale-stock';
process.env.JWT_SECRET = SECRET;
const Database = require('better-sqlite3');
const { sign } = require('../utils/jwt');
const { ensureAccountTrashSchema } = require('../utils/accountTrash');
const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
const { ensureDocumentStoreSchema, writeWorkspaceDocument, loadWorkspaceDocument } = require('../utils/documentStore');
const { syncStockForRef, linesFromPackage, linesFromInvoice } = require('../utils/stockLedger');
const backendDir = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(backendDir, '..', 'app.js'), 'utf8').replace(/\r\n/g, '\n');

function clientFunctions(names, context) {
  const source = names.map(name => {
    const start = app.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
    assert.notEqual(start, -1, name);
    const rest = app.slice(start);
    return rest.slice(0, rest.indexOf('\n}', rest.indexOf('\n')) + 2);
  }).join('\n');
  const ctx = vm.createContext({ console, setTimeout, window: {}, ...context });
  vm.runInContext(app.match(/^const STOCK_MOVE_REASONS = .+$/m)[0] + '\n' + source, ctx);
  return ctx;
}
const STOCK = ['_stockQty', '_stockMoveId', '_stockToday', '_recordStockMove', '_syncStockForRef',
  '_reconcileStockFromMoves', '_stockLinesFromPackage', '_stockLinesFromInvoice'];

test('server and app move stock by the same rules', () => {
  const client = clientFunctions(STOCK, {});
  const fresh = () => ({
    package_types: [
      { id: 1, track_stock: true, stock_qty: 10, track_stock_since: '2026-12-20T00:00:00.000Z' },
      { id: 2, track_stock: true, stock_qty: 4.5 }, { id: 3, label: 'خدمت' },
    ],
    stock_moves: [{ id: 'a', type_id: 1, delta: 10, reason: 'opening' }, { id: 'b', type_id: 2, delta: 4.5, reason: 'opening' }],
  });
  const sale = (row, created = '2026-12-21T00:00:00.000Z') => ['package', 5, linesFromPackage(row), client._stockLinesFromPackage(row), created];
  const invoice = (status, lines) => ['invoice', 'inv-1', linesFromInvoice({ status, lines }), client._stockLinesFromInvoice({ status, lines }), '2026-12-21T00:00:00.000Z'];
  const lines = [{ type_id: 1, quantity: 2 }, { type_id: 2, quantity: 0.25 }, { type_id: 1, quantity: 1 }, { type_id: 3, quantity: 9 }];
  const steps = [
    sale({ type_id: 1, quantity: 3 }), sale({ type_id: 1, quantity: 3 }), sale({ type_id: 1, quantity: 5 }),
    sale({ type_id: 2, quantity: 1.5 }), sale(null), sale({ type_id: 1 }), sale({ type_id: 1, quantity: 2, invoice_id: 'x' }),
    invoice('quote', lines), invoice('final', lines), invoice('final', lines), invoice('void', lines),
  ];
  for (const run of [steps, [sale({ type_id: 1, quantity: 3 }, '2026-12-01T00:00:00.000Z')]]) {
    const server = fresh();
    const local = fresh();
    for (const [type, id, serverLines, clientLines, refCreatedAt] of run) {
      syncStockForRef(server, type, id, serverLines, { refCreatedAt });
      client._syncStockForRef(type, id, clientLines, { db: local, reason: 'sale', refCreatedAt });
      const view = d => JSON.stringify([d.package_types.map(t => t.stock_qty),
        d.stock_moves.map(m => [m.type_id, m.delta, m.reason, m.ref_type, m.ref_id, m.qty_after])]);
      assert.equal(view(server), view(local));
    }
  }
});

test('staff sales change stock once; owner edits and voids stay correct', async t => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-staff-stock-'));
  const file = path.join(tempDir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (
    id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner',
    is_active INTEGER DEFAULT 1, token_version INTEGER DEFAULT 0,
    business_name TEXT, business_type TEXT, plan TEXT,
    created_at TEXT DEFAULT (datetime('now')), updated_at TEXT
  )`);
  ensureAccountTrashSchema(db);
  ensureTeamAccessSchema(db);
  ensureDocumentStoreSchema(db);
  const grants = { seller: ['payments', 'students'], viewer: ['customerlist'] };
  for (const id of ['owner', ...Object.keys(grants)]) {
    db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, `${id}@example.test`, 'x', id);
  }
  const team = Object.entries(grants).map(([id, permissions], i) => {
    db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
      VALUES ('owner','default',?,?,?,'active',?)`).run(`${id}@example.test`, String(i + 1), 'inv' + i, JSON.stringify(permissions));
    return { id: 'inv' + i, email: `${id}@example.test`, staff_id: String(i + 1), permissions };
  });
  const key = workspaceStorageKey('owner', 'default');
  writeWorkspaceDocument(db, key, {
    meta: { modules: { invoices: true }, mainCurrency: 'تومان' },
    team_members: team, payments: [], packages: [], invoices: [],
    students: [{ id: 1, name: 'مشتری' }, { id: 2, name: 'مشتری دو' }],
    package_types: [
      { id: 1, label: 'شامپو', unit: 'count', price: 100, track_stock: true, stock_qty: 10 },
      { id: 2, label: 'صابون', unit: 'count', track_stock: true, stock_qty: 20 },
      { id: 3, label: 'مشاوره', unit: 'count' },
    ],
    stock_moves: [{ id: 'o1', type_id: 1, delta: 10, reason: 'opening' }, { id: 'o2', type_id: 2, delta: 20, reason: 'opening' }],
  }, { replaceAll: true });
  db.close();

  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], {
    cwd: backendDir, stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), JWT_SECRET: SECRET, DB_PATH: file,
      DB_SNAPSHOT_DISABLED: '1', STORAGE_ROOT: path.join(tempDir, 'storage'), LOG_DIR: path.join(tempDir, 'logs') },
  });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => child.exitCode == null ? child.once('exit', resolve) : resolve());
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(base + '/api/health').then(res => res.ok, () => false);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'server did not start');
  const call = async (user, route, method, body) => {
    const res = await fetch(`${base}/api/data/owner${route}`, { method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${sign({ id: user })}` },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json() };
  };
  const read = () => {
    const own = new Database(file, { readonly: true });
    try { return loadWorkspaceDocument(own, key).data; } finally { own.close(); }
  };
  const stock = () => {
    const data = read();
    // همیشه: موجودی کالا = جمع کاردکس
    for (const type of data.package_types.filter(row => row.track_stock)) {
      assert.equal(type.stock_qty, data.stock_moves.filter(m => m.type_id === type.id).reduce((sum, m) => sum + m.delta, 0));
    }
    return data.package_types.slice(0, 2).map(row => row.stock_qty);
  };
  let clock = Date.now();
  const row = (id, type_id, quantity, extra = {}) => ({ id, type_id, quantity, student_id: 1, total_amount: 100,
    start_date: '1405/10/02', created_at: new Date(clock).toISOString(), updated_at: new Date(++clock).toISOString(), ...extra });
  const save = (user, collections, scalars, etag) => call(user, '/delta', 'POST', { collections, scalars, base_etag: etag });
  const sell = (...rows) => save('seller', { packages: { upsert: rows } });

  await t.test('new sale, resend, unrelated edit, quantity and product change', async () => {
    const first = row(1, 1, 3);
    assert.equal((await sell(first)).status, 200);
    assert.deepEqual(stock(), [7, 20]);
    assert.equal((await sell(first)).status, 200);
    assert.equal((await sell(row(1, 1, 3, { note: 'فقط یادداشت' }))).status, 200);
    assert.deepEqual(stock(), [7, 20]);
    assert.equal(read().stock_moves.length, 3);
    await sell(row(1, 1, 5));
    assert.deepEqual(stock(), [5, 20]);
    await sell(row(1, 2, 5));
    assert.deepEqual(stock(), [10, 15]);
    await sell(row(2, 3, 1)); // خدمت
    assert.deepEqual(stock(), [10, 15]);
  });

  await t.test('a teammate cannot write the ledger directly or without permission', async () => {
    const before = stock();
    await save('seller', { stock_moves: { upsert: [{ id: 'fake', type_id: 1, delta: 99 }] }, package_types: { upsert: [{ id: 1, stock_qty: 99 }] } });
    await save('viewer', { packages: { upsert: [row(50, 1, 2)] } });
    assert.deepEqual(stock(), before);
    assert.ok(!read().packages.some(item => item.id === 50));
  });

  await t.test('simultaneous sales are all counted; delete returns stock, deleting a customer does not', async () => {
    await Promise.all([10, 11, 12, 13].map(id => sell(row(id, 1, 1, id === 13 ? { student_id: 2 } : {}))));
    assert.deepEqual(stock(), [6, 15]);
    const now = new Date().toISOString();
    assert.equal((await save('seller', { packages: { delete: [10] } }, { _deletedItems: { packages: { 10: now } } })).status, 200);
    assert.deepEqual(stock(), [7, 15]);
    assert.equal(read().stock_moves.at(-1).reason, 'void_return');
    assert.equal((await save('seller', { packages: { delete: [13] }, students: { delete: [2] } },
      { _deletedItems: { packages: { 13: now }, students: { 2: now } } })).status, 200);
    assert.ok(!read().packages.some(item => item.id === 13));
    assert.deepEqual(stock(), [7, 15]);
  });

  await t.test('owner saves are left to the owner app, and later price edits are accepted', async () => {
    const etag = async () => (await call('owner', '/status', 'GET')).body.etag;
    assert.equal((await save('owner', { packages: { upsert: [row(20, 1, 2)] } }, undefined, await etag())).status, 200);
    assert.deepEqual(stock(), [7, 15]);
    const type = read().package_types[0];
    assert.equal((await save('owner', { package_types: { upsert: [{ ...type, price: 250 }] } }, undefined, await etag())).status, 200);
    assert.equal(read().package_types[0].price, 250);
  });

  await t.test('stock changed by the owner reaches staff, although the product row keeps its old edit time', async () => {
    const etag = async () => (await call('owner', '/status', 'GET')).body.etag;
    const seen = async () => (await call('seller', '?include=package_types', 'GET')).body.data.package_types[0];
    const edited = { ...read().package_types[0], updated_at: '2026-12-22T00:00:00.000Z' }; // پیگیری را روشن کرده
    assert.equal((await save('owner', { package_types: { upsert: [edited] } }, undefined, await etag())).status, 200);
    const move = (id, delta) => ({ id, type_id: 1, delta, reason: 'purchase', ref_type: 'purchase', ref_id: id, created_at: new Date().toISOString() });
    assert.equal((await save('owner', { stock_moves: { upsert: [move('p1', 4)] }, package_types: { upsert: [{ ...edited, stock_qty: 11 }] } }, undefined, await etag())).status, 200);
    assert.equal((await seen()).stock_qty, 11);
    // گوشی عقب‌مانده قیمت را عوض می‌کند و عدد موجودی قدیمی را هم همراهش می‌فرستد
    assert.equal((await save('owner', { package_types: { upsert: [{ ...edited, price: 300, stock_qty: 2, updated_at: '2026-12-23T00:00:00.000Z' }] } }, undefined, await etag())).status, 200);
    assert.deepEqual([(await seen()).stock_qty, (await seen()).price], [11, 300]);
    assert.equal((await save('owner', { stock_moves: { upsert: [move('p2', -4)] } }, undefined, await etag())).status, 200);
    assert.deepEqual(stock(), [7, 15]);
  });

  await t.test('whole-document save from a teammate also counts', async () => {
    const seen = (await call('seller', '', 'GET')).body.data;
    assert.deepEqual(seen.stock_moves || [], []);
    const { packages } = read();
    const saved = await call('seller', '', 'PUT', { data: { ...seen, packages: [...packages, row(30, 2, 5)] } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(stock(), [7, 10]);
  });

  await t.test('invoice: staff final counts once, quote does not, owner void returns it in the app', async () => {
    const input = id => ({ id, student_id: 1, currency: 'تومان', date_jalali: '1405/10/02', lines: [
      { type_id: 1, quantity: 2, unit_price: 100 }, { type_id: 2, quantity: 1, unit_price: 50 }] });
    const act = (user, action, body) => call(user, '/invoice-actions', 'POST', { ...body, action });
    await act('seller', 'quote', input('quote-request-00001'));
    assert.deepEqual(stock(), [7, 10]);
    const [made, again] = await Promise.all([act('seller', 'final', input('invoice-request-0001')), act('seller', 'final', input('invoice-request-0001'))]);
    assert.deepEqual([made.status, again.status], [200, 200]);
    assert.equal(made.body.stock_moves, undefined);
    assert.deepEqual(stock(), [5, 9]);
    // ویرایش بسته‌ی داخل فاکتور دوباره کم نمی‌کند
    const inside = read().packages.find(item => item.invoice_id === 'invoice-request-0001');
    await sell({ ...inside, quantity: 9, updated_at: new Date(Date.now() + 5000).toISOString() });
    assert.deepEqual(stock(), [5, 9]);

    // مرجوعی همکار: سرور موجودی را برمی‌گرداند، تکرار همان درخواست دوباره برنمی‌گرداند و سقف تعداد رعایت می‌شود.
    const giveBack = (return_id, quantity) => ({ id: 'invoice-request-0001', return_id, settlement: 'deduct', date_jalali: '1405/10/02', lines: [{ line: 0, quantity }] });
    const returned = await act('seller', 'return', giveBack('return-request-0001', 1));
    assert.equal(returned.status, 200, JSON.stringify(returned.body));
    assert.equal((await act('seller', 'return', giveBack('return-request-0001', 1))).status, 200);
    assert.deepEqual(stock(), [6, 9]);
    const tooMany = await act('seller', 'return', giveBack('return-request-0002', 2));
    assert.deepEqual([tooMany.status, tooMany.body.error], [409, 'invoice_return_too_many']);

    // دستگاه مدیر هنوز کاردکس تازه را نگرفته و فاکتور همکار را باطل می‌کند.
    const old = read();
    old.stock_moves = old.stock_moves.filter(m => !['invoice', 'invoice_return'].includes(m.ref_type));
    old.package_types = old.package_types.map(type => ({ ...type }));
    const { receipt_revision } = (await act('owner', 'preview', { id: 'invoice-request-0001' })).body;
    const voided = await act('owner', 'void', { id: 'invoice-request-0001', reason: 'آزمایش', receipt_revision });
    assert.equal(voided.status, 200, JSON.stringify(voided.body));
    // فروش دو قلم، مرجوعی یکی، و برگشت هر سه با ابطال: همه را سرور ثبت کرده و به برنامه می‌دهد.
    assert.equal(voided.body.stock_moves.length, 6);
    assert.deepEqual(stock(), [7, 10]);
    const noop = async () => {};
    const client = clientFunctions([...STOCK, '_businessRowTimestamp', '_mergeIdList', '_stockWritable', '_stockSyncRef', '_undoInvoiceReturnStock', '_dropCancelledReturnRows', '_acceptInvoiceAction'], {
      ...require('../../app-allocations'), _db: old, _reloadBusinessFirstPagesFromServer: noop, _save: noop, _refreshInvoiceList: noop, _stockNegativeWarning() {}, detachPaymentInvoice() {},
      _todayJalali: () => [1405, 10, 2], _formatJalali: (...parts) => parts.join('/'),
    });
    await client._acceptInvoiceAction(voided.body);
    assert.deepEqual(old.package_types.slice(0, 2).map(type => type.stock_qty), [7, 10]);
    assert.equal(old.stock_moves.length, read().stock_moves.length); // برنامه حرکت دومی نمی‌سازد

    const own = await act('owner', 'final', input('invoice-request-0002'));
    // فاکتور مدیر را هم سرور در همان تراکنش کم می‌کند؛ حرکتش به برنامه می‌رسد و آنجا دوباره ثبت نمی‌شود.
    assert.deepEqual(own.body.stock_moves.map(row => [row.type_id, row.delta, row.reason]), [[1, -2, 'sale'], [2, -1, 'sale']]);
    assert.deepEqual(stock(), [5, 9]);
    await client._acceptInvoiceAction(own.body);
    assert.deepEqual(old.package_types.slice(0, 2).map(type => type.stock_qty), [5, 9]);
    const mine = await act('owner', 'return', { ...giveBack('return-request-0003', 2), id: 'invoice-request-0002' });
    assert.deepEqual(mine.body.stock_moves.map(row => [row.ref_type, row.delta]), [['invoice', -2], ['invoice', -1], ['invoice_return', 2]]);
    assert.deepEqual(stock(), [7, 9]);

    // عودت وجه و لغو آن فقط با مدیر؛ همکار مرجوعی بدون پول را می‌تواند لغو کند.
    await act('owner', 'final', { ...input('invoice-request-0003'), initial_payment: 250, payment_method: 'نقدی' });
    const refund = { ...giveBack('return-request-0004', 1), id: 'invoice-request-0003', settlement: 'refund', method: 'نقدی' };
    const denied = await act('seller', 'return', refund);
    assert.deepEqual([denied.status, denied.body.error], [403, 'invoice_refund_owner_only']);
    assert.equal((await act('owner', 'return', refund)).status, 200);
    const cancel = return_id => ({ id: 'invoice-request-0003', return_id });
    assert.equal((await act('seller', 'cancel-return', cancel('return-request-0004'))).status, 403);
    assert.equal((await act('owner', 'cancel-return', cancel('return-request-0004'))).status, 200);
    const before = stock();
    assert.equal((await act('seller', 'return', { ...giveBack('return-request-0005', 1), id: 'invoice-request-0003', settlement: 'credit' })).status, 200);
    assert.deepEqual(stock(), [before[0] + 1, before[1]]);
    assert.equal((await act('seller', 'cancel-return', cancel('return-request-0005'))).status, 200);
    assert.deepEqual(stock(), before);
  });
});

test('catch-up lets the server win for products, so other phones see the new stock', () => {
  const client = clientFunctions(['_businessRowTimestamp', '_mergeIdList'], {});
  const merged = client._mergeIdList([{ id: 1, stock_qty: 7 }], [{ id: 1, stock_qty: 10 }, { id: 9, label: 'محلی' }]);
  assert.equal(JSON.stringify(merged.map(row => [row.id, row.stock_qty])), '[[1,7],[9,null]]');
  assert.match(app, /if \(key === 'package_types' && Array\.isArray\(serverVal\)\) \{[\s\S]{0,300}_mergeIdList\(serverVal, _db\[key\]\)/);
});
