const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const finance = read('app-finance.js');
const suppliers = read('app-suppliers.js');

function loadFunctions(context, source, names) {
  const declarations = names.map(name => {
    const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
    assert.ok(start >= 0, name);
    return source.slice(start, source.indexOf('\n}', start) + 2);
  });
  vm.runInContext(declarations.join('\n'), context);
  return context;
}

const payment = (id, amount = 100, due = '3', extra = {}) => ({
  id, student_id: id, currency: 'تومان', cheque: { amount, status: 0, due, sayad: 1, ...extra },
});
const ids = records => Array.from(records, record => record.id);

test('ranks eligible incoming cheques by amount distance then due date without changing the source', () => {
  const ctx = loadFunctions(vm.createContext({}), finance, ['eligibleChequeHandoffs']);
  const payments = [
    payment(1, 150, '1'), payment(2, 101, '5'), payment(3, 99, '2'),
    payment(4, 100, '2', { handed_off: true }),
    payment(5, 100, '2', { handoff_status: 'pending' }),
    payment(6, 100, '2', { handoff_status: 'confirmed' }),
    payment(7, 100, '2', { status: 1 }),
    payment(8, 100, '2', { status: 2 }),
    payment(9, 100, '2', { status: '0', handoff_status: 'cancelled' }),
    payment(10, 100, '1'),
  ];
  const expenses = [{ cheque_handoff: { payment_id: '10', status: 'confirmed' } },
    { cheque_handoff: { payment_id: 9, status: 'cancelled' } }];
  assert.deepEqual(ids(ctx.eligibleChequeHandoffs(payments, expenses, 100, Number)), [9, 3, 2, 1]);
  assert.deepEqual(ids(ctx.eligibleChequeHandoffs(payments, expenses, '', Number)), [1, 3, 9, 2]);
  assert.deepEqual(ids(payments), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('defaults to pending and filters settlement statuses and urgent Sayad cheques', () => {
  const ctx = loadFunctions(vm.createContext({ _daysUntil: Number }), finance,
    ['chequeQueueRows', 'chequeQueueMatches', 'chequeQueueUrgentSayad']);
  vm.runInContext(finance.match(/^const CHEQUE_QUEUE_FILTERS = \{[\s\S]*?^\};\r?\nlet chequeQueueFilter = '[^']+';/m)[0], ctx);
  assert.equal(vm.runInContext('chequeQueueFilter', ctx), 'pending');
  const rows = ctx.chequeQueueRows([
    payment(1, 100, '-2'), payment(2, 100, '3'), payment(3, 100, '4'),
    payment(4, 100, '2', { sayad: 3 }), payment(5, 100, '2', { status: '1' }),
    payment(6, 100, '2', { status: 2 }), payment(7, 100, '2', { handoff_status: 'pending', sayad: 3 }),
  ], [], []);
  const selected = predicate => ids(rows.filter(predicate).map(row => row.record));
  assert.deepEqual(selected(row => ctx.chequeQueueMatches(row, 'pending')), [1, 4, 7, 2, 3]);
  assert.deepEqual(selected(row => ctx.chequeQueueMatches(row, 'cleared')), [5]);
  assert.deepEqual(selected(row => ctx.chequeQueueMatches(row, 'bounced')), [6]);
  assert.deepEqual(selected(row => ctx.chequeQueueMatches(row, 'sayad')), [1, 7, 2, 3]);
  assert.deepEqual(selected(ctx.chequeQueueUrgentSayad), [1, 7, 2]);
});

test('sorts by due date or descending amount and uses due date to break amount ties', () => {
  const ctx = loadFunctions(vm.createContext({}), finance, ['sortChequeQueueRows']);
  const rows = [payment(1, 100, '3'), payment(2, '500', '9'), payment(3, 500, '1'), payment(4, 200, '')]
    .map(record => ({ record, due: record.cheque.due, days: Number(record.cheque.due) }));
  assert.deepEqual(ids(ctx.sortChequeQueueRows(rows).map(row => row.record)), [3, 1, 2, 4]);
  assert.deepEqual(ids(ctx.sortChequeQueueRows(rows, 'amount').map(row => row.record)), [3, 2, 4, 1]);
  assert.deepEqual(ids(rows.map(row => row.record)), [1, 2, 3, 4]);
});

test('opens the existing handoff modal with the requested supplier without overriding locked handoffs', async () => {
  let html;
  const ctx = loadFunctions(vm.createContext({
    _db: { payments: [payment(6, 650)], students: [] },
    canSeeChequeSuppliers: () => true, _teamCanSeeFinanceAmounts: () => false,
    _ensureBusinessPartLoaded: async () => {}, chequeHandoffExpense: () => null,
    _suppliersForFinance: () => [{ id: 2, name: 'first' }, { id: 3, name: 'other' }],
    openModal: (_, body, actions) => {
      html = body;
      assert.equal(actions[0].action, 'saveChequeHandoff(6)');
    },
    _moneyLabel: String, escapeHtml: String, DateService: { disp: String },
    CHEQUE_HANDOFF_STATUS: {}, chequeReminderOptionsHtml: () => '',
    chequeHandoffHistoryHtml: () => '', calendarDateFieldHtml: () => '', initDatePickers() {},
  }), finance, ['openChequeHandoff']);
  await ctx.openChequeHandoff(6, '3');
  assert.match(html, /value="3" selected>other/);
  assert.doesNotMatch(html, /650/);
  await ctx.openChequeHandoff(6);
  assert.doesNotMatch(html, /value="3" selected/);
  ctx.chequeHandoffExpense = () => ({ supplier_id: 2, cheque_handoff: { status: 'confirmed' } });
  await ctx.openChequeHandoff(6, 3);
  assert.match(html, /id="ch-supplier" disabled/);
  assert.match(html, /value="2" selected>first/);
});

test('offers at most five choices in a new draft and passes the current supplier without saving', async () => {
  const element = () => ({
    children: [], append(...children) { this.children.push(...children); },
    set textContent(value) { this.text = value; this.children = []; },
  });
  const panel = {
    ...element(), isConnected: true,
    set textContent(value) { this.text = value; this.children = []; },
    querySelector: () => null,
  };
  const fields = Object.fromEntries(Object.entries({
    method: 'cheque', amount: '91', 'cheque-status': '0', 'cheque-due': '', supplier: '7', purchase: '',
  }).map(([name, value]) => ['spay-' + name, { value, addEventListener() {} }]));
  fields['spay-cheque-liquidity'] = panel;
  const calls = [];
  const ctx = loadFunctions(vm.createContext({
    document: { getElementById: id => fields[id], createElement: element },
    window: { _activeDBKey: 'fixture' }, _sbUser: null, _teamCan: () => true, _moduleEnabled: () => true,
    _db: { payments: Array.from({ length: 7 }, (_, index) => payment(index + 1, 90 + index)) },
    _tpEnsureChunk: async () => {}, _teamCanSeeFinanceAmounts: () => false,
    chequeQueueDueDate: String, _daysUntil: Number, DateService: { disp: String },
    openChequeHandoff: (...args) => calls.push(args),
  }), finance, ['eligibleChequeHandoffs']);
  loadFunctions(ctx, suppliers, ['_bindOutgoingChequeLiquidity']);
  ctx._bindOutgoingChequeLiquidity(null);
  await new Promise(resolve => setImmediate(resolve));
  const [details] = panel.children;
  assert.equal(details.open, false);
  assert.match(details.children[0].text, /واگذاری چک مشتری/);
  const options = details.children[1].children;
  assert.equal(options.length, 5);
  assert.doesNotMatch(options[0].text, /90|تومان/);
  fields['spay-supplier'].value = '8';
  options[0].onclick();
  assert.deepEqual(calls, [[1, '8']]);
  ctx._bindOutgoingChequeLiquidity(20);
  assert.equal(panel.children.length, 0);
});

test('uses logical spacing for the handoff choices, urgent badge and empty guidance', () => {
  const css = read('app.css').match(/^\.cheque-(?:handoff-suggestions|handoff-options|sayad-urgent|queue-empty|queue-sort)[^{]+\{[^}]+\}/gm).join('\n');
  assert.match(css, /padding-inline:/);
  assert.match(css, /margin-inline:/);
  assert.match(css, /var\(--amber\)/);
  assert.doesNotMatch(css, /\b(?:left|right)\b/);
});
