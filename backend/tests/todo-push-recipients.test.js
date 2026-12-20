const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  todoHasStaffAssignee,
  todoShouldNotifyOwner,
  todoShouldNotifyTeamMember,
  todoFormShouldNotifyOwner,
  todoFormShouldNotifyTeamMember,
} = require('../utils/todoPushRecipients');

const grant = {
  email: 'hasti@example.test',
  staffId: '12',
  permissions: ['todolist', 'todo_view_assigned', 'todo_complete_own'],
};

test('assigned staff todos notify the linked member even if staff email differs', () => {
  const data = { staff: [{ id: 12, email: 'old-hasti@example.test' }] };
  const todo = { id: 1, title: 'چک‌لیست امروز', assignee_id: 12 };
  assert.equal(todoHasStaffAssignee(todo), true);
  assert.equal(todoShouldNotifyOwner(todo), false);
  assert.equal(todoShouldNotifyTeamMember(todo, data, grant), true);
});

test('owner personal todos notify the owner, not other staff', () => {
  const todo = { id: 2, title: 'کار خودم', date_jalali: '1405/06/23' };
  assert.equal(todoHasStaffAssignee(todo), false);
  assert.equal(todoShouldNotifyOwner(todo), true);
  assert.equal(todoShouldNotifyTeamMember(todo, { staff: [{ id: 12 }] }, grant), false);
});

test('a teammate is not notified for another staff member\'s task', () => {
  const todo = { id: 3, assignee_id: 99, assignee_email: 'other@example.test' };
  assert.equal(todoShouldNotifyTeamMember(todo, { staff: [{ id: 12 }, { id: 99 }] }, grant), false);
});

test('reminder cron uses grant staffId matching instead of staff-row email only', () => {
  const reminders = fs.readFileSync(path.join(__dirname, '../routes/reminders.js'), 'utf8');
  assert.match(reminders, /require\('\.\.\/utils\/todoPushRecipients'\)/);
  assert.match(reminders, /todoShouldNotifyOwner\(todo\)/);
  assert.match(reminders, /todoShouldNotifyTeamMember\(todo, userData, grant\)/);
  assert.match(reminders, /staff_id/);
  assert.doesNotMatch(reminders, /function ownStaffIdsForEmail\(/);
  assert.match(reminders, /todoFormShouldNotifyOwner\(todo\)/);
  assert.match(reminders, /todoFormShouldNotifyTeamMember\(todo, userData, grant, sub\)/);
  assert.match(reminders, /\{\s*kind:\s*'todo-form'\s*\}/);
});

test('incomplete form warning (todo-form) notifies both owner and manager/creator assistant on work tasks, but never on personal tasks', () => {
  const assistantGrant = {
    email: 'hasti@example.test',
    staffId: '12',
    permissions: ['todolist', 'todo_view_team', 'todo_manage_staff'],
  };
  const basicCreatorGrant = {
    email: 'creator@example.test',
    staffId: '15',
    permissions: ['todolist'],
  };
  const workTodo = { id: 10, title: 'پروژه با آنجی ساعت ۱۲', category: 'general', created_by: 'u-creator' };
  const personalTodo = { id: 11, title: 'ارسال ویدئو', category: 'personal', created_by: 'u-creator' };
  const personalFaTodo = { id: 12, title: 'کار شخصی', category: 'شخصی', created_by: 'u-creator' };

  // Both Fatemeh (owner) and Hasti (assistant/manager) get todo-form on work tasks
  assert.equal(todoFormShouldNotifyOwner(workTodo), true);
  assert.equal(todoFormShouldNotifyTeamMember(workTodo, {}, assistantGrant), true);
  // Creator also gets todo-form on work tasks they created for the owner
  assert.equal(todoFormShouldNotifyTeamMember(workTodo, {}, basicCreatorGrant, { subscriber_user_id: 'u-creator' }), true);
  // Unrelated basic staff member does not get it
  assert.equal(todoFormShouldNotifyTeamMember(workTodo, {}, grant, { subscriber_user_id: 'u-other' }), false);

  // Personal tasks NEVER notify any team member, only the owner
  assert.equal(todoFormShouldNotifyOwner(personalTodo), true);
  assert.equal(todoFormShouldNotifyTeamMember(personalTodo, {}, assistantGrant), false);
  assert.equal(todoFormShouldNotifyTeamMember(personalTodo, {}, basicCreatorGrant, { subscriber_user_id: 'u-creator' }), false);
  assert.equal(todoFormShouldNotifyTeamMember(personalFaTodo, {}, assistantGrant), false);
});
