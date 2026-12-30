const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const { teamCanReadCollection } = require('../utils/teamTodoMerge');

const ROOT = path.join(__dirname, '..', '..');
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

test('account transfer updates both balances while preserving total liquidity', () => {
  const db = {
    financial_accounts: [
      { id: 1, name: 'کارت‌خوان', type: 'pos', opening_balance: 10000000 },
      { id: 2, name: 'بانک ملت', type: 'bank', opening_balance: 5000000 },
    ],
    payments: [{ id: 1, account_id: 1, amount: 4000000, currency: 'تومان' }],
    expenses: [{ id: 1, account_id: 2, amount: 1000000, currency: 'تومان' }],
    account_transfers: [
      { id: 1, from_account_id: 1, to_account_id: 2, amount: 6000000, date_jalali: '1405/09/25' },
    ],
  };
  const ctx = vm.createContext({ _db: db, _mainCurrency: () => 'تومان' });
  vm.runInContext(extractFn(extraJs, '_financialAccountBalance'), ctx);

  const posBal = ctx._financialAccountBalance(db.financial_accounts[0]);
  const bankBal = ctx._financialAccountBalance(db.financial_accounts[1]);
  assert.equal(posBal, 8000000);   // 10M + 4M - 6M
  assert.equal(bankBal, 10000000); // 5M - 1M + 6M
  assert.equal(posBal + bankBal, 18000000); // unchanged total liquidity
});

test('saveAccountTransfer validates same-account & positive amount and saves valid transfer', () => {
  const toasts = [];
  let saved = 0;
  let form = { from: '1', to: '1', amount: '5000000', date: '1405/09/28', note: 'تسویه کارت‌خوان' };
  const db = { account_transfers: [] };
  const ctx = vm.createContext({
    window: {}, // نگهبان قفل دوره مالی (window._financeLockStops) اینجا خاموش است
    _db: db,
    _expenseAmountValue: (v) => Number(String(v).replace(/[^\d]/g, '')) || 0,
    _jalaliKey: (d) => /^\d{4}\/\d{2}\/\d{2}$/.test(d) ? Number(d.replace(/\//g, '')) : 0,
    _nextId: () => 1,
    _save: () => { saved++; },
    showToast: (m, t) => toasts.push({ m, t }),
    openFinancialAccounts: () => {},
    closeModal: () => {},
    currentPage: 'payments',
    document: {
      getElementById: (id) => ({
        'tr-from': { value: form.from },
        'tr-to': { value: form.to },
        'tr-amount': { value: form.amount },
        'tr-date': { value: form.date },
        'tr-note': { value: form.note },
      })[id] || null,
    },
  });
  vm.runInContext(extractFn(extraJs, 'saveAccountTransfer'), ctx);

  // Same account rejected
  ctx.saveAccountTransfer();
  assert.equal(db.account_transfers.length, 0);
  assert.match(toasts[0].m, /یکی باشند/);

  // Valid transfer saved
  form.to = '2';
  ctx.saveAccountTransfer();
  assert.equal(db.account_transfers.length, 1);
  assert.equal(db.account_transfers[0].from_account_id, 1);
  assert.equal(db.account_transfers[0].to_account_id, 2);
  assert.equal(db.account_transfers[0].amount, 5000000);
  assert.equal(saved, 1);
});

test('_computeAccountRunningBalances calculates exact bank-statement running balances', () => {
  const ctx = vm.createContext({
    _mainCurrency: () => 'تومان',
    _jalaliKey: (d) => Number(String(d || '').replace(/\//g, '')) || 0,
  });
  vm.runInContext(extractFn(extraJs, '_ftRowMatchesAccount'), ctx);
  vm.runInContext(extractFn(extraJs, '_ftSignedAmountForAccount'), ctx);
  vm.runInContext(extractFn(extraJs, '_computeAccountRunningBalances'), ctx);

  const account = { id: 2, name: 'بانک ملت', opening_balance: 5000000 };
  const allRows = [
    { id: 'income-1', rawId: 1, kind: 'income', date: '1405/09/05', amount: 3000000, currency: 'تومان', accountId: 2 },
    { id: 'expense-1', rawId: 1, kind: 'expense', date: '1405/09/10', amount: 1000000, currency: 'تومان', accountId: 2 },
    { id: 'transfer-1', rawId: 1, kind: 'transfer', date: '1405/09/15', amount: 4000000, currency: 'تومان', transferFromId: '1', transferToId: '2' },
    { id: 'transfer-2', rawId: 2, kind: 'transfer', date: '1405/09/20', amount: 2000000, currency: 'تومان', transferFromId: '2', transferToId: '3' },
    { id: 'income-other', rawId: 2, kind: 'income', date: '1405/09/12', amount: 9000000, currency: 'تومان', accountId: 1 }, // another account -> ignored
  ];

  const runMap = ctx._computeAccountRunningBalances(allRows, account);
  assert.equal(runMap.get('income-1'), 8000000);     // 5M + 3M
  assert.equal(runMap.get('expense-1'), 7000000);    // 8M - 1M
  assert.equal(runMap.get('transfer-1'), 11000000);  // 7M + 4M
  assert.equal(runMap.get('transfer-2'), 9000000);   // 11M - 2M
  assert.equal(runMap.has('income-other'), false);
});

test('_ftFilteredRows supports search query, unlinked filter (__none__), and transfer type', () => {
  const ctx = vm.createContext({
    DateService: {
      currentMonth: () => ({ y: 1405, m: 9 }),
      monthOfForYear: (d) => ({ y: Number(String(d || '').slice(0, 4)) || 0 }),
      inMonth: () => true,
      monthOf: () => [1405, 9],
    },
    _jalaliKey: (d) => Number(String(d || '').replace(/\//g, '')) || 0,
    _todayJalali: () => [1405, 9, 28],
    _formatJalali: () => '1405/09/28',
  });
  vm.runInContext(extractFn(extraJs, '_expensePrevMonth'), ctx);
  vm.runInContext(extractFn(extraJs, '_plInPeriod'), ctx);
  vm.runInContext(extractFn(extraJs, '_ftRowMatchesAccount'), ctx);
  vm.runInContext(extractFn(extraJs, '_ftMatchesPeriod'), ctx);
  vm.runInContext(extractFn(extraJs, '_ftFilteredRows'), ctx);

  const rows = [
    { id: 'income-1', kind: 'income', kindLabel: 'دریافت مشتری', date: '1405/09/05', amount: 3000000, accountId: '', account: '—', party: 'علی رضایی', description: 'قسط اول' },
    { id: 'expense-1', kind: 'expense', kindLabel: 'هزینه', date: '1405/09/10', amount: 500000, accountId: 1, account: 'ملت', party: 'اجاره', description: 'اجاره مغازه' },
    { id: 'transfer-1', kind: 'transfer', kindLabel: 'انتقال حساب', date: '1405/09/15', amount: 2000000, accountId: '', transferFromId: '1', transferToId: '2', account: 'کارت‌خوان ← ملت', party: 'کارت‌خوان ← ملت', description: 'تسویه روزانه' },
  ];

  const unlinked = ctx._ftFilteredRows(rows, { type: 'all', account: '__none__', year: 'all', period: 'all', from: '', to: '', query: '' });
  assert.equal(unlinked.length, 1);
  assert.equal(unlinked[0].id, 'income-1');

  const searchRes = ctx._ftFilteredRows(rows, { type: 'all', account: 'all', year: 'all', period: 'all', from: '', to: '', query: 'اجاره' });
  assert.equal(searchRes.length, 1);
  assert.equal(searchRes[0].id, 'expense-1');

  const transfersOnly = ctx._ftFilteredRows(rows, { type: 'transfer', account: 'all', year: 'all', period: 'all', from: '', to: '', query: '' });
  assert.equal(transfersOnly.length, 1);
  assert.equal(transfersOnly[0].id, 'transfer-1');
});

test('account_transfers respects dashboard read permission and CSS uses logical properties', () => {
  assert.equal(teamCanReadCollection(['dashboard'], 'account_transfers'), true);
  assert.equal(teamCanReadCollection(['todolist'], 'account_transfers'), false);
  const idx = appCss.indexOf('.ft-toolbar');
  assert.notEqual(idx, -1);
  assert.doesNotMatch(appCss.slice(idx), /margin-left:|margin-right:|padding-left:|padding-right:/);
});
