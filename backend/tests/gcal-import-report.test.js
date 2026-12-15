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

// ۱۴۰۵/۰۹/۲۴: زیر دکمه‌ی واردکردن، حساب گوگل، تقویم‌ها و آخرین دریافت دیده می‌شود
test('settings show which Google account and calendars the import reads', () => {
  assert.match(app, /\$\{_gcal\.enabled \? _gcalImportSourceHtml\(\) : ''\}/);
  const fn = app.slice(app.indexOf('function _gcalImportSourceHtml()'), app.indexOf('// Google Calendar connect UI'));
  const ctx = {
    _teamAccessSession: () => null,
    _gcal: { email: 'fateme@gmail.com', importCalendarIds: () => ['fateme@gmail.com', 'work@group'], calendarLabel: id => id === 'work@group' ? 'کار' : id, calendarId: () => 'fateme@gmail.com' },
    _db: { _gcal_last_import_at: 0 }, fa: x => x, escapeHtml: x => String(x), DateService: { disp: x => x },
    gregorianToJalali: () => [1405, 9, 24], _formatJalali: () => '1405/09/24',
  };
  vm.createContext(ctx);
  vm.runInContext(fn, ctx);
  const html = vm.runInContext('_gcalImportSourceHtml()', ctx);
  assert.match(html, /fateme@gmail\.com/);
  assert.match(html, /تقویم: fateme@gmail\.com، کار/);
  assert.match(html, /آخرین دریافت: هنوز وارد نشده/);
});

// ۱۴۰۵/۰۹/۲۴: نشانگر Google Calendar در فهرست کارها — فقط وقت مشکل
test('task list Google Calendar chip appears only when import is stale or failing', () => {
  const todos = fs.readFileSync(path.join(ROOT, 'app-todos.js'), 'utf8');
  const fn = todos.slice(todos.indexOf('const TODO_GCAL_STALE_MIN'), todos.indexOf('function _todoGcalChipRefresh'));
  const ctx = { _db: { _gcal_last_import_at: Date.now() - 5 * 60000 }, _gcal: { enabled: true, email: 'f@gmail.com', _lastImportError: null }, window: {}, fa: x => String(x), escapeHtml: x => String(x), _todoGcalChipBusy: false, _teamAccessSession: () => null };
  vm.createContext(ctx);
  vm.runInContext(fn, ctx);
  const html = () => vm.runInContext('_todoGcalChipHtml()', ctx);
  assert.match(html(), /<span id="todo-gcal-chip" hidden><\/span>/); // همه‌چیز خوب → پنهان
  ctx._db._gcal_last_import_at = Date.now() - 26 * 3600000;
  assert.match(html(), /todo-gcal-dot stale/);
  assert.match(html(), /آخرین دریافت: 1 روز پیش/);
  ctx._db._gcal_last_import_at = Date.now();
  ctx._gcal._lastImportError = 'کد 403';
  assert.match(html(), /todo-gcal-dot error/);
  assert.match(html(), /خطا در دریافت: کد 403/);
  ctx._gcal.enabled = false;
  assert.equal(html(), '');
  assert.match(todos, /\$\{_todoGcalChipHtml\(\)\}/);
  assert.match(app, /this\._noteImportProblem\(null\);/);
  const c = { window: {}, console }; vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'i18n-en.js'), 'utf8'), c);
  assert.equal(c.window.TP_I18N_EN.tr('Google Calendar (f@gmail.com) · آخرین دریافت: ۲ روز پیش — برای دوباره امتحان کردن بزن'),
    'Google Calendar (f@gmail.com) · last import: 2 days ago — tap to try again');
});

// ۱۴۰۵/۰۹/۲۴: قانون هر تقویم گوگل (دسته، فرم و اتصال به مشتری برای رویدادهای تازه)
test('calendar rule sets category, form (with phone) and links an existing client', () => {
  const start = app.indexOf('  calendarRule(calendarId) {');
  const end = app.indexOf('\n  },\n', app.indexOf('  _applyCalendarRule(row, calendarId) {')) + 5;
  const phoneFn = app.slice(app.indexOf('function _gcalPhoneIn(text) {'), app.indexOf('// ۱۴۰۵/۰۹/۲۴: قانون هر تقویم (دسته و فرم رویدادهای تازه)'));
  const ctx = {
    _db: { _gcal_calendar_rules: { 'clients@group': { category: 'clients', formId: 'f1' } }, students: [{ id: 7, name: 'مریم', phone: '۰۹۱۲۰۰۰۰۰۰۷' }] },
    _todoFormById: id => ({ id, name: 'نوبت', fields: [{ id: 'p', type: 'phone', label: 'شماره' }] }),
    _todoFormSnapshot: f => JSON.parse(JSON.stringify(f)),
  };
  vm.createContext(ctx);
  vm.runInContext(phoneFn + '\nvar g = {_calId: x => String(x || ""),' + app.slice(start, end) + '};', ctx);
  const row = { title: 'مشاوره 0912 000 0007', note: '', category: 'general' };
  assert.equal(vm.runInContext('(r => g._applyCalendarRule(r, "clients@group"))', ctx)(row), true);
  assert.equal(row.category, 'clients');
  assert.equal(row.form.id, 'f1');
  assert.equal(row.form_values.p, '09120000007');
  assert.equal(row.student_id, 7);
  const other = { title: 'x', category: 'general' };
  assert.equal(vm.runInContext('(r => g._applyCalendarRule(r, "other@group"))', ctx)(other), false);
  assert.equal(other.category, 'general');
  assert.match(app, /this\._applyCalendarRule\(row, calendarId\)/);
});

// ۱۴۰۵/۰۹/۲۴: تاریخ فرم در متن رویداد گوگل به تقویم حساب (میلادی) نوشته شود
test('form date lines follow the account calendar in the Google event description', () => {
  const fn = app.slice(app.indexOf('function _todoFormDateForAccount(v) {'), app.indexOf('function _todoFormLines(t) {'));
  const ctx = { DateService: { isGregorian: () => true }, _jalaliParse: s => String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).split('/').map(Number), jalaliToGregorian: () => [2026, 12, 18] };
  vm.createContext(ctx);
  vm.runInContext(fn, ctx);
  assert.equal(vm.runInContext("_todoFormDateForAccount('۱۴۰۵/۰۹/۲۷')", ctx), '2026-12-18');
  ctx.DateService.isGregorian = () => false;
  assert.equal(vm.runInContext("_todoFormDateForAccount('۱۴۰۵/۰۹/۲۷')", ctx), '۱۴۰۵/۰۹/۲۷');
  assert.match(app, /if \(v && f\.type === 'date'\) v = _todoFormDateForAccount\(v\);/);
});
