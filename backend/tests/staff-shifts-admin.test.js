'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const registerStaffShifts = require('../routes/staffShifts');

function createHarness() {
  const db = new Database(':memory:');
  let handler = null;
  const router = {
    post(route, _auth, fn) {
      if (route === '/:accountId/staff-shifts') handler = fn;
    },
  };
  registerStaffShifts(router, {
    db,
    auth: (_req, _res, next) => next(),
    resolveWorkspace: (_req, _res, target) => ({ workspaceId: 'default', storageKey: target }),
    canAccessWorkspace: (req, target) => req.user.id === target || req.user.role === 'admin',
    getTeamGrant: () => null,
    loadWorkspaceMetaAsync: async () => null,
    loadDocumentPartsAsync: async () => ({ data: {} }),
  });

  const call = async (user, accountId, body) => {
    let status = 200;
    let json = null;
    const res = {
      set() {},
      sendStatus(code) { status = code; return this; },
      status(code) { status = code; return this; },
      json(data) { json = data; return this; },
    };
    await handler({ user, params: { accountId }, body }, res, err => { throw err; });
    return { status, json };
  };
  return { db, call };
}

test('staff-shifts overview allows owner and impersonating admin, and blocks unauthorized users', async t => {
  const { db, call } = createHarness();
  t.after(() => db.close());

  const ownerRes = await call({ id: 'user-1', role: 'user' }, 'user-1', { action: 'overview' });
  assert.equal(ownerRes.status, 200);
  assert.deepEqual(ownerRes.json, { rows: [], latest: [] });

  const adminRes = await call({ id: 'admin-1', role: 'admin' }, 'user-1', { action: 'overview' });
  assert.equal(adminRes.status, 200);
  assert.deepEqual(adminRes.json, { rows: [], latest: [] });

  const otherRes = await call({ id: 'user-2', role: 'user' }, 'user-1', { action: 'overview' });
  assert.equal(otherRes.status, 403);
});
