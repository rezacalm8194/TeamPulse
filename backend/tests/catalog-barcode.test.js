// بارکد کارخانه‌ای جدا از کد داخلی: ذخیره، جستجو، ورود از فایل، ادغام و سازگاری با کالاهای قدیمی.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const suppliers = read('app-suppliers.js');
const plain = value => JSON.parse(JSON.stringify(value));
const EAN = '6260123456789', EAN2 = '6260999999999';

function extract(source, name) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `missing ${name}`);
  const line = source.slice(start, source.indexOf('\n', start));
  return /\}\s*$/.test(line) ? line : source.slice(start, source.indexOf('\n}', start) + 2);
}

// خود window.api.packageTypes واقعی، نه نسخه بازنویسی‌شده.
function load(types = [], extra = {}) {
  const saves = [];
  const ctx = vm.createContext({ _db: { package_types: types, packages: [] }, PKG_TYPES: types, _P: v => v, _save: (...a) => saves.push(a), _forceNextServerSync() {}, saves, fa: String, fmt: String, console,
    _importCellText: v => String(v ?? ''), _nextId: () => Math.max(0, ...ctx._db.package_types.map(t => t.id)) + 1, _recordPkgPriceHistory() {}, ...extra });
  const api = app.slice(app.indexOf('  packageTypes: {\n'), app.indexOf('\n  families: {', app.indexOf('  packageTypes: {\n')));
  vm.runInContext([
    ...['escapeHtml', '_serviceLabelKey', '_serviceMergeKey', '_normalizeCatalogSku', '_normalizeCatalogBarcode', '_applyPkgTypeBarcode', '_scannedCodeField', '_catalogCodeIndex', '_pkgTypeSku', '_pkgTypeSkuPatch', '_skuKey', '_findProductBySku', '_findProductByBarcode',
      '_pkgTypePrice', '_pkgTypeUnitKind', '_pkgTypeUnitPatch', '_pkgTypeItemKind', '_pkgTypeItemKindPatch', '_pkgTypeCategory', '_pkgTypeCategoryPatch', '_pkgTypeImage', '_pkgTypeImagePatch', '_stockQty', '_pkgTypeStockPatch', '_applyPkgTypeStockPatch', '_stockParseQty', '_packQty', '_applyPkgTypePack', '_mergeDuplicatePackageTypes',
      '_saleMatchesSearchQuery', '_invoiceSearchKey', '_invoiceLookupRows', '_invoiceLookupMatches'].map(n => extract(app, n)),
    ...['_svcImportNumber', '_svcImportUnit', '_svcImportHeadText', '_svcImportHeaderMap', '_svcImportHeaderIndex', '_svcImportCode', '_svcImportFromRows', '_svcImportMergeDups', '_importSourceOf', '_importNamesAlike', '_svcImportSecondSource', '_svcImportSkuConflicts', '_svcImportBarcodeConflictsHtml', '_svcImportRowHasSelectedChange',
      '_findDuplicateBarcodeItem', '_catalogUndoFields', '_catalogUndoPatch'].map(n => extract(finance, n)),
    `var api = {${api}};`,
  ].join('\n'), ctx);
  return ctx;
}
const row = (ctx, id) => plain(ctx._db.package_types.find(t => t.id === id));

test('normalizing: Persian and Arabic digits, spaces and invisible marks, at most 48 characters', () => {
  const c = load();
  assert.equal(c._normalizeCatalogBarcode(' \u200f۶۲۶۰ ۱۲۳٤٥٦\u200c۷۸۹\ufeff '), EAN);
  assert.equal(c._normalizeCatalogBarcode(6260123456789), EAN);
  assert.equal(c._normalizeCatalogBarcode('9'.repeat(60)).length, 48);
  assert.equal(c._normalizeCatalogBarcode(null), '');
});

test('add and update keep code and barcode apart; clearing removes the field; old items never get one', () => {
  const c = load([{ id: 1, label: 'قدیمی', sku: EAN, price: 5 }]);
  c.api.packageTypes.add({ label: 'قهوه', sku: '1001', barcode: '۶۲۶۰ ۹۹۹۹۹۹۹۹۹', item_kind: 'product' });
  assert.deepEqual([row(c, 2).sku, row(c, 2).barcode], ['1001', EAN2]);
  c.api.packageTypes.add({ label: 'چای', sku: '1002' });
  assert.equal('barcode' in row(c, 3), false);
  c.api.packageTypes.update({ id: 2, price: 900 });
  assert.equal(row(c, 2).barcode, EAN2, 'an unrelated edit keeps the barcode');
  c.api.packageTypes.update({ id: 1, label: 'قدیمی', price: 7 });
  assert.deepEqual([row(c, 1).sku, 'barcode' in row(c, 1)], [EAN, false]);
  c.api.packageTypes.update({ id: 2, barcode: '' });
  assert.equal('barcode' in row(c, 2), false);
  c.api.packageTypes.add({ label: 'قهوه', barcode: EAN2 });
  assert.deepEqual([c._db.package_types.length, row(c, 2).barcode, row(c, 2).sku], [3, EAN2, '1001'], 'adding an existing name updates it');
});

test('scanning: exact barcode first, then the code; items from before work as they did', () => {
  const list = [{ id: 1, label: 'قدیمی', sku: EAN }, { id: 2, label: 'تازه', sku: '1001', barcode: EAN2 }, { id: 3, label: 'هم‌عدد', sku: '7', barcode: EAN }, { id: 4, label: 'بایگانی', barcode: '111222333', archived: true }];
  const c = load(list);
  const find = code => c._findProductByBarcode(code, list)?.id ?? null;
  assert.equal(find('۶۲۶۰۹۹۹۹۹۹۹۹۹'), 2);
  assert.equal(find('1001'), 2);
  assert.equal(find(EAN), 3, 'barcode wins over a code with the same number');
  assert.equal(c._findProductByBarcode(EAN, list.slice(0, 2)).id, 1);
  assert.equal(find('626099999999'), null, 'part of a barcode is not enough');
  assert.equal(find('111222333'), null);
  assert.equal(find(''), null);
  assert.deepEqual(plain(c._scannedCodeField(EAN)), { barcode: EAN });
  assert.deepEqual(plain(c._scannedCodeField('K-12')), { sku: 'K-12' });
});

test('every scanner and search box looks at both fields', () => {
  for (const [source, name] of [[app, 'addInvoiceLineByBarcode'], [app, '_npPickByBarcode'], [app, '_bindInvoiceLookups'], [suppliers, '_suppliersHandleScannedCode'], [suppliers, 'addSupplierPurchaseItemByBarcode'], [suppliers, '_stocktakeFocusByCode']]) {
    assert.match(extract(source, name), /_findProductByBarcode\(/, name);
    assert.doesNotMatch(extract(source, name), /_findProductBySku\(/, name);
  }
  assert.match(extract(suppliers, '_renderSuppliersCatalogTab'), /row\.pt\.barcode/);
  assert.match(extract(suppliers, '_renderSuppliersStockTab'), /pt\.barcode \|\| ''/);
  assert.match(extract(app, 'filterNewPurchaseServices'), /dataset\.barcode/);
  const c = load([{ id: 1, label: 'قهوه', sku: '1001', barcode: EAN }], { _saleSearch: 1 });
  assert.deepEqual(plain(c._invoiceLookupMatches('product', '۶۲۶۰۱۲')).map(r => r.id), ['1']);
  assert.deepEqual(plain(c._invoiceLookupMatches('product', '1001')).map(r => r.id), ['1']);
  assert.equal(c._invoiceLookupMatches('product', '62').length, 0);
  assert.equal(c._saleMatchesSearchQuery({ type_id: 1 }, EAN), true);
});

const FILE = [['کد کالا', 'نام کالا', 'بارکد', 'قیمت فروش'], ['1001', 'قهوه', EAN, 450], ['1002', 'فنجان', '', 120], ['', 'قاشق', EAN2, 30]];
const imported = (c, file) => plain(c._svcImportMergeDups(c._svcImportFromRows(file)));
const save = (c, rows, opts = {}) => c.api.packageTypes.addMany({ updateExisting: true, updateFields: { price: true, sku: true, barcode: true }, ...opts,
  items: rows.filter(r => ['new', 'exists'].includes(r.status)).map(r => ({ label: r.label, price: r.price, ...(r.sku ? { sku: r.sku } : {}), ...(r.barcode ? { barcode: r.barcode } : {}), ...(r.apart && r.status === 'new' ? { apart: true } : {}) })) });

test('a file with both columns fills both fields, and importing it again changes nothing', () => {
  const c = load();
  save(c, imported(c, FILE));
  assert.deepEqual(plain(c._db.package_types).map(t => [t.label, t.sku || '', t.barcode || '']), [['قهوه', '1001', EAN], ['فنجان', '1002', ''], ['قاشق', '', EAN2]]);
  const again = imported(c, FILE);
  assert.deepEqual(again.map(r => [r.status, r.matchedBy]), [['exists', 'barcode'], ['exists', 'sku'], ['exists', 'barcode']]);
  assert.ok(again.every(r => !c._svcImportRowHasSelectedChange(r, { price: true, sku: true, barcode: true })));
  const res = save(c, again);
  assert.deepEqual([res.added, res.updated, c._db.package_types.length], [0, 0, 3]);
});

test('a file with one of the two columns fills that field', () => {
  const c = load();
  assert.deepEqual(imported(c, [['نام کالا', 'بارکد'], ['قهوه', EAN]]).map(r => [r.sku, r.barcode, r.hasBarcode]), [['', EAN, true]]);
  assert.deepEqual(imported(c, [['نام کالا', 'کد کالا'], ['قهوه', '1001']]).map(r => [r.sku, r.barcode, r.hasBarcode]), [['1001', '', false]]);
  const coded = load([{ id: 1, label: 'قهوه', sku: '1001', barcode: EAN, price: 1 }]);
  const [r] = imported(coded, [['نام کالا', 'بارکد', 'قیمت فروش'], ['قهوه ترک', EAN, 9]]);
  assert.deepEqual([r.existingId, r.matchedBy, r.sku, r.barcode], [1, 'barcode', '', EAN]);
  save(coded, [r]);
  assert.deepEqual([row(coded, 1).sku, row(coded, 1).barcode, row(coded, 1).price], ['1001', EAN, 9], 'the internal code is not replaced by the barcode');
});

test('an old item that keeps its barcode as code is recognised, moved over, and never loses the barcode', () => {
  const old = () => load([{ id: 1, label: 'قهوه قدیم', sku: EAN, price: 450 }]);
  const c = old();
  const rows = imported(c, [FILE[0], ['1001', 'قهوه تازه', EAN, 450]]);
  assert.deepEqual([rows[0].status, rows[0].existingId], ['exists', 1]);
  save(c, rows);
  assert.deepEqual([row(c, 1).sku, row(c, 1).barcode, c._db.package_types.length], ['1001', EAN, 1]);
  const onlyCode = old();
  save(onlyCode, rows, { updateFields: { sku: true } });
  assert.deepEqual([row(onlyCode, 1).sku, row(onlyCode, 1).barcode], ['1001', EAN], 'even when only the code is updated');
  const nothing = old();
  save(nothing, rows, { updateFields: { price: true } });
  assert.deepEqual([row(nothing, 1).sku, 'barcode' in row(nothing, 1)], [EAN, false]);
});

test('a small internal number in the code column is never mistaken for another item\'s barcode', () => {
  const c = load([{ id: 1, label: 'الف', sku: '5', barcode: '12' }]);
  assert.equal(c._catalogCodeIndex(c.PKG_TYPES)('12', '').item, null);
  assert.equal(c._catalogCodeIndex(c.PKG_TYPES)('', '5').item, null);
});

test('preview warns about a repeated barcode in the file and one that belongs to another item; no row is dropped', () => {
  const c = load([{ id: 1, label: 'پیچ', sku: '1', barcode: EAN2 }]);
  const rows = imported(c, [FILE[0], ['1001', 'قهوه', EAN, 1], ['1002', 'فنجان', EAN, 2], ['1003', 'اره', EAN2, 3]]);
  const out = plain(c._svcImportSkuConflicts(rows, c.PKG_TYPES, 'barcode'));
  assert.deepEqual(out.inFile.map(g => [g.sku, g.rows.map(r => r.label), g.sameName]), [[EAN, ['قهوه', 'فنجان'], false]]);
  assert.deepEqual(out.inCatalog.map(r => [r.label, r.owner]), [['اره', 'پیچ']]);
  const html = c._svcImportBarcodeConflictsHtml(out, false);
  assert.match(html, /بارکد در فایل برای چند کالای نامشابه آمده/);
  assert.match(html, /«اره» با «پیچ» ← کالای تازه ساخته نمی‌شود/);
  assert.deepEqual(plain(c._svcImportSkuConflicts(rows, c.PKG_TYPES)), { inFile: [], inCatalog: [] });
  save(c, rows, { updateExisting: false });
  assert.deepEqual(plain(c._db.package_types).map(t => t.label), ['پیچ', 'قهوه', 'فنجان']);
  assert.match(extract(finance, 'renderServicesImportPreview'), /_svcImportSkuConflicts\(rows, PKG_TYPES, 'barcode'\)/);
});

test('a second program: an item the user keeps apart is really added, even with the same barcode', () => {
  const c = load([{ id: 1, label: 'پیچ', sku: '7', barcode: EAN }]);
  const rows = plain(c._svcImportSecondSource(c._svcImportFromRows([FILE[0], ['7', 'دریل', EAN, 5]]), c.PKG_TYPES));
  assert.deepEqual([rows[0].status, rows[0].apart, rows[0].sku], ['new', true, '2-7']);
  save(c, rows);
  assert.deepEqual(plain(c._db.package_types).map(t => [t.label, t.sku]), [['پیچ', '7'], ['دریل', '2-7']]);
});

test('merging duplicates keeps the code and barcode of the item that goes away', () => {
  const c = load([{ id: 1, label: 'قهوه' }, { id: 2, label: ' قهوه ', sku: '1001', barcode: EAN }, { id: 3, label: 'چای', barcode: EAN2, sku: '5' }, { id: 4, label: 'چای', barcode: '888888888' }]);
  c._db.packages = [{ id: 1, type_id: 1 }, { id: 2, type_id: 3 }];
  const res = c.api.packageTypes.mergeDuplicates();
  assert.equal(res.merged, 2);
  assert.deepEqual([row(c, 1).sku, row(c, 1).barcode], ['1001', EAN]);
  assert.deepEqual([row(c, 3).sku, row(c, 3).barcode], ['5', EAN2], 'its own barcode is not replaced');
});

test('undo of an import puts the previous barcode back, unless it was edited since', () => {
  const c = load();
  const prev = { sku: EAN, barcode: '', after: { sku: '1001', barcode: EAN } };
  assert.deepEqual(plain(c._catalogUndoPatch(prev, { sku: '1001', barcode: EAN })), { sku: EAN, barcode: '' });
  assert.deepEqual(plain(c._catalogUndoPatch(prev, { sku: '1001', barcode: EAN2 })), { sku: EAN });
});

test('sync: a merged list keeps the barcode of the newer copy, and the server passes the field through', () => {
  const pick = name => extract(app, name);
  const ctx = vm.createContext({ console });
  const need = new Set(['_mergeIdList']);
  for (let round = 0; round < 6; round++) {
    vm.runInContext([...need].map(pick).join('\n'), ctx);
    try {
      const merged = plain(ctx._mergeIdList([{ id: 1, label: 'x', sku: '1', updated_at: '2026-12-26T00:00:00Z' }], [{ id: 1, label: 'x', sku: '1', barcode: EAN, updated_at: '2026-12-27T00:00:00Z' }]));
      assert.equal(merged.length, 1);
      assert.equal(merged[0].barcode, EAN);
      break;
    } catch (error) {
      const missing = /(\w+) is not defined/.exec(error.message)?.[1];
      if (!missing || round === 5) throw error;
      need.add(missing);
    }
  }
  const store = require('../utils/deletedItems.js');
  assert.ok(store, 'server helpers load');
  assert.doesNotMatch(read('backend/utils/documentStore.js'), /\bsku\b/, 'the server has no per-field list for products that could drop barcode');
});

test('labels: factory barcode by default, internal code on request, whichever exists otherwise', () => {
  const c = load();
  vm.runInContext(extract(suppliers, '_catalogLabelCode'), c);
  const both = { sku: '1001', barcode: EAN };
  assert.equal(c._catalogLabelCode(both), EAN);
  assert.equal(c._catalogLabelCode(both, 'sku'), '1001');
  assert.equal(c._catalogLabelCode({ sku: '1001' }, 'barcode'), '1001');
  assert.equal(c._catalogLabelCode({ barcode: EAN }, 'sku'), EAN);
  assert.equal(c._catalogLabelCode({}), '');
});

test('forms: the optional field and its camera button are in the new item form and the edit row', () => {
  assert.match(suppliers, /id="svc-cat-new-barcode"/);
  assert.match(suppliers, /onclick="scanCatalogBarcodeField\(\)"/);
  assert.match(suppliers, /onclick="scanCatalogBarcodeField\(\$\{pt\.id\}\)"/);
  assert.match(suppliers, /onchange="saveServiceProductBarcode\(\$\{pt\.id\}, this\.value\)"/);
  assert.match(app, /'saveServiceProductBarcode'/);
  assert.match(extract(finance, 'addServiceProductFromCatalog'), /\.\.\.\(barcode \? \{ barcode \} : \{\}\)/);
  const c = load([{ id: 1, label: 'قدیمی', sku: EAN }]);
  assert.equal(c._findDuplicateBarcodeItem(EAN)?.id, 1, 'an old item with the barcode as code counts as a duplicate');
  assert.equal(c._findDuplicateBarcodeItem(EAN, 1), null);
});
