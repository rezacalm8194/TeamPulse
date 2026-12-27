'use strict';

// مانده اول دوره در «افزودن گروهی با Excel» مشتریان. همه نام‌ها و مبلغ‌ها ساختگی‌اند.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const XLSX = require('../../xlsx.full.min.js');

const read = f => fs.readFileSync(path.join(__dirname, '../../', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), finance = read('app-finance.js');
const fn = (src, name) => {
  const m = src.match(new RegExp('^(?:async )?function ' + name + '\\(.*(?:\\}$|[\\s\\S]*?^\\})', 'm'));
  assert.ok(m, name);
  return m[0];
};
const api = (name, arg = 'payload') => {
  const start = app.indexOf(`    ${name}: (${arg})=>{`);
  assert.ok(start > 0, name);
  return app.slice(start, app.indexOf('\n    },', start) + 7);
};
const block = name => { const i = app.indexOf(`const ${name}=[`); return app.slice(i, app.indexOf('];', i) + 2); };
const plain = v => JSON.parse(JSON.stringify(v));

function setup({ students = [], packages = [], wallet_tx = [], payments = [], perm = true, currency = 'تومان', audience = 'customer', signedIn = false, fresh = true } = {}) {
  const queue = [], toasts = [], confirms = [];
  const ctx = {
    console, structuredClone, queue, toasts, confirms,
    _db: { students, packages, wallet_tx, payments, purchases: [], sessions: [], reminders: [], topics: [], key_events: [], archive_columns: [], archive_categories: [], archive_relationship_statuses: [], meta: {}, _nextId: {} },
    _studentBeforeEdit: () => null, _stampStudentEdit() {}, _save() {}, _P: async v => v, _tpTimeBasedId: () => 1000,
    enDigits: v => String(v ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)), fa: String, fmt: n => Number(n).toLocaleString('en'), escapeHtml: String,
    _tpPhoneCanonical: v => String(v || '').trim(), _isClientStudent: s => s.is_client !== false, _teamPerm: () => perm, _mainCurrency: () => currency, _curLabel: () => currency,
    _bumpCollectionNextId: () => 1, _invoiceText: v => v, _formatJalali: () => '1405/10/06', _todayJalali: () => [], _invalidateStudentRelIndex() {}, _reconcileStudentPaymentReminders() {},
    _enqueueDurableBusinessDeltas: (c, rows, op = 'upsert') => rows.forEach(r => queue.push([c, String(r.id), op])),
    _tpEnsureChunk: async () => {}, _ensureCompleteBusinessParts: async () => {}, _businessPartCompleteAndFresh: () => fresh, _sbUser: signedIn ? { id: 1 } : null,
    _ensureFinancePartsFreshForDecision: async () => true, BUSINESS_PAGINATED_KEYS: [], _importProgress: async () => {}, _importPushToServer: async () => true,
    _importDoneToast: t => toasts.push(t), showToast: t => toasts.push(t), tpConfirm: async t => { confirms.push(t); return true; },
    closeModal() {}, goStudentSection() {}, renderStudents: async () => {}, currentStudentAccountSearch: () => '', document: { getElementById: () => null, querySelector: () => null },
    stuCatFilter: '', stuLevelFilter: '', stuQuietDays: 0, stuChip: '', ARCHIVE_UNDO_DAYS: 3,
    archiveImportAudience: audience, archiveImportDupMode: 'update', archiveImportMatrix: [], archiveImportHeaderIndex: 0, archiveImportMap: [],
    archiveImportRaw: [], archiveImportMoney: '', archiveImportSaving: false, archiveImportFileName: 'اشخاص.xls',
  };
  ctx._teamAccessSession = () => null;
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext([
    ...['ARCHIVE_IMPORT_TARGETS', 'ARCHIVE_IMPORT_MONEY_TARGETS'].map(block),
    app.match(/^const ARCHIVE_DEFAULT_COLUMNS = .*$/m)[0], app.match(/^const _STUDENT_TOMBSTONE_RELATIONS = .*$/m)[0],
  ].join('\n').replace(/^const /gm, 'var ') + '\n' + [
    'archiveHeaderKey', 'archiveFieldForHeader', 'normalizeArchiveColumns', '_importCellText', '_importIsTotalRow', '_importIsFooterRow', '_importCleanName', '_partyImportReportRole', '_importMoneyHint', '_stockParseQty', '_partyImportMoney', '_partyImportSide',
    '_nextId', '_idAllocator', '_partyRoles', '_recordDeletedItems', '_idsRelatedToStudents', '_recordStudentAndRelatedDeletions',
    '_archiveImportMoneyAllowed', '_archiveImportTargets', '_archiveImportIsMoneyTarget', '_archiveImportMoneyKind', '_archiveImportMoneyCell', '_archiveImportResolveMoney', '_archiveImportMoneyUnit',
    '_archiveImportOpening', '_archiveImportOpeningOwners', '_archiveImportLooksLikeSuppliers', '_archiveImportSuppliersHtml', '_archiveImportFooterCheck', '_archiveImportFooterHtml', '_archiveImportMoneyPlan', '_archiveImportMoneyHtml', '_archiveImportFilled', '_archiveImportGuessHeader', '_archiveImportGuessTarget', '_archiveLooksLikePhone',
    '_archiveImportColumnDefs', '_archiveImportResetMap', '_archiveImportBuild', '_archivePhoneKey', '_archiveImportDuplicates', '_archiveImportPlan', '_archiveImportLooksLikeCustomers',
    'setArchiveImportAudience', 'setArchiveImportTarget', 'setArchiveImportMoney', '_archiveImportCommitOpenings', '_commitCustomerImport', 'commitArchiveImport', '_saveCustomerImport', '_archiveImportTouchedIds', '_archiveImportOpeningRows', '_archiveLastImport', '_archiveImportDropOpenings', 'undoCustomerImport',
  ].map(n => fn(app, n)).join('\n') + ['_importSourceOf', '_partyImportCommit'].map(n => fn(finance, n)).join('\n')
    + `\nfunction renderArchiveImportAudience(){} function renderArchiveImportMapping(){}
    window.api={students:{${api('updateCustomersFromImport')}${api('addArchivedBulk')}${api('bulkArchiveAction', 'p')}}};`, ctx);
  ctx.load = (matrix, raw = []) => { ctx.archiveImportMatrix = matrix; ctx.archiveImportRaw = raw; ctx.archiveImportDupMode = 'update'; ctx._archiveImportResetMap(); };
  ctx.targets = () => Object.fromEntries(ctx.archiveImportMap.map(m => [m.label, m.target]));
  ctx.run = async matrix => { ctx.load(matrix); await ctx._commitCustomerImport(ctx._archiveImportPlan()); };
  ctx.bal = name => { const s = ctx._db.students.find(x => [x.name, x.lname].filter(Boolean).join(' ') === name); return ctx._db.packages.filter(p => p.student_id === s.id).reduce((n, p) => n + p.total_amount + p.initial_cost, 0) - (s.wallet || 0); };
  return ctx;
}
const net = (ctx, header, row) => { ctx.load([header, row]); const o = ctx._archiveImportPlan().add[0].opening; return o.bad ? 'bad' : o.net; };

test('the balance columns of Holoo, Mahak and Sepidar reports are found; turnover is not a balance', () => {
  const c = setup();
  const row = n => ['علی رضایی', ...Array(n).fill('100')];
  c.load([['عنوان سرفصل', 'مانده', 'تشخيص'], ['علی رضایی', '100', 'بد']]);
  assert.deepEqual(c.targets(), { 'عنوان سرفصل': 'full_name', 'مانده': 'opening_balance', 'تشخيص': 'opening_side' });
  c.load([['نام طرف حساب', 'گردش بدهکار', 'گردش بستانکار', 'مانده بدهکار', 'مانده بستانکار'], row(4)]);
  assert.deepEqual(Object.values(c.targets()), ['full_name', 'custom', 'custom', 'opening_debit', 'opening_credit']);
  c.load([['طرف حساب', 'بدهکار', 'بستانکار', 'مانده بدهکار (ریال)', 'مانده بستانکار (ریال)'], row(4)]);
  assert.deepEqual(Object.values(c.targets()), ['full_name', 'custom', 'custom', 'opening_debit', 'opening_credit']);
  c.load([['نام', 'بدهی', 'طلبکار', 'سقف بدهی', 'تاریخ مانده'], row(4)]);
  assert.deepEqual(Object.values(c.targets()), ['name', 'opening_debit', 'opening_credit', 'custom', 'custom']);
  c.load([['نام', 'مانده حساب', 'مانده اول دوره'], row(2)]);
  assert.deepEqual(Object.values(c.targets()), ['name', 'opening_balance', 'custom']);
});

test('«بدهکار/بستانکار» next to «مانده» is used only when it is the same balance', () => {
  const c = setup(), head = ['نام', 'بدهکار', 'بستانکار', 'مانده', 'تشخیص'];
  c.load([head, ['علی', '500', '0', '500', 'بد'], ['رضا', '0', '200', '200', 'بس']]);
  assert.deepEqual(Object.values(c.targets()), ['name', 'opening_debit', 'opening_credit', 'custom', 'custom']);
  c.load([head, ['علی', '500', '100', '900', 'بد'], ['رضا', '0', '200', '200', 'بس']]);
  assert.deepEqual(Object.values(c.targets()), ['name', 'custom', 'custom', 'opening_balance', 'opening_side']);
});

test('money targets exist only for current customers and people with finance access', () => {
  const file = [['نام', 'مانده'], ['علی', '100']];
  for (const opts of [{ perm: false }, { audience: 'lead' }, { audience: '' }]) {
    const c = setup(opts);
    c.load(file);
    assert.equal(c._archiveImportTargets().some(([v]) => v.startsWith('opening_')), false);
    assert.equal(c.targets()['مانده'], 'custom');
    assert.equal(c._archiveImportPlan().money.active, false);
  }
  const c = setup({ audience: '' });
  c.load([['عنوان', 'مانده', 'یادداشت'], ['علی', '100', 'x']]);
  c.setArchiveImportTarget(2, 'description');
  c.setArchiveImportAudience('customer');
  assert.deepEqual(Object.values(c.targets()), ['full_name', 'opening_balance', 'description']);
  c.setArchiveImportTarget(1, 'opening_debit');
  c.setArchiveImportAudience('lead');
  assert.deepEqual(Object.values(c.targets()), ['custom', 'custom', 'description']);
});

test('a balance column that is empty at the top of a long report is still read', () => {
  const c = setup();
  c.load([['نام', 'مانده بدهکار', 'مانده بستانکار'], ...Array.from({ length: 80 }, (_, i) => ['الف' + i, '10', '']), ['ب', '', '70']]);
  assert.equal(c.targets()['مانده بستانکار'], 'opening_credit');
  assert.equal(c._archiveImportPlan().money.credit, 7);
});

test('rial becomes toman, and بد/بس, minus and parentheses give the direction', () => {
  const c = setup(), H = ['نام', 'مانده'];
  assert.equal(net(c, H, ['علی', '25,000,000']), 2500000);
  assert.equal(net(c, H, ['علی', '۲۵٬۰۰۰٬۰۰۰ بس']), -2500000);
  assert.equal(net(c, H, ['علی', 'بد 1,000']), 100);
  assert.equal(net(c, H, ['علی', '1,000 بستانکار']), -100);
  assert.equal(net(c, H, ['علی', '(1,000)']), -100);
  assert.equal(net(c, H, ['علی', '-1,000']), -100);
  assert.equal(net(c, H, ['علی', '1,000-']), -100);
  assert.equal(net(c, H, ['علی', '-']), 0);
  assert.equal(net(c, H, ['علی', 'نامشخص']), 'bad');
  assert.equal(net(c, ['نام', 'مانده', 'تشخیص'], ['علی', '1000', 'بس']), -100);
  assert.equal(net(c, ['نام', 'مانده', 'تشخیص'], ['علی', '1000', '؟']), 'bad');
  assert.equal(net(c, ['نام', 'مانده بدهکار', 'مانده بستانکار'], ['علی', '1000', '4000']), -300);
  assert.equal(net(c, ['نام', 'مانده بدهکار'], ['علی', '-1000']), 'bad');
});

test('the unit is guessed as rial unless the file says toman, and the user can change it', () => {
  const c = setup();
  assert.equal(net(c, ['نام', 'مانده (تومان)'], ['علی', '1000']), 1000);
  assert.equal(net(c, ['نام', 'مانده'], ['علی', '1000 تومان']), 1000);
  assert.equal(net(c, ['نام', 'مانده'], ['علی', '1000']), 100);
  c.setArchiveImportMoney('toman');
  assert.equal(net(c, ['نام', 'مانده'], ['علی', '1000']), 1000);
  assert.equal(net(setup({ currency: 'درهم' }), ['نام', 'مانده'], ['علی', '1000']), 1000, 'another main currency is never divided');
});

test('real workbook cells: huge amounts and negatives hidden by the format keep their exact value', () => {
  const ws = XLSX.utils.aoa_to_sheet([['نام', 'مانده'], ['علی', 123456789010], ['رضا', -5000]]);
  ws.B3.z = '#,##0;#,##0';
  const wb = XLSX.read(XLSX.write({ SheetNames: ['a'], Sheets: { a: ws } }, { type: 'buffer', bookType: 'biff8' }), { type: 'buffer' });
  const get = raw => XLSX.utils.sheet_to_json(wb.Sheets.a, { header: 1, defval: '', raw, blankrows: false });
  const c = setup();
  c.load(get(false), get(true));
  assert.deepEqual(plain(c._archiveImportPlan().add.map(r => r.opening.net)), [12345678901, -500]);
  assert.match(c._archiveImportMoneyHtml(c._archiveImportPlan().money), /123,456,789,010/, 'the preview shows the real number, not 1.2E+11');
});

const FILE = [
  ['ردیف', 'عنوان سرفصل', 'مانده', 'تشخیص'],
  ['1', 'علی رضایی', '25,000,000', 'بد'], ['2', 'سارا احمدی', '8,000,000', 'بس'], ['3', 'حسن', '0', '-'],
  ['', '', '', ''], ['ردیف', 'عنوان سرفصل', 'مانده', 'تشخیص'], ['', 'جمع کل', '33,000,000', ''], ['', 'جمع بدهکاران', '25,000,000', ''], ['', 'Total', '33,000,000', ''], ['', '', '33,000,000', ''],
];

test('debtors get an opening sale, creditors a wallet credit, settled people nothing', async () => {
  const c = setup();
  c.load(FILE);
  const plan = c._archiveImportPlan();
  assert.deepEqual([plan.add.length, plan.nameless], [3, 1]);
  assert.deepEqual([plan.money.debtors, plan.money.debit, plan.money.creditors, plan.money.credit, plan.money.settled], [1, 2500000, 1, 800000, 1]);
  const html = c._archiveImportMoneyHtml(plan.money);
  for (const text of ['ریال (تبدیل خودکار به تومان)', '2,500,000', '800,000', '25,000,000 بد']) assert.ok(html.includes(text), text);
  await c._commitCustomerImport(plan);
  const db = c._db, batch = db.meta.archive_last_import.batch;
  assert.deepEqual(db.students.map(s => s.name), ['علی', 'سارا', 'حسن']);
  assert.equal(db.packages.length, 1);
  const { student_id, total_amount, initial_cost, opening_balance, type_label, import_batch, note, currency, start_date } = db.packages[0];
  assert.deepEqual([student_id, total_amount, initial_cost, opening_balance, type_label, import_batch, note, currency, start_date],
    [db.students[0].id, 0, 2500000, true, 'مانده اول دوره', batch, 'مانده اول دوره (ورود از اکسل)', 'تومان', '1405/10/06'], 'initial_cost, so it is never counted as a sale');
  assert.equal(db.wallet_tx.length, 1);
  assert.deepEqual([db.wallet_tx[0].student_id, db.wallet_tx[0].delta, db.wallet_tx[0].opening_balance, db.wallet_tx[0].import_batch], [db.students[1].id, 800000, true, batch]);
  assert.deepEqual(db.students.map(s => s.wallet), [0, 800000, 0]);
  assert.equal(db.archive_columns.some(x => /مانده|تشخیص/.test(x)), false, 'no frozen copy of the balance');
  const queued = c.queue.map(q => q.join(':'));
  for (const id of [`packages:${db.packages[0].id}:upsert`, `wallet_tx:${db.wallet_tx[0].id}:upsert`, `students:${db.students[0].id}:upsert`, `students:${db.students[1].id}:upsert`]) assert.ok(queued.includes(id), id);
});

test('importing again adds no second balance, whichever import made the first one', async () => {
  const c = setup();
  await c.run(FILE);
  c.load(FILE);
  assert.equal(c._archiveImportPlan().money.kept, 2);
  await c.run(FILE);
  assert.deepEqual([c._db.students.length, c._db.packages.length, c._db.wallet_tx.length, c.bal('علی رضایی'), c.bal('سارا احمدی')], [3, 1, 1, 2500000, -800000]);
  assert.match(c.toasts.at(-1), /مانده قبلی 2 نفر حفظ شد/);
  assert.equal(c._archiveLastImport('customer').openingCount, 2, 'an import that changed nothing keeps the undo of the first one');
  // مانده قبلی از راهنمای انتقال و در جهت دیگر هم مانع است؛ ردیف چک‌های باز نه.
  const person = id => ({ id, name: 'م' + id, lname: '', phone: '', archived: false, archive_data: {}, wallet: 0 });
  const d = setup({ students: [person(1), person(2)], wallet_tx: [{ id: 1, student_id: 1, delta: 5, opening_balance: true }], packages: [{ id: 1, student_id: 2, total_amount: 0, initial_cost: 9, opening_balance: true, opening_cheques: true }] });
  await d.run([['نام', 'مانده'], ['م1', '100'], ['م2', '100']]);
  assert.deepEqual(plain(d._db.packages.map(p => [p.student_id, p.initial_cost])), [[2, 9], [2, 10]]);
});

test('customers imported earlier without balances get them from the same file; prior activity is flagged', async () => {
  const c = setup({ students: [{ id: 1, name: 'علی', lname: 'رضایی', phone: '', archived: false, archive_data: {}, wallet: 0 }], payments: [{ id: 1, student_id: 1, amount: 5 }] });
  c.load(FILE);
  assert.equal(c._archiveImportPlan().money.alreadyUsed, 1);
  await c.run(FILE);
  assert.deepEqual([c._db.students.length, c.bal('علی رضایی')], [3, 2500000]);
});

test('balances are not saved for existing people until the full history is here', async () => {
  const c = setup({ signedIn: true, fresh: false, students: [{ id: 1, name: 'علی', lname: 'رضایی', phone: '', archived: false, archive_data: {} }] });
  await c.run(FILE);
  assert.deepEqual([c._db.students.length, c._db.packages.length], [1, 0]);
  assert.equal(c.archiveImportSaving, false);
});

test('a double click saves the file once', async () => {
  const c = setup();
  c.load(FILE);
  const plan = c._archiveImportPlan();
  await Promise.all([c._commitCustomerImport(plan), c._commitCustomerImport(plan)]);
  assert.deepEqual([c._db.students.length, c._db.packages.length], [3, 1]);
});

test('the balance of a skipped duplicate row is reported, not lost silently', () => {
  const c = setup();
  c.load([['نام', 'موبایل', 'مانده'], ['علی', '09120000001', '1000'], ['علی شعبه دو', '09120000001', '3000']]);
  const { money, skipped } = c._archiveImportPlan();
  assert.deepEqual([skipped, money.debit, money.lost, money.lostSum], [1, 100, 1, 300]);
  assert.match(c._archiveImportMoneyHtml(money), /1 ردیف تکراری ثبت نمی‌شود/);
});

test('rows without a name never become customers; leads may have only a phone; a business name is enough', () => {
  const file = [['نام', 'نام مجموعه', 'موبایل', 'شهر'], ['', '', '09120000001', ''], ['', '', '', 'یزد'], ['', 'گالری آبی', '', ''], ['جمعه', '', '', '']];
  const names = c => { c.load(file); return plain(c._archiveImportPlan().add.map(r => r.name || r.phone || r.organization_name)); };
  assert.deepEqual(names(setup()), ['گالری آبی', 'جمعه']);
  assert.deepEqual(names(setup({ audience: 'lead' })), ['09120000001', 'گالری آبی', 'جمعه']);
});

test('the total read is compared with the total row of the file, before saving', () => {
  const c = setup(), H = ['ردیف', 'نام', 'مانده', 'تشخیص'], P = [['1', 'علی', '1,000,005', 'بد'], ['2', 'سارا', '300,000', 'بس']];
  const check = (...rows) => { c.load(rows); const p = c._archiveImportPlan(); return [p.money.footer && p.money.footer.ok, c._archiveImportMoneyHtml(p.money)]; };
  assert.equal(check(H, ...P)[0], null, 'no total row, no message');
  assert.equal(check(H, ...P, ['', 'جمع کل', '700,005', 'بد'])[0], true, 'net total');
  assert.equal(check(H, ...P, ['', '', '1,300,005', ''])[0], true, 'gross total in a last row without words');
  assert.equal(check(H, P[0], ['', 'جمع صفحه', '1,000,005', ''], P[1], ['', 'جمع کل', '700,005', ''])[0], true, 'page totals are ignored');
  assert.equal(check(H, P[0], ['', 'جمع صفحه', '5', ''], P[1])[0], null);
  const [ok, html] = check(H, P[0], ['2', 'سارا', 'نامشخص', 'بس'], ['', 'جمع کل', '700,005', '']);
  assert.equal(ok, false);
  assert.match(html, /سطر جمع مانده در فایل 700,005 است ولی جمع خوانده‌شده 1,000,005/);
  const D = ['نام', 'مانده بدهکار', 'مانده بستانکار'];
  assert.equal(check(D, ['علی', '100', ''], ['سارا', '', '40'], ['جمع', '100', '40'])[0], true);
  const wrong = check(D, ['علی', '100', ''], ['سارا', '', '40'], ['جمع', '100', '90']);
  assert.equal(wrong[0], false);
  assert.match(wrong[1], /سطر جمع بستانکار/);
  assert.doesNotMatch(wrong[1], /سطر جمع بدهکار/);
});

test('a creditors report warns that these may be suppliers and asks before saving', async () => {
  const c = setup(), H = ['نام', 'مانده', 'تشخیص'];
  const flagged = (...rows) => { c.load([H, ...rows]); return c._archiveImportPlan().money.suppliers; };
  assert.equal(flagged(['الف', '10', 'بد'], ['ب', '20', 'بد'], ['پ', '500', 'بس']), false, 'one prepaid customer is normal');
  assert.equal(flagged(['الف', '10', 'بد'], ['ب', '20', 'بس'], ['پ', '50', 'بس'], ['ت', '50', 'بس']), true);
  assert.equal(flagged(['الف', '100', 'بد'], ['ب', '100', 'بد']), false);
  c.archiveImportFileName = 'بستانكاران 3 دي.xls';
  assert.equal(flagged(['الف', '900', 'بد'], ['پ', '500', 'بس']), true, 'the file name says so');
  assert.match(c._archiveImportMoneyHtml(c._archiveImportPlan().money), /تأمین‌کننده[\s\S]*openMigrationWizardModal\(\)/);
  c._teamAccessSession = () => ({});
  assert.doesNotMatch(c._archiveImportMoneyHtml(c._archiveImportPlan().money), /openMigrationWizardModal/);
  c.archiveImportDupMode = 'update';
  c.tpConfirm = async () => false;
  await c.commitArchiveImport();
  assert.equal(c._db.students.length, 0, 'cancel saves nothing');
  c.tpConfirm = async () => true;
  await c.commitArchiveImport();
  assert.equal(c._db.students.length, 2);
});

test('names lose the trailing dot of Holoo, and people saved with it are still recognised', async () => {
  const c = setup({ students: [{ id: 1, name: 'ماهيچي', lname: 'ياسر .', phone: '', archived: false, archive_data: {}, wallet: 0 }] });
  await c.run([['عنوان سرفصل', 'مانده', 'تشخيص'], ['ماهيچي ياسر .', '100', 'بد'], ['شركت DANLEX -', '100', 'بد'], [' . ', '100', 'بد']]);
  assert.deepEqual(plain(c._db.students.map(s => [s.name, s.lname])), [['ماهيچي', 'ياسر .'], ['شرکت', 'DANLEX']]);
  assert.equal(c._db.packages.length, 2);
  const d = setup();
  d.load([['نام', 'نام خانوادگی'], ['سید علی', 'رضایی .']]);
  assert.deepEqual(plain(d._archiveImportPlan().add.map(r => [r.name, r.lname])), [['سید علی', 'رضایی']]);
});

test('undo takes back people, sales and wallet credit of this import, and tells the server', async () => {
  const old = { id: 7, name: 'حسن', lname: '', phone: '', archived: false, customer_category: 'شخصی', archive_data: {}, wallet: 50, updated_at: '2026-01-01T00:00:00.000Z' };
  const c = setup({ students: [old], wallet_tx: [{ id: 3, student_id: 7, delta: 50, created_at: '2026-01-01T00:00:00.000Z' }] });
  await c.run([['نام', 'مانده'], ['علی', '1000'], ['سارا', '-2000'], ['حسن', '-3000']]);
  assert.equal(c._db.students[0].wallet, 350);
  const [pkg] = c._db.packages, made = c._db.wallet_tx.slice(1).map(t => String(t.id));
  assert.equal(c._archiveLastImport('customer').openingCount, 3);
  await c.undoCustomerImport();
  assert.match(c.confirms[0], /3 مانده اول دوره این فایل حذف می‌شود \(بدهکار 100 · بستانکار 500 تومان\)/);
  assert.deepEqual([c._db.students.length, c._db.packages.length, c._db.wallet_tx.length, c._db.students[0].wallet], [1, 0, 1, 50]);
  assert.ok(c._db._deletedItems.packages[String(pkg.id)]);
  made.forEach(id => assert.ok(c._db._deletedItems.wallet_tx[id]));
  assert.ok(c.queue.some(q => q.join(':') === `packages:${pkg.id}:delete`));
  assert.equal(c._db.meta.archive_last_import, undefined);
});

test('undo keeps the balance of anyone who paid after the import', async () => {
  const c = setup({ students: [{ id: 7, name: 'حسن', lname: '', phone: '', archived: false, customer_category: 'شخصی', archive_data: {}, wallet: 0, updated_at: '2026-01-01T00:00:00.000Z' }] });
  await c.run([['نام', 'مانده'], ['علی', '1000'], ['رضا', '2000'], ['حسن', '3000']]);
  const later = new Date(Date.now() + 5000).toISOString(), ali = c._db.students.find(s => s.name === 'علی');
  c._db.payments = [{ id: 1, student_id: ali.id, amount: 5, created_at: later }, { id: 2, student_id: 7, amount: 5, created_at: later }];
  await c.undoCustomerImport();
  assert.deepEqual(c._db.students.map(s => s.name).sort(), ['حسن', 'علی'].sort());
  assert.deepEqual([c.bal('علی'), c.bal('حسن')], [100, 300]);
});
