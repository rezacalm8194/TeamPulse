'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DATA_ROOT, RUNTIME_GUARD, loadStagingEnv, assertSafePath, withStagingDataLock } = require('../config/staging');

function checkedTree(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).map(entry => {
    const target = assertSafePath(path.join(dir, entry.name));
    if (entry.isDirectory()) checkedTree(target);
    return target;
  });
}

function main() {
  loadStagingEnv();
  if (process.argv[2] !== '--confirm-staging-reset') throw new Error('Use --confirm-staging-reset with staging stopped');
  const root = fs.realpathSync(DATA_ROOT);
  if (root !== DATA_ROOT) throw new Error('Unexpected real staging path');
  const lock = withStagingDataLock();
  const guard = path.join(root, RUNTIME_GUARD);
  const entries = checkedTree(root);
  for (const target of entries) {
    if (target !== lock && target !== guard) fs.rmSync(target, { recursive: true });
  }
  console.log('Staging data removed. Run seed-staging.js before starting the server.');
}

if (require.main === module) main();
