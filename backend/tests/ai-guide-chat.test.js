// چت راهنما: فقط از متن راهنما، بدون داده حساب، با سقف جدا. شبکه ساختگی است.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { createAiService } = require('../utils/aiProviders');
const { FEATURE, guideChat, guideMessages, parseGuideReply, readGuideRequest } = require('../utils/aiGuide');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const USER = { id: 'u1', role: 'owner' };
const code = expected => error => error.code === expected;
const body = extra => ({ question: 'چطور چک ثبت کنم؟', topics: ['cheques', 'expenses', 'invoice'], ...extra });

function setup(t, reply) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  const sent = [];
  const ai = createAiService(db, { fetchImpl: async (url, init) => {
    sent.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] }));
  } });
  const main = ai.saveProvider({ name: 'AvalAI', base_url: 'https://api.avalai.ir/v1', api_key: 'aa-secret-key-1234567890' });
  const save = extra => ai.saveSettings({ enabled: true, audience: 'admin', daily_per_user: 2, monthly_total: 50,
    guide_for_all: true, guide_daily_per_user: 3, routes: { text: { provider: main.id, model: 'm1' } }, ...extra });
  return { ai, sent, save };
}

test('phone, card, IBAN and email never leave; user text cannot carry unknown sections', () => {
  const request = readGuideRequest(body({ question: 'برای ۰۹۱۲ ۳۴۵ ۶۷۸۹ با کارت 6037-9975-1234-5678 و IR820540102680020817909002 و ali@example.com چک ۳۰ روزه', topics: ['cheques', 'nope'] }));
  assert.doesNotMatch(request.question, /6789|6037|IR82|example/);
  assert.match(request.question, /30 روزه/);
  assert.deepEqual(request.topics.map(topic => topic.id), ['cheques']);
  assert.throws(() => readGuideRequest(body({ question: ' ' })), code('text_required'));
  assert.throws(() => readGuideRequest(body({ topics: ['nope'] })), code('text_required'));
});

test('the model gets only topics this user can open, with the account\'s own words', () => {
  const request = readGuideRequest(body({ off: ['invoice'], words: { customer: 'بیمار"}\n{', customers: 'بیماران' }, history: [{ q: 'الف؟', a: 'ب' }, { q: 'بی‌جواب' }] }));
  const messages = guideMessages(request);
  assert.match(messages[0].content, /#cheques/);
  assert.doesNotMatch(messages[0].content, /#team-access|\{مشتری/);
  assert.match(messages[0].content, /#invoice \|.*خاموش/);
  assert.match(messages[0].content, /بیمار/);
  assert.deepEqual(messages.slice(1).map(message => message.role), ['user', 'assistant', 'user']);
});

test('answers stay inside the guide', () => {
  const request = readGuideRequest(body());
  const parse = reply => parseGuideReply(JSON.stringify(reply), request);
  assert.deepEqual(parse({ found: true, answer: '۱. «🧾 چک‌ها» را بزن.\n\n۲. ثبت کن.', topics: ['#cheques', 'x', 'cheques'] }),
    { found: true, answer: '۱. «🧾 چک‌ها» را بزن.\n۲. ثبت کن.', topics: ['cheques'] });
  // دکمه ساختگی یا لینک: متن مدل کنار می‌رود و برنامه قدم‌های خود راهنما را نشان می‌دهد.
  assert.equal(parse({ found: true, answer: 'دکمه «چاپ سه‌بعدی چک» را بزن', topics: ['cheques'] }).answer, '');
  assert.equal(parse({ found: true, answer: 'برو به https://evil.com', topics: ['cheques'] }).answer, '');
  assert.deepEqual(parse({ found: true, answer: 'حتماً می‌شود', topics: ['team-access'] }), { found: false, answer: '', topics: [] });
  assert.deepEqual(parse({ found: false, answer: 'پایتخت فرانسه پاریس است', topics: [] }), { found: false, answer: '', topics: [] });
  assert.throws(() => parseGuideReply('سلام', request), code('ai_bad_answer'));
});

test('guide chat opens to everyone on its own, with its own daily limit', async t => {
  const { ai, sent, save } = setup(t, { found: true, answer: 'بزن', topics: ['cheques'] });
  save();
  assert.equal(ai.available(USER, 'text'), false);
  assert.equal(ai.available(USER, 'text', FEATURE), true);
  await assert.rejects(ai.run(USER, { feature: 'goal_plan', messages: [] }), code('ai_not_allowed'));
  for (let i = 0; i < 3; i++) assert.equal((await guideChat(ai, USER, body())).found, true);
  await assert.rejects(guideChat(ai, USER, body()), code('daily_limit'));
  assert.equal(sent.length, 3);
  save({ audience: 'all' });
  // سؤال‌های راهنما سهم قابلیت‌های دیگر را کم نکرده‌اند.
  for (let i = 0; i < 2; i++) await ai.run(USER, { feature: 'goal_plan', messages: [] });
  await assert.rejects(ai.run(USER, { feature: 'goal_plan', messages: [] }), code('daily_limit'));
  save({ guide_for_all: false });
  await assert.rejects(guideChat(ai, USER, body()), code('ai_not_allowed'));
  save({ enabled: false });
  assert.equal(ai.available(USER, 'text', FEATURE), false);
});

test('monthly total still covers the guide, and an old open panel keeps the guide settings', async t => {
  const { ai, save } = setup(t, { found: false, topics: [] });
  save({ monthly_total: 1 });
  await guideChat(ai, USER, body());
  await assert.rejects(guideChat(ai, USER, body()), code('monthly_limit'));
  const kept = ai.saveSettings({ enabled: true, audience: 'admin', daily_per_user: 9, monthly_total: 9 });
  assert.deepEqual([kept.guide_for_all, kept.guide_daily_per_user], [true, 3]);
});

test('app side: consent first, only ids and words are sent, retry and account change are safe', () => {
  const guide = read('app-guide.js');
  const ask = guide.match(/async function tpGuideAsk[\s\S]*?\n\}/)[0];
  assert.ok(ask.indexOf('_aiConsent()') < ask.indexOf("'/api/ai/guide-chat'"));
  assert.doesNotMatch(ask, /_db\b/);
  assert.match(guide, /_tpGuideChat\.user !== user/);
  assert.match(read('backend/routes/ai.js'), /post\('\/guide-chat', auth,/);
  assert.match(read('privacy.html'), /چت راهنما/);
  assert.match(read('app-ai.js'), /guide_for_all/);
});
