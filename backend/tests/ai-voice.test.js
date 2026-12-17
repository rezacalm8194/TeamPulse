// سنجش صدا: پذیرش فایل، امتیاز، و اجازه کاربر پیش از ارسال
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');
const { readAudio, voiceTest } = require('../utils/aiVoice');
const { createAiService } = require('../utils/aiProviders');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const code = expected => error => error.code === expected;
const audio = (type = 'audio/webm;codecs=opus', bytes = 2000) => `data:${type};base64,${Buffer.alloc(bytes, 7).toString('base64')}`;

test('recorded browser formats are accepted; others are refused', () => {
  assert.equal(readAudio(audio()).name, 'voice.webm');
  assert.equal(readAudio(audio('audio/mp4')).name, 'voice.m4a');
  for (const bad of [undefined, '', 5, audio('audio/webm', 10)]) assert.throws(() => readAudio(bad), code('audio_required'));
  for (const bad of ['data:text/html;base64,AAAA', 'data:audio/evil;base64,AAAA', 'https://x/y.webm']) assert.throws(() => readAudio(bad), code('invalid_audio'));
  assert.throws(() => readAudio(audio('audio/webm', 900000)), code('audio_too_large'));
});

test('the chosen model receives the recording and only the text comes back', async t => {
  const db = new Database(':memory:');
  t.after(() => db.close());
  let sent;
  const ai = createAiService(db, { fetchImpl: async (url, init) => { sent = { url: String(url), form: init.body }; return new Response(JSON.stringify({ text: ' سلام ' })); } });
  const { id } = ai.saveProvider({ name: 'x', base_url: 'https://api.avalai.ir/v1', api_key: 'aa-12345678' });
  const out = await voiceTest(ai, { id: 'a', role: 'admin' }, { audio: audio(), provider: id, model: 'gpt-transcribe' });
  assert.equal(out.text, 'سلام');
  assert.match(sent.url, /\/audio\/transcriptions$/);
  assert.equal(sent.form.get('model'), 'gpt-transcribe');
  assert.equal(sent.form.get('file').size, 2000);
});

test('the score ignores spacing and how numbers are written', () => {
  const source = read('app-ai.js');
  const context = vm.createContext({});
  const app = read('app.js');
  const at = app.search(/^function enDigits\(/m);
  vm.runInContext(app.slice(at, app.indexOf('\n}', at) + 2), context);
  vm.runInContext(source.slice(source.indexOf('const VOICE_SENTENCES'), source.indexOf('function _aiVoiceBenchHtml')).replace('const VOICE', 'var VOICE'), context);
  const { _voiceScore: score, VOICE_SENTENCES: lines } = context;
  lines.forEach(line => assert.equal(score(line, line), 100));
  assert.equal(score(lines[0], 'زنگ زدم به خانم کریمی قیمت ۲,۵۰۰,۰۰۰ تومان را پرسید و گفت شنبه صبح خبر می دهد'), 100);
  assert.equal(score(lines[0], 'زنگ زدم به خانم کریمی قیمت ۲ میلیون و ۵۰۰ هزار تومان را پرسید و گفت شنبه صبح خبر میدهد'), 100);
  assert.equal(score(lines[2], 'فردا ساعت ۱۰:۳۰ به علی رضایی زنگ بزنم و پیش فاکتور را برایش بفرستم'), 100);
  assert.equal(score(lines[3], '۲ هفته دیگه جلسه بعدی داریم قرارداد انبار رو هم باید تمدید کنم'), 100);
  assert.ok(score(lines[1], 'دیروز آقای احمدی آمد') < 50);
  assert.equal(score(lines[1], ''), 0);
});

test('every feature that sends user content asks once first', () => {
  const source = read('app-ai.js');
  for (const name of ['_goalAiSubmit', '_visitAiSubmit', 'fillSessionWithAi', 'splitTodosWithAi', 'readInvoicePhoto']) {
    const at = source.indexOf(`async function ${name}(`);
    if (at < 0) continue; // روی سایت اصلی «فاکتور از عکس» نیست
    const body = source.slice(at, source.indexOf('\n}\n', at));
    const ask = body.indexOf('_aiConsent()');
    assert.ok(ask > 0, name);
    assert.ok(ask < body.search(/_apiFetch\(|_visitRequest\(|_aiJob\(/), name);
  }
  assert.match(read('privacy.html'), /هوش مصنوعی/);
});
