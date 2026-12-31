'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const { parseFinancePolicyInput, sanitizeFinancePolicy, stripFinancePolicyForStaff, evaluateReplacementFloor } = require(path.join(root, 'app-allocations.js'));
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const appSuppliers = fs.readFileSync(path.join(root, 'app-suppliers.js'), 'utf8');
const appGuide = fs.readFileSync(path.join(root, 'app-guide.js'), 'utf8');
const aiGuide = fs.readFileSync(path.join(root, 'backend', 'utils', 'aiGuideQuery.js'), 'utf8');

test('QA Bug #1: sanitizeFinancePolicy and stripFinancePolicyForStaff preserve below_cost_mode and price_validity_days', () => {
  for (const [mode, days] of [['strict', '7'], ['block_staff', '30'], ['off', '365'], ['strict', '۱'], ['off', '۳۶۵']]) {
    const parsed = parseFinancePolicyInput({ below_cost_mode: mode, price_validity_days: days });
    assert.equal(parsed.ok, true);
    const clean = sanitizeFinancePolicy(parsed.value);
    assert.equal(clean.below_cost_mode, mode);
    assert.equal(clean.price_validity_days, parsed.value.price_validity_days);
    const forStaff = stripFinancePolicyForStaff({ ...clean, fixed_monthly_cost: 50000000 });
    assert.equal(forStaff.below_cost_mode, mode);
    assert.equal(forStaff.price_validity_days, parsed.value.price_validity_days);
    assert.equal(forStaff.fixed_monthly_cost, undefined);
  }
});

test('QA Bug #2: evaluateReplacementFloor handles Persian quantities ("۳", "۵", "۲٫۵") and exact boundary scenarios F03..F27', () => {
  // F03: 3 kg @ 220k, discount 209,999 -> net 450,001 >= 450,000 -> loss 0
  const f03 = evaluateReplacementFloor({ unitPrice: 220000, quantity: '۳', lineDiscount: 209999, replacementCost: 150000, buyPrice: 140000 });
  assert.equal(f03.belowCost, false);
  assert.equal(f03.lossTotal, 0);

  // F04: 3 kg @ 220k, discount 210,000 -> net 450,000 == 450,000 -> loss 0
  const f04 = evaluateReplacementFloor({ unitPrice: 220000, quantity: '۳', lineDiscount: 210000, replacementCost: 150000, buyPrice: 140000 });
  assert.equal(f04.belowCost, false);
  assert.equal(f04.lossTotal, 0);

  // F05: 3 kg @ 220k, discount 210,001 -> net 449,999 -> loss 1
  const f05 = evaluateReplacementFloor({ unitPrice: 220000, quantity: '۳', lineDiscount: 210001, replacementCost: 150000, buyPrice: 140000 });
  assert.equal(f05.belowCost, true);
  assert.equal(f05.lossTotal, 1);

  // F11: 5 kg @ 100k -> loss 250,000
  const f11 = evaluateReplacementFloor({ unitPrice: 100000, quantity: '۵', replacementCost: 150000, buyPrice: 140000 });
  assert.equal(f11.belowCost, true);
  assert.equal(f11.lossTotal, 250000);

  // F14: 2.5 kg ("۲٫۵") @ 100k -> loss 125,000
  const f14 = evaluateReplacementFloor({ unitPrice: 100000, quantity: '۲٫۵', replacementCost: 150000, buyPrice: 140000 });
  assert.equal(f14.belowCost, true);
  assert.equal(f14.lossTotal, 125000);

  // F27: 3 electrodes (660k) + 2 discs (170k) = 830k, invoice discount 300k -> losses 28,554 and 11,446 (sum 40,000)
  const share1 = (660000 / 830000) * 300000;
  const share2 = (170000 / 830000) * 300000;
  const f27a = evaluateReplacementFloor({ unitPrice: 220000, quantity: '۳', invoiceDiscountShare: share1, replacementCost: 150000, buyPrice: 140000 });
  const f27b = evaluateReplacementFloor({ unitPrice: 85000, quantity: '۲', invoiceDiscountShare: share2, replacementCost: 60000, buyPrice: 55000 });
  assert.equal(f27a.lossTotal, 28554);
  assert.equal(f27b.lossTotal, 11446);
  assert.equal(f27a.lossTotal + f27b.lossTotal, 40000);
});

test('QA Bug #3: saveSupplierForm and saveSupplierPayment never reference purchase items', () => {
  const occurrences = (appSuppliers.match(/pt\.replacement_cost = unitCost;/g) || []).length;
  assert.equal(occurrences, 1, 'replacement_cost update from items must only exist inside saveSupplierPurchase');
});

test('evaluateReplacementFloor catches below-replacement-cost discount even when above old purchase price', () => {
  // Old buy = 200, new supplier replacement cost = 210, selling at 215 with 10 discount -> net 205 (< 210)
  const r = evaluateReplacementFloor({
    unitPrice: 215,
    quantity: 1,
    lineDiscount: 10,
    replacementCost: 210,
    buyPrice: 200,
    minMarginPct: 0,
  });
  assert.equal(r.active, true);
  assert.equal(r.baseCost, 210);
  assert.equal(r.effectiveUnitPrice, 205);
  assert.equal(r.belowCost, true);
  assert.equal(r.lossTotal, 5);
});

test('evaluateReplacementFloor catches margin below minMarginPct and accounts for invoice-level discount share', () => {
  // Replacement cost = 210, min margin = 10% -> floor = 231; selling 2 units at 230 each (after invoice discount share)
  const r = evaluateReplacementFloor({
    unitPrice: 240,
    quantity: 2,
    lineDiscount: 0,
    invoiceDiscountShare: 20,
    replacementCost: 210,
    buyPrice: 200,
    minMarginPct: 10,
  });
  assert.equal(r.active, true);
  assert.equal(r.effectiveUnitPrice, 230);
  assert.equal(r.belowCost, false);
  assert.equal(r.belowMargin, true);
  assert.equal(r.floorPrice, 231);
});

test('parseFinancePolicyInput validates below_cost_mode and price_validity_days', () => {
  const ok = parseFinancePolicyInput({ below_cost_mode: 'block_staff', price_validity_days: '21' });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.below_cost_mode, 'block_staff');
  assert.equal(ok.value.price_validity_days, 21);

  const def = parseFinancePolicyInput({ below_cost_mode: 'warn', price_validity_days: '14' });
  assert.equal(def.ok, true);
  assert.equal(def.value, undefined);

  const bad = parseFinancePolicyInput({ price_validity_days: '0' });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'invalid_price_validity');

  const badHigh = parseFinancePolicyInput({ price_validity_days: '400' });
  assert.equal(badHigh.ok, false);
  assert.equal(badHigh.error, 'invalid_price_validity');
});

test('replacement cost updates automatically on supplier price-list apply and new supplier purchases', () => {
  assert.match(appSuppliers, /pt\.replacement_cost = plan\.buy;/);
  assert.match(appSuppliers, /pt\.replacement_cost_updated_at = stamp;/);
  assert.match(appSuppliers, /pt\.replacement_cost = unitCost;/);
  assert.match(appSuppliers, /sf-price-validity/);
  assert.match(appSuppliers, /_stalePriceBannerHtml/);
});

test('below-cost shield and price staleness alerts are wired into invoice, single sale, dashboard, settings, and guide', () => {
  assert.match(appJs, /function _belowCostPolicy\(/);
  assert.match(appJs, /function _invoiceLineFloorHintHtml\(/);
  assert.match(appJs, /function _findBelowCostLines\(/);
  assert.match(appJs, /function _stalePriceSuppliers\(/);
  assert.match(appJs, /function _openSupplierPriceInquiry\(/);
  assert.match(appJs, /id="set-fp-below-cost-mode"/);
  assert.match(appJs, /id="set-fp-price-validity"/);
  assert.match(appJs, /_stalePriceBannerHtml\(true\)/);
  assert.match(appJs, /invoice-margin-replacement/);
  assert.match(appGuide, /id:\s*'below-cost-shield'/);
  assert.match(aiGuide, /سپر فروش زیر قیمت جایگزینی و هشدار کهنگی قیمت/);
});

test('_parseSupplierPriceText rejects negative/zero/non-product lines, preserves word boundaries, and converts explicit Rial in Toman mode', () => {
  const vm = require('node:vm');
  const start = appSuppliers.indexOf('function _parseSupplierPriceText(');
  const end = appSuppliers.indexOf('\n}', start);
  const fnSrc = appSuppliers.slice(start, end + 2);
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  const sample = [
    'واشر منفی -5000',
    'روغن 320000 ریال',
    'شماره پیگیری 12345',
    'سیم 0 تومان',
    'پیام بدون قیمت',
    'دریل ۷۵۰ وات شد ۲٬۶۵۰٬۰۰۰',
  ].join('\n');

  const rows = ctx._parseSupplierPriceText(sample, 'toman');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, 'روغن');
  assert.equal(rows[0].price, '32000');
  assert.equal(rows[1].price, '2650000');
  assert.equal(rows.rejected.length, 4);
});

test('Retest fixes: price_validity_days is whitelisted in students.update & _newStudentRow, and replacement profit uses _catalogReplacementInfo', () => {
  assert.match(appJs, /'default_margin_round', 'price_validity_days'/);
  assert.match(appJs, /price_validity_days:Number\(p\.price_validity_days\)/);
  assert.match(appJs, /const info = pt && typeof _catalogReplacementInfo === 'function' \? _catalogReplacementInfo\(pt\) : null;/);
});

test('At-risk catalog report finds below-cost and low-margin items and rounds suggested prices UP to protect margin', () => {
  const vm = require('node:vm');
  const start = appSuppliers.indexOf('function _findAtRiskCatalogItems(');
  assert.ok(start > 0, '_findAtRiskCatalogItems should exist in app-suppliers.js');
  const end = appSuppliers.indexOf('\n}', start);
  const fnSrc = appSuppliers.slice(start, end + 2);
  const ctx = {
    _supplierMarginRule: s => (s && s.default_margin_pct ? { pct: s.default_margin_pct, round: s.default_margin_round || 5000 } : { pct: 0, round: 1000 }),
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app-allocations.js'), 'utf8') + fnSrc, ctx);

  const types = [
    { id: 1, label: 'الکترود', item_kind: 'product', buy_price: 140000, replacement_cost: 210000, price: 205000, supplier_id: 10 },
    { id: 2, label: 'صفحه برش', item_kind: 'product', buy_price: 85000, replacement_cost: 85000, price: 90000, supplier_id: 10 },
    { id: 3, label: 'دریل', item_kind: 'product', buy_price: 2000000, replacement_cost: 2000000, price: 2600000, supplier_id: 10 },
    { id: 4, label: 'سرویس', item_kind: 'service', buy_price: 0, price: 500000 },
  ];
  const students = [{ id: 10, default_margin_pct: 25, default_margin_round: 5000 }];
  const risk = ctx._findAtRiskCatalogItems(types, { minMarginPct: 10 }, students);

  assert.equal(risk.length, 2);
  // First item is below replacement cost (205k < 210k), suggested = ceil(210k * 1.25 / 5000) * 5000 = 265,000
  assert.equal(risk[0].id, 1);
  assert.equal(risk[0].isBelowCost, true);
  assert.equal(risk[0].lossPerUnit, 5000);
  assert.equal(risk[0].suggestedPrice, 265000);
  // Second item is low margin (90k < 85k * 1.10 = 93,500), suggested = ceil(85k * 1.25 / 5000) * 5000 = 110,000 (not 105,000!)
  assert.equal(risk[1].id, 2);
  assert.equal(risk[1].isLowMargin, true);
  assert.equal(risk[1].suggestedPrice, 110000);

  assert.match(appSuppliers, /function openAtRiskPricesModal\(/);
  assert.match(appSuppliers, /function _applyAtRiskPrices\(/);
  assert.match(appSuppliers, /function _undoAtRiskPrices\(/);
});

test('one profit formula: cost 2,000,000 with 35% is suggested at 2,700,000 and shown as 35% everywhere', () => {
  const vm = require('node:vm');
  const core = require('../../app-allocations');
  const finance = fs.readFileSync(path.join(__dirname, '../../app-finance.js'), 'utf8').replace(/\r\n/g, '\n');
  const src = name => { const from = [appJs, appSuppliers, finance].map(s => s.replace(/\r\n/g, '\n')).find(s => s.includes(`\nfunction ${name}(`)); const at = from.indexOf(`\nfunction ${name}(`); return from.slice(at, from.indexOf('\n}', at) + 2); };
  const catalog = core.calculateProductMargin({ unitCost: 2000000, sellingPrice: 2700000, minMarginPct: 35 });
  assert.deepEqual([catalog.suggestedPrice, Math.round(catalog.marginPct * 10) / 10, catalog.status], [2700000, 35, 'ok']);
  const floor = core.evaluateReplacementFloor({ unitPrice: 2700000, replacementCost: 2000000, buyPrice: 1800000, minMarginPct: 35 });
  assert.deepEqual([floor.floorPrice, floor.marginPct, floor.belowMargin], [2700000, 35, false]);
  const invoice = core.calculateInvoiceProfit({ lines: [{ gross: 2700000, quantity: 1, unitCost: 2000000 }], minMarginPct: 35 });
  assert.deepEqual([Math.round(invoice.lines[0].marginPct * 10) / 10, Math.round(invoice.totalMarginPct * 10) / 10, invoice.status], [35, 35, 'ok']);
  const ctx = vm.createContext({ _supplierMarginRule: () => ({ pct: 0, round: 1000 }), _mainCurrency: () => 'تومان', _invoiceText: v => v, _pkgTypePrice: v => Number(v) || 0, _fmtMarginPct: n => String(Math.round(n * 10) / 10), fmt: String });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app-allocations.js'), 'utf8') + ['_findAtRiskCatalogItems', '_catalogBaseCost', '_serviceCatalogMarginState'].map(src).join(''), ctx);
  const pt = { id: 1, label: 'سرم', item_kind: 'product', buy_price: 1800000, replacement_cost: 2000000, price: 2600000 };
  const [risk] = ctx._findAtRiskCatalogItems([pt], { minMarginPct: 35 }, []);
  assert.deepEqual([risk.suggestedPrice, risk.marginPct, risk.targetPct], [2700000, 30, 35]);
  const { html } = ctx._serviceCatalogMarginState(1, 2700000, { price: 1800000 }, 35, 0, pt);
  assert.match(html, /<strong>2700000<\/strong>/);
  assert.match(html, /سود روی خرید 35٪/);
  assert.doesNotMatch(html, /25\.9/);
  // هیچ جای برنامه سود کالا را دوباره روی فروش حساب نمی‌کند.
  for (const code of [appJs, appSuppliers, finance]) assert.doesNotMatch(code, /-\s*buyInfo\.price\)\s*\/\s*price|profit\s*\/\s*revenue|حاشیه سود این ردیف/);
});
