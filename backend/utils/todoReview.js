'use strict';

// «بررسی همکار»: a staff member ticks a task, the named reviewer approves it or sends it back with a
// reason, and the owner gives the final approval when the task asks for it.
// These rules run on the server, so a changed client can never approve its own work.


const SETUP_FIELDS = ['reviewer_id', 'reviewer_email', 'reviewer_name', 'assignee_name', 'requires_approval'];
const RESULT_FIELDS = [
  'reviewed_at', 'reviewed_by', 'reviewed_by_name', 'approved_at', 'approved_by',
  'returned_at', 'returned_by_name', 'return_reason', 'return_count',
];
const text = (value, limit) => String(value ?? '').trim().slice(0, limit);

const needsReview = todo => !!(todo && (todo.reviewer_id || todo.requires_approval));
const waitingStatus = todo => (todo?.reviewer_id ? 'pending_review' : 'pending_approval');
const isWaiting = todo => !!todo?.done && (todo.status === 'pending_review' || todo.status === 'pending_approval');

function copyFields(target, source, fields) {
  fields.forEach(field => {
    if (source && Object.prototype.hasOwnProperty.call(source, field)) target[field] = source[field];
    else delete target[field];
  });
}

function startReview(todo) {
  ['reviewed_at', 'reviewed_by', 'reviewed_by_name', 'approved_at', 'approved_by', 'returned_at', 'returned_by_name', 'return_reason']
    .forEach(field => { delete todo[field]; });
  todo.status = waitingStatus(todo);
  return todo;
}

function isReviewer(todo, memberEmail, ownStaffIds) {
  if (!todo || !todo.reviewer_id) return false;
  if (ownStaffIds?.has(String(todo.reviewer_id))) return true;
  const email = text(todo.reviewer_email, 200).toLowerCase();
  return !!email && email === String(memberEmail || '').trim().toLowerCase();
}

// A teammate's save of a task that needs a review: who checks it and what was decided stay as the
// server has them, and a fresh tick always starts at «waiting».
function keepReviewRules(saved, old, { mayChangeSetup = false } = {}) {
  if (!saved || saved === old || (!needsReview(old) && !needsReview(saved))) return saved;
  const out = { ...saved };
  copyFields(out, old, RESULT_FIELDS);
  if (!mayChangeSetup) copyFields(out, old, SETUP_FIELDS);
  if (!needsReview(out)) return out;
  if (out.done && old.done) { out.status = old.status; return out; }
  if (out.done) return startReview(out);
  if (old.done) ['reviewed_at', 'reviewed_by', 'reviewed_by_name', 'approved_at', 'approved_by'].forEach(field => { delete out[field]; });
  return out;
}

// A finished turn of a repeating task is a new row; it takes its rules from the series, not the client.
function reviewSnapshot(snapshot, root) {
  if (!needsReview(root) && !needsReview(snapshot)) return snapshot;
  const out = { ...snapshot };
  copyFields(out, root, SETUP_FIELDS);
  copyFields(out, null, RESULT_FIELDS);
  return needsReview(out) ? startReview(out) : out;
}

// The reviewer's answer, built only from the stored row plus the yes/no and the reason.
function reviewerDecision(old, incoming, { userId, memberEmail, now = new Date() } = {}) {
  if (!old?.done || old.status !== 'pending_review' || !incoming) return old;
  const by = text(incoming.reviewed_by_name || incoming.returned_by_name || old.reviewer_name || memberEmail, 120);
  const at = now.toISOString();
  const row = (action, oldValue, newValue, time = at) => ({
    task_id: old.id, user_id: userId || memberEmail, user_name: by, action, old_value: oldValue, new_value: newValue, created_at: time,
  });
  const history = Array.isArray(old.history) ? old.history : [];
  if (!incoming.done) {
    const reason = text(incoming.return_reason, 500);
    if (!reason) return old;
    // Later than the tick itself, otherwise other devices would treat the tick as newer.
    const reopenedAt = new Date(Math.max(now.getTime(), (Date.parse(old.done_at || '') || 0) + 1)).toISOString();
    return {
      ...old,
      done: false, done_at: null, completedAt: null, completed_at: null, completed_by: '', completed_by_email: '',
      status: 'pending', archived: false, _snapshot: false,
      returned_at: at, returned_by_name: by, return_reason: reason, return_count: (Number(old.return_count) || 0) + 1,
      history: [...history, row('returned', 'pending_review', reason), row('unchecked', true, false, reopenedAt)],
      updated_at: reopenedAt,
    };
  }
  if (incoming.status !== 'completed' && incoming.status !== 'pending_approval') return old;
  const status = old.requires_approval ? 'pending_approval' : 'completed';
  return {
    ...old, status, reviewed_at: at, reviewed_by: userId || memberEmail, reviewed_by_name: by,
    history: [...history, row('reviewed', 'pending_review', status)],
    updated_at: new Date(Math.max(now.getTime(), (Date.parse(old.updated_at || '') || 0) + 1)).toISOString(),
  };
}

// What each person should hear about after a save.
function reviewEvents(previousTodos, nextTodos, ids) {
  const touched = new Set((ids || []).map(String));
  const before = new Map((previousTodos || []).map(todo => [String(todo?.id), todo]));
  const events = [];
  (nextTodos || []).forEach(todo => {
    if (!todo || !touched.has(String(todo.id))) return;
    const old = before.get(String(todo.id));
    if (isWaiting(todo) && !(isWaiting(old) && old.status === todo.status)) {
      events.push({ kind: todo.status === 'pending_review' ? 'review' : 'approval', todo });
    } else if (old?.done && !todo.done && todo.returned_at && todo.returned_at !== old.returned_at) {
      events.push({ kind: 'returned', todo });
    }
  });
  return events;
}

// Someone who sees a task only because they check it does not need the money part of it.
function reviewerView(todo) {
  if (!todo?.completion_settlement) return todo;
  const { completion_settlement: _hidden, ...rest } = todo;
  return rest;
}

module.exports = {
  needsReview, isWaiting, isReviewer, keepReviewRules, reviewSnapshot, reviewerDecision, reviewEvents, reviewerView,
};
