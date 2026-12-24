const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const app = read('app.js');
const extra = read('app-extra.js');
const finance = read('app-finance.js');

function part(source, start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first + start.length);
  assert.ok(first >= 0 && last > first, start);
  return source.slice(first, last);
}

function fixture() {
  const events = [];
  let seq = 500;
  const context = vm.createContext({
    enDigits: value => String(value).replace(/[۰-۹]/g, digit => '۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)),
    faDigits: String,
    div: (a, b) => Math.trunc(a / b),
    mod: (a, b) => a - Math.trunc(a / b) * b,
    fa: String,
    _mainCurrency: () => 'تومان',
    _nextId: () => seq++,
    _enqueueDurableBusinessDelta: (...args) => events.push(args),
    _daysUntil: () => 5,
    _db: { expenses: [], payments: [], students: [], reminders: [], packages: [], purchases: [], wallet_tx: [], invoices: [], sessions: [] },
  });
  vm.runInContext([
    part(app, 'function gregorianToJalali(', 'function todayJalali('),
    part(app, 'function formatJalali(', 'function calendarDateFieldHtml('),
    part(app, 'function _importCleanName(', '// سطر آخر گزارش هلو'),
    part(app, 'function syncChequeReminder(', 'function chequeFieldsHtml('),
    extra.match(/^const EXPENSE_CATEGORIES = .+$/m)[0],
    part(extra, 'const FINANCE_IMPORT_FIELDS =', 'const _financeImportLastBatch'),
    part(extra, 'function _financialAccountBalance(', 'function _syncStaffPaymentExpense('),
    part(finance, 'function chequeQueueRows(', 'function chequeQueueMatches('),
  ].join('\n'), context);
  context._events = events;
  return context;
}

const plain = value => JSON.parse(JSON.stringify(value));

test('Holoo payable cheques: dates with dots, and names that differ only by a dot, are matched', () => {
  const f = fixture();
  const cols = f._financeImportChequeColumns(['نام طرف‌حساب', 'نام بانك', 'تاريخ سررسيد', 'شماره چك', 'مبلغ']);
  const [{ row, valid }] = f._financeImportChequeRows([['نمونه(ابزار) .', 'كار آفرين', '1405.10.09', '450765', 13100]], cols, true, 'out', [], [], [{ id: 7, name: 'نمونه (ابزار)' }]);
  assert.equal(valid, true);
  assert.deepEqual([row.due, row.amount, row.direction, row.matched_id, row.bank, row.serial], ['1405/10/09', 1310, 'out', 7, 'کار آفرین', '450765']);
});

test('maps income headings, normalizes rials, matches existing students, and keeps customer list clean by default', () => {
  const f = fixture();
  f._db.students.push({ id: 7, name: 'علی', lname: 'رضایی' });
  const cols = f._financeImportIncomeColumns(['تاریخ واریز', 'مبلغ واریز (ریال)', 'نام مشتری', 'نحوه پرداخت', 'شرح تراکنش']);
  assert.deepEqual(plain(cols), { date: 0, amount: 1, customer: 2, method: 3, note: 4 });

  const rows = f._financeImportIncomeRows([
    ['۱۴۰۵/۰۶/۱۵', '۲۵٬۰۰۰٬۰۰۰', 'علی رضایی', 'کارتخوان', 'فروش اول'],
    ['۱۴۰۵/۰۶/۱۸', '۱۰٬۰۰۰٬۰۰۰', 'مشتری گذری', 'انتقال بانکی', 'خرید نقدی'],
    ['۱۴۰۵/۰۶/۱۸', '۱۰٬۰۰۰٬۰۰۰', 'مشتری گذری', 'انتقال بانکی', 'خرید نقدی'],
  ], cols, true, [
    { id: 1, date_jalali: '1405/06/15', amount: 0, cheque: { status: 0, amount: 2500000 }, note: 'فروش اول' },
  ], f._db.students);

  assert.equal(rows[0].valid, true);
  assert.equal(rows[0].duplicate, false);
  assert.equal(rows[0].row.student_id, 7);
  assert.equal(rows[0].row.amount, 2500000);
  assert.equal(rows[1].row.student_id, null);
  assert.equal(rows[1].row.note, 'مشتری گذری — خرید نقدی');
  assert.equal(rows[2].duplicate, true);

  const selected = new Set(rows.filter(r => r.valid && !r.duplicate).map(r => r.index));
  const sel = f._financeImportSelection(rows, selected, '1405/06/01', '1405/06/31');
  assert.equal(sel.chosen.length, 2);
  assert.equal(sel.total, 3500000);

  let id = 100;
  const records = f._financeImportBuildIncomeRecords(sel.chosen, false);
  f._financeImportCommit(f._db, records, null, 'batch-inc-1', 'تومان', () => id++, () => {});
  assert.equal(f._db.students.length, 1);
  assert.equal(f._db.payments.length, 2);
  assert.equal(f._db.payments[0].account_id, null);
  assert.equal(f._financialAccountBalance({ id: 44, opening_balance: 5000 }), 5000);
});

test('optional createCustomers deduplicates new customer names and undo removes only unreferenced imported customers', () => {
  const f = fixture();
  const cols = f._financeImportIncomeColumns(['تاریخ', 'مبلغ', 'مشتری', 'شرح']);
  const rows = f._financeImportIncomeRows([
    ['1405/07/01', 500000, 'سارا احمدی', 'قسط ۱'],
    ['1405/07/05', 300000, 'سارا احمدی', 'قسط ۲'],
    ['1405/07/06', 200000, 'رضا کریمی', 'نقدی'],
  ], cols, false, [], []);
  const records = f._financeImportBuildIncomeRecords(rows, true);
  let id = 200;
  const ids = f._financeImportCommit(f._db, records, null, 'batch-cust', 'تومان', () => id++, () => {});
  assert.equal(f._db.students.length, 2);
  assert.equal(f._db.payments[0].student_id, f._db.payments[1].student_id);

  // Reference رضا کریمی in a package outside this batch so undo must keep him
  const reza = f._db.students.find(s => s.name === 'رضا کریمی');
  f._db.packages.push({ id: 900, student_id: reza.id });

  const deleted = [];
  f._financeImportUndo(f._db, 'batch-cust', (col, row) => deleted.push([col, row.id]), ids);
  assert.equal(f._db.payments.length, 0);
  assert.deepEqual(plain(f._db.students.map(s => s.name)), ['رضا کریمی']);
  assert.ok(deleted.some(([col]) => col === 'students'));
});

test('imports open receivable and payable cheques with reminders, split totals, queue fallback names, and clean undo', () => {
  const f = fixture();
  const cols = f._financeImportChequeColumns(['تاریخ سررسید', 'مبلغ', 'نوع چک', 'طرف حساب', 'شناسه صیادی', 'بانک', 'توضیحات']);
  assert.deepEqual(plain(cols), { due: 0, amount: 1, direction: 2, party: 3, sayad: 4, bank: 5, state: -1, note: 6 });

  const rows = f._financeImportChequeRows([
    ['1405/10/25', '15,000,000', 'دریافتی', 'علی رضایی', '1234567890123456', 'ملت', 'فاکتور ۱'],
    ['1405/11/10', '8,500,000', 'پرداختی', 'پخش البرز', '6543210987654321', 'ملی', 'خرید کالا'],
    ['1405/11/12', '4,000,000', '', 'شرکت دوم', '1234567890123456', 'سپه', 'تکراری با صیادی'],
  ], cols, false, 'out', [], [], []);

  assert.equal(rows[0].row.direction, 'in');
  assert.equal(rows[1].row.direction, 'out');
  assert.equal(rows[2].row.direction, 'out');
  assert.equal(rows[2].duplicate, true);

  const chosen = rows.filter(r => r.valid && !r.duplicate);
  const records = f._financeImportBuildChequeRecords(chosen, '1405/09/29');
  let id = 300;
  // Add an ordinary cheque that must survive undo
  f._db.payments.push({ id: 50, amount: 0, cheque: { due: '1405/12/01', amount: 1000, status: 0, sayad_id: '9999999999999999' } });

  const ids = f._financeImportCommit(f._db, records, '44', 'batch-chq', 'تومان', () => id++, () => {});
  assert.equal(f._db.payments.length, 2);
  assert.equal(f._db.expenses.length, 1);
  assert.equal(f._db.payments[1].amount, 0);
  assert.equal(f._db.payments[1].account_id, null);
  assert.equal(f._db.payments[1].cheque.status, 0);
  assert.equal(f._db.payments[1].cheque.amount, 15000000);
  assert.equal(f._db.expenses[0].source, 'supplier_payment');
  assert.equal(f._db.expenses[0].amount, 0);
  assert.equal(f._db.expenses[0].account_id, null);
  assert.equal(f._db.expenses[0].cheque.amount, 8500000);
  assert.equal(f._db.reminders.length, 2);
  assert.equal(f._financialAccountBalance({ id: 44, opening_balance: 1000 }), 1000);

  // Queue shows issuer/beneficiary names even when student_id/supplier_id is null
  const queue = f.chequeQueueRows(f._db.payments, f._db.expenses, f._db.students);
  assert.ok(queue.some(q => q.direction === 'in' && q.customer === 'علی رضایی'));
  assert.ok(queue.some(q => q.direction === 'out' && q.supplier === 'پخش البرز'));

  // Undo deletes imported cheques and their reminders, leaving ordinary cheque untouched
  const deleted = [];
  f._financeImportUndo(f._db, 'batch-chq', (col, row) => deleted.push([col, row.id]), ids);
  assert.deepEqual(plain(f._db.payments.map(r => r.id)), [50]);
  assert.equal(f._db.expenses.length, 0);
  assert.equal(f._db.reminders.length, 0);
  assert.equal(deleted.filter(([c]) => c === 'reminders').length, 2);
});

test('server guards allow batch undo for payments/reminders/students and open payable cheques for scoped team member', () => {
  const { patchLooksDestructive } = require('../utils/deletedItems');
  const { allowedTeamExpenseImport } = require('../utils/teamTodoMerge');

  const ids = Array.from({ length: 15 }, (_, i) => i + 1);
  const previous = {
    payments: ids.map(id => ({ id, import_source: 'excel_finance', import_batch_id: 'batch-1' })),
    reminders: ids.map(id => ({ id, import_source: 'excel_finance', import_batch_id: 'batch-1' })),
  };
  const tombs = {
    payments: Object.fromEntries(ids.map(id => [id, '2026-12-20T12:00:00Z'])),
    reminders: Object.fromEntries(ids.map(id => [id, '2026-12-20T12:00:00Z'])),
  };
  const patch = {
    collections: { payments: { delete: ids }, reminders: { delete: ids } },
    scalars: { _deletedItems: tombs },
  };
  assert.equal(patchLooksDestructive(previous, patch), false);

  const chequeRow = {
    id: 77,
    amount: 0,
    date_jalali: '1405/09/29',
    account_id: null,
    source: 'supplier_payment',
    category: 'خرید از تامین‌کننده',
    payment_method: 'چک',
    description: 'پخش البرز',
    cheque: { due: '1405/11/10', amount: 8500000, status: 0, sayad_id: '6543210987654321' },
    import_source: 'excel_finance',
    import_batch_id: 'abcdef00-1234-1234-1234-123456789abc',
  };
  const allowed = allowedTeamExpenseImport(
    { expenses: [], financial_accounts: [] },
    { upsert: [chequeRow], delete: [] },
    { permissions: ['dashboard', 'payments'] },
    'staff-1'
  );
  assert.equal(allowed.upsert.length, 1);
  assert.equal(allowed.upsert[0].cheque.amount, 8500000);
  assert.equal(allowed.upsert[0].account_id, null);
});

test('imports debtors and creditors opening balances (client debit, client credit, supplier credit/debit) and cleanly undoes them', () => {
  const f = fixture();
  f._db.students.push({ id: 10, name: 'علی', lname: 'رضایی', phone: '09121234567', wallet: 100000, is_client: true });
  f._db.students.push({ id: 11, name: 'تکراری', lname: 'قدیمی', phone: '09120000000', is_client: true });
  f._db.packages.push({ id: 500, student_id: 11, opening_balance: true, initial_cost: 90000 });

  const cols = f._financeImportBalanceColumns(['نام طرف حساب', 'موبایل', 'نقش', 'مانده بدهکار (ریال)', 'مانده بستانکار (ریال)', 'مانده', 'توضیحات']);
  assert.deepEqual(plain(cols), { name: 0, lname: -1, phone: 1, role: 2, debit: 3, credit: 4, balance: 5, note: 6 });

  const rows = f._financeImportBalanceRows([
    ['علی رضایی', '09121234567', 'مشتری', '0', '5,000,000', '', 'طلب مشتری'],
    ['مریم محمدی', '09129998877', 'مشتری', '30,000,000', '0', '', 'بدهی قبلی'],
    ['پخش البرز', '09127654321', 'تأمین‌کننده', '0', '120,000,000', '', 'بدهی ما'],
    ['شرکت پیش‌پرداخت', '', 'تأمین‌کننده', '', '', '20,000,000 بد', 'پیش پرداخت'],
    ['تکراری قدیمی', '09120000000', 'مشتری', '1,000,000', '0', '', 'نباید دوباره ثبت شود'],
  ], cols, true, 'client', f._db.students, f._db.packages, f._db.wallet_tx, f._db.purchases);

  assert.equal(rows[0].row.matched_id, 10);
  assert.equal(rows[0].row.credit, 500000);
  assert.equal(rows[1].row.matched_id, null);
  assert.equal(rows[1].row.debit, 3000000);
  assert.equal(rows[2].row.asSupplier, true);
  assert.equal(rows[2].row.credit, 12000000);
  assert.equal(rows[3].row.asSupplier, true);
  assert.equal(rows[3].row.debit, 2000000);
  assert.equal(rows[4].duplicate, true);
  assert.equal(rows[4].row.alreadyHasOpening, true);

  const chosen = rows.filter(r => r.valid && !r.duplicate);
  const records = f._financeImportBuildBalanceRecords(chosen, '1405/09/29');
  let id = 800;
  const ids = f._financeImportCommit(f._db, records, '44', 'batch-bal', 'تومان', () => id++, () => {});

  // Existing student got wallet credit, new students created, packages & purchases created
  assert.equal(f._db.students.length, 5);
  assert.equal(f._db.students.find(s => s.id === 10).wallet, 600000);
  assert.equal(f._db.wallet_tx.length, 1);
  assert.equal(f._db.packages.length, 2);
  assert.equal(f._db.packages[1].initial_cost, 3000000);
  assert.equal(f._db.purchases.length, 2);
  assert.equal(f._db.purchases[0].total_amount, 12000000);
  assert.equal(f._db.purchases[1].total_amount, -2000000);
  assert.equal(f._financialAccountBalance({ id: 44, opening_balance: 5000 }), 5000);

  // Undo restores existing student's wallet, removes imported packages/purchases/wallet_tx and newly created students
  const upserted = [];
  f._financeImportUndo(f._db, 'batch-bal', () => {}, ids, (col, row) => upserted.push([col, row.id]));
  assert.equal(f._db.students.length, 2);
  assert.equal(f._db.students.find(s => s.id === 10).wallet, 100000);
  assert.equal(f._db.wallet_tx.length, 0);
  assert.equal(f._db.packages.length, 1);
  assert.equal(f._db.purchases.length, 0);
  assert.ok(upserted.some(([col, sid]) => col === 'students' && sid === 10));

  // Server wipe-guard allows explicit batch undo on packages/purchases/wallet_tx
  const { patchLooksDestructive } = require('../utils/deletedItems');
  const bulkIds = Array.from({ length: 15 }, (_, i) => i + 1);
  const prev = { packages: bulkIds.map(i => ({ id: i, import_source: 'excel_finance', import_batch_id: 'b' })) };
  const tombs = { packages: Object.fromEntries(bulkIds.map(i => [i, '2026-12-20T12:00:00Z'])) };
  assert.equal(patchLooksDestructive(prev, { collections: { packages: { delete: bulkIds } }, scalars: { _deletedItems: tombs } }), false);
});

