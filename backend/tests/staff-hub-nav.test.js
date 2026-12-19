const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const appHtml = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const extraJs = fs.readFileSync(path.join(ROOT, 'app-extra.js'), 'utf8');
const todosJs = fs.readFileSync(path.join(ROOT, 'app-todos.js'), 'utf8');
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

test('sidebar exposes پرسـنل و همکاران directly and removes staff from finance bar', () => {
  assert.match(appHtml, /data-page="staff" title="پرسنل و همکاران"[\s\S]*?<span>پرسنل و همکاران<\/span>/);
  assert.doesNotMatch(appCss, /#sidebar \.nav-item\[data-page="staff"\]\s*\{[^}]*display:\s*none/);
  assert.doesNotMatch(appCss, /#sidebar \.nav-item\[data-page="payments"\],#sidebar \.nav-item\[data-page="staff"/);
  const isFin = extractFn(appJs, '_isFinancePage');
  assert.doesNotMatch(isFin, /'staff'/);
  assert.match(appJs, /'حقوق و پرسنل'/);
});

test('_staffHubAvailableTabs and _staffHubNavHtml respect owner vs teammate permissions', () => {
  let isGuest = false;
  let canStaffTasks = true;
  const ctx = vm.createContext({
    _db: {
      staff: [{ id: 1, is_active: true }, { id: 2, is_active: true }, { id: 3, is_active: false }],
      todos: [{ id: 10, assignee_id: 1, done: false, archived: false, date_jalali: '1405/09/28' }],
      team_members: [{ id: 'm1', status: 'فعال' }, { id: 'm2', status: 'حذف‌شده' }],
    },
    staffIsActive: (s) => s.is_active !== false,
    _isTeamGuest: () => isGuest,
    _todoCanOpenStaffTasksTab: () => canStaffTasks,
    _todoIsStaffAssignedTask: (t) => !!(t && t.assignee_id),
    _todoScheduledDate: (t) => t.date_jalali || '',
    _jalaliToday: () => 14050928,
    _jalaliKey: (d) => Number(String(d || '').replace(/\//g, '')) || 0,
    fa: (n) => String(n),
  });
  vm.runInContext(extractFn(extraJs, '_staffHubOpenTasksCount'), ctx);
  vm.runInContext(extractFn(extraJs, '_staffHubAvailableTabs'), ctx);
  vm.runInContext(extractFn(extraJs, '_staffHubNavHtml'), ctx);

  assert.deepEqual([...ctx._staffHubAvailableTabs()], ['members', 'tasks', 'access']);
  const ownerHtml = ctx._staffHubNavHtml('members');
  assert.match(ownerHtml, /اعضا و حقوق/);
  assert.match(ownerHtml, /کارهای تیم/);
  assert.match(ownerHtml, /دسترسی هم‌تیمی‌ها/);
  assert.match(ownerHtml, /setStaffHubTab\('access'\)/);

  isGuest = true;
  assert.deepEqual([...ctx._staffHubAvailableTabs()], ['members', 'tasks']);
  const guestHtml = ctx._staffHubNavHtml('members');
  assert.doesNotMatch(guestHtml, /دسترسی هم‌تیمی‌ها/);

  canStaffTasks = false;
  assert.deepEqual([...ctx._staffHubAvailableTabs()], ['members']);
});

test('_refreshTeamAccessView stays on staff hub access tab when editing teammates from hub', async () => {
  let staffRendered = 0;
  let settingsTab = '';
  const ctx = vm.createContext({
    currentPage: 'staff',
    window: {},
    renderStaff: () => { staffRendered++; },
    renderSettings: async () => {},
    switchSettingsTab: (t) => { settingsTab = t; },
  });
  vm.runInContext(extractFn(appJs, '_refreshTeamAccessView'), ctx);

  ctx._refreshTeamAccessView();
  assert.equal(staffRendered, 1);
  assert.equal(ctx.window._staffHubTab, 'access');
  assert.equal(settingsTab, '');

  ctx.currentPage = 'settings';
  await ctx._refreshTeamAccessView();
  assert.equal(settingsTab, 'team');
});

test('renderTodoList refreshes staff hub in place on tasks tab and CSS uses logical properties', () => {
  assert.match(todosJs, /currentPage === 'staff' && window\._staffHubTab === 'tasks'/);
  const idx = appCss.indexOf('.staff-hub-nav');
  assert.notEqual(idx, -1);
  assert.doesNotMatch(appCss.slice(idx), /margin-left:|margin-right:|padding-left:|padding-right:/);
});
