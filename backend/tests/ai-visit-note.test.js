// بعد از تماس چه شد: بررسی پاسخ مدل و حساب تاریخ در خود برنامه
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseTodoReply, parseVisitReply, readVisitRequest } = require('../utils/aiVisitNote');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const code = expected => error => error.code === expected;
const TEXT = 'دیروز زنگ زدم. قیمت ۲,۵۰۰,۰۰۰ را پرسید. شنبه صبح زنگ بزنم و نمونه‌کار بفرستم';
const parse = value => parseVisitReply(typeof value === 'string' ? value : JSON.stringify(value), { text: TEXT });

test('a faithful draft passes and keeps the words used for time', () => {
  const draft = parse({ title: 'پرسش قیمت', note: 'قیمت 2500000 را پرسید\nنمونه‌کار خواست', visit_when: 'دیروز',
    tasks: [{ title: 'تماس', when: 'شنبه صبح' }, { title: 'ارسال نمونه‌کار', when: '' }] });
  assert.equal(draft.note, 'قیمت 2500000 را پرسید\nنمونه‌کار خواست');
  assert.equal(draft.visit_when, 'دیروز');
  assert.deepEqual(draft.tasks, [{ title: 'تماس', when: 'شنبه صبح' }, { title: 'ارسال نمونه‌کار', when: '' }]);
  assert.equal(draft.new_numbers, false);
});

test('an invented time is dropped and an invented number is reported', () => {
  const draft = parse({ title: '', note: 'قیمت ۳ میلیون', visit_when: '1405/09/25', tasks: [{ title: 'تماس', when: 'دوشنبه ساعت ۹' }, { title: 'تماس' }, 5, null] });
  assert.equal(draft.visit_when, '');
  assert.deepEqual(draft.tasks, [{ title: 'تماس', when: '' }]);
  assert.equal(draft.new_numbers, true);
});

test('broken replies and empty text are refused', () => {
  for (const bad of ['', 'سلام', '{}', '[]', '{"title":"a","tasks":[]}']) assert.throws(() => parse(bad), code('ai_bad_answer'), bad);
  assert.throws(() => readVisitRequest(undefined), code('text_required'));
  assert.throws(() => readVisitRequest({ text: ' a ' }), code('text_required'));
  assert.equal(readVisitRequest({ text: 'ا'.repeat(9000) }).text.length, 2000);
});

test('a loose text becomes separate tasks; an empty list is a clear error', () => {
  const text = 'فردا ساعت ۱۰ به علی زنگ بزنم و فاکتور مینا را بفرستم';
  const out = parseTodoReply(JSON.stringify({ tasks: [{ title: 'تماس با علی', when: 'فردا ساعت 10' }, { title: 'ارسال فاکتور مینا', when: 'سه‌شنبه' }] }), { text });
  assert.deepEqual(out, { tasks: [{ title: 'تماس با علی', when: 'فردا ساعت 10' }, { title: 'ارسال فاکتور مینا', when: '' }], new_numbers: false });
  assert.throws(() => parseTodoReply('{"tasks":[]}', { text }), code('no_tasks'));
  assert.throws(() => parseTodoReply('نه', { text }), code('ai_bad_answer'));
});

function fn(source, name) {
  const at = source.search(new RegExp(`^function ${name}\\(`, 'm'));
  assert.ok(at >= 0, name);
  return source.slice(at, source.indexOf('\n}', at) + 2);
}

test('splitting is suggested only for a one-line text with several actions', () => {
  const todos = read('app-todos.js');
  const context = vm.createContext({});
  for (const name of ['enDigits']) vm.runInContext(fn(read('app.js'), name), context);
  vm.runInContext(todos.slice(todos.indexOf('const _QUICK_TODO_NEAR_MIN'), todos.indexOf('function openAddTodo(')), context);
  vm.runInContext(fn(todos, '_tpActionCount'), context);
  const many = ['فردا به علی زنگ بزنم بعد فاکتور مینا رو بفرستم و شنبه برم بانک', 'به علی زنگ بزنم فاکتور مینا را بفرستم',
    'تماس با علی، ارسال فاکتور مینا', 'فردا ساعت ۱۰ جلسه با رضا و شنبه پیگیری واریز مینا', 'به رضا زنگ بزن و قرارداد را بفرست'];
  const one = ['', 'جلسه با مشتری جدید', 'فردا ساعت ۱۰ جلسه با مشتری جدید درباره قیمت و قرارداد در دفتر', 'خرید: شیر، نان، تخم‌مرغ',
    'فردا برم نان بخرم', 'به علی و مینا زنگ بزنم', 'پیگیری ارسال نمونه برای مشتری جدید', 'به علی زنگ بزنم ببینم فاکتور رسیده یا نه',
    'تماس با علی\nارسال فاکتور مینا', 'جلسه با آقای رضایی از ۱۰ تا ۱۱ صبح شنبه و مرور گزارش'];
  for (const text of many) assert.ok(context._tpActionCount(text) >= 2, text);
  for (const text of one) assert.ok(context._tpActionCount(text) < 2, text);
});

test('the app turns spoken times into exact dates', () => {
  const app = read('app.js');
  const todos = read('app-todos.js');
  const context = vm.createContext({ Date, _db: { todos: [] } });
  for (const name of ['div', 'mod', 'enDigits', 'jalaliToGregorian', 'gregorianToJalali', '_jalaliParse', '_jalaliKey', '_formatJalali',
    '_addDays', '_jalaliDaysInMonth', '_addMonths']) vm.runInContext(fn(app, name), context);
  vm.runInContext(todos.slice(todos.indexOf('const _QUICK_TODO_NEAR_MIN'), todos.indexOf('function openAddTodo(')), context);
  vm.runInContext(fn(read('app-ai.js'), '_visitWhen'), context);
  // ۱۴۰۵/۰۹/۲۶ پنجشنبه است.
  vm.runInContext('_todayJalali = () => [1405, 9, 26]; _jalaliToday = () => 14050926;', context);
  const when = (phrase, past) => { const r = context._visitWhen(phrase, past); return [r.date ? context._jalaliKey(r.date) : 0, r.time]; };
  assert.deepEqual(when('شنبه صبح'), [14050928, '']);
  assert.deepEqual(when('فردا ساعت ۱۰'), [14050927, '10:00']);
  assert.deepEqual(when('فردا ۱۰ صبح'), [14050927, '10:00']);
  assert.deepEqual(when('پنج‌شنبه'), [14051003, '']);
  assert.deepEqual(when('امروز عصر'), [14050926, '']);
  assert.deepEqual(when('دو هفته دیگه'), [14051010, '']);
  assert.deepEqual(when('یک هفته دیگر'), [14051003, '']);
  assert.deepEqual(when('هفته بعد'), [14051003, '']);
  assert.deepEqual(when('ماه بعد'), [14051026, '']);
  assert.deepEqual(when('۳ ماه دیگه'), [14051226, '']);
  assert.deepEqual(when('۵ دی'), [14051005, '']);
  assert.deepEqual(when('بعداً'), [0, '']);
  assert.deepEqual(when(''), [0, '']);
  assert.deepEqual(when('دیروز', true), [14050925, '']);
  assert.deepEqual(when('شنبه', true), [14050921, '']);
});

test('nothing is saved before the user confirms', () => {
  const source = read('app-ai.js');
  const visit = source.slice(source.indexOf('let _visitAi'), source.indexOf('// ── عکس فاکتور ──'));
  const commit = fn(visit.replace('async function _visitCommitPlan', 'function _visitCommitPlan'), '_visitCommitPlan').slice('function _visitCommitPlan'.length);
  assert.ok(visit.includes(commit));
  const beforeSave = visit.slice(0, visit.indexOf('async function _visitAiSave')).replace(commit, '');
  assert.doesNotMatch(beforeSave, /sessions\.add|_db\.todos\.push|_commitNewTodos|_save\(/);
  assert.match(read('app.js'), /'openAiVisit'/);
});
