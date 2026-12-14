// فرم کار: required-field warnings, the evening-before push, Google Calendar text.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { computePushDueIndex, todoFormMissing, todoFormWarningMs } = require('../utils/pushDueIndex');

const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8');
const todos = fs.readFileSync(path.join(__dirname, '../../app-todos.js'), 'utf8');
const reminders = fs.readFileSync(path.join(__dirname, '../routes/reminders.js'), 'utf8');

const FORM = {
  id: 1, name: 'شینیون',
  fields: [
    { id: 'loc', label: 'لوکیشن', type: 'location', required: true },
    { id: 'name', label: 'نام و نام خانوادگی', type: 'text', required: true },
    { id: 'room', label: 'شماره اتاق', type: 'text', required: true },
    { id: 'count', label: 'تعداد', type: 'number', required: false },
    { id: 'tel', label: 'شماره تماس', type: 'phone', required: true },
  ],
};
const filled = { loc: 'تالار پارسیان', name: 'سارا رضایی', room: '۱۲', tel: '۰۹۱۲۱۲۳۴۵۶۷' };

// ── server ───────────────────────────────────────────────────────────────────
test('missing = empty required fields only', () => {
  assert.deepEqual(todoFormMissing({ form: FORM, form_values: { loc: 'x', name: ' ' } }), ['نام و نام خانوادگی', 'شماره اتاق', 'شماره تماس']);
  assert.deepEqual(todoFormMissing({ form: FORM, form_values: filled }), []);
  assert.deepEqual(todoFormMissing({ title: 'no form' }), []);
});

test('the warning fires at 20:00 Iran time the evening before', () => {
  // 1405/09/10 = 2026-12-01 → 2026-11-30 20:00 Tehran = 16:30 UTC
  assert.equal(new Date(todoFormWarningMs('۱۴۰۵/۰۹/۱۰')).toISOString(), '2026-11-30T16:30:00.000Z');
});

test('push index: one todo-form item for an incomplete todo, none otherwise', () => {
  const now = new Date('2026-11-29T08:00:00Z');
  const base = { title: 'شینیون عروس', scheduled_date: '۱۴۰۵/۰۹/۱۰', form: FORM };
  const data = {
    todos: [
      { ...base, id: 1, form_values: { loc: 'تالار' } },
      { ...base, id: 2, form_values: filled },
      { ...base, id: 3, form_values: {}, done: true },
      { ...base, id: 4, form_values: {}, archived: true },
      { id: 5, title: 'بدون فرم', scheduled_date: '۱۴۰۵/۰۹/۱۰' },
    ],
  };
  const { items } = computePushDueIndex('acc', data, now, new Set());
  const formItems = items.filter(i => i.kind === 'todo-form');
  assert.equal(formItems.length, 1);
  assert.equal(formItems[0].deliveryKey, 'todo-form:acc:1:۱۴۰۵/۰۹/۱۰');
  assert.equal(new Date(formItems[0].dueMs).toISOString(), '2026-11-30T16:30:00.000Z');
  assert.deepEqual(formItems[0].payload.missing, ['نام و نام خانوادگی', 'شماره اتاق', 'شماره تماس']);
  // already delivered → not again
  const again = computePushDueIndex('acc', data, now, new Set(['todo-form:acc:1:۱۴۰۵/۰۹/۱۰']));
  assert.equal(again.items.filter(i => i.kind === 'todo-form').length, 0);
  // the evening passed long ago → no late push
  const late = computePushDueIndex('acc', data, new Date('2026-12-01T06:00:00Z'), new Set());
  assert.equal(late.items.filter(i => i.kind === 'todo-form').length, 0);
});

test('the cron knows how to deliver todo-form', () => {
  assert.match(reminders, /kind === 'todo-form'/);
  assert.match(reminders, /اطلاعات کار فردا کامل نیست/);
});

// ── client helpers (executed from app.js) ───────────────────────────────────
function fn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  return src.slice(start, src.indexOf('\n}', start) + 2);
}
const TODAY = '۱۴۰۵/۰۹/۰۸';
function client() {
  const ctx = {
    Intl, Date, JSON, Math, String, Number, Array, Object, RegExp, encodeURIComponent,
    _db: { todos: [] }, fa: x => String(x),
    escapeHtml: s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    _todayJalaliStr: () => TODAY,
  };
  vm.createContext(ctx);
  const start = app.indexOf('// ── Todo forms (فرم کار): data helpers');
  const end = app.indexOf('\n}', app.indexOf('function _todoFormViewHtml(')) + 2;
  const names = ['div', 'mod', 'gregorianToJalali', 'jalaliToGregorian', '_jalaliParse', '_jalaliKey', '_formatJalali',
    '_jalaliToday', '_todoScheduledDate', '_addDays', '_jalaliDaysInMonth', '_isJalaliLeap'];
  const extra = names.filter(n => app.includes(`function ${n}(`)).map(n => fn(app, n)).join('\n');
  const gStart = app.indexOf('const _GCAL_LINK_LINE');
  const gEnd = app.indexOf('\n}', app.indexOf('function _gcalCleanNote(')) + 2;
  vm.runInContext(extra + '\n' + app.slice(start, end).replace('const TODO_FORM_TYPES', 'var TODO_FORM_TYPES') + '\n' +
    app.slice(gStart, gEnd).replace(/^const /gm, 'var '), ctx);
  return ctx;
}

test('badge shows from the day before, only while required info is missing', () => {
  const c = client();
  const t = (date, values = {}, over = {}) => ({ id: 1, title: 'x', scheduled_date: date, form: FORM, form_values: values, ...over });
  assert.equal(c._todoFormNeedsWarning(t('۱۴۰۵/۰۹/۰۹')), true, 'tomorrow');
  assert.equal(c._todoFormNeedsWarning(t(TODAY)), true, 'today');
  assert.equal(c._todoFormNeedsWarning(t('۱۴۰۵/۰۹/۰۲')), true, 'overdue');
  assert.equal(c._todoFormNeedsWarning(t('۱۴۰۵/۰۹/۱۰')), false, 'two days ahead');
  assert.equal(c._todoFormNeedsWarning(t('۱۴۰۵/۰۹/۰۹', filled)), false, 'complete');
  assert.equal(c._todoFormNeedsWarning(t('۱۴۰۵/۰۹/۰۹', {}, { done: true })), false, 'done');
  assert.match(c._todoFormBadgeHtml(t('۱۴۰۵/۰۹/۰۹', { loc: 'a', name: 'b' })), /اطلاعات ناقص: شماره اتاق، شماره تماس/);
  assert.match(c._todoFormBadgeHtml(t('۱۴۰۵/۰۹/۰۹')), /و 2 مورد دیگر/);
});

test('a todo keeps its own copy of the form', () => {
  const c = client();
  c._db.todo_forms_cfg = { forms: [JSON.parse(JSON.stringify(FORM))], default_id: 1, next_id: 2 };
  const snap = c._todoFormSnapshot(c._todoFormById(1));
  c._db.todo_forms_cfg.forms[0].fields.push({ id: 'new', label: 'جدید', type: 'text', required: true });
  assert.equal(snap.fields.length, 5);
  assert.equal(c._todoFormById(1).fields.length, 6);
});

test('form text for Google Calendar, and it never comes back into the note', () => {
  const c = client();
  const t = { form: FORM, form_values: filled, form_extra: [{ label: 'رنگ', value: 'قهوه‌ای' }] };
  const lines = [...c._todoFormLines(t)]; // copy out of the vm realm
  assert.deepEqual(lines, ['لوکیشن: تالار پارسیان', 'نام و نام خانوادگی: سارا رضایی', 'شماره اتاق: ۱۲', 'شماره تماس: ۰۹۱۲۱۲۳۴۵۶۷', 'رنگ: قهوه‌ای']);
  assert.equal(c._todoFormLocation(t), 'تالار پارسیان');
  const description = 'یادداشت\n\n' + c._GCAL_FORM_MARK + '\n' + lines.join('\n') + '\n\nGoogle Calendar: https://calendar.google.com/e/1';
  assert.equal(c._gcalCleanNote(description), 'یادداشت');
  assert.equal(c._todoFormTelHref('۰۹۱۲ ۱۲۳ ۴۵۶۷'), 'tel:09121234567');
  assert.match(c._todoFormMapHref('تالار پارسیان'), /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
});

test('form is wired into the todo modal, save, rows, details and settings', () => {
  assert.match(todos, /\$\{_todoFormBlockHtml\(null\)\}/);
  assert.match(todos, /\$\{_todoFormBlockHtml\(t\)\}/);
  assert.match(todos, /_todoFormApply\(newTodo, _todoFormCollect\(\)\)/);
  assert.match(todos, /_todoFormApply\(t, _todoFormCollect\(\)\)/);
  assert.equal((todos.match(/_todoFormBadgeHtml\(t\)/g) || []).length, 3);
  assert.match(todos, /_todoFormViewHtml\(t\)/);
  assert.match(app, /id="settings-todo-forms"/);
  assert.match(app, /'_openTodoFormsManager'/);
  assert.match(app, /body\.location = place/);
});
