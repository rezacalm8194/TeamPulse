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
  for (let i = source.indexOf(') {', match.index) + 2; i < source.length; i++) {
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

test('a verb after تماس or زنگ stays in the same task', () => {
  const ctx = load();
  const titles = text => Array.from(ctx._parseQuickTodos(text, { todayJalali: TODAY }), i => i.title);
  assert.deepEqual(titles('فردا ساعت ده به علی رضایی زنگ بزنم'), ['به علی رضایی زنگ بزنم']);
  assert.deepEqual(titles('شنبه با مینا تماس بگیرم'), ['با مینا تماس بگیرم']);
  assert.deepEqual(titles('خرید نان زنگ به علی'), ['خرید نان', 'زنگ به علی']);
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
  assert.deepEqual(guess('26 دی مشتری عروس ساعت 19 نام: علی محمدی').form, { n: 'علی محمدی' });
  // همه‌ی فیلدها؛ شماره تلفن از عنوان کار حذف می‌شود
  let g = guess('فردا ساعت 10 نام: سارا احمدی 09121234567 تالار گل اتاق 12 تعداد 3');
  assert.deepEqual(g.form, { r: '12', c: '3', p: '09121234567', l: 'تالار گل', n: 'سارا احمدی' });
  assert.ok(!/0912/.test(g.title), g.title);
  // ارقام فارسی با فاصله، «۵ نفر»، «لوکیشن ...»، و گزینه‌ی لیست
  const FS = F.concat([{ id: 'k', label: 'نوع مشتری', type: 'select', options: ['عروس', 'مادر عروس', 'ساقدوش'] }]);
  g = guess('24 اسفند مادر عروس نام: مریم بابایی ۰۹۱۲ ۳۴۵ ۶۷۸۹ 5 نفر لوکیشن خیابان ولیعصر کوچه ۵', FS);
  assert.deepEqual(g.form, { l: 'خیابان ولیعصر کوچه 5', p: '09123456789', c: '5', k: 'مادر عروس', n: 'مریم بابایی' });
  // نام سه‌کلمه‌ای سالم می‌ماند؛ متن بدون نام چیزی پر نمی‌کند
  assert.deepEqual(guess('مشتری نام: محمد رضا شریفی').form, { n: 'محمد رضا شریفی' });
  assert.deepEqual(guess('تماس با مشتری').form, {});
});

test('each quick line is its own person with its own form', () => {
  const ctx = load();
  ctx.fa = x => String(x);
  ctx.escapeHtml = x => String(x);
  const F = [
    { id: 'n', label: 'نام و نام خانوادگی', type: 'text' },
    { id: 'd', label: 'تاریخ', type: 'date' },
    { id: 'p', label: 'شماره تماس', type: 'phone' },
    { id: 'r', label: 'شماره اتاق', type: 'number' },
  ];
  const els = F.map(f => ({ value: '', getAttribute: () => f.id, classList: { add() {}, remove() {} }, offsetWidth: 0 }));
  const head = { innerHTML: '', style: {} };
  ctx.window = { _todoFormDraft: { form: { fields: F } } };
  ctx.document = { getElementById: id => ({ 'todo-form-fields': { querySelectorAll: () => els }, 'todo-form-person': head, 'todo-ff-extras': { innerHTML: '' }, 'todo-form-block': {} })[id] || null };
  ctx._todoFormReadDom = () => { const values = {}; els.forEach(e => { values[e.getAttribute()] = String(e.value || '').trim(); }); return { values, extra: [] }; };
  ctx._todoFormExtraRowHtml = () => '';
  const opts = { todayJalali: '۱۴۰۵/۰۹/۰۸' };
  const ta = { value: '', selectionStart: 0 };
  const form = () => Object.fromEntries(els.map(e => [e.getAttribute(), e.value]));
  const type = (text, caret) => { ta.value = text; ta.selectionStart = caret == null ? text.length : caret; ctx._quickTodoSyncForm(ctx._parseQuickTodos(text, opts), ta, opts); };
  const L1 = 'نام: علی محمدی 09111234569 20 اسفند ساعت 19';
  const L2 = 'نام: سارا احمدی 09121112233 21 اسفند ساعت 10';
  els[3].value = '3'; // قبل از نوشتن متن، کاربر شماره اتاق را زده
  type(L1);
  assert.deepEqual(form(), { n: 'علی محمدی', d: '۱۴۰۵/۱۲/۲۰', p: '09111234569', r: '3' });
  type(L1 + '\n'); // Enter → خط خالی = نفر جدید با فرم خالی
  assert.deepEqual(form(), { n: '', d: '', p: '', r: '' });
  assert.match(head.innerHTML, /نفر 2 از 2/);
  type(L1 + '\n' + L2);
  assert.deepEqual(form(), { n: 'سارا احمدی', d: '۱۴۰۵/۱۲/۲۱', p: '09121112233', r: '' });
  els[3].value = '8';
  type(L1 + '\n' + L2, 3); // مکان‌نما برگشت روی خط اول
  assert.deepEqual(form(), { n: 'علی محمدی', d: '۱۴۰۵/۱۲/۲۰', p: '09111234569', r: '3' });
  els[0].value = 'علی محمدی‌نژاد'; // ویرایش دستی نام
  type(L1 + '\n' + L2);
  assert.equal(form().r, '8');
  type(L1 + '\n' + L2, 5);
  assert.equal(form().n, 'علی محمدی‌نژاد'); // ویرایش دستی با حدس عوض نشد
  const items = ctx._parseQuickTodos(ta.value, opts);
  assert.deepEqual([...ctx._quickTodoFormsForSave(items)].map(x => ({ ...x.form_values })), [
    { n: 'علی محمدی‌نژاد', d: '۱۴۰۵/۱۲/۲۰', p: '09111234569', r: '3' },
    { n: 'سارا احمدی', d: '۱۴۰۵/۱۲/۲۱', p: '09121112233', r: '8' },
  ]);
  assert.deepEqual([...ctx._quickTodoApplyFormTitles(items, ta.value)].map(i => i.title), ['علی محمدی', 'سارا احمدی']);
});

test('quick save gives every task its own form (not only when there is one task)', () => {
  assert.match(todos, /const perForms = _quickTodoFormsForSave\(quickItems\);/);
  assert.doesNotMatch(todos, /if \(created\.length === 1\) _todoFormApply/);
  assert.match(todos, /id="todo-quick"[^>]*onkeyup="_quickTodoCaretMoved\(\)"[^>]*onclick="_quickTodoCaretMoved\(\)"/);
});

test('quick todo finds a plain address and keeps only the name in the title', () => {
  const ctx = load();
  const F = [
    { id: 'n', label: 'نام و نام خانوادگی', type: 'text' },
    { id: 'p', label: 'شماره تماس', type: 'phone' },
    { id: 'l', label: 'لوکیشن', type: 'location' },
    { id: 'r', label: 'شماره اتاق', type: 'number' },
    { id: 'c', label: 'تعداد', type: 'number' },
  ];
  // گزارش کاربر: آدرس بدون کلمه‌ی «لوکیشن» شناخته نمی‌شد، نام خالی می‌ماند و عنوان همه‌چیز را داشت
  const text = 'نام: علی محمدی 09111234569 دبی خیابان اول ساختمان بهاران  شماره اتاق 5 تعداد 4 20 اسفندساعت 19';
  const [item] = ctx._parseQuickTodos(text, { todayJalali: '۱۴۰۵/۰۹/۰۸' });
  assert.equal(ctx._jalaliKey(item.dateJalali), ctx._jalaliKey('۱۴۰۵/۱۲/۲۰'));
  assert.equal(item.time, '19:00');
  assert.deepEqual({ ...ctx._quickTodoFormGuess(F, ctx._normalizeQuickTodoText(text), item.title) },
    { r: '5', c: '4', p: '09111234569', l: 'دبی خیابان اول ساختمان بهاران', n: 'علی محمدی' });
  assert.equal(ctx._quickTodoTitleWithoutForm(item.title, F, text), 'علی محمدی');
  // آدرس با کوچه/پلاک؛ عنوانی که فقط نام دارد دست نمی‌خورد
  const t2 = 'مریم کوچه گلستان پلاک 4 فردا ساعت 9';
  const [i2] = ctx._parseQuickTodos(t2, { todayJalali: '۱۴۰۵/۰۹/۰۸' });
  assert.equal(ctx._quickTodoFormGuess(F, ctx._normalizeQuickTodoText(t2), i2.title).l, 'کوچه گلستان پلاک 4');
  assert.equal(ctx._quickTodoTitleWithoutForm(i2.title, F, t2), 'مریم');
  const t3 = '26 دی مشتری عروس ساعت 19 علی محمدی';
  const [i3] = ctx._parseQuickTodos(t3, { todayJalali: '۱۴۰۵/۰۹/۰۸' });
  assert.equal(ctx._quickTodoTitleWithoutForm(i3.title, F, t3), 'مشتری عروس علی محمدی');
});

test('quick todo save uses the title without form values', () => {
  assert.match(todos, /return _quickTodoApplyFormTitles\(items, raw\);/);
});

test('customer-info preset asks for date and time before the phone number', () => {
  const start = todos.indexOf('const _TODO_FORM_PRESET_SHINION');
  const preset = todos.slice(start, todos.indexOf('];', start));
  const order = ['نام و نام خانوادگی', "'تاریخ', type: 'date'", "'ساعت', type: 'time'", 'شماره تماس'].map(x => preset.indexOf(x));
  assert.ok(order.every(i => i > 0), order.join(','));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(app, /date: '📅 تاریخ',\s*\n\s*time: '🕐 ساعت',/);
  assert.match(todos, /if \(f\.type === 'date'\) return `<input/);
  assert.match(todos, /if \(f\.type === 'time'\) return `<input \$\{common\} type="time"/);
});

test('quick todo marks whether the date was said explicitly (form date fills only then)', () => {
  const ctx = load();
  const opts = { todayJalali: '۱۴۰۵/۰۹/۰۸' };
  assert.equal(ctx._parseQuickTodos('علی 20 اسفند ساعت 19', opts)[0].dateExplicit, true);
  assert.equal(ctx._parseQuickTodos('تماس با علی', opts)[0].dateExplicit, false);
  const F = [{ id: 'd', label: 'تاریخ', type: 'date' }, { id: 't', label: 'ساعت', type: 'time' }, { id: 'n', label: 'نام و نام خانوادگی', type: 'text' }];
  const text = 'نام: علی محمدی 20 اسفند ساعت 19';
  const [item] = ctx._parseQuickTodos(text, opts);
  assert.deepEqual({ ...ctx._quickTodoFormGuess(F, ctx._normalizeQuickTodoText(text), item.title) }, { n: 'علی محمدی' });
});

test('customer-info preset asks for the city before the location, and quick text fills it', () => {
  const start = todos.indexOf('const _TODO_FORM_PRESET_SHINION');
  const preset = todos.slice(start, todos.indexOf('];', start));
  const order = ['شماره تماس', "'شهر', type: 'text'", "'آدرس', type: 'location'"].map(x => preset.indexOf(x));
  assert.ok(order.every(i => i > 0), order.join(','));
  assert.deepEqual([...order].sort((a, b) => a - b), order);

  const ctx = load();
  const F = [
    { id: 'n', label: 'نام و نام خانوادگی', type: 'text' },
    { id: 'c', label: 'شهر', type: 'text' },
    { id: 'l', label: 'لوکیشن', type: 'location' },
  ];
  const guess = text => {
    const [item] = ctx._parseQuickTodos(text, { todayJalali: '۱۴۰۵/۰۹/۰۸' });
    return { ...ctx._quickTodoFormGuess(F, ctx._normalizeQuickTodoText(text), item.title) };
  };
  // شهر از لوکیشن جدا می‌شود
  assert.deepEqual(guess('نام: علی محمدی دبی خیابان اول ساختمان بهاران'), { c: 'دبی', l: 'خیابان اول ساختمان بهاران', n: 'علی محمدی' });
  assert.deepEqual(guess('نام: سارا احمدی شهر کرج تالار گل'), { c: 'کرج', l: 'تالار گل', n: 'سارا احمدی' });
  // «شهرک» شهر نیست
  assert.deepEqual(guess('نام: رضا شهرک غرب خیابان ۲'), { l: 'شهرک غرب خیابان 2', n: 'رضا' });
});

test('new-todo modal shows the Google Calendar toggle, remembers the choice and counts events', () => {
  // پنجره‌ی یکپارچه (۱۴۰۵/۰۹/۱۳): تب سریع/جزئیات نیست، تیک گوگل کلندر همیشه در نوار پایین است
  assert.doesNotMatch(todos, /_setTodoFormTab|todo-form-tabs/);
  assert.match(todos, /\$\{_todoGcalCheckboxHtml\(_todoGcalRemembered\(\), true\)\}/);
  assert.match(todos, /localStorage\.setItem\('tp_todo_gcal_default', cb\.checked \? '1' : '0'\)/);
  assert.match(todos, /رویداد به تقویم اضافه می‌شود/);
  // در ویرایش کار، انتخاب یادآوری نمی‌شود (فقط کار جدید data-new دارد)
  assert.match(todos, /\$\{_todoGcalCheckboxHtml\(t\.sync_gcal\)\}/);
});

test('empty form state is a clear call to action with a one-click customer-info form', () => {
  assert.match(todos, /class="form-group full todo-form-cta" id="todo-form-block-empty"/);
  assert.match(todos, /onclick="_todoFormStartPreset\(\)">✨ ساخت فرم «اطلاعات مشتری»/);
  assert.match(todos, /function _todoFormStartPreset\(\) \{[\s\S]*?_openTodoFormEditor\(-1\);/);
  // برگشت از ساخت فرم: متن سریع حفظ می‌شود و «بدون فرم» به‌اشتباه انتخاب نمی‌شود
  assert.match(todos, /formId: document\.getElementById\('todo-form-select'\) \? val\('todo-form-select'\) : null,/);
  assert.match(todos, /if \(quick && d\.quick\) \{ quick\.value = d\.quick; _updateQuickTodoPreview\(\); \}/);
});

test('quick todo category guess: shopping, meetings, routine and fallback (1405/09/19)', () => {
  const ctx = load();
  const g = (t, fb) => ctx._guessQuickTodoCategory(t, fb);
  assert.equal(g('خرید: شیر، نان، تخم‌مرغ', 'general'), 'personal');
  assert.equal(g('نون بخر', 'general'), 'personal');
  assert.equal(g('نوبت دندانپزشکی', 'general'), 'clients'); // «نوبت» کلمه‌ی مشتری است
  assert.equal(g('دکتر بچه‌ها', 'general'), 'personal');
  assert.equal(g('جلسه با تیم فروش', 'personal'), 'general');
  assert.equal(g('قرار با مهندس', 'personal'), 'general');
  assert.equal(g('پیاده‌روی عصر', 'general'), 'routine');
  assert.equal(g('تماس با فاطمه', 'personal'), 'clients');
  // کلمه‌ی کامل: «شیراز» شیر نیست، «قرارداد» کاری است
  assert.equal(g('سفر شیراز', 'routine'), 'routine');
  assert.equal(g('قرارداد امضا', 'personal'), 'general');
  assert.equal(g('یه چیزی', 'personal'), 'personal');
});

test('quick todo category guess uses customer name match when available', () => {
  const ctx = load();
  ctx._tpQuickCustomerMatch = t => (t.includes('حسن تبار') ? 7 : null);
  assert.equal(ctx._guessQuickTodoCategory('فردا ۱۰ فاطمه حسن تبار', 'personal'), 'clients');
  assert.equal(ctx._guessQuickTodoCategory('سفر شیراز', 'personal'), 'personal');
});

test('shopping list becomes one todo with subtasks (1405/09/19)', () => {
  const ctx = load();
  const d = { todayJalali: TODAY, durationMin: 30, category: 'general' };
  let items = ctx._parseQuickTodos('خرید: شیر، نان، تخم‌مرغ', d);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'خرید');
  assert.equal(items[0].category, 'personal');
  assert.deepEqual([...items[0].subtasks], ['شیر', 'نان', 'تخم‌مرغ']);

  items = ctx._parseQuickTodos('فردا خرید از سوپر:\n- ۲ تا نان\nشیر، ماست\n3) پنیر', d);
  assert.equal(items.length, 1);
  assert.equal(ctx._jalaliKey(items[0].dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۰۶'));
  assert.deepEqual([...items[0].subtasks], ['۲ تا نان', 'شیر', 'ماست', 'پنیر']);

  items = ctx._parseQuickTodos('لیست خرید\nشیر\nنان', d);
  assert.equal(items.length, 1);
  assert.deepEqual([...items[0].subtasks], ['شیر', 'نان']);

  // ساعت با دونقطه و یک مورد تنها لیست نیست
  items = ctx._parseQuickTodos('امروز 10:30 جلسه با تیم', d);
  assert.equal(items.length, 1);
  assert.equal(items[0].time, '10:30');
  assert.equal(items[0].subtasks, undefined);
  items = ctx._parseQuickTodos('یادداشت: به علی بگو', d);
  assert.equal(items[0].subtasks, undefined);

  // دو کار معمولی در دو خط همان دو کار می‌مانند؛ با «یک کار با ریزکار» یکی می‌شوند
  const two = 'آماده کردن گزارش\nفردا تماس با علی';
  assert.equal(ctx._parseQuickTodos(two, d).length, 2);
  items = ctx._parseQuickTodos(two, { ...d, listMode: 'list' });
  assert.equal(items.length, 1);
  assert.deepEqual([...items[0].subtasks], ['فردا تماس با علی']);
  // «هر خط یک کار» لیست خرید را هم جدا می‌کند
  assert.equal(ctx._parseQuickTodos('خرید\nشیر\nنان', { ...d, listMode: 'lines' }).length, 3);
});

test('bare hour right after a day word is the time (1405/09/19)', () => {
  const ctx = load();
  const d = { todayJalali: TODAY, durationMin: 30, category: 'general' };
  let it = ctx._parseQuickTodos('فردا ۱۰ فاطمه حسن تبار', d)[0];
  assert.equal(it.time, '10:00');
  assert.equal(it.title, 'فاطمه حسن تبار');
  assert.equal(ctx._jalaliKey(it.dateJalali), ctx._jalaliKey('۱۴۰۵/۰۷/۰۶'));
  it = ctx._parseQuickTodos('شنبه 4 جلسه با تیم', d)[0];
  assert.equal(it.time, '16:00');
  it = ctx._parseQuickTodos('پنجشنبه ۱۸ مهمانی', d)[0];
  assert.equal(it.time, '18:00');
  // نه ساعت
  for (const t of ['فردا ۲ تا نان بخر', 'فردا ۳ نفر مهمان', 'امروز ۲۰ دقیقه ورزش', 'تماس با ۳ مشتری']) {
    assert.equal(ctx._parseQuickTodos(t, d)[0].time, '', t);
  }
  // ساعت صریح دست نمی‌خورد
  assert.equal(ctx._parseQuickTodos('فردا ۱۰ صبح تماس با علی', d)[0].time, '10:00');
});

test('typed shortcuts: #category and ! priority (1405/09/19)', () => {
  const ctx = load();
  const d = { todayJalali: TODAY, durationMin: 30, category: 'general' };
  let it = ctx._parseQuickTodos('فردا ۱۰ صبح جلسه با علی #شخصی !', d)[0];
  assert.equal(it.title, 'جلسه با علی');
  assert.equal(it.category, 'personal');
  assert.equal(it.catTag, 'personal');
  assert.equal(it.priority, 'high');
  assert.equal(it.time, '10:00');
  it = ctx._parseQuickTodos('پرداخت قبض!! #کاری', d)[0];
  assert.equal(it.title, 'پرداخت قبض');
  assert.equal(it.category, 'general');
  assert.equal(it.priority, 'urgent');
  it = ctx._parseQuickTodos('#مشتری پیگیری پیش‌فاکتور', d)[0];
  assert.equal(it.category, 'clients');
  // هشتگ ناشناخته دست نمی‌خورد
  it = ctx._parseQuickTodos('پست #تخفیف', d)[0];
  assert.equal(it.priority, '');
  assert.ok(it.title.includes('تخفیف'));
});

test('half-space (ZWNJ) typed by the user is kept in the title (1405/09/19)', () => {
  const ctx = load();
  const d = { todayJalali: TODAY, durationMin: 30, category: 'general' };
  const it = ctx._parseQuickTodos('فردا ۱۰ صبح پیگیری پیش‌فاکتور سایت', d)[0];
  assert.equal(it.title, 'پیگیری پیش‌فاکتور سایت');
  assert.equal(it.time, '10:00');
  assert.equal(it.category, 'clients');
  assert.equal(ctx._parseQuickTodos('پس‌فردا جلسه', d)[0].title, 'جلسه');
  assert.equal(ctx._guessQuickTodoCategory('پیاده روی عصر', 'general'), 'routine');
});

test('dash-separated shopping list and quantities are not hours (1405/09/19)', () => {
  const ctx = load();
  const d = { todayJalali: TODAY, durationMin: 30, category: 'general' };
  const items = ctx._parseQuickTodos('#شخصی خرید: لامپ مادون قرمز - پمپ گالن 19 لیتری -  لوازم اصلاح مو ( شونه - قیچی - پیتاژ گیره مو ) - خرید برای ماهلین -خرید آب خوری بلژیکی', d);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'خرید');
  assert.equal(items[0].category, 'personal');
  assert.equal(items[0].time, '');
  assert.ok(items[0].subtasks.includes('پمپ گالن 19 لیتری'));
  assert.ok(items[0].subtasks.includes('خرید آب خوری بلژیکی'));
  assert.ok(items[0].subtasks.includes('لوازم اصلاح مو ( شونه - قیچی - پیتاژ گیره مو )'), JSON.stringify(items[0].subtasks));
  assert.equal(items[0].subtasks.length, 5);
  assert.equal(ctx._parseQuickTodos('پمپ گالن 19 لیتری بخر', d)[0].time, '');
  assert.equal(ctx._parseQuickTodos('برنج 10 کیلویی', d)[0].time, '');
  assert.equal(ctx._parseQuickTodos('جلسه 17 با تیم', d)[0].time, '17:00');
  // «A-B» بدون فاصله یک مورد است
  assert.deepEqual([...ctx._parseQuickTodos('خرید: کابل USB-C، شارژر', d)[0].subtasks], ['کابل USB-C', 'شارژر']);
});

test('quick todo recognizes Gregorian month names with a fixed local today', () => {
  const ctx = load();
  const opts = { todayJalali: '۱۴۰۵/۰۹/۲۷' }; // 18 December 2026
  const greg = (y, m, d) => ctx._formatJalali(...ctx.gregorianToJalali(y, m, d));
  for (const date of ['۲۹ دسامبر', '۲۹ام دسامبر', 'بیست و نهم دسامبر', 'December 29', '29 Dec', '۲۹ دسامبر ۲۰۲۶']) {
    const [item] = ctx._parseQuickTodos('پیگیری ' + date, opts);
    assert.equal(item.dateJalali, greg(2026, 12, 29), date);
    assert.equal(item.title, 'پیگیری', date);
  }
  for (const [date, expected] of [['29 Dec 2027', greg(2027, 12, 29)], ['۱۰ مه', greg(2027, 5, 10)], ['۱۰ دی', ctx._formatJalali(1405, 10, 10)]]) {
    const [item] = ctx._parseQuickTodos('پیگیری ' + date, opts);
    assert.equal(item.dateJalali, expected, date);
  }
  for (const phrase of ['۳۱ نوامبر پیگیری', '۳۰ فوریه پیگیری', 'تاریخ ۳۲ پیگیری']) {
    const [item] = ctx._parseQuickTodos(phrase, opts);
    assert.equal(item.dateWarning, true, phrase);
    assert.equal(item.dateExplicit, false, phrase);
  }
  for (const phrase of ['می‌خواهم ۵ تا بخرم', 'پیگیری ۱۰ می‌خواهم']) {
    const [item] = ctx._parseQuickTodos(phrase, opts);
    assert.equal(item.dateWarning, false, phrase);
    assert.equal(item.dateExplicit, false, phrase);
  }
  // عدد ساعت روز ماه نیست، و «می» پیش از فعل ماه نیست.
  for (const phrase of ['ساعت ۱۰ می رم بانک', 'فردا ساعت ۱۰ می رم بانک', 'ساعت ۱۰ دی رو ببین']) {
    const [item] = ctx._parseQuickTodos(phrase, opts);
    assert.equal(item.time, '10:00', phrase);
    assert.notEqual(item.dateJalali, greg(2027, 5, 10), phrase);
  }
  assert.equal(ctx._parseQuickTodos('۱۰ می جلسه', opts)[0].dateJalali, greg(2027, 5, 10));
});

test('typing queues one preview and saving flushes the latest text', () => {
  const ctx = load();
  const field = { value: '' };
  let queued = null;
  let parsed = 0;
  Object.assign(ctx, {
    document: { getElementById: id => id === 'todo-quick' ? field : null },
    setTimeout(cb, delay) { assert.equal(delay, 250); queued = cb; return 1; },
    clearTimeout() { queued = null; },
    window: {},
  });
  const parse = ctx._parseQuickTodos;
  ctx._parseQuickTodos = (...args) => { parsed++; return parse(...args); };
  ctx._quickTodoDefaultsFromForm = () => ({ todayJalali: TODAY });
  ctx._quickTodoApplyFormTitles = items => items;
  ctx._updateQuickTodoPreview = () => {
    vm.runInContext('clearTimeout(_quickTodoPreviewTimer); _quickTodoPreviewTimer = null;', ctx);
    return ctx._parseQuickTodos(field.value, ctx._quickTodoDefaultsFromForm());
  };
  ctx._scheduleQuickTodoPreview({ target: field, isComposing: true });
  assert.equal(queued, null);
  for (const word of ['پی', 'پیگیری', 'پیگیری فردا']) {
    field.value = word;
    ctx._scheduleQuickTodoPreview({ target: field });
  }
  assert.equal(parsed, 0);
  assert.equal(typeof queued, 'function');
  assert.equal(ctx._collectQuickTodosForSave()[0].title, 'پیگیری');
  assert.equal(parsed, 1);
  assert.equal(queued, null);
});

test('server data arriving during todo editing waits to rebuild the list', () => {
  const window = { scrollTo() {} };
  let fields = [];
  const host = { scrollTop: 16, querySelectorAll: () => fields, contains: () => true };
  let open = true;
  let refreshes = 0;
  const document = {
    querySelector: () => open ? {} : null,
    getElementById: () => host,
    documentElement: { scrollTop: 0 },
    activeElement: { tagName: 'TEXTAREA', matches: () => true, value: 'پیش‌نویس', selectionStart: 2 },
  };
  const ctx = vm.createContext({
    currentPage: 'todolist', _todoActiveTab: 'mine', document, window, Date,
    renderTodoList: () => { refreshes++; },
    requestAnimationFrame: cb => cb(),
    setTimeout: cb => { cb(); return 1; }, clearTimeout() {},
  });
  for (const name of ['_todoPageHasUnfinishedInput', '_canAutoRefresh', '_refreshUiAfterServerLoad', '_scheduleTodoUiRefreshAfterEditing']) {
    vm.runInContext(fn(app, name), ctx);
  }
  vm.runInContext('let _todoUiRefreshAfterEditingTimer;', ctx);
  ctx._refreshUiAfterServerLoad(true, { force: true });
  assert.equal(refreshes, 0);
  assert.equal(document.activeElement.value, 'پیش‌نویس');
  assert.equal(document.activeElement.selectionStart, 2);
  assert.equal(window._todoListServerRefreshPending, true);
  open = false;
  fields = [{ value: 'پیش‌نویس', defaultValue: '' }];
  document.activeElement = null;
  ctx._scheduleTodoUiRefreshAfterEditing();
  assert.equal(refreshes, 0);
  fields[0].value = '';
  ctx._scheduleTodoUiRefreshAfterEditing();
  ctx._refreshUiAfterServerLoad(false, { force: true });
  assert.equal(refreshes, 1);
  assert.equal(host.scrollTop, 16);
});

test('quick draft is restored only in its workspace and cleared on close', () => {
  const entries = new Map();
  const localStorage = {
    getItem: key => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
  let workspace = 'A';
  let field = { id: 'todo-quick', value: '', selectionStart: 2, selectionEnd: 2 };
  let overlay = { isConnected: true, querySelector: () => null, querySelectorAll: () => [field], contains: el => el === field, addEventListener() {} };
  const ctx = load();
  Object.assign(ctx, {
    localStorage,
    document: { getElementById: () => overlay, get activeElement() { return field; }, addEventListener() {} },
    window: { addEventListener() {} },
    _sbUser: { id: 'actor' }, _workspaceOwnerId: () => 'owner', _currentAccountId: () => workspace,
    requestAnimationFrame() {}, setInterval() {}, clearInterval() {},
  });
  vm.runInContext(fn(app, '_dataFingerprint'), ctx);
  ctx._startTodoDraft();
  field.value = 'پیگیری فردا';
  ctx._persistOpenTodoDraft();
  assert.equal(entries.size, 1);
  overlay.isConnected = false;
  overlay = { ...overlay, isConnected: true };
  field = { ...field, value: '' };
  workspace = 'B';
  ctx._startTodoDraft();
  assert.equal(field.value, '');
  workspace = 'A';
  ctx._startTodoDraft();
  assert.equal(field.value, 'پیگیری فردا');
  ctx._clearOpenTodoDraft();
  assert.equal(entries.size, 0);
});

test('only an unambiguous date or time field shares the visible task control', () => {
  const ctx = load();
  vm.runInContext(fn(todos, '_todoFormSharedScheduleFields'), ctx);
  const date = { id: 'appointment', type: 'date' };
  const time = { id: 'hour', type: 'time' };
  const delivery = { id: 'delivery', type: 'date' };
  assert.deepEqual(Array.from(ctx._todoFormSharedScheduleFields([date, time])), [date, time]);
  assert.deepEqual(Array.from(ctx._todoFormSharedScheduleFields([date, delivery, time])), [time]);
  assert.deepEqual(Array.from(ctx._todoFormSharedScheduleFields([{ id: 'note', type: 'text' }])), []);
});

test('quick todo range consumes both endpoints and keeps the start date', () => {
  const ctx = load();
  const opts = { todayJalali: '۱۴۰۵/۰۹/۲۷' };
  const expected = [
    ['رزرو آقای رضایی 28 دسامبر ساعت نه الی 12 شب', 'رزرو آقای رضایی', '21:00', '00:00', 180, '۱۴۰۵/۱۰/۰۷'],
    ['جلسه فردا ساعت ۱۰ تا ۱۲', 'جلسه', '10:00', '12:00', 120, '۱۴۰۵/۰۹/۲۸'],
    ['جلسه فردا از ۱۰ الی ۱۲', 'جلسه', '10:00', '12:00', 120, '۱۴۰۵/۰۹/۲۸'],
    ['۱۱ شب تا ۲ صبح نگهبانی', 'نگهبانی', '23:00', '02:00', 180, opts.todayJalali],
    ['ساعت ۹:۳۰ الی ۱۱ کلاس', 'کلاس', '09:30', '11:00', 90, opts.todayJalali],
    ['پیگیری از ساعت نه تا ساعت دوازده ظهر', 'پیگیری', '09:00', '12:00', 180, opts.todayJalali],
    ['کلاس 10-12', 'کلاس', '10:00', '12:00', 120, opts.todayJalali],
    ['ساعت ۱۰ تا ۱۲ فاکتور بفرست', 'فاکتور بفرست', '10:00', '12:00', 120, opts.todayJalali],
    ['جلسه ۹ تا ۱۲ شب', 'جلسه', '21:00', '00:00', 180, opts.todayJalali],
  ];
  for (const [text, title, time, end, duration, date] of expected) {
    const items = ctx._parseQuickTodos(text, opts);
    assert.equal(items.length, 1, text);
    const [item] = items;
    assert.deepEqual([item.title, item.time, item.endTime, item.durationMin, item.dateJalali, item.dateWarning], [title, time, end, duration, date, false], text);
  }
  for (const [text, title, time, duration] of [
    ['جلسه ساعت ۵ عصر', 'جلسه', '17:00', 30],
    ['۵ تا فاکتور بفرست', '5 تا فاکتور بفرست', '', 0],
    ['تا فردا قرارداد بفرست', 'تا قرارداد بفرست', '', 0],
  ]) {
    const [item] = ctx._parseQuickTodos(text, opts);
    assert.deepEqual([item.title, item.time, item.durationMin], [title, time, duration], text);
  }
});

test('quick form uses clear customer names and fills optional range fields', () => {
  const ctx = load();
  const fields = [
    { id: 'n', label: 'نام و نام خانوادگی', type: 'text' },
    { id: 'start', label: 'ساعت', type: 'time' },
    { id: 'end', label: 'ساعت پایان', type: 'time' },
    { id: 'duration', label: 'مدت انجام', type: 'number' },
  ];
  ctx.window = {};
  const [reservation] = ctx._parseQuickTodos('رزرو آقای رضایی 28 دسامبر ساعت نه الی 12 شب', { todayJalali: '۱۴۰۵/۰۹/۲۷' });
  assert.deepEqual({ ...ctx._quickTodoAutoFor(reservation, fields) }, { n: 'آقای رضایی', start: '21:00', end: '00:00', duration: '180' });
  assert.deepEqual({ ...ctx._quickTodoFormGuess(fields, 'پیگیری سرکار خانم مریم محمدی تا فردا') }, { n: 'سرکار خانم مریم محمدی' });
  assert.deepEqual({ ...ctx._quickTodoFormGuess(fields, 'رزرو تماس با مشتری فردا') }, {});
  assert.deepEqual({ ...ctx._quickTodoFormGuess(fields, 'آقای رضایی را فردا پیگیری کن') }, { n: 'آقای رضایی' });
  assert.deepEqual({ ...ctx._quickTodoFormGuess(fields, 'رزرو آقای پیگیری ساعت ۱۰') }, {});
  ctx._tpCustomerPickName = () => 'رضا اکبری';
  ctx.window._tpCustomerPick = { id: 8 };
  assert.equal(ctx._quickTodoAutoFor(reservation, fields).n, 'رضا اکبری');
});

test('read-only schedule display does not become a default for other quick tasks', () => {
  const ctx = load();
  const elements = {
    'todo-date': { value: '۱۴۰۵/۰۹/۲۷', dataset: {} },
    'todo-time': { value: '', dataset: {} },
    'todo-quick-time-source': {},
  };
  ctx.document = { getElementById: id => elements[id] };
  const opts = { todayJalali: elements['todo-date'].value };
  const items = ctx._parseQuickTodos('فردا ساعت ۹ جلسه', opts);
  ctx._renderQuickTodoTextSchedule(items);
  assert.equal(elements['todo-date'].value, '۱۴۰۵/۰۹/۲۸');
  assert.equal(elements['todo-time'].value, '09:00');
  assert.equal(ctx._quickTodoScheduleDefault('date'), opts.todayJalali);
  assert.equal(ctx._quickTodoScheduleDefault('time'), '');
  ctx._renderQuickTodoTextSchedule(ctx._parseQuickTodos('فردا تماس\nامروز خرید', opts));
  assert.equal(elements['todo-date'].value, opts.todayJalali);
  assert.match(elements['todo-quick-time-source'].textContent, /هر کار/);
  elements['todo-time'].value = '16:15';
  elements['todo-time'].dataset.quickTodoManual = '1';
  ctx._renderQuickTodoTextSchedule(items);
  assert.equal(elements['todo-time'].value, '16:15');
});

test('saved quick todo dates and times stay separate from the display and ranges use duration_min', () => {
  const ctx = load();
  const elements = {
    'todo-quick': { value: 'فردا ساعت ۹ جلسه\nامروز تماس' },
    'todo-date': { value: '۱۴۰۵/۰۹/۲۷', dataset: {} },
    'todo-time': { value: '', dataset: {} },
    'todo-quick-time-source': {},
  };
  Object.assign(ctx, {
    document: { getElementById: id => elements[id] },
    window: {}, _todayJalaliStr: () => '۱۴۰۵/۰۹/۲۷', _todayJalali: () => [1405, 9, 27], _jalaliToday: () => 14050927,
    _allocateTodoId: () => 1, _isTeamGuest: () => false, _todoActiveOwnerId: () => 'fixture',
    _sbUser: { id: 'fixture' }, _normalizeTodoSubtasks: values => values || [],
  });
  for (const name of ['_tpQuickApplyOverrides', '_todoReviewerFields', '_buildTodoRecord']) vm.runInContext(fn(todos, name), ctx);
  const fields = () => ctx._tpQuickApplyOverrides(ctx._collectQuickTodosForSave(), false);
  const saved = () => [...fields()].map(item => {
    const row = ctx._buildTodoRecord({}, item);
    delete row.created_at;
    delete row.updated_at;
    return row;
  });
  const before = saved();
  ctx._renderQuickTodoTextSchedule(fields());
  assert.deepEqual(saved(), before);
  assert.equal(before[0].time, '09:00');
  assert.equal(before[1].time, '');
  elements['todo-quick'].value = 'جلسه فردا ساعت ۱۰ تا ۱۲';
  const [range] = saved();
  assert.deepEqual([range.title, range.date_jalali, range.time, range.duration_min], ['جلسه', '۱۴۰۵/۰۹/۲۸', '10:00', 120]);
});
