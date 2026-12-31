const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const extraSource = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8');
const sessionsSource = fs.readFileSync(path.join(root, 'app-sessions.js'), 'utf8');
const financeSource = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
const todosSource = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');

test('startup bundle defers sessions/finance/todos page parse', () => {
  assert.match(appSource, /function _tpEnsureChunk\(/);
  assert.match(appSource, /_tpLazyFor\('app-sessions\.js'/);
  assert.match(appSource, /_tpLazyFor\('app-finance\.js'/);
  assert.match(appSource, /_tpLazyFor\('app-todos\.js'/);
  assert.doesNotMatch(appSource, /async function renderSessions\(/);
  assert.doesNotMatch(appSource, /async function renderPayments\(/);
  assert.doesNotMatch(appSource, /function renderTodoList\(/);
  assert.doesNotMatch(appSource, /async function renderCalendar\(/);
  assert.match(sessionsSource, /async function renderSessions\(/);
  assert.match(financeSource, /async function renderPayments\(/);
  assert.match(todosSource, /function renderTodoList\(/);
  assert.match(todosSource, /async function renderCalendar\(/);
});

test('startup bundle defers dashboard/staff/knowledge/tutorial parse', () => {
  assert.match(appSource, /function _tpEnsureExtra\(/);
  assert.match(appSource, /_tpFileUrl\('app-extra\.js'\)/);
  assert.doesNotMatch(appSource, /async function renderDashboard\(/);
  assert.doesNotMatch(appSource, /async function renderStaff\(/);
  assert.doesNotMatch(appSource, /async function renderInstructions\(/);
  assert.doesNotMatch(appSource, /async function renderTutorial\(/);
  assert.doesNotMatch(appSource, /function renderGoals\(/);
  assert.doesNotMatch(appSource, /function renderHabits\(/);
  assert.match(extraSource, /async function renderDashboard\(/);
  assert.match(extraSource, /async function renderStaff\(/);
  assert.match(extraSource, /async function renderInstructions\(/);
  assert.match(extraSource, /async function renderTutorial\(/);
  assert.match(extraSource, /function renderGoals\(/);
  assert.match(extraSource, /function renderHabits\(/);
  assert.match(extraSource, /function _touchGoal\(/);
  assert.match(extraSource, /async function _persistVisionAsset\(/);
  assert.match(extraSource, /_scheduleGoalVisionPersist\(/);
});

test('first-session helpers stay in the core parse path', () => {
  assert.match(appSource, /function richToolbar\(/);
  assert.match(appSource, /function openEvaluation\(/);
  assert.match(appSource, /async function renderSettings\(/);
  assert.match(appSource, /function staffIsPersonnel\(/);
  assert.match(appSource, /function _goalsInit\(/);
  assert.match(appSource, /function _habitsInit\(/);
  assert.match(appSource, /function _ensureDocumentParts\(/);
  assert.match(appSource, /function _todoRenderedListHtml\(/);
  assert.match(appSource, /const deferAfterFirstPaint = \(task\) =>/);
  assert.match(appSource, /const deferAfterFirstPaint = \(task\) => new Promise/);
  assert.match(appSource, /requestIdleCallback\(run, \{ timeout: 4000 \}\)/);
});

test('staff delete records tombstones so sync cannot resurrect people', () => {
  assert.match(appSource, /function _recordStaffAndRelatedDeletions\(/);
  assert.match(appSource, /_recordStaffAndRelatedDeletions\(id\)/);
  assert.match(appSource, /_recordDeletedItems\('staff', ids\)/);
  assert.match(appSource, /_db\.staff=\(_db\.staff\|\|\[\]\)\.filter\(x=>String\(x\.id\)!==String\(id\)\)/);
  assert.match(appSource, /scalars\._deletedItems = data\._deletedItems/);
  assert.match(appSource, /function _mergeDeletedItemMaps\(/);
});

test('staff role rows all include add-item UI like bonus', () => {
  assert.match(extraSource, /function staffRoleRowHtml\(/);
  assert.match(extraSource, /class="role-row staff-items-row"/);
  assert.match(extraSource, /آیتم‌های \$\{escapeHtml\(role\.label\)\}/);
  assert.match(extraSource, /شرح کارهای \$\{escapeHtml\(role\.label\)\}/);
  assert.match(extraSource, /bonus_items: bonusItems\.length \? bonusItems : \[\{ amount: 0, note: '' \}\]/);
  assert.match(extraSource, /container\.insertAdjacentHTML\('beforeend', staffRoleRowHtml\(newRole/);
});

test('staff payment history shows month roles as expandable chips', () => {
  assert.match(extraSource, /function staffPayRolesHtml\(/);
  assert.match(extraSource, /function findStaffMonthlyForPayment\(/);
  assert.match(extraSource, /class="staff-pay-roles"/);
  assert.match(extraSource, /staffPayRolesHtml\(monthRec\.roles, monthRec\.fixed_salary\)/);
  assert.match(extraSource, /staffPayRolesHtml\(m\.roles, m\.fixed_salary\)/);
});

test('staff account modal footer shows live grand total', () => {
  assert.match(extraSource, /id="staff-modal-grand-total"/);
  assert.match(extraSource, /function updateStaffModalGrandTotal\(/);
  assert.match(extraSource, /row\.dataset\.payTotal = String\(total\)/);
  assert.match(extraSource, /oninput="updateStaffModalGrandTotal\(\)"/);
});

test('staff role occurrence count is editable, persisted, and included in totals', () => {
  assert.match(extraSource, /class="form-input role-count"[^>]*oninput="updateRoleRowTotal\(this\)"/);
  assert.match(extraSource, /class="form-input bonus-count"/);
  assert.match(extraSource, /class="form-input work-rate"/);
  assert.match(extraSource, /class="form-input role-count"[^>]*readonly/);
  assert.match(extraSource, /total \+= rate \* n/);
  assert.match(extraSource, /total = unitRate \* countValue/);
  assert.match(extraSource, /count: Math\.max\(0, \+\(row\.querySelector\('\.role-count'\)\?\.value \|\| 0\)\)/);
});

test('customer account tab hosts the case financial table', () => {
  assert.match(financeSource, /_tpPaymentsTab\('families'\)">[^<]*مانده حساب‌ها/);
  assert.doesNotMatch(financeSource, /_tpPaymentsTab\('families'\)">[^<]*حساب مشترک/);
  assert.match(appSource, /function studentAccountOverviewHtml\(/);
  assert.match(financeSource, /studentAccountOverviewHtml\(financeStudents, filtered, \{/);
  assert.match(financeSource, /menuPrefix: 'acct'/);
  assert.match(appSource, /<th>پکیج‌ها<\/th>/);
  assert.match(appSource, /<th[^>]*>مانده حساب<\/th>/);
  assert.match(appSource, /<th>وضعیت<\/th>/);
});

test('knowledge-center creates are confirmed across devices', () => {
  assert.match(appSource, /_save\(true, \{ urgent: true \}\); return _P\(\{ok:true, id\}\)/);
  assert.match(appSource, /function _mergeServerLoadedCollectionsIntoLocal\(/);
  assert.match(appSource, /_KNOWLEDGE_SESSION_REFRESH_KEYS/);
  assert.match(extraSource, /const syncResult = await _syncToServer\(\)/);
  assert.match(extraSource, /!_hasServerSyncPending\(\)/);
  assert.match(extraSource, /function _restoreInstrNavFromHash\(/);
  assert.match(extraSource, /function _instrSameParent\(/);
  assert.match(extraSource, /ذخیره و بین دستگاه‌ها همگام شد/);
});

test('new knowledge notes ignore repeat save clicks until the first save finishes', () => {
  assert.match(extraSource, /function _setInstructionSaveBusy\(/);
  assert.match(extraSource, /window\._instrSaveInProgress/);
  assert.match(extraSource, /در حال ذخیره\.\.\./);
  const addFn = extraSource.slice(
    extraSource.indexOf('async function saveAddInstruction('),
    extraSource.indexOf('function openEditInstruction(')
  );
  assert.match(addFn, /if \(window\._instrSaveInProgress\) return/);
  assert.match(addFn, /_setInstructionSaveBusy\(true\)/);
  assert.match(addFn, /finally \{[\s\S]*_instrSaveInProgress = false/);
});

test('login uses https API origin when the desktop shell is not http', () => {
  assert.match(appSource, /const _PUBLIC_API_ORIGIN = 'https:\/\/teampulse\.ir'/);
  assert.match(appSource, /function _tpApiOrigin\(/);
  assert.match(appSource, /_tpApiOrigin\(\) \+ path/);
  assert.match(appSource, /localhost\|127\\\.0\\\.0\\\.1/);
  assert.match(appSource, /function _apiErrorMessage\(/);
});

test('knowledge notes and folders can attach photos', () => {
  assert.match(appSource, /function _pickInstructionFiles\(/);
  assert.match(appSource, /function _bindInstructionImagePaste\(/);
  assert.match(appSource, /function _captureKnowledgeCamera\(/);
  assert.match(appSource, /navigator\.mediaDevices\.getUserMedia/);
  assert.match(appSource, /attachments: Array\.isArray\(p\.attachments\) \? p\.attachments : \[\]/);
  assert.match(appSource, /_attachKindOpts\(kind\)/);
  assert.match(extraSource, /function _instrAttachSectionHtml\(/);
  assert.doesNotMatch(extraSource, /افزودن عکس/);
  assert.match(extraSource, /عکس گرفتن/);
  assert.match(extraSource, /_captureKnowledgeCamera/);
  assert.match(extraSource, /attachments: pending/);
  assert.match(extraSource, /\$\{_instrAttachSectionHtml\(null\)\}/);
  assert.match(extraSource, /\$\{_instrAttachSectionHtml\(id\)\}/);
});

test('knowledge center can add a first-class file with 10MB cap', () => {
  assert.match(appSource, /const TP_MAX_ATTACHMENT_BYTES = 10 \* 1024 \* 1024/);
  assert.match(appSource, /item\?\.type === 'file'/);
  assert.match(extraSource, /فایل جدید/);
  assert.match(extraSource, /openAddInstruction\(\$\{_instrParentLiteral\(\)\},'file'\)/);
  assert.match(extraSource, /type:'file', icon:'📎', label:'فایل جدید'/);
  assert.match(extraSource, /type === 'file'/);
  assert.match(extraSource, /حداکثر ۱۰ مگابایت/);
  assert.match(extraSource, /عنوان و توضیح لازم نیست/);
  const filesRoute = fs.readFileSync(path.join(__dirname, '../routes/files.js'), 'utf8');
  assert.match(filesRoute, /const MAX_UPLOAD_BYTES = 10 \* 1024 \* 1024/);
  assert.match(filesRoute, /file_too_large/);
  assert.match(filesRoute, /sendStoredFile/);
});
