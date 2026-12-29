// انتقال انتخابی از فایل پشتیبان (app-finance.js). همه داده‌ها ساختگی‌اند.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');

const SECRET = 'selective-import-test-secret-selective-import';
process.env.JWT_SECRET = process.env.JWT_SECRET || SECRET;
const { patchLooksDestructive, mergeAndApplyDeletedItems, settleSelectiveImportRestore, withoutStaleDeletes } = require('../utils/deletedItems');
const { TP_GUIDE } = require('../../app-guide.js');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const fn = name => app.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?\\n\\}|^function ${name}\\(.*\\}$`, 'm'))[0];
const block = finance.slice(finance.indexOf('// ── انتقال انتخابی از فایل پشتیبان ──'));

function client(db = {}) {
  const calls = { deltas: [], toasts: [] };
  let seq = 9000;
  const c = vm.createContext({
    console, crypto: { randomUUID: () => 'uuid-' + ++seq }, META: {},
    DEFAULT_META: { entitySingular: 'شاگرد', entityPlural: 'شاگردان', sessionSingular: 'جلسه', sessionPlural: 'جلسات', appTitle: 'TeamPulse' },
    sanitizeFinancePolicy: value => value, _gcal: { enabled: false }, _sbUser: null, _sbSession: null, window: {}, document: {},
    BUSINESS_PAGINATED_KEYS: ['students', 'sessions', 'payments', 'packages', 'purchases', 'families', 'reminders', 'expenses', 'wallet_tx', 'invoices'],
    _enqueueDurableBusinessDeltas: (key, rows, op = 'upsert') => { if (rows.length) calls.deltas.push([key, op, rows.length]); },
    _invalidateStudentRelIndex() {}, _syncTodoIdAllocator() {}, _studentBeforeEdit: row => ({ ...row }), _stampStudentEdit() {}, _stockToday: () => '۱۴۰۵/۱۰/۰۸',
    _teamAccessSession: () => c.team, showToast: text => calls.toasts.push(text),
  });
  vm.runInContext([
    app.match(/^const STOCK_MOVE_REASONS = .*$/m)[0], app.match(/^const _MAX_LOCAL_DELETED_TODO_IDS = .*$/m)[0],
    ...['enDigits', '_tpPhoneCanonical', '_tpPhoneCanonicalOne', '_serviceLabelKey', '_serviceMergeKey', '_normalizeCatalogBarcode', '_normalizeCatalogSku', '_pkgTypeSku',
      '_catalogCodeIndex', '_stockQty', '_stockMoveId', '_recordStockMove', '_partyRoles', '_recordDeletedItems', '_rememberDeletedTodos'].map(fn), block,
  ].join('\n'), c);
  c._db = { package_types: [], students: [], stock_moves: [], ...JSON.parse(JSON.stringify(db)) };
  c.run = (src, sections, opts = {}) => {
    const picked = sections.reduce((set, key) => c._sbiPick(set, key, true), new Set());
    const plan = c._sbiBuild(src, c._db, { sections: [...picked], batch: 'b1', nextId: () => ++seq, userId: 'me', ...opts });
    return plan;
  };
  c.apply = (src, sections, opts) => { const plan = c.run(src, sections, opts); c._sbiCommit(plan); return JSON.parse(JSON.stringify(plan.report)); };
  c.calls = calls;
  return c;
}
const at = day => `2026-12-${String(day).padStart(2, '0')}T08:00:00.000Z`;
const plain = value => JSON.parse(JSON.stringify(value));

const target = () => ({
  meta: { mainCurrency: 'تومان', entitySingular: 'مشتری', entityPlural: 'مشتریان', sessionSingular: 'جلسه', sessionPlural: 'جلسات' },
  package_types: [
    { id: 1, label: 'قهوه عربیکا', sku: 'K-1', barcode: '6260000000017', price: 500, track_stock: true, stock_qty: 7 },
    { id: 2, label: 'چای ایرانی', price: 90 },
  ],
  students: [{ id: 1, name: 'مینا', lname: 'رضایی', phone: '09121111111', wallet: 40, note: 'مشتری اصلی', created_at: at(1) }, { id: 2, name: 'امید', lname: 'کاظمی', phone: '09122222222', created_at: at(1) }],
  packages: [{ id: 1, student_id: 1, type_id: 1, total_amount: 500, created_at: at(2) }],
  payments: [{ id: 1, student_id: 1, package_id: 1, amount: 500, created_at: at(2) }],
  instructions: [{ id: 1, parent_id: null, type: 'kcategory', kcat_key: 'public', title: 'عمومی' }, { id: 2, parent_id: 1, type: 'category', title: 'فروش' }, { id: 3, parent_id: 2, type: 'note', title: 'متن خوشامد', content: 'سلام' }],
  financial_accounts: [{ id: 1, name: 'کارت‌خوان', type: 'pos' }],
  todos: [{ id: 1, title: 'تماس' }], goals: [], habits: [],
});
// شناسه‌ها عمداً با حساب مقصد یکی‌اند ولی چیز دیگری را نشان می‌دهند.
const source = () => ({
  meta: { mainCurrency: 'تومان', entitySingular: 'هنرجو', entityPlural: 'هنرجویان', sessionSingular: 'کلاس', sessionPlural: 'کلاس‌ها', voiceGlossary: 'لاته', apiToken: 'SECRET-1', account_email: 'login@test.example' },
  _gdrive_token: 'SECRET-2', _workspaceId: 'x',
  package_types: [
    { id: 1, label: 'کیک شکلاتی', price: 80, track_stock: true, stock_qty: 25, min_stock: 3 },
    { id: 2, label: 'یک نام دیگر', sku: 'k-1', price: 1 },
    { id: 3, label: 'عربیکا فله', barcode: '۶۲۶۰۰۰۰۰۰۰۰۱۷', price: 1 },
    { id: 4, label: 'چاي  ايراني', price: 1 },
  ],
  families: [{ id: 1, name: 'خانواده الف' }],
  students: [
    { id: 1, name: 'سارا', lname: 'نوری', phone: '09350000000', family_id: 1, wallet: 30, created_at: at(5), portal_password: 'SECRET-3' },
    { id: 2, name: 'م', lname: 'ر', phone: '+98 912 111 1111', created_at: at(5) },
    { id: 3, name: 'اميد', lname: 'كاظمی', phone: '09199999999', created_at: at(5) },
    { id: 4, name: 'پخش', lname: 'البرز', phone: '02188888888', is_supplier: true, is_client: false, created_at: at(5) },
  ],
  financial_accounts: [{ id: 1, name: 'صندوق', type: 'cash', created_at: at(5) }, { id: 2, name: 'كارت‌خوان', type: 'pos' }],
  invoice_settings: { store_name: 'فروشگاه نمونه', card: '6037000000000000' },
  staff_roles: [{ id: 1, label: 'صندوق‌دار' }],
  staff: [{ id: 1, name: 'نیما', phone: '09360000000', role_id: 1, roles: [{ role_id: 1 }], password: 'SECRET-4', created_at: at(5) }],
  instructions: [
    { id: 3, parent_id: 2, type: 'note', title: 'پاسخ مشتری', content: 'متن', created_at: at(5), attachments: [{ id: 'f_1_a', name: 'x.png' }] },
    { id: 2, parent_id: 1, type: 'category', title: 'آموزش', created_at: at(5) },
    { id: 1, parent_id: 9, type: 'kcategory', kcat_key: 'public', title: 'عمومی', created_at: at(5) },
    { id: 4, parent_id: 5, type: 'category', title: 'زیرپوشه', created_at: at(5) },
    { id: 5, parent_id: 1, type: 'category', title: 'فروش', created_at: at(5) },
    { id: 6, parent_id: 4, type: 'note', title: 'عمیق', content: 'ج', created_at: at(5) },
  ],
  goals: [{ id: 1, title: 'رشد', created_at: at(5) }], habits: [{ id: 1, title: 'ورزش', goal_id: 1, created_at: at(5) }],
  habit_logs: [{ id: '1__1405/10/01', habit_id: 1, date: '1405/10/01', done: true }],
  todos: [{ id: 1, title: 'سفارش شیر', student_id: 1, assignee_id: 1, goal_id: 1, owner_id: 'user-test', created_by: 'user-test', assignee_email: 'n@test.example', sync_gcal: true, gcal_event_id: 'ev1', created_at: at(5) }],
  packages: [
    { id: 1, student_id: 1, type_id: 1, staff_id: 1, total_amount: 160, created_at: at(6) },
    { id: 2, student_id: 3, type_id: 2, total_amount: 70, invoice_id: 'inv-final', created_at: at(6) },
    { id: 3, student_id: 77, type_id: 1, total_amount: 10, created_at: at(6) },
  ],
  invoices: [
    { id: 'inv-final', status: 'final', number: 12, student_id: '3', package_ids: [2], lines: [] },
    { id: 'inv-draft', status: 'draft', student_id: '1', account_id: '1', lines: [{ type_id: '1', name: 'کیک شکلاتی', quantity: '2', unit_price: 80, discount: 0 }], created_at: at(6) },
  ],
  payments: [
    { id: 1, student_id: 1, package_id: 1, account_id: 1, amount: 100, created_at: at(7) },
    { id: 2, student_id: 3, package_id: null, allocations: [{ invoice_id: 'inv-final', amount: 70 }], amount: 70, created_at: at(7) },
  ],
  wallet_tx: [{ id: 1, student_id: 1, delta: 30, created_at: at(7) }],
  purchases: [{ id: 1, supplier_id: 4, items: [{ type_id: 1, qty: 5, unit_price: 40 }], total_amount: 200, created_at: at(7) }],
  expenses: [{ id: 1, source: 'supplier_payment', supplier_id: 4, purchase_id: 1, supplier_payment_id: 1, account_id: 1, amount: 50, created_at: at(7) }],
  sessions: [{ id: 1, student_id: 1, title: 'اول', followups: [{ id: 1, text: 'پیگیری', reminder_id: 2 }], created_at: at(7) }],
  reminders: [{ id: 1, student_id: 1, package_id: 1, title: 'تمدید', created_at: at(7) }, { id: 2, student_id: 1, title: 'اقدام جلسه', source: 'session_followup', created_at: at(7) }],
});
const BASE = ['catalog', 'people', 'knowledge', 'settings', 'staff', 'work'];

test('wrapped, flat and server-export files are read; other files are refused', () => {
  const c = client();
  const doc = { students: [{ id: 1 }], package_types: [] };
  for (const file of [doc, { data: doc }, { app_data: doc }, { workspaces: [{ id: 'default', data: doc }] }]) assert.equal(c._sbiReadDocument(file).students.length, 1);
  for (const file of [null, [], 'x', {}, { data: {} }, { meta: {} }, { students: 'x' }]) assert.equal(c._sbiReadDocument(file), null);
  const counts = c._sbiCounts(source());
  assert.equal(counts.catalog[0].n, 4);
  assert.deepEqual(plain(counts.sales.map(part => part.n)), [3, 2, 2, 1]);
});

test('merge keeps every current row and never reuses a current id', () => {
  const before = target();
  const c = client(before);
  c.apply(source(), BASE);
  for (const key of ['package_types', 'students', 'packages', 'payments', 'instructions', 'financial_accounts', 'todos']) {
    for (const row of before[key]) assert.deepEqual(plain(c._db[key].find(item => item.id === row.id)), row, key);
    const ids = c._db[key].map(row => String(row.id));
    assert.equal(new Set(ids).size, ids.length, key);
  }
  assert.equal(c._db.meta.entitySingular, 'مشتری', 'the words the owner already chose stay');
  assert.equal(c._db.meta.voiceGlossary, 'لاته');
});

test('duplicate goods match by code, barcode or name; people match by phone or name', () => {
  const c = client(target());
  const report = c.apply(source(), BASE);
  assert.deepEqual(c._db.package_types.map(row => row.label), ['قهوه عربیکا', 'چای ایرانی', 'کیک شکلاتی']);
  assert.deepEqual(c._db.students.map(row => row.name), ['مینا', 'امید', 'سارا', 'پخش']);
  assert.deepEqual([report.add.package_types, report.dup.package_types, report.add.students, report.dup.students], [1, 3, 2, 2]);
  assert.deepEqual(report.sameName, ['اميد كاظمی']);
  assert.equal(c._db.financial_accounts.length, 2);
  const sara = c._db.students.find(row => row.name === 'سارا');
  assert.equal(sara.family_id, c._db.families[0].id);
  assert.equal(sara.wallet, 0, 'test wallet money must not arrive without its transactions');
});

test('importing the same file twice adds nothing, money rows included', () => {
  const c = client(target());
  const all = [...BASE, 'sales', 'costs', 'notes'];
  c.apply(source(), all);
  const sizes = Object.fromEntries(Object.entries(c._db).filter(([, rows]) => Array.isArray(rows)).map(([key, rows]) => [key, rows.length]));
  const again = c.apply(source(), all);
  assert.deepEqual(again.add, {});
  for (const [key, size] of Object.entries(sizes)) assert.equal(c._db[key].length, size, key);
  assert.equal(c._db.students.find(row => row.name === 'سارا').wallet, 30);
});

test('knowledge folders keep their tree under new ids and join folders with the same name', () => {
  const c = client(target());
  c.apply(source(), ['knowledge']);
  const byTitle = title => c._db.instructions.filter(row => row.title === title);
  const pathOf = row => { const out = []; for (let at = row; at; at = c._db.instructions.find(item => item.id === at.parent_id)) out.unshift(at.title); return out.join('/'); };
  assert.equal(pathOf(byTitle('پاسخ مشتری')[0]), 'عمومی/آموزش/پاسخ مشتری');
  assert.equal(pathOf(byTitle('عمیق')[0]), 'عمومی/فروش/زیرپوشه/عمیق');
  assert.equal(byTitle('عمومی').length, 1);
  assert.equal(byTitle('فروش').length, 1);
  assert.deepEqual(plain(byTitle('پاسخ مشتری')[0].attachments), []);
  // حساب قدیمی بی‌دسته: پوشه ریشه زیر «عمومی» می‌رود، وگرنه در صفحه دیده نمی‌شود. حلقه هم برنامه را گیر نمی‌اندازد.
  const old = client(target());
  old.apply({ instructions: [{ id: 5, parent_id: null, type: 'category', title: 'قدیمی' }, { id: 6, parent_id: 7, type: 'category', title: 'الف' }, { id: 7, parent_id: 6, type: 'category', title: 'ب' }] }, ['knowledge']);
  assert.equal(old._db.instructions.find(row => row.title === 'قدیمی').parent_id, 1);
  assert.equal(old._db.instructions.length, 6);
});

test('stock is zeroed on request, otherwise it arrives as one opening move; existing stock is untouched', () => {
  for (const [zeroStock, qty, moves] of [[true, 0, 0], [false, 25, 1]]) {
    const c = client(target());
    c.apply(source(), ['catalog'], { zeroStock });
    const cake = c._db.package_types.find(row => row.label === 'کیک شکلاتی');
    assert.deepEqual([cake.stock_qty, cake.track_stock, cake.min_stock, c._db.stock_moves.length], [qty, true, 3, moves]);
    if (moves) assert.deepEqual([c._db.stock_moves[0].type_id, c._db.stock_moves[0].delta, c._db.stock_moves[0].reason], [cake.id, 25, 'opening']);
    assert.equal(c._db.package_types[0].stock_qty, 7);
  }
});

test('unticked transactions stay out', () => {
  const c = client(target());
  c.apply(source(), BASE);
  assert.equal(c._db.packages.length, 1);
  assert.equal(c._db.payments.length, 1);
  for (const key of ['wallet_tx', 'invoices', 'expenses', 'purchases', 'sessions', 'reminders']) assert.equal((c._db[key] || []).length, 0, key);
  // یادآوری تمدید بدون فروشش یتیم می‌شود؛ یادآوری مستقل می‌آید.
  const notes = client(target());
  const report = notes.apply(source(), ['notes']);
  assert.deepEqual(plain(notes._db.reminders.map(row => row.title)), ['اقدام جلسه']);
  assert.equal(report.orphan, 1);
  assert.equal(notes._db.sessions[0].followups[0].reminder_id, notes._db.reminders[0].id);
});

test('ticked transactions bring what they need and every reference points to the right row', () => {
  const c = client(target());
  assert.deepEqual([...c._sbiPick(new Set(), 'sales', true)].sort(), ['catalog', 'people', 'sales']);
  assert.deepEqual([...c._sbiPick(new Set(['catalog', 'people', 'sales', 'costs', 'notes']), 'catalog', false)].sort(), ['notes', 'people']);
  const report = c.apply(source(), [...BASE, 'sales', 'costs', 'notes']);
  const one = (key, test) => c._db[key].find(test);
  const cake = one('package_types', row => row.label === 'کیک شکلاتی'), sara = one('students', row => row.name === 'سارا'), supplier = one('students', row => row.name === 'پخش');
  const cash = one('financial_accounts', row => row.name === 'صندوق'), sale = one('packages', row => row.total_amount === 160), fromInvoice = one('packages', row => row.total_amount === 70);
  assert.deepEqual([sale.student_id, sale.type_id, sale.staff_id], [sara.id, cake.id, c._db.staff[0].id]);
  assert.deepEqual([fromInvoice.student_id, fromInvoice.type_id, fromInvoice.invoice_id], [2, 1, undefined], 'matched rows are used, the numbered invoice link is not');
  const [, pay, invoicePay] = c._db.payments;
  assert.deepEqual([pay.student_id, pay.package_id, pay.account_id], [sara.id, sale.id, cash.id]);
  assert.deepEqual([invoicePay.student_id, invoicePay.package_id, invoicePay.allocations], [2, fromInvoice.id, undefined]);
  assert.deepEqual([c._db.purchases[0].supplier_id, c._db.purchases[0].items[0].type_id], [supplier.id, cake.id]);
  const paid = c._db.expenses[0];
  assert.deepEqual([paid.supplier_id, paid.purchase_id, paid.supplier_payment_id, paid.account_id], [supplier.id, c._db.purchases[0].id, paid.id, cash.id]);
  assert.equal(one('reminders', row => row.title === 'تمدید').package_id, sale.id);
  const task = one('todos', row => row.title === 'سفارش شیر');
  assert.deepEqual([task.student_id, task.assignee_id, task.goal_id], [sara.id, c._db.staff[0].id, c._db.goals[0].id]);
  assert.deepEqual([c._db.habit_logs[0].habit_id, c._db.habit_logs[0].id], [c._db.habits[0].id, c._db.habits[0].id + '__1405/10/01']);
  assert.deepEqual([c._db.invoices.length, c._db.invoices[0].status, c._db.invoices[0].student_id, c._db.invoices[0].lines[0].type_id], [1, 'draft', String(sara.id), String(cake.id)]);
  assert.deepEqual([report.orphan, report.finalInvoices, sara.wallet, c._db.students[0].wallet], [1, 1, 30, 40]);
  assert.equal(c._db.package_types[0].stock_qty, 7, 'an imported sale does not change stock');
  assert.ok(c._db.packages.every(row => c._db.students.some(person => person.id === row.student_id) && c._db.package_types.some(type => type.id === row.type_id)));
});

test('no secret, login or foreign user id is copied', () => {
  const c = client(target());
  c.apply(source(), [...BASE, 'sales', 'costs', 'notes']);
  const text = JSON.stringify(c._db);
  for (const leak of ['SECRET', 'user-test', 'login@test.example', 'n@test.example', 'ev1']) assert.ok(!text.includes(leak), leak);
  const task = c._db.todos.find(row => row.title === 'سفارش شیر');
  assert.deepEqual([task.owner_id, task.created_by, task.sync_gcal], ['me', 'me', false]);
  assert.equal(c._db._gdrive_token, undefined);
  assert.equal(c._db.invoice_settings.store_name, 'فروشگاه نمونه');
  // مشخصات فیش موجود با شماره کارت حساب دیگر قاطی نمی‌شود.
  const own = client({ ...target(), invoice_settings: { store_name: 'اصلی' } });
  own.apply(source(), ['settings']);
  assert.deepEqual(plain(own._db.invoice_settings), { store_name: 'اصلی' });
});

test('replace changes only the chosen sections and keeps rows that others still use', () => {
  const db = target();
  db.package_types.push({ id: 3, label: 'کالای بی‌استفاده' });
  db.goals.push({ id: 8, title: 'هدف قبلی' });
  const c = client(db);
  const report = c.apply(source(), ['catalog', 'work'], { mode: 'replace', zeroStock: true });
  assert.deepEqual(c._db.package_types.map(row => row.id).slice(0, 2), [1, 2]);
  assert.ok(!c._db.package_types.some(row => row.id === 3));
  assert.equal(c._db.package_types[0].label, 'یک نام دیگر');
  assert.equal(c._db.package_types.find(row => row.label === 'کیک شکلاتی').stock_qty, 0);
  assert.equal(c._db.packages[0].type_id, 1);
  assert.deepEqual([c._db.students.length, c._db.instructions.length], [2, 3]);
  assert.deepEqual(c._db.todos.map(row => row.title), ['سفارش شیر']);
  assert.deepEqual(c._db.goals.map(row => row.title), ['رشد']);
  assert.deepEqual([report.remove.package_types, report.remove.todos, report.remove.goals], [1, 1, 1]);
  assert.ok(c._db._deletedItems.selective_replace['package_types|3']);
  // مشتری دارای فروش می‌ماند و با فروش‌های فاکتور قطعی کاری نداریم.
  const people = client({ ...target(), students: [...target().students, { id: 5, name: 'بی‌سابقه' }], packages: [{ id: 1, student_id: 2, type_id: 1, invoice_id: 'f', created_at: at(2) }], payments: [{ id: 1, student_id: 1, amount: 5, created_at: at(2) }], invoices: [{ id: 'f', status: 'final', package_ids: [1], student_id: '2' }] });
  people.apply(source(), ['sales'], { mode: 'replace' });
  assert.ok(!people._db.students.some(row => row.id === 5));
  assert.ok(people._db.packages.some(row => row.invoice_id === 'f') && people._db.invoices.some(row => row.id === 'f'));
  assert.ok(people._db.packages.every(row => people._db.students.some(person => person.id === row.student_id)));
});

test('replace never wipes a section that is empty or was not loaded in the file', () => {
  const c = client(target());
  c.apply({ packages: [{ id: 1, student_id: null, created_at: at(6) }], students: [{ id: 9, name: 'تازه' }] }, ['sales'], { mode: 'replace' });
  assert.equal(c._db.package_types.length, 2);
  const partial = client({ ...target(), goals: [{ id: 8, title: 'هدف قبلی' }] });
  partial.apply({ todos: [{ id: 1, title: 'الف' }], _loadedParts: ['todos'], _availableParts: ['todos', 'goals'] }, ['work'], { mode: 'replace' });
  assert.equal(partial._db.goals.length, 1);
});

test('only the account owner can start it, and the money sections close when currencies differ', async () => {
  const c = client(target());
  c.team = { ownerUserId: 'o' };
  await c.openSelectiveBackupImport();
  assert.deepEqual(c.calls.toasts, ['این کار فقط برای صاحب حساب است']);
  assert.match(app, /\$\{!_teamAccessSession\(\) \? '<button class="btn btn-ghost" onclick="openSelectiveBackupImport\(\)">/);
  assert.match(app, /'openSelectiveBackupImport'\n\]\.forEach\(name => _tpLazyFor\('app-finance\.js', name\)\)/);
  assert.match(finance, /otherMoney && section\.money/);
  const review = finance.match(/async function _sbiReview\(\) \{[\s\S]*?\n\}/)[0];
  assert.ok(review.indexOf('_sbiSafetyVersion()') < review.indexOf('_sbiCommit(plan)'), 'the safety version comes first');
  assert.match(review, /if \(!version \|\| stopped\(\)\)[^\n]*return; \}/);
  assert.ok(TP_GUIDE.find(row => row.id === 'backup').steps.some(step => step.includes('انتقال انتخابی از فایل پشتیبان')));
});

test('the server accepts a large replace only for rows the owner named', () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({ id: i + 1 }));
  const patch = scalars => ({ collections: { package_types: { upsert: [{ id: 99 }], delete: rows.map(row => String(row.id)) } }, scalars });
  assert.equal(patchLooksDestructive({ package_types: rows }, patch({})), true);
  const named = Object.fromEntries(rows.map(row => ['package_types|' + row.id, at(8)]));
  assert.equal(patchLooksDestructive({ package_types: rows }, patch({ _deletedItems: { selective_replace: named } })), false);
  assert.equal(patchLooksDestructive({ package_types: rows }, patch({ _deletedItems: { selective_replace: { 'package_types|1': at(8) } } })), true);
});

test('going back to the safety version is final on every device', () => {
  // ردیف ۱ و ۲ را «جایگزینی» حذف کرده، ردیف ۹ را آورده؛ بعد نسخه قبل برگردانده می‌شود.
  const deletedAt = at(8), restoredAt = at(9);
  const current = { package_types: [{ id: 9, backup_ref: 'x' }, { id: 10 }], _deletedItems: { package_types: { 1: deletedAt, 2: deletedAt }, selective_replace: { 'package_types|1': deletedAt, 'package_types|2': deletedAt } } };
  const restored = settleSelectiveImportRestore(current, { package_types: [{ id: 1 }, { id: 2 }] }, restoredAt);
  assert.deepEqual(restored._deletedItems, { package_types: { 9: restoredAt }, selective_replace: { 'package_types|9': restoredAt } }, 'only the imported row is blocked');
  assert.deepEqual(restored._restoredItems, { 'package_types|1': restoredAt, 'package_types|2': restoredAt });
  // دستگاه عقب‌مانده: حذف قدیمی رد می‌شود، حذف تازه بعد از برگرداندن پذیرفته می‌شود.
  const stale = { collections: { package_types: { upsert: [], delete: ['1', '2'] } }, scalars: { _deletedItems: { package_types: { 1: deletedAt, 2: at(10) } } } };
  assert.deepEqual(withoutStaleDeletes(stale, restored._restoredItems).collections.package_types.delete, ['2']);
  const merged = mergeAndApplyDeletedItems(restored, { package_types: restored.package_types, _deletedItems: plain(current._deletedItems) });
  assert.equal(merged._deletedItems.package_types[1], undefined);
  assert.equal(merged._restoredItems['package_types|1'], restoredAt);
  // نسخه‌ای که ربطی به انتقال ندارد مثل قبل برمی‌گردد.
  assert.deepEqual(settleSelectiveImportRestore({ students: [{ id: 5 }], _deletedItems: { students: { 1: deletedAt } } }, { students: [{ id: 1 }] }), { students: [{ id: 1 }], _deletedItems: {} });

  const c = vm.createContext({ BUSINESS_PAGINATED_KEYS: [] });
  vm.runInContext(['_dropRevivedTombstones', '_withoutReplacedRows', '_recordDeletedItems'].map(fn).join('\n'), c);
  const device = { _deletedItems: { ...plain(current._deletedItems), todos: { 3: deletedAt, 4: at(10) } }, _deletedTodoIds: ['3', '4'] };
  c._dropRevivedTombstones(device, { ...restored._restoredItems, 'todos|3': restoredAt, 'todos|4': restoredAt });
  assert.deepEqual(plain(device), { _deletedItems: { package_types: {}, selective_replace: {}, todos: { 4: at(10) } }, _deletedTodoIds: ['4'] });
  assert.deepEqual(plain(c._withoutReplacedRows('package_types', [{ id: 1 }, { id: 9 }], restored._deletedItems)), [{ id: 1 }]);
  c._db = { _restoredItems: { 'staff|1': '2999-01-01T00:00:00.000Z' } };
  c._recordDeletedItems('staff', 1);
  assert.ok(c._db._deletedItems.staff[1] > '2999-01-01T00:00:00.000Z', 'a slow clock must not undo a new delete');
  assert.match(fn('_writeServerSyncBaseline'), /_deletedItems\?\.\[key\] \|\| \{\}\)\.forEach\(id => \{ delete hashes/);
});

test('safety version, large replace and restore on a real server; a teammate is refused', async t => {
  const Database = require('better-sqlite3');
  const { sign } = require('../utils/jwt');
  const { ensureAccountTrashSchema } = require('../utils/accountTrash');
  const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
  const { ensureDocumentStoreSchema, writeWorkspaceDocument } = require('../utils/documentStore');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-selective-'));
  const file = path.join(dir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner', is_active INTEGER DEFAULT 1, token_version INTEGER DEFAULT 0,
    business_name TEXT, business_type TEXT, plan TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  ensureAccountTrashSchema(db); ensureTeamAccessSchema(db); ensureDocumentStoreSchema(db);
  for (const id of ['owner', 'other']) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, id + '@example.test', 'x', id);
  const list = (n, make) => Array.from({ length: n }, (_, i) => make(i + 1));
  writeWorkspaceDocument(db, workspaceStorageKey('owner', 'default'), {
    package_types: list(30, id => ({ id, label: 'کالا ' + id })), todos: list(30, id => ({ id, title: 'کار ' + id, created_at: at(1), updated_at: at(1) })), students: [{ id: 1, name: 'مینا' }],
  }, { replaceAll: true });
  db.close();
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), DB_PATH: file, DB_SNAPSHOT_DISABLED: '1', STORAGE_ROOT: path.join(dir, 'storage'), LOG_DIR: path.join(dir, 'logs') } });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => (child.exitCode == null ? child.once('exit', resolve) : resolve()));
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const call = async (user, url, method = 'GET', body) => {
    const res = await fetch(`http://127.0.0.1:${port}/api/data/owner${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${sign({ id: user })}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(`http://127.0.0.1:${port}/api/health`).then(res => res.ok, () => false);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'server did not start');
  assert.equal((await call('other', '/versions', 'POST', {})).status, 403);
  const saved = await call('owner', '/versions', 'POST', {});
  assert.equal(saved.status, 200);
  assert.equal((await call('owner', '/versions', 'POST', {})).body.version.id, saved.body.version.id, 'the same state is not stored twice');
  const { etag } = (await call('owner', '/status')).body;
  const ids = list(30, id => String(id));
  const marks = Object.fromEntries(['package_types', 'todos'].flatMap(key => ids.map(id => [key + '|' + id, at(8)])));
  const change = { package_types: { upsert: [{ id: 501, label: 'تازه' }], delete: ids }, todos: { upsert: [], delete: ids } };
  assert.equal((await call('owner', '/delta', 'POST', { base_etag: etag, collections: change })).body.error, 'destructive_overwrite_blocked');
  const done = await call('owner', '/delta', 'POST', { base_etag: etag, collections: change, scalars: { _deletedItems: { selective_replace: marks } } });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  const after = (await call('owner', '')).body.data;
  const total = async key => (await call('owner', `/${key}?limit=100`)).body.items.length;
  assert.deepEqual([after.package_types.map(row => row.id), await total('todos'), await total('students')], [[501], 0, 1]);
  assert.ok(after._deletedItems.selective_replace['package_types|1'], 'the other device needs the same list');
  assert.equal((await call('owner', `/versions/${saved.body.version.id}/restore`, 'POST', {})).status, 200);
  assert.deepEqual([(await call('owner', '')).body.data.package_types.length, await total('todos')], [30, 30]);
});
