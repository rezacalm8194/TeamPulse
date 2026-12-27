'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { buildWeeklyFinanceSummary } = require('../../app-allocations');
const {
  readFinanceBriefRequest,
  financeBriefMessages,
  parseFinanceBriefReply,
  findUnknownNumbers,
  weeklyFinanceBrief,
} = require('../utils/aiFinanceBrief');

const dayNum = s => {
  const m = String(s || '').match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!m) return null;
  return Number(m[1]) * 365 + Number(m[2]) * 30 + Number(m[3]);
};

test('buildWeeklyFinanceSummary: computes steps 2-5 with strict anonymization and zero PII', () => {
  const products = [
    { id: 101, label: 'کالای محرمانه آلفا', price: '80000' }, // loss (cost 100000)
    { id: 102, label: 'کالای محرمانه بتا', price: '115000' }, // low margin (13% < 20%)
    { id: 103, label: 'کالای محرمانه گاما', price: '300000' }, // healthy + slow-moving
  ];
  const suppliers = [
    { id: 501, name: 'شرکت پخش بهارستان 09121112233' },
    { id: 502, name: 'بازرگانی طلوع' },
  ];
  const purchases = [
    {
      id: 1,
      supplier_id: 501,
      date_jalali: '1404/11/01',
      due_date_jalali: '1404/12/01',
      currency: 'تومان',
      items: [
        { type_id: 101, name: 'کالای محرمانه آلفا', unit_price: 100000 },
        { type_id: 102, name: 'کالای محرمانه بتا', unit_price: 100000 },
      ],
    },
    {
      id: 2,
      supplier_id: 502,
      date_jalali: '1404/11/05',
      due_date_jalali: '1404/11/20',
      currency: 'تومان',
      items: [
        { type_id: 101, name: 'کالای محرمانه آلفا', unit_price: 125000 },
      ],
    },
    {
      id: 3,
      supplier_id: 502,
      date_jalali: '1404/10/01',
      due_date_jalali: '1404/10/16',
      currency: 'تومان',
      items: [
        { type_id: 101, name: 'کالای محرمانه آلفا', unit_price: 100000 },
      ],
    },
    {
      id: 4,
      supplier_id: 501,
      date_jalali: '1404/05/01',
      currency: 'تومان',
      items: [
        { type_id: 103, name: 'کالای محرمانه گاما', unit_price: 150000 },
      ],
    },
  ];
  const packages = [
    { id: 10, type_id: 103, student_id: 1, start_date: '1404/06/01' },
    { id: 11, type_id: 103, student_id: 2, start_date: '1404/06/10' },
  ];
  const customerHistories = [
    {
      studentId: '1',
      customerName: 'علی رضایی 09123456789',
      delayDays: 25,
      bouncedCheques: 2,
      openBalance: 15000000,
      hasHistory: true,
    },
    {
      studentId: '2',
      customerName: 'زهرا محمدی',
      delayDays: 20,
      bouncedCheques: 0,
      openBalance: 4000000,
      hasHistory: true,
    },
    {
      studentId: '3',
      customerName: 'رضا کریمی',
      delayDays: 2,
      bouncedCheques: 0,
      openBalance: 0,
      hasHistory: true,
    },
  ];

  const result = buildWeeklyFinanceSummary({
    policy: {
      money_cost_monthly_pct: 4,
      min_margin_pct: 20,
      fixed_monthly_cost: 50000000,
    },
    includeFixedCost: true,
    currency: 'تومان',
    products,
    purchases,
    packages,
    customerHistories,
    suppliers,
    todayDayNum: dayNum('1404/11/15'),
    slowThresholdDays: 90,
    jalaliDayNumFn: dayNum,
  });

  assert.deepEqual(result.missingPolicyFields, []);
  assert.equal(result.deferredBenchmarks.length, 2);
  assert.equal(result.marginStats.lossCount, 1);
  assert.equal(result.marginStats.lowCount, 1);
  assert.equal(result.customerStats.strictCount, 1);
  assert.equal(result.customerStats.cautionCount, 1);
  assert.equal(result.customerStats.totalOpenBalance, 19000000);
  assert.equal(result.customerStats.totalBouncedCheques, 2);
  assert.ok(result.supplierStats.cheaperDeals.length >= 1);
  assert.ok(result.supplierStats.priceIncreases.length >= 1);
  assert.equal(result.slowStats.count, 1);
  assert.equal(result.hasAnyData, true);

  // خلاصه باید کدهای بی‌نام داشته باشد و هیچ نام یا شماره واقعی در آن نباشد
  assert.match(result.summaryText, /مشتری A/);
  assert.match(result.summaryText, /مشتری B/);
  assert.match(result.summaryText, /تأمین‌کننده A/);
  assert.match(result.summaryText, /کالا 1/);
  assert.match(result.summaryText, /تقریبی/);

  for (const forbidden of [
    'علی رضایی',
    'زهرا محمدی',
    'رضا کریمی',
    '09123456789',
    '09121112233',
    'بهارستان',
    'طلوع',
    'محرمانه آلفا',
    'محرمانه بتا',
    'محرمانه گاما',
  ]) {
    assert.ok(!result.summaryText.includes(forbidden), `PII leaked into summaryText: ${forbidden}`);
  }

  // راهنمای محلی نام واقعی را نگه می‌دارد (فقط برای نمایش روی دستگاه خود کاربر)
  assert.equal(result.localLegend.customers[0].code, 'مشتری A');
  assert.equal(result.localLegend.customers[0].name, 'علی رضایی 09123456789');
  assert.ok(result.localLegend.products.some(p => p.name === 'کالای محرمانه آلفا'));
  assert.ok(result.localLegend.suppliers.some(s => s.name.includes('بهارستان') || s.name.includes('طلوع')));
});

test('buildWeeklyFinanceSummary: does not guess unset policy and hides fixed cost for staff', () => {
  const unset = buildWeeklyFinanceSummary({
    policy: undefined,
    includeFixedCost: true,
    currency: 'تومان',
  });
  assert.deepEqual(unset.missingPolicyFields, ['money_cost_monthly_pct', 'min_margin_pct', 'fixed_monthly_cost']);
  assert.deepEqual(unset.deferredBenchmarks, []);
  assert.match(unset.summaryText, /هنوز در تنظیمات وارد نشده/);

  const staff = buildWeeklyFinanceSummary({
    policy: { money_cost_monthly_pct: 3, min_margin_pct: 15, fixed_monthly_cost: 99000000 },
    includeFixedCost: false,
    currency: 'تومان',
  });
  assert.deepEqual(staff.missingPolicyFields, []);
  assert.equal(staff.policy.fixed_monthly_cost, undefined);
  assert.ok(!staff.summaryText.includes('99,000,000'));
  assert.ok(!staff.summaryText.includes('هزینه ثابت'));
});

test('readFinanceBriefRequest: blocks short input and Iranian phone numbers', () => {
  assert.throws(() => readFinanceBriefRequest({ summary_text: 'کوتاه' }), err => err.code === 'text_required' && err.status === 400);
  assert.throws(
    () => readFinanceBriefRequest({ summary_text: 'خلاصه مالی مشتری A با شماره 09123456789 و مانده 500000 تومان' }),
    err => err.code === 'pii_not_allowed' && err.status === 400
  );
  assert.throws(
    () => readFinanceBriefRequest({ summary_text: 'خلاصه مالی مشتری A با شماره ۰۹۱۲-۳۴۵-۶۷۸۹ و مانده ۵۰۰۰۰۰ تومان' }),
    err => err.code === 'pii_not_allowed' && err.status === 400
  );
  const ok = readFinanceBriefRequest({ summary_text: 'خلاصه مالی: مشتری A مانده باز 15,000,000 تومان و 2 چک برگشتی دارد.' });
  assert.ok(ok.summary_text.includes('مشتری A'));
});

test('parseFinanceBriefReply & findUnknownNumbers: verifies numbers like aiVisitNote and caps at 5', () => {
  const summary_text = [
    'خلاصه عددی مالی (تومان):',
    '- مشتری A: 2 چک برگشتی، مانده باز 15,000,000 تومان (پیشنهاد: نقد یا پیش‌پرداخت 50 درصد).',
    '- کالا 1: زیان‌ده، فروش 80,000، خرید 100,000 تومان، قیمت پیشنهادی 125,000 تومان.',
  ].join('\n');

  const cleanReply = JSON.stringify({
    decisions: [
      { title: 'محدودیت فروش اعتباری به مشتری A', reason: 'مشتری A دارای ۲ چک برگشتی و ۱۵٬۰۰۰٬۰۰۰ تومان مانده باز است؛ فقط نقد یا پیش‌پرداخت ۵۰ درصد بگیرید.' },
      { title: 'اصلاح قیمت کالا 1', reason: 'کالا 1 با فروش ۸۰٬۰۰۰ تومان زیر خرید ۱۰۰٬۰۰۰ تومان است؛ قیمت را به ۱۲۵٬۰۰۰ تومان برسانید.' },
      { title: 'پیگیری تسویه مشتری A', reason: 'پیگیری مانده باز ۱۵۰۰۰۰۰۰ تومان.' },
      { title: 'بازبینی قیمت کالا 1', reason: 'بازبینی کالا 1.' },
      { title: 'پایش چک‌های برگشتی', reason: 'پایش ۲ چک برگشتی.' },
      { title: 'تصمیم اضافی ششم', reason: 'باید حذف شود.' },
    ],
  });
  const parsed = parseFinanceBriefReply(cleanReply, { summary_text });
  assert.equal(parsed.decisions.length, 5);
  assert.equal(parsed.new_numbers, false);
  assert.deepEqual(parsed.unknown_numbers, []);

  // اگر هوش مصنوعی عدد تازه‌ای بسازد، new_numbers باید true شود
  const halluReply = JSON.stringify({
    decisions: [
      { title: 'تخفیف فوری به مشتری A', reason: 'برای تسویه مانده ۱۵٬۰۰۰٬۰۰۰ تومان، ۳۵ درصد تخفیف بدهید و ۷ روز مهلت بگذارید.' },
    ],
  });
  const flagged = parseFinanceBriefReply(halluReply, { summary_text });
  assert.equal(flagged.new_numbers, true);
  assert.deepEqual(flagged.unknown_numbers, ['35', '7']);

  assert.deepEqual(findUnknownNumbers(['مشتری A با ۲۵ درصد تخفیف'], 'مشتری A مانده 50 درصد دارد'), ['25']);
  assert.throws(() => parseFinanceBriefReply('not json', { summary_text }), err => err.code === 'ai_bad_answer');
  assert.throws(() => parseFinanceBriefReply('{"decisions":[]}', { summary_text }), err => err.code === 'ai_bad_answer');
});

test('weeklyFinanceBrief: calls ai.run with finance_brief feature and json mode', async () => {
  let received = null;
  const fakeAi = {
    async run(user, opts) {
      received = { user, opts };
      return {
        text: JSON.stringify({
          decisions: [
            { title: 'اصلاح قیمت کالا 1', reason: 'قیمت فروش ۸۰٬۰۰۰ تومان کمتر از خرید ۱۰۰٬۰۰۰ تومان است.' },
          ],
        }),
      };
    },
  };
  const summary_text = 'خلاصه عددی مالی: کالا 1 فروش 80,000 و خرید 100,000 تومان دارد.';
  const result = await weeklyFinanceBrief(fakeAi, { id: 7 }, { summary_text });
  assert.equal(received.user.id, 7);
  assert.equal(received.opts.feature, 'finance_brief');
  assert.equal(received.opts.json, true);
  assert.equal(received.opts.messages.length, 2);
  assert.equal(result.decisions.length, 1);
  assert.equal(result.new_numbers, false);

  const msgs = financeBriefMessages({ summary_text });
  assert.match(msgs[0].content, /حداکثر ۵ تصمیم/);
  assert.match(msgs[0].content, /هیچ عدد تازه‌ای نساز/);
});

test('wiring: finance tools menu button, AI consent gate, route, and privacy notice', () => {
  const root = path.resolve(__dirname, '..', '..');
  const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const appAiJs = fs.readFileSync(path.join(root, 'app-ai.js'), 'utf8');
  const aiRoute = fs.readFileSync(path.join(root, 'backend', 'routes', 'ai.js'), 'utf8');
  const privacyHtml = fs.readFileSync(path.join(root, 'privacy.html'), 'utf8');

  assert.match(appJs, /'openWeeklyFinanceBrief'/);
  assert.match(appJs, /_canViewFinanceMargin\(\) \? \[\['sparkle','۵ تصمیم مهم این هفته',\(\)=>openWeeklyFinanceBrief\(\)\]\]/);
  assert.match(appAiJs, /async function _submitWeeklyFinanceBrief[\s\S]*?_aiConsent\(\)[\s\S]*?\/api\/ai\/weekly-finance-brief/);
  assert.match(aiRoute, /router\.post\('\/weekly-finance-brief',\s*auth,/);
  assert.match(privacyHtml, /۵ تصمیم مهم این هفته/);
  assert.match(privacyHtml, /مشتری A/);
});