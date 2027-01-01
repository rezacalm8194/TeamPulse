'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  normalizeSerial,
  parseSerialList,
  addJalaliMonths,
  computeSerialInventory,
  validateSerialSaleSelection,
  searchSerialHistory,
} = require('../../app-allocations');

const ROOT = path.join(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('normalizeSerial and parseSerialList convert Persian digits, deduplicate, and trim cleanly', () => {
  assert.equal(normalizeSerial('  ۳۵۴۸۲۹۱۰۴۸۲۹۱۰۱  '), '354829104829101');
  assert.deepEqual(
    parseSerialList('۳۵۴۸۲۹۱۰۱، 354829102\n354829101; 354829103'),
    ['354829101', '354829102', '354829103']
  );
  assert.deepEqual(parseSerialList(['IMEI-A', 'imei-a', '  ', 'IMEI-B']), ['IMEI-A', 'IMEI-B']);
});

test('addJalaliMonths computes exact warranty expiration dates across year boundaries and month lengths', () => {
  assert.equal(addJalaliMonths('1405/10/10', 18), '1407/04/10');
  assert.equal(addJalaliMonths('1405/01/31', 6), '1405/07/30'); // Mehr has 30 days
  assert.equal(addJalaliMonths('1405/01/31', 11), '1405/12/29'); // Esfand clamped to 29
  assert.equal(addJalaliMonths('1405/10/10', 0), '');
  assert.equal(addJalaliMonths('invalid', 12), '');
});

test('computeSerialInventory tracks purchase -> sale -> return -> re-sale and isolates warehouses', () => {
  const moves = [
    { type_id: 10, delta: 2, warehouse_id: 'main', serials: ['IMEI-1', 'IMEI-2'], reason: 'purchase', date_jalali: '1405/09/01', created_at: '2026-11-22T08:00:00Z' },
    { type_id: 10, delta: 1, warehouse_id: 'wh2', serials: ['IMEI-3'], reason: 'purchase', date_jalali: '1405/09/02', created_at: '2026-11-23T08:00:00Z' },
    { type_id: 10, delta: -1, warehouse_id: 'main', serials: ['IMEI-1'], reason: 'sale', date_jalali: '1405/09/05', created_at: '2026-11-26T08:00:00Z' },
  ];
  const mainInv = computeSerialInventory(moves, 10, { warehouseId: 'main' });
  assert.deepEqual(mainInv.available.map(x => x.serial), ['IMEI-2']);
  assert.deepEqual(mainInv.sold.map(x => x.serial), ['IMEI-1']);

  const wh2Inv = computeSerialInventory(moves, 10, { warehouseId: 'wh2' });
  assert.deepEqual(wh2Inv.available.map(x => x.serial), ['IMEI-3']);

  // Return IMEI-1 back to stock -> becomes available again
  moves.push({ type_id: 10, delta: 1, warehouse_id: 'main', serials: ['IMEI-1'], reason: 'void_return', date_jalali: '1405/09/06', created_at: '2026-11-27T08:00:00Z' });
  const afterReturn = computeSerialInventory(moves, 10, { warehouseId: 'main' });
  assert.deepEqual(afterReturn.available.map(x => x.serial).sort(), ['IMEI-1', 'IMEI-2']);
  assert.equal(afterReturn.sold.length, 0);
});

test('validateSerialSaleSelection blocks already-sold, wrong-warehouse, duplicate, missing, and count-mismatched serials', () => {
  const pt = { id: 10, label: 'گوشی A55', track_serial: true };
  const moves = [
    { type_id: 10, delta: 2, warehouse_id: 'main', serials: ['IMEI-1', 'IMEI-2'], reason: 'purchase', created_at: '2026-11-22T08:00:00Z' },
    { type_id: 10, delta: -1, warehouse_id: 'main', serials: ['IMEI-1'], reason: 'sale', created_at: '2026-11-25T08:00:00Z' },
    { type_id: 10, delta: 1, warehouse_id: 'wh2', serials: ['IMEI-3'], reason: 'purchase', created_at: '2026-11-22T09:00:00Z' },
  ];

  // Untracked product returns null
  assert.equal(validateSerialSaleSelection({ id: 11, label: 'کاور' }, moves, 1, []), null);

  // Valid sale of available serial in main warehouse
  const ok = validateSerialSaleSelection(pt, moves, 1, ['IMEI-2'], { warehouseId: 'main' });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.serials, ['IMEI-2']);

  // Already sold serial is blocked
  const sold = validateSerialSaleSelection(pt, moves, 1, ['IMEI-1'], { warehouseId: 'main' });
  assert.equal(sold.ok, false);
  assert.match(sold.error, /قبلاً فروخته شده/);

  // Serial in another warehouse is blocked
  const wrongWh = validateSerialSaleSelection(pt, moves, 1, ['IMEI-3'], { warehouseId: 'main' });
  assert.equal(wrongWh.ok, false);
  assert.match(wrongWh.error, /موجودی قابل فروش این انبار نیست/);

  // Missing serial when tracked stock is available is blocked
  const missing = validateSerialSaleSelection(pt, moves, 1, [], { warehouseId: 'main' });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /انتخاب یا وارد کنید/);

  // Duplicate serial in same sale is blocked
  const dup = validateSerialSaleSelection(pt, moves, 2, ['IMEI-2', 'imei-2'], { warehouseId: 'main' });
  assert.equal(dup.ok, false);
  assert.match(dup.error, /تکراری/);

  // Quantity mismatch is blocked
  const mismatch = validateSerialSaleSelection(pt, moves, 2, ['IMEI-2'], { warehouseId: 'main' });
  assert.equal(mismatch.ok, false);
  assert.match(mismatch.error, /برابر باشد/);
});

test('searchSerialHistory traces serial from supplier purchase to customer invoice and warranty end date', () => {
  const data = {
    package_types: [{ id: 10, label: 'لپ‌تاپ لنوو', track_serial: true, warranty_months: 18 }],
    students: [
      { id: 1, name: 'رضا', lname: 'کریمی' },
      { id: 2, name: 'پخش', lname: 'دیجیتال' },
    ],
    purchases: [
      { id: 50, supplier_id: 2, date_jalali: '1405/08/10', items: [{ type_id: 10, name: 'لپ‌تاپ لنوو', qty: 1, serials: ['SN-998877'] }] },
    ],
    stock_moves: [
      { type_id: 10, delta: 1, warehouse_id: 'main', serials: ['SN-998877'], reason: 'purchase', date_jalali: '1405/08/10', created_at: '2026-11-01T08:00:00Z' },
      { type_id: 10, delta: -1, warehouse_id: 'main', serials: ['SN-998877'], reason: 'sale', date_jalali: '1405/09/15', created_at: '2026-12-06T08:00:00Z' },
    ],
    invoices: [
      {
        id: 'inv-1', status: 'final', number: 42, student_id: 1, date_jalali: '1405/09/15',
        lines: [{ type_id: 10, name: 'لپ‌تاپ لنوو', quantity: 1, serials: ['SN-998877'], warranty_months: 18, warranty_until: '1407/03/15' }],
      },
    ],
    packages: [],
  };

  const hits = searchSerialHistory('9988', data);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].serial, 'SN-998877');
  assert.equal(hits[0].status, 'sold');
  assert.equal(hits[0].product_label, 'لپ‌تاپ لنوو');
  assert.equal(hits[0].customer_name, 'رضا کریمی');
  assert.equal(hits[0].supplier_name, 'پخش دیجیتال');
  assert.equal(hits[0].invoice_number, 42);
  assert.equal(hits[0].warranty_months, 18);
  assert.equal(hits[0].warranty_until, '1407/03/15');
});

test('UI, backend invoice/stockLedger, guide, AI assistant, and logical CSS are wired for serial & warranty', () => {
  const appJs = read('app.js');
  const finJs = read('app-finance.js');
  const supJs = read('app-suppliers.js');
  const invJs = read('backend/utils/invoices.js');
  const ledgerJs = read('backend/utils/stockLedger.js');
  const guideJs = read('app-guide.js');
  const aiGuideJs = read('backend/utils/aiGuideQuery.js');
  const css = read('app.css');

  assert.match(finJs, /catalogSerialTrackingHtml/);
  assert.match(supJs, /sp-item-serials/);
  assert.match(supJs, /openSerialLookupModal/);
  assert.match(appJs, /_serialSaleBlockError/);
  assert.match(appJs, /_serialLineMetaText/);
  assert.match(appJs, /\.\.\.\(row\.serials\?\.length \? \{ serials: row\.serials \} : \{\}\)/);
  assert.match(appJs, /dataset\.serialError = '1'/);
  assert.match(invJs, /warranty_until/);
  assert.match(ledgerJs, /parseSerialList/);
  assert.match(guideJs, /id: 'serial-warranty'/);
  assert.match(aiGuideJs, /پیگیری شماره سریال \(IMEI\) و گارانتی/);
  assert.match(css, /\.serial-lookup-card/);
});
