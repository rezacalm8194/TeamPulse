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
    _financeImportDate: v => String(v), _nextId: () => seq++, _serviceMergeKey: v => String(v).trim(), _pkgTypeSku: v => String(v ?? '').trim(),
    _pkgTypePrice: v => Number(v) || 0, _svcImportUnit: () => ({ unit: '', unit_label: '' }),
  });
  vm.runInContext([
    ...['_stockParseQty', '_importCellText', '_importIsTotalRow', '_importMoneyHint', '_importPickTable', '_partyImportHeaderMap', '_partyImportRole',
      '_partyImportMoney', '_partyImportSide', '_partyImportAmount', '_partyImportFromRows', '_partyImportTotals'].map(n => fn(app, n)),
    ...['_svcImportNumber', '_svcImportHeaderMap', '_svcImportFromRows', '_svcImportGuessMoney', '_catalogUndoFields', '_catalogUndoPatch', '_partyImportUsedAfter'].map(n => fn(finance, n)),
    ...['_financeImportChequeOffsets', '_financeImportBuildChequeRecords', '_financeImportCommit', '_financeImportUndo', '_financeImportTouched',
      '_financeImportDigits', '_financeImportText', '_financeImportMatchColumns', '_financeImportChequeColumns', '_financeImportChequeClosed', '_financeImportChequeDirection', '_financeImportChequeRows', '_financeImportStudentLookup', '_financeImportBalanceRole', '_financeImportSignedBalance', '_financeImportAmount', '_financeImportBalanceRows'].map(n => fn(extra, n)),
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
  assert.match(finance, /p\.opening_balance && !p\.opening_cheques && String\(p\.student_id\) === key/);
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
  assert.deepEqual([1, 2, 3, 4].map(id => c._partyImportUsedAfter(db, id, batch)), [false, false, true, true]);
});

test('the goods step is done only after a real import, not after tracking one item by hand', () => {
  const steps = db => new Function('_db', fn(finance, '_migrationSteps') + 'return _migrationSteps();')(db);
  assert.equal(steps({ package_types: [{ id: 1, track_stock: true }], stock_moves: [{ reason: 'opening' }] }).catalog, false);
  assert.equal(steps({ package_types: [{ id: 1 }], stock_moves: [{ ref_type: 'excel_import' }] }).catalog, true);
  assert.equal(steps({ package_types: [{ id: 1, import_batch: 'imp1' }] }).catalog, true);
});

test('nothing is saved while the money unit is unknown', () => {
  assert.match(fn(finance, 'applyServicesImport'), /if \(_svcImportNeedsMoney\(\)\)[^\n]*return; \}/);
  assert.match(fn(finance, 'applyPartyImport'), /!_partyImportFile\?\.money && \(t\.debit \|\| t\.credit\)\) \{[\s\S]{0,300}?return;/);
  assert.match(extra, /const needsOffset = tab === 'cheques' && count > 0 && !chequeOffset\(\)/);
});
