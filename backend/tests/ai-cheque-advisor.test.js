'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { readChequeAdvisorRequest, chequeAdvisorMessages, parseChequeAdvisorReply, chequeAdvisor } = require('../utils/aiChequeTools');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const app = read('app.js');
const ai = read('app-ai.js');
const finance = read('app-finance.js');

function fn(source, name) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.ok(start >= 0, name);
  const line = source.slice(start, source.indexOf('\n', start));
  return /\}\s*$/.test(line) ? line : source.slice(start, source.indexOf('\n}', start) + 2);
}
const load = (context, source, names) => vm.runInContext(names.map(name => fn(source, name)).join('\n'), context);
const plain = value => JSON.parse(JSON.stringify(value));

// در تست‌ها سررسید خودش «چند روز بعد» است: D5 یعنی پنج روز بعد.
const dayText = days => `1405/${String(1 + Math.floor((days + 100) / 30)).padStart(2, '0')}/${String((days + 100) % 30 + 1).padStart(2, '0')}`;
const SECRET = { phone: '09121112233', email: 'secret@example.com', note: 'یادداشت محرمانه' };
let sayad = 1000000000000000;
const cheque = (amount, due, extra = {}) => ({ amount, due: 'D' + due, status: 0, sayad: 3, sayad_id: String(++sayad), issuer: 'صادرکننده محرمانه', ...extra });
const receipt = (id, student_id, amount, due, extra) => ({ id, student_id, note: SECRET.note, cheque: cheque(amount, due, extra) });
const payment = (id, supplier_id, amount, due, extra, more = {}) => ({
  id, supplier_id, source: 'supplier_payment', description: SECRET.note, cheque: cheque(amount, due, extra), ...more });
const students = [
  { id: 1, name: 'سارا', lname: 'کریمی', ...SECRET }, { id: 2, name: 'علیرضا', lname: 'رضایی', ...SECRET },
  { id: 3, name: 'بهرام', lname: 'نادری', ...SECRET },
  { id: 11, name: 'پخش', lname: 'نوین', ...SECRET }, { id: 12, name: 'چاپ', lname: 'آریا', ...SECRET },
];

function build({ payments = [], expenses = [], suppliers = [], allowed = true, forecast } = {}) {
  const ctx = vm.createContext({
    _teamCanSeeFinanceAmounts: () => allowed, _moneyCurrency: value => value || 'تومان',
    _daysUntil: due => (/^D-?\d+$/.test(due) ? Number(due.slice(1)) : 9999),
  });
  load(ctx, app, ['enDigits']);
  load(ctx, finance, ['chequeQueueRows']);
  load(ctx, ai, ['_buildChequeAdvisorPayload']);
  return ctx._buildChequeAdvisorPayload({
    rows: ctx.chequeQueueRows(payments, expenses, students), expenses, suppliers, currency: 'تومان',
    forecast: forecast || { cash: 20000000, lowest: {
      withoutUncertainReceipts: { amount: -30000000, date: 'D10' }, ifAllCollected: { amount: 5000000, date: 'D12' } } },
    dateText: value => (/^D/.test(value) ? dayText(Number(value.slice(1))) : value), dateAt: days => 'D' + days,
  });
}
const FULL = {
  payments: [
    receipt(1, 1, 60000000, 5, { sayad: 1 }), receipt(2, 1, 15000000, 40), receipt(3, 2, 25000000, -2),
    receipt(4, 1, 9000000, 3, { status: 2 }), receipt(5, 3, 8000000, 3, { status: 2 }),
    receipt(6, 2, 7000000, 9), receipt(7, 2, 1000000, 9, { status: 1 }),
    { ...receipt(8, 2, 999, 3), currency: 'USD' },
  ],
  expenses: [
    payment(21, 11, 62000000, 8), payment(22, 11, 10000000, 10), payment(23, 12, 5000000, 60),
    payment(24, 12, 7000000, 9, {}, { cheque_handoff: { payment_id: 6, status: 'pending' } }),
  ],
  // بدهی ۲۷ میلیونی چاپ آریا: ۵ میلیون چک پرداختی و ۷ میلیون چک واگذارشده دارد، پس ۱۵ میلیون بی‌پوشش می‌ماند.
  suppliers: [{ id: 11, name: 'پخش', lname: 'نوین', balance: 70000000 }, { id: 12, name: 'چاپ', lname: 'آریا', balance: 27000000 }],
};

test('payload carries only numbers, dates and codes: no name, phone, email, note or Sayad id', () => {
  const { summaryText, codeToName } = build(FULL);
  const letters = new RegExp(students.flatMap(row => [row.name, row.lname]).join('|') + '|محرمانه|secret|0912');
  assert.doesNotMatch(summaryText, letters);
  assert.doesNotMatch(summaryText, /\d{12,}/);
  for (const row of [...FULL.payments, ...FULL.expenses]) assert.ok(!summaryText.includes(row.cheque.sayad_id));
  assert.deepEqual(plain(codeToName), { C1: 'سارا کریمی', C2: 'علیرضا رضایی', C3: 'بهرام نادری', S1: 'چاپ آریا', S2: 'پخش نوین' });
  assert.equal(readChequeAdvisorRequest({ summary_text: summaryText }).summary_text, summaryText);
});

test('totals separate incoming, outgoing, handed-over, Sayad and bounced cheques', () => {
  const { summaryText, excluded } = build(FULL);
  assert.match(summaryText, /موجودی نقد فعلی: 20,000,000/);
  assert.match(summaryText, /دریافتی در جریان: 3 چک \| جمع 100,000,000 \| عقب‌افتاده: 1 چک \| جمع 25,000,000/);
  assert.match(summaryText, /پرداختی در جریان: 3 چک \| جمع 77,000,000/);
  assert.match(summaryText, /واگذارشده در جریان: 1 چک \| جمع 7,000,000/);
  assert.match(summaryText, /در انتظار صیاد[^\n]*: 1 چک \| جمع 60,000,000/);
  assert.match(summaryText, /چک برگشتی: 2 مورد/);
  assert.match(summaryText, new RegExp('بدون دریافتی‌های نامطمئن: منفی 30,000,000 \\| تاریخ: ' + dayText(10)));
  assert.match(summaryText, new RegExp('با وصول همه دریافتی‌ها: 5,000,000 \\| تاریخ: ' + dayText(12)));
  assert.equal(excluded, 1);
});

test('density compares outgoing with incoming per week, keeps the six busiest and ignores cheques past 90 days', () => {
  const { summaryText } = build(FULL);
  assert.ok(summaryText.includes(`از ${dayText(7)} تا ${dayText(13)}: پرداختی 2 چک | جمع 72,000,000 | دریافتی 0 چک | جمع 0 | کمبود نسبت به دریافتی 72,000,000`));
  const weekly = build({ expenses: [...Array.from({ length: 8 }, (_, i) => payment(i + 1, 11, (i + 1) * 1000, i * 7)),
    payment(50, 11, 9999999, 91), payment(51, 11, 500, -40), payment(52, 11, 8888888, 'x')] }).summaryText;
  const windows = weekly.split('\n').filter(line => /^از /.test(line));
  assert.equal(windows.length, 6);
  assert.ok(windows[0].startsWith('از ' + dayText(14)));
  const first = build({ expenses: [payment(1, 11, 500, -40), payment(2, 11, 700, 6)] }).summaryText;
  assert.ok(first.includes(`از ${dayText(0)} تا ${dayText(6)}: پرداختی 2 چک | جمع 1,200`));
});

test('concentration ranks customers by open share and keeps bounced history of others', () => {
  const { summaryText } = build(FULL);
  assert.match(summaryText, /C1: 2 چک باز \| جمع 75,000,000 \| سهم 75 درصد \| برگشتی 1/);
  assert.match(summaryText, /C2: 1 چک باز \| جمع 25,000,000 \| سهم 25 درصد \| برگشتی 0/);
  assert.match(summaryText, /C3: 0 چک باز \| جمع 0 \| سهم 0 درصد \| برگشتی 1/);
});

test('hand-over pairs match nearby amounts once, skip covered debt, overdue and own cheques', () => {
  const lines = build(FULL).summaryText.split('\n');
  const pairs = lines.slice(lines.indexOf('جفت‌های ممکن برای واگذاری چک دریافتی:') + 1);
  assert.deepEqual(pairs, [
    `چک C1 مبلغ 15,000,000 سررسید ${dayText(40)} برای S1، بابت مانده بدهی 15,000,000`,
    `چک C1 مبلغ 60,000,000 سررسید ${dayText(5)} برای S2، به‌جای چک پرداختی 62,000,000 سررسید ${dayText(8)}`,
  ]);
  const has = data => /جفت‌های ممکن/.test(build(data).summaryText);
  assert.equal(has({ payments: [receipt(1, 1, 100, 5)], expenses: [payment(2, 11, 100, 36)] }), false);
  assert.equal(has({ payments: [receipt(1, 1, 100, 5)], expenses: [payment(2, 11, 112, 6)] }), false);
  assert.equal(has({ payments: [receipt(1, 1, 100, -1)], expenses: [payment(2, 11, 100, 1)] }), false);
  assert.equal(has({ payments: [receipt(1, 11, 100, 5)], expenses: [payment(2, 11, 100, 5)] }), false);
  const many = { payments: [1, 2, 3, 4, 5].map(id => receipt(id, 1, id * 1000, 5)), expenses: [1, 2, 3, 4, 5].map(id => payment(id, 11, id * 1000, 5)) };
  assert.equal(build(many).summaryText.match(/^چک C1 /gm).length, 3);
});

test('payload is refused without finance access or without an open or bounced cheque', () => {
  assert.equal(build({ ...FULL, allowed: false }), null);
  assert.equal(build(), null);
  assert.equal(build({ payments: [receipt(1, 1, 100, 5, { status: 1 })] }), null);
  assert.ok(build({ payments: [receipt(1, 1, 100, 5, { status: 2 })] }));
});

const SAMPLE = 'موجودی 20,000,000 | کمترین مانده منفی 30,000,000 در 1405/10/15 | C1 سهم 75 درصد | S1';

test('request guard rejects phones, emails, 16-digit ids and any extra field', () => {
  for (const pii of ['09121112233', '۰۹۱۲۱۱۱۲۲۳۳', '0912 111 22 33', '0912-111-2233', '+989121112233', '00989121112233',
    'a.b@example.com', '1234567890123456', '۱۲۳۴ ۵۶۷۸ ۹۰۱۲ ۳۴۵۶', '1234-5678-9012-3456', 'IR120120000000001234567890']) {
    assert.throws(() => readChequeAdvisorRequest({ summary_text: SAMPLE + ' | ' + pii }), /pii_not_allowed/, pii);
  }
  assert.throws(() => readChequeAdvisorRequest({ summary_text: SAMPLE, codeToName: { C1: 'سارا' } }), /invalid_request/);
  for (const body of [null, 'x', []]) assert.throws(() => readChequeAdvisorRequest(body), /invalid_request|text_required/);
  for (const summary_text of ['', 'کوتاه', 5]) assert.throws(() => readChequeAdvisorRequest({ summary_text }), /text_required/);
  assert.throws(() => readChequeAdvisorRequest({ summary_text: 'م'.repeat(6001) }), /text_too_long/);
});

test('real amounts and dates are never mistaken for personal data', () => {
  let seed = 7;
  const next = () => (seed = seed * 48271 % 2147483647);
  for (let i = 0; i < 300; i++) {
    const amount = () => next() * (1 + next() % 90000);
    const { summaryText } = build({ payments: [receipt(1, 1, amount(), next() % 90), receipt(2, 2, 109123456789, 9)],
      expenses: [payment(3, 11, amount(), next() % 90)], forecast: { cash: -amount(), lowest: {
        withoutUncertainReceipts: { amount: amount(), date: 'D9' }, ifAllCollected: { amount: 0, date: 'D9' } } } });
    assert.doesNotThrow(() => readChequeAdvisorRequest({ summary_text: summaryText }), summaryText);
  }
});

const REPLY = {
  risk_level: 'medium', summary: 'کمترین مانده منفی ۳۰,۰۰۰,۰۰۰ در ۱۴۰۵/۱۰/۱۵ است.',
  bottlenecks: [{ title: 'کسری', detail: 'منفی 30,000,000' }],
  actions: [{ title: 'پیگیری C1', detail: 'سهم 75 درصد', priority: 'low' }, { title: 'واگذاری به S1', detail: 'بررسی کن', priority: 'high' }],
};
const parse = (patch = {}) => parseChequeAdvisorReply(JSON.stringify({ ...REPLY, ...patch }), { summary_text: SAMPLE });

test('reply is bounded, ordered by priority and checked for invented numbers and codes', () => {
  const good = parse();
  assert.equal(good.new_numbers, false);
  assert.deepEqual(good.actions.map(item => item.priority), ['high', 'low']);
  const invented = parse({ summary: 'کسری ۴۵,۰۰۰,۰۰۰ برای C9' });
  assert.equal(invented.new_numbers, true);
  assert.ok(invented.unknown_numbers.includes('45000000'));
  assert.deepEqual(invented.unknown_codes, ['C9']);
  // عدد ۱ در ورودی هست ولی کد C75 نیست.
  assert.equal(parse({ summary: 'مشتری C75' }).new_numbers, true);
  const many = Array.from({ length: 9 }, (_, i) => ({ title: 'م' + 'ا'.repeat(i), detail: 'شرح', priority: 'x' }));
  const bounded = parse({ bottlenecks: [...many, null, { title: 'بی‌شرح' }], actions: many });
  assert.equal(bounded.bottlenecks.length, 3);
  assert.equal(bounded.actions.length, 4);
  assert.equal(bounded.actions[0].priority, 'medium');
  assert.deepEqual(parse({ bottlenecks: null, actions: 'x' }).actions, []);
  for (const patch of [{ risk_level: 'extreme' }, { summary: '' }]) assert.throws(() => parse(patch), /ai_bad_answer/);
  assert.throws(() => parseChequeAdvisorReply('سلام', { summary_text: SAMPLE }), /ai_bad_answer/);
});

test('chequeAdvisor sends only the checked summary in JSON mode', async () => {
  const calls = [];
  const fake = { run: async (_user, input) => { calls.push(input); return { text: JSON.stringify(REPLY) }; } };
  await assert.rejects(() => chequeAdvisor(fake, {}, { summary_text: SAMPLE + ' 09121112233' }), /pii_not_allowed/);
  assert.equal(calls.length, 0);
  assert.equal((await chequeAdvisor(fake, {}, { summary_text: SAMPLE })).risk_level, 'medium');
  assert.equal(calls[0].feature, 'cheque_advisor');
  assert.equal(calls[0].json, true);
  assert.deepEqual(calls[0].messages, chequeAdvisorMessages({ summary_text: SAMPLE }));
  assert.equal(calls[0].messages[1].content, SAMPLE);
});

test('names replace codes only on the device and stay escaped', () => {
  const ctx = vm.createContext({ escapeHtml: value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;') });
  load(ctx, app, ['enDigits', 'fa']);
  load(ctx, ai, ['_chequeAdvisorText']);
  const names = { C1: 'سارا S1 <b>', S1: 'پخش 24' };
  assert.equal(ctx._chequeAdvisorText('C1 و S۱ و C9 و SC1 <i> 50', names),
    '<strong>سارا S1 &lt;b></strong> و <strong>پخش 24</strong> و C۹ و SC۱ &lt;i> ۵۰');
});

async function open({ consent = true, allowed = true, payload = { summaryText: 'خلاصه', codeToName: { C1: 'سارا' }, excluded: 0 }, ready = true } = {}) {
  const events = [];
  const out = { isConnected: true, innerHTML: '' };
  const ctx = vm.createContext({
    window: { _activeDBKey: 'a' }, console, _sbUser: null, _db: {}, _CASH_FORECAST_DOCUMENT_PARTS: ['staff'],
    document: { getElementById: () => out }, escapeHtml: String,
    _teamCanSeeFinanceAmounts: () => allowed, _aiConsent: async () => { events.push('consent'); return consent; },
    openModal: () => events.push('modal'), _tpEnsureExtra: async () => {}, _ensureDocumentParts: async () => {},
    _ensureCompleteBusinessParts: async keys => events.push('load:' + keys.join()), _tpPartLoaded: () => ready,
    canSeeChequeSuppliers: () => true, chequeQueueRows: () => [], chequeQueueDueDate: String, _suppliersForFinance: () => [],
    _cashForecast: days => { events.push('forecast:' + days); return {}; }, _mainCurrency: () => 'تومان',
    _buildChequeAdvisorPayload: () => payload, _goalAiErrorText: () => 'خطا', _chequeAdvisorHtml: () => 'نتیجه',
    _apiFetch: async (url, options) => { events.push(url, JSON.parse(options.body)); return { ok: true, json: async () => REPLY }; },
  });
  vm.runInContext('let _chequeAdvisorRun = 0;', ctx);
  load(ctx, ai, ['openChequeAdvisor']);
  await ctx.openChequeAdvisor();
  return { events: plain(events), html: out.innerHTML };
}

test('click flow: permission, consent, complete data, then only the anonymous summary', async () => {
  assert.deepEqual((await open({ allowed: false })).events, []);
  assert.deepEqual((await open({ consent: false })).events, ['consent']);
  const done = await open();
  assert.deepEqual(done.events, ['consent', 'modal', 'load:students,packages,payments,expenses,purchases,reminders',
    'forecast:90', '/api/ai/cheque-advisor', { summary_text: 'خلاصه' }]);
  assert.equal(done.html, 'نتیجه');
  const empty = await open({ payload: null });
  assert.ok(!empty.events.includes('/api/ai/cheque-advisor'));
  assert.match(empty.html, /فعلاً چک باز/);
  const partial = await open({ ready: false });
  assert.ok(!partial.events.some(event => /forecast|api/.test(event)));
  assert.match(partial.html, /تلاش دوباره/);
});

test('hand-over ids stay in the local map and never reach the summary', () => {
  const payments = [{ ...receipt(987654, 1, 60000000, 5), student_id: 1 }];
  const { summaryText, handoffs } = build({ payments, expenses: [{ ...payment(876543, 11, 62000000, 8) }] });
  assert.deepEqual(plain(handoffs), [{ customer: 'C1', supplier: 'S1', amount: '60,000,000', due: dayText(5), paymentId: 987654, supplierId: '11' }]);
  assert.doesNotMatch(summaryText, /987654|876543|paymentId|supplierId/);
  assert.match(fn(ai, 'openChequeAdvisor'), /JSON\.stringify\(\{ summary_text: payload\.summaryText \}\)/);
});

const PAIRS = [
  { customer: 'C1', supplier: 'S1', amount: '60,000,000', due: '1405/10/08', paymentId: 5, supplierId: '11' },
  { customer: 'C1', supplier: 'S1', amount: '9,000,000', due: '1405/10/20', paymentId: 6, supplierId: '11' },
  { customer: 'C1', supplier: 'S1', amount: '9,000,000', due: '1405/11/20', paymentId: 7, supplierId: '11' },
  { customer: 'C2', supplier: 'S2', amount: '60,000,000', due: '1405/10/08', paymentId: 8, supplierId: '12' },
];

test('hand-over button appears only for one exact cheque and supplier, and only with permission', () => {
  const ctx = vm.createContext({ escapeHtml: String });
  load(ctx, app, ['enDigits', 'fa']);
  load(ctx, ai, ['_chequeAdvisorText', '_chequeAdvisorHandoff', '_chequeAdvisorHtml']);
  const find = (title, detail = '') => ctx._chequeAdvisorHandoff({ title, detail }, PAIRS)?.paymentId;
  assert.equal(find('واگذاری چک C1 به S1', 'مبلغ ۶۰٬۰۰۰٬۰۰۰'), 5);
  assert.equal(find('خرج چک C2', 'مبلغ 60,000,000 برای S2'), 8);
  assert.equal(find('واگذاری چک C1 به S1', 'مبلغ 9,000,000 سررسید ۱۴۰۵/۱۱/۲۰'), 7);
  for (const [title, detail] of [
    ['واگذاری چک C1 به S1', 'بدون مبلغ'], ['واگذاری چک C1 به S1', 'مبلغ 9,000,000'], ['واگذاری چک C1 به S1', 'مبلغ 61,000,000'],
    ['واگذاری چک C1 به S2', 'مبلغ 60,000,000'], ['واگذاری چک C1 و C2 به S1', 'مبلغ 60,000,000'], ['واگذاری چک C1', 'مبلغ 60,000,000'],
    ['واگذاری چک C11 به S1', 'مبلغ 60,000,000'], ['پیگیری C1 و S1', 'مبلغ 60,000,000'],
  ]) assert.equal(find(title, detail), undefined, title + detail);

  const body = { risk_level: 'low', summary: 'x', bottlenecks: [],
    actions: [{ title: 'واگذاری چک C1 به S1', detail: 'مبلغ 60,000,000', priority: 'high' }, { title: 'پیگیری صیاد', detail: 'y', priority: 'low' }] };
  const html = allowed => { ctx.canWriteChequeSuppliers = () => allowed; return ctx._chequeAdvisorHtml(body, { codeToName: {}, handoffs: PAIRS, excluded: 0 }); };
  assert.equal(html(true).match(/🔄 باز کردن فرم واگذاری/g).length, 1);
  assert.match(html(true), /onclick="openChequeAdvisorHandoff\(5, 11\)"/);
  assert.doesNotMatch(html(false), /openChequeAdvisorHandoff/);
});

test('hand-over button closes the analysis and opens the existing form without saving', async () => {
  const run = async (cheque, allowed = true) => {
    const calls = [];
    const db = { payments: [{ id: 5, cheque }], expenses: [] };
    const ctx = vm.createContext({ _db: db, canWriteChequeSuppliers: () => allowed, showToast: () => calls.push('toast'),
      closeModal: () => calls.push('close'), openChequeHandoff: async (...args) => calls.push(args) });
    load(ctx, finance, ['eligibleChequeHandoffs']);
    load(ctx, ai, ['openChequeAdvisorHandoff']);
    const before = JSON.stringify(db);
    await ctx.openChequeAdvisorHandoff(5, 11);
    assert.equal(JSON.stringify(db), before);
    return plain(calls);
  };
  assert.deepEqual(await run({ status: 0 }), ['close', [5, 11]]);
  assert.deepEqual(await run({ status: 1 }), ['toast']);
  assert.deepEqual(await run({ status: 0, handoff_status: 'pending' }), ['toast']);
  assert.deepEqual(await run({ status: 0 }, false), []);
});

test('privacy page explains the cheque analysis and cheque reading', () => {
  const html = read('privacy.html');
  assert.match(html, /«تحلیل هوشمند چک‌ها»[^<]*خلاصهٔ بی‌نام[^<]*بدون نام اشخاص، شماره تماس و شناسهٔ صیادی/);
  assert.match(html, /خواندن چک از روی عکس یا پیامک[^<]*همان تصویر یا متن، با تأیید خودتان/);
});

test('route, button gates, privacy note and read-only flow are wired', () => {
  assert.match(read('backend/routes/ai.js'), /post\('\/cheque-advisor', auth, handle\(req => chequeAdvisor\(ai, req\.user, req\.body\)\)\)/);
  assert.match(app, /'openChequeAdvisor'[^\]]*\]\.forEach\(name => _tpLazyFor\('app-ai\.js', name\)\)/);
  assert.match(fn(finance, 'renderChequeQueue'),
    /_teamCanSeeFinanceAmounts\(\) \? `<button[^`]*data-ai-text\$\{_aiTextHidden\(\)\} onclick="openChequeAdvisor\(\)"/);
  const flow = ai.slice(ai.indexOf('let _chequeAdvisorRun'));
  assert.match(flow, /نام اشخاص، شماره تماس و شناسه صیادی به هوش مصنوعی ارسال نشده است\./);
  assert.doesNotMatch(flow, /_save\(|_syncToServer|_enqueueDurable|\.add\(|\.update\(|localStorage/);
});

test('advisor styles use logical properties', () => {
  const rules = read('app.css').match(/^\.cheque-advisor[^{]*\{[^}]+\}/gm).join('\n');
  assert.match(rules, /padding-inline:/);
  assert.match(rules, /\.cheque-advisor-btn\[hidden\]/);
  assert.doesNotMatch(rules, /\b(?:left|right)\b/);
});
