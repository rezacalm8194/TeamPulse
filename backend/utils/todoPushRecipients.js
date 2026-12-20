const { ownStaffIdsForGrant, todoAssignedToMember } = require('./teamTodoMerge');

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

module.exports = {
  todoHasStaffAssignee,
  todoIsPersonal,
  todoShouldNotifyOwner,
  teamMemberCanReceiveTodoPush,
  todoShouldNotifyTeamMember,
  todoFormShouldNotifyOwner,
  todoFormShouldNotifyTeamMember,
};
