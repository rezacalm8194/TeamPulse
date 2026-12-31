const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rootDir = path.resolve(__dirname, '..', '..');
const todosJs = fs.readFileSync(path.join(rootDir, 'app-todos.js'), 'utf8');
const extraJs = fs.readFileSync(path.join(rootDir, 'app-extra.js'), 'utf8');

function extractFunction(src, name) {
  const idx = src.indexOf(`function ${name}(`);
  assert.notEqual(idx, -1, `Could not find function ${name}`);
  const bodyStart = src.indexOf('{', idx);
  let depth = 0;
  for (let i = bodyStart; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(idx, i + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

test('F01: _isValidTodoJalaliDate rejects impossible dates (1405/13/40, 1405/10/31, 1405/12/30) and accepts valid ones', () => {
  const fnSrc = extractFunction(todosJs, '_isValidTodoJalaliDate');
  const ctx = {
    enDigits: s => String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),
    _jalaliDaysInMonth: (y, m) => (m <= 6 ? 31 : m <= 11 ? 30 : 29), // 1405 is non-leap
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  assert.equal(ctx._isValidTodoJalaliDate('1405/13/40'), false);
  assert.equal(ctx._isValidTodoJalaliDate('1405/10/31'), false);
  assert.equal(ctx._isValidTodoJalaliDate('1405/12/30'), false);
  assert.equal(ctx._isValidTodoJalaliDate('1405/10/30'), true);
  assert.equal(ctx._isValidTodoJalaliDate('1405/12/29'), true);
  assert.equal(ctx._isValidTodoJalaliDate(''), true);
});

test('F02: _cleanQuickTodoTitle preserves "پایان روز" without stripping "روز"', () => {
  const fnSrc = extractFunction(todosJs, '_cleanQuickTodoTitle');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);

  assert.equal(ctx._cleanQuickTodoTitle('QA PLAN کنترل پایان روز'), 'QA PLAN کنترل پایان روز');
});

test('F03, F04 & F05: subtasks re-paint via innerHTML (CSP-safe), future recurring occurrences start unchecked, and archive restore syncs', () => {
  // F03: no outerHTML in _paintTodoSubtasks (uses tmp.innerHTML + replaceWith)
  const paintSrc = extractFunction(todosJs, '_paintTodoSubtasks');
  assert.doesNotMatch(paintSrc, /\.outerHTML\s*=/);
  assert.match(paintSrc, /tmp\.innerHTML = html;/);

  // F04: future recurring occurrences show 0 done subtasks
  const progSrc = extractFunction(todosJs, '_todoSubtaskProgress');
  const ctx = { _todoSubtasks: t => t.subtasks || [] };
  vm.createContext(ctx);
  vm.runInContext(progSrc, ctx);
  assert.deepEqual({ ...ctx._todoSubtaskProgress({ _occurrence: true, subtasks: [{ done: true }, { done: false }] }) }, { total: 2, done: 0 });
  assert.deepEqual({ ...ctx._todoSubtaskProgress({ _occurrence: false, subtasks: [{ done: true }, { done: false }] }) }, { total: 2, done: 1 });

  // F05: _restoreTodo resets status, stamps updated_at, and calls _syncTodoDelta
  const restoreSrc = extractFunction(todosJs, '_restoreTodo');
  assert.match(restoreSrc, /t\.status = 'pending';/);
  assert.match(restoreSrc, /t\.updated_at = new Date\(\)\.toISOString\(\);/);
  assert.match(restoreSrc, /_syncTodoDelta\(t, 'edit'\)/);
});

test('F07, F08 & F09: goal journey includes archived recurring occurrences, 99% goal does not say تازه شروع شده, and habit last-done sorts by date', () => {
  // F07
  assert.match(extraJs, /const linkedAll = \(_db\.todos \|\| \[\]\)\.filter\(t => t && Number\(t\.goal_id\) === Number\(id\) && t\.done/);
  // F08
  const paceSrc = extractFunction(extraJs, '_goalPace');
  const ctx = {
    _isGoalAchieved: () => false,
    _goalDaysLeft: () => 20,
    _formatDaysLeft: d => `${d} روز`,
  };
  vm.createContext(ctx);
  vm.runInContext(paceSrc, ctx);
  const p99 = ctx._goalPace({ progress: 99, deadline: '1405/10/30', created_at: new Date().toISOString() });
  assert.equal(p99.label, 'آماده ثبت دستاورد');
  assert.match(extraJs, /avgActiveProgress != null \? `\$\{fa\(avgActiveProgress\)\}٪` : '—'/);

  // F09: _habitLastDone uses max habit date, not latest logged_at
  const lastSrc = extractFunction(extraJs, '_habitLastDone');
  const hctx = {
    _habitsInit: () => {},
    _db: {
      habit_logs: [
        { habit_id: 1, date: '1405/10/09', done: true, logged_at: '2026-12-30T10:00:00Z' },
        { habit_id: 1, date: '1405/10/05', done: true, logged_at: '2026-12-30T18:00:00Z' }, // retroactive!
      ],
    },
    _todayJalaliStr: () => '1405/10/09',
    _jalaliKey: d => Number(String(d || '').replace(/\//g, '')),
    _timeZoneParts: () => ({ hour: 13, minute: 30 }),
    _jalaliOrdinal: d => Number(String(d || '').split('/')[2]),
  };
  vm.createContext(hctx);
  vm.runInContext(lastSrc, hctx);
  assert.match(hctx._habitLastDone(1), /^امروز/);
});
