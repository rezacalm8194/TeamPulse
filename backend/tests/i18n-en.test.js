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
  const code = ['app.html', 'app.js', 'app-todos.js', 'app-extra.js', 'app-finance.js', 'app-sessions.js', 'app-suppliers.js', 'app-partylinks.js', 'app-partners.js', 'app-banksms.js', 'app-guide.js', 'app-ai.js']
    .map(f => fs.existsSync(path.join(ROOT, f)) ? fs.readFileSync(path.join(ROOT, f), 'utf8') : '').join('\n');
  const strip = s => s.replace(/^[^\p{L}\p{N}+—]+|[^\p{L}\p{N})…:.]+$/gu, '');
  // ۱۴۰۵/۰۹/۲۰: «تومان» در کد با _curLabel() ساخته می‌شود (ارز اصلی حساب)
  // نام مشتری و جلسه، عدد، ارز و «(شمسی)» با ${} ساخته می‌شوند؛ تکه‌های بین آن‌ها باید در کد باشند
  const squeeze = s => s.replace(/[\s\\]+/g, '');
  const source = squeeze(code);
  const BUILT = /شاگردان|شاگرد|مشتریان|مشتری|جلسات|جلسه|نوبت‌ها|نوبت ها|نوبت|مراجعه‌ها|مراجعه|شمسی|پرسنل|[0-9۰-۹]+|^View: |^Level by: |^Date |^Fixed monthly cost |[:—\/()«»]/;
  const missing = Object.keys(dict).filter(k => k && !/تومان/.test(k) && !source.includes(squeeze(k)) && !source.includes(squeeze(strip(k))) &&
    !k.split(BUILT).map(squeeze).filter(x => x.length > 1).every(x => source.includes(x)));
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

// ۱۴۰۵/۱۰/۰۲ — باقی متن‌های رابط، الگوهای عدد/ماه و گزینه‌های بدون value
test('accounts that renamed student/session still get the translation', () => {
  const c2 = { window: {}, console, META: { entitySingular: 'مشتری', entityPlural: 'مشتریان', sessionSingular: 'مراجعه', sessionPlural: 'مراجعه‌ها' } };
  vm.createContext(c2);
  vm.runInContext(src, c2);
  const t2 = c2.window.TP_I18N_EN.tr;
  assert.equal(t2('همه مشتریان'), 'All clients');
  assert.equal(t2('مشتری جدید'), 'New client');
  assert.equal(t2('ذخیره مراجعه'), 'Save visit');
  assert.equal(t2('خرید نان مشتری'), null);
});

test('templates with numbers, months and marks', () => {
  assert.equal(tr('آذر ۱۴۰۵ — ۳ دریافت — وصول‌شده ۱۲٬۰۰۰ تومان (تا اینجا)'), 'Azar 1405 — 3 payments — received 12,000 Toman (so far)');
  assert.equal(tr('گزارش سود و زیان — دی ۱۴۰۵'), 'Profit & loss report — Dey 1405');
  assert.equal(tr('سایر: ۳۵٪'), 'Other: 35%');
  assert.equal(tr('چرا این هدف برای من مهم است؟'), 'Why is this goal important to me?');
  assert.equal(tr('پنج میلیون و دویست هزار تومان'), '5,200,000 Toman');
  assert.equal(tr('دریافت ثبت شد ✓'), 'Payment saved ✓');
});

test('titles the user wrote are not half-translated', () => {
  ['پرداخت قبض برق', 'خرید نان', 'ویرایش عکس‌های عروسی', 'حقوق بهاره', 'انتخاب لباس'].forEach(x => assert.equal(tr(x), null, x));
});

test('an option without value keeps its Persian value for saving', () => {
  assert.match(src, /p\.tagName === 'OPTION' && !p\.hasAttribute\('value'\)\) p\.setAttribute\('value'/);
});
