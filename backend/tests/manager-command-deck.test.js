const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), extra = read('app-extra.js'), finance = read('app-finance.js');
const functions = (source, names) => names.map(name => {
  const start = source.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}).join('\n');

function setup(db = {}, allowed = true) {
  const ctx = vm.createContext({
    _db: db, _mainCurrency: () => 'تومان', _financePolicy: () => db.meta?.finance_policy,
    _canViewFinanceMargin: () => allowed, _teamCanSeeFinanceAmounts: () => true,
    showToast: msg => { ctx.message = msg; }, fmt: String, fa: String,
    escapeHtml: text => String(text).replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    DateService: { isGregorianYear: year => year > 1700 },
    JMONTHS: [], GMONTHS: []
  });
  vm.runInContext([
    app.slice(app.indexOf('function div('), app.indexOf('function jMonthLength(')),
    app.match(/^function (?:enDigits|faDigits|_faDigits)\(.+$/gm).join('\n'),
    functions(app, ['_formatJalali', 'parseJalali', 'isoToJalaliStr', 'jalaliStrToISO', 'formatJalali',
      '_jalaliKey', '_jalaliParse', '_daysUntil', '_jalaliDaysInMonth', '_addMonths',
      '_supplierPurchaseTotal', '_packagePaymentDueDate', '_packageQuantity', '_costMethod', '_costMethodLabel', '_costBook', '_averageCostBook',
      '_jalaliDayNum', '_serviceMergeKey', '_serviceLabelKey', '_resolvePackageType', '_moneyCurrency', '_isKnownCurrency']),
    app.match(/^const _ALL_CURRENCIES[\s\S]*?;$/m)[0],
    functions(extra, ['staffIsPersonnel', 'staffIsActive', '_financialAccountBalance']),
    extra.slice(extra.indexOf('function _forecastDate('), extra.indexOf('const _CASH_FORECAST_DOCUMENT_PARTS')),
    read('app-allocations.js'), finance.slice(finance.indexOf('function _managerDeckSales('))
  ].join('\n'), ctx);
  return ctx;
}
const ref = '1405/07/15';
const account = opening_balance => [{ id: 1, opening_balance }];
const expense = { date_jalali: '1405/06/01', amount: 300 };
const report = db => setup(db)._computeManagerCommandDeck(ref);
const card = (db, id) => report(db).cards.find(c => c.id === id);
const sale = (date, amount) => ({ date_jalali: date, status: 'final', total_amount: amount,
  lines: [{ type_id: 1, quantity: 1, unit_price: amount + 10, discount: 10 }] });

test('cash uses face values and finds the first shortage beyond day 14', () => {
  const db = { financial_accounts: account(500), expenses: [expense,
    { account_id: 1, amount: 100, cheque: { status: 0, amount: 100, due: '1405/07/20' } },
    { cheque: { status: 0, amount: 600, due: '1405/08/05' } }],
    payments: [{ cheque: { status: 0, amount: 50, due: '1405/07/25' } }] };
  const cash = card(db, 'cash');
  assert.equal(cash.value, 450);
  assert.equal(cash.status, 'danger');
  assert.equal(cash.details.first.amount, 200);
  assert.equal(cash.details.first.date, '۱۴۰۵/۰۸/۰۵');
  assert.equal(card({ ...db, financial_accounts: account(900) }, 'cash').status, 'ok');
  assert.equal(card({ financial_accounts: account(30), expenses: [expense] }, 'cash').status, 'warn');
});

test('replacement price, discounts, cancelled invoices, currencies and break-even', () => {
  const db = {
    staff: [{ salary: 100 }, { salary: 900, is_active: false }], expenses: [expense],
    package_types: [{ id: 1, buy_price: 10 }],
    purchases: [{ date_jalali: '1405/06/01', items: [{ type_id: 1, unit_price: 40 }] },
      { date_jalali: '1405/07/14', items: [{ type_id: 1, unit_price: 80 }] },
      { date_jalali: '1405/07/20', items: [{ type_id: 1, unit_price: 1 }] }],
    invoices: [sale('1405/06/10', 200), sale(ref, 100), { ...sale(ref, 800), status: 'void' },
      { ...sale(ref, 800), currency: 'USD' }],
    packages: [{ invoice_id: 1, start_date: ref, total_amount: 100 }]
  };
  const margin = card(db, 'margin');
  assert.equal(margin.value, 25); // سود روی خرید: ۲۰ روی ۸۰
  assert.equal(margin.status, 'danger');
  assert.equal(margin.details.previous.markup, 400);
  assert.equal(margin.details.previous.margin, 80);
  const goal = card(db, 'breakeven');
  assert.equal(goal.details.goal, 1000);
  assert.equal(goal.details.expected, 500);
  assert.equal(goal.status, 'danger');
});

test('service only and missing product costs', () => {
  const db = { invoices: [sale(ref, 100)], staff: [{ salary: 100 }], package_types: [{ id: 1, item_kind: 'service' }] };
  assert.equal(card(db, 'breakeven').details.goal, 100);
  assert.equal(card(db, 'margin').status, 'incomplete');
  db.package_types[0].buy_price = 20;
  db.packages = [{ type_id: 2, total_amount: 10, start_date: ref }];
  assert.equal(card(db, 'margin').details.current.missing, 1);
  assert.equal(card(db, 'margin').value, 400);
});

test('aging buckets and linked reversed cheque counted once', () => {
  const db = { students: [{ id: 1, name: 'مشتری اول' }],
    packages: ['1405/06/20', '1405/06/01', '1405/05/01'].map((date, i) => ({
      id: i + 1, student_id: 1, total_amount: 100, start_date: date, payment_due_date: date
    })), payments: [{ package_id: 3, student_id: 1, cheque: { amount: 100, status: 2, due: '1405/05/01' } }] };
  const aging = card(db, 'debt');
  assert.deepEqual(Object.values(aging.details.buckets), [100, 100, 100]);
  assert.equal(aging.details.old, 200);
  assert.equal(aging.details.top[0].name, 'مشتری اول');
  assert.equal(aging.status, 'danger');
  assert.equal(card({}, 'debt').status, 'ok');
});

test('runway uses three completed months and de-duplicates salary', () => {
  const db = { expenses: [expense, { ...expense, amount: 150, source: 'staff_payment', staff_payment_id: 1 }],
    staff_payments: [{ ...expense, id: 1, amount: 150 }] };
  for (const [cash, status] of [[0,'danger'], [450,'danger'], [600,'warn'], [900,'warn'], [1050,'ok']]) {
    const runway = card({ ...db, financial_accounts: account(cash) }, 'runway');
    assert.equal(runway.value, cash / 150);
    assert.equal(runway.status, status);
  }
  for (const key of ['cash', 'breakeven', 'margin', 'runway']) assert.equal(card({}, key).status, 'incomplete');
});

test('target gap and monthly pace boundaries', () => {
  const db = { package_types: [{ id: 1, buy_price: 50 }], invoices: [sale(ref, 100)],
    staff: [{ salary: 100 }], meta: { finance_policy: { min_margin_pct: 102 } } };
  assert.equal(card(db, 'margin').status, 'warn');
  assert.equal(card(db, 'breakeven').status, 'ok');
  db.meta.finance_policy.min_margin_pct = 104;
  assert.equal(card(db, 'margin').status, 'danger');
  db.staff[0].salary = 110;
  assert.equal(card(db, 'breakeven').status, 'warn');
  db.meta.finance_policy.min_margin_pct = 100;
  assert.equal(card(db, 'margin').status, 'ok');
});

test('permissions prevent loading and exporting financial data', async () => {
  const ctx = setup({}, false);
  await ctx.openManagerCommandDeckModal();
  assert.match(ctx.message, /دسترسی/);
  ctx.copyManagerCommandDeck();
  ctx.printManagerCommandDeck();
  ctx._canViewFinanceMargin = () => true;
  ctx._teamCanSeeFinanceAmounts = () => false;
  assert.equal(ctx._managerDeckAllowed(), false);
});

test('copy, print, guide, menu, lazy loader and responsive CSS', () => {
  const ctx = setup({ financial_accounts: account(500) });
  const result = ctx._computeManagerCommandDeck(ref);
  const text = ctx._managerDeckText(result), html = ctx._managerDeckPrintHtml(result);
  assert.equal(result.cards.length, 5);
  for (const item of result.cards) {
    assert.ok(text.includes(item.title));
    assert.ok(html.includes(item.title));
  }
  assert.match(html, /@page\{size:A4/);
  assert.doesNotMatch(html, /onclick|<button/);
  assert.match(app, /'openManagerCommandDeckModal'/);
  assert.match(app, /اتاق فرمان ۵ عددی مدیر.*openManagerCommandDeckModal/);
  assert.match(read('app-guide.js'), /اتاق فرمان ۵ عددی مدیر/);
  assert.match(read('app.css'), /manager-deck-grid/);
  assert.match(finance, /کپی خلاصه گزارش/);
});

test('break-even takes the settings fixed cost only while recorded costs are lower', () => {
  const db = fixed => ({ meta: { finance_policy: { fixed_monthly_cost: fixed } }, staff: [{ salary: 100 }], expenses: [expense],
    package_types: [{ id: 1, buy_price: 80 }], invoices: [sale(ref, 100)], packages: [{ invoice_id: 1, start_date: ref, total_amount: 100 }] });
  const more = card(db(500), 'breakeven'), less = card(db(50), 'breakeven');
  assert.deepEqual([more.details.fixed, more.details.goal], [500, 2500]);
  assert.match(more.explanation, /هزینه ثابت از تنظیمات: 500/);
  assert.deepEqual([less.details.fixed, less.details.goal], [200, 1000]);
  assert.doesNotMatch(less.explanation, /از تنظیمات/);
});
