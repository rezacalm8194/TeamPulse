// ۱۴۰۵/۱۰/۰۲: اگر گوشی برنامه را ببندد، پیش‌نویس «کار جدید» فرم، توضیحات و ریزکارها را هم نگه می‌دارد.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.resolve(__dirname, '../../app-todos.js'), 'utf8').replace(/\r\n/g, '\n');
const code = src.slice(src.indexOf('const _TODO_NEW_DRAFT_FIELDS'), src.indexOf('function _restoreNewTodoDraft('));

function capture(fields, window = {}, dataset = {}) {
  const ctx = vm.createContext({
    window, _openTodoDraft: { initialFields: { 'todo-date': 'today', 'todo-time': '', 'todo-duration': '30', 'todo-remind': '0' } },
    document: { getElementById: id => ({ dataset: dataset[id] || {} }) },
    _quickTodoStoreDom() {}, _todoFormReadDom: () => ({ values: { n: 'مینا' }, extra: [{ label: 'مدل', value: 'کوتاه' }] }),
  });
  vm.runInContext(code, ctx);
  return JSON.parse(JSON.stringify(ctx._captureNewTodoDraft({ 'todo-quick': '', 'todo-date': 'today', 'todo-time': '', 'todo-duration': '30', 'todo-remind': '0', ...fields })));
}

test('automatic defaults alone never create a draft', () => {
  assert.deepEqual(capture({ 'todo-remind': '30', 'todo-duration': '60' }, { _todoFormDraft: { form: { id: 1 } }, _tpQuickCat: 'clients' }), { fields: { 'todo-quick': '' } });
});

test('what the person wrote in the form is kept, with only the changed fields', () => {
  const data = capture({ 'todo-note': 'یادداشت' }, { _tpFormTouched: true, _todoFormDraft: { form: { id: 1 } }, _quickTodoActive: 0, _todoSubtaskDraft: [{ text: 'یک' }] });
  assert.deepEqual(data.fields, { 'todo-quick': '', 'todo-note': 'یادداشت' });
  assert.equal(data.form.id, '1');
  assert.deepEqual(data.form.values, { n: 'مینا' });
  assert.deepEqual(data.form.extra, [{ label: 'مدل', value: 'کوتاه' }]);
  assert.equal(data.subtasks.length, 1);
});

test('a date read from the text is not frozen into the draft', () => {
  const data = capture({ 'todo-quick': 'جلسه فردا', 'todo-date': 'tomorrow' }, {}, { 'todo-date': { quickTodoDefault: 'today' } });
  assert.deepEqual(data, { fields: { 'todo-quick': 'جلسه فردا' } });
});
