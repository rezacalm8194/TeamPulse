const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { ensureDocumentStoreSchema, writeWorkspaceDocument, loadWorkspaceMeta } = require('../utils/documentStore');
const { workspaceStorageKey } = require('../utils/teamAccessSchema');
const schema = fs.readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8');
const key = workspaceStorageKey('u1', 'acc_1234567890');
const linked = db => db.pragma('foreign_key_list(user_data)').length;

function open(oldTable) {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(schema);
  if (oldTable) db.exec(`DROP TABLE user_data; CREATE TABLE user_data (account_id TEXT PRIMARY KEY, data TEXT NOT NULL, data_etag TEXT,
    updated_at TEXT DEFAULT (datetime('now')), FOREIGN KEY (account_id) REFERENCES accounts(id));
    CREATE INDEX idx_keep ON user_data(updated_at);`);
  db.prepare("INSERT INTO accounts (id,email,password,name) VALUES ('u1','a@b.c','x','n')").run();
  return db;
}

test('a second workspace can be saved on a database made from schema.sql', () => {
  const db = open(false);
  ensureDocumentStoreSchema(db);
  writeWorkspaceDocument(db, key, { meta: { appTitle: 'شعبه دو' }, students: [{ id: 1, name: 'x' }] }, { replaceAll: true });
  assert.ok(loadWorkspaceMeta(db, key));
});

test('an older database keeps every row, index and rule while the link is removed', () => {
  const db = open(true);
  db.prepare("INSERT INTO user_data (account_id,data,data_etag,updated_at) VALUES ('u1',?,'e1','2026-01-01 00:00:00')").run(JSON.stringify({ meta: { appTitle: 'اصلی' } }));
  assert.throws(() => db.prepare("INSERT INTO user_data (account_id,data) VALUES (?, '{}')").run(key), /FOREIGN KEY/);
  const before = db.prepare('SELECT * FROM user_data').all();
  ensureDocumentStoreSchema(db);
  assert.equal(linked(db), 0);
  assert.deepEqual(db.prepare('SELECT * FROM user_data').all(), before);
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name='idx_keep'").get());
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
  writeWorkspaceDocument(db, key, { meta: {}, students: [{ id: 1, name: 'x' }] }, { replaceAll: true });
  assert.ok(loadWorkspaceMeta(db, key));
});

test('a table with a column this code does not know is left alone', () => {
  const db = open(true);
  db.exec("ALTER TABLE user_data ADD COLUMN note TEXT");
  db.prepare("INSERT INTO user_data (account_id,data,note) VALUES ('u1','{}','نگه دار')").run();
  const log = console.error; console.error = () => {};
  try { ensureDocumentStoreSchema(db); } finally { console.error = log; }
  assert.equal(linked(db), 1);
  assert.equal(db.prepare('SELECT note FROM user_data').get().note, 'نگه دار');
});

test('if the copy fails, the old table stays as it was', () => {
  const db = open(true);
  db.prepare("INSERT INTO user_data (account_id,data) VALUES ('u1','{}')").run();
  db.exec('CREATE TABLE user_data_rebuilt (x)');
  const log = console.error; console.error = () => {};
  try { ensureDocumentStoreSchema(db); } finally { console.error = log; }
  assert.equal(linked(db), 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM user_data').get().n, 1);
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
});
