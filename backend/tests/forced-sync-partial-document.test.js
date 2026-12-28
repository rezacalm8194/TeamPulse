// ورود گروهی «ارسال اجباری» می‌خواهد. وقتی بخشی از سند هنوز بار نشده، باید تفاوت فرستاده شود، نه هیچ.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const start = app.indexOf('async function _syncToServerOnce(');
const source = app.slice(start, app.indexOf('\n}\n', start) + 2);

// فقط تا لحظه فرستادن مهم است؛ هر تابع دیگری که صدا شود بی‌اثر است.
async function send({ force = true, unloaded = true, patch = { collections: { package_types: { upsert: [{ id: 1, pack_qty: 500 }], delete: [] } }, scalars: {} }, restore = false } = {}) {
  const calls = [];
  const known = {
    window: { _forceNextSync: force, _tpAvailableParts: new Set(['todos']), _manualRestoreSyncActive: restore, _todoDeltaEpoch: {}, _serverPartHashes: {} },
    _db: { _lastSaved: 5 }, _sbUser: { id: 'u' }, _sbSession: { token: 't' }, console, setTimeout, clearTimeout, localStorage: { setItem() {}, getItem: () => null, removeItem() {} },
    _tpSyncTargetIsSafe: () => true, _currentAccountId: () => 'default', _workspaceQuery: () => '', _dataFingerprint: () => 'f', _serverDataSignature: v => v, _serverSafeData: v => v,
    _readDurableBusinessDeltaQueue: () => [], _readDurableTodoDeltaQueue: () => [], _documentHasUnloadedParts: () => unloaded, _ensureDocumentParts: async () => {},
    _buildServerSyncPatch: () => patch, _capDocumentPatch: () => { calls.push('capped'); return patch; }, _preferDocumentDelta: () => false, _isManualRestoreProtected: () => restore,
    _compressedJsonRequestBody: async v => ({ body: JSON.stringify(v), headers: {} }),
    _apiFetch: async (url, opts) => { calls.push([opts.method, url, JSON.parse(opts.body)]); throw new Error('stop'); },
  };
  const env = new Proxy(known, { has: (t, k) => typeof k === 'string' && !(k in globalThis && !(k in t)), get: (t, k) => (k in t ? t[k] : k === Symbol.unscopables ? undefined : () => undefined) });
  await new Function('env', `with (env) { return (${source}); }`)(env)().catch(() => {});
  return calls;
}

test('a forced save with unloaded parts sends the changes instead of nothing', async () => {
  const [[method, url, body]] = await send();
  assert.equal(method, 'POST');
  assert.match(url, /\/delta$/);
  assert.deepEqual(body.collections.package_types.upsert, [{ id: 1, pack_qty: 500 }]);
});

test('a big forced change is capped, a complete document is still sent whole, and a restore is not turned into a delta', async () => {
  const big = { collections: { package_types: { upsert: [{ id: 1, label: 'x'.repeat(360000) }], delete: [] } }, scalars: {} };
  assert.equal((await send({ patch: big }))[0], 'capped');
  assert.equal((await send({ unloaded: false }))[0][0], 'PUT');
  assert.deepEqual(await send({ restore: true }), []);
  assert.deepEqual(await send({ patch: null }), []);
});
