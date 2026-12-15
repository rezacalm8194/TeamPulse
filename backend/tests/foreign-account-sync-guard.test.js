// داده‌ی کارفرما در حساب شخصی هم‌تیمی نوشته می‌شد (۱۴۰۵/۰۹/۱۰، حساب فاطمه).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.resolve(__dirname, '../../app.js'), 'utf8');
const server = fs.readFileSync(path.resolve(__dirname, '../routes/data.js'), 'utf8');

function extract(src, name) {
  const m = new RegExp(`(async )?function ${name}\\(`).exec(src);
  assert.ok(m, `missing ${name}`);
  let depth = 0;
  for (let i = src.indexOf('{', m.index); i < src.length; i++) {
    if (src[i] === '{') depth++;
    if (src[i] === '}' && --depth === 0) return src.slice(m.index, i + 1);
  }
  throw new Error(`unclosed ${name}`);
}

function load() {
  const state = { team: null, user: { id: 'fatemeh' }, account: 'default' };
  const ctx = {
    window: {},
    _db: {},
    _deviceNeverHeldAccount: () => state.neverLoaded === true,
    console: { warn() {} },
    _teamAccessSession: () => state.team,
    _currentAccountId: () => state.account,
  };
  Object.defineProperty(ctx, '_sbUser', { get: () => state.user });
  vm.createContext(ctx);
  const guardIife = /\(function \(\) \{\n  let activeKey = window\._activeDBKey;[\s\S]*?\n\}\)\(\);/.exec(app);
  assert.ok(guardIife, 'activeDBKey guard missing');
  vm.runInContext(guardIife[0] + '\n' + extract(app, '_tpSyncIdentity') + '\n' + extract(app, '_tpSyncTargetIsSafe'), ctx);
  return { ctx, state };
}

test('teammate leaving the employer account: queued save is NOT sent to her own account', () => {
  const { ctx, state } = load();
  state.team = { ownerUserId: 'manager' };
  ctx.window._activeDBKey = 'tp_team_manager_v3_default';
  assert.equal(ctx._tpSyncTargetIsSafe('sync'), true); // employer data -> employer
  state.team = null; // session removed, page about to reload, memory still employer data
  assert.equal(ctx._tpSyncTargetIsSafe('pagehide'), false);
  assert.equal(ctx._tpSyncTargetIsSafe('todo-delta'), false);
});

test('team session without owner id never syncs (would fall back to own id)', () => {
  const { ctx, state } = load();
  state.team = { ownerUserId: '' };
  assert.equal(ctx._tpSyncTargetIsSafe('sync'), false);
});

test('legitimate switch (new data key) re-arms the guard', () => {
  const { ctx, state } = load();
  ctx.window._activeDBKey = 'tp_fatemeh_v3';
  assert.equal(ctx._tpSyncTargetIsSafe('sync'), true);
  state.account = 'ws2';
  assert.equal(ctx._tpSyncTargetIsSafe('sync'), false, 'workspace changed but data not reloaded');
  ctx.window._activeDBKey = 'tp_fatemeh_v3_ws2';
  assert.equal(ctx._tpSyncTargetIsSafe('sync'), true);
});

test('leaving flag blocks every save', () => {
  const { ctx } = load();
  ctx.window._leavingTeamAccess = true;
  assert.equal(ctx._tpSyncTargetIsSafe('sync'), false);
});

test('page-close save and todo delta both check the guard', () => {
  assert.match(extract(app, '_flushPendingServerSyncKeepalive'), /_tpSyncTargetIsSafe\('pagehide'\)/);
  assert.match(extract(app, '_syncTodoDelta'), /_tpSyncTargetIsSafe\('todo-delta'\)/);
  assert.match(extract(app, '_syncToServerOnce'), /_tpSyncTargetIsSafe\('sync'\)/);
});

test('server refuses a save built on another account\'s document, before the merge path', () => {
  const start = server.indexOf('async function persistWorkspaceDocumentLocked(');
  const persist = server.slice(start, server.indexOf('\nasync function handleSaveData', start));
  const foreignAt = persist.indexOf('foreignDocumentForEtag(');
  const conflictAt = persist.indexOf("'sync_conflict'");
  assert.ok(foreignAt > 0 && foreignAt < conflictAt, 'identity check must run before sync_conflict');
  assert.match(persist, /document_identity_mismatch/);
  const fn = extract(server, 'foreignDocumentForEtag');
  const fakeDb = { prepare: sql => ({ get: (etag, key) => (etag === 'E-MANAGER' && key !== 'manager' ? { account_id: 'manager' } : undefined) }) };
  const check = vm.runInNewContext(`(${fn})`, { db: fakeDb, logger: { error() {} }, String });
  assert.equal(check('fatemeh', 'E-MANAGER'), 'manager');
  assert.equal(check('manager', 'E-MANAGER'), null);
  assert.equal(check('fatemeh', null), null);
});

test('هستی (staff of two businesses) switching manager → Fatemeh: manager data never saved into Fatemeh', () => {
  const { ctx, state } = load();
  state.user = { id: 'hasti' };
  state.team = { ownerUserId: 'manager' };
  ctx.window._activeDBKey = 'tp_team_manager_v3_default';
  assert.equal(ctx._tpSyncTargetIsSafe('sync'), true);
  // _teamSwitchTo writes the new session, page reload pending, memory = manager data
  state.team = { ownerUserId: 'fatemeh' };
  assert.equal(ctx._tpSyncTargetIsSafe('pagehide'), false);
  // after reload the new account's key is set and Fatemeh's own data is loaded
  ctx.window._activeDBKey = 'tp_team_fatemeh_v3_default';
  assert.equal(ctx._tpSyncTargetIsSafe('sync'), true);
});

test('a device that has not loaded the account yet sends no whole document, and resumes after the answer', () => {
  const { ctx, state } = load();
  ctx.window._activeDBKey = 'tp_fatemeh_v3';
  state.neverLoaded = true;
  assert.equal(ctx._tpSyncTargetIsSafe('sync'), false);
  assert.equal(ctx._tpSyncTargetIsSafe('pagehide'), false);
  ctx.window._tpServerAnswered = true;
  assert.equal(ctx._tpSyncTargetIsSafe('sync'), true);
});
