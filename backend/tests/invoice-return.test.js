// مرجوعی چند قلم از فاکتور قطعی: سقف تعداد، مبلغ، مانده، عودت وجه، انبار، بستن صندوق و ابطال بعد از مرجوعی
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');
const { protectInvoiceRows, transactInvoice } = require('../utils/invoices');
const { loadWorkspaceDocument, writeWorkspaceDocument } = require('../utils/documentStore');
const { studentListSummaryDebt } = require('../utils/studentFinanceSummary');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const allocations = read('app-allocations.js');
const fn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  return source.slice(start, source.indexOf('\n}', start) + 2) + '\n';
};
const plain = value => JSON.parse(JSON.stringify(value));
const key = date => Number(String(date || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\D/g, '')) || 0;
const INVOICE = 'invoice-request-1';

function fixture(t, { payment = 0, extra = {}, sale = {} } = {}) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  writeWorkspaceDocument(db, 'owner', {
    meta: { modules: { invoices: true }, mainCurrency: 'تومان' }, students: [{ id: 1, name: 'سارا', lname: 'نمونه' }, { id: 2, name: 'دیگری' }],
    package_types: [{ id: 1, label: 'دستکش', unit: 'count', track_stock: true, stock_qty: 10 }, { id: 2, label: 'پارچه', unit: 'kg', track_stock: true, stock_qty: 8 }, { id: 3, label: 'نصب', unit: 'count' }],
    stock_moves: [{ id: 'o1', type_id: 1, delta: 10, qty_after: 10, reason: 'opening' }, { id: 'o2', type_id: 2, delta: 8, qty_after: 8, reason: 'opening' }],
    financial_accounts: [{ id: 5, name: 'صندوق', type: 'cash' }, { id: 6, name: 'دلاری', currency: 'USD' }], packages: [], payments: [], ...extra,
  });
  const act = (action, input = {}) => transactInvoice(db, 'owner', 'owner', action, { id: INVOICE, ...input }, { recordStock: true });
  const data = () => loadWorkspaceDocument(db, 'owner').data;
  // ۳ دستکش ۱۰۰ی، ۲٫۵ کیلو پارچه ۴۰ی، یک نصب ۱۰۰ی؛ تخفیف کل ۵۰ ← جمع ۴۵۰
  const made = act('final', { student_id: 1, currency: 'تومان', date_jalali: '1405/10/01', due_date_jalali: '1405/11/01', discount: 50, initial_payment: payment,
    lines: [{ type_id: 1, quantity: 3, unit_price: 100 }, { type_id: 2, quantity: 2.5, unit_price: 40 }, { type_id: 3, quantity: 1, unit_price: 100 }], ...sale }).invoice;
  let n = 0;
  const back = (lines, more = {}) => act('return', { return_id: `return-request-${++n}xx`, settlement: 'credit', date_jalali: '1405/10/08',
    lines: Object.entries(lines).map(([line, quantity]) => ({ line: Number(line), quantity })), ...more });
  const balance = () => { const d = data(); return studentListSummaryDebt(d.students[0], d.packages, d.payments).balance; };
  const stock = () => data().package_types.slice(0, 2).map(row => row.stock_qty);
  return { db, act, data, made, back, balance, stock };
}

test('returning more than was sold, in one go or over several returns, is refused and changes nothing', t => {
  const { back, data } = fixture(t);
  const before = data();
  for (const lines of [{ 0: 4 }, { 0: 1, 1: 2.501 }]) assert.throws(() => back(lines), /invoice_return_too_many/);
  for (const lines of [{ 0: 0 }, { 0: -1 }, { 0: 1.5 }, { 1: 0.0001 }]) assert.throws(() => back(lines), /invalid_invoice_quantity/);
  assert.throws(() => back({}), /invalid_invoice_return_line/);
  assert.throws(() => back({ 9: 1 }), /invalid_invoice_return_line/);
  assert.throws(() => back({ 0: 1 }, { lines: [{ line: 0, quantity: 2 }, { line: 0, quantity: 1 }] }), /invalid_invoice_return_line/);
  assert.throws(() => back({ 0: 1 }, { settlement: 'gift' }), /invalid_invoice_return_settlement/);
  assert.deepEqual(data(), before);
  back({ 0: 2 });
  assert.throws(() => back({ 0: 2 }), /invoice_return_too_many/);
  back({ 0: 1 });
  assert.throws(() => back({ 0: 1 }), /invoice_return_too_many/);
});

test('the invoice, its number and its sale rows stay as they were; the return is a separate negative row', t => {
  const { made, back, data } = fixture(t);
  const sales = data().packages;
  const { invoice, return: entry } = back({ 0: 1, 1: '۱٫۵' }, { reason: 'سایز نامناسب' });
  const { returns, updated_at: a, ...rest } = invoice;
  const { updated_at: b, ...original } = made;
  assert.deepEqual(rest, original);
  assert.deepEqual([returns.length, entry.number, entry.reason, entry.date_jalali], [1, 1, 'سایز نامناسب', '1405/10/08']);
  const after = data().packages;
  assert.deepEqual(after.filter(row => !row.sale_return), sales);
  assert.deepEqual(after.filter(row => row.sale_return).map(row => [row.type_label, row.quantity, row.total_amount, row.start_date, row.invoice_number]),
    [['مرجوعی: دستکش', -1, -90, '1405/10/08', made.number], ['مرجوعی: پارچه', -1.5, -54, '1405/10/08', made.number]]);
});

test('amounts follow the discounted price and several returns of one line add up to exactly its net', t => {
  const { made, back, balance, data } = fixture(t, { sale: { lines: [{ type_id: 1, quantity: 3, unit_price: 100 }, { type_id: 3, quantity: 1, unit_price: 101 }], discount: 51 } });
  const amounts = [1, 1, 1].map(quantity => back({ 0: quantity }).return.amount);
  assert.equal(amounts.reduce((a, b) => a + b, 0), made.lines[0].net);
  back({ 1: 1 });
  assert.equal(balance(), 0);
  assert.equal(data().packages.reduce((sum, row) => sum + row.total_amount, 0), 0);
});

test('the same request twice (retry after a lost answer) makes one return', t => {
  const { act, data, stock } = fixture(t, { payment: 450 });
  const request = { return_id: 'return-request-same', settlement: 'refund', method: 'نقدی', account_id: 5, date_jalali: '1405/10/08', lines: [{ line: 0, quantity: 1 }] };
  assert.deepEqual(act('return', request).return, act('return', request).return);
  assert.deepEqual([data().invoices[0].returns.length, data().payments.filter(row => row.amount < 0).length, stock()[0]], [1, 1, 8]);
});

test('stock comes back by exactly the returned quantity, with its own document, also when tracking started after the sale', t => {
  const { back, stock, data } = fixture(t);
  assert.deepEqual(stock(), [7, 5.5]);
  back({ 0: 2, 1: 0.75, 2: 1 });
  assert.deepEqual(stock(), [9, 6.25]);
  const moves = data().stock_moves.filter(row => row.ref_type === 'invoice_return');
  assert.deepEqual(moves.map(row => [row.type_id, row.delta, row.reason]), [[1, 2, 'void_return'], [2, 0.75, 'void_return']]);
  assert.match(moves[0].note, /مرجوعی فاکتور 1/);
  back({ 0: 1 });
  assert.deepEqual(stock(), [10, 6.25]);

  const late = fixture(t, { extra: { package_types: [{ id: 1, label: 'دستکش', unit: 'count' }, { id: 2, label: 'پارچه', unit: 'kg' }, { id: 3, label: 'نصب', unit: 'count' }], stock_moves: [] } });
  const doc = late.data();
  Object.assign(doc.package_types[0], { track_stock: true, stock_qty: 4, track_stock_since: new Date(Date.now() - 1000).toISOString() });
  doc.stock_moves = [{ id: 'o', type_id: 1, delta: 4, qty_after: 4, reason: 'opening' }];
  writeWorkspaceDocument(late.db, 'owner', doc);
  late.back({ 0: 1 });
  assert.equal(late.stock()[0], 5);
});

test('deduct lowers the open balance, the rest becomes credit, and a covered invoice closes its reminder', t => {
  const { back, balance, data } = fixture(t, { payment: 300 }); // مانده ۱۵۰
  const first = back({ 0: 1 }, { settlement: 'deduct' }).return; // ۹۰
  assert.deepEqual([first.deducted, first.credited, first.refunded, balance()], [90, 0, 0, 60]);
  assert.equal(data().reminders[0].done, false);
  const second = back({ 0: 1 }, { settlement: 'deduct' }).return;
  assert.deepEqual([second.deducted, second.credited, balance()], [60, 30, -30]);
  assert.equal(data().reminders[0].done, true);
  assert.throws(() => back({ 2: 1 }, { settlement: 'deduct' }), /invoice_return_no_balance/);
});

test('credit leaves the money with us; refund hands it back and needs a real receipt, method and matching account', t => {
  const credit = fixture(t, { payment: 450 });
  credit.back({ 0: 1 });
  assert.deepEqual([credit.balance(), credit.data().payments.some(row => row.amount < 0)], [-90, false]);

  const paid = fixture(t, { payment: 450 });
  const refund = { settlement: 'refund', method: 'نقدی', account_id: 5 };
  assert.throws(() => paid.back({ 0: 1 }, { ...refund, method: 'چک' }), /invalid_invoice_payment_method/);
  assert.throws(() => paid.back({ 0: 1 }, { ...refund, account_id: 6 }), /invalid_invoice_account/);
  const { return: entry } = paid.back({ 0: 1 }, refund);
  const row = paid.data().payments.at(-1);
  assert.deepEqual([row.amount, row.method, row.account_id, row.date_jalali, row.invoice_return_id, row.package_id], [-90, 'نقدی', 5, '1405/10/08', entry.id, null]);
  assert.equal(paid.balance(), 0);
  assert.throws(() => fixture(t).back({ 0: 1 }, refund), /invoice_refund_exceeds_receipts/);
});

test('a pending cheque counts as cover, so only what is really open can be deducted', t => {
  const { db, back, data, made } = fixture(t);
  const doc = data();
  doc.payments.push({ id: 90, student_id: 1, package_id: null, amount: 0, currency: 'تومان', allocations: [{ invoice_id: made.id, amount: 400 }], cheque: { status: 0, amount: 400 } });
  writeWorkspaceDocument(db, 'owner', doc);
  const entry = back({ 0: 1 }, { settlement: 'deduct' }).return;
  assert.deepEqual([entry.deducted, entry.credited], [50, 40]);
});

test('void after a return: goods come back once in total and the customer keeps exactly what is still theirs', t => {
  const { act, back, data, balance } = fixture(t, { payment: 450 });
  back({ 0: 1 }, { settlement: 'refund', method: 'نقدی', account_id: 5 });
  back({ 2: 1 });
  const { receipt_revision } = act('preview');
  act('void', { reason: 'اشتباه', receipt_revision });
  const after = data();
  assert.deepEqual([after.packages.length, balance()], [0, -360]); // ۴۵۰ گرفته‌ایم، ۹۰ پس داده‌ایم
  assert.throws(() => back({ 0: 1 }), /invoice_not_final/);

  // برنامه مدیر: ابطال همه تعداد را برمی‌گرداند و مرجوعی قبلی را خنثی می‌کند؛ جمع دو بار حساب نمی‌شود.
  const ctx = vm.createContext({ ...require('../../app-allocations'), _db: { package_types: after.package_types, stock_moves: after.stock_moves }, _todayJalali: () => [1405, 10, 8], _formatJalali: (...p) => p.join('/'), _stockNegativeWarning() {}, console });
  vm.runInContext(app.match(/const STOCK_MOVE_REASONS = [^\n]+/)[0] + '\n' + ['_stockQty', '_stockMoveId', '_stockToday', '_recordStockMove', '_syncStockForRef', '_stockLinesFromInvoice', '_stockWritable', '_stockSyncRef', '_undoInvoiceReturnStock'].map(n => fn(app, n)).join(''), ctx);
  const voided = after.invoices[0];
  ctx._stockSyncRef('invoice', voided.id, ctx._stockLinesFromInvoice(voided), { reason: 'sale' });
  ctx._undoInvoiceReturnStock(voided, 'ابطال');
  assert.deepEqual(plain(ctx._db.package_types.slice(0, 2).map(row => row.stock_qty)), [10, 8]);
  ctx._undoInvoiceReturnStock(voided, 'ابطال');
  assert.equal(ctx._db.package_types[0].stock_qty, 10);
});

test('an old device cannot drop or edit a return, and only final invoices accept one', t => {
  const { act, back, data } = fixture(t);
  const old = data();
  back({ 0: 1 });
  const current = data();
  const merged = protectInvoiceRows(current, structuredClone(old));
  assert.equal(merged.invoices[0].returns.length, 1);
  assert.equal(merged.packages.filter(row => row.sale_return).length, 1);
  assert.throws(() => act('return', { id: 'missing-invoice-id', return_id: 'return-request-99x', lines: [] }), /invoice_not_final/);
});

test('cancelling a return puts money, stock, reminder and the returnable quantity back, and keeps the record', t => {
  for (const settlement of ['deduct', 'credit', 'refund']) {
    const { act, back, data, balance, stock } = fixture(t, { payment: 360 }); // مانده ۹۰
    const start = data();
    const was = [balance(), stock()];
    const { return: entry } = back({ 0: 1, 1: 0.5 }, { settlement, method: 'نقدی', account_id: 5 });
    assert.notDeepEqual([balance(), stock()], was);
    assert.equal(data().reminders[0].done, settlement === 'deduct');
    const cancel = () => act('cancel-return', { return_id: entry.id });
    const done = cancel().return;
    assert.ok(done.cancelled_at);
    const after = data();
    assert.deepEqual([balance(), stock()], was, settlement);
    assert.deepEqual([after.packages, after.payments], [start.packages, start.payments]);
    assert.equal(after.reminders[0].done, false);
    assert.deepEqual([after.invoices[0].returns.length, after.invoices[0].total_amount], [1, 450]);
    assert.deepEqual(cancel().return, done); // دوباره زدن اثری ندارد
    assert.deepEqual([balance(), stock()], was);
    assert.equal(back({ 0: 3 }).return.number, 2); // همه تعداد دوباره قابل مرجوعی است
    assert.throws(() => act('cancel-return', { return_id: 'unknown-return-0001' }), /invoice_return_not_found/);
  }
});

test('cancelling one of several returns leaves the others, and later returns still add up to the net', t => {
  const { made, act, back, data, stock } = fixture(t, { sale: { lines: [{ type_id: 1, quantity: 3, unit_price: 100 }], discount: 50 } });
  const [first, second] = [back({ 0: 1 }).return, back({ 0: 1 }).return];
  act('cancel-return', { return_id: first.id });
  assert.equal(stock()[0], 8);
  const last = back({ 0: 2 }).return;
  assert.equal(second.amount + last.amount, made.lines[0].net);
  assert.throws(() => back({ 0: 1 }), /invoice_return_too_many/);
  assert.equal(data().packages.reduce((sum, row) => sum + row.total_amount, 0), 0);
});

test('without the refund right, money cannot go out or be cancelled; other returns are fine', t => {
  const { db, back, data } = fixture(t, { payment: 450 });
  const staff = (action, input) => transactInvoice(db, 'owner', 'staff', action, { id: INVOICE, ...input }, { recordStock: true, canRefund: false });
  const request = { return_id: 'staff-return-000001', settlement: 'refund', method: 'نقدی', date_jalali: '1405/10/08', lines: [{ line: 0, quantity: 1 }] };
  assert.throws(() => staff('return', request), /invoice_refund_owner_only/);
  assert.equal(data().invoices[0].returns, undefined);
  const owner = back({ 0: 1 }, { settlement: 'refund', method: 'نقدی' }).return;
  assert.throws(() => staff('cancel-return', { return_id: owner.id }), /invoice_refund_owner_only/);
  staff('return', { ...request, settlement: 'credit' });
  assert.ok(staff('cancel-return', { return_id: request.return_id }).return.cancelled_at);
});

// ── برنامه ──
function client(db, more = {}) {
  const _db = { students: [{ id: 1, name: 'سارا', lname: 'نمونه', wallet: 0 }], packages: [], payments: [], invoices: [], reminders: [], package_types: [], financial_accounts: [], expenses: [], purchases: [], ...db };
  const ctx = vm.createContext({
    _db, Map, Set, Date, BigInt, window: {}, fmt: n => String(n), fa: String, escapeHtml: String, enDigits: String, _mainCurrency: () => 'تومان', _moneyCurrency: c => c || 'تومان',
    _moneyLabel: (n, c) => `${n} ${c}`, _invoiceText: v => v, _invoiceNumber: n => `فاکتور ${n}`, _invoiceDocumentLabel: i => `فاکتور ${i.number}`, _invoiceDisplayDate: String, _getAppLanguage: () => 'fa',
    _jalaliKey: key, jalaliKey: key, _formatJalali: () => '1405/10/08', _todayJalali: () => [], todayJalali: () => [1405, 10, 8], formatJalali: (y, m, d) => [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('/'),
    _rowsForStudent: (part, id) => _db[part].filter(row => String(row.student_id) === String(id)), _studentRelMaps: () => ({}), DateService: { disp: String }, parseJalali: () => null,
    _teamPerm: () => true, _teamAccessSession: () => null, studentIsoJalali: v => v.slice(0, 10), _moduleEnabled: () => true, _costBook: () => ctx.createCostBook({ types: _db.package_types, packages: _db.packages, purchases: _db.purchases, dayOf: key }), _packageTypeDisplayFields: () => ({ type_label: 'کالا' }), ...more,
  });
  const names = ['_packagePaymentDueDate', '_packageDefersUntilDue', '_packageChargeDate', '_isPackageChargeable', '_saleBalances', '_settledInvoiceShare', '_invoiceCoverage', '_invoiceReminderBalance', '_packageQuantity', 'invoiceQuantityThousandths', '_invoiceQuantityLabel', '_canRefundMoney', '_invoiceReturnsHtml', '_pickedReturnSerials', '_invoiceReturnPlan', '_dropCancelledReturnRows', '_packageExactKey', '_dedupeExactPackages', 'uniquePaymentPackageOptions'];
  vm.runInContext(allocations + names.map(n => fn(app, n)).join('') + ['_receiptState', '_saleLeft', '_dailyRegisterDatePredicate', '_computeDailyRegisterReport', '_dailyRegisterPlainText', 'salesSummaryFigures', '_partyTxSortKey', '_partyTxPaymentLabel', '_partyTxPublicDesc', '_buildPartyTxItems', '_partyTxPayWord', '_partyTxKindLabel', '_partyTxCellText', '_groupPurchasesHistory'].map(n => fn(finance, n)).join('') +
    finance.match(/\nconst _PARTY_TX_GENERIC_PAY_LABELS[\s\S]*?;\n/)[0], ctx);
  return ctx;
}
const doc = (t, options, steps) => { const f = fixture(t, options); steps(f); return f.data(); };

test('app and server agree on the balance and on what is left of each sale, for all three settlements', t => {
  for (const [settlement, left, coverage] of [['deduct', 60, 60], ['credit', 60, 150], ['refund', 150, 150]]) {
    const data = doc(t, { payment: 300 }, f => f.back({ 0: 1 }, { settlement, method: 'نقدی', account_id: 5 }));
    const ctx = client(data);
    const rows = ctx._saleBalances(data.students[0]);
    assert.equal(rows.reduce((sum, row) => sum + row.left, 0), left, settlement);
    assert.equal(rows.some(row => row.p.sale_return), false);
    assert.equal(studentListSummaryDebt(data.students[0], data.packages, data.payments).balance, left);
    assert.equal(ctx._invoiceCoverage(data.invoices[0]).uncovered, coverage, settlement);
    assert.equal(ctx._invoiceReminderBalance(data.reminders[0]), coverage);
    assert.equal(ctx.reminderBalances(data.reminders, data.packages, data.payments).get(String(data.reminders[0].id)).remaining, coverage);
  }
});

test('today’s register: the return lowers sales and profit of its own day, the refund lowers cash, and the day of sale is untouched', t => {
  const data = doc(t, { payment: 450 }, f => { f.back({ 0: 1 }, { settlement: 'refund', method: 'نقدی', account_id: 5 }); f.back({ 2: 1 }); });
  data.package_types[0].buy_price = 60;
  const ctx = client(data);
  const today = ctx._computeDailyRegisterReport('today');
  assert.deepEqual([today.salesTotal, today.returnsTotal, today.returnsCount, today.salesCount], [-180, 180, 2, 0]);
  assert.deepEqual([today.refundTotal, today.netRegister, today.grossProfit], [90, -90, -30]);
  assert.deepEqual(plain(today.accounts), [{ name: 'صندوق', amount: -90 }]);
  assert.equal(today.topItems.length, 0);
  assert.match(ctx._dailyRegisterPlainText(today), /مرجوعی فاکتور \(2 مورد[^\n]*180/);
  const then = ctx._computeDailyRegisterReport('today', [1405, 10, 1]);
  assert.deepEqual([then.salesTotal, then.returnsTotal, then.receivedTotal, then.netRegister], [450, 0, 450, 450]);
  const month = ctx._computeDailyRegisterReport('month');
  assert.deepEqual([month.salesTotal, month.netRegister], [270, 360]);
});

test('the statement has a clear return line on the credit side and a refund on the debit side, ending at the real balance', t => {
  const data = doc(t, { payment: 450 }, f => { f.back({ 0: 1 }, { settlement: 'refund', method: 'نقدی', account_id: 5 }); f.back({ 1: 1 }); });
  const ctx = client(data);
  const items = ctx._buildPartyTxItems({ sales: data.packages, payments: data.payments });
  const cell = (row, column) => ctx._partyTxCellText({}, row, column, []);
  const back = items.filter(row => row.isReturn);
  assert.deepEqual(plain(back.map(row => [cell(row, 'kind'), cell(row, 'credit'), cell(row, 'debit')])), [['مرجوعی', '90', '—'], ['مرجوعی', '36', '—']]);
  assert.equal(cell(back[0], 'item'), 'مرجوعی: دستکش (فاکتور 1)');
  assert.equal(ctx._partyTxCellText({}, back[0], 'item', ['kind']), 'دستکش (فاکتور 1)');
  assert.doesNotMatch(cell(back[0], 'qty'), /-/);
  const refund = items.find(row => row.isRefund);
  assert.deepEqual([cell(refund, 'kind'), cell(refund, 'debit'), cell(refund, 'credit')], ['عودت وجه', '90', '—']);
  assert.equal(items.at(-1).running, -36);
});

test('the form refuses too many, keeps valid lines, and the invoice shows each return', () => {
  const invoice = { number: 4, currency: 'تومان', lines: [{ name: 'دستکش', unit: 'count', quantity: 3, net: 270 }, { name: 'کفش', unit: 'count', quantity: 1, net: 80 }],
    returns: [{ number: 1, date_jalali: '1405/10/05', amount: 90, deducted: 50, credited: 40, refunded: 0, reason: 'خرابی', lines: [{ line: 0, quantity: 1, amount: 90, name: 'دستکش', unit: 'count' }] }] };
  const run = values => client({}, { document: { querySelectorAll: () => Object.entries(values).map(([line, value]) => ({ dataset: { returnLine: line }, value })) } })._invoiceReturnPlan(invoice);
  assert.deepEqual(plain(run({ 0: '2', 1: '' })), { lines: [{ line: 0, quantity: 2, amount: 180 }], amount: 180, error: '', errorLine: -1 });
  const bad = run({ 0: '3', 1: '1' });
  assert.match(bad.error, /از «دستکش» حداکثر/);
  assert.equal(bad.errorLine, 0);
  assert.match(run({ 1: '0.5' }).error, /معتبر نیست/);
  const html = client({})._invoiceReturnsHtml(invoice);
  assert.match(html, /مرجوعی 1 · 1405\/10\/05[\s\S]*−90 تومان[\s\S]*دستکش[\s\S]*50 تومان از مانده فاکتور کم شد · 40 تومان بستانکاری مشتری · خرابی/);
  assert.equal(client({})._invoiceReturnsHtml({ returns: [] }), '');
});

test('the cancel button follows the refund right, and a cancelled return stays listed without counting', () => {
  const entry = more => ({ id: 'r-1', number: 1, date_jalali: '1405/10/05', amount: 90, deducted: 0, credited: 90, refunded: 0, lines: [{ line: 0, quantity: 1, amount: 90, name: 'دستکش', unit: 'count' }], ...more });
  const invoice = (row, status = 'final') => ({ id: 'inv-1', status, number: 4, currency: 'تومان', total_amount: 270, lines: [{ name: 'دستکش', unit: 'count', quantity: 3, net: 270 }], returns: [row] });
  const has = (row, staff, status) => /cancelInvoiceReturn\('inv-1','r-1'\)/.test(client({}, { _teamAccessSession: () => staff ? {} : null })._invoiceReturnsHtml(invoice(row, status)));
  const paidOut = entry({ credited: 0, refunded: 90 });
  assert.deepEqual([has(entry(), false), has(entry(), true), has(paidOut, false), has(paidOut, true), has(entry(), false, 'void')], [true, true, true, false, false]);
  const cancelled = invoice(entry({ deducted: 90, credited: 0, cancelled_at: '2026-12-29T10:00:00Z' }));
  const ctx = client({ packages: [{ id: 9, invoice_id: 'inv-1', invoice_return_id: 'r-1' }, { id: 1, invoice_id: 'inv-1' }], payments: [{ id: 3, invoice_id: 'inv-1', invoice_return_id: 'r-1' }, { id: 4 }] });
  assert.match(ctx._invoiceReturnsHtml(cancelled), /is-cancelled[\s\S]*لغو شد 2026-12-29/);
  assert.equal(has(cancelled.returns[0], false), false);
  assert.deepEqual([ctx.invoiceReturnState(cancelled)[0].remaining, ctx.invoiceReturnedCredit(cancelled)], [3, 0]);
  ctx._dropCancelledReturnRows(cancelled);
  assert.deepEqual([plain(ctx._db.packages.map(r => r.id)), plain(ctx._db.payments.map(r => r.id)), Object.keys(ctx._db._deletedItems.packages), Object.keys(ctx._db._deletedItems.payments)], [[1], [4], ['9'], ['3']]);
});

test('return rows are never offered for a receipt, merged as duplicates or shown as the invoice itself', () => {
  const row = (id, more) => ({ id, student_id: 1, invoice_id: 'a', type_id: 1, start_date: '1405/10/08', created_at: '2026-12-29T10:00:00Z', ...more });
  const packages = [row(5, { sale_return: true, invoice_return_id: 'r1', quantity: -1, total_amount: -50 }), row(6, { sale_return: true, invoice_return_id: 'r2', quantity: -1, total_amount: -50 }),
    row(1, { quantity: 4, total_amount: 200, start_date: '1405/10/01' })];
  const ctx = client({ packages });
  assert.deepEqual(plain(ctx.uniquePaymentPackageOptions(packages).map(p => p.id)), [1]);
  assert.equal(ctx._dedupeExactPackages(ctx._db), 0);
  const [group] = ctx._groupPurchasesHistory(packages);
  assert.deepEqual([group.id, group.start_date, group.total_amount], [1, '1405/10/01', 100]);
});

test('saving sends one request with a fixed id, and a failure keeps the form open for a safe retry', async () => {
  const run = async (fail, settlement = 'credit') => {
    const log = [];
    const invoice = { id: 'inv', status: 'final', student_id: 1, currency: 'تومان', total_amount: 300, lines: [{ name: 'دستکش', unit: 'count', quantity: 3, net: 300 }] };
    const ctx = client({ invoices: [invoice] }, {
      _invoiceSubmitting: false, _invoiceReturnId: 'fixed-return-id-01', document: { querySelectorAll: () => [{ dataset: { returnLine: '0' }, value: '2' }], querySelector: q => q.includes('checked') ? { value: settlement } : null,
        getElementById: id => ({ value: { 'inv-ret-reason': ' خراب ', 'inv-ret-method': 'نقدی', 'inv-ret-account': '5' }[id] }) },
      _syncToServer: async () => log.push('sync'), _requestInvoiceAction: async (action, input) => { log.push([action, plain(input)]); if (fail) throw new Error(fail); return { invoice, return: { amount: 200 } }; },
      _acceptInvoiceAction: async () => log.push('accept'), _reconcileStudentPaymentReminders: () => false, openInvoiceDetail: async () => log.push('detail'), showToast: (text, kind) => log.push([kind, text]), _invoiceError: e => e.message,
      tpConfirm: async () => { log.push('confirm'); return false; } });
    vm.runInContext(fn(app, 'saveInvoiceReturn'), ctx);
    await ctx.saveInvoiceReturn('inv');
    assert.equal(ctx._invoiceSubmitting, false);
    return log;
  };
  const ok = await run('');
  assert.deepEqual(ok[1], ['return', { id: 'inv', return_id: 'fixed-return-id-01', settlement: 'credit', date_jalali: '1405/10/08', reason: 'خراب', lines: [{ line: 0, quantity: 2 }] }]);
  assert.deepEqual([ok[0], ok[2], ok.at(-1)], ['sync', 'accept', 'detail']);
  const lost = await run('offline');
  assert.equal(lost.includes('detail'), false);
  assert.match(lost.at(-1)[1], /اینترنت لازم است/);
  assert.deepEqual(await run('', 'refund'), ['confirm']); // عودت بیشتر از دریافت فاکتور: بی تأیید هیچ چیز نمی‌رود
});

test('the button needs a final invoice with something left and the receipts permission; guide and CSS are in place', () => {
  const detail = fn(app, 'openInvoiceDetail');
  assert.match(detail, /_teamPerm\('payments'\) && returnState\.some\(line => line\.remaining > 0\)[\s\S]{0,120}مرجوعی کالا[\s\S]{0,80}openInvoiceReturnModal/);
  const { TP_GUIDE } = require('../../app-guide.js');
  const topic = TP_GUIDE.find(row => row.id === 'invoice-return');
  assert.match(topic.steps.join(), /↩ مرجوعی کالا[\s\S]*کسر از مانده[\s\S]*بستانکاری[\s\S]*عودت وجه/);
  assert.match(read('backend/utils/aiGuideQuery.js'), new RegExp(`مرجوع[^\\n]*«${topic.title}»`));
  assert.match(read('app.css'), /#inv-ret-refund\[hidden\] \{ display: none; \}/);
  const rules = read('app.css').split('\n').filter(line => /\.inv-ret|\.is-return/.test(line)).join('\n');
  assert.doesNotMatch(rules, /(?:margin|padding|border)-(?:left|right)|(?:^|[\s;{])(?:left|right):/);
});
