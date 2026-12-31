'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function extractFn(src, name) {
  const re = new RegExp(`function ${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `function ${name} not found`);
  let depth = 0, i = src.indexOf('{', src.indexOf(')', m.index)), started = false;
  for (; i < src.length; i++) {
    if (src[i] === '{') { depth++; started = true; }
    else if (src[i] === '}') { depth--; if (started && depth === 0) return src.slice(m.index, i + 1); }
  }
  throw new Error(`unclosed function ${name}`);
}

test('KN-01: _instrValidateJalaliDate rejects impossible dates and accepts valid Jalali dates', () => {
  const extra = read('app-extra.js');
  const fnSrc = extractFn(extra, '_instrValidateJalaliDate');
  const ctx = {};
  vm.runInNewContext(fnSrc + '; this.fn = _instrValidateJalaliDate;', ctx);
  const valid = ctx.fn;

  assert.equal(valid(''), true);
  assert.equal(valid('1405/10/09'), true);
  assert.equal(valid('۱۴۰۵/۱۰/۰۹'), true);
  assert.equal(valid('1405/12/29'), true);
  assert.equal(valid('1405/13/40'), false);
  assert.equal(valid('۱۴۰۵/۱۳/۴۰'), false);
  assert.equal(valid('1405/01/32'), false);
  assert.equal(valid('1405/12/30'), false); // 1405 is non-leap
  assert.equal(valid('1403/12/30'), true);  // 1403 is leap
});

test('KN-02 & KN-04: Knowledge Center search indexes attachments and normalizes Persian/Latin/separator numbers', () => {
  const extra = read('app-extra.js');
  assert.match(extra, /n\.attachments\.some\(a\s*=>\s*_matchesField\(a\?\.name/);
  assert.match(extra, /const _stripSeps\s*=/);
  assert.match(extra, /qPureNum/);
  assert.match(extra, /\(\?<!\\\\d\)/);
});

test('KN-03: _instrEdToTodo suspends autosave so unsaved title changes are not silently committed', () => {
  const extra = read('app-extra.js');
  assert.match(extra, /if\s*\(_instrEdDirty\(ed\)\)\s*ed\.suspendAutoSave\s*=\s*true/);
  assert.match(extra, /!ed\.suspendAutoSave\s*&&\s*ed\.id\s*!=\s*null/);
  assert.match(extra, /if\s*\(ed\.suspendAutoSave\s*&&\s*_instrEdDirty\(ed\)\)/);
});

test('KN-05: Markdown aligned table separator row with colons is not rendered as a data row', () => {
  const app = read('app.js');
  assert.match(app, /const sepRe\s*=\s*\/\^\\\|\(\?:\\s\*:\?-\{1,\}:\?\\s\*\\\|\)\+\$\//);
  const sepRe = /^\|(?:\s*:?-{1,}:?\s*\|)+$/;
  assert.equal(sepRe.test('|---|---|---|'), true);
  assert.equal(sepRe.test('|---|---:|---|'), true);
  assert.equal(sepRe.test('|:---|:---:|---:|'), true);
  assert.equal(sepRe.test('| کالا | مقدار | واحد |'), false);
});

test('KN-06, KN-07, KN-08: literal title keeps تاریخ, duration syncs preview, and saveAddTodo keeps currentPage', () => {
  const todos = read('app-todos.js');
  const fnSrc = extractFn(todos, '_cleanQuickTodoTitle');
  const ctx = {};
  vm.runInNewContext(fnSrc + '; this.fn = _cleanQuickTodoTitle;', ctx);
  assert.equal(ctx.fn('QA کپی مستقل ـ تست تاریخ', { hadDate: false, hadTime: false, hadDuration: false }), 'QA کپی مستقل ـ تست تاریخ');
  assert.equal(ctx.fn('تست ساعت ۱۰', { hadDate: false, hadTime: true, hadDuration: false }), 'تست ۱۰');

  assert.match(todos, /function _onTodoDurationChange\(\)/);
  assert.match(todos, /currentPage !== 'todolist'\s*\?\s*renderPage\(\)\s*:\s*renderTodoList\(\)/);
});
