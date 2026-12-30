'use strict';
// سقف اعتبار عددی مشتری: محاسبه، حالت هشدار، قفل پرسنل، استثنای مدیر و کنترل سرور.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const Database = require('better-sqlite3');
const alloc = require('../../app-allocations');
const { transactInvoice } = require('../utils/invoices');
const { keepOwnerCredit } = require('../utils/teamCreditGuard');
const { teamMetaForRead } = require('../utils/teamTodoMerge');
const { ensureDocumentStoreSchema, writeWorkspaceDocument, loadWorkspaceDocument } = require('../utils/documentStore');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const fn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
};
const plain = value => JSON.parse(JSON.stringify(value));

// ── محاسبه ──
test('an uncleared cheque is counted once, whichever way its row was stored', () => {
  const position = payments => alloc.customerCreditPosition({ packages: [{ total_amount: 1000 }], payments });
  // برنامه چک وصول‌نشده را با مبلغ صفر ثبت می‌کند: مانده ۱۰۰۰ است، نه ۱۶۰۰
  const now = position([{ amount: 0, cheque: { status: 0, amount: 600 } }]);
  assert.deepEqual([now.used, now.openDebt, now.pendingCheques], [1000, 400, 600]);
  // ردیف قدیمی که مبلغ چک را دریافت حساب کرده بود
  assert.equal(position([{ amount: 600, cheque: { status: 0, amount: 600 } }]).used, 1000);
  assert.equal(position([{ amount: 600, cheque: { status: 1, amount: 600 } }]).used, 400);
  const bounced = position([{ amount: 0, cheque: { status: 2, amount: 600 } }]);
  assert.deepEqual([bounced.used, bounced.pendingCheques], [1000, 0]);
});

test('previous debt, wallet, returns, future-due sales and other currencies', () => {
  const position = alloc.customerCreditPosition({
    wallet: 50, isMain: c => !c || c === 'تومان', isChargeable: row => !row.future,
    packages: [{ total_amount: 1000, initial_cost: 200 }, { total_amount: -100, sale_return: true }, { total_amount: 300, future: true }, { total_amount: 9000, currency: 'USD' }],
    payments: [{ amount: 400 }, { amount: 5000, currency: 'USD' }],
  });
  assert.deepEqual(position, { net: 950, used: 950, pendingCheques: 0, notDueYet: 300, openDebt: 650 });
  // بستانکار: مصرف صفر است و اعتبارش از نسیه تازه کم می‌شود
  const credit = alloc.customerCreditPosition({ payments: [{ amount: 300 }] });
  assert.deepEqual([credit.net, credit.used], [-300, 0]);
  assert.equal(alloc.evaluateCreditLimit({ limit: 500, position: credit, newUnpaid: 800 }).action, 'ok');
});

test('the decision follows the mode and who is selling; the exact limit is still allowed', () => {
  const position = { net: 700, used: 700, pendingCheques: 0, notDueYet: 0, openDebt: 700 };
  const decide = extra => alloc.evaluateCreditLimit({ limit: 1000, position, newUnpaid: 400, ...extra });
  assert.deepEqual([decide().action, decide().over, decide().after], ['warn', 100, 1100]);
  assert.equal(decide({ isStaff: true }).action, 'warn');
  assert.equal(decide({ mode: 'block', isStaff: true }).action, 'block');
  assert.equal(decide({ mode: 'block' }).action, 'override');
  assert.equal(decide({ mode: 'block', isStaff: true, newUnpaid: 300 }).action, 'ok');
  // فروش نقدی قفل نمی‌شود، حتی اگر مشتری از قبل از سقف رد شده باشد
  assert.equal(decide({ mode: 'block', isStaff: true, limit: 100, newUnpaid: 0 }).action, 'ok');
  assert.equal(decide({ limit: 0, mode: 'block', isStaff: true, newUnpaid: 1 }).action, 'block');
  for (const limit of [undefined, null, '', '500', -1, 1.5, NaN]) assert.equal(decide({ limit }), null);
});

test('typed limits and the policy setting', () => {
  assert.deepEqual(alloc.parseCreditLimitInput(' ۵۰٬۰۰۰٬۰۰۰ '), { ok: true, value: 50000000 });
  assert.deepEqual(alloc.parseCreditLimitInput(''), { ok: true, value: undefined });
  assert.deepEqual(alloc.parseCreditLimitInput('0'), { ok: true, value: 0 });
  for (const bad of ['-5', '1.5', 'abc']) assert.equal(alloc.parseCreditLimitInput(bad).ok, false);
  assert.deepEqual(alloc.parseFinancePolicyInput({ credit_limit_mode: 'block' }), { ok: true, value: { credit_limit_mode: 'block' } });
  assert.deepEqual(alloc.parseFinancePolicyInput({ credit_limit_mode: 'warn' }), { ok: true, value: undefined });
  assert.equal(alloc.sanitizeFinancePolicy({ credit_limit_mode: 'x' }), undefined);
  // گوشی پرسنل باید حالت قفل را بداند، ولی هزینه ثابت را نه
  const meta = { finance_policy: { credit_limit_mode: 'block', fixed_monthly_cost: 9 } };
  for (const perm of ['payments', 'families']) assert.deepEqual(plain(teamMetaForRead(meta, [perm]).finance_policy), { credit_limit_mode: 'block' });
});

test('evaluateCustomerCreditTerms adds the limit and stays unchanged without one', () => {
  const history = { delayDays: 3, bouncedCheques: 0, openBalance: 0, hasHistory: true };
  const position = alloc.customerCreditPosition({ packages: [{ total_amount: 900 }] });
  assert.equal('credit' in alloc.evaluateCustomerCreditTerms(history), false);
  const under = alloc.evaluateCustomerCreditTerms({ ...history, creditLimit: 1000, creditPosition: position });
  assert.deepEqual([under.level, under.credit.remaining], ['free', 100]);
  const over = alloc.evaluateCustomerCreditTerms({ ...history, creditLimit: 500, creditPosition: position });
  assert.deepEqual([over.level, over.reasons], ['strict', [{ kind: 'limit', limit: 500, used: 900, over: 400 }]]);
});

// ── فرم‌ها ──
const CLIENT = ['_canEditCreditLimit', '_creditCustomer', '_creditLimitState', '_creditBreakdownParts', '_creditLimitHtml', '_showCreditLimit',
  '_renderSaleCreditLimit', '_invoiceNewUnpaid', '_renderInvoiceCreditLimit', '_askCreditOverride', '_guardCreditLimit', '_creditOverrideHtml',
  '_studentCreditLimitHtml', 'saveStudentCreditLimit', '_studentCreditTermsSectionHtml', '_customerCreditAdviceHtml'];

function client({ staff = false, mode, limit = 1000, debt = 700, perms = ['payments'], answers = [], fresh = true, els = {}, extra = {} } = {}) {
  const log = [];
  const ctx = vm.createContext({
    log, allStudents: [], _sbUser: { id: 'u1' }, window: { api: {} },
    _db: { students: [{ id: 7, name: 'سارا', ...(limit === null ? {} : { credit_limit: limit }) }], packages: [{ id: 1, student_id: 7, total_amount: debt }], payments: [] },
    document: { getElementById: id => els[id] || null },
    _isTeamGuest: () => staff, _teamPerm: key => !staff || perms.includes(key), _teamCanWriteOwnerStudents: () => !staff || perms.includes('students'),
    _financePolicy: () => mode ? { credit_limit_mode: mode } : undefined, _canViewFinanceMargin: () => !staff || perms.includes('payments'),
    _mainCurrency: () => 'تومان', _curLabel: () => 'تومان', _isTomanCurrency: c => !c || c === 'تومان', _isPackageChargeable: () => true,
    _moneyCurrency: c => c || 'تومان', _invoiceText: value => value, _moneyLabel: amount => `${amount} تومان`, escapeHtml: String, fmt: String, fa: String,
    _ensureCompleteBusinessParts: async () => { log.push(['load']); }, _businessPartCompleteAndFresh: () => fresh,
    tpAlert: async (text, opts) => { log.push(['alert', opts?.title || text]); }, showToast: (text, kind) => log.push(['toast', kind, text]),
    _tpDialog: async options => { log.push(['ask', options.okText, options.message]); return answers.shift(); },
    _invoiceCustomerHistory: () => ({ delayDays: 2, bouncedCheques: 0, openBalance: 0, hasHistory: true }),
    _studentBeforeEdit: row => plain(row), _stampStudentEdit: () => log.push(['stamp']), _queueStudentRow: () => log.push(['queue']), _save: () => log.push(['save']),
    ...extra,
  });
  ctx._rowsForStudent = (key, id) => ctx._db[key].filter(row => row.student_id === id);
  vm.runInContext(read('app-allocations.js') + '\n' + CLIENT.map(name => fn(app, name)).join('\n'), ctx);
  return ctx;
}

test('a customer without a limit is never bothered: nothing loaded, asked or shown', async () => {
  const box = { dataset: {}, hidden: false, innerHTML: '' };
  const ctx = client({ limit: null, staff: true, mode: 'block', fresh: false });
  assert.deepEqual(plain(await ctx._guardCreditLimit(7, 1e9)), { ok: true });
  ctx._showCreditLimit(box, 7, 1e9, () => {});
  assert.deepEqual([box.hidden, box.innerHTML, ctx.log.length], [true, '', 0]);
});

test('warning mode: a red box, and nobody is stopped', async () => {
  for (const staff of [false, true]) {
    const ctx = client({ staff });
    const html = ctx._creditLimitHtml(ctx._creditLimitState(7, 400));
    assert.match(html, /is-over/);
    assert.match(html, /100 تومان بیشتر از سقف اعتبار/);
    assert.match(html, /بدهی باز: 700 تومان · نسیه همین فروش: 400 تومان/);
    assert.match(html, /فقط هشدار/);
    assert.deepEqual(plain(await ctx._guardCreditLimit(7, 400)), { ok: true });
    assert.deepEqual(plain(ctx.log), [['load']]);
    await ctx._guardCreditLimit(7, 400, { notice: true });
    assert.equal(ctx.log.at(-1)[1], 'warning');
  }
  const ctx = client();
  assert.doesNotMatch(ctx._creditLimitHtml(ctx._creditLimitState(7, 300)), /is-over/);
});

test('strict mode: staff are stopped, also while the balance is not fully loaded; cash goes through', async () => {
  const ctx = client({ staff: true, mode: 'block' });
  assert.match(ctx._creditLimitHtml(ctx._creditLimitState(7, 400)), /برای شما بسته است/);
  assert.deepEqual(plain(await ctx._guardCreditLimit(7, 400)), { ok: false });
  assert.match(ctx.log.at(-1)[1], /100 تومان بیشتر از سقف اعتبار/);
  assert.deepEqual(plain(await ctx._guardCreditLimit(7, 300)), { ok: true });
  assert.deepEqual(plain(await ctx._guardCreditLimit(7, 0)), { ok: true });
  const partial = client({ staff: true, mode: 'block', debt: 0, fresh: false });
  assert.deepEqual(plain(await partial._guardCreditLimit(7, 10)), { ok: false });
  assert.match(partial.log.at(-1)[1], /هنوز کامل نرسیده/);
});

test('strict mode: the owner must write a reason; closing the window saves nothing', async () => {
  const ctx = client({ mode: 'block', answers: ['   ', ' مشتری  قدیمی '] });
  const result = await ctx._guardCreditLimit(7, 400);
  assert.equal(result.ok, true);
  assert.deepEqual([result.override.reason, result.override.by, result.override.limit, result.override.after], ['مشتری قدیمی', 'u1', 1000, 1100]);
  assert.deepEqual(ctx.log.filter(row => row[0] === 'ask').map(row => row[1]), ['ثبت با مسئولیت مدیر', 'ثبت با مسئولیت مدیر']);
  assert.deepEqual(plain(await client({ mode: 'block', answers: [null] })._guardCreditLimit(7, 400)), { ok: false });
});

function saleContext(options, { cash = '', services } = {}) {
  const fields = { 'np-student-id': '7', 'np-current': cash, 'np-pay-currency': 'تومان' };
  const sales = [];
  const ctx = client({ ...options, extra: {
    currentPage: 'payments', _paymentsTab: 'purchases', _studentsTab: '',
    document: { getElementById: id => id in fields ? { value: fields[id], focus() {} } : null },
    resolveNewPurchaseExtraService: async () => null, readCalendarDateField: () => '', readPurchaseDeferUntilDue: () => false,
    collectNewPurchaseServices: () => services || [{ type_id: 1, quantity: 1, unit_price: 250, total_amount: 250 }, { type_id: 2, quantity: 1, unit_price: 150, total_amount: 150 }],
    _isAnonymousStudent: () => false, _addCustomerSaleNote() {}, _packageQuantity: row => row.quantity, closeModal: () => ctx.log.push(['close']), renderPayments: async () => {},
  } });
  ctx.window.api = { packages: { add: async row => { sales.push(plain(row)); return { ok: true, id: sales.length }; } } };
  vm.runInContext(['_splitPurchasePayments', 'saveNewPurchase'].map(name => fn(app, name)).join('\n'), ctx);
  return { ctx, sales };
}

test('single sale: staff blocked, owner override kept on the sale, cash and warning mode saved', async () => {
  const blocked = saleContext({ staff: true, mode: 'block' });
  await blocked.ctx.saveNewPurchase(7);
  assert.equal(blocked.sales.length, 0);
  assert.ok(!blocked.ctx.log.some(row => row[0] === 'close'), 'فرم باز می‌ماند');
  assert.equal(blocked.ctx.window._savingNewPurchase, false);

  const cash = saleContext({ staff: true, mode: 'block' }, { cash: '100' });
  await cash.ctx.saveNewPurchase(7);
  assert.equal(cash.sales.length, 2);

  const owner = saleContext({ mode: 'block', answers: ['ضمانت دارد'] });
  await owner.ctx.saveNewPurchase(7);
  assert.deepEqual(owner.sales.map(row => row.credit_override?.reason), ['ضمانت دارد', undefined]);

  const cancelled = saleContext({ mode: 'block', answers: [null] });
  await cancelled.ctx.saveNewPurchase(7);
  assert.equal(cancelled.sales.length, 0);

  const warned = saleContext({ staff: true });
  await warned.ctx.saveNewPurchase(7);
  assert.equal(warned.sales.length, 2);
  assert.ok(!warned.ctx.log.some(row => ['alert', 'ask'].includes(row[0])));
  // ارز دیگر با سقف تومانی سنجیده نمی‌شود
  const foreign = saleContext({ staff: true, mode: 'block' }, { services: [{ type_id: 1, quantity: 1, total_amount: 9999, currency: 'USD' }] });
  await foreign.ctx.saveNewPurchase(7);
  assert.equal(foreign.sales.length, 1);
});

test('editing a sale only measures what the edit adds', async () => {
  const edit = async (total, options) => {
    const values = { 'ep-total': String(total), 'ep-initial': '0', 'ep-currency': 'تومان', 'ep-qty': '1' };
    const updates = [];
    const ctx = client({ ...options, extra: { currentPage: 'payments', _paymentsTab: '', readCalendarDateField: () => '', readPurchaseDeferUntilDue: () => false,
      document: { getElementById: id => id in values ? { value: values[id] } : null }, _packageQuantity: row => Number(row.quantity) || 1, closeModal() {}, renderPayments: async () => {} } });
    ctx.window.api = { packages: { update: async row => updates.push(plain(row)) } };
    vm.runInContext(fn(finance, 'saveEditPackage'), ctx);
    await ctx.saveEditPackage(1, 7);
    return updates;
  };
  const staff = { staff: true, mode: 'block' };
  assert.equal((await edit(1000, staff)).length, 1);
  assert.equal((await edit(1001, staff)).length, 0);
  assert.equal((await edit(1500, { ...staff, debt: 1600 })).length, 1, 'کم کردن بدهی همیشه آزاد است');
  assert.equal((await edit(1200, { mode: 'block', answers: ['توافق'] }))[0].credit_override.reason, 'توافق');
});

test('the invoice form counts an uncleared cheque as unpaid', () => {
  const ctx = client();
  const snap = draft => ({ valid: true, currency: 'تومان', mainCurrency: 'تومان', invoiceTotal: 500, initialPayment: 200, draft });
  assert.equal(ctx._invoiceNewUnpaid(snap({ payment_method: 'نقدی' })), 300);
  assert.equal(ctx._invoiceNewUnpaid(snap({ payment_method: 'چک', cheque: { status: '0' } })), 500);
  assert.equal(ctx._invoiceNewUnpaid(snap({ payment_method: 'چک', cheque: { status: '1' } })), 300);
  assert.equal(ctx._invoiceNewUnpaid({ ...snap({}), currency: 'USD' }), 0);
});

test('customer file: only the owner or a permitted teammate edits the limit', () => {
  const input = { value: '۲٬۵۰۰', focus() {} };
  const els = { 'student-credit-limit': input };
  const owner = client({ els });
  assert.match(owner._studentCreditTermsSectionHtml(7), /id="student-credit-limit"[\s\S]*ذخیره سقف[\s\S]*باقی‌مانده اعتبار: 300 تومان/);
  owner.saveStudentCreditLimit(7);
  assert.equal(owner._db.students[0].credit_limit, 2500);
  input.value = '';
  owner.saveStudentCreditLimit(7);
  assert.equal('credit_limit' in owner._db.students[0], false);
  assert.deepEqual(plain(owner.log.map(row => row[0])), ['stamp', 'queue', 'save', 'toast', 'stamp', 'queue', 'save', 'toast']);

  input.value = '9';
  for (const perms of [['payments'], ['payments', 'students'], ['payments', 'credit_limit']]) {
    const staff = client({ staff: true, perms, els });
    const html = staff._studentCreditTermsSectionHtml(7);
    assert.doesNotMatch(html, /student-credit-limit"/);
    assert.match(html, /سقف اعتبار: 1000 تومان/);
    staff.saveStudentCreditLimit(7);
    assert.equal(staff._db.students[0].credit_limit, 1000);
  }
  const trusted = client({ staff: true, perms: ['students', 'credit_limit'], els });
  assert.match(trusted._studentCreditTermsSectionHtml(7), /student-credit-limit"/);
  trusted.saveStudentCreditLimit(7);
  assert.equal(trusted._db.students[0].credit_limit, 9);
});

// ── سرور ──
const PRODUCT = { id: 1, label: 'کالا', unit: 'count' };
const invoiceInput = (n, extra = {}) => ({ id: `credit-invoice-000${n}`, student_id: 7, currency: 'تومان', date_jalali: '1405/10/01',
  lines: [{ type_id: 1, quantity: 1, unit_price: 400 }], ...extra });
const business = (mode, limit = 1000) => ({ meta: { mainCurrency: 'تومان', ...(mode ? { finance_policy: { credit_limit_mode: mode } } : {}) },
  students: [{ id: 7, name: 'سارا', ...(limit === null ? {} : { credit_limit: limit }) }], package_types: [PRODUCT],
  packages: [{ id: 1, student_id: 7, total_amount: 700 }], payments: [] });

test('finalizing an invoice: the server decides from its own balance', t => {
  const open = (mode, limit) => {
    const db = new Database(':memory:');
    t.after(() => db.close());
    writeWorkspaceDocument(db, 'k', business(mode, limit), { replaceAll: true });
    return { db, act: (action, input, isStaff) => transactInvoice(db, 'k', isStaff ? 'seller' : 'owner', action, input, { isStaff }) };
  };
  const strict = open('block');
  assert.throws(() => strict.act('final', invoiceInput(1, { credit_override: { reason: 'خودم' } }), true),
    error => error.message === 'invoice_credit_limit_exceeded' && error.status === 403 && error.credit.over === 100);
  assert.throws(() => strict.act('final', invoiceInput(1, { credit_override: { reason: '  ' } }), false),
    error => error.message === 'invoice_credit_override_required' && error.status === 409 && error.credit.after === 1100);
  assert.equal(loadWorkspaceDocument(strict.db, 'k').data.packages.length, 1, 'هیچ ردی نمی‌ماند');
  assert.equal(strict.act('quote', invoiceInput(2), true).invoice.status, 'quote', 'پیش‌فاکتور آزاد است');
  const approved = strict.act('final', invoiceInput(1, { credit_override: { reason: ' قول  داد ' } }), false).invoice;
  assert.equal(approved.number, 1, 'شماره با تلاش ردشده مصرف نمی‌شود');
  assert.deepEqual([approved.credit_override.reason, approved.credit_override.by, approved.credit_override.limit, approved.credit_override.after], ['قول داد', 'owner', 1000, 1100]);

  const cheque = { sayad_id: '1234567890123456', due: '1405/12/01' };
  const paid = (n, payment, extra = {}) => open('block').act('final', invoiceInput(n, { initial_payment: payment, payment_method: 'نقدی', ...extra }), true);
  assert.equal(paid(3, 100).invoice.status, 'final');
  assert.throws(() => paid(4, 400, { payment_method: 'چک', cheque }), /invoice_credit_limit_exceeded/, 'چک وصول‌نشده نسیه است');
  assert.equal(paid(5, 400, { payment_method: 'چک', cheque: { ...cheque, status: 1, cleared: '1405/10/01' } }).invoice.status, 'final');

  for (const [mode, limit] of [[undefined, 1000], ['block', null]]) {
    const { invoice } = open(mode, limit).act('final', invoiceInput(6), true);
    assert.equal(invoice.status, 'final');
    assert.equal('credit_override' in invoice, false);
  }
});

test('the invoice client asks for the reason with the server numbers and sends the same invoice once more', async () => {
  const sent = [];
  const replies = [{ ok: false, body: { error: 'invoice_credit_override_required', credit: { limit: 1000, openDebt: 700, pendingCheques: 0, notDueYet: 0, net: 700, newUnpaid: 400, over: 100 } } }, { ok: true, body: { invoice: { id: 'x' } } }];
  const setup = answers => {
    const ctx = client({ mode: 'block', answers, extra: { navigator: {}, _teamAccessSession: () => null, _workspaceQuery: () => '',
      _apiFetch: async (url, options) => { sent.push(JSON.parse(options.body)); const reply = replies[sent.length - 1]; return { ok: reply.ok, json: async () => reply.body }; } } });
    vm.runInContext(fn(app, '_requestInvoiceAction'), ctx);
    return ctx;
  };
  assert.equal((await setup(['توافق'])._requestInvoiceAction('final', { id: 'x' })).invoice.id, 'x');
  assert.deepEqual(sent, [{ id: 'x', action: 'final' }, { id: 'x', credit_override: { reason: 'توافق' }, action: 'final' }]);
  sent.length = 0;
  await assert.rejects(setup([null])._requestInvoiceAction('final', { id: 'x' }), /invoice_credit_cancelled/);
  assert.equal(sent.length, 1);
});

test('a teammate save cannot change a limit or forge an owner exception', () => {
  const previous = { students: [{ id: 7, name: 'سارا', credit_limit: 1000, field_times: { credit_limit: 5 } }, { id: 8, name: 'بی‌سقف' }],
    packages: [{ id: 1, total_amount: 5, credit_override: { reason: 'مدیر' } }] };
  const next = () => ({ students: [{ id: 7, name: 'سارا نو', credit_limit: 9e9, field_times: { credit_limit: 99, name: 9 } }, { id: 8, credit_limit: 1 }, { id: 9, credit_limit: 3 }],
    packages: [{ id: 1, total_amount: 6 }, { id: 2, credit_override: { reason: 'جعلی' } }] });
  const kept = keepOwnerCredit(previous, next(), ['payments', 'students']);
  assert.deepEqual(kept.students, [{ id: 7, name: 'سارا نو', credit_limit: 1000, field_times: { credit_limit: 5, name: 9 } }, { id: 8 }, { id: 9 }]);
  assert.deepEqual(kept.packages, [{ id: 1, total_amount: 6, credit_override: { reason: 'مدیر' } }, { id: 2 }]);
  const allowed = keepOwnerCredit(previous, next(), ['students', 'credit_limit']);
  assert.equal(allowed.students[0].credit_limit, 9e9);
  assert.equal('credit_override' in allowed.packages[1], false);
  assert.deepEqual(keepOwnerCredit(previous, { payments: [] }, []), { payments: [] });
});

test('real server: limits, forged exceptions and invoice blocking for a teammate', async t => {
  const SECRET = 'team-credit-guard-secret-team-credit-guard';
  process.env.JWT_SECRET = SECRET;
  const { sign } = require('../utils/jwt');
  const { ensureTeamAccessSchema, workspaceStorageKey } = require('../utils/teamAccessSchema');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-credit-guard-'));
  const file = path.join(dir, 'test.db');
  const db = new Database(file);
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, password TEXT, name TEXT, role TEXT DEFAULT 'owner', is_active INTEGER DEFAULT 1,
    token_version INTEGER DEFAULT 0, business_name TEXT, business_type TEXT, plan TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT)`);
  require('../utils/accountTrash').ensureAccountTrashSchema(db);
  ensureTeamAccessSchema(db);
  ensureDocumentStoreSchema(db);
  const team = { seller: ['payments', 'students'], trusted: ['payments', 'students', 'credit_limit'] };
  for (const id of ['owner', ...Object.keys(team)]) db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)').run(id, `${id}@example.test`, 'x', id);
  for (const [id, permissions] of Object.entries(team)) {
    db.prepare(`INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, invite_id, status, permissions)
      VALUES ('owner','default',?,?,?,'active',?)`).run(`${id}@example.test`, id, id, JSON.stringify(permissions));
  }
  const key = workspaceStorageKey('owner', 'default');
  const old = '2026-01-01T00:00:00.000Z';
  const seed = business('block');
  Object.assign(seed.students[0], { created_at: old, updated_at: old });
  writeWorkspaceDocument(db, key, { ...seed, team_members: Object.entries(team).map(([id, permissions]) => ({ id, email: `${id}@example.test`, staff_id: id, permissions })) }, { replaceAll: true });
  db.close();
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(root, 'backend'), stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), JWT_SECRET: SECRET, DB_PATH: file, DB_SNAPSHOT_DISABLED: '1', STORAGE_ROOT: path.join(dir, 'storage'), LOG_DIR: path.join(dir, 'logs') } });
  t.after(async () => {
    child.kill();
    await new Promise(resolve => child.exitCode == null ? child.once('exit', resolve) : resolve());
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const url = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(url + '/api/health').then(res => res.ok, () => false);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready);
  const send = async (user, route, body) => {
    const res = await fetch(`${url}/api/data/owner${route}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${sign({ id: user })}` }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const stored = () => { const own = new Database(file, { readonly: true }); try { return loadWorkspaceDocument(own, key).data; } finally { own.close(); } };
  const change = (name, limit, seconds) => {
    const at = new Date(Date.now() - seconds * 1000);
    return { collections: { students: { upsert: [{ ...stored().students[0], name, credit_limit: limit, updated_at: at.toISOString(), field_times: { name: +at, credit_limit: +at } }], delete: [] } } };
  };

  assert.equal((await send('seller', '/delta', change('سارا الف', 9e9, 50))).status, 200);
  assert.deepEqual([stored().students[0].name, stored().students[0].credit_limit], ['سارا الف', 1000]);
  assert.equal((await send('seller', '/delta', { collections: { packages: { upsert: [{ id: 50, student_id: 7, total_amount: 1, updated_at: new Date().toISOString(), credit_override: { reason: 'جعلی' } }], delete: [] } } })).status, 200);
  assert.equal(stored().packages.find(row => row.id === 50).credit_override, undefined);

  const refused = await send('seller', '/invoice-actions', { ...invoiceInput(1, { credit_override: { reason: 'خودم' } }), action: 'final' });
  assert.deepEqual([refused.status, refused.body.error, refused.body.credit.over], [403, 'invoice_credit_limit_exceeded', 101]);
  const asked = await send('owner', '/invoice-actions', { ...invoiceInput(1), action: 'final' });
  assert.deepEqual([asked.status, asked.body.error], [409, 'invoice_credit_override_required']);
  const saved = await send('owner', '/invoice-actions', { ...invoiceInput(1, { credit_override: { reason: 'تأیید' } }), action: 'final' });
  assert.deepEqual([saved.status, saved.body.invoice.credit_override.reason], [200, 'تأیید']);

  assert.equal((await send('trusted', '/delta', change('سارا ب', 5000, 10))).status, 200);
  assert.equal(stored().students[0].credit_limit, 5000);
  assert.equal((await send('seller', '/invoice-actions', { ...invoiceInput(2), action: 'final' })).status, 200);
});

// ── اتصال به بقیه برنامه ──
test('every way of recording one sale passes the check, and the guide knows the feature', () => {
  for (const [source, name] of [[app, 'saveNewPurchase'], [app, 'savePayment'], [app, 'saveStudentEdit'], [finance, 'saveGeneralPayment'], [finance, '_saveCyclePurchase'], [finance, 'saveEditPackage']]) {
    const body = fn(source, name);
    const guard = body.indexOf('_guardCreditLimit(');
    assert.ok(guard > 0 && guard < body.search(/api\.(packages\.(add|update)|students\.update)\(/), name);
  }
  assert.match(fn(read('app-todos.js'), '_todoApplyFormFinance'), /!creditBlocked && window\.api\?\.packages\?\.add/);
  assert.match(app, /\{key:'credit_limit', label:'تعیین سقف اعتبار مشتری'/);
  assert.match(app, /id="set-fp-credit-mode"/);
  const { TP_GUIDE } = require('../../app-guide');
  assert.ok(TP_GUIDE.some(topic => topic.id === 'credit-limit'));
  assert.match(require('../utils/aiGuideQuery').QUERY_PROMPT, /سقف اعتبار و نسیه مجاز/);
});

test('the customer list shows who is over the limit, largest excess first', () => {
  const setup = (seesMoney = true) => {
    const ctx = client({ extra: { stuChip: 'overlimit', stuCatFilter: '', stuLevelFilter: '', stuQuietDays: 0, stuSort: '', stuAdvancedFiltersOpen: false,
      _teamCanSeeFinanceAmounts: () => seesMoney, _tpStudentSearchMatches: (s, q) => s.name.includes(q), _accountOverdueStudentIds: () => new Set(), uniqueDisplayPackages: () => [],
      studentLevelChipsHtml: () => '', studentCategoryChipsHtml: () => '', isCustomerAccountTab: () => false, _canCreateFollowups: () => true, _myOpenCustomerFollowupsCount: () => 0 } });
    const row = (id, credit_limit, debt) => ({ id, name: 'م' + id, balance: debt, packages: [], ...(credit_limit === null ? {} : { credit_limit }) });
    ctx._db.students = [row(1, 100, 150), row(2, 100, 900), row(3, 100, 100), row(4, null, 9999), row(5, 0, 1)];
    ctx._db.packages = ctx._db.students.map(s => ({ id: s.id, student_id: s.id, total_amount: s.balance }));
    vm.runInContext(['_customerOwes', '_sortAccountStudents', '_creditOverAmount', 'creditOverBadgeHtml', 'filterAccountStudents', '_studentActiveAdvancedFilters', 'studentFilterSummaryHtml', 'studentAccountChipBarHtml'].map(name => fn(app, name)).join('\n'), ctx);
    return ctx;
  };
  const ctx = setup();
  const shown = ctx.filterAccountStudents(ctx._db.students, '');
  assert.deepEqual(plain(shown.map(s => s.id)), [2, 1, 5]);
  assert.deepEqual(plain(ctx.filterAccountStudents(ctx._db.students, 'م1').map(s => s.id)), [1]);
  const bar = ctx.studentAccountChipBarHtml(ctx._db.students, shown);
  assert.match(bar, /class="chip active" onclick="setStuChip\('overlimit'\)">⛔ از سقف رد شده <span class="chip-count">3</);
  assert.match(bar, /3 از 5 نفر<\/b> · از سقف اعتبار رد شده/);
  assert.match(ctx.creditOverBadgeHtml(ctx._db.students[1]), /800 تومان بیشتر از سقف/);
  assert.equal(ctx.creditOverBadgeHtml(ctx._db.students[2]), '');
  // وقتی کسی رد نشده یا همکار مبلغ‌ها را نمی‌بیند، دکمه‌ای نیست
  ctx.stuChip = 'all';
  assert.doesNotMatch(ctx.studentAccountChipBarHtml(ctx._db.students.slice(2, 4)), /overlimit/);
  const hidden = setup(false);
  hidden.stuChip = 'all';
  assert.doesNotMatch(hidden.studentAccountChipBarHtml(hidden._db.students), /overlimit/);
  assert.equal(hidden.creditOverBadgeHtml(hidden._db.students[1]), '');
});

test('value added tax is part of what the customer owes, so it counts toward the limit', t => {
  // ۷۰۰ بدهی + ۴۰۰ فاکتور = ۱۱۰۰؛ با ۱۰٪ مالیات ۱۱۴۰
  const finalize = limit => {
    const db = new Database(':memory:');
    t.after(() => db.close());
    writeWorkspaceDocument(db, 'k', business('block', limit), { replaceAll: true });
    transactInvoice(db, 'k', 'owner', 'save-branding', { name: 'نمونه', vat_enabled: true, vat_rate: 10 });
    return transactInvoice(db, 'k', 'seller', 'final', invoiceInput(1, { tax_rate: 10 }), { isStaff: true });
  };
  assert.throws(() => finalize(1130), error => error.message === 'invoice_credit_limit_exceeded' && error.credit.over === 10);
  assert.equal(finalize(1140).invoice.total_amount, 440);
});
