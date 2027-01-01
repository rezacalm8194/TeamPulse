'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', '..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const appHtml = fs.readFileSync(path.join(root, 'app.html'), 'utf8');
const appCss = fs.readFileSync(path.join(root, 'app.css'), 'utf8');
const appExtra = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8');
const appFinance = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
const appSuppliers = fs.readFileSync(path.join(root, 'app-suppliers.js'), 'utf8');

function extractFunction(src, name) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `Function ${name} not found`);
  let i = src.indexOf('(', m.index);
  let pDepth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) break; }
  }
  const bodyStart = src.indexOf('{', i);
  const endIdx = src.indexOf('\n}', bodyStart);
  assert.ok(endIdx > bodyStart, `End of function ${name} not found`);
  return src.slice(m.index, endIdx + 2);
}

test('D-01: Dashboard reminder balance helper computes remaining unpaid amount instead of full invoice total', () => {
  const fnSrc = extractFunction(appJs, '_homeReminderBalanceMap');
  const ctx = {
    _db: {
      packages: [{ id: 10, invoice_id: 77, student_id: 5, total_amount: 100000000, currency: 'تومان' }],
      payments: [{ id: 101, package_id: 10, student_id: 5, amount: 99600000, currency: 'تومان' }],
    },
    _mainCurrency: () => 'تومان',
    _moneyCurrency: v => v || 'تومان',
    _jalaliKey: d => Number(String(d || '').replace(/\D/g, '')) || 0,
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app-allocations.js'), 'utf8') + extractFunction(appJs, '_liveReminderBalances') + fnSrc, ctx);
  const reminders = [{ id: 1, invoice_id: 77, package_id: 10, student_id: 5, amount: 100000000, due_date_jalali: '1405/10/10', done: false }];
  const map = ctx._homeReminderBalanceMap(reminders);
  const bal = map.get('1');
  assert.equal(bal.amount, 100000000);
  assert.equal(bal.remaining, 400000);
  assert.match(appJs, /homeRemBalances\s*=\s*_homeReminderBalanceMap\(pendingPayReminders\)/);
  assert.match(appJs, /_homeQuickPayStudent\(event,\$\{Number\(r\.student_id\)\},\$\{Number\(dueAmt \|\| 0\)\}\)/);
});

test('G-01: _tpSuppliersTab, _homeNavigate, and openFinanceDestination always sync hash, active menu, and page title', () => {
  const supTabSrc = extractFunction(appSuppliers, '_tpSuppliersTab');
  assert.match(supTabSrc, /location\.hash\s*=\s*'suppliers'/);
  assert.match(supTabSrc, /setActiveMenu\('suppliers'\)/);
  assert.match(supTabSrc, /updatePageTitle\(\)/);

  const homeNavSrc = extractFunction(appJs, '_homeNavigate');
  assert.match(homeNavSrc, /setActiveMenu\(currentPage\)/);
  assert.match(homeNavSrc, /updatePageTitle\(\)/);

  const finDestSrc = extractFunction(appJs, 'openFinanceDestination');
  assert.match(finDestSrc, /setActiveMenu\(currentPage\)/);
  assert.match(finDestSrc, /updatePageTitle\(\)/);
});

test('G-03: Global search (Ctrl+K) lives in sidebar on desktop (no duplicate topbar box) and indexes catalog & Settings', () => {
  assert.match(appHtml, /id="tp-sidebar-search-btn"/);
  assert.match(appHtml, /tp-search-open-kbd[^>]*>Ctrl\+K<\/kbd>/);
  assert.match(appCss, /\.tp-sidebar-search-btn\{display:flex/);
  assert.match(appCss, /\.tp-search-open-btn\{display:none/);
  assert.match(appJs, /catalog:\s*'کالا و خدمات'/);
  assert.match(appJs, /for\s*\(const pt of \(_db && _db\.package_types\)/);
  assert.match(appJs, /if\s*\(item\.kind === 'catalog'\)/);
  assert.match(appJs, /page:\s*'settings',\s*tab:\s*'finance'/);
  assert.match(appJs, /page:\s*'settings',\s*tab:\s*'team'/);
});

test('C-01: Customers table prioritizes Balance next to Name and keeps Actions column sticky', () => {
  const tableSrc = extractFunction(appJs, 'studentAccountOverviewHtml');
  const balanceIdx = tableSrc.indexOf('<th class="stu-col-balance">مانده حساب</th>');
  const pkgIdx = tableSrc.indexOf("<th>${_tpShopTerms() ? 'خریدها' : 'پکیج‌ها'}</th>");
  assert.ok(balanceIdx > 0 && pkgIdx > 0 && balanceIdx < pkgIdx, 'Balance column must appear before Packages/Total columns');
  assert.match(appCss, /\.stu-table-wrap \.stu-actions-cell[\s\S]*position:\s*sticky;[\s\S]*inset-inline-end:\s*0;/);
});

test('F-01: Finance navigation exposes Cheques & Transactions directly and groups tools into 4 clear sections', () => {
  const navSrc = extractFunction(appJs, '_financeNavHtml');
  assert.match(navSrc, /openFinanceDestination\('cheques'\)/);
  assert.match(navSrc, /openFinanceDestination\('transactions'\)/);
  // ۱۴۰۵/۱۰/۱۱: گروه‌ها بر اساس کار کاربر
  const groups = appJs.match(/const _FINANCE_TOOL_GROUPS = \[[\s\S]*?\n\];/)[0];
  for (const title of ['روزانه', 'گزارش‌ها', 'برنامه‌ریزی', 'مدیریت و کنترل']) assert.ok(groups.includes(`'${title}', [`), title);
});

test('F-02: Cash-flow forecast surfaces undated obligations prominently at top when dated obligations are covered', () => {
  const fnSrc = extractFunction(appExtra, '_commitmentPlanHtml');
  const ctx = {
    fa: n => String(n),
    fmt: n => Number(n).toLocaleString('en-US'),
    _curShort: () => 'تومان',
    escapeHtml: s => String(s),
    _teamCan: () => true,
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);
  const html = ctx._commitmentPlanHtml(
    {
      hasAccounts: true,
      outgoing: [{ amount: 500000, dueIn: 5 }],
      undated: [{ name: 'آرش', title: 'حقوق', amount: 11117500 }],
      withoutUncertainReceipts: 10000000,
    },
    { first: null }
  );
  assert.match(html, /is-warn/);
  assert.match(html, /تعهد بدون سررسید/);
  assert.match(html, /11,117,500/);
  assert.match(html, /1,117,500/);
});

test('S-02: Sales row status cleanly separates balance, status badge, and actions', () => {
  const fnSrc = extractFunction(appFinance, 'saleStateHtml');
  assert.match(fnSrc, /sale-state-stack/);
  assert.match(fnSrc, /sale-state-top/);
  assert.match(fnSrc, /sale-state-actions/);
});

test('G-02 & G-07: Sidebar uses 3 clear navigation groups and sets aria-current="page" on active nav items', () => {
  assert.match(appHtml, /<nav class="sidebar-nav" id="sidebar-nav" aria-label="ناوبری اصلی">/);
  assert.match(appHtml, /<div class="nav-section">کار روزانه<\/div>/);
  assert.match(appHtml, /<div class="nav-section">کسب‌وکار<\/div>/);
  assert.match(appHtml, /<div class="nav-section">منابع و ابزارها<\/div>/);
  const activeMenuSrc = extractFunction(appJs, 'setActiveMenu');
  assert.match(activeMenuSrc, /setAttribute\('aria-current',\s*'page'\)/);
});

test('K-01: Knowledge Center excerpt strips raw Markdown syntax (headings, tables, checklists, emphasis)', () => {
  const fnSrc = extractFunction(appExtra, '_instrPlainExcerpt');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fnSrc, ctx);
  const md = '## عنوان مهم\n| کالا | مبلغ |\n|---|---|\n| دریل | **2,450,000** |\n- [x] بررسی شد [لینک](https://example.com)';
  const out = ctx._instrPlainExcerpt(md, 120);
  assert.ok(!out.includes('##'), 'Headings stripped');
  assert.ok(!out.includes('|---|'), 'Table divider stripped');
  assert.ok(!out.includes('**'), 'Bold markers stripped');
  assert.ok(!out.includes('https://'), 'Raw URL stripped');
  assert.ok(out.includes('عنوان مهم') && out.includes('دریل') && out.includes('لینک'));
});

test('F-06 & F-08: Financial Ledger uses compact 1-row filter layout and removes Year Closing from daily header', () => {
  const ledgerSrc = extractFunction(appExtra, 'renderFinancialTransactions');
  assert.match(ledgerSrc, /class="ft-filters-row"/);
  assert.ok(!ledgerSrc.includes('openFiscalYearClosing()'), 'Year Closing should live under Period & Control, not daily Ledger header');
});

test('Completion checklist editor opens as a nested overlay without closing the underlying Add/Edit Todo modal', () => {
  const appTodos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');
  const openSrc = extractFunction(appTodos, '_openCompletionChecklistEditor');
  const saveSrc = extractFunction(appTodos, '_saveCompletionChecklistEditor');
  assert.match(openSrc, /tp-cc-editor-overlay/);
  assert.ok(!openSrc.includes('openModal('), 'Must not replace underlying Add/Edit Todo modal');
  assert.match(saveSrc, /_closeCompletionChecklistEditor\(\)/);
  assert.ok(!saveSrc.includes('closeModal()'), 'Saving checklist questions must not close underlying Todo modal');
});

test('New Todo modal always starts without an auto-attached form and only lights up Form chip when a form is selected', () => {
  const appTodos = fs.readFileSync(path.join(root, 'app-todos.js'), 'utf8');
  const blockSrc = extractFunction(appTodos, '_todoFormBlockHtml');
  assert.match(blockSrc, /if\s*\(!t\)\s*\{\s*current = null;\s*window\._tpFormOpen = false;\s*\}/);
  const syncSrc = extractFunction(appTodos, '_tpFormRowSync');
  assert.match(syncSrc, /const hasForm = !!\(d && d\.form\)/);
  assert.match(syncSrc, /chip\.classList\.toggle\('is-on', hasForm\)/);
  const applySrc = extractFunction(appTodos, '_tpCatDefaultsApply');
  assert.ok(!applySrc.includes('_onTodoFormSelect('), 'Category memory must not auto-attach a form to new tasks');
  assert.match(applySrc, /_tpQuickApplySuggestedForm/);
});

test('Session editor saves on both Ctrl+Enter (including NumpadEnter) and configured save_session shortcut', () => {
  assert.match(appJs, /e\.code === 'Enter' \|\| e\.code === 'NumpadEnter'/);
  assert.match(appJs, /document\.querySelector\('\.session-editor-modal'\)/);
  assert.match(appJs, /\.session-editor-modal\.open \.modal-actions \.btn-primary/);
  const matchSrc = extractFunction(appJs, '_shortcutComboMatches');
  assert.match(matchSrc, /NumpadEnter/);
});
