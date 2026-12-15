// ۱۴۰۵/۰۹/۲۴ — ویرایش گروهی کارها: فیلترها، جایگزینی فرم، شماره‌ی فرم و اتصال به مشتری
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '../..');
const src = fs.readFileSync(path.join(ROOT, 'app-todos.js'), 'utf8');
const block = src.slice(src.indexOf('function _todoBulkFormEligible(t) {'), src.indexOf('function _todoCalendarTasksSignature()'));
const pick = name => { const a = src.indexOf(`function ${name}(`); const b = src.indexOf('\nfunction ', a + 10); return src.slice(a, b); };
const helpers = ['_todoPhoneKey', '_todoFindCustomerByPhone', '_todoCustomerById', '_todoCustomerName', '_todoFormIdentity'].map(pick).join('\n');

function setup({ todos, students = [], els = {}, selected }) {
  const toasts = [];
  const created = [];
  const ctx = {
    console, window: {}, toasts, created,
    _db: { todos, students },
    _todoCanView: () => true, _todoCanEdit: () => true, _todoCanCreateCustomer: () => true,
    _todoFormDigits: v => String(v || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),
    _tpQuickCustomerMatch: text => { const s = students.find(x => x.name && String(text).includes(`${x.name} ${x.lname || ''}`.trim())); return s ? s.id : null; },
    _TP_TODO_CATS: [{ key: 'all' }, { key: 'general' }, { key: 'clients' }, { key: 'routine' }, { key: 'personal' }],
    _tpTodoCatOf: t => t.category || 'general',
    _todoFormById: id => ({ id, name: 'نوبت', fields: [{ id: 'n', label: 'نام', type: 'text' }, { id: 'p', label: 'شماره', type: 'phone' }] }),
    _todoFormSnapshot: f => JSON.parse(JSON.stringify(f)),
    _todoCreateLeadFromForm: (idn, asCustomer) => { const s = { id: 900 + created.length, name: idn.fullName, phone: idn.phone, archived: !asCustomer }; students.push(s); created.push({ idn, asCustomer }); return s; },
    _save: () => {}, _syncTodoDelta: () => {}, closeModal: () => {}, _tpTodoRerender: () => {},
    showToast: (m, k) => toasts.push([k, m]), fa: x => String(x), escapeHtml: x => String(x),
    document: { getElementById: id => els[id] || null, activeElement: null, querySelectorAll: () => [] },
  };
  vm.createContext(ctx);
  vm.runInContext(helpers + '\n' + block, ctx);
  ctx._todoBulkSelectedTodos = () => todos.filter(t => selected.includes(t.id));
  return ctx;
}

test('Google rows, phone in note and search text use Latin digits', () => {
  const ctx = setup({ todos: [], selected: [] });
  assert.equal(ctx._todoBulkIsGoogle({ source: 'google_calendar' }), true);
  assert.equal(ctx._todoBulkIsGoogle({ gcal_import_id: 'x' }), true);
  assert.equal(ctx._todoBulkIsGoogle({ gcal_event_id: 'x' }), false); // کاری که از تیم‌پالس به گوگل رفته، «آمده از گوگل» نیست
  assert.equal(ctx._todoBulkPhoneIn('تماس با علی ۰۹۱۲ ۳۴۵ ۶۷۸۹ فردا'), '09123456789');
  assert.equal(ctx._todoBulkPhoneIn('جلسه ساعت 10:30 اتاق 12'), '');
  assert.equal(ctx._todoBulkNorm('كار يك ۱۲'), 'کار یک 12');
});

test('a task with another form keeps it unless replacing is ticked; values are never wiped', async () => {
  const todos = [
    { id: 1, title: 'بی‌فرم 09121112233', category: 'general' },
    { id: 2, title: 'فرم‌دار', category: 'general', form: { id: 'old', name: 'قدیمی', fields: [] }, form_values: { n: 'سارا', z: 'x' } },
  ];
  const els = { 'todo-bulk-form-id': { value: 'f1' }, 'todo-bulk-form-destination': { value: '' }, 'todo-bulk-form-replace': { checked: false } };
  let ctx = setup({ todos, els, selected: [1, 2] });
  await ctx._saveTodoBulkForm();
  assert.equal(todos[0].form.id, 'f1');
  assert.equal(todos[0].form_values.p, '09121112233');
  assert.equal(todos[1].form.id, 'old');
  assert.match(ctx.toasts.at(-1)[1], /1 کار به‌روزرسانی شد · 1 کار فرمش عوض نشد/);
  els['todo-bulk-form-replace'].checked = true;
  ctx = setup({ todos, els, selected: [2] });
  await ctx._saveTodoBulkForm();
  assert.equal(todos[1].form.id, 'f1');
  assert.deepEqual({ ...todos[1].form_values }, { n: 'سارا', z: 'x' });
});

test('moving to clients links by phone, by name, by manual pick, or creates a lead', async () => {
  const students = [{ id: 7, name: 'مریم', lname: 'اسرافیلیان', phone: '09120000007' }, { id: 8, name: 'علی', lname: 'راد', phone: '0912888' }];
  const todos = [
    { id: 1, title: 'پیگیری 0912 000 0007', category: 'general', source: 'google_calendar' },
    { id: 2, title: 'تمدید پکیج مریم اسرافیلیان', category: 'general' },
    { id: 3, title: 'تماس', note: 'شماره 09351234567', category: 'general' },
    { id: 4, title: 'بی‌نشان', category: 'general' },
    { id: 5, title: 'دستی', category: 'general' },
  ];
  const els = { 'todo-bulk-form-id': { value: '' }, 'todo-bulk-form-destination': { value: 'clients' } };
  const ctx = setup({ todos, students, els, selected: [1, 2, 3, 4, 5] });
  ctx.window._todoBulkCust = {};
  todos.forEach(t => ctx._todoBulkCustState(t));
  ctx.window._todoBulkCust['5'].mode = 'pick';
  ctx.window._todoBulkCust['5'].pickId = 8;
  assert.equal(ctx.window._todoBulkCust['3'].mode, 'lead');
  assert.equal(ctx.window._todoBulkCust['4'].mode, 'off');
  await ctx._saveTodoBulkForm();
  assert.deepEqual(todos.map(t => t.student_id), [7, 7, 900, undefined, 8]);
  assert.ok(todos.every(t => t.category === 'clients'));
  assert.equal(ctx.created[0].asCustomer, false);
  assert.equal(ctx.created[0].idn.phone, '09351234567');
  assert.match(ctx.toasts.at(-1)[1], /4 کار به مشتری وصل شد \(1 پرونده‌ی تازه\)/);
});

test('nothing selected or nothing to change gives a clear message', async () => {
  const todos = [{ id: 1, title: 'x', category: 'clients' }];
  const els = { 'todo-bulk-form-id': { value: '' }, 'todo-bulk-form-destination': { value: 'clients' } };
  let ctx = setup({ todos, els, selected: [] });
  await ctx._saveTodoBulkForm();
  assert.match(ctx.toasts.at(-1)[1], /هیچ کاری انتخاب نشده/);
  ctx = setup({ todos, els, selected: [1] });
  await ctx._saveTodoBulkForm();
  assert.match(ctx.toasts.at(-1)[1], /چیزی عوض نشد/);
});

// ۱۴۰۵/۰۹/۲۴: صندوق «تازه از گوگل»
test('Google inbox lists untouched new imports and categorizes them with form and client link', () => {
  const inbox = src.slice(src.indexOf('function _todoGcalInboxList()'), src.indexOf('function _tpTodoHeaderHtml(selDay)'));
  const students = [{ id: 7, name: 'مریم', lname: 'اسرافیلیان', phone: '09120000007' }];
  const todos = [
    { id: 1, title: 'مشاوره 09120000007', gcal_inbox: true, gcal_guess: 'clients', category: 'general' },
    { id: 2, title: 'دسته‌بندی‌شده', gcal_inbox: true, category: 'personal' },
    { id: 3, title: 'پیاده‌روی', gcal_inbox: true, category: 'general' },
  ];
  const ctx = setup({ todos, students, selected: [] });
  vm.runInContext(inbox, ctx);
  assert.deepEqual(vm.runInContext('_todoGcalInboxList().map(t => t.id)', ctx), [1, 3]);
  const row = (id, cat, form) => ({ dataset: { inboxId: String(id) }, querySelector: q => q === '[data-inbox-cat]' ? { value: cat } : { value: form } });
  ctx.document.querySelectorAll = () => [row(1, 'clients', 'f1'), row(3, 'routine', '')];
  vm.runInContext('_todoGcalInboxSave(false)', ctx);
  assert.equal(todos[0].category, 'clients');
  assert.equal(todos[0].form.id, 'f1');
  assert.equal(todos[0].form_values.p, '09120000007');
  assert.equal(todos[0].student_id, 7);
  assert.equal(todos[2].category, 'routine');
  assert.ok(!todos[0].gcal_inbox && !todos[2].gcal_inbox);
  assert.match(ctx.toasts.at(-1)[1], /2 کار دسته‌بندی شد · 1 کار به مشتری وصل شد/);
  const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.match(appSrc, /row\.gcal_inbox = true;/);
});
