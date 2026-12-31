'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {
  calculateDiscountExtraSalesPct,
  calculateProductMargin,
  calculateInvoiceProfit,
} = require('../../app-allocations');

const ROOT = path.join(__dirname, '../..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const appSource = read('app.js');
const financeSource = read('app-finance.js');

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

test('product margin and suggested catalog price match cost * (1 + minMargin) and flag low/loss prices', () => {
  // Cost = 80,000, min margin = 20% -> suggested = 80,000 * 1.2 = 96,000
  const low = calculateProductMargin({ unitCost: 80000, sellingPrice: 95000, minMarginPct: 20, currency: 'تومان' });
  assert.ok(low);
  assert.equal(low.suggestedPrice, 96000);
  assert.equal(low.marginPct.toFixed(2), '18.75');
  assert.equal(low.belowMin, true);
  assert.equal(low.belowCost, false);
  assert.equal(low.status, 'low');

  // Selling below cost -> red loss status
  const loss = calculateProductMargin({ unitCost: 80000, sellingPrice: 75000, minMarginPct: 20, currency: 'تومان' });
  assert.equal(loss.belowCost, true);
  assert.equal(loss.status, 'loss');
  assert.ok(loss.marginPct < 0);

  // Healthy price -> ok
  const ok = calculateProductMargin({ unitCost: 80000, sellingPrice: 110000, minMarginPct: 20, currency: 'تومان' });
  assert.equal(ok.belowMin, false);
  assert.equal(ok.status, 'ok');

  // Rounding UP to currency step: cost 100,100, 30% -> 130,130 -> 131,000 Toman / 140,000 Rial; 101 USD -> 131.3 -> 132
  assert.equal(calculateProductMargin({ unitCost: 100100, sellingPrice: 0, minMarginPct: 30, currency: 'تومان' }).suggestedPrice, 131000);
  assert.equal(calculateProductMargin({ unitCost: 100100, sellingPrice: 0, minMarginPct: 30, currency: 'ریال' }).suggestedPrice, 140000);
  assert.equal(calculateProductMargin({ unitCost: 101, sellingPrice: 0, minMarginPct: 30, currency: 'USD' }).suggestedPrice, 132);

  // Unset minMarginPct -> no guessed suggested price
  const unset = calculateProductMargin({ unitCost: 80000, sellingPrice: 100000, minMarginPct: undefined, currency: 'تومان' });
  assert.equal(unset.hasMinMargin, false);
  assert.equal(unset.suggestedPrice, null);
  assert.equal(unset.belowMin, false);
  assert.equal(unset.marginPct.toFixed(2), '25.00');

  // Product without purchase price -> null (show nothing)
  assert.equal(calculateProductMargin({ unitCost: 0, sellingPrice: 100000, minMarginPct: 20 }), null);
  assert.equal(calculateProductMargin({ unitCost: null, sellingPrice: 100000, minMarginPct: 20 }), null);
});

test('discount extra sales formula equals (prevMargin / nextMargin - 1) * 100', () => {
  // Cost 60, price 100 -> prevMargin 40%; discount 10 -> net 90 -> nextMargin 33.333% -> 0.40 / (1/3) - 1 = 20%
  const extra20 = calculateDiscountExtraSalesPct(0.4, 1 / 3);
  assert.equal(extra20.toFixed(2), '20.00');

  // Cost 70, price 100 -> prevMargin 30%; discount 10 -> net 90 -> nextMargin 2/9 -> 0.30 / (2/9) - 1 = 35%
  const extra35 = calculateDiscountExtraSalesPct(0.3, 2 / 9);
  assert.equal(extra35.toFixed(2), '35.00');

  // Edge cases: no reduction, zero or negative nextMargin
  assert.equal(calculateDiscountExtraSalesPct(0.3, 0.3), null);
  assert.equal(calculateDiscountExtraSalesPct(0.3, 0), null);
  assert.equal(calculateDiscountExtraSalesPct(0.3, -0.1), null);
  assert.equal(calculateDiscountExtraSalesPct(-0.1, -0.2), null);
});

test('invoice profit handles line discounts, invoice-level discount share, loss/low alerts, and unpriced items', () => {
  const res = calculateInvoiceProfit({
    lines: [
      // Line 1: gross 200,000, line discount 20,000 -> eligible 180,000; cost = 2 * 70,000 = 140,000
      { gross: 200000, discount: 20000, quantity: 2, unitCost: 70000 },
      // Line 2: gross 100,000, no line discount -> eligible 100,000; cost = 1 * 90,000 = 90,000
      { gross: 100000, discount: 0, quantity: 1, unitCost: 90000 },
      // Line 3: no purchase cost -> ignored in margin totals
      { gross: 50000, discount: 0, quantity: 1, unitCost: null },
    ],
    // Invoice discount 33,000 distributed proportionally across eligible (180k, 100k, 50k = 330k -> 10% each!)
    invoiceDiscount: 33000,
    minMarginPct: 20,
    currency: 'تومان',
  });

  // Line 1: eligible 180k, share 18k -> net 162k, cost 140k -> profit 22k, profit on cost 15.71% (< 20% -> low)
  assert.equal(res.lines[0].hasCost, true);
  assert.equal(res.lines[0].invoiceDiscountShare, 18000);
  assert.equal(res.lines[0].netRevenue, 162000);
  assert.equal(res.lines[0].profit, 22000);
  assert.equal(res.lines[0].marginPct.toFixed(2), '15.71');
  assert.equal(res.lines[0].status, 'low');
  // prevMargin = (200-140)/200 = 0.30, nextMargin = 22/162 -> 0.30 / (22/162) - 1 = 120.91%
  assert.equal(res.lines[0].extraSalesPct.toFixed(2), '120.91');

  // Line 2: eligible 100k, share 10k -> net 90k, cost 90k -> profit 0, margin 0% (< 20% -> low, nextMargin=0 -> extraSalesPct null)
  assert.equal(res.lines[1].invoiceDiscountShare, 10000);
  assert.equal(res.lines[1].netRevenue, 90000);
  assert.equal(res.lines[1].profit, 0);
  assert.equal(res.lines[1].marginPct, 0);
  assert.equal(res.lines[1].status, 'low');
  assert.equal(res.lines[1].extraSalesPct, null);

  // Line 3: unpriced -> hasCost false
  assert.equal(res.lines[2].hasCost, false);
  assert.equal(res.lines[2].status, 'none');

  // Totals only aggregate priced lines (Line 1 + Line 2)
  assert.equal(res.pricedLineCount, 2);
  assert.equal(res.unpricedLineCount, 1);
  assert.equal(res.pricedRevenue, 252000);
  assert.equal(res.pricedCost, 230000);
  assert.equal(res.totalProfit, 22000);
  assert.equal(res.totalMarginPct.toFixed(2), '9.57');
  assert.equal(res.status, 'low');

  // Negative profit -> red loss status
  const lossRes = calculateInvoiceProfit({
    lines: [{ gross: 100000, discount: 0, quantity: 1, unitCost: 80000 }],
    invoiceDiscount: 25000,
    minMarginPct: 20,
  });
  assert.equal(lossRes.lines[0].profit, -5000);
  assert.equal(lossRes.lines[0].status, 'loss');
  assert.equal(lossRes.status, 'loss');

  // All items without purchase cost -> status none
  const noCost = calculateInvoiceProfit({
    lines: [{ gross: 100000, discount: 0, quantity: 1, unitCost: null }],
    invoiceDiscount: 0,
    minMarginPct: 20,
  });
  assert.equal(noCost.pricedLineCount, 0);
  assert.equal(noCost.totalProfit, null);
  assert.equal(noCost.status, 'none');
});

test('invoice form renders line margins, total profit, discount volume hint, unset notice, and hides for non-finance staff', () => {
  function makeEl(tag) {
    const el = {
      tag,
      hidden: false,
      className: '',
      innerHTML: '',
      children: [],
      attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; },
      querySelector(sel) { return sel === '.invoice-line-margin' ? this.children.find(c => c.className.includes('invoice-line-margin')) || null : null; },
      appendChild(child) { this.children.push(child); return child; },
      after(child) { this.parent?.children.push(child); },
    };
    return el;
  }

  function runRender({ isStaff = false, perms = [], minMarginPct, discount = 20000, hasPurchase = true, currency = 'تومان' }) {
    const fs1 = makeEl('fieldset');
    const fs2 = makeEl('fieldset');
    const summaryEl = makeEl('div');
    summaryEl.id = 'invoice-margin-summary';

    const ctx = createVm([[appSource, [
      'enDigits', 'faDigits', 'invoiceQuantityThousandths', 'invoiceLineGross',
      '_financePolicy', '_canViewFinanceMargin', '_fmtMarginPct', '_renderInvoiceProfitSummary',
    ]]], {
      _db: {
        meta: {
          mainCurrency: 'تومان',
          finance_policy: minMarginPct !== undefined ? { min_margin_pct: minMarginPct } : undefined,
        },
      },
      META: {
        mainCurrency: 'تومان',
        finance_policy: minMarginPct !== undefined ? { min_margin_pct: minMarginPct } : undefined,
      },
      _isTeamGuest: () => isStaff,
      _teamPerm: key => perms.includes(key),
      _mainCurrency: () => 'تومان',
      _getAppLanguage: () => 'fa',
      _invoiceText: fa => fa,
      fmt: n => String(n),
      escapeHtml: s => String(s),
      _lastPurchasePrices: () => hasPurchase ? new Map([['1', { price: 70000 }]]) : new Map(),
      document: {
        createElement: tag => makeEl(tag),
        getElementById: id => id === 'invoice-margin-summary' ? summaryEl : null,
        querySelectorAll: sel => sel === '#invoice-lines fieldset' ? [fs1, fs2] : [],
      },
    });

    ctx._renderInvoiceProfitSummary({
      currency,
      discount: 0,
      lines: [
        { type_id: '1', quantity: '2', unit_price: 100000, discount, unit: 'count' },
        { type_id: '2', quantity: '1', unit_price: 50000, discount: 0, unit: 'count' },
      ],
    }, true);
    return { fs1, fs2, summaryEl };
  }

  // 1. Owner with purchase price and discount -> shows line 1 margin, low warning, extra sales, total; hides line 2 (no purchase price)
  const owner = runRender({ isStaff: false, minMarginPct: 35, discount: 20000 });
  const m1 = owner.fs1.querySelector('.invoice-line-margin');
  assert.ok(m1 && !m1.hidden);
  assert.match(m1.className, /is-low/);
  assert.match(m1.innerHTML, /سود این ردیف/);
  assert.match(m1.innerHTML, /بیشتر بفروشی/);
  assert.equal(owner.fs2.querySelector('.invoice-line-margin'), null);
  assert.equal(owner.summaryEl.hidden, false);
  assert.match(owner.summaryEl.innerHTML, /سود کل فاکتور/);

  // 2. Unset min_margin_pct -> shows «در تنظیمات وارد کن», does NOT guess a warning
  const unset = runRender({ isStaff: false, minMarginPct: undefined, discount: 0 });
  assert.match(unset.summaryEl.innerHTML, /در تنظیمات وارد کن/);
  assert.doesNotMatch(unset.fs1.querySelector('.invoice-line-margin').className, /is-low/);

  // 3. Staff WITHOUT financial permission -> sees NOTHING
  const nonFinStaff = runRender({ isStaff: true, perms: ['todolist', 'students'], minMarginPct: 35, discount: 20000 });
  assert.equal(nonFinStaff.fs1.querySelector('.invoice-line-margin'), null);
  assert.equal(nonFinStaff.summaryEl.hidden, true);

  // 4. Staff WITH financial permission (payments) -> sees margin and total
  const finStaff = runRender({ isStaff: true, perms: ['payments'], minMarginPct: 35, discount: 20000 });
  assert.ok(finStaff.fs1.querySelector('.invoice-line-margin'));
  assert.equal(finStaff.summaryEl.hidden, false);

  // 5. Foreign currency -> hidden (purchase prices are in main currency)
  const fx = runRender({ isStaff: false, currency: 'USD' });
  assert.equal(fx.summaryEl.hidden, true);

  // 6. No purchase prices at all -> hidden
  const noBuy = runRender({ isStaff: false, hasPurchase: false });
  assert.equal(noBuy.summaryEl.hidden, true);
});

test('product catalog margin state marks low/loss prices and shows nothing without purchase price', () => {
  const ctx = createVm([
    [appSource, ['faDigits', '_fmtMarginPct', '_pkgTypePrice']],
    [financeSource, ['_serviceCatalogMarginState']],
  ], {
    _mainCurrency: () => 'تومان',
    _getAppLanguage: () => 'fa',
    _invoiceText: fa => fa,
    fmt: n => String(n),
  });

  // Below min margin (cost 80k, price 95k, min 20% -> suggested 96k)
  const low = ctx._serviceCatalogMarginState(1, 95000, { price: 80000 }, 20);
  assert.equal(low.rowClass, ' is-low');
  assert.match(low.html, /96000/);
  assert.match(low.html, /کمتر از حداقل سود/);

  // Below cost (loss)
  const loss = ctx._serviceCatalogMarginState(2, 70000, { price: 80000 }, 20);
  assert.equal(loss.rowClass, ' is-loss');
  assert.match(loss.html, /زیر قیمت خرید/);

  // Above min margin
  const ok = ctx._serviceCatalogMarginState(3, 120000, { price: 80000 }, 20);
  assert.equal(ok.rowClass, '');
  assert.match(ok.html, /96000/);

  // Without purchase price -> empty
  const none = ctx._serviceCatalogMarginState(4, 120000, null, 20);
  assert.deepEqual(JSON.parse(JSON.stringify(none)), { rowClass: '', html: '' });
});

test('invoice save payload is unchanged when line margins and total profit are displayed', () => {
  const fields = {
    'invoice-customer': { value: 'علی', dataset: { selected: '7' } },
    'invoice-date': { value: '1405/09/20' },
    'invoice-due': { value: '' },
    'invoice-currency': { value: 'تومان' },
    'invoice-discount': { value: '10000' },
    'invoice-initial': { value: '0' },
    'invoice-method': { value: 'نقدی' },
    'invoice-account': { value: '' },
    'invoice-internal': { value: '' },
    'invoice-description': { value: '' },
  };
  const outEl = { textContent: '' };
  const lineFs = {
    children: [],
    querySelector: sel => ({
      '[data-invoice-line="type_id"]': { value: 'قهوه', dataset: { selected: '1' } },
      '[data-invoice-line="quantity"]': { value: '2' },
      '[data-invoice-line="unit_price"]': { value: '100000' },
      '[data-invoice-line="discount"]': { value: '20000' },
      output: outEl,
      '.invoice-line-margin': lineFs.children[0] || null,
    })[sel],
    appendChild(child) { this.children.push(child); },
  };
  outEl.after = child => lineFs.children.push(child);
  const summaryEl = { hidden: true, innerHTML: '', className: '' };
  const totalEl = { textContent: '' };

  const ctx = createVm([[appSource, [
    'enDigits', 'faDigits', '_invoiceInteger', 'invoiceQuantityThousandths', 'invoiceLineGross',
    '_readInvoiceForm', 'refreshInvoiceTotals', '_financePolicy', '_canViewFinanceMargin',
    '_fmtMarginPct', '_renderInvoiceProfitSummary',
  ]]], {
    _invoiceEditingId: 'inv-margin-invariance',
    _invoiceSourceQuote: null,
    _db: {
      meta: { mainCurrency: 'تومان', finance_policy: { min_margin_pct: 25 } },
      package_types: [{ id: 1, label: 'قهوه', unit: 'count', unit_label: '' }],
    },
    META: { mainCurrency: 'تومان', finance_policy: { min_margin_pct: 25 } },
    _isTeamGuest: () => false,
    _mainCurrency: () => 'تومان',
    _getAppLanguage: () => 'fa',
    _invoiceText: fa => fa,
    fmt: n => String(n),
    escapeHtml: s => String(s),
    _lastPurchasePrices: () => new Map([['1', { price: 70000 }]]),
    readCalendarDateField: id => fields[id]?.value || '',
    document: {
      createElement: () => ({ className: '', innerHTML: '', hidden: false, setAttribute() {} }),
      getElementById: id => id === 'invoice-total' ? totalEl : id === 'invoice-margin-summary' ? summaryEl : fields[id] || null,
      querySelectorAll: sel => sel === '#invoice-lines fieldset' ? [lineFs] : sel === '#invoice-lines fieldset output' ? [outEl] : [],
    },
  });

  const before = JSON.parse(JSON.stringify(ctx._readInvoiceForm()));
  ctx.refreshInvoiceTotals();
  const after = JSON.parse(JSON.stringify(ctx._readInvoiceForm()));

  assert.deepEqual(after, before);
  assert.equal(summaryEl.hidden, false);
});
