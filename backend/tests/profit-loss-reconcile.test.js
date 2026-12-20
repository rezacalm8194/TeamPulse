const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const extraJs = fs.readFileSync(path.join(ROOT, 'app-extra.js'), 'utf8');
const appCss = fs.readFileSync(path.join(ROOT, 'app.css'), 'utf8');

function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Function ${name} not found`);
  let pDepth = 0;
  let bodyStart = -1;
  for (let i = src.indexOf('(', start); i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') {
      pDepth--;
      if (pDepth === 0) { bodyStart = src.indexOf('{', i); break; }
    }
  }
  assert.notEqual(bodyStart, -1, `Body of ${name} not found`);
  let depth = 0;
  for (let i = bodyStart; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`Could not extract ${name}`);
}

const makeDateService = () => ({
  currentMonth: () => ({ y: 1405, m: 9 }),
  monthNames: () => ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'],
  monthOf: (d) => {
    const m = String(d || '').match(/^(\d{4})\/(\d{1,2})/);
    return m ? { y: Number(m[1]), m: Number(m[2]) } : null;
  },
  inMonth: (d, ref) => {
    const m = String(d || '').match(/^(\d{4})\/(\d{1,2})/);
    return !!m && Number(m[1]) === ref.y && Number(m[2]) === ref.m;
  },
  disp: (d) => String(d || ''),
});

test('_computeAccountReconcilePlan handles verify, deficit (expense/opening), and surplus', () => {
  const ctx = vm.createContext({});
  vm.runInContext(extractFn(extraJs, '_computeAccountReconcilePlan'), ctx);

  assert.deepEqual({ ...ctx._computeAccountReconcilePlan(10000000, 10000000, 'expense') }, {
    book: 10000000, actual: 10000000, diff: 0, action: 'verify',
  });
  assert.deepEqual({ ...ctx._computeAccountReconcilePlan(10000000, 9200000, 'expense') }, {
    book: 10000000, actual: 9200000, diff: -800000, action: 'expense', expenseAmount: 800000,
  });
  assert.deepEqual({ ...ctx._computeAccountReconcilePlan(10000000, 9200000, 'opening') }, {
    book: 10000000, actual: 9200000, diff: -800000, action: 'opening', openingDelta: -800000,
  });
  assert.deepEqual({ ...ctx._computeAccountReconcilePlan(10000000, 11500000, 'expense') }, {
    book: 10000000, actual: 11500000, diff: 1500000, action: 'opening', openingDelta: 1500000,
  });
});

test('saveAccountReconcile reconciles deficit via expense and surplus via opening_balance cleanly', () => {
  const deltas = [];
  let saved = 0;
  let actualVal = '9200000';
  let modeVal = 'expense';
  let noteVal = 'کارمزد بانکی';
  let catVal = 'تعدیل مغایرت حساب';
  const db = {
    financial_accounts: [{ id: 1, name: 'بانک ملت', type: 'bank', opening_balance: 10000000 }],
    payments: [{ id: 10, account_id: 1, amount: 5000000, currency: 'تومان' }],
    expenses: [{ id: 20, account_id: 1, amount: 5000000, currency: 'تومان' }],
  };
  let nextExpId = 100;
  const ctx = vm.createContext({
    _db: db,
    _mainCurrency: () => 'تومان',
    FINANCIAL_ACCOUNT_TYPES: { bank: 'حساب بانکی' },
    _expenseAmountValue: (v) => Number(String(v).replace(/[^\d]/g, '')) || 0,
    _todayJalali: () => [1405, 9, 28],
    _formatJalali: (y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`,
    _nextId: () => ++nextExpId,
    _enqueueDurableBusinessDelta: (col, row, op) => deltas.push({ col, row, op }),
    _save: () => { saved++; },
    showToast: () => {},
    openFinancialAccounts: () => {},
    currentPage: 'transactions',
    document: {
      getElementById: (id) => ({
        'rec-actual': { value: actualVal },
        'rec-deficit-mode': { value: modeVal },
        'rec-note': { value: noteVal },
        'rec-category': { value: catVal },
      })[id] || null,
    },
  });
  vm.runInContext(extractFn(extraJs, '_financialAccountBalance'), ctx);
  vm.runInContext(extractFn(extraJs, '_computeAccountReconcilePlan'), ctx);
  vm.runInContext(extractFn(extraJs, 'saveAccountReconcile'), ctx);

  // 1) Deficit of 800,000 recorded as reconcile expense -> balance becomes 9,200,000
  ctx.saveAccountReconcile(1);
  assert.equal(ctx._financialAccountBalance(db.financial_accounts[0]), 9200000);
  assert.equal(db.expenses.length, 2);
  assert.equal(db.expenses[1].source, 'reconcile');
  assert.equal(db.expenses[1].amount, 800000);
  assert.equal(deltas.length, 1);
  assert.equal(db.financial_accounts[0].last_reconciled_at, '1405/09/28');
  assert.equal(db.financial_accounts[0].reconcile_log.length, 1);
  assert.equal(saved, 1);

  // 2) Surplus of 1,000,000 (9,200,000 -> 10,200,000) adjusts opening_balance without adding fake payments/expenses
  actualVal = '10200000';
  noteVal = 'واریز ثبت‌نشده';
  ctx.saveAccountReconcile(1);
  assert.equal(ctx._financialAccountBalance(db.financial_accounts[0]), 10200000);
  assert.equal(db.expenses.length, 2);
  assert.equal(db.payments.length, 1);
  assert.equal(db.financial_accounts[0].reconcile_log.length, 2);
  assert.equal(db.financial_accounts[0].reconcile_log[0].action, 'opening');
});

test('_computeProfitLossReport separates booked sales, settled cash, payroll, ops and reconcile cleanly', () => {
  const ctx = vm.createContext({
    DateService: makeDateService(),
    fa: (n) => String(n),
    _mainCurrency: () => 'تومان',
    PL_PERIOD_OPTIONS: [
      ['this_month', 'ماه جاری'],
      ['last_month', 'ماه قبل'],
      ['quarter', '۳ ماه اخیر'],
      ['last6', '۶ ماه اخیر'],
      ['this_year', 'امسال'],
      ['all', 'همه زمان‌ها'],
    ],
  });
  vm.runInContext(extractFn(extraJs, '_expensePrevMonth'), ctx);
  vm.runInContext(extractFn(extraJs, '_plInPeriod'), ctx);
  vm.runInContext(extractFn(extraJs, '_plPeriodLabel'), ctx);
  vm.runInContext(extractFn(extraJs, '_computeProfitLossReport'), ctx);

  const fixture = {
    refMonth: { y: 1405, m: 9 },
    mainCurrency: 'تومان',
    packages: [
      { id: 1, start_date: '1405/09/05', total_amount: 50000000, initial_cost: 0, currency: 'تومان' },
      { id: 2, start_date: '1405/08/10', total_amount: 20000000, initial_cost: 0, currency: 'تومان' },
      { id: 3, start_date: '1405/09/12', total_amount: 100, initial_cost: 0, currency: 'دلار' }, // foreign -> ignored
    ],
    payments: [
      { id: 1, date_jalali: '1405/09/06', amount: 40000000, currency: 'تومان' }, // settled
      { id: 2, date_jalali: '1405/09/09', amount: 10000000, currency: 'تومان', cheque: { status: 0 } }, // pending cheque -> ignored
      { id: 3, date_jalali: '1405/09/11', amount: 5000000, currency: 'تومان', cheque: { status: 1 } }, // cleared cheque -> counted
      { id: 4, date_jalali: '1405/08/15', amount: 15000000, currency: 'تومان' }, // prev month
    ],
    expenses: [
      { id: 1, date_jalali: '1405/09/04', amount: 15000000, category: 'حقوق و دستمزد', source: 'staff_payment', currency: 'تومان' },
      { id: 2, date_jalali: '1405/09/10', amount: 6000000, category: 'اجاره', currency: 'تومان' },
      { id: 3, date_jalali: '1405/09/15', amount: 4000000, category: 'تبلیغات', currency: 'تومان' },
      { id: 4, date_jalali: '1405/09/20', amount: 500000, category: 'تعدیل مغایرت حساب', source: 'reconcile', currency: 'تومان' },
      { id: 5, date_jalali: '1405/08/05', amount: 10000000, category: 'اجاره', currency: 'تومان' },
    ],
  };

  const cur = ctx._computeProfitLossReport('this_month', fixture);
  assert.equal(cur.bookedSales, 50000000);
  assert.equal(cur.cashReceived, 45000000);
  assert.equal(cur.collectionRate, 90);
  assert.equal(cur.payrollExpenses, 15000000);
  assert.equal(cur.operatingExpenses, 10000000);
  assert.equal(cur.reconcileExpenses, 500000);
  assert.equal(cur.totalExpenses, 25500000);
  assert.equal(cur.cashNetProfit, 19500000);
  assert.equal(cur.accrualNetProfit, 24500000);
  assert.equal(cur.operatingBreakdown[0].category, 'اجاره');
  assert.equal(cur.operatingBreakdown[1].category, 'تبلیغات');

  const qtr = ctx._computeProfitLossReport('quarter', fixture);
  assert.equal(qtr.bookedSales, 70000000);
  assert.equal(qtr.cashReceived, 60000000);
  assert.equal(qtr.totalExpenses, 35500000);
  assert.equal(qtr.cashNetProfit, 24500000);
});

test('P&L and reconciliation are wired into finance tools, overview, accounts modal, and logical CSS', () => {
  assert.match(appJs, /'گزارش سود و زیان',\(\)=>openProfitLossReport\('this_month'\)/);
  assert.match(extraJs, /onclick="openProfitLossReport\('this_month'\)"/);
  assert.match(extraJs, /onclick="openAccountReconcile\(\$\{a\.id\}\)"/);
  const idx = appCss.indexOf('.fa-accounts-grid');
  assert.notEqual(idx, -1);
  const snippet = appCss.slice(idx);
  assert.doesNotMatch(snippet, /margin-left:|margin-right:|padding-left:|padding-right:/);
});
