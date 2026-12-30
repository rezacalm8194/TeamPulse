// دارایی‌ها و ارزش خالص. همه داده‌ها ساختگی‌اند و محاسبه با تابع‌های خود برنامه سنجیده می‌شود.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');

const SECRET = 'assets-net-worth-test-secret-assets-net-worth';
process.env.JWT_SECRET = process.env.JWT_SECRET || SECRET;
const { applyDocumentPatch } = require('../utils/documentPatch');
const { mergeAndApplyDeletedItems, patchLooksDestructive, looksLikeDestructiveCollectionOverwrite } = require('../utils/deletedItems');
const { teamCanReadCollection, teamWritableCollections, allowedTeamDocumentPatch } = require('../utils/teamTodoMerge');
const { parseQueryReply } = require('../utils/aiGuideQuery');
const { TP_GUIDE } = require('../../app-guide.js');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const FILES = ['app.js', 'app-extra.js', 'app-finance.js'].map(read);
const [app, , finance] = FILES;
const plain = value => JSON.parse(JSON.stringify(value));
const between = (source, from, to) => { const a = source.indexOf(from), b = source.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return source.slice(a, b); };
const block = between(finance, '// ── دارایی‌ها و ارزش خالص ──', '// ── انتقال انتخابی از فایل پشتیبان ──');

function pick(name) {
  const fnRe = new RegExp(`^(?:async )?function ${name}\\([^\\n]*\\}$|^(?:async )?function ${name}\\([\\s\\S]*?\\)\\s*\\{[\\s\\S]*?\\n\\}`, 'm');
  const varRe = new RegExp(`^(?:const|let) ${name} = [^\\n]*;(?=\\s|$)|^(?:const|let) ${name} = [\\s\\S]*?\\n[\\]})]+;`, 'm');
  for (const [n, source] of FILES.entries()) {
    const found = source.match(fnRe) || source.match(varRe);
    if (found) return { at: n * 1e8 + found.index, code: found[0].replace(/^(?:const|let) /, 'var ') };
  }
  throw new Error('not found in the app: ' + name);
}
const APP = ['escapeHtml', 'escapeAttr', '_tpOnclickStr', 'fa', 'faDigits', '_faDigits', 'fmt', 'enDigits', 'div', 'mod', '_ALL_CURRENCIES', '_isKnownCurrency', '_mainCurrency', '_moneyCurrency', '_isTomanCurrency',
  'gregorianToJalali', 'jalaliToGregorian', '_jalaliParse', 'parseJalali', '_formatJalali', '_jalaliKey', '_jalaliDaysInMonth', '_jalaliDayNum', '_daysUntil', '_appTodayGregorianParts', '_receiptAmountNumber', '_numToPersianWords',
  '_studentRelIndex', '_studentSummaryCache', '_studentListSummaryCache', '_groupRowsByStudentId', '_studentRelMaps', '_rowsForStudent', '_studentListSummary', '_studentsForFinance', '_isClientStudent', '_isSupplierStudent', '_partyRoles',
  '_isPackageChargeable', '_packageDefersUntilDue', '_packagePaymentDueDate', '_packageQuantity', '_fxBooksFrom', '_resolvePackageType', '_packageTypeDisplayFields', 'PACKAGE_TYPE_ORPHAN_LABEL', 'PACKAGE_TYPE_ORPHAN_COLOR',
  '_supplierPurchaseTotal', '_rowsForSupplier', '_supplierListSummary', '_suppliersForFinance', '_sortPurchasesNewestFirst', '_lastPurchasePrices', '_costMethod', '_costMethodLabel', '_costBook', '_averageCostBook', '_stockCostPrices', '_ensureCostParts', '_financePolicy', '_serviceMergeKey', '_serviceLabelKey',
  '_stockQty', '_stockStatus', '_stockSummary', '_financialAccountBalance', 'loanSummary', 'loanAmountIn', 'loanDebit', 'chequeQueueRows', '_recordDeletedItems', '_tpIdsOf',
  '_canViewFinanceMargin', '_teamCanSeeFinanceAmounts', '_normalizeTeamPermissions', '_teamCan', '_teamPerm', '_isTeamGuest', '_teamAccessSession'];
const CODE = APP.map(pick).sort((a, b) => a.at - b.at).map(row => row.code).join('\n');
const d = value => value.replace(/\d/g, x => '۰۱۲۳۴۵۶۷۸۹'[x]);
const cheque = (status, amount, extra) => ({ status, amount, due: d('1405/11/01'), ...extra });

const DATA = () => ({
  financial_accounts: [{ id: 1, name: 'صندوق', opening_balance: 1000 }, { id: 2, name: 'بانک', opening_balance: 5000 }],
  account_transfers: [{ id: 1, from_account_id: 2, to_account_id: 1, amount: 700 }],
  package_types: [
    { id: 1, label: 'قهوه', track_stock: true, stock_qty: 10, buy_price: 1 }, { id: 2, label: 'چای', track_stock: true, stock_qty: 4, buy_price: 50 },
    { id: 3, label: 'بی‌قیمت', track_stock: true, stock_qty: 3 }, { id: 4, label: 'تمام‌شده بی‌قیمت', track_stock: true, stock_qty: 0 }, { id: 5, label: 'مشاوره', stock_qty: 9, buy_price: 999 },
  ],
  students: [
    { id: 1, name: 'مریم' }, { id: 2, name: 'علی' }, { id: 3, name: 'پیش‌پرداخت' }, { id: 4, name: 'دلاری' },
    { id: 8, name: 'پخش البرز', is_supplier: true, is_client: false }, { id: 9, name: 'پخش دوم', is_supplier: true, is_client: false },
  ],
  packages: [
    { id: 1, student_id: 1, type_id: 5, total_amount: 3000 }, { id: 2, student_id: 2, type_id: 5, total_amount: 2000 },
    { id: 4, student_id: 4, type_id: 5, total_amount: 500, currency: 'دلار' },
  ],
  payments: [
    { id: 1, student_id: 1, account_id: 1, amount: 400 },
    { id: 2, student_id: 1, account_id: 1, amount: 0, cheque: cheque(0, 1000) }, // در جریان
    { id: 3, student_id: 2, amount: 0, cheque: cheque(2, 600) }, // برگشتی: هنوز طلب است
    { id: 4, student_id: 2, amount: 0, cheque: cheque(0, 300, { handed_off: true, handoff_status: 'confirmed' }) }, // واگذارشده
    { id: 5, student_id: 3, account_id: 2, amount: 250 }, // پیش‌پرداخت بدون فروش
  ],
  purchases: [
    { id: 1, supplier_id: 8, date_jalali: d('1405/09/01'), items: [{ type_id: 1, name: 'قهوه', qty: 20, unit_price: 100 }] },
    { id: 2, supplier_id: 9, date_jalali: d('1405/09/02'), total_amount: 40, currency: 'EUR', items: [] },
  ],
  expenses: [
    { id: 1, amount: 150, account_id: 2 },
    { id: 2, source: 'supplier_payment', supplier_id: 8, amount: 500, account_id: 2 },
    { id: 3, source: 'supplier_payment', supplier_id: 8, amount: 0, cheque: cheque(0, 600) },
    { id: 4, source: 'supplier_payment', supplier_id: 8, amount: 0, cheque_handoff: { payment_id: 4, status: 'confirmed' }, cheque: cheque(0, 300) },
    { id: 5, amount: 80, account_id: 2, cheque: cheque(0, 80) }, // چک هزینه عادی
  ],
  loans: [
    { id: 1, title: 'ملت', installment_amount: 1000, total_installments: 10, paid_before_count: 8, currency: 'ریال', payments: [], status: 'active' },
    { id: 2, title: 'تمام', installment_amount: 9, total_installments: 1, paid_before_count: 1, payments: [], status: 'settled' },
  ],
  assets: [
    { id: 'a1', title: 'دستگاه', category: 'equipment', scope: 'business', amount: 10000, currency: 'تومان', valued_at: d('1405/10/01'), created_at: '2026-12-22T00:00:00.000Z', updated_at: '2026-12-22T00:00:00.000Z' },
    { id: 'a2', title: 'خانه', category: 'property', scope: 'personal', amount: 90000, currency: 'تومان', valued_at: d('1405/01/01') },
    { id: 'a3', title: 'ارز', category: 'gold_fx', scope: 'business', amount: 100, currency: 'دلار', valued_at: d('1405/10/01') },
  ],
});

function runtime({ perms = null, data = DATA(), fields = {}, loaded = true } = {}) {
  const calls = { content: [], toasts: [], queue: [], saves: 0, modals: [], copied: [] };
  const c = vm.createContext({
    console, META: {}, _db: data, currentPage: 'assets', allStudents: [], _sbUser: null, URL, setTimeout,
    TEAM_ACCESS_SESSION_KEY: 'team', localStorage: { getItem: () => (perms ? JSON.stringify({ permissions: perms }) : null) }, TODO_TEAM_PERMISSIONS: [],
    document: { getElementById: id => (id in fields ? fields[id] : null) }, DateService: { disp: value => value || '' },
    _moduleEnabled: () => true, _canSeeSupplierDebts: () => true, _ensureDocumentParts: async () => {}, _ensureCompleteBusinessParts: async () => {}, _ensureOptionalPart: async () => loaded, _tpEnsureExtra: async () => {},
    _tpPartLoaded: () => loaded, _tpLocalPartsWhole: () => false, _businessPartCompleteAndFresh: () => loaded, updateTopbarActions() {}, updatePageTitle() {}, setContent: html => calls.content.push(html), _teamAccessDeniedHtml: () => 'DENIED',
    showToast: (...args) => calls.toasts.push(args), closeModal() {}, openModal: (...args) => calls.modals.push(args), initDatePickers() {}, tpConfirm: async () => true, copyToClipboard: text => calls.copied.push(text),
    currencyOptions: selected => `<option>${selected}</option>`, calendarDateFieldHtml: id => `<input id="${id}">`, readCalendarDateField: id => fields[id]?.value || '',
    _enqueueDurableBusinessDelta: (key, row, op) => calls.queue.push([key, op, row.id]), _save: () => { calls.saves++; },
    _tpUndoableDelete: async ({ run }) => { await run(); return true; },
  });
  c.window = { _activeDBKey: 'w' };
  vm.runInContext(CODE + '\n_appTodayGregorianParts = () => ({ year: 2026, month: 12, day: 29 }); var _todayJalaliStr = () => "' + d('1405/10/08') + '";\n' + block, c);
  return { c, calls, fields, run: code => vm.runInContext(code, c) };
}
const totals = report => Object.fromEntries(plain(report.totals).map(row => [row.currency, [row.assets, row.debts, row.net]]));
const sums = (report, key) => Object.fromEntries(report.money[key]);

test('current assets, fixed assets, debts and net worth are exact and no money is counted twice', () => {
  const { c } = runtime();
  const report = c._computeNetWorth('business');
  // ۶۰۰۰ اول دوره + ۴۰۰ + ۲۵۰ دریافت − ۱۵۰ − ۵۰۰؛ چک‌های وصول‌نشده در آن نیست.
  assert.deepEqual(sums(report, 'cash'), { تومان: 6000 });
  assert.deepEqual(sums(report, 'stock'), { تومان: 1200 }); // ۱۰×۱۰۰ آخرین خرید + ۴×۵۰
  assert.equal(report.info.stockMissing, 1);
  assert.deepEqual(sums(report, 'cheques'), { تومان: 1000 });
  // مریم ۲۶۰۰ − ۱۰۰۰ چک = ۱۶۰۰؛ علی ۲۰۰۰ (برگشتی و واگذارشده هنوز طلب است)
  assert.deepEqual(sums(report, 'receivables'), { تومان: 3600, دلار: 500 });
  assert.deepEqual(sums(report, 'fixed'), { تومان: 10000, دلار: 100 });
  assert.deepEqual(sums(report, 'payables'), { تومان: 900, EUR: 40 }); // ۲۰۰۰ − ۵۰۰ − ۶۰۰ چک
  assert.deepEqual(sums(report, 'chequesOut'), { تومان: 680 });
  assert.deepEqual(sums(report, 'loans'), { تومان: 200 }); // ۲ قسط ۱۰۰۰ ریالی
  assert.deepEqual(sums(report, 'customerCredit'), { تومان: 250 });
  assert.deepEqual(totals(report), { تومان: [21800, 1780, 20020], دلار: [600, 0, 600], EUR: [0, 40, -40] });
  const shares = plain(report.totals[0].parts);
  assert.deepEqual(shares.map(row => row.key), ['cash', 'stock', 'cheques', 'receivables', 'fixed']);
  assert.ok(Math.abs(shares.reduce((sum, row) => sum + row.share, 0) - 100) < 1e-9);
});

test('clearing a cheque moves money between rows and leaves the net worth alone', () => {
  const before = runtime(), data = DATA();
  Object.assign(data.payments[1], { amount: 1000, cheque: cheque(1, 1000) });
  Object.assign(data.expenses[2], { amount: 600, account_id: 2, cheque: cheque(1, 600) });
  const after = runtime({ data });
  assert.equal(totals(after.c._computeNetWorth('business')).تومان[2], totals(before.c._computeNetWorth('business')).تومان[2]);
});

test('personal assets stay out of the business view', () => {
  const { c, run, calls } = runtime();
  assert.deepEqual(totals(c._computeNetWorth('personal')), { تومان: [90000, 0, 90000] });
  assert.equal(totals(c._computeNetWorth('all')).تومان[2], 20020 + 90000);
  run("setNetWorthScope('business')");
  assert.doesNotMatch(calls.content.at(-1), /خانه/);
  run("setNetWorthScope('personal')");
  assert.match(calls.content.at(-1), /خانه[\s\S]*نیاز به به‌روزرسانی قیمت/);
  assert.doesNotMatch(calls.content.at(-1), /مانده وام‌ها|طلب از مشتریان|دستگاه/);
  run('copyNetWorth()');
  assert.doesNotMatch(calls.copied[0], /بدهی‌ها\n|دستگاه/);
});

test('an empty account shows zero, and names are escaped everywhere', () => {
  const empty = runtime({ data: { students: [], packages: [], payments: [], expenses: [], purchases: [] } });
  assert.deepEqual(totals(empty.c._computeNetWorth('business')), { تومان: [0, 0, 0] });
  const data = DATA();
  data.assets[0].title = '<img src=x onerror=1>';
  data.assets[0].id = "x');alert(1);('";
  const { c, run, calls } = runtime({ data });
  run("setNetWorthScope('all')");
  assert.doesNotMatch(calls.content.at(-1) + c._netWorthPrintHtml(c._computeNetWorth('all')), /<img|\('x'\);alert/);
  assert.doesNotMatch(c._netWorthPrintHtml(c._computeNetWorth('all')), /<button/);
});

test('add, edit, price update and delete, each queued for the server', async () => {
  const value = text => ({ value: text });
  const fields = { 'asset-title': value(' خودرو '), 'asset-category': value('vehicle'), 'asset-scope': value('business'), 'asset-amount': value('۱٬۲۰۰٬۰۰۰'), 'asset-currency': value('تومان'), 'asset-date': value(d('1405/10/08')), 'asset-note': value('') };
  const { c, calls, run } = runtime({ fields });
  run("setNetWorthScope('business'); saveAsset()");
  const added = c._db.assets.at(-1);
  assert.match(added.id, /^as[a-z0-9]+$/);
  assert.deepEqual([added.title, added.category, added.scope, added.amount, added.currency, added.valued_at], ['خودرو', 'vehicle', 'business', 1200000, 'تومان', d('1405/10/08')]);
  assert.ok(added.created_at && added.updated_at);
  fields['asset-title'].value = 'پراید';
  fields['asset-scope'].value = 'personal';
  run(`saveAsset('${added.id}')`);
  let row = c._assetById(added.id);
  assert.deepEqual([row.title, row.scope, row.created_at], ['پراید', 'personal', added.created_at]);
  assert.ok(row.updated_at > added.updated_at, 'the server only accepts a newer row');
  assert.equal(run('_nwView.scope'), 'personal', 'the saved row is visible');
  fields['asset-amount'].value = '1500000';
  fields['asset-title'].value = 'نباید عوض شود';
  run(`saveAsset('${added.id}', true)`);
  row = c._assetById(added.id);
  assert.deepEqual([row.title, row.amount, row.scope], ['پراید', 1500000, 'personal']);
  await c.deleteAsset(added.id);
  assert.equal(c._assetById(added.id), undefined);
  assert.ok(c._db._deletedItems.assets[added.id]);
  assert.deepEqual(calls.queue.map(entry => entry[1]), ['upsert', 'upsert', 'upsert', 'delete']);
  const count = c._db.assets.length;
  for (const [key, bad] of [['asset-amount', '0'], ['asset-amount', 'abc'], ['asset-title', ' '], ['asset-date', d('1405/13/01')], ['asset-date', d('1406/01/01')]]) {
    const old = fields[key].value; fields[key].value = bad; run('saveAsset()'); fields[key].value = old;
  }
  assert.equal(c._db.assets.length, count);
  assert.equal(calls.toasts.filter(([, type]) => type === 'error').length, 5);
});

test('the price warning starts after 90 days', () => {
  const { c } = runtime();
  assert.equal(c._assetStale({ valued_at: d('1405/07/08') }), false); // ۹۰ روز
  assert.equal(c._assetStale({ valued_at: d('1405/07/07') }), true);
});

test('staff without finance access see nothing, on the screen and from the server', async () => {
  for (const perms of [['todolist'], ['payments', 'students'], ['suppliers']]) {
    const staff = runtime({ perms });
    await staff.c.renderNetWorth();
    assert.deepEqual(staff.calls.content, ['DENIED'], perms.join());
    staff.run('openAssetForm(); saveAsset(); copyNetWorth(); _paintNetWorth()');
    assert.equal(staff.calls.modals.length + staff.calls.queue.length + staff.calls.copied.length, 0);
    assert.equal(staff.calls.content.length, 1);
    assert.equal(teamCanReadCollection(perms, 'assets'), false);
    assert.ok(!teamWritableCollections(perms).includes('assets'));
    assert.equal(allowedTeamDocumentPatch({ collections: { assets: { upsert: [{ id: 'x' }], delete: ['a1'] } } }, { permissions: perms }).collections.assets, undefined);
  }
  const manager = runtime({ perms: ['dashboard'] });
  await manager.c.renderNetWorth();
  assert.match(manager.calls.content.at(-1), /ارزش خالص/);
  assert.equal(teamCanReadCollection(['dashboard'], 'assets'), true);
  assert.match(app, /_teamCan\('assets'\) \? \[\['gem','دارایی‌ها و ارزش خالص'/);
  assert.match(app, /'reports','assets','admin_panel'/, 'the address opens the page, and renderPage checks access first');
  const partial = runtime({ loaded: false });
  await partial.c.renderNetWorth();
  assert.match(partial.calls.content.at(-1), /عدد ناقص نشان داده نمی‌شود/);
});

test('sync rules: newer row wins, a named delete is final, a silent wipe is refused', () => {
  const rows = ['a', 'b', 'c'].map(id => ({ id, title: id, updated_at: '2026-12-01T00:00:00.000Z' }));
  const upsert = row => applyDocumentPatch({ assets: rows }, { collections: { assets: { upsert: [row] } } }).assets.find(item => item.id === row.id).title;
  assert.equal(upsert({ id: 'a', title: 'تازه', updated_at: '2026-12-02T00:00:00.000Z' }), 'تازه');
  assert.equal(upsert({ id: 'a', title: 'کهنه', updated_at: '2026-11-02T00:00:00.000Z' }), 'a');
  const tombs = { assets: Object.fromEntries(rows.map(row => [row.id, '2026-12-03T00:00:00.000Z'])) };
  assert.equal(mergeAndApplyDeletedItems({ assets: rows }, { assets: [] }).assets.length, 3);
  assert.equal(mergeAndApplyDeletedItems({ assets: [], _deletedItems: tombs }, { assets: rows }).assets.length, 0);
  const wipe = { collections: { assets: { upsert: [], delete: ['a', 'b', 'c'] } } };
  assert.equal(patchLooksDestructive({ assets: rows }, wipe), true);
  assert.equal(patchLooksDestructive({ assets: rows }, { ...wipe, scalars: { _deletedItems: tombs } }), false);
  assert.equal(looksLikeDestructiveCollectionOverwrite({ assets: rows }, { assets: [] }), true);
  assert.equal(looksLikeDestructiveCollectionOverwrite({ assets: rows }, { students: [] }), false, 'an older app that does not send assets is not blocked');
});

test('selective import from a backup file: merge skips copies, replace names what it removes', () => {
  const start = finance.indexOf('// ── انتقال انتخابی از فایل پشتیبان ──');
  const c = vm.createContext({ console, window: {}, META: {}, DEFAULT_META: {}, BUSINESS_PAGINATED_KEYS: [], _stockQty: Number, _catalogCodeIndex: () => () => ({}), _enqueueDurableBusinessDeltas() {}, _invalidateStudentRelIndex() {}, _syncTodoIdAllocator() {} });
  vm.runInContext(['enDigits', '_serviceLabelKey', '_serviceMergeKey', '_recordDeletedItems'].map(name => pick(name).code).join('\n') + finance.slice(start), c);
  const src = { meta: { mainCurrency: 'تومان' }, assets: [{ id: 'z1', title: 'دستگاه', category: 'equipment', scope: 'business', amount: 5 }, { id: 'z2', title: 'مغازه', category: 'property', amount: 7, created_by: 'u' }] };
  let seq = 0;
  const apply = mode => {
    const plan = c._sbiBuild(src, c._db, { sections: ['assets'], mode, batch: 'b', nextId: () => 'as-new' + ++seq });
    c._sbiCommit(plan);
    return plan.report;
  };
  c._db = { students: [], package_types: [], ...plain({ assets: DATA().assets }) };
  assert.equal(c._sbiCounts(src).assets[0].n, 2);
  assert.equal(apply('merge').add.assets, 1);
  assert.deepEqual(plain(c._db.assets.map(row => row.title)), ['دستگاه', 'خانه', 'ارز', 'مغازه']);
  assert.deepEqual([c._db.assets.at(-1).currency, c._db.assets.at(-1).created_by], ['تومان', undefined]);
  assert.equal(apply('merge').add.assets, undefined, 'the same file twice adds nothing');
  assert.equal(apply('replace').remove.assets, 2);
  assert.ok(c._db._deletedItems.selective_replace['assets|a2']);
  assert.deepEqual(plain(c._db.assets.map(row => [row.title, row.amount])), [['دستگاه', 5], ['مغازه', 7]]);
  assert.match(app, /manual: async \(\)=>\{[\s\S]{0,250}_ensureOptionalPart\('assets'\)[\s\S]*?JSON\.stringify\(_db\)/, 'the backup file has the assets even if their page was never opened');
});

test('the assistant answers net worth on the device, with finance access only, and the guide has the topic', async () => {
  for (const q of ['ارزش خالص کسب‌وکارم چقدره؟', 'کل دارایی‌هام چقدره؟', 'جمع دارایی های من چقدر است', 'ارزش خالصم رو بگو']) {
    assert.deepEqual(parseQueryReply('{}', q), { kind: 'query', query: 'net_worth', params: {}, issues: [] }, q);
  }
  for (const q of ['دارایی‌هام رو از کجا ببینم؟', 'ارزش خالص یعنی چی؟', 'ارزش خالص چیه؟']) assert.equal(parseQueryReply('{}', q), null, q);
  assert.equal(parseQueryReply('{"query":"net_worth","params":{"total":5}}', 'وضع مالی کلی من').query, 'net_worth');
  const setup = perms => {
    const r = runtime({ perms });
    Object.assign(r.c, { _tpEnsureChunk: async () => {}, _entityWordPlain: () => 'مشتری', _aiConsent: () => assert.fail('no consent is needed'), _apiFetch: () => assert.fail('nothing may be sent') });
    r.run(read('app-guide.js'));
    return r;
  };
  const owner = setup(null);
  await owner.run("tpGuideAsk('ارزش خالص کسب‌وکارم چقدره؟')");
  const turn = owner.run('_tpGuideTurns().at(-1)');
  assert.equal(turn.state, 'query');
  const stats = Object.fromEntries(turn.query.view.stats.map(row => [row.label, Object.fromEntries(row.money)]));
  assert.deepEqual([stats['ارزش خالص'].تومان, stats['کل دارایی‌ها'].تومان, stats['کل بدهی‌ها'].تومان], [20020, 21800, 1780]);
  assert.match(turn.query.view.notes.join(), /دارایی‌های شخصی/);
  assert.doesNotMatch(turn.a, /\d|[۰-۹]/, 'the sentence for the voice service has no figure');
  const staff = setup(['payments']);
  await staff.run("tpGuideAsk('ارزش خالص کسب‌وکارم چقدره؟')");
  assert.match(staff.run('_tpGuideTurns().at(-1).a'), /دسترسی نداری/);
  const topic = TP_GUIDE.find(row => row.id === 'net-worth');
  assert.equal(topic.go.find, 'دارایی‌ها و ارزش خالص');
});

test('on a real server: second device, stale device, staff access and full backup', async t => {
  const Database = require('better-sqlite3');
  const { sign } = require('../utils/jwt');
  const { ensureAccountTrashSchema } = require('../utils/accountTrash');
  const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
  const { ensureDocumentStoreSchema, writeWorkspaceDocument } = require('../utils/documentStore');
  const { collectAccountAppBackup, restoreAccountAppBackup } = require('../utils/userBackup');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-assets-'));
  const file = path.join(dir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner', is_active INTEGER DEFAULT 1, token_version INTEGER DEFAULT 0,
    business_name TEXT, business_type TEXT, plan TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  ensureAccountTrashSchema(db); ensureTeamAccessSchema(db); ensureDocumentStoreSchema(db);
  for (const id of ['owner', 'manager', 'seller']) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, id + '@example.test', 'x', id);
  const members = [['manager', ['dashboard']], ['seller', ['payments', 'students']]];
  for (const [id, perms] of members) db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
    VALUES ('owner','default',?,'1',?,'active',?)`).run(id + '@example.test', 'inv-' + id, JSON.stringify(perms));
  writeWorkspaceDocument(db, workspaceStorageKey('owner', 'default'), {
    team_members: members.map(([id, permissions]) => ({ id: 'inv-' + id, email: id + '@example.test', staff_id: '1', permissions })), students: [{ id: 1, name: 'مینا' }],
  }, { replaceAll: true });
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), DB_PATH: file, DB_SNAPSHOT_DISABLED: '1', STORAGE_ROOT: path.join(dir, 'storage'), LOG_DIR: path.join(dir, 'logs') } });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => (child.exitCode == null ? child.once('exit', resolve) : resolve()));
    db.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const call = async (user, url, method = 'GET', body) => {
    const res = await fetch(`http://127.0.0.1:${port}/api/data/owner${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${sign({ id: user })}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(`http://127.0.0.1:${port}/api/health`).then(res => res.ok, () => false);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'server did not start');
  const delta = async (user, change, scalars) => call(user, '/delta', 'POST', { base_etag: (await call(user, '/status')).body.etag, collections: { assets: { upsert: [], delete: [], ...change } }, ...(scalars ? { scalars } : {}) });
  const seen = async user => ((await call(user, '?include=assets')).body.data?.assets || []).map(row => [row.id, row.amount]).sort();
  const row = (id, amount, day, extra) => ({ id, title: id, amount, scope: 'business', updated_at: `2026-12-${day}T08:00:00.000Z`, ...extra });
  const first = await call('owner', '?include=assets');
  assert.ok(!first.body.available_parts?.includes('assets'), 'an account without assets says so, and the first save can sync');

  assert.equal((await delta('owner', { upsert: [row('a1', 100, 10), row('a2', 200, 10)] })).status, 200);
  assert.deepEqual(await seen('owner'), [['a1', 100], ['a2', 200]]);
  await delta('owner', { upsert: [row('a1', 150, 11)] });
  await delta('owner', { upsert: [row('a1', 90, 9)] }); // دستگاه عقب‌مانده
  assert.deepEqual(await seen('owner'), [['a1', 150], ['a2', 200]]);

  assert.deepEqual(await seen('seller'), []);
  await delta('seller', { upsert: [row('hack', 1, 20)], delete: ['a1'] });
  assert.deepEqual(await seen('manager'), [['a1', 150], ['a2', 200]]);
  await delta('manager', { upsert: [row('a3', 300, 12)] });
  assert.deepEqual(await seen('owner'), [['a1', 150], ['a2', 200], ['a3', 300]]);

  const at = '2026-12-13T08:00:00.000Z';
  assert.equal((await delta('owner', { delete: ['a2'] }, { _deletedItems: { assets: { a2: at } } })).status, 200);
  const other = (await call('owner', '?include=assets')).body.data;
  assert.ok(other._deletedItems.assets.a2, 'the second device is told about the delete');
  await delta('owner', { upsert: [row('a2', 999, 14)] }); // دستگاهی که هنوز ردیف حذف‌شده را دارد
  assert.deepEqual(await seen('owner'), [['a1', 150], ['a3', 300]], 'a deleted asset does not come back');

  const backup = plain(collectAccountAppBackup(db, { id: 'owner' }));
  assert.equal(backup.meta.item_counts.assets, 2);
  await delta('owner', { delete: ['a1'] }, { _deletedItems: { assets: { a1: at } } });
  assert.deepEqual(await seen('owner'), [['a3', 300]]);
  restoreAccountAppBackup(db, 'owner', backup);
  assert.deepEqual(await seen('owner'), [['a1', 150], ['a3', 300]]);
});
