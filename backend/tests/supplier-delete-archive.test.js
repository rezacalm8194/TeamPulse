const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const app = read('app.js');
const suppliers = read('app-suppliers.js');
const plain = value => JSON.parse(JSON.stringify(value));

function extract(source, names) {
  return names.map(name => {
    const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
    assert.ok(start >= 0, name);
    return source.slice(start, source.indexOf('\n}', start) + 2);
  }).join('\n');
}

function setup({ hasClient = false, guest = false } = {}) {
  const supplier = {
    id: 8, name: 'نمونه', lname: 'تأمین', is_supplier: true, is_client: hasClient, archived: false,
    family_id: hasClient ? 6 : null, description: 'شرح', email: 'supplier@example.test',
    phone: '09120000000', archive_data: { keep: 'باقی بماند' }, pinned_note: 'یادداشت ثابت',
  };
  const db = {
    students: [supplier], purchases: [], expenses: [], stock_moves: [], packages: [],
    payments: [], wallet_tx: [], reminders: [], sessions: [], topics: [], key_events: [], invoices: [],
  };
  const events = [];
  const ctx = vm.createContext({
    _db: db, _sbUser: null, currentPage: 'suppliers', allStudents: [],
    _supplierListSummary: row => row,
    _teamCan: permission => permission === 'suppliers', _teamCanWriteOwnerStudents: () => true,
    _isTeamGuest: () => guest, _teamPerm: () => false, _moduleEnabled: () => true,
    BUSINESS_PAGINATED_KEYS: ['students', 'purchases', 'expenses', 'packages', 'payments',
      'wallet_tx', 'reminders', 'sessions', 'invoices'],
    _tpPartLoaded: () => true,
    _P: value => Promise.resolve(value), _tpPhoneCanonical: String, escapeHtml: String,
    window: { _activeDBKey: 'fixture', api: { students: { getAll: async () => db.students.filter(row => row.is_client && !row.archived) } } },
    _studentBeforeEdit: () => null, _stampStudentEdit: () => {},
    _queueStudentRow: row => events.push(['upsert', row.id]),
    _save: () => events.push(['save']),
    _recordDeletedItems: (key, ids) => {
      if (ids.length) events.push(['tombstone', key, plain(ids)]);
    },
    tpConfirm: async message => { events.push(['confirm', message]); return true; },
    _tpUndoableDelete: async options => {
      events.push(['undo', plain(options.collections)]);
      await options.run();
      await options.commit();
    },
    _syncToServer: async () => events.push(['sync']),
    currentSuppliersSearch: () => '',
    renderSuppliers: async () => events.push(['render']),
    showToast: (message, kind) => events.push(['toast', message, kind]),
  });
  const students = app.slice(app.indexOf('  students: {'), app.indexOf('\n  packages: {'));
  const updateDelete = students.slice(students.indexOf('    update: (p)=>{'), students.lastIndexOf('\n  },'));
  vm.runInContext([
    app.match(/^const _STUDENT_TOMBSTONE_RELATIONS = .+$/m)[0],
    extract(app, ['_partyRoles', '_isClientStudent', '_isSupplierStudent', '_suppliersForFinance',
      '_idsRelatedToStudents', '_recordStudentAndRelatedDeletions']),
    suppliers.match(/^const _SUPPLIER_CLIENT_HISTORY = .+$/m)[0],
    extract(suppliers, ['_supplierDisplayName', '_supplierRemovalPlan', '_canManageSuppliers',
      '_loadSupplierRemovalHistory', '_refreshAfterSupplierChange', 'deleteOrArchiveSupplier',
      'toggleSupplierArchive', '_supplierPickerOptionsHtml', '_isSupplierAvailableForEntry', '_supplierRowActionsHtml', '_supMoreMenuHtml']),
    `Object.assign(window.api.students, { ${updateDelete} });`,
  ].join('\n'), ctx);
  return { ctx, supplier, db, events };
}

test('chooses delete, unlink or archive from roles and records, including legacy string IDs', () => {
  const { ctx, supplier, db } = setup();
  const plan = () => ctx._supplierRemovalPlan(supplier, db).mode;
  assert.equal(plan(), 'delete');
  supplier.is_client = true;
  assert.equal(plan(), 'unlink_supplier');
  supplier.is_client = false;
  for (const key of ['packages', 'payments', 'sessions', 'invoices', 'wallet_tx', 'reminders', 'topics', 'key_events']) {
    db[key].push({ id: 30, student_id: '8' });
    assert.equal(plan(), 'unlink_supplier', key);
    db[key].pop();
  }
  for (const [key, record] of [
    ['purchases', {}],
    ['expenses', { source: 'supplier_payment' }],
    ['expenses', { source: 'supplier_payment', cheque: { status: 0 } }],
    ['stock_moves', {}],
  ]) {
    db[key].push({ id: 30, supplier_id: '8', ...record });
    assert.equal(plan(), 'archive_only', key);
    db[key].pop();
  }
});

test('archives only the supplier and keeps it selectable for its own historical entries', async () => {
  const { ctx, supplier, db, events } = setup({ hasClient: true });
  db.expenses.push({ id: 9, supplier_id: '8', source: 'supplier_payment', cheque: { status: 0 } });
  db.payments.push({ id: 10, student_id: 8, cheque: { status: 0 } });
  db.packages.push({ id: 7, student_id: 8 });
  const historical = plain({ expenses: db.expenses, payments: db.payments, packages: db.packages });
  await ctx.toggleSupplierArchive(8, true);
  assert.equal(supplier.supplier_archived, true);
  assert.equal(supplier.is_client, true);
  assert.equal(supplier.archived, false);
  assert.equal(ctx._isClientStudent(supplier), true);
  assert.equal(ctx._suppliersForFinance().length, 0);
  assert.equal(ctx._suppliersForFinance({ includeArchived: true })[0].id, 8);
  assert.doesNotMatch(ctx._supplierPickerOptionsHtml(8), /value="8"/);
  assert.match(ctx._supplierPickerOptionsHtml(8, '8'), /value="8" selected/);
  assert.equal(ctx._isSupplierAvailableForEntry(8), false);
  assert.equal(ctx._isSupplierAvailableForEntry(8, '8'), true);
  assert.match(ctx._supplierRowActionsHtml(supplier), /بازگردانی از بایگانی/);
  await ctx.toggleSupplierArchive(8, false);
  assert.equal(ctx._suppliersForFinance()[0].id, 8);
  assert.deepEqual(plain({ expenses: db.expenses, payments: db.payments, packages: db.packages }), historical);
  assert.equal(events.filter(event => event[0] === 'sync').length, 2);
  assert.equal(events.some(event => event[0] === 'tombstone'), false);
});

test('unlinks a dual-role customer via a partial update without rewriting customer fields or children', async () => {
  const { ctx, supplier, db, events } = setup({ hasClient: true });
  db.packages.push({ id: 1, student_id: '8', total_amount: 10 });
  db.reminders.push({ id: 2, student_id: 8, package_id: 1 });
  db.payments.push({ id: 3, student_id: 8, amount: 5 });
  const original = plain(db);
  await ctx.deleteOrArchiveSupplier('8');
  const { updated_at, ...after } = supplier;
  assert.ok(updated_at);
  assert.deepEqual(plain({ ...db, students: [{ ...after, is_supplier: true }] }), original);
  assert.equal(supplier.is_supplier, false);
  assert.match(events[0][1], /پرونده مشتری حفظ می‌شود/);
  assert.deepEqual(events.filter(event => ['undo', 'tombstone'].includes(event[0])), []);
  assert.ok(events.some(event => event[0] === 'sync'));
});

test('supplier profile edits skip the full customer form and preserve supplier archive state', async () => {
  const { ctx, db, supplier } = setup({ hasClient: true });
  supplier.supplier_archived = true;
  db.packages.push({ id: 11, student_id: 8 });
  await ctx.window.api.students.update({ id: 8, supplierProfile: true, is_supplier: true, supplier_category: 'مواد' });
  assert.equal(supplier.supplier_archived, true);
  assert.equal(supplier.is_client, true);
  assert.equal(supplier.supplier_category, 'مواد');
  assert.equal(db.packages.length, 1);
});

test('uses the standard undo and tombstone path solely for a supplier with no dependencies', async () => {
  const { ctx, db, events } = setup();
  assert.match(ctx._supplierRowActionsHtml(db.students[0]), /danger[^\n]*🗑 حذف/);
  await ctx.deleteOrArchiveSupplier(8);
  assert.equal(db.students.length, 0);
  assert.deepEqual(events.filter(event => event[0] === 'undo' || event[0] === 'tombstone'),
    [['undo', ['students']], ['tombstone', 'students', [8]]]);
  assert.ok(events.some(event => event[0] === 'sync'));
});

test('never deletes when records appear during confirmation or history cannot be loaded', async () => {
  const { ctx, db, events } = setup();
  ctx.tpConfirm = async () => { db.purchases.push({ id: 1, supplier_id: '8' }); return true; };
  await ctx.deleteOrArchiveSupplier(8);
  assert.equal(db.students.length, 1);
  assert.equal(db.purchases.length, 1);
  assert.match(events.at(-1)[1], /تغییر کرده/);
  db.purchases = [];
  ctx._tpPartLoaded = key => key !== 'stock_moves';
  await ctx.deleteOrArchiveSupplier(8);
  assert.equal(db.students.length, 1);
  assert.match(events.at(-1)[1], /کامل بارگذاری نشد/);
  assert.equal(events.some(event => event[0] === 'tombstone'), false);
});

test('requires complete cloud references and accepts an optional part known to be absent on the server', async () => {
  const { ctx } = setup();
  ctx._sbUser = {};
  ctx._ensureCompleteBusinessParts = async () => {};
  ctx._businessPartCompleteAndFresh = () => true;
  ctx._ensureDocumentParts = async () => true;
  ctx._tpPartLoaded = key => key !== 'stock_moves';
  ctx.window._tpAvailableParts = new Set(['stock_moves']);
  assert.equal(await ctx._loadSupplierRemovalHistory(), false);
  ctx.window._tpAvailableParts.delete('stock_moves');
  assert.equal(await ctx._loadSupplierRemovalHistory(), true);
  ctx._businessPartCompleteAndFresh = key => key !== 'invoices';
  assert.equal(await ctx._loadSupplierRemovalHistory(), false);
});

test('offers archive for a supplier with financial history and enforces write permissions', async () => {
  const { ctx, supplier, db, events } = setup();
  db.purchases.push({ id: 5, supplier_id: 8, total_amount: 90 });
  assert.match(ctx._supplierRowActionsHtml(supplier), /📦 بایگانی/);
  await ctx.deleteOrArchiveSupplier(8);
  assert.equal(db.students.length, 1);
  assert.equal(db.purchases.length, 1);
  assert.equal(supplier.supplier_archived, true);
  ctx._teamCanWriteOwnerStudents = () => false;
  await ctx.toggleSupplierArchive(8, false);
  assert.equal(supplier.supplier_archived, true);
  assert.equal(events.some(event => event[0] === 'tombstone'), false);
});
