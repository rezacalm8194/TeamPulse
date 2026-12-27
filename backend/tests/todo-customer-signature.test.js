'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { mergeAllowedTeamTodos, sanitizeCustomerSignature } = require('../utils/teamTodoMerge');
const { diffTodos } = require('../utils/todoAudit');

const root = path.join(__dirname, '..', '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const todosSrc = read('app-todos.js');
const appSrc = read('app.js');
const css = read('app.css');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const WEBP = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
const sign = (name = 'سارا احمدی', url = PNG) => ({ data_url: url, signer_name: name, signed_at: '2026-12-27T09:00:00.000Z', stroke_count: 3 });

const staff = [{ id: 1, name: 'رها', email: 'raha@x.test' }, { id: 2, name: 'هستی', email: 'hasti@x.test' }];
const basic = ['todo_view_assigned', 'todo_complete_own', 'todo_report_own'];
const raha = { email: 'raha@x.test', staffId: '1', userId: 'u1', permissions: basic };
const hasti = { email: 'hasti@x.test', staffId: '2', userId: 'u2', permissions: basic };
const open = { id: 10, title: 'نصب', assignee_id: 1, done: false, status: 'pending', requires_signature: 'required', date_jalali: '1405/10/06', updated_at: '2026-12-27T08:00:00.000Z' };
const tick = { ...open, done: true, status: 'completed', done_at: '2026-12-27T09:00:00.000Z', updated_at: '2026-12-27T09:00:00.000Z' };
const merge = (todos, incoming, grant, op) => mergeAllowedTeamTodos({ todos, staff }, { todos: incoming }, grant, op).todos;
const save = (todo, incoming, grant, op) => merge([todo], [incoming], grant, op)[0];

test('sanitizeCustomerSignature accepts a real PNG or WebP and rebuilds it from known fields', () => {
  assert.deepEqual(sanitizeCustomerSignature({ ...sign(), evil: 1 }), sign());
  assert.equal(sanitizeCustomerSignature(sign('x', WEBP)).data_url, WEBP);
  const long = sanitizeCustomerSignature({ ...sign('  <b>' + 'ن'.repeat(300)), signed_at: 'دیروز', stroke_count: -4 }, { now: new Date('2026-12-27T10:00:00.000Z') });
  assert.equal(long.signer_name.length, 120);
  assert.doesNotMatch(long.signer_name, /[<>]/);
  assert.equal(long.signed_at, '2026-12-27T10:00:00.000Z');
  assert.equal(long.stroke_count, 0);
});

test('sanitizeCustomerSignature refuses unsafe addresses, fake pictures and big files', () => {
  const bad = [
    'javascript:alert(1)', 'https://evil.test/a.png', 'data:text/html;base64,PHNjcmlwdD4=',
    'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,/9j/4AAQ', PNG + '" onerror="alert(1)', PNG + '\n',
    'data:image/png;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==', 'data:image/png;base64,', '', null, 7, {},
  ];
  bad.forEach(url => assert.equal(sanitizeCustomerSignature(sign('x', url)), null, String(url)));
  [null, undefined, 'x', [], {}].forEach(value => assert.equal(sanitizeCustomerSignature(value), null));
  const head = 'data:image/png;base64,iVBORw0KGgoA';
  assert.ok(sanitizeCustomerSignature(sign('x', head + 'A'.repeat(100 * 1024 - head.length))));
  assert.equal(sanitizeCustomerSignature(sign('x', head + 'A'.repeat(100 * 1024))), null);
});

test('a staff signature on own task is kept, with the tick, without it, and by report-only staff', () => {
  assert.deepEqual(save(open, { ...tick, customer_signature: sign() }, raha, 'complete').customer_signature, sign());
  // Unfinished subtasks keep the task open; the signature is already taken and must not be lost.
  const held = save(open, { ...open, customer_signature: sign(), updated_at: tick.updated_at }, raha, 'edit');
  assert.equal(held.done, false);
  assert.deepEqual(held.customer_signature, sign());
  const reportOnly = { ...raha, permissions: ['todo_view_assigned', 'todo_report_own'] };
  const reported = save(open, { ...tick, customer_signature: sign(), staff_report: 'شد' }, reportOnly, 'edit');
  assert.equal(reported.done, false);
  assert.deepEqual(reported.customer_signature, sign());
  // An old app version that knows nothing about signatures does not erase one.
  assert.deepEqual(save(held, tick, raha, 'complete').customer_signature, sign());
  assert.equal('customer_signature' in save(open, { ...tick, customer_signature: sign('x', 'javascript:1') }, raha, 'complete'), false);
});

test('staff cannot change what the manager asked for or a signature already taken', () => {
  const eased = save(open, { ...tick, requires_signature: 'none' }, raha, 'complete');
  assert.equal(eased.requires_signature, 'required');
  assert.equal(save(open, { ...open, requires_signature: 'none', title: 'x', updated_at: tick.updated_at }, raha, 'edit').requires_signature, 'required');
  const done = save(open, { ...tick, customer_signature: sign() }, raha, 'complete');
  const later = { ...done, updated_at: '2026-12-27T11:00:00.000Z', staff_report: 'x' };
  assert.deepEqual(save(done, { ...later, customer_signature: sign('جعلی') }, raha, 'edit').customer_signature, sign());
  assert.deepEqual(save(done, { ...later, customer_signature: null }, raha, 'edit').customer_signature, sign());
  // Unticking and ticking again is not a way around it, but a task sent back for a fix may be signed again.
  const reopened = save(done, { ...open, customer_signature: sign('جعلی'), updated_at: later.updated_at }, raha, 'reopen');
  assert.deepEqual(reopened.customer_signature, sign());
  const returned = { ...done, done: false, status: 'pending', returned_at: '2026-12-27T10:00:00.000Z', return_reason: 'ناقص' };
  assert.equal(save(returned, { ...tick, customer_signature: sign('دوباره') }, raha, 'complete').customer_signature.signer_name, 'دوباره');
  const manager = { ...raha, permissions: [...basic, 'todo_edit_manager'] };
  assert.equal(save(done, { ...later, customer_signature: sign('اصلاح') }, manager, 'edit').customer_signature.signer_name, 'اصلاح');
  assert.equal(save(done, { ...later, requires_signature: 'optional' }, manager, 'edit').requires_signature, 'optional');
  const unsafe = save(done, { ...later, requires_signature: 'x', customer_signature: sign('x', 'javascript:1') }, manager, 'edit');
  assert.deepEqual([unsafe.customer_signature, unsafe.requires_signature], [sign(), 'required']);
});

test('nobody signs a task that is not theirs, even by naming themselves in the request', () => {
  assert.equal(save(open, { ...tick, customer_signature: sign() }, hasti, 'complete'), open);
  const claimed = save(open, { ...tick, assignee_id: 2, customer_signature: sign() }, hasti, 'complete');
  assert.equal(claimed.customer_signature, undefined);
});

test('a repeating task keeps the signature on its finished turn and starts the next one clean', () => {
  const series = { ...open, repeat: 'daily' };
  const snap = { ...tick, id: 11, repeat: 'none', recurrence_parent_id: 10, archived: true, _snapshot: true, _occurrence: true, requires_signature: 'none', customer_signature: sign() };
  const next = { ...series, date_jalali: '1405/10/07', customer_signature: null, updated_at: tick.updated_at };
  const out = merge([series], [snap, next], raha, 'complete');
  assert.deepEqual(out.find(t => t.id === 11).customer_signature, sign());
  assert.equal(out.find(t => t.id === 11).requires_signature, 'required');
  assert.ok(!out.find(t => t.id === 10).customer_signature);
  const held = merge([{ ...series, customer_signature: sign() }], [snap, next], raha, 'complete');
  assert.equal(held.find(t => t.id === 10).customer_signature, null);
  const unsafe = merge([series], [{ ...snap, customer_signature: sign('x', 'javascript:1') }, next], raha, 'complete');
  assert.equal(unsafe.find(t => t.id === 11).customer_signature, null);
  const own = { ...raha, permissions: [...basic, 'todo_create_self'] };
  assert.equal(merge([], [{ ...open, id: 12, customer_signature: sign('x', 'javascript:1') }], own, 'create')[0].customer_signature, null);
});

test('the activity log records the change without the picture', () => {
  const log = JSON.stringify(diffTodos([open], [{ ...open, requires_signature: 'none', customer_signature: sign() }]));
  assert.match(log, /requires_signature/);
  assert.match(log, /customer_signature/);
  assert.ok(!log.includes('base64'));
});

// ── برنامه ──
function slice(src, from, to) {
  const start = src.indexOf(from);
  assert.ok(start >= 0, 'missing ' + from);
  const end = src.indexOf(to, start);
  assert.ok(end > start, 'missing ' + to);
  return src.slice(start, end);
}

function client(todo, { guest = true, perms = [], url = PNG } = {}) {
  const calls = [];
  const g = { fillRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {} };
  const canvas = { width: 480, height: 180, getContext: () => g, toDataURL: type => (calls.push(type), url), setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 240, height: 90 }) };
  const name = { value: ' سارا احمدی ' };
  const toasts = [];
  const done = [];
  const ctx = {
    _db: { todos: [todo], students: [{ id: 5, name: 'سارا', lname: 'احمدی' }] },
    _todoCustomerById: id => ctx._db.students.find(s => s.id === id) || null,
    _isTeamGuest: () => guest, _teamPerm: p => perms.includes(p), _teamEmail: () => '',
    _todoAssigneeLabel: () => '', escapeHtml: s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    showToast: (text, type) => toasts.push([text, type]), closeModal() {}, fa: String,
    openModal: (title, html) => { ctx.html = html; },
    document: { activeElement: null, querySelectorAll: () => [], getElementById: id => (id === 'todo-sign-canvas' ? canvas : id === 'todo-sign-name' ? name : null) },
  };
  vm.createContext(ctx);
  vm.runInContext(slice(todosSrc, 'function _todoCompletionRequiresForm(', 'function _todoCompletePointerDown(') + slice(todosSrc, 'function _todoCompletionSummaryHtml(', '// ── «بررسی همکار»') +
    slice(todosSrc, 'function _openTodoCompletionReport(', 'function _todoAddHistory('), ctx);
  ctx._completeTodoWithReport = t => done.push(t.id);
  const ev = (x, y, id = 1) => ({ clientX: x, clientY: y, pointerId: id, button: 0, preventDefault() {} });
  const draw = (...points) => {
    ctx._todoSignDown(ev(...points[0]), canvas);
    points.slice(1).forEach(p => ctx._todoSignMove(ev(...p), canvas));
    ctx._todoSignUp(ev(0, 0), canvas);
  };
  return { ctx, canvas, toasts, done, draw, calls, ev };
}

test('a required signature blocks finishing until a line is drawn', () => {
  const todo = { id: 7, title: 'نصب', student_id: 5, requires_signature: 'required' };
  const c = client(todo);
  assert.equal(c.ctx._todoCompletionRequiresForm(todo), true);
  assert.equal(c.ctx._todoCompletionRequiresForm({ requires_signature: 'none' }), false);
  c.ctx._openTodoCompletionReport(7);
  assert.match(c.ctx.html, /touch-action: none/);
  assert.match(c.ctx.html, /انجام و تحویل کار مورد تأیید است/);
  assert.match(c.ctx.html, /value="سارا احمدی"/);
  c.ctx._submitTodoCompletionReport(7);
  c.draw([10, 10]);
  c.ctx._submitTodoCompletionReport(7);
  assert.deepEqual(c.toasts.map(t => t[1]), ['error', 'error']);
  assert.match(c.toasts[0][0], /دریافت امضای مشتری برای پایان این کار الزامی است/);
  assert.equal(c.done.length, 0);
  c.draw([10, 10], [60, 40]);
  c.ctx._clearTodoSignature();
  c.ctx._submitTodoCompletionReport(7);
  assert.equal(c.done.length, 0);
  c.draw([10, 10], [60, 40]);
  c.draw([20, 10], [70, 40]);
  c.ctx._submitTodoCompletionReport(7);
  assert.deepEqual(c.done, [7]);
  assert.deepEqual(c.calls, ['image/png']);
  assert.equal(todo.customer_signature.stroke_count, 2);
  assert.equal(todo.customer_signature.signer_name, 'سارا احمدی');
  assert.deepEqual(sanitizeCustomerSignature({ ...todo.customer_signature }), { ...todo.customer_signature });
});

test('an optional signature may stay empty, and the pad can be opened by hand', () => {
  const todo = { id: 7, title: 'x', requires_signature: 'optional' };
  const c = client(todo);
  c.ctx._submitTodoCompletionReport(7);
  assert.deepEqual([c.done.length, 'customer_signature' in todo], [1, false]);
  const plain = client({ id: 8, title: 'x', requires_report: 'optional' });
  plain.ctx._openTodoCompletionReport(8);
  assert.match(plain.ctx.html, /✍️ گرفتن امضای مشتری/);
  assert.match(plain.ctx.html, /id="todo-sign-pad" hidden/);
});

test('a second finger does not draw, and staff see a taken signature without a pad', () => {
  const todo = { id: 7, title: 'x', requires_signature: 'required' };
  const c = client(todo);
  c.ctx._todoSignDown(c.ev(10, 10, 1), c.canvas);
  c.ctx._todoSignMove(c.ev(90, 80, 2), c.canvas);
  assert.equal(c.canvas._sign.strokes, 0);
  todo.customer_signature = sign();
  c.ctx._openTodoCompletionReport(7);
  assert.doesNotMatch(c.ctx.html, /todo-sign-canvas/);
  todo.returned_at = '2026-12-27T10:00:00.000Z';
  c.ctx._openTodoCompletionReport(7);
  assert.match(c.ctx.html, /✍️ امضای دوباره/);
  const owner = client(todo, { guest: false });
  owner.ctx._openTodoCompletionReport(7);
  assert.match(owner.ctx.html, /todo-sign-canvas/);
});

test('chips and the finished-work view show the signature, never an unsafe address', () => {
  const { ctx } = client({});
  const signed = { done: true, requires_signature: 'required', customer_signature: sign('<i>سارا') };
  assert.match(ctx._todoSignatureChipHtml(signed), /✍️ امضا شد/);
  assert.match(ctx._todoSignatureChipHtml({ requires_signature: 'required' }), /✍️ نیاز به امضا/);
  assert.equal(ctx._todoSignatureChipHtml({ requires_signature: 'optional' }), '');
  const html = ctx._todoCompletionSummaryHtml(signed);
  assert.ok(html.includes(PNG) && html.includes('&lt;i>سارا') && html.includes('_openTodoSignature(this)'));
  assert.equal(ctx._todoSignatureHtml({ customer_signature: sign('x', 'x" onerror="alert(1)') }), '');
});

test('the setting, the sync list and the notification button are wired', () => {
  assert.equal(todosSrc.split('id="todo-requires-signature"').length - 1, 2);
  assert.equal(todosSrc.split("getElementById('todo-requires-signature')?.value").length - 1, 3);
  assert.match(todosSrc, /requires_signature: meta\.requires_signature/);
  assert.equal(todosSrc.split('_todoSignatureChipHtml(t)}').length - 1, 1);
  assert.match(slice(appSrc, "error === 'todo_delta_conflict'", 'historyKeys'), /'customer_signature'/);
  assert.match(slice(appSrc, 'function _advanceRecurringTodoOccurrence(', 't.archived = false;'), /'customer_signature'/);
});

test('the signature styles are logical, white and fixed in ratio', () => {
  const rules = css.match(/^\.tp-sign-[^\n]+$/gm).join('\n');
  assert.doesNotMatch(rules, /\b(left|right)\b/);
  const canvas = css.match(/^\.tp-sign-canvas [^\n]+$/m)[0];
  assert.match(canvas, /touch-action:none/);
  assert.match(canvas, /aspect-ratio:480 \/ 180/);
  assert.match(canvas, /background:#fff/);
});
