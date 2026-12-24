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
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const extract = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  const rest = source.slice(start);
  return rest.slice(0, rest.indexOf('\n}', rest.indexOf('\n')) + 2);
};
const ctx = vm.createContext({ console, Date, window: {} });
vm.runInContext(app.match(/^function (?:div|mod)\(.+$/gm).join('\n') + '\n' + ['jalaliToGregorian', 'gregorianToJalali', '_jalaliParse', '_jalaliDayNum', '_skuKey', '_serviceLabelKey', '_serviceMergeKey', '_stockQty', '_stockParseQty']
  .map(name => extract(app, name)).join('\n') + '\nconst SALES_HISTORY_MONTHS = 36;\n' + ['_salesHistoryHeaderMap', '_salesHistoryMapReady', '_salesHistoryDate', '_salesHistoryFindHeader', '_salesHistoryParse', '_salesHistoryMerge']
  .map(name => extract(finance, name)).join('\n'), ctx);
const plain = value => JSON.parse(JSON.stringify(value));
const day = ctx._jalaliDayNum;
const TODAY = '1405/10/02';

test('dates: Persian digits, short year, compact, day first, Gregorian and Excel values', () => {
  const cases = { '۱۴۰۴/۷/۱': '1404/07/01', '04/07/12': '1404/07/12', '14040712': '1404/07/12', '12/07/1404': '1404/07/12',
    '1404-07-12 10:30': '1404/07/12', '2025/10/04': '1404/07/12', '1404/13/01': '', 'جمع کل': '', '': '' };
  for (const [input, expected] of Object.entries(cases)) assert.equal(ctx._salesHistoryDate(input), expected, input);
  assert.equal(ctx._salesHistoryDate(45934), '1404/07/12'); // عدد تاریخ اکسل
  assert.equal(ctx._salesHistoryDate(14040712), '1404/07/12');
  assert.equal(ctx._salesHistoryDate(new Date(2025, 9, 3, 23, 59, 40)), '1404/07/12');
});

const types = [{ id: 1, label: 'شامپو تقویتی', sku: 'A-101' }, { id: 2, label: 'کرم دست' }];
const sheet = [
  ['گزارش ریز فروش کالا'], [],
  ['ردیف', 'تاریخ فاکتور', 'شماره فاکتور', 'کد مشتری', 'نام مشتری', 'کد کالا', 'نام کالا', 'تعداد', 'فی', 'مبلغ', 'نوع'],
  [1, '1404/07/12', 55, 9, 'علی', 'a-۱۰۱', 'یک اسم دیگر', 3, 100, 300, 'فروش'],
  [2, '1404/07/20', 56, 9, 'علی', '', 'كرم  دست', '۲٫۵', 100, 250, 'فروش'],
  [3, '1404/07/21', 57, 9, 'علی', 'A-101', 'شامپو تقویتی', 1, 100, 100, 'برگشت از فروش'],
  [4, '1404/08/01', 58, 9, 'علی', 'Z', 'ناشناس', 4, 100, 400, 'فروش'],
  [5, '1404/08/02', 59, 9, 'علی', 'A-101', 'شامپو تقویتی', 50, 100, 100, 'خرید'],
  [6, 'نامعلوم', 60, 9, 'علی', 'A-101', 'شامپو تقویتی', 5, 100, 100, 'فروش'],
  [7, '1406/01/01', 61, 9, 'علی', 'A-101', 'شامپو تقویتی', 5, 100, 100, 'فروش'],
  ['', '', '', '', '', '', '', 70, '', 1500, ''],
];

test('a report with a title row, returns, purchases, unknown products and a total row', () => {
  const header = ctx._salesHistoryFindHeader(sheet);
  assert.equal(header, 2);
  const map = plain(ctx._salesHistoryHeaderMap(sheet[2]));
  assert.deepEqual(map, { date: 1, name: 6, sku: 5, barcode: -1, qty: 7, kind: 10 });
  const r = ctx._salesHistoryParse(sheet, { map, header, types, today: TODAY });
  assert.deepEqual([...r.products.values()].map(p => [p.type_id, plain(p.months)]), [[1, { '1404/07': 2 }], [2, { '1404/07': 2.5 }]]);
  assert.deepEqual([r.rows, r.used, r.badDate, r.otherDocs, r.outOfRange, r.from, r.to], [7, 3, 1, 1, 1, '1404/07/12', '1404/08/01']);
  assert.deepEqual(plain([...r.unknown]), [['ناشناس', 1]]);
  assert.equal(ctx._salesHistoryHeaderMap(['نام مشتری', 'مبلغ']), null);
});

test('importing again replaces months, and clearing wins over an older copy', () => {
  const parse = rows => ctx._salesHistoryParse(rows, { map: { date: 0, name: 1, qty: 2, sku: -1, barcode: -1, kind: -1 }, types, today: TODAY });
  const file = [['1404/05/01', 'کرم دست', 9], ['1404/06/10', 'کرم دست', 4], ['1404/07/30', 'کرم دست', 6]];
  const once = ctx._salesHistoryMerge([], parse(file), 't1').rows;
  assert.deepEqual(plain(ctx._salesHistoryMerge(once, parse(file), 't1').rows), plain(once));
  // فایل دوم فقط نیمه اول ماه ۷ را دارد
  const next = ctx._salesHistoryMerge(once, parse([['1404/06/01', 'کرم دست', 5], ['1404/07/03', 'کرم دست', 1]]), 't2').rows;
  assert.deepEqual(plain(next), [{ id: 'sh2', type_id: 2, months: { '1404/05': 9, '1404/06': 5, '1404/07': 6 }, from: '1404/05/01', to: '1404/07/30', updated_at: 't2' }]);
});

// ── پیشنهاد خرید ──
const product = (id, extra = {}) => ({ id, label: 'کالا ' + id, price: 1000, track_stock: true, stock_qty: 0, ...extra });
const purchase = ids => ({ id: 1, supplier_id: 5, date_jalali: '1403/01/01', items: ids.map(type_id => ({ type_id, unit_price: 500, qty: 1 })) });
const recent = (type_id, count, qty = 1) => Array.from({ length: count }, (_, i) => {
  const at = new Date((day(TODAY) - Math.floor(i * 90 / count)) * 86400000);
  const [y, m, d] = ctx.gregorianToJalali(at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate());
  return { type_id, quantity: qty, total_amount: 1000 * qty, start_date: [y, m, d].join('/') };
});
const year = (type_id, monthly) => ({ id: 'sh' + type_id, type_id, from: '1404/01/01', to: '1405/06/31',
  months: Object.fromEntries([...Array(18)].map((_, i) => [`${1404 + Math.floor(i / 12)}/${String(i % 12 + 1).padStart(2, '0')}`, 0]).map(([k]) => [k, monthly(k)])) });
const plan = over => planBudgetPurchase({ supplierId: 5, budget: 1e9, coverDays: 30, todayDayNum: day(TODAY), jalaliDayNumFn: day, ...over });
const one = (result, id = 1) => result.items.find(it => it.type_id === id);

test('season scales the need; flat products and missing data do not change', () => {
  const base = { products: [product(1), product(2)], purchases: [purchase([1, 2])], packages: [...recent(1, 30, 3), ...recent(2, 30, 3)] };
  const before = plan(base);
  assert.equal(before.seasonReady, false);
  assert.equal(one(before).qty, 30);
  // کالای ۱ در دی ۱۴۰۴ دو برابر ماه‌های قبل فروخته؛ کالای ۲ یکنواخت
  const after = plan({ ...base, salesHistory: [year(1, m => (m === '1404/10' || m === '1404/11' ? 60 : 30)), year(2, () => 30)] });
  assert.equal(after.seasonReady, true);
  assert.ok(one(after).qty >= 52 && one(after).qty <= 60, String(one(after).qty));
  assert.equal(one(after).seasonFrom, 'product');
  assert.ok(Math.abs(one(after, 2).qty - 30) <= 1, String(one(after, 2).qty));
  // فایلی که پارسال همین روزها را ندارد، اثر فصل نمی‌سازد
  const short = plan({ ...base, salesHistory: [{ id: 'sh1', type_id: 1, from: '1405/01/01', to: '1405/06/31', months: { '1405/03': 90 } }] });
  assert.equal(short.seasonReady, false);
  assert.equal(one(short).qty, 30);
});

test('seasonal product with no sales now, small numbers borrow the category, extremes are capped', () => {
  const winter = m => (['1404/10', '1404/11'].includes(m) ? 40 : 0);
  const seasonal = plan({ products: [product(1)], purchases: [purchase([1])], packages: recent(9, 5), salesHistory: [year(1, winter)] });
  assert.equal(one(seasonal).seasonStarts, true);
  assert.ok(Math.abs(one(seasonal).qty - 40) <= 2);
  assert.equal(one(seasonal).confidence, 'medium');
  // پارسال هم در پاییز فروش داشت و امسال ندارد: تقاضا افتاده، نه شروع فصل
  const dropped = plan({ products: [product(1)], purchases: [purchase([1])], salesHistory: [{ ...year(1, () => 30), to: '1405/02/31', months: Object.fromEntries(Object.entries(year(1, () => 30).months).filter(([m]) => m <= '1405/02')) }] });
  assert.equal(dropped.items.length, 0);
  assert.equal(dropped.skipped[0].reason, 'no_recent_sale');

  const cat = { category: 'زمستانی' };
  const small = plan({ products: [product(1, cat), product(2, cat)], purchases: [purchase([1])], packages: recent(1, 9, 10),
    salesHistory: [year(1, () => 1), year(2, m => (m === '1404/10' || m === '1404/11' ? 80 : 40))] });
  assert.equal(one(small).seasonFrom, 'category');
  assert.ok(one(small).season > 1.6 && one(small).season < 2.1);
  const extreme = plan({ products: [product(1)], purchases: [purchase([1])], packages: recent(1, 9, 10), salesHistory: [year(1, m => (m === '1404/10' ? 900 : 5))] });
  assert.equal(one(extreme).season, 3);
});

test('days that are both in the file and in the app are counted once; a new shop uses the file', () => {
  const upToNow = { id: 'sh1', type_id: 1, from: '1405/01/01', to: TODAY, months: Object.fromEntries([...Array(9)].map((_, i) => ['1405/0' + (i + 1), 30]).concat([['1405/10', 2]])) };
  const base = { products: [product(1)], purchases: [purchase([1])] };
  const both = plan({ ...base, packages: recent(1, 90, 1), salesHistory: [upToNow] });
  const fileOnly = plan({ ...base, salesHistory: [upToNow] });
  for (const p of [both, fileOnly]) assert.ok(Math.abs(one(p).qty - 30) <= 2, String(one(p).qty));
  assert.equal(one(fileOnly).confidence, 'medium');
});

test('a new part reaches the server: it is marked loaded only when the server really has none', async () => {
  const run = async available => {
    const window = { _tpLoadedParts: new Set(['staff']), _tpAvailableParts: new Set(available) };
    const local = vm.createContext({ window, _ensureDocumentParts: async () => true, _persistPartLoadState() {}, _tpPartLoaded: key => window._tpLoadedParts.has(key) });
    vm.runInContext(extract(app, '_ensureOptionalPart'), local);
    return local._ensureOptionalPart('sales_history');
  };
  assert.equal(await run(['staff']), true);
  assert.equal(await run(['staff', 'sales_history']), false); // هست ولی نرسیده: نباید خالی فرض شود
  assert.match(app, /'package_types','staff_roles','lost_demand','sales_history',\n/);
  assert.match(app, /'case_forms','todos','lost_demand','sales_history',\n/);
  const importer = finance.slice(finance.indexOf('const SALES_HISTORY_FIELDS'), finance.indexOf('const PARTY_IMPORT_FIELDS'));
  assert.doesNotMatch(importer, /_db\.(packages|payments|invoices|stock_moves)\b|_recordStockMove/);
});

test('server keeps it, shows it only to finance staff, and staff cannot write it', async t => {
  const SECRET = 'sales-history-test-secret-sales-history-test';
  process.env.JWT_SECRET = SECRET;
  const Database = require('better-sqlite3');
  const { sign } = require('../utils/jwt');
  const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
  const { ensureDocumentStoreSchema, writeWorkspaceDocument } = require('../utils/documentStore');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-sales-history-'));
  const file = path.join(tempDir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner', is_active INTEGER DEFAULT 1,
    token_version INTEGER DEFAULT 0, business_name TEXT, business_type TEXT, plan TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  require('../utils/accountTrash').ensureAccountTrashSchema(db);
  ensureTeamAccessSchema(db);
  ensureDocumentStoreSchema(db);
  const grants = { finance: ['payments'], tasks: ['sessions'] };
  for (const id of ['owner', ...Object.keys(grants)]) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, `${id}@example.test`, 'x', id);
  const team = Object.entries(grants).map(([id, permissions], i) => {
    db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
      VALUES ('owner','default',?,?,?,'active',?)`).run(`${id}@example.test`, String(i + 1), 'inv' + i, JSON.stringify(permissions));
    return { id: 'inv' + i, email: `${id}@example.test`, staff_id: String(i + 1), permissions };
  });
  writeWorkspaceDocument(db, workspaceStorageKey('owner', 'default'), { team_members: team, package_types: [{ id: 1, label: 'x' }] }, { replaceAll: true });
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
  const row = { id: 'sh1', type_id: 1, months: { '1404/07': 12 }, from: '1404/07/01', to: '1404/07/30', updated_at: '2026-12-23T10:00:00.000Z' };
  const etag = (await call('owner', '/status')).body.etag;
  assert.equal((await call('owner', '/delta', { base_etag: etag, collections: { sales_history: { upsert: [row], delete: [] } } })).status, 200);
  const get = async user => (await call(user, '?include=sales_history')).body.data.sales_history;
  assert.deepEqual(await get('owner'), [row]);
  assert.deepEqual(await get('finance'), [row]);
  assert.ok(!(await get('tasks'))?.length);
  await call('finance', '/delta', { collections: { sales_history: { upsert: [{ ...row, months: {}, updated_at: '2027-01-01T00:00:00.000Z' }], delete: [] } } });
  assert.deepEqual(await get('owner'), [row]);
});
