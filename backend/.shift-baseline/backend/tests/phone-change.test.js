'use strict';

// عوض‌کردن شماره‌ی حساب با کد پیامکی و نمایش وضعیت تکمیل حساب (۱۴۰۵/۰۹/۱۲).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const auth = fs.readFileSync(path.join(__dirname, '..', 'routes', 'auth.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'app.css'), 'utf8');

function routeBody(src, sig) {
  const start = src.indexOf(sig);
  assert.ok(start >= 0, `missing ${sig}`);
  const end = src.indexOf('\nrouter.', start + sig.length);
  return src.slice(start, end < 0 ? undefined : end);
}

test('phone change: password required unless Google account with an unverified phone', () => {
  const body = routeBody(auth, "router.post('/phone/change/request', auth,");
  assert.match(body, /bcrypt\.compare\(currentPassword, user\.password\)/);
  assert.match(body, /else if \(!\(user\.google_sub && !user\.phone_verified_at\)\)/);
  assert.match(body, /password_required/);
  assert.match(body, /owner\.id !== user\.id && owner\.phone_verified_at/, 'a number verified on another account is refused');
  assert.match(body, /SET phone_change_pending=\?/, 'request remembers which number this account asked for');
  assert.match(body, /purpose: 'change'/);
});

test('phone change: the code only counts for the number this account requested, old number kept until then', () => {
  const body = routeBody(auth, "router.post('/phone/change/confirm', auth,");
  assert.match(body, /user\.phone_change_pending !== phone/);
  assert.match(body, /otp\.verifyCode\(\{ phone, purpose: 'change', code: req\.body\.code \}\)/);
  assert.match(body, /phone_verified_at IS NULL"\)\.run\(owner\.id\)/, 'only an unverified holder loses the number');
  assert.match(body, /SET phone=\?, phone_verified_at=datetime\('now'\), phone_change_pending=NULL/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'utils', 'phoneOtp.js'), 'utf8'), /'change'\]\)/);
});

test('settings: phone and Google status are visible, not hidden behind a hint icon', () => {
  const start = app.indexOf('function _accountCompletionHtml()');
  const end = app.indexOf('function _togglePhoneChange()');
  assert.ok(start > 0 && end > start);
  const block = app.slice(start, end);
  assert.doesNotMatch(block, /tp-desc/);
  assert.match(block, /google_email/);
  assert.equal((app.match(/\$\{_recoveryPhoneSectionHtml\(\)\}/g) || []).length, 2, 'owner and teammate account panes');
  assert.match(block, /class="btn btn-primary" id="phone-change-send"/);
});

test('settings: save bars are not sticky inside the settings page', () => {
  assert.match(css, /\.settings-pane \.modal-actions \{\s*position: static;/);
});

test('backup checklist uses the account-synced backup time', () => {
  assert.match(app, /id:'backup',[^\n]*_lastBackupTs\(\)/);
  assert.match(app, /window\.api\.meta\.update\(\{ lastBackupAt: ts \}\)/);
});
