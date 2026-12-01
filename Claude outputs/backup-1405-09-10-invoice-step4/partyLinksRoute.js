'use strict';
const db = require('../config/database');
const requireAuth = require('../middleware/auth');
const { publicBaseUrl } = require('../utils/balePayCore');
const { isWorkspaceActive } = require('../utils/workspaceTrash');
const { createPartyLinksRouter } = require('./partyLinks');

module.exports = createPartyLinksRouter({ db, requireAuth, publicBaseUrl, isWorkspaceActive });
