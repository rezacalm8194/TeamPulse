// گزارش «بستن صندوق امروز» (فروش، تفکیک روش دریافت، چک در جریان، استرداد، هزینه، پرفروش‌ها و چاپ)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { createCostBook } = require('../../app-allocations');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const appSrc = read('app.js');
const financeSrc = read('app-finance.js');
const cssSrc = read('app.css');

const extractFn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `function ${name} not found`);
  return source.slice(start, source.indexOf('\n}', start) + 2);
};

test('_computeDailyRegisterReport accurately computes sales, payment mix, refunds, pending cheques, expenses, and top sellers', () => {
  const db = {
    package_types: [
      { id: 1, label: 'کمربند ایمنی', buy_price: 300000 },
      { id: 2, label: 'دستکش کار' },
    ],
    purchases: [
      { id: 1, date_jalali: '1405/10/01', currency: 'تومان', items: [{ type_id: 2, unit_price: 60000 }] },
    ],
    financial_accounts: [
      { id: 10, name: 'بانک ملت' },
      { id: 11, name: 'صندوق نقدی' },
    ],
    invoices: [
      {
        id: 'inv-1', status: 'final', date_jalali: '1405/10/05', currency: 'تومان', total_amount: 1000000,
        lines: [{ type_id: 1, name: 'کمربند ایمنی', quantity: 2, unit_price: 500000, discount: 0, net: 1000000 }],
      },
    ],
    packages: [
      { id: 50, student_id: 9, type_id: 2, quantity: 3, unit_price: 100000, total_amount: 300000, currency: 'تومان', start_date: '1405/10/05', created_at: '2026-12-26T10:00:00.000Z' },
      // فروش دیروز نباید در امروز حساب شود
      { id: 51, student_id: 9, type_id: 2, quantity: 1, unit_price: 100000, total_amount: 100000, currency: 'تومان', start_date: '1405/10/04', created_at: '2026-12-25T10:00:00.000Z' },
    ],
    payments: [
      { id: 1, student_id: 9, amount: 700000, currency: 'تومان', date_jalali: '1405/10/05', method: 'کارت‌خوان', account_id: 10 },
      { id: 2, student_id: 9, amount: 300000, currency: 'تومان', date_jalali: '1405/10/05', method: 'نقدی', account_id: 11 },
      { id: 3, student_id: 9, amount: -100000, currency: 'تومان', date_jalali: '1405/10/05', method: 'نقدی', account_id: 11 },
      { id: 4, student_id: 9, amount: 0, currency: 'تومان', date_jalali: '1405/10/05', cheque: { status: 0, amount: 400000, due: '1405/11/01' } },
    ],
    expenses: [
      { id: 1, amount: 50000, currency: 'تومان', date_jalali: '1405/10/05' },
    ],
  };

  const ctx = vm.createContext({
    profitOnCostPct: require('../../app-allocations').profitOnCostPct,
    _db: db,
    _mainCurrency: () => 'تومان',
    _moneyCurrency: c => c || 'تومان',
    _packageQuantity: p => Math.max(1, Number(p.quantity || 1)),
    todayJalali: () => [1405, 10, 5],
    formatJalali: (y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`,
    _jalaliKey: d => Number(String(d || '').replace(/\D/g, '') || 0),
    escapeHtml: String,
    fmt: n => Number(n).toLocaleString('en-US'),
    fa: String,
    _thermalReceiptBrand: () => ({ name: 'فروشگاه ایمنی' }),
    _costBook: () => createCostBook({ types: db.package_types, packages: db.packages, purchases: db.purchases, dayOf: d => ctx._jalaliKey(d) || null }),
  });

  vm.runInContext([
    extractFn(financeSrc, '_dailyRegisterDatePredicate'),
    extractFn(financeSrc, '_computeDailyRegisterReport'),
    extractFn(financeSrc, '_dailyRegisterPlainText'),
    extractFn(financeSrc, '_dailyRegisterPrintHtml'),
  ].join('\n'), ctx);

  const r = ctx._computeDailyRegisterReport('today', [1405, 10, 5]);
  assert.equal(r.salesTotal, 1300000);
  assert.equal(r.salesCount, 2);
  assert.equal(r.receivedTotal, 1000000);
  assert.equal(r.refundTotal, 100000);
  assert.equal(r.pendingChequeTotal, 400000);
  assert.equal(r.pendingChequeCount, 1);
  assert.equal(r.expenseTotal, 50000);
  assert.equal(r.netRegister, 850000); // 1,000,000 - 100,000 - 50,000
  assert.equal(r.methods[0].label, 'کارت‌خوان');
  assert.equal(r.methods[0].pct, 70);
  assert.equal(r.methods[1].label, 'نقدی');
  assert.equal(r.methods[1].pct, 30);
  assert.equal(r.topItems[0].name, 'کمربند ایمنی');
  assert.equal(r.topItems[0].total, 1000000);
  // سود تقریبی فروش: کمربند (2 * 300,000 = 600,000) + دستکش (3 * 60,000 = 180,000) => بهای تمام‌شده 780,000 => سود 520,000 (40%)
  assert.equal(r.hasProfitData, true);
  assert.equal(r.cogsTotal, 780000);
  assert.equal(r.grossProfit, 520000);
  assert.equal(r.profitMarginPct, 67); // سود روی خرید: ۴۰ از ۶۰
  assert.equal(r.unpricedItemsCount, 0);

  const text = ctx._dailyRegisterPlainText(r);
  assert.match(text, /فروشگاه ایمنی/);
  assert.match(text, /1,300,000 تومان/);
  assert.match(text, /850,000 تومان/);
  assert.match(text, /سود تقریبی فروش: 520,000 تومان/);
  assert.match(text, /کارت‌خوان/);

  const html = ctx._dailyRegisterPrintHtml(r);
  assert.match(html, /size:80mm 297mm/);
  assert.match(html, /کمربند ایمنی/);
});

test('the month range also matches dates stored with Persian digits', () => {
  const ctx = vm.createContext({
    formatJalali: (y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`,
    _jalaliKey: d => Number(String(d || '').replace(/[۰-۹]/g, x => '۰۱۲۳۴۵۶۷۸۹'.indexOf(x)).replace(/\D/g, '') || 0),
  });
  vm.runInContext(extractFn(financeSrc, '_dailyRegisterDatePredicate'), ctx);
  const { match } = ctx._dailyRegisterDatePredicate('month', [1405, 10, 8]);
  assert.deepEqual(['۱۴۰۵/۱۰/۰۳', '1405/10/30', '۱۴۰۵/۰۹/۳۰', '1404/10/03', ''].map(match), [true, true, false, false, false]);
});

test('daily register entry points, lazy loader, and responsive CSS are wired', () => {
  assert.match(appSrc, /'openDailyRegisterModal'/);
  assert.match(appSrc, /صندوق امروز/);
  assert.match(financeSrc, /openDailyRegisterModal\('today'\)/);
  assert.match(cssSrc, /\.dreg-kpi-grid/);
  assert.match(cssSrc, /\.dreg-mix-bar/);
});
