const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const SECRET = 'simultaneous-save-test-secret-simultaneous-save';
process.env.JWT_SECRET = SECRET;
const Database = require('better-sqlite3');
const { sign } = require('../utils/jwt');
const { ensureAccountTrashSchema } = require('../utils/accountTrash');
const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
const { ensureDocumentStoreSchema, writeWorkspaceDocument } = require('../utils/documentStore');
const backendDir = path.resolve(__dirname, '..');

test('staff saving at the same moment are all accepted; a stale owner save is still refused', async t => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-staff-save-'));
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
  const addAccount = id => db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)')
    .run(id, `${id}@example.test`, 'x', id);
  addAccount('owner');
  const members = [];
  for (let i = 1; i <= 5; i++) {
    addAccount('staff' + i);
    db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
      VALUES ('owner','default',?,?,?,'active','["payments"]')`).run(`staff${i}@example.test`, String(i), 'inv' + i);
    members.push({ id: 'inv' + i, email: `staff${i}@example.test`, staff_id: String(i), permissions: ['payments'] });
  }
  writeWorkspaceDocument(db, workspaceStorageKey('owner', 'default'), { team_members: members, payments: [] }, { replaceAll: true });
  db.close();

  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], {
    cwd: backendDir, stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), JWT_SECRET: SECRET, DB_PATH: file,
      DB_SNAPSHOT_DISABLED: '1', STORAGE_ROOT: path.join(tempDir, 'storage'), LOG_DIR: path.join(tempDir, 'logs') },
  });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => child.exitCode == null ? child.once('exit', resolve) : resolve());
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(base + '/api/health').then(res => res.ok, () => false);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'server did not start');
  const save = (user, id, extra = {}) => fetch(`${base}/api/data/owner/delta`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${sign({ id: user })}` },
    body: JSON.stringify({ ...extra, collections: { payments: { upsert: [{ id, amount: 10, updated_at: new Date().toISOString() }] } } }),
  }).then(res => res.status);

  const statuses = await Promise.all(Array.from({ length: 25 }, (_, i) => save('staff' + (i % 5 + 1), i + 1)));
  assert.deepEqual(statuses, Array(25).fill(200));
  const rows = await fetch(`${base}/api/data/owner/payments?limit=500`, { headers: { authorization: `Bearer ${sign({ id: 'owner' })}` } }).then(res => res.json());
  assert.equal(rows.items.length, 25);
  assert.equal(await save('owner', 99, { base_etag: 'old' }), 409);
});
