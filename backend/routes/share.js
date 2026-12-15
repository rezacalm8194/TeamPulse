const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const db = require('../config/database');
const requireAuth = require('../middleware/auth');
const { publicBaseUrl } = require('../utils/balePayCore');

db.exec(`
  CREATE TABLE IF NOT EXISTS share_pages (
    token      TEXT PRIMARY KEY,
    html       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  );
`);

const SHARE_MAX_SIZE = 600 * 1024;
const SHARE_TTL_DAYS = 30;
const SHARE_CSP = [
  "default-src 'self' data: blob: https:",
  "script-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "frame-src 'none'",
  "child-src 'none'",
  "form-action 'none'",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: https:",
  "font-src 'self' data: https:",
].join('; ');

function setShareSecurityHeaders(res) {
  res.setHeader('Content-Security-Policy', SHARE_CSP);
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
}

router.post('/', requireAuth, (req, res) => {
  const { html } = req.body;
  if (!html || typeof html !== 'string')
    return res.status(400).json({ error: 'html required' });
  if (html.length > SHARE_MAX_SIZE)
    return res.status(413).json({ error: 'html too large' });

  const token = crypto.randomBytes(16).toString('hex');
  const expires = new Date(Date.now() + SHARE_TTL_DAYS * 86400000);
  const expiresStr = expires.toISOString().replace('T', ' ').slice(0, 19);

  const base = publicBaseUrl(req);
  if (!base) {
    return res.status(503).json({
      error: 'public_base_url_required',
      message: 'آدرس عمومی سرور تنظیم نشده است. PUBLIC_BASE_URL را روی سرور تنظیم کنید.',
    });
  }

  db.prepare(`INSERT INTO share_pages (token, html, expires_at) VALUES (?, ?, ?)`)
    .run(token, html, expiresStr);

  res.json({ token, url: `${base}/share/${token}` });
});

function serveShare(req, res) {
  const staging = process.env.TP_ENV === 'staging';
  const render = staging ? require('../config/staging').withStagingBanner : html => html;
  const { token } = req.params;
  if (!/^[a-f0-9]{32}$/.test(token))
    return res.status(404).send('Not found');

  const row = db.prepare(`
    SELECT html FROM share_pages
    WHERE token = ? AND expires_at > datetime('now')
  `).get(token);

  if (!row) {
    setShareSecurityHeaders(res);
    return res.status(404).send(render(`<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head><meta charset="UTF-8"><title>لینک منقضی شده</title>
<style>body{font-family:Tahoma,sans-serif;text-align:center;padding:60px 20px;background:#f5f5f5}
.box{background:#fff;border-radius:12px;padding:40px;max-width:400px;margin:0 auto}
a{display:inline-block;padding:10px 24px;background:#7c6af7;color:#fff;border-radius:8px;text-decoration:none}</style>
</head><body><div class="box">
<div style="font-size:40px;margin-bottom:16px">⏰</div>
<h2>این لینک منقضی شده</h2>
<p>لینک‌های اشتراک‌گذاری ۳۰ روز معتبر هستند.</p>
<a href="${staging ? '/app' : 'https://teampulse.ir'}">ورود به TeamPulse</a>
</div></body></html>`));
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  setShareSecurityHeaders(res);
  res.send(render(row.html));
}

setInterval(() => {
  const r = db.prepare(`DELETE FROM share_pages WHERE expires_at <= datetime('now')`).run();
  if (r.changes > 0) console.log(`[share] cleaned up ${r.changes} expired pages`);
}, 6 * 60 * 60 * 1000);

router.serveShare = serveShare;
module.exports = router;
