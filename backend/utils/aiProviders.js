'use strict';

// زیرساخت هوش مصنوعی: سرویس‌ها، انتخاب مدل برای هر کاربرد، سقف مصرف و سرویس پشتیبان.
// هر سرویسی که ساختار OpenAI را بپذیرد (/models، /chat/completions، /audio/transcriptions)
// فقط با نشانی پایه و کلید از پنل مدیریت وصل می‌شود.
// کلیدها رمزشده ذخیره می‌شوند و هیچ‌وقت به مرورگر برنمی‌گردند. متن درخواست و پاسخ ثبت نمی‌شود.

const net = require('node:net');
const { randomUUID } = require('node:crypto');
const { encryptSecret, decryptSecret, canEncryptSecrets } = require('./secretBox');
const { maskSecret } = require('./balePayCore');
const { requestSpeech } = require('./aiSpeech');

const KINDS = ['text', 'image', 'voice', 'speech'];
const DEFAULTS = { enabled: false, audience: 'admin', daily_per_user: 20, monthly_total: 1000, guide_for_all: false, guide_daily_per_user: 30 };
// چت راهنما سقف روزانه خودش را دارد تا سؤال پرسیدن، سهم بقیه قابلیت‌ها را تمام نکند. سقف ماهانه کل مشترک است.
const GUIDE_FEATURE = 'guide_chat';
const GUIDE_SPEECH_FEATURE = 'guide_speech';
const GUIDE_FEATURES = [GUIDE_FEATURE, GUIDE_SPEECH_FEATURE];
// پروکسی سرور بعد از حدود ۶۰ ثانیه قطع می‌کند؛ اصلی و پشتیبان روی هم باید در آن جا شوند.
const PRIMARY_TIMEOUT_MS = 35000;
const BACKUP_TIMEOUT_MS = 18000;
// عکس در پس‌زمینه خوانده می‌شود (aiJobs) و به سقف وب‌سرور محدود نیست.
const IMAGE_TIMEOUTS_MS = [90000, 60000];
const MAX_MODELS = 2000;
const AVALAI_PUBLIC_MODELS_URL = 'https://api.avalai.ir/public/models';
const PRICING_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const TEHRAN_OFFSET_MS = 3.5 * 60 * 60 * 1000;
// درخواستی که پاسخ قطعی «نه» گرفته هزینه ندارد و در سقف شمرده نمی‌شود.
const COUNTED = "status IN ('pending','ok','timeout')";

class AiError extends Error {
  constructor(code, status = 422, detail = '') {
    super(code);
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

function cleanVoice(value) {
  const voice = String(value || '').trim();
  if (!/^[A-Za-z0-9 ._-]{0,60}$/.test(voice)) throw new AiError('invalid_voice', 400);
  return voice;
}

function ensureAiSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_providers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      base_url TEXT NOT NULL,
      api_key TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ai_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ai_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      feature TEXT NOT NULL,
      kind TEXT NOT NULL,
      provider_name TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      error_code TEXT NOT NULL DEFAULT '',
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      ms INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ai_usage_time ON ai_usage(created_at);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_account ON ai_usage(account_id, created_at);
  `);
}

function isPrivateHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (net.isIP(host)) return true; // سرویس واقعی همیشه نام دامنه دارد.
  return !host.includes('.') || /\.(?:local|localhost|internal|lan|home|test)$/.test(host);
}

function cleanBaseUrl(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new AiError('invalid_base_url', 400); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || isPrivateHost(url.hostname)) {
    throw new AiError('invalid_base_url', 400);
  }
  // اگر کسی نشانی کامل یک مسیر را چسباند، فقط پایه نگه داشته شود.
  const path = url.pathname.replace(/\/+$/, '').replace(/\/(?:chat\/completions|models|audio\/transcriptions)$/, '');
  return url.origin + path;
}

function cleanInt(value, min, max, code) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new AiError(code, 400);
  return n;
}

// ابتدای روز و ماه شمسی به وقت تهران، به میلی‌ثانیه
function dayStart(now) {
  return Math.floor((now + TEHRAN_OFFSET_MS) / 86400000) * 86400000 - TEHRAN_OFFSET_MS;
}
function monthStart(now) {
  const day = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { timeZone: 'Asia/Tehran', day: 'numeric' })
    .formatToParts(new Date(now)).find(p => p.type === 'day').value;
  return dayStart(now) - (Number(day) - 1) * 86400000;
}

function createAiService(db, { fetchImpl = (...args) => fetch(...args), now = () => Date.now() } = {}) {
  ensureAiSchema(db);
  let pricingCache = null;

  const providerRow = id => db.prepare('SELECT * FROM ai_providers WHERE id=?').get(String(id || ''));

  function publicProvider(row) {
    const key = decryptSecret(row.api_key);
    return {
      id: row.id,
      name: row.name,
      base_url: row.base_url,
      enabled: !!row.enabled,
      // کلیدی که با رمز فعلی سرور باز نمی‌شود باید دوباره وارد شود.
      key_ok: !!key,
      key_hint: maskSecret(key),
    };
  }

  function listProviders() {
    return db.prepare('SELECT * FROM ai_providers ORDER BY created_at, id').all().map(publicProvider);
  }

  function saveProvider(input = {}) {
    const existing = input.id ? providerRow(input.id) : null;
    if (input.id && !existing) throw new AiError('provider_not_found', 404);
    const name = String(input.name || '').trim().slice(0, 60);
    if (!name) throw new AiError('name_required', 400);
    const baseUrl = cleanBaseUrl(input.base_url);
    const key = String(input.api_key || '').trim();
    if (key && !/^[\x21-\x7e]{8,500}$/.test(key)) throw new AiError('invalid_key', 400);
    // کلید قبلی فقط برای همان میزبان قبلی است؛ نباید به نشانی تازه فرستاده شود.
    const moved = existing && new URL(existing.base_url).origin !== new URL(baseUrl).origin;
    if (!key && (!existing || moved)) throw new AiError(moved ? 'key_required_for_new_url' : 'key_required', 400);
    if (key && !canEncryptSecrets()) throw new AiError('encryption_unavailable', 409);
    const id = existing ? existing.id : randomUUID();
    const enabled = input.enabled === false ? 0 : 1;
    const stored = key ? encryptSecret(key) : existing.api_key;
    const ts = now();
    db.prepare(`
      INSERT INTO ai_providers (id, name, base_url, api_key, enabled, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, base_url=excluded.base_url,
        api_key=excluded.api_key, enabled=excluded.enabled, updated_at=excluded.updated_at
    `).run(id, name, baseUrl, stored, enabled, ts, ts);
    return publicProvider(providerRow(id));
  }

  function getSettings() {
    let saved = {};
    try { saved = JSON.parse(db.prepare('SELECT data FROM ai_settings WHERE id=1').get()?.data || '{}'); } catch { /* پیش‌فرض */ }
    const routes = {};
    for (const kind of KINDS) {
      routes[kind] = { provider: '', model: '', backup_provider: '', backup_model: '',
        ...(kind === 'speech' ? { voice: '', backup_voice: '' } : {}), ...(saved.routes?.[kind] || {}) };
    }
    return { ...DEFAULTS, ...saved, routes };
  }

  function deleteProvider(id) {
    if (!providerRow(id)) throw new AiError('provider_not_found', 404);
    const used = Object.values(getSettings().routes).some(r => r.provider === id || r.backup_provider === id);
    if (used) throw new AiError('provider_in_use', 409);
    db.prepare('DELETE FROM ai_providers WHERE id=?').run(id);
  }

  function saveSettings(input = {}) {
    const current = getSettings();
    const routes = {};
    for (const kind of KINDS) {
      // پنل قدیمیِ باز، بخش «خواندن با صدا» را نمی‌شناسد؛ تنظیم آن پاک نشود.
      if (kind === 'speech' && !input.routes?.speech) { routes[kind] = current.routes[kind]; continue; }
      const raw = input.routes?.[kind] || {};
      const pair = (provider, model) => {
        const p = String(provider || '');
        const m = String(model || '').trim().slice(0, 200);
        if (!p && !m) return ['', ''];
        if (!p || !providerRow(p)) throw new AiError('route_provider_required', 400);
        if (!m) throw new AiError('route_model_required', 400);
        return [p, m];
      };
      const [provider, model] = pair(raw.provider, raw.model);
      const [backupProvider, backupModel] = pair(raw.backup_provider, raw.backup_model);
      if (backupProvider && !provider) throw new AiError('route_provider_required', 400);
      routes[kind] = { provider, model, backup_provider: backupProvider, backup_model: backupModel };
      if (kind === 'speech') Object.assign(routes[kind], { voice: cleanVoice(raw.voice), backup_voice: cleanVoice(raw.backup_voice) });
    }
    const settings = {
      enabled: input.enabled === true,
      audience: input.audience === 'all' ? 'all' : 'admin',
      daily_per_user: cleanInt(input.daily_per_user, 1, 1000, 'invalid_daily_limit'),
      monthly_total: cleanInt(input.monthly_total, 1, 1000000, 'invalid_monthly_limit'),
      // پنل قدیمی که هنوز باز مانده این دو را نمی‌فرستد؛ مقدار قبلی می‌ماند.
      guide_for_all: input.guide_for_all === undefined ? current.guide_for_all : input.guide_for_all === true,
      guide_daily_per_user: input.guide_daily_per_user === undefined ? current.guide_daily_per_user
        : cleanInt(input.guide_daily_per_user, 1, 1000, 'invalid_daily_limit'),
      routes,
    };
    db.prepare('INSERT INTO ai_settings (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data')
      .run(JSON.stringify(settings));
    return getSettings();
  }

  function usage() {
    const since = monthStart(now());
    const total = db.prepare(`
      SELECT COUNT(*) requests, COALESCE(SUM(input_tokens),0) input_tokens, COALESCE(SUM(output_tokens),0) output_tokens
      FROM ai_usage WHERE created_at>=? AND ${COUNTED}`).get(since);
    const failed = db.prepare("SELECT COUNT(*) n FROM ai_usage WHERE created_at>=? AND status IN ('failed','timeout')").get(since).n;
    const today = db.prepare(`SELECT COUNT(*) n FROM ai_usage WHERE created_at>=? AND ${COUNTED}`).get(dayStart(now())).n;
    return { ...total, failed, today };
  }

  function usageByKind() {
    const since = monthStart(now());
    const rows = db.prepare(`
      SELECT kind, COUNT(*) requests, COALESCE(SUM(input_tokens),0) input_tokens, COALESCE(SUM(output_tokens),0) output_tokens
      FROM ai_usage WHERE created_at>=? AND ${COUNTED} GROUP BY kind`).all(since);
    const out = {};
    for (const k of KINDS) out[k] = { requests: 0, input_tokens: 0, output_tokens: 0 };
    for (const r of rows) {
      if (out[r.kind]) out[r.kind] = { requests: r.requests, input_tokens: r.input_tokens, output_tokens: r.output_tokens };
    }
    return out;
  }

  async function getPricing({ refresh = false } = {}) {
    const ts = now();
    const byKind = usageByKind();
    if (!refresh && pricingCache && (ts - pricingCache.fetched_at) < PRICING_CACHE_TTL_MS) {
      return { source: 'avalai', fetched_at: pricingCache.fetched_at, cached: true, models: pricingCache.models, usage_by_kind: byKind };
    }
    const num = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
    try {
      const response = await fetchImpl(AVALAI_PUBLIC_MODELS_URL, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error('http_' + response.status);
      const body = await response.json();
      const rows = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : null;
      if (!rows) throw new Error('bad_body');
      const models = {};
      for (const m of rows) {
        if (!m || typeof m.id !== 'string' || !m.id || !m.pricing || typeof m.pricing !== 'object') continue;
        const p = m.pricing;
        const entry = {
          mode: typeof m.mode === 'string' ? m.mode.slice(0, 40) : '',
          input: num(p.input),
          output: num(p.audio_output ?? p.output),
          input_per_sec: num(p.input_cost_per_second),
          output_per_sec: num(p.output_cost_per_second),
          input_per_char: num(p.input_cost_per_character),
        };
        if (entry.input !== null || entry.output !== null || entry.input_per_sec !== null || entry.output_per_sec !== null || entry.input_per_char !== null) {
          models[m.id.slice(0, 200)] = entry;
        }
      }
      pricingCache = { fetched_at: ts, models };
      return { source: 'avalai', fetched_at: ts, cached: false, models, usage_by_kind: byKind };
    } catch (_) {
      return {
        source: 'avalai',
        fetched_at: pricingCache?.fetched_at || null,
        cached: !!pricingCache,
        error: 'pricing_unavailable',
        models: pricingCache?.models || {},
        usage_by_kind: byKind,
      };
    }
  }

  // binary: پاسخ صدا، همان بایت‌ها
  async function request(provider, path, init, timeoutMs, binary = false) {
    const key = decryptSecret(provider.api_key);
    if (!key) throw new AiError('key_unreadable');
    let response;
    let text;
    let bytes;
    try {
      response = await fetchImpl(provider.base_url + path, {
        ...init,
        headers: { ...(init.headers || {}), Accept: 'application/json', Authorization: 'Bearer ' + key },
        // ریدایرکت کلید را به میزبان دیگری می‌برد.
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (binary && response.ok) bytes = Buffer.from(await response.arrayBuffer());
      else text = await response.text();
    } catch (error) {
      const timeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      throw new AiError(timeout ? 'provider_timeout' : 'provider_unreachable');
    }
    if (bytes) return { bytes, type: String(response.headers.get('content-type') || '') };
    let body = null;
    try { body = JSON.parse(text); } catch { /* پاسخ غیر JSON */ }
    if (!response.ok) {
      const raw = body?.error?.message || body?.message || (typeof body?.error === 'string' ? body.error : '');
      const detail = String(raw || '').split(key).join('***').replace(/\b(?:sk|aa|key)-[^\s"',]+/gi, '***').slice(0, 300);
      const code = response.status === 401 ? 'provider_auth'
        : response.status === 402 ? 'provider_credit'
          : response.status === 403 ? 'provider_forbidden'
            : response.status === 404 ? 'provider_not_found_path'
              : response.status === 429 ? 'provider_rate_limit'
                : response.status >= 500 ? 'provider_down' : 'provider_rejected';
      const failure = new AiError(code, 422, detail);
      failure.httpStatus = response.status;
      throw failure;
    }
    if (!body || typeof body !== 'object') throw new AiError('provider_bad_response');
    return body;
  }

  const post = (provider, path, payload, timeoutMs) => request(provider, path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  }, timeoutMs);

  async function listModels(id) {
    const provider = providerRow(id);
    if (!provider) throw new AiError('provider_not_found', 404);
    const body = await request(provider, '/models', { method: 'GET' }, 20000);
    const rows = Array.isArray(body) ? body : Array.isArray(body.data) ? body.data : body.models;
    if (!Array.isArray(rows)) throw new AiError('provider_bad_response');
    const price = v => (Number.isFinite(v) ? v : null);
    const seen = new Set();
    return rows.map(m => (typeof m === 'string' ? { id: m } : m))
      .filter(m => m && typeof m.id === 'string' && m.id && !seen.has(m.id) && seen.add(m.id))
      .slice(0, MAX_MODELS)
      .map(m => ({
        id: m.id.slice(0, 200),
        mode: typeof m.mode === 'string' ? m.mode.slice(0, 40) : '',
        input_price: price(m.pricing?.input),
        output_price: price(m.pricing?.output),
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  // kind=voice: input.audio = { buffer, type, name }  ·  بقیه: input.messages
  async function callProvider(provider, model, kind, input, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    if (kind === 'voice') {
      const form = new FormData();
      form.append('model', model);
      form.append('language', 'fa');
      form.append('response_format', 'json');
      if (typeof input.prompt === 'string' && input.prompt.trim()) {
        form.append('prompt', input.prompt.trim().slice(0, 600));
      }
      form.append('file', new Blob([input.audio.buffer], { type: input.audio.type }), input.audio.name);
      const body = await request(provider, '/audio/transcriptions', { method: 'POST', body: form }, timeoutMs);
      if (typeof body.text !== 'string') throw new AiError('provider_bad_response');
      return { text: body.text.trim(), usage: body.usage };
    }
    if (kind === 'speech') {
      const audio = await requestSpeech({ model, voice: input.voice, text: input.text }, payload => request(provider, '/audio/speech', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }, Math.max(1000, deadline - Date.now()), true));
      if (!audio) throw new AiError('provider_bad_response');
      return { text: '', audio };
    }
    const payload = { model, messages: input.messages };
    if (input.json) payload.response_format = { type: 'json_object' };
    const limit = input.maxTokens || 2000;
    payload.max_tokens = limit;
    // مدل‌های استدلالی بدون این تنظیم برای کار ساده هم طولانی فکر می‌کنند.
    if (input.effort) payload.reasoning_effort = input.effort;
    let body;
    for (;;) {
      try {
        body = await post(provider, '/chat/completions', payload, Math.max(1000, deadline - Date.now()));
        break;
      } catch (error) {
        // تفاوت مدل‌ها: بعضی نام دیگری برای سقف پاسخ می‌خواهند و بعضی سطح استدلال ندارند.
        if (![400, 422].includes(error.httpStatus)) throw error;
        if (payload.max_tokens && /max_completion_tokens/.test(error.detail)) {
          delete payload.max_tokens;
          payload.max_completion_tokens = limit;
        } else if (payload.reasoning_effort && /reasoning/i.test(error.detail)) {
          delete payload.reasoning_effort;
        } else throw error;
      }
    }
    const message = body.choices?.[0]?.message;
    if (!message) throw new AiError('provider_bad_response');
    const content = Array.isArray(message.content)
      ? message.content.map(part => part?.text || '').join('') : message.content;
    return { text: String(content || '').trim(), usage: body.usage };
  }

  function reserve(user, feature, kind) {
    const settings = getSettings();
    const ts = now();
    const month = db.prepare(`SELECT COUNT(*) n FROM ai_usage WHERE created_at>=? AND ${COUNTED}`).get(monthStart(ts)).n;
    if (month >= settings.monthly_total) throw new AiError('monthly_limit', 429);
    const day = db.prepare(`SELECT COUNT(*) n FROM ai_usage WHERE account_id=? AND created_at>=? AND ${COUNTED}
      AND CASE WHEN feature IN ('${GUIDE_FEATURES.join("','")}') THEN feature ELSE '' END = ?`)
      .get(user.id, dayStart(ts), GUIDE_FEATURES.includes(feature) ? feature : '').n;
    if (day >= (GUIDE_FEATURES.includes(feature) ? settings.guide_daily_per_user : settings.daily_per_user)) throw new AiError('daily_limit', 429);
    return db.prepare(`INSERT INTO ai_usage (account_id, feature, kind, status, created_at) VALUES (?, ?, ?, 'pending', ?)`)
      .run(user.id, feature, kind, ts).lastInsertRowid;
  }

  async function attempt(user, feature, kind, provider, model, input, timeoutMs) {
    // سهم پیش از درخواست رزرو می‌شود تا چند درخواست هم‌زمان از سقف رد نشوند.
    const usageId = reserve(user, feature, kind);
    const started = Date.now();
    const finish = (status, code, used) => db.prepare(`
      UPDATE ai_usage SET provider_name=?, model=?, status=?, error_code=?, input_tokens=?, output_tokens=?, ms=? WHERE id=?
    `).run(provider.name, model, status, code,
      Math.trunc(Number(used?.prompt_tokens ?? used?.input_tokens)) || 0,
      Math.trunc(Number(used?.completion_tokens ?? used?.output_tokens)) || 0,
      Date.now() - started, usageId);
    try {
      const result = await callProvider(provider, model, kind, input, timeoutMs);
      finish('ok', '', result.usage);
      return { text: result.text, ...(result.audio ? { audio: result.audio } : {}), provider: provider.name, model, ms: Date.now() - started,
        usage: { input: Number(result.usage?.prompt_tokens ?? result.usage?.input_tokens) || 0, output: Number(result.usage?.completion_tokens ?? result.usage?.output_tokens) || 0 } };
    } catch (error) {
      const code = error instanceof AiError ? error.code : 'ai_internal';
      finish(code === 'provider_timeout' ? 'timeout' : 'failed', code);
      throw error;
    }
  }

  // برای نمایش یا پنهان کردن دکمه‌ها؛ نام سرویس و مدل به کاربر گفته نمی‌شود.
  const allowed = (settings, user, feature) => settings.audience === 'all' || user.role === 'admin' ||
    (GUIDE_FEATURES.includes(feature) && settings.guide_for_all);
  function available(user, kind = 'text', feature = '') {
    const settings = getSettings();
    const route = settings.routes[kind];
    return settings.enabled && allowed(settings, user, feature) &&
      [[route.provider, route.model], [route.backup_provider, route.backup_model]]
        .some(([id, model]) => model && providerRow(id)?.enabled);
  }

  // مسیر مشترک همه قابلیت‌ها. user = { id, role }
  async function run(user, { feature, kind = 'text', ...input }) {
    const settings = getSettings();
    if (!settings.enabled) throw new AiError('ai_disabled', 403);
    if (!allowed(settings, user, feature)) throw new AiError('ai_not_allowed', 403);
    const route = settings.routes[kind];
    const [primaryMs, backupMs] = kind === 'image' ? IMAGE_TIMEOUTS_MS : [PRIMARY_TIMEOUT_MS, BACKUP_TIMEOUT_MS];
    const slots = [
      [providerRow(route?.provider), route?.model, primaryMs, route?.voice],
      [providerRow(route?.backup_provider), route?.backup_model, backupMs, route?.backup_voice],
    ].filter(([provider, model]) => provider && provider.enabled && model);
    if (!slots.length) throw new AiError('ai_not_configured', 409);
    let firstError;
    for (const [index, [provider, model, timeoutMs, voice]] of slots.entries()) {
      try {
        const result = await attempt(user, feature, kind, provider, model, kind === 'speech' ? { ...input, voice } : input, timeoutMs);
        return { ...result, used_backup: index > 0 || provider.id !== route.provider };
      } catch (error) {
        if (!(error instanceof AiError)) throw error;
        if (error.status === 429) throw firstError || error; // سقف خود تیم‌پالس؛ پشتیبان دورش نمی‌زند.
        firstError = firstError || error;
      }
    }
    throw firstError;
  }

  // آزمایش یک سرویس و مدل مشخص، حتی پیش از روشن شدن کلید اصلی
  async function testConnection(user, { provider, model, kind, voice }) {
    if (!KINDS.includes(kind)) throw new AiError('invalid_kind', 400);
    const result = await runWith(user, { ...testInput(kind), ...(kind === 'speech' ? { voice: cleanVoice(voice) } : {}), provider, model, kind, feature: 'admin_test' });
    if (!result.audio) return result;
    return { ...result, audio: `data:${result.audio.type};base64,${result.audio.bytes.toString('base64')}` };
  }

  // اجرای یک مدل مشخص، بدون پشتیبان؛ فقط برای آزمایش‌های مدیر
  async function runWith(user, { provider: id, model, kind, feature, ...input }) {
    const provider = providerRow(id);
    if (!provider) throw new AiError('route_provider_required', 400);
    const name = String(model || '').trim().slice(0, 200);
    if (!name) throw new AiError('route_model_required', 400);
    return attempt(user, feature, kind, provider, name, input, feature === 'admin_invoice_test' ? IMAGE_TIMEOUTS_MS[0] : PRIMARY_TIMEOUT_MS);
  }

  return { listProviders, saveProvider, deleteProvider, getSettings, saveSettings, usage, getPricing, listModels, available, run, runWith, testConnection };
}

// مربع سرخ ۶۴×۶۴
const TEST_IMAGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsAtx/ZMZxgi+hcEKLNO+FgEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQGBywKqxUDxqh7TUQAAAABJRU5ErkJggg==';

function silentWav(seconds = 1) {
  const bytes = 16000 * 2 * seconds;
  const wav = Buffer.alloc(44 + bytes);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + bytes, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(bytes, 40);
  return wav;
}

function testInput(kind) {
  if (kind === 'speech') return { text: 'سلام. برای ثبت چک، در مدیریت مالی دکمه چک‌ها را بزن و مبلغ و سررسید را بنویس. سه روز مانده، یادآوری می‌آید.' };
  if (kind === 'voice') return { audio: { buffer: silentWav(), type: 'audio/wav', name: 'test.wav' } };
  const content = kind === 'image'
    ? [{ type: 'text', text: 'این تصویر چه رنگی است؟ فقط نام رنگ را بنویس.' }, { type: 'image_url', image_url: { url: TEST_IMAGE } }]
    : 'فقط همین یک کلمه را بنویس: سلام';
  return { messages: [{ role: 'user', content }], maxTokens: 1000 };
}

module.exports = { AiError, KINDS, cleanBaseUrl, createAiService, dayStart, ensureAiSchema, monthStart };
