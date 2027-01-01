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
  let depth = 0;
  let inBrace = false;
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') { depth++; inBrace = true; }
    else if (ch === '}') {
      depth--;
      if (inBrace && depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`Could not extract ${name}`);
}

test('_dashboardAccountsSummary sums live account balances safely', () => {
  const ctx = vm.createContext({
    _db: {
      financial_accounts: [
        { id: 1, name: 'ملت', opening_balance: 1000000 },
        { id: 2, name: 'صندوق', opening_balance: 500000 },
      ],
    },
    _financialAccountBalance: (a) => a.id === 1 ? 12000000 : 750000,
  });
  vm.runInContext(extractFn(extraJs, '_dashboardAccountsSummary'), ctx);
  const res = ctx._dashboardAccountsSummary();
  assert.equal(res.count, 2);
  assert.equal(res.totalBalance, 12750000);
});

test('_dashboardMomDeltaHtml computes MoM delta and inverts color for expenses', () => {
  const ctx = vm.createContext({ fa: (n) => String(n) });
  vm.runInContext(extractFn(extraJs, '_dashboardMomDeltaHtml'), ctx);

  const incUp = ctx._dashboardMomDeltaHtml(120, 100, false);
  assert.match(incUp, /is-good/);
  assert.match(incUp, /▲ 20٪/);

  const expUp = ctx._dashboardMomDeltaHtml(150, 100, true);
  assert.match(expUp, /is-bad/);
  assert.match(expUp, /▲ 50٪/);

  const expDown = ctx._dashboardMomDeltaHtml(80, 100, true);
  assert.match(expDown, /is-good/);
  assert.match(expDown, /▼ 20٪/);

  assert.equal(ctx._dashboardMomDeltaHtml(100, 0, false), '');
});

test('_dashboardQuickActionsHtml renders 4 quick actions respecting permissions', () => {
  const ctx = vm.createContext({
    _teamPerm: () => true,
    _teamCan: () => true,
    _moduleEnabled: (m) => m === 'invoices',
  });
  vm.runInContext(extractFn(extraJs, '_dashboardQuickActionsHtml'), ctx);
  const html = ctx._dashboardQuickActionsHtml();
  assert.match(html, /openGeneralPaymentModal\(\)/);
  assert.match(html, /openInvoiceForm\(\)/);
  assert.match(html, /openExpenseForm\(\)/);
  assert.match(html, /openBankSms\(\)/);
});

test('_accountOverdueStudentIds returns only students with unpaid overdue reminders', () => {
  const ctx = vm.createContext({
    _db: {
      reminders: [
        { id: 1, student_id: 10, done: false, due_date_jalali: '1405/09/20' }, // overdue
        { id: 2, student_id: 11, done: true,  due_date_jalali: '1405/09/15' }, // done
        { id: 3, student_id: 12, done: false, due_date_jalali: '1405/09/28' }, // today (not overdue)
        { id: 4, student_id: 13, done: false, due_date_jalali: '1405/10/01' }, // future
      ],
    },
    _jalaliToday: () => '1405/09/28',
    _jalaliKey: (d) => String(d || ''),
  });
  vm.runInContext(extractFn(appJs, '_accountOverdueStudentIds'), ctx);
  const ids = ctx._accountOverdueStudentIds();
  assert.equal(ids.has('10'), true);
  assert.equal(ids.has('11'), false);
  assert.equal(ids.has('12'), false);
  assert.equal(ids.has('13'), false);
});

test('studentAccountRowMenuHtml shows quick receipt & statement for debtors in accountBalanceView', () => {
  const ctx = vm.createContext({
    escapeHtml: (s) => String(s || ''),
    _customerInvoiceMenuItemHtml: () => '',
    _aiReviewAllowed: () => false,
  });
  vm.runInContext(extractFn(appJs, 'studentAccountRowMenuHtml'), ctx);

  const debtorHtml = ctx.studentAccountRowMenuHtml({ id: 7, name: 'رضا', lname: 'حسنی', balance: 500000 }, 'm7', true);
  assert.match(debtorHtml, /_tpStuQuickReceipt\(event,7\)/);
  assert.match(debtorHtml, /_tpStuQuickStatement\(event,7\)/);
  assert.match(debtorHtml, /ثبت دریافت/);

  const settledHtml = ctx.studentAccountRowMenuHtml({ id: 8, name: 'سارا', lname: 'کریمی', balance: 0 }, 'm8', true);
  assert.match(settledHtml, /_tpStuQuickBuy\(event,8\)/);
  assert.doesNotMatch(settledHtml, /_tpStuQuickReceipt/);

  const nonAccountHtml = ctx.studentAccountRowMenuHtml({ id: 7, name: 'رضا', lname: 'حسنی', balance: 500000 }, 'm7', false);
  assert.match(nonAccountHtml, /_tpStuQuickBuy\(event,7\)/);
});

test('finance overview & receivables CSS uses 4-col desktop / 2-col mobile KPI grid and logical properties', () => {
  assert.match(appCss, /\.finance-dashboard-stats\.stats-row\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)!important/);
  assert.match(appCss, /\.finance-quick-actions\s*\{/);
  const idx = appCss.indexOf('.finance-quick-actions');
  const snippet = appCss.slice(idx, idx + 1400);
  assert.doesNotMatch(snippet, /margin-left:|margin-right:|padding-left:|padding-right:/);
});

test('month-to-date compares equal day ranges, and a finished month compares whole months', () => {
  const run = (today, payments, lastDay = '1405/10/30') => {
    const parse = s => String(s).split('/').map(Number);
    const ctx = vm.createContext({
      _db: { payments, expenses: [{ amount: 5, date_jalali: '1405/09/11' }, { amount: 50, date_jalali: '1405/09/12' }, { amount: 7, date_jalali: '1405/10/02' }] },
      _jalaliParse: parse, _todayJalaliStr: () => today, _mainCurrency: () => 'IRT', fa: String,
      DateService: {
        isGregorian: () => false, currentMonth: () => ({ y: 1405, m: 10 }), shiftMonth: (m, d) => ({ y: m.y, m: m.m + d }),
        monthRange: () => ['1405/10/01', lastDay], inMonth: (s, m) => parse(s)[0] === m.y && parse(s)[1] === m.m, monthName: m => (m === 10 ? 'دی' : 'آذر'),
      },
    });
    vm.runInContext(extractFn(extraJs, '_dashboardMonthToDate'), ctx);
    return JSON.parse(JSON.stringify(ctx._dashboardMonthToDate()));
  };
  const payments = [
    { amount: 72, date_jalali: '1405/10/03' }, { amount: 60, date_jalali: '1405/09/05' },
    { amount: 500, date_jalali: '1405/09/20' }, { amount: 9, currency: 'USD', date_jalali: '1405/09/05' },
  ];
  assert.deepEqual(run('1405/10/11', payments), { income: 72, previousIncome: 60, expense: 7, previousExpense: 5, label: '۱ تا 11 دی نسبت به ۱ تا 11 آذر' });
  const whole = run('1405/10/30', payments);
  assert.equal(whole.previousIncome, 560);
  assert.equal(whole.label, 'دی نسبت به آذر');
});

test('open receivables are named beside the alerts, so "nothing urgent" never contradicts the badge', () => {
  const run = (debt, count, allowed = true) => {
    const ctx = vm.createContext({ fa: String, fmt: String, _teamPerm: () => allowed });
    vm.runInContext(extractFn(extraJs, '_dashboardReceivableRowHtml'), ctx);
    return ctx._dashboardReceivableRowHtml(debt, count);
  };
  assert.match(run(784, 30), /openFinanceDestination\('receivables'\)[\s\S]*طلب باز مشتریان[\s\S]*30 یادآوری پرداخت باز[\s\S]*784/);
  assert.match(run(0, 3), /3 یادآوری پرداخت باز/);
  assert.equal(run(0, 0), '');
  assert.doesNotMatch(run(784, 30, false), /<button/);
});
