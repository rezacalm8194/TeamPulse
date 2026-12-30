// مرحله ۱ انتقال از نرم‌افزار دیگر: واحد پول، عنوان بالای گزارش، چک و مانده با هم، برگرداندن
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const extra = read('app-extra.js');
const fn = (src, name) => {
  const m = new RegExp(`^(?:async )?function ${name}\\(`, 'm').exec(src);
  assert.ok(m, name);
  return src.slice(m.index, src.indexOf('\n}\n', m.index) + 3);
};
const plain = v => JSON.parse(JSON.stringify(v));

function load() {
  let seq = 100;
  const ctx = vm.createContext({
    fa: String, fmt: String, PKG_TYPES: [], console, Date, IMPORT_UNDO_MS: 3 * 86400000,
    enDigits: v => String(v).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),
    _financeImportDate: v => String(v), _nextId: () => seq++, _tpPhoneCanonical: String, _recordDeletedItems: () => {}, _serviceMergeKey: v => String(v).trim(), _pkgTypeSku: v => String(v ?? '').trim(),
    _pkgTypePrice: v => Number(v) || 0, _svcImportUnit: () => ({ unit: '', unit_label: '' }),
  });
  vm.runInContext([
    ...['_normalizeCatalogSku', '_normalizeCatalogBarcode', '_catalogCodeIndex', '_stockParseQty', '_packQty', '_applyPkgTypePack', '_stockParseQty', '_importCellText', '_importIsTotalRow', '_importCleanName', '_importIsFooterRow', '_partyImportReportRole', '_partyImportMergeDups', '_importMoneyHint', '_importPickTable', '_partyPhoneHead', '_partyImportPhone', '_partyImportHeaderMap', '_partyImportRole',
      '_partyRoles', '_newStudentRow', '_idAllocator', '_partyImportGuess', '_partyImportMoney', '_partyImportSide', '_partyImportAmount', '_partyImportFromRows', '_partyImportTotals'].map(n => fn(app, n)),
    ...['_svcImportNumber', '_svcImportHeadText', '_svcImportHeaderMap', '_svcImportHeaderIndex', '_svcImportCode', '_svcImportFromRows', '_svcImportMergeDups', '_importSourceOf', '_importNamesAlike', '_svcImportSecondSource', '_applyImportOpeningStock', '_svcImportGuessMoney', '_catalogUndoFields', '_catalogUndoPatch', '_partyImportBusyIds', '_partyImportCommit', '_partyImportUndo', '_svcImportClassify'].map(n => fn(finance, n)),
    ...['_financeImportChequeOffsets', '_financeImportBuildChequeRecords', '_financeImportHandoffExpense', '_financeImportCommit', '_financeImportUndo', '_financeImportTouched',
      '_financeImportDigits', '_financeImportText', '_financeImportNameKey', '_financeImportMatchColumns', '_financeImportChequeColumns', '_financeImportChequeClosed', '_financeImportChequeDirection', '_financeImportChequeTitleDirection', '_financeImportChequeRows', '_financeImportStudentLookup', '_financeImportBalanceRole', '_financeImportSignedBalance', '_financeImportAmount', '_financeImportBalanceRows'].map(n => fn(extra, n)),
    extra.slice(extra.indexOf('const FINANCE_CHEQUE_IMPORT_FIELDS'), extra.indexOf('const FINANCE_BALANCE_IMPORT_FIELDS')),
  ].join('\n'), ctx);
  return ctx;
}

const REPORT = [
  ['فروشگاه نمونه', '', '', '', ''],
  ['گزارش مانده حساب اشخاص (مبالغ به ریال)', '', '', '', ''],
  ['', '', '', '', ''],
  ['ردیف', 'نام طرف حساب', 'تلفن', 'مانده', 'تشخیص'],
  [1, 'علی رضایی', '09120000001', 25000000, 'بد'],
  [2, 'پخش نوین', '02100000000', 180000000, 'بس'],
  ['ردیف', 'نام طرف حساب', 'تلفن', 'مانده', 'تشخیص'],
  [3, 'سارا', '09120000003', '۱٬۰۰۰٬۰۰۰', 'بدهکار'],
  ['', 'جمع کل', '', 206000000, ''],
];

test('a report with a title, a second sheet, page headings and a total row is read as people only', () => {
  const c = load();
  const t = c._importPickTable([{ name: 'راهنما', rows: [['راهنما'], ['متن آزاد']] }, { name: 'مانده', rows: REPORT }], c._partyImportHeaderMap);
  assert.deepEqual([t.index, t.rows.length, t.skipped, t.hint], [1, 4, 2, 'rial']);
  const rows = plain(c._partyImportFromRows(t.rows, { rial: true }));
  assert.deepEqual(rows.map(r => [r.name, r.debit, r.credit]), [['علی رضایی', 2500000, 0], ['پخش نوین', 0, 18000000], ['سارا', 100000, 0]]);
  // فایل بدون عنوان شناخته‌شده مثل قبل دست‌نخورده می‌ماند
  assert.equal(c._importPickTable([{ name: '', rows: [['علی', '0912'], ['سارا', '0913']] }], c._partyImportHeaderMap).rows.length, 2);
  assert.equal(c._importMoneyHint([['مبلغ (تومان)']]), 'toman');
  assert.equal(c._importMoneyHint([['ریال', 'تومان']]), '', 'both words are not an answer');
});

test('party amounts: units, brackets and بد/بس are understood; unreadable money is flagged, never a silent zero', () => {
  const c = load();
  const one = (head, cells) => { const r = c._partyImportFromRows([head, cells])[0]; return [r.debit, r.credit, r.amountWarn]; };
  assert.deepEqual(one(['نام', 'مانده'], ['ا', '(۱,۵۰۰)']), [0, 1500, false]);
  assert.deepEqual(one(['نام', 'مانده'], ['ا', '1,500 بس']), [0, 1500, false]);
  assert.deepEqual(one(['نام', 'بدهکار'], ['ا', '12,000 ریال']), [12000, 0, false]);
  assert.deepEqual(one(['نام', 'بدهکار'], ['ا', '-']), [0, 0, false]);
  assert.deepEqual(one(['نام', 'بدهکار'], ['ا', '۱۲ هزار']), [0, 0, true]);
  assert.deepEqual(one(['نام', 'گردش بدهکار', 'گردش بستانکار', 'مانده بدهکار', 'مانده بستانکار'], ['ا', 900, 100, 850, 0]), [850, 0, false]);
  assert.deepEqual(one(['نام', 'بدهکار', 'بستانکار', 'مانده', 'تشخیص'], ['ا', 100, 700, 650, 'بستانکار']), [0, 650, false]);
});

test('goods: rials are divided for both prices, and the unit is guessed from prices already in the shop', () => {
  const c = load();
  const rows = c._svcImportFromRows([['نام کالا', 'فی فروش', 'فی خرید', 'موجودی'], ['شامپو', 15000000, 9000000, 12]], undefined, true);
  assert.deepEqual([rows[0].price, rows[0].buy_price, rows[0].stock], [1500000, 900000, 12]);
  const guess = k => c._svcImportGuessMoney([1, 2, 3].map(n => ({ status: 'exists', price: n * 1000 * k, existingPrice: n * 1000 })));
  assert.deepEqual([guess(1), guess(1.3), guess(10), guess(4)], ['toman', 'toman', 'rial', '']);
  assert.equal(c._svcImportGuessMoney([{ status: 'exists', price: 10, existingPrice: 1 }]), '', 'too little evidence');
});

test('Sepidar column names are recognised, and only open cheques are taken from a full cheque report', () => {
  const c = load();
  const map = c._partyImportHeaderMap(['كد', 'نوع', 'نام و نام خانوادگي', 'جزئيات', 'مانده اول دوره', 'نوع مانده', 'وضعيت']);
  assert.deepEqual([map.name, map.lname, map.balance, map.side, map.role], [2, -1, 4, 5, 3]);
  assert.equal(c._partyImportRole('تامين كننده', 'client'), 'supplier', 'Arabic ي and ك');
  assert.equal(c._partyImportHeaderMap(['نام', 'نقش', 'جزئیات']).role, 1);
  const [split] = [c._partyImportHeaderMap(['نام', 'نام خانوادگی'])];
  assert.deepEqual([split.name, split.lname], [0, 1]);
  const cols = c._financeImportChequeColumns(['شخص', 'حساب بانكي', 'شماره چك', 'تاريخ سررسيد چک', 'مبلغ', 'وضعيت']);
  assert.deepEqual([cols.party, cols.sayad, cols.due, cols.amount, cols.state], [0, 2, 3, 4, 5]);
  const closed = s => c._financeImportChequeClosed(s);
  assert.deepEqual(['وصول شده', 'خرج شده', 'برگشتي', 'واخواست', 'پرداخت شده', 'بازگشت خورده / برگشتی'].map(closed), [true, true, true, true, true, true]);
  assert.deepEqual(['', 'نزد صندوق', 'در جریان وصول', 'وصول نشده', 'وصول‌نشده'].map(closed), [false, false, false, false, false]);
  const rows = c._financeImportChequeRows([['علی', '', '1', '1405/11/01', 5000, 'نزد صندوق'], ['علی', '', '2', '1405/11/02', 6000, 'خرج شده']], cols, false, 'in', [], [], []);
  assert.deepEqual(plain(rows.map(r => r.valid)), [true, false]);
});

function chequeCase(offset) {
  const c = load();
  // مانده نرم‌افزار قبلی: علی ۲ میلیون بدهکار است، بعد از کم شدن چک ۵ میلیونی. به پخش ۳ میلیون بدهکاریم، بعد از کم شدن چک ۴ میلیونی ما.
  const db = { students: [{ id: 1, name: 'علی' }, { id: 2, name: 'پخش', is_supplier: true, is_client: false }], payments: [], expenses: [], reminders: [], wallet_tx: [],
    packages: [{ id: 1, student_id: 1, initial_cost: 2e6, total_amount: 0, opening_balance: true }], purchases: [{ id: 1, supplier_id: 2, total_amount: 3e6, opening_balance: true }] };
  const chosen = [
    { row: { direction: 'in', matched_id: 1, amount: 5e6, due: '1405/11/01', party: 'علی' } },
    { row: { direction: 'out', matched_id: 2, amount: 4e6, due: '1405/11/05', party: 'پخش' } },
    { row: { direction: 'in', matched_id: null, amount: 9e6, due: '1405/11/01', party: 'ناشناس' } },
  ];
  const ids = c._financeImportCommit(db, c._financeImportBuildChequeRecords(chosen, '1405/10/03', offset), null, 'B', 'تومان', c._nextId, () => {}, () => {});
  const owes = () => db.packages.filter(p => p.student_id === 1).reduce((s, p) => s + p.total_amount + p.initial_cost, 0) - db.payments.filter(p => p.student_id === 1).reduce((s, p) => s + p.amount, 0);
  const weOwe = () => db.purchases.reduce((s, p) => s + p.total_amount, 0) - db.expenses.reduce((s, p) => s + p.amount, 0);
  return { c, db, ids, owes, weOwe, clear: () => [...db.payments, ...db.expenses].filter(r => r.student_id || r.supplier_id).forEach(r => { r.amount = r.cheque.amount; r.cheque.status = 1; }) };
}

test('cheques from the old software: the balance is right before and after they clear', () => {
  const t = chequeCase(true);
  assert.deepEqual([t.owes(), t.weOwe()], [7e6, 7e6]);
  t.clear();
  assert.deepEqual([t.owes(), t.weOwe()], [2e6, 3e6], 'exactly the balance the old software showed');
  // قبل از این اصلاح: بدهی دو بار کم می‌شد
  const old = chequeCase(false);
  old.clear();
  assert.deepEqual([old.owes(), old.weOwe()], [-3e6, -1e6]);
});

test('cheque offsets never block the real opening balance, and undo removes both', () => {
  const t = chequeCase(true);
  const cols = { name: 0, debit: 1, lname: -1, phone: -1, role: -1, credit: -1, balance: -1, note: -1 };
  const onlyCheques = t.db.packages.filter(p => p.opening_cheques);
  assert.equal(onlyCheques.length, 1);
  assert.equal(t.c._financeImportBalanceRows([['علی', '2000000']], cols, false, 'client', t.db.students, onlyCheques, [], [])[0].duplicate, false);
  assert.equal(t.c._financeImportBalanceRows([['علی', '2000000']], cols, false, 'client', t.db.students, t.db.packages, [], [])[0].duplicate, true);
  assert.equal(t.c._financeImportTouched(t.db, 'B'), 0);
  t.c._financeImportUndo(t.db, 'B', () => {}, t.ids);
  assert.deepEqual([t.db.payments.length, t.db.expenses.length, t.owes(), t.weOwe()], [0, 0, 2e6, 3e6]);
  const cleared = chequeCase(true);
  cleared.clear();
  assert.equal(cleared.c._financeImportTouched(cleared.db, 'B'), 2, 'a cleared cheque stops a bulk undo');
  assert.match(finance, /const own = r => r\?\.opening_balance && !r\.opening_cheques && /);
});

test('undo days later keeps what the user did meanwhile', () => {
  const c = load();
  const prev = { id: 1, price: 100, unit: '', unit_label: '', item_kind: '', sku: '', after: { price: 200, unit: 'kg', unit_label: '', item_kind: '', sku: '' } };
  assert.deepEqual(plain(c._catalogUndoPatch(prev, { price: 200, unit: 'kg' })), { price: 100, unit: '' });
  assert.deepEqual(plain(c._catalogUndoPatch(prev, { price: 250, unit: 'kg' })), { unit: '' }, 'a price edited later stays');
  assert.equal(c._catalogUndoPatch(prev, undefined), null);
  const at = Date.parse('2026-12-24T10:00:00Z');
  const batch = { id: 'P', at };
  const db = { packages: [{ student_id: 1, import_batch: 'P', created_at: '2026-12-24T10:00:05Z' }, { student_id: 2, created_at: '2026-12-01T00:00:00Z' }], payments: [{ student_id: 3, created_at: '2026-12-25T00:00:00Z' }], purchases: [{ supplier_id: 4 }] };
  assert.deepEqual([1, 2, 3, 4].map(id => c._partyImportBusyIds(db, batch).has(String(id))), [false, false, true, true]);
});

test('client or supplier: file first, then the person already here, then a marked guess, else ask', () => {
  const c = load();
  const g = (...a) => { const { role, from } = c._partyImportGuess(...a); return [role, from]; };
  assert.deepEqual(g('فروشندگان', 'علی', 100, null), ['supplier', 'file']);
  assert.deepEqual(g('عمومی', 'علی', 100, { is_supplier: true, is_client: true }), ['both', 'existing']);
  assert.deepEqual(g('', 'پخش مهر', 100, null), ['supplier', 'name']);
  assert.deepEqual(g('', 'شرکت آسمان', 100, null), ['client', 'debit'], 'a company that owes us is a customer');
  assert.deepEqual(g('', 'شرکت آسمان', -100, null), ['supplier', 'name']);
  assert.deepEqual(g('', 'سارا', -100, null), ['supplier', 'credit']);
  assert.deepEqual(g('', 'سارا', 0, null), ['', '']);
  assert.deepEqual(g('', 'سارا', 0, null, 'client'), ['client', 'user']);
});

test('goods or service: stock, barcode or a buying price means goods; names are only a guess', () => {
  const c = load();
  const kind = r => { const row = { status: 'new', stock: null, ...r }; c._svcImportClassify([row]); return [row.item_kind || '', row.kindFrom]; };
  assert.deepEqual(kind({ label: 'تعمیرات', stock: 80 }), ['product', 'stock']);
  assert.deepEqual(kind({ label: 'اجرت نصب', stock: 0 }), ['service', 'name']);
  assert.deepEqual(kind({ label: 'مشاور', unit_label: 'ساعت' }), ['service', 'name']);
  assert.deepEqual(kind({ label: 'سرویس قابلمه', stock: 0 }), ['product', 'zero']);
  assert.deepEqual(kind({ label: 'نامعلوم' }), ['', '']);
  assert.deepEqual(kind({ label: 'x', item_kind: 'service', stock: 5 }), ['service', 'file']);
  assert.deepEqual(kind({ label: 'x', status: 'exists', stock: 5 }), ['', ''], 'an existing item keeps its own kind');
});

test('5,000 people are saved in one pass, with the right side of the books, and undone in one pass', () => {
  const c = load();
  const rows = Array.from({ length: 5000 }, (_, i) => ({ status: 'new', existingId: null, name: 'ش' + i, lname: '', phone: '', role: i % 5 ? 'client' : 'supplier', debit: i % 3 ? 100 : 0, credit: i % 3 ? 0 : 50 }));
  rows.push({ status: 'exists', existingId: 7, name: 'قدیمی', role: 'both', debit: 0, credit: 900 }, { status: 'exists', existingId: 8, name: 'مانده‌دار', role: 'client', debit: 10, credit: 0 });
  const old = '2026-01-01T00:00:00Z';
  const db = c._db = { _nextId: {}, students: [{ id: 7, name: 'قدیمی', is_client: true, created_at: old }, { id: 8, name: 'مانده‌دار', created_at: old }], packages: [{ id: 1, student_id: 8, opening_balance: true, created_at: old }], purchases: [], wallet_tx: [] };
  const queued = {};
  const at = Date.now();
  const started = performance.now();
  const done = c._partyImportCommit(rows, { date: '1405/10/03', note: 'n', batchId: 'P', currency: 'تومان', enqueue: (k, list) => { queued[k] = (queued[k] || 0) + list.length; } });
  assert.deepEqual([done.people, done.openings, done.skipped], [5000, 5001, 1]);
  assert.equal(new Set(db.students.map(s => s.id)).size, 5002);
  assert.deepEqual([db.students[0].is_supplier, db.students[0].is_client], [true, true], 'the chosen role is added, never removed');
  const debit = rows.filter(r => r.status === 'new' && r.role === 'client').reduce((s, r) => s + r.debit, 0);
  assert.equal(db.packages.reduce((s, p) => s + (p.initial_cost || 0), 0), debit);
  assert.equal(db.purchases.find(p => p.supplier_id === 7).total_amount, 900);
  assert.equal(queued.students, 5001);
  // یک نفر بعد از ورود پرداخت کرده: خودش و مانده‌اش می‌ماند
  const busy = db.packages.find(p => p.import_batch === 'P').student_id;
  db.payments = [{ id: 1, student_id: busy, created_at: new Date(at + 60000).toISOString() }];
  const undone = c._partyImportUndo(db, { id: 'P', at }, () => {});
  assert.equal(undone.kept, 1);
  assert.deepEqual([db.students.length, db.packages.length, db.purchases.length, db.wallet_tx.length], [3, 2, 0, 0]);
  assert.ok(performance.now() - started < 3000, 'no per-row rescans');
});

test('the goods step is done only after a real import, not after tracking one item by hand', () => {
  const steps = db => new Function('_db', fn(finance, '_migrationSteps') + 'return _migrationSteps();')(db);
  assert.equal(steps({ package_types: [{ id: 1, track_stock: true }], stock_moves: [{ reason: 'opening' }] }).catalog, false);
  assert.equal(steps({ package_types: [{ id: 1 }], stock_moves: [{ ref_type: 'excel_import' }] }).catalog, true);
  assert.equal(steps({ package_types: [{ id: 1, import_batch: 'imp1' }] }).catalog, true);
});

test('the final check counts every good and service, not only tracked stock', () => {
  const sum = db => new Function('_db', '_stockSummary', '_partyRoles', '_stockCostPrices', fn(finance, '_migrationSummary') + 'return _migrationSummary();')(db, () => ({ value: 0, priced: 0 }), s => s, () => new Map());
  const s = sum({ package_types: [{ id: 1 }, { id: 2, item_kind: 'service' }, { id: 3, track_stock: true }], payments: [{ cheque: { status: 0 } }, { cheque: { status: 1 } }], expenses: [] });
  assert.deepEqual([s.items, s.tracked, s.cheques], [3, 1, 1]);
});

test('nothing is saved while the money unit is unknown', () => {
  assert.match(fn(finance, 'applyServicesImport'), /if \(_svcImportNeedsMoney\(\)\)[^\n]*return; \}/);
  assert.match(fn(finance, 'applyPartyImport'), /!_partyImportFile\?\.money && \(t\.debit \|\| t\.credit\)\) \{[\s\S]{0,300}?return;/);
  assert.match(extra, /const needsOffset = tab === 'cheques' && count > 0 && !chequeOffset\(\)/);
});

// شکل فایل‌ها از خروجی واقعی هلو ۹/۲۵ است؛ نام‌ها و مبلغ‌ها ساختگی‌اند.
test('Holoo: the unlabelled last row is a check total, not a person', () => {
  const c = load();
  const t = c._importPickTable([{ name: 's', rows: [['رديف', 'عنوان سرفصل', 'مانده', 'تشخيص'], [2, 'کريمي علي .', 5000, 'بد'], [1, 'شرکت نمونه -', 2000, 'بس'], [3, 'رضايي', 0, null], [null, null, 3000, null]] }], c._partyImportHeaderMap);
  assert.deepEqual([t.rows.length, t.skipped, t.footers[0][2]], [4, 1, 3000]);
  const rows = plain(c._partyImportFromRows(t.rows, { guess: true, source: 'بدهکاران ۳ دي.xls' }));
  assert.deepEqual(rows.map(r => [r.name, r.role, r.roleFrom]), [['کریمی علی', 'client', 'debit'], ['شرکت نمونه', 'supplier', 'name'], ['رضایی', 'client', 'report']]);
});

test('Holoo: one product in several groups keeps the whole stock and the price of the stocked row', () => {
  const c = load();
  const head = ['نام كالا', 'كد كالا', 'موجودي', 'في فروش', 'آخرين في خريد'];
  const run = rows => plain(c._svcImportMergeDups(c._svcImportFromRows([head, ...rows]))).filter(r => r.status === 'new').map(r => [r.label, r.stock, r.price, r.buy_price]);
  assert.deepEqual(run([['لولا', '1', -57, 200, 90], ['لولا', '1', 172, 210, 90]]), [['لولا', 115, 210, 90]]);
  assert.deepEqual(run([['کمچه', '', 0, 50, 0], ['کمچه', '', 5, 60, 30]]), [['کمچه', 5, 60, 30]]);
  assert.deepEqual(run([['شن‌کش', '7', 4, 10, 1], ['شن‌کش', '7', 4, 10, 1]]), [['شن‌کش', 4, 10, 0]], 'the same line twice counts once, and a buying price of 1 is a blank');
  assert.deepEqual(run([['مته', '8', 5, 10, 6], ['مته', '9', 0, 99, 0]]), [['مته', 5, 10, 6]], 'an empty second code is the same product');
  assert.equal(run([['مته', '8', 5, 10, 6], ['مته', '9', 3, 12, 7]]).length, 2, 'two stocked codes stay two products');
});

test('a person listed in both reports is added up; an identical line is not', () => {
  const c = load();
  const run = rows => plain(c._partyImportMergeDups(c._partyImportFromRows([['نام', 'مانده', 'تشخیص'], ...rows], { guess: true }))).filter(r => r.status === 'new').map(r => [r.debit, r.credit]);
  assert.deepEqual(run([['علی', 500, 'بد'], ['علي .', 200, 'بس']]), [[300, 0]]);
  assert.deepEqual(run([['علی', 500, 'بد'], ['علی', 500, 'بد']]), [[500, 0]]);
});

// ── انتقال از دو نرم‌افزار ──
const party = (c, db, rows, batch, second) => {
  const parsed = c._partyImportMergeDups(c._partyImportFromRows([['نام', 'مانده', 'تشخیص'], ...rows], { guess: true, existing: db.students, second }));
  return c._partyImportCommit(parsed.filter(r => r.status !== 'dup'), { date: '1405/10/03', note: '', batchId: batch, currency: 'تومان', enqueue() {} });
};
const sums = db => [db.packages.reduce((s, p) => s + p.initial_cost, 0), db.purchases.reduce((s, p) => s + p.total_amount, 0)];

test('two programs: balances of shared people add up, the same file twice does not, and each undoes alone', () => {
  const c = load();
  const db = c._db = { _nextId: {}, students: [], packages: [], purchases: [], wallet_tx: [] };
  const first = [['علی', 500, 'بد'], ['پخش مهر', 900, 'بس']], second = [['علي .', 200, 'بد'], ['پخش مهر', 100, 'بس'], ['سارا', 50, 'بد']];
  party(c, db, first, 'pimp1');
  party(c, db, second, 'pimp2-1', { apart: new Map() });
  assert.deepEqual([db.students.length, ...sums(db)], [3, 750, 1000]);
  assert.equal(party(c, db, second, 'pimp2-2', { apart: new Map() }).openings, 0, 'second program again');
  assert.equal(party(c, db, first, 'pimp3').openings, 0, 'first program again');
  const undo = structuredClone(db);
  c._partyImportUndo(undo, { id: 'pimp1', at: Date.now() - 1000 }, () => {});
  assert.deepEqual([undo.students.length, ...sums(undo)], [3, 250, 100], 'only the first program is taken back');
  c._partyImportUndo(db, { id: 'pimp2-1', at: Date.now() - 1000 }, () => {});
  assert.deepEqual([db.students.length, ...sums(db)], [2, 500, 900]);
});

test('two programs: a namesake can be kept as a separate person, also when the file comes again', () => {
  const c = load();
  const db = c._db = { _nextId: {}, students: [], packages: [], purchases: [], wallet_tx: [] };
  party(c, db, [['علی', 500, 'بد']], 'pimp1');
  party(c, db, [['علی', 200, 'بد']], 'pimp2-1', { apart: new Map([[1, true]]) });
  assert.deepEqual([db.students.length, db.packages.map(p => p.student_id)[0] !== db.packages.map(p => p.student_id)[1]], [2, true]);
  assert.equal(party(c, db, [['علی', 200, 'بد']], 'pimp2-2', { apart: new Map() }).openings, 0);
});

test('two programs: the same code with another name is another product; stock adds up once per program', () => {
  const c = load();
  const head = ['نام کالا', 'کد کالا', 'موجودی', 'قیمت فروش'];
  c.PKG_TYPES = [{ id: 1, label: 'شامپو بچه', sku: '101', price: 10 }, { id: 2, label: 'پیچ', sku: '7', price: 5 }];
  const run = (rows, apart) => plain(c._svcImportMergeDups(c._svcImportSecondSource(c._svcImportFromRows([head, ...rows]), c.PKG_TYPES, apart))).map(r => [r.status, r.existingId, r.sku, r.label]);
  const file = [['شامپو بچه گلرنگ', '101', 5, 11], ['دریل', '7', 3, 90], ['پیچ', '55', 4, 5]];
  assert.deepEqual(run(file), [['exists', 1, '101', 'شامپو بچه گلرنگ'], ['new', null, '2-7', 'دریل'], ['exists', 2, '55', 'پیچ']]);
  assert.deepEqual(run([file[0]], new Map([[1, true]])), [['new', null, '2-101', 'شامپو بچه گلرنگ']]);
  assert.deepEqual(run([['پیچ', '7', 1, 5]], new Map([[1, true]]))[0].slice(2), ['2-7', 'پیچ (۲)']);
  c.PKG_TYPES.push({ id: 3, label: 'دریل', sku: '2-7', price: 90 });
  assert.deepEqual(run([file[1]]), [['exists', 3, '7', 'دریل']], 'the second time it finds its own product');

  const db = c._db = { package_types: [{ id: 1, track_stock: true, stock_qty: 0 }], stock_moves: [] };
  c._stockImportOpening = (id, target, batch, { pt }) => { const delta = target - pt.stock_qty; if (!delta) return null; pt.stock_qty = target; db.stock_moves.push({ type_id: id, delta, ref_type: 'excel_import', ref_id: batch }); return {}; };
  const stock = (qty, batch) => { c._applyImportOpeningStock([{ row: { stock: qty }, id: 1 }], batch); return db.package_types[0].stock_qty; };
  assert.deepEqual([stock(10, 'imp1'), stock(5, 'imp2-1'), stock(5, 'imp2-2'), stock(6, 'imp2-3'), stock(10, 'imp3'), stock(12, 'imp4')], [10, 15, 15, 16, 16, 18]);
});

test('short cheque numbers repeat between banks; only the same number, amount and date is a repeat', () => {
  const c = load();
  c._financeImportDate = String;
  const cols = c._financeImportChequeColumns(['تاریخ سررسید', 'مبلغ', 'طرف حساب', 'شماره چک']);
  const rows = c._financeImportChequeRows([['1405/10/09', 100, 'علی', '450'], ['1405/11/09', 300, 'رضا', '450'], ['1405/10/09', 100, 'علی', '450']], cols, false, 'in', [], [], []);
  assert.deepEqual(plain(rows.map(r => r.duplicate)), [false, false, true]);
});

test('two programs in the other order: the first program still adds to what the second one brought', () => {
  const c = load();
  const db = c._db = { _nextId: {}, students: [], packages: [], purchases: [], wallet_tx: [] };
  party(c, db, [['علی', 200, 'بد']], 'pimp2-1', { apart: new Map(), slot: '2' });
  const one = { apart: new Map(), slot: '1' };
  assert.equal(party(c, db, [['علی', 500, 'بد']], 'pimp1', one).openings, 1);
  assert.deepEqual([db.students.length, ...sums(db)], [1, 700, 0]);
  assert.equal(party(c, db, [['علی', 500, 'بد']], 'pimp3', one).openings, 0);

  const types = [{ id: 1, label: 'دریل', sku: '7', import_batch: 'imp2-1' }, { id: 2, label: 'پیچ', sku: '8', import_batch: 'imp1' }];
  const run = slot => plain(c._svcImportSecondSource(c._svcImportFromRows([['نام کالا', 'کد کالا', 'موجودی', 'قیمت فروش'], ['میخ', '7', 3, 9], ['پیچ', '8', 1, 5]]), types, new Map(), slot)).map(r => [r.status, r.existingId, r.sku, !!r.linked]);
  c.PKG_TYPES = types;
  assert.deepEqual(run('1'), [['new', null, '1-7', true], ['exists', 2, '8', false]], 'its own product is not a shared one');
  assert.deepEqual(run('2'), [['exists', 1, '7', false], ['exists', 2, '8', true]]);
});

test('the guide speaks about the chosen program and gives no made-up menu path for the others', () => {
  const c = vm.createContext({});
  vm.runInContext(fn(finance, '_migGuide'), c);
  const text = app => Object.values(c._migGuide(app)).join(' ');
  assert.match(text('holoo'), /گزارشات ← انبار ← موجودی کالا/);
  assert.match(text('sepidar'), /مرور تعدادی انبار.*مرور جامع طرف حساب/s);
  for (const app of ['sepidar', 'mahak', 'other', '']) assert.doesNotMatch(text(app), /هلو|←/);
});

test('a period report gives the closing stock, not the opening one', () => {
  const c = load();
  assert.equal(c._svcImportHeaderMap(['کد کالا', 'نام کالا', 'موجودی اول دوره', 'وارده', 'صادره', 'موجودی پایان دوره']).stock, 5);
  assert.equal(c._svcImportHeaderMap(['نام کالا', 'موجودی اول دوره', 'موجودی']).stock, 2);
  assert.equal(c._svcImportHeaderMap(['نام کالا', 'موجودی اول دوره']).stock, 1);
  assert.equal(c._svcImportHeaderMap(['نام کالا', 'موجودی', 'حداقل موجودی']).stock, 1);
});

test('a cheque file that does not say received or paid is never guessed', () => {
  const c = load();
  const from = (...t) => c._financeImportChequeTitleDirection(...t);
  assert.equal(from('Sheet1', 'چک_های_دریافتی_و_پرداختی_5_دی.xlsx'), '', 'a name with both words is not an answer');
  assert.equal(from('Sheet1', 'export.xlsx'), '');
  assert.deepEqual([from('Sheet1', 'چك پرداختني.xls'), from('Sheet1', 'چک‌های دریافتی.xlsx')], ['out', 'in']);
  assert.equal(from('پرداختی', 'چک دریافتی و پرداختی.xlsx'), 'out', 'the sheet name is closer than the file name');

  c._financeImportDate = String;
  const head = ['نام طرف‌حساب', 'نام بانك', 'تاريخ سررسيد', 'شماره چك', 'مبلغ'];
  const read = dir => c._financeImportChequeRows([['علي', 'سپه', '1405/10/09', '450', 1000]], c._financeImportChequeColumns(head), true, dir, [], [], []);
  assert.deepEqual(['', 'in', 'out'].map(d => read(d)[0].row.direction), ['', 'in', 'out']);
  assert.equal(c._financeImportChequeDirection('پرداختی', ''), 'out', 'a type column still answers by itself');

  const modal = extra.slice(extra.indexOf('async function openFinanceImportModal('));
  assert.match(modal, /data-cheque-dir><option value="">/);
  assert.match(modal, /needsOffset \|\| needsDirection \|\| needsHanded;/);
  assert.match(modal, /if \(undecidedCheques\(currentSelection\) \|\| unknownHanded\(currentSelection\)\) return;/);
});

test('a cheque already given to a supplier is not our money, and both balances end right', () => {
  const run = (handedOffset, supplierOwed) => {
    const c = load();
    // علی بعد از دادن چک ۵ میلیونی ۲ میلیون بدهکار است؛ همان چک به «پخش» داده شده.
    const db = { students: [{ id: 1, name: 'علی' }, { id: 2, name: 'پخش', is_supplier: true, is_client: false }], payments: [], expenses: [], reminders: [], wallet_tx: [],
      packages: [{ id: 1, student_id: 1, initial_cost: 2e6, total_amount: 0, opening_balance: true }], purchases: [{ id: 1, supplier_id: 2, total_amount: supplierOwed, opening_balance: true }] };
    const chosen = [{ row: { direction: 'in', matched_id: 1, amount: 5e6, due: '1405/11/01', party: 'علی', handed_to: { id: 2, name: 'پخش' } } }];
    const ids = c._financeImportCommit(db, c._financeImportBuildChequeRecords(chosen, '1405/10/05', true, handedOffset), null, 'B', 'تومان', c._nextId, () => {}, () => {});
    const owes = () => db.packages.reduce((s, p) => s + p.total_amount + p.initial_cost, 0) - db.payments.reduce((s, p) => s + p.amount, 0);
    const weOwe = () => db.purchases.reduce((s, p) => s + p.total_amount, 0) - db.expenses.reduce((s, p) => s + p.amount, 0);
    return { c, db, ids, owes, weOwe };
  };
  const t = run(true, 3e6);
  const [payment] = t.db.payments, [expense] = t.db.expenses;
  assert.equal('_handed_to' in payment, false);
  assert.deepEqual([payment.cheque.handed_off, payment.cheque.handoff_status, payment.amount], [true, 'confirmed', 0]);
  assert.deepEqual([expense.cheque_handoff.payment_id, expense.supplier_id, expense.amount, expense.source, expense.supplier_payment_id], [payment.id, 2, 0, 'supplier_payment', expense.id]);
  assert.deepEqual([t.owes(), t.weOwe()], [7e6, 8e6]);
  payment.amount = expense.amount = 5e6;
  assert.deepEqual([t.owes(), t.weOwe()], [2e6, 3e6], 'the old software had already taken it off both');
  payment.amount = expense.amount = 0;

  const later = run(false, 8e6);
  assert.equal(later.weOwe(), 8e6);
  later.db.payments[0].amount = later.db.expenses[0].amount = 5e6;
  assert.deepEqual([later.owes(), later.weOwe()], [2e6, 3e6], 'not yet taken off the supplier: only clearing takes it off');

  assert.equal(t.c._financeImportTouched(t.db, 'B'), 0, 'arriving as handed over is not a later change');
  expense.cheque_handoff.status = 'bounced';
  assert.equal(t.c._financeImportTouched(t.db, 'B'), 1);
  expense.cheque_handoff.status = 'confirmed';
  t.c._financeImportUndo(t.db, 'B', () => {}, t.ids);
  assert.deepEqual([t.db.payments.length, t.db.expenses.length, t.owes(), t.weOwe()], [0, 0, 2e6, 3e6]);
});

test('a file that mixes received and paid cheques takes a type for each row; a type column still wins', () => {
  const c = load();
  c._financeImportDate = String;
  const cols = c._financeImportChequeColumns(['طرف حساب', 'سررسید', 'شماره چک', 'مبلغ', 'نوع چک']);
  const rows = c._financeImportChequeRows([['علی', '1405/11/01', '1', 100, ''], ['پخش', '1405/11/02', '2', 200, ''], ['رضا', '1405/11/03', '3', 300, ''], ['سارا', '1405/11/04', '4', 400, 'پرداختی']],
    cols, false, i => ['in', 'out', '', 'in'][i], [], [], []);
  assert.deepEqual(plain(rows.map(r => [r.row.direction, r.row.direction_from_file])), [['in', false], ['out', false], ['', false], ['out', true]]);
});

test('the unit the user picks is never changed by opening a file', () => {
  const modal = extra.slice(extra.indexOf('let rialPicked = false;'));
  assert.match(modal, /if \(!rialPicked && fromWizard && window\._tpMigMoney/);
  assert.match(modal, /if \(rialPicked && st\.money && isRial\(\) !== \(st\.money === 'rial'\)\) st\.money = '';/, 'a file that says otherwise is asked about, not obeyed');
  assert.match(modal, /matches\('\[data-rial\]'\)\) \{\s*rialPicked = true;/);
  const ctx = { window: { _tpMigWizardOpen: true, _tpMigMoney: 'toman' }, _partyImportFile: { money: '' }, _partyImportRefresh() {} };
  vm.runInNewContext([fn(finance, '_partyImportSetMoney'), fn(finance, '_importLastMoney')].join('\n') + "; _partyImportSetMoney('rial'); window.last = _importLastMoney();", ctx);
  assert.equal(ctx.window.last, 'rial');
});

const HESAB_PARTY = ['کد', 'نوع ', 'نام', 'نام خانوادگی', 'شماره ملی', 'تلفن', 'تلفن 2', 'موبایل', 'credit', 'debit', 'مانده حساب'];
const hesabRow = (name, lname, nid, tel, bal, extra = {}) => [1, 'شخص حقيقي', name, lname, nid, tel, extra.tel2 || '', extra.mobile || '', 0, 0, bal];

test('Hesabpardaz people: national ID is not a phone, and the mobile comes from any phone column', () => {
  const c = load();
  assert.equal(c._partyImportHeaderMap(['نام', 'شماره ملی', 'شماره کارت', 'شماره حساب']).phone, -1);
  assert.equal(c._partyImportHeaderMap(['نام', 'شماره', 'مانده']).phone, 1);
  const rows = plain(c._partyImportFromRows([HESAB_PARTY, hesabRow('آقا تبار رضا', '.', 2063907986, 9359701063, 0), hesabRow('ب', '', 5, 66482772, 0, { mobile: 9119090756 }),
    hesabRow('ج', '', 5, 1144405056, 0), hesabRow('د', '', 5, '09113063376 حات', 0), hesabRow('ه', '', 2051238601, '', 0)]));
  assert.deepEqual(rows.map(r => r.phone), ['09359701063', '09119090756', '01144405056', '09113063376', '']);
});

test('a negative balance is turned round only when the user says so, and is marked until then', () => {
  const c = load();
  const raw = [HESAB_PARTY, hesabRow('الف', '', '', '', -1000), hesabRow('ب', '', '', '', 400), hesabRow('ج', '', '', '', 0)];
  const run = negative => plain(c._partyImportFromRows(raw, { negative })).map(r => [r.debit, r.credit, !!r.signed]);
  assert.deepEqual(run(), [[0, 1000, true], [400, 0, false], [0, 0, false]]);
  assert.deepEqual(run('credit'), run());
  assert.deepEqual(run('debit'), [[1000, 0, true], [0, 400, false], [0, 0, false]]);
  const told = plain(c._partyImportFromRows([['نام', 'مانده', 'تشخیص'], ['الف', -1000, 'بد']], { negative: 'debit' }))[0];
  assert.deepEqual([told.debit, told.credit, told.signed], [1000, 0, undefined], 'ستون تشخیص بر علامت مقدم است');
  const apply = fn(finance, 'applyPartyImport');
  assert.ok(apply.indexOf('_partyImportNeedsSign()') > 0 && apply.indexOf('_partyImportNeedsSign()') < apply.indexOf('_partyImportCommit('));
});

test('the sign question blocks saving, and the own export of TeamPulse answers it by itself', () => {
  const c = load();
  const start = finance.indexOf('function _partyImportNegative('), end = finance.indexOf('function _partyImportSetNegative(');
  vm.runInContext('var _partyImportFile = {}, _partyImportRaw = [], _partyImportRows = [];' + finance.slice(start, end).replace('const _partyImportNeedsSign', 'var _partyImportNeedsSign'), c);
  const read = raw => { c._partyImportRaw = raw; c._partyImportFile = {}; c._partyImportRows = c._partyImportFromRows(raw, { negative: c._partyImportNegative() }); return c._partyImportNeedsSign(); };
  assert.equal(read([HESAB_PARTY, hesabRow('الف', '', '', '', -1000)]), true);
  c._partyImportFile.negative = 'debit';
  assert.equal(c._partyImportNeedsSign(), false);
  assert.equal(read([HESAB_PARTY, hesabRow('الف', '', '', '', 1000)]), false);
  assert.equal(read([['نام', 'مانده حساب (تومان، مثبت = بدهکار)'], ['الف', -1000]]), false);
  assert.deepEqual([c._partyImportRows[0].debit, c._partyImportRows[0].credit], [0, 1000]);
});

test('one phone on two names keeps two accounts; the same name twice is still one person', () => {
  const c = load();
  const run = list => plain(c._partyImportMergeDups(c._partyImportFromRows([['نام', 'موبایل', 'مانده', 'تشخیص'], ...list]))).filter(r => r.status === 'new').map(r => [r.name, r.debit]);
  assert.deepEqual(run([['فلاح (پروژه ۱)', '09120000001', 100, 'بد'], ['فلاح (پروژه ۲)', '09120000001', 50, 'بد']]), [['فلاح (پروژه ۱)', 100], ['فلاح (پروژه ۲)', 50]]);
  assert.deepEqual(run([['علی رضایی', '09120000001', 100, 'بد'], ['رضایی علی', '09120000001', 50, 'بد']]), [['علی رضایی', 150]]);
});
