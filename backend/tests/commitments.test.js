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
    ...['_formatJalali', '_todayJalali', 'parseJalali', 'isoToJalaliStr', 'jalaliStrToISO', 'formatJalali', '_jalaliKey', '_jalaliParse',
      '_daysUntil', '_jalaliDaysInMonth', '_addMonths'].map(name => fn(app, name)),
    extra.match(/^var _DASHBOARD_PARTS = .+$/m)[0], budget,
    ...['_currentBudgets', '_budgetCoversItem', '_budgetAlerts', '_expenseBudgetWarnings', '_financialAccountBalance'].map(name => fn(extra, name)),
    extra.slice(extra.indexOf('function _forecastDate('), extra.indexOf('async function openDashboardCustomerAccount(')),
  ].join('\n'), ctx);
  const plain = value => JSON.parse(JSON.stringify(value));
  return { ctx, db, forecast: (days = 30) => plain(ctx._cashForecast(days)),
    plan: () => plain(ctx._commitmentPlan(ctx._cashForecast(30))), alerts: () => plain(ctx._commitmentAlerts(ctx._cashForecast(30))),
    cover: row => ctx._purchaseCoverage({ id: 99, supplier_id: 3, date_jalali: '1405/09/24', total_amount: 40, ...row }),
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

test('a new cheque gets a reminder, while an earlier «no reminder» choice is kept', () => {
  const ctx = vm.createContext({ escapeHtml: String, calendarDateFieldHtml: () => '', CHEQUE_FIELDS: { sayad_id: '' }, CHEQUE_BANK_STATUS: ['a'], CHEQUE_STATUS: ['a'] });
  Object.assign(ctx, { enDigits: String, fa: String });
  vm.runInContext(['_sayadCounter', 'chequeReminderOptionsHtml', 'chequeFieldsHtml'].map(name => fn(app, name)).join('\n'), ctx);
  const selected = (row, outgoing) => ctx.chequeFieldsHtml('x', row, outgoing).match(/value="(\d*)" selected>(?:بدون|روز|[۰-۹])/)[1];
  assert.equal(selected(null, true), '3');
  assert.equal(selected(null, false), '3');
  assert.equal(selected({ sayad_id: '1' }, false), '3'); // پرشده از عکس یا پیامک، هنوز ثبت نشده
  assert.equal(selected({ status: 0 }, false), ''); // چک قدیمی بدون یادآور
  assert.equal(selected({ status: 0, remind_days: null }, false), '');
  assert.equal(selected({ status: 0, remind_days: 1 }, false), '1');
  assert.equal(selected({ remind_days: null }, true), '');
  assert.equal(selected({ remind_days: 7 }, true), '7');
});

test('a credit purchase is judged on its due day, including the commitment it leaves unfunded', () => {
  const { cover, db } = setup({ financial_accounts: bank(50), expenses: [cheque(1, 30, '1405/10/04')],
    reminders: [{ id: 1, student_id: 1, amount: 60, due_date_jalali: '1405/10/09' }] });
  const before = JSON.stringify(db);
  const c = cover();
  const early = c.at(5);
  assert.equal(early.date, '۱۴۰۵/۰۹/۲۹');
  assert.equal(early.own.state, 'ready');
  assert.equal(early.harmed.gap, 20); // چک ۳۰ با ۱۰ مانده
  assert.equal(early.harmed.deficit, 20);
  assert.equal(early.state, 'short');
  const after = c.at(16);
  assert.equal(after.own.state, 'depends');
  assert.equal(after.own.gap, 20);
  assert.equal(after.harmed, null);
  assert.equal(cover({ total_amount: 20 }).at(5).state, 'ready');
  assert.equal(JSON.stringify(db), before);
});

test('suggested due dates never create a shortage, skip Fridays and come after the current one', () => {
  const { ctx, cover } = setup({ financial_accounts: bank(10), reminders: [{ id: 1, student_id: 1, amount: 60, due_date_jalali: '1405/10/03' }] });
  // دریافتی پنجشنبه ۱۰/۰۳؛ روز بعد جمعه است، پس شنبه ۱۰/۰۵
  const list = ctx._purchaseDueSuggestions(cover(), ctx._cashForecast(90).incoming, 0);
  assert.deepEqual(Array.from(list, x => [x.date, x.state]), [['۱۴۰۵/۱۰/۰۵', 'depends'], ['۱۴۰۵/۱۰/۰۸', 'depends'], ['۱۴۰۵/۱۰/۲۴', 'depends']]);
  assert.equal(ctx._purchaseDueSuggestions(cover({ total_amount: 500 }), [], 0).length, 0);
});

test('editing replaces the stored purchase and supplier credit is used first', () => {
  const stored = { id: 7, supplier_id: 3, date_jalali: '1405/09/10', due_date_jalali: '1405/09/29', total_amount: 45 };
  const { cover } = setup({ financial_accounts: bank(50), purchases: [stored], expenses: [{ id: 1, source: 'supplier_payment', supplier_id: 3, purchase_id: 7, amount: 15 }] });
  const edited = cover({ id: 7, date_jalali: '1405/09/10', total_amount: 60 });
  assert.equal(edited.amount, 45);
  assert.equal(edited.at(5).state, 'ready');
  assert.equal(cover({ id: 7, total_amount: 15 }), null);
});

test('safe purchase money keeps upcoming commitments funded, with receipts shown separately', () => {
  const rows = { financial_accounts: bank(100), expenses: [cheque(1, 60, '1405/10/10'), cheque(2, 500, '1405/12/01')],
    reminders: [{ id: 1, student_id: 1, amount: 25, due_date_jalali: '1405/10/02' }] };
  const safe = extraRows => { const { hasAccounts, ...rest } = setup({ ...rows, ...extraRows }).ctx._safePurchaseBudget(); return { ...rest }; };
  assert.deepEqual(safe(), { cash: 100, committed: 60, missing: 0, safe: 40, hopeful: 65, limitedBy: '' });
  // دریافتی بعد از سررسید چک کمکی نمی‌کند و پول امروز سقف است
  assert.equal(safe({ reminders: [{ id: 1, student_id: 1, amount: 900, due_date_jalali: '1405/10/11' }] }).hopeful, 40);
  assert.equal(safe({ reminders: [{ id: 1, student_id: 1, amount: 900, due_date_jalali: '1405/10/02' }] }).hopeful, 100);
  const short = safe({ financial_accounts: bank(50) });
  assert.deepEqual([short.safe, short.missing, short.hopeful], [0, 10, 15]);
  assert.equal(setup({}).ctx._safePurchaseBudget().hasAccounts, false);
});

test('safe purchase money also respects the total expense limit', () => {
  const { ctx } = setup({ financial_accounts: bank(100), financial_budgets: [{ id: 1, year: 1405, month: 9, expense_limit: 50 }],
    expenses: [{ id: 5, amount: 20, category: 'سایر', date_jalali: '1405/09/10' }, cheque(1, 10, '1405/09/28'), cheque(2, 30, '1405/10/05')] });
  const s = ctx._safePurchaseBudget();
  assert.deepEqual([s.safe, s.hopeful, s.limitedBy], [20, 20, 'آذر ۱۴۰۵']);
});

test('reorders spend limited money on the most profitable missing goods first', () => {
  const src = read('app-suppliers.js');
  const ctx = vm.createContext({});
  vm.runInContext([src.match(/^const REORDER_FIRST_DAYS = .+$/m)[0], fn(src, '_rankReorder'), fn(src, '_fitReorderToMoney')].join('\n'), ctx);
  const rows = [
    { key: 'dead', qty: 5, stock: 0, daily: 0, price: 10, sale: 90 },
    { key: 'slow', qty: 10, stock: 0, daily: 0.5, price: 10, sale: 20 },
    { key: 'top', qty: 40, stock: 0, daily: 2, price: 10, sale: 30 },
    { key: 'later', qty: 40, stock: 20, daily: 2, price: 10, sale: 30 },
    { key: 'noprice', qty: 9, stock: 0, daily: 1, price: 0, sale: 0 },
  ];
  const before = JSON.stringify(rows);
  const fit = money => { const r = ctx._fitReorderToMoney(rows, money); return { ...Object.fromEntries(r.qty), left: r.left }; };
  assert.equal(ctx._rankReorder(rows)[0].key, 'top');
  assert.equal(ctx._rankReorder(rows).at(-1).key, 'dead');
  assert.deepEqual(fit(105), { top: 10, slow: 0, later: 0, noprice: 0, dead: 0, left: 5 });
  // اول نیاز دو هفته همه پرفروش‌ها (۲۸ + ۷ + ۸)، نه همه پول برای یک کالا
  assert.deepEqual(fit(430), { top: 28, slow: 7, later: 8, noprice: 0, dead: 0, left: 0 });
  assert.deepEqual(fit(5000), { top: 40, slow: 10, later: 40, noprice: 0, dead: 5, left: 4050 });
  assert.equal(fit(0).top, 0);
  assert.equal(JSON.stringify(rows), before);
});
