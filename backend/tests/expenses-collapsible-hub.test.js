const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const extraSrc = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'app.css'), 'utf8');

function extractSlice(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.ok(s >= 0, 'missing start marker: ' + startMarker);
  const e = src.indexOf(endMarker, s);
  assert.ok(e > s, 'missing end marker: ' + endMarker);
  return src.slice(s, e);
}

test('expenses collapsible hub starts collapsed without filter, auto-opens with filter, and renders donut analytics', () => {
  const slice = extractSlice(extraSrc, 'const _EXP_CAT_PALETTE =', 'var _DASHBOARD_PARTS =');
  const ctx = {
    fa: s => String(s),
    fmt: n => Number(n || 0).toLocaleString('en-US'),
    _curLabel: () => 'تومان',
    escapeHtml: s => String(s ?? ''),
    escapeAttr: s => JSON.stringify(String(s ?? '')),
  };
  vm.createContext(ctx);
  vm.runInContext(slice, ctx);

  const rows = Array.from({ length: 10 }, (_, i) => ({ e: { id: i + 1, amount: 500000, category: i < 6 ? 'اجاره' : 'بازاریابی' } }));
  const baseArgs = {
    rows,
    tableRows: '<tr><td>row</td></tr>',
    filteredTotal: 5000000,
    payrollTotal: 1500000,
    opsTotal: 3500000,
    byCat: { 'اجاره': 3000000, 'بازاریابی': 2000000 },
    hasFilter: false,
  };

  const collapsedHtml = ctx._buildExpensesCollapsibleHubHtml(baseArgs);
  assert.match(collapsedHtml, /<details class="table-card tbl-responsive exp-list-card exp-hub" id="exp-list-hub" ontoggle=/);
  assert.doesNotMatch(collapsedHtml, /id="exp-list-hub" open/);
  assert.match(collapsedHtml, /exp-mix-bar/);
  assert.match(collapsedHtml, /exp-donut-svg/);
  assert.match(collapsedHtml, /exp-ops-split/);
  assert.match(collapsedHtml, /نمایش همه \(10 هزینه\)/);

  const openHtml = ctx._buildExpensesCollapsibleHubHtml({ ...baseArgs, hasFilter: true });
  assert.match(openHtml, /id="exp-list-hub" open/);
});

test('expenses hub CSS uses logical inline properties only', () => {
  const idx = cssSrc.indexOf('/* ── Collapsible Expenses Hub');
  assert.ok(idx >= 0);
  const block = cssSrc.slice(idx);
  assert.doesNotMatch(block, /(?:padding|margin)-(?:left|right)\s*:/);
  assert.match(block, /padding-inline:/);
});
