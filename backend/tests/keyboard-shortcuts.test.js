'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const appHtml = fs.readFileSync(path.join(root, 'app.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'app.css'), 'utf8');

function functionText(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, `function ${name} not found`);
  const bodyStart = source.indexOf('{', source.indexOf(')', start));
  let depth = 0;
  for (let i = bodyStart; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated function ${name}`);
}

test('keyboard shortcut helpers match by e.code (Persian-safe), reject reserved browser combos, and format labels', () => {
  const ctx = vm.createContext({
    _TP_SHORTCUT_MOD_CODES: new Set(['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight']),
    _TP_SHORTCUT_RESERVED_CTRL: new Set(['KeyT', 'KeyW', 'KeyN', 'KeyR', 'KeyL', 'KeyQ', 'Tab']),
  });
  for (const fn of [
    '_shortcutNormalizeCombo',
    '_shortcutComboFromEvent',
    '_shortcutIsReservedBrowserCombo',
    '_shortcutComboMatches',
    '_shortcutCodeLabel',
    '_shortcutFormatCombo',
  ]) {
    vm.runInContext(functionText(appJs, fn), ctx);
  }

  // Persian keyboard layout: e.key is 'ذ' but e.code is 'KeyB'
  const persianAltB = { altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, key: 'ذ', code: 'KeyB' };
  const comboB = ctx._shortcutComboFromEvent(persianAltB);
  assert.equal(ctx._shortcutFormatCombo(comboB), 'Alt + B');
  assert.equal(ctx._shortcutComboMatches({ alt: true, code: 'KeyB' }, persianAltB), true);
  assert.equal(ctx._shortcutComboMatches({ ctrl: true, code: 'KeyB' }, persianAltB), false);

  // Function keys like F2 work standalone without modifiers
  const f2 = ctx._shortcutComboFromEvent({ altKey: false, ctrlKey: false, shiftKey: false, metaKey: false, key: 'F2', code: 'F2' });
  assert.equal(ctx._shortcutFormatCombo(f2), 'F2');
  assert.equal(ctx._shortcutIsReservedBrowserCombo(f2), false);

  // Bare letters without modifier are rejected; reserved browser combos are blocked
  assert.equal(ctx._shortcutComboFromEvent({ altKey: false, ctrlKey: false, shiftKey: false, code: 'KeyF' }), null);
  assert.equal(ctx._shortcutIsReservedBrowserCombo({ ctrl: true, alt: false, shift: false, code: 'KeyW' }), true);
  assert.equal(ctx._shortcutIsReservedBrowserCombo({ alt: true, ctrl: false, shift: false, code: 'F4' }), true);
  assert.equal(ctx._shortcutIsReservedBrowserCombo({ alt: true, ctrl: false, shift: false, code: 'KeyF' }), false);

  // Alt + Space opens AI Assistant (tutorial) and works with Persian layout too
  const altSpace = { altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, key: ' ', code: 'Space' };
  const comboSpace = ctx._shortcutComboFromEvent(altSpace);
  assert.equal(ctx._shortcutFormatCombo(comboSpace), 'Alt + Space');
  assert.equal(ctx._shortcutComboMatches({ alt: true, code: 'Space' }, altSpace), true);
  assert.equal(ctx._shortcutIsReservedBrowserCombo(comboSpace), false);
  assert.match(appJs, /id:\s*'assistant'[^}]*code:\s*'Space'/);
  assert.match(appJs, /if\s*\(id\s*===\s*'assistant'\)/);
  assert.match(appJs, /_homeNavigate\('tutorial'\)/);

  // Sidebar discovery entry & desktop-only CSS wiring
  assert.match(appHtml, /tp-shortcuts-nav[^>]*openShortcutsModal\(\)/);
  assert.match(appJs, /function openShortcutsModal\(/);
  assert.match(appJs, /function startShortcutCapture\(/);
  assert.match(css, /\.tp-shortcuts-nav/);
  assert.match(css, /\.tp-sc-kbd/);
});
