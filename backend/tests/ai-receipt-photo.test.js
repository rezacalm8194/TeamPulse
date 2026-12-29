'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  receiptPhoto,
  parseReceiptPhotoReply,
  parseAmount,
  parseJalaliDate,
  parseTrackingCode,
} = require('../utils/aiReceiptPhoto');

const VALID_PNG = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');

test('parseReceiptPhotoReply: converts rial receipt to toman and extracts all fields', () => {
  const reply = JSON.stringify({
    is_receipt: true,
    amount_raw: '25,000,000',
    amount_unit: 'rial',
    date: '۱۴۰۵/۱۰/۰۸',
    time: '۱۴:۳۵',
    method: 'کارت‌به‌کارت',
    payer_name: 'مریم رضایی',
    receiver_name: 'فروشگاه تیم‌پالس',
    bank: 'ملت',
    tracking_code: '۱۲۳۴۵۶۷۸۹۰',
    direction_hint: 'in',
    note: 'بابت قسط دی‌ماه',
    confidence: 'high',
    warnings: [],
  });
  const parsed = parseReceiptPhotoReply(reply, 'تومان');
  assert.equal(parsed.amount_raw, 25000000);
  assert.equal(parsed.amount_unit, 'rial');
  assert.equal(parsed.amount, 2500000);
  assert.equal(parsed.date, '1405/10/08');
  assert.equal(parsed.time, '14:35');
  assert.equal(parsed.method, 'کارت‌به‌کارت');
  assert.equal(parsed.payer_name, 'مریم رضایی');
  assert.equal(parsed.receiver_name, 'فروشگاه تیم‌پالس');
  assert.equal(parsed.bank, 'ملت');
  assert.equal(parsed.tracking_code, '1234567890');
  assert.equal(parsed.direction_hint, 'in');
  assert.equal(parsed.confidence, 'high');
  assert.ok(parsed.warnings.some(w => w.includes('تومان تبدیل شد')));
});

test('parseReceiptPhotoReply: keeps toman amount unchanged and normalizes Paya/POS methods', () => {
  const reply = JSON.stringify({
    is_receipt: true,
    amount_raw: '1200000',
    amount_unit: 'toman',
    date: '1405/10/01',
    method: 'حواله پایا',
    payer_name: 'علی محمدی',
    tracking_code: '99887766',
  });
  const parsed = parseReceiptPhotoReply(reply, 'تومان');
  assert.equal(parsed.amount, 1200000);
  assert.equal(parsed.method, 'انتقال بانکی');
  assert.equal(parsed.warnings.length, 0);
});

test('parseReceiptPhotoReply: flags unknown unit and missing date', () => {
  const reply = JSON.stringify({
    is_receipt: true,
    amount_raw: '500000',
    amount_unit: 'unknown',
    date: '9999/99/99',
    payer_name: 'سارا',
  });
  const parsed = parseReceiptPhotoReply(reply, 'تومان');
  assert.equal(parsed.amount_unit, 'unknown');
  assert.equal(parsed.date, '');
  assert.ok(parsed.warnings.some(w => w.includes('واحد مبلغ')));
  assert.ok(parsed.warnings.some(w => w.includes('تاریخ')));
});

test('parseReceiptPhotoReply: rejects non-receipt and empty data', () => {
  assert.throws(
    () => parseReceiptPhotoReply('{"is_receipt":false}', 'تومان'),
    err => err.code === 'not_a_receipt' && err.status === 422
  );
  assert.throws(
    () => parseReceiptPhotoReply('{"is_receipt":true,"amount_raw":"","tracking_code":""}', 'تومان'),
    err => err.code === 'no_receipt_data' && err.status === 422
  );
});

test('receiptPhoto: calls ai.run with image kind and returns parsed receipt', async () => {
  let seen = null;
  const ai = {
    async run(user, req) {
      seen = { user, req };
      return {
        text: '{"is_receipt":true,"amount_raw":"5000000","amount_unit":"rial","date":"1405/10/05","method":"کارت‌خوان","payer_name":"رضا"}',
      };
    },
  };
  const out = await receiptPhoto(ai, { id: 1 }, { image: VALID_PNG, currency: 'تومان' });
  assert.equal(seen.req.kind, 'image');
  assert.equal(seen.req.feature, 'receipt_photo');
  assert.equal(out.receipt.amount, 500000);
  assert.equal(out.receipt.method, 'کارت‌خوان');
});

test('helpers: parseAmount, parseJalaliDate, parseTrackingCode', () => {
  assert.equal(parseAmount('۱٬۵۰۰٬۰۰۰'), 1500000);
  assert.equal(parseAmount('abc'), 0);
  assert.equal(parseJalaliDate('1405/12/29'), '1405/12/29');
  assert.equal(parseJalaliDate('1405/13/01'), '');
  assert.equal(parseTrackingCode(' ۱۲۳۴-۵۶۷۸ '), '12345678');
  assert.equal(parseTrackingCode('12'), '');
});

test('chat photo wiring: route, app-ai helpers, and app-guide multi-kind photo cards exist', () => {
  const root = path.resolve(__dirname, '..', '..');
  const routeSrc = fs.readFileSync(path.join(root, 'backend', 'routes', 'ai.js'), 'utf8');
  const aiSrc = fs.readFileSync(path.join(root, 'app-ai.js'), 'utf8');
  const guideSrc = fs.readFileSync(path.join(root, 'app-guide.js'), 'utf8');

  assert.match(routeSrc, /router\.post\('\/receipt-photo'/);
  assert.match(aiSrc, /async function openPurchaseFromPhoto\(/);
  assert.match(aiSrc, /async function openCatalogFromPhoto\(/);
  assert.match(aiSrc, /not_a_receipt:/);

  assert.match(guideSrc, /_TP_PHOTO_KINDS/);
  assert.match(guideSrc, /function tpGuidePhotoKind\(/);
  assert.match(guideSrc, /async function tpGuidePhotoOpenPurchase\(/);
  assert.match(guideSrc, /async function tpGuidePhotoOpenReceipt\(/);
  assert.match(guideSrc, /async function tpGuidePhotoOpenCheque\(/);
  assert.match(guideSrc, /async function tpGuidePhotoOpenCatalog\(/);
  assert.match(guideSrc, /\/receipt-photo/);
  assert.match(guideSrc, /\/cheque-from-image/);
  assert.match(guideSrc, /\/catalog-from-image/);
});
