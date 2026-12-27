const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { createPhoneOtpService, createEmailOtpSender, OtpError } = require('../utils/phoneOtp');

const ROOT = path.join(__dirname, '../..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

function memoryDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, phone TEXT, password TEXT, phone_verified_at TEXT, email_verified_at TEXT, is_active INTEGER DEFAULT 1, deleted_at TEXT, created_at TEXT, updated_at TEXT)`);
  return db;
}

test('email OTP sender delivers 5-digit code and phoneOtp service verifies it once', async () => {
  const db = memoryDb();
  const sent = [];
  const mailer = { async sendMail(msg) { sent.push(msg); } };
  const send = createEmailOtpSender({ mailFrom: 'noreply@teampulse.ir', mailer });
  assert.equal(typeof send, 'function');

  const svc = createPhoneOtpService({
    db,
    send,
    secret: 'test-secret',
    notConfiguredCode: 'email_not_configured',
    failedCode: 'email_failed',
  });

  await svc.requestCode({ phone: 'email:user@gmail.com', purpose: 'reset', ip: '1.2.3.4', shouldSend: true });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'user@gmail.com');
  const code = sent[0].text.match(/\b(\d{5})\b/)?.[1];
  assert.ok(code, '5-digit code must be in email text');

  assert.equal(svc.verifyCode({ phone: 'email:user@gmail.com', purpose: 'reset', code: '00000' }), false);
  assert.equal(svc.verifyCode({ phone: 'email:user@gmail.com', purpose: 'reset', code }), true);
  assert.equal(svc.verifyCode({ phone: 'email:user@gmail.com', purpose: 'reset', code }), false);
});

test('email OTP reports email_not_configured when SMTP is missing', async () => {
  const db = memoryDb();
  const send = createEmailOtpSender({});
  assert.equal(send, null);
  const svc = createPhoneOtpService({
    db,
    send,
    secret: 'test-secret',
    notConfiguredCode: 'email_not_configured',
    failedCode: 'email_failed',
  });
  await assert.rejects(
    () => svc.requestCode({ phone: 'email:user@gmail.com', purpose: 'reset', ip: '1.2.3.4', shouldSend: true }),
    err => err instanceof OtpError && err.code === 'email_not_configured' && err.status === 503,
  );
});

test('auth.js, admin.js and app.js wire email password reset, Persian phone normalization, and admin phone editing', () => {
  const authSrc = read('backend/routes/auth.js');
  const adminSrc = read('backend/routes/admin.js');
  const appSrc = read('app.js');

  assert.match(authSrc, /router\.post\('\/forgot-password\/email\/request'/);
  assert.match(authSrc, /router\.post\('\/forgot-password\/email\/verify'/);
  assert.match(authSrc, /function normalizeIranPhone[\s\S]*۰۱۲۳۴۵۶۷۸۹/);
  assert.match(adminSrc, /function normalizeAdminPhone/);
  assert.match(adminSrc, /phone_taken/);
  assert.match(adminSrc, /verify_phone/);
  assert.match(appSrc, /_authSetResetMethod\(\\'email\\'\)/);
  assert.match(appSrc, /requestEmailResetCode/);
  assert.match(appSrc, /resetPasswordWithEmailCode/);
  assert.match(appSrc, /id="admin-edit-phone"/);
  assert.match(appSrc, /id="admin-edit-phone-verified"/);
});
