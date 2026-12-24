const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const app = read('app.js');
const extra = read('app-extra.js');
const fn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  const rest = source.slice(start);
  return rest.slice(0, rest.indexOf('\n}', rest.indexOf('\n')) + 2);
};

// امروز: ۱۴۰۵/۰۹/۲۴
function setup(rows = {}) {
  const db = { payments: [], purchases: [], expenses: [], reminders: [], students: [{ id: 1, name: 'مشتری الف' }, { id: 2, name: 'شرکت ب' }], ...rows };
  const ctx = vm.createContext({
    _db: db, window: {}, _sbUser: null, META: { calendarType: 'jalali' },
    _mainCurrency: () => 'تومان', _curLabel: () => 'تومان', _curShort: () => 'تومان',
    _appTodayGregorianParts: () => ({ year: 2026, month: 12, day: 15 }),
    _staffReminderSettlement: row => ({ remaining: row.amount }),
    _teamCan: () => true, _tpPartLoaded: () => true, fmt: String, fa: String, escapeHtml: String,
    _supplierPurchaseTotal: row => row.total_amount, _isPaymentReminder: () => true, _reminderPausedByArchive: () => false,
    _isPackageRenewalReminder: () => false,
  });
  const budget = extra.slice(extra.indexOf('function _budgetFor('), extra.indexOf('function _budgetBar('));
  vm.runInContext([read('app-allocations.js'),
    app.slice(app.indexOf('function div('), app.indexOf('function jMonthLength(')),
    app.match(/^function (?:enDigits|faDigits|_faDigits)\(.+$/gm).join('\n'),
    app.match(/^const [JG]MONTHS = .+$/gm).join('\n'), app.match(/^const DateService = \{[\s\S]*?^\};/m)[0],
    ...['_formatJalali', '_todayJalali', 'parseJalali', 'isoToJalaliStr', 'formatJalali', '_jalaliKey', '_jalaliParse',
      '_daysUntil', '_jalaliDaysInMonth', '_addMonths'].map(name => fn(app, name)),
    extra.match(/^var _DASHBOARD_PARTS = .+$/m)[0], budget,
    ...['_currentBudgets', '_budgetAlerts', '_expenseBudgetWarnings', '_financialAccountBalance'].map(name => fn(extra, name)),
    extra.slice(extra.indexOf('function _forecastDate('), extra.indexOf('async function openDashboardCustomerAccount(')),
  ].join('\n'), ctx);
  const plain = value => JSON.parse(JSON.stringify(value));
  return { ctx, db, forecast: (days = 30) => plain(ctx._cashForecast(days)),
    plan: () => plain(ctx._commitmentPlan(ctx._cashForecast(30))), alerts: () => plain(ctx._commitmentAlerts(ctx._cashForecast(30))),
    dues: (days = 30) => plain(ctx._recurringExpenseDues(days)).map(x => x.date), budget: () => plain(ctx._budgetAlerts()) };
}
const cheque = (id, amount, due, row = {}) => ({ id, source: 'supplier_payment', supplier_id: 2, amount: 0, category: 'پرداخت تامین‌کننده', cheque: { amount, status: 0, due }, ...row });
const bank = amount => [{ id: 1, opening_balance: amount }];

test('money is assigned to commitments by due date and only the uncovered part is missing', () => {
  const { plan } = setup({ financial_accounts: bank(100), expenses: [cheque(2, 90, '1405/10/04'), cheque(1, 60, '1405/09/29')] });
  const p = plan();
  assert.deepEqual(p.items.map(x => [x.amount, x.state, x.gap]), [[60, 'ready', 0], [90, 'short', 50]]);
  assert.equal(p.first.amount, 90);
  assert.equal(p.missing, 50);
  assert.equal(p.dailySave, 5); // ۵۰ در ۱۰ روز
});

test('a receipt counts only before the due day, and only as a dependency', () => {
  const pay = due => ({ financial_accounts: bank(0), expenses: [cheque(1, 60, '1405/09/29')],
    payments: [{ id: 5, student_id: 1, amount: 0, cheque: { amount: 80, status: 0, due } }] });
  const before = setup(pay('1405/09/28')).plan();
  assert.equal(before.first.state, 'depends');
  assert.deepEqual(before.sources.map(x => x.amount), [80]);
  const same = setup(pay('1405/09/29')).plan();
  assert.equal(same.first.state, 'short');
  assert.deepEqual(same.sources, []);
});

test('cheques warn within a week; without accounts no shortage is claimed', () => {
  const { alerts } = setup({ expenses: [cheque(1, 60, '1405/09/26'), cheque(2, 70, '1405/10/15')] });
  const list = alerts();
  assert.equal(list.length, 1);
  assert.equal(list[0].kind, 'cheque');
  assert.equal(list[0].urgent, true);
  assert.doesNotMatch(list[0].detail, /کم است/);
});

test('a far shortage warns early, and undated debts are reported instead of hidden', () => {
  const { alerts, forecast } = setup({ financial_accounts: bank(10), expenses: [cheque(1, 60, '1405/10/15')],
    purchases: [{ id: 1, supplier_id: 3, total_amount: 40, date_jalali: '1405/09/01' }], staff_monthly: [{ total: 30 }, { total: 9, paid: 1 }] });
  assert.deepEqual(alerts().map(x => x.kind), ['cheque', 'commitment']);
  assert.match(alerts()[0].detail, /50 تومان کم است/);
  assert.deepEqual(forecast().undated.map(x => x.amount).sort(), [30, 40]);
  assert.equal(forecast().totals.outgoing, 60);
});

const rent = (id, date, row = {}) => ({ id, category: 'اجاره', amount: 100, date_jalali: date, description: 'اجاره دفتر', ...row });
const remind = (expense_id, due, row = {}) => ({ id: expense_id, expense_id, due_date_jalali: due, repeat_months: 1, amount: 100, category: 'اجاره', description: 'اجاره دفتر', ...row });

test('recurring expenses roll forward when paid and keep only the latest missed turn', () => {
  const origin = rent(1, '1405/06/05');
  const run = (expenses, days, reminders = [remind(1, '1405/07/05')]) => setup({ expenses, expense_reminders: reminders }).dues(days);
  assert.deepEqual(run([origin], 30), ['۱۴۰۵/۰۹/۰۵', '۱۴۰۵/۱۰/۰۵']);
  assert.deepEqual(run([origin, rent(2, '1405/09/07', { description: 'اجاره دفتر آذر ۱۴۰۵', amount: 160 })], 30), ['۱۴۰۵/۱۰/۰۵']);
  assert.deepEqual(run([origin, rent(2, '1405/09/22', { description: '' })], 30), ['۱۴۰۵/۱۰/۰۵']); // ۱۷ روز دیرتر پرداخت شده
  assert.deepEqual(run([origin, rent(2, '1405/09/07', { description: 'انبار' })], 0), ['۱۴۰۵/۰۹/۰۵']);
  assert.deepEqual(run([origin, rent(2, '1405/09/05')], 30, [remind(1, '1405/07/05'), remind(2, '1405/10/05')]), ['۱۴۰۵/۱۰/۰۵']);
});

test('recurring expenses are commitments in the forecast but not debts in the report', () => {
  const { ctx } = setup({ expenses: [rent(1, '1405/09/05')], expense_reminders: [remind(1, '1405/10/05')] });
  assert.equal(ctx._cashForecast(30).totals.outgoing, 100);
  assert.equal(ctx._cashForecast(36500, { recurring: false }).totals.outgoing, 0);
  assert.match(extra, /_cashForecast\(36500, \{ recurring: false \}\)/);
});

test('budget warns on spent, on upcoming commitments, and ignores other currencies', () => {
  const budgets = limits => [{ id: 1, year: 1405, month: 9, expense_limit: 0, category_limits: {}, ...limits }];
  const spent = { id: 1, category: 'تبلیغات', amount: 70, date_jalali: '1405/09/10' };
  assert.deepEqual(setup({ financial_budgets: budgets({ category_limits: { 'تبلیغات': 100 } }),
    expenses: [spent, { ...spent, id: 2, amount: 900, currency: 'USD' }] }).budget(), []);
  const ahead = setup({ financial_budgets: budgets({ expense_limit: 100 }), expenses: [spent, cheque(3, 50, '1405/09/29'), cheque(4, 500, '1405/10/02')] }).budget();
  assert.equal(ahead.length, 1);
  assert.match(ahead[0].detail, /با 50 تومان تعهد پیش رو، 20 تومان از سقف/);
  assert.match(setup({ financial_budgets: budgets({ expense_limit: 60 }), expenses: [spent] }).budget()[0].detail, /10 تومان بیشتر از سقف/);
  assert.equal(setup({ financial_budgets: budgets({ expense_limit: 80 }), expenses: [spent] }).budget()[0].urgent, false);
});

test('the expense form warns before saving and does not count the edited expense twice', () => {
  const { ctx } = setup({ financial_budgets: [{ id: 1, year: 1405, month: 9, category_limits: { 'اجاره': 100 } }], expenses: [rent(1, '1405/09/05', { amount: 90 })] });
  const warn = input => ctx._expenseBudgetWarnings({ category: 'اجاره', date: '1405/09/20', ...input });
  assert.match(warn({ amount: 20 })[0], /10 تومان از سقف/);
  assert.equal(warn({ amount: 95, excludeId: 1 }).length, 0);
  assert.equal(warn({ amount: 20, date: '1405/10/01' }).length, 0);
});

test('a new outgoing cheque gets a reminder, while an earlier «no reminder» choice is kept', () => {
  const ctx = vm.createContext({ escapeHtml: String, calendarDateFieldHtml: () => '', CHEQUE_FIELDS: { sayad_id: '' }, CHEQUE_BANK_STATUS: ['a'], CHEQUE_STATUS: ['a'] });
  vm.runInContext(fn(app, 'chequeReminderOptionsHtml') + '\n' + fn(app, 'chequeFieldsHtml'), ctx);
  const selected = (row, outgoing) => ctx.chequeFieldsHtml('x', row, outgoing).match(/value="(\d*)" selected>(?:بدون|روز|[۰-۹])/)[1];
  assert.equal(selected(null, true), '3');
  assert.equal(selected(null, false), '');
  assert.equal(selected({ remind_days: null }, true), '');
  assert.equal(selected({ remind_days: 7 }, true), '7');
});
