// GET /api/auth/team-memberships — منطق مسیر با پایگاه‌دادهٔ ساختگی (بدون ماژول بومی sqlite)،
// تا روی هر سیستمی اجرا شود. نسخهٔ کامل با سرور واقعی: team-memberships.integration.test.js
process.env.JWT_SECRET = process.env.JWT_SECRET || 'team-memberships-test-secret-0123456789abcdef';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

const routesDir = path.resolve(__dirname, '../routes');
const resolveFrom = rel => path.resolve(routesDir, rel);

function loadRouteWithStubs(world) {
  const fakeDb = {
    prepare(sql) {
      return {
        all: (...args) => (/FROM team_access_grants g/.test(sql) ? world.grants(args[0]) : []),
        get: (...args) => (/SELECT name FROM account_workspaces/.test(sql) ? world.workspaceName(args[0], args[1]) : undefined),
        run: () => ({ changes: 0 }),
      };
    },
    exec() {},
  };
  const stubs = {
    [resolveFrom('../config/database')]: fakeDb,
    [resolveFrom('../middleware/auth')]: (req, _res, next) => next(),
    [resolveFrom('../utils/tokenRevocation')]: {
      ensureTokenRevocationSchema() {}, currentTokenVersion: () => 0, bumpTokenVersion() {}, revokeJti() {}, purgeExpiredRevokedTokens() {},
    },
    [resolveFrom('../utils/documentStore')]: {
      loadWorkspaceMeta: () => ({ layout: 'parts' }),
      loadDocumentParts: (_db, key) => world.doc(key),
    },
    [resolveFrom('../utils/workspaceTrash')]: { isWorkspaceActive: (_db, owner, ws) => world.workspaceActive(owner, ws) },
    [resolveFrom('../utils/accountTrash')]: {
      ensureAccountTrashSchema() {}, isAccountActive: (_db, id) => world.accountActive(id), ACCOUNT_DEACTIVATED_MESSAGE: 'x',
    },
    [resolveFrom('../utils/logger')]: { logger: { info() {}, warn() {}, error() {} } },
  };
  const realSchema = require(resolveFrom('../utils/teamAccessSchema'));
  stubs[resolveFrom('../utils/teamAccessSchema')] = { ...realSchema, ensureTeamAccessSchema() {} };
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (parent && parent.filename && path.dirname(parent.filename) === routesDir) {
      const full = request.startsWith('.') ? path.resolve(routesDir, request) : null;
      const key = full && Object.keys(stubs).find(k => k === full || k === full.replace(/\.js$/, ''));
      if (key) return stubs[key];
    }
    return origLoad.apply(this, arguments);
  };
  try {
    delete require.cache[require.resolve(resolveFrom('auth.js'))];
    return require(resolveFrom('auth.js'));
  } finally {
    Module._load = origLoad;
  }
}

async function callMemberships(router, user) {
  const layer = router.stack.find(l => l.route && l.route.path === '/team-memberships' && l.route.methods.get);
  assert.ok(layer, 'GET /team-memberships route missing');
  const handlers = layer.route.stack.map(s => s.handle);
  let status = 200, body;
  const res = { status(c) { status = c; return res; }, json(b) { body = b; return res; } };
  const req = { user, requestId: 't' };
  for (const h of handlers) {
    let nextCalled = false;
    await h(req, res, () => { nextCalled = true; });
    if (!nextCalled) break;
  }
  return { status, body };
}

const member = 'staff-multi@example.test';
const key = (o, w) => require(resolveFrom('../utils/teamAccessSchema')).workspaceStorageKey(o, w);
const world = {
  grants: email => email !== member ? [] : [
    { owner_account_id: 'owner-a', workspace_id: 'default', staff_id: '7', invite_id: 'inv-a', permissions: '["todolist"]', owner_name: 'رضا صفری', owner_email: 'a@x' },
    { owner_account_id: 'owner-b', workspace_id: 'acc_branch2', staff_id: '7', invite_id: 'inv-b', permissions: '["todolist"]', owner_name: 'مریم', owner_email: 'b@x' },
    { owner_account_id: 'owner-c', workspace_id: 'default', staff_id: '', invite_id: '', permissions: '[]', owner_name: 'C', owner_email: 'c@x' },
    { owner_account_id: 'owner-d', workspace_id: 'default', staff_id: '', invite_id: '', permissions: '[]', owner_name: 'D', owner_email: 'd@x' },
    { owner_account_id: 'owner-e', workspace_id: 'acc_gone99', staff_id: '', invite_id: '', permissions: '[]', owner_name: 'E', owner_email: 'e@x' },
    { owner_account_id: 'me', workspace_id: 'default', staff_id: '', invite_id: '', permissions: '[]', owner_name: 'خودم', owner_email: member },
  ],
  workspaceName: (o, w) => (o === 'owner-b' && w === 'acc_branch2' ? { name: 'شعبه دوم' } : undefined),
  accountActive: id => id !== 'owner-d',
  workspaceActive: (o, w) => !(o === 'owner-e' && w === 'acc_gone99'),
  doc: k => ({
    [key('owner-a', 'default')]: { scalars: { meta: { appTitle: 'کوچینگ رضا صفری' } }, collections: { team_members: [{ id: 'm1', email: member.toUpperCase(), role_key: 'assistant_manager', permissions: ['students', 'todolist'] }] } },
    [key('owner-b', 'acc_branch2')]: { scalars: { meta: {} }, collections: { team_members: [{ id: 'm2', email: member, role_key: 'staff_basic' }] } },
    [key('owner-c', 'default')]: { scalars: { meta: { appTitle: 'حذف‌شده' } }, collections: { team_members: [{ id: 'm3', email: member, status: 'حذف‌شده' }] } },
  }[k] || { scalars: {}, collections: {} }),
};

test('lists only the accounts that still give this staff member access', async () => {
  const router = loadRouteWithStubs(world);
  const { status, body } = await callMemberships(router, { id: 'me', email: member.toUpperCase() });
  assert.equal(status, 200);
  const owners = body.memberships.map(m => m.ownerUserId).sort();
  // C: مدیر حذفش کرده · D: حساب غیرفعال · E: میزکار حذف‌شده · me: حساب خودش
  assert.deepEqual(owners, ['owner-a', 'owner-b']);
  const a = body.memberships.find(m => m.ownerUserId === 'owner-a');
  assert.equal(a.businessName, 'کوچینگ رضا صفری');
  assert.equal(a.roleKey, 'assistant_manager');
  assert.equal(a.inviteId, 'm1');
  assert.equal(a.accountId, 'default');
  assert.ok(a.permissions.includes('students'));
  const b = body.memberships.find(m => m.ownerUserId === 'owner-b');
  assert.equal(b.accountId, 'acc_branch2');
  assert.equal(b.businessName, 'شعبه دوم'); // بدون عنوان کسب‌وکار → نام میزکار
  assert.equal(b.roleKey, 'staff_basic');
});

test('a user with no email or no invitations gets an empty list', async () => {
  const router = loadRouteWithStubs(world);
  assert.deepEqual((await callMemberships(router, { id: 'x', email: '' })).body, { memberships: [] });
  assert.deepEqual((await callMemberships(router, { id: 'x', email: 'nobody@example.test' })).body, { memberships: [] });
});
