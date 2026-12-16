const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Work recorded offline, before the lists arrived, or while another save was on its way
// must reach the server without replacing somebody else's row.
const source = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const grab = name => {
  const match = source.match(new RegExp('\\n(?:async )?function ' + name + '\\([\\s\\S]*?\\n}\\n'));
  assert.ok(match, 'missing ' + name);
  return match[0];
};
function sandbox(names, globals = {}) {
  const store = new Map();
  const context = { console, Date, Math, JSON, localStorage: {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
  }, DB_KEY: 'db', _cloneData: value => JSON.parse(JSON.stringify(value)), _trimDurableBusinessDeltaQueue: list => list, ...globals };
  context.window = context;
  vm.createContext(context);
  names.forEach(name => vm.runInContext(grab(name), context));
  return context;
}
const QUEUE = ['_businessDeltaQueueKey', '_readDurableBusinessDeltaQueue', '_writeDurableBusinessDeltaQueue', '_enqueueDurableBusinessDelta'];

test('two devices with the same (or an empty) list never give a new receipt the same id', () => {
  const ids = [0, 1].map(() => sandbox(['_collectionIdHighWater', '_bumpCollectionNextId', '_tpTimeBasedId', '_nextId'], { _db: { payments: [], _nextId: { payments: 1 } } }))
    .flatMap(device => [device._nextId('payments'), device._nextId('payments')]);
  assert.ok(ids.every(id => Number.isSafeInteger(id) && id > 1e15));
  assert.ok(ids[1] > ids[0] && ids[3] > ids[2]);
});

test('customer rows fetched on their own stay part of the sync after a later document response', () => {
  const context = sandbox(['_tpPartLoaded'], {
    BUSINESS_PAGINATED_KEYS: ['students', 'payments'], _db: { students: [{ id: 1 }], payments: [] },
    _tpLoadedParts: new Set(['staff']), _tpSessionFetchedParts: new Set(['students', 'payments']),
  });
  assert.equal(context._tpPartLoaded('students'), true);
  assert.equal(context._tpPartLoaded('payments'), false);
  assert.equal(context._tpPartLoaded('goals'), false);
});

test('a finished request clears only what it carried', () => {
  const context = sandbox([...QUEUE, '_confirmDurableBusinessDeltas']);
  context._enqueueDurableBusinessDelta('payments', { id: 2, amount: 10 });
  context._enqueueDurableBusinessDelta('students', { id: 9 });
  const sent = context._readDurableBusinessDeltaQueue();
  context._enqueueDurableBusinessDelta('payments', { id: 3, amount: 20 });
  context._confirmDurableBusinessDeltas(sent, { collections: { payments: { upsert: [{ id: 2 }], delete: [] } } });
  assert.deepEqual(Array.from(context._readDurableBusinessDeltaQueue(), row => row.id), ['9', '3']);
  context._confirmDurableBusinessDeltas(sent);
  assert.deepEqual(Array.from(context._readDurableBusinessDeltaQueue(), row => row.id), ['3']);
});

test('a tab with an older copy sends the newer queued edit of another tab', () => {
  const context = sandbox([...QUEUE, '_businessRowTimestamp', '_mergeDurableBusinessDeltasIntoCollections'], {
    _db: { payments: [{ id: 2, amount: 10, updated_at: '2026-01-01T00:00:00Z' }] },
  });
  context._enqueueDurableBusinessDelta('payments', { id: 2, amount: 99, updated_at: '2026-01-02T00:00:00Z' });
  const collections = {};
  context._mergeDurableBusinessDeltasIntoCollections(collections);
  assert.equal(collections.payments.upsert[0].amount, 99);
});

test('a size-capped patch puts the new entries first and records only the sent rows as synced', () => {
  let hashes = { collections: {}, scalars: {} };
  const context = sandbox([...QUEUE, '_capDocumentPatch', '_writePartialServerSyncBaseline'], {
    _readServerSyncBaseline: () => ({ fingerprint: 'old', savedAt: 5 }), _readServerSyncHashes: () => hashes,
    _isolationItemHash: row => JSON.stringify(row), _serverSyncBaselineKey: () => 'base',
  });
  context._enqueueDurableBusinessDelta('students', { id: 50 });
  const upsert = Array.from({ length: 50 }, (_, i) => ({ id: i + 1, text: 'x'.repeat(50) }));
  const capped = context._capDocumentPatch({ collections: { students: { upsert, delete: [] } }, scalars: {} }, 400);
  assert.equal(capped.collections.students.upsert[0].id, 50);
  assert.ok(capped.collections.students.upsert.length < 50);
  context._writePartialServerSyncBaseline(capped, 'etag');
  const saved = JSON.parse(context.localStorage.getItem('base'));
  assert.equal(saved.fingerprint, 'old');
  assert.equal(Object.keys(saved.hashes.collections.students).length, capped.collections.students.upsert.length);
});
