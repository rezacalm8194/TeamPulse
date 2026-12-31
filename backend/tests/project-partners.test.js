'use strict';
// همکاران پروژه‌ای: سهم و مانده، امتیاز و رتبه‌بندی، تبدیل به پرسنل، همگام‌سازی دو دستگاه و محرمانگی.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const core = require('../../app-allocations');
const { applyDocumentPatch } = require('../utils/documentPatch');
const { mergeAndApplyDeletedItems } = require('../utils/deletedItems');
const plain = value => JSON.parse(JSON.stringify(value));
const app = read('app.js');
const cut = (source, from, to) => {
  const start = source.indexOf(from), end = source.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return source.slice(start, end);
};

const job = (id, more = {}) => ({ id, source: 'todo', ref_id: id, staff_id: 7, status: 'done', done_date: '1405/10/01', date_jalali: '1405/10/01', customer_id: null, package_id: null, ...more });

test('ledger: only finished jobs are owed, salary is not a settlement, a sale and its task count once', () => {
  const jobs = [
    job('a', { share: 300 }), job('b', { share: 200, status: 'open' }), job('c'), job('x', { share: 999, void: true }), job('t', { share: 50, template: true }), job('other', { staff_id: 8, share: 70 }),
    job('sale', { source: 'package', ref_id: 40, package_id: 40, share: 500 }), job('task', { package_id: 40 }),
  ];
  const rows = core.partnerActiveJobs(jobs, '7');
  assert.deepEqual(rows.map(row => row.id).sort(), ['a', 'b', 'c', 'task']);
  assert.equal(rows.find(row => row.id === 'task').share, 500, 'سهم فروش روی همان کار می‌نشیند');
  const payments = [{ id: 1, staff_id: 7, purpose: 'partner', amount: 350 }, { id: 2, staff_id: 7, amount: 9000 }, { id: 3, staff_id: 8, purpose: 'partner', amount: 5 }];
  assert.deepEqual(core.partnerLedger(rows, payments, 7), { earned: 800, paid: 350, balance: 450, pending: 200, missing: 1 });
  const state = core.partnerSettlement(rows, payments, 7);
  assert.deepEqual(['a', 'task', 'c', 'b'].map(id => state.get(id)), ['paid', 'partial', 'unset', 'open']);
  // اگر هر دو سهم داشته باشند هم فقط سهم کار حساب می‌شود
  assert.equal(core.partnerLedger(core.partnerActiveJobs([jobs[6], { ...jobs[7], share: 120 }], 7), [], 7).earned, 120);
});

test('share suggestion follows the agreement and a multi-line sale keeps its exact total', () => {
  assert.deepEqual(core.partnerShareSuggestion({ settle_type: 'percent', settle_value: 30 }, 1999999), { type: 'percent', value: 30, base: 1999999, amount: 600000 });
  assert.equal(core.partnerShareSuggestion({ settle_type: 'percent', settle_value: 30 }, 0).amount, null, 'بدون مبلغ فروش عددی حدس زده نمی‌شود');
  assert.equal(core.partnerShareSuggestion({ settle_type: 'fixed', settle_value: 250000 }, 0).amount, 250000);
  assert.equal(core.partnerShareSuggestion({ settle_type: 'manual', settle_value: 5 }, 100), null);
  assert.deepEqual(core.splitPartnerShare(100, [1, 1, 1]), [33, 33, 34]);
  assert.deepEqual(core.splitPartnerShare(100, [0, 0]), [50, 50]);
});

test('score, on-time rate and returning customers come from real rows', () => {
  const rows = [
    job('a', { customer_id: 1, on_time: true, ratings: { quality: 5, precision: 4, speed: 5, satisfaction: 5 } }),
    job('b', { customer_id: 1, done_date: '1405/10/09', on_time: false, ratings: { quality: 3 } }),
    job('c', { customer_id: 2, on_time: null, package_id: 9 }), job('d', { customer_id: 3 }), job('e', { status: 'open', customer_id: 4 }),
  ];
  const score = core.partnerScore(rows);
  assert.deepEqual([score.quality, score.precision, score.speed, score.satisfaction, score.count], [4, 4, 5, 5, 2]);
  assert.equal(score.overall, 4.5);
  assert.equal(core.partnerScore([]).overall, null);
  const stats = core.partnerStats(rows, [{ id: 9, customer_id: 2, date: '1405/10/02' }, { id: 10, customer_id: 3, date: '1405/11/01' }, { id: 11, customer_id: 99, date: '1405/11/01' }]);
  assert.deepEqual([stats.done, stats.timed, stats.onTimeRate, stats.customers, stats.returned], [4, 2, 0.5, 3, 2], 'فروش وصل به همان کار، «بازگشت» نیست');
});

test('ranking: each sort key, unrated last, ties by number of reviews', () => {
  const row = (name, overall, more = {}) => ({ name, score: { overall, satisfaction: more.sat ?? overall, count: more.count || 1 }, stats: { onTimeRate: more.time ?? null, done: 1 }, ledger: { balance: more.balance || 0 }, openToday: more.open || 0 });
  const rows = [row('الف', 4.2, { sat: 5, open: 3, balance: 10 }), row('ب', 4.8, { sat: 4, time: 0.5, open: 1, balance: 90 }), row('پ', null, { time: 1, count: 0 }), row('ت', 4.8, { sat: 4.5, count: 9, time: 0.9, open: 2 })];
  const order = sort => core.rankPartners(rows, sort).map(item => item.name).join('');
  assert.equal(order('score'), 'تبالفپ');
  assert.equal(order('satisfaction'), 'الفتبپ');
  assert.equal(order('punctual'), 'پتبالف');
  assert.equal(order('free'), 'پبتالف');
  assert.equal(order('balance'), 'بالفتپ');
});

test('task states: waiting for approval is not done, late is late, a repeat template is not a job', () => {
  const todo = { id: 5, assignee_id: 7, title: 'شینیون', student_id: 3, date_jalali: '1405/10/05', done: true, status: 'completed' };
  assert.deepEqual([core.partnerJobFromTodo(todo, { doneDate: '1405/10/05' }).on_time, core.partnerJobFromTodo(todo, { doneDate: '1405/10/06' }).on_time], [true, false]);
  assert.equal(core.partnerJobFromTodo({ ...todo, status: 'pending_approval' }).status, 'open');
  assert.equal(core.partnerJobFromTodo({ ...todo, status: 'late_completed' }, { doneDate: '1405/10/05' }).on_time, false);
  assert.equal(core.partnerJobFromTodo({ ...todo, done: false, status: 'pending', repeat: 'weekly' }).template, true);
  assert.equal(core.partnerJobFromTodo({ ...todo, repeat: 'none', _snapshot: true }).template, false);
});

test('two devices: a share here and a review there both survive, in any order, on both sync paths', () => {
  const base = { ...job('pj-t-5'), created_at: '2027-01-01T00:00:00Z', work_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z' };
  const share = { ...base, share: 700, share_at: '2027-01-02T00:00:00Z', updated_at: '2027-01-02T00:00:00Z' };
  const review = { ...base, ratings: { quality: 5 }, review_note: 'عالی', review_at: '2027-01-03T00:00:00Z', updated_at: '2027-01-03T00:00:00Z' };
  for (const [first, second] of [[share, review], [review, share]]) {
    const merged = core.mergePartnerJob(first, second);
    assert.deepEqual([merged.share, merged.ratings.quality, merged.review_note, merged.updated_at], [700, 5, 'عالی', '2027-01-03T00:00:00Z']);
    const patched = applyDocumentPatch({ partner_jobs: [first] }, { collections: { partner_jobs: { upsert: [second], delete: [] } } }).partner_jobs[0];
    assert.deepEqual(patched, merged);
    const full = mergeAndApplyDeletedItems({ partner_jobs: [first] }, { partner_jobs: [second] }).partner_jobs[0];
    assert.deepEqual(full, merged);
  }
  // سهمی که بعداً پاک شده، از نسخه قدیمی برنمی‌گردد
  assert.equal(core.mergePartnerJob({ ...share, share: null, share_at: '2027-01-05T00:00:00Z' }, share).share, null);
});

test('sync: an unloaded or empty list deletes nothing, a named delete does, and backups count the rows', () => {
  const previous = { partner_jobs: Array.from({ length: 12 }, (_, i) => job('j' + i)) };
  assert.equal(mergeAndApplyDeletedItems(plain(previous), { partner_jobs: [] }).partner_jobs.length, 12);
  const gone = mergeAndApplyDeletedItems(plain(previous), { partner_jobs: previous.partner_jobs.slice(1), _deletedItems: { partner_jobs: { j0: '2027-01-01T00:00:00Z' } } });
  assert.equal(gone.partner_jobs.length, 11);
  assert.match(cut(read('backend/utils/userBackup.js'), 'const DATA_ARRAY_KEYS', '];'), /'partner_jobs'/);
  assert.match(app, /_STAFF_TOMBSTONE_RELATIONS = \[[^\]]*'partner_jobs'\]/);
  assert.match(cut(app, 'const _SYNC_ID_COLLECTION_KEYS', ']);'), /'partner_jobs'/);
  assert.match(cut(app, 'function _mergeLocalPendingChangesIntoOwnerData', 'const merged = ownerData'), /'partner_jobs'/);
  assert.match(cut(app, 'manual: async ()=>{', 'const now = new Date()'), /_ensureOptionalPart\('partner_jobs'\)/, 'فایل پشتیبان باید سابقه همکار را داشته باشد');
  // «انتقال انتخابی» پرداخت‌ها را نمی‌آورد؛ سهمِ بدون پرداخت، بدهی ساختگی می‌شد
  assert.match(cut(read('app-finance.js'), 'const SBI_NOT_MOVED', '};'), /partner_jobs/);
});

test('a stale device never pushes a job back, so two devices do not fight', () => {
  const todo = { id: 5, assignee_id: 7, title: 'کار', date_jalali: '1405/10/05', done: true, status: 'completed' };
  const done = core.partnerSyncRow(null, core.partnerJobFromTodo(todo), '2027-01-05T00:00:00Z');
  assert.equal(core.partnerSyncRow(done, core.partnerJobFromTodo({ ...todo, done: false, status: 'pending' }), '2027-01-01T00:00:00Z'), null);
  assert.equal(core.partnerSyncRow(done, core.partnerJobFromTodo(todo), '2027-02-01T00:00:00Z'), null, 'بدون تغییر، نوشتنی نیست');
  assert.equal(core.partnerSyncRow(done, core.partnerJobFromTodo({ ...todo, done: false, status: 'pending' }), '2027-01-06T00:00:00Z').status, 'open');
  const removed = core.partnerSyncRow({ ...done, share: 10 }, null, null, '2027-01-07T00:00:00Z');
  assert.deepEqual([removed.void, removed.share], [true, 10]);
});

// ── کد خود برنامه با داده ساختگی ──
function client(db, { guest = false, permissions = [] } = {}) {
  let id = 1000;
  const context = vm.createContext({
    ...core, console, setTimeout, Event: class {}, document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null }, window: { _tpLoadedParts: null },
    _db: { staff: [], todos: [], packages: [], students: [], partner_jobs: [], staff_payments: [], staff_reminders: [], expenses: [], package_types: [], _deletedItems: {}, ...db },
    _isTeamGuest: () => guest, _teamPerm: key => !guest || permissions.includes(key), _tpPartLoaded: () => true, _ensureOptionalPart: async () => true,
    _save() {}, _enqueueDurableBusinessDeltas(collection, rows) { context.sent.push(...rows.map(row => [collection, row.id])); }, _enqueueDurableBusinessDelta() {}, sent: [],
    _jalaliFromInstant: value => (value ? [1405, 10, Number(String(value).slice(8, 10))] : null), _formatJalali: (y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`,
    _jalaliParse: text => text.split('/').map(Number), _addMonths: (y, m, d, n) => [y + Math.floor((m - 1 + n) / 12), (m - 1 + n) % 12 + 1, d], _todayJalali: () => [1405, 10, 10], _todayJalaliStr: () => '1405/10/10',
    _jalaliKey: core.financeDateKey, _jalaliToday: () => 14051010, _todoScheduledDate: t => t.scheduled_date || t.date_jalali, _todoStaffName: s => [s.name, s.lname].filter(Boolean).join(' '),
    _packageQuantity: p => p.quantity || 1, _packageTypeDisplayFields: () => ({ type_label: 'میکاپ' }), _moneyCurrency: v => v || 'تومان', _mainCurrency: () => 'تومان', _curLabel: () => 'تومان',
    _todoAwaitingReview: () => false, fa: value => String(value).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]), fmt: String, showToast() {}, escapeHtml: String, _tpPhoneCanonical: v => v || '',
    _stampStaffEdit: row => { row.updated_at = '2027-01-09T00:00:00Z'; return row; }, _staffRolePayTotal: () => 0, _nextId: () => (id += 1), _P: value => Promise.resolve(value), _recordDeletedItems() {},
  });
  vm.runInContext(`${cut(app, '// ── همکار پروژه‌ای ──', 'function purchaseStaffOptionsHtml(')}
    ${cut(app, 'function _syncStaffPaymentExpense', 'const CHEQUE_BANK_STATUS')}
    var staffApi = { ${cut(app, '    savePartner: (p)=>{', '    // End / resume cooperation.')} };
    var payApi = { ${cut(cut(app, '  staffPayments: {', '  staffReminders: {'), 'add: (p)=>{', '    delete: (id)=>{')} };`, context);
  return context;
}
const sara = { id: 7, name: 'سارا', lname: 'احمدی', person_type: 'partner', settle_type: 'fixed', settle_value: 100 };

test('the pick list shows «⭐ امتیاز · کار باز امروز» for partners only, best first, and hides the score from others', () => {
  const db = {
    staff: [{ id: 8, name: 'مینا', person_type: 'partner' }, sara, { id: 9, name: 'رها' }],
    partner_jobs: [job('a', { ratings: { quality: 5, precision: 5, speed: 5, satisfaction: 4 } })],
    todos: [{ id: 1, assignee_id: 7, date_jalali: '1405/10/10' }, { id: 2, assignee_id: 7, date_jalali: '1405/10/20' }, { id: 3, assignee_id: 7, date_jalali: '1405/10/10', done: true, status: 'completed' }],
  };
  const c = client(db);
  assert.equal(c._staffOptionText(sara), 'سارا احمدی — ⭐ ۴.۸ · ۱ کار باز امروز');
  assert.equal(c._staffOptionText(db.staff[2]), 'رها');
  assert.deepEqual(c._staffRowsForPick(c._db.staff).map(s => s.id), [9, 7, 8]);
  assert.equal(client(db, { guest: true })._staffOptionText(sara), 'سارا احمدی — ۱ کار باز امروز');
});

test('history: work done before conversion, by the partner’s own phone, or deleted later is kept without inventing debt', async () => {
  const c = client({
    staff: [sara], students: [{ id: 3, name: 'نگار' }],
    todos: [{ id: 1, assignee_id: 7, title: 'شینیون', student_id: 3, date_jalali: '1405/10/05', done: true, status: 'completed', done_at: '2027-01-05T00:00:00Z', updated_at: '2027-01-05T00:00:00Z' },
      { id: 2, assignee_id: 7, title: 'باز', date_jalali: '1405/10/10', updated_at: '2027-01-05T00:00:00Z' }, { id: 4, assignee_id: 9, done: true, status: 'completed' }],
    packages: [{ id: 40, staff_id: 7, student_id: 3, total_amount: 900, start_date: '1405/09/01', created_at: '2027-01-01T00:00:00Z' }],
  });
  assert.equal(c._partnerReconcile(), true);
  assert.deepEqual(plain(c._db.partner_jobs.map(row => [row.id, row.customer_name, row.status, row.on_time, row.share ?? null])), [['pj-t-1', 'نگار', 'done', true, null], ['pj-p-40', 'نگار', 'done', null, null]]);
  assert.equal(c._partnerReconcile(), false, 'بار دوم چیزی برای فرستادن نیست');
  // کار انجام‌شده پاک شد: سابقه می‌ماند. فروش پاک شد: سهمش هم کنار می‌رود.
  c._db.todos = c._db.todos.slice(1);
  c._db._deletedItems = { todos: { 1: 'x' }, packages: { 40: 'x' } };
  c._db.packages = [];
  c._partnerReconcile();
  assert.deepEqual(plain(c._db.partner_jobs.map(row => [row.id, !!row.void])), [['pj-t-1', false], ['pj-p-40', true]]);
});

test('a repeated job hands its share to each finished turn; un-ticking takes that turn back', async () => {
  const c = client({ staff: [sara] });
  const template = { id: 1, assignee_id: 7, title: 'هفتگی', repeat: 'weekly', date_jalali: '1405/10/05', updated_at: '2027-01-04T00:00:00Z' };
  await c._partnerSaveTodos([template], { amount: 250, auto: false });
  const turn = { ...template, id: 2, recurrence_parent_id: 1, repeat: 'none', _snapshot: true, done: true, status: 'completed', done_at: '2027-01-05T00:00:00Z', updated_at: '2027-01-05T00:00:00Z' };
  await c._partnerSaveTodos([turn]);
  const balance = () => core.partnerLedger(core.partnerActiveJobs(c._db.partner_jobs, 7), [], 7);
  assert.deepEqual([balance().earned, balance().pending], [250, 0]);
  await c._partnerAfterTodoReopen(null, 2);
  assert.equal(balance().earned, 0);
});

test('conversion keeps every record, pauses the salary reminder and brings it back in the future', async () => {
  const c = client({
    staff: [{ id: 9, name: 'رها', person_type: 'personnel', work_mode: 'remote', salary: 500, roles: [{ role_id: 1 }] }, sara, { id: 20, name: 'موجر', person_type: 'member' }],
    staff_reminders: [{ id: 1, staff_id: 9, due_date_jalali: '1405/08/01', repeat_months: 1, done: false }], staff_payments: [{ id: 1, staff_id: 7, purpose: 'partner', amount: 40 }], partner_jobs: [job('a', { share: 100 })],
  });
  const before = plain([c._db.staff_payments, c._db.partner_jobs]);
  assert.deepEqual(plain((await c.staffApi.convert({ ids: ['9'], to: 'partner' })).changed), [9]);
  let raha = c._db.staff.find(s => s.id === 9);
  assert.deepEqual([raha.person_type, raha.work_mode, raha.salary, raha.roles.length], ['partner', 'project', 500, 1]);
  assert.deepEqual([c._db.staff_reminders.length, c._db.staff_reminders[0].done, c._db.staff_reminders[0].paused_by_partner], [1, true, true]);
  // گروهی، همراه کسی که همکار نیست
  assert.deepEqual(plain((await c.staffApi.convert({ ids: ['9', '7', '20'], to: 'personnel' })).changed), [9, 7, 20]);
  raha = c._db.staff.find(s => s.id === 9);
  assert.deepEqual([raha.person_type, raha.work_mode, raha.type_history.length], ['personnel', 'remote', 2]);
  assert.deepEqual([c._db.staff_reminders[0].done, c._db.staff_reminders[0].due_date_jalali], [false, '1405/11/01']);
  assert.deepEqual(plain([c._db.staff_payments, c._db.partner_jobs]), before);
  assert.equal(core.convertStaffRow({ id: 1 }, 'member'), null);
  // حقوق تازه، یادآوری ماه بعد می‌سازد
  await c.staffApi.convert({ ids: ['7'], to: 'partner' });
  await c.staffApi.convert({ ids: ['7'], to: 'personnel', salary: 900, work_mode: 'onsite' });
  assert.deepEqual(plain(c._db.staff_reminders.filter(r => r.staff_id === 7).map(r => [r.due_date_jalali, r.amount])), [['1405/11/10', 900]]);
});

test('a settlement makes exactly one expense on the chosen account, and editing it changes the same one', async () => {
  const c = client({ staff: [sara] });
  const { id } = await c.payApi.add({ staff_id: 7, purpose: 'partner', amount: 300, date: '1405/10/10', account_id: 5, tracking: '123', note: 'دی' });
  const pay = c._db.staff_payments[0];
  assert.deepEqual([pay.purpose, pay.alloc_type, pay.tracking], ['partner', 'other', '123'], 'other یعنی از حقوق ماه بعد از تبدیل کم نمی‌شود');
  await c.payApi.update({ id, amount: 350, tracking: '456' });
  assert.deepEqual(plain(c._db.expenses.map(e => [e.amount, e.account_id, e.source, e.staff_payment_id, e.description])), [[350, 5, 'staff_payment', id, 'تسویه با همکار — سارا احمدی · دی · پیگیری 456']]);
  assert.equal(core.partnerLedger([], c._db.staff_payments, 7).paid, 350);
});

test('partners are left out of salaries but can be given tasks', () => {
  assert.match(app, /const expectedMonthly=s\.person_type==='partner'\?0:/);
  assert.match(app, /&&s\.person_type!=='partner'\)\.reduce\(\(a,s\)=>a\+\(s\.salary\|\|0\),0\)/);
  assert.match(read('app-finance.js'), /staffIsPersonnel\(s\) && s\.person_type !== 'partner'\)/);
  for (const file of ['app.js', 'app-extra.js']) {
    const fn = vm.runInNewContext(`(${read(file).match(/function staffIsPersonnel\(s\) \{[\s\S]*?\n\}/)[0]})`);
    assert.deepEqual([fn({}), fn({ person_type: 'partner' }), fn({ person_type: 'member' })], [true, true, false]);
  }
});

test('the new file is served, cached offline and compressed', () => {
  const { isAllowedStaticPath } = require('../utils/staticServing');
  assert.equal(isAllowedStaticPath('/app-partners.js'), true);
  assert.match(read('sw.js'), /url\.pathname === '\/app-partners\.js'/);
  assert.match(read('scripts/precompress-assets.js'), /'app-partners\.js'/);
  assert.match(app, /TP_OFFLINE_CHUNKS = \[[^\]]*'app-partners\.js'/);
  const css = cut(read('app.css'), '/* ── همکاران پروژه‌ای (app-partners.js) ── */', '@media (max-width: 768px)');
  assert.doesNotMatch(css, /(?:padding|margin|border)-(?:left|right)|(?:^|[^-])(?:left|right):|text-align: (?:left|right)/);
});

test('real server: the partner never receives own score, note, agreement or rows; staff managers see others only', async t => {
  const SECRET = 'project-partners-secret-project-partners';
  process.env.JWT_SECRET = SECRET;
  const Database = require('better-sqlite3');
  const { sign } = require('../utils/jwt');
  const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
  const { ensureDocumentStoreSchema, writeWorkspaceDocument, loadWorkspaceDocument } = require('../utils/documentStore');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-partners-'));
  const file = path.join(dir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner', is_active INTEGER DEFAULT 1,
    token_version INTEGER DEFAULT 0, business_name TEXT, business_type TEXT, plan TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  require('../utils/accountTrash').ensureAccountTrashSchema(db);
  ensureTeamAccessSchema(db);
  ensureDocumentStoreSchema(db);
  const members = [['sara', '7', ['todo_view_assigned', 'todo_create_others']], ['lead', '8', ['staff']], ['viewer', '9', ['todo_manage_staff']]];
  db.prepare("INSERT INTO accounts (id,email,password,name) VALUES ('owner','owner@example.test','x','مدیر')").run();
  for (const [id, staffId, perms] of members) {
    db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, `${id}@example.test`, 'x', id);
    // staff_id خالی: ردیف خود شخص فقط از ایمیل شناخته می‌شود
    db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
      VALUES ('owner','default',?,?,?,'active',?)`).run(`${id}@example.test`, id === 'lead' ? '' : staffId, 'inv-' + id, JSON.stringify(perms));
  }
  const key = workspaceStorageKey('owner', 'default');
  const secret = { partner_note: 'محرمانه', settle_type: 'percent', settle_value: 30 };
  writeWorkspaceDocument(db, key, {
    team_members: members.map(([id, , permissions]) => ({ id: 'inv-' + id, email: `${id}@example.test`, permissions })),
    staff: members.map(([id, staffId]) => ({ id: Number(staffId), name: id, email: `${id}@example.test`, person_type: 'partner', ...secret })),
    partner_jobs: [job('pj-t-1', { staff_id: 7, share: 100, share_at: '2027-01-01T00:00:00Z' }), job('pj-t-2', { staff_id: 8, share: 200, share_at: '2027-01-01T00:00:00Z' })],
    todos: [], students: [],
  }, { replaceAll: true });
  db.close();
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(root, 'backend'), stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), JWT_SECRET: SECRET, DB_PATH: file, DB_SNAPSHOT_DISABLED: '1', STORAGE_ROOT: path.join(dir, 'storage'), LOG_DIR: path.join(dir, 'logs') } });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => child.exitCode == null ? child.once('exit', resolve) : resolve());
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const url = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(url + '/api/health').then(res => res.ok, () => false);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready);
  const call = async (user, method, route, body) => {
    const res = await fetch(`${url}/api/data/owner${route}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${sign({ id: user })}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json() };
  };
  const stored = () => { const own = new Database(file, { readonly: true }); try { return loadWorkspaceDocument(own, key); } finally { own.close(); } };
  for (const route of ['', '?include=staff,partner_jobs', '?include=partner_jobs']) {
    const seen = async user => (await call(user, 'GET', route)).body.data;
    const ids = data => (data.partner_jobs || []).map(row => row.id);
    assert.deepEqual(ids(await seen('owner')), ['pj-t-1', 'pj-t-2'], route);
    assert.deepEqual(ids(await seen('sara')), [], route);
    assert.deepEqual(ids(await seen('viewer')), [], route);
    assert.deepEqual(ids(await seen('lead')), ['pj-t-1'], route);
    assert.doesNotMatch(JSON.stringify([await seen('sara'), await seen('viewer')]), /محرمانه|settle_/, route);
    const lead = await seen('lead');
    assert.deepEqual(lead.staff.filter(row => row.partner_note).map(row => row.id).sort(), [7, 9], route);
  }
  const write = (user, ...rows) => call(user, 'POST', '/delta', { base_etag: stored().etag, collections: { partner_jobs: { upsert: rows, delete: ['pj-t-1'] } }, scalars: { _deletedItems: { partner_jobs: { 'pj-t-1': '2027-01-01T00:00:00Z' } } } });
  const at = '2027-02-01T00:00:00Z';
  await write('sara', job('pj-t-1', { share: 9999, share_at: at, updated_at: at }));
  await write('lead', job('pj-t-1', { staff_id: 7, ratings: { quality: 4 }, review_at: at, updated_at: at }), job('pj-t-2', { staff_id: 8, share: 9999, share_at: at, updated_at: at }), job('pj-t-3', { staff_id: 8, share: 5, share_at: at, updated_at: at }));
  const rows = Object.fromEntries(stored().data.partner_jobs.map(row => [row.id, row]));
  assert.deepEqual(Object.keys(rows).sort(), ['pj-t-1', 'pj-t-2'], 'هم‌تیمی حذف نمی‌کند و برای خودش ردیف نمی‌سازد');
  assert.deepEqual([rows['pj-t-1'].share, rows['pj-t-1'].ratings.quality, rows['pj-t-2'].share], [100, 4, 200]);
});

test('a return lowers the partner share in proportion, and cancelling it brings the share back', async () => {
  const at = n => `2027-01-0${n}T00:00:00Z`;
  const sale = { id: 40, staff_id: 7, student_id: 3, quantity: 4, total_amount: 1000, start_date: '1405/10/01', created_at: at(1), updated_at: at(1) };
  const c = client({ staff: [sara], packages: [sale], sale_returns: [] });
  c._curShort = () => 'ت';
  await c._partnerSavePackages([40], { amount: 300, auto: true, type: 'percent', value: 30 });
  const row = id => c._db.partner_jobs.find(item => item.id === 'pj-p-' + id);
  const earned = () => core.partnerLedger(core.partnerActiveJobs(c._db.partner_jobs, 7), [], 7).earned;
  const back = { id: 'sr1', package_id: 40, amount: 250, quantity: 1 };
  Object.assign(sale, { total_amount: 750, updated_at: at(2) }); c._db.sale_returns.push(back);
  assert.match(await c._partnerAfterReturn(40), /225/);
  assert.equal(row(40).share, 225);
  assert.equal(c._partnerReconcile(), false, 'اجرای دوباره چیزی کم نمی‌کند');
  // مرجوعی دوم، و لغو هر دو
  const second = { id: 'sr2', package_id: 40, amount: 250 };
  sale.total_amount = 500; c._db.sale_returns.push(second); c._partnerReconcile();
  assert.equal(row(40).share, 150);
  sale.total_amount = 1000; back.cancelled_at = second.cancelled_at = at(3); c._partnerReconcile();
  assert.equal(row(40).share, 300);
  // سهمی که مدیر بعد از مرجوعی دستی می‌گذارد همان می‌ماند.
  sale.total_amount = 750; c._db.sale_returns.push({ id: 'sr3', package_id: 40, amount: 250 }); c._partnerReconcile();
  c._storePartnerJobs([c._partnerWithShare(row(40), { amount: 280, auto: false })]); c._partnerReconcile();
  assert.equal(row(40).share, 280);
  // مرجوعی کامل: سهم صفر. لغو آن با شماره تازه: همان سهم.
  c._db.packages = []; c._db._deletedItems = { packages: { 40: at(4) } }; c._partnerReconcile();
  assert.equal(earned(), 0);
  c._db.packages = [{ ...sale, id: 41, restored_from: 40, updated_at: at(9) }];
  c._db.sale_returns.forEach(item => { item.package_id = 41; });
  c._partnerReconcile();
  assert.deepEqual([row(41).share, row(41).void, earned()], [280, false, 280]);
});

test('an invoice line return lowers only the share of that product', () => {
  const packages = [{ id: 1, invoice_id: 'v', type_id: 5, total_amount: 600 }, { id: 2, invoice_id: 'v', type_id: 6, total_amount: 400 }, { id: 3, invoice_id: 'v', type_id: 5, sale_return: true, total_amount: -300 }];
  const jobs = [1, 2].map(id => job('pj-p-' + id, { source: 'package', ref_id: id, package_id: id, share: 100 }));
  assert.deepEqual(core.partnerSharesAfterReturns(jobs, packages, []).map(row => [row.id, row.share, row.share_set]), [['pj-p-1', 50, 100]]);
  const cut = core.partnerSharesAfterReturns(jobs, packages, [])[0];
  assert.equal(core.partnerSharesAfterReturns([cut], packages, []).length, 0);
  assert.equal(core.partnerSharesAfterReturns([cut], packages.slice(0, 2), [])[0].share, 100);
  // دو دستگاه: ردیفِ کم‌شده برنده است چون زمان سهمش تازه‌تر است.
  assert.equal(core.mergePartnerJob({ ...jobs[0], share_at: '2026-01-01T00:00:00Z' }, cut).share, 50);
});
