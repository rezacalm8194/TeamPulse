// هر کس فقط کار خودش را تیک می‌زند، و دکمه «انجام شد» اعلان چیزهای الزامی را دور نمی‌زند (۱۴۰۵/۱۰/۰۶)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawn } = require('child_process');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const { ensureAccountTrashSchema } = require('../utils/accountTrash');
const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
const { ensureDocumentStoreSchema, writeWorkspaceDocument } = require('../utils/documentStore');
const { ensureTodoStoreSchema, replaceTodos } = require('../utils/todoStore');
const { mergeAllowedTeamTodos } = require('../utils/teamTodoMerge');

const backendDir = path.resolve(__dirname, '..');

test('a teammate cannot tick the task of a colleague or take over a staff identity', async t => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-todo-identity-'));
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
  for (const id of ['owner', 'staff', 'old']) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, id + '@example.test', pass, id);
  const permissions = ['todolist', 'todo_view_assigned', 'todo_complete_own', 'todo_create_self'];
  const key = workspaceStorageKey('owner', 'default');
  writeWorkspaceDocument(db, key, {
    meta: {}, staff: [{ id: 1, name: 's', email: 'staff@example.test' }, { id: 2, name: 'no login' }, { id: 3, name: 'old', email: 'other@example.test' }],
    team_members: [{ id: 'tm_1', email: 'staff@example.test', staff_id: '1', role_key: 'custom', permissions }, { id: 'tm_2', email: 'old@example.test', role_key: 'custom', permissions }],
  }, { replaceAll: true });
  const task = (id, more) => ({ id, title: 't' + id, done: false, status: 'pending', category: 'work', date_jalali: '1405/10/03', updated_at: '2026-12-20T08:00:00.000Z', ...more });
  const to = id => ({ staff_id: id, assignee_id: id, visibility: 'team' });
  replaceTodos(db, key, [task(1, to(1)), task(2, to(2)), task(3, to(3)), task(4, to(1))]);
  const invite = db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
    VALUES ('owner','default',?,?,?,'active',?)`);
  invite.run('staff@example.test', '1', 'tm_1', JSON.stringify(permissions));
  invite.run('old@example.test', '', 'tm_2', JSON.stringify(permissions));

  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], {
    cwd: backendDir, stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), JWT_SECRET: 'todo-identity-test-secret', DB_PATH: file,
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
  const old = await login('old');
  const row = async id => (await call(owner, 'GET', '/api/data/owner/todos')).body.items.find(x => x.id === id);
  const bound = email => db.prepare('SELECT staff_id FROM team_access_grants WHERE member_email=?').get(email).staff_id;
  const tick = async (who, id, staffId, more) => (await call(who, 'POST', '/api/data/owner/todos/delta', {
    operation: 'complete', staff_id: staffId,
    todo: { ...task(id, to(id === 4 ? 1 : id)), ...more, done: true, status: 'completed', done_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  })).status;

  // کار همکاری که خودش حساب ندارد: نه با کد پرسنلی او، نه با نوشتن نام خود روی کار
  assert.equal(await tick(staff, 2, '2'), 403);
  assert.equal(await tick(staff, 2, '1', to(1)), 403);
  assert.equal((await row(2)).done, false);
  assert.equal(bound('staff@example.test'), '1');
  assert.equal(await tick(staff, 1, '1'), 200);
  assert.equal((await row(1)).done, true);

  // دعوت قدیمی بدون اتصال: پرسنل دیگری را نمی‌گیرد، ولی مثل قبل به ردیف آزاد خودش وصل می‌شود
  assert.equal(await tick(old, 4, '1'), 403);
  assert.equal(await tick(old, 3, '3'), 200);
  assert.equal(bound('old@example.test'), '3');
  assert.equal(await tick(old, 2, '2'), 403);
});

test('naming yourself in the request gives no right over a stored task', () => {
  const staff = [{ id: 1, email: 'a@x.test' }, { id: 2, email: 'b@x.test' }];
  const todo = { id: 10, title: 't', assignee_id: 1, done: false, status: 'pending' };
  for (const extra of [[], ['todo_manage_staff'], ['todo_view_team']]) {
    const grant = { email: 'b@x.test', staffId: '2', userId: 'u', permissions: ['todo_view_assigned', 'todo_complete_own', 'todo_report_own', ...extra] };
    const sent = { ...todo, assignee_id: 2, assignee_email: 'b@x.test', done: true, status: 'completed', staff_report: 'x' };
    const out = mergeAllowedTeamTodos({ todos: [todo], staff }, { todos: [sent] }, grant, 'complete').todos[0];
    assert.equal(out.done, false);
    assert.ok(!out.staff_report);
  }
});

function notificationTap(todo, { loads = true } = {}) {
  const read = file => fs.readFileSync(path.join(backendDir, '..', file), 'utf8').replace(/\r\n/g, '\n');
  const cut = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
  const app = read('app.js');
  const todos = read('app-todos.js');
  const seen = [];
  const ctx = {
    _db: { todos: [todo] }, _waitTodoNotificationTarget: async () => true, _todosInit() {}, _todoCanComplete: () => true,
    _isTeamGuest: () => true, _isTodoRecurring: () => false, currentPage: '', _todoActiveTab: '',
    _openTodoListFromNotification: async () => seen.push('list'), _openTodoCompletionReport: () => seen.push('form'),
    _completeTodoWithReport: () => seen.push('done'), showToast: (text, type) => seen.push(type),
    _todoAttachments: t => t.files || [], _todoCustomerSignature: t => t.customer_signature || null,
    _tpEnsureChunk: async () => { if (!loads) throw new Error('offline'); },
  };
  vm.createContext(ctx);
  vm.runInContext(cut(todos, 'function _todoCompletionHasMandatory(', 'function _todoCompletePointerDown(') +
    cut(app, 'const _todoNotificationDoneSeen', 'function _appWindowIsForeground('), ctx);
  return ctx._handleTodoNotificationDone(todo.id).then(() => seen);
}

test('«انجام شد» on a notification opens the form only when something mandatory is missing', async () => {
  const row = more => ({ id: 5, title: 't', done: false, ...more });
  for (const more of [
    { requires_report: 'required' }, { requires_attachment: 'required' }, { requires_signature: 'required' },
    { completion_checklist: [{ id: 'c1', required: true }] },
  ]) assert.deepEqual(await notificationTap(row(more)), ['list', 'form'], JSON.stringify(more));
  for (const more of [
    {}, { requires_report: 'optional', requires_attachment: 'optional', requires_signature: 'optional' },
    { requires_attachment: 'required', files: [1] }, { requires_signature: 'required', customer_signature: {} },
    { completion_checklist: [{ id: 'c1', required: false }] },
  ]) assert.deepEqual(await notificationTap(row(more)), ['done'], JSON.stringify(more));
  assert.deepEqual(await notificationTap(row({ requires_report: 'required' }), { loads: false }), ['error']);
});
