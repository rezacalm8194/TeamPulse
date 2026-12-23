'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../../app-todos.js'), 'utf8');
const slice = (from, to) => { const s = src.indexOf(from), e = src.indexOf(to, s); assert.ok(s >= 0 && e > s, from); return src.slice(s, e); };
const ago = days => new Date(Date.now() - days * 86400000).toISOString();

function page(rows, guest = false) {
  const ctx = vm.createContext({
    localStorage: { getItem: () => null, setItem() {} },
    _jalaliToday: () => 14051002, _jalaliKey: d => Number(String(d || '').replace(/\D/g, '')) || 0,
    _todoScheduledDate: t => t.date || '', _todoDoneDayKey: t => t.doneKey || 0,
    _todoIsOverdue: (t, k) => !t.done && !t.archived && !!t.date && Number(t.date.replace(/\D/g, '')) < k,
    _todoAwaitingReview: t => !!t.done && /^pending_/.test(t.status), _isTeamGuest: () => guest,
    _todoCanDecideReview: t => /^pending_/.test(t.status) && (!guest || t.reviewer_id === 9),
    _todoReviewLate: t => Date.now() - Date.parse(t.done_at) > 86400000,
    _todoStaffReportSource: id => rows.filter(t => id === 'all' || String(t.assignee_id) === String(id)),
    _uniqueTodoStaffDoneItems: x => x,
  });
  vm.runInContext(slice('let _teamReview = {', 'function _teamReviewRowHtml('), ctx);
  return ctx;
}
const ids = g => JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map(t => t.id)]))));

const rows = [
  { id: 1, assignee_id: 1, done: true, status: 'pending_approval', done_at: ago(0.1) },
  { id: 2, assignee_id: 1, done: true, status: 'pending_review', done_at: ago(0.1) },
  { id: 3, assignee_id: 2, done: true, status: 'pending_review', done_at: ago(2) },
  { id: 4, assignee_id: 1, done: false, status: 'pending', date: '1405/09/20', return_reason: 'تار' },
  { id: 5, assignee_id: 2, done: false, status: 'pending', date: '1405/09/20' },
  { id: 6, assignee_id: 1, done: true, status: 'completed', done_at: ago(3), archived: true, date: '1405/09/29', doneKey: 14050929, reviewed_at: 'x' },
  { id: 7, assignee_id: 1, done: true, status: 'completed', done_at: ago(20), archived: true },
  { id: 8, assignee_id: 1, done: false, status: 'pending', date: '1405/10/05' },
];

test('each task lands in exactly one group and late reviews move to the manager', () => {
  const ctx = page(rows);
  assert.deepEqual(ids(ctx._teamReviewGroups('all')), { action: [3, 1], peer: [2], returned: [4], overdue: [5], done: [6] });
  assert.deepEqual(ids(ctx._teamReviewGroups('2')), { action: [3], peer: [], returned: [], overdue: [5], done: [] });
  vm.runInContext("_teamReview.range = 'month'", ctx);
  assert.deepEqual(ids(ctx._teamReviewGroups('all')).done, [6, 7]);
});

test('a teammate who manages staff only gets the tasks they may decide on', () => {
  assert.deepEqual(ids(page(rows, true)._teamReviewGroups('all')).action, []);
});

test('quality counts only what can be measured', () => {
  const q = page([])._teamReviewQuality;
  assert.deepEqual({ ...q([]) }, { onTime: null, first: null });
  assert.deepEqual({ ...q([
    { date: '1405/10/01', doneKey: 14051001, reviewed_at: 'x' },
    { date: '1405/10/01', doneKey: 14051002, reviewed_at: 'x', return_count: 1 },
    { date: '', doneKey: 14051002 },
  ]) }, { onTime: 50, first: 50 });
});
