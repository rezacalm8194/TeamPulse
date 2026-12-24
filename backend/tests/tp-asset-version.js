const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

function assertTpAssetVersionsAligned(root) {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'app.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const m = app.match(/const TP_ASSET_V = '(tp[a-f0-9]{10})'/);
  assert.ok(m, 'TP_ASSET_V must be tp + 10 hex chars from bump-asset-version.js');
  const v = m[1];
  const cacheSuffix = v.replace(/^tp/, '');
  assert.match(sw, new RegExp(`const CACHE = 'team-pulse-static-v${cacheSuffix}'`));
  assert.match(html, new RegExp(`/app\\.js\\?v=${v}`));
  // هر فایل نسخه خودش را دارد و در app.js، app.html و sw.js یکی است.
  const files = require('../../scripts/bump-asset-version.js').fileVersions();
  const listed = Object.fromEntries([...app.match(/^const TP_FILE_V = \{(.*)\};/m)[1].matchAll(/'([^']+)':'(tp[a-f0-9]{10})'/g)].map(x => [x[1], x[2]]));
  assert.deepEqual(listed, files, 'run node scripts/bump-asset-version.js');
  Object.entries(files).forEach(([name, fileV]) => assert.ok(sw.includes(`'/${name}?v=${fileV}'`), name));
  assert.ok(sw.includes(`'/app.js?v=${v}'`));
  for (const name of ['app.css', 'app-allocations.js', 'tp-inline-bind.js']) assert.ok(html.includes(`/${name}?v=${files[name]}`), name);
  assert.match(html, /Vazirmatn-Regular\.woff2\?v=tp402/);
  // نشانی ثبت service worker عمداً ثابت است: مرورگر خود فایل را مقایسه می‌کند و با عوض شدن CACHE به‌روز می‌شود.
  assert.match(app, /const TP_SERVICE_WORKER_URL = '\/sw\.js\?v=team-pulse-static-v\d+'/);
  return v;
}

module.exports = { assertTpAssetVersionsAligned };