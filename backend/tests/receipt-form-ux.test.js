const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const app = read('app.js');
const finance = read('app-finance.js');
const fn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  const rest = source.slice(start);
  const line = rest.slice(0, rest.indexOf('\n'));
  return line.endsWith('}') ? line : rest.slice(0, rest.indexOf('\n}') + 2);
};
const load = (ctx, source, names) => vm.runInContext(names.map(name => fn(source, name)).join('\n'), ctx);

function dom(ids) {
  const els = Object.fromEntries(ids.map(id => [id, { id, value: '', hidden: false, innerHTML: '', textContent: '', focused: 0, focus() { this.focused++; } }]));
  return { els, document: { getElementById: id => els[id] || null } };
}

const people = [
  { id: 7, name: 'سارا', lname: 'نمونه', phone: '0912000' },
  { id: 8, name: 'علی', lname: '<b>', phone: '' },
  { id: 9, name: 'قدیمی', lname: 'نمونه', phone: '', archived: true },
];

function picker(rows = people) {
  const { els, document } = dom(['gp-student', 'gp-student-search', 'gp-student-clear', 'gp-student-results', 'gp-pkg-info']);
  const ctx = vm.createContext({
    document, refreshed: [], toasts: [], _entityWord: () => 'شاگرد',
    escapeHtml: s => String(s).replace(/</g, '&lt;'), _tpSearchNormalize: s => String(s || '').toLowerCase(),
    _studentsForFinance: () => rows, _resolveStudentFinanceSummary: id => rows.find(r => r.id === Number(id)) || null,
    _refreshReceiptSales() {},
    updateGeneralPaymentPkgs: () => ctx.refreshed.push(els['gp-student'].value),
    showToast: (...args) => ctx.toasts.push(args),
  });
  load(ctx, finance, ['financeCustomerSearchMatch', '_gpRenderStudentResults', '_gpSetStudent', '_gpSelectStudent', '_gpOnStudentSearchInput', '_gpClearStudent', 'saveGeneralPayment']);
  return { ctx, els };
}

test('receipt form keeps #gp-student as a hidden field and preselects only a prefilled party', () => {
  const modal = fn(finance, 'openGeneralPaymentModal');
  assert.match(modal, /<input type="hidden" id="gp-student" value="">/);
  assert.doesNotMatch(modal, /<select[^>]*id="gp-student"/);
  assert.match(modal, /_gpSetStudent\(prefill\?\.party_name \? chequePrefillParty\(financeStudents, prefill\.party_name\) : null\)/);
});

test('picker searches, selects, drops the choice when the name changes, and clears', () => {
  const { ctx, els } = picker();
  ctx._gpSetStudent(null);
  assert.equal(els['gp-student'].value, '');
  assert.equal(els['gp-pkg-info'].hidden, true);

  ctx._gpOnStudentSearchInput('سارا');
  assert.match(els['gp-student-results'].innerHTML, /_gpSelectStudent\(7\)/);
  assert.doesNotMatch(els['gp-student-results'].innerHTML, /_gpSelectStudent\(8\)/);
  assert.equal(els['gp-student'].value, '', 'a single match is not chosen by itself');

  ctx._gpSelectStudent(7);
  assert.equal(els['gp-student'].value, '7');
  assert.equal(els['gp-student-search'].value, 'سارا نمونه');
  assert.equal(els['gp-student-results'].hidden, true);
  assert.equal(els['gp-student-clear'].hidden, false);
  assert.equal(els['gp-pkg-info'].hidden, false);
  assert.equal(ctx.refreshed.at(-1), '7');

  ctx._gpOnStudentSearchInput('سارا نمون');
  assert.equal(els['gp-student'].value, '');
  assert.equal(ctx.refreshed.at(-1), '');

  ctx._gpSelectStudent(7);
  ctx._gpClearStudent();
  assert.equal(els['gp-student'].value, '');
  assert.equal(els['gp-student-search'].value, '');
  assert.equal(els['gp-student-search'].focused, 1);
});

test('results escape names, mark archived customers and say when the list is cut', () => {
  const { ctx, els } = picker();
  ctx._gpRenderStudentResults('');
  assert.match(els['gp-student-results'].innerHTML, /&lt;b>/);
  assert.match(els['gp-student-results'].innerHTML, /بایگانی‌شده/);
  ctx._gpRenderStudentResults('ناموجود');
  assert.match(els['gp-student-results'].innerHTML, /شاگرد پیدا نشد/);
  const many = picker(Array.from({ length: 40 }, (_, i) => ({ id: i + 1, name: 'م' + i })));
  many.ctx._gpRenderStudentResults('');
  assert.equal(many.els['gp-student-results'].innerHTML.match(/np-stu-opt/g).length, 15);
  assert.match(many.els['gp-student-results'].innerHTML, /برای دیدن بقیه/);
});

test('saving without a customer explains the problem and focuses the search box', async () => {
  const { ctx, els } = picker();
  await ctx.saveGeneralPayment();
  assert.equal(ctx.toasts[0][0], 'ابتدا شاگرد را انتخاب کنید');
  assert.equal(els['gp-student-search'].focused, 1);
});

test('labels follow the receipt method and the account hint only shows for a pending cheque', () => {
  const { els, document } = dom(['gp-cheque-mode', 'gp-cheque-status', 'gp-amount-label', 'gp-date-label', 'gp-account-cheque-hint']);
  const ctx = vm.createContext({ document });
  load(ctx, app, ['_syncReceiptChequeLabels', 'toggleChequeFields']);
  const state = (mode, status) => {
    els['gp-cheque-mode'].value = mode;
    els['gp-cheque-status'].value = status;
    ctx.toggleChequeFields('gp');
    return [els['gp-amount-label'].textContent, els['gp-date-label'].textContent, !els['gp-account-cheque-hint'].hidden];
  };
  assert.deepEqual(state('cheque', '0'), ['مبلغ روی چک *', 'تاریخ دریافت چک (شمسی) *', true]);
  assert.deepEqual(state('cheque', '1'), ['مبلغ روی چک *', 'تاریخ دریافت چک (شمسی) *', false]);
  assert.deepEqual(state('other', '0'), ['مبلغ دریافتی الان *', 'تاریخ (شمسی) *', false]);
});

test('Sayad counter reads Persian, Arabic and Latin digits and flags wrong input', () => {
  const ctx = vm.createContext({});
  load(ctx, app, ['enDigits', 'fa', '_sayadCounter']);
  const at = value => { const s = ctx._sayadCounter(value); return [s.cls, s.text]; };
  assert.deepEqual(at(''), ['', '۰ / ۱۶ رقم']);
  assert.deepEqual(at('۱۲٣4'), ['', '۴ / ۱۶ رقم']);
  assert.deepEqual(at('۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶'), ['is-ok', '✓ ۱۶ رقم کامل']);
  assert.deepEqual(at('12345678901234567'), ['is-warn', '⚠️ ۱۷ / ۱۶ رقم — ۱ رقم اضافه']);
  assert.equal(at('1234-5678-9012-3456')[0], 'is-bad');
  assert.equal(at('12a')[0], 'is-bad');
});

test('cheque section has no primary button, so the form keeps a single main action', () => {
  const html = fn(app, 'chequeFieldsHtml');
  assert.doesNotMatch(html, /btn-primary/);
  assert.match(html, /updateSayadCounter\(this\)/);
  assert.match(fn(app, 'readChequeFields'), /\^\\d\{16\}\$/);
});

// فرم واقعی باز می‌شود؛ هر id در HTML یک عنصر ساده می‌شود و رویداد change واقعاً اجرا می‌شود.
function openForm() {
  const els = {};
  const ctx = vm.createContext({ _canRefundMoney: () => true,
    document: { getElementById: id => els[id] || null, querySelectorAll: () => [] },
    openModal: (_, html) => {
      for (const [, tag, attrs] of html.matchAll(/<(\w+)([^>]*\sid="[^"]+"[^>]*)>/g)) {
        const id = /\sid="([^"]+)"/.exec(attrs)[1];
        const listeners = [];
        const inline = /\sonchange="([^"]+)"/.exec(attrs)?.[1];
        const el = els[id] = { id, hidden: /\shidden\b/.test(attrs), value: /\svalue="([^"]*)"/.exec(attrs)?.[1] || '', dataset: {},
          querySelectorAll: () => [], focus() {},
          addEventListener: (type, run) => { if (type === 'change') listeners.push(run); },
          change(value) {
            this.value = value;
            if (inline) vm.runInContext(inline, ctx);
            listeners.forEach(run => run());
          } };
        if (/\sdata-user-picked="1"/.test(attrs)) el.dataset.userPicked = '1';
        const rest = html.slice(html.indexOf(`id="${id}"`));
        if (tag === 'label') el.textContent = /^[^>]*>([^<]*)</.exec(rest)[1];
        if (tag === 'select') {
          const options = [...rest.slice(0, rest.indexOf('</select>')).matchAll(/<option value="([^"]*)"([^>]*)>/g)];
          el.value = (options.find(o => /selected/.test(o[2])) || options[0])?.[1] || '';
        }
      }
    },
    _RECEIPT_METHOD_PRESETS: ['کارت‌به‌کارت', 'کارت‌خوان', 'نقدی'],
    CHEQUE_FIELDS: { sayad_id: 'شناسه' }, CHEQUE_BANK_STATUS: ['a'], CHEQUE_STATUS: ['در انتظار وصول', 'وصول شده', 'برگشتی', 'عودت داده شده'],
    escapeHtml: s => String(s ?? ''), fmt: String, balanceHtml: String, calendarDateFieldHtml: () => '', currencyOptions: () => '',
    _db: { financial_accounts: [{ id: 1, name: 'بانک', type: 'bank' }, { id: 2, name: 'بانک دوم', type: 'bank' }] },
    paymentPackageOptionsHtml: () => '', uniquePaymentPackageOptions: () => [],
    newPurchaseHintHtml: () => '', quickNewPackageFieldsHtml: () => '', formatJalali: () => '1405/10/04', todayJalali: () => [],
    _mainCurrency: () => 'تومان', _moduleEnabled: () => true, _pickDefaultFinancialAccountId: () => '',
    _resolveStudentFinanceSummary: () => ({ id: 1, name: 'سارا', lname: 'نمونه', balance: 0, packages: [] }),
    _mountReceiptAllocation() {}, _updateReceiptAmountPreview() {},
    initDatePickers() {}, window: { api: { packages: { getByStudent: async () => [] }, payments: { getAll: async () => ctx.rows } } }, rows: [],
  });
  load(ctx, app, ['enDigits', 'fa', '_sayadCounter', 'chequeReminderOptionsHtml', 'chequeFieldsHtml', '_receiptMethodChipsHtml', 'selectReceiptMethodChip',
    'financialAccountOptionsHtml', '_syncAccountUnlinkedWarn', '_isUnclearedReceiptCheque', '_onReceiptAccountManualChange', '_syncReceiptAccountWarn',
    '_syncReceiptAccountSelection', '_receiptChequeHintHtml', 'onChequeStatusChange', '_syncReceiptChequeLabels', 'toggleChequeFields', 'openAddPayment']);
  load(ctx, finance, ['_isLockedRefund', 'openEditPayment', 'openGeneralPaymentModal', '_gpSetStudent', 'updateGeneralPaymentHandoffFields']);
  load(ctx, read('app-suppliers.js'), ['openSupplierPaymentModal']);
  Object.assign(ctx, {
    _ensureBusinessPartLoaded: async () => {}, _studentsForFinance: () => people, _entityWord: () => 'مشتری', _teamCan: () => true,
    _receiptSaleFillBtnHtml: () => '', _receiptMessageToggleHtml: () => '', _syncReceiptSaleFill() {}, _refreshReceiptSales() {}, _RECEIPT_TRACKED_METHODS: [],
    canWriteChequeSuppliers: () => false, updateGeneralPaymentPkgs() {}, setTimeout() {}, chequePrefillParty: () => null,
    _suppliersForFinance: () => [{ id: 5, name: 'پخش', balance: 0 }], _supplierPickerOptionsHtml: () => '', _supplierPurchaseOptionsForPayment: () => '',
    _formatJalali: () => '1405/10/04', _bindOutgoingChequeLiquidity() {},
  });
  const state = prefix => [els[prefix + '-amount-label'].textContent, els[prefix + '-date-label'].textContent, !els[prefix + '-account-cheque-hint'].hidden];
  return { ctx, els, state };
}
const CASH = ['مبلغ دریافتی الان *', 'تاریخ (شمسی) *', false];
const PENDING = ['مبلغ روی چک *', 'تاریخ دریافت چک (شمسی) *', true];
const SETTLED = ['مبلغ روی چک *', 'تاریخ دریافت چک (شمسی) *', false];

test('receipt form in the customer file follows the method and the collection status', () => {
  const { ctx, els, state } = openForm();
  ctx.openAddPayment(1);
  assert.deepEqual(state('f-pay'), CASH);
  ctx.selectReceiptMethodChip('f-pay', 'cheque');
  assert.deepEqual(state('f-pay'), PENDING);
  els['f-pay-cheque-status'].change('1');
  assert.deepEqual(state('f-pay'), SETTLED);
  els['f-pay-cheque-status'].change('0');
  assert.deepEqual(state('f-pay'), PENDING);
  for (const method of ['نقدی', 'کارت‌خوان', 'کارت‌به‌کارت']) {
    ctx.selectReceiptMethodChip('f-pay', 'cheque');
    ctx.selectReceiptMethodChip('f-pay', method);
    assert.deepEqual(state('f-pay'), CASH, method);
  }
});

test('date label names the calendar the account uses', () => {
  const { ctx, state } = openForm();
  ctx.META = { calendarType: 'gregorian' };
  ctx.openAddPayment(1);
  assert.equal(state('f-pay')[1], 'تاریخ (میلادی) *');
  ctx.selectReceiptMethodChip('f-pay', 'cheque');
  assert.equal(state('f-pay')[1], 'تاریخ دریافت چک (میلادی) *');
});

test('receipt form without the cheque module keeps the ordinary labels', () => {
  const { ctx, state } = openForm();
  ctx._moduleEnabled = () => false;
  ctx.openAddPayment(1);
  assert.deepEqual(state('f-pay'), CASH);
});

test('edit form opens with the right labels for each saved receipt', async () => {
  const open = async cheque => {
    const form = openForm();
    form.ctx.rows = [{ id: 5, student_id: 1, name: 'سارا', lname: 'نمونه', amount: 100, method: 'نقدی', cheque }];
    await form.ctx.openEditPayment(5);
    return form;
  };
  assert.deepEqual((await open({ status: 1, amount: 100 })).state('ep'), SETTLED);
  assert.deepEqual((await open({ status: 2, amount: 100 })).state('ep'), SETTLED);
  const pending = await open({ status: 0, amount: 100 });
  assert.deepEqual(pending.state('ep'), PENDING);
  pending.els['ep-cheque-status'].change('1');
  assert.deepEqual(pending.state('ep'), SETTLED);

  const cash = await open(undefined);
  assert.deepEqual(cash.state('ep'), CASH);
  cash.els['ep-cheque-mode'].value = 'cheque';
  cash.ctx.toggleChequeFields('ep');
  assert.deepEqual(cash.state('ep'), PENDING);
  cash.els['ep-cheque-mode'].value = 'other';
  cash.ctx.toggleChequeFields('ep');
  assert.deepEqual(cash.state('ep'), CASH);
});

test('the account hint text lives in one place for all three receipt forms', () => {
  assert.equal((app + finance).split('تا زمان وصول چک، این مبلغ به موجودی حساب').length - 1, 1);
  for (const [source, name, prefix] of [[app, 'openAddPayment', 'f-pay'], [finance, 'openEditPayment', 'ep'], [finance, 'openGeneralPaymentModal', 'gp']]) {
    assert.ok(fn(source, name).includes(`_receiptChequeHintHtml('${prefix}')`), name);
  }
});

// ۰ ← ۱ ← ۰: هشدار حساب فقط برای چک وصول‌شده‌ی بدون حساب است.
const FORMS = {
  gp: ctx => ctx.openGeneralPaymentModal(true),
  'f-pay': async ctx => { ctx.openAddPayment(1); ctx.selectReceiptMethodChip('f-pay', 'cheque'); },
  ep: ctx => { ctx.rows = [{ id: 5, student_id: 1, name: 'سارا', lname: '', amount: 0, cheque: { status: 0, amount: 100 } }]; return ctx.openEditPayment(5); },
  spay: ctx => ctx.openSupplierPaymentModal(5, null, true),
};
for (const [prefix, open] of Object.entries(FORMS)) {
  test(`${prefix}: the missing-account warning follows the collection status at once`, async () => {
    const { ctx, els } = openForm();
    await open(ctx);
    const warned = () => !els[prefix + '-account-warn'].hidden;
    const status = els[prefix + '-cheque-status'];
    assert.equal(els[prefix + '-account'].value, '');
    assert.equal(warned(), false);
    status.change('1');
    assert.equal(warned(), true);
    assert.match(els[prefix + '-account-warn'].textContent, /حساب مالی انتخاب نشده/);
    status.change('0');
    assert.equal(warned(), false);
    for (const other of ['2', '3']) { status.change(other); assert.equal(warned(), false, other); }
    status.change('1');
    els[prefix + '-account'].change('2');
    assert.equal(warned(), false);
    els[prefix + '-account'].change('');
    assert.equal(warned(), true);
    ctx._db.financial_accounts = [];
    status.change('1');
    assert.equal(warned(), false, 'no account is defined');
  });
}

test('editing a collected cheque without an account warns from the start', async () => {
  const { ctx, els } = openForm();
  ctx.rows = [{ id: 5, student_id: 1, name: 'سارا', lname: '', amount: 100, cheque: { status: 1, amount: 100 } }];
  await ctx.openEditPayment(5);
  assert.equal(els['ep-account-warn'].hidden, false);
});

test('editing a supplier payment keeps its saved account, even an empty one', async () => {
  const open = async row => {
    const { ctx, els } = openForm();
    ctx._pickDefaultFinancialAccountId = () => '1';
    ctx._db.expenses = [{ id: 9, source: 'supplier_payment', supplier_id: 5, amount: 100, ...row }];
    await ctx.openSupplierPaymentModal(null, 9);
    return [els['spay-account'].value, !els['spay-account-warn'].hidden];
  };
  assert.deepEqual(await open({ account_id: '2', payment_method: 'نقدی' }), ['2', false]);
  assert.deepEqual(await open({ account_id: '2', payment_method: 'چک', cheque: { status: 1, amount: 100 } }), ['2', false]);
  assert.deepEqual(await open({ account_id: null, payment_method: 'چک', cheque: { status: 1, amount: 100 } }), ['', true]);
  assert.deepEqual(await open({ account_id: null, payment_method: 'چک', cheque: { status: 0, amount: 100 } }), ['', false]);
});

test('the invoice form keeps its own account rule when the cheque status changes', () => {
  const calls = [];
  const ctx = vm.createContext({ _syncReceiptChequeLabels: p => calls.push(p), _syncReceiptAccountWarn: p => calls.push(p) });
  load(ctx, app, ['onChequeStatusChange']);
  ctx.onChequeStatusChange('invoice');
  assert.deepEqual(calls, []);
  ctx.onChequeStatusChange('spay');
  assert.deepEqual(calls, ['spay', 'spay']);
});
