// تقویم ماه/سال داخل فهرست کارها (جایگزین صفحه‌ی تقویم).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const todos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const jalali = fs.readFileSync(path.join(root, 'jalali.js'), 'utf8');
const appHtml = fs.readFileSync(path.join(root, 'app.html'), 'utf8');

function grabFrom(src, name, kind = 'function') {
  const start = src.indexOf(kind === 'function' ? `function ${name}(` : `const ${name} = {`);
  assert.notEqual(start, -1, name);
  let depth = 0;
  for (let i = src.indexOf('{', start + (kind === 'function' ? src.slice(start).indexOf(')') : 0)); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1) + (kind === 'function' ? '' : ';');
  }
  throw new Error('unclosed ' + name);
}

function sandbox(calendarType, todosList) {
  const sb = { console, Math, Date, String, Number, Array, Object, JSON, Set, Map, window: {}, localStorage: { getItem: () => null, setItem() {} } };
  vm.createContext(sb);
  vm.runInContext(jalali.split('function closeDatePicker()')[0], sb);
  const appFns = ['_jalaliParse', '_jalaliKey', '_jalaliDaysInMonth', '_formatJalali', '_addDays', 'escapeHtml', 'fa', '_faDigits'];
  appFns.forEach(n => vm.runInContext(grabFrom(app, n), sb));
  vm.runInContext(grabFrom(app, 'DateService', 'const').replace('const DateService', 'var DateService'), sb);
  vm.runInContext(`var GMONTHS = ['ژانویه','فوریه','مارس','آوریل','مه','ژوئن','ژوئیه','اوت','سپتامبر','اکتبر','نوامبر','دسامبر'];`, sb);
  Object.assign(sb, {
    META: { calendarType },
    _db: { todos: todosList },
    _todayJalaliStr: () => '1405/09/12',
    _todayJalali: () => [1405, 9, 12],
    _appTodayGregorianParts: () => ({ year: 2026, month: 12, day: 3 }),
    _todoCanView: () => true,
    _todoIsMineScope: () => true,
    _todoScheduledDate: t => t.date_jalali || '',
    _calcNextRepeatDate: t => { const p = sb._jalaliParse(t.date_jalali); return sb._formatJalali(...sb._addDays(p[0], p[1], p[2], 1)); },
    jalaliWeekdayName: () => 'روز',
    _todoEventTypeMeta: () => ({ icon: '📌' }),
    _todoOfficialHolidaysForDate: () => [],
    _todoBuiltInOccasions: () => [],
    _todoCustomEvents: () => [],
    _todoCalendarPaymentReminders: () => [],
    _todoCalendarKeyEvents: () => [],
    _tpTodoWeekDays: () => ['1405/09/08', '1405/09/09', '1405/09/10', '1405/09/11', '1405/09/12', '1405/09/13', '1405/09/14'],
    _tpTodoSelectedDay: () => '1405/09/12',
    _tpTodoRerender: () => {},
    // منوی «⋯» تقویم (۱۴۰۵/۰۹/۲۴) ترتیب لیست امروز را می‌خواند؛ تابعش بیرون از بلوک تقویم است
    _tpTodaySortMode: () => 'time',
  });
  const block = todos.slice(todos.indexOf('var _TP_TODO_CATS = ['), todos.indexOf('function _tpTodoLsGet('));
  vm.runInContext(block.replace(/^var /gm, 'var '), sb);
  vm.runInContext('function _tpTodoLsGet(){return ""} function _tpTodoLsSet(){} var _tpTodoCat="all";', sb);
  ['_tpTodoCatOf', '_tpTodoCatColor', '_tpTodoCatMatch', '_tpTodoIsTodayView'].forEach(n => vm.runInContext(grabFrom(todos, n), sb));
  const calStart = todos.indexOf('var _tpTodoCalMode');
  const calEnd = todos.indexOf('function _tpTodoTimedSplitHtml(');
  vm.runInContext(todos.slice(calStart, calEnd), sb);
  return sb;
}

const sample = [
  { id: 1, date_jalali: '1405/09/12', category: 'clients' },
  { id: 2, date_jalali: '1405/09/12', category: 'personal' },
  { id: 3, date_jalali: '1405/09/20', category: 'general', done: true },
  { id: 4, date_jalali: '1405/09/12', category: 'routine', repeat: 'daily' },
];

test('month panel (jalali): آذر ۱۴۰۵ has 30 days, dots by category, future repeats hidden by default', () => {
  const sb = sandbox('jalali', sample);
  assert.equal(sb._tpTodoCalMode, 'month');
  const html = sb._tpTodoCalPanelHtml();
  assert.match(html, /آذر ۱۴۰۵/);
  assert.equal((html.match(/_tpTodoCalPickDay\('/g) || []).length, 30);
  const idx = sb._tpTodoCalIndex(14050901, 14050930);
  // ۱۴۰۵/۰۹/۲۱: نوبت فعلی کار تکراری همیشه شمرده می‌شود (مثل فهرست همان روز)؛ فقط تکرارهای آینده با تیک
  assert.equal(idx[14050912].total, 3, 'current occurrence of a repeat is counted');
  assert.equal(idx[14050925], undefined, 'future repeat previews hidden by default');
  sb._tpTodoCalRepeats = true;
  const idx2 = sb._tpTodoCalIndex(14050901, 14050930);
  assert.equal(idx2[14050912].total, 3);
  assert.equal(idx2[14050925].total, 1, 'future repeat previews counted when enabled');
});

test('past dates stay selectable and reveal their calendar details only when selected', () => {
  const sb = sandbox('jalali', []);
  const day = sb._tpTodoCalMonthDays(sb._tpTodoCalCurYM())[10];
  sb._db.todos.push({ id: 1, date_jalali: day, category: 'personal', title: 'Past task' });
  sb._tpTodoCalDetail = true;
  const before = sb._tpTodoCalPanelHtml();
  assert.ok(before.includes(`class="tp-cal-cell is-past" onclick="_tpTodoCalPickDay('${day}')" aria-pressed="false"`));
  assert.ok(!before.includes('Past task'));
  sb._tpTodoSelectedDay = () => day;
  const after = sb._tpTodoCalPanelHtml();
  assert.ok(after.includes(`class="tp-cal-cell is-sel is-past" onclick="_tpTodoCalPickDay('${day}')" aria-pressed="true"`));
  assert.ok(after.includes('Past task'));
});

test('year panel renders 12 months; gregorian account uses gregorian months', () => {
  const sb = sandbox('jalali', sample);
  sb._tpTodoCalMode = 'year';
  const html = sb._tpTodoCalPanelHtml();
  assert.equal((html.match(/class="tp-yr-m[ "]/g) || []).length, 12);
  assert.match(html, /سال ۱۴۰۵/);
  const g = sandbox('gregorian', sample);
  g._tpTodoCalMode = 'month';
  const gh = g._tpTodoCalPanelHtml();
  assert.match(gh, /دسامبر ۲۰۲۶/);
  assert.equal((gh.match(/_tpTodoCalPickDay\('/g) || []).length, 31);
});

test('calendar page removed from navigation; old links open the month view', () => {
  assert.doesNotMatch(appHtml, /data-page="calendar"/);
  assert.match(app, /if \(currentPage === 'calendar'\) \{\s*currentPage = 'todolist';/);
  assert.match(todos, /class="tp-wk-month" onclick="_tpTodoCalSetMode\('month'\)"/);
});
