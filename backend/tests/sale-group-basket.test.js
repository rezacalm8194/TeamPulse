const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const finance = fs.readFileSync(path.join(__dirname, '../../app-finance.js'), 'utf8').replace(/\r\n/g, '\n');
const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = (src, name) => {
  const m = src.match(new RegExp(`^function ${name}\\([\\s\\S]*?^}`, 'm'));
  assert.ok(m, `missing ${name}`);
  return m[0];
};

test('multi-item sales with sale_group_id collapse into one row with summed total and 1 month count', () => {
  const ctx = {
    _isTomanCurrency: c => !c || c === 'تومان',
    _moneyCurrency: c => c || 'تومان',
  };
  vm.createContext(ctx);
  vm.runInContext([
    fn(finance, '_groupPurchasesHistory'),
    fn(finance, '_purchaseMonthTomanAmount'),
    fn(finance, '_purchasesMonthHeaderStats'),
  ].join('\n'), ctx);

  const raw = [
    { id: 101, student_id: 7, sale_group_id: 'sg_1', type_label: 'کوچینگ', quantity: 1, total_amount: 5000000, initial_cost: 0, currency: 'تومان' },
    { id: 102, student_id: 7, sale_group_id: 'sg_1', type_label: 'سایت', quantity: 2, total_amount: 3000000, initial_cost: 0, currency: 'تومان' },
    { id: 103, student_id: 7, sale_group_id: 'sg_1', type_label: 'پشتیبانی', quantity: 1, total_amount: 1000000, initial_cost: 500000, currency: 'تومان' },
    { id: 104, student_id: 8, type_label: 'سئو', quantity: 1, total_amount: 2000000, initial_cost: 0, currency: 'تومان' },
  ];

  const grouped = ctx._groupPurchasesHistory(raw, raw);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].id, 101);
  assert.equal(grouped[0].saleGroupRows.length, 3);
  assert.equal(grouped[0].total_amount, 9000000);
  assert.equal(grouped[0].initial_cost, 500000);
  assert.equal(grouped[0].quantity, 1);
  assert.equal(grouped[0].unit_price, 0);
  assert.equal(grouped[1].id, 104);
  assert.equal(grouped[1].saleGroupRows, undefined);

  const stats = ctx._purchasesMonthHeaderStats(grouped, grouped);
  assert.equal(stats.count, 2, '3-item basket + 1 single sale = 2 sales in month');
  assert.equal(stats.tomanSum, 11500000);
});

test('_findSameOrderPackages prefers sale_group_id over timestamp proximity', () => {
  const ctx = { _db: { packages: [] } };
  vm.createContext(ctx);
  vm.runInContext(fn(app, '_findSameOrderPackages'), ctx);
  const all = [
    { id: 1, student_id: 5, sale_group_id: 'sg_A', created_at: '2026-12-26T10:00:00Z' },
    { id: 2, student_id: 5, sale_group_id: 'sg_A', created_at: '2026-12-26T10:00:30Z' },
    { id: 3, student_id: 5, sale_group_id: 'sg_B', created_at: '2026-12-26T10:00:05Z' },
  ];
  const order = ctx._findSameOrderPackages(all[0], all);
  assert.deepEqual([...order].map(x => x.id), [1, 2]);
});
