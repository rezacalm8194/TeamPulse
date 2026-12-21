const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const todosSrc = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');

function extractSlice(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.ok(s >= 0, 'missing start marker: ' + startMarker);
  const e = src.indexOf(endMarker, s);
  assert.ok(e > s, 'missing end marker: ' + endMarker);
  return src.slice(s, e);
}

test('todo list removes manual "load more from server" button and schedules background paging', () => {
  assert.doesNotMatch(todosSrc, /دریافت کارهای بیشتر از سرور/);
  assert.match(todosSrc, /_scheduleTodoBackgroundPaging\(false\)/);
  assert.match(appSrc, /function _scheduleTodoBackgroundPaging\(/);
});

test('_scheduleTodoBackgroundPaging drains remaining pages and refreshes todolist once', async () => {
  const fnSrc = extractSlice(appSrc, 'function _scheduleTodoBackgroundPaging(', 'async function _loadTodoStats(');
  let loadCalls = 0;
  let renderCalls = 0;
  let greetingCalls = 0;
  const paging = { active: { cursor: 'c1', done: false, failed: false } };
  const ctx = {
    window: {},
    _sbUser: { id: 'u1' },
    _sbSession: { token: 'tok' },
    _db: { todos: [] },
    currentPage: 'todolist',
    _todoPagingState: () => paging.active,
    _loadTodoPage: async () => {
      loadCalls++;
      if (loadCalls >= 2) paging.active.done = true;
      return true;
    },
    renderTodoList: () => { renderCalls++; },
    updateSidebarGreeting: () => { greetingCalls++; },
    setTimeout,
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  ctx._scheduleTodoBackgroundPaging(false);
  // Duplicate call while already scheduled must be ignored
  ctx._scheduleTodoBackgroundPaging(false);
  await new Promise(r => setTimeout(r, 320));

  assert.equal(loadCalls, 2);
  assert.equal(renderCalls, 1);
  assert.equal(greetingCalls, 1);
});

test('_upsertImportedTodo matches pending team todo by gcal_insert_key without creating a duplicate', () => {
  const methodSrc = extractSlice(appSrc, '  _upsertImportedTodo(ev,', '\n  // ۱۴۰۵/۰۹/۲۴: قانون هر تقویم گوگل');
  let allocated = 100;
  const ctx = {
    _db: {
      todos: [{
        id: 42,
        title: 'بهار و دوستش',
        note: 'یادداشت اصلی فاطمه',
        date_jalali: '1405/09/30',
        scheduled_date: '1405/09/30',
        time: '13:30',
        duration_min: 30,
        category: 'general',
        sync_gcal: true,
        gcal_event_id: null,
        gcal_insert_key: 'abc123key',
        gcal_calendar_id: 'primary',
        gcal_delivery: 'pending',
        form: { id: 'f1', name: 'فرم مشتری' },
      }],
    },
    _gcalStripDone: s => s,
    _gcalNoteWithLink: d => d,
    _todoScheduledDate: t => t.scheduled_date || t.date_jalali || '',
    _jalaliKey: s => Number(String(s || '').replace(/\//g, '')) || 0,
    _allocateTodoId: () => ++allocated,
    _gcalRepeatFromRule: () => null,
    _gcalForgetSeries: () => {},
  };
  vm.createContext(ctx);
  const gcal = vm.runInContext(`({
    calendarId() { return 'primary'; },
    _calId(id) { return id || 'primary'; },
    _hasPendingUpsert() { return false; },
    _eventDateToTodoFields() { return { date_jalali: '1405/09/30', time: '13:30', duration_min: 30 }; },
    calendarRule() { return null; },
    ${methodSrc}
  })`, ctx);

  const res = gcal._upsertImportedTodo({
    id: 'abc123key',
    summary: 'بهار و دوستش',
    description: '',
    updated: '2026-12-21T06:00:00Z',
  }, { calendarId: 'primary' });

  assert.equal(res, 'updated');
  assert.equal(ctx._db.todos.length, 1);
  assert.equal(ctx._db.todos[0].id, 42);
  assert.equal(ctx._db.todos[0].gcal_event_id, 'abc123key');
  assert.equal(ctx._db.todos[0].gcal_delivery, 'sent');
  assert.equal(ctx._db.todos[0].note, 'یادداشت اصلی فاطمه');
  assert.deepEqual(ctx._db.todos[0].form, { id: 'f1', name: 'فرم مشتری' });
});

test('_upsertImportedTodo matches pending todo by title+date+time fallback when gcal_insert_key is absent', () => {
  const methodSrc = extractSlice(appSrc, '  _upsertImportedTodo(ev,', '\n  // ۱۴۰۵/۰۹/۲۴: قانون هر تقویم گوگل');
  let allocated = 200;
  const ctx = {
    _db: {
      todos: [{
        id: 77,
        title: 'بهار و دوستش',
        note: '',
        date_jalali: '1405/09/30',
        scheduled_date: '1405/09/30',
        time: '13:30',
        duration_min: 30,
        category: 'general',
        sync_gcal: true,
        gcal_event_id: null,
        gcal_calendar_id: 'primary',
        gcal_delivery: 'pending',
        form: { id: 'f1', name: 'فرم مشتری' },
      }],
    },
    _gcalStripDone: s => s,
    _gcalNoteWithLink: d => d,
    _todoScheduledDate: t => t.scheduled_date || t.date_jalali || '',
    _jalaliKey: s => Number(String(s || '').replace(/\//g, '')) || 0,
    _allocateTodoId: () => ++allocated,
    _gcalRepeatFromRule: () => null,
    _gcalForgetSeries: () => {},
  };
  vm.createContext(ctx);
  const gcal = vm.runInContext(`({
    calendarId() { return 'primary'; },
    _calId(id) { return id || 'primary'; },
    _hasPendingUpsert() { return false; },
    _eventDateToTodoFields() { return { date_jalali: '1405/09/30', time: '13:30', duration_min: 30 }; },
    calendarRule() { return null; },
    ${methodSrc}
  })`, ctx);

  const res = gcal._upsertImportedTodo({
    id: 'google-generated-id-999',
    summary: 'بهار و دوستش',
    description: '',
    updated: '2026-12-21T06:00:00Z',
  }, { calendarId: 'primary' });

  assert.equal(res, 'updated');
  assert.equal(ctx._db.todos.length, 1);
  assert.equal(ctx._db.todos[0].gcal_event_id, 'google-generated-id-999');
  assert.equal(ctx._db.todos[0].gcal_delivery, 'sent');
});
