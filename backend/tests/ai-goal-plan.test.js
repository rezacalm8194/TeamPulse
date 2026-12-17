// خواسته به برنامه: بررسی پاسخ مدل و ثبت نشدن چیزی بدون تأیید کاربر
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { goalPlan, parseGoalReply, readGoalRequest } = require('../utils/aiGoalPlan');
const { createAiService } = require('../utils/aiProviders');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const code = expected => error => error.code === expected;
const CTX = { answers: [], categories: ['سلامتی', 'درآمد و کسب‌وکار'] };
const PLAN = { title: 'هفته‌ای ۱۰ تماس فروش', days: 90, category: 'درآمد و کسب‌وکار', stages: ['الف', 'ب', 'ج'],
  first_action: 'فهرست ۱۰ مشتری را بنویس', habits: [{ title: 'دو تماس', icon: '📞' }], note: '' };
const parse = (value, ctx = CTX) => parseGoalReply(typeof value === 'string' ? value : JSON.stringify(value), ctx);

test('a valid plan passes, also inside a code fence', () => {
  assert.deepEqual(parse({ plan: PLAN }).plan, PLAN);
  assert.equal(parse('```json\n' + JSON.stringify({ plan: PLAN }) + '\n```').plan.title, PLAN.title);
});

test('oversized, wrong-typed and unknown values are trimmed to safe ones', () => {
  const { plan } = parse({ plan: { ...PLAN, title: '**' + 'ا'.repeat(400) + '**', days: 1e9, category: 'دیگر',
    stages: ['یک', 'یک', 5, null, 'دو', 'سه', 'چهار', 'پنج', 'شش'], first_action: {},
    habits: ['پیاده‌روی', { title: 'ب', icon: '<b>' }, { title: 'ج' }] } });
  assert.equal(plan.title.length, 150);
  assert.equal(plan.days, 90);
  assert.equal(plan.category, '');
  assert.deepEqual(plan.stages, ['یک', 'دو', 'سه', 'چهار', 'پنج']);
  assert.equal(plan.first_action, '');
  assert.deepEqual(plan.habits, [{ title: 'پیاده‌روی', icon: '🔥' }, { title: 'ب', icon: '🔥' }]);
});

test('questions are allowed once, at most two', () => {
  assert.deepEqual(parse({ questions: ['الف؟', 'ب؟', 'ج؟'] }), { questions: ['الف؟', 'ب؟'] });
  assert.throws(() => parse({ questions: ['الف؟'] }, { ...CTX, answers: [{ question: 'x', answer: 'y' }] }), code('ai_bad_answer'));
});

test('broken replies become one clear error', () => {
  for (const bad of ['', 'سلام', '{"plan":{"title":"ا"', '{}', '[]', '{"plan":{"title":"","stages":["a"]}}', '{"plan":{"title":"a","stages":[]}}']) {
    assert.throws(() => parse(bad), code('ai_bad_answer'), bad);
  }
});

test('empty wish is refused and an unanswered question is sent as unknown', () => {
  assert.throws(() => readGoalRequest({ wish: ' a ' }), code('wish_required'));
  assert.throws(() => readGoalRequest(undefined), code('wish_required'));
  assert.equal(readGoalRequest({ wish: 'فروش بیشتر', answers: [{ question: 'الان؟', answer: '' }] }).answers[0].answer, 'نمی‌دانم');
});

test('full path: availability follows the admin switch and the wish reaches the model as JSON', async t => {
  const db = new Database(':memory:');
  t.after(() => db.close());
  let sent;
  const ai = createAiService(db, { fetchImpl: async (url, init) => {
    sent = JSON.parse(init.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ plan: PLAN }) } }] }));
  } });
  const user = { id: 'u', role: 'owner' };
  const admin = { id: 'a', role: 'admin' };
  const { id } = ai.saveProvider({ name: 'x', base_url: 'https://api.avalai.ir/v1', api_key: 'aa-12345678' });
  const save = audience => ai.saveSettings({ enabled: true, audience, daily_per_user: 5, monthly_total: 5, routes: { text: { provider: id, model: 'm' } } });
  assert.equal(ai.available(admin), false);
  save('admin');
  assert.deepEqual([ai.available(admin), ai.available(user)], [true, false]);
  save('all');
  assert.equal(ai.available(user), true);
  assert.equal(ai.available(user, 'voice'), false);
  assert.equal((await goalPlan(ai, user, { wish: 'فروش بیشتر', categories: CTX.categories })).plan.title, PLAN.title);
  assert.deepEqual(sent.response_format, { type: 'json_object' });
  assert.match(sent.messages[1].content, /فروش بیشتر/);
});

test('a goal without a chosen deadline stays open-ended instead of ending today', () => {
  assert.match(read('app-extra.js'), /calendarDateFieldHtml\(prefix \+ '-deadline', [^\n]+, isAch\)/);
});

test('the AI module only opens a draft; saving stays in the goal form', () => {
  const all = read('app-ai.js');
  const source = all.slice(0, all.indexOf('let _visitAi'));
  assert.doesNotMatch(source, /_db\.(?:goals|habits|todos)|_save\(/);
  assert.match(source, /openAddGoal\(\{/);
  assert.match(read('app-extra.js'), /const habits = _commitGoalAiHabits\(goal\.id\);\s+_save\(\);/);
});
