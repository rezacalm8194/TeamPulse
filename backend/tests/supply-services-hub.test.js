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
