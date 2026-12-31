const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rootDir = path.resolve(__dirname, '..', '..');
const appJs = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');
const financeJs = fs.readFileSync(path.join(rootDir, 'app-finance.js'), 'utf8');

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

test('SR-01: _findInsufficientStockLines blocks sales exceeding selected warehouse balance', () => {
  const fnSrc = extractFunction(appJs, '_findInsufficientStockLines');
  const ctx = {
    _db: {
      package_types: [
        { id: 10, label: 'الکترود', track_stock: true, stock_unit: 'کیلو', kind: 'product' },
        { id: 11, label: 'سرویس تعمیر', track_stock: false, stock_unit: 'ساعت', kind: 'service' },
      ],
    },
    warehouseBalance: (_dbArg, typeId, whId) => (Number(typeId) === 10 && whId === 'wh2' ? 7.5 : 30),
    _stockUnitLabel: pt => pt?.stock_unit || 'عدد',
    _packageQuantity: r => Number(r?.quantity || 0),
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  const short = ctx._findInsufficientStockLines([
    { type_id: 10, quantity: 8 },
    { type_id: 11, quantity: 5 },
  ], 'wh2');
  assert.equal(short.length, 1);
  assert.equal(short[0].label, 'الکترود');
  assert.equal(short[0].avail, 7.5);
  assert.equal(short[0].reqQty, 8);
  assert.equal(short[0].unit, 'کیلو');

  const ok = ctx._findInsufficientStockLines([{ type_id: 10, quantity: 7.5 }], 'wh2');
  assert.equal(ok.length, 0);

  // Wired into both saveNewPurchase and saveInvoiceForm
  assert.match(appJs, /_findInsufficientStockLines\(services,/);
  assert.match(appJs, /_findInsufficientStockLines\(draft\.lines,/);
});

test('SR-03, SR-09 & SR-12: daily register excludes handed-off cheques from cash, separates returns, and keeps real units', () => {
  const dataSrc = extractFunction(financeJs, '_computeDailyRegisterReport');
  const textSrc = extractFunction(financeJs, '_dailyRegisterPlainText');
  const ctx = {
    _db: {
      invoices: [],
      packages: [
        { id: 1, student_id: 1, type_id: 10, total_amount: 1000000, quantity: 2.5, currency: 'تومان', start_date: '1405/10/09' },
        { id: 2, student_id: 1, type_id: 10, total_amount: -200000, quantity: 0.5, currency: 'تومان', start_date: '1405/10/09', sale_return: true },
      ],
      payments: [
        { id: 101, student_id: 1, amount: 300000, currency: 'تومان', date_jalali: '1405/10/09', method: 'نقدی' },
        { id: 102, student_id: 1, amount: 50000000, currency: 'تومان', date_jalali: '1405/10/09', method: 'چک', cheque: { status: 1, amount: 50000000, handed_off: true } },
        { id: 103, student_id: 1, amount: -100000, currency: 'تومان', date_jalali: '1405/10/09', method: 'نقدی' },
      ],
      expenses: [
        { id: 201, amount: 50000000, date_jalali: '1405/10/09', cheque_handoff: { payment_id: 102, status: 'cleared' } },
        { id: 202, amount: 50000, date_jalali: '1405/10/09', category: 'حمل' },
      ],
      package_types: [{ id: 10, label: 'روغن برش', stock_unit: 'کیلو' }],
      financial_accounts: [],
    },
    profitOnCostPct: require('../../app-allocations').profitOnCostPct,
    _dailyRegisterDatePredicate: () => ({ label: 'امروز', sub: '1405/10/09', match: () => true }),
    _costBook: () => ({ forSale: () => null, unitCostAt: () => 0, saleCost: () => 0 }),
    _packageQuantity: r => Number(r?.quantity || 1),
    _mainCurrency: () => 'تومان',
    _moneyCurrency: c => c || 'تومان',
    _stockUnitLabel: pt => pt?.stock_unit || 'عدد',
    _teamCanSeeFinanceAmounts: () => true,
    _thermalReceiptBrand: () => ({ name: 'تست' }),
    fa: n => String(n),
    fmt: n => Number(n || 0).toLocaleString('en-US'),
  };
  vm.createContext(ctx);
  vm.runInContext(dataSrc + '\n' + textSrc, ctx);

  const r = ctx._computeDailyRegisterReport('today');
  assert.equal(r.receivedTotal, 300000); // 50M handed-off cheque excluded!
  assert.equal(r.handoffChequeTotal, 50000000);
  assert.equal(r.handoffChequeCount, 1);
  assert.equal(r.netRegister, 300000 - 100000 - 50000); // 150,000 (not 50,150,000!)
  assert.equal(r.topItems[0].unit, 'کیلو');

  const plain = ctx._dailyRegisterPlainText(r);
  assert.match(plain, /چک واگذارشده به تأمین‌کننده.*غیرنقدی/);
  assert.match(plain, /کیلو/);
});

test('SR-04: _saleInvoicePrefill preserves warehouse_id and decimal quantities', () => {
  const fnSrc = extractFunction(appJs, '_saleInvoicePrefill');
  const els = {
    'np-student-id': { value: '42' },
    'np-current': { value: '100,000' },
    'np-note': { value: 'internal' },
    'np-public-note': { value: 'public' },
  };
  const ctx = {
    document: { getElementById: id => els[id] || null },
    readCalendarDateField: id => (id === 'np-date' ? '1405/10/09' : '1405/10/20'),
    _moneyCurrency: c => c || 'تومان',
    enDigits: s => String(s || ''),
    warehouseSelection: prefix => (prefix === 'np' ? 'wh-branch-2' : null),
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  const pre = ctx._saleInvoicePrefill([{ type_id: 5, label: 'روغن', quantity: 2.5, unit_price: 320000, currency: 'تومان' }]);
  assert.equal(pre.warehouse_id, 'wh-branch-2');
  assert.equal(pre.lines[0].quantity, 2.5);
});

test('SR-05 & SR-07: balanceHtml labels customer credit as بستانکار, fxBooks shown instead of تسویه, and currency mismatch blocked', () => {
  const balSrc = extractFunction(appJs, 'balanceHtml');
  const sumSrc = extractFunction(appJs, '_receiptBalanceSummaryHtml');
  const misSrc = extractFunction(appJs, '_receiptAccountCurrencyMismatch');
  const ctx = {
    _db: { financial_accounts: [{ id: 1, name: 'صندوق تومان', currency: 'تومان' }, { id: 2, name: 'حساب دلار', currency: 'دلار' }] },
    _curShort: () => 'ت',
    _mainCurrency: () => 'تومان',
    _moneyCurrency: c => c || 'تومان',
    fmt: n => Number(n || 0).toLocaleString('en-US'),
    escapeHtml: s => String(s ?? ''),
  };
  vm.createContext(ctx);
  vm.runInContext(balSrc + '\n' + sumSrc + '\n' + misSrc, ctx);

  // SR-05: negative customer balance says بستانکار, never ambiguous طلب
  const creditHtml = ctx.balanceHtml(-500000, false);
  assert.match(creditHtml, /بستانکار/);
  assert.doesNotMatch(creditHtml, /طلب/);

  // SR-07: 0 Toman + 150 USD debt must NOT show تسویه
  const fxSummary = ctx._receiptBalanceSummaryHtml({ balance: 0, fxBooks: [{ currency: 'دلار', balance: 150 }] });
  assert.match(fxSummary.html, /150 دلار/);
  assert.doesNotMatch(fxSummary.html, /تسویه/);

  // SR-07: USD receipt into Toman account is flagged as mismatch; USD into USD is ok
  assert.ok(ctx._receiptAccountCurrencyMismatch(1, 'دلار'));
  assert.equal(ctx._receiptAccountCurrencyMismatch(2, 'دلار'), null);
});

test('SR-06: _tpUndoableDelete stamps updated_at, re-enqueues upsert on undo, and _syncToServer respects undo hold in loop', () => {
  assert.match(appJs, /updated_at: restoredAt/);
  assert.match(appJs, /_enqueueDurableBusinessDelta\(c, \{ \.\.\.r, updated_at: restoredAt \}, 'upsert'\)/);
  assert.match(appJs, /const holdUntil = Number\(window\._tpSyncHoldUntil \|\| 0\);/);
});

test('SR-08: cleared handed-off cheque throws a clear corrective message instead of Sayad confirmation error', () => {
  assert.match(appJs, /previous\?\.status === 'cleared' && status !== 'cleared'/);
  assert.match(appJs, /چک واگذارشدهٔ وصول‌شده به‌صورت مستقیم تغییر وضعیت نمی‌دهد/);
});

test('SR-10, SR-11 & SR-13: invoice export includes returns/refunds, quote initial payment error is clear, paper toggle clears dirty flag', () => {
  assert.match(appJs, /عودت وجه مرجوعی/);
  assert.match(appJs, /اعتبار مرجوعی/);
  assert.match(appJs, /برای پیش‌فاکتور دریافت اولیه نمی‌توان ثبت کرد/);
  assert.match(appJs, /اضافه؛ در فاکتور قطعی بیش از مبلغ نهایی مجاز نیست/);
  assert.match(appJs, /function refreshInvoiceExport\(\) \{[\s\S]*window\._fullpageModalDirty = false;/);
});

test('SR-15: _groupPurchasesHistory does not combine unrelated quantities with one item unit_price', () => {
  const fnSrc = extractFunction(financeJs, '_groupPurchasesHistory');
  const ctx = { fa: n => String(n) };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  const grouped = ctx._groupPurchasesHistory([
    { id: 1, sale_group_id: 'g1', type_label: 'صفحه برش', quantity: 10, unit_price: 85000, total_amount: 850000, initial_cost: 0 },
    { id: 2, sale_group_id: 'g1', type_label: 'تعمیر دریل', quantity: 2, unit_price: 450000, total_amount: 900000, initial_cost: 0 },
  ]);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].total_amount, 1750000);
  assert.equal(grouped[0].quantity, 1);
  assert.equal(grouped[0].unit_price, 0);
  assert.equal(grouped[0].group_summary_label, 'صفحه برش + تعمیر دریل');
});

test('SR-16: _buildSaleOrderReceiptData uses real _saleBalances instead of 0 current_payment', () => {
  const fnSrc = extractFunction(appJs, '_buildSaleOrderReceiptData');
  const pkg1 = { id: 10, student_id: 7, type_id: 1, type_label: 'صفحه برش', quantity: 10, unit_price: 85000, total_amount: 850000, initial_cost: 0, current_payment: 0, currency: 'تومان', date_jalali: '1405/10/09' };
  const pkg2 = { id: 11, student_id: 7, type_id: 2, type_label: 'تعمیر', quantity: 2, unit_price: 450000, total_amount: 900000, initial_cost: 0, current_payment: 0, currency: 'تومان', date_jalali: '1405/10/09' };
  const ctx = {
    allStudents: [{ id: 7, name: 'کارگاه', lname: 'نمونه' }],
    _db: {
      students: [{ id: 7, name: 'کارگاه', lname: 'نمونه' }],
      package_types: [],
      payments: [{ id: 50, student_id: 7, package_id: 10, currency: 'تومان', cheque: { status: 0, amount: 1000000 } }],
    },
    _findSameOrderPackages: () => [pkg1, pkg2],
    _packageQuantity: r => Number(r.quantity || 1),
    _moneyCurrency: c => c || 'تومان',
    _saleBalances: () => [{ p: pkg1, left: 600000 }, { p: pkg2, left: 900000 }],
    _rowsForStudent: () => [{ id: 50, student_id: 7, package_id: 10, currency: 'تومان', cheque: { status: 0, amount: 1000000 } }],
    formatJalali: () => '1405/10/09',
    todayJalali: () => [1405, 10, 9],
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  const data = ctx._buildSaleOrderReceiptData(pkg1);
  assert.equal(data.total, 1750000);
  assert.equal(data.paid, 250000);
  assert.equal(data.remaining, 1500000);
  assert.equal(data.pendingCheque, 1000000);
});

test('SR-17: _computeSaleReturnPlan rejects quantity above sold quantity instead of clamping to full return', () => {
  const fnSrc = extractFunction(appJs, '_computeSaleReturnPlan');
  const ctx = {
    _packageQuantity: p => Number(p.quantity || 1),
    enDigits: s => String(s || ''),
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  const pkg = { id: 1, quantity: 4, unit_price: 85000, total_amount: 340000 };
  assert.equal(ctx._computeSaleReturnPlan(pkg, '5', 'exchange'), null);
  const valid = ctx._computeSaleReturnPlan(pkg, '2', 'exchange');
  assert.ok(valid);
  assert.equal(valid.returnQty, 2);
  assert.equal(valid.fullReturn, false);
});
