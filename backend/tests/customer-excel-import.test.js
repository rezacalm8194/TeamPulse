'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = name => {
  const m = app.match(new RegExp('^(?:async )?function ' + name + '\\(.*(?:\\}$|[\\s\\S]*?^\\})', 'm'));
  assert.ok(m, name);
  return m[0];
};
const api = name => {
  const start = app.indexOf(`    ${name}: (payload)=>{`);
  assert.ok(start > 0, name);
  return app.slice(start, app.indexOf('\n    },', start) + 7);
};

function setup(students = [], { audience = 'customer', dup = 'update', seeMoney = true } = {}) {
  let next = 100;
  const ctx = {
    _db: { students, archive_columns: [], archive_categories: [], archive_relationship_statuses: [], meta: {} },
    _studentBeforeEdit: () => null, _stampStudentEdit() {},
    _nextId: () => ++next, _save() {}, _P: v => v, enDigits: v => String(v || ''), fa: String,
    _tpPhoneCanonical: v => String(v || '').trim(), _isClientStudent: s => s.is_client !== false,
    _teamCanSeeFinanceAmounts: () => seeMoney, DateService: { disp: v => v }, ARCHIVE_UNDO_DAYS: 3,
    // این تست‌ها درباره خود افراد است؛ بدون دسترسی مالی ستون مانده همان ستون متنی می‌ماند (مانده: customer-opening-balance-import.test.js).
    _teamPerm: () => false,
    archiveImportAudience: audience, archiveImportDupMode: dup, archiveImportMatrix: [], archiveImportHeaderIndex: 0, archiveImportMap: [],
  };
  vm.createContext(ctx);
  const targets = app.slice(app.indexOf('const ARCHIVE_IMPORT_TARGETS=['), app.indexOf('];', app.indexOf('const ARCHIVE_IMPORT_TARGETS=[')) + 2);
  const defaults = app.match(/^const ARCHIVE_DEFAULT_COLUMNS = .*$/m)[0];
  const money = app.match(/^const _CUSTOMER_MONEY_COLUMN = .*$/m)[0];
  vm.runInContext([targets, defaults, money].join('\n').replace(/^const /gm, 'var ') + '\n' + [
    'archiveHeaderKey', 'archiveFieldForHeader', 'normalizeArchiveColumns', 'archiveDisplayColumns', 'archiveColumnValue',
    '_importCellText', '_importCleanName', '_importIsTotalRow', '_archiveImportFilled', '_archiveImportMoneyAllowed', '_archiveImportIsMoneyTarget', '_archiveImportResolveMoney', '_archiveImportMoneyPlan', '_archiveImportOpeningRows',
    '_archiveImportGuessTarget', '_archiveLooksLikePhone', '_archiveImportColumnDefs', '_archiveImportResetMap', '_archiveImportBuild',
    '_archivePhoneKey', '_archiveImportDuplicates', '_archiveImportPlan', '_archiveImportLooksLikeCustomers',
    '_archiveImportTouchedIds', '_archiveLastImport', '_customerExtraColumns',
  ].map(fn).join('\n') + `\nvar API={${api('updateCustomersFromImport')}${api('addArchivedBulk')}};`, ctx);
  ctx.load = matrix => { ctx.archiveImportMatrix = matrix; ctx._archiveImportResetMap(); };
  return ctx;
}
const HEADER = ['نام مشتری', 'موبایل', 'کد مشتری', 'آخرین خرید', 'مانده حساب'];

test('current customers go straight to Files; leads still go to the archive', () => {
  const ctx = setup();
  ctx.load([HEADER, ['علی رضایی', '09120000001', '6', '1405/09/03', '5000']]);
  assert.equal(ctx._archiveImportLooksLikeCustomers(), true);
  const plan = ctx._archiveImportPlan();
  ctx.API.addArchivedBulk({ rows: plan.add, columns: plan.columns, audience: 'customer' });
  ctx.API.addArchivedBulk({ rows: plan.add, columns: plan.columns });
  const [customer, lead] = ctx._db.students;
  assert.equal(customer.archived, false);
  assert.equal(customer.is_client, true);
  assert.equal(customer.relationship_status, 'مشتری شد');
  assert.equal(customer.archive_data['ماندهحساب'], '5000');
  assert.equal(customer.wallet, 0);
  assert.equal(lead.archived, true);
  assert.equal(lead.relationship_status, '');
});

test('a contact list without purchase columns is not suggested as customers', () => {
  const ctx = setup();
  ctx.load([['نام', 'موبایل', 'شهر'], ['علی', '09120000001', 'یزد']]);
  assert.equal(ctx._archiveImportLooksLikeCustomers(), false);
});

test('importing again moves archived people, refreshes Excel columns and keeps edited details', () => {
  const ctx = setup([
    { id: 1, name: 'علی', lname: 'رضایی', phone: '09120000001', archived: true, customer_category: 'شخصی', archive_data: {} },
    { id: 2, name: 'نام ویرایش‌شده', lname: '', phone: '09120000002', archived: false, customer_category: 'شخصی', description: 'یادداشت من', archive_data: { 'آخرینخرید': '1405/01/01', 'سایز': 'L' } },
    { id: 3, name: 'پخش', lname: '', phone: '09120000003', archived: false, is_client: false, archive_data: {} },
  ]);
  ctx.load([HEADER, ['علی رضایی', '09120000001', '6', '1405/09/03', '0'], ['حسن', '09120000002', '7', '1405/09/02', '10'], ['پخش', '09120000003', '8', '1405/09/01', '0'], ['تازه', '09120000004', '9', '1405/09/01', '0']]);
  const plan = ctx._archiveImportPlan();
  assert.deepEqual([plan.add.length, plan.update.length, plan.skipped], [1, 2, 1]);
  const { changes } = ctx.API.updateCustomersFromImport({ items: plan.update });
  const [moved, kept, supplier] = ctx._db.students;
  assert.equal(moved.archived, false);
  assert.equal(moved.relationship_status, 'مشتری شد');
  assert.equal(kept.name, 'نام ویرایش‌شده');
  assert.equal(kept.description, 'یادداشت من');
  assert.equal(kept.archive_data['آخرینخرید'], '1405/09/02');
  assert.equal(kept.archive_data['سایز'], 'L');
  assert.equal(supplier.is_client, false);
  assert.equal(changes[0].before.archived, true);
  assert.equal(ctx.API.updateCustomersFromImport({ items: plan.update }).count, 0);
});

test('people without a phone are matched by name only for customers', () => {
  const existing = () => [{ id: 1, name: 'حسن', lname: 'ابراهیمی', phone: '', archived: false, archive_data: {} }];
  const file = [['نام', 'کد مشتری'], ['حسن ابراهیمی', '6']];
  const customers = setup(existing());
  customers.load(file);
  assert.equal(customers._archiveImportPlan().update.length, 1);
  const leads = setup(existing(), { audience: 'lead', dup: 'skip' });
  leads.load(file);
  assert.equal(leads._archiveImportPlan().add.length, 1);
});

test('undo never offers to delete a customer who was used after the import', () => {
  const at = new Date().toISOString(), old = '2026-01-01T00:00:00.000Z';
  const ctx = setup([1, 2, 3].map(id => ({ id, name: 'c' + id, archived: false, updated_at: old })));
  ctx._db.students[2].updated_at = new Date(Date.now() + 5000).toISOString();
  ctx._db.packages = [{ id: 1, student_id: 2 }];
  ctx._db.meta.archive_last_import = { audience: 'customer', at, added_ids: [1, 2, 3], updated: [] };
  assert.deepEqual([...ctx._archiveLastImport('customer').addedLive], [1]);
  assert.equal(ctx._archiveLastImport(), null);
});

test('the customer list shows Excel columns, hides money from limited staff and follows the saved choice', () => {
  const students = [{ id: 1, name: 'علی', archive_data: { 'کدمشتری': '6', 'آخرینخرید': '1405/09/03', 'ماندهحساب': '5000' } }];
  const columns = ['کد مشتری', 'آخرین خرید', 'مانده حساب'];
  const owner = setup(students);
  owner._db.archive_columns = columns;
  assert.deepEqual([...owner._customerExtraColumns(students).shown], ['کد مشتری', 'آخرین خرید']);
  owner._db.meta.customer_table_columns = ['مانده حساب'];
  assert.deepEqual([...owner._customerExtraColumns(students).shown], ['مانده حساب']);
  owner._db.meta.customer_table_columns = [];
  assert.deepEqual([...owner._customerExtraColumns(students).shown], []);
  const staff = setup(students, { seeMoney: false });
  staff._db.archive_columns = columns;
  assert.deepEqual([...staff._customerExtraColumns(students).all], ['کد مشتری']);
});
