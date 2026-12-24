#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function listAssetFiles() {
  const fromDir = fs.readdirSync(ROOT).filter((name) => /^app(-[a-z]+)?\.js$/i.test(name));
  const extra = ['app.css', 'tp-inline-bind.js'].filter((name) => fs.existsSync(path.join(ROOT, name)));
  return [...new Set([...fromDir, ...extra])].sort();
}

function assetBytes(rel, abs) {
  const raw = fs.readFileSync(abs);
  if (rel !== 'app.js') return raw;
  const text = raw.toString('utf8');
  return Buffer.from(text.replace(/^const TP_ASSET_V = 'tp[a-f0-9]+';\r?\n/m, ''), 'utf8');
}

function contentVersion() {
  const files = listAssetFiles();
  const hash = crypto.createHash('sha256');
  for (const rel of files) {
    const abs = path.join(ROOT, rel);
    hash.update(rel);
    hash.update('\0');
    hash.update(assetBytes(rel, abs));
    hash.update('\0');
  }
  return `tp${hash.digest('hex').slice(0, 10)}`;
}

// فایل‌هایی که خود برنامه با نشانی نسخه‌دار می‌گیرد؛ هر کدام فقط با عوض شدن خودش نسخه تازه می‌گیرد.
function listVersionedFiles() {
  return [...listAssetFiles().filter((name) => name !== 'app.js'), 'app-ltr.css', 'i18n-en.js', 'xlsx.full.min.js']
    .filter((name) => fs.existsSync(path.join(ROOT, name))).sort();
}

// پایان خط ویندوز و لینوکس یک نسخه می‌دهد.
function fileVersions() {
  return Object.fromEntries(listVersionedFiles().map((name) => {
    const text = fs.readFileSync(path.join(ROOT, name), 'utf8').replace(/\r\n/g, '\n');
    return [name, `tp${crypto.createHash('sha256').update(text).digest('hex').slice(0, 10)}`];
  }));
}

function updateFileVersions(versions) {
  const file = path.join(ROOT, 'app.js');
  const prev = fs.readFileSync(file, 'utf8');
  const line = `const TP_FILE_V = {${Object.entries(versions).map(([name, v]) => `'${name}':'${v}'`).join(',')}};`;
  if (!/^const TP_FILE_V = \{.*\};/m.test(prev)) throw new Error('TP_FILE_V line is missing from app.js');
  return writeFileIfChanged(file, prev.replace(/^const TP_FILE_V = \{.*\};/m, line), prev);
}

function readAssetV(source) {
  const m = source.match(/^const TP_ASSET_V = '(tp[a-f0-9]+)';/m);
  return m ? m[1] : '';
}

const RETRYABLE_WRITE_CODES = new Set(['UNKNOWN', 'EBUSY', 'EPERM', 'EACCES']);
const RETRY_DELAYS_MS = [50, 100, 150, 250, 400];

function sleepSync(ms) {
  const buf = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(buf, 0, 0, ms);
}

function writeFileIfChanged(file, next, prev, deps = {}) {
  if (next === prev) return false;
  const write = deps.writeFileSync || fs.writeFileSync;
  const sleep = deps.sleepSync || sleepSync;
  const delays = deps.retryDelays || RETRY_DELAYS_MS;
  for (let attempt = 0; ; attempt++) {
    try {
      write(file, next);
      return true;
    } catch (err) {
      if (!RETRYABLE_WRITE_CODES.has(err?.code) || attempt >= delays.length) throw err;
      sleep(delays[attempt]);
    }
  }
}

function updateAppJs(version) {
  const file = path.join(ROOT, 'app.js');
  const prev = fs.readFileSync(file, 'utf8');
  const next = prev.replace(/^const TP_ASSET_V = 'tp[a-f0-9]+';/m, `const TP_ASSET_V = '${version}';`);
  return writeFileIfChanged(file, next, prev);
}

function updateSw(version, versions) {
  const file = path.join(ROOT, 'sw.js');
  const cache = `team-pulse-static-v${version.replace(/^tp/, '')}`;
  const prev = fs.readFileSync(file, 'utf8');
  const urls = [`/app.js?v=${version}`, ...Object.entries(versions).map(([name, v]) => `/${name}?v=${v}`)];
  const next = prev.replace(/^const CACHE = 'team-pulse-static-v[a-f0-9]+';/m, `const CACHE = '${cache}';`)
    .replace(/^const CURRENT_ASSETS = \[.*\];/m, `const CURRENT_ASSETS = [${urls.map((url) => `'${url}'`).join(',')}];`);
  return writeFileIfChanged(file, next, prev);
}

function updateAppHtml(version, versions) {
  const file = path.join(ROOT, 'app.html');
  const prev = fs.readFileSync(file, 'utf8');
  const next = prev.replace(/\/(app\.css|app\.js|app-allocations\.js|tp-inline-bind\.js)\?v=tp[a-f0-9]+/g,
    (_, name) => `/${name}?v=${name === 'app.js' ? version : versions[name]}`);
  return writeFileIfChanged(file, next, prev);
}

function main() {
  // اول نسخه فایل‌ها در app.js نوشته می‌شود، چون نسخه کل از خود app.js هم حساب می‌شود.
  const versions = fileVersions();
  const filesChanged = updateFileVersions(versions);
  const version = contentVersion();
  const prev = readAssetV(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'));
  const changed = [filesChanged, updateAppJs(version), updateSw(version, versions), updateAppHtml(version, versions)].some(Boolean);
  if (prev === version && !changed) {
    console.log(`[bump-asset-version] unchanged ${version}`);
  } else {
    console.log(`[bump-asset-version] ${prev || '(none)'} -> ${version}`);
  }
}

if (require.main === module) {
  main();
}

module.exports = { contentVersion, fileVersions, listAssetFiles, writeFileIfChanged, ROOT };