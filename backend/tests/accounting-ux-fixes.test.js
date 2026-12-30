const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const financeSource = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8').replace(/\r\n/g, '\n');
const extraSource = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8').replace(/\r\n/g, '\n');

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

test('customer receipt modals use clear receipt terminology and concise button labels', () => {
  assert.match(financeSource, /openModal\(chequeOnly \? 'چک دریافتی' : 'دریافت جدید'/);
  assert.match(financeSource, /label: chequeOnly \? 'ثبت چک' : 'ثبت دریافت'/);
  assert.match(financeSource, /openModal\(`✏️ ویرایش دریافت — /);
  assert.match(financeSource, /showToast\('دریافت ثبت شد ✓'/);
  assert.doesNotMatch(financeSource, /افزودن پرداختی/);
  assert.doesNotMatch(financeSource, /label:\s*'ثبت پرداخت'/);

  assert.match(appSource, /openModal\(`دریافت — /);
  assert.match(appSource, /\{ label: 'ثبت دریافت', cls: 'btn-primary', action: `savePayment\(\$\{studentId\}\)` \}/);
});

test('_pickDefaultFinancialAccountId matches method type and currency safely', () => {
  const sb = {
    _db: {
      financial_accounts: [
        { id: 1, name: 'صندوق فروشگاه', type: 'cash', currency: 'تومان' },
        { id: 2, name: 'ملت اصلی', type: 'bank', currency: 'تومان' },
        { id: 3, name: 'کارت‌خوان پیشخوان', type: 'pos', currency: 'تومان' },
        { id: 4, name: 'کیف پول', type: 'wallet', currency: 'تومان' },
        { id: 5, name: 'حساب دلاری', type: 'bank', currency: 'دلار' },
      ],
    },
    _mainCurrency: () => 'تومان',
  };
  vm.createContext(sb);
  vm.runInContext(extractFunction(appSource, '_pickDefaultFinancialAccountId'), sb);

  assert.equal(vm.runInContext("_pickDefaultFinancialAccountId('نقدی', 'تومان')", sb), '1');
  assert.equal(vm.runInContext("_pickDefaultFinancialAccountId('کارت', 'تومان')", sb), '3');
  assert.equal(vm.runInContext("_pickDefaultFinancialAccountId('کارت‌خوان', 'تومان')", sb), '3');
  assert.equal(vm.runInContext("_pickDefaultFinancialAccountId('انتقال', 'تومان')", sb), '2');
  assert.equal(vm.runInContext("_pickDefaultFinancialAccountId('چک', 'تومان')", sb), '2');
  assert.equal(vm.runInContext("_pickDefaultFinancialAccountId('کیف پول', 'تومان')", sb), '4');
  assert.equal(vm.runInContext("_pickDefaultFinancialAccountId('', 'تومان')", sb), '2');
  assert.equal(vm.runInContext("_pickDefaultFinancialAccountId('نقدی', 'دلار')", sb), '5');
  assert.equal(vm.runInContext("_pickDefaultFinancialAccountId('نقدی', 'یورو')", sb), '');

  // کارت‌به‌کارت: اول بانک هم‌ارز، و فقط اگر بانکی نبود کارت‌خوان
  const pick = method => { sb.method = method; return vm.runInContext("_pickDefaultFinancialAccountId(method, 'تومان')", sb); };
  const spellings = ['کارت‌به‌کارت', 'کارت به کارت', 'کارت‌ به ‌کارت', 'card to card'];
  assert.deepEqual(spellings.map(pick), ['2', '2', '2', '2']);
  sb._db.financial_accounts = sb._db.financial_accounts.filter(row => row.id !== 2); // فقط بانک دلاری مانده
  assert.deepEqual(spellings.map(pick), ['3', '3', '3', '3']);
  assert.equal(pick('کارت‌خوان'), '3');

  sb._db.financial_accounts = [];
  assert.equal(vm.runInContext("_pickDefaultFinancialAccountId('نقدی', 'تومان')", sb), '');
});

test('_syncAccountUnlinkedWarn only warns when accounts exist, amount applies, and none is linked', () => {
  const sb = { _db: { financial_accounts: [{ id: 1, name: 'ملت', type: 'bank' }] } };
  vm.createContext(sb);
  vm.runInContext(extractFunction(appSource, '_syncAccountUnlinkedWarn'), sb);

  const warn = { hidden: true, textContent: '' };
  sb.warn = warn;

  // Empty selection with positive amount -> warn
  sb.sel = { value: '' };
  vm.runInContext('_syncAccountUnlinkedWarn(sel, warn, { requirePositiveAmount: true, amount: 500000 })', sb);
  assert.equal(warn.hidden, false);
  assert.match(warn.textContent, /حساب مالی انتخاب نشده/);

  // Zero initial payment on credit invoice -> hidden
  vm.runInContext('_syncAccountUnlinkedWarn(sel, warn, { requirePositiveAmount: true, amount: 0 })', sb);
  assert.equal(warn.hidden, true);

  // Linked account -> hidden
  sb.sel = { value: '1' };
  vm.runInContext('_syncAccountUnlinkedWarn(sel, warn, { requirePositiveAmount: true, amount: 500000 })', sb);
  assert.equal(warn.hidden, true);

  // Uncleared cheque skipped -> hidden
  sb.sel = { value: '' };
  vm.runInContext('_syncAccountUnlinkedWarn(sel, warn, { skip: true })', sb);
  assert.equal(warn.hidden, true);

  // No financial accounts configured -> hidden
  sb._db.financial_accounts = [];
  vm.runInContext('_syncAccountUnlinkedWarn(sel, warn, {})', sb);
  assert.equal(warn.hidden, true);
});

test('_staffSummary computes current-month paid amount and zeroes remaining for ended staff', () => {
  const sb = {
    _db: {
      staff_roles: [{ id: 1, label: 'منیجر' }],
      staff_payments: [
        { id: 1, staff_id: 10, amount: 21000000, date_jalali: '1405/09/04' },
        { id: 2, staff_id: 10, amount: 15000000, date_jalali: '1405/08/10' },
        { id: 3, staff_id: 12, amount: 20000000, date_jalali: '1405/08/15' },
      ],
      staff_adjustments: [
        { id: 1, staff_id: 10, amount: 1000000, type: 'bonus', date_jalali: '1405/09/10' },
      ],
      staff_reminders: [],
    },
    _todayJalali: () => [1405, 9, 28],
    DateService: {
      currentMonth: () => ({ y: 1405, m: 9 }),
      inMonth: (d, cm) => String(d || '').startsWith(`${cm.y}/${String(cm.m).padStart(2, '0')}/`),
    },
    _staffRolePayTotal: () => 0,
    _staffCountsMissing: () => false,
    _staffMonthPaid: (id) => id === 10,
    _staffRemainingThisMonth: (id, expected, paid) => (paid ? 0 : expected),
    _jalaliKey: () => 0,
    _daysUntil: () => 5,
  };
  vm.createContext(sb);
  vm.runInContext(extractFunction(appSource, '_staffSummary'), sb);

  const activePaid = vm.runInContext('_staffSummary({ id: 10, name: "هستی", salary: 0, roles: [{ role_id: 1 }], is_active: true })', sb);
  assert.equal(activePaid.paidThisMonthAmount, 21000000);
  assert.equal(activePaid.adjThisMonth, 1000000);
  assert.equal(activePaid.remainingThisMonth, 0);

  const activeUnpaid = vm.runInContext('_staffSummary({ id: 11, name: "امیر", salary: 1330000, roles: [], is_active: true })', sb);
  assert.equal(activeUnpaid.paidThisMonthAmount, 0);
  assert.equal(activeUnpaid.remainingThisMonth, 1330000);

  const endedStaff = vm.runInContext('_staffSummary({ id: 12, name: "مهدی", salary: 20000000, roles: [], is_active: false })', sb);
  assert.equal(endedStaff.paidThisMonthAmount, 0);
  assert.equal(endedStaff.remainingThisMonth, 0);
  assert.equal(endedStaff.totalPaid, 20000000);
});

test('staff dashboard counts active staff only and renderStaff separates active and ended tabs with one salary column', () => {
  assert.match(appSource, /const activeStaff=_db\.staff\.filter\(s=>s\.is_active!==false&&s\.is_active!==0\)\.length;/);
  assert.match(appSource, /return _P\(\{totalStaff:activeStaff,activeStaff,endedStaff/);
  assert.match(extraSource, /function setStaffListFilter\(mode\)/);
  assert.match(extraSource, /class="staff-status-tabs"/);
  // ۱۴۰۵/۱۰/۰۱: به خواست مدیر فهرست خلوت شد؛ پرداختی و مانده در یک ستون‌اند
  assert.match(extraSource, /<th>نام<\/th><th>حقوق \$\{curMonthName\}<\/th><th>سررسید<\/th><th>عملیات<\/th>/);
  assert.match(extraSource, /پرسنل و اعضای فعال/);
});
