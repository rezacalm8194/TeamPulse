const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.resolve(__dirname, '../../app-todos.js'), 'utf8').replace(/\r\n/g, '\n');
const block = source.slice(source.indexOf('function _currentOverdueTodos('), source.indexOf('function _todoRemainsOpenToday('));

function setup(todos, { staffId = 'all', canEdit = () => true } = {}) {
  const sb = {
    _db: { todos }, _todoStaffFilter: { staffId }, modal: '', toast: '', confirm: true,
    _todosInit() {}, _jalaliToday: () => 10, _todayJalaliStr: () => 'd10', escapeHtml: String, fa: String,
    DateService: { disp: String }, _todoScheduledDate: t => t.date_jalali, _todoAssigneeLabel: () => 'x',
    _todoIsOverdue: t => !t.done && !t.archived && !!t.date_jalali && Number(t.date_jalali.slice(1)) < 10,
    _todoCanView: t => !t.hidden, _todoCanEdit: canEdit, _todoCanComplete: () => true,
    _todoIsMineScope: t => !t.assignee_id, _isTodoRecurring: t => t.repeat === 'daily',
    _createTodoOccurrenceRecord(t, status) { sb._db.todos.push({ id: 'rec' + t.id, status, archived: true, date_jalali: t.date_jalali }); },
    _advanceRecurringTodoOccurrence(t) { t.date_jalali = 'd10'; },
    _deleteTodoOccurrenceOnly(t) { sb._db.todos = sb._db.todos.filter(x => x !== t); },
    openModal(title, html) { sb.modal = html; }, closeModal() {}, renderTodoList() {}, _save() { sb.saved = true; }, _syncToServer() {},
    showToast(text) { sb.toast = text; }, tpConfirm: async () => sb.confirm, _gcal: { onTodoStateChanged() {} },
  };
  vm.createContext(sb);
  vm.runInContext(block, sb);
  return sb;
}
const rows = () => [
  { id: 1, title: 'mine', date_jalali: 'd3', repeat: 'none' },
  { id: 2, title: 'hasti-daily', assignee_id: 7, date_jalali: 'd3', repeat: 'daily' },
  { id: 3, title: 'hasti-once', assignee_id: 7, date_jalali: 'd4', repeat: 'none' },
  { id: 4, title: 'amir', assignee_id: 8, date_jalali: 'd4', repeat: 'none' },
  { id: 5, title: 'hidden', assignee_id: 7, date_jalali: 'd4', hidden: true },
  { id: 6, title: 'today', assignee_id: 7, date_jalali: 'd10' },
];
const by = (sb, id) => sb._db.todos.find(t => t.id === id);

test('own list no longer touches staff tasks', async () => {
  const sb = setup(rows());
  sb._openResolveAllOverdueTodos();
  await sb._resolveAllOverdueTodos('delete_occurrence');
  assert.equal(by(sb, 1), undefined);
  assert.equal(sb._db.todos.length, 5);
});

test('moving a person\'s overdue tasks to today keeps the series and touches nobody else', async () => {
  const sb = setup(rows(), { staffId: '7' });
  sb._openResolveAllOverdueTodos('staff');
  assert.match(sb.modal, /hasti-daily/);
  assert.doesNotMatch(sb.modal, /amir|hidden|mine|حذف همه|همه انجام شد/);
  await sb._resolveAllOverdueTodos('move_today');
  assert.deepEqual([by(sb, 2).date_jalali, by(sb, 2).repeat, by(sb, 'rec2').status], ['d10', 'daily', 'skipped']);
  assert.equal(by(sb, 3).date_jalali, 'd10');
  assert.ok(by(sb, 3).updated_at);
  assert.deepEqual([by(sb, 1).date_jalali, by(sb, 4).date_jalali, by(sb, 5).date_jalali], ['d3', 'd4', 'd4']);
});

test('skip archives one-off tasks but never a recurring one', async () => {
  const sb = setup(rows(), { staffId: '7' });
  sb._openResolveAllOverdueTodos('staff');
  await sb._resolveAllOverdueTodos('skip');
  assert.deepEqual([by(sb, 3).status, by(sb, 3).archived], ['skipped', true]);
  assert.ok(!by(sb, 2).archived);
});

test('declining or lacking permission changes nothing', async () => {
  const sb = setup(rows(), { staffId: '7' });
  sb.confirm = false;
  sb._openResolveAllOverdueTodos('staff');
  await sb._resolveAllOverdueTodos('skip');
  assert.equal(sb.saved, undefined);
  const guest = setup(rows(), { staffId: '7', canEdit: () => false });
  guest._openResolveAllOverdueTodos('staff');
  await guest._resolveAllOverdueTodos('skip');
  assert.equal(guest.saved, undefined);
  assert.match(guest.toast, /دسترسی/);
});
