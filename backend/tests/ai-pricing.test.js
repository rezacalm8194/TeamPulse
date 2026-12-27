'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { createAiService } = require('../utils/aiProviders');

function memDb() {
  return new Database(':memory:');
}

test('getPricing fetches, normalizes, caches, refreshes, and reports usage_by_kind', async () => {
  const db = memDb();
  let calls = 0;
  let nowMs = 1798350000000;
  const fetchImpl = async url => {
    calls += 1;
    assert.equal(url, 'https://api.avalai.ir/public/models');
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          data: [
            { id: 'gpt-6-luna', mode: 'chat', pricing: { input: 0.1, output: 0.5 } },
            { id: 'scribe_v2', mode: 'audio_transcription', pricing: { input: 0, output: 0, input_cost_per_second: 0.000062 } },
            { id: 'gemini-3.8-flash-lite-tts', mode: 'audio_speech', pricing: { input: 0.5, audio_output: 6, output: 6 } },
            { id: 'eleven_v3', mode: 'audio_speech', pricing: { input: 0, output: 0, output_cost_per_second: 0.0014 } },
            { id: 'no-price', mode: 'chat' },
          ],
        };
      },
    };
  };

  const ai = createAiService(db, { fetchImpl, now: () => nowMs });
  db.prepare(`
    INSERT INTO ai_usage (account_id, feature, kind, provider_name, model, status, input_tokens, output_tokens, created_at)
    VALUES ('u1', 'guide_chat', 'text', 'AvalAI', 'gpt-6-luna', 'ok', 3000, 200, ?)
  `).run(nowMs);

  const first = await ai.getPricing();
  assert.equal(calls, 1);
  assert.equal(first.cached, false);
  assert.equal(first.models['gpt-6-luna'].input, 0.1);
  assert.equal(first.models['gpt-6-luna'].output, 0.5);
  assert.equal(first.models['scribe_v2'].input_per_sec, 0.000062);
  assert.equal(first.models['gemini-3.8-flash-lite-tts'].output, 6);
  assert.equal(first.models['eleven_v3'].output_per_sec, 0.0014);
  assert.equal(first.models['no-price'], undefined);
  assert.equal(first.usage_by_kind.text.requests, 1);
  assert.equal(first.usage_by_kind.text.input_tokens, 3000);

  // Cached hit within 6h
  const second = await ai.getPricing();
  assert.equal(calls, 1);
  assert.equal(second.cached, true);

  // Explicit refresh bypasses cache
  nowMs += 1000;
  const third = await ai.getPricing({ refresh: true });
  assert.equal(calls, 2);
  assert.equal(third.cached, false);
});

test('getPricing falls back cleanly when AvalAI is unreachable', async () => {
  const db = memDb();
  const ai = createAiService(db, {
    fetchImpl: async () => { throw new Error('network_down'); },
  });
  const res = await ai.getPricing();
  assert.equal(res.error, 'pricing_unavailable');
  assert.deepEqual(res.models, {});
  assert.equal(res.usage_by_kind.text.requests, 0);
});

test('routes/ai.js and app-ai.js wire live AvalAI pricing estimator', () => {
  const root = path.resolve(__dirname, '..', '..');
  const routeSrc = fs.readFileSync(path.join(root, 'backend/routes/ai.js'), 'utf8');
  const uiSrc = fs.readFileSync(path.join(root, 'app-ai.js'), 'utf8');

  assert.match(routeSrc, /router\.get\('\/admin\/pricing'/);
  assert.match(uiSrc, /id="ai-monthly"[^>]+oninput="_aiRenderCostEstimate\(\)"/);
  assert.match(uiSrc, /id="ai-cost-box"/);
  assert.match(uiSrc, /id="ai-usd-rate"/);
  assert.match(uiSrc, /function _aiRenderCostEstimate\(/);
  assert.match(uiSrc, /_aiRequest\('\/pricing'/);
});
