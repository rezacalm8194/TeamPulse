'use strict';
const db = require('../config/database');
const requireAuth = require('../middleware/auth');
const { isWorkspaceActive } = require('../utils/workspaceTrash');
const { publicBaseUrl } = require('../utils/balePayCore');
const { createSharedTasksRouter, processSharedReminders } = require('./sharedTasks');

function push(accountId, workspaceId, title, body, options) {
  const reminders = require('./reminders');
  if (typeof reminders.pushToOwner !== 'function') return Promise.resolve({ sent: 0 });
  return reminders.pushToOwner(accountId, workspaceId, title, body, options);
}

module.exports = createSharedTasksRouter({ db, requireAuth, isWorkspaceActive, push, publicBaseUrl });

// یادآوری کار مشترک برای همکاران؛ هر دقیقه. در تست‌ها (NODE_ENV=test) اجرا نمی‌شود.
if (process.env.NODE_ENV !== 'test') {
  let running = false;
  setInterval(() => {
    if (running) return;
    running = true;
    processSharedReminders(db, push).catch(() => {}).finally(() => { running = false; });
  }, 60 * 1000).unref();
}
