const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const todos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');

function fn(source, name) {
  const match = new RegExp(`(?:async\\s+)?function ${name}\\(`).exec(source);
  assert.ok(match, name);
  let depth = 0;
  for (let i = source.indexOf('{', match.index); i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(match.index, i + 1);
  }
  throw Error(name);
}

function load() {
  const context = vm.createContext({
    Date,
    _db: { todos: [] },
    _todoDurationMinutes(t) {
      const raw = typeof t === 'object' && t ? t.duration_min : t;
      const n = parseInt(raw || '0', 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    },
    _todoScheduledDate(t) {
      return t?.scheduled_date || t?.scheduledDate || t?.date_jalali || '';
    },
  });
  for (const name of [
    'div',
    'mod',
    'enDigits',
    'jalaliToGregorian',
    'gregorianToJalali',
    '_jalaliParse',
    '_jalaliKey',
    '_formatJalali',
    '_addDays',
    '_jalaliDaysInMonth',
    '_addMonths',
  ]) {
    vm.runInContext(fn(app, name), context);
  }
  const start = todos.indexOf('const _QUICK_TODO_NEAR_MIN');
  const end = todos.indexOf('function openAddTodo(');
  assert.ok(start >= 0 && end > start, 'quick todo parser block');
  vm.runInContext(todos.slice(start, end), context);
  return context;
}

const TODAY = '۱۴۰۵/۰۷/۰۵';

test('quick todo parser reads date, time and duration from each line', () => {
  const ctx = load();
  const items = ctx._parseQuickTodos(
    'فردا ۱۰ صبح تماس با فاطمه ۳۰ دقیقه\nامروز ۱۶ جلسه با مهدی ۱ ساعت',
    { todayJalali: TODAY, durationMin: 30, category: 'personal' }
  );
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'تماس با فاطمه');
  assert.equal(ctx._jalaliKey(items[0].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۰۶'));
  assert.equal(items[0].time, '10:00');
  assert.equal(items[0].durationMin, 30);
  assert.equal(items[0].category, 'clients');
  assert.equal(items[1].title, 'جلسه با مهدی');
  assert.equal(ctx._jalaliKey(items[1].dateJalali), ctx._jalaliKey(TODAY));
  assert.equal(items[1].time, '16:00');
  assert.equal(items[1].durationMin, 60);
});

test('quick todo parser splits one spoken line with two dates', () => {
  const ctx = load();
  const items = ctx._parseQuickTodos(
    'فردا ۱۰ صبح تماس با علی ۳۰ دقیقه امروز ۱۶ جلسه با مهدی ۱ ساعت',
    { todayJalali: TODAY }
  );
  assert.equal(items.length, 2);
  assert.match(items[0].title, /تماس با علی/);
  assert.match(items[1].title, /جلسه با مهدی/);
});

test('quick todo parser keeps customer names that contain یک', () => {
  const ctx = load();
  const items = ctx._parseQuickTodos('امروز ۱۰ صبح تماس با یکی از مشتریان', { todayJalali: TODAY });
  assert.equal(items.length, 1);
  assert.match(items[0].title, /یکی از مشتریان/);
});

test('schedule conflict helper flags overlap and nearby gaps', () => {
  const ctx = load();
  const a = { title: 'جلسه طلوع', dateJalali: TODAY, time: '10:30', durationMin: 60 };
  const b = { title: 'تماس', dateJalali: TODAY, time: '11:00', durationMin: 30 };
  const c = { title: 'نزدیک', dateJalali: TODAY, time: '11:40', durationMin: 30 };
  const overlap = ctx._quickTodoConflictAgainst(a, b, 15);
  const near = ctx._quickTodoConflictAgainst(b, c, 15);
  assert.equal(overlap.kind, 'overlap');
  assert.equal(near.kind, 'near');
  assert.equal(near.gap, 10);
});

test('quick todo parser understands weekday next week and add-command filler', () => {
  const ctx = load();
  const items = ctx._parseQuickTodos(
    'چهارشنبه هفته آینده جلسه با علی " رو اضافه کن',
    { todayJalali: TODAY }
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'جلسه با علی');
  assert.equal(ctx._jalaliKey(items[0].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۱۵'));
  const flipped = ctx._parseQuickTodos('هفته آینده چهارشنبه جلسه با علی', { todayJalali: TODAY });
  assert.equal(ctx._jalaliKey(flipped[0].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۱۵'));
  const thisWeek = ctx._parseQuickTodos('چهارشنبه جلسه با علی', { todayJalali: TODAY });
  assert.equal(ctx._jalaliKey(thisWeek[0].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۰۸'));
});

test('quick todo parser keeps time with the following date in one spoken sentence', () => {
  const ctx = load();
  const items = ctx._parseQuickTodos(
    'ساعت ۲ بعد از ظهر فردا جلسه با سپیده هفته بعد ساعت ۹ شب جلسه با مهدی',
    { todayJalali: TODAY }
  );
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'جلسه با سپیده');
  assert.equal(items[0].time, '14:00');
  assert.equal(ctx._jalaliKey(items[0].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۰۶'));
  assert.equal(items[1].title, 'جلسه با مهدی');
  assert.equal(items[1].time, '21:00');
  assert.equal(ctx._jalaliKey(items[1].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۱۲'));
});

test('quick todo parser splits relative days and treats afternoon hour 4 as 16:00', () => {
  const ctx = load();
  const items = ctx._parseQuickTodos(
    'فردا ساعت ۴ جلسه با سپیده هفته بعد پنجشنبه جلسه با علی ۲۰ روز دیگه جلسه با نادر',
    { todayJalali: TODAY }
  );
  assert.equal(items.length, 3);
  assert.equal(items[0].title, 'جلسه با سپیده');
  assert.equal(items[0].time, '16:00');
  assert.equal(ctx._jalaliKey(items[0].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۰۶'));
  assert.equal(items[1].title, 'جلسه با علی');
  assert.equal(items[1].time, '');
  assert.equal(ctx._jalaliKey(items[1].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۱۶'));
  assert.equal(items[2].title, 'جلسه با نادر');
  assert.equal(items[2].time, '');
  assert.equal(ctx._jalaliKey(items[2].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۲۵'));
});

test('quick todo parser shifts months and years then weekday', () => {
  const ctx = load();
  const items = ctx._parseQuickTodos(
    'دو ماه بعد ساعت ۳ جلسه با سپیده ۳ ماه بعد دوشنبه ساعت ۹ شب جلسه با علی یک سال بعد پنجشنبه جلسه با قادر ساعت ۱۰ شب',
    { todayJalali: TODAY }
  );
  const today = ctx._jalaliParse(TODAY);
  const plus2m = ctx._addMonths(today[0], today[1], today[2], 2);
  const plus3m = ctx._addMonths(today[0], today[1], today[2], 3);
  const plus1y = ctx._addMonths(today[0], today[1], today[2], 12);
  assert.equal(items.length, 3);
  assert.equal(items[0].title, 'جلسه با سپیده');
  assert.equal(items[0].time, '15:00');
  assert.equal(ctx._jalaliKey(items[0].dateJalali), ctx._jalaliKey(ctx._formatJalali(...plus2m)));
  assert.equal(items[1].title, 'جلسه با علی');
  assert.equal(items[1].time, '21:00');
  assert.equal(ctx._jalaliKey(items[1].dateJalali), ctx._jalaliKey(ctx._quickTodoNextWeekday(plus3m, 1)));
  assert.equal(items[2].title, 'جلسه با قادر');
  assert.equal(items[2].time, '22:00');
  assert.equal(ctx._jalaliKey(items[2].dateJalali), ctx._jalaliKey(ctx._quickTodoNextWeekday(plus1y, 4)));
});

test('quick todo parser keeps title then trailing date and time', () => {
  const ctx = load();
  const spoken = 'جلسه با علی فردا ساعت ۹ شب جلسه با قادر سه‌شنبه هفته بعد ساعت ۱۰ شب جلسه با نادر فردا ساعت ۳ بعد از ظهر';
  const items = ctx._parseQuickTodos(spoken + '\n' + spoken, { todayJalali: TODAY });
  assert.equal(items.length, 3);
  assert.equal(items[0].title, 'جلسه با علی');
  assert.equal(items[0].time, '21:00');
  assert.equal(ctx._jalaliKey(items[0].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۰۶'));
  assert.equal(items[1].title, 'جلسه با قادر');
  assert.equal(items[1].time, '22:00');
  assert.equal(ctx._jalaliKey(items[1].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۱۴'));
  assert.equal(items[2].title, 'جلسه با نادر');
  assert.equal(items[2].time, '15:00');
  assert.equal(ctx._jalaliKey(items[2].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۰۶'));
});

test('add-todo modal has quick capture box and save uses parser', () => {
  assert.match(todos, /id="todo-quick"/);
  assert.match(todos, /function _removeQuickTodoPreview\(/);
  assert.match(todos, /_collectQuickTodosForSave/);
  assert.match(fn(todos, 'saveTodo'), /_collectQuickTodosForSave/);
  assert.match(fn(todos, 'saveTodo'), /todo-quick/);
});

test('quick todo parser reads a day + month name ("24 اسفند")', () => {
  const ctx = load();
  const key = d => ctx._jalaliKey(d);
  // گزارش کاربر: تاریخ نادیده گرفته می‌شد و «24 اسفند» در عنوان می‌ماند
  let [item] = ctx._parseQuickTodos('مریم بابایی 24 اسفند ساعت 19', { todayJalali: '۱۴۰۵/۰۹/۰۸' });
  assert.equal(item.title, 'مریم بابایی');
  assert.equal(key(item.dateJalali), key('۱۴۰۵/۱۲/۲۴'));
  assert.equal(item.time, '19:00');
  // ارقام فارسی، «ام»، «ماه» و سال صریح
  [item] = ctx._parseQuickTodos('۵ام مهر ماه ۱۴۰۶ جلسه با علی', { todayJalali: '۱۴۰۵/۰۹/۰۸' });
  assert.equal(item.title, 'جلسه با علی');
  assert.equal(key(item.dateJalali), key('۱۴۰۶/۰۷/۰۵'));
  // روزی که امسال گذشته → سال بعد
  [item] = ctx._parseQuickTodos('تماس با رضا 3 فروردین', { todayJalali: '۱۴۰۵/۰۹/۰۸' });
  assert.equal(key(item.dateJalali), key('۱۴۰۶/۰۱/۰۳'));
  // ماهی که با «م» شروع می‌شود و عدد بین ۱۳ تا ۲۳ (نباید ساعت حساب شود)
  [item] = ctx._parseQuickTodos('15 مرداد جلسه', { todayJalali: '۱۴۰۵/۰۹/۰۸' });
  assert.equal(key(item.dateJalali), key('۱۴۰۶/۰۵/۱۵'));
  assert.equal(item.time, '');
  // روز نامعتبر دست نمی‌خورد
  [item] = ctx._parseQuickTodos('31 مهر تماس', { todayJalali: '۱۴۰۵/۰۹/۰۸' });
  assert.equal(key(item.dateJalali), key('۱۴۰۵/۰۹/۰۸'));
});

test('quick todo voice button sits on the textarea, not on the preview list', () => {
  assert.match(todos, /<div class="todo-quick-input">\s*<textarea class="form-textarea" id="todo-quick"/);
});

test('quick todo parser reads spelled-out days before a month name', () => {
  const ctx = load();
  const key = d => ctx._jalaliKey(d);
  const opts = { todayJalali: '۱۴۰۵/۰۹/۰۸' };
  const cases = [
    ['مریم بابایی بیست و چهارم اسفند ساعت 19', 'مریم بابایی', '۱۴۰۵/۱۲/۲۴', '19:00'],
    ['مریم بیست و چهار اسفند', 'مریم', '۱۴۰۵/۱۲/۲۴', ''],
    ['پنجم فروردین تماس', 'تماس', '۱۴۰۶/۰۱/۰۵', ''],
    ['اول دی جلسه', 'جلسه', '۱۴۰۵/۱۰/۰۱', ''],
    ['بیست و سوم بهمن قرار با سارا', 'قرار با سارا', '۱۴۰۵/۱۱/۲۳', ''],
    ['سی ام آذر تماس', 'تماس', '۱۴۰۵/۰۹/۳۰', ''],
    ['سی و یکم شهریور تماس', 'تماس', '۱۴۰۶/۰۶/۳۱', ''],
  ];
  for (const [text, title, date, time] of cases) {
    const [item] = ctx._parseQuickTodos(text, opts);
    assert.equal(item.title, title, text);
    assert.equal(key(item.dateJalali), key(date), text);
    assert.equal(item.time, time, text);
    assert.equal(item.dateWarning, false, text);
  }
  // عددهای حروفی ساعت هنوز درست کار می‌کنند
  const [timed] = ctx._parseQuickTodos('فردا ساعت ده جلسه', opts);
  assert.equal(timed.time, '10:00');
});

test('quick todo preview warns when a date-like phrase was not understood', () => {
  const ctx = load();
  const opts = { todayJalali: '۱۴۰۵/۰۹/۰۸' };
  assert.equal(ctx._parseQuickTodos('جلسه اسفند', opts)[0].dateWarning, true);
  assert.equal(ctx._parseQuickTodos('تماس 24/12', opts)[0].dateWarning, true);
  assert.equal(ctx._parseQuickTodos('31 مهر تماس', opts)[0].dateWarning, true);
  // بدون تاریخ = بدون هشدار (پیش‌فرض امروز عمدی است)
  assert.equal(ctx._parseQuickTodos('تماس با مشتری', opts)[0].dateWarning, false);
  assert.equal(ctx._parseQuickTodos('مهرداد تماس', opts)[0].dateWarning, false);
  assert.equal(ctx._parseQuickTodos('24 اسفند تماس', opts)[0].dateWarning, false);
  assert.match(todos, /تاریخ تشخیص داده نشد/);
});

test('quick todo text fills the task form fields', () => {
  const ctx = load();
  const F = [
    { id: 'n', label: 'نام و نام خانوادگی', type: 'text' },
    { id: 'p', label: 'شماره تماس', type: 'phone' },
    { id: 'l', label: 'لوکیشن', type: 'location' },
    { id: 'r', label: 'شماره اتاق', type: 'number' },
    { id: 'c', label: 'تعداد', type: 'number' },
  ];
  const guess = (text, fields = F) => {
    const [item] = ctx._parseQuickTodos(text, { todayJalali: '۱۴۰۵/۰۹/۰۸' });
    return { title: item.title, form: { ...ctx._quickTodoFormGuess(fields, ctx._normalizeQuickTodoText(text), item.title) } };
  };
  // نمونه‌ی کاربر
  assert.deepEqual(guess('26 دی مشتری عروس ساعت 19 علی محمدی').form, { n: 'علی محمدی' });
  // همه‌ی فیلدها؛ شماره تلفن از عنوان کار حذف می‌شود
  let g = guess('فردا ساعت 10 سارا احمدی 09121234567 تالار گل اتاق 12 تعداد 3');
  assert.deepEqual(g.form, { r: '12', c: '3', p: '09121234567', l: 'تالار گل', n: 'سارا احمدی' });
  assert.ok(!/0912/.test(g.title), g.title);
  // ارقام فارسی با فاصله، «۵ نفر»، «لوکیشن ...»، و گزینه‌ی لیست
  const FS = F.concat([{ id: 'k', label: 'نوع مشتری', type: 'select', options: ['عروس', 'مادر عروس', 'ساقدوش'] }]);
  g = guess('24 اسفند مادر عروس مریم بابایی ۰۹۱۲ ۳۴۵ ۶۷۸۹ 5 نفر لوکیشن خیابان ولیعصر کوچه ۵', FS);
  assert.deepEqual(g.form, { l: 'خیابان ولیعصر کوچه 5', p: '09123456789', c: '5', k: 'مادر عروس', n: 'مریم بابایی' });
  // نام سه‌کلمه‌ای سالم می‌ماند؛ متن بدون نام چیزی پر نمی‌کند
  assert.deepEqual(guess('مشتری محمد رضا شریفی').form, { n: 'محمد رضا شریفی' });
  assert.deepEqual(guess('تماس با مشتری').form, {});
});

test('quick todo form sync never overwrites what the user typed', () => {
  assert.match(todos, /const mine = auto\[f\.id\] != null && cur === auto\[f\.id\]/);
  assert.match(todos, /if \(next && \(cur === '' \|\| mine\)\)/);
  assert.match(todos, /window\._todoQuickAuto = \{\};/);
});
