const router = require('express').Router();
const db = require('../config/database');
const auth = require('../middleware/auth');
const { randomUUID } = require('crypto');
const bcrypt = require('bcryptjs');
const webpush = require('web-push');
const { logger } = require('../utils/logger');
const { isProtectedAccount, withProtectedFlag } = require('../utils/protectedAdmin');
const {
  ensureAccountTrashSchema,
  isAccountTrashed,
  trashAccount,
  restoreAccount,
  listTrashedAccounts,
  hardDeleteAccount,
} = require('../utils/accountTrash');
const { ensureTokenRevocationSchema, bumpTokenVersion } = require('../utils/tokenRevocation');
const { ensureVersionSnapshotSchema, saveVersionSnapshot } = require('../utils/versionSnapshots');
const { collectStorageReport } = require('../utils/storageReport');
const { deleteStoredFiles } = require('../utils/fileStore');
const { createStorageDriver } = require('../utils/storage');
const {
  ensureDocumentStoreSchema,
  loadWorkspaceDocument,
  serializeWorkspaceDocument,
  writeWorkspaceDocument,
  deleteWorkspaceDocumentsForAccount,
} = require('../utils/documentStore');
const { recordFinanceRestore } = require('../utils/financeAudit');
const { configureWebPush } = require('../utils/vapid');
const { isValidBaleBotToken, maskSecret } = require('../utils/balePayCore');
const { encryptSecret, decryptSecret, canEncryptSecrets } = require('../utils/secretBox');
ensureTokenRevocationSchema(db);
ensureVersionSnapshotSchema(db);
ensureDocumentStoreSchema(db);
ensureAccountTrashSchema(db);
const vapidReady = configureWebPush(webpush, process.env, logger);

const ALLOWED_ACCOUNT_ROLES = new Set(['admin', 'owner', 'user']);

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  next();
}

function parseAccountRole(value) {
  const role = String(value || '').trim();
  return ALLOWED_ACCOUNT_ROLES.has(role) ? role : null;
}

function ensureWalletTables() {
  db.prepare(`
    CREATE TABLE IF NOT EXISTS user_wallets (
      account_id TEXT PRIMARY KEY,
      balance REAL DEFAULT 0,
      daily_cost REAL DEFAULT 1000,
      gift_given INTEGER DEFAULT 0,
      last_charge_check INTEGER,
      created_at INTEGER DEFAULT (strftime('%s','now')),
      updated_at INTEGER DEFAULT (strftime('%s','now')),
      FOREIGN KEY (account_id) REFERENCES accounts(id)
    )
  `).run();
  db.prepare(`
    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      type TEXT NOT NULL,
      amount REAL NOT NULL,
      description TEXT,
      created_at INTEGER DEFAULT (strftime('%s','now')),
      FOREIGN KEY (account_id) REFERENCES accounts(id)
    )
  `).run();
  db.prepare(`
    CREATE TABLE IF NOT EXISTS wallet_charge_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      amount REAL NOT NULL,
      receipt_text TEXT,
      status TEXT DEFAULT 'pending',
      created_at INTEGER DEFAULT (strftime('%s','now')),
      updated_at INTEGER DEFAULT (strftime('%s','now')),
      FOREIGN KEY (account_id) REFERENCES accounts(id)
    )
  `).run();
}

function ensureAdminAccountColumns() {
  const cols = db.prepare('PRAGMA table_info(accounts)').all().map(c => c.name);
  if (!cols.includes('subscription_until')) {
    db.prepare('ALTER TABLE accounts ADD COLUMN subscription_until TEXT').run();
  }
}

// ── ذخیره تنظیمات ادمین در جدول user_data با کلید ویژه ────────
function getAdminSettings() {
  try {
    const row = db.prepare("SELECT data FROM user_data WHERE account_id='__admin_settings__'").get();
    const parsed = row ? JSON.parse(row.data) : { card_number: '', daily_cost: 1000, tutorial_video_url: '' };
    return {
      ...parsed,
      bale_bot_token: decryptSecret(parsed.bale_bot_token),
      bale_provider_token: decryptSecret(parsed.bale_provider_token),
    };
  } catch(e) { return { card_number: '', daily_cost: 1000, tutorial_video_url: '' }; }
}

function saveAdminSettings(settings) {
  const toStore = { ...settings };
  if (canEncryptSecrets()) {
    if (toStore.bale_bot_token) toStore.bale_bot_token = encryptSecret(toStore.bale_bot_token);
    if (toStore.bale_provider_token) toStore.bale_provider_token = encryptSecret(toStore.bale_provider_token);
  }
  const existing = db.prepare("SELECT account_id FROM user_data WHERE account_id='__admin_settings__'").get();
  if (existing) {
    db.prepare("UPDATE user_data SET data=?, updated_at=datetime('now') WHERE account_id='__admin_settings__'").run(JSON.stringify(toStore));
  } else {
    // این ردیف حساب واقعی ندارد؛ با کلید خارجی روشن، اولین ذخیره روی پایگاه‌داده تازه همیشه خطا می‌داد.
    db.pragma('foreign_keys = OFF');
    try {
      db.prepare("INSERT INTO user_data (account_id, data, updated_at) VALUES ('__admin_settings__', ?, datetime('now'))").run(JSON.stringify(toStore));
    } finally { db.pragma('foreign_keys = ON'); }
  }
}

function publicAdminSettings(settings) {
  const bot = String(settings?.bale_bot_token || '');
  const provider = String(settings?.bale_provider_token || '');
  return {
    ...settings,
    bale_bot_token: '',
    bale_provider_token: '',
    bale_bot_token_hint: bot ? maskSecret(bot) : '',
    bale_provider_token_hint: provider ? maskSecret(provider) : '',
    bale_bot_token_set: !!bot,
    bale_provider_token_set: !!provider,
  };
}

// نسخه پشتیبان جامع مدیر: اطلاعات احراز هویت (رمز و توکن‌ها) عمداً
// در خروجی قرار نمی‌گیرند، اما داده اصلی برنامه و رکوردهای وابسته هر حساب
// نگهداری می‌شوند تا فایل برای آرشیو و بازیابی فنی کامل باشد.
router.get('/backup/all', auth, adminOnly, (req, res) => {
  try {
    ensureWalletTables();
    ensureAdminAccountColumns();
    const exportedAt = new Date().toISOString();
    const accounts = db.prepare(`
      SELECT id,name,email,business_name,business_type,role,plan,is_active,
             subscription_until,created_at,updated_at
      FROM accounts
      ORDER BY created_at
    `).all();
    const appDataRows = db.prepare(`
      SELECT account_id,updated_at
      FROM user_data
      WHERE account_id <> '__admin_settings__'
    `).all();
    const appDataByAccount = new Map(appDataRows.map(row => {
      const loaded = loadWorkspaceDocument(db, row.account_id);
      return [String(row.account_id), { data: loaded?.data ?? null, updated_at: row.updated_at }];
    }));
    const accountTables = [
      'clients', 'staff', 'payments', 'staff_payments', 'sessions', 'tasks',
      'reminders', 'files', 'user_wallets', 'wallet_transactions',
      'wallet_charge_requests'
    ];
    const existingTables = new Set(
      db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name)
    );
    const records = {};
    for (const table of accountTables) {
      if (existingTables.has(table)) {
        const rows = db.prepare(`SELECT * FROM ${table} ORDER BY account_id`).all();
        records[table] = table === 'staff'
          ? rows.map(({ password, ...safeStaff }) => safeStaff)
          : rows;
      }
    }
    const adminSettings = getAdminSettings();
    const backup = {
      meta: {
        product: 'TeamPulse',
        type: 'all-users-admin-backup',
        version: '1.0.0',
        exported_at: exportedAt,
        exported_by: req.user.id,
        user_count: accounts.length
      },
      users: accounts.map(account => ({
        account,
        app_data: appDataByAccount.get(String(account.id)) || null
      })),
      records,
      admin_settings: publicAdminSettings(adminSettings)
    };
    const stamp = exportedAt.replace(/[:.]/g, '-');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename=TeamPulse-all-users-backup-${stamp}.json`);
    res.send(JSON.stringify(backup, null, 2));
  } catch(e) {
    console.error('Admin all-users backup failed:', e);
    res.status(500).json({ error: e.message });
  }
});

function cleanImportedAppData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const clean = { ...data };
  delete clean._gdrive_token;
  delete clean._gdrive_token_expiry;
  delete clean._gcal_token;
  delete clean._gcal_token_expiry;
  return clean;
}

function saveAdminImportedData(accountId, data, adminId) {
  const existing = loadWorkspaceDocument(db, accountId);
  if (existing) {
    saveVersionSnapshot(db, accountId, serializeWorkspaceDocument(db, accountId), { force: true });
  }
  writeWorkspaceDocument(db, accountId, data, { replaceAll: true });
  recordFinanceRestore(db, accountId, { id: adminId }, 'بازیابی پشتیبان توسط پشتیبانی تیم‌پالس');
}

// بازیابی یک کاربر فقط وقتی پذیرفته می‌شود که شناسه و ایمیل داخل فایل
// دقیقاً با حساب مقصد تطابق داشته باشد؛ بنابراین فایل کاربر A هرگز روی B نمی‌نشیند.
router.post('/backup/users/:id/import', auth, adminOnly, (req, res) => {
  try {
    const targetId = String(req.params.id);
    const backup = req.body?.backup;
    const meta = backup?.meta;
    const data = cleanImportedAppData(backup?.data);
    if (meta?.type !== 'single-user-admin-backup' || !data) {
      return res.status(400).json({ error: 'invalid_single_user_backup' });
    }
    const account = db.prepare('SELECT id,email FROM accounts WHERE id=?').get(targetId);
    if (!account) return res.status(404).json({ error: 'account_not_found' });
    const backupId = String(meta.account_id || '');
    const backupEmail = String(meta.account_email || '').trim().toLowerCase();
    if (backupId !== String(account.id) || !backupEmail || backupEmail !== String(account.email).trim().toLowerCase()) {
      return res.status(409).json({ error: 'backup_account_mismatch' });
    }
    const run = db.transaction(() => saveAdminImportedData(targetId, data, req.user.id));
    run();
    res.json({ success: true, account_id: targetId });
  } catch(e) {
    console.error('Admin single-user backup import failed:', e);
    res.status(500).json({ error: e.message });
  }
});

// ابتدا تمام نگاشت‌ها بررسی می‌شوند و فقط در صورت تطابق کامل شناسه+ایمیل،
// همه داده‌ها در یک تراکنش واحد جایگزین می‌شوند.
router.post('/backup/all/import', auth, adminOnly, (req, res) => {
  try {
    const backup = req.body?.backup;
    if (backup?.meta?.type !== 'all-users-admin-backup' || !Array.isArray(backup.users) || !backup.users.length) {
      return res.status(400).json({ error: 'invalid_all_users_backup' });
    }
    const seen = new Set();
    const imports = [];
    for (const item of backup.users) {
      const backupAccount = item?.account;
      const accountId = String(backupAccount?.id || '');
      const accountEmail = String(backupAccount?.email || '').trim().toLowerCase();
      const rawData = item?.app_data?.data;
      const data = rawData == null ? null : cleanImportedAppData(rawData);
      if (!accountId || !accountEmail || (rawData != null && !data) || seen.has(accountId)) {
        return res.status(400).json({ error: 'invalid_or_duplicate_backup_user', account_id: accountId || null });
      }
      seen.add(accountId);
      const current = db.prepare('SELECT id,email FROM accounts WHERE id=?').get(accountId);
      if (!current) return res.status(409).json({ error: 'backup_account_not_found', account_id: accountId });
      if (String(current.email).trim().toLowerCase() !== accountEmail) {
        return res.status(409).json({ error: 'backup_account_mismatch', account_id: accountId });
      }
      if (data) imports.push({ accountId, data });
    }
    const run = db.transaction(() => {
      for (const item of imports) saveAdminImportedData(item.accountId, item.data, req.user.id);
    });
    run();
    res.json({ success: true, imported_users: imports.length });
  } catch(e) {
    console.error('Admin all-users backup import failed:', e);
    res.status(500).json({ error: e.message });
  }
});

router.get('/storage', auth, adminOnly, (req, res) => {
  try {
    res.json(collectStorageReport(db));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/stats', auth, adminOnly, (req, res) => {
  try {
    ensureWalletTables();
    ensureAdminAccountColumns();
    const users = db.prepare(`SELECT a.id,a.name,a.email,a.role,a.plan,a.is_active,a.created_at,a.updated_at,a.subscription_until,
      (SELECT COUNT(*) FROM clients WHERE account_id=a.id) as client_count,
      (SELECT COALESCE(SUM(amount),0) FROM payments WHERE account_id=a.id AND status='paid') as total_income
      FROM accounts a
      WHERE a.deleted_at IS NULL
      ORDER BY a.created_at DESC`).all();
    const one = (sql) => Number(db.prepare(sql).pluck().get() || 0);
    const monthSeries = (table, valueSql='COUNT(*)', dateColumn='created_at', where='1=1') =>
      db.prepare(`SELECT strftime('%Y-%m',${dateColumn}) label, ${valueSql} value FROM ${table} WHERE ${where} AND ${dateColumn}>=date('now','start of month','-5 months') GROUP BY label ORDER BY label`).all();
    const dashboard = {
      totalUsers: users.length,
      totalUsersPrevious: one("SELECT COUNT(*) FROM accounts WHERE created_at < date('now','start of month')"),
      activeToday: one("SELECT COUNT(*) FROM accounts WHERE is_active=1 AND date(updated_at)=date('now')"),
      activeYesterday: one("SELECT COUNT(*) FROM accounts WHERE is_active=1 AND date(updated_at)=date('now','-1 day')"),
      newThisMonth: one("SELECT COUNT(*) FROM accounts WHERE created_at>=date('now','start of month')"),
      newPreviousMonth: one("SELECT COUNT(*) FROM accounts WHERE created_at>=date('now','start of month','-1 month') AND created_at<date('now','start of month')"),
      inactiveUsers: one("SELECT COUNT(*) FROM accounts WHERE is_active=0"),
      inactivePreviousPeriod: one("SELECT COUNT(*) FROM accounts WHERE is_active=0 AND created_at<date('now','start of month')"),
      paidUsers: one("SELECT COUNT(*) FROM accounts WHERE lower(COALESCE(plan,'free')) NOT IN ('free','رایگان','')"),
      paidPreviousPeriod: one("SELECT COUNT(*) FROM accounts WHERE lower(COALESCE(plan,'free')) NOT IN ('free','رایگان','') AND created_at<date('now','start of month')"),
      monthlyRevenue: one("SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='paid' AND created_at>=date('now','start of month')"),
      previousMonthlyRevenue: one("SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='paid' AND created_at>=date('now','start of month','-1 month') AND created_at<date('now','start of month')"),
      series: {
        registrations: monthSeries('accounts'),
        activity: db.prepare("SELECT date(updated_at) label,COUNT(*) value FROM accounts WHERE is_active=1 AND updated_at>=date('now','-6 days') GROUP BY label ORDER BY label").all(),
        inactive: monthSeries('accounts','COUNT(*)','created_at',"is_active=0"),
        paid: monthSeries('accounts','COUNT(*)','created_at',"lower(COALESCE(plan,'free')) NOT IN ('free','رایگان','')"),
        revenue: monthSeries('payments','COALESCE(SUM(amount),0)','created_at',"status='paid'")
      }
    };
    const settings = getAdminSettings();
    const chargeReqs = db.prepare(`
      SELECT r.id, r.account_id AS user_id, a.email, a.name, r.amount, r.receipt_text, r.status, r.created_at
      FROM wallet_charge_requests r
      LEFT JOIN accounts a ON a.id = r.account_id
      ORDER BY r.created_at DESC
      LIMIT 100
    `).all();
    res.json({
      userCount: users.length,
      users: users.map(u => withProtectedFlag(db, { ...u, wallet: u.total_income })),
      dashboard,
      chargeReqs,
      settings: publicAdminSettings(settings),
      storage: collectStorageReport(db),
    });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

router.post('/users', auth, adminOnly, async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const role = parseAccountRole(req.body.role) === 'admin' ? 'admin' : 'user';
    const plan = ['free','basic','pro','enterprise'].includes(req.body.plan) ? req.body.plan : 'free';
    if (!name || !email || password.length < 6) return res.status(400).json({ error: 'invalid user data' });
    if (db.prepare('SELECT id FROM accounts WHERE lower(email)=?').get(email)) return res.status(409).json({ error: 'email already exists' });
    const id = randomUUID();
    const passwordHash = await bcrypt.hash(password, 10);
    db.prepare("INSERT INTO accounts (id,name,email,password,role,plan,is_active,created_at,updated_at) VALUES (?,?,?,?,?,?,1,datetime('now'),datetime('now'))")
      .run(id, name, email, passwordHash, role, plan);
    res.status(201).json({ success: true, id });
  } catch(e) {
    if (String(e.code || '').startsWith('SQLITE_CONSTRAINT')) {
      return res.status(409).json({ error:'email already exists' });
    }
    res.status(500).json({ error:e.message });
  }
});

router.put('/users/:id/role', auth, adminOnly, (req, res) => {
  try {
    const role = parseAccountRole(req.body.role);
    if (!role) return res.status(400).json({ error: 'invalid role' });
    const previous = db.prepare('SELECT id,email,role FROM accounts WHERE id=?').get(req.params.id);
    if (!previous) return res.status(404).json({ error: 'not found' });
    if (previous.role === 'admin' && role !== 'admin' && isProtectedAccount(db, previous)) {
      return res.status(403).json({ error: 'cannot change protected admin role' });
    }
    db.prepare("UPDATE accounts SET role=?,updated_at=datetime('now') WHERE id=?").run(role, req.params.id);
    logger.audit('role_changed', {
      requestId: req.requestId, actorUserId: req.user.id, targetUserId: req.params.id,
      entityType: 'account', entityId: req.params.id,
      metadata: { from: previous.role || null, to: role },
    });
    res.json({ success: true, role });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

router.get('/users/trash', auth, adminOnly, (req, res) => {
  try {
    res.json({ accounts: listTrashedAccounts(db) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/users/:id/restore', auth, adminOnly, (req, res) => {
  try {
    const targetId = req.params.id;
    const target = db.prepare('SELECT id,email,role,deleted_at FROM accounts WHERE id=?').get(targetId);
    if (!target) return res.status(404).json({ error: 'not found' });
    if (!target.deleted_at) return res.status(400).json({ error: 'account_not_in_trash' });
    if (!restoreAccount(db, targetId)) return res.status(400).json({ error: 'restore_failed' });
    logger.audit('account_restored', {
      requestId: req.requestId, actorUserId: req.user.id, targetUserId: targetId,
      entityType: 'account', entityId: targetId,
    });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/users/:id/permanent', auth, adminOnly, (req, res) => {
  try {
    ensureWalletTables();
    const targetId = req.params.id;
    const target = db.prepare('SELECT id,email,role,deleted_at FROM accounts WHERE id=?').get(targetId);
    if (!target) return res.status(404).json({ error: 'not found' });
    if (!target.deleted_at) return res.status(400).json({ error: 'account_not_in_trash' });
    if (isProtectedAccount(db, target)) {
      return res.status(403).json({ error: 'cannot delete protected admin' });
    }
    const confirmEmail = String(req.body?.confirm_email || '').trim().toLowerCase();
    const accountEmail = String(target.email || '').trim().toLowerCase();
    if (!confirmEmail || confirmEmail !== accountEmail) {
      return res.status(400).json({ error: 'confirm_email_mismatch' });
    }
    const fileDriver = createStorageDriver();
    hardDeleteAccount(db, targetId, {
      deleteWorkspaceDocumentsForAccount,
      deleteStoredFiles,
      storageDriver: fileDriver,
      logger,
    });
    try {
      db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_email_nocase ON accounts(lower(trim(email)))');
    } catch (_) {}
    logger.audit('account_hard_deleted', {
      requestId: req.requestId, actorUserId: req.user.id, targetUserId: targetId,
      entityType: 'account', entityId: targetId,
    });
    res.json({ success: true });
  } catch (e) {
    console.error('Permanent delete user failed:', e);
    res.status(500).json({ error: e.message });
  }
});

router.put('/users/:id/status', auth, adminOnly, (req, res) => {
  try {
    const target = db.prepare('SELECT id,email,role FROM accounts WHERE id=?').get(req.params.id);
    if (!target) return res.status(404).json({ error: 'not found' });
    if (!req.body.is_active && isProtectedAccount(db, target)) {
      return res.status(403).json({ error: 'cannot disable protected admin' });
    }
    db.prepare("UPDATE accounts SET is_active=?,updated_at=datetime('now') WHERE id=?").run(req.body.is_active?1:0, req.params.id);
    res.json({ success: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

router.get('/users/:id', auth, adminOnly, (req, res) => {
  try {
    ensureAdminAccountColumns();
    const user = db.prepare("SELECT id,name,email,role,plan,is_active,created_at,updated_at,subscription_until FROM accounts WHERE id=?").get(req.params.id);
    if (!user) return res.status(404).json({ error: 'not found' });
    // ۱۴۰۵/۰۹/۲۰: «ورود به‌جای کاربر» _sbUser را از همین پاسخ می‌سازد؛ بدون این فیلدها کارت «تکمیل حساب»
    // برای مدیر «گوگل وصل نیست / شماره ثبت نشده» نشان می‌داد در حالی که برای خود کاربر وصل بود.
    try {
      const extra = db.prepare("SELECT phone, phone_verified_at, google_sub, google_email, business_name FROM accounts WHERE id=?").get(req.params.id) || {};
      user.phone = extra.phone || '';
      user.phone_verified = !!extra.phone_verified_at;
      user.google_connected = !!extra.google_sub;
      user.google_email = extra.google_email || '';
      if (extra.business_name) user.business_name = extra.business_name;
    } catch (_) { /* older schema */ }
    const clients = db.prepare("SELECT * FROM clients WHERE account_id=? AND is_archived=0").all(req.params.id);
    const payments = db.prepare("SELECT * FROM payments WHERE account_id=? ORDER BY created_at DESC LIMIT 20").all(req.params.id);
    // ۱۴۰۵/۰۹/۲۰: وضعیت و تاریخچه‌ی اتصال Google Calendar / Drive
    const { listGoogleOauthEvents } = require('../utils/googleOauthEvents');
    const google = {
      calendar: require('../utils/googleCalendarOauth').readStatus(req.params.id),
      drive: require('../utils/googleDriveOauth').readStatus(req.params.id),
      events: listGoogleOauthEvents(req.params.id, { limit: 100 }),
    };
    ['calendar', 'drive'].forEach(k => { google[k] = { connected: !!google[k].connected, email: google[k].email || '', can_write: google[k].canWrite !== false }; });
    res.json({ user: withProtectedFlag(db, user), clients, payments, google });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// لینک ویدیوی آموزشی برای همه کاربران واردشده؛ بقیه تنظیمات فقط برای مدیر سایت است.
router.get('/tutorial-video', auth, (req, res) => {
  const url = String(getAdminSettings().tutorial_video_url || '').trim();
  res.json({ url: /^https:\/\/\S+$/i.test(url) ? url : '' });
});

// ── ذخیره تنظیمات سیستم ─────────────────────────────────────
router.put('/settings', auth, adminOnly, (req, res) => {
  try {
    const current = getAdminSettings();
    const incomingBot = String(req.body.bale_bot_token || '').trim();
    const incomingProvider = String(req.body.bale_provider_token || '').trim();
    if (incomingBot && !isValidBaleBotToken(incomingBot)) {
      return res.status(400).json({ error: 'invalid_bot_token' });
    }
    const updated = {
      ...current,
      card_number: req.body.card_number ?? current.card_number,
      daily_cost: req.body.daily_cost ?? current.daily_cost,
      sms_cost_toman: req.body.sms_cost_toman !== undefined ? Math.max(0, Number(req.body.sms_cost_toman) || 0) : (current.sms_cost_toman ?? 250),
      sms_sender_line: req.body.sms_sender_line !== undefined ? String(req.body.sms_sender_line || '').trim().slice(0, 40) : (current.sms_sender_line || ''),
      usdt_trc20_address: req.body.usdt_trc20_address !== undefined ? String(req.body.usdt_trc20_address || '').trim().slice(0, 80) : (current.usdt_trc20_address ?? 'TRfuAL2iV3i6ahndZfMUF7JeiEk21TcRfS'),
      usd_rate_toman: req.body.usd_rate_toman !== undefined ? Math.max(1000, Number(req.body.usd_rate_toman) || 90000) : (current.usd_rate_toman ?? 90000),
      tutorial_video_url: req.body.tutorial_video_url ?? current.tutorial_video_url,
      bale_bot_token: incomingBot || current.bale_bot_token || '',
      bale_provider_token: incomingProvider || current.bale_provider_token || '',
    };
    saveAdminSettings(updated);
    res.json({ success: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

function updateChargeRequestStatus(req, res, forcedStatus) {
  try {
    ensureWalletTables();
    const id = Number(req.params.id);
    const rawStatus = forcedStatus || req.body.status;
    const status = rawStatus === 'approved' ? 'approved' : rawStatus === 'rejected' ? 'rejected' : null;
    if (!id || !status) return res.status(400).json({ error: 'invalid charge request status' });
    const request = db.prepare('SELECT * FROM wallet_charge_requests WHERE id=?').get(id);
    if (!request) return res.status(404).json({ error: 'not found' });
    if (request.status !== 'pending') return res.json({ success: true, already_processed: true });

    const now = Math.floor(Date.now() / 1000);
    const tx = db.transaction(() => {
      db.prepare("UPDATE wallet_charge_requests SET status=?, updated_at=? WHERE id=?").run(status, now, id);
      if (status === 'approved') {
        const wallet = db.prepare('SELECT account_id FROM user_wallets WHERE account_id=?').get(request.account_id);
        if (!wallet) {
          db.prepare(`
            INSERT INTO user_wallets (account_id, balance, daily_cost, gift_given, last_charge_check, created_at, updated_at)
            VALUES (?, 0, 1000, 1, ?, ?, ?)
          `).run(request.account_id, now, now, now);
        }
        db.prepare("UPDATE user_wallets SET balance=balance+?, updated_at=? WHERE account_id=?").run(request.amount, now, request.account_id);
        db.prepare(`
          INSERT INTO wallet_transactions (id, account_id, type, amount, description, created_at)
          VALUES (?, ?, 'charge', ?, ?, ?)
        `).run(randomUUID(), request.account_id, request.amount, req.body.note || 'شارژ تأیید شده', now);
      }
    });
    tx();
    res.json({ success: true, status });
  } catch(e) { res.status(500).json({ error: e.message }); }
}

router.put('/charge-requests/:id', auth, adminOnly, (req, res) => {
  updateChargeRequestStatus(req, res);
});

function normalizeAdminPhone(value) {
  const ascii = String(value || '')
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .trim();
  if (!ascii) return '';
  let phone = ascii.replace(/[^0-9+]/g, '');
  if (phone.startsWith('+98')) phone = '0' + phone.slice(3);
  else if (phone.startsWith('0098')) phone = '0' + phone.slice(4);
  else if (/^9\d{9}$/.test(phone)) phone = '0' + phone;
  if (/^09\d{9}$/.test(phone)) return phone;
  if (phone.startsWith('00')) phone = '+' + phone.slice(2);
  if (/^\+[1-9]\d{6,14}$/.test(phone)) return phone;
  return null;
}

router.put('/users/:id/profile', auth, adminOnly, (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!name || !email) return res.status(400).json({ error: 'name and email are required', message: 'نام و ایمیل الزامی است.' });
    const hasPhone = Object.prototype.hasOwnProperty.call(req.body || {}, 'phone');
    const current = db.prepare('SELECT phone, phone_verified_at FROM accounts WHERE id=?').get(req.params.id);
    if (!current) return res.status(404).json({ error: 'not found' });
    let nextPhone = current.phone || '';
    let nextVerifiedAt = current.phone_verified_at || null;
    if (hasPhone) {
      const normalized = normalizeAdminPhone(req.body.phone);
      if (normalized === null) {
        return res.status(400).json({ error: 'invalid_phone', message: 'فرمت شماره تماس درست نیست (مثلاً 09123456789).' });
      }
      if (normalized) {
        const conflict = db.prepare('SELECT id FROM accounts WHERE phone=? AND id<>? AND deleted_at IS NULL').get(normalized, req.params.id);
        if (conflict) {
          return res.status(409).json({ error: 'phone_taken', message: 'این شماره روی حساب دیگری ثبت است.' });
        }
      }
      if (normalized !== nextPhone) nextVerifiedAt = null;
      nextPhone = normalized;
    }
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'verify_phone')) {
      nextVerifiedAt = req.body.verify_phone && /^09\d{9}$/.test(nextPhone)
        ? (nextVerifiedAt || new Date().toISOString().replace('T', ' ').slice(0, 19))
        : null;
    }
    db.prepare("UPDATE accounts SET name=?,email=?,phone=?,phone_verified_at=?,updated_at=datetime('now') WHERE id=?")
      .run(name, email, nextPhone, nextVerifiedAt, req.params.id);
    res.json({ success: true, phone: nextPhone, phone_verified: !!nextVerifiedAt });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

router.put('/users/:id/plan', auth, adminOnly, (req, res) => {
  try {
    ensureAdminAccountColumns();
    const plan = ['free','basic','pro','enterprise'].includes(req.body.plan) ? req.body.plan : 'free';
    db.prepare("UPDATE accounts SET plan=?,updated_at=datetime('now') WHERE id=?").run(plan, req.params.id);
    res.json({ success: true, plan });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

router.post('/users/:id/renew', auth, adminOnly, (req, res) => {
  try {
    ensureAdminAccountColumns();
    const days = Math.max(1, Math.min(730, Number(req.body.days) || 30));
    db.prepare(`UPDATE accounts SET subscription_until=datetime(
      CASE WHEN subscription_until IS NOT NULL AND subscription_until > datetime('now')
        THEN subscription_until ELSE datetime('now') END, ?),updated_at=datetime('now') WHERE id=?`)
      .run('+' + days + ' days', req.params.id);
    const row = db.prepare('SELECT subscription_until FROM accounts WHERE id=?').get(req.params.id);
    res.json({ success: true, subscription_until: row?.subscription_until });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

router.post('/users/:id/reset-password', auth, adminOnly, async (req, res) => {
  try {
    const password = String(req.body.password || '');
    if (password.length < 6) return res.status(400).json({ error: 'password must be at least 6 characters' });
    const hash = await bcrypt.hash(password, 10);
    db.transaction(() => {
      db.prepare("UPDATE accounts SET password=?,updated_at=datetime('now') WHERE id=?")
        .run(hash, req.params.id);
      bumpTokenVersion(db, req.params.id);
    })();
    res.json({ success: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

router.post('/users/notify', auth, adminOnly, async (req, res) => {
  try {
    const userIds = Array.isArray(req.body.user_ids) ? req.body.user_ids.filter(Boolean) : [];
    const title = String(req.body.title || 'پیام مدیریت').slice(0, 80);
    const body = String(req.body.body || '').slice(0, 500);
    if (!userIds.length || !body) return res.status(400).json({ error: 'recipients and body are required' });
    const placeholders = userIds.map(() => '?').join(',');
    const subscriptions = db.prepare(`SELECT id,subscription FROM push_subscriptions WHERE account_id IN (${placeholders})`).all(...userIds);
    if (!vapidReady) {
      return res.status(503).json({ error: 'push_not_configured', sent: 0, subscriptions: subscriptions.length });
    }
    let sent = 0;
    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification(JSON.parse(sub.subscription), JSON.stringify({
          title, body,
          icon:'/app-icon-192-v3.png', badge:'/notification-badge.png',
          tag:'admin-' + Date.now(), kind:'admin', url:'/app'
        }));
        sent++;
      } catch(e) {
        if (e.statusCode === 404 || e.statusCode === 410) db.prepare('DELETE FROM push_subscriptions WHERE id=?').run(sub.id);
      }
    }
    res.json({ success:true, sent, subscriptions:subscriptions.length });
  } catch(e) {
    if (String(e.code || '').startsWith('SQLITE_CONSTRAINT')) {
      return res.status(409).json({ error:'email already exists' });
    }
    res.status(500).json({ error:e.message });
  }
});

router.post('/charge-requests/:id/approve', auth, adminOnly, (req, res) => {
  updateChargeRequestStatus(req, res, 'approved');
});
router.post('/charge-requests/:id/reject', auth, adminOnly, (req, res) => {
  updateChargeRequestStatus(req, res, 'rejected');
});

router.get('/finance-summary', auth, adminOnly, (req, res) => {
  try {
    ensureWalletTables();
    const walletRows = db.prepare(`
      SELECT w.account_id, COALESCE(w.balance, 0) AS balance
      FROM user_wallets w
      JOIN accounts a ON a.id = w.account_id
      WHERE a.deleted_at IS NULL
    `).all();
    let totalWalletBalance = 0;
    let lowBalanceUsers = 0;
    const walletBalances = {};
    for (const r of walletRows) {
      const bal = Number(r.balance || 0);
      totalWalletBalance += bal;
      if (bal < 10000) lowBalanceUsers++;
      walletBalances[String(r.account_id)] = bal;
    }
    const pendingRow = db.prepare("SELECT COUNT(*) AS cnt FROM wallet_charge_requests WHERE status='pending'").get();
    let monthlySmsCount = 0;
    let monthlySmsRevenue = 0;
    try {
      const smsRow = db.prepare(`
        SELECT COUNT(*) AS cnt, COALESCE(SUM(cost_toman), 0) AS rev
        FROM auto_message_queue
        WHERE status='sent' AND sent_channel='sms' AND sent_at >= datetime('now', 'start of month')
      `).get();
      monthlySmsCount = Number(smsRow?.cnt || 0);
      monthlySmsRevenue = Number(smsRow?.rev || 0);
    } catch {}
    res.json({
      total_wallet_balance: totalWalletBalance,
      low_balance_users: lowBalanceUsers,
      pending_charge_requests: Number(pendingRow?.cnt || 0),
      monthly_sms_count: monthlySmsCount,
      monthly_sms_revenue: monthlySmsRevenue,
      wallet_balances: walletBalances,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/wallet/adjust', auth, adminOnly, (req, res) => {
  try {
    ensureWalletTables();
    const accountId = String(req.body?.account_id || '').trim();
    const delta = Math.round(Number(req.body?.delta || 0));
    const description = String(req.body?.description || '').trim().slice(0, 160);
    if (!accountId) return res.status(400).json({ error: 'account_id_required' });
    if (!Number.isFinite(delta) || delta === 0) return res.status(400).json({ error: 'invalid_amount' });
    const acc = db.prepare('SELECT id, email, name FROM accounts WHERE id=? AND deleted_at IS NULL').get(accountId);
    if (!acc) return res.status(404).json({ error: 'account_not_found' });

    const now = Math.floor(Date.now() / 1000);
    const settings = getAdminSettings();
    const dailyCost = Number(settings.daily_cost || 1000);
    const type = delta > 0 ? 'admin_charge' : 'admin_debit';
    const desc = description || (delta > 0 ? 'شارژ دستی توسط مدیر' : 'کسر / اصلاح موجودی توسط مدیر');

    let newBalance = 0;
    const tx = db.transaction(() => {
      const existing = db.prepare('SELECT balance FROM user_wallets WHERE account_id=?').get(accountId);
      if (!existing) {
        db.prepare(`
          INSERT INTO user_wallets (account_id, balance, daily_cost, gift_given, last_charge_check, created_at, updated_at)
          VALUES (?, ?, ?, 1, ?, ?, ?)
        `).run(accountId, delta, dailyCost, now, now, now);
        newBalance = delta;
      } else {
        newBalance = Number(existing.balance || 0) + delta;
        db.prepare('UPDATE user_wallets SET balance=?, updated_at=? WHERE account_id=?')
          .run(newBalance, now, accountId);
      }
      db.prepare(`
        INSERT INTO wallet_transactions (id, account_id, type, amount, description, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(crypto.randomUUID(), accountId, type, delta, desc, now);
    });
    tx();
    res.json({ success: true, account_id: accountId, balance: newBalance });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Move account to recycle bin (30-day retention). Hard delete is only via
// DELETE /users/:id/permanent or the scheduled purge job.
router.delete('/users/:id', auth, adminOnly, (req, res) => {
  try {
    const targetId = req.params.id;
    const target = db.prepare('SELECT id,email,role,deleted_at FROM accounts WHERE id=?').get(targetId);
    if (!target) return res.status(404).json({ error: 'not found' });
    if (target.deleted_at) return res.status(400).json({ error: 'account_already_in_trash' });
    if (isProtectedAccount(db, target)) {
      return res.status(403).json({ error: 'cannot delete protected admin' });
    }
    if (targetId === req.user.id) {
      return res.status(403).json({ error: 'cannot delete your own account while logged in' });
    }
    if (!trashAccount(db, targetId, req.user.id)) {
      return res.status(400).json({ error: 'trash_failed' });
    }
    bumpTokenVersion(db, targetId);
    logger.audit('account_trashed', {
      requestId: req.requestId, actorUserId: req.user.id, targetUserId: targetId,
      entityType: 'account', entityId: targetId,
    });
    res.json({ success: true, trashed: true });
  } catch (e) {
    console.error('Trash user failed:', e);
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
