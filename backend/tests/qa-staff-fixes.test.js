const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rootDir = path.resolve(__dirname, '..', '..');
const appJs = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');
const extraJs = fs.readFileSync(path.join(rootDir, 'app-extra.js'), 'utf8');
const todosJs = fs.readFileSync(path.join(rootDir, 'app-todos.js'), 'utf8');

function extractFunction(src, name) {
  const idx = src.indexOf(`function ${name}(`);
  assert.notEqual(idx, -1, `Could not find function ${name}`);
  const bodyStart = src.indexOf('{', idx);
  let depth = 0;
  for (let i = bodyStart; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(idx, i + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

test('S01 & S03: _staffRemainingThisMonth deducts advance payments without reminder, and _staffSummary keeps adjustments out of cash paid', () => {
  const src = [
    extractFunction(appJs, '_isStaffBonusRoleLabel'),
    extractFunction(appJs, '_staffRoleFilledItems'),
    extractFunction(appJs, '_staffRoleItemRate'),
    extractFunction(appJs, '_staffRolePayTotal'),
    extractFunction(appJs, '_staffRemainingThisMonth'),
    extractFunction(appJs, '_staffCountsMissing'),
    extractFunction(appJs, '_staffSummary'),
  ].join('\n');
  const ctx = {
    _db: {
      staff_roles: [{ id: 1, label: 'فروش' }, { id: 2, label: 'انبار' }],
      staff_reminders: [], // no reminder!
      staff_payments: [
        { id: 10, staff_id: 1, amount: 3000000, date_jalali: '1405/10/09', alloc_type: 'month', alloc_jy: 1405, alloc_jm: 10 },
      ],
      staff_adjustments: [
        { id: 1, staff_id: 1, type: 'bonus', amount: 450000, date_jalali: '1405/10/09' },
        { id: 2, staff_id: 1, type: 'penalty', amount: 125000, date_jalali: '1405/10/09' },
        { id: 3, staff_id: 1, type: 'project', amount: 600000, date_jalali: '1405/10/09' },
      ],
      staff_monthly: [],
    },
    DateService: {
      currentMonth: () => ({ y: 1405, m: 10 }),
      inMonth: d => String(d || '').startsWith('1405/10/'),
    },
    _todayJalali: () => [1405, 10, 9],
    _jalaliKey: () => 14051009,
    _daysUntil: () => 0,
    _staffMonthPaid: () => false,
    _staffReminderPaidAmount: () => 0,
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);

  const arash = {
    id: 1,
    salary: 8000000,
    is_active: true,
    roles: [
      { role_id: 1, amount: 75000, count: 12 },
      { role_id: 2, amount: 110000, count: 5.5 },
    ],
  };
  const summary = ctx._staffSummary(arash);
  assert.equal(summary.expectedMonthly, 9505000);
  // S01: 3,000,000 advance is deducted even with NO reminder
  assert.equal(summary.remainingThisMonth, 6505000);
  // S03: adjustments (+925,000) are kept separate from cash paid (3,000,000)
  assert.equal(summary.paidThisMonthAmount, 3000000);
  assert.equal(summary.totalPaid, 3000000);
  assert.equal(summary.adjThisMonth, 925000);
});

test('S02: multi-rate role items preserve exact per-row totals in monthly modal and staffMonthly.add', () => {
  assert.match(extraJs, /const hasSubItems = items\.some\(it => \+\(it\.count \|\| 0\) > 0\);/);
  assert.match(appJs, /const cnt=r\.count!=null\?Number\(r\.count\):1;const rate=Number\(r\.rate\|\|0\);const amt=r\.amount!=null\?Number\(r\.amount\):Math\.round\(rate\*cnt\*100\)\/100;/);
});

test('S05, S06, S07, S08, S09, S10, S11 & S12: zero-pay guard, repeat persistence, reminder copy/sync, unit label, task pending-review split, task_manager no payroll', () => {
  // S05: zero payment rejected
  assert.match(appJs, /مبلغ حقوق این ماه صفر است؛ پرداخت صفر ثبت نمی‌شود/);
  assert.match(appJs, /مبلغ پرداخت باید بیشتر از صفر باشد/);
  // S06: no-reminder repeat preserved on edit
  assert.match(extraJs, /const currentRepeat = existingRem \? Number\(existingRem\.repeat_months \|\| 0\) : \(editing \? Number\(s\?\.repeat_months \?\? 0\) : 1\);/);
  // S07: empty reminders message does not claim all paid
  assert.match(extraJs, /یادآوری سررسیدی ثبت نشده/);
  // S08: unit label instead of hardcoded نفر
  assert.match(extraJs, /واحد، نرخ‌های مختلف/);
  // S09: saveStaffPayment refreshes staff list
  assert.match(extraJs, /if \(typeof currentPage !== 'undefined' && currentPage === 'staff'\) await renderStaff\(\);/);
  // S10: _syncStaffReminderAmountFromStaff updates when 0 / not userEdited
  const syncSrc = extractFunction(extraJs, '_syncStaffReminderAmountFromStaff');
  const amtEl = { value: '0', dataset: {} };
  const ctx = {
    document: { getElementById: id => (id === 'sr-staff' ? { value: '2' } : id === 'sr-amount' ? amtEl : null) },
    window: { _staffReminderStaffList: [{ id: 1, expectedMonthly: 0, remainingThisMonth: 0 }, { id: 2, expectedMonthly: 1787500, remainingThisMonth: 1787500 }] },
  };
  vm.createContext(ctx);
  vm.runInContext(syncSrc, ctx);
  ctx._syncStaffReminderAmountFromStaff();
  assert.equal(amtEl.value, 1787500);

  // S11: pending_review separated from approved done in team tasks
  assert.match(todosJs, /const pendingReviewToday = doneTodayAll\.filter/);
  assert.match(todosJs, /منتظر تأیید/);
  // S12: task_manager preset does not auto-grant staff payroll
  const tmBlock = appJs.slice(appJs.indexOf('task_manager:'), appJs.indexOf('custom:'));
  assert.doesNotMatch(tmBlock, /'staff'/);
});
