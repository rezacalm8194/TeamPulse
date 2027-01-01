'use strict';

// سرور محلی مغازه (فاز ۴، ۱۴۰۵/۱۰/۱۱): روی کامپیوتر اصلی مغازه اجرا می‌شود تا همه دستگاه‌های وای‌فای داخلی بدون اینترنت
// با هم کار کنند. سایت مرجع می‌ماند؛ این سرور نسخه همان حساب را نگه می‌دارد و هر وقت اینترنت بود با سایت یکی می‌شود.
//   node lan-server.js            سپس در همین کامپیوتر: http://localhost:3010/shop
// شماره رسمی فاکتور، مرجوعی و ابطال را فقط سایت می‌دهد؛ در قطعی، برنامه «فاکتور موقت آفلاین» می‌سازد.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isIP } = require('node:net');
const { randomBytes } = require('node:crypto');
const QRCode = require('qrcode');

const DATA = path.resolve(process.env.TP_SHOP_DATA || path.join(os.homedir(), 'TeamPulse-Shop-Server'));
const PORT = Number(process.env.TP_SHOP_PORT) || 3010;
const CLOUDS = { main: 'https://teampulse.ir', staging: 'https://staging.teampulse.ir',
  ...(process.env.NODE_ENV === 'test' && process.env.TP_SHOP_TEST_CLOUD ? { test: process.env.TP_SHOP_TEST_CLOUD } : {}) };

// این سرور پیامک، ایمیل، پوش، پرداخت و هوش مصنوعی ندارد. کلیدهای .env همین پوشه (اگر باشد) خوانده نمی‌شود تا چیزی دو بار فرستاده نشود.
function prepareEnvironment() {
  fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
  const secretFile = path.join(DATA, 'secret.key');
  if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, randomBytes(48).toString('base64url'), { mode: 0o600 });
  const envFile = path.join(__dirname, '.env');
  if (fs.existsSync(envFile)) for (const key of Object.keys(require('dotenv').parse(fs.readFileSync(envFile)))) process.env[key] = '';
  Object.assign(process.env, {
    TP_ENV: '', DB_PATH: path.join(DATA, 'shop.db'), LOG_DIR: path.join(DATA, 'logs'), STORAGE_DRIVER: 'local', STORAGE_ROOT: path.join(DATA, 'files'),
    JWT_SECRET: fs.readFileSync(secretFile, 'utf8').trim(), JWT_EXPIRES_IN: '12h',
  });
}

const isPrivateAddress = value => {
  const ip = String(value || '').replace(/^::ffff:/i, '').toLowerCase();
  return !!isIP(ip) && (ip === '::1' || /^127\./.test(ip) || /^10\./.test(ip) || /^192\.168\./.test(ip) || /^169\.254\./.test(ip) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) || /^f[cd][0-9a-f]{2}:/.test(ip) || /^fe80:/.test(ip));
};
const isLoopback = value => /^(?:::1|127\.\d+\.\d+\.\d+)$/.test(String(value || '').replace(/^::ffff:/i, ''));
// نام دامنه ناشناس یعنی صفحه‌ای بیرونی مرورگر را به این سرور رسانده است (DNS rebinding).
const isLocalHostName = value => {
  const name = String(value || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  return name === 'localhost' || name === os.hostname().toLowerCase() || name === os.hostname().toLowerCase() + '.local' || isPrivateAddress(name);
};
function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat().filter(item => item && item.family === 'IPv4' && !item.internal && isPrivateAddress(item.address))
    .map(item => `http://${item.address}:${PORT}/app`);
}

const LAN_ACTIONS_READ = new Set(['branding', 'profiles', 'logo', 'preview']);
const STAFF_ACTIONS = new Set(['quote', 'final', 'set-due', 'return', 'cancel-return', 'close-quote', 'reopen-quote', 'logo', 'profiles']);

function createShopServer() {
  prepareEnvironment();
  const express = require('express');
  const bcrypt = require('bcryptjs');
  const db = require('./config/database');
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='accounts'").get()) {
    db.exec(fs.readFileSync(path.join(__dirname, 'database', 'schema.sql'), 'utf8'));
  }
  db.pragma('synchronous = FULL'); // برق مغازه می‌رود؛ ثبتی که تأیید شده باید روی دیسک باشد
  const { logger } = require('./utils/logger');
  const auth = require('./middleware/auth');
  const authRoutes = require('./routes/auth'); // ستون‌های تازه حساب‌ها را هم می‌سازد
  const dataRoutes = require('./routes/data');
  require('./utils/todoAuditStore').initTodoAuditStore(db);
  const { failedTriesLimiter, limiter } = require('./utils/rateLimits');
  const { createBlockSensitiveStatic } = require('./utils/staticServing');
  const { loadDocumentParts } = require('./utils/documentStore');
  const { teamWritableCollections } = require('./utils/teamTodoMerge');
  const { pickResolvedTeamPermissions } = require('./utils/teamPermissions');
  const { CloudUnreachable, cloudFetch, createCloudClient } = require('./lan/cloud');
  const { createMirror } = require('./lan/mirror');

  db.exec('CREATE TABLE IF NOT EXISTS lan_link (only INTEGER PRIMARY KEY CHECK (only=1), cloud TEXT NOT NULL, owner_id TEXT NOT NULL, refresh_token TEXT NOT NULL, token TEXT NOT NULL DEFAULT \'\')');
  let link = null, mirror = null, timer = null, closed = false;

  function openLink() {
    link = db.prepare('SELECT * FROM lan_link').get() || null;
    if (!link) return;
    const client = createCloudClient({ origin: link.cloud, session: { refresh_token: link.refresh_token, token: link.token },
      save: session => db.prepare('UPDATE lan_link SET refresh_token=?, token=?').run(session.refresh_token, session.token) });
    mirror = createMirror({ db, storageKey: link.owner_id, ownerId: link.owner_id, cloud: client, logger });
  }
  function schedule(delay) {
    clearTimeout(timer);
    if (closed || !mirror) return;
    timer = setTimeout(async () => {
      try { await mirror.sync(); schedule(10000); }
      catch (_) { schedule(mirror.status.phase === 'offline' ? 15000 : 60000); }
    }, delay);
  }
  openLink();
  schedule(0);

  const email = value => String(value || '').trim().toLowerCase();
  const memberOf = address => (loadDocumentParts(db, link.owner_id, ['team_members']).collections.team_members || [])
    .find(row => email(row?.email) === address && row.status !== 'حذف‌شده') || null;
  function saveAccount(user, password) {
    const values = [user.name || '', email(user.email), bcrypt.hashSync(password, 10), user.phone || null];
    // ایمیل یا شماره‌ای که در سایت جابه‌جا شده، روی حساب قبلیِ همین پایگاه نماند.
    db.prepare("UPDATE accounts SET phone=NULL WHERE phone=? AND id<>?").run(user.phone || null, user.id);
    db.prepare("UPDATE accounts SET email='old-'||id WHERE lower(email)=? AND id<>?").run(email(user.email), user.id);
    if (db.prepare('SELECT 1 FROM accounts WHERE id=?').get(user.id)) db.prepare('UPDATE accounts SET name=?,email=?,password=?,phone=?,is_active=1 WHERE id=?').run(...values, user.id);
    else db.prepare('INSERT INTO accounts (name,email,password,phone,is_active,id) VALUES (?,?,?,?,1,?)').run(...values, user.id);
  }

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    if (!isPrivateAddress(req.socket.remoteAddress) || !isLocalHostName(req.headers.host)) return res.status(403).json({ error: 'local_network_only' });
    const origin = req.headers.origin;
    if (origin && origin !== 'http://' + req.headers.host) return res.status(403).json({ error: 'cors_origin_not_allowed' });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  try { app.use(require('compression')()); } catch (_) { /* بدون فشرده‌سازی هم روی شبکه داخلی کافی است */ }
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); }, limiter({ max: 6000, standardHeaders: false, legacyHeaders: true }));

  // ── راه‌اندازی، فقط روی خود کامپیوتر مغازه ──
  const thisComputer = (req, res, next) => (isLoopback(req.socket.remoteAddress) ? next() : res.status(403).type('text/plain').send('این صفحه فقط روی خود کامپیوتر مغازه باز می‌شود.'));
  const page = name => (req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
    res.sendFile(path.join(__dirname, 'lan', 'public', name));
  };
  app.get('/shop', thisComputer, page('shop.html'));
  app.get('/shop.js', thisComputer, page('shop.js'));
  app.get('/shop-client.js', page('shop-client.js'));
  app.get('/api/shop/qr', thisComputer, async (req, res) => {
    const allowed = lanAddresses();
    const addr = allowed.includes(req.query.addr) ? req.query.addr : allowed[0];
    if (!addr) return res.status(404).type('text/plain').send('no_lan_address');
    try {
      const svg = await QRCode.toString(addr, { type: 'svg', margin: 1, width: 180, color: { dark: '#1c1d2b', light: '#ffffff' } });
      res.setHeader('Cache-Control', 'no-store');
      res.type('image/svg+xml').send(svg);
    } catch (_) {
      res.status(500).type('text/plain').send('qr_failed');
    }
  });

  const publicStatus = () => ({ shop_server: true, linked: !!link, ready: !!mirror?.ready(), phase: mirror?.status.phase || 'unlinked',
    last_sync_at: mirror?.status.lastSyncAt || 0, pending: mirror ? mirror.pendingCount() : 0 });
  app.get('/api/shop/status', (req, res) => res.json(publicStatus()));
  app.get('/api/shop/details', thisComputer, (req, res) => res.json({ ...publicStatus(), error: mirror?.status.error || '', cloud: link?.cloud || '', addresses: lanAddresses(),
    owner: link ? db.prepare('SELECT name,email FROM accounts WHERE id=?').get(link.owner_id) : null, events: mirror ? mirror.events() : [], data_dir: DATA }));
  app.post('/api/shop/link', thisComputer, failedTriesLimiter({ max: 20, error: 'too_many_login_attempts' }), async (req, res) => {
    try {
      const cloud = CLOUDS[req.body?.cloud || 'main'], password = String(req.body?.password || '');
      if (!cloud || !req.body?.email || !password) return res.status(400).json({ error: 'invalid_link_request' });
      const answer = await cloudFetch(cloud, '/api/auth/login', { method: 'POST', body: { email: req.body.email, password } });
      if (!answer.ok || !answer.data?.refresh_token) return res.status(answer.status === 429 ? 429 : 401).json({ error: answer.data?.error || 'invalid credentials' });
      const { user } = answer.data;
      // داده مغازه مال یک حساب است؛ حساب دیگر پوشه داده جدا می‌خواهد.
      if (link && (link.owner_id !== user.id || link.cloud !== cloud)) return res.status(409).json({ error: 'another_account_linked' });
      if (mirror) await mirror.idle(); // دوری که با نشست قبلی در جریان است تمام شود
      saveAccount(user, password);
      db.prepare('INSERT INTO lan_link VALUES (1,?,?,?,?) ON CONFLICT(only) DO UPDATE SET refresh_token=excluded.refresh_token, token=excluded.token').run(cloud, user.id, answer.data.refresh_token, answer.data.token);
      openLink();
      schedule(0);
      res.json(publicStatus());
    } catch (error) { res.status(503).json({ error: error instanceof CloudUnreachable ? 'network_unavailable' : 'link_failed' }); }
  });
  app.post('/api/shop/sync', thisComputer, async (req, res) => {
    if (mirror) await mirror.syncFresh().catch(() => {});
    schedule(10000);
    res.json(publicStatus());
  });

  app.use('/api', (req, res, next) => {
    if (['/health', '/shop/status'].includes(req.path)) return next();
    return link && mirror.ready() ? next() : res.status(503).json({ error: 'shop_server_not_ready' });
  });
  app.get('/api/health', (req, res) => res.json({ status: 'ok', environment: 'shop', capabilities: { workspaces: true } }));

  // ── ورود: تا اینترنت هست رمز را سایت می‌سنجد (رمز عوض‌شده یا حساب بسته همان لحظه اثر دارد)؛ در قطعی، رمزی که قبلاً همین‌جا پذیرفته شده ──
  app.post('/api/auth/login', failedTriesLimiter({ max: 20, error: 'too_many_login_attempts' }), async (req, res, next) => {
    const password = String(req.body?.password || '');
    if (!req.body?.email || !password) return res.status(400).json({ error: 'email and password required' });
    try {
      const answer = await cloudFetch(link.cloud, '/api/auth/login', { method: 'POST', timeoutMs: 6000, body: { email: req.body.email, password, remember: false } });
      // خطای خود سایت (۵xx) مثل قطعی است؛ فقط پاسخ روشن سایت جلوی ورود را می‌گیرد.
      if (answer.status >= 500) throw new CloudUnreachable();
      if (!answer.ok) return res.status(answer.status).json(answer.data);
      const { user } = answer.data;
      let member = null;
      if (user.id !== link.owner_id) {
        // دسترسی را خود سایت می‌گوید، نه نسخه محلی که شاید عقب باشد.
        const list = await cloudFetch(link.cloud, '/api/auth/team-memberships', { token: answer.data.token, timeoutMs: 6000 });
        if (!list.ok) throw new CloudUnreachable();
        const grant = (list.data.memberships || []).find(row => row.ownerUserId === link.owner_id && row.accountId === 'default');
        member = grant && { role_key: grant.roleKey, staff_id: grant.staffId, id: grant.inviteId, permissions: grant.permissions };
        if (!member) db.prepare("UPDATE team_access_grants SET status='revoked' WHERE owner_account_id=? AND member_email=?").run(link.owner_id, email(user.email));
      }
      if (user.id !== link.owner_id && !member) return res.status(403).json({ error: 'not_a_shop_member', message: 'این حساب عضو این مغازه نیست' });
      saveAccount(user, password);
      if (member && user.id !== link.owner_id) {
        const role = member.role_key || member.roleKey || member.team_role || 'staff_basic';
        db.prepare(`INSERT INTO team_access_grants (owner_account_id,workspace_id,member_email,staff_id,invite_id,permissions,status,updated_at) VALUES (?,'default',?,?,?,?,'active',datetime('now'))
          ON CONFLICT(owner_account_id,workspace_id,member_email) DO UPDATE SET staff_id=excluded.staff_id,invite_id=excluded.invite_id,permissions=excluded.permissions,status='active',updated_at=datetime('now')`)
          .run(link.owner_id, email(user.email), String(member.staff_id || member.staffId || ''), String(member.id || ''), JSON.stringify(pickResolvedTeamPermissions(member.permissions, [], role)));
      }
    } catch (error) {
      if (!(error instanceof CloudUnreachable)) { logger.error('lan_login_failed', { error }); return res.status(500).json({ error: 'login_failed' }); }
    }
    next();
  });
  const allowedAuth = new Set(['/login', '/refresh', '/logout', '/me', '/team-invite/resolve', '/team-memberships']);
  const unavailable = (req, res) => res.status(404).json({ error: 'not_available_on_shop_server', message: 'این بخش روی سرور محلی مغازه نیست؛ از سایت استفاده کنید' });
  app.use('/api/auth', (req, res, next) => (allowedAuth.has(req.path) && !(req.path === '/me' && req.method !== 'GET') ? authRoutes(req, res, next) : unavailable(req, res)));

  // ── عمل‌های فاکتور: به سایت فرستاده می‌شود تا شماره رسمی یکتا بماند ──
  app.post('/api/data/:accountId/invoice-actions', auth, async (req, res) => {
    // میزکار و نشانه همکار را فقط همین سرور تعیین می‌کند؛ درخواست با نشست صاحب حساب می‌رود.
    const { token: _token, as_staff: _staff, workspace: _workspace, ...input } = req.body || {};
    const action = String(input.action || ''), isOwner = req.user.id === link.owner_id;
    if (req.params.accountId !== link.owner_id) return res.status(403).json({ error: 'forbidden' });
    if (!isOwner) {
      const member = memberOf(email(req.user.email));
      const role = member?.role_key || member?.roleKey || member?.team_role || 'staff_basic';
      if (!member || !STAFF_ACTIONS.has(action) || !teamWritableCollections(pickResolvedTeamPermissions(member.permissions, [], role)).includes('invoices')) return res.status(403).json({ error: 'forbidden' });
    }
    const reading = LAN_ACTIONS_READ.has(action);
    const cacheKey = action === 'logo' ? 'logo:' + input.id : action === 'branding' || action === 'profiles' ? action : '';
    try {
      // اول یک پرسش کوتاه: در اینترنتِ نیمه‌قطع، فروشنده نباید پشت صندوق منتظر مهلت‌های بلند همگام‌سازی بماند.
      const health = await cloudFetch(link.cloud, '/api/health', { timeoutMs: 6000 });
      // سایتِ قدیمی نشانه همکار را نمی‌شناسد و محدودیت‌هایش را اعمال نمی‌کرد.
      if (!isOwner && health.data?.capabilities?.shop_server !== true) return res.status(409).json({ error: 'cloud_too_old' });
      // مشتری، کالا یا پیش‌نویسی که در مغازه ساخته شده باید پیش از فاکتور در سایت باشد.
      if (!reading) await mirror.syncFresh();
      const answer = await mirror.call('/invoice-actions', { method: 'POST', body: { ...input, ...(isOwner ? {} : { as_staff: true }) } });
      if (!reading) await mirror.syncFresh().catch(() => {});
      if (answer.ok && cacheKey) mirror.setState('cache:' + cacheKey, answer.data);
      if (answer.ok && !isOwner) delete answer.data.stock_moves;
      return res.status(answer.status).json(answer.data);
    } catch (error) {
      if (error instanceof CloudUnreachable || error.name === 'CloudAuthError') {
        const saved = cacheKey && mirror.state('cache:' + cacheKey);
        return saved ? res.json(saved) : res.status(503).json({ error: 'network_unavailable' });
      }
      logger.warn('lan_invoice_action_failed', { error });
      return res.status(409).json({ error: 'shop_sync_failed' });
    }
  });
  // نسخه‌های قبلی و میزکارها فقط در سایت عوض می‌شوند.
  app.use('/api/data/:accountId/versions', unavailable);
  app.use('/api/data/:accountId/workspaces', (req, res, next) => (req.method === 'GET' ? next() : unavailable(req, res)));
  app.use('/api/data/:accountId', (req, res, next) => (req.params.accountId === link.owner_id || ['files'].includes(req.params.accountId) ? next() : res.status(403).json({ error: 'forbidden' })));
  app.use('/api/data', dataRoutes);
  app.use('/api', unavailable);

  // ── خود برنامه ──
  const root = path.join(__dirname, '..');
  app.get(['/', '/index.html'], (req, res) => res.redirect(302, '/app'));
  app.get(['/app', '/app.html'], (req, res) => {
    // روی شبکه داخلی HTTPS نیست؛ ارتقای خودکار به https همه فایل‌ها را از کار می‌انداخت.
    const html = fs.readFileSync(path.join(root, 'app.html'), 'utf8').replace(/;?\s*upgrade-insecure-requests/g, '')
      .replace(/<head>/, '<head>\n  <meta name="tp-shop-server" content="1">\n  <script src="/shop-client.js"></script>');
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(html);
  });
  app.get('/sw.js', (req, res) => res.status(404).end());
  app.use(createBlockSensitiveStatic());
  app.use(express.static(root, { dotfiles: 'ignore', index: false, maxAge: '1h' }));
  app.use((req, res) => res.status(404).type('text/plain').send('Not found'));
  app.use((error, req, res, next) => { logger.error('lan_request_failed', { error }); if (!res.headersSent) res.status(error.status || 500).json({ error: 'internal_server_error' }); });

  return { app, db, stop: () => { closed = true; clearTimeout(timer); }, mirror: () => mirror };
}

if (require.main === module) {
  const shop = createShopServer();
  const server = shop.app.listen(PORT, '0.0.0.0', () => {
    console.log('\n  TeamPulse shop server / سرور محلی مغازه');
    console.log(`  Setup on this computer:  http://localhost:${PORT}/shop`);
    lanAddresses().forEach(url => console.log('  Phones and other PCs:    ' + url));
    console.log('  Data: ' + DATA + '\n');
    const { startNightlyDbSnapshot } = require('./utils/dbSnapshot');
    startNightlyDbSnapshot(shop.db, { dir: path.join(DATA, 'snapshots') });
  });
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is busy: the shop server is probably already running.` : error.message);
    process.exit(1);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { shop.stop(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); });
}

module.exports = { createShopServer, isPrivateAddress, isLoopback, isLocalHostName };
