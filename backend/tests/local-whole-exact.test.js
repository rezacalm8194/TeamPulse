'use strict';
// ثبت دریافت فروش باز با داده ناقص دستگاه ممنوع است؛ وگرنه پولی که قبلاً ثبت شده دوباره ثبت می‌شد (۱۴۰۵/۱۰/۱۱)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), finance = read('app-finance.js');
const pick = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
const PARTS = ['students', 'packages', 'payments', 'invoices', 'reminders'];
const old = '2026-12-01T10:00:00.000Z', later = () => new Date(Date.now() + 60000).toISOString();
const rows = (n, created_at = old) => Array.from({ length: n }, (_, id) => ({ id, created_at }));

function device({ online = false } = {}) {
  const store = {};
  const c = vm.createContext({ window: { _activeDBKey: 'acc' }, DB_KEY: 'acc', BUSINESS_PAGINATED_KEYS: PARTS, fresh: false, alerts: 0,
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    _db: Object.fromEntries(PARTS.map(key => [key, rows(100)])),
    _businessPartCompleteAndFresh: () => c.fresh, tpAlert: async () => { c.alerts++; },
    _ensureCompleteBusinessParts: async () => { if (!online) throw new Error('offline'); c.fresh = true; } });
  vm.runInContext(pick(app, 'function _tpLocalWholeKey() {', 'async function _ensureCompleteBusinessParts')
    + finance.match(/^const _OPEN_SALE_PARTS[^\n]*$/m)[0] + '\n' + pick(finance, 'async function _openSaleDataReady() {', '// صفحه پشت پنجره'), c);
  PARTS.forEach(key => c._tpMarkLocalPartWhole(key));
  return { c, store };
}

test('offline with the whole account on the device, a receipt may be recorded', async () => {
  const { c } = device();
  assert.equal(await c._openSaleDataReady(), true);
  c._db.payments.push({ id: 900, created_at: later() });
  assert.equal(await c._openSaleDataReady(), true, 'a receipt added offline does not close the way');
  assert.equal(c.alerts, 0);
});

test('offline with even one missing row, nothing is recorded and the user is told', async () => {
  for (const key of PARTS) {
    const { c } = device();
    c._db[key] = rows(99);
    assert.equal(await c._openSaleDataReady(), false, key);
    assert.equal(c.alerts, 1);
    assert.equal(c._tpLocalPartsWhole(PARTS), true, 'pages that only show data keep the loose check');
  }
});

test('rows added offline cannot hide the missing ones', async () => {
  const { c } = device();
  c._db.payments = [...rows(95), ...rows(5, later())];
  assert.equal(c._db.payments.length, 100);
  assert.equal(await c._openSaleDataReady(), false);
});

test('online, missing rows are fetched and the receipt goes on', async () => {
  const { c } = device({ online: true });
  c._db.payments = rows(95);
  assert.equal(await c._openSaleDataReady(), true);
});

test('a marker from an older version needs one connection before offline receipts', async () => {
  const { c, store } = device();
  store.tp_whole_parts_acc = JSON.stringify(Object.fromEntries(PARTS.map(key => [key, 100])));
  assert.equal(await c._openSaleDataReady(), false);
  PARTS.forEach(key => c._tpMarkLocalPartWhole(key));
  assert.equal(await c._openSaleDataReady(), true);
});
