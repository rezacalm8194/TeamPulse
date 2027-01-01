const { scheduledKey } = require('./todoMerge');
const { TODO_DEFAULT_STAFF_PERMISSIONS } = require('./teamPermissions');
const { stripFinancePolicyForStaff, guardTeamPartnerJobs } = require('../../app-allocations');
const { isReviewer, keepReviewRules, reviewSnapshot, reviewerDecision, reviewerView } = require('./todoReview');
const { completionEvidence, sanitizeCustomerSignature, signatureChange, signatureMode } = require('./todoEvidence');

const MAX_TODO_TOMBSTONES = 4000;

function todoSharedWith(todo) {
  if (Array.isArray(todo?.shared_with)) return todo.shared_with.map(String);
  if (Array.isArray(todo?.sharedWith)) return todo.sharedWith.map(String);
  return [];
}

function staffEmail(staff) {
  return String(staff?.email || staff?.work_email || staff?.username || '').trim().toLowerCase();
}

function ownStaffRowsForGrant(data, grant) {
  const rows = Array.isArray(data?.staff) ? data.staff : [];
  const staffId = String(grant?.staffId || grant?.staff_id || '').trim();
  const memberEmail = String(grant?.email || '').trim().toLowerCase();
  return rows.filter(staff => {
    const sameId = staffId && String(staff?.id || '') === staffId;
    const sameEmail = memberEmail && staffEmail(staff) === memberEmail;
    return sameId || sameEmail;
  });
}

function ownStaffIdsForGrant(data, grant) {
  const ids = new Set();
  const grantStaffId = String(grant?.staffId || grant?.staff_id || grant?.claimedStaffId || '').trim();
  if (grantStaffId) ids.add(grantStaffId);
  ownStaffRowsForGrant(data, grant).forEach(staff => {
    if (staff?.id != null) ids.add(String(staff.id));
  });
  const memberEmail = String(grant?.email || '').trim().toLowerCase();
  (Array.isArray(data?.team_members) ? data.team_members : []).forEach(member => {
    if (!memberEmail || String(member?.email || '').trim().toLowerCase() !== memberEmail) return;
    if (member?.status === 'حذف‌شده') return;
    const staffId = String(member?.staff_id || member?.staffId || '').trim();
    if (staffId) ids.add(staffId);
  });
  return ids;
}

// A teammate already tied to a living staff row keeps that identity; only an unlinked old invite may claim one.
function grantHasLinkedStaff(data, grant) {
  const own = ownStaffIdsForGrant(data, grant);
  return (Array.isArray(data?.staff) ? data.staff : []).some(staff => staff?.id != null && own.has(String(staff.id)));
}

function attachClaimedStaffId(grant, data, claimedStaffId) {
  if (!grant) return grant;
  const claimed = String(claimedStaffId || '').trim();
  if (!claimed) return grant;
  const known = ownStaffIdsForGrant(data, grant);
  if (known.has(claimed)) return { ...grant, staffId: grant.staffId || claimed, claimedStaffId: claimed };
  const memberEmail = String(grant.email || '').trim().toLowerCase();
  const staff = (Array.isArray(data?.staff) ? data.staff : []).find(row => String(row?.id) === claimed);
  const member = (Array.isArray(data?.team_members) ? data.team_members : []).find(row =>
    memberEmail && String(row?.email || '').trim().toLowerCase() === memberEmail && row?.status !== 'حذف‌شده'
  );
  const memberStaffId = String(member?.staff_id || member?.staffId || '').trim();
  const emailMatchesStaff = !!(staff && memberEmail && staffEmail(staff) === memberEmail);
  if (emailMatchesStaff || memberStaffId === claimed || (member && !memberStaffId && staff)) {
    return { ...grant, staffId: claimed, claimedStaffId: claimed };
  }
  return grant;
}

function todoAssignedToMember(todo, memberEmail, ownStaffIds = new Set()) {
  const emails = [todo?.assignee_email, todo?.assigneeEmail]
    .filter(Boolean)
    .map(v => String(v).trim().toLowerCase());
  if (memberEmail && emails.includes(memberEmail)) return true;
  const ids = [todo?.assignee_id, todo?.assigneeId, todo?.staff_id, todo?.staffId]
    .filter(v => v != null)
    .map(v => String(v));
  return ids.some(id => ownStaffIds.has(id));
}

// Nobody reviews their own work, so the assignee is never the reviewer.
function todoReviewedByMember(todo, memberEmail, ownStaffIds = new Set()) {
  return isReviewer(todo, memberEmail, ownStaffIds) && !todoAssignedToMember(todo, memberEmail, ownStaffIds);
}

// Fields the assigned staff member may change on a task the manager gave
// them (owner decision 1405/09/10): text, date/time, priority, checklist and
// the task form. Assignee, visibility, recurrence and category stay the
// manager's.
const TEAM_ASSIGNEE_EDITABLE_FIELDS = [
  'title', 'note', 'manager_note',
  'date_jalali', 'scheduled_date', 'scheduledDate', 'time', 'duration_min',
  'priority', 'remind_min', 'main_today_rank', 'subtasks',
  'form', 'form_values', 'form_extra', 'travel',
  'partner_stage', 'partner_accepted_at', 'partner_started_at', 'partner_stage_by',
];

function todoCreatedByMember(todo, grant) {
  const userId = String(grant?.userId || '').trim();
  const email = String(grant?.email || '').trim().toLowerCase();
  if (userId && String(todo?.created_by || '') === userId) return true;
  const byEmail = String(todo?.created_by_email || '').trim().toLowerCase();
  return !!(email && byEmail && byEmail === email);
}

function todoAssignedToBusinessStaff(todo, data) {
  const ids = [todo?.assignee_id, todo?.assigneeId, todo?.staff_id, todo?.staffId]
    .filter(v => v != null && v !== '')
    .map(v => String(v));
  if (!ids.length) return false;
  return (Array.isArray(data?.staff) ? data.staff : []).some(staff =>
    staff && staff.id != null && ids.includes(String(staff.id)) &&
    staff.is_active !== false && staff.is_active !== 0
  );
}

// An unassigned todo (no staff id and no assignee email) belongs to the
// workspace owner's «کارهای من» list. Teammates with todo_create_others or
// todo_manage_staff may create tasks directly for the owner.
function todoAssignedToOwner(todo) {
  if (!todo || typeof todo !== 'object') return false;
  const hasId = [todo.assignee_id, todo.assigneeId, todo.staff_id, todo.staffId]
    .some(v => v != null && String(v).trim() !== '');
  if (hasId) return false;
  const hasEmail = [todo.assignee_email, todo.assigneeEmail]
    .some(v => v != null && String(v).trim() !== '');
  return !hasEmail;
}

function todoRootId(todo) {
  return todo?.recurrence_parent_id ||
    todo?.recurring_parent_id ||
    todo?.parent_todo_id ||
    todo?.template_id ||
    todo?.id;
}

// Task categories a manager can open to a teammate in «هم‌تیمی‌ها». By
// default a teammate sees only customer tasks (plus tasks given to them).
const TEAM_TODO_CATEGORY_KEYS = Object.freeze(['clients', 'general', 'routine', 'personal']);
const TEAM_TODO_DEFAULT_CATEGORIES = Object.freeze(['clients']);

function normalizeTeamTodoCategories(raw) {
  if (!Array.isArray(raw)) return TEAM_TODO_DEFAULT_CATEGORIES.slice();
  return [...new Set(raw.map(v => String(v || '').trim()).filter(v => TEAM_TODO_CATEGORY_KEYS.includes(v)))];
}

function teamTodoCategoriesForGrant(grant) {
  return normalizeTeamTodoCategories(grant?.todoCategories ?? grant?.todo_categories);
}

function todoCategoryKey(todo) {
  const cat = String(todo?.category || '').trim();
  return cat || 'general';
}

// The rows this teammate may read, as they may read them.
function todoForTeamMember(todo, memberEmail, permissions, ownStaffIds, allowedCategories) {
  if (todoVisibleToTeamMember(todo, memberEmail, permissions, ownStaffIds, allowedCategories, false)) return todo;
  return todoReviewedByMember(todo, memberEmail, ownStaffIds) ? reviewerView(todo) : null;
}

// allowedCategories: array from teamTodoCategoriesForGrant(grant); null means
// no category limit (legacy callers/tests).
function todoVisibleToTeamMember(todo, memberEmail, permissions, ownStaffIds = new Set(), allowedCategories = null, asReviewer = true) {
  // The manager named this teammate to check this one task.
  if (asReviewer && todoReviewedByMember(todo, memberEmail, ownStaffIds)) return true;
  const visibility = todo?.visibility || (todo?.assignee_id ? 'assignee' : 'private');
  // A task given to the teammate, or explicitly shared with their email, is
  // always theirs to see whatever its category.
  if (permissions.includes('todo_view_assigned') && todoAssignedToMember(todo, memberEmail, ownStaffIds)) return true;
  if (permissions.includes('todo_view_shared') && todoSharedWith(todo).map(x => x.toLowerCase()).includes(memberEmail)) return true;
  // Everything else only within the categories the manager opened.
  if (Array.isArray(allowedCategories) && !allowedCategories.includes(todoCategoryKey(todo))) return false;
  if (permissions.includes('todo_view_team') || permissions.includes('todo_manage_staff')) return true;
  if (permissions.includes('todo_view_clients') && String(todo?.category || '') === 'clients') return true;
  if (visibility === 'team' && permissions.includes('todo_view_shared')) return true;
  return false;
}

function existingTodoTombstones(data) {
  return new Set(
    (Array.isArray(data?._todoTombstones) ? data._todoTombstones : [])
      .map(id => String(id))
      .filter(Boolean)
  );
}

function mergeTodoTombstones(previousData, _nextTodoIds, removedTodoIds) {
  const tombstones = existingTodoTombstones(previousData);
  (removedTodoIds || []).forEach(id => tombstones.add(String(id)));
  // Do not clear tombstones just because a stale payload reintroduces an id;
  // owner/team merge already refuses to resurrect tombstoned todos.
  const list = [...tombstones];
  return list.length > MAX_TODO_TOMBSTONES ? list.slice(list.length - MAX_TODO_TOMBSTONES) : list;
}

function isCompletionSnapshot(todo) {
  return !!(todo && todo.archived && todo.done && (todo._snapshot || todo._occurrence));
}

function completionSnapshotKey(todo) {
  return 'snap|' + String(todoRootId(todo)) + '|' + String(scheduledKey(todo) || '');
}

function dropDuplicateCompletionSnapshots(todos) {
  // One occurrence completed twice (tick → offline revert → re-tick) must not
  // pile up as two done rows. Same root + same scheduled date = same occurrence.
  const seen = new Set();
  const out = [];
  for (let i = todos.length - 1; i >= 0; i--) {
    const todo = todos[i];
    if (isCompletionSnapshot(todo)) {
      const key = completionSnapshotKey(todo);
      if (seen.has(key)) continue;
      seen.add(key);
    }
    out.unshift(todo);
  }
  return out;
}

// Which team permissions may WRITE each owner collection. Seeing a list
// (customerlist, calendar) never grants writing, and money rows need a
// finance permission — «فقط جلسات» must not be able to record a payment.
const TEAM_COLLECTION_WRITE_PERMISSIONS = Object.freeze({
  students: ['students', 'archive', 'sessions'],
  sessions: ['students', 'sessions'],
  topics: ['students', 'sessions'],
  key_events: ['students', 'sessions'],
  packages: ['payments', 'families'],
  invoices: ['payments'],
  loans: ['dashboard', 'payments'],
  // دارایی‌ها و ارزش خالص: فقط با دسترسی «مدیریت مالی»، مثل موجودی حساب‌ها.
  assets: ['dashboard'],
  payments: ['payments', 'families'],
  wallet_tx: ['payments', 'families'],
  reminders: ['payments', 'families', 'reminders'],
  // «مشتری خواست، نداشتیم»: whoever sells or sees the catalog may note it.
  lost_demand: ['payments', 'families', 'students', 'suppliers'],
  // سند مرجوعی فروش تکی: همان دسترسی ثبت مرجوعی.
  sale_returns: ['payments'],
  // بستن صندوق: همکار فقط ردیف تازه می‌سازد؛ عوض کردن و حذف با صاحب حساب است (appendTeamRegisterClosings).
  register_closings: ['payments'],
  // سهم و امتیاز همکاران پروژه‌ای: فقط با دسترسی «پرسنل و همکاران»، و هیچ‌کس ردیف خودش را (guardTeamPartnerJobs).
  partner_jobs: ['staff'],
});
// Which team permissions may READ each business collection (and the matching
// document parts). Anything not listed here is owner-only for teammates.
const CUSTOMER_FINANCE_READ = ['students', 'families', 'payments', 'reminders', 'dashboard', 'archive'];
const TEAM_COLLECTION_READ_PERMISSIONS = Object.freeze({
  students: ['students', 'sessions', 'customerlist', 'archive', 'families', 'payments', 'reminders', 'dashboard', 'calendar', 'todo_view_clients'],
  sessions: ['students', 'sessions', 'calendar', 'archive', 'customerlist', 'dashboard', 'payments', 'families'],
  topics: ['students', 'sessions'],
  key_events: ['students', 'sessions', 'calendar'],
  payments: CUSTOMER_FINANCE_READ,
  packages: CUSTOMER_FINANCE_READ,
  purchases: CUSTOMER_FINANCE_READ,
  invoices: CUSTOMER_FINANCE_READ,
  wallet_tx: CUSTOMER_FINANCE_READ,
  families: CUSTOMER_FINANCE_READ,
  reminders: ['students', 'families', 'payments', 'reminders', 'dashboard', 'calendar'],
  loans: ['dashboard', 'payments'],
  assets: ['dashboard'],
  expenses: ['dashboard', 'staff', 'suppliers'],
  expense_reminders: ['dashboard'],
  financial_accounts: ['dashboard'],
  account_transfers: ['dashboard'],
  financial_budgets: ['dashboard'],
  fiscal_year_closings: ['dashboard'],
  suppliers: ['suppliers', 'dashboard'],
  supplier_payments: ['suppliers', 'dashboard'],
  stock_moves: ['suppliers', 'dashboard'],
  // Imported monthly quantities per product; used only by «خرید با بودجه».
  sales_history: CUSTOMER_FINANCE_READ,
  lost_demand: ['payments', 'families', 'students', 'suppliers', 'dashboard'],
  sale_returns: ['payments'],
  register_closings: ['payments', 'dashboard'],
  partner_jobs: ['staff'],
  instructions: ['instructions'],
  goal_achievements: ['goals'],
  habit_logs: ['habits'],
});

function teamCanReadCollection(permissions, key) {
  const allowed = TEAM_COLLECTION_READ_PERMISSIONS[key];
  // Default deny: a collection nobody listed here is owner-only. (Returning
  // true here leaked every new or unlisted part to teammates.)
  if (!allowed) return false;
  const list = Array.isArray(permissions) ? permissions : [];
  return allowed.some(p => list.includes(p));
}

// Every top-level document key a teammate may receive, and the permissions
// that unlock it. Anything not named here (and not a business collection
// above) is owner-only: day notes, personal calendar events, preferences,
// admin settings, tokens, and any key added in future.
const CUSTOMER_VIEW_PERMISSIONS = ['students', 'sessions', 'customerlist', 'archive', 'calendar', 'todo_view_clients', 'families', 'payments', 'reminders', 'dashboard'];
const TEAM_DOCUMENT_KEY_PERMISSIONS = Object.freeze({
  // Always sent (already filtered to the teammate's own rows by the caller).
  todos: '*',
  staff: '*',
  team_members: '*',
  team_invites: '*',
  todo_forms_cfg: '*',
  todo_history: '*',
  _lastSaved: '*',
  _todoIdHighWater: '*',
  _workspaceId: '*',
  _todosPartial: '*',
  _deletedItems: '*',
  _restoredItems: '*',
  // Customer screens need these lookups to render.
  package_types: CUSTOMER_VIEW_PERMISSIONS,
  // نام، تلفن، کارت و متن پایین فیش فروش: همان چیزی که روی فیش به دست مشتری می‌رسد. فقط صاحب حساب عوضش می‌کند.
  invoice_settings: CUSTOMER_FINANCE_READ,
  case_forms: CUSTOMER_VIEW_PERMISSIONS,
  eval_forms: ['students', 'sessions', 'archive'],
  archive_columns: CUSTOMER_VIEW_PERMISSIONS,
  archive_categories: CUSTOMER_VIEW_PERMISSIONS,
  archive_relationship_statuses: CUSTOMER_VIEW_PERMISSIONS,
  session_order: ['students', 'sessions', 'calendar'],
  service_type_aliases: CUSTOMER_VIEW_PERMISSIONS,
  staff_roles: [...CUSTOMER_VIEW_PERMISSIONS, 'staff'],
  // Display settings go to everyone (see teamMetaForRead); the rest of meta
  // (finance columns, automation) only with a finance permission.
  meta: '*',
  // Staff money rows are filtered to the teammate's own rows by the caller
  // unless they hold a staff-management permission.
  staff_payments: '*',
  staff_reminders: '*',
  staff_adjustments: '*',
  staff_monthly: '*',
  staff_role_entries: '*',
  goals: ['goals'],
  habits: ['habits'],
});

// Account display settings every teammate needs to see the business the way
// its owner set it up: calendar (شمسی/میلادی), timezone, language, names.
const TEAM_META_DISPLAY_KEYS = Object.freeze([
  'calendarType', 'timezone', 'language', 'appLanguage', 'numberLang',
  'appTitle', 'entitySingular', 'entityPlural', 'sessionSingular', 'sessionPlural',
  'jobId', 'modules', 'archive_stale_days',
]);
const TEAM_META_FULL_PERMISSIONS = ['payments', 'families', 'dashboard'];

function teamMetaForRead(meta, permissions) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return meta;
  const list = Array.isArray(permissions) ? permissions : [];
  if (TEAM_META_FULL_PERMISSIONS.some(p => list.includes(p))) {
    if (!Object.prototype.hasOwnProperty.call(meta, 'finance_policy')) return meta;
    const out = { ...meta };
    const staffPolicy = stripFinancePolicyForStaff(meta.finance_policy);
    if (staffPolicy) out.finance_policy = staffPolicy;
    else delete out.finance_policy;
    return out;
  }
  const out = {};
  TEAM_META_DISPLAY_KEYS.forEach(key => {
    if (Object.prototype.hasOwnProperty.call(meta, key)) out[key] = meta[key];
  });
  return out;
}

function teamCanReadDocumentKey(permissions, key) {
  if (Object.prototype.hasOwnProperty.call(TEAM_COLLECTION_READ_PERMISSIONS, key)) {
    return teamCanReadCollection(permissions, key);
  }
  if (String(key).startsWith('supplier')) return teamCanReadCollection(permissions, 'suppliers');
  const rule = TEAM_DOCUMENT_KEY_PERMISSIONS[key];
  if (!rule) return false;
  if (rule === '*') return true;
  const list = Array.isArray(permissions) ? permissions : [];
  return rule.some(p => list.includes(p));
}

// Instructions limited to chosen folders: send only those folders, their
// contents, and the parent folders needed to reach them.
function filterTeamInstructionsForRead(items, grant) {
  const list = Array.isArray(items) ? items : [];
  const folders = instructionFolderIds(grant);
  if (!folders.length) return list;
  const byId = instructionById(list);
  const allowed = new Set(folders.map(String));
  const keep = new Set();
  list.forEach(item => {
    if (!item || item.id == null) return;
    const id = String(item.id);
    const ancestors = instructionAncestorIds(id, byId).map(String);
    if (allowed.has(id) || ancestors.some(a => allowed.has(a))) {
      keep.add(id);
      ancestors.forEach(a => keep.add(a));
    }
  });
  return list.filter(item => item && keep.has(String(item.id)));
}

function teamWritableCollections(permissions) {
  const list = Array.isArray(permissions) ? permissions : [];
  return Object.keys(TEAM_COLLECTION_WRITE_PERMISSIONS)
    .filter(key => TEAM_COLLECTION_WRITE_PERMISSIONS[key].some(p => list.includes(p)));
}

// Collections whose rows this teammate may delete. «جلسات» may update a
// customer's file but never delete the customer.
function teamDeletableCollections(permissions) {
  const list = Array.isArray(permissions) ? permissions : [];
  const canDeleteCustomers = list.includes('students') || list.includes('archive');
  return teamWritableCollections(list).filter(key => key !== 'partner_jobs' && key !== 'register_closings' && (key !== 'students' || canDeleteCustomers));
}

function canWriteTeamArchiveSettings(permissions) {
  const list = Array.isArray(permissions) ? permissions : [];
  return list.includes('archive') || list.includes('students');
}

const TEAM_STUDENT_RELATED_COLLECTIONS = [
  'packages',
  'payments',
  'sessions',
  'wallet_tx',
  'reminders',
  'topics',
  'key_events',
];
const ARCHIVE_SCALAR_KEYS = [
  'archive_columns',
  'archive_categories',
  'archive_relationship_statuses',
];

function canWriteTeamStudents(permissions) {
  return teamWritableCollections(permissions).length > 0;
}

// Keep only tombstones for collections this teammate may write; a teammate
// must never be able to delete expenses/staff/etc. through _deletedItems.
function filterTeamTombstones(tombstones, writable) {
  if (!tombstones || typeof tombstones !== 'object' || Array.isArray(tombstones)) return null;
  const out = {};
  (writable || []).forEach(key => {
    if (tombstones[key] && typeof tombstones[key] === 'object') out[key] = tombstones[key];
  });
  return out;
}

function canWriteTeamInstructions(permissions) {
  const list = Array.isArray(permissions) ? permissions : [];
  return list.includes('instructions');
}

function instructionFolderIds(grant) {
  const raw = grant?.instructionFolders || grant?.instruction_folders || [];
  return Array.isArray(raw) ? raw.map(Number).filter(Boolean) : [];
}

function instructionById(items) {
  const map = new Map();
  (Array.isArray(items) ? items : []).forEach(item => {
    if (item && item.id != null) map.set(String(item.id), item);
  });
  return map;
}

function instructionAncestorIds(id, byId) {
  const out = [];
  let current = byId.get(String(id));
  let guard = 0;
  while (current && current.parent_id != null && current.parent_id !== '' && guard++ < 40) {
    const parent = byId.get(String(current.parent_id));
    if (!parent) break;
    out.push(Number(parent.id));
    current = parent;
  }
  return out;
}

function teamInstructionWritable(item, previousItems, grant) {
  if (!item || !canWriteTeamInstructions(grant?.permissions)) return false;
  const allowed = instructionFolderIds(grant);
  if (!allowed.length) return true;
  const byId = instructionById(previousItems);
  const id = item.id != null ? Number(item.id) : NaN;
  const parentId = item.parent_id == null || item.parent_id === '' ? null : Number(item.parent_id);
  if (parentId && allowed.includes(parentId)) return true;
  if (parentId && instructionAncestorIds(parentId, byId).some(a => allowed.includes(a))) return true;
  if (Number.isFinite(id) && allowed.includes(id)) return true;
  if (Number.isFinite(id) && instructionAncestorIds(id, byId).some(a => allowed.includes(a))) return true;
  return false;
}

function mergeAllowedTeamInstructions(previousData, nextData, grant) {
  const previousItems = Array.isArray(previousData?.instructions) ? previousData.instructions : [];
  const incoming = (Array.isArray(nextData?.instructions) ? nextData.instructions : []).filter(item => {
    const existing = previousItems.find(row => String(row?.id) === String(item?.id));
    if (existing) {
      return teamInstructionWritable(existing, previousItems, grant) &&
        teamInstructionWritable(item, previousItems, grant);
    }
    return teamInstructionWritable(item, previousItems, grant);
  });
  const deletedIds = deletedIdsFromTombstones(nextData?._deletedItems, 'instructions').filter(id => {
    const item = previousItems.find(row => String(row?.id) === String(id));
    return teamInstructionWritable(item, previousItems, grant);
  });
  return mergeTeamIdCollection(previousItems, incoming, deletedIds);
}

function mergeTeamInstructionTombstones(current, incoming, previousItems, grant) {
  const src = incoming?.instructions;
  if (!src || typeof src !== 'object' || Array.isArray(src)) return current;
  const out = current && typeof current === 'object' && !Array.isArray(current) ? { ...current } : {};
  const prevMap = out.instructions && typeof out.instructions === 'object' && !Array.isArray(out.instructions)
    ? { ...out.instructions }
    : {};
  Object.entries(src).forEach(([id, at]) => {
    const item = (previousItems || []).find(row => String(row?.id) === String(id));
    if (!teamInstructionWritable(item, previousItems, grant)) return;
    prevMap[id] = at || prevMap[id] || new Date().toISOString();
  });
  out.instructions = prevMap;
  return out;
}

function mergeTeamIdCollection(previousItems, incomingItems, deletedIds) {
  const deleted = new Set((deletedIds || []).map(id => String(id)).filter(Boolean));
  const incoming = Array.isArray(incomingItems) ? incomingItems : [];
  const incomingById = new Map();
  incoming.forEach(item => {
    if (!item || item.id == null) return;
    incomingById.set(String(item.id), item);
  });
  const next = [];
  const seen = new Set();
  (Array.isArray(previousItems) ? previousItems : []).forEach(item => {
    if (!item || item.id == null) return;
    const id = String(item.id);
    if (deleted.has(id)) return;
    seen.add(id);
    next.push(incomingById.has(id) ? incomingById.get(id) : item);
  });
  incoming.forEach(item => {
    if (!item || item.id == null) return;
    const id = String(item.id);
    if (deleted.has(id) || seen.has(id)) return;
    seen.add(id);
    next.push(item);
  });
  return next;
}

function deletedIdsFromTombstones(tombstones, key) {
  const map = tombstones && typeof tombstones === 'object' && !Array.isArray(tombstones)
    ? tombstones[key]
    : null;
  if (!map || typeof map !== 'object' || Array.isArray(map)) return [];
  return Object.keys(map);
}

// Expense imports use a narrow delta permission. Ordinary expense edits remain owner-managed.
function allowedTeamExpenseImport(previousData, change, grant, actorId) {
  const permissions = grant?.permissions || [];
  if (!change || !actorId || !permissions.includes('payments') || !permissions.includes('dashboard')) return null;
  const previous = new Map((previousData.expenses || []).map(row => [String(row.id), row]));
  const accounts = new Set((previousData.financial_accounts || []).map(row => String(row.id)));
  const existingTombs = previousData._deletedItems?.expenses || {};
  const imported = row => row?.import_source === 'excel_finance' &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.import_batch_id || '');
  const isOpenCheque = row => row?.cheque && typeof row.cheque === 'object' &&
    row.source === 'supplier_payment' && Number(row.amount) === 0 &&
    Number(row.cheque.status) === 0 && Number.isFinite(Number(row.cheque.amount)) && Number(row.cheque.amount) > 0 &&
    /^\d{4}\/\d{2}\/\d{2}$/.test(row.cheque.due || '');
  const upsert = (Array.isArray(change.upsert) ? change.upsert : []).filter(row =>
    imported(row) && Number.isSafeInteger(row.id) && row.id > 0 &&
    !previous.has(String(row.id)) && !Object.hasOwn(existingTombs, String(row.id)) &&
    ((Number.isFinite(row.amount) && row.amount > 0) || isOpenCheque(row)) &&
    /^\d{4}\/\d{2}\/\d{2}$/.test(row.date_jalali || '') &&
    (row.account_id === null || (!isOpenCheque(row) && accounts.has(String(row.account_id))))
  ).map(row => ({
    id: row.id, amount: row.amount, date_jalali: row.date_jalali, account_id: isOpenCheque(row) ? null : row.account_id,
    category: String(row.category || 'سایر'), description: String(row.description || ''),
    currency: String(row.currency || 'تومان'), payment_method: String(row.payment_method || ''),
    ...(isOpenCheque(row) ? { source: 'supplier_payment', supplier_id: row.supplier_id || null, cheque: row.cheque } : {}),
    import_source: 'excel_finance', import_batch_id: row.import_batch_id, import_actor_id: actorId,
    created_at: row.created_at, updated_at: row.updated_at,
  }));
  const deleteIds = (Array.isArray(change.delete) ? change.delete : []).filter(id => {
    const row = previous.get(String(id));
    return imported(row) && row.import_actor_id === actorId;
  });
  return { upsert, delete: deleteIds };
}

function allowedTeamDocumentPatch(patch, grant) {
  const collections = {};
  const scalars = {};
  const srcCollections = patch?.collections && typeof patch.collections === 'object' ? patch.collections : {};
  const srcScalars = patch?.scalars && typeof patch.scalars === 'object' ? patch.scalars : {};
  const permissions = grant?.permissions || [];
  if (Object.prototype.hasOwnProperty.call(srcScalars, '_lastSaved')) {
    scalars._lastSaved = srcScalars._lastSaved;
  }
  const writable = teamWritableCollections(permissions);
  const deletable = new Set(teamDeletableCollections(permissions));
  writable.forEach(key => {
    if (!srcCollections[key]) return;
    collections[key] = deletable.has(key) ? srcCollections[key] : { ...srcCollections[key], delete: [] };
  });
  if (canWriteTeamArchiveSettings(permissions)) {
    ARCHIVE_SCALAR_KEYS.forEach(key => {
      if (Object.prototype.hasOwnProperty.call(srcScalars, key)) scalars[key] = srcScalars[key];
    });
  }
  if (canWriteTeamInstructions(permissions) && srcCollections.instructions) {
    collections.instructions = srcCollections.instructions;
  }
  const tombKeys = [...deletable].concat(canWriteTeamInstructions(permissions) ? ['instructions'] : []);
  const tombs = filterTeamTombstones(srcScalars._deletedItems, tombKeys);
  if (tombs && Object.keys(tombs).length) scalars._deletedItems = tombs;
  return { collections, scalars };
}

function teamTodoWriteApplied(oldTodo, savedTodo, incoming, operation) {
  if (!incoming) return true;
  if (!savedTodo) return false;
  const op = String(operation || 'upsert');
  if (op === 'complete') {
    if (incoming.done) return !!savedTodo.done;
    const incomingKey = scheduledKey(incoming);
    const savedKey = scheduledKey(savedTodo);
    const oldKey = scheduledKey(oldTodo);
    if (incomingKey && oldKey && savedKey > oldKey) return true;
    if (incomingKey && oldKey && incomingKey > oldKey && savedKey >= incomingKey) return true;
    return !!savedTodo.done && !oldTodo?.done;
  }
  if (op === 'reopen') return !savedTodo.done;
  return JSON.stringify(savedTodo) !== JSON.stringify(oldTodo);
}

// For rows built from the request itself: the signature fields replace whatever the client sent.
function signatureFields(incoming, old, { manager = false } = {}) {
  const has = (todo, key) => !!todo && Object.prototype.hasOwnProperty.call(todo, key);
  const out = signatureChange(incoming, old, { manager });
  // The manager decides whether a signature is needed; for a new row (no old one) its maker does.
  if (old && !manager) {
    if (has(old, 'requires_signature')) out.requires_signature = old.requires_signature;
    else if (has(incoming, 'requires_signature')) out.requires_signature = 'none';
  } else if (has(incoming, 'requires_signature')) {
    out.requires_signature = signatureMode(incoming.requires_signature, old?.requires_signature);
  }
  return out;
}

function mergeAllowedTeamTodos(previousData, nextData, grant, operation = 'upsert') {
  if (!grant || !previousData || !nextData) return nextData;
  const memberEmail = grant.email;
  const op = String(operation || 'upsert');
  // Legacy invites with an empty permission list could always tick their own
  // tasks; that stays for complete/reopen only.
  const permissions = (grant.permissions || []).length || (op !== 'complete' && op !== 'reopen')
    ? (grant.permissions || [])
    : TODO_DEFAULT_STAFF_PERMISSIONS.slice();
  const previousTodos = Array.isArray(previousData.todos) ? previousData.todos : [];
  const incomingTodos = Array.isArray(nextData.todos) ? nextData.todos : [];
  const ownStaffIds = ownStaffIdsForGrant(previousData, grant);
  const incomingTodosNormalized = incomingTodos.map(todo => {
    if (!todo || !isCompletionSnapshot(todo)) return todo;
    if (todoAssignedToMember(todo, memberEmail, ownStaffIds)) return todo;
    const root = previousTodos.find(old => String(old?.id) === String(todoRootId(todo)));
    if (!root || !todoAssignedToMember(root, memberEmail, ownStaffIds)) return todo;
    return {
      ...todo,
      assignee_id: todo.assignee_id ?? root.assignee_id,
      assigneeId: todo.assigneeId ?? root.assigneeId ?? root.assignee_id,
      staff_id: todo.staff_id ?? root.staff_id ?? root.assignee_id,
      assignee_email: todo.assignee_email || root.assignee_email,
    };
  });
  const incomingById = new Map(incomingTodosNormalized.map(t => [String(t.id), t]));
  const tombstones = existingTodoTombstones(previousData);
  const deletedTodoIds = new Set(
    (Array.isArray(nextData._deletedTodoIds) ? nextData._deletedTodoIds : [])
      .map(id => String(id))
      .filter(Boolean)
  );
  const addDeletedMap = (map) => {
    if (!map || typeof map !== 'object' || Array.isArray(map)) return;
    Object.keys(map).forEach(id => { if (id) deletedTodoIds.add(String(id)); });
  };
  addDeletedMap(previousData._deletedItems?.todos);
  addDeletedMap(nextData._deletedItems?.todos);
  existingTodoTombstones(previousData).forEach(id => deletedTodoIds.add(id));
  // «ویرایش کارهای مدیر» is not «حذف کار»; ticking needs «تیک‌زدن کارهای
  // خودش» (or a manager permission) — the operation name grants nothing.
  const canDeleteTodos = permissions.includes('todo_delete') ||
    permissions.includes('todo_manage_staff');
  const managesSignatures = permissions.includes('todo_edit_manager') || permissions.includes('todo_manage_staff');
  const canCompleteAssigned = permissions.includes('todo_complete_own') ||
    permissions.includes('todo_edit_manager') ||
    permissions.includes('todo_manage_staff');
  const validCompletionSnapshots = incomingTodosNormalized.filter(todo => {
    if (!canCompleteAssigned || !isCompletionSnapshot(todo)) return false;
    if (!todoAssignedToMember(todo, memberEmail, ownStaffIds)) return false;
    const root = String(todoRootId(todo));
    return previousTodos.some(oldTodo =>
      String(todoRootId(oldTodo)) === root &&
      todoAssignedToMember(oldTodo, memberEmail, ownStaffIds)
    );
  });
  const completedRoots = new Set(validCompletionSnapshots.map(todo => String(todoRootId(todo))));
  const nextTodos = previousTodos.map(oldTodo => {
    const requestedDelete = deletedTodoIds.has(String(oldTodo.id)) || deletedTodoIds.has(String(todoRootId(oldTodo)));
    // Without «حذف کار» a teammate may delete only tasks they created
    // themselves, never a task the manager assigned to them.
    const canDeleteThisTodo = canDeleteTodos ||
      (permissions.includes('todo_create_self') &&
        todoAssignedToMember(oldTodo, memberEmail, ownStaffIds) &&
        todoCreatedByMember(oldTodo, grant));
    if (
      requestedDelete &&
      canDeleteThisTodo &&
      todoVisibleToTeamMember(oldTodo, memberEmail, permissions, ownStaffIds, teamTodoCategoriesForGrant(grant), false)
    ) {
      return null;
    }
    const incoming = incomingById.get(String(oldTodo.id));
    if (!incoming) return oldTodo;
    if (todoReviewedByMember(oldTodo, memberEmail, ownStaffIds) && oldTodo.done &&
        (oldTodo.status === 'pending_review' || !permissions.includes('todo_edit_manager'))) {
      return reviewerDecision(oldTodo, incoming, { userId: grant.userId, memberEmail });
    }
    // Whose task it is comes from the stored row; a request that names its sender as the assignee proves nothing.
    const assignedToMember = todoAssignedToMember(oldTodo, memberEmail, ownStaffIds);
    // Whoever may tick their own tasks may also see them for that tick.
    const visible = todoVisibleToTeamMember(oldTodo, memberEmail, permissions, ownStaffIds, teamTodoCategoriesForGrant(grant), false) ||
      (assignedToMember && canCompleteAssigned);
    if (!visible) return oldTodo;
    const canCompleteOwn = assignedToMember && (
      permissions.includes('todo_complete_own') ||
      permissions.includes('todo_edit_manager') ||
      permissions.includes('todo_manage_staff')
    );
    const canEditOwn = todoAssignedToMember(oldTodo, memberEmail, ownStaffIds) && (
      permissions.includes('todo_create_self') ||
      permissions.includes('todo_complete_own')
    );
    const canReportOwn = assignedToMember && (
      permissions.includes('todo_report_own') ||
      permissions.includes('todo_edit_manager') ||
      permissions.includes('todo_manage_staff')
    );
    const canEditManager = permissions.includes('todo_edit_manager');
    if (canEditManager) return keepReviewRules({ ...oldTodo, ...incoming, ...signatureFields(incoming, oldTodo, { manager: true }) }, oldTodo, { mayChangeSetup: !assignedToMember && !todoAssignedToMember(incoming, memberEmail, ownStaffIds) });
    const signature = canCompleteOwn || canReportOwn
      ? signatureChange(incoming, oldTodo, { manager: managesSignatures }) : {};
    if (signature.customer_signature == null && !oldTodo.customer_signature) delete signature.customer_signature;
    // A date moved forward in an edit is a reschedule, not a recurring tick.
    const isOwnEdit = canEditOwn && op === 'edit';
    const dateAdvanced = !isOwnEdit && scheduledKey(incoming) > scheduledKey(oldTodo);
    const wantsComplete = !!incoming.done !== !!oldTodo.done || dateAdvanced ||
      String(incoming.status || '') !== String(oldTodo.status || '');
    if (!canCompleteOwn && wantsComplete) {
      if (!canReportOwn) return oldTodo;
      return {
        ...oldTodo,
        staff_report: incoming.staff_report || oldTodo.staff_report || '',
        report_updated_at: incoming.report_updated_at || oldTodo.report_updated_at || null,
        ...signature,
      };
    }
    const nextDone = canCompleteOwn ? !!incoming.done : !!oldTodo.done;
    const nextDoneAt = canCompleteOwn
      ? (nextDone ? (incoming.done_at || incoming.completedAt || incoming.completed_at || oldTodo.done_at || new Date().toISOString()) : null)
      : oldTodo.done_at;
    const nextStatus = canCompleteOwn
      ? (nextDone ? (incoming.status || oldTodo.status || 'completed') : (incoming.status || 'pending'))
      : oldTodo.status;
    const completedRecurringOccurrence = canCompleteOwn && !incoming.done && (
      completedRoots.has(String(todoRootId(oldTodo))) ||
      ((op === 'complete' || (oldTodo.repeat && oldTodo.repeat !== 'none')) && dateAdvanced)
    );
    const ownEdits = {};
    if (canEditOwn && op !== 'complete' && op !== 'reopen') {
      TEAM_ASSIGNEE_EDITABLE_FIELDS.forEach(field => {
        if (Object.prototype.hasOwnProperty.call(incoming, field)) ownEdits[field] = incoming[field];
      });
    }
    const edited = Object.keys(ownEdits).some(field =>
      JSON.stringify(ownEdits[field]) !== JSON.stringify(oldTodo[field]));
    return keepReviewRules({
      ...oldTodo,
      ...ownEdits,
      done: nextDone,
      done_at: nextDoneAt,
      completedAt: canCompleteOwn ? nextDoneAt : oldTodo.completedAt,
      completed_at: canCompleteOwn ? nextDoneAt : oldTodo.completed_at,
      completed_by: canCompleteOwn ? (incoming.completed_by || memberEmail) : oldTodo.completed_by,
      completed_by_email: canCompleteOwn ? (incoming.completed_by_email || memberEmail) : oldTodo.completed_by_email,
      status: nextStatus,
      // Answers, files and collected money arrive with the tick that finishes the task.
      ...(canCompleteOwn && nextDone && !oldTodo.done
        ? completionEvidence(incoming, oldTodo, { canRecordMoney: permissions.includes('payments') }) : {}),
      staff_report: canReportOwn ? (incoming.staff_report || oldTodo.staff_report || '') : oldTodo.staff_report,
      report_updated_at: canReportOwn ? (incoming.report_updated_at || oldTodo.report_updated_at || null) : oldTodo.report_updated_at,
      ...signature,
      history: canCompleteOwn || canReportOwn ? (incoming.history || oldTodo.history) : oldTodo.history,
      updated_at: canCompleteOwn || canReportOwn || edited ? (incoming.updated_at || oldTodo.updated_at) : oldTodo.updated_at,
      ...(completedRecurringOccurrence ? {
        date_jalali: incoming.date_jalali || oldTodo.date_jalali,
        scheduled_date: incoming.scheduled_date || incoming.scheduledDate || oldTodo.scheduled_date,
        scheduledDate: incoming.scheduledDate || incoming.scheduled_date || oldTodo.scheduledDate,
        occurrence_date: incoming.occurrence_date || incoming.scheduled_date || incoming.date_jalali || oldTodo.occurrence_date,
        recurrence_parent_id: incoming.recurrence_parent_id || todoRootId(oldTodo),
        archived: false,
        // The signature belongs to the finished turn, not to the next one.
        ...(oldTodo.customer_signature || signature.customer_signature ? { customer_signature: null } : {}),
      } : {}),
    }, oldTodo);
  }).filter(Boolean);
  const canCreateOthers = permissions.includes('todo_create_others') ||
    permissions.includes('todo_manage_staff');
  if (permissions.includes('todo_create_self') || canCreateOthers || validCompletionSnapshots.length) {
    const completionSnapshotIds = new Set(validCompletionSnapshots.map(todo => String(todo.id)));
    const existingSnapshotKeys = new Set();
    nextTodos.forEach(todo => {
      if (isCompletionSnapshot(todo)) existingSnapshotKeys.add(completionSnapshotKey(todo));
    });
    incomingTodosNormalized.forEach(todo => {
      if (previousTodos.some(x => String(x.id) === String(todo.id))) return;
      if (tombstones.has(String(todo.id))) return;
      const isSnapshot = completionSnapshotIds.has(String(todo.id));
      const mine = todoAssignedToMember(todo, memberEmail, ownStaffIds);
      if (mine) {
        if (!permissions.includes('todo_create_self') && !isSnapshot) return;
      } else if (!(canCreateOthers && !isCompletionSnapshot(todo) && (todoAssignedToBusinessStaff(todo, previousData) || todoAssignedToOwner(todo)))) {
        return;
      }
      if (isCompletionSnapshot(todo) && existingSnapshotKeys.has(completionSnapshotKey(todo))) return;
      if (isCompletionSnapshot(todo)) existingSnapshotKeys.add(completionSnapshotKey(todo));
      // The server records who made a teammate's task (delete rights depend on it).
      // A new row never arrives already approved.
      const root = previousTodos.find(old => String(old?.id) === String(todoRootId(todo)));
      nextTodos.push(isCompletionSnapshot(todo) ? reviewSnapshot({
        ...todo,
        ...completionEvidence(todo, null, { canRecordMoney: permissions.includes('payments') }),
        ...signatureFields(todo, root, { manager: managesSignatures }),
      }, root) : {
        ...(todo.done ? reviewSnapshot(todo, todo) : todo),
        ...signatureFields(todo, null),
        created_by: grant.userId || todo.created_by,
        created_by_email: memberEmail,
      });
    });
  }
  const dedupedTodos = dropDuplicateCompletionSnapshots(nextTodos);
  return {
    ...previousData,
    todos: dedupedTodos,
    _todoTombstones: mergeTodoTombstones(
      previousData,
      dedupedTodos.map(t => t.id),
      previousTodos
        .map(todo => String(todo?.id))
        .filter(id => id && !dedupedTodos.some(todo => String(todo?.id) === id))
    ),
    _lastSaved: nextData._lastSaved || previousData._lastSaved,
  };
}

// پول شمرده‌شده را همکار بعداً نمی‌تواند عوض کند؛ فقط ردیف تازه پذیرفته می‌شود و «باید باشد» از او گرفته نمی‌شود مگر مدیریت مالی داشته باشد.
function appendTeamRegisterClosings(previousRows, nextRows, permissions) {
  const stored = Array.isArray(previousRows) ? previousRows : [];
  const known = new Set(stored.map(row => String(row?.id)));
  const seesGap = (permissions || []).includes('dashboard');
  const fresh = [];
  for (const row of Array.isArray(nextRows) ? nextRows : []) {
    if (!row || row.id == null || known.has(String(row.id))) continue;
    known.add(String(row.id));
    fresh.push(seesGap ? row : { ...row, expected: null });
  }
  return stored.concat(fresh);
}

function mergeAllowedTeamDocument(previousData, nextData, grant) {
  const merged = mergeAllowedTeamTodos(previousData, nextData, grant);
  if (!grant || !previousData || !nextData) return merged;
  const writable = teamWritableCollections(grant.permissions);
  const canInstructions = canWriteTeamInstructions(grant.permissions);
  if (!writable.length && !canInstructions) return merged;
  const tombstones = filterTeamTombstones(nextData._deletedItems, teamDeletableCollections(grant.permissions));
  if (writable.length) {
    writable.forEach(key => {
      if (key !== 'students' && !Array.isArray(nextData[key]) && !deletedIdsFromTombstones(tombstones, key).length) return;
      if (key === 'partner_jobs') {
        merged[key] = guardTeamPartnerJobs(previousData[key], nextData[key], ownStaffIdsForGrant(previousData, grant));
        return;
      }
      if (key === 'register_closings') {
        const gone = previousData._deletedItems?.register_closings || {};
        merged[key] = appendTeamRegisterClosings(previousData[key], (Array.isArray(nextData[key]) ? nextData[key] : []).filter(row => !gone[String(row?.id)]), grant.permissions);
        return;
      }
      merged[key] = mergeTeamIdCollection(
        previousData[key],
        nextData[key],
        deletedIdsFromTombstones(tombstones, key)
      );
    });
    if (canWriteTeamArchiveSettings(grant.permissions)) {
      ARCHIVE_SCALAR_KEYS.forEach(key => {
        if (Object.prototype.hasOwnProperty.call(nextData, key)) merged[key] = nextData[key];
      });
    }
    // Merge only the teammate's own collection tombstones into the owner's;
    // never replace the owner's whole _deletedItems map.
    const ownerTombs = previousData._deletedItems && typeof previousData._deletedItems === 'object' && !Array.isArray(previousData._deletedItems)
      ? { ...previousData._deletedItems }
      : {};
    Object.entries(tombstones || {}).forEach(([key, map]) => {
      ownerTombs[key] = { ...(ownerTombs[key] || {}), ...map };
    });
    merged._deletedItems = ownerTombs;
  }
  if (canInstructions) {
    merged.instructions = mergeAllowedTeamInstructions(previousData, nextData, grant);
    merged._deletedItems = mergeTeamInstructionTombstones(
      merged._deletedItems || previousData._deletedItems,
      nextData._deletedItems,
      previousData.instructions,
      grant
    );
  }
  merged._lastSaved = nextData._lastSaved || previousData._lastSaved;
  return merged;
}

module.exports = {
  staffEmail,
  ownStaffRowsForGrant,
  ownStaffIdsForGrant,
  attachClaimedStaffId,
  grantHasLinkedStaff,
  todoAssignedToMember,
  todoReviewedByMember,
  todoForTeamMember,
  todoAssignedToOwner,
  todoRootId,
  todoSharedWith,
  todoVisibleToTeamMember,
  TEAM_TODO_CATEGORY_KEYS,
  TEAM_TODO_DEFAULT_CATEGORIES,
  normalizeTeamTodoCategories,
  teamTodoCategoriesForGrant,
  existingTodoTombstones,
  mergeTodoTombstones,
  mergeAllowedTeamTodos,
  mergeAllowedTeamDocument,
  allowedTeamDocumentPatch,
  allowedTeamExpenseImport,
  canWriteTeamStudents,
  canWriteTeamInstructions,
  teamWritableCollections,
  teamCanReadCollection,
  teamCanReadDocumentKey,
  teamMetaForRead,
  TEAM_META_DISPLAY_KEYS,
  filterTeamInstructionsForRead,
  TEAM_DOCUMENT_KEY_PERMISSIONS,
  TEAM_COLLECTION_READ_PERMISSIONS,
  TEAM_COLLECTION_WRITE_PERMISSIONS,
  TEAM_STUDENT_RELATED_COLLECTIONS,
  isCompletionSnapshot,
  teamTodoWriteApplied,
  sanitizeCustomerSignature,
};
