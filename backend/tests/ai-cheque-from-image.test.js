'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { chequeFromImage, chequeFromText, parseChequeFromImageReply } = require('../utils/aiChequeTools');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const app = read('app.js');
const ai = read('app-ai.js');
const finance = read('app-finance.js');
const suppliers = read('app-suppliers.js');
const bankSms = read('app-banksms.js');

function fn(source, name) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.ok(start >= 0, name);
  const end = source.indexOf('\n}', start);
  const line = source.slice(start, source.indexOf('\n', start));
  return /\}\s*$/.test(line) ? line : source.slice(start, end + 2);
}
const load = (context, source, names) => vm.runInContext(names.map(name => fn(source, name)).join('\n'), context);
const plain = value => JSON.parse(JSON.stringify(value));

const VALID_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+f1sAAAAASUVORK5CYII=';
const REPLY = {
  is_cheque: true, sayad_id: '۱۲۳۴ ۵۶۷۸ ۹۰۱۲ ۳۴۵۶', serial: '۱۲۳/۴۵۶۷۸۹', amount_raw: '۵۰۰٬۰۰۰٬۰۰۰', amount_unit: 'rial',
  due_date: '۱۴۰۵/۱۰/۵', bank: 'ملت', party_name: 'علی رضایی', direction_hint: 'in', confidence: 'high', warnings: [],
};
const parse = (patch = {}, currency) => parseChequeFromImageReply(JSON.stringify({ ...REPLY, ...patch }), currency);

test('chequeFromImage rejects missing, disguised and oversized images before calling the AI', async () => {
  const never = { run: () => assert.fail('must not call the AI') };
  await assert.rejects(() => chequeFromImage(never, {}, {}), /image_required/);
  await assert.rejects(() => chequeFromImage(never, {}, { image: 'data:image/png;base64,AAAA' }), /invalid_image/);
  await assert.rejects(() => chequeFromImage(never, {}, { image: VALID_PNG.replace('png', 'jpeg') }), /invalid_image/);
  await assert.rejects(() => chequeFromImage(never, {}, { image: 'data:image/svg+xml;base64,PHN2Zz4=' }), /invalid_image/);
  await assert.rejects(() => chequeFromImage(never, {}, { image: VALID_PNG + 'A'.repeat(5 * 1024 * 1024) }), /image_too_large/);
});

test('chequeFromImage sends one image request and returns the cleaned fields', async () => {
  const calls = [];
  const fake = { run: async (_user, opts) => { calls.push(opts); return { text: '```json\n' + JSON.stringify(REPLY) + '\n```' }; } };
  const out = await chequeFromImage(fake, { id: 1 }, { image: VALID_PNG, currency: 'تومان' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].kind, 'image');
  assert.equal(calls[0].feature, 'cheque_from_image');
  assert.equal(calls[0].messages[0].content[1].image_url.url, VALID_PNG);
  assert.equal(out.sayad_id, '1234567890123456');
  assert.equal(out.serial, '123/456789');
  assert.equal(out.due_date, '1405/10/05');
  assert.equal(out.amount, 50000000);

  await assert.rejects(() => chequeFromText(fake, {}, { text: '  ' }), /text_required/);
  await chequeFromText(fake, {}, { text: 'چک' });
  assert.equal(calls[1].feature, 'cheque_from_text');
  assert.equal(calls[1].kind, undefined);
});

test('amounts: rial becomes toman with a warning, unknown units are flagged, other currencies are never converted', () => {
  assert.ok(parse().warnings.some(text => /به تومان تبدیل شد/.test(text)));
  assert.equal(parse({ amount_raw: 500000000 }).amount, 50000000);
  assert.equal(parse({ amount_raw: '500.000.000' }).amount_raw, 500000000);
  assert.match(parse({ amount_raw: '1005' }).warnings.join(), /گرد شد/);
  const toman = parse({ amount_unit: 'toman' });
  assert.equal(toman.amount, 500000000);
  assert.deepEqual(toman.warnings, []);
  const unknown = parse({ amount_unit: 'هزار' });
  assert.equal(unknown.amount_unit, 'unknown');
  assert.match(unknown.warnings.join(), /واحد مبلغ معلوم نبود/);
  const dirham = parse({}, 'درهم');
  assert.equal(dirham.amount, 0);
  assert.match(dirham.warnings.join(), /درهم/);
  for (const amount_raw of ['', '-5', '12x', '1.5', null, {}, 1e18]) assert.equal(parse({ amount_raw }).amount_raw, 0, String(amount_raw));
});

test('Sayad id must be 16 digits and due date a real Jalali day', () => {
  for (const sayad_id of ['123456789012345', '12345678901234567', '0000000000000000', 'IR12', null]) {
    const out = parse({ sayad_id });
    assert.equal(out.sayad_id, '');
    assert.match(out.warnings.join(), /شناسه صیادی/);
  }
  assert.equal(parse({ sayad_id: '١٢٣٤٥٦٧٨٩٠١٢٣٤٥٦' }).sayad_id, '1234567890123456');
  assert.equal(parse({ due_date: '1405-7-3' }).due_date, '1405/07/03');
  assert.equal(parse({ due_date: '1403/12/30' }).due_date, '1403/12/30');
  for (const due_date of ['1404/12/30', '1405/07/31', '1405/13/01', '1405/00/10', '2026/12/22', '05/10/12', 'ناخوانا', null]) {
    const out = parse({ due_date });
    assert.equal(out.due_date, '', String(due_date));
    assert.match(out.warnings.join(), /سررسید/);
  }
});

test('unusable AI replies are errors and unexpected enum or text values are cleaned', () => {
  assert.throws(() => parseChequeFromImageReply('سلام', 'تومان'), /ai_bad_answer/);
  assert.throws(() => parseChequeFromImageReply('{"is_cheque":false}', 'تومان'), /not_a_cheque/);
  assert.throws(() => parse({ sayad_id: '', amount_raw: '', due_date: '' }), /no_cheque_data/);
  const out = parse({ direction_hint: 'x', confidence: 'sure', warnings: ['a', '', { b: 1 }, 'c'], bank: 'م'.repeat(200) });
  assert.equal(out.direction_hint, 'unknown');
  assert.equal(out.confidence, 'low');
  assert.deepEqual(out.notes, ['a', 'c']);
  assert.equal(out.bank.length, 60);
});

function smsContext() {
  const ctx = vm.createContext({});
  vm.runInContext(bankSms.match(/const BANK_SMS_NAMES = \[[\s\S]*?\];/)[0], ctx);
  load(ctx, bankSms, ['_bankSmsNormalize']);
  vm.runInContext(app.slice(app.indexOf('function div('), app.indexOf('const JMONTHS =')), ctx);
  load(ctx, ai, ['_parseIranianChequeSms', '_chequeCaptureAmount', '_chequeCaptureWarnings', '_mergeChequeCapture']);
  return ctx;
}
// نمونه‌ها از روی شکل‌های رایج ساخته شده‌اند؛ شناسه‌ها ساختگی‌اند.
const sms = (text, currency) => plain(smsContext()._parseIranianChequeSms(text, currency));

test('reads common Sayad SMS shapes locally', () => {
  const central = sms('بانک مرکزی ج.ا.ا\nچک با شناسه صیادی ۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶ به مبلغ ۵۰۰,۰۰۰,۰۰۰ ریال به تاریخ ۱۴۰۵/۱۰/۱۵ عهده بانک ملت در وجه شما ثبت شد.\n۱۴۰۵/۰۹/۳۰-۱۲:۴۵');
  assert.equal(central.sayad_id, '1234567890123456');
  assert.equal(central.due_date, '1405/10/15');
  assert.equal(central.amount_raw, 500000000);
  assert.equal(central.amount, 50000000);
  assert.equal(central.bank, 'ملت');
  assert.equal(central.direction_hint, 'in');
  assert.equal(central.confidence, 'high');
  assert.deepEqual(central.warnings, ['مبلغ روی چک به ریال بود و به تومان تبدیل شد.']);

  const lines = sms('بانك صادرات\nثبت چک\nشناسه صیاد: 1111-2222-3333-4445\nمبلغ: 1.250.000.000 ريال\nتاریخ ثبت: 1405/09/01\nسررسید: 1405-11-02\nسریال: 123/456789\nصادرکننده: شرکت آفتاب');
  assert.equal(lines.sayad_id, '1111222233334445');
  assert.equal(lines.amount, 125000000);
  assert.equal(lines.due_date, '1405/11/02');
  assert.equal(lines.bank, 'صادرات');
  assert.equal(lines.serial, '123/456789');
  assert.equal(lines.party_name, 'شرکت آفتاب');

  const words = sms('چک شما به شناسه ٩٨٧٦٥٤٣٢١٠١٢٣٤٥٦ مبلغ ۵۰ میلیون تومان سررسید ۱۴۰۵/۱۲/۲۹ ثبت شد');
  assert.equal(words.amount, 50000000);
  assert.equal(words.amount_unit, 'toman');
  assert.equal(words.direction_hint, 'out');
  assert.deepEqual(words.warnings, []);
});

// شکل متن‌ها از پیامک‌های واقعی سرشماره 4040701701 است؛ شناسه‌ها و نام‌ها ساختگی‌اند.
const ID = '6812345678936676';

test('reads the real 4040701701 registration, confirmation, transfer and inquiry messages', () => {
  const inquiry = sms(`چک ${ID} به مبلغ 2,500,000 ریال با تاریخ 1400/11/10 در وضعیت ثبت شده است.\nاین چک فاقد ضمانت می باشد\nچک مسدود نشده است\nلیست گیرندگان چک: داده نمونه آریا توسعه\nچک در حال نقد شدن نیست\nدر صورت تمایل به ثبت شماره موبایل برای دریافت پیامک های اطلاع رسانی کد\nok40018\nرا در پاسخ ارسال نمایید.`);
  assert.deepEqual([inquiry.sayad_id, inquiry.amount, inquiry.due_date, inquiry.party_name], [ID, 250000, '1400/11/10', 'داده نمونه آریا توسعه']);
  assert.equal(inquiry.confidence, 'high');
  const holders = sms(`چک ${ID} به مبلغ 10,000 ریال با تاریخ 1401/01/18\nلیست دارندگان چک: ا.نمونه, م.نمونه`);
  assert.deepEqual([holders.amount, holders.due_date, holders.party_name], [1000, '1401/01/18', '']);

  const steps = ['ثبت', 'تایید', 'انتقال'].map(step =>
    `شناسه چک: ${ID}\nتاریخ: 1401/01/18\nمبلغ: 10,000\nذینفعان:\nا.نمونه\nم.نمونه\nدر صورت اطمینان *4*1# را جهت ${step} ارسال فرمایید.`);
  const results = ['ثبت', 'تایید', 'منتقل'].map(step => `چک ${ID} با مبلغ 10,000 و تاریخ 1401/01/18 با موفقیت ${step} شد.`);
  for (const text of [...steps, steps[2].replace('شناسه چک: ', ''), ...results]) {
    const out = sms(text);
    assert.deepEqual([out.sayad_id, out.amount_raw, out.amount_unit, out.amount, out.due_date], [ID, 10000, 'rial', 1000, '1401/01/18'], text);
    assert.match(out.warnings.join(), /واحد مبلغ را ننوشته بود/);
  }
});

test('issuer credit inquiries never turn the inquiry day into a due date', () => {
  const status = sms(`برگ چک با شناسه ${ID} در کارتابل مشتری وجود ندارد.\nبرگه چک به شناسه ${ID} متعلق به محمدرضا نمونه می باشد که نامبرده تا تاریخ 1401/01/17 در وضعیت سفید در پایگاه داده بانک مرکزی است.`);
  assert.deepEqual([status.sayad_id, status.due_date, status.amount_raw, status.party_name], [ID, '', 0, 'محمدرضا نمونه']);
  const history = sms(`اطلاعات صادرکننده چک به شماره ${ID} تا تاریخ 1400/11/25 مجموع مبالغ چک های برگشتی: 0\nرفع سوء اثر شده: 0\nدر راه: 123,000,000\nتوضیح بیشتر در www.cbi.ir`);
  assert.deepEqual([history.sayad_id, history.due_date, history.amount_raw], [ID, '', 0]);
  for (const out of [status, history]) assert.match(out.warnings.join(), /استعلام اعتبار صادرکننده/);
});

test('ambiguous SMS parts stay empty instead of being guessed', () => {
  assert.equal(sms('مبلغ ۵۰ میلیون و ۵۰۰ هزار تومان سررسید 1405/10/01').amount_raw, 0);
  const dates = sms('شناسه 1234567890123456 مبلغ 10,000,000 ریال تاریخ 1405/10/01 تاریخ 1405/11/01');
  assert.equal(dates.due_date, '');
  assert.match(dates.warnings.join(), /چند تاریخ/);
  assert.equal(sms('مبلغ 10,000,000 ریال سررسید 1404/12/30').due_date, '');
  assert.equal(sms('کارت 6037991234567890 مبلغ 10,000,000 ریال').sayad_id, '');
  assert.equal(sms('شناسه صیادی 12345678901234567').sayad_id, '');
  const unknown = sms('شناسه صیادی 1234567890123456 مبلغ 500,000,000 سررسید 1405/10/01');
  assert.equal(unknown.amount_unit, 'unknown');
  assert.match(unknown.warnings.join(), /واحد مبلغ معلوم نبود/);
  const balance = sms('مانده 90,000,000 ریال مبلغ 10,000,000 ریال');
  assert.equal(balance.amount_raw, 10000000);
  assert.equal(sms('مبلغ 10,000,000 ریال', 'درهم').amount, 0);
  const none = sms('سلام، فردا ساعت ۱۰ جلسه داریم');
  assert.ok(!none.sayad_id && !none.amount_raw && !none.due_date);
});

test('AI completion only fills gaps and client conversion matches the server', () => {
  const ctx = smsContext();
  const local = ctx._parseIranianChequeSms('شناسه صیادی 1234567890123456 مبلغ 500,000,000');
  const merged = plain(ctx._mergeChequeCapture(local, parse({ sayad_id: '9999888877776665' })));
  assert.equal(merged.sayad_id, '1234567890123456');
  assert.equal(merged.due_date, '1405/10/05');
  assert.equal(merged.amount_unit, 'rial');
  assert.equal(plain(ctx._mergeChequeCapture(local, parse({ amount_raw: 7 }))).amount_unit, 'unknown');
  for (const unit of ['rial', 'toman', 'unknown']) for (const raw of ['', '1005', '5000']) for (const currency of ['تومان', 'درهم']) {
    const server = parse({ amount_raw: raw, amount_unit: unit }, currency);
    assert.equal(ctx._chequeCaptureAmount(server, currency).amount, server.amount);
    assert.deepEqual(plain(ctx._chequeCaptureWarnings(server, currency)), server.warnings);
  }
});

test('photo flow asks for consent first and never uploads without it', async () => {
  const run = async consent => {
    const events = [];
    const box = { isConnected: true, querySelectorAll: () => [] };
    const ctx = vm.createContext({
      document: { getElementById: id => (id === 'cheque-capture' ? box : null) },
      _choosePhotos: async (...args) => { events.push(['pick', ...args]); return [{}]; },
      _aiConsent: async () => { events.push(['consent']); return consent; },
      _shrinkPhoto: async () => 'image', _mainCurrency: () => 'تومان',
      _aiJob: async (...args) => { events.push(['job', args[0], args[1]]); return { ok: true, body: { sayad_id: 'x' } }; },
      _chequeCaptureSay: () => {}, _renderChequeCapture: () => events.push(['render']),
    });
    load(ctx, ai, ['_chequeCaptureBusy', 'readChequePhoto']);
    vm.runInContext('var _chequeCapture = { data: null, text: "", busy: false }', ctx);
    await ctx.readChequePhoto(true);
    return plain(events);
  };
  assert.deepEqual(await run(false), [['pick', false, true], ['consent']]);
  assert.deepEqual(await run(true), [['pick', false, true], ['consent'],
    ['job', '/cheque-from-image', { image: 'image', currency: 'تومان' }], ['render']]);
});

test('continuing opens the existing forms with a prefill and refuses an unknown unit', async () => {
  const calls = [];
  const ctx = vm.createContext({
    _mainCurrency: () => 'تومان', canSeeChequeSuppliers: () => true, showToast: (...args) => calls.push(['toast', args[1]]),
    document: { querySelector: () => null },
    openGeneralPaymentModal: async (...args) => calls.push(['in', ...args]),
    openSupplierPaymentModal: async (...args) => calls.push(['out', ...args]),
  });
  load(ctx, app, ['enDigits', 'faDigits', 'formatJalali', 'parseJalali']);
  load(ctx, ai, ['_chequeCaptureAmount', '_chequeCapturePrefill', 'continueChequeCapture']);
  ctx.data = parse({ amount_unit: 'unknown' });
  vm.runInContext('var _chequeCapture = { data, busy: false }', ctx);
  await ctx.continueChequeCapture('in');
  assert.deepEqual(calls.splice(0), [['toast', 'error']]);
  ctx.data.amount_unit = 'rial';
  await ctx.continueChequeCapture('in');
  await ctx.continueChequeCapture('out');
  const prefill = {
    amount: 50000000, party_name: 'علی رضایی', note: 'نام خوانده‌شده از چک: علی رضایی',
    cheque: { sayad_id: '1234567890123456', serial: '123/456789', bank: 'ملت', due: '۱۴۰۵/۱۰/۰۵' },
  };
  assert.deepEqual(plain(calls), [['in', true, prefill], ['out', null, null, true, prefill]]);
});

test('party is preselected only when exactly one full name is on the cheque', () => {
  const ctx = vm.createContext({});
  load(ctx, app, ['_tpSearchNormalize', 'chequePrefillParty']);
  const rows = [{ id: 1, name: 'علی', lname: 'رضایی' }, { id: 2, name: 'علی', lname: 'رضا' }, { id: 3, name: 'علی' }];
  assert.equal(ctx.chequePrefillParty(rows, 'آقای علي رضایی')?.id, 1);
  assert.equal(ctx.chequePrefillParty(rows, 'علی'), null);
  assert.equal(ctx.chequePrefillParty(rows, ''), null);
  assert.equal(ctx.chequePrefillParty([...rows, { id: 4, name: 'علی', lname: 'رضایی' }], 'علی رضایی'), null);
});

test('routes, lazy loading, visibility and prefilled forms are wired; the capture flow never saves', () => {
  const routes = read('backend/routes/ai.js');
  assert.match(routes, /post\('\/cheque-from-image', auth, handle\(req => jobs\.start\(req\.user\.id, chequeFromImage\(ai, req\.user, req\.body\)\)\)\)/);
  assert.match(routes, /post\('\/cheque-from-text', auth,/);
  assert.match(app, /'openChequeCapture'[^\]]*\]\.forEach\(name => _tpLazyFor\('app-ai\.js', name\)\)/);
  assert.match(fn(finance, 'renderChequeQueue'), /data-ai-cheque onclick="openChequeCapture\(\)">\$\{_aiChequeLabel\(\)\}</);
  assert.match(fn(ai, 'completeChequeSmsWithAi'), /await _aiConsent\(\)[\s\S]*cheque-from-text/);
  assert.match(fn(finance, 'openGeneralPaymentModal'), /chequeFieldsHtml\('gp', prefill\?\.cheque \|\| null, false\)/);
  const outgoing = fn(suppliers, 'openSupplierPaymentModal');
  assert.match(outgoing, /chequeFieldsHtml\('spay', expense\?\.cheque \|\| prefill\?\.cheque, true\)/);
  // عوض کردن تأمین‌کننده نباید مبلغ چک را با بدهی او جایگزین کند.
  assert.match(outgoing, /data-user-edited="1"/);
  assert.ok(outgoing.indexOf('_bindOutgoingChequeLiquidity(') > outgoing.indexOf("chequeFieldsHtml('spay'"));
  const flow = ai.slice(ai.indexOf('let _chequeCapture = null'), ai.indexOf('let _chequeAdvisorRun'));
  assert.doesNotMatch(flow, /saveGeneralPayment|saveSupplierPayment|payments\.add|_syncToServer|_enqueueDurable|_save\(|_db\./);
});

// هوش مصنوعی خاموش یا کاربر بدون ورود: فقط پیامک محلی.
async function openCapture({ user = { id: 1 }, on = false, image = false, text = '' } = {}) {
  const fields = { 'cheque-capture-text': { value: text }, 'cheque-capture-status': { textContent: '', classList: { toggle() {} } },
    'cheque-capture-result': { innerHTML: '' }, 'cheque-capture': { isConnected: true, querySelectorAll: () => [] } };
  const calls = [];
  const ctx = vm.createContext({
    _sbUser: user, _aiTextHidden: () => '', _invoiceText: value => value, _tpEnsureChunk: async () => {},
    document: { getElementById: id => fields[id] || null }, openModal: (title, html) => calls.push([title, html]),
    _mainCurrency: () => 'تومان', canSeeChequeSuppliers: () => true, escapeHtml: String, _moneyLabel: String, fmt: String,
    DateService: { disp: String }, _aiConsent: () => assert.fail('local reading needs no consent'),
    _apiFetch: () => assert.fail('nothing may be sent'),
  });
  vm.runInContext(`let _aiTextStatus = ${JSON.stringify({ on, image })}; let _chequeCapture = null;`, ctx);
  vm.runInContext(bankSms.match(/const BANK_SMS_NAMES = \[[\s\S]*?\];/)[0], ctx);
  vm.runInContext(app.slice(app.indexOf('function div('), app.indexOf('const JMONTHS =')), ctx);
  load(ctx, bankSms, ['_bankSmsNormalize']);
  load(ctx, app, ['_aiChequeOn', '_aiChequeLabel', 'enDigits', 'faDigits', 'formatJalali', 'parseJalali']);
  load(ctx, ai, ['openChequeCapture', '_chequeCaptureSay', '_chequeCaptureCanAskAi', '_renderChequeCapture', 'readChequeSms',
    '_parseIranianChequeSms', '_chequeCaptureAmount', '_chequeCaptureWarnings', 'completeChequeSmsWithAi']);
  await ctx.openChequeCapture();
  if (text) { ctx.readChequeSms(); await ctx.completeChequeSmsWithAi.call(null); }
  return { label: ctx._aiChequeLabel(), title: calls[0][0], html: calls[0][1], result: fields['cheque-capture-result'].innerHTML };
}
const photoHidden = html => /<section class="cheque-capture-box" hidden>\s*<strong>عکس چک/.test(html);

test('with AI off the SMS button stays, photo and AI completion are hidden and nothing is sent', async () => {
  const text = 'شناسه صیادی 1234567890123456 مبلغ 500,000,000 ریال';
  for (const state of [{ text }, { user: null, on: true, image: true, text }]) {
    const off = await openCapture(state);
    assert.equal(off.label, '💬 ثبت با پیامک');
    assert.equal(off.title, '💬 ثبت چک با پیامک');
    assert.ok(photoHidden(off.html));
    assert.match(off.html, /خواندن متن/);
    assert.match(off.html, /جایی فرستاده نمی‌شود/);
    assert.match(off.result, /1234567890123456/);
    assert.match(off.result, /ادامه در فرم چک دریافتی/);
    assert.doesNotMatch(off.result, /تکمیل با هوش مصنوعی/);
  }
});

test('with AI on the photo and SMS button works as before', async () => {
  const both = await openCapture({ on: true, image: true });
  assert.equal(both.label, '📷 ثبت با عکس / پیامک');
  assert.equal(both.title, '📷 ثبت چک با عکس یا پیامک');
  assert.ok(!photoHidden(both.html));
  assert.match(both.html, /تکمیل با هوش مصنوعی/);
  assert.ok(photoHidden((await openCapture({ on: true })).html));
  assert.match(fn(app, '_aiTextHidden'), /\[data-ai-cheque\]'\)\.forEach\(el => \{ el\.textContent = _aiChequeLabel\(\); \}\)/);
  assert.match(fn(ai, '_chequeCaptureCanAskAi'), /_aiChequeOn\(\) && _aiTextStatus\.on/);
});

test('cheque capture styles use logical properties', () => {
  const rules = read('app.css').match(/^\.cheque-capture[^{]*\{[^}]+\}/gm).join('\n');
  assert.match(rules, /padding-inline:/);
  assert.match(rules, /\.cheque-capture-box\[hidden\]/);
  assert.doesNotMatch(rules, /\b(?:left|right)\b/);
});
