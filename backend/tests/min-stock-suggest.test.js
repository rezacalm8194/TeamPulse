const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const app = read('app.js');
const suppliers = read('app-suppliers.js');
const fn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  const rest = source.slice(start);
  return rest.slice(0, rest.indexOf('\n}') + 2);
};
const ctx = vm.createContext({});
vm.runInContext([...['_stockQty', '_pkgTypeStockPatch', '_applyPkgTypeStockPatch', '_stockStatus'].map(name => fn(app, name)),
  ...['_salesPaceMap', '_suggestMinStock', '_minStockCandidates', '_applyMinStocks', '_reorderSuggestQty'].map(name => fn(suppliers, name))].join('\n'), ctx);
const plain = value => JSON.parse(JSON.stringify(value));
const sales = (type_id, quantities) => quantities.map((quantity, i) => ({ type_id, quantity, start_date: 11 + i * 20 }));
const pace = rows => ctx._salesPaceMap(rows, [], 100, Number);

test('the reorder point covers the waiting days of real sales and needs at least three sales', () => {
  const map = pace([...sales(1, [30, 30, 30]), ...sales(2, [50, 50]), ...sales(3, [0.1, 0.1, 0.1])]);
  assert.equal(ctx._suggestMinStock(map.get('1'), 10), 10); // ۹۰ عدد در ۹۰ روز
  assert.equal(ctx._suggestMinStock(map.get('1'), 30), 30);
  assert.equal(ctx._suggestMinStock(map.get('2'), 10), 0);
  assert.equal(ctx._suggestMinStock(map.get('3'), 10), 1);
  assert.equal(ctx._suggestMinStock(undefined, 10), 0);
});

test('only tracked goods without a reorder point are suggested, best sellers first', () => {
  const map = pace([1, 2, 3, 4].flatMap(id => sales(id, [id, id, id])));
  const types = [{ id: 1, track_stock: true }, { id: 2, track_stock: true, min_stock: 4 }, { id: 3 }, { id: 4, track_stock: true }, { id: 5, track_stock: true }];
  assert.deepEqual(plain(ctx._minStockCandidates(types, map)).map(pt => pt.id), [4, 1]);
});

test('saving fills only empty reorder points and makes the goods warn before running out', () => {
  const types = [{ id: 1, track_stock: true, stock_qty: 8 }, { id: 2, track_stock: true, stock_qty: 8, min_stock: 3 }, { id: 3, stock_qty: 8 }, { id: 4, track_stock: true, stock_qty: 8 }];
  assert.equal(ctx._stockStatus(types[0]), 'ok');
  const done = plain(ctx._applyMinStocks(types, [['1', 10], ['2', 50], ['3', 5], ['4', NaN], ['9', 5]]));
  assert.deepEqual(done, [{ id: '1', min: 10 }]);
  assert.equal(ctx._stockStatus(types[0]), 'low');
  assert.equal(ctx._reorderSuggestQty(types[0]), 12);
  assert.ok(types[0].updated_at);
  assert.equal(types[1].min_stock, 3);
  assert.equal('min_stock' in types[2] || 'min_stock' in types[3], false);
  assert.equal(types[0].stock_qty, 8);
});

test('only the owner can open, save or undo suggestions', () => {
  for (const name of ['openMinStockModal', 'saveMinStocks', 'undoMinStocks']) assert.match(fn(suppliers, name), /_teamAccessSession\(\)/, name);
});
