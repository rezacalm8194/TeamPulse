// ۱۴۰۵/۰۹/۲۱ — گزارش کامل واردسازی Google Calendar و تأیید سرور
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '../..');
const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');

test('import counts checked/unchanged/skipped/failed and waits for the server before success', () => {
  const body = app.slice(app.indexOf('async importEvents('), app.indexOf('async _nextInstance('));
  assert.match(body, /checked\+\+/);
  assert.match(body, /unchanged\+\+/);
  assert.match(body, /failed\+\+/);
  assert.match(body, /await Promise\.race\(\[\s*Promise\.resolve\(_syncToServer\(\)\)/);
  assert.match(body, /ثبت روی سرور هنوز تأیید نشده/);
});

test('English mode translates the import report', () => {
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'i18n-en.js'), 'utf8'), ctx);
  const { tr } = ctx.window.TP_I18N_EN;
  assert.equal(
    tr('Google Calendar وارد شد ✓ تقویم «تقویم اصلی»: ۱۲ رویداد بررسی شد — ۳ جدید، ۱ به‌روزرسانی، ۸ بدون تغییر'),
    'Google Calendar imported ✓ Calendar “Main calendar”: 12 events checked — 3 new, 1 updated, 8 unchanged');
  assert.match(tr('تقویم «teampulseir@gmail.com»: ۲ رویداد بررسی شد — ۲ جدید، ۰ به‌روزرسانی، ۰ بدون تغییر. روی این دستگاه وارد شد ولی ثبت روی سرور هنوز تأیید نشده؛ خودکار دوباره تلاش می‌شود و تا آن موقع روی دستگاه‌های دیگر دیده نمی‌شود.'),
    /not confirmed it yet/);
});

test('import reads the target calendar plus the extra calendars chosen in settings', () => {
  const body = app.slice(app.indexOf('async importEvents('), app.indexOf('async _nextInstance('));
  assert.match(body, /const calendarIds = this\.importCalendarIds\(\)/);
  assert.match(body, /for\(const calendarId of calendarIds\)/);
  assert.match(app, /function gcalToggleImportCalendarUI\(/);
  assert.match(app, /if \(t\.gcal_event_id && t\.gcal_calendar_id && this\._isExtraImportCalendar\(t\.gcal_calendar_id\)\) targetCalendarId = t\.gcal_calendar_id;/);
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'i18n-en.js'), 'utf8'), ctx);
  assert.equal(ctx.window.TP_I18N_EN.tr('تقویم «تقویم اصلی، کار»: ۵ رویداد بررسی شد — ۵ جدید، ۰ به‌روزرسانی، ۰ بدون تغییر (فقط تقویم‌های انتخاب‌شده و بازه‌ی ۶ ماه گذشته تا ۱۸ ماه آینده)'),
    'Calendar “Main calendar, کار”: 5 events checked — 5 new, 0 updated, 0 unchanged (selected calendars only, from 6 months ago to 18 months ahead)');
});

// ۱۴۰۵/۰۹/۲۴: فهرست تقویمی که با حساب گوگل دیگری گرفته شده، «primary» را به آن حساب نسبت ندهد
test('a calendar list from another Google account does not redefine "primary"', () => {
  const start = app.indexOf('  _calId(x) {');
  const end = app.indexOf('\n  },\n', app.indexOf('_dropForeignCalendarList() {')) + 5;
  const ctx = { _db: { _gcal_account_email: 'fateme@gmail.com', _gcal_calendars: [{ id: 'reza@gmail.com', primary: true }, { id: 'fateme@gmail.com' }], _gcal_import_calendars: ['reza@gmail.com'] }, console: { warn() {} } };
  vm.createContext(ctx);
  vm.runInContext('var g = {' + app.slice(start, end) + '};', ctx);
  assert.equal(vm.runInContext("g._calId('primary')", ctx), 'fateme@gmail.com');
  assert.equal(vm.runInContext('g._dropForeignCalendarList()', ctx), true);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx._db._gcal_calendars)), [{ id: 'fateme@gmail.com' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx._db._gcal_import_calendars)), []);
});
