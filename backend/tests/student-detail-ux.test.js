const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = resolve(__dirname, '../..');
const app = readFileSync(resolve(root, 'app.js'), 'utf8');
const css = readFileSync(resolve(root, 'app.css'), 'utf8');

function client(overrides = {}) {
  const ctx = vm.createContext({
    META: { modules: { sessions: true } },
    _workspaceModuleDefault: () => true,
    _teamPerm: key => key === 'sessions',
    _customerInvoiceMenuItemHtml: () => '',
    studentAccountNameCellHtml: () => '',
    studentAccountMetaHtml: () => '',
    customerFollowupSummary: () => '',
    customerLevelBadgeHtml: () => '',
    _customerExtraMobileHtml: () => '',
    avatar: () => '',
    FAMILIES: [],
    _aiTextHidden: () => '',
    ...overrides,
  });
  for (const name of [
    'escapeHtml', '_moduleEnabled', '_aiReviewAllowed', '_tpStuQuickSession', 'studentAccountRowMenuHtml',
    'studentAccountTableRowsHtml', 'studentAccountMobileHtml', 'studentPinnedNoteHtml', 'studentMemoryCueHtml', 'openStudentDetail',
  ]) {
    const source = app.match(new RegExp(`^(?:async )?function ${name}\\([^\\r\\n]*(?:\\}\\r?$|[\\s\\S]*?^\\}\\r?$)`, 'm'))?.[0];
    assert.ok(source, name);
    vm.runInContext(source, ctx);
  }
  return ctx;
}

const student = { id: 21, name: 'مشتری', lname: 'نمونه', balance: 800, date_jalali: '1405/09/29' };

test('desktop and mobile case rows show the same permitted one-click session action', async () => {
  let stopped = false;
  const ctx = client({ openAddSessionGeneral: async id => { assert.equal(id, 21); return 'opened'; } });
  for (const render of [ctx.studentAccountTableRowsHtml, ctx.studentAccountMobileHtml]) {
    const html = render([student], 'case', false);
    assert.match(html, /🛍 خرید<\/button>[\s\S]*onclick="_tpStuQuickSession\(event,21\)"[^>]*>📅 جلسه<\/button>[\s\S]*>⋮<\/button>/);
    ctx.META.modules.sessions = false;
    assert.doesNotMatch(render([student], 'case', false), /stu-quick-session/);
    ctx.META.modules.sessions = true;
    ctx._teamPerm = () => false;
    assert.doesNotMatch(render([student], 'case', false), /stu-quick-session/);
    ctx._teamPerm = key => key === 'sessions';
    assert.doesNotMatch(render([student], 'account', false, { accountBalanceView: true }), /stu-quick-session/);
  }
  assert.equal(await ctx._tpStuQuickSession({ stopPropagation() { stopped = true; } }, 21), 'opened');
  assert.equal(stopped, true);
});

function detailClient(s) {
  return client({
    _db: { students: [s] },
    _ensureCompleteBusinessParts: async () => {},
    _studentSummary: value => value,
    window: { api: {
      payments: { getByStudent: async () => [] },
      packages: { getByStudent: async () => [] },
      wallet: { history: async () => [] },
    } },
    DateService: { disp: value => value },
    _aiTextHidden: () => '',
    _entityWord: () => 'مشتری',
    customerFollowupSection: () => '',
    studentPauseBannerHtml: () => '',
    _studentIsPaused: () => false,
    _aiReviewAllowed: () => false,
    studentExtraInfoRowsHtml: () => '<div class="detail-row">شهر نمونه</div>',
    _studentTodosSectionHtml: () => '',
    studentTimelineHtml: () => '',
    _curLabel: () => 'تومان',
    fmt: value => value || '۰',
    balanceHtml: value => value,
    _studentCreditTermsSectionHtml: () => '',
    _customerCanInvoice: () => false,
    _fillCustomerGlance: async () => {},
    document: { getElementById: () => null },
  });
}

test('detail highlights the session quick action and moves delete and secondary actions into More', async () => {
  const ctx = detailClient(student);
  let modal;
  ctx.openModal = (_, body, actions, opts) => { modal = { body, actions, opts }; };
  await ctx.openStudentDetail(21);
  assert.ok(modal.body.indexOf('customer-brief-output') < modal.body.indexOf('stu-detail-quickbar'));
  const quickbar = modal.body.match(/<div class="stu-detail-quickbar"[\s\S]+?<\/div>/)[0];
  assert.match(quickbar, /btn-primary[^>]+openAddSessionGeneral\(21\)"[^>]*>\+ ثبت جلسه/);
  for (const [label, action] of [['ثبت پرداخت', 'openAddPayment'], ['فروش جدید', 'openNewPurchase'], ['صورتحساب', 'openStudentTransactions']]) {
    assert.ok(quickbar.includes(`${action}(21)">${label}`));
  }
  assert.deepEqual(Array.from(modal.actions, item => item.label), ['ویرایش مشخصات', 'بستن']);
  assert.match(modal.opts.actionsSuffixHtml, /<details class="stu-detail-more">[\s\S]*⋯ بیشتر[\s\S]*⏰ یادآوری پرداخت[\s\S]*📑 صورتحساب[\s\S]*بله‌پی[\s\S]*role="separator"[\s\S]*class="row-menu-item danger" onclick="closeModal\(\);deleteStudent\(21\)"/);
  assert.doesNotMatch(modal.body, /deleteStudent\(/);
  assert.match(app, /\.join\(''\) \+ \(opts\.actionsSuffixHtml \|\| ''\)/);
  ctx._teamPerm = () => false;
  await ctx.openStudentDetail(21);
  assert.doesNotMatch(modal.body, /openAddSessionGeneral/);
  assert.equal(modal.actions.length, 2);
});

test('blank notes and optional profile values take up only the necessary space', async () => {
  const ctx = detailClient({ ...student, phone: '09120000000', customer_category: ' ', address: '', organization_name: null });
  const blank = ctx.studentPinnedNoteHtml({ id: 21, pinned_note: ' ' });
  assert.match(blank, /student-pinned-note is-empty.*\n.*📌 یادداشت پین‌شده‌ای نیست/);
  assert.match(blank, /openStudentPinnedNote\(21\)"[^>]*>\+ افزودن/);
  assert.doesNotMatch(blank, /<p>|برداشتن پین/);
  const filled = ctx.studentPinnedNoteHtml({ id: 21, pinned_note: '<مهم>' });
  assert.match(filled, /&lt;مهم&gt;[\s\S]*حذف پین/);
  assert.doesNotMatch(filled, /is-empty/);
  let body;
  ctx.openModal = (_, html) => { body = html; };
  await ctx.openStudentDetail(21);
  const info = body.match(/<div class="detail-section stu-detail-info">([\s\S]+?)<section class="detail-section" id="student-timeline">/)[1];
  assert.match(info, /تلفن[\s\S]*09120000000[\s\S]*شهر نمونه/);
  assert.match(info, /اطلاعات مشتری/);
  assert.doesNotMatch(info, /دسته‌بندی مشتری|نام مجموعه|آدرس|>—</);
});

test('case button labels stay on one line and profile styles adapt using logical dimensions', () => {
  const styles = css.match(/\.stu-quick-buy, \.stu-quick-session[\s\S]+?\n\.stu-cat-chips/)[0];
  assert.match(styles, /white-space:nowrap/);
  assert.match(styles, /repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(styles, /@media \(max-width:768px\)[\s\S]*\.stu-detail-info-grid \{ grid-template-columns:minmax\(0,1fr\)/);
  assert.match(styles, /inset-block-end:/);
  assert.match(styles, /padding-inline:/);
  assert.doesNotMatch(styles, /\b(?:padding|margin)-(?:left|right)|(?:[;{]\s*)(?:width|height|left|right):/);
  assert.match(css, /\.student-pinned-note\.is-empty\s*\{[^}]*min-block-size:40px/);
});
