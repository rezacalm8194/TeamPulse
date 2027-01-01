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
const DAY = 86400000;

// server: 'down' | 'reject' | 'ok'
function setup({ server = 'down', saved = {}, data = { students: [{ id: 1 }], meta: { jobId: 'x' } }, baseline = true } = {}) {
  const store = new Map();
  const log = [];
  if (saved) store.set('dev', JSON.stringify({ token: 'T', saved_at: Date.now(), user: { id: 'u1' }, ...saved }));
  store.set('tp_session', '{}');
  const c = vm.createContext({
    console: { warn() {} }, Date, JSON, Number, String, setTimeout: () => 0, clearTimeout() {}, TP_DEVICE_SESSION_KEY: 'dev', TP_OFFLINE_SESSION_MS: 90 * DAY,
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
    sessionStorage: { removeItem() {} }, location: { reload: () => log.push('reload') },
    document: { getElementById: () => null, querySelector: () => null, createElement: () => ({ setAttribute() {} }), body: { prepend() {} } },
    addEventListener() {}, _sbUser: null, _sbSession: null, _authLoadCredentials: () => null, _readApiJson: async r => r.body, _authSaveSession() {},
    _apiFetch: async () => { log.push('refresh'); return c.server === 'ok' ? { ok: true, status: 200, body: { token: 'J2', refresh_token: 'T2', user: { id: 'u1' } } } : { ok: false, status: c.server === 'reject' ? 401 : 503 }; },
    _teamActiveDBKey: () => 'k', _teamAccessSession: () => null, _idbGetDatabaseSnapshot: async () => (data ? { data } : null), _isUsableDatabaseSnapshot: d => Array.isArray(d?.students),
    _deviceNeverHeldAccount: () => !baseline, _hasLocalRows: d => !!d?.students?.length, _authOnSuccess: async () => log.push('open'),
    _tpBrowserOffline: () => false, _tpStopServerLoops() {}, _updateOfflineStatusBanner() {}, _watchOfflineBanner() {}, _showAuthScreen: () => log.push('login'), _loadFromServer: async () => log.push('load'), _pollServerStatus: async () => {},
    _startServerSyncLoops: () => log.push('loops'), _hasServerSyncPending: () => true, _localDataDivergedFromServerBaseline: () => false, _ensurePendingServerSync: () => log.push('send'), _canAutoRefresh: () => false,
  });
  c.window = c;
  c.server = server;
  vm.runInContext(['_authLoadDeviceToken', '_authSaveDeviceToken', '_authLoadDeviceUser', '_authCanOpenOffline', '_authOpenOffline', '_tpEnterOfflineSession', '_tpLeaveOfflineSession',
    '_tpScheduleOfflineResume', '_tpResumeOfflineSession', '_authRefreshWithDevice', '_authTrySavedCredentialLogin', '_tpHandleUnauthorized'].map(fn).join('\n'), c);
  c.boot = async () => (await c._authTrySavedCredentialLogin()) || c._authOpenOffline(null);
  return { c, store, log };
}

test('no server: the account of this device opens, and later loads first and then sends', async () => {
  const t = setup();
  assert.equal(await t.c.boot(), true);
  assert.equal(t.c._sbUser.id, 'u1');
  await t.c._tpResumeOfflineSession();
  assert.equal(t.c._tpOfflineSession, true, 'still no server');
  await t.c._tpHandleUnauthorized();
  assert.ok(!t.log.includes('login'), 'nobody is thrown out for lack of internet');
  t.c.server = 'ok';
  t.c._tpOfflineRetryAt = 0;
  await t.c._tpResumeOfflineSession();
  assert.equal(t.c._tpOfflineSession, false);
  assert.deepEqual(t.log.slice(-3), ['load', 'loops', 'send']);
  assert.equal(JSON.parse(t.store.get('dev')).user.id, 'u1');
});

test('a rejected session, a sign-out, an old session or a device without data never opens offline', async () => {
  for (const opts of [{ server: 'reject' }, { saved: null }, { saved: { saved_at: Date.now() - 91 * DAY } }, { saved: { user: undefined } }, { data: null }, { baseline: false }]) {
    const t = setup(opts);
    assert.equal(!!await t.c.boot(), false, JSON.stringify(opts));
    assert.ok(!t.log.includes('open'));
    assert.equal(t.c._sbUser, null);
  }
});

test('the server rejecting the session after an offline start leads to the login page', async () => {
  const t = setup();
  await t.c.boot();
  t.c.server = 'reject';
  await t.c._tpResumeOfflineSession();
  assert.ok(t.log.includes('login'));
  assert.equal(t.c._sbUser, null);
  assert.ok(!t.log.includes('send'));
});

test('a token that expires while the internet is down keeps the user in', async () => {
  const t = setup();
  t.c._sbUser = { id: 'u1' };
  await t.c._tpHandleUnauthorized();
  assert.equal(t.c._tpOfflineSession, true);
  assert.equal(t.c._sbUser.id, 'u1');
});
