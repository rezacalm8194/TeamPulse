const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const todosSrc = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');

function extractSlice(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.ok(s >= 0, 'missing start marker: ' + startMarker);
  const e = src.indexOf(endMarker, s);
  assert.ok(e > s, 'missing end marker: ' + endMarker);
  return src.slice(s, e);
}

function makeFinanceCtx(overrides = {}) {
  const slice = extractSlice(todosSrc, 'function _todoFormMoneyNum(', '// حالت افزودن فرد جدید:');
  const toasts = [];
  let nextPkgId = 10;
  let nextPayId = 50;
  const _db = {
    students: [{ id: 7, name: 'بهار', lname: 'رضایی', phone: '09121234567', archived: false }],
    package_types: [{ id: 1, label: 'شینیون' }, { id: 2, label: 'میکاپ' }],
    packages: [],
    payments: [],
    financial_accounts: [{ id: 'acc1', name: 'حساب اصلی', type: 'bank' }],
    ...(overrides._db || {}),
  };
  const ctx = {
    _db,
    PKG_TYPES: _db.package_types,
    window: {
      _todoFormDraft: {},
      api: {
        students: {
          setArchived: ({ id, archived }) => {
            const s = _db.students.find(x => x.id === id);
            if (s) s.archived = !!archived;
          },
        },
        packages: {
          add: p => {
            const id = ++nextPkgId;
            _db.packages.push({ id, ...p });
            return Promise.resolve({ ok: true, id });
          },
        },
        payments: {
          add: p => {
            const id = ++nextPayId;
            _db.payments.push({ id, ...p });
            return Promise.resolve({ ok: true, id });
          },
        },
      },
    },
    _todoFormDigits: s => String(s ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)),
    _todoCustomerById: id => _db.students.find(x => Number(x.id) === Number(id)) || null,
    _todoCanCreateCustomer: () => true,
    _isTeamGuest: () => false,
    _teamCan: () => true,
    _todayJalaliStr: () => '1405/09/30',
    _curLabel: () => 'درهم',
    fa: s => String(s),
    escapeHtml: s => String(s ?? ''),
    showToast: (msg, type) => toasts.push({ msg, type }),
    _pickDefaultFinancialAccountId: () => 'acc1',
    financialAccountOptionsHtml: () => '<option value="acc1">حساب اصلی</option>',
    ...overrides,
  };
  vm.createContext(ctx);
  vm.runInContext(slice, ctx);
  ctx._toasts = toasts;
  return ctx;
}

test('_todoFormFinanceAmounts parses total price and deposit separately and ignores remaining balance', () => {
  const ctx = makeFinanceCtx();
  const form = {
    name: 'فرم رزرو شینیون',
    fields: [
      { id: 'f1', label: 'نام و نام خانوادگی', type: 'text' },
      { id: 'f2', label: 'مبلغ کل', type: 'number' },
      { id: 'f3', label: 'بیعانه', type: 'number' },
      { id: 'f4', label: 'مانده حساب', type: 'number' },
    ],
  };
  const amounts = ctx._todoFormFinanceAmounts(form, {
    f1: 'بهار',
    f2: '۱,۲۰۰',
    f3: '۵۰۰',
    f4: '۷۰۰',
  });
  assert.equal(amounts.totalAmount, 1200);
  assert.equal(amounts.paidAmount, 500);
  assert.equal(amounts.hasAny, true);
});

test('_todoApplyFormFinance records both package (total) and linked payment (deposit) and avoids duplicates on re-save', () => {
  const ctx = makeFinanceCtx();
  const form = {
    name: 'رزرو شینیون',
    fields: [
      { id: 'f_total', label: 'مبلغ کل', type: 'number' },
      { id: 'f_dep', label: 'بیعانه', type: 'number' },
    ],
  };
  const todo = { id: 101, title: 'بهار و دوستش', student_id: 7 };
  const collected = {
    form,
    form_values: { f_total: '1200', f_dep: '500' },
    finance: { enabled: true, method: 'کارت به کارت', accountId: 'acc1', typeId: 1 },
  };

  ctx._todoApplyFormFinance(todo, collected);
  assert.equal(ctx._db.packages.length, 1);
  assert.equal(ctx._db.payments.length, 1);
  assert.equal(ctx._db.packages[0].student_id, 7);
  assert.equal(ctx._db.packages[0].total_amount, 1200);
  assert.equal(ctx._db.packages[0].type_id, 1);
  assert.equal(ctx._db.payments[0].student_id, 7);
  assert.equal(ctx._db.payments[0].package_id, ctx._db.packages[0].id);
  assert.equal(ctx._db.payments[0].amount, 500);
  assert.equal(ctx._db.payments[0].account_id, 'acc1');
  assert.equal(todo.form_package_id, ctx._db.packages[0].id);
  assert.equal(todo.form_payment_id, ctx._db.payments[0].id);

  // Re-saving the same edited task must NOT duplicate package or payment
  ctx._todoApplyFormFinance(todo, collected);
  assert.equal(ctx._db.packages.length, 1);
  assert.equal(ctx._db.payments.length, 1);
});

test('_todoApplyFormFinance records payment-only when only deposit/received amount is filled and unarchives lead', () => {
  const ctx = makeFinanceCtx({
    _db: {
      students: [{ id: 9, name: 'سارا', lname: 'احمدی', phone: '09120000000', archived: true }],
      package_types: [{ id: 1, label: 'شینیون' }],
      packages: [],
      payments: [],
      financial_accounts: [],
    },
  });
  const form = {
    name: 'فرم پذیرش',
    fields: [{ id: 'f_dep', label: 'دریافتی', type: 'number' }],
  };
  const todo = { id: 102, title: 'رزرو سارا', student_id: 9 };
  ctx._todoApplyFormFinance(todo, {
    form,
    form_values: { f_dep: '300' },
    finance: { enabled: true, method: 'نقدی', accountId: '' },
  });

  assert.equal(ctx._db.packages.length, 0);
  assert.equal(ctx._db.payments.length, 1);
  assert.equal(ctx._db.payments[0].package_id, null);
  assert.equal(ctx._db.payments[0].amount, 300);
  assert.equal(ctx._db.payments[0].method, 'نقدی');
  assert.equal(ctx._db.students[0].archived, false);
});

test('_todoApplyFormFinance respects team guest payments permission', () => {
  const ctx = makeFinanceCtx({
    _isTeamGuest: () => true,
    _teamCan: perm => perm !== 'payments',
  });
  const form = {
    name: 'فرم رزرو',
    fields: [{ id: 'f_dep', label: 'بیعانه', type: 'number' }],
  };
  const todo = { id: 103, title: 'رزرو', student_id: 7 };
  ctx._todoApplyFormFinance(todo, {
    form,
    form_values: { f_dep: '400' },
    finance: { enabled: true, method: 'نقدی' },
  });
  assert.equal(ctx._db.payments.length, 0);
  assert.equal(ctx._db.packages.length, 0);
});

test('_todoApplyCustomerLink creates a new customer by name even without a phone number and links the task', () => {
  const slice = extractSlice(todosSrc, 'const TODO_LEAD_STATUS =', '// کار انجام شد →');
  let nextStuId = 20;
  const _db = {
    students: [{ id: 1, name: 'بهار', lname: 'رضایی', phone: '09121234567', archived: false }],
  };
  const ctx = {
    _db,
    window: {
      api: {
        students: {
          addArchivedBulk: rows => {
            rows.forEach(r => _db.students.push({ id: ++nextStuId, ...r, archived: true }));
            return Promise.resolve({ ok: true, ids: [nextStuId] });
          },
          setArchived: ({ id, archived }) => {
            const s = _db.students.find(x => x.id === id);
            if (s) s.archived = !!archived;
          },
        },
      },
    },
    _todoFormDigits: s => String(s ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),
    _isTeamGuest: () => false,
    _todayJalaliStr: () => '1405/09/30',
    showToast: () => {},
  };
  vm.createContext(ctx);
  vm.runInContext(slice, ctx);

  const form = {
    name: 'فرم رزرو',
    fields: [{ id: 'f_name', label: 'نام و نام خانوادگی', type: 'text' }],
  };

  // New person with name only (no phone) + customer mode -> creates customer and links task
  const todoNew = { id: 201, title: 'نوبت مریم' };
  ctx._todoApplyCustomerLink(todoNew, {
    form,
    form_values: { f_name: 'مریم کاظمی' },
    customer_mode: 'customer',
  });
  assert.equal(_db.students.length, 2);
  assert.equal(_db.students[1].name, 'مریم');
  assert.equal(_db.students[1].lname, 'کاظمی');
  assert.equal(_db.students[1].archived, false);
  assert.equal(todoNew.student_id, _db.students[1].id);

  // Existing customer name -> links existing customer without creating duplicate
  const todoExisting = { id: 202, title: 'نوبت بهار' };
  ctx._todoApplyCustomerLink(todoExisting, {
    form,
    form_values: { f_name: 'بهار رضایی' },
    customer_mode: 'customer',
  });
  assert.equal(_db.students.length, 2);
  assert.equal(todoExisting.student_id, 1);
});

test('customer picker exposes quick "+ add new customer" action when name is not in list', () => {
  assert.match(todosSrc, /function _tpCustomerPickCreateNew\(/);
  assert.match(todosSrc, /افزودن «\$\{escapeHtml\(query\)\}» به عنوان مشتری جدید/);
});
