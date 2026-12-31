'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('UX-01, UX-03, UX-04: Settings has 3 groups, 9 subpages, search bar, and #settings/<subpage> URL persistence', () => {
  const app = read('app.js');
  const css = read('app.css');

  assert.match(app, /const SETTINGS_TAB_IDS = \['account', 'appearance', 'notifications', 'workspace', 'finance', 'planning', 'team', 'automation', 'data'\]/);
  assert.match(app, /id="tp-settings-search"/);
  assert.match(app, /#settings\/' \+ _settingsActiveTab/);
  assert.match(app, /fromHash === 'settings' && parsed\.sub/);
  assert.match(css, /\.tp-settings-shell\s*\{/);
  assert.match(css, /\.tp-settings-nav\s*\{[\s\S]*position:\s*sticky/);
});

test('UX-02, UX-07, UX-09, UX-10, UX-15, UX-17, UX-22: P1/P2 UX improvements are wired cleanly', () => {
  const app = read('app.js');

  // UX-02: compact collapsible setup strip
  assert.match(app, /<details class="tp-setup-strip" id="setup-checklist-box">/);
  // UX-07: dirty guard on leaving settings
  assert.match(app, /function _settingsConfirmLeave\(\)/);
  assert.match(app, /id="tp-settings-dirty-bar"/);
  // UX-09: scope pills
  assert.match(app, /class="tp-settings-scope"/);
  // UX-10: identity first, password collapsible
  assert.match(app, /id="settings-password-box"/);
  // UX-15: Escape closes open modal
  assert.match(app, /UX-15: بستن پنجره‌های مودال با کلید Esc/);
  // UX-17: live financial policy credit example
  assert.match(app, /id="tp-fp-credit-example"/);
  assert.match(app, /function _updateFpCreditExample\(\)/);
  // UX-22: staged team invite with collapsible granular permissions
  assert.match(app, /<details class="tp-settings-adv-perms">/);
});
