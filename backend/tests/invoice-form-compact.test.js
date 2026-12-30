// فرم خلوت فاکتور فروش و انتقال فرم «+ فروش» به فاکتور، بدون ثبت دوتایی.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const { shouldShowCreditCalc } = require('../../app-allocations.js');
const fn = name => {
  const start = app.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  return app.slice(start, app.indexOf('\n}', start) + 2);
};
const load = (ctx, names) => vm.runInContext(names.map(fn).join('\n'), ctx);
const plain = value => JSON.parse(JSON.stringify(value));

test('«فروش مدت‌دار به‌صرفه است؟» is hidden without a due date and shown with a later one', () => {
  const box = { hidden: false, isConnected: true, innerHTML: '' };
  let days = null;
  const ctx = vm.createContext({
    shouldShowCreditCalc, document: { getElementById: id => id === 'invoice-credit-calc' ? box : null, activeElement: null },
    _invoiceCreditState: { mode: 'installment', count: 3, intervalDays: 30 }, _invoiceText: v => v, _financePolicy: () => null,
    _invoiceCustomerHistory: () => null, _isTeamGuest: () => false,
    _invoiceCreditSnapshot: () => ({ draft: { payment_method: 'چک', student_id: '' }, currency: 'تومان', mainCurrency: 'تومان', days, principal: 1000 }),
  });
  load(ctx, ['_renderInvoiceCreditCalc']);
  for (const [value, hidden] of [[null, true], [30, false], [0, true], [-3, true], [1, false]]) {
    days = value;
    ctx._renderInvoiceCreditCalc();
    assert.equal(box.hidden, hidden, String(value));
  }
  assert.match(box.innerHTML, /فروش مدت‌دار به‌صرفه است/);
});

function receiptForm(values = {}) {
  const els = {};
  for (const id of ['account', 'method', 'currency', 'initial', 'account-warn', 'initial-words', 'method-group', 'account-group',
    'customer', 'cheque-fields', 'cheque-status', 'cheque-sayad_id', 'cheque-due', 'due']) {
    const on = {};
    els['invoice-' + id] = { value: values[id] || '', hidden: false, dataset: {}, classList: { toggle() {}, remove() {} },
      addEventListener: (type, handler) => (on[type] ||= []).push(handler),
      dispatchEvent: event => (on[event.type] || []).forEach(handler => handler(event)) };
  }
  let total = 0;
  const ctx = vm.createContext({
    Event: class { constructor(type) { this.type = type; } }, _db: { financial_accounts: [] },
    document: { getElementById: id => els[id] || null }, _invoiceInteger: v => Number(v), _mainCurrency: () => 'تومان', fmt: String,
    _syncAccountUnlinkedWarn() {}, _formatMoneyWordsText: () => '', _pickDefaultFinancialAccountId: () => '',
    readCalendarDateField: id => els[id].value, writeCalendarDateField: (id, v) => { els[id].value = v; },
    refreshInvoiceTotals: () => ({ total_amount: total }), _renderInvoiceCustomerMeta() {},
  });
  load(ctx, ['_bindInvoiceAccountDefaults', 'setInvoiceInitialShare']);
  ctx._bindInvoiceAccountDefaults(false);
  return {
    ctx, total: value => { total = value; },
    set: (id, value) => { els['invoice-' + id].value = value; els['invoice-' + id].dispatchEvent({ type: id === 'method' ? 'change' : 'input' }); },
    open: () => ['method-group', 'account-group', 'cheque-fields'].map(id => !els['invoice-' + id].hidden),
  };
}

test('receipt method, account and cheque appear only once there is an initial receipt', () => {
  const form = receiptForm({ method: 'نقدی', initial: '0' });
  assert.deepEqual(form.open(), [false, false, false]);
  form.set('initial', '5000');
  assert.deepEqual(form.open(), [true, true, false]);
  form.set('method', 'چک');
  assert.deepEqual(form.open(), [true, true, true]);
  form.set('initial', '');
  assert.deepEqual(form.open(), [false, false, false]);
  form.total(8000);
  form.ctx.setInvoiceInitialShare(0.5);
  assert.deepEqual(form.open(), [true, true, true]);
  form.ctx.setInvoiceInitialShare(0);
  assert.deepEqual(form.open(), [false, false, false]);
  form.total(0);
  form.ctx.setInvoiceInitialShare(1);
  assert.deepEqual(form.open(), [true, true, true], '«تسویه کامل» پیش از قیمت');
  form.ctx.setInvoiceInitialShare(0);
  assert.deepEqual(form.open(), [false, false, false]);
});

test('a draft that already has a receipt or a cheque opens with its details visible', () => {
  assert.deepEqual(receiptForm({ method: 'نقدی', initial: '1000' }).open(), [true, true, false]);
  assert.deepEqual(receiptForm({ method: 'چک', initial: '0', 'cheque-sayad_id': '1234' }).open(), [true, true, true]);
});

function saleForm({ lines, values = {}, confirm = true, extra = null } = {}) {
  const services = lines ?? [
    { type_id: 11, label: 'چیزکیک', quantity: 3, unit_price: 320, currency: 'تومان', total_amount: 960 },
    { type_id: 12, label: 'تیرامیسو', quantity: 1, unit_price: 350, currency: 'تومان', total_amount: 350 }];
  const fields = { 'np-student-id': '7', 'np-current': '100', 'np-note': 'داخلی', 'np-public-note': 'عمومی', 'np-date': '1405/10/04', 'np-payment-due': '1405/11/04', ...values };
  const opened = [], toasts = [], asked = [], saved = [];
  const ctx = vm.createContext({
    window: { api: { packages: { add: row => saved.push(row) } } }, document: { getElementById: id => id in fields ? { value: fields[id] } : null },
    _moduleEnabled: () => true, _teamPerm: () => true, _invoiceText: v => v, _moneyCurrency: v => v || 'تومان', _mainCurrency: () => 'تومان', enDigits: String,
    readCalendarDateField: id => fields[id], readPurchaseDeferUntilDue: () => false, collectNewPurchaseServices: () => services.slice(),
    newPurchaseCartState: () => ({ lines: services, payCurrency: fields.pay || 'تومان', paid: Number(fields['np-current']), initial: Number(fields['np-initial'] || 0) }),
    resolveNewPurchaseExtraService: async () => extra, showToast: (text, kind) => toasts.push(kind),
    tpConfirm: async text => { asked.push(text); return confirm; }, openInvoiceForm: async (...args) => { opened.push(plain(args)); },
  });
  load(ctx, ['_saleInvoicePrefill', '_captureNewPurchaseSnapshot', 'openInvoiceFromSale']);
  return { ctx, opened, toasts, asked, saved };
}

test('the sale form hands its customer, items, payment and dates to the invoice form and records no sale', async () => {
  const { ctx, opened, asked, saved } = saleForm();
  await Promise.all([ctx.openInvoiceFromSale(), ctx.openInvoiceFromSale()]);
  assert.equal(opened.length, 1, 'دوبار زدن، یک فرم باز می‌کند');
  assert.deepEqual(opened[0], ['', false, false, 7, {
    student_id: 7, date_jalali: '1405/10/04', due_date_jalali: '1405/11/04', currency: 'تومان', initial_payment: 100,
    internal_note: 'داخلی', description: 'عمومی',
    lines: [{ type_id: 11, name: 'چیزکیک', quantity: 3, unit_price: 320 }, { type_id: 12, name: 'تیرامیسو', quantity: 1, unit_price: 350 }] }]);
  assert.deepEqual([asked, saved], [[], []]);
  assert.equal(ctx.window._savingNewPurchase, false);
  assert.doesNotMatch(fn('openInvoiceFromSale') + fn('_saleInvoicePrefill'), /packages\.add|saveNewPurchase|_save\(/);
});

test('without items only the customer is carried; with neither, a hint is shown', async () => {
  const customer = saleForm({ lines: [] });
  await customer.ctx.openInvoiceFromSale();
  assert.deepEqual(customer.opened, [['', false, false, 7]]);
  const none = saleForm({ lines: [], values: { 'np-student-id': '' } });
  await none.ctx.openInvoiceFromSale();
  assert.deepEqual([none.opened, none.toasts], [[], ['info']]);
});

test('mixed currencies stop the hand-over, and details an invoice cannot hold are confirmed first', async () => {
  const mixed = saleForm({ values: { pay: 'USD' } });
  await mixed.ctx.openInvoiceFromSale();
  assert.deepEqual([mixed.opened, mixed.toasts], [[], ['error']]);
  const back = saleForm({ values: { 'np-initial': '500', 'np-repeat': '1' }, confirm: false });
  await back.ctx.openInvoiceFromSale();
  assert.equal(back.opened.length, 0);
  assert.match(back.asked[0], /بدهی قبلی، تکرار/);
});

test('the invoice button is optional: module, permission, and not for a reminder sale', () => {
  const source = fn('openNewPurchase');
  assert.match(source, /!reminderId && _teamPerm\('payments'\) &&[^\n]*_moduleEnabled\('invoices'\)[\s\S]{0,200}openInvoiceFromSale\(\)/);
  const form = fn('openInvoiceForm');
  assert.match(form, /if \(prefill\) savedDraft = null;/);
  assert.match(form, /\(fill\?\.lines\?\.length \? fill\.lines : \[\{\}\]\)\.forEach\(line =>/);
  assert.match(form, /addInvoiceLine\(row\?\.tax_rate && line\.tax_exempt == null/);
});

test('each invoice row has one small labelled remove button beside its total, and hidden parts stay hidden', () => {
  assert.match(fn('addInvoiceLine'), /<output><\/output>\s*<button type="button"[^>]*invoice-line-remove[^>]*aria-label="\$\{t\('برداشتن قلم', 'Remove item'\)\}"[^>]*>×<\/button>/);
  assert.match(read('app.css'), /\.invoice-form-modal \[hidden\] \{ display: none !important; \}/);
});
