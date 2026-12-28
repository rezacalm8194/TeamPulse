// «ثبت سریع بارکد» و انتخاب کالای موجود برای بارکد ناشناس.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const suppliers = read('app-suppliers.js');
const EAN = '6260123456789', EAN2 = '6260123456796';
const plain = v => JSON.parse(JSON.stringify(v));

function extract(source, name) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `missing ${name}`);
  const line = source.slice(start, source.indexOf('\n', start));
  return /\}\s*$/.test(line) ? line : source.slice(start, source.indexOf('\n}', start) + 2);
}

const GOODS = () => [
  { id: 1, label: 'آچار آلن TROWAN 12', sku: '00259006', track_stock: true, stock_qty: 0 },
  { id: 2, label: 'آچار چرخ TOPEX', sku: '00201044', track_stock: true, stock_qty: 1 },
  { id: 3, label: 'بست بکسل چدن 10', track_stock: true, stock_qty: 77 },
  { id: 4, label: 'آچار فرانسه', sku: '5', barcode: EAN2, track_stock: true, stock_qty: 9 },
  { id: 5, label: 'اجرت نصب آچار', item_kind: 'service' },
  { id: 6, label: 'آچار قدیمی', archived: true, barcode: '999999999' },
];

function load(types = GOODS(), answers = []) {
  const els = {};
  const log = { asked: [], toasts: [], beeps: [], updates: [] };
  const ctx = vm.createContext({
    console, clearTimeout, setTimeout, WeakMap, _db: { package_types: types }, PKG_TYPES: types, allPkgTypes: types, fa: String, _suppliersListRenderKey: 'x',
    document: { getElementById: id => els[id] || null }, _playScanBeep: ok => log.beeps.push(ok), showToast: m => log.toasts.push(m), escapeHtml: String, _stockQty: Number,
    tpConfirm: async m => { log.asked.push(m); return answers.shift() ?? false; }, _tpDialog: async d => { log.asked.push(d.message); return answers.shift(); }, _teamAccessSession: () => false,
    window: { api: { packageTypes: { getAll: async () => types, update: async p => { log.updates.push(plain(p)); const pt = types.find(t => String(t.id) === String(p.id)); if (p.barcode) pt.barcode = p.barcode; else delete pt.barcode; } } } },
  });
  vm.runInContext([
    app.match(/^const _barcodeSearchCache = .+$/m)[0],
    ...['_normalizeCatalogSku', '_normalizeCatalogBarcode', '_skuKey', '_findProductBySku', '_findProductByBarcode', '_invoiceSearchKey', '_packageTypesList', '_barcodeSearchText', '_canHaveBarcode', '_barcodeItemMatches', '_barcodeOwner', '_ean13Mistyped', '_linkBarcodeToItem', '_useScannedCodeFor', '_scanQuickAddFor'].map(n => extract(app, n)),
    ...['_barcodeRegisterStats', '_barcodeRegisterItems', '_barcodeRegisterStatus', '_renderBarcodeRegister', '_barcodeRegisterScan', '_barcodeRegisterPick', '_barcodeRegisterLink', '_barcodeRegisterUndo'].map(n => extract(suppliers, n)),
    "var _bcr = { code: '', itemId: '', stockOnly: false, log: [], busy: false, timer: 0 };",
  ].join('\n'), ctx);
  els['bcr-status'] = { textContent: '', className: '' };
  return Object.assign(ctx, { log, els, status: () => els['bcr-status'].textContent, codes: () => Object.fromEntries(types.map(t => [t.id, t.barcode || ''])) });
}

test('search: items with no barcode and with stock come first; services and archived items never', () => {
  const c = load();
  assert.deepEqual(plain(c._barcodeItemMatches('آچار').items.map(t => t.id)), [2, 1, 4]);
  assert.deepEqual(plain(c._barcodeItemMatches('topex اچار').items.map(t => t.id)), [2], 'any word order, any letter case');
  assert.deepEqual(plain(c._barcodeItemMatches('۰۰۲۵۹').items.map(t => t.id)), [1], 'by code with Persian digits');
  assert.deepEqual(plain(c._barcodeItemMatches('', { stockOnly: true }).items.map(t => t.id)), [2, 3, 4]);
  const cut = c._barcodeItemMatches('', { limit: 1 });
  assert.deepEqual([cut.items.length, cut.total], [1, 4]);
  assert.deepEqual(plain(c._barcodeRegisterStats()), { total: 4, done: 1, left: 3, leftStock: 2 });
});

test('tens of thousands of items: each keystroke stays quick', () => {
  const c = load(Array.from({ length: 30000 }, (_, i) => ({ id: i + 1, label: 'کالای شماره ' + i, sku: String(100000 + i), track_stock: true, stock_qty: i % 3 })));
  c._barcodeItemMatches('کالا');
  const at = Date.now();
  assert.equal(c._barcodeItemMatches('شماره 2999').total > 0, true);
  assert.ok(Date.now() - at < 1000);
});

test('scan then pick saves on that item only, and the next scan of it is known', async () => {
  const c = load();
  await c._barcodeRegisterScan('۶۲۶۰ ۱۲۳۴۵۶۷۸۹');
  assert.match(c.status(), /تازه است/);
  assert.equal(c.log.updates.length, 0, 'nothing is saved before an item is chosen');
  await c._barcodeRegisterPick(3);
  assert.deepEqual(c.log.updates, [{ id: '3', barcode: EAN }]);
  assert.match(c.status(), /برای «بست بکسل چدن 10» ثبت شد/);
  await c._barcodeRegisterScan(EAN);
  assert.match(c.status(), /قبلاً برای «بست بکسل چدن 10»/);
  assert.equal(c.log.updates.length, 1);
});

test('the other order works too: pick the item, then scan', async () => {
  const c = load();
  await c._barcodeRegisterPick(1);
  assert.match(c.status(), /«آچار آلن TROWAN 12» انتخاب شد/);
  await c._barcodeRegisterScan(EAN);
  assert.equal(c.codes()[1], EAN);
  assert.equal(vm.runInContext('_bcr.itemId + _bcr.code', c), '');
});

test('a label printed with the item code is recognised: nothing to register, and it never goes to another item', async () => {
  const c = load();
  await c._barcodeRegisterScan('00201044');
  assert.match(c.status(), /کد کالای «آچار چرخ TOPEX» است و در فروش شناخته می‌شود/);
  await c._barcodeRegisterPick(3);
  await c._barcodeRegisterScan('00201044');
  assert.match(c.status(), /کد کالای «آچار چرخ TOPEX» است، نه «بست بکسل چدن 10»/);
  assert.deepEqual([c.log.updates.length, c.log.asked.length], [0, 0]);
});

test('a barcode of another item moves only after a clear yes', async () => {
  const no = load(GOODS(), [false]);
  await no._barcodeRegisterPick(3);
  await no._barcodeRegisterScan(EAN2);
  assert.match(no.log.asked[0], /قبلاً برای «آچار فرانسه» ثبت شده/);
  assert.equal(no.log.updates.length, 0);
  const yes = load(GOODS(), [true]);
  await yes._barcodeRegisterPick(3);
  await yes._barcodeRegisterScan(EAN2);
  assert.deepEqual([yes.codes()[4], yes.codes()[3]], ['', EAN2]);
  await yes._barcodeRegisterUndo(1);
  assert.deepEqual([yes.codes()[4], yes.codes()[3]], [EAN2, ''], 'undo gives it back');
});

test('an existing barcode is replaced only after asking; undo restores it unless it was edited since', async () => {
  const c = load(GOODS(), [false, true]);
  await c._barcodeRegisterScan(EAN);
  await c._barcodeRegisterPick(4);
  assert.equal(c.codes()[4], EAN2);
  await c._barcodeRegisterPick(4);
  assert.equal(c.codes()[4], EAN);
  c._db.package_types[3].barcode = '111111111';
  await c._barcodeRegisterUndo(1);
  assert.equal(c.codes()[4], '111111111');
  assert.match(c.status(), /دست نخورد/);
});

test('a wrong digit in a typed barcode is questioned; a scanned one is not', async () => {
  const c = load(GOODS(), [false]);
  await c._barcodeRegisterScan('6260123456780', true);
  assert.match(c.log.asked[0], /شاید یک رقم اشتباه/);
  assert.equal(vm.runInContext('_bcr.code', c), '');
  await c._barcodeRegisterScan('6260123456780');
  assert.equal(vm.runInContext('_bcr.code', c), '6260123456780');
  assert.equal(c._ean13Mistyped('6260123456786'), false);
});

test('unknown barcode in a sale: an existing item gets the barcode and joins the sale', async () => {
  const c = load();
  const added = [];
  c.addInvoiceLineByProduct = async pt => { added.push(pt.id); return true; };
  c._npScanPick = async code => { added.push(code); return { ok: true }; };
  assert.equal(await c._scanQuickAddFor('invoice')(EAN, '', 0, '3'), true);
  assert.deepEqual([added, c.codes()[3]], [[3], EAN]);
  assert.equal(await c._scanQuickAddFor('sale')('777777777', '', 0, '2'), true);
  assert.deepEqual(added, [3, '777777777']);
});

test('unknown barcode and an item with another barcode (a carton): add once, replace, or nothing', async () => {
  for (const [answer, ok, code] of [['once', true, EAN2], ['replace', true, EAN], ['cancel', false, EAN2]]) {
    const c = load(GOODS(), [answer]);
    c._npScanPick = async value => ({ ok: value === code });
    assert.equal(await c._scanQuickAddFor('sale')(EAN, '', 0, '4'), ok, answer);
    assert.equal(c.codes()[4], code, answer);
  }
});

test('wiring: owner only, in the tools menu, and the USB scanner reaches the page', () => {
  assert.match(suppliers, /!_teamAccessSession\(\) \? '<button[^\n]*openBarcodeRegisterModal\(\)">⚡ ثبت سریع بارکد/);
  assert.match(extract(suppliers, 'openBarcodeRegisterModal'), /if \(_teamAccessSession\(\)\) \{[^\n]*return; \}/);
  assert.match(app, /'openBarcodeRegisterModal'\n\]\.forEach\(name => _tpLazyFor\('app-suppliers\.js'/);
  assert.match(extract(app, '_hwScanForm'), /'bcr-list'\)\) return 'register'/);
  assert.match(extract(app, '_hwScanSubmit'), /form === 'register'\) return _barcodeRegisterScan\(code\)/);
  assert.match(extract(app, 'openBarcodeScannerModal'), /_submitScannerQuickAdd\(row\.dataset\.matchId\)/);
});
