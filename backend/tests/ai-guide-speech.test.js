// خواندن جواب راهنما با صدا: شکل درخواست هر مدل، قالب پاسخ و سقف. شبکه ساختگی است.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { createAiService } = require('../utils/aiProviders');
const { pcmToWav, readSpeech } = require('../utils/aiSpeech');
const { SPEECH_FEATURE, guideChat, guideSpeech, speechText } = require('../utils/aiGuide');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const USER = { id: 'u1', role: 'owner' };
const ADMIN = { id: 'boss', role: 'admin' };
const code = expected => error => error.code === expected;
const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(500, 1)]);
const refuse = message => new Response(JSON.stringify({ error: { message } }), { status: 400 });

function setup(t, reply) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  const sent = [];
  const ai = createAiService(db, { fetchImpl: async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push({ url, body });
    return /chat/.test(url)
      ? new Response(JSON.stringify({ choices: [{ message: { content: '{"found":false}' } }] })) : reply(body, url);
  } });
  const main = ai.saveProvider({ name: 'AvalAI', base_url: 'https://api.avalai.ir/v1', api_key: 'aa-secret-key-1234567890' });
  const save = (speech, extra) => ai.saveSettings({ enabled: true, audience: 'admin', daily_per_user: 2, monthly_total: 50, guide_for_all: true, guide_daily_per_user: 2,
    routes: { text: { provider: main.id, model: 'm1' }, speech: { provider: main.id, ...speech } }, ...extra });
  return { ai, sent, save, main };
}

test('Gemini gets a Persian voice object; a refused format falls back once and is remembered', async t => {
  const { ai, sent, save } = setup(t, body => (body.response_format === 'mp3' ? refuse('unsupported response_format') : new Response(pcmToWav(Buffer.alloc(4000)))));
  save({ model: 'gemini-test-a-tts' });
  const first = await guideSpeech(ai, USER, { text: 'دکمه «چک‌ها» را بزن' });
  assert.match(first.audio, /^data:audio\/wav;base64,/);
  assert.equal(sent[0].url, 'https://api.avalai.ir/v1/audio/speech');
  assert.deepEqual(sent[0].body, { model: 'gemini-test-a-tts', input: 'دکمه چک‌ها را بزن.', voice: { name: 'Kore', languageCode: 'fa-IR' }, response_format: 'mp3' });
  assert.equal(sent.length, 2);
  await guideSpeech(ai, USER, { text: 'دوباره' });
  assert.deepEqual([sent.length, sent[2].body.response_format], [3, 'wav']);
});

test('other models use a plain voice name; without one the admin is told', async t => {
  const { ai, sent, save } = setup(t, () => new Response(mp3));
  save({ model: 'eleven_v3' });
  await assert.rejects(guideSpeech(ai, USER, { text: 'سلام' }), code('voice_required'));
  assert.equal(sent.length, 0);
  save({ model: 'eleven_v3', voice: 'EXAVITQu4vr4xnSDxMaL' });
  assert.match((await guideSpeech(ai, USER, { text: 'سلام' })).audio, /^data:audio\/mpeg/);
  assert.equal(sent[0].body.voice, 'EXAVITQu4vr4xnSDxMaL');
  assert.throws(() => save({ model: 'x', voice: '<script>' }), code('invalid_voice'));
});

test('audio is recognised by its bytes and raw PCM becomes a playable WAV', () => {
  const pcm = Buffer.alloc(2001, 5);
  const wav = readSpeech({ bytes: pcm, type: 'audio/L16;rate=16000' }, 'mp3');
  assert.equal(wav.type, 'audio/wav');
  assert.deepEqual([wav.bytes.toString('latin1', 0, 4), wav.bytes.readUInt32LE(24), wav.bytes.readUInt32LE(40)], ['RIFF', 16000, 2000]);
  assert.equal(readSpeech({ bytes: Buffer.from('{"error":"x"}'.padEnd(400)), type: 'application/json' }, 'pcm'), null);
  assert.equal(readSpeech({ bytes: Buffer.alloc(10), type: 'audio/mpeg' }, 'mp3'), null);
});

test('spoken text has no marks, emoji, phone or email, and each step is a sentence', () => {
  assert.equal(speechText('۱. «🧾 چک‌ها» را بزن\n۲. منوی ⋮ را باز کن.'), '1. چک‌ها را بزن.\n2. منوی سه‌نقطه را باز کن.');
  assert.doesNotMatch(speechText('به ۰۹۱۲۳۴۵۶۷۸۹ یا a@b.com'), /0912|@/);
  assert.ok(speechText('ا'.repeat(5000)).length < 950);
});

test('listening has its own daily share, separate from asking', async t => {
  const { ai, save } = setup(t, () => new Response(mp3));
  save({ model: 'tts-x' });
  assert.equal(ai.available(USER, 'speech', SPEECH_FEATURE), true);
  assert.equal(ai.available(USER, 'speech'), false);
  const ask = () => guideChat(ai, USER, { question: 'چک؟', topics: ['cheques'] });
  for (let i = 0; i < 2; i++) { await guideSpeech(ai, USER, { text: 'سلام' }); await ask(); }
  await assert.rejects(guideSpeech(ai, USER, { text: 'سلام' }), code('daily_limit'));
  await assert.rejects(ask(), code('daily_limit'));
});

test('admin test returns a playable sample; an old open panel keeps the speech settings', async t => {
  const { ai, save, main } = setup(t, () => new Response(mp3));
  const result = await ai.testConnection(ADMIN, { provider: main.id, model: 'gemini-test-b-tts', kind: 'speech', voice: 'Leda' });
  assert.match(result.audio, /^data:audio\/mpeg;base64,/);
  save({ model: 'gemini-test-b-tts', voice: 'Leda' });
  const kept = ai.saveSettings({ enabled: true, audience: 'admin', daily_per_user: 9, monthly_total: 9, routes: { text: { provider: main.id, model: 'm1' } } });
  assert.deepEqual([kept.routes.speech.model, kept.routes.speech.voice], ['gemini-test-b-tts', 'Leda']);
});

test('app side: only the answer is sent, replay is free, leaving the page stops the sound', () => {
  const guide = read('app-guide.js');
  assert.match(guide, /'\/api\/ai\/guide-speech', \{[^}]*JSON\.stringify\(\{ text: turn\.a \}\)/);
  assert.match(guide, /if \(!turn\.audio\)/);
  assert.match(guide, /getElementById\('tp-guide-chat'\)\) \{ clearInterval\(watch\); tpGuideStopSpeak\(\); \}/);
  assert.match(read('backend/routes/ai.js'), /post\('\/guide-speech', auth,/);
  assert.match(read('privacy.html'), /خواندن جواب با صدا/);
});
