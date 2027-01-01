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
    CREATE TABLE user_data (account_id TEXT PRIMARY KEY, data TEXT, data_etag TEXT, updated_at TEXT);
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
  assert.equal(core.markSentByHand({ ownerAccountId: 'other', id: row.id, nowMs: NOW + DAY }, t.db).marked, 0);
  assert.equal(core.markSentByHand({ ownerAccountId: 'a', id: row.id, nowMs: NOW + DAY }, t.db).marked, 1);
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

// ── بازتست مستقل ۱۴۰۵/۱۰/۱۱ ──
const okFetch = log => async url => { log?.push(new URL(url)); return { ok: true, json: async () => ({ return: { status: 200 } }) }; };
const served = (over = {}) => visit({ done: true, scheduled_date: '۱۴۰۵/۱۰/۱۲', time: '09:00', done_at: new Date(NOW - 10 * MIN).toISOString(), ...over });
const live = (t, type = 'review') => t.queue(type).filter(r => ['pending', 'manual'].includes(r.status));
const SEND = Date.UTC(2027, 0, 3, 7, 31);

test('۱ و ۷: خاموش شدن مشتری و تغییر کانال روی پیام منتظر اثر دارد؛ حتی اگر فقط سند سرور عوض شده باشد', async () => {
  const { writeWorkspaceDocument } = require('../utils/documentStore');
  const t = setup();
  const write = () => writeWorkspaceDocument(t.db, 'a', t.doc, { replaceAll: true });
  t.doc.todos.push(served()); write();
  await appt.scanOne('a', 'default', { target: t.db, nowMs: NOW });
  assert.equal(live(t).length, 1);
  appt.saveSettings('a', 'default', { review_channel: 'sms' }, { target: t.db, nowMs: NOW });
  await appt.scanOne('a', 'default', { target: t.db, nowMs: NOW });
  assert.equal(live(t)[0].channel, 'sms');
  t.doc.students[0].auto_message_channel = 'off'; write(); // بدون بازبینی دوباره؛ فقط ارسال
  const urls = [];
  await core.processDueAutoMessages({ db: t.db, nowMs: SEND, kavenegarApiKey: 'k', fetchImpl: okFetch(urls) });
  assert.equal(urls.length, 0);
  assert.equal(t.queue('review')[0].status, 'cancelled');
});

test('۱: خاموش شدن مشتری جلوی پیام منتظر خرید را هم می‌گیرد؛ خطای خواندن داده یعنی فعلاً نفرست', async () => {
  const { writeWorkspaceDocument } = require('../utils/documentStore');
  const t = setup();
  core.enqueueAutoMessage({ ownerAccountId: 'a', eventType: 'purchase', entityId: 'p', studentId: '10', phone: '09120000000', nowMs: NOW }, t.db);
  const urls = [];
  const opts = { db: t.db, nowMs: NOW + DAY, kavenegarApiKey: 'k', fetchImpl: okFetch(urls) };
  await core.processDueAutoMessages({ ...opts, beforeSend: async () => { throw new Error('db'); } });
  assert.equal(t.queue('purchase')[0].status, 'pending');
  t.doc.students[0].auto_message_channel = 'off';
  writeWorkspaceDocument(t.db, 'a', t.doc, { replaceAll: true });
  await core.processDueAutoMessages({ ...opts, nowMs: NOW + 2 * DAY });
  assert.equal(t.queue('purchase')[0].status, 'cancelled');
  assert.equal(urls.length, 0);
});

test('۲: عوض شدن مشتری، پیام و لینک قبلی را باطل و نظرسنجی را به نام مشتری تازه می‌کند', () => {
  const t = setup();
  t.doc.students.push({ id: 13, name: 'مینا', phone: '09130000000' });
  t.doc.todos.push(served()); t.run();
  const before = t.db.prepare('SELECT * FROM todo_feedback_surveys').get();
  t.doc.todos[0].student_id = 13; t.run();
  const [row, ...more] = live(t);
  assert.equal(more.length, 0);
  assert.deepEqual([row.student_id, row.phone, row.student_name], ['13', '09130000000', 'مینا']);
  const after = t.db.prepare('SELECT * FROM todo_feedback_surveys').all();
  assert.equal(after.length, 1);
  assert.deepEqual([after[0].student_id, after[0].customer_name], ['13', 'مینا']);
  assert.ok(after[0].token !== before.token && after[0].short_code !== before.short_code);
  assert.ok(row.message_text.includes('/r/' + after[0].short_code));
});

test('۳: اصلاح شماره روی پیام منتظر می‌نشیند؛ شماره‌ای که بعداً وارد شود هم پیام را زنده می‌کند', () => {
  const t = setup();
  t.doc.todos.push(served(), visit({ id: 2 })); t.run();
  t.doc.students[0].phone = ''; t.run();
  assert.deepEqual([t.queue('review')[0].status, t.queue('booking')[0].status], ['failed', 'failed']);
  t.doc.students[0].phone = '۰۹۱۳ ۱۱۱ ۲۲۳۳'; t.run();
  for (const type of ['review', 'booking']) {
    assert.equal(t.queue(type).length, 1);
    assert.deepEqual([t.queue(type)[0].status, t.queue(type)[0].phone], ['pending', '09131112233']);
  }
});

test('۴: دو ارسال هم‌زمان یک اعتبار را دو بار خرج نمی‌کنند؛ خطای قطعی برمی‌گردد و مهلت تمام‌شده نه', async () => {
  const run = async fetchImpl => {
    const t = setup({}, { balance: 250 });
    for (const id of ['x', 'y']) core.enqueuePrepared({ ownerAccountId: 'a', eventType: 'purchase', entityId: id, studentId: id, phone: '09120000000', channel: 'sms', messageText: 'سلام', sendAfter: NOW }, t.db);
    let calls = 0;
    const opts = { db: t.db, nowMs: NOW, limit: 1, kavenegarApiKey: 'k', beforeSend: async () => {}, fetchImpl: async u => { calls++; await new Promise(r => setTimeout(r, 20)); return fetchImpl(u); } };
    await Promise.all([core.processDueAutoMessages({ ...opts, limit: 2 }), core.processDueAutoMessages({ ...opts, limit: 2 })]);
    return { calls, balance: core.getWalletBalance('a', t.db), rows: t.queue('purchase').map(r => r.status).sort(), tx: t.db.prepare('SELECT SUM(amount) s FROM wallet_transactions').get().s };
  };
  assert.deepEqual(await run(okFetch()), { calls: 1, balance: 0, rows: ['failed', 'sent'], tx: -250 });
  const bad = await run(async () => ({ ok: false, status: 400, json: async () => ({ return: { status: 411, message: 'گیرنده نامعتبر' } }) }));
  assert.deepEqual([bad.balance, bad.tx], [250, 0]);
  const slow = await run(async () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); });
  assert.deepEqual([slow.calls, slow.balance, slow.tx], [1, 0, -250]);
});

test('۵: نظرسنجی دستی قبلی عنوان داخلی را به صفحه عمومی نمی‌برد', () => {
  const t = setup();
  const { ensureSurvey } = require('../utils/feedbackStore');
  ensureSurvey(t.db, { accountId: 'a', workspaceId: 'default', todoId: '1', studentId: '10', taskTitle: 'محرمانه' });
  t.doc.todos.push(served()); t.run();
  const row = t.db.prepare('SELECT * FROM todo_feedback_surveys').get();
  assert.equal(row.task_title, 'محرمانه'); // فقط در گزارش خود کسب‌وکار
  assert.equal(row.public_title, 'فیشیال');
});

test('۶: شماره دقیق سنجیده می‌شود و بریده نمی‌شود', () => {
  const n = core.normalizeIranPhone;
  for (const ok of ['09120000000', '00989120000000', '+98 912 000 0000', '989120000000', '9120000000', '۰۹۱۲۰۰۰۰۰۰۰', '021123، 09120000000']) assert.equal(n(ok), '09120000000', ok);
  for (const bad of ['009891200000009999', '9891200000001', '091200000001', '0912000000', '02188888888', 'abc', '', '+98211234567']) assert.equal(n(bad), '', bad);
  assert.equal(n('+971 50 000 0000'), '971500000000');
  const t = setup();
  t.doc.students[0].phone = '009891200000009999';
  t.doc.todos.push(visit()); t.run();
  assert.equal(t.queue('booking')[0].status, 'failed');
  assert.match(t.queue('booking')[0].error_message, /درست نیست/);
});

test('۸: بایگانی شبانه کار انجام‌شده پیام فردا را از بین نمی‌برد، ولی حذفش چرا', () => {
  const t = setup();
  t.doc.todos.push(served()); t.run();
  t.doc.todos[0].archived = true; t.run(NOW + DAY / 2);
  assert.equal(live(t).length, 1);
  t.doc.todos.length = 0; t.run(NOW + DAY / 2);
  assert.equal(live(t).length, 0);
});

test('۹: تیک پیش از نوبت تا شروع نوبت چیزی نمی‌سازد؛ برداشتن تیک، تأیید رزرو را برمی‌گرداند', async () => {
  const { writeWorkspaceDocument } = require('../utils/documentStore');
  const t = setup();
  const v = visit(); t.doc.todos.push(v); t.run();
  Object.assign(v, { done: true, done_at: new Date(NOW).toISOString() }); t.run();
  assert.deepEqual([live(t).length, live(t, 'booking').length], [0, 0]);
  v.done = false; t.run();
  assert.match(live(t, 'booking')[0].message_text, /ثبت شد/);
  v.done = true; writeWorkspaceDocument(t.db, 'a', t.doc, { replaceAll: true });
  const scan = nowMs => appt.scanOne('a', 'default', { target: t.db, nowMs });
  await scan(NOW);
  assert.equal(await scan(NOW + DAY), null);
  await scan(Date.UTC(2027, 0, 4, 13, 31)); // نوبت شروع شد؛ داده عوض نشده
  assert.equal(live(t).length, 1);
  assert.equal(live(t)[0].send_after, Date.UTC(2027, 0, 5, 7, 30));
});

test('۱۰ و ۱۱: پیام دستی پیش از وقتش ارسال‌شده نمی‌شود و بعد از گذشتن نوبت منقضی می‌شود', async () => {
  const t = setup();
  t.doc.todos.push(served({ student_id: 11 }), visit({ id: 2, student_id: 11 })); t.run();
  const [review] = t.queue('review'); const [booking] = t.queue('booking');
  const mark = (id, nowMs) => core.markSentByHand({ ownerAccountId: 'a', id, nowMs }, t.db);
  assert.deepEqual(mark(review.id, NOW), { marked: 0, reason: 'too_early' });
  const after = Date.UTC(2027, 0, 4, 13, 31);
  assert.deepEqual(mark(booking.id, after), { marked: 0, reason: 'expired' });
  await core.processDueAutoMessages({ db: t.db, nowMs: after });
  assert.equal(t.queue('booking')[0].status, 'cancelled');
  assert.equal(mark(review.id, after).marked, 1);
});

test('۱۰۰ نوبت: پیام یکتا، کسر درست، و بازبینی تکراری بی‌اثر', async () => {
  const t = setup({ booking_channel: 'sms' }, { balance: 500000 });
  for (let i = 0; i < 100; i++) {
    t.doc.students.push({ id: 100 + i, name: 'م' + i, phone: '0912' + String(1000000 + i) });
    t.doc.todos.push(visit({ id: 100 + i, student_id: 100 + i }), served({ id: 300 + i, student_id: 100 + i }), served({ id: 500 + i, student_id: 100 + i }));
  }
  for (let i = 0; i < 20; i++) t.run(NOW + i);
  assert.equal(t.queue('booking').length, 100);
  assert.equal(t.queue('review').length, 100);
  const urls = [];
  for (let i = 0; i < 12; i++) await core.processDueAutoMessages({ db: t.db, nowMs: NOW + 6 * MIN, kavenegarApiKey: 'k', fetchImpl: okFetch(urls) });
  assert.equal(new Set(urls.map(u => u.searchParams.get('receptor'))).size, 100);
  assert.equal(urls.length, 100);
  const cost = t.queue('booking').reduce((sum, r) => sum + r.cost_toman, 0);
  assert.equal(core.getWalletBalance('a', t.db), 500000 - cost);
  assert.equal(t.db.prepare('SELECT COUNT(*) n FROM wallet_transactions').get().n, 100);
  for (let i = 0; i < 5; i++) t.run(NOW + 7 * MIN);
  assert.equal(t.queue('booking').length, 100);
});

test('مشتری‌ای که تازه نظر داده، برای نوبت بعدی در همان فاصله دوباره درخواست نمی‌گیرد', () => {
  const t = setup();
  t.doc.todos.push(served()); t.run();
  t.db.prepare('UPDATE todo_feedback_surveys SET rating=5, submitted_at=?').run(new Date(NOW).toISOString());
  t.run();
  assert.equal(live(t).length, 0);
  t.doc.todos.push(served({ id: 2 })); t.run();
  assert.equal(live(t).length, 0);
});
