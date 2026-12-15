'use strict';

process.env.TP_ENV = 'staging';
const fs = require('node:fs');
const path = require('node:path');
const { loadStagingEnv, withStagingDataLock } = require('./config/staging');

const config = loadStagingEnv();
if (process.argv.includes('--check-config')) process.exit(0);
withStagingDataLock();
process.once('SIGTERM', () => process.exit(0));
process.once('SIGINT', () => process.exit(0));
process.umask(0o077);
for (const dir of [path.dirname(config.DB_PATH), config.STORAGE_ROOT, config.LOG_DIR,
  config.DB_SNAPSHOT_DIR, config.PURGED_BACKUP_DIR, config.TMPDIR]) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
module.exports = require('./server');
