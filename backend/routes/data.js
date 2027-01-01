const express = require('express');
const router = express.Router();
const fs = require('fs');
const os = require('os');
const path = require('path');
const db = require('../config/database');
const auth = require('../middleware/auth');
const { createHash } = require('crypto');
const { ensureTeamAccessSchema, normalizeWorkspaceId, workspaceStorageKey } = require('../utils/teamAccessSchema');
const { logger } = require('../utils/logger');
const { diffTodos } = require('../utils/todoAudit');
const { reviewEvents } = require('../utils/todoReview');
const { syncTeamTodosToOwnerCalendar, restoreServerGcalFields } = require('../utils/teamGcalSync');
const {
  enqueueTodoAuditEvents,
  flushPendingTodoAudits,
  getTodoHighWater,
  writeTodoHighWater,
  documentTodoHighWater,
  findTodoIdCollisions,
} = require('../utils/todoAuditStore');
const { applyDocumentPatch, mergeMetaKeys, candidateTodosFromPatch } = require('../utils/documentPatch');
const {
  mergeAndApplyDeletedItems,
  stampPatchDeletesAsTombstones,
  looksLikeDestructiveOverwrite,
  looksLikeDestructiveCollectionOverwrite,
  patchLooksDestructive,
  hasExplicitSelectiveReplace,
  settleRestoredVersion,
  reviveRestoredRows,
  withoutStaleDeletes,
  dropRevivedTombstones,
} = require('../utils/deletedItems');
const { settleWallets } = require('../utils/walletLedger');
const { recordTeamSales, reconcileOwnerStock } = require('../utils/stockLedger');
const { mergeIncomingStudent } = require('../utils/studentMerge');
const { mergeOwnerTodosWithPrevious, pickMergedTodo, applyTodoDeltaMerge, deletedTodoIdSet } = require('../utils/todoMerge');
const { pickResolvedTeamPermissions } = require('../utils/teamPermissions');
const {
  staffEmail,
  ownStaffRowsForGrant,
  ownStaffIdsForGrant,
  attachClaimedStaffId,
  grantHasLinkedStaff,
  todoVisibleToTeamMember,
  todoReviewedByMember,
  todoForTeamMember,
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
  teamTodoCategoriesForGrant,
  normalizeTeamTodoCategories,
  filterTeamInstructionsForRead,
  TEAM_COLLECTION_READ_PERMISSIONS,
  TEAM_STUDENT_RELATED_COLLECTIONS,
  teamTodoWriteApplied,
} = require('../utils/teamTodoMerge');
const {
  MAX_VERSIONS_PER_WORKSPACE,
  ensureVersionSnapshotSchema,
  saveVersionSnapshot: persistVersionSnapshot,
  saveVersionSnapshotParts,
  loadVersionSnapshot,
  isVersionSnapshotDue,
  listVersionSummaries,
} = require('../utils/versionSnapshots');
const { createStorageDriver } = require('../utils/storage');
const { deleteStoredFiles } = require('../utils/fileStore');
const {
  isAccountTrashed,
} = require('../utils/accountTrash');
const {
  TRASH_RETENTION_DAYS,
  ensureWorkspaceTrashSchema,
  isWorkspaceActive,
  isWorkspaceTrashed,
  countActiveWorkspaces,
  trashWorkspace,
  restoreWorkspace,
  listTrashedWorkspaces,
  activeWorkspaceNameTaken,
  workspaceCustomerCounts,
} = require('../utils/workspaceTrash');
const { clientClockSkewMs, correctPatchClock, correctRowsClock } = require('../utils/clockSkew');
// Responses carry only recent todo history; storage keeps (and unions) all of it.
const { trimTodosForClient, trimTodoHistoryForClient, trimDocumentTodosForClient, TODO_HISTORY_SEND_DAYS } = require('../utils/todoHistory');
const {
  ensureTodoStoreSchema,
  todoState,
  todoRowHashes,
  loadAllTodos,
  loadTodosByIds,
  loadTodosPage,
  countTodos,
  upsertTodos,
  deleteTodos,
  replaceTodos,
} = require('../utils/todoStore');
const {
  BUSINESS_COLLECTIONS,
  ensureBusinessStoreSchema,
  collectionState,
  loadRowsPage,
  loadChangedRows,
} = require('../utils/businessStore');
const {
  ensureDocumentStoreSchema,
  loadWorkspaceMeta,
  loadWorkspaceMetaAsync,
  loadWorkspaceDocument,
  loadWorkspaceDocumentAsync,
  loadDocumentParts,
  loadDocumentPartsAsync,
  loadPartHashes,
  parseCollectionInclude,
  SCALARS_PART,
  writeWorkspaceDocumentAsync,
  deleteWorkspaceDocument,
  loadTodoViewKey,
} = require('../utils/documentStore');

// What a save changed in the task list. The device that saved applies these rows and keeps its list,
// instead of downloading all of it after every tick. The rows are compared with the stored ones, so a
// change written by anyone else in between is in the answer too.
function todoKeyFor(req, targetId, workspaceId, storageKey) {
  const base = loadTodoViewKey(db, storageKey);
  if (!base || req.user.id === targetId) return base;
  const grant = db.prepare(`SELECT permissions, staff_id, status FROM team_access_grants
    WHERE owner_account_id=? AND workspace_id=? AND member_email=?`)
    .get(targetId, workspaceId, String(req.user.email || '').trim().toLowerCase());
  return base + '.' + createHash('sha256').update(JSON.stringify(grant || null)).digest('hex').slice(0, 12);
}
function beginTodoSync(req, targetId, workspaceId, storageKey) {
  return { from: todoKeyFor(req, targetId, workspaceId, storageKey), rows: todoRowHashes(db, storageKey) };
}
// undefined = no shortcut; the device downloads its list again, as before.
function finishTodoSync(req, targetId, workspaceId, storageKey, before, sentIds = []) {
  const to = todoKeyFor(req, targetId, workspaceId, storageKey);
  const scope = key => key.slice(key.indexOf('.')); // staff, team list and access: what this person may see
  if (!before?.from || !to || scope(before.from) !== scope(to)) return undefined;
  const after = todoRowHashes(db, storageKey);
  // Rows the device sent come back even when unchanged: the server may have refused part of them.
  const sent = [...new Set(sentIds.map(String))];
  if (sent.some(id => !after.has(id))) return undefined;
  const ids = [...new Set([...sent, ...[...after.keys()].filter(id => after.get(id) !== before.rows.get(id))])];
  if (ids.length > 60) return undefined;
  let todos = loadTodosByIds(db, storageKey, ids);
  const grant = getTeamGrant(req, targetId, workspaceId);
  if (grant) todos = todos.map(teamTodoView(grant, storageKey)).filter(Boolean);
  return { from: before.from, to, todos: trimTodosForClient(todos), deleted_ids: [...before.rows.keys()].filter(id => !after.has(id)) };
}
function teamTodoView(grant, storageKey) {
  const ownStaffIds = ownStaffIdsForGrant(loadDocumentParts(db, storageKey, ['staff']).data, grant);
  return todo => todoForTeamMember(todo, grant.email, grant.permissions || [], ownStaffIds, teamTodoCategoriesForGrant(grant));
}

function dataEtag(serialized) {
  return createHash('sha256').update(String(serialized || '')).digest('hex');
}

// Large workspaces can exceed an upstream proxy's body-size limit before the
// request reaches Express. Receive them as small authenticated JSON chunks and
// pass the reconstructed request through the exact same save validation.
// Keep only metadata in RAM; spill chunk bodies to temp files so a 200×600KB
// upload cannot pin ~120MB until TTL expiry.
const pendingChunkUploads = new Map();
const CHUNK_UPLOAD_TTL_MS = 10 * 60 * 1000;
const CHUNK_UPLOAD_DIR = path.join(os.tmpdir(), 'teampulse-chunk-uploads');
const CHUNK_PART_ENCODING = 'utf16le';

function chunkUploadDirForKey(key) {
  return path.join(CHUNK_UPLOAD_DIR, createHash('sha256').update(key).digest('hex'));
}

function removeChunkUploadDir(dir) {
  if (!dir) return;
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* ignore */ }
}

function discardChunkUpload(key, upload) {
  pendingChunkUploads.delete(key);
  removeChunkUploadDir(upload?.dir);
}

function cleanExpiredChunkUploads() {
  const cutoff = Date.now() - CHUNK_UPLOAD_TTL_MS;
  for (const [key, upload] of pendingChunkUploads) {
    if (upload.updatedAt < cutoff) discardChunkUpload(key, upload);
  }
  try {
    for (const name of fs.readdirSync(CHUNK_UPLOAD_DIR)) {
      const dir = path.join(CHUNK_UPLOAD_DIR, name);
      let mtimeMs = 0;
      try { mtimeMs = fs.statSync(dir).mtimeMs; } catch (_) { continue; }
      if (mtimeMs < cutoff) removeChunkUploadDir(dir);
    }
  } catch (_) { /* base dir may not exist yet */ }
}

function assembleChunkUpload(upload) {
  const assembledPath = path.join(upload.dir, 'assembled.json');
  const out = fs.openSync(assembledPath, 'w');
  try {
    for (let i = 0; i < upload.total; i++) {
      const buf = fs.readFileSync(path.join(upload.dir, `${i}.part`));
      fs.writeSync(out, buf);
    }
  } finally {
    fs.closeSync(out);
  }
  return fs.readFileSync(assembledPath, CHUNK_PART_ENCODING);
}

setInterval(cleanExpiredChunkUploads, 60 * 1000).unref();

ensureVersionSnapshotSchema(db);
ensureDocumentStoreSchema(db);
ensureTodoStoreSchema(db);
const { protectInvoiceRows, restoreInvoiceRows, transactInvoice } = require('../utils/invoices');
const { keepOwnerRefunds } = require('../utils/teamRefundGuard');
const { ensureFinanceAuditSchema, readFinanceLock, enforceFinanceLock, recordFinanceChanges, recordFinanceRestore } = require('../utils/financeAudit');
ensureFinanceAuditSchema(db);
const { keepOwnerCredit } = require('../utils/teamCreditGuard');
const { hidePartnerFields } = require('../../app-allocations');

ensureBusinessStoreSchema(db);

function saveVersionSnapshot(accountId, serializedData, { force = false } = {}) {
  return persistVersionSnapshot(db, accountId, serializedData, { force });
}

function saveCurrentVersionSnapshot(accountId, meta, { force = false } = {}) {
  if (meta?.layout === 'parts') return saveVersionSnapshotParts(db, accountId, { force });
  return saveVersionSnapshot(accountId, meta?.serialized || '{}', { force });
}
db.prepare(`
  CREATE TABLE IF NOT EXISTS account_workspaces (
    owner_account_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (owner_account_id, workspace_id)
  )
`).run();
db.prepare("CREATE INDEX IF NOT EXISTS idx_account_workspaces_owner ON account_workspaces(owner_account_id, created_at)").run();
ensureWorkspaceTrashSchema(db);
ensureTeamAccessSchema(db);

const { sanitizeFinancePolicy } = require('../../app-allocations');

function sanitizeUserDataForStorage(data) {
  if (!data || typeof data !== 'object') return data;
  const clean = Array.isArray(data) ? [...data] : { ...data };
  delete clean._gdrive_token;
  delete clean._gdrive_token_expiry;
  delete clean._gcal_token;
  delete clean._gcal_token_expiry;
  delete clean._todoTombstones;
  if (clean.meta && typeof clean.meta === 'object' && !Array.isArray(clean.meta) &&
      Object.prototype.hasOwnProperty.call(clean.meta, 'finance_policy')) {
    clean.meta = { ...clean.meta };
    const policy = sanitizeFinancePolicy(clean.meta.finance_policy);
    if (policy) clean.meta.finance_policy = policy;
    else delete clean.meta.finance_policy;
  }
  return clean;
}

function canAccessWorkspace(req, targetId, workspaceId) {
  if (isAccountTrashed(db, targetId)) return false;
  if (req.user.id === targetId || req.user.role === 'admin') return true;
  const requesterEmail = String(req.user.email || '').trim().toLowerCase();
  if (!requesterEmail) return false;
  const explicitGrant = db.prepare(`
    SELECT status, updated_at FROM team_access_grants
    WHERE owner_account_id=? AND workspace_id=? AND member_email=?
  `).get(targetId, workspaceId, requesterEmail);
  const member = memberFromWorkspaceData(targetId, workspaceId, requesterEmail);
  if (explicitGrant) {
    if (explicitGrant.status !== 'active') return false;
    // The owner removed this teammate from «هم‌تیمی‌ها» but the separate
    // grant-revoke call never reached the server (offline, closed tab):
    // the saved team list wins. A grant written in the last 15 minutes is
    // kept, because the invite's document sync may still be on its way.
    if (member === null && !grantRecentlyWritten(explicitGrant.updated_at)) {
      revokeTeamGrant(targetId, workspaceId, requesterEmail, 'member_removed_from_document');
      return false;
    }
    return true;
  }
  if (member !== undefined) return !!member;
  return false;
}

function grantRecentlyWritten(updatedAt) {
  const ms = Date.parse(String(updatedAt || '').replace(' ', 'T') + (String(updatedAt || '').includes('Z') ? '' : 'Z'));
  return Number.isFinite(ms) && Date.now() - ms < 15 * 60 * 1000;
}

function revokeTeamGrant(ownerId, workspaceId, memberEmail, reason) {
  try {
    const result = db.prepare(`
      UPDATE team_access_grants SET status='revoked', updated_at=datetime('now')
      WHERE owner_account_id=? AND workspace_id=? AND member_email=? AND status='active'
    `).run(ownerId, workspaceId, memberEmail);
    if (result.changes) {
      logger.audit('permission_changed', {
        actorUserId: ownerId, targetUserId: null, entityType: 'team_access_grant', entityId: workspaceId,
        metadata: { workspaceId, action: 'revoked', reason },
      });
    }
  } catch (e) {
    logger.error('team_grant_revoke_failed', { error: e });
  }
}

function activeMemberEmails(members) {
  return new Set((Array.isArray(members) ? members : [])
    .filter(m => m && m.status !== 'حذف‌شده')
    .map(m => String(m.email || '').trim().toLowerCase())
    .filter(Boolean));
}

// Owner saved a team list without someone who was on it: revoke that
// teammate's grant in the same save, so removing access does not depend on
// the separate DELETE /team-invite/grant call succeeding.
function revokeGrantsForRemovedMembers(ownerId, workspaceId, previousMembers, nextMembers) {
  if (!Array.isArray(previousMembers) || !Array.isArray(nextMembers)) return;
  const before = activeMemberEmails(previousMembers);
  const after = activeMemberEmails(nextMembers);
  before.forEach(email => {
    if (!after.has(email)) revokeTeamGrant(ownerId, workspaceId, email, 'member_removed_by_owner');
  });
}

const MAX_WORKSPACES_PER_ACCOUNT = 5; // default + at most four additional businesses

function requestedWorkspaceId(req) {
  return normalizeWorkspaceId(req.query.workspace || req.body?.workspace || 'default');
}

// A workspace in the recycle bin does not "exist" for any data route: its
// rows stay intact on disk but nobody can read or write them until restored.
function workspaceExists(ownerAccountId, workspaceId) {
  if (isAccountTrashed(db, ownerAccountId)) return false;
  return isWorkspaceActive(db, ownerAccountId, workspaceId);
}

function resolveWorkspace(req, res, targetId) {
  const workspaceId = requestedWorkspaceId(req);
  if (!workspaceId) {
    res.status(400).json({ error: 'invalid_workspace' });
    return null;
  }
  if (!workspaceExists(targetId, workspaceId)) {
    res.status(404).json({ error: 'workspace_not_found' });
    return null;
  }
  return { workspaceId, storageKey: workspaceStorageKey(targetId, workspaceId) };
}

function parseJsonArray(value) {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const TODO_TEAM_PERMISSION_KEYS = [
  'todo_view_assigned',
  'todo_complete_own',
  'todo_report_own',
  'todo_view_shared',
  'todo_view_clients',
  'todo_create_self',
  'todo_create_others',
  'todo_edit_manager',
  'todo_delete',
  'todo_view_team',
  'todo_view_self_report',
  'todo_view_team_report',
  'todo_manage_staff'
];
const TODO_DEFAULT_STAFF_PERMISSIONS = [
  'todolist',
  'todo_view_assigned',
  'todo_complete_own',
  'todo_report_own',
  'todo_view_self_report',
  'todo_create_self'
];

function normalizeTeamPermissions(permissions) {
  const list = Array.isArray(permissions) ? [...new Set(permissions.filter(Boolean))] : [];
  if (list.some(key => TODO_TEAM_PERMISSION_KEYS.includes(key)) && !list.includes('todolist')) {
    list.unshift('todolist');
  }
  if (list.includes('todolist') && !list.some(key => TODO_TEAM_PERMISSION_KEYS.includes(key))) {
    TODO_DEFAULT_STAFF_PERMISSIONS.forEach(key => {
      if (!list.includes(key)) list.push(key);
    });
  }
  return list;
}

function memberFromWorkspaceData(targetId, workspaceId, memberEmail, inviteId = '') {
  const storageKey = workspaceStorageKey(targetId, workspaceId);
  const meta = loadWorkspaceMeta(db, storageKey);
  if (!meta) return undefined;
  try {
    const members = meta.layout === 'parts'
      ? (loadDocumentParts(db, storageKey, ['team_members']).collections.team_members || [])
      : (() => {
        const data = JSON.parse(meta.serialized || 'null');
        return Array.isArray(data?.team_members) ? data.team_members : [];
      })();
    let member = members.find(m => {
      const sameEmail = String(m.email || '').trim().toLowerCase() === memberEmail;
      const sameInvite = !inviteId || String(m.id || '').trim() === String(inviteId).trim();
      return sameEmail && sameInvite && m.status !== 'حذف‌شده';
    });
    if (!member && inviteId) {
      member = members.find(m =>
        String(m.email || '').trim().toLowerCase() === memberEmail &&
        m.status !== 'حذف‌شده'
      );
    }
    return member || null;
  } catch {
    return undefined;
  }
}

function keysNeededForPatch(patch, grant) {
  const keys = new Set();
  const collections = patch?.collections && typeof patch.collections === 'object' ? patch.collections : {};
  Object.keys(collections).forEach(key => keys.add(key));
  if (collections.students || collections.wallet_tx) {
    keys.add('students');
    keys.add('wallet_tx');
  }
  if (grant) {
    if (collections.expenses && grant.permissions?.includes('payments') && grant.permissions.includes('dashboard')) {
      keys.add('financial_accounts');
    }
    keys.add('todos');
    keys.add('staff');
    teamWritableCollections(grant.permissions).forEach(key => keys.add(key));
    if (canWriteTeamInstructions(grant.permissions)) keys.add('instructions');
  }
  const deletedItems = patch?.scalars?._deletedItems;
  if (deletedItems && typeof deletedItems === 'object' && !Array.isArray(deletedItems)) {
    Object.keys(deletedItems).forEach(key => keys.add(key));
  }
  return [...keys];
}

function instructionFoldersFromMember(member, storedFolders) {
  if (Array.isArray(member?.instruction_folders)) return member.instruction_folders;
  if (Array.isArray(member?.instructionFolders)) return member.instructionFolders;
  return Array.isArray(storedFolders) ? storedFolders : parseJsonArray(storedFolders);
}

function getTeamGrant(req, targetId, workspaceId) {
  if (req.user.id === targetId || req.user.role === 'admin') return null;
  const requesterEmail = String(req.user.email || '').trim().toLowerCase();
  if (!requesterEmail) return null;
  const grant = db.prepare(`
    SELECT permissions, invite_id, staff_id, instruction_folders
    FROM team_access_grants
    WHERE owner_account_id=? AND workspace_id=? AND member_email=? AND status='active'
  `).get(targetId, workspaceId, requesterEmail);
  if (!grant) {
    const member = memberFromWorkspaceData(targetId, workspaceId, requesterEmail);
    const roleKey = member?.role_key || member?.roleKey || member?.team_role || 'staff_basic';
    const permissions = pickResolvedTeamPermissions(member?.permissions, [], roleKey);
    const staffId = staffIdFromWorkspaceStaff(
      targetId,
      workspaceId,
      requesterEmail,
      member?.staff_id || member?.staffId
    );
    const instructionFolders = instructionFoldersFromMember(member, []);
    const todoCategories = normalizeTeamTodoCategories(member?.todo_categories ?? member?.todoCategories);
    // Never return null here: null means "owner" to every write path, so a
    // teammate with no permissions would get full owner write access.
    return { email: requesterEmail, userId: req.user.id, permissions, staffId, instructionFolders, todoCategories };
  }
  const storedPermissions = parseJsonArray(grant.permissions);
  const member = memberFromWorkspaceData(targetId, workspaceId, requesterEmail, grant.invite_id);
  const roleKey = member?.role_key || member?.roleKey || member?.team_role || 'staff_basic';
  const permissions = pickResolvedTeamPermissions(member?.permissions, storedPermissions, roleKey);
    const staffId = staffIdFromWorkspaceStaff(
      targetId,
      workspaceId,
      requesterEmail,
      grant.staff_id || member?.staff_id || member?.staffId
    );
  const instructionFolders = instructionFoldersFromMember(member, grant.instruction_folders);
  const todoCategories = normalizeTeamTodoCategories(member?.todo_categories ?? member?.todoCategories);
  return { email: requesterEmail, userId: req.user.id, permissions, staffId, instructionFolders, todoCategories };
}

function persistGrantStaffId(targetId, workspaceId, grant) {
  const staffId = String(grant?.staffId || '').trim();
  const email = String(grant?.email || '').trim().toLowerCase();
  if (!staffId || !email) return;
  db.prepare(`
    UPDATE team_access_grants
    SET staff_id=?, updated_at=datetime('now')
    WHERE owner_account_id=? AND workspace_id=? AND member_email=? AND status='active'
      AND NOT EXISTS (
        SELECT 1 FROM team_access_grants g2
        WHERE g2.owner_account_id=? AND g2.workspace_id=? AND g2.member_email<>? AND g2.staff_id=? AND g2.status='active'
      )
  `).run(staffId, targetId, workspaceId, email, targetId, workspaceId, email, staffId);
}

function staffIdFromWorkspaceStaff(targetId, workspaceId, memberEmail, fallback) {
  const fallbackId = String(fallback || '').trim();
  if (fallbackId) return fallbackId;
  const email = String(memberEmail || '').trim().toLowerCase();
  if (!email) return '';
  const storageKey = workspaceStorageKey(targetId, workspaceId);
  const meta = loadWorkspaceMeta(db, storageKey);
  if (!meta) return '';
  try {
    const staff = meta.layout === 'parts'
      ? (loadDocumentParts(db, storageKey, ['staff']).collections.staff || [])
      : ((JSON.parse(meta.serialized || 'null') || {}).staff || []);
    const row = (Array.isArray(staff) ? staff : []).find(item => staffEmail(item) === email);
    return row?.id != null ? String(row.id) : '';
  } catch {
    return '';
  }
}

function ownStaffRows(data, memberEmail) {
  const rows = Array.isArray(data?.staff) ? data.staff : [];
  return rows.filter(staff => staffEmail(staff) === memberEmail);
}

function staffRelatedToMember(row, ownStaffIds, memberEmail) {
  if (!row || typeof row !== 'object') return false;
  const ids = [
    row.staff_id,
    row.staffId,
    row.employee_id,
    row.employeeId,
    row.personnel_id,
    row.personnelId,
    row.user_id,
    row.userId,
    row.assignee_id,
    row.assigneeId
  ].filter(v => v != null).map(v => String(v));
  if (ids.some(id => ownStaffIds.has(id))) return true;
  const emails = [row.email, row.staff_email, row.staffEmail, row.assignee_email, row.assigneeEmail]
    .filter(Boolean)
    .map(v => String(v).trim().toLowerCase());
  return emails.includes(memberEmail);
}

function sanitizeDataForTeamMember(data, grant) {
  if (!grant || !data || typeof data !== 'object') return data;
  const clean = sanitizeUserDataForStorage(data);
  const permissions = grant.permissions || [];
  const memberEmail = grant.email;
  const ownStaff = ownStaffRowsForGrant(clean, grant);
  const ownStaffIds = ownStaffIdsForGrant(clean, grant);
  clean.todos = Array.isArray(clean.todos)
    ? clean.todos.map(todo => todoForTeamMember(todo, memberEmail, permissions, ownStaffIds, teamTodoCategoriesForGrant(grant))).filter(Boolean)
    : [];
  if (!permissions.includes('goals')) clean.goals = [];
  if (!permissions.includes('habits')) clean.habits = [];
  // Customer, finance, supplier and knowledge parts only for teammates who
  // were given a section that shows them.
  Object.keys(TEAM_COLLECTION_READ_PERMISSIONS).forEach(key => {
    if (Object.prototype.hasOwnProperty.call(clean, key) && !teamCanReadCollection(permissions, key)) {
      clean[key] = Array.isArray(clean[key]) ? [] : null;
    }
  });
  Object.keys(clean).forEach(key => {
    if (key.startsWith('supplier') && !teamCanReadCollection(permissions, 'suppliers')) {
      clean[key] = Array.isArray(clean[key]) ? [] : null;
    }
  });
  if (!permissions.includes('staff') && !permissions.includes('todo_manage_staff') && !permissions.includes('todo_view_team')) {
    clean.staff = ownStaff;
    if (permissions.includes('todo_create_others')) {
      // To assign a task to a colleague the teammate needs the colleague list,
      // but only names — never salary, bank or contract details.
      const ownIds = new Set(ownStaff.map(row => String(row?.id)));
      const colleagues = (Array.isArray(data.staff) ? data.staff : [])
        .filter(row => row && row.id != null && !ownIds.has(String(row.id)) &&
          ['personnel', 'partner'].includes(row.person_type || 'personnel') && row.is_active !== false && row.is_active !== 0)
        .map(row => ({ id: row.id, name: row.name || '', email: row.email || '', person_type: row.person_type || 'personnel', is_active: true }));
      clean.staff = ownStaff.concat(colleagues);
    }
    ['staff_payments','staff_reminders','staff_adjustments','staff_monthly','staff_role_entries'].forEach(key => {
      clean[key] = Array.isArray(clean[key])
        ? clean[key].filter(row => staffRelatedToMember(row, ownStaffIds, memberEmail))
        : [];
    });
  }
  // قرارداد، یادداشت مدیر، سهم و امتیاز همکار: نه برای خودش، نه برای کسی که دسترسی «پرسنل و همکاران» ندارد.
  const seesPartners = permissions.includes('staff');
  if (Array.isArray(clean.staff)) clean.staff = clean.staff.map(row => hidePartnerFields(row, { ownIds: ownStaffIds, canSee: seesPartners }));
  if (Array.isArray(clean.partner_jobs)) clean.partner_jobs = seesPartners ? clean.partner_jobs.filter(row => !ownStaffIds.has(String(row?.staff_id))) : [];
  // شمارش صندوق: کسری و «باید باشد» فقط برای کسی که مدیریت مالی دارد.
  if (Array.isArray(clean.register_closings) && !permissions.includes('dashboard')) clean.register_closings = clean.register_closings.map(row => ({ ...row, expected: null }));
  clean.team_members = (Array.isArray(data.team_members) ? data.team_members : []).filter(member =>
    String(member?.email || '').trim().toLowerCase() === memberEmail &&
    member?.status !== 'حذف‌شده'
  );
  clean.team_invites = [];
  // History rows only for tasks this teammate can see.
  if (Array.isArray(clean.todo_history)) {
    const visibleTodoIds = new Set(clean.todos.map(todo => String(todo?.id)));
    clean.todo_history = clean.todo_history.filter(row => visibleTodoIds.has(String(row?.task_id)));
  }
  if (Array.isArray(clean.instructions)) {
    clean.instructions = filterTeamInstructionsForRead(clean.instructions, grant);
  }
  if (clean.meta) clean.meta = teamMetaForRead(clean.meta, permissions);
  // Allowlist: every key not explicitly granted is removed, so owner-only
  // data (day notes, personal calendar events, settings, and any key added
  // later) never reaches a teammate.
  Object.keys(clean).forEach(key => {
    if (!teamCanReadDocumentKey(permissions, key)) delete clean[key];
  });
  return clean;
}

const { withPersistLock } = require('../utils/workspacePersistLock');
// A stale owner tab can still hold the pending version after a server retry.
function retainCalendarResult(previous, next) {
  const rows = new Map((previous || []).filter(t => t?.gcal_insert_key).map(t => [String(t.id), t]));
  for (const t of next || []) {
    const old = rows.get(String(t?.id));
    if (!old || !t.sync_gcal || old === t || t._snapshot || t._occurrence) continue;
    if (!t.gcal_event_id || (old.gcal_delivery === 'sent' && t.gcal_delivery === 'pending') ||
        (old.gcal_delivery === 'failed' && t.gcal_delivery === 'pending')) restoreServerGcalFields(t, old);
  }
}
const calendarQueue = process.env.TP_ENV === 'staging' ? null : require('../utils/teamGcalQueue').createTeamGcalQueue(db, (job, lease) =>
  withPersistLock(job.workspace, async () => {
    if (calendarQueue.find.get(job.workspace, job.todo)?.due !== lease) return;
    await retryTeamCalendar(job.workspace, job.todo, job);
  }), logger);

async function retryTeamCalendar(key, id, job, req) {
  if (!calendarQueue) return null;
  const [owner, workspace = 'default'] = key.split('::workspace::');
  const cancel = () => {
    if (job) calendarQueue.drop.run(key, id);
    return null;
  };
  if (!workspaceExists(owner, workspace) ||
      !db.prepare('SELECT 1 FROM accounts WHERE id=? AND is_active=1').get(owner)) return cancel();
  const meta = await loadWorkspaceMetaAsync(db, key);
  if (!meta) return cancel();
  const parts = meta.layout === 'parts';
  const data = parts ? (await loadDocumentPartsAsync(db, key, ['staff','team_members'])).data : JSON.parse(meta.serialized);
  const t = (parts ? loadTodosByIds(db, key, [id]) : data.todos || []).find(x => String(x.id) === id);
  if (!t || !t.sync_gcal || !t.date_jalali || t.archived || t._snapshot || t._occurrence ||
      t.recurrence_parent_id != null || (t.done && !t.gcal_event_id)) return cancel();
  if (job && (t.gcal_insert_key !== job.insert_key || t.gcal_delivery !== 'pending')) return cancel();
  if (req && String(req.user.id) !== owner) {
    const grant = getTeamGrant(req, owner, workspace);
    if (!grant || !todoVisibleToTeamMember(t, grant.email, grant.permissions || [],
        ownStaffIdsForGrant(data, grant), teamTodoCategoriesForGrant(grant)) ||
        !(String(t.created_by) === String(req.user.id) ||
          grant.permissions?.some(p => ['todo_manage_staff','todo_edit_manager'].includes(p)))) return null;
  }
  const status = () => ({ gcal_delivery: t.gcal_delivery, gcal_event_id: t.gcal_event_id,
    gcal_calendar_id: t.gcal_calendar_id, gcal_updated: t.gcal_updated, gcal_insert_key: t.gcal_insert_key });
  if (t.gcal_event_id && !['pending','failed'].includes(t.gcal_delivery)) {
    require('../utils/googleOauthEvents').recordGoogleOauthEvent({ accountId: owner,
      service: 'calendar', event: 'push_skipped', reason: 'todo=' + id + ' · retry · already_sent' });
    return status();
  }
  const attempts = job ? job.attempts + 1 : 0;
  await syncTeamTodosToOwnerCalendar({
    ownerAccountId: owner, storageKey: key, ownerData: data, previousTodos: [{ ...t }],
    nextTodos: [t], operation: 'retry', requestId: req?.requestId || 'auto-' + attempts,
  });
  if (t.gcal_delivery === 'pending' && attempts >= 10) {
    t.gcal_delivery = 'failed';
    require('../utils/googleOauthEvents').recordGoogleOauthEvent({ accountId: owner,
      service: 'calendar', event: 'push_exhausted', reason: 'todo=' + id });
  }
  data._lastSaved = Math.max(Date.now(), Number(data._lastSaved) || 0);
  if (parts) {
    data.todos = [t];
    delete data.staff;
    delete data.team_members;
  }
  if (t.gcal_delivery === 'pending') calendarQueue.schedule(key, t, attempts);
  await writeWorkspaceDocumentAsync(db, key, data, { replaceAll: !parts });
  if (t.gcal_delivery !== 'pending') calendarQueue.drop.run(key, id);
  return status();
}

router.post('/:accountId/todos/:todoId/calendar-retry', auth, async (req, res) => {
  try {
    const owner = req.params.accountId;
    const ws = resolveWorkspace(req, res, owner);
    if (!ws) return;
    if (!canAccessWorkspace(req, owner, ws.workspaceId)) return res.sendStatus(403);
    const status = await withPersistLock(ws.storageKey, () =>
      retryTeamCalendar(ws.storageKey, req.params.todoId, null, req));
    if (!status) return res.status(404).json({ error: 'calendar_task_unavailable' });
    res.json(status);
  } catch (e) {
    logger.warn('calendar_retry_failed', { requestId: req.requestId, error: e.message });
    res.status(500).json({ error: 'calendar_retry_failed' });
  }
});


function foreignDocumentForEtag(storageKey, baseEtag) {
  const etag = String(baseEtag || '').trim();
  if (!etag) return null;
  try {
    const row = db.prepare('SELECT account_id FROM user_data WHERE data_etag=? AND account_id<>? LIMIT 1').get(etag, storageKey);
    return row ? row.account_id : null;
  } catch (e) {
    logger.error('foreign_document_check_failed', { error: e });
    return null;
  }
}

// Call inside withPersistLock, with previousData read under the same lock. Reading it before the
// lock let another save slip in between, and simultaneous staff saves were refused and resent.
async function persistWorkspaceDocumentLocked(req, res, {
  storageKey,
  workspace,
  grant,
  data,
  force,
  baseEtag,
  existing,
  previousData,
  previousSerialized = null,
  previousLayout = 'blob',
  replaceAll = true,
  replaceTodoCollection = false,
  replaceBusinessCollections = [],
  patched = false,
  teamExpenseImport = null,
}) {
  const isRestore = !!(data && data._restored_at);
  const resurrectPresent = !!force || isRestore;
  data = sanitizeUserDataForStorage(data);
  if (data) {
    delete data._restored_at;
    if (!grant && !resurrectPresent && data.meta && data._metaKeys) data.meta = mergeMetaKeys(previousData?.meta, data.meta, data._metaKeys);
    delete data._metaKeys;
    data._workspaceId = workspace.workspaceId;
    // نشانه حذف مربوط به پیش از بازگشت نسخه، باید پیش از ادغام کارها کنار برود.
    dropRevivedTombstones(data._deletedItems, previousData?._restoredItems);
  }

  let todoChanges = [];
  let savedEtag = null;
  const financeLock = readFinanceLock(db, storageKey);
  let financeRejected = [];
  const todoSyncBefore = patched ? beginTodoSync(req, req.params.accountId, workspace.workspaceId, storageKey) : null;
  // The client is saving on top of a version that belongs to ANOTHER
  // account's document: its memory holds someone else's data (e.g. a teammate
  // leaving the employer's account while a save was still queued). Refuse
  // with a code the client never auto-merges; «sync_conflict» would make it
  // merge the foreign data into this account.
  const foreignOwner = foreignDocumentForEtag(storageKey, baseEtag);
  if (foreignOwner) {
    logger.warn('foreign_document_write_blocked', {
      requestId: req.requestId, user: req.user?.id, target: storageKey, source: foreignOwner,
    });
    return res.status(409).json({
      error: 'document_identity_mismatch',
      message: 'This save was built on another account\'s data and was refused.',
    });
  }
  const currentMeta = loadWorkspaceMeta(db, storageKey);
  if ((currentMeta?.etag || null) !== (existing?.etag || null)) {
    return res.status(409).json({ error: 'sync_conflict', etag: currentMeta?.etag });
  }
  let invoiceContext = previousData;
  if (currentMeta?.layout === 'parts') {
    invoiceContext = loadDocumentParts(db, storageKey, ['invoices']).data;
    if (invoiceContext.invoices?.some(row => row.status === 'final' || row.status === 'void')) {
      invoiceContext = loadDocumentParts(db, storageKey, ['invoices', 'packages', 'reminders']).data;
    }
  }
  if (existing) {
    const currentEtag = existing.etag || (previousSerialized ? dataEtag(previousSerialized) : null);
    // Team-member writes are merged field-by-field below. Owner/admin writes
    // replace the full account document, so protect them from stale tabs or
    // another device silently overwriting a newer server version.
    // برای سند موجود، صاحب حساب باید دقیقاً مشخص کند تغییرات را روی کدام
    // نسخه سرور انجام داده است. نبودن base_etag هم مثل نسخه قدیمی است؛ وگرنه
    // یک تب تازه‌فعال‌شده یا دستگاه آفلاین می‌تواند کل داده جدید را عقب ببرد.
    // force فقط جایگزینی عمدیِ تقریباً خالی را اجازه می‌دهد، نه دور زدن etag.
    if (!grant && (!baseEtag || baseEtag !== currentEtag)) {
      return res.status(409).json({
        error: 'sync_conflict',
        message: 'Server data changed since this client loaded it.',
        etag: currentEtag,
      });
    }
    const previousTodoCount = Array.isArray(previousData?.todos) ? previousData.todos.length : 0;
    const incomingTodoCount = Array.isArray(data?.todos) ? data.todos.length : 0;
    const explicitTodoDeletes = Array.isArray(data?._deletedTodoIds) ? data._deletedTodoIds.length : 0;
    const todosReplaced = previousTodoCount > 0 && previousData.todos.every(todo => hasExplicitSelectiveReplace(data, 'todos', todo?.id));
    if (!grant && incomingTodoCount === 0 && previousTodoCount >= 3 && !explicitTodoDeletes && !todosReplaced && !force) {
      return res.status(409).json({
        error: 'destructive_overwrite_blocked',
        message: 'Refusing to overwrite existing account data with an almost empty payload.',
      });
    }
    if (!grant && req.user.id === String(storageKey).split(':')[0]) {
      revokeGrantsForRemovedMembers(req.user.id, workspace.workspaceId, previousData?.team_members, data?.team_members);
    }
    if (grant) {
      // A teammate's whole-document save is not checked against the current version.
      if (!patched && Array.isArray(data?.students)) {
        const stored = new Map((previousData?.students || []).map(row => [String(row?.id), row]));
        data.students = data.students.map(row => stored.has(String(row?.id))
          ? mergeIncomingStudent(stored.get(String(row.id)), row) : row);
      }
      data = mergeAllowedTeamDocument(previousData, data, grant);
      if (teamExpenseImport) {
        const expensePatch = { collections: { expenses: teamExpenseImport } };
        data = applyDocumentPatch(data, expensePatch);
        stampPatchDeletesAsTombstones(data, expensePatch);
      }
    } else if (replaceAll || Array.isArray(previousData?.todos) || Array.isArray(data?.todos)) {
      data = mergeOwnerTodosWithPrevious(previousData, data);
      if (!replaceTodoCollection && previousLayout === 'parts') {
        const safeTodos = new Map((previousData?.todos || []).map(todo => [String(todo?.id), todo]));
        (data.todos || []).forEach(todo => {
          const id = String(todo?.id);
          safeTodos.set(id, safeTodos.has(id) ? pickMergedTodo(todo, safeTodos.get(id)) : todo);
        });
        data.todos = [...safeTodos.values()];
      }
      const previousTodoIds = (Array.isArray(previousData?.todos) ? previousData.todos : []).map(t => String(t.id));
      const nextTodoIds = new Set((Array.isArray(data?.todos) ? data.todos : []).map(t => String(t.id)));
      const removedTodoIds = previousTodoIds.filter(id => !nextTodoIds.has(id));
      data._todoTombstones = mergeTodoTombstones(previousData, [...nextTodoIds], removedTodoIds);
    }
    protectInvoiceRows(invoiceContext, data);
    // برگرداندن نسخه همین دستگاه یا وارد کردن فایل پشتیبان، از مسیر ذخیره عادی می‌آید.
    if (isRestore && !grant) reviveRestoredRows(previousData, data);
    data = mergeAndApplyDeletedItems(previousData, data, {
      inferRemovals: !grant,
      resurrectPresent,
      isRestore,
    });
    if (grant) {
      keepOwnerRefunds(previousData, data);
      keepOwnerCredit(previousData, data, grant.permissions);
    }
    protectInvoiceRows(invoiceContext, data);
    financeRejected = enforceFinanceLock(previousData, data, financeLock, { replaceAll });
    if (data && typeof data === 'object') {
      delete data._deletedTodoIds;
      delete data._restored_at;
    }
    if (looksLikeDestructiveCollectionOverwrite(previousData, data) ||
        (!force && looksLikeDestructiveOverwrite(previousData, data))) {
      return res.status(409).json({
        error: 'destructive_overwrite_blocked',
        message: 'Refusing to overwrite existing account data with an almost empty payload.'
      });
    }
    const todoIdCollisions = findTodoIdCollisions(
      db,
      storageKey,
      previousData?.todos,
      data?.todos,
      { incomingHighWater: data?._todoIdHighWater }
    );
    if (todoIdCollisions.length) {
      return res.status(409).json({
        error: 'todo_id_collision',
        message: 'A new todo reused an historical numeric id.',
        todo_ids: todoIdCollisions,
        todo_id_high_water: getTodoHighWater(db, storageKey),
      });
    }
    if (calendarQueue && grant && Array.isArray(data.todos)) {
      await syncTeamTodosToOwnerCalendar({
        storageKey, ownerAccountId: String(storageKey).split(':')[0],
        ownerData: previousData, previousTodos: previousData?.todos || [],
        nextTodos: data.todos, deletedIds: [], operation: 'upsert', requestId: req.requestId,
      });
    } else if (!grant) retainCalendarResult(previousData?.todos, data.todos);
    data._todoIdHighWater = Math.max(getTodoHighWater(db, storageKey), documentTodoHighWater(data));
    data._workspaceId = workspace.workspaceId;
    todoChanges = diffTodos(previousData?.todos, data?.todos);
    if (isVersionSnapshotDue(db, storageKey)) {
      if (previousLayout === 'parts') saveVersionSnapshotParts(db, storageKey);
      else persistVersionSnapshot(db, storageKey, previousSerialized || JSON.stringify(previousData || {}));
    }
    // A restored backup carries its own balances; every other save goes through the ledger.
    if (!isRestore && settleWallets(previousData, data) && !replaceBusinessCollections.includes('wallet_tx')) {
      replaceBusinessCollections = [...replaceBusinessCollections, 'wallet_tx'];
    }
    // The owner's app records its own stock moves; a teammate's sale is recorded here,
    // in the same write as the sale itself.
    const loadStock = () => (previousLayout === 'parts' && !(Array.isArray(previousData?.package_types) && Array.isArray(previousData?.stock_moves))
      ? loadDocumentParts(db, storageKey, ['package_types', 'stock_moves']).data : previousData);
    if (grant) recordTeamSales(previousData, data, loadStock);
    else if (!isRestore) reconcileOwnerStock(previousData, data, loadStock);
    if (grant) calendarQueue?.reconcile(storageKey, data.todos);
    savedEtag = (await writeWorkspaceDocumentAsync(db, storageKey, data, {
      replaceAll,
      replaceTodoCollection,
      replaceBusinessCollections,
    })).etag;
    if (isRestore) recordFinanceRestore(db, storageKey, { id: req.user?.id }, 'بازگردانی داده از دستگاه یا فایل پشتیبان');
    else recordFinanceChanges(db, storageKey, { id: req.user?.id }, previousData, data);
    db.transaction(() => {
      writeTodoHighWater(db, storageKey, data._todoIdHighWater);
      enqueueTodoAuditEvents(db, storageKey, {
        requestId: req.requestId,
        actorUserId: req.user?.id,
      }, todoChanges);
    })();
  } else {
    protectInvoiceRows(null, data);
    data._todoIdHighWater = documentTodoHighWater(data);
    data._workspaceId = workspace.workspaceId;
    todoChanges = diffTodos([], data?.todos);
    savedEtag = (await writeWorkspaceDocumentAsync(db, storageKey, data, { replaceAll: true })).etag;
    db.transaction(() => {
      writeTodoHighWater(db, storageKey, data._todoIdHighWater);
      enqueueTodoAuditEvents(db, storageKey, {
        requestId: req.requestId,
        actorUserId: req.user?.id,
      }, todoChanges);
    })();
  }
  const saved = db.prepare("SELECT updated_at FROM user_data WHERE account_id=?").get(storageKey);
  // Document JSON/SQLite I/O runs on a worker connection; high-water and
  // audit rows commit together afterwards. File delivery is best-effort.
  void flushPendingTodoAudits(db, logger);
  return res.json({
    success: true,
    updated_at: saved?.updated_at || null,
    etag: savedEtag,
    todo_id_high_water: getTodoHighWater(db, storageKey),
    finance_lock: financeLock?.date || '',
    ...(financeRejected.length ? { finance_rejected: financeRejected } : {}),
    patched,
    todo_sync: todoSyncBefore ? finishTodoSync(req, req.params.accountId, workspace.workspaceId, storageKey, todoSyncBefore,
      (req.body?.collections?.todos?.upsert || []).map(todo => todo?.id).filter(id => id != null)) : undefined,
  });
}

async function handleSaveData(req, res) {
  try {
    const targetId = req.params.accountId;
    const workspace = resolveWorkspace(req, res, targetId);
    if (!workspace) return;
    if (!canAccessWorkspace(req, targetId, workspace.workspaceId)) return res.status(403).json({ error: 'forbidden' });
    const storageKey = workspace.storageKey;
    const grant = getTeamGrant(req, targetId, workspace.workspaceId);
    const { force, base_etag: baseEtag } = req.body;
    let data = sanitizeUserDataForStorage(req.body.data);
    if (!data) return res.status(400).json({ error: 'no data' });
    // Workspace identity is server-owned routing metadata. Never trust a client
    // to provide it and never store an unlabelled secondary document.
    data._workspaceId = workspace.workspaceId;
    return await withPersistLock(storageKey, async () => {
      const loaded = await loadWorkspaceDocumentAsync(db, storageKey);
      return persistWorkspaceDocumentLocked(req, res, {
        storageKey,
        workspace,
        grant,
        data,
        force,
        baseEtag,
        existing: loaded ? { etag: loaded.etag } : null,
        previousData: loaded?.data || null,
        previousSerialized: loaded?.serialized || null,
        previousLayout: loaded?.layout || 'blob',
        replaceAll: true,
      });
    });
  } catch(e) { res.status(500).json({ error: e.message }); }
}

async function handleDocumentDelta(req, res) {
  try {
    const targetId = req.params.accountId;
    const workspace = resolveWorkspace(req, res, targetId);
    if (!workspace) return;
    if (!canAccessWorkspace(req, targetId, workspace.workspaceId)) return res.status(403).json({ error: 'forbidden' });
    const storageKey = workspace.storageKey;
    const grant = getTeamGrant(req, targetId, workspace.workspaceId);
    const { force, base_etag: baseEtag, collections, scalars } = req.body || {};
    const hasCollections = collections && typeof collections === 'object' && Object.keys(collections).length;
    const hasScalars = scalars && typeof scalars === 'object' && Object.keys(scalars).length;
    if (!hasCollections && !hasScalars) return res.status(400).json({ error: 'empty_patch' });
    let patch = { collections: hasCollections ? collections : {}, scalars: hasScalars ? scalars : {} };
    // A device with a wrong clock would otherwise lose (or wrongly win) every
    // edit conflict; put its row timestamps on the server clock first.
    const clockSkew = clientClockSkewMs(req.body?.client_now);
    if (clockSkew) {
      correctPatchClock(patch, clockSkew);
      logger.info('client_clock_skew_corrected', { route: 'delta', skew_ms: clockSkew, user: req.user.id });
    }
    return await withPersistLock(storageKey, async () => {
      const meta = await loadWorkspaceMetaAsync(db, storageKey);
      if (!meta) return res.status(409).json({ error: 'delta_requires_full_sync' });
      const useParts = meta.layout === 'parts';
      let previousData;
      if (useParts) {
        previousData = (await loadDocumentPartsAsync(db, storageKey, keysNeededForPatch(patch, grant))).data;
      } else {
        try { previousData = JSON.parse(meta.serialized || 'null'); }
        catch { return res.status(500).json({ error: 'invalid_server_data' }); }
      }
      patch = withoutStaleDeletes(patch, previousData?._restoredItems);
      let data;
      if (grant) {
        data = applyDocumentPatch(previousData, allowedTeamDocumentPatch(patch, grant));
        data.todos = candidateTodosFromPatch(previousData, patch);
        data._deletedTodoIds = Array.isArray(patch.collections?.todos?.delete) ? patch.collections.todos.delete : [];
        data._lastSaved = patch.scalars?._lastSaved || previousData?._lastSaved;
      } else {
        data = applyDocumentPatch(previousData, patch);
        stampPatchDeletesAsTombstones(data, patch);
      }
      data._workspaceId = workspace.workspaceId;
      const teamExpenseImport = grant
        ? allowedTeamExpenseImport(previousData, patch.collections.expenses, grant, req.user.id)
        : null;
      if (patchLooksDestructive(previousData, patch)) {
        return res.status(409).json({
          error: 'destructive_overwrite_blocked',
          message: 'Refusing to overwrite existing account data with an almost empty payload.'
        });
      }
      return persistWorkspaceDocumentLocked(req, res, {
        storageKey,
        workspace,
        grant,
        data,
        force,
        baseEtag,
        existing: { etag: meta.etag },
        previousData,
        previousSerialized: meta.serialized,
        previousLayout: meta.layout,
        replaceAll: !useParts,
        replaceTodoCollection: !!patch.collections?.todos,
        replaceBusinessCollections: BUSINESS_COLLECTIONS.filter(key => {
          const col = patch.collections?.[key];
          if (!col) return false;
          return Array.isArray(col) || (Array.isArray(col.delete) && col.delete.length > 0);
        }),
        patched: true,
        teamExpenseImport,
      });
    });
  } catch (e) {
    if (e && e.code === 'patch_too_large') return res.status(413).json({ error: 'patch_too_large' });
    res.status(500).json({ error: e.message });
  }
}

// sendBeacon cannot set Content-Type to application/json reliably (browsers
// coerce it to text/plain). Parse that body as JSON so the JWT can travel
// in the POST body instead of the query string.
router.use(express.json({ type: 'text/plain', limit: '10mb' }));
require('./staffShifts')(router, { db, auth, resolveWorkspace, canAccessWorkspace, getTeamGrant, loadWorkspaceMetaAsync, loadDocumentPartsAsync });
require('./financeAudit')(router, { db, auth, resolveWorkspace });
router.put('/:accountId', auth, handleSaveData);
router.post('/:accountId/delta', auth, handleDocumentDelta);
router.post('/:accountId/invoice-actions', auth, async (req, res) => {
  const targetId = req.params.accountId;
  const workspace = resolveWorkspace(req, res, targetId);
  if (!workspace) return;
  if (!canAccessWorkspace(req, targetId, workspace.workspaceId)) return res.status(403).json({ error: 'forbidden' });
  const action = req.body?.action;
  // سرور محلی مغازه (lan-server.js) با نشست صاحب حساب می‌آید؛ وقتی کار از گوشی همکار بوده، همان محدودیت همکار اعمال می‌شود.
  // این نشانه فقط دسترسی را کم می‌کند.
  const asStaff = req.user.id === targetId && req.body?.as_staff === true;
  const isOwner = req.user.id === targetId && !asStaff;
  if (!isOwner) {
    const grant = asStaff ? { permissions: ['payments'] } : getTeamGrant(req, targetId, workspace.workspaceId);
    if (!['quote', 'final', 'set-due', 'return', 'cancel-return', 'close-quote', 'reopen-quote', 'logo', 'profiles'].includes(action) || !grant || !teamWritableCollections(grant.permissions).includes('invoices')) {
      return res.status(403).json({ error: 'forbidden' });
    }
  }
  try {
    const result = await withPersistLock(workspace.storageKey, () =>
      transactInvoice(db, workspace.storageKey, req.user.id, action, req.body, { canRefund: isOwner, isStaff: !isOwner })); // پول پس دادن فقط با مدیر
    // The server records every invoice's stock in the same transaction. The owner's app needs
    // those moves, or it would record or reverse the same invoice a second time.
    const stockRefInvoice = result.invoice || result.deleted_invoice;
    if (isOwner && ['final', 'void'].includes(stockRefInvoice?.status)) {
      const { stock_moves: moves } = loadDocumentParts(db, workspace.storageKey, ['stock_moves']).data;
      const typeIds = new Set((stockRefInvoice.lines || []).map(row => String(row.type_id)));
      const returnIds = new Set((stockRefInvoice.returns || []).map(row => String(row.id)));
      result.stock_moves = (moves || []).filter(row => (row?.ref_type === 'invoice' && String(row.ref_id) === String(stockRefInvoice.id)) ||
        (row?.ref_type === 'invoice_return' && returnIds.has(String(row.ref_id))) ||
        (row?.ref_type === 'warehouse_opening' && typeIds.has(String(row.type_id))));
    }
    return res.json(result);
  } catch (error) {
    if (!error.status) logger.error('invoice_action_failed', { error });
    return res.status(error.status || 500).json({ error: error.status ? error.message : 'invoice_action_failed',
      ...(error.status && error.credit ? { credit: error.credit } : {}),
      ...(error.status && error.detail ? { detail: error.detail } : {}) });
  }
});
router.get('/:accountId/todos/stats', auth, async (req, res) => {
  try {
    const targetId = req.params.accountId;
    const workspace = resolveWorkspace(req, res, targetId);
    if (!workspace) return;
    if (!canAccessWorkspace(req, targetId, workspace.workspaceId)) return res.status(403).json({ error: 'forbidden' });
    const grant = getTeamGrant(req, targetId, workspace.workspaceId);
    if (grant) {
      const staffData = (await loadDocumentPartsAsync(db, workspace.storageKey, ['staff'])).data;
      const ownStaffIds = ownStaffIdsForGrant(staffData, grant);
      const visible = loadAllTodos(db, workspace.storageKey)
        .filter(todo => todoVisibleToTeamMember(todo, grant.email, grant.permissions || [], ownStaffIds, teamTodoCategoriesForGrant(grant)));
      return res.json({
        total: visible.length,
        active: visible.filter(todo => !todo.archived).length,
        archived: visible.filter(todo => !!todo.archived).length,
        pending: visible.filter(todo => !todo.archived && !todo.done).length,
      });
    }
    const todoMeta = todoState(db, workspace.storageKey);
    res.json({
      total: countTodos(db, workspace.storageKey),
      active: countTodos(db, workspace.storageKey, false),
      archived: countTodos(db, workspace.storageKey, true),
      pending: Number(todoMeta?.pending_count || 0),
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/:accountId/todos', auth, async (req, res) => {
  try {
    const targetId = req.params.accountId;
    const workspace = resolveWorkspace(req, res, targetId);
    if (!workspace) return;
    if (!canAccessWorkspace(req, targetId, workspace.workspaceId)) return res.status(403).json({ error: 'forbidden' });
    const archived = String(req.query.archived || '0') === '1' ? 1 : 0;
    const grant = getTeamGrant(req, targetId, workspace.workspaceId);
    let filter = null;
    let view = todo => todo;
    if (grant) {
      view = teamTodoView(grant, workspace.storageKey);
      filter = todo => !!view(todo);
    }
    const todoKey = todoKeyFor(req, targetId, workspace.workspaceId, workspace.storageKey); // before the rows: a write in between makes the list stale, never wrongly current
    const page = loadTodosPage(db, workspace.storageKey, {
      limit: req.query.limit,
      cursor: req.query.cursor,
      archived,
      filter,
    });
    const scalarParts = await loadDocumentPartsAsync(db, workspace.storageKey, []);
    res.json({
      ...page,
      items: trimTodosForClient(page.items.map(view)),
      // Tells the client this server unions todo history on write, so it may
      // keep only recent history locally too.
      todo_history_days: TODO_HISTORY_SEND_DAYS,
      todo_key: todoKey,
      ...(grant ? {} : { total: countTodos(db, workspace.storageKey, !!archived) }),
      todo_id_high_water: getTodoHighWater(db, workspace.storageKey),
      deleted_ids: [...deletedTodoIdSet(scalarParts.data || {}, {})],
      etag: (await loadWorkspaceMetaAsync(db, workspace.storageKey))?.etag || null,
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

function teamMayReadCollection(req, targetId, workspaceId, collection) {
  const grant = getTeamGrant(req, targetId, workspaceId);
  if (!grant) return true;
  return teamCanReadCollection(grant.permissions || [], collection);
}

for (const collection of BUSINESS_COLLECTIONS) {
  router.get(`/:accountId/${collection}/stats`, auth, async (req, res) => {
    try {
      const targetId = req.params.accountId;
      const workspace = resolveWorkspace(req, res, targetId);
      if (!workspace) return;
      if (!canAccessWorkspace(req, targetId, workspace.workspaceId)) return res.status(403).json({ error: 'forbidden' });
      if (!teamMayReadCollection(req, targetId, workspace.workspaceId, collection)) {
        return res.json({ total: 0, archived: 0, active: 0, team_restricted: true });
      }
      const state = collectionState(db, workspace.storageKey, collection);
      res.json({
        total: Number(state?.row_count || 0),
        archived: Number(state?.archived_count || 0),
        active: Math.max(0, Number(state?.row_count || 0) - Number(state?.archived_count || 0)),
      });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  router.get(`/:accountId/${collection}`, auth, async (req, res) => {
    try {
      const targetId = req.params.accountId;
      const workspace = resolveWorkspace(req, res, targetId);
      if (!workspace) return;
      if (!canAccessWorkspace(req, targetId, workspace.workspaceId)) return res.status(403).json({ error: 'forbidden' });
      // Captured before the read so a write landing during it is re-sent next time.
      const serverTime = Date.now();
      if (!teamMayReadCollection(req, targetId, workspace.workspaceId, collection)) {
        // Same shape as an empty collection, so the client's sync completes
        // normally instead of retrying a 403.
        return res.json({
          items: [], next_cursor: null, total: 0, team_restricted: true,
          ...(req.query.changed_since != null ? { server_time: serverTime, deleted_ids: [] } : { part_hash: null }),
          etag: (await loadWorkspaceMetaAsync(db, workspace.storageKey))?.etag || null,
        });
      }
      if (req.query.changed_since != null) {
        const changed = loadChangedRows(db, workspace.storageKey, collection, {
          since: req.query.changed_since,
          cursor: req.query.cursor,
          limit: req.query.limit,
        });
        const state = collectionState(db, workspace.storageKey, collection);
        return res.json({
          ...changed,
          total: Number(state?.row_count || 0),
          data_hash: state?.data_hash || null,
          server_time: serverTime,
          etag: (await loadWorkspaceMetaAsync(db, workspace.storageKey))?.etag || null,
        });
      }
      // Collection hash read before the page: a client that stored it can
      // tell later whether this collection changed, without trusting the
      // document etag (which changes on every write anywhere).
      const partHash = collectionState(db, workspace.storageKey, collection)?.data_hash || null;
      const page = loadRowsPage(db, workspace.storageKey, collection, {
        limit: req.query.limit,
        cursor: req.query.cursor,
        order: req.query.order,
        archived: collection === 'students' && req.query.archived != null
          ? String(req.query.archived) === '1'
          : null,
        search: collection === 'students' ? req.query.search : null,
        dateFrom: collection === 'sessions' ? req.query.date_from : null,
        dateTo: collection === 'sessions' ? req.query.date_to : null,
      });
      const state = collectionState(db, workspace.storageKey, collection);
      res.json({ ...page, total: Number(state?.row_count || 0), part_hash: partHash, etag: (await loadWorkspaceMetaAsync(db, workspace.storageKey))?.etag || null });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
}

router.post('/:accountId/todos/delta', auth, async (req, res) => {
  try {
    const targetId = req.params.accountId;
    const workspace = resolveWorkspace(req, res, targetId);
    if (!workspace) return;
    if (!canAccessWorkspace(req, targetId, workspace.workspaceId)) return res.status(403).json({ error: 'forbidden' });
    const storageKey = workspace.storageKey;
    let grant = getTeamGrant(req, targetId, workspace.workspaceId);
    const foreignOwner = foreignDocumentForEtag(storageKey, req.body?.base_etag);
    if (foreignOwner) {
      logger.warn('foreign_document_write_blocked', {
        requestId: req.requestId, user: req.user?.id, target: storageKey, source: foreignOwner, route: 'todos/delta',
      });
      return res.status(409).json({ error: 'document_identity_mismatch' });
    }
    const operation = String(req.body?.operation || 'upsert');
    if (!['create', 'edit', 'complete', 'reopen', 'upsert', 'delete'].includes(operation)) {
      return res.status(400).json({ error: 'invalid_todo_operation' });
    }
    const incomingTodos = [];
    if (Array.isArray(req.body?.todos)) {
      req.body.todos.forEach(item => {
        const todo = sanitizeUserDataForStorage(item);
        if (todo && typeof todo === 'object' && todo.id != null) incomingTodos.push(todo);
      });
    }
    const incomingTodo = sanitizeUserDataForStorage(req.body?.todo);
    if (incomingTodo && typeof incomingTodo === 'object' && incomingTodo.id != null) {
      incomingTodos.push(incomingTodo);
    }
    if (!incomingTodos.length) return res.status(400).json({ error: 'invalid_todo' });
    return await withPersistLock(storageKey, saveTodoDelta);
    async function saveTodoDelta() {
      const todoClockSkew = clientClockSkewMs(req.body?.client_now);
      if (todoClockSkew) {
        correctRowsClock(incomingTodos, todoClockSkew).forEach((todo, i) => { incomingTodos[i] = todo; });
        logger.info('client_clock_skew_corrected', { route: 'todos', skew_ms: todoClockSkew, user: req.user.id });
      }
      const meta = await loadWorkspaceMetaAsync(db, storageKey);
      if (!meta) return res.status(409).json({ error: 'delta_requires_full_sync' });
      const useParts = meta.layout === 'parts';
      let previousData;
      if (useParts) {
        previousData = (await loadDocumentPartsAsync(db, storageKey, grant ? ['staff', 'team_members'] : [])).data;
        previousData.todos = grant
          ? loadAllTodos(db, storageKey)
          : loadTodosByIds(db, storageKey, incomingTodos.map(todo => todo.id));
      } else {
        try { previousData = JSON.parse(meta.serialized); }
        catch { return res.status(500).json({ error: 'invalid_server_data' }); }
      }
      const todoSyncBefore = beginTodoSync(req, targetId, workspace.workspaceId, storageKey);
      const currentEtag = meta.etag;
      const baseEtag = req.body?.base_etag || null;
      const previousTodos = Array.isArray(previousData.todos) ? previousData.todos : [];
      const primaryIncoming = incomingTodos[incomingTodos.length - 1];
      const oldTodo = previousTodos.find(todo => String(todo?.id) === String(primaryIncoming.id));
      // The reviewer sends the assignee's task; that must never tie the reviewer's login to the assignee.
      const asReviewer = !!grant && todoReviewedByMember(oldTodo, grant.email, ownStaffIdsForGrant(previousData, grant));
      if (grant && !asReviewer) {
        const bodyStaffId = String(req.body?.staff_id || req.body?.staffId || '').trim();
        const assigneeId = String(oldTodo?.assignee_id || oldTodo?.assigneeId || oldTodo?.staff_id || primaryIncoming?.assignee_id || '').trim();
        // First bind wins: a linked teammate is never rebound, and nobody takes a
        // staff row already owned by another active teammate, otherwise ticking
        // someone else's task would hijack their identity for all future ticks.
        const taken = staffId => !!db.prepare(`
          SELECT 1 FROM team_access_grants
          WHERE owner_account_id=? AND workspace_id=? AND member_email<>? AND staff_id=? AND status='active'
        `).get(targetId, workspace.workspaceId, grant.email, staffId);
        if (!grantHasLinkedStaff(previousData, grant)) {
          if (bodyStaffId && !taken(bodyStaffId)) grant = attachClaimedStaffId(grant, previousData, bodyStaffId);
          if (assigneeId && !taken(assigneeId)) grant = attachClaimedStaffId(grant, previousData, assigneeId);
          if (bodyStaffId && bodyStaffId === assigneeId && !taken(bodyStaffId)) {
            grant = { ...grant, staffId: bodyStaffId, claimedStaffId: bodyStaffId };
          }
        }
        // Legacy invites saved with an empty permission list (role «custom»,
        // nothing ticked) were always allowed to tick their own tasks; keep
        // that, but only for complete/reopen and only when the list is empty.
        if ((operation === 'complete' || operation === 'reopen') && !grant.permissions?.length) {
          grant = {
            ...grant,
            permissions: pickResolvedTeamPermissions([], [], 'staff_basic'),
          };
        }
        persistGrantStaffId(targetId, workspace.workspaceId, grant);
      }

      const deletedTodoIds = operation === 'delete'
        ? [...new Set(incomingTodos.map(todo => String(todo.id)))]
        : [];
      const candidateById = new Map(previousTodos.map(todo => [String(todo?.id), todo]));
      const tombstonedIds = deletedTodoIdSet(previousData, {});
      if (operation !== 'delete') {
        incomingTodos.forEach(todo => {
          const id = String(todo.id);
          if (tombstonedIds.has(id)) return;
          const previous = candidateById.get(id);
          candidateById.set(id, previous ? applyTodoDeltaMerge(todo, previous, operation) : todo);
        });
      }
      const candidateTodos = [...candidateById.values()];
      let nextData = {
        ...previousData,
        todos: operation === 'delete'
          ? previousTodos.filter(todo => !deletedTodoIds.includes(String(todo?.id)))
          : candidateTodos,
        _lastSaved: Math.max(Date.now(), Number(previousData._lastSaved || 0)),
        _workspaceId: workspace.workspaceId,
      };
      if (operation === 'delete') nextData._deletedTodoIds = deletedTodoIds;
      if (grant) {
        // Team complete/reopen must merge the request payload, not the
        // applyTodoDeltaMerge candidate. That helper can keep a newer open
        // template (owner catch-up) and then writeApplied 403s the tick.
        if (operation === 'complete' || operation === 'reopen' || asReviewer) {
          nextData.todos = incomingTodos;
        }
        nextData = mergeAllowedTeamTodos(previousData, nextData, grant, operation);
      } else if (operation === 'delete') {
        const nextTodoIds = (nextData.todos || []).map(todo => String(todo.id));
        const removedTodoIds = previousTodos
          .map(todo => String(todo?.id))
          .filter(id => id && !nextTodoIds.includes(id));
        nextData._todoTombstones = mergeTodoTombstones(previousData, nextTodoIds, removedTodoIds);
      }
      const savedTodo = (nextData.todos || []).find(todo => String(todo?.id) === String(primaryIncoming.id));
      if (operation === 'delete') {
        if (oldTodo && savedTodo) return res.status(403).json({ error: 'todo_operation_forbidden' });
      } else {
        if (!savedTodo) return res.status(403).json({ error: 'todo_operation_forbidden' });
        const snapshotApplied = grant && (nextData.todos || []).some(todo =>
          todo && (todo._snapshot || todo._occurrence) &&
          incomingTodos.some(item => String(item?.id) === String(todo.id)) &&
          !previousTodos.some(item => String(item?.id) === String(todo.id))
        );
        // Someone else decided first: answer with the task as it is now instead of an error.
        const reviewDecided = asReviewer && savedTodo === oldTodo;
        if (reviewDecided) return res.json({ success: true, review_conflict: true, etag: currentEtag, todo: trimTodoHistoryForClient(todoForTeamMember(oldTodo, grant.email, grant.permissions || [], ownStaffIdsForGrant(previousData, grant), teamTodoCategoriesForGrant(grant)) || oldTodo) });
        if (grant && oldTodo && JSON.stringify(primaryIncoming) !== JSON.stringify(oldTodo) &&
            !teamTodoWriteApplied(oldTodo, savedTodo, primaryIncoming, operation) &&
            !snapshotApplied) {
          return res.status(403).json({ error: 'todo_operation_forbidden' });
        }
      }
      if (nextData && typeof nextData === 'object') delete nextData._deletedTodoIds;

      const todoIdCollisions = findTodoIdCollisions(
        db,
        storageKey,
        previousTodos,
        nextData.todos,
        { incomingHighWater: req.body?.todo_id_high_water }
      );
      if (todoIdCollisions.length) {
        return res.status(409).json({
          error: 'todo_id_collision',
          message: 'A new todo reused an historical numeric id.',
          todo_ids: todoIdCollisions,
          todo_id_high_water: getTodoHighWater(db, storageKey),
        });
      }

      const touchedIds = incomingTodos.map(todo => todo.id);
      let gcalResult = null;
      if (calendarQueue && grant) {
        gcalResult = await syncTeamTodosToOwnerCalendar({
          storageKey, ownerAccountId: targetId, ownerData: previousData, previousTodos,
          nextTodos: nextData.todos || [], touchedIds, deletedIds: deletedTodoIds,
          operation, requestId: req.requestId,
        });
      }
      if (!grant) retainCalendarResult(previousTodos, nextData.todos);
      nextData._todoIdHighWater = Math.max(getTodoHighWater(db, storageKey), documentTodoHighWater(nextData));
      if (grant) calendarQueue?.reconcile(storageKey, nextData.todos, touchedIds);
      const todoChanges = diffTodos(previousTodos, nextData.todos);
      let savedEtag = null;
      {
        if (isVersionSnapshotDue(db, storageKey)) {
          saveCurrentVersionSnapshot(storageKey, meta);
        }
        if (useParts) {
          if (grant) replaceTodos(db, storageKey, nextData.todos || []);
          else if (operation === 'delete') deleteTodos(db, storageKey, deletedTodoIds);
          else upsertTodos(db, storageKey, nextData.todos || []);
          const scalarData = { ...nextData };
          delete scalarData.todos;
          savedEtag = (await writeWorkspaceDocumentAsync(db, storageKey, scalarData, { replaceAll: false })).etag;
        } else {
          savedEtag = (await writeWorkspaceDocumentAsync(db, storageKey, nextData, { replaceAll: true })).etag;
        }
        db.transaction(() => {
          writeTodoHighWater(db, storageKey, nextData._todoIdHighWater);
          enqueueTodoAuditEvents(db, storageKey, {
            requestId: req.requestId,
            actorUserId: req.user?.id,
          }, todoChanges);
        })();
      }
      const saved = db.prepare("SELECT updated_at FROM user_data WHERE account_id=?").get(storageKey);
      void flushPendingTodoAudits(db, logger);
      reviewEvents(previousTodos, nextData.todos, touchedIds).forEach(event => {
        void staffPush.taskReview(targetId, workspace.workspaceId, event, String(req.user?.id || ''));
      });
      res.json({
        success: true,
        etag: savedEtag,
        updated_at: saved?.updated_at || null,
        todo_id_high_water: getTodoHighWater(db, storageKey),
        todo: trimTodoHistoryForClient(savedTodo),
        calendarUpdates: grant && operation !== 'delete' ? incomingTodos.map(item => {
          const row = nextData.todos.find(t => String(t.id) === String(item.id));
          if (!row?.sync_gcal || !row.gcal_delivery || String(row.updated_at || '') !== String(item.updated_at || '')) return null;
          if (!todoVisibleToTeamMember(row, grant.email, grant.permissions || [], ownStaffIdsForGrant(previousData, grant), teamTodoCategoriesForGrant(grant))) return null;
          const { id, updated_at, gcal_delivery, gcal_event_id, gcal_calendar_id, gcal_updated, gcal_insert_key } = row;
          return { id, updated_at, gcal_delivery, gcal_event_id, gcal_calendar_id, gcal_updated, gcal_insert_key };
        }).filter(Boolean) : undefined,
        server_changed: !baseEtag || baseEtag !== currentEtag,
        todo_sync: finishTodoSync(req, targetId, workspace.workspaceId, storageKey, todoSyncBefore,
          operation === 'delete' ? [] : incomingTodos.map(todo => todo.id)),
        // ۱۴۰۵/۰۹/۲۰: نتیجه‌ی ثبت در Google Calendar صاحب حساب، تا هم‌تیمی بداند ثبت شد یا چرا نشد
        gcal: gcalResult ? { pushed: gcalResult.pushed, failed: gcalResult.failed, skipped: gcalResult.skipped, error: gcalResult.error || null } : undefined,
      });
    }
  } catch(e) { res.status(500).json({ error: e.message }); }
});
router.post('/:accountId/chunks', auth, async (req, res) => {
  cleanExpiredChunkUploads();
  const accountId = String(req.params.accountId || '');
  const uploadId = String(req.body?.upload_id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
  const index = Number(req.body?.index);
  const total = Number(req.body?.total);
  const chunk = typeof req.body?.chunk === 'string' ? req.body.chunk : '';
  if (!uploadId || !Number.isInteger(index) || !Number.isInteger(total) || index < 0 || total < 1 || total > 200 || index >= total || chunk.length > 600000) {
    return res.status(400).json({ error: 'invalid_chunk' });
  }
  const ownerKey = String(req.user?.id || req.user?.accountId || 'unknown');
  const key = `${ownerKey}:${accountId}:${uploadId}`;
  let upload = pendingChunkUploads.get(key);
  if (!upload) {
    const dir = chunkUploadDirForKey(key);
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (error) {
      logger.error('chunk_upload_dir_failed', { requestId: req.requestId, error: error.message });
      return res.status(500).json({ error: 'chunk_upload_failed' });
    }
    upload = { total, received: 0, seen: new Array(total).fill(false), dir, updatedAt: Date.now() };
    pendingChunkUploads.set(key, upload);
  }
  if (upload.total !== total) {
    discardChunkUpload(key, upload);
    return res.status(409).json({ error: 'chunk_total_mismatch' });
  }
  try {
    fs.writeFileSync(path.join(upload.dir, `${index}.part`), chunk, CHUNK_PART_ENCODING);
  } catch (error) {
    discardChunkUpload(key, upload);
    logger.error('chunk_upload_write_failed', { requestId: req.requestId, error: error.message });
    return res.status(500).json({ error: 'chunk_upload_failed' });
  }
  if (!upload.seen[index]) {
    upload.seen[index] = true;
    upload.received += 1;
  }
  upload.updatedAt = Date.now();
  if (upload.received !== total) {
    return res.json({ success: true, complete: false, received: index });
  }
  pendingChunkUploads.delete(key);
  try {
    req.body = JSON.parse(assembleChunkUpload(upload));
  } catch (error) {
    removeChunkUploadDir(upload.dir);
    if (error instanceof SyntaxError) return res.status(400).json({ error: 'invalid_chunked_json' });
    logger.error('chunk_upload_assemble_failed', { requestId: req.requestId, error: error.message });
    return res.status(500).json({ error: 'chunk_upload_failed' });
  }
  removeChunkUploadDir(upload.dir);
  return handleSaveData(req, res);
});
// navigator.sendBeacon() only ever issues a POST, so the same save logic
// must also be reachable via POST for the "closing the tab" fallback save
// to actually reach the server (previously only PUT was registered here,
// so every beacon save silently failed with a 404 that the client could
// never see). Auth is the JSON body `token` field, never a query param.
router.post('/:accountId', auth, handleSaveData);

router.get('/:accountId/workspaces', auth, (req, res) => {
  const targetId = req.params.accountId;
  if (isAccountTrashed(db, targetId) && req.user.id !== targetId && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  const isOwner = req.user.id === targetId || req.user.role === 'admin';
  const requesterEmail = String(req.user.email || '').trim().toLowerCase();
  const rows = isOwner
    ? db.prepare('SELECT workspace_id AS id,name,created_at AS created FROM account_workspaces WHERE owner_account_id=? AND deleted_at IS NULL ORDER BY created_at,id').all(targetId)
    : db.prepare(`
        SELECT w.workspace_id AS id,w.name,w.created_at AS created
        FROM account_workspaces w
        JOIN team_access_grants g ON g.owner_account_id=w.owner_account_id AND g.workspace_id=w.workspace_id
        WHERE w.owner_account_id=? AND g.member_email=? AND g.status='active' AND w.deleted_at IS NULL
        ORDER BY w.created_at,w.workspace_id
      `).all(targetId, requesterEmail);
  const hasDefault = isOwner || !!db.prepare(`SELECT 1 FROM team_access_grants WHERE owner_account_id=? AND workspace_id='default' AND member_email=? AND status='active'`).get(targetId, requesterEmail);
  if (!isOwner && !hasDefault && !rows.length) return res.status(403).json({ error: 'forbidden' });
  if (hasDefault) rows.unshift({ id:'default', name:'میزکار اصلی', created:null });
  const payload = { workspaces: rows, limit: MAX_WORKSPACES_PER_ACCOUNT };
  if (isOwner) {
    payload.trash = listTrashedWorkspaces(db, targetId);
    payload.trash_retention_days = TRASH_RETENTION_DAYS;
    // Shown next to each name so same-named workspaces can't be mixed up.
    try {
      const keyFor = id => workspaceStorageKey(targetId, id);
      const counts = workspaceCustomerCounts(db, [keyFor('default'), ...rows.map(r => keyFor(r.id)), ...payload.trash.map(r => keyFor(r.id))]);
      rows.forEach(r => { if (counts.has(keyFor(r.id))) r.customers = counts.get(keyFor(r.id)); });
      payload.trash.forEach(r => { if (counts.has(keyFor(r.id))) r.customers = counts.get(keyFor(r.id)); });
      if (counts.has(keyFor('default'))) payload.default_customers = counts.get(keyFor('default'));
    } catch (error) {
      logger.warn('workspace_customer_counts_failed', { error });
    }
  }
  res.json(payload);
});

router.post('/:accountId/workspaces', auth, (req, res) => {
  try {
    const targetId = req.params.accountId;
    if (req.user.id !== targetId && req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    const workspaceId = String(req.body?.id || '').trim();
    const name = String(req.body?.name || '').trim().slice(0, 80);
    if (!/^acc_[a-zA-Z0-9_-]{6,80}$/.test(workspaceId) || !name) return res.status(400).json({ error: 'invalid_workspace' });
    if (isWorkspaceTrashed(db, targetId, workspaceId)) return res.status(409).json({ error: 'workspace_in_trash' });
    if (activeWorkspaceNameTaken(db, targetId, name)) return res.status(409).json({ error: 'workspace_name_taken' });
    const count = countActiveWorkspaces(db, targetId);
    if (count >= MAX_WORKSPACES_PER_ACCOUNT - 1) return res.status(409).json({ error: 'workspace_limit', limit: MAX_WORKSPACES_PER_ACCOUNT });
    db.prepare(`INSERT INTO account_workspaces(owner_account_id,workspace_id,name) VALUES (?,?,?)`).run(targetId, workspaceId, name);
    res.status(201).json({ workspace: { id: workspaceId, name } });
  } catch(e) {
    if (String(e.message || '').includes('UNIQUE')) return res.status(409).json({ error: 'workspace_exists' });
    res.status(500).json({ error: e.message });
  }
});

router.patch('/:accountId/workspaces/:workspaceId', auth, (req, res) => {
  const targetId = req.params.accountId;
  if (req.user.id !== targetId && req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  const name = String(req.body?.name || '').trim().slice(0, 80);
  if (!name) return res.status(400).json({ error: 'invalid_name' });
  if (activeWorkspaceNameTaken(db, targetId, name, { exceptWorkspaceId: req.params.workspaceId })) {
    return res.status(409).json({ error: 'workspace_name_taken' });
  }
  const result = db.prepare(`UPDATE account_workspaces SET name=?,updated_at=datetime('now') WHERE owner_account_id=? AND workspace_id=? AND deleted_at IS NULL`).run(name, targetId, req.params.workspaceId);
  if (!result.changes) return res.status(404).json({ error: 'workspace_not_found' });
  res.json({ success: true });
});

router.delete('/:accountId/workspaces/:workspaceId', auth, (req, res) => {
  const targetId = req.params.accountId;
  if (req.user.id !== targetId && req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  const workspaceId = String(req.params.workspaceId || '');
  if (workspaceId === 'default') return res.status(400).json({ error: 'default_workspace' });
  // Moves the workspace to the recycle bin. Data, version snapshots and files
  // are kept and can be restored for TRASH_RETENTION_DAYS; the periodic purge
  // in server.js removes them permanently afterwards.
  if (!trashWorkspace(db, targetId, workspaceId)) return res.status(404).json({ error: 'workspace_not_found' });
  logger.info('workspace_trashed', { owner: targetId, workspace: workspaceId, by: req.user.id });
  res.json({ success: true, trashed: true, retention_days: TRASH_RETENTION_DAYS });
});

router.post('/:accountId/workspaces/:workspaceId/restore', auth, (req, res) => {
  const targetId = req.params.accountId;
  if (req.user.id !== targetId && req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  const workspaceId = String(req.params.workspaceId || '');
  const result = restoreWorkspace(db, targetId, workspaceId, { maxSecondary: MAX_WORKSPACES_PER_ACCOUNT - 1 });
  if (!result.ok) {
    const status = result.error === 'workspace_limit' ? 409 : 404;
    return res.status(status).json({ error: result.error, limit: MAX_WORKSPACES_PER_ACCOUNT });
  }
  logger.info('workspace_restored', { owner: targetId, workspace: workspaceId, by: req.user.id });
  const row = db.prepare('SELECT workspace_id AS id,name,created_at AS created FROM account_workspaces WHERE owner_account_id=? AND workspace_id=?').get(targetId, workspaceId);
  res.json({ success: true, workspace: row });
});

// نسخه‌های سرور فقط با درخواست صریح کاربر فهرست/بازیابی می‌شوند؛ هیچ مسیر
// همگام‌سازی عادی اجازه ندارد خودکار یکی از این نسخه‌ها را برگرداند.
router.get('/:accountId/versions', auth, (req, res) => {
  try {
    const targetId = req.params.accountId;
    const workspace = resolveWorkspace(req, res, targetId);
    if (!workspace) return;
    if (!canAccessWorkspace(req, targetId, workspace.workspaceId)) return res.status(403).json({ error: 'forbidden' });
    const storageKey = workspace.storageKey;
    const limit = Math.min(MAX_VERSIONS_PER_WORKSPACE, Math.max(1, Number(req.query.limit || MAX_VERSIONS_PER_WORKSPACE)));
    res.json({ versions: listVersionSummaries(db, storageKey, limit) });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// نسخه ایمنی پیش از «انتقال انتخابی از فایل پشتیبان»؛ منتظر نوبت ساعتی نمی‌ماند.
router.post('/:accountId/versions', auth, async (req, res) => {
  try {
    const targetId = req.params.accountId;
    if (req.user.id !== targetId && req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    const workspace = resolveWorkspace(req, res, targetId);
    if (!workspace) return;
    const { storageKey } = workspace;
    const found = await withPersistLock(storageKey, async () => {
      const meta = loadWorkspaceMeta(db, storageKey);
      if (meta) saveCurrentVersionSnapshot(storageKey, meta, { force: true });
      return !!meta;
    });
    if (!found) return res.status(404).json({ error: 'data_not_found' });
    // اگر آخرین نسخه عین وضعیت فعلی باشد، نسخه تازه‌ای ساخته نمی‌شود و همان برمی‌گردد.
    res.json({ success: true, version: listVersionSummaries(db, storageKey, 1)[0] || null });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

router.post('/:accountId/versions/:versionId/restore', auth, async (req, res) => {
  try {
    const targetId = req.params.accountId;
    // هم‌تیمی می‌تواند داده مجاز را ویرایش کند، اما بازگردانی کل حساب فقط برای
    // صاحب حساب یا مدیر و فقط با همین درخواست صریح مجاز است.
    if (req.user.id !== targetId && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'restore_forbidden' });
    }
    const workspace = resolveWorkspace(req, res, targetId);
    if (!workspace) return;
    const storageKey = workspace.storageKey;
    const selected = db.prepare(
      'SELECT id FROM user_data_versions WHERE id=? AND account_id=?'
    ).get(req.params.versionId, storageKey);
    if (!selected) return res.status(404).json({ error: 'version_not_found' });
    if (!loadWorkspaceMeta(db, storageKey)) return res.status(404).json({ error: 'data_not_found' });
    let restored = loadVersionSnapshot(db, storageKey, selected.id);
    if (restored === undefined) return res.status(422).json({ error: 'invalid_version_data' });
    restored = sanitizeUserDataForStorage(restored);
    restored._restored_at = new Date().toISOString();
    restored._lastSaved = Date.now();
    restored._todoIdHighWater = Math.max(getTodoHighWater(db, storageKey), documentTodoHighWater(restored));
    let savedEtag = null;
    await withPersistLock(storageKey, async () => {
      const currentMeta = loadWorkspaceMeta(db, storageKey);
      saveCurrentVersionSnapshot(storageKey, currentMeta, { force: true });
      const currentData = loadWorkspaceDocument(db, storageKey)?.data;
      restoreInvoiceRows(db, storageKey, currentData, restored, true);
      if (enforceFinanceLock(currentData, { ...restored, _deletedItems: {} }, readFinanceLock(db, storageKey), { replaceAll: true }).length) {
        throw Object.assign(new Error('finance_period_locked'), { status: 409 });
      }
      settleRestoredVersion(currentData, restored);
      savedEtag = (await writeWorkspaceDocumentAsync(db, storageKey, restored, {
        replaceAll: true,
        replaceTodoCollection: true,
        replaceBusinessCollections: BUSINESS_COLLECTIONS,
      })).etag;
      writeTodoHighWater(db, storageKey, restored._todoIdHighWater);
      recordFinanceRestore(db, storageKey, { id: req.user.id }, 'بازگردانی نسخه قبلی');
    });
    res.json({ success: true, data: trimDocumentTodosForClient(restored), etag: savedEtag });
  } catch(e) { res.status(e.status || 500).json({ error: e.message }); }
});

router.get('/:accountId/status', auth, async (req, res) => {
  try {
    const targetId = req.params.accountId;
    const workspace = resolveWorkspace(req, res, targetId);
    if (!workspace) return;
    if (!canAccessWorkspace(req, targetId, workspace.workspaceId)) return res.status(403).json({ error: 'forbidden' });
    const meta = await loadWorkspaceMetaAsync(db, workspace.storageKey);
    const collections = {};
    BUSINESS_COLLECTIONS.forEach(key => {
      collections[key] = Number(collectionState(db, workspace.storageKey, key)?.row_count || 0);
    });
    collections.todos = countTodos(db, workspace.storageKey);
    // Per-part hashes let every device pull exactly the parts that changed,
    // not only the ones visible on its current screen.
    let partHashes = null;
    try { partHashes = meta?.layout === 'parts' ? loadPartHashes(db, workspace.storageKey) : null; } catch (_) { partHashes = null; }
    res.json({
      etag: meta?.etag || null,
      part_hashes: partHashes,
      todo_key: partHashes ? todoKeyFor(req, targetId, workspace.workspaceId, workspace.storageKey) : null,
      server_time: Date.now(),
      updated_at: meta?.updated_at || null,
      todo_id_high_water: getTodoHighWater(db, workspace.storageKey),
      finance_lock: readFinanceLock(db, workspace.storageKey)?.date || '',
      collections,
    });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

router.get('/:accountId', auth, async (req, res) => {
  try {
    const targetId = req.params.accountId;
    const workspace = resolveWorkspace(req, res, targetId);
    if (!workspace) return;
    if (!canAccessWorkspace(req, targetId, workspace.workspaceId)) return res.status(403).json({ error: 'forbidden' });
    const includeKeys = parseCollectionInclude(req.query.include);
    const meta = await loadWorkspaceMetaAsync(db, workspace.storageKey);
    if (!meta) return res.json({ data: null });
    let loaded;
    let partial = false;
    let loadedParts = null;
    let availableParts = null;
    let partHashes = null;
    if (meta.layout === 'parts') {
      const hashes = loadPartHashes(db, workspace.storageKey);
      partHashes = hashes;
      availableParts = Object.keys(hashes).filter(key => key !== SCALARS_PART);
      const selectedKeys = (includeKeys || availableParts).filter(key =>
        key !== 'todos' && !BUSINESS_COLLECTIONS.includes(key));
      // بدون فهرست پرسنل معلوم نیست کدام ردیف مال خود همین هم‌تیمی است.
      if (selectedKeys.includes('partner_jobs') && !selectedKeys.includes('staff')) selectedKeys.push('staff');
      const parts = await loadDocumentPartsAsync(db, workspace.storageKey, selectedKeys);
      loaded = { ...meta, data: parts.data };
      if (!includeKeys) {
        const activePage = loadTodosPage(db, workspace.storageKey, { limit: 200, archived: 0 });
        const archivedPage = loadTodosPage(db, workspace.storageKey, { limit: 200, archived: 1 });
        loaded.data.todos = [...new Map([...archivedPage.items, ...activePage.items].map(todo => [String(todo.id), todo])).values()];
        loaded.data._todosPartial = !!(activePage.next_cursor || archivedPage.next_cursor);
      }
      loadedParts = [SCALARS_PART, ...selectedKeys];
      partial = true;
    } else {
      loaded = await loadWorkspaceDocumentAsync(db, workspace.storageKey);
    }
    if (!loaded) return res.json({ data: null });
    const grant = getTeamGrant(req, targetId, workspace.workspaceId);
    res.json({
      data: trimDocumentTodosForClient(grant ? sanitizeDataForTeamMember(loaded.data, grant) : sanitizeUserDataForStorage(loaded.data)),
      workspace_id: workspace.workspaceId,
      updated_at: loaded.updated_at,
      etag: loaded.etag,
      todo_id_high_water: getTodoHighWater(db, workspace.storageKey),
      todo_history_days: TODO_HISTORY_SEND_DAYS,
      ...(partial ? { partial: true, loaded_parts: loadedParts, available_parts: availableParts, part_hashes: partHashes } : {}),
    });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

const staffPush = require('../utils/staffPush')({
  db, canAccessWorkspace, getTeamGrant,
  async loadStaff(owner, workspaceId) {
    const key = workspaceStorageKey(owner, workspaceId);
    const meta = await loadWorkspaceMetaAsync(db, key);
    if (!meta) return [];
    const data = meta.layout === 'parts' ? (await loadDocumentPartsAsync(db, key, ['staff'])).data : JSON.parse(meta.serialized);
    return data.staff || [];
  },
});

router.createStaffGuideRouter = () => {
  const guideRouter = express.Router();
  require('./staffGuide')(guideRouter, { db, auth, resolveWorkspace, canAccessWorkspace, getTeamGrant, loadWorkspaceMetaAsync, loadDocumentPartsAsync, staffPush });
  return guideRouter;
};

router.isWorkspaceLive = (owner, workspace) => workspaceExists(owner, workspace) && !isAccountTrashed(db, owner) &&
  !!db.prepare('SELECT 1 FROM accounts WHERE id=? AND is_active=1').get(owner);

router.createFeedbackRouter = () => require('./feedback')({
  db, auth, resolveWorkspace, canAccessWorkspace, getTeamGrant, staffPush,
  isActive: router.isWorkspaceLive,
  reviewUrl: (owner, workspace) => require('../utils/appointmentMessages').getSettings(owner, workspace).review_url,
  async getTodo(key, id, grant) {
    const meta = await loadWorkspaceMetaAsync(db, key);
    if (!meta) return null;
    const parts = meta.layout === 'parts';
    const todos = parts ? loadTodosByIds(db, key, [id]) : null;
    if (parts && !todos.length) return null;
    const data = parts
      ? (await loadDocumentPartsAsync(db, key, ['staff', 'team_members', 'students'])).data
      : JSON.parse(meta.serialized);
    const todo = (todos || data.todos || []).find(item => String(item.id) === id);
    if (!todo || (grant && !todoVisibleToTeamMember(todo, grant.email, grant.permissions || [],
      ownStaffIdsForGrant(data, grant), teamTodoCategoriesForGrant(grant)))) return null;
    const staff = data.staff?.find(item => String(item.id) === String(todo.assignee_id || todo.staff_id));
    const customer = data.students?.find(item => String(item.id) === String(todo.student_id));
    return { todo, staff, customer, businessName: data.meta?.business_name };
  },
});

module.exports = router;
