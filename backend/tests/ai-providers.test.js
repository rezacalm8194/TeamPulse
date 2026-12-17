// زیرساخت هوش مصنوعی: سرویس قابل تعویض، نگهداری کلید، سقف مصرف و سرویس پشتیبان. شبکه ساختگی است.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { cleanBaseUrl, createAiService, dayStart, monthStart } = require('../utils/aiProviders');

const ADMIN = { id: 'boss', role: 'admin' };
const USER = { id: 'u1', role: 'owner' };
const KEY = 'aa-secret-key-1234567890';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const chat = text => json({ choices: [{ message: { content: text } }], usage: { prompt_tokens: 7, completion_tokens: 3 } });
const ask = { feature: 'x', messages: [{ role: 'user', content: 'متن محرمانه' }] };
const code = expected => error => error.code === expected;

function setup(t, reply = () => chat('سلام')) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  const calls = [];
  const clock = { now: Date.UTC(2026, 11, 17, 8) };
  const ai = createAiService(db, {
    now: () => clock.now,
    fetchImpl: async (url, init) => { calls.push({ url, init }); return reply(url, init, calls.length); },
  });
  const main = ai.saveProvider({ name: 'AvalAI', base_url: 'https://api.avalai.ir/v1/', api_key: KEY });
  const spare = ai.saveProvider({ name: 'Spare', base_url: 'https://api.other.com/v1', api_key: 'spare-key-123456' });
  const save = extra => ai.saveSettings({
    enabled: true, audience: 'admin', daily_per_user: 5, monthly_total: 50,
    routes: { text: { provider: main.id, model: 'm1', backup_provider: spare.id, backup_model: 'm2' } }, ...extra,
  });
  return { db, ai, calls, clock, main, spare, save };
}

test('base url accepts only public https hosts', () => {
  assert.equal(cleanBaseUrl(' https://api.avalai.ir/v1/ '), 'https://api.avalai.ir/v1');
  assert.equal(cleanBaseUrl('https://api.avalai.ir/v1/chat/completions'), 'https://api.avalai.ir/v1');
  for (const bad of ['', 'api.avalai.ir', 'http://api.avalai.ir/v1', 'https://localhost/v1', 'https://127.0.0.1/v1',
    'https://2130706433/v1', 'https://[::1]/v1', 'https://10.0.0.1', 'https://db.internal', 'https://u:p@a.com', 'https://a.com/v1?k=1']) {
    assert.throws(() => cleanBaseUrl(bad), code('invalid_base_url'), bad);
  }
});

test('key is encrypted at rest, never returned, and never reused for another host', t => {
  const { db, ai, main } = setup(t);
  assert.match(db.prepare('SELECT api_key FROM ai_providers WHERE id=?').get(main.id).api_key, /^tp1\./);
  assert.ok(!JSON.stringify([ai.listProviders(), ai.getSettings(), main]).includes(KEY));
  const renamed = ai.saveProvider({ id: main.id, name: 'نام تازه', base_url: 'https://api.avalai.ir/v2' });
  assert.equal(renamed.key_ok, true);
  assert.throws(() => ai.saveProvider({ id: main.id, name: 'x', base_url: 'https://evil.com/v1' }), code('key_required_for_new_url'));
  assert.throws(() => ai.saveProvider({ name: 'x', base_url: 'https://a.com/v1' }), code('key_required'));
});

test('request goes to the configured service with its key and without following redirects', async t => {
  const { ai, calls, save } = setup(t);
  save();
  const result = await ai.run(ADMIN, ask);
  assert.deepEqual([result.text, result.provider, result.used_backup], ['سلام', 'AvalAI', false]);
  assert.equal(calls[0].url, 'https://api.avalai.ir/v1/chat/completions');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer ' + KEY);
  assert.equal(calls[0].init.redirect, 'error');
  assert.equal(JSON.parse(calls[0].init.body).model, 'm1');
});

test('changing provider in settings changes the destination with no code change', async t => {
  const { ai, calls, save, spare } = setup(t);
  save({ routes: { text: { provider: spare.id, model: 'other' } } });
  await ai.run(ADMIN, ask);
  assert.equal(calls[0].url, 'https://api.other.com/v1/chat/completions');
});

test('backup answers when the main service fails; both failing reports the first error', async t => {
  let down = /avalai/;
  const { ai, save } = setup(t, url => (down.test(url) ? json({ error: { message: 'bad key ' + KEY } }, 401) : chat('از پشتیبان')));
  save();
  const result = await ai.run(ADMIN, ask);
  assert.deepEqual([result.text, result.used_backup], ['از پشتیبان', true]);
  down = /./;
  await assert.rejects(ai.run(ADMIN, ask), error => error.code === 'provider_auth' && !error.detail.includes(KEY));
});

test('off switch and admin-only audience block the request before any network call', async t => {
  const { ai, calls, save } = setup(t);
  await assert.rejects(ai.run(ADMIN, ask), code('ai_disabled'));
  save();
  await assert.rejects(ai.run(USER, ask), code('ai_not_allowed'));
  assert.equal(calls.length, 0);
  save({ audience: 'all' });
  await ai.run(USER, ask);
});

test('daily and monthly limits hold under parallel requests and reset with the Tehran day', async t => {
  const { ai, calls, clock, save } = setup(t);
  save({ audience: 'all', daily_per_user: 2, monthly_total: 4 });
  const burst = await Promise.allSettled([1, 2, 3, 4].map(() => ai.run(USER, ask)));
  assert.equal(burst.filter(r => r.status === 'fulfilled').length, 2);
  assert.equal(burst.find(r => r.status === 'rejected').reason.code, 'daily_limit');
  assert.equal(calls.length, 2);
  clock.now += 86400000;
  await ai.run(USER, ask);
  await ai.run(ADMIN, ask);
  await assert.rejects(ai.run(ADMIN, ask), code('monthly_limit'));
});

test('rejected requests do not use the quota; timeouts do', async t => {
  let mode = 'reject';
  const { ai, save } = setup(t, () => {
    if (mode === 'timeout') throw new DOMException('t', 'TimeoutError');
    return json({}, 500);
  });
  save({ routes: { text: { provider: ai.listProviders()[0].id, model: 'm' } } });
  await assert.rejects(ai.run(ADMIN, ask), code('provider_down'));
  assert.equal(ai.usage().requests, 0);
  mode = 'timeout';
  await assert.rejects(ai.run(ADMIN, ask), code('provider_timeout'));
  assert.equal(ai.usage().requests, 1);
});

test('usage log keeps counts but no prompt or answer', async t => {
  const { db, ai, save } = setup(t);
  save();
  await ai.run(ADMIN, ask);
  const rows = JSON.stringify(db.prepare('SELECT * FROM ai_usage').all());
  assert.match(rows, /"input_tokens":7,"output_tokens":3/);
  assert.doesNotMatch(rows, /محرمانه|سلام/);
});

test('models that want max_completion_tokens are retried once', async t => {
  const { ai, calls, save } = setup(t, (url, init) => (JSON.parse(init.body).max_tokens
    ? json({ error: { message: "Use 'max_completion_tokens' instead." } }, 400) : chat('ok')));
  save();
  assert.equal((await ai.run(ADMIN, ask)).used_backup, false);
  assert.equal(calls.length, 2);
});

test('connection test covers text, image and voice before the main switch is on', async t => {
  const { ai, calls, main } = setup(t, url => (/audio/.test(url) ? json({ text: '' }) : chat('قرمز')));
  for (const kind of ['text', 'image', 'voice']) await ai.testConnection(ADMIN, { provider: main.id, model: 'm', kind });
  assert.match(calls[1].init.body, /data:image\/png;base64,/);
  assert.equal(calls[2].url, 'https://api.avalai.ir/v1/audio/transcriptions');
  assert.equal(calls[2].init.body.get('file').type, 'audio/wav');
  await assert.rejects(ai.testConnection(ADMIN, { provider: main.id, model: '', kind: 'text' }), code('route_model_required'));
});

test('model list is normalised and a selected provider cannot be deleted', async t => {
  const { ai, main, spare, save } = setup(t, () => json({ data: [
    { id: 'b', mode: 'chat', pricing: { input: 1.4, output: 4.4 } }, { id: 'a' }, { id: 'a' }, null] }));
  assert.deepEqual(await ai.listModels(main.id), [
    { id: 'a', mode: '', input_price: null, output_price: null }, { id: 'b', mode: 'chat', input_price: 1.4, output_price: 4.4 }]);
  save();
  assert.throws(() => ai.deleteProvider(spare.id), code('provider_in_use'));
  save({ routes: {} });
  ai.deleteProvider(spare.id);
  assert.equal(ai.listProviders().length, 1);
});

test('invalid settings are refused', t => {
  const { save, main } = setup(t);
  assert.throws(() => save({ daily_per_user: 0 }), code('invalid_daily_limit'));
  assert.throws(() => save({ monthly_total: 'x' }), code('invalid_monthly_limit'));
  assert.throws(() => save({ routes: { text: { provider: main.id } } }), code('route_model_required'));
  assert.throws(() => save({ routes: { text: { provider: 'gone', model: 'm' } } }), code('route_provider_required'));
});

test('day and Persian month boundaries are in Tehran time', () => {
  const now = Date.UTC(2026, 11, 17, 8); // ۲۶ آذر ۱۴۰۵
  assert.equal(new Date(dayStart(now)).toISOString(), '2026-12-16T20:30:00.000Z');
  assert.equal(new Date(monthStart(now)).toISOString(), '2026-11-21T20:30:00.000Z');
});

test('panel module is wired into every static list', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
  for (const file of ['app.js', 'sw.js', 'scripts/precompress-assets.js', 'backend/utils/staticServing.js']) assert.match(read(file), /app-ai\.js/, file);
  assert.match(read('app.js'), /onclick="openAiAdmin\(\)"/);
});

test('reasoning effort is sent when asked and dropped for models that refuse it', async t => {
  const Database = require('better-sqlite3');
  const { createAiService } = require('../utils/aiProviders');
  const db = new Database(':memory:');
  t.after(() => db.close());
  const sent = [];
  const refuse = message => new Response(JSON.stringify({ error: { message } }), { status: 400 });
  const ai = createAiService(db, { fetchImpl: async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push([body.reasoning_effort, body.max_tokens, body.max_completion_tokens]);
    if (body.model === 'old' && body.reasoning_effort) return refuse('Unrecognized request argument supplied: reasoning_effort');
    if (body.model === 'old' && body.max_tokens) return refuse("Use 'max_completion_tokens' instead.");
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }));
  } });
  const { id } = ai.saveProvider({ name: 'x', base_url: 'https://api.avalai.ir/v1', api_key: 'aa-12345678' });
  const run = (model, extra) => ai.runWith({ id: 'a', role: 'admin' }, { provider: id, model, kind: 'text', feature: 't', messages: [], maxTokens: 9, ...extra });
  await run('new', { effort: 'low' });
  await run('new', {});
  assert.deepEqual(sent.splice(0), [['low', 9, undefined], [undefined, 9, undefined]]);
  assert.equal((await run('old', { effort: 'low' })).text, 'ok');
  assert.deepEqual(sent, [['low', 9, undefined], [undefined, 9, undefined], [undefined, undefined, 9]]);
});
