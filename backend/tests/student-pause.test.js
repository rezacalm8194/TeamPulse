'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const APP_JS = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const SESS_JS = fs.readFileSync(path.join(ROOT, 'app-sessions.js'), 'utf8').replace(/\r\n/g, '\n');

function pick(src, name) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\b[\\s\\S]*?\\n\\}`);
  const m = src.match(re);
  assert.ok(m, `function ${name} not found`);
  return m[0];
}

test('student pause: calculates exact pause days, shifts renewal due date, and records pause history', async () => {
  const queued = [];
  const student = { id: 42, name: 'مهدی', lname: 'اسرافیلیان', paused_from: '1405/08/09', pause_reason: 'عدم تسویه' };
  const reminders = [
    { id: 1, student_id: 42, title: 'تجدید پکیج: کوچینگ', due_date_jalali: '1405/10/02', repeat_months: 6, source: 'auto_repeat', done: false },
    { id: 2, student_id: 42, title: 'تجدید قدیمی', due_date_jalali: '1405/04/02', repeat_months: 6, source: 'auto_repeat', done: true },
    { id: 3, student_id: 99, title: 'تجدید پکیج: سایت', due_date_jalali: '1405/10/10', repeat_months: 6, source: 'auto_repeat', done: false },
  ];
  const ctx = vm.createContext({
    _db: { students: [student], reminders },
    allStudents: [student],
    currentPage: 'students',
    _todayJalaliStr: () => '1405/10/09',
    enDigits: s => String(s || '').replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))),
    fa: n => String(n),
    readCalendarDateField: () => '1405/10/09',
    document: { getElementById: id => (id === 'stu-resume-shift' ? { checked: true } : null) },
    showToast: () => {},
    closeModal: () => {},
    renderStudents: () => {},
    _enqueueDurableBusinessDelta: (col, row, op) => queued.push([col, row.id, op, row.due_date_jalali]),
    window: {
      api: {
        students: {
          update: async p => {
            if (p.pausePatch) {
              student.paused_from = p.paused_from;
              student.pause_reason = p.pause_reason;
              student.pause_history = p.pause_history;
            }
            return { ok: true };
          },
          getAll: async () => [student],
        },
      },
    },
  });

  vm.runInContext([
    'const div = (a, b) => ~~(a / b); const mod = (a, b) => a - ~~(a / b) * b;',
    pick(APP_JS, 'gregorianToJalali'),
    pick(APP_JS, 'jalaliToGregorian'),
    'function parseJalali(s){const m=String(s||"").match(/^(\\d{4})\\/(\\d{1,2})\\/(\\d{1,2})$/);return m?[+m[1],+m[2],+m[3]]:null;}',
    'const _jalaliParse = parseJalali;',
    'function _formatJalali(y,m,d){return y+"/"+String(m).padStart(2,"0")+"/"+String(d).padStart(2,"0");}',
    pick(APP_JS, '_jalaliDayNum'),
    pick(APP_JS, '_studentIsPaused'),
    pick(APP_JS, '_studentPauseDays'),
    pick(APP_JS, '_shiftJalaliByDays'),
    pick(APP_JS, '_studentOpenRenewalReminders'),
    pick(APP_JS, 'saveStudentResume'),
  ].join('\n'), ctx);

  assert.equal(ctx._studentIsPaused(student), true);
  assert.equal(ctx._studentPauseDays('1405/08/09', '1405/10/09'), 60);
  assert.equal(ctx._shiftJalaliByDays('1405/10/02', 60), '1405/12/02');
  assert.equal(ctx._studentOpenRenewalReminders(42).length, 1);

  await ctx.saveStudentResume(42);
  assert.equal(ctx._studentIsPaused(student), false);
  assert.equal(reminders[0].due_date_jalali, '1405/12/02');
  assert.equal(reminders[1].due_date_jalali, '1405/04/02');
  assert.equal(reminders[2].due_date_jalali, '1405/10/10');
  assert.equal(student.pause_history.length, 1);
  assert.equal(student.pause_history[0].days, 60);
  assert.equal(student.pause_history[0].shifted_reminders, 1);
  assert.deepEqual(queued, [['reminders', 1, 'upsert', '1405/12/02']]);
});

test('sessions board no_month filter skips paused students', () => {
  assert.match(SESS_JS, /if\s*\(\s*filter\s*===\s*'no_month'\s*\)\s*\{[\s\S]*?_studentIsPaused/);
});
