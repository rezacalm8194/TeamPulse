// Team access rules found by the 100-business simulation (1405/09/10).
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  mergeAllowedTeamTodos,
  mergeAllowedTeamDocument,
  allowedTeamDocumentPatch,
  teamCanReadCollection,
  teamWritableCollections,
} = require('../utils/teamTodoMerge');

const FORM = { id: 1, name: 'اطلاعات مشتری', fields: [{ id: 'loc', label: 'لوکیشن', type: 'location', required: true }] };
const DEFAULT = ['todolist', 'todo_view_assigned', 'todo_complete_own', 'todo_report_own', 'todo_view_self_report', 'todo_create_self'];
const grant = (permissions) => ({ email: 's1@x.test', userId: 'u-s1', staffId: '1', permissions });
const base = () => ({
  staff: [{ id: 1, email: 's1@x.test' }, { id: 2, email: 's2@x.test' }],
  todos: [
    { id: 1, title: 'کار مدیر', assignee_id: 1, assignee_email: 's1@x.test', visibility: 'assignee', created_by: 'owner', form: FORM, form_values: {}, scheduled_date: '۱۴۰۵/۰۹/۱۵' },
    { id: 2, title: 'کار خودش', assignee_id: 1, assignee_email: 's1@x.test', visibility: 'assignee', created_by: 'u-s1' },
    { id: 3, title: 'کار همکار', assignee_id: 2, visibility: 'assignee' },
  ],
});

test('assigned staff can fill the form and edit title/date, but not reassign', () => {
  const prev = base();
  const next = mergeAllowedTeamTodos(prev, { todos: [{ ...prev.todos[0], title: 'عنوان جدید', scheduled_date: '۱۴۰۵/۱۲/۲۹', form_values: { loc: 'تالار' }, assignee_id: 2, visibility: 'team' }] }, grant(DEFAULT), 'edit');
  const t = next.todos.find(x => x.id === 1);
  assert.equal(t.title, 'عنوان جدید');
  assert.equal(t.scheduled_date, '۱۴۰۵/۱۲/۲۹');
  assert.equal(t.form_values.loc, 'تالار');
  assert.equal(t.assignee_id, 1);
  assert.equal(t.visibility, 'assignee');
});

test('staff cannot delete a task the manager assigned, only one they made', () => {
  const prev = base();
  const a = mergeAllowedTeamTodos(prev, { todos: prev.todos, _deletedTodoIds: ['1'] }, grant(DEFAULT), 'delete');
  assert.ok(a.todos.some(x => x.id === 1));
  const b = mergeAllowedTeamTodos(prev, { todos: prev.todos, _deletedTodoIds: ['2'] }, grant(DEFAULT), 'delete');
  assert.ok(!b.todos.some(x => x.id === 2));
  const c = mergeAllowedTeamTodos(prev, { todos: prev.todos, _deletedTodoIds: ['1'] }, grant(['todolist', 'todo_view_assigned', 'todo_edit_manager']), 'delete');
  assert.ok(c.todos.some(x => x.id === 1), '«ویرایش کار مدیر» is not «حذف کار»');
});

test('ticking needs «تیک‌زدن کارهای خودش»; the operation name grants nothing', () => {
  const prev = base();
  const viewOnly = mergeAllowedTeamTodos(prev, { todos: [{ ...prev.todos[0], done: true }] }, grant(['todolist', 'todo_view_assigned']), 'complete');
  assert.ok(!viewOnly.todos.find(x => x.id === 1).done);
  const noTodos = mergeAllowedTeamTodos(prev, { todos: [{ ...prev.todos[0], done: true }] }, grant(['sessions']), 'complete');
  assert.ok(!noTodos.todos.find(x => x.id === 1).done);
  const ok = mergeAllowedTeamTodos(prev, { todos: [{ ...prev.todos[0], done: true }] }, grant(DEFAULT), 'complete');
  assert.equal(ok.todos.find(x => x.id === 1).done, true);
});

test('«ساخت کار برای دیگران» can create a task for an active colleague', () => {
  const prev = base();
  const newTodo = { id: 50, title: 'برای همکار', assignee_id: 2, visibility: 'assignee', created_by: 'owner' };
  const denied = mergeAllowedTeamTodos(prev, { todos: [...prev.todos, newTodo] }, grant(DEFAULT), 'create');
  assert.ok(!denied.todos.some(x => x.id === 50));
  const allowed = mergeAllowedTeamTodos(prev, { todos: [...prev.todos, newTodo] }, grant([...DEFAULT, 'todo_create_others']), 'create');
  const t = allowed.todos.find(x => x.id === 50);
  assert.ok(t);
  assert.equal(t.created_by, 'u-s1', 'the server records the real creator');
  const ghost = mergeAllowedTeamTodos(prev, { todos: [...prev.todos, { ...newTodo, id: 51, assignee_id: 99 }] }, grant([...DEFAULT, 'todo_create_others']), 'create');
  assert.ok(!ghost.todos.some(x => x.id === 51), 'not for an unknown staff id');
});

test('view permissions never grant writing money rows or deleting customers', () => {
  assert.deepEqual(teamWritableCollections(['customerlist']), []);
  assert.ok(!teamWritableCollections(['sessions']).includes('payments'));
  const patch = allowedTeamDocumentPatch({
    collections: { payments: { upsert: [{ id: 9, amount: 1 }] }, students: { upsert: [{ id: 1, name: 'x' }], delete: ['40'] } },
    scalars: { _deletedItems: { students: { 40: 't' }, expenses: { 2: 't' } } },
  }, grant(['sessions']));
  assert.equal(patch.collections.payments, undefined);
  assert.deepEqual(patch.collections.students.delete, []);
  assert.equal(patch.scalars._deletedItems, undefined);
});

test('a teammate cannot replace the owner tombstones or delete other collections', () => {
  const prev = { ...base(), students: [{ id: 1 }], payments: [{ id: 1 }], _deletedItems: { expenses: { 7: 'old' } } };
  const merged = mergeAllowedTeamDocument(prev, {
    todos: prev.todos, students: prev.students, payments: [],
    _deletedItems: { payments: { 1: 'now' }, expenses: { 2: 'now' } },
  }, grant(['payments']));
  assert.deepEqual(merged._deletedItems.expenses, { 7: 'old' });
  assert.ok(!merged.payments.some(p => p.id === 1));
});

test('read map: todo-only staff see no customers or finance', () => {
  for (const key of ['students', 'payments', 'packages', 'expenses', 'wallet_tx', 'purchases', 'financial_accounts']) {
    assert.equal(teamCanReadCollection(DEFAULT, key), false, key);
  }
  assert.equal(teamCanReadCollection(['customerlist'], 'students'), true);
  assert.equal(teamCanReadCollection(['customerlist'], 'payments'), false);
  assert.equal(teamCanReadCollection(['payments'], 'payments'), true);
  assert.equal(teamCanReadCollection(['payments'], 'expenses'), false);
  assert.equal(teamCanReadCollection(['dashboard'], 'expenses'), true);
});
