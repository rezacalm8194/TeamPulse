// پرسنلی که برای چند مجموعه کار می‌کند: جابه‌جایی امن بین حساب‌ها (سمت کاربر)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.resolve(__dirname, '../../app.js'), 'utf8');

function extract(name) {
  const m = new RegExp(`(async )?function ${name}\\(`).exec(app);
  assert.ok(m, `missing ${name}`);
  let depth = 0;
  for (let i = app.indexOf('{', m.index); i < app.length; i++) {
    if (app[i] === '{') depth++;
    if (app[i] === '}' && --depth === 0) return app.slice(m.index, i + 1);
  }
  throw new Error(`unclosed ${name}`);
}
const lineOf = re => { const m = re.exec(app); assert.ok(m, String(re)); return m[0]; };

function load({ unsent = false, confirm = true, session = null } = {}) {
  const store = new Map();
  if (session) store.set('tp_team_access_session', JSON.stringify(session));
  const calls = { sync: 0, reload: 0, confirm: 0, toasts: [], currentAccount: null };
  const ctx = {
    TEAM_ACCESS_SESSION_KEY: 'tp_team_access_session',
    TEAM_ROLE_PRESETS: { staff_basic: { label: 'پرسنل عادی' }, assistant_manager: { label: 'منیجر / دستیار' } },
    _SAFE_RESTORE_PAGES: ['todolist', 'students', 'sessions'],
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { hash: '', reload: () => { calls.reload++; } },
    window: {},
    _sbUser: { email: 'Staff@Example.test' },
    _syncToServer: async () => { calls.sync++; },
    _readServerSyncPending: () => (unsent ? { reason: 'save' } : null),
    _readDurableTodoDeltaQueue: () => [],
    tpConfirm: async () => { calls.confirm++; return confirm; },
    showToast: msg => calls.toasts.push(msg),
    closeModal() {},
    _setCurrentAccountId: id => { calls.currentAccount = id; },
    _normalizeTeamPermissions: p => (Array.isArray(p) ? [...new Set(p)] : []),
    setTimeout: (fn, ms) => { if (ms <= 200) fn(); return 0; },
    clearInterval() {}, clearTimeout() {},
    Promise, JSON, String, Array, Number, Date,
  };
  vm.createContext(ctx);
  vm.runInContext(extract('_teamAccessSession'), ctx);
  vm.runInContext(lineOf(/const _TEAM_ACCOUNT_COLORS = \[[^\]]*\];/).replace('const ', 'var '), ctx);
  for (const name of ['_teamMembershipIsCurrent', '_teamRoleLabel', '_teamAccountColor', '_teamSwitchTo']) vm.runInContext(extract(name), ctx);
  return { ctx, store, calls };
}

const target = {
  ownerUserId: 'owner-a', ownerName: 'رضا صفری', ownerEmail: 'a@x', accountId: 'acc_branch2',
  businessName: 'کوچینگ رضا صفری', inviteId: 'm1', staffId: '7', roleKey: 'assistant_manager',
  permissions: ['students', 'todolist'],
};

test('switching saves the current account first, then writes the target access record and reloads', async () => {
  const { ctx, store, calls } = load();
  await ctx._teamSwitchTo(target);
  assert.equal(calls.sync, 1);
  assert.equal(calls.confirm, 0);
  assert.equal(ctx.window._leavingTeamAccess, true); // sync متوقف شد تا داده‌ی این حساب در حساب مقصد نوشته نشود
  const s = JSON.parse(store.get('tp_team_access_session'));
  assert.equal(s.ownerUserId, 'owner-a');
  assert.equal(s.accountId, 'acc_branch2');
  assert.equal(s.email, 'staff@example.test');
  assert.equal(s.roleKey, 'assistant_manager');
  assert.equal(s.businessName, 'کوچینگ رضا صفری');
  assert.equal(calls.currentAccount, 'acc_branch2');
  assert.equal(ctx.location.hash, 'students');
  assert.equal(calls.reload, 1);
});

test('unsent changes: asks first, and «بمان» keeps everything as it was', async () => {
  const before = { ownerUserId: 'owner-b', accountId: 'default', email: 'staff@example.test' };
  const { ctx, store, calls } = load({ unsent: true, confirm: false, session: before });
  await ctx._teamSwitchTo(target);
  assert.equal(calls.confirm, 1);
  assert.equal(calls.reload, 0);
  assert.notEqual(ctx.window._leavingTeamAccess, true);
  assert.deepEqual(JSON.parse(store.get('tp_team_access_session')), before);
});

test('going back to my own account removes the team access record', async () => {
  const { ctx, store, calls } = load({ session: { ownerUserId: 'owner-a', accountId: 'default' } });
  await ctx._teamSwitchTo(null);
  assert.equal(store.has('tp_team_access_session'), false);
  assert.equal(calls.reload, 1);
});

test('current account, role labels and colors', () => {
  const { ctx } = load({ session: { ownerUserId: 'owner-a', accountId: 'acc_branch2' } });
  assert.equal(ctx._teamMembershipIsCurrent(target), true);
  assert.equal(ctx._teamMembershipIsCurrent({ ...target, accountId: 'default' }), false);
  assert.equal(ctx._teamRoleLabel('assistant_manager'), 'منیجر / دستیار');
  assert.equal(ctx._teamAccountColor('owner-a', 'x'), ctx._teamAccountColor('owner-a', 'x')); // ثابت برای هر حساب
  assert.match(ctx._teamAccountColor('owner-a', 'x'), /^#[0-9a-f]{6}$/);
});

test('the account menu opens the list for staff instead of refusing', () => {
  assert.doesNotMatch(app, /این بخش برای دسترسی هم‌تیمی در دسترس نیست/);
  assert.match(app, /_renderTeamAccountSwitcher\(\);\s*return;/);
  assert.match(app, /_teamFillMembershipsSection\(document\.getElementById\('team-memberships-section'\)\);/);
});
