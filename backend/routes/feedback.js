'use strict';

const { randomBytes } = require('node:crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const QRCode = require('qrcode');

const savedMessage = 'نظر شما با موفقیت ثبت شده است، سپاسگزاریم';
const clean = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function page(res, content, status = 200) {
  return res.status(status).type('html').send(`<!doctype html>
<html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>نظر مشتری</title><style>
body{font:1rem/1.8 system-ui,sans-serif;background:#f3f5fa;color:#17233c;margin:0;padding:24px}
main{max-width:28rem;margin:5vh auto;background:#fff;padding:24px;border-radius:20px;box-shadow:0 6px 24px #17233c14}
h1{font-size:1.35rem;margin:0}fieldset{margin:18px 0;border:1px solid #ccd4e2;border-radius:12px}
.stars{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px}label{cursor:pointer}
.stars label{display:grid;justify-items:center;color:#875300;font-size:1.45rem;padding:4px}
textarea{display:block;width:100%;box-sizing:border-box;font:inherit;border:1px solid #8795ad;border-radius:10px;padding:8px}
button{margin-top:16px;width:100%;background:#4338a3;color:white;border:0;border-radius:10px;padding:12px;font:inherit;cursor:pointer}
</style><main>${content}</main></html>`);
}

module.exports = function createFeedbackRouter({
  db, auth, resolveWorkspace, canAccessWorkspace, getTeamGrant, getTodo, isActive, staffPush,
  origin = process.env.TP_ENV === 'staging' ? 'https://staging.teampulse.ir' : 'https://teampulse.ir',
}) {
  const router = express.Router();
  db.exec(`
    CREATE TABLE IF NOT EXISTS todo_feedback_surveys (
      token TEXT PRIMARY KEY NOT NULL,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL,
      todo_id TEXT NOT NULL,
      staff_id TEXT NOT NULL DEFAULT '',
      staff_name TEXT NOT NULL DEFAULT '',
      student_id TEXT NOT NULL DEFAULT '',
      customer_name TEXT NOT NULL DEFAULT '',
      business_name TEXT NOT NULL DEFAULT '',
      task_title TEXT NOT NULL,
      rating INTEGER CHECK (rating BETWEEN 1 AND 5),
      comment TEXT CHECK (length(comment) <= 500),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      submitted_at TEXT,
      UNIQUE (account_id, workspace_id, todo_id)
    );
  `);
  const lookup = db.prepare('SELECT * FROM todo_feedback_surveys WHERE token=?');
  const find = db.prepare('SELECT * FROM todo_feedback_surveys WHERE account_id=? AND workspace_id=? AND todo_id=?');
  const insert = db.prepare(`INSERT INTO todo_feedback_surveys
    (token,account_id,workspace_id,todo_id,staff_id,staff_name,student_id,customer_name,business_name,task_title)
    VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(account_id,workspace_id,todo_id) DO NOTHING`);
  const submit = db.prepare(`UPDATE todo_feedback_surveys SET rating=?,comment=?,
    submitted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE token=? AND submitted_at IS NULL`);
  const list = db.prepare(`SELECT * FROM todo_feedback_surveys WHERE account_id=? AND workspace_id=?
    AND (? IS NULL OR staff_id=?) ORDER BY submitted_at DESC, token`);

  const headers = (req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' });
    next();
  };
  router.use(['/api/feedback', '/rate'], headers);

  function scope(req, res) {
    const owner = req.query.account_id || req.body?.account_id || req.user.id;
    if (typeof owner !== 'string') {
      res.sendStatus(400);
      return;
    }
    const ws = resolveWorkspace(req, res, owner);
    if (!ws) return;
    if (!isActive(owner, ws.workspaceId) || !canAccessWorkspace(req, owner, ws.workspaceId)) {
      res.sendStatus(403);
      return;
    }
    const grant = getTeamGrant(req, owner, ws.workspaceId);
    const manager = !grant || grant.permissions?.some(p => ['todo_manage_staff', 'todo_edit_manager'].includes(p));
    if (!manager && !grant.staffId) {
      res.sendStatus(403);
      return;
    }
    return { owner, ws, grant, manager };
  }

  function result(row) {
    const { token, rating, comment, submitted_at } = row;
    return { token, rating, comment, submitted_at };
  }

  router.post('/api/feedback/create', auth, async (req, res, next) => {
    try {
      const ctx = scope(req, res);
      if (!ctx) return;
      const { owner, ws, grant, manager } = ctx;
      const id = String(req.body?.todo_id ?? '');
      if (!/^[\w:-]{1,100}$/.test(id)) return res.sendStatus(400);
      const data = await getTodo(ws.storageKey, id, grant);
      if (!data?.todo?.done) return res.status(409).json({ error: 'completed_todo_required' });
      const { todo, staff, customer } = data;
      const staffId = String(todo.assignee_id || todo.staff_id || '');
      const studentId = String(todo.student_id || '');
      if (!staffId && !studentId) return res.sendStatus(400);
      if (!manager && String(grant.staffId) !== staffId) return res.sendStatus(403);
      const name = p => [p?.name, p?.lname].filter(Boolean).join(' ');
      insert.run(randomBytes(24).toString('base64url'), owner, ws.workspaceId, id, staffId,
        clean(name(staff), 150), studentId, clean(name(customer), 150),
        clean(data.businessName, 150) || clean(req.body.business_name, 150),
        clean(todo.title, 250) || 'خدمت انجام‌شده');
      const row = find.get(owner, ws.workspaceId, id);
      if (!manager && row.staff_id !== staffId) return res.sendStatus(403);
      const url = `${origin}/rate/${row.token}`;
      const qr = await QRCode.toDataURL(url, { width: 240, margin: 3 });
      return res.json({ ok: true, ...result(row), url, qr });
    } catch (error) { next(error); }
  });

  router.get('/api/feedback/summary', auth, (req, res, next) => {
    try {
      const ctx = scope(req, res);
      if (!ctx) return;
      const { owner, ws, manager, grant } = ctx;
      const staffId = manager ? null : String(grant.staffId);
      const byTodo = Object.create(null);
      const byStaff = Object.create(null);
      const lowRatings = [];
      for (const row of list.iterate(owner, ws.workspaceId, staffId, staffId)) {
        byTodo[row.todo_id] = result(row);
        if (!row.submitted_at) continue;
        const review = { todo_id: row.todo_id, staff_id: row.staff_id, staff_name: row.staff_name,
          task_title: row.task_title, rating: row.rating, comment: row.comment, submitted_at: row.submitted_at };
        if (manager && row.rating <= 3 && lowRatings.length < 10) lowRatings.push(review);
        if (!row.staff_id) continue;
        const stats = byStaff[row.staff_id] ||= { average: 0, count: 0, lowCount: 0, recent: [], recentLow: [] };
        stats.average += row.rating;
        stats.count++;
        if (stats.recent.length < 5) stats.recent.push(review);
        if (row.rating <= 3) {
          stats.lowCount++;
          if (stats.recentLow.length < 5) stats.recentLow.push(review);
        }
      }
      for (const stats of Object.values(byStaff)) stats.average /= stats.count;
      return res.json({ byTodo, byStaff, lowRatings });
    } catch (error) { next(error); }
  });

  function publicSurvey(token) {
    const row = /^[A-Za-z0-9_-]{32}$/.test(token) && lookup.get(token);
    return row && isActive(row.account_id, row.workspace_id) ? row : null;
  }

  router.get('/rate/:token', (req, res) => {
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    const row = publicSurvey(req.params.token);
    if (!row) return page(res, '<h1>این لینک در دسترس نیست</h1>', 404);
    if (row.submitted_at) return page(res, `<h1>${savedMessage}</h1>`);
    return page(res, `<h1>رضایت شما از خدمات</h1><p>${escape(row.business_name)}<br>${escape(row.task_title)}
      ${row.staff_name ? '<br>همکار: ' + escape(row.staff_name) : ''}</p>
      <form method="post" action="/api/feedback/public/${row.token}">
      <fieldset><legend>امتیاز شما از ۵</legend><div class="stars">
      ${[1, 2, 3, 4, 5].map(n => `<label><span aria-hidden="true">★</span><span>${'۰۱۲۳۴۵'[n]}</span><input type="radio" name="rating" value="${n}" required></label>`).join('')}
      </div></fieldset><label for="comment">نظر شما (اختیاری)</label>
      <textarea id="comment" name="comment" maxlength="500" rows="4"></textarea><button>ثبت نظر</button></form>`);
  });

  router.post('/api/feedback/public/:token', rateLimit({
    windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  }), (req, res) => {
    const row = publicSurvey(req.params.token);
    if (!row) return res.status(404).json({ error: 'survey_not_found' });
    const form = Boolean(req.is('application/x-www-form-urlencoded'));
    const rating = form && /^[1-5]$/.test(req.body?.rating) ? Number(req.body.rating) : req.body?.rating;
    const comment = req.body?.comment ?? '';
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || typeof comment !== 'string' || comment.length > 500) {
      return form ? page(res, `<p>امتیاز باید بین ۱ تا ۵ و نظر حداکثر ۵۰۰ نویسه باشد.</p><a href="/rate/${row.token}">بازگشت به فرم</a>`, 400)
        : res.status(400).json({ error: 'invalid_feedback' });
    }
    const saved = submit.run(rating, comment.trim(), row.token).changes;
    if (saved && rating <= 3) void staffPush?.lowRating(row, rating, comment);
    if (form) return res.redirect(303, `/rate/${row.token}`);
    return saved ? res.json({ ok: true }) : res.status(409).json({ error: 'already_submitted', message: savedMessage });
  });
  return router;
};
