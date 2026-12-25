// خلاصه نقد+چک در فرم چک و پر کردن سریع چک از عکس (AI) یا ویس
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const appSrc = read('app.js');
const financeSrc = read('app-finance.js');
const aiSrc = read('app-ai.js');

const extractFn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `function ${name} not found`);
  return source.slice(start, source.indexOf('\n}', start) + 2);
};

const extractConst = (source, name) => {
  const start = source.search(new RegExp('^const ' + name + '\\s*=', 'm'));
  assert.notEqual(start, -1, `const ${name} not found`);
  const end = source.indexOf(';\n', start);
  return source.slice(start, end + 1);
};

test('_parseChequeVoiceText parses Sayad ID, Persian amounts, numeric/natural Jalali dates, and bank names', () => {
  const ctx = vm.createContext({
    todayJalali: () => [1405, 10, 4],
    enDigits: s => String(s || '')
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))),
  });
  vm.runInContext([
    extractConst(appSrc, 'CHEQUE_IRAN_BANKS'),
    extractFn(appSrc, '_parseChequeVoiceText'),
  ].join('\n'), ctx);

  // 1) کامل: شناسه ۱۶ رقمی فارسی با فاصله + مبلغ میلیون + تاریخ طبیعی + بانک
  const r1 = ctx._parseChequeVoiceText('چک ۱۵ میلیون تومان تاریخ ۲۵ بهمن بانک ملت شناسه ۱۲۳۴ ۵۶۷۸ ۹۰۱۲ ۳۴۵۶', [1405, 10, 4]);
  assert.equal(r1.sayad_id, '1234567890123456');
  assert.equal(r1.amount, 15000000);
  assert.equal(r1.due_date, '1405/11/25');
  assert.equal(r1.bank, 'ملت');

  // 2) مبلغ ترکیبی میلیون و هزار + تاریخ ماهِ سال بعد (فروردین وقتی الان دی است) + بانک پاسارگاد
  const r2 = ctx._parseChequeVoiceText('چک ۲ میلیون و ۵۰۰ هزار تومان برای ۱۰ فروردین پاسارگاد', [1405, 10, 4]);
  assert.equal(r2.amount, 2500000);
  assert.equal(r2.due_date, '1406/01/10');
  assert.equal(r2.bank, 'پاسارگاد');

  // 3) مبلغ به ریال + تاریخ عددی
  const r3 = ctx._parseChequeVoiceText('50,000,000 ریال سررسید 1405/12/15 بانک ملی', [1405, 10, 4]);
  assert.equal(r3.amount, 5000000);
  assert.equal(r3.due_date, '1405/12/15');
  assert.equal(r3.bank, 'ملی');
});

test('chequeFieldsHtml renders photo AI and voice fast-fill controls', () => {
  const ctx = vm.createContext({
    escapeHtml: String,
    calendarDateFieldHtml: () => '<input>',
    chequeReminderOptionsHtml: () => '<select></select>',
    _sayadCounter: () => ({ text: '0 / 16', cls: '' }),
    CHEQUE_FIELDS: { sayad_id: 'شناسه صیادی *', bank: 'بانک' },
    CHEQUE_BANK_STATUS: ['ثبت نشده', 'ثبت شده'],
    CHEQUE_STATUS: ['در انتظار وصول', 'وصول شده'],
    _t: s => s,
  });
  vm.runInContext(extractFn(appSrc, 'chequeFieldsHtml'), ctx);
  const html = ctx.chequeFieldsHtml('gp', {});
  assert.match(html, /cheque-fast-fill-bar/);
  assert.match(html, /onclick="fillChequeFromPhoto\('gp'\)"/);
  assert.match(html, /onclick="fillChequeFromVoice\('gp', this\)"/);
  assert.match(html, /id="gp-cheque-fast-status"/);
});

test('openGeneralPaymentModal shows cash + cheque breakdown when opened from sale+cheque', async () => {
  let renderedBody = '';
  const stub = () => '';
  const students = [{ id: 7, name: 'محمد', lname: 'علافیان', packages: [{ id: 41, type_name: 'تعمیرات', total_amount: 10000000, current_payment: 3000000, currency: 'تومان' }] }];
  const ctx = vm.createContext({
    window: { api: { students: { getAll: async () => students } } },
    allStudents: students,
    _studentsForFinance: () => students,
    showToast() {},
    _mainCurrency: () => 'تومان',
    _moneyCurrency: c => c || 'تومان',
    _moneyLabel: (n, c) => `${Number(n).toLocaleString('en-US')} ${c || 'تومان'}`,
    _curLabel: () => 'تومان',
    _entityWord: () => 'مشتری',
    todayJalali: () => [1405, 10, 4],
    formatJalali: (y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`,
    escapeHtml: String,
    fmt: n => Number(n).toLocaleString('en-US'),
    fa: String,
    _t: s => s,
    currencyOptions: stub,
    _receiptDateLabel: () => 'تاریخ دریافت چک (شمسی)',
    _receiptSaleFillBtnHtml: stub,
    newPurchaseHintHtml: stub,
    quickNewPackageFieldsHtml: stub,
    calendarDateFieldHtml: stub,
    finAccountOptionsHtml: stub,
    financialAccountOptionsHtml: stub,
    canWriteFinancial: () => false,
    _chequeAccountHintHtml: stub,
    _receiptChequeHintHtml: stub,
    _receiptMessageToggleHtml: stub,
    _gpSetStudent() {},
    _resolveStudentFinanceSummary: () => students[0],
    _mountReceiptAllocation() {},
    updateGeneralPaymentHandoffFields() {},
    chequeFieldsHtml: stub,
    chequeEndorseFieldsHtml: stub,
    canWriteChequeSuppliers: () => false,
    _receiptSendOptionHtml: stub,
    _receiptTrackingCodeFieldHtml: stub,
    _finDefaultAccountId: () => '',
    _finAccountHintHtml: stub,
    _paymentChequeEndorseFieldHtml: stub,
    _gpCustomerPickerHtml: stub,
    _gpSelectStudent() {},
    document: { getElementById: () => null },
    openModal: (title, body) => { renderedBody = body; },
    initDatePickers() {},
    updateGeneralPaymentPackages() {},
    _onReceiptMethodChange() {},
    _gpUpdateAmountPreview() {},
    toggleChequeFields() {},
    _syncReceiptAccountHint() {},
    _syncReceiptLabels() {},
    setTimeout() {},
  });
  vm.runInContext(extractFn(financeSrc, 'openGeneralPaymentModal'), ctx);
  await ctx.openGeneralPaymentModal(true, {
    from_sale: true,
    student_id: 7,
    package_id: 41,
    currency: 'تومان',
    amount: 7000000,
    sale_total: 10000000,
    cash_paid: 3000000,
    date: '1405/10/04',
    note: 'بابت فروش تعمیرات',
  });
  assert.match(renderedBody, /cheque-sale-breakdown/);
  assert.match(renderedBody, /کل فروش/);
  assert.match(renderedBody, /پرداخت نقدی ثبت‌شده/);
  assert.match(renderedBody, /مانده برای چک/);
  assert.match(renderedBody, /10,000,000/);
  assert.match(renderedBody, /3,000,000/);
  assert.match(renderedBody, /7,000,000/);
});

test('app-ai.js defines fillChequeFromPhoto and fillChequeFromVoice and app.js lazy-loads them', () => {
  assert.match(appSrc, /'fillChequeFromPhoto'/);
  assert.match(appSrc, /'fillChequeFromVoice'/);
  assert.match(aiSrc, /function fillChequeFromPhoto\(/);
  assert.match(aiSrc, /async function fillChequeFromVoice\(/);
});
