const { ownStaffIdsForGrant, todoAssignedToMember, teamCanReadCollection } = require('./teamTodoMerge');

function todoHasStaffAssignee(todo) {
  const ids = [todo?.assignee_id, todo?.assigneeId, todo?.staff_id, todo?.staffId]
    .filter(value => value != null && String(value).trim() !== '');
  const emails = [todo?.assignee_email, todo?.assigneeEmail]
    .map(value => String(value || '').trim())
    .filter(Boolean);
  return ids.length > 0 || emails.length > 0;
}

function todoShouldNotifyOwner(todo) {
  return !todoHasStaffAssignee(todo);
}

function teamMemberCanReceiveTodoPush(permissions) {
  const list = Array.isArray(permissions) ? permissions : [];
  return list.includes('todolist')
    || list.includes('todo_view_assigned')
    || list.includes('todo_view_team')
    || list.includes('todo_manage_staff');
}

function todoShouldNotifyTeamMember(todo, data, grant) {
  if (!grant || !teamMemberCanReceiveTodoPush(grant.permissions)) return false;
  const email = String(grant.email || grant.memberEmail || '').trim().toLowerCase();
  const ownStaffIds = ownStaffIdsForGrant(data, grant);
  return todoAssignedToMember(todo, email, ownStaffIds);
}

function todoIsPersonal(todo) {
  const cat = String(todo?.category || '').trim().toLowerCase();
  return cat === 'personal' || cat === 'شخصی';
}

function todoFormShouldNotifyOwner() {
  return true;
}

function todoFormShouldNotifyTeamMember(todo, data, grant, sub = null) {
  if (!grant || !teamMemberCanReceiveTodoPush(grant.permissions)) return false;
  if (todoIsPersonal(todo)) return false;
  if (todoShouldNotifyTeamMember(todo, data, grant)) return true;
  const perms = Array.isArray(grant.permissions) ? grant.permissions : [];
  if (perms.includes('todo_manage_staff') || perms.includes('todo_view_team')) return true;
  const createdBy = String(todo?.created_by || todo?.createdBy || '').trim();
  const memberUserIds = [sub?.subscriber_user_id, grant.memberUserId, grant.userId]
    .map(v => String(v || '').trim()).filter(Boolean);
  if (createdBy && memberUserIds.includes(createdBy)) return true;
  const createdEmail = String(todo?.created_by_email || todo?.createdByEmail || '').trim().toLowerCase();
  const memberEmail = String(grant.email || grant.memberEmail || '').trim().toLowerCase();
  if (createdEmail && memberEmail && createdEmail === memberEmail) return true;
  return false;
}

// نام مشتریِ وصل به کار، برای متن اعلان. مشتری حذف‌شده نامی ندارد.
function todoCustomerName(todo, students) {
  const id = todo?.student_id;
  if (id == null || id === '') return '';
  const row = (students || []).find(s => s && String(s.id) === String(id));
  if (!row || row.deleted_at) return '';
  return `${row.name || ''} ${row.lname || ''}`.replace(/\s+/g, ' ').trim();
}

const plainName = value => String(value || '')
  .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]+/g, '');

// «👤 نام مشتری — …» اول متن اعلان. اگر نام در عنوان کار هست، تکرار نمی‌شود.
// «ساعت ۱۰:۰۰» باید اول بماند، چون sw.js از روی آن ساعت را به عنوان می‌برد.
function withTodoCustomer(body, name, title = '') {
  if (!name || plainName(title).includes(plainName(name))) return body;
  const tag = `👤 ${name}`;
  const time = String(body || '').match(/^(ساعت\s+[0-9۰-۹:]+)(?:\s+—\s+([\s\S]*))?$/);
  if (time) return [time[1], tag, time[2]].filter(Boolean).join(' — ');
  return [tag, body].filter(Boolean).join(' — ');
}

// همکاری که اجازه دیدن مشتری‌ها را ندارد، نام را در اعلان هم نمی‌بیند.
function teamMemberCanSeeCustomerName(grant) {
  return teamCanReadCollection(grant?.permissions, 'students');
}

module.exports = {
  todoCustomerName,
  withTodoCustomer,
  teamMemberCanSeeCustomerName,
  todoHasStaffAssignee,
  todoIsPersonal,
  todoShouldNotifyOwner,
  teamMemberCanReceiveTodoPush,
  todoShouldNotifyTeamMember,
  todoFormShouldNotifyOwner,
  todoFormShouldNotifyTeamMember,
};
