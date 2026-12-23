const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const finance = read('app-finance.js');
const suppliers = read('app-suppliers.js');
const app = read('app.js');
const extract = (source, names) => names.map(name => {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}).join('\n');
const plain = value => JSON.parse(JSON.stringify(value));
const day = date => Date.parse(date + 'T00:00:00Z') / 86400000;
const iso = value => new Date(value * 86400000).toISOString().slice(0, 10);

function queueFixture() {
  const target = { innerHTML: '', querySelector: () => null };
  const search = { hidden: false };
  const state = { amounts: true };
  const issue = (id, due, amount, properties = {}) => ({
    id, currency: 'USD', cheque: { due, amount, status: 0, sayad: 0, sayad_id: 'sample-' + id, ...properties },
  });
  const db = {
    students: [],
    payments: [
      issue(1, '2027-01-03', 301),
      { ...issue(2, '2027-01-04', 22), currency: 'EUR' },
      issue(3, '2027-01-05', 999, { handed_off: true }),
      issue(4, '2027-01-06', 555, { status: 1 }),
      issue(5, '2027-09-10', 503, { status: '0' }),
      issue(6, '2026-12-31', 406),
      issue(7, '2027-02-01', 702),
    ],
    expenses: [
      { ...issue(8, '2027-01-04', 109), source: 'supplier_payment' },
      { ...issue(9, '2027-01-18', 302), source: 'supplier_payment' },
      { source: 'supplier_payment', cheque_handoff: { payment_id: 7, status: 'confirmed' } },
    ],
  };
  const context = vm.createContext({
    _db: db, META: { calendarType: 'gregorian' },
    document: { getElementById: id => ({
      'cheque-queue-results': target,
      'cheque-queue-search': { closest: () => search },
    })[id] || null },
    _appTodayGregorianParts: () => ({ year: 2027, month: 1, day: 2 }),
    _invoiceText: fa => fa, _teamCanSeeFinanceAmounts: () => state.amounts,
    _teamCan: () => true, _teamPerm: () => true, _isTeamGuest: () => false,
    _moduleEnabled: () => true, _tpSearchNormalize: value => String(value || ''),
    _moneyCurrency: cur => cur || 'USD', _moneyLabel: (value, currency) => value + ' ' + currency,
    _reminderWhen: () => ({ state: '', label: '' }), _receiptState: () => 'pending',
    _invoiceDisplayDate: String, chequeStatusHtml: () => '', escapeHtml: String, fmt: String,
  });
  const calendar = app.slice(app.indexOf('function div('), app.indexOf('function jMonthLength('));
  const digits = app.match(/^function (?:enDigits|faDigits|_faDigits)\(.+$/gm).join('\n');
  const dates = extract(app, ['_jalaliDaysInMonth', 'parseJalali', 'isoToJalaliStr', 'formatJalali',
    '_formatJalali', '_todayJalali', '_jalaliParse', '_daysUntil']);
  const service = app.match(/^const DateService = \{[\s\S]*?^\};/m)[0];
  const months = app.match(/^const GMONTHS = .+$/m)[0];
  const queue = finance.slice(finance.indexOf('const CHEQUE_QUEUE_FILTERS'), finance.indexOf('async function renderChequeQueue()'));
  vm.runInContext([calendar, digits, dates, service, months, queue].join('\n'), context);
  return { context, db, state, target, search };
}

test('keeps the four direction categories visible without counts on an empty cheque page', () => {
  const { context: c, db, target, search } = queueFixture();
  const [payment] = db.payments;
  db.payments = [];
  db.expenses = [];
  c.renderChequeQueueResults();
  assert.equal(search.hidden, true);
  assert.match(target.innerHTML, /ثبت اولین چک/);
  assert.match(target.innerHTML, /هنگام ثبت چک دریافتی یا از ردیف همان چک/);
  assert.equal((target.innerHTML.match(/id="cheque-direction-/g) || []).length, 4);
  assert.ok(target.innerHTML.indexOf('cheque-direction-all') < target.innerHTML.indexOf('ثبت اولین چک'));
  assert.doesNotMatch(target.innerHTML, /cheque-time-|cheque-queue-direction-count|cheque-queue-sort/);
  db.payments = [payment];
  c.renderChequeQueueResults('no matching cheque');
  assert.equal(search.hidden, false);
  assert.match(target.innerHTML, /چکی برای این فیلتر پیدا نشد/);
  assert.ok(target.innerHTML.indexOf('cheque-direction-in') < target.innerHTML.indexOf('cheque-time-pending'));
  assert.match(target.innerHTML, /id="cheque-direction-in"[^>]*>دریافتی <span[^>]*>1<\/span>/);
  assert.doesNotMatch(target.innerHTML, /id="cheque-direction-out"[^>]*>پرداختی <span/);
  assert.match(target.innerHTML, /class="cheque-queue-chip-groups">[\s\S]*?<\/div>\s*<select[^>]*id="cheque-queue-sort"/);
  const rules = read('app.css').match(/^\.cheque-queue-direction-row[^{]*\{[^}]+\}/gm).join('\n');
  assert.match(rules, /display:\s*flex;[^}]*flex-wrap:\s*wrap/);
  assert.doesNotMatch(rules, /\b(?:left|right)\b/);
});

test('groups pending cheque directions by active month and nets each currency independently', () => {
  const { context: c, db } = queueFixture();
  const getMonths = () => {
    const records = c.chequeQueueRows(db.payments, db.expenses, db.students, c.chequeQueueDueDate)
      .map(row => ({
        ...row, monthKey: c.DateServiceForTest.monthKey(c.DateServiceForTest.monthOf(row.due)),
        currency: row.record.currency,
      }));
    return new Map(c.chequeQueueMonthlyDensity(records, c.DateServiceForTest.monthKey(c.DateServiceForTest.currentMonth())));
  };
  vm.runInContext('globalThis.DateServiceForTest = DateService;', c);
  const months = getMonths();
  assert.deepEqual([...months.keys()], ['2027-01', '2027-02', '2027-09']);
  const january = months.get('2027-01');
  assert.equal(january.incoming, 2);
  assert.equal(january.outgoing, 2);
  assert.deepEqual(plain(january.totals.get('USD')), { incoming: 301, outgoing: 411, net: -110 });
  assert.deepEqual(plain(january.totals.get('EUR')), { incoming: 22, outgoing: 0, net: 22 });
  assert.equal(months.get('2027-02').incoming, 0);
  assert.equal(months.get('2027-02').totals.size, 0);
  assert.deepEqual(Array.from(c.chequeQueueMonthlyDensity([], '2027-01')), []);
  c.META.calendarType = 'jalali';
  const jalali = getMonths();
  assert.equal(jalali.get('1405-10').incoming, 3); // December 31 and January 3–4 share a Persian month.
  assert.equal(c.chequeQueueDueDate('2027-02-30'), '');
});

test('renders combined time, direction, month and search filters and hides all amounts without permission', () => {
  const { context: c, state, target } = queueFixture();
  const list = () => target.innerHTML.split('<article class="cheque-queue-row">').slice(1).join('');
  c.renderChequeQueueResults();
  assert.match(target.innerHTML, /cheque-month-2027-09/);
  assert.match(target.innerHTML, /id="cheque-direction-all"[^>]*>همه <span[^>]*>9<\/span>/);
  assert.match(target.innerHTML, /id="cheque-direction-handoff"[^>]*>واگذارشده <span[^>]*>2<\/span>/);
  c.filterChequeQueueMonth('2027-01');
  c.filterChequeQueueDirection('out');
  c.filterChequeQueue('week');
  assert.match(list(), /sample-8/);
  assert.doesNotMatch(list(), /sample-(1|2|3|9)/);
  c.renderChequeQueueResults('sample-9');
  assert.equal(list(), '');
  c.renderChequeQueueResults('');
  c.filterChequeQueueDirection('handoff');
  assert.match(list(), /sample-3/);
  assert.doesNotMatch(list(), /sample-1|sample-7/);
  c.filterChequeQueue('all');
  assert.doesNotMatch(list(), /sample-7/);
  c.filterChequeQueueMonth('2027-01');
  assert.match(list(), /sample-7/);
  assert.match(target.innerHTML, /-110 USD/);
  state.amounts = false;
  c.renderChequeQueueResults();
  assert.doesNotMatch(target.innerHTML, /USD|EUR|تراز خالص/);
  assert.match(target.innerHTML, /دریافتی 2/);
});

function suggestionsFixture() {
  const ctx = vm.createContext({});
  vm.runInContext(extract(suppliers, ['_analyzeOutgoingChequeLiquidity', '_suggestSaferOutgoingChequeDates']), ctx);
  return ctx;
}

test('suggests up to three non-Fridays in the window, using cash at each date and excluding the edited cheque', () => {
  const ctx = suggestionsFixture();
  const todayDay = day('2027-01-01');
  const dueDay = day('2027-01-02');
  const outgoingCheques = [
    { expenseId: 5, dueDay: day('2027-01-13'), amount: 10 },
    { expenseId: 6, dueDay: day('2027-01-28'), amount: 35 },
    { expenseId: 7, dueDay: day('2027-02-01'), amount: 65 },
  ];
  const forecast = {
    cash: 100, withoutUncertainReceipts: 0, ifAllCollected: 60,
    outgoing: [{ dueIn: 27, amount: 35, handoffCoverage: 0 }, { dueIn: 31, amount: 65, handoffCoverage: 0 }],
    cheques: [{ dueIn: 12, amount: 60 }], incoming: [],
  };
  const input = { amount: 50, dueDay, todayDay, expenseId: '5', outgoingCheques, forecast };
  const dates = plain(ctx._suggestSaferOutgoingChequeDates(input));
  assert.deepEqual(dates.map(date => iso(date.day)), ['2027-01-13', '2027-01-14', '2027-01-16']);
  assert.ok(dates.every(date => date.level === 'ok' && date.count === 0 && date.optimistic === 110));
  assert.equal(plain(ctx._suggestSaferOutgoingChequeDates({ ...input, expenseId: null }))[0].count, 1);
  assert.deepEqual(plain(ctx._suggestSaferOutgoingChequeDates({ ...input, amount: 200 })), []);
  const overdue = plain(ctx._suggestSaferOutgoingChequeDates({ ...input, dueDay: todayDay - 100, outgoingCheques: [] }));
  assert.ok(overdue.every(date => date.day >= todayDay + 7 && date.day <= todayDay + 60));
});

test('applies a suggested date to the live form and recalculates the phase-one panel', () => {
  const suggested = { hidden: true, children: [], hasChildNodes() { return this.children.length > 0; },
    append(child) { this.children.push(child); } };
  const trigger = { setAttribute() {} };
  const fields = Object.fromEntries(Object.entries({
    method: 'cheque', amount: '50', 'cheque-status': '0', 'cheque-due': '2027-01-02', supplier: '7', purchase: '',
  }).map(([name, value]) => ['spay-' + name, {
    value, focus() {}, listeners: {}, addEventListener(event, callback) { this.listeners[event] = callback; },
  }]));
  const panel = {
    isConnected: true, classList: { add() {} },
    querySelector: selector => selector.startsWith('#') ? suggested : trigger,
  };
  fields['spay-cheque-liquidity'] = panel;
  const ctx = vm.createContext({
    document: { getElementById: id => fields[id], createElement: () => ({}) },
    window: { _activeDBKey: 'fixture' }, _sbUser: null, _db: { expenses: [] },
    _CASH_FORECAST_DOCUMENT_PARTS: [], _tpPartLoaded: () => true, _mainCurrency: () => 'USD',
    _teamCanSeeFinanceAmounts: () => true, _curShort: () => 'USD', fmt: String, fa: String, escapeHtml: String,
    readCalendarDateField: id => fields[id].value, jalaliStrToISO: String, isoToJalaliStr: String,
    writeCalendarDateField: (id, value) => { fields[id].value = value; fields[id].listeners.change(); },
    _suppliersForFinance: () => [], _daysUntil: due => day(due) - day('2027-01-01'),
    DateService: { monthOf: date => date.slice(0, 7), monthLabel: String, monthKey: String, disp: String },
    _cashForecast: horizon => ({
      cash: 30, withoutUncertainReceipts: 30, ifAllCollected: horizon >= 10 ? 80 : 30,
      outgoing: [], cheques: horizon >= 10 ? [{ dueIn: 10, amount: 50 }] : [], incoming: [],
    }),
  });
  vm.runInContext(extract(suppliers, ['_analyzeOutgoingChequeLiquidity', '_suggestSaferOutgoingChequeDates',
    '_bindOutgoingChequeLiquidity']), ctx);
  ctx._bindOutgoingChequeLiquidity(null);
  assert.match(panel.innerHTML, /کسری پیش‌بینی‌شده/);
  trigger.onclick();
  assert.equal(suggested.hidden, false);
  assert.equal(suggested.children.length, 3);
  assert.match(suggested.children[0].textContent, /2027-01-11 · زرد · بدون چک نزدیک/);
  suggested.children[0].onclick();
  assert.equal(fields['spay-cheque-due'].value, '2027-01-11');
  assert.match(panel.innerHTML, /وصول دریافتی‌ها وابسته است/);
  assert.doesNotMatch(panel.innerHTML, /کسری پیش‌بینی‌شده/);
});

test('uses logical spacing for monthly cards and date suggestions', () => {
  const rules = read('app.css').match(/^\.cheque-(?:month-|date-|queue-chip-groups)[^{]+\{[^}]+\}/gm).join('\n');
  assert.match(rules, /padding-inline:/);
  assert.match(rules, /margin-block-start:/);
  assert.match(rules, /scroll-snap-type:\s*inline/);
  assert.doesNotMatch(rules, /\b(?:left|right)\b/);
});
