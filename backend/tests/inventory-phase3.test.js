const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const suppliers = read('app-suppliers.js');
const css = read('app.css');
const json = value => JSON.stringify(value);

function extract(source, name) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `missing ${name}`);
  let i = source.indexOf(') {', start) + 2;
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error('unclosed ' + name);
}

function context(db = {}) {
  const ctx = vm.createContext({ _db: db, _formatJalali: (...a) => a.join('/'), _todayJalali: () => [1405, 9, 29] });
  const appFns = ['_stockQty', '_stockMoveId', '_stockToday', '_recordStockMove', '_stockParseQty', '_skuKey', '_findProductBySku', '_addScannedLine'];
  const supFns = ['_reorderSuggestQty', '_lowStockReorderGroups', '_bulkStocktakePlan', '_applyBulkStocktake'];
  vm.runInContext(app.match(/^const STOCK_MOVE_REASONS = .+$/m)[0] + '\n' + appFns.map(n => extract(app, n)).join('\n') + '\n' + supFns.map(n => extract(suppliers, n)).join('\n'), ctx);
  return ctx;
}

test('phase3: low-stock items are grouped by default supplier with a suggested reorder qty', () => {
  const ctx = context();
  const types = [
    { id: 1, label: 'شامپو', track_stock: true, stock_qty: 2, min_stock: 5 },
    { id: 2, label: 'صابون', track_stock: true, stock_qty: -1, min_stock: 4 },
    { id: 3, label: 'قهوه', track_stock: true, stock_qty: 0, buy_price: 900 },
    { id: 4, label: 'ماگ', track_stock: true, stock_qty: 20, min_stock: 5 },
    { id: 5, label: 'مشاوره', stock_qty: 0 },
    { id: 6, label: 'چای', track_stock: true, stock_qty: 7.5, min_stock: 8 },
  ];
  assert.equal(json(types.map(ctx._reorderSuggestQty)), json([8, 8, 5, 1, 5, 9]));
  const supplierMap = new Map([
    ['1', { defaultSupplierId: 10, mostFrequent: { name: 'پخش نوین' } }],
    ['2', { defaultSupplierId: 10, mostFrequent: { name: 'پخش نوین' } }],
    ['6', { defaultSupplierId: 11, mostFrequent: { name: 'چای سبز' } }],
  ]);
  const prices = new Map([['1', { price: 1200 }]]);
  const groups = ctx._lowStockReorderGroups(types, supplierMap, prices);
  assert.equal(json(groups.map(g => [g.supplierId, g.supplierName, g.items.map(i => i.type_id)])),
    json([[10, 'پخش نوین', [2, 1]], [11, 'چای سبز', [6]], [null, 'بدون تأمین‌کننده مشخص', [3]]]));
  const shampoo = groups[0].items.find(i => i.type_id === 1);
  assert.equal(json([shampoo.qty, shampoo.unit_price, shampoo.stock, shampoo.min]), json([8, 1200, 2, 5]));
  assert.equal(groups[2].items[0].unit_price, 900); // قیمت خرید واردشده از اکسل
  assert.equal(ctx._lowStockReorderGroups([types[3], types[4]], new Map(), new Map()).length, 0);
});

test('phase3: barcode lookup matches sku exactly, ignoring case, spaces and Persian digits', () => {
  const ctx = context();
  const types = [
    { id: 1, label: 'شامپو', sku: 'AB-12 34' },
    { id: 2, label: 'صابون', sku: '6260001234567' },
    { id: 3, label: 'قدیمی', sku: 'X1', archived: true },
    { id: 4, label: 'بدون کد' },
  ];
  assert.equal(ctx._findProductBySku('ab-1234', types).id, 1);
  assert.equal(ctx._findProductBySku(' AB-12 34 ', types).id, 1);
  assert.equal(ctx._findProductBySku('۶۲۶۰۰۰۱۲۳۴۵۶۷', types).id, 2);
  assert.equal(ctx._findProductBySku('626000123456', types), null);   // پیشوند کافی نیست
  assert.equal(ctx._findProductBySku('x1', types), null);             // بایگانی‌شده
  assert.equal(ctx._findProductBySku('', types), null);
});

test('phase3: scanning the same product increments qty by one, a new product adds a line', () => {
  const ctx = context();
  const shampoo = { id: 1, label: 'شامپو' };
  const soap = { id: 2, label: 'صابون' };
  const lines = [{ type_id: 1, qty: 2, unit_price: 500 }];
  let r = ctx._addScannedLine(lines, shampoo, 999);
  assert.equal(json([r.increased, r.line.qty, r.line.unit_price, lines.length]), json([true, 3, 500, 1]));
  r = ctx._addScannedLine(lines, soap, 700);
  assert.equal(json([r.increased, lines.length, lines[1]]), json([false, 2, { type_id: 2, name: 'صابون', qty: 1, unit_price: 700 }]));
  r = ctx._addScannedLine(lines, { id: 3, label: 'قهوه' }, 0);
  r = ctx._addScannedLine(lines, { id: 3, label: 'قهوه' }, 0);
  assert.equal(lines[2].qty, 2);
});

test('phase3: bulk stocktake skips empty / unchanged rows and records exact deltas', () => {
  const db = {
    package_types: [
      { id: 1, label: 'شامپو', track_stock: true, stock_qty: 10 },
      { id: 2, label: 'برنج', track_stock: true, stock_qty: 3.5 },
      { id: 3, label: 'صابون', track_stock: true, stock_qty: 4 },
      { id: 4, label: 'قهوه', track_stock: true, stock_qty: 0 },
      { id: 5, label: 'مشاوره', stock_qty: 0 },
    ],
    stock_moves: [],
  };
  const ctx = context(db);
  const counts = new Map([['1', '12'], ['2', '۱٫۲۵'], ['3', '4'], ['4', ''], ['5', '9']]);
  counts.set('6', '3');
  const plan = ctx._bulkStocktakePlan(db.package_types, counts);
  assert.equal(json(plan), json([
    { type_id: 1, before: 10, counted: 12, diff: 2 },
    { type_id: 2, before: 3.5, counted: 1.25, diff: -2.25 },
  ]));
  assert.equal(ctx._bulkStocktakePlan(db.package_types, { 1: '-3', 2: 'abc' }).length, 0);
  const moves = ctx._applyBulkStocktake(plan, 'st1', 'انبارگردانی پایان ماه');
  assert.equal(moves.length, 2);
  assert.equal(json(moves.map(m => [m.type_id, m.delta, m.qty_after, m.reason, m.ref_type, m.ref_id, m.note])), json([
    [1, 2, 12, 'adjust', 'stocktake', 'st1', 'انبارگردانی پایان ماه'],
    [2, -2.25, 1.25, 'adjust', 'stocktake', 'st1', 'انبارگردانی پایان ماه'],
  ]));
  assert.equal(json(db.package_types.map(pt => pt.stock_qty)), json([12, 1.25, 4, 0, 0]));
  assert.equal(ctx._applyBulkStocktake(plan, 'st1').length, 0); // تکرار همان شمارش ثبت تکراری نمی‌سازد
});

test('phase3: wiring — buttons, scanner camera release, hardware scanner, preset items, mobile CSS', () => {
  assert.match(suppliers, /onclick="openLowStockReorderModal\(\)">🛒 سفارش خرید کم‌موجودی‌ها/);
  assert.match(suppliers, /onclick="openBulkStocktakeModal\(\)">📋 انبارگردانی سریع/);
  assert.match(suppliers, /onclick="_suppliersScanBarcode\(\)"/);
  assert.match(suppliers, /onclick="scanSupplierPurchaseBarcode\(\)"/);
  assert.match(suppliers, /Array\.isArray\(preset\?\.items\) && preset\.items\.length/);
  assert.match(suppliers, /openSupplierPurchaseModal\(group\.supplierId, null, \{ items \}\)/);
  assert.match(suppliers, /ref_type: 'stocktake', ref_id: batchId/);
  assert.match(app, /onclick="scanInvoiceBarcode\(\)"/);
  assert.match(app, /getUserMedia\(\{ video: \{ facingMode: 'environment' \}/);
  assert.match(app, /'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'qr_code'/);
  assert.match(app, /typeof window\.BarcodeDetector === 'function'/);
  const stop = extract(app, '_stopBarcodeCamera');
  assert.match(stop, /getTracks\(\)\.forEach\(track => \{ try \{ track\.stop\(\);/);
  assert.match(stop, /srcObject = null/);
  assert.match(extract(app, 'closeBarcodeScanner'), /_stopBarcodeCamera\(\);/);
  assert.match(extract(app, '_barcodeDetected'), /closeBarcodeScanner\(\);/);
  assert.match(extract(app, 'closeModal'), /closeBarcodeScanner\(\)/);
  assert.match(app, /visibilitychange[\s\S]{0,80}closeBarcodeScanner/);
  assert.match(extract(app, '_bindInvoiceLookups'), /_findProductByBarcode\(input\.value\)/);
  assert.match(app, /s\.src = '\/zxing-barcode\.min\.js'/);
  assert.doesNotMatch(app, /unpkg\.com|jsdelivr\.net|cdnjs\.cloudflare/i);
  const block = css.slice(css.indexOf('/* ── انبار فاز ۳'));
  assert.ok(block.length > 200);
  assert.doesNotMatch(block, /(?:padding|margin)-(?:left|right)\b|\b(?:left|right)\s*:/);
  assert.match(block, /@media \(max-width: 768px\)/);
});
