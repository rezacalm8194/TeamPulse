// کد کالا هنگام ورود از نرم‌افزار قبلی، و کدگذاری گروهی موارد بدون کد
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const suppliers = read('app-suppliers.js');
const fn = (src, name) => {
  const m = new RegExp(`^(?:async )?function ${name}\\(`, 'm').exec(src);
  assert.ok(m, name);
  return src.slice(m.index, src.indexOf('\n}\n', m.index) + 3);
};
const plain = v => JSON.parse(JSON.stringify(v));

function load(existing = []) {
  const ctx = vm.createContext({ PKG_TYPES: existing, fa: String, escapeHtml: v => String(v).replace(/</g, '&lt;') });
  vm.runInContext([
    ...['_serviceLabelKey', '_serviceMergeKey', '_normalizeCatalogSku', '_normalizeCatalogBarcode', '_catalogCodeIndex', '_stockParseQty', '_packQty', '_applyPkgTypePack', '_applyPkgTypeBarcode', '_pkgTypeSku', '_pkgTypeItemKind', '_skuKey', '_suggestNextCatalogSku', '_importCellText'].map(n => fn(app, n)),
    ...['_svcImportNumber', '_svcImportUnit', '_svcImportHeadText', '_svcImportHeaderMap', '_svcImportHeaderIndex', '_svcImportCode', '_svcImportFromRows', '_svcImportMergeDups', '_importSourceOf', '_importNamesAlike', '_svcImportSecondSource',
      '_svcImportSkuConflicts', '_svcImportSkuConflictsHtml', '_importSheets', '_planMissingSkus'].map(n => fn(finance, n)),
  ].join('\n'), ctx);
  ctx._pkgTypePrice = v => Number(v) || 0;
  ctx.parse = rows => ctx._svcImportMergeDups(ctx._svcImportFromRows([['نام کالا', 'کد کالا', 'موجودی'], ...rows]));
  return ctx;
}

test('optional VAT exemption column distinguishes yes, no and absent values', () => {
  const c = load([{ id: 1, label: 'پیچ', tax_exempt: true }]);
  const rows = c._svcImportFromRows([['نام کالا', 'معاف از مالیات'], ['پیچ', '۰'], ['مهره', 'بله'],
    ['واشر', ''], ['لوله', 'خیر'], ['کابل', 'نامعلوم']]);
  assert.deepEqual(rows.map(row => row.tax_exempt).join(','), 'false,true,,false,');
  assert.equal(rows[0].existingTaxExempt, true);
  assert.equal(c.parse([['پیچ', '123', 2]])[0].tax_exempt, undefined);
});

test('imported codes get Latin digits and lose invisible marks, but keep their leading zeros', () => {
  const c = load();
  assert.equal(c._normalizeCatalogSku(' \u200f۰۱۰۰۰۲\u200e '), '010002');
  assert.equal(c._normalizeCatalogSku('\ufeff١٠١\u200c-٠١٩'), '101-019');
  assert.equal(c._normalizeCatalogSku('A   12'), 'A 12');
  assert.equal(c._normalizeCatalogSku(null), '');
  assert.deepEqual(plain(c.parse([['پیچ', '\u200e۰۱۰۰۰۲ ', 3], ['مهره', '101-019', 1]])).map(r => r.sku), ['010002', '101-019']);
});

test('leading zeros that Excel only shows by cell format, or that CSV turns into a number, are kept', () => {
  const c = load();
  const X = require('../../xlsx.full.min.js');
  const ws = X.utils.aoa_to_sheet([['نام کالا', 'کد کالا', 'قیمت'], ['پیچ', 10002, 5000]]);
  ws.B2.z = '000000';
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, 'a');
  const xlsx = X.read(X.write(wb, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
  assert.deepEqual(plain(c._importSheets(X, xlsx)[0].rows[1]), ['پیچ', '010002', 5000]);
  const csv = X.read(new TextEncoder().encode('name,code,stock\nx,010002,0\ny,1005,7\n'), { type: 'array' });
  assert.deepEqual(plain(c._importSheets(X, csv)[0].rows.slice(1)), [['x', '010002', 0], ['y', 1005, 7]]);
});

test('preview reports a code used twice in the file and a code that belongs to another product', () => {
  const c = load([{ id: 1, label: 'دریل', sku: '۰۰۷' }, { id: 2, label: 'میخ', sku: '8' }]);
  const rows = c.parse([['پیچ', '101', 5], ['مهره', '۱۰۱', 2], ['واشر', '102', 1], ['واشر', '102', 1], ['انبردست', '007', 4], ['میخ', '8', 1], ['تازه', '9', 1]]);
  const out = plain(c._svcImportSkuConflicts(rows, c.PKG_TYPES));
  assert.deepEqual(out.inFile.map(g => [g.sku, g.sameName, g.rows.map(r => r.row), g.kept]), [['101', false, [1, 2], ['پیچ']], ['102', true, [3, 4], ['واشر']]]);
  assert.deepEqual(out.inCatalog.map(r => [r.row, r.label, r.sku, r.owner]), [[5, 'انبردست', '007', 'دریل']]);
  const html = c._svcImportSkuConflictsHtml(out, false);
  assert.match(html, /101<\/code>: ردیف 1 «پیچ»، ردیف 2 «مهره» ← فقط «پیچ» می‌ماند/);
  assert.match(html, /ردیف 5 «انبردست» با «دریل» ← کالای تازه ساخته نمی‌شود/);
  assert.match(c._svcImportSkuConflictsHtml(out, true), /همان کالای موجود به‌روز می‌شود/);
  assert.equal(c._svcImportSkuConflictsHtml(plain(c._svcImportSkuConflicts(c.parse([['الف', '1', 1], ['ب', '2', 1]]), c.PKG_TYPES)), false), '');
  assert.match(fn(finance, 'renderServicesImportPreview'), /_svcImportSkuConflictsHtml\(_svcImportSkuConflicts\(rows, PKG_TYPES\), update\)/);
});

test('a second program: a shared code is reported with the new code it will get', () => {
  const c = load([{ id: 1, label: 'پیچ', sku: '7' }]);
  const rows = c._svcImportSecondSource(c._svcImportFromRows([['نام کالا', 'کد کالا'], ['دریل', '7']]), c.PKG_TYPES);
  assert.deepEqual(plain(c._svcImportSkuConflicts(rows, c.PKG_TYPES)).inCatalog, [{ row: 1, label: 'دریل', sku: '7', owner: 'پیچ', newSku: '2-7' }]);
});

test('bulk coding fills only empty codes, continues the pattern and skips taken numbers', () => {
  const c = load();
  const list = [
    { id: 1, label: 'پیچ', item_kind: 'product', sku: '010045' }, { id: 2, label: 'کمربند ایمنی', item_kind: 'product', sku: '' },
    { id: 3, label: 'نصب', item_kind: 'service' }, { id: 4, label: 'دستکش', item_kind: 'product', sku: ' \u200c' },
    { id: 5, label: 'مهره', item_kind: 'product', sku: '۰۱۰۰۴۷' },
  ];
  const plan = o => plain(c._planMissingSkus(list, o)).map(r => [r.id, r.sku]);
  assert.deepEqual(plan({ start: 10046, width: 6 }), [[2, '010046'], [3, '010048'], [4, '010049']]);
  assert.deepEqual(plan({ start: 10046, width: 6, scope: 'product' }), [[2, '010046'], [4, '010048']]);
  assert.deepEqual(plan({ start: 9, prefix: 'K-', width: 2 }), [[2, 'K-09'], [3, 'K-10'], [4, 'K-11']]);
  assert.deepEqual(plan({ start: 1001, ids: new Set(['1', '4']) }), [[4, '1001']]);
});

test('saving the bulk codes never overwrites a code, never repeats one, and saves once', async () => {
  const line = app.slice(app.indexOf('    assignMissingSkus: (p)=>{'), app.indexOf('    mergeDuplicates: ()=>{const result=_mergeDuplicatePackageTypes(_db);'));
  let saves = 0;
  const ctx = vm.createContext({ _db: { package_types: [{ id: 1, sku: 'A' }, { id: 2 }, { id: 3, sku: '' }, { id: 4 }] }, _P: v => v, _forceNextServerSync() {}, _save: () => saves++ });
  vm.runInContext(['_normalizeCatalogSku', '_pkgTypeSku', '_skuKey'].map(n => fn(app, n)).join('\n') + `\nvar api = {${line}};`, ctx);
  const res = ctx.api.assignMissingSkus({ items: [{ id: 1, sku: 'B' }, { id: 2, sku: 'a' }, { id: 3, sku: '1001' }, { id: 4, sku: '۱۰۰۱' }, { id: 2, sku: '1002' }, { id: 99, sku: '5' }] });
  assert.deepEqual(plain(res), { ok: true, updated: 2, skipped: 4 });
  assert.deepEqual(plain(ctx._db.package_types).map(t => t.sku), ['A', '1002', '1001', undefined]);
  assert.ok(ctx._db.package_types[1].updated_at);
  assert.equal(saves, 1);
  ctx.api.assignMissingSkus({ items: [{ id: 1, sku: 'Z' }] });
  assert.equal(saves, 1, 'nothing changed, nothing saved');
});

test('the tool is in the catalog tools menu', () => {
  assert.match(suppliers, /openBulkAutoSkuModal\(\)">🔢 کدگذاری کالاهای بدون کد</);
});
