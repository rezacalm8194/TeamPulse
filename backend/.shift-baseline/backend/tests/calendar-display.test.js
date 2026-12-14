// تقویم حساب (شمسی/میلادی): نمایش تاریخ، نام ماه و دسته‌بندی ماهانه باید از تنظیم حساب پیروی کند
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

const { installDateService } = require('./_date-service-sandbox');
function load(calendarType, today = { year: 2026, month: 11, day: 30 }) {
  return installDateService(vm.createContext({}), calendarType, today);
}
const plain = v => JSON.parse(JSON.stringify(v));

test('gregorian account shows dates as «۳۰ نوامبر ۲۰۲۶»; jalali account keeps the stored date', () => {
  const g = load('gregorian');
  assert.equal(g.disp('۱۴۰۵/۰۹/۰۹'), '۳۰ نوامبر ۲۰۲۶');
  assert.equal(g.dispShort('۱۴۰۵/۰۹/۰۹'), '۲۰۲۶-۱۱-۳۰');
  assert.equal(g.dayMonth('۱۴۰۵/۱۲/۲۴'), '۱۵ مارس');
  const j = load('jalali');
  assert.equal(j.disp('۱۴۰۵/۰۹/۰۹'), '۱۴۰۵/۰۹/۰۹');
  assert.equal(j.dayMonth('۱۴۰۵/۱۲/۲۴'), '۲۴ اسفند');
  assert.equal(g.disp(''), '');
  assert.equal(g.disp('نامعتبر'), 'نامعتبر');
});

test('months follow the account calendar', () => {
  const g = load('gregorian');
  assert.deepEqual(plain(g.currentMonth()), { y: 2026, m: 11 });
  assert.equal(g.monthLabel(g.currentMonth()), 'نوامبر ۲۰۲۶');
  assert.deepEqual(plain(g.monthOf('۱۴۰۵/۰۹/۰۹')), { y: 2026, m: 11 });
  assert.deepEqual(plain(g.monthOf('۱۴۰۵/۰۹/۱۰')), { y: 2026, m: 12 }); // ۱۰ آذر = ۱ دسامبر
  assert.deepEqual(plain(g.shiftMonth({ y: 2026, m: 1 }, -1)), { y: 2025, m: 12 });
  assert.deepEqual(plain(g.shiftMonth({ y: 2026, m: 11 }, 2)), { y: 2027, m: 1 });
  assert.deepEqual(plain(g.monthRange({ y: 2026, m: 11 })), ['۱۴۰۵/۰۸/۱۰', '۱۴۰۵/۰۹/۰۹']);
  assert.equal(g.inMonth('۱۴۰۵/۰۸/۱۰', { y: 2026, m: 11 }), true);
  assert.equal(g.inMonth('۱۴۰۵/۰۸/۰۹', { y: 2026, m: 11 }), false);

  const j = load('jalali');
  assert.deepEqual(plain(j.currentMonth()), { y: 1405, m: 9 });
  assert.equal(j.monthLabel(j.currentMonth()), 'آذر ۱۴۰۵');
  assert.deepEqual(plain(j.monthRange({ y: 1405, m: 12 })), ['۱۴۰۵/۱۲/۰۱', j.monthRange({ y: 1405, m: 12 })[1]]);
  assert.equal(j.inMonth('۱۴۰۵/۰۹/۰۹', { y: 1405, m: 9 }), true);
});

test('monthly records (salary, budget) keep their own calendar: year above 1700 = Gregorian', () => {
  const g = load('gregorian');
  assert.equal(g.isGregorianYear(2026), true);
  assert.equal(g.isGregorianYear(1405), false);
  // رکورد قدیمی شمسی در حساب میلادی همچنان «آبان ۱۴۰۵» است؛ رکورد جدید «نوامبر ۲۰۲۶»
  assert.equal(g.recordMonthLabel(1405, 8), 'آبان ۱۴۰۵');
  assert.equal(g.recordMonthLabel(2026, 11), 'نوامبر ۲۰۲۶');
  // ماهِ یک تاریخ در تقویم رکورد
  assert.deepEqual(plain(g.monthOfForYear('۱۴۰۵/۰۸/۲۰', 1405)), { y: 1405, m: 8 });
  assert.deepEqual(plain(g.monthOfForYear('۱۴۰۵/۰۸/۲۰', 2026)), { y: 2026, m: 11 });
  assert.deepEqual(plain(g.monthOfForYear('۱۴۰۵/۰۸/۰۵', 2026)), { y: 2026, m: 10 });
});

test('screens use the calendar helpers instead of hard-coded Jalali months', () => {
  const extra = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8');
  const finance = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
  const todos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');
  // روند مالی و خلاصهٔ هزینه
  assert.match(appSource, /const\{y:tjy,m:tjm\}=DateService\.currentMonth\(\);/);
  assert.match(extra, /const incomeMonthNames = DateService\.monthNames\(\);/);
  // حقوق: ماه پرداخت‌شده در تقویم خودِ رکورد سنجیده می‌شود
  assert.match(appSource, /function _staffMonthPaid\(staffId, jy, jm, jd = 1\)[\s\S]*?DateService\.monthOfForYear\(dateStr, month\.jy\)/);
  // دریافت‌ها/فروش‌ها
  assert.match(finance, /const mo = DateService\.monthOf\(dateJalali \|\| ''\);/);
  // تقویم کارها: نام فارسی ماه میلادی، نه انگلیسی
  assert.doesNotMatch(todos, /'January','February'/);
  // هیچ toLocaleDateString('fa-IR') باقی نمانده (همیشه شمسی نشان می‌داد)
  for (const src of [appSource, extra, finance, todos]) assert.doesNotMatch(src, /toLocaleDateString\('fa-IR'\)/);
});
