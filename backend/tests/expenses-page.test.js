const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const extraSource = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8').replace(/\r\n/g, '\n');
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

test('expenses is wired as a first-class full finance page in app.js', () => {
  assert.match(appSource, /'renderExpenses'/);
  assert.match(appSource, /expenses:\s*\['expenses',\s*'expense_reminders'/);
  assert.match(appSource, /const _SAFE_RESTORE_PAGES = \[[^\]]*'expenses'/);
  assert.match(appSource, /if \(page === 'expenses' && \(permissions\.includes\('dashboard'\) \|\| permissions\.includes\('payments'\)\)\) return true;/);
  assert.match(appSource, /if \(page === 'transactions' \|\| page === 'expenses' \|\| page === 'reports'\) return 'dashboard';/);
  assert.match(appSource, /else if \(currentPage === 'expenses'\) await renderExpenses\(\);/);
  assert.match(appSource, /return \['dashboard','payments','transactions','expenses','reports'\]\.includes\(page\);/);
  assert.match(appSource, /if\(destination==='expense'\)\{currentPage='expenses';\}/);
});

test('_expenseStaffName resolves staff member name for auto payroll expenses', () => {
  const sb = {};
  vm.createContext(sb);
  vm.runInContext(extractFunction(extraSource, '_expenseStaffName'), sb);
  sb.staffPayById = new Map([['101', { id: 101, staff_id: 5 }]]);
  sb.staffById = new Map([['5', { id: 5, name: 'هستی', lname: 'صفری' }]]);

  assert.equal(vm.runInContext("_expenseStaffName({ source: 'staff_payment', staff_payment_id: 101 }, staffPayById, staffById)", sb), 'هستی صفری');
  assert.equal(vm.runInContext("_expenseStaffName({ source: 'manual', staff_payment_id: 101 }, staffPayById, staffById)", sb), '');
  assert.equal(vm.runInContext("_expenseStaffName({ source: 'staff_payment', staff_payment_id: 999 }, staffPayById, staffById)", sb), '');
});

test('_expenseInPeriod filters periods including Farvardin to Esfand year wrap', () => {
  const sb = {
    DateService: {
      currentMonth: () => ({ y: 1405, m: 1 }),
      inMonth: (d, ym) => String(d || '').startsWith(`${ym.y}/${String(ym.m).padStart(2, '0')}/`),
      monthOf: (d) => {
        const m = String(d || '').match(/^(\d{4})\/(\d{1,2})\//);
        return m ? { y: Number(m[1]), m: Number(m[2]) } : null;
      },
    },
  };
  vm.createContext(sb);
  vm.runInContext(extractFunction(extraSource, '_expensePrevMonth') + '\n' + extractFunction(extraSource, '_expenseInPeriod'), sb);

  assert.equal(vm.runInContext("_expenseInPeriod('1405/01/15', 'this_month')", sb), true);
  assert.equal(vm.runInContext("_expenseInPeriod('1404/12/20', 'prev_month')", sb), true);
  assert.equal(vm.runInContext("_expenseInPeriod('1404/11/10', 'last_3m')", sb), true);
  assert.equal(vm.runInContext("_expenseInPeriod('1404/10/10', 'last_3m')", sb), false);
  assert.equal(vm.runInContext("_expenseInPeriod('1405/06/01', 'this_year')", sb), true);
  assert.equal(vm.runInContext("_expenseInPeriod('1404/12/29', 'this_year')", sb), false);
  assert.equal(vm.runInContext("_expenseInPeriod('1402/01/01', 'all')", sb), true);
});

test('_expenseFilteredRows filters by hidePayroll, category, account, period, and staff/description search', () => {
  const sb = {
    _db: {
      expenses: [
        { id: 1, amount: 21000000, date_jalali: '1405/09/04', category: 'حقوق و دستمزد', description: 'حقوق آذر ۱۴۰۵', source: 'staff_payment', staff_payment_id: 50, account_id: 1 },
        { id: 2, amount: 5000000, date_jalali: '1405/09/10', category: 'اجاره', description: 'اجاره دفتر', source: 'manual', account_id: 2 },
        { id: 3, amount: 800000, date_jalali: '1405/08/15', category: 'تبلیغات', description: 'تبلیغ اینستاگرام', source: 'manual', account_id: null },
      ],
      financial_accounts: [
        { id: 1, name: 'بانک ملت' },
        { id: 2, name: 'بانک سامان' },
      ],
      staff: [{ id: 10, name: 'هستی', lname: 'صفری' }],
      staff_payments: [{ id: 50, staff_id: 10 }],
    },
    _jalaliKey: d => Number(String(d || '').replace(/\//g, '')) || 0,
    DateService: {
      currentMonth: () => ({ y: 1405, m: 9 }),
      inMonth: (d, ym) => String(d || '').startsWith(`${ym.y}/${String(ym.m).padStart(2, '0')}/`),
      monthOf: d => { const m = String(d || '').match(/^(\d{4})\/(\d{1,2})\//); return m ? { y: Number(m[1]), m: Number(m[2]) } : null; },
    },
  };
  vm.createContext(sb);
  vm.runInContext(
    extractFunction(extraSource, '_expensePrevMonth') + '\n' +
    extractFunction(extraSource, '_expenseInPeriod') + '\n' +
    extractFunction(extraSource, '_expenseStaffName') + '\n' +
    extractFunction(extraSource, '_expenseFilteredRows'),
    sb
  );

  // Hide payroll leaves only operational expenses
  assert.deepEqual(
    vm.runInContext("_expenseFilteredRows({ period:'all', category:'all', account:'all', hidePayroll:true, query:'' }).map(r => r.e.id)", sb),
    [2, 3]
  );

  // Search by resolved staff name finds payroll expense even when description lacks name
  assert.deepEqual(
    vm.runInContext("_expenseFilteredRows({ period:'all', category:'all', account:'all', hidePayroll:false, query:'هستی' }).map(r => r.e.id)", sb),
    [1]
  );

  // Filter unlinked accounts (__none__)
  assert.deepEqual(
    vm.runInContext("_expenseFilteredRows({ period:'all', category:'all', account:'__none__', hidePayroll:false, query:'' }).map(r => r.e.id)", sb),
    [3]
  );

  // Filter current month + category
  assert.deepEqual(
    vm.runInContext("_expenseFilteredRows({ period:'this_month', category:'اجاره', account:'all', hidePayroll:false, query:'' }).map(r => r.e.id)", sb),
    [2]
  );
});

test('openExpenseManager redirects to full page and duplicateExpense + logical CSS exist', () => {
  assert.match(extraSource, /function openExpenseManager\(\)\s*\{\s*closeModal\(\);\s*currentPage = 'expenses';/);
  assert.match(extraSource, /function duplicateExpense\(id\)/);
  assert.match(extraSource, /function downloadExpensesCsv\(\)/);
  assert.match(cssSource, /\.exp-filter-card/);
  assert.match(cssSource, /\.exp-staff-tag/);
});
