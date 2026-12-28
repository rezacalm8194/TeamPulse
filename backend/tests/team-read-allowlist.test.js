// Owner data leaking to teammates (1405/09/10): anything not explicitly
// granted must be owner-only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  teamCanReadCollection,
  teamCanReadDocumentKey,
  filterTeamInstructionsForRead,
} = require('../utils/teamTodoMerge');

const DEFAULT = ['todolist', 'todo_view_assigned', 'todo_complete_own', 'todo_report_own', 'todo_view_self_report', 'todo_create_self'];

test('owner-only keys never reach a basic teammate', () => {
  ['todo_day_notes', 'todo_calendar_events', 'preferences', 'admin_settings',
    'goals', 'habits', 'expenses', 'financial_accounts', 'students', 'payments',
    'some_future_key', '_gdrive_token', 'party_links'].forEach(key => {
    assert.equal(teamCanReadDocumentKey(DEFAULT, key), false, key);
  });
});

test('unlisted collections are denied by default', () => {
  assert.equal(teamCanReadCollection(['students', 'dashboard', 'staff'], 'unknown_collection'), false);
});

test('teammate still gets what the app needs to work', () => {
  ['todos', 'staff', 'team_members', 'todo_forms_cfg', '_lastSaved', '_todoIdHighWater'].forEach(key => {
    assert.equal(teamCanReadDocumentKey(DEFAULT, key), true, key);
  });
});

test('customer permission unlocks customer lookups but not owner notes', () => {
  const p = ['customerlist'];
  assert.equal(teamCanReadDocumentKey(p, 'students'), true);
  assert.equal(teamCanReadDocumentKey(p, 'archive_columns'), true);
  assert.equal(teamCanReadDocumentKey(p, 'package_types'), true);
  assert.equal(teamCanReadDocumentKey(p, 'payments'), false);
  assert.equal(teamCanReadDocumentKey(p, 'todo_day_notes'), false);
  assert.equal(teamCanReadDocumentKey(p, 'todo_calendar_events'), false);
});

test('supplier keys follow the suppliers permission', () => {
  assert.equal(teamCanReadDocumentKey(DEFAULT, 'supplier_payments'), false);
  assert.equal(teamCanReadDocumentKey(['suppliers'], 'supplier_payments'), true);
});

test('instructions limited to chosen folders', () => {
  const items = [
    { id: 1, title: 'ریشه', parent_id: null },
    { id: 2, title: 'پوشه مجاز', parent_id: 1 },
    { id: 3, title: 'داخل مجاز', parent_id: 2 },
    { id: 4, title: 'پوشه خصوصی', parent_id: 1 },
    { id: 5, title: 'داخل خصوصی', parent_id: 4 },
  ];
  const out = filterTeamInstructionsForRead(items, { instructionFolders: [2] }).map(x => x.id).sort();
  assert.deepEqual(out, [1, 2, 3]);
  assert.equal(filterTeamInstructionsForRead(items, { instructionFolders: [] }).length, 5);
});

// «فقط کارهای مربوط به مشتری» + دسته‌بندی از تنظیمات هم‌تیمی (1405/09/10)
const { todoVisibleToTeamMember, teamTodoCategoriesForGrant, mergeAllowedTeamTodos } = require('../utils/teamTodoMerge');
const EMAIL = 's1@x.test';
const OWN = new Set(['1']);
const TEAM_VIEW = [...DEFAULT, 'todo_view_team'];
const todos = {
  ownerPersonal: { id: 10, title: 'خرید شخصی مدیر', category: 'personal' },
  ownerGeneral: { id: 11, title: 'کار عمومی', category: 'general' },
  client: { id: 12, title: 'پیگیری مشتری', category: 'clients' },
  noCategory: { id: 13, title: 'بدون دسته' },
  assignedPersonal: { id: 14, title: 'سپرده به فاطمه', category: 'personal', assignee_id: 1, assignee_email: EMAIL },
  colleagueClient: { id: 15, title: 'مشتری همکار', category: 'clients', assignee_id: 2 },
};

test('default: teammate sees only customer tasks, never the manager\'s personal ones', () => {
  const cats = teamTodoCategoriesForGrant({});
  assert.deepEqual(cats, ['clients']);
  const v = t => todoVisibleToTeamMember(t, EMAIL, TEAM_VIEW, OWN, cats);
  assert.equal(v(todos.ownerPersonal), false);
  assert.equal(v(todos.ownerGeneral), false);
  assert.equal(v(todos.noCategory), false);
  assert.equal(v(todos.client), true);
  assert.equal(v(todos.colleagueClient), true);
});

test('a task given to the teammate is always visible, whatever its category', () => {
  const cats = teamTodoCategoriesForGrant({ todoCategories: ['clients'] });
  assert.equal(todoVisibleToTeamMember(todos.assignedPersonal, EMAIL, DEFAULT, OWN, cats), true);
});

test('manager can open more categories from teammate settings', () => {
  const cats = teamTodoCategoriesForGrant({ todoCategories: ['clients', 'general'] });
  assert.equal(todoVisibleToTeamMember(todos.ownerGeneral, EMAIL, TEAM_VIEW, OWN, cats), true);
  assert.equal(todoVisibleToTeamMember(todos.noCategory, EMAIL, TEAM_VIEW, OWN, cats), true);
  assert.equal(todoVisibleToTeamMember(todos.ownerPersonal, EMAIL, TEAM_VIEW, OWN, cats), false);
});

test('no category selected: only the teammate\'s own tasks', () => {
  const cats = teamTodoCategoriesForGrant({ todoCategories: [] });
  assert.equal(todoVisibleToTeamMember(todos.client, EMAIL, TEAM_VIEW, OWN, cats), false);
  assert.equal(todoVisibleToTeamMember(todos.assignedPersonal, EMAIL, TEAM_VIEW, OWN, cats), true);
});

test('teammate cannot edit or delete a hidden-category task', () => {
  const prev = { staff: [{ id: 1, email: EMAIL }], todos: [todos.ownerPersonal] };
  const g = { email: EMAIL, userId: 'u-s1', staffId: '1', permissions: [...TEAM_VIEW, 'todo_edit_manager', 'todo_delete'], todoCategories: ['clients'] };
  const edited = mergeAllowedTeamTodos(prev, { todos: [{ ...todos.ownerPersonal, title: 'تغییر' }] }, g, 'edit');
  assert.equal(edited.todos[0].title, 'خرید شخصی مدیر');
  const del = mergeAllowedTeamTodos(prev, { todos: [], _deletedTodoIds: ['10'] }, g, 'delete');
  assert.ok(del.todos.some(t => t.id === 10));
});

// هستی (پرسنل فاطمه) تقویم شمسی می‌دید در حالی که حساب فاطمه میلادی است (۱۴۰۵/۰۹/۱۱)
const { teamMetaForRead } = require('../utils/teamTodoMerge');

test('every teammate gets the account calendar/timezone, but not finance settings', () => {
  const meta = { calendarType: 'gregorian', timezone: 'Europe/Berlin', appTitle: 'فاطمه', earner_custom: ['x'], tx_columns: ['y'], automation: { a: 1 } };
  assert.equal(teamCanReadDocumentKey(DEFAULT, 'meta'), true);
  const basic = teamMetaForRead(meta, DEFAULT);
  assert.equal(basic.calendarType, 'gregorian');
  assert.equal(basic.timezone, 'Europe/Berlin');
  assert.equal(basic.appTitle, 'فاطمه');
  assert.equal(basic.earner_custom, undefined);
  assert.equal(basic.tx_columns, undefined);
  assert.equal(basic.automation, undefined);
  assert.deepEqual(teamMetaForRead(meta, ['payments']), meta);
});

test('teammate app adopts the owner calendar even when its cached copy looks newer', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const app = fs.readFileSync(path.resolve(__dirname, '../../app.js'), 'utf8');
  const grab = name => {
    const m = new RegExp(`function ${name}\\(`).exec(app);
    let d = 0;
    for (let i = app.indexOf('{', m.index); i < app.length; i++) {
      if (app[i] === '{') d++;
      if (app[i] === '}' && --d === 0) return app.slice(m.index, i + 1);
    }
  };
  const keys = /const TEAM_OWNER_DISPLAY_META_KEYS = \[[\s\S]*?\];/.exec(app)[0];
  let applied = 0;
  const ctx = { _db: { meta: { calendarType: 'jalali', earner_custom: ['mine'] } }, META: { calendarType: 'jalali' }, applyMetaToUI: () => { applied++; } };
  vm.createContext(ctx);
  vm.runInContext(keys.replace('const ', 'var ') + '\n' + grab('_metaLegacyTerms') + '\n' + grab('_teamAdoptOwnerDisplayMeta'), ctx);
  const local = { meta: { calendarType: 'jalali' } };
  const changed = ctx._teamAdoptOwnerDisplayMeta({ meta: { calendarType: 'gregorian', timezone: 'Asia/Tehran' } }, local);
  assert.equal(changed, true);
  assert.equal(ctx._db.meta.calendarType, 'gregorian');
  assert.equal(ctx._db.meta.earner_custom[0], 'mine');
  assert.equal(local.meta.calendarType, 'gregorian');
  assert.equal(ctx.META.calendarType, 'gregorian');
  assert.equal(applied, 1);
  assert.match(app, /if \(teamSession\) _teamAdoptOwnerDisplayMeta\(data, localBeforeLoad\);/);
});

test('receipt header reaches staff who sell, not everyone', () => {
  assert.equal(teamCanReadDocumentKey(['payments'], 'invoice_settings'), true);
  assert.equal(teamCanReadDocumentKey(['instructions'], 'invoice_settings'), false);
});
