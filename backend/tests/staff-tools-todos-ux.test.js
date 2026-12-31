const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const extraSource = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8').replace(/\r\n/g, '\n');
const financeSource = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8').replace(/\r\n/g, '\n');
const todosSource = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8').replace(/\r\n/g, '\n');
const cssSource = fs.readFileSync(path.join(root, 'app.css'), 'utf8').replace(/\r\n/g, '\n');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `missing ${name}`);
  let p = source.indexOf('(', start);
  let pDepth = 0;
  for (; p < source.length; p++) {
    if (source[p] === '(') pDepth++;
    else if (source[p] === ')') {
      pDepth--;
      if (pDepth === 0) break;
    }
  }
  let i = source.indexOf('{', p);
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed ${name}`);
}

test('staffRoleTagSuffix hides zero amounts instead of printing ": ۰"', () => {
  const sb = {
    _staffRolePayTotal: r => Number(r.total || 0),
    isStaffBonusRoleLabel: lbl => /پاداش/.test(lbl || ''),
    _staffRoleItemRate: (r, i) => Number(i.amount || 0),
    fmt: n => Number(n).toLocaleString('en'),
    fa: n => String(n),
  };
  vm.createContext(sb);
  vm.runInContext(extractFunction(extraSource, 'staffRoleTagSuffix'), sb);

  assert.equal(vm.runInContext("staffRoleTagSuffix({ role_label: 'منیجر', total: 0, bonus_items: [{ note: 'test', amount: 0 }] })", sb), '');
  assert.equal(vm.runInContext("staffRoleTagSuffix({ role_label: 'منیجر', total: 8000000 })", sb), ': 8,000,000');
});

test('staff page has direct pay button, collapsible paid reminders, payslip modal, and nowrap card', () => {
  assert.match(extraSource, /\+ پرسنل جدید/);
  assert.match(extraSource, /class="btn btn-primary btn-sm staff-pay-btn"/);
  assert.match(extraSource, /class="staff-paid-rem-fold"/);
  assert.match(extraSource, /async function openStaffPayslip\(monthlyId\)/);
  assert.match(extraSource, /function printStaffPayslip\(\)/);
  assert.match(extraSource, /function copyStaffPayslip\(\)/);
  assert.match(cssSource, /\.card-masked\s*\{[\s\S]*?white-space:\s*nowrap/);
});

test('finance nav fits its tabs on one row and finance tools computes live stats', () => {
  const navFn = extractFunction(appSource, '_financeNavHtml');
  assert.match(navFn, /openFinanceDestination\('overview'\)/);
  assert.match(navFn, /openFinanceDestination\('income'\)/);
  assert.match(navFn, /openFinanceDestination\('receivables'\)/);
  assert.match(navFn, /openFinanceDestination\('expense'\)/);
  assert.doesNotMatch(navFn, /openFinanceDestination\('staff'\)/);
  assert.match(navFn, /openFinanceTools\(\)/);
  assert.doesNotMatch(navFn, /openFinancialAccounts\(\)/);
  assert.match(cssSource, /\.finance-nav-main\s*\{[^}]*grid-auto-flow:\s*column;[^}]*grid-auto-columns:\s*minmax\(0,\s*1fr\)/);
  const navRules = cssSource.match(/^\s*\.finance-nav-(?:main|btn)\s*\{[^}]*\}/gm).join('\n');
  assert.match(navRules, /padding-inline:/);
  assert.doesNotMatch(navRules, /\b(?:left|right)\b/);
  assert.match(appSource, /حساب‌ها و جریان وجه/);
  assert.match(appSource, /مطالبات و تعهدات/);
  assert.match(appSource, /تحلیل و گزارش/);
  assert.match(appSource, /دوره و کنترل/);

  const sb = {
    _db: {
      financial_accounts: [
        { id: 1, name: 'ملت', opening_balance: 10000000 },
        { id: 2, name: 'صندوق', opening_balance: 2500000 },
      ],
      payments: [{ id: 1 }, { id: 2 }],
      expenses: [{ id: 1, source: 'manual' }, { id: 2, source: 'staff_payment' }],
      staff_payments: [{ id: 1 }],
      financial_budgets: [{ id: 1 }],
    },
    fa: n => String(n),
    fmt: n => Number(n).toLocaleString('en'),
    _curShort: () => 'ت',
  };
  vm.createContext(sb);
  vm.runInContext(extractFunction(appSource, '_financeToolLiveMeta'), sb);
  const meta = vm.runInContext('_financeToolLiveMeta()', sb);
  assert.match(meta['حساب‌های مالی'], /2 حساب/);
  assert.match(meta['حساب‌های مالی'], /12,500,000/);
  assert.match(meta['تراکنش‌ها'], /4 تراکنش/);
  assert.match(meta['بودجه‌بندی'], /1 بودجه فعال/);
});

test('finance nav: cheques and transactions are direct tabs, reminders and balances under Receivables, and sales have left the bar', () => {
  const sb = vm.createContext({
    currentPage: 'payments',
    _paymentsTab: 'cheques',
    canFinance: true,
    _teamCan: page => page !== 'dashboard' || sb.canFinance,
    _teamPerm: () => true,
    document: { getElementById: () => null },
    fa: String,
  });
  vm.runInContext(extractFunction(appSource, '_financeNavHtml'), sb);
  const nav = () => sb._financeNavHtml();
  assert.equal((nav().match(/<button/g) || []).length, 6);
  assert.match(nav(), /class="finance-nav-btn active"[^>]+openFinanceDestination\('cheques'\)/);
  assert.match(nav(), /openFinanceDestination\('transactions'\)/);
  assert.doesNotMatch(nav(), /openFinanceDestination\('income'\)|finance-nav-cheque-count/);
  sb._paymentsTab = 'reminders';
  assert.match(nav(), /class="finance-nav-btn active"[^>]+openFinanceDestination\('receivables'\)/);
  sb._paymentsTab = 'families';
  assert.match(nav(), /class="finance-nav-btn active"[^>]+openFinanceDestination\('receivables'\)/);
  sb.currentPage = 'transactions';
  assert.match(nav(), /class="finance-nav-btn active"[^>]+openFinanceDestination\('transactions'\)/);
  // Staff without the finance overview get a way back to sales in its place and still reach receivables.
  sb.canFinance = false;
  sb.currentPage = 'payments';
  sb._paymentsTab = 'purchases';
  assert.match(nav(), /class="finance-nav-btn active"[^>]+openFinanceDestination\('income'\)/);
  assert.match(nav(), /class="finance-nav-btn "[^>]+openFinanceDestination\('receivables'\)/);
  sb._paymentsTab = 'reminders';
  assert.match(nav(), /class="finance-nav-btn active"[^>]+openFinanceDestination\('receivables'\)/);
  assert.match(nav(), /class="finance-nav-btn "[^>]+openFinanceTools\(\)/);
});

test('standalone Cheques drops income subtabs while keeping both existing shortcuts', () => {
  const queue = extractFunction(financeSource, 'renderChequeQueue');
  assert.match(queue, /cheque-queue-results/);
  assert.match(queue, /renderChequeQueueResults\(\)/);
  assert.match(queue, /<h2 class="title">\$\{t\('چک‌ها'/);
  assert.match(queue, /مدیریت چک‌های دریافتی، پرداختی و واگذارشده/);
  assert.match(queue, /class="cheque-queue-add-actions">[\s\S]*openGeneralPaymentModal\(true\)[\s\S]*canSeeChequeSuppliers\(\)[\s\S]*openSupplierPaymentModal\(null,null,true\)/);
  assert.doesNotMatch(queue, /accountCustomerTabsHtml|reminderViewTabsHtml/);
  assert.doesNotMatch(extractFunction(financeSource, 'reminderViewTabsHtml'), /tab\('cheques',/);
  assert.match(extractFunction(appSource, 'openFinanceTools'), /openFinanceDestination\('cheques'\)/);
});

test('_tpTodoOverlapIds detects overlapping time blocks (including Persian digits) without relying on global _tpHm', () => {
  const sb = {
    _todoDurationMinutes: t => t.dur || 30,
  };
  vm.createContext(sb);
  vm.runInContext(extractFunction(todosSource, '_tpTodoOverlapIds'), sb);

  sb.items = [
    { id: 1, time: '08:00', dur: 30, done: false },
    { id: 2, time: '08:30', dur: 25, done: false }, // touches 08:30, no overlap
    { id: 3, time: '۱۲:۱۵', dur: 30, done: false }, // 12:15-12:45 overlaps #4
    { id: 4, time: '12:20', dur: 10, done: false }, // 12:20-12:30 overlaps #3
    { id: 5, time: '12:25', dur: 20, done: true },  // done -> ignored
  ];
  const ids = [...vm.runInContext('_tpTodoOverlapIds(items)', sb)].sort((a, b) => a - b);
  assert.deepEqual(ids, [3, 4]);
});

test('todo page keeps smart monthly calendar with past-week bar, collapse toggle, single add button, and routine bar', () => {
  assert.match(todosSource, /class="tp-cal-pastbar"/);
  assert.match(todosSource, /function _tpTodoCalTogglePastWeeks\(\)/);
  assert.match(todosSource, /class="tp-cal-fold-btn"/);
  assert.doesNotMatch(todosSource, /_tpTodoInlineQuickAddHtml/);
  assert.match(todosSource, /class="tp-tc-overlap"/);
  assert.match(todosSource, /class="tp-rt-bar"/);
  assert.match(todosSource, /class="tp-todo-quick-defer"/);
  assert.match(cssSource, /\.tp-cal-pastbar/);
});
