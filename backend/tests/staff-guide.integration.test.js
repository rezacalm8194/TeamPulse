// «صفحهٔ من» روی سرور واقعی: مسیرها وصل‌اند و پرسنل فقط اطلاعات خودش را می‌گیرد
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

test('staff guide works end to end for an owner and a teammate without staff permission', async t => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-staff-guide-'));
  const testDb = path.join(tempDir, 'test.db');
  const db = new Database(testDb);
  db.exec(`
    CREATE TABLE accounts (
      id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner',
      is_active INTEGER DEFAULT 1, token_version INTEGER DEFAULT 0,
      business_name TEXT, business_type TEXT, plan TEXT,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT
    );
  `);
  ensureAccountTrashSchema(db);
  ensureTeamAccessSchema(db);
  ensureDocumentStoreSchema(db);
  const pass = bcrypt.hashSync('Guide123!', 4);
  for (const id of ['boss', 'worker', 'stranger']) {
    db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, `${id}@example.test`, pass, id);
  }
  db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
    VALUES ('boss','default','worker@example.test','7','m1','active','["todolist"]')`).run();
  writeWorkspaceDocument(db, workspaceStorageKey('boss', 'default'), {
    meta: {},
    team_members: [{ id: 'm1', email: 'worker@example.test', staff_id: 7, role_key: 'staff_basic', permissions: ['todolist'] }],
    staff_roles: [{ id: 4, label: 'سئوکار' }],
    staff: [
      { id: 7, name: 'الف', email: 'worker@example.test', salary: 111222, roles: [{ role_id: 4 }] },
      { id: 8, name: 'همکار', salary: 333444, roles: [{ role_id: 4 }] },
    ],
    instructions: [{ id: 70, title: 'راهنما', content: 'متن راهنما', type: 'note' }],
  }, { replaceAll: true });
  db.close();

  const port = 32251;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(port), DB_PATH: testDb, JWT_SECRET: 'staff-guide-test-secret', NODE_ENV: 'test' },
    stdio: 'ignore',
  });
  t.after(async () => {
    if (child.exitCode == null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  });
  const base = `http://127.0.0.1:${port}/api/`;
  for (let i = 0; ; i += 1) {
    if (child.exitCode != null || i > 80) throw new Error('server did not start');
    if (await fetch(base + 'health').then(r => r.ok, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const post = (url, body, headers) => fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const as = {};
  for (const id of ['boss', 'worker', 'stranger']) {
    const login = await post('auth/login', { email: `${id}@example.test`, password: 'Guide123!' });
    as[id] = { authorization: `Bearer ${(await login.json()).token}` };
  }
  const q = '?account_id=boss&workspace=default';
  const get = (url, who) => fetch(base + url + q, { headers: as[who] || {} });

  assert.equal((await get('staff/my-profile')).status, 401);
  const saved = await post('staff/guide' + q, {
    revision: 0, rules: [{ title: 'قانون' }],
    roles: { 4: [{ text: 'هفته‌ای ۳ مقاله', instruction_id: '70' }] },
    staff: { 7: [{ text: 'ویژه الف' }], 8: [{ text: 'ویژه همکار' }] },
  }, as.boss);
  assert.equal(saved.status, 200);

  const mine = await (await get('staff/my-profile', 'worker')).json();
  assert.equal(mine.needs_ack, true);
  assert.equal(mine.roles[0].expectations[0].guide.content, 'متن راهنما');
  assert.deepEqual(mine.expectations.map(e => e.text), ['ویژه الف']);
  assert.doesNotMatch(JSON.stringify(mine), /همکار|111222|333444/);

  assert.equal((await get('staff/guide', 'worker')).status, 403);
  assert.equal((await get('staff/my-profile', 'stranger')).status, 403);
  assert.equal((await get('staff/guide', 'stranger')).status, 403);
  assert.equal((await post('staff/ack-rules' + q, { version: 1, updated_at: mine.rules.updated_at }, as.worker)).status, 200);
  const report = await (await get('staff/guide', 'boss')).json();
  assert.deepEqual(report.acks.map(a => [a.staff_id, a.version]), [['7', 1]]);

  // قدم ۳: درخواست پرسنل و پاسخ مدیر
  const made = await post('staff/requests' + q, { kind: 'leave_day', date_jalali: '1405/10/05', reason: 'سفر' }, as.worker);
  assert.equal(made.status, 201);
  const { id } = await made.json();
  const send = (method, who, body) => fetch(`${base}staff/requests/${id}${q}`, { method, headers: { 'content-type': 'application/json', ...as[who] }, body: JSON.stringify(body) });
  assert.equal((await get('staff/requests', 'stranger')).status, 403);
  assert.equal((await send('PATCH', 'worker', { status: 'approved' })).status, 403);
  assert.equal((await send('PATCH', 'boss', { status: 'approved', manager_note: 'خوش بگذرد' })).status, 200);
  const [own] = (await (await get('staff/requests', 'worker')).json()).rows;
  assert.deepEqual([own.status, own.manager_note, own.staff_name], ['approved', 'خوش بگذرد', undefined]);
  assert.equal((await send('DELETE', 'worker', {})).status, 409);
});
