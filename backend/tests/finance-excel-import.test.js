const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const app = read('app.js');
const extra = read('app-extra.js');

function part(source, start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first + start.length);
  assert.ok(first >= 0 && last > first, start);
  return source.slice(first, last);
}

function fixture() {
  const context = vm.createContext({
    enDigits: value => String(value).replace(/[۰-۹]/g, digit => '۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)),
    fa: String, _mainCurrency: () => 'تومان', _db: { expenses: [], payments: [], students: [] },
  });
  vm.runInContext([
    part(app, 'function gregorianToJalali(', 'function todayJalali('),
    extra.match(/^const EXPENSE_CATEGORIES = .+$/m)[0],
    part(extra, 'const FINANCE_IMPORT_FIELDS =', 'const _financeImportLastBatch'),
    part(extra, 'const PL_PERIOD_OPTIONS =', 'function openProfitLossReport('),
    part(extra, 'function _financialAccountBalance(', 'function _syncStaffPaymentExpense('),
    'const DateService = { monthOf: date => { const [y, m] = String(date).split("/").map(Number); return {y, m}; }, monthNames: () => JMONTHS, currentMonth: () => ({ y: 1405, m: 8 }) };',
    'function trend(months) { const window = {_dashboardTrendMonths: months};',
    part(app, '      const monthMap={};', '      // تعهد پرسنلی فقط'),
    'const incomeMonthNames = DateService.monthNames();',
    part(extra, '  const incomeTrendMap =', '  window._dashboardTrend ='),
    'return financialTrend; }',
  ].join('\n'), context);
  return context;
}

const plain = value => JSON.parse(JSON.stringify(value));

test('maps Holoo, Mahak and bank headings and normalizes dates and rials', () => {
  const f = fixture();
  for (const headers of [
    ['تاریخ سند', 'بدهکار', 'حساب معین', 'شرح سند', 'روش پرداخت'],
    ['تاریخ هزینه', 'مبلغ هزینه (ریال)', 'سرفصل', 'بابت', 'نحوه پرداخت'],
    ['تاريخ تراكنش', 'برداشت', 'شرح حساب', 'شرح تراکنش', 'method'],
  ]) {
    const columns = f._financeImportColumns(headers);
    assert.deepEqual(plain(columns), { date: 0, amount: 1, category: 2, description: 3, method: 4 });
    const [item] = f._financeImportExpenseRows([['۱۴۰۵-٦-١٢', '۱٬۲۳۰٬۰۰۰', 'حساب اجاره دفتر', 'دفتر', 'کارت']], columns, true, []);
    assert.deepEqual(plain(item.row), {
      date_jalali: '1405/06/12', amount: 123000, category: 'اجاره', description: 'دفتر', payment_method: 'کارت',
    });
  }
  assert.equal(f._financeImportDate('۱۴۰۵/۰۷/۳۱'), '');
  assert.equal(f._financeImportAmount('1.234,56', false), 0);
});

test('scopes selection and control totals to the date range and marks normalized duplicates', () => {
  const f = fixture();
  const columns = f._financeImportColumns(['date', 'amount', 'description']);
  const rows = f._financeImportExpenseRows([
    ['1405/6/12', 500, 'اجاره ي  دفتر'],
    ['1405/7/2', 120, 'ایاب و ذهاب'],
    ['1405/7/2', 120, 'ایاب و ذهاب'],
    ['1405/8/2', 185, 'لوازم'],
    ['1405/9/2', 910, 'خارج از بازه'],
  ], columns, false, [{ date_jalali: '۱۴۰۵/۰۶/۱۲', amount: 500, description: 'اجاره ی دفتر' }]);
  assert.deepEqual(plain(rows.map(row => row.duplicate)), [true, false, true, false, false]);
  const selected = new Set(rows.filter(row => row.valid && !row.duplicate).map(row => row.index));
  const result = f._financeImportSelection(rows, selected, '1405/06/12', '1405/08/02');
  assert.equal(result.visible.length, 4);
  assert.equal(result.chosen.length, 2);
  assert.equal(result.total, 305);
  assert.deepEqual([...result.months].map(plain), [['1405/07', 120], ['1405/08', 185]]);
});

test('monthly records reach both dashboard ranges and cash profit without touching bank or customers', () => {
  const f = fixture();
  const events = [];
  let id = 100;
  const records = f._financeImportMonthlyRows(1405, Array.from({length: 12}, (_, i) =>
    i === 6 ? ['۹۰۰', '۳۰۰'] : ['', '']), false);
  f._financeImportCommit(f._db, records, null, 'monthly', 'تومان', () => id++, (...event) => events.push(event));
  assert.equal(f._db.payments[0].student_id, null);
  assert.equal(f._db.payments[0].date_jalali, '1405/07/15');
  assert.equal(f._db.students.length, 0);
  assert.equal(f._db.payments[0].account_id, null);
  assert.equal(f._db.expenses[0].account_id, null);
  assert.equal(f._financialAccountBalance({id: 44, opening_balance: 2000}), 2000);
  assert.deepEqual(events.map(([collection, row, op]) => [collection, row.import_source, op]),
    [['expenses', 'excel_finance', 'upsert'], ['payments', 'excel_finance', 'upsert']]);
  for (const range of [6, 12]) {
    const trend = f.trend(range);
    assert.equal(trend.length, range);
    assert.deepEqual(plain(trend.find(row => row.jy === 1405 && row.jm === 7)),
      {jy:1405, jm:7, label:'مهر 1405', income:900, expense:300, profit:600});
  }
  assert.equal(f._computeProfitLossReport('this_year').cashNetProfit, 600);
});

test('undo deletes only the selected financial batch and preserves other records', () => {
  const f = fixture();
  let id = 100;
  const deleted = [];
  const records = f._financeImportMonthlyRows(1405, [[500, 300]], false);
  f._db.expenses.push({id: 1, amount: 12, import_batch_id: 'chosen'});
  f._financeImportCommit(f._db, records, '44', 'previous', 'تومان', () => id++, () => {});
  f._financeImportCommit(f._db, records, '44', 'chosen', 'تومان', () => id++, () => {});
  assert.equal(f._financialAccountBalance({id: 44, opening_balance: 2000}), 2400);
  f._financeImportUndo(f._db, 'chosen', (collection, row) => deleted.push([collection, row.id]));
  assert.deepEqual(deleted, [['expenses', 102], ['payments', 103]]);
  assert.deepEqual(plain(f._db.expenses.map(row => row.id)), [1, 100]);
  assert.deepEqual(plain(f._db.payments.map(row => row.id)), [101]);
  assert.equal(f._financialAccountBalance({id: 44, opening_balance: 2000}), 2200);
  f._financeImportUndo(f._db, 'unloaded', (collection, row) => deleted.push([collection, row.id]), {expenses: [1, 200], payments: [201]});
  assert.deepEqual(deleted.slice(2), [['expenses', 200], ['payments', 201]]);
});

test('server accepts only scoped team expense import deltas and the importer can undo them', () => {
  const { allowedTeamExpenseImport } = require('../utils/teamTodoMerge');
  const previous = {
    expenses: [{id: 10, amount: 300}, {
      id: 11, import_source: 'excel_finance', import_batch_id: 'abcdef00-1234-1234-1234-123456789abc', import_actor_id: 'staff-1',
    }],
    financial_accounts: [{id: 'bank'}],
  };
  const existing = previous.expenses[1];
  const newRow = { ...existing, id: 12, amount: 500, date_jalali: '1405/07/01', account_id: 'bank', import_actor_id: 'spoofed' };
  const change = {
    upsert: [newRow, {...newRow, id: 10}, {...newRow, id: 13, account_id: 'missing'}, {id: 14, amount: 999}],
    delete: [10, 11],
  };
  const grant = {permissions: ['dashboard', 'payments']};
  assert.equal(allowedTeamExpenseImport(previous, change, {permissions: ['dashboard']}, 'staff-1'), null);
  const allowed = allowedTeamExpenseImport(previous, change, grant, 'staff-1');
  assert.deepEqual(allowed.upsert.map(row => [row.id, row.import_actor_id]), [[12, 'staff-1']]);
  assert.deepEqual(allowed.delete, [11]);
  assert.deepEqual(allowedTeamExpenseImport(previous, change, grant, 'staff-2').delete, []);
});

test('server wipe guards allow explicit undo for an entire imported batch and protect ordinary expenses', () => {
  const { patchLooksDestructive, looksLikeDestructiveOverwrite, looksLikeDestructiveCollectionOverwrite } = require('../utils/deletedItems');
  const previous = {expenses: Array.from({length: 24}, (_, id) => ({id, import_source: 'excel_finance', import_batch_id: 'batch'}))};
  const ids = previous.expenses.map(row => row.id);
  const tombs = { expenses: Object.fromEntries(ids.map(id => [id, '2026-12-20T12:00:00Z'])) };
  const patch = {collections: {expenses: {delete: ids}}, scalars: {_deletedItems: tombs}};
  const next = {expenses: [], _deletedItems: tombs};
  assert.equal(patchLooksDestructive(previous, patch), false);
  assert.equal(looksLikeDestructiveCollectionOverwrite(previous, next), false);
  assert.equal(looksLikeDestructiveOverwrite(previous, next), false);
  const ordinary = {expenses: ids.map(id => ({id}))};
  assert.equal(patchLooksDestructive(ordinary, patch), true);
  assert.equal(looksLikeDestructiveCollectionOverwrite(ordinary, next), true);
});

test('durable undo deltas carry both collections and explicit tombstones without a sync baseline', () => {
  const db = {_deletedItems: {expenses: {1: 'date'}, payments: {2: 'date'}}};
  const queue = [
    {collection: 'expenses', id: 1, operation: 'delete', item: {import_source: 'excel_finance'}},
    {collection: 'payments', id: 2, operation: 'delete', item: {import_source: 'excel_finance'}},
  ];
  const context = vm.createContext({_db: db, _readDurableBusinessDeltaQueue: () => queue});
  const match = app.match(/^function _mergeDurableBusinessDeltasIntoCollections\([\s\S]*?^\}/m);
  vm.runInContext(match[0], context);
  const collections = {}, scalars = {};
  context._mergeDurableBusinessDeltasIntoCollections(collections, scalars);
  assert.deepEqual(plain(collections), {
    expenses: {upsert: [], delete: ['1']}, payments: {upsert: [], delete: ['2']},
  });
  assert.deepEqual(plain(scalars._deletedItems), db._deletedItems);
});
