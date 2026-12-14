// ۱۴۰۵/۰۹/۱۷ — تقویم ماه/سال فهرست کارها: هر دو پیکان قبل/بعد + ورق زدن نرم با کشیدن انگشت.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '../..');
const src = fs.readFileSync(path.join(ROOT, 'app-todos.js'), 'utf8');
function fn(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  return src.slice(start, src.indexOf('\n}\n', start) + 2);
}

test('calendar header always renders both previous and next arrows', () => {
  const panel = fn('_tpTodoCalPanelHtml');
  assert.match(panel, /class="tp-cal-arrow" onclick="_tpTodoCalGo\(-1\)"/);
  assert.match(panel, /class="tp-cal-arrow" onclick="_tpTodoCalGo\(1\)"/);
  assert.match(panel, /<svg/);
  assert.match(panel, /id="tp-cal-body"/);
  assert.match(panel, /ontouchmove="_tpTodoCalTouchMove\(event\)"/);
});

function sandbox(dir = 'rtl') {
  const shifts = [];
  const body = { style: {}, classList: { remove() {} }, addEventListener(_e, f) { this._end = f; } };
  const ctx = {
    document: { documentElement: { getAttribute: () => dir }, getElementById: () => body },
    window: { matchMedia: () => ({ matches: false }) },
    setTimeout: f => f(), Date, Math, String,
    _tpTodoCalBusy: false, _tpTodoCalSlideIn: 0, _tpTodoCalDrag: null,
    _tpTodoCalShift: d => shifts.push(d),
  };
  vm.createContext(ctx);
  vm.runInContext(['_tpTodoCalRtl', '_tpTodoCalReducedMotion', '_tpTodoCalGo', '_tpTodoCalTouchStart', '_tpTodoCalTouchMove', '_tpTodoCalTouchEnd'].map(fn).join('\n'), ctx);
  return { ctx, shifts, body };
}
const t = (x, y) => ({ touches: [{ clientX: x, clientY: y }] });

test('arrows move to previous and next month with a slide', () => {
  const { ctx, shifts, body } = sandbox();
  ctx._tpTodoCalGo(-1);
  ctx._tpTodoCalGo(1);
  assert.deepEqual(shifts, [-1, 1]);
  assert.match(body.style.transform, /translateX/);
});

test('swipe: RTL right = next month, left = previous; vertical scroll is ignored', () => {
  const { ctx, shifts } = sandbox('rtl');
  ctx._tpTodoCalTouchStart(t(100, 300)); ctx._tpTodoCalTouchMove(t(200, 305)); ctx._tpTodoCalTouchEnd();
  ctx._tpTodoCalTouchStart(t(250, 300)); ctx._tpTodoCalTouchMove(t(150, 305)); ctx._tpTodoCalTouchEnd();
  ctx._tpTodoCalTouchStart(t(200, 300)); ctx._tpTodoCalTouchMove(t(210, 400)); ctx._tpTodoCalTouchEnd();
  assert.deepEqual(shifts, [1, -1]);
});

test('swipe in the English (LTR) layout: left = next month', () => {
  const { ctx, shifts } = sandbox('ltr');
  ctx._tpTodoCalTouchStart(t(250, 300)); ctx._tpTodoCalTouchMove(t(150, 305)); ctx._tpTodoCalTouchEnd();
  assert.deepEqual(shifts, [1]);
});

test('cancelled swipes reset the drag without changing months', () => {
  const { ctx, shifts, body } = sandbox();
  ctx._tpTodoCalTouchStart(t(100, 300));
  ctx._tpTodoCalTouchMove(t(200, 305));
  ctx._tpTodoCalTouchEnd({ type: 'touchcancel' });
  assert.deepEqual(shifts, []);
  assert.equal(body.style.transform, '');
});

test('picking a day updates the checklist selection and keeps the month visible', () => {
  const month = { y: 1405, m: 9 };
  const selected = [];
  const ctx = {
    DateService: { monthOf: () => month },
    _tpTodoCalMode: 'year',
    _tpTodoSelectDay: day => selected.push(day),
  };
  vm.createContext(ctx);
  vm.runInContext(fn('_tpTodoCalPickDay'), ctx);
  ctx._tpTodoCalPickDay('1405/09/23');
  assert.equal(ctx._tpTodoCalMode, 'month');
  assert.equal(ctx._tpTodoCalYM, month);
  assert.deepEqual(selected, ['1405/09/23']);
});
