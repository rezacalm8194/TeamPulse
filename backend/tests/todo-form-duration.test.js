// ۱۴۰۵/۱۰/۰۲: مدت نوشته‌شده در فرم کار باید مدت خود کار (duration_min) و رویداد گوگل شود، نه پیش‌فرض ۳۰ دقیقه.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { buildEventBody } = require('../utils/teamGcalSync');

const root = path.resolve(__dirname, '../..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const todos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');
function fn(source, name) {
  const at = source.search(new RegExp(`(?:async\\s+)?function ${name}\\(`));
  assert.ok(at >= 0, name);
  let depth = 0;
  for (let i = source.indexOf(') {', at) + 2; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(at, i + 1);
  }
  throw Error(name);
}

const FORM = { id: 1, name: 'نوبت', fields: [
  { id: 'd', label: 'تاریخ', type: 'date' },
  { id: 's', label: 'ساعت شروع', type: 'time' },
  { id: 'e', label: 'ساعت پایان', type: 'time' },
  { id: 'm', label: 'مدت زمان انجام کار', type: 'text' },
] };

function load(form = FORM, values = {}) {
  const el = {};
  const input = (id, value) => (el[id] = { value, dataset: {} });
  const ff = form.fields.map(f => ({ value: values[f.id] || '', getAttribute: k => (k === 'data-ff' ? f.id : null) }));
  input('todo-duration', '30'); input('todo-time', values.s || ''); input('todo-quick', '');
  const c = vm.createContext({
    Date, window: { _todoFormDraft: { form }, _tpCatTouched: {} }, fa: v => String(v),
    document: { getElementById: id => el[id] || null, querySelectorAll: q => (/extra/.test(q) ? [] : ff) },
    _db: { todos: [] }, _updateTodoEndPreview() {},
  });
  for (const n of ['div', 'mod', 'enDigits', 'jalaliToGregorian', 'gregorianToJalali', '_jalaliParse', '_jalaliKey', '_formatJalali',
    '_addDays', '_jalaliDaysInMonth', '_addMonths', '_todoDurationMinutes', '_todoDurationLabel']) vm.runInContext(fn(app, n), c);
  vm.runInContext(todos.slice(todos.indexOf('const _QUICK_TODO_NEAR_MIN'), todos.indexOf('function openAddTodo(')), c);
  for (const n of ['_todoEndTime', '_todoFormReadDom', '_todoFormNormDate', '_todoFormNormTime', '_todoFormSchedule', '_tpHm',
    '_todoFormSyncDuration', '_todoFormWriteDuration', '_todoFormRepairDuration', '_tpQuickApplyOverrides']) vm.runInContext(fn(todos, n), c);
  c._todoFormDigits = c.enDigits;
  return { c, el, ff: Object.fromEntries(form.fields.map((f, i) => [f.id, ff[i]])) };
}

test('duration text is understood in the ways people write it', () => {
  const { c } = load();
  const cases = { 'یک ساعت': 60, '۱ ساعت': 60, '1': 60, 'یک': 60, 'دو': 120, '۶۰': 60, '۹۰ دقیقه': 90, 'نیم ساعت': 30, 'یک ساعت و نیم': 90,
    '۱ ساعت و نیم': 90, '۲ ساعت و ربع': 135, '۱٫۵ ساعت': 90, '1/5 ساعت': 90, '۱ ساعت و ۲۰ دقیقه': 80, '1:30': 90, '01:00': 60, '': 0, 'نامشخص': 0, '۳ ماه': 0 };
  for (const [text, min] of Object.entries(cases)) assert.equal(c._todoFormDurationValue(text, 'مدت'), min, text);
  assert.equal(c._todoFormDurationValue('6', 'مدت (ساعت)'), 360);
  assert.equal(c._todoFormDurationValue('5', 'مدت (دقیقه)'), 5);
});

test('only real duration and end labels count', () => {
  const { c } = load();
  for (const l of ['مدت', 'مدت زمان', 'مدت انجام', 'مدت زمان انجام کار', 'مدت (دقیقه)', 'مدت زمان (ساعت)', 'مدت به دقیقه', 'مدت‌زمان', 'مدّت', 'مدت زمان کار:', 'بازه زمانی انجام کار', 'بازده زمانی انجام کار', 'بازه‌ی زمانی', 'بازه زماني', 'طول کار', 'Duration (min)']) assert.equal(c._quickTodoScheduleFieldKind({ label: l }), 'duration', l);
  for (const l of ['ساعت پایان', 'زمان اتمام', 'ساعت پایان کار']) assert.equal(c._quickTodoScheduleFieldKind({ label: l }), 'end', l);
  for (const l of ['ساعت', 'ساعت شروع', 'مدت قرارداد', 'مدت گارانتی', 'زمان', 'زمان انجام کار', 'مدت زمان تحویل', 'بازه سنی', 'بازه قیمت', 'طول مو']) assert.equal(c._quickTodoScheduleFieldKind({ label: l }), '', l);
});

test('the form gives the duration directly or from its end time', () => {
  const { c } = load();
  assert.equal(c._todoFormDuration(FORM, { m: 'یک ساعت', e: '17:00' }, '14:00'), 60);
  assert.equal(c._todoFormDuration(FORM, { e: '15:30' }, '14:00'), 90);
  assert.equal(c._todoFormDuration(FORM, { e: '02:00' }, '23:00'), 180);
  assert.equal(c._todoFormDuration(FORM, { e: '12:00' }, '16:00'), 0);
  assert.equal(c._todoFormDuration(FORM, {}, '14:00'), 0);
  const timeForm = { fields: [{ id: 'm', label: 'مدت', type: 'time' }, { id: 's', label: 'ساعت', type: 'time' }] };
  assert.equal(c._todoFormSchedule(timeForm, { m: '01:00', s: '14:00' }).time, '14:00');
});

test('single task: the form and the duration box follow each other', () => {
  const { c, el, ff } = load(FORM, { s: '14:00', m: 'یک ساعت' });
  c._todoFormSyncDuration('duration');
  assert.equal(el['todo-duration'].value, '60');
  el['todo-duration'].value = '45';
  c._todoFormSyncDuration('start');
  assert.equal(el['todo-duration'].value, '45');
  c._todoFormWriteDuration();
  assert.equal(c._todoFormDurationValue(ff.m.value, 'مدت'), 45);
});

test('an older task left at 30 minutes is repaired on edit; a chosen duration is kept', () => {
  let x = load(FORM, { s: '14:00', m: 'یک ساعت' });
  x.c._todoFormRepairDuration({ duration_min: 30 });
  assert.equal(x.el['todo-duration'].value, '60');
  x = load(FORM, { s: '14:00', m: 'یک ساعت' });
  x.el['todo-duration'].value = '45';
  x.c._todoFormRepairDuration({ duration_min: 45 });
  assert.equal(x.el['todo-duration'].value, '45');
});

test('quick text with a form: the saved task and the Google event last one hour', () => {
  const save = todos.slice(todos.indexOf('    const perForms = _quickTodoFormsForSave(quickItems);'), todos.indexOf('    const anyRemind = quickItems.some'));
  const { c } = load();
  c.forms = [{ form: FORM, form_values: { d: '1405/10/27', s: '14:00', m: 'یک ساعت' } }];
  const run = item => {
    c.quickItems = [item];
    vm.runInContext(`{ const _quickTodoFormsForSave = () => forms; ${save} }`, c);
    return c.quickItems[0];
  };
  const item = run({ title: 'مشتری', time: '', durationMin: 0 });
  assert.equal(item.durationMin, 60);
  const body = buildEventBody({ title: item.title, date_jalali: item.dateJalali, time: item.time, duration_min: item.durationMin }, 'Asia/Dubai');
  assert.equal(body.start.dateTime, '2027-01-17T14:00:00');
  assert.equal(body.end.dateTime, '2027-01-17T15:00:00');
  // مدتی که کاربر در «جزئیات» همان خط گذاشته مقدم است
  assert.equal(run({ title: 'مشتری', time: '14:00', durationMin: 45, durationManual: true }).durationMin, 45);
});

test('«بازه زمانی انجام کار» (گزارش هستی): 60, a unit or a clock range all give the task its duration', () => {
  const { c } = load();
  for (const label of ['بازه زمانی انجام کار', 'بازده زمانی انجام کار']) {
    const form = { fields: [{ id: 'm', label, type: 'text' }] };
    for (const v of ['60', '۶۰', '۶۰ دقیقه', 'یک ساعت', '14 تا 15', '۱۴:۰۰ تا ۱۵:۰۰']) assert.equal(c._todoFormDuration(form, { m: v }, '14:00'), 60, v);
  }
  assert.equal(c._todoFormDurationValue('۱ تا ۲ ساعت', 'مدت'), 120);
});

test('«زمان انجام کار» counts only when the value is clearly a length, not a clock time', () => {
  const { c } = load();
  const form = { fields: [{ id: 'm', label: 'زمان انجام کار', type: 'text' }] };
  assert.equal(c._todoFormDuration(form, { m: '۶۰ دقیقه' }, '14:00'), 60);
  assert.equal(c._todoFormDuration(form, { m: '۶۰' }, '14:00'), 60);
  for (const v of ['14', '14:00', 'ساعت 14', 'عصر']) assert.equal(c._todoFormDuration(form, { m: v }, '14:00'), 0, v);
});

test('the manager\'s choice in the form editor beats the field name, for any name', () => {
  const { c } = load();
  const form = { fields: [{ id: 'a', label: 'مدت انجام', type: 'text', is_duration: false }, { id: 'b', label: 'تایم', type: 'text', is_duration: true }] };
  assert.equal(c._todoFormDuration(form, { a: '30', b: '60' }, '14:00'), 60);
  assert.equal(c._todoFormDuration(form, { a: '30' }, '14:00'), 0);
  const auto = { fields: [{ id: 'a', label: 'مدت انجام', type: 'text' }, { id: 'b', label: 'مدت قرارداد', type: 'number', is_duration: true }] };
  assert.equal(c._todoFormDuration(auto, { a: '30', b: '90' }, '14:00'), 90);
  assert.equal(c._todoFormMaybeDuration({ label: 'زمان انجام کار', type: 'text', is_duration: false }), false);
});

test('the choice is kept in the form copy of each task and reaches older tasks on edit', () => {
  const c = vm.createContext({ TODO_FORM_TYPES: { text: 1 }, _todoFormById: () => ({ fields: [{ id: 'b', is_duration: true }, { id: 'x' }] }) });
  vm.runInContext(fn(app, '_todoFormSnapshot') + fn(todos, '_todoFormAdoptDuration'), c);
  const snap = c._todoFormSnapshot({ id: 1, fields: [{ id: 'b', label: 'تایم', type: 'text', is_duration: true }, { id: 'x', label: 'نام', type: 'text' }] });
  assert.equal(snap.fields[0].is_duration, true);
  assert.equal('is_duration' in snap.fields[1], false);
  const old = c._todoFormAdoptDuration({ id: 1, fields: [{ id: 'b', label: 'تایم' }, { id: 'x', label: 'نام' }] });
  assert.equal(old.fields[0].is_duration, true);
  assert.equal('is_duration' in old.fields[1], false);
});

test('spoken Persian, English units and «تایم» are understood; prices and ages are not', () => {
  const { c } = load();
  const cases = { 'یه ساعت': 60, 'یه ساعت و نیم': 90, 'ساعت و نیم': 90, '60 min': 60, '60min': 60, '۶۰ min': 60, '1 hour': 60, '2 hours': 120, '1.5 h': 90, '90 minutes': 90, '۶۰ دقه': 60, '60 د': 60, 'سه ربع': 45, 'یک ربع ساعت': 15, '3 ماه': 0, '2 دست': 0 };
  for (const [text, min] of Object.entries(cases)) assert.equal(c._todoFormDurationValue(text, 'مدت'), min, text);
  const f = label => ({ label, type: 'text' });
  for (const l of ['تایم', 'تایم کار', 'زمان', 'بازه انجام کار', 'Work time', 'زمان (دقیقه)']) assert.equal(c._todoFormFieldMinutes(f(l), '60'), 60, l);
  for (const l of ['بازه قیمت', 'بازه سنی', 'زمان تحویل', 'نام', 'تعداد']) assert.equal(c._todoFormFieldMinutes(f(l), '60'), 0, l);
  assert.equal(c._todoFormFieldMinutes(f('تایم'), '14'), 0);
  assert.equal(c._todoFormFieldMinutes(f('تایم'), 'ساعت 14'), 0);
});

// ۱۴۰۵/۱۰/۰۴ (عکس هستی): «Test 5» + کادر ساعت ۰۰:۵۰ + «مدت (دقیقه)» ۶۰ ← در گوگل نیم‌ساعته می‌شد
test('the duration box counts when the time is not in the text: time box, free slot or form time', () => {
  const { c, el } = load();
  el['todo-duration'].value = '60';
  c._quickTodoScheduleDefault = kind => (kind === 'time' ? '00:50' : '');
  const [boxed] = c._tpQuickApplyOverrides([{ title: 'Test 5', time: '', durationMin: 0 }], false);
  assert.deepEqual([boxed.time, boxed.durationMin], ['00:50', 60]);
  const body = buildEventBody({ title: 'Test 5', date_jalali: '1405/10/09', time: boxed.time, duration_min: boxed.durationMin }, 'Asia/Dubai');
  assert.equal(body.start.dateTime, '2026-12-30T00:50:00');
  assert.equal(body.end.dateTime, '2026-12-30T01:50:00');
  const [ranged] = c._tpQuickApplyOverrides([{ title: 'جلسه', time: '14:00', durationMin: 120 }], false);
  assert.equal(ranged.durationMin, 120);
  c.window._tpQuickPick = { time: '15:00', date: '1405/10/09' };
  assert.equal(c._mergeQuickTodoExtras({ title: 'x', time: '', durationMin: 0, qIndex: 0 }).durationMin, 60);
  const save = todos.slice(todos.indexOf('    const perForms = _quickTodoFormsForSave(quickItems);'), todos.indexOf('    const anyRemind = quickItems.some'));
  c.forms = [{ form: FORM, form_values: { s: '14:00' } }];
  c.quickItems = [{ title: 'x', time: '', durationMin: 0 }];
  vm.runInContext(`{ const _quickTodoFormsForSave = () => forms; ${save} }`, c);
  assert.equal(c.quickItems[0].durationMin, 60);
});

test('duration row: text, box and form agree, and the last choice of the user wins', () => {
  const { c, el } = load();
  const opts = { todayJalali: '۱۴۰۵/۱۰/۰۴', dateJalali: '۱۴۰۵/۱۰/۰۴', durationMin: 30 };
  el['todo-time'].value = '10:00';
  const [spoken] = c._parseQuickTodos('تماس با علی ۶۰ دقیقه', opts);
  assert.equal(spoken.durationText, 60);
  assert.equal(c._tpQuickApplyOverrides([spoken], false)[0].durationMin, 60); // ساعت از کادر، مدت از متن
  const ranged = c._parseQuickTodos('جلسه ساعت ۱۴ تا ۱۶', opts);
  c._quickTodoShowDuration(c._tpQuickApplyOverrides(ranged, false));
  assert.equal(el['todo-duration'].value, '120'); // کادر همان را نشان می‌دهد
  assert.equal(c._quickTodoBoxMinutes(), 30); // پیش‌فرض خود کادر گم نشده
  c._quickTodoShowDuration([]);
  assert.equal(el['todo-duration'].value, '30');
  c._quickTodoShowDuration(c._tpQuickApplyOverrides(ranged, false));
  Object.assign(el['todo-duration'], { value: '90' });
  Object.assign(el['todo-duration'].dataset, { quickTodoManual: '1' });
  delete el['todo-duration'].dataset.quickTodoDefault;
  const [picked] = c._tpQuickApplyOverrides(ranged, false);
  assert.deepEqual([picked.durationMin, picked.durationManual], [90, true]);
  c._quickTodoShowDuration(c._tpQuickApplyOverrides(c._parseQuickTodos('جلسه ساعت ۱۴ تا ۱۷', opts), false));
  assert.equal(c._tpQuickApplyOverrides(c._parseQuickTodos('جلسه ساعت ۱۴ تا ۱۷', opts), false)[0].durationMin, 180); // متن تازه‌تر
});

test('the duration box appears once per window, beside date and time', () => {
  assert.equal((todos.match(/id="todo-duration"/g) || []).length, 1);
  assert.equal((todos.match(/\$\{_todoDurationRowHtml\(/g) || []).length, 2);
});
