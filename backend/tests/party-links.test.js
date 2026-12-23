'use strict';

// اتصال حساب‌ها و ارسال صورتحساب. با node:sqlite اجرا می‌شود تا به باینری better-sqlite3 وابسته نباشد.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

let DatabaseSync;
try { ({ DatabaseSync } = require('node:sqlite')); } catch (_) { DatabaseSync = null; }

const { createPartyLinksRouter, deletePartyLinksForAccount, stripActiveContent } = require('../routes/partyLinks');

function setup(opts = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT, email TEXT, is_active INTEGER DEFAULT 1, deleted_at TEXT);
    CREATE TABLE account_workspaces (owner_account_id TEXT, workspace_id TEXT, deleted_at TEXT);`);
  for (const [id, name] of [['A', 'رضا صفری'], ['B', 'حسن تبار'], ['C', 'غریبه']]) {
    db.prepare('INSERT INTO accounts (id,name,email) VALUES (?,?,?)').run(id, name, id + '@x.ir');
  }
  db.prepare("INSERT INTO account_workspaces VALUES ('A','acc_second1',NULL)").run();
  const requireAuth = (req, res, next) => {
    const id = req.get('x-test-user');
    if (!id) return res.status(401).json({ error: 'unauthorized' });
    req.user = { id };
    next();
  };
  const isWorkspaceActive = (d, owner, ws) => ws === 'default'
    || !!d.prepare('SELECT 1 FROM account_workspaces WHERE owner_account_id=? AND workspace_id=? AND deleted_at IS NULL').get(owner, ws);
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/api/party-links', createPartyLinksRouter({ db, requireAuth, publicBaseUrl: () => 'https://teampulse.ir', isWorkspaceActive, push: opts.push }));
  app.use((err, req, res, next) => res.status(500).json({ error: String(err && err.message) }));
  return new Promise(resolve => {
    const server = app.listen(0, () => {
      const base = `http://127.0.0.1:${server.address().port}/api/party-links`;
      const call = async (user, method, path, body) => {
        const r = await fetch(base + path, {
          method,
          headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': user } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
        return { status: r.status, body: await r.json() };
      };
      resolve({ db, server, call });
    });
  });
}

async function linked(ctx) {
  const inv = await ctx.call('A', 'POST', '/invites', { workspace: 'default', party_kind: 'family', party_id: '12', party_name: 'خانواده حسن تبار', sender_name: 'کوچینگ رضا صفری' });
  assert.equal(inv.status, 200);
  const acc = await ctx.call('B', 'POST', `/invites/${inv.body.token}/accept`, { workspace: 'default' });
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  return { inv, link: acc.body.link };
}

const skip = DatabaseSync ? false : 'node:sqlite در دسترس نیست';

test('invite → preview → accept creates a link; token is stored only as hash', { skip }, async () => {
  const ctx = await setup();
  try {
    const inv = await ctx.call('A', 'POST', '/invites', { workspace: 'default', party_kind: 'family', party_id: '12', party_name: 'خانواده', sender_name: 'کوچینگ' });
    assert.equal(inv.status, 200);
    assert.match(inv.body.url, /^https:\/\/teampulse\.ir\/app\.html\?party_link=/);
    const stored = ctx.db.prepare('SELECT token_hash FROM party_link_invites').get();
    assert.notEqual(stored.token_hash, inv.body.token);
    const pre = await ctx.call('B', 'GET', `/invites/${inv.body.token}`);
    assert.equal(pre.status, 200);
    assert.equal(pre.body.sender_name, 'کوچینگ');
    const acc = await ctx.call('B', 'POST', `/invites/${inv.body.token}/accept`, { workspace: 'default' });
    assert.equal(acc.status, 200);
    assert.equal(acc.body.link.role, 'receiver');
    assert.equal(acc.body.link.party_id, undefined, 'receiver must not learn sender internal ids');
    const a = await ctx.call('A', 'GET', '/links?workspace=default');
    assert.equal(a.body.links.length, 1);
    assert.equal(a.body.links[0].receiver_name, 'حسن تبار');
  } finally { ctx.server.close(); }
});

test('invite is single-use, cannot be self-accepted, and expires', { skip }, async () => {
  const ctx = await setup();
  try {
    const inv = await ctx.call('A', 'POST', '/invites', { workspace: 'default', party_kind: 'student', party_id: '7' });
    assert.equal((await ctx.call('A', 'POST', `/invites/${inv.body.token}/accept`, { workspace: 'default' })).body.error, 'self_link');
    assert.equal((await ctx.call('B', 'POST', `/invites/${inv.body.token}/accept`, { workspace: 'default' })).status, 200);
    assert.equal((await ctx.call('C', 'POST', `/invites/${inv.body.token}/accept`, { workspace: 'default' })).body.error, 'invite_used');
    const inv2 = await ctx.call('A', 'POST', '/invites', { workspace: 'default', party_kind: 'student', party_id: '8' });
    ctx.db.prepare("UPDATE party_link_invites SET expires_at='2000-01-01 00:00:00' WHERE used_at IS NULL").run();
    assert.equal((await ctx.call('C', 'POST', `/invites/${inv2.body.token}/accept`, { workspace: 'default' })).body.error, 'invite_expired');
    assert.equal((await ctx.call('C', 'GET', '/invites/not-a-real-token-1234567890')).status, 404);
  } finally { ctx.server.close(); }
});

test('rejects unknown workspace and invalid party', { skip }, async () => {
  const ctx = await setup();
  try {
    assert.equal((await ctx.call('B', 'POST', '/invites', { workspace: 'acc_second1', party_kind: 'student', party_id: '1' })).status, 404);
    assert.equal((await ctx.call('A', 'POST', '/invites', { workspace: 'acc_second1', party_kind: 'student', party_id: '1' })).status, 200);
    assert.equal((await ctx.call('A', 'POST', '/invites', { workspace: 'default', party_kind: 'evil', party_id: '1' })).status, 400);
    assert.equal((await ctx.call('A', 'POST', '/invites', { workspace: 'default', party_kind: 'student', party_id: '../x' })).status, 400);
    assert.equal((await ctx.call(null, 'POST', '/invites', {})).status, 401);
  } finally { ctx.server.close(); }
});

test('send statement → receiver sees it, seen receipt, outsider cannot read', { skip }, async () => {
  const ctx = await setup();
  try {
    const { link } = await linked(ctx);
    const aLinks = await ctx.call('A', 'GET', '/links?workspace=default');
    const linkId = aLinks.body.links[0].id;
    assert.equal(linkId, link.id);
    const html = '<html><body onload="steal()"><script>alert(1)</script><table><tr><td>سرور</td></tr></table><a href="javascript:x()">x</a></body></html>';
    const sent = await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: linkId, html, title: 'صورتحساب', period_label: 'آذر', balance: -9494000 });
    assert.equal(sent.status, 200);
    assert.equal(sent.body.version, 1);
    const inbox = await ctx.call('B', 'GET', '/statements/received?workspace=default');
    assert.equal(inbox.body.statements.length, 1);
    assert.equal(inbox.body.unseen, 1);
    assert.equal(inbox.body.statements[0].html, undefined, 'list must not carry html');
    assert.equal((await ctx.call('C', 'GET', `/statements/${sent.body.id}`)).status, 404);
    const sentList1 = await ctx.call('A', 'GET', '/statements/sent?workspace=default');
    assert.equal(sentList1.body.statements[0].seen_at, null);
    const view = await ctx.call('B', 'GET', `/statements/${sent.body.id}`);
    assert.equal(view.status, 200);
    assert.doesNotMatch(view.body.html, /<script|onload=|javascript:/i);
    assert.match(view.body.html, /سرور/);
    const sentList2 = await ctx.call('A', 'GET', '/statements/sent?workspace=default');
    assert.ok(sentList2.body.statements[0].seen_at);
    assert.equal((await ctx.call('B', 'GET', '/statements/received?workspace=default')).body.unseen, 0);
    // receiver in a different workspace does not see it
    assert.equal((await ctx.call('B', 'GET', '/statements/received?workspace=acc_second1')).status, 404);
  } finally { ctx.server.close(); }
});

test('only the sender of an active link can send; revoke hides history from receiver', { skip }, async () => {
  const ctx = await setup();
  try {
    const { link } = await linked(ctx);
    assert.equal((await ctx.call('B', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>' })).status, 404);
    assert.equal((await ctx.call('C', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>' })).status, 404);
    const sent = await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>' });
    assert.equal((await ctx.call('C', 'POST', `/links/${link.id}/revoke`)).status, 404);
    assert.equal((await ctx.call('B', 'POST', `/links/${link.id}/revoke`)).status, 200);
    assert.equal((await ctx.call('B', 'GET', '/statements/received?workspace=default')).body.statements.length, 0);
    assert.equal((await ctx.call('B', 'GET', `/statements/${sent.body.id}`)).status, 404);
    assert.equal((await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>y</p>' })).status, 404);
  } finally { ctx.server.close(); }
});

test('accepting a new invite for the same party replaces the old link', { skip }, async () => {
  const ctx = await setup();
  try {
    await linked(ctx);
    const inv = await ctx.call('A', 'POST', '/invites', { workspace: 'default', party_kind: 'family', party_id: '12' });
    assert.equal((await ctx.call('C', 'POST', `/invites/${inv.body.token}/accept`, { workspace: 'default' })).status, 200);
    const a = await ctx.call('A', 'GET', '/links?workspace=default');
    assert.equal(a.body.links.length, 1);
    assert.equal(a.body.links[0].receiver_name, 'غریبه');
    assert.equal((await ctx.call('B', 'GET', '/links?workspace=default')).body.links.length, 0);
  } finally { ctx.server.close(); }
});

test('withdrawn statement disappears; deleted account data is purged', { skip }, async () => {
  const ctx = await setup();
  try {
    const { link } = await linked(ctx);
    const sent = await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>' });
    assert.equal((await ctx.call('B', 'POST', `/statements/${sent.body.id}/withdraw`)).status, 404);
    assert.equal((await ctx.call('A', 'POST', `/statements/${sent.body.id}/withdraw`)).status, 200);
    assert.equal((await ctx.call('B', 'GET', '/statements/received?workspace=default')).body.statements.length, 0);
    deletePartyLinksForAccount(ctx.db, 'B');
    assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM party_links').get().n, 0);
    assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM party_statements').get().n, 0);
  } finally { ctx.server.close(); }
});

test('sender account deactivated → receiver no longer sees statements', { skip }, async () => {
  const ctx = await setup();
  try {
    const { link } = await linked(ctx);
    await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>' });
    ctx.db.prepare("UPDATE accounts SET deleted_at='2026-12-01' WHERE id='A'").run();
    assert.equal((await ctx.call('B', 'GET', '/statements/received?workspace=default')).body.statements.length, 0);
  } finally { ctx.server.close(); }
});

test('stripActiveContent removes scripts and handlers', () => {
  const out = stripActiveContent('<div onclick="x()">a</div><SCRIPT src=x></SCRIPT><iframe src="https://e"></iframe><img src=x onerror=alert(1)>');
  assert.doesNotMatch(out, /onclick|script|iframe|onerror/i);
});

test('server mounts the router and account purge cleans link tables', () => {
  const fs = require('fs');
  const path = require('path');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(server, /app\.use\('\/api\/party-links', require\('\.\/routes\/partyLinksRoute'\)\)/);
  const trash = fs.readFileSync(path.join(__dirname, '..', 'utils', 'accountTrash.js'), 'utf8');
  assert.match(trash, /deletePartyLinksForAccount\(db, accountId\)/);
});

// ── قدم ۲: پاسخ به صورتحساب و «پرداخت کردم» ──

test('receiver can confirm or dispute a statement; sender sees the response', { skip }, async () => {
  const ctx = await setup();
  try {
    const { link } = await linked(ctx);
    const sent = await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>' });
    assert.equal((await ctx.call('A', 'POST', `/statements/${sent.body.id}/respond`, { status: 'confirmed' })).status, 404, 'sender cannot respond');
    assert.equal((await ctx.call('C', 'POST', `/statements/${sent.body.id}/respond`, { status: 'confirmed' })).status, 404);
    assert.equal((await ctx.call('B', 'POST', `/statements/${sent.body.id}/respond`, { status: 'disputed' })).body.error, 'note_required');
    assert.equal((await ctx.call('B', 'POST', `/statements/${sent.body.id}/respond`, { status: 'disputed', note: 'ردیف سرور ۲۰ میلیون بود' })).status, 200);
    let list = await ctx.call('A', 'GET', '/statements/sent?workspace=default');
    assert.equal(list.body.statements[0].response_status, 'disputed');
    assert.match(list.body.statements[0].response_note, /سرور/);
    assert.equal((await ctx.call('B', 'POST', `/statements/${sent.body.id}/respond`, { status: 'confirmed' })).status, 200);
    list = await ctx.call('A', 'GET', '/statements/sent?workspace=default');
    assert.equal(list.body.statements[0].response_status, 'confirmed');
    assert.equal(list.body.statements[0].response_note, '');
  } finally { ctx.server.close(); }
});

test('payment claim: receiver submits, sender confirms exactly once', { skip }, async () => {
  const ctx = await setup();
  try {
    const { link } = await linked(ctx);
    const sent = await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>' });
    assert.equal((await ctx.call('B', 'POST', '/claims', { workspace: 'default', link_id: link.id, amount: -5 })).status, 400);
    assert.equal((await ctx.call('A', 'POST', '/claims', { workspace: 'default', link_id: link.id, amount: 5 })).status, 404, 'sender cannot claim');
    const c = await ctx.call('B', 'POST', '/claims', { workspace: 'default', link_id: link.id, statement_id: sent.body.id, amount: 9494000, paid_date: '1405/09/10', method: 'کارت به کارت', tracking: '123456' });
    assert.equal(c.status, 200);
    const pending = await ctx.call('A', 'GET', '/claims?workspace=default&role=sender');
    assert.equal(pending.body.pending, 1);
    const claim = pending.body.claims[0];
    assert.equal(claim.party_kind, 'family');
    assert.equal(claim.party_id, '12');
    assert.equal(claim.paid_date, '1405/09/10');
    const mine = await ctx.call('B', 'GET', '/claims?workspace=default&role=receiver');
    assert.equal(mine.body.claims[0].party_id, undefined, 'receiver must not learn sender ids');
    assert.equal((await ctx.call('B', 'POST', `/claims/${claim.id}/decide`, { decision: 'confirmed' })).status, 404, 'receiver cannot decide');
    assert.equal((await ctx.call('C', 'POST', `/claims/${claim.id}/decide`, { decision: 'confirmed' })).status, 404);
    assert.equal((await ctx.call('A', 'POST', `/claims/${claim.id}/decide`, { decision: 'confirmed' })).status, 200);
    assert.equal((await ctx.call('A', 'POST', `/claims/${claim.id}/decide`, { decision: 'confirmed' })).status, 409, 'second confirm must not double-record');
    assert.equal((await ctx.call('B', 'POST', `/claims/${claim.id}/cancel`)).status, 409);
    const after = await ctx.call('B', 'GET', '/claims?workspace=default&role=receiver');
    assert.equal(after.body.claims[0].status, 'confirmed');
  } finally { ctx.server.close(); }
});

test('payment claim: reject with reason, cancel by receiver, hidden after revoke', { skip }, async () => {
  const ctx = await setup();
  try {
    const { link } = await linked(ctx);
    const c1 = await ctx.call('B', 'POST', '/claims', { workspace: 'default', link_id: link.id, amount: 1000, paid_date: 'bad-date' });
    const c2 = await ctx.call('B', 'POST', '/claims', { workspace: 'default', link_id: link.id, amount: 2000 });
    assert.equal((await ctx.call('A', 'POST', `/claims/${c1.body.id}/decide`, { decision: 'rejected', note: 'به حساب نرسید' })).status, 200);
    assert.equal((await ctx.call('B', 'POST', `/claims/${c2.body.id}/cancel`)).status, 200);
    const mine = await ctx.call('B', 'GET', '/claims?workspace=default&role=receiver');
    const byId = Object.fromEntries(mine.body.claims.map(x => [x.id, x]));
    assert.equal(byId[c1.body.id].status, 'rejected');
    assert.equal(byId[c1.body.id].decision_note, 'به حساب نرسید');
    assert.equal(byId[c1.body.id].paid_date, '');
    assert.equal(byId[c2.body.id].status, 'cancelled');
    await ctx.call('A', 'POST', `/links/${link.id}/revoke`);
    assert.equal((await ctx.call('A', 'GET', '/claims?workspace=default&role=sender')).body.claims.length, 0);
    assert.equal((await ctx.call('B', 'POST', '/claims', { workspace: 'default', link_id: link.id, amount: 5 })).status, 404);
    deletePartyLinksForAccount(ctx.db, 'A');
    assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM party_payment_claims').get().n, 0);
  } finally { ctx.server.close(); }
});


test('push notifications go to the other side only, and push failures never break the request', { skip }, async () => {
  const sent = [];
  const ctx = await setup({ push: (acc, ws, title, body) => { sent.push({ acc, ws, title, body }); return Promise.reject(new Error('push down')); } });
  try {
    const { link } = await linked(ctx);
    const st = await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>' });
    assert.equal(st.status, 200);
    assert.equal(sent.at(-1).acc, 'B');
    assert.match(sent.at(-1).title, /صورتحساب تازه از کوچینگ رضا صفری/);
    await ctx.call('B', 'POST', `/statements/${st.body.id}/respond`, { status: 'disputed', note: 'مبلغ اشتباه' });
    assert.equal(sent.at(-1).acc, 'A');
    assert.match(sent.at(-1).title, /اعتراض/);
    const c = await ctx.call('B', 'POST', '/claims', { workspace: 'default', link_id: link.id, amount: 1500000 });
    assert.equal(c.status, 200);
    assert.equal(sent.at(-1).acc, 'A');
    assert.match(sent.at(-1).body, /۱٬۵۰۰٬۰۰۰|1,500,000|۱,۵۰۰,۰۰۰/);
    await ctx.call('A', 'POST', `/claims/${c.body.id}/decide`, { decision: 'confirmed' });
    assert.equal(sent.at(-1).acc, 'B');
    assert.match(sent.at(-1).title, /تأیید شد/);
    assert.equal(sent.length, 4);
  } finally { ctx.server.close(); }
});

// صورتحساب تأمین‌کننده: خریدار (A) برای تأمین‌کننده‌اش (B) می‌فرستد؛ نزد B در «مشتریان» دیده می‌شود.
test('supplier statement: buyer sends to supplier; kind is visible to receiver, claims are refused', { skip }, async () => {
  const sent = [];
  const ctx = await setup({ push: (acc, ws, title) => { sent.push({ acc, title }); } });
  try {
    const inv = await ctx.call('A', 'POST', '/invites', { workspace: 'default', party_kind: 'supplier', party_id: '33', party_name: 'چاپخانه حسن تبار', sender_name: 'کوچینگ رضا صفری' });
    assert.equal(inv.status, 200);
    const pre = await ctx.call('B', 'GET', `/invites/${inv.body.token}`);
    assert.equal(pre.body.party_kind, 'supplier');
    const acc = await ctx.call('B', 'POST', `/invites/${inv.body.token}/accept`, { workspace: 'default' });
    assert.equal(acc.status, 200);
    assert.equal(acc.body.link.party_kind, 'supplier');
    assert.equal(acc.body.link.party_id, undefined);
    const st = await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: acc.body.link.id, html: '<p>خرید</p>', balance: 4000000 });
    assert.equal(st.status, 200);
    assert.match(sent.at(-1).title, /صورتحساب خرید از مشتری شما/);
    const rec = await ctx.call('B', 'GET', '/statements/received?workspace=default');
    assert.equal(rec.body.statements[0].party_kind, 'supplier');
    const one = await ctx.call('B', 'GET', `/statements/${st.body.id}`);
    assert.equal(one.body.party_kind, 'supplier');
    const resp = await ctx.call('B', 'POST', `/statements/${st.body.id}/respond`, { status: 'confirmed' });
    assert.equal(resp.status, 200);
    assert.equal(sent.at(-1).acc, 'A');
    const claim = await ctx.call('B', 'POST', '/claims', { workspace: 'default', link_id: acc.body.link.id, amount: 1000 });
    assert.equal(claim.status, 400);
    assert.equal(claim.body.error, 'claims_not_supported');
  } finally { ctx.server.close(); }
});

test('the same person can have a customer link and a supplier link at once', { skip }, async () => {
  const ctx = await setup();
  try {
    await linked(ctx);
    const inv = await ctx.call('A', 'POST', '/invites', { workspace: 'default', party_kind: 'supplier', party_id: '12', party_name: 'حسن تبار' });
    await ctx.call('B', 'POST', `/invites/${inv.body.token}/accept`, { workspace: 'default' });
    const a = await ctx.call('A', 'GET', '/links?workspace=default');
    assert.deepEqual(a.body.links.map(l => l.party_kind).sort(), ['family', 'supplier']);
  } finally { ctx.server.close(); }
});

async function supplierLinked(ctx) {
  const inv = await ctx.call('A', 'POST', '/invites', { workspace: 'default', party_kind: 'supplier', party_id: '33', party_name: 'چاپخانه', sender_name: 'کوچینگ' });
  const acc = await ctx.call('B', 'POST', `/invites/${inv.body.token}/accept`, { workspace: 'default' });
  return acc.body.link;
}

test('supplier statement payments become claims the supplier confirms; resend does not duplicate', { skip }, async () => {
  const sent = [];
  const ctx = await setup({ push: (acc, ws, title) => { sent.push({ acc, title }); } });
  try {
    const link = await supplierLinked(ctx);
    const pays = [
      { ref: 'exp:5', amount: 2000000, paid_date: '1405/09/01', method: 'کارت به کارت' },
      { ref: 'exp:6', amount: 500000, paid_date: '1405/09/05' },
    ];
    const st = await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>', payments: pays, payments_complete: true });
    assert.equal(st.status, 200);
    assert.equal(st.body.new_payments, 2);
    const again = await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>', payments: [{ ...pays[0], amount: 2100000 }, pays[1]] });
    assert.equal(again.body.new_payments, 0);
    // default direction stays the old one, so these never show in «پرداخت کردم» lists
    assert.equal((await ctx.call('B', 'GET', '/claims?workspace=default&role=receiver')).body.claims.length, 0);
    const list = await ctx.call('B', 'GET', '/claims?workspace=default&role=receiver&direction=to_receiver&status=pending');
    assert.equal(list.body.claims.length, 2);
    const first = list.body.claims.find(c => c.paid_date === '1405/09/01');
    assert.equal(first.amount, 2100000, 'pending claim follows the buyer’s edit');
    assert.equal(first.direction, 'to_receiver');
    // only the supplier (receiver) decides; buyer cannot confirm its own payment
    assert.equal((await ctx.call('A', 'POST', `/claims/${first.id}/decide`, { decision: 'confirmed' })).status, 404);
    assert.equal((await ctx.call('C', 'POST', `/claims/${first.id}/decide`, { decision: 'confirmed' })).status, 404);
    assert.equal((await ctx.call('B', 'POST', `/claims/${first.id}/decide`, { decision: 'confirmed' })).status, 200);
    assert.equal(sent.at(-1).acc, 'A');
    assert.equal((await ctx.call('B', 'POST', `/claims/${first.id}/decide`, { decision: 'confirmed' })).status, 409);
    // a confirmed claim is not changed by a later resend
    await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>', payments: [{ ...pays[0], amount: 9 }] });
    const sender = await ctx.call('A', 'GET', '/claims?workspace=default&role=sender&direction=to_receiver');
    assert.equal(sender.body.claims.find(c => c.id === first.id).amount, 2100000);
  } finally { ctx.server.close(); }
});

test('full-period resend cancels pending payments the buyer deleted; only the buyer can cancel', { skip }, async () => {
  const ctx = await setup();
  try {
    const link = await supplierLinked(ctx);
    await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>', payments: [{ ref: 'exp:1', amount: 10 }, { ref: 'exp:2', amount: 20 }], payments_complete: true });
    // partial period: missing payments are left alone
    await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>', payments: [{ ref: 'exp:1', amount: 10 }] });
    let pending = (await ctx.call('B', 'GET', '/claims?workspace=default&role=receiver&direction=to_receiver&status=pending')).body.claims;
    assert.equal(pending.length, 2);
    await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: link.id, html: '<p>x</p>', payments: [{ ref: 'exp:1', amount: 10 }], payments_complete: true });
    pending = (await ctx.call('B', 'GET', '/claims?workspace=default&role=receiver&direction=to_receiver&status=pending')).body.claims;
    assert.deepEqual(pending.map(c => c.amount), [10]);
    assert.equal((await ctx.call('B', 'POST', `/claims/${pending[0].id}/cancel`, {})).status, 404);
    assert.equal((await ctx.call('A', 'POST', `/claims/${pending[0].id}/cancel`, {})).status, 200);
    // customer-direction links ignore a payments list
    const { link: cl } = await linked(ctx);
    const st = await ctx.call('A', 'POST', '/statements', { workspace: 'default', link_id: cl.id, html: '<p>x</p>', payments: [{ ref: 'exp:9', amount: 5 }] });
    assert.equal(st.body.new_payments, 0);
  } finally { ctx.server.close(); }
});

// درخواست اتصال با ایمیل: بدون لینک؛ فقط صاحب همان ایمیل می‌بیند و باید بپذیرد.
test('email invite: only that email sees it, sender learns nothing until accept, statement arrives on accept', { skip }, async () => {
  const sent = [];
  const ctx = await setup({ push: (acc, ws, title) => { sent.push({ acc, title }); } });
  try {
    const body = { workspace: 'default', party_kind: 'family', party_id: '12', party_name: 'خانواده حسن تبار', sender_name: 'کوچینگ رضا صفری',
      email: ' B@X.IR ', statement: { html: '<p>آذر</p><script>x()</script>', title: 'صورتحساب آذر', period_label: 'آذر', balance: 900 } };
    const r = await ctx.call('A', 'POST', '/invites', body);
    assert.equal(r.status, 200);
    assert.equal(r.body.by_email, true);
    assert.equal(r.body.token, undefined, 'no shareable token for email invites');
    assert.equal(sent.at(-1).acc, 'B');
    // unknown email answers the same way (no account discovery)
    const ghost = await ctx.call('A', 'POST', '/invites', { ...body, email: 'nobody@x.ir', party_id: '13' });
    assert.equal(ghost.status, 200);
    assert.deepEqual(Object.keys(ghost.body).sort(), Object.keys(r.body).sort());
    assert.equal((await ctx.call('A', 'POST', '/invites', { ...body, email: 'a@x.ir' })).status, 400, 'own email');
    assert.equal((await ctx.call('A', 'POST', '/invites', { ...body, email: 'not-an-email' })).status, 400);
    assert.equal((await ctx.call('C', 'GET', '/invites/incoming')).body.invites.length, 0);
    const inc = await ctx.call('B', 'GET', '/invites/incoming');
    assert.equal(inc.body.invites.length, 1);
    assert.equal(inc.body.invites[0].with_statement, true);
    const id = inc.body.invites[0].id;
    assert.equal((await ctx.call('C', 'POST', `/invites/incoming/${id}/accept`, { workspace: 'default' })).status, 404);
    const pend = await ctx.call('A', 'GET', '/invites/sent?workspace=default&party_kind=family&party_id=12');
    assert.equal(pend.body.invites[0].email, 'b@x.ir');
    const acc = await ctx.call('B', 'POST', `/invites/incoming/${id}/accept`, { workspace: 'default' });
    assert.equal(acc.status, 200);
    assert.equal(acc.body.statement_delivered, true);
    assert.equal(sent.at(-1).acc, 'A');
    const rec = await ctx.call('B', 'GET', '/statements/received?workspace=default');
    assert.equal(rec.body.statements.length, 1);
    assert.equal(rec.body.statements[0].title, 'صورتحساب آذر');
    const one = await ctx.call('B', 'GET', `/statements/${rec.body.statements[0].id}`);
    assert.doesNotMatch(one.body.html, /script/);
    assert.equal((await ctx.call('B', 'POST', `/invites/incoming/${id}/accept`, { workspace: 'default' })).status, 410);
    assert.equal((await ctx.call('A', 'GET', '/invites/sent?workspace=default&party_kind=family&party_id=12')).body.invites.length, 0);
  } finally { ctx.server.close(); }
});

test('email invite: decline, sender cancel, and a new request replaces the old one', { skip }, async () => {
  const ctx = await setup();
  try {
    const body = { workspace: 'default', party_kind: 'supplier', party_id: '7', email: 'b@x.ir',
      statement: { html: '<p>x</p>', payments: [{ ref: 'exp:1', amount: 100 }] } };
    await ctx.call('A', 'POST', '/invites', body);
    await ctx.call('A', 'POST', '/invites', body);
    let inc = (await ctx.call('B', 'GET', '/invites/incoming')).body.invites;
    assert.equal(inc.length, 1, 'older pending request for the same party is replaced');
    assert.equal((await ctx.call('B', 'POST', `/invites/incoming/${inc[0].id}/decline`, {})).status, 200);
    assert.equal((await ctx.call('B', 'GET', '/invites/incoming')).body.invites.length, 0);
    assert.equal((await ctx.call('A', 'GET', '/invites/sent?workspace=default&party_kind=supplier&party_id=7')).body.invites[0].declined, true);
    await ctx.call('A', 'POST', '/invites', body);
    inc = (await ctx.call('B', 'GET', '/invites/incoming')).body.invites;
    assert.equal((await ctx.call('B', 'POST', `/invites/sent/${inc[0].id}/cancel`, {})).status, 404);
    assert.equal((await ctx.call('A', 'POST', `/invites/sent/${inc[0].id}/cancel`, {})).status, 200);
    assert.equal((await ctx.call('B', 'GET', '/invites/incoming')).body.invites.length, 0);
    // supplier request with statement: payments become claims on accept
    await ctx.call('A', 'POST', '/invites', body);
    inc = (await ctx.call('B', 'GET', '/invites/incoming')).body.invites;
    await ctx.call('B', 'POST', `/invites/incoming/${inc[0].id}/accept`, { workspace: 'default' });
    const claims = await ctx.call('B', 'GET', '/claims?workspace=default&role=receiver&direction=to_receiver');
    assert.equal(claims.body.claims.length, 1);
  } finally { ctx.server.close(); }
});

// «مشتریان عضو تیم‌پالس»: فقط شماره/ایمیل تأییدشده، فقط حساب‌های قابل‌پیدا، بدون نام یا شناسه.
test('discover: verified phone or verified email only, respects opt-out, never self, capped', { skip }, async () => {
  const ctx = await setup();
  try {
    ctx.db.prepare("UPDATE accounts SET phone='09121111111', phone_verified_at='2026-12-01' WHERE id='B'").run();
    ctx.db.prepare("UPDATE accounts SET phone='09122222222' WHERE id='C'").run(); // unverified
    ctx.db.prepare("UPDATE accounts SET google_sub='g1', google_email='c.google@gmail.com' WHERE id='C'").run(); // Google account with another email
    const r = await ctx.call('A', 'POST', '/discover', { workspace: 'default', contacts: [
      { key: 's:1', phone: '۰۹۱۲۱۱۱۱۱۱۱' },
      { key: 's:2', phone: '09122222222' },
      { key: 's:3', email: 'C.Google@gmail.com' },
      { key: 's:3b', email: 'C@x.ir' },
      { key: 's:4', email: 'B@x.ir' },
      { key: 's:5', phone: '09129999999' },
      { key: 's:self', email: 'A@x.ir' },
    ] });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.matches.map(m => `${m.key}:${m.by}`).sort(), ['s:1:phone', 's:3:email']);
    assert.ok(!JSON.stringify(r.body).includes('"B"') && !JSON.stringify(r.body).includes('حسن'), 'no account ids or names');
    ctx.db.prepare("UPDATE accounts SET discoverable=0 WHERE id='B'").run();
    const r2 = await ctx.call('A', 'POST', '/discover', { workspace: 'default', contacts: [{ key: 's:1', phone: '09121111111' }] });
    assert.equal(r2.body.matches.length, 0, 'opted out');
    const many = Array.from({ length: 501 }, (_, i) => ({ key: 'k' + i, phone: '0912' + String(i).padStart(7, '0') }));
    assert.equal((await ctx.call('A', 'POST', '/discover', { workspace: 'default', contacts: many })).status, 413);
    // 7 lookups so far; three more batches of 500 = 1507; the next 500 would pass 2000.
    for (let i = 0; i < 3; i++) assert.equal((await ctx.call('A', 'POST', '/discover', { workspace: 'default', contacts: many.slice(0, 500) })).status, 200);
    assert.equal((await ctx.call('A', 'POST', '/discover', { workspace: 'default', contacts: many.slice(0, 500) })).status, 429, 'daily cap');
  } finally { ctx.server.close(); }
});

test('phone invite: only the owner of that verified number sees and accepts it', { skip }, async () => {
  const ctx = await setup();
  try {
    ctx.db.prepare("UPDATE accounts SET phone='09121111111', phone_verified_at='2026-12-01' WHERE id='B'").run();
    ctx.db.prepare("UPDATE accounts SET phone='09121111111' WHERE id='C'").run(); // same number, unverified (cannot happen with the unique index, but must not match)
    const r = await ctx.call('A', 'POST', '/invites', { workspace: 'default', party_kind: 'family', party_id: '12', party_name: 'خانواده', phone: '+989121111111' });
    assert.equal(r.status, 200);
    assert.equal(r.body.by_phone, true);
    assert.equal((await ctx.call('C', 'GET', '/invites/incoming')).body.invites.length, 0);
    const inc = (await ctx.call('B', 'GET', '/invites/incoming')).body.invites;
    assert.equal(inc.length, 1);
    assert.equal((await ctx.call('C', 'POST', `/invites/incoming/${inc[0].id}/accept`, { workspace: 'default' })).status, 404);
    const all = await ctx.call('A', 'GET', '/invites/sent-all?workspace=default');
    assert.equal(all.body.invites[0].target, '09121111111');
    assert.equal((await ctx.call('B', 'POST', `/invites/incoming/${inc[0].id}/accept`, { workspace: 'default' })).status, 200);
    assert.equal((await ctx.call('A', 'GET', '/invites/sent-all?workspace=default')).body.invites.length, 0);
    assert.equal((await ctx.call('A', 'POST', '/invites', { workspace: 'default', party_kind: 'family', party_id: '12', phone: '123' })).status, 400);
  } finally { ctx.server.close(); }
});

test('client: discover page, opt-out toggle in settings, phone accepted in the send panel', () => {
  const fs = require('fs');
  const path = require('path');
  const pl = fs.readFileSync(path.join(__dirname, '..', '..', 'app-partylinks.js'), 'utf8');
  assert.match(pl, /async function openPartyDiscover\(\)/);
  assert.match(pl, /_plApi\('\/discover'/);
  assert.match(pl, /body\.phone = r\.target\.phone/);
  assert.match(pl, /\.\.\.\(isEmail \? \{ email \} : \{ phone: phoneNorm \}\)/);
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'app.js'), 'utf8');
  assert.match(app, /function _discoverableHtml\(\)/);
  assert.match(app, /\/api\/auth\/discoverable/);
  assert.match(app, /'openPartyDiscover'\s*\]\.forEach\(name => _tpLazyFor\('app-partylinks\.js', name\)\)/);
});

test('customer file has an optional email used for discovery and to prefill the send panel', () => {
  const fs = require('fs');
  const path = require('path');
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'app.js'), 'utf8');
  assert.match(app, /id="f-email"/);
  assert.match(app, /email: _studentEmailFromForm\(\),/, 'add saves it');
  assert.match(app, /email: _studentEmailFromForm\(\) \|\| '',/, 'update saves it');
  assert.match(app, /email:p\.email!==undefined\?String\(p\.email\|\|''\)\.trim\(\)\.toLowerCase\(\):\(s\.email\|\|''\)/, 'other updates keep the stored email');
  const pl = fs.readFileSync(path.join(__dirname, '..', '..', 'app-partylinks.js'), 'utf8');
  assert.match(pl, /_plRememberedEmail\(view\) \|\| _plPartyContactGuess\(view\)/);
});
