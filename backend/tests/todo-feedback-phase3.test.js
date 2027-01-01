'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const express = require('express');
const Database = require('better-sqlite3');
const createFeedbackRouter = require('../routes/feedback');

async function fixture(t, extra = {}) {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec("CREATE TABLE accounts (id TEXT PRIMARY KEY); INSERT INTO accounts VALUES ('owner'), ('other');");
  const tasks = {
    '1': { id: 1, title: '<خدمت اول>', assignee_id: 7, student_id: 10, done: true },
    '2': { id: 2, title: 'خدمت دوم', assignee_id: 7, student_id: 11, done: true },
    '3': { id: 3, title: 'خدمت سوم', assignee_id: 8, done: true },
    '4': { id: 4, title: 'کار ناتمام', assignee_id: 7, done: false },
  };
  let active = true;
  const app = express();
  app.use(express.json(), express.urlencoded({ extended: false }));
  app.use(createFeedbackRouter({
    db,
    auth(req, res, next) {
      const id = req.get('x-test-user');
      if (!id) return res.sendStatus(401);
      req.user = { id };
      next();
    },
    resolveWorkspace(req, res, owner) {
      const workspaceId = req.query.workspace || 'main';
      return { workspaceId, storageKey: owner + '/' + workspaceId };
    },
    canAccessWorkspace(req, owner) {
      return req.user.id === owner || (owner === 'owner' && req.user.id === 'staff');
    },
    getTeamGrant(req) {
      return req.user.id === 'staff' ? { staffId: 7, permissions: [] } : null;
    },
    async getTodo(key, id) {
      return { todo: tasks[id], staff: { name: 'همکار' }, customer: { name: 'مشتری' }, businessName: 'کسب‌وکار' };
    },
    isActive() { return active; },
    ...extra,
  }));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
  });
  const request = (url, opts) => fetch('http://127.0.0.1:' + server.address().port + url, opts);
  const post = (url, body, user) => request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(user ? { 'x-test-user': user } : {}) },
    body: JSON.stringify(body),
  });
  return {
    request, db, disableWorkspace: () => { active = false; },
    create: (id, workspace = 'main', user = 'owner') =>
      post('/api/feedback/create?account_id=owner&workspace=' + workspace,
        { todo_id: id, staff_id: 'forged', task_title: 'forged' }, user),
    submit: (token, rating, comment) => post('/api/feedback/public/' + token, { rating, comment }),
    summary: (workspace = 'main', user = 'owner') => request('/api/feedback/summary?account_id=owner&workspace=' + workspace,
      { headers: { 'x-test-user': user } }),
  };
}

test('creates one link per completed task and workspace, with a local QR', async t => {
  const f = await fixture(t);
  const responses = await Promise.all([f.create(1), f.create(1)]);
  assert.deepEqual(responses.map(r => r.status), [200, 200]);
  const [a, b] = await Promise.all(responses.map(r => r.json()));
  assert.equal(a.token, b.token);
  assert.match(a.token, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(new URL(a.url).pathname, '/rate/' + a.token);
  assert.match(a.qr, /^data:image\/png;base64,/);
  assert.equal(a.rating, null);
  const otherWorkspace = await (await f.create(1, 'other')).json();
  assert.notEqual(a.token, otherWorkspace.token);
  assert.equal((await f.create(4)).status, 409);
  assert.equal((await f.create(3, 'main', 'staff')).status, 403);
  assert.equal((await f.create(1, 'main', 'other')).status, 403);
  assert.equal((await f.request('/api/feedback/summary')).status, 401);
  assert.equal(f.db.prepare('SELECT staff_id FROM todo_feedback_surveys WHERE token=?').get(a.token).staff_id, '7');
});

test('public page shows escaped task details and accepts exactly one valid rating', async t => {
  const f = await fixture(t);
  const { token } = await (await f.create(1)).json();
  const url = '/rate/' + token;
  const page = await f.request(url);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  const html = await page.text();
  assert.match(html, /lang="fa" dir="rtl"/);
  assert.doesNotMatch(html, /خدمت اول/); // عنوان داخلی کار در صفحه عمومی نمی‌آید
  assert.match(html, /کسب‌وکار/);
  assert.match(html, /همکار/);
  assert.equal((html.match(/name="rating"/g) || []).length, 5);
  assert.equal((await f.submit(token, 6, '')).status, 400);
  assert.equal((await f.submit(token, 3, 'x'.repeat(501))).status, 400);
  const duplicate = await Promise.all([f.submit(token, 3, 'ثبت اول'), f.submit(token, 5, 'ثبت دوم')]);
  assert.deepEqual(duplicate.map(r => r.status).sort(), [200, 409]);
  const done = await (await f.request(url)).text();
  assert.match(done, /نظر شما با موفقیت ثبت شده است/);
  assert.doesNotMatch(done, /<form /);
  f.disableWorkspace();
  assert.equal((await f.request(url)).status, 404);
});

test('browser form submission, staff averages and low scores stay scoped', async t => {
  const f = await fixture(t);
  const [a, b, c] = await Promise.all([1, 2, 3].map(async id => (await f.create(id)).json()));
  const form = await f.request('/api/feedback/public/' + a.token, {
    method: 'POST', redirect: 'manual', body: new URLSearchParams({ rating: 2, comment: 'نیاز به پیگیری' }),
  });
  assert.equal(form.status, 303);
  assert.equal(form.headers.get('location'), '/rate/' + a.token);
  assert.equal((await f.submit(b.token, 5)).status, 200);
  assert.equal((await f.submit(c.token, 3)).status, 200);
  const { byTodo, byStaff, lowRatings } = await (await f.summary()).json();
  assert.equal(byTodo[1].comment, 'نیاز به پیگیری');
  assert.equal(byStaff[7].average, 3.5);
  assert.equal(byStaff[7].count, 2);
  assert.equal(byStaff[7].lowCount, 1);
  assert.equal(byStaff[7].recentLow[0].todo_id, '1');
  assert.deepEqual(lowRatings.map(r => r.rating).sort(), [2, 3]);
  const staff = await (await f.summary('main', 'staff')).json();
  assert.deepEqual(Object.keys(staff.byStaff), ['7']);
  assert.deepEqual(Object.keys(staff.byTodo), ['1', '2']);
  assert.deepEqual(staff.lowRatings, []);
  assert.deepEqual((await (await f.summary('other')).json()).byTodo, {});
});

test('client displays escaped comments, highlights low scores and renders staff scorecards', () => {
  const root = path.join(__dirname, '../..');
  const main = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const summaryHtml = main.slice(main.indexOf('function _feedbackReviewHtml('), main.indexOf('let _feedbackPending;'));
  const ctx = vm.createContext({ fa: String, escapeHtml: s => s.replace(/</g, '&lt;') });
  vm.runInContext(summaryHtml, ctx);
  const review = { todo_id: '1', task_title: 'خدمت اول', rating: 3, comment: '<img>' };
  assert.match(ctx._feedbackReviewHtml(review), /var\(--red\)/);
  assert.match(ctx._feedbackReviewHtml(review), /&lt;img>/);
  assert.doesNotMatch(ctx._feedbackReviewHtml({ rating: 4 }), /var\(--red\)/);
  assert.equal(ctx._feedbackStaffHtml(undefined, true), '');
  const stats = { average: 3.5, count: 2, lowCount: 1, recent: [review], recentLow: [review] };
  assert.match(ctx._feedbackStaffHtml(stats, false), /3\.5 از ۵/);
  assert.equal((ctx._feedbackStaffHtml(stats, true).match(/خدمت اول/g) || []).length, 1);
  assert.match(ctx._feedbackAlertsHtml([review]), /امتیاز ۳ یا کمتر/);

  const todos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');
  assert.doesNotMatch(todos, /\r\n/);
  assert.match(todos, /function _todoCompletionSummaryHtml[\s\S]{0,800}_todoFeedbackHtml\(t\)/);
  assert.match(todos, /\/api\/feedback\/create\?/);
  assert.match(todos, /https:\/\/wa\.me\//);
});

test('لینک کوتاه پیامک به همان نظرسنجی می‌رسد و دکمه صفحه بیرونی به همه امتیازها نشان داده می‌شود', async t => {
  const f = await fixture(t, { reviewUrl: () => 'https://maps.example.com/review?a=1&b="x' });
  for (const [id, rating] of [['1', 1], ['2', 5]]) {
    const made = await (await f.create(id)).json();
    const code = f.db.prepare('SELECT short_code FROM todo_feedback_surveys WHERE token=?').get(made.token).short_code;
    const jump = await f.request('/r/' + code, { redirect: 'manual' });
    assert.equal(jump.status, 302);
    assert.equal(jump.headers.get('location'), '/rate/' + made.token);
    assert.doesNotMatch(await (await f.request('/rate/' + made.token)).text(), /maps\.example/);
    await f.submit(made.token, rating, '');
    const page = await (await f.request('/rate/' + made.token)).text();
    assert.match(page, /href="https:\/\/maps\.example\.com\/review\?a=1&amp;b=&quot;x"/);
  }
  assert.equal((await f.request('/r/AAAAAAAAAAAA')).status, 404);
  assert.equal((await f.request('/r/x')).status, 404);
});
