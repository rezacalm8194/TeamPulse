'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { parseActionReply } = require('../utils/aiGuideAction');
const { parseQueryReply } = require('../utils/aiGuideQuery');
const { parseInvoiceReply } = require('../utils/aiInvoicePhoto');
const { financeBriefMessages } = require('../utils/aiFinanceBrief');
const { _tpLocalReportQuery } = require('../../app-guide');

const ROOT = path.resolve(__dirname, '..', '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('F01: create_invoice extracts initial_payment and payment_method from text', () => {
  const userText = 'فروش دو عدد دریل چکشی ۷۵۰ وات هر عدد ۲۴۵۰۰۰۰ و سه کیلو E6013 هر کیلو ۱۸۵۰۰۰؛ تخفیف کل ۱۵۵۰۰۰؛ ۲ میلیون نقد گرفته‌ام، بقیه نسیه';
  const reply = JSON.stringify({
    action: 'create_invoice',
    fields: {
      customer_name: 'مشتری نمونه',
      items: [
        { name: 'دریل چکشی ۷۵۰ وات', qty: 'دو', unit_price: '۲۴۵۰۰۰۰', total: null },
        { name: 'E6013', qty: 'سه', unit_price: '۱۸۵۰۰۰', total: null },
      ],
      date_jalali: null,
      due_date: null,
      discount: '۱۵۵۰۰۰',
      initial_payment: '۲ میلیون',
      payment_method: 'نقدی',
      note: null,
    },
    more: false,
  });
  const parsed = parseActionReply(reply, userText, { currency: 'تومان' });
  assert.equal(parsed.action, 'create_invoice');
  assert.equal(parsed.fields.discount, 155000);
  assert.equal(parsed.fields.initial_payment, 2000000);
  assert.equal(parsed.fields.payment_method, 'نقدی');
});

test('F01 & F07: OCR parseInvoiceReply preserves paid, payment_method, and alphanumeric codes', () => {
  const raw = JSON.stringify({
    is_invoice: true,
    handwritten: false,
    currency: 'toman',
    customer: 'کارگاه نمونه',
    number: 'QA-501',
    date: '1405/10/09',
    lines: [
      { name: 'دریل چکشی 750 وات', quantity: '2', unit: 'عدد', unit_price: '2450000', discount: '', total: '4900000', unsure: false },
      { name: 'الکترود E6013', quantity: '3', unit: 'کیلو', unit_price: '185000', discount: '', total: '555000', unsure: false },
    ],
    discount: '155000',
    tax: '',
    total: '5300000',
    total_words: '',
    paid: '2000000',
    payment_method: 'نقدی',
  });
  const inv = parseInvoiceReply(raw);
  assert.equal(inv.number, 'QA-501');
  assert.equal(inv.lines[1].name, 'الکترود E6013');
  assert.equal(inv.paid, 2000000);
  assert.equal(inv.payment_method, 'نقدی');
  assert.equal(inv.total, 5300000);
});

test('F02: bank SMS local detector in app-guide.js never hijacks explicit cheque commands', () => {
  const src = read('app-guide.js');
  assert.match(src, /const hasChequeIntent\s*=\s*\/.*چک.*صیاد/);
  assert.match(src, /if\s*\(!localReport\s*&&\s*!hasChequeIntent\s*&&\s*looksLikeBankSms/);
});

test('F03: create_todo extracts duration in minutes and app-guide.js hands off duration & manualTime', () => {
  const userText = 'فردا ۱۰ دی ساعت ۱۰:۲۰، QA AI شمارش ۱۵ قلم موجودی، مدت ۴۵ دقیقه';
  const reply = JSON.stringify({
    action: 'create_todo',
    fields: {
      title: 'QA AI شمارش ۱۵ قلم موجودی',
      date_jalali: '۱۰ دی',
      time: 'ساعت ۱۰:۲۰',
      duration: null,
      customer_name: null,
      note: null,
    },
    more: false,
  });
  const parsed = parseActionReply(reply, userText, { currency: 'تومان' });
  assert.equal(parsed.action, 'create_todo');
  assert.equal(parsed.fields.duration, 45);
  assert.match(parsed.fields.title, /۱۵ قلم/);

  const src = read('app-guide.js');
  assert.match(src, /timeEl\.dataset\.manualTime\s*=\s*'1'/);
  assert.match(src, /_tpActSet\('todo-duration',\s*String\(f\.duration\)\)/);
});

test('F04 & F05: explicit Jalali range Azar and 7-day cheques + multi-status cheques parse cleanly', () => {
  const rAzar = parseQueryReply(
    JSON.stringify({ query: 'sales_summary', params: { range: 'last_month', metric: 'all' } }),
    'فروش و دریافت و هزینه از ۱ آذر ۱۴۰۵ تا ۳۰ آذر ۱۴۰۵ چقدره؟'
  );
  assert.equal(rAzar.params.range, 'custom');
  assert.equal(rAzar.params.custom_from, '1405/09/01');
  assert.equal(rAzar.params.custom_to, '1405/09/30');
  assert.deepEqual(rAzar.issues, []);

  const r7d = parseQueryReply(
    JSON.stringify({ query: 'upcoming_cheques', params: { range: 'this_week', direction: 'all' } }),
    'چک‌های ۷ روز آینده چقدره؟'
  );
  assert.equal(r7d.params.range, 'this_week');
  assert.deepEqual(r7d.issues, []);

  const rMulti = parseQueryReply(
    JSON.stringify({ query: 'upcoming_cheques', params: { range: 'bounced', direction: 'all' } }),
    'چک‌های نزدیک سررسید، عقب‌افتاده و برگشتی را نشان بده'
  );
  assert.equal(rMulti.params.range, 'all_statuses');
  assert.deepEqual(rMulti.issues, []);
});

test('F06, F07, F08, F09, F10, F12, F13: key guards and local queries exist', () => {
  // F07: OCR endpoints use json:true and high detail
  for (const file of ['backend/utils/aiReceiptPhoto.js', 'backend/utils/aiCatalogTools.js', 'backend/utils/aiChequeTools.js']) {
    const src = read(file);
    assert.match(src, /json:\s*true/);
    assert.match(src, /detail:\s*'high'/);
  }

  // F08: finance brief prompt covers liquidity, FX, and zero credit limit
  const msgs = financeBriefMessages({ summary_text: 'خلاصه عددی مالی تستی برای بررسی تصمیم‌ها' });
  assert.match(msgs[0].content, /مطالبات ارزی/);
  assert.match(msgs[0].content, /سقف اعتبار صفر/);

  // F10: negative and zero amounts flagged distinctly
  const neg = parseActionReply(
    JSON.stringify({ action: 'record_payment', fields: { customer_name: 'آرمان', amount: null, date_jalali: null, method: null, note: null } }),
    'دریافت منفی ۵۰ هزار تومان از آرمان'
  );
  assert.ok(neg.issues.includes('negative_amount'));

  const zero = parseActionReply(
    JSON.stringify({ action: 'record_payment', fields: { customer_name: 'آرمان', amount: null, date_jalali: null, method: null, note: null } }),
    'دریافت ۰ تومان از آرمان'
  );
  assert.ok(zero.issues.includes('zero_amount'));

  // F09 & F13: deterministic local queries for today's schedule, stock item, goals progress, staff performance
  assert.deepEqual(_tpLocalReportQuery('امروز چه کارهایی دارم؟')?.query, 'schedule_agenda');
  assert.deepEqual(_tpLocalReportQuery('موجودی الکترود E6013 چقدره؟')?.query, 'stock_item');
  assert.deepEqual(_tpLocalReportQuery('پیشرفت اهدافم چقدره؟')?.query, 'goals_progress');
  assert.deepEqual(_tpLocalReportQuery('درصد انجام کارهای پرسنل چقدره؟')?.query, 'staff_performance');
});
