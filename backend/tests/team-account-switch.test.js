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
    _teamDropStaleLocalCache: () => { calls.dropCache = (calls.dropCache || 0) + 1; return true; },
    _normalizeTeamPermissions: p => (Array.isArray(p) ? [...new Set(p)] : []),
    setTimeout: (fn, ms) => { if (ms <= 200) fn(); return 0; },
    clearInterval() {}, clearTimeout() {},
    Promise, JSON, String, Array, Number, Date,
  };
  vm.createContext(ctx);
  vm.runInContext(extract('_teamAccessSession'), ctx);
  vm.runInContext(lineOf(/const _TEAM_ACCOUNT_COLORS = \[[^\]]*\];/).replace('const ', 'var '), ctx);
  for (const name of ['_teamMembershipIsCurrent', '_teamRoleLabel', '_teamAccountColor', '_teamWriteSession', '_teamSwitchTo']) vm.runInContext(extract(name), ctx);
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
  assert.equal(calls.dropCache, 1); // داده‌ی حساب مقصد تازه از سرور می‌آید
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

// ── «خروج از دسترسی هم‌تیمی» نباید پرسنل را از حساب خودش بیرون بیندازد ──
test('the logout button runs only one action: leave team access for staff, sign out otherwise', () => {
  const bind = fs.readFileSync(path.resolve(__dirname, '../../tp-inline-bind.js'), 'utf8');
  const m = /function _tpSignOut\(\) \{[\s\S]*?\n\}/.exec(bind);
  assert.ok(m, 'missing _tpSignOut');
  const calls = [];
  const ctx = { _auth: { signOut: () => calls.push('signOut') }, _leaveTeamAccess: () => calls.push('leave'), guest: true };
  ctx._isTeamGuest = () => ctx.guest;
  vm.createContext(ctx);
  vm.runInContext(m[0], ctx);
  ctx._tpSignOut();
  assert.deepEqual(calls, ['leave']);
  ctx.guest = false;
  ctx._tpSignOut();
  assert.deepEqual(calls, ['leave', 'signOut']);
  // دکمه‌ها handler دوم نمی‌گیرند (قبلاً هر دو با هم اجرا می‌شدند)
  const ui = extract('_updateAuthUI');
  assert.doesNotMatch(ui, /\.onclick = teamSession/);
  assert.doesNotMatch(ui, /onclick = .*signOut/);
});

test('leaving team access saves first (same safe path as switching)', () => {
  assert.match(extract('_leaveTeamAccess'), /return _teamSwitchTo\(null\);/);
});

test('entering an employer again starts from the server unless unsent work exists', () => {
  const store = new Map();
  const deleted = [];
  const ctx = {
    SERVER_SYNC_PENDING_PREFIX: 'tp_pending_server_sync_',
    SERVER_SYNC_BASELINE_PREFIX: 'tp_server_sync_baseline_',
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    _idbDeleteDatabaseSnapshot: async k => { deleted.push(k); },
    encodeURIComponent, JSON, String, Array,
  };
  vm.createContext(ctx);
  vm.runInContext(extract('_teamSessionStorageKey').replace('_teamAccessSession()', 'null').replace('_userDBKey()', "'own'"), ctx);
  vm.runInContext(extract('_teamDropStaleLocalCache'), ctx);
  const session = { ownerUserId: 'owner-a', accountId: 'acc_branch2' };
  const key = ctx._teamSessionStorageKey(session);
  const pendingKey = 'tp_pending_server_sync_' + encodeURIComponent(key);

  store.set(key, '{"old":true}');
  store.set(pendingKey, '{"reason":"save"}');
  assert.equal(ctx._teamDropStaleLocalCache(session), false); // تغییرات ارسال‌نشده می‌ماند
  assert.equal(store.has(key), true);

  store.delete(pendingKey);
  store.set('teampulse_todo_delta_q_' + key, '[{"id":1}]');
  assert.equal(ctx._teamDropStaleLocalCache(session), false);

  store.set('teampulse_todo_delta_q_' + key, '[]');
  assert.equal(ctx._teamDropStaleLocalCache(session), true);
  assert.equal(store.has(key), false);
  assert.deepEqual(deleted, [key]);
  assert.match(extract('_acceptTeamInviteToken'), /_teamDropStaleLocalCache\(_teamAccessSession\(\)\);/);
  assert.match(extract('_teamWriteSession'), /_teamDropStaleLocalCache\(_teamAccessSession\(\)\);/);
});

test('fresh entry: an empty phone cache never hides the employer data coming from the server', () => {
  const load = app.slice(app.indexOf('async function _loadFromServerImpl('), app.indexOf('async function _loadFromServer(options'));
  const team = load.slice(load.indexOf('    if (teamSession) {\n      const { serverTime, localTime }'));
  const guard = team.indexOf('if (teamLocalEmpty && data && !_readServerSyncPending())');
  assert.ok(guard > 0, 'missing empty-cache guard');
  // پیش از شاخه‌هایی که «محلیِ جدیدتر» را نگه می‌دارند و فقط todoها را ادغام می‌کنند
  assert.ok(guard < team.indexOf('if (localTime > serverTime'));
  assert.ok(guard < team.indexOf('if (serverTime && localTime && serverTime < localTime)'));
  const block = team.slice(guard, team.indexOf('return true;', guard));
  assert.match(block, /_db = data;/);
  assert.match(block, /data\.todos = hydratedTodos/);
  assert.match(block, /_teamSyncSessionPermissions\(\);/);
});

// شمارنده‌ی کارها ۱۲ بود ولی «کارهای من» خالی: کار به ردیف پرسنلیِ دیگری از همان شخص داده شده بود
test('my tasks: every staff id the server treats as mine counts (same rule as the server)', () => {
  const store = new Map();
  const ctx = {
    TEAM_ACCESS_SESSION_KEY: 'tp_team_access_session',
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    _sbUser: { email: 'hasti@example.test' },
    staffIsPersonnel: () => true,
    _db: {
      staff: [
        { id: 7, name: 'هستی (قدیمی)', email: 'Hasti@Example.test' },
        { id: 31, name: 'هستی', work_email: 'hasti@example.test' },
        { id: 40, name: 'دیگری', email: 'x@example.test' },
      ],
      team_members: [{ email: 'hasti@example.test', staff_id: '55', status: 'فعال' }],
    },
    JSON, String, Set,
  };
  store.set('tp_team_access_session', JSON.stringify({ ownerUserId: 'o', staffId: '7', email: 'hasti@example.test' }));
  vm.createContext(ctx);
  for (const name of ['_teamAccessSession', '_teamEmail', '_todoCurrentTeamMember', '_todoSessionStaff', '_todoOwnStaffIds', '_todoIsOwnAssigned']) vm.runInContext(extract(name), ctx);
  vm.runInContext("var _todoOwnIdsCache = null; function _isTeamGuest(){ return true; }", ctx);
  assert.equal(ctx._todoIsOwnAssigned({ assignee_id: 7 }), true);
  assert.equal(ctx._todoIsOwnAssigned({ assignee_id: 31 }), true);   // ردیف دیگرِ همین شخص (با work_email)
  assert.equal(ctx._todoIsOwnAssigned({ staffId: '55' }), true);     // staff_id عضو تیم
  assert.equal(ctx._todoIsOwnAssigned({ assigneeEmail: 'HASTI@example.test' }), true);
  assert.equal(ctx._todoIsOwnAssigned({ assignee_id: 40 }), false);  // کار پرسنل دیگر
  assert.equal(ctx._todoIsOwnAssigned({}), false);
});
