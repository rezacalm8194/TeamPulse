'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const app = read('app.js');
const finance = read('app-finance.js');
const css = read('app.css');

function functionText(source, name) {
  const match = source.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^}', 'm'));
  assert.ok(match, name);
  return match[0];
}

function setup(source, names, context) {
  vm.createContext(context);
  vm.runInContext(read('app-allocations.js'), context);
  vm.runInContext(names.map(name => functionText(source, name)).join('\n'), context);
  return context;
}

const plain = value => JSON.parse(JSON.stringify(value));

test('sales history filters the date and customer before counting one invoice in its month', () => {
  const context = setup(finance, ['_filterPurchasesHistoryView', '_groupPurchasesHistory', '_sortPurchasesHistoryFirst',
    '_purchasesMonthHeaderStats', '_purchaseMonthTomanAmount', '_buildIncomeMonthLayout'], {
    window: { _paymentsHistoryView: { studentId: '4', range: 'month' } },
    _paymentsHistoryRangeMatch: date => date.startsWith('1405/09'),
    _jalaliKey: date => Number(date.replaceAll('/', '')),
    _paymentHistoryMonthKey: date => ({ key: date.slice(0, 7) }),
    _isTomanCurrency: () => true,
  });
  const rows = [
    { id: 1, start_date: '1405/09/20', student_id: 4, total_amount: 70, invoice_id: 'a' },
    { id: 2, start_date: '1405/09/20', student_id: 4, total_amount: 30, invoice_id: 'a' },
    { id: 3, start_date: '1405/09/19', student_id: 4, total_amount: 60 },
    { id: 4, start_date: '1405/10/01', student_id: 4, total_amount: 500, invoice_id: 'b' },
    { id: 5, start_date: '1405/09/19', student_id: 5, total_amount: 900, invoice_id: 'c' },
  ];
  const filtered = context._filterPurchasesHistoryView(rows);
  const items = context._sortPurchasesHistoryFirst(context._groupPurchasesHistory(filtered));
  const month = context._buildIncomeMonthLayout(items, items, 'start_date', context._purchasesMonthHeaderStats)[0];
  assert.equal(items.length, 2);
  assert.equal(items[0].invoiceRows.length, 2);
  assert.equal(month.mk.key, '1405/09');
  assert.equal(month.stats.count, 2);
  assert.equal(month.stats.tomanSum, 160);
});

test('quote headings include Quote and receipt breakdown ignores returned cheques and other invoices', () => {
  const context = setup(app, ['_invoiceText', '_invoiceStatus', '_invoiceNumber', '_invoiceDocumentLabel',
    '_settledInvoiceShare', '_invoiceCoverage', 'openInvoiceReceipt'], {
    _getAppLanguage: () => 'en', _mainCurrency: () => 'USD', fmt: String, _teamPerm: () => true,
    openAddPayment: (...args) => { context.selected = args; },
    _db: { invoices: [{ id: 'a', status: 'final', student_id: 9, package_ids: [1, 2], currency: 'USD' }] },
  });
  assert.equal(context._invoiceDocumentLabel({ number: 7, status: 'quote' }), 'Quote 7');
  assert.equal(context._invoiceDocumentLabel({ number: 7, status: 'final' }), 'Invoice 7');
  const coverage = context._invoiceCoverage({ package_ids: [1, 2], currency: 'USD', total_amount: 150 }, [
    { package_id: 1, amount: 25 }, { package_id: 2, amount: 30, cheque: { status: 1, amount: 30 } },
    { package_id: 2, cheque: { status: 0, amount: 45 } }, { package_id: 2, cheque: { status: 2, amount: 80 } },
    { package_id: 3, amount: 900 }, { package_id: 2, currency: 'GBP', amount: 200 },
  ]);
  assert.deepEqual(plain(coverage), { settled: 55, pending: 45, returned: 0, uncovered: 50, excess: 0 });
  context.openInvoiceReceipt('a');
  assert.deepEqual(context.selected, [9, 1, 'USD', 0]);
});

test('mobile invoice fields support localized grouped digits, filtered dropdowns and sticky total', () => {
  const context = setup(app, ['enDigits', '_invoiceInteger'], {});
  assert.equal(context._invoiceInteger('۱٬۲٣٤'), 1234);
  assert.equal(context._invoiceInteger('١،٠٠٠'), 1000);
  assert.equal(context._invoiceInteger('1,234'), 1234);
  assert.ok(Number.isNaN(context._invoiceInteger('۱۲٫۵')));
  assert.match(functionText(app, '_invoiceLookup'), /role="combobox"[\s\S]*role="listbox"/);
  assert.match(css, /\.invoice-line-values[\s\S]*?repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(functionText(app, 'openInvoiceForm'), /<details[\s\S]*?modal-actions'\)\.prepend\(total, totalWords\)/);
});

test('finalization confirmation shows the customer and total and cancellation leaves the workspace unchanged', async () => {
  const field = {};
  const request = { id: 'draft-id', student_id: '9', currency: 'USD', initial_payment: 0,
    lines: [{ type_id: '1', quantity: 1, unit_price: 150, discount: 0 }] };
  const context = setup(app, ['invoiceQuantityThousandths', 'invoiceLineGross', 'saveInvoiceForm'], {
    _invoiceSubmitting: false, _invoiceEditingId: request.id, _moduleEnabled: () => true, _teamPerm: () => true,
    _readInvoiceForm: () => request, refreshInvoiceTotals: () => ({ total_amount: 150 }),
    _invoiceText: (_fa, en) => en, _moneyLabel: (amt, cur) => amt + ' ' + cur,
    _db: { students: [{ id: 9, name: 'Customer' }], invoices: [] },
    document: { getElementById: () => field, querySelectorAll: () => [] },
    tpConfirm: async message => { context.message = message; return false; },
    _save: () => assert.fail('cancelled finalization must not save'),
  });
  for (const [unit, quantity, price] of [['count', '۳', 50], ['kg', '۲٫۵', 60], ['kg', '2.333', 100]]) {
    context.message = '';
    request.lines = [{ type_id: '1', unit, quantity, unit_price: price, discount: 0 }];
    await context.saveInvoiceForm('final');
    assert.match(context.message, /Customer/, quantity);
  }
  await context.saveInvoiceForm('final');
  assert.match(context.message, /Customer.*150 USD/);
  assert.deepEqual(context._db.invoices, []);
});

test('invalid invoice values report at the relevant field', () => {
  const box = { scrollIntoView: () => calls.push('visible') };
  const details = {};
  const calls = [];
  const field = {
    closest: selector => selector === 'details' ? details : { after: node => assert.equal(node, box) },
    setAttribute: (name, value) => calls.push([name, value]),
    focus: () => calls.push('focused'),
  };
  const context = setup(app, ['_invoiceFormError'], { document: { getElementById: () => box } });
  context._invoiceFormError('Invalid discount', field);
  assert.equal(box.textContent, 'Invalid discount');
  assert.equal(details.open, true);
  assert.deepEqual(calls, [['aria-describedby', 'invoice-error'], ['aria-invalid', 'true'], 'focused', 'visible']);
});

test('first server hydration replaces job names and modules for both owner and staff before drawing the page', () => {
  for (const role of ['owner', 'staff']) {
    const calls = [];
    const context = setup(app, ['_applyHydratedWorkspaceMeta'], {
      META: { entitySingular: 'Old', modules: { invoices: false } },
      DEFAULT_META: { entitySingular: 'Default', appLanguage: 'fa' },
      _db: { meta: { jobId: 'shop', entitySingular: 'مشتری', sessionSingular: 'مراجعه', modules: { invoices: true } } },
      _metaLegacyTerms: value => value, _metaWithRealTitle: value => value, _canAutoRefresh: opts => opts.allowTodoList,
      applyMetaToUI: () => { calls.push('meta'); assert.equal(context.META.entitySingular, 'مشتری'); },
      _applyTeamAccessToNav: () => calls.push(role),
      updateAccountDisplay: () => calls.push('account'),
      renderPage: () => calls.push('page'),
    });
    context._applyHydratedWorkspaceMeta();
    assert.equal(context.META.modules.invoices, true);
    assert.deepEqual(calls, ['meta', role, 'account', 'page']);
  }
  assert.match(app, /if \(loadedFromServer\) _applyHydratedWorkspaceMeta\(\)/);
});

test('quick due dates use the invoice date through leap days, month ends and Esfand', () => {
  const context = setup(app, ['enDigits','parseJalali','div','mod','gregorianToJalali','jalaliToGregorian',
    'g2dCount','jMonthLength','_addDays','isoToJalaliStr','jalaliStrToISO','_invoiceDueFromDate'], {
    formatJalali: (year, month, day) => [year, month, day].map(x => String(x).padStart(2, '0')).join('/'),
  });
  assert.equal(context._invoiceDueFromDate('1403/12/25', 7), '1404/01/02');
  assert.equal(context._invoiceDueFromDate('1404/12/30', 7), '');
  assert.equal(context._invoiceDueFromDate('1405/06/29', 7), '1405/07/05');
  const feb = context.isoToJalaliStr('2024-02-28');
  assert.equal(context.jalaliStrToISO(context._invoiceDueFromDate(feb, 7)), '2024-03-06');
  const form = functionText(app, 'openInvoiceForm');
  assert.match(form, /initDatePickers\(\);[\s\S]*?_bindInvoiceDates\(\)/);
  assert.match(form, /\[0, 7, 30, 60, 90\]/);
});

test('editing due manually cancels the date offset while editing the sale date recalculates it', () => {
  const values = { 'invoice-date': 'sale', 'invoice-due': '' };
  const handlers = {};
  const ctx = setup(app, ['_bindInvoiceDates','setInvoiceDue'], {
    _invoiceDueOffset: null, _invoiceWritingDue: false,
    document: { querySelector: () => ({ addEventListener: (event, fn) => { handlers[event] = fn; } }) },
    _invoiceDueFromDate: (date, offset) => date + '+' + offset,
    readCalendarDateField: key => values[key],
    writeCalendarDateField: (key, value) => { values[key] = value; handlers.input({ target: { id: key, getAttribute: () => null } }); },
  });
  ctx._bindInvoiceDates();
  ctx.setInvoiceDue(7);
  values['invoice-date'] = 'edited';
  handlers.change({ target: { id: 'invoice-date', getAttribute: () => null } });
  assert.equal(values['invoice-due'], 'edited+7');
  values['invoice-due'] = 'manual';
  handlers.input({ target: { id: 'invoice-due', getAttribute: () => null } });
  handlers.input({ target: { id: 'invoice-date', getAttribute: () => null } });
  assert.equal(values['invoice-due'], 'manual');
});

test('client gross agrees with server thousandths and old package quantity rounding is preserved', () => {
  const context = setup(app, ['invoiceQuantityThousandths','invoiceLineGross','_packageQuantity'], {});
  const { calculateInvoice } = require('../utils/invoices');
  for (const quantity of ['۲٫۵', '٢.٠٠٥', '1.999']) {
    assert.equal(context.invoiceLineGross(quantity, 101, 'custom'),
      calculateInvoice([{ type_id: 1, quantity, unit: 'custom', unit_price: 101 }]).total_amount);
  }
  assert.ok(Number.isNaN(context.invoiceLineGross('۲٫۵', 101, 'count')));
  assert.equal(context._packageQuantity({ invoice_id: 'invoice', quantity: 2.5 }), 2.5);
  assert.equal(context._packageQuantity({ quantity: 2.5 }), 2.5);
});

test('public print, text and share HTML omit internal fields and support 1, 20 and 100 lines', () => {
  const context = setup(app, ['_invoiceText','_invoiceStatus','_invoiceNumber','_invoiceDocumentLabel',
    'invoiceQuantityThousandths','invoiceLineGross','_invoiceQuantityLabel','_invoicePublicView','_invoiceDocumentHtml','_invoicePublicText'], {
    _getAppLanguage: () => 'en', fmt: String, _invoiceDisplayDate: String, _moneyLabel: (value, currency) => value + ' ' + currency,
    escapeHtml: value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]),
  });
  const invoice = { id: 'secret-id', internal_note: 'secret-note', created_by: 'secret-user', description: '<Public note>',
    status: 'quote', number: 5, currency: 'EUR', branding: { name: 'Store', card: '1234567890123456', iban: 'IR123', show_iban: true } };
  for (const [paper, count] of [['A4', 1], ['A5', 20], ['80', 100]]) {
    invoice.lines = Array.from({ length: count }, () => ({ name: 'Cable', quantity: 2.5, unit_label: 'm', unit_price: 10, gross: 25, discount: 0, net: 24 }));
    const view = context._invoicePublicView(invoice, { settled: 0 });
    const text = context._invoicePublicText(view);
    const html = context._invoiceDocumentHtml(view, paper);
    for (const output of [JSON.stringify(view), text, html]) assert.doesNotMatch(output, /secret-|1234567890123456/);
    assert.match(html, /Quote 5/);
    assert.match(html, /&lt;Public note&gt;/);
    assert.match(html, /Net \(EUR\)/);
    assert.doesNotMatch(html, /Line discount/);
    assert.match(text, /- Cable: 2\.5 m × 10 = 25 EUR/);
    assert.match(html, /IBAN: <bdi dir="ltr">IR123/);
    assert.match(html, /2\.5 m/);
    assert.match(html, /<thead>[\s\S]*?class="closing"/);
    assert.equal((html.match(/<td class="name">Cable<\/td>/g) || []).length, count);
    assert.equal(html.includes('@page{size:' + (paper === '80' ? '80mm' : paper)), true);
  }
  assert.equal(context._invoicePublicView({ ...invoice, status: 'draft' }, {}), null);
  const voided = context._invoicePublicView({ ...invoice, status: 'void' }, {});
  assert.match(context._invoiceDocumentHtml(voided, 'A4'), /class="void">VOID/);
  assert.match(functionText(app, 'createInvoiceShare'), /\/api\/share[\s\S]*revocable: true/);
  assert.match(read('backend/routes/share.js'), /DELETE FROM share_pages WHERE token=\? AND created_by=\?/);
});

test('invoice quick creation reuses catalog permissions without replacing the open form', () => {
  const quick = functionText(app, 'quickInvoiceCatalog');
  const line = functionText(app, 'addInvoiceLine');
  assert.match(quick, /_teamPerm\('students'\)[\s\S]*_teamAccessSession/);
  assert.match(quick, /students\.add[\s\S]*packageTypes\.add/);
  assert.doesNotMatch(quick, /openModal|closeModal/);
  assert.match(line, /event.key === 'Enter'[\s\S]*addInvoiceLine\(\)/);
  assert.match(functionText(app, 'selectInvoiceLookup'), /tpConfirm[\s\S]*1000n/);
  assert.match(css, /repeat\(3, minmax\(0, 1fr\)\)/);
});

test('quantity accepts slash and Persian decimals but never turns a misplaced comma into another number', () => {
  const context = setup(app, ['faDigits', 'invoiceQuantityThousandths', '_invoiceQuantityLabel', '_invoiceQuantityInput'], {
    _getAppLanguage: () => 'fa', _invoiceText: text => text, escapeHtml: String });
  const server = require('../utils/invoices').calculateInvoice;
  for (const [input, expected] of [['۲/۵', 2500n], ['2.5', 2500n], ['۲٫۵', 2500n], ['1,500', 1500000n], ['۱٬۵۰۰٫۲۵', 1500250n],
    ['1,5', null], ['1,50,000', null], ['1 5', null], ['1/2/3', null], ['0', null]]) {
    assert.equal(context.invoiceQuantityThousandths(input), expected, input);
    const run = () => server([{ type_id: 1, quantity: input, unit: 'kg', unit_price: 1000 }]).total_amount;
    if (expected === null) assert.throws(run, /invalid_invoice_quantity/, input);
    else assert.equal(run(), Number(expected), input);
  }
  for (const quantity of ['۲.۵', 2.5]) assert.equal(context._invoiceQuantityLabel({ quantity, unit: 'kg' }), '۲٫۵ کیلو');
  assert.equal(context._invoiceQuantityInput(1500.25), '۱,۵۰۰٫۲۵');
  assert.equal(context.invoiceQuantityThousandths(context._invoiceQuantityInput(1500.25)), 1500250n);
});

test('lookup matches partial names, phones and letter or digit variants without merging same-name customers', () => {
  const context = setup(app, ['_invoiceSearchKey', '_invoiceLookupRows', '_invoiceLookupMatches'], {
    fmt: String, _isClientStudent: () => true,
    _db: { students: [{ id: 1, name: 'خریدار نمونه 5', phone: '+989121112233' }, { id: 2, name: 'علي', lname: 'کریمی' },
      { id: 3, name: 'علی', lname: 'كریمی' }, { id: 4, name: 'بایگانی', archived: true }], package_types: [{ id: 7, label: 'پیچ‌گوشتی' }] } });
  const ids = (kind, query) => plain(context._invoiceLookupMatches(kind, query)).map(row => row.id);
  assert.deepEqual(ids('customer', 'نمونه ۵'), ['1']);
  assert.deepEqual(ids('customer', '۹۱۲۱۱'), ['1']);
  assert.deepEqual(ids('customer', 'علی كريمی'), ['2', '3']);
  assert.deepEqual(ids('customer', 'بایگانی'), []);
  assert.deepEqual(ids('product', 'پیچ گوشتی'), ['7']);
  const labels = plain(context._invoiceLookupRows('customer')).filter(row => row.id !== '1').map(row => row.label);
  assert.equal(new Set(labels).size, 2);
  assert.match(labels[0], /\(2\)$/);
});

test('the preview frame is created outside sanitized modal markup and stays sandboxed', () => {
  const source = functionText(app, 'openInvoiceExport');
  assert.doesNotMatch(source, /<iframe/);
  assert.match(source, /createElement\('iframe'\)[\s\S]*setAttribute\('sandbox', ''\)[\s\S]*refreshInvoiceExport\(\)/);
});

test('invoice list derives payment state from receipts and sorts newest first', () => {
  const context = setup(app, ['enDigits', 'parseJalali', 'jalaliKey', '_settledInvoiceShare', '_invoiceCoverage'], { _mainCurrency: () => 'تومان' });
  vm.runInContext(functionText(finance, '_invoiceListRows'), context);
  const final = (id, extra = {}) => ({ id, status: 'final', date_jalali: '1405/09/10', due_date_jalali: '1405/10/10',
    currency: 'تومان', total_amount: 100, package_ids: [id], ...extra });
  const rows = plain(context._invoiceListRows([
    final('unpaid', { date_jalali: '1405/09/20' }), final('partial'), final('settled', { due_date_jalali: '1405/09/01' }),
    final('overdue', { due_date_jalali: '1405/09/23' }), final('today', { due_date_jalali: '1405/09/24' }),
    final('cheque', { due_date_jalali: '1405/09/01' }), final('returned', { due_date_jalali: '' }),
    { id: 'quote', status: 'quote', total_amount: 5 }, { id: 'done', status: 'quote', converted_invoice_id: 'x' },
    { id: 'draft', status: 'draft' }, { id: 'void', status: 'void', total_amount: 9 }, { id: "bad'id", status: 'draft' },
  ], [
    { package_id: 'partial', amount: 40 }, { package_id: 'settled', amount: 100 }, { package_id: 'overdue', amount: 30 },
    { package_id: 'cheque', amount: 0, cheque: { status: 0, amount: 100 } }, { package_id: 'returned', amount: 0, cheque: { status: 2, amount: 100 } },
    { package_id: null, amount: 999 }, { package_id: 'unpaid', amount: 50, currency: 'USD' },
  ], 14050924));
  assert.equal(rows[0].invoice.id, 'unpaid');
  assert.deepEqual(Object.fromEntries(rows.map(row => [row.invoice.id, [row.state, row.remaining]])), {
    unpaid: ['unpaid', 100], partial: ['partial', 60], settled: ['settled', 0], overdue: ['overdue', 70], today: ['unpaid', 100],
    cheque: ['cheque', 100], returned: ['unpaid', 100], quote: ['quote', 0], done: ['converted', 0], draft: ['draft', 0], void: ['void', 0],
  });
});

test('invoices live under sales, so the account bar keeps four tabs and the module stays optional', () => {
  assert.equal((functionText(finance, 'accountCustomerTabsHtml').match(/role="tab"/g) || []).length, 4);
  const context = setup(finance, ['_currentSalesView'], { window: {}, localStorage: { getItem: () => null }, _moduleEnabled: () => false });
  assert.equal(context._currentSalesView(), 'sales');
  context._moduleEnabled = () => true;
  assert.equal(context._currentSalesView(), 'sales', 'single sales come first');
  context.window._salesView = 'invoices';
  assert.equal(context._currentSalesView(), 'invoices');
});

test('both sales views share one total that adds single sales and invoices for the chosen dates', () => {
  const context = setup(finance, ['salesTotalHtml'], {
    _paymentsHistoryRangeMatch: (date, range) => range === 'all' || date.startsWith('1405/09'), _salesRanges: () => [['this_month', 'This month']],
    _moneyCurrency: value => value || 'TMN', _moneyLabel: (value, currency) => value + ' ' + currency, fmt: String, _invoiceText: (_fa, en) => en });
  const rows = [{ start_date: '1405/09/01', total_amount: 100 }, { start_date: '1405/09/02', total_amount: 50, invoice_id: 'a' },
    { start_date: '1405/08/02', total_amount: 7, invoice_id: 'b' }, { start_date: '1405/09/02', total_amount: 3, currency: 'USD' }];
  assert.equal(context.salesTotalHtml(rows, 'this_month'),
    '<span>Sales This month: Single sales 100 + Invoices 50 = <strong>150 TMN</strong> · <strong>3 USD</strong></span>');
  assert.match(context.salesTotalHtml(rows), /100 \+ Invoices 57 = <strong>157 TMN/);
  assert.equal(context.salesTotalHtml([]), '');
  assert.match(functionText(finance, 'renderPayments'), /if \(split\) packages = packages\.filter\(p => !p\.invoice_id\)/);
});

test('receipt sums keep cleared money apart from pending and bounced cheques', () => {
  const context = setup(finance, ['_receiptState', '_receiptStateLabel', 'receiptSumsHtml'], {
    _invoiceText: (_fa, en) => en, _moneyCurrency: value => value || 'TMN', _moneyLabel: (value, currency) => value + ' ' + currency });
  const cheque = (status, extra) => ({ amount: status === 1 ? 75 : 0, cheque: { status, amount: 75, ...extra } });
  const rows = [{ amount: 100 }, cheque(0), cheque(0, { handed_off: true }), cheque(1), cheque(2), cheque(3), { amount: 5, currency: 'USD' }];
  assert.deepEqual(rows.map(context._receiptState), ['settled', 'pending', 'pending', 'settled', 'bounced', 'returned', 'settled']);
  const text = context.receiptSumsHtml(rows).replace(/<[^>]+>/g, '|');
  assert.match(text, /Received \|175 TMN \+ 5 USD\|/);
  assert.match(text, /Pending cheques \|150 TMN\|/);
  assert.match(text, /Bounced \|75 TMN\|/);
  assert.doesNotMatch(text, /Returned/);
});

test('reminder balances follow the invoice or its own sale and leave renewals and repeats alone', () => {
  const context = setup(app, ['enDigits', 'parseJalali', 'jalaliKey'], { _moneyCurrency: value => value || 'TMN' });
  vm.runInContext(functionText(finance, 'reminderBalances'), context);
  const sales = [{ id: 1, total_amount: 300, payment_due_date: '1405/10/10' },
    { id: 2, invoice_id: 'inv', total_amount: 400 }, { id: 3, invoice_id: 'inv', total_amount: 250 },
    { id: 4, total_amount: 100, payment_due_date: '1405/10/10', repeat_months: 1 }];
  const payments = [{ package_id: 1, amount: 100 }, { package_id: 1, amount: 0, cheque: { status: 0, amount: 50 } },
    { package_id: 1, amount: 0, cheque: { status: 2, amount: 90 } }, { package_id: 2, amount: 150 }, { package_id: 4, amount: 100 },
    { package_id: 1, amount: 5, currency: 'USD' }, { package_id: null, amount: 999 }];
  const balances = context.reminderBalances([
    { id: 'sale', package_id: 1, amount: 300, due_date_jalali: '1405/10/10' },
    { id: 'renewal', package_id: 1, amount: 320, due_date_jalali: '1406/10/10' },
    { id: 'invoice', invoice_id: 'inv', amount: 650, due_date_jalali: '1405/11/29' },
    { id: 'repeat', package_id: 4, amount: 100, due_date_jalali: '1405/10/10', repeat_months: 1 },
    { id: 'plain', amount: 70, due_date_jalali: '1405/10/11' },
  ], sales, payments);
  const get = id => { const { remaining, pending } = balances.get(id); return [remaining, pending]; };
  assert.deepEqual(['sale', 'renewal', 'invoice', 'repeat', 'plain'].map(get), [[200, 50], [320, 0], [500, 0], [100, 0], [70, 0]]);
});

test('the sales header works without the invoice module and only then drops the view switch', () => {
  for (const enabled of [false, true]) {
    const context = setup(finance, ['salesHeaderHtml'], { _invoiceText: (_fa, en) => en, _moduleEnabled: () => enabled, _teamPerm: () => true,
      financeListHeaderHtml: options => options });
    const header = context.salesHeaderHtml('sales');
    assert.match(header.tools, /openSaleReturns\(\)/);
    assert.doesNotMatch(context.salesHeaderHtml('invoices').tools, /openSaleReturns/);
    assert.equal(/role="tablist"/.test(header.lead), enabled);
    // Recording buttons sit beside the tabs, so the list header does not repeat them.
    assert.equal(header.add, undefined);
  }
});

test('split receipts settle only the matching invoices and preserve the customer ledger total', () => {
  const invoices = [
    { id: 'one', student_id: 1, currency: 'USD', total_amount: 40, package_ids: [1, 2], status: 'final' },
    { id: 'two', student_id: 1, currency: 'USD', total_amount: 25, package_ids: [3], status: 'final' },
  ];
  const context = setup(app, ['_settledInvoiceShare', '_invoiceCoverage', '_invoiceReminderBalance'], {
    _mainCurrency: () => 'USD', _db: { payments: [] },
  });
  const shares = [{ invoice_id: 'one', amount: 30 }, { invoice_id: 'two', amount: 15 }];
  const general = { id: 1, student_id: 1, currency: 'USD', package_id: null, amount: 50 };
  const split = { ...general, allocations: shares };
  assert.deepEqual(plain(context.paymentAllocationParts(split)), { shares, unallocated: 5 });
  context._db.payments = [split];
  assert.deepEqual(invoices.map(invoice => context._invoiceCoverage(invoice).uncovered), [10, 10]);
  assert.equal(context._invoiceCoverage({ ...invoices[0], currency: 'EUR' }).uncovered, 40);
  assert.equal(context._invoiceCoverage({ ...invoices[0], student_id: 2 }).uncovered, 40);
  assert.equal(context._invoiceReminderBalance({ invoice_id: 'one', student_id: 1, currency: 'USD', amount: 40 }, []), 10);

  for (const status of [0, 1, 2]) {
    const cheque = { ...split, amount: status === 1 ? 50 : 0, cheque: { status, amount: 50 } };
    context._db.payments = [cheque];
    const [one, two] = invoices.map(invoice => context._invoiceCoverage(invoice));
    assert.deepEqual([one.settled, two.settled], status === 1 ? [30, 15] : [0, 0]);
    assert.deepEqual([one.pending, two.pending], status === 0 ? [30, 15] : [0, 0]);
    assert.equal(context._invoiceReminderBalance({ invoice_id: 'one', student_id: 1, currency: 'USD', amount: 40 }, []),
      status === 1 ? 10 : 40);
  }
  assert.equal(context._invoiceCoverage(invoices[0], [general]).uncovered, 40);
  assert.equal(context._invoiceCoverage(invoices[1], [{ ...split, package_id: 2 }]).uncovered, 25);
  assert.equal(context._invoiceCoverage(invoices[0], [{ ...split, package_id: 2 }]).settled, 50);

  const edited = { ...split, amount: 35 };
  assert.deepEqual(plain(context.paymentAllocationParts(edited)), {
    shares: [{ invoice_id: 'one', amount: 30 }, { invoice_id: 'two', amount: 5 }], unallocated: 0,
  });
  context._db.payments = [];
  assert.equal(context._invoiceCoverage(invoices[0]).uncovered, 40);
  context._db.payments.push(structuredClone(edited));
  assert.equal(context._invoiceCoverage(invoices[1]).uncovered, 20);

  const ledger = setup(app, ['_studentListSummary'], {
    _studentListSummaryCache: null,
    _resolvePackageType: () => null,
    _packageTypeDisplayFields: () => ({}),
    _packageQuantity: () => 1,
    _moneyCurrency: () => 'USD',
    _isTomanCurrency: () => true,
    _isPackageChargeable: () => true,
    _fxBooksFrom: () => [],
    _rowsForStudent: key => key === 'payments' ? [general] : [{ total_amount: 65 }],
  });
  const before = ledger._studentListSummary({ id: 1 });
  ledger._rowsForStudent = key => key === 'payments' ? [split] : [{ total_amount: 65 }];
  ledger._studentListSummaryCache = null;
  const after = ledger._studentListSummary({ id: 1 });
  assert.equal(after.balance, 15);
  assert.equal(after.totalPaid, 50);
  assert.deepEqual(plain(after), plain(before));
});

test('split receipt history stays hidden when the invoice module is off', () => {
  const context = setup(finance, ['_paymentHistoryPackageCell'], {
    _moduleEnabled: () => false, escapeHtml: String,
  });
  const payment = { amount: 50, allocations: [{ invoice_id: 'one', amount: 30 }] };
  assert.equal(context._paymentHistoryPackageCell(payment), context._paymentHistoryPackageCell({ amount: 50 }));
});

test('undo restores the edited receipt and its allocations through the actual undo path', async () => {
  const allocations = [{ invoice_id: 'one', amount: 25 }, { invoice_id: 'two', amount: 10 }];
  const receipt = { id: 8, package_id: null, student_id: 1, amount: 40, allocations };
  let undo;
  const context = setup(app, ['_tpIdsOf', '_tpRecomputeSyncHold', '_tpUndoableDelete'], {
    _db: { payments: [receipt] },
    window: { _tpActiveUndos: [] },
    _TP_UNDO_MS: 6000,
    _tpShowUndoToast: (_label, action) => { undo = action; },
    _save() {},
    setTimeout() {},
    showToast() {},
  });
  await context._tpUndoableDelete({
    collections: ['payments'],
    run: () => { context._db.payments = []; },
    refresh() {},
  });
  assert.equal(context._db.payments.length, 0);
  await undo();
  assert.deepEqual(plain(context._db.payments), [receipt]);
});

test('reconciliation closes only fully settled invoices and spends only the unallocated credit elsewhere', () => {
  const receipt = { student_id: 1, package_id: null, currency: 'TMN', amount: 50,
    allocations: [{ invoice_id: 'one', amount: 30 }, { invoice_id: 'two', amount: 15 }] };
  const reminders = [
    { id: 1, invoice_id: 'one', student_id: 1, currency: 'TMN', amount: 30 },
    { id: 2, invoice_id: 'two', student_id: 1, currency: 'TMN', amount: 16 },
    { id: 3, student_id: 1, currency: 'TMN', amount: 10 },
    { id: 4, student_id: 1, currency: 'TMN', amount: 5 },
  ];
  const context = setup(app, ['_settledInvoiceShare', '_invoiceReminderBalance', '_reconcileStudentPaymentReminders'], {
    _db: { students: [{ id: 1 }], packages: [], reminders, payments: [receipt] },
    _mainCurrency: () => 'TMN',
    _moneyCurrency: value => value || 'TMN',
    _isTomanCurrency: () => true,
    _studentSummary: () => ({ balance: 0 }),
    _consumePaymentReminder: row => { row.done = true; return true; },
    _todayJalali: () => [1405, 9, 20],
    _formatJalali: () => '1405/09/20',
    _jalaliKey: () => 14050920,
    _reminderDueKey: () => 14050919,
    _isPaymentReminder: () => true,
  });
  assert.equal(context._reconcileStudentPaymentReminders(1, receipt), true);
  assert.deepEqual(reminders.map(row => !!row.done), [true, false, false, true]);
});

test('a settled customer with a split receipt still has leftover one-time reminders closed', () => {
  const reminders = [{ id: 1, student_id: 1, currency: 'TMN', amount: 10 }];
  const context = setup(app, ['_settledInvoiceShare', '_invoiceReminderBalance', '_reconcileStudentPaymentReminders'], {
    _db: { students: [{ id: 1 }], packages: [], reminders, payments: [{ student_id: 1, package_id: null,
      currency: 'TMN', amount: 30, allocations: [{ invoice_id: 'one', amount: 30 }] }] },
    _mainCurrency: () => 'TMN', _moneyCurrency: value => value || 'TMN', _isTomanCurrency: () => true,
    // The summary already counts the invoice as debt, so its receipts must not be added back.
    _studentSummary: () => ({ balance: 0 }),
    _consumePaymentReminder: row => { row.done = true; return true; },
    _todayJalali: () => [1405, 9, 20], _formatJalali: () => '1405/09/20',
    _jalaliKey: () => 14050920, _reminderDueKey: () => 14050919, _isPaymentReminder: () => true,
  });
  assert.equal(context._reconcileStudentPaymentReminders(1), true);
  assert.equal(reminders[0].done, true);
});

test('editing a split receipt keeps the split when the form could not show it', async () => {
  const allocations = [{ invoice_id: 'one', amount: 30 }];
  const save = async (shown, pkg) => {
    let update;
    const fields = { 'ep-amount': { value: '50' }, 'ep-date': { value: '1405/09/25' }, 'ep-pkg': { value: pkg },
      ...(shown ? { 'ep-allocation': {} } : {}) };
    const context = setup(finance, ['savePaymentEdit'], {
      document: { getElementById: id => fields[id] || null },
      window: { api: { payments: {
        getAll: async () => [{ id: 1, student_id: 8, package_id: null, amount: 50, allocations }],
        update: async row => { update = row; },
      }, students: { getAll: async () => [] } } },
      _receiptAmountNumber: Number, _readReceiptAllocations: () => null, _moduleEnabled: () => true,
      _syncToServer: async () => {}, closeModal() {}, showToast() {}, renderPayments: async () => {}, currentPage: 'payments',
    });
    await context.savePaymentEdit(1);
    return update.allocations && plain(update.allocations);
  };
  assert.equal(await save(false, '__general__'), undefined);
  assert.deepEqual(await save(true, '__general__'), []);
  assert.deepEqual(await save(false, '4'), []);
});

test('customer session debt applies split credit to the selected invoice lines first', () => {
  const sessions = read('app-sessions.js');
  const context = setup(sessions, ['_sessDebtBreakdown'], {
    _isTomanCurrency: () => true,
    _jalaliKey: () => 0,
    _rowsForStudent: () => [{
      student_id: 1, amount: 50, package_id: null,
      allocations: [{ invoice_id: 'one', amount: 30 }, { invoice_id: 'two', amount: 15 }],
    }],
  });
  const result = context._sessDebtBreakdown({ id: 1 }, { packages: [
    { id: 1, type_label: 'Ordinary', due_total: 20 },
    { id: 2, invoice_id: 'one', type_label: 'One', due_total: 10 },
    { id: 3, invoice_id: 'one', type_label: 'One', due_total: 25 },
    { id: 4, invoice_id: 'two', type_label: 'Two', due_total: 20 },
  ] });
  assert.deepEqual(plain(result.items), [
    { label: 'Ordinary', amount: 15 }, { label: 'One', amount: 5 }, { label: 'Two', amount: 5 },
  ]);
});
