// تحلیل فروش و کالاهای راکد: سود، راکد، رو به اتمام و محدودیت دسترسی پرسنل.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const suppliers = read('app-suppliers.js');
const plain = value => JSON.parse(JSON.stringify(value));
const fa = v => String(v).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);

function extract(source, name) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `missing ${name}`);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}

function context(extra = {}) {
  const ctx = vm.createContext({ _curLabel: () => 'تومان', _tpPartLoaded: () => true, DateService: { disp: String }, _ensureCostParts: async () => {}, _costBook: () => null, fa, fmt: n => fa(Number(n || 0).toLocaleString('en')), PKG_TYPES: TYPES, _stockUnitLabel: () => 'عدد', _suppliersModuleOn: () => true, ...extra });
  vm.runInContext([extract(app, 'escapeHtml'), extract(app, '_stockQty'), extract(app, '_profitNumHtml'), extract(app, '_profitWhyHtml'), read('app-allocations.js'), extract(suppliers, '_salesPaceMap'),
    suppliers.split('// ── تحلیل فروش و کالاهای راکد')[1].replace(/^.*\n/, '')].join('\n'), ctx);
  return ctx;
}

// روزها با عدد: امروز ۱۰۰۰ است.
const TYPES = [
  { id: 1, label: 'قهوه', item_kind: 'product', track_stock: true, stock_qty: 2, min_stock: 5, price: 150 },
  { id: 2, label: 'چای', item_kind: 'product', track_stock: true, stock_qty: 40, buy_price: 80, price: 100 },
  { id: 3, label: 'ماگ', item_kind: 'product', track_stock: true, stock_qty: 10, buy_price: 200, price: 350 },
  { id: 4, label: 'فلاسک', item_kind: 'product', track_stock: true, stock_qty: 4, price: 900 },
  { id: 5, label: 'مشاوره', item_kind: 'service', price: 1000 },
  { id: 6, label: 'قاشق', item_kind: 'product', price: 20 },
  { id: 7, label: 'کهنه', item_kind: 'product', archived: true },
  { id: 8, label: 'شکر', item_kind: 'product', track_stock: true, stock_qty: 0, buy_price: 10, price: 9 },
];
const sale = (type_id, day, quantity, total_amount, extra) => ({ type_id, start_date: day, quantity, total_amount, ...extra });
const SALES = [
  sale(1, 990, 3, 450), sale(1, 995, 2, 300), sale(1, 940, 10, 1500),
  sale(2, 999, 5, 500), sale(3, 900, 1, 350), sale(5, 998, 1, 1000), sale(8, 990, 4, 36),
  sale(1, 996, 50, 9999, { voided: true }), sale(1, 996, 50, 9999, { deleted_at: 'x' }), sale(1, 1005, 50, 9999),
  sale(2, 997, 1, 7, { currency: 'دلار' }), sale(2, 997, 1, 0), sale(99, 995, 1, 10), sale(33, 960, 2, 700),
  sale(4, 990, 1, 5000, { opening_balance: true }),
];
const BUYS = [{ date_jalali: 995, items: [{ type_id: 4, qty: 4, unit_price: 0 }] }, { date_jalali: 996, status: 'cancelled', items: [{ type_id: 3 }] }];
const run = (ctx, opts) => plain(ctx._computeCatalogInsights({ types: TYPES, packages: SALES, purchases: BUYS, costs: new Map([['1', { price: 100 }]]), today: 1000, days: 30,
  dayOf: v => (typeof v === 'number' ? v : null), resolveId: id => (id === 33 ? 3 : undefined), inMain: s => !s.currency, ...opts }));

test('profit: last purchase price first, then buy_price; voided, deleted, future and foreign sales stay out', () => {
  const r = run(context());
  assert.deepEqual(r.profitable.map(x => [x.label, x.qty, x.count, x.revenue, x.profit, Math.round(x.marginPct)]), [
    ['قهوه', 5, 2, 750, 250, 50],
    ['چای', 7, 3, 500, 100, 25],
    ['شکر', 4, 1, 36, -4, -10],
  ]);
  assert.equal(r.totals.profit, 346);
  assert.equal(r.totals.revenue, 750 + 500 + 1000 + 36);
  assert.equal(r.totals.noCost, 0, 'a service without a buying price is not a missing price');
  const wide = run(context(), { days: 90 });
  assert.deepEqual(wide.profitable.map(x => [x.label, x.profit]).slice(0, 2), [['قهوه', 750], ['ماگ', 300]], 'sales of a merged product count for the kept one');
});

test('dead stock: no sale in the range, days since the last one, tied-up money and its source', () => {
  const ctx = context();
  const r = run(ctx);
  assert.deepEqual(r.dead.map(x => [x.label, x.stock, x.lastDays, x.neverSold, x.value, x.valueFrom]), [
    ['فلاسک', 4, null, true, 3600, 'price'],
    ['ماگ', 10, 40, false, 2000, 'cost'],
    ['قاشق', null, null, true, null, 'price'],
  ]);
  assert.equal(r.dead[0].lastBuyDays, 5);
  assert.equal(r.totals.deadValue, 5600);
  assert.deepEqual(run(ctx, { days: 90 }).dead.map(x => x.label), ['فلاسک', 'قاشق']);
  assert.deepEqual(run(ctx, { days: 0 }).dead.map(x => x.label), ['فلاسک', 'قاشق'], 'the whole-time view keeps only what never sold');
});

test('a sale without a readable date never turns a product into «never sold»', () => {
  const r = run(context(), { types: [TYPES[2]], packages: [sale(3, 'نامعلوم', 1, 350)], purchases: [] });
  assert.deepEqual([r.dead[0].neverSold, r.dead[0].lastDays], [false, null]);
});

test('best sellers running low: at the reorder point or gone, busiest state first; idle goods are not listed', () => {
  const ctx = context();
  assert.deepEqual(run(ctx).hot.map(x => [x.label, x.stock, x.state]), [['شکر', 0, 'out'], ['قهوه', 2, 'low']]);
  const near = run(ctx, { types: [{ id: 1, label: 'الف', track_stock: true, stock_qty: 7, min_stock: 5 }, { id: 2, label: 'ب', track_stock: true, stock_qty: 3 }],
    packages: [sale(1, 999, 3, 1), sale(2, 980, 30, 1), sale(2, 990, 30, 1), sale(2, 999, 30, 1)], purchases: [] });
  assert.deepEqual(near.hot.map(x => [x.label, x.state]).sort(), [['الف', 'near'], ['ب', 'near']]);
  assert.equal(near.hot.find(x => x.label === 'ب').daysLeft, 0);
});

test('staff without money access get counts only: no amount, cost, profit or stock value anywhere in the result', () => {
  const ctx = context();
  const r = run(ctx, { canMoney: false });
  assert.deepEqual(r.profitable, []);
  assert.deepEqual(r.best.map(x => [x.label, x.qty]), [['چای', 7], ['قهوه', 5], ['شکر', 4], ['مشاوره', 1]]);
  assert.doesNotMatch(JSON.stringify(r), /revenue|profit":|margin|value|cost/i);
  const html = ctx._catalogInsightsHtml(ctx._computeCatalogInsights({ types: TYPES, packages: SALES, purchases: BUYS, today: 1000, days: 30, dayOf: v => v, canMoney: false }), { canMoney: false });
  assert.match(html, /پرفروش‌ترین کالاها/);
  assert.doesNotMatch(html, /پرسودترین|حاشیه|سود روی خرید|تومان|ارزش تقریبی/);
  assert.match(html, /هرگز فروش نرفته/);
});

test('the view shows three sections, ranges, escaped names and a warning while data is incomplete', () => {
  const ctx = context({ PKG_TYPES: [] });
  const data = ctx._computeCatalogInsights({ types: [{ id: 1, label: '<i>x</i>', track_stock: true, stock_qty: 1, buy_price: 5 }], packages: [sale(1, 999, 3, 30)], today: 1000, days: 30, dayOf: v => v });
  const html = ctx._catalogInsightsHtml(data, { canMoney: true, complete: false });
  for (const text of ['پرسودترین کالاها', 'کالاهای راکد (خواب سرمایه)', 'پرفروش‌های رو به اتمام', '۳۰ روز اخیر', '۹۰ روز اخیر', '۶ ماه اخیر', 'عددها ممکن است ناقص باشند']) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /<i>x/);
  assert.match(html, /&lt;i&gt;x/);
  assert.match(html, /سود روی خرید ۱۰۰٪/);
});

test('opening: staff without any sales permission are told so, others see it by their own access', async () => {
  const open = async perms => {
    const out = [];
    const ctx = context({ window: { _activeDBKey: 'a', api: { packageTypes: { getAll: async () => TYPES } } }, _db: { packages: SALES, purchases: [] }, _sbUser: null,
      _teamAccessSession: () => (perms ? {} : null), _teamPerm: key => !perms || perms.includes(key), _canViewFinanceMargin: () => !perms || perms.includes('payments'),
      _ensureDocumentParts: async () => {}, _ensureCompleteBusinessParts: async () => {}, _mainCurrency: () => 'تومان', _moneyCurrency: c => c || 'تومان', _stockCostPrices: () => new Map([['1', { price: 100 }]]),
      _jalaliDayNum: v => (v === 'today' ? 1000 : v), _formatJalali: () => 'today', _todayJalali: () => [1], _resolvePackageType: () => null, _tpPartLoaded: () => true,
      showToast: text => out.push(text), openModal: (title, body) => out.push(body) });
    await ctx.openCatalogInsightsModal();
    return out.join('');
  };
  assert.match(await open(null), /پرسودترین کالاها/);
  assert.match(await open(['payments']), /پرسودترین کالاها/);
  const limited = await open(['students']);
  assert.match(limited, /پرفروش‌ترین کالاها/);
  assert.doesNotMatch(limited, /تومان|پرسودترین/);
  assert.match(await open(['todolist']), /دسترسی دیدن فروش‌ها لازم است/);
});

test('the report is in the catalog tools menu and in the finance tools', () => {
  assert.match(suppliers, /openCatalogInsightsModal\(\)">📊 تحلیل فروش و کالاهای راکد/);
  assert.match(app, /'تحلیل فروش و کالاهای راکد',\(\)=>openCatalogInsightsModal\(\)/);
});
