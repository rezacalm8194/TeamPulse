// مرکز گزارش‌ها: عددها با سود و زیان و مانده مشتری یکی‌اند و دوره قبل منصفانه سنجیده می‌شود
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '../..', name), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), extra = read('app-extra.js');
const fn = (src, name) => src.match(new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n}(?=\\n)`))[0];
const block = extra.slice(extra.indexOf('// ── مرکز گزارش‌ها'), extra.indexOf('\nfunction copyProfitLossSummary'));

// تقویم ساده: هر ماه ۳۰ روز؛ امروز ۱۴۰۵/۱۰/۱۰
const TODAY = 1405 * 360 + 9 * 30 + 9;
const day = s => { const m = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(s || ''); return m ? m[1] * 360 + (m[2] - 1) * 30 + (m[3] - 1) : NaN; };
function load(db) {
  const sb = {
    _db: { students: [], packages: [], payments: [], expenses: [], purchases: [], financial_accounts: [], account_transfers: [], ...db },
    window: {}, console, fa: String, fmt: String, escapeHtml: String, _mainCurrency: () => 'تومان', _curLabel: () => 'تومان',
    _isTomanCurrency: c => !c || c === 'تومان', _forecastDate: s => (Number.isNaN(day(s)) ? '' : s), _daysUntil: s => day(s) - TODAY, _jalaliKey: s => day(s) || 0,
    _formatJalali: (...p) => p.join('/'), _todayJalali: () => [1405, 10, 10],
    _packageQuantity: p => Number(p.quantity) || 1, _resolvePackageType: id => (id ? { id, label: `کالا ${id}` } : null), _packageTypeDisplayFields: id => ({ type_label: `کالا ${id}` }),
    _suppliersForFinance: () => [], _cashForecast: () => ({ outgoing: [], cheques: [] }), _financialAccountBalance: a => a.opening_balance,
    DateService: {
      currentMonth: () => ({ y: 1405, m: 10 }), monthOf: s => ({ y: +s.slice(0, 4), m: +s.slice(5, 7) }), monthNames: () => [], disp: String,
      inMonth(s, ym) { const a = this.monthOf(s); return a.y === ym.y && a.m === ym.m; },
      shiftMonth(ym, d) { const t = ym.y * 12 + ym.m - 1 + d; return { y: Math.floor(t / 12), m: t % 12 + 1 }; },
      monthRange: ym => [1, 30].map(d => `${ym.y}/${String(ym.m).padStart(2, '0')}/${String(d).padStart(2, '0')}`),
    },
  };
  sb._rowsForStudent = (key, id) => sb._db[key].filter(r => String(r.student_id) === String(id));
  sb._studentsForFinance = () => sb._db.students.map(s => {
    const due = sb._rowsForStudent('packages', s.id).filter(sb._isPackageChargeable).reduce((n, p) => n + (p.total_amount || 0) + (p.initial_cost || 0), 0);
    const paid = sb._rowsForStudent('payments', s.id).reduce((n, p) => n + (p.amount || 0), 0);
    return { ...s, wallet: s.wallet || 0, balance: due - paid - (s.wallet || 0) };
  });
  vm.createContext(sb);
  vm.runInContext(['_packagePaymentDueDate', '_packageDefersUntilDue', '_packageChargeDate', '_isPackageChargeable'].map(n => fn(app, n)).join('\n')
    + read('app-allocations.js') + ['_plInPeriod', '_plPeriodLabel', '_computeProfitLossReport', '_expensePrevMonth'].map(n => fn(extra, n)).join('\n').replace(/^/, "\nconst PL_PERIOD_OPTIONS = [];\n") + block, sb);
  sb.get = code => vm.runInContext(code, sb);
  return sb;
}
const plain = v => JSON.parse(JSON.stringify(v));

test('debt lines always add up to the customer balance and respect linked payments', () => {
  const sb = load({
    students: [{ id: 1, name: 'الف', wallet: 50 }, { id: 2, name: 'تسویه' }],
    packages: [
      { id: 1, student_id: 1, type_id: 1, total_amount: 1000, start_date: '1405/06/01' },
      { id: 2, student_id: 1, type_id: 2, total_amount: 500, start_date: '1405/09/25' },
      { id: 3, student_id: 1, type_id: 3, total_amount: 300, start_date: '1405/09/01', payment_due_date: '1405/11/01' },
      { id: 4, student_id: 1, type_id: 4, total_amount: 900, defer_until_due: true, payment_due_date: '1405/12/01' },
      { id: 5, student_id: 2, type_id: 1, total_amount: 100, start_date: '1405/01/01' },
    ],
    payments: [{ student_id: 1, package_id: 2, amount: 500 }, { student_id: 1, amount: 200 }, { student_id: 2, amount: 100 }],
  });
  const report = plain(sb.get('_rpAging()'));
  assert.equal(report.value, 1050);
  const [person] = report.sections[0].groups;
  assert.equal(report.sections[0].groups.length, 1);
  assert.deepEqual(person.lines.map(l => [l.text, l.amount, l.days]), [['کالا 1', 750, 129], ['کالا 3', 300, -21]], 'the newer sale was paid directly; a deferred one is not owed yet');
  assert.equal(person.lines.reduce((n, l) => n + l.amount, 0), person.amount);
  assert.deepEqual(report.chips, [['سررسید نشده', 300], ['بیشتر از ۹۰ روز', 750]]);
});

test('invoice shares and an overpaid sale still leave exactly the balance', () => {
  const sb = load({
    students: [{ id: 1, name: 'الف' }],
    packages: [
      { id: 1, student_id: 1, type_id: 1, invoice_id: 'inv1', total_amount: 400, start_date: '1405/08/01' },
      { id: 2, student_id: 1, type_id: 2, invoice_id: 'inv1', total_amount: 600, start_date: '1405/08/01' },
      { id: 3, student_id: 1, type_id: 3, total_amount: 700, start_date: '1405/07/01' },
    ],
    payments: [{ student_id: 1, amount: 800, allocations: [{ invoice_id: 'inv1', amount: 500 }] }, { student_id: 1, package_id: 99, amount: 100 }],
  });
  const [person] = plain(sb.get('_rpAging()')).sections[0].groups;
  assert.equal(person.amount, 800);
  assert.equal(person.lines.reduce((n, l) => n + l.amount, 0), 800);
  assert.deepEqual(person.lines.map(l => [l.text, l.amount]), [['کالا 3', 300], ['کالا 2', 500]]);
});

const MONEY = {
  students: [{ id: 1, name: 'الف' }, { id: 2, name: 'ب' }],
  packages: [
    { id: 1, student_id: 1, type_id: 1, total_amount: 1000, quantity: 2, start_date: '1405/10/02' },
    { id: 2, student_id: 2, type_id: 1, total_amount: 500, start_date: '1405/10/03' },
    { id: 3, student_id: 2, type_id: 2, total_amount: 200, initial_cost: 70, start_date: '1405/10/04' },
    { id: 4, student_id: 1, total_amount: 0, initial_cost: 900, opening_balance: true, start_date: '1405/10/01' },
    { id: 5, student_id: 1, type_id: 1, total_amount: 800, start_date: '1405/09/05' },
    { id: 6, student_id: 1, type_id: 1, total_amount: 9999, start_date: '1405/09/25' },
    { id: 7, student_id: 1, type_id: 1, total_amount: 50, currency: 'دلار', start_date: '1405/10/02' },
  ],
  payments: [{ student_id: 1, amount: 700, account_id: 1, date_jalali: '1405/10/02' }, { student_id: 2, amount: 100, date_jalali: '1405/10/03' },
    { student_id: 2, amount: 300, cheque: { status: 0 }, date_jalali: '1405/10/03' }, { student_id: 1, amount: 40, date_jalali: '1405/09/20' }],
  expenses: [{ amount: 250, category: 'اجاره', account_id: 1, date_jalali: '1405/10/05' }, { amount: 150, source: 'staff_payment', date_jalali: '1405/10/06' }],
  financial_accounts: [{ id: 1, name: 'بانک', opening_balance: 5 }, { id: 2, name: 'صندوق', opening_balance: 9 }],
  account_transfers: [{ from_account_id: 1, to_account_id: 2, amount: 30, date_jalali: '1405/10/06' }],
};

test('sales: grouped by item or customer, old debts kept apart, total agrees with profit and loss', () => {
  const sb = load(MONEY);
  const sales = plain(sb.get('_rpSales(_rpRange(_rp))'));
  assert.equal(sales.value, 1700);
  assert.deepEqual(sales.sections[0].groups.map(g => [g.label, g.amount]), [['کالا 1', 1500], ['کالا 2', 200]]);
  const pl = plain(sb.get("_computeProfitLossReport('this_month')"));
  assert.equal(sales.value + 970, pl.bookedSales);
  assert.match(sales.notes[0], /970/);
  assert.equal(sales.previous, 800, 'ten days of this month are compared with the first ten days of the last one');
  sb.get("_rp.salesBy = 'customer'");
  assert.deepEqual(plain(sb.get('_rpSales(_rpRange(_rp))')).sections[0].groups.map(g => [g.label, g.amount]), [['الف', 1000], ['ب', 700]]);
});

test('cash: agrees with profit and loss, skips uncleared cheques, and shows account movement with transfers', () => {
  const sb = load(MONEY);
  const cash = plain(sb.get('_rpCash(_rpRange(_rp))'));
  const pl = plain(sb.get("_computeProfitLossReport('this_month')"));
  assert.equal(cash.value, pl.cashNetProfit);
  assert.equal(cash.value, 400);
  assert.deepEqual(cash.sections[1].groups.map(g => [g.label, g.amount]), [['اجاره', 250], ['حقوق و دستمزد', 150]]);
  assert.deepEqual(cash.sections[2].groups.map(g => [g.label, g.amount, g.meta]), [['بانک', 5, 'ورود 700 · خروج 280'], ['صندوق', 9, 'ورود 30 · خروج 0']]);
  assert.match(cash.notes[1], /^2 /);
});

test('payables are bucketed by due date from the cash forecast', () => {
  const sb = load({ purchases: [{ supplier_id: 5, due_date_jalali: '' }] });
  sb._suppliersForFinance = () => [{ id: 5, balance: 400 }];
  sb._cashForecast = () => ({ outgoing: [-3, 0, 20, 45].map((dueIn, i) => ({ dueIn, amount: 10 ** i, name: 'x', title: 'مانده خرید', date: '1405/10/10' })), cheques: [] });
  const report = plain(sb.get('_rpPayables()'));
  assert.equal(report.value, 111);
  assert.deepEqual(report.sections[0].groups.map(g => [g.key, g.amount]), [['late', 1], ['week', 10], ['month', 100], ['later', 1000]]);
  assert.match(report.notes.join(' '), /400.*1 خرید سررسید ندارد/);
});

test('periods: custom compares with the same length before; a wrong range is refused', () => {
  const sb = load({});
  const range = sb.get("_rpRange({ period: 'custom', from: '1405/10/01', to: '1405/10/10' })");
  assert.deepEqual([range.has('1405/10/10'), range.has('1405/10/11'), range.before('1405/09/21'), range.before('1405/09/20'), range.before('1405/10/01'), range.has('')], [true, false, true, false, false, false]);
  assert.equal(sb.get("_rpRange({ period: 'custom', from: '1405/10/10', to: '1405/10/01' })"), null);
  const last = sb.get("_rpRange({ period: 'last_month' })");
  assert.deepEqual([last.before('1405/08/30'), last.before('1405/09/01')], [true, false]);
  assert.equal(sb.get("_rpRange({ period: 'all' })").before, null);
});

test('the page needs the finance permission and waits for complete data', () => {
  assert.match(fn(app, '_teamCan'), /\['transactions','reports'\]\.includes\(page\) && permissions\.includes\('dashboard'\)/);
  assert.match(block, /if \(!_cashForecastReady\(\)\)[\s\S]*_ensureCompleteBusinessParts\(_DASHBOARD_PARTS\)/);
  assert.doesNotMatch(block, /_save\(|_db\.\w+\s*=[^=]|\.push\(\{ \.\.\._db/, 'reports never write data');
});
