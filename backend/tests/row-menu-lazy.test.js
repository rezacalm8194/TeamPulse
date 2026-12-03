'use strict';

// منوی ⋮ قبل از بار شدن app-extra.js هم باید باز شود (۱۴۰۵/۰۹/۱۲).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

test('toggleRowMenu stub loads app-extra and opens the menu with the clicked button', async () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'app.js'), 'utf8');
  const start = src.indexOf('// منوی ⋮ کارت‌ها (toggleRowMenu)');
  const end = src.indexOf('function _tpPrefetchExtra()', start);
  assert.ok(start > 0 && end > start, 'stub block present');
  const calls = [];
  const btn = { nodeType: 1, closest: () => btn };
  const window = {};
  const ctx = { window, showToast: () => {}, _tpEnsureExtra: () => {
    window.toggleRowMenu = (ev, id) => calls.push([ev.currentTarget, id]);
    return Promise.resolve();
  } };
  vm.runInNewContext(src.slice(start, end), ctx);
  assert.equal(typeof window.toggleRowMenu, 'function');
  let stopped = false;
  window.toggleRowMenu({ currentTarget: btn, target: btn, stopPropagation() { stopped = true; } }, 'todo-menu-1');
  await new Promise(r => setTimeout(r, 0));
  assert.equal(stopped, true);
  assert.deepEqual(calls, [[btn, 'todo-menu-1']]);
});
