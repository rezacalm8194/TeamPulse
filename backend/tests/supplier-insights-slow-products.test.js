'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {
  analyzeSupplierProfile,
  findSlowMovingProducts,
} = require('../../app-allocations');

const ROOT = path.join(__dirname, '../..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const appSource = read('app.js');
const suppliersSource = read('app-suppliers.js');
const financeSource = read('app-finance.js');
const extraSource = read('app-extra.js');

function extractFunction(source, name) {
  const match = source.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^}', 'm'));
  assert.ok(match, 'missing function: ' + name);
  return match[0];
}

function createVm(sources, extra = {}) {
  const ctx = { ...extra };
  vm.createContext(ctx);
  vm.runInContext(read('app-allocations.js'), ctx);
  for (const [src, names] of sources) {
    vm.runInContext(names.map(name => extractFunction(src, name)).join('\n'), ctx);
  }
  return ctx;
}

const dayMap = {
  '1405/01/01': 1000,
  '1405/01/31': 1030,
  '1405/02/01': 1031,
  '1405/02/16': 1046,
  '1405/05/01': 1124,
  '1405/06/01': 1155,
  '1405/06/31': 1185,
  '1405/08/25': 1240,
  '1405/09/01': 1246,
  '1405/09/19': 1264,
  '1405/09/20': 1265,
};
const dayFn = d => (d && Object.prototype.hasOwnProperty.call(dayMap, d) ? dayMap[d] : null);

test('analyzeSupplierProfile computes multi-supplier comparison, average payment terms, and price trend', () => {
  const products = [
    { id: 1, label: 'قهوه عربیکا' },
    { id: 2, label: 'شیر تازه' },
    { id: 3, label: 'شکر' },
  ];
  const purchases = [
    // Supplier 10: coffee previous 80k -> latest 90k (+12.5% up), payment terms: 30d and 15d -> avg 23d
    { id: 1, supplier_id: 10, date_jalali: '1405/01/01', due_date_jalali: '1405/01/31', items: [{ type_id: 1, unit_price: 80000 }] },
    { id: 2, supplier_id: 10, date_jalali: '1405/02/01', due_date_jalali: '1405/02/16', items: [{ type_id: 1, unit_price: 90000 }, { type_id: 2, unit_price: 55000 }] },
    // Supplier 20: coffee 100k (so supplier 10 is 10% cheaper!), milk 50k (so supplier 10 is 10% pricier)
    { id: 3, supplier_id: 20, date_jalali: '1405/02/01', due_date_jalali: '1405/02/16', items: [{ type_id: 1, unit_price: 100000 }, { type_id: 2, unit_price: 50000 }] },
    // Cancelled & foreign currency purchases must be ignored
    { id: 4, supplier_id: 10, status: 'cancelled', date_jalali: '1405/06/01', items: [{ type_id: 1, unit_price: 1000 }] },
    { id: 5, supplier_id: 20, currency: 'USD', date_jalali: '1405/06/01', items: [{ type_id: 1, unit_price: 5 }] },
    // Sugar bought only from supplier 10 -> not in multi-supplier comparisons
    { id: 6, supplier_id: 10, date_jalali: '1405/06/01', items: [{ type_id: 3, unit_price: 40000 }] },
  ];

  const res = analyzeSupplierProfile({
    supplierId: 10,
    purchases,
    products,
    mainCurrency: 'تومان',
    jalaliDayNumFn: dayFn,
  });

  // Payment terms: (30 + 15) / 2 = 22.5 -> 23 days
  assert.equal(res.avgPaymentTermDays, 23);
  assert.equal(res.termSampleCount, 2);

  // Comparisons: 2 multi-supplier items (coffee cheaper 10%, milk pricier 10%); sugar excluded
  assert.equal(res.comparisons.length, 2);
  assert.ok(res.bestCheaperHighlight);
  assert.equal(res.bestCheaperHighlight.productName, 'قهوه عربیکا');
  assert.equal(res.bestCheaperHighlight.relation, 'cheaper');
  assert.equal(res.bestCheaperHighlight.cheaperPct.toFixed(1), '10.0');

  const milk = res.comparisons.find(c => c.productId === '2');
  assert.equal(milk.relation, 'pricier');
  assert.equal(milk.diffPct.toFixed(1), '10.0');

  // Price trend: coffee went from 80k -> 90k (+12.5%)
  assert.equal(res.priceTrends.length, 1);
  assert.equal(res.priceTrends[0].productId, '1');
  assert.equal(res.priceTrends[0].direction, 'up');
  assert.equal(res.priceTrends[0].changePct.toFixed(1), '12.5');
});

test('_supplierInsightsHtml renders headline cheaper sentence, payment term, trend, and respects money permission', () => {
  const ctx = createVm([
    [appSource, ['faDigits', '_fmtMarginPct']],
    [suppliersSource, ['_supplierInsightsHtml']],
  ], {
    _db: {
      package_types: [{ id: 1, label: 'قهوه' }],
      purchases: [
        { id: 1, supplier_id: 10, date_jalali: '1405/01/01', due_date_jalali: '1405/01/31', items: [{ type_id: 1, unit_price: 80000 }] },
        { id: 2, supplier_id: 10, date_jalali: '1405/02/01', due_date_jalali: '1405/02/16', items: [{ type_id: 1, unit_price: 90000 }] },
        { id: 3, supplier_id: 20, date_jalali: '1405/02/01', items: [{ type_id: 1, unit_price: 100000 }] },
      ],
    },
    _suppliersSeeMoney: () => true,
    _mainCurrency: () => 'تومان',
    _getAppLanguage: () => 'fa',
    _invoiceText: fa => fa,
    _jalaliDayNum: dayFn,
    _resolvePackageType: id => ({ id: Number(id) }),
    fmt: n => String(n),
    escapeHtml: s => String(s),
  });

  const html = ctx._supplierInsightsHtml(10);
  assert.match(html, /برای کالای <strong>قهوه<\/strong> این تأمین‌کننده <strong>۱۰٪<\/strong> ارزان‌تر است/);
  assert.match(html, /میانگین مهلت پرداخت/);
  assert.match(html, /23 روز/);
  assert.match(html, /۱۲٫۵٪ گران‌تر/);

  // Hidden when money viewing is disabled
  ctx._suppliersSeeMoney = () => false;
  assert.equal(ctx._supplierInsightsHtml(10), '');
});

test('findSlowMovingProducts detects products with purchases and >= threshold days since last sale', () => {
  const products = [
    { id: 1, label: 'کالای کم‌فروش' },
    { id: 2, label: 'کالای پرفروش' },
    { id: 3, label: 'کالای بدون خرید' },
    { id: 4, label: 'خریده شده بدون فروش قدیمی' },
    { id: 5, label: 'تازه خریده‌شده' },
  ];
  const purchases = [
    { id: 1, supplier_id: 50, date_jalali: '1405/01/01', items: [{ type_id: 1, unit_price: 60000 }, { type_id: 4, unit_price: 70000 }] },
    { id: 2, supplier_id: 50, date_jalali: '1405/06/01', items: [{ type_id: 2, unit_price: 50000 }] },
    { id: 3, supplier_id: 50, date_jalali: '1405/09/19', items: [{ type_id: 5, unit_price: 40000 }] },
  ];
  const packages = [
    // Product 1: last sold 1405/05/01 -> today 1405/09/20 (1265 - 1124 = 141 days >= 90 -> SLOW)
    { id: 101, type_id: 1, student_id: 7, start_date: '1405/02/01' },
    { id: 102, type_id: 1, student_id: 8, start_date: '1405/05/01' },
    { id: 103, type_id: 1, student_id: 7, start_date: '1405/01/31' },
    // Product 2: sold 1405/08/25 -> 25 days ago (< 90 -> NOT slow)
    { id: 104, type_id: 2, student_id: 9, start_date: '1405/08/25' },
    // Product 3: no purchase -> NOT slow
    { id: 105, type_id: 3, student_id: 9, start_date: '1405/01/01' },
  ];

  const slow90 = findSlowMovingProducts({
    products,
    purchases,
    packages,
    todayDayNum: dayFn('1405/09/20'),
    thresholdDays: 90,
    mainCurrency: 'تومان',
    jalaliDayNumFn: dayFn,
  });

  // Should contain Product 4 (never sold, bought 265d ago) and Product 1 (last sold 141d ago)
  assert.deepEqual(slow90.map(x => x.productId), ['4', '1']);
  const p1 = slow90.find(x => x.productId === '1');
  assert.equal(p1.daysSinceLastSale, 141);
  assert.equal(p1.minLossPrice, 60000);
  assert.equal(p1.lastSupplierId, '50');
  assert.equal(p1.isApproximate, true);
  assert.deepEqual(p1.buyerStudentIds, ['8', '7']);

  const p4 = slow90.find(x => x.productId === '4');
  assert.equal(p4.neverSold, true);
  assert.equal(p4.daysSinceLastBuy, 265);
  assert.deepEqual(p4.buyerStudentIds, []);

  // With threshold 20 days, Product 2 (25 days ago) also appears
  const slow20 = findSlowMovingProducts({
    products,
    purchases,
    packages,
    todayDayNum: dayFn('1405/09/20'),
    thresholdDays: 20,
    mainCurrency: 'تومان',
    jalaliDayNumFn: dayFn,
  });
  assert.ok(slow20.some(x => x.productId === '2'));
  // Freshly bought Product 5 (1 day ago) is still NOT slow
  assert.equal(slow20.some(x => x.productId === '5'), false);
});

test('catalog slow-moving panel marks approximate nature, wires group follow-up, respects _financePolicy and permissions', () => {
  const ctx = createVm([
    [appSource, ['faDigits', '_fmtMarginPct', '_financePolicy']],
    [financeSource, ['_serviceCatalogSlowState']],
  ], {
    window: {},
    PKG_TYPES: [{ id: 1, label: 'قهوه دمی' }],
    _db: {
      meta: { mainCurrency: 'تومان' },
      students: [
        { id: 7, name: 'سارا', lname: '', is_client: true },
        { id: 50, name: 'پخش سپید', lname: '', is_supplier: true },
      ],
      purchases: [{ id: 1, supplier_id: 50, date_jalali: '1405/01/01', items: [{ type_id: 1, unit_price: 60000 }] }],
      packages: [{ id: 101, type_id: 1, student_id: 7, start_date: '1405/05/01' }],
    },
    META: { mainCurrency: 'تومان' },
    _isTeamGuest: () => false,
    _isClientStudent: s => !!s.is_client,
    _canCreateFollowups: () => true,
    _mainCurrency: () => 'تومان',
    _getAppLanguage: () => 'fa',
    _invoiceText: fa => fa,
    _todayJalaliStr: () => '1405/09/20',
    _jalaliDayNum: dayFn,
    _resolvePackageType: id => ({ id: Number(id) }),
    _tpOnclickStr: s => String(s),
    fmt: n => String(n),
    escapeHtml: s => String(s),
  });

  const lastBuys = new Map([['1', { price: 60000 }]]);
  const res = ctx._serviceCatalogSlowState(true, lastBuys, 90);
  assert.equal(res.items.length, 1);
  assert.match(res.html, /تقریبی است — چون موجودی انبار ثبت نمی‌شود/);
  assert.match(res.html, /پیگیری گروهی/);
  assert.match(res.html, /فروش تا قیمت خرید/);
  assert.match(res.html, /60000/);
  assert.match(res.html, /تهاتر یا تعویض با تأمین‌کننده/);
  assert.match(res.html, /پخش سپید/);
  // Unset money_cost_monthly_pct -> asks to set in Settings instead of guessing
  assert.match(res.html, /در تنظیمات وارد کن/);

  // Non-finance staff -> sees nothing
  const hidden = ctx._serviceCatalogSlowState(false, lastBuys, 90);
  assert.equal(hidden.items.length, 0);
  assert.equal(hidden.html, '');

  // Verify openBulkFollowup accepts optional studentIds filter and pre-filled title
  assert.match(extractFunction(extraSource, 'openBulkFollowup'), /async function openBulkFollowup\(opts = null\)/);
  assert.match(extractFunction(extraSource, 'openBulkFollowup'), /opts\.studentIds/);
});