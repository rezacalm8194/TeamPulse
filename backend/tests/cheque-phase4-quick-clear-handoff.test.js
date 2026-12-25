const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const finance = read('app-finance.js');
const app = read('app.js');
const today = '1405/09/30';
const supplier = { id: 8, name: 'تأمین نمونه' };
const customer = { id: 7, name: 'مشتری نمونه' };
const asPlain = value => JSON.parse(JSON.stringify(value));

function extract(source, names) {
  return names.map(name => {
    const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
    assert.ok(start >= 0, name);
    return source.slice(start, source.indexOf('\n}', start) + 2);
  }).join('\n');
}

function fixture({ route = 'direct', supplierId = '8', sayad = 0, checked = true, guest = false } = {}) {
  const events = [];
  const db = { payments: [], expenses: [], students: [customer, supplier] };
  const values = {
    'gp-student': '7', 'gp-pkg': '__general__', 'gp-amount': '800', 'gp-date': today,
    'gp-cheque-mode': 'cheque', 'gp-cheque-status': '0', 'gp-handoff-supplier': supplierId,
    'gp-handoff-route': route, 'gp-account': '25', 'gp-note': 'یادداشت آزمایشی',
  };
  const fields = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }]));
  fields['gp-handoff-enabled'] = { checked, disabled: false };
  fields['gp-handoff'] = {};
  fields['gp-handoff-fields'] = {};
  let next = 30;
  const context = vm.createContext({
    _db: db, _sbUser: null, document: { getElementById: id => fields[id] },
    _receiptAmountNumber: Number, _readReceiptAllocations: () => null,
    readChequeFields: (_, amount, recorded) => ({ amount, recorded, status: 0, sayad,
      remind_days: 3, sayad_id: '1234567890123456', due: '1405/10/02', cleared: '' }),
    _mainCurrency: () => 'تومان', _suppliersForFinance: () => [supplier],
    _teamCan: () => true, _moduleEnabled: () => true, _teamPerm: () => true, _isTeamGuest: () => guest,
    _nextId: () => ++next, _P: value => Promise.resolve(value),
    _enqueueDurableBusinessDelta: (part, row) => events.push(['delta', part, row.id]),
    syncChequeReminder: (row, part) => events.push(['reminder', part, row.id, row.cheque.status]),
    _reconcileStudentPaymentReminders: () => events.push(['reconcile']),
    _save: () => events.push(['save']),
    _syncToServer: async () => events.push(['sync']),
    _daysUntil: () => 2, _teamCanSeeFinanceAmounts: () => true, _moneyLabel: String,
    parseJalali: date => date.split('/').map(Number), jalaliStrToISO: String, isoToJalaliStr: String,
    formatJalali: (year, month, day) => `${year}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`,
    todayJalali: () => [1405, 9, 30], DateService: { disp: String },
    CHEQUE_HANDOFF_STATUS: { pending: '', confirmed: '', cleared: '', bounced: '', cancelled: '' },
    window: { _activeDBKey: 'fixture', api: { packages: { add: async () => { events.push(['package']); return { id: 3 }; } } } },
    tpConfirm: async message => { events.push(['confirm', message]); return true; },
    currentPage: 'payments', _paymentsTab: 'cheques', fa: String, closeModal() {},
    renderPayments: async () => events.push(['render']),
    renderChequeQueueResults: () => events.push(['queue']),
    showToast: (message, kind) => events.push(['toast', message, kind]),
  });
  const paymentApi = app.split('  payments: {')[1];
  const add = paymentApi.match(/^    add: .*$/m)[0];
  const update = paymentApi.match(/^    update: .*$/m)[0];
  vm.runInContext([
    extract(app, ['chequeHandoffExpense', '_validateChequeHandoff', 'saveChequeHandoffRecord', '_syncSupplierPaymentExpense',
      '_receiptTracking', '_noteWithTracking']),
    extract(finance, ['chequeQueueRows', 'canSeeChequeSuppliers', 'canWriteChequeSuppliers', 'canQuickClearCheque',
      'chequeQueueActionHtml', 'quickClearCheque', 'updateGeneralPaymentHandoffFields', 'saveGeneralPayment']),
    `window.api.payments = { ${add}\n${update} };`,
  ].join('\n'), context);
  const saveHandoff = context.saveChequeHandoffRecord;
  context.saveChequeHandoffRecord = (...args) => {
    events.push(['handoff', ...args]);
    return saveHandoff(...args);
  };
  return { context, db, events, fields };
}

for (const [route, sayad] of [['direct', 0], ['transfer', 3]]) {
  test(`creates the receipt first, then uses the existing ${route} handoff and reminder path`, async () => {
    const { context, db, events } = fixture({ route, sayad });
    await context.saveGeneralPayment();
    assert.equal(db.payments.length, 1);
    assert.equal(db.expenses.length, 1);
    const [receipt] = db.payments;
    assert.equal(receipt.cheque.handed_off, true);
    assert.equal(receipt.amount, 0);
    assert.equal(db.expenses[0].cheque_handoff.payment_id, receipt.id);
    assert.equal(db.expenses[0].supplier_id, '8');
    assert.deepEqual(events.find(event => event[0] === 'handoff'),
      ['handoff', receipt.id, '8', route, 'pending', '', 'یادداشت آزمایشی', 3]);
    assert.ok(events.findIndex(event => event[0] === 'handoff') > events.findIndex(event => event[0] === 'save'));
    assert.ok(events.some(event => event[0] === 'reminder' && event[1] === 'expenses'));
    assert.equal(events.filter(event => event[0] === 'sync').length, 1);
  });
}

test('validates missing supplier, route, duplicate and write access before creating even a new package', async () => {
  for (const options of [{ supplierId: '' }, { route: 'transfer', sayad: 0 }, { guest: true }, {}]) {
    const { context, db, events, fields } = fixture(options);
    fields['gp-pkg'].value = '__new__';
    const duplicate = !Object.keys(options).length;
    if (duplicate) db.expenses.push({ id: 99, cheque: { sayad_id: '1234567890123456' } });
    await context.saveGeneralPayment();
    assert.equal(db.payments.length, 0);
    assert.equal(db.expenses.length, duplicate ? 1 : 0);
    assert.equal(events.some(event => ['package', 'save', 'sync'].includes(event[0])), false);
    assert.equal(events[0][2], 'error');
    assert.equal(fields['gp-handoff-enabled'].disabled, false);
  }
});

test('hides the handoff controls and uses the ordinary receipt path when mode or checkbox is off', async () => {
  const { context, db, events, fields } = fixture();
  context.updateGeneralPaymentHandoffFields();
  assert.equal(fields['gp-handoff-fields'].hidden, false);
  assert.equal(fields['gp-handoff-supplier'].required, true);
  fields['gp-handoff-enabled'].checked = false;
  context.updateGeneralPaymentHandoffFields();
  assert.equal(fields['gp-handoff-fields'].hidden, true);
  await context.saveGeneralPayment();
  fields['gp-handoff-enabled'].checked = true;
  fields['gp-cheque-mode'].value = 'other';
  context.updateGeneralPaymentHandoffFields();
  assert.equal(fields['gp-handoff'].hidden, true);
  await context.saveGeneralPayment();
  assert.equal(db.payments[0].amount, 0);
  assert.equal(db.payments[1].amount, 800);
  assert.equal(db.expenses.length, 0);
  assert.equal(events.some(event => event[0] === 'handoff'), false);
});

test('quick clears an incoming cheque with the existing payment update, preserving allocation and account', async () => {
  const { context, db, events } = fixture({ checked: false });
  await context.saveGeneralPayment();
  const [receipt] = db.payments;
  receipt.allocations = [{ invoice_id: 9, amount: 800 }];
  const allocation = receipt.allocations;
  events.length = 0;
  await context.quickClearCheque('in', receipt.id);
  assert.equal(receipt.amount, 800);
  assert.equal(receipt.cheque.status, 1);
  assert.equal(receipt.cheque.cleared, today);
  assert.equal(receipt.date_jalali, today);
  assert.equal(receipt.account_id, '25');
  assert.equal(receipt.allocations, allocation);
  assert.match(events[0][1], /مشتری نمونه.*800.*1405\/09\/30/);
  assert.ok(events.some(event => event[0] === 'reminder' && event[3] === 1));
  assert.ok(events.findIndex(event => event[0] === 'queue') < events.findIndex(event => event[0] === 'sync'));
});

test('quick clears an ordinary supplier cheque without dropping its purchase or ledger link', async () => {
  const { context, db, events } = fixture();
  const expense = { id: 5, supplier_payment_id: 21, supplier_id: 8, purchase_id: 13,
    account_id: 6, currency: 'تومان', source: 'supplier_payment', amount: 0,
    description: 'یادداشت', cheque: { status: 0, amount: 777, due: '1405/10/02' } };
  db.expenses.push(expense);
  context._teamCanSeeFinanceAmounts = () => false;
  await context.quickClearCheque('out', expense.id);
  assert.equal(db.expenses.length, 1);
  assert.equal(expense.amount, 777);
  assert.equal(expense.cheque.status, 1);
  assert.equal(expense.cheque.cleared, today);
  assert.equal(expense.purchase_id, 13);
  assert.equal(expense.supplier_payment_id, 21);
  assert.equal(expense.account_id, 6);
  assert.doesNotMatch(events[0][1], /777/);
  assert.ok(events.some(event => event[0] === 'reminder' && event[1] === 'expenses' && event[3] === 1));
});

test('quick clear respects handoff confirmation and clears both sides via the same ledger operation', async () => {
  const { context, db, events } = fixture();
  await context.saveGeneralPayment();
  const [receipt] = db.payments;
  const [expense] = db.expenses;
  await context.quickClearCheque('in', receipt.id);
  assert.equal(receipt.cheque.status, 0);
  assert.equal(expense.cheque_handoff.status, 'pending');
  assert.match(events.at(-1)[1], /ابتدا تأیید تأمین‌کننده/);
  context.saveChequeHandoffRecord(receipt.id, '8', 'direct', 'confirmed', '', 'یادداشت آزمایشی', 3);
  events.length = 0;
  await context.quickClearCheque('in', receipt.id);
  for (const row of [receipt, expense]) {
    assert.equal(row.amount, 800);
    assert.equal(row.cheque.status, 1);
    assert.equal(row.cheque.cleared, today);
    assert.equal(row.account_id, null);
  }
  assert.equal(expense.cheque_handoff.status, 'cleared');
  assert.equal(receipt.cheque.handoff_status, 'cleared');
  assert.deepEqual(asPlain(events.find(event => event[0] === 'handoff')).slice(1, 6),
    [receipt.id, '8', 'direct', 'cleared', today]);
  assert.deepEqual(events.filter(event => event[0] === 'reminder').map(event => event[1]), ['expenses', 'payments']);
});

test('cancellation, stale confirmation and read-only supplier access prevent writes', async () => {
  const { context, db, events } = fixture({ checked: false });
  await context.saveGeneralPayment();
  const [receipt] = db.payments;
  events.length = 0;
  context.tpConfirm = async () => false;
  await context.quickClearCheque('in', receipt.id);
  assert.deepEqual(events, []);
  context.tpConfirm = async () => { receipt.cheque.amount = 900; return true; };
  await context.quickClearCheque('in', receipt.id);
  assert.equal(receipt.cheque.status, 0);
  assert.equal(events.some(event => event[0] === 'delta'), false);
  context._isTeamGuest = () => true;
  const outgoing = { id: 3, source: 'supplier_payment', supplier_id: 8, cheque: { status: 0, amount: 5 } };
  db.expenses.push(outgoing);
  const row = context.chequeQueueRows([], [outgoing], db.students)[0];
  assert.doesNotMatch(context.chequeQueueActionHtml(row, true), /پاس شد/);
  await context.quickClearCheque('out', outgoing.id);
  assert.equal(outgoing.cheque.status, 0);
});

test('quick clear asks for a financial account when an unlinked cheque is cleared and accounts exist', async () => {
  const { context, db } = fixture();
  db.financial_accounts = [{ id: 10, name: 'بانک ملت', archived: false }];
  const receipt = { id: 11, student_id: 7, amount: 0, account_id: null, currency: 'تومان',
    cheque: { status: 0, amount: 500, due: '1405/10/01' } };
  const expense = { id: 12, supplier_payment_id: 31, supplier_id: 8, account_id: null, currency: 'تومان',
    source: 'supplier_payment', amount: 0, description: 'چک خرید', cheque: { status: 0, amount: 400, due: '1405/10/02' } };
  db.payments.push(receipt);
  db.expenses.push(expense);
  let prompted = [];
  context.openModal = () => {};
  context.financialAccountOptionsHtml = () => '<option value="10">بانک ملت</option>';
  context._promptQuickClearChequeAccount = async opts => { prompted.push(opts.direction); return { ok: true, accountId: '10' }; };
  // update payments.update mock to also write account_id when passed
  const origUpdate = context.window.api.payments.update;
  context.window.api.payments.update = async patch => {
    await origUpdate(patch);
    if (patch.account_id) receipt.account_id = patch.account_id;
  };
  await context.quickClearCheque('in', receipt.id);
  await context.quickClearCheque('out', expense.id);
  assert.deepEqual(prompted, ['in', 'out']);
  assert.equal(receipt.account_id, '10');
  assert.equal(receipt.cheque.status, 1);
  assert.equal(expense.account_id, '10');
  assert.equal(expense.cheque.status, 1);
});

test('uses logical spacing in the direct handoff controls', () => {
  const rules = read('app.css').match(/^\.cheque-(?:direct-handoff|quick-clear)[^{]*\{[^}]*\}/gm).join('\n');
  assert.match(rules, /padding-inline:/);
  assert.match(rules, /\[hidden\]/);
  assert.doesNotMatch(rules, /\b(?:left|right)\b/);
});
