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

function prepareContext({ files = async () => {}, docs = true, complete = true, loaded = true } = {}) {
  const calls = [], store = new Map(), toasts = [];
  const navigator = { onLine: true, serviceWorker: {}, storage: { persisted: async () => false, persist: async () => true } };
  const ctx = vm.createContext({
    navigator, window: { caches: {}, _activeDBKey: 'ws1', _tpAvailableParts: new Set(['financial_accounts', 'stock_moves']) }, DB_KEY: 'db', TP_FILE_V: { 'app-finance.js': 'x' },
    document: { getElementById: () => null },
    localStorage: { setItem: (k, v) => store.set(k, v), getItem: k => store.get(k) || null },
    _OFFLINE_ACCOUNTING_PARTS: ['students', 'payments', 'packages', 'todos'], BUSINESS_PAGINATED_KEYS: ['students', 'payments', 'packages'],
    _tpIsShopServer: () => false,
    _tpStoreAppFiles: async list => { calls.push(['files', list]); await files(); },
    _ensureCompleteBusinessParts: async parts => { calls.push(['parts', parts]); },
    _ensureDocumentParts: async parts => { calls.push(['docs', parts]); return docs; },
    _tpPartLoaded: () => loaded, _businessPartCompleteAndFresh: () => complete,
    _fillOfflineReadinessStatus: async () => {}, _updateOfflineStatusBanner: () => {},
    _forceNextServerSync: () => { throw new Error('must never force full PUT sync'); },
    showToast: (text, kind) => toasts.push([kind, text]),
  });
  vm.runInContext(extractFn(appJs, '_requestPersistentStorage') + '\n' + extractFn(appJs, 'prepareDeviceForOffline'), ctx);
  return { ctx, calls, store, toasts };
}

test('prepareDeviceForOffline stores the app, every accounting part and the accounts, without a full PUT', async () => {
  const { ctx, calls, store, toasts } = prepareContext();
  const res = await ctx.prepareDeviceForOffline();
  assert.equal(res.ok, true);
  assert.equal(res.persisted, true);
  const plain = name => JSON.parse(JSON.stringify(calls.find(call => call[0] === name)[1]));
  assert.ok(plain('files').includes('app.js') && plain('files').includes('app-finance.js'));
  assert.deepEqual(plain('parts'), ['students', 'payments', 'packages']);
  for (const key of ['financial_accounts', 'stock_moves', 'todos', 'register_closings']) assert.ok(plain('docs').includes(key), key);
  assert.ok(Number(store.get('tp_offline_prepared_at:ws1')) > 0); // برای همین حساب، نه کل دستگاه
  assert.equal(toasts[0][0], 'success');
});

test('a half-finished preparation is never reported as ready', async () => {
  for (const broken of [{ files: async () => { throw new TypeError('Failed to fetch'); } }, { docs: false }, { complete: false }, { loaded: false }]) {
    const { ctx, store, toasts } = prepareContext(broken);
    assert.equal((await ctx.prepareDeviceForOffline()).ok, false);
    assert.equal(store.size, 0);
    assert.deepEqual([toasts.length, toasts[0][0]], [1, 'error']);
  }
});

test('an ordinary online save shows neither the sync bar nor the «offline records synced» message', () => {
  const toasts = [], bar = { hidden: true, classList: { toggle() {}, remove() {} }, dataset: {} };
  let queue = [];
  const navigator = { onLine: true };
  const ctx = vm.createContext({ navigator, window: {}, fa: String, escapeHtml: String, clearTimeout() {}, setTimeout: () => 1, Date, Math,
    document: { getElementById: id => (id === 'tp-offline-banner' ? bar : null) }, showToast: text => toasts.push(text),
    _readDurableBusinessDeltaQueue: () => queue, _readDurableTodoDeltaQueue: () => [], _markOfflineEpisode() {}, _offlineBackupDue: () => false,
    _offlineProvisionalInvoices: () => [], _offlineReportCount: () => 0, _unseenOfflineReport: () => null, _syncInvoiceOfflineButton() {} });
  for (const name of ['_tpOfflineBannerModel', '_getOfflinePendingCount', '_offlineQueueAge', '_updateOfflineStatusBanner']) vm.runInContext(extractFn(appJs, name), ctx);
  queue = [{ id: 1, enqueuedAt: Date.now() }]; ctx._updateOfflineStatusBanner();
  assert.equal(bar.hidden, true);
  queue = []; ctx._updateOfflineStatusBanner();
  assert.deepEqual(toasts, []);
  // قطعی واقعی
  navigator.onLine = false; queue = [{ id: 1, enqueuedAt: Date.now() }]; ctx._updateOfflineStatusBanner();
  navigator.onLine = true; ctx._updateOfflineStatusBanner();
  assert.match(bar.innerHTML, /در حال ارسال 1 سند/);
  queue = []; ctx._updateOfflineStatusBanner();
  assert.deepEqual([bar.hidden, toasts.length], [true, 1]);
  // مرورگر آنلاین است ولی سند مدتی است نمی‌رود
  queue = [{ id: 2, enqueuedAt: Date.now() - 60000 }]; ctx._updateOfflineStatusBanner();
  assert.equal(bar.hidden, false);
  // اینترنت کند بود، نه قطع: بعد از رسیدن سند، نوار بی‌صدا می‌رود
  queue = []; ctx._updateOfflineStatusBanner();
  assert.deepEqual([bar.hidden, toasts.length], [true, 1]);
  queue = [{ id: 2, enqueuedAt: Date.now() - 60000 }];
  // و اگر سایت اصلاً جواب نمی‌دهد (مرورگر خود را آنلاین می‌داند)، مثل قطعی با دکمه بکاپ گفته می‌شود
  ctx.window._serverPollFailStreak = 3; ctx._updateOfflineStatusBanner();
  assert.match(bar.innerHTML, /حالت آفلاین فعال است · 1 سند[\s\S]*manualBackup\(\)/);
  // باز کردن برنامه در قطعی، بدون هیچ ثبت تازه
  queue = []; ctx.window._serverPollFailStreak = 0; ctx.window._tpOfflineSession = true; ctx._updateOfflineStatusBanner();
  assert.match(bar.innerHTML, /حالت آفلاین فعال است/);
});

test('Offline banner HTML, logical CSS, and guide topic are properly wired', () => {
  assert.match(appHtml, /id="tp-offline-banner"/);
  assert.match(appGuideJs, /id:\s*'offline-mode'/);
  const bannerCss = appCss.slice(appCss.indexOf('.tp-offline-banner'));
  assert.ok(!/\b(padding-left|padding-right|margin-left|margin-right|left:|right:)\b/.test(bannerCss),
    'offline banner CSS must use logical properties only');
});
