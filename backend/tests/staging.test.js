'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const Database = require('better-sqlite3');
const { fixture, USERS } = require('../scripts/seed-staging');
const { partyBalances, snapshot } = require('../scripts/staging-balances');
const { resolveStagingConfig } = require('../config/staging');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const secrets = { JWT_SECRET: 'synthetic-jwt', TOKEN_ENCRYPTION_KEY: 'synthetic-box', OTP_SECRET: 'synthetic-otp' };

function client(hostname, fetch) {
  const app = read('app.js');
  const source = app.slice(app.indexOf("const _PUBLIC_API_ORIGIN ="), app.indexOf('function _apiErrorMessage(')) +
    app.slice(app.indexOf('async function _apiFetch('), app.indexOf('async function _compressedJsonRequestBody('));
  const win = { location: { hostname, protocol: 'https:', origin: 'https://' + hostname } };
  const ctx = vm.createContext({
    window: win, fetch, Response, URL, AbortController, setTimeout: fn => setTimeout(fn, 1),
    clearTimeout, console: { warn() {} }, _sbSession: { token: 'fake' }, _authTokenUsable: () => true,
    _tpBrowserOffline: () => false, _tpIsPublicAuthPath: () => false, _tpMarkNetworkFailure() {}, _tpNoteServerClock() {},
  });
  vm.runInContext(source, ctx);
  return ctx;
}

test('staging timeouts, network errors, server failures and absolute production URLs stay isolated', async () => {
  for (const fail of ['timeout', 'network', '500']) {
    const calls = [];
    const ctx = client('staging.teampulse.ir', (url, opts) => {
      calls.push(url);
      assert.equal(opts.redirect, 'error');
      if (fail === 'timeout') return new Promise((_, reject) => {
        opts.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
      });
      if (fail === 'network') throw new TypeError('Failed to fetch');
      return new Response(null, { status: 500 });
    });
    assert.equal(ctx._tpIsStaging(), true);
    assert.equal((await ctx._apiFetch('/api/status')).status, fail === '500' ? 500 : 503);
    assert.equal((await ctx._apiFetch('https://teampulse.ir/api/status')).status, 403);
    assert.ok(calls.length);
    assert.ok(calls.every(url => url === 'https://staging.teampulse.ir/api/status'));
  }
});

test('the production origin and pre-existing fallback behavior are preserved', async () => {
  for (const [host, expected] of [['teampulse.ir', ['teampulse.ir', 'teampulse.ir']],
    ['other.teampulse.ir', ['other.teampulse.ir', 'teampulse.ir']], ['staging.teampulse.ir.example', ['staging.teampulse.ir.example', 'teampulse.ir']]]) {
    const calls = [];
    const ctx = client(host, url => {
      calls.push(new URL(url).hostname);
      if (calls.length === 1) throw new DOMException('Aborted', 'AbortError');
      return new Response(null, { status: 200 });
    });
    assert.equal(ctx._tpIsStaging(), false);
    assert.equal((await ctx._apiFetch('/api/test')).status, 200);
    assert.deepEqual(calls, expected);
  }
  assert.equal(client('localhost')._tpApiOrigin(), 'https://teampulse.ir');
  assert.match(read('app.html'), /id="tp-staging-banner"[^>]*hidden/);
  assert.match(read('app.js'), /if \(_tpIsStaging\(\)\) \{\s*document\.body\.classList\.add\('tp-staging'\)/);
});

test('staging rejects outside paths, links, missing security values, and inherited integration settings', t => {
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tp-config-')));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const root = path.join(temp, 'staging');
  fs.mkdirSync(root);
  for (const key of ['DB_PATH', 'STORAGE_ROOT', 'LOG_DIR', 'DB_SNAPSHOT_DIR', 'PURGED_BACKUP_DIR', 'TMPDIR']) {
    assert.throws(() => resolveStagingConfig({ ...secrets, [key]: path.join(temp, 'outside') }, {}, root), /inside/);
  }
  for (const key of ['KAVENEGAR_API_KEY', 'SMTP_URL', 'BALE_BOT_TOKEN', 'GOOGLE_OAUTH_CLIENT_ID', 'OPENAI_API_KEY', 'VAPID_PRIVATE_KEY']) {
    assert.throws(() => resolveStagingConfig({ ...secrets, [key]: 'fixture' }, {}, root), /forbidden/);
    assert.throws(() => resolveStagingConfig(secrets, { [key]: 'fixture' }, root), /forbidden/);
  }
  assert.throws(() => resolveStagingConfig({ ...secrets, JWT_SECRET: '' }, secrets, root), /JWT_SECRET/);
  assert.throws(() => resolveStagingConfig({ ...secrets, HOST: '0.0.0.0' }, {}, root), /HOST/);
  assert.throws(() => resolveStagingConfig({ ...secrets, PORT: '3001' }, {}, root), /PORT/);
  const outside = path.join(temp, 'outside');
  const linked = path.join(root, 'linked');
  fs.writeFileSync(outside, 'marker');
  if (process.platform !== 'win32') {
    fs.linkSync(outside, linked);
  } else {
    // Managed Windows sandboxes can forbid creating links. Simulate the filesystem stat.
    fs.writeFileSync(linked, 'marker');
    const lstat = fs.lstatSync;
    t.mock.method(fs, 'lstatSync', (file, opts) => {
      const stat = lstat(file, opts);
      if (file === linked) stat.nlink = 2;
      return stat;
    });
  }
  assert.throws(() => resolveStagingConfig({ ...secrets, DB_PATH: linked }, {}, root), /links/);
});

test('production and staging PID patterns cannot select the other entry point', () => {
  const prod = read('scripts/pachim-deploy.sh').match(/-f '([^']+)'/)[1];
  const stage = read('scripts/pachim-deploy-staging.sh').match(/-fx '([^']+)'/)[1];
  const production = '/usr/bin/node backend/server.js';
  const staging = '/usr/bin/node backend/staging-server.js';
  assert.match(production, new RegExp(prod));
  assert.doesNotMatch(staging, new RegExp(prod));
  assert.match(staging, new RegExp('^' + stage + '$'));
  assert.doesNotMatch(production, new RegExp('^' + stage + '$'));
});

function isolated(t) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tp-staging-')));
  const backend = path.join(tmp, 'backend');
  const data = path.join(tmp, 'staging-data');
  fs.mkdirSync(backend);
  for (const folder of ['config', 'middleware', 'routes', 'scripts', 'utils']) {
    fs.cpSync(path.join(root, 'backend', folder), path.join(backend, folder), { recursive: true });
  }
  fs.mkdirSync(path.join(backend, 'database'));
  for (const file of ['server.js', 'staging-server.js', 'database/schema.sql']) {
    fs.copyFileSync(path.join(root, 'backend', file), path.join(backend, file));
  }
  for (const file of ['app.html', 'app.js', 'app-allocations.js', 'app-banksms.js', 'app-guide.js', 'privacy.html']) fs.copyFileSync(path.join(root, file), path.join(tmp, file));
  const config = path.join(backend, 'config', 'staging.js');
  fs.writeFileSync(config, fs.readFileSync(config, 'utf8')
    .replace("'/home/pachim/teampulse-staging-data'", JSON.stringify(data)));
  const env = { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT,
    NODE_PATH: path.join(root, 'backend', 'node_modules'), TP_ENV: 'staging' };
  const production = path.join(tmp, 'production.db');
  fs.writeFileSync(production, 'production surrogate');
  fs.writeFileSync(path.join(backend, '.env'), 'OPENAI_API_KEY=prod-poison\nDB_PATH=' + production + '\n');
  const envPath = path.join(backend, '.env.staging');
  fs.writeFileSync(envPath, Object.entries(secrets).map(([k, v]) => k + '=' + v).join('\n'));
  const invoke = (...args) => spawnSync(process.execPath, args, { cwd: tmp, env, encoding: 'utf8', timeout: 20000 });
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  return { tmp, data, envPath, env, invoke, production };
}

test('staging guard stops before SQLite, ignores .env, and seeded balances are stable across reads', async t => {
  const { tmp, data, envPath, env, invoke, production } = isolated(t);
  fs.appendFileSync(envPath, '\nDB_PATH=' + production + '\n');
  const rejected = invoke('backend/staging-server.js');
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /inside the staging data/);
  assert.equal(fs.existsSync(data), false);
  fs.writeFileSync(envPath, Object.entries(secrets).map(([k, v]) => k + '=' + v).join('\n'));
  const checked = invoke('backend/staging-server.js', '--check-config');
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(fs.existsSync(data), false);
  const seeded = invoke('backend/scripts/seed-staging.js');
  assert.equal(seeded.status, 0, seeded.stderr);
  const auth = JSON.parse(fs.readFileSync(path.join(data, 'credentials.json'), 'utf8'));
  assert.equal(auth.length, 3);
  assert.equal(new Set(auth.map(row => row.password)).size, 3);
  assert.ok(auth.every(row => !seeded.stdout.includes(row.password) && !seeded.stderr.includes(row.password)));
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(data, 'credentials.json')).mode & 0o777, 0o600);
  const dbPath = path.join(data, 'database', 'teampulse.db');
  const db = new Database(dbPath, { readonly: true });
  let before;
  try {
    before = snapshot(db, 14050924);
    assert.deepEqual(before.workspaces[0].parties, partyBalances(fixture(), 14050924));
    assert.deepEqual(db.prepare('SELECT permissions FROM team_access_grants ORDER BY staff_id').all()
      .map(row => JSON.parse(row.permissions)), USERS.slice(1).map(u => u.permissions));
  } finally { db.close(); }
  assert.equal(before.workspaces[0].parties.length, 11);
  assert.equal(fixture().package_types.length, 20);
  assert.equal(invoke('backend/scripts/staging-balances.js', 'capture').status, 0);

  const shim = path.join(tmp, 'listener.cjs');
  fs.writeFileSync(shim, [
    'const fs = require("node:fs"); const read = fs.readFileSync;',
    'fs.readFileSync = function(file, ...args) {',
    '  if (typeof file === "string" && require("node:path").basename(file) === ".env") throw Error("production .env read");',
    '  return read.call(this, file, ...args);',
    '};',
    'const express = require("express"); const listen = express.application.listen;',
    'express.application.listen = function(port, host, cb) {',
    '  if (port !== "3002" || host !== "127.0.0.1") throw Error("unsafe binding");',
    '  return listen.call(this, 0, host, function() { console.log("TP_PORT=" + this.address().port); cb(); });',
    '};',
  ].join('\n'));
  const child = spawn(process.execPath, ['-r', shim, 'backend/staging-server.js'],
    { cwd: tmp, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { output += chunk; });
  try {
    const port = await new Promise((resolve, reject) => {
      let stdout = '';
      const timer = setTimeout(() => reject(new Error('Staging test startup timeout: ' + output)), 15000);
      child.stdout.setEncoding('utf8').on('data', chunk => {
        stdout += chunk;
        const mm = stdout.match(/TP_PORT=(\d+)/);
        if (mm) { clearTimeout(timer); resolve(mm[1]); }
      });
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Staging test exited ' + code + ': ' + output)); });
    });
    const base = 'http://127.0.0.1:' + port;
    const health = await fetch(base + '/api/health');
    assert.equal((await health.json()).environment, 'staging');
    assert.equal(health.headers.get('x-robots-tag'), 'noindex, nofollow');
    const page = await fetch(base + '/app');
    assert.match(page.headers.get('content-security-policy'), /connect-src 'self';/);
    assert.match(await page.text(), /نسخه آزمایشی/);
    for (const route of ['/api/auth/register', '/api/auth/google/link', '/api/auth/login/phone/request', '/api/google/calendar/status',
      '/api/wallet/bale-topup', '/api/bale/credentials', '/api/reminders/vapid-key', '/api/speech/ping']) {
      assert.equal((await fetch(base + route, { method: 'POST' })).status, 403, route);
    }
    const login = await fetch(base + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(auth[0]),
    });
    assert.equal(login.status, 200, await login.clone().text());
    assert.equal(invoke('backend/scripts/staging-balances.js', 'compare').status, 0);
    const resetWhileRunning = invoke('backend/scripts/reset-staging.js', '--confirm-staging-reset');
    assert.notEqual(resetWhileRunning.status, 0);
    assert.match(resetWhileRunning.stderr, /\.runtime\.lock/);
    assert.equal(invoke('backend/scripts/staging-balances.js', 'compare').status, 0);
  } finally {
    if (child.exitCode == null && child.signalCode == null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }
  assert.equal(fs.readFileSync(production, 'utf8'), 'production surrogate');
});

test('stale staging locks recover from dead and unrelated PIDs and from PID reuse across boots', t => {
  const { tmp, data, invoke } = isolated(t);
  const proc = path.join(tmp, 'proc');
  const current = path.join(proc, String(process.pid));
  const bootFile = path.join(proc, 'sys/kernel/random/boot_id');
  fs.mkdirSync(path.dirname(bootFile), { recursive: true });
  fs.mkdirSync(current, { recursive: true });
  fs.mkdirSync(data);
  fs.writeFileSync(bootFile, 'current-boot\n');
  fs.writeFileSync(path.join(proc, 'stat'), 'btime ' + Math.floor(Date.now() / 1000) + '\n');
  const fields = Array(20).fill('0');
  fields[0] = 'S';
  fields[19] = '12345';
  fs.writeFileSync(path.join(current, 'stat'), String(process.pid) + ' (node) ' + fields.join(' '));
  const cmd = path.join(current, 'cmdline');
  fs.writeFileSync(cmd, '/usr/bin/node\0unrelated.js\0');
  const config = path.join(tmp, 'backend/config/staging.js');
  fs.writeFileSync(config, fs.readFileSync(config, 'utf8').replace("const PROC_ROOT = '/proc';",
    'const PROC_ROOT = ' + JSON.stringify(proc) + ';'));
  const lock = path.join(data, '.runtime.lock');
  const acquire = () => invoke('-e', 'require("./backend/config/staging").withStagingDataLock()');

  const done = invoke('-p', 'process.pid');
  assert.equal(done.status, 0, done.stderr);
  fs.writeFileSync(lock, done.stdout.trim());
  assert.equal(acquire().status, 0);
  assert.equal(fs.existsSync(lock), false);

  fs.writeFileSync(lock, String(process.pid));
  assert.equal(acquire().status, 0, 'live unrelated process should not own the lock');
  assert.equal(fs.existsSync(lock), false);

  fs.writeFileSync(cmd, '/usr/bin/node\0backend/staging-server.js\0');
  const actual = { pid: process.pid, identity: 'current-boot:12345' };
  fs.writeFileSync(lock, JSON.stringify(actual));
  assert.match(acquire().stderr, /held by PID/);
  assert.deepEqual(JSON.parse(fs.readFileSync(lock, 'utf8')), actual);

  fs.writeFileSync(lock, JSON.stringify({ ...actual, identity: 'previous-boot:12345' }));
  assert.equal(acquire().status, 0, 'the same PID and ticks from an earlier boot should not block startup');
  fs.writeFileSync(lock, JSON.stringify({ ...actual, identity: 'current-boot:555' }));
  assert.equal(acquire().status, 0, 'a reused PID within the same boot should not block startup');
  fs.writeFileSync(lock, String(process.pid));
  fs.utimesSync(lock, new Date(0), new Date(0));
  assert.equal(acquire().status, 0, 'a legacy PID file created before the current boot is stale');
});

test('one concurrent staging runtime holds the lock, SIGKILL permits restart, and exit preserves a different owner', async t => {
  const { tmp, data, env, invoke } = isolated(t);
  const lock = path.join(data, '.runtime.lock');
  const children = [];
  function start() {
    const child = spawn(process.execPath, ['-e',
      'require("./backend/config/staging").withStagingDataLock(); process.stdout.write("LOCKED\\n"); process.stdin.resume()'],
    { cwd: tmp, env, stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(child);
    let output = '';
    const outcome = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Runtime lock test timeout: ' + output)), 15000);
      child.stderr.setEncoding('utf8').on('data', chunk => { output += chunk; });
      child.stdout.setEncoding('utf8').once('data', chunk => {
        if (chunk.includes('LOCKED')) { clearTimeout(timer); resolve({ child, won: true }); }
      });
      child.once('exit', code => { clearTimeout(timer); resolve({ child, won: false, code, output }); });
    });
    return outcome;
  }
  async function stop(child, signal) {
    if (child.exitCode != null || child.signalCode != null) return;
    const exited = once(child, 'exit');
    if (signal) child.kill(signal);
    else child.stdin.end();
    await exited;
  }

  try {
    const first = await Promise.all([start(), start()]);
    const winners = first.filter(r => r.won);
    assert.equal(winners.length, 1, JSON.stringify(first.map(({ won, code, output }) => ({ won, code, output }))));
    assert.match(first.find(r => !r.won).output, /\.runtime\.lock is in use/);
    const winner = winners[0].child;
    assert.equal(JSON.parse(fs.readFileSync(lock, 'utf8')).pid, winner.pid);
    assert.match(invoke('backend/scripts/seed-staging.js').stderr, /\.runtime\.lock is in use/);
    assert.match(invoke('backend/scripts/reset-staging.js', '--confirm-staging-reset').stderr, /\.runtime\.lock is in use/);

    await stop(winner, 'SIGKILL');
    assert.equal(JSON.parse(fs.readFileSync(lock, 'utf8')).pid, winner.pid);
    const next = await start();
    assert.equal(next.won, true, next.output);
    assert.equal(JSON.parse(fs.readFileSync(lock, 'utf8')).pid, next.child.pid);

    const replacement = JSON.stringify({ pid: process.pid, token: 'different-owner' });
    fs.writeFileSync(lock, replacement);
    await stop(next.child);
    assert.equal(fs.readFileSync(lock, 'utf8'), replacement);
  } finally {
    await Promise.all(children.map(child => stop(child, 'SIGKILL')));
  }
});

test('a legacy staging document migrates todos and finance rows with all party balances intact', t => {
  const { tmp, data, invoke } = isolated(t);
  const dbPath = path.join(data, 'database/teampulse.db');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const doc = fixture();
  doc.todos = [{ id: 8, title: 'کار آزمایشی قدیمی', date_jalali: '۱۴۰۵/۰۹/۲۴' }];
  const key = 'legacy-shop';
  const db = new Database(dbPath);
  let before;
  try {
    db.exec(read('backend/database/schema.sql'));
    db.prepare('INSERT INTO accounts (id,name,email,password) VALUES (?,?,?,?)')
      .run(key, 'Legacy fixture', 'legacy@toolshop.example', 'test-only');
    db.exec('CREATE TABLE user_data_parts (account_id TEXT, part_key TEXT, data TEXT, data_hash TEXT, PRIMARY KEY(account_id, part_key))');
    db.prepare('INSERT INTO user_data (account_id,data) VALUES (?,?)').run(key, '{"_layout":"parts"}');
    const insert = db.prepare('INSERT INTO user_data_parts VALUES (?,?,?,?)');
    insert.run(key, '__scalars__', JSON.stringify({ meta: doc.meta }), 'legacy');
    for (const part of ['students', 'packages', 'payments', 'purchases', 'expenses', 'todos']) {
      insert.run(key, part, JSON.stringify(doc[part]), 'legacy-' + part);
    }
    before = snapshot(db, 14050924);
    assert.equal(before.workspaces[0].parties.length, 11);
  } finally { db.close(); }
  const migration = invoke('-e', [
    'const db = require("./backend/config/database");',
    'const document = require("./backend/utils/documentStore").loadWorkspaceDocument(db, "legacy-shop");',
    'if (document.data.todos[0]?.id !== 8 || document.data.payments.length !== ' + doc.payments.length + ') process.exitCode = 1;',
    'db.close();',
  ].join('\n'));
  assert.equal(migration.status, 0, migration.stderr);
  const after = new Database(dbPath, { readonly: true });
  try {
    assert.equal(after.prepare('SELECT COUNT(*) AS n FROM workspace_todos').get().n, 1);
    assert.equal(after.prepare("SELECT COUNT(*) AS n FROM workspace_business_rows WHERE collection_key='payments'").get().n, doc.payments.length);
    assert.equal(after.prepare('SELECT COUNT(*) AS n FROM user_data_parts').get().n, 1);
    assert.deepEqual(snapshot(after, before.asOf), before);
  } finally { after.close(); }
});
