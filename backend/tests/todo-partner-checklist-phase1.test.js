const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const todosSrc = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');

function extractSlice(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.ok(s >= 0, 'missing start marker: ' + startMarker);
  const e = src.indexOf(endMarker, s);
  assert.ok(e > s, 'missing end marker: ' + endMarker);
  return src.slice(s, e);
}

test('completion checklist defaults, form requirement, submission validation, and manager approval work end-to-end', () => {
  const reqFn = extractSlice(todosSrc, 'function _todoCompletionRequiresForm(', 'function _todoCompletePointerDown(');
  const ccSlice = extractSlice(todosSrc, 'const _TODO_DEFAULT_COMPLETION_CHECKLIST =', 'function _todoAddHistory(');

  const toasts = [];
  let completedReport = null;
  let closed = false;
  let rendered = false;
  let synced = false;
  const todo = {
    id: 501,
    title: 'خدمات عروس سارا',
    done: false,
    status: 'pending',
    requires_report: 'optional',
    requires_attachment: 'none',
    requires_approval: true,
    completion_checklist: [
      { id: 'c1', text: 'به‌موقع پیش مشتری حاضر شدم', required: true },
      { id: 'c2', text: 'باقیمانده تسویه شد', required: false },
    ],
  };

  let cbChecked = { c1: false, c2: true };
  let reportVal = 'همه چیز عالی بود';

  const ctx = {
    _db: { todos: [todo], todo_completion_checklist: null },
    _sbUser: { id: 'owner1', name: 'مدیر' },
    _isTeamGuest: () => false,
    _teamEmail: () => '',
    _todoAssigneeLabel: () => 'سپیده بازچی',
    _todoAddHistory: () => {},
    _save: () => {},
    _syncTodoDelta: () => { synced = true; },
    renderTodoList: () => { rendered = true; },
    closeModal: () => { closed = true; },
    openModal: () => {},
    showToast: (msg, type) => toasts.push({ msg, type }),
    escapeHtml: s => String(s ?? ''),
    _completeTodoWithReport: (t, report) => {
      t.done = true;
      t.status = t.requires_approval ? 'pending_approval' : 'completed';
      t.staff_report = report;
      completedReport = report;
    },
    document: {
      querySelectorAll: () => ['c1', 'c2'].map(id => ({
        getAttribute: () => id,
        checked: cbChecked[id],
      })),
      getElementById: id => {
        if (id === 'todo-completion-report') return { value: reportVal };
        if (id === 'todo-completion-file') return { files: [] };
        return null;
      },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(reqFn + '\n' + ccSlice, ctx);

  // 1. Default checklist has required items
  const defs = ctx._todoCompletionChecklistDefaults();
  assert.ok(defs.length >= 3);
  assert.ok(defs.some(d => d.required));

  // 2. Task with completion_checklist requires opening completion modal
  assert.equal(ctx._todoCompletionRequiresForm(todo), true);

  // 3. Missing required checklist item blocks submission
  ctx._submitTodoCompletionReport(501);
  assert.equal(todo.done, false);
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].type, 'error');

  // 4. Checking required item completes task and records structured answers
  cbChecked.c1 = true;
  ctx._submitTodoCompletionReport(501);
  assert.equal(closed, true);
  assert.equal(todo.done, true);
  assert.equal(todo.status, 'pending_approval');
  assert.equal(completedReport, 'همه چیز عالی بود');
  assert.equal(todo.completion_answers.length, 2);
  assert.equal(todo.completion_answers[0].checked, true);

  // 5. Summary HTML includes answers and report
  const summary = ctx._todoCompletionSummaryHtml(todo);
  assert.match(summary, /به‌موقع پیش مشتری حاضر شدم/);
  assert.match(summary, /همه چیز عالی بود/);

  // 6. Manager approval marks task completed
  ctx._approveTodoCompletion(501);
  assert.equal(todo.status, 'completed');
  assert.ok(todo.approved_at);
  assert.equal(rendered, true);
  assert.equal(synced, true);
});

test('colleague quick picker exposes team staff assignment, checklist toggle, and card badges', () => {
  assert.match(todosSrc, /function _tpQuickAssignStaff\(/);
  assert.match(todosSrc, /واگذاری به همکار تیم:/);
  assert.match(todosSrc, /سوالات پایان کار هنگام تیک زدن/);
  assert.match(todosSrc, /function _openCompletionChecklistEditor\(/);
  assert.match(todosSrc, /invited_names/);
});
