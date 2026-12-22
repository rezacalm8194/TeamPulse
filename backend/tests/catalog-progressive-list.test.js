const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const suppliersSrc = fs.readFileSync(path.join(root, 'app-suppliers.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'app.css'), 'utf8');

test('catalog tab renders items progressively with collapse toggle and load-more controls', () => {
  assert.match(suppliersSrc, /const _SUP_CAT_PAGE_SIZE = 12;/);
  assert.match(suppliersSrc, /const visibleItems = _supCatListCollapsed \? \[\] : filtered\.slice\(0, _supCatVisibleLimit\);/);
  assert.match(suppliersSrc, /function _supCatLoadMore\(/);
  assert.match(suppliersSrc, /function _supCatShowAll\(/);
  assert.match(suppliersSrc, /function _supCatCollapseToDefault\(/);
  assert.match(suppliersSrc, /function _toggleSupCatListCollapse\(/);
  assert.match(suppliersSrc, /sup-cat-fold-bar/);
  assert.match(suppliersSrc, /sup-cat-pager/);
});

test('progressive catalog CSS uses logical inline properties only', () => {
  const idx = cssSrc.indexOf('/* ── Progressive & Collapsible Catalog List');
  assert.ok(idx >= 0);
  const block = cssSrc.slice(idx);
  assert.doesNotMatch(block, /(?:padding|margin)-(?:left|right)\s*:/);
  assert.match(block, /padding-inline:/);
});

const fn = name => suppliersSrc.replace(/\r\n/g, '\n').match(new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n}`))[0];

test('"all" selects every item of the filter, not only the rows on the page', () => {
  const run = new Function('document', 'fa', `
    let _supCatFilteredIds = Array.from({ length: 300 }, (_, i) => String(i + 1));
    const _supCatSelectedIds = new Set(['999']);
    ${fn('_syncSupCatBulkBar')}${fn('_toggleSupCatSelectAllVisible')}
    return { all: _toggleSupCatSelectAllVisible, ids: _supCatSelectedIds };`);
  const box = {};
  const { all, ids } = run({ querySelectorAll: () => [], getElementById: id => (id === 'sup-cat-sel-all' ? box : null) }, String);
  all(true);
  assert.equal(ids.size, 301);
  assert.equal(box.checked, true);
  all(false);
  assert.deepEqual([...ids], ['999'], 'a selection made under another filter is kept');
});

test('a closed row is short: no edit fields, escaped text, and a clear way to add a missing price', () => {
  const row = new Function('escapeHtml', 'fmt', '_stockBadgeHtml', '_supCatNewIds', `${fn('_supCatMiniRowHtml')} return _supCatMiniRowHtml;`)(
    v => String(v ?? '').replace(/</g, '&lt;'), String, () => '', ['7']);
  const entry = { pt: { id: 7, label: '<b>قلم', category: 'الف' }, kind: 'product', price: 0, marginState: { rowClass: ' is-loss' } };
  const html = row(entry, false, '', '', 'تومان');
  assert.doesNotMatch(html, /form-input|<select|<b>قلم/);
  assert.match(html, /ثبت قیمت/);
  assert.match(html, /زیر قیمت خرید/);
  assert.match(html, /تازه/);
  assert.match(html, /_toggleSupCatRow\(7\)/);
  assert.doesNotMatch(row({ ...entry, price: 500, marginState: { rowClass: '' } }, false, '', '', 'تومان'), /ثبت قیمت|زیر قیمت/);
});

test('a new item is pinned to the top and an old filter cannot hide it', () => {
  const finance = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
  const add = finance.slice(finance.indexOf('async function addServiceProductFromCatalog'));
  assert.match(add, /_suppliersCatalogFilter = 'all';[\s\S]{0,400}_supCatNewIds = \[String\(added\.id\)[\s\S]{0,120}renderSuppliers\(''\)/);
  assert.match(suppliersSrc, /filtered\.sort\(\(a, b\) => rank\(a\) - rank\(b\)\)/);
});
