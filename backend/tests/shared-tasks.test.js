'use strict';

// کار مشترک بین حساب‌ها، مرحله ۱ (۱۴۰۵/۰۹/۱۲). با node:sqlite اجرا می‌شود.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

let DatabaseSync;
try { ({ DatabaseSync } = require('node:sqlite')); } catch (_) { DatabaseSync = null; }
const { createSharedTasksRouter, deleteSharedTasksForAccount, processSharedReminders } = require('../routes/sharedTasks');
const skip = DatabaseSync ? false : 'node:sqlite در دسترس نیست';

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT, email TEXT, email_verified_at TEXT, google_sub TEXT, google_email TEXT,
      phone TEXT, phone_verified_at TEXT, is_active INTEGER DEFAULT 1, deleted_at TEXT);`);
  const add = db.prepare('INSERT INTO accounts (id,name,email,email_verified_at,google_sub,google_email,phone,phone_verified_at) VALUES (?,?,?,?,?,?,?,?)');
  add.run('E', 'الهام کریمی', 'elham@x.ir', '2026-01-01', null, null, '09120000001', '2026-01-01');
  add.run('F', 'فاطمه حسن‌تبار', 'f@x.ir', null, 'g1', 'fateme@gmail.com', '09120000002', '2026-01-01');
  add.run('U', 'تأییدنشده', 'u@x.ir', null, null, null, '09120000003', null);
  const pushes = [];
  const requireAuth = (req, res, next) => {
    const id = req.get('x-test-user');
    if (!id) return res.status(401).json({ error: 'unauthorized' });
    req.user = { id }; next();
  };
  const app = express();
  app.use(express.json());
  app.use('/api/shared-tasks', createSharedTasksRouter({ db, requireAuth, isWorkspaceActive: (d, o, ws) => ws === 'default', push: async (...a) => { pushes.push(a); }, publicBaseUrl: () => 'https://teampulse.ir' }));
  return new Promise(resolve => {
    const server = app.listen(0, () => {
      const base = `http://127.0.0.1:${server.address().port}/api/shared-tasks`;
      const call = async (user, method, path, body) => {
        const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-test-user': user }, body: body ? JSON.stringify(body) : undefined });
        return { status: r.status, body: await r.json() };
      };
      resolve({ db, server, call, pushes });
    });
  });
}

async function shared(ctx) {
  const t = await ctx.call('E', 'POST', '/', { workspace: 'default', todo_id: '42', title: '۱ عروس و ۲ ساقدوش RAK', date_jalali: '۱۴۰۵/۹/۷', time: '10:30', duration_min: 270, owner_name: 'الهام' });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  return t.body.task;
}

test('invite by gmail → teammate sees it only after verifying, accepts, ticks own done', { skip }, async () => {
  const ctx = await setup();
  try {
    const task = await shared(ctx);
    assert.equal(task.date_jalali, '1405/09/07');
    const inv = await ctx.call('E', 'POST', `/${task.id}/members`, { email: 'Fateme@Gmail.com' });
    assert.equal(inv.status, 200);
    assert.equal(inv.body.member.status, 'pending');
    assert.equal(ctx.pushes.length, 1, 'verified Google account is notified');
    const inbox = await ctx.call('F', 'GET', '/incoming');
    assert.equal(inbox.body.items.length, 1);
    const item = inbox.body.items[0];
    assert.equal(item.title, '۱ عروس و ۲ ساقدوش RAK');
    assert.equal(item.owner_name, 'الهام');
    const acc = await ctx.call('F', 'POST', `/incoming/${item.id}/respond`, { status: 'accepted' });
    assert.equal(acc.status, 200);
    assert.equal(acc.body.item.status, 'accepted');
    const done = await ctx.call('F', 'POST', `/incoming/${item.id}/done`, { done: true });
    assert.equal(done.body.done, true);
    const mine = await ctx.call('E', 'GET', '/mine?workspace=default');
    const m = mine.body.tasks[0].members[0];
    assert.equal(m.status, 'accepted');
    assert.equal(m.name, 'فاطمه حسن‌تبار');
    assert.equal(m.done, true);
    assert.equal(mine.body.tasks[0].owner_done, false, 'her tick does not tick the owner');
  } finally { ctx.server.close(); }
});

test('unverified phone never sees the invite; response never reveals membership', { skip }, async () => {
  const ctx = await setup();
  try {
    const task = await shared(ctx);
    const a = await ctx.call('E', 'POST', `/${task.id}/members`, { phone: '09120000003' });
    const b = await ctx.call('E', 'POST', `/${task.id}/members`, { phone: '09129999999' });
    assert.deepEqual(Object.keys(a.body.member).sort(), Object.keys(b.body.member).sort());
    assert.equal(a.body.member.status, b.body.member.status);
    assert.equal(ctx.pushes.length, 0);
    assert.equal((await ctx.call('U', 'GET', '/incoming')).body.items.length, 0);
    // ایمیل تأییدنشده هم کافی نیست.
    await ctx.call('E', 'POST', `/${task.id}/members`, { email: 'u@x.ir' });
    assert.equal((await ctx.call('U', 'GET', '/incoming')).body.items.length, 0);
  } finally { ctx.server.close(); }
});

test('only the owner edits; edits reach the invitee; self/duplicate invites refused', { skip }, async () => {
  const ctx = await setup();
  try {
    const task = await shared(ctx);
    assert.equal((await ctx.call('E', 'POST', `/${task.id}/members`, { phone: '09120000001' })).status, 400);
    const inv = await ctx.call('E', 'POST', `/${task.id}/members`, { phone: '۰۹۱۲۰۰۰۰۰۰۲' });
    assert.equal(inv.status, 200);
    assert.equal((await ctx.call('E', 'POST', `/${task.id}/members`, { phone: '09120000002' })).status, 409);
    assert.equal((await ctx.call('F', 'POST', `/${task.id}/members`, { phone: '09120000003' })).status, 404, 'invitee cannot invite');
    assert.equal((await ctx.call('F', 'POST', `/${task.id}/cancel`)).status, 404);
    const item = (await ctx.call('F', 'GET', '/incoming')).body.items[0];
    await ctx.call('F', 'POST', `/incoming/${item.id}/respond`, { status: 'accepted' });
    ctx.pushes.length = 0;
    await ctx.call('E', 'POST', '/', { workspace: 'default', todo_id: '42', title: '۱ عروس و ۲ ساقدوش RAK', date_jalali: '1405/09/08', time: '11:00' });
    const after = (await ctx.call('F', 'GET', '/incoming')).body.items[0];
    assert.equal(after.date_jalali, '1405/09/08');
    assert.equal(after.time, '11:00');
    assert.equal(ctx.pushes.length, 1, 'accepted member is told about the change');
    await ctx.call('E', 'POST', `/${task.id}/cancel`);
    assert.equal((await ctx.call('F', 'GET', '/incoming')).body.items[0].cancelled, true);
  } finally { ctx.server.close(); }
});

test('declined invite disappears; removed member loses access; account purge cleans up', { skip }, async () => {
  const ctx = await setup();
  try {
    const task = await shared(ctx);
    const inv = await ctx.call('E', 'POST', `/${task.id}/members`, { email: 'fateme@gmail.com' });
    const item = (await ctx.call('F', 'GET', '/incoming')).body.items[0];
    await ctx.call('F', 'POST', `/incoming/${item.id}/respond`, { status: 'declined' });
    assert.equal((await ctx.call('F', 'GET', '/incoming')).body.items.length, 0);
    await ctx.call('E', 'DELETE', `/${task.id}/members/${inv.body.member.id}`);
    assert.equal((await ctx.call('F', 'POST', `/incoming/${item.id}/respond`, { status: 'accepted' })).status, 404);
    deleteSharedTasksForAccount(ctx.db, 'E');
    assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM shared_tasks').get().n, 0);
    assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM shared_task_members').get().n, 0);
  } finally { ctx.server.close(); }
});

test('reminders: accepted teammate gets her own reminders once, re-armed when the time changes', { skip }, async () => {
  const ctx = await setup();
  try {
    // ۱۴۰۵/۰۹/۱۲ ساعت ۱۰:۳۰ تهران = 2026-12-03T07:00Z
    const t = await ctx.call('E', 'POST', '/', { workspace: 'default', todo_id: '7', title: 'جلسه عروس', date_jalali: '1405/09/12', time: '10:30' });
    await ctx.call('E', 'POST', `/${t.body.task.id}/members`, { email: 'fateme@gmail.com' });
    const item = (await ctx.call('F', 'GET', '/incoming')).body.items[0];
    const sent = [];
    const push = async (...a) => { sent.push(a); };
    // هنوز نپذیرفته: یادآوری نمی‌گیرد.
    assert.equal(await processSharedReminders(ctx.db, push, new Date('2026-12-03T05:00:30Z')), 0);
    await ctx.call('F', 'POST', `/incoming/${item.id}/respond`, { status: 'accepted' });
    assert.deepEqual((await ctx.call('F', 'GET', '/incoming')).body.items[0].remind_mins, [120], 'default: 2 hours before');
    const set = await ctx.call('F', 'POST', `/incoming/${item.id}/reminders`, { mins: [120, 1440] });
    assert.deepEqual(set.body.remind_mins, [1440, 120]);
    assert.equal((await ctx.call('F', 'POST', `/incoming/${item.id}/reminders`, { mins: [7] })).status, 400);
    // یک روز قبل (۲۰ دقیقه دیر، داخل پنجره)، و ۲ ساعت قبل.
    assert.equal(await processSharedReminders(ctx.db, push, new Date('2026-12-02T07:20:00Z')), 1);
    assert.equal(await processSharedReminders(ctx.db, push, new Date('2026-12-02T07:21:00Z')), 0, 'sent once');
    assert.equal(await processSharedReminders(ctx.db, push, new Date('2026-12-03T05:00:10Z')), 1);
    assert.equal(sent[0][0], 'F');
    assert.match(sent[1][3], /ساعت 10:30/);
    // سازنده ساعت را عوض می‌کند → یادآوری ۲ ساعت قبلِ ساعت تازه دوباره فرستاده می‌شود.
    await ctx.call('E', 'POST', '/', { workspace: 'default', todo_id: '7', title: 'جلسه عروس', date_jalali: '1405/09/12', time: '12:00' });
    assert.equal(await processSharedReminders(ctx.db, push, new Date('2026-12-03T06:30:30Z')), 1);
    // بعد از تیک «انجام شد» دیگر یادآوری نمی‌آید؛ یادآوری خیلی دیرشده هم فرستاده نمی‌شود.
    await ctx.call('E', 'POST', '/', { workspace: 'default', todo_id: '7', title: 'جلسه عروس', date_jalali: '1405/09/12', time: '18:00' });
    assert.equal(await processSharedReminders(ctx.db, push, new Date('2026-12-03T13:30:00Z')), 0, 'more than 30 min late');
    await ctx.call('E', 'POST', '/', { workspace: 'default', todo_id: '7', title: 'جلسه عروس', date_jalali: '1405/09/13', time: '18:00' });
    await ctx.call('F', 'POST', `/incoming/${item.id}/done`, { done: true });
    assert.equal(await processSharedReminders(ctx.db, push, new Date('2026-12-04T12:30:10Z')), 0);
  } finally { ctx.server.close(); }
});

test('client: accepted shared tasks count in week strip, month dots, progress and free hours', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'app-todos.js'), 'utf8');
  const fn = name => { const i = src.indexOf('function ' + name + '('); assert.ok(i >= 0, name); return src.slice(i, src.indexOf('\nfunction ', i + 10)); };
  assert.match(fn('_tpTodoDayIndex'), /_tpSharedAccepted\(\)/);
  assert.match(fn('_tpTodoCalIndex'), /bump\(_jalaliKey\(x\.date_jalali\), 'shared'/);
  assert.match(src, /_TP_CAL_DOT_ORDER = \[[^\]]*'shared'/);
  assert.match(fn('_tpTodoDayViewHtml'), /_tpSharedDayStats\(day\)/);
  assert.match(fn('_tpFreeBusy'), /_tpSharedAccepted\(\)/);
  assert.match(fn('_tpFreeSlots'), /_tpFreeBusy\(day, batch, assigneeId\)/);
  assert.match(fn('_tpQuickFreeHtml'), /_tpFreeSlots\(/);
  assert.match(src, /_tpSharedDayStats\(today\)/);
});

test('link invite: one-time, works without a verified phone/email, expires, owner cannot claim', { skip }, async () => {
  const ctx = await setup();
  try {
    const task = await shared(ctx);
    const link = await ctx.call('E', 'POST', `/${task.id}/link`);
    assert.equal(link.status, 200);
    const token = link.body.url.split('shared_task=')[1];
    assert.match(link.body.url, /^https:\/\/teampulse\.ir\/app\.html\?shared_task=/);
    assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM shared_task_members WHERE link_token_hash=?').get(token).n, 0, 'token stored only as hash');
    assert.equal((await ctx.call('F', 'POST', `/${task.id}/link`)).status, 404, 'only the owner makes links');
    assert.equal((await ctx.call('E', 'GET', `/link/${token}`)).status, 400, 'owner cannot claim own link');
    // U شماره و ایمیل تأییدشده ندارد ولی با لینک وارد می‌شود.
    const prev = await ctx.call('U', 'GET', `/link/${token}`);
    assert.equal(prev.status, 200);
    assert.equal(prev.body.title, '۱ عروس و ۲ ساقدوش RAK');
    const acc = await ctx.call('U', 'POST', `/link/${token}/respond`, { status: 'accepted' });
    assert.equal(acc.status, 200, JSON.stringify(acc.body));
    assert.equal(acc.body.item.status, 'accepted');
    assert.equal((await ctx.call('U', 'GET', '/incoming')).body.items.length, 1);
    assert.equal((await ctx.call('F', 'GET', `/link/${token}`)).status, 410, 'used by someone else');
    const mine = (await ctx.call('E', 'GET', '/mine?workspace=default')).body.tasks[0].members[0];
    assert.equal(mine.via_link, true);
    assert.equal(mine.name, 'تأییدنشده');
    // لینک تاریخ‌گذشته
    const old = await ctx.call('E', 'POST', `/${task.id}/link`);
    const oldToken = old.body.url.split('shared_task=')[1];
    ctx.db.prepare("UPDATE shared_task_members SET link_expires_at='2000-01-01 00:00:00' WHERE id=?").run(old.body.member.id);
    assert.equal((await ctx.call('F', 'GET', `/link/${oldToken}`)).status, 410);
  } finally { ctx.server.close(); }
});

test('link opened by someone already invited by phone reuses that invitation', { skip }, async () => {
  const ctx = await setup();
  try {
    const task = await shared(ctx);
    await ctx.call('E', 'POST', `/${task.id}/members`, { email: 'fateme@gmail.com' });
    const item = (await ctx.call('F', 'GET', '/incoming')).body.items[0];
    await ctx.call('F', 'POST', `/incoming/${item.id}/respond`, { status: 'maybe' });
    const token = (await ctx.call('E', 'POST', `/${task.id}/link`)).body.url.split('shared_task=')[1];
    const acc = await ctx.call('F', 'POST', `/link/${token}/respond`, { status: 'accepted' });
    assert.equal(acc.body.item.id, item.id);
    const members = (await ctx.call('E', 'GET', '/mine?workspace=default')).body.tasks[0].members;
    assert.equal(members.length, 1, 'no duplicate member');
    assert.equal(members[0].status, 'accepted');
  } finally { ctx.server.close(); }
});

test('recent collaborators: one-tap invite only for people who accepted before', { skip }, async () => {
  const ctx = await setup();
  try {
    const first = await shared(ctx);
    await ctx.call('E', 'POST', `/${first.id}/members`, { email: 'fateme@gmail.com' });
    assert.equal((await ctx.call('E', 'GET', '/contacts')).body.contacts.length, 0, 'pending invite is not a contact yet');
    const item = (await ctx.call('F', 'GET', '/incoming')).body.items[0];
    await ctx.call('F', 'POST', `/incoming/${item.id}/respond`, { status: 'accepted' });
    const contacts = (await ctx.call('E', 'GET', '/contacts')).body.contacts;
    assert.equal(contacts.length, 1);
    assert.equal(contacts[0].name, 'فاطمه حسن‌تبار');
    assert.equal(contacts[0].target, 'fateme@gmail.com');
    assert.equal(contacts[0].account_id, 'F');
    // کار دوم: دعوت با یک لمس
    const second = (await ctx.call('E', 'POST', '/', { workspace: 'default', todo_id: '43', title: 'عروس دوم', date_jalali: '1405/09/20', time: '09:00' })).body.task;
    ctx.pushes.length = 0;
    const inv = await ctx.call('E', 'POST', `/${second.id}/members`, { account_id: 'F' });
    assert.equal(inv.status, 200, JSON.stringify(inv.body));
    assert.equal(inv.body.member.name, 'فاطمه حسن‌تبار');
    assert.equal(ctx.pushes.length, 1);
    assert.equal((await ctx.call('E', 'POST', `/${second.id}/members`, { account_id: 'F' })).status, 409);
    const inbox = (await ctx.call('F', 'GET', '/incoming')).body.items;
    assert.ok(inbox.some(x => x.title === 'عروس دوم' && x.status === 'pending'));
    // حسابی که هیچ‌وقت همکار نبوده با شناسه دعوت نمی‌شود؛ مخاطبان سازنده‌ی دیگر هم دیده نمی‌شوند.
    assert.equal((await ctx.call('E', 'POST', `/${second.id}/members`, { account_id: 'U' })).status, 404);
    assert.equal((await ctx.call('U', 'GET', '/contacts')).body.contacts.length, 0);
  } finally { ctx.server.close(); }
});

test('messages: only owner and accepted members talk; others notified; unread counts; author deletes', { skip }, async () => {
  const ctx = await setup();
  try {
    const task = await shared(ctx);
    await ctx.call('E', 'POST', `/${task.id}/members`, { email: 'fateme@gmail.com' });
    const item = (await ctx.call('F', 'GET', '/incoming')).body.items[0];
    assert.equal((await ctx.call('F', 'POST', `/tasks/${task.id}/messages`, { body: 'سلام' })).status, 404, 'pending invitee cannot write');
    await ctx.call('F', 'POST', `/incoming/${item.id}/respond`, { status: 'accepted' });
    ctx.pushes.length = 0;
    const sent = await ctx.call('F', 'POST', `/tasks/${task.id}/messages`, { body: '  من ۱۰ دقیقه دیرتر می‌رسم  ' });
    assert.equal(sent.status, 200);
    assert.equal(sent.body.message.body, 'من ۱۰ دقیقه دیرتر می‌رسم');
    assert.equal(ctx.pushes.length, 1);
    assert.equal(ctx.pushes[0][0], 'E', 'owner is notified, not the author');
    let mine = (await ctx.call('E', 'GET', '/mine?workspace=default')).body.tasks[0];
    assert.equal(mine.message_count, 1);
    assert.equal(mine.unread_count, 1);
    const thread = await ctx.call('E', 'GET', `/tasks/${task.id}/messages`);
    assert.equal(thread.body.messages.length, 1);
    assert.equal(thread.body.messages[0].mine, false);
    assert.equal(thread.body.messages[0].author, 'فاطمه حسن‌تبار');
    mine = (await ctx.call('E', 'GET', '/mine?workspace=default')).body.tasks[0];
    assert.equal(mine.unread_count, 0, 'opening the thread marks it read');
    assert.equal((await ctx.call('U', 'GET', `/tasks/${task.id}/messages`)).status, 404, 'outsider cannot read');
    assert.equal((await ctx.call('F', 'POST', `/tasks/${task.id}/messages`, { body: '   ' })).status, 400);
    const long = await ctx.call('E', 'POST', `/tasks/${task.id}/messages`, { body: 'x'.repeat(900) });
    assert.equal(long.body.message.body.length, 500);
    assert.equal((await ctx.call('E', 'DELETE', `/tasks/${task.id}/messages/${sent.body.message.id}`)).status, 404, 'only the author deletes');
    assert.equal((await ctx.call('F', 'DELETE', `/tasks/${task.id}/messages/${sent.body.message.id}`)).status, 200);
    assert.equal((await ctx.call('F', 'GET', `/tasks/${task.id}/messages`)).body.messages.length, 1);
    await ctx.call('E', 'POST', `/${task.id}/cancel`);
    assert.equal((await ctx.call('F', 'POST', `/tasks/${task.id}/messages`, { body: 'باشه' })).status, 409);
    deleteSharedTasksForAccount(ctx.db, 'E');
    assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM shared_task_messages').get().n, 0);
  } finally { ctx.server.close(); }
});

test('outsider delivery: SMS/email only for non-members, with a one-time link, rate-limited, same response', { skip }, async () => {
  const { createInviteDelivery } = require('../utils/inviteDelivery');
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT, email TEXT, email_verified_at TEXT, google_sub TEXT, google_email TEXT,
      phone TEXT, phone_verified_at TEXT, is_active INTEGER DEFAULT 1, deleted_at TEXT);`);
  db.prepare("INSERT INTO accounts (id,name,email,email_verified_at,phone,phone_verified_at) VALUES ('E','الهام کریمی','e@x.ir','2026-01-01','09120000001','2026-01-01')").run();
  db.prepare("INSERT INTO accounts (id,name,email,phone,phone_verified_at) VALUES ('F','فاطمه','f@x.ir','09120000002','2026-01-01')").run();
  const smsCalls = [];
  const mails = [];
  const delivery = createInviteDelivery({
    kavenegarApiKey: 'k', smsTemplate: 'tpinvite', smtpUrl: 'smtp://x', mailFrom: 'TeamPulse <no-reply@teampulse.ir>',
    fetchImpl: async url => { smsCalls.push(url); return { ok: true, json: async () => ({ return: { status: 200 } }) }; },
    mailer: { sendMail: async m => { mails.push(m); } },
  });
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = { id: req.get('x-test-user') }; next(); });
  app.use('/api/shared-tasks', createSharedTasksRouter({ db, requireAuth: (q, r, n) => n(), isWorkspaceActive: () => true, push: async () => {},
    publicBaseUrl: () => 'https://teampulse.ir', delivery }));
  const server = await new Promise(r => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/shared-tasks`;
  const call = async (user, method, path, body) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-test-user': user }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  };
  try {
    const task = (await call('E', 'POST', '/', { workspace: 'default', todo_id: '1', title: 'عروس RAK', date_jalali: '1405/09/20', time: '10:30', owner_name: 'الهام کریمی' })).body.task;
    const member = await call('E', 'POST', `/${task.id}/members`, { phone: '09120000002' });
    const outsider = await call('E', 'POST', `/${task.id}/members`, { phone: '09129999999' });
    await new Promise(r => setTimeout(r, 30));
    assert.equal(smsCalls.length, 1, 'member is not texted; outsider is');
    assert.match(smsCalls[0], /receptor=09129999999/);
    assert.match(smsCalls[0], /template=tpinvite/);
    assert.match(smsCalls[0], /token10=/);
    assert.deepEqual(Object.keys(member.body.member).sort(), Object.keys(outsider.body.member).sort(), 'same response shape');
    assert.equal(outsider.body.member.via_link, false);
    // کد پیامک همان لینک یک‌بارمصرف است.
    const code = decodeURIComponent(smsCalls[0].match(/[?&]token=([^&]+)/)[1]);
    db.prepare("INSERT INTO accounts (id,name,email) VALUES ('N','تازه‌وارد','n@x.ir')").run();
    const prev = await call('N', 'GET', `/link/${code}`);
    assert.equal(prev.status, 200);
    assert.equal(prev.body.title, 'عروس RAK');
    assert.equal((await call('N', 'POST', `/link/${code}/respond`, { status: 'accepted' })).status, 200);
    const mine = (await call('E', 'GET', '/mine?workspace=default')).body.tasks[0].members.find(m => m.target === '09129999999');
    assert.equal(mine.status, 'accepted');
    assert.equal(mine.name, 'تازه‌وارد');
    // ایمیل برای غیرعضو با لینک /i/
    await call('E', 'POST', `/${task.id}/members`, { email: 'friend@gmail.com' });
    await new Promise(r => setTimeout(r, 30));
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, 'friend@gmail.com');
    assert.match(mails[0].html, /https:\/\/teampulse\.ir\/i\/[A-Za-z0-9_-]{20,}/);
    // سقف ۲ دعوت در روز برای یک شماره
    const t2 = (await call('E', 'POST', '/', { workspace: 'default', todo_id: '2', title: 'دوم' })).body.task;
    const t3 = (await call('E', 'POST', '/', { workspace: 'default', todo_id: '3', title: 'سوم' })).body.task;
    await call('E', 'POST', `/${t2.id}/members`, { phone: '09129999999' });
    await call('E', 'POST', `/${t3.id}/members`, { phone: '09129999999' });
    await new Promise(r => setTimeout(r, 30));
    assert.equal(smsCalls.length, 2, 'third SMS to the same number in a day is not sent');
    // عضوی که با ایمیل دعوت شود هم ایمیل می‌گیرد (پیامک نه).
    db.prepare("UPDATE accounts SET email_verified_at='2026-01-01' WHERE id='F'").run();
    await call('E', 'POST', `/${t2.id}/members`, { email: 'f@x.ir' });
    await new Promise(r => setTimeout(r, 30));
    assert.equal(mails.length, 2);
    assert.equal(mails[1].to, 'f@x.ir');
    // ارسال دوباره: فقط برای دعوت بی‌پاسخ، نه زودتر از ۱۰ دقیقه، و فقط سازنده.
    const pend = (await call('E', 'GET', '/mine?workspace=default')).body.tasks.find(t => t.id === t2.id).members.find(m => m.target === 'f@x.ir');
    assert.equal((await call('E', 'POST', `/${t2.id}/members/${pend.id}/resend`)).status, 429);
    db.prepare("UPDATE shared_task_members SET delivered_at='2000-01-01 00:00:00' WHERE id=?").run(pend.id);
    assert.equal((await call('N', 'POST', `/${t2.id}/members/${pend.id}/resend`)).status, 404);
    assert.equal((await call('E', 'POST', `/${t2.id}/members/${pend.id}/resend`)).status, 200);
    await new Promise(r => setTimeout(r, 30));
    assert.equal(mails.length, 3);
  } finally { server.close(); }
});
