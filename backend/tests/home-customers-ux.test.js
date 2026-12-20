const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const appCss = fs.readFileSync(path.join(ROOT, 'app.css'), 'utf8');

function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Function ${name} not found`);
  let pDepth = 0;
  let bodyStart = -1;
  for (let i = src.indexOf('(', start); i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') {
      pDepth--;
      if (pDepth === 0) { bodyStart = src.indexOf('{', i); break; }
    }
  }
  assert.notEqual(bodyStart, -1, `Body of ${name} not found`);
  let depth = 0;
  for (let i = bodyStart; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`Could not extract ${name}`);
}

test('_homeHeroActionsHtml renders 4 quick actions and respects permissions', () => {
  const ctx = vm.createContext({
    _todoCanCreateForStaff: () => true,
    _teamCan: () => true,
    _teamPerm: () => true,
  });
  vm.runInContext(extractFn(appJs, '_homeHeroActionsHtml'), ctx);
  const html = ctx._homeHeroActionsHtml();
  assert.match(html, /openAddTodo\(\)/);
  assert.match(html, /_homeQuickSession\(\)/);
  assert.match(html, /openGeneralPaymentModal\(\)/);
  assert.match(html, /openExpenseForm\(\)/);

  ctx._teamPerm = () => false;
  ctx._teamCan = () => false;
  const limited = ctx._homeHeroActionsHtml();
  assert.match(limited, /openAddTodo\(\)/);
  assert.doesNotMatch(limited, /openGeneralPaymentModal\(\)/);
  assert.doesNotMatch(limited, /openExpenseForm\(\)/);
});

test('renderHome uses monthExpenses, openExpenseForm, openProfitLossReport, and quick reminder receipt', () => {
  const homeFn = extractFn(appJs, 'renderHome');
  assert.match(homeFn, /_homeHeroActionsHtml\(\)/);
  assert.match(homeFn, /monthExpenses/);
  assert.match(homeFn, /p\.cheque && Number\(p\.cheque\.status\) !== 1/);
  assert.match(homeFn, /onclick="openExpenseForm\(\)"/);
  assert.match(homeFn, /onclick="openProfitLossReport\('this_month'\)"/);
  assert.match(homeFn, /_homeQuickPayStudent\(event,/);
});

test('_myOpenCustomerFollowupsCount counts only today and overdue active client follow-ups', () => {
  const ctx = vm.createContext({
    _teamEmail: () => 'owner@test',
    _jalaliToday: () => 14050928,
    _teamAccessSession: () => null,
    _isClientStudent: (s) => !s.is_lead,
    followupBucket: (date) => {
      if (date === '1405/09/25') return 'overdue';
      if (date === '1405/09/28') return 'today';
      return 'upcoming';
    },
  });
  vm.runInContext(extractFn(appJs, '_myOpenCustomerFollowupsCount'), ctx);

  const count = ctx._myOpenCustomerFollowupsCount([
    { id: 1, archived: false, next_activity_date: '1405/09/25' }, // overdue -> count
    { id: 2, archived: false, next_activity_date: '1405/09/28' }, // today -> count
    { id: 3, archived: false, next_activity_date: '1405/10/01' }, // upcoming -> exclude
    { id: 4, archived: true,  next_activity_date: '1405/09/25' }, // archived -> exclude
    { id: 5, archived: false, is_lead: true, next_activity_date: '1405/09/28' }, // lead -> exclude
    { id: 6, archived: false, next_activity_date: '1405/09/28', next_activity_owner: 'other@test' }, // other owner -> exclude
  ]);
  assert.equal(count, 2);
});

test('studentAccountMetaHtml renders clickable tel: link and _paintStudentsUi uses compact tools sheet', () => {
  const ctx = vm.createContext({
    _tpPhoneCanonical: (p) => String(p || ''),
    escapeHtml: (s) => String(s || ''),
    escapeAttr: (s) => String(s || ''),
  });
  vm.runInContext(extractFn(appJs, 'studentAccountMetaHtml'), ctx);
  const metaHtml = ctx.studentAccountMetaHtml({ phone: '0912-345-6789', customer_category: 'VIP' });
  assert.match(metaHtml, /href="tel:09123456789"/);
  assert.match(metaHtml, /onclick="_tpStopEvt\(event\)"/);
  assert.match(metaHtml, /VIP/);

  const paintFn = extractFn(appJs, '_paintStudentsUi');
  assert.match(paintFn, /openStudentsToolsSheet\(\)/);
  assert.doesNotMatch(paintFn, /class="stu-sub-actions"/);
  assert.match(extractFn(appJs, 'studentAccountChipBarHtml'), /_myOpenCustomerFollowupsCount/);

  const idx = appCss.indexOf('.home-hero-top');
  assert.notEqual(idx, -1);
  const snippet = appCss.slice(idx);
  assert.doesNotMatch(snippet, /margin-left:|margin-right:|padding-left:|padding-right:/);
});
