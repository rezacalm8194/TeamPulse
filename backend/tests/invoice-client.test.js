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
    '_invoiceCoverage', 'openInvoiceReceipt'], {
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
  assert.deepEqual(plain(coverage), { settled: 55, pending: 45, uncovered: 50, excess: 0 });
  context.openInvoiceReceipt('a');
  assert.deepEqual(context.selected, [9, 1, 'USD']);
});

test('mobile invoice fields support localized grouped digits, filtered dropdowns and sticky total', () => {
  const context = setup(app, ['enDigits', '_invoiceInteger', 'filterInvoiceOptions'], { _invoicePickerOptions: new WeakMap() });
  assert.equal(context._invoiceInteger('۱٬۲٣٤'), 1234);
  assert.equal(context._invoiceInteger('١،٠٠٠'), 1000);
  assert.equal(context._invoiceInteger('1,234'), 1234);
  assert.ok(Number.isNaN(context._invoiceInteger('۱۲٫۵')));
  const select = {
    value: '', options: [{ value: '', textContent: '—' }, { value: '1', textContent: 'Apple' }, { value: '2', textContent: 'Pear' }],
    replaceChildren(...options) { this.options = options; },
  };
  const input = { value: 'pea', parentElement: { querySelector: () => select } };
  context.filterInvoiceOptions(input);
  assert.deepEqual(select.options.map(row => row.value), ['', '2']);
  input.value = '';
  context.filterInvoiceOptions(input);
  assert.equal(select.options.length, 3);
  assert.match(css, /\.invoice-line-values[\s\S]*?repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(functionText(app, 'openInvoiceForm'), /<details[\s\S]*?modal-actions'\)\.prepend\(total\)/);
});

test('finalization confirmation shows the customer and total and cancellation leaves the workspace unchanged', async () => {
  const field = {};
  const request = { id: 'draft-id', student_id: '9', currency: 'USD', initial_payment: 0,
    lines: [{ type_id: '1', quantity: 1, unit_price: 150, discount: 0 }] };
  const context = setup(app, ['saveInvoiceForm'], {
    _invoiceSubmitting: false, _invoiceEditingId: request.id, _moduleEnabled: () => true, _teamPerm: () => true,
    _readInvoiceForm: () => request, refreshInvoiceTotals: () => ({ total_amount: 150 }),
    _invoiceText: (_fa, en) => en, _moneyLabel: (amt, cur) => amt + ' ' + cur,
    _db: { students: [{ id: 9, name: 'Customer' }], invoices: [] },
    document: { getElementById: () => field, querySelectorAll: () => [] },
    tpConfirm: async message => { context.message = message; return false; },
    _save: () => assert.fail('cancelled finalization must not save'),
  });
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
      _metaLegacyTerms: value => value, _canAutoRefresh: opts => opts.allowTodoList,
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
