'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8');
const fn = name => app.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^}', 'm'))[0];

test('only a device that never loaded the account yields to an account that is already set up', () => {
  let baseline = null;
  const context = vm.createContext({ _readServerSyncBaseline: () => baseline });
  vm.runInContext(fn('_deviceNeverHeldAccount') + fn('_accountDocumentIsSetUp'), context);
  const empty = { meta: { entityPlural: 'شاگردان', modules: { invoices: true } }, students: [] };
  assert.equal(context._deviceNeverHeldAccount(empty), true);
  assert.equal(context._deviceNeverHeldAccount({ meta: { jobId: 'shop' } }), false, 'setup wizard choices stay');
  baseline = { fingerprint: 'x' };
  assert.equal(context._deviceNeverHeldAccount(empty), false);
  assert.equal(context._accountDocumentIsSetUp({ meta: {} }), false, 'a new account keeps the local setup path');
  assert.equal(context._accountDocumentIsSetUp({ meta: {}, package_types: [{ id: 1 }] }), true);
  assert.equal(context._accountDocumentIsSetUp({ meta: { jobId: 'shop' } }), true);
});

test('regional settings never write account names or modules', () => {
  const body = fn('saveLocaleSettings');
  assert.doesNotMatch(body, /\.\.\._db\.meta, \.\.\.META/);
  assert.doesNotMatch(body, /'entityPlural'|'modules'/);
});
