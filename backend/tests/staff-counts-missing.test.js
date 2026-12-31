const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = name => fs.readFileSync(path.resolve(__dirname, '../..', name), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const extra = read('app-extra.js');
const fn = (source, name) => source.match(new RegExp(`(?:async )?function ${name}\\([\\s\\S]*?\\n\\}`))[0];

const sb = {
  _db: { staff_roles: [{ id: 1, label: 'ادیتور' }, { id: 2, label: 'سئوکار' }, { id: 7, label: 'پاداش' }] },
  _isStaffBonusRoleLabel: label => label === 'پاداش',
};
vm.createContext(sb);
vm.runInContext(fn(app, '_staffCountsMissing') + '\n' + fn(extra, '_staffCountsConfirmed'), sb);
const missing = (roles, more = {}) => sb._staffCountsMissing({ roles, ...more });

test('zero counts after a payment are unknown, not a zero salary', () => {
  const reset = [{ role_id: 1, amount: 320000, count: 0, bonus_items: [{ amount: 320000, note: 'x' }] }, { role_id: 7, amount: 0, count: 0 }];
  assert.equal(missing(reset), true);
  assert.equal(missing(reset, { is_active: false }), false);
  assert.equal(missing([{ ...reset[0], count: 3 }, { role_id: 2, amount: 5, count: 0 }]), false, 'one entered role is enough');
  assert.equal(missing([{ role_id: 1, amount: 5, count: 0, bonus_items: [{ count: 2 }] }]), false);
  assert.equal(missing([{ role_id: 1, amount: 5 }]), false, 'old rows without a count mean one');
  assert.equal(missing([{ role_id: 7, amount: 0, count: 0 }]), false, 'a bonus alone is never required');
  assert.equal(missing([]), false, 'fixed salary only');
});

test('both payment windows stop before recording an incomplete month', async () => {
  for (const name of ['openSalaryTransfer', 'payStaffSalary']) assert.match(fn(extra, name), /if \(!await _staffCountsConfirmed\(s\)\) return;/);
  const person = { id: 2, name: 'الف', roles: [{ role_id: 1, amount: 5, count: 0 }] };
  let opened = null;
  sb.openStaffCounts = async id => { opened = id; };
  sb._tpDialog = async () => 'counts';
  assert.equal(await sb._staffCountsConfirmed(person), false);
  assert.equal(opened, 2);
  sb._tpDialog = async () => null;
  assert.equal(await sb._staffCountsConfirmed(person), false);
  sb._tpDialog = async () => 'go';
  assert.equal(await sb._staffCountsConfirmed(person), true);
  sb._tpDialog = () => { throw Error('must not ask'); };
  assert.equal(await sb._staffCountsConfirmed({ ...person, roles: [{ role_id: 1, amount: 5, count: 1 }] }), true);
});

test('a new invite starts with the least access', () => {
  assert.match(app, /_teamRoleSelectHtml\('new', 'staff_basic'\)[\s\S]{0,400}\$\{_teamPermCards\('new', TEAM_ROLE_PRESETS\.staff_basic\.permissions\)/);
});
