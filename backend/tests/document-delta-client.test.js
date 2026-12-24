const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const appSource = fs.readFileSync(path.resolve(__dirname, '..', '..', 'app.js'), 'utf8');
const todosSource = fs.readFileSync(path.resolve(__dirname, '..', '..', 'app-todos.js'), 'utf8');
const dataSource = fs.readFileSync(path.resolve(__dirname, '..', 'routes', 'data.js'), 'utf8');

test('data routes file keeps getTeamGrant parseable', () => {
  assert.match(dataSource, /function getTeamGrant\(req, targetId, workspaceId\) \{/);
  const { spawnSync } = require('child_process');
  const checked = spawnSync(process.execPath, ['--check', path.resolve(__dirname, '..', 'routes', 'data.js')], { encoding: 'utf8' });
  assert.equal(checked.status, 0, checked.stderr || checked.stdout);
});

test('ordinary workspace syncs send collection deltas instead of the full account document', () => {
  assert.match(appSource, /function _buildServerSyncPatch\(/);
  assert.match(appSource, /function _preferDocumentDelta\(/);
  assert.match(appSource, /\/delta' \+ _workspaceQuery\(\)/);
  assert.match(appSource, /hashes,/);
  assert.match(appSource, /function _documentHasUnloadedParts\(/);
  assert.match(appSource, /function _ensureDocumentParts\(/);
  assert.match(appSource, /_documentIncludeQuery\(/);
});

test('todo completion merge prefers done state and later recurring dates', () => {
  assert.match(appSource, /function _pickMergedTodo\(/);
  assert.match(appSource, /function _todoRemoteDateRegressesLocal\(/);
  assert.match(appSource, /if \(conflictAttempt < 1\) \{/);
  assert.match(appSource, /window\._serverSyncConflictBackoffUntil = Date\.now\(\) \+ 1200/);
  assert.match(appSource, /_syncToServer\(1\)/);
  assert.match(appSource, /if \(!conflictAttempt && _stopStaleFullSyncConflictPending\(\)\) return;/);
  assert.match(appSource, /window\._serverSyncQueued = false;[\s\S]{0,200}break;/);
  assert.match(appSource, /function _flushPendingServerSyncKeepalive\(/);
  assert.match(appSource, /function _flushPendingServerSyncKeepalive\(\) \{\s*if \(Number\(window\._serverSyncConflictBackoffUntil \|\| 0\) > Date\.now\(\)\) return;/);
  assert.match(appSource, /if \(window\._serverSyncInFlight\) return;/);
  assert.match(appSource, /if \(!window\._serverDataEtag\) return;/);
  assert.match(appSource, /pendingRecord\?\.reason === 'conflict-merged' \|\| pendingRecord\?\.reason === 'conflict-merged-stopped'/);
  assert.match(appSource, /_flushPendingServerSyncKeepalive\(\)/);
  assert.match(appSource, /unstamped-local-merged-with-newer-server/);
  assert.match(appSource, /forceStaffLive/);
  assert.match(appSource, /function _todoCatchUpDateOnOrAfterToday\(/);
  assert.match(appSource, /function _setRecurringTodoOnOrAfterToday\(/);
  assert.match(appSource, /_setRecurringTodoOnOrAfterToday\(t\);/);
  assert.match(appSource, /if \(scheduledKey && scheduledKey < todayKey\) \{[\s\S]*?_setRecurringTodoOnOrAfterToday\(t\);/);
  assert.doesNotMatch(appSource, /_advanceTodoDate\(t, _todayJalaliStr\(\)\)/);
  assert.match(appSource, /function _todoHasCatchUpOnScheduledDay\(/);
  assert.match(appSource, /if \(taskKey && taskKey < todayKey\) return _todoCatchUpDateOnOrAfterToday\(t\)/);
  assert.match(appSource, /keepalive: true/);
});

test('todo tick keeps complete operation after advancing a recurring task', () => {
  assert.match(todosSource, /function _undoTodoTick\(/);
  assert.match(todosSource, /تیک امروز این کار حذف شود؟/);
  assert.match(todosSource, /clickedDoneOccurrence \? t : null/);
  assert.match(todosSource, /!\s*_isTeamGuest\(\) && typeof _rewindRecurringTemplateFromSnapshot/);
  assert.match(todosSource, /void _syncTodoDelta\(template, 'reopen'\)/);
  assert.match(todosSource, /renderTodoList\(\{ skipMaintenance: true \}\)/);
  assert.match(appSource, /function _dropStaleTodoTickPersists\(/);
  assert.match(appSource, /if \(incomingTime >= prevTime\) return false/);
  assert.match(todosSource, /if \(t\._snapshot \|\| t\._occurrence\) \{/);
  assert.doesNotMatch(todosSource, /t\._snapshot \|\| t\._occurrence \|\| \(t\.archived && t\.done\)/);
  assert.match(appSource, /never revert the optimistic tick here/);
  assert.doesNotMatch(appSource, /if \(_teamAccessSession\(\) && operation === 'complete' && !res\)/);
  assert.match(todosSource, /_clearTodoDeltaSyncBlock\(t\.id\)/);
  assert.match(appSource, /function _clearTodoDeltaSyncBlock\(/);
  assert.match(appSource, /function _rewindRecurringTemplateFromSnapshot\(/);
  assert.match(appSource, /function _revertLocalTeamComplete\(/);
  assert.match(appSource, /_scheduleTodoDeltaRetry\(todoSnapshot, operation, extraSnapshots, 3000\)/);
  // انجام‌شده بودن کار دیگر جای اجازه را نمی‌گیرد؛ پرسنل بدون «انجام کار» نمی‌تواند آن را برگرداند
  const canComplete = appSource.slice(appSource.indexOf('function _todoCanComplete('), appSource.indexOf('function _todoSnapshotAssignedToSelf('));
  assert.doesNotMatch(canComplete, /\.done\) return true/);
  assert.match(canComplete, /_teamPerm\('todo_complete_own'\)/);
  assert.match(todosSource, /_syncTodoDelta\(t, intendedOp, extraTodos\)/);
  assert.match(todosSource, /_queueTodoTickPersist\(t, intendedOp, extraTodos\)/);
  assert.match(appSource, /تاریخچهٔ قدیمی سرور نباید تیک تازه‌تر همین دستگاه را برگرداند/);
  assert.match(appSource, /window\._todoDeltaChain \|\| _isTodoDeltaPendingReason\(\)/);
  assert.match(appSource, /function _scheduleTodoDeltaRetry\(/);
  assert.match(appSource, /function _isTodoDeltaPendingReason\(/);
  assert.match(appSource, /function _enqueueDurableTodoDelta\(/);
  assert.match(appSource, /function _drainDurableTodoDeltaQueue\(/);
  assert.match(appSource, /function _flushPendingLocalWritesOnResume\(/);
  assert.match(appSource, /await _flushPendingLocalWritesOnResume\(\)/);
  assert.match(appSource, /todo-delta-save/);
  assert.match(appSource, /function _todoDeltaConflictBackoffActive\(/);
  assert.match(appSource, /function _armTodoDeltaConflictBackoff\(/);
  assert.match(appSource, /function _todoDeltaDrainBlocked\(/);
  assert.match(appSource, /function _stopDurableTodoDeltaAfterConflict\(/);
  assert.match(appSource, /todo-delta-conflict-stopped/);
  assert.match(appSource, /todo-delta-collision-stopped/);
  assert.match(appSource, /_stopDurableTodoDeltaAfterConflict\(todoSnapshot\.id, operation/);
  assert.match(appSource, /_todoDeltaDrainBlocked\(\)/);
  assert.match(appSource, /if \(!window\._todoDeltaDrainInFlight && _readDurableTodoDeltaQueue\(\)\.length/);
  assert.doesNotMatch(appSource, /if \(!_todoDeltaDrainInFlight && _readDurableTodoDeltaQueue\(\)\.length/);
  assert.match(appSource, /urgent\s*[:=]\s*true/);
  assert.match(appSource, /function _updateServerSyncBaselineAfterTodoDelta\(/);
  assert.match(appSource, /function _hasUnsyncedNonTodoChanges\(/);
  assert.match(appSource, /function _persistTodoTickSnapshot\(/);
  assert.match(appSource, /_isFullDocumentPendingReason\(existing\.reason\)/);
  assert.match(appSource, /never acknowledged/);
  assert.match(appSource, /_save\(true,\{urgent:true\}\)/);
  assert.match(appSource, /opposite && String\(item\?\.operation \|\| ''\) === opposite/);
  assert.match(appSource, /_todoDeltaEpoch/);
  assert.match(appSource, /function _notifyTodoCreated\(/);
  assert.doesNotMatch(appSource, /function _notifyRecentCreatedTodos\(/);
  assert.match(appSource, /_notifyTodoCreated\(accId, todoSnapshot\.id\)/);
  assert.doesNotMatch(appSource, /_notifyRecentCreatedTodos\(accId\)/);
  assert.match(appSource, /function _todoLocalCompletionExtras\(/);
  assert.match(appSource, /_scheduleTodoListReconcile\(\)/);
  assert.match(appSource, /todo_operation_forbidden/);
  assert.match(dataSource, /operation === 'complete' \|\| operation === 'reopen'/);
  assert.match(dataSource, /nextData\.todos = incomingTodos/);
  assert.match(dataSource, /teamTodoWriteApplied\(/);
  assert.match(dataSource, /grant \? \['staff', 'team_members'\] : \[\]/);
  assert.match(dataSource, /attachClaimedStaffId\(grant, previousData, bodyStaffId/);
  assert.match(appSource, /staff_id: teamSession/);
  assert.match(appSource, /Invite GET is paginated; ticks still go through \/todos\/delta/);
  assert.doesNotMatch(appSource, /ذخیره انجام نشد؛ داده‌های حساب اصلی هنوز کامل لود نشده است/);
  assert.match(appSource, /if \(teamSession\) window\._teamOwnerDataReady = true;/);
  assert.match(appSource, /if \(_isTodoDeltaPendingReason\(\) \|\| _readDurableTodoDeltaQueue\(\)\.length\) \{/);
  assert.match(appSource, /if \(window\._serverSyncInFlight && !teamSession\) await window\._serverSyncInFlight/);
  assert.match(appSource, /function _todoTabNeedsArchivedPages\(/);
  assert.match(appSource, /if \(!todoOk\) return false/);
  assert.match(appSource, /if \(_todoTabNeedsArchivedPages\(\) && _todoActiveTab !== 'staff'/);
  assert.match(dataSource, /pickResolvedTeamPermissions\(member\?\.permissions, storedPermissions, roleKey\)/);
});

test('complete todo deletion syncs through todo delta instead of a full document save', () => {
  assert.match(todosSource, /_syncTodoDelta\(t, 'delete', removedTodos\)/);
  assert.match(appSource, /operation === 'complete' \|\| operation === 'reopen' \|\| operation === 'delete'/);
  assert.match(appSource, /if \(operation === 'complete'\) \{/);
  assert.match(appSource, /function _applyServerDeletedTodoIds\(/);
  assert.match(appSource, /if \(Array\.isArray\(payload\.deleted_ids\)\) _applyServerDeletedTodoIds\(payload\.deleted_ids\)/);
  assert.match(dataSource, /deleted_ids: \[\.\.\.deletedTodoIdSet\(scalarParts\.data \|\| \{\}, \{\}\)\]/);
});

test('customer receipts keep a durable delta so todo ticks cannot swallow them', () => {
  assert.match(appSource, /function _enqueueDurableBusinessDelta\(/);
  assert.match(appSource, /function _mergeDurableBusinessDeltasIntoCollections\(/);
  assert.match(appSource, /_enqueueDurableBusinessDelta\('payments', row, 'upsert'\)/);
  assert.match(appSource, /window\._documentSyncQueuedAfterTodo = true/);
  assert.match(appSource, /try \{ await _syncToServer\(\); \} catch \(e\) \{\}/);
  assert.match(appSource, /_clearDurableBusinessDeltaQueue\(\)/);
});

test('invited teammates keep pending archive student changes until they persist', () => {
  assert.match(appSource, /function _teamCanWriteOwnerStudents\(/);
  assert.match(appSource, /_TEAM_STUDENT_PENDING_KEYS/);
  assert.match(appSource, /allowLocal && localTime === serverTime/);
  assert.match(appSource, /key === 'instructions' && typeof _teamCan === 'function' && _teamCan\('instructions'\)/);
  assert.match(appSource, /_save\(true,\{urgent:true\}\)/);
});

test('mobile resume flushes local writes before polling the server', () => {
  assert.match(appSource, /async function _syncFromServerOnResume\(/);
  assert.match(appSource, /await _flushPendingLocalWritesOnResume\(\)/);
  assert.match(appSource, /await _pollServerStatus\(\)/);
  assert.match(appSource, /resume-flush/);
  assert.match(appSource, /onlyTodosChanged/);
});

test('pending server sync does not refetch the full document on every poll or retrigger the offline toast', () => {
  assert.match(appSource, /function _ensurePendingServerSync\(/);
  assert.match(appSource, /function _scheduleServerSyncSoon\(/);
  assert.match(appSource, /_ensurePendingServerSync\(0\)/);
  assert.match(appSource, /res\.status === 400 && deltaBody\?\.error === 'empty_patch'/);
  assert.doesNotMatch(appSource, /_hasServerSyncPending\(\) && !_isTerminalTodoCollisionPending\(\) &&[\s\S]{0,120}return _loadFromServer\(\)/);
  assert.doesNotMatch(appSource, /setTimeout\(\(\) => \{ window\._serverSyncFailureWarned = false; \}, 30000\)/);
  assert.match(appSource, /function _scheduleServerSyncSoon[\s\S]{0,250}_serverSyncConflictBackoffUntil/);
  assert.match(appSource, /function _ensurePendingServerSync[\s\S]{0,160}_serverSyncConflictBackoffUntil/);
  assert.match(appSource, /_hasServerSyncPending\(\)[\s\S]{0,180}_serverSyncConflictBackoffUntil/);
  assert.match(appSource, /\(res\.status === 409 && responseData\?\.error === 'sync_conflict'\)/);
  assert.match(appSource, /responseData\?\.error === 'destructive_overwrite_blocked'/);
  assert.match(appSource, /res\.status !== 429 && res\.status !== 409/);
  assert.match(appSource, /function _refreshServerDataEtag\(/);
  assert.match(appSource, /await _refreshServerDataEtag\(accId\)/);
  assert.match(appSource, /if \(window\._serverSyncInFlight && !teamSession\) await window\._serverSyncInFlight\.catch/);
});

test('sync conflicts use one delayed rebase and do not return a workspace document', () => {
  assert.match(appSource, /if \(conflictAttempt < 1\) \{/);
  assert.match(appSource, /window\._serverSyncConflictBackoffUntil = Date\.now\(\) \+ 1200/);
  assert.match(appSource, /const conflictBackoffMs = onlyTodoChanges \? 20000 : 60000;/);
  assert.match(appSource, /window\._serverSyncQueued = false;/);
  assert.match(appSource, /Etag-only rebase/);
  assert.match(appSource, /\/status' \+ _workspaceQuery\(\)/);
  assert.match(appSource, /_syncToServer\(1\);/);
  assert.doesNotMatch(appSource, /sync_conflict[\s\S]{0,1200}_loadFromServer\(\{[\s\S]{0,120}lightweightRebase:\s*true/);
  assert.doesNotMatch(appSource, /function _stopStaleFullSyncConflictPending\(\)[\s\S]{0,500}clearTimeout\(window\._serverSyncRetryTimer\)/);
  assert.doesNotMatch(appSource, /sync_conflict[\s\S]{0,180}_reloadCompleteBusinessPartsFromServer\(\[\.\.\.BUSINESS_PAGINATED_KEYS\]/);
  // Second conflict only clears backoff — it must not auto-POST again.
  assert.match(appSource, /window\._serverSyncConflictBackoffUntil = Date\.now\(\) \+ conflictBackoffMs;\s*window\._serverSyncRetryTimer = setTimeout\(\(\) => \{\s*window\._serverSyncRetryTimer = null;\s*window\._serverSyncConflictBackoffUntil = 0;\s*\}, conflictBackoffMs\);/);
  assert.doesNotMatch(dataSource, /sync_conflict[\s\S]{0,250}data:\s*sanitizeUserDataForStorage/);
});

test('phone changes reach desktop fast: fresh status, bounded fetch, pending UI refresh', () => {
  // /status must never be served from the 9s memory cache — stale etags hide
  // phone writes from desktop polls for up to ~13s.
  assert.doesNotMatch(appSource, /status\(\?:/);
  assert.match(appSource, /never serve it stale/);
  // Every request is bounded so one hung POST on mobile data cannot stall the
  // serialized todo chain behind it forever.
  assert.match(appSource, /new AbortController\(\)/);
  assert.match(appSource, /setTimeout\(\(\) => ctrl\.abort\(\), timeoutMs\)/);
  assert.match(appSource, /method === 'GET' \? 15000 : 30000/);
  // Fresh data with a closed UI gate (modal/focus/scroll) renders on a later
  // poll instead of staying stale until the next change.
  assert.match(appSource, /window\._pendingServerUiRefresh = true/);
  assert.match(appSource, /window\._pendingServerUiRefresh && _canAutoRefresh\(\)/);
});

test("today's habits refresh on etag change without clobbering local check-ins", () => {
  assert.match(appSource, /const _LIVE_SMALL_PART_KEYS = \['habits', 'habit_logs'\]/);
  assert.match(appSource, /function _refreshLiveSmallPartsFromServer\(keys\)/);
  assert.match(appSource, /_refreshLiveSmallPartsFromServer\(liveSmallKeys\)/);
  assert.match(appSource, /liveSmallChanged/);
  assert.match(appSource, /_mergeLoadedPartHashes\(safe\)/);
});

test('nested knowledge hashes restore the same folder on phone and laptop', () => {
  assert.match(appSource, /function _parseAppHash\(/);
  assert.match(appSource, /_parseAppHash\(\)\.page/);
  assert.match(appSource, /_invalidateUnfetchedDocumentParts\(/);
  assert.match(appSource, /function _mergeBusinessRow\(/);
  assert.match(appSource, /function _keepLocalBusinessRow\(/);
  assert.match(appSource, /function _pendingBusinessDeltaIds\(/);
  assert.match(appSource, /if \(finance && prevHashes\[id\] && !_pendingBusinessDeltaIds\(key\)\.has\(id\)\) return/);
  assert.match(appSource, /reset \|\| !_tpPartLoaded\(collection\)/);
  assert.match(appSource, /students: \['students'\]/);
  assert.match(appSource, /sessions: \['students', 'sessions'\]/);
  assert.match(appSource, /async function openTopics\([^)]*\) \{\s*try \{ await _ensureDocumentParts\(\['topics', 'key_events'\]\)/);
  assert.match(appSource, /async function openKeyEvents\([^)]*\) \{\s*try \{ await _ensureDocumentParts\(\['topics', 'key_events'\]\)/);
});

test('knowledge items created on another device are merged even when local data looks newer', () => {
  assert.match(appSource, /function _mergeServerLoadedCollectionsIntoLocal\(/);
  assert.match(appSource, /let changed = _mergeServerLoadedCollectionsIntoLocal\(serverData\)/);
  assert.match(appSource, /_KNOWLEDGE_SESSION_REFRESH_KEYS/);
  assert.match(appSource, /_tpSessionFetchedParts/);
  assert.match(appSource, /partsWereFullyLoaded/);
});

test('hydration scopes visible collections and keeps full backfill explicit', () => {
  assert.match(appSource, /async function _reloadCompleteBusinessPartsFromServer\(collections = BUSINESS_PAGINATED_KEYS, \{ reset = true \} = \{\}\)/);
  assert.match(appSource, /async function _reloadCompleteTodosFromServer\(\{ reset = true \} = \{\}\)/);
  assert.doesNotMatch(appSource, /await _reloadCompleteBusinessPartsFromServer\(businessKeys\.length \? businessKeys : \[\.\.\.BUSINESS_PAGINATED_KEYS\], \{ reset: true \}\)/);
  assert.match(appSource, /async function _reloadBusinessFirstPagesFromServer/);
  assert.match(appSource, /Promise\.all\(keys\.slice\(start, start \+ 3\)/);
  assert.match(appSource, /_businessCollectionsNeedingServerHydration\(status/);
  assert.match(appSource, /laggingOnPage = \[\.\.\.new Set\(\[[\s\S]*_businessCollectionsNeedingServerHydration\(status, pageBusinessKeys\)/);
  assert.doesNotMatch(appSource, /return _loadFromServer\(\{ lightweightRebase: true \}\)/);
  assert.match(appSource, /!window\._tpHydratingFromServer && !paging\.loading && _tpBusinessPageStale\(collection, paging, currentEtag\)/);
  assert.match(appSource, /state\.fetchedEtag = payload\.etag/);
  assert.match(appSource, /\['payments', 'transactions', 'dashboard', 'home', 'reports'\]\.includes\(currentPage\)/);
  assert.match(appSource, /async function _tpEnsureFreshClient\(/);
  assert.match(appSource, /await _tpEnsureFreshClient\(\)/);
  assert.match(appSource, /health\?\.client_asset/);
});

test('phones adopt a newer imported server document instead of keeping a partial cache', () => {
  assert.match(appSource, /function _reloadCompleteBusinessPartsFromServer\(/);
  assert.match(appSource, /function _reloadCompleteTodosFromServer\(/);
  assert.match(appSource, /window\._remoteServerDocumentChanged/);
  assert.match(appSource, /keepUnsyncedOnly: true/);
  assert.match(appSource, /adopted newer server document on this device/);
  assert.match(appSource, /unsynced-local-after-remote-replace/);
  assert.match(appSource, /function _localBusinessCollectionsAheadOfServer\(/);
  assert.match(appSource, /function _capDocumentPatch\(/);
  assert.match(appSource, /hydrating pages instead of full overwrite/);
  assert.match(appSource, /window\._avoidFullDocumentSync = true/);
  assert.doesNotMatch(appSource, /kept larger local snapshot; server collections look truncated/);
  assert.match(appSource, /function _businessPagesStaleForServerEtag\(/);
  assert.match(appSource, /function _todoPagesStaleForServerEtag\(/);
  assert.match(appSource, /function _businessPagesStaleForServerEtag[\s\S]{0,350}_partsForPage/);
  assert.match(appSource, /const includeArchived = _todoTabNeedsArchivedPages\(\)/);
  assert.doesNotMatch(appSource, /remoteDocumentChanged && includeKeys && !lightweightRebase[\s\S]{0,160}return _loadFromServerImpl\(\)/);
  assert.match(appSource, /if \(hydratedTodos\) _db\.todos = hydratedTodos/);
  assert.match(appSource, /function _resolveIncomingTodo\(/);
  assert.match(appSource, /!_localCollectionsLagServer\(status\) && !_businessPagesStaleForServerEtag\(status\.etag, status\.part_hashes\)\s*&& !_todoPagesStaleForServerEtag\(status\.etag, status\.todo_key\)/);
  assert.match(appSource, /if \(status\.etag && status\.etag !== knownEtag\) return true/);
  assert.match(appSource, /function _localCollectionsLagServer\(/);
  assert.match(appSource, /function _serverStatusRequiresHydration\(/);
  assert.match(appSource, /_markServerDocumentHydrated\(/);
  assert.match(appSource, /hydratedEtag/);
  assert.match(dataSource, /collections\.todos = countTodos/);
  assert.match(dataSource, /collectionState\(db, workspace\.storageKey, key\)/);
  assert.match(appSource, /function _collectionLooksTruncatedRelativeToLocal\(/);
  assert.match(appSource, /function _tombstoneStripWouldTruncate\(/);
  assert.match(appSource, /Partial document payloads still carry inferred deletes/);
  assert.match(appSource, /conflict-truncated-ignored/);
  assert.match(appSource, /ignored truncated adopt and kept local data/);
  assert.doesNotMatch(appSource, /if \(typeof _hasServerSyncPending === 'function' && _hasServerSyncPending\(\)\) return true;/);
});

test('customer affairs refresh keeps unsynced local rows during partial server load', () => {
  assert.match(appSource, /const localBeforeLoad = !skipLocalSnapshot && _db && typeof _db === 'object' \? _cloneData\(_db\) : null/);
  assert.match(appSource, /laggingOnPage = \[\.\.\.new Set\(\[[\s\S]*_businessCollectionsNeedingServerHydration\(status, pageBusinessKeys\)/);
  assert.match(appSource, /function _collectionSyncDeleteBlocked\(/);
  assert.match(appSource, /function _paginatedCollectionFullyLoaded\(/);
  assert.match(appSource, /reset: false/);
  assert.match(appSource, /if \(window\._tpLoadedParts\) window\._tpLoadedParts\.add\(collection\)/);
  assert.match(appSource, /target\[key\] = _mergeIdList\(target\[key\], serverVal\)/);
  assert.match(appSource, /'guide_categories','guide_items','case_forms','todos'/);
  assert.match(appSource, /localBeforeLoad\?\.case_forms\?\.length/);
  assert.match(appSource, /function _mergeLocalBusinessCollections\(/);
  assert.match(appSource, /function _blockedBusinessIds\(/);
  assert.match(appSource, /Keep tombstones recorded after overlayBase was cloned/);
  assert.match(appSource, /function _pruneTombstonesForPresentItems\(/);
  assert.match(appSource, /resurrectLocal/);
  assert.match(appSource, /while \(!_paginatedCollectionFullyLoaded\(key\) && pages < 100\)/);
  assert.match(appSource, /function _flushInteractiveSessionNoteSave\(/);
  assert.match(appSource, /if \(baselineHash\) return baselineHash !== _isolationItemHash\(row\)/);
  assert.match(appSource, /kept restored local snapshot while manual restore is pending/);
  assert.doesNotMatch(appSource, /if \(!window\._tpLoadedParts\) window\._tpLoadedParts = new Set\(\);\s*window\._tpLoadedParts\.add\(collection\)/);
});

test('sign-in waits for the authoritative etag before sending a document delta', () => {
  assert.match(appSource, /window\._initialServerLoadPending = true/);
  assert.match(appSource, /if \(window\._initialServerLoadPending\) \{[\s\S]{0,100}_markServerSyncPending\('initial-server-load'\)/);
  assert.match(appSource, /const deferAfterFirstPaint = \(task\) => new Promise/);
  assert.match(appSource, /const initialHydrate = deferAfterFirstPaint\(async \(\) => \{/);
  assert.match(appSource, /initialHydrate\.catch\(error => \{[\s\S]{0,300}\}\)\.finally\(\(\) => \{\s*window\._initialServerLoadPending = false;\s*setTimeout\(_startServerSyncLoops, 8000\)/);
});

test('poll never starts a collection reload during active hydration and GETs coalesce', () => {
  assert.match(appSource, /if \(window\._tpHydratingFromServer \|\| window\._tpLoadFromServerInFlight\) return false;/);
  assert.match(appSource, /if \(window\._resumeServerSyncInFlight && !fromResume\) return false;/);
  assert.match(appSource, /_todoActiveTab === 'staff' \|\| _todoActiveTab === 'report' \|\| _todoActiveTab === 'my_report'/);
  assert.match(appSource, /\? await _reloadCompleteTodosFromServer\(\{ reset: true \}\)/);
  assert.match(appSource, /if \(!todoOk\) return false/);
  assert.match(appSource, /window\._tpInFlightGets = window\._tpInFlightGets \|\| new Map\(\)/);
  assert.match(appSource, /return shared\.clone\(\)/);
  assert.match(appSource, /const visible = new Set\(_partsForPage/);
  assert.match(appSource, /!window\._tpSessionFetchedParts\?\.has\(key\)/);
  assert.doesNotMatch(appSource, /if \(includeKeys\.includes\('todos'\)/);
  assert.match(appSource, /const refreshTodoFirstPage = pageParts\.includes\('todos'\)/);
  assert.match(appSource, /_reloadBusinessFirstPagesFromServer\(changedBusinessKeys, \{ reset: true \}\)/);
  assert.match(appSource, /if \(window\._initialServerLoadPending\) return true;/);
  assert.match(appSource, /if \(window\._initialServerLoadPending\) return;/);
  const auth = appSource.slice(appSource.indexOf('async function _authOnSuccess()'), appSource.indexOf('// شغل‌ها'));
  assert.doesNotMatch(auth, /for \(let attempt = 0; attempt < 3; attempt\+\+\)/);
  assert.match(appSource, /const cacheTtl = .*todos\\\/stats/);
});

test('manual backup restore compresses before chunking and retries server confirmation', () => {
  assert.match(appSource, /async function _syncManualRestoreWithRetry\(/);
  assert.match(appSource, /await _syncManualRestoreWithRetry\(\)/);
  assert.match(appSource, /const encodedRequest = await _compressedJsonRequestBody\(latestPayload\)/);
  assert.match(appSource, /if \(encodedSize > 700 \* 1024\)/);
  assert.match(appSource, /directResponse\.status === 413/);
  assert.match(appSource, /title:'در حال ارسال پشتیبان'/);
  assert.match(appSource, /const concurrency = 3/);
  assert.match(appSource, /Promise\.all\(indexes\.map\(sendChunk\)\)/);
  assert.match(appSource, /let successfulResult = null/);
  assert.match(appSource, /return result \|\| successfulResult/);
  assert.match(appSource, /function _backupProgressUpdate\(/);
  assert.match(appSource, /function _backupProgressFinish\(/);
  assert.match(appSource, /\/status' \+ _workspaceQuery\(\)/);
  assert.match(appSource, /if \(status\?\.etag\) window\._serverDataEtag = status\.etag/);
  assert.match(appSource, /window\._avoidFullDocumentSync = false;\s*_forceNextServerSync\(\);/);
  assert.match(appSource, /const manualRestore = !!window\._manualRestoreSyncActive/);
});

test('downloaded backups are gzip compressed while legacy json remains importable', () => {
  assert.match(appSource, /new CompressionStream\('gzip'\)/);
  assert.match(appSource, /\.json\.gz/);
  assert.match(appSource, /async function _readBackupFileText\(/);
  assert.match(appSource, /new DecompressionStream\('gzip'\)/);
  assert.match(appSource, /bytes\[0\] === 0x1f && bytes\[1\] === 0x8b/);
  assert.match(appSource, /input\.accept='\.json,\.gz,\.json\.gz,application\/json,application\/gzip'/);
});

test('server-backed todo id collisions adopt the server copy instead of parking sync', () => {
  assert.match(appSource, /function _adoptServerBackedTodo\(/);
  assert.match(appSource, /adopt the server copy/);
});

test('knowledge files created while impersonating still sync and stay in the current folder', () => {
  assert.match(appSource, /function _hasAdminCrmCopiesInTarget\(/);
  assert.match(appSource, /Matching knowledge folders alone must not freeze sync/);
  assert.match(appSource, /_enqueueDurableBusinessDelta\('instructions', item, 'upsert'\)/);
  assert.match(appSource, /const onlyKnowledge = !!knowledgePatch && knowledgeKeys.length/);
  // _nextId skips tombstoned ids for every collection (instructions included).
  assert.match(appSource, /const tombs = _db\._deletedItems\?\.\[t\]/);
  const extraSource = fs.readFileSync(path.resolve(__dirname, '..', '..', 'app-extra.js'), 'utf8');
  assert.match(extraSource, /if \(!targetId\) return;/);
  assert.doesNotMatch(extraSource, /if \(!targetId\) \{\s*_instrParentId = null;/);
});

test('new registration starts from an empty workspace instead of leftover knowledge folders', () => {
  assert.match(appSource, /function _resetWorkspaceAfterIdentityChange\(/);
  assert.match(appSource, /_resetWorkspaceAfterIdentityChange\(\);\s*const loc = _detectUserLocale\(\);/);
  assert.match(appSource, /_save\(false\);\s*await _authOnSuccess\(\);/);
  assert.doesNotMatch(appSource, /_db\.meta\.timezone = _db\.meta\.timezone \|\| loc\.timezone;[\s\S]{0,180}_save\(\);\s*await _authOnSuccess\(\);/);
  assert.match(appSource, /async signOut\(\) \{[\s\S]*?_resetWorkspaceAfterIdentityChange\(\);/);
});

test('impersonation strips copied admin knowledge folders without freezing sync', () => {
  assert.match(appSource, /function _stripCopiedAdminKnowledgeIfImpersonating\(/);
  assert.match(appSource, /looksAdmin \? \{\} : \{ keys: \['instructions'\] \}/);
  assert.match(appSource, /if \(key === 'instructions' && window\._impersonating\?\.adminIsolationProbe\?\.collections\?\.instructions\)/);
  assert.match(appSource, /Matching knowledge folders alone must not freeze sync/);
  assert.match(appSource, /const strippedKnowledge = loaded \? _stripCopiedAdminKnowledgeIfImpersonating\(\) : 0/);
  assert.match(appSource, /const strippedKnowledge = _stripCopiedAdminKnowledgeIfImpersonating\(\);/);
  assert.match(appSource, /function _cancelScheduledServerPush\(/);
});

test('impersonation treats a partial account document as partial and refetches students', () => {
  assert.match(appSource, /function _resetClientSyncSessionForImpersonation\(/);
  assert.match(appSource, /function _applyImpersonatedServerPayload\(/);
  assert.match(appSource, /function _loadImpersonatedAccountFromServer\(/);
  assert.match(appSource, /if \(payload\.partial\) \{\s*_rememberServerParts\(payload\);\s*_db = _overlayPartialServerData\(base, payload\);/);
  assert.match(appSource, /window\._avoidFullDocumentSync = true;/);
  assert.match(appSource, /if \(!window\._tpSessionFetchedParts\?\.has\(collection\)\) reset = true;/);
  assert.match(appSource, /await _ensureBusinessPartLoaded\('students'\)/);
  assert.match(appSource, /A missing probe is not proof of contamination/);
  assert.doesNotMatch(appSource, /_db = json\.data;\s*_migrate\(_db\);\s*_cacheImpersonatedData\(targetKey, _db\);/);
});

test('goal vision photos survive hydrate instead of being replaced by a photo-less server row', () => {
  const vm = require('node:vm');
  assert.match(appSource, /'goals','goal_achievements','habits','habit_logs'/);
  assert.match(appSource, /function _preserveGoalVisionMedia\(/);
  assert.match(appSource, /function _mergeGoalList\(/);
  assert.match(appSource, /key === 'goals' \? _mergeGoalList\(localKept, remote\)/);
  const cloneFn = appSource.match(/function _cloneData\(data\) \{[\s\S]*?\n\}/);
  const start = appSource.indexOf('function _goalVisionMediaCount(');
  const end = appSource.indexOf('function _mergeLocalPendingChangesIntoOwnerData(');
  assert.ok(cloneFn && start > 0 && end > start);
  const ctx = {};
  vm.runInNewContext(cloneFn[0] + '\n' + appSource.slice(start, end), ctx);
  const local = {
    id: 1,
    created_at: '2026-01-01T00:00:00.000Z',
    vision_assets: [{ id: 'f_1', src: 'data:image/jpeg;base64,abc', file_id: 'f_1' }]
  };
  const remote = { id: 1, created_at: '2026-01-01T00:00:00.000Z', title: 'هدف' };
  ctx._preserveGoalVisionMedia(remote, local);
  assert.equal(remote.vision_assets[0].file_id, 'f_1');
  const cleared = {
    id: 1,
    updated_at: '2026-02-01T00:00:00.000Z',
    vision_assets: []
  };
  ctx._preserveGoalVisionMedia(cleared, local);
  assert.equal(cleared.vision_assets.length, 0);
});

test('resume poll is not blocked by its own in-flight marker', () => {
  const resume = appSource.slice(appSource.indexOf('async function _syncFromServerOnResume()'));
  assert.match(resume.slice(0, 1500), /await _pollServerStatus\(\{ fromResume: true \}\)/);
});

test('status poll catches up every changed part, not only the visible page', () => {
  assert.match(appSource, /async function _tpCatchUpServerChanges\(status\)/);
  assert.match(appSource, /caughtUp = await _tpCatchUpServerChanges\(status\)/);
  assert.match(appSource, /'&changed_since=' \+ Math\.max\(0, Math\.floor\(since\)\)/);
  // Unsynced local finance edits must survive a catch-up merge.
  const merge = appSource.slice(appSource.indexOf('function _tpMergeServerBusinessRows('));
  assert.match(merge.slice(0, 1200), /if \(finance && pending\.has\(id\)\) return;/);
  assert.match(merge.slice(0, 1200), /blocked\.has\(id\)/);
});
