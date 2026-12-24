const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { planBudgetPurchase } = require('../../app-allocations');

const TODAY = 1000;
const run = (over = {}) => planBudgetPurchase({
  supplierId: 5, budget: 50_000_000, coverDays: 30, todayDayNum: TODAY, jalaliDayNumFn: Number, ...over,
});
const product = (id, extra = {}) => ({ id, label: 'کالا ' + id, price: 1_000_000, track_stock: true, stock_qty: 0, ...extra });
const buy = (items, extra = {}) => ({ id: 1, supplier_id: 5, date_jalali: 800, items, ...extra });
const line = (type_id, unit_price) => ({ type_id, unit_price, qty: 1 });
// فروش یکنواخت در ۹۰ روز: count بار، هر بار qty عدد
const sold = (type_id, count, qty, price = 1_000_000) => Array.from({ length: count }, (_, i) =>
  ({ type_id, quantity: qty, total_amount: price * qty, start_date: TODAY - Math.floor(i * 90 / count) }));
const pick = plan => Object.fromEntries(plan.items.map(it => [it.type_id, it.qty]));
const why = plan => Object.fromEntries(plan.skipped.map(it => [it.type_id, it.reason]));

test('needs = recent sales for the period minus stock, and the total never passes the budget', () => {
  const data = {
    products: [product(1, { stock_qty: 10 }), product(2, { stock_qty: 3, price: 2_000_000 }), product(3)],
    purchases: [buy([line(1, 600_000), line(2, 1_200_000), line(3, 900_000)])],
    packages: [...sold(1, 30, 4), ...sold(2, 18, 3, 2_000_000), ...sold(3, 20, 3)],
  };
  const full = run({ ...data, budget: 100_000_000 });
  assert.deepEqual(pick(full), { 1: 30, 2: 15, 3: 20 });
  assert.equal(full.total, 30 * 600_000 + 15 * 1_200_000 + 20 * 900_000);
  assert.equal(full.left, 100_000_000 - full.total);
  assert.equal(full.items[0].confidence, 'high');
  for (const budget of [500_000, 3_000_000, 20_000_000, 50_000_000]) {
    const plan = run({ ...data, budget });
    assert.ok(plan.total <= budget && plan.left === budget - plan.total);
    assert.equal(plan.needTotal, full.total);
    for (const it of plan.items) assert.ok(Number.isInteger(it.qty) && it.qty <= it.need);
    // چیزی که هنوز لازم است و پولش می‌رسد جا نمی‌ماند
    for (const it of [...plan.items, ...plan.skipped]) if (it.qty < it.need) assert.ok(it.price > plan.left);
  }
  // بودجه کم بین همه پخش می‌شود، نه فقط پرسودترین
  assert.equal(Object.keys(pick(run({ ...data, budget: 20_000_000 }))).length, 3);
});

test('reasons for not buying', () => {
  const plan = run({
    products: [product(1, { stock_qty: 500 }), product(2), product(3), product(4, { price: 100 }), product(5), product(6), product(7, { archived: true }), product(8, { min_stock: 4, stock_qty: 1 })],
    purchases: [buy([1, 2, 3, 7, 8].map(id => line(id, 500_000))), buy([line(4, 500_000), { type_id: 5, qty: 1 }], { id: 2 }),
      buy([line(6, 500_000)], { id: 3, date_jalali: 995 })],
    packages: [...sold(1, 9, 10), { type_id: 2, quantity: 1, total_amount: 1, start_date: 850 }, ...sold(4, 9, 1, 400_000), ...sold(5, 9, 1), ...sold(7, 9, 9)],
  });
  assert.deepEqual(why(plan), { 1: 'enough', 2: 'no_recent_sale', 3: 'no_recent_sale', 4: 'no_profit', 5: 'no_price', 6: 'too_new' });
  assert.deepEqual(pick(plan), { 8: 3 }); // فروش ندارد، ولی زیر نقطه سفارش است
  assert.equal(plan.items[0].confidence, 'low');
  assert.equal(plan.skipped.find(it => it.type_id === 2).idleDays, 150);
  assert.equal(plan.skipped.find(it => it.type_id === 1).daysLeft, 500);
});

test('only this supplier, latest price, no cancelled purchases, other currencies or future sales', () => {
  const plan = run({
    products: [product(1), product(2)],
    purchases: [
      buy([line(1, 100_000)]), buy([line(1, 200_000)], { id: 2, date_jalali: 900 }), buy([line(1, 999)], { id: 3, date_jalali: 950, status: 'cancelled' }),
      buy([line(1, 7)], { id: 4, date_jalali: 960, currency: 'دلار' }), buy([line(1, 50_000), line(2, 50_000)], { id: 5, date_jalali: 970, supplier_id: 9 }),
    ],
    packages: [...sold(1, 9, 10), ...sold(2, 9, 10), { type_id: 1, quantity: 900, total_amount: 1, start_date: TODAY + 5 }],
  });
  assert.deepEqual(plan.items.map(it => [it.type_id, it.qty, it.price]), [[1, 30, 200_000]]);
});

test('a few days of history or unknown stock is flagged, not multiplied', () => {
  const plan = run({
    products: [product(1), product(2, { track_stock: undefined, stock_qty: undefined })],
    purchases: [buy([line(1, 1000)], { date_jalali: 998 }), buy([line(2, 1000)], { id: 2 })],
    packages: [{ type_id: 1, quantity: 14, total_amount: 14_000_000, start_date: 999 }, ...sold(2, 30, 1)],
  });
  assert.equal(plan.items.find(it => it.type_id === 1).qty, 30); // ۱۴ عدد در ۱۴ روز، نه ۱۴ عدد در ۲ روز
  assert.deepEqual(plan.items.map(it => it.confidence), ['low', 'low']);
  assert.equal(plan.items.find(it => it.type_id === 2).stock, null);
  assert.equal(run({ todayDayNum: null, products: [product(1)] }).items.length, 0);
});

test('the button is only for people who may see amounts, and saving stays with the user', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../app-suppliers.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(src, /active && _canBudgetPurchase\(\) \? \['🎯 خرید با بودجه', `openBudgetPurchaseModal/);
  assert.match(src, /_suppliersSeeMoney\(\) && \(typeof _canViewFinanceMargin/);
  const flow = src.slice(src.indexOf('function _canBudgetPurchase'), src.indexOf('function openBulkStocktakeModal'));
  assert.doesNotMatch(flow, /_save\(|purchases\.add|_recordStockMove/);
  assert.match(flow, /openSupplierPurchaseModal\(plan\.supplierId, null, \{ items \}\)/);
});
