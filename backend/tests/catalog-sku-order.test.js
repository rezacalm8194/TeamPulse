// نظم کد کالا: ترتیب طبیعی و پیشنهاد کد بعدی به سبک کدهای خود کاربر
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const suppliers = read('app-suppliers.js');
const finance = read('app-finance.js');
const fn = (src, name) => {
  const m = new RegExp(`^(?:async )?function ${name}\\(`, 'm').exec(src);
  assert.ok(m, name);
  return src.slice(m.index, src.indexOf('\n}\n', m.index) + 3);
};
const plain = v => JSON.parse(JSON.stringify(v));

function load(extra = {}) {
  const ctx = vm.createContext({ PKG_TYPES: [], ...extra });
  vm.runInContext([
    ...['_normalizeCatalogSku', '_catalogSkuCompare', '_suggestNextCatalogSku', '_skuKey', '_pkgTypeSku', '_normalizeCatalogBarcode'].map(n => fn(app, n)),
    ...['_sortCatalogEntries', '_autoSkuForNewItem', '_syncNewItemSku'].map(n => fn(suppliers, n)),
    ...['_findDuplicateSkuItem', '_findDuplicateBarcodeItem', 'addServiceProductFromCatalog'].map(n => fn(finance, n)),
  ].join('\n'), ctx);
  return ctx;
}
const types = (...codes) => codes.map((sku, i) => ({ id: i + 1, label: 'کالا ' + i, sku }));

test('catalog sorts by item code naturally and keeps items without a code last, by name', () => {
  const c = load();
  const sort = (...rows) => plain(c._sortCatalogEntries(rows.map(([sku, label = 'x']) => ({ pt: { sku, label } })), 'sku_asc')).map(r => r.pt.sku || r.pt.label);
  assert.deepEqual(sort(['10'], ['2'], ['1']), ['1', '2', '10']);
  assert.deepEqual(sort(['A-12'], ['a-3'], ['A-2']), ['A-2', 'a-3', 'A-12']);
  assert.deepEqual(sort(['010010'], ['010002'], ['010001']), ['010001', '010002', '010010']);
  assert.deepEqual(sort(['۱۰'], [' ۲ '], ['٣']), [' ۲ ', '٣', '۱۰']);
  assert.deepEqual(sort(['', 'ب'], ['7'], [undefined, 'الف'], [' \u200c', 'پ'], ['3']).map(v => v.trim()), ['3', '7', 'الف', 'ب', '\u200c']);
  assert.match(suppliers, /\['sku_asc', '🔢 کد کالا \(منظم\)'\]/);
  assert.match(fn(suppliers, '_setSuppliersCatalogSort'), /'sku_asc'/);
});

test('next code follows the pattern of the existing codes', () => {
  const c = load();
  const next = (...codes) => c._suggestNextCatalogSku(types(...codes));
  assert.equal(next('010044', '010045'), '010046', 'Holoo');
  assert.equal(next('101-018', '101-019'), '101-020', 'Sepidar');
  assert.equal(next('K-08', 'K-09'), 'K-10', 'Mahak');
  assert.equal(next('K-09', 'K-10'), 'K-11');
  assert.equal(next('1004', '1005'), '1006');
  assert.equal(next('۰۱۰۰۴۵'), '010046');
  assert.equal(next('99', '98'), '100');
  assert.equal(next('A-98', 'A-01', 'A-99'), 'A-100');
});

test('factory barcodes, codes without a number and one odd long number do not steer the next code', () => {
  const c = load();
  const next = (...codes) => c._suggestNextCatalogSku(types(...codes));
  assert.equal(next('6260123456789', '6260123456790', '1005'), '1006');
  assert.equal(next('6260123456789', '626012345678'), '1001');
  assert.equal(next('6260123456789', 'MY-CUSTOM', '', undefined), '1001');
  assert.equal(next(), '1001');
  assert.equal(next('1005', '1006', '62600012'), '1007');
});

test('next code is always free, also against other spellings of the same code', () => {
  const c = load();
  const next = (...codes) => c._suggestNextCatalogSku(types(...codes));
  assert.equal(next('A-98', 'A-97', 'A-99', 'A-01', 'A-100', 'a-۱۰۱'), 'A-102');
  assert.equal(next('6260123456789', 'x', '1001x', '1001'), '1002');
  // نوع: خدمت SRV- الگوی کالا نیست، ولی شماره ساده مشترک است
  const list = [{ item_kind: 'service', sku: 'SRV-003' }, { item_kind: 'service', sku: 'SRV-004' }];
  assert.equal(c._suggestNextCatalogSku(list, { kind: 'service' }), 'SRV-005');
  assert.equal(c._suggestNextCatalogSku(list, { kind: 'product' }), '1001');
  assert.equal(c._suggestNextCatalogSku([{ item_kind: 'service', sku: '2004' }], { kind: 'product' }), '2005');
});

test('new item form: suggestion stays editable and never forced on a catalog without codes', () => {
  const sku = { value: '', dataset: { auto: '' } }, kind = { value: '' };
  const c = load({ document: { getElementById: id => ({ 'svc-cat-new-sku': sku, 'svc-cat-new-kind': kind })[id] || null } });
  c.PKG_TYPES = [{ id: 1, label: 'کوچینگ', item_kind: 'service', sku: '' }];
  c._syncNewItemSku();
  assert.equal(sku.value, '');
  kind.value = 'product'; c._syncNewItemSku();
  assert.equal(sku.value, '1001');
  sku.value = '6260123456789'; kind.value = 'service'; c._syncNewItemSku();
  assert.equal(sku.value, '6260123456789', 'a scanned barcode is kept');
});

test('adding a name that exists never replaces its own code with the suggested one', async () => {
  const fields = { 'svc-cat-new-label': { value: 'پیچ' }, 'svc-cat-new-sku': { value: '1006', dataset: { auto: '1006' } } };
  const sent = [], toasts = [];
  const list = [{ id: 1, label: 'پیچ', sku: '1005' }];
  const c = load({
    document: { getElementById: id => fields[id] || null }, currentPage: '', _pkgTypePrice: Number, _pkgTypeUnitKind: () => '',
    _serviceMergeKey: v => String(v).trim(), showToast: (...a) => toasts.push(a), openServiceProductsCatalog: async () => {},
    window: { api: { packageTypes: { getAll: async () => list, add: async p => { sent.push(p); return { id: 9 }; } } } },
  });
  await c.addServiceProductFromCatalog();
  assert.equal('sku' in sent[0], false);
  fields['svc-cat-new-label'].value = 'مهره';
  await c.addServiceProductFromCatalog();
  assert.equal(sent[1].sku, '1006');
  list.push({ id: 2, label: 'از گوشی دیگر', sku: '1006' });
  await c.addServiceProductFromCatalog();
  assert.equal(sent[2].sku, '1007', 'taken meanwhile on another device');
  fields['svc-cat-new-sku'] = { value: '1005', dataset: { auto: '1007' } };
  await c.addServiceProductFromCatalog();
  assert.equal(sent[3].sku, '1005', 'a typed code is kept');
  assert.match(toasts.at(-1)[0], /قبلاً برای «پیچ»/);
});
