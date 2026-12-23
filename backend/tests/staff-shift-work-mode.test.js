const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const install = require('../routes/staffShifts');

function setup(t) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  const person = { id: 7 };
  let handler;
  install({ post: (path, auth, fn) => { handler = fn; } }, {
    db, resolveWorkspace: () => ({ storageKey: 'a' }), canAccessWorkspace: () => true,
    getTeamGrant: () => ({ staffId: 7 }), loadWorkspaceMetaAsync: () => ({ serialized: JSON.stringify({ staff: [person] }) }),
  });
  async function send(action, body = {}, id = 'worker') {
    const res = { set() {}, status() { return this; }, sendStatus: code => code, json: data => data.error || data };
    return handler({ params: { accountId: 'boss' }, user: { id }, body: { staff: 7, action, ...body } }, res, e => { throw e; });
  }
  return { person, send };
}
const report = { report: 'done', evidence: [] };

test('remote staff start without location or photo and are approved only after the report', async t => {
  const { person, send } = setup(t);
  person.work_mode = 'remote';
  assert.ok((await send('start')).ok);
  assert.equal(await send('start'), 409);
  const list = await send('list');
  assert.equal(list.workMode, 'remote');
  const { id, mode } = list.rows[0];
  assert.equal(mode, 'remote');
  assert.equal(await send('review', { id, decision: 'approved' }, 'boss'), 'remoteOpen');
  assert.equal(await send('finish', { id, report: ' ', evidence: [] }), 400);
  assert.ok((await send('finish', { id, ...report })).ok);
  assert.ok((await send('review', { id, decision: 'approved' }, 'boss')).ok);
  const row = await send('detail', { id }, 'boss');
  assert.deepEqual([row.mode, row.selfie, row.decision, row.report], ['remote', null, 'approved', 'done']);
});

test('project staff record no hours but can still close an open shift', async t => {
  const { person, send } = setup(t);
  person.work_mode = 'remote';
  await send('start');
  person.work_mode = 'project';
  const { rows: [{ id }] } = await send('list');
  assert.ok((await send('finish', { id, ...report })).ok);
  assert.equal(await send('start'), 'noHours');
});

test('on-site stays the default and the request cannot choose the mode', async t => {
  const { person, send } = setup(t);
  assert.equal(await send('start', { work_mode: 'remote', mode: 'remote' }), 'unconfigured');
  person.work_mode = 'anything';
  assert.equal(await send('start'), 'unconfigured');
  assert.equal((await send('list')).workMode, 'onsite');
});
