'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rootDir = path.join(__dirname, '..', '..');
const appJs = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');
const appHtml = fs.readFileSync(path.join(rootDir, 'app.html'), 'utf8');
const appCss = fs.readFileSync(path.join(rootDir, 'app.css'), 'utf8');
const appGuideJs = fs.readFileSync(path.join(rootDir, 'app-guide.js'), 'utf8');

function extractFn(src, name) {
  let start = src.indexOf(`async function ${name}(`);
  if (start < 0) start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `function ${name} not found`);
  let paren = 0;
  let bodyStart = -1;
  for (let i = src.indexOf('(', start); i < src.length; i++) {
    if (src[i] === '(') paren++;
    else if (src[i] === ')') {
      paren--;
      if (paren === 0) { bodyStart = src.indexOf('{', i); break; }
    }
  }
  assert.ok(bodyStart >= 0, `body for ${name} not found`);
  let depth = 0;
  for (let i = bodyStart; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

test('Offline banner model covers offline (0 and N pending), syncing, and online synced states', () => {
  const ctx = vm.createContext({ fa: n => String(n) });
  vm.runInContext(extractFn(appJs, '_tpOfflineBannerModel'), ctx);

  const off0 = ctx._tpOfflineBannerModel({ offline: true, pendingCount: 0 });
  assert.equal(off0.visible, true);
  assert.equal(off0.tone, 'offline');
  assert.equal(off0.showBackup, true);
  assert.match(off0.title, /حالت آفلاین فعال است/);

  const off5 = ctx._tpOfflineBannerModel({ offline: true, pendingCount: 5 });
  assert.equal(off5.visible, true);
  assert.equal(off5.tone, 'offline');
  assert.equal(off5.showBackup, true);
  assert.match(off5.title, /5 سند روی این دستگاه ذخیره شده/);

  const syncing = ctx._tpOfflineBannerModel({ offline: false, pendingCount: 3 });
  assert.equal(syncing.visible, true);
  assert.equal(syncing.tone, 'syncing');
  assert.equal(syncing.showBackup, false);
  assert.match(syncing.title, /در حال ارسال 3 سند/);

  const clean = ctx._tpOfflineBannerModel({ offline: false, pendingCount: 0 });
  assert.equal(clean.visible, false);
});

test('_getOfflinePendingCount sums business and todo durable queues accurately', () => {
  const ctx = vm.createContext({
    _readDurableBusinessDeltaQueue: () => [{ id: 1 }, { id: 2 }, { id: 3 }],
    _readDurableTodoDeltaQueue: () => [{ id: 10 }, { id: 11 }],
  });
  vm.runInContext(extractFn(appJs, '_getOfflinePendingCount'), ctx);
  assert.equal(ctx._getOfflinePendingCount(), 5);
});

test('_getOfflineStorageStatus and _requestPersistentStorage handle supported and unsupported browsers safely', async () => {
  const noStorageCtx = vm.createContext({ navigator: {} });
  vm.runInContext(extractFn(appJs, '_getOfflineStorageStatus'), noStorageCtx);
  vm.runInContext(extractFn(appJs, '_requestPersistentStorage'), noStorageCtx);
  const st0 = await noStorageCtx._getOfflineStorageStatus();
  assert.equal(st0.supported, false);
  assert.equal(await noStorageCtx._requestPersistentStorage(), false);

  let persistCalled = 0;
  const okCtx = vm.createContext({
    navigator: {
      storage: {
        persisted: async () => false,
        persist: async () => { persistCalled++; return true; },
        estimate: async () => ({ usage: 1024, quota: 1048576 }),
      },
    },
  });
  vm.runInContext(extractFn(appJs, '_getOfflineStorageStatus'), okCtx);
  vm.runInContext(extractFn(appJs, '_requestPersistentStorage'), okCtx);
  const st1 = await okCtx._getOfflineStorageStatus();
  assert.equal(st1.supported, true);
  assert.equal(st1.persisted, false);
  assert.equal(st1.usageBytes, 1024);
  assert.equal(await okCtx._requestPersistentStorage(), true);
  assert.equal(persistCalled, 1);
});

test('prepareDeviceForOffline hydrates chunks and business parts without triggering full PUT sync', async () => {
  const calls = [];
  const store = new Map();
  const ctx = vm.createContext({
    navigator: { onLine: true, storage: { persisted: async () => false, persist: async () => true } },
    document: { getElementById: () => null },
    localStorage: { setItem: (k, v) => store.set(k, v), getItem: k => store.get(k) || null },
    _OFFLINE_ACCOUNTING_PARTS: ['students', 'payments', 'packages', 'todos'],
    _tpKeepChunksForOffline: async () => { calls.push('chunks'); },
    _ensureCompleteBusinessParts: async parts => { calls.push(['parts', parts]); },
    _ensureOptionalPart: async p => { calls.push(['opt', p]); },
    _fillOfflineReadinessStatus: async () => { calls.push('fill'); },
    _updateOfflineStatusBanner: () => { calls.push('banner'); },
    _forceNextServerSync: () => { throw new Error('must never force full PUT sync'); },
    showToast: () => {},
  });
  vm.runInContext(extractFn(appJs, '_requestPersistentStorage'), ctx);
  vm.runInContext(extractFn(appJs, 'prepareDeviceForOffline'), ctx);

  const res = await ctx.prepareDeviceForOffline();
  assert.equal(res.ok, true);
  assert.equal(res.persisted, true);
  assert.ok(calls.includes('chunks'));
  assert.ok(calls.some(c => Array.isArray(c) && c[0] === 'parts' && c[1].includes('payments')));
  assert.ok(Number(store.get('tp_offline_prepared_at')) > 0);
});

test('Offline banner HTML, logical CSS, and guide topic are properly wired', () => {
  assert.match(appHtml, /id="tp-offline-banner"/);
  assert.match(appGuideJs, /id:\s*'offline-mode'/);
  const bannerCss = appCss.slice(appCss.indexOf('.tp-offline-banner'));
  assert.ok(!/\b(padding-left|padding-right|margin-left|margin-right|left:|right:)\b/.test(bannerCss),
    'offline banner CSS must use logical properties only');
});
