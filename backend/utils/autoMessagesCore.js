'use strict';

const crypto = require('crypto');
const db = require('../config/database');
const baleCore = require('./balePayCore');
const { logger } = require('./logger');
const { normalizeWorkspaceId } = require('./teamAccessSchema');

const DEFAULT_SMS_COST_TOMAN = 250;
const VALID_CHANNELS = new Set(['sms', 'bale', 'bale_then_sms']);
const VALID_EVENTS = new Set(['purchase', 'payment']);
const VALID_DELAYS = [0, 5, 10, 15, 30, 60];

const DEFAULT_PURCHASE_TEMPLATE = 'سلام {نام} عزیز\nخرید شما به مبلغ {مبلغ} ثبت شد.\nممنون از همراهی شما — {فروشگاه}';
const DEFAULT_PAYMENT_TEMPLATE = 'سلام {نام} عزیز\nمبلغ {مبلغ} دریافت و ثبت شد.\n{مانده}\nممنون از همراهی شما — {فروشگاه}';

function countSmsPages(text) {
  const s = String(text || '');
  if (!s.length) return 0;
  const isUnicode = /[^\x00-\x7F]/.test(s);
  const len = s.length;
  if (isUnicode) return len <= 70 ? 1 : Math.ceil(len / 67);
  return len <= 160 ? 1 : Math.ceil(len / 153);
}

let dbRef = null;
let fetchImplRef = null;

function activeDb() {
  return dbRef || db;
}

function setAutoMessagesDb(customDb) {
  dbRef = customDb || null;
}

function setAutoMessagesFetch(customFetch) {
  fetchImplRef = customFetch || null;
}

function ensureAutoMessagesSchema(targetDb = activeDb()) {
  targetDb.prepare(`
    CREATE TABLE IF NOT EXISTS auto_message_settings (
      owner_account_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL DEFAULT 'default',
      enabled INTEGER NOT NULL DEFAULT 0,
      on_purchase_enabled INTEGER NOT NULL DEFAULT 1,
      on_purchase_delay_min INTEGER NOT NULL DEFAULT 10,
      on_purchase_channel TEXT NOT NULL DEFAULT 'bale_then_sms',
      on_purchase_template TEXT NOT NULL DEFAULT '',
      on_payment_enabled INTEGER NOT NULL DEFAULT 1,
      on_payment_delay_min INTEGER NOT NULL DEFAULT 5,
      on_payment_channel TEXT NOT NULL DEFAULT 'bale_then_sms',
      on_payment_template TEXT NOT NULL DEFAULT '',
      updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (owner_account_id, workspace_id)
    )
  `).run();

  targetDb.prepare(`
    CREATE TABLE IF NOT EXISTS auto_message_queue (
      id TEXT PRIMARY KEY,
      owner_account_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL DEFAULT 'default',
      event_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      bale_chat_id TEXT NOT NULL DEFAULT '',
      channel TEXT NOT NULL DEFAULT 'bale_then_sms',
      message_text TEXT NOT NULL,
      send_after INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      sent_channel TEXT NOT NULL DEFAULT '',
      cost_toman REAL NOT NULL DEFAULT 0,
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      sent_at TEXT
    )
  `).run();

  targetDb.prepare(`
    CREATE INDEX IF NOT EXISTS idx_auto_msg_due
    ON auto_message_queue (status, send_after)
  `).run();

  targetDb.prepare(`
    CREATE INDEX IF NOT EXISTS idx_auto_msg_entity
    ON auto_message_queue (owner_account_id, workspace_id, event_type, entity_id)
  `).run();

  try { targetDb.prepare("ALTER TABLE auto_message_queue ADD COLUMN meta_json TEXT NOT NULL DEFAULT '{}'").run(); } catch {}

  targetDb.prepare(`
    CREATE TABLE IF NOT EXISTS bale_customer_chats (
      owner_account_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL DEFAULT 'default',
      student_id TEXT NOT NULL,
      chat_id TEXT NOT NULL,
      username TEXT NOT NULL DEFAULT '',
      updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (owner_account_id, workspace_id, student_id)
    )
  `).run();
}

function getSmsCostToman(targetDb = activeDb()) {
  try {
    const row = targetDb.prepare("SELECT data FROM user_data WHERE account_id='__admin_settings__'").get();
    if (row && row.data) {
      const parsed = JSON.parse(row.data);
      const v = Number(parsed.sms_cost_toman);
      if (Number.isFinite(v) && v >= 0) return v;
    }
  } catch {}
  const envVal = Number(process.env.AUTO_SMS_COST_TOMAN);
  return Number.isFinite(envVal) && envVal >= 0 ? envVal : DEFAULT_SMS_COST_TOMAN;
}

function getSmsSenderLine(targetDb = activeDb()) {
  try {
    const row = targetDb.prepare("SELECT data FROM user_data WHERE account_id='__admin_settings__'").get();
    if (row && row.data) {
      const parsed = JSON.parse(row.data);
      const s = String(parsed.sms_sender_line || '').trim();
      if (s) return s;
    }
  } catch {}
  return String(process.env.KAVENEGAR_SENDER || '').trim();
}

function getWalletBalance(accountId, targetDb = activeDb()) {
  try {
    const row = targetDb.prepare('SELECT balance FROM user_wallets WHERE account_id=?').get(String(accountId));
    return row ? Number(row.balance || 0) : 0;
  } catch {
    return 0;
  }
}

function normalizeIranPhone(raw) {
  const map = { '۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9','٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9' };
  const text = String(raw || '').replace(/[۰-۹٠-٩]/g, d => map[d] || d);
  // در پرونده گاهی چند شماره کنار هم است؛ اولین شماره درست برداشته می‌شود.
  for (const part of text.split(/[,،;\/|\n]+|\s+-\s+|\s{2,}/)) {
    const phone = exactPhone(part);
    if (phone) return phone;
  }
  return '';
}

// شماره یا دقیق است یا رد می‌شود؛ هیچ‌وقت بریده نمی‌شود، چون به آدم دیگری می‌رسد.
function exactPhone(part) {
  const raw = String(part || '').trim();
  if (!raw || /[^\d\s()+.-]/.test(raw)) return '';
  const digits = raw.replace(/\D/g, '');
  const iran = /^(?:0098|98|0)?(9\d{9})$/.exec(digits);
  if (iran) return '0' + iran[1];
  const abroad = digits.replace(/^00/, '');
  if (/^(?:0|98)/.test(abroad)) return '';
  const explicit = raw.startsWith('+') || digits.startsWith('00');
  return abroad.length <= 15 && abroad.length >= (explicit ? 8 : 11) ? abroad : '';
}

function normalizeChannel(ch, fallback = 'bale_then_sms') {
  const v = String(ch || '').trim();
  return VALID_CHANNELS.has(v) ? v : fallback;
}

function normalizeDelay(min, fallback = 10) {
  const n = Math.round(Number(min));
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(1440, n);
}

function defaultSettings(ownerAccountId, workspaceId) {
  return {
    owner_account_id: String(ownerAccountId),
    workspace_id: workspaceId,
    enabled: false,
    on_purchase_enabled: true,
    on_purchase_delay_min: 10,
    on_purchase_channel: 'bale_then_sms',
    on_purchase_template: DEFAULT_PURCHASE_TEMPLATE,
    on_payment_enabled: true,
    on_payment_delay_min: 5,
    on_payment_channel: 'bale_then_sms',
    on_payment_template: DEFAULT_PAYMENT_TEMPLATE,
  };
}

function getSettings(ownerAccountId, workspaceId = 'default', targetDb = activeDb()) {
  ensureAutoMessagesSchema(targetDb);
  const ws = normalizeWorkspaceId(workspaceId) || 'default';
  const row = targetDb.prepare(
    'SELECT * FROM auto_message_settings WHERE owner_account_id=? AND workspace_id=?'
  ).get(String(ownerAccountId), ws);
  const def = defaultSettings(ownerAccountId, ws);
  if (!row) return def;
  return {
    owner_account_id: String(ownerAccountId),
    workspace_id: ws,
    enabled: !!row.enabled,
    on_purchase_enabled: !!row.on_purchase_enabled,
    on_purchase_delay_min: normalizeDelay(row.on_purchase_delay_min, 10),
    on_purchase_channel: normalizeChannel(row.on_purchase_channel, 'bale_then_sms'),
    on_purchase_template: String(row.on_purchase_template || '').trim() || DEFAULT_PURCHASE_TEMPLATE,
    on_payment_enabled: !!row.on_payment_enabled,
    on_payment_delay_min: normalizeDelay(row.on_payment_delay_min, 5),
    on_payment_channel: normalizeChannel(row.on_payment_channel, 'bale_then_sms'),
    on_payment_template: String(row.on_payment_template || '').trim() || DEFAULT_PAYMENT_TEMPLATE,
    updated_at: row.updated_at || null,
  };
}

function saveSettings(ownerAccountId, workspaceId = 'default', patch = {}, targetDb = activeDb()) {
  ensureAutoMessagesSchema(targetDb);
  const ws = normalizeWorkspaceId(workspaceId) || 'default';
  const cur = getSettings(ownerAccountId, ws, targetDb);
  const next = {
    enabled: patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : (cur.enabled ? 1 : 0),
    on_purchase_enabled: patch.on_purchase_enabled !== undefined ? (patch.on_purchase_enabled ? 1 : 0) : (cur.on_purchase_enabled ? 1 : 0),
    on_purchase_delay_min: patch.on_purchase_delay_min !== undefined ? normalizeDelay(patch.on_purchase_delay_min, cur.on_purchase_delay_min) : cur.on_purchase_delay_min,
    on_purchase_channel: patch.on_purchase_channel !== undefined ? normalizeChannel(patch.on_purchase_channel, cur.on_purchase_channel) : cur.on_purchase_channel,
    on_purchase_template: patch.on_purchase_template !== undefined ? (String(patch.on_purchase_template || '').trim().slice(0, 1000) || DEFAULT_PURCHASE_TEMPLATE) : cur.on_purchase_template,
    on_payment_enabled: patch.on_payment_enabled !== undefined ? (patch.on_payment_enabled ? 1 : 0) : (cur.on_payment_enabled ? 1 : 0),
    on_payment_delay_min: patch.on_payment_delay_min !== undefined ? normalizeDelay(patch.on_payment_delay_min, cur.on_payment_delay_min) : cur.on_payment_delay_min,
    on_payment_channel: patch.on_payment_channel !== undefined ? normalizeChannel(patch.on_payment_channel, cur.on_payment_channel) : cur.on_payment_channel,
    on_payment_template: patch.on_payment_template !== undefined ? (String(patch.on_payment_template || '').trim().slice(0, 1000) || DEFAULT_PAYMENT_TEMPLATE) : cur.on_payment_template,
  };

  targetDb.prepare(`
    INSERT INTO auto_message_settings (
      owner_account_id, workspace_id, enabled,
      on_purchase_enabled, on_purchase_delay_min, on_purchase_channel, on_purchase_template,
      on_payment_enabled, on_payment_delay_min, on_payment_channel, on_payment_template,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(owner_account_id, workspace_id) DO UPDATE SET
      enabled=excluded.enabled,
      on_purchase_enabled=excluded.on_purchase_enabled,
      on_purchase_delay_min=excluded.on_purchase_delay_min,
      on_purchase_channel=excluded.on_purchase_channel,
      on_purchase_template=excluded.on_purchase_template,
      on_payment_enabled=excluded.on_payment_enabled,
      on_payment_delay_min=excluded.on_payment_delay_min,
      on_payment_channel=excluded.on_payment_channel,
      on_payment_template=excluded.on_payment_template,
      updated_at=datetime('now')
  `).run(
    String(ownerAccountId), ws, next.enabled,
    next.on_purchase_enabled, next.on_purchase_delay_min, next.on_purchase_channel, next.on_purchase_template,
    next.on_payment_enabled, next.on_payment_delay_min, next.on_payment_channel, next.on_payment_template
  );

  return getSettings(ownerAccountId, ws, targetDb);
}

function saveCustomerBaleChat(ownerAccountId, workspaceId, studentId, chatId, username = '', targetDb = activeDb()) {
  ensureAutoMessagesSchema(targetDb);
  const ws = normalizeWorkspaceId(workspaceId) || 'default';
  if (!studentId || !chatId) return;
  targetDb.prepare(`
    INSERT INTO bale_customer_chats (owner_account_id, workspace_id, student_id, chat_id, username, updated_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(owner_account_id, workspace_id, student_id) DO UPDATE SET
      chat_id=excluded.chat_id, username=excluded.username, updated_at=datetime('now')
  `).run(String(ownerAccountId), ws, String(studentId), String(chatId), String(username || '').slice(0, 80));
}

function getCustomerBaleChat(ownerAccountId, workspaceId, studentId, targetDb = activeDb()) {
  ensureAutoMessagesSchema(targetDb);
  const ws = normalizeWorkspaceId(workspaceId) || 'default';
  const row = targetDb.prepare(
    'SELECT chat_id, username FROM bale_customer_chats WHERE owner_account_id=? AND workspace_id=? AND student_id=?'
  ).get(String(ownerAccountId), ws, String(studentId));
  return row ? row.chat_id : '';
}

function renderAutoMessageText(template, vars = {}) {
  return String(template || '')
    .replace(/\{نام\}/g, String(vars.name || 'مشتری'))
    .replace(/\{مبلغ\}/g, String(vars.amount || ''))
    .replace(/\{مانده\}/g, String(vars.balance || ''))
    .replace(/\{فروشگاه\}/g, String(vars.business || 'تیم ما'))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function enqueueAutoMessage({
  ownerAccountId,
  workspaceId = 'default',
  eventType,
  entityId = '',
  studentId,
  studentName = '',
  phone = '',
  baleChatId = '',
  customerChannelOverride = '',
  vars = {},
  nowMs = Date.now(),
}, targetDb = activeDb()) {
  ensureAutoMessagesSchema(targetDb);
  const ws = normalizeWorkspaceId(workspaceId) || 'default';
  if (!VALID_EVENTS.has(eventType)) return { queued: false, reason: 'invalid_event' };
  if (customerChannelOverride === 'off') return { queued: false, reason: 'customer_opted_out' };

  const settings = getSettings(ownerAccountId, ws, targetDb);
  if (!settings.enabled) return { queued: false, reason: 'disabled' };

  const isPurchase = eventType === 'purchase';
  const eventEnabled = isPurchase ? settings.on_purchase_enabled : settings.on_payment_enabled;
  if (!eventEnabled) return { queued: false, reason: 'event_disabled' };

  const delayMin = isPurchase ? settings.on_purchase_delay_min : settings.on_payment_delay_min;
  const channel = VALID_CHANNELS.has(customerChannelOverride)
    ? customerChannelOverride
    : (isPurchase ? settings.on_purchase_channel : settings.on_payment_channel);
  const template = isPurchase ? settings.on_purchase_template : settings.on_payment_template;
  const messageText = renderAutoMessageText(template, {
    name: studentName || vars.name || 'مشتری',
    amount: vars.amount || '',
    balance: vars.balance || '',
    business: vars.business || 'تیم ما',
  });
  if (!messageText) return { queued: false, reason: 'empty_message' };

  const cleanPhone = normalizeIranPhone(phone);
  const resolvedBaleChat = String(baleChatId || '').trim() || getCustomerBaleChat(ownerAccountId, ws, studentId, targetDb);

  if (channel === 'sms' && !cleanPhone) return { queued: false, reason: 'no_phone' };
  if (channel === 'bale' && !resolvedBaleChat) return { queued: false, reason: 'no_bale_chat' };
  if (channel === 'bale_then_sms' && !cleanPhone && !resolvedBaleChat) {
    return { queued: false, reason: 'no_contact_channel' };
  }

  // لغو پیامِ در صفِ قبلی برای همین رویداد و همین سند (مثلاً در صورت ویرایش)
  if (entityId) {
    targetDb.prepare(`
      UPDATE auto_message_queue
      SET status='cancelled', error_message='جایگزین شد'
      WHERE owner_account_id=? AND workspace_id=? AND event_type=? AND entity_id=? AND status='pending'
    `).run(String(ownerAccountId), ws, eventType, String(entityId));
  }

  const id = 'am_' + crypto.randomBytes(8).toString('hex');
  const sendAfter = nowMs + delayMin * 60 * 1000;
  const metaJson = JSON.stringify({
    name: String(studentName || vars.name || 'مشتری').slice(0, 60),
    amount: String(vars.amount || '').slice(0, 60),
    business: String(vars.business || 'تیم ما').slice(0, 80),
  });
  targetDb.prepare(`
    INSERT INTO auto_message_queue (
      id, owner_account_id, workspace_id, event_type, entity_id,
      student_id, student_name, phone, bale_chat_id, channel,
      message_text, send_after, status, meta_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, datetime('now'))
  `).run(
    id, String(ownerAccountId), ws, eventType, String(entityId || ''),
    String(studentId || ''), String(studentName || '').slice(0, 120),
    cleanPhone, resolvedBaleChat, channel, messageText, sendAfter, metaJson
  );

  return {
    queued: true,
    id,
    channel,
    delay_min: delayMin,
    send_after: sendAfter,
  };
}

const WAITING_SQL = "(status IN ('pending','manual') OR (status='failed' AND sent_at IS NULL))";

// راه رسیدن به مشتری از روی آخرین وضعیت پرونده و تنظیم
function resolveContact({ ownerAccountId, workspaceId, studentId, phone, customerChannelOverride, channel: wanted }, targetDb) {
  const channel = VALID_CHANNELS.has(customerChannelOverride) ? customerChannelOverride : normalizeChannel(wanted);
  const cleanPhone = normalizeIranPhone(phone);
  const chat = getCustomerBaleChat(ownerAccountId, workspaceId, studentId, targetDb);
  const viaBale = channel !== 'sms' && !!chat;
  let status = 'pending';
  let problem = '';
  if (!viaBale && channel === 'bale') { status = 'failed'; problem = 'مشتری هنوز به بازوی بله متصل نشده است'; }
  else if (!viaBale && !cleanPhone) {
    status = 'failed';
    problem = String(phone || '').trim() ? 'شماره موبایل مشتری درست نیست' : 'شماره موبایل ثبت نشده است';
  }
  // پیامک کاوه‌نگار برای شماره ایران است؛ بقیه آماده می‌ماند تا با یک لمس در واتساپ برود.
  else if (!viaBale && !/^09\d{9}$/.test(cleanPhone)) { status = 'manual'; problem = 'شماره خارج از ایران؛ با واتساپ بفرستید'; }
  return { channel, phone: cleanPhone, chat, status, problem };
}

// پیامی که متن و زمانش از پیش آماده است (پیام‌های نوبت در appointmentMessages.js).
function enqueuePrepared(message, targetDb = activeDb()) {
  const { ownerAccountId, eventType, entityId, studentId, studentName = '', messageText, sendAfter, meta = {} } = message;
  const ws = normalizeWorkspaceId(message.workspaceId) || 'default';
  if (message.customerChannelOverride === 'off') return { queued: false, reason: 'customer_opted_out' };
  const to = resolveContact({ ...message, workspaceId: ws }, targetDb);
  targetDb.prepare(`
    UPDATE auto_message_queue SET status='cancelled', error_message='جایگزین شد'
    WHERE owner_account_id=? AND workspace_id=? AND event_type=? AND entity_id=? AND ${WAITING_SQL}
  `).run(String(ownerAccountId), ws, eventType, String(entityId));
  const id = 'am_' + crypto.randomBytes(8).toString('hex');
  targetDb.prepare(`
    INSERT INTO auto_message_queue (
      id, owner_account_id, workspace_id, event_type, entity_id, student_id, student_name, phone, bale_chat_id,
      channel, message_text, send_after, status, error_message, meta_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(id, String(ownerAccountId), ws, eventType, String(entityId), String(studentId || ''), String(studentName || '').slice(0, 120),
    to.phone, to.chat, to.channel, String(messageText || '').slice(0, 1500), sendAfter, to.status, to.problem,
    JSON.stringify({ ...meta, name: String(studentName || 'مشتری').slice(0, 60) }));
  return { queued: to.status !== 'failed', id, status: to.status, channel: to.channel, send_after: sendAfter };
}

// همان پیام منتظر، با شماره، کانال، نام و متن امروز
function refreshPrepared(job, message, targetDb = activeDb()) {
  const ws = normalizeWorkspaceId(message.workspaceId) || 'default';
  const to = resolveContact({ ...message, workspaceId: ws }, targetDb);
  const name = String(message.studentName || '');
  const next = [name.slice(0, 120), to.phone, to.chat, to.channel, String(message.messageText || '').slice(0, 1500),
    message.sendAfter, to.status, to.problem, JSON.stringify({ ...message.meta, name: (name || 'مشتری').slice(0, 60) })];
  const now = [job.student_name, job.phone, job.bale_chat_id, job.channel, job.message_text, job.send_after, job.status, job.error_message, job.meta_json];
  if (next.every((value, i) => value === now[i])) return false;
  return !!targetDb.prepare(`UPDATE auto_message_queue SET student_name=?, phone=?, bale_chat_id=?, channel=?, message_text=?,
    send_after=?, status=?, error_message=?, meta_json=? WHERE id=? AND ${WAITING_SQL}`).run(...next, job.id).changes;
}

function expiresAt(job) {
  try { return Number(JSON.parse(job?.meta_json || '{}').expires_ms) || 0; } catch { return 0; }
}

function markSentByHand({ ownerAccountId, id, nowMs = Date.now() }, targetDb = activeDb()) {
  ensureAutoMessagesSchema(targetDb);
  const job = targetDb.prepare("SELECT * FROM auto_message_queue WHERE id=? AND owner_account_id=? AND status='manual'")
    .get(String(id || ''), String(ownerAccountId));
  if (!job) return { marked: 0, reason: 'not_waiting' };
  if (job.send_after > nowMs) return { marked: 0, reason: 'too_early' };
  if (expiresAt(job) && expiresAt(job) <= nowMs) return { marked: 0, reason: 'expired' };
  return { marked: targetDb.prepare(`
    UPDATE auto_message_queue SET status='sent', sent_channel='whatsapp', error_message='', sent_at=datetime('now')
    WHERE id=? AND status='manual'
  `).run(job.id).changes };
}

function cancelAutoMessages({ ownerAccountId, workspaceId = 'default', id = '', eventType = '', entityId = '' }, targetDb = activeDb()) {
  ensureAutoMessagesSchema(targetDb);
  const ws = normalizeWorkspaceId(workspaceId) || 'default';
  let info;
  if (id) {
    info = targetDb.prepare(`
      UPDATE auto_message_queue
      SET status='cancelled', error_message='لغو توسط کاربر'
      WHERE id=? AND owner_account_id=? AND status IN ('pending','manual')
    `).run(String(id), String(ownerAccountId));
  } else if (eventType && entityId) {
    info = targetDb.prepare(`
      UPDATE auto_message_queue
      SET status='cancelled', error_message='سند مرتبط حذف شد'
      WHERE owner_account_id=? AND workspace_id=? AND event_type=? AND entity_id=? AND status='pending'
    `).run(String(ownerAccountId), ws, String(eventType), String(entityId));
  } else {
    return { cancelled: 0 };
  }
  return { cancelled: Number(info?.changes || 0) };
}

function listQueue(ownerAccountId, workspaceId = 'default', { studentId = '', limit = 30 } = {}, targetDb = activeDb()) {
  ensureAutoMessagesSchema(targetDb);
  const ws = normalizeWorkspaceId(workspaceId) || 'default';
  const lim = Math.max(1, Math.min(100, Number(limit) || 30));
  if (studentId) {
    return targetDb.prepare(`
      SELECT * FROM auto_message_queue
      WHERE owner_account_id=? AND workspace_id=? AND student_id=?
      ORDER BY send_after DESC LIMIT ?
    `).all(String(ownerAccountId), ws, String(studentId), lim);
  }
  return targetDb.prepare(`
    SELECT * FROM auto_message_queue
    WHERE owner_account_id=? AND workspace_id=?
    ORDER BY CASE WHEN status IN ('pending','manual') THEN 0 ELSE 1 END, send_after DESC LIMIT ?
  `).all(String(ownerAccountId), ws, lim);
}

function _cleanLookupToken(val, maxSpaces = 0, maxLen = 40, fallback = '-') {
  const s = String(val || '').replace(/[\r\n\t%]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return fallback;
  const parts = s.split(' ').slice(0, maxSpaces + 1);
  return parts.join(' ').slice(0, maxLen) || fallback;
}

function _parseAmountForLookup(rawAmount) {
  const s = String(rawAmount || '').trim();
  if (!s) return { num: '0', cur: 'تومان' };
  const parts = s.split(/\s+/);
  const num = (parts[0] || '0').replace(/\s+/g, '');
  const cur = (parts.slice(1).join('') || 'تومان').replace(/\s+/g, '');
  return { num: num || '0', cur: cur || 'تومان' };
}

const UNCERTAIN_SMS = 'پاسخ کاملی از سرویس پیامک نرسید؛ شاید پیامک رفته باشد. هزینه برگشت نخورد.';
// این خطاها یعنی اتصال اصلاً برقرار نشده و درخواست به سرویس نرسیده است.
const NEVER_CONNECTED = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT']);

// نتیجه سه حالت دارد: رفت، قطعاً نرفت (خطای معمولی)، نامعلوم (خطا با uncertain).
// هر چه رد صریح سرویس نباشد نامعلوم است؛ هزینه‌اش برنمی‌گردد و دوباره فرستاده نمی‌شود.
async function callKavenegar(url, init, { fetchImpl, timeoutMs, label }) {
  const fn = fetchImpl || fetchImplRef || globalThis.fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const uncertain = () => Object.assign(new Error(UNCERTAIN_SMS), { uncertain: true });
  try {
    let res;
    try { res = await fn(url, { ...init, signal: ctrl.signal }); }
    catch (e) { throw NEVER_CONNECTED.has(e?.cause?.code || e?.code) ? new Error('اتصال به سرویس پیامک برقرار نشد') : uncertain(); }
    let body = null;
    try { body = await res.json(); } catch { /* پایین با وضعیت پاسخ تصمیم گرفته می‌شود */ }
    const status = Number(body?.return?.status) || 0;
    if (status === 200 && res.ok) return true;
    if (status && status !== 200) throw new Error(body.return.message || `${label} (${status})`);
    // بدنه خوانده نشد: کد ۴xx رد قطعی است؛ ۲۰۰ یا خطای ۵xx میانه راه چیزی را ثابت نمی‌کند.
    if (res.status >= 400 && res.status < 500 && res.status !== 408) throw new Error(`${label} (${res.status})`);
    throw uncertain();
  } finally {
    clearTimeout(timer);
  }
}

// قالب‌های جدا در پنل کاوه‌نگار؛ وقتی خط اختصاصی نیست فقط متن تأییدشده همان قالب می‌رود.
function appointmentLookupParams(phone, job, meta, names) {
  if (job.event_type === 'booking') {
    return new URLSearchParams({
      receptor: phone,
      template: meta.changed
        ? (process.env.KAVENEGAR_BOOKING_CHANGE_TEMPLATE || 'tp-booking-change')
        : (process.env.KAVENEGAR_BOOKING_TEMPLATE || 'tp-booking'),
      token: _cleanLookupToken(meta.date, 0, 30), token2: _cleanLookupToken(meta.time, 0, 20), ...names,
    });
  }
  if (job.event_type === 'review') {
    return new URLSearchParams({ receptor: phone, template: process.env.KAVENEGAR_REVIEW_TEMPLATE || 'tp-review',
      token: _cleanLookupToken(meta.code, 0, 30), ...names });
  }
  return null;
}

async function sendKavenegarLookup(phone, job, { apiKey, fetchImpl, timeoutMs = 8000 } = {}) {
  const key = String(apiKey || process.env.KAVENEGAR_API_KEY || '').trim();
  if (!key) throw new Error('کد اتصال کاوه‌نگار روی سرور تنظیم نشده است');
  const template = job.event_type === 'payment'
    ? (process.env.KAVENEGAR_PAYMENT_TEMPLATE || 'tp-payment')
    : (process.env.KAVENEGAR_PURCHASE_TEMPLATE || 'tp-purchase');
  let meta = {};
  try { meta = JSON.parse(job.meta_json || '{}') || {}; } catch {}
  const { num, cur } = _parseAmountForLookup(meta.amount);
  const token = _cleanLookupToken(num, 0, 30, '0');
  const token2 = _cleanLookupToken(cur, 0, 20, 'تومان');
  const token10 = _cleanLookupToken(meta.name || job.student_name, 4, 45, 'مشتری');
  const token20 = _cleanLookupToken(meta.business, 7, 60, 'تیم ما');
  const params = appointmentLookupParams(phone, job, meta, { token10, token20 }) || new URLSearchParams({
    receptor: phone,
    template,
    token,
    token2,
    token10,
    token20,
  });
  const url = `https://api.kavenegar.com/v1/${encodeURIComponent(key)}/verify/lookup.json?${params.toString()}`;
  return callKavenegar(url, { method: 'GET' }, { fetchImpl, timeoutMs, label: 'خطای الگوی کاوه‌نگار' });
}

async function sendKavenegarSms(phone, message, { apiKey, sender, fetchImpl, timeoutMs = 8000 } = {}) {
  const key = String(apiKey || process.env.KAVENEGAR_API_KEY || '').trim();
  if (!key) throw new Error('کد اتصال کاوه‌نگار روی سرور تنظیم نشده است');
  const params = new URLSearchParams({ receptor: phone, message });
  const senderLine = String(sender || process.env.KAVENEGAR_SENDER || '').trim();
  if (senderLine) params.set('sender', senderLine);
  const url = `https://api.kavenegar.com/v1/${encodeURIComponent(key)}/sms/send.json`;
  return callKavenegar(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: params.toString(),
  }, { fetchImpl, timeoutMs, label: 'خطای کاوه‌نگار' });
}

// هزینه پیش از ارسال و در یک دستور کم می‌شود؛ دو ارسال هم‌زمان نمی‌توانند یک اعتبار را دو بار خرج کنند.
function debitWalletForAutoSms(accountId, costToman, studentName, jobId, pages = 1, targetDb = activeDb()) {
  if (costToman <= 0) return true;
  const now = Math.floor(Date.now() / 1000);
  return targetDb.transaction(() => {
    const taken = targetDb.prepare('UPDATE user_wallets SET balance=balance-?, updated_at=? WHERE account_id=? AND balance>=?')
      .run(costToman, now, String(accountId), costToman).changes;
    if (!taken) return false;
    targetDb.prepare(`
      INSERT INTO wallet_transactions (id, account_id, type, amount, description, created_at)
      VALUES (?, ?, 'auto_sms', ?, ?, ?)
    `).run(crypto.randomUUID(), String(accountId), -costToman, `پیامک خودکار (${pages} صفحه) به ${studentName || 'مشتری'} · ${jobId}`, now);
    return true;
  })();
}

function refundWalletForAutoSms(accountId, costToman, studentName, jobId, targetDb = activeDb()) {
  if (costToman <= 0) return;
  const now = Math.floor(Date.now() / 1000);
  targetDb.transaction(() => {
    targetDb.prepare('UPDATE user_wallets SET balance=balance+?, updated_at=? WHERE account_id=?').run(costToman, now, String(accountId));
    targetDb.prepare(`
      INSERT INTO wallet_transactions (id, account_id, type, amount, description, created_at)
      VALUES (?, ?, 'auto_sms_refund', ?, ?, ?)
    `).run(crypto.randomUUID(), String(accountId), costToman, `برگشت هزینه پیامک ناموفق به ${studentName || 'مشتری'} · ${jobId}`, now);
  })();
}

function debitWalletForDirectSms(accountId, costToman, studentName, phone, pages = 1, targetDb = activeDb()) {
  const row0 = targetDb.prepare('SELECT balance FROM user_wallets WHERE account_id=?').get(String(accountId));
  const curBal = row0 ? Number(row0.balance || 0) : 0;
  if (costToman <= 0) return { ok: true, balanceAfter: curBal };
  const now = Math.floor(Date.now() / 1000);
  const tx = targetDb.transaction(() => {
    const row = targetDb.prepare('SELECT balance FROM user_wallets WHERE account_id=?').get(String(accountId));
    const bal = row ? Number(row.balance || 0) : 0;
    if (bal < costToman) return { ok: false, balance: bal };
    const nextBal = bal - costToman;
    targetDb.prepare('UPDATE user_wallets SET balance=balance-?, updated_at=? WHERE account_id=?')
      .run(costToman, now, String(accountId));
    targetDb.prepare(`
      INSERT INTO wallet_transactions (id, account_id, type, amount, description, created_at)
      VALUES (?, ?, 'direct_sms', ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      String(accountId),
      -costToman,
      `پیامک مستقیم (${pages} صفحه) به ${studentName || phone || 'مشتری'}`,
      now
    );
    return { ok: true, balanceAfter: nextBal };
  });
  return tx();
}

function refundWalletForDirectSms(accountId, costToman, studentName, phone, targetDb = activeDb()) {
  if (costToman <= 0) return;
  const now = Math.floor(Date.now() / 1000);
  const tx = targetDb.transaction(() => {
    targetDb.prepare('UPDATE user_wallets SET balance=balance+?, updated_at=? WHERE account_id=?')
      .run(costToman, now, String(accountId));
    targetDb.prepare(`
      INSERT INTO wallet_transactions (id, account_id, type, amount, description, created_at)
      VALUES (?, ?, 'direct_sms_refund', ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      String(accountId),
      costToman,
      `برگشت هزینه پیامک ناموفق به ${studentName || phone || 'مشتری'}`,
      now
    );
  });
  tx();
}

async function sendDirectSms({
  ownerAccountId,
  phone,
  message,
  studentName = '',
  db: customDb,
  fetchImpl,
  apiKey,
  sender,
} = {}) {
  const targetDb = customDb || activeDb();
  const normPhone = normalizeIranPhone(phone);
  if (!/^09\d{9}$/.test(normPhone)) {
    return { ok: false, status: 400, code: 'invalid_phone', error: 'شماره موبایل معتبر نیست (مثال: 09123456789)' };
  }
  const text = String(message || '').trim();
  if (!text) {
    return { ok: false, status: 400, code: 'empty_message', error: 'متن پیامک خالی است' };
  }
  if (text.length > 600) {
    return { ok: false, status: 400, code: 'message_too_long', error: 'متن پیامک نباید بیشتر از ۶۰۰ کاراکتر باشد' };
  }
  const pages = Math.max(1, countSmsPages(text));
  const unitCost = getSmsCostToman(targetDb);
  const costToman = pages * unitCost;
  const isStaging = process.env.TP_ENV === 'staging' && !fetchImpl && !fetchImplRef;

  if (!isStaging && !String(apiKey || process.env.KAVENEGAR_API_KEY || '').trim()) {
    return { ok: false, status: 503, code: 'sms_not_configured', error: 'سرویس پیامک مستقیم (کاوه‌نگار) روی سرور تنظیم نشده است' };
  }

  const debit = debitWalletForDirectSms(ownerAccountId, costToman, studentName, normPhone, pages, targetDb);
  if (!debit.ok) {
    return {
      ok: false,
      status: 402,
      code: 'insufficient_balance',
      error: `موجودی کیف پول کافی نیست (هزینه ${costToman.toLocaleString('en-US')} تومان، موجودی ${Number(debit.balance || 0).toLocaleString('en-US')} تومان)`,
      cost_toman: costToman,
      balance: Number(debit.balance || 0),
      pages,
    };
  }

  if (isStaging) {
    return {
      ok: true,
      status: 200,
      simulated: true,
      phone: normPhone,
      pages,
      cost_toman: costToman,
      balance_after: debit.balanceAfter,
    };
  }

  try {
    await sendKavenegarSms(normPhone, text, { apiKey, sender, fetchImpl });
    return {
      ok: true,
      status: 200,
      simulated: false,
      phone: normPhone,
      pages,
      cost_toman: costToman,
      balance_after: debit.balanceAfter,
    };
  } catch (e) {
    if (e.uncertain) {
      logger.warn('direct_sms_uncertain', { accountId: String(ownerAccountId) });
      return { ok: false, status: 502, code: 'uncertain', error: e.message, refunded: false,
        cost_toman: costToman, balance: debit.balanceAfter, balance_after: debit.balanceAfter };
    }
    try { refundWalletForDirectSms(ownerAccountId, costToman, studentName, normPhone, targetDb); } catch {}
    logger.warn('direct_sms_send_error', { accountId: String(ownerAccountId), error: e.message });
    return {
      ok: false,
      status: 502,
      code: 'provider_error',
      error: `ارسال پیامک ناموفق بود (مبلغ به کیف پول برگشت): ${e.message}`,
      refunded: costToman > 0,
      balance_after: getWalletBalance(ownerAccountId, targetDb),
    };
  }
}

async function deliverJob(job, options = {}) {
  const targetDb = options.db || activeDb();
  const isStaging = process.env.TP_ENV === 'staging' && !options.fetchImpl && !fetchImplRef;
  const tryBale = job.channel === 'bale' || job.channel === 'bale_then_sms';
  const trySms = job.channel === 'sms' || job.channel === 'bale_then_sms';
  let baleError = '';

  if (tryBale) {
    const chatId = String(job.bale_chat_id || '').trim()
      || getCustomerBaleChat(job.owner_account_id, job.workspace_id, job.student_id, targetDb);
    if (chatId) {
      if (isStaging) {
        return { ok: true, sentChannel: 'bale', costToman: 0, note: 'شبیه‌سازی در محیط آزمایشی' };
      }
      try {
        baleCore.ensureBaleSchema();
        const creds = baleCore.getCredentials(job.owner_account_id, job.workspace_id);
        if (!creds || !creds.bot_token) {
          baleError = 'بازوی بله متصل نیست';
        } else {
          await baleCore.baleApi(creds.bot_token, 'sendMessage', {
            chat_id: chatId,
            text: job.message_text,
          });
          return { ok: true, sentChannel: 'bale', costToman: 0 };
        }
      } catch (e) {
        baleError = e.message || 'خطا در ارسال بله';
      }
    } else {
      baleError = 'مشتری هنوز به بازوی بله متصل نشده است';
    }
    if (!trySms) {
      return { ok: false, error: baleError };
    }
  }

  if (trySms) {
    const phone = normalizeIranPhone(job.phone);
    if (!phone) {
      return { ok: false, error: baleError ? `${baleError} و شماره موبایل ثبت نشده` : 'شماره موبایل ثبت نشده است' };
    }
    if (!/^09\d{9}$/.test(phone)) return { ok: false, error: 'پیامک فقط برای موبایل ایران فرستاده می‌شود' };
    const perPageCost = getSmsCostToman(targetDb);
    const pages = Math.max(1, countSmsPages(job.message_text));
    const smsCost = perPageCost * pages;
    if (!debitWalletForAutoSms(job.owner_account_id, smsCost, job.student_name, job.id, pages, targetDb)) {
      return { ok: false, error: `موجودی کیف پول کافی نیست (نیاز به ${smsCost} تومان برای ${pages} صفحه)` };
    }
    if (!isStaging) {
      const senderLine = String(options.kavenegarSender || getSmsSenderLine(targetDb) || '').trim();
      const useDomesticLine = !!senderLine && senderLine !== '0018018949161';
      try {
        if (useDomesticLine) {
          await sendKavenegarSms(phone, job.message_text, {
            apiKey: options.kavenegarApiKey,
            sender: senderLine,
            fetchImpl: options.fetchImpl,
          });
        } else {
          await sendKavenegarLookup(phone, job, {
            apiKey: options.kavenegarApiKey,
            fetchImpl: options.fetchImpl,
          });
        }
      } catch (e) {
        if (e.uncertain) return { ok: false, costToman: smsCost, error: e.message };
        refundWalletForAutoSms(job.owner_account_id, smsCost, job.student_name, job.id, targetDb);
        return { ok: false, error: e.message || 'خطا در ارسال پیامک' };
      }
    }
    return { ok: true, sentChannel: 'sms', costToman: smsCost, pages };
  }

  return { ok: false, error: 'کانال ارسال نامعتبر است' };
}

async function processDueAutoMessages(options = {}) {
  const targetDb = options.db || activeDb();
  ensureAutoMessagesSchema(targetDb);
  const nowMs = options.nowMs ?? Date.now();
  const limit = Math.max(1, Math.min(50, Number(options.limit) || 10));

  const beforeSend = options.beforeSend || require('./appointmentMessages').beforeSend;
  const expire = targetDb.prepare("UPDATE auto_message_queue SET status='cancelled', error_message='زمان فرستادنش گذشت' WHERE id=? AND status IN ('pending','manual')");
  for (const job of targetDb.prepare("SELECT id, meta_json FROM auto_message_queue WHERE status='manual' AND send_after <= ?").all(nowMs)) {
    if (expiresAt(job) && expiresAt(job) <= nowMs) expire.run(job.id);
  }

  const due = targetDb.prepare(`
    SELECT * FROM auto_message_queue
    WHERE status='pending' AND send_after <= ?
    ORDER BY send_after ASC LIMIT ?
  `).all(nowMs, limit);

  const results = [];
  const fresh = targetDb.prepare("SELECT * FROM auto_message_queue WHERE id=? AND status='pending' AND send_after <= ?");
  for (const { id: dueId } of due) {
    if (!fresh.get(dueId, nowMs)) continue;
    // رضایت، شماره و زمان نوبت همین حالا از داده سرور دوباره خوانده می‌شود. اگر خوانده نشد، پیام در صف می‌ماند.
    try { await beforeSend(fresh.get(dueId, nowMs), { target: targetDb, nowMs }); }
    catch (e) {
      logger.warn('auto_message_check_failed', { id: dueId, error: e.message });
      // پنج دقیقه عقب می‌رود تا جلوی پیام بقیه حساب‌ها را نگیرد.
      targetDb.prepare("UPDATE auto_message_queue SET send_after=? WHERE id=? AND status='pending'").run(nowMs + 5 * 60 * 1000, dueId);
      continue;
    }
    const job = fresh.get(dueId, nowMs);
    if (!job) continue;
    if (expiresAt(job) && expiresAt(job) <= nowMs) { expire.run(job.id); continue; }
    const claimed = targetDb.prepare(
      "UPDATE auto_message_queue SET status='sending' WHERE id=? AND status='pending'"
    ).run(job.id);
    if (!claimed.changes) continue;

    try {
      const res = await deliverJob(job, options);
      if (res.ok) {
        targetDb.prepare(`
          UPDATE auto_message_queue
          SET status='sent', sent_channel=?, cost_toman=?, error_message=?, sent_at=datetime('now')
          WHERE id=?
        `).run(res.sentChannel, Number(res.costToman || 0), String(res.note || ''), job.id);
      } else {
        targetDb.prepare(`
          UPDATE auto_message_queue
          SET status='failed', cost_toman=?, error_message=?, sent_at=datetime('now')
          WHERE id=?
        `).run(Number(res.costToman || 0), String(res.error || 'خطای نامشخص').slice(0, 240), job.id);
      }
      results.push({ id: job.id, ...res });
    } catch (e) {
      logger.warn('auto_message_deliver_error', { id: job.id, error: e.message });
      targetDb.prepare(`
        UPDATE auto_message_queue
        SET status='failed', error_message=?, sent_at=datetime('now')
        WHERE id=?
      `).run(String(e.message || 'خطای داخلی').slice(0, 240), job.id);
      results.push({ id: job.id, ok: false, error: e.message });
    }
  }
  return results;
}

module.exports = {
  DEFAULT_SMS_COST_TOMAN,
  DEFAULT_PURCHASE_TEMPLATE,
  DEFAULT_PAYMENT_TEMPLATE,
  VALID_DELAYS,
  setAutoMessagesDb,
  setAutoMessagesFetch,
  ensureAutoMessagesSchema,
  getSmsCostToman,
  countSmsPages,
  getWalletBalance,
  normalizeIranPhone,
  getSettings,
  saveSettings,
  saveCustomerBaleChat,
  getCustomerBaleChat,
  renderAutoMessageText,
  enqueueAutoMessage,
  enqueuePrepared,
  refreshPrepared,
  WAITING_SQL,
  markSentByHand,
  cancelAutoMessages,
  listQueue,
  processDueAutoMessages,
  sendDirectSms,
};
