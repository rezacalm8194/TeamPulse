'use strict';
const db = require('../config/database');
const requireAuth = require('../middleware/auth');
const { isWorkspaceActive } = require('../utils/workspaceTrash');
const { publicBaseUrl } = require('../utils/balePayCore');
const { createSharedTasksRouter, processSharedReminders } = require('./sharedTasks');
const { createInviteDelivery } = require('../utils/inviteDelivery');

// پیامک/ایمیل دعوت برای غیرعضوها؛ بدون این متغیرها خاموش است.
const delivery = createInviteDelivery({
  kavenegarApiKey: process.env.KAVENEGAR_API_KEY,
  smsTemplate: process.env.KAVENEGAR_INVITE_TEMPLATE,
  smtpUrl: process.env.SMTP_URL,
  mailFrom: process.env.MAIL_FROM,
});

function push(accountId, workspaceId, title, body, options) {
  if (process.env.TP_ENV === 'staging') return Promise.resolve({ sent: 0 });
  const reminders = require('./reminders');
  if (typeof reminders.pushToOwner !== 'function') return Promise.resolve({ sent: 0 });
  return reminders.pushToOwner(accountId, workspaceId, title, body, options);
}

module.exports = createSharedTasksRouter({ db, requireAuth, isWorkspaceActive, push, publicBaseUrl, delivery });

// یادآوری کار مشترک برای همکاران؛ هر دقیقه. در تست‌ها (NODE_ENV=test) اجرا نمی‌شود.
if (process.env.NODE_ENV !== 'test' && process.env.TP_ENV !== 'staging') {
  let running = false;
  setInterval(() => {
    if (running) return;
    running = true;
    processSharedReminders(db, push).catch(() => {}).finally(() => { running = false; });
  }, 60 * 1000).unref();
}
