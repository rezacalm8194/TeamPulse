const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { teamCanReadCollection } = require('../utils/teamTodoMerge');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const app = read('app.js');
const extra = read('app-extra.js');

function functions(source, names) {
  return names.map(name => {
    const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
    assert.notEqual(start, -1, name);
    const rest = source.slice(start);
    return rest.slice(0, rest.indexOf('\n}', rest.indexOf('\n')) + 2 || rest.indexOf('\n'));
  }).join('\n');
}

function setup(rows = {}, options = {}) {
  const db = { payments: [], purchases: [], expenses: [], reminders: [], ...rows };
  const ctx = vm.createContext({
    _db: db,
    window: { _activeDBKey: 'workspace-a' },
    _sbUser: null,
    _mainCurrency: () => options.currency || 'USD',
    _appTodayGregorianParts: () => ({ year: 2026, month: 12, day: 15 }),
    _staffReminderSettlement: row => ({ remaining: row.remaining ?? row.amount }),
    _studentArchiveFinanceDebt: () => ({ archived: false }),
    _rowsForStudent: (part, id) => (db[part] || []).filter(row => String(row.student_id) === String(id)),
    _resolvePackageType: () => null,
    _packageTypeDisplayFields: () => ({}),
    _isPackageChargeable: () => true,
    _packageQuantity: () => 1,
    _fxBooksFrom: () => [],
    _studentListSummaryCache: null,
    _teamCan: page => page === 'dashboard' && options.allowed !== false,
    _tpPartLoaded: () => true,
    _curLabel: () => options.currency || 'USD',
    _curShort: () => options.currency || 'USD',
    fmt: String,
    fa: String,
    escapeHtml: String,
    META: { calendarType: 'jalali' },
  });
  const calendar = app.slice(app.indexOf('function div('), app.indexOf('function jMonthLength('));
  const digits = app.match(/^function (?:enDigits|faDigits|_faDigits)\(.+$/gm).join('\n');
  const displayDates = app.match(/^const DateService = \{[\s\S]*?^\};/m)[0];
  const gregorianMonths = app.match(/^const [JG]MONTHS = .+$/gm).join('\n');
  const format = functions(app, ['_formatJalali', '_todayJalali']);
  const supplier = functions(app, ['_supplierPurchaseTotal', '_rowsForSupplier', '_supplierListSummary']);
  const customer = functions(app, ['_studentListSummary', '_isPaymentReminder', '_reminderPausedByArchive']);
  const dates = functions(app, ['parseJalali', 'isoToJalaliStr', 'formatJalali', '_jalaliKey', '_jalaliParse', '_daysUntil', '_jalaliDaysInMonth', '_addMonths']);
  const forecast = extra.slice(extra.indexOf('function _forecastDate('), extra.indexOf('async function openDashboardCustomerAccount('));
  vm.runInContext([read('app-allocations.js'), calendar, digits, format, supplier, customer, dates, displayDates, gregorianMonths, forecast,
    functions(extra, ['_financialAccountBalance']),
    extra.match(/^var _DASHBOARD_PARTS = .+$/m)[0],
    'const _moneyCurrency = value => value || _mainCurrency(); const _isTomanCurrency = value => _moneyCurrency(value) === _mainCurrency();',
  ].join('\n'), ctx);
  return { ctx, db, forecast: days => JSON.parse(JSON.stringify(ctx._cashForecast(days))) };
}

const day = '2026-12-20';
const receipt = ({ amount = 40, status = 0, due = day, ...row } = {}) => ({
  student_id: 1, amount: 0, ...row, cheque: { amount, status, due, ...row.cheque },
});
const supplierPayment = row => ({ ...row, source: 'supplier_payment', supplier_id: row.supplier_id ?? 2 });

test('pending incoming and supplier cheques use face value and their due dates', () => {
  const { forecast } = setup({
    payments: [receipt({ date_jalali: '1405/01/01' }), receipt({ due: '' })],
    expenses: [supplierPayment(receipt({ amount: 25, due: '۱۴۰۵/۰۹/۲۸' })), receipt({ amount: 200 })],
  });
  const f = forecast(7);
  assert.deepEqual(f.cheques.map(x => [x.amount, x.dueIn]), [[40, 5]]);
  assert.deepEqual(f.outgoing.map(x => [x.amount, x.dueIn]), [[25, 4]]);
});

test('excludes active handoffs and closed cheques, and restores a cancelled handoff as incoming', () => {
  const { forecast } = setup({
    payments: [
      receipt({ id: 1, amount: 101 }),
      receipt({ id: 2, amount: 20, cheque: { handed_off: true } }),
      receipt({ id: 3, cheque: { handed_off: true, handoff_status: 'confirmed' } }),
      receipt({ id: 4, status: 1 }), receipt({ id: 5, status: 2 }), receipt({ id: 6, status: 3 }),
    ],
    expenses: [
      supplierPayment(receipt({ cheque_handoff: { payment_id: 1, status: 'pending' } })),
      supplierPayment(receipt({ status: 3, cheque_handoff: { payment_id: 2, status: 'cancelled' } })),
      ...[1, 2, 3].map(status => supplierPayment(receipt({ status }))),
    ],
  });
  assert.deepEqual(forecast().cheques.map(x => x.amount), [20]);
  assert.deepEqual(forecast().outgoing, []);
});

test('applies linked payments and dated pending cheques before allocating unlinked payments to oldest purchases', () => {
  const { forecast } = setup({
    purchases: [
      { id: 3, supplier_id: 2, date_jalali: '1405/09/10', due_date: day, total_amount: 80 },
      { id: 2, supplier_id: 2, date_jalali: '1405/09/02', due_date_jalali: day, items: [{ qty: 2, unit_price: 50 }] },
      { id: 1, supplier_id: 2, date_jalali: '1405/09/01', total_amount: 30 },
      { id: 4, supplier_id: 3, date_jalali: '1405/09/01', due_date: day, total_amount: 70 },
    ],
    expenses: [
      supplierPayment({ purchase_id: '2', amount: 25 }),
      supplierPayment(receipt({ purchase_id: 2, amount: 15, due: '2027-01-20' })),
      supplierPayment(receipt({ purchase_id: 3, amount: 10, due: '2026-12-19' })),
      supplierPayment({ amount: 50 }),
      supplierPayment({ purchase_id: 999, amount: 500 }),
      supplierPayment({ purchase_id: 3, amount: 20, cheque: { status: 1 } }),
      supplierPayment({ purchase_id: 3, amount: 100, cheque: { status: 2 } }),
    ],
  });
  assert.deepEqual(forecast(7).outgoing.map(x => x.amount), [10, 70, 40, 50]);
  assert.equal(forecast(90).outgoing.at(-1).amount, 15);
});

test('uses pending cheque credit once across reminders and across the forecast window', () => {
  const { forecast } = setup({
    payments: [receipt({ package_id: '7', amount: 60, due: '2027-01-20' })],
    reminders: [
      { package_id: 7, due_date_jalali: '2026-12-18', amount: 50 },
      { package_id: 7, due_date_jalali: '2026-12-17', amount: 30 },
      { package_id: 8, due_date_jalali: day, amount: 15 },
      { source: 'cheque_due', due_date_jalali: day, amount: 500 },
      { source: 'session_followup', due_date_jalali: day, amount: 500 },
    ],
  });
  assert.deepEqual(forecast(7).incoming.map(x => x.amount), [20, 15]);
  assert.deepEqual(forecast(7).cheques, []);
  assert.equal(forecast(90).ifAllCollected, 95);
});

test('7, 30 and 90 days include their last day and show three groups and both balances', async () => {
  const { forecast, ctx } = setup({
    financial_accounts: [{ id: 1, opening_balance: 100 }],
    payments: [receipt({ due: '2026-12-22' }), receipt({ amount: 10, due: '2027-01-14' }),
      receipt({ amount: 5, due: '2027-03-15' }), receipt({ amount: 200, due: '2027-03-16' })],
    reminders: [{ due_date_jalali: day, amount: 30 }],
    staff_reminders: [{ due_date_jalali: '1405/09/20', amount: 50, remaining: 20 }, { due_date_jalali: day, done: true, amount: 400 }],
  });
  assert.deepEqual([7, 30, 90].map(days => forecast(days).ifAllCollected), [150, 160, 165]);
  assert.equal(forecast(90).withoutUncertainReceipts, 80);
  const screens = [];
  ctx.openModal = (_, html) => screens.push(html);
  await ctx.openCashForecast(90);
  assert.match(screens[0], /۱۴۰۵\/۱۰\/۰۱/);
  ctx.META.calendarType = 'gregorian';
  await ctx.openCashForecast(90);
  assert.match(screens[1], /۲۲ دسامبر ۲۰۲۶/);
  assert.match(screens[0], /onclick="openCashForecast\(90\)">90 روز/);
  for (const label of ['تعهد پرداخت', 'چک دریافتی در جریان', 'دریافت احتمالی', 'بدون دریافت‌های نامطمئن', 'اگر همه وصول شوند']) {
    assert.ok(screens[0].includes(label));
  }
});

test('filters foreign currencies, including package currency and bank activity, with legacy defaults', () => {
  const { forecast } = setup({
    financial_accounts: [{ id: 1, opening_balance: 100 }, { id: 2, opening_balance: 999, currency: 'EUR' }],
    payments: [{ account_id: 1, amount: 30 }, { account_id: 1, amount: 900, currency: 'EUR' }, receipt({ currency: 'EUR' })],
    expenses: [{ account_id: 1, amount: 8 }, { account_id: 1, amount: 400, currency: 'EUR' }, supplierPayment(receipt({ currency: 'EUR' }))],
    purchases: [{ id: 1, supplier_id: 2, due_date: day, total_amount: 20 }, { id: 2, supplier_id: 2, due_date: day, total_amount: 800, currency: 'EUR' }],
    packages: [{ id: 1, currency: 'EUR' }],
    reminders: [{ package_id: 1, due_date_jalali: day, amount: 800 }, { due_date_jalali: day, amount: 25 }],
    staff_reminders: [{ due_date_jalali: day, amount: 700, currency: 'EUR' }],
  });
  const f = forecast();
  assert.equal(f.withoutUncertainReceipts, 102);
  assert.equal(f.ifAllCollected, 127);
  assert.deepEqual(f.cheques, []);
});

test('does not render a partial forecast, loads purchases, and respects dashboard staff access', async () => {
  const { ctx } = setup();
  const fresh = new Set(['students', 'packages', 'payments', 'sessions', 'reminders', 'expenses', 'wallet_tx']);
  const screens = [];
  const view = { isConnected: true };
  ctx._sbUser = { id: 1 };
  ctx._businessPartCompleteAndFresh = key => fresh.has(key);
  ctx._ensureDocumentParts = async parts => assert.ok(parts.includes('staff_monthly'));
  ctx._ensureCompleteBusinessParts = async parts => {
    assert.ok(parts.includes('purchases'));
    fresh.add('purchases');
  };
  ctx.openModal = (_, html) => screens.push(html);
  ctx.document = { getElementById: () => view };
  assert.match(app, /dashboard: \[[^\n]*'purchases'/);
  assert.match(ctx.cashForecastDashboardHtml(), /داده‌های پیش‌بینی هنوز کامل نیست/);
  await ctx.openCashForecast();
  assert.equal(screens.length, 2);
  assert.doesNotMatch(screens[0], /stat-value/);
  assert.match(screens[1], /stat-value/);
  fresh.delete('purchases');
  ctx._ensureCompleteBusinessParts = async () => {};
  await ctx.openCashForecast();
  assert.match(view.innerHTML, /تلاش مجدد/);
  assert.doesNotMatch(view.innerHTML, /stat-value/);
  assert.equal(teamCanReadCollection(['dashboard'], 'purchases'), true);
  ctx._teamCan = () => false;
  assert.equal(ctx.cashForecastDashboardHtml(), '');
  await ctx.openCashForecast();
  assert.equal(screens.length, 3);
});

test('customer and supplier ledger balances and stored rows are identical before and after each forecast', () => {
  const customer = { id: 1, wallet: 5 };
  const supplier = { id: 2 };
  const { ctx, db, forecast } = setup({
    students: [customer, supplier],
    packages: [{ id: 1, student_id: 1, total_amount: 120 }],
    payments: [{ student_id: 1, amount: 35 }, receipt({ package_id: 1 })],
    purchases: [{ id: 2, supplier_id: 2, total_amount: 95, due_date_jalali: day }],
    expenses: [supplierPayment({ amount: 15 }), supplierPayment(receipt({ purchase_id: 2 }))],
    reminders: [{ package_id: 1, due_date_jalali: day, amount: 50 }],
  });
  const balances = () => {
    ctx._studentListSummaryCache = null;
    return [ctx._studentListSummary(customer).balance, ctx._supplierListSummary(supplier).balance];
  };
  const before = balances();
  assert.deepEqual(before, [80, 80]);
  const serialized = JSON.stringify(db);
  for (const days of [7, 30, 90]) {
    forecast(days);
    assert.deepEqual(balances(), before);
    assert.equal(JSON.stringify(db), serialized);
  }
});

test('forecast labels and date-relative text translate to English', () => {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(read('i18n-en.js'), ctx);
  const { tr } = ctx.window.TP_I18N_EN;
  assert.equal(tr('چک دریافتی در جریان'), 'Pending incoming cheques');
  assert.equal(tr('بدون دریافت‌های نامطمئن'), 'Without uncertain receipts');
  assert.equal(tr('۷ روز دیگر'), 'In 7 days');
  assert.equal(tr('۲ روز عقب‌افتاده'), '2 days overdue');
  assert.equal(tr('پوشش با چک واگذارشده'), 'Covered by handed-off cheques');
  assert.equal(tr('مانده فعلی حساب‌ها'), 'Current account balance');
  assert.equal(tr('جمع'), 'Total');
  assert.equal(tr('احتمال کسری ۴۰۰ در تاریخ ۱۸ دسامبر ۲۰۲۶'), 'Possible shortfall of 400 on 18 December 2026');
});

test('unlinked incoming cheques reserve the oldest remaining reminder for their customer and currency', () => {
  const { db, forecast } = setup({
    financial_accounts: [{ id: 1, opening_balance: 1000 }],
    payments: [receipt({ amount: 150 })],
    reminders: [{ student_id: 1, due_date_jalali: day, amount: 150 }],
  });
  const first = forecast();
  assert.equal(first.cheques[0].amount, 150);
  assert.deepEqual(first.incoming, []);
  assert.equal(first.ifAllCollected, 1150);

  db.payments = [receipt({ amount: 70, package_id: 1 }), receipt({ amount: 50 }),
    receipt({ amount: 30, package_id: 1, student_id: 2 }), receipt({ amount: 500, currency: 'EUR' })];
  db.reminders = [
    { student_id: 1, due_date_jalali: '2026-12-19', amount: 60 },
    { student_id: 1, package_id: 1, due_date_jalali: '2026-12-18', amount: 100 },
    { student_id: 2, due_date_jalali: '2026-12-16', amount: 90 },
    { student_id: 1, due_date_jalali: '2026-12-17', amount: 500, currency: 'EUR' },
  ];
  assert.deepEqual(forecast().incoming.map(x => [x.dueIn, x.amount]), [[1, 90], [4, 40]]);
});

test('both scenarios retain a mid-period low, and forecast views show the amount, date and scenario', async () => {
  const { ctx, forecast } = setup({
    financial_accounts: [{ id: 1, opening_balance: 100 }],
    payments: [receipt({ amount: 600, due: '2027-01-10' })],
    staff_reminders: [{ due_date_jalali: '2026-12-18', amount: 500 }],
  });
  const f = forecast(30);
  const low = { amount: -400, date: '۱۴۰۵/۰۹/۲۷' };
  assert.equal(f.ifAllCollected, 200);
  assert.deepEqual(f.lowest, { withoutUncertainReceipts: low, ifAllCollected: low });
  assert.equal(f.cash, 100);
  assert.deepEqual(f.totals, { outgoing: 500, cheques: 600, incoming: 0 });
  ctx.META.calendarType = 'gregorian';
  const warning = /احتمال کسری 400 در تاریخ ۱۸ دسامبر ۲۰۲۶/;
  assert.match(ctx.cashForecastDashboardHtml(), warning);
  ctx.openModal = (_, html) => {
    assert.match(html, warning);
    assert.match(html, /مانده فعلی حساب‌ها/);
    assert.match(html, /تعهد پرداخت<\/h3>[\s\S]*?500 USD/);
  };
  await ctx.openCashForecast(30);
});

test('overdue items run today with outgoing before incoming, including on the same effective day', () => {
  const { forecast } = setup({
    financial_accounts: [{ id: 1, opening_balance: 100 }],
    payments: [receipt({ amount: 300, due: '2026-12-01' }), receipt({ amount: 50, due: '2026-12-15' })],
    staff_reminders: [{ due_date_jalali: '2026-12-06', amount: 150 }, { due_date_jalali: '2026-12-15', amount: 100 }],
  });
  assert.deepEqual(forecast().lowest.ifAllCollected, { amount: -150, date: '۱۴۰۵/۰۹/۲۴' });
});

test('active handoff covers only the optimistic purchase forecast and leaves ledger rows unchanged', async () => {
  const incoming = receipt({ id: 1, amount: 150, package_id: 1 });
  const handoff = supplierPayment(receipt({ amount: 150, cheque_handoff: { payment_id: 1, status: 'pending' } }));
  const { ctx, db, forecast } = setup({
    financial_accounts: [{ id: 1, opening_balance: 1000 }],
    students: [{ id: 1 }, { id: 2 }],
    packages: [{ id: 1, student_id: 1, total_amount: 150 }],
    payments: [incoming],
    purchases: [{ id: 1, supplier_id: 2, due_date: day, total_amount: 150 }],
    expenses: [handoff],
    reminders: [{ package_id: 1, student_id: 1, due_date_jalali: day, amount: 150 }],
  });
  const before = JSON.stringify(db);
  const balances = () => {
    ctx._studentListSummaryCache = null;
    return [ctx._studentListSummary(db.students[0]).balance, ctx._supplierListSummary(db.students[1]).balance];
  };
  const beforeBalances = balances();
  assert.deepEqual(beforeBalances, [150, 150]);
  const f = forecast();
  assert.equal(f.withoutUncertainReceipts, 850);
  assert.equal(f.ifAllCollected, 1000);
  assert.equal(f.handoffCoverage, 150);
  assert.deepEqual(f.cheques, []);
  assert.deepEqual(f.incoming, []);
  assert.equal(f.lowest.withoutUncertainReceipts.amount, 850);
  assert.equal(f.lowest.ifAllCollected.amount, 1000);
  assert.deepEqual(balances(), beforeBalances);
  assert.equal(JSON.stringify(db), before);
  ctx.openModal = (_, html) => assert.match(html, /پوشش با چک واگذارشده[\s\S]*?150 USD/);
  await ctx.openCashForecast();
  for (const [status, chequeStatus] of [['bounced', 2], ['cancelled', 3]]) {
    handoff.cheque_handoff.status = status;
    handoff.cheque.status = chequeStatus;
    incoming.cheque.status = status === 'bounced' ? 2 : 0;
    assert.equal(forecast().handoffCoverage, 0);
  }
  assert.equal(forecast().cheques[0].amount, 150);
});

test('linked handoffs cover their purchase first, then oldest residual debt, capped and supplier-specific', () => {
  const { db, forecast } = setup({
    financial_accounts: [{ id: 1, opening_balance: 20 }],
    expenses: [
      supplierPayment(receipt({ purchase_id: 2, amount: 90, cheque_handoff: { status: 'confirmed' } })),
      supplierPayment(receipt({ amount: 20, cheque_handoff: { status: 'pending' } })),
      supplierPayment(receipt({ purchase_id: 3, amount: 999, currency: 'EUR', cheque_handoff: { status: 'confirmed' } })),
      supplierPayment({ purchase_id: 2, amount: 20 }),
    ],
    purchases: [
      { id: 1, supplier_id: 2, date_jalali: '1405/09/01', due_date: '2026-12-18', total_amount: 40 },
      { id: 2, supplier_id: 2, date_jalali: '1405/09/02', due_date: '2026-12-28', total_amount: 100 },
      { id: 3, supplier_id: 3, date_jalali: '1405/09/01', due_date: '2026-12-19', total_amount: 15 },
    ],
  });
  assert.equal(forecast(7).handoffCoverage, 30);
  const f = forecast(30);
  assert.equal(f.handoffCoverage, 110);
  assert.equal(f.ifAllCollected, -5);
  assert.deepEqual(f.lowest.ifAllCollected, { amount: -5, date: '۱۴۰۵/۰۹/۲۸' });
  assert.equal(f.withoutUncertainReceipts, -115);
  db.expenses[0].cheque.amount = 500;
  assert.equal(forecast().handoffCoverage, 120);
  assert.equal(forecast().ifAllCollected, 5);
});

test('an invoice reminder counts cash and reserves a pending cheque across different lines once', () => {
  const { forecast } = setup({
    packages: [{ id: 11, student_id: 1, invoice_id: 'sale' }, { id: 12, student_id: 1, invoice_id: 'sale' }],
    payments: [
      { id: 1, student_id: 1, package_id: 11, amount: 25 },
      receipt({ id: 2, package_id: 12, cheque: { amount: 40 } }),
    ],
    reminders: [{ id: 1, invoice_id: 'sale', student_id: 1, amount: 100, due_date_jalali: day }],
  });
  const result = forecast();
  assert.deepEqual(result.incoming.map(row => row.amount), [35]);
  assert.deepEqual(result.cheques.map(row => row.amount), [40]);
});

test('unlinked customer cheques cover invoice reminders after invoice-specific allocations', () => {
  const { forecast } = setup({
    payments: [receipt({ amount: 150 })],
    reminders: [{ id: 1, invoice_id: 'sale', student_id: 1, amount: 150, due_date_jalali: day }],
  });
  const result = forecast();
  assert.deepEqual(result.incoming, []);
  assert.deepEqual(result.cheques.map(row => row.amount), [150]);
});

test('invoice and ordinary reminders consume the same customer credit in due-date order', () => {
  const { forecast } = setup({
    payments: [receipt({ amount: 100 })],
    reminders: [
      { id: 1, student_id: 1, amount: 100, due_date_jalali: '2026-12-21', title: 'Ordinary' },
      { id: 2, invoice_id: 'sale', student_id: 1, amount: 100, due_date_jalali: day, title: 'Invoice' },
    ],
  });
  assert.deepEqual(forecast().incoming.map(row => [row.title, row.amount]), [['Ordinary', 100]]);
});

test('one split cheque reserves each invoice share and only its remainder on the ordinary reminder', () => {
  const allocations = [{ invoice_id: 'one', amount: 30 }, { invoice_id: 'two', amount: 15 }];
  const { forecast, db } = setup({
    payments: [receipt({ amount: 50, allocations })],
    reminders: [
      { id: 1, invoice_id: 'one', student_id: 1, amount: 40, due_date_jalali: day },
      { id: 2, invoice_id: 'two', student_id: 1, amount: 25, due_date_jalali: day },
      { id: 3, student_id: 1, amount: 15, due_date_jalali: day },
    ],
  });
  assert.deepEqual(forecast().cheques.map(row => row.amount), [50]);
  assert.deepEqual(forecast().incoming.map(row => row.amount), [10, 10, 10]);

  Object.assign(db.payments[0], { amount: 50 });
  db.payments[0].cheque.status = 1;
  assert.deepEqual(forecast().cheques, []);
  assert.deepEqual(forecast().incoming.map(row => row.amount), [10, 10, 15]);

  db.payments[0].cheque.status = 2;
  db.payments[0].amount = 0;
  assert.deepEqual(forecast().cheques, []);
  assert.deepEqual(forecast().incoming.map(row => row.amount), [40, 25, 15]);
});

test('a payment promise moves the overdue debt to its new day instead of counting it twice', () => {
  const reminders = [
    { id: 1, student_id: 1, title: 'سررسید پرداخت', due_date_jalali: '2026-12-10', amount: 100 },
    { id: 2, student_id: 1, title: 'تجدید پکیج: الف', due_date_jalali: '2026-12-16', amount: 70 },
    { id: 3, student_id: 1, source: 'payment_promise', title: 'قرار پرداخت', due_date_jalali: '2026-12-20', amount: 60 },
    { id: 4, student_id: 2, title: 'سررسید پرداخت', due_date_jalali: '2026-12-10', amount: 30 },
  ];
  const { ctx, forecast } = setup({ students: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }], reminders });
  vm.runInContext(functions(app, ['_isPackageRenewalReminder']), ctx);
  assert.deepEqual(forecast(30).incoming.map(x => [x.name, x.amount, x.dueIn]).sort((a, b) => a[2] - b[2] || b[1] - a[1]),
    [['A', 40, -5], ['B', 30, -5], ['A', 70, 1], ['A', 60, 5]]);
});
