'use strict';

// /api/bank-sms: اتصال گوشی، رسیدن پیامک بانک و صندوق «منتظر تأیید». همه‌اش فقط برای صاحب حساب است.
const express = require('express');
const db = require('../config/database');
const auth = require('../middleware/auth');
const { logger } = require('../utils/logger');
const { limiter } = require('../utils/rateLimits');
const { withPersistLock } = require('../utils/workspacePersistLock');
const { isAccountTrashed } = require('../utils/accountTrash');
const { isWorkspaceActive } = require('../utils/workspaceTrash');
const { normalizeWorkspaceId, workspaceStorageKey } = require('../utils/teamAccessSchema');
const bankSms = require('../utils/bankSms');

const router = express.Router();
const run = handler => async (req, res) => {
  try {
    res.json(await handler(req, res));
  } catch (error) {
    // متن پیامک هیچ‌وقت در لاگ نمی‌آید.
    if (!error.status) logger.error('bank_sms_failed', { requestId: req.requestId, errorCode: error.code || error.name });
    res.status(error.status || 500).json({ error: error.status ? error.message : 'bank_sms_failed' });
  }
};
const fail = (code, status) => { throw Object.assign(new Error(code), { status }); };
const active = (accountId, workspaceId) => !isAccountTrashed(db, accountId) && isWorkspaceActive(db, accountId, workspaceId);
function workspaceOf(req) {
  const id = normalizeWorkspaceId(req.query.workspace || req.body?.workspace || 'default');
  if (!id) fail('invalid_workspace', 400);
  if (!active(req.user.id, id)) fail('workspace_not_found', 404);
  return id;
}

// ── از داخل تیم‌پالس ──
router.get('/inbox', auth, run(req => bankSms.bankSmsInbox(db, req.user.id, workspaceOf(req))));
router.post('/pair-code', auth, run(req => bankSms.createPairCode(db, req.user.id, workspaceOf(req))));
router.delete('/devices/:id', auth, run(req => ({ removed: bankSms.removeDevice(db, req.user.id, req.params.id) })));
router.post('/items/:id/record', auth, run(req => {
  const workspaceId = workspaceOf(req);
  return withPersistLock(workspaceStorageKey(req.user.id, workspaceId), () =>
    bankSms.recordBankSmsItem(db, req.user.id, workspaceId, req.params.id, req.body?.account_id));
}));

router.get('/items/:id', auth, run(req => bankSms.getBankSmsItem(db, req.user.id, workspaceOf(req), req.params.id)));
router.post('/items/:id/receipt', auth, run(req => {
  const workspaceId = workspaceOf(req);
  return withPersistLock(workspaceStorageKey(req.user.id, workspaceId), () =>
    bankSms.recordBankSmsReceipt(db, req.user.id, workspaceId, req.params.id, req.body?.account_id, req.body?.customer_id, Date.now(), req.body?.confirm_duplicate === true));
}));
router.post('/shared/record', auth, run(req => {
  const workspaceId = workspaceOf(req);
  return withPersistLock(workspaceStorageKey(req.user.id, workspaceId), () =>
    bankSms.recordSharedBankSms(db, req.user.id, workspaceId, req.body || {}));
}));
router.post('/items/:id/status', auth, run(req => {
  bankSms.closeBankSmsItem(db, req.user.id, workspaceOf(req), req.params.id, req.body?.status);
  return { success: true };
}));

// ── از نسخه اندروید؛ توکنش فقط اجازه فرستادن پیامک دارد، نه خواندن داده ──
const deviceAuth = (req, res, next) => {
  const device = bankSms.deviceByToken(db, String(req.headers.authorization || '').replace(/^Bearer /, ''));
  const account = device && db.prepare('SELECT is_active FROM accounts WHERE id=?').get(device.account_id);
  if (!device || Number(account?.is_active) !== 1 || !active(device.account_id, device.workspace_id)) return res.status(401).json({ error: 'device_not_paired' });
  req.device = device;
  next();
};
router.post('/pair', limiter({ max: 20, error: 'too_many_pair_attempts' }), run(req => {
  const paired = bankSms.pairDevice(db, req.body?.code, req.body?.name);
  // نام حساب در گوشی نشان داده و تأیید می‌شود تا کسی با کد خودش، پیامک‌های دیگری را نگیرد.
  const account = db.prepare('SELECT name,email FROM accounts WHERE id=?').get(paired.account_id);
  // owner: شناسه بی‌معنی حساب و میزکار؛ گوشی با آن می‌فهمد صف مانده مال همین حساب است یا حساب دیگر.
  return { token: paired.token, owner: bankSms.ownerKey(paired.account_id, paired.workspace_id), account: [account?.name, account?.email].filter(Boolean).join(' · ').slice(0, 120) };
}));
router.post('/ingest', limiter({ max: 300, error: 'too_many_bank_sms' }), deviceAuth, run(req => withPersistLock(
  workspaceStorageKey(req.device.account_id, req.device.workspace_id), () => bankSms.ingestBankSms(db, req.device, req.body || {}))));
router.post('/unpair', deviceAuth, run(req => ({ removed: bankSms.removeDevice(db, req.device.account_id, req.device.id) })));

module.exports = router;
