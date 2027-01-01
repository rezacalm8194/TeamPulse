// نگهبان صندوق: پرسش مشتری گذری در فاکتور، رُند کردن به تخفیف، هشدار بستن صندوق، سقف برگشت از فروش و پیش‌فاکتورهای باز
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');
const { transactInvoice, protectInvoiceRows } = require('../utils/invoices');
const { loadWorkspaceDocument, writeWorkspaceDocument } = require('../utils/documentStore');
const { listFinanceAudit } = require('../utils/financeAudit');
const { studentListSummaryDebt } = require('../utils/studentFinanceSummary');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');
const extra = read('app-extra.js');
const allocations = read('app-allocations.js');
const fn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  return source.slice(start, source.indexOf('\n}', start) + 2) + '\n';
};
const plain = value => JSON.parse(JSON.stringify(value));
const key = date => Number(String(date || '').replace(/\D/g, '')) || 0;
const POS = 'کارت‌خوان';
const WALK_IN = { id: 7, name: 'مشتری', lname: 'گذری' };
const MONEY = ['invoiceQuantityThousandths', 'invoiceLineGross', '_roundOffGap', '_roundOffLabel', '_invoiceRoundOffPlan'];

// ── ۱) قطعی‌کردن فاکتور مشتری گذری ──
function invoiceForm({ customer = WALK_IN, form = {}, answers = [], confirm = true } = {}) {
  const log = { dialogs: [], confirms: [], sent: [], toasts: [], focused: 0, lookup: 0, opened: [] };
  const state = { id: 'invoice-form-0001', student_id: '7', currency: 'تومان', discount: 0, initial_payment: 0, payment_method: 'کارت‌به‌کارت', account_id: '',
    date_jalali: '1405/10/10', due_date_jalali: '', lines: [{ type_id: '1', quantity: '2', unit_price: 500000, unit: 'count', discount: 0 }], ...form };
  const input = (get, set) => ({ get value() { return get(); }, set value(v) { set(v); }, dispatchEvent() {}, removeAttribute() {} });
  const number = v => Number(String(v).replace(/\D/g, '')) || 0;
  const fields = {
    'invoice-error': { textContent: '' }, 'invoice-installments': { checked: !!form.installments },
    'invoice-customer': { focus() { log.focused += 1; }, select() {}, scrollIntoView() {} },
    'invoice-initial': input(() => String(state.initial_payment), v => { state.initial_payment = number(v); }),
    'invoice-discount': input(() => String(state.discount), v => { state.discount = number(v); }),
    'invoice-account': input(() => state.account_id, v => { state.account_id = v; }),
  };
  const ctx = vm.createContext({
    _db: { students: [customer], invoices: [], financial_accounts: [{ id: 3, name: 'بانک ملت' }], payments: [] }, _invoiceEditingId: state.id, _invoiceSubmitting: false, _sbUser: { id: 'u1' },
    window: {}, Event: class {}, fmt: String, jalaliKey: key, _todayJalaliStr: () => '1405/10/10',
    document: { getElementById: id => fields[id] || null, querySelectorAll: q => q === '#invoice-lines fieldset' ? [{ classList: { contains: () => false }, querySelector: () => ({ value: '1' }) }] : [] },
    _moduleEnabled: () => true, _teamPerm: () => true, _invoiceText: value => value, _moneyLabel: (a, c) => `${a} ${c}`, _invoiceDisplayDate: String,
    _readInvoiceForm: () => ({ ...plain(state), type: 'sale', status: 'draft' }),
    refreshInvoiceTotals: () => ({ total_amount: state.lines.reduce((s, l) => s + Number(l.quantity) * l.unit_price - l.discount, 0) - state.discount }),
    setInvoiceInitialShare: ratio => { state.initial_payment = ratio ? ctx.refreshInvoiceTotals().total_amount : 0; }, selectInvoiceMethodChip: m => { state.payment_method = m; },
    readInstallments: () => ({ initial: state.initial_payment }), readChequeFields: (_, amount) => ({ amount, sayad_id: '1', due: '1405/12/01', status: 0 }),
    _preferredReceiptMethod: () => POS, _pickDefaultFinancialAccountId: () => 3, _openInvoiceLookup: () => { log.lookup += 1; },
    _tpDialog: async options => { log.dialogs.push(plain(options)); return answers.shift() ?? null; },
    tpConfirm: async text => { log.confirms.push(text); return confirm; }, showToast: text => log.toasts.push(text),
    _invoiceFormError: message => { log.error = message; }, _invoiceError: e => e.message, _save() {}, _syncToServer: async () => {}, _markInvDraftSent() {}, _clearOpenInvDraft() {},
    _requestInvoiceAction: async (action, draft) => { log.sent.push([action, plain(draft)]); return { invoice: { id: draft.id, status: action } }; },
    _acceptInvoiceAction: async () => {}, openInvoiceDetail: async id => log.opened.push(id),
  });
  vm.runInContext(allocations + ['_isWalkInStudent', '_isAnonymousStudent', ...MONEY, 'applyInvoiceRoundOff', '_walkInUnpaid', '_walkInReceipt', '_askWalkInInvoice',
    '_focusInvoiceCustomer', 'saveInvoiceForm'].map(n => fn(app, n)).join(''), ctx);
  return { ctx, log, state };
}

test('an unpaid or partly paid walk-in invoice asks before it is finalized, with the three choices and a faint way through', async () => {
  for (const paid of [0, 300000]) {
    const { ctx, log } = invoiceForm({ form: { initial_payment: paid } });
    await ctx.saveInvoiceForm('final');
    assert.equal(log.dialogs.length, 1);
    const { title, message, buttons } = log.dialogs[0];
    assert.match(title, new RegExp(`مشتری گذری · ${1000000 - paid} تومان باز می‌ماند`));
    assert.deepEqual(buttons.map(b => b.value), ['settled', 'quote', 'customer', 'continue']);
    assert.deepEqual(buttons.map(b => b.label), ['✓ الان تسویه کامل شد', '📄 فروش هنوز قطعی نشده ← ثبت به عنوان پیش‌فاکتور', '👤 نسیه است ← انتخاب مشتری واقعی', 'ادامه با همین وضعیت']);
    assert.equal(buttons[3].faint, true);
    assert.equal(buttons.find(b => b.focus).value, 'customer'); // Enter ناخواسته چیزی ثبت نمی‌کند
    assert.match(message, paid ? /کارت‌به‌کارت \(بدون حساب مالی\)[\s\S]*300000 تومان ثبت نمی‌شود/ : /کارت‌خوان \(بانک ملت\)/);
    assert.equal(log.sent.length, 0); // بستن پنجره چیزی ثبت نمی‌کند
    assert.equal(ctx._invoiceSubmitting, false);
  }
});

test('«الان تسویه کامل شد» finalizes the full amount once, by the shop’s usual method and its account', async () => {
  const { ctx, log } = invoiceForm({ answers: ['settled'] });
  await ctx.saveInvoiceForm('final');
  const [action, sent] = log.sent[0];
  assert.deepEqual([action, sent.initial_payment, sent.total_amount, sent.payment_method, sent.account_id], ['final', 1000000, 1000000, POS, '3']);
  assert.deepEqual([log.sent.length, log.confirms.length], [1, 0]);
  const partly = invoiceForm({ answers: ['settled'], form: { initial_payment: 300000, payment_method: 'نقدی', account_id: '9' } });
  await partly.ctx.saveInvoiceForm('final');
  assert.deepEqual([partly.log.sent[0][1].initial_payment, partly.log.sent[0][1].payment_method, partly.log.sent[0][1].account_id], [1000000, 'نقدی', '9']);
});

test('«هنوز قطعی نشده» saves a quote without a receipt; a quote being converted simply stays a quote', async () => {
  const { ctx, log } = invoiceForm({ answers: ['quote'], form: { initial_payment: 300000 } });
  await ctx.saveInvoiceForm('final');
  assert.deepEqual([log.sent.length, log.sent[0][0], log.sent[0][1].initial_payment], [1, 'quote', 0]);
  const convert = invoiceForm({ answers: ['quote'], form: { source_quote_id: 'quote-source-0001' } });
  await convert.ctx.saveInvoiceForm('final');
  assert.deepEqual([convert.log.sent.length, convert.log.opened], [0, ['quote-source-0001']]);
});

test('«نسیه است» goes back to the customer field, and «ادامه» keeps the invoice as entered', async () => {
  const pick = invoiceForm({ answers: ['customer'] });
  await pick.ctx.saveInvoiceForm('final');
  assert.deepEqual([pick.log.sent.length, pick.log.focused, pick.log.lookup], [0, 1, 1]);
  const go = invoiceForm({ answers: ['continue'], form: { initial_payment: 300000 } });
  await go.ctx.saveInvoiceForm('final');
  assert.deepEqual([go.log.sent[0][0], go.log.sent[0][1].initial_payment], ['final', 300000]);
});

test('a small shortfall can be discounted right in the question, so the till is not told more money came in', async () => {
  const { ctx, log } = invoiceForm({ answers: ['round'], form: { initial_payment: 980000 } });
  await ctx.saveInvoiceForm('final');
  assert.deepEqual(log.dialogs[0].buttons.map(b => b.value), ['round', 'settled', 'quote', 'customer', 'continue']);
  assert.deepEqual([log.dialogs.length, log.confirms.length], [1, 1]);
  const sent = log.sent[0][1];
  assert.deepEqual([sent.discount, sent.initial_payment, sent.total_amount], [20000, 980000, 980000]);
});

test('named customers, full payment, a full cheque, free invoices, drafts and quotes are never asked', async () => {
  const cases = [[{ customer: { id: 7, name: 'سارا', lname: 'رضایی' } }], [{ form: { initial_payment: 1000000 } }], [{ form: { initial_payment: 1000000, payment_method: 'چک' } }],
    [{ form: { lines: [{ type_id: '1', quantity: '1', unit_price: 0, unit: 'count', discount: 0 }] } }], [{}, 'quote']];
  for (const [options, action = 'final'] of cases) {
    const { ctx, log } = invoiceForm(options);
    await ctx.saveInvoiceForm(action);
    assert.equal(log.dialogs.length, 0);
    assert.equal(log.sent[0][0], action);
  }
  const partCheque = invoiceForm({ answers: ['settled'], form: { initial_payment: 400000, payment_method: 'چک' } });
  await partCheque.ctx.saveInvoiceForm('final');
  assert.equal(partCheque.log.dialogs[0].buttons[0].label, '✓ چک برای کل مبلغ است');
  assert.deepEqual([partCheque.log.sent[0][1].cheque.amount, partCheque.log.confirms.length], [1000000, 1]);
  const other = invoiceForm({ customer: { id: 7, name: 'مشتری متفرقه' } });
  await other.ctx.saveInvoiceForm('final');
  assert.equal(other.log.dialogs.length, 1); // حساب بی‌نامِ آمده از نرم‌افزار قبلی
  const installments = invoiceForm({ form: { installments: true } });
  await installments.ctx.saveInvoiceForm('final');
  assert.deepEqual(installments.log.dialogs[0].buttons.map(b => b.value), ['customer', 'continue']);
});

// ── ۲) رُند کردن به تخفیف ──
const rounding = () => {
  const ctx = vm.createContext({ fmt: String, _invoiceText: value => value });
  vm.runInContext(allocations + MONEY.map(n => fn(app, n)).join(''), ctx);
  return ctx;
};

test('only a small positive difference is offered: under 5%, or under 50,000 toman (500,000 rial) and a fifth of the sale', () => {
  const { _roundOffGap: gap } = rounding();
  assert.equal(gap(1000000, 980000, 'تومان'), 20000);
  assert.equal(gap(400000, 360000, 'تومان'), 40000);
  assert.equal(gap(4000000, 3600000, 'IRR'), 400000);
  assert.equal(gap(2000000000, 1910000000, 'تومان'), 90000000);
  assert.equal(gap(100, 96, 'USD'), 4);
  for (const [total, paid, currency] of [[1000000, 0, 'تومان'], [1000000, 1000000, 'تومان'], [1000000, 1100000, 'تومان'], [1000000, 900000, 'تومان'], [60000, 20000, 'تومان'], [100, 90, 'USD']]) {
    assert.equal(gap(total, paid, currency), 0, `${paid} of ${total}`);
  }
  assert.equal(rounding()._roundOffLabel(20000, 'تومان'), '✨ 20000 تومان اختلاف را تخفیف بزن و تسویه کن');
});

test('the discount joins an existing one and always leaves nothing to pay, with VAT and exempt lines too', () => {
  const ctx = rounding();
  const line = (quantity, unit_price, more) => ({ quantity, unit_price, unit: 'count', discount: 0, ...more });
  assert.deepEqual(plain(ctx._invoiceRoundOffPlan({ currency: 'تومان', initial_payment: 950000, discount: 30000, lines: [line(1, 1000000)] }, 970000)), { gap: 20000, discount: 50000, receipt: 950000 });
  const { invoiceLineAmounts } = require('../../app-allocations');
  let trimmed = 0;
  for (let paid = 1078000; paid < 1078400; paid += 1) {
    const lines = [line(3, 300000), line(1, 100000, { tax_exempt: paid % 2 === 0 })];
    const totalOf = discount => 1000000 - discount + invoiceLineAmounts(lines.map(l => ({ ...l, gross: l.quantity * l.unit_price })), discount, 10).tax;
    const total = totalOf(0);
    const plan = ctx._invoiceRoundOffPlan({ currency: 'تومان', initial_payment: paid, discount: 0, tax_rate: 10, lines }, total);
    if (paid >= total) { assert.equal(plan, null); continue; }
    assert.equal(totalOf(plan.discount), plan.receipt);
    assert.ok(paid - plan.receipt >= 0 && paid - plan.receipt <= 5);
    if (plan.receipt !== paid) trimmed += 1;
    // همین عددها از محاسبه سرور هم رد می‌شود
    assert.equal(require('../utils/invoices').calculateInvoice(lines.map((l, i) => ({ ...l, type_id: i + 1 })), plan.discount, 10).total_amount, plan.receipt);
  }
  assert.ok(trimmed > 0); // بعضی مبلغ‌ها با مالیات رُندشده ساختنی نیستند
});

function quickSale({ rows, cash, extraFields = {} }) {
  const fields = { 'np-pay-currency': { value: 'تومان' }, 'np-current': { value: String(cash) }, 'np-initial': { value: '' }, 'np-round-off': { innerHTML: '', hidden: true }, ...extraFields };
  const ctx = vm.createContext({ window: { _npRoundOff: 0 }, document: { getElementById: id => fields[id] || null }, fmt: String, escapeHtml: String, _invoiceText: v => v, showToast() {},
    _moneyCurrency: c => c || 'تومان', _isTomanCurrency: c => !c || c === 'تومان', _packageQuantity: r => r.quantity || 1, collectNewPurchaseServices: () => rows.map(r => ({ ...r })),
    updateNewPurchaseSummary() { ctx._renderNewPurchaseRoundOff(ctx.newPurchaseCartState()); } });
  vm.runInContext(['_roundOffGap', '_roundOffLabel', '_npRoundOffRows', '_renderNewPurchaseRoundOff', 'setNewPurchaseRoundOff', 'newPurchaseCartState'].map(n => fn(app, n)).join(''), ctx);
  ctx.updateNewPurchaseSummary();
  return { ctx, fields };
}
const item = (type_id, quantity, unit_price, currency = 'تومان') => ({ type_id, quantity, unit_price, currency, total_amount: quantity * unit_price });

test('quick sale: one tap turns the difference into a lower line total, and any later change to the basket drops it', () => {
  const rows = [item(1, 3, 100000), item(2, 1, 250000), item(3, 1, 5, 'دلار')];
  const { ctx, fields } = quickSale({ rows, cash: 540000 });
  assert.match(fields['np-round-off'].innerHTML, /setNewPurchaseRoundOff\(10000\)[\s\S]*✨ 10000 تومان اختلاف را تخفیف بزن و تسویه کن/);
  ctx.setNewPurchaseRoundOff(10000);
  assert.equal(ctx.newPurchaseCartState().remain, 0);
  const saved = plain(ctx._npRoundOffRows(rows));
  assert.deepEqual(saved.map(row => row.total_amount), [300000, 240000, 5]);
  assert.deepEqual([saved[1].unit_price, saved[1].list_price, saved[1].round_off], [240000, 250000, 10000]);
  assert.match(fields['np-round-off'].innerHTML, /تخفیف رُند شد[\s\S]*setNewPurchaseRoundOff\(0\)/);
  rows.push(item(4, 1, 90000));
  ctx.updateNewPurchaseSummary();
  assert.deepEqual([ctx.window._npRoundOff, ctx.newPurchaseCartState().remain, fields['np-round-off'].hidden], [0, 100000, true]);
  const many = quickSale({ rows: [item(1, 3, 100000)], cash: 290000 });
  many.ctx.setNewPurchaseRoundOff(10000);
  assert.deepEqual([many.ctx.newPurchaseCartState().remain, plain(many.ctx._npRoundOffRows([item(1, 3, 100000)]))[0].total_amount], [0, 290000]);
  assert.equal(quickSale({ rows: [item(1, 1, 100000)], cash: 98000, extraFields: { 'np-installments': { checked: true } } }).fields['np-round-off'].hidden, true);
});

// ── ۳) بستن صندوق ──
function register({ packages, invoices = [], payments = [], students }) {
  const opened = [];
  const ctx = vm.createContext({
    _db: { packages, invoices, payments, students, package_types: [], reminders: [] }, window: {}, Map, Set, fmt: String, fa: String, escapeHtml: String,
    _mainCurrency: () => 'تومان', _moneyCurrency: c => c || 'تومان', _jalaliKey: key, _moneyLabel: (a, c) => `${a} ${c}`, _invoiceText: v => v, _invoiceNumber: n => `فاکتور ${n}`, DateService: { disp: String },
    _rowsForStudent: (part, id) => ctx._db[part].filter(row => String(row.student_id) === String(id)), _studentRelMaps: () => ({}), _packageQuantity: row => row.quantity || 1,
    _formatJalali: () => '1405/10/10', _todayJalali: () => [], formatJalali: () => '1405/10/10', todayJalali: () => [1405, 10, 10], _moduleEnabled: () => true, _teamPerm: () => true, showToast() {},
    openInvoiceDetail: async id => opened.push(['invoice', id]), openEditPackage: async id => opened.push(['sale', id]), openDailyRegisterModal: async range => opened.push(['register', range]), _tpDialog: async () => '4',
  });
  const names = [...finance.matchAll(/^(?:async )?function (\w*(?:[oO]penSale|dailyRegister(?:Open|WalkIn)|splitWalkIn)\w*)\(/gm)].map(m => m[1]).filter(n => !['openSaleReceipt', 'saleOpenSumsHtml'].includes(n));
  vm.runInContext(allocations + ['_isWalkInStudent', '_isAnonymousStudent', '_packagePaymentDueDate', '_packageDefersUntilDue', '_packageChargeDate', '_isPackageChargeable', '_saleBalances', '_settledInvoiceShare', '_invoiceCoverage'].map(n => fn(app, n)).join('') +
    ['_receiptState', '_saleLeft'].map(n => fn(finance, n)).join('') + "\nlet _dailyRegisterRange = 'today';\n" +
    finance.match(/\nconst _OPEN_SALE_METHODS[^\n]*\nconst _OPEN_SALE_PARTS[^\n]*\nlet _openSaleBusy[^\n]*\nlet _openSaleToast[^\n]*\n/)[0] + [...new Set(names)].map(n => fn(finance, n)).join(''), ctx);
  return { ctx, opened, split: (date = '1405/10/10') => ctx._splitWalkInOpenSales(ctx._dailyRegisterOpenSales({ match: d => d === date })) };
}
const sale = (id, student_id, more) => ({ id, student_id, type_label: `کالا ${id}`, total_amount: 100, start_date: '1405/10/10', ...more });
const PEOPLE = [WALK_IN, { id: 1, name: 'سارا', lname: 'رضایی' }];

test('the register warns about open walk-in sales and invoices of its range, each with a way to open and settle it', async () => {
  const { ctx, split, opened } = register({ students: PEOPLE,
    packages: [sale(1, 7), sale(2, 7), sale(3, 1), sale(4, 7, { sale_group_id: 'g' }), sale(5, 7, { sale_group_id: 'g' }), sale(6, 7, { start_date: '1405/10/09' }), sale(8, 7, { invoice_id: 'inv-1', invoice_number: 12, total_amount: 500 })],
    invoices: [{ id: 'inv-1', number: 12, status: 'final', student_id: 7, currency: 'تومان', total_amount: 500, package_ids: [8] }],
    payments: [{ student_id: 7, package_id: 2, amount: 100 }, { student_id: 7, package_id: 8, amount: 460, currency: 'تومان' }] });
  const parts = split();
  assert.deepEqual(plain(parts.walkIn.rows.map(row => [row.key, row.need])).sort(), [['iinv-1', 40], ['s1', 100], ['s4', 200]]);
  assert.equal(parts.walkIn.total, '340 تومان');
  assert.deepEqual(plain(parts.others.rows.map(row => row.key)), ['s3']); // دو بار نشان داده نمی‌شود
  const html = ctx._dailyRegisterWalkInHtml(parts, 'today');
  assert.match(html, /🚶 3 فروش مشتری گذری امروز باز مانده[\s\S]*جمع مانده <strong>340 تومان/);
  assert.match(html, /فاکتور 12/);
  for (const call of ["openOpenSale('iinv-1')", "settleOpenSale('iinv-1','نقدی','register')", "returnOpenSale('s1')", "openOpenSale('s4')"]) assert.ok(html.includes(call), call);
  await ctx.openOpenSale('iinv-1');
  assert.equal(ctx.window._tpPendingModalBack.label, 'بازگشت به بستن صندوق');
  await ctx.openOpenSale('s1');
  await ctx.openOpenSale('s4');
  assert.deepEqual(opened, [['invoice', 'inv-1'], ['sale', 1], ['sale', 4]]);
});

test('a settled walk-in account shows the green badge; a business without one sees nothing', () => {
  const paid = register({ students: PEOPLE, packages: [sale(1, 7), sale(3, 1)], payments: [{ student_id: 7, package_id: 1, amount: 100 }] });
  assert.match(paid.ctx._dailyRegisterWalkInHtml(paid.split(), 'today'), /dreg-walkin-clear[\s\S]*✓ حساب مشتری گذری امروز صفر است/);
  assert.match(paid.ctx._dailyRegisterWalkInHtml(paid.split(), 'month'), /مشتری گذری این ماه صفر است/);
  const none = register({ students: [PEOPLE[1]], packages: [sale(3, 1)] });
  assert.equal(none.ctx._dailyRegisterWalkInHtml(none.split(), 'today'), '');
  const modal = fn(finance, 'openDailyRegisterModal');
  assert.ok(modal.indexOf('${walkInHtml}') < modal.indexOf('dreg-kpi-grid') && modal.indexOf('${walkInHtml}') > 0);
});

// ── ۴) برگشت از فروش ──
function workspace(t, { payment = 0 } = {}) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  writeWorkspaceDocument(db, 'owner', { meta: { modules: { invoices: true }, mainCurrency: 'تومان' }, students: [{ id: 1, name: 'سارا' }], packages: [], payments: [],
    package_types: [{ id: 1, label: 'دستکش آبی', unit: 'count', track_stock: true, stock_qty: 10 }, { id: 2, label: 'دستکش قرمز', unit: 'count', track_stock: true, stock_qty: 10 }, { id: 3, label: 'نصب', unit: 'count' }],
    stock_moves: [1, 2].map(id => ({ id: 'o' + id, type_id: id, delta: 10, qty_after: 10, reason: 'opening' })) });
  const act = (action, input = {}) => transactInvoice(db, 'owner', 'owner', action, { id: 'invoice-request-1', ...input }, { recordStock: true });
  const data = () => loadWorkspaceDocument(db, 'owner').data;
  const sell = (action = 'final', more = {}) => act(action, { student_id: 1, currency: 'تومان', date_jalali: '1405/10/01', initial_payment: action === 'final' ? payment : 0,
    lines: [{ type_id: 1, quantity: 3, unit_price: 100 }, { type_id: 3, quantity: 1, unit_price: 100 }], ...more }).invoice;
  let n = 0;
  const back = (lines, settlement = 'deduct') => act('return', { return_id: `return-request-${++n}xx`, settlement, method: 'نقدی', date_jalali: '1405/10/08', lines });
  const balance = () => { const d = data(); return studentListSummaryDebt(d.students[0], d.packages, d.payments).balance; };
  return { db, act, data, sell, back, balance, stock: () => data().package_types.map(row => row.stock_qty) };
}

test('returns only accept lines of the same invoice, up to what is left after earlier returns', t => {
  const { sell, back, data, stock } = workspace(t);
  sell();
  back([{ line: 0, quantity: 2 }]);
  assert.throws(() => back([{ line: 0, quantity: 2 }]), /invoice_return_too_many/);
  assert.throws(() => back([{ line: 2, quantity: 1 }]), /invalid_invoice_return_line/);
  // کد کالای دیگری که همراه درخواست بیاید نادیده گرفته می‌شود؛ کالا از خود ردیف فاکتور خوانده می‌شود
  back([{ line: 0, quantity: 1, type_id: 2, name: 'دستکش قرمز' }]);
  assert.deepEqual(stock().slice(0, 2), [10, 10]);
  assert.deepEqual(data().invoices[0].returns.map(row => row.lines[0].name), ['دستکش آبی', 'دستکش آبی']);
});

test('returning everything first clears the invoice balance, whatever was chosen, and never hands back unpaid money', t => {
  for (const [settlement, payment, expected] of [['deduct', 0, [400, 0, 0]], ['credit', 0, [400, 0, 0]], ['refund', 0, [400, 0, 0]], ['refund', 150, [250, 0, 150]], ['credit', 150, [250, 150, 0]], ['refund', 400, [0, 0, 400]]]) {
    const { sell, back, data, balance, stock } = workspace(t, { payment });
    sell();
    const { return: entry, invoice } = back([{ line: 0, quantity: 3 }, { line: 1, quantity: 1 }], settlement);
    assert.deepEqual([entry.deducted, entry.credited, entry.refunded], expected, `${settlement}/${payment}`);
    assert.equal(balance(), settlement === 'credit' ? -payment || 0 : 0);
    assert.equal(stock()[0], 10);
    const { payments } = data();
    assert.equal(payments.reduce((sum, row) => sum + row.amount, 0), settlement === 'refund' ? 0 : payment);
    const ctx = vm.createContext({ Map, Set, _db: { payments }, _mainCurrency: () => 'تومان', jalaliKey: key });
    vm.runInContext(allocations + ['_settledInvoiceShare', '_invoiceCoverage'].map(n => fn(app, n)).join('') + fn(finance, '_invoiceListRows'), ctx);
    assert.deepEqual(plain(ctx._invoiceListRows([invoice], payments, 14051010).map(row => [row.state, row.remaining])), [['returned', 0]]);
  }
  const part = workspace(t, { payment: 150 });
  part.sell();
  const { return: entry } = part.back([{ line: 0, quantity: 1 }], 'refund'); // برگشت بخشی از فاکتور مثل قبل است
  assert.deepEqual([entry.deducted, entry.credited, entry.refunded], [0, 0, 100]);
});

test('the return window names the goods, their count, and what the balance becomes, before anything is saved', () => {
  const box = { innerHTML: '', textContent: '' };
  const inputs = [{ value: '3', dataset: { returnLine: '0' }, classList: { toggle() {} } }, { value: '1', dataset: { returnLine: '1' }, classList: { toggle() {} } }];
  const invoice = { id: 'inv-1', status: 'final', currency: 'تومان', total_amount: 400, lines: [{ type_id: 1, name: 'دستکش آبی', quantity: 3, unit: 'count', net: 300 }, { type_id: 3, name: 'نصب', quantity: 1, unit: 'count', net: 100 }] };
  const ctx = vm.createContext({ Map, Set, _db: { invoices: [invoice], payments: [], package_types: [{ id: 1, track_stock: true }, { id: 3 }] }, _mainCurrency: () => 'تومان', _invoiceText: v => v, escapeHtml: String, enDigits: String,
    _moneyLabel: (a, c) => `${a} ${c}`, _getAppLanguage: () => 'en', invoiceCredit: 0,
    document: { getElementById: id => id === 'inv-ret-preview' ? box : {}, querySelector: () => ({ value: 'deduct' }), querySelectorAll: q => q === '[data-return-line]' ? inputs : [] } });
  vm.runInContext(allocations + ['invoiceQuantityThousandths', '_settledInvoiceShare', '_invoiceCoverage', '_invoiceQuantityLabel', '_pickedReturnSerials', '_invoiceReturnPlan', '_invoiceReturnGoodsHtml', '_syncInvoiceReturn'].map(n => fn(app, n)).join(''), ctx);
  ctx._syncInvoiceReturn('inv-1');
  assert.match(box.innerHTML, /📦 به موجودی انبار برمی‌گردد: <strong>دستکش آبی × 3 عدد<\/strong>/);
  assert.match(box.innerHTML, /موجودی‌اش پیگیری نمی‌شود\): <strong>نصب × 1 عدد/);
  assert.match(box.innerHTML, /مانده فاکتور: 400 تومان ← 0 تومان/);
  assert.match(box.innerHTML, /کل فاکتور برگشت می‌خورد و مانده‌اش صفر می‌شود/);
  inputs[0].value = '4';
  ctx._syncInvoiceReturn('inv-1');
  assert.match(box.textContent, /از «دستکش آبی» حداکثر 3 عدد قابل مرجوعی است/);
});

// ── ۵) پیش‌فاکتورهای باز ──
test('closing a quote keeps its number and history, touches neither stock nor balance, and can be undone', t => {
  const { db, act, data, sell, balance, stock } = workspace(t);
  const quote = sell('quote');
  const before = data();
  const closed = act('close-quote').invoice;
  assert.ok(closed.quote_closed_at);
  assert.deepEqual([closed.status, closed.number, closed.quote_closed_by], ['quote', quote.number, 'owner']);
  assert.equal(act('close-quote').invoice.quote_closed_at, closed.quote_closed_at); // تکرار درخواست چیزی عوض نمی‌کند
  assert.throws(() => sell('final', { id: 'invoice-request-2', source_quote_id: quote.id }), /invoice_quote_closed/);
  assert.deepEqual([balance(), stock(), data().stock_moves.length, data().payments, data().packages], [0, before.package_types.map(r => r.stock_qty), before.stock_moves.length, [], []]);
  // دستگاه قدیمی نمی‌تواند با همگام‌سازی، پیش‌فاکتور بسته را باز کند
  assert.ok(protectInvoiceRows(data(), { invoices: [{ ...closed, quote_closed_at: undefined }] }).invoices[0].quote_closed_at);
  const opened = act('reopen-quote').invoice;
  assert.equal('quote_closed_at' in opened || 'quote_closed_by' in opened, false);
  const history = listFinanceAudit(db, 'owner', { docs: `invoices:${quote.id}` }).items.filter(row => row.action === 'update');
  assert.deepEqual(history.map(row => row.after.status).sort(), ['quote', 'quote_closed']);
  const final = sell('final', { id: 'invoice-request-2', source_quote_id: quote.id });
  assert.throws(() => act('close-quote'), /invoice_quote_already_converted/);
  assert.throws(() => act('close-quote', { id: final.id }), /invoice_not_quote/);
});

function quotes(rows) {
  const ctx = vm.createContext({ Map, Set, _db: { invoices: rows, payments: [] }, _mainCurrency: () => 'تومان', jalaliKey: key, fa: String, _invoiceText: v => v, _moduleEnabled: () => ctx.on, _teamPerm: () => ctx.perm, on: true, perm: true,
    _daysUntil: date => key(date) - 14051020 });
  vm.runInContext(allocations + 'const QUOTE_OLD_DAYS = 7;\n' + ['_settledInvoiceShare', '_invoiceCoverage', '_isOpenQuote', '_quoteOpenDays', '_oldOpenQuotes', '_quoteAgeHtml'].map(n => fn(app, n)).join('') +
    ['_invoiceListRows', '_openQuoteActionsHtml'].map(n => fn(finance, n)).join('') + finance.match(/\nconst _invoiceListFilters = \{[\s\S]*?\n\};/)[0] + fn(extra, '_dashboardQuoteAlert') + '\nthis.filters = _invoiceListFilters;', ctx);
  return ctx;
}
const quote = (id, date_jalali, more) => ({ id, status: 'quote', date_jalali, total_amount: 100, lines: [], ...more });
const ROWS = [quote('q-new', '1405/10/18'), quote('q-week', '1405/10/13'), quote('q-old', '1405/10/12'), quote('q-older', '1405/10/02'),
  quote('q-done', '1405/10/01', { converted_invoice_id: 'x' }), quote('q-closed', '1405/10/01', { quote_closed_at: '2026-12-30' }), { id: 'd-1', status: 'draft', date_jalali: '1405/10/01' }];

test('the open-quotes filter leaves out converted and closed ones, and only those past seven days are marked', () => {
  const ctx = quotes(ROWS);
  const rows = ctx._invoiceListRows(ROWS, [], 14051020);
  const ids = filter => plain(rows.filter(ctx.filters[filter]).map(row => row.invoice.id));
  assert.deepEqual(ids('quote'), ['q-new', 'q-week', 'q-old', 'q-older']);
  assert.deepEqual(ids('quoteclosed'), ['q-closed']);
  assert.deepEqual(plain(ctx._oldOpenQuotes().map(row => row.id)), ['q-old', 'q-older']);
  assert.equal(ctx._quoteAgeHtml(ROWS[1]), '');
  assert.match(ctx._quoteAgeHtml(ROWS[2]), /باز از 8 روز پیش/);
  assert.match(ctx._openQuoteActionsHtml(ROWS[0]), /openInvoiceForm\('q-new',true,true\)[\s\S]*تبدیل به فاکتور قطعی[\s\S]*setQuoteClosed\('q-new',true\)[\s\S]*بستن \/ انصراف مشتری/);
});

test('the dashboard reminder is quiet, counts only old open quotes, and opens that filter', () => {
  const ctx = quotes(ROWS);
  assert.deepEqual(plain(ctx._dashboardQuoteAlert()), { kind: 'quotes', title: '📄 2 پیش‌فاکتور بازِ قدیمی داری', detail: 'قطعی شدند یا لغو؟ · قدیمی‌ترین از 18 روز پیش', urgent: false });
  ctx.perm = false;
  assert.equal(ctx._dashboardQuoteAlert(), null);
  ctx.perm = true; ctx.on = false;
  assert.equal(ctx._dashboardQuoteAlert(), null);
  assert.equal(quotes(ROWS.slice(0, 2))._dashboardQuoteAlert(), null);
  assert.match(fn(extra, 'runDashboardAlertAction'), /item\.kind === 'quotes'\) return openOpenQuotes\(\)/);
  const go = vm.createContext({ window: { _paymentsHistoryView: { studentId: 4, range: 'this_month' } }, closeModal() {}, openFinanceDestination: d => d });
  vm.runInContext(fn(app, 'openOpenQuotes'), go);
  assert.equal(go.openOpenQuotes(), 'income');
  assert.deepEqual([go.window._invoiceListFilter, go.window._salesView, plain(go.window._paymentsHistoryView)], ['quote', 'invoices', { studentId: '', range: 'all' }]);
});

test('closing from the app offers an undo that reopens the same quote', async () => {
  const sent = [];
  let undo;
  const ctx = vm.createContext({ _invoiceSubmitting: false, _teamPerm: () => true, _invoiceText: v => v, document: { getElementById: () => null }, _syncToServer: async () => {},
    _requestInvoiceAction: async (action, { id }) => { sent.push([action, id]); return { invoice: { id, status: 'quote', number: 3 } }; }, _acceptInvoiceAction: async () => {},
    _invoiceDocumentLabel: () => 'پیش‌فاکتور 3', _tpShowActionToast: (text, label, run) => { undo = run; }, showToast() {}, _invoiceError: String });
  vm.runInContext(fn(app, 'setQuoteClosed'), ctx);
  await ctx.setQuoteClosed('q-1', true);
  await undo();
  assert.deepEqual(sent, [['close-quote', 'q-1'], ['reopen-quote', 'q-1']]);
  assert.equal(ctx._invoiceSubmitting, false);
});
