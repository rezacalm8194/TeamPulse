'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const app = read('app.js');
const suppliers = read('app-suppliers.js');

function functionText(source, name) {
  const match = source.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^}', 'm'));
  assert.ok(match, name);
  return match[0];
}

function setup(names, context = {}) {
  vm.createContext(context);
  vm.runInContext(names.map(name => functionText(app, name)).join('\n'), context);
  return context;
}

const plain = value => JSON.parse(JSON.stringify(value));

const db = () => ({
  package_types: [{ id: 1, label: 'قهوه' }, { id: 2, label: 'شیر' }],
  service_type_aliases: [{ id: 7, label: 'شیر ۲', merged_into_id: 2 }],
  packages: [], reminders: [],
  purchases: [
    { id: 1, supplier_id: 5, date_jalali: '1405/09/01', items: [{ type_id: 1, name: 'قهوه', qty: 1, unit_price: 100 }] },
    { id: 2, supplier_id: 6, date_jalali: '1405/09/10', items: [{ type_id: 1, name: 'قهوه', qty: 1, unit_price: 120 }] },
    { id: 3, supplier_id: 5, date_jalali: '1405/09/05', items: [{ type_id: 7, name: 'شیر ۲', qty: 2, unit_price: 30 }, { name: 'کرایه', qty: 1, unit_price: 9 }] },
    { id: 4, supplier_id: 5, date_jalali: '1405/09/20', currency: 'دلار', items: [{ type_id: 1, name: 'قهوه', qty: 1, unit_price: 2 }] },
  ],
});

const pricing = data => setup(['_resolvePackageType', '_lastPurchasePrices', '_sortPurchasesNewestFirst', '_packageTypeHasReferences'], {
  _db: data,
  _serviceMergeKey: value => String(value || '').trim(),
  _jalaliKey: value => Number(String(value || '').replaceAll('/', '')),
  _mainCurrency: () => 'تومان',
  _moneyCurrency: value => value || 'تومان',
});

test('last buying price is the newest in the main currency, per supplier when asked', () => {
  const context = pricing(db());
  assert.equal(context._lastPurchasePrices().get('1').price, 120);
  assert.equal(context._lastPurchasePrices(5).get('1').price, 100);
  assert.equal(context._lastPurchasePrices(null, 2).get('1').price, 100);
});

test('a purchase of a merged product still counts for the product it was merged into', () => {
  const context = pricing(db());
  assert.equal(context._lastPurchasePrices().get('2').price, 30);
  assert.equal(context._packageTypeHasReferences(context._db, 2), true);
});

test('older free-text items match by exact name and other text is ignored', () => {
  const data = db();
  data.purchases = [{ id: 1, supplier_id: 5, date_jalali: '1404/01/01', items: [{ name: 'شیر', unit_price: 25 }, { name: 'شیر کم‌چرب', unit_price: 40 }] }];
  const context = pricing(data);
  assert.deepEqual([...context._lastPurchasePrices().keys()], ['2']);
  assert.equal(context._packageTypeHasReferences(data, 2), false);
});

test('saving an item keeps its product link and unit and adds none to free text', () => {
  const context = setup(['_purchaseItemRow']);
  assert.deepEqual(plain(context._purchaseItemRow({ type_id: '3', name: ' قهوه ', qty: '1.5', unit: 'کیلو', unit_price: '200' })),
    { type_id: 3, name: 'قهوه', qty: 1.5, unit: 'کیلو', unit_price: 200 });
  assert.deepEqual(plain(context._purchaseItemRow({ type_id: '', name: 'کرایه', qty: 1, unit_price: 9 })),
    { name: 'کرایه', qty: 1, unit: 'عدد', unit_price: 9 });
});

test('the due date follows the supplier payment terms in Jalali days', () => {
  const context = setup(['div', 'mod', '_dueDateFromPaymentTerms', '_jalaliParse', '_formatJalali', 'jalaliToGregorian', 'gregorianToJalali']);
  assert.equal(context._dueDateFromPaymentTerms('۳۰ روزه', '۱۴۰۵/۰۹/۲۵'), '۱۴۰۵/۱۰/۲۵');
  assert.equal(context._dueDateFromPaymentTerms('۷ روزه', '۱۴۰۵/۱۲/۲۸'), '۱۴۰۶/۰۱/۰۶');
  assert.equal(context._dueDateFromPaymentTerms('نقدی', '۱۴۰۵/۰۹/۲۵'), '۱۴۰۵/۰۹/۲۵');
  assert.doesNotMatch(suppliers, /_dueDateFromPaymentTerms\(supplier,/);
});

test('the first document load keeps customer and finance pages that arrived before it', () => {
  // Both responses race on a fresh device; losing the page emptied the lists while the pager said they were loaded.
  const branch = app.slice(app.indexOf('if (_deviceNeverHeldAccount(localBeforeLoad)'));
  const [keep, replace, restore] = ['const loadedRows = BUSINESS_PAGINATED_KEYS', '_db = keepRows ?', 'of loadedRows) if (rows?.length && !_db[key]?.length)']
    .map(text => branch.indexOf(text));
  assert.ok(keep > 0 && keep < replace && replace < restore && restore < 2000);
});
