const path = require('path');
if (process.env.TP_ENV === 'staging') require('../config/staging').loadStagingEnv();
else require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const Database = require('better-sqlite3');

const dbPath = path.resolve(__dirname, '..', process.env.DB_PATH || './database/teampulse.db');

const db = new Database(dbPath);
if (process.env.TP_ENV === 'staging' &&
    !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='accounts'").get()) {
  db.exec(require('node:fs').readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8'));
}
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('journal_size_limit = 67108864');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

module.exports = db;
