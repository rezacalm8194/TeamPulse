// ورود کالا از هلو با بارکد، و بارکدخوان USB در «ثبت فروش جدید» و «فاکتور فروش».
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const X = require('../../xlsx.full.min.js');
const plain = value => JSON.parse(JSON.stringify(value));
const EAN = '6260123456789', SHORT = '00125';

function extract(source, name) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `missing ${name}`);
  const line = source.slice(start, source.indexOf('\n', start));
  return /\}\s*$/.test(line) ? line : source.slice(start, source.indexOf('\n}', start) + 2);
}

const CODES = ['_serviceLabelKey', '_serviceMergeKey', '_normalizeCatalogSku', '_normalizeCatalogBarcode', '_applyPkgTypeBarcode', '_scannedCodeField', '_catalogCodeIndex', '_pkgTypeSku', '_pkgTypeSkuPatch', '_skuKey',
  '_findProductBySku', '_findProductByBarcode', '_pkgTypePrice', '_pkgTypeUnitKind', '_pkgTypeUnitPatch', '_pkgTypeItemKind', '_pkgTypeItemKindPatch', '_pkgTypeCategory', '_pkgTypeCategoryPatch', '_pkgTypeImage', '_pkgTypeImagePatch',
  '_stockQty', '_pkgTypeStockPatch', '_applyPkgTypeStockPatch', '_stockParseQty', '_packQty', '_applyPkgTypePack', '_mergeDuplicatePackageTypes'];

function importer(types = []) {
  const ctx = vm.createContext({ _db: { package_types: types, packages: [] }, PKG_TYPES: types, _P: v => v, _save() { ctx.saves++; }, saves: 0, _forceNextServerSync() {}, console,
    fa: String, fmt: String, _nextId: () => Math.max(0, ...ctx._db.package_types.map(t => t.id)) + 1, _recordPkgPriceHistory() {},
    _importListReset() {}, _importLastMoney: () => 'toman', _svcImportReparse() {} });
  const api = app.slice(app.indexOf('  packageTypes: {\n'), app.indexOf('\n  families: {', app.indexOf('  packageTypes: {\n')));
  vm.runInContext([
    ...['escapeHtml', ...CODES, '_importCellText', '_importIsFooterRow', '_importIsTotalRow', '_importMoneyHint', '_importPickTable'].map(n => extract(app, n)),
    ...['_svcImportNumber', '_svcImportUnit', '_svcImportHeadText', '_svcImportHeaderMap', '_svcImportHeaderIndex', '_svcImportCode', '_svcImportResolveCategory', '_svcImportFromRows', '_svcImportMergeDups', '_importSourceOf', '_importNamesAlike', '_svcImportSecondSource',
      '_svcImportFills', '_svcImportFillText', '_packQtySheetRows', '_svcImportBadCodesHtml', '_svcImportRowHasSelectedChange', '_svcImportWillAdd', '_svcImportSplitPaste', '_importSheets', '_svcImportGuessMoney', '_svcImportLoad'].map(n => extract(finance, n)),
    'var _svcImportRaw, _svcImportMap, _svcImportFile;', `var api = {${api}};`,
  ].join('\n'), ctx);
  // مثل خود برنامه: فایل ← برگه‌ها ← سرستون ← ردیف‌ها
  ctx.load = (rows, { type = 'xlsx', format = {} } = {}) => {
    let data = rows;
    if (typeof rows !== 'string') {
      const ws = X.utils.aoa_to_sheet(rows);
      Object.entries(format).forEach(([ref, z]) => { ws[ref].z = z; });
      const wb = X.utils.book_new();
      X.utils.book_append_sheet(wb, ws, 'گزارش');
      data = X.write(wb, { type: 'array', bookType: type });
    } else data = new TextEncoder().encode(rows);
    ctx._svcImportLoad(ctx._importSheets(X, X.read(data, { type: 'array' })), 'f');
    return plain(ctx._svcImportMergeDups(ctx._svcImportFromRows(ctx._svcImportRaw)));
  };
  // همان فیلدهایی که applyServicesImport می‌فرستد
  ctx.save = (rows, { update = false, fillCodes = true, fields = {} } = {}) => ctx.api.packageTypes.addMany({ updateExisting: update, updateFields: fields,
    items: rows.filter(r => ctx._svcImportWillAdd(r, update, { fillCodes, fields })).map(r => ({ label: r.label, price: r.price, ...(r.sku ? { sku: r.sku } : {}), ...(r.barcode ? { barcode: r.barcode } : {}),
      ...(r.pack_qty ? { pack_qty: r.pack_qty } : {}), ...(r.item_kind ? { item_kind: r.item_kind } : {}),
      ...(fillCodes && ctx._svcImportFills(r) ? { fill: ctx._svcImportFills(r) } : {}) })) });
  ctx.list = () => plain(ctx._db.package_types).map(t => [t.label, t.sku || '', t.barcode || '', t.price]);
  return ctx;
}

const TITLES = [['فروشگاه نمونه'], ['گزارش موجودی کالا'], ['تاریخ گزارش:', '1405/10/06']];
const HOLOO = [...TITLES, ['رديف', 'گروه اصلي', 'كد كالا', 'نام كالا', 'باركد', 'موجودي', 'في فروش'],
  [1, 'نوشیدنی', '0101001', 'قهوه عربیکا', 6260123456789, 12, 450000], [2, 'لوازم', '0101002', 'فنجان', SHORT, 5, 120000], [3, 'لوازم', '0101003', 'قاشق', '', 0, 30000], ['', '', '', '', '', 17, '']];

test('Holoo file with three title rows: the real heading is found and both codes are kept whole', () => {
  for (const type of ['xlsx', 'biff8']) {
    const c = importer();
    c.save(c.load(HOLOO, { type }));
    assert.deepEqual(c.list(), [['قهوه عربیکا', '0101001', EAN, 450000], ['فنجان', '0101002', SHORT, 120000], ['قاشق', '0101003', '', 30000]], type);
    for (const [code, name] of [[EAN, 'قهوه عربیکا'], ['0101001', 'قهوه عربیکا'], ['۰۰۱۲۵', 'فنجان'], ['0101003', 'قاشق']]) assert.equal(c._findProductByBarcode(code)?.label, name, code);
  }
});

test('the heading is found in any of the first ten rows, also when the parser gets the raw rows', () => {
  const c = importer();
  for (const n of [0, 1, 5, 9]) {
    const rows = [...Array.from({ length: n }, (_, i) => ['عنوان ' + i]), ['کد کالا', 'نام کالا', 'بارکد'], ['7', 'میخ', EAN]];
    assert.deepEqual(plain(c._svcImportFromRows(rows)).map(r => [r.label, r.sku, r.barcode]), [['میخ', '7', EAN]], `${n} rows above`);
  }
  assert.deepEqual(c.load([...TITLES, ['نام کالا'], ['میخ'], ['پیچ']]).map(r => r.label), ['میخ', 'پیچ'], 'a list with only names');
});

test('a data row is never taken for the heading, so the first item is not lost', () => {
  const c = importer();
  c._svcImportLoad([{ name: '', rows: c._svcImportSplitPaste('کوچینگ\t75000000\tواحد\tخدمت\tSRV-01\nقهوه\t1200000\tکیلو\tکالا\tPRD-02') }], 'متن');
  assert.deepEqual(plain(c._svcImportFromRows(c._svcImportRaw)).map(r => [r.label, r.price, r.sku]), [['کوچینگ', 75000000, 'SRV-01'], ['قهوه', 1200000, 'PRD-02']]);
});

test('barcode headings: «بار کد», «بارکد کالا», «بارکد ۱», «بارکد فنی»; the first filled one is used', () => {
  const c = importer();
  for (const head of ['بار کد', 'باركد', 'بارکد کالا', 'بارکد ۱', 'بارکد فنی', 'Barcode']) {
    const [r] = c.load([['کد کالا', 'نام کالا', head], ['7', 'میخ', EAN]]);
    assert.deepEqual([r.sku, r.barcode], ['7', EAN], head);
  }
  const rows = c.load([['بارکد ۲', 'کد فنی', 'نام کالا', 'کد کالا', 'بارکد ۱'], ['222', 'F1', 'الف', '1', '111'], ['333', 'F2', 'ب', '2', ''], ['', 'F3', 'پ', '3', 0]]);
  assert.deepEqual(rows.map(r => [r.sku, r.barcode]), [['1', '111'], ['2', '333'], ['3', '']]);
});

test('only one of the two columns: it goes to its own field and scanning finds the item', () => {
  const a = importer(), b = importer();
  a.save(a.load([['نام کالا', 'بارکد'], ['قهوه', EAN], ['فنجان', SHORT]]));
  assert.deepEqual(a.list().map(t => t.slice(1, 3)), [['', EAN], ['', SHORT]]);
  b.save(b.load([['نام کالا', 'کد کالا'], ['قهوه', '0101']]));
  assert.deepEqual(b.list().map(t => t.slice(1, 3)), [['0101', '']]);
  assert.equal(a._findProductByBarcode(SHORT).label, 'فنجان');
  assert.equal(b._findProductByBarcode('0101').label, 'قهوه');
});

test('large numbers that Excel only shows as 6.26E+12 are read whole; leading zeros stay', () => {
  const c = importer();
  const rows = c.load([['نام کالا', 'بارکد'], ['الف', 6260123456789], ['ب', 6260123456796], ['پ', 125], ['ت', '6260123456802.0'], ['ث', '6.260123456819E+12']], { format: { B2: '0.00E+00', B3: '#,##0', B4: '00000' } });
  assert.deepEqual(rows.map(r => r.barcode), [EAN, '6260123456796', SHORT, '6260123456802', '6260123456819']);
  assert.ok(rows.every(r => !r.badBarcode));
  assert.equal(c._svcImportBadCodesHtml(rows), '');
});

test('a barcode already ruined in the file is reported, not saved, and does not merge different items', () => {
  const c = importer();
  const rows = c.load([['نام کالا', 'بارکد'], ['الف', '6.26E+12'], ['ب', '6.26E+12'], ['پ', 6260123400000], ['ت', 62601234567890123], ['ث', 6260123456789]]);
  assert.deepEqual(rows.map(r => [r.status, r.barcode, !!r.badBarcode]), [['new', '', true], ['new', '', true], ['new', '', true], ['new', '', true], ['new', EAN, false]]);
  assert.match(c._svcImportBadCodesHtml(rows), /بارکد 4 ردیف در خود فایل اکسل خراب[\s\S]*ردیف 1 «الف»: <code dir="ltr">6\.26E\+12/);
  assert.match(extract(finance, 'renderServicesImportPreview'), /_svcImportBadCodesHtml\(rows\)/);
  const csv = c.load('\ufeffنام کالا,کد کالا,بارکد\nالف,12E4,6.26E+12\nب,0012,0626012345678\nپ,5,62601234567890123456\n');
  assert.deepEqual(csv.map(r => [r.sku, r.barcode, r.badBarcode]), [['12E4', '', '6260000000000'], ['0012', '0626012345678', ''], ['5', '62601234567890123456', '']]);
  assert.equal(c._svcImportCode(6260010000004, true).bad, '');
  assert.deepEqual(plain(c._svcImportCode('6260123400000', true)), { code: '6260123400000', bad: '' }, 'a real EAN-13 may end in zeros: its check digit is right');
  assert.equal(c._svcImportCode(1000000).code, '1000000', 'a round internal code is not a ruined barcode');
});

test('importing again with a barcode column fills the same items, adds nothing, and a third time changes nothing', () => {
  const c = importer();
  c.save(c.load([['نام کالا', 'فی فروش'], ['قهوه عربیکا', 440000], ['فنجان', 120000]]));
  assert.deepEqual(c.list(), [['قهوه عربیکا', '', '', 440000], ['فنجان', '', '', 120000]]);
  const again = c.load(HOLOO);
  assert.deepEqual(again.map(r => [r.status, plain(c._svcImportFills(r))]), [['exists', { sku: true, barcode: true }], ['exists', { sku: true, barcode: true }], ['new', null]]);
  const res = c.save(again);
  assert.deepEqual([res.added, res.updated], [1, 2]);
  assert.deepEqual(c.list(), [['قهوه عربیکا', '0101001', EAN, 440000], ['فنجان', '0101002', SHORT, 120000], ['قاشق', '0101003', '', 30000]], 'prices stay unless the user asks to update them');
  assert.ok(c._db.package_types[0].updated_at, 'the other device takes this copy');
  const saves = c.saves, third = c.save(c.load(HOLOO));
  assert.deepEqual([third.added, third.updated, c.saves, c._db.package_types.length], [0, 0, saves, 3]);
  const off = importer([{ id: 1, label: 'قهوه عربیکا' }]);
  off.save(off.load(HOLOO), { fillCodes: false });
  assert.equal(off._db.package_types[0].barcode, undefined, 'the box can be turned off');
});

test('filling never replaces a code or barcode, and skips an item matched by code under another name', () => {
  const c = importer([{ id: 1, label: 'قهوه عربیکا', sku: 'K1', barcode: '999' }, { id: 2, label: 'اره', sku: '0101002' }, { id: 3, label: 'قاشق', sku: EAN }]);
  c.save(c.load([...HOLOO.slice(0, 4), [1, '', '0101001', 'قهوه عربیکا', '111', 1, 1], [2, '', '0101002', 'فنجان', '222', 1, 1], [3, '', '0101003', 'قاشق', EAN, 1, 1]]));
  assert.deepEqual(c.list().map(t => t.slice(0, 3)), [['قهوه عربیکا', 'K1', '999'], ['اره', '0101002', ''], ['قاشق', '0101003', EAN]], 'an old item whose barcode sat in the code field gets both');
});

test('the preview has a clear box and tag for filling, on by default', () => {
  assert.match(extract(finance, 'openServicesBulkImport'), /id="svc-import-fill" checked/);
  const preview = extract(finance, 'renderServicesImportPreview');
  assert.match(preview, /موجود است؛ \$\{[^}]*\} می‌گیرد/);
  assert.match(preview, /کالای موجود \$\{_svcImportFillText\(/);
  assert.match(extract(finance, 'applyServicesImport'), /opts\.fillCodes && _svcImportFills\(r\) \? \{ fill: _svcImportFills\(r\) \}/);
});

const RIVET = () => ({ id: 1, label: 'میخ پرچ', sku: '00501111', price: 3680, track_stock: true, stock_qty: 6672 });
const PACK_HEAD = ['نام کالا', 'کد کالا', 'بارکد', 'واحد', 'تعداد در بسته'];

const HESAB = ['ردیف ', 'کد انبار', 'نام انبار', 'کد گروه', ' گروه کالا', 'کد کالا', 'کد فرعی', 'نام کالا', 'موجودی ', 'بهای تمام شده', 'جمع بهای تمام شده', 'وضعیت'];
test('Hesabpardaz file: the item name is read, not the warehouse name, and codes and stock land in place', () => {
  const c = importer();
  const rows = c.load([HESAB, [1, 1000, 'مرکزي', 3, 'ابزار', 15, '', 'آچار F - 14', 0, 0, 0, true], [2, 1000, 'مرکزي', 90022, 'مصالح ساختماني ', 11, '', 'آب پاش مشکي', 16, 0, 0, true], [3, 1000, 'مرکزي', 3, 'ابزار', 7, '', 'آب پاش 8 کاره ابتکار', -5, 0, 0, true]]);
  assert.deepEqual(rows.map(r => [r.label, r.sku, r.category, r.stock, r.buy_price, r.price]), [['آچار F - 14', '15', 'ابزار', 0, 0, 0], ['آب پاش مشکی', '11', 'مصالح ساختمانی', 16, 0, 0], ['آب پاش 8 کاره ابتکار', '7', 'ابزار', -5, 0, 0]]);
});

test('name and price columns: warehouse, group, brand and row totals are never taken for them', () => {
  const c = importer();
  const map = head => c._svcImportHeaderMap(head);
  assert.equal(map(['نام لاتین', 'نام کالا', 'نام انبار']).name, 1);
  assert.equal(map(['نام برند', 'شرح کالا']).name, 1);
  assert.equal(map(['نام انبار', 'کد کالا']), null);
  for (const head of ['نام', 'نام کالا', 'نام کالا و خدمات', 'شرح', 'عنوان', 'محصول', 'Name', 'Product name']) assert.equal(map(['کد', head])?.name, 1, head);
  const m = map(['نام کالا', 'جمع بهای تمام شده', 'بهای تمام شده', 'مبلغ کل', 'فی فروش']);
  assert.deepEqual([m.buy_price, m.price], [2, 4]);
});

test('a file where most rows carry one name shows a warning; a normal list does not', () => {
  const c = importer();
  vm.runInContext(extract(finance, '_svcImportSameNameHtml'), c);
  const list = name => Array.from({ length: 40 }, (_, i) => ({ nameKey: name(i), label: name(i) }));
  assert.match(c._svcImportSameNameHtml(list(() => 'مرکزی')), /مرکزی/);
  assert.equal(c._svcImportSameNameHtml(list(i => 'کالا ' + i)), '');
  assert.equal(c._svcImportSameNameHtml(list(() => 'مرکزی').slice(0, 5)), '');
});

test('pack column: only «how many in a box» is read, not the number of boxes or a stock column', () => {
  const c = importer();
  const at = head => c._svcImportHeaderMap(['نام کالا', head]).pack_qty;
  for (const head of ['تعداد در بسته', 'تعداد در هر بسته', 'تعداد در كارتن', 'تعداد داخل جعبه', 'Pack Qty', 'qty per box']) assert.equal(at(head), 1, head);
  for (const head of ['تعداد بسته', 'تعداد', 'موجودی', 'موجودی در بسته', 'بسته', 'واحد بسته‌بندی', 'قیمت در بسته']) assert.equal(at(head), -1, head);
});

test('pack column: fills existing items without the update tick, and never the price, stock or an existing pack', () => {
  const c = importer([RIVET(), { id: 2, label: 'پیچ', sku: '7', price: 900, pack_qty: 100 }, { id: 3, label: 'نصب', item_kind: 'service', price: 5 }, { id: 4, label: 'مهره', price: 10 }]);
  const rows = c.load([PACK_HEAD, ['میخ پرچ', '00501111', '', 'عدد', '۵۰۰'], ['پیچ', '7', '', '', 250], ['نصب', '', '', '', 12], ['مهره', '', '', '', '']]);
  assert.deepEqual(rows.map(r => r.pack_qty), [500, 250, 0, 0]);
  const res = c.save(rows);
  assert.deepEqual([res.added, res.updated], [0, 1]);
  assert.deepEqual(plain(c._db.package_types).map(t => [t.price, t.pack_qty || 0, t.stock_qty ?? null]), [[3680, 500, 6672], [900, 100, null], [5, 0, null], [10, 0, null]]);
  assert.equal(c.save(c.load([PACK_HEAD, ['میخ پرچ', '00501111', '', '', 500]])).updated, 0, 'همان فایل دوباره چیزی را عوض نمی‌کند');
  c.save(c.load([PACK_HEAD, ['پیچ', '7', '', '', 250]]), { update: true, fields: { price: true } });
  assert.equal(c._db.package_types[1].pack_qty, 100, 'بدون تیک خودش عوض نمی‌شود');
  c.save(c.load([PACK_HEAD, ['پیچ', '7', '', '', 250]]), { update: true, fields: { pack_qty: true } });
  assert.equal(c._db.package_types[1].pack_qty, 250);
});

test('pack column: bad numbers are reported, 1 and empty are silent, new items keep it', () => {
  const c = importer();
  const rows = c.load([PACK_HEAD, ['الف', '1', '', '', 'پانصد'], ['ب', '2', '', '', 2.5], ['ج', '3', '', '', 1], ['د', '4', '', '', ''], ['ه', '5', '', '', 24]]);
  assert.deepEqual(rows.map(r => [r.pack_qty, r.badPack]), [[0, 'پانصد'], [0, '2.5'], [0, ''], [0, ''], [24, '']]);
  c.save(rows);
  assert.deepEqual(plain(c._db.package_types).map(t => t.pack_qty || 0), [0, 0, 0, 0, 24]);
});

test('pack sheet: no price or stock column, likely boxed goods first, no services, and it reads back unchanged', () => {
  const types = [{ id: 9, label: 'دریل', sku: '9', price: 5000000, stock_qty: 3 }, RIVET(), { id: 3, label: 'نصب', item_kind: 'service' }, { id: 4, label: 'چسب', unit: 'custom', unit_label: 'بسته', price: 1 }, { id: 5, label: 'واشر', barcode: EAN, price: 50, stock_qty: 900, pack_qty: 1000 }];
  const c = importer(types);
  const sheet = plain(c._packQtySheetRows(types));
  assert.deepEqual(sheet, [['میخ پرچ', '00501111', '', '', ''], ['واشر', '', EAN, '', 1000], ['دریل', '9', '', '', '']]);
  const back = c.load([PACK_HEAD, ...sheet]);
  assert.deepEqual(back.map(r => [r.status, r.stock, r.price, c._svcImportFills(r)]), [['exists', null, 0, null], ['exists', null, 0, null], ['exists', null, 0, null]]);
  assert.match(extract(finance, 'exportPackQtyExcel'), /\[\['نام کالا', 'کد کالا', 'بارکد', 'واحد', 'تعداد در بسته'\], \.\.\.rows\]/);
});

test('undo of an import puts the old pack back, and the text names only what is filled', () => {
  const c = importer();
  assert.equal(c._svcImportFillText([{ pack: true }]), 'تعداد در بسته');
  assert.equal(c._svcImportFillText([{ barcode: true, sku: false }, { sku: true, pack: true }]), 'بارکد، کد و تعداد در بسته');
  vm.runInContext(extract(finance, '_catalogUndoFields') + extract(finance, '_catalogUndoPatch'), c);
  const before = c._catalogUndoFields(RIVET()), pt = { ...RIVET(), pack_qty: 500 };
  assert.deepEqual(plain(c._catalogUndoPatch({ ...before, after: c._catalogUndoFields(pt) }, pt)), { pack_qty: 0 });
  assert.equal(c._catalogUndoPatch({ ...before, after: c._catalogUndoFields(pt) }, { ...pt, pack_qty: 250 }), null);
});

test('second program: items known only by barcode are not added twice', () => {
  const c = importer([{ id: 1, label: 'پیچ', barcode: EAN, import_batch: 'impa' }, { id: 2, label: 'دریل', barcode: EAN, import_batch: 'imp2-b' }]);
  const rows = c._svcImportSecondSource(c._svcImportFromRows([['نام کالا', 'بارکد'], ['دریل', EAN]]), c.PKG_TYPES);
  assert.deepEqual([rows[0].status, rows[0].existingId], ['exists', 2]);
});

test('scan: a lost or extra leading zero still finds the item, only when there is no doubt', () => {
  const c = importer();
  const list = [{ id: 1, label: 'الف', barcode: '12345678905' }, { id: 2, label: 'ب', barcode: '0055555555' }, { id: 3, label: 'پ', sku: '55555555' }, { id: 4, label: 'ت', sku: '125' }];
  const find = code => c._findProductByBarcode(code, list)?.id ?? null;
  assert.equal(find('012345678905'), 1);
  assert.equal(find('0012345678905'), 1);
  assert.equal(find('55555555'), 3, 'exact first');
  assert.equal(find('055555555'), null, 'two candidates');
  assert.equal(find('00125'), null, 'short codes must be exact');
});

// ── بارکدخوان ──
class El {
  constructor(tagName, props = {}) { Object.assign(this, { tagName, id: '', type: 'text', value: '', dataset: {}, children: [], cells: {}, attrs: {}, isConnected: true, events: 0, style: {} }, props); this.classList = { add() {}, remove() {}, toggle() {} }; }
  getAttribute(name) { return this.attrs[name] ?? null; }
  querySelector(sel) { return this.cells[sel] || null; }
  querySelectorAll() { return this.children.map(f => f.cells['[data-invoice-line="type_id"]']); }
  closest(sel) { return sel.split(', ').includes('#' + this.within) ? this : sel === 'fieldset' ? this.fieldset || null : null; }
  dispatchEvent() { this.events++; }
  focus() {}
}

function scanner(form, types, { staff = false, answers = [] } = {}) {
  const els = { [form === 'sale' ? 'np-svc-list' : 'invoice-lines']: new El('DIV') };
  const box = Object.values(els)[0];
  const log = { toasts: [], beeps: [], unknown: [], asked: [] };
  const ctx = vm.createContext({
    console, window: {}, Event: class {}, setTimeout() {}, fa: String, fmt: String, enDigits: String, _db: { package_types: types }, HW_SCAN_MAX_GAP: 0, HW_SCAN_AVG_GAP: 0,
    document: { getElementById: id => els[id] || null, querySelector: sel => (/data-type-id="(\d+)"/.test(sel) ? box.children.find(r => r.dataset.typeId === /data-type-id="(\d+)"/.exec(sel)[1]) || null : box), querySelectorAll: () => box.children.map(f => f.cells['[data-invoice-line="type_id"]']) },
    showToast: (...a) => log.toasts.push(a), _playScanBeep: ok => log.beeps.push(ok), openBarcodeScannerModal: o => log.unknown.push(o), _teamAccessSession: () => staff, _tpScanPaused: false, _barcodeDetected: (...a) => log.camera = a,
    _saleCustomerPriceTier: () => 'retail', _invoiceActivePriceTier: () => 'retail', _mainCurrency: () => 'تومان', _packageTypesList: () => types, _moneyLabel: (n, cur) => n + ' ' + cur,
    _tpDialog: async d => { log.asked.push(d); return answers.shift(); }, _invoiceText: fa => fa, updateNewPurchaseSummary() {}, refreshInvoiceTotals() {}, _closeInvoiceLookup() {}, _invoiceQuantityInput: String, filterNewPurchaseServices() {},
    setNewPurchaseServiceChecked: (id, on) => { box.children.find(r => r.dataset.typeId === String(id)).cells['.np-svc-cb'].checked = on; },
    selectInvoiceLookup: async (input, id) => { input.dataset.selected = String(id); input.value = types.find(t => t.id === id).label; },
    addInvoiceLine: () => { box.children.push(line()); box.lastElementChild = box.children.at(-1); },
  });
  vm.runInContext(['_normalizeCatalogSku', '_normalizeCatalogBarcode', '_skuKey', '_findProductBySku', '_findProductByBarcode', 'invoiceQuantityThousandths', '_npPickByBarcode', 'onNewPurchaseFilterKeydown', 'addInvoiceLineByBarcode', 'addInvoiceLineByProduct', '_flashScannedRow', '_stockParseQty', '_packQty', '_rememberPackStep', '_askPackStep', '_npScanPick', '_npRow', '_pkgTypeUnitKind', '_pkgTypeUnitLabel', '_pkgTypePrice', '_pkgTypeEffectivePrice',
    '_looksLikeBarcode', '_scanQuickAddFor', '_openUnknownBarcode', '_hwScanForm', '_hwScanField', '_hwScanChar', '_hwScanKeydown', '_hwScanRestore', '_hwScanSubmit'].map(n => extract(app, n)).join('\n')
    + '\nvar _packAsking = false, _hwScan = null; ' + app.match(/^const HW_SCAN_MAX_GAP = \d+/m)[0].replace('const ', '') + '; ' + app.match(/^const HW_SCAN_AVG_GAP = \d+/m)[0].replace('const ', ''), ctx);
  function line() {
    const fieldset = new El('FIELDSET');
    const input = new El('INPUT', { dataset: { invoiceLookup: 'product', selected: '' }, within: 'invoice-lines', fieldset });
    fieldset.cells = { '[data-invoice-line="type_id"]': input, '[data-invoice-line="quantity"]': new El('INPUT', { value: '1', attrs: { inputmode: 'decimal' }, within: 'invoice-lines', fieldset }) };
    return fieldset;
  }
  if (form === 'sale') box.children = types.map(t => new El('DIV', { dataset: { typeId: String(t.id) }, cells: { '.np-svc-cb': { checked: false }, '.np-svc-qty': new El('INPUT', { value: '1', attrs: { inputmode: 'numeric' }, within: 'np-svc-list' }) } }));
  else ctx.addInvoiceLine();
  let clock = 1000;
  // مثل مرورگر: نویسه بعد از keydown در کادر می‌نشیند و رویداد input انتخاب قبلی کالا را پاک می‌کند.
  ctx.type = async (text, { target = new El('BODY'), gap = 12, end = 'Enter', code } = {}) => {
    clock += 5000;
    let blocked = false;
    for (const key of [...text, end]) {
      clock += gap;
      blocked = false;
      ctx._hwScanKeydown({ key, code: code?.(key) || '', target, timeStamp: clock, preventDefault() { blocked = true; }, stopImmediatePropagation() {} });
      if (key.length === 1 && 'value' in target && target.tagName !== 'BODY') { target.value += key; if (target.dataset.selected) target.dataset.selected = ''; ctx.onType?.(); }
    }
    await new Promise(resolve => setImmediate(resolve));
    return blocked;
  };
  return Object.assign(ctx, { els, box, log,
    cart: () => box.children.filter(r => r.cells['.np-svc-cb']?.checked).map(r => [r.dataset.typeId, r.cells['.np-svc-qty'].value]),
    lines: () => box.children.map(f => [f.cells['[data-invoice-line="type_id"]'].dataset.selected, f.cells['[data-invoice-line="quantity"]'].value]) });
}
const GOODS = () => [{ id: 1, label: 'قهوه', sku: '0101001', barcode: EAN }, { id: 2, label: 'فنجان', barcode: SHORT }];

test('new sale: USB scans add the item with no field focused, then +1, with a beep', async () => {
  const c = scanner('sale', GOODS());
  assert.equal(await c.type(EAN), true, 'Enter must not press the focused button');
  assert.deepEqual(c.cart(), [['1', '1']]);
  await c.type('۶۲۶۰۱۲۳۴۵۶۷۸۹');
  await c.type(SHORT, { target: new El('BUTTON', { type: 'button' }), end: 'Tab' });
  await c.type('0101001');
  assert.deepEqual(c.cart(), [['1', '3'], ['2', '1']]);
  assert.deepEqual(c.log.beeps, [true, true, true, true]);
  assert.match(c.log.toasts.at(-1)[0], /قهوه × 3/);
});

test('new sale: a scan inside the quantity box restores the quantity; notes and other text boxes are left alone', async () => {
  const c = scanner('sale', GOODS());
  await c.type(EAN);
  const qty = c.box.children[0].cells['.np-svc-qty'];
  qty.value = '4';
  await c.type(SHORT, { target: qty });
  assert.deepEqual(c.cart(), [['1', '4'], ['2', '1']]);
  assert.equal(qty.events, 1);
  for (const target of [new El('TEXTAREA', { id: 'np-note' }), new El('INPUT', { id: 'np-qstu-name' }), new El('INPUT', { id: 'np-cheque-sayad_id', attrs: { inputmode: 'numeric' } })]) {
    assert.equal(await c.type(EAN, { target }), false, target.id);
    assert.equal(target.value, EAN);
  }
  assert.deepEqual(c.cart(), [['1', '4'], ['2', '1']]);
});

test('new sale: the form opens with the cursor in the customer box; a scan there adds the item and keeps the customer', async () => {
  const c = scanner('sale', GOODS());
  Object.assign(c.els, { 'np-student-id': { value: '12' }, 'np-student-clear': { hidden: false }, 'np-student-results': { hidden: true } });
  const search = new El('INPUT', { id: 'np-student-search', value: 'علی رضایی' });
  search.dispatchEvent = () => assert.fail('restoring must not search again');
  c.onType = () => { c.els['np-student-id'].value = ''; c.els['np-student-clear'].hidden = true; c.els['np-student-results'].hidden = false; };
  await c.type(EAN, { target: search });
  assert.deepEqual([c.cart(), search.value, c.els['np-student-id'].value, c.els['np-student-clear'].hidden, c.els['np-student-results'].hidden], [[['1', '1']], 'علی رضایی', '12', false, true]);
  c.window._npAutoPayFull = true;
  c.onType = () => { c.window._npAutoPayFull = false; };
  const paid = new El('INPUT', { id: 'np-current', value: '450,000' });
  await c.type(EAN, { target: paid });
  assert.deepEqual([c.cart(), paid.value, c.window._npAutoPayFull], [[['1', '2']], '450,000', true], 'the paid amount is not ruined');
});

test('a person typing is never taken for a scanner', async () => {
  const c = scanner('sale', GOODS());
  const qty = c.box.children[0].cells['.np-svc-qty'];
  assert.equal(await c.type('125', { target: qty, gap: 90 }), false);
  assert.equal(await c.type(EAN, { gap: 200 }), false);
  assert.equal(await c.type('12'), false);
  assert.deepEqual([c.cart(), c.log.beeps], [[], []]);
});

test('new sale: the search box works for a scanner and for a code typed by hand', async () => {
  const c = scanner('sale', GOODS());
  const box = new El('INPUT', { id: 'np-svc-filter', value: 'قه' });
  await c.type(EAN, { target: box });
  assert.deepEqual([c.cart(), box.value], [[['1', '1']], ''], 'text left in the box does not spoil the code');
  const press = value => { const ev = { key: 'Enter', target: { value }, prevented: false, preventDefault() { this.prevented = true; } }; c.onNewPurchaseFilterKeydown(ev); return ev; };
  assert.equal(press(EAN).target.value, '');
  assert.deepEqual(c.cart(), [['1', '2']]);
  assert.equal(press('قهوه').prevented, false);
  press('6260000000999');
  assert.equal(c.log.unknown.length, 1);
});

test('a Persian keyboard layout does not break codes with letters', async () => {
  const c = scanner('sale', [{ id: 1, label: 'پیچ', sku: 'K-12' }]);
  await c.type('ن-۱۲', { code: key => ({ ن: 'KeyK', '-': 'Minus' })[key] || '' });
  assert.deepEqual(c.cart(), [['1', '1']]);
});

test('invoice: scans fill the empty row, then +1, then a new row, with no question', async () => {
  const c = scanner('invoice', GOODS());
  await c.type(EAN);
  assert.deepEqual(c.lines(), [['1', '1']]);
  await c.type(EAN);
  await c.type(SHORT);
  assert.deepEqual(c.lines(), [['1', '2'], ['2', '1']]);
  // نشانگر داخل نام کالای همان ردیف مانده: ردیف قبلی باید دست‌نخورده بماند
  const first = c.box.children[0].cells['[data-invoice-line="type_id"]'];
  await c.type(SHORT, { target: first });
  assert.deepEqual([c.lines(), first.value], [[['1', '2'], ['2', '2']], 'قهوه']);
  const qty = c.box.children[0].cells['[data-invoice-line="quantity"]'];
  await c.type(EAN, { target: qty });
  assert.deepEqual(c.lines(), [['1', '3'], ['2', '2']]);
  const customer = new El('INPUT', { id: 'invoice-customer', value: 'سارا', dataset: { invoiceLookup: 'customer', selected: '7' } });
  await c.type(EAN, { target: customer });
  assert.deepEqual([c.lines()[0], customer.value, customer.dataset.selected], [['1', '4'], 'سارا', '7']);
});

test('invoice: a code typed in the product box uses the same path, and a full invoice keeps its last row', async () => {
  assert.match(extract(app, '_bindInvoiceLookups'), /if \(byCode\) \{ event\.preventDefault\(\); void _pickInvoiceLookupByCode\(input, byCode\); return; \}/);
  assert.match(extract(app, '_pickInvoiceLookupByCode'), /closest\('#sp-items'\)\) return selectInvoiceLookup\(input, pt\.id, true\);[\s\S]*addInvoiceLineByProduct\(pt\)/);
  const c = scanner('invoice', GOODS());
  await c.type(EAN);
  c.addInvoiceLine = () => {};
  await c.type(SHORT);
  assert.deepEqual([c.lines(), c.log.beeps], [[['1', '1']], [true, false]]);
});

const BOX = () => [{ id: 1, label: 'میخ پرچ', sku: '00501111', price: 3680, pack_qty: 500 }, { id: 2, label: 'فنجان', barcode: SHORT }];

test('a label on a box of 500: the scan asks once per form, then repeats the same choice', async () => {
  for (const form of ['sale', 'invoice']) {
    const c = scanner(form, BOX(), { answers: ['pack'] });
    const rows = () => (form === 'sale' ? c.cart() : c.lines());
    await c.type('00501111');
    assert.deepEqual(rows(), [['1', '500']], form);
    assert.match(c.log.asked[0].message, /هر بسته 500 عدد است/);
    assert.deepEqual(plain(c.log.asked[0].buttons.map(b => b.value)), ['pack', 'one', 'cancel']);
    assert.match(c.log.asked[0].buttons[0].label, /1840000 تومان/);
    assert.match(c.log.asked[0].buttons[1].label, /3680 تومان/);
    await c.type('00501111');
    await c.type(SHORT);
    assert.deepEqual([rows(), c.log.asked.length], [[['1', '1000'], ['2', '1']], 1], form);
  }
});

test('one piece, or no answer: one is added, or nothing and no beep', async () => {
  for (const form of ['sale', 'invoice']) {
    const one = scanner(form, BOX(), { answers: ['one'] });
    await one.type('00501111');
    await one.type('00501111');
    assert.deepEqual([form === 'sale' ? one.cart() : one.lines(), one.log.asked.length], [[['1', '2']], 1]);
    const none = scanner(form, BOX(), { answers: ['cancel'] });
    await none.type('00501111');
    assert.deepEqual([form === 'sale' ? none.cart() : none.lines(), none.log.beeps, none.log.unknown.length], [form === 'sale' ? [] : [['', '1']], [], 0]);
  }
});

test('unknown barcode: a clear message and a quick form with the code; staff only get the message', async () => {
  for (const form of ['sale', 'invoice']) {
    const c = scanner(form, GOODS());
    await c.type('6260000000999');
    assert.match(c.log.toasts[0][0], /پیدا نشد: 6260000000999/);
    assert.deepEqual([c.log.unknown[0].unknownCode, typeof c.log.unknown[0].onQuickAdd, c.log.beeps], ['6260000000999', 'function', [false]]);
    assert.deepEqual(form === 'sale' ? c.cart() : c.lines(), form === 'sale' ? [] : [['', '1']], 'the open form is untouched');
    const staff = scanner(form, GOODS(), { staff: true });
    await staff.type('6260000000999');
    assert.deepEqual([staff.log.unknown.length, staff.log.toasts.length], [0, 1]);
  }
});

test('while a question is open, the Enter of a scanner does not answer it; an open quick form is not overwritten', async () => {
  const c = scanner('invoice', GOODS());
  c.els['tp-dialog-root'] = { children: [1] };
  assert.equal(await c.type(EAN), true);
  assert.deepEqual([c.lines(), c.log.beeps], [[['', '1']], [false]]);
  delete c.els['tp-dialog-root'];
  c.els['tp-scan-overlay'] = {};
  c._tpScanPaused = true;
  const name = new El('INPUT', { id: 'tp-scan-qa-name', value: 'چای' });
  await c.type(EAN, { target: name });
  assert.deepEqual([name.value, c.log.camera], ['چای', undefined]);
  c._tpScanPaused = false;
  await c.type(EAN);
  assert.deepEqual(c.log.camera, [EAN, true], 'with the camera window open the scan goes to it');
});

test('quick add: a new item keeps the barcode; an existing name only gets the barcode, never a new price', async () => {
  const c = importer([{ id: 1, label: 'قهوه', sku: 'K1', price: 900 }, { id: 2, label: 'چای', barcode: '777777777', price: 5 }]);
  const toasts = [];
  Object.assign(c, { window: { api: c.api }, allPkgTypes: [], _mainCurrency: () => 'تومان', showToast: (...a) => toasts.push(a), PKG_TYPES: c._db.package_types });
  vm.runInContext(['_packageTypesList', '_createScannedProduct'].map(n => extract(app, n)).join('\n'), c);
  const made = await c._createScannedProduct(EAN, 'نبات', 700);
  assert.deepEqual([made.label, made.barcode, made.price, made.item_kind], ['نبات', EAN, 700, 'product']);
  assert.equal((await c._createScannedProduct('6260000000999', 'قهوه', 0)).id, 1);
  assert.deepEqual(c.list().slice(0, 1), [['قهوه', 'K1', '6260000000999', 900]]);
  assert.equal(await c._createScannedProduct('888888888', 'چای', 0), null);
  assert.deepEqual([c.list()[1][2], c._db.package_types.length], ['777777777', 3]);
});
