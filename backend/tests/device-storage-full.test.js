const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = name => {
  const m = source.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^}', 'm'));
  assert.ok(m, name);
  return m[0];
};

function setup({ quota = 1000, idbFails = false } = {}) {
  const store = new Map();
  const idb = new Map();
  const toasts = [];
  const c = vm.createContext({
    console: { warn() {}, info() {}, error() {} }, setTimeout, clearTimeout, Date, JSON, Map, Number, String, encodeURIComponent,
    DB_KEY: 'db', TP_IDB_MIGRATION_PREFIX: 'mig:', _tpIdbWriteTimers: new Map(), _tpIdbPendingSnapshots: new Map(),
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null), removeItem: k => store.delete(k),
      setItem(k, v) {
        const used = [...store].reduce((n, [key, val]) => n + (key === k ? 0 : val.length), 0);
        if (used + v.length > quota) throw new Error('exceeded the quota');
        store.set(k, v);
      },
    },
    showToast: (text, type) => toasts.push(type), _tpCloseDoneNotificationsSoon() {}, _saveVersion() {}, _releaseLocalStorageForPrimaryData: () => false,
    _teamAccessSession: () => null, _scheduleServerSyncSoon() {}, _isUsableDatabaseSnapshot: d => Array.isArray(d?.students),
    _idbPutDatabaseSnapshot: async (k, data) => { if (idbFails) throw new Error('disk full'); idb.set(k, JSON.parse(JSON.stringify({ data }))); },
    _idbGetDatabaseSnapshot: async k => idb.get(k) || null,
    _readServerSyncPending: () => JSON.parse(store.get('pending') || 'null'),
    _markServerSyncPending: reason => { try { c.localStorage.setItem('pending', JSON.stringify({ reason })); } catch (e) {} },
  });
  c.window = c;
  vm.runInContext(['_idbMigrationStateKey', '_readIdbMigrationState', '_queueIndexedDBSnapshot', '_writePendingIndexedDBSnapshot', '_flushIndexedDBSnapshots',
    '_warnDeviceStorageFull', '_retireLocalDatabaseMirror', '_moveDatabaseToIndexedDB', '_persistDatabaseSnapshot', '_save'].map(fn).join('\n'), c);
  return { c, store, idb, toasts, wait: () => new Promise(r => setTimeout(r, 200)) };
}
const big = n => ({ students: [{ id: 1, note: 'x'.repeat(n) }] });

test('an account that outgrows localStorage moves to IndexedDB without a warning', async () => {
  const t = setup();
  t.c._db = big(100);
  t.c._save();
  assert.ok(t.store.has('db'));
  t.c._db = big(5000);
  t.c._save();
  assert.ok(t.store.has('pending'), 'the unsent mark is kept');
  await t.wait();
  assert.equal(t.idb.get('db').data.students[0].note.length, 5000);
  assert.equal(t.store.has('db'), false, 'the stale small copy is gone');
  t.c._db = big(6000);
  t.c._save();
  await t.wait();
  assert.equal(t.idb.get('db').data.students[0].note.length, 6000);
  assert.deepEqual(t.toasts, []);
});

test('when the device really has no room the old copy stays and the user is told', async () => {
  const t = setup({ idbFails: true });
  t.c._db = big(100);
  t.c._save();
  t.c._db = big(5000);
  t.c._save();
  await t.wait();
  assert.deepEqual(t.toasts, ['error']);
  assert.ok(t.store.has('db'));
});

test('hiding the app writes the last change at once', async () => {
  const t = setup();
  t.c._db = big(5000);
  t.c._save();
  await t.wait();
  t.c._db = big(7000);
  t.c._save();
  t.c._flushIndexedDBSnapshots();
  await Promise.resolve();
  assert.equal(t.idb.get('db').data.students[0].note.length, 7000);
});
