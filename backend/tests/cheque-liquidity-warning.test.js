const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const suppliers = read('app-suppliers.js');
const extra = read('app-extra.js');
function declaration(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}

const day = iso => Date.parse(iso + 'T00:00:00Z') / 86400000;
const due = '2027-01-08'; // Friday
const defaultForecast = { cash: 100, withoutUncertainReceipts: 80, ifAllCollected: 95 };
const context = vm.createContext({});
vm.runInContext(declaration(suppliers, '_analyzeOutgoingChequeLiquidity'), context);
function analyze(overrides = {}) {
  return context._analyzeOutgoingChequeLiquidity({
    amount: 25, dueDay: day(due), todayDay: day('2027-01-04'), monthKey: '2027-01',
    outgoingCheques: [], forecast: defaultForecast, ...overrides,
  });
}
const row = (expenseId, date, amount, monthKey = date.slice(0, 7)) =>
  ({ expenseId, date, dueDay: day(date), monthKey, name: 'supplier ' + expenseId, amount });

test('includes both seven-day boundaries and groups by the supplied active-calendar month', () => {
  const rows = [
    row(4, '2027-01-16', 40), row(2, '2027-01-15', 20),
    row(1, '2027-01-01', 10, '1405-10'), row(3, '2026-12-31', 30),
    row(5, '2027-02-01', 50), row(6, '2027-01-04', 60, '1405-10'),
  ];
  const result = analyze({ monthKey: '1405-10', outgoingCheques: rows });
  assert.deepEqual(Array.from(result.nearby), [rows[2], rows[5], rows[1]]);
  assert.equal(result.nearbySummary.count, 3);
  assert.equal(result.nearbySummary.total, 90);
  assert.equal(result.sameMonth.count, 2);
  assert.equal(result.sameMonth.total, 70);
  assert.equal(result.future.count, 4);
  assert.equal(result.future.total, 170);
  assert.equal(analyze({ outgoingCheques: rows }).sameMonth.total, 60);
});

test('prioritizes deficits, warns on collection dependency or two nearby cheques, and marks a positive surplus green', () => {
  assert.equal(analyze().level, 'ok');
  assert.equal(analyze().cash, 100);
  assert.equal(analyze().conservative, 55);
  assert.equal(analyze().optimistic, 70);
  assert.equal(analyze({ amount: 80 }).level, 'warn');
  assert.equal(analyze({ amount: 90 }).level, 'warn');
  const outgoingCheques = [row(1, due, 10), row(2, due, 20)];
  assert.equal(analyze({ outgoingCheques }).level, 'warn');
  const deficit = analyze({ amount: 110, outgoingCheques });
  assert.equal(deficit.level, 'danger');
  assert.equal(deficit.shortfall, 15);
});

test('recognizes Friday and clears the notice on Saturday', () => {
  assert.equal(analyze().friday, true);
  assert.equal(analyze({ dueDay: day('2027-01-09') }).friday, false);
  assert.match(suppliers, /روز کاری بعد \(شنبه\)/);
});

test('replaces the edited cheque exactly once, including its credit against the linked purchase', () => {
  const stored = { id: 42, supplier_id: 7, purchase_id: 5, source: 'supplier_payment',
    cheque: { amount: 40, due, status: 0 } };
  const draftCheque = { ...stored, cheque: { ...stored.cheque, amount: 50 } };
  const db = {
    financial_accounts: [{ id: 1, opening_balance: 200 }],
    expenses: [stored],
    purchases: [{ id: 5, supplier_id: 7, total_amount: 70, due_date: due }],
    payments: [
      { cheque: { amount: 20, due, status: 0 } },
      { cheque: { amount: 100, due: '2027-01-09', status: 0 } },
    ],
    reminders: [{ amount: 10, due_date_jalali: due }],
  };
  const forecastContext = vm.createContext({ _recurringExpenseDues: () => [],
    _db: db, _mainCurrency: () => 'USD', _forecastDate: date => date,
    _daysUntil: date => day(date) - day('2026-11-30'), _jalaliKey: day,
    _supplierPurchaseTotal: purchase => purchase.total_amount,
    _isPaymentReminder: () => true, _reminderPausedByArchive: () => false,
    _formatJalali: () => '2026-11-30', _todayJalali: () => [],
  });
  vm.runInContext(['_financialAccountBalance', '_cashForecast'].map(name => declaration(extra, name)).join('\n'), forecastContext);
  const horizon = day(due) - day('2026-11-30');
  const unedited = forecastContext._cashForecast(horizon);
  assert.equal(unedited.outgoing.length, 2);
  const forecast = forecastContext._cashForecast(horizon, { excludeExpenseId: '42', draftCheque });
  assert.deepEqual(Array.from(forecast.outgoing, item => item.amount), [20]);
  assert.equal(forecast.totals.cheques, 20);
  assert.equal(forecast.totals.incoming, 10);
  const result = analyze({ amount: 50, expenseId: '42', outgoingCheques: [row(42, due, 40)], forecast });
  assert.equal(result.nearbySummary.count, 0);
  assert.equal(result.sameMonth.count, 0);
  assert.equal(result.future.count, 0);
  assert.equal(result.conservative, 130);
  assert.equal(result.optimistic, 160);
  assert.equal(stored.cheque.amount, 40);

  db.expenses = [{ ...stored, account_id: 1, amount: 40, cheque: { ...stored.cheque, status: 1 } }];
  const previouslyCleared = forecastContext._cashForecast(horizon, { excludeExpenseId: '42', draftCheque });
  assert.equal(previouslyCleared.cash, 160);
  assert.equal(previouslyCleared.withoutUncertainReceipts, 180);
});

test('updates with form events, loads incomplete data asynchronously, and clears amounts when hidden or restricted', async () => {
  const changeHandlers = new Map();
  const fields = Object.fromEntries(Object.entries({
    method: 'cash', amount: '25', 'cheque-status': '0', 'cheque-due': due, supplier: '7', purchase: '',
  }).map(([name, value]) => ['spay-' + name, {
    value,
    addEventListener(event, callback) { changeHandlers.set(name + ':' + event, callback); },
  }]));
  const panel = {
    isConnected: true, classList: { add() {} },
    set innerHTML(value) { this.content = value; }, set textContent(value) { this.content = value; },
    replaceChildren() { this.content = ''; },
  };
  fields['spay-cheque-liquidity'] = panel;
  let allowed = true;
  let loaded = false;
  let release;
  const loadGate = new Promise(resolve => { release = resolve; });
  const required = [];
  const ui = vm.createContext({
    document: { getElementById: id => fields[id] },
    window: { _activeDBKey: 'test' }, _sbUser: {},
    _db: { expenses: [] }, _mainCurrency: () => 'USD', _curShort: () => 'USD',
    _CASH_FORECAST_DOCUMENT_PARTS: ['financial_accounts', 'staff_reminders'], _COMMITMENT_EXTRA_PARTS: ['expense_reminders'],
    _tpPartLoaded: () => loaded, _businessPartCompleteAndFresh: () => loaded,
    _tpEnsureExtra: () => loadGate,
    _ensureDocumentParts: async keys => required.push(...keys),
    _ensureCompleteBusinessParts: async keys => { required.push(...keys); loaded = true; },
    _cashForecast: () => defaultForecast,
    _teamCanSeeFinanceAmounts: () => allowed, _suppliersForFinance: () => [],
    readCalendarDateField: id => fields[id].value, jalaliStrToISO: String,
    DateService: { monthOf: date => date.slice(0, 7), monthLabel: String, monthKey: String, disp: String },
    _daysUntil: () => 40, fmt: String, fa: String, escapeHtml: String,
  });
  vm.runInContext(['_analyzeOutgoingChequeLiquidity', '_bindOutgoingChequeLiquidity']
    .map(name => declaration(suppliers, name)).join('\n'), ui);
  const update = (name, value, event = 'change') => {
    fields['spay-' + name].value = value;
    changeHandlers.get(name + ':' + event)();
  };
  ui._bindOutgoingChequeLiquidity(null);
  assert.equal(panel.hidden, true);
  update('method', 'cheque');
  assert.match(panel.content, /بارگیری/);
  release();
  await new Promise(resolve => setImmediate(resolve));
  for (const key of ['financial_accounts', 'staff_reminders', 'payments', 'expenses', 'purchases', 'reminders']) {
    assert.ok(required.includes(key), key);
  }
  assert.match(panel.content, /55 USD/);
  assert.match(panel.content, /شنبه/);
  update('amount', '30', 'input');
  assert.match(panel.content, /50 USD/);
  update('cheque-due', '2027-01-09');
  assert.doesNotMatch(panel.content, /شنبه/);
  update('cheque-status', '1');
  assert.doesNotMatch(panel.content, /USD/);
  allowed = false;
  update('cheque-status', '0');
  assert.match(panel.content, /دسترسی/);
  assert.doesNotMatch(panel.content, /\d|USD/);
  update('method', 'cash');
  assert.equal(panel.hidden, true);
  assert.equal(panel.content, '');
});

test('uses logical spacing and theme colors in the liquidity panel', () => {
  const rules = read('app.css').match(/^\.cheque-liquidity-[^{]+\{[^}]+\}/gm).join('\n');
  assert.match(rules, /padding-inline:/);
  assert.match(rules, /margin-inline:/);
  assert.doesNotMatch(rules, /\b(?:left|right)\b/);
  for (const color of ['bg2', 'bg3', 'border', 'green', 'amber', 'red']) {
    assert.ok(rules.includes(`var(--${color})`), color);
  }
});
