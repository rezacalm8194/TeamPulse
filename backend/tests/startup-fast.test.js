const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const appHtml = fs.readFileSync(path.join(root, 'app.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const serverJs = fs.readFileSync(path.join(root, 'backend', 'server.js'), 'utf8');

test('app shell does not prefetch extra JS on first paint', () => {
  assert.doesNotMatch(appHtml, /rel="prefetch"[^>]*app-extra/);
  assert.doesNotMatch(appHtml, /rel="prefetch"[^>]*app-sessions/);
  assert.doesNotMatch(appHtml, /rel="prefetch"[^>]*app-finance/);
  assert.doesNotMatch(appHtml, /rel="prefetch"[^>]*app-todos/);
  assert.doesNotMatch(appHtml, /<script src="\/app-sessions\.js/);
  assert.doesNotMatch(appHtml, /<script src="\/app-finance\.js/);
  assert.doesNotMatch(appHtml, /<script src="\/app-todos\.js/);
  assert.doesNotMatch(appHtml, /fonts\.(googleapis|gstatic)\.com/);
  assert.doesNotMatch(appHtml, /href="\/fonts\/vazirmatn\.css/);
  assert.match(appHtml, /rel="preload"[^>]*Vazirmatn-Regular\.woff2/);
  assert.doesNotMatch(appHtml, /rel="preload"[^>]*Vazirmatn-SemiBold\.woff2/);
  const appCss = fs.readFileSync(path.join(root, 'app.css'), 'utf8');
  assert.match(appCss, /@font-face[\s\S]*Vazirmatn-Regular\.woff2/);
  assert.match(appCss, /@font-face[\s\S]*Vazirmatn-SemiBold\.woff2/);
  // The preload must request exactly the URL app.css uses, or the browser
  // downloads the font twice. Fonts never change, so they keep a fixed
  // version instead of following TP_ASSET_V (no re-download per release).
  const preloadV = appHtml.match(/rel="preload"[^>]*Vazirmatn-Regular\.woff2\?v=([\w.-]+)/)?.[1];
  const cssRegularV = appCss.match(/Vazirmatn-Regular\.woff2\?v=([\w.-]+)/)?.[1];
  const cssSemiBoldV = appCss.match(/Vazirmatn-SemiBold\.woff2\?v=([\w.-]+)/)?.[1];
  assert.ok(preloadV, 'font preload must be versioned');
  assert.equal(preloadV, cssRegularV, 'preload URL must match app.css');
  assert.equal(cssSemiBoldV, cssRegularV);
  assert.doesNotMatch(appHtml, /wght@300;400;500;600;700/);
});

test('customer list first paint does not hydrate sessions or finance', () => {
  assert.match(appJs, /students: \['students'\]/);
  assert.match(appJs, /sessions: \['students', 'sessions'\]/);
  assert.match(appJs, /let _studentsTab = 'sessions';/);
  assert.match(appJs, /await _ensureBusinessPartLoaded\('students', \{ search \}\);/);
  assert.match(appJs, /_ensureCompleteBusinessParts\(financeKeys\)\.then/);
  assert.doesNotMatch(appJs, /students: \['students', 'packages', 'payments', 'families'/);
});

test('CSP blocks inline scripts, not the UI styles the app still renders', () => {
  assert.doesNotMatch(appHtml, /script-src [^;]*'unsafe-inline'/);
  assert.match(appHtml, /style-src 'self' 'unsafe-inline' https:/);
  assert.doesNotMatch(appHtml, /<style>/);
  assert.doesNotMatch(appHtml, /<script>/);
  assert.match(appHtml, /<script src="\/tp-inline-bind\.js/);
  const serverScriptSrc = serverJs.match(/"script-src[^"]+"/);
  assert.ok(serverScriptSrc);
  assert.doesNotMatch(serverScriptSrc[0], /unsafe-inline/);
  assert.match(serverJs, /style-src 'self' 'unsafe-inline' https:/);
  assert.equal(fs.existsSync(path.join(root, 'tp-inline-bind.js')), true);
});

test('health advertises the running client asset so stale phones can reload', () => {
  assert.match(serverJs, /client_asset: _clientAssetFromAppJs\(\)/);
  assert.match(serverJs, /function _clientAssetFromAppJs\(/);
});

test('gzip compression is enabled for static assets', () => {
  assert.match(serverJs, /require\('compression'\)/);
  assert.match(serverJs, /compression_unavailable/);
  assert.match(serverJs, /utils\/staticServing/);
  assert.match(serverJs, /createServePrecompressedStatic/);
  assert.match(serverJs, /createBlockSensitiveStatic/);
  assert.match(serverJs, /setStaticCacheHeaders\(res, appHtmlPath/);
  assert.equal(fs.existsSync(path.join(root, 'scripts', 'precompress-assets.js')), true);
  assert.equal(fs.existsSync(path.join(root, 'backend', 'utils', 'staticServing.js')), true);
  const staticServing = fs.readFileSync(
    path.join(root, 'backend', 'utils', 'staticServing.js'),
    'utf8'
  );
  assert.match(staticServing, /max-age=31536000, immutable/);
  assert.match(staticServing, /encodingQuality/);
  assert.match(staticServing, /q\s*>\s*0/);
  assert.match(staticServing, /UNVERSIONED_JS_CSS_CACHE/);
});

test('student form interpolates stored fields through escapeHtml', () => {
  assert.match(appJs, /id="f-name"[^>]*value="\$\{escapeHtml\(s\?\.name/);
  assert.match(appJs, /id="f-note"[^]*\$\{escapeHtml\(s\?\.note/);
  assert.doesNotMatch(appJs, /value="\$\{s\?\.name \|\| ''\}"/);
});

test('workspace registry sync is not on the first-paint path', () => {
  const auth = appJs.slice(appJs.indexOf('async function _authOnSuccess()'), appJs.indexOf('await init();'));
  assert.match(auth, /await _loadPrimaryDatabase\(\)/);
  assert.doesNotMatch(auth, /await _refreshWorkspacesFromServer\(\)/);
  assert.doesNotMatch(auth, /await _gdrive\.initOnLoad\(\)/);
});

test('desktop push uses PNG assets and in-app fallback', () => {
  const swJs = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const remindersJs = fs.readFileSync(path.join(root, 'backend', 'routes', 'reminders.js'), 'utf8');
  assert.match(swJs, /NOTIFICATION_ICON = new URL\('\/app-icon-192-v3\.png'/);
  assert.match(swJs, /NOTIFICATION_BADGE = new URL\('\/notification-badge\.png'/);
  assert.match(swJs, /type: 'PUSH_RECEIVED'/);
  assert.match(swJs, /hasFocusedAppWindow/);
  assert.match(swJs, /await displayAppNotification\(title/);
  assert.match(swJs, /Keep install tiny/);
  assert.match(swJs, /async function networkFirstAppShell\(/);
  assert.match(swJs, /TP_SW_ACTIVATED/);
  assert.doesNotMatch(appJs, /Watchdog: if app doesn't load in 5 seconds/);
  assert.doesNotMatch(swJs, /notification-badge\.svg/);
  assert.doesNotMatch(swJs, /NOTIFICATION_BADGE = NOTIFICATION_ICON/);
  assert.match(swJs, /url\.pathname === '\/sw\.js'/);
  assert.doesNotMatch(appJs, /controllerchange[\s\S]{0,120}location\.reload/);
  assert.match(appJs, /_showLaptopPushEnableBanner/);
  assert.match(appJs, /_appWindowIsForeground/);
  assert.match(remindersJs, /badge: '\/notification-badge\.png'/);
  assert.match(remindersJs, /urgency: 'high'/);
  assert.equal(fs.existsSync(path.join(root, 'notification-badge.png')), true);
});

test('reopening the app lands on the task list, subject to team access', () => {
  assert.match(appJs, /const leftoverRestore = !fromHash \|\| fromHash === fromStorage;/);
  assert.match(appJs, /history\.replaceState\(null, '', '#todolist'\)/);
  assert.match(appJs, /if \(!_teamCan\(currentPage\)\) \{/);
  assert.match(appJs, /currentPage = _teamDefaultPage\(\);/);
  assert.doesNotMatch(appJs, /tp_session_alive/);
});
