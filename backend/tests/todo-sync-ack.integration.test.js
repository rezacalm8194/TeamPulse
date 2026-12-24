// پاسخ ذخیره کارها: چه چیزی عوض شد، تا گوشی کارمند بعد از هر تیک کل فهرست را دوباره نگیرد (۱۴۰۵/۱۰/۰۳)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const { ensureAccountTrashSchema } = require('../utils/accountTrash');
const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
const { ensureDocumentStoreSchema, writeWorkspaceDocument } = require('../utils/documentStore');
const { ensureTodoStoreSchema, replaceTodos } = require('../utils/todoStore');

const backendDir = path.resolve(__dirname, '..');

test('a tick answers with the changed tasks and the version before and after', async t => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-todo-ack-'));
  const file = path.join(tempDir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (
    id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner',
    is_active INTEGER DEFAULT 1, token_version INTEGER DEFAULT 0,
    business_name TEXT, business_type TEXT, plan TEXT,
    created_at TEXT DEFAULT (datetime('now')), updated_at TEXT
  )`);
  ensureAccountTrashSchema(db);
  ensureTeamAccessSchema(db);
  ensureDocumentStoreSchema(db);
  ensureTodoStoreSchema(db);
  const pass = bcrypt.hashSync('TeamAccess123!', 4);
  for (const id of ['owner', 'staff']) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, id + '@example.test', pass, id);
  const permissions = ['todolist', 'todo_view_assigned', 'todo_complete_own', 'todo_create_self'];
  const key = workspaceStorageKey('owner', 'default');
  writeWorkspaceDocument(db, key, {
    meta: {}, staff: [{ id: 1, name: 's', email: 'staff@example.test' }],
    team_members: [{ id: 'tm_1', email: 'staff@example.test', staff_id: '1', role_key: 'custom', permissions }],
  }, { replaceAll: true });
  const task = (id, more) => ({ id, title: 't' + id, done: false, status: 'pending', category: 'work', date_jalali: '1405/10/03', updated_at: '2026-12-20T08:00:00.000Z', ...more });
  const mine = { staff_id: 1, assignee_id: 1, assignee_email: 'staff@example.test', visibility: 'assignee' };
  replaceTodos(db, key, [task(1, mine), task(2, mine), task(3, { title: 'private to the owner' })]);
  db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
    VALUES ('owner','default','staff@example.test','1','tm_1','active',?)`).run(JSON.stringify(permissions));

  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], {
    cwd: backendDir, stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), JWT_SECRET: 'todo-ack-test-secret', DB_PATH: file,
      DB_SNAPSHOT_DISABLED: '1', STORAGE_ROOT: path.join(tempDir, 'storage'), LOG_DIR: path.join(tempDir, 'logs') },
  });
  t.after(async () => {
    db.close();
    if (child.exitCode == null) child.kill();
    await new Promise(resolve => child.exitCode == null ? child.once('exit', resolve) : resolve());
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i += 1) {
    if (await fetch(base + '/api/health').then(r => r.ok, () => false)) break;
    assert.ok(i < 100, 'server did not start');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const call = async (token, method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const login = async id => (await call('', 'POST', '/api/auth/login', { email: id + '@example.test', password: 'TeamAccess123!' })).body.token;
  const owner = await login('owner');
  const staff = await login('staff');
  const status = async who => (await call(who, 'GET', '/api/data/owner/status')).body;
  const list = async who => (await call(who, 'GET', '/api/data/owner/todos')).body;
  const tick = (who, row) => call(who, 'POST', '/api/data/owner/todos/delta', {
    operation: 'complete', staff_id: who === staff ? '1' : undefined,
    todo: { ...row, done: true, status: 'completed', done_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  });

  const first = await list(staff);
  assert.deepEqual(first.items.map(x => x.id).sort(), [1, 2]);
  assert.equal(first.todo_key, (await status(staff)).todo_key, 'the list and the poll speak of the same version');

  const saved = await tick(staff, first.items.find(x => x.id === 1));
  assert.equal(saved.status, 200);
  assert.equal(saved.body.todo_sync.from, first.todo_key);
  assert.equal(saved.body.todo_sync.to, (await status(staff)).todo_key);
  assert.deepEqual(saved.body.todo_sync.todos.map(x => [x.id, x.done]), [[1, true]]);

  // ذخیره چیزی غیر از کارها، نسخه فهرست کارها را عوض نمی‌کند
  const before = await status(staff);
  const other = await call(owner, 'POST', '/api/data/owner/delta', { base_etag: before.etag, scalars: { meta: { title: 'x' } } });
  assert.equal(other.status, 200);
  const afterOther = await status(staff);
  assert.notEqual(afterOther.etag, before.etag);
  assert.equal(afterOther.todo_key, before.todo_key);

  // مدیر کاری را عوض کرد: تیک بعدی کارمند از نسخه‌ای شروع می‌شود که گوشی او ندارد
  const ownerList = await list(owner);
  await call(owner, 'POST', '/api/data/owner/todos/delta', { operation: 'edit', todo: { ...ownerList.items.find(x => x.id === 3), title: 'still private', updated_at: new Date().toISOString() } });
  const second = await tick(staff, first.items.find(x => x.id === 2));
  assert.notEqual(second.body.todo_sync.from, saved.body.todo_sync.to);
  assert.ok(!JSON.stringify(second.body.todo_sync.todos).includes('private'), 'a private task never leaks through the answer');

  // عوض شدن دسترسی همان کارمند هم نسخه فهرست او را عوض می‌کند
  const beforeAccess = (await status(staff)).todo_key;
  await call(owner, 'POST', '/api/auth/team-invite/grant', { inviteId: 'tm_1', email: 'staff@example.test', staffId: '1', permissions: [...permissions, 'todo_view_team'] });
  assert.notEqual((await status(staff)).todo_key, beforeAccess);
});
