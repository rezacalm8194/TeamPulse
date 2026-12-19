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
  let depth = 0;
  let started = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') { depth++; started = true; }
    else if (ch === '}') {
      depth--;
      if (started && depth === 0) return source.slice(start, i + 1);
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

test('suppliersTabsHtml renders 4 tabs when suppliers module is on, and keeps catalog tab when off', () => {
  let supOn = true;
  const ctx = vm.createContext({ _suppliersModuleOn: () => supOn });
  vm.runInContext(functionText(suppliersJs, 'suppliersTabsHtml'), ctx);
  vm.runInContext(functionText(suppliersJs, 'supplierAccountTabsHtml'), ctx);

  const htmlOn = ctx.suppliersTabsHtml('catalog');
  assert.match(htmlOn, /کالا و خدمات/);
  assert.match(htmlOn, /تأمین‌کنندگان/);
  assert.match(htmlOn, /خریدها/);
  assert.match(htmlOn, /پرداخت و مانده/);
  assert.equal((htmlOn.match(/role="tab"/g) || []).length, 4);

  const htmlDebts = ctx.suppliersTabsHtml('debts');
  assert.match(htmlDebts, /class="active"[^>]*aria-selected="true"[^>]*_tpSuppliersTab\('payments',1\)/);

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
  assert.match(financeJs, /kind:\s*find\(/);
  assert.match(financeJs, /saveServiceProductKind/);
  assert.match(suppliersJs, /async function _renderSuppliersCatalogTab/);
  assert.match(css, /\.sup-cat-kpis/);
  assert.match(css, /\.sup-kind-pill/);
});

test('_calcBulkNewPrice computes percent/fixed updates with rounding and non-negative clamp', () => {
  const ctx = vm.createContext({});
  vm.runInContext(functionText(financeJs, '_calcBulkNewPrice'), ctx);
  assert.equal(ctx._calcBulkNewPrice(1000000, 'percent', 15, 0), 1150000);
  assert.equal(ctx._calcBulkNewPrice(1230000, 'percent', 10, 50000), 1350000);
  assert.equal(ctx._calcBulkNewPrice(500000, 'fixed', 75000, 10000), 580000);
  assert.equal(ctx._calcBulkNewPrice(100000, 'fixed', -200000, 0), 0);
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
