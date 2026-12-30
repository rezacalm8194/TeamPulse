// مالیات بر ارزش افزوده فاکتور: محاسبه، تنظیم حساب، مرجوعی جزئی، گزارش‌ها، چاپ و بسته اکسل حسابدار
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');
const { calculateInvoice, transactInvoice } = require('../utils/invoices');
const { loadWorkspaceDocument, writeWorkspaceDocument } = require('../utils/documentStore');
const { studentListSummaryDebt } = require('../utils/studentFinanceSummary');
const shared = require('../../app-allocations');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), finance = read('app-finance.js'), extra = read('app-extra.js');
const fn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  return source.slice(start, start + source.slice(start).search(/\n\}(?=\n)/) + 2) + '\n';
};
const plain = value => JSON.parse(JSON.stringify(value));
const sum = (rows, key) => rows.reduce((n, row) => n + (row[key] || 0), 0);

function fixture(t, { rate = '10', payment = 0, sale = {}, extra: more = {} } = {}) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  writeWorkspaceDocument(db, 'owner', {
    meta: { modules: { invoices: true }, mainCurrency: 'تومان' },
    students: [{ id: 1, name: 'شرکت', lname: 'نمونه', national_id: '۱۰۱۰۱۲۳۴۵۶۷', economic_code: '411111111111' }, { id: 2, name: 'بی‌کد' }],
    package_types: [{ id: 1, label: 'دستکش', unit: 'count' }, { id: 2, label: 'پارچه', unit: 'kg' }],
    financial_accounts: [{ id: 5, name: 'صندوق' }], packages: [], payments: [], ...more,
  });
  const act = (action, input = {}) => transactInvoice(db, 'owner', 'owner', action, input);
  if (rate) act('save-branding', { name: 'فروشگاه', vat_enabled: true, vat_rate: rate });
  const data = () => loadWorkspaceDocument(db, 'owner').data;
  const input = { id: 'invoice-request-1', student_id: 1, currency: 'تومان', date_jalali: '1405/10/02', due_date_jalali: '1405/11/01',
    discount: 101, tax_rate: rate ? Number(rate) : undefined, initial_payment: payment,
    lines: [{ type_id: 1, quantity: 3, unit_price: 1000, discount: 100 }, { type_id: 2, quantity: 2.5, unit_price: 333 }], ...sale };
  let n = 0;
  const back = (lines, more = {}) => act('return', { id: input.id, return_id: `return-request-${++n}xx`, settlement: 'credit', date_jalali: '1405/10/08',
    lines: Object.entries(lines).map(([line, quantity]) => ({ line: Number(line), quantity })), ...more });
  const balance = () => { const d = data(); return studentListSummaryDebt(d.students[0], d.packages, d.payments).balance; };
  return { db, act, data, input, back, balance, make: () => act('final', input).invoice };
}

test('mixed VAT uses the catalog default, applies both discounts and reconciles returns with the accountant workbook', t => {
  const f = fixture(t, { extra: { package_types: [
    { id: 1, label: 'دستکش', unit: 'count', tax_exempt: true },
    { id: 2, label: 'پارچه', unit: 'kg' },
  ] } });
  const invoice = f.make();
  assert.deepEqual(invoice.lines.map(row => [row.invoice_discount, row.net, row.tax]), [[78, 2822, 0], [23, 810, 81]]);
  assert.equal(invoice.total_amount, 3713);
  const partial = f.back({ 0: 1, 1: 1 }).return;
  assert.deepEqual(partial.lines.map(row => row.tax || 0), [0, 32]);
  const { sheets, table } = book(f.data());
  const sales = table('فروش');
  const summary = new Map(sheets['خلاصه']);
  assert.deepEqual(sales.rows.map(row => row['وضعیت مالیاتی']), ['معاف', 'مشمول', 'معاف', 'مشمول']);
  assert.equal(sum(sales.rows, 'مالیات بر ارزش افزوده'), 49);
  assert.equal(summary.get('مالیات بر ارزش افزوده فروش'), 49);
  assert.equal(summary.get('فروش با مالیات'), invoice.total_amount - partial.amount);
  assert.equal(sum(sales.rows, 'جمع کل با مالیات'), summary.get('فروش با مالیات'));
  const last = f.back({ 0: 2, 1: 1.5 }).return;
  assert.equal(last.tax_amount + partial.tax_amount, invoice.tax_amount);
});

test('explicit line overrides and whole invoice exemption take priority over catalog', t => {
  const f = fixture(t, { extra: { package_types: [
    { id: 1, label: 'دستکش', unit: 'count', tax_exempt: true },
    { id: 2, label: 'پارچه', unit: 'kg' },
  ] } });
  f.input.lines[0].tax_exempt = false;
  f.input.lines[1].tax_exempt = true;
  const invoice = f.make();
  assert.deepEqual(invoice.lines.map(row => row.tax), [282, 0]);
  assert.equal(invoice.total_amount, 3914);
  const free = f.act('final', { ...f.input, id: 'invoice-request-2', tax_exempt: true, tax_rate: 0 }).invoice;
  assert.equal(free.total_amount, 3632);
  assert.equal(sum(free.lines, 'tax'), 0);
});

test('integer VAT distribution skips exempt lines even with rounding ties and large values', () => {
  const lines = [1, 2, 3].map(type_id => ({ type_id, quantity: 1, unit_price: 5, tax_exempt: type_id === 1 }));
  assert.deepEqual(calculateInvoice(lines, 0, 10).lines.map(row => row.tax), [0, 1, 0]);
  const large = calculateInvoice(lines.map(row => ({ ...row, unit_price: 2000000000000001 })), 123, 1.15);
  assert.equal(sum(large.lines, 'invoice_discount'), 123);
  assert.equal(large.lines[0].tax, 0);
  assert.equal(sum(large.lines, 'tax'), large.tax_amount);
  assert.equal(large.total_amount, sum(large.lines, 'net') + large.tax_amount);
});

test('VAT is an exact integer on the amount after every discount, and line shares add up to it', () => {
  const lines = [{ type_id: 1, quantity: 3, unit_price: 1000, discount: 100 }, { type_id: 2, quantity: 2.5, unit_price: 333, unit: 'kg' }];
  const invoice = calculateInvoice(lines, 101, 10);
  // ۳۰۰۰ + ۸۳۳ − ۱۰۰ − ۱۰۱ = ۳۶۳۲ ؛ ۱۰٪ = ۳۶۳٫۲
  assert.deepEqual([invoice.subtotal, invoice.line_discount, invoice.discount, invoice.tax_rate, invoice.tax_amount, invoice.total_amount], [3833, 100, 101, 10, 363, 3995]);
  assert.equal(sum(invoice.lines, 'net') + invoice.tax_amount, invoice.total_amount);
  assert.equal(sum(invoice.lines, 'tax'), invoice.tax_amount);
  // نیم به بالا گرد می‌شود، و نرخ اعشاری خطای ممیز شناور ندارد
  assert.equal(shared.invoiceTaxAmount(5, 10), 1);
  assert.equal(shared.invoiceTaxAmount(4, 10), 0);
  assert.equal(shared.invoiceTaxAmount(1000, 1.15), 12);
  assert.equal(shared.invoiceTaxAmount(9007199254740991, 9), 810647932926689);
  // سه قلم مساوی: یک واحد باقی‌مانده گم یا تکرار نمی‌شود
  assert.deepEqual(calculateInvoice([1, 2, 3].map(type_id => ({ type_id, quantity: 1, unit_price: 33 })), 0, 10).lines.map(row => row.tax), [4, 3, 3]);
  assert.throws(() => calculateInvoice([{ type_id: 1, quantity: 1, unit_price: 9007199254740991 }], 0, 10), /invalid_invoice_amount/);
});

test('without a rate the result has exactly the old shape', () => {
  const invoice = calculateInvoice([{ type_id: 1, quantity: 2, unit_price: 50 }], 10);
  assert.deepEqual(invoice, { lines: [{ type_id: 1, quantity: 2, unit_price: 50, gross: 100, discount: 0, net: 90, invoice_discount: 10 }],
    subtotal: 100, line_discount: 0, discount: 10, total_amount: 90 });
});

test('rates accept Persian digits and two decimals, nothing else', () => {
  for (const [value, rate] of [['۱۰', 10], ['۹٫۵', 9.5], ['10%', 10], [0.25, 0.25], ['100', 100]]) assert.equal(shared.normalizeInvoiceTaxRate(value), rate, value);
  for (const value of ['0', '', '101', '-5', '1.234', 'abc', null]) assert.equal(shared.normalizeInvoiceTaxRate(value), null, String(value));
});

test('the setting is off by default, is shared by every profile, and an older app version cannot wipe it', t => {
  const { act } = fixture(t, { rate: '' });
  assert.equal(act('profiles').tax_rate, 0);
  assert.throws(() => act('save-branding', { vat_enabled: true, vat_rate: '0' }), /invalid_invoice_tax_rate/);
  assert.throws(() => act('save-branding', { vat_enabled: true }), /invalid_invoice_tax_rate/);
  assert.equal(act('save-branding', { name: 'الف', vat_enabled: true, vat_rate: '۹٫۵' }).tax_rate, 9.5);
  assert.equal(act('save-branding', { name: 'ب' }).tax_rate, 9.5, 'a client that does not know the field');
  const { profiles } = act('save-branding', { profile_id: '__new__', profile_label: 'همکار', name: 'پخش' });
  assert.equal(act('profiles').tax_rate, 9.5);
  assert.equal(profiles.some(row => 'vat_rate' in row || 'vat_enabled' in row), false);
  const off = act('save-branding', { name: 'ب', vat_enabled: false });
  assert.deepEqual([off.tax_rate, off.branding.vat_rate], [0, 9.5], 'the rate is remembered for next time');
});

test('a final invoice: the customer owes the VAT, but it stays apart on the sale rows', t => {
  const { make, data, balance } = fixture(t, { payment: 3995 });
  const invoice = make();
  assert.deepEqual([invoice.tax_rate, invoice.tax_amount, invoice.total_amount], [10, 363, 3995]);
  assert.deepEqual([invoice.customer_national_id, invoice.customer_economic_code], ['10101234567', '411111111111']);
  assert.equal('vat_rate' in invoice.branding || 'vat_enabled' in invoice.branding, false);
  const d = data();
  assert.deepEqual([sum(d.packages, 'total_amount'), sum(d.packages, 'tax_amount'), sum(d.payments, 'amount')], [3995, 363, 3995]);
  assert.deepEqual([d.reminders[0].amount, d.reminders[0].done, balance()], [3995, true, 0]);
});

test('a form that showed another total is refused; an exempt invoice is allowed', t => {
  const on = fixture(t);
  for (const sale of [{ tax_rate: undefined }, { tax_rate: 9 }]) assert.throws(() => on.act('final', { ...on.input, ...sale }), /invoice_tax_changed/);
  const exempt = on.act('final', { ...on.input, tax_rate: undefined, tax_exempt: true }).invoice;
  assert.deepEqual([exempt.number, exempt.total_amount, exempt.tax_exempt, 'tax_amount' in exempt], [1, 3632, true, false], 'a refused request uses no number');
  const off = fixture(t, { rate: '' });
  assert.throws(() => off.act('final', { ...off.input, tax_rate: 10 }), /invoice_tax_changed/);
  const old = off.make();
  assert.equal(['tax_rate', 'tax_amount', 'tax_exempt'].some(key => key in old), false);
  assert.equal(off.data().packages.some(row => 'tax_amount' in row), false);
});

test('partial returns give back each line’s own VAT share and add up to exactly the invoice', t => {
  const { make, back, balance, data } = fixture(t);
  const invoice = make();
  const [gloves, cloth] = invoice.lines;
  const parts = [1, 1, 1].map(quantity => back({ 0: quantity }).return);
  assert.equal(sum(parts, 'amount'), gloves.net + gloves.tax);
  assert.equal(sum(parts, 'tax_amount'), gloves.tax);
  assert.equal(parts[0].amount, Math.round(gloves.net / 3) + Math.round(gloves.tax / 3));
  assert.equal(balance(), cloth.net + cloth.tax);
  back({ 1: 0.7 });
  const last = back({ 1: 1.8 }).return;
  assert.equal(last.lines[0].tax, last.tax_amount);
  assert.equal(balance(), 0);
  assert.deepEqual([sum(data().packages, 'total_amount'), sum(data().packages, 'tax_amount')], [0, 0]);
  const returned = data().packages.find(row => row.sale_return);
  assert.equal(returned.unit_price, parts[0].amount - parts[0].tax_amount);
});

test('deduct and cancel work with VAT, and an old invoice without the field returns as before', t => {
  const { make, act, back, balance, input } = fixture(t);
  make();
  const entry = back({ 0: 1 }, { settlement: 'deduct' }).return;
  assert.deepEqual([entry.deducted, balance()], [entry.amount, 3995 - entry.amount]);
  act('cancel-return', { id: input.id, return_id: entry.id });
  assert.equal(balance(), 3995);
  assert.equal(back({ 0: 1 }).return.amount, entry.amount, 'a cancelled return leaves no VAT behind');

  const old = fixture(t, { rate: '' });
  const made = old.make();
  const line = old.back({ 0: 3 }).return;
  assert.deepEqual([line.amount, 'tax_amount' in line, 'tax' in line.lines[0]], [made.lines[0].net, false, false]);
});

function client(names, more = {}) {
  const c = vm.createContext({ _getAppLanguage: () => 'fa', fmt: String, fa: String, _mainCurrency: () => 'تومان', _invoiceDisplayDate: String,
    _moneyLabel: (value, currency) => value + ' ' + currency, escapeHtml: value => String(value ?? '').replace(/</g, '&lt;'), numberToPersianWords: String, ...more });
  vm.runInContext(read('app-allocations.js') + names.map(name => fn(app, name)).join(''), c);
  return c;
}

test('print, text and receipt show the VAT row and buyer codes only when they exist', t => {
  const c = client(['_invoiceText', '_invoiceStatus', '_invoiceNumber', '_invoiceDocumentLabel', 'invoiceQuantityThousandths', 'invoiceLineGross', '_invoiceQuantityLabel',
    '_invoiceTaxLabel', '_invoicePublicView', '_invoiceDocumentHtml', '_invoicePublicText', '_thermalReceiptHtml', '_thermalReceiptPlainText', '_formatReceiptNo'],
  { faDigits: String, _thermalReceiptBrand: () => ({ name: 'فروشگاه' }), _receiptAccountText: () => null });
  const views = (rate) => {
    const invoice = fixture(t, { rate }).make();
    const view = c._invoicePublicView(invoice, { settled: 0 });
    return [c._invoiceDocumentHtml(view, 'A4'), c._invoiceDocumentHtml(view, '80'), c._invoicePublicText(view)];
  };
  for (const output of views('10')) {
    assert.match(output, /مالیات بر ارزش افزوده \(10٪\)/);
    assert.match(output, /363 تومان/);
    assert.match(output, /10101234567/);
    assert.match(output, /411111111111/);
  }
  for (const output of views('')) assert.doesNotMatch(output, /مالیات/);
  const mixed = fixture(t, { sale: { lines: [
    { type_id: 1, quantity: 3, unit_price: 1000, discount: 100, tax_exempt: true },
    { type_id: 2, quantity: 2.5, unit_price: 333 },
  ] } }).make();
  const view = c._invoicePublicView(mixed, { settled: 0 });
  for (const paper of ['A4', '58']) {
    const html = c._invoiceDocumentHtml(view, paper);
    assert.match(html, /دستکش · معاف/);
    assert.match(html, /پارچه · مالیات 81/);
    assert.match(html, /3713 تومان/);
  }
  const receiptHtml = c._thermalReceiptHtml({ lines: mixed.lines, tax: 81, total: 3713, currency: 'تومان' });
  assert.match(receiptHtml, /معاف/);
  assert.match(receiptHtml, /مالیات 81 تومان/);
  const old = c._invoicePublicView({ status: 'final', number: 1, currency: 'تومان', date_jalali: '1405/01/01', due_date_jalali: '1405/01/02', lines: [], subtotal: 5, total_amount: 5 }, { settled: 0 });
  assert.doesNotMatch(c._invoiceDocumentHtml(old, 'A4'), /مالیات|کد ملی|undefined/);

  const receipt = { lines: [], total: 3995, currency: 'تومان' };
  for (const make of [data => c._thermalReceiptHtml(data, '80'), data => c._thermalReceiptPlainText(data)]) {
    assert.match(make({ ...receipt, tax: 363, taxLabel: 'مالیات بر ارزش افزوده (10٪)' }), /مالیات بر ارزش افزوده \(10٪\)[\s\S]*363/);
    assert.doesNotMatch(make(receipt), /مالیات/);
  }
  c._db = { invoices: [mixed] };
  c._moneyCurrency = String;
  c._receiptPayLines = () => [];
  c.openThermalReceiptModal = data => { c.receipt = data; };
  vm.runInContext(fn(app, 'printInvoiceThermalReceipt'), c);
  c.printInvoiceThermalReceipt(mixed.id);
  assert.equal(c.receipt.tax, 81);
  assert.deepEqual(plain(c.receipt.lines.map(row => [row.tax_exempt, row.tax])), [[true, 0], [false, 81]]);
});

test('the form total equals the server total, for every rate and for an exempt invoice', () => {
  const lines = [{ quantity: '3', unit_price: 1000, discount: 100, unit: 'count' }, { quantity: '2.5', unit_price: 333, discount: 0, unit: 'kg' }];
  const target = { dataset: {} };
  const c = client(['invoiceQuantityThousandths', 'invoiceLineGross', '_invoiceText', 'refreshInvoiceTotals', '_invoiceCreditSnapshot'], {
    _jalaliDayNum: () => 0, document: { getElementById: id => (id === 'invoice-total' ? target : null), querySelectorAll: () => [{}, {}] } });
  lines[0].tax_exempt = true;
  for (const rate of [10, 9, 1.15, undefined]) {
    c._readInvoiceForm = () => ({ lines, discount: 101, currency: 'تومان', initial_payment: 0, ...(rate ? { tax_rate: rate } : { tax_exempt: true }) });
    const totals = c.refreshInvoiceTotals();
    const server = calculateInvoice(lines.map((row, i) => ({ ...row, type_id: i })), 101, rate);
    assert.deepEqual([totals.total_amount, totals.tax_amount], [server.total_amount, server.tax_amount], String(rate));
    assert.equal(c._invoiceCreditSnapshot().invoiceTotal, server.total_amount);
    assert.equal(/مالیات/.test(target.textContent), !!rate);
  }
});

test('the statement names the VAT inside a sale and sums it, only when there is some', t => {
  const f = fixture(t);
  f.make();
  f.back({ 0: 3 });
  const c = client([], { formatJalali: () => '', jalaliKey: value => Number(String(value).replace(/\D/g, '')) || 0, _invoiceNumber: String, DateService: { disp: String } });
  vm.runInContext('const _PARTY_TX_GENERIC_PAY_LABELS = new Set();' + ['_partyTxPaymentLabel', '_partyTxPublicDesc', '_partyTxSortKey', '_buildPartyTxItems', '_refreshPartyTxView']
    .map(name => fn(finance, name)).join('') + "function _partyTxPeriodRange() { return { label: '' }; }", c);
  const view = sales => { const v = { period: 'all', allItems: c._buildPartyTxItems({ sales, payments: [] }) }; c._refreshPartyTxView(v); return v; };
  const { packages } = f.data();
  const taxed = view(packages);
  assert.equal(taxed.statTax, sum(packages, 'tax_amount'));
  assert.match(taxed.items[0].publicNote, /شامل \d+ مالیات بر ارزش افزوده/);
  const old = view(packages.map(({ tax_amount, ...row }) => row));
  assert.deepEqual([old.statTax, old.items.some(row => /مالیات/.test(row.publicNote))], [0, false]);
  assert.match(fn(finance, '_partyTxDocumentHtml'), /view\.statTax > 0 \?/);
});

// ── گزارش‌ها و بسته حسابدار ──
const TODAY = 1405 * 360 + 9 * 30 + 9;
const dayNum = s => { const m = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(s || ''); return m ? m[1] * 360 + (m[2] - 1) * 30 + (m[3] - 1) : NaN; };
function reports(db) {
  const block = extra.slice(extra.indexOf('// ── مرکز گزارش‌ها'), extra.indexOf('\nfunction copyProfitLossSummary'));
  const c = vm.createContext({
    _db: { students: [], packages: [], payments: [], expenses: [], purchases: [], invoices: [], financial_accounts: [], account_transfers: [], package_types: [], reminders: [], staff: [], ...plain(db) },
    window: {}, console, fa: String, fmt: String, escapeHtml: String, META: {}, currentPage: 'reports', _mainCurrency: () => 'تومان', _curLabel: () => 'تومان', _moneyCurrency: v => v || 'تومان',
    _forecastDate: s => (Number.isNaN(dayNum(s)) ? '' : s), _daysUntil: s => dayNum(s) - TODAY, _jalaliKey: s => dayNum(s) || 0, _formatJalali: (...p) => p.join('/'), _todayJalali: () => [1405, 10, 10],
    _packageQuantity: p => Number(p.quantity) || 1, _resolvePackageType: id => ({ id, label: 'کالا ' + id }), _packageTypeDisplayFields: id => ({ type_label: 'کالا ' + id }),
    _suppliersForFinance: () => [], _studentsForFinance: () => [], _cashForecast: () => ({ outgoing: [], cheques: [] }), _financialAccountBalance: () => 0, _canViewFinanceMargin: () => false, _teamCan: () => false,
    CHEQUE_STATUS: ['در انتظار', 'وصول', 'برگشتی'], studentIsoJalali: s => s, _supplierPurchaseTotal: p => p.total_amount,
    DateService: { currentMonth: () => ({ y: 1405, m: 10 }), monthOf: s => ({ y: +s.slice(0, 4), m: +s.slice(5, 7) }), disp: String, monthLabel: String, monthNames: () => Array(12).fill('ماه'),
      inMonth(s, ym) { const a = this.monthOf(s); return a.y === ym.y && a.m === ym.m; }, shiftMonth(ym, d) { const n = ym.y * 12 + ym.m - 1 + d; return { y: Math.floor(n / 12), m: n % 12 + 1 }; },
      monthRange: ym => [1, 30].map(d => `${ym.y}/${String(ym.m).padStart(2, '0')}/${String(d).padStart(2, '0')}`) },
  });
  vm.runInContext(read('app-allocations.js') + 'const PL_PERIOD_OPTIONS = [];' + ['_plInPeriod', '_plPeriodLabel', '_computeProfitLossReport', '_expensePrevMonth'].map(name => fn(extra, name)).join('')
    + block + "_rp.period = 'this_month';", c);
  return c;
}
function book(db) {
  const sheets = Object.fromEntries(plain(vm.runInContext('_rpAccountantSheets(_rpBuild())', reports(db))));
  return { sheets, table: name => { const [head, ...rows] = sheets[name];
    return { rows: rows.filter(row => /^[A-Z]+-/.test(row[0] || '')).map(row => Object.fromEntries(head.map((key, i) => [key, row[i]]))),
      totals: rows.filter(row => /^جمع کل/.test(row[0] || '')).map(row => Object.fromEntries(head.map((key, i) => [key, row[i]]))), blank: rows.findIndex(row => !row.length) }; } };
}

test('VAT is neither sales nor profit in profit and loss and the sales report', t => {
  const f = fixture(t, { payment: 3995 });
  const invoice = f.make();
  const net = invoice.total_amount - invoice.tax_amount;
  const c = reports({ ...f.data(), payments: f.data().payments });
  const pl = plain(vm.runInContext("_computeProfitLossReport('this_month')", c));
  assert.deepEqual([pl.bookedSales, pl.salesTax, pl.accrualNetProfit, pl.cashReceived, pl.collectionRate], [net, 363, net, 3995, 100]);
  const sales = plain(vm.runInContext('_rpSales(_rpRange(_rp))', c));
  assert.equal(sales.value, net);
  assert.match(sales.notes.join(' '), /مالیات بر ارزش افزوده فاکتورها \(363\)/);
  f.back({ 0: 1 });
  const after = plain(vm.runInContext("_computeProfitLossReport('this_month')", reports(f.data())));
  const back = f.data().packages.find(row => row.sale_return);
  assert.deepEqual([after.bookedSales, after.salesTax], [net + back.total_amount - back.tax_amount, 363 + back.tax_amount]);
});

test('accountant package: discount, net, VAT and total of an invoice with a partial return reconcile with the summary', t => {
  const f = fixture(t, { payment: 1000 });
  const invoice = f.make();
  const entry = f.back({ 0: 1 }).return;
  const d = f.data();
  d.packages.push({ id: 90, student_id: 2, type_id: 1, total_amount: 500, start_date: '1405/10/03' }, { id: 91, student_id: 2, type_id: 1, total_amount: 7, currency: 'دلار', start_date: '1405/10/03' },
    { id: 92, student_id: 2, total_amount: 0, initial_cost: 40, opening_balance: true, start_date: '1405/10/01' });
  const { sheets, table } = book(d);
  const sales = table('فروش');
  assert.equal(new Set(sales.rows.map(row => row['شناسه سند'])).size, sales.rows.length);
  const mine = sales.rows.filter(row => row['شماره فاکتور'] === invoice.number);
  const sold = mine.filter(row => row['مبلغ خالص'] > 0);
  assert.deepEqual([sum(sold, 'مبلغ پیش از تخفیف'), sum(sold, 'تخفیف'), sum(sold, 'مبلغ خالص'), sum(sold, 'مالیات بر ارزش افزوده'), sum(sold, 'جمع کل با مالیات')],
    [invoice.subtotal, invoice.line_discount + invoice.discount, invoice.total_amount - invoice.tax_amount, invoice.tax_amount, invoice.total_amount]);
  const back = mine.find(row => row['مبلغ خالص'] < 0);
  assert.deepEqual([back['مبلغ خالص'], back['مالیات بر ارزش افزوده'], back['جمع کل با مالیات']], [entry.tax_amount - entry.amount, -entry.tax_amount, -entry.amount]);
  assert.deepEqual([mine[0]['کد ملی / شناسه ملی'], mine[0]['کد اقتصادی']], ['10101234567', '411111111111'], 'kept as text, with every digit');
  assert.equal(sales.rows.find(row => row['شناسه سند'] === 'SALE-90')['کد ملی / شناسه ملی'], '');
  for (const row of sales.rows) {
    assert.equal(row['مبلغ پیش از تخفیف'] - row['تخفیف'], row['مبلغ خالص']);
    assert.equal(row['مبلغ خالص'] + row['مالیات بر ارزش افزوده'], row['جمع کل با مالیات']);
  }

  // ردیف جمع: جدا برای هر ارز و بعد از یک ردیف خالی
  assert.deepEqual(sales.totals.map(row => row['ارز']).sort(), ['تومان', 'دلار'].sort());
  const total = sales.totals.find(row => row['ارز'] === 'تومان');
  const main = sales.rows.filter(row => row['ارز'] === 'تومان');
  for (const key of ['مبلغ پیش از تخفیف', 'تخفیف', 'مبلغ خالص', 'مالیات بر ارزش افزوده', 'جمع کل با مالیات', 'بدهی قبلی']) assert.equal(total[key], sum(main, key), key);
  assert.equal(sales.blank, sales.rows.length);
  const summary = new Map(sheets['خلاصه']);
  assert.deepEqual([summary.get('فروش'), summary.get('مالیات بر ارزش افزوده فروش'), summary.get('فروش با مالیات'), summary.get('بدهی قبلی و مانده اول دوره')],
    [total['مبلغ خالص'], total['مالیات بر ارزش افزوده'], total['جمع کل با مالیات'], total['بدهی قبلی']]);
});

test('accountant package: tracking numbers, party codes and control totals for money in, money out, purchases and cheques', () => {
  const { sheets, table } = book({
    students: [{ id: 1, name: 'الف', national_id: '0012345678' }, { id: 5, name: 'تأمین', archive_data: { 'کدملی': '۰۰۹۸۷۶۵۴۳۲', 'کداقتصادی': '4111-1111-1111' } }],
    payments: [{ id: 1, student_id: 1, amount: 700, date_jalali: '1405/10/02', method: 'کارت‌خوان', note: 'قسط دوم · پیگیری: ۱۲۳۴۵۶' },
      { id: 2, student_id: 1, amount: 0, cheque: { status: 0, amount: 300, tracking: '777', sayad_id: '1234567890123456', due: '1405/11/01' }, date_jalali: '1405/10/03' },
      { id: 3, student_id: 1, amount: -50, date_jalali: '1405/10/04', note: 'عودت وجه' }],
    expenses: [{ id: 1, amount: 250, date_jalali: '1405/10/05', payment_method: 'کارت', tracking: '998877' }, { id: 2, amount: 90, supplier_id: 5, date_jalali: '1405/10/05', payment_method: 'کارت · پیگیری 445566' },
      { id: 3, amount: 10, date_jalali: '1405/10/06', description: 'پیگیری 1405/10/12 با انبار' }, { id: 4, supplier_id: 5, amount: 60, cheque: { status: 1, amount: 60 }, date_jalali: '1405/10/07' }],
    purchases: [{ id: 8, supplier_id: 5, invoice_no: 'A-7', date_jalali: '1405/10/01', items: [{ name: 'میخ', qty: 2, unit_price: 30 }, { name: 'پیچ', qty: 1, unit_price: 5 }] }],
    account_transfers: [{ id: 4, amount: 30, date_jalali: '1405/10/06' }],
  });
  const received = table('دریافت'), spent = table('هزینه و پرداخت'), bought = table('خرید');
  assert.deepEqual(received.rows.map(row => [row['شناسه سند'], row['شماره پیگیری']]), [['RCPT-1', '123456'], ['RCPT-2', '777'], ['RCPT-3', '']]);
  assert.equal(received.rows[0]['کد ملی / شناسه ملی'], '0012345678', 'leading zeros survive');
  assert.deepEqual(spent.rows.map(row => row['شماره پیگیری']), ['998877', '445566', '', '']);
  assert.deepEqual([spent.rows[1]['کد ملی / شناسه ملی'], spent.rows[1]['کد اقتصادی']], ['0098765432', '411111111111'], 'codes that came in an Excel column');
  assert.deepEqual([received.totals[0]['مبلغ'], spent.totals[0]['مبلغ'], bought.totals[0]['مبلغ']], [650, 410, 65]);
  assert.deepEqual(bought.rows.map(row => [row['شناسه سند'], row['شماره فاکتور فروشنده']]), [['BUY-8-1', 'A-7'], ['BUY-8-2', 'A-7']]);
  const summary = new Map(sheets['خلاصه']);
  assert.equal(received.totals[0]['مبلغ'], summary.get('دریافت‌شده (بدون چک وصول‌نشده)') - summary.get('عودت وجه به مشتری'));
  assert.equal(spent.totals[0]['مبلغ'], summary.get('هزینه و پرداخت'));
  assert.equal(summary.has('مالیات بر ارزش افزوده فروش'), false);
  const cheques = table('چک‌ها');
  assert.deepEqual(cheques.rows.map(row => row['شناسه سند']), ['RCPT-2', 'EXP-4']);
  assert.deepEqual(cheques.totals.map(row => [row['شناسه سند'], row['مبلغ']]), [['جمع کل دریافتی', 300], ['جمع کل پرداختی', 60]]);
  assert.equal(table('فروش').totals.length, 0, 'an empty sheet has no total row');
});

test('settings, form, customer file, guide and assistant all know the new option', () => {
  assert.match(fn(app, '_renderInvoiceBrandingModal'), /id="invoice-vat-enabled"/);
  assert.match(fn(app, 'openInvoiceForm'), /id="invoice-tax-row" hidden/);
  assert.match(fn(app, 'refreshFamiliesAndOpenStudentModal'), /_taxIdFieldsHtml\('f', s\)/);
  const c = client(['_taxIdFieldsError']);
  assert.equal(c._taxIdFieldsError({ national_id: '', economic_code: '' }), '');
  assert.equal(c._taxIdFieldsError({ national_id: '0012345678' }), '');
  assert.match(c._taxIdFieldsError({ national_id: '123' }), /کد ملی/);
  assert.match(c._taxIdFieldsError({ economic_code: '12a' }), /کد اقتصادی/);
  assert.match(read('app-guide.js'), /id: 'invoice-tax'/);
  assert.match(require('../utils/aiGuideQuery').QUERY_PROMPT, /مالیات بر ارزش افزوده روی فاکتور/);
});
