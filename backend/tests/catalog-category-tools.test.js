// دسته‌بندی کالاها در ورود اکسل (گروه اصلی و فرعی هلو) + مدیریت و ادغام دسته‌ها در کاتالوگ
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const appSrc = read('app.js');
const financeSrc = read('app-finance.js');
const suppliersSrc = read('app-suppliers.js');
const cssSrc = read('app.css');

function extract(source, name) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `missing ${name}`);
  let i = source.indexOf(') {', start) + 2;
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error('unclosed ' + name);
}

test('Holoo import detects both گروه اصلی and گروه فرعی and resolves all 3 category modes cleanly', () => {
  const ctx = vm.createContext({ PKG_TYPES: [] });
  for (const n of ['_serviceLabelKey', '_serviceMergeKey', '_normalizeCatalogSku', '_normalizeCatalogBarcode', '_catalogCodeIndex', '_pkgTypeSku', '_pkgTypeItemKind', '_stockParseQty', '_packQty']) {
    vm.runInContext(extract(appSrc, n), ctx);
  }
  for (const n of ['_svcImportHeadText', '_svcImportHeaderMap', '_svcImportHeaderIndex', '_svcImportNumber', '_svcImportUnit', '_svcImportCode', '_svcImportResolveCategory', '_svcImportFromRows']) {
    vm.runInContext(extract(financeSrc, n), ctx);
  }

  const rows = [
    ['رديف', 'گروه اصلي', 'گروه فرعي', 'نام كالا', 'كد كالا', 'في فروش'],
    [1, 'انبار يراق', 'آويز برنجي ', 'آويز برنجي 20', '00301215', '1375000'],
    [2, 'انبار يراق', '', 'پيچ 4x10', '00301209', '83600'],
  ];
  const map = ctx._svcImportHeaderMap(rows[0]);
  assert.equal(map.category, 1);
  assert.equal(map.subcategory, 2);

  // حالت پیش‌فرض (گروه فرعی، و اگر خالی بود گروه اصلی) + یکسان‌سازی ي/ی و حذف فاصله اضافه
  const subRows = ctx._svcImportFromRows(rows, null, false, 'sub');
  assert.equal(subRows[0].category, 'آویز برنجی');
  assert.equal(subRows[1].category, 'انبار یراق');

  // حالت هر دو (اصلی / فرعی)
  const bothRows = ctx._svcImportFromRows(rows, null, false, 'both');
  assert.equal(bothRows[0].category, 'انبار یراق / آویز برنجی');
  assert.equal(bothRows[1].category, 'انبار یراق');

  // حالت فقط گروه اصلی
  const mainRows = ctx._svcImportFromRows(rows, null, false, 'main');
  assert.equal(mainRows[0].category, 'انبار یراق');
});

test('_applyCatalogCategoryChange renames, merges, and clears categories in a single pass with updated_at', () => {
  const ctx = vm.createContext({});
  vm.runInContext(extract(suppliersSrc, '_applyCatalogCategoryChange'), ctx);
  const types = [
    { id: 1, label: 'پیچ ۴', category: 'پیچ و مهره' },
    { id: 2, label: 'پیچ ۵', category: 'پیچ و مهره' },
    { id: 3, label: 'لولا ۱۴', category: 'لولا' },
  ];
  const res = ctx._applyCatalogCategoryChange(types, pt => pt.category === 'پیچ و مهره', 'پيچ ', '2026-12-28T16:00:00.000Z');
  assert.equal(res.changed, 2);
  assert.equal(res.next, 'پیچ');
  assert.equal(types[0].category, 'پیچ');
  assert.equal(types[1].category, 'پیچ');
  assert.equal(types[0].updated_at, '2026-12-28T16:00:00.000Z');
  assert.equal(types[2].category, 'لولا');

  // حذف دسته‌بندی
  const cleared = ctx._applyCatalogCategoryChange(types, pt => pt.id === 3, '');
  assert.equal(cleared.changed, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(types[2], 'category'), false);
});

test('category manager, merge modal, subcategory picker, and logical CSS are wired', () => {
  assert.match(financeSrc, /_svcImportSetCatMode\(/);
  assert.match(financeSrc, /دسته‌بندی از کدام ستون؟/);
  assert.match(suppliersSrc, /openCatalogCategoryManagerModal\(\)/);
  assert.match(suppliersSrc, /مدیریت و ادغام دسته‌ها/);
  assert.match(suppliersSrc, /_openSupCatBulkCategoryModal\(\)/);
  assert.match(cssSrc, /\.sup-cat-mgr-row/);
});
