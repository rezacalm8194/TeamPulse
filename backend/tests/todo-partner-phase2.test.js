const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const todosSrc = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');

function extractSlice(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.ok(s >= 0, 'missing start marker: ' + startMarker);
  const e = src.indexOf(endMarker, s);
  assert.ok(e > s, 'missing end marker: ' + endMarker);
  return src.slice(s, e);
}

function makePhase2Ctx(overrides = {}) {
  const slice = extractSlice(todosSrc, 'const _TODO_DEFAULT_COMPLETION_CHECKLIST =', 'function _todoAddHistory(');
  let nextPayId = 100;
  const _db = {
    todos: [{
      id: 601,
      title: 'نوبت میکاپ عروس',
      done: false,
      status: 'pending',
      assignee_id: 3,
      student_id: 12,
      form_package_id: 44,
      requires_report: 'optional',
      requires_attachment: 'none',
      completion_checklist: [],
    }],
    students: [{ id: 12, name: 'سارا', lname: 'محمدی', archived: false }],
    payments: [],
    financial_accounts: [{ id: 'acc1', name: 'حساب اصلی', type: 'bank' }],
    ...(overrides._db || {}),
  };
  const toasts = [];
  let canFinance = overrides.canFinance !== undefined ? overrides.canFinance : true;
  const ctx = {
    _db,
    window: {
      api: {
        students: { setArchived: () => {} },
        payments: {
          add: p => {
            const id = ++nextPayId;
            _db.payments.push({ id, ...p });
            return Promise.resolve({ ok: true, id });
          },
        },
      },
    },
    _sbUser: { id: 'u1', name: 'سپیده' },
    _isTeamGuest: () => !canFinance,
    _teamEmail: () => 'sepideh@example.com',
    _todoCanRecordFinance: () => canFinance,
    _todoCanCreateCustomer: () => canFinance,
    _todoCustomerById: id => _db.students.find(x => Number(x.id) === Number(id)) || null,
    _todoAssigneeLabel: () => 'سپیده',
    _todoAddHistory: () => {},
    _todoFormMoneyNum: v => parseInt(String(v ?? '').replace(/[^\d]/g, ''), 10) || 0,
    _todayJalaliStr: () => '1405/09/30',
    _curLabel: () => 'درهم',
    _pickDefaultFinancialAccountId: () => 'acc1',
    fa: s => String(s),
    escapeHtml: s => String(s ?? ''),
    showToast: (msg, type) => toasts.push({ msg, type }),
    _save: () => {},
    _syncTodoDelta: () => {},
    renderTodoList: () => {},
    closeModal: () => {},
    openModal: () => {},
    _completeTodoWithReport: (t, report) => { t.done = true; t.staff_report = report; },
    document: overrides.document || {
      querySelectorAll: () => [],
      getElementById: () => null,
    },
    setCanFinance: v => { canFinance = v; },
    ...overrides,
  };
  vm.createContext(ctx);
  vm.runInContext(slice, ctx);
  ctx._toasts = toasts;
  return ctx;
}

test('partner stage transitions from new -> accepted -> in_progress with proper card chips', () => {
  const ctx = makePhase2Ctx();
  const t = ctx._db.todos[0];

  assert.match(ctx._todoPartnerStageChipHtml(t), /قبول کردم/);

  ctx._setTodoPartnerStage(601, 'accepted');
  assert.equal(t.partner_stage, 'accepted');
  assert.ok(t.partner_accepted_at);
  assert.match(ctx._todoPartnerStageChipHtml(t), /پذیرفته‌شده/);
  assert.match(ctx._todoPartnerStageChipHtml(t), /شروع کار/);

  ctx._setTodoPartnerStage(601, 'in_progress');
  assert.equal(t.partner_stage, 'in_progress');
  assert.ok(t.partner_started_at);
  assert.match(ctx._todoPartnerStageChipHtml(t), /در حال انجام/);
});

test('on-site settlement by owner/finance-permitted user records linked payment immediately without duplicates', () => {
  const ctx = makePhase2Ctx({
    canFinance: true,
    document: {
      querySelectorAll: () => [],
      getElementById: id => {
        if (id === 'todo-completion-report') return { value: 'انجام شد' };
        if (id === 'todo-completion-file') return { files: [] };
        if (id === 'todo-completion-paid-amount') return { value: '700' };
        if (id === 'todo-completion-paid-method') return { value: 'کارت‌خوان' };
        if (id === 'todo-completion-paid-account') return { value: 'acc1' };
        return null;
      },
    },
  });

  ctx._submitTodoCompletionReport(601);
  const t = ctx._db.todos[0];
  assert.equal(t.done, true);
  assert.equal(ctx._db.payments.length, 1);
  assert.equal(ctx._db.payments[0].student_id, 12);
  assert.equal(ctx._db.payments[0].package_id, 44);
  assert.equal(ctx._db.payments[0].amount, 700);
  assert.equal(ctx._db.payments[0].method, 'کارت‌خوان');
  assert.equal(t.completion_settlement.status, 'recorded');
  assert.equal(t.completion_settlement.payment_id, ctx._db.payments[0].id);

  // Calling record again must not create a duplicate payment
  assert.equal(ctx._recordTodoSettlementPayment(t), false);
  assert.equal(ctx._db.payments.length, 1);
});

test('on-site settlement by staff without finance permission stays pending until manager approves', () => {
  const ctx = makePhase2Ctx({
    canFinance: false,
    document: {
      querySelectorAll: () => [],
      getElementById: id => {
        if (id === 'todo-completion-report') return { value: 'مشتری نقد پرداخت کرد' };
        if (id === 'todo-completion-file') return { files: [] };
        if (id === 'todo-completion-paid-amount') return { value: '450' };
        if (id === 'todo-completion-paid-method') return { value: 'نقدی' };
        return null;
      },
    },
  });

  ctx._submitTodoCompletionReport(601);
  const t = ctx._db.todos[0];
  assert.equal(ctx._db.payments.length, 0);
  assert.equal(t.completion_settlement.status, 'pending');
  assert.equal(t.completion_settlement.amount, 450);

  // Manager switches in and approves settlement -> payment recorded in finance
  ctx.setCanFinance(true);
  assert.match(ctx._todoSettlementBadgeHtml(t), /ثبت در مالی/);
  ctx._approveTodoSettlement(601);
  assert.equal(ctx._db.payments.length, 1);
  assert.equal(ctx._db.payments[0].amount, 450);
  assert.equal(t.completion_settlement.status, 'recorded');
  assert.match(ctx._todoSettlementBadgeHtml(t), /تسویه 450 درهم ✓/);
});
