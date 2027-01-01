const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { randomUUID } = require('node:crypto');
const Database = require('better-sqlite3');
const shared = require('../../app-allocations');
const { recordTeamSales, recordTeamInvoice, recordInvoiceReturn, undoInvoiceReturn } = require('../utils/stockLedger');
const { transactInvoice } = require('../utils/invoices');
const { loadWorkspaceDocument, writeWorkspaceDocument } = require('../utils/documentStore');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), suppliers = read('app-suppliers.js');
function fn(text, name) {
  const match = text.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?\\n}', 'm'));
  assert.ok(match, name);
  return match[0];
}

function setup() {
  const meta = { warehouses: [{ id: 'wh_shop', name: 'فروشگاه' }, { id: 'wh_other', name: 'شعبه' }],
    sale_warehouse_id: 'wh_shop', purchase_warehouse_id: 'wh_other', mainCurrency: 'تومان' };
  const db = { meta, package_types: [{ id: 1, label: 'کالا', track_stock: true, stock_qty: 10, buy_price: 50 },
    { id: 2, label: 'کالای دوم', track_stock: true, stock_qty: 8, buy_price: 20 }],
    stock_moves: [{ id: 'first', type_id: 1, reason: 'opening', delta: 10, qty_after: 10, date_jalali: '1405/01/01' }] };
  const notices = [];
  const c = vm.createContext({ ...shared, _db: db, META: meta, crypto: { randomUUID }, window: {},
    _stockWritable: () => true, escapeHtml: String, fa: String, _save() {}, openWarehouseManager() {},
    _enqueueDurableBusinessDelta() {}, _enqueueDurableBusinessDeltas() {}, _recordDeletedItems() {}, closeModal() {}, _stockAfterChange() {},
    showToast: msg => notices.push(msg), tpConfirm: async () => true, currentPage: '' });
  const fns = ['_stockQty', '_stockMoveId', '_stockToday', '_recordStockMove', '_syncStockForRef',
    '_stockLinesFromPackage', '_stockLinesFromPurchase', '_stockLinesFromInvoice', '_reconcileStockFromMoves',
    '_stockSummary', '_stockStatus', 'activeWarehouses', 'warehouseField', 'warehouseOptions', 'warehouseName', 'warehouseReturnLabel'];
  const ui = ['warehouseToolbar', 'warehouseFilterId', 'saveWarehouseConfig', 'archiveWarehouse',
    'recordWarehouseTransfer', 'warehouseTransferRows', 'undoWarehouseTransfer', '_bulkStocktakePlan', '_applyBulkStocktake'];
  vm.runInContext([app.match(/^const STOCK_MOVE_REASONS = .+$/m)[0],
    ...fns.map(n => fn(app, n)), ...ui.map(n => fn(suppliers, n))].join('\n'), c);
  return { c, db, notices };
}

test('single warehouse has no selector, legacy moves belong to main, defaults are independent', () => {
  const { c, db } = setup();
  assert.match(c.warehouseField('np'), /value="wh_shop" selected/);
  assert.match(c.warehouseField('invoice'), /value="wh_shop" selected/);
  assert.match(c.warehouseField('sp'), /value="wh_other" selected/);
  assert.match(c.warehouseToolbar(), /همه انبارها/);
  assert.equal(shared.warehouseBalance(db, 1, 'main'), 10);
  db.meta.warehouses = [];
  for (const prefix of ['np', 'sp', 'invoice', 'stocktake', 'adjust']) assert.equal(c.warehouseField(prefix), '');
  assert.equal(c.warehouseReturnLabel({}), '');
  assert.doesNotMatch(c.warehouseToolbar(), /انتقال بین انبارها/);
});

test('multi-item transfer and undo preserve quantity and value, including legacy quantity without moves', async () => {
  const { c, db } = setup();
  const prices = new Map([[1, 50], [2, 20]]);
  const value = () => c._stockSummary(db.package_types, prices).value;
  const cost = () => shared.createCostBook({ ...db, types: db.package_types, moves: db.stock_moves, method: 'average' }).unitCost(1);
  const old = [value(), cost()];
  const items = [{ type_id: 1, qty: 2 }, { type_id: 1, qty: 1.5 }, { type_id: 2, qty: 3 }];
  const moves = c.recordWarehouseTransfer(db, 'main', 'wh_shop', items, '1405/02/01', 'ارسال');
  assert.equal(moves.length, 4);
  assert.equal(new Set(moves.map(m => m.ref_id)).size, 1);
  assert.deepEqual(Array.from(moves, m => m.delta), [-3.5, 3.5, -3, 3]);
  assert.equal(shared.warehouseBalance(db, 1, 'main'), 6.5);
  assert.equal(shared.warehouseBalance(db, 2, 'main'), 5);
  assert.equal(shared.warehouseBalance(db, 2, 'wh_shop'), 3);
  assert.equal(c._reconcileStockFromMoves(db), 0);
  assert.deepEqual([value(), cost()], old);
  await c.undoWarehouseTransfer(moves[0].ref_id);
  assert.equal(db.stock_moves.some(m => m.ref_type === 'warehouse_transfer'), false);
  assert.equal(shared.warehouseBalance(db, 1, 'main'), 10);
  assert.equal(shared.warehouseBalance(db, 2, 'main'), 8);
  assert.deepEqual([value(), cost()], old);
});

test('a capped sync request keeps the whole transfer together', () => {
  const { c, db } = setup();
  const moves = c.recordWarehouseTransfer(db, 'main', 'wh_shop', [{ type_id: 1, qty: 2 }], '1405/02/01', '');
  c._readDurableBusinessDeltaQueue = () => [];
  vm.runInContext(fn(app, '_capDocumentPatch'), c);
  const patch = { collections: { stock_moves: { upsert: [...moves, { id: 'later', delta: 1 }] } } };
  const capped = c._capDocumentPatch(patch, 100);
  assert.deepEqual(Array.from(capped.collections.stock_moves.upsert, m => m.id), Array.from(moves, m => m.id));
});

test('same endpoints, unavailable stock, invalid quantities and nonempty warehouse are rejected', async () => {
  const { c, db, notices } = setup();
  const item = qty => ({ type_id: 1, qty });
  assert.equal(shared.warehouseTransferPlan(db, 'main', 'main', [item(1)]), null);
  assert.equal(shared.warehouseTransferPlan(db, 'main', 'wh_shop', [item(6), item(5)]), null);
  for (const qty of [0, -1, 0.0001, NaN]) assert.equal(shared.warehouseTransferPlan(db, 'main', 'wh_shop', [item(qty)]), null);
  c.recordWarehouseTransfer(db, 'main', 'wh_shop', [item(3)], '1405/02/01', '');
  await c.archiveWarehouse('wh_shop', true);
  assert.match(notices[0], /موجودی غیرصفر/);
  assert.equal(shared.warehouseList(db.meta).length, 3);
  await c.archiveWarehouse('wh_other', true);
  assert.equal(db.meta.purchase_warehouse_id, 'main');
  assert.equal(shared.warehouseList(db.meta).length, 2);
});

test('purchase, sale, partial return, cancellation and counting affect only the chosen warehouse', () => {
  const { c, db } = setup();
  const purchase = { id: 1, items: [{ type_id: 1, qty: 6 }] };
  const sale = { id: 7, type_id: 1, quantity: 4, warehouse_id: 'wh_shop' };
  c._syncStockForRef('purchase', 1, c._stockLinesFromPurchase(purchase), { warehouse_id: 'wh_shop', reason: 'purchase' });
  const sync = qty => c._syncStockForRef('package', 7, c._stockLinesFromPackage({ ...sale, quantity: qty }), { warehouse_id: sale.warehouse_id, reason: 'sale' });
  sync(4);
  assert.equal(shared.warehouseBalance(db, 1, 'wh_shop'), 2);
  sync(2);
  assert.equal(shared.warehouseBalance(db, 1, 'wh_shop'), 4);
  sync(4);
  c._syncStockForRef('package', 7, [], { reason: 'sale' });
  assert.equal(shared.warehouseBalance(db, 1, 'wh_shop'), 6);
  const plan = c._bulkStocktakePlan(db.package_types, { 1: '3' }, 'wh_shop');
  c._applyBulkStocktake(plan, 'st1', 'شمارش');
  assert.equal(shared.warehouseBalance(db, 1, 'wh_shop'), 3);
  assert.equal(shared.warehouseBalance(db, 1, 'main'), 10);
  assert.equal(db.package_types[0].stock_qty, 13);
});

test('team sales and invoice reversals stay in the original warehouse', () => {
  const { db } = setup();
  const sale = { id: 1, type_id: 1, quantity: 2, warehouse_id: 'wh_shop' };
  const next = { packages: [sale] };
  recordTeamSales({}, next, () => db);
  assert.equal(shared.warehouseBalance(next, 1, 'wh_shop'), -2);
  const invoice = { id: 'inv', status: 'final', warehouse_id: 'wh_shop', lines: [{ type_id: 1, quantity: 4 }] };
  const entry = { id: 'return', lines: [{ type_id: 1, quantity: 1 }] };
  recordTeamInvoice(next, invoice);
  recordInvoiceReturn(next, invoice, entry);
  assert.equal(shared.warehouseBalance(next, 1, 'wh_shop'), -5);
  undoInvoiceReturn(next, invoice, entry);
  recordTeamInvoice(next, { ...invoice, status: 'void' });
  assert.equal(shared.warehouseBalance(next, 1, 'wh_shop'), -2);
  assert.equal(shared.warehouseBalance(next, 1, 'main'), 10);
});

test('invoice transaction persists selected warehouse and returns to it', t => {
  const { db } = setup();
  db.stock_moves.push({ id: 'shop', type_id: 1, reason: 'purchase', delta: 3, warehouse_id: 'wh_shop' });
  const sql = new Database(':memory:');
  t.after(() => sql.close());
  writeWorkspaceDocument(sql, 'k', { ...db, students: [{ id: 1, name: 'مشتری' }] }, { replaceAll: true });
  const input = { id: 'warehouse-invoice-01', warehouse_id: 'wh_shop', student_id: 1, currency: 'تومان',
    date_jalali: '1405/01/03', lines: [{ type_id: 1, quantity: 3, unit_price: 100 }] };
  const act = (action, data) => transactInvoice(sql, 'k', 'seller', action, data, { recordStock: true });
  assert.throws(() => act('final', { ...input, warehouse_id: 'wh_missing' }), /invalid_invoice_warehouse/);
  // انبار اصلی ۱۰ عدد دارد، ولی فروش از انبار انتخاب‌شده سنجیده می‌شود.
  assert.throws(() => act('final', { ...input, lines: [{ type_id: 1, quantity: 4, unit_price: 100 }] }), /invoice_stock_short/);
  assert.equal(act('final', input).invoice.warehouse_id, 'wh_shop');
  act('return', { id: input.id, return_id: 'warehouse-return-01', settlement: 'credit', date_jalali: '1405/01/04', lines: [{ line: 0, quantity: 1 }] });
  const saved = loadWorkspaceDocument(sql, 'k').data;
  assert.equal(shared.warehouseBalance(saved, 1, 'wh_shop'), 1);
  assert.equal(shared.warehouseBalance(saved, 1, 'main'), 10);
});
