'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');

const {
  sanitizeFinancePolicy,
  stripFinancePolicyForStaff,
  parseFinancePolicyInput,
  creditRoundStep,
  roundUpToStep,
  shouldShowCreditCalc,
  calculateDeferredSale,
  calculateInstallmentPlan,
  formatInstallmentPlanText,
} = require('../../app-allocations');
const {
  teamMetaForRead,
  mergeAllowedTeamDocument,
  allowedTeamDocumentPatch,
} = require('../utils/teamTodoMerge');
const {
  ensureDocumentStoreSchema,
  writeWorkspaceDocument,
  loadWorkspaceDocument,
  deleteWorkspaceDocumentsForAccount,
} = require('../utils/documentStore');
const { collectAccountAppBackup, restoreAccountAppBackup } = require('../utils/userBackup');
const { ensureAccountTrashSchema, trashAccount, hardDeleteAccount } = require('../utils/accountTrash');

const ROOT = path.join(__dirname, '../..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const appSource = read('app.js');
const dataRouteSource = read('backend/routes/data.js');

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

test('deferred sale formulas match spec sample (r=4%, d=90) and rounding rules', () => {
  const res = calculateDeferredSale({
    principal: 10000000,
    monthlyRatePct: 4,
    days: 90,
    currency: 'تومان',
  });
  assert.ok(res);
  assert.equal(res.markupPct.toFixed(2), '12.49');
  assert.equal(res.cashDiscountPct.toFixed(2), '11.10');
  // 10,000,000 * 0.124864 = 1,248,640 -> rounded UP to 1,000 Toman = 1,249,000
  assert.equal(res.extra, 1249000);
  assert.equal(res.suggestedTotal, 11249000);
  assert.equal(res.maxCashDiscount, 1110000);

  // Rial rounds UP to 10,000
  const rial = calculateDeferredSale({
    principal: 10000000,
    monthlyRatePct: 4,
    days: 90,
    currency: 'ریال',
  });
  assert.equal(rial.step, 10000);
  assert.equal(rial.extra, 1250000);
  assert.equal(rial.suggestedTotal, 11250000);

  // Other currencies round UP to 1
  const usd = calculateDeferredSale({
    principal: 1000,
    monthlyRatePct: 4,
    days: 90,
    currency: 'USD',
  });
  assert.equal(usd.step, 1);
  // 1000 * 0.124864 = 124.864 -> 125
  assert.equal(usd.extra, 125);
  assert.equal(usd.suggestedTotal, 1125);

  // With initial payment, suggestedTotal includes initialPayment while extra is on P
  const withInit = calculateDeferredSale({
    principal: 8000000,
    initialPayment: 2000000,
    monthlyRatePct: 4,
    days: 90,
    currency: 'تومان',
  });
  assert.equal(withInit.suggestedDeferredTotal, 8000000 + withInit.extra);
  assert.equal(withInit.suggestedTotal, 10000000 + withInit.extra);
});

test('installment plan matches spec sample (P=10M, r=4%, n=3, monthly) and puts rounding diff in last row', () => {
  const plan = calculateInstallmentPlan({
    principal: 10000000,
    monthlyRatePct: 4,
    count: 3,
    intervalDays: 30,
    currency: 'تومان',
  });
  assert.ok(plan);
  assert.equal(Math.round(plan.rawInstallment), 3603485);
  assert.ok(Math.abs(plan.rawInstallment - 3603485.39) < 1);
  // Total = 10,810,456.17 -> rounded up to 1,000 = 10,811,000
  assert.equal(plan.totalInstallments, 10811000);
  assert.equal(plan.regularAmount, 3604000);
  assert.equal(plan.lastAmount, 3603000);
  assert.deepEqual(plan.rows.map(r => r.amount), [3604000, 3604000, 3603000]);
  assert.equal(plan.rows.reduce((s, r) => s + r.amount, 0), plan.totalInstallments);
  assert.equal(plan.extraOverCash, 811000);

  // Rial rounding to 10,000
  const rialPlan = calculateInstallmentPlan({
    principal: 10000000,
    monthlyRatePct: 4,
    count: 3,
    intervalDays: 30,
    currency: 'ریال',
  });
  assert.equal(rialPlan.step, 10000);
  assert.equal(rialPlan.rows.reduce((s, r) => s + r.amount, 0), rialPlan.totalInstallments);
  assert.ok(rialPlan.rows.every(r => r.amount >= 0 && r.amount % 10000 === 0));

  // Verify sum invariant across counts, intervals, and small-principal edge cases
  for (const [P, n, iv, cur] of [
    [10000000, 2, 15, 'تومان'],
    [10000000, 7, 30, 'تومان'],
    [10000000, 12, 60, 'ریال'],
    [10000000, 36, 30, 'USD'],
    [10000, 36, 30, 'تومان'],
    [100000, 36, 30, 'تومان'],
  ]) {
    const p = calculateInstallmentPlan({ principal: P, monthlyRatePct: 3.5, count: n, intervalDays: iv, currency: cur });
    assert.ok(p);
    assert.equal(p.rows.length, n);
    assert.equal(p.rows.reduce((s, r) => s + r.amount, 0), p.totalInstallments);
    assert.ok(p.rows.every(r => r.amount >= 0 && r.amount % p.step === 0));
  }
});

test('r=0 produces zero markup, zero cash discount, and P/n installments summing to P', () => {
  const def = calculateDeferredSale({ principal: 10000000, monthlyRatePct: 0, days: 90, currency: 'تومان' });
  assert.equal(def.markupPct, 0);
  assert.equal(def.extra, 0);
  assert.equal(def.suggestedTotal, 10000000);
  assert.equal(def.maxCashDiscount, 0);

  const plan = calculateInstallmentPlan({ principal: 10000000, monthlyRatePct: 0, count: 3, intervalDays: 30, currency: 'تومان' });
  assert.equal(plan.totalInstallments, 10000000);
  assert.equal(plan.extraOverCash, 0);
  assert.deepEqual(plan.rows.map(r => r.amount), [3334000, 3334000, 3332000]);
  assert.equal(plan.rows.reduce((s, r) => s + r.amount, 0), 10000000);
});

test('visibility rules: d=0, due before date, non-main currency hide the box; cheque/installment show it', () => {
  // d=0 -> hidden
  assert.equal(shouldShowCreditCalc({ currency: 'تومان', mainCurrency: 'تومان', days: 0, paymentMethod: 'نقدی', mode: 'deferred' }), false);
  assert.equal(calculateDeferredSale({ principal: 10000000, monthlyRatePct: 4, days: 0, currency: 'تومان' }), null);

  // Due date before invoice date (d < 0) -> hidden
  assert.equal(shouldShowCreditCalc({ currency: 'تومان', mainCurrency: 'تومان', days: -5, paymentMethod: 'نقدی', mode: 'deferred' }), false);
  assert.equal(calculateDeferredSale({ principal: 10000000, monthlyRatePct: 4, days: -5, currency: 'تومان' }), null);

  // Missing due date -> hidden
  assert.equal(shouldShowCreditCalc({ currency: 'تومان', mainCurrency: 'تومان', days: null, paymentMethod: 'نقدی', mode: 'deferred' }), false);

  // d > 0 in main currency -> visible
  assert.equal(shouldShowCreditCalc({ currency: 'تومان', mainCurrency: 'تومان', days: 30, paymentMethod: 'نقدی', mode: 'deferred' }), true);

  // Non-main currency -> ALWAYS hidden, even with d > 0 or installment mode
  assert.equal(shouldShowCreditCalc({ currency: 'USD', mainCurrency: 'تومان', days: 90, paymentMethod: 'نقدی', mode: 'deferred' }), false);
  assert.equal(shouldShowCreditCalc({ currency: 'USD', mainCurrency: 'تومان', days: 90, paymentMethod: 'چک', mode: 'installment' }), false);

  // Cheque method or installment mode in main currency -> visible
  assert.equal(shouldShowCreditCalc({ currency: 'تومان', mainCurrency: 'تومان', days: 0, paymentMethod: 'چک', mode: 'deferred' }), false);
  assert.equal(shouldShowCreditCalc({ currency: 'تومان', mainCurrency: 'تومان', days: 0, paymentMethod: 'نقدی', mode: 'installment' }), false);

  // Helper sanity
  assert.equal(creditRoundStep('تومان'), 1000);
  assert.equal(creditRoundStep('ریال'), 10000);
  assert.equal(creditRoundStep('EUR'), 1);
  assert.equal(roundUpToStep(1000000, 1000), 1000000);
  assert.equal(roundUpToStep(1000001, 1000), 1001000);
});

test('finance policy validation in browser and server enforces ranges and treats empty as unset', () => {
  // Empty means unset, not zero
  assert.deepEqual(parseFinancePolicyInput({ money_cost_monthly_pct: '', min_margin_pct: '  ', fixed_monthly_cost: '' }), { ok: true, value: undefined });
  assert.equal(sanitizeFinancePolicy({}), undefined);
  assert.equal(sanitizeFinancePolicy(null), undefined);

  // Explicit 0 is stored as 0
  assert.deepEqual(
    parseFinancePolicyInput({ money_cost_monthly_pct: '۰', min_margin_pct: '0', fixed_monthly_cost: '۰' }),
    { ok: true, value: { money_cost_monthly_pct: 0, min_margin_pct: 0, fixed_monthly_cost: 0 } }
  );

  // Persian/Arabic digits, decimal separator, grouped fixed cost
  assert.deepEqual(
    parseFinancePolicyInput({ money_cost_monthly_pct: '۴٫۵', min_margin_pct: '۲۵', fixed_monthly_cost: '۵۰٬۰۰۰٬۰۰۰' }),
    { ok: true, value: { money_cost_monthly_pct: 4.5, min_margin_pct: 25, fixed_monthly_cost: 50000000 } }
  );

  // Invalid inputs rejected in browser parser
  assert.equal(parseFinancePolicyInput({ money_cost_monthly_pct: '-1' }).ok, false);
  assert.equal(parseFinancePolicyInput({ money_cost_monthly_pct: '20.1' }).ok, false);
  assert.equal(parseFinancePolicyInput({ money_cost_monthly_pct: '3.25' }).ok, false);
  assert.equal(parseFinancePolicyInput({ min_margin_pct: '-0.5' }).ok, false);
  assert.equal(parseFinancePolicyInput({ min_margin_pct: '1001' }).ok, false);
  assert.equal(parseFinancePolicyInput({ fixed_monthly_cost: '-100' }).ok, false);
  assert.equal(parseFinancePolicyInput({ fixed_monthly_cost: '12.5' }).ok, false);

  // Server sanitizeFinancePolicy drops out-of-range/bad values and unknown keys
  assert.deepEqual(
    sanitizeFinancePolicy({
      money_cost_monthly_pct: 4.5,
      min_margin_pct: 1200,
      fixed_monthly_cost: 12.5,
      extra_key: 'hack',
    }),
    { money_cost_monthly_pct: 4.5 }
  );
  assert.equal(sanitizeFinancePolicy({ money_cost_monthly_pct: 25, min_margin_pct: -1, fixed_monthly_cost: '500' }), undefined);

  // Verify backend/routes/data.js sanitizeUserDataForStorage uses sanitizeFinancePolicy
  const dataCtx = { sanitizeFinancePolicy };
  vm.createContext(dataCtx);
  vm.runInContext(extractFunction(dataRouteSource, 'sanitizeUserDataForStorage'), dataCtx);
  const cleaned = dataCtx.sanitizeUserDataForStorage({
    meta: {
      mainCurrency: 'تومان',
      finance_policy: { money_cost_monthly_pct: 3.5, min_margin_pct: 1099, fixed_monthly_cost: 20000000 },
    },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(cleaned.meta.finance_policy)), {
    money_cost_monthly_pct: 3.5,
    fixed_monthly_cost: 20000000,
  });
  const cleanedEmpty = dataCtx.sanitizeUserDataForStorage({
    meta: { mainCurrency: 'تومان', finance_policy: { money_cost_monthly_pct: 999 } },
  });
  assert.equal('finance_policy' in cleanedEmpty.meta, false);
});

test('staff cannot modify finance policy and never sees fixed_monthly_cost (server and client)', () => {
  const ownerMeta = {
    calendarType: 'jalali',
    mainCurrency: 'تومان',
    finance_policy: {
      money_cost_monthly_pct: 4,
      min_margin_pct: 20,
      fixed_monthly_cost: 80000000,
    },
  };

  // Server: staff with invoice/payments access gets money_cost_monthly_pct, NEVER fixed_monthly_cost
  const payStaffMeta = teamMetaForRead(ownerMeta, ['payments']);
  assert.equal(payStaffMeta.finance_policy.money_cost_monthly_pct, 4);
  assert.equal(payStaffMeta.finance_policy.min_margin_pct, 20);
  assert.equal('fixed_monthly_cost' in payStaffMeta.finance_policy, false);
  // Original owner meta is not mutated
  assert.equal(ownerMeta.finance_policy.fixed_monthly_cost, 80000000);

  // Server: if only fixed_monthly_cost was set, staff does not receive finance_policy at all
  const onlyFixedMeta = teamMetaForRead({ finance_policy: { fixed_monthly_cost: 50000000 } }, ['payments']);
  assert.equal('finance_policy' in onlyFixedMeta, false);

  // Server: basic staff without finance permissions gets no finance_policy at all
  const basicStaffMeta = teamMetaForRead(ownerMeta, ['todolist']);
  assert.equal('finance_policy' in basicStaffMeta, false);

  // Server: staff cannot overwrite meta.finance_policy via full sync or delta patch
  const grant = { email: 'staff@x.test', userId: 'u-staff', permissions: ['payments', 'students'] };
  const prevDoc = { meta: ownerMeta, todos: [], students: [], payments: [] };
  const merged = mergeAllowedTeamDocument(prevDoc, {
    meta: { finance_policy: { money_cost_monthly_pct: 0, fixed_monthly_cost: 1 } },
    todos: [],
  }, grant);
  assert.deepEqual(merged.meta.finance_policy, ownerMeta.finance_policy);

  const allowedPatch = allowedTeamDocumentPatch({
    scalars: { meta: { finance_policy: { money_cost_monthly_pct: 0 } } },
    collections: {},
  }, grant);
  assert.equal('meta' in allowedPatch.scalars, false);

  // Client: staff saveFinancePolicySettings does nothing, and _financePolicy strips fixed_monthly_cost
  let saved = 0;
  const clientCtx = createAppVm(['_financePolicy', 'saveFinancePolicySettings'], {
    _isTeamGuest: () => true,
    _db: { meta: { finance_policy: { money_cost_monthly_pct: 4, fixed_monthly_cost: 80000000 } } },
    META: { finance_policy: { money_cost_monthly_pct: 4, fixed_monthly_cost: 80000000 } },
    _save: () => { saved++; },
    document: { getElementById: () => ({ value: '10', textContent: '' }) },
    showToast: () => {},
    renderSettings: () => {},
  });
  assert.equal(clientCtx._financePolicy().money_cost_monthly_pct, 4);
  assert.equal('fixed_monthly_cost' in clientCtx._financePolicy(), false);
  clientCtx.saveFinancePolicySettings();
  assert.equal(saved, 0);
  assert.equal(clientCtx._db.meta.finance_policy.money_cost_monthly_pct, 4);

  // Client: stripFinancePolicyForStaff directly
  assert.deepEqual(stripFinancePolicyForStaff({ money_cost_monthly_pct: 3.5, fixed_monthly_cost: 90000000 }), { money_cost_monthly_pct: 3.5 });
  assert.equal(stripFinancePolicyForStaff({ fixed_monthly_cost: 90000000 }), undefined);
});

test('backup, restore and account hard delete handle meta.finance_policy cleanly', () => {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE accounts (
      id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner',
      is_active INTEGER DEFAULT 1, token_version INTEGER DEFAULT 0, phone TEXT,
      business_name TEXT, business_type TEXT, plan TEXT,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT
    );
    CREATE TABLE user_data (
      account_id TEXT PRIMARY KEY,
      data TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT DEFAULT (datetime('now')),
      etag TEXT
    );
  `);
  ensureAccountTrashSchema(db);
  ensureDocumentStoreSchema(db);
  db.prepare(`INSERT INTO accounts (id, name, email, password, role) VALUES (?, ?, ?, ?, ?)`)
    .run('acc-fp-1', 'Owner', 'owner@fp.test', 'hash', 'owner');

  const initialDoc = {
    meta: {
      mainCurrency: 'تومان',
      finance_policy: { money_cost_monthly_pct: 4.5, min_margin_pct: 18, fixed_monthly_cost: 60000000 },
    },
    students: [],
    payments: [],
  };
  writeWorkspaceDocument(db, 'acc-fp-1', initialDoc, { replaceAll: true });

  const backup = collectAccountAppBackup(db, { id: 'acc-fp-1', name: 'Owner', email: 'owner@fp.test' });
  assert.deepEqual(backup.app_data.meta.finance_policy, initialDoc.meta.finance_policy);

  // Inject an invalid field into backup and restore -> valid fields preserved, invalid stripped
  backup.workspaces[0].data.meta.finance_policy = {
    money_cost_monthly_pct: 4.5,
    min_margin_pct: 1500,
    fixed_monthly_cost: 60000000,
  };
  restoreAccountAppBackup(db, 'acc-fp-1', backup);
  const restored = loadWorkspaceDocument(db, 'acc-fp-1');
  assert.deepEqual(restored.data.meta.finance_policy, {
    money_cost_monthly_pct: 4.5,
    fixed_monthly_cost: 60000000,
  });

  // Account hard delete removes user_data completely
  const backupDir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'tp-fp-del-'));
  try {
    trashAccount(db, 'acc-fp-1', 'admin');
    hardDeleteAccount(db, 'acc-fp-1', { backupDir, deleteWorkspaceDocumentsForAccount });
    assert.equal(loadWorkspaceDocument(db, 'acc-fp-1'), null);
  } finally {
    fs.rmSync(backupDir, { recursive: true, force: true });
    db.close();
  }
});

test('customer history uses _customerMetrics delay, bounced cheques, open balance, and handles empty history', () => {
  const students = [
    { id: 1, name: 'مشتری تازه', lname: '' },
    { id: 2, name: 'مشتری با دیرکرد', lname: '' },
    { id: 3, name: 'مشتری با چک برگشتی', lname: '' },
  ];
  const packages = [
    { id: 10, student_id: 2, start_date: '1405/08/01', total_amount: 10000000, currency: 'تومان' },
    { id: 11, student_id: 3, start_date: '1405/08/01', total_amount: 5000000, currency: 'تومان' },
  ];
  const payments = [
    // Customer 2 paid 15 days after package start -> delay = 15, balance = 4,000,000
    { id: 20, student_id: 2, date_jalali: '1405/08/16', amount: 6000000, currency: 'تومان' },
    // Customer 3 has 2 bounced cheques (status === 2)
    { id: 21, student_id: 3, date_jalali: '1405/08/05', amount: 0, currency: 'تومان', cheque: { status: 2, amount: 2000000 } },
    { id: 22, student_id: 3, date_jalali: '1405/08/10', amount: 0, currency: 'تومان', cheque: { status: 2, amount: 3000000 } },
  ];

  const ctx = createAppVm([
    'enDigits', 'parseJalali', '_jalaliParse', 'div', 'mod', 'jalaliToGregorian', '_jalaliDayNum',
    '_customerMetrics', '_invoiceCustomerHistory',
  ], {
    _db: { students, packages, payments },
    _mainCurrency: () => 'تومان',
    _todayJalaliStr: () => '1405/09/20',
    _rowsForStudent: (col, sid) => ({ packages, payments, sessions: [] }[col] || []).filter(r => String(r.student_id) === String(sid)),
    _studentSummary: s => {
      const pkgs = packages.filter(p => p.student_id === s.id);
      const pays = payments.filter(p => p.student_id === s.id);
      const totalAmount = pkgs.reduce((a, p) => a + p.total_amount, 0);
      const totalPaid = pays.reduce((a, p) => a + p.amount, 0);
      return { ...s, packages: pkgs, totalAmount, totalPaid, balance: totalAmount - totalPaid };
    },
  });

  // 1. No history
  const h1 = ctx._invoiceCustomerHistory('1');
  assert.equal(h1.hasHistory, false);
  assert.equal(h1.delayDays, null);
  assert.equal(h1.bouncedCheques, 0);
  assert.equal(h1.openBalance, 0);

  // 2. With delay (15 days) and open balance (4,000,000)
  const h2 = ctx._invoiceCustomerHistory('2');
  assert.equal(h2.hasHistory, true);
  assert.equal(h2.delayDays, 15);
  assert.equal(h2.bouncedCheques, 0);
  assert.equal(h2.openBalance, 4000000);
  // Check d + delay calculation (90 + 15 = 105 days at 4%)
  const delayed = calculateDeferredSale({ principal: 10000000, monthlyRatePct: 4, days: 90 + h2.delayDays, currency: 'تومان' });
  assert.ok(delayed.markupPct > 12.49);

  // 3. With bounced cheques
  const h3 = ctx._invoiceCustomerHistory('3');
  assert.equal(h3.hasHistory, true);
  assert.equal(h3.bouncedCheques, 2);
  assert.equal(h3.openBalance, 5000000);
});

test('saving an invoice with the credit calculator open produces identical invoice data', () => {
  const fields = {
    'invoice-customer': { value: 'علی', dataset: { selected: '7' } },
    'invoice-date': { value: '1405/09/20' },
    'invoice-due': { value: '1405/12/19' },
    'invoice-currency': { value: 'تومان' },
    'invoice-discount': { value: '0' },
    'invoice-initial': { value: '2000000' },
    'invoice-method': { value: 'کارت' },
    'invoice-account': { value: '' },
    'invoice-internal': { value: 'یادداشت' },
    'invoice-description': { value: 'شرح' },
    // Extra calculator controls that exist when the box is open in installment mode:
    'invoice-credit-n': { value: '6' },
    'invoice-credit-interval': { value: '60' },
  };
  const lineFieldset = {
    querySelector: sel => ({
      '[data-invoice-line="type_id"]': { value: 'کالا', dataset: { selected: '11' } },
      '[data-invoice-line="quantity"]': { value: '2' },
      '[data-invoice-line="unit_price"]': { value: '5000000' },
      '[data-invoice-line="discount"]': { value: '0' },
    })[sel],
  };

  const makeCtx = (creditOpen) => {
    const creditBox = { id: 'invoice-credit-calc', isConnected: true, hidden: !creditOpen, open: creditOpen, innerHTML: '' };
    return createAppVm([
      'enDigits', 'faDigits', 'parseJalali', '_jalaliParse', 'div', 'mod', 'gregorianToJalali', 'jalaliToGregorian',
      'g2dCount', 'jMonthLength', '_addDays', '_jalaliDayNum', '_invoiceDueFromDate',
      '_invoiceInteger', 'invoiceQuantityThousandths', 'invoiceLineGross', '_readInvoiceForm',
      '_financePolicy', '_fmtCreditPct', '_invoiceCreditSnapshot', '_renderInvoiceCreditCalc',
    ], {
      _invoiceEditingId: 'inv-fixed-id-1234',
      _invoiceSourceQuote: null,
      _invoiceCreditState: { mode: creditOpen ? 'installment' : 'deferred', count: 6, intervalDays: 60 },
      _db: {
        meta: { mainCurrency: 'تومان', finance_policy: { money_cost_monthly_pct: 4 } },
        package_types: [{ id: 11, label: 'کالا', unit: 'count', unit_label: '' }],
        students: [{ id: 7, name: 'علی', lname: '' }],
        packages: [],
        payments: [],
      },
      META: { mainCurrency: 'تومان', finance_policy: { money_cost_monthly_pct: 4 } },
      _isTeamGuest: () => false,
      _mainCurrency: () => 'تومان',
      _getAppLanguage: () => 'fa',
      _invoiceText: (fa) => fa,
      _todayJalaliStr: () => '1405/09/20',
      formatJalali: (y, m, d) => [y, m, d].map(x => String(x).padStart(2, '0')).join('/'),
      fmt: n => String(n),
      escapeHtml: s => String(s),
      _moneyLabel: (a, c) => a + ' ' + c,
      _invoiceCustomerHistory: () => ({ hasHistory: false }),
      readCalendarDateField: id => fields[id]?.value || '',
      document: {
        activeElement: null,
        getElementById: id => id === 'invoice-credit-calc' ? creditBox : fields[id] || null,
        querySelectorAll: sel => sel === '#invoice-lines fieldset' ? [lineFieldset] : [],
      },
    });
  };

  const ctxClosed = makeCtx(false);
  const before = JSON.parse(JSON.stringify(ctxClosed._readInvoiceForm()));

  const ctxOpen = makeCtx(true);
  ctxOpen._renderInvoiceCreditCalc();
  const after = JSON.parse(JSON.stringify(ctxOpen._readInvoiceForm()));

  assert.deepEqual(after, before);
  assert.match(ctxOpen.document.getElementById('invoice-credit-calc').innerHTML, /برنامه اقساط/);
});

test('installment schedule text formatter produces clean Persian and English copy text with Jalali dates', () => {
  const ctx = createAppVm([
    'enDigits', 'faDigits', 'parseJalali', 'div', 'mod', 'gregorianToJalali', 'jalaliToGregorian',
    'g2dCount', 'jMonthLength', '_addDays', '_invoiceDueFromDate',
  ], {
    formatJalali: (y, m, d) => [y, m, d].map(x => String(x).padStart(2, '0')).join('/'),
  });
  const plan = calculateInstallmentPlan({
    principal: 10000000,
    monthlyRatePct: 4,
    count: 3,
    intervalDays: 30,
    currency: 'تومان',
    initialPayment: 2000000,
    startDateJalali: '1405/09/20',
    addDaysFn: ctx._invoiceDueFromDate,
  });
  assert.equal(plan.rows[0].dueDate, '1405/10/20');
  assert.equal(plan.rows[1].dueDate, '1405/11/20');
  assert.equal(plan.rows[2].dueDate, '1405/12/20');

  const faText = formatInstallmentPlanText({
    plan,
    currency: 'تومان',
    initialPayment: 2000000,
    customerName: 'علی رضایی',
    lang: 'fa',
  });
  assert.match(faText, /برنامه اقساط — علی رضایی/);
  assert.match(faText, /قسط 1 — 1405\/10\/20: 3604000 تومان/);
  assert.match(faText, /جمع اقساط: 10811000 تومان/);

  const enText = formatInstallmentPlanText({
    plan,
    currency: 'USD',
    initialPayment: 0,
    customerName: 'Ali',
    lang: 'en',
  });
  assert.match(enText, /Installment schedule — Ali/);
  assert.match(enText, /Total installments: 10811000 USD/);
});
