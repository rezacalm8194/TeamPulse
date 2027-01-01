'use strict';

const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { normalizeWorkspaceId } = require('../utils/teamAccessSchema');
const baleCore = require('../utils/balePayCore');
const core = require('../utils/autoMessagesCore');
const appointments = require('../utils/appointmentMessages');

function requestedWorkspaceId(req) {
  return normalizeWorkspaceId(req.query.workspace || req.body?.workspace || 'default') || 'default';
}

function baleStatus(accountId, workspaceId) {
  try {
    baleCore.ensureBaleSchema();
    const creds = baleCore.getCredentials(accountId, workspaceId);
    return {
      bale_connected: !!(creds && creds.bot_token),
      bale_bot_username: creds?.bot_username || '',
    };
  } catch {
    return { bale_connected: false, bale_bot_username: '' };
  }
}

router.get('/settings', auth, (req, res) => {
  try {
    const workspaceId = requestedWorkspaceId(req);
    const settings = core.getSettings(req.user.id, workspaceId);
    const bale = baleStatus(req.user.id, workspaceId);
    res.json({
      ...settings,
      appointment: appointments.getSettings(req.user.id, workspaceId),
      sms_cost_toman: core.getSmsCostToman(),
      wallet_balance: core.getWalletBalance(req.user.id),
      sms_configured: !!String(process.env.KAVENEGAR_API_KEY || '').trim() || process.env.TP_ENV === 'staging',
      staging_mode: process.env.TP_ENV === 'staging',
      ...bale,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.put('/settings', auth, async (req, res) => {
  try {
    const workspaceId = requestedWorkspaceId(req);
    const wasOn = core.getSettings(req.user.id, workspaceId).enabled;
    const patch = req.body?.appointment;
    const masterOn = req.body?.enabled === undefined ? wasOn : !!req.body.enabled;
    // اول تنظیم نوبت (اگر لینک نادرست باشد، هیچ‌کدام ذخیره نشود)
    const appointment = patch && typeof patch === 'object' || masterOn !== wasOn
      ? appointments.saveSettings(req.user.id, workspaceId, patch || {}, { masterTurnedOn: masterOn && !wasOn })
      : appointments.getSettings(req.user.id, workspaceId);
    const saved = core.saveSettings(req.user.id, workspaceId, req.body || {});
    // همین حالا نوبت‌های موجود «دیده‌شده» شوند تا نوبتی که لحظه‌ای بعد ثبت می‌شود قاطی‌شان نشود.
    try { await appointments.scanOne(req.user.id, workspaceId, { force: true }); } catch { /* کار زمان‌بندی‌شده دوباره امتحان می‌کند */ }
    const bale = baleStatus(req.user.id, workspaceId);
    res.json({
      ...saved,
      appointment,
      sms_cost_toman: core.getSmsCostToman(),
      wallet_balance: core.getWalletBalance(req.user.id),
      sms_configured: !!String(process.env.KAVENEGAR_API_KEY || '').trim() || process.env.TP_ENV === 'staging',
      staging_mode: process.env.TP_ENV === 'staging',
      ...bale,
    });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

// پیام شماره خارج از ایران که کاربر خودش با واتساپ فرستاد
router.post('/mark-sent', auth, (req, res) => {
  try { res.json(core.markSentByHand({ ownerAccountId: req.user.id, id: req.body?.id })); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/enqueue', auth, (req, res) => {
  try {
    const workspaceId = requestedWorkspaceId(req);
    const b = req.body || {};
    const result = core.enqueueAutoMessage({
      ownerAccountId: req.user.id,
      workspaceId,
      eventType: b.event_type,
      entityId: b.entity_id,
      studentId: b.student_id,
      studentName: b.student_name,
      phone: b.phone,
      baleChatId: b.bale_chat_id,
      customerChannelOverride: b.customer_channel_override,
      vars: b.vars || {},
    });
    if (result.queued && result.delay_min === 0) {
      setImmediate(() => { void core.processDueAutoMessages().catch(() => {}); });
    }
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/cancel', auth, (req, res) => {
  try {
    const workspaceId = requestedWorkspaceId(req);
    const b = req.body || {};
    const result = core.cancelAutoMessages({
      ownerAccountId: req.user.id,
      workspaceId,
      id: b.id,
      eventType: b.event_type,
      entityId: b.entity_id,
    });
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/queue', auth, (req, res) => {
  try {
    const workspaceId = requestedWorkspaceId(req);
    const items = core.listQueue(req.user.id, workspaceId, {
      studentId: req.query.student_id || '',
      limit: req.query.limit || 30,
    });
    res.json({ items });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/send-direct', auth, async (req, res) => {
  try {
    const b = req.body || {};
    const result = await core.sendDirectSms({
      ownerAccountId: req.user.id,
      phone: b.phone,
      message: b.message,
      studentName: b.student_name || '',
    });
    res.status(result.status || (result.ok ? 200 : 400)).json(result);
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

router._internals = core;
module.exports = router;
