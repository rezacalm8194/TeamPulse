'use strict';
const db = require('../config/database');
const requireAuth = require('../middleware/auth');
const { publicBaseUrl } = require('../utils/balePayCore');
const { isWorkspaceActive } = require('../utils/workspaceTrash');
const { createPartyLinksRouter } = require('./partyLinks');

// push از reminders.js (همان نمونه‌ی ماژول که server.js لود کرده) — تنبل تا ترتیب لود مهم نباشد.
function push(accountId, workspaceId, title, body, options) {
  if (process.env.TP_ENV === 'staging') return Promise.resolve({ sent: 0 });
  const reminders = require('./reminders');
  if (typeof reminders.pushToOwner !== 'function') return Promise.resolve({ sent: 0 });
  return reminders.pushToOwner(accountId, workspaceId, title, body, options);
}

module.exports = createPartyLinksRouter({ db, requireAuth, publicBaseUrl, isWorkspaceActive, push });
