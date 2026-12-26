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

function setup({ quota = 1000, idbFails = false, failOnceWith = null, idbQuotaUntilCleanup = false } = {}) {
  const store = new Map();
  const idb = new Map();
  const toasts = [];
  let failOnceLeft = failOnceWith ? 1 : 0;
  let cleaned = false;
  let localSetCalls = 0;
  const c = vm.createContext({
    console: { warn() {}, info() {}, error() {} }, setTimeout, clearTimeout, Date, JSON, Map, Set, Number, String, encodeURIComponent,
    DB_KEY: 'db', TP_IDB_MIGRATION_PREFIX: 'mig:', _tpIdbWriteTimers: new Map(), _tpIdbPendingSnapshots: new Map(), _tpIdbRetiredKeys: new Set(),
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null), removeItem: k => store.delete(k),
      setItem(k, v) {
        if (k === 'db') localSetCalls += 1;
        const used = [...store].reduce((n, [key, val]) => n + (key === k ? 0 : val.length), 0);
        if (used + v.length > quota) throw new Error('exceeded the quota');
        store.set(k, v);
      },
    },
    showToast: (text, type) => toasts.push(type), _tpCloseDoneNotificationsSoon() {}, _saveVersion() {}, _releaseLocalStorageForPrimaryData: () => false,
    _teamAccessSession: () => null, _scheduleServerSyncSoon() {}, _isUsableDatabaseSnapshot: d => Array.isArray(d?.students),
    _releaseIndexedDBSpace: async () => { cleaned = true; return 1; },
    _idbPutDatabaseSnapshot: async (k, data) => {
      if (failOnceLeft > 0) {
        failOnceLeft -= 1;
        throw failOnceWith;
      }
      if (idbQuotaUntilCleanup && !cleaned) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      if (idbFails) throw new Error('disk full');
      idb.set(k, JSON.parse(JSON.stringify({ data })));
    },
    _idbGetDatabaseSnapshot: async k => idb.get(k) || null,
    _readServerSyncPending: () => JSON.parse(store.get('pending') || 'null'),
    _markServerSyncPending: reason => { try { c.localStorage.setItem('pending', JSON.stringify({ reason })); } catch (e) {} },
  });
  c.window = c;
  vm.runInContext([
    '_idbIsRecoverableConnectionError', '_idbIsQuotaError', '_isLocalDatabaseMirrorRetired',
    '_idbMigrationStateKey', '_readIdbMigrationState', '_queueIndexedDBSnapshot', '_writePendingIndexedDBSnapshot', '_flushIndexedDBSnapshots',
    '_warnDeviceStorageFull', '_retireLocalDatabaseMirror', '_moveDatabaseToIndexedDB', '_persistDatabaseSnapshot', '_save'
  ].map(fn).join('\n'), c);
  return { c, store, idb, toasts, getLocalSetCalls: () => localSetCalls, wait: () => new Promise(r => setTimeout(r, 200)) };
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

test('a closed IndexedDB connection recovers on retry without showing a storage-full warning', async () => {
  const closedErr = new Error('The database connection is closing.');
  closedErr.name = 'InvalidStateError';
  const t = setup({ failOnceWith: closedErr });
  t.c._tpIdbRetiredKeys.add('db');
  t.c._db = big(5000);
  t.c._save();
  await t.wait();
  assert.equal(t.idb.get('db').data.students[0].note.length, 5000);
  assert.deepEqual(t.toasts, []);
});

test('IndexedDB quota error cleans up disposable snapshots and retries silently', async () => {
  const t = setup({ idbQuotaUntilCleanup: true });
  t.c._tpIdbRetiredKeys.add('db');
  t.c._db = big(5000);
  t.c._save();
  await t.wait();
  assert.equal(t.idb.get('db').data.students[0].note.length, 5000);
  assert.deepEqual(t.toasts, []);
});

test('in-memory retired flag prevents repeated localStorage quota failures when other keys fill localStorage', async () => {
  const t = setup({ quota: 100 });
  t.store.set('other_large_key', 'y'.repeat(95));
  t.c._db = big(5000);
  t.c._save();
  await t.wait();
  assert.equal(t.idb.get('db').data.students[0].note.length, 5000);
  const callsAfterFirst = t.getLocalSetCalls();
  t.c._db = big(6000);
  t.c._save();
  await t.wait();
  assert.equal(t.getLocalSetCalls(), callsAfterFirst, 'localStorage is not retried once retired in memory');
  assert.equal(t.idb.get('db').data.students[0].note.length, 6000);
  assert.deepEqual(t.toasts, []);
});
