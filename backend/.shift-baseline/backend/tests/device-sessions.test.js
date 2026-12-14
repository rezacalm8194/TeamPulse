'use strict';

// نشست ماندگار دستگاه به‌جای ذخیره‌ی رمز در مرورگر. با node:sqlite اجرا می‌شود.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let DatabaseSync;
try { ({ DatabaseSync } = require('node:sqlite')); } catch (_) { DatabaseSync = null; }
const skip = DatabaseSync ? false : 'node:sqlite در دسترس نیست';
const { createDeviceSessions, deleteDeviceSessionsForAccount } = require('../utils/deviceSessions');

function setup() {
  const db = new DatabaseSync(':memory:');
  let clock = Date.parse('2026-12-02T08:00:00Z');
  return { db, dev: createDeviceSessions(db, { now: () => clock }), tick: ms => { clock += ms; } };
}

test('token stored only as hash; rotation, 2-minute grace, 90-day sliding expiry', { skip }, () => {
  const { db, dev, tick } = setup();
  const t1 = dev.create('A', 'ua');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM device_sessions WHERE token_hash=?').get(t1).n, 0);
  const r1 = dev.rotate(t1);
  assert.equal(r1.accountId, 'A');
  assert.notEqual(r1.token, t1);
  assert.ok(dev.rotate(t1), 'old token works inside grace (second tab)');
  tick(3 * 60 * 1000);
  assert.equal(dev.rotate(t1), null, 'old token dead after grace');
  tick(89 * 86400000);
  const r2 = dev.rotate(r1.token);
  assert.ok(r2, 'used within 90 days → still valid and extended');
  tick(91 * 86400000);
  assert.equal(dev.rotate(r2.token), null, 'unused for 91 days → expired');
});

test('revoke, revokeAll, cap of 20 devices, purge on account delete', { skip }, () => {
  const { db, dev } = setup();
  const a = dev.create('A'); const b = dev.create('A'); const c = dev.create('B');
  dev.revoke(a);
  assert.equal(dev.rotate(a), null);
  assert.ok(dev.rotate(b));
  dev.revokeAll('A');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM device_sessions WHERE account_id='A' AND revoked_at IS NULL").get().n, 0);
  assert.ok(dev.rotate(c), 'other account untouched');
  for (let i = 0; i < 25; i++) dev.create('C');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM device_sessions WHERE account_id='C' AND revoked_at IS NULL").get().n, 20);
  deleteDeviceSessionsForAccount(db, 'C');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM device_sessions WHERE account_id='C'").get().n, 0);
  assert.equal(dev.rotate('short'), null);
});

test('client never stores the password; logout clears device session; legacy password migrates', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'app.js'), 'utf8');
  const save = app.slice(app.indexOf('function _authSaveCredentials('), app.indexOf('function _authLoadDeviceToken('));
  assert.doesNotMatch(save, /password/);
  assert.doesNotMatch(app, /_authSaveCredentials\([^)]*,\s*(password|newPassword|pass)\)/);
  assert.match(app, /TP_DEVICE_SESSION_KEY = 'tp_device_session_v1'/);
  assert.match(app, /\/api\/auth\/refresh/);
  const signOut = app.slice(app.indexOf('async signOut()'), app.indexOf('async requestPhoneCode('));
  assert.match(signOut, /refresh_token: _authLoadDeviceToken\(\)/);
  assert.match(signOut, /_authSaveDeviceToken\(''\)/);
  assert.match(signOut, /localStorage\.removeItem\(TP_AUTH_CREDENTIALS_KEY\)/);
  assert.match(app, /await _auth\.signIn\(creds\.email, creds\.password, \{ remember: true \}\)/);
  assert.match(app, /function _tpIsPublicAuthPath\(path\) \{\s*return \/\^\\\/api\\\/auth\\\/\(login\|register\|refresh\|forgot-password\|google\)/);
  const auth = fs.readFileSync(path.join(__dirname, '..', 'routes', 'auth.js'), 'utf8');
  assert.doesNotMatch(auth, /datetime\("now"\)/, 'better-sqlite3 has SQLITE_DQS=0: double-quoted "now" breaks the query');
});
