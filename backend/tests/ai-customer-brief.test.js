'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  readCustomerBriefRequest,
  parseCustomerBriefReply,
  customerBrief,
} = require('../utils/aiCustomerBrief');

const root = path.resolve(__dirname, '..', '..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const appAiSource = fs.readFileSync(path.join(root, 'app-ai.js'), 'utf8').replace(/\r\n/g, '\n');
const routeSource = fs.readFileSync(path.join(root, 'backend', 'routes', 'ai.js'), 'utf8').replace(/\r\n/g, '\n');

function extractFn(source, name) {
  const re = new RegExp(`^(?:async )?function ${name}\\(`, 'm');
  const m = re.exec(source);
  assert.ok(m, `missing ${name}`);
  const start = m.index;
  let p = source.indexOf('(', start);
  let pDepth = 0;
  for (; p < source.length; p++) {
    if (source[p] === '(') pDepth++;
    else if (source[p] === ')') {
      pDepth--;
      if (pDepth === 0) break;
    }
  }
  let i = source.indexOf('{', p);
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed ${name}`);
}

test('readCustomerBriefRequest rejects short text, phone numbers and emails', () => {
  assert.throws(() => readCustomerBriefRequest({ summary_text: 'کوتاه' }), err => err.code === 'text_required');
  assert.throws(
    () => readCustomerBriefRequest({ summary_text: 'وضعیت پرونده فعال است و شماره تماس 09123456789 ثبت شده' }),
    err => err.code === 'pii_not_allowed'
  );
  assert.throws(
    () => readCustomerBriefRequest({ summary_text: 'وضعیت پرونده فعال است و ایمیل user@example.com ثبت شده' }),
    err => err.code === 'pii_not_allowed'
  );
  const req = readCustomerBriefRequest({ summary_text: 'وضعیت پرونده: فعال | خدمات: مشاوره | مانده: 0' });
  assert.match(req.summary_text, /وضعیت پرونده/);
});

test('parseCustomerBriefReply validates required fields and flags unknown numbers', () => {
  const summary_text = 'وضعیت پرونده: فعال | بدهکار به مبلغ 5000000 تومان | چک برگشتی: 1 فقره';
  const reply = JSON.stringify({
    overview: 'مشتری فعال است و 5000000 تومان مانده دارد.',
    open_topic: 'پیگیری تمدید دوره جدید',
    watch_out: '1 فقره چک برگشتی دارد.',
    opener: 'سلام، برای پیگیری وضعیت دوره و چک 99 تومانی تماس گرفتم.',
  });
  const parsed = parseCustomerBriefReply(reply, { summary_text });
  assert.equal(parsed.overview, 'مشتری فعال است و 5000000 تومان مانده دارد.');
  assert.equal(parsed.open_topic, 'پیگیری تمدید دوره جدید');
  assert.equal(parsed.watch_out, '1 فقره چک برگشتی دارد.');
  assert.equal(parsed.new_numbers, true);
  assert.ok(parsed.unknown_numbers.includes('99'));

  assert.throws(() => parseCustomerBriefReply(JSON.stringify({ overview: 'فقط وضعیت' }), { summary_text }), err => err.code === 'ai_bad_answer');
});

test('customerBrief calls ai.run with customer_brief feature and json mode', async () => {
  let called = null;
  const mockAi = {
    async run(user, opts) {
      called = { user, opts };
      return {
        text: JSON.stringify({
          overview: 'مشتری فعال با تسویه کامل است.',
          open_topic: '',
          watch_out: '',
          opener: 'سلام، برای بررسی رضایت از خدمات قبلی تماس گرفتم.',
        }),
      };
    },
  };
  const res = await customerBrief(mockAi, { id: 'u1' }, { summary_text: 'وضعیت پرونده: فعال | وضعیت حساب: تسویه کامل (مانده 0)' });
  assert.equal(called.opts.feature, 'customer_brief');
  assert.equal(called.opts.json, true);
  assert.equal(res.new_numbers, false);
});

test('client payload strips all customer PII and omits financial details when staff lacks payments permission', () => {
  const student = {
    id: 42,
    name: 'سهراب',
    lname: 'سپهری',
    organization_name: 'استودیو آفتاب',
    phone: '09121112233',
    email: 'sohrab@example.com',
    customer_status: 'فعال',
    pinned_note: 'سهراب سپهری از استودیو آفتاب با شماره 09121112233 و ایمیل sohrab@example.com درخواست پیگیری داشت',
    contact_history: [{ at: '2026-12-10T10:00:00Z', type: 'call', result: 'قرار جلسه با سهراب', note: 'تماس با 09129998877' }],
  };
  const buildContext = (allowPayments) => {
    const sb = {
      _db: {
        students: [student],
        sessions: [
          { student_id: 42, date_jalali: '1405/09/15', rating: 'dislike', note: 'گله از تأخیر' },
          { student_id: 42, date_jalali: '1405/08/10', rating: 'like', note: 'تحویل طرح' },
          { student_id: 42, date_jalali: '1405/10/20', rating: '', note: 'جلسه بعدی' },
        ],
        todos: [{ student_id: 42, title: 'ارسال فایل به سهراب', date_jalali: '1405/09/25', done: false, archived: false }],
        packages: [{ student_id: 42, type_id: 3 }],
        payments: [{ student_id: 42, amount: 0, cheque: { status: 2, amount: 4000000 } }],
        reminders: [],
      },
      _teamPerm: perm => perm === 'payments' ? allowPayments : true,
      _mainCurrency: () => 'تومان',
      _studentSummary: () => ({ balance: 4000000, totalPaid: 1000000 }),
      customerState: () => 'فعال',
      studentIsoJalali: () => '1405/09/19',
      _jalaliKey: d => Number(String(d || '').replace(/\D/g, '')) || 0,
      _jalaliToday: () => 14051001,
      _packageTypeDisplayFields: () => ({ type_label: 'پکیج سئو', type_orphan: false }),
    };
    vm.createContext(sb);
    vm.runInContext(
      extractFn(appAiSource, '_sanitizeCustomerBriefText') + '\n' + extractFn(appAiSource, '_customerPackageLabel') + '\n' + extractFn(appAiSource, '_buildCustomerBriefPayload'),
      sb
    );
    return sb._buildCustomerBriefPayload(42);
  };

  const withFin = buildContext(true);
  assert.doesNotMatch(withFin.summaryText, /سهراب|سپهری|آفتاب|09121112233|09129998877|sohrab@example\.com/);
  assert.match(withFin.summaryText, /4000000/);
  assert.match(withFin.summaryText, /چک برگشتی: 1/);
  assert.match(withFin.summaryText, /خدمات\/پکیج‌ها: پکیج سئو/);
  assert.match(withFin.summaryText, /1405\/09\/15 \(انجام شده \[نارضایتی 👎\]\)/);
  assert.match(withFin.summaryText, /1405\/08\/10 \(انجام شده \[رضایت 👍\]\)/);
  assert.match(withFin.summaryText, /1405\/10\/20 \(برنامه‌ریزی‌شده\)/);

  const noFin = buildContext(false);
  assert.doesNotMatch(noFin.summaryText, /4000000|خلاصه مالی|چک برگشتی/);
  assert.match(noFin.summaryText, /نارضایتی 👎/);
});

test('wiring registers lazy AI entries, route, button, and _aiConsent gate before _apiFetch', () => {
  assert.match(routeSource, /router\.post\('\/customer-brief'/);
  assert.match(appSource, /'openHabitAiCoach',\s*'runCustomerPreCallBrief'/);
  assert.match(appSource, /onclick="runCustomerPreCallBrief\(\$\{Number\(id\)\},this\)"/);
  const runFn = extractFn(appAiSource, 'runCustomerPreCallBrief');
  assert.ok(runFn.indexOf('_aiConsent()') > 0 && runFn.indexOf('_aiConsent()') < runFn.indexOf("_apiFetch('/api/ai/customer-brief'"));
});
