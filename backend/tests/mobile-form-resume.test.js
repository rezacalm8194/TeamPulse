'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const APP_JS = fs.readFileSync(path.join(__dirname, '..', '..', 'app.js'), 'utf8').replace(/\r\n/g, '\n');

function pick(name) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\b[\\s\\S]*?\\n\\}`);
  const m = APP_JS.match(re);
  assert.ok(m, `function ${name} not found in app.js`);
  return m[0];
}

test('mobile resume: reload is deferred while typing or modal is open', () => {
  let reloaded = 0;
  const ctx = vm.createContext({
    TP_ASSET_V: 'tp1',
    window: { _mobileKeyboardOpen: false, _fullpageModalDirty: false },
    document: {
      activeElement: { tagName: 'INPUT', isContentEditable: false },
      querySelector: () => null,
    },
    _todoPageHasUnfinishedInput: () => false,
    sessionStorage: { getItem: () => null, setItem: () => {} },
    location: { reload: () => { reloaded++; } },
  });
  vm.runInContext([pick('_tpHasActiveUserInput'), pick('_tpReloadForFreshClient')].join('\n'), ctx);

  // Focusing an INPUT defers reload
  ctx._tpReloadForFreshClient('tp2');
  assert.equal(reloaded, 0);
  assert.equal(ctx.window._tpDeferredAssetReload, 'tp2');

  // Blurring input and no modal -> reload proceeds
  ctx.document.activeElement = { tagName: 'BODY', isContentEditable: false };
  ctx._tpReloadForFreshClient('tp2');
  assert.equal(reloaded, 1);
  assert.equal(ctx.window._tpDeferredAssetReload, undefined);
});

test('mobile resume: _refreshUiAfterServerLoad skips renderPage while typing and preserves scroll otherwise', () => {
  let rendered = 0;
  let scrolledTo = null;
  const contentEl = { scrollTop: 340 };
  const rafQueue = [];
  const ctx = vm.createContext({
    currentPage: 'payments',
    window: {
      _mobileKeyboardOpen: false,
      _fullpageModalDirty: false,
      scrollY: 120,
      scrollTo: (_x, y) => { scrolledTo = y; },
    },
    document: {
      activeElement: { tagName: 'TEXTAREA', isContentEditable: false },
      querySelector: () => null,
      getElementById: id => (id === 'content' ? contentEl : null),
      documentElement: { scrollTop: 120 },
    },
    _canAutoRefresh: () => true,
    renderPage: () => { rendered++; contentEl.scrollTop = 0; },
    requestAnimationFrame: fn => rafQueue.push(fn),
  });
  vm.runInContext([
    pick('_tpHasActiveUserInput'),
    pick('_tpRenderPagePreservingScroll'),
    pick('_refreshUiAfterServerLoad'),
  ].join('\n'), ctx);

  // While typing in a TEXTAREA on payments page -> must NOT re-render
  ctx._refreshUiAfterServerLoad(true, { force: true });
  assert.equal(rendered, 0);
  assert.equal(ctx.window._pendingServerUiRefresh, true);

  // Once user stops typing -> re-renders AND restores scroll position
  ctx.document.activeElement = { tagName: 'BODY', isContentEditable: false };
  ctx._refreshUiAfterServerLoad(true, { force: true });
  assert.equal(rendered, 1);
  assert.equal(contentEl.scrollTop, 0);
  while (rafQueue.length) rafQueue.shift()();
  assert.equal(contentEl.scrollTop, 340);
  assert.equal(scrolledTo, 120);
});

test('mobile form draft: saves sale form on backgrounding, ignores empty modal, and clears on close', () => {
  const store = new Map();
  const makeEl = (id, value, type = 'text') => ({ id, value, type, checked: false });
  const inputs = [
    makeEl('np-student-id', '42', 'hidden'),
    makeEl('np-paid', '2500000', 'text'),
    makeEl('np-date', '1405/10/08', 'text'),
  ];
  const overlay = {
    querySelector: sel => {
      if (sel === '#np-ai-voice' || sel === '#np-student-id') return {};
      if (sel === '.modal-body') return { scrollTop: 185 };
      return null;
    },
    querySelectorAll: sel => (sel.includes('input[id]') ? inputs : []),
    contains: el => el === inputs[1],
  };
  const ctx = vm.createContext({
    _TP_MOBILE_FORM_DRAFT_MAX_AGE: 2 * 60 * 60 * 1000,
    _sbUser: { id: 'u7' },
    _currentAccountId: () => 'acc1',
    window: { _editingExpenseId: null },
    document: {
      activeElement: inputs[1],
      querySelector: sel => (sel === '.modal-overlay.open' ? overlay : null),
      getElementById: () => null,
    },
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
    },
  });
  vm.runInContext([
    pick('_tpMobileFormDraftKey'),
    pick('_tpDetectOpenMobileForm'),
    pick('_persistOpenMobileFormDraft'),
    pick('_clearOpenMobileFormDraft'),
    pick('_readPendingMobileFormDraft'),
  ].join('\n'), ctx);

  ctx._persistOpenMobileFormDraft();
  const saved = ctx._readPendingMobileFormDraft();
  assert.ok(saved);
  assert.equal(saved.form, 'sale');
  assert.equal(saved.fields['np-paid'].value, '2500000');
  assert.equal(saved.scroll, 185);
  assert.equal(saved.focus[0], 'np-paid');

  ctx._clearOpenMobileFormDraft();
  assert.equal(ctx._readPendingMobileFormDraft(), null);

  // Untouched modal (only default date) should NOT create a draft
  inputs[0].value = '';
  inputs[1].value = '0';
  ctx._persistOpenMobileFormDraft();
  assert.equal(ctx._readPendingMobileFormDraft(), null);
});
