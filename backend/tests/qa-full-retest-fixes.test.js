'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rootDir = path.join(__dirname, '..', '..');
const appJs = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');
const extraJs = fs.readFileSync(path.join(rootDir, 'app-extra.js'), 'utf8');
const financeJs = fs.readFileSync(path.join(rootDir, 'app-finance.js'), 'utf8');
const suppliersJs = fs.readFileSync(path.join(rootDir, 'app-suppliers.js'), 'utf8');
const allocJs = fs.readFileSync(path.join(rootDir, 'app-allocations.js'), 'utf8');

function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `function ${name} not found`);
  let paren = 0;
  let bodyStart = -1;
  for (let i = src.indexOf('(', start); i < src.length; i++) {
    if (src[i] === '(') paren++;
    else if (src[i] === ')') {
      paren--;
      if (paren === 0) { bodyStart = src.indexOf('{', i); break; }
    }
  }
  assert.ok(bodyStart >= 0, `body for ${name} not found`);
  let depth = 0;
  for (let i = bodyStart; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

test('P1-1: _computeProfitLossReport subtracts COGS, handles returns, and avoids double-counting supplier payments', () => {
  const ctx = vm.createContext({
    DateService: {
      currentMonth: () => ({ y: 1405, m: 10 }),
      inMonth: (d, ref) => String(d || '').startsWith(`${ref.y}/${String(ref.m).padStart(2, '0')}`),
      monthNames: () => ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'],
    },
    fa: n => String(n),
    _mainCurrency: () => 'تومان',
    PL_PERIOD_OPTIONS: [['this_month', 'ماه جاری']],
  });
  vm.runInContext(allocJs, ctx);
  vm.runInContext(extractFn(extraJs, '_expensePrevMonth'), ctx);
  vm.runInContext(extractFn(extraJs, '_plInPeriod'), ctx);
  vm.runInContext(extractFn(extraJs, '_plPeriodLabel'), ctx);
  vm.runInContext(extractFn(extraJs, '_computeProfitLossReport'), ctx);

  const rep = ctx._computeProfitLossReport('this_month', {
    refMonth: { y: 1405, m: 10 },
    mainCurrency: 'تومان',
    packageTypes: [
      { id: 1, label: 'گوشی', buy_price: 22000000, price: 24500000 },
      { id: 2, label: 'کالای عادی', buy_price: 110000, price: 250000 },
    ],
    purchases: [],
    packages: [
      { id: 1, type_id: 1, start_date: '1405/10/10', quantity: 1, total_amount: 24500000, initial_cost: 0, currency: 'تومان' },
      { id: 2, type_id: 2, start_date: '1405/10/10', quantity: 2, total_amount: 500000, initial_cost: 0, currency: 'تومان' },
      { id: 3, type_id: 2, start_date: '1405/10/10', quantity: -1, total_amount: -250000, initial_cost: 0, sale_return: true, currency: 'تومان' },
    ],
    payments: [
      { id: 1, date_jalali: '1405/10/10', amount: 1500000, currency: 'تومان' },
    ],
    expenses: [
      { id: 1, date_jalali: '1405/10/10', amount: 125000, category: 'حمل‌ونقل', currency: 'تومان' },
      { id: 2, date_jalali: '1405/10/10', amount: 400000, category: 'حقوق و دستمزد', source: 'staff_payment', currency: 'تومان' },
      { id: 3, date_jalali: '1405/10/10', amount: 100000, category: 'پرداخت تأمین‌کننده', source: 'supplier_payment', currency: 'تومان' },
    ],
  });

  // Net booked sales: 24,500,000 + 500,000 - 250,000 = 24,750,000
  assert.equal(rep.bookedSales, 24750000);
  // COGS: 1 * 22,000,000 + 2 * 110,000 - 1 * 110,000 = 22,110,000
  assert.equal(rep.cogs, 22110000);
  // Gross profit: 24,750,000 - 22,110,000 = 2,640,000 (2,500,000 phone + 140,000 regular item)
  assert.equal(rep.grossProfit, 2640000);
  // Cash net profit: 1,500,000 - 625,000 = 875,000
  assert.equal(rep.cashNetProfit, 875000);
  // Accrual net profit excludes supplier cash payment (100k) to prevent double-counting COGS: 2,640,000 - 525,000 = 2,115,000
  assert.equal(rep.operatingOnlyExpenses, 525000);
  assert.equal(rep.accrualNetProfit, 2115000);
});

test('P1-2: openWalletAdjust works from global search even when allStudents is empty', () => {
  let modalTitle = '';
  let modalBody = '';
  const ctx = vm.createContext({
    allStudents: [],
    _db: { students: [{ id: 42, name: 'کارگاه', lname: 'آلفا', wallet: 150000 }] },
    _resolveStudentFinanceSummary: id => (id === 42 ? { id: 42, name: 'کارگاه', lname: 'آلفا', wallet: 150000 } : null),
    escapeHtml: s => String(s || ''),
    _curLabel: () => 'تومان',
    fmt: n => Number(n || 0).toLocaleString('en-US'),
    formatJalali: () => '1405/10/10',
    todayJalali: () => [1405, 10, 10],
    initDatePickers: () => {},
    showToast: () => {},
    openModal: (t, b) => { modalTitle = t; modalBody = b; },
  });
  vm.runInContext(extractFn(appJs, '_resolveStudentForWallet'), ctx);
  vm.runInContext(extractFn(appJs, 'openWalletAdjust'), ctx);

  ctx.openWalletAdjust(42, 1);
  assert.match(modalTitle, /افزایش موجودی کیف پول — کارگاه آلفا/);
  assert.match(modalBody, /150,000 تومان/);
});

test('P1-3: _updateReceiptAmountPreview separates current vs post-clearing balance for uncleared cheques', () => {
  const els = {
    'gp-amount': { value: '1000000' },
    'gp-amount-words': { hidden: true, textContent: '' },
    'gp-after-balance': { hidden: true, textContent: '', className: '', dataset: {} },
    'gp-currency': { value: 'تومان' },
    'gp-student': { value: '7' },
    'gp-cheque-mode': { value: 'cheque' },
    'gp-cheque-status': { value: '0' },
  };
  const ctx = vm.createContext({
    document: { getElementById: id => els[id] || null },
    _mainCurrency: () => 'تومان',
    _moneyCurrency: c => c,
    _resolveStudentFinanceSummary: () => ({ id: 7, balance: 24500000 }),
    fmt: n => Number(n || 0).toLocaleString('en-US'),
    _syncReceiptAccountWarn: () => {},
  });
  vm.runInContext(extractFn(appJs, '_isUnclearedReceiptCheque'), ctx);
  vm.runInContext(extractFn(appJs, '_updateReceiptAmountPreview'), ctx);

  ctx._updateReceiptAmountPreview('gp');
  assert.equal(els['gp-after-balance'].hidden, false);
  assert.match(els['gp-after-balance'].textContent, /مانده قطعی اکنون: 24,500,000 تومان بدهی/);
  assert.match(els['gp-after-balance'].textContent, /مانده پس از وصول چک: 23,500,000 تومان بدهی/);

  // Switching cheque status to cleared (1) switches to immediate new balance
  els['gp-cheque-status'].value = '1';
  ctx._updateReceiptAmountPreview('gp');
  assert.match(els['gp-after-balance'].textContent, /مانده جدید پس از این دریافت: 23,500,000 تومان بدهی/);
});

test('P2 & P3: session followup in CRM, staff net balance, supplier last purchase fallback, backup date, and clean aria-labels', () => {
  // 1. P2-4: customerNextFollowup falls back to open session followup
  const crmCtx = vm.createContext({
    CONTACT_TYPES: { call: 'تماس' },
    FOLLOWUP_FILTERS: { today: 'امروز', overdue: 'عقب‌افتاده', future: 'آینده' },
    DateService: { disp: d => d },
    _jalaliToday: () => 14051010,
    _jalaliKey: d => {
      const m = String(d || '').match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/);
      return m ? Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]) : 0;
    },
    _db: {
      sessions: [{ id: 1, student_id: 9, followups: [{ id: 1, text: 'QA پیگیری مانده', due_date_jalali: '1405/10/12', done: false }] }],
    },
  });
  vm.runInContext(extractFn(appJs, 'followupBucket'), crmCtx);
  vm.runInContext(extractFn(appJs, '_customerOpenSessionFollowups'), crmCtx);
  vm.runInContext(extractFn(appJs, 'customerNextFollowup'), crmCtx);
  const nextText = crmCtx.customerNextFollowup({ id: 9, next_activity_date: '' });
  assert.match(nextText, /اقدام جلسه/);
  assert.match(nextText, /1405\/10\/12/);
  assert.match(nextText, /QA پیگیری مانده/);

  // 2. P2-6: _pricePlan falls back to _lastPurchasePrices when pt.buy_price is 0
  const supCtx = vm.createContext({
    _priceAmount: p => Number(p) || 0,
    _priceName: s => String(s || '').trim(),
    _priceSku: s => String(s || '').trim(),
    _lastPurchasePrices: () => new Map([['10', { price: 110000 }]]),
    _svcImportUnit: u => ({ unit: 'count', unit_label: u }),
  });
  vm.runInContext(extractFn(suppliersJs, '_pricePlan'), supCtx);
  const plan = supCtx._pricePlan(
    { name: 'کالای عادی', sku: 'A1', price: '120000' },
    { id: 10, label: 'کالای عادی', sku: 'A1', buy_price: 0, price: 250000, supplier_id: 1 },
    { kind: 'buy', currency: 'تومان', account: 'تومان', supplier: 1, auto: 'profit', profit: 30, round: 1000 }
  );
  assert.equal(plan.oldBuy, 110000);
  assert.equal(plan.oldBuySource, 'آخرین خرید');
  assert.equal(plan.buy, 120000);
  assert.equal(plan.sale, 156000);

  // 3. P3-7: _recordBackupTime updates #last-backup-val immediately
  const backupEl = { textContent: 'هنوز گرفته نشده' };
  const bkCtx = vm.createContext({
    localStorage: { setItem: () => {} },
    document: { getElementById: id => (id === 'last-backup-val' ? backupEl : null) },
    _fmtBackupTime: () => '۱۰ دی، ۱۷:۴۶',
    META: { lastBackupAt: 0 },
    window: { api: { meta: { update: () => {} } } },
  });
  vm.runInContext(extractFn(appJs, '_recordBackupTime'), bkCtx);
  bkCtx._recordBackupTime(1798720000000);
  assert.equal(backupEl.textContent, '۱۰ دی، ۱۷:۴۶');

  // 4. P3-8: row menu aria-labels never contain "undefined"
  const finCtx = vm.createContext({
    escapeHtml: s => String(s || ''),
    _teamCanWriteOwnerStudents: () => false,
    _moduleEnabled: () => false,
    _receiptAllocationCandidates: () => [],
    _mainCurrency: () => 'تومان',
  });
  vm.runInContext(extractFn(financeJs, '_purchaseHistoryRowMenuHtml'), finCtx);
  vm.runInContext(extractFn(financeJs, '_paymentHistoryRowMenuHtml'), finCtx);
  const saleHtml = finCtx._purchaseHistoryRowMenuHtml({ id: 1, name: undefined, lname: undefined });
  const payHtml = finCtx._paymentHistoryRowMenuHtml({ id: 2, name: undefined, lname: undefined });
  assert.ok(!saleHtml.includes('undefined'), 'sale menu aria-label must not contain undefined');
  assert.ok(!payHtml.includes('undefined'), 'payment menu aria-label must not contain undefined');
});

test('Live sync auto-refreshes an open read-only student detail modal without interrupting form inputs', () => {
  const reopened = [];
  const modalBox = { scrollTop: 120 };
  const overlay = { querySelector: () => modalBox };
  const ctx = vm.createContext({
    window: { _openStudentDetailId: 55, _mobileKeyboardOpen: false },
    document: {
      querySelector: sel => (sel === '.modal-overlay.open.stu-detail-modal' ? overlay : null),
      activeElement: { tagName: 'BODY', isContentEditable: false },
    },
    requestAnimationFrame: fn => fn(),
    openStudentDetail: id => { reopened.push(id); return Promise.resolve(); },
  });
  vm.runInContext(extractFn(appJs, '_refreshOpenStudentDetailIfVisible'), ctx);

  // Should refresh when read-only student detail modal is open
  assert.equal(ctx._refreshOpenStudentDetailIfVisible(), true);
  assert.deepEqual(reopened, [55]);

  // Should NOT refresh if user is typing in an input
  ctx.document.activeElement = { tagName: 'INPUT', isContentEditable: false };
  assert.equal(ctx._refreshOpenStudentDetailIfVisible(), false);
  assert.deepEqual(reopened, [55]);
});
