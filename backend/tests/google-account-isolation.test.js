'use strict';

// ۱۴۰۵/۰۹/۱۱: بعد از خروج و ورود حساب دیگری در همان صفحه، اتصال Drive/تقویمِ حساب قبلی در حافظه می‌ماند
// و داده‌ی حساب تازه به Drive حساب قبلی فرستاده می‌شد.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', '..', 'app.js'), 'utf8');

function body(start, end) {
  const i = app.indexOf(start);
  assert.ok(i >= 0, start);
  return app.slice(i, app.indexOf(end, i + start.length));
}

test('logout forgets the Google state before the workspace identity changes', () => {
  const signOut = body('async signOut()', 'async requestPhoneCode(');
  const forget = signOut.indexOf('_tpForgetGoogleState()');
  const clear = signOut.indexOf('_gdriveClearSession()');
  const reset = signOut.indexOf('_resetWorkspaceAfterIdentityChange()');
  assert.ok(clear > 0 && forget > clear && reset > forget);
});

test('forget clears memory without writing a session under the new account key', () => {
  const fn = body('function _tpForgetGoogleState()', 'function _tpGoogleAccountChanged(');
  assert.doesNotMatch(fn, /_gdriveWriteSession/);
  for (const f of ['enabled = false', 'token = null', "email = ''", 'clearInterval(_gdrive.beat)', '_boundAccountId = null']) assert.ok(fn.includes(f), f);
});

test('Drive push and Calendar calls refuse when the bound account is not the current one', () => {
  assert.match(body('  async push() {', 'startHeartbeat()'), /_tpGoogleAccountChanged\(this\)[^\n]*_tpForgetGoogleState\(\); return false;/);
  assert.match(body('  async req(url,opts={}) {', 'refreshCalendars'), /_tpGoogleAccountChanged\(this\)/);
  assert.match(body('  async _bgFetch(url, opts = {}) {', '_googleError'), /_tpGoogleAccountChanged\(this\)/);
  assert.match(body('  async importEvents(', '_nextInstance'), /_tpGoogleAccountChanged\(this\)/);
  assert.match(app, /if \(window\._tpGoogleOwnerId && window\._tpGoogleOwnerId !== _googleOauthAccountId\(\)\) _tpForgetGoogleState\(\);/);
});
