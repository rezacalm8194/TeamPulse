const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const supSrc = fs.readFileSync(path.resolve(__dirname, '../../app-suppliers.js'), 'utf8');
const start = supSrc.indexOf('var _lastStocktakeUndo = null;');
const end = supSrc.indexOf('// اگر پول به همه سفارش‌ها نرسد', start);
assert.ok(start > 0 && end > start, 'pro stocktake helpers block found');

function makeCtx(db = {}) {
  const store = new Map();
  const ctx = vm.createContext({
    _db: db,
    window: { _activeDBKey: 'ws1' },
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
    },
    enDigits: s => String(s || '').replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))),
    _stockParseQty: v => Number(String(v).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))),
    _stockUnitLabel: pt => pt?.unit || 'عدد',
    warehouseBalance: (_d, typeId) => {
      const pt = (_d.package_types || []).find(t => String(t.id) === String(typeId));
      return Number(pt?.stock_qty) || 0;
    },
  });
  vm.runInContext(supSrc.slice(start, end), ctx);
  return ctx;
}

test('cumulative add expression supports plain numbers, cartons (3*24), and Persian digits', () => {
  const ctx = makeCtx();
  assert.equal(ctx._parseStocktakeAddExpr('12'), 12);
  assert.equal(ctx._parseStocktakeAddExpr('3*24'), 72);
  assert.equal(ctx._parseStocktakeAddExpr('۳ × ۲۴'), 72);
  assert.equal(ctx._parseStocktakeAddExpr('۲.۵ * ۴'), 10);
  assert.ok(Number.isNaN(ctx._parseStocktakeAddExpr('abc')));
});

test('post-count stock moves adjust effective count and ignore stocktake adjustments', () => {
  const ctx = makeCtx();
  const countedAt = '2026-12-30T10:00:00.000Z';
  const moves = [
    { type_id: 1, warehouse_id: 'w1', delta: -5, ref_type: 'sale', created_at: '2026-12-30T09:00:00.000Z' },
    { type_id: 1, warehouse_id: 'w1', delta: -2, ref_type: 'sale', created_at: '2026-12-30T11:00:00.000Z' },
    { type_id: 1, warehouse_id: 'w1', delta: +4, ref_type: 'stocktake', created_at: '2026-12-30T11:30:00.000Z' },
    { type_id: 1, warehouse_id: 'w2', delta: -3, ref_type: 'sale', created_at: '2026-12-30T11:15:00.000Z' },
  ];
  assert.equal(ctx._stocktakePostCountDelta(moves, 1, 'w1', countedAt), -2);
});

test('suspicious discrepancy detection flags extreme ratios or >=100 diff and unchecks by default', () => {
  const db = {
    package_types: [
      { id: 1, label: 'صفحه برش ۱۸۰', sku: 'D180', track_stock: true, stock_qty: 50, buy_price: 20000 },
      { id: 2, label: 'مته ۸', sku: 'M8', track_stock: true, stock_qty: 20, buy_price: 15000 },
    ],
  };
  const ctx = makeCtx(db);
  assert.equal(ctx._isStocktakeRowSuspicious(50, 5), true);
  assert.equal(ctx._isStocktakeRowSuspicious(50, 500), true);
  assert.equal(ctx._isStocktakeRowSuspicious(20, 18), false);

  const plan = ctx._buildStocktakeReviewPlan(db.package_types, {
    '1': { qty: 5, counted_at: '2026-12-30T10:00:00.000Z' },
    '2': { qty: 18, counted_at: '2026-12-30T10:00:00.000Z' },
  }, '', [
    { type_id: 2, delta: -1, ref_type: 'sale', created_at: '2026-12-30T11:00:00.000Z' },
  ]);
  assert.equal(plan.length, 2);
  const r1 = plan.find(r => r.type_id === 1);
  const r2 = plan.find(r => r.type_id === 2);
  assert.equal(r1.suspicious, true);
  assert.equal(r1.checked, false);
  assert.equal(r1.valueDiff, -900000);
  assert.equal(r2.suspicious, false);
  assert.equal(r2.checked, true);
  assert.equal(r2.postDelta, -1);
  assert.equal(r2.counted, 17);
  assert.equal(r2.diff, -3);
  assert.equal(r2.valueDiff, -45000);
});

test('voice parser matches product name and supports both set and additive count', () => {
  const ctx = makeCtx();
  const tracked = [
    { id: 1, label: 'صفحه برش ۱۸۰ بوش', sku: 'B180', track_stock: true },
    { id: 2, label: 'مته ۸ کبالت', sku: 'M8', track_stock: true },
  ];
  const p1 = ctx._parseStocktakeVoice('صفحه برش ۱۸۰ بوش ۴۵ عدد', tracked);
  assert.equal(p1.pt.id, 1);
  assert.equal(p1.qty, 45);
  assert.equal(p1.isAdd, false);
  const p2 = ctx._parseStocktakeVoice('مته ۸ به اضافه ۱۲', tracked);
  assert.equal(p2.pt.id, 2);
  assert.equal(p2.qty, 12);
  assert.equal(p2.isAdd, true);
});

test('stocktake draft persists and clears per workspace + warehouse', () => {
  const ctx = makeCtx();
  ctx._saveStocktakeDraft('w1', { blind: true, scanPlusOne: true, note: 'قفسه ۱', entries: { '1': { qty: 14, counted_at: '2026-12-30T10:00:00.000Z' } } });
  const loaded = ctx._loadStocktakeDraft('w1');
  assert.equal(loaded.blind, true);
  assert.equal(loaded.scanPlusOne, true);
  assert.equal(loaded.entries['1'].qty, 14);
  ctx._clearStocktakeDraft('w1');
  assert.equal(ctx._loadStocktakeDraft('w1'), null);
});
