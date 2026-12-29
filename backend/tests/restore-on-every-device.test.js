// بازگشت به نسخه قبلی روی همه دستگاه‌ها می‌ماند. دستگاه عقب‌مانده نه ردیف برگشته را حذف می‌کند و نه ردیف کنار رفته را برمی‌گرداند.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');

const SECRET = 'restore-devices-test-secret-restore-devices';
process.env.JWT_SECRET = process.env.JWT_SECRET || SECRET;
const { mergeAndApplyDeletedItems, settleRestoredVersion, reviveRestoredRows, withoutStaleDeletes } = require('../utils/deletedItems');

const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = name => app.match(new RegExp(`^function ${name}\\([\\s\\S]*?\\n\\}`, 'm'))[0];
const at = day => `2026-12-${String(day).padStart(2, '0')}T08:00:00.000Z`;
const plain = value => JSON.parse(JSON.stringify(value));
const list = (n, make) => Array.from({ length: n }, (_, i) => make(i + 1));
const DELETED = at(8), RESTORED = at(9);

// ردیف ۱ و ۲ بعد از نسخه حذف شده‌اند و ردیف ۹ بعد از آن ساخته شده است.
const current = () => ({
  goals: [{ id: 9 }], habit_logs: [{ id: '1__1405/10/01', habit_id: 1 }], _nextId: { goals: 10 },
  _deletedItems: { goals: { 1: DELETED, 2: DELETED } },
});
const restore = () => settleRestoredVersion(current(), { goals: [{ id: 1 }, { id: 2 }], habit_logs: [], _nextId: { goals: 3 } }, RESTORED);

test('restored rows are protected and rows made after the version are marked deleted', () => {
  const doc = restore();
  assert.deepEqual(doc._restoredItems, { 'goals|1': RESTORED, 'goals|2': RESTORED });
  assert.deepEqual(doc._deletedItems, { goals: { 9: RESTORED }, selective_replace: { 'goals|9': RESTORED } });
  assert.equal(doc._nextId.goals, 10, 'a deleted number is never given to a new row');
});

test('an old delete is ignored, a delete made after the restore counts', () => {
  const doc = restore();
  const patch = { collections: { goals: { upsert: [], delete: ['1', '2'] } }, scalars: { _deletedItems: { goals: { 1: DELETED, 2: at(10) } } } };
  assert.deepEqual(withoutStaleDeletes(patch, doc._restoredItems).collections.goals.delete, ['2']);
  // دستگاه سوم هنوز نشانه قدیمی را دارد؛ نشانه تازه کاربر نباید با آن گم شود.
  const redeleted = { ...plain(doc), goals: [{ id: 1 }], _deletedItems: { goals: { 2: at(10) } } };
  const merged = mergeAndApplyDeletedItems(redeleted, { goals: [{ id: 1 }, { id: 2 }], _deletedItems: { goals: { 1: DELETED, 2: DELETED } } });
  assert.deepEqual(merged._deletedItems.goals, { 2: at(10) });
});

test('a delete stamped by a fast clock cannot outlive the restore', () => {
  const doc = settleRestoredVersion({ goals: [], _deletedItems: { goals: { 1: at(20) } } }, { goals: [{ id: 1 }] }, RESTORED);
  assert.equal(doc._restoredItems['goals|1'], at(20));
});

test('going back and forth between versions works', () => {
  const older = restore();
  const newer = settleRestoredVersion(older, { goals: [{ id: 9 }] }, at(10));
  assert.equal(newer._restoredItems['goals|9'], at(10));
  assert.deepEqual(Object.keys(newer._deletedItems.goals), ['1', '2']);
  const again = settleRestoredVersion(newer, { goals: [{ id: 1 }, { id: 2 }] }, at(11));
  assert.equal(again._restoredItems['goals|1'], at(11));
  assert.deepEqual(Object.keys(again._deletedItems.goals), ['9']);
});

test('an imported backup file may be partial, so its missing rows are not deleted', () => {
  const doc = reviveRestoredRows(current(), { goals: [{ id: 1 }], _deletedItems: {} }, RESTORED);
  assert.deepEqual(doc, { goals: [{ id: 1 }], _deletedItems: {}, _restoredItems: { 'goals|1': RESTORED } });
});

test('one very large collection does not push the others out', () => {
  const doc = settleRestoredVersion({ students: [], goals: [], _deletedItems: { students: Object.fromEntries(list(5000, id => [id, DELETED])), goals: { 1: DELETED } } },
    { students: list(5000, id => ({ id })), goals: [{ id: 1 }] }, RESTORED);
  assert.ok(doc._restoredItems['goals|1']);
  assert.equal(Object.keys(doc._restoredItems).length, 4001);
});

test('the app drops its own old marks, keeps newer ones, and a slow clock cannot undo a new delete', () => {
  const again = [];
  const c = vm.createContext({ _refetchRevivedRows: keys => again.push(...keys), _forgetRevivedBaseline: () => {} });
  vm.runInContext(['_dropRevivedTombstones', '_withoutReplacedRows', '_recordDeletedItems'].map(fn).join('\n'), c);
  const doc = restore();
  const device = { _deletedItems: { goals: { 1: DELETED, 2: at(10) }, todos: { 3: DELETED, 4: at(10) }, selective_replace: { 'goals|1': DELETED } }, _deletedTodoIds: ['3', '4'] };
  c._dropRevivedTombstones(device, { ...doc._restoredItems, 'todos|3': RESTORED, 'todos|4': RESTORED });
  assert.ok(device._restoredItems['goals|1']);
  delete device._restoredItems;
  assert.deepEqual(plain(device), { _deletedItems: { goals: { 2: at(10) }, todos: { 4: at(10) }, selective_replace: {} }, _deletedTodoIds: ['4'] });
  assert.deepEqual(again.sort(), ['goals', 'todos'], 'rows that were already thrown away are fetched once more');
  c._dropRevivedTombstones(device, doc._restoredItems);
  assert.equal(again.length, 2, 'and only once');
  assert.deepEqual(plain(c._withoutReplacedRows('goals', [{ id: 1 }, { id: 9 }], doc._deletedItems)), [{ id: 1 }]);
  c._db = { _restoredItems: { 'staff|1': '2999-01-01T00:00:00.000Z' } };
  c._recordDeletedItems('staff', 1);
  assert.ok(c._db._deletedItems.staff[1] > '2999-01-01T00:00:00.000Z');
  for (const name of ['_overlayPartialServerData', '_mergeLocalPendingChangesIntoOwnerData']) assert.match(fn(name), /_dropRevivedTombstones\(/, name);
  assert.match(fn('_writeServerSyncBaseline'), /_deletedItems\?\.\[key\] \|\| \{\}\)\.forEach\(id => \{ delete hashes/);
});

test('on a real server a stale owner device and a stale teammate cannot undo the restore', async t => {
  const Database = require('better-sqlite3');
  const { sign } = require('../utils/jwt');
  const { ensureAccountTrashSchema } = require('../utils/accountTrash');
  const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
  const { ensureDocumentStoreSchema, writeWorkspaceDocument } = require('../utils/documentStore');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-restore-'));
  const file = path.join(dir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner', is_active INTEGER DEFAULT 1, token_version INTEGER DEFAULT 0,
    business_name TEXT, business_type TEXT, plan TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  ensureAccountTrashSchema(db); ensureTeamAccessSchema(db); ensureDocumentStoreSchema(db);
  for (const id of ['owner', 'staff']) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, id + '@example.test', 'x', id);
  db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
    VALUES ('owner','default','staff@example.test','1','inv1','active','["students","payments","customerlist"]')`).run();
  const row = (id, extra) => ({ id, created_at: at(1), updated_at: at(1), ...extra });
  writeWorkspaceDocument(db, workspaceStorageKey('owner', 'default'), {
    team_members: [{ id: 'inv1', email: 'staff@example.test', staff_id: '1', permissions: ['students', 'payments', 'customerlist'] }],
    students: list(6, id => row(id, { name: 'مشتری ' + id })), payments: list(6, id => row(id, { student_id: id, amount: 10 })),
    todos: list(12, id => row(id, { title: 'کار ' + id })), instructions: [row(1, { title: 'پوشه', type: 'category' }), row(2, { title: 'متن' })],
    package_types: list(5, id => ({ id, label: 'کالا ' + id })),
  }, { replaceAll: true });
  db.close();
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), DB_PATH: file, DB_SNAPSHOT_DISABLED: '1', STORAGE_ROOT: path.join(dir, 'storage'), LOG_DIR: path.join(dir, 'logs') } });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => (child.exitCode == null ? child.once('exit', resolve) : resolve()));
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const call = async (user, url, method = 'GET', body) => {
    const res = await fetch(`http://127.0.0.1:${port}/api/data/owner${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${sign({ id: user })}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(`http://127.0.0.1:${port}/api/health`).then(res => res.ok, () => false);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'server did not start');
  const delta = async (user, body) => call(user, '/delta', 'POST', { base_etag: (await call('owner', '/status')).body.etag, ...body });
  const counts = async () => {
    const doc = (await call('owner', '')).body.data;
    const paged = await Promise.all(['students', 'payments', 'todos'].map(async key => (await call('owner', `/${key}?limit=100`)).body.items.length));
    return [...paged, doc.instructions.length, doc.package_types.length];
  };
  const version = (await call('owner', '/versions', 'POST', {})).body.version.id;

  const tombs = { students: { 5: at(2), 6: at(2) }, payments: { 5: at(2), 6: at(2) }, todos: { 1: at(2), 2: at(2), 3: at(2) }, instructions: { 1: at(2) } };
  const removed = Object.fromEntries(Object.entries(tombs).map(([key, map]) => [key, { upsert: [], delete: Object.keys(map) }]));
  const added = { package_types: [{ id: 77, label: 'بعد از نسخه' }], todos: [row(501, { title: 'بعد از نسخه' })] };
  const change = { collections: { ...removed, todos: { upsert: added.todos, delete: removed.todos.delete }, package_types: { upsert: added.package_types, delete: [] } }, scalars: { _deletedItems: tombs, _todoIdHighWater: 501 } };
  assert.equal((await delta('owner', change)).status, 200);
  assert.deepEqual(await counts(), [4, 4, 10, 1, 6]);
  assert.equal((await call('owner', `/versions/${version}/restore`, 'POST', {})).status, 200);
  assert.deepEqual(await counts(), [6, 6, 12, 2, 5]);

  // دستگاه دوم هنوز از برگرداندن خبر ندارد و همان حذف‌ها را می‌فرستد.
  assert.equal((await delta('owner', { collections: removed, scalars: { _deletedItems: tombs } })).status, 200);
  assert.deepEqual(await counts(), [6, 6, 12, 2, 5]);
  await delta('staff', { collections: { students: removed.students, payments: removed.payments }, scalars: { _deletedItems: tombs } });
  assert.deepEqual(await counts(), [6, 6, 12, 2, 5]);
  const seen = (await call('staff', '')).body.data;
  assert.ok(seen._restoredItems['students|5'], 'the teammate device is told which rows came back');
  const doc = (await call('owner', '')).body.data;
  assert.ok(doc._deletedItems.selective_replace['package_types|77'] && doc._deletedItems.todos[501]);

  // حذف تازه، بعد از برگرداندن، پذیرفته می‌شود.
  const later = new Date(Date.now() + 1000).toISOString();
  assert.equal((await delta('owner', { collections: { payments: { upsert: [], delete: ['6'] } }, scalars: { _deletedItems: { ...tombs, payments: { 6: later } } } })).status, 200);
  assert.deepEqual(await counts(), [6, 5, 12, 2, 5]);
  // برگرداندن نسخه از خود دستگاه (ذخیره کامل با _restored_at) هم ردیف حذف‌شده را پایدار برمی‌گرداند.
  const { etag } = (await call('owner', '/status')).body;
  const full = { ...(await call('owner', '')).body.data, students: (await call('owner', '/students?limit=100')).body.items, todos: (await call('owner', '/todos?limit=100')).body.items,
    payments: list(6, id => row(id, { student_id: id, amount: 10 })), _deletedItems: {}, _restored_at: new Date().toISOString() };
  assert.equal((await call('owner', '', 'PUT', { data: full, base_etag: etag, force: true })).status, 200);
  await delta('owner', { collections: { payments: { upsert: [], delete: ['6'] } }, scalars: { _deletedItems: { payments: { 6: later } } } });
  assert.deepEqual(await counts(), [6, 6, 12, 2, 5]);
});

test('a full save from a stale device cannot remove restored rows, a real delete still can', () => {
  const previous = () => ({ instructions: [{ id: 1 }, { id: 2 }], package_types: [{ id: 1 }, { id: 2 }], _deletedItems: {}, _restoredItems: { 'instructions|2': RESTORED, 'package_types|2': RESTORED } });
  const stale = mergeAndApplyDeletedItems(previous(), { instructions: [{ id: 1 }], package_types: [{ id: 1 }], _deletedItems: { instructions: { 2: DELETED } } });
  assert.deepEqual(stale.instructions.map(row => row.id), [1, 2]);
  assert.deepEqual(stale.package_types.map(row => row.id), [1, 2]);
  assert.equal(stale._deletedItems.instructions?.[2], undefined);
  const real = mergeAndApplyDeletedItems(previous(), { instructions: [{ id: 1 }], package_types: [{ id: 1 }], _deletedItems: { instructions: { 2: at(10) }, package_types: { 2: at(10) } } });
  assert.deepEqual(real.instructions.map(row => row.id), [1]);
  assert.deepEqual(real.package_types.map(row => row.id), [1]);
});

test('a forced save from a device that still holds the old data changes nothing', () => {
  const doc = settleRestoredVersion({ instructions: [{ id: 1 }, { id: 9 }], students: [{ id: 7 }], _deletedItems: { instructions: { 2: DELETED } } }, { instructions: [{ id: 1 }, { id: 2 }], students: [] }, RESTORED);
  const old = () => ({ instructions: [{ id: 1 }, { id: 9 }], students: [{ id: 7 }], _deletedItems: { instructions: { 2: DELETED } } });
  const forced = mergeAndApplyDeletedItems(plain(doc), old(), { resurrectPresent: true });
  assert.deepEqual(forced.instructions.map(row => row.id), [1, 2]);
  assert.deepEqual(forced.students, []);
  const imported = mergeAndApplyDeletedItems(plain(doc), old(), { resurrectPresent: true, isRestore: true });
  assert.ok(imported.instructions.some(row => row.id === 9), 'a new restore may bring them back');
  assert.equal(imported.students.length, 1);
  assert.match(app, /await _writePendingIndexedDBSnapshot\(String\(key\)\);\n          return \{ok:true\};/);
});

test('the refetch waits for a running walk and then starts from zero', async () => {
  let run, endWalk;
  const paging = { students: { done: true, cursor: 'x', seenIds: new Set(['1']), fetchedPartHash: 'h' } }, calls = [];
  const c = vm.createContext({
    window: { _tpCompleteWalkInflight: { students: new Promise(resolve => { endWalk = resolve; }) }, _tpCompleteWalkEtag: { students: 'h' } },
    setTimeout: job => { run = job; return 1; }, console, _db: {}, _sbUser: {}, BUSINESS_PAGINATED_KEYS: ['students'], _tpPartLoaded: key => key !== 'loans',
    _businessPagingState: key => paging[key], _businessPartCompleteAndFresh: () => true, renderPage: () => calls.push('render'), _canAutoRefresh: () => true,
    _ensureCompleteBusinessParts: async keys => calls.push([...keys].join(), paging.students.seenIds.size, paging.students.done, c.window._tpCompleteWalkEtag.students),
    _ensureDocumentParts: async (keys, options) => { calls.push([...keys].join() + options.force); return true; }, _reloadCompleteTodosFromServer: async () => { calls.push('todos'); return true; },
  });
  vm.runInContext(fn('_refetchRevivedRows'), c);
  c._refetchRevivedRows(new Set(['students', 'instructions', 'todos', 'loans']));
  const work = run();
  await new Promise(setImmediate);
  assert.deepEqual(calls, []);
  endWalk();
  await work;
  assert.deepEqual(calls, ['students', 0, false, undefined, 'instructionstrue', 'todos', 'render']);
});

test('a part fetched after a restore removes the rows the restore left out', () => {
  const c = vm.createContext({ _STUDENT_TOMBSTONE_RELATIONS: ['packages'], _serverPageTotalForKey: () => 0, _collectionLooksTruncatedRelativeToLocal: () => false, _tombstoneStripWouldTruncate: () => false });
  vm.runInContext(['_learnReplacedRows', '_withoutReplacedRows', '_applyDeletedItemTombstones'].map(fn).join('\n'), c);
  const db = { students: [{ id: 1 }, { id: 9 }], package_types: [{ id: 1 }, { id: 9 }], goals: [{ id: 3 }], _restoredItems: { 'goals|3': at(10) } };
  c._learnReplacedRows(db, { 'students|9': RESTORED, 'package_types|9': RESTORED, 'goals|3': RESTORED });
  c._applyDeletedItemTombstones(db);
  assert.deepEqual(plain([db.students, db.package_types, db.goals]), [[{ id: 1 }], [{ id: 1 }], [{ id: 3 }]]);
  const source = app.slice(app.indexOf('async function _ensureDocumentParts('), app.indexOf('async function _ensureDocumentParts(') + 3500);
  assert.match(source, /_learnReplacedRows\(_db, payload\.data\._deletedItems\?\.selective_replace\)/);
});

test('deleting a restored row again is always sent with a delete time', () => {
  const hashes = { collections: { sessions: { 1: 'a', 2: 'b', 3: 'c' }, payments: { 1: 'a', 2: 'b' } } };
  const c = vm.createContext({
    _db: { _restoredItems: { 'sessions|2': RESTORED, 'payments|1': RESTORED, 'payments|2': RESTORED, 'todos|1': RESTORED } }, _tpPartLoaded: () => true,
    _collectionSyncDeleteBlocked: key => key === 'payments', _readDurableBusinessDeltaQueue: () => [{ collection: 'payments', id: '1', operation: 'delete' }],
  });
  vm.runInContext(['_stampRevivedDeletes', '_recordDeletedItems'].map(fn).join('\n'), c);
  const data = { sessions: [{ id: 1 }], payments: [], todos: [] };
  c._stampRevivedDeletes(data, hashes);
  assert.deepEqual(Object.keys(data._deletedItems.sessions), ['2'], 'session 3 was never restored');
  assert.deepEqual(Object.keys(data._deletedItems.payments), ['1'], 'payment 2 is only not loaded yet');
  assert.ok(data._deletedItems.sessions[2] > RESTORED);
  assert.match(fn('_buildServerSyncPatch'), /_stampRevivedDeletes\(data, hashes\)/);
});

test('a restored row this device does not have yet is not mistaken for a fresh delete', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
  const from = app.indexOf('function _forgetRevivedBaseline(');
  const live = { collections: { instructions: { 1: 'a', 2: 'b' } } };
  const store = { base: JSON.stringify({ hashes: live }) };
  const c = vm.createContext({
    _db: { instructions: [{ id: 1 }] }, _readServerSyncHashes: () => live, _serverSyncBaselineKey: () => 'base',
    localStorage: { getItem: k => store[k], setItem: (k, v) => { store[k] = v; } },
  });
  vm.runInContext(app.slice(from, app.indexOf('\n}\n', from) + 3), c);
  c._forgetRevivedBaseline(new Map([['instructions', ['1', '2']]]));
  assert.deepEqual(live.collections.instructions, { 1: 'a' });
  assert.deepEqual(JSON.parse(store.base).hashes.collections.instructions, { 1: 'a' }, 'also after the app is reopened');
});
