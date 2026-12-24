const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');
const { ensureTodoStoreSchema, replaceTodos, upsertTodos, loadTodosPage } = require('../utils/todoStore');
const { applyTodoDeltaMerge } = require('../utils/todoMerge');

const source = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8');
const todosSource = fs.readFileSync(path.join(__dirname, '../../app-todos.js'), 'utf8');
function extract(name, src = source) {
  const match = new RegExp(`(?:async )?function ${name}\\(`).exec(src);
  assert.ok(match, name);
  const rest = src.slice(match.index);
  const next = rest.slice(1).search(/\n(?:async )?function /);
  return next < 0 ? rest : rest.slice(0, next + 1);
}
function client(fetch) {
  const c = vm.createContext({
    window: { _serverHydratedEtag: 'old', _serverDataEtag: 'old', _remoteServerDocumentChanged: true },
    _db: { todos: [] }, _sbUser: { id: 'owner' }, _sbSession: { token: 'test' },
    TODO_SERVER_PAGE_SIZE: 200, DB_KEY: 'test',
    _todoActiveTab: 'mine',
    _teamAccessSession: () => null, _workspaceQuery: () => '?workspace=default',
    _apiFetch: fetch, _readDurableTodoDeltaQueue: () => [],
    _applyTodoIdHighWater: () => {}, _persistPartLoadState: () => {},
    _persistDatabaseSnapshot: () => {}, _isTodoRecurring: () => false,
    _tpNoteTodoHistoryWindow: () => {}, // پنجره‌ی تاریخچه‌ی کارها (بعد از نوشتن این تست اضافه شد)
  });
  vm.runInContext(['_cloneData', '_todoMergeTime', '_todoHasReopenAfter', '_pickMergedTodo',
    '_todoPendingDeltaOp', '_todoServerHydrateIsAuthoritative', '_resolveIncomingTodo',
    '_todoPagingState', '_applyServerDeletedTodoIds', '_todoTabNeedsArchivedPages',
    '_tpDbTag', '_tpTodoStateStale', '_tpTodoPagesCurrent', '_tpApplyOwnTodoSync', '_tpNoteServerTodoRows', '_isolationItemHash',
    '_todoPagesStaleForServerEtag', '_loadTodoPage', '_reloadCompleteTodosFromServer'].map(name => extract(name)).join('\n'), c);
  return c;
}
const done = { id: 201, done: true, archived: false, status: 'completed', done_at: '2026-09-05T08:00:00Z' };
const open = { ...done, done: false, status: 'pending', done_at: null };
const response = (items, cursor = null, deleted_ids = []) => ({
  ok: true,
  json: async () => ({ items, next_cursor: cursor, etag: 'new', deleted_ids }),
});

test('a later device drops a todo that desktop already deleted', async () => {
  const c = client(async () => response([{ id: 1, done: false }], null, ['201']));
  c._db.todos = [{ id: 1, done: false }, structuredClone(done)];
  assert.equal(await c._loadTodoPage(false, { reset: true }), true);
  assert.equal(c._db.todos.find(t => t.id === 201), undefined);
  assert.equal(c._db.todos.find(t => t.id === 1).id, 1);
});

test('Android receives desktop reopen on page two while hydrated etag is still old', async () => {
  const calls = [];
  const c = client(async url => {
    calls.push(url);
    if (url.includes('archived=1')) return response([]);
    if (url.includes('cursor=page2')) return response([open]);
    return response(Array.from({ length: 200 }, (_, i) => ({ id: i + 1, done: false })), 'page2');
  });
  c._db.todos = [structuredClone(done)];
  await c._reloadCompleteTodosFromServer({ reset: true });
  assert.equal(c._db.todos.find(t => t.id === 201).done, false);
  assert.equal(c._todoPagingState(false).done, true);
  assert.equal(calls.length, 3);
});

test('failed task page cannot be reported as a complete hydration', async () => {
  const c = client(async () => ({ ok: false }));
  assert.equal(await c._reloadCompleteTodosFromServer({ reset: true }), false);
  assert.notEqual(c._todoPagingState(false).fetchedEtag, 'new');
  assert.equal(c._todoPagesStaleForServerEtag('old'), true);
});

test('a GET started before an acknowledged local reopen cannot re-check it', async () => {
  let deliver;
  const c = client(() => new Promise(resolve => { deliver = resolve; }));
  c._db.todos = [structuredClone(done)];
  const pending = c._loadTodoPage(false, { reset: true });
  c._db.todos = [structuredClone(open)];
  c.window._todoDeltaEpoch = { 201: 1 };
  // The delta was acknowledged, so the durable queue is already empty.
  deliver(response([done]));
  await pending;
  assert.equal(c._db.todos[0].done, false);
});

for (const direction of ['desktop to Android', 'Android to desktop']) {
  for (const occurrence of [false, true]) {
    test(`${direction}: actual uncheck, SQLite persistence and multi-page receive (${occurrence ? 'occurrence' : 'one-shot'})`, async t => {
      const db = new Database(':memory:');
      t.after(() => db.close());
      ensureTodoStoreSchema(db);
      const initial = { ...done, id: 9999, date_jalali: '1405/06/14', repeat: 'none',
        archived: occurrence, _snapshot: occurrence, _occurrence: occurrence };
      replaceTodos(db, 'owner', [
        ...Array.from({ length: 401 }, (_, i) => ({ id: i + 1, date_jalali: '1405/06/13', done: false })),
        initial,
      ]);
      const receive = async url => {
        const query = new URL(url, 'https://test.invalid').searchParams;
        return { ok: true, json: async () => ({
          ...loadTodosPage(db, 'owner', { archived: Number(query.get('archived')), cursor: query.get('cursor'), limit: 200 }),
          etag: 'new',
        }) };
      };
      const sender = client(receive);
      const receiver = client(receive);
      sender._db.todos = [structuredClone(initial)];
      receiver._db.todos = [structuredClone(initial)];
      let sentOperation;
      Object.assign(sender, {
        _todoScheduledDate: t => t.date_jalali,
        _jalaliKey: () => 14050614, _jalaliToday: () => 14050614,
        _teamEmail: () => '', _todoRemainsOpenToday: () => true,
        renderTodoList: () => {}, _save: () => {},
        _syncTodoDelta: (todo, op) => {
          sentOperation = op;
          upsertTodos(db, 'owner', [applyTodoDeltaMerge(todo, initial, op)]);
        },
        _dropStaleTodoTickPersists: () => {},
        _paintTodoCheckedFast: () => false,
        _queueTodoTickPersist: () => {},
      });
      vm.runInContext(extract('_todoClearReviewResult'), sender);
      vm.runInContext(['_todoAddHistory', '_completeTodoWithReport'].map(name => extract(name, todosSource)).join('\n'), sender);
      sender._completeTodoWithReport(sender._db.todos[0], '');
      assert.equal(sentOperation, 'reopen');
      assert.equal(await receiver._reloadCompleteTodosFromServer({ reset: true }), true);
      const received = receiver._db.todos.find(t => t.id === initial.id);
      assert.equal(received.done, false);
      assert.equal(received.archived, false);
      assert.equal(received._snapshot, false);
      assert.equal(received.status, 'pending');
      assert.equal(received.date_jalali, '1405/06/14');
      assert.equal(receiver._db.todos.length, 402);
    });
  }
}

test('a failed continuation is retried even when the first page has the latest etag', async () => {
  let fail = true;
  const c = client(async url => {
    if (url.includes('archived=1')) return response([]);
    if (!url.includes('cursor=')) return response([{ id: 1 }], 'page2');
    if (fail) return { ok: false };
    return response([open]);
  });
  assert.equal(await c._reloadCompleteTodosFromServer(), false);
  assert.equal(c._todoPagesStaleForServerEtag('new'), true);
  fail = false;
  assert.equal(await c._reloadCompleteTodosFromServer(), true);
  assert.equal(c._todoPagesStaleForServerEtag('new'), false);
  assert.equal(c._db.todos.find(t => t.id === open.id).done, false);
});

test('a reset waits for an older in-flight page and then fetches again', async () => {
  let deliver;
  let calls = 0;
  const c = client(() => ++calls === 1 ? new Promise(resolve => { deliver = resolve; }) : response([open]));
  c._db.todos = [structuredClone(done)];
  const oldRead = c._loadTodoPage(false);
  const refresh = c._loadTodoPage(false, { reset: true });
  deliver(response([done]));
  await Promise.all([oldRead, refresh]);
  assert.equal(calls, 2);
  assert.equal(c._db.todos[0].done, false);
});

test('document polling does not mark a failed todo hydration as synchronized', async () => {
  const c = client(async url => url.includes('/todos') ? { ok: false } : {
    ok: true, headers: { get: () => 'application/json' },
    json: async () => ({ etag: 'new', collections: {} }),
  });
  Object.assign(c, {
    _tpBrowserOffline: () => false,
    currentPage: 'todolist',
    BUSINESS_PAGINATED_KEYS: [],
    FINANCE_NEWEST_FIRST_KEYS: [],
    _LIVE_SMALL_PART_KEYS: [],
    _partsForPage: () => ['todos'],
    _localCollectionsExceedServer: () => false,
    _localBusinessCollectionsAheadOfServer: () => false,
    _serverStatusRequiresHydration: () => true,
    _hasServerSyncPending: () => false,
    _isTerminalTodoCollisionPending: () => false,
    _fullSyncConflictPendingMatchesCurrentData: () => false,
    _todoSafeNumericId: () => 0,
    _loadTodoPage: async () => false,
    _reloadCompleteTodosFromServer: async () => false,
    _reloadBusinessFirstPagesFromServer: async () => {},
    _refreshLiveSmallPartsFromServer: async () => false,
    _markServerDocumentHydrated: () => assert.fail('must not acknowledge failed load'),
  });
  vm.runInContext(extract('_pollServerStatus'), c);
  assert.equal(await c._pollServerStatus(), false);
  assert.equal(c.window._serverHydratedEtag, 'old');
});

// ۱۴۰۵/۱۰/۰۳: بعد از ذخیره خود دستگاه، فهرست کامل کارها دوباره گرفته نمی‌شود
const keyed = (items, key, cursor = null) => ({ ok: true, json: async () => ({ items, next_cursor: cursor, etag: 'e-' + key, deleted_ids: [], todo_key: key }) });

test('own save moves the list to the new version without another download', async () => {
  const c = client(async () => keyed([{ id: 1, done: false, updated_at: '2026-12-24T08:00:00Z' }], 'K1'));
  await c._loadTodoPage(false, { reset: true });
  Object.assign(c._db.todos[0], { done: true, updated_at: '2026-12-24T09:00:00Z' });
  const rows = c._tpApplyOwnTodoSync({ from: 'K1', to: 'K2', todos: [
    { id: 1, done: true, updated_at: '2026-12-24T09:00:00Z', note: 'from server' },
    { id: 2, done: false, title: 'colleague added this in between' },
  ], deleted_ids: [] }, {});
  assert.equal(rows.length, 2);
  assert.equal(c._db.todos.find(t => t.id === 1).note, 'from server');
  assert.ok(c._db.todos.find(t => t.id === 2));
  assert.equal(c._tpTodoPagesCurrent({ todo_key: 'K2' }), true);
  assert.equal(c._todoPagesStaleForServerEtag('any-other-etag', 'K2'), false, 'an unrelated save is not a reason to download');
  assert.equal(c._tpTodoPagesCurrent({ todo_key: 'K3' }), false, 'a later change by someone else is');
  assert.equal(c._todoPagesStaleForServerEtag('x', 'K3'), true);
});

test('a save on top of a version this device never saw does not hide the colleague\'s change', async () => {
  const c = client(async () => keyed([{ id: 1, done: false }], 'K1'));
  await c._loadTodoPage(false, { reset: true });
  assert.equal(c._tpApplyOwnTodoSync({ from: 'K1b', to: 'K2', todos: [{ id: 1, done: true }] }, {}).length, 0);
  assert.equal(c._tpTodoPagesCurrent({ todo_key: 'K2' }), false);
});

test('a change between two pages keeps the list stale', async () => {
  const c = client(async url => url.includes('cursor=') ? keyed([{ id: 2 }], 'K2') : keyed([{ id: 1 }], 'K1', 'p2'));
  await c._loadTodoPage(false, { reset: true });
  await c._loadTodoPage(false);
  assert.equal(c._tpTodoPagesCurrent({ todo_key: 'K2' }), false);
});

test('an edit made while the answer was on its way is kept', async () => {
  const c = client(async () => keyed([{ id: 1, title: 'a', updated_at: '2026-12-24T08:00:00Z' }], 'K1'));
  await c._loadTodoPage(false, { reset: true });
  Object.assign(c._db.todos[0], { title: 'newer', updated_at: '2026-12-24T09:00:05Z' });
  const rows = c._tpApplyOwnTodoSync({ from: 'K1', to: 'K2', todos: [{ id: 1, title: 'sent', updated_at: '2026-12-24T09:00:00Z' }] }, {});
  assert.equal(c._db.todos[0].title, 'newer');
  assert.equal(rows.length, 0, 'not noted as already on the server');
});

test('replacing the whole data after the first page makes the list stale even at the same version', async () => {
  const c = client(async () => keyed([{ id: 1 }], 'K1'));
  await c._loadTodoPage(false, { reset: true });
  assert.equal(c._tpTodoPagesCurrent({ todo_key: 'K1' }), true);
  c._db = { todos: [] };
  assert.equal(c._tpTodoPagesCurrent({ todo_key: 'K1' }), false);
  assert.equal(c._todoPagesStaleForServerEtag('x', 'K1'), true);
  assert.equal(c._tpApplyOwnTodoSync({ from: 'K1', to: 'K2', todos: [] }, {}).length, 0);
  await c._loadTodoPage(false, { reset: true });
  assert.equal(c._db.todos.length, 1);
  assert.equal(c._tpTodoPagesCurrent({ todo_key: 'K1' }), true);
});

test('an older server without todo_key works as before', async () => {
  const c = client(async () => response([{ id: 1 }]));
  await c._loadTodoPage(false, { reset: true });
  assert.equal(c._tpTodoPagesCurrent({ etag: 'new' }), false);
  assert.equal(c._todoPagesStaleForServerEtag('new'), false);
  assert.equal(c._todoPagesStaleForServerEtag('newer'), true);
});
