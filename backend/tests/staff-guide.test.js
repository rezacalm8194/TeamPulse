const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const install = require('../routes/staffGuide');

const DATA = {
  staff_roles: [{ id: 4, label: 'سئوکار' }, { id: 5, label: 'ادیتور' }],
  staff: [
    { id: 1, name: 'الف', lname: 'یک', salary: 111222, card_number: '6037', roles: [{ role_id: 4, amount: 99 }] },
    { id: 2, name: 'ب', roles: [{ role_id: 5 }, { role_id: 4 }] },
    { id: 3, name: 'پ', is_active: false, roles: [] },
  ],
  instructions: [{ id: 70, title: 'راهنمای مقاله', content: 'متن', type: 'note' }, { id: 71, title: 'محرمانه', content: 'راز' }],
};
const MEMBERS = { one: { email: 'One@x.ir', staffId: '1' }, two: { email: 'two@x.ir', staffId: '2' }, ended: { email: 'e@x.ir', staffId: '3' } };

function setup(t, layout = 'parts') {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec("CREATE TABLE accounts(id TEXT PRIMARY KEY); INSERT INTO accounts VALUES('boss'),('other')");
  const routes = {};
  const router = { get: (p, a, fn) => { routes['GET ' + p] = fn; }, post: (p, a, fn) => { routes['POST ' + p] = fn; }, patch() {}, delete() {} };
  install(router, {
    db, auth: null,
    resolveWorkspace: req => ({ workspaceId: req.query.workspace || 'default', storageKey: 'k' }),
    canAccessWorkspace: (req, owner) => req.user.id === owner || (owner === 'boss' && !!MEMBERS[req.user.id]) || req.user.id === 'admin',
    getTeamGrant: req => MEMBERS[req.user.id] || null,
    loadWorkspaceMetaAsync: async () => layout === 'parts' ? { layout } : { serialized: JSON.stringify(DATA) },
    loadDocumentPartsAsync: async (d, k, parts) => ({ data: Object.fromEntries(parts.map(p => [p, DATA[p]])) }),
  });
  async function call(method, path, user, body, query = {}) {
    let status = 200, out;
    const res = { set() {}, status(c) { status = c; return res; }, sendStatus(c) { status = c; }, json(v) { out = v; } };
    await routes[`${method} /api/staff/${path}`]({ user: { id: user }, query: { account_id: 'boss', ...query }, body }, res, e => { throw e; });
    return { status, body: out };
  }
  const save = async (over = {}, query) => {
    const { body } = await call('GET', 'guide', 'boss', null, query);
    return call('POST', 'guide', 'boss', { revision: body.revision, rules: body.rules.items, roles: body.roles, staff: body.staff, ...over }, query);
  };
  const profile = user => call('GET', 'my-profile', user);
  const ack = async user => { const { rules } = (await profile(user)).body; return call('POST', 'ack-rules', user, { version: rules.version, updated_at: rules.updated_at }); };
  return { call, save, profile, ack };
}
const RULES = [{ title: 'پاسخ‌گویی', text: 'تا ۲ ساعت' }];

test('rules start at version 1 and only an explicit request raises it', async t => {
  const { save } = setup(t);
  assert.equal((await save({ rules: RULES, request_ack: true })).body.rules.version, 1);
  const edited = await save({ rules: [{ id: 'a', title: 'x', text: 'y' }, { title: ' ', text: '' }] });
  assert.equal(edited.body.rules.version, 1);
  assert.equal(edited.body.rules.items.length, 1, 'empty items are dropped');
  const same = await save();
  assert.equal(same.body.rules.updated_at, edited.body.rules.updated_at, 'saving expectations does not touch the rules date');
  assert.equal((await save({ request_ack: true })).body.rules.version, 2);
});

test('a teammate acknowledges the current version and must do it again after a bump', async t => {
  const { call, save, profile, ack } = setup(t);
  assert.equal((await profile('one')).body.needs_ack, false, 'nothing to read yet');
  await save({ rules: RULES });
  assert.equal((await profile('one')).body.needs_ack, true);
  assert.equal((await ack('one')).body.needs_ack, false);
  assert.equal((await profile('two')).body.needs_ack, true, 'one person never confirms for another');
  await save({ request_ack: true });
  const again = (await profile('one')).body;
  assert.deepEqual([again.needs_ack, again.ack.version, again.rules.version], [true, 1, 2]);
  await ack('one');
  const { acks } = (await call('GET', 'guide', 'boss')).body;
  assert.deepEqual(acks.map(a => [a.member_email, a.staff_id, a.member_name, a.version]), [['one@x.ir', '1', 'الف یک', 2]]);
  assert.ok(Date.parse(acks[0].acknowledged_at));
});

test('text that changed while the page was open cannot be acknowledged', async t => {
  const { call, save, profile } = setup(t);
  await save({ rules: RULES });
  const seen = (await profile('one')).body.rules;
  await new Promise(r => setTimeout(r, 5));
  await save({ rules: [{ title: 'تازه' }] });
  assert.equal((await call('POST', 'ack-rules', 'one', { version: seen.version, updated_at: seen.updated_at })).status, 409);
  assert.equal((await profile('one')).body.needs_ack, true);
});

for (const layout of ['parts', 'full']) {
  test(`a teammate gets own roles + own expectations and nothing about others (${layout})`, async t => {
    const { save, profile } = setup(t, layout);
    await save({
      roles: { 4: [{ text: 'هفته‌ای ۳ مقاله', instruction_id: 70 }], 5: [{ text: 'تدوین روزانه' }] },
      staff: { 1: [{ text: 'ویژه الف' }], 2: [{ text: 'ویژه ب', instruction_id: 71 }] },
    });
    const { body } = await profile('one');
    assert.deepEqual(body.roles.map(r => [r.label, r.expectations.map(e => e.text)]), [['سئوکار', ['هفته‌ای ۳ مقاله']]]);
    assert.deepEqual(body.roles[0].expectations[0].guide, { title: 'راهنمای مقاله', content: 'متن' });
    assert.deepEqual(body.expectations.map(e => e.text), ['ویژه الف']);
    assert.doesNotMatch(JSON.stringify(body), /ویژه ب|تدوین|محرمانه|راز|111222|6037|x\.ir|revision|acks/);
    assert.deepEqual((await profile('two')).body.roles.map(r => r.label), ['ادیتور', 'سئوکار']);
  });
}

test('management is owner-only; owner, strangers, admins and ended staff have no staff page', async t => {
  const { call, save } = setup(t);
  await save({ rules: RULES });
  for (const user of ['one', 'admin', 'other']) {
    assert.equal((await call('GET', 'guide', user)).status, 403);
    assert.equal((await call('POST', 'guide', user, { revision: 1, rules: [], roles: {}, staff: {} })).status, 403);
  }
  for (const user of ['boss', 'admin', 'other', 'ended']) {
    assert.equal((await call('GET', 'my-profile', user)).status, 403, user);
    assert.equal((await call('POST', 'ack-rules', user, { version: 1 })).status, 403, user);
  }
});

test('stale saves, bad input and other workspaces are kept apart', async t => {
  const { call, save } = setup(t);
  await save({ rules: RULES });
  assert.equal((await call('POST', 'guide', 'boss', { revision: 0, rules: [], roles: {}, staff: {} })).status, 409);
  assert.equal((await save({ rules: 'x' })).status, 400);
  assert.equal((await save({ rules: Array(41).fill({ title: 'x' }) })).status, 400);
  assert.equal((await save({ roles: { 4: 'x' } })).status, 400);
  const twins = await save({ rules: [{ id: 'a', title: '1' }, { id: 'a', title: '2' }] });
  assert.equal(new Set(twins.body.rules.items.map(i => i.id)).size, 2);
  assert.equal((await call('GET', 'guide', 'boss', null, { workspace: 'acc_two' })).body.rules.items.length, 0);
});

test('«صفحهٔ من» is for teammates only and is their landing page', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../app.js'), 'utf8');
  const fn = name => src.match(new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n}`))[0];
  let session = null;
  const api = new Function('_teamAccessSession', '_normalizeTeamPermissions', '_SAFE_RESTORE_PAGES',
    `${fn('_teamCan')}${fn('_teamDefaultPage')} return { can: _teamCan, home: _teamDefaultPage };`)(() => session, p => p || [], ['todolist']);
  assert.equal(api.can('my-page'), false);
  assert.equal(api.can('staff'), true);
  assert.equal(api.home(), 'home');
  session = { permissions: [] };
  assert.equal(api.can('my-page'), true);
  assert.equal(api.can('staff'), false);
  assert.equal(api.home(), 'my-page');
  assert.match(fn('_applyTeamAccessToNav'), /el\.style\.display = _teamCan\(page\) \? '' : 'none'/, 'owners never see the item');
  assert.match(fn('_acceptTeamInviteToken'), /currentPage = 'my-page'/);
});
