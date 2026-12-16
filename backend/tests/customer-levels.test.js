'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const app = read('app.js');
const extra = read('app-extra.js');

function functionText(source, name) {
  const match = source.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^}', 'm'));
  assert.ok(match, name);
  return match[0];
}

function levels(metrics, { by, families = [], custom = null } = {}) {
  const context = {
    window: {}, fa: String, fmt: String, _curLabel: () => '', localStorage: { getItem: () => null },
    _db: { students: metrics, families, meta: { customer_level_by: by, earner_custom: custom } },
    _isClientStudent: row => row.is_client !== false,
    _studentSummary: row => row, _familySummary: row => row, _customerMetrics: rows => rows,
  };
  vm.createContext(context);
  const start = extra.indexOf('const _EARNER_METRICS = {');
  const end = extra.indexOf('function _earnerPresetKey(');
  vm.runInContext(extra.slice(start, end).replace(/^const /gm, 'var ') +
    ['_earnerRankScore', '_rankEarners', '_mergeFamilyEarners', '_computeCustomerLevels'].map(name => functionText(extra, name)).join('\n'), context);
  return context._computeCustomerLevels();
}

const payer = (id, paid, rest = {}) => ({ id, name: 'c' + id, lname: '', paid, delay: 0, debt: 0, sessions: 1, ...rest });

test('top fifth is gold, the next 30 percent silver and the rest bronze', () => {
  const result = levels(Array.from({ length: 10 }, (_, i) => payer(i + 1, (10 - i) * 100)));
  assert.equal(result.by, 'money');
  assert.deepEqual([...result.levels.values()], ['gold', 'gold', 'silver', 'silver', 'silver', 'bronze', 'bronze', 'bronze', 'bronze', 'bronze']);
});

test('suppliers, archived people and people who never paid or met have no level', () => {
  const result = levels([payer(1, 500), payer(2, 400, { is_client: false }), payer(3, 300, { archived: true }), payer(4, 0, { sessions: 0 })]);
  assert.deepEqual([...result.levels.keys()], ['1']);
});

test('members of a shared account share one level', () => {
  const rows = [payer(1, 900, { family_id: 7 }), payer(2, 0, { family_id: 7 }), payer(3, 500), payer(4, 100), payer(5, 50), payer(6, 10)];
  const result = levels(rows, { families: [{ id: 7, name: 'f', totalBalance: 0 }] });
  assert.equal(result.levels.get('1'), 'gold');
  assert.equal(result.levels.get('2'), 'gold');
});

test('equal scores share a level and do not all become gold', () => {
  assert.deepEqual([...new Set(levels(Array.from({ length: 6 }, (_, i) => payer(i + 1, 100))).levels.values())], ['silver']);
});

test('an unknown or deleted basis falls back to the paid ranking', () => {
  assert.equal(levels([payer(1, 5)], { by: 'custom' }).by, 'money');
  assert.equal(levels([payer(1, 5)], { by: 'risk' }).by, 'money');
  assert.equal(levels([payer(1, 5)], { by: 'custom', custom: { name: 'x', w: { paid: 10 } } }).by, 'custom');
});

test('last contact uses the newest past event, a result or a finished task', () => {
  const context = {
    _db: {
      sessions: [{ student_id: 1, date_jalali: '100' }, { student_id: 1, date_jalali: '130' }],
      payments: [{ student_id: 2, date_jalali: '90' }], packages: [{ student_id: 2, start_date: '95' }],
      students: [{ id: 3, contact_history: [{ at: '118' }] }, { id: 5 }],
      todos: [{ student_id: 4, done: true, done_at: '119' }, { student_id: 2, done: false, date_jalali: '120' }],
    },
    _todayJalaliStr: () => '120', _jalaliDayNum: value => (value ? Number(value) : null), studentIsoJalali: value => value || '',
    _studentTodoDone: row => !!row.done, _studentTodoDate: row => row.date_jalali,
  };
  vm.createContext(context);
  vm.runInContext(functionText(app, '_customerQuietDaysIndex'), context);
  const days = context._customerQuietDaysIndex();
  assert.deepEqual([1, 2, 3, 4, 5].map(id => days.get(String(id))), [20, 25, 2, 1, undefined]);
});

test('«همه» clears every filter and is only marked active when none is on', () => {
  const context = { stuChip: 'debt', stuCatFilter: 'x', stuLevelFilter: 'gold', stuQuietDays: 30, setStuChip(value) { context.stuChip = value; } };
  vm.createContext(context);
  vm.runInContext(functionText(app, 'clearStuFilters'), context);
  context.clearStuFilters();
  assert.deepEqual([context.stuChip, context.stuCatFilter, context.stuLevelFilter, context.stuQuietDays], ['all', '', '', 0]);
  const bar = functionText(app, 'studentAccountChipBarHtml');
  assert.match(bar, /class="chip \$\{unfiltered \? 'active' : ''\}" onclick="clearStuFilters\(\)">همه</);
});
