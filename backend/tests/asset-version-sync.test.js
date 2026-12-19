const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { assertTpAssetVersionsAligned } = require('./tp-asset-version');

const root = path.resolve(__dirname, '../..');

test('TP_ASSET_V matches app.html and sw.js cache', () => {
  assertTpAssetVersionsAligned(root);
});

test('bump-asset-version.js derives version from bundle hashes', () => {
  const bump = require(path.join(root, 'scripts', 'bump-asset-version.js'));
  const v = bump.contentVersion();
  assert.match(v, /^tp[a-f0-9]{10}$/);
});

test('writeFileIfChanged skips disk write when unchanged and retries transient Windows locks', () => {
  const bump = require(path.join(root, 'scripts', 'bump-asset-version.js'));
  let writes = 0;
  assert.equal(bump.writeFileIfChanged('app.js', 'same', 'same', { writeFileSync: () => { writes++; } }), false);
  assert.equal(writes, 0);

  let attempts = 0;
  const slept = [];
  const wrote = bump.writeFileIfChanged('app.js', 'new', 'old', {
    retryDelays: [10, 20, 30],
    sleepSync: (ms) => slept.push(ms),
    writeFileSync: () => {
      attempts++;
      if (attempts < 3) {
        const err = new Error('transient lock');
        err.code = attempts === 1 ? 'UNKNOWN' : 'EBUSY';
        throw err;
      }
    },
  });
  assert.equal(wrote, true);
  assert.equal(attempts, 3);
  assert.deepEqual(slept, [10, 20]);

  assert.throws(() => bump.writeFileIfChanged('app.js', 'new', 'old', {
    retryDelays: [5],
    sleepSync: () => {},
    writeFileSync: () => {
      const err = new Error('missing dir');
      err.code = 'ENOENT';
      throw err;
    },
  }), /missing dir/);
});