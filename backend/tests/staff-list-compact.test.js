const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const extra = fs.readFileSync(path.resolve(__dirname, '../../app-extra.js'), 'utf8').replace(/\r\n/g, '\n');
const cell = vm.runInNewContext(`(${extra.match(/function staffMonthPayHtml\([\s\S]*?\n\}/)[0]})`, { fmt: String, _curShort: () => 'ت' });

test('one cell tells what is left, partly paid, settled or unknown', () => {
  assert.match(cell({ remainingThisMonth: 9 }, false), /9 ت/);
  const part = cell({ remainingThisMonth: 4, paidThisMonthAmount: 5 }, false);
  assert.match(part, /4 ت/);
  assert.match(part, /پرداخت‌شده: 5/);
  assert.match(cell({ remainingThisMonth: 0, paidThisMonthAmount: 7 }, true), /تسویه ✓[\s\S]*7 ت/);
  assert.match(cell({ remainingThisMonth: 0 }, false), />0 ت</);
  const unknown = cell({ remainingThisMonth: 0, paidThisMonthAmount: 3, counts_missing: true }, false);
  assert.match(unknown, /کارکرد این ماه ثبت نشده/);
  assert.doesNotMatch(unknown, /تسویه/);
});
