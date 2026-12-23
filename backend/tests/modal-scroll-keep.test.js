// ۱۴۰۵/۱۰/۰۲: خروج از برنامه وسط پر کردن فرم نباید فرم را به بالا بپراند؛ جای فرم در همان لحظه خوانده می‌شود.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.resolve(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const at = app.indexOf('(function _initIOSModalKeyboardHook()');
const hook = app.slice(at, app.indexOf('})();', at) + 5);

function setup() {
  const on = {}, timers = [];
  const body = { scrollTop: 0, isConnected: true, items: [], contains: el => body.items.includes(el), getBoundingClientRect: () => ({ top: 50, bottom: 400 }) };
  const field = () => {
    const f = { tagName: 'INPUT', closest: () => body, rect: { top: 100, bottom: 140 }, scrolled: 0, getBoundingClientRect: () => f.rect, scrollIntoView: () => { f.scrolled++; } };
    body.items.push(f);
    return f;
  };
  const document = {
    hidden: false, activeElement: null, querySelector: () => body,
    addEventListener: (type, fn) => (on[type] = on[type] || []).push(fn),
    removeEventListener: (type, fn) => { on[type] = (on[type] || []).filter(x => x !== fn); },
  };
  vm.runInNewContext(hook, { window: {}, document, Math, setTimeout: fn => timers.push(fn), requestAnimationFrame: fn => fn() });
  const fire = (type, target) => (on[type] || []).slice().forEach(fn => fn({ target }));
  return { body, field, document, fire, flush: () => timers.splice(0).forEach(fn => fn()) };
}

test('leaving and returning keeps the form where the person was', () => {
  const { body, field, document, fire, flush } = setup();
  const f = document.activeElement = field();
  body._savedScrollTop = 0; // مقدار قدیمی زمان باز شدن کیبورد
  body.scrollTop = 900;
  fire('blur', f); flush();
  assert.equal(body.scrollTop, 900);
  document.hidden = true; fire('visibilitychange');
  body.scrollTop = 0; // مرورگر هنگام برگشت فرم را بالا برده
  document.hidden = false; fire('visibilitychange');
  assert.equal(body.scrollTop, 900);
  f.rect = { top: 700, bottom: 740 }; // پشت کیبورد
  flush();
  assert.equal(f.scrolled, 1);
});

test('touching the form after returning, or moving to another field, is not undone', () => {
  const { body, field, document, fire, flush } = setup();
  const a = document.activeElement = field(), b = field();
  body.scrollTop = 300;
  fire('blur', a); document.activeElement = b; body.scrollTop = 500; flush();
  assert.equal(body.scrollTop, 500);
  document.hidden = true; fire('visibilitychange');
  document.hidden = false; fire('visibilitychange');
  fire('touchstart', b); b.rect = { top: 700, bottom: 740 }; flush();
  assert.equal(b.scrolled, 0);
});

test('no stale position from keyboard opening is restored', () => {
  assert.doesNotMatch(app, /_savedScrollTop/);
});
