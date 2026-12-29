// فروش‌های باز: پرسش مشتری گذری، «تعیین تکلیف» در بستن صندوق، برچسب «بلاتکلیف» و سررسید فاکتور قطعی
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');
const { transactInvoice } = require('../utils/invoices');
const { loadWorkspaceDocument, writeWorkspaceDocument } = require('../utils/documentStore');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const css = read('app.css');
const fn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  return source.slice(start, source.indexOf('\n}', start) + 2) + '\n';
};
const key = date => Number(String(date || '').replace(/\D/g, '')) || 0;
const plain = value => JSON.parse(JSON.stringify(value));
const POS = 'کارت‌خوان';
const C2C = 'کارت‌به‌کارت';
const TODAY = '1405/10/08';

// ── ۱) ثبت فروش مشتری گذری ──
function saleForm({ name = 'مشتری گذری', services, cash = '', initial = '', answer = POS } = {}) {
  const calls = { sales: [], dialogs: [], closed: 0 };
  const fields = { 'np-student-id': '7', 'np-current': cash, 'np-initial': initial, 'np-pay-currency': 'تومان' };
  const ctx = vm.createContext({
    _mainCurrency: () => 'تومان', _moneyCurrency: c => c || 'تومان', _isTomanCurrency: c => !c || c === 'تومان', _entityWord: () => 'مشتری',
    fmt: String, fa: String, currentPage: 'payments', _paymentsTab: 'purchases', allStudents: [], _db: { students: [{ id: 7, name }] },
    document: { getElementById: id => id in fields ? { value: fields[id], focus() {} } : null },
    window: { api: { packages: { add: async row => { calls.sales.push(plain(row)); return { ok: true, id: 40 + calls.sales.length }; } }, students: { getAll: async () => [] } } },
    resolveNewPurchaseExtraService: async () => null, readCalendarDateField: id => id === 'np-date' ? TODAY : '', readPurchaseDeferUntilDue: () => false,
    collectNewPurchaseServices: () => services || [{ type_id: 1, label: 'دستکش', quantity: 1, unit_price: 1000, total_amount: 1000, currency: 'تومان' }],
    _tpDialog: async options => { calls.dialogs.push(plain(options)); return answer; },
    _pickDefaultFinancialAccountId: (method, currency) => `${method}/${currency}`,
    _addCustomerSaleNote() {}, _packageQuantity: row => row.quantity || 1, closeModal: () => { calls.closed += 1; }, showToast() {}, renderPayments: async () => {},
    openGeneralPaymentModal: async () => {}, formatJalali: () => TODAY, todayJalali: () => [], _jalaliKey: key,
  });
  vm.runInContext(['_splitPurchasePayments', '_isWalkInStudent', '_isAnonymousStudent', '_askWalkInSettlement', '_saleChequePrefill', 'saveNewPurchase'].map(n => fn(app, n)).join(''), ctx);
  return { ctx, calls };
}

test('a walk-in sale without payment asks once, and each settle answer records the full amount with its method and account', async () => {
  for (const method of [POS, C2C]) {
    const { ctx, calls } = saleForm({ answer: method, initial: '50' });
    await ctx.saveNewPurchase(7);
    assert.equal(calls.dialogs.length, 1);
    assert.equal(calls.dialogs[0].message, 'برای مشتری گذری پرداختی وارد نشده — آیا الان تسویه شد؟');
    assert.match(calls.dialogs[0].title, /1050 تومان/);
    assert.deepEqual(calls.dialogs[0].buttons.map(b => b.label), ['✓ تسویه با کارت‌به‌کارت', '✓ تسویه با کارت‌خوان', 'ثبت بدون دریافت (نسیه)']);
    assert.deepEqual([calls.sales[0].current_payment, calls.sales[0].payment_method, calls.sales[0].payment_account_id], [1050, method, `${method}/تومان`]);
  }
});

test('credit keeps the old behaviour, closing the question saves nothing and the form can be sent again', async () => {
  const credit = saleForm({ answer: 'credit' });
  await credit.ctx.saveNewPurchase(7);
  assert.equal(credit.calls.sales[0].current_payment, 0);
  assert.equal('payment_method' in credit.calls.sales[0], false);
  const closed = saleForm({ answer: null });
  await closed.ctx.saveNewPurchase(7);
  assert.deepEqual([closed.calls.sales.length, closed.calls.closed, closed.ctx.window._savingNewPurchase], [0, 0, false]);
});

test('named customers, paid, cheque and free sales are never asked', async () => {
  const free = [{ type_id: 1, label: 'هدیه', quantity: 1, total_amount: 0, currency: 'تومان' }];
  for (const [options, cheque] of [[{ name: 'سارا رضایی' }], [{ name: 'مشتری عمومی - رضایی' }], [{ cash: '200' }], [{}, true], [{ services: free }]]) {
    const { ctx, calls } = saleForm(options);
    await ctx.saveNewPurchase(7, 0, !!cheque);
    assert.equal(calls.dialogs.length, 0);
    assert.equal(calls.sales.length, 1);
    assert.equal('payment_method' in calls.sales[0], false);
  }
});

test('a basket in two currencies is settled line by line, each in its own currency and account', async () => {
  const { ctx, calls } = saleForm({ services: [{ type_id: 1, total_amount: 300, currency: 'تومان' }, { type_id: 2, total_amount: 9, currency: 'دلار' }] });
  await ctx.saveNewPurchase(7);
  assert.match(calls.dialogs[0].title, /300 تومان \+ 9 دلار/);
  assert.deepEqual(calls.sales.map(row => [row.current_payment, row.payment_account_id]), [[300, `${POS}/تومان`], [9, `${POS}/دلار`]]);
});

test('packages.add stores the chosen method and account, and keeps the old receipt shape without them', () => {
  const add = app.slice(app.indexOf("if(p.current_payment>0){"), app.indexOf("_db.payments.push(payRow);"));
  assert.match(add, /method:p\.payment_method\|\|'کارت'/);
  assert.match(add, /\.\.\.\(p\.payment_account_id\?\{account_id:p\.payment_account_id\}:\{\}\)/);
});

// ── ۲ و ۳) بستن صندوق و فهرست فروش ──
function register(db, { perm = true, answer = null, confirm = true, whole = true } = {}) {
  const log = [];
  let nextId = 900;
  const _db = { students: [{ id: 1, name: 'سارا', lname: 'رضایی' }], packages: [], payments: [], invoices: [], reminders: [], financial_accounts: [{ id: 5 }], package_types: [], ...db };
  const ctx = vm.createContext({
    _db, log, Map, Set, window: { api: {
      payments: {
        add: async row => { const id = ++nextId; _db.payments.push({ ...plain(row), id, date_jalali: row.date }); log.push(['receipt', plain(row)]); ctx._afterAdd?.(); return { ok: true, id }; },
        delete: async id => { _db.payments = _db.payments.filter(row => row.id !== id); log.push(['delete', id]); },
      },
      packages: { update: async row => { Object.assign(_db.packages.find(p => p.id === row.id), row); log.push(['update', plain(row)]); } },
    } },
    _mainCurrency: () => 'تومان', _moneyCurrency: c => c || 'تومان', _jalaliKey: key, fmt: String, fa: String, escapeHtml: String,
    _moneyLabel: (amount, currency) => `${amount} ${currency || 'تومان'}`, _invoiceText: value => value, _invoiceNumber: n => `فاکتور ${n}`, DateService: { disp: String },
    _rowsForStudent: (part, id) => _db[part].filter(row => String(row.student_id) === String(id)), _studentRelMaps: () => ({}), _packageQuantity: row => row.quantity || 1,
    _formatJalali: () => TODAY, _todayJalali: () => [], formatJalali: (...p) => p.length ? p.map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('/') : TODAY, todayJalali: () => [1405, 10, 8],
    _invoiceDueFromDate: (date, days) => days === 7 ? '1405/10/15' : '1405/11/08', _moduleEnabled: () => true, _teamPerm: p => p === 'payments' ? perm : true,
    _ensureCompleteBusinessParts: async parts => log.push(['load', plain(parts)]), _businessPartCompleteAndFresh: () => whole, _tpLocalPartsWhole: () => false,
    _pickDefaultFinancialAccountId: (method, currency) => `${method}/${currency}`,
    _tpDialog: async options => { log.push(['dialog', plain(options)]); return answer; }, tpConfirm: async text => { log.push(['confirm', text]); return confirm; },
    tpAlert: async text => log.push(['alert', text]), showToast: (text, kind) => log.push(['toast', kind, text]), _tpShowActionToast: (text, label, undo) => { ctx.undo = undo; log.push(['undo-toast', text, label]); },
    currentPage: 'payments', renderPayments: async () => log.push(['page']), currentStudentAccountSearch: () => '', document: { getElementById: () => ({}), querySelector: () => null },
    openDailyRegisterModal: async range => log.push(['register', range]), openInvoiceDetail: async id => log.push(['invoice', id]), openSaleReturnModal: id => log.push(['return', id]),
    _save: () => log.push(['save']), _enqueueDurableBusinessDelta: (part, row) => log.push(['delta', part, row.id]),
    _syncToServer: async () => log.push(['sync']), _requestInvoiceAction: async (action, input) => { log.push(['server', action, plain(input)]); return { invoice: { ..._db.invoices[0], due_date_jalali: input.due_date_jalali } }; },
    _acceptInvoiceAction: async () => {}, _invoiceError: String, readCalendarDateField: () => '', openModal: (...args) => log.push(['modal', args[0]]), calendarDateFieldHtml: () => '', initDatePickers() {},
  });
  const names = [...finance.matchAll(/^(?:async )?function (\w*(?:[oO]penSale|dailyRegisterOpen)\w*)\(/gm)].map(m => m[1]).filter(n => !['openSaleReceipt', 'saleOpenSumsHtml'].includes(n));
  assert.ok(names.includes('settleOpenSale') && names.includes('saveOpenSaleDue') && names.includes('returnOpenSale'), names.join());
  vm.runInContext(read('app-allocations.js') + ['_packagePaymentDueDate', '_packageDefersUntilDue', '_packageChargeDate', '_isPackageChargeable', '_saleBalances', '_settledInvoiceShare', '_invoiceCoverage'].map(n => fn(app, n)).join('') +
    ['_receiptState', 'saleStateHtml', '_saleLeft', '_saleRowMatches', '_dailyRegisterDatePredicate'].map(n => fn(finance, n)).join('') +
    finance.match(/\nconst _saleFilters = \{[\s\S]*?\n\};/)[0] + "\nlet _dailyRegisterRange = 'today';\n" +
    finance.match(/\nconst _OPEN_SALE_METHODS[^\n]*\nconst _OPEN_SALE_PARTS[^\n]*\nlet _openSaleBusy[^\n]*\nlet _openSaleToast[^\n]*\n/)[0] +
    [...new Set(names)].map(n => fn(finance, n)).join(''), ctx);
  return { ctx, _db, log, open: (range = 'today') => ctx._dailyRegisterOpenSales(ctx._dailyRegisterDatePredicate(range)),
    of: kind => log.filter(row => row[0] === kind) };
}
const sale = (id, more) => ({ id, student_id: 1, type_label: `کالا ${id}`, total_amount: 100, start_date: TODAY, ...more });

test('the register lists the open sales and invoices of its range only, undecided ones first, less pending cheques', () => {
  const { ctx, open } = register({
    packages: [sale(1), sale(2, { start_date: '1405/10/07' }), sale(3), sale(4, { payment_due_date: '1405/11/01', total_amount: 900 }), sale(5), sale(6, { opening_balance: true }),
      sale(7, { invoice_id: 'inv-1', invoice_number: 12, total_amount: 200 }), sale(8, { invoice_id: 'inv-1', invoice_number: 12, total_amount: 300 }), sale(9, { total_amount: 0 }),
      sale(10, { currency: 'دلار', total_amount: 7 })],
    invoices: [{ id: 'inv-1', number: 12, status: 'final', student_id: 1, currency: 'تومان', total_amount: 500, package_ids: [7, 8] }],
    payments: [{ student_id: 1, package_id: 3, amount: 100 }, { student_id: 1, package_id: 5, amount: 0, cheque: { status: 0, amount: 100 } },
      { student_id: 1, package_id: null, amount: 0, currency: 'تومان', allocations: [{ invoice_id: 'inv-1', amount: 150 }], cheque: { status: 0, amount: 150 } }],
  });
  const today = open();
  assert.deepEqual(plain(today.rows.map(row => [row.key, row.need])), [['iinv-1', 350], ['s1', 100], ['s10', 7], ['s4', 900]]);
  assert.equal(today.undecided, 3);
  assert.equal(today.total, '1350 تومان + 7 دلار');
  assert.deepEqual(plain(open('yesterday').rows.map(row => row.key)), ['s2']);
  const html = ctx._dailyRegisterOpenHtml(today);
  assert.match(html, /⚠️ فروش‌ها و فاکتورهای باز این روز \(نیازمند تعیین تکلیف\)/);
  assert.match(html, /settleOpenSale\('s1','کارت‌خوان','register'\)[\s\S]*settleOpenSale\('s1','کارت‌به‌کارت','register'\)[\s\S]*settleOpenSale\('s1','نقدی','register'\)/);
  assert.match(html, /openOpenSaleDue\('iinv-1'\)/);
  assert.doesNotMatch(html, /openOpenSaleDue\('s4'\)/);
  assert.equal(ctx._dailyRegisterOpenHtml({ rows: [] }), '');
});

test('one tap records the whole balance on the day of the sale, refreshes the report, and can be undone', async () => {
  const { ctx, _db, of, open } = register({ packages: [sale(1, { start_date: '1405/10/07' })], payments: [{ id: 1, student_id: 1, package_id: 1, amount: 30 }],
    reminders: [{ id: 4, student_id: 1, done: false, due_date_jalali: '1405/10/07' }] });
  ctx._afterAdd = () => { _db.reminders[0].done = true; };
  await ctx.settleOpenSale('s1', POS, 'register');
  assert.deepEqual(of('receipt')[0][1], { student_id: 1, package_id: 1, amount: 70, currency: 'تومان', date: '1405/10/07', method: POS,
    account_id: `${POS}/تومان`, note: 'تسویه سریع در بستن صندوق' });
  assert.equal(of('confirm').length, 0);
  assert.deepEqual(of('register'), [['register', 'today']]);
  assert.equal(open('yesterday').rows.length, 0);
  await ctx.settleOpenSale('s1', POS, 'register');
  assert.equal(of('receipt').length, 1); // بار دوم چیزی ثبت نمی‌شود
  await ctx.undo();
  assert.deepEqual([_db.payments.length, _db.reminders[0].done], [1, false]);
  assert.equal(open('yesterday').rows[0].need, 70);
});

test('two quick taps record one receipt; a future sale date is not used for money received today', async () => {
  const { ctx, of } = register({ packages: [sale(1, { start_date: '1405/10/20' })] });
  await Promise.all([ctx.settleOpenSale('s1', 'نقدی', 'register'), ctx.settleOpenSale('s1', 'نقدی', 'register')]);
  assert.deepEqual(of('receipt').map(row => [row[1].amount, row[1].date]), [[100, TODAY]]);
});

test('a basket is one row, its receipt is split over its lines and a cheque on one line covers the others', async () => {
  const group = { sale_group_id: 'sg' };
  const { ctx, open, of } = register({ packages: [sale(1, group), sale(2, { ...group, total_amount: 50 }), sale(3, { ...group, total_amount: 200 }), sale(4)],
    payments: [{ student_id: 1, package_id: 1, amount: 0, cheque: { status: 0, amount: 120 } }] });
  assert.deepEqual(plain(open().rows.map(row => [row.key, row.need])), [['s1', 230], ['s4', 100]]);
  await ctx.settleOpenSale('s1', C2C, 'register');
  assert.equal(of('receipt').reduce((sum, row) => sum + row[1].amount, 0), 230);
  assert.ok(of('receipt').every(row => [2, 3].includes(row[1].package_id)));
  assert.deepEqual(plain(open().rows.map(row => row.key)), ['s4']);
});

test('an invoice gets one receipt linked to its first line, for what is not covered yet', async () => {
  const { ctx, of, open } = register({ packages: [sale(7, { invoice_id: 'inv-1' }), sale(8, { invoice_id: 'inv-1' })],
    invoices: [{ id: 'inv-1', status: 'final', student_id: 1, currency: 'تومان', total_amount: 200, package_ids: [7, 8] }], payments: [{ student_id: 1, package_id: 7, amount: 40 }] });
  await ctx.settleOpenSale('iinv-1', POS, 'register');
  assert.deepEqual(of('receipt').map(row => [row[1].package_id, row[1].amount]), [[7, 160]]);
  assert.equal(open().rows.length, 0);
});

test('without the receipts permission, or with incomplete data, nothing is recorded', async () => {
  const staff = register({ packages: [sale(1)] }, { perm: false, answer: '1405/10/15' });
  await staff.ctx.settleOpenSale('s1', POS, 'register');
  await staff.ctx.openOpenSaleDue('s1');
  await staff.ctx.saveOpenSaleDue('s1', '1405/10/15');
  await staff.ctx.returnOpenSale('s1');
  assert.ok(staff.log.every(row => row[0] === 'toast' && row[1] === 'error'));
  const partial = register({ packages: [sale(1)] }, { whole: false });
  await partial.ctx.settleOpenSale('s1', POS, 'register');
  assert.deepEqual([partial.of('receipt').length, partial.of('alert').length], [0, 1]);
  const modal = fn(finance, 'openDailyRegisterModal');
  assert.match(modal, /const openSalesHtml = canSettle \? /);
});

test('«نسیه است» writes the due date on the open lines, or through the server for a final invoice', async () => {
  const one = register({ packages: [sale(1, { unit_price: 50, quantity: 2 })] }, { answer: '1405/10/15' });
  await one.ctx.openOpenSaleDue('s1');
  assert.deepEqual(one.of('dialog')[0][1].buttons.map(b => b.value), ['1405/10/15', '1405/11/08', 'pick', 'cancel']);
  assert.deepEqual(one.of('update')[0][1], { id: 1, total_amount: 100, unit_price: 50, payment_due_date: '1405/10/15' });
  assert.deepEqual([one.ctx._dailyRegisterOpenSales({ match: () => true }).undecided, one.of('register').length], [0, 1]);
  await one.ctx.saveOpenSaleDue('s1', '1405/12/01');
  assert.equal(one.of('update').length, 1); // سررسید موجود عوض نمی‌شود
  const early = register({ packages: [sale(1)] });
  await early.ctx.saveOpenSaleDue('s1', '1405/10/01');
  assert.deepEqual([early.of('update').length, early.of('toast')[0][1]], [0, 'error']);
  const pick = register({ packages: [sale(1)] }, { answer: 'pick' });
  await pick.ctx.openOpenSaleDue('s1');
  assert.equal(pick.of('modal').length, 1);
  const inv = register({ packages: [sale(7, { invoice_id: 'inv-1' })], invoices: [{ id: 'inv-1', status: 'final', student_id: 1, currency: 'تومان', total_amount: 100, package_ids: [7] }] });
  await inv.ctx.saveOpenSaleDue('iinv-1', '1405/10/15');
  assert.deepEqual(inv.of('server'), [['server', 'set-due', { id: 'inv-1', due_date_jalali: '1405/10/15' }]]);
  assert.deepEqual([inv.of('update').length, inv._db.packages[0].payment_due_date], [0, '1405/10/15']);
});

test('return opens the existing form for a sale, asks which line of a basket, and opens the invoice page', async () => {
  const { ctx, log } = register({ packages: [sale(1), sale(2, { sale_group_id: 'g' }), sale(3, { sale_group_id: 'g' }), sale(7, { invoice_id: 'inv-1' })], invoices: [{ id: 'inv-1', status: 'final', student_id: 1, currency: 'تومان', total_amount: 100, package_ids: [7] }] }, { answer: '3' });
  for (const id of ['s1', 's2', 'iinv-1']) await ctx.returnOpenSale(id);
  assert.deepEqual(log.filter(row => ['return', 'invoice'].includes(row[0])), [['return', 1], ['return', 3], ['invoice', 'inv-1']]);
  assert.equal(typeof ctx.window._tpPendingModalBack.fn, 'function');
});

test('«بلاتکلیف» marks only sales with no receipt, no cheque and no due date, and has its own filter', () => {
  const packages = [sale(1), sale(2, { payment_due_date: '1405/12/01' }), sale(3), sale(4), sale(5, { opening_balance: true }), sale(6), sale(8, { sale_group_id: 'g' }), sale(9, { sale_group_id: 'g' })];
  const { ctx } = register({ packages, payments: [{ student_id: 1, package_id: 3, amount: 10 }, { student_id: 1, package_id: 4, amount: 0, cheque: { status: 0, amount: 20 } },
    { student_id: 1, package_id: 6, amount: 100 }, { student_id: 1, package_id: 8, amount: 5 }] });
  assert.deepEqual(packages.filter(row => ctx._saleLeft(row)?.undecided).map(row => row.id), [1, 9]);
  assert.equal(ctx._saleRowMatches({ saleGroupRows: packages.slice(6) }, 'undecided'), false);
  const html = ctx.saleStateHtml(packages[0], ctx._saleLeft(packages[0]));
  assert.match(html, /sale-undecided[\s\S]*بلاتکلیف[\s\S]*openSaleReceipt\(1\)[\s\S]*settleOpenSale\('s1','(?:کارت‌به‌کارت|کارت‌خوان|نقدی)'\)/);
  const due = ctx.saleStateHtml(packages[1], ctx._saleLeft(packages[1]));
  assert.doesNotMatch(due, /بلاتکلیف/);
  assert.doesNotMatch(due, /settleOpenSale/);
  ctx._teamPerm = () => false;
  assert.doesNotMatch(ctx.saleStateHtml(packages[0], ctx._saleLeft(packages[0])), /settleOpenSale/);
});

test('from the sales list the date is confirmed first with method choices, and refusing records nothing', async () => {
  const no = register({ packages: [sale(1, { start_date: '1405/08/02' })] }, { answer: null });
  await no.ctx.settleOpenSale('s1', C2C);
  assert.match(no.of('dialog')[0][1].message, /1405\/08\/02/);
  assert.equal(no.of('receipt').length, 0);
  const yes = register({ packages: [sale(1, { start_date: '1405/08/02' })] }, { answer: C2C });
  await yes.ctx.settleOpenSale('s1', C2C);
  assert.equal(yes.of('receipt')[0][1].date, '1405/08/02');
  assert.equal(yes.of('receipt')[0][1].method, C2C);
  assert.equal(yes.of('register').length, 0);
});

test('_preferredReceiptMethod adapts to recent payments and financial accounts', () => {
  const run = (_db) => {
    const ctx = vm.createContext({ _db });
    vm.runInContext(fn(app, '_preferredReceiptMethod'), ctx);
    return ctx._preferredReceiptMethod();
  };
  // بدون پرداخت و بدون حساب کارت‌خوان ← کارت‌به‌کارت
  assert.equal(run({ payments: [], financial_accounts: [{ id: 1, type: 'bank' }] }), C2C);
  // بدون پرداخت ولی دارای حساب کارت‌خوان ← کارت‌خوان
  assert.equal(run({ payments: [], financial_accounts: [{ id: 1, type: 'pos' }] }), POS);
  // بیشترین دریافت‌های اخیر برنده می‌شود
  assert.equal(run({ payments: [{ amount: 100, method: C2C }, { amount: 200, method: C2C }, { amount: 50, method: POS }], financial_accounts: [{ id: 1, type: 'pos' }] }), C2C);
  assert.equal(run({ payments: [{ amount: 100, method: 'نقدی' }, { amount: 200, method: 'نقدی' }], financial_accounts: [] }), 'نقدی');
});

// ── سرور: سررسید فاکتور قطعی ──
test('set-due fills an empty due date of a final invoice once, on its sales and reminder, and changes nothing else', t => {
  const db = new Database(':memory:');
  t.after(() => db.close());
  writeWorkspaceDocument(db, 'owner', { meta: { modules: { invoices: true }, mainCurrency: 'تومان' }, students: [{ id: 1, name: 'Customer' }],
    package_types: [{ id: 1, label: 'Product', unit: 'count' }], packages: [], payments: [], financial_accounts: [] });
  const act = (action, input) => transactInvoice(db, 'owner', 'owner', action, input);
  const data = () => loadWorkspaceDocument(db, 'owner').data;
  const lines = [{ type_id: 1, quantity: 1, unit_price: 100 }, { type_id: 1, quantity: 1, unit_price: 50 }];
  const { invoice } = act('final', { id: 'invoice-request-1', student_id: 1, currency: 'تومان', date_jalali: '1405/10/08', lines, initial_payment: 0 });
  assert.equal((data().reminders || []).length, 0);
  assert.throws(() => act('set-due', { id: invoice.id, due_date_jalali: '1405/10/01' }), /invalid_invoice_date/);
  assert.throws(() => act('set-due', { id: invoice.id, due_date_jalali: '' }), /invalid_invoice_date/);
  const result = act('set-due', { id: invoice.id, due_date_jalali: '1405/10/15' });
  const { updated_at: a, due_date_jalali: due, reminder_id, ...rest } = result.invoice;
  const { updated_at: b, due_date_jalali: none, ...before } = invoice;
  assert.deepEqual([due, none], ['1405/10/15', '']);
  assert.deepEqual(rest, before);
  const after = data();
  assert.deepEqual(after.packages.map(row => [row.payment_due_date, row.total_amount]), [['1405/10/15', 100], ['1405/10/15', 50]]);
  assert.deepEqual(after.reminders.map(row => [row.id, row.invoice_id, row.amount, row.due_date_jalali, row.done]), [[reminder_id, invoice.id, 150, '1405/10/15', false]]);
  act('set-due', { id: invoice.id, due_date_jalali: '1405/10/15' });
  assert.equal(data().reminders.length, 1);
  assert.throws(() => act('set-due', { id: invoice.id, due_date_jalali: '1405/11/15' }), /invoice_due_already_set/);
  assert.throws(() => act('set-due', { id: 'missing', due_date_jalali: '1405/11/15' }), /invoice_not_final/);
});

test('guide, assistant and logical CSS cover the new section', () => {
  const { TP_GUIDE } = require('../../app-guide.js');
  const topic = TP_GUIDE.find(row => row.id === 'daily-register');
  assert.match(topic.steps.join(), /فروش‌ها و فاکتورهای باز این روز[\s\S]*نسیه است[\s\S]*مرجوع \/ ابطال/);
  assert.match(topic.keys, /بلاتکلیف/);
  assert.match(read('backend/utils/aiGuideQuery.js'), /بلاتکلیف[^\n]*«صندوق امروز \(گزارش روزانه\)»/);
  const rules = css.split('\n').filter(line => /\.dreg-open|\.sale-undecided|\.sale-quick-settle/.test(line)).join('\n');
  assert.doesNotMatch(rules, /(?:margin|padding|border)-(?:left|right)|(?:^|[\s;{])(?:left|right):/);
});
