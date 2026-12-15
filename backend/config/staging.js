'use strict';

const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

const DATA_ROOT = '/home/pachim/teampulse-staging-data';
const ORIGIN = 'https://staging.teampulse.ir';
const ENV_FILE = path.join(__dirname, '..', '.env.staging');
const PROC_ROOT = '/proc';
const RUNTIME_GUARD = '.runtime.lock.guard';
const RUNTIME_SCRIPTS = new Set(['staging-server.js', 'seed-staging.js', 'reset-staging.js']);
const SECRET_KEYS = ['JWT_SECRET', 'TOKEN_ENCRYPTION_KEY', 'OTP_SECRET'];
const PATHS = {
  DB_PATH: 'database/teampulse.db',
  STORAGE_ROOT: 'files',
  LOG_DIR: 'logs',
  DB_SNAPSHOT_DIR: 'snapshots',
  PURGED_BACKUP_DIR: 'purged-accounts',
  TMPDIR: 'tmp',
};
const FIXED = {
  HOST: '127.0.0.1', PORT: '3002', NODE_ENV: 'production',
  STORAGE_DRIVER: 'local', ALLOWED_ORIGINS: ORIGIN, CORS_ORIGINS: ORIGIN,
  PUBLIC_BASE_URL: ORIGIN, APP_URL: ORIGIN,
};
const EXTERNAL = /^(?:KAVENEGAR_|SMS_|SMTP(?:_|$)|MAIL_|EMAIL_|BALE_|GOOGLE_|GDRIVE_|GCAL_|OPENAI_|VAPID_|PUSH_|WEB_PUSH_|S3_|AWS_|R2_|DATABASE_URL$)/i;
let loaded;

function isStaging() {
  return process.env.TP_ENV === 'staging';
}

function assertSafePath(target, root = DATA_ROOT, { allowRoot = false } = {}) {
  const relative = path.relative(root, target);
  if (!path.isAbsolute(target) || (!relative && !allowRoot) ||
      relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw new Error('Staging data path must be inside the staging data directory');
  }
  for (let current = path.resolve(target); ; current = path.dirname(current)) {
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (stat && (stat.isSymbolicLink() || (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1)))) {
      throw new Error('Staging data paths cannot contain links or special files');
    }
    if (stat && fs.realpathSync(current) !== current) throw new Error('Staging data path is not canonical');
    if (current === path.dirname(current)) break;
  }
  return target;
}

function resolveStagingConfig(fileEnv, inherited = {}, root = DATA_ROOT) {
  const allowed = new Set(['TP_ENV', ...SECRET_KEYS, ...Object.keys(FIXED), ...Object.keys(PATHS)]);
  for (const source of [fileEnv, inherited]) {
    for (const [key, value] of Object.entries(source)) {
      if (value && EXTERNAL.test(key)) throw new Error('External setting is forbidden in staging: ' + key);
    }
    for (const [key, expected] of Object.entries(FIXED)) {
      if (source[key] && source[key] !== expected) throw new Error('Unsafe staging setting: ' + key);
    }
    for (const key of Object.keys(PATHS)) {
      if (source[key] && (source === fileEnv || key !== 'TMPDIR')) assertSafePath(source[key], root);
    }
  }
  for (const key of Object.keys(fileEnv)) {
    if (!allowed.has(key) && fileEnv[key]) throw new Error('Unsupported staging setting: ' + key);
  }
  if (fileEnv.TP_ENV && fileEnv.TP_ENV !== 'staging') throw new Error('Expected TP_ENV=staging');
  const settings = { TP_ENV: 'staging', ...FIXED };
  for (const key of SECRET_KEYS) {
    if (!fileEnv[key]?.trim()) throw new Error('Missing staging security setting: ' + key);
    settings[key] = fileEnv[key];
  }
  for (const [key, name] of Object.entries(PATHS)) {
    settings[key] = assertSafePath(fileEnv[key] || path.join(root, name), root);
    const stat = fs.statSync(settings[key], { throwIfNoEntry: false });
    if (stat && (key === 'DB_PATH' ? !stat.isFile() : !stat.isDirectory())) {
      throw new Error('Wrong staging path type: ' + key);
    }
  }
  for (const suffix of ['-wal', '-shm', '-journal']) assertSafePath(settings.DB_PATH + suffix, root);
  return settings;
}

function validateDataTree(dir, root = DATA_ROOT) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const target = assertSafePath(path.join(dir, entry.name), root);
    if (entry.isDirectory()) validateDataTree(target, root);
  }
}

function loadStagingEnv() {
  if (!isStaging()) throw new Error('This command requires TP_ENV=staging');
  if (loaded) return loaded;
  const stat = fs.lstatSync(ENV_FILE, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.nlink !== 1) throw new Error('Expected a regular backend/.env.staging file');
  const settings = resolveStagingConfig(dotenv.parse(fs.readFileSync(ENV_FILE)), process.env);
  if (fs.existsSync(DATA_ROOT)) validateDataTree(DATA_ROOT);
  // Only application settings from the staging file and fixed staging defaults are used.
  for (const name of Object.keys(process.env)) {
    if (/^(?:DB_|LOG_|JWT_|OTP_|TOKEN_ENCRYPTION_|STORAGE_|PURGED_|SPEECH_|PROTECTED_|TEAMPULSE_)/.test(name)) {
      delete process.env[name];
    }
  }
  Object.assign(process.env, settings);
  loaded = settings;
  return settings;
}

function linuxProcess(pid) {
  if (!fs.existsSync(PROC_ROOT)) return null;
  const proc = path.join(PROC_ROOT, String(pid));
  try {
    const stat = fs.readFileSync(path.join(proc, 'stat'), 'utf8');
    const fields = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
    if (fields[0] === 'Z' || fields[0] === 'X') return { related: false };
    const boot = fs.readFileSync(path.join(PROC_ROOT, 'sys/kernel/random/boot_id'), 'utf8').trim();
    const args = fs.readFileSync(path.join(proc, 'cmdline'), 'utf8').split('\0');
    return {
      identity: boot + ':' + fields[19],
      related: /^node(?:\.exe)?$/i.test(path.basename(args[0])) &&
        args.slice(1).some(arg => RUNTIME_SCRIPTS.has(path.basename(arg))),
    };
  } catch (error) {
    if (error.code === 'ENOENT' && !fs.existsSync(proc)) return { related: false };
    throw error;
  }
}

function isRuntimeOwnerAlive(owner, modifiedAt) {
  if (!Number.isSafeInteger(owner?.pid) || owner.pid <= 0) throw new Error('Invalid staging .runtime.lock owner');
  try {
    process.kill(owner.pid, 0);
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    if (error.code !== 'EPERM') throw error;
  }
  const runtime = linuxProcess(owner.pid);
  // Without procfs, an existing live PID is treated as an owner.
  if (!runtime) return true;
  if (!runtime.related) return false;
  if (owner.identity) return owner.identity === runtime.identity;
  // A legacy PID file has no boot ID. Its mtime can still rule out an earlier boot.
  const bootTime = fs.readFileSync(path.join(PROC_ROOT, 'stat'), 'utf8').match(/^btime (\d+)$/m);
  return !bootTime || modifiedAt >= Number(bootTime[1]) * 1000;
}

function readRuntimeLock(file) {
  try { return fs.readFileSync(assertSafePath(file), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function withStagingDataLock() {
  loadStagingEnv();
  assertSafePath(DATA_ROOT, DATA_ROOT, { allowRoot: true });
  fs.mkdirSync(DATA_ROOT, { recursive: true, mode: 0o700 });
  const lock = path.join(DATA_ROOT, '.runtime.lock');
  const pending = path.join(DATA_ROOT, '.runtime.lock.pending');
  const guard = assertSafePath(path.join(DATA_ROOT, RUNTIME_GUARD));
  fs.closeSync(fs.openSync(guard, 'a', 0o600));
  // An OS-backed SQLite lock serializes stale-owner checks and is released on process death.
  const Database = require('better-sqlite3');
  const mutex = new Database(guard, { timeout: 0 });
  let ownerText;
  try {
    mutex.exec('BEGIN IMMEDIATE');
    const previous = readRuntimeLock(lock);
    if (previous !== null) {
      // Older versions wrote only the PID.
      const owner = /^\d+$/.test(previous.trim()) ? { pid: Number(previous) } : JSON.parse(previous);
      if (isRuntimeOwnerAlive(owner, fs.statSync(lock).mtimeMs)) {
        throw new Error('Staging .runtime.lock is held by PID ' + owner.pid);
      }
    }
    const identity = linuxProcess(process.pid)?.identity;
    ownerText = JSON.stringify({ pid: process.pid, identity, token: require('node:crypto').randomUUID() }) + '\n';
    fs.writeFileSync(assertSafePath(pending), ownerText, { mode: 0o600 });
    fs.renameSync(pending, lock);
  } catch (error) {
    mutex.close();
    if (error.code?.startsWith('SQLITE_BUSY')) throw new Error('Staging .runtime.lock is in use');
    throw error;
  }
  process.once('exit', () => {
    try {
      if (readRuntimeLock(lock) === ownerText) fs.unlinkSync(lock);
    } finally { mutex.close(); }
  });
  return lock;
}

function withStagingBanner(html) {
  const banner = '<div role="note" style="position:fixed;inset:0 0 auto;z-index:2147483640;padding:4px;text-align:center;background:#ffd166;color:#201300;font-weight:bold">نسخه آزمایشی</div>';
  return html.replace(/<body\b[^>]*>/i, body => body + banner);
}

module.exports = { DATA_ROOT, ORIGIN, RUNTIME_GUARD, isStaging, assertSafePath, resolveStagingConfig, loadStagingEnv, withStagingDataLock, withStagingBanner };
