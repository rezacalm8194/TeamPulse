// ایرادهای گزارش آزمون زنده ۱۴۰۵/۱۰/۱۰
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const app = read('app.js');
const allocations = read('app-allocations.js');
const { reminderBalances } = require('../../app-allocations');
const { computePushDueIndex } = require('../utils/pushDueIndex');

function fn(source, name) {
  const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
  assert.ok(start >= 0, name);
  return source.slice(start, source.indexOf('\n}', start) + 2) + '\n';
}

const TODAY = '1405/10/10';
const base = () => ({
  students: [{ id: 1, name: 'سارا', lname: 'نمونه', phone: '09120000000', wallet: 0 }],
  packages: [{ id: 10, student_id: 1, invoice_id: 'inv', total_amount: 255000, payment_due_date: '1405/10/05', start_date: '1405/10/01' }],
  payments: [],
  reminders: [{ id: 7, student_id: 1, invoice_id: 'inv', amount: 255000, due_date_jalali: '1405/10/05', title: 'سررسید پرداخت', created_at: '2026-12-20T00:00:00.000Z' }],
});
const live = data => reminderBalances(data.reminders, data.packages, data.payments, { students: data.students, mainCurrency: 'تومان', today: TODAY });
const left = (data, id = 7) => live(data).get(String(id)).remaining;
const pay = (amount, extra) => ({ id: 100 + amount, student_id: 1, amount, created_at: '2026-12-25T00:00:00.000Z', ...extra });

test('255,000 invoice with 200,000 received asks for 55,000 however the receipt was recorded', () => {
  for (const extra of [{ package_id: 10 }, { package_id: null, allocations: [{ invoice_id: 'inv', amount: 200000 }] }, { package_id: null }]) {
    assert.equal(left({ ...base(), payments: [pay(200000, extra)] }), 55000, JSON.stringify(extra));
  }
  assert.equal(left({ ...base(), students: [{ id: 1, wallet: 200000 }] }), 55000, 'اعتبار مشتری');
  assert.equal(left(base()), 255000);
});

test('a settled invoice is not asked for; another customer or currency does not settle it', () => {
  for (const extra of [{ package_id: 10 }, { package_id: null }]) assert.equal(left({ ...base(), payments: [pay(255000, extra)] }), 0);
  assert.equal(left({ ...base(), payments: [pay(255000, { package_id: null, student_id: 2 })] }), 255000);
  assert.equal(left({ ...base(), payments: [pay(255000, { package_id: null, currency: 'دلار' })] }), 255000);
  assert.equal(left({ ...base(), payments: [pay(0, { package_id: 10, cheque: { status: 0, amount: 255000 } })] }), 255000, 'چک وصول‌نشده');
});

test('a return lowers what is asked, and so does a direct sale with a changed total', () => {
  const data = base();
  data.packages.push({ id: 11, student_id: 1, invoice_id: 'inv', sale_return: true, total_amount: -100000, invoice_credit: 100000 });
  assert.equal(left(data), 155000);
  data.payments = [pay(100000, { package_id: 10 })];
  assert.equal(left(data), 55000);
  // فروش مستقیم بعد از تخفیف یا مرجوعی: مبلغ یادآوری هنوز قدیمی است.
  const sale = { ...base(), packages: [{ id: 10, student_id: 1, total_amount: 155000, payment_due_date: '1405/10/05' }], payments: [pay(100000, { package_id: 10 })] };
  sale.reminders = [{ id: 7, student_id: 1, package_id: 10, amount: 255000, due_date_jalali: '1405/10/05' }];
  assert.equal(left(sale), 55000);
  sale.reminders[0].due_date_jalali = '1405/10/20'; // موعد یادآوری دستی عقب رفته
  assert.equal(left(sale), 55000);
});

test('general receipts pay the earliest due first and are never counted twice', () => {
  const data = base();
  data.packages.push({ id: 12, student_id: 1, invoice_id: 'two', total_amount: 100000, payment_due_date: '1405/10/08' });
  data.reminders.push({ id: 8, student_id: 1, invoice_id: 'two', amount: 100000, due_date_jalali: '1405/10/08' });
  data.payments = [pay(300000, { package_id: null })];
  assert.deepEqual([left(data, 7), left(data, 8)], [0, 55000]);
});

test('manual reminders and promises follow the open debt; renewals and prospects keep their amount', () => {
  const data = { ...base(), payments: [pay(200000, { package_id: 10 })] };
  const one = row => left({ ...data, reminders: [{ id: 7, student_id: 1, due_date_jalali: '1405/10/05', amount: 255000, created_at: '2026-12-20T00:00:00.000Z', ...row }] });
  assert.equal(one({ title: 'مانده فاکتور' }), 55000);
  assert.equal(one({ due_date_jalali: '1405/10/25' }), 55000);
  assert.equal(one({ source: 'payment_promise', amount: 250000, promised_at: '2026-12-22T00:00:00.000Z' }), 50000);
  assert.equal(one({ title: 'تجدید پکیج کوچینگ' }), 255000);
  assert.equal(one({ repeat_months: 1 }), 255000);
  data.packages = []; data.payments = [];
  assert.equal(one({ title: 'پیش‌پرداخت سفارش', due_date_jalali: '1405/10/25' }), 255000);
});

test('the account inside the reminder core matches _saleBalances', () => {
  let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let round = 0; round < 60; round++) {
    const data = { students: [{ id: 1, wallet: rnd(3) * 50 }], packages: [], payments: [], reminders: [] };
    for (let i = 1; i <= 4; i++) {
      const invoice = rnd(2) ? 'v' + i : undefined;
      data.packages.push({ id: i, student_id: 1, invoice_id: invoice, total_amount: 100 + rnd(9) * 10, payment_due_date: `1405/${String(8 + rnd(5)).padStart(2, '0')}/10`, defer_until_due: rnd(4) === 0 });
      if (invoice && rnd(3) === 0) data.packages.push({ id: 20 + i, student_id: 1, invoice_id: invoice, sale_return: true, total_amount: -60, invoice_credit: rnd(2) * 40 });
      if (rnd(3)) data.payments.push({ id: i, student_id: 1, package_id: rnd(2) ? i : null, amount: rnd(20) * 10 });
    }
    const ctx = vm.createContext({ _db: data, _mainCurrency: () => 'تومان', _moneyCurrency: c => c || 'تومان', _jalaliKey: d => Number(String(d || '').replace(/\D/g, '')),
      _todayJalali: () => [], _formatJalali: () => TODAY, _rowsForStudent: part => data[part] });
    vm.runInContext(allocations + ['_packagePaymentDueDate', '_packageDefersUntilDue', '_packageChargeDate', '_isPackageChargeable', '_saleBalances'].map(n => fn(app, n)).join(''), ctx);
    const expected = {}; ctx._saleBalances(data.students[0]).forEach(({ p, left: n }) => { const k = p.invoice_id ? 'i' + p.invoice_id : 'p' + p.id; expected[k] = (expected[k] || 0) + n; });
    const account = ctx._openSalesAccount(data.students[0], data.packages, data.payments, 'تومان', 'تومان', 14051010);
    assert.deepEqual(Object.fromEntries(account.sales), expected);
  }
});

test('all three follow-up texts carry the real balance, and a settled one is refused', () => {
  const data = { ...base(), payments: [pay(200000, { package_id: null })] };
  const ctx = vm.createContext({ _db: data, window: {}, META: {}, fmt: n => Number(n).toLocaleString('en-US'), _mainCurrency: () => 'تومان', _moneyCurrency: c => c || 'تومان',
    _todayJalaliStr: () => TODAY, escapeHtml: String, showToast: text => { ctx.toast = text; }, openModal: (title, body) => { ctx.body = body; }, _tpPhoneCanonical: v => v, fa: String });
  vm.runInContext(allocations + ['_liveReminderBalances', '_buildCollectionMessage', '_collectionLiveAmount', '_collectionWaNumber', 'openCollectionFollowupModal'].map(n => fn(app, n)).join(''), ctx);
  ctx.openCollectionFollowupModal({ reminderId: 7, studentId: 1, amount: 255000, overdue: true });
  assert.match(ctx.body, /55,000/); assert.doesNotMatch(ctx.body, /255,000/);
  for (const template of ['before_due', 'overdue', 'card']) {
    const text = ctx._buildCollectionMessage({ ...ctx.window._tpColFollowupCtx, template });
    assert.match(text, /(^|\D)55,000 تومان/, template); assert.doesNotMatch(text, /255,000/, template);
  }
  ctx.body = ''; data.payments.push(pay(55000, { package_id: null }));
  ctx.openCollectionFollowupModal({ reminderId: 7, studentId: 1, amount: 255000 });
  assert.equal(ctx.body, ''); assert.match(ctx.toast, /تسویه/);
});

test('the phone notification says the real balance and skips a settled invoice', () => {
  const now = new Date('2026-12-26T06:00:00.000Z'); // ۱۴۰۵/۱۰/۰۵
  const items = data => computePushDueIndex('owner', data, now, new Set()).items.filter(row => row.kind === 'financial-reminder');
  const amount = row => (typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload || row).amount;
  assert.deepEqual(items({ ...base(), payments: [pay(200000, { package_id: null })] }).map(amount), [55000]);
  assert.equal(items({ ...base(), payments: [pay(255000, { package_id: 10 })] }).length, 0);
});

function riskClient(types) {
  const calls = { toast: [], queued: [], synced: 0 };
  const rows = [];
  const ctx = vm.createContext({ calls, PKG_TYPES: [], currentPage: 'suppliers', _db: { package_types: types }, window: { _activeDBKey: 'k', api: { packageTypes: { getAll: async () => ctx._db.package_types.slice() } } },
    document: { querySelectorAll: () => rows }, enDigits: String, fa: String, _todayJalaliStr: () => TODAY, _teamAccessSession: () => null, _canViewFinanceMargin: () => true, closeModal() {}, currentSuppliersSearch: () => '',
    renderSuppliers: async () => { calls.rendered = ctx.PKG_TYPES.map(pt => pt.price); }, showToast: text => calls.toast.push(text), _tpShowActionToast: (text, label, fnc) => { calls.undo = fnc; },
    _save() { calls.saved = JSON.stringify(ctx._db.package_types); }, _syncToServer: async () => { calls.synced++; }, _enqueueDurableBusinessDelta: (key, row) => calls.queued.push([key, row.id, row.price, row.updated_at]) });
  const suppliers = read('app-suppliers.js').replace(/\r\n/g, '\n');
  vm.runInContext(fn(app.replace(/\r\n/g, '\n'), '_recordPkgPriceHistory') + ['_applyAtRiskPrices', '_stampPkgType', '_persistPkgTypePrices', '_undoAtRiskPrices'].map(n => fn(suppliers, n)).join(''), ctx);
  ctx.apply = list => { rows.splice(0, rows.length, ...list.map(([id, price]) => ({ dataset: { riskId: String(id) }, querySelector: s => (s === '.tp-risk-cb' ? { checked: true } : { value: String(price), focus() {} }) }))); return ctx._applyAtRiskPrices(); };
  return ctx;
}

test('undo of the at-risk prices puts price and history back exactly, in memory, in the queue for the server and on screen', async () => {
  const history = [{ date: '1405/09/01', from: 1900000, to: 2100000, source: 'اکسل' }];
  const c = riskClient([{ id: 3, price: 2100000, price_history: history, updated_at: '2099-01-01T00:00:00.000Z' }, { id: 4, price: 500000 }]);
  await c.apply([[3, 2700000], [4, 810000]]);
  const applied = c._db.package_types.map(pt => pt.updated_at);
  assert.deepEqual(c._db.package_types.map(pt => pt.price), [2700000, 810000]);
  assert.ok(applied[0] > '2099-01-01T00:00:00.000Z', 'با ساعت عقب گوشی هم ویرایش تازه‌تر حساب می‌شود');
  await c.calls.undo();
  assert.deepEqual(JSON.parse(c.calls.saved).map(pt => [pt.price, pt.price_history]), [[2100000, history], [500000, undefined]]);
  assert.deepEqual(c.calls.rendered, [2100000, 500000]);
  assert.deepEqual(c.calls.queued.slice(-2).map(row => row.slice(0, 3)), [['package_types', 3, 2100000], ['package_types', 4, 500000]]);
  assert.ok(c.calls.queued.at(-2)[3] > applied[0]);
  assert.match(c.calls.toast.at(-1), /بازگردانده شد/);
});

test('each undo belongs to its own change and never overwrites a later manual price', async () => {
  const c = riskClient([{ id: 3, price: 100 }, { id: 4, price: 200 }]);
  await c.apply([[3, 150]]); const first = c.calls.undo;
  await c.apply([[4, 260]]);
  await first();
  assert.deepEqual(c._db.package_types.map(pt => pt.price), [100, 260]);
  await c.apply([[3, 150]]); c._db.package_types[0].price = 170;
  await c.calls.undo();
  assert.equal(c._db.package_types[0].price, 170);
  assert.match(c.calls.toast.at(-1), /دوباره عوض شده/);
});

test('catalog «only in stock» leaves out unknown stock unless it is asked for', () => {
  const finance = read('app-finance.js');
  const on = new Set(['pls-in-stock-only']);
  const ctx = vm.createContext({ _priceListShareState: {}, _pkgTypePrice: Number, document: { getElementById: id => ({ checked: on.has(id), value: '' }) },
    PKG_TYPES: [{ id: 1, price: 5, track_stock: true, stock_qty: 3 }, { id: 2, price: 5, track_stock: true, stock_qty: 0 }, { id: 3, price: 5 }, { id: 4, price: 5, stock_qty: 9 }, { id: 5, price: 5, item_kind: 'service' }] });
  vm.runInContext(['_priceListStockState', '_priceListSelectedItems'].map(n => fn(finance, n)).join(''), ctx);
  const ids = () => Array.from(ctx._priceListSelectedItems(), pt => pt.id);
  assert.deepEqual([ids(), ctx._priceListShareState.untrackedHidden], [[1], 3]);
  on.add('pls-with-untracked');
  assert.deepEqual([ids(), ctx._priceListShareState.untrackedHidden], [[1, 3, 4, 5], 0]);
  on.clear();
  assert.equal(ids().length, 5);
});

test('WhatsApp stays in the follow-up window without a saved number', () => {
  const opened = []; let phone = '';
  const ctx = vm.createContext({ window: { open: url => opened.push(url), _tpColFollowupCtx: { waNum: '' } }, encodeURIComponent, showToast: text => { ctx.toast = text; }, closeModal: () => { ctx.closed = true; }, enDigits: v => v.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),
    document: { getElementById: id => (id === 'tp-col-phone' ? { value: phone, focus() {} } : { value: 'سلام' }) } });
  vm.runInContext(['_collectionWaNumber', '_openCollectionFollowupWa'].map(n => fn(app, n)).join(''), ctx);
  ctx._openCollectionFollowupWa();
  assert.match(opened[0], /^https:\/\/wa\.me\/\?text=/);
  phone = '۰۹۱۲ ۱۱۱ ۲۲۳۳'; ctx._openCollectionFollowupWa();
  assert.match(opened[1], /^https:\/\/wa\.me\/989121112233\?text=/);
  phone = '0912'; ctx.closed = false; ctx._openCollectionFollowupWa();
  assert.equal(opened.length, 2); assert.equal(ctx.closed, false); assert.match(ctx.toast, /درست نیست/);
  assert.match(fn(app, 'openCollectionFollowupModal'), /ارسال در واتساپ/);
});

test('form fields never carry JSON quotes, and the mobile finance bar shows that it continues', () => {
  for (const file of ['app.js', 'app-finance.js', 'app-extra.js', 'app-suppliers.js', 'app-partners.js', 'app-todos.js', 'app-sessions.js']) assert.doesNotMatch(read(file), /value="\$\{escapeAttr\(/, file);
  const css = read('app.css').split('/* ── نشانه ادامه نوار میانبرهای مالی (گوشی) ── */')[1];
  assert.match(css, /\.mig-reconcile-head \.btn \{ min-block-size: 44px/);
  assert.doesNotMatch(css, /(?:margin|padding|border)-(?:left|right)|(?:^|[\s;{])(?:left|right)\s*:/);
  const flags = {};
  const bar = { scrollWidth: 520, clientWidth: 340, scrollLeft: 0 };
  const ctx = vm.createContext({ window: {}, document: { querySelector: () => ({ querySelector: () => bar, classList: { toggle: (name, on) => { flags[name] = on; } } }) } });
  vm.runInContext(fn(app, '_syncFinanceNavCue'), ctx);
  const at = x => { bar.scrollLeft = x; ctx._syncFinanceNavCue(); return [flags['has-prev'], flags['has-next']]; };
  assert.deepEqual([at(0), at(-90), at(-180)], [[false, true], [true, true], [true, false]]);
  bar.scrollWidth = 340; assert.deepEqual(at(0), [false, false]);
});

// ── بازتست: اعتبار آزاد مشتری و خلاصه پرداختی پرسنل ──
function creditClient(payments, more = {}) {
  const db = { students: [{ id: 1, wallet: 0 }], packages: [{ id: 10, student_id: 1, invoice_id: 'v', total_amount: 100000000, payment_due_date: '1405/10/05' }], payments, reminders: [], ...more };
  const ctx = vm.createContext({ _db: db, _mainCurrency: () => 'تومان', _moneyCurrency: c => c || 'تومان', _jalaliKey: d => Number(String(d || '').replace(/\D/g, '')), _todayJalali: () => [], _formatJalali: () => TODAY,
    _rowsForStudent: (part, id) => db[part].filter(row => String(row.student_id) === String(id)), _moneyLabel: (n, c) => `${n} ${c}`, _invoiceText: v => v, _invoiceDocumentLabel: () => 'فاکتور ۱', _invoiceDisplayDate: String });
  vm.runInContext(allocations + ['_settledInvoiceShare', '_invoiceCoverage', '_invoiceCredit', '_invoiceQuickShareMessage'].map(n => fn(app, n)).join(''), ctx);
  ctx.invoice = { id: 'v', status: 'final', student_id: 1, currency: 'تومان', total_amount: 100000000, package_ids: [10] };
  ctx.credit = () => { const c = ctx._invoiceCredit(ctx.invoice, ctx._invoiceCoverage(ctx.invoice)); return c && { ...c }; };
  return ctx;
}

test('invoice balance, the credit that covers it and what is really owed are three separate numbers', () => {
  // همان مورد آزمون: ۹۹٫۶ میلیون وصل به فاکتور، ۹۰۰ هزار دریافت کلی.
  const c = creditClient([pay(99600000, { package_id: 10 }), pay(900000, { package_id: null })]);
  assert.deepEqual(c.credit(), { claim: 0, credit: 400000, free: 500000 });
  const coverage = c._invoiceCoverage(c.invoice);
  const text = c._invoiceQuickShareMessage(c.invoice, { ...coverage, credit: c.credit() });
  assert.match(text, /مانده فاکتور: 400000/); assert.match(text, /کسر از اعتبار شما: 400000/); assert.match(text, /مانده قابل پرداخت: 0 /);
  assert.deepEqual(creditClient([pay(99600000, { package_id: 10 }), pay(100000, { package_id: null })]).credit(), { claim: 300000, credit: 100000, free: 0 });
  assert.equal(creditClient([pay(99600000, { package_id: 10 })]).credit(), null, 'بدون اعتبار، همان مانده فاکتور');
  assert.equal(creditClient([pay(100000000, { package_id: 10 })]).credit(), null);
  assert.equal(creditClient([pay(0, { package_id: 10, cheque: { status: 0, amount: 100000000 } })]).credit(), null, 'چک در جریان اعتبار نیست');
  assert.match(fn(app, 'openInvoiceDetail'), /مانده این فاکتور[\s\S]*پوشیده با اعتبار مشتری[\s\S]*قابل مطالبه از مشتری/);
});

test('«پرداختی این ماه» is only money paid; bonus, penalty and a different payroll expense are named beside it', () => {
  const start = app.indexOf('    getDashboard: ()=>{\r\n      const thisMonth') >= 0 ? app.indexOf('    getDashboard: ()=>{\r\n      const thisMonth') : app.indexOf('    getDashboard: ()=>{\n      const thisMonth');
  const body = app.slice(start, app.indexOf('    add: (p)=>{', start)).trim().replace(/,$/, '');
  const db = { staff: [], staff_reminders: [], staff_payments: [{ amount: 16050000, date_jalali: TODAY }, { amount: 5, date_jalali: 'old' }],
    staff_adjustments: [{ type: 'bonus', amount: 1000000, date_jalali: TODAY }, { type: 'penalty', amount: 75000, date_jalali: TODAY }],
    expenses: [{ source: 'staff_payment', amount: 16050000, date_jalali: TODAY }] };
  const ctx = vm.createContext({ _db: db, DateService: { currentMonth: () => 1, inMonth: d => d === TODAY }, _P: v => v, _tpPartLoaded: () => true, _moneyCurrency: c => c || 'تومان', _mainCurrency: () => 'تومان', fmt: String });
  vm.runInContext(`var api={${body}};` + fn(read('app-extra.js'), '_staffPaidNotesHtml'), ctx);
  const dash = ctx.api.getDashboard();
  assert.deepEqual([dash.paidThisMonth, dash.bonusThisMonth, dash.penaltyThisMonth, dash.payrollExpense], [16050000, 1000000, 75000, 16050000]);
  const html = ctx._staffPaidNotesHtml(dash);
  assert.match(html, /پاداش و پروژه 1000000 · جریمه 75000/); assert.doesNotMatch(html, /هزینه حقوق این ماه/);
  db.expenses.push({ category: 'حقوق و دستمزد', amount: 300, date_jalali: TODAY });
  assert.match(ctx._staffPaidNotesHtml(ctx.api.getDashboard()), /هزینه حقوق این ماه: 16050300 \(300 هزینه حقوقِ دستی\)/);
});
