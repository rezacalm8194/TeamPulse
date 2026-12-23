const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
require('./_currency-sandbox').patchVm(vm); // ۱۴۰۵/۰۹/۲۰: ارز اصلی حساب

const root = path.resolve(__dirname, '..', '..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}`);
  assert.notEqual(start, -1, `missing ${name}`);
  let i = source.indexOf('{', start);
  let depth = 0;
  for (; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed ${name}`);
}

const sandbox = {
  _db: {},
  _studentSummaryCache: null,
  _studentRelIndex: null,
  _studentListSummaryCache: null,
  _enqueueDurableBusinessDelta() {},
  _save() {},
  _ALL_CURRENCIES: ['تومان'],
  _isTomanCurrency(v) { return !v || String(v) === 'تومان'; },
  _moneyCurrency(v) { return v || 'تومان'; },
  _packageQuantity(p) { return Number(p?.quantity) || 1; },
  _fxBooksFrom() { return []; },
  PACKAGE_TYPE_ORPHAN_LABEL: 'خدمت حذف‌شده',
  PACKAGE_TYPE_ORPHAN_COLOR: '#888',
};
vm.createContext(sandbox);
for (const name of [
  'jalaliToGregorian',
  '_jalaliParse',
  '_jalaliKey',
  '_jalaliDaysInMonth',
  '_addMonths',
  '_formatJalali',
  '_nextFuturePaymentReminderDate',
  '_reminderDueKey',
  '_consumePaymentReminder',
  '_packagePaymentDueDate',
  '_packageDefersUntilDue',
  '_packageChargeDate',
  '_packageDeferPersist',
  '_isPackageChargeable',
  '_resolvePackageType',
  '_packageTypeDisplayFields',
  '_paymentReminderTitle',
  '_serviceLabelKey',
  '_serviceMergeKey',
  '_groupRowsByStudentId',
  '_studentRelMaps',
  '_rowsForStudent',
  '_studentSummary',
  '_isPaymentReminder',
  '_pendingPaymentReminderCount',
  '_reminderMatchesPackageService',
  '_packageCoversReminderCycle',
  '_persistReminderCycleAdvance',
  '_advanceReminderPastRecordedCycleSales',
  '_reconcileRemindersForRecordedCycleSales',
  '_reconcileStudentPaymentReminders',
  '_reconcileOverdueRemindersForSettledCustomers',
  '_packageReminderSuppressed',
  '_clearPackageReminderSuppression',
  '_removePackageReminder',
  '_syncPackageReminder',
]) {
  vm.runInContext(extractFunction(appSource, name), sandbox);
}
sandbox._todayJalali = () => [1405, 6, 15];

function shabnamWorkspace() {
  return {
    package_types: [{ id: 1, label: 'کوچینگ', color: '#888', key: 'coaching' }],
    staff: [],
    sessions: [],
    students: [{ id: 7, name: 'شبنم', lname: 'آصف', wallet: 0 }],
    packages: [{
      id: 42,
      student_id: 7,
      type_id: 1,
      total_amount: 7000000,
      initial_cost: 0,
      repeat_months: 2,
      payment_due_date: '۱۴۰۲/۰۹/۰۹',
    }],
    payments: [{
      id: 90,
      student_id: 7,
      package_id: null,
      amount: 7000000,
      currency: 'تومان',
      date_jalali: '۱۴۰۲/۰۸/۱۴',
      note: 'مانده قبلی',
    }],
    reminders: [{
      id: 3,
      student_id: 7,
      package_id: 42,
      title: 'تجدید پکیج: کوچینگ',
      due_date_jalali: '۱۴۰۲/۰۹/۰۹',
      repeat_months: 2,
      amount: 7000000,
      done: false,
      notified_levels: [],
    }],
  };
}

test('receipt save and reminder list keep settled customers off overdue reminders', () => {
  const financeSource = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
  assert.match(appSource, /_enqueueDurableBusinessDelta\('payments', row, 'upsert'\);[^\n]*if\(!row\.cheque \|\| row\.amount > 0\) _reconcileStudentPaymentReminders\(p\.student_id, row\)/);
  assert.match(appSource, /_reconcileStudentPaymentReminders\(pay\.student_id, pay\)/);
  assert.match(appSource, /_reconcileOverdueRemindersForSettledCustomers\(\);/);
  assert.match(financeSource, /Number\(r\.repeat_months \|\| 0\) > 0\) return true/);
  assert.match(financeSource, /Number\(student\.balance \|\| 0\) <= 0 && due && due <= today/);
});

test('settled previous-balance receipt consumes overdue package-renewal reminder', () => {
  sandbox._db = shabnamWorkspace();
  const reminder = sandbox._db.reminders[0];
  const changed = sandbox._reconcileStudentPaymentReminders(7, sandbox._db.payments[0]);
  assert.equal(changed, true);
  assert.equal(reminder.done, false);
  assert.ok(sandbox._jalaliKey(reminder.due_date_jalali) > sandbox._jalaliKey(sandbox._formatJalali(...sandbox._todayJalali())));
  assert.equal(sandbox._db.packages[0].payment_due_date, reminder.due_date_jalali);
});

test('opening reminders does not skip a recurring renewal just because the customer is settled', () => {
  sandbox._studentSummaryCache = null;
  sandbox._studentRelIndex = null;
  sandbox._studentListSummaryCache = null;
  sandbox._db = shabnamWorkspace();
  const reminder = sandbox._db.reminders[0];
  const due = reminder.due_date_jalali;
  const changed = sandbox._reconcileOverdueRemindersForSettledCustomers();
  assert.equal(changed, false);
  assert.equal(reminder.due_date_jalali, due);
  assert.equal(reminder.done, false);
});

test('opening reminders still closes leftover one-shot rows for settled customers', () => {
  sandbox._studentSummaryCache = null;
  sandbox._studentRelIndex = null;
  sandbox._studentListSummaryCache = null;
  sandbox._db = shabnamWorkspace();
  sandbox._db.reminders[0].repeat_months = 0;
  const reminder = sandbox._db.reminders[0];
  const changed = sandbox._reconcileOverdueRemindersForSettledCustomers();
  assert.equal(changed, true);
  assert.equal(reminder.done, true);
});

test('recurring reminder due today stays until purchase even if balance is zero', () => {
  sandbox._studentSummaryCache = null;
  sandbox._studentRelIndex = null;
  sandbox._studentListSummaryCache = null;
  sandbox._todayJalali = () => [1405, 7, 20];
  sandbox._db = shabnamWorkspace();
  sandbox._db.reminders[0].due_date_jalali = '1405/07/20';
  sandbox._db.reminders[0].repeat_months = 1;
  sandbox._db.packages[0].payment_due_date = '1405/07/20';
  sandbox._db.packages[0].repeat_months = 1;
  const reminder = sandbox._db.reminders[0];
  const changed = sandbox._reconcileOverdueRemindersForSettledCustomers();
  assert.equal(changed, false);
  assert.equal(reminder.due_date_jalali, '1405/07/20');
  assert.equal(reminder.done, false);
  sandbox._todayJalali = () => [1405, 6, 15];
});

test('session followup reminders are not consumed as payment reminders', () => {
  sandbox._studentSummaryCache = null;
  sandbox._studentRelIndex = null;
  sandbox._studentListSummaryCache = null;
  sandbox._db = {
    package_types: [],
    staff: [],
    sessions: [],
    students: [{ id: 7, name: 'مریم', lname: 'اصغریانیان', wallet: 0 }],
    packages: [],
    payments: [{ id: 1, student_id: 7, amount: 1000000, currency: 'تومان', date_jalali: '۱۴۰۵/۰۶/۰۱' }],
    reminders: [{
      id: 9,
      student_id: 7,
      package_id: null,
      source: 'session_followup',
      title: 'اقدام جلسه: پیگیری بعد از جلسه — مریم اصغریانیان',
      due_date_jalali: '۱۴۰۲/۰۶/۰۸',
      repeat_months: 0,
      amount: 0,
      done: false,
    }],
  };
  const reminder = sandbox._db.reminders[0];
  assert.equal(sandbox._isPaymentReminder(reminder), false);
  assert.equal(sandbox._isPaymentReminder({ title: 'تجدید پکیج کوچینگ', amount: 19300000 }), true);
  const changed = sandbox._reconcileStudentPaymentReminders(7, sandbox._db.payments[0]);
  assert.equal(changed, false);
  assert.equal(reminder.done, false);
});

test('cycle sale from reminder rolls coaching renewal to the next repeat date', () => {
  sandbox._todayJalali = () => [1405, 8, 6];
  sandbox._db = {
    package_types: [{ id: 3, label: 'تجدید کوچینگ شش ماهه' }],
    students: [{ id: 1, name: 'فاطمه', lname: 'حسن تبار', wallet: 0 }],
    packages: [{
      id: 91,
      student_id: 1,
      type_id: 3,
      total_amount: 19000000,
      repeat_months: 6,
      start_date: '1405/08/04',
      payment_due_date: '1405/08/06',
      note: 'از یادآوری پرداخت: تجدید کوچینگ شش ماهه',
    }],
    payments: [],
    reminders: [{
      id: 5,
      student_id: 1,
      package_id: 91,
      title: 'تجدید کوچینگ شش ماهه',
      due_date_jalali: '1405/08/06',
      repeat_months: 6,
      amount: 19000000,
      done: false,
      notified_levels: ['soon'],
    }],
    sessions: [],
    staff: [],
  };
  const reminder = sandbox._db.reminders[0];
  assert.equal(sandbox._packageCoversReminderCycle(sandbox._db.packages[0], reminder), true);
  const changed = sandbox._reconcileOverdueRemindersForSettledCustomers();
  assert.equal(changed, true);
  assert.equal(sandbox._jalaliKey(reminder.due_date_jalali), sandbox._jalaliKey('1406/02/06'));
  assert.equal(reminder.done, false);
  assert.equal(reminder.notified_levels.length, 0);
  sandbox._todayJalali = () => [1405, 6, 15];
});

test('package sync after a cycle sale does not pull the reminder back to this period', () => {
  sandbox._todayJalali = () => [1405, 8, 6];
  sandbox._db = {
    package_types: [{ id: 3, label: 'تجدید کوچینگ شش ماهه' }],
    reminders: [{
      id: 5,
      student_id: 2,
      package_id: 91,
      title: 'سررسید پرداخت: تجدید کوچینگ شش ماهه',
      due_date_jalali: '1406/02/06',
      repeat_months: 6,
      amount: 19000000,
      done: false,
      notified_levels: [],
    }],
  };
  sandbox._nextId = () => 9;
  sandbox._syncPackageReminder(2, 91, {
    type_id: 3,
    total_amount: 19000000,
    repeat_months: 6,
    payment_due_date: '1405/08/06',
    note: 'از یادآوری پرداخت: تجدید کوچینگ شش ماهه',
  }, '1405/08/04');
  assert.equal(sandbox._jalaliKey(sandbox._db.reminders[0].due_date_jalali), sandbox._jalaliKey('1406/02/06'));
  sandbox._todayJalali = () => [1405, 6, 15];
});

test('first sale that owns the reminder is not treated as an already-renewed cycle', () => {
  sandbox._todayJalali = () => [1405, 8, 4];
  sandbox._db = shabnamWorkspace();
  sandbox._db.reminders[0].due_date_jalali = '1405/08/06';
  sandbox._db.reminders[0].repeat_months = 6;
  sandbox._db.packages[0].payment_due_date = '1405/08/06';
  sandbox._db.packages[0].repeat_months = 6;
  sandbox._db.packages[0].note = '';
  const reminder = sandbox._db.reminders[0];
  const due = reminder.due_date_jalali;
  assert.equal(sandbox._packageCoversReminderCycle(sandbox._db.packages[0], reminder), false);
  const changed = sandbox._reconcileRemindersForRecordedCycleSales();
  assert.equal(changed, false);
  assert.equal(reminder.due_date_jalali, due);
  sandbox._todayJalali = () => [1405, 6, 15];
});

test('reminder delete records tombstones and a durable delete delta', () => {
  assert.match(appSource, /delete: \(id\)=>\{ const row=\(_db\.reminders\|\|\[\]\)\.find/);
  assert.match(appSource, /_recordDeletedItems\('reminders',id\)/);
  assert.match(appSource, /_recordDeletedItems\('package_reminders',row\.package_id\)/);
  assert.match(appSource, /_enqueueDurableBusinessDelta\('reminders',row,'delete'\)/);
  assert.match(appSource, /function _blockedBusinessIds\(/);
  assert.match(appSource, /if \(blocked\.has\(id\)\) return;/);
  assert.match(appSource, /Keep tombstones recorded after overlayBase was cloned/);
});

test('package sync does not recreate a reminder the user deleted', () => {
  sandbox._todayJalali = () => [1405, 8, 6];
  sandbox._db = {
    package_types: [{ id: 3, label: 'کوچینگ' }],
    reminders: [],
    _deletedItems: { package_reminders: { '91': '2026-11-04T00:00:00.000Z' } },
  };
  sandbox._nextId = () => 9;
  sandbox._syncPackageReminder(2, 91, {
    type_id: 3,
    total_amount: 119000000,
    repeat_months: 6,
    payment_due_date: '1405/08/12',
  }, '1405/08/12');
  assert.equal(sandbox._db.reminders.length, 0);
  sandbox._todayJalali = () => [1405, 6, 15];
});

test('local business merge does not resurrect a tombstoned reminder', () => {
  const merge = extractFunction(appSource, '_mergeLocalBusinessCollections');
  const ctx = vm.createContext({
    _db: { reminders: [] },
    _blockedBusinessIds: (key) => key === 'reminders' ? new Set(['7']) : new Set(),
    _mergeBusinessRow: (key, local) => local,
  });
  vm.runInContext(merge, ctx);
  ctx._mergeLocalBusinessCollections({
    reminders: [{ id: 7, title: 'تجدید پکیج: کوچینگ', amount: 119000000 }],
  }, ['reminders']);
  assert.equal(ctx._db.reminders.length, 0);
});

