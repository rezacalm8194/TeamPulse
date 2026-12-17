// نوشتن هم‌زمان رشته اصلی وسط ذخیره سند نباید «database is locked» بدهد
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const store = require('../utils/documentStore');
const { replaceTodos } = require('../utils/todoStore');

function open(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-lock-'));
  const connect = timeout => {
    const db = new Database(path.join(dir, 't.db'));
    db.pragma('journal_mode = WAL');
    db.pragma('busy_timeout = ' + timeout);
    return db;
  };
  const worker = connect(1000);
  const main = connect(0);
  worker.exec("CREATE TABLE IF NOT EXISTS user_data (account_id TEXT PRIMARY KEY, data TEXT, data_etag TEXT, updated_at TEXT); CREATE TABLE other (n INTEGER)");
  t.after(() => { worker.close(); main.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { worker, main };
}

// درست بعد از اولین خواندن داخل تراکنش، اتصال دیگر می‌نویسد.
function writeInBetween(worker, main, pattern) {
  const prepare = worker.prepare.bind(worker);
  let fired = false;
  worker.prepare = sql => {
    if (!fired && worker.inTransaction && pattern.test(sql)) {
      fired = true;
      try { main.prepare('INSERT INTO other VALUES (1)').run(); } catch (error) { assert.match(error.code, /^SQLITE_BUSY/); }
    }
    return prepare(sql);
  };
  return () => fired;
}

test('a concurrent write does not break the document save', t => {
  const { worker, main } = open(t);
  store.writeWorkspaceDocument(worker, 'a', { meta: { n: 1 }, todos: [{ id: 1, title: 'x' }] });
  const fired = writeInBetween(worker, main, /INSERT INTO user_data_parts/);
  store.writeWorkspaceDocument(worker, 'a', { meta: { n: 2 } }, { replaceAll: false });
  assert.equal(fired(), true);
  assert.equal(store.loadWorkspaceDocument(worker, 'a').data.meta.n, 2);
});

test('a concurrent write does not break replacing the task list', t => {
  const { worker, main } = open(t);
  replaceTodos(worker, 'a', [{ id: 1, title: 'x' }]);
  const fired = writeInBetween(worker, main, /DELETE FROM workspace_todos/);
  replaceTodos(worker, 'a', [{ id: 2, title: 'y' }]);
  assert.equal(fired(), true);
});
