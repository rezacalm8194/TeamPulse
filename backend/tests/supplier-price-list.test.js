
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseCatalogImageReply } = require('../utils/aiCatalogTools');

const runtime = vm.createContext({ structuredClone, escapeHtml: String, fa: String });
function source(file) {
  return fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
}
for (const [file, names] of [
  ['app.js', ['_normalizeCatalogSku', '_skuKey', '_serviceLabelKey', '_serviceMergeKey', '_recordPkgPriceHistory']],
  ['app-finance.js', ['_svcImportUnit', '_svcImportHeadText', '_svcImportHeaderMap', '_svcImportHeaderIndex', '_importSheets', '_importReadFiles']]
]) {
  const script = source(file);
  for (const name of names) {
    const fn = script.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?\\n\\}', 'm'));
    vm.runInContext(fn[0], runtime);
  }
}
vm.runInContext(source('app-suppliers.js').split('// لیست قیمت تأمین‌کننده').at(-1), runtime);
const { _pricePrepare, _pricePlan, _priceApply, _priceRestore, _pricePages, _priceAmount } = runtime;
const options = { supplier: 7, currency: 'rial', account: 'toman', kind: 'buy', auto: '', round: 1000 };
const product = { id: 1, label: 'کیک ۲', sku: 'A-01', price: 15000, buy_price: 10000, supplier_id: 7, image: 'old' };
const item = { name: 'کیک ۲', sku: 'A-01', price: 120000 };
const prepare = (row, types = [product]) => _pricePrepare([row], types, options)[0];

test('SKU precedes normalized exact name, supplier and ambiguous matches are guarded', () => {
  assert.equal(prepare({ ...item, name: 'نام دیگر', sku: 'a-۰۱' }).target, '1');
  assert.equal(prepare({ ...item, name: 'كيك 2', sku: '' }).target, '1');
  assert.equal(prepare(item, [{ ...product, supplier_id: 9 }]).checked, false);
  assert.equal(prepare(item, [product, { ...product, id: 2 }]).checked, false);
  assert.equal(prepare({ ...item, sku: 'B-10' }).checked, false);
  assert.equal(prepare({ ...item, name: 'کیک ۳', sku: '' }).suggestion.id, 1);
  assert.equal(prepare({ name: 'تازه', price: 10000 }).checked, false);
});

test('currency conversion requires exact integer and valid grouping', () => {
  assert.equal(_priceAmount('۱٬۲۰۰٬۰۰۰', 'rial', 'toman'), 120000);
  assert.equal(_priceAmount('۱۲۳', 'toman', 'rial'), 1230);
  assert.equal(_priceAmount('۱۲۳', 'rial', 'toman'), 0);
  assert.equal(_priceAmount('1,20', 'rial', 'toman'), 0);
  assert.equal(_priceAmount('-1000', 'rial', 'toman'), 0);
});

test('large price changes, OCR uncertainty and currency mismatch require review', () => {
  for (const price of [151000, 49000, 1000000, 10000]) {
    const row = prepare({ ...item, price });
    assert.equal(row.checked, false);
    assert.ok(row.plan.warnings.length);
    if (price === 1000000 || price === 10000) assert.equal(row.plan.warnings.length, 2);
  }
  assert.equal(prepare({ ...item, price: 150000 }).checked, true);
  assert.equal(prepare({ ...item, currency: 'toman' }).checked, false);
  const reply = parseCatalogImageReply(JSON.stringify({ items: [{ ...item, unsure: true }] }));
  assert.equal(prepare(reply.items[0]).checked, false);
});

test('purchase, sale and rounded margin policies', () => {
  assert.equal(prepare(item).plan.sale, 15000);
  assert.equal(_pricePlan(item, product, { ...options, kind: 'sale' }).buy, 10000);
  assert.equal(_pricePlan(item, product, { ...options, auto: 'keep' }).sale, 18000);
  assert.equal(_pricePlan(item, product, { ...options, auto: 'profit', profit: 20, round: 5000 }).sale, 15000);
  assert.equal(_pricePlan(item, product, { ...options, auto: 'keep', round: 10000 }).sale, 20000);
  assert.ok(_pricePlan(item, null, { ...options, auto: 'keep' }).error);
});

test('atomic apply and undo preserve photos, history, supplier and unrelated rows', () => {
  const old = { ...product, supplier_id: undefined, price_history: [{ from: 100, to: 15000 }] };
  const rows = _pricePrepare([item, { name: 'تازه', sku: '001', price: 100000, unit: 'کیلو' }], [old], options);
  assert.equal(rows[0].checked, false);
  rows[0].checked = true;
  rows[0].image = 'new';
  rows[1].checked = true;
  const undo = _priceApply([old], rows, { ...options, auto: 'profit', profit: 50 }, () => 2, 'now');
  assert.equal(undo.result[0].image, 'new');
  assert.equal(undo.result[0].price, 18000);
  assert.equal(undo.result[1].supplier_id, 7);
  assert.equal(undo.result[1].sku, '001');
  assert.equal(undo.result[1].unit, 'kg');
  const unrelated = { id: 3 };
  const restored = _priceRestore([...undo.result, unrelated], undo, 'later');
  assert.deepEqual([...restored.removed], [2]);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.result)), JSON.parse(JSON.stringify([{ ...old, updated_at: 'later' }, unrelated])));
  assert.throws(() => _priceApply([old], [rows[0], rows[0]], options, () => 2, 'now'));
  assert.equal(old.image, 'old');
  undo.result[0].price++;
  assert.throws(() => _priceRestore(undo.result, undo, 'later'));
});

test('selected PDF pages only, no duplicate page requests', () => {
  assert.deepEqual([..._pricePages('۲-۴، ۷,۳', 7)], [2, 3, 4, 7]);
  for (const value of ['', '0', '5-2', '8', '1-999']) assert.throws(() => _pricePages(value, 7));
});


test('real XLSX and CSV files stay local and preserve leading zeros', async () => {
  const xlsx = require('../../xlsx.full.min.js');
  runtime.loadXlsxLibrary = async () => xlsx;
  const book = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
    ['نام کالا', 'کد فنی', 'قیمت خرید'], ['کیک ۲', '0012', 120000]
  ]), 'قیمت');
  for (const bookType of ['xlsx', 'csv']) {
    const data = xlsx.write(book, { type: 'array', bookType });
    const file = { name: 'supplier.' + bookType, size: data.byteLength, arrayBuffer: async () => data };
    const { sheets } = await runtime._importReadFiles([file], runtime._svcImportHeaderMap);
    const fields = { sheet: '0' };
    const source = { querySelector: () => ({ set innerHTML(html) { assert.match(html, /قیمت خرید/); } }) };
    const session = { sheets, field: key => ({ value: fields[key] }) };
    runtime._priceColumns(session, source);
    Object.assign(fields, { name: '0', sku: '1', price: '2', unit: '' });
    const [row] = runtime._priceSheetRows(session);
    assert.equal(row.name, 'کیک ۲');
    assert.equal(row.sku, '0012');
    assert.equal(_priceAmount(row.price, 'rial', 'toman'), 12000);
  }
});

test('owner-only commit and undo use existing save and deletion paths', async () => {
  const db = { package_types: [product] };
  let saves = 0;
  let removed = [];
  Object.assign(runtime, {
    _db: db, window: { _activeDBKey: 'test' }, _teamAccessSession: () => null,
    _suppliersModuleOn: () => true, _canViewFinanceMargin: () => true,
    _isSupplierAvailableForEntry: () => true, _mainCurrency: () => 'تومان',
    _nextId: () => 2, _sbUser: null, closeModal() {}, _stockAfterChange() { saves++; },
    _recordDeletedItems(key, ids) { assert.equal(key, 'package_types'); removed = ids; },
    tpConfirm: async () => false
  });
  const rows = _pricePrepare([item, { name: 'تازه', price: 20000 }], db.package_types, options);
  rows[1].checked = true;
  const session = runtime._priceSession = { db, box: { isConnected: true }, workspace: 'test',
    currency: 'تومان', rows, options, snapshot: JSON.stringify(db.package_types) };
  await runtime._priceCommit(session);
  assert.equal(saves, 0);
  runtime.tpConfirm = async () => true;
  runtime._teamAccessSession = () => ({});
  await runtime._priceCommit(session);
  assert.equal(saves, 0);
  runtime._teamAccessSession = () => null;
  await runtime._priceCommit(session);
  assert.equal(saves, 1);
  assert.equal(db.package_types.length, 2);
  assert.equal(db.package_types[0].buy_price, 12000);
  runtime.window._activeDBKey = 'other';
  await runtime.undoSupplierPrices();
  assert.equal(saves, 1);
  runtime.window._activeDBKey = 'test';
  await runtime.undoSupplierPrices();
  assert.equal(saves, 2);
  assert.deepEqual([...removed], [2]);
  assert.equal(db.package_types.length, 1);
  assert.equal(db.package_types[0].buy_price, 10000);
  assert.equal(runtime._priceUndoAvailable(), false);
});

test('supplier default margin rule, price-list age staleness, and supplier date commit/undo', async () => {
  assert.deepEqual({ ...runtime._supplierMarginRule({ default_margin_pct: 25, default_margin_round: 5000 }) }, { pct: 25, round: 5000 });
  assert.deepEqual({ ...runtime._supplierMarginRule({ default_margin_pct: -5, default_margin_round: 999 }) }, { pct: 0, round: 1000 });
  const oldIso = new Date(Date.now() - 40 * 86400000).toISOString();
  const stale = runtime._supplierPriceListAgeInfo({ price_list_updated_at: oldIso, price_list_updated_jalali: '1405/08/25' });
  assert.equal(stale.stale, true);
  assert.ok(stale.days >= 39);
  const fresh = runtime._supplierPriceListAgeInfo({ price_list_updated_at: new Date().toISOString(), price_list_updated_jalali: '1405/10/09' });
  assert.equal(fresh.stale, false);

  const sup = { id: 7, name: 'شرکت الف', is_supplier: true, price_list_updated_at: null, price_list_updated_jalali: '', default_margin_pct: null, default_margin_round: 1000 };
  const db = { students: [sup], package_types: [{ id: 1, label: 'کالا', sku: 'A1', buy_price: 10000, price: 12000, supplier_id: 7 }] };
  const updates = [];
  Object.assign(runtime, {
    _db: db,
    _todayJalali: () => [1405, 10, 9],
    _formatJalali: (y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`,
    window: { _activeDBKey: 'test', api: { students: { update: async patch => { updates.push(patch); Object.assign(sup, patch); } } } },
    _teamAccessSession: () => null, _suppliersModuleOn: () => true, _canViewFinanceMargin: () => true,
    _isSupplierAvailableForEntry: () => true, _mainCurrency: () => 'تومان',
    _nextId: () => 2, _sbUser: null, closeModal() {}, _stockAfterChange() {},
    _recordDeletedItems() {}, tpConfirm: async () => true,
  });
  const options = { supplier: 7, currency: 'toman', account: 'toman', kind: 'buy', auto: 'profit', profit: 30, round: 5000 };
  const rows = _pricePrepare([{ sku: 'A1', name: 'کالا', price: 11000 }], db.package_types, options);
  const session = runtime._priceSession = {
    db, box: { isConnected: true }, workspace: 'test', currency: 'تومان', rows, options,
    snapshot: JSON.stringify(db.package_types),
    field: name => (name === 'saveMargin' ? { checked: true } : null),
  };
  await runtime._priceCommit(session);
  assert.equal(sup.price_list_updated_jalali, '1405/10/09');
  assert.equal(sup.default_margin_pct, 30);
  assert.equal(sup.default_margin_round, 5000);
  await runtime.undoSupplierPrices();
  assert.equal(sup.price_list_updated_jalali, '');
  assert.equal(sup.default_margin_pct, null);
  assert.equal(updates.length, 2);
});

test('post-purchase sale price suggestions apply brand margin or preserve previous margin and flag loss risk', () => {
  const types = [
    { id: 1, label: 'مته ۸', buy_price: 10000, price: 12000 },
    { id: 2, label: 'دریل', buy_price: 100000, price: 110000 },
    { id: 3, label: 'پیچ', buy_price: 5000, price: 8000 },
  ];
  const withBrand = runtime._purchaseSalePriceSuggestions(
    [{ type_id: 1, unit_price: 12000 }, { type_id: 3, unit_price: 5000 }],
    { default_margin_pct: 25, default_margin_round: 1000 },
    types
  );
  assert.equal(withBrand.length, 1);
  assert.equal(withBrand[0].type_id, 1);
  assert.equal(withBrand[0].suggested, 15000);
  assert.equal(withBrand[0].lossRisk, true);

  const keepMargin = runtime._purchaseSalePriceSuggestions(
    [{ type_id: 2, unit_price: 120000 }],
    {},
    types
  );
  assert.equal(keepMargin.length, 1);
  assert.equal(keepMargin[0].suggested, 132000);
  assert.equal(keepMargin[0].lossRisk, true);
});

test('_priceChangedSaleIds picks only products whose sale price changed or were newly priced', () => {
  const before = new Map([
    ['1', { id: 1, item_kind: 'product', price: 100000 }],
    ['2', { id: 2, item_kind: 'product', price: 200000 }],
    ['3', { id: 3, item_kind: 'service', price: 50000 }],
  ]);
  const after = new Map([
    ['1', { id: 1, item_kind: 'product', price: 120000 }], // changed
    ['2', { id: 2, item_kind: 'product', price: 200000 }], // unchanged
    ['3', { id: 3, item_kind: 'service', price: 70000 }],  // service skipped
    ['4', { id: 4, item_kind: 'product', price: 90000 }],  // newly priced product
    ['5', { id: 5, item_kind: 'product', price: 0 }],      // unpriced skipped
  ]);
  const ids = runtime._priceChangedSaleIds({ before, after });
  assert.deepEqual(Array.from(ids), [1, 4]);
});
