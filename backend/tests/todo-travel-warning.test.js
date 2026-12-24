// ۱۴۰۵/۱۰/۰۴: هشدار رفت‌وآمد بین دو کار با آدرس متفاوت (فقط هشدار؛ چیزی ذخیره یا به سرویس نقشه فرستاده نمی‌شود)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const todos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');
function fn(source, name) {
  const at = source.search(new RegExp(`function ${name}\\(`));
  assert.ok(at >= 0, name);
  let depth = 0;
  for (let i = source.indexOf(') {', at) + 2; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(at, i + 1);
  }
  throw Error(name);
}
const place = v => ({ form: { fields: [{ id: 'l', type: 'location' }] }, form_values: { l: v } });
function load(rows = [], saved = null) {
  const store = { tp_travel_min: saved };
  const c = vm.createContext({
    Date, fa: String, _db: { todos: rows }, _todayJalaliStr: () => '1405/10/01',
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    _todoScheduledDate: t => t.date_jalali, _todoFormLocation: t => t.form_values?.l || '',
  });
  for (const n of ['div', 'mod', 'enDigits', 'jalaliToGregorian', 'gregorianToJalali', '_jalaliParse', '_jalaliKey', '_formatJalali', '_todoDurationMinutes']) vm.runInContext(fn(app, n), c);
  vm.runInContext(todos.slice(todos.indexOf('const _QUICK_TODO_NEAR_MIN'), todos.indexOf('function openAddTodo(')), c);
  return c;
}
const D = '1405/10/09';
const first = { id: 1, title: 'آیشه', date_jalali: D, time: '14:00', duration_min: 60, ...place('دبی مارینا') };
const kinds = (c, item) => [...c._quickTodoConflicts({ dateJalali: D, durationMin: 60, ...item }, {})].map(x => [x.kind, x.gap, x.need]);

test('two addresses too close in time warn; enough time, same address or no address do not', () => {
  const c = load([first]);
  assert.deepEqual(kinds(c, { time: '15:20', place: 'ام القوین' }), [['travel', 20, 45]]);
  assert.deepEqual(kinds(c, { time: '15:00', place: 'ام القوین' }), [['travel', 0, 45]]);
  assert.deepEqual(kinds(c, { time: '12:30', place: 'ام القوین' }), [['travel', 30, 45]]); // پیش از کار دیگر
  assert.deepEqual(kinds(c, { time: '15:45', place: 'ام القوین' }), []);
  assert.deepEqual(kinds(c, { time: '15:20', place: ' دبي  مارینا ' }), []);
  assert.deepEqual(kinds(c, { time: '15:20' }), []);
  assert.deepEqual(kinds(c, { time: '15:10' }), [['near', 10, undefined]]);
  assert.deepEqual(kinds(c, { time: '14:30', place: 'ام القوین' }), [['overlap', undefined, undefined]]);
});

test('the chosen minutes are used, and 0 turns the warning off', () => {
  assert.deepEqual(kinds(load([first], '90'), { time: '16:00', place: 'شارجه' }), [['travel', 60, 90]]);
  assert.deepEqual(kinds(load([first], '0'), { time: '15:20', place: 'شارجه' }), []);
});

test('links with coordinates are estimated; short links fall back to the chosen minutes', () => {
  const c = load();
  const marina = 'https://www.google.com/maps/@25.0805,55.1403,15z';
  const uaq = 'https://www.google.com/maps/place/X/data=!3d25.5647!4d55.5532';
  const far = c._tpTravelNeed(marina, uaq);
  assert.ok(far.estimated && far.need >= 120 && far.need <= 190, String(far.need));
  assert.equal(c._tpTravelNeed(marina, 'https://maps.google.com/?q=25.0806,55.1404'), null);
  const a = 'https://maps.app.goo.gl/AAA?g_st=ac', b = 'https://maps.app.goo.gl/BBB';
  assert.deepEqual({ ...c._tpTravelNeed(a, b) }, { need: 45, estimated: false });
  assert.equal(c._tpTravelNeed(a, 'تالار https://maps.app.goo.gl/AAA'), null);
});
