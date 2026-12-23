const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const {
  todoAssignedToOwner,
  mergeAllowedTeamTodos,
} = require('../utils/teamTodoMerge');

const ROOT = path.join(__dirname, '..', '..');
const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const appTodosJs = fs.readFileSync(path.join(ROOT, 'app-todos.js'), 'utf8');
const appCss = fs.readFileSync(path.join(ROOT, 'app.css'), 'utf8');

function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Function ${name} not found`);
  let depth = 0;
  let inBrace = false;
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') { depth++; inBrace = true; }
    else if (ch === '}') {
      depth--;
      if (inBrace && depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`Could not extract ${name}`);
}

const baseWorkspace = () => ({
  staff: [
    { id: 12, name: 'هستی', email: 'hasti@example.test', is_active: true },
    { id: 15, name: 'همکار دیگر', email: 'other@example.test', is_active: true },
    { id: 19, name: 'همکار غیرفعال', email: 'inactive@example.test', is_active: false },
  ],
  todos: [
    {
      id: 1,
      title: 'کار هستی',
      assignee_id: 12,
      staff_id: 12,
      assignee_email: 'hasti@example.test',
      visibility: 'assignee',
      category: 'clients',
      done: false,
    },
  ],
});

const makeGrant = (permissions) => ({
  userId: 'u-hasti',
  email: 'hasti@example.test',
  staffId: '12',
  permissions,
  todoCategories: ['clients', 'general'],
});

test('todoAssignedToOwner detects unassigned owner todos and rejects staff/email tasks', () => {
  assert.equal(todoAssignedToOwner({ id: 1, assignee_id: null, assignee_email: '' }), true);
  assert.equal(todoAssignedToOwner({ id: 2, title: 'کار مدیر' }), true);
  assert.equal(todoAssignedToOwner({ id: 3, assignee_id: 12, assignee_email: '' }), false);
  assert.equal(todoAssignedToOwner({ id: 4, staff_id: '12' }), false);
  assert.equal(todoAssignedToOwner({ id: 5, assignee_email: 'someone@example.test' }), false);
  assert.equal(todoAssignedToOwner(null), false);
});

test('teammate with todo_create_others or todo_manage_staff can create a task for owner', () => {
  const prev = baseWorkspace();
  const ownerTask = {
    id: 200,
    title: 'نوبت عروس فاطمه',
    assignee_id: null,
    assignee_email: '',
    visibility: 'team',
    category: 'clients',
    sync_gcal: true,
    date_jalali: '1405/09/28',
    time: '10:00',
  };

  const withCreateOthers = mergeAllowedTeamTodos(
    prev,
    { todos: [...prev.todos, ownerTask] },
    makeGrant(['todolist', 'todo_view_assigned', 'todo_create_self', 'todo_create_others']),
    'create'
  );
  const created1 = withCreateOthers.todos.find(t => t.id === 200);
  assert.ok(created1, 'owner task must be accepted with todo_create_others');
  assert.equal(created1.assignee_id, null);
  assert.equal(created1.assignee_email, '');
  assert.equal(created1.created_by, 'u-hasti');
  assert.equal(created1.created_by_email, 'hasti@example.test');
  assert.equal(created1.sync_gcal, true);

  const withManageStaff = mergeAllowedTeamTodos(
    prev,
    { todos: [...prev.todos, { ...ownerTask, id: 201 }] },
    makeGrant(['todolist', 'todo_manage_staff']),
    'create'
  );
  assert.ok(withManageStaff.todos.find(t => t.id === 201), 'owner task must be accepted with todo_manage_staff');
});

test('teammate with only todo_create_self cannot create a task for owner', () => {
  const prev = baseWorkspace();
  const ownerTask = {
    id: 202,
    title: 'تلاش غیرمجاز برای مدیر',
    assignee_id: null,
    assignee_email: '',
    visibility: 'team',
  };
  const next = mergeAllowedTeamTodos(
    prev,
    { todos: [...prev.todos, ownerTask] },
    makeGrant(['todolist', 'todo_view_assigned', 'todo_create_self', 'todo_complete_own']),
    'create'
  );
  assert.equal(next.todos.some(t => t.id === 202), false);
});

test('todo_create_others still rejects inactive/unknown staff ids and arbitrary emails', () => {
  const prev = baseWorkspace();
  const grant = makeGrant(['todolist', 'todo_create_self', 'todo_create_others']);
  const next = mergeAllowedTeamTodos(
    prev,
    {
      todos: [
        ...prev.todos,
        { id: 210, title: 'شناسه جعلی', assignee_id: 999, assignee_email: '' },
        { id: 211, title: 'پرسنل غیرفعال', assignee_id: 19, assignee_email: '' },
        { id: 212, title: 'ایمیل غریبه', assignee_id: null, assignee_email: 'stranger@example.test' },
      ],
    },
    grant,
    'create'
  );
  assert.equal(next.todos.some(t => t.id === 210), false);
  assert.equal(next.todos.some(t => t.id === 211), false);
  assert.equal(next.todos.some(t => t.id === 212), false);
});

test('teammate with todo_edit_manager can reassign a visible task to owner', () => {
  const prev = baseWorkspace();
  const reassigned = {
    ...prev.todos[0],
    assignee_id: null,
    staff_id: null,
    assignee_email: '',
    visibility: 'team',
  };
  const next = mergeAllowedTeamTodos(
    prev,
    { todos: [reassigned] },
    makeGrant(['todolist', 'todo_view_assigned', 'todo_edit_manager']),
    'edit'
  );
  const saved = next.todos.find(t => t.id === 1);
  assert.ok(saved);
  assert.equal(saved.assignee_id, null);
  assert.equal(saved.staff_id, null);
  assert.equal(saved.assignee_email, '');
});

test('frontend _todoCanCreateForStaff and _buildTodoRecord support __owner__ assignment', () => {
  let guest = true;
  let perms = new Set(['todo_create_self', 'todo_create_others']);
  const ctx = vm.createContext({
    _isTeamGuest: () => guest,
    _teamPerm: (p) => perms.has(p),
    _todoSessionStaff: () => ({ id: 12, name: 'هستی', email: 'hasti@example.test' }),
    _teamEmail: () => 'hasti@example.test',
    _allocateTodoId: () => 501,
    _todoActiveOwnerId: () => 'owner-fatemeh',
    _sbUser: { id: 'u-hasti', name: 'هستی' },
    _jalaliKey: (d) => String(d || ''),
    _jalaliToday: () => '1405/09/28',
    _gcal: { calendarId: () => 'primary' },
    _normalizeTodoSubtasks: (s) => s || [],
    _todoBelongsToActiveAccount: () => true,
    _todoIsOwnAssigned: () => false,
    _todoCurrentTeamMember: () => null,
  });

  vm.runInContext(extractFn(appJs, '_todoCanCreateForStaff'), ctx);
  vm.runInContext(extractFn(appJs, '_todoIsStaffAssignedTask'), ctx);
  vm.runInContext(extractFn(appJs, '_todoIsMineScope'), ctx);
  vm.runInContext(extractFn(appTodosJs, '_todoReviewerFields'), ctx);
  vm.runInContext(extractFn(appTodosJs, '_buildTodoRecord'), ctx);

  assert.equal(ctx._todoCanCreateForStaff('__owner__'), true);
  perms = new Set(['todo_create_self']);
  assert.equal(ctx._todoCanCreateForStaff('__owner__'), false);
  perms = new Set(['todo_manage_staff']);
  assert.equal(ctx._todoCanCreateForStaff('__owner__'), true);

  const rec = ctx._buildTodoRecord({
    dateJalali: '1405/09/28',
    time: '10:00',
    durationMin: 60,
    note: '',
    assignee: null,
    ownStaff: { id: 12, email: 'hasti@example.test' },
    forOwner: true,
    visibility: 'team',
    requires_report: 'none',
    requires_attachment: 'none',
    requires_approval: false,
    repeat: 'none',
    weekdays: '',
    priority: 'high',
    category: 'clients',
    mainTodayRank: 0,
    goalId: '',
    remindMin: 0,
    syncGcal: true,
  }, { title: 'جلسه با مشتری برای فاطمه' });

  assert.equal(rec.assignee_id, null);
  assert.equal(rec.assignee_email, '');
  assert.equal(rec.visibility, 'team');
  assert.equal(rec.sync_gcal, true);

  // When owner (Fatemeh) views this task, it belongs to «کارهای من».
  guest = false;
  assert.equal(ctx._todoIsStaffAssignedTask(rec), false);
  assert.equal(ctx._todoIsMineScope(rec), true);
});

test('staff tab open-task badge counts today+overdue staff tasks and renders in topbar', () => {
  const ctx = vm.createContext({
    _db: {
      todos: [
        { id: 1, assignee_id: 12, done: false, archived: false, date_jalali: '1405/09/27' }, // overdue staff -> count
        { id: 2, assignee_id: 12, done: false, archived: false, date_jalali: '1405/09/28' }, // today staff -> count
        { id: 3, assignee_id: 12, done: false, archived: false, date_jalali: '' },           // undated staff -> count
        { id: 4, assignee_id: 12, done: false, archived: false, date_jalali: '1405/09/29' }, // future staff -> exclude
        { id: 5, assignee_id: 12, done: true,  archived: false, date_jalali: '1405/09/28' }, // done -> exclude
        { id: 6, assignee_id: 12, done: false, archived: true,  date_jalali: '1405/09/28' }, // archived -> exclude
        { id: 7, assignee_id: 12, done: false, archived: false, status: 'skipped', date_jalali: '1405/09/28' }, // skipped -> exclude
        { id: 8, assignee_id: null, done: false, archived: false, date_jalali: '1405/09/28' }, // owner -> exclude
      ],
    },
    _todoActiveTab: 'mine',
    _jalaliToday: () => '1405/09/28',
    _jalaliKey: (d) => String(d || ''),
    _todoScheduledDate: (t) => t.date_jalali || '',
    _todoBelongsToActiveAccount: () => true,
    _todoIsStaffAssignedTask: (t) => !!(t && (t.assignee_id || t.staff_id || t.assignee_email)),
    _todoIsOwnAssigned: () => false,
    _todoCanView: () => true,
    _isTeamGuest: () => false,
    _todoCanOpenStaffTasksTab: () => true,
    _todoCanCreateForStaff: () => true,
    _todoGcalChipHtml: () => '',
    _tpSyncTopbarAdd: () => {},
    setTimeout: () => {},
    fa: (n) => String(n),
  });

  vm.runInContext(extractFn(appTodosJs, '_todoTabButton'), ctx);
  vm.runInContext(extractFn(appTodosJs, '_todoStaffOpenCount'), ctx);
  vm.runInContext(extractFn(appTodosJs, '_todoTopbarActionsHtml'), ctx);

  assert.equal(ctx._todoStaffOpenCount(), 3);
  const html = ctx._todoTopbarActionsHtml();
  assert.match(html, /class="todo-tab-badge"/);
  assert.match(html, />3<\/span>/);

  // When no open staff tasks exist, no badge is rendered.
  ctx._db.todos = [{ id: 8, assignee_id: null, done: false, archived: false, date_jalali: '1405/09/28' }];
  assert.equal(ctx._todoStaffOpenCount(), 0);
  const htmlEmpty = ctx._todoTopbarActionsHtml();
  assert.doesNotMatch(htmlEmpty, /todo-tab-badge/);
});

test('app.css styles .todo-tab-badge with logical CSS properties', () => {
  const idx = appCss.indexOf('.todo-tab-badge');
  assert.notEqual(idx, -1, '.todo-tab-badge rule missing from app.css');
  const snippet = appCss.slice(idx, idx + 450);
  assert.match(snippet, /margin-inline-start:/);
  assert.doesNotMatch(snippet, /margin-left:|margin-right:|padding-left:|padding-right:/);
});

test('team guest sees permitted owner tasks and explicitly shared tasks in _todoIsMineScope', () => {
  let perms = new Set(['todo_view_assigned', 'todo_manage_staff']);
  let allowedCats = ['general', 'clients'];
  const ctx = vm.createContext({
    _isTeamGuest: () => true,
    _teamPerm: (p) => perms.has(p),
    _teamEmail: () => 'hasti@example.test',
    _teamTodoCategories: () => allowedCats,
    _todoBelongsToActiveAccount: () => true,
    _todoIsOwnAssigned: (t) => String(t?.assignee_id || '') === '12',
    _todoCurrentTeamMember: () => ({ email: 'hasti@example.test', staff_id: 12 }),
  });

  vm.runInContext(extractFn(appJs, '_todoSharedWith'), ctx);
  vm.runInContext(extractFn(appJs, '_todoCanView'), ctx);
  vm.runInContext(extractFn(appJs, '_todoIsStaffAssignedTask'), ctx);
  vm.runInContext(extractFn(appJs, '_todoIsMineScope'), ctx);

  const ownerWorkTask = { id: 1, title: 'بهار و دوستش', assignee_id: null, assignee_email: '', category: 'general' };
  const ownerClientTask = { id: 2, title: 'مشتری با زارا', assignee_id: null, assignee_email: '', category: 'clients' };
  const ownerPersonalTask = { id: 3, title: 'کار شخصی مدیر', assignee_id: null, assignee_email: '', category: 'personal' };
  const ownTask = { id: 4, title: 'کار هستی', assignee_id: 12, category: 'personal' };
  const otherStaffTask = { id: 5, title: 'کار همکار دیگر', assignee_id: 15, category: 'general' };
  const sharedOtherStaffTask = { id: 6, title: 'کار مشترک', assignee_id: 15, shared_with: ['hasti@example.test'], category: 'general' };

  // Teammate with todo_manage_staff sees owner's tasks in allowed categories, not personal or other staff's tasks.
  assert.equal(ctx._todoIsMineScope(ownerWorkTask), true);
  assert.equal(ctx._todoIsMineScope(ownerClientTask), true);
  assert.equal(ctx._todoIsMineScope(ownerPersonalTask), false);
  assert.equal(ctx._todoIsMineScope(ownTask), true);
  assert.equal(ctx._todoIsMineScope(otherStaffTask), false);

  // Assistant with todo_view_clients + todo_view_shared sees owner's client tasks & explicitly shared tasks.
  perms = new Set(['todo_view_assigned', 'todo_view_clients', 'todo_view_shared']);
  allowedCats = ['clients'];
  assert.equal(ctx._todoIsMineScope(ownerClientTask), true);
  assert.equal(ctx._todoIsMineScope(ownerWorkTask), false);
  assert.equal(ctx._todoIsMineScope(sharedOtherStaffTask), true);

  // Basic staff without team/client/shared view perms still only sees own assigned tasks.
  perms = new Set(['todo_view_assigned', 'todo_create_self']);
  allowedCats = ['clients', 'general'];
  assert.equal(ctx._todoIsMineScope(ownerWorkTask), false);
  assert.equal(ctx._todoIsMineScope(ownerClientTask), false);
  assert.equal(ctx._todoIsMineScope(sharedOtherStaffTask), false);
  assert.equal(ctx._todoIsMineScope(ownTask), true);
});
