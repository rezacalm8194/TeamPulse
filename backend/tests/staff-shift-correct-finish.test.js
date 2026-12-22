const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const install = require('../routes/staffShifts');

const hour = 3600000;
const ago = h => new Date(Date.now() - h * hour).toISOString();

function setup(t) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  // Table as it was before corrections existed, with one row already in it.
  db.prepare(`CREATE TABLE staff_shifts (id INTEGER PRIMARY KEY AUTOINCREMENT, space TEXT, staff TEXT, member TEXT,
    started TEXT, selfie TEXT, decision TEXT DEFAULT 'pending', reviewed TEXT, finished TEXT, report TEXT, evidence TEXT)`).run();
  const add = (started, finished, decision = 'approved') => db.prepare("INSERT INTO staff_shifts(space,staff,member,started,finished,decision) VALUES('a','7','worker',?,?,?)").run(started, finished, decision).lastInsertRowid;
  const first = add(ago(30), ago(20));
  let handler;
  const boot = () => install({ post: (path, auth, fn) => { handler = fn; } }, {
    db, resolveWorkspace: req => ({ storageKey: req.space }), canAccessWorkspace: () => true,
    getTeamGrant: () => ({ staffId: 7 }), loadWorkspaceMetaAsync: () => ({ serialized: '{"staff":[{"id":7}]}' }),
  });
  boot(); boot(); // a restart must not fail on columns that exist
  async function send(action, body = {}, id = 'boss', space = 'a') {
    const res = { set() {}, status() { return this; }, sendStatus: code => code, json: data => data.error || data };
    return handler({ params: { accountId: 'boss' }, user: { id }, space, body: { staff: 7, action, ...body } }, res, e => { throw e; });
  }
  return { add, send, first };
}

test('manager corrects the end and the time recorded by staff is kept', async t => {
  const { send, first } = setup(t);
  const original = (await send('detail', { id: first })).finished;
  assert.ok((await send('setFinish', { id: first, finished: ago(24) })).ok);
  assert.ok((await send('setFinish', { id: first, finished: ago(25) })).ok);
  const row = await send('detail', { id: first }, 'worker');
  assert.equal(row.finished_original, original);
  assert.ok(row.corrected);
  assert.equal(Math.round((Date.parse(row.finished) - Date.parse(row.started)) / hour), 5);
  assert.ok((await send('list')).rows[0].corrected);
});

test('ending a forgotten shift lets the staff member start again and blocks a late finish', async t => {
  const { add, send } = setup(t);
  const id = add(ago(18), null);
  assert.ok((await send('setFinish', { id, finished: ago(10) })).ok);
  const row = await send('detail', { id });
  assert.equal(row.finished_original, null);
  assert.equal(await send('finish', { id, report: 'late', evidence: [] }, 'worker'), 409);
  assert.ok(add(ago(1), null, 'pending'));
});

test('staff, wrong times, rejected rows and other workspaces are refused', async t => {
  const { add, send, first } = setup(t);
  assert.equal(await send('setFinish', { id: first, finished: ago(21) }, 'worker'), 403);
  assert.equal(await send('setFinish', { id: first, finished: ago(31) }), 'finishBefore');
  assert.equal(await send('setFinish', { id: first, finished: ago(-1) }), 'finishFuture');
  assert.equal(await send('setFinish', { id: first, finished: ago(1) }), 'finishLong');
  assert.equal(await send('setFinish', { id: first, finished: 'x' }), 400);
  assert.equal(await send('setFinish', { id: first, finished: ago(21) }, 'boss', 'b'), 409);
  const rejected = add(ago(5), null, 'rejected');
  assert.equal(await send('setFinish', { id: rejected, finished: ago(2) }), 409);
});
