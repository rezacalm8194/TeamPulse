'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { readCustomerReviewRequest, customerReviewMessages, parseCustomerReviewReply, customerReview } = require('../utils/aiCustomerReview');

const root = path.resolve(__dirname, '..', '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n/g, '\n');
const source = read('app-ai.js');
const fn = name => {
  const at = source.search(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.ok(at >= 0, name);
  return source.slice(at, source.indexOf('\n}\n', at) + 2);
};

const body = () => ({
  sessions: [
    { n: 1, date: '1405/08/12', text: 'قرار شد نمونه‌کار تازه را برایش بفرستم. از دیر رسیدن کار گله داشت.' },
    { n: 2, date: '1405/08/26', text: 'درباره تبلیغات اینستاگرام پرسید. باز هم گفت تحویل دیر بوده است.' },
    { n: 3, date: '1405/09/10', text: 'طرح نهایی را تأیید کرد و گفت عکس‌ها را می‌فرستد.' },
  ],
  tracked: ['ارسال فاکتور (باز)'], bought: ['طراحی سایت'], services: ['طراحی سایت', 'تبلیغات'],
});
const promise = extra => ({ session: 1, quote: 'نمونه‌کار تازه را برایش بفرستم', who: 'me', text: 'قرار بود نمونه‌کار بفرستی.', task: 'ارسال نمونه‌کار', ...extra });
const parse = (data, b = body()) => parseCustomerReviewReply(JSON.stringify({ promises: [], repeats: [], opportunities: [], ...data }), readCustomerReviewRequest(b));

test('request needs two sessions with text and refuses phone numbers and emails', () => {
  assert.throws(() => readCustomerReviewRequest({ ...body(), sessions: body().sessions.slice(0, 1) }), e => e.code === 'text_required');
  for (const secret of ['۰۹۱۲۳۴۵۶۷۸۹', '0912 345 6789', 'a@b.com']) {
    assert.throws(() => readCustomerReviewRequest({ ...body(), tracked: ['زنگ به ' + secret] }), e => e.code === 'pii_not_allowed', secret);
  }
});

test('an item survives only when its quote is really in the notes', () => {
  const out = parse({ promises: [promise(), promise({ quote: 'تخفیف بیست درصدی قول دادم' }), promise({ quote: 'قرار' })] });
  assert.equal(out.promises.length, 1);
  assert.equal(out.dropped, 2);
  // نیم‌فاصله و نشانه‌گذاری متفاوت، همان جمله است؛ شماره جلسه اشتباه هم درست می‌شود.
  const fixed = parse({ promises: [promise({ session: 3, quote: 'نمونه کار تازه را، برایش بفرستم' })] });
  assert.equal(fixed.promises[0].session, 1);
});

test('a repeated topic needs evidence from two different sessions', () => {
  const a = { session: 1, quote: 'از دیر رسیدن کار گله داشت' };
  const b = { session: 2, quote: 'باز هم گفت تحویل دیر بوده است' };
  assert.equal(parse({ repeats: [{ text: 'از دیر رسیدن کار ناراضی است.', evidence: [a, a] }] }).repeats.length, 0);
  assert.deepEqual(parse({ repeats: [{ text: 'از دیر رسیدن کار ناراضی است.', evidence: [b, a] }] }).repeats[0].evidence.map(e => e.session), [1, 2]);
});

test('no sales opportunity is claimed when the user cannot see purchases', () => {
  const opportunities = [{ session: 2, quote: 'درباره تبلیغات اینستاگرام پرسید', text: 'به تبلیغات علاقه دارد.', task: 'پیشنهاد تبلیغات' }];
  assert.equal(parse({ opportunities }).opportunities.length, 1);
  const hidden = { ...body(), bought: null };
  assert.equal(parse({ opportunities }, hidden).opportunities.length, 0);
  assert.doesNotMatch(customerReviewMessages(readCustomerReviewRequest(hidden))[1].content, /خریده‌ها/);
});

test('invented numbers are flagged and broken answers are refused', () => {
  assert.equal(parse({ promises: [promise()] }).new_numbers, false);
  assert.equal(parse({ promises: [promise({ text: 'قرار بود 7 نمونه بفرستی.' })] }).new_numbers, true);
  for (const bad of ['سلام', '{}', 'null']) assert.throws(() => parseCustomerReviewReply(bad, readCustomerReviewRequest(body())), e => e.code === 'ai_bad_answer');
});

test('customerReview uses its own feature name and json mode', async () => {
  let opts;
  const out = await customerReview({ run: async (_u, o) => { opts = o; return { text: '{"promises":[],"repeats":[],"opportunities":[]}' }; } }, { id: 1 }, body());
  assert.equal(opts.feature, 'customer_review');
  assert.equal(opts.json, true);
  assert.deepEqual(out.promises, []);
});

test('client payload hides identity, skips future sessions and other customers, and numbers sessions oldest first', () => {
  const build = canPay => {
    const sb = {
      _db: {
        students: [{ id: 5, name: 'سهراب', lname: 'سپهری', phone: '09121112233' }],
        sessions: [
          { id: 91, student_id: 5, date_jalali: '1405/09/10', note: '==طرح== را تأیید کرد و قرار شد قرارداد هفته بعد آماده شود', followups: [{ text: 'ارسال قرارداد', done: false }] },
          { id: 90, student_id: 5, date_jalali: '1405/08/12', title: 'جلسه اول', note: 'سهراب سپهری با ۰۹۱۲۱۱۱۲۲۳۳ زنگ زد' },
          { id: 92, student_id: 5, date_jalali: '1405/10/20', note: 'جلسه آینده' },
          { id: 93, student_id: 6, date_jalali: '1405/09/01', note: 'مشتری دیگر' },
        ],
        packages: [{ student_id: 5, type_id: 2, total_amount: 900 }],
      },
      _jalaliKey: d => Number(String(d || '').replace(/\D/g, '')) || 0, _jalaliToday: () => 14051001,
      _studentTodoRows: () => [{ title: 'ارسال فایل', date_jalali: '1405/09/20', done: true }],
      _studentTodoDate: t => t.date_jalali, _studentTodoDone: t => t.done,
      _teamPerm: () => canPay, _packageTypesList: () => [{ label: 'سئو' }, { label: 'تبلیغات' }],
      _packageTypeDisplayFields: () => ({ type_label: 'سئو', type_orphan: false }),
    };
    vm.createContext(sb);
    vm.runInContext(source.match(/^const _aiNoteText = .*$/m)[0] + '\n' + ['_sanitizeCustomerBriefText', '_customerPackageLabel', '_aiSessionTexts', '_buildCustomerReviewPayload'].map(fn).join('\n'), sb);
    return sb._buildCustomerReviewPayload(5);
  };
  const payload = build(true);
  const text = JSON.stringify(payload.body);
  assert.doesNotMatch(text, /سهراب|سپهری|۰۹۱۲|جلسه آینده|مشتری دیگر|900|==/);
  assert.equal(JSON.stringify(payload.sessionIds), '[90,91]');
  assert.match(text, /ارسال قرارداد \(باز\)/);
  assert.match(text, /ارسال فایل \(انجام شد\)/);
  assert.equal(JSON.stringify(payload.body.bought), '["سئو"]');
  assert.equal(readCustomerReviewRequest(payload.body).sessions.length, 2);
  assert.equal(build(false).body.bought, null);
});

test('wiring: route, lazy entry, consent before sending, and no button for therapy notes', () => {
  assert.match(read('backend/routes/ai.js'), /router\.post\('\/customer-review', auth/);
  const app = read('app.js');
  assert.match(app, /'runCustomerReview'/);
  assert.match(app, /function _aiReviewAllowed\(\) \{[\s\S]{0,120}!\['medical', 'therapy'\]\.includes\(META\.jobId\)/);
  // جایی که مدیر واقعاً کار می‌کند: منوی ستون بُرد، منوی پرونده‌ها و جزئیات
  assert.match(read('app-sessions.js'), /_aiReviewAllowed\(\) \? `<button type="button" data-ai-text\$\{_aiTextHidden\(\)\} onclick="openCustomerReview/);
  assert.match(app, /class="row-menu-item" data-ai-text\$\{_aiTextHidden\(\)\} onclick="openCustomerReview/);
  const run = fn('runCustomerReview');
  assert.ok(run.indexOf('_aiConsent()') > 0 && run.indexOf('_aiConsent()') < run.indexOf('_apiFetch('));
  assert.match(read('privacy.html'), /مرور جلسه‌ها/);
});
