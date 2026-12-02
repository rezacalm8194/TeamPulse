'use strict';

// کد یک‌بارمصرف پیامکی و فرستنده‌ی کاوه‌نگار. با node:sqlite اجرا می‌شود.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let DatabaseSync;
try { ({ DatabaseSync } = require('node:sqlite')); } catch (_) { DatabaseSync = null; }
const skip = DatabaseSync ? false : 'node:sqlite در دسترس نیست';
const { createPhoneOtpService, createKavenegarSender, OtpError } = require('../utils/phoneOtp');

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE accounts (id TEXT PRIMARY KEY, phone TEXT)');
  let clock = Date.parse('2026-12-02T07:00:00Z');
  const sent = [];
  const svc = createPhoneOtpService({ db, secret: 's3cret', now: () => clock, send: async (phone, code) => { sent.push({ phone, code }); } });
  return { db, svc, sent, tick: ms => { clock += ms; } };
}

test('code is sent, stored only as a hash, works once, and old codes die', { skip }, async () => {
  const { db, svc, sent, tick } = setup();
  await svc.requestCode({ phone: '09120000000', purpose: 'reset', ip: '1.1.1.1' });
  assert.match(sent[0].code, /^\d{5}$/);
  const row = db.prepare('SELECT code_hash FROM phone_otps').get();
  assert.notEqual(row.code_hash, sent[0].code);
  assert.equal(svc.verifyCode({ phone: '09120000000', purpose: 'login', code: sent[0].code }), false, 'purpose matters');
  assert.equal(svc.verifyCode({ phone: '09120000000', purpose: 'reset', code: sent[0].code }), true);
  assert.equal(svc.verifyCode({ phone: '09120000000', purpose: 'reset', code: sent[0].code }), false, 'single use');
  tick(91000);
  await svc.requestCode({ phone: '09120000000', purpose: 'reset' });
  const persian = sent[1].code.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  assert.equal(svc.verifyCode({ phone: '09120000000', purpose: 'reset', code: persian }), true, 'Persian digits accepted');
});

test('expires after 3 minutes and locks after 5 wrong tries', { skip }, async () => {
  const { svc, sent, tick } = setup();
  await svc.requestCode({ phone: '09121111111', purpose: 'login' });
  tick(181000);
  assert.equal(svc.verifyCode({ phone: '09121111111', purpose: 'login', code: sent[0].code }), false);
  tick(10000);
  await svc.requestCode({ phone: '09121111111', purpose: 'login' });
  const right = sent[1].code;
  const wrong = right === '00000' ? '11111' : '00000';
  for (let i = 0; i < 5; i++) assert.equal(svc.verifyCode({ phone: '09121111111', purpose: 'login', code: wrong }), false);
  assert.equal(svc.verifyCode({ phone: '09121111111', purpose: 'login', code: right }), false, 'locked after 5 attempts');
});

test('rate limits count the same whether or not an SMS is sent', { skip }, async () => {
  const { svc, sent, tick } = setup();
  await svc.requestCode({ phone: '09122222222', purpose: 'reset', shouldSend: false });
  assert.equal(sent.length, 0);
  await assert.rejects(svc.requestCode({ phone: '09122222222', purpose: 'reset', shouldSend: false }), e => e.code === 'otp_too_soon' && e.retryAfter > 0);
  for (let i = 0; i < 4; i++) { tick(91000); await svc.requestCode({ phone: '09122222222', purpose: 'reset', shouldSend: false }); }
  tick(91000);
  await assert.rejects(svc.requestCode({ phone: '09122222222', purpose: 'reset', shouldSend: false }), e => e.code === 'otp_limit');
  // a code that was never sent cannot be verified
  assert.equal(svc.verifyCode({ phone: '09122222222', purpose: 'reset', code: '12345' }), false);
});

test('failed SMS removes the code and does not block a retry; missing sender = not configured', { skip }, async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE accounts (id TEXT PRIMARY KEY, phone TEXT)');
  let fail = true;
  const svc = createPhoneOtpService({ db, secret: 'x', send: async () => { if (fail) throw new Error('down'); } });
  await assert.rejects(svc.requestCode({ phone: '09123333333', purpose: 'verify' }), e => e instanceof OtpError && e.code === 'sms_failed');
  fail = false;
  await svc.requestCode({ phone: '09123333333', purpose: 'verify' });
  const none = createPhoneOtpService({ db, secret: 'x', send: null });
  await assert.rejects(none.requestCode({ phone: '09124444444', purpose: 'verify' }), e => e.code === 'sms_not_configured');
});

test('kavenegar sender calls verify/lookup and treats non-200 return as failure', async () => {
  assert.equal(createKavenegarSender({ apiKey: '', template: 't' }), null);
  const calls = [];
  const ok = createKavenegarSender({ apiKey: 'KEY', template: 'tp-otp', fetchImpl: async url => { calls.push(url); return { ok: true, json: async () => ({ return: { status: 200 } }) }; } });
  await ok('09125555555', '04321');
  assert.match(calls[0], /^https:\/\/api\.kavenegar\.com\/v1\/KEY\/verify\/lookup\.json\?receptor=09125555555&token=04321&template=tp-otp$/);
  const bad = createKavenegarSender({ apiKey: 'KEY', template: 't', fetchImpl: async () => ({ ok: false, json: async () => ({ return: { status: 418, message: 'credit' } }) }) });
  await assert.rejects(bad('09125555555', '1'), e => e.code === 'sms_failed' && !String(e.message).includes('KEY'));
});

test('auth routes: insecure reset closed, OTP routes present, login-by-code needs a verified phone', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'auth.js'), 'utf8');
  assert.match(src, /router\.post\('\/forgot-password', \(req, res\) => \{\s*res\.status\(410\)/);
  for (const r of ['/forgot-password/request', '/forgot-password/verify', '/login/phone/request', '/login/phone/verify', '/phone/verify/request', '/phone/verify/confirm']) {
    assert.ok(src.includes(`router.post('${r}'`), r);
  }
  assert.match(src, /shouldSend: !!\(user && user\.phone_verified_at\)/);
  assert.match(src, /!user\.phone_verified_at \|\| !otp\.verifyCode/);
  assert.doesNotMatch(src, /UPDATE accounts SET password=\?, updated_at=datetime\('now'\) WHERE id=\?"\)\.run\(hash, user\.id\);\s*\r?\n\s*bumpTokenVersion\(db, user\.id\);\s*\r?\n\s*\}\)\(\);\s*\r?\n\s*logger\.info\('password_reset_by_phone'/);
});

test('registration: Iranian mobile needs an SMS code; abroad allowed without code; gentle nudge for old accounts', () => {
  const auth = fs.readFileSync(path.join(__dirname, '..', 'routes', 'auth.js'), 'utf8');
  assert.ok(auth.includes("router.post('/register/phone/request'"));
  assert.match(auth, /iranPhone && !otp\.verifyCode\(\{ phone: iranPhone, purpose: 'register'/);
  assert.match(auth, /const foreign = !iranPhone && req\.body\.foreign === true/, '+98 numbers are never treated as foreign');
  assert.match(auth, /UPDATE accounts SET phone=NULL[^;]*phone_verified_at IS NULL/, 'only an unverified number can move to its proven owner');
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'app.js'), 'utf8');
  assert.match(app, /id="auth-foreign"/);
  assert.match(app, /_auth\.requestPhoneCode\('register', iranPhone\)/);
  assert.match(app, /function _tpMaybeShowPhoneNudge\(\)/);
  assert.match(app, /_tpPhoneNudgeAction\('abroad'\)/);
  assert.match(app, /_tpPhoneNudgeAction\('google'\)/);
});

test('login accepts a mobile number with the password; registration still asks for email', () => {
  const auth = fs.readFileSync(path.join(__dirname, '..', 'routes', 'auth.js'), 'utf8');
  assert.match(auth, /if \(!email\.includes\('@'\)\) \{\s*const phone = normalizeIranPhone\(email\) \|\| normalizeIntlPhone\(email\)/);
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'app.js'), 'utf8');
  assert.match(app, /isLogin \? 'ایمیل یا شماره موبایل' : 'ایمیل'/);
  assert.match(app, /const loginByPhone = mode === 'login'/);
});
