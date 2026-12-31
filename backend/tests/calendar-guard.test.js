// ۱۴۰۵/۰۹/۱۷ — نگهبان تقویم حساب.
// حساب‌های میلادی بارها جاهایی ماه یا روز شمسی دیدند، چون صفحه‌ی تازه تاریخ را خودش
// می‌ساخت (JMONTHS یا _jalaliParse(...)[2]) به‌جای DateService. این تست هر استفاده‌ی
// تازه را می‌گیرد. اگر شکست خورد:
//   • برای نمایش از DateService استفاده کن: disp، dayMonth، monthOf + monthName/monthLabel،
//     monthRange، shiftMonth، currentMonth؛ شماره‌ی روز در تقویم حساب: _tpTodoCalDayNum.
//   • اگر کد واقعاً فقط شمسی است (شاخه‌ای بعد از `if (DateService.isGregorian()) return …`،
//     انتخابگر تاریخ شمسی، منطق تکرار ماهانه‌ی شمسی)، نام تابع را با دلیل به ALLOWED اضافه کن.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '../..');
const FILES = ['app.js', 'app-todos.js', 'app-extra.js', 'app-finance.js', 'app-sessions.js',
  'app-suppliers.js', 'app-partylinks.js', 'app-partners.js', 'reminders.js', 'jalali.js'];

const ALLOWED = {
  JMONTHS: 'تعریف خود آرایه',
  DateService: 'مرجع واحد تقویم حساب',
  openDatePicker: 'انتخابگر تاریخ شمسی (حساب میلادی ورودی میلادی دارد)',
  _calendarPeriodLabel: 'شاخه‌ی شمسی بعد از return شاخه‌ی میلادی',
  _renderTodoCalendarView: 'شاخه‌ی شمسی؛ حساب میلادی به _renderGregorianTodoCalendarView می‌رود',
  _financeImportMonthlyRows: 'ورود خلاصه‌ی ماهانه از نرم‌افزار قبلی: خود فایل ماه شمسی دارد',
  openFinanceImportModal: 'همان ورود؛ جدول ۱۲ ماه شمسی و خواندن نام ماه از اکسل',
  _todoStaffReportOccursOn: 'منطق تکرار ماهانه‌ی شمسی، نه نمایش',
};

// خطی که خودش تقویم را انتخاب می‌کند مجاز است
const SELF_GUARDED = /isGregorian|GMONTHS|DateService\.monthNames/;
const PATTERN = /\bJMONTHS\b|_jalaliParse\([^()]*\)\[2\]/;

function scan() {
  const hits = [];
  for (const file of FILES) {
    const full = path.join(ROOT, file);
    if (!fs.existsSync(full)) continue;
    let owner = '';
    fs.readFileSync(full, 'utf8').split('\n').forEach((line, i) => {
      const m = line.match(/^(?:async\s+)?function\s+([\w$]+)|^(?:const|let|var)\s+([\w$]+)\s*=/);
      if (m) owner = m[1] || m[2];
      if (/^\s*\/\//.test(line) || !PATTERN.test(line)) return;
      if (SELF_GUARDED.test(line) || ALLOWED[owner]) return;
      hits.push(`${file}:${i + 1} [${owner}] ${line.trim().slice(0, 100)}`);
    });
  }
  return hits;
}

test('no hard-coded Jalali month names or day numbers outside the account calendar', () => {
  const hits = scan();
  assert.deepEqual(hits, [], 'تاریخ شمسیِ ثابت در کد نمایشی:\n' + hits.join('\n'));
});

test('the guard really catches the patterns it is meant to catch', () => {
  assert.ok(PATTERN.test('const label = `${JMONTHS[m - 1]} ${y}`;'));
  assert.ok(PATTERN.test('<span>${fa(_jalaliParse(d)[2])}</span>'));
  assert.ok(!PATTERN.test('<span>${fa(_tpTodoCalDayNum(d))}</span>'));
  assert.ok(SELF_GUARDED.test('const names = DateService.isGregorian() ? GMONTHS : JMONTHS;'));
});

test('party statement month/year ranges follow the account calendar', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app-finance.js'), 'utf8');
  const start = src.indexOf('function _partyTxPeriodRange(');
  const body = src.slice(start, src.indexOf('\n}\n', start));
  assert.match(body, /DateService\.currentMonth\(\)/);
  assert.match(body, /DateService\.monthRange/);
  assert.doesNotMatch(body, /formatJalali\(jt\[0\], 1, 1\)/);
});

test('free-time day tabs number the day in the account calendar', () => {
  const vm = require('node:vm');
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const todos = fs.readFileSync(path.join(ROOT, 'app-todos.js'), 'utf8');
  const grab = (s, n) => { const i = s.indexOf(`function ${n}(`); return s.slice(i, s.indexOf('\n}', i) + 2); };
  const label = gregorian => {
    const ctx = vm.createContext({ fa: String, jalaliWeekdayName: () => 'wd', _todayJalaliStr: () => '1405/10/02', _addDays: (y, m, d, n) => [y, m, d + n], DateService: { isGregorian: () => gregorian, disp: s => s } });
    vm.runInContext(['div', 'mod', 'gregorianToJalali', 'jalaliToGregorian', '_jalaliParse', '_jalaliKey', '_formatJalali'].map(n => grab(app, n)).join('\n') + '\n' + grab(todos, '_tpTodoCalDayNum') + '\n' + grab(todos, '_tpFreeDayLabel'), ctx);
    return ctx._tpFreeDayLabel('1405/10/05', true);
  };
  assert.equal(label(false), 'wd 5');
  assert.equal(label(true), 'wd 26'); // 2026-12-26
});
