const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const {
  VERSION_RETENTION,
  versionSummaryFromSerialized,
  selectRetainedVersionIds,
  ensureVersionSnapshotSchema,
  backfillVersionSummaries,
  saveVersionSnapshot,
  saveVersionSnapshotParts,
  loadVersionSnapshot,
  pruneVersionSnapshots,
  listVersionSummaries,
} = require('../utils/versionSnapshots');
const { ensureDocumentStoreSchema, writeWorkspaceDocument } = require('../utils/documentStore');

function makeDb() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec("CREATE TABLE accounts(id TEXT PRIMARY KEY); INSERT INTO accounts(id) VALUES ('acc-1'),('acc-2'),('acc-3'),('acc-4'),('acc-5'),('acc-biz-restore'),('acc-legacy'),('acc-parts'),('acc-prune-parts'),('acc-roundtrip')");
  ensureVersionSnapshotSchema(db);
  return db;
}

function makePartsDb() {
  const db = makeDb();
  ensureDocumentStoreSchema(db);
  return db;
}

function payload(overrides = {}) {
  return JSON.stringify({
    todos: [{ id: 1 }, { id: 2 }, { id: 3 }],
    students: [{ id: 's1' }],
    staff: [{ id: 'st1' }, { id: 'st2' }],
    instructions: [],
    ...overrides,
  });
}

test('summary counts arrays without needing the list path to parse snapshots', () => {
  const summary = versionSummaryFromSerialized(payload());
  assert.equal(summary.todos, 3);
  assert.equal(summary.students, 1);
  assert.equal(summary.staff, 2);
  assert.equal(summary.instructions, 0);
});

test('listing versions reads summaries even after snapshot blobs are discarded', () => {
  const db = makeDb();
  const first = payload();
  assert.equal(saveVersionSnapshot(db, 'acc-1', first, { force: true }), true);
  const listed = listVersionSummaries(db, 'acc-1', 72);
  assert.equal(listed.length, 1);
  assert.deepEqual(listed[0].summary, { todos: 3, students: 1, staff: 2, instructions: 0 });
  assert.equal(listed[0].size, Buffer.byteLength(first, 'utf8'));

  db.prepare("UPDATE user_data_versions SET data='not-json'").run();
  const afterCorrupt = listVersionSummaries(db, 'acc-1', 72);
  assert.deepEqual(afterCorrupt[0].summary, { todos: 3, students: 1, staff: 2, instructions: 0 });
  assert.equal(afterCorrupt[0].size, Buffer.byteLength(first, 'utf8'));
});

test('existing version rows are backfilled into the summary table once', () => {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec("CREATE TABLE accounts(id TEXT PRIMARY KEY); INSERT INTO accounts(id) VALUES ('acc-1'),('acc-2'),('acc-3'),('acc-4'),('acc-5'),('acc-biz-restore'),('acc-legacy'),('acc-parts'),('acc-prune-parts'),('acc-roundtrip')");
  db.exec(`
    CREATE TABLE user_data_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      data TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);
  const insertVersion = db.prepare('INSERT INTO user_data_versions (account_id,data) VALUES (?,?)');
  insertVersion.run('acc-2', payload({ todos: [{ id: 9 }] }));
  insertVersion.run('acc-2', payload({ todos: [{ id: 8 }, { id: 7 }] }));
  insertVersion.run('acc-3', payload({ todos: [] }));
  ensureVersionSnapshotSchema(db);
  backfillVersionSummaries(db);
  const listed = listVersionSummaries(db, 'acc-2', 72);
  assert.equal(listed.length, 2);
  assert.equal(listed[0].summary.todos, 2);
  assert.equal(listed[1].summary.todos, 1);
  assert.equal(listed[0].summary.students, 1);
  assert.equal(listVersionSummaries(db, 'acc-3', 72).length, 1);
});

test('identical snapshots are skipped using the stored hash, not the blob', () => {
  const db = makeDb();
  const body = payload();
  assert.equal(saveVersionSnapshot(db, 'acc-3', body, { force: true }), true);
  db.prepare("UPDATE user_data_versions SET data='changed-on-disk'").run();
  assert.equal(saveVersionSnapshot(db, 'acc-3', body, { force: true }), false);
  assert.equal(listVersionSummaries(db, 'acc-3', 72).length, 1);
});

test('part snapshots store only one students blob when only todos change', () => {
  const db = makePartsDb();
  writeWorkspaceDocument(db, 'acc-parts', {
    todos: [{ id: 1, title: 'before' }],
    students: [{ id: 's1', name: 'Keep' }],
    _lastSaved: 1,
  }, { replaceAll: true });
  assert.equal(saveVersionSnapshotParts(db, 'acc-parts', { force: true }), true);
  const studentRowHash = db.prepare(`
    SELECT payload_hash FROM workspace_business_rows
    WHERE storage_key=? AND collection_key='students' AND row_id='s1'
  `).get('acc-parts').payload_hash;
  const studentBefore = db.prepare(`
    SELECT payload FROM user_data_version_business_blobs
    WHERE account_id=? AND collection_key='students' AND row_hash=?
  `).get('acc-parts', studentRowHash).payload;

  writeWorkspaceDocument(db, 'acc-parts', {
    todos: [{ id: 1, title: 'after' }],
    students: [{ id: 's1', name: 'Keep' }],
    _lastSaved: 2,
  }, { replaceAll: true });
  assert.equal(saveVersionSnapshotParts(db, 'acc-parts', { force: true }), true);
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS n FROM user_data_version_business_blobs
    WHERE account_id=? AND collection_key='students' AND row_hash=?
  `).get('acc-parts', studentRowHash).n, 1);
  assert.equal(db.prepare(`
    SELECT payload FROM user_data_version_business_blobs
    WHERE account_id=? AND collection_key='students' AND row_hash=?
  `).get('acc-parts', studentRowHash).payload, studentBefore);
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS n FROM user_data_version_todo_blobs WHERE account_id=?
  `).get('acc-parts').n, 2);
});

test('part snapshot restore loads business rows without a version_parts key', () => {
  const db = makePartsDb();
  writeWorkspaceDocument(db, 'acc-biz-restore', {
    todos: [{ id: 1, title: 't' }],
    packages: [{ id: 99, title: 'sale' }],
    students: [{ id: 's1' }],
  }, { replaceAll: true });
  assert.equal(saveVersionSnapshotParts(db, 'acc-biz-restore', { force: true }), true);
  const id = db.prepare(
    'SELECT id FROM user_data_versions WHERE account_id=? ORDER BY id DESC'
  ).get('acc-biz-restore').id;
  db.prepare("DELETE FROM user_data_version_parts WHERE version_id=? AND part_key='packages'").run(id);
  const restored = loadVersionSnapshot(db, 'acc-biz-restore', id);
  assert.equal(restored.packages[0].id, 99);
});

test('part snapshot restore reassembles a full document', () => {
  const db = makePartsDb();
  const source = {
    todos: [{ id: 2, title: 'round trip' }],
    students: [{ id: 's2' }],
    meta: { title: 'Workspace' },
  };
  writeWorkspaceDocument(db, 'acc-roundtrip', source, { replaceAll: true });
  assert.equal(saveVersionSnapshotParts(db, 'acc-roundtrip', { force: true }), true);
  const id = db.prepare(
    'SELECT id FROM user_data_versions WHERE account_id=? ORDER BY id DESC'
  ).get('acc-roundtrip').id;
  assert.deepEqual(loadVersionSnapshot(db, 'acc-roundtrip', id), source);
});

test('GFS pruning cascades part manifests and removes orphaned blobs', () => {
  const db = makePartsDb();
  for (let i = 0; i < 6; i++) {
    writeWorkspaceDocument(db, 'acc-prune-parts', {
      todos: [{ id: i }],
      students: [{ id: 'stable' }],
      _lastSaved: i,
    }, { replaceAll: true, replaceTodoCollection: true });
    saveVersionSnapshotParts(db, 'acc-prune-parts', { force: true });
  }
  assert.equal(db.prepare(
    'SELECT COUNT(*) AS n FROM user_data_versions WHERE account_id=?'
  ).get('acc-prune-parts').n, VERSION_RETENTION.keepNewest);
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS n
    FROM user_data_version_part_blobs b
    WHERE b.account_id=? AND NOT EXISTS (
      SELECT 1 FROM user_data_version_parts p
      JOIN user_data_versions v ON v.id=p.version_id
      WHERE v.account_id=? AND p.data_hash=b.data_hash
    )
  `).get('acc-prune-parts', 'acc-prune-parts').n, 0);
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS n FROM user_data_version_todo_blobs WHERE account_id=?
  `).get('acc-prune-parts').n, VERSION_RETENTION.keepNewest);
});

test('legacy full JSON snapshots still restore', () => {
  const db = makeDb();
  const source = JSON.parse(payload({ todos: [{ id: 99, title: 'legacy' }] }));
  assert.equal(saveVersionSnapshot(db, 'acc-legacy', JSON.stringify(source), { force: true }), true);
  const id = db.prepare(
    'SELECT id FROM user_data_versions WHERE account_id=? ORDER BY id DESC'
  ).get('acc-legacy').id;
  assert.deepEqual(loadVersionSnapshot(db, 'acc-legacy', id), source);
});

test('same-hour force snapshots keep only the newest safety copies', () => {
  const db = makeDb();
  for (let i = 0; i < 8; i++) {
    saveVersionSnapshot(db, 'acc-4', payload({ todos: [{ id: i }] }), { force: true });
  }
  const versions = db.prepare('SELECT COUNT(*) AS n FROM user_data_versions WHERE account_id=?').get('acc-4').n;
  const summaries = db.prepare('SELECT COUNT(*) AS n FROM user_data_version_summaries WHERE account_id=?').get('acc-4').n;
  assert.equal(versions, VERSION_RETENTION.keepNewest);
  assert.equal(summaries, VERSION_RETENTION.keepNewest);
  assert.equal(listVersionSummaries(db, 'acc-4', 200).length, VERSION_RETENTION.keepNewest);
});

test('GFS retention keeps hourly, daily, weekly, and monthly slots', () => {
  const now = Date.parse('2026-08-27T12:00:00Z');
  const rows = [];
  let id = 1;
  for (let hour = 0; hour < 30; hour++) {
    rows.push({ id: id++, created_at: new Date(now - hour * 3600000).toISOString().replace('T', ' ').replace('Z', '') });
  }
  for (let day = 2; day <= 10; day++) {
    rows.push({ id: id++, created_at: new Date(now - day * 86400000).toISOString().replace('T', ' ').replace('Z', '') });
  }
  for (let month = 1; month <= 14; month++) {
    const date = new Date(Date.UTC(2026, 7 - month, 15, 8, 0, 0));
    rows.push({ id: id++, created_at: date.toISOString().replace('T', ' ').replace('Z', '') });
  }
  const keep = selectRetainedVersionIds(rows, now);
  assert.ok(keep.has(rows[0].id));
  assert.ok(keep.size >= 20);
  assert.ok(keep.size < rows.length);
  assert.equal(keep.has(rows[rows.length - 1].id), false);
});

test('prune deletes old snapshots and cascaded summaries', () => {
  const db = makeDb();
  const insert = db.prepare('INSERT INTO user_data_versions (account_id,data,created_at) VALUES (?,?,?)');
  const now = Date.parse('2026-08-27T12:00:00Z');
  for (let i = 0; i < 40; i++) {
    const createdAt = new Date(now - i * 3600000).toISOString().replace('T', ' ').replace('.000Z', '');
    const result = insert.run('acc-5', payload({ todos: [{ id: i }] }), createdAt);
    db.prepare(`
      INSERT INTO user_data_version_summaries (version_id,account_id,created_at,data_size,data_hash,todos,students,staff,instructions)
      VALUES (?,?,?,?,?,?,?,?,?)
    `).run(result.lastInsertRowid, 'acc-5', createdAt, 10, `h${i}`, i, 0, 0, 0);
  }
  const deleted = pruneVersionSnapshots(db, 'acc-5', now);
  assert.ok(deleted > 0);
  const left = db.prepare('SELECT COUNT(*) AS n FROM user_data_versions WHERE account_id=?').get('acc-5').n;
  const summaries = db.prepare('SELECT COUNT(*) AS n FROM user_data_version_summaries WHERE account_id=?').get('acc-5').n;
  assert.equal(left, summaries);
  assert.ok(left <= 40 - deleted);
  assert.ok(left >= VERSION_RETENTION.keepNewest);
});
