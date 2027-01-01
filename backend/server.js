const path = require('path');
const fs = require('fs');
const staging = process.env.TP_ENV === 'staging';
if (staging) {
  if (module.parent?.filename !== path.join(__dirname, 'staging-server.js')) {
    throw new Error('Use backend/staging-server.js');
  }
  require('./config/staging').loadStagingEnv();
} else {
  require('dotenv').config({ path: path.join(__dirname, '.env') });
}
require('./utils/jwt');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { limiter, failedTriesLimiter } = require('./utils/rateLimits');
const { randomUUID } = require('crypto');
const db = require('./config/database');
const { logger, classifySyncOutcome } = require('./utils/logger');
const { resolveCorsOrigins, isCorsOriginAllowed } = require('./utils/corsOrigins');
const { initTodoAuditStore, seedHistoricalRecurringSnapshots, migrateTodoAuditOccurrenceIdentityV2, flushPendingTodoAudits } = require('./utils/todoAuditStore');
const { backfillVersionSummaries, pruneAllVersionSnapshots } = require('./utils/versionSnapshots');
const { createStorageDriver } = require('./utils/storage');
const { migrateSharedFilesToDisk, gcOrphanFiles } = require('./utils/fileStore');
initTodoAuditStore(db);
const { ensureAccountTrashSchema } = require('./utils/accountTrash');
ensureAccountTrashSchema(db);
const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3001;
if (staging) {
  app.use((req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });
  const disabled = (req, res) => res.status(403).json({ error: 'disabled_in_staging' });
  app.use([
    '/api/auth/register', '/api/auth/google', '/api/auth/forgot-password',
    '/api/auth/login/phone', '/api/auth/phone', '/api/bale', '/pay/bale',
    '/api/reminders', '/api/google', '/api/speech', '/api/admin/users/notify',
    /^\/api\/wallet\/bale(?:-[^/]+)?(?:\/.*)?$/i,
  ], disabled);
  app.get(['/', '/index.html', '/oauth_callback.html'], (req, res) => res.redirect(302, '/app'));
}
app.use((req, res, next) => {
  req.requestId = String(req.headers['x-request-id'] || randomUUID()).slice(0, 128);
  res.setHeader('X-Request-ID', req.requestId);
  const startedAt = Date.now();
  const isSync = req.path.startsWith('/api/data/') || req.path.startsWith('/api/sync');
  if (isSync) logger.info('sync_started', { requestId: req.requestId, method: req.method, path: req.path });
  res.on('finish', () => {
    const fields = {
      requestId: req.requestId,
      userId: req.user?.id,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      duration: Date.now() - startedAt,
    };
    const syncOutcome = isSync ? classifySyncOutcome(res.statusCode) : null;
    if (syncOutcome) logger[syncOutcome.level](syncOutcome.event, fields);
    if (res.statusCode === 403) logger.warn('permission_denied', { ...fields, ip: req.ip });
    if (res.statusCode >= 500) logger.error('api_error', fields);
  });
  next();
});
try {
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_email_nocase ON accounts(lower(trim(email)))');
} catch (error) {
  // A legacy case-only duplicate must be removed once by an admin before the
  // database can enforce the new invariant. Registration still performs its
  // normalized lookup in the meantime.
  console.error('[accounts] case-insensitive email index pending:', error.message);
}
const { origins: allowedCorsOrigins, defaulted: corsOriginsDefaulted } = resolveCorsOrigins({
  allowedOrigins: process.env.ALLOWED_ORIGINS,
  corsOrigins: process.env.CORS_ORIGINS,
  nodeEnv: process.env.NODE_ENV,
});
if (corsOriginsDefaulted) {
  logger.warn('cors_origins_defaulted', {
    origins: allowedCorsOrigins,
    nodeEnv: process.env.NODE_ENV || 'development',
  });
}
const corsOptions = {
  origin(origin, callback) {
    if (isCorsOriginAllowed(origin, allowedCorsOrigins)) return callback(null, true);
    return callback(new Error('cors_origin_not_allowed'));
  },
  credentials: false,
};
const cspValue = [
  "default-src 'self'",
  staging ? "script-src 'self'" : "script-src 'self' https://translate.google.com https://translate.googleapis.com https://translate-pa.googleapis.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  staging ? "connect-src 'self'" : "connect-src 'self' https:",
  "media-src 'self' blob: data:",
  staging ? "frame-src 'self'" : "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://translate.google.com",
  "child-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://translate.google.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "form-action 'self'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ');
app.use(helmet({ contentSecurityPolicy: false }));
try {
  app.use(require('compression')({
    threshold: 1024,
    level: 6,
    filter: (req, res) => {
      if (res.getHeader('Content-Encoding')) return false;
      return require('compression').filter(req, res);
    },
  }));
} catch (error) {
  logger.warn('compression_unavailable', { error });
}
function securityHeaders(req, res, next) {
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  next();
}
function applyCsp(req, res, next) {
  res.setHeader('Content-Security-Policy', cspValue);
  next();
}
function noStoreApi(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}
function sanitizeServerErrors(req, res, next) {
  const originalJson = res.json.bind(res);
  res.json = body => {
    const exposeErrorDetails = process.env.NODE_ENV === 'development';
    if (!exposeErrorDetails && res.statusCode >= 500 && body && typeof body === 'object') {
      logger.error('server_error_response', {
        requestId: req.requestId,
        path: req.originalUrl,
        status: res.statusCode,
        error: body.error || null,
        message: body.message || null,
      });
      return originalJson({ error: 'internal_server_error' });
    }
    return originalJson(body);
  };
  next();
}
app.use(securityHeaders);
app.use(cors(corsOptions));
app.use((err, req, res, next) => {
  if (err && err.message === 'cors_origin_not_allowed') {
    return res.status(403).json({ error: 'cors_origin_not_allowed' });
  }
  return next(err);
});
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(sanitizeServerErrors);
const authLoginLimiter = failedTriesLimiter({
  max: 20,
  error: 'too_many_login_attempts',
  skip: req => req.path === '/phone/request',
});
// Asking for a code sends an SMS, so every request counts, not only failed ones.
const loginCodeLimiter = limiter({ max: 20, error: 'too_many_login_attempts' });
const authRegisterLimiter = limiter({ max: 20, error: 'too_many_register_attempts' });
const adminLimiter = limiter({ max: 300, error: 'too_many_admin_requests' });
const backupLimiter = limiter({ minutes: 60, max: 30, error: 'too_many_backup_requests' });
const speechLimiter = limiter({ max: 60, error: 'too_many_speech_requests' });
const aiLimiter = limiter({
  max: 120,
  error: 'too_many_ai_requests',
  // پرسیدن نتیجه کار پس‌زمینه، درخواست تازه به هوش مصنوعی نیست.
  skip: req => req.method === 'GET' && req.path.startsWith('/jobs/'),
});
const baleInvoiceLimiter = limiter({ max: 20, error: 'too_many_invoice_requests' });
const authForgotLimiter = limiter({ max: 8, error: 'too_many_reset_attempts' });
app.use('/api/auth/login/phone/request', loginCodeLimiter);
app.use('/api/auth/login', authLoginLimiter);
app.use('/api/auth/register', authRegisterLimiter);
app.use('/api/auth/forgot-password', authForgotLimiter);
app.use('/api/auth/google', failedTriesLimiter({ max: 30, error: 'too_many_login_attempts' }));
app.use('/api/auth/refresh', failedTriesLimiter({ max: 60, error: 'too_many_refresh' }));
app.post('/api/bale/payment-requests', baleInvoiceLimiter);
app.post('/api/wallet/bale-topup', baleInvoiceLimiter);
app.use('/api/', noStoreApi);
app.use('/api/', limiter({ max: 2000, standardHeaders: false, legacyHeaders: true }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/clients', require('./routes/clients'));
app.use('/api/staff', require('./routes/staff'));
app.use('/api/payments', require('./routes/payments'));
app.use('/api/sessions', require('./routes/sessions'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/files', require('./routes/files'));
app.use('/api/backup', backupLimiter, require('./routes/backup'));
const dataRoutes = require('./routes/data');
app.use('/api/data', dataRoutes);
app.use(dataRoutes.createFeedbackRouter());
app.use(dataRoutes.createStaffGuideRouter());
app.use('/api/admin', adminLimiter, require('./routes/admin'));
app.use('/api/sync', require('./routes/sync'));
app.use('/api/share', require('./routes/share'));
app.use('/api/party-links', require('./routes/partyLinksRoute'));
app.use('/api/shared-tasks', require('./routes/sharedTasksRoute'));
if (!staging) {
  app.use('/api/bale', require('./routes/bale'));
  app.use('/api/reminders', require('./routes/reminders'));
}
app.use('/api/wallet', require('./routes/wallet'));
app.use('/api/auto-messages', require('./routes/autoMessages'));
app.use('/api/bank-sms', require('./routes/bankSms'));
app.use('/api/ai', aiLimiter, require('./routes/ai'));
app.use('/api/travel', limiter({ max: 60, error: 'too_many_travel_requests' }), require('./routes/travel'));
if (!staging) {
  app.use('/api/google', require('./routes/google'));
  app.use('/api/speech', speechLimiter, require('./routes/speech'));
  console.log('Speech API loaded');
}
function _clientAssetFromAppJs() {
  try {
    const src = require('fs').readFileSync(path.join(__dirname, '../app.js'), 'utf8').slice(0, 240);
    return src.match(/TP_ASSET_V\s*=\s*'([^']+)'/)?.[1] || null;
  } catch (_) {
    return null;
  }
}
app.get('/api/health', (req, res) => res.json({
  status: 'ok',
  version: '1.0.0',
  client_asset: _clientAssetFromAppJs(),
  capabilities: { workspaces: true, shop_server: true },
  // seen_ip: the address the limits use; it should be the visitor's own, not a proxy's.
  ...(staging ? { environment: 'staging', seen_ip: req.ip } : {}),
}));
app.get('/share/:token', require('./routes/share').serveShare);
if (!staging) app.get('/pay/bale/:id', require('./routes/bale').servePayPage);
const {
  setStaticCacheHeaders,
  createServePrecompressedStatic,
  createBlockSensitiveStatic,
} = require('./utils/staticServing');
app.get('/app', applyCsp, (req, res) => {
  const appHtmlPath = path.join(__dirname, '../app.html');
  setStaticCacheHeaders(res, appHtmlPath, req, cspValue);
  res.sendFile(appHtmlPath);
});
// اشتراک پیامک را خود دستگاه می‌گیرد (sw.js)؛ اگر آماده نبود، فقط پنجره‌ی چسباندن باز شود.
app.post('/app/share-sms', (req, res) => res.redirect(303, '/app?bank_sms=1'));
// برنامه اندروید با این فایل ثابت می‌کند مال همین سایت است تا بدون نوار نشانی مرورگر باز شود.
app.get('/.well-known/assetlinks.json', (req, res) => res.json(require('./config/androidApp').assetLinks(staging)));
// لینک کوتاه دعوت کار مشترک در پیامک/ایمیل: teampulse.ir/i/<کد> → app.html?shared_task=<کد>
app.get('/i/:token', (req, res) => {
  const token = String(req.params.token || '');
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return res.redirect(302, '/app.html');
  res.set('Cache-Control', 'no-store');
  res.redirect(302, '/app.html?shared_task=' + token);
});
app.use('/api', (req, res) => res.status(404).json({
  error: 'api_route_not_found',
  path: req.originalUrl,
  message: 'API route was not found on this server',
}));
const STATIC_ROOT = path.join(__dirname, '../');
const servePrecompressedStatic = createServePrecompressedStatic({
  root: STATIC_ROOT,
  cspValue,
});
app.use(createBlockSensitiveStatic());
if (staging) {
  app.get('/robots.txt', (req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /\n'));
  app.get(/^\/(?:privacy\.html|502\.html|blog\/[a-z0-9][a-z0-9._-]*\.html)$/i, applyCsp, (req, res, next) => {
    const file = path.join(STATIC_ROOT, req.path);
    if (!fs.existsSync(file)) return next();
    const { withStagingBanner } = require('./config/staging');
    res.setHeader('Cache-Control', 'no-store');
    res.send(withStagingBanner(fs.readFileSync(file, 'utf8')));
  });
}
app.use(servePrecompressedStatic);
app.use(express.static(STATIC_ROOT, {
  dotfiles: 'ignore',
  index: false,
  fallthrough: true,
  setHeaders: (res, filePath) => setStaticCacheHeaders(res, filePath, res.req, cspValue),
}));
app.use(applyCsp, (req, res) => {
  if (staging) return res.redirect(302, '/app');
  const indexPath = path.join(__dirname, '../index.html');
  setStaticCacheHeaders(res, indexPath, req, cspValue);
  res.sendFile(indexPath);
});
const HOST = process.env.HOST || '127.0.0.1';
const server = app.listen(PORT, HOST, () => {
  logger.info('application_started', { port: PORT, host: HOST });
  // Nightly consistent DB copy at 23:30 Tehran, before the host's 00:05
  // file backup, so that backup always holds a database that opens cleanly.
  if (process.env.NODE_ENV !== 'test' && process.env.DB_SNAPSHOT_DISABLED !== '1') {
    try {
      const { startNightlyDbSnapshot } = require('./utils/dbSnapshot');
      const snapshotDir = process.env.DB_SNAPSHOT_DIR
        ? path.resolve(__dirname, process.env.DB_SNAPSHOT_DIR)
        : path.join(path.dirname(db.name), 'snapshots');
      startNightlyDbSnapshot(db, { dir: snapshotDir, logger });
    } catch (error) {
      logger.error('db_snapshot_setup_failed', { error });
    }
  }
  if (process.env.NODE_ENV !== 'test' && process.env.DB_INCREMENTAL_VACUUM_DISABLED !== '1') {
    try {
      const { startNightlyIncrementalVacuum } = require('./utils/dbIncrementalVacuum');
      startNightlyIncrementalVacuum(db, { logger, hour: 3, minute: 30 });
    } catch (error) {
      logger.error('db_incremental_vacuum_setup_failed', { error });
    }
  }
  setImmediate(() => {
    try {
      try {
        const precompress = require(path.join(__dirname, '../scripts/precompress-assets.js'));
        Promise.resolve(precompress.main()).catch((error) => {
          logger.warn('precompress_assets_failed', { error });
        });
      } catch (error) {
        logger.warn('precompress_assets_unavailable', { error });
      }
      seedHistoricalRecurringSnapshots(db);
      migrateTodoAuditOccurrenceIdentityV2(db);
      backfillVersionSummaries(db);
      const prunedSnapshots = pruneAllVersionSnapshots(db);
      if (prunedSnapshots) logger.info('version_snapshots_pruned', { deleted: prunedSnapshots });
      const fileDriver = createStorageDriver();
      const migratedFiles = migrateSharedFilesToDisk(db, fileDriver);
      if (migratedFiles.migrated) logger.info('shared_files_migrated', migratedFiles);
      const orphans = gcOrphanFiles(db, fileDriver);
      if (orphans) logger.info('shared_files_orphans_deleted', { deleted: orphans });
      // Workspaces deleted more than 30 days ago leave the recycle bin for
      // good. Runs at startup and every 6 hours; restorable until then.
      const runTrashPurge = () => {
        try {
          const { purgeExpiredTrashedWorkspaces } = require('./utils/workspaceTrash');
          const { deleteWorkspaceDocument } = require('./utils/documentStore');
          const { deleteStoredFiles } = require('./utils/fileStore');
          const { workspaceStorageKey } = require('./utils/teamAccessSchema');
          purgeExpiredTrashedWorkspaces(db, {
            deleteWorkspaceDocument,
            deleteStoredFiles,
            storageDriver: createStorageDriver(),
            workspaceStorageKey,
          }, { logger });
        } catch (error) {
          logger.error('workspace_trash_purge_job_failed', { error });
        }
      };
      runTrashPurge();
      setInterval(runTrashPurge, 6 * 60 * 60 * 1000).unref();
      const runAccountTrashPurge = () => {
        try {
          const {
            purgeExpiredTrashedAccounts,
            ensureAccountTrashSchema,
            purgeOldPrePurgeAccountBackups,
          } = require('./utils/accountTrash');
          const { deleteWorkspaceDocumentsForAccount } = require('./utils/documentStore');
          const { deleteStoredFiles } = require('./utils/fileStore');
          ensureAccountTrashSchema(db);
          purgeOldPrePurgeAccountBackups({ logger });
          purgeExpiredTrashedAccounts(db, {
            deleteWorkspaceDocumentsForAccount,
            deleteStoredFiles,
            storageDriver: createStorageDriver(),
          }, { logger });
        } catch (error) {
          logger.error('account_trash_purge_job_failed', { error });
        }
      };
      runAccountTrashPurge();
      setInterval(runAccountTrashPurge, 6 * 60 * 60 * 1000).unref();
      const runAutoMessages = () => {
        try {
          const autoCore = require('./utils/autoMessagesCore');
          const appointments = require('./utils/appointmentMessages');
          void appointments.scanAll({ isActive: dataRoutes.isWorkspaceLive }).catch(err => {
            logger.warn('appointment_messages_failed', { error: err?.message || String(err) });
          }).then(() => autoCore.processDueAutoMessages()).catch(err => {
            logger.warn('auto_messages_worker_failed', { error: err?.message || String(err) });
          });
        } catch (error) {
          logger.warn('auto_messages_worker_failed', { error: error?.message || String(error) });
        }
      };
      setInterval(runAutoMessages, 30 * 1000).unref();
      void flushPendingTodoAudits(db, logger);
    } catch (error) {
      logger.error('startup_job_failed', { error });
    }
  });
});
let shuttingDown = false;
function shutdownAfterFatal(event, error) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.fatal(event, { error });
  server.close(() => process.exit(1));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('unhandledRejection', reason => {
  logger.fatal('unhandled_rejection', { error: reason instanceof Error ? reason : String(reason) });
});
process.on('uncaughtException', error => {
  shutdownAfterFatal('uncaught_exception', error);
});
module.exports = app;
