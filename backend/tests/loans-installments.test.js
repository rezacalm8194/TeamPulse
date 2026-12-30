const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { applyDocumentPatch, mergeLoanRows } = require('../utils/documentPatch');
const { mergeAndApplyDeletedItems } = require('../utils/deletedItems');
const { teamCanReadCollection, teamWritableCollections } = require('../utils/teamTodoMerge');

const app = fs.readFileSync(__dirname + '/../../app.js', 'utf8');
const extra = fs.readFileSync(__dirname + '/../../app-extra.js', 'utf8');
function fn(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}

function setup() {
  const loan = { id: 1, title: 'ملت', currency: 'تومان', installment_amount: 100,
    paid_before_count: 7, total_installments: 10, interval_months: 1, next_due_date: '۱۴۰۵/۰۶/۳۱',
    status: 'active', payments: [], updated_at: '2026-01-01' };
  const account = { id: 9, opening_balance: 1000, currency: 'تومان' };
  const db = { loans: [loan], financial_accounts: [account], payments: [], expenses: [], purchases: [] };
  const ctx = vm.createContext({ _db: db, _mainCurrency: () => 'تومان', fa: String, fmt: String,
    _appTodayGregorianParts: () => ({ year: 2026, month: 9, day: 1 }) });
  vm.runInContext([
    app.slice(app.indexOf('function div('), app.indexOf('function jMonthLength(')),
    app.match(/^function enDigits\(.+$/m)[0],
    ...['parseJalali','_jalaliDaysInMonth','_addMonths','_formatJalali','_jalaliParse','_jalaliKey',
      '_daysUntil','jalaliStrToISO','_todayJalali','mergeLoanRows','_mergeIdList'].map(n => fn(app,n)),
    extra.slice(extra.indexOf('function loanSummary('), extra.indexOf('function _ftRowMatchesAccount(')),
    ...['_financialAccountBalance','_ftRowMatchesAccount','_ftSignedAmountForAccount',
      '_computeAccountRunningBalances','_cashForecast'].map(n => fn(extra,n))
  ].join('\n'), ctx);
  return { ctx, loan, db, account };
}

const payment = { id: '1-8', installment_no: 8, account_id: 9, amount: 125,
  date_jalali: '۱۴۰۵/۰۶/۲۸', created_at: '2026-09-20' };

test('running loan, Jalali month end, final settlement and duplicate protection', () => {
  const { ctx, loan } = setup();
  const sum = ctx.loanSummary(loan);
  assert.deepEqual({ paid: sum.paid, remaining: sum.remaining, balance: sum.balance }, { paid: 7, remaining: 3, balance: 300 });
  assert.equal(ctx.loanDueDate({ ...loan, interval_months: 3 }, 1), '۱۴۰۵/۰۹/۳۰');
  const first = ctx.applyLoanPayment(loan, payment);
  assert.equal(first.next_due_date, '۱۴۰۵/۰۷/۳۰');
  assert.equal(ctx.applyLoanPayment(first, payment), null);
  const last = ctx.applyLoanPayment({ ...loan, total_installments: 8 }, payment);
  assert.equal(last.status, 'settled');
  assert.equal(last.next_due_date, '');
  assert.equal(ctx.loanSummary(last).balance, 0);
});

test('actual debit, ledger balance, rial conversion and separate operating expenses', () => {
  const { ctx, loan, db, account } = setup();
  db.loans = [ctx.applyLoanPayment(loan, payment)];
  assert.equal(ctx._financialAccountBalance(account), 875);
  const rows = ctx._financialTransactionRows();
  assert.equal(rows[0].kind, 'loan');
  assert.equal(ctx._computeAccountRunningBalances(rows, account).get(rows[0].id), 875);
  assert.equal(db.expenses.length, 0);
  db.loans[0].currency = 'ریال';
  assert.equal(ctx._financialAccountBalance(account), 987.5);
  assert.equal(ctx._financialAccountBalance({ ...account, id: 10 }), 1000);
});

test('forecast includes unpaid installments through the horizon only', () => {
  const { ctx, db, loan } = setup();
  const forecast = () => ctx._cashForecast(40, { recurring: false, refJalali: '۱۴۰۵/۰۶/۲۵' });
  assert.equal(forecast().totals.outgoing, 200);
  assert.equal(forecast().outgoing[0].title, 'قسط وام — ملت');
  db.loans = [ctx.applyLoanPayment(loan, payment)];
  assert.equal(forecast().totals.outgoing, 100);
  assert.equal(forecast().cash, 875);
  db.loans[0].currency = 'EUR';
  assert.equal(forecast().foreignLoans.length, 1);
  assert.equal(forecast().totals.outgoing, 0);
});

test('device merge, stale metadata, retry, backup round trip and deletion', () => {
  const { ctx, loan } = setup();
  const paid = ctx.applyLoanPayment(loan, payment);
  const edited = { ...loan, title: 'وام', updated_at: '2026-10-01' };
  const patch = row => ({ collections: { loans: { upsert: [row] } } });
  const result = applyDocumentPatch({ loans: [paid] }, patch(edited));
  assert.equal(result.loans[0].title, 'وام');
  assert.equal(result.loans[0].next_due_date, paid.next_due_date);
  const retry = applyDocumentPatch(result, patch(paid));
  assert.equal(retry.loans[0].payments.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx._mergeIdList([paid], [edited], 'id', ctx.mergeLoanRows))), result.loans);
  assert.deepEqual(mergeLoanRows(edited, paid), result.loans[0]);
  const backup = JSON.parse(JSON.stringify({ students: [], ...retry }));
  assert.deepEqual(backup.loans, retry.loans);
  assert.deepEqual(mergeAndApplyDeletedItems(backup, { loans: [] }).loans, retry.loans);
  const deleted = mergeAndApplyDeletedItems(backup, { loans: [], _deletedItems: { loans: { 1: '2026-11-01' } } });
  assert.equal(deleted.loans.length, 0);
  assert.match(app, /'financial_accounts','loans','account_transfers'/);
  assert.match(app, /loans:\[\]/);
});

test('financial permission is required', () => {
  assert.equal(teamCanReadCollection(['staff'], 'loans'), false);
  assert.equal(teamCanReadCollection(['dashboard'], 'loans'), true);
  assert.ok(teamWritableCollections(['payments']).includes('loans'));
});
