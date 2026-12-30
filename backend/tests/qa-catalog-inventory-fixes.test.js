const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const supSrc = fs.readFileSync(path.join(root, 'app-suppliers.js'), 'utf8');
const finSrc = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
const aiSrc = fs.readFileSync(path.join(root, 'app-ai.js'), 'utf8');

function extractFn(src, sig) {
  const i = src.indexOf(sig);
  assert.ok(i >= 0, `found ${sig}`);
  let depth = 0, started = false, end = i;
  for (let k = i; k < src.length; k++) {
    if (src[k] === '{') { depth++; started = true; }
    else if (src[k] === '}') { depth--; if (started && depth === 0) { end = k + 1; break; } }
  }
  return src.slice(i, end);
}

test('TP-QA-01: _packageQuantity preserves decimal quantities (2.5, 0.25, 12.75) for non-invoice sales', () => {
  const ctx = vm.createContext({
    enDigits: s => String(s || '').replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))),
  });
  vm.runInContext(extractFn(appSrc, 'function _packageQuantity('), ctx);
  assert.equal(ctx._packageQuantity({ quantity: 2.5 }), 2.5);
  assert.equal(ctx._packageQuantity({ quantity: '2.5' }), 2.5);
  assert.equal(ctx._packageQuantity({ quantity: '۲٫۵' }), 2.5);
  assert.equal(ctx._packageQuantity({ quantity: 0.25 }), 0.25);
  assert.equal(ctx._packageQuantity({ quantity: 12.75 }), 12.75);
  assert.equal(ctx._packageQuantity({ quantity: 2.5 }) * 160000, 400000);
  assert.match(appSrc, /np-svc-qty[^>]*step="any"[^>]*inputmode="decimal"/);
});

test('TP-QA-02: saveStockAdjust blocks manual reduction exceeding current warehouse balance', () => {
  assert.match(supSrc, /if \(mode === 'out' && qty > current\)/);
});

test('TP-QA-03: _buildStocktakeReviewPlan uses last purchase cost map when pt.buy_price is 0', () => {
  const start = supSrc.indexOf('var _lastStocktakeUndo = null;');
  const end = supSrc.indexOf('// اگر پول به همه سفارش‌ها نرسد', start);
  const db = {
    package_types: [{ id: 10, label: 'الکترود', sku: '1002', track_stock: true, stock_qty: 30, buy_price: 0 }],
  };
  const ctx = vm.createContext({
    _db: db,
    enDigits: s => String(s || ''),
    _stockParseQty: Number,
    _stockUnitLabel: () => 'کیلو',
    warehouseBalance: () => 30,
  });
  vm.runInContext(supSrc.slice(start, end), ctx);
  const costMap = new Map([['10', { price: 140000 }]]);
  const plan = ctx._buildStocktakeReviewPlan(db.package_types, { '10': { qty: 29, counted_at: '' } }, 'main', [], costMap);
  assert.equal(plan.length, 1);
  assert.equal(plan[0].diff, -1);
  assert.equal(plan[0].unitCost, 140000);
  assert.equal(plan[0].valueDiff, -140000);
});

test('TP-QA-04: _lowStockReorderGroups respects branch warehouse balance when warehouseId is given', () => {
  const db = {
    students: [{ id: 1, name: 'تأمین ابزار شمال', is_supplier: true }],
    package_types: [
      { id: 10, label: 'الکترود', track_stock: true, stock_qty: 34.5, min_stock: 8, supplier_id: 1 },
      { id: 11, label: 'صفحه برش', track_stock: true, stock_qty: 20, min_stock: 5, supplier_id: 1 },
    ],
  };
  const ctx = vm.createContext({
    _db: db,
    _supplierDisplayName: s => s?.name || '',
    warehouseBalance: (_d, tid, wh) => (wh === 'branch2' ? (tid === 10 ? 7.5 : 0) : 27),
  });
  vm.runInContext(extractFn(supSrc, 'function _lowStockReorderGroups('), ctx);
  const allGroups = ctx._lowStockReorderGroups(db.package_types, new Map(), new Map(), '');
  assert.equal(allGroups.length, 0);
  const branchGroups = ctx._lowStockReorderGroups(db.package_types, new Map(), new Map(), 'branch2');
  assert.equal(branchGroups.length, 1);
  assert.equal(branchGroups[0].items.length, 2);
});

test('TP-QA-05: _renderSuppliersBuysTab resolves supplier name from supplier_id', () => {
  const fn = extractFn(supSrc, 'async function _renderSuppliersBuysTab(');
  assert.match(fn, /const supById = new Map/);
  assert.match(fn, /supNameOf\(p\)/);
});

test('TP-QA-06: undoLastMigrationImport stamps updated_at on reverted package_types rows', () => {
  const fn = extractFn(finSrc, 'async function undoLastMigrationImport(');
  assert.match(fn, /pt\.updated_at = nowIso/);
});

test('TP-QA-14: _invoicePhotoProducts matches unique SKU and barcode before label', () => {
  const db = {
    package_types: [
      { id: 4, label: 'صفحه برش ۱۱۵ میلی‌متر', sku: 'QA-1004', barcode: '6261234567893' },
      { id: 5, label: 'روغن برش و تراشکاری', sku: 'QA-1005', barcode: '' },
    ],
  };
  const ctx = vm.createContext({
    _db: db,
    _normalizeCatalogSku: v => String(v || '').trim().toUpperCase().replace(/\s+/g, ''),
    _normalizeCatalogBarcode: v => String(v || '').trim().replace(/\s+/g, ''),
    _serviceLabelKey: s => String(s || '').trim().toLowerCase(),
    _serviceMergeKey: s => String(s || '').trim().toLowerCase(),
    _invoiceSearchKey: s => String(s || '').trim().toLowerCase(),
  });
  vm.runInContext(extractFn(aiSrc, 'function _invoicePhotoProducts('), ctx);
  const lookup = ctx._invoicePhotoProducts(false);
  assert.equal(lookup('QA-1004')?.id, 4);
  assert.equal(lookup('QA-1005')?.id, 5);
  assert.equal(lookup('QA-1004 صفحه برش')?.id, 4);
  assert.equal(lookup('6261234567893')?.id, 4);
});

test('TP-QA-07, QA-08, QA-09, QA-11, QA-12, QA-16 wiring checks', () => {
  assert.match(supSrc, /const uLbl = pt \? _stockUnitLabel\(pt\) : 'عدد'/);
  assert.match(supSrc, /if \(!people\.length\) return openNewPurchase\(null, \{ type_id: Number\(pt\.id\) \}\)/);
  assert.match(finSrc, /کد داخلی «\$\{sku\}» قبلاً برای/);
  assert.match(finSrc, /از قبل وجود دارد/);
  assert.match(finSrc, /وضعیت کل حساب \(امروز\)/);
  assert.match(appSrc, /فروش ثبت شد \(\$\{fa\(units\)\} \$\{firstUnitLbl\}\) ✓/);
});
