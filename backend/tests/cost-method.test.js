// روش محاسبه بهای تمام‌شده (آخرین خرید یا میانگین موزون): محاسبه، یکی بودن عدد همه گزارش‌ها و خلاصه «این سود چطور حساب شده؟»
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '../..', name), 'utf8').replace(/\r\n/g, '\n');
const { createCostBook, explainProductProfit, sanitizeFinancePolicy, stripFinancePolicyForStaff, parseFinancePolicyInput } = require('../../app-allocations');
const app = read('app.js'), extra = read('app-extra.js'), finance = read('app-finance.js'), suppliers = read('app-suppliers.js');
const plain = value => JSON.parse(JSON.stringify(value));

// ── محاسبه خالص؛ روزها عددند ──
const buy = (id, day, qty, unit_price, more = {}) => ({ id, date_jalali: day, items: [{ type_id: 1, qty, unit_price }], ...more });
const sale = (id, day, quantity, total_amount, more = {}) => ({ id, type_id: 1, start_date: day, quantity, total_amount, ...more });
const book = (method, data = {}) => createCostBook({ method, types: [{ id: 1 }], dayOf: v => (typeof v === 'number' ? v : null), resolveId: row => row.type_id, inMain: row => !row.currency, ...data });
const price = (...args) => { const unit = book(...args).unitCost(1); return unit && unit.price; };

test('two prices: the last purchase or the average weighted by quantity', () => {
  const purchases = [buy(1, 10, 10, 100), buy(2, 20, 30, 200)];
  assert.equal(price('last', { purchases }), 200);
  assert.equal(price('average', { purchases }), 175);
  assert.equal(price('average', { purchases: [...purchases].reverse() }), 175, 'the order of recording does not matter');
});

test('goods already sold no longer hold the average down', () => {
  const purchases = [buy(1, 10, 10, 100), buy(2, 20, 10, 300)];
  assert.equal(price('average', { purchases, packages: [sale(1, 15, 8, 1)] }), (2 * 100 + 10 * 300) / 12);
  assert.equal(price('average', { purchases, packages: [sale(1, 15, 10, 1)] }), 300, 'nothing was left of the first purchase');
  assert.equal(price('average', { purchases, packages: [sale(1, 15, 50, 1)] }), 300, 'more sold than bought never gives a negative weight');
});

test('each sale takes the cost of its own day; a later purchase does not rewrite it', () => {
  const data = { purchases: [buy(1, 10, 10, 100), buy(2, 20, 10, 200)], packages: [sale(1, 15, 5, 1), sale(2, 25, 5, 1)] };
  const average = book('average', data), last = book('last', data);
  assert.deepEqual([15, 25].map(day => average.unitCost(1, day).price), [100, (5 * 100 + 10 * 200) / 15]);
  assert.deepEqual([15, 25].map(day => last.unitCost(1, day).price), [100, 200]);
  assert.equal(average.unitCost(1, 5).later, true, 'a sale before the first purchase takes that first price and says so');
});

test('without a purchase both methods fall back to the price on the product, or to nothing', () => {
  for (const method of ['last', 'average']) {
    assert.deepEqual([price(method, { types: [{ id: 1, buy_price: 70 }] }), price(method)], [70, null]);
    assert.equal(book(method, { types: [{ id: 1, buy_price: 70 }] }).unitCost(1).base, true);
    assert.equal(price(method, { types: [{ id: 1, buy_price: 70 }], purchases: [buy(1, 10, 1, 90)] }), 90);
  }
});

test('cancelled, deleted, free and foreign purchases never set a price; a merged product keeps its history', () => {
  const purchases = [buy(1, 10, 10, 100), buy(2, 20, 10, 900, { status: 'cancelled' }), buy(3, 20, 10, 900, { deleted_at: 'x' }), buy(4, 21, 10, 5, { currency: 'دلار' }), buy(5, 22, 10, 0)];
  assert.deepEqual([price('last', { purchases }), price('average', { purchases })], [100, 100]);
  const merged = [{ id: 1, date_jalali: 10, items: [{ type_id: 44, qty: 10, unit_price: 100 }] }, { id: 2, date_jalali: 11, items: [{ name: 'قهوه', qty: 10, unit_price: 200 }] }];
  assert.equal(price('average', { purchases: merged, resolveId: () => 1 }), 150);
});

test('an invoice return goes back at the cost of its own sale, so a full return leaves no profit or loss', () => {
  const back = sale(3, 30, -4, -800, { sale_return: true, invoice_id: 'a', invoice_return_id: 'r' });
  const data = { purchases: [buy(1, 10, 4, 100), buy(2, 20, 4, 300)], packages: [sale(1, 15, 4, 800, { invoice_id: 'a' }), back] };
  const b = book('average', data);
  assert.equal(b.saleCost(back).price, 100);
  assert.equal(b.unitCost(1).price, 200, 'four at 300 plus four back at 100');
  const lines = data.packages.map(row => ({ qty: row.quantity, sale: row.total_amount, cost: b.saleCost(row).price * row.quantity, unit: b.saleCost(row), back: !!row.sale_return }));
  const x = explainProductProfit({ lines, book: b });
  assert.deepEqual([x.soldQty, x.soldAmount, x.returnedQty, x.returnedAmount, x.qty, x.netSale, x.cost, x.profit, x.marginPct], [4, 800, 4, 800, 0, 0, 0, 0, null]);
});

test('stock counts: opening stock is priced from the product, a count changes the weight, documents are not counted twice', () => {
  const types = [{ id: 1, buy_price: 50, track_stock: true }];
  const move = (day, reason, qty_after, more = {}) => ({ type_id: 1, date_jalali: day, reason, qty_after, delta: 0, ref_type: '', ...more });
  assert.equal(price('average', { types, purchases: [buy(1, 20, 10, 150)], moves: [move(10, 'opening', 10)] }), 100);
  assert.equal(price('average', { types, purchases: [buy(1, 10, 100, 100), buy(2, 30, 10, 200)], moves: [move(20, 'adjust', 10, { ref_type: 'stocktake', ref_id: 's' })] }), 150);
  // خرید همان روز، پیش از روشن شدن پیگیری، داخل موجودی اول دوره است.
  assert.equal(price('average', { types, purchases: [buy(1, 10, 10, 100), buy(2, 20, 10, 200)], moves: [move(10, 'opening', 10)] }), 150);
  const recorded = move(20, 'purchase', 20, { ref_type: 'purchase', ref_id: 1 });
  assert.equal(price('average', { types, purchases: [buy(1, 20, 10, 150)], moves: [move(10, 'opening', 10), recorded] }), 100);
});

test('the summary lists only the purchases behind the cost, newest first', () => {
  const data = { purchases: [buy(1, 10, 5, 100), buy(2, 20, 5, 200), buy(3, 30, 5, 400), buy(4, 60, 5, 999)], packages: [sale(1, 15, 5, 900), sale(2, 40, 5, 3000)] };
  const read = method => { const b = book(method, data), unit = b.saleCost(data.packages[1]); return explainProductProfit({ book: b, lines: [{ qty: 5, sale: 3000, cost: unit.price * 5, unit }] }).buys.map(x => [x.day, x.price]); };
  assert.deepEqual(read('last'), [[30, 400]]);
  assert.deepEqual(read('average'), [[30, 400], [20, 200]], 'the first purchase was sold out and the last one is after the sale');
});

test('policy: only «average» is stored, staff may read it, and an untouched account stays without a policy', () => {
  assert.equal(sanitizeFinancePolicy({ cost_method: 'last' }), undefined);
  assert.equal(sanitizeFinancePolicy({ cost_method: 'x' }), undefined);
  assert.deepEqual(sanitizeFinancePolicy({ cost_method: 'average', min_margin_pct: 5 }), { min_margin_pct: 5, cost_method: 'average' });
  assert.deepEqual(stripFinancePolicyForStaff({ cost_method: 'average', fixed_monthly_cost: 9 }), { cost_method: 'average' });
  assert.deepEqual(parseFinancePolicyInput({ cost_method: 'average' }), { ok: true, value: { cost_method: 'average' } });
  assert.deepEqual(parseFinancePolicyInput({ cost_method: 'last' }), { ok: true, value: undefined });
  assert.match(app, /id="set-fp-cost-method"[\s\S]{0,200}<option value="last"/);
  assert.match(app, /cost_method: document\.getElementById\('set-fp-cost-method'\)/);
});

// ── همه گزارش‌ها با کد واقعی برنامه؛ هر ماه ۳۰ روز، امروز ۱۴۰۵/۱۰/۱۰ ──
const fn = (src, name) => src.match(new RegExp(`\\n(?:async )?function ${name}\\([^\\n]*\\}(?=\\n)|\\n(?:async )?function ${name}\\([\\s\\S]*?\\n}(?=\\n)`))[0];
const key = s => { const m = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(s || ''); return m ? m[1] * 360 + (m[2] - 1) * 30 + (m[3] - 1) : NaN; };
const TODAY = key('1405/10/10');
const iso = (y, m, d) => [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('/');
function shop(method, more = {}) {
  const line = (date, id, qty, unit_price) => ({ id, supplier_id: 5, date_jalali: date, items: [{ type_id: 1, qty, unit_price }] });
  const db = {
    package_types: [{ id: 1, label: 'قهوه', item_kind: 'product', track_stock: true, stock_qty: 13 }, { id: 2, label: 'چای', item_kind: 'product', track_stock: true, stock_qty: 3, buy_price: 90 }],
    purchases: [line('1405/09/01', 1, 10, 100), line('1405/10/01', 2, 10, 250)],
    invoices: [{ id: 'f', status: 'final', date_jalali: '1405/09/20', total_amount: 900, package_ids: [1], lines: [{ type_id: 1, quantity: 5, net: 900 }] }],
    packages: [
      { id: 1, student_id: 1, type_id: 1, invoice_id: 'f', quantity: 5, total_amount: 900, start_date: '1405/09/20' },
      { id: 2, student_id: 1, type_id: 1, quantity: 3, total_amount: 1200, start_date: '1405/10/05' },
      { id: 3, student_id: 1, type_id: 1, invoice_id: 'f', invoice_return_id: 'r', sale_return: true, quantity: -1, total_amount: -180, start_date: '1405/10/06' },
      { id: 4, student_id: 1, type_id: 2, quantity: 1, total_amount: 200, start_date: '1405/10/05' },
    ],
    stock_moves: [], students: [{ id: 1, name: 'الف' }], payments: [], expenses: [], financial_accounts: [], meta: method === 'average' ? { finance_policy: { cost_method: 'average' } } : {}, ...more,
  };
  const loaded = { moves: true };
  const ctx = vm.createContext({
    _db: structuredClone(db), loaded, console, fa: String, fmt: n => String(n), _mainCurrency: () => 'تومان', _curLabel: () => 'تومان', _moneyCurrency: c => c || 'تومان', _financePolicy: () => ctx._db.meta.finance_policy,
    _serviceMergeKey: s => String(s || '').trim(), _forecastDate: s => (Number.isNaN(key(s)) ? '' : s), _daysUntil: s => key(s) - TODAY, _jalaliDayNum: s => (Number.isNaN(key(s)) ? null : key(s)), _jalaliKey: s => Number(String(s || '').replace(/\D/g, '')) || 0,
    _resolvePackageType: id => ctx._db.package_types.find(t => String(t.id) === String(id)) || null, _packageQuantity: p => Number(p.quantity) || 1, _pkgTypeUnitLabel: () => 'عدد', _stockUnitLabel: () => 'عدد', _suppliersModuleOn: () => true,
    _tpPartLoaded: () => loaded.moves, DateService: { disp: String }, _teamCan: () => true, _formatJalali: iso, formatJalali: iso, _todayJalali: () => [1405, 10, 10], todayJalali: () => [1405, 10, 10], _partyRoles: () => ({}), PKG_TYPES: db.package_types, window: {},
  });
  vm.runInContext([
    ...['escapeHtml', '_sortPurchasesNewestFirst', '_lastPurchasePrices', '_costMethod', '_costMethodLabel', '_costBook', '_averageCostBook', '_stockCostPrices', '_profitNumHtml', '_profitWhyHtml', '_stockQty', '_stockStatus', '_stockSummary'].map(n => fn(app, n)),
    read('app-allocations.js'), extra.slice(extra.indexOf('// ── مرکز گزارش‌ها'), extra.indexOf('\nfunction copyProfitLossSummary')),
    fn(suppliers, '_salesPaceMap'), suppliers.split('// ── تحلیل فروش و کالاهای راکد')[1].replace(/^.*\n/, ''),
    fn(finance, '_dailyRegisterDatePredicate'), fn(finance, '_computeDailyRegisterReport'), fn(finance, '_managerDeckSales'), fn(finance, '_migrationSummary'),
  ].join('\n'), ctx);
  const run = code => vm.runInContext(code, ctx);
  const range = "{ has: d => { const n = _rpDay(d); return n !== null && n > -30 && n <= 0; }, before: null, label: '' }";
  run(`var rpProfit = () => _rpProfit(${range});
    var insights = () => _computeCatalogInsights({ types: PKG_TYPES, packages: _db.packages, purchases: _db.purchases, costs: _stockCostPrices(PKG_TYPES), book: _costBook(), today: ${TODAY}, days: 30, dayOf: _jalaliDayNum, resolveId: id => id });`);
  return { ctx, run, loaded };
}
// میانگین: ۵ تا مانده با ۱۰۰ و ۱۰ تا با ۲۵۰ = ۲۰۰. فروش اول ۹۰۰−۵×۱۰۰، دوم ۱۲۰۰−۳×۲۰۰، مرجوعی −(۱۸۰−۱×۱۰۰).
const COFFEE_AVERAGE = 400 + 600 - 80;

test('weighted average: reports center, product insights and the register of the month give one number', () => {
  const { run } = shop('average');
  const groups = plain(run('rpProfit()')).sections[0].groups.map(g => [g.label, g.amount]);
  assert.deepEqual(groups, [['قهوه', COFFEE_AVERAGE], ['چای', 110]]);
  assert.deepEqual(plain(run('insights()')).profitable.map(r => [r.label, r.profit]), groups);
  // «این ماه»: فروش دوم، مرجوعی و چای
  assert.equal(run("_computeDailyRegisterReport('month')").grossProfit, 600 - 80 + 110);
  const deck = run("_managerDeckSales(_jalaliKey('1405/10/10'), _jalaliKey('1405/09/01'), _jalaliKey('1405/10/01'), 'تومان')");
  assert.deepEqual([deck.previous.cost, deck.current.cost], [500, 600 - 100 + 90]);
});

test('stock value uses the same cost on the stock page, the report and the migration summary', () => {
  // برگشت یک عدد با بهای ۱۰۰ به ۱۲ عددِ ۲۰۰: میانگین ۲۵۰۰÷۱۳
  const value = Math.round(2500 + 3 * 90);
  const average = shop('average');
  assert.equal(average.run('_rpStock()').value, value);
  assert.equal(average.run('_stockSummary(PKG_TYPES, _stockCostPrices(PKG_TYPES)).value'), value);
  assert.equal(average.run('_migrationSummary()').value, value);
  assert.equal(shop('last').run('_rpStock()').value, 13 * 250 + 270);
  assert.match(average.run('_rpStock()').notes[0], /میانگین موزون/);
  assert.match(shop('last').run('_rpStock()').notes[0], /آخرین قیمت خرید/);
});

test('last purchase: both reports take the price of the sale day, and a return goes back at that same price', () => {
  const { run } = shop('last');
  // فروش اول و مرجوعی‌اش با ۱۰۰، فروش دوم با ۲۵۰؛ خرید ۲۵۰ی پیش از روز مرجوعی اثری روی آن ندارد.
  const expected = [(900 - 500) + (1200 - 750) - (180 - 100), 110];
  assert.deepEqual(plain(run('rpProfit()')).sections[0].groups.map(g => g.amount), expected);
  assert.deepEqual(plain(run('insights()')).profitable.map(r => r.profit), expected);
  // صندوق این ماه و اتاق فرمان هم همین قاعده را دارند؛ خرید بعد از فروش سود گذشته را عوض نمی‌کند.
  const others = () => { const deck = run("_managerDeckSales(_jalaliKey('1405/10/10'), _jalaliKey('1405/09/01'), _jalaliKey('1405/10/01'), 'تومان')");
    return [run("_computeDailyRegisterReport('month')").grossProfit, deck.previous.cost, deck.current.cost]; };
  assert.deepEqual(others(), [450 - 80 + 110, 500, 750 - 100 + 90]);
  run("_db.purchases.push({ id: 3, date_jalali: '1405/10/09', items: [{ type_id: 1, qty: 1, unit_price: 9999 }] })");
  assert.deepEqual(plain(run('insights()')).profitable.map(r => r.profit), expected, 'a purchase after the sale never rewrites its profit');
  assert.deepEqual(others(), [450 - 80 + 110, 500, 750 - 100 + 90]);
  run('_db.purchases.pop()');
  assert.deepEqual([...run('_stockCostPrices()')].map(([id, row]) => [id, row.price]), [['1', 250], ['2', 90]]);
});

test('a full return leaves nothing, and VAT is not profit: both reports still agree in both methods', () => {
  for (const method of ['last', 'average']) {
    const { run } = shop(method);
    run(`_db.packages = [
      { id: 1, type_id: 1, invoice_id: 'f', quantity: 5, total_amount: 990, tax_amount: 90, start_date: '1405/09/20' },
      { id: 2, type_id: 1, invoice_id: 'f', invoice_return_id: 'r', sale_return: true, quantity: -5, total_amount: -990, tax_amount: -90, start_date: '1405/10/06' },
      { id: 3, type_id: 1, invoice_id: 'g', quantity: 2, total_amount: 660, tax_amount: 60, start_date: '1405/09/25' }]`);
    assert.equal(run('rpProfit().value'), 600 - 200, method);
    assert.equal(run('insights().profitable[0].profit'), 400, method);
  }
});

test('the summary of a profit adds up to the number that was tapped, in both reports and both methods', () => {
  for (const method of ['last', 'average']) {
    const { run } = shop(method);
    const report = run('explainProductProfit({ lines: rpProfit().sections[0].groups[0].lines, book: _costBook(_rpDay), profit: rpProfit().sections[0].groups[0].amount })');
    const insight = run('explainProductProfit({ lines: insights().profitable[0].lines, book: _costBook(), profit: insights().profitable[0].profit })');
    for (const [x, amount] of [[report, run('rpProfit().sections[0].groups[0].amount')], [insight, run('insights().profitable[0].profit')]]) {
      assert.deepEqual([x.soldQty, x.soldAmount, x.returnedQty, x.returnedAmount, x.qty, x.netSale], [8, 2100, 1, 180, 7, 1920], method);
      assert.equal(x.profit, amount);
      assert.equal(x.netSale - x.cost, amount);
    }
  }
});

test('tapping the number opens the summary: net sales, return, cost, method, purchases and margin', () => {
  const { run, loaded } = shop('average');
  const card = open => run(`_rp.open.add('profit'); _rp.why.clear(); ${open ? "_rp.why.add('profit-0-0');" : ''} _rpCardHtml(rpProfit())`);
  assert.doesNotMatch(card(false), /class="profit-why"/);
  assert.match(card(false), /class="profit-num" aria-expanded="false"[^>]*onclick="_rpToggle\('why','profit-0-0'\)"><span>920</);
  const html = card(true);
  for (const text of ['فروش: 8 عدد × 263', 'مرجوعی: 1 عدد', 'فروش خالص: 7 عدد', 'بهای تمام‌شده: 7 عدد × 143', '−1000', 'سود ناخالص', 'سود روی خرید 92٪', 'میانگین موزون خریدها، تا روز هر فروش', '1405/10/01 · 10 عدد', 'فی 250', '1405/09/01 · 10 عدد', 'فی 100']) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /شمارش‌های انبار به این دستگاه نرسیده/);
  loaded.moves = false;
  assert.match(card(true), /شمارش‌های انبار به این دستگاه نرسیده/);
  const view = why => run(`_catalogInsightsHtml(insights(), { canMoney: true, openWhy: new Set(${why}), book: _costBook() })`);
  assert.doesNotMatch(view('[]'), /class="profit-why"/);
  assert.match(view("['1']"), /_insightWhy\(1\)[\s\S]*class="profit-why"[\s\S]*سود ناخالص/);
  assert.match(shop('last').run("_catalogInsightsHtml(insights(), { canMoney: true, openWhy: new Set(['1']), book: _costBook() })"), /آخرین قیمت خرید، تا روز هر فروش/);
});

test('names stay escaped and staff without money access get no breakdown at all', () => {
  const { run } = shop('average');
  assert.match(run("_profitWhyHtml(explainProductProfit({ lines: [] }), { unit: '<i>' })"), /&lt;i&gt;/);
  const limited = run(`JSON.stringify(_computeCatalogInsights({ types: PKG_TYPES, packages: _db.packages, today: ${TODAY}, days: 30, dayOf: _jalaliDayNum, canMoney: false }))`);
  assert.doesNotMatch(limited, /"lines"|"cost"|"unit"/);
});

test('the guide and the assistant know the method and where the breakdown is', () => {
  const { TP_GUIDE } = require('../../app-guide');
  const topic = TP_GUIDE.find(row => row.id === 'cost-method');
  assert.match(topic.steps.join(' '), /روی عدد سود یک کالا بزن[\s\S]*سیاست مالی/);
  const { QUERY_PROMPT } = require('../utils/aiGuideQuery');
  assert.ok(QUERY_PROMPT.includes(`«${topic.title}»`));
});
