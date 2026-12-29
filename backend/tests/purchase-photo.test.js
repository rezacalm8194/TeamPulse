// عکس فاکتور در فرم خرید از تأمین‌کننده: فروشنده جدا پرسیده می‌شود و ردیف مشکوک جلوی ذخیره خرید را می‌گیرد.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { invoicePhoto } = require('../utils/aiInvoicePhoto');
const { QUERY_PROMPT } = require('../utils/aiGuideQuery');
const { TP_GUIDE } = require('../../app-guide.js');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const ai = read('app-ai.js');
const sup = read('app-suppliers.js');
const fn = (source, name) => source.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?\\n\\}`, 'm'))[0];
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]).toString('base64');

async function ask(mode) {
  let prompt = '';
  const service = { run: async (user, input) => {
    prompt = input.messages[0].content[0].text;
    return { text: JSON.stringify({ is_invoice: true, currency: 'rial', seller: ' پخش\u200f  البرز ', customer: 'فروشگاه من', lines: [{ name: 'کیک', quantity: '1', unit_price: '10', total: '10' }] }) };
  } };
  return { invoice: (await invoicePhoto(service, { id: 'u' }, { image: JPEG, mode })()).invoice, prompt: () => prompt };
}

test('only the purchase form asks for the seller; reading a sales invoice is unchanged', async () => {
  const purchase = await ask('purchase');
  assert.match(purchase.prompt(), /"seller":""/);
  assert.match(purchase.prompt(), /- seller: نام فروشنده/);
  assert.equal(purchase.invoice.seller, 'پخش البرز');
  for (const mode of [undefined, 'x']) assert.doesNotMatch((await ask(mode)).prompt(), /seller/);
  assert.match(fn(ai, 'readInvoicePhoto'), /photo\.kind === 'purchase' \? \{ mode: 'purchase' \} : \{\}/);
});

test('a marked row stops the purchase from being saved', async () => {
  const calls = [];
  const values = { 'sp-supplier': '9', 'sp-total': '100' };
  let marked = { scrollIntoView: () => calls.push('scroll') };
  const c = vm.createContext({
    document: { getElementById: id => ({ value: values[id] || '' }), querySelector: selector => (selector === '#sp-items .sp-photo-check' ? marked : null) },
    _db: { purchases: [] }, _isSupplierAvailableForEntry: () => true, readCalendarDateField: () => '1405/10/08', _readSupplierPurchaseItems: () => [],
    _mainCurrency: () => 'تومان', _clearOpenPurDraft() {}, closeModal() {}, currentPage: '', renderPage() {}, _paymentsTab: '',
    window: { api: { purchases: { add: async () => { calls.push('add'); return { id: 1 }; } } } }, showToast: (text, kind) => calls.push(kind),
  });
  vm.runInContext(fn(sup, 'saveSupplierPurchase'), c);
  await c.saveSupplierPurchase(null);
  assert.deepEqual(calls, ['scroll', 'warning']);
  marked = null;
  await c.saveSupplierPurchase(null);
  assert.ok(calls.includes('add'));
});

test('a different unit on paper is flagged; the date without a year is the latest past one', () => {
  const c = vm.createContext({ _pkgTypeUnitLabel: type => type.u, todayJalali: () => [1405, 10, 8], jMonthLength: () => 30, formatJalali: (...date) => date.join('/') });
  vm.runInContext([fn(app, '_invoiceSearchKey'), fn(ai, '_purchasePhotoUnitIssue'), fn(ai, '_invoicePhotoDate')].join('\n'), c);
  assert.match(c._purchasePhotoUnitIssue({ unit: 'کارتن' }, { u: 'عدد' }), /«کارتن».*«عدد»/);
  for (const [unit, own] of [['دانه', 'عدد'], ['كيلوگرم', 'کیلو'], ['', 'عدد'], ['متر', '']]) assert.equal(c._purchasePhotoUnitIssue({ unit }, { u: own }), '', unit);
  assert.equal(c._purchasePhotoUnitIssue({ unit: 'کارتن' }, null), '');
  assert.deepEqual([c._invoicePhotoDate({ year: null, month: 11, day: 2 }), c._invoicePhotoDate({ year: null, month: 9, day: 2 }), c._invoicePhotoDate({ year: 1405, month: 13, day: 1 }), c._invoicePhotoDate(null)],
    ['1404/11/2', '1405/9/2', '', '']);
});

test('photo rows keep their own price and their warning after the app is reopened; new products get no sale price', () => {
  assert.match(fn(sup, '_refreshSupplierPurchaseItems'), /if \(!row\.dataset\.photo && \(!Number\(price\.value\)/);
  assert.match(fn(sup, '_capturePurDraft'), /row\.dataset\.photo \? \{ photo: true, check:/);
  assert.match(fn(sup, '_applyPurDraft'), /item\.check\?\.length\) _markPurchasePhotoRow/);
  assert.match(fn(ai, 'addPurchasePhotoProducts'), /label: name, price: 0,/);
  const section = ai.split('// ── عکس فاکتور در فرم خرید از تأمین‌کننده ──')[1].split('// ── سنجش مدل‌ها')[0];
  assert.doesNotMatch(section, /purchases\.(?:add|update)|saveSupplierPurchase\(|_syncToServer/);
  const topic = TP_GUIDE.find(row => row.id === 'ai-purchase-photo');
  assert.deepEqual([topic.ai, topic.mod], ['image', 'suppliers']);
  assert.ok(QUERY_PROMPT.includes(`«${topic.title}»`));
});
