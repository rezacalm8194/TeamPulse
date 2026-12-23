'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const appHtml = fs.readFileSync(path.join(root, 'app.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const financeJs = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
const suppliersJs = fs.readFileSync(path.join(root, 'app-suppliers.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'app.css'), 'utf8');

function functionText(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, `function ${name} not found`);
  const bodyStart = source.indexOf('{', source.indexOf(')', start));
  assert.ok(bodyStart >= 0, `body of ${name} not found`);
  let depth = 0;
  for (let i = bodyStart; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated function ${name}`);
}

test('optional item_kind helpers normalize Persian and English service/product values', () => {
  const ctx = vm.createContext({});
  for (const fn of ['_pkgTypeItemKind', '_pkgTypeItemKindPatch', '_pkgTypeItemKindLabel']) {
    vm.runInContext(functionText(appJs, fn), ctx);
  }
  assert.equal(ctx._pkgTypeItemKind('service'), 'service');
  assert.equal(ctx._pkgTypeItemKind('خدمت'), 'service');
  assert.equal(ctx._pkgTypeItemKind('product'), 'product');
  assert.equal(ctx._pkgTypeItemKind('کالا'), 'product');
  assert.equal(ctx._pkgTypeItemKind('محصول'), 'product');
  assert.equal(ctx._pkgTypeItemKind(''), '');
  assert.equal(ctx._pkgTypeItemKind('other'), '');
  assert.equal(ctx._pkgTypeItemKindLabel('service'), 'خدمت');
  assert.equal(ctx._pkgTypeItemKindLabel('product'), 'کالا');
  assert.equal(ctx._pkgTypeItemKindLabel(''), '');
  assert.equal(ctx._pkgTypeItemKindPatch({}).item_kind, undefined);
  assert.equal(ctx._pkgTypeItemKindPatch({ item_kind: 'کالا' }).item_kind, 'product');
});

test('suppliersTabsHtml renders clean main tabs and nests buys/payments under suppliers section', () => {
  let supOn = true;
  const ctx = vm.createContext({ _suppliersModuleOn: () => supOn });
  vm.runInContext(functionText(suppliersJs, 'suppliersTabsHtml'), ctx);
  vm.runInContext(functionText(suppliersJs, 'supplierAccountTabsHtml'), ctx);

  const htmlOn = ctx.suppliersTabsHtml('catalog');
  assert.match(htmlOn, /کالا و خدمات/);
  assert.match(htmlOn, /تأمین‌کنندگان/);
  assert.equal((htmlOn.match(/role="tab"/g) || []).length, 2);

  const htmlDebts = ctx.suppliersTabsHtml('debts');
  assert.match(htmlDebts, /class="active"[^>]*aria-selected="true"[^>]*_tpSuppliersTab\('suppliers',1\)/);
  assert.match(htmlDebts, /لیست/);
  assert.match(htmlDebts, /خریدها/);
  assert.match(htmlDebts, /پرداخت‌ها/);
  assert.match(htmlDebts, /مانده حساب‌ها/);
  assert.match(htmlDebts, /صورتحساب‌ها/);
  assert.match(htmlDebts, /sup-subtab-btn active"[^>]*aria-selected="true"[^>]*_tpSuppliersTab\('debts',1\)/);

  const subTabs = ctx.supplierAccountTabsHtml('debts');
  assert.match(subTabs, /پرداخت‌ها/);
  assert.match(subTabs, /مانده حساب‌ها/);
  assert.match(subTabs, /صورتحساب‌های دریافتی/);

  supOn = false;
  const htmlOff = ctx.suppliersTabsHtml('catalog');
  assert.equal((htmlOff.match(/role="tab"/g) || []).length, 1);
  assert.match(htmlOff, /کالا و خدمات/);
});

test('nav label, Excel import kind column, and CSS styles are wired cleanly', () => {
  assert.match(appHtml, /data-page="suppliers"[^>]*title="تأمین و خدمات"[\s\S]*<span>تأمین و خدمات<\/span>/);
  assert.match(appJs, /suppliers:\s*'تأمین و خدمات'/);
  assert.match(appJs, /page !== 'suppliers' && WORKSPACE_MODULES\.some/);
  assert.match(financeJs, /kind:\s*find\(|\['kind', c => \/\(\^نوع/);
  assert.match(financeJs, /saveServiceProductKind/);
  assert.match(suppliersJs, /async function _renderSuppliersCatalogTab/);
  assert.match(css, /\.sup-cat-kpis/);
  assert.match(css, /\.sup-kind-pill/);
});

test('_calcBulkNewPrice computes percent/fixed updates with rounding and non-negative clamp', () => {
  const ctx = vm.createContext({});
  vm.runInContext(functionText(financeJs, '_roundNewPrice') + '\n' + functionText(financeJs, '_calcBulkNewPrice'), ctx);
  assert.equal(ctx._calcBulkNewPrice(1000000, 'percent', 15, 0), 1150000);
  assert.equal(ctx._calcBulkNewPrice(1230000, 'percent', 10, 50000), 1350000);
  assert.equal(ctx._calcBulkNewPrice(500000, 'fixed', 75000, 10000), 580000);
  assert.equal(ctx._calcBulkNewPrice(100000, 'fixed', -200000, 0), 0);
  // Rounding never makes a cheap item free or moves its price the wrong way.
  assert.equal(ctx._calcBulkNewPrice(1000, 'percent', -10, 10000), 900);
  assert.equal(ctx._calcBulkNewPrice(500, 'percent', 10, 1000000), 550);
  assert.equal(ctx._calcBulkNewPrice(5000, 'percent', 10, 10000), 5500);
  assert.equal(ctx._calcBulkNewPrice(14000, 'percent', 10, 10000), 15000);
  assert.equal(ctx._calcBulkNewPrice(12000, 'percent', 10, 10000), 13000);
  assert.equal(ctx._calcBulkNewPrice(18000, 'percent', -10, 10000), 16000);
});

test('_sortCatalogEntries sorts by sales, revenue, margin, price, and name; SKU helpers normalize cleanly', () => {
  const ctx = vm.createContext({});
  vm.runInContext(functionText(suppliersJs, '_sortCatalogEntries'), ctx);
  vm.runInContext(functionText(appJs, '_pkgTypeSku'), ctx);
  vm.runInContext(functionText(appJs, '_pkgTypeSkuPatch'), ctx);

  const items = [
    { pt: { id: 1, label: 'ب' }, price: 200, marginPct: 40, stat: { count: 2, total: 400 } },
    { pt: { id: 2, label: 'الف' }, price: 500, marginPct: -5, stat: { count: 10, total: 5000 } },
    { pt: { id: 3, label: 'ج' }, price: 100, marginPct: null, stat: { count: 5, total: 1000 } },
  ];
  assert.deepEqual(ctx._sortCatalogEntries(items, 'top_sales').map(x => x.pt.id), [2, 3, 1]);
  assert.deepEqual(ctx._sortCatalogEntries(items, 'top_revenue').map(x => x.pt.id), [2, 3, 1]);
  assert.deepEqual(ctx._sortCatalogEntries(items, 'lowest_margin').map(x => x.pt.id), [2, 1, 3]);
  assert.deepEqual(ctx._sortCatalogEntries(items, 'price_desc').map(x => x.pt.id), [2, 1, 3]);
  assert.deepEqual(ctx._sortCatalogEntries(items, 'price_asc').map(x => x.pt.id), [3, 1, 2]);
  assert.equal(ctx._pkgTypeSku('  SKU-101  '), 'SKU-101');
  assert.equal(ctx._pkgTypeSkuPatch({ sku: '  A-1 ' }).sku, 'A-1');
  assert.match(financeJs, /async function exportServicesCatalogExcel/);
  assert.match(financeJs, /async function openBulkPriceUpdateModal/);
  assert.match(suppliersJs, /openBulkPriceUpdateModal\(\)/);
  assert.match(suppliersJs, /exportServicesCatalogExcel\(\)/);
});

test('import price warnings, selective column updates, SKU matching, addNew=false, and Undo banner work cleanly', () => {
  const ctx = vm.createContext({
    PKG_TYPES: [
      { id: 10, label: 'کوچینگ', price: 1000000, unit: 'count', unit_label: '', item_kind: 'service', sku: 'SRV-10' },
    ],
    _serviceMergeKey: (s) => String(s || '').trim().toLowerCase(),
    _pkgTypePrice: (v) => Math.max(0, Math.round(Number(v) || 0)),
  });
  for (const fn of ['_pkgTypeItemKind', '_pkgTypeSku']) {
    vm.runInContext(functionText(appJs, fn), ctx);
  }
  for (const fn of [
    '_svcImportNumber', '_svcImportUnit', '_svcImportHeaderMap', '_svcImportFromRows',
    '_svcImportPriceWarning', '_svcImportRowHasSelectedChange', '_svcImportWillAdd',
  ]) {
    vm.runInContext(functionText(financeJs, fn), ctx);
  }

  // Price warnings
  assert.equal(ctx._svcImportPriceWarning(1000000, 800000, 900000).level, 'danger');
  assert.equal(ctx._svcImportPriceWarning(1000000, 100000, 0).level, 'warn');
  assert.equal(ctx._svcImportPriceWarning(1000000, 4000000, 0).level, 'warn');
  assert.equal(ctx._svcImportPriceWarning(1000000, 1200000, 800000), null);

  // SKU match even when label differs + selective column update + addNew=false
  const parsed = ctx._svcImportFromRows([
    ['نام', 'قیمت', 'واحد', 'نوع', 'کد'],
    ['کوچینگ پیشرفته', 1250000, 'کیلو', 'کالا', 'SRV-10'],
    ['کالای تازه', 500000, 'عدد', 'کالا', 'PRD-99'],
  ]);
  assert.equal(parsed[0].status, 'exists');
  assert.equal(parsed[0].matchedBy, 'sku');
  assert.equal(parsed[0].existingId, 10);
  assert.equal(parsed[1].status, 'new');

  // Only SKU selected -> no change on row 0 (SKU unchanged), so skipped
  assert.equal(ctx._svcImportWillAdd(parsed[0], true, { addNew: false, fields: { price: false, unit: false, item_kind: false, sku: true } }), false);
  // Price selected -> row 0 updates, row 1 skipped because addNew=false
  assert.equal(ctx._svcImportWillAdd(parsed[0], true, { addNew: false, fields: { price: true, unit: false, item_kind: false, sku: false } }), true);
  assert.equal(ctx._svcImportWillAdd(parsed[1], true, { addNew: false, fields: { price: true, unit: false, item_kind: false, sku: false } }), false);
  assert.equal(ctx._svcImportWillAdd(parsed[1], true, { addNew: true, fields: { price: true, unit: false, item_kind: false, sku: false } }), true);

  assert.match(financeJs, /undoLastCatalogBulkUpdate/);
  assert.match(suppliersJs, /sup-undo-banner/);
  assert.match(css, /\.sup-undo-banner/);
  assert.match(css, /\.svc-upd-chip/);
});

test('price_history records changes capped at 30, customer price list omits cost/margin, and default supplier picks frequent/cheapest', () => {
  const ctx = vm.createContext({
    _todayJalaliStr: () => '1405/09/28',
    _pkgTypePrice: (v) => Math.max(0, Math.round(Number(v) || 0)),
    fmt: (n) => String(n),
    fa: (n) => String(n),
    escapeHtml: (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
  });
  for (const fn of ['_pkgTypeItemKind', '_pkgTypeItemKindLabel', '_recordPkgPriceHistory']) {
    vm.runInContext(functionText(appJs, fn), ctx);
  }
  for (const fn of ['_priceListUnitText', '_buildCustomerPriceListText', '_buildCustomerPriceListHtml']) {
    vm.runInContext(functionText(financeJs, fn), ctx);
  }
  vm.runInContext(functionText(suppliersJs, '_productSupplierSummaryMap'), ctx);

  // Price history recording & cap
  const pt = { id: 1, label: 'کوچینگ', price: 1500000 };
  ctx._recordPkgPriceHistory(pt, 1500000, 1500000, 'تکی');
  assert.equal(pt.price_history, undefined);
  ctx._recordPkgPriceHistory(pt, 1500000, 1800000, 'اکسل');
  assert.equal(pt.price_history.length, 1);
  assert.equal(pt.price_history[0].date, '1405/09/28');
  assert.equal(pt.price_history[0].from, 1500000);
  assert.equal(pt.price_history[0].to, 1800000);
  assert.equal(pt.price_history[0].source, 'اکسل');
  for (let i = 0; i < 35; i++) ctx._recordPkgPriceHistory(pt, 1000 + i, 2000 + i, 'گروهی');
  assert.equal(pt.price_history.length, 30);

  // Customer price list text & HTML never leak cost/margin
  const items = [
    { id: 1, label: 'کوچینگ', price: 1800000, unit: 'count', item_kind: 'service', sku: 'S1', secret_cost: 999999 },
    { id: 2, label: 'قهوه', price: 1200000, unit: 'kg', item_kind: 'product', sku: 'P2' },
  ];
  const opts = { title: 'لیست قیمت استودیو', date: '۱۴۰۵/۰۹/۲۸', phone: '0218800', showKind: true, showSku: true, currency: 'تومان' };
  const text = ctx._buildCustomerPriceListText(items, opts);
  const html = ctx._buildCustomerPriceListHtml(items, opts);
  assert.match(text, /لیست قیمت استودیو/);
  assert.match(text, /کوچینگ \[S1\]: 1800000 تومان/);
  assert.match(text, /قهوه \[P2\]: 1200000 تومان/);
  assert.doesNotMatch(text, /999999|قیمت خرید|حاشیه سود/);
  assert.match(html, /لیست قیمت استودیو/);
  assert.match(html, /1800000/);
  assert.doesNotMatch(html, /999999|قیمت خرید|حاشیه سود/);

  // Product supplier summary map (most frequent & cheapest)
  const map = ctx._productSupplierSummaryMap([
    { supplier_id: 10, date_jalali: '1405/09/01', items: [{ type_id: 2, unit_price: 900000 }] },
    { supplier_id: 10, date_jalali: '1405/09/15', items: [{ type_id: 2, unit_price: 920000 }] },
    { supplier_id: 20, date_jalali: '1405/09/10', items: [{ type_id: 2, unit_price: 850000 }] },
  ], [
    { id: 10, name: 'پخش الف', lname: '' },
    { id: 20, name: 'پخش ب', lname: '' },
  ]);
  const info = map.get('2');
  assert.ok(info);
  assert.equal(info.mostFrequent.supplierId, 10);
  assert.equal(info.cheapest.supplierId, 20);
  assert.equal(info.cheapest.minPrice, 850000);
  assert.equal(info.defaultSupplierId, 10);

  assert.match(financeJs, /async function openServicePriceHistory/);
  assert.match(financeJs, /async function openPriceListShareModal/);
  assert.match(suppliersJs, /openPriceListShareModal\(\)/);
  assert.match(suppliersJs, /_quickBuyForCatalogItem/);
});

test('smart SKU generator produces sequential unique codes by kind or custom prefix and never overwrites existing SKUs', () => {
  const ctx = vm.createContext({});
  for (const fn of ['_pkgTypeItemKind', '_pkgTypeSku']) {
    vm.runInContext(functionText(appJs, fn), ctx);
  }
  for (const fn of ['_smartSkuPrefix', '_findDuplicateSkuItem', '_generateNextSmartSku', '_buildBulkSmartSkuPlan']) {
    vm.runInContext(functionText(financeJs, fn), ctx);
  }

  assert.equal(ctx._smartSkuPrefix('service'), 'SRV');
  assert.equal(ctx._smartSkuPrefix('product'), 'PRD');
  assert.equal(ctx._smartSkuPrefix(''), 'ITM');
  assert.equal(ctx._smartSkuPrefix('service', 'tp-1'), 'TP1');

  const catalog = [
    { id: 1, label: 'کوچینگ', item_kind: 'service', sku: 'SRV-002' },
    { id: 2, label: 'طراحی سایت', item_kind: 'service', sku: '' },
    { id: 3, label: 'موس', item_kind: 'product', sku: '' },
    { id: 4, label: 'متفرقه', item_kind: '', sku: '' },
    { id: 5, label: 'دستی', item_kind: 'product', sku: 'MY-CUSTOM' },
  ];

  assert.equal(ctx._generateNextSmartSku('service', catalog), 'SRV-003');
  assert.equal(ctx._generateNextSmartSku('product', catalog), 'PRD-001');
  assert.equal(ctx._generateNextSmartSku('', catalog), 'ITM-001');
  assert.equal(ctx._findDuplicateSkuItem('srv-002', 2, catalog)?.id, 1);
  assert.equal(ctx._findDuplicateSkuItem('SRV-002', 1, catalog), null);

  const planByKind = ctx._buildBulkSmartSkuPlan(catalog, { mode: 'by_kind' });
  assert.deepEqual(Array.from(planByKind, r => [r.id, r.sku]), [
    [2, 'SRV-003'],
    [3, 'PRD-001'],
    [4, 'ITM-001'],
  ]);

  const planCustom = ctx._buildBulkSmartSkuPlan(catalog, { mode: 'custom', customPrefix: 'tp' });
  assert.deepEqual(Array.from(planCustom, r => [r.id, r.sku]), [
    [2, 'TP-001'],
    [3, 'TP-002'],
    [4, 'TP-003'],
  ]);

  assert.match(suppliersJs, /sup-tools-popover/);
  assert.match(suppliersJs, /openBulkAutoSkuModal\(\)/);
  assert.match(suppliersJs, /fillSmartSkuForNewItem\(\)/);
  assert.match(css, /\.sup-main-tabs/);
  assert.match(css, /\.sup-tools-popover/);
  assert.match(css, /\.service-price-add\.sup-cat-add-row/);
});

test('optional catalog item image validator stays lightweight/safe and bulk kind multi-select is wired', () => {
  const ctx = vm.createContext({});
  for (const fn of ['_pkgTypeImage', '_pkgTypeImagePatch']) {
    vm.runInContext(functionText(appJs, fn), ctx);
  }
  const tinyWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  assert.equal(ctx._pkgTypeImage(tinyWebp), tinyWebp);
  assert.equal(ctx._pkgTypeImage('javascript:alert(1)'), '');
  assert.equal(ctx._pkgTypeImage('data:image/svg+xml;base64,PHN2Zz4='), '');
  assert.equal(ctx._pkgTypeImage('data:image/jpeg;base64,' + 'A'.repeat(50000)), '');
  assert.equal(Object.prototype.hasOwnProperty.call(ctx._pkgTypeImagePatch({}), 'image'), false);
  assert.equal(ctx._pkgTypeImagePatch({ image: '' }).image, '');
  assert.equal(ctx._pkgTypeImagePatch({ image: tinyWebp }).image, tinyWebp);

  assert.match(financeJs, /function openCatalogItemMediaModal/);
  assert.match(financeJs, /async function saveServiceProductImage/);
  assert.match(suppliersJs, /async function _applySupCatBulkKind/);
  assert.match(suppliersJs, /_toggleSupCatSelect\(/);
  assert.match(suppliersJs, /openCatalogItemMediaModal\(/);
  assert.match(css, /\.sup-cat-bulk-bar/);
  assert.match(css, /\.sup-cat-thumb/);
});

test('optional category normalizes cleanly, groups customer price list by category, and multi-select scopes bulk actions', () => {
  const ctx = vm.createContext({
    _pkgTypePrice: (v) => Math.max(0, Math.round(Number(v) || 0)),
    fmt: (n) => String(n),
    fa: (n) => String(n),
    escapeHtml: (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
  });
  for (const fn of ['_pkgTypeItemKind', '_pkgTypeItemKindLabel', '_pkgTypeCategory', '_pkgTypeCategoryPatch']) {
    vm.runInContext(functionText(appJs, fn), ctx);
  }
  for (const fn of ['_priceListUnitText', '_buildCustomerPriceListText', '_buildCustomerPriceListHtml']) {
    vm.runInContext(functionText(financeJs, fn), ctx);
  }

  assert.equal(ctx._pkgTypeCategory('  خدمات   وب  '), 'خدمات وب');
  assert.equal(Object.prototype.hasOwnProperty.call(ctx._pkgTypeCategoryPatch({}), 'category'), false);
  assert.equal(ctx._pkgTypeCategoryPatch({ category: '' }).category, '');

  const items = [
    { id: 1, label: 'طراحی سایت', price: 5000000, unit: 'count', category: 'خدمات وب' },
    { id: 2, label: 'کوچینگ', price: 2000000, unit: 'count', category: 'آموزش' },
    { id: 3, label: 'متفرقه', price: 100000, unit: 'count' },
  ];
  const text = ctx._buildCustomerPriceListText(items, { title: 'لیست قیمت', currency: 'تومان' });
  const html = ctx._buildCustomerPriceListHtml(items, { title: 'لیست قیمت', currency: 'تومان' });
  assert.match(text, /📁 خدمات وب:/);
  assert.match(text, /📁 آموزش:/);
  assert.match(text, /📁 سایر:/);
  assert.match(html, /📁 خدمات وب/);
  assert.match(html, /📁 آموزش/);

  assert.match(suppliersJs, /openBulkPriceUpdateModal\(\[\.\.\._supCatSelectedIds\]\)[\s\S]*onclick=\"_openSupCatBulkPrice\(\)\"/);
  assert.match(suppliersJs, /openBulkAutoSkuModal\(\[\.\.\._supCatSelectedIds\]\)[\s\S]*onclick=\"_openSupCatBulkSku\(\)\"/);
  assert.match(suppliersJs, /openPriceListShareModal\(\[\.\.\._supCatSelectedIds\]\)[\s\S]*onclick=\"_openSupCatPriceList\(\)\"/);
  assert.match(suppliersJs, /_openSupCatBulkCategoryModal\(\)/);
  assert.match(suppliersJs, /sup-cat-catfilter/);
});
