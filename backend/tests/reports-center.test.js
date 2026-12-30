// مرکز گزارش‌ها: عددها با سود و زیان و مانده مشتری یکی‌اند و دوره قبل منصفانه سنجیده می‌شود
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '../..', name), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), extra = read('app-extra.js');
const fn = (src, name) => src.match(new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n}(?=\\n)`))[0];
const block = extra.slice(extra.indexOf('// ── مرکز گزارش‌ها'), extra.indexOf('\nfunction copyProfitLossSummary'));

// تقویم ساده: هر ماه ۳۰ روز؛ امروز ۱۴۰۵/۱۰/۱۰
const TODAY = 1405 * 360 + 9 * 30 + 9;
const day = s => { const m = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(s || ''); return m ? m[1] * 360 + (m[2] - 1) * 30 + (m[3] - 1) : NaN; };
function load(db) {
  const sb = {
    _db: { students: [], packages: [], payments: [], expenses: [], purchases: [], financial_accounts: [], account_transfers: [], package_types: [], staff: [], staff_payments: [], staff_reminders: [], stock_moves: [], reminders: [], ...structuredClone(db) },
    window: {}, console, fa: String, fmt: String, escapeHtml: String, _mainCurrency: () => 'تومان', _curLabel: () => 'تومان',
    _isTomanCurrency: c => !c || c === 'تومان', _forecastDate: s => (Number.isNaN(day(s)) ? '' : s), _daysUntil: s => day(s) - TODAY, _jalaliKey: s => day(s) || 0,
    _formatJalali: (...p) => p.join('/'), _todayJalali: () => [1405, 10, 10],
    _packageQuantity: p => Number(p.quantity) || 1, _resolvePackageType: id => (id ? { id, label: `کالا ${id}` } : null), _packageTypeDisplayFields: id => ({ type_label: `کالا ${id}` }),
    _suppliersForFinance: () => [], _cashForecast: () => ({ outgoing: [], cheques: [] }), _financialAccountBalance: a => a.opening_balance,
    DateService: {
      currentMonth: () => ({ y: 1405, m: 10 }), monthOf: s => ({ y: +s.slice(0, 4), m: +s.slice(5, 7) }), monthNames: () => [], disp: String,
      inMonth(s, ym) { const a = this.monthOf(s); return a.y === ym.y && a.m === ym.m; },
      shiftMonth(ym, d) { const t = ym.y * 12 + ym.m - 1 + d; return { y: Math.floor(t / 12), m: t % 12 + 1 }; },
      monthRange: ym => [1, 30].map(d => `${ym.y}/${String(ym.m).padStart(2, '0')}/${String(d).padStart(2, '0')}`),
    },
  };
  Object.assign(sb, { studentIsoJalali: s => s, META: {}, currentPage: 'reports', _serviceMergeKey: s => String(s || '').trim(), _moneyCurrency: c => c || 'تومان', _canViewFinanceMargin: () => true, _jalaliDayNum: s => { const n = day(s); return Number.isNaN(n) ? null : n; }, _financePolicy: () => sb._db.meta?.finance_policy, _pkgTypeUnitLabel: () => 'عدد', _tpPartLoaded: () => true, _teamCan: () => true, CHEQUE_STATUS: ['در انتظار', 'وصول', 'برگشتی'], _staffReminderSettlement: r => ({ remaining: r.left || 0 }) });
  sb.DateService.monthLabel = ym => `${ym.y}/${ym.m}`;
  sb.DateService.monthNames = () => Array.from({ length: 12 }, (_, i) => `ماه ${i + 1}`);
  sb._rowsForStudent = (key, id) => sb._db[key].filter(r => String(r.student_id) === String(id));
  sb._studentsForFinance = () => sb._db.students.map(s => {
    const due = sb._rowsForStudent('packages', s.id).filter(sb._isPackageChargeable).reduce((n, p) => n + (p.total_amount || 0) + (p.initial_cost || 0), 0);
    const paid = sb._rowsForStudent('payments', s.id).reduce((n, p) => n + (p.amount || 0), 0);
    return { ...s, wallet: s.wallet || 0, balance: due - paid - (s.wallet || 0) };
  });
  vm.createContext(sb);
  vm.runInContext(['_sortPurchasesNewestFirst', '_supplierPurchaseTotal', '_lastPurchasePrices', '_costMethod', '_costMethodLabel', '_costBook', '_averageCostBook', '_stockCostPrices', '_profitNumHtml', '_profitWhyHtml', '_stockQty', '_stockStatus', '_stockSummary', '_packagePaymentDueDate', '_packageDefersUntilDue', '_packageChargeDate', '_isPackageChargeable', '_saleBalances'].map(n => fn(app, n)).join('\n')
    + read('app-allocations.js') + ['_plInPeriod', '_plPeriodLabel', '_computeProfitLossReport', '_expensePrevMonth'].map(n => fn(extra, n)).join('\n').replace(/^/, "\nconst PL_PERIOD_OPTIONS = [];\n") + block, sb);
  sb.get = code => vm.runInContext(code, sb);
  return sb;
}
const plain = v => JSON.parse(JSON.stringify(v));

test('debt lines always add up to the customer balance and respect linked payments', () => {
  const sb = load({
    students: [{ id: 1, name: 'الف', wallet: 50 }, { id: 2, name: 'تسویه' }],
    packages: [
      { id: 1, student_id: 1, type_id: 1, total_amount: 1000, start_date: '1405/06/01' },
      { id: 2, student_id: 1, type_id: 2, total_amount: 500, start_date: '1405/09/25' },
      { id: 3, student_id: 1, type_id: 3, total_amount: 300, start_date: '1405/09/01', payment_due_date: '1405/11/01' },
      { id: 4, student_id: 1, type_id: 4, total_amount: 900, defer_until_due: true, payment_due_date: '1405/12/01' },
      { id: 5, student_id: 2, type_id: 1, total_amount: 100, start_date: '1405/01/01' },
    ],
    payments: [{ student_id: 1, package_id: 2, amount: 500 }, { student_id: 1, amount: 200 }, { student_id: 2, amount: 100 }],
  });
  const report = plain(sb.get('_rpAging()'));
  assert.equal(report.value, 1050);
  const [person] = report.sections[0].groups;
  assert.equal(report.sections[0].groups.length, 1);
  assert.deepEqual(person.lines.map(l => [l.text, l.amount, l.days]), [['کالا 1', 750, 129], ['کالا 3', 300, -21]], 'the newer sale was paid directly; a deferred one is not owed yet');
  assert.equal(person.lines.reduce((n, l) => n + l.amount, 0), person.amount);
  assert.deepEqual(report.chips, [['سررسید نشده', 300], ['بیشتر از ۹۰ روز', 750]]);
});

test('invoice shares and an overpaid sale still leave exactly the balance', () => {
  const sb = load({
    students: [{ id: 1, name: 'الف' }],
    packages: [
      { id: 1, student_id: 1, type_id: 1, invoice_id: 'inv1', total_amount: 400, start_date: '1405/08/01' },
      { id: 2, student_id: 1, type_id: 2, invoice_id: 'inv1', total_amount: 600, start_date: '1405/08/01' },
      { id: 3, student_id: 1, type_id: 3, total_amount: 700, start_date: '1405/07/01' },
    ],
    payments: [{ student_id: 1, amount: 800, allocations: [{ invoice_id: 'inv1', amount: 500 }] }, { student_id: 1, package_id: 99, amount: 100 }],
  });
  const [person] = plain(sb.get('_rpAging()')).sections[0].groups;
  assert.equal(person.amount, 800);
  assert.equal(person.lines.reduce((n, l) => n + l.amount, 0), 800);
  assert.deepEqual(person.lines.map(l => [l.text, l.amount]), [['کالا 3', 300], ['کالا 2', 500]]);
});

const MONEY = {
  students: [{ id: 1, name: 'الف' }, { id: 2, name: 'ب' }],
  packages: [
    { id: 1, student_id: 1, type_id: 1, total_amount: 1000, quantity: 2, start_date: '1405/10/02' },
    { id: 2, student_id: 2, type_id: 1, total_amount: 500, start_date: '1405/10/03' },
    { id: 3, student_id: 2, type_id: 2, total_amount: 200, initial_cost: 70, start_date: '1405/10/04' },
    { id: 4, student_id: 1, total_amount: 0, initial_cost: 900, opening_balance: true, start_date: '1405/10/01' },
    { id: 5, student_id: 1, type_id: 1, total_amount: 800, start_date: '1405/09/05' },
    { id: 6, student_id: 1, type_id: 1, total_amount: 9999, start_date: '1405/09/25' },
    { id: 7, student_id: 1, type_id: 1, total_amount: 50, currency: 'دلار', start_date: '1405/10/02' },
  ],
  payments: [{ student_id: 1, amount: 700, account_id: 1, date_jalali: '1405/10/02' }, { student_id: 2, amount: 100, date_jalali: '1405/10/03' },
    { student_id: 2, amount: 300, cheque: { status: 0 }, date_jalali: '1405/10/03' }, { student_id: 1, amount: 40, date_jalali: '1405/09/20' }],
  expenses: [{ amount: 250, category: 'اجاره', account_id: 1, date_jalali: '1405/10/05' }, { amount: 150, source: 'staff_payment', date_jalali: '1405/10/06' }],
  financial_accounts: [{ id: 1, name: 'بانک', opening_balance: 5 }, { id: 2, name: 'صندوق', opening_balance: 9 }],
  account_transfers: [{ from_account_id: 1, to_account_id: 2, amount: 30, date_jalali: '1405/10/06' }],
};

test('sales: grouped by item or customer, old debts kept apart, total agrees with profit and loss', () => {
  const sb = load(MONEY);
  sb.get("_rp.period = 'this_month'");
  const sales = plain(sb.get('_rpSales(_rpRange(_rp))'));
  assert.equal(sales.value, 1700);
  assert.deepEqual(sales.sections[0].groups.map(g => [g.label, g.amount]), [['کالا 1', 1500], ['کالا 2', 200]]);
  const pl = plain(sb.get("_computeProfitLossReport('this_month')"));
  assert.equal(sales.value + 970, pl.bookedSales);
  assert.match(sales.notes[0], /970/);
  assert.equal(sales.previous, 800, 'ten days of this month are compared with the first ten days of the last one');
  sb.get("_rp.salesBy = 'customer'");
  assert.deepEqual(plain(sb.get('_rpSales(_rpRange(_rp))')).sections[0].groups.map(g => [g.label, g.amount]), [['الف', 1000], ['ب', 700]]);
});

test('cash: agrees with profit and loss, skips uncleared cheques, and shows account movement with transfers', () => {
  const sb = load(MONEY);
  sb.get("_rp.period = 'this_month'");
  const cash = plain(sb.get('_rpCash(_rpRange(_rp))'));
  const pl = plain(sb.get("_computeProfitLossReport('this_month')"));
  assert.equal(cash.value, pl.cashNetProfit);
  assert.equal(cash.value, 400);
  assert.deepEqual(cash.sections[1].groups.map(g => [g.label, g.amount]), [['اجاره', 250], ['حقوق و دستمزد', 150]]);
  assert.deepEqual(cash.sections[2].groups.map(g => [g.label, g.amount, g.meta]), [['بانک', 5, 'ورود 700 · خروج 280'], ['صندوق', 9, 'ورود 30 · خروج 0']]);
  assert.match(cash.notes[1], /^2 /);
});

test('refunds leave net cash in both reports, the account movement and the accountant summary', () => {
  const refund = { student_id: 1, amount: -120, account_id: 1, date_jalali: '1405/10/04', note: 'عودت وجه' };
  const sb = load({ ...MONEY, payments: [...MONEY.payments, refund, { ...refund, amount: -10, date_jalali: '1405/09/21' }, { ...refund, amount: -7, currency: 'دلار' }] });
  sb.get("_rp.period = 'this_month'");
  const cash = plain(sb.get('_rpCash(_rpRange(_rp))'));
  const pl = plain(sb.get("_computeProfitLossReport('this_month')"));
  assert.deepEqual([pl.grossReceived, pl.refunds, pl.refundsCount, pl.receiptsCount, pl.cashReceived, pl.cashNetProfit], [800, 120, 1, 2, 680, 280]);
  assert.equal(cash.value, 280);
  assert.equal(cash.sections[0].total, 800);
  assert.deepEqual(cash.sections[1].groups.map(g => [g.label, g.amount]), [['اجاره', 250], ['حقوق و دستمزد', 150], ['عودت وجه به مشتری', 120]]);
  assert.match(cash.sections[1].groups[2].lines[0].text, /^الف.* · عودت وجه$/);
  assert.equal(cash.sections[2].groups[0].meta, 'ورود 700 · خروج 400');
  const summary = new Map(plain(sb.get('_rpAccountantSheets(_rpBuild())'))[0][1]);
  assert.deepEqual(['دریافت‌شده (بدون چک وصول‌نشده)', 'عودت وجه به مشتری', 'هزینه و پرداخت', 'خالص دریافت و پرداخت'].map(key => summary.get(key)), [800, 120, 400, 280]);
  // بدون عودت وجه، ردیف اضافه‌ای در بسته حسابدار نمی‌آید
  const clean = load(MONEY);
  clean.get("_rp.period = 'this_month'");
  assert.equal(new Map(plain(clean.get('_rpAccountantSheets(_rpBuild())'))[0][1]).has('عودت وجه به مشتری'), false);
});

test('payables are bucketed by due date from the cash forecast', () => {
  const sb = load({ purchases: [{ supplier_id: 5, due_date_jalali: '' }] });
  sb._suppliersForFinance = () => [{ id: 5, balance: 400 }];
  sb._cashForecast = () => ({ outgoing: [-3, 0, 20, 45].map((dueIn, i) => ({ dueIn, amount: 10 ** i, name: 'x', title: 'مانده خرید', date: '1405/10/10' })), cheques: [] });
  const report = plain(sb.get('_rpPayables()'));
  assert.equal(report.value, 111);
  assert.deepEqual(report.sections[0].groups.map(g => [g.key, g.amount]), [['late', 1], ['week', 10], ['month', 100], ['later', 1000]]);
  assert.match(report.notes.join(' '), /400.*1 خرید سررسید ندارد/);
});

test('periods: custom compares with the same length before; a wrong range is refused', () => {
  const sb = load({});
  const range = sb.get("_rpRange({ period: 'custom', from: '1405/10/01', to: '1405/10/10' })");
  assert.deepEqual([range.has('1405/10/10'), range.has('1405/10/11'), range.before('1405/09/21'), range.before('1405/09/20'), range.before('1405/10/01'), range.has('')], [true, false, true, false, false, false]);
  assert.equal(sb.get("_rpRange({ period: 'custom', from: '1405/10/10', to: '1405/10/01' })"), null);
  const last = sb.get("_rpRange({ period: 'last_month' })");
  assert.deepEqual([last.before('1405/08/30'), last.before('1405/09/01')], [true, false]);
  assert.equal(sb.get("_rpRange({ period: 'all' })").before, null);
  const recent = sb.get("_rpRange({ period: 'days30' })");
  assert.deepEqual([recent.has('1405/09/11'), recent.has('1405/09/10'), recent.before('1405/09/10'), recent.before('1405/08/11'), recent.before('1405/08/10')], [true, false, true, true, false]);
});

const SHOP = {
  ...MONEY,
  package_types: [{ id: 1, label: 'کالا 1', track_stock: true, stock_qty: 4 }, { id: 2, label: 'کالا 2', track_stock: true, stock_qty: 3, buy_price: 90 }, { id: 3, label: 'کالا 3', track_stock: true, stock_qty: 0 }, { id: 4, label: 'خدمت' }],
  purchases: [{ id: 1, supplier_id: 5, date_jalali: '1405/01/01', items: [{ type_id: 1, name: 'کالا 1', qty: 10, unit_price: 100 }] },
    { id: 2, supplier_id: 5, date_jalali: '1405/10/03', items: [{ name: 'کالا 1', qty: 1, unit_price: 300 }] },
    { id: 3, supplier_id: 5, status: 'cancelled', date_jalali: '1405/10/01', items: [{ type_id: 1, qty: 1, unit_price: 5000 }] }],
  stock_moves: [{ type_id: 2, date_jalali: '1405/01/01' }],
  staff: [{ id: 7, name: 'هستی' }], staff_payments: [{ id: 70, staff_id: 7 }], staff_reminders: [{ id: 1, staff_id: 7, left: 60, due_date_jalali: '1405/10/20' }],
};

test('profit uses the purchase price of the sale day and keeps items without a cost apart', () => {
  const sb = load(SHOP);
  sb.get("_rp.period = 'this_month'; _resolvePackageType = id => _db.package_types.find(t => String(t.id) === String(id)) || null");
  const profit = plain(sb.get('_rpProfit(_rpRange(_rp))'));
  // کالا ۱: (۱۰۰۰ − ۲×۱۰۰) + (۵۰۰ − ۳۰۰)؛ کالا ۲: ۲۰۰ − ۹۰
  assert.deepEqual(profit.sections[0].groups.map(g => [g.label, g.amount]), [['کالا 1', 1000], ['کالا 2', 110]]);
  assert.equal(profit.value, 1110);
  assert.equal(profit.sections.length, 1);
  sb.get("_db.packages.push({ id: 9, student_id: 1, type_id: 4, total_amount: 400, start_date: '1405/10/02' })");
  const next = plain(sb.get('_rpProfit(_rpRange(_rp))'));
  assert.equal(next.value, 1110, 'a sale without a cost is never counted as pure profit');
  assert.equal(next.sections[1].total, 400);
  const sales = plain(sb.get('_rpSales(_rpRange(_rp))'));
  assert.equal(next.sections[0].groups.flatMap(g => g.lines).reduce((n, l) => n + l.sale, 0) + next.sections[1].total, sales.value);
});

test('stock value agrees with the stock page and finds goods that do not sell', () => {
  const sb = load(SHOP);
  sb.get("_resolvePackageType = id => _db.package_types.find(t => String(t.id) === String(id)) || null; _db.packages = _db.packages.filter(p => p.type_id !== 2)");
  const stock = plain(sb.get('_rpStock()'));
  assert.equal(stock.value, 4 * 300 + 3 * 90);
  assert.deepEqual(stock.sections[0].groups.map(g => [g.label, g.idle]), [['کالا 2', 279]]);
  assert.deepEqual(stock.sections[1].groups.map(g => [g.label, g.display]), [['کالا 3', 'ناموجود']]);
  assert.equal(load({ package_types: [{ id: 1 }] }).get('_rpStock()'), null, 'no card when nothing is tracked');
});

test('staff cost equals payroll in profit and loss and is hidden without the staff permission', () => {
  const sb = load({ ...SHOP, expenses: [...MONEY.expenses, { amount: 80, source: 'staff_payment', staff_payment_id: 70, date_jalali: '1405/10/07' }] });
  sb.get("_rp.period = 'this_month'");
  const staff = plain(sb.get('_rpStaff(_rpRange(_rp))'));
  assert.equal(staff.value, plain(sb.get("_computeProfitLossReport('this_month')")).payrollExpenses);
  assert.deepEqual(staff.sections[0].groups.map(g => [g.label, g.amount]), [['بدون نام پرسنل', 150], ['هستی', 80]]);
  assert.deepEqual(staff.sections[1].groups.map(g => [g.label, g.amount]), [['هستی', 60]]);
  sb._teamCan = page => page !== 'staff';
  assert.equal(sb.get('_rpStaff(_rpRange(_rp))'), null);
});

test('trend and accountant package reconcile with the reports and keep other currencies visible', () => {
  const sb = load(SHOP);
  sb.get("_rp.period = 'this_month'");
  const trend = plain(sb.get('_rpTrend()'));
  assert.deepEqual([trend.length, trend[5].inn, trend[5].out, trend[4].inn], [6, 800, 400, 40]);
  const sheets = Object.fromEntries(plain(sb.get('_rpAccountantSheets(_rpBuild())')));
  const docs = name => sheets[name].slice(1).filter(r => /^[A-Z]+-/.test(r[0] || ''));
  const column = (name, title, currency) => { const head = sheets[name][0];
    return docs(name).filter(r => r[head.indexOf('ارز')] === currency).reduce((n, r) => n + r[head.indexOf(title)], 0); };
  assert.equal(column('فروش', 'مبلغ خالص', 'تومان'), 1700);
  assert.equal(column('فروش', 'بدهی قبلی', 'تومان'), 970);
  assert.equal(column('فروش', 'مبلغ خالص', 'دلار'), 50);
  assert.equal(column('هزینه و پرداخت', 'مبلغ', 'تومان'), 400);
  assert.equal(docs('خرید').length, 1, 'a cancelled purchase is left out');
  assert.equal(docs('چک‌ها').length, 1);
  for (const name of Object.keys(sheets)) assert.ok(name.length <= 31 && !/[\\/?*[\]:]/.test(name));
});

function followSetup(extraDb = {}) {
  const sb = load({
    students: [{ id: 1, name: 'الف', contact_history: [{ at: '1405/10/08', result: 'پاسخ نداد' }] }, { id: 2, name: 'ب' }, { id: 3, name: 'پ' }],
    packages: [{ id: 1, student_id: 1, type_id: 1, total_amount: 900, start_date: '1405/06/10' }, { id: 2, student_id: 2, type_id: 1, total_amount: 500, start_date: '1405/06/10' },
      { id: 3, student_id: 3, type_id: 1, total_amount: 200, start_date: '1405/10/01', payment_due_date: '1405/11/01' }],
    reminders: [], ...extraDb,
  });
  const calls = [], fields = {}, toasts = [];
  Object.assign(sb, { calls, fields, toasts, document: { getElementById: id => (id in fields ? { value: fields[id] } : null) }, showToast: m => toasts.push(m), closeModal: () => calls.push(['close']),
    _teamAccessSession: () => null, _teamCanWriteOwnerStudents: () => true, _teamEmail: () => 'me@x', _queueStudentRow: s => calls.push(['student', s.id]), _save: () => calls.push(['save']),
    readCalendarDateField: id => fields[id] || '', _expenseAmountValue: value => Number(value) || 0, setContent() {}, _rpRepaintSpy: 0 });
  sb.window.api = { reminders: { add: async p => { sb._db.reminders.push({ id: 50, student_id: p.student_id, source: p.source, title: p.title, due_date_jalali: p.due_date, amount: p.amount, done: false }); },
    update: async p => { Object.assign(sb._db.reminders.find(r => r.id === p.id), p.patch); } } };
  sb.get("_rpRepaint = () => { _rp.models = { list: [_rpAging()] }; }; _rpRepaint()");
  return sb;
}

test('follow-up list: overdue debts without a recent contact, and promises that are due', () => {
  const due = db => plain(followSetup(db).get('_rpAging()')).sections[0].due.map(g => g.label);
  assert.deepEqual(due(), ['ب'], 'recently contacted and not-yet-due customers are left out');
  assert.deepEqual(due({ reminders: [{ id: 1, student_id: 2, source: 'payment_promise', amount: 100, due_date_jalali: '1405/10/15' }] }), [], 'a promise in the future waits');
  assert.deepEqual(due({ reminders: [{ id: 1, student_id: 1, source: 'payment_promise', amount: 100, due_date_jalali: '1405/10/10' }] }), ['الف', 'ب']);
  assert.deepEqual(due({ reminders: [{ id: 1, student_id: 1, source: 'payment_promise', done: true, amount: 100, due_date_jalali: '1405/10/09' }] }), ['ب']);
});

test('saving a follow-up writes one promise per customer and a contact line, and refuses wrong values', async () => {
  const sb = followSetup();
  const save = () => sb.get('saveDebtFollowup(2)');
  await save();
  assert.equal(sb.calls.length, 0);
  sb.fields['rp-promise-date'] = '1405/10/09'; sb.fields['rp-promise-amount'] = '300';
  await save();
  sb.fields['rp-promise-date'] = '1405/10/20'; sb.fields['rp-promise-amount'] = '501';
  await save();
  assert.equal(sb._db.reminders.length, 0);
  assert.equal(sb.toasts.length, 3);
  sb.fields['rp-promise-amount'] = '300';
  await save();
  assert.deepEqual(plain(sb._db.reminders).map(r => [r.source, r.due_date_jalali, r.amount]), [['payment_promise', '1405/10/20', 300]]);
  const history = plain(sb._db.students[1].contact_history);
  assert.equal(history[0].result, 'قول پرداخت داد');
  assert.match(history[0].note, /300 تومان برای 1405\/10\/20/);
  sb.fields['rp-promise-date'] = '1405/10/25'; sb.fields['rp-result'] = 'مهلت خواست';
  await save();
  assert.deepEqual(plain(sb._db.reminders).map(r => r.due_date_jalali), ['1405/10/25'], 'the same promise moves; no second one');
  assert.equal(sb._db.students[1].contact_history.length, 2);
  sb.get("_studentsForFinance = () => [{ id: 2, name: 'ب', balance: 500 }]; _rowsForStudent = () => []");
  assert.match(sb.get('_rpAging()').sections[0].groups[0].follow.last, /مهلت خواست/, 'a cached customer summary must not hide the new contact');
});

test('the reminder text carries the real balance, or the promise when there is one', () => {
  const sb = followSetup();
  assert.match(sb.get('_rpDebtText(_rpDebtor(2))'), /سلام ب عزیز[\s\S]*500 تومان است و قدیمی‌ترین بخش آن مربوط به 120 روز پیش/);
  sb.get("_db.reminders.push({ id: 1, student_id: 2, source: 'payment_promise', amount: 300, due_date_jalali: '1405/10/08' }); _rpRepaint()");
  assert.match(sb.get('_rpDebtText(_rpDebtor(2))'), /طبق قرارمان، پرداخت 300 تومان برای 1405\/10\/08/);
});

test('a promise closes when its amount arrives, even early, and stays open after a partial payment', () => {
  const run = (payments, balance) => {
    const promise = { id: 1, student_id: 1, source: 'payment_promise', amount: 300, due_date_jalali: '1405/10/20', created_at: '2026-12-20T00:00:00Z' };
    const sb = vm.createContext({ _db: { students: [{ id: 1 }], packages: [], reminders: [promise], payments: payments.map((p, i) => ({ id: i, student_id: 1, ...p })) },
      _moneyCurrency: c => c || 'تومان', _studentSummary: () => ({ balance }), _isPaymentReminder: () => true, _consumePaymentReminder: r => (r.done = true),
      _jalaliKey: s => day(s) || 0, _reminderDueKey: r => day(r.due_date_jalali), _formatJalali: () => '1405/10/10', _todayJalali: () => [] });
    vm.runInContext(fn(app, '_reconcileStudentPaymentReminders') + '\n_reconcileStudentPaymentReminders(1, _db.payments[_db.payments.length - 1])', sb);
    return !!promise.done;
  };
  const at = '2026-12-22T00:00:00Z';
  assert.equal(run([{ amount: 100, created_at: at }, { amount: 200, created_at: at }], 500), true);
  assert.equal(run([{ amount: 100, created_at: at }], 700), false);
  assert.equal(run([{ amount: 5000, created_at: '2026-12-01T00:00:00Z' }, { amount: 100, created_at: at }], 700), false, 'money received before the promise does not count');
  assert.equal(run([{ amount: 300, currency: 'دلار', created_at: at }], 700), false);
  assert.equal(run([{ amount: 100, created_at: at }], 0), true, 'a settled account needs no promise');
});

test('the page needs the finance permission and waits for complete data', () => {
  assert.match(fn(app, '_teamCan'), /\['transactions','reports'\]\.includes\(page\) && permissions\.includes\('dashboard'\)/);
  assert.match(block, /if \(!_cashForecastReady\(\)\)[\s\S]*_ensureCompleteBusinessParts\(_DASHBOARD_PARTS\)/);
  const readOnly = block.replace(/\/\/ ── پیگیری بدهی[\s\S]*?function _rpToggle/, '');
  assert.notEqual(readOnly, block);
  assert.doesNotMatch(readOnly, /_save\(|_db\.\w+\s*=[^=]|\.push\(\{ \.\.\._db/, 'reports never write data');
});
