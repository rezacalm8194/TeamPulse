'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { mergeAllowedTeamTodos, todoForTeamMember, todoVisibleToTeamMember, ownStaffIdsForGrant } = require('../utils/teamTodoMerge');
const { reviewEvents } = require('../utils/todoReview');

const staff = [{ id: 1, name: 'رها', email: 'raha@x.test' }, { id: 2, name: 'هستی', email: 'hasti@x.test' }, { id: 3, name: 'امیر', email: 'amir@x.test' }];
const basic = ['todo_view_assigned', 'todo_complete_own', 'todo_report_own'];
const raha = { email: 'raha@x.test', staffId: '1', userId: 'u1', permissions: basic };
const hasti = { email: 'hasti@x.test', staffId: '2', userId: 'u2', permissions: basic };
const amir = { email: 'amir@x.test', staffId: '3', userId: 'u3', permissions: basic };
const open = { id: 10, title: 'تماس', assignee_id: 1, reviewer_id: 2, reviewer_name: 'هستی', done: false, status: 'pending', date_jalali: '1405/10/02', updated_at: '2026-12-23T08:00:00.000Z' };
const save = (todo, incoming, grant, op) => mergeAllowedTeamTodos({ todos: [todo], staff }, { todos: [incoming] }, grant, op).todos[0];
const tick = { ...open, done: true, done_at: '2026-12-23T09:00:00.000Z', updated_at: '2026-12-23T09:00:00.000Z' };
const waiting = save(open, { ...tick, status: 'pending_review' }, raha, 'complete');

test('a tick waits for the reviewer even when the client claims it is finished', () => {
  const forged = save(open, { ...tick, status: 'completed', reviewed_at: 'x', reviewed_by_name: 'هستی', reviewer_id: null }, raha, 'complete');
  assert.equal(forged.done, true);
  assert.equal(forged.status, 'pending_review');
  assert.equal(forged.reviewer_id, 2);
  assert.equal(forged.reviewed_at, undefined);
});

test('the doer cannot approve own work, not even with manager edit rights', () => {
  for (const permissions of [basic, [...basic, 'todo_edit_manager', 'todo_manage_staff']]) {
    const out = save(waiting, { ...waiting, status: 'completed', reviewer_id: null, updated_at: '2026-12-23T10:00:00.000Z' }, { ...raha, permissions }, 'edit');
    assert.equal(out.status, 'pending_review');
    assert.equal(out.reviewer_id, 2);
  }
  const self = { ...waiting, reviewer_id: 1 };
  assert.equal(save(self, { ...self, status: 'completed' }, raha, 'edit').status, 'pending_review');
});

test('the reviewer approves; only the answer is taken from the client', () => {
  const out = save(waiting, { ...waiting, title: 'عوض شد', status: 'completed', reviewed_by_name: 'هستی' }, hasti, 'edit');
  assert.equal(out.status, 'completed');
  assert.equal(out.title, 'تماس');
  assert.equal(out.reviewed_by_name, 'هستی');
  assert.equal(out.history.at(-1).action, 'reviewed');
  const both = { ...waiting, requires_approval: true };
  assert.equal(save(both, { ...both, status: 'completed' }, hasti, 'edit').status, 'pending_approval');
});

test('the reviewer sends it back with a reason, and the next tick waits again', () => {
  const none = save(waiting, { ...waiting, done: false, return_reason: ' ' }, hasti, 'edit');
  assert.equal(none, waiting);
  const back = save(waiting, { ...waiting, done: false, status: 'pending', return_reason: 'شماره اشتباه است' }, hasti, 'edit');
  assert.equal(back.done, false);
  assert.equal(back.return_count, 1);
  assert.equal(back.return_reason, 'شماره اشتباه است');
  assert.ok(back.history.at(-1).action === 'unchecked' && back.history.at(-1).created_at > waiting.done_at);
  const again = save(back, { ...back, done: true, status: 'completed', done_at: '2027-01-01T00:00:00.000Z' }, raha, 'complete');
  assert.equal(again.status, 'pending_review');
  assert.equal(again.return_reason, undefined);
  assert.equal(again.return_count, 1);
});

test('others and late answers change nothing', () => {
  assert.equal(save(waiting, { ...waiting, status: 'completed' }, amir, 'edit'), waiting);
  const done = { ...waiting, status: 'completed' };
  assert.equal(save(done, { ...done, done: false, return_reason: 'دیر' }, hasti, 'edit'), done);
  assert.equal(save(open, { ...open, done: true, status: 'completed' }, hasti, 'complete'), open);
});

test('a finished turn of a repeating task takes its rules from the series and can be sent back', () => {
  const root = { ...open, repeat: 'daily' };
  const snap = { ...tick, id: 11, repeat: 'none', recurrence_parent_id: 10, archived: true, _snapshot: true, _occurrence: true, status: 'completed', reviewer_id: null, reviewed_at: 'x' };
  const next = { ...root, date_jalali: '1405/10/03', updated_at: tick.updated_at };
  const out = mergeAllowedTeamTodos({ todos: [root], staff }, { todos: [snap, next] }, raha, 'complete').todos;
  const saved = out.find(t => t.id === 11);
  assert.equal(saved.status, 'pending_review');
  assert.equal(saved.reviewer_id, 2);
  assert.equal(saved.reviewed_at, undefined);
  const back = mergeAllowedTeamTodos({ todos: out, staff }, { todos: [{ ...saved, done: false, return_reason: 'ناقص' }] }, hasti, 'edit').todos;
  const row = back.find(t => t.id === 11);
  assert.deepEqual([row.done, row.archived, row._snapshot, back.length], [false, false, false, 2]);
});

test('the reviewer reads only the named task and not the money collected', () => {
  const ids = ownStaffIdsForGrant({ staff }, hasti);
  const row = { ...waiting, completion_settlement: { amount: 5 } };
  assert.equal(todoForTeamMember(row, hasti.email, basic, ids, ['clients']).completion_settlement, undefined);
  assert.equal(todoVisibleToTeamMember({ ...row, reviewer_id: 3 }, hasti.email, basic, ids, ['clients']), false);
  assert.ok(todoForTeamMember(row, raha.email, basic, ownStaffIdsForGrant({ staff }, raha), ['clients']).completion_settlement);
});

test('each change tells the right person once', () => {
  const kinds = (a, b) => reviewEvents([a], [b], [10]).map(e => e.kind);
  assert.deepEqual(kinds(open, waiting), ['review']);
  assert.deepEqual(kinds(waiting, { ...waiting, title: 'x' }), []);
  assert.deepEqual(kinds(waiting, { ...waiting, status: 'pending_approval' }), ['approval']);
  assert.deepEqual(kinds(waiting, { ...open, returned_at: 'now' }), ['returned']);
  assert.deepEqual(kinds(waiting, { ...waiting, status: 'completed' }), []);
});

test('a staff tick keeps the answers, files and collected money, cleaned', () => {
  const id = 'todo-att-' + 'a1'.repeat(12);
  const thumb = 'data:image/jpeg;base64,AAAA';
  const sent = {
    ...tick, status: 'pending_review',
    completion_answers: [{ id: 'c1', text: 'رسیدم', required: true, checked: true, extra: 1 }],
    report_attachment_name: 'a.jpg',
    report_attachments: [{ id, name: 'a.jpg', type: 'image/jpeg', size: 9, thumb, evil: 1 }, { id: "x');alert(1)", name: 'b' }, { id, name: 'dup' }],
    completion_settlement: { amount: 700, method: 'نقدی', status: 'recorded', payment_id: 55 },
  };
  const out = save(open, sent, raha, 'complete');
  assert.deepEqual(out.report_attachments, [{ id, name: 'a.jpg', type: 'image/jpeg', size: 9, at: '', thumb }]);
  assert.deepEqual(out.completion_answers, [{ id: 'c1', text: 'رسیدم', required: true, checked: true }]);
  assert.equal(out.completion_settlement.amount, 700);
  assert.deepEqual([out.completion_settlement.status, out.completion_settlement.payment_id], ['pending', null]);
  const bad = save(open, { ...sent, report_attachments: [{ id, name: 'x', thumb: 'data:image/svg+xml;base64,AAAA' }] }, raha, 'complete');
  assert.equal(bad.report_attachments[0].thumb, undefined);
  // After the tick the proof can no longer be swapped.
  const later = save(out, { ...out, report_attachments: [], updated_at: '2026-12-23T11:00:00.000Z', staff_report: 'x' }, raha, 'edit');
  assert.equal(later.report_attachments.length, 1);
  assert.equal(save(open, { ...open, partner_stage: 'accepted', updated_at: tick.updated_at }, raha, 'edit').partner_stage, 'accepted');
});
