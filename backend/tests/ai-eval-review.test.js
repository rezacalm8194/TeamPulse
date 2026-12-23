'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { readEvalReviewRequest, evalReviewMessages, parseEvalReviewReply, evalReview } = require('../utils/aiEvalReview');

const root = path.resolve(__dirname, '..', '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n/g, '\n');
const fnFrom = (source, name) => {
  const at = source.search(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.ok(at >= 0, name);
  return source.slice(at, source.indexOf('\n}\n', at) + 2);
};
const body = () => ({
  sessions: [{ n: 1, date: '1405/09/05', text: 'این هفته با ده مشتری تماس گرفت و دو فروش داشت. هنوز صبح‌ها دیر بیدار می‌شود.' }],
  coach_note: 'اعتمادبه‌نفسش در فروش خیلی بهتر شده است',
  rows: ['نظم: 4 از 10؛ دوره قبل 3؛ هدف 8'], previous_actions: 'روزی پنج تماس',
});
const reply = extra => JSON.stringify({
  achievements: [
    { session: 1, quote: 'با ده مشتری تماس گرفت', text: 'تماس با مشتری را جدی گرفت.' },
    { session: 0, quote: 'اعتمادبه‌نفسش در فروش خیلی بهتر شده', text: 'اعتمادبه‌نفس فروشش بیشتر شد.' },
    { session: 1, quote: 'در مسابقه اول شد', text: 'ساختگی' },
  ],
  summary: 'در فروش جلو رفت ولی نظم صبح هنوز گیر دارد.', next_steps: ['هفته‌ای 3 روز ساعت 6 بیدار شود'], ...extra,
});

test('needs notes or a few words from the coach, and refuses phone numbers', () => {
  assert.throws(() => readEvalReviewRequest({ rows: ['نظم: 4 از 10'] }), e => e.code === 'text_required');
  assert.equal(readEvalReviewRequest({ coach_note: body().coach_note }).sessions.length, 0);
  assert.throws(() => readEvalReviewRequest({ ...body(), previous_actions: 'زنگ به ۰۹۱۲۳۴۵۶۷۸۹' }), e => e.code === 'pii_not_allowed');
});

test('achievements keep only quotes found in the notes or in the coach words', () => {
  const out = parseEvalReviewReply(reply(), readEvalReviewRequest(body()));
  assert.deepEqual(out.achievements.map(a => a.session), [1, 0]);
  assert.equal(out.new_numbers, false); // «۳ روز» در قدم بعدی پیشنهاد است
  assert.equal(parseEvalReviewReply(reply({ summary: 'امتیازش 9 شد.' }), readEvalReviewRequest(body())).new_numbers, true);
  assert.throws(() => parseEvalReviewReply(reply({ next_steps: [] }), readEvalReviewRequest(body())), e => e.code === 'ai_bad_answer');
});

test('evalReview uses its own feature name; the model is told not to score', async () => {
  let opts;
  await evalReview({ run: async (_u, o) => { opts = o; return { text: reply() }; } }, { id: 1 }, body());
  assert.equal(opts.feature, 'eval_review');
  assert.match(evalReviewMessages(readEvalReviewRequest(body()))[1].content, /قدم‌های تعیین‌شده در دوره قبل: روزی پنج تماس/);
});

test('client sends only the sessions of that period, with scores against the previous period', () => {
  const ai = read('app-ai.js');
  const form = {
    id: 7, rows: [{ id: 1, label: 'نظم', maxScore: 10 }, { id: 2, label: 'فروش', maxScore: 10 }],
    periods: [
      { id: 11, date: '1405/08/30', scores: { 1: 3 }, actions: 'روزی پنج تماس' },
      { id: 12, date: null, scores: { 1: 4 }, targets: { 1: 8 }, notes: {} },
    ],
  };
  const sb = {
    _db: {
      students: [{ id: 5, name: 'مریم', lname: 'کریمی' }],
      sessions: [
        { id: 1, student_id: 5, date_jalali: '1405/08/10', note: 'مال دوره قبل' },
        { id: 2, student_id: 5, date_jalali: '1405/08/30', note: 'روز پایان دوره قبل' },
        { id: 3, student_id: 5, date_jalali: '1405/09/05', note: 'مریم کریمی ده تماس گرفت' },
        { id: 4, student_id: 5, date_jalali: '1405/12/05', note: 'جلسه آینده' },
      ],
    },
    _jalaliKey: d => Number(String(d || '').replace(/\D/g, '')) || 0, _jalaliToday: () => 14051001,
    _studentIdForForm: () => 5, loadEvalForms: () => [form], _evalAiKey: (a, b) => `${a}:${b}`, _isImportedEvalForm: () => false,
  };
  vm.createContext(sb);
  vm.runInContext(fnFrom(read('app.js'), '_evalPreviousPeriod'), sb);
  vm.runInContext(ai.match(/^const _aiNoteText = .*$/m)[0] + '\n' + ['_sanitizeCustomerBriefText', '_aiSessionTexts', '_evalReviewFind', '_buildEvalReviewPayload'].map(n => fnFrom(ai, n)).join('\n'), sb);
  const open = sb._buildEvalReviewPayload(7, 1, 'خیلی بهتر شد');
  assert.equal(JSON.stringify(open.sessionIds), '[3]');
  assert.equal(JSON.stringify(open.body.rows), JSON.stringify(['نظم: 4 از 10؛ دوره قبل 3؛ هدف 8']));
  assert.equal(open.body.previous_actions, 'روزی پنج تماس');
  assert.doesNotMatch(JSON.stringify(open.body), /مریم|کریمی/);
  const closed = sb._buildEvalReviewPayload(7, 0, '');
  assert.equal(JSON.stringify(closed.sessionIds), '[1,2]');
  assert.equal(closed.body.previous_actions, '');
});

test('steps of the previous period head the next one, never the first', () => {
  const app = read('app.js');
  const sb = { _jalaliKey: d => Number(String(d || '').replace(/\D/g, '')) || 0, escapeHtml: s => String(s).replace(/</g, '&lt;') };
  vm.createContext(sb);
  vm.runInContext(fnFrom(app, '_evalPreviousPeriod') + '\n' + fnFrom(app, '_evalPreviousStepsHtml'), sb);
  const periods = [{ id: 1, date: '1405/07/30', actions: 'قدیمی' }, { id: 2, date: '1405/08/30', actions: '<b>پنج تماس' }, { id: 3, date: null }];
  assert.equal(sb._evalPreviousStepsHtml({ periods }, periods[0]), '');
  assert.match(sb._evalPreviousStepsHtml({ periods }, periods[1]), /قدیمی/);
  assert.match(sb._evalPreviousStepsHtml({ periods }, periods[2]), /&lt;b>پنج تماس/);
  const end = fnFrom(app, 'endEvalPeriod');
  assert.match(end, /missing && _aiReviewAllowed\(\)/);
});

test('session prep shows the steps only while the period they belong to is open', () => {
  const board = read('app-sessions.js');
  const show = periods => {
    const sb = { _jalaliKey: d => Number(String(d || '').replace(/\D/g, '')) || 0, escapeHtml: s => String(s).replace(/</g, '&lt;'), escapeAttr: s => `'${s}'`,
      _primaryEvalFormId: () => (periods ? 7 : null), loadEvalForms: () => (periods ? [{ id: 7, periods }] : []) };
    vm.createContext(sb);
    vm.runInContext(fnFrom(read('app.js'), '_evalPreviousPeriod') + '\n' + fnFrom(board, '_sessPrepStepsHtml'), sb);
    return sb._sessPrepStepsHtml(5, 'مریم');
  };
  const closed = { id: 1, date: '1405/08/30', actions: '<b>پنج تماس' };
  assert.match(show([closed, { id: 2, date: null }]), /&lt;b>پنج تماس[\s\S]*openEvalFormDetail\(5,'مریم',7,1\)/);
  assert.equal(show([closed]), '');
  assert.equal(show([{ id: 2, date: null }]), '');
  assert.equal(show(null), '');
  assert.match(fnFrom(board, '_sessOpenPrep'), /todayHtml\+_sessPrepStepsHtml\(sid,name\)/);
});

test('wiring: route, lazy entries, consent before sending, panel for both form kinds', () => {
  const app = read('app.js');
  const ai = read('app-ai.js');
  assert.match(read('backend/routes/ai.js'), /router\.post\('\/eval-review', auth/);
  for (const name of ['openCustomerReview', 'runEvalReview', 'applyEvalReview']) assert.match(app, new RegExp(`'${name}'`));
  const run = fnFrom(ai, 'runEvalReview');
  assert.ok(run.indexOf('_aiConsent()') > 0 && run.indexOf('_aiConsent()') < run.indexOf('_apiFetch('));
  assert.equal(fnFrom(app, 'buildEvalTable').match(/_evalAiPanelHtml\(/g).length, 2);
});
