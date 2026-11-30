// پرسنلی که برای چند مجموعه کار می‌کند: لیست حساب‌هایی که با لینک دعوت به آن‌ها وصل است
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const { ensureAccountTrashSchema, trashAccount } = require('../utils/accountTrash');
const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
const { ensureDocumentStoreSchema, writeWorkspaceDocument } = require('../utils/documentStore');

const backendDir = path.resolve(__dirname, '..');

async function waitForServer(port, child) {
  for (let i = 0; i < 80; i += 1) {
    if (child.exitCode != null) throw new Error(`server exited with ${child.exitCode}`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('server did not become ready');
}

test('a staff member sees every account that invited them, with business name and role', async t => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-team-memberships-'));
  const testDb = path.join(tempDir, 'test.db');
  const db = new Database(testDb);
  const pass = bcrypt.hashSync('TeamAccess123!', 4);
  const memberEmail = 'staff-multi@example.test';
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
  const addAccount = (id, email, name) =>
    db.prepare('INSERT INTO accounts (id,email,password,name,role) VALUES (?,?,?,?,?)').run(id, email, pass, name, 'owner');
  addAccount('member', memberEmail, 'Staff');
  addAccount('owner-a', 'a@example.test', 'رضا صفری');
  addAccount('owner-b', 'b@example.test', 'مریم');
  addAccount('owner-c', 'c@example.test', 'حذف‌کننده');
  addAccount('owner-d', 'd@example.test', 'در سطل زباله');
  db.prepare('INSERT INTO account_workspaces (owner_account_id, workspace_id, name) VALUES (?,?,?)').run('owner-b', 'acc_branch2', 'شعبه دوم');
  const grant = (owner, ws) => db.prepare(`
    INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
    VALUES (?, ?, ?, '7', 'inv-' || ?, 'active', '["todolist"]')
  `).run(owner, ws, memberEmail, owner);
  grant('owner-a', 'default');
  grant('owner-b', 'acc_branch2');
  grant('owner-c', 'default');
  grant('owner-d', 'default');
  writeWorkspaceDocument(db, workspaceStorageKey('owner-a', 'default'), {
    meta: { appTitle: 'کوچینگ رضا صفری' },
    team_members: [{ id: 'm1', email: memberEmail.toUpperCase(), role_key: 'assistant_manager', staff_id: 7, permissions: ['students', 'todolist'] }],
  }, { replaceAll: true });
  writeWorkspaceDocument(db, workspaceStorageKey('owner-b', 'acc_branch2'), {
    meta: {},
    team_members: [{ id: 'm2', email: memberEmail, role_key: 'staff_basic' }],
  }, { replaceAll: true });
  // مدیر C این پرسنل را حذف کرده است
  writeWorkspaceDocument(db, workspaceStorageKey('owner-c', 'default'), {
    meta: { appTitle: 'نباید دیده شود' },
    team_members: [{ id: 'm3', email: memberEmail, status: 'حذف‌شده' }],
  }, { replaceAll: true });
  writeWorkspaceDocument(db, workspaceStorageKey('owner-d', 'default'), {
    meta: { appTitle: 'حساب در سطل زباله' },
    team_members: [{ id: 'm4', email: memberEmail }],
  }, { replaceAll: true });
  trashAccount(db, 'owner-d', 'admin', { now: Date.now() });
  db.close();

  const port = 32243;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: backendDir,
    env: { ...process.env, PORT: String(port), DB_PATH: testDb, JWT_SECRET: 'team-memberships-test-secret', NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    if (child.exitCode == null) child.kill();
    await new Promise(resolve => child.once('exit', resolve));
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  });
  await waitForServer(port, child);

  const unauth = await fetch(`http://127.0.0.1:${port}/api/auth/team-memberships`);
  assert.equal(unauth.status, 401);

  const login = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: memberEmail, password: 'TeamAccess123!' }),
  });
  assert.equal(login.status, 200);
  const token = (await login.json()).token;
  const res = await fetch(`http://127.0.0.1:${port}/api/auth/team-memberships`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(res.status, 200);
  const { memberships } = await res.json();
  const byOwner = Object.fromEntries(memberships.map(m => [m.ownerUserId, m]));

  assert.deepEqual(Object.keys(byOwner).sort(), ['owner-a', 'owner-b']);
  assert.equal(byOwner['owner-a'].businessName, 'کوچینگ رضا صفری');
  assert.equal(byOwner['owner-a'].roleKey, 'assistant_manager');
  assert.equal(byOwner['owner-a'].accountId, 'default');
  assert.equal(byOwner['owner-a'].inviteId, 'm1');
  assert.ok(byOwner['owner-a'].permissions.includes('students'));
  // بدون عنوان کسب‌وکار → نام میزکار
  assert.equal(byOwner['owner-b'].accountId, 'acc_branch2');
  assert.equal(byOwner['owner-b'].businessName, 'شعبه دوم');
  assert.equal(byOwner['owner-b'].roleKey, 'staff_basic');
});
