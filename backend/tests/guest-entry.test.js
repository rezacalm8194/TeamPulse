'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');

function press({ user = null, key, team = null }) {
  const done = { reloads: 0, flag: {}, removed: [], rendered: 0 };
  const context = {
    _sbUser: user, _teamAccessSession: () => team, TEAM_ACCESS_SESSION_KEY: 'team',
    document: { getElementById: () => ({ style: {} }) }, renderPage: () => { done.rendered++; },
    sessionStorage: { setItem: (name, value) => { done.flag[name] = value; } },
    localStorage: { removeItem: name => done.removed.push(name) },
    window: { _activeDBKey: key, location: { reload: () => { done.reloads++; } }, setTimeout: run => run() },
  };
  vm.createContext(context);
  vm.runInContext(read('tp-inline-bind.js').match(/^function _tpHideAuthShowApp\(\)[\s\S]*?^}/m)[0], context);
  context._tpHideAuthShowApp();
  return done;
}

test('continuing without login never opens the data of an account whose login ended', () => {
  const ended = press({ key: 'tp_staging-_v3' });
  assert.deepEqual([ended.reloads, ended.flag.tp_guest_once, ended.rendered], [1, '1', 0]);
  const staff = press({ key: 'tp_guest_v3', team: { ownerUserId: 'x' } });
  assert.deepEqual([staff.reloads, staff.removed], [1, ['team']]);
});

test('a real guest goes straight in', () => {
  for (const key of ['tp_guest_v3', 'coaching_reza_v3']) assert.deepEqual([press({ key }).reloads, press({ key }).rendered], [0, 1]);
});

test('after that reload the saved device login is not used and the login form is not shown', () => {
  const boot = read('app.js').match(/^async function _initAuth\(\)[\s\S]*?^}/m)[0];
  assert.match(boot, /if \(!asGuest && !actionLogout && await _authTrySavedCredentialLogin\(\)\)/);
  assert.ok(boot.indexOf('if (asGuest && !actionRegister)') < boot.indexOf("_showAuthScreen(actionRegister ? 'register' : 'login')"));
});
