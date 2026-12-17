// خواندن فاکتور از عکس: کنترل حسابی پاسخ مدل. عددها از فاکتورهای واقعی‌اند؛ نام افراد ندارند.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { invoicePhoto, parseInvoiceReply, readImage } = require('../utils/aiInvoicePhoto');

const code = expected => error => error.code === expected;
const row = (name, quantity, unit_price, total, more = {}) => ({ name, quantity, unit_price, total, ...more });
const parse = data => parseInvoiceReply(JSON.stringify({ is_invoice: true, currency: 'rial', ...data }));

test('a clean printed invoice passes with no flags', () => {
  const result = parse({ customer: 'مشتری عمومی', number: '98', date: '۱۴۰۵/۰۸/۲۶', total: '1018100000', lines: [
    row('پیچ ۱/۵', '7500', '20000', '150000000'), row('پیچ ۲', '5000', '24000', '120000000'), row('پیچ ۳', '4000', '38000', '152000000'),
    row('پیچ ۵', '3000', '72800', '218400000'), row('پیچ ۶', '2250', '98000', '220500000'), row('پیچ ۱۰', '600', '100000', '60000000'), row('پیچ ۷', '900', '108000', '97200000')] });
  assert.equal(result.computed, 1018100000);
  assert.deepEqual(result.issues, []);
  assert.ok(result.lines.every(line => !line.issues.length));
  assert.deepEqual(result.date, { year: 1405, month: 8, day: 26 });
});

test('handwritten shorthand prices are scaled only when the row total agrees', () => {
  const result = parse({ currency: 'toman', date: '9/24', total: '4370000', lines: [
    row('چیزکیک', '3', '320', '960000'), row('کیک', '3', '370', '1110000'), row('کیک روتی', '3', '200', '600000'), row('کیک اسفنجی', '1', '1700', '1700000')] });
  assert.deepEqual(result.lines.map(l => l.unit_price), [320000, 370000, 200000, 1700000]);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.date, { year: null, month: 9, day: 24 });
  assert.equal(parse({ lines: [row('الف', '3', '370', '1110')] }).lines[0].unit_price, 370);
});

test('an arithmetic mistake on the paper itself is flagged, not silently fixed', () => {
  const result = parse({ currency: 'toman', total: '2480000', lines: [
    row('کیک', '3', '370', '1100000'), row('تیرامیسو', '2', '390', '780000'), row('مارکیک', '2', '300', '600000')] });
  assert.deepEqual(result.lines.map(l => l.issues), [['total'], [], []]);
  assert.equal(result.computed, 2490000);
  assert.deepEqual(result.issues, ['total']);
});

test('a row discount repeated in the footer is not subtracted twice', () => {
  const lines = [row('روغن‌دان', '10', '3890000', '36955000', { discount: '1945000', discount_percent: '5' }), row('کمان اره', '5', '580000', '2900000')];
  const result = parse({ lines, discount: '1945000', total: '39855000' });
  assert.deepEqual([result.discount, result.computed, result.issues], [0, 39855000, []]);
  assert.equal(parse({ lines: [row('الف', '10', '1000', '9500', { discount_percent: '5' })], total: '9500' }).lines[0].discount, 500);
  const footer = parse({ lines: [row('الف', '2', '1000', '2000')], discount: '200', total: '1800' });
  assert.deepEqual([footer.discount, footer.issues], [200, []]);
});

test('misread digits, missing values and a skipped row are visible', () => {
  const misread = parse({ total: '2900', lines: [row('الف', '5', '550', '2900')] });
  assert.deepEqual(misread.lines[0].issues, ['total']);
  const missing = parse({ lines: [row('الف', '', '100', ''), row('ب', '2', '', '500'), row('', '1', '10', '10'), row('ج', '3', '', '')] });
  assert.deepEqual(missing.lines.map(l => l.issues), [['quantity'], ['price_from_total'], ['name'], ['unit_price']]);
  assert.deepEqual([missing.lines[0].quantity, missing.lines[1].unit_price], [null, 250]);
  assert.deepEqual(missing.issues, ['no_total']);
  assert.deepEqual(parse({ total: '300', lines: [row('الف', '1', '100', '100')] }).issues, ['total']);
});

test('hostile or malformed replies end in one clear error or safe values', () => {
  for (const bad of ['', 'سلام', '[]', '{"lines":5}']) assert.throws(() => parseInvoiceReply(bad), code('ai_bad_answer'), bad);
  assert.throws(() => parse({ is_invoice: false }), code('not_an_invoice'));
  assert.throws(() => parse({ lines: [{}, null] }), code('no_invoice_lines'));
  const odd = parse({ currency: 'usd', date: 'x', lines: [row('الف'.repeat(200), '-3', 1e30, 'NaN')] });
  assert.equal(odd.currency, 'unknown');
  assert.equal(odd.date, null);
  assert.equal(odd.lines[0].name.length, 120);
  assert.deepEqual([odd.lines[0].quantity, odd.lines[0].unit_price], [null, null]);
  const many = parse({ lines: Array.from({ length: 250 }, () => row('الف', '1', '1', '1')) });
  assert.deepEqual([many.lines.length, many.issues.includes('too_many_lines')], [200, true]);
});

test('only real jpeg, png or webp data is sent, and the picture goes out once', async () => {
  const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]).toString('base64');
  assert.equal(readImage({ image: jpeg }), jpeg);
  for (const bad of ['https://a.com/x.jpg', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,' + jpeg.split(',')[1]]) assert.throws(() => readImage({ image: bad }), code('invalid_image'));
  assert.throws(() => readImage({}), code('image_required'));
  assert.throws(() => readImage({ image: 'x'.repeat(6e6) }), code('image_too_large'));
  const calls = [];
  const ai = { run: async (user, input) => { calls.push(input); return { text: '{"lines":[{"name":"الف","quantity":1,"unit_price":5,"total":5}],"total":5}' }; } };
  assert.throws(() => invoicePhoto(ai, { id: 'u' }, { image: 'x' }), code('invalid_image'));
  const { invoice } = await invoicePhoto(ai, { id: 'u' }, { image: jpeg })();
  assert.equal(invoice.lines.length, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].kind, 'image');
  assert.equal(calls[0].messages[0].content[1].image_url.url, jpeg);
});

test('a slow reading runs in the background and belongs to its owner', async () => {
  const { createAiJobs } = require('../utils/aiJobs');
  const clock = { now: 0 };
  const jobs = createAiJobs({ now: () => clock.now });
  let finish;
  const { job } = jobs.start('u', () => new Promise(resolve => { finish = resolve; }));
  await Promise.resolve();
  assert.deepEqual(jobs.read('u', job), { running: true });
  assert.throws(() => jobs.read('other', job), code('job_not_found'));
  finish({ invoice: 1 });
  await new Promise(setImmediate);
  assert.deepEqual(jobs.read('u', job), { running: false, invoice: 1 });
  const failed = jobs.start('u', async () => { throw Object.assign(new Error('x'), { code: 'provider_timeout' }); });
  await new Promise(setImmediate);
  assert.throws(() => jobs.read('u', failed.job), code('provider_timeout'));
  clock.now = 11 * 60 * 1000;
  for (let i = 0; i < 3; i++) jobs.start('u', () => new Promise(() => {}));
  assert.throws(() => jobs.read('u', job), code('job_not_found'));
  assert.throws(() => jobs.start('u', () => 1), code('too_many_jobs'));
  jobs.start('other', () => 1);
});

test('the photo only fills the form; finalising stays with the user', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
  const source = read('app-ai.js');
  assert.doesNotMatch(source, /saveInvoiceForm|_requestInvoiceAction|_db\.invoices/);
  assert.match(read('app.js'), /invoice-photo-check'\)\);\s+if \(unchecked\)/);
});

test('the amount in words is read strictly', () => {
  const { amountInWords } = require('../utils/aiInvoicePhoto');
  for (const [text, amount, unit] of [
    ['دو میلیون و چهارصد و هشتاد هزار تومان', 2480000, 'toman'], ['دومیلیون', null], ['چهار میلیون و سیصد و هفتاد هزارتومان', 4370000, 'toman'],
    ['دویست و نود و چهار میلیون و هشتصد و هشتاد هزار و چهارصد ریال', 294880400, 'rial'], ['هزار و صد', 1100, ''], ['سه صد هزار', 300000, ''],
    ['پانصد و هفتاد و شش ميليون و هشت‌صد و بيست هزار ريال', 576820000, 'rial'], ['یک میلیارد و هجده میلیون', 1018000000, ''], ['', null], ['constructor', null], ['دو میلیون و ؟', null],
  ]) assert.deepEqual(amountInWords(text), amount === null ? null : { amount, unit }, text);
});

test('a zero lost from every amount is caught by the words, and words repair a misread total', () => {
  const lines = [row('تیرامیسو', '2', '39000', '78000'), row('مارکیک', '2', '30000', '60000')];
  const lost = parse({ currency: 'toman', total: '138000', total_words: 'یک میلیون و سیصد و هشتاد هزار تومان', lines });
  assert.deepEqual([lost.issues, lost.total, lost.total_words], [['words'], 138000, 1380000]);
  const digit = parse({ currency: 'toman', total: '188000', total_words: 'صد و سی و هشت هزار تومان', lines });
  assert.deepEqual([digit.issues, digit.total], [[], 138000]);
  assert.deepEqual(parse({ currency: 'toman', total: '', total_words: 'صد و سی و هشت هزار تومان', lines }).issues, []);
  assert.deepEqual(parse({ currency: 'rial', total: '138000', total_words: 'سیزده هزار و هشتصد تومان', lines }).issues, []);
  assert.deepEqual(parse({ currency: 'toman', total: '138000', total_words: 'ناخوانا', lines }).issues, []);
});

test('every handwritten row waits for the user even when all sums agree', () => {
  const lines = [row('الف', '2', '39000', '78000'), row('ب', '1', '60000', '60000')];
  const hand = parse({ handwritten: true, currency: 'toman', total: '138000', total_words: 'صد و سی و هشت هزار تومان', lines });
  assert.deepEqual([hand.handwritten, hand.issues, hand.lines.map(l => l.issues)], [true, [], [['handwritten'], ['handwritten']]]);
  const printed = parse({ total: '138000', lines });
  assert.deepEqual([printed.handwritten, printed.lines.map(l => l.issues)], [false, [[], []]]);
});
