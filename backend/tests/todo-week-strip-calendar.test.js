// ۱۴۰۵/۰۹/۱۷: نوار هفته‌ی فهرست کارها باید از تقویم حساب پیروی کند (حساب میلادی → ماه و روز میلادی).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../app-todos.js'), 'utf8');
function body(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  return src.slice(start, src.indexOf('\n}\n', start) + 2);
}

test('week strip month and day numbers go through the account calendar', () => {
  const strip = body('_tpTodoWeekStripHtml');
  assert.doesNotMatch(strip, /JMONTHS/);
  assert.doesNotMatch(strip, /_jalaliParse\(d\)\[2\]/);
  assert.match(strip, /DateService\.monthOf/);
  assert.match(strip, /_tpTodoCalDayNum\(d\)/);
});

test('staff report day dots use the account calendar day number', () => {
  assert.doesNotMatch(src, /const day = _jalaliParse\(d\)\[2\];/);
});
