// ثبت خودکار تراکنش از پیامک بانک (utils/bankSms.js و routes/bankSms.js) — متن‌ها ساختگی‌اند.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const SECRET = 'bank-sms-auto-test-secret-bank-sms-auto-test';
process.env.JWT_SECRET = SECRET;
const Database = require('better-sqlite3');
const { sign } = require('../utils/jwt');
const { ensureAccountTrashSchema } = require('../utils/accountTrash');
const { ensureTeamAccessSchema } = require('../utils/teamAccessSchema');
const { ensureDocumentStoreSchema, writeWorkspaceDocument, loadWorkspaceDocument, loadWorkspaceMeta } = require('../utils/documentStore');
const { setFinanceLock, listFinanceAudit } = require('../utils/financeAudit');
const bank = require('../utils/bankSms');

const NOW = Date.parse('2027-01-01T08:00:00Z'); // ۱۴۰۵/۱۰/۱۱
const OUT = 'حساب1234567890\nبرداشت1,200,000-\n05/10/11-11:20';
const IN = 'حساب1234567890\nواریز2,500,000+\n05/10/11-11:30';
const uid = text => crypto.createHash('sha256').update(text).digest('hex');

function setup(data = {}) {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, name TEXT, business_name TEXT, is_active INTEGER DEFAULT 1)');
  db.prepare("INSERT INTO accounts (id,name) VALUES ('owner','مدیر')").run();
  ensureDocumentStoreSchema(db);
  writeWorkspaceDocument(db, 'owner', { meta: { mainCurrency: 'تومان' }, students: [{ id: 1, name: 'علی' }], payments: [{ id: 5, amount: 1 }],
    expenses: [{ id: 9, amount: 70, date_jalali: '1405/01/01' }], account_transfers: [],
    financial_accounts: [{ id: 1, name: 'ملت', sms_tails: ['7890'] }, { id: 2, name: 'سامان' }], ...data });
  const { code } = bank.createPairCode(db, 'owner', 'default', NOW);
  const { token } = bank.pairDevice(db, code.toLowerCase(), 'گوشی', NOW);
  const device = bank.deviceByToken(db, token);
  const send = (text, extra = {}) => bank.ingestBankSms(db, device, { uid: uid(text), sender: 'BankMellat', text, received_at: NOW, ...extra }, NOW);
  return { db, code, token, device, send, doc: () => loadWorkspaceDocument(db, 'owner').data, inbox: () => bank.bankSmsInbox(db, 'owner', 'default') };
}

test('a clear withdrawal from a known account becomes an expense at once and only once', () => {
  const s = setup();
  const before = loadWorkspaceMeta(s.db, 'owner').etag;
  const result = s.send(OUT);
  assert.equal(result.status, 'recorded');
  assert.match(result.title, /۱۲۰,۰۰۰ تومان/);
  const added = s.doc().expenses.filter(row => row.source === 'bank_sms');
  assert.equal(added.length, 1);
  assert.equal(added[0].amount, 120000);
  assert.equal(added[0].account_id, 1);
  assert.equal(added[0].date_jalali, '1405/10/11');
  assert.equal(added[0].bank_sms_review, true);
  assert.notEqual(loadWorkspaceMeta(s.db, 'owner').etag, before, 'other devices must notice the change');
  assert.equal(s.send(OUT).duplicate, true);
  assert.equal(s.doc().expenses.length, 2);
  assert.equal(s.doc().students.length, 1);
  assert.equal(s.doc().payments.length, 1);
  assert.equal(s.doc().financial_accounts.length, 2);
  assert.equal(listFinanceAudit(s.db, 'owner', {}).rows?.length ?? 1, 1);
});

test('the message text is never stored', () => {
  const s = setup();
  s.send(OUT + '\nنشانی‌محرمانه');
  for (const { name } of s.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()) {
    assert.ok(!JSON.stringify(s.db.prepare(`SELECT * FROM "${name}"`).all()).includes('نشانی‌محرمانه'), name);
  }
});

test('a deposit always waits for the owner', () => {
  const s = setup();
  const sent = s.send(IN);
  assert.equal(sent.status, 'pending');
  assert.equal(sent.title, 'واریز ۲۵۰,۰۰۰ تومان؛ از طرف کی بود؟');
  assert.equal(s.doc().payments.length, 1);
  assert.equal(s.doc().expenses.length, 1);
  const [item] = s.inbox().pending;
  assert.equal(item.kind, 'in');
  assert.equal(item.amount, 2500000);
  assert.equal(sent.item_id, item.id);
  assert.equal(sent.kind, 'in');
  assert.throws(() => bank.recordBankSmsItem(s.db, 'owner', 'default', item.id, 1, NOW), { message: 'invalid_kind' });
  // دو دستگاه هم‌زمان: فقط یکی واریز را برمی‌دارد؛ اگر ذخیره نشود برمی‌گردد.
  bank.closeBankSmsItem(s.db, 'owner', 'default', item.id, 'done', true);
  assert.throws(() => bank.closeBankSmsItem(s.db, 'owner', 'default', item.id, 'done', true), { message: 'item_already_done' });
  bank.closeBankSmsItem(s.db, 'owner', 'default', item.id, 'pending');
  assert.equal(s.inbox().pending.length, 1);
  bank.closeBankSmsItem(s.db, 'owner', 'default', item.id, 'done');
  assert.equal(s.inbox().pending.length, 0);
});

test('the first withdrawal of an unknown account waits; choosing it records every waiting one and teaches the rest', () => {
  const s = setup({ financial_accounts: [{ id: 1, name: 'ملت' }, { id: 2, name: 'سامان', sms_tails: ['1111'] }] });
  const second = OUT.replace('1,200,000', '300,000');
  assert.equal(s.send(OUT).status, 'pending');
  assert.equal(s.send(second).status, 'pending');
  const item = s.inbox().pending.find(row => row.amount === 1200000);
  assert.equal(item.reason, 'unknown_account');
  assert.equal(bank.recordBankSmsItem(s.db, 'owner', 'default', item.id, '1', NOW).recorded, 2);
  assert.deepEqual(s.doc().financial_accounts.map(row => row.sms_tails), [['7890'], ['1111']]);
  assert.equal(s.send(OUT.replace('1,200,000', '410,000')).status, 'recorded');
  assert.equal(s.doc().expenses.length, 4);
  assert.throws(() => bank.recordBankSmsItem(s.db, 'owner', 'default', item.id, '1', NOW), { message: 'item_already_done' });
});

test('a bank that does not print the account is known by its sender', () => {
  const s = setup();
  const text = 'برداشت مبلغ 900,000 ریال انجام شد';
  assert.equal(s.send(text).status, 'pending');
  const [item] = s.inbox().pending;
  assert.equal(item.account_key, 'sender:BankMellat');
  bank.recordBankSmsItem(s.db, 'owner', 'default', item.id, 2, NOW);
  assert.equal(s.send(text.replace('900', '800')).status, 'recorded');
  assert.equal(s.send(text.replace('900', '700'), { sender: 'Other' }).status, 'pending');
});

test('money that may already be in the books is not recorded twice', () => {
  const same = { id: 20, amount: 120000, date_jalali: '1405/10/10' };
  assert.equal(setup({ expenses: [{ ...same, account_id: 1 }] }).send(OUT).status, 'pending');
  assert.equal(setup({ expenses: [same] }).send(OUT).status, 'pending');
  assert.equal(setup({ expenses: [{ ...same, account_id: 2 }] }).send(OUT).status, 'recorded');
  assert.equal(setup({ expenses: [{ ...same, date_jalali: '1405/10/05' }] }).send(OUT).status, 'recorded');
  const moved = setup({ account_transfers: [{ ...same, from_account_id: 1, to_account_id: 2 }] });
  assert.equal(moved.send(OUT).status, 'pending');
  assert.equal(moved.inbox().pending[0].reason, 'maybe_recorded');
});

test('cheques, unclear direction, foreign currency and a locked period wait', () => {
  const reason = (s, text) => { assert.equal(s.send(text).status, 'pending', text); return s.inbox().pending[0].reason; };
  assert.equal(reason(setup(), OUT + '\nبابت چک 4455'), 'cheque');
  assert.equal(reason(setup(), 'حساب1234567890\nمبلغ 1,200,000'), 'unclear');
  assert.equal(reason(setup({ meta: { mainCurrency: 'درهم' } }), OUT), 'currency');
  const locked = setup();
  setFinanceLock(locked.db, 'owner', { date: '1405/10/11', actor: { id: 'owner' } });
  // تاریخ قفل با ساعت واقعی سرور سنجیده می‌شود؛ قفل امروز برای این داده معتبر است.
  assert.equal(reason(locked, OUT), 'locked');
  assert.throws(() => bank.recordBankSmsItem(locked.db, 'owner', 'default', locked.inbox().pending[0].id, 1, NOW), { message: 'finance_period_locked' });
  assert.equal(setup({ meta: { mainCurrency: 'ریال' } }).send(OUT).status, 'recorded');
});

test('password messages and texts without an amount leave nothing behind', () => {
  const s = setup();
  assert.equal(s.send('خرید\nمبلغ 2,000,000 ریال\nرمز پویا: 12345678').status, 'ignored');
  assert.equal(s.send('موجودی:\n12,000,000').status, 'unreadable');
  assert.deepEqual([s.inbox().pending.length, s.inbox().recorded.length], [0, 0]);
});

test('codes worded in other ways are refused by the server too, and an English balance is not an amount', () => {
  const s = setup();
  for (const text of ['کد امنیتی: 48213 مبلغ 2,000,000', 'کد یک‌بار مصرف 48213 خرید 2,000,000', 'one-time code 4455 amount 2,000,000', 'PIN 4455 خرید 2,000,000', 'برداشت 2,000,000 کلمه عبور: 4455', 'گذرواژه 4455 خرید 2,000,000']) {
    assert.equal(s.send(text).status, 'ignored', text);
  }
  assert.equal(s.send('Balance: 12,345,678').status, 'unreadable');
  assert.equal(s.send('برداشت 1,200,000 ریال\nحساب 1234567890\nکد پیگیری 998877').status, 'recorded');
});

test('amounts grouped with plain or narrow spaces are read, and a spaced account number is not', () => {
  const s = setup();
  s.send('برداشت 1 200 000 ریال\nحساب 1234567890\nمانده: 18\u202f900\u202f000');
  assert.equal(s.doc().expenses.find(row => row.source === 'bank_sms').amount, 120000);
  assert.equal(s.send('حساب 123 456 789\nمانده: 18 900 000').status, 'unreadable');
});

test('more than 200 waiting items are counted in full', () => {
  const s = setup();
  for (let i = 0; i < 205; i++) s.send(IN + ' ' + i, { uid: uid('n' + i) });
  assert.deepEqual([s.inbox().pending.length, s.inbox().pending_total], [200, 205]);
});

test('a message that waited for weeks without internet keeps its own day', () => {
  const s = setup();
  assert.equal(s.send('حساب1234567890\nبرداشت1,200,000-', { received_at: NOW - 60 * 86400000 }).status, 'recorded');
  assert.equal(s.doc().expenses.find(row => row.source === 'bank_sms').date_jalali, '1405/08/11');
});

test('a pairing code works once, expires, and the device can be removed', () => {
  const s = setup();
  assert.throws(() => bank.pairDevice(s.db, s.code, 'x', NOW), { message: 'invalid_pair_code' });
  const { code } = bank.createPairCode(s.db, 'owner', 'default', NOW);
  assert.throws(() => bank.pairDevice(s.db, code, 'x', NOW + 11 * 60000), { message: 'invalid_pair_code' });
  assert.equal(bank.removeDevice(s.db, 'someone', s.device.id), false);
  assert.equal(bank.removeDevice(s.db, 'owner', s.device.id), true);
  assert.equal(bank.deviceByToken(s.db, s.token), null);
});

test('on a real server: pairing, sending, the owner app and other accounts', async t => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-bank-sms-'));
  const file = path.join(tempDir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner', is_active INTEGER DEFAULT 1,
    token_version INTEGER DEFAULT 0, business_name TEXT, business_type TEXT, plan TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  ensureAccountTrashSchema(db);
  ensureTeamAccessSchema(db);
  ensureDocumentStoreSchema(db);
  for (const id of ['owner', 'other']) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, `${id}@example.test`, 'x', id);
  writeWorkspaceDocument(db, 'owner', { meta: {}, expenses: [], financial_accounts: [{ id: 1, name: 'ملت', sms_tails: ['7890'] }] });
  db.close();
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), JWT_SECRET: SECRET, DB_PATH: file, DB_SNAPSHOT_DISABLED: '1',
      STORAGE_ROOT: path.join(tempDir, 'storage'), LOG_DIR: path.join(tempDir, 'logs') } });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => (child.exitCode == null ? child.once('exit', resolve) : resolve()));
    fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (await fetch(base + '/api/health').then(res => res.ok, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const call = async (method, url, token, body) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const owner = sign({ id: 'owner' });
  const { code } = (await call('POST', '/api/bank-sms/pair-code?workspace=default', owner, {})).body;
  const { token, account, owner: ownerKey } = (await call('POST', '/api/bank-sms/pair', null, { code, name: 'گوشی' })).body;
  assert.equal(account, 'owner · owner@example.test');
  // گوشی صف مانده را با این شناسه به حساب خودش محدود می‌کند: برای همان حساب ثابت، برای حساب یا میزکار دیگر متفاوت.
  assert.equal(ownerKey, bank.ownerKey('owner', 'default'));
  assert.notEqual(ownerKey, bank.ownerKey('other', 'default'));
  assert.notEqual(ownerKey, bank.ownerKey('owner', 'second'));
  const message = { uid: uid(OUT), sender: 'BankMellat', text: OUT, received_at: Date.now() };
  assert.equal((await call('POST', '/api/bank-sms/ingest', null, message)).status, 401);
  assert.equal((await call('POST', '/api/bank-sms/ingest', owner, message)).status, 401);
  const sent = (await call('POST', '/api/bank-sms/ingest', token, message)).body;
  assert.equal(sent.status, 'recorded');
  const rows = (await call('GET', '/api/data/owner/expenses?changed_since=1&limit=50', owner)).body;
  assert.equal(rows.items.length, 1);
  // توکن گوشی فقط برای فرستادن است.
  assert.equal((await call('GET', '/api/data/owner', token)).status, 401);
  assert.equal((await call('GET', '/api/bank-sms/inbox', token)).status, 401);
  assert.equal((await call('GET', '/api/bank-sms/inbox', sign({ id: 'other' }))).body.recorded.length, 0);
  assert.equal((await call('GET', '/api/bank-sms/inbox', owner)).body.recorded.length, 1);
  assert.equal((await call('GET', '/.well-known/assetlinks.json')).body[0].target.package_name, 'ir.teampulse.app');
  for (const file of ['README.md', 'build.sh', 'AndroidManifest.xml']) assert.equal((await fetch(`${base}/android/${file}`)).status, 404, file);
  assert.equal((await call('POST', '/api/bank-sms/unpair', token)).body.removed, true);
  assert.equal((await call('POST', '/api/bank-sms/ingest', token, message)).status, 401);
});
