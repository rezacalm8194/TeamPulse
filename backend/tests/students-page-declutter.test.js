const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = resolve(__dirname, '../..');
const read = file => readFileSync(resolve(root, file), 'utf8');
const app = read('app.js');
const css = read('app.css');
const students = [
  { id: 1, balance: 200, customer_category: 'شرکتی', packages: [{ type_label: 'مشاوره' }] },
  { id: 2, balance: 0, customer_category: 'شخصی', packages: [] },
];

function client(overrides = {}) {
  const ctx = vm.createContext({
    window: { _customerLevelData: { by: 'paid', options: [['paid', 'دریافتی']], levels: new Map([['1', 'gold']]) } },
    CUSTOMER_LEVELS: { gold: { icon: '🥇' }, silver: { icon: '🥈' }, bronze: { icon: '🥉' } },
    _customerLevelLabel: key => ({ gold: 'طلایی', silver: 'نقره‌ای', bronze: 'برنزی' }[key]),
    _invoiceText: fa => fa,
    _teamCanSeeFinanceAmounts: () => true,
    _teamAccessSession: () => null,
    _accountOverdueStudentIds: () => new Set(['1']),
    _myOpenCustomerFollowupsCount: () => 2,
    isCustomerAccountTab: () => false,
    _canCreateFollowups: () => true,
    uniqueDisplayPackages: packages => packages,
    fa: value => String(value).replace(/[0-9]/g, digit => '۰۱۲۳۴۵۶۷۸۹'[digit]),
    stuChip: 'all', stuCatFilter: '', stuLevelFilter: '', stuQuietDays: 0, stuSort: '', stuAdvancedFiltersOpen: false,
    ...overrides,
  });
  for (const name of [
    '_customerOwes', 'escapeHtml', 'escapeAttr', 'studentLevelChipsHtml', 'studentCategoryChipsHtml', '_studentActiveAdvancedFilters',
    'studentFilterSummaryHtml', 'studentAccountChipBarHtml', 'toggleStuAdvancedFilters', 'openStudentsToolsSheet',
  ]) {
    const source = app.match(new RegExp(`^function ${name}\\([\\s\\S]*?^\\}\\r?$`, 'm'))?.[0];
    assert.ok(source, name);
    vm.runInContext(source, ctx);
  }
  return ctx;
}

test('filter button counts only effective advanced filters and the panel starts collapsed', () => {
  const ctx = client();
  const render = () => ctx.studentAccountChipBarHtml(students, [students[0]]);
  const initial = render();
  assert.match(initial, /aria-expanded="false"[^>]*>🎛 فیلترها<\/button>/);
  assert.match(initial, /class="stu-adv-filters" hidden/);
  assert.match(initial, /⏰ عقب‌افتاده/);
  assert.match(initial, /📌 پیگیری‌های من <span class="stu-followup-badge">۲<\/span>/);
  assert.match(initial, /class="stu-adv-filters" hidden>[\s\S]*setCustomerLevelBasis[\s\S]*setStuCatFilter[\s\S]*فیلتر خدمت یا پکیج/);
  ctx.stuChip = 'debt';
  ctx.stuCatFilter = 'شرکتی';
  assert.match(render(), /🎛 فیلترها \(۱\)/);
  ctx.stuChip = 'مشاوره';
  ctx.stuLevelFilter = 'gold';
  ctx.stuQuietDays = 30;
  assert.match(render(), /🎛 فیلترها \(۴\)/);
  ctx._teamCanSeeFinanceAmounts = () => false;
  assert.match(render(), /🎛 فیلترها \(۲\)/);
  assert.doesNotMatch(ctx.studentAccountChipBarHtml([students[0]]), /aria-label="فیلتر دسته‌بندی"/);
});

test('the filter panel toggles without a repaint and stays open when rendering a changed filter', () => {
  const panel = { hidden: true };
  let expanded;
  const ctx = client({ document: { getElementById: () => panel } });
  const button = {
    getAttribute: () => 'stu-adv-filters',
    setAttribute: (name, value) => { assert.equal(name, 'aria-expanded'); expanded = value; },
  };
  ctx.toggleStuAdvancedFilters(button);
  assert.equal(panel.hidden, false);
  assert.equal(expanded, 'true');
  ctx.stuQuietDays = 30;
  assert.match(ctx.studentAccountChipBarHtml(students), /aria-expanded="true"[^>]*>🎛 فیلترها \(۱\)/);
  ctx.toggleStuAdvancedFilters(button);
  assert.equal(panel.hidden, true);
  assert.equal(expanded, 'false');
});

test('filter summary only appears when a filter applies and keeps filtered follow-up', () => {
  const ctx = client({ stuSort: 'name' });
  assert.equal(ctx.studentFilterSummaryHtml(students, students), '');
  ctx.stuChip = 'debt';
  const filtered = ctx.studentFilterSummaryHtml(students, [students[0]]);
  assert.match(filtered, /۱ از ۲ نفر[\s\S]*بدهکار/);
  assert.match(filtered, /onclick="clearStuFilters\(\)">✕ نمایش همه/);
  assert.match(filtered, /onclick="openBulkFollowup\(\)">\+ پیگیری این ۱ نفر/);
  assert.doesNotMatch(ctx.studentFilterSummaryHtml(students, []), /openBulkFollowup/);
  ctx.stuChip = 'all';
  ctx.stuQuietDays = 30;
  ctx.window._customerLevelData = null;
  assert.equal(ctx.studentFilterSummaryHtml(students, students), '');
});

test('tools group discover, Excel, columns and bulk follow-up with their actual handlers', () => {
  const calls = [];
  const handlers = {};
  const sheet = {
    classList: { add() {} },
    addEventListener() {}, remove() {}, querySelector: () => null,
    querySelectorAll() {
      return [...this.innerHTML.matchAll(/data-stu-tool="(\d+)"/g)].map(([, index]) => ({
        dataset: { stuTool: index },
        addEventListener: (_, click) => { handlers[index] = click; },
      }));
    },
  };
  const ctx = client({
    document: { getElementById: () => null, createElement: () => sheet, body: { appendChild() {} } },
    allStudents: students,
    _sbUser: {},
    _teamCan: () => true,
    _customerExtraColumns: () => ({ all: ['شهر'] }),
    _entityWord: () => 'مشتریان',
    requestAnimationFrame: callback => callback(),
    openPartyDiscover: () => calls.push('discover'),
    exportCustomerList: () => calls.push('excel'),
    openCustomerColumnsPicker: () => calls.push('columns'),
    openBulkFollowup: () => calls.push('followup'),
  });
  ctx.openStudentsToolsSheet();
  assert.match(sheet.innerHTML, /پرونده و پیگیری[\s\S]*پیگیری گروهی[\s\S]*عضو تیم‌پالس[\s\S]*فهرست و اکسل[\s\S]*انتخاب ستون‌ها[\s\S]*خروجی اکسل/);
  for (const label of ['عضو تیم‌پالس', 'خروجی اکسل', 'انتخاب ستون‌ها', 'پیگیری گروهی']) {
    const button = [...sheet.innerHTML.matchAll(/data-stu-tool="(\d+)"[^>]*>([^]*?)<\/button>/g)].find(([, , html]) => html.includes(`<b>${label}</b>`));
    handlers[button[1]]();
  }
  assert.deepEqual(calls, ['discover', 'excel', 'columns', 'followup']);
  assert.doesNotMatch(app + css + read('app-partylinks.js'), /stu-sub-actions|pl-discover-entry/);
});

test('status chips scroll on one line and mobile controls stay together with logical dimensions', () => {
  const status = css.match(/\.stu-status-chips\s*\{[^}]+\}/)[0];
  assert.match(status, /flex-wrap:nowrap/);
  assert.match(status, /overflow-x:auto/);
  assert.match(status, /-webkit-overflow-scrolling:touch/);
  assert.match(css, /\.stu-status-chips \.chip\s*\{[^}]*white-space:nowrap/);
  assert.match(css, /\.stu-filter-bar \{ flex-direction:column;[^}]*\}\s*\.stu-filter-controls \{[^}]*flex-wrap:nowrap/);
  assert.match(css, /\.stu-adv-filters\[hidden\] \{ display:none/);
  assert.match(status, /min-inline-size:0/);
  assert.match(status, /padding-inline:/);
  assert.doesNotMatch(status, /padding-(?:left|right)|margin-(?:left|right)|[;{]\s*(?:width|height):/);
});
