'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {
  normalizeExpiryDate,
  normalizeBatchNo,
  computeExpiryLots,
  classifyExpiryLots,
  nextFefoLot,
  expiryAlertsSummary,
  evaluateExpirySaleStock,
} = require('../../app-allocations');

const ROOT = path.join(__dirname, '../..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');

// تقویم ساده برای تست: هر ماه ۳۰ روز
const dayOf = s => {
  const m = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(s || '');
  return m ? Number(m[1]) * 360 + (Number(m[2]) - 1) * 30 + (Number(m[3]) - 1) : NaN;
};

test('normalizeExpiryDate and normalizeBatchNo handle Persian digits, separators and bounds', () => {
  assert.equal(normalizeExpiryDate('۱۴۰۶/۶/۵'), '1406/06/05');
  assert.equal(normalizeExpiryDate('1406-06-30'), '1406/06/30');
  assert.equal(normalizeExpiryDate('1406.1.2'), '1406/01/02');
  assert.equal(normalizeExpiryDate('1406/13/01'), '');
  assert.equal(normalizeExpiryDate('999/01/01'), '');
  assert.equal(normalizeExpiryDate('not-a-date'), '');
  assert.equal(normalizeBatchNo('  B-104   extra  '), 'B-104 extra');
  assert.equal(normalizeBatchNo('x'.repeat(60)).length, 40);
});

test('computeExpiryLots consumes stock in FEFO order and isolates warehouses', () => {
  const moves = [
    { type_id: 1, delta: 10, expiry_date: '1406/05/01', batch_no: 'LATE', warehouse_id: 'main', created_at: '2026-01-01T10:00:00Z' },
    { type_id: 1, delta: 6, expiry_date: '1406/02/01', batch_no: 'EARLY', warehouse_id: 'main', created_at: '2026-01-02T10:00:00Z' },
    { type_id: 1, delta: 5, expiry_date: '1406/03/01', batch_no: 'WH2', warehouse_id: 'w2', created_at: '2026-01-02T11:00:00Z' },
    // فروش ۸ عدد از انبار اصلی بدون ذکر سری -> ۶ عدد از EARLY و ۲ عدد از LATE کم می‌شود
    { type_id: 1, delta: -8, warehouse_id: 'main', created_at: '2026-01-03T10:00:00Z' },
  ];
  const mainLots = computeExpiryLots(moves, 1, { warehouseId: 'main', dayOf });
  assert.equal(mainLots.length, 1);
  assert.equal(mainLots[0].expiry_date, '1406/05/01');
  assert.equal(mainLots[0].batch_no, 'LATE');
  assert.equal(mainLots[0].qty, 8);

  const w2Lots = computeExpiryLots(moves, 1, { warehouseId: 'w2', dayOf });
  assert.equal(w2Lots.length, 1);
  assert.equal(w2Lots[0].batch_no, 'WH2');
  assert.equal(w2Lots[0].qty, 5);
});

test('classifyExpiryLots and nextFefoLot separate expired, urgent, soon and ok lots', () => {
  const todayDay = dayOf('1406/02/01');
  const lots = [
    { expiry_date: '1406/01/20', batch_no: 'OLD', qty: 2 },   // -11 days -> expired
    { expiry_date: '1406/02/15', batch_no: 'URG', qty: 4 },   // +14 days -> urgent (<=30)
    { expiry_date: '1406/03/20', batch_no: 'SOON', qty: 5 },  // +49 days -> soon (<=60)
    { expiry_date: '1406/08/01', batch_no: 'OK', qty: 10 },   // +180 days -> ok
  ];
  const classified = classifyExpiryLots(lots, { todayDay, dayOf });
  assert.deepEqual(classified.map(l => l.status), ['expired', 'urgent', 'soon', 'ok']);

  const fefo = nextFefoLot(lots, { todayDay, dayOf });
  assert.equal(fefo.expired.length, 1);
  assert.equal(fefo.expired[0].batch_no, 'OLD');
  assert.equal(fefo.next.batch_no, 'URG', 'next usable lot skips expired stock');
});

test('expiryAlertsSummary ignores untracked items and summarizes expired and expiring items', () => {
  const todayDay = dayOf('1406/02/01');
  const types = [
    { id: 1, label: 'شیر', track_stock: true, track_expiry: true },
    { id: 2, label: 'ماست', track_stock: true, track_expiry: true },
    { id: 3, label: 'کالای عادی', track_stock: true },
    { id: 4, label: 'کالای سالم', track_stock: true, track_expiry: true },
  ];
  const moves = [
    { type_id: 1, delta: 3, expiry_date: '1406/01/25', created_at: '2026-01-01T00:00:00Z' },
    { type_id: 2, delta: 4, expiry_date: '1406/02/20', created_at: '2026-01-01T00:00:00Z' },
    { type_id: 3, delta: 5, expiry_date: '1406/01/01', created_at: '2026-01-01T00:00:00Z' },
    { type_id: 4, delta: 8, expiry_date: '1406/10/01', created_at: '2026-01-01T00:00:00Z' },
  ];
  const sum = expiryAlertsSummary(types, moves, { todayDay, dayOf });
  assert.equal(sum.trackedCount, 3);
  assert.equal(sum.expiredItems.length, 1);
  assert.equal(sum.expiredItems[0].pt.id, 1);
  assert.equal(sum.urgentItems.length, 1);
  assert.equal(sum.urgentItems[0].pt.id, 2);
  assert.equal(sum.alertItems.length, 2);
});

test('multi-batch purchase sync creates separate stock_moves per expiry/batch and reconciles edits', () => {
  const app = read('app.js');
  const extract = name => {
    const m = app.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^}', 'm'));
    assert.ok(m, 'missing ' + name);
    return m[0];
  };
  const ctx = {
    STOCK_MOVE_REASONS: ['opening', 'purchase', 'sale', 'return', 'void_return', 'adjust', 'transfer'],
    _stockQty: n => Math.round((Number(n) || 0) * 1000) / 1000,
    _stockToday: () => '1406/01/10',
    normalizeExpiryDate,
    normalizeBatchNo,
    _db: {
      package_types: [{ id: 10, label: 'کرم', track_stock: true, track_expiry: true, stock_qty: 0 }],
      stock_moves: [],
    },
  };
  vm.createContext(ctx);
  vm.runInContext(['_stockMoveId', '_recordStockMove', '_syncStockForRef', '_stockLinesFromPurchase'].map(extract).join('\n'), ctx);

  const purchase = {
    id: 50,
    date_jalali: '1406/01/10',
    items: [
      { type_id: 10, qty: 4, expiry_date: '1406/06/01', batch_no: 'A1' },
      { type_id: 10, qty: 6, expiry_date: '1406/09/01', batch_no: 'B2' },
    ],
  };
  const created = ctx._syncStockForRef('purchase', 50, ctx._stockLinesFromPurchase(purchase), { reason: 'purchase', date_jalali: '1406/01/10' });
  assert.equal(created.length, 2);
  assert.equal(ctx._db.package_types[0].stock_qty, 10);
  assert.deepEqual(
    ctx._db.stock_moves.map(m => [m.delta, m.expiry_date, m.batch_no]),
    [[4, '1406/06/01', 'A1'], [6, '1406/09/01', 'B2']]
  );

  // ویرایش خرید: حذف سری B2 و تغییر تعداد A1 به 5
  const edited = { ...purchase, items: [{ type_id: 10, qty: 5, expiry_date: '1406/06/01', batch_no: 'A1' }] };
  ctx._syncStockForRef('purchase', 50, ctx._stockLinesFromPurchase(edited), { reason: 'purchase', date_jalali: '1406/01/10' });
  assert.equal(ctx._db.package_types[0].stock_qty, 5);
  const lots = computeExpiryLots(ctx._db.stock_moves, 10, { dayOf });
  assert.deepEqual(lots.map(l => [l.expiry_date, l.batch_no, l.qty]), [['1406/06/01', 'A1', 5]]);
});

test('guide, AI assistant and dashboard alert are wired for expiry tracking', () => {
  const guide = read('app-guide.js');
  const ai = read('backend/utils/aiGuideQuery.js');
  const extra = read('app-extra.js');
  assert.match(guide, /id:\s*'expiry'/);
  assert.match(ai, /پیگیری تاریخ انقضا و شماره سری/);
  assert.match(extra, /function _dashboardExpiryAlert\(/);
  assert.match(extra, /_dashboardExpiryAlert\(\)/);
});

test('FEFO sale skips expired lots (C3 stays 3, A1 drops 12->0, B2 drops 8->7) while waste/adjust can remove expired stock', () => {
  const todayDay = dayOf('1405/10/10');
  const baseMoves = [
    { type_id: 7, delta: 12, expiry_date: '1405/10/30', batch_no: 'A1', reason: 'purchase', date_jalali: '1405/10/01', created_at: '2026-01-01T10:00:00Z' },
    { type_id: 7, delta: 8, expiry_date: '1406/04/10', batch_no: 'B2', reason: 'purchase', date_jalali: '1405/10/01', created_at: '2026-01-01T10:01:00Z' },
    { type_id: 7, delta: 3, expiry_date: '1405/10/09', batch_no: 'C3', reason: 'purchase', date_jalali: '1405/10/01', created_at: '2026-01-01T10:02:00Z' },
  ];

  // فروش ۱ عدد: باید از A1 کم شود نه C3 منقضی
  const afterOne = computeExpiryLots([
    ...baseMoves,
    { type_id: 7, delta: -1, reason: 'sale', ref_type: 'package', date_jalali: '1405/10/10', created_at: '2026-01-02T10:00:00Z' },
  ], 7, { dayOf, todayDay });
  assert.deepEqual(afterOne.map(l => [l.batch_no, l.qty]), [['C3', 3], ['A1', 11], ['B2', 8]]);

  // فروش ۱۳ عدد: باید ۱۲ از A1 و ۱ از B2 کم شود، و C3 منقضی دست‌نخورده بماند
  const afterThirteen = computeExpiryLots([
    ...baseMoves,
    { type_id: 7, delta: -13, reason: 'sale', ref_type: 'invoice', date_jalali: '1405/10/10', created_at: '2026-01-02T10:00:00Z' },
  ], 7, { dayOf, todayDay });
  assert.deepEqual(afterThirteen.map(l => [l.batch_no, l.qty]), [['C3', 3], ['B2', 7]]);

  // خروج ضایعات/تعدیل (adjust): مجاز به کم کردن C3 منقضی است
  const afterWaste = computeExpiryLots([
    ...baseMoves,
    { type_id: 7, delta: -3, reason: 'adjust', date_jalali: '1405/10/10', created_at: '2026-01-02T10:00:00Z' },
  ], 7, { dayOf, todayDay });
  assert.deepEqual(afterWaste.map(l => [l.batch_no, l.qty]), [['A1', 12], ['B2', 8]]);
});

test('evaluateExpirySaleStock blocks selling 21 when only 20 healthy + 3 expired exist, and allows 20', () => {
  const todayDay = dayOf('1405/10/10');
  const pt = { id: 7, label: 'چسب صنعتی', track_stock: true, track_expiry: true, stock_qty: 23 };
  const moves = [
    { type_id: 7, delta: 12, expiry_date: '1405/10/30', batch_no: 'A1', reason: 'purchase', date_jalali: '1405/10/01', created_at: '2026-01-01T10:00:00Z' },
    { type_id: 7, delta: 8, expiry_date: '1406/04/10', batch_no: 'B2', reason: 'purchase', date_jalali: '1405/10/01', created_at: '2026-01-01T10:01:00Z' },
    { type_id: 7, delta: 3, expiry_date: '1405/10/09', batch_no: 'C3', reason: 'purchase', date_jalali: '1405/10/01', created_at: '2026-01-01T10:02:00Z' },
  ];
  const at20 = evaluateExpirySaleStock(pt, moves, 20, { todayDay, dayOf });
  assert.equal(at20.usableQty, 20);
  assert.equal(at20.expiredQty, 3);
  assert.equal(at20.blocked, false);

  const at21 = evaluateExpirySaleStock(pt, moves, 21, { todayDay, dayOf });
  assert.equal(at21.usableQty, 20);
  assert.equal(at21.shortage, 1);
  assert.equal(at21.blocked, true);

  // _expirySaleBlockError در app.js هم فروش و هم فاکتور قطعی را مسدود می‌کند
  const app = read('app.js');
  assert.match(app, /_expirySaleBlockError\(services/);
  assert.match(app, /_expirySaleBlockError\(draft\.lines/);
});
