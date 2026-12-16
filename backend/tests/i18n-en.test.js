// ۱۴۰۵/۰۹/۱۷ — رابط انگلیسی بدون گوگل (i18n-en.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '../..');
const src = fs.readFileSync(path.join(ROOT, 'i18n-en.js'), 'utf8');
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const { tr, dict } = ctx.window.TP_I18N_EN;

test('menus, counters and dates translate; numbers become Latin', () => {
  assert.equal(tr('داشبورد'), 'Dashboard');
  assert.equal(tr('فهرست کارها'), 'Task list');
  assert.equal(tr('🗑 حذف'), '🗑 Delete');
  assert.equal(tr('۰ از ۱۱'), '0 of 11');
  assert.equal(tr('۸ دسامبر ۲۰۲۶'), '8 December 2026');
  assert.equal(tr('آذر ۱۴۰۵'), 'Azar 1405');
  assert.equal(tr('۱۴۰۵/۰۹/۱۷ · ۰ از ۶ انجام شد'), '1405/09/17 · 0 of 6 done');
  assert.equal(tr('۱۳۶ جلسه'), '136 sessions');
  assert.equal(tr('+ افزودن شاگرد'), '+ Add student');
  assert.equal(tr('۱۴'), '14');
});

test('user content is left alone', () => {
  assert.equal(tr('باشگاه'), null);
  assert.equal(tr('ویتامین هام رو بخورم 🔥'), null);
  assert.equal(tr('👥 فاطمه حسن تبار'), null);
  assert.equal(tr('Hello'), null);
});

test('every dictionary entry is a real UI string from the app source', () => {
  const code = ['app.html', 'app.js', 'app-todos.js', 'app-extra.js', 'app-finance.js', 'app-sessions.js', 'app-suppliers.js', 'app-partylinks.js', 'app-banksms.js']
    .map(f => fs.existsSync(path.join(ROOT, f)) ? fs.readFileSync(path.join(ROOT, f), 'utf8') : '').join('\n');
  const strip = s => s.replace(/^[^\p{L}\p{N}+—]+|[^\p{L}\p{N})…:.]+$/gu, '');
  // ۱۴۰۵/۰۹/۲۰: «تومان» در کد با _curLabel() ساخته می‌شود (ارز اصلی حساب)
  const missing = Object.keys(dict).filter(k => k && !/تومان/.test(k) && !code.includes(k) && !code.includes(strip(k)));
  // چند ورودی از قالب‌های ${} ساخته می‌شوند؛ تعدادشان باید کم بماند
  assert.ok(missing.length <= 25, 'entries not found in source:\n' + missing.join('\n'));
});

test('app loads the built-in English and no longer toasts when Google is blocked', () => {
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.match(app, /_tpEnsureChunk\('i18n-en\.js'\)/);
  assert.doesNotMatch(app, /showToast\('ترجمه خودکار در دسترس نیست/);
});

test('the server actually serves i18n-en.js (static allowlist)', () => {
  const { isAllowedStaticPath } = require('../utils/staticServing');
  assert.equal(isAllowedStaticPath('/i18n-en.js'), true);
});
