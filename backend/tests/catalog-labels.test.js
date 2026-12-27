// چاپ اتیکت قیمت و بارکد: صحت Code-128، کاغذها و HTML چاپ.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const suppliers = read('app-suppliers.js');
const plain = value => JSON.parse(JSON.stringify(value));

function extract(source, name) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `missing ${name}`);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}
const section = suppliers.split('// ── چاپ اتیکت قیمت و بارکد')[1].split('// ── تحلیل فروش و کالاهای راکد')[0];
const fa = v => String(v).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);

function context(extra = {}) {
  const ctx = vm.createContext({ fa, fmt: n => fa(Number(n || 0).toLocaleString('en')), localStorage: { getItem: () => null, setItem() {} }, ...extra });
  const one = app.split('\n').find(line => /^function _stockQty\(/.test(line));
  vm.runInContext([...['escapeHtml', '_pkgTypePrice', '_normalizeCatalogSku', '_stockQty', ...(/^function _normalizeCatalogBarcode\(/m.test(app) ? ['_normalizeCatalogBarcode'] : [])]
    .map(name => extract(app, name)), section.slice(section.indexOf('\n')),
    'globalThis.LABEL_PAPERS = LABEL_PAPERS; globalThis.CODE128_WIDTHS = CODE128_WIDTHS;'].join('\n'), ctx);
  return ctx;
}

test('Code-128 table: 107 unique symbols, 11 modules each, stop is 13', () => {
  const { CODE128_WIDTHS: table } = context();
  assert.equal(table.length, 107);
  assert.equal(new Set(table).size, 107);
  const width = row => [...row].reduce((sum, n) => sum + Number(n), 0);
  assert.ok(table.slice(0, 106).every(row => row.length === 6 && width(row) === 11));
  assert.equal(width(table[106]), 13);
  // میله‌ها (نه فاصله‌ها) در هر نویسه تعداد زوج خانه دارند: قاعده خود استاندارد.
  assert.ok(table.slice(0, 106).every(row => (Number(row[0]) + Number(row[2]) + Number(row[4])) % 2 === 0));
});

test('Code-128 symbols: known values, check digit and compact digit pairs', () => {
  const values = text => plain(context()._code128Values(text));
  // نمونه شناخته‌شده استاندارد: «PJJ123C» با شروع A رقم کنترلش ۵۴ است؛ با شروع B یکی بیشتر
  assert.deepEqual(values('PJJ123C'), [104, 48, 42, 42, 17, 18, 19, 35, 55, 106]);
  assert.deepEqual(values('010045'), [105, 1, 0, 45, (105 + 1 + 0 + 45 * 3) % 103, 106]);
  assert.deepEqual(values('6260123456789').slice(0, 9), [105, 62, 60, 12, 34, 56, 78, 100, 25]);
  assert.deepEqual(values('K-1001').slice(0, 6), [104, 43, 13, 99, 10, 1]);
  assert.equal(context()._code128Values('کد-۱'), null);
  assert.equal(context()._code128Values(''), null);
});

test('printed bars are read back by the same scanner library the app uses', () => {
  const sandbox = { console, setTimeout, clearTimeout };
  Object.assign(sandbox, { window: sandbox, self: sandbox, globalThis: sandbox, navigator: {} });
  vm.runInNewContext(read('zxing-barcode.min.js'), sandbox);
  const Z = sandbox.ZXing;
  const ctx = context();
  for (const code of ['1', '12', 'A1', '010045', '1001', '12345', 'K-1001', 'PRD-01', 'ab12345cd', 'x123456y', '6260123456789', '626012345678', 'A 12/B.7', '1234567890123456789012345678901234567890']) {
    const { d, modules } = ctx._code128Bars(code);
    const scale = 2, h = 30, w = modules * scale;
    const gray = new Uint8ClampedArray(w * h).fill(255);
    for (const [, x, bar] of d.matchAll(/M(\d+) 0h(\d)/g)) {
      for (let y = 0; y < h; y++) gray.fill(0, y * w + x * scale, y * w + (Number(x) + Number(bar)) * scale);
    }
    const bitmap = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(gray, w, h)));
    const hints = new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.CODE_128]], [Z.DecodeHintType.TRY_HARDER, true]]);
    const reader = new Z.MultiFormatReader();
    reader.setHints(hints);
    assert.equal(reader.decode(bitmap).getText(), code);
  }
});

const ITEMS = [
  { id: 1, label: 'قهوه <b>عربیکا</b>', sku: 'K-1001', price: 1200000, track_stock: true, stock_qty: 3.5 },
  { id: 2, label: 'ماگ', sku: '۱۰۰۲', price: 0 },
  { id: 3, label: 'بی‌کد', price: 5000 },
  { id: 4, label: 'فارسی', sku: 'کد-۱', price: 5000 },
];
const OPTS = { paper: '50x30', showShop: true, showPrice: true, shop: 'فروشگاه نمونه', currency: 'تومان' };
const labels = html => (html.match(/class="label"/g) || []).length;

test('thermal page: exact paper size, one label per page, readable code and price, escaped names', () => {
  const ctx = context();
  const html = ctx._catalogLabelsDocHtml([{ pt: ITEMS[0], copies: 2 }, { pt: ITEMS[1], copies: 1 }, { pt: ITEMS[2], copies: 4 }, { pt: ITEMS[3], copies: 4 }], OPTS);
  assert.match(html, /@page\{size:50mm 30mm;margin:0\}/);
  assert.match(html, /break-inside:avoid/);
  assert.equal(labels(html), 3, 'items without a printable code are left out');
  assert.equal((html.match(/class="page"/g) || []).length, 3);
  assert.match(html, /قهوه &lt;b&gt;عربیکا&lt;\/b&gt;/);
  assert.match(html, /<div class="code" dir="ltr">K-1001<\/div>/);
  assert.match(html, /<div class="code" dir="ltr">1002<\/div>/, 'Persian digits become Latin so the scanner reads them');
  assert.match(html, /۱,۲۰۰,۰۰۰ <small>تومان<\/small>/);
  assert.equal((html.match(/class="price"/g) || []).length, 2, 'no price line for an unpriced item');
  assert.match(html, /فروشگاه نمونه/);
  assert.doesNotMatch(html, /<script|https?:\/\/(?!www\.w3\.org)/, 'works offline: no script and no outside address');
  const bare = ctx._catalogLabelsDocHtml([{ pt: ITEMS[0], copies: 1 }], { ...OPTS, paper: '40x20', showShop: false, showPrice: false });
  assert.match(bare, /@page\{size:40mm 20mm;margin:0\}/);
  assert.doesNotMatch(bare, /فروشگاه نمونه|class="price"/);
});

test('A4 sheets: 3×8 and 4×8 grids that fit the page, extra labels go to the next sheet', () => {
  const ctx = context();
  for (const [paper, cols, per] of [['a4-24', 3, 24], ['a4-32', 4, 32]]) {
    const p = ctx.LABEL_PAPERS[paper];
    assert.ok(p.w * p.cols <= 210 && p.h * p.rows <= 297);
    const html = ctx._catalogLabelsDocHtml([{ pt: ITEMS[0], copies: per + 1 }], { ...OPTS, paper });
    assert.match(html, /@page\{size:A4 portrait;margin:0\}/);
    assert.match(html, new RegExp(`grid-template-columns:repeat\\(${cols},`));
    assert.equal((html.match(/class="page"/g) || []).length, 2);
    assert.equal(labels(html), per + 1);
  }
});

test('bar width lands on whole printer dots; codes too long for the paper are reported', () => {
  const ctx = context();
  const { modules } = ctx._code128Bars('6260123456789');
  for (const key of ['50x30', '40x20']) {
    const paper = ctx.LABEL_PAPERS[key];
    const module = ctx._labelBarModule(modules, paper);
    assert.equal(module, 0.25);
    assert.ok(modules * module <= paper.w - 2 * paper.pad);
    assert.equal(ctx._catalogLabelState({ sku: '6260123456789' }, paper).state, 'ok');
  }
  const small = ctx.LABEL_PAPERS['40x20'];
  assert.equal(ctx._catalogLabelState({ sku: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' }, small).state, 'small');
  assert.equal(ctx._catalogLabelState({ sku: '' }, small).state, 'nocode');
  assert.equal(ctx._catalogLabelState({ sku: 'قطعه' }, small).state, 'badcode');
});

test('copies: one by default, whole units of stock for tracked goods, own number wins, and a safe ceiling', () => {
  const ctx = context();
  const state = { common: 1, byStock: false, copies: new Map() };
  assert.equal(ctx._labelCopies(ITEMS[0], state), 1);
  state.byStock = true;
  assert.equal(ctx._labelCopies(ITEMS[0], state), 3);
  assert.equal(ctx._labelCopies({ id: 9, track_stock: true, stock_qty: -2 }, state), 0);
  assert.equal(ctx._labelCopies(ITEMS[1], state), 1, 'untracked goods keep the common number');
  state.copies.set('1', 7);
  assert.equal(ctx._labelCopies(ITEMS[0], state), 7);
  assert.equal(labels(ctx._catalogLabelsDocHtml([{ pt: ITEMS[0], copies: 1e9 }], OPTS)), 2000);
});

test('a single item without a code is refused with a clear message', async () => {
  const said = [];
  const ctx = context({ PKG_TYPES: ITEMS, window: { api: { packageTypes: { getAll: async () => ITEMS } } }, showToast: (...a) => said.push(a), openModal: () => said.push(['modal']) });
  await ctx.openCatalogLabelModal(3);
  assert.match(said[0][0], /«بی‌کد» هنوز کد ندارد/);
  assert.equal(said[0][1], 'error');
  assert.equal(said.length, 1);
});

test('label printing is reachable from the row menu, the selection bar and the tools menu', () => {
  assert.match(suppliers, /\['🏷️ چاپ اتیکت \/ بارکد', `openCatalogLabelModal\(\$\{pt\.id\}\)`\]/);
  assert.match(suppliers, /onclick="_openSupCatLabels\(\)">🏷️ چاپ اتیکت و بارکد/);
  assert.match(suppliers, /_openSupCatLabelsFromTools\(\)">🏷️ چاپ اتیکت و بارکد/);
  assert.match(app, /'openCatalogLabelModal', 'openCatalogInsightsModal'/);
});

test('scanning in the new-sale form finds the product (the lookup it calls really exists)', () => {
  const ctx = vm.createContext({});
  const names = ['_skuKey', '_findProductBySku', '_findProductByBarcode'].concat(/^function _normalizeCatalogBarcode\(/m.test(app) ? ['_normalizeCatalogBarcode'] : []);
  vm.runInContext(names.map(name => extract(app, name)).join('\n'), ctx);
  assert.equal(ctx._findProductByBarcode('k-1001', ITEMS).id, 1);
  assert.equal(ctx._findProductByBarcode('nope', ITEMS), null);
});
