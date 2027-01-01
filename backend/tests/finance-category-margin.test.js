'use strict';
// سقف سود، حداقل سود هر دسته و هزینه ثابت سربه‌سر (۱۴۰۵/۱۰/۱۱)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const A = require('../../app-allocations.js');
const read = rel => fs.readFileSync(path.join(__dirname, '../..', rel), 'utf8').replace(/\r\n/g, '\n');
const fn = (src, name) => { const i = src.indexOf('function ' + name + '('); assert.ok(i >= 0, name); return src.slice(i, src.indexOf('\n}', i) + 2); };

test('profit on cost may exceed 100 percent', () => {
  assert.equal(A.parseFinancePolicyInput({ min_margin_pct: '۱۵۰' }).value.min_margin_pct, 150);
  assert.equal(A.sanitizeFinancePolicy({ min_margin_pct: 1000 }).min_margin_pct, 1000);
  assert.equal(A.parseFinancePolicyInput({ min_margin_pct: '1001' }).error, 'invalid_min_margin');
  assert.equal(A.sanitizeFinancePolicy({ min_margin_pct: 1001 }), undefined);
  const floor = A.evaluateReplacementFloor({ unitPrice: 240, buyPrice: 100, minMarginPct: 150 });
  assert.equal(floor.floorPrice, 250);
  assert.equal(floor.belowMargin, true);
  assert.equal(A.evaluateReplacementFloor({ unitPrice: 250, buyPrice: 100, minMarginPct: 150 }).belowMargin, false);
  assert.equal(A.calculateProductMargin({ unitCost: 100, sellingPrice: 240, minMarginPct: 150 }).belowMin, true);
});

test('category limits are cleaned, kept through server sanitizing and visible to staff', () => {
  const p = A.parseFinancePolicyInput({ min_margin_pct: '35', category_margins: { 'لوازم  جانبي': '۸۰', 'کابل': '', 'گوشی': '0' } });
  assert.deepEqual(p.value.category_margins, { 'لوازم جانبی': 80, 'گوشی': 0 });
  assert.deepEqual(A.sanitizeFinancePolicy(JSON.parse(JSON.stringify(p.value))), p.value);
  assert.deepEqual(A.stripFinancePolicyForStaff({ ...p.value, fixed_monthly_cost: 5 }), p.value);
  const bad = A.parseFinancePolicyInput({ category_margins: { 'گوشی': 'abc' } });
  assert.deepEqual([bad.ok, bad.error, bad.category], [false, 'invalid_category_margin', 'گوشی']);
  assert.equal(A.sanitizeFinancePolicy({ category_margins: { x: '5', y: -1, z: 2000 } }), undefined);
  assert.equal(A.sanitizeFinancePolicy({ category_margins: [1] }), undefined);
});

test('each product uses its category limit, otherwise the general one', () => {
  const p = { min_margin_pct: 35, category_margins: { 'گوشی': 5, 'هدیه': 0 } };
  assert.equal(A.policyMinMarginFor(p, 'گوشی'), 5);
  assert.equal(A.policyMinMarginFor(p, 'هدیه'), 0);
  assert.equal(A.policyMinMarginFor(p, 'قاب'), 35);
  assert.equal(A.policyMinMarginFor(p, undefined), 35);
  assert.equal(A.policyMinMarginFor(p, 'constructor'), 35);
  assert.equal(A.policyMinMarginFor(undefined, 'گوشی'), undefined);
  const r = A.financePolicyImpact([{ id: 1, category: 'گوشی', price: 110, cost: 100 }, { id: 2, category: 'قاب', price: 110, cost: 100 }], p);
  assert.deepEqual(r.items.map(x => x.id), [2]);
});

test('invoice profit checks every line with its own limit', () => {
  const lines = [
    { gross: 1100, discount: 0, quantity: 1, unitCost: 1000, minMarginPct: 5 },
    { gross: 110, discount: 0, quantity: 1, unitCost: 100, minMarginPct: 35 },
  ];
  const r = A.calculateInvoiceProfit({ lines, minMarginPct: 35 });
  assert.deepEqual(r.lines.map(l => l.status), ['ok', 'low']);
  assert.ok(Math.abs(r.minMarginPct - (5 * 1000 + 35 * 100) / 1100) < 1e-9); // ۷٫۷٪
  assert.equal(r.status, 'ok'); // سود کل ۱۰٪
  const same = A.calculateInvoiceProfit({ lines: lines.map(({ minMarginPct, ...l }) => l), minMarginPct: 35 });
  assert.equal(same.minMarginPct, 35);
  assert.equal(same.status, 'low');
  assert.equal(A.calculateInvoiceProfit({ lines: [] }).hasMinMargin, false);
});

test('sale shield and low-price list use the category limit', () => {
  const app = read('app.js'), sup = read('app-suppliers.js');
  const ctx = vm.createContext({ ...A, _db: { students: [], package_types: [] }, _financePolicy: () => ({ min_margin_pct: 35, category_margins: { 'گوشی': 5 } }),
    _mainCurrency: () => 'تومان', _isTomanCurrency: () => true });
  vm.runInContext([fn(app, '_belowCostPolicy'), fn(app, '_catalogReplacementInfo'), fn(app, '_evaluateSaleLineFloor'), fn(sup, '_findAtRiskCatalogItems')].join('\n'), ctx);
  const phone = { id: 1, label: 'گوشی', category: 'گوشی', buy_price: 100, price: 110 }, cover = { ...phone, id: 2, category: 'قاب' };
  assert.equal(ctx._evaluateSaleLineFloor(phone, { unitPrice: 110 }).belowMargin, false);
  const low = ctx._evaluateSaleLineFloor(cover, { unitPrice: 110 });
  assert.equal(low.belowMargin, true);
  assert.equal(low.policy.minMarginPct, 35);
  assert.deepEqual([...ctx._findAtRiskCatalogItems([phone, cover])].map(x => x.id), [2]);
});

test('renaming a category moves its limit; merging keeps the destination limit', () => {
  const move = (margins, a, b) => {
    const ctx = vm.createContext({ _fpCategoryKey: s => String(s).trim(), META: {}, _db: { meta: { finance_policy: { min_margin_pct: 10, category_margins: margins } } } });
    vm.runInContext(fn(read('app-suppliers.js'), '_moveCategoryMargin'), ctx);
    ctx._moveCategoryMargin(a, b);
    return JSON.parse(JSON.stringify(ctx._db.meta.finance_policy));
  };
  assert.deepEqual(move({ A: 5 }, 'A', 'B'), { min_margin_pct: 10, category_margins: { B: 5 } });
  assert.deepEqual(move({ A: 5, B: 9 }, 'A', 'B').category_margins, { B: 9 });
  assert.deepEqual(move({ A: 5 }, 'C', 'D').category_margins, { A: 5 });
});

test('break-even uses the settings number only when recorded costs are lower', () => {
  assert.deepEqual(A.effectiveFixedCost(30, 50), { amount: 50, fromPolicy: true });
  assert.deepEqual(A.effectiveFixedCost(70, 50), { amount: 70, fromPolicy: false });
  assert.deepEqual(A.effectiveFixedCost(70, undefined), { amount: 70, fromPolicy: false });
});

test('paying suppliers is not a fixed cost but stays in the cash average', () => {
  const key = d => Number(d.replace(/\//g, ''));
  const ctx = vm.createContext({
    _db: { staff: [{ salary: 100 }], staff_payments: [], expenses: [
      { date_jalali: '1405/06/01', amount: 300 }, { date_jalali: '1405/06/02', amount: 9000, source: 'supplier_payment' }] },
    _mainCurrency: () => 'تومان', _jalaliKey: key, _jalaliParse: s => s.split('/').map(Number), staffIsActive: () => true, staffIsPersonnel: () => true,
    _formatJalali: (y, m, d) => [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('/'), _addMonths: (y, m, d, n) => [y, m + n, d],
  });
  vm.runInContext(fn(read('app-finance.js'), '_managerRecordedCosts'), ctx);
  const r = ctx._managerRecordedCosts('1405/07/15');
  assert.equal(r.fixed, 200);
  assert.equal(r.average, 3100);
});

test('one toman below the limit never reads as equal to it, and the shortfall is told', () => {
  const at = (unitPrice, more) => A.evaluateReplacementFloor({ unitPrice, buyPrice: 230000, minMarginPct: 150, ...more });
  const edge = at(574999);
  assert.deepEqual([edge.belowMargin, edge.marginPct, edge.shortTotal], [true, 149.9, 1]);
  assert.deepEqual([at(320000).marginPct, at(320000).shortTotal], [39.1, 255000]);
  assert.deepEqual([at(575000).belowMargin, at(575000).marginPct, at(575000).shortTotal], [false, 150, 0]);
  assert.equal(at(574999, { quantity: 3 }).shortTotal, 3);
  assert.equal(at(575000, { quantity: 2, lineDiscount: 5000, invoiceDiscountShare: 1000 }).shortTotal, 6000);
  assert.deepEqual([at(229999).belowCost, at(229999).lossTotal, at(229999).shortTotal], [true, 1, 0]);
  const app = read('app.js');
  const ctx = vm.createContext({ _getAppLanguage: () => 'en', faDigits: String });
  vm.runInContext(fn(app, '_fmtMarginPct'), ctx);
  assert.deepEqual([ctx._fmtMarginPct(149.9996, 150), ctx._fmtMarginPct(149.9996), ctx._fmtMarginPct(39.13, 150), ctx._fmtMarginPct(150, 150)], ['149.9', '150', '39.1', '150']);
  assert.equal((app.match(/shortTotal\)\} [^`]*کم دارد/g) || []).length, 3);
});
