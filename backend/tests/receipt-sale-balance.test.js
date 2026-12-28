// فرم دریافت: مانده هر فروش، پرکردن مبلغ همان فروش، شماره پیگیری و متن رسید مشتری
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const fn = name => app.match(new RegExp(`\\n(?:async )?function ${name}\\([\\s\\S]*?\\n}(?=\\n)`))[0];
const line = name => app.match(new RegExp(`\\nconst ${name} = .*`))[0];

function load(db = {}, els = {}) {
  const context = vm.createContext({
    _db: { students: [], packages: [], payments: [], ...db }, META: {}, allStudents: [], opened: [], currencies: [],
    document: { getElementById: id => els[id] || null }, Event: class { constructor(type) { this.type = type; } },
    escapeHtml: s => String(s).replace(/</g, '&lt;'), fa: String, fmt: n => Number(n).toLocaleString('en'),
    _mainCurrency: () => 'تومان', _curShort: () => 'ت', _moneyCurrency: currency => currency || 'تومان',
    _moneyLabel: (n, currency) => `${Number(n).toLocaleString('en')} ${currency}`,
    _rowsForStudent: (part, id) => context._db[part].filter(row => String(row.student_id) === String(id)),
    _jalaliKey: date => Number(String(date || '').replace(/\D/g, '')) || 0, _formatJalali: () => '1405/10/10', _todayJalali: () => [],
    _invoiceText: fa => fa, _invoiceNumber: n => 'ف-' + n, DateService: { disp: d => d },
    toggleQuickNewPackage() {}, openCustomerMessageModal: (...args) => context.opened.push(args),
  });
  vm.runInContext(read('app-allocations.js') + ['_packagePaymentDueDate', '_packageDefersUntilDue', '_packageChargeDate', '_isPackageChargeable', '_saleBalances',
    'uniquePaymentPackageOptions', 'paymentPackageOptionsHtml', '_receiptSaleRows', '_receiptSaleOptionsHtml', 'onReceiptSaleChange', '_receiptSaleFill',
    'fillReceiptSaleBalance', '_setReceiptCurrency', '_syncReceiptSaleFill', '_receiptMethodChipsHtml', 'selectReceiptMethodChip', '_receiptTracking',
    '_noteWithTracking', '_receiptMessageText', '_receiptMessageSign', '_isWalkInStudent', '_isAnonymousStudent', '_openReceiptMessage'].map(fn).join('') +
    ['_receiptPayPrefix', '_RECEIPT_METHOD_PRESETS', '_RECEIPT_TRACKED_METHODS'].map(line).join(''), context);
  return context;
}
const labels = html => [...html.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</g)].map(m => [m[1], m[2]]);

const customer = { id: 1, name: 'سارا', lname: 'نمونه', wallet: 0 };
const sales = [
  { id: 1, student_id: 1, type_id: 9, type_label: 'سایت', total_amount: 500, start_date: '1405/07/01' },
  { id: 2, student_id: 1, type_id: 8, type_label: 'کوچینگ', total_amount: 300, start_date: '1405/09/01' },
  { id: 3, student_id: 1, type_id: 8, type_label: 'کوچینگ', total_amount: 200, start_date: '1405/08/01' },
  { id: 4, student_id: 1, type_id: 7, type_label: 'سئو', total_amount: 90, currency: 'USD', start_date: '1405/08/01' },
  { id: 5, student_id: 1, type_id: 6, type_label: 'رایگان', total_amount: 0, start_date: '1405/08/01' },
  { id: 6, student_id: 1, type_id: 9, type_label: 'سایت', total_amount: 100, start_date: '1405/06/01' },
];
const payments = [
  { student_id: 1, package_id: 1, amount: 500 }, { student_id: 1, package_id: 6, amount: 100 }, { student_id: 1, package_id: 2, amount: 50 },
  { student_id: 1, package_id: 2, amount: 0, cheque: { status: 0, amount: 100 } },
];

test('open sales come first with their balance, paid ones last; a pending cheque does not reduce the balance', () => {
  const context = load({ students: [customer], packages: sales, payments });
  const html = context.paymentPackageOptionsHtml(sales, { customer });
  assert.deepEqual(labels(html), [
    ['__general__', 'پرداخت بابت مانده فعلی (بدون فروش جدید)'],
    ['3', 'کوچینگ (1405/08/01) — مانده 200 ت'],
    ['2', 'کوچینگ (1405/09/01) — مانده 250 ت (چک در جریان 100 ت)'],
    ['4', 'سئو — مانده 90 USD'],
    ['5', 'رایگان'],
    ['1', 'سایت — ✓ تسویه'],
    ['__new__', '+ فروش خدمت جدید با همین پرداخت'],
  ]);
  assert.match(html, /value="2"[^>]*data-fill="150"/, 'the pending cheque is not asked for twice');
  assert.match(html, /value="4"[^>]*data-fill="90" data-currency="USD"/);
  // جمع مانده‌های تومانی همان مانده مشتری است
  assert.equal(200 + 250, 500 + 300 + 200 + 100 - 650);
});

test('the sale the form was opened for stays selected even when it is paid', () => {
  const context = load({ students: [customer], packages: sales, payments });
  const html = context.paymentPackageOptionsHtml(sales, { customer, selectedId: 6 });
  assert.match(html, /value="6" selected/);
  assert.doesNotMatch(html, /value="1"/);
});

function form(prefix, options) {
  const els = {};
  const pay = prefix === 'f' ? 'f-pay' : prefix;
  const box = (id, more = {}) => els[id] = { value: '', hidden: false, textContent: '', dataset: {}, events: [], dispatchEvent(e) { this.events.push(e.type); }, ...more };
  box(prefix + '-pkg', { options, selectedIndex: 0 });
  box(prefix + '-sale-fill', { hidden: true });
  box(pay + '-amount');
  box(pay + '-currency', { value: 'تومان' });
  const context = load({}, els);
  return { context, amount: els[pay + '-amount'], currency: els[pay + '-currency'], button: els[prefix + '-sale-fill'],
    pick(index) { els[prefix + '-pkg'].selectedIndex = index; context.onReceiptSaleChange(prefix); } };
}
const OPTIONS = [{ dataset: {} }, { dataset: { fill: '250', currency: 'تومان' } }, { dataset: { fill: '90', currency: 'USD' } }, { dataset: {} }];

for (const prefix of ['gp', 'f']) {
  test(`${prefix}: choosing an open sale fills an empty amount and follows the next choice`, () => {
    const { amount, currency, button, pick } = form(prefix, OPTIONS);
    pick(1);
    assert.equal(amount.value, '250');
    assert.equal(button.hidden, false);
    assert.match(button.textContent, /250/);
    pick(2);
    assert.deepEqual([amount.value, currency.value], ['90', 'USD']);
    pick(0);
    assert.deepEqual([amount.value, currency.value, button.hidden], ['', 'تومان', true]);
  });
  test(`${prefix}: an amount the user typed is kept until the button is pressed`, () => {
    const { context, amount, pick } = form(prefix, OPTIONS);
    amount.value = '70';
    pick(1);
    assert.equal(amount.value, '70');
    context.fillReceiptSaleBalance(prefix);
    assert.equal(amount.value, '250');
    amount.value = '120';
    pick(3);
    assert.equal(amount.value, '120');
  });
}

test('the tracking number shows only for card methods and is ignored when hidden', () => {
  const els = { 'gp-track-box': { hidden: false }, 'gp-track': { value: ' ۱۲۳  ۴۵۶ ' } };
  const context = load({}, els);
  context._syncReceiptAccountSelection = () => {};
  const html = context._receiptMethodChipsHtml('gp', {});
  assert.doesNotMatch(html, /id="gp-track-box" hidden/);
  assert.match(html, /placeholder="مثلاً ۶ رقم آخر پیگیری یا رسید"/);
  assert.match(context._receiptMethodChipsHtml('gp', { chequeOnly: true }), /id="gp-track-box" hidden/);
  for (const [method, value] of [['کارت‌خوان', '۱۲۳ ۴۵۶'], ['نقدی', ''], ['cheque', ''], ['other', ''], ['کارت‌به‌کارت', '۱۲۳ ۴۵۶']]) {
    context.selectReceiptMethodChip('gp', method);
    assert.equal(context._receiptTracking('gp'), value, method);
  }
});

test('the tracking number is added to the end of the internal note', () => {
  const { _noteWithTracking } = load();
  assert.equal(_noteWithTracking('قسط دوم ', '۱۲۳۴۵۶'), 'قسط دوم · پیگیری: ۱۲۳۴۵۶');
  assert.equal(_noteWithTracking('', '۱۲۳۴۵۶'), 'پیگیری: ۱۲۳۴۵۶');
  assert.equal(_noteWithTracking('قسط دوم', ''), 'قسط دوم');
  for (const source of [fn('savePayment'), finance]) assert.match(source, /note: _noteWithTracking\(/);
});

const receipt = { name: 'سارا نمونه', sign: 'فروشگاه نمونه', amount: 1500, currency: 'تومان', method: 'کارت‌به‌کارت', date: '1405/10/04', tracking: '۱۲۳۴۵۶', balance: 500 };
test('receipt text has name, amount, method, date, tracking and the new balance', () => {
  const { _receiptMessageText: text } = load();
  assert.equal(text(receipt), 'سلام سارا نمونه عزیز 🌿\nمبلغ 1,500 تومان بابت پرداخت شما دریافت و ثبت شد.\n' +
    'روش دریافت: کارت‌به‌کارت · تاریخ: 1405/10/04 · شماره پیگیری: ۱۲۳۴۵۶\nمانده حساب فعلی شما: 500 تومان\nممنون از همراهی شما 🙏 — فروشگاه نمونه');
  assert.match(text({ ...receipt, balance: 0 }), /حساب شما تسویه است/);
  assert.match(text({ ...receipt, balance: -20 }), /20 تومان بستانکار/);
  assert.doesNotMatch(text({ ...receipt, balance: null }), /مانده|تسویه|بستانکار/);
  assert.match(text({ ...receipt, sign: '' }), /🙏$/);
});

test('a pending cheque gets its own text and is not called a payment', () => {
  const { _receiptMessageText: text } = load();
  const message = text({ ...receipt, method: 'چک', cheque: { status: 0, amount: 900, due: '1405/12/01' } });
  assert.match(message, /چک شما به مبلغ 900 تومان با سررسید 1405\/12\/01/);
  assert.match(message, /پس از وصول چک/);
  assert.doesNotMatch(message, /بابت پرداخت شما/);
  assert.match(text({ ...receipt, method: 'چک', cheque: { status: 1, amount: 900 } }), /بابت پرداخت شما/);
});

test('the message window opens for the same customer with the balance after this receipt, never the internal note', async () => {
  const context = load({ students: [customer] });
  Object.assign(context, { META: { appTitle: 'TeamPulse' }, window: { api: { students: { getAll: async () => ['fresh'] } } },
    _studentListSummary: () => ({ balance: 40, fxBooks: [{ currency: 'USD', balance: 5 }] }) });
  await context._openReceiptMessage(1, { amount: 10, currency: 'تومان', method: 'نقدی', date: '1405/10/04', note: 'محرمانه' });
  await context._openReceiptMessage(1, { amount: 10, currency: 'USD', method: 'نقدی', date: '1405/10/04' });
  await context._openReceiptMessage(1, { amount: 10, currency: 'تومان', cheque: { status: 2 } });
  assert.equal(context.opened.length, 2);
  assert.deepEqual([context.opened[0][0], context.opened[0][1]], [1, '']);
  assert.match(context.opened[0][2], /مانده حساب فعلی شما: 40 تومان/);
  assert.match(context.opened[1][2], /5 USD/);
  assert.doesNotMatch(context.opened[0][2], /محرمانه|TeamPulse/);
  assert.deepEqual([...context.allStudents], ['fresh']);
});

test('both receipt forms ask the same question and keep the message box off', () => {
  const general = finance.slice(finance.indexOf('async function openGeneralPaymentModal('), finance.indexOf('function updateGeneralPaymentHandoffFields('));
  for (const [source, prefix, sale] of [[general, 'gp', 'gp'], [fn('openAddPayment'), 'f-pay', 'f']]) {
    assert.match(source, /بابت کدام فروش \/ مانده؟/);
    assert.ok(source.includes(`onReceiptSaleChange('${sale}')`));
    assert.ok(source.includes(`_receiptMessageToggleHtml('${prefix}')`));
  }
  assert.match(fn('_receiptMessageToggleHtml'), /_receiptSendDefault\(\)/);
  assert.doesNotMatch(fn('_receiptMessageToggleHtml'), /<input[^>]*\s+checked\b/);
});
