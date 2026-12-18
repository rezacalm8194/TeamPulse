'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { evaluateCustomerCreditTerms } = require('../../app-allocations');

const ROOT = path.join(__dirname, '../..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const appSource = read('app.js');

function extractFunction(source, name) {
  const match = source.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^}', 'm'));
  assert.ok(match, 'missing function: ' + name);
  return match[0];
}

function createAppVm(names, extra = {}) {
  const ctx = { ...extra };
  vm.createContext(ctx);
  vm.runInContext(read('app-allocations.js'), ctx);
  vm.runInContext(names.map(name => extractFunction(appSource, name)).join('\n'), ctx);
  return ctx;
}

test('evaluateCustomerCreditTerms classifies clean, delayed, open-balance, bounced, and empty history', () => {
  // No history -> none (do not guess)
  const none = evaluateCustomerCreditTerms({ delayDays: null, bouncedCheques: 0, openBalance: 0, hasHistory: false });
  assert.equal(none.level, 'none');
  assert.equal(none.hasHistory, false);
  assert.deepEqual(none.reasons, []);

  // Clean history (delay <= 15, no bounced, no open balance) -> free
  const freeAt15 = evaluateCustomerCreditTerms({ delayDays: 15, bouncedCheques: 0, openBalance: 0, hasHistory: true });
  assert.equal(freeAt15.level, 'free');
  assert.equal(freeAt15.minUpfrontPct, 0);
  assert.equal(freeAt15.maxDays, null);
  assert.equal(freeAt15.reasons[0].kind, 'clean');
  assert.equal(freeAt15.reasons[0].delayDays, 15);

  // Delay > 15 -> caution (max 30 days, 30% upfront)
  const delayed = evaluateCustomerCreditTerms({ delayDays: 16, bouncedCheques: 0, openBalance: 0, hasHistory: true });
  assert.equal(delayed.level, 'caution');
  assert.equal(delayed.maxDays, 30);
  assert.equal(delayed.minUpfrontPct, 30);
  assert.deepEqual(delayed.reasons, [{ kind: 'delay', days: 16 }]);

  // Open balance > 0 (even with 0 delay) -> caution
  const openBal = evaluateCustomerCreditTerms({ delayDays: 0, bouncedCheques: 0, openBalance: 2500000, hasHistory: true });
  assert.equal(openBal.level, 'caution');
  assert.equal(openBal.maxDays, 30);
  assert.equal(openBal.minUpfrontPct, 30);
  assert.deepEqual(openBal.reasons, [{ kind: 'balance', amount: 2500000 }]);

  // Both delay > 15 and open balance -> caution with both numeric reasons
  const both = evaluateCustomerCreditTerms({ delayDays: 22, bouncedCheques: 0, openBalance: 1500000, hasHistory: true });
  assert.equal(both.level, 'caution');
  assert.deepEqual(both.reasons, [
    { kind: 'delay', days: 22 },
    { kind: 'balance', amount: 1500000 },
  ]);

  // Bounced cheque -> strict (cash only or 50% upfront), takes priority over delay/balance
  const bounced = evaluateCustomerCreditTerms({ delayDays: 25, bouncedCheques: 2, openBalance: 3000000, hasHistory: true });
  assert.equal(bounced.level, 'strict');
  assert.equal(bounced.maxDays, 0);
  assert.equal(bounced.minUpfrontPct, 50);
  assert.deepEqual(bounced.reasons, [
    { kind: 'bounced', count: 2 },
    { kind: 'delay', days: 25 },
    { kind: 'balance', amount: 3000000 },
  ]);
});

test('customer profile and invoice deferred-sale box render matching advice with numeric reasons and respect permissions', () => {
  const students = [
    { id: 1, name: 'خوش‌حساب', lname: '' },
    { id: 2, name: 'بدحساب', lname: '' },
    { id: 3, name: 'چک‌برگشتی', lname: '' },
    { id: 4, name: 'تازه‌وارد', lname: '' },
  ];
  const packages = [
    { id: 10, student_id: 1, start_date: '1405/08/01', total_amount: 5000000, currency: 'تومان' },
    { id: 11, student_id: 2, start_date: '1405/08/01', total_amount: 5000000, currency: 'تومان' },
    { id: 12, student_id: 3, start_date: '1405/08/01', total_amount: 5000000, currency: 'تومان' },
  ];
  const payments = [
    // Customer 1: paid in 5 days, balance 0 -> free
    { id: 20, student_id: 1, date_jalali: '1405/08/06', amount: 5000000, currency: 'تومان' },
    // Customer 2: paid in 20 days, balance 2,000,000 -> caution
    { id: 21, student_id: 2, date_jalali: '1405/08/21', amount: 3000000, currency: 'تومان' },
    // Customer 3: 1 bounced cheque -> strict
    { id: 22, student_id: 3, date_jalali: '1405/08/05', amount: 0, currency: 'تومان', cheque: { status: 2, amount: 5000000 } },
  ];

  const makeCtx = ({ isStaff = false, perms = [], lang = 'fa' } = {}) => createAppVm([
    'enDigits', 'parseJalali', '_jalaliParse', 'div', 'mod', 'jalaliToGregorian', '_jalaliDayNum',
    '_customerMetrics', '_invoiceCustomerHistory', '_canViewFinanceMargin',
    '_customerCreditAdviceHtml', '_studentCreditTermsSectionHtml',
  ], {
    _db: { students, packages, payments },
    _isTeamGuest: () => isStaff,
    _teamPerm: key => perms.includes(key),
    _mainCurrency: () => 'تومان',
    _todayJalaliStr: () => '1405/09/20',
    _getAppLanguage: () => lang,
    _invoiceText: (fa, en) => lang === 'en' ? en : fa,
    fmt: n => String(n),
    escapeHtml: s => String(s),
    _moneyLabel: (a, c) => a + ' ' + c,
    _rowsForStudent: (col, sid) => ({ packages, payments, sessions: [] }[col] || []).filter(r => String(r.student_id) === String(sid)),
    _studentSummary: s => {
      const pkgs = packages.filter(p => p.student_id === s.id);
      const pays = payments.filter(p => p.student_id === s.id);
      const totalAmount = pkgs.reduce((a, p) => a + p.total_amount, 0);
      const totalPaid = pays.reduce((a, p) => a + p.amount, 0);
      return { ...s, packages: pkgs, totalAmount, totalPaid, balance: totalAmount - totalPaid };
    },
  });

  const owner = makeCtx();
  const s1 = owner._studentCreditTermsSectionHtml(1);
  assert.match(s1, /فروش مدت‌دار آزاد/);
  assert.match(s1, /5 روز/);

  const s2 = owner._studentCreditTermsSectionHtml(2);
  assert.match(s2, /حداکثر ۳۰ روز، پیش‌پرداخت ٪۳۰/);
  assert.match(s2, /20 روز/);
  assert.match(s2, /2000000 تومان/);

  const s3 = owner._studentCreditTermsSectionHtml(3);
  assert.match(s3, /فقط نقد یا پیش‌پرداخت ٪۵۰/);
  assert.match(s3, /1 چک برگشتی/);

  const s4 = owner._studentCreditTermsSectionHtml(4);
  assert.match(s4, /سابقه کافی نیست/);

  // English output
  const enCtx = makeCtx({ lang: 'en' });
  assert.match(enCtx._studentCreditTermsSectionHtml(1), /Deferred sale open/);
  assert.match(enCtx._studentCreditTermsSectionHtml(2), /Max 30 days, 30% upfront/);
  assert.match(enCtx._studentCreditTermsSectionHtml(3), /Cash only or 50% upfront/);

  // Staff without financial permission sees nothing in customer profile
  const nonFinStaff = makeCtx({ isStaff: true, perms: ['todolist', 'students'] });
  assert.equal(nonFinStaff._studentCreditTermsSectionHtml(3), '');

  // Staff with financial permission sees the suggestion
  const finStaff = makeCtx({ isStaff: true, perms: ['payments'] });
  assert.match(finStaff._studentCreditTermsSectionHtml(3), /فقط نقد یا پیش‌پرداخت ٪۵۰/);

  // Verify openStudentDetail and _renderInvoiceCreditCalc both wire the suggestion cleanly
  assert.match(extractFunction(appSource, 'openStudentDetail'), /_studentCreditTermsSectionHtml\(id\)/);
  assert.match(extractFunction(appSource, '_renderInvoiceCreditCalc'), /_customerCreditAdviceHtml\(hist/);
});

test('invoice deferred-sale box includes the credit advice without mutating invoice form data', () => {
  const fields = {
    'invoice-customer': { value: 'چک‌برگشتی', dataset: { selected: '3' } },
    'invoice-date': { value: '1405/09/20' },
    'invoice-due': { value: '1405/10/20' },
    'invoice-currency': { value: 'تومان' },
    'invoice-discount': { value: '0' },
    'invoice-initial': { value: '0' },
    'invoice-method': { value: 'نقدی' },
    'invoice-account': { value: '' },
    'invoice-internal': { value: '' },
    'invoice-description': { value: '' },
  };
  const lineFs = {
    querySelector: sel => ({
      '[data-invoice-line="type_id"]': { value: 'کالا', dataset: { selected: '11' } },
      '[data-invoice-line="quantity"]': { value: '1' },
      '[data-invoice-line="unit_price"]': { value: '4000000' },
      '[data-invoice-line="discount"]': { value: '0' },
    })[sel],
  };
  const creditBox = { id: 'invoice-credit-calc', isConnected: true, hidden: true, open: true, innerHTML: '' };

  const ctx = createAppVm([
    'enDigits', 'faDigits', 'parseJalali', '_jalaliParse', 'div', 'mod', 'gregorianToJalali', 'jalaliToGregorian',
    'g2dCount', 'jMonthLength', '_addDays', '_jalaliDayNum', '_invoiceDueFromDate',
    '_invoiceInteger', 'invoiceQuantityThousandths', 'invoiceLineGross', '_readInvoiceForm',
    '_financePolicy', '_fmtCreditPct', '_customerCreditAdviceHtml', '_invoiceCreditSnapshot', '_renderInvoiceCreditCalc',
  ], {
    _invoiceEditingId: 'inv-credit-advice-1',
    _invoiceSourceQuote: null,
    _invoiceCreditState: { mode: 'deferred', count: 3, intervalDays: 30 },
    _db: {
      meta: { mainCurrency: 'تومان', finance_policy: { money_cost_monthly_pct: 4 } },
      package_types: [{ id: 11, label: 'کالا', unit: 'count', unit_label: '' }],
    },
    META: { mainCurrency: 'تومان', finance_policy: { money_cost_monthly_pct: 4 } },
    _isTeamGuest: () => false,
    _mainCurrency: () => 'تومان',
    _getAppLanguage: () => 'fa',
    _invoiceText: fa => fa,
    _todayJalaliStr: () => '1405/09/20',
    formatJalali: (y, m, d) => [y, m, d].map(x => String(x).padStart(2, '0')).join('/'),
    fmt: n => String(n),
    escapeHtml: s => String(s),
    _moneyLabel: (a, c) => a + ' ' + c,
    _invoiceCustomerHistory: () => ({
      studentId: '3',
      customerName: 'چک‌برگشتی',
      delayDays: 18,
      bouncedCheques: 1,
      openBalance: 2000000,
      hasHistory: true,
    }),
    readCalendarDateField: id => fields[id]?.value || '',
    document: {
      activeElement: null,
      getElementById: id => id === 'invoice-credit-calc' ? creditBox : fields[id] || null,
      querySelectorAll: sel => sel === '#invoice-lines fieldset' ? [lineFs] : [],
    },
  });

  const before = JSON.parse(JSON.stringify(ctx._readInvoiceForm()));
  ctx._renderInvoiceCreditCalc();
  const after = JSON.parse(JSON.stringify(ctx._readInvoiceForm()));

  assert.deepEqual(after, before);
  assert.equal(creditBox.hidden, false);
  assert.match(creditBox.innerHTML, /فقط نقد یا پیش‌پرداخت ٪۵۰/);
  assert.match(creditBox.innerHTML, /1 چک برگشتی/);
});