const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { applyDocumentPatch, mergeMetaKeys } = require('../utils/documentPatch');

const app = fs.readFileSync(path.resolve(__dirname, '..', '..', 'app.js'), 'utf8');
function fn(name) {
  const start = app.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name);
  return app.slice(start, app.indexOf('\n}', start) + 2);
}
function device(meta) {
  const ctx = { window: {}, _db: { meta: structuredClone(meta) }, DEFAULT_META: { automation: { a: 1 }, appTitle: 'TeamPulse' },
    _isolationItemHash: value => JSON.stringify(value), _cloneData: value => structuredClone(value),
    _readServerSyncHashes: () => ctx.window.hashes, _readServerSyncBaseline: () => ({ etag: 'e', fingerprint: 'f' }),
    _serverSyncBaselineKey: () => 'k', _teamAccessSession: () => null,
    localStorage: { setItem: (k, v) => { ctx.saved = JSON.parse(v); } } };
  vm.createContext(ctx);
  vm.runInContext(['_tpSetMetaHashes', '_tpChangedMetaKeys', '_tpMergeServerMeta', '_tpWriteMetaBaseline', '_tpApplyServerMeta'].map(fn).join('\n'), ctx);
  ctx.window.hashes = { collections: {}, scalars: {} };
  ctx._tpSetMetaHashes(ctx.window.hashes.scalars, ctx._db.meta);
  ctx.keys = () => [...ctx._tpChangedMetaKeys(ctx._db.meta)];
  return ctx;
}
const plain = value => JSON.parse(JSON.stringify(value));

test('server keeps the settings a stale device did not touch', () => {
  const server = { meta: { finance_policy: { min_margin_pct: 10 }, archive_stale_days: 14 } };
  const next = applyDocumentPatch(server, { scalars: { meta: { archive_stale_days: 33 }, _metaKeys: ['archive_stale_days'] } });
  assert.deepEqual(next.meta, { finance_policy: { min_margin_pct: 10 }, archive_stale_days: 33 });
  assert.ok(!('_metaKeys' in next));
});

test('a setting removed on purpose is removed; clients without the key list behave as before', () => {
  assert.deepEqual(mergeMetaKeys({ a: 1, b: 2 }, { b: 2 }, ['a']), { b: 2 });
  assert.deepEqual(mergeMetaKeys({ a: 1, b: 2 }, { b: 3 }, undefined), { b: 3 });
  assert.deepEqual(mergeMetaKeys(undefined, { b: 3 }, ['b']), { b: 3 });
  const odd = mergeMetaKeys({ a: 1 }, JSON.parse('{"__proto__":{"x":1}}'), ['__proto__']);
  assert.equal({}.x, undefined);
  assert.equal(odd.a, 1);
});

test('device reports only the settings it changed', () => {
  const d = device({ finance_policy: { min_margin_pct: 10 }, archive_stale_days: 14, appTitle: 'فروشگاه' });
  assert.deepEqual(d.keys(), []);
  d._db.meta.archive_stale_days = 33;
  delete d._db.meta.finance_policy;
  assert.deepEqual(d.keys().sort(), ['archive_stale_days', 'finance_policy']);
  // پیش‌فرضی که سرور هرگز نداشته، تغییر کاربر نیست
  d._db.meta.automation = { a: 1 };
  assert.ok(!d.keys().includes('automation'));
});

test('an old baseline without per-setting hashes never invents changes', () => {
  const d = device({ a: 1 });
  d.window.hashes.scalars = { meta: JSON.stringify({ a: 1 }) };
  assert.deepEqual(d.keys(), []);
  d._db.meta.a = 2;
  assert.equal(d._tpChangedMetaKeys(d._db.meta), null);
  assert.equal(d._tpApplyServerMeta({ meta: { a: 5 } }, {}), false);
  assert.equal(d._db.meta.a, 2);
});

test('open device takes the new setting, keeps its own unsent one and still reports it', () => {
  const d = device({ archive_stale_days: 14, appTitle: 'فروشگاه' });
  const state = {};
  d._db.meta.archive_stale_days = 33;
  assert.equal(d._tpApplyServerMeta({ meta: { archive_stale_days: 14, appTitle: 'فروشگاه', finance_policy: { min_margin_pct: 10 } } }, state), true);
  assert.deepEqual(plain(d._db.meta), { archive_stale_days: 33, appTitle: 'فروشگاه', finance_policy: { min_margin_pct: 10 } });
  assert.deepEqual(d.keys(), ['archive_stale_days']);
  assert.equal(d.saved.hashes.scalars['meta.finance_policy'], JSON.stringify({ min_margin_pct: 10 }));
});

test('a setting deleted elsewhere leaves this device; a local default stays', () => {
  const d = device({ finance_policy: { min_margin_pct: 10 }, automation: { a: 1 } });
  const state = { metaKeys: ['finance_policy'] };
  assert.equal(d._tpApplyServerMeta({ meta: {} }, state), true);
  assert.deepEqual(plain(d._db.meta), { automation: { a: 1 } });
  assert.deepEqual(d.keys(), []);
});

test('every path that sends or receives settings uses the per-setting merge', () => {
  assert.match(fn('_buildServerSyncPatch'), /scalars\._metaKeys = metaKeys/);
  assert.match(fn('_writePartialServerSyncBaseline'), /_tpSetMetaHashes/);
  assert.match(fn('_mergeLocalPendingChangesIntoOwnerData'), /_tpMergeServerMeta/);
  assert.match(fn('_tpCatchUpServerChanges'), /_tpApplyServerMeta/);
  assert.match(app, /latestPayload\.data\._metaKeys = metaKeys/);
});
