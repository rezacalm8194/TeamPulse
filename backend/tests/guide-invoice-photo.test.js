// عکس فاکتور در دستیار هوشمند: دسترسی، پیش‌نمایش، لغو، خطا، کارت نتیجه و انتقال به همان فرم فاکتور.
// جواب خواندن عکس ساختگی است؛ دقت مدل واقعی اینجا سنجیده نمی‌شود.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseInvoiceReply } = require('../utils/aiInvoicePhoto');
const { QUERY_PROMPT } = require('../utils/aiGuideQuery');
const { TP_GUIDE } = require('../../app-guide.js');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const ai = read('app-ai.js');
const guide = read('app-guide.js');
const css = read('app.css');
const fn = (source, name) => source.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?\\n\\}`, 'm'))[0];
const constant = (source, name) => source.match(new RegExp(`^const ${name} = \\{[\\s\\S]*?\\n\\};`, 'm'))[0];
const URL_DATA = 'data:image/jpeg;base64,SECRETPHOTO';
const invoice = data => parseInvoiceReply(JSON.stringify({ is_invoice: true, currency: 'rial', total: '2000000',
  customer: 'مریم احمدی', number: '98', date: '1405/10/02', lines: [{ name: 'کیک', quantity: '2', unit_price: '1000000', total: '2000000' }], ...data }));

function runtime({ perms = null, modules = {}, image = true, guideOn = true, admin = false, job, consent = true } = {}) {
  const calls = [];
  const elements = {};
  const element = id => elements[id] ||= { id, value: '', hidden: false, innerHTML: '', textContent: '', focus() {}, setAttribute() {}, querySelector: () => null };
  for (const id of ['tp-guide-q', 'tp-guide-send', 'tp-guide-attach', 'tp-guide-photo', 'tp-guide-chat']) element(id);
  const context = vm.createContext({
    console: { ...console, warn() {} }, META: {}, _db: {}, Event, setTimeout, setInterval, clearInterval,
    escapeHtml: vm.runInNewContext(`(${fn(app, 'escapeHtml')})`), faDigits: value => String(value).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]), fa: String,
    fmt: value => Number(value).toLocaleString('en'), _entityWordPlain: () => 'مشتری', _mainCurrency: () => 'تومان',
    _isTeamGuest: () => !!perms, _teamPerm: key => !perms || perms.includes(key), _teamCan: key => !perms || perms.includes(key),
    _moduleEnabled: key => modules[key] !== false, _teamAccessSession: () => null, _sbUser: { id: 'u' }, _auth: { isAdmin: () => admin },
    _voiceSessions: new Map(), _tpEnsureChunk: async () => {}, _aiConsent: async () => { calls.push(['consent']); return consent; },
    _aiJob: async (url, data, alive) => { calls.push(['job', url, data]); return job(alive); },
    _shrinkPhoto: async () => URL_DATA,
    openInvoiceFromPhoto: async data => { calls.push(['form', data]); return true; },
    window: {}, document: { getElementById: id => elements[id] || null, querySelector: () => null, addEventListener() {}, removeEventListener() {} },
    showToast: message => calls.push(['toast', message]),
  });
  vm.runInContext([fn(app, '_tpSearchNormalize'), constant(ai, 'AI_ERRORS'), constant(ai, 'PHOTO_ISSUES'), fn(ai, '_aiErrorText'),
    fn(ai, '_invoicePhotoErrorText'), fn(ai, '_invoicePhotoIssueTexts'), guide].join('\n'), context);
  const run = source => vm.runInContext(source, context);
  run(`_tpGuideAi = { text: true, image: ${image}, guide: ${guideOn}, speech: false }; _tpGuidePaintPhoto()`);
  return { run, calls, elements, last: () => run('_tpGuideTurns().at(-1)'), html: () => elements['tp-guide-chat'].innerHTML,
    attach: () => run("_tpGuideAttach({ type: 'image/png' })"), named: name => calls.filter(call => call[0] === name) };
}
const good = data => async () => ({ ok: true, status: 200, body: { invoice: invoice(data) } });
const bad = (error, status = 502, detail) => async () => ({ ok: false, status, body: { error, detail } });

test('the button needs image reading and at least one supported photo section/permission', () => {
  const hidden = options => runtime(options).elements['tp-guide-attach'].hidden;
  assert.equal(hidden({}), false);
  assert.equal(hidden({ perms: ['payments'] }), false);
  assert.equal(hidden({ image: false }), true);
  assert.equal(hidden({ modules: { invoices: false, suppliers: false, dashboard: false } }), true);
  assert.equal(hidden({ perms: ['todolist'] }), true);
});

test('an attached photo is previewed, can be removed, and is sent without any text', async () => {
  const r = runtime({ guideOn: false, job: good() });
  assert.equal(r.elements['tp-guide-send'].hidden, true);
  await r.attach();
  assert.equal(r.elements['tp-guide-send'].hidden, false);
  assert.match(r.elements['tp-guide-photo'].innerHTML, /<img[\s\S]*عکس ذخیره نمی‌شود؛ اگر اطلاعات خصوصی دارد ببُر[\s\S]*aria-label="حذف عکس"/);
  r.run('tpGuidePhotoRemove()');
  assert.deepEqual([r.elements['tp-guide-photo'].hidden, r.elements['tp-guide-send'].hidden], [true, true]);
  await r.attach();
  await r.run('tpGuideSend()');
  assert.deepEqual(r.calls.map(call => call[0]), ['consent', 'job']);
  assert.equal(r.named('job')[0][1], '/invoice-photo');
  assert.equal(JSON.stringify(r.named('job')[0][2]), JSON.stringify({ image: URL_DATA }));
  assert.equal(r.last().state, 'photo');
  assert.equal(r.elements['tp-guide-photo'].hidden, true);
});

test('nothing leaves the device without consent and the photo stays attached', async () => {
  const r = runtime({ consent: false, job: good() });
  await r.attach();
  await r.run('tpGuideSend()');
  assert.equal(r.named('job').length, 0);
  assert.equal(r.elements['tp-guide-photo'].hidden, false);
  await r.run("_tpGuideAttach({ type: 'application/pdf' })");
  assert.match(r.named('toast')[0][1], /فقط عکس/);
});

test('the picture itself is never written into the conversation or sent with later questions', async () => {
  const r = runtime({ job: good() });
  await r.attach();
  r.elements['tp-guide-q'].value = 'مال دیروز است';
  await r.run('tpGuideSend()');
  assert.doesNotMatch(JSON.stringify(r.run('_tpGuideChat')), /SECRETPHOTO/);
  assert.match(r.last().q, /^📷 عکس فاکتور\nمال دیروز است$/);
  assert.match(r.html(), /متنی که کنارش نوشتی به فرم نمی‌رود/);
  assert.doesNotMatch(fn(guide, '_tpGuideAskPhoto') + fn(guide, '_tpGuideAttach'), /localStorage|sessionStorage/);
  // تاریخچه‌ای که با سؤال بعدی می‌رود فقط جواب‌های راهنما (ok) است؛ نام خریدار در آن نیست.
  assert.match(fn(guide, 'tpGuideAsk'), /turn\.state === 'ok' && turn\.a/);
});

test('while reading, a timer and a cancel button are shown; a late answer after cancel is ignored', async () => {
  let finish, alive;
  const r = runtime({ job: live => { alive = live; return new Promise(resolve => { finish = resolve; }); } });
  await r.attach();
  const sending = r.run('tpGuideSend()');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.match(r.html(), /در حال خواندن عکس فاکتور…[\s\S]*tp-guide-photo-time[\s\S]*ثانیه[\s\S]*tpGuidePhotoCancel\(0\)[\s\S]*لغو/);
  assert.equal(alive(), true);
  r.run('tpGuidePhotoCancel(0)');
  assert.equal(alive(), false);
  finish(await good()());
  await sending;
  assert.deepEqual([r.last().state, r.last().a], ['info', 'لغو شد؛ چیزی ثبت نشد.']);
});

test('errors use the shared Persian texts, with details only for the site admin, and can be retried', async () => {
  const text = async (options, job) => { const r = runtime({ ...options, job }); await r.attach(); await r.run('tpGuideSend()'); return [r.last().error, r]; };
  assert.equal((await text({}, bad('not_an_invoice')))[0], 'در این عکس فاکتور یا فهرست کالا دیده نشد.');
  assert.match((await text({}, bad('no_invoice_lines')))[0], /هیچ ردیف کالایی/);
  assert.match((await text({}, bad('daily_limit', 429)))[0], /سقف روزانه/);
  assert.equal((await text({}, bad(undefined, 413)))[0], 'حجم عکس زیاد است.');
  assert.doesNotMatch((await text({}, bad('provider_auth', 502, 'HTTP 401')))[0], /کلید|401/);
  assert.match((await text({ admin: true }, bad('provider_auth', 502, 'HTTP 401')))[0], /کلید[\s\S]*401/);
  let n = 0;
  const [, r] = await text({}, () => (n++ ? good()() : bad('provider_timeout')()));
  assert.match(r.html(), /دوباره بخوان/);
  await r.run('tpGuideRetry()');
  assert.deepEqual([r.run('_tpGuideTurns().length'), r.last().state, r.named('job')[1][2].image], [1, 'photo', URL_DATA]);
});

test('the card summarises the invoice and names the rows that need checking', async () => {
  const lines = [{ name: 'کیک<b>', quantity: '2', unit_price: '1000000', total: '2000000' }, { name: 'نان', quantity: '', unit_price: '500', total: '' },
    ...Array.from({ length: 5 }, (_, n) => ({ name: 'کالا' + n, quantity: '1', unit_price: '100', total: '100' }))];
  const r = runtime({ job: good({ lines, total: '9000000' }) });
  await r.attach();
  await r.run('tpGuideSend()');
  const html = r.html();
  for (const part of [/مریم احمدی/, /۱۴۰۵\/۱۰\/۲/, /۹۸/, /7 قلم/, /9,000,000 ریال/, /در فرم: 900,000 تومان/, /و 2 قلم دیگر/,
    /جمع ردیف‌ها 2,000,500 ریال می‌شود، ولی پایین عکس 9,000,000 ریال/, /ردیف 2 \(نان\): تعداد خوانده نشد/, /هنوز چیزی ثبت نشده/]) assert.match(html, part);
  assert.doesNotMatch(html, /کیک<b>|tpGuidePhotoUnit/);
});

test('an unknown currency must be chosen first; the form gets the same data and nothing is saved', async () => {
  const r = runtime({ job: good({ currency: 'unknown' }) });
  await r.attach();
  await r.run('tpGuideSend()');
  assert.match(r.html(), /tpGuidePhotoUnit\(0,'toman'\)[\s\S]*tpGuidePhotoUnit\(0,'rial'\)/);
  await r.run('tpGuidePhotoOpen(0)');
  assert.equal(r.named('form').length, 0);
  assert.match(r.named('toast')[0][1], /تومان است یا ریال/);
  r.run("tpGuidePhotoUnit(0, 'rial')");
  await r.run('tpGuidePhotoOpen(0)');
  const [, data] = r.named('form')[0];
  assert.deepEqual([data.url, data.unit, data.invoice === r.last().photo.invoice], [URL_DATA, 'rial', true]);
  assert.match(r.html(), /دوباره ثبت نکن/);
});

test('the assistant fills the invoice form with the same code as the form itself', async () => {
  const events = [];
  const box = { hidden: true };
  const context = vm.createContext({ document: { getElementById: () => box }, _invoicePhoto: null,
    openInvoiceForm: async (...args) => events.push(['open', ...args]),
    _fillInvoiceFromPhoto: async unit => events.push(['fill', unit, context._invoicePhoto]), _persistOpenInvDraft: () => events.push(['draft']) });
  vm.runInContext(fn(ai, 'openInvoiceFromPhoto'), context);
  assert.equal(await context.openInvoiceFromPhoto({ url: 'u', invoice: { lines: [] }, unit: 'rial' }), true);
  assert.equal(JSON.stringify(events[0]), JSON.stringify(['open', '', false, false, '', {}]));
  // unit خالی یعنی اولین پر شدن فرم؛ box یعنی عکس مال همین فرم است.
  assert.deepEqual([events[1][1], events[1][2].unit, events[1][2].box === box, events[2][0], box.hidden], ['rial', '', true, 'draft', false]);
  const section = guide.split('// ── عکس در نوار چت دستیار هوشمند')[1].split('// ── دستورها:')[0];
  assert.doesNotMatch(section, /saveInvoiceForm|_syncToServer|addInvoiceLine/);
  assert.equal((ai.match(/عکس خوانده نشد\. کمی بعد امتحان کن یا دستی وارد کن\./g) || []).length, 1);
});

test('camera, gallery, paste and drop are wired; the guide and the server prompt know the feature', () => {
  assert.match(guide, /tpGuidePhotoPick\(true\)[\s\S]*گرفتن عکس با دوربین[\s\S]*tpGuidePhotoPick\(false\)[\s\S]*انتخاب عکس از دستگاه\/گالری/);
  assert.match(fn(guide, 'tpGuidePhotoPick'), /_choosePhotos\(false, camera\)/);
  assert.match(ai, /setAttribute\('capture', 'environment'\)/);
  for (const type of ['paste', 'dragover', 'drop']) assert.match(fn(guide, '_tpGuideBindPhoto'), new RegExp(`addEventListener\\('${type}'`));
  const topic = TP_GUIDE.find(row => row.id === 'ai-invoice-photo');
  assert.deepEqual([topic.ai, topic.mod, topic.page], ['image', 'invoices', 'payments']);
  assert.ok(QUERY_PROMPT.includes(`«${topic.title}»`));
  const block = css.split('/* عکس فاکتور در نوار چت */')[1].split('.tp-guide-ask .voice-mic-btn:not')[0];
  assert.doesNotMatch(block, /(?:^|[\s;{-])(?:left|right)\s*:/);
});
