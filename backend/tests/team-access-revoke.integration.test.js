// مدیر دسترسی را برداشت: باز شدن برنامه کارمند نباید آن را دوباره فعال کند (۱۴۰۵/۱۰/۰۳)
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

const backendDir = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(backendDir, '..', 'app.js'), 'utf8').replace(/\r\n/g, '\n');

test('a removed teammate stays removed until invited again', async t => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-team-revoke-'));
  const testDb = path.join(tempDir, 'test.db');
  const db = new Database(testDb);
  db.exec(`
    CREATE TABLE accounts (
      id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner',
      is_active INTEGER DEFAULT 1, token_version INTEGER DEFAULT 0,
      business_name TEXT, business_type TEXT, plan TEXT,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS account_workspaces (
      owner_account_id TEXT NOT NULL, workspace_id TEXT NOT NULL, name TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (owner_account_id, workspace_id)
    );
  `);
  ensureAccountTrashSchema(db);
  ensureTeamAccessSchema(db);
  ensureDocumentStoreSchema(db);
  const pass = bcrypt.hashSync('TeamAccess123!', 4);
  for (const id of ['owner', 'staff']) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, id + '@example.test', pass, id);
  const members = list => writeWorkspaceDocument(db, workspaceStorageKey('owner', 'default'), { meta: {}, students: [{ id: 1, name: 'x' }], team_members: list }, { replaceAll: true });
  members([{ id: 'tm_1', email: 'staff@example.test', role_key: 'staff_basic' }]);

  const port = 32251;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: backendDir,
    env: { ...process.env, PORT: String(port), DB_PATH: testDb, JWT_SECRET: 'team-revoke-test-secret', NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    db.close();
    if (child.exitCode == null) child.kill();
    await new Promise(resolve => child.once('exit', resolve));
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i += 1) {
    if (await fetch(base + '/api/health').then(r => r.ok).catch(() => false)) break;
    assert.ok(i < 80, 'server did not start');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const call = async (token, method, url, body) => (await fetch(base + url, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) }));
  const login = async id => (await (await call('', 'POST', '/api/auth/login', { email: id + '@example.test', password: 'TeamAccess123!' })).json()).token;
  const owner = await login('owner');
  const staff = await login('staff');
  const resolve = async (inviteId = 'tm_1') => (await call(staff, 'POST', '/api/auth/team-invite/resolve', { ownerUserId: 'owner', inviteId, email: 'staff@example.test' })).status;
  const read = async () => (await call(staff, 'GET', '/api/data/owner')).status;

  assert.equal(await resolve(), 200);
  assert.equal(await read(), 200);
  assert.equal((await call(owner, 'DELETE', '/api/auth/team-invite/grant', { email: 'staff@example.test' })).status, 200);
  assert.equal(await resolve(), 403, 'still listed in the document, but the owner took the access away');
  assert.equal(await read(), 403);
  // دعوت دوباره با شناسه تازه، حتی اگر ثبت جداگانه مجوز نرسیده باشد
  members([{ id: 'tm_2', email: 'staff@example.test', role_key: 'staff_basic' }]);
  assert.equal(await resolve('tm_2'), 200);
  assert.equal((await call(owner, 'DELETE', '/api/auth/team-invite/grant', { email: 'staff@example.test' })).status, 200);
  assert.equal(await resolve('tm_2'), 403);
  // یا با ثبت دوباره مجوز از طرف مدیر
  assert.equal((await call(owner, 'POST', '/api/auth/team-invite/grant', { inviteId: 'tm_2', email: 'staff@example.test', permissions: ['todolist'] })).status, 200);
  assert.equal(await resolve('tm_2'), 200);
  // دستگاهی که هنوز شناسه دعوت قبلی را دارد، ولی دسترسی همین ایمیل فعال است: نباید بیرون انداخته شود
  const grant = () => db.prepare("SELECT status, invite_id FROM team_access_grants WHERE member_email='staff@example.test'").get();
  assert.equal(await resolve('tm_1'), 200, 'an old invite id on the phone is not a revoked access');
  assert.deepEqual(grant(), { status: 'active', invite_id: 'tm_2' }, 'the old id must not replace the current invite');
  assert.equal(await read(), 200);
  // و بعد از حذف واقعی، نه شناسه قدیمی کار می‌کند نه شناسه فعلی
  assert.equal((await call(owner, 'DELETE', '/api/auth/team-invite/grant', { email: 'staff@example.test' })).status, 200);
  assert.equal(await resolve('tm_1'), 403);
  assert.equal(await resolve('tm_2'), 403);
  assert.equal(grant().status, 'revoked');
});

test('removing the last teammate is an explicit delete, and a revoked device drops the owner data', () => {
  const del = app.slice(app.indexOf('async function _deleteTeamMember('), app.indexOf('function _openEditTeamMember('));
  assert.match(del, /_recordDeletedItems\('team_members', id\)/);
  const ensure = app.slice(app.indexOf('async function _ensureTeamAccessOwner('), app.indexOf('function _teamSyncSessionPermissions('));
  assert.match(ensure, /res\.status === 403 && [\s\S]{0,90}'team access not allowed'\) \{\s*_teamAccessRevoked/, 'only the explicit answer wipes the device, never a network error');
});
