const assert = require('node:assert/strict');
const test = require('node:test');
const { settleWallets } = require('../utils/walletLedger');

const T = '2026-12-23T04:00:00.000Z';
const student = (wallet, extra = {}) => ({ id: 1, name: 'مینا', wallet, updated_at: T, ...extra });
const tx = (id, delta, sid = 1) => ({ id, student_id: sid, delta, created_at: T });

test('two devices adding credit at the same time both count', () => {
  const first = { students: [student(1000)], wallet_tx: [tx(10, 1000)] };
  settleWallets({ students: [student(0)], wallet_tx: [] }, first);
  assert.equal(first.students[0].wallet, 1000);
  // The second device never saw the first one: its row says 500.
  const second = { students: [student(500, { updated_at: '2026-12-23T04:00:05.000Z' })], wallet_tx: [tx(10, 1000), tx(11, 500)] };
  settleWallets(first, second);
  assert.equal(second.students[0].wallet, 1500);
  assert.ok(second.students[0].updated_at > '2026-12-23T04:00:05.000Z', 'devices must accept the corrected row');
});

test('sending the same transaction again changes nothing', () => {
  const stored = { students: [student(1500)], wallet_tx: [tx(10, 1000), tx(11, 500)] };
  const again = { students: [student(500)], wallet_tx: [tx(10, 1000), tx(11, 500)] };
  settleWallets(stored, again);
  assert.equal(again.students[0].wallet, 1500);
});

test('an old customer edit cannot bring an old balance back', () => {
  const next = { students: [student(0, { phone: '0912' })], wallet_tx: [tx(10, 700)] };
  settleWallets({ students: [student(700)], wallet_tx: [tx(10, 700)] }, next);
  assert.equal(next.students[0].wallet, 700);
  assert.equal(next.students[0].phone, '0912');
});

test('a balance that predates transactions is kept', () => {
  const next = { students: [student(300)], wallet_tx: [tx(10, 200)] };
  settleWallets({ students: [student(300)], wallet_tx: [] }, next);
  assert.equal(next.students[0].wallet, 500);
});

test('only an explicit delete takes a transaction back', () => {
  const stored = { students: [student(700)], wallet_tx: [tx(10, 700)] };
  const unsent = { students: [student(700)], wallet_tx: [] };
  assert.equal(settleWallets(stored, unsent), false);
  assert.equal(unsent.students[0].wallet, 700);
  const deleted = { students: [student(700)], wallet_tx: [], _deletedItems: { wallet_tx: { 10: T } } };
  assert.equal(settleWallets(stored, deleted), true);
  assert.equal(deleted.students[0].wallet, 0);
});

test('a new customer and its first credit count once in one request or two', () => {
  const together = { students: [student(500, { wallet_base: 0 })], wallet_tx: [tx(10, 500)] };
  settleWallets({ students: [], wallet_tx: [] }, together);
  assert.equal(together.students[0].wallet, 500);
  const customerFirst = { students: [student(500, { wallet_base: 0 })], wallet_tx: [] };
  settleWallets({ students: [], wallet_tx: [] }, customerFirst);
  const creditLater = { students: customerFirst.students, wallet_tx: [tx(10, 500)] };
  settleWallets(customerFirst, creditLater);
  assert.equal(creditLater.students[0].wallet, 500);
  const creditFirst = { students: [student(500, { wallet_base: 0 })], wallet_tx: [tx(10, 500)] };
  settleWallets({ students: [], wallet_tx: [tx(10, 500)] }, creditFirst);
  assert.equal(creditFirst.students[0].wallet, 500);
});

test('withdrawals and other customers stay separate', () => {
  const next = { students: [student(0), student(0, { id: 2 })], wallet_tx: [tx(10, 900), tx(11, -400), tx(12, 50, 2)] };
  settleWallets({ students: [student(900), student(0, { id: 2 })], wallet_tx: [tx(10, 900)] }, next);
  assert.deepEqual(next.students.map(row => row.wallet), [500, 50]);
});
