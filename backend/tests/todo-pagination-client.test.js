const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'app.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

test('client loads todos from the paginated endpoint instead of document include', () => {
  assert.match(app, /TODO_SERVER_PAGE_SIZE\s*=\s*200/);
  assert.match(app, /'\/todos'\s*\+\s*query/);
  assert.match(app, /&order=updated/);
  assert.match(app, /BUSINESS_PAGINATED_KEYS/);
  assert.match(app, /!BUSINESS_PAGINATED_KEYS\.includes\(key\)/);
  const core = app.match(/const _CORE_DOCUMENT_PARTS = \[([\s\S]*?)\];/)?.[1] || '';
  assert.doesNotMatch(core, /'todos'/);
  assert.doesNotMatch(core, /'packages'/);
});

test('client loads business collections from paginated endpoints', () => {
  assert.match(app, /BUSINESS_SERVER_PAGE_SIZE\s*=\s*200/);
  assert.match(app, /function _ensureBusinessPartLoaded\(/);
  assert.match(app, /function _loadMoreBusiness\(/);
  // «purchases» (خریدها/تأمین‌کنندگان) بعداً به همین فهرست اضافه شد
  assert.match(app, /'packages', (?:'purchases', )?'families', 'reminders', 'expenses', 'wallet_tx'/);
  assert.match(app, /FINANCE_NEWEST_FIRST_KEYS/);
  assert.match(app, /if \(order === 'desc'\) query \+= '&order=desc'/);
  assert.match(app, /if \(order === 'id_desc'\) query \+= '&order=id_desc'/);
  assert.match(app, /if \(collection === 'packages'(?: \|\| collection === 'purchases')?\) return 'id_desc'/);
  assert.doesNotMatch(app, /function _reconcileLocalBusinessRowsToServerPages\(/);
  assert.match(app, /FINANCE_NEWEST_FIRST_KEYS.includes\(key\)/);
  assert.match(app, /FINANCE_NEWEST_FIRST_KEYS.includes\(key\)\) return true/);
  assert.match(app, /function _pendingBusinessDeltaIds\(/);
  assert.match(app, /function _dropStaleDurableBusinessDeltas\(/);
  assert.match(app, /if \(finance && prevHashes\[id\] && !_pendingBusinessDeltaIds\(key\)\.has\(id\)\) return/);
  assert.match(app, /if \(!_pendingBusinessDeltaIds\(collection\)\.has\(String\(id\)\)\) return remote/);
  assert.match(app, /existing\.set\(id, finance \? row : _mergeBusinessRow/);
  assert.match(app, /return _loadBusinessPage\(collection, \{ reset: true, search: normalizedSearch \}\)/);
});

test('financial surfaces fully hydrate paginated data before rendering totals and rows', () => {
  const extra = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8');
  const finance = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
  assert.match(app, /async function _ensureCompleteBusinessParts\(/);
  // فروش و دریافت: داده‌ی کاملِ روی دستگاه اول نشان داده می‌شود، وگرنه تا رسیدن همه صبر می‌کند
  assert.match(finance, /_ensurePaymentsTabParts\(tab, \['students', 'payments', 'financial_accounts'/);
  assert.match(finance, /if \(!_tpLocalPartsWhole\(keys\)\) \{ await _ensureCompleteBusinessParts\(keys\); return false; \}/);
  assert.match(finance, /_ensureCompleteBusinessParts\(\['students', 'reminders', 'payments', 'packages'\]\)/);
  // داشبورد فهرستش را در _DASHBOARD_PARTS نگه می‌دارد
  assert.match(extra, /_DASHBOARD_PARTS = \[\s*'students', 'packages', 'payments', 'sessions', 'reminders', 'expenses', 'wallet_tx'/);
  assert.match(extra, /await _ensureCompleteBusinessParts\(_DASHBOARD_PARTS\)/);
  const dashboardParts = app.match(/dashboard:\s*\[([^\]]+)\]/)?.[1] || '';
  assert.match(dashboardParts, /'reminders'/);
});

test('todo archive and show-more can fetch additional server pages', () => {
  const todos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');
  assert.match(app, /function _loadMoreTodos\(/);
  assert.match(todos, /function _loadMoreTodoArchive\(/);
  assert.match(app, /\/todos\/stats/);
  assert.doesNotMatch(app, /if \(!!todo\?\.archived === !!archived && !pending\) existing\.delete\(id\)/);
});

test('todo list virtualization passes the row renderer explicitly', () => {
  const todos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');
  assert.match(app, /function _todoRenderedListHtml\(items, key, renderFn\)/);
  assert.match(app, /TODO_LIST_CHUNK\s*=\s*24/);
  assert.match(app, /data-todo-show-more/);
  assert.doesNotMatch(app, /renderFn\s*=\s*renderTodo/);
  assert.match(todos, /_todoRenderedListHtml\([^\n]+renderTodo\)/);
  assert.match(todos, /tomorrowOpen \? _todoRenderedListHtml/);
  assert.match(todos, /isOpen \? _todoRenderedListHtml/);
  assert.match(todos, /const goalById = new Map/);
  assert.match(todos, /window\._todoListRenderStats/);
  assert.match(todos, /querySelector\('\.todo-calendar-shell'\)/);
  assert.doesNotMatch(todos, /document\.querySelectorAll\('\[data-todo-id\]'\)\.forEach/);
});

test('ranked tasks come before the rest of today and use ranks 1-9', () => {
  const todos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');
  // کارهای شماره‌دار امروز پیش از بقیه‌ی کارهای امروز می‌آیند (به‌جای جدول جدا)
  const rankedIdx = todos.indexOf("_todoRenderedListHtml(_tpRanked, 'today-ranked'");
  const todayIdx = todos.indexOf("_tpTodoTimedSplitHtml(_tpOpenToday, 'today'");
  assert.ok(rankedIdx > 0 && todayIdx > rankedIdx);
  assert.match(todos, /function _parseMainTodayRank\(/);
  assert.match(todos, /Math\.max\(0, Math\.min\(9, n\)\)/);
  assert.match(todos, /function _openTodo135Picker\(/);
  assert.match(todos, /function _todo135PersonKey\(/);
  assert.match(todos, /function _todoStaff135SectionHtml\(/);
  assert.match(todos, /_todo135PersonKey\(t\) !== key/);
  assert.match(todos, /_todoStaff135SectionHtml\(\)/);
  assert.match(todos, /function _assignTodo135Slot\(/);
  assert.match(todos, /function _assignHabitTo135Slot\(/);
  assert.match(todos, /_todo135PickSectionHtml\('عقب‌افتاده'/);
  assert.match(todos, /_todo135PickSectionHtml\('عادت‌ها'/);
  assert.match(todos, /function _addTodoTo135Slot\(/);
  assert.match(todos, /function _createTodoIn135Slot\(/);
  assert.match(todos, /function _openTodo135RepeatSheet\(/);
  assert.match(todos, /function _setTodo135Repeat\(/);
  assert.match(todos, /todo-135-repeat/);
  assert.match(todos, /todo-135-new-title/);
  assert.match(todos, /todo-135-new-repeat/);
  assert.match(todos, /function _todo135NormalizeRepeat\(/);
  assert.match(todos, /افزودن/);
  assert.match(todos, /event\.preventDefault\(\);_addTodoTo135Slot/);
  assert.doesNotMatch(todos, /openAddTodo\(_todayJalaliStr\(\), '', _parseMainTodayRank\(rank\)\)/);
  assert.doesNotMatch(todos, /مهم‌ترین کارهای امروز/);
  assert.doesNotMatch(todos, /Math\.min\(3, parseInt\(document\.getElementById\('todo-main-today-rank'\)/);
  assert.match(app, /function _homeTodo135SlotLabel\(/);
  assert.match(app, /_homeSetTodoScope\('135'\)/);
  assert.match(app, /homeTodoScope === '135'/);
});

test('completed today todos stay inline in the today list', () => {
  const todos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');
  assert.doesNotMatch(todos, /todo-done-details/);
  assert.doesNotMatch(todos, /کار انجام‌شده امروز/);
  assert.match(todos, /const _tpDoneToday = _tpMain\.filter\(t => t\.done\)/);
  assert.match(todos, /_tpTodoDoneFoldHtml\(_tpDoneToday, 'today-done', renderTodo\)/);
  assert.match(todos, /if \(t\.done && !_todoIsDoneToday\(t, todayKey\)\) continue;/);
});

test('client assets stay version-synced across app.js, app.html, and sw.js', () => {
  const { assertTpAssetVersionsAligned } = require('./tp-asset-version');
  assertTpAssetVersionsAligned(path.resolve(__dirname, '../..'));
});

test('income tabs render 12 rows then a client-side load-more button', () => {
  assert.match(app, /PAYMENTS_LIST_CHUNK\s*=\s*12/);
  assert.match(app, /function _paymentsShowMore\(/);
  assert.match(app, /function _visiblePaymentsSlice\(/);
  assert.match(app, /function _clampIncomeLists\(/);
  assert.match(app, /income-show-more/);
  const finance = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
  assert.match(finance, /_visiblePaymentsSlice\('purchases'/);
  assert.match(finance, /_visiblePaymentsSlice\('payments'/);
  assert.match(finance, /_visiblePaymentsSlice\('reminders'/);
  assert.match(finance, /_visiblePaymentsSlice\('families'/);
  const src = app.match(/function _visiblePaymentsSlice\(tab, items\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(src, 'slice helper must exist');
  const PAYMENTS_LIST_CHUNK = 12;
  const shown = { purchases: 12, payments: 24 };
  const fn = new Function('PAYMENTS_LIST_CHUNK', '_paymentsListShown', `${src}; return _visiblePaymentsSlice;`);
  const slice = fn(PAYMENTS_LIST_CHUNK, shown);
  const first = slice('purchases', Array.from({ length: 51 }, (_, i) => i));
  assert.equal(first.rows.length, 12);
  assert.equal(first.remaining, 39);
  const expanded = slice('payments', Array.from({ length: 51 }, (_, i) => i));
  assert.equal(expanded.rows.length, 24);
  assert.equal(expanded.remaining, 27);
});

test('boot only loads the first active todo page and classifies overdue from scheduled date', () => {
  const todos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');
  assert.match(app, /function _todoIsOverdue\(/);
  assert.match(todos, /const isOverdue = _todoIsOverdue\(t\)/);
  assert.doesNotMatch(app, /_isTodoOverdue/);
  const ensure = app.match(/async function _ensureDocumentParts\(keys[^)]*\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.doesNotMatch(ensure, /while\s*\(/);
  assert.match(ensure, /void _loadTodoStats\(\)/);
  assert.match(ensure, /_todoActiveTab === 'completed'/);
  assert.doesNotMatch(ensure, /while\s*\(!_todoPagingState\(false\)\.done/);
  assert.match(app, /for \(const archived of \(includeArchived \? \[false, true\] : \[false\]\)\)/);
});
