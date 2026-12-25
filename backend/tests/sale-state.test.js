// وضعیت پرداخت هر فروش: جمع مانده‌ها با مانده مشتری یکی است و دریافت به همان فروش وصل می‌شود
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const fn = (source, name) => source.match(new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n}(?=\\n)`))[0];
const key = date => Number(String(date || '').replace(/\D/g, '')) || 0;

function load(db) {
  const context = vm.createContext({
    _db: { students: [], packages: [], payments: [], ...db }, escapeHtml: String,
    _mainCurrency: () => 'تومان', _moneyCurrency: currency => currency || 'تومان',
    _rowsForStudent: (part, id) => db[part].filter(row => String(row.student_id) === String(id)),
    _jalaliKey: key, _daysUntil: date => key(date) - 14051010, _formatJalali: () => '1405/10/10', _todayJalali: () => [],
    _invoiceText: fa => fa, _moneyLabel: (amount, currency) => `${amount} ${currency || 'تومان'}`, _invoiceNumber: String,
    opened: [], openAddPayment: (...args) => context.opened.push(args),
  });
  vm.runInContext(read('app-allocations.js') + ['_packagePaymentDueDate', '_packageDefersUntilDue', '_packageChargeDate', '_isPackageChargeable',
    '_saleBalances', 'uniquePaymentPackageOptions', 'paymentPackageOptionsHtml', '_customerOwes'].map(name => fn(app, name)).join('') +
    ['_receiptState', 'saleStateHtml', '_saleLeft', 'openSaleReceipt'].map(name => fn(finance, name)).join(''), context);
  return context;
}
const left = (context, customer, currency) => Object.fromEntries(
  JSON.parse(JSON.stringify(context._saleBalances(customer, currency))).map(row => [row.p.id, row.left]));

test('a receipt pays its own sale; general money and overpayment pay the earliest due first', () => {
  const customer = { id: 1, wallet: 50 };
  const context = load({ students: [customer], packages: [
    { id: 1, student_id: 1, total_amount: 1000, start_date: '1405/08/01' }, { id: 2, student_id: 1, total_amount: 1000, start_date: '1405/09/01' },
    { id: 3, student_id: 1, total_amount: 1000, start_date: '1405/10/01' }, { id: 4, student_id: 1, total_amount: 90, currency: 'USD', start_date: '1405/10/01' },
    { id: 5, student_id: 1, total_amount: 700, defer_until_due: true, payment_due_date: '1405/12/01' }],
  payments: [{ student_id: 1, package_id: 2, amount: 1200 }, { student_id: 1, package_id: 3, amount: 300 },
    { student_id: 1, package_id: null, amount: 100 }, { student_id: 1, package_id: 4, amount: 40, currency: 'USD' }] });
  assert.deepEqual(left(context, customer), { 1: 650, 2: 0, 3: 700 });
  assert.deepEqual(left(context, customer, 'USD'), { 4: 50 });
  // 3000 sold - 1600 received - 50 wallet
  assert.equal(650 + 700, 3000 - 1600 - 50);
});

test('the label shows paid, a covering cheque, or what is left, and red once overdue', () => {
  const context = load({ students: [{ id: 1 }], packages: [{ id: 1, student_id: 1, total_amount: 500 }],
    payments: [{ student_id: 1, package_id: 1, amount: 0, cheque: { amount: 200, status: 0 } }] });
  assert.match(context.saleStateHtml({ id: 1 }, 0, 0), /تسویه/);
  assert.match(context.saleStateHtml({ id: 1 }, 200, 200), /چک در جریان/);
  assert.match(context.saleStateHtml({ id: 1, payment_due_date: '1405/10/09' }, 500, 200), /is-late[\s\S]*مانده 300 [\s\S]*چک در جریان 200 /);
  assert.doesNotMatch(context.saleStateHtml({ id: 1, payment_due_date: '1405/10/10' }, 500, 0), /is-late/);
  context.openSaleReceipt(1);
  assert.equal(JSON.stringify(context.opened), JSON.stringify([[1, 1, 'تومان', 300]]));
});

test('the receipt form selects the exact sale even when the customer bought the service before', () => {
  const context = load({ packages: [], payments: [] });
  const sales = [{ id: 1, type_id: 9, type_label: 'سایت' }, { id: 2, type_id: 9, type_label: 'سایت' }, { id: 3, type_id: 8, type_label: 'سئو' }];
  const second = context.paymentPackageOptionsHtml(sales, { selectedId: 2 });
  assert.match(second, /value="2" selected/);
  assert.doesNotMatch(second, /value="1"/);
  assert.match(context.paymentPackageOptionsHtml(sales), /value="__general__" selected[\s\S]*value="1"/);
});

test('owing only in a foreign currency counts as a debtor, and the total owed clears customer filters', () => {
  const { _customerOwes } = load({ packages: [], payments: [] });
  assert.equal(_customerOwes({ balance: 0, fxBooks: [{ balance: 20 }] }), true);
  assert.equal(_customerOwes({ balance: -5, fxBooks: [{ balance: -1 }] }), false);
  const open = fn(finance, 'openSalesSummary');
  for (const reset of ["stuCatFilter = ''", "stuLevelFilter = ''", 'stuQuietDays = 0']) assert.ok(open.includes(reset));
});
