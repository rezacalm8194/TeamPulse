'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const core = require('../utils/autoMessagesCore');
const appt = require('../utils/appointmentMessages');
const { ensureFeedbackSchema } = require('../utils/feedbackStore');

const MIN = 60000, DAY = 86400000;
// شنبه ۱۴۰۵/۱۰/۱۲ ساعت ۱۰ صبح تهران
const NOW = Date.UTC(2027, 0, 2, 6, 30);

function setup(appointment = {}, { master = true, balance = 100000, data } = {}) {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY); INSERT INTO accounts VALUES ('a');
    CREATE TABLE user_data (account_id TEXT PRIMARY KEY, data TEXT);
    CREATE TABLE user_wallets (account_id TEXT PRIMARY KEY, balance REAL, updated_at INTEGER);
    CREATE TABLE wallet_transactions (id TEXT PRIMARY KEY, account_id TEXT, type TEXT, amount REAL, description TEXT, created_at INTEGER);`);
  db.prepare("INSERT INTO user_wallets VALUES ('a',?,0)").run(balance);
  core.ensureAutoMessagesSchema(db);
  ensureFeedbackSchema(db);
  core.saveSettings('a', 'default', { enabled: master }, db);
  appt.saveSettings('a', 'default', { booking_enabled: true, review_enabled: true, form_ids: ['1'], address: 'جردن، پلاک ۸', ...appointment },
    { target: db, nowMs: NOW - DAY, masterTurnedOn: true });
  const doc = { meta: { businessName: 'سالن آزمون' }, students: [
    { id: 10, name: 'فاطمه', lname: 'تست', phone: '09120000000' },
    { id: 11, name: 'سارا', phone: '+971500000000' },
    { id: 12, name: 'بی‌پیام', phone: '09120000001', auto_message_channel: 'off' }], staff: [], todos: [], ...data };
  const run = (nowMs = NOW) => appt.reconcile({ owner: 'a', data: doc, target: db, nowMs });
  run(NOW - DAY); // پایه
  const queue = type => db.prepare('SELECT * FROM auto_message_queue WHERE event_type=? ORDER BY rowid').all(type);
  return { db, doc, run, queue };
}
const form = { id: 1, name: 'نوبت سالن', fields: [{ id: 's', label: 'خدمت', type: 'select' }, { id: 'n', label: 'یادداشت داخلی', type: 'text' }] };
const visit = (over = {}) => ({ id: 1, title: 'فاطمه - بدحساب است', note: 'محرمانه', student_id: 10, form, form_values: { s: 'فیشیال', n: 'داخلی' },
  scheduled_date: '۱۴۰۵/۱۰/۱۴', time: '17:00', repeat: 'none', done: false, ...over });

test('تأیید رزرو: متن درست، بدون نوشته داخلی، فقط یک بار', () => {
  const t = setup();
  t.doc.todos.push(visit());
  t.run(); t.run();
  const rows = t.queue('booking');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'pending');
  assert.equal(rows[0].send_after, NOW + 5 * MIN);
  const msg = rows[0].message_text;
  for (const part of ['فاطمه تست', 'سالن آزمون', 'ثبت شد', 'فیشیال', 'دوشنبه', '۱۴ دی', '۱۷:۰۰', 'جردن']) assert.ok(msg.includes(part), part + '\n' + msg);
  assert.ok(!/بدحساب|محرمانه|داخلی|\{|undefined/.test(msg), msg);
});

test('نوبت‌های پیش از روشن شدن، کار بی‌فرم، فرم دیگر، تکراری، گذشته و مشتری خاموش پیام نمی‌گیرند', () => {
  const t = setup({}, { data: { todos: [visit({ id: 90 })] } });
  t.doc.todos.push(visit({ id: 2, form: null }), visit({ id: 3, form: { ...form, id: 2 } }), visit({ id: 4, repeat: 'weekly' }),
    visit({ id: 5, scheduled_date: '۱۴۰۵/۱۰/۱۰' }), visit({ id: 6, student_id: 12 }), visit({ id: 7, time: '' }), visit({ id: 8, student_id: null }));
  t.run();
  assert.equal(t.queue('booking').length, 0);
});

test('افزودن فرم تازه هم نوبت‌های قبلی آن فرم را یک‌باره پیام‌باران نمی‌کند', () => {
  const t = setup();
  t.doc.todos.push(visit({ id: 3, form: { ...form, id: 2 } }));
  t.run();
  appt.saveSettings('a', 'default', { form_ids: ['1', '2'] }, { target: t.db, nowMs: NOW });
  t.run();
  assert.equal(t.queue('booking').length, 0);
  t.doc.todos.push(visit({ id: 4, form: { ...form, id: 2 } }));
  t.run();
  assert.equal(t.queue('booking').length, 1);
});

test('جابه‌جایی پیش از ارسال همان پیام را عوض می‌کند؛ بعد از ارسال «تغییر کرد» می‌رود؛ برگشت به زمان قبلی پیام ندارد', async () => {
  const t = setup();
  const v = visit();
  t.doc.todos.push(v); t.run();
  v.time = '18:30'; t.run(NOW + MIN);
  let live = t.queue('booking').filter(r => r.status === 'pending');
  assert.equal(live.length, 1);
  assert.match(live[0].message_text, /ثبت شد[\s\S]*۱۸:۳۰/);
  await core.processDueAutoMessages({ db: t.db, nowMs: NOW + 10 * MIN, kavenegarApiKey: 'k', fetchImpl: async () => ({ ok: true, json: async () => ({ return: { status: 200 } }) }) });
  assert.equal(t.queue('booking').at(-1).status, 'sent');
  v.scheduled_date = '۱۴۰۵/۱۰/۱۵'; t.run(NOW + 20 * MIN);
  live = t.queue('booking').filter(r => r.status === 'pending');
  assert.match(live[0].message_text, /تغییر کرد[\s\S]*سه‌شنبه/);
  v.scheduled_date = '۱۴۰۵/۱۰/۱۴'; t.run(NOW + 21 * MIN);
  assert.equal(t.queue('booking').filter(r => r.status === 'pending').length, 0);
  v.student_id = 11; t.run(NOW + 22 * MIN); // نوبت به مشتری دیگری داده شد
  assert.equal(t.queue('booking').at(-1).student_name, 'سارا');
  assert.match(t.queue('booking').at(-1).message_text, /ثبت شد/);
});

test('کار عقب‌افتاده‌ای که به امروز منتقل می‌شود پیام «تغییر کرد» نمی‌سازد', () => {
  const t = setup({}, { data: { todos: [visit({ scheduled_date: '۱۴۰۵/۱۰/۱۱', time: '12:00' })] } });
  t.doc.todos[0].scheduled_date = '۱۴۰۵/۱۰/۱۳';
  t.run();
  assert.equal(t.queue('booking').length, 0);
});

test('حذف یا خاموش شدن، پیام منتظر را لغو می‌کند', () => {
  const t = setup();
  t.doc.todos.push(visit()); t.run();
  t.doc.todos.length = 0; t.run();
  assert.equal(t.queue('booking')[0].status, 'cancelled');
  t.doc.todos.push(visit({ id: 2 })); t.run();
  core.saveSettings('a', 'default', { enabled: false }, t.db); t.run();
  assert.equal(t.queue('booking')[1].status, 'cancelled');
});

test('شماره خارج از ایران پیامک نمی‌شود و برای واتساپ آماده می‌ماند', async () => {
  const t = setup();
  t.doc.todos.push(visit({ student_id: 11 })); t.run();
  const row = t.queue('booking')[0];
  assert.equal(row.status, 'manual');
  await core.processDueAutoMessages({ db: t.db, nowMs: NOW + DAY, fetchImpl: async () => { throw new Error('نباید فرستاده شود'); } });
  assert.equal(t.queue('booking')[0].status, 'manual');
  assert.equal(core.markSentByHand({ ownerAccountId: 'other', id: row.id }, t.db).marked, 0);
  assert.equal(core.markSentByHand({ ownerAccountId: 'a', id: row.id }, t.db).marked, 1);
});

test('نوبت ثبت‌شده در نیمه‌شب، صبح پیام می‌گیرد؛ با منطقه زمانی حساب', () => {
  const t = setup({}, { data: { meta: { timezone: 'Asia/Dubai', calendarType: 'gregorian' } } });
  t.doc.todos.push(visit());
  t.run(Date.UTC(2027, 0, 2, 20, 0)); // ۲۴:۰۰ دبی
  const row = t.queue('booking')[0];
  assert.equal(row.send_after, Date.UTC(2027, 0, 3, 4, 0)); // ۸ صبح دبی
  assert.match(row.message_text, /ژانویه/);
  assert.match(row.message_text, /نوبت شما در تیم ما/);
});

test('تشکر و نظر: فردای انجام، ساعت تنظیم‌شده، با لینک کوتاه؛ یک بار در ۳۰ روز', () => {
  const t = setup();
  const done = { done: true, scheduled_date: '۱۴۰۵/۱۰/۱۲', time: '09:00', done_at: new Date(NOW - 10 * MIN).toISOString() };
  t.doc.todos.push(visit(done), visit({ id: 2, ...done })); t.run(); t.run();
  const rows = t.queue('review');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].send_after, Date.UTC(2027, 0, 3, 7, 30)); // ۱۱ صبح فردای تهران
  assert.match(rows[0].message_text, /https:\/\/teampulse\.ir\/r\/[\w-]{12}/);
  t.doc.todos[0].done = false; t.run();
  assert.equal(t.queue('review')[0].status, 'cancelled');
});

test('نظر: تیک کار قدیمی، نوبت انجام‌شده پیش از روشن کردن و نظر ثبت‌شده پیام ندارند', () => {
  const t = setup({ review_gap_days: 0 });
  const at = ms => new Date(ms).toISOString();
  t.doc.todos.push(visit({ id: 1, done: true, scheduled_date: '۱۴۰۵/۰۹/۰۱', done_at: at(NOW) }),
    visit({ id: 2, done: true, scheduled_date: '۱۴۰۵/۱۰/۱۰', done_at: at(NOW - 2 * DAY) }));
  t.run();
  assert.equal(t.queue('review').length, 0);
});

test('قالب‌های کاوه‌نگار نوبت و نظر جدا هستند و نوبت گذشته فرستاده نمی‌شود', async () => {
  const t = setup();
  t.doc.todos.push(visit()); t.run();
  const urls = [];
  const opts = { db: t.db, kavenegarApiKey: 'k', fetchImpl: async u => { urls.push(new URL(u)); return { ok: true, json: async () => ({ return: { status: 200 } }) }; } };
  await core.processDueAutoMessages({ ...opts, nowMs: NOW + 6 * MIN });
  const q = urls[0].searchParams;
  assert.equal(q.get('template'), 'tp-booking');
  assert.equal(q.get('token'), '۱۴۰۵/۱۰/۱۴');
  assert.equal(q.get('token2'), '۱۷:۰۰');
  assert.equal(q.get('token20'), 'سالن آزمون');
  t.doc.todos.push(visit({ id: 2 })); t.run();
  await core.processDueAutoMessages({ ...opts, nowMs: NOW + 5 * DAY });
  assert.equal(urls.length, 1);
  assert.equal(t.queue('booking')[1].status, 'cancelled');
});

test('لینک صفحه نظر فقط نشانی وب سالم است', () => {
  const t = setup();
  const save = review_url => appt.saveSettings('a', 'default', { review_url }, { target: t.db }).review_url;
  assert.equal(save('g.page/r/abc/review'), 'https://g.page/r/abc/review');
  assert.throws(() => save('javascript:alert(1)'), /لینک/);
  assert.equal(save(''), '');
});

test('از سند واقعی سرور: نام کسب‌وکار و منطقه زمانی خوانده می‌شود و بدون تغییر داده دوباره خوانده نمی‌شود', async () => {
  const { writeWorkspaceDocument } = require('../utils/documentStore');
  const t = setup();
  t.db.exec('DROP TABLE user_data; CREATE TABLE user_data (account_id TEXT PRIMARY KEY, data TEXT, data_etag TEXT, updated_at TEXT)');
  const doc = { ...t.doc, meta: { businessName: 'سالن آزمون', timezone: 'Asia/Dubai' } };
  const write = () => writeWorkspaceDocument(t.db, 'a', doc, { replaceAll: true });
  write();
  await appt.scanOne('a', 'default', { target: t.db, nowMs: NOW });
  doc.todos = [visit()];
  write();
  await appt.scanOne('a', 'default', { target: t.db, nowMs: NOW });
  const [row] = t.queue('booking');
  assert.match(row.message_text, /سالن آزمون/);
  assert.equal(JSON.parse(row.meta_json).start_ms, Date.UTC(2027, 0, 4, 13, 0));
  assert.equal(await appt.scanOne('a', 'default', { target: t.db, nowMs: NOW }), null);
});
