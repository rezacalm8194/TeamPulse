// ۱۴۰۵/۰۹/۱۷ — چیدمان چپ‌به‌راست برای رابط انگلیسی (app-ltr.css ساخته‌شده از app.css).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '../..');
const { build } = require('../../scripts/build-ltr-css');

test('app-ltr.css is up to date with app.css (run: node scripts/build-ltr-css.js)', () => {
  const fresh = build(fs.readFileSync(path.join(ROOT, 'app.css'), 'utf8'));
  assert.equal(fs.readFileSync(path.join(ROOT, 'app-ltr.css'), 'utf8'), fresh);
});

test('mirror rules: sidebar on the left, body LTR, intentional LTR islands kept', () => {
  const css = fs.readFileSync(path.join(ROOT, 'app-ltr.css'), 'utf8');
  assert.match(css, /html\[dir="ltr"\] body\{direction:ltr\}/);
  assert.match(css, /\.sidebar\{border-right:1px solid var\(--border\);border-left:none\}/);
  assert.match(css, /\.sidebar\{left:0;right:auto;transform:translateX\(-110%\)/);
  assert.doesNotMatch(css, /\{[^}]*direction:rtl/, 'never turns an LTR island (dates, amounts) into RTL');
  assert.ok(css.split('\n').filter(l => /\{/.test(l) && !/^\s*@|^\/\*|^\s*\}/.test(l)).every(l => /^\s*(:where\(html\[dir="ltr"\]\)|html\[dir="ltr"\])/.test(l)));
});

test('the app loads the LTR stylesheet only for English and the server serves it', () => {
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.match(app, /'\/app-ltr\.css\?v=' \+ TP_ASSET_V/);
  const { isAllowedStaticPath } = require('../utils/staticServing');
  assert.equal(isAllowedStaticPath('/app-ltr.css'), true);
});
