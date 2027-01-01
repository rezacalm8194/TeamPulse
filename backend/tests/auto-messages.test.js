'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const autoCore = require('../utils/autoMessagesCore');
const baleCore = require('../utils/balePayCore');

function createTestDb() {
  const mem = new Database(':memory:');
  mem.exec(`
    CREATE TABLE accounts (id TEXT PRIMARY KEY);
    CREATE TABLE user_data (account_id TEXT PRIMARY KEY, data TEXT, updated_at TEXT);
    CREATE TABLE user_wallets (
      account_id TEXT PRIMARY KEY,
      balance REAL DEFAULT 0,
      daily_cost REAL DEFAULT 1000,
      gift_given INTEGER DEFAULT 0,
      last_charge_check INTEGER,
      created_at INTEGER,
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
  `);
  mem.prepare("INSERT INTO accounts (id) VALUES ('acc1')").run();
  mem.prepare("INSERT INTO user_wallets (account_id, balance) VALUES ('acc1', 1000)").run();
  autoCore.ensureAutoMessagesSchema(mem);
  return mem;
}

test('auto-messages: saves settings, schedules with delay, respects opt-out and cancels on delete', () => {
  const mem = createTestDb();
  autoCore.setAutoMessagesDb(mem);

  const def = autoCore.getSettings('acc1', 'default', mem);
  assert.equal(def.enabled, false);
  assert.equal(def.on_purchase_delay_min, 10);

  const saved = autoCore.saveSettings('acc1', 'default', {
    enabled: true,
    on_purchase_enabled: true,
    on_purchase_delay_min: 15,
    on_purchase_channel: 'bale_then_sms',
    on_purchase_template: 'سلام {نام}، خرید {مبلغ} ثبت شد — {فروشگاه}',
  }, mem);
  assert.equal(saved.enabled, true);
  assert.equal(saved.on_purchase_delay_min, 15);

  // Customer opted out -> not queued
  const skipped = autoCore.enqueueAutoMessage({
    ownerAccountId: 'acc1',
    workspaceId: 'default',
    eventType: 'purchase',
    entityId: 'pkg-1',
    studentId: '10',
    studentName: 'علی',
    phone: '09123456789',
    customerChannelOverride: 'off',
    vars: { name: 'علی', amount: '۵۰۰,۰۰۰ تومان', business: 'فروشگاه تست' },
    nowMs: 1000000,
  }, mem);
  assert.equal(skipped.queued, false);
  assert.equal(skipped.reason, 'customer_opted_out');

  // Normal enqueue with 15 min delay
  const enq = autoCore.enqueueAutoMessage({
    ownerAccountId: 'acc1',
    workspaceId: 'default',
    eventType: 'purchase',
    entityId: 'pkg-2',
    studentId: '11',
    studentName: 'رضا',
    phone: '۰۹۱۲۳۴۵۶۷۸۹',
    vars: { name: 'رضا', amount: '۵۰۰,۰۰۰ تومان', business: 'فروشگاه تست' },
    nowMs: 1000000,
  }, mem);
  assert.equal(enq.queued, true);
  assert.equal(enq.delay_min, 15);
  assert.equal(enq.send_after, 1000000 + 15 * 60 * 1000);

  // Cancel before send (e.g. purchase deleted)
  const cancelled = autoCore.cancelAutoMessages({
    ownerAccountId: 'acc1',
    workspaceId: 'default',
    eventType: 'purchase',
    entityId: 'pkg-2',
  }, mem);
  assert.equal(cancelled.cancelled, 1);

  const list = autoCore.listQueue('acc1', 'default', {}, mem);
  assert.equal(list[0].status, 'cancelled');
  autoCore.setAutoMessagesDb(null);
});

test('auto-messages: falls back from Bale to Kavenegar SMS and debits user wallet', async () => {
  const mem = createTestDb();
  autoCore.setAutoMessagesDb(mem);

  autoCore.saveSettings('acc1', 'default', {
    enabled: true,
    on_payment_enabled: true,
    on_payment_delay_min: 5,
    on_payment_channel: 'bale_then_sms',
  }, mem);

  const enq = autoCore.enqueueAutoMessage({
    ownerAccountId: 'acc1',
    workspaceId: 'default',
    eventType: 'payment',
    entityId: 'pay-9',
    studentId: '22',
    studentName: 'مریم',
    phone: '09121112233',
    vars: { name: 'مریم', amount: '۲۰۰,۰۰۰ تومان', balance: 'حساب شما تسویه است ✓', business: 'آکادمی' },
    nowMs: 1000,
  }, mem);
  assert.equal(enq.queued, true);

  let calledUrl = '';
  const mockFetch = async (url) => {
    calledUrl = String(url);
    return { ok: true, status: 200, json: async () => ({ return: { status: 200 } }) };
  };

  // Before delay elapses -> nothing sent
  const early = await autoCore.processDueAutoMessages({
    db: mem, nowMs: 1000 + 2 * 60 * 1000, kavenegarApiKey: 'test-key', fetchImpl: mockFetch,
  });
  assert.equal(early.length, 0);

  // After delay -> falls back to SMS lookup when no domestic sender is set (2 pages -> 500 تومان, 1000 -> 500)
  const done = await autoCore.processDueAutoMessages({
    db: mem, nowMs: 1000 + 6 * 60 * 1000, kavenegarApiKey: 'test-key', fetchImpl: mockFetch,
  });
  assert.equal(done.length, 1);
  assert.equal(done[0].ok, true);
  assert.equal(done[0].sentChannel, 'sms');
  assert.equal(done[0].pages, 2);
  assert.equal(done[0].costToman, 500);
  assert.match(calledUrl, /api\.kavenegar\.com\/v1\/test-key\/verify\/lookup\.json/);
  assert.match(calledUrl, /template=tp-payment/);
  assert.equal(autoCore.getWalletBalance('acc1', mem), 500);

  const txRow = mem.prepare("SELECT * FROM wallet_transactions WHERE account_id='acc1' AND type='auto_sms'").get();
  assert.ok(txRow);
  assert.equal(txRow.amount, -500);
  assert.equal(autoCore.countSmsPages('سلام علی'), 1);
  assert.equal(autoCore.countSmsPages('ا'.repeat(71)), 2);
  assert.equal(autoCore.countSmsPages('a'.repeat(160)), 1);
  assert.equal(autoCore.countSmsPages('a'.repeat(161)), 2);
  autoCore.setAutoMessagesDb(null);
});

test('auto-messages: insufficient wallet balance fails SMS safely without charging', async () => {
  const mem = createTestDb();
  mem.prepare("UPDATE user_wallets SET balance=100 WHERE account_id='acc1'").run();
  autoCore.setAutoMessagesDb(mem);

  autoCore.saveSettings('acc1', 'default', {
    enabled: true,
    on_purchase_enabled: true,
    on_purchase_delay_min: 0,
    on_purchase_channel: 'sms',
  }, mem);

  autoCore.enqueueAutoMessage({
    ownerAccountId: 'acc1',
    workspaceId: 'default',
    eventType: 'purchase',
    entityId: 'pkg-low',
    studentId: '30',
    studentName: 'سارا',
    phone: '09120001122',
    vars: { name: 'سارا', amount: '۱۰۰,۰۰۰ تومان', business: 'فروشگاه' },
    nowMs: 1000,
  }, mem);

  let smsCalled = false;
  const done = await autoCore.processDueAutoMessages({
    db: mem,
    nowMs: 2000,
    kavenegarApiKey: 'test-key',
    fetchImpl: async () => { smsCalled = true; return { ok: true, json: async () => ({ return: { status: 200 } }) }; },
  });
  assert.equal(done.length, 1);
  assert.equal(done[0].ok, false);
  assert.equal(smsCalled, false);
  assert.equal(autoCore.getWalletBalance('acc1', mem), 100);
  autoCore.setAutoMessagesDb(null);
});

test('auto-messages: uses Bale for free when customer chat is linked', async () => {
  const mem = createTestDb();
  autoCore.setAutoMessagesDb(mem);
  autoCore.saveCustomerBaleChat('acc1', 'default', '44', '987654321', 'ali_bale', mem);

  const origGetCreds = baleCore.getCredentials;
  const origEnsure = baleCore.ensureBaleSchema;
  const origBaleApi = baleCore.baleApi;
  let sentToBale = null;
  baleCore.ensureBaleSchema = () => {};
  baleCore.getCredentials = () => ({ bot_token: '123456:ABCDEFGH12345678' });
  baleCore.baleApi = async (_token, method, body) => { sentToBale = { method, body }; return { ok: true }; };

  try {
    autoCore.saveSettings('acc1', 'default', {
      enabled: true,
      on_purchase_enabled: true,
      on_purchase_delay_min: 0,
      on_purchase_channel: 'bale_then_sms',
    }, mem);
    autoCore.enqueueAutoMessage({
      ownerAccountId: 'acc1',
      workspaceId: 'default',
      eventType: 'purchase',
      entityId: 'pkg-bale',
      studentId: '44',
      studentName: 'علی',
      phone: '09123456789',
      vars: { name: 'علی', amount: '۳۰۰,۰۰۰ تومان', business: 'فروشگاه' },
      nowMs: 1000,
    }, mem);

    const done = await autoCore.processDueAutoMessages({ db: mem, nowMs: 2000, fetchImpl: async () => { throw new Error('should not call sms'); } });
    assert.equal(done.length, 1);
    assert.equal(done[0].ok, true);
    assert.equal(done[0].sentChannel, 'bale');
    assert.equal(done[0].costToman, 0);
    assert.equal(sentToBale.method, 'sendMessage');
    assert.equal(sentToBale.body.chat_id, '987654321');
    assert.equal(autoCore.getWalletBalance('acc1', mem), 1000);
  } finally {
    baleCore.getCredentials = origGetCreds;
    baleCore.ensureBaleSchema = origEnsure;
    baleCore.baleApi = origBaleApi;
    autoCore.setAutoMessagesDb(null);
  }
});

test('auto-messages CSS uses logical properties', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../app.css'), 'utf8');
  const start = css.indexOf('/* Auto-message settings & queue */');
  assert.ok(start > 0);
  const block = css.slice(start, start + 1200);
  assert.doesNotMatch(block, /(?:padding|margin|border)-(?:left|right)\s*:/);
});
