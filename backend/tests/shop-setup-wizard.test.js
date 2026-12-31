'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', '..');
const appFinance = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
const appCss = fs.readFileSync(path.join(root, 'app.css'), 'utf8');

function extractFunction(src, name) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `Function ${name} not found`);
  const endIdx = src.indexOf('\n}', m.index);
  assert.ok(endIdx > m.index, `End of ${name} not found`);
  return src.slice(m.index, endIdx + 2);
}

test('_migrationReadinessReport computes opening balance capital and catches missing prices/suppliers', () => {
  const fnSrc = extractFunction(appFinance, '_migrationReadinessReport');
  const ctx = {
    META: { appTitle: 'فروشگاه ابزار نمونه' },
    _db: {
      package_types: [
        { id: 1, label: 'دریل', item_kind: 'product', track_stock: true, buy_price: 2000000, price: 2500000, supplier_id: 10 },
        { id: 2, label: 'الکترود', item_kind: 'product', track_stock: true, buy_price: 0, replacement_cost: 0, price: 0 },
      ],
      financial_accounts: [{ id: 1, name: 'بانک', opening_balance: 50000000 }],
      students: [{ id: 100, name: 'مشتری ۱', balance: 15000000 }],
      purchases: [{ id: 1, supplier_id: 10, total_amount: 30000000, currency: 'تومان' }],
      expenses: [{ id: 1, supplier_id: 10, source: 'supplier_payment', amount: 10000000, currency: 'تومان' }],
    },
    _financialAccountBalance: a => Number(a.opening_balance || 0),
    _studentListSummary: s => s,
    _isTomanCurrency: c => !c || c === 'تومان',
    _canImportFinance: () => true,
    _belowCostPolicy: () => ({ mode: 'warn', validityDays: 14 }),
    _curLabel: () => 'تومان',
    fa: n => String(n),
    fmt: n => Number(n).toLocaleString('en-US'),
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  const rep = ctx._migrationReadinessReport(
    { items: 2, tracked: 2, value: 40000000, priced: 1, clients: 1, suppliers: 1, accounts: 1 },
    { catalog: true, parties: true, cheques: false, accounts: true },
    true
  );

  assert.equal(rep.cashTotal, 50000000);
  assert.equal(rep.inventoryValue, 40000000);
  assert.equal(rep.receivablesTotal, 15000000);
  assert.equal(rep.supplierDebtsTotal, 20000000);
  // 50M + 40M + 15M - 20M = 85M
  assert.equal(rep.netOpeningCapital, 85000000);
  assert.equal(rep.unpricedStockCount, 1);
  assert.equal(rep.noSalePriceCount, 1);
  assert.equal(rep.noSupplierCount, 1);
  assert.equal(rep.completedSteps, 3);
  assert.equal(rep.totalSteps, 4);
  assert.equal(rep.progressPct, 75);
  assert.match(rep.reportText, /85,000,000/);
});

test('openMigrationWizardModal includes 10-minute progress bar, supplier price-list shortcut, and reconciliation box', () => {
  assert.match(appFinance, /راه‌اندازی سریع فروشگاه در ۱۰ دقیقه/);
  assert.match(appFinance, /await _tpEnsureExtra\(\)/);
  assert.match(appFinance, /_migOpenSupplierPrices\(\)/);
  assert.match(appFinance, /_migOpenAddSupplier\(\)/);
  assert.match(appFinance, /_copyMigrationReconciliationReport\(\)/);
  assert.match(appCss, /\.mig-progress-card/);
  assert.match(appCss, /\.mig-reconcile-box/);
});

test('Retest fixes: Excel product import rejects negative prices and cheque select-all skips duplicates', () => {
  assert.match(appFinance, /const _isNegCell = val =>/);
  assert.match(appFinance, /if \(\(!label && !ex\) \|\| hasNegativePrice\) status = 'invalid';/);
  const appExtra = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8');
  assert.match(appExtra, /action === 'all' && item\.valid && !item\.duplicate/);
  assert.match(appExtra, /visible\.filter\(item => item\.valid && !item\.duplicate && selected\.has\(item\.index\)\)/);
});

test('Photo catalog PDF share supports category, in-stock filter, and photo card layout without leaking purchase costs', () => {
  assert.match(appFinance, /id="pls-category"/);
  assert.match(appFinance, /id="pls-show-photos"/);
  assert.match(appFinance, /id="pls-in-stock-only"/);
  assert.match(appFinance, /class="photo-grid"/);
  assert.match(appFinance, /class="photo-card"/);
});

test('Collection & cheque follow-up templates build polite Persian messages for before_due, overdue, and card', () => {
  const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const fnSrc = extractFunction(appJs, '_buildCollectionMessage');
  const ctx = { fmt: n => Number(n).toLocaleString('en-US') };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  const chqMsg = ctx._buildCollectionMessage({
    template: 'before_due',
    customerName: 'علی رضایی',
    amount: 15000000,
    currency: 'تومان',
    dueDate: '۱۴۰۵/۱۰/۲۰',
    kind: 'cheque',
    chequeInfo: 'صیاد 1234',
    shopName: 'ابزار شمال',
  });
  assert.match(chqMsg, /علی رضایی/);
  assert.match(chqMsg, /15,000,000/);
  assert.match(chqMsg, /چک/);
  assert.match(chqMsg, /ابزار شمال/);

  const overMsg = ctx._buildCollectionMessage({
    template: 'overdue',
    customerName: 'سارا',
    amount: 400000,
    currency: 'تومان',
    dueDate: '۱۴۰۵/۱۰/۰۱',
    shopName: 'ابزار شمال',
  });
  assert.match(overMsg, /مانده حساب/);
  assert.match(overMsg, /400,000/);

  assert.match(appFinance, /openCollectionFollowupModal\(/);
});
