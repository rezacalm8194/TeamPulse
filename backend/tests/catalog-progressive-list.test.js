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

const rowFns = () => new Function('escapeHtml', 'fmt', 'fa', '_stockBadgeHtml', '_supCatNewIds',
  `${['_supMoneyShort', '_supDaysAgo', '_monthlySalesText', '_supCatSummaryParts', '_supCatHeadHtml', '_supCatMiniRowHtml'].map(fn).join('')} return { row: _supCatMiniRowHtml, money: _supMoneyShort, ago: _supDaysAgo };`)(
  v => String(v ?? '').replace(/</g, '&lt;'), String, String, () => 'STOCK', ['7']);

test('a closed row is a one-line summary: no edit fields, escaped text, no alarm for a missing price', () => {
  const { row, money, ago } = rowFns();
  const entry = { pt: { id: 7, label: '<b>قلم', category: 'الف' }, kind: 'service', price: 0, marginState: { rowClass: '' }, stat: { count: 25, total: 2517e6, lastDays: 3 } };
  const html = row(entry, false, '', '', 'تومان');
  assert.doesNotMatch(html, /form-input|<select|<b>قلم|ثبت قیمت/);
  assert.match(html, /25 فروش/);
  assert.match(html, /آخرین: 3 روز پیش/);
  assert.match(html, /2.5 میلیارد <small>جمع فروش/);
  assert.match(html, /تازه/);
  assert.match(html, /aria-expanded="false" onclick="_toggleSupCatRow\(7\)/);
  // خدمتِ قیمت‌دار هم جمع فروش را نشان می‌دهد؛ قیمت فقط با برچسب و برای کالا یا قلم بی‌فروش
  const priced = row({ ...entry, price: 1600000 }, false, '', '', 'تومان');
  assert.match(priced, /2.5 میلیارد <small>جمع فروش/);
  assert.doesNotMatch(priced, /1600000/);
  assert.match(row({ ...entry, price: 1600000, stat: undefined }, false, '', '', 'تومان'), /<small>قیمت<\/small> 1600000/);
  // پرسنلی که مبالغ مالی را نمی‌بیند جمع فروش را هم نمی‌بیند
  assert.doesNotMatch(row({ ...entry, canFinance: false }, false, '', '', 'تومان'), /میلیارد/);
  assert.match(row({ ...entry, stat: undefined }, false, '', '', 'تومان'), /هنوز فروشی ندارد[\s\S]*بدون قیمت/);
  const goods = row({ ...entry, price: 500, pt: { ...entry.pt, track_stock: true }, saleMarginPct: 40.4, stat: { count: 9, daily: 4 / 3, lastDays: 1 }, marginState: { rowClass: ' is-loss' } }, false, '', '', 'تومان');
  assert.match(goods, /زیر قیمت خرید[\s\S]*STOCK[\s\S]*ماهی 40 فروش[\s\S]*سود 40٪[\s\S]*500 <small>تومان/);
  assert.deepEqual([money(999000), money(100680000), money(2e9)], ['999000', '100.7 میلیون', '2 میلیارد']);
  assert.deepEqual([0, 1, 29, 60, 400, null].map(ago), ['امروز', 'دیروز', '29 روز پیش', '2 ماه پیش', 'بیش از یک سال پیش', '']);
});

test('opening a row only reads; fields appear after the edit button, and only for the owner', () => {
  const src = suppliersSrc.replace(/\r\n/g, '\n');
  const view = src.slice(src.indexOf('const canEdit = !_teamAccessSession();\n    if (!canEdit || !_supCatEditIds'), src.indexOf('<div class="service-price-row sup-cat-row'));
  assert.ok(view.length > 500);
  assert.doesNotMatch(view, /form-input|_pkgUnitSelectHtml|_pkgItemKindSelectHtml/);
  assert.match(view, /_editSupCatRow\(\$\{pt\.id\}\)/);
  assert.match(view, /const lost = isGoods && _canLogLostDemand\(\)/);
  assert.match(src, /function setCatalogKinds\(kind\) \{\n  if \(_teamAccessSession\(\)/);
});

test('a new item is pinned to the top and an old filter cannot hide it', () => {
  const finance = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
  const add = finance.slice(finance.indexOf('async function addServiceProductFromCatalog'));
  assert.match(add, /_suppliersCatalogFilter = 'all';[\s\S]{0,400}_supCatNewIds = \[String\(added\.id\)[\s\S]{0,120}renderSuppliers\(''\)/);
  assert.match(suppliersSrc, /filtered\.sort\(\(a, b\) => rank\(a\) - rank\(b\)\)/);
});
