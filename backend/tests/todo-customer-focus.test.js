'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const sessionsJs = fs.readFileSync(path.join(root, 'app-sessions.js'), 'utf8');
const todosJs = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');

function functionText(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, `function ${name} not found`);
  let depth = 0;
  let started = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') { depth++; started = true; }
    else if (ch === '}') {
      depth--;
      if (started && depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated function ${name}`);
}

test('_sessScrollColumnIntoCenter centers target column using viewport rects and resets content scrollTop first', () => {
  const calls = [];
  const contentEl = { scrollTop: 340 };
  const boardEl = {
    getBoundingClientRect: () => ({ left: 100, width: 600 }), // center = 400
    scrollBy: (opts) => calls.push({ scrollTopAtCall: contentEl.scrollTop, opts }),
  };
  const colEl = {
    getBoundingClientRect: () => ({ left: -250, width: 270 }), // center = -115, delta = -515 (RTL offscreen left)
  };
  const ctx = vm.createContext({
    _keySessionsExpanded: false,
    document: {
      getElementById: (id) => (id === 'content' ? contentEl : id === 'sessions-board' ? boardEl : null),
    },
  });
  vm.runInContext(functionText(sessionsJs, '_sessScrollColumnIntoCenter'), ctx);
  ctx._sessScrollColumnIntoCenter(colEl, false);
  assert.equal(contentEl.scrollTop, 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].scrollTopAtCall, 0);
  assert.equal(calls[0].opts.left, -515);
  assert.equal(calls[0].opts.behavior, 'smooth');
});

test('renderSessions hydrates missing focused student, handles archived redirect, and preserves focus across background re-renders', () => {
  assert.match(sessionsJs, /if \(_activeFocusSid != null && !.*_db\.students.*some.*_activeFocusSid.*\)[\s\S]*_ensureCompleteBusinessParts\(\['students'\]\)/);
  assert.match(sessionsJs, /_focusStu && _focusStu\.archived[\s\S]*_openLinkedCustomer\(_activeFocusSid\)/);
  assert.match(sessionsJs, /window\._sessFocusKeep = \{ sid: _focusSid, until: Date\.now\(\) \+ 4000 \}/);
  assert.match(sessionsJs, /if \(board && _focusSid == null\) board\.scrollLeft = prevScroll;/);
  assert.match(sessionsJs, /_sessScrollColumnIntoCenter\(col, !_isFreshFocus\)/);
  assert.match(todosJs, /window\._sessFocusKeep = null;\s*window\._sessFocusStudentId = Number\(sid\);/);
});
