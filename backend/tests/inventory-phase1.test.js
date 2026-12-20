const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { teamCanReadCollection } = require('../utils/teamTodoMerge');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const app = read('app.js');
const suppliers = read('app-suppliers.js');
const extra = read('app-extra.js');
const css = read('app.css');

function functions(source, names) {
  return names.map(name => {
    const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
    assert.notEqual(start, -1, name);
    const rest = source.slice(start);
    return rest.slice(0, rest.indexOf('\n}', rest.indexOf('\n')) + 2);
  }).join('\n');
}

const STOCK_FUNCTIONS = [
  '_stockQty', '_pkgTypeStockPatch', '_applyPkgTypeStockPatch', '_stockStatus', '_stockSummary',
  '_stockMoveId', '_stockToday', '_recordStockMove', '_syncStockForRef', '_reconcileStockFromMoves',
  '_stockLinesFromPurchase', '_stockLinesFromPackage', '_stockLinesFromInvoice',
];

function setup(types) {
  const db = { package_types: types, stock_moves: [] };
  const ctx = vm.createContext({ _db: db, _formatJalali: (y, m, d) => `${y}/${m}/${d}`, _todayJalali: () => [1405, 9, 29], console });
  const consts = app.match(/^const STOCK_MOVE_REASONS = .+$/m)[0];
  vm.runInContext(consts + '\n' + functions(app, STOCK_FUNCTIONS) + '\nthis.api = { _stockQty, _pkgTypeStockPatch, _applyPkgTypeStockPatch, _stockStatus, _stockSummary, _recordStockMove, _syncStockForRef, _reconcileStockFromMoves, _stockLinesFromPurchase, _stockLinesFromPackage, _stockLinesFromInvoice };', ctx);
  return { db, ...ctx.api };
}

const json = value => JSON.stringify(value);
const product = (extra = {}) => ({ id: 1, label: 'شامپو', unit: 'count', ...extra });

test('stock: opening + purchase + edit + delete + sale + void + manual adjust', () => {
  const s = setup([product(), { id: 2, label: 'برنج', unit: 'kg' }]);
  const pt = s.db.package_types[0];
  s._applyPkgTypeStockPatch(pt, { track_stock: true, min_stock: '5' });
  s._applyPkgTypeStockPatch(s.db.package_types[1], { track_stock: true });
  assert.equal(pt.track_stock, true);
  assert.equal(pt.stock_qty, 0);
  assert.equal(pt.min_stock, 5);

  s._recordStockMove(1, 10, { reason: 'opening' });
  assert.equal(pt.stock_qty, 10);

  const purchase = { id: 7, status: 'registered', items: [{ type_id: 1, qty: 6 }, { type_id: 2, qty: 1.5 }, { name: 'آزاد', qty: 3 }] };
  s._syncStockForRef('purchase', 7, s._stockLinesFromPurchase(purchase), { reason: 'purchase' });
  assert.equal(pt.stock_qty, 16);
  assert.equal(s.db.package_types[1].stock_qty, 1.5);

  purchase.items[0].qty = 4; // ویرایش خرید: فقط تفاضل
  s._syncStockForRef('purchase', 7, s._stockLinesFromPurchase(purchase), { reason: 'purchase' });
  assert.equal(pt.stock_qty, 14);

  s._syncStockForRef('purchase', 7, [], { reason: 'purchase' }); // حذف خرید
  assert.equal(pt.stock_qty, 10);
  assert.equal(s.db.package_types[1].stock_qty, 0);
  const voidMove = s.db.stock_moves.filter(m => m.ref_id === 7).at(-1);
  assert.equal(voidMove.reason, 'void_return');

  const pkg = { id: 30, type_id: 1, quantity: 3 };
  s._syncStockForRef('package', 30, s._stockLinesFromPackage(pkg), { reason: 'sale' });
  assert.equal(pt.stock_qty, 7);

  const invoice = { id: 'inv-1', status: 'final', lines: [{ type_id: 1, quantity: 2 }, { type_id: 2, quantity: 0.25 }] };
  s._syncStockForRef('invoice', 'inv-1', s._stockLinesFromInvoice(invoice), { reason: 'sale' });
  assert.equal(pt.stock_qty, 5);
  assert.equal(s.db.package_types[1].stock_qty, -0.25); // منفی مجاز است، فقط هشدار
  invoice.status = 'void';
  s._syncStockForRef('invoice', 'inv-1', s._stockLinesFromInvoice(invoice), { reason: 'sale' });
  assert.equal(pt.stock_qty, 7);
  assert.equal(s.db.package_types[1].stock_qty, 0);

  s._recordStockMove(1, -1.5, { reason: 'adjust', note: 'ضایعات' });
  assert.equal(pt.stock_qty, 5.5);
  const last = s.db.stock_moves.at(-1);
  assert.equal(json([last.delta, last.qty_after, last.reason, last.note]), json([-1.5, 5.5, 'adjust', 'ضایعات']));
  for (const m of s.db.stock_moves) {
    for (const key of ['id', 'type_id', 'delta', 'qty_after', 'reason', 'ref_type', 'ref_id', 'date_jalali', 'note', 'created_at']) {
      assert.ok(Object.prototype.hasOwnProperty.call(m, key), key);
    }
  }
  // کاردکس با موجودی می‌خواند
  const sum = s.db.stock_moves.filter(m => m.type_id === 1).reduce((a, m) => a + m.delta, 0);
  assert.equal(Math.round(sum * 1000) / 1000, pt.stock_qty);
});

test('stock: quotes and untracked items never move stock', () => {
  const s = setup([product(), { id: 3, label: 'مشاوره', item_kind: 'service' }]);
  s._applyPkgTypeStockPatch(s.db.package_types[0], { track_stock: true });
  assert.equal(json(s._stockLinesFromInvoice({ status: 'quote', lines: [{ type_id: 1, quantity: 5 }] })), '[]');
  assert.equal(json(s._stockLinesFromInvoice({ status: 'draft', lines: [{ type_id: 1, quantity: 5 }] })), '[]');
  assert.equal(s._recordStockMove(3, -2, { reason: 'sale' }), null);
  s._syncStockForRef('package', 1, [{ type_id: 3, qty: -1 }], { reason: 'sale' });
  assert.equal(s.db.package_types[1].stock_qty, undefined);
  assert.equal(s.db.package_types[1].track_stock, undefined);
  assert.equal(s.db.stock_moves.length, 0);
  // بسته‌های فاکتور از راه فاکتور شمرده می‌شوند، نه دوباره
  assert.equal(json(s._stockLinesFromPackage({ id: 9, type_id: 1, quantity: 2, invoice_id: 'x' })), '[]');
});

test('stock: tracking off by default and nothing stored for services', () => {
  const s = setup([{ id: 3, label: 'مشاوره' }]);
  const pt = s.db.package_types[0];
  s._applyPkgTypeStockPatch(pt, {});
  assert.deepEqual(Object.keys(pt).sort(), ['id', 'label']);
  s._applyPkgTypeStockPatch(pt, { track_stock: true });
  s._applyPkgTypeStockPatch(pt, { track_stock: false, min_stock: '' });
  assert.equal(pt.track_stock, undefined);
  assert.equal(pt.min_stock, undefined);
  assert.equal(json(s._pkgTypeStockPatch({ label: 'x' })), '{}');
});

test('stock: documents created before tracking started are ignored', () => {
  const s = setup([product()]);
  const pt = s.db.package_types[0];
  s._applyPkgTypeStockPatch(pt, { track_stock: true });
  pt.track_stock_since = '2026-12-10T00:00:00.000Z';
  s._syncStockForRef('purchase', 1, [{ type_id: 1, qty: 5 }], { reason: 'purchase', refCreatedAt: '2026-11-01T00:00:00.000Z' });
  assert.equal(pt.stock_qty, 0);
  s._syncStockForRef('purchase', 1, [], { reason: 'purchase', refCreatedAt: '2026-11-01T00:00:00.000Z' });
  assert.equal(pt.stock_qty, 0);
  s._syncStockForRef('purchase', 2, [{ type_id: 1, qty: 5 }], { reason: 'purchase', refCreatedAt: '2026-12-15T00:00:00.000Z' });
  assert.equal(pt.stock_qty, 5);
});

test('stock: value and healthy / low / out states', () => {
  const s = setup([
    product({ id: 1, track_stock: true, stock_qty: 12, min_stock: 5 }),
    product({ id: 2, track_stock: true, stock_qty: 2, min_stock: 5 }),
    product({ id: 3, track_stock: true, stock_qty: 0 }),
    product({ id: 4, track_stock: true, stock_qty: -2, min_stock: 1 }),
    product({ id: 5, stock_qty: 50 }),
  ]);
  const [a, b, c, d, e] = s.db.package_types;
  assert.equal(json([a, b, c, d, e].map(s._stockStatus)), json(['ok', 'low', 'out', 'out', '']));
  const prices = new Map([['1', { price: 1000 }], ['2', { price: 500 }], ['4', { price: 9999 }], ['5', { price: 1 }]]);
  const sum = s._stockSummary(s.db.package_types, prices);
  assert.equal(sum.tracked, 4);
  assert.equal(sum.low, 1);
  assert.equal(sum.out, 2);
  assert.equal(sum.value, 12 * 1000 + 2 * 500); // منفی و بدون پیگیری حساب نمی‌شوند
  assert.equal(sum.priced, 3);
});

test('stock: duplicate moves for one reference are blocked', () => {
  const s = setup([product({ track_stock: true, stock_qty: 0 })]);
  assert.ok(s._recordStockMove(1, 4, { reason: 'purchase', ref_type: 'purchase', ref_id: 11 }));
  assert.equal(s._recordStockMove(1, 4, { reason: 'purchase', ref_type: 'purchase', ref_id: 11 }), null);
  assert.equal(s._recordStockMove(1, 4, { reason: 'purchase', ref_type: 'purchase', ref_id: '11' }), null);
  assert.equal(s.db.package_types[0].stock_qty, 4);
  const lines = [{ type_id: 1, qty: -2 }];
  s._syncStockForRef('package', 5, lines, { reason: 'sale' });
  s._syncStockForRef('package', 5, lines, { reason: 'sale' });
  assert.equal(s.db.package_types[0].stock_qty, 2);
  assert.equal(s.db.stock_moves.length, 2);
});

test('stock: reconcile trusts the move log after a cross-device merge', () => {
  const s = setup([product({ track_stock: true, stock_qty: 99 })]);
  s.db.stock_moves.push({ id: 'a', type_id: 1, delta: 10 }, { id: 'b', type_id: 1, delta: -3.5 });
  assert.equal(s._reconcileStockFromMoves(s.db), 1);
  assert.equal(s.db.package_types[0].stock_qty, 6.5);
  assert.equal(s._reconcileStockFromMoves(s.db), 0);
});

test('stock: wiring — sync lists, hooks, permissions, UI and mobile CSS', () => {
  assert.match(app, /'session_order', 'package_types', 'staff_roles', 'staff_role_entries', 'stock_moves'/);
  assert.match(app, /'todo_history','todo_calendar_events','stock_moves'\n\]\);/);
  assert.match(app, /'goals','goal_achievements','habits','habit_logs','stock_moves'\n  \];/);
  assert.match(app, /stock_moves:\[\],/);
  assert.match(app, /_stockSyncRef\('purchase', row\.id, _stockLinesFromPurchase\(row\)/);
  assert.match(app, /_stockSyncRef\('purchase', row\.id, \[\]/);
  assert.match(app, /_stockSyncRef\('package', pkgId, _stockLinesFromPackage\(newPackage\)/);
  assert.match(app, /invoice\.status === 'quote' \? \[\] : _stockSyncRef\('invoice'/);
  assert.match(app, /_applyPkgTypeStockPatch\(pt,p\)/);
  assert.equal(teamCanReadCollection(['suppliers'], 'stock_moves'), true);
  assert.equal(teamCanReadCollection(['sessions'], 'stock_moves'), false);
  assert.match(suppliers, /\['stock', '🏬 انبار و موجودی'\]/);
  assert.match(suppliers, /function openStockKardexModal\(/);
  assert.match(suppliers, /_applySupCatBulkTrackStock\(true\)/);
  assert.match(extra, /kind: 'stock'/);
  const block = css.slice(css.indexOf('/* ── انبار و موجودی'));
  assert.ok(block.length > 100);
  assert.doesNotMatch(block, /(?:padding|margin)-(?:left|right)\b|\b(?:left|right)\s*:/);
});
