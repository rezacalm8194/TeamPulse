// «تعداد در بسته»: ذخیره، دکمه «+ بسته» و خرید از تأمین‌کننده. اسکن در catalog-holoo-barcode.test.js است.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const suppliers = read('app-suppliers.js');
const finance = read('app-finance.js');

function extract(source, name) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `missing ${name}`);
  const line = source.slice(start, source.indexOf('\n', start));
  return /\}\s*$/.test(line) ? line : source.slice(start, source.indexOf('\n}', start) + 2);
}
function load(names, extra = {}) {
  const ctx = vm.createContext({ console, fa: String, ...extra });
  vm.runInContext(names.map(n => extract(app, n)).join('\n'), ctx);
  return ctx;
}

test('only a real pack size counts; pieces need a whole number, metres and kilos do not', () => {
  const c = load(['_stockParseQty', '_packQty']);
  const of = (pack_qty, unit = '') => c._packQty({ pack_qty, unit });
  assert.deepEqual([500, '۵۰۰', '1,000', 1, 0, '', null, -5, 'abc', 2.5].map(v => of(v)), [500, 500, 1000, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([of('۲۶٫۵', 'custom'), of(12.5, 'kg'), of(12.5, 'count'), of(5e9)], [26.5, 12.5, 0, 0]);
  assert.equal(c._packQty(null), 0);
});

test('saving touches only the pack size; empty removes the field; other edits keep it', () => {
  const c = load(['_stockParseQty', '_packQty', '_applyPkgTypePack']);
  const pt = { id: 1, price: 3680, stock_qty: 6672 };
  c._applyPkgTypePack(pt, { pack_qty: '۵۰۰' });
  assert.deepEqual(pt, { id: 1, price: 3680, stock_qty: 6672, pack_qty: 500 });
  c._applyPkgTypePack(pt, { price: 9 });
  assert.equal(pt.pack_qty, 500);
  c._applyPkgTypePack(pt, { pack_qty: 0 });
  assert.equal('pack_qty' in pt, false);
  assert.match(app, /_applyPkgTypeBarcode\(pt,p\);_applyPkgTypePack\(pt,p\);/);
  assert.match(extract(app, '_mergeDuplicatePackageTypes'), /canonical\.pack_qty = item\.pack_qty/);
});

test('the «+ pack» button: the default 1 becomes a pack, anything more is added to', () => {
  const c = load(['_stockParseQty', '_packQty', '_qtyPlusPack', '_packLineHtml']);
  assert.deepEqual([1, 0, 3, 500].map(n => c._qtyPlusPack(n, 500)), [500, 500, 503, 1000]);
  assert.match(c._packLineHtml({ pack_qty: 500 }, '۱,۰۰۳'), /\+ بسته 500تایی<\/button> <small>2 بسته و 3 تا/);
  assert.doesNotMatch(c._packLineHtml({ pack_qty: 500 }, '1'), /<small>/);
  assert.equal(c._packLineHtml({ id: 1 }, 5), '');
  assert.equal(c._packLineHtml(undefined, 5), '');
});

test('buying: a scanned box adds a pack to the purchase', async () => {
  const qty = { value: '1' }, lookup = { value: '', dataset: { selected: '' } };
  const row = { dataset: {}, querySelector: s => (s === '.sp-item-qty' ? qty : lookup) };
  const types = [{ id: 1, label: 'میخ پرچ', pack_qty: 500 }];
  let asked = 0;
  const c = load(['_stockParseQty', '_packQty', '_rememberPackStep', '_askPackStep', '_pkgTypeUnitKind', '_pkgTypeUnitLabel'], {
    _packAsking: false, _tpScanPaused: false, _findProductByBarcode: () => types[0], showToast() {}, _recalcSupplierPurchaseTotal() {}, _addSupplierPurchaseItemRow() {},
    document: { getElementById: () => ({ querySelectorAll: () => [row] }) }, _tpDialog: async d => { asked++; assert.match(d.message, /کدام خریده شده/); return 'pack'; },
    selectInvoiceLookup: async (input, id) => { input.dataset.selected = String(id); input.value = 'x'; },
  });
  vm.runInContext(extract(suppliers, 'addSupplierPurchaseItemByBarcode'), c);
  await c.addSupplierPurchaseItemByBarcode('x');
  await c.addSupplierPurchaseItemByBarcode('x');
  assert.deepEqual([qty.value, asked], ['1000', 1]);
});

test('camera: a cancelled question does not offer to create the item, and the box is not read again at once', () => {
  const fn = extract(app, '_barcodeDetected');
  assert.match(fn, /else if \(!res\?\.unknown\) \{/);
  assert.match(fn, /await handler\(value\) : false;\n  _tpScanLastAt = Date\.now\(\);/);
  assert.match(extract(app, '_askPackStep'), /_tpScanPaused = true;[\s\S]*finally \{\s+_packAsking = false; _tpScanPaused = paused;/);
});

test('the field is in the edit row and loads on demand', () => {
  assert.match(suppliers, /onchange="saveServiceProductPackQty\(\$\{pt\.id\}, this\)"/);
  assert.match(app, /'saveServiceProductPackQty'/);
  assert.match(extract(finance, 'saveServiceProductPackQty'), /packageTypes\.update\(\{ id, pack_qty: next \}\)/);
});

test('sale form with thousands of items: few rows are built, ticked rows survive a search, any item can be reached', () => {
  const types = Array.from({ length: 5000 }, (_, i) => ({ id: i + 1, label: 'کالا ' + (i + 1), sku: 'K' + (i + 1), item_kind: i % 2 ? 'product' : 'service' }));
  let built = 0;
  const makeRow = id => ({ dataset: { typeId: String(id) }, cb: { checked: false }, querySelector() { return this.cb; }, remove() { rows.splice(rows.indexOf(this), 1); } });
  const rows = [], more = { textContent: '', hidden: false };
  const list = { querySelector: () => null, querySelectorAll: () => [...rows], insertAdjacentHTML: (where, html) => { const made = html.split(',').filter(Boolean).map(makeRow); built += made.length; where === 'afterbegin' ? rows.unshift(...made) : rows.push(...made); }, get firstElementChild() { return rows[0]; } };
  const search = { value: '' };
  const c = load(['_serviceLabelKey', '_pkgTypeItemKind', '_npKindOf', '_npRow', '_npMoreText', '_npMatches', '_npRenderMatches', 'newPurchaseServicePickerHtml', 'filterNewPurchaseServices'], {
    _npKindFilter: '', enDigits: String, _packageTypesList: () => types, _npServiceRowHtml: pt => pt.id + ',', _curLabel: () => '', _pkgUnitSelectHtml: () => '', currencyOptions: () => '',
    document: { getElementById: id => ({ 'np-svc-list': list, 'np-svc-more': more, 'np-svc-filter': search })[id], querySelector: s => rows.find(r => s.includes(`"${r.dataset.typeId}"`)) || null },
  });
  vm.runInContext(app.match(/^const NP_ROWS_ALL = \d+;/m)[0].replace('const', 'var') + app.match(/^const NP_ROWS_SHOWN = \d+;/m)[0].replace('const', 'var'), c);
  const html = c.newPurchaseServicePickerHtml({ type_id: 4000 });
  assert.match(html, /id="np-svc-list">4000,1,2,/);
  assert.match(html, /4939 مورد دیگر/);
  c.filterNewPurchaseServices();
  assert.equal(rows.length, 60);
  c._npRow(4999).cb.checked = true;
  search.value = 'K123';
  c.filterNewPurchaseServices();
  assert.deepEqual(rows.map(r => r.dataset.typeId).slice(0, 3), ['4999', '123', '1230'], 'the ticked item stays');
  assert.equal(rows.length, 12);
  c._npKindFilter = 'product';
  c.filterNewPurchaseServices();
  assert.ok(rows.slice(1).every(r => Number(r.dataset.typeId) % 2 === 0));
  search.value = 'نیست';
  c.filterNewPurchaseServices();
  assert.equal(rows.length, 1);
  assert.equal(c._npRow(99999), null);
  types.length = 200;
  assert.doesNotMatch(c.newPurchaseServicePickerHtml({}), /np-svc-more/, 'a normal list is built whole, as before');
  assert.match(read('app-ai.js'), /const row = hit \? _npRow\(hit\.id\) : null/);
});
