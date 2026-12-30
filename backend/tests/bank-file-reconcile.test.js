// مغایرت‌گیری با فایل بانک / کارت‌خوان: خواندن فایل، موتور تطبیق و اتصال به برنامه.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const extra = read('app-extra.js');
const app = read('app.js');
const XLSX = require('../../xlsx.full.min.js');

const fn = (source, name) => {
  const match = source.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?\\n\\}`, 'm'));
  assert.ok(match, name);
  return match[0];
};
const engine = extra.slice(extra.indexOf('// ── موتور تطبیق ──'), extra.indexOf('// ── پایان موتور تطبیق ──'));
const imports = ['_financeImportDigits', '_financeImportText', '_financeImportDate'].map(name => fn(extra, name)).join('\n');

function load(globals = {}, more = '') {
  const context = vm.createContext({ console, Date, ...globals });
  vm.runInContext([read('jalali.js'), imports, engine, more].join('\n'), context);
  return context;
}
const plain = value => JSON.parse(JSON.stringify(value));

const HEAD = ['تاریخ', 'شرح', 'واریز (ریال)', 'برداشت (ریال)', 'مانده (ریال)', 'شماره پیگیری'];
function bankRows(ctx, body, { head = HEAD, unit = 'rial', main = 'تومان' } = {}) {
  return ctx._bankRecRows(body, ctx._bankRecColumns(head), unit, main, 2);
}
const book = (ctx, id, date, amount, refs = []) => ({ id, day: ctx._bankRecDay(date), date, amount, refs });
const pairsOf = result => plain(result.matched.map(item => [item.bank.index, item.book.id]));

test('exact match in Rial against Toman records, deposits and withdrawals', () => {
  const ctx = load();
  const rows = bankRows(ctx, [
    ['۱۴۰۵/۱۰/۰۱', 'انتقال کارت به کارت', '۱۲,۰۰۰,۰۰۰', '', '۵۰,۰۰۰,۰۰۰', '123456'],
    ['1405/10/02', 'خرید', '', '3,500,000', '46,500,000', '123457'],
    ['1405/10/03', 'کارمزد', 0, 7200, 46492800, 123458],
  ]);
  assert.deepEqual(plain(rows.map(row => [row.date, row.amount, row.state])),
    [['1405/10/01', 1200000, 'ok'], ['1405/10/02', -350000, 'ok'], ['1405/10/03', -720, 'ok']]);
  const result = ctx._bankRecMatch(rows, [book(ctx, 'income-1', '1405/10/01', 1200000), book(ctx, 'expense-1', '1405/10/02', -350000), book(ctx, 'income-2', '1405/10/02', 350000)]);
  assert.deepEqual(pairsOf(result), [[0, 'income-1'], [1, 'expense-1']]);
  // برداشت با دریافت هم‌مبلغ جفت نمی‌شود.
  assert.deepEqual(plain(result.openBank.map(row => row.amount)), [-720]);
  assert.deepEqual(plain(result.openBook.map(row => row.id)), ['income-2']);
  assert.equal(result.diff, -720 - 350000);
});

test('units: Rial and Toman files, Rial and Toman accounts', () => {
  const ctx = load();
  const amount = (unit, main) => bankRows(ctx, [['1405/10/01', '', '1,500,000', '', '', '']], { unit, main })[0].amount;
  assert.equal(amount('rial', 'تومان'), 150000);
  assert.equal(amount('toman', 'تومان'), 1500000);
  assert.equal(amount('rial', 'ریال'), 1500000);
  assert.equal(amount('toman', 'ریال'), 15000000);
  assert.equal(ctx._bankRecMoney(10.5, 'rial', 'دلار'), 10.5);
});

test('card terminal settlement one day later still matches; beyond the window it does not', () => {
  const ctx = load();
  const rows = bankRows(ctx, [['1405/10/02', 'تسویه پایانه', '9,000,000', '', '', ''], ['1405/10/08', 'تسویه پایانه', '5,000,000', '', '', '']]);
  const records = [book(ctx, 'income-1', '1405/10/01', 900000), book(ctx, 'income-2', '1405/10/04', 500000)];
  const result = ctx._bankRecMatch(rows, records);
  assert.deepEqual(pairsOf(result), [[0, 'income-1']]);
  assert.equal(result.matched[0].lag, 1);
  assert.equal(result.openBook[0].far.index, 1);
  assert.equal(ctx._bankRecMatch(rows, records, { days: 0 }).matched.length, 0);
  // مرز ماه: ۳۰ آذر به ۱ دی
  assert.equal(ctx._bankRecDay('1405/10/01') - ctx._bankRecDay('1405/09/30'), 1);
});

test('the same price every day with a one-day delay pairs every row', () => {
  const ctx = load();
  const rows = bankRows(ctx, ['02', '03', '04', '05'].map(day => ['1405/10/' + day, 'تسویه', '2,000,000', '', '', '']));
  const records = ['01', '02', '03', '04'].map(day => book(ctx, 'income-' + day, '1405/10/' + day, 200000));
  const result = ctx._bankRecMatch(rows, records, { days: 1 });
  assert.deepEqual(plain(result.matched.map(item => item.lag)), [1, 1, 1, 1]);
  assert.equal(result.openBank.length + result.openBook.length, 0);
});

test('repeated amount on one day: one record is used once, the leftover stays open', () => {
  const ctx = load();
  const line = ['1405/10/05', 'خرید کارتی', '3,000,000', '', '', ''];
  const missing = ctx._bankRecMatch(bankRows(ctx, [line, line, line]), [book(ctx, 'income-1', '1405/10/05', 300000), book(ctx, 'income-2', '1405/10/05', 300000)]);
  assert.equal(missing.matched.length, 2);
  assert.equal(new Set(missing.matched.map(item => item.book.id)).size, 2);
  assert.deepEqual(plain(missing.openBank.map(row => row.twins)), [{ bank: 3, book: 2 }]);
  assert.equal(missing.diff, 300000);
  const double = ctx._bankRecMatch(bankRows(ctx, [line]), [book(ctx, 'income-1', '1405/10/05', 300000), book(ctx, 'income-2', '1405/10/05', 300000)]);
  assert.equal(double.matched.length, 1);
  assert.deepEqual(plain(double.openBook.map(row => row.twins)), [{ bank: 1, book: 2 }]);
});

test('a shared tracking number decides between equal amounts and beats the closer date', () => {
  const ctx = load();
  const rows = bankRows(ctx, [['1405/10/05', '', '4,000,000', '', '', '00778899'], ['1405/10/05', '', '4,000,000', '', '', '554433']]);
  const refs = text => ctx._bankRecRefs(text, 400000);
  const result = ctx._bankRecMatch(rows, [
    book(ctx, 'income-a', '1405/10/05', 400000, refs('قسط دوم · پیگیری: 554433')),
    book(ctx, 'income-b', '1405/10/01', 400000, refs('پیگیری: ۷۷۸۸۹۹')),
  ]);
  assert.deepEqual(pairsOf(result).sort(), [[0, 'income-b'], [1, 'income-a']]);
  assert.ok(result.matched.every(item => item.by === 'ref'));
  // تاریخ، ساعت و خود مبلغ شماره پیگیری نیست.
  assert.deepEqual(plain(ctx._bankRecRefs('1405/10/08 12:30:15 مبلغ 4,000,000 یا 400000 و 4000000 سند 98765', 400000)), ['98765']);
});

test('an unmatched pair stays apart and the row finds another partner', () => {
  const ctx = load();
  const rows = bankRows(ctx, [['1405/10/05', '', '4,000,000', '', '', '']]);
  const records = [book(ctx, 'income-1', '1405/10/05', 400000), book(ctx, 'income-2', '1405/10/06', 400000)];
  assert.deepEqual(pairsOf(ctx._bankRecMatch(rows, records)), [[0, 'income-1']]);
  assert.deepEqual(pairsOf(ctx._bankRecMatch(rows, records, { rejected: new Set(['0|income-1']) })), [[0, 'income-2']]);
});

test('records outside the file period are not called missing; other accounts only raise a warning', () => {
  const ctx = load();
  const rows = bankRows(ctx, [['1405/10/05', '', '4,000,000', '', '', ''], ['1405/10/10', '', '1,000,000', '', '', '']]);
  const result = ctx._bankRecMatch(rows, [book(ctx, 'income-old', '1405/09/01', 70000), book(ctx, 'income-new', '1405/10/11', 80000), book(ctx, 'income-late', '1405/10/09', 90000)],
    { others: [book(ctx, 'income-else', '1405/10/05', 400000)] });
  assert.deepEqual(plain(result.openBook.map(row => [row.id, row.late])), [['income-late', true]]);
  assert.equal(result.openBank[0].elsewhere.id, 'income-else');
  assert.equal(result.openBank[1].elsewhere, null);
  assert.equal(result.matched.length, 0);
});

test('a lump terminal settlement equals all receipts of a day, or of a closed weekend', () => {
  const ctx = load();
  const pay = (id, date, amount, card = true) => ({ ...book(ctx, 'income-' + id, date, amount), kind: 'income', card });
  const lump = (date, rial) => bankRows(ctx, [[date, 'تسویه پایانه', rial, '', '', '']]);
  const records = [pay(1, '1405/10/04', 300000), pay(2, '1405/10/04', 450000), pay(3, '1405/10/04', 900000, false), pay(4, '1405/10/03', 250000)];
  const members = result => plain(result.matched.map(item => [item.by, item.lag, item.book.members.map(row => row.id)]));
  // کارت‌به‌کارتِ همان روز جزو تسویه دستگاه نیست.
  const day = ctx._bankRecMatch(lump('1405/10/05', '7,500,000'), records);
  assert.deepEqual(members(day), [['bulk', 1, ['income-1', 'income-2']]]);
  assert.equal(day.diff, 0);
  assert.deepEqual(members(ctx._bankRecMatch(lump('1405/10/05', '10,000,000'), records)), [['bulk', 1, ['income-4', 'income-1', 'income-2']]]);
  assert.deepEqual(members(ctx._bankRecMatch(lump('1405/10/04', '16,500,000'), records)), [['bulk', 0, ['income-1', 'income-2', 'income-3']]]);
  // جمع اتفاقیِ چند تا از دریافت‌ها، تاریخ بعد از واریز، و خارج از فاصله مجاز پذیرفته نیست.
  for (const [date, rial] of [['1405/10/05', '12,000,000'], ['1405/10/03', '7,500,000'], ['1405/10/08', '7,500,000']]) {
    assert.equal(ctx._bankRecMatch(lump(date, rial), records).matched.length, 0, date + rial);
  }
  const apart = ctx._bankRecMatch(lump('1405/10/05', '7,500,000'), records, { rejected: new Set(['0|' + day.matched[0].book.id]) });
  assert.equal(apart.matched.length, 0);
  assert.equal(apart.openBank.length, 1);
  // ردیفی که تک‌به‌تک جفت شده، دوباره در جمع نمی‌آید.
  const both = ctx._bankRecMatch(bankRows(ctx, [['1405/10/04', '', '3,000,000', '', '', ''], ['1405/10/05', '', '7,500,000', '', '', '']]), records);
  assert.deepEqual(plain(both.matched.map(item => item.by)), ['date']);
  assert.equal(both.openBank.length, 1);
});

test('a lump deposit whose sales sit on the terminal account is reported as a missing transfer', () => {
  const ctx = load();
  const rows = bankRows(ctx, [['1405/10/05', 'تسویه', '7,500,000', '', '', '']]);
  const others = [300000, 450000].map((amount, i) => ({ ...book(ctx, 'income-' + i, '1405/10/04', amount), kind: 'income', terminal: '2' }));
  const result = ctx._bankRecMatch(rows, [], { others });
  assert.equal(result.matched.length, 0);
  assert.equal(result.openBank[0].bulk.members.length, 2);
  assert.equal(ctx._bankRecMatch(rows, [], { others: others.map(row => ({ ...row, terminal: null })) }).openBank[0].bulk, null);
});

test('common Iranian bank and terminal headers are recognised', () => {
  const ctx = load();
  const named = head => Object.fromEntries(Object.entries(plain(ctx._bankRecColumns(head))).filter(([, at]) => at >= 0).map(([field, at]) => [field, head[at]]));
  assert.deepEqual(named(['ردیف', 'تاريخ', 'ساعت', 'شماره سند', 'شرح عملیات', 'بدهکار', 'بستانکار', 'مانده']),
    { date: 'تاريخ', deposit: 'بستانکار', withdraw: 'بدهکار', desc: 'شرح عملیات', ref: 'شماره سند' });
  assert.deepEqual(named(['تاریخ و ساعت', 'مبلغ واریز (ریال)', 'مبلغ برداشت (ریال)', 'مانده حساب', 'نام واریز کننده', 'توضیحات', 'کد رهگیری']),
    { date: 'تاریخ و ساعت', deposit: 'مبلغ واریز (ریال)', withdraw: 'مبلغ برداشت (ریال)', desc: 'توضیحات', ref: 'کد رهگیری' });
  assert.deepEqual(named(['تاریخ', 'مبلغ', 'بد/بس', 'شرح']), { date: 'تاریخ', amount: 'مبلغ', kind: 'بد/بس', desc: 'شرح' });
  // گزارش کارت‌خوان: تاریخ و مبلغ خود تراکنش، نه تسویه و کارمزد
  assert.deepEqual(named(['شماره پایانه', 'تاریخ تسویه', 'تاریخ تراکنش', 'مبلغ کارمزد', 'مبلغ تراکنش', 'مبلغ واریز', 'شماره مرجع', 'وضعیت تراکنش', 'نوع تراکنش']),
    { date: 'تاریخ تراکنش', amount: 'مبلغ تراکنش', kind: 'نوع تراکنش', ref: 'شماره مرجع', status: 'وضعیت تراکنش' });
  assert.equal(ctx._bankRecHeaderRow([['صورتحساب بانک نمونه'], ['شماره حساب', '123'], [], ['تاریخ', 'شرح', 'بدهکار', 'بستانکار', 'مانده'], ['1405/10/01']]), 3);
  assert.equal(ctx._bankRecHeaderRow([['نام', 'تلفن']]), -1);
});

test('dates and amounts in the shapes banks export', () => {
  const ctx = load();
  for (const value of ['۱۴۰۵/۱۰/۰۸', '1405-10-08 14:30:22', '14:30 1405/10/8', '08/10/1405', '14051008', 14051008, '14051008143022', '05/10/08', '2026/12/29', '2026-12-29T10:00', 46385, 46385.99]) {
    assert.equal(ctx._bankRecDate(value), '1405/10/08', String(value));
  }
  for (const value of ['', 'جمع', '1405/13/01', '123456789012']) assert.equal(ctx._bankRecDate(value), '', String(value));
  for (const [value, want] of [['1,200,000', 1200000], ['۱٬۲۰۰٬۰۰۰ ریال', 1200000], ['-500', -500], ['500-', -500], ['(1,000)', -1000], ['', 0], ['-', 0], [2500, 2500], ['1,20', null], ['abc', null]]) {
    assert.equal(ctx._bankRecAmount(value), want, String(value));
  }
});

test('single amount column takes its sign from the type; failed, blank and broken rows are separated', () => {
  const ctx = load();
  const head = ['تاریخ', 'مبلغ', 'نوع تراکنش', 'وضعیت'];
  const rows = bankRows(ctx, [
    ['1405/10/01', '1,000,000', 'برداشت', 'موفق'], ['1405/10/01', '1,000,000', 'واریز', 'موفق'], ['1405/10/01', '1,000,000', 'خرید', 'موفق'],
    ['1405/10/01', '1,000,000', 'برگشت از خرید', ''], ['1405/10/01', '1,000,000', 'خرید', 'نا موفق'], ['', '', '', ''], ['بدون تاریخ', '5,000', '', ''], ['1405/10/01', 'نامعلوم', '', ''], ['1405/10/01', '', '', ''],
  ], { head });
  assert.deepEqual(plain(rows.map(row => row.state)), ['ok', 'ok', 'ok', 'ok', 'failed', 'skip', 'bad', 'bad', 'skip']);
  assert.deepEqual(plain(rows.slice(0, 4).map(row => row.amount)), [-100000, 100000, 100000, -100000]);
  assert.equal(rows[6].line, 8);
});

test('thousands of rows, also with one repeated amount, finish quickly and pair fully', () => {
  const ctx = load();
  const day = i => `1405/${String(1 + Math.floor(i / 250) % 10).padStart(2, '0')}/${String(1 + i % 28).padStart(2, '0')}`;
  const body = Array.from({ length: 5000 }, (_, i) => [day(i), '', i % 2 ? '1,000,000' : String(10000 * (i + 1)), '', '', '']);
  const rows = bankRows(ctx, body);
  const records = rows.map((row, i) => ({ id: 'income-' + i, day: row.day, amount: row.amount, refs: [] }));
  const start = Date.now();
  const result = ctx._bankRecMatch(rows, records);
  assert.equal(result.matched.length, 5000);
  assert.ok(Date.now() - start < 5000);
});

test('real files: xlsx with a title block, old Windows CSV and an HTML table named .xls', async () => {
  const more = [fn(app, '_archiveDecodeText'), fn(extra, '_bankRecReadFile')].join('\n');
  const ctx = load({ XLSX, TextDecoder, Uint8Array, TP_MAX_ATTACHMENT_BYTES: 1e7, loadXlsxLibrary: async () => XLSX }, more);
  const file = data => { const bytes = new Uint8Array(data); return { size: bytes.length, arrayBuffer: async () => bytes.slice().buffer }; };
  const parse = async data => {
    const [{ matrix }] = await ctx._bankRecReadFile(file(data));
    const header = ctx._bankRecHeaderRow(matrix);
    return { header, rows: plain(ctx._bankRecRows(matrix.slice(header + 1), ctx._bankRecColumns(matrix[header]), 'rial', 'تومان', header + 2).filter(row => row.state === 'ok').map(row => [row.line, row.date, row.amount, row.refs])) };
  };
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['صورتحساب'], [], ['تاریخ', 'شرح', 'بدهکار', 'بستانکار', 'شماره پیگیری'], [46385, 'واریز', '', 1200000, 778899]]);
  sheet.A4.z = 'yyyy/mm/dd';
  XLSX.utils.book_append_sheet(book, sheet, 'گردش');
  const want = [['1405/10/08', 120000, ['778899']]];
  assert.deepEqual(await parse(XLSX.write(book, { type: 'array', bookType: 'xlsx' })), { header: 2, rows: [[4, ...want[0]]] });

  // همان کدگذاری اکسل ویندوز فارسی
  const table = new Map(Array.from({ length: 256 }, (_, i) => [new TextDecoder('windows-1256').decode(Uint8Array.of(i)), i]));
  const csv = 'تاريخ,شرح,بدهکار,بستانکار,شماره پيگيري\r\n1405/10/08,واريز,0,"1,200,000",778899\r\n'.replace(/ی/g, 'ي');
  assert.deepEqual(await parse(Uint8Array.from(csv, ch => table.get(ch) ?? 63)), { header: 0, rows: [[2, ...want[0]]] });

  const html = '<html><meta charset="utf-8"><table><tr><td>تاریخ</td><td>شرح</td><td>بدهکار</td><td>بستانکار</td><td>شماره پیگیری</td></tr><tr><td>1405/10/08</td><td>واریز</td><td>0</td><td>1,200,000</td><td>778899</td></tr></table></html>';
  assert.deepEqual(await parse(new TextEncoder().encode(html)), { header: 0, rows: [[2, ...want[0]]] });
});

test('the book side: signs, transfers, pending cheques, other accounts and salary mirrors', () => {
  const names = ['loanAmountIn', '_financialTransactionRows', '_ftRowMatchesAccount', '_ftSignedAmountForAccount', '_bankRecBook'];
  const db = {
    financial_accounts: [{ id: 1, name: 'ملت' }, { id: 2, name: 'پوز' }], students: [{ id: 9, name: 'رضا' }], staff: [], staff_payments: [], loans: [],
    payments: [{ id: 1, student_id: 9, account_id: 1, amount: 500, date_jalali: '1405/10/01', note: 'پیگیری: 445566' }, { id: 2, student_id: 9, account_id: null, amount: 700, date_jalali: '1405/10/01' },
      { id: 3, student_id: 9, account_id: 1, amount: 50, currency: 'دلار', date_jalali: '1405/10/01' }, { id: 4, account_id: 1, amount: 0, cheque: { status: 0, amount: 90 }, date_jalali: '1405/10/01' }],
    expenses: [{ id: 5, account_id: 1, amount: 300, date_jalali: '1405/10/02', source: 'supplier_payment', supplier_id: 4, cheque: { status: 0 } },
      { id: 6, account_id: 1, amount: 900, date_jalali: '1405/10/02', source: 'staff_payment', staff_payment_id: 77 }],
    account_transfers: [{ id: 7, from_account_id: 2, to_account_id: 1, amount: 1000, date_jalali: '1405/10/03' }],
  };
  const ctx = load({ _db: db, _mainCurrency: () => 'تومان', fa: String, _jalaliKey: value => Number(String(value).replace(/\D/g, '')) }, names.map(name => fn(extra, name)).join('\n'));
  const { own, others, foreign } = ctx._bankRecBook(1);
  assert.deepEqual(plain(own.map(row => [row.id, row.amount])).sort(), [['expense-5', -300], ['income-1', 500], ['salary-x6', -900], ['transfer-7', 1000]]);
  assert.deepEqual(plain(own.find(row => row.id === 'income-1').refs), ['445566']);
  const cheque = own.find(row => row.id === 'expense-5');
  assert.equal(cheque.pending, true);
  assert.equal(cheque.supplier, 4);
  assert.deepEqual(plain(others.map(row => row.id)), ['income-2']);
  assert.equal(foreign, 1);
  assert.deepEqual(plain(ctx._bankRecBook(2).own.map(row => row.amount)), [-1000]);
});

test('entry button, privacy, permissions, return path and guide are wired', () => {
  const reconcile = fn(extra, 'openAccountReconcile');
  assert.match(reconcile, /ورود فایل صورتحساب بانک \/ کارت‌خوان \(اکسل\/CSV\)/);
  assert.match(reconcile, /_canImportFinance\(\)[^\n]*openBankReconcile/);
  assert.match(reconcile, /rec-actual/);
  assert.match(fn(extra, 'openBankReconcile'), /if \(!_canImportFinance\(\)\)/);
  const part = extra.slice(extra.indexOf('// ── موتور تطبیق ──'), extra.indexOf('// ── گزارش سود و زیان (Profit'));
  assert.doesNotMatch(part, /fetch\(|_apiFetch|localStorage|indexedDB|\/api\/|_save\(/);
  assert.match(fn(app, 'closeModal'), /_bankRecReturning\(\)[\s\S]*innerHTML = ''[\s\S]*if \(bankRecBack\) _bankRecReturn\(\)/);
  assert.match(fn(extra, 'openFinancialAccounts'), /_bankRecReturning\(\)\) return _bankRecOpen\(\)/);
  const { TP_GUIDE } = require('../../app-guide.js');
  const topic = TP_GUIDE.find(item => item.id === 'bank-reconcile');
  assert.ok(topic);
  assert.ok(read('backend/utils/aiGuideQuery.js').includes(`«${topic.title}»`));
});
