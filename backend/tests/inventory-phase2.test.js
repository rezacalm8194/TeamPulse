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
const css = read('app.css');
const json = value => JSON.stringify(value);

function extract(source, name) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `missing ${name}`);
  let i = source.indexOf(') {', start) + 2; // بدنه، نه «opts = {}» در پارامترها
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error('unclosed ' + name);
}

const STOCK = ['_stockQty', '_pkgTypeStockPatch', '_applyPkgTypeStockPatch', '_stockStatus', '_stockSummary', '_stockMoveId', '_stockToday',
  '_recordStockMove', '_stockParseQty', '_stockHint', '_stockHintHtml', '_stockImportOpening', '_importUsedTypeIds',
  '_catalogImportUndoPlan', '_partyPhoneHead', '_partyImportPhone', '_partyImportHeaderMap', '_partyImportRole', '_importCellText', '_importCleanName', '_partyImportReportRole', '_partyImportSide', '_partyImportMoney', '_partyImportAmount', '_partyImportFromRows', '_partyImportTotals'];

function stockContext(db) {
  const ctx = vm.createContext({ _db: db, fa: String, escapeHtml: String, _formatJalali: (...a) => a.join('/'), _todayJalali: () => [1405, 9, 29],
    _pkgTypeUnitLabel: pt => (pt?.unit === 'kg' ? 'کیلو' : 'عدد') });
  vm.runInContext(app.match(/^const STOCK_MOVE_REASONS = .+$/m)[0] + '\n' + STOCK.map(n => extract(app, n)).join('\n'), ctx);
  return ctx;
}

function importContext(existing = []) {
  const ctx = vm.createContext({ PKG_TYPES: existing });
  for (const n of ['_serviceLabelKey', '_serviceMergeKey', '_normalizeCatalogSku', '_normalizeCatalogBarcode', '_catalogCodeIndex', '_stockParseQty', '_packQty', '_applyPkgTypePack', '_applyPkgTypeBarcode', '_pkgTypeSku', '_pkgTypeItemKind']) vm.runInContext(extract(app, n), ctx);
  for (const n of ['_svcImportNumber', '_svcImportUnit', '_svcImportHeadText', '_svcImportHeaderMap', '_svcImportHeaderIndex', '_svcImportCode', '_svcImportResolveCategory', '_svcImportFromRows', '_importMapSet']) vm.runInContext(extract(finance, n), ctx);
  return ctx;
}

test('phase2: Holoo / Mahak / Sepidar headers are detected automatically', () => {
  const ctx = importContext([{ id: 5, label: 'ماگ', sku: 'M-1' }]);
  const header = ['ردیف', 'کد کالا', 'نام کالا', 'گروه اصلی', 'واحد سنجش', 'موجودی', 'فی خرید', 'فی فروش', 'حداقل موجودی', 'ارزش موجودی'];
  const map = ctx._svcImportHeaderMap(header);
  assert.equal(json(map), json({ name: 2, price: 7, partner_price: -1, unit: 4, kind: -1, sku: 1, barcode: -1, category: 3, subcategory: -1, stock: 5, min_stock: 8, buy_price: 6, pack_qty: -1 }));
  const alt = ctx._svcImportHeaderMap(['شرح کالا', 'بارکد', 'قیمت مصرف‌کننده', 'بهای تمام شده', 'موجودی انبار', 'نقطه سفارش', 'دسته', 'قیمت فروش ۱']);
  assert.equal(json([alt.name, alt.barcode, alt.price, alt.buy_price, alt.stock, alt.min_stock, alt.category, alt.sku]), json([0, 1, 2, 3, 4, 5, 6, -1]));
  const rows = ctx._svcImportFromRows([header,
    [1, 'M-1', 'ماگ سرامیکی', 'لوازم', 'عدد', '۴۰', '210,000', '350,000', 10, 99],
    [2, 'Q-9', 'قهوه', 'نوشیدنی', 'کیلو', '۱۲٫۵', 950000, 1200000, '', ''],
    [3, '', 'کوچینگ', 'خدمات', '', '', '', 75000000, '', ''],
  ]);
  assert.equal(rows[0].status, 'exists');
  assert.equal(rows[0].matchedBy, 'sku');
  assert.equal(json([rows[0].stock, rows[0].min_stock, rows[0].buy_price, rows[0].price, rows[0].category]), json([40, 10, 210000, 350000, 'لوازم']));
  assert.equal(json([rows[1].stock, rows[1].unit, rows[1].min_stock]), json([12.5, 'kg', null]));
  assert.equal(rows[2].stock, null); // خدمت بدون موجودی
});

test('phase2: manual column mapping overrides the automatic guess', () => {
  const ctx = importContext();
  const raw = [['عنوان', 'ستون عجیب', 'X'], ['شامپو', '۷', '120000']];
  let rows = ctx._svcImportFromRows(raw);
  assert.equal(rows[0].stock, null);
  const map = ctx._importMapSet(ctx._svcImportHeaderMap(raw[0]), 1, 'stock');
  const map2 = ctx._importMapSet(map, 2, 'price');
  rows = ctx._svcImportFromRows(raw, map2);
  assert.equal(json([rows[0].label, rows[0].stock, rows[0].price]), json(['شامپو', 7, 120000]));
  // یک ستون فقط به یک فیلد وصل می‌شود
  const moved = ctx._importMapSet(map2, 2, 'stock');
  assert.equal(json([moved.stock, moved.price]), json([2, -1]));
});

test('phase2: opening stock via excel import is idempotent and undo is clean', () => {
  const db = { package_types: [{ id: 1, label: 'ماگ', import_batch: 'imp1' }, { id: 2, label: 'شامپو' }, { id: 3, label: 'قهوه' }], stock_moves: [], packages: [], purchases: [], invoices: [] };
  const ctx = stockContext(db);
  db.package_types.forEach(pt => ctx._applyPkgTypeStockPatch(pt, { track_stock: true }));
  const m1 = ctx._stockImportOpening(1, 40, 'imp1');
  assert.equal(json([m1.reason, m1.ref_type, m1.ref_id, m1.delta]), json(['opening', 'excel_import', 'imp1', 40]));
  assert.match(m1.note, /موجودی اول دوره \(ورود از اکسل\)/);
  assert.equal(ctx._stockImportOpening(1, 40, 'imp1'), null);       // همان فایل دوباره
  assert.equal(ctx._stockImportOpening(1, 40, 'imp2'), null);       // ورود دوباره در batch دیگر هم جمع نمی‌شود
  assert.equal(db.package_types[0].stock_qty, 40);
  ctx._stockImportOpening(2, 5, 'imp1');
  ctx._recordStockMove(3, 9, { reason: 'opening' });                // گردش دستی پیش از ورود
  const adj = ctx._stockImportOpening(3, 12, 'imp1');
  assert.equal(json([adj.reason, adj.delta]), json(['adjust', 3]));

  // شامپو بعد از ورود فروش رفته؛ باید بماند ولی حرکت ورود برگردد
  db.packages.push({ id: 9, type_id: 2, quantity: 1 });
  const plan = ctx._catalogImportUndoPlan(db, { id: 'imp1', trackEnabled: [1, 2, 3] });
  assert.equal(plan.moveIds.length, 3);
  assert.equal(json(plan.deleteTypeIds), json([1]));                 // کالای ساخته‌شده و استفاده‌نشده حذف می‌شود
  assert.equal(json(plan.keptTypeIds), json([]));
  assert.ok(plan.untrackIds.includes(3) === false, 'item with a manual move keeps tracking');
  assert.ok(!plan.untrackIds.includes(2), 'sold item keeps tracking');
  assert.equal(json(plan.revert.map(r => r.delta).sort((a, b) => a - b)), json([-40, -5, -3]));
  const other = ctx._catalogImportUndoPlan(db, { id: 'imp-x', trackEnabled: [] });
  assert.equal(other.moveIds.length + other.deleteTypeIds.length, 0);
});

test('phase2: party import parses Holoo balances and shows control totals', () => {
  const ctx = stockContext({});
  const existing = [{ id: 7, name: 'رضا', lname: 'کریمی', phone: '0912 111 2233' }];
  const rows = ctx._partyImportFromRows([
    ['کد', 'طرف حساب', 'تلفن', 'گروه', 'مانده بدهکار', 'مانده بستانکار'],
    [1, 'علی رضایی', '09120000000', 'مشتری', '2,500,000', ''],
    [2, 'پخش نوین', '021-5555', 'فروشنده', '', '18000000'],
    [3, 'رضا کریمی', '+98 912 111 2233', '', '', '۴۰۰٬۰۰۰'],
    [4, 'علی رضایی', '09120000000', '', 100, ''],
    [5, '', '', '', 50, ''],
    [6, 'تعاونی', '', 'مشتری و تامین کننده', 300, 1000],
  ], { existing, defaultRole: 'client' });
  assert.equal(json(rows.map(r => r.status)), json(['new', 'new', 'exists', 'dup', 'invalid', 'new']));
  assert.equal(json(rows.map(r => r.role)), json(['client', 'supplier', 'client', 'client', 'client', 'both']));
  assert.equal(rows[2].existingId, 7);
  assert.equal(json([rows[0].debit, rows[1].credit, rows[2].credit, rows[5].debit, rows[5].credit]), json([2500000, 18000000, 400000, 0, 700]));
  const t = ctx._partyImportTotals(rows);
  assert.equal(json([t.count, t.newCount, t.existing, t.skipped]), json([4, 3, 1, 2]));
  assert.equal(json([t.debit, t.credit, t.net, t.debtors, t.creditors]), json([2500000, 18400700, 2500000 - 18400700, 1, 3]));
  const signed = ctx._partyImportFromRows([['نام', 'موبایل', 'مانده'], ['سارا', '09121112222', '-50000']], { defaultRole: 'supplier' });
  assert.equal(json([signed[0].credit, signed[0].debit, signed[0].role]), json([50000, 0, 'supplier']));
});

test('phase2: stock hint shows only for tracked items, with level by stock and requested qty', () => {
  const ctx = stockContext({});
  const service = { id: 1, label: 'مشاوره' };
  const ok = { id: 2, label: 'ماگ', track_stock: true, stock_qty: 12, min_stock: 5 };
  const low = { id: 3, label: 'قهوه', unit: 'kg', track_stock: true, stock_qty: 2, min_stock: 5 };
  const out = { id: 4, label: 'شامپو', track_stock: true, stock_qty: 0 };
  assert.equal(ctx._stockHint(service, 3), null);
  assert.equal(ctx._stockHintHtml(service), '');
  assert.equal(ctx._stockHintHtml(null), '');
  assert.equal(json(ctx._stockHint(ok, 1)), json({ level: 'ok', text: '📦 موجودی: 12 عدد' }));
  assert.equal(json(ctx._stockHint(low)), json({ level: 'low', text: '⚠️ موجودی: 2 کیلو' }));
  assert.equal(ctx._stockHint(out).level, 'out');
  assert.equal(json(ctx._stockHint(ok, '۱۵')), json({ level: 'out', text: '❌ موجودی کافی نیست (مانده: 12)' }));
  assert.equal(ctx._stockHint(low, '1.5').level, 'low');
  assert.match(ctx._stockHintHtml(ok), /class="stock-hint is-ok"/);
});

test('phase2: wiring — form hints, export/template columns, wizard entries, undo, mobile CSS', () => {
  assert.match(app, /stock: customers \|\| typeof _stockHintHtml !== 'function' \? '' : _stockHintHtml\(row\)/);
  assert.match(app, /<div class="invoice-line-stock"/);
  assert.match(app, /_renderInvoiceStockHints\(draft, fieldsets\);/);
  assert.match(app, /class="np-svc-stock"/);
  assert.match(app, /return _P\(\{ok:true,added,updated,skipped,ids\}\);/);
  assert.match(app, /openMigrationWizardModal\(\)">🚀 انتقال از نرم‌افزار قبلی/);
  assert.match(app, /'openMigrationWizardModal', 'openPartyImportModal', 'undoLastMigrationImport'/);
  assert.match(finance, /'نام', 'قیمت', 'قیمت همکاری', 'واحد', 'نوع', 'دسته‌بندی', 'کد', \.\.\.\(hasBarcodes \? \['بارکد'\] : \[\]\), 'موجودی', 'حداقل موجودی'/);
  assert.match(finance, /'نام', 'کد کالا', 'بارکد', 'دسته‌بندی', 'واحد', 'قیمت فروش', 'قیمت همکاری', 'قیمت خرید', 'موجودی', 'حداقل موجودی'/);
  assert.match(finance, /ثبت موجودی اول دوره و روشن کردن پیگیری موجودی/);
  assert.match(finance, /id="svc-import-allow-zero"/);
  assert.match(finance, /گزارشات ← انبار ← موجودی کالا/);
  assert.match(finance, /function undoLastMigrationImport\(/);
  assert.match(finance, /type_label: 'مانده اول دوره', opening_balance: true/);
  assert.match(suppliers, /openMigrationWizardModal\(\)">🚀 انتقال از نرم‌افزار قبلی/);
  const block = css.slice(css.indexOf('/* ── انبار فاز ۲'));
  assert.ok(block.length > 200);
  assert.doesNotMatch(block, /(?:padding|margin)-(?:left|right)\b|\b(?:left|right)\s*:/);
  assert.match(block, /@media \(max-width: 768px\)/);
});

test('phase2: Holoo export with both کد کالا and بارکد keeps each in its own field', () => {
  const ctx = importContext();
  const rows = [
    ['کد کالا', 'نام کالا', 'بارکد', 'قیمت فروش'],
    ['1001', 'قهوه اسپرسو', '6260123456789', '450000'],
    ['1002', 'فنجان سرامیکی', '', '120000'],
  ];
  const map = ctx._svcImportHeaderMap(rows[0]);
  assert.equal(map.sku, 0);
  assert.equal(map.barcode, 2);
  const parsed = ctx._svcImportFromRows(rows);
  assert.equal(parsed[0].sku, '1001');
  assert.equal(parsed[0].barcode, '6260123456789');
  assert.equal(parsed[1].sku, '1002');
  assert.equal(parsed[1].barcode, '');
});

test('phase2: sequential multi-warehouse Holoo import preserves non-zero stock when second file has 0 (unless allowed)', () => {
  const db = {
    package_types: [{ id: 1, label: 'لولا دو پارچه سفید 14', sku: '00301123', track_stock: true, stock_qty: 82 }],
    stock_moves: [{ id: 'sm1', type_id: 1, ref_type: 'excel_import', ref_id: 'imp1', delta: 82 }],
  };
  const ctx = stockContext(db);
  ctx._importSourceOf = id => (String(id || '').startsWith('imp2-') ? '2' : '1');
  vm.runInContext(
    extract(finance, '_svcImportSkipZeroStockOverwrite') + '\n' + extract(finance, '_applyImportOpeningStock'),
    ctx
  );

  // ورود انبار دوم (انبار مفتول) که همین کالا را با موجودی ۰ دارد: موجودی ۸۲ باید حفظ شود
  const kept = ctx._applyImportOpeningStock([{ id: 1, row: { stock: 0, min_stock: null } }], 'imp2');
  assert.equal(kept.moves, 0);
  assert.equal(kept.skippedZero, 1);
  assert.equal(db.package_types[0].stock_qty, 82);

  // اگر کاربر تیک «صفر کردن موجودیِ کالاهایی که قبلاً موجودی داشته‌اند» را بزند، صفر می‌شود
  const zeroed = ctx._applyImportOpeningStock([{ id: 1, row: { stock: 0, min_stock: null } }], 'imp3', { allowZeroOverwrite: true });
  assert.equal(zeroed.moves, 1);
  assert.equal(zeroed.skippedZero, 0);
  assert.equal(db.package_types[0].stock_qty, 0);
});

test('phase2: party import supports staff role, both (client+supplier), undo of imported staff, and multi-select bulk role UI', () => {
  const db = { students: [], staff: [], packages: [], purchases: [], wallet_tx: [], staff_payments: [], staff_adjustments: [], staff_reminders: [] };
  const ctx = stockContext(db);
  ctx._tpPhoneCanonical = v => String(v || '').replace(/\D/g, '');
  ctx._newStudentRow = (p, id, now) => ({ id, ...p, created_at: now, updated_at: now });
  ctx._partyRoles = s => ({ is_client: s?.is_client !== false, is_supplier: !!s?.is_supplier });
  ctx._idAllocator = () => { let n = 1; return () => n++; };
  ctx._importSourceOf = () => '1';
  ctx._recordDeletedItems = () => {};
  ctx.fmt = n => Number(n).toLocaleString('en-US');
  vm.runInContext([
    extract(finance, '_partyImportBusyIds'),
    extract(finance, '_partyImportUndo'),
    extract(finance, '_partyImportCommit'),
  ].join('\n'), ctx);

  const rows = ctx._partyImportFromRows([
    ['نام', 'موبایل', 'نقش', 'مانده بدهکار', 'مانده بستانکار'],
    ['سارا احمدی', '09121110001', 'پرسنل', '', '5000000'],
    ['شرکت پارس', '09121110002', 'مشتری و تامین کننده', '2000000', ''],
  ], { defaultRole: 'client' });
  assert.equal(rows[0].role, 'staff');
  assert.equal(rows[1].role, 'both');

  const totals = ctx._partyImportTotals(rows);
  assert.equal(totals.staff, 1);
  assert.equal(totals.both, 1);
  assert.equal(totals.debit, 2000000);
  assert.equal(totals.credit, 0); // مانده پرسنل در جمع بدهکار/بستانکار مشتری-تامین‌کننده قاطی نمی‌شود

  const enqueued = [];
  const res = ctx._partyImportCommit(rows, {
    date: '1405/10/06',
    note: 'ورود از اکسل',
    batchId: 'pimp-test',
    currency: 'تومان',
    enqueue: (c, list) => enqueued.push([c, list.length]),
  });
  assert.equal(res.staff, 1);
  assert.equal(db.staff.length, 1);
  assert.equal(db.staff[0].name, 'سارا احمدی');
  assert.match(db.staff[0].note, /5,000,000 تومان بستانکار/);
  assert.equal(db.students.length, 1);
  assert.equal(db.students[0].is_client, true);
  assert.equal(db.students[0].is_supplier, true);

  // برگرداندن ورود باید هم مشتری/تامین‌کننده و هم پرسنل همین ورود را پاک کند
  const undone = ctx._partyImportUndo(db, { id: 'pimp-test' }, () => {});
  assert.equal(db.staff.length, 0);
  assert.equal(db.students.length, 0);
  assert.ok(undone.removed >= 2);

  // سیم‌کشی انتخاب چندتایی و نقش گروهی
  assert.match(finance, /function _importToggleSelect\(/);
  assert.match(finance, /function _importToggleSelectAll\(/);
  assert.match(finance, /function _importBulkSelectedType\(/);
  assert.match(finance, /class="import-sel-all"/);
  assert.match(finance, /\['staff', '🧑‍💼 پرسنل'\]/);
  assert.match(css, /\.import-bulk\.is-selected/);
});
