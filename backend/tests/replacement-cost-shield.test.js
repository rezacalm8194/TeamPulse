'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const { parseFinancePolicyInput, evaluateReplacementFloor } = require(path.join(root, 'app-allocations.js'));
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const appSuppliers = fs.readFileSync(path.join(root, 'app-suppliers.js'), 'utf8');
const appGuide = fs.readFileSync(path.join(root, 'app-guide.js'), 'utf8');
const aiGuide = fs.readFileSync(path.join(root, 'backend', 'utils', 'aiGuideQuery.js'), 'utf8');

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

test('_parseSupplierPriceText parses WhatsApp/Telegram Persian price updates accurately', () => {
  const vm = require('node:vm');
  const start = appSuppliers.indexOf('function _parseSupplierPriceText(');
  assert.ok(start > 0, '_parseSupplierPriceText should exist in app-suppliers.js');
  const end = appSuppliers.indexOf('\n}', start);
  const fnSrc = appSuppliers.slice(start, end + 2);
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  const sample = [
    '• دریل ۷۵۰ وات شد ۲٬۶۵۰٬۰۰۰',
    '✅ الکترود E6013 - ۱۹۵ هزار',
    'QA-1004 صفحه برش ۱۱۵: 85,000 تومان',
    'روغن برش ۳۲۰ هزار / مته کبالت 2.45 میلیون',
    'سلام لیست جدید امروز:',
  ].join('\n');

  const rows = ctx._parseSupplierPriceText(sample);
  assert.equal(rows.length, 5);
  assert.equal(rows[0].name, 'دریل 750 وات');
  assert.equal(rows[0].price, '2650000');
  assert.equal(rows[1].sku, 'E6013');
  assert.equal(rows[1].price, '195000');
  assert.equal(rows[2].sku, 'QA-1004');
  assert.equal(rows[2].price, '85000');
  assert.equal(rows[3].price, '320000');
  assert.equal(rows[4].price, '2450000');
});
