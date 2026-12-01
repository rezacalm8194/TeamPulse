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
  ['todo_day_notes', 'todo_calendar_events', 'preferences', 'admin_settings', 'meta',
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
