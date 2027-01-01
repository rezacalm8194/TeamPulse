'use strict';

// هزینه پیامک فقط با رد قطعی سرویس برمی‌گردد (بازتست مستقل ۱۴۰۵/۱۰/۱۱)
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const Database = require('better-sqlite3');
const core = require('../utils/autoMessagesCore');

const reply = (status, body) => async () => new Response(body, { status });
const fail = props => async () => { throw Object.assign(new Error('x'), props); };
const json = status => JSON.stringify({ return: { status, message: 'رد شد' } });
const UNSURE = [
  ['۲۰۰ با بدنه ناقص', reply(200, '{"return":')],
  ['۲۰۰ بدون وضعیت', reply(200, '{}')],
  ['قطع مهلت هنگام خواندن بدنه', async () => ({ ok: true, status: 200, json: fail({ name: 'AbortError' }) })],
  ['مهلت پیش از پاسخ', fail({ name: 'AbortError' })],
  ['قطع اتصال میانه راه', fail({ cause: { code: 'ECONNRESET' } })],
  ['۵۰۴ بدون بدنه', reply(504, '<html>')],
];
const REFUSED = [
  ['رد صریح', reply(400, json(411))],
  ['۲۰۰ با وضعیت رد', reply(200, json(418))],
  ['۴۰۳ بدون بدنه', reply(403, '')],
  ['نرسیدن به سرویس', fail({ cause: { code: 'ECONNREFUSED' } })],
];

function setup() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE user_data (account_id TEXT PRIMARY KEY, data TEXT, updated_at TEXT);
    CREATE TABLE user_wallets (account_id TEXT PRIMARY KEY, balance REAL, updated_at INTEGER);
    INSERT INTO user_wallets VALUES ('a', 1000, 0);
    CREATE TABLE wallet_transactions (id TEXT PRIMARY KEY, account_id TEXT, type TEXT, amount REAL, description TEXT, created_at INTEGER);`);
  core.ensureAutoMessagesSchema(db);
  return db;
}

// sender خالی = قالب (sendKavenegarLookup)؛ با خط اختصاصی = sendKavenegarSms
async function auto(fetchImpl, sender) {
  const db = setup();
  let calls = 0;
  core.enqueuePrepared({ ownerAccountId: 'a', eventType: 'booking', entityId: '1', studentId: '1', phone: '09120000000', channel: 'sms', messageText: 'سلام', sendAfter: 0 }, db);
  const opts = { db, nowMs: 1, kavenegarApiKey: 'k', kavenegarSender: sender, beforeSend: async () => {}, fetchImpl: (...a) => { calls++; return fetchImpl(...a); } };
  await core.processDueAutoMessages(opts);
  await core.processDueAutoMessages({ ...opts, nowMs: 10 ** 12 });
  return { calls, balance: core.getWalletBalance('a', db), row: db.prepare('SELECT * FROM auto_message_queue').get() };
}

for (const sender of ['', '2000500666']) {
  for (const [name, impl] of UNSURE) {
    test(`نامعلوم، بدون برگشت و بدون ارسال دوباره: ${name}${sender ? ' (خط اختصاصی)' : ''}`, async () => {
      const r = await auto(impl, sender);
      assert.deepEqual([r.calls, r.balance, r.row.status, r.row.cost_toman], [1, 750, 'failed', 250]);
      assert.match(r.row.error_message, /شاید پیامک رفته باشد/);
    });
  }
  for (const [name, impl] of REFUSED) {
    test(`رد قطعی، برگشت کامل: ${name}${sender ? ' (خط اختصاصی)' : ''}`, async () => {
      const r = await auto(impl, sender);
      assert.deepEqual([r.calls, r.balance, r.row.status, r.row.cost_toman], [1, 1000, 'failed', 0]);
    });
  }
}

test('پیامک مستقیم هم همین قاعده را دارد', async () => {
  const send = async fetchImpl => {
    const db = setup();
    const r = await core.sendDirectSms({ ownerAccountId: 'a', phone: '09120000000', message: 'سلام', db, apiKey: 'k', fetchImpl });
    return [r.ok, r.code, r.refunded, core.getWalletBalance('a', db)];
  };
  for (const [name, impl] of UNSURE) assert.deepEqual(await send(impl), [false, 'uncertain', false, 750], name);
  for (const [name, impl] of REFUSED) assert.deepEqual(await send(impl), [false, 'provider_error', true, 1000], name);
});

test('سرور واقعی: سربرگ ۲۰۰ می‌رسد ولی بدنه تا پایان مهلت ۸ ثانیه نه', async t => {
  const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.write('{"return":'); });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const r = await auto((url, init) => fetch('http://127.0.0.1:' + server.address().port, init), '');
  assert.deepEqual([r.calls, r.balance], [1, 750]);
});
