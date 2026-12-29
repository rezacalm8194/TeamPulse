'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const { planBudgetPurchase } = require('../../app-allocations');

const root = path.resolve(__dirname, '../..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const extract = name => {
  const start = app.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  const rest = app.slice(start);
  return rest.slice(0, rest.indexOf('\n}', rest.indexOf('\n')) + 2);
};

test('budget purchase counts what customers asked for and did not get', () => {
  const plan = lostDemand => planBudgetPurchase({
    supplierId: 5, budget: 1e9, coverDays: 30, todayDayNum: 1000, jalaliDayNumFn: Number, lostDemand,
    products: [1, 2, 3].map(id => ({ id, label: 'کالا ' + id, price: 1000, track_stock: true, stock_qty: 0 })),
    purchases: [{ id: 1, supplier_id: 5, date_jalali: 800, items: [1, 2].map(type_id => ({ type_id, unit_price: 500, qty: 1 })) }],
    packages: Array.from({ length: 9 }, (_, i) => ({ type_id: 1, quantity: 10, total_amount: 10000, start_date: 1000 - i * 10 })),
  });
  const qty = result => Object.fromEntries(result.items.map(it => [it.type_id, it.qty]));
  assert.deepEqual(qty(plan([])), { 1: 30 });
  const row = (type_id, n, day, extra = {}) => ({ type_id, qty: n, date_jalali: day, ...extra });
  const after = plan([row(1, 40, 990), row(1, 5, 980), row(2, 9, 995), row(1, 500, 900), row(1, 500, 999, { removed: true }), row(1, 500, 1001), row(null, 50, 999), row(3, 50, 999)]);
  assert.deepEqual(qty(after), { 1: 45, 2: 3 }); // (۹۰+۴۵) و ۹ عدد در ۹۰ روز
  const first = after.items.find(it => it.type_id === 1);
  assert.deepEqual([first.unmetQty, Math.round(first.monthly)], [45, 30]); // «ماهی … فروش» فقط فروش واقعی است
});

function form(stock = 2, team = false) {
  const forms = { current: { id: 1 } };
  const ctx = vm.createContext({
    console, forms, _db: { package_types: [{ id: 7, label: 'شامپو', track_stock: true, stock_qty: stock }], stock_moves: [] },
    document: { getElementById: id => (id === 'invoice-lines' ? forms.current : null) },
    fa: String, escapeHtml: String, showToast() {}, _save() { ctx.saves = (ctx.saves || 0) + 1; }, refreshInvoiceTotals() {}, _refreshNewPurchaseStockHints() {},
    _teamAccessSession: () => (team ? {} : null), _teamPerm: () => false, _ensureOptionalPart: async () => ctx.ready !== false, _stockToday: () => '1405/10/02',
  });
  vm.runInContext('const _shortageForms = new WeakMap();\n' + ['_stockQty', '_stockParseQty', '_stockHint', '_stockHintHtml', '_canLogLostDemand', '_saveLostDemand', '_shortageLog', '_stockShortageHtml', 'logShortage'].map(extract).join('\n'), ctx);
  return ctx;
}

test('sale form: one record per product per form, corrected when the quantity changes', async () => {
  const ctx = form();
  const pt = ctx._db.package_types[0];
  assert.doesNotMatch(ctx._stockShortageHtml(pt, 2), /button/);
  assert.doesNotMatch(ctx._stockShortageHtml(pt, null), /button/);
  assert.match(ctx._stockShortageHtml(pt, '۵'), /logShortage\(7, 3\)/);
  await Promise.all([ctx.logShortage(7, 3), ctx.logShortage(7, 3)]); // دو بار زدن
  assert.equal(ctx._db.lost_demand.length, 1);
  assert.match(ctx._stockShortageHtml(pt, 5), /is-done/);
  assert.match(ctx._stockShortageHtml(pt, 6), /logShortage\(7, 4\)/);
  await ctx.logShortage(7, 4);
  assert.equal(JSON.stringify(ctx._db.lost_demand.map(row => [row.type_id, row.qty, row.date_jalali])), '[[7,4,"1405/10/02"]]');
  ctx.forms.current = { id: 2 }; // مشتری بعدی
  await ctx.logShortage(7, 4);
  assert.equal(ctx._db.lost_demand.length, 2);
  assert.equal(pt.stock_qty, 2);
  assert.equal(ctx._db.stock_moves.length, 0);
  ctx.ready = false;
  ctx.forms.current = { id: 3 };
  await ctx.logShortage(7, 4); // تا داده سرور نرسیده، ثبتی که همگام نمی‌شود ساخته نمی‌شود
  assert.equal(ctx._db.lost_demand.length, 2);
  assert.doesNotMatch(form(2, true)._stockShortageHtml(pt, 5), /button/);
});

test('sellers can record at the same time, others cannot read or write', async t => {
  const SECRET = 'lost-demand-test-secret-lost-demand-test';
  process.env.JWT_SECRET = SECRET;
  const Database = require('better-sqlite3');
  const { sign } = require('../utils/jwt');
  const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
  const { ensureDocumentStoreSchema, writeWorkspaceDocument } = require('../utils/documentStore');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-lost-demand-'));
  const file = path.join(tempDir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner', is_active INTEGER DEFAULT 1,
    token_version INTEGER DEFAULT 0, business_name TEXT, business_type TEXT, plan TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  require('../utils/accountTrash').ensureAccountTrashSchema(db);
  ensureTeamAccessSchema(db);
  ensureDocumentStoreSchema(db);
  const grants = { seller: ['payments'], buyer: ['suppliers'], coach: ['sessions'] };
  for (const id of ['owner', ...Object.keys(grants)]) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, `${id}@example.test`, 'x', id);
  const team = Object.entries(grants).map(([id, permissions], i) => {
    db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
      VALUES ('owner','default',?,?,?,'active',?)`).run(`${id}@example.test`, String(i + 1), 'inv' + i, JSON.stringify(permissions));
    return { id: 'inv' + i, email: `${id}@example.test`, staff_id: String(i + 1), permissions };
  });
  const types = [{ id: 1, label: 'شامپو', track_stock: true, stock_qty: 4 }];
  writeWorkspaceDocument(db, workspaceStorageKey('owner', 'default'), { team_members: team, package_types: types, packages: [], payments: [{ id: 1, amount: 5 }] }, { replaceAll: true });
  db.close();
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(root, 'backend'), stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), JWT_SECRET: SECRET, DB_PATH: file, DB_SNAPSHOT_DISABLED: '1',
      STORAGE_ROOT: path.join(tempDir, 'storage'), LOG_DIR: path.join(tempDir, 'logs') } });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => child.exitCode == null ? child.once('exit', resolve) : resolve());
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const url = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(url + '/api/health').then(res => res.ok, () => false);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready);
  const call = async (user, route, body) => {
    const res = await fetch(`${url}/api/data/owner${route}`, { method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${sign({ id: user })}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json() };
  };
  const row = (id, extra = {}) => ({ id, type_id: 1, name: 'شامپو', qty: 2, date_jalali: '1405/10/02', updated_at: '2026-12-23T10:00:00.000Z', ...extra });
  const write = (user, rows) => call(user, '/delta', { collections: { lost_demand: { upsert: rows, delete: [] } } });
  const get = async (user, key = 'lost_demand') => (await call(user, '?include=' + key)).body.data[key] || [];
  assert.deepEqual((await Promise.all([write('seller', [row('a')]), write('buyer', [row('b')]), write('seller', [row('c')])])).map(res => res.status), [200, 200, 200]);
  assert.deepEqual((await get('owner')).map(item => item.id).sort(), ['a', 'b', 'c']);
  await write('buyer', [row('a', { removed: true, updated_at: '2026-12-23T11:00:00.000Z' })]);
  await write('seller', [row('a')]); // دستگاه عقب‌مانده حذف را برنمی‌گرداند
  assert.equal((await get('seller')).find(item => item.id === 'a').removed, true);
  await write('coach', [row('x')]);
  assert.deepEqual(await get('coach'), []);
  assert.equal((await get('owner')).length, 3);
  // سند مرجوعی فروش تکی: با دسترسی دریافت ثبت و لغو می‌شود، بقیه نه می‌نویسند نه می‌بینند
  const returned = extra => ({ id: 'sr1', package_id: 1, amount: 5, sale: { id: 1, total_amount: 5 }, updated_at: '2026-12-29T10:00:00.000Z', ...extra });
  const record = (user, item) => call(user, '/delta', { collections: { sale_returns: { upsert: [item], delete: [] } } });
  assert.equal((await record('seller', returned())).status, 200);
  assert.equal((await record('seller', returned({ cancelled_at: '2026-12-29T11:00:00.000Z', updated_at: '2026-12-29T11:00:00.000Z' }))).status, 200);
  await record('seller', returned()); // دستگاه عقب‌مانده لغو را برنمی‌گرداند
  await record('buyer', returned({ id: 'sr2' }));
  const saved = await get('owner', 'sale_returns');
  assert.deepEqual([saved.length, saved[0].cancelled_at, saved[0].sale.total_amount], [1, '2026-12-29T11:00:00.000Z', 5]);
  assert.deepEqual([(await get('seller', 'sale_returns')).length, (await get('buyer', 'sale_returns')).length], [1, 0]);
  // دسترسی تازه «تأمین‌کنندگان» فقط برای همین فهرست است
  await call('buyer', '/delta', { collections: { payments: { upsert: [{ id: 2, amount: 9, updated_at: '2026-12-23T12:00:00.000Z' }], delete: [] }, package_types: { upsert: [{ id: 1, label: 'هک' }], delete: [] } } });
  assert.deepEqual(await get('owner', 'package_types'), types);
  assert.equal((await call('owner', '/payments?limit=50')).body.items.length, 1);
});
