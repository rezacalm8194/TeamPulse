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
    _jalaliKey: key, fmt: String, window: {}, _studentRelMaps: () => context._db, _formatJalali: () => '1405/10/10', _todayJalali: () => [],
    _invoiceText: fa => fa, _moneyLabel: (amount, currency) => `${amount} ${currency || 'تومان'}`, _invoiceNumber: String,
    _teamPerm: () => true, opened: [], openAddPayment: (...args) => context.opened.push(args),
  });
  vm.runInContext(read('app-allocations.js') + ['_packagePaymentDueDate', '_packageDefersUntilDue', '_packageChargeDate', '_isPackageChargeable',
    '_saleBalances', 'uniquePaymentPackageOptions', 'paymentPackageOptionsHtml', '_customerOwes'].map(name => fn(app, name)).join('') +
    ['_openSaleKey', '_receiptState', 'saleStateHtml', '_saleLeft', '_saleRowMatches', 'saleFilterChipsHtml', 'saleOpenSumsHtml', 'openSaleReceipt'].map(name => fn(finance, name)).join('') +
    finance.match(/\nconst _saleFilters = \{[\s\S]*?\n\};/)[0], context);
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
  assert.match(context.saleStateHtml({ id: 1 }, { left: 0, pending: 0 }), /تسویه/);
  assert.match(context.saleStateHtml({ id: 1 }, { left: 200, pending: 200 }), /چک در جریان/);
  assert.match(context.saleStateHtml({ id: 1 }, { left: 500, pending: 200, late: true }), /is-late[\s\S]*مانده 300 [\s\S]*چک در جریان 200 /);
  assert.doesNotMatch(context.saleStateHtml({ id: 1 }, { left: 500, pending: 0, late: false }), /is-late/);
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

test('owing only in a foreign currency counts as a debtor, and clicking total owed filters open sales in-place', () => {
  const { _customerOwes } = load({ packages: [], payments: [] });
  assert.equal(_customerOwes({ balance: 0, fxBooks: [{ balance: 20 }] }), true);
  assert.equal(_customerOwes({ balance: -5, fxBooks: [{ balance: -1 }] }), false);
  const open = fn(finance, 'openSalesSummary');
  assert.ok(open.includes("window._saleFilter = 'open'"));
  assert.ok(open.includes("_paymentsTab = 'purchases'"));
});

test('the filters split sales into open, overdue and paid; a cheque in hand is open but not overdue', () => {
  const sale = (id, more) => ({ id, student_id: 1, total_amount: 100, start_date: '1405/09/01', ...more });
  const packages = [sale(1, { payment_due_date: '1405/10/09' }), sale(2, { payment_due_date: '1405/10/10' }), sale(3), sale(4, { payment_due_date: '1405/10/01' }),
    sale(5, { total_amount: 0 }), sale(6, { defer_until_due: true, payment_due_date: '1405/12/01' }), sale(7, { student_id: 99 })];
  const context = load({ students: [{ id: 1 }], packages, payments: [{ student_id: 1, package_id: 3, amount: 100 },
    { student_id: 1, package_id: 4, amount: 0, cheque: { amount: 100, status: 0 } }] });
  const ids = filter => packages.filter(row => context._saleRowMatches(row, filter)).map(row => row.id);
  assert.deepEqual([ids('open'), ids('overdue'), ids('settled')], [[1, 2, 4], [1], [3]]);
  assert.match(context.saleFilterChipsHtml(packages), /همه 7[\s\S]*تسویه‌نشده 3[\s\S]*سررسید گذشته 1[\s\S]*تسویه 1/);
  assert.match(context.saleOpenSumsHtml(packages), /تسویه‌نشده <strong>300 تومان[\s\S]*سررسید گذشته <strong class="amount-debt">100 تومان/);
  // An invoice shown as one row is paid only when all its lines are.
  assert.equal(context._saleRowMatches({ invoiceRows: [packages[2], packages[0]] }, 'settled'), false);
  assert.equal(context._saleRowMatches({ invoiceRows: [packages[2], packages[0]] }, 'overdue'), true);
});

test('each customer is worked out once, and again after sales or receipts change', () => {
  const packages = [1, 2, 3].map(id => ({ id, student_id: 1, total_amount: 100 }));
  const context = load({ students: [{ id: 1 }], packages, payments: [] });
  let runs = 0;
  const real = context._saleBalances;
  context._saleBalances = (...args) => { runs += 1; return real(...args); };
  let rel = {};
  context._studentRelMaps = () => rel;
  packages.forEach(context._saleLeft);
  assert.equal(runs, 1);
  context._db.payments.push({ student_id: 1, package_id: 2, amount: 100 });
  rel = {};
  assert.equal(context._saleLeft(packages[1]).left, 0);
  assert.equal(runs, 2);
});
