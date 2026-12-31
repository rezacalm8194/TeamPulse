const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rootDir = path.resolve(__dirname, '..', '..');
const appJs = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');
const financeJs = fs.readFileSync(path.join(rootDir, 'app-finance.js'), 'utf8');
const extraJs = fs.readFileSync(path.join(rootDir, 'app-extra.js'), 'utf8');
const suppliersJs = fs.readFileSync(path.join(rootDir, 'app-suppliers.js'), 'utf8');
const aiJs = fs.readFileSync(path.join(rootDir, 'app-ai.js'), 'utf8');
const appCss = fs.readFileSync(path.join(rootDir, 'app.css'), 'utf8');

function extractFunction(src, name) {
  const idx = src.indexOf(`function ${name}(`);
  assert.notEqual(idx, -1, `Could not find function ${name}`);
  const bodyStart = src.indexOf('{', idx);
  let depth = 0;
  for (let i = bodyStart; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(idx, i + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

test('FIN-01: partial loan installment payment keeps installment open, balance exact, and due date unchanged until completed', () => {
  const src = [
    extractFunction(extraJs, 'loanSummary'),
    extractFunction(extraJs, 'loanDueDate'),
    extractFunction(extraJs, 'loanSchedule'),
    extractFunction(extraJs, 'applyLoanPayment'),
  ].join('\n');
  const ctx = {
    parseJalali: s => String(s || '').split('/').map(Number),
    _addMonths: (y, m, d, n) => {
      const m0 = (m - 1) + n;
      return [y + Math.floor(m0 / 12), (m0 % 12) + 1, d];
    },
    _formatJalali: (y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`,
    _daysUntil: () => 5,
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);

  const loan = {
    id: 1,
    total_installments: 6,
    paid_before_count: 2,
    installment_amount: 2250000,
    interval_months: 1,
    next_due_date: '1405/10/09',
    status: 'active',
    payments: [],
  };
  // Partial payment 1,000,000 on installment 3 (out of 2,250,000)
  const afterPartial = ctx.applyLoanPayment(loan, { id: '1-3', installment_no: 3, amount: 1000000, created_at: '2026-12-30T10:00:00Z' });
  assert.ok(afterPartial);
  const s1 = ctx.loanSummary(afterPartial);
  assert.equal(s1.paid, 2);
  assert.equal(s1.remaining, 4);
  assert.equal(s1.currentPaid, 1000000);
  assert.equal(s1.currentRemaining, 1250000);
  assert.equal(s1.balance, 8000000);
  assert.equal(afterPartial.next_due_date, '1405/10/09');

  // Completing remaining 1,250,000 advances due date and paid count
  const afterFull = ctx.applyLoanPayment(afterPartial, { id: '1-3-p2', installment_no: 3, amount: 1250000, created_at: '2026-12-30T10:10:00Z' });
  assert.ok(afterFull);
  const s2 = ctx.loanSummary(afterFull);
  assert.equal(s2.paid, 3);
  assert.equal(s2.remaining, 3);
  assert.equal(s2.balance, 6750000);
  assert.equal(afterFull.next_due_date, '1405/11/09');
});

test('FIN-02: saveAccountTransfer blocks transfers exceeding source account balance', () => {
  const fnSrc = extractFunction(extraJs, 'saveAccountTransfer');
  const toasts = [];
  const els = {
    'tr-from': { value: '1' },
    'tr-to': { value: '2' },
    'tr-amount': { value: '4500001' },
    'tr-date': { value: '1405/10/09' },
    'tr-note': { value: '' },
  };
  const ctx = {
    document: { getElementById: id => els[id] || null },
    _db: {
      financial_accounts: [{ id: 1, name: 'صندوق' }, { id: 2, name: 'بانک' }],
      account_transfers: [],
    },
    _expenseAmountValue: v => Number(v),
    _jalaliKey: () => 14051009,
    _financialAccountBalance: a => (a.id === 1 ? 4500000 : 28500000),
    _curLabel: () => 'تومان',
    fmt: n => Number(n).toLocaleString('en-US'),
    showToast: (msg, type) => toasts.push({ msg, type }),
    window: {},
    _save: () => { throw new Error('must not save overdraft transfer'); },
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  ctx.saveAccountTransfer();
  assert.equal(ctx._db.account_transfers.length, 0);
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].type, 'error');
  assert.match(toasts[0].msg, /کافی نیست/);
});

test('FIN-04: _fiscalYearReport computes real customer receivables, credits, FX receivables, and loan payments', () => {
  const fnSrc = extractFunction(extraJs, '_fiscalYearReport');
  const ctx = {
    _db: {
      students: [{ id: 1 }, { id: 2 }, { id: 3 }],
      expenses: [],
      staff_monthly: [],
    },
    DateService: { monthOfForYear: () => ({ y: 1405 }) },
    _mainCurrency: () => 'تومان',
    _financialTransactionRows: () => [
      { kind: 'income', currency: 'تومان', amount: 105000000, date: '1405/10/09' },
      { kind: 'expense', currency: 'تومان', amount: 58000000, date: '1405/10/09' },
      { kind: 'salary', currency: 'تومان', amount: 12000000, date: '1405/10/09' },
      { kind: 'loan', currency: 'تومان', amount: 1000000, date: '1405/10/09' },
    ],
    _studentListSummary: stu => {
      if (stu.id === 1) return { balance: 2888290, fxBooks: [] };
      if (stu.id === 2) return { balance: -500000, fxBooks: [] };
      return { balance: 0, fxBooks: [{ currency: 'دلار', balance: 130 }] };
    },
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  const r = ctx._fiscalYearReport(1405);
  assert.equal(r.receivables, 2888290);
  assert.equal(r.customerCredit, 500000);
  assert.deepEqual(JSON.parse(JSON.stringify(r.fxReceivables)), [{ currency: 'دلار', amount: 130 }]);
  assert.equal(r.loanPayments, 1000000);
  assert.equal(r.cashNet, 34000000);
});

test('FIN-05, FIN-06, FIN-07 & FIN-08: selected-account cheque warning, forecast credit cap, non-rewriting positive reconcile, expense undo delta', () => {
  // FIN-05
  assert.match(suppliersJs, /کسری \$\{money\(selectedAccShort\)\} در حساب منتخب/);
  // FIN-06
  assert.match(extraJs, /const customerCollectCap = new Map\(\);/);
  // FIN-07: positive reconcile writes reconcile_adjustments instead of mutating opening_balance
  assert.match(extraJs, /acc\.reconcile_adjustments\.push\(/);
  assert.match(extraJs, /const reconcileAdj=\(account\.reconcile_adjustments\|\|\[\]\)\.reduce/);
  // FIN-08
  assert.match(extraJs, /_enqueueDurableBusinessDelta\('expenses', expense, 'delete'\)/);
});

test('FIN-10, FIN-11, FIN-12 & FIN-15: customerCredit in net worth, FX debtor UI & paid filter, scrollable tools bottom-sheet', () => {
  // FIN-10
  assert.match(financeJs, /debtKeys = \['payables', 'chequesOut', 'loans', 'customerCredit'\]/);
  assert.match(financeJs, /report\.scope === 'personal' \? '💎 جمع دارایی شخصی' : '💎 ارزش خالص'/);
  // FIN-11
  assert.match(appJs, /stuChip === 'paid'[\s\S]{0,160}Number\(s\.balance \|\| 0\) === 0/);
  assert.match(appJs, /const owes = typeof _customerOwes === 'function' \? _customerOwes\(s\) : \(Number\(s\.balance\) > 0\);/);
  // FIN-12 & FIN-15
  assert.match(appCss, /\.bottom-sheet \{[\s\S]{0,160}max-block-size: 88dvh; overflow-y: auto;/);
});

test('FIN-13, FIN-14, FIN-16, FIN-17 & FIN-18: real <1% label, voice category change event, margin note, double-minus fix, Excel handoff col, accounts loading state', () => {
  // FIN-13
  const barSrc = extractFunction(extraJs, '_buildExpenseCatMixBarHtml');
  const ctx = {
    _EXP_CAT_PALETTE: ['#111', '#222', '#333', '#444'],
    escapeHtml: s => String(s),
    fa: n => String(n),
  };
  vm.createContext(ctx);
  vm.runInContext(barSrc, ctx);
  const html = ctx._buildExpenseCatMixBarHtml([['خرید', 58000000], ['تعدیل', 12500]], 58012500);
  assert.match(html, /تعدیل: کمتر از ۱٪/);
  assert.doesNotMatch(html, /تعدیل: 4٪/);

  // FIN-14
  assert.match(aiJs, /catEl\.value = exp\.category;\s*catEl\.dispatchEvent\(new Event\('change', \{ bubbles: true \}\)\);/);
  // FIN-16
  assert.match(financeJs, /قلم بدون قیمت خرید حساب نشده/);
  // FIN-17
  assert.match(extraJs, /\$\{amtSign\}\$\{fmt\(Math\.abs\(x\.amount\)\)\}/);
  assert.match(extraJs, /\['واگذاری'\]/);
  // FIN-18
  assert.match(extraJs, /id="fa-accounts-loading"/);
});
