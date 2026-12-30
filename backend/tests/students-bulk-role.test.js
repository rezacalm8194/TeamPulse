// تغییر نقش گروهی و انتقال به پرسنل در «پرونده‌ها»
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const css = read('app.css');
const fn = name => {
  const m = new RegExp(`^(?:async )?function ${name}\\(`, 'm').exec(app);
  assert.ok(m, name);
  return app.slice(m.index, app.indexOf('\n}\n', m.index) + 3);
};
const plain = v => JSON.parse(JSON.stringify(v));
const START = app.indexOf('let _stuBulkRoleMode = false;');
const BLOCK = app.slice(START, app.indexOf('function openStudentsToolsSheet() {', START));

function load(db, overrides = {}) {
  const log = { queue: [], saves: [], confirms: [], alerts: [], toasts: [], dialogs: [], actions: [], renders: 0 };
  let seq = 500;
  const ctx = vm.createContext({
    console, window: { _activeDBKey: 'a' }, _db: { students: [], staff: [], _nextId: {}, ...db }, allStudents: [],
    currentPage: 'students', _studentsTab: 'students', _sbUser: { id: 1 },
    document: { querySelectorAll: () => [], getElementById: () => null },
    fa: String, escapeHtml: String, _invoiceText: f => f,
    enDigits: v => String(v).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),
    _teamAccessSession: () => null, _moduleEnabled: () => true,
    _nextId: () => seq++, _todayJalali: () => [1405, 10, 6], _formatJalali: (y, m, d) => [y, m, d].map(n => String(n).padStart(2, '0')).join('/'),
    _cloneData: plain, _tpLocalEditTime: v => v, _invalidateStudentRelIndex: () => {},
    _enqueueDurableBusinessDeltas: (c, rows, op = 'upsert') => log.queue.push([c, op, plain(rows)]),
    _save: (...args) => log.saves.push(plain(args)),
    tpConfirm: async m => { log.confirms.push(m); return true; },
    tpAlert: async m => { log.alerts.push(m); },
    _tpDialog: async d => { log.dialogs.push(d); log.alerts.push(d.message); return 'ok'; },
    _tpShowActionToast: (m, label, fn, ms) => log.actions.push({ m, label, fn, ms }),
    renderPage: async () => {},
    showToast: m => log.toasts.push(m),
    currentStudentAccountSearch: () => '', renderStudents: async () => { log.renders++; }, _paintStudentsUi: async () => {},
    _ensureCompleteBusinessParts: async () => {}, _ensureDocumentParts: async () => true,
    _businessPartCompleteAndFresh: () => true, _tpPartLoaded: () => true, _paginatedCollectionFullyLoaded: () => true,
    ...overrides,
  });
  const unstamped = app.match(/^const _STUDENT_UNSTAMPED_FIELDS = .*$/m)[0];
  vm.runInContext([unstamped, ...['_partyRoles', '_isWalkInStudent', '_recordDeletedItems', '_idAllocator', '_importCleanName', '_tpPhoneCanonicalOne', '_tpPhoneCanonical', '_studentBeforeEdit', '_stampStudentEdit'].map(fn), BLOCK].join('\n'), ctx);
  ctx.window.api = { students: { getAll: async () => ctx._db.students } };
  ctx.pick = (...ids) => { vm.runInContext(`_stuBulkRoleMode = true; _stuBulkRoleDb = 'a'; _stuBulkRoleIds.clear(); ${JSON.stringify(ids)}.forEach(x => _stuBulkRoleIds.add(String(x)))`, ctx); };
  ctx.get = code => plain(vm.runInContext(code, ctx));
  return { ctx, log };
}
const person = (id, name, extra = {}) => ({ id, name, lname: '', phone: '', is_client: true, is_supplier: false, updated_at: 'old', ...extra });

test('customer / supplier / both: flags and updated_at change for the picked rows only, in one save', async () => {
  for (const [action, client, supplier] of [['client', true, false], ['supplier', false, true], ['both', true, true]]) {
    const { ctx, log } = load({ students: [person(1, 'الف', { is_supplier: true, supplier_archived: true }), person(2, 'ب'), person(3, 'ج')] });
    ctx.pick(1, 2);
    await ctx.applyStudentsBulkRole(action);
    const [a, b, c] = ctx._db.students;
    for (const s of [a, b]) {
      assert.deepEqual([s.is_client, s.is_supplier], [client, supplier], action);
      assert.notEqual(s.updated_at, 'old');
    }
    assert.equal(!!a.supplier_archived, !supplier, 'a new supplier must be visible in the supplier list');
    assert.ok(b.field_times || action === 'client', 'field times let the change win the merge');
    assert.deepEqual(plain(c), person(3, 'ج'));
    assert.equal(log.queue.length, 1);
    assert.deepEqual([log.queue[0][0], log.queue[0][1], log.queue[0][2].map(s => s.id)], ['students', 'upsert', [1, 2]]);
    assert.deepEqual(log.saves, [[true, { urgent: true }]]);
    assert.match(log.confirms[0], /2 نفر/);
    assert.equal(ctx.get('_stuBulkRoleMode'), false);
    assert.equal(ctx.get('_stuBulkRoleIds.size'), 0);
    assert.equal(log.renders, 1);
    assert.match(log.toasts.at(-1), /2 نفر[\s\S]*✓/);
  }
});

test('supplier-only keeps every sale and receipt and says so before applying', async () => {
  const packages = [{ id: 9, student_id: 1, total_amount: 100 }], payments = [{ id: 8, student_id: 1, amount: 50 }];
  const { ctx, log } = load({ students: [person(1, 'الف'), person(2, 'ب')], packages, payments });
  ctx.pick(1, 2);
  await ctx.applyStudentsBulkRole('supplier');
  assert.match(log.confirms[0], /1 نفر فروش یا دریافت مشتری دارند/);
  assert.deepEqual(plain([ctx._db.packages, ctx._db.payments]), [packages, payments]);
  assert.equal(ctx._db.students.length, 2);
  assert.equal(ctx._db._deletedItems, undefined);
});

test('the walk-in customer never becomes supplier-only or staff', async () => {
  for (const action of ['supplier', 'staff']) {
    const { ctx, log } = load({ students: [person(1, 'مشتری', { lname: 'گذری' }), person(2, 'ب', { phone: '09120000002' })] });
    ctx.pick(1);
    await ctx.applyStudentsBulkRole(action);
    assert.equal(log.confirms.length, 0);
    assert.match(log.alerts[0], /مشتری گذری/);
    ctx.pick(1, 2);
    await ctx.applyStudentsBulkRole(action);
    assert.match(log.confirms[0], /«مشتری گذری» تغییر نمی‌کند/);
    assert.deepEqual(plain(ctx._db.students.find(s => s.id === 1)), person(1, 'مشتری', { lname: 'گذری' }));
    assert.ok(!ctx._db.staff.some(s => s.name === 'مشتری'));
  }
  const { ctx } = load({ students: [person(1, 'مشتری گذری')] });
  assert.equal(ctx._studentsBulkSetRole([1], 'supplier'), 0, 'guarded below the UI too');
  assert.deepEqual([ctx._studentsBulkMoveToStaff([1]).added, ctx._db.students.length], [0, 1]);
});

test('move to staff: a clean staff row is made and only a file with no history is deleted', async () => {
  const { ctx, log } = load({
    students: [person(1, 'سارا', { lname: 'رضایی', phone: '۰۹۱۲۰۰۰۰۰۰۱', note: 'صندوق‌دار' }), person(2, 'علی', { phone: '09120000002' }), person(3, 'ندا')],
    payments: [{ id: 7, student_id: 2, amount: 10 }],
  });
  ctx.pick(1, 2);
  await ctx.applyStudentsBulkRole('staff');
  const [a, b] = plain(ctx._db.staff);
  assert.deepEqual([a.name, a.lname, a.phone, a.person_type, a.work_mode, a.roles, a.salary, a.start_date, a.payment_timing, a.note],
    ['سارا', 'رضایی', '09120000001', 'personnel', 'onsite', [], 0, '1405/10/06', 'end', 'صندوق‌دار']);
  assert.equal(b.name, 'علی');
  assert.notEqual(a.id, b.id);
  assert.deepEqual(plain(ctx._db.students.map(s => s.id)), [2, 3]);
  assert.deepEqual(Object.keys(ctx._db._deletedItems.students), ['1']);
  assert.equal(ctx._db.payments.length, 1);
  assert.deepEqual(log.queue.map(([c, op, rows]) => [c, op, rows.length]), [['staff', 'upsert', 2], ['students', 'delete', 1]]);
  assert.equal(log.saves.length, 1);
  assert.match(log.confirms[0], /1 نفر که سابقه‌ای ندارند حذف می‌شود[\s\S]*1 نفر سابقه دارند/);
  assert.match(log.alerts[0], /2 نفر به پرسنل اضافه شد\n1 نفر به دلیل داشتن سابقه/);
});

test('every kind of history keeps the customer file', () => {
  const kinds = ['packages', 'payments', 'sessions', 'wallet_tx', 'invoices', 'reminders', 'topics', 'key_events', 'todos'].map(k => [k, 'student_id'])
    .concat([['purchases', 'supplier_id'], ['expenses', 'supplier_id'], ['stock_moves', 'supplier_id']]);
  for (const [key, field] of kinds) {
    const { ctx } = load({ students: [person(1, 'الف')], [key]: [{ id: 5, [field]: '1' }] });
    const r = ctx._studentsBulkMoveToStaff([1]);
    assert.deepEqual([r.added, r.removed, r.keptHistory, ctx._db.students.length], [1, 0, 1, 1], key);
  }
  for (const extra of [{ wallet: 5000 }, { family_id: 3 }]) {
    const { ctx } = load({ students: [person(1, 'الف', extra)] });
    assert.equal(ctx._studentsBulkMoveToStaff([1]).removed, 0);
  }
});

test('an existing staff member is not duplicated, and a doubtful match never deletes the customer', () => {
  const staff = [{ id: 1, name: 'علي', lname: 'رضایی', phone: '+98 912 000 0001' }];
  const run = s => { const { ctx } = load({ students: [person(1, 'علی', { lname: 'رضایی', ...s })], staff: plain(staff) }); const r = ctx._studentsBulkMoveToStaff([1]); return [ctx._db.staff.length, r.removed, r.keptUnsure]; };
  assert.deepEqual(run({ phone: '09120000001' }), [1, 1, 0], 'same person');
  assert.deepEqual(run({}), [1, 1, 0], 'same name, no phone to lose');
  assert.deepEqual(run({ phone: '09120000009' }), [1, 0, 1], 'namesake with another number');
  assert.deepEqual(run({ name: 'رضا', phone: '09120000001' }), [1, 0, 1], 'shared phone, another name');
  assert.deepEqual(run({ phone: '09120000001', note: 'مهم' }), [1, 0, 1], 'a note would be lost');
  const { ctx } = load({ students: [person(1, 'علی', { phone: '0912000001' }), person(2, 'علی', { phone: '0912000002' })] });
  const r = ctx._studentsBulkMoveToStaff([1, 2]);
  assert.deepEqual([ctx._db.staff.length, r.removed, r.keptUnsure, ctx._db.students[0].id], [1, 1, 1, 2], 'two namesakes in one batch');
});

test('nothing changes when history is incomplete, the dialog is cancelled, or a staff login tries it', async () => {
  const cases = [
    { _businessPartCompleteAndFresh: k => k !== 'sessions' },
    { _ensureDocumentParts: async () => false },
    { tpConfirm: async () => false },
    { _teamAccessSession: () => ({ permissions: ['students'] }) },
  ];
  for (const overrides of cases) {
    const { ctx, log } = load({ students: [person(1, 'الف')] }, overrides);
    ctx.pick(1);
    await ctx.applyStudentsBulkRole('staff');
    assert.deepEqual([ctx._db.students.length, ctx._db.staff.length, log.queue.length, log.saves.length], [1, 0, 0, 0]);
    assert.equal(ctx.get('_stuBulkRoleMode'), true, 'the selection stays for another try');
  }
  const { ctx, log } = load({ students: [person(1, 'الف')] }, { _moduleEnabled: k => k !== 'suppliers' });
  ctx.pick(1);
  await ctx.applyStudentsBulkRole('supplier');
  assert.match(log.alerts[0], /تامین‌کنندگان/);
  assert.equal(ctx._db.students[0].is_supplier, false);
});

test('ticks: single, shift range, and select-all covers the whole filtered list', () => {
  const { ctx } = load({});
  ctx.pick();
  vm.runInContext("_stuBulkRoleList = ['1','2','3','4','5']", ctx);
  let stopped = 0;
  const ev = shiftKey => ({ shiftKey, stopPropagation: () => stopped++ });
  const ids = () => ctx.get('[..._stuBulkRoleIds].sort()');
  ctx._stuBulkRoleToggle(ev(false), 2, true);
  ctx._stuBulkRoleToggle(ev(true), 4, true);
  assert.deepEqual(ids(), ['2', '3', '4']);
  ctx._stuBulkRoleToggle(ev(true), 3, false);
  assert.deepEqual(ids(), ['2']);
  ctx._stuBulkRoleToggle(ev(false), 2); // ضربه روی کارت موبایل
  assert.deepEqual(ids(), []);
  assert.equal(stopped, 4);
  ctx._stuBulkRoleToggleAll(true);
  assert.deepEqual(ids(), ['1', '2', '3', '4', '5']);
  vm.runInContext("_stuBulkRoleList = ['1']", ctx);
  assert.match(ctx._stuBulkRoleCountText(), /5 نفر انتخاب شده \(4 نفر/);
});

test('table and cards show checkboxes only in selection mode', () => {
  const { ctx } = load({}, {
    FAMILIES: [], META: {}, _teamPerm: () => false, studentAccountNameCellHtml: () => '', customerFollowupSummary: () => '', studentAccountRowMenuHtml: () => '',
    studentAccountMetaHtml: () => '', customerLevelBadgeHtml: () => '', _customerExtraMobileHtml: () => '', avatar: () => '',
  });
  vm.runInContext(fn('studentAccountTableRowsHtml') + fn('studentAccountMobileHtml'), ctx);
  ctx.pick(1);
  const rows = [person(1, 'الف'), person(2, 'ب')];
  for (const render of ['studentAccountTableRowsHtml', 'studentAccountMobileHtml']) {
    assert.doesNotMatch(ctx[render](rows, 'x', false), /checkbox|stu-role|is-role-selected/);
    const on = ctx[render](rows, 'x', false, { roleSelect: true });
    assert.equal((on.match(/type="checkbox"/g) || []).length, 2);
    assert.equal((on.match(/ checked/g) || []).length, 1);
    assert.equal((on.match(/is-role-selected/g) || []).length, 1);
    assert.match(on, /onclick="_stuBulkRoleToggle\(event,1,this\.checked\)"/);
  }
  const mobile = ctx.studentAccountMobileHtml(rows, 'x', false, { roleSelect: true });
  assert.match(mobile, /onclick="_stuBulkRoleToggle\(event,1\)"/);
  assert.doesNotMatch(mobile, /openStudentDetail/);
});

test('the bar has the five buttons, and the page is wired to the tools sheet', () => {
  const { ctx } = load({});
  ctx.pick();
  const bar = ctx.studentsBulkRoleBarHtml();
  assert.deepEqual([...bar.matchAll(/data-stu-role-action="(\w+)" onclick="applyStudentsBulkRole\('(\w+)'\)" disabled/g)].map(m => [m[1], m[2]]),
    ['client', 'supplier', 'both', 'staff'].map(a => [a, a]));
  assert.match(bar, /onclick="closeStudentsBulkRole\(\)">✕ بستن انتخاب/);
  assert.match(fn('openStudentsToolsSheet'), /\(owner \? \[\['☑', _invoiceText\('تغییر نقش گروهی \/ انتقال به پرسنل'[^\n]*startStudentsBulkRole\(\)/);
  assert.match(fn('_paintStudentsUi'), /roleSelect: _stuBulkRoleMode/);
  assert.match(fn('renderPage'), /_stuBulkRoleMode && !_stuBulkRoleHere\(\)\) _stuBulkRoleReset\(\)/);
  assert.doesNotMatch(read('app-finance.js'), /roleSelect/, 'the balances tab stays as it was');
});

// ── همان ابزار در فهرست تأمین‌کنندگان ──
const suppliersSrc = read('app-suppliers.js');
const supFn = name => { const m = new RegExp(`^(?:async )?function ${name}\\(`, 'm').exec(suppliersSrc); assert.ok(m, name); return suppliersSrc.slice(m.index, suppliersSrc.indexOf('\n}\n', m.index) + 3); };
const supplier = (id, name, extra = {}) => person(id, name, { is_client: false, is_supplier: true, ...extra });
function onSuppliers(db, overrides = {}) {
  const seen = { renders: 0 };
  const out = load(db, { currentPage: 'suppliers', _suppliersTab: 'suppliers', currentSuppliersSearch: () => '', renderSuppliers: async () => { seen.renders++; }, ...overrides });
  out.pick = (...ids) => { out.ctx.pick(...ids); vm.runInContext("_stuBulkRoleScope = 'suppliers'", out.ctx); };
  return { ...out, seen };
}

test('suppliers list: people go back to customers in one save and the supplier page is redrawn', async () => {
  const purchases = [{ id: 4, supplier_id: 1, total_amount: 10 }];
  const { ctx, log, pick, seen } = onSuppliers({ students: [supplier(1, 'الف'), supplier(2, 'ب'), supplier(3, 'ج')], purchases });
  pick(1, 2);
  await ctx.applyStudentsBulkRole('client');
  assert.deepEqual(plain(ctx._db.students.map(s => [s.is_client, s.is_supplier])), [[true, false], [true, false], [false, true]]);
  assert.match(log.confirms[0], /به پرونده‌ها می‌روند[\s\S]*1 نفر سابقه خرید/);
  assert.deepEqual(plain(ctx._db.purchases), purchases);
  assert.deepEqual([log.saves.length, log.renders, seen.renders, ctx.get('_stuBulkRoleMode')], [1, 0, 1, false]);
});

test('suppliers list: an archived supplier stays archived, and staff texts name suppliers', async () => {
  const a = onSuppliers({ students: [supplier(1, 'الف', { supplier_archived: true })] });
  a.pick(1);
  await a.ctx.applyStudentsBulkRole('both');
  assert.deepEqual(plain([a.ctx._db.students[0].is_client, a.ctx._db.students[0].supplier_archived]), [true, true]);
  const b = onSuppliers({ students: [supplier(1, 'الف'), supplier(2, 'ب')], purchases: [{ id: 4, supplier_id: 2 }] });
  b.pick(1, 2);
  await b.ctx.applyStudentsBulkRole('staff');
  assert.match(b.log.confirms[0], /پرونده تأمین‌کننده 1 نفر[\s\S]*در تأمین‌کنندگان هم می‌مانند/);
  assert.deepEqual([b.ctx._db.staff.length, plain(b.ctx._db.students.map(s => s.id))], [2, [2]]);
});

test('selection mode belongs to one list, and stale or foreign ticks are dropped', () => {
  const { ctx, pick } = onSuppliers({});
  pick(1, 2);
  assert.equal(ctx._stuBulkRoleHere(), true);
  ctx._suppliersTab = 'buys';
  assert.equal(ctx._stuBulkRoleHere(), false);
  ctx.currentPage = 'students';
  assert.equal(ctx._stuBulkRoleHere(), false, 'the customers page must not inherit it');
  ctx._stuBulkRoleSetList([1, 3], [1, 3]);
  assert.deepEqual(ctx.get('[..._stuBulkRoleIds]'), ['1']);
  ctx.window._activeDBKey = 'b';
  ctx._stuBulkRoleSetList([1], [1]);
  assert.equal(ctx.get('_stuBulkRoleMode'), false, 'another workspace');
});

test('suppliers page wiring: one owner-only button, bar and ticks only in selection mode', () => {
  const tab = supFn('_renderSuppliersTab');
  assert.match(tab, /!roleMode && viewSuppliers\.length && !_teamAccessSession\(\) \? '<button[^\n]*startStudentsBulkRole\(\\'suppliers\\'\)">☑ تغییر نقش گروهی/);
  assert.match(tab, /\$\{roleMode \? studentsBulkRoleBarHtml\(\) : ''\}/);
  assert.match(tab, /return roleMode\s+\? `<div class="sup-mini-row sup-role-row" onclick="_stuBulkRoleToggle\(event,[\s\S]*: _supListRowHtml\('suppliers', id, '', '', head\)/);
  assert.match(supFn('renderSuppliers'), /!_stuBulkRoleHere\(\)\) _stuBulkRoleReset\(\);[\s\S]*setContent\(html\);\s+if \(typeof _stuBulkRoleSync/);
});

// ── بازگردانی انتقال به پرسنل ──
test('undo puts the files back under new ids, in place, and removes the staff rows it made', async () => {
  const { ctx, log } = load({
    students: [person(1, 'الف'), person(2, 'ب', { note: 'مهم', archive_data: { شهر: 'یزد' } }), person(3, 'ج')],
    staff: [{ id: 9, name: 'قدیمی' }], meta: { archive_last_import: { added_ids: [2, 3], updated: [{ id: 2, before: {} }] } },
  });
  ctx.pick(2);
  await ctx.applyStudentsBulkRole('staff');
  assert.deepEqual([ctx._db.students.length, ctx._db.staff.length, log.actions.length, log.dialogs.length], [2, 2, 1, 0]);
  assert.deepEqual([log.actions[0].label, log.actions[0].ms], ['بازگردانی', 20000]);
  const madeId = String(ctx._db.staff[1].id);
  log.queue.length = 0;
  await log.actions[0].fn();
  const back = plain(ctx._db.students[1]);
  assert.deepEqual([ctx._db.students.map(s => s.name).join(), back.note, back.archive_data], ['الف,ب,ج', 'مهم', { شهر: 'یزد' }]);
  assert.notEqual(back.id, 2, 'the server may already have buried the old id');
  assert.ok(ctx._db._deletedItems.students['2'], 'so its tombstone stays');
  assert.deepEqual(plain(ctx._db.staff), [{ id: 9, name: 'قدیمی' }]);
  assert.ok(ctx._db._deletedItems.staff[madeId]);
  assert.deepEqual(log.queue.map(([c, op, rows]) => [c, op, rows.length]), [['staff', 'delete', 1], ['students', 'upsert', 1]]);
  assert.deepEqual(plain(ctx._db.meta.archive_last_import), { added_ids: [back.id, 3], updated: [{ id: back.id, before: {} }] });
  assert.match(log.toasts.at(-1), /برگردانده شد/);
  const saves = log.saves.length;
  await log.actions[0].fn();
  assert.deepEqual([ctx._db.students.length, log.saves.length], [3, saves], 'only once');
});

test('undo keeps a staff member already used or edited, and never touches another workspace', () => {
  const make = () => { const { ctx } = load({ students: [person(1, 'الف'), person(2, 'ب'), person(3, 'ج')] }); return { ctx, undo: ctx._studentsBulkMoveToStaff([1, 2, 3]).undo }; };
  const a = make();
  a.ctx._db.todos = [{ id: 1, assignee_id: String(a.ctx._db.staff[0].id) }];
  a.ctx._db.staff[1].updated_at = 'edited';
  assert.deepEqual(plain(a.ctx._undoStudentsBulkMoveToStaff(a.undo)), { restored: 3, removedStaff: 1, keptStaff: 2 });
  assert.equal(new Set(a.ctx._db.students.map(s => s.id)).size, 3);
  const b = make();
  b.ctx.window._activeDBKey = 'other';
  assert.equal(b.ctx._undoStudentsBulkMoveToStaff(b.undo), null);
  assert.equal(b.ctx._db.students.length, 0);
});

test('with several notes the closing message itself offers undo; people with history only leave staff', async () => {
  const { ctx, log } = load({ students: [person(1, 'الف')], payments: [{ id: 1, student_id: 1 }] }, {});
  ctx._tpDialog = async d => { log.dialogs.push(d); return 'undo'; };
  ctx.pick(1);
  await ctx.applyStudentsBulkRole('staff');
  assert.deepEqual(plain(log.dialogs[0].buttons.map(b => b.label)), ['بازگردانی', 'باشه']);
  assert.deepEqual([plain(ctx._db.students.map(s => s.id)), ctx._db.staff.length, log.actions.length], [[1], 0, 0]);
});

test('server accepts a large staff delete only for rows a bulk step made and the client named', () => {
  const { patchLooksDestructive } = require('../utils/deletedItems');
  const rows = extra => ({ staff: Array.from({ length: 30 }, (_, i) => ({ id: i + 1, ...extra })) });
  const ids = Array.from({ length: 30 }, (_, i) => String(i + 1));
  const patch = named => ({ collections: { staff: { upsert: [], delete: ids } }, scalars: named ? { _deletedItems: { staff: Object.fromEntries(ids.map(id => [id, 'x'])) } } : {} });
  assert.equal(patchLooksDestructive(rows({ import_batch: 'crole1' }), patch(true)), false);
  assert.equal(patchLooksDestructive(rows({ import_batch: 'crole1' }), patch(false)), true);
  assert.equal(patchLooksDestructive(rows({}), patch(true)), true, 'ordinary staff stay protected');
});

test('styles use logical properties only', () => {
  const rules = css.slice(css.indexOf('/* ── تغییر نقش گروهی در پرونده‌ها'), css.indexOf('/* ── حافظه اسم و چهره مشتریان'));
  assert.match(rules, /\.stu-role-bar \{[^}]*inset-block-start:-20px/);
  assert.doesNotMatch(rules, /(?:padding|margin|border)-(?:left|right|top|bottom)|[;{\s](?:left|right|top|bottom|width|height|min-width|min-height):/);
});
