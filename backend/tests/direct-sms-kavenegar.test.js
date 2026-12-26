// ارسال مستقیم پیامک با کاوه‌نگار از داخل پنجره پیام مشتری + کسر و برگشت خودکار کیف پول
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const core = require('../utils/autoMessagesCore');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

function makeMemDb(initialBalance = 2000) {
  const mem = new Database(':memory:');
  mem.exec(`
    CREATE TABLE user_wallets (
      account_id TEXT PRIMARY KEY,
      balance REAL NOT NULL DEFAULT 0,
      updated_at INTEGER
    );
    CREATE TABLE wallet_transactions (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      type TEXT NOT NULL,
      amount REAL NOT NULL,
      description TEXT,
      created_at INTEGER
    );
    CREATE TABLE user_data (
      account_id TEXT PRIMARY KEY,
      data TEXT
    );
  `);
  mem.prepare('INSERT INTO user_wallets (account_id, balance, updated_at) VALUES (?, ?, ?)')
    .run('acc-1', initialBalance, Math.floor(Date.now() / 1000));
  return mem;
}

test('sendDirectSms validates phone and message before touching wallet', async () => {
  const mem = makeMemDb(1000);
  const badPhone = await core.sendDirectSms({
    ownerAccountId: 'acc-1',
    phone: '12345',
    message: 'سلام',
    db: mem,
    apiKey: 'test-key',
  });
  assert.equal(badPhone.ok, false);
  assert.equal(badPhone.status, 400);
  assert.equal(badPhone.code, 'invalid_phone');

  const emptyMsg = await core.sendDirectSms({
    ownerAccountId: 'acc-1',
    phone: '09123456789',
    message: '   ',
    db: mem,
    apiKey: 'test-key',
  });
  assert.equal(emptyMsg.ok, false);
  assert.equal(emptyMsg.code, 'empty_message');

  const longMsg = await core.sendDirectSms({
    ownerAccountId: 'acc-1',
    phone: '09123456789',
    message: 'س'.repeat(605),
    db: mem,
    apiKey: 'test-key',
  });
  assert.equal(longMsg.ok, false);
  assert.equal(longMsg.code, 'message_too_long');

  const bal = mem.prepare('SELECT balance FROM user_wallets WHERE account_id=?').get('acc-1').balance;
  assert.equal(bal, 1000);
});

test('sendDirectSms returns 402 when wallet balance is insufficient', async () => {
  const mem = makeMemDb(100); // کمتر از ۲۵۰ تومان
  let called = false;
  const res = await core.sendDirectSms({
    ownerAccountId: 'acc-1',
    phone: '09123456789',
    message: 'سلام تست',
    studentName: 'رضا',
    db: mem,
    apiKey: 'test-key',
    fetchImpl: async () => { called = true; return { ok: true, json: async () => ({ return: { status: 200 } }) }; },
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 402);
  assert.equal(res.code, 'insufficient_balance');
  assert.equal(called, false);
  assert.equal(mem.prepare('SELECT balance FROM user_wallets WHERE account_id=?').get('acc-1').balance, 100);
});

test('sendDirectSms debits wallet by SMS pages and posts to Kavenegar on success', async () => {
  const mem = makeMemDb(1500);
  const calls = [];
  const twoPageMsg = 'سلام '.repeat(20).trim(); // 100 chars Persian => 2 pages => 500 Toman
  const res = await core.sendDirectSms({
    ownerAccountId: 'acc-1',
    phone: '۰۹۱۲۳۴۵۶۷۸۹',
    message: twoPageMsg,
    studentName: 'علی',
    db: mem,
    apiKey: 'kave-test-key',
    sender: '2000500666',
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return { ok: true, status: 200, json: async () => ({ return: { status: 200 } }) };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.simulated, false);
  assert.equal(res.pages, 2);
  assert.equal(res.cost_toman, 500);
  assert.equal(res.balance_after, 1000);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /api\.kavenegar\.com\/v1\/kave-test-key\/sms\/send\.json$/);
  assert.match(calls[0].init.body, /receptor=09123456789/);
  assert.match(calls[0].init.body, /sender=2000500666/);

  const txRow = mem.prepare('SELECT type, amount FROM wallet_transactions WHERE account_id=?').get('acc-1');
  assert.equal(txRow.type, 'direct_sms');
  assert.equal(txRow.amount, -500);
});

test('sendDirectSms automatically refunds wallet if Kavenegar fails', async () => {
  const mem = makeMemDb(1000);
  const res = await core.sendDirectSms({
    ownerAccountId: 'acc-1',
    phone: '09123456789',
    message: 'سلام تست خطا',
    studentName: 'سارا',
    db: mem,
    apiKey: 'kave-test-key',
    fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({ return: { status: 500, message: 'Server busy' } }) }),
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 502);
  assert.equal(res.code, 'provider_error');
  assert.equal(res.refunded, true);
  assert.equal(res.balance_after, 1000);

  const txRows = mem.prepare('SELECT type, amount FROM wallet_transactions WHERE account_id=? ORDER BY rowid ASC').all('acc-1');
  assert.deepEqual(txRows, [
    { type: 'direct_sms', amount: -250 },
    { type: 'direct_sms_refund', amount: 250 },
  ]);
});

test('direct SMS route and CRM modal UI are wired in staging', () => {
  const routeSrc = read('backend/routes/autoMessages.js');
  const appSrc = read('app.js');
  const cssSrc = read('app.css');
  assert.match(routeSrc, /router\.post\('\/send-direct',\s*auth/);
  assert.match(appSrc, /data-crm-pick="direct_sms"/);
  assert.match(appSrc, /\/api\/auto-messages\/send-direct/);
  assert.match(appSrc, /function _crmCountSmsPages\(/);
  assert.match(cssSrc, /\.crm-direct-sms-info/);
});
