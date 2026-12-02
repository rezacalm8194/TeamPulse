'use strict';

// اتصال حساب‌ها برای ارسال صورتحساب (مرحله ۳، قدم ۱ — ۱۴۰۵/۰۹/۱۰)
// فرستنده برای یک مشتری (یا خانواده) لینک یک‌بارمصرف می‌سازد و خودش آن را برای مشتری می‌فرستد.
// مشتری با حساب تیم‌پالس خودش وارد می‌شود و اتصال را می‌پذیرد. چون فقط دارنده‌ی لینک می‌تواند
// وصل شود، امنیت به تأیید ایمیل وابسته نیست. توکن فقط به‌صورت هش ذخیره می‌شود.

const express = require('express');
const crypto = require('crypto');

const INVITE_TTL_HOURS = 72;
// درخواست اتصال با ایمیل (۱۴۰۵/۰۹/۱۰): فرستنده ایمیل حساب تیم‌پالس طرف حساب را می‌دهد؛ گیرنده بعد از ورود
// درخواست را می‌بیند و باید خودش بپذیرد. چون تأیید ایمیل هنوز نیست، تطبیق خودکار و بی‌اجازه انجام نمی‌شود.
// برای جلوگیری از کشف ایمیل‌ها، پاسخ فرستنده هیچ‌وقت نمی‌گوید حسابی با آن ایمیل هست یا نه.
const EMAIL_INVITE_TTL_HOURS = 7 * 24;
const DISCOVER_PER_REQUEST = 500;
const DISCOVER_PER_DAY = 2000;

function normalizeIranMobile(value) {
  let p = String(value ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^0-9+]/g, '');
  if (p.startsWith('+98')) p = '0' + p.slice(3);
  else if (p.startsWith('0098')) p = '0' + p.slice(4);
  else if (/^9\d{9}$/.test(p)) p = '0' + p;
  return /^09\d{9}$/.test(p) ? p : '';
}
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const INVITES_PER_DAY = 30;
const STATEMENTS_PER_DAY = 200;
const STATEMENT_MAX_HTML = 600 * 1024;
// student / family: فرستنده فروشنده است و برای مشتری‌اش می‌فرستد (نزد گیرنده در «تأمین‌کنندگان»).
// supplier: فرستنده خریدار است و صورتحساب خرید و پرداخت‌هایش را برای تأمین‌کننده‌اش می‌فرستد
// (نزد گیرنده در «مشتریان»). در این جهت «پرداخت کردم» معنی ندارد، چون گیرنده پرداخت‌کننده نیست.
const PARTY_KINDS = new Set(['student', 'family', 'supplier']);
const isSupplierKind = kind => kind === 'supplier';

function nowSql(offsetMs = 0) {
  return new Date(Date.now() + offsetMs).toISOString().replace('T', ' ').slice(0, 19);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function cleanText(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizeWorkspaceId(value) {
  const id = String(value || 'default').trim();
  if (!id || id === 'default') return 'default';
  return /^acc_[a-zA-Z0-9_-]{6,80}$/.test(id) ? id : null;
}

function validPartyId(value) {
  const id = String(value ?? '').trim();
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

// اسکریپت و handlerهای inline را حذف می‌کند؛ نمایش هم در iframe با sandbox خالی است.
function stripActiveContent(html) {
  return String(html || '')
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*>/gi, '')
    .replace(/<(iframe|object|embed|form|base|meta\s+http-equiv)\b[\s\S]*?>/gi, '')
    .replace(/<\/(script|iframe|object|embed|form)\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

function ensurePartyLinksSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS party_link_invites (
      token_hash          TEXT PRIMARY KEY,
      sender_account_id   TEXT NOT NULL,
      sender_workspace_id TEXT NOT NULL,
      party_kind          TEXT NOT NULL,
      party_id            TEXT NOT NULL,
      party_name          TEXT NOT NULL DEFAULT '',
      sender_name         TEXT NOT NULL DEFAULT '',
      created_at          TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at          TEXT NOT NULL,
      used_at             TEXT,
      used_by_account_id  TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_party_link_invites_sender ON party_link_invites(sender_account_id, created_at);
    CREATE TABLE IF NOT EXISTS party_links (
      id                    TEXT PRIMARY KEY,
      sender_account_id     TEXT NOT NULL,
      sender_workspace_id   TEXT NOT NULL,
      party_kind            TEXT NOT NULL,
      party_id              TEXT NOT NULL,
      party_name            TEXT NOT NULL DEFAULT '',
      sender_name           TEXT NOT NULL DEFAULT '',
      receiver_account_id   TEXT NOT NULL,
      receiver_workspace_id TEXT NOT NULL,
      receiver_name         TEXT NOT NULL DEFAULT '',
      status                TEXT NOT NULL DEFAULT 'active',
      created_at            TEXT NOT NULL DEFAULT (datetime('now')),
      revoked_at            TEXT,
      revoked_by            TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_party_links_sender ON party_links(sender_account_id, sender_workspace_id, party_kind, party_id, status);
    CREATE INDEX IF NOT EXISTS idx_party_links_receiver ON party_links(receiver_account_id, receiver_workspace_id, status);
    CREATE TABLE IF NOT EXISTS party_statements (
      id           TEXT PRIMARY KEY,
      link_id      TEXT NOT NULL,
      version      INTEGER NOT NULL,
      title        TEXT NOT NULL DEFAULT '',
      period_label TEXT NOT NULL DEFAULT '',
      balance      INTEGER,
      html         TEXT NOT NULL,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      seen_at      TEXT,
      withdrawn_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_party_statements_link ON party_statements(link_id, created_at);
    CREATE TABLE IF NOT EXISTS party_payment_claims (
      id             TEXT PRIMARY KEY,
      link_id        TEXT NOT NULL,
      statement_id   TEXT,
      amount         INTEGER NOT NULL,
      currency       TEXT NOT NULL DEFAULT 'تومان',
      paid_date      TEXT NOT NULL DEFAULT '',
      method         TEXT NOT NULL DEFAULT '',
      tracking       TEXT NOT NULL DEFAULT '',
      note           TEXT NOT NULL DEFAULT '',
      status         TEXT NOT NULL DEFAULT 'pending',
      created_at     TEXT NOT NULL DEFAULT (datetime('now')),
      decided_at     TEXT,
      decision_note  TEXT NOT NULL DEFAULT '',
      seen_by_receiver_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_party_payment_claims_link ON party_payment_claims(link_id, status, created_at);
  `);
  // ستون‌های پاسخ گیرنده (قدم ۲) روی جدول قبلی
  const cols = new Set(db.prepare('PRAGMA table_info(party_statements)').all().map(c => c.name));
  if (!cols.has('response_status')) db.exec("ALTER TABLE party_statements ADD COLUMN response_status TEXT");
  if (!cols.has('response_note')) db.exec("ALTER TABLE party_statements ADD COLUMN response_note TEXT NOT NULL DEFAULT ''");
  if (!cols.has('responded_at')) db.exec('ALTER TABLE party_statements ADD COLUMN responded_at TEXT');
  const invCols = new Set(db.prepare('PRAGMA table_info(party_link_invites)').all().map(c => c.name));
  if (!invCols.has('target_email')) db.exec('ALTER TABLE party_link_invites ADD COLUMN target_email TEXT');
  if (!invCols.has('declined_at')) db.exec('ALTER TABLE party_link_invites ADD COLUMN declined_at TEXT');
  // صورتحسابی که همراه درخواست ایمیلی فرستاده شده؛ با پذیرش به‌عنوان نسخه‌ی اول ثبت می‌شود.
  if (!invCols.has('pending_statement')) db.exec('ALTER TABLE party_link_invites ADD COLUMN pending_statement TEXT');
  // درخواست با شماره موبایل تأییدشده (۱۴۰۵/۰۹/۱۱)
  if (!invCols.has('target_phone')) db.exec('ALTER TABLE party_link_invites ADD COLUMN target_phone TEXT');
  db.exec('CREATE INDEX IF NOT EXISTS idx_party_link_invites_phone ON party_link_invites(target_phone, used_at)');
  // «مشتریان عضو تیم‌پالس»: هر حساب می‌تواند «مرا پیدا نکنند» را بزند (discoverable=0). ستون‌های تأیید را هم
  // اگر نبودند می‌سازد تا این فایل به ترتیب بار شدن مسیرها وابسته نباشد.
  const accCols = new Set(db.prepare('PRAGMA table_info(accounts)').all().map(c => c.name));
  if (!accCols.has('discoverable')) db.exec('ALTER TABLE accounts ADD COLUMN discoverable INTEGER NOT NULL DEFAULT 1');
  if (!accCols.has('phone')) db.exec('ALTER TABLE accounts ADD COLUMN phone TEXT');
  if (!accCols.has('phone_verified_at')) db.exec('ALTER TABLE accounts ADD COLUMN phone_verified_at TEXT');
  if (!accCols.has('email_verified_at')) db.exec('ALTER TABLE accounts ADD COLUMN email_verified_at TEXT');
  if (!accCols.has('google_sub')) db.exec('ALTER TABLE accounts ADD COLUMN google_sub TEXT');
  if (!accCols.has('google_email')) db.exec('ALTER TABLE accounts ADD COLUMN google_email TEXT');
  db.exec(`CREATE TABLE IF NOT EXISTS party_discover_log (
    account_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    lookups    INTEGER NOT NULL
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS idx_party_discover_log ON party_discover_log(account_id, created_at)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_party_link_invites_target ON party_link_invites(target_email, used_at)');
  // جهت پرداخت (صورتحساب تأمین‌کننده): to_sender = گیرنده به فرستنده پرداخته (قدیمی، «پرداخت کردم»)؛
  // to_receiver = فرستنده (خریدار) به گیرنده (تأمین‌کننده) پرداخته و گیرنده تأیید می‌کند.
  // source_ref = شناسه‌ی پرداخت در حساب فرستنده، تا با ارسال دوباره‌ی صورتحساب تکراری نشود.
  const claimCols = new Set(db.prepare('PRAGMA table_info(party_payment_claims)').all().map(c => c.name));
  if (!claimCols.has('direction')) db.exec("ALTER TABLE party_payment_claims ADD COLUMN direction TEXT NOT NULL DEFAULT 'to_sender'");
  if (!claimCols.has('source_ref')) db.exec('ALTER TABLE party_payment_claims ADD COLUMN source_ref TEXT');
  db.exec('CREATE INDEX IF NOT EXISTS idx_party_payment_claims_ref ON party_payment_claims(link_id, source_ref)');
}

const CLAIM_DIRECTIONS = new Set(['to_sender', 'to_receiver']);
const MAX_STATEMENT_PAYMENTS = 500;

// حذف کامل داده‌های اتصال یک حساب (برای حذف دائمی حساب).
function deletePartyLinksForAccount(db, accountId) {
  const has = name => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  if (has('party_statements') && has('party_links')) {
    db.prepare(`DELETE FROM party_statements WHERE link_id IN (
      SELECT id FROM party_links WHERE sender_account_id=? OR receiver_account_id=?)`).run(accountId, accountId);
  }
  if (has('party_payment_claims') && has('party_links')) {
    db.prepare(`DELETE FROM party_payment_claims WHERE link_id IN (
      SELECT id FROM party_links WHERE sender_account_id=? OR receiver_account_id=?)`).run(accountId, accountId);
  }
  if (has('party_links')) db.prepare('DELETE FROM party_links WHERE sender_account_id=? OR receiver_account_id=?').run(accountId, accountId);
  if (has('party_link_invites')) db.prepare('DELETE FROM party_link_invites WHERE sender_account_id=? OR used_by_account_id=?').run(accountId, accountId);
}

function linkView(row, me) {
  const asSender = row.sender_account_id === me;
  return {
    id: row.id,
    role: asSender ? 'sender' : 'receiver',
    party_kind: row.party_kind,
    party_id: asSender ? row.party_id : undefined,
    party_name: row.party_name,
    sender_name: row.sender_name,
    receiver_name: asSender ? row.receiver_name : undefined,
    status: row.status,
    created_at: row.created_at,
    revoked_at: row.revoked_at || null,
  };
}

function createPartyLinksRouter(deps) {
  const { db, requireAuth, publicBaseUrl, isWorkspaceActive } = deps;
  ensurePartyLinksSchema(db);
  // اعلان push (اختیاری؛ خطایش هرگز درخواست اصلی را خراب نمی‌کند)
  function notify(accountId, workspaceId, title, body, kind) {
    if (typeof deps.push !== 'function') return;
    try {
      Promise.resolve(deps.push(accountId, workspaceId || 'default', title, body, { kind: kind || 'reminder', tag: 'party-' + Date.now(), url: '/app' }))
        .catch(() => {});
    } catch (_) {}
  }
  const faMoney = n => Number(n || 0).toLocaleString('fa-IR');
  const router = express.Router();
  const newId = () => crypto.randomUUID();

  function workspaceOf(req, res, source) {
    const ws = normalizeWorkspaceId(source);
    if (!ws) { res.status(400).json({ error: 'invalid_workspace' }); return null; }
    if (!isWorkspaceActive(db, req.user.id, ws)) { res.status(404).json({ error: 'workspace_not_found' }); return null; }
    return ws;
  }

  function accountActive(id) {
    const row = db.prepare('SELECT is_active, deleted_at FROM accounts WHERE id=?').get(id);
    return !!row && Number(row.is_active) === 1 && !row.deleted_at;
  }

  // ── لینک دعوت ──
  function myEmail(id) {
    const row = db.prepare('SELECT email FROM accounts WHERE id=?').get(id);
    return String(row?.email || '').trim().toLowerCase();
  }
  // شماره‌ی حساب فقط وقتی تأییدشده باشد برای درخواست‌ها به حساب می‌آید.
  function myVerifiedPhone(id) {
    const row = db.prepare('SELECT phone, phone_verified_at FROM accounts WHERE id=?').get(id);
    return row && row.phone_verified_at ? normalizeIranMobile(row.phone) : '';
  }

  // صورتحسابِ همراه درخواست ایمیلی: همان بررسی‌های POST /statements.
  function pendingStatementFrom(body) {
    const st = body?.statement;
    if (!st || typeof st !== 'object') return { value: null };
    if (!st.html || typeof st.html !== 'string') return { error: 'html_required', status: 400 };
    if (st.html.length > STATEMENT_MAX_HTML) return { error: 'html_too_large', status: 413 };
    const payments = Array.isArray(st.payments) ? st.payments.slice(0, MAX_STATEMENT_PAYMENTS + 1) : [];
    if (payments.length > MAX_STATEMENT_PAYMENTS) return { error: 'too_many_payments', status: 413 };
    return {
      value: JSON.stringify({
        html: stripActiveContent(st.html),
        title: cleanText(st.title, 120),
        period_label: cleanText(st.period_label, 120),
        balance: Number.isFinite(Number(st.balance)) ? Math.round(Number(st.balance)) : null,
        payments,
        payments_complete: st.payments_complete === true,
      }),
    };
  }

  router.post('/invites', requireAuth, (req, res) => {
    const ws = workspaceOf(req, res, req.body?.workspace);
    if (!ws) return;
    const partyKind = String(req.body?.party_kind || '');
    const partyId = validPartyId(req.body?.party_id);
    if (!PARTY_KINDS.has(partyKind) || !partyId) return res.status(400).json({ error: 'invalid_party' });
    const email = req.body?.email != null ? String(req.body.email).trim().toLowerCase() : '';
    if (req.body?.email != null && !EMAIL_RE.test(email)) return res.status(400).json({ error: 'invalid_email', message: 'ایمیل را درست وارد کنید.' });
    if (email && email === myEmail(req.user.id)) return res.status(400).json({ error: 'self_link', message: 'این ایمیل حساب خودتان است.' });
    const phone = !email && req.body?.phone != null ? normalizeIranMobile(req.body.phone) : '';
    if (!email && req.body?.phone != null && !phone) return res.status(400).json({ error: 'invalid_phone', message: 'شماره موبایل را درست وارد کنید.' });
    if (phone && phone === myVerifiedPhone(req.user.id)) return res.status(400).json({ error: 'self_link', message: 'این شماره حساب خودتان است.' });
    const targeted = !!(email || phone);
    const recent = db.prepare(`SELECT COUNT(*) AS n FROM party_link_invites WHERE sender_account_id=? AND created_at > ?`)
      .get(req.user.id, nowSql(-86400000)).n;
    if (recent >= INVITES_PER_DAY) return res.status(429).json({ error: 'too_many_invites', message: 'تعداد درخواست‌های اتصال امروز زیاد شده؛ فردا دوباره امتحان کنید.' });
    let base = '';
    if (!targeted) {
      base = publicBaseUrl(req);
      if (!base) return res.status(503).json({ error: 'public_base_url_required', message: 'آدرس عمومی سرور تنظیم نشده است.' });
    }
    const pending = targeted ? pendingStatementFrom(req.body) : { value: null };
    if (pending.error) return res.status(pending.status).json({ error: pending.error });
    const token = crypto.randomBytes(24).toString('base64url');
    const at = nowSql();
    const expiresAt = nowSql((targeted ? EMAIL_INVITE_TTL_HOURS : INVITE_TTL_HOURS) * 3600000);
    const senderName = cleanText(req.body?.sender_name, 80);
    if (targeted) {
      // درخواست هدف‌دارِ قبلیِ همین طرف حساب که هنوز پذیرفته نشده کنار می‌رود.
      db.prepare(`UPDATE party_link_invites SET expires_at=? WHERE sender_account_id=? AND sender_workspace_id=? AND party_kind=? AND party_id=?
        AND (target_email IS NOT NULL OR target_phone IS NOT NULL) AND used_at IS NULL AND declined_at IS NULL AND expires_at > ?`).run(at, req.user.id, ws, partyKind, partyId, at);
    }
    db.prepare(`INSERT INTO party_link_invites
      (token_hash, sender_account_id, sender_workspace_id, party_kind, party_id, party_name, sender_name, created_at, expires_at, target_email, target_phone, pending_statement)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      hashToken(token), req.user.id, ws, partyKind, partyId,
      cleanText(req.body?.party_name, 120), senderName, at, expiresAt, email || null, phone || null, pending.value
    );
    if (targeted) {
      const target = email
        ? db.prepare('SELECT id FROM accounts WHERE lower(email)=? AND is_active=1 AND deleted_at IS NULL').get(email)
        : db.prepare('SELECT id FROM accounts WHERE phone=? AND phone_verified_at IS NOT NULL AND is_active=1 AND deleted_at IS NULL').get(phone);
      if (target && target.id !== req.user.id) {
        notify(target.id, 'default', `درخواست اتصال صورتحساب از ${senderName || 'یک کسب‌وکار'}`, 'برای دیدن و پذیرفتن، تیم‌پالس را باز کنید.', 'reminder');
      }
      // عمداً نمی‌گوییم حسابی با این ایمیل/شماره هست یا نه.
      return res.json({ ok: true, by_email: !!email, by_phone: !!phone, email: email || undefined, phone: phone || undefined, expires_at: expiresAt, with_statement: !!pending.value });
    }
    res.json({ token, url: `${base}/app.html?party_link=${token}`, expires_at: expiresAt, ttl_hours: INVITE_TTL_HOURS });
  });

  function findInvite(token) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(String(token || ''))) return null;
    return db.prepare('SELECT * FROM party_link_invites WHERE token_hash=?').get(hashToken(token)) || null;
  }

  function inviteProblem(inv, me) {
    if (!inv) return { status: 404, error: 'invite_not_found', message: 'لینک اتصال معتبر نیست.' };
    // درخواست ایمیلی فقط برای صاحب همان ایمیل است.
    if (inv.target_email && inv.target_email !== myEmail(me)) return { status: 404, error: 'invite_not_found', message: 'درخواست اتصال پیدا نشد.' };
    if (inv.target_phone && inv.target_phone !== myVerifiedPhone(me)) return { status: 404, error: 'invite_not_found', message: 'درخواست اتصال پیدا نشد.' };
    if (inv.used_at) return { status: 410, error: 'invite_used', message: 'این لینک قبلاً استفاده شده است.' };
    if (inv.declined_at) return { status: 410, error: 'invite_declined', message: 'این درخواست رد شده است.' };
    if (inv.expires_at <= nowSql()) return { status: 410, error: 'invite_expired', message: 'مهلت این لینک تمام شده؛ از فرستنده لینک تازه بخواهید.' };
    if (inv.sender_account_id === me) return { status: 400, error: 'self_link', message: 'این لینک را خودتان ساخته‌اید؛ باید طرف حساب با حساب خودش آن را باز کند.' };
    if (!accountActive(inv.sender_account_id)) return { status: 410, error: 'sender_inactive', message: 'حساب فرستنده فعال نیست.' };
    return null;
  }

  function acceptInvite(req, res, inv) {
    const ws = workspaceOf(req, res, req.body?.workspace);
    if (!ws) return;
    const problem = inviteProblem(inv, req.user.id);
    if (problem) return res.status(problem.status).json(problem);
    const me = db.prepare('SELECT name FROM accounts WHERE id=?').get(req.user.id);
    const id = newId();
    const at = nowSql();
    let statementVersion = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      const claimed = db.prepare(`UPDATE party_link_invites SET used_at=?, used_by_account_id=?
        WHERE token_hash=? AND used_at IS NULL AND declined_at IS NULL`).run(at, req.user.id, inv.token_hash);
      if (!claimed.changes) { db.exec('ROLLBACK'); return res.status(410).json({ error: 'invite_used', message: 'این لینک قبلاً استفاده شده است.' }); }
      // هر طرف حساب فقط یک اتصال فعال دارد؛ اتصال قبلی جایگزین می‌شود.
      db.prepare(`UPDATE party_links SET status='revoked', revoked_at=?, revoked_by='replaced'
        WHERE sender_account_id=? AND sender_workspace_id=? AND party_kind=? AND party_id=? AND status='active'`)
        .run(at, inv.sender_account_id, inv.sender_workspace_id, inv.party_kind, inv.party_id);
      db.prepare(`INSERT INTO party_links (id, sender_account_id, sender_workspace_id, party_kind, party_id, party_name, sender_name,
        receiver_account_id, receiver_workspace_id, receiver_name, status, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,'active',?)`).run(
        id, inv.sender_account_id, inv.sender_workspace_id, inv.party_kind, inv.party_id, inv.party_name, inv.sender_name,
        req.user.id, ws, cleanText(me?.name, 80), at
      );
      if (inv.pending_statement) {
        let st = null;
        try { st = JSON.parse(inv.pending_statement); } catch (_) { st = null; }
        if (st && st.html) {
          const statementId = newId();
          db.prepare(`INSERT INTO party_statements (id, link_id, version, title, period_label, balance, html, created_at)
            VALUES (?,?,?,?,?,?,?,?)`).run(statementId, id, 1, st.title || '', st.period_label || '', st.balance ?? null, st.html, at);
          statementVersion = 1;
          if (isSupplierKind(inv.party_kind)) {
            const link = db.prepare('SELECT * FROM party_links WHERE id=?').get(id);
            syncSenderPayments(link, statementId, Array.isArray(st.payments) ? st.payments : [], st.payments_complete === true, at);
          }
        }
        db.prepare('UPDATE party_link_invites SET pending_statement=NULL WHERE token_hash=?').run(inv.token_hash);
      }
      db.exec('COMMIT');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch (_) {}
      throw err;
    }
    const row = db.prepare('SELECT * FROM party_links WHERE id=?').get(id);
    if (inv.target_email || inv.target_phone) {
      notify(inv.sender_account_id, inv.sender_workspace_id, `${cleanText(me?.name, 80) || inv.party_name || 'طرف حساب'} اتصال صورتحساب را پذیرفت`,
        statementVersion ? 'صورتحسابی که فرستاده بودید حالا برایش نمایش داده می‌شود.' : 'حالا می‌توانید صورتحساب بفرستید.', 'reminder');
    }
    res.json({ ok: true, link: linkView(row, req.user.id), statement_delivered: statementVersion > 0 });
  }

  // درخواست‌های ایمیلیِ رسیده به این حساب (قبل از '/invites/:token' تا با آن اشتباه نشود).
  router.get('/invites/incoming', requireAuth, (req, res) => {
    const email = myEmail(req.user.id);
    const phone = myVerifiedPhone(req.user.id);
    if (!email && !phone) return res.json({ invites: [] });
    const rows = db.prepare(`SELECT i.* FROM party_link_invites i JOIN accounts a ON a.id=i.sender_account_id
      WHERE ((i.target_email IS NOT NULL AND i.target_email=?) OR (i.target_phone IS NOT NULL AND i.target_phone=?))
        AND i.used_at IS NULL AND i.declined_at IS NULL AND i.expires_at > ?
        AND i.sender_account_id<>? AND a.is_active=1 AND a.deleted_at IS NULL
      ORDER BY i.created_at DESC LIMIT 50`).all(email || '\u0000', phone || '\u0000', nowSql(), req.user.id);
    res.json({ invites: rows.map(r => ({
      id: r.token_hash, sender_name: r.sender_name, party_name: r.party_name, party_kind: r.party_kind,
      created_at: r.created_at, expires_at: r.expires_at, with_statement: !!r.pending_statement,
    })) });
  });

  function incomingInvite(id) {
    if (!/^[a-f0-9]{64}$/.test(String(id || ''))) return null;
    const inv = db.prepare('SELECT * FROM party_link_invites WHERE token_hash=?').get(String(id));
    return inv && (inv.target_email || inv.target_phone) ? inv : null;
  }

  router.post('/invites/incoming/:id/accept', requireAuth, (req, res) => acceptInvite(req, res, incomingInvite(req.params.id)));

  router.post('/invites/incoming/:id/decline', requireAuth, (req, res) => {
    const inv = incomingInvite(req.params.id);
    const problem = inviteProblem(inv, req.user.id);
    if (problem) return res.status(problem.status).json(problem);
    db.prepare('UPDATE party_link_invites SET declined_at=?, pending_statement=NULL WHERE token_hash=? AND used_at IS NULL').run(nowSql(), inv.token_hash);
    res.json({ ok: true });
  });

  // فرستنده: درخواست‌های ایمیلیِ هنوز پذیرفته‌نشده برای یک طرف حساب.
  router.get('/invites/sent', requireAuth, (req, res) => {
    const ws = workspaceOf(req, res, req.query.workspace);
    if (!ws) return;
    const partyKind = String(req.query.party_kind || '');
    const partyId = validPartyId(req.query.party_id);
    if (!PARTY_KINDS.has(partyKind) || !partyId) return res.status(400).json({ error: 'invalid_party' });
    const rows = db.prepare(`SELECT * FROM party_link_invites WHERE sender_account_id=? AND sender_workspace_id=? AND party_kind=? AND party_id=?
      AND (target_email IS NOT NULL OR target_phone IS NOT NULL) AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 5`)
      .all(req.user.id, ws, partyKind, partyId, nowSql());
    res.json({ invites: rows.map(r => ({
      id: r.token_hash, email: r.target_email || r.target_phone, created_at: r.created_at, expires_at: r.expires_at,
      declined: !!r.declined_at, with_statement: !!r.pending_statement,
    })) });
  });

  // همه‌ی درخواست‌های هدف‌دارِ هنوز پذیرفته‌نشده‌ی این میزکار (برای صفحه‌ی «مشتریان عضو تیم‌پالس»).
  router.get('/invites/sent-all', requireAuth, (req, res) => {
    const ws = workspaceOf(req, res, req.query.workspace);
    if (!ws) return;
    const rows = db.prepare(`SELECT * FROM party_link_invites WHERE sender_account_id=? AND sender_workspace_id=?
      AND (target_email IS NOT NULL OR target_phone IS NOT NULL) AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1000`)
      .all(req.user.id, ws, nowSql());
    res.json({ invites: rows.map(r => ({
      id: r.token_hash, party_kind: r.party_kind, party_id: r.party_id, target: r.target_email || r.target_phone,
      declined: !!r.declined_at, created_at: r.created_at,
    })) });
  });

  // «کدام مشتری‌های من عضو تیم‌پالس‌اند؟» فقط شماره‌ی تأییدشده و ایمیل تأییدشده (گوگل) تطبیق داده می‌شود،
  // فقط حساب‌هایی که «مرا پیدا نکنند» را نزده‌اند، و چیزی جز «عضو است» (بدون نام یا شناسه‌ی حساب) برنمی‌گردد.
  // سقف: ۵۰۰ در هر درخواست، ۲۰۰۰ در روز برای هر حساب (جلوی جمع‌آوری شماره‌ها).
  router.post('/discover', requireAuth, (req, res) => {
    const ws = workspaceOf(req, res, req.body?.workspace);
    if (!ws) return;
    const contacts = Array.isArray(req.body?.contacts) ? req.body.contacts : [];
    if (contacts.length > DISCOVER_PER_REQUEST) return res.status(413).json({ error: 'too_many_contacts' });
    const used = db.prepare('SELECT COALESCE(SUM(lookups),0) AS n FROM party_discover_log WHERE account_id=? AND created_at > ?')
      .get(req.user.id, nowSql(-86400000)).n;
    if (used + contacts.length > DISCOVER_PER_DAY) return res.status(429).json({ error: 'discover_limit', message: 'سقف بررسی امروز پر شده؛ فردا دوباره امتحان کنید.' });
    db.prepare('INSERT INTO party_discover_log (account_id, created_at, lookups) VALUES (?,?,?)').run(req.user.id, nowSql(), contacts.length);
    const byPhone = db.prepare(`SELECT id FROM accounts WHERE phone=? AND phone_verified_at IS NOT NULL
      AND COALESCE(discoverable,1)=1 AND is_active=1 AND deleted_at IS NULL AND id<>? LIMIT 1`);
    // ایمیل تأییدشده: ایمیل ورودی که تأیید شده، یا ایمیل حساب گوگلِ وصل‌شده.
    const byEmail = db.prepare(`SELECT id FROM accounts WHERE ((lower(trim(email))=? AND email_verified_at IS NOT NULL) OR (google_sub IS NOT NULL AND lower(google_email)=?))
      AND COALESCE(discoverable,1)=1 AND is_active=1 AND deleted_at IS NULL AND id<>? LIMIT 1`);
    const matches = [];
    for (const c of contacts) {
      const key = cleanText(c?.key, 80);
      if (!key) continue;
      const phone = normalizeIranMobile(c?.phone);
      if (phone && byPhone.get(phone, req.user.id)) { matches.push({ key, by: 'phone', phone }); continue; }
      const email = String(c?.email || '').trim().toLowerCase();
      if (email && EMAIL_RE.test(email) && byEmail.get(email, email, req.user.id)) matches.push({ key, by: 'email', email });
    }
    res.json({ matches, checked: contacts.length });
  });

  router.post('/invites/sent/:id/cancel', requireAuth, (req, res) => {
    const inv = incomingInvite(req.params.id);
    if (!inv || inv.sender_account_id !== req.user.id) return res.status(404).json({ error: 'invite_not_found' });
    db.prepare('UPDATE party_link_invites SET expires_at=?, pending_statement=NULL WHERE token_hash=? AND used_at IS NULL').run(nowSql(), inv.token_hash);
    res.json({ ok: true });
  });

  router.get('/invites/:token', requireAuth, (req, res) => {
    const inv = findInvite(req.params.token);
    const problem = inviteProblem(inv, req.user.id);
    if (problem) return res.status(problem.status).json(problem);
    res.json({ sender_name: inv.sender_name, party_name: inv.party_name, party_kind: inv.party_kind, expires_at: inv.expires_at });
  });

  router.post('/invites/:token/accept', requireAuth, (req, res) => acceptInvite(req, res, findInvite(req.params.token)));

  // ── اتصال‌ها ──
  router.get('/links', requireAuth, (req, res) => {
    const ws = workspaceOf(req, res, req.query.workspace);
    if (!ws) return;
    const rows = db.prepare(`SELECT * FROM party_links
      WHERE status='active' AND ((sender_account_id=? AND sender_workspace_id=?) OR (receiver_account_id=? AND receiver_workspace_id=?))
      ORDER BY created_at DESC`).all(req.user.id, ws, req.user.id, ws);
    res.json({ links: rows.map(r => linkView(r, req.user.id)) });
  });

  function linkForMember(id, me) {
    const row = db.prepare('SELECT * FROM party_links WHERE id=?').get(String(id || ''));
    if (!row || (row.sender_account_id !== me && row.receiver_account_id !== me)) return null;
    return row;
  }

  router.post('/links/:id/revoke', requireAuth, (req, res) => {
    const row = linkForMember(req.params.id, req.user.id);
    if (!row) return res.status(404).json({ error: 'link_not_found' });
    if (row.status === 'active') {
      db.prepare(`UPDATE party_links SET status='revoked', revoked_at=?, revoked_by=? WHERE id=?`)
        .run(nowSql(), row.sender_account_id === req.user.id ? 'sender' : 'receiver', row.id);
    }
    res.json({ ok: true });
  });

  // ── صورتحساب‌ها ──
  router.post('/statements', requireAuth, (req, res) => {
    const ws = workspaceOf(req, res, req.body?.workspace);
    if (!ws) return;
    const link = db.prepare(`SELECT * FROM party_links WHERE id=? AND sender_account_id=? AND sender_workspace_id=? AND status='active'`)
      .get(String(req.body?.link_id || ''), req.user.id, ws);
    if (!link) return res.status(404).json({ error: 'link_not_found', message: 'اتصال فعالی با این طرف حساب پیدا نشد.' });
    if (!accountActive(link.receiver_account_id)) return res.status(410).json({ error: 'receiver_inactive', message: 'حساب طرف مقابل فعال نیست.' });
    const html = req.body?.html;
    if (!html || typeof html !== 'string') return res.status(400).json({ error: 'html_required' });
    if (html.length > STATEMENT_MAX_HTML) return res.status(413).json({ error: 'html_too_large' });
    const recent = db.prepare(`SELECT COUNT(*) AS n FROM party_statements s JOIN party_links l ON l.id=s.link_id
      WHERE l.sender_account_id=? AND s.created_at > ?`).get(req.user.id, nowSql(-86400000)).n;
    if (recent >= STATEMENTS_PER_DAY) return res.status(429).json({ error: 'too_many_statements' });
    const version = db.prepare('SELECT COUNT(*) AS n FROM party_statements WHERE link_id=?').get(link.id).n + 1;
    const balance = Number.isFinite(Number(req.body?.balance)) ? Math.round(Number(req.body.balance)) : null;
    const id = newId();
    const payments = isSupplierKind(link.party_kind) && Array.isArray(req.body?.payments) ? req.body.payments : [];
    if (payments.length > MAX_STATEMENT_PAYMENTS) return res.status(413).json({ error: 'too_many_payments' });
    const at = nowSql();
    let newClaims = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`INSERT INTO party_statements (id, link_id, version, title, period_label, balance, html, created_at)
        VALUES (?,?,?,?,?,?,?,?)`).run(
        id, link.id, version, cleanText(req.body?.title, 120), cleanText(req.body?.period_label, 120), balance,
        stripActiveContent(html), at
      );
      if (isSupplierKind(link.party_kind)) newClaims = syncSenderPayments(link, id, payments, req.body?.payments_complete === true, at);
      db.exec('COMMIT');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch (_) {}
      throw err;
    }
    notify(link.receiver_account_id, link.receiver_workspace_id,
      isSupplierKind(link.party_kind)
        ? `صورتحساب خرید از مشتری شما، ${link.sender_name || 'یک کسب‌وکار'}`
        : `صورتحساب تازه از ${link.sender_name || 'یک کسب‌وکار'}`,
      'برای دیدن، تیم‌پالس را باز کنید.', 'reminder');
    res.json({ ok: true, id, version, new_payments: newClaims });
  });

  // پرداخت‌های خریدار به تأمین‌کننده (همراه صورتحساب تأمین‌کننده) → درخواست تأیید نزد گیرنده.
  // تازه: درج؛ هنوز بررسی‌نشده: به‌روزرسانی مبلغ/تاریخ؛ بررسی‌شده: دست نمی‌خورد.
  // اگر صورتحساب «همه تراکنش‌ها» باشد، پرداخت منتظری که دیگر در حساب خریدار نیست لغو می‌شود.
  function syncSenderPayments(link, statementId, payments, complete, at) {
    const seen = new Set();
    let inserted = 0;
    const find = db.prepare(`SELECT id, status FROM party_payment_claims WHERE link_id=? AND direction='to_receiver' AND source_ref=?`);
    for (const p of payments) {
      const ref = cleanText(p?.ref, 64);
      const amount = Math.round(Number(p?.amount));
      if (!ref || seen.has(ref) || !Number.isFinite(amount) || amount <= 0 || amount > 1e13) continue;
      seen.add(ref);
      const paidDate = /^\d{4}\/\d{1,2}\/\d{1,2}$/.test(String(p?.paid_date || '')) ? String(p.paid_date) : '';
      const currency = cleanText(p?.currency, 20) || 'تومان';
      const method = cleanText(p?.method, 60);
      const row = find.get(link.id, ref);
      if (!row) {
        db.prepare(`INSERT INTO party_payment_claims (id, link_id, statement_id, amount, currency, paid_date, method, tracking, note, status, created_at, direction, source_ref)
          VALUES (?,?,?,?,?,?,?,'','','pending',?,'to_receiver',?)`).run(newId(), link.id, statementId, amount, currency, paidDate, method, at, ref);
        inserted++;
      } else if (row.status === 'pending' || row.status === 'cancelled') {
        db.prepare(`UPDATE party_payment_claims SET statement_id=?, amount=?, currency=?, paid_date=?, method=?, status='pending', decided_at=NULL WHERE id=?`)
          .run(statementId, amount, currency, paidDate, method, row.id);
      }
    }
    if (complete) {
      const pending = db.prepare(`SELECT id, source_ref FROM party_payment_claims WHERE link_id=? AND direction='to_receiver' AND status='pending'`).all(link.id);
      const cancel = db.prepare(`UPDATE party_payment_claims SET status='cancelled', decided_at=? WHERE id=? AND status='pending'`);
      pending.filter(r => !seen.has(r.source_ref)).forEach(r => cancel.run(at, r.id));
    }
    return inserted;
  }

  function statementList(rows) {
    return rows.map(r => ({
      id: r.id, link_id: r.link_id, version: r.version, title: r.title, period_label: r.period_label,
      balance: r.balance, created_at: r.created_at, seen_at: r.seen_at || null,
      sender_name: r.sender_name, party_name: r.party_name, party_kind: r.party_kind,
      response_status: r.response_status || null, response_note: r.response_note || '', responded_at: r.responded_at || null,
    }));
  }

  router.get('/statements/received', requireAuth, (req, res) => {
    const ws = workspaceOf(req, res, req.query.workspace);
    if (!ws) return;
    const rows = db.prepare(`SELECT s.*, l.sender_name, l.party_name, l.party_kind FROM party_statements s
      JOIN party_links l ON l.id=s.link_id
      JOIN accounts a ON a.id=l.sender_account_id
      WHERE l.receiver_account_id=? AND l.receiver_workspace_id=? AND l.status='active'
        AND s.withdrawn_at IS NULL AND a.deleted_at IS NULL
      ORDER BY s.created_at DESC LIMIT 200`).all(req.user.id, ws);
    res.json({ statements: statementList(rows), unseen: rows.filter(r => !r.seen_at).length });
  });

  router.get('/statements/sent', requireAuth, (req, res) => {
    const ws = workspaceOf(req, res, req.query.workspace);
    if (!ws) return;
    const linkId = String(req.query.link_id || '');
    const rows = db.prepare(`SELECT s.*, l.sender_name, l.party_name, l.party_kind FROM party_statements s
      JOIN party_links l ON l.id=s.link_id
      WHERE l.sender_account_id=? AND l.sender_workspace_id=? AND (?='' OR l.id=?) AND s.withdrawn_at IS NULL
      ORDER BY s.created_at DESC LIMIT 100`).all(req.user.id, ws, linkId, linkId);
    res.json({ statements: statementList(rows) });
  });

  router.get('/statements/:id', requireAuth, (req, res) => {
    const row = db.prepare(`SELECT s.*, l.sender_account_id, l.receiver_account_id, l.status AS link_status, l.sender_name, l.party_name, l.party_kind
      FROM party_statements s JOIN party_links l ON l.id=s.link_id WHERE s.id=?`).get(String(req.params.id || ''));
    const me = req.user.id;
    const isSender = row && row.sender_account_id === me;
    const isReceiver = row && row.receiver_account_id === me && row.link_status === 'active' && accountActive(row.sender_account_id);
    if (!row || row.withdrawn_at || (!isSender && !isReceiver)) return res.status(404).json({ error: 'statement_not_found' });
    let seenAt = row.seen_at;
    if (isReceiver && !seenAt) {
      seenAt = nowSql();
      db.prepare('UPDATE party_statements SET seen_at=? WHERE id=? AND seen_at IS NULL').run(seenAt, row.id);
    }
    res.json({
      id: row.id, version: row.version, title: row.title, period_label: row.period_label, balance: row.balance,
      created_at: row.created_at, seen_at: seenAt || null, sender_name: row.sender_name, party_name: row.party_name,
      link_id: row.link_id, party_kind: row.party_kind, role: isSender ? 'sender' : 'receiver',
      response_status: row.response_status || null, response_note: row.response_note || '', responded_at: row.responded_at || null,
      html: row.html,
    });
  });

  router.post('/statements/:id/withdraw', requireAuth, (req, res) => {
    const row = db.prepare(`SELECT s.id FROM party_statements s JOIN party_links l ON l.id=s.link_id
      WHERE s.id=? AND l.sender_account_id=?`).get(String(req.params.id || ''), req.user.id);
    if (!row) return res.status(404).json({ error: 'statement_not_found' });
    db.prepare('UPDATE party_statements SET withdrawn_at=? WHERE id=? AND withdrawn_at IS NULL').run(nowSql(), row.id);
    res.json({ ok: true });
  });

  // ── پاسخ گیرنده به صورتحساب (قدم ۲) ──
  function receiverStatement(id, me) {
    const row = db.prepare(`SELECT s.*, l.receiver_account_id, l.sender_account_id, l.status AS link_status
      FROM party_statements s JOIN party_links l ON l.id=s.link_id WHERE s.id=?`).get(String(id || ''));
    if (!row || row.withdrawn_at || row.receiver_account_id !== me || row.link_status !== 'active' || !accountActive(row.sender_account_id)) return null;
    return row;
  }

  router.post('/statements/:id/respond', requireAuth, (req, res) => {
    const row = receiverStatement(req.params.id, req.user.id);
    if (!row) return res.status(404).json({ error: 'statement_not_found' });
    const status = String(req.body?.status || '');
    if (!['confirmed', 'disputed', ''].includes(status)) return res.status(400).json({ error: 'invalid_status' });
    const note = cleanText(req.body?.note, 1000);
    if (status === 'disputed' && !note) return res.status(400).json({ error: 'note_required', message: 'لطفاً بنویسید کدام ردیف یا مبلغ درست نیست.' });
    db.prepare('UPDATE party_statements SET response_status=?, response_note=?, responded_at=? WHERE id=?')
      .run(status || null, status ? note : '', status ? nowSql() : null, row.id);
    if (status) {
      const l = db.prepare('SELECT sender_account_id, sender_workspace_id, receiver_name, party_name, party_kind FROM party_links WHERE id=?').get(row.link_id);
      const who = (l && (l.party_name || l.receiver_name)) || (l && isSupplierKind(l.party_kind) ? 'تأمین‌کننده' : 'مشتری');
      if (l) notify(l.sender_account_id, l.sender_workspace_id,
        status === 'confirmed' ? `${who} صورتحساب را تأیید کرد` : `اعتراض ${who} به صورتحساب`,
        status === 'confirmed' ? `نسخه ${row.version}` : note.slice(0, 120), 'financial-reminder');
    }
    res.json({ ok: true });
  });

  // ── «پرداخت کردم» (قدم ۲) ──
  function claimView(r, me) {
    const asSender = r.sender_account_id === me;
    return {
      id: r.id, link_id: r.link_id, statement_id: r.statement_id || null,
      amount: r.amount, currency: r.currency, paid_date: r.paid_date, method: r.method, tracking: r.tracking, note: r.note,
      status: r.status, created_at: r.created_at, decided_at: r.decided_at || null, decision_note: r.decision_note || '',
      direction: r.direction || 'to_sender',
      sender_name: r.sender_name, party_name: r.party_name,
      party_kind: asSender ? r.party_kind : undefined, party_id: asSender ? r.party_id : undefined,
      receiver_name: asSender ? r.receiver_name : undefined,
      role: asSender ? 'sender' : 'receiver',
    };
  }

  router.post('/claims', requireAuth, (req, res) => {
    const ws = workspaceOf(req, res, req.body?.workspace);
    if (!ws) return;
    const link = db.prepare(`SELECT * FROM party_links WHERE id=? AND receiver_account_id=? AND receiver_workspace_id=? AND status='active'`)
      .get(String(req.body?.link_id || ''), req.user.id, ws);
    if (!link || !accountActive(link.sender_account_id)) return res.status(404).json({ error: 'link_not_found', message: 'اتصال فعالی پیدا نشد.' });
    if (isSupplierKind(link.party_kind)) return res.status(400).json({ error: 'claims_not_supported', message: 'در صورتحساب خرید مشتری، پرداخت را خود مشتری ثبت می‌کند.' });
    const amount = Math.round(Number(req.body?.amount));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e13) return res.status(400).json({ error: 'invalid_amount', message: 'مبلغ را درست وارد کنید.' });
    let statementId = null;
    if (req.body?.statement_id) {
      const st = db.prepare('SELECT id FROM party_statements WHERE id=? AND link_id=? AND withdrawn_at IS NULL').get(String(req.body.statement_id), link.id);
      if (!st) return res.status(404).json({ error: 'statement_not_found' });
      statementId = st.id;
    }
    const recent = db.prepare(`SELECT COUNT(*) AS n FROM party_payment_claims c JOIN party_links l ON l.id=c.link_id
      WHERE l.receiver_account_id=? AND c.created_at > ?`).get(req.user.id, nowSql(-86400000)).n;
    if (recent >= 50) return res.status(429).json({ error: 'too_many_claims' });
    const paidDate = /^\d{4}\/\d{1,2}\/\d{1,2}$/.test(String(req.body?.paid_date || '')) ? String(req.body.paid_date) : '';
    const id = newId();
    db.prepare(`INSERT INTO party_payment_claims (id, link_id, statement_id, amount, currency, paid_date, method, tracking, note, status, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,'pending',?)`).run(
      id, link.id, statementId, amount, 'تومان', paidDate,
      cleanText(req.body?.method, 60), cleanText(req.body?.tracking, 60), cleanText(req.body?.note, 500), nowSql()
    );
    notify(link.sender_account_id, link.sender_workspace_id, `${link.party_name || link.receiver_name || 'مشتری'} اعلام پرداخت کرد`,
      `${faMoney(amount)} تومان — منتظر تأیید شما`, 'financial-reminder');
    res.json({ ok: true, id });
  });

  router.get('/claims', requireAuth, (req, res) => {
    const ws = workspaceOf(req, res, req.query.workspace);
    if (!ws) return;
    const role = req.query.role === 'receiver' ? 'receiver' : 'sender';
    const linkId = String(req.query.link_id || '');
    const status = ['pending', 'confirmed', 'rejected', 'cancelled'].includes(String(req.query.status)) ? String(req.query.status) : '';
    // پیش‌فرض جهت قدیمی، تا فهرست‌های «پرداخت کردم» و «ثبت در هزینه‌ها» با دریافت‌های تأمین‌کننده قاطی نشوند.
    const direction = CLAIM_DIRECTIONS.has(String(req.query.direction)) ? String(req.query.direction) : 'to_sender';
    const where = role === 'sender'
      ? 'l.sender_account_id=? AND l.sender_workspace_id=?'
      : 'l.receiver_account_id=? AND l.receiver_workspace_id=?';
    const rows = db.prepare(`SELECT c.*, l.sender_account_id, l.sender_name, l.party_name, l.party_kind, l.party_id, l.receiver_name
      FROM party_payment_claims c JOIN party_links l ON l.id=c.link_id
      WHERE ${where} AND l.status='active' AND c.direction=? AND (?='' OR l.id=?) AND (?='' OR c.status=?)
      ORDER BY c.created_at DESC LIMIT 200`).all(req.user.id, ws, direction, linkId, linkId, status, status);
    res.json({ claims: rows.map(r => claimView(r, req.user.id)), pending: rows.filter(r => r.status === 'pending').length });
  });

  router.post('/claims/:id/decide', requireAuth, (req, res) => {
    const decision = String(req.body?.decision || '');
    if (!['confirmed', 'rejected'].includes(decision)) return res.status(400).json({ error: 'invalid_decision' });
    // تصمیم با کسی است که پول را گرفته: to_sender → فرستنده، to_receiver → گیرنده.
    const row = db.prepare(`SELECT c.id, c.amount, c.direction, l.sender_account_id, l.sender_workspace_id, l.receiver_account_id, l.receiver_workspace_id,
        l.sender_name, l.receiver_name, l.party_name
      FROM party_payment_claims c JOIN party_links l ON l.id=c.link_id
      WHERE c.id=? AND l.status='active'
        AND ((c.direction='to_receiver' AND l.receiver_account_id=?) OR (c.direction<>'to_receiver' AND l.sender_account_id=?))`)
      .get(String(req.params.id || ''), req.user.id, req.user.id);
    if (!row) return res.status(404).json({ error: 'claim_not_found' });
    if (row.direction === 'to_receiver' && !accountActive(row.sender_account_id)) return res.status(404).json({ error: 'claim_not_found' });
    // فقط یک بار: اگر دستگاه دیگری زودتر تصمیم گرفته باشد، دوباره ثبت نمی‌شود.
    const r = db.prepare(`UPDATE party_payment_claims SET status=?, decided_at=?, decision_note=? WHERE id=? AND status='pending'`)
      .run(decision, nowSql(), cleanText(req.body?.note, 500), row.id);
    if (!r.changes) return res.status(409).json({ error: 'already_decided', message: 'این پرداخت قبلاً بررسی شده است.' });
    if (row.direction === 'to_receiver') {
      notify(row.sender_account_id, row.sender_workspace_id,
        decision === 'confirmed' ? `پرداخت شما تأیید شد` : `پرداخت شما رد شد`,
        `${faMoney(row.amount)} تومان — ${row.party_name || row.receiver_name || 'تأمین‌کننده'}`, 'financial-reminder');
    } else {
      notify(row.receiver_account_id, row.receiver_workspace_id,
        decision === 'confirmed' ? `پرداخت شما تأیید شد` : `پرداخت شما رد شد`,
        `${faMoney(row.amount)} تومان — ${row.sender_name || 'فرستنده'}`, 'financial-reminder');
    }
    res.json({ ok: true });
  });

  router.post('/claims/:id/cancel', requireAuth, (req, res) => {
    // لغو با پرداخت‌کننده است: to_sender → گیرنده، to_receiver → فرستنده.
    const row = db.prepare(`SELECT c.id FROM party_payment_claims c JOIN party_links l ON l.id=c.link_id
      WHERE c.id=? AND ((c.direction='to_receiver' AND l.sender_account_id=?) OR (c.direction<>'to_receiver' AND l.receiver_account_id=?))`)
      .get(String(req.params.id || ''), req.user.id, req.user.id);
    if (!row) return res.status(404).json({ error: 'claim_not_found' });
    const r = db.prepare(`UPDATE party_payment_claims SET status='cancelled', decided_at=? WHERE id=? AND status='pending'`).run(nowSql(), row.id);
    if (!r.changes) return res.status(409).json({ error: 'already_decided', message: 'این پرداخت قبلاً بررسی شده است.' });
    res.json({ ok: true });
  });

  return router;
}

module.exports = {
  createPartyLinksRouter,
  ensurePartyLinksSchema,
  deletePartyLinksForAccount,
  stripActiveContent,
  _internals: { hashToken, normalizeWorkspaceId, INVITE_TTL_HOURS },
};
