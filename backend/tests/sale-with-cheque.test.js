// فروش چکی: «+ چک» در نوار «فروش و دریافت» و «ثبت فروش + چک» در فرم فروش.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const fn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
};
const load = (ctx, source, names) => vm.runInContext(names.map(name => fn(source, name)).join('\n'), ctx);
const plain = value => JSON.parse(JSON.stringify(value));

const base = () => ({
  _mainCurrency: () => 'تومان', _moneyCurrency: c => c || 'تومان', _isTomanCurrency: c => !c || c === 'تومان',
  todayJalali: () => [1405, 10, 4],
  formatJalali: (y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`,
  _jalaliKey: date => Number(String(date).replace(/\D/g, '')),
  _entityWord: () => 'مشتری', escapeHtml: String, fmt: String, fa: String,
});

function saleForm({ services, cash = '', initial = '', date = '1405/10/03', student = '7', fail = null, page = 'payments', permitted = true } = {}) {
  const log = [];
  const fields = { 'np-student-id': student, 'np-current': cash, 'np-initial': initial, 'np-pay-currency': 'تومان' };
  let id = 40;
  const ctx = vm.createContext({
    ...base(), log, currentPage: page, _paymentsTab: 'purchases', _studentsTab: 'students', allStudents: [], _db: { students: [{ id: 7, name: 'سارا', lname: 'نمونه' }] },
    document: { getElementById: key => key in fields ? { value: fields[key], focus() {} } : null },
    window: { api: {
      packages: { add: async row => { if (fail) throw new Error(fail); log.push(['sale', row.total_amount, row.current_payment]); return { ok: true, id: ++id }; } },
      students: { getAll: async () => { log.push(['customers']); return [{ id: 7, packages: [{ id: 41 }] }]; } },
    } },
    resolveNewPurchaseExtraService: async () => null,
    collectNewPurchaseServices: () => services ?? [{ type_id: 1, label: 'سایت', quantity: 1, unit_price: 1000, total_amount: 1000, currency: 'تومان' }],
    readCalendarDateField: key => key === 'np-date' ? date : '', readPurchaseDeferUntilDue: () => false,
    _addCustomerSaleNote() {}, _packageQuantity: row => row.quantity || 1, _teamPerm: () => permitted,
    closeModal: () => log.push(['close']), showToast: (text, kind) => log.push(['toast', kind, text]),
    renderPayments: async () => log.push(['render', 'payments']), renderStudents: async () => log.push(['render', 'students']),
    renderPage: async () => log.push(['render', 'page']),
    openGeneralPaymentModal: async (...args) => log.push(['cheque', ...plain(args)]),
  });
  load(ctx, app, ['_splitPurchasePayments', '_saleChequePrefill', '_isWalkInStudent', '_isAnonymousStudent', 'saveNewPurchase']);
  const cheque = () => log.find(row => row[0] === 'cheque');
  return { ctx, log, cheque };
}

test('the recording bar stays focused on sale and receipt and needs the payments permission', () => {
  const bar = payments => {
    const ctx = vm.createContext({ _teamPerm: () => payments, _moduleEnabled: () => true, _invoiceText: value => value });
    load(ctx, finance, ['salesRecordButtonsHtml']);
    return ctx.salesRecordButtonsHtml();
  };
  assert.match(bar(true), /onclick="openGeneralPurchaseModal\(\)">\+ فروش<\/button>/);
  assert.match(bar(true), /onclick="openGeneralPaymentModal\(\)">\+ دریافت<\/button>/);
  assert.doesNotMatch(bar(true), /openGeneralPaymentModal\(true\)/);
  assert.equal(bar(false), '');
});

test('the sale form offers «ثبت فروش + چک» only with the payments permission', async () => {
  const open = async permitted => {
    let shown;
    const stub = () => '';
    const ctx = vm.createContext({
      ...base(), window: {}, allStudents: [{ id: 7, name: 'سارا', lname: 'نمونه' }], _db: { students: [{ id: 7 }] },
      _teamPerm: () => permitted, newPurchaseServicePickerHtml: stub, currencyOptions: stub, calendarDateFieldHtml: stub,
      purchaseStaffOptionsHtml: stub, _curLabel: stub, purchaseDeferUntilDueCheckboxHtml: stub, _purchaseSaleNoteFieldHtml: stub,
      openModal: (title, body, actions) => { shown = { body, actions: plain(actions) }; },
      initDatePickers() {}, updateNewPurchaseSummary() {}, _fillCustomerGlance() {}, setTimeout() {},
      document: { getElementById: () => null },
    });
    load(ctx, app, ['openNewPurchase']);
    await ctx.openNewPurchase(7);
    return shown;
  };
  const { body, actions } = await open(true);
  assert.deepEqual(actions.map(a => [a.label, a.action]).slice(0, 2), [
    ['ثبت فروش', 'saveNewPurchase(7, 0)'], ['🧾 ثبت فروش + چک', 'saveNewPurchase(7, 0, true)']]);
  // updateNewPurchaseSummary اولین btn-primary را عوض می‌کند؛ دکمه چک نباید آن کلاس را داشته باشد.
  assert.equal(actions.filter(a => a.cls.includes('btn-primary')).length, 1);
  assert.doesNotMatch(body, /برای فروش چکی/);
  const staff = await open(false);
  assert.equal(staff.actions.length, 2);
  assert.doesNotMatch(staff.body, /فروش چکی/);
});

test('sale + cheque saves the sale first, then opens the cheque with what is left after the cash part', async () => {
  const { ctx, log, cheque } = saleForm({ cash: '300' });
  await ctx.saveNewPurchase(null, 0, true);
  assert.deepEqual(log.map(row => row[0]), ['sale', 'close', 'toast', 'customers', 'cheque', 'render']);
  assert.deepEqual(log[0], ['sale', 1000, 300]);
  assert.deepEqual(cheque(), ['cheque', true, {
    from_sale: true, student_id: 7, package_id: 41, currency: 'تومان', amount: 700, sale_total: 1000, cash_paid: 300, date: '1405/10/03', note: 'بابت فروش سایت' }]);
  assert.equal(ctx.window._savingNewPurchase, false);
});

test('several lines and a previous debt add up, linked to the first sale; a future start uses today', async () => {
  const line = (label, total, currency = 'تومان') => ({ type_id: label, label, quantity: 1, total_amount: total, currency });
  const many = saleForm({ services: [line('الف', 100), line('ب', 200), line('پ', 300), line('ت', 400)], cash: '150', initial: '50', date: '1405/11/01' });
  await many.ctx.saveNewPurchase(7, 0, true);
  const prefill = many.cheque()[2];
  assert.deepEqual([prefill.amount, prefill.package_id, prefill.date], [900, 41, '1405/10/04']);
  assert.equal(prefill.note, 'بابت فروش الف، ب، پ و …');
  // قلم ارزی با ارز اصلی جمع نمی‌شود و چک به فروش هم‌ارز خودش وصل می‌شود.
  const mixed = saleForm({ services: [line('دلاری', 90, 'USD'), line('ریالی', 500)] });
  await mixed.ctx.saveNewPurchase(7, 0, true);
  assert.deepEqual([mixed.cheque()[2].amount, mixed.cheque()[2].currency, mixed.cheque()[2].package_id], [500, 'تومان', 42]);
  const foreign = saleForm({ services: [line('دلاری', 90, 'USD')] });
  await foreign.ctx.saveNewPurchase(7, 0, true);
  assert.deepEqual([foreign.cheque()[2].amount, foreign.cheque()[2].currency], [90, 'USD']);
  const paid = saleForm({ cash: '1000' });
  await paid.ctx.saveNewPurchase(7, 0, true);
  assert.equal(paid.cheque()[2].amount, 0);
});

test('an invalid or failed sale never opens the cheque form, and the plain button never does', async () => {
  for (const options of [{ student: '' }, { services: [] }]) {
    const { ctx, log, cheque } = saleForm(options);
    await ctx.saveNewPurchase(null, 0, true);
    assert.equal(cheque(), undefined);
    assert.deepEqual(log.map(row => row.slice(0, 2)), [['toast', 'error']]);
  }
  const broken = saleForm({ fail: 'ذخیره نشد' });
  await assert.rejects(broken.ctx.saveNewPurchase(null, 0, true), /ذخیره نشد/);
  assert.deepEqual(broken.log, []);
  const normal = saleForm();
  await normal.ctx.saveNewPurchase(null, 0);
  assert.equal(normal.cheque(), undefined);
});

test('if the cheque form cannot open, the user hears that the sale itself is saved', async () => {
  const { ctx, log } = saleForm();
  ctx.openGeneralPaymentModal = async () => { throw new Error('offline'); };
  await ctx.saveNewPurchase(null, 0, true);
  assert.match(log.find(row => row[1] === 'error')[2], /فروش ثبت شد ولی فرم چک باز نشد/);
  assert.deepEqual(log.at(-1), ['render', 'payments']);
});

test('a sale recorded from another page refreshes that page instead of showing the customer list', async () => {
  for (const [page, target] of [['dashboard', 'page'], ['home', 'page'], ['students', 'students'], ['payments', 'payments']]) {
    const { ctx, log } = saleForm({ page });
    await ctx.saveNewPurchase(null, 0);
    assert.deepEqual(log.at(-1), ['render', target]);
  }
});

function chequeForm(prefill, customers) {
  const els = {};
  const el = id => els[id] ||= { id, value: '', hidden: false, innerHTML: '', addEventListener() {}, focus() {} };
  let html = '';
  const stub = () => '';
  const ctx = vm.createContext({
    ...base(), window: {}, document: { getElementById: id => id === 'gp-allocation' ? null : el(id) },
    _ensureBusinessPartLoaded: async () => {}, _studentsForFinance: () => customers, balanceHtml: String,
    _resolveStudentFinanceSummary: id => customers.find(row => row.id === Number(id)) || null,
    _pickDefaultFinancialAccountId: (method, currency) => `${method}/${currency}`, financialAccountOptionsHtml: value => `[account ${value}]`,
    _teamCan: () => true, _receiptMethodChipsHtml: stub, newPurchaseHintHtml: () => '[new-sale-hint]', quickNewPackageFieldsHtml: stub,
    currencyOptions: (selected = 'تومان') => `[currency ${selected}]`, chequeFieldsHtml: stub, canWriteChequeSuppliers: () => false,
    _receiptChequeHintHtml: stub, _receiptSaleFillBtnHtml: stub, _receiptMessageToggleHtml: stub,
    _receiptSaleOptionsHtml: (packages, _customer, selectedId) => packages.map(p => `<option value="${p.id}" ${String(p.id) === selectedId ? 'selected' : ''}>${p.type_label || ''}</option>`).join(''),
    onReceiptSaleChange() {}, _refreshReceiptSales: async () => {},
    openModal: (title, body) => { html = body; }, updateGeneralPaymentHandoffFields() {}, toggleChequeFields() {},
    toggleQuickNewPackage() {}, _mountReceiptAllocation() {}, _updateReceiptAmountPreview() {}, initDatePickers() {}, setTimeout() {},
    showToast() {}, chequePrefillParty: (rows, name) => rows.find(row => row.name === name) || null,
  });
  load(ctx, app, ['uniquePaymentPackageOptions', 'paymentPackageOptionsHtml']);
  load(ctx, finance, ['openGeneralPaymentModal', '_gpSetStudent', 'updateGeneralPaymentPkgs']);
  return ctx.openGeneralPaymentModal(true, prefill).then(() => ({ html, els, ctx }));
}

const customers = [
  { id: 7, name: 'سارا', lname: 'نمونه', balance: 700, packages: [{ id: 30, type_id: 1, type_label: 'سایت' }, { id: 41, type_id: 1, type_label: 'سایت' }] },
  { id: 8, name: 'علی', lname: '', balance: 0, packages: [{ id: 50, type_id: 2, type_label: 'سئو' }] }];

test('the cheque form takes customer, sale, amount, currency, date and note from the sale', async () => {
  const { html, els, ctx } = await chequeForm({ from_sale: true, student_id: 7, package_id: 41, amount: 700, currency: 'USD', date: '1405/10/03', note: 'بابت فروش سایت' }, customers);
  assert.equal(els['gp-student'].value, '7');
  assert.equal(els['gp-student-search'].value, 'سارا نمونه');
  assert.match(els['gp-pkg'].innerHTML, /value="41" selected/);
  assert.match(html, /id="gp-amount"[^>]*value="700"/);
  assert.match(html, /id="gp-date"[^>]*value="1405\/10\/03"/);
  assert.match(html, /id="gp-note"[^>]*value="بابت فروش سایت"/);
  assert.match(html, /\[currency USD\]/);
  assert.match(html, /\[account چک\/USD\]/);
  assert.match(html, /این چک به همان فروش وصل می‌شود/);
  assert.doesNotMatch(html, /فرم از روی چک پر شد|new-sale-hint/);
  assert.equal(ctx.window._gpSaleFlow.package_id, 41);
});

test('earlier callers keep working, and a sale of another customer is not linked', async () => {
  const empty = await chequeForm(null, customers);
  assert.equal(empty.els['gp-student'].value, '');
  assert.match(empty.html, /id="gp-date"[^>]*value="1405\/10\/04"/);
  assert.match(empty.html, /id="gp-pkg"/);
  assert.doesNotMatch(empty.html, /new-sale-hint/);
  assert.doesNotMatch(empty.html, /cheque-prefill-note/);
  assert.equal(empty.ctx.window._gpSaleFlow, null);
  const photo = await chequeForm({ party_name: 'علی', amount: 90, cheque: {} }, customers);
  assert.equal(photo.els['gp-student'].value, '8');
  assert.match(photo.html, /فرم از روی چک پر شد/);
  assert.match(photo.els['gp-pkg'].innerHTML, /value="__general__" selected/);
  const wrong = await chequeForm({ student_id: 8, package_id: 41 }, customers);
  assert.match(wrong.els['gp-pkg'].innerHTML, /value="__general__" selected/);
});

function chequeSave({ amount = 300, flow = { from_sale: true, student_id: 7, package_id: 41, currency: 'تومان', amount: 700, note: 'n' }, page = 'payments' } = {}) {
  const log = [];
  const values = { 'gp-student': '7', 'gp-pkg': '41', 'gp-amount': String(amount), 'gp-date': '1405/10/04', 'gp-cheque-mode': 'cheque', 'gp-currency': 'تومان' };
  const ctx = vm.createContext({
    ...base(), document: { getElementById: id => id in values ? { value: values[id] } : null }, _db: { payments: [] },
    window: { _gpSaleFlow: flow, api: { payments: { add: async row => { log.push(['receipt', row.package_id, row.amount, row.cheque.amount]); return { id: 1 }; } } } },
    _receiptAmountNumber: Number, _readReceiptAllocations: () => null, readChequeFields: (_, value) => ({ amount: value, status: 0, cleared: '' }),
    _receiptTracking: () => '', _noteWithTracking: note => String(note || '').trim(), _openReceiptMessage() {},
    _syncToServer: async () => {}, closeModal: () => log.push(['close']), showToast() {}, _moneyLabel: (value, currency) => `${value} ${currency}`,
    openModal: (title, body, actions) => log.push(['ask', body, actions.map(a => a.action)]), currentPage: page, _studentsTab: 'students',
    renderPayments: async () => log.push(['render', 'payments']), renderPage: async () => log.push(['render', 'page']),
    openGeneralPaymentModal: (...args) => log.push(['cheque', ...plain(args)]),
  });
  load(ctx, finance, ['saveGeneralPayment', '_nextSaleCheque', '_offerNextSaleCheque', 'openNextSaleCheque']);
  return { ctx, log };
}

test('a sale paid by several cheques offers the next one with what is left, until nothing is', async () => {
  const { ctx, log } = chequeSave();
  await ctx.saveGeneralPayment();
  assert.deepEqual(log[0], ['receipt', 41, 0, 300]);
  const ask = log.find(row => row[0] === 'ask');
  assert.match(ask[1], /400 تومان/);
  assert.deepEqual(plain(ask[2]), ['openNextSaleCheque()', 'closeModal()']);
  ctx.openNextSaleCheque();
  assert.deepEqual([log.at(-1)[2].amount, log.at(-1)[2].package_id], [400, 41]);
  for (const options of [{ amount: 700 }, { amount: 900 }, { flow: null }]) {
    const done = chequeSave(options);
    await done.ctx.saveGeneralPayment();
    assert.equal(done.log.some(row => row[0] === 'ask'), false);
  }
});

test('a cheque that came from a sale leaves the user on the page they started from', async () => {
  const { ctx, log } = chequeSave({ page: 'students' });
  await ctx.saveGeneralPayment();
  assert.deepEqual(log.at(-1), ['render', 'page']);
});

test('the guide names both ways to record a cheque sale', () => {
  const guide = read('app-guide.js');
  const topic = id => guide.slice(guide.indexOf(`{ id: '${id}'`), guide.indexOf('go: {', guide.indexOf(`{ id: '${id}'`)));
  assert.match(topic('sale'), /«ثبت فروش \+ چک»/);
  assert.match(topic('cheques'), /«ثبت فروش \+ چک»[\s\S]*«🧾 چک‌ها»/);
});
