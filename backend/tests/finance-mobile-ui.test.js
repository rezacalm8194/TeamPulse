// ۱۴۰۵/۱۰/۰۶: ظاهر «مدیریت مالی» در گوشی — هدر و فیلتر هزینه‌ها، جست‌وجوی بالا، گروه‌ها و ابزارهای مالی.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.resolve(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const extra = read('app-extra.js');
const finance = read('app-finance.js');
const css = read('app.css');
const pick = (src, from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, from);
  return src.slice(a, b);
};
const block = css.slice(css.indexOf('/* ── مدیریت مالی در گوشی'));
const phone = block.slice(block.indexOf('@media(max-width:768px){'));

test('expenses header: every action on desktop, floating add button and ⋮ on a phone', () => {
  const c = vm.createContext({});
  vm.runInContext(pick(extra, 'function _expensesPageActionsHtml(', 'function _toggleExpMobileFilters('), c);
  const html = c._expensesPageActionsHtml(['+ هزینه جدید', 'openExpenseForm()'], [['📥 ورود اکسل هزینه‌ها', 'openFinanceImportModal()'], ['📩 از پیامک بانک', 'openBankSms()']]);
  for (const action of ['openFinanceImportModal()', 'openBankSms()']) {
    assert.ok(html.includes(`btn-ghost btn-sm mob-hide" onclick="${action}"`), 'desktop button');
    assert.ok(html.includes(`row-menu-item" role="menuitem" onclick="${action}"`), 'phone menu');
  }
  assert.match(html, /onclick="openExpenseForm\(\)"><span class="btn-icon">\+<\/span><span> هزینه جدید<\/span>/);
  assert.match(html, /toggleRowMenu\(event,'exp-topbar-menu'\)[^>]*>⋮<span[^>]*>📥 ورود اکسل هزینه‌ها، 📩 از پیامک بانک</, 'the guide can still find both');
  assert.doesNotMatch(c._expensesPageActionsHtml(null, []), /<button/);
  assert.match(css, /@media \(max-width:768px\)\{\n  \.mob-hide\{display:none\}/);
  assert.match(block, /^\.exp-topbar-more \{ display:none; \}/m);
  assert.match(phone, /\.exp-topbar-more \{ display:inline-flex; \}/);
  assert.match(html, /exp-topbar-add tp-mobile-fab/);
  assert.doesNotMatch(extra, /updateTopbarActions\(_expensesPageActionsHtml/);
  assert.match(extra, /_expensesMainTabsHtml\(debtCount, actions\)/);
  assert.match(extra, /_expensesMainTabsHtml\(supplierDebtCount, actions\)/);
});

test('expense filters fold behind a counted button and stay open after a change', () => {
  const page = pick(extra, 'async function renderExpenses()', 'const _EXP_CAT_PALETTE');
  assert.match(page, /const foldedFilterCount = \(f\.category !== 'all' \? 1 : 0\) \+ \(f\.account !== 'all' \? 1 : 0\) \+ \(f\.hidePayroll \? 1 : 0\);/);
  assert.match(page, /sales-mobile-filter-btn\$\{foldedFilterCount \? ' is-active' : ''\}/);
  assert.match(phone, /\.exp-filter-fold:not\(\.is-filters-open\) :is\(\.exp-payroll-toggle,\.exp-filter-reset,\.form-select\) \{ display:none; \}/);
  const c = vm.createContext({ window: {} });
  vm.runInContext(pick(extra, 'function _toggleExpMobileFilters(', 'function _expensesMainTabsHtml('), c);
  const state = {};
  const btn = { closest: () => ({ classList: { toggle: (name, on) => { state[name] = on; } } }), setAttribute: (k, v) => { state[k] = v; } };
  c._toggleExpMobileFilters(btn);
  assert.deepEqual(state, { 'is-filters-open': true, 'aria-expanded': 'true' });
  c._toggleExpMobileFilters(btn);
  assert.equal(c.window._expMobileFiltersOpen, false);
});

test('the expense list starts open on a phone and closed on desktop', () => {
  for (const matches of [true, false]) {
    const c = vm.createContext({ window: { matchMedia: () => ({ matches }) } });
    vm.runInContext(pick(extra, 'function _expIsPhone(', 'let _expListShowAll'), c);
    assert.equal(c._expIsPhone(), matches);
  }
  assert.match(extra, /let _expListOpen = null;/);
  assert.match(extra, /\(_expListOpen \?\? _expIsPhone\(\)\) \|\| hasFilter/);
});

test('the top search box gets a short placeholder on a phone and keeps its full name for screen readers', () => {
  const fn = pick(app, 'function _tpPlacePageSearch(', 'let isDark');
  assert.ok(fn.indexOf("input.setAttribute('aria-label'") < fn.indexOf("input.placeholder = 'جست‌وجو…'"));
  assert.match(fn, /matchMedia\?\.\('\(max-width: 768px\)'\)\.matches\) input\.placeholder/);
});

test('group card: ••• sits beside the name and member buttons keep their own width', () => {
  const card = pick(finance, 'function familyGroupsSectionHtml(', 'async function renderFamilies(');
  assert.ok(card.indexOf('familyActionsHtml(f.id)') < card.indexOf('family-card-quick-btns'));
  assert.equal(card.split('familyActionsHtml(f.id)').length, 2);
  assert.match(phone, /\.family-card td\[data-label="عملیات"\] \.btn \{ inline-size:auto; \}/);
});

test('finance tools: one line-icon set and subtitles short enough for a 360px phone', () => {
  const sheet = pick(app, 'function openFinanceTools() {', 'const meta = _financeToolLiveMeta');
  const icons = vm.runInNewContext(pick(app, 'const _FINANCE_TOOL_ICONS', 'function openFinanceTools').replace('const _FINANCE', 'var _FINANCE').split('function _canImportFinance')[0] + ';_FINANCE_TOOL_ICONS');
  const names = [...sheet.matchAll(/\['([a-z]+)', ?'[^']+'/g)].map(m => m[1]);
  assert.equal(names.length, 18); // ۱۴۰۵/۱۰/۰۹: گزارش تغییرات مالی
  assert.ok(names.includes('deck'));
  assert.deepEqual(names.filter(name => !icons[name]), []);
  assert.equal(new Set(names).size, names.length);
  assert.doesNotMatch(sheet, /\p{Extended_Pictographic}/u);
  const meta = db => {
    const c = vm.createContext({ _db: db, fa: String, fmt: String, _curShort: () => 'ت', _pendingChequesCount: () => (db.payments ? 3 : 0) });
    vm.runInContext(pick(app, 'function _financeToolLiveMeta() {', '// آیکون‌های خطی'), c);
    return c._financeToolLiveMeta();
  };
  const full = meta({ payments: Array(88).fill({}), financial_budgets: [{}] });
  assert.equal(full['تراکنش‌ها'], '88 تراکنش');
  assert.equal(full['چک‌ها'], '3 چک در جریان');
  for (const [label, sub] of [...Object.entries(meta({})), ...Object.entries(full)]) assert.ok(sub.length <= 26, `${label}: ${sub}`);
  assert.doesNotMatch(css.match(/\.finance-tool-text small \{[^}]*\}/)[0], /ellipsis|nowrap/);
});

test('finance tools: every tool has one group, and tabs already on screen are not repeated', () => {
  const sheet = pick(app, 'function openFinanceTools() {', 'const meta = _financeToolLiveMeta');
  const labels = [...sheet.matchAll(/\['[a-z]+', ?'([^']+)'/g)].map(m => m[1]);
  const c = vm.createContext({});
  vm.runInContext(pick(app, 'const _FINANCE_TOOL_SHORT', '// چک‌ها و تراکنش‌ها تب').replace(/const _FINANCE/g, 'var _FINANCE'), c);
  const grouped = [...c._FINANCE_TOOL_GROUPS].flatMap(g => [...g[2]]);
  assert.deepEqual([...grouped].sort(), [...labels].sort());
  assert.deepEqual(Object.keys(c._FINANCE_TOOL_SHORT).filter(label => !labels.includes(label)), []);
  const visible = bar => {
    const ctx = vm.createContext({ document: { querySelector: () => bar } });
    vm.runInContext(pick(app, 'function _financeTabsAllVisible() {', 'function openFinanceTools'), ctx);
    return ctx._financeTabsAllVisible();
  };
  assert.equal(visible({ clientWidth: 900, scrollWidth: 900 }), true);
  assert.equal(visible({ clientWidth: 340, scrollWidth: 560 }), false);
  assert.equal(visible(null), false);
});

test('finance tools: live status tells open sales and budget use, and stays silent when there is nothing to say', () => {
  const run = (code, ctx) => { const c = vm.createContext({ fa: String, ...ctx }); vm.runInContext(pick(app, 'function _registerToolStatus() {', 'async function _fillFinanceToolStatus'), c); return JSON.parse(JSON.stringify(vm.runInContext(code, c))); };
  const register = (rows, undecided, packages = []) => run('_registerToolStatus()', { _db: { packages },
    _dailyRegisterDatePredicate: () => ({ match: d => d === 'today' }), _dailyRegisterOpenSales: () => ({ rows: Array(rows).fill({}), undecided }) });
  assert.deepEqual(register(3, 1), { text: '3 فروش باز', level: 1 });
  assert.deepEqual(register(2, 0), { text: '2 فروش باز', level: 0 });
  assert.deepEqual(register(0, 0, [{ start_date: 'today' }]), { text: 'فروش باز ندارد', level: 0 });
  assert.equal(register(0, 0, [{ start_date: 'old' }, { start_date: 'today', sale_return: true }]), null);
  const budget = (budgets, expenses, categories = {}) => run('_budgetToolStatus()', { _currentBudgets: () => budgets, _budgetActual: (y, m) => ({ expenses: m ? expenses : 10, categories }) });
  const month = { year: 1405, month: 10, expense_limit: 1000 };
  assert.deepEqual(budget([month], 799), { text: '79٪ سقف این ماه', level: 0 });
  assert.deepEqual(budget([month], 800), { text: '80٪ سقف این ماه', level: 1 });
  assert.deepEqual(budget([month], 1000), { text: '100٪ سقف این ماه', level: 1 });
  assert.deepEqual(budget([month], 1001), { text: 'از سقف این ماه گذشت', level: 2 });
  assert.deepEqual(budget([{ ...month, category_limits: { اجاره: 50, سایر: 0 } }], 100, { اجاره: 60, سایر: 40 }), { text: '1 دسته از سقف گذشت', level: 2 });
  assert.deepEqual(budget([month, { year: 1405, month: 0, expense_limit: 5 }], 100), { text: 'از سقف امسال گذشت', level: 2 });
  assert.equal(budget([{ year: 1405, month: 10 }], 100), null);
  assert.equal(budget([], 0), null);
});

test('finance tools: an old or zero budget is not called active', () => {
  const c = vm.createContext({ _db: { financial_budgets: [{ year: 1405, month: 9, expense_limit: 10 }, { year: 1405, month: 10, expense_limit: 0 }] }, fa: String, fmt: String, _curShort: () => '', _pendingChequesCount: () => 0 });
  vm.runInContext(pick(app, 'function _financeToolLiveMeta() {', '// آیکون‌های خطی'), c);
  assert.ok(!c._financeToolLiveMeta()['بودجه‌بندی']);
});

test('finance tools: live status refuses a device copy with missing rows and asks the server first', async () => {
  const fill = async ({ have, marked = 100, server = null }) => {
    const slot = { small: null, querySelector() { return this.small; }, appendChild(el) { this.small = el; } };
    const overlay = { isConnected: true, querySelectorAll: () => [{ dataset: { tool: 'بودجه‌بندی' }, querySelector: () => slot }] };
    const c = vm.createContext({ window: { _activeDBKey: 'w' }, DB_KEY: 'w', setTimeout, BUSINESS_PAGINATED_KEYS: ['expenses'], fa: String, asked: 0, fresh: false,
      localStorage: { getItem: () => JSON.stringify({ expenses: marked, '@expenses': Date.now() }) }, document: { createElement: () => ({}) },
      _db: { financial_budgets: [{}], expenses: Array(have).fill({ amount: 1 }) }, _teamPerm: () => false, _teamCan: () => true, _tpEnsureChunk: async () => {},
      _businessPartCompleteAndFresh: () => c.fresh,
      _ensureCompleteBusinessParts: async () => { c.asked++; if (server === null) throw new Error('offline'); c._db.expenses = Array(server).fill({ amount: 1 }); c.fresh = true; },
      _currentBudgets: () => [{ year: 1405, month: 10, expense_limit: 112 }], _budgetActual: () => ({ expenses: c._db.expenses.length, categories: {} }) });
    vm.runInContext(pick(app, 'function _tpLocalWholeKey() {', 'function _tpMarkLocalPartWhole') + pick(app, 'function _tpLocalPartsWhole(', 'async function _ensureCompleteBusinessParts')
      + pick(app, 'function _registerToolStatus() {', 'function openFinanceTools() {'), c);
    await c._fillFinanceToolStatus(overlay);
    return { text: slot.small?.textContent || '', cls: slot.small?.className || '', asked: c.asked, loose: c._tpLocalPartsWhole(['expenses']) };
  };
  assert.deepEqual(await fill({ have: 95 }), { text: '', cls: '', asked: 1, loose: true });
  assert.deepEqual(await fill({ have: 99 }), { text: '', cls: '', asked: 1, loose: true });
  assert.deepEqual(await fill({ have: 100 }), { text: '89٪ سقف این ماه', cls: 'is-warn', asked: 1, loose: true });
  assert.deepEqual(await fill({ have: 95, server: 100 }), { text: '89٪ سقف این ماه', cls: 'is-warn', asked: 1, loose: true });
});

test('new finance styles use logical properties only', () => {
  assert.doesNotMatch(block, /(?:^|[\s;{])(?:left|right|(?:margin|padding|border)-(?:left|right))\s*:|text-align:\s*(?:left|right)/m);
});

test('an expense is two lines on a phone and its own buttons move into the ⋮ menu', () => {
  const row = pick(extra, '<tr data-exp-row=', '</tr>`;');
  assert.match(row, /exp-row-more" onclick="toggleRowMenu\(event,'exp-row-menu-\$\{Number\(e\.id\)\}'\)"/);
  assert.match(row, /class="exp-row-actions" id="exp-row-menu-\$\{Number\(e\.id\)\}"/);
  for (const action of ['duplicateExpense(', 'openExpenseForm(', "openFinanceDestination('staff')", 'deleteExpense(']) {
    assert.equal(row.split(action).length, 2, `${action} is written once`);
    assert.match(row.slice(0, row.indexOf(action)).split('<button').pop(), /exp-act"/);
  }
  const rows = css.slice(css.indexOf('/* ── فهرست هزینه‌ها در گوشی'));
  assert.match(rows, /^\.exp-row-more \{ display:none; \}/m);
  assert.match(rows, /tr\[data-exp-row\]\[hidden\] \{ display:none; \}/, 'the first 8 rows limit still works');
  for (const [cell, line] of Object.entries({ desc: 1, amt: 1, date: 3, cat: 3, acc: 3 })) assert.match(rows, new RegExp(`\\.exp-${cell}-cell \\{ flex:[^;]+; order:${line};`));
});
