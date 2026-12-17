// پنل «هوش مصنوعی» مدیر سایت (۱۴۰۵/۰۹/۲۶): سرویس‌ها، مدل هر کاربرد، سقف مصرف و آزمایش.
// کلید سرویس فقط به سرور فرستاده می‌شود؛ سرور آن را برنمی‌گرداند و اینجا هم ذخیره نمی‌شود.

const AI_KINDS = [
  ['text', '💬', 'متن', 'هدف، عادت و پیام پیگیری'],
  ['image', '🖼', 'خواندن عکس', 'فاکتور از عکس'],
  ['voice', '🎙', 'تبدیل صدا به متن', 'فاکتور با صدا'],
];
const AI_ERRORS = {
  invalid_base_url: 'نشانی پایه درست نیست. باید با https شروع شود؛ مثل https://api.avalai.ir/v1',
  name_required: 'نام سرویس را بنویس.',
  key_required: 'کلید API را وارد کن.',
  key_required_for_new_url: 'نشانی سرویس عوض شده؛ کلید همان سرویس تازه را هم وارد کن.',
  invalid_key: 'کلید API درست نیست. آن را کامل و بدون فاصله وارد کن.',
  encryption_unavailable: 'رمزنگاری روی سرور تنظیم نیست؛ کلید ذخیره نشد.',
  key_unreadable: 'کلید ذخیره‌شده باز نمی‌شود. سرویس را ویرایش کن و کلید را دوباره وارد کن.',
  provider_not_found: 'این سرویس دیگر وجود ندارد. صفحه را تازه کن.',
  provider_in_use: 'این سرویس برای یک کاربرد انتخاب شده. اول آنجا عوضش کن و ذخیره بزن.',
  route_provider_required: 'برای مدلی که نوشته‌ای سرویس را انتخاب کن.',
  route_model_required: 'برای سرویسی که انتخاب کرده‌ای مدل را بنویس.',
  invalid_daily_limit: 'سقف روزانه باید بین ۱ و ۱٬۰۰۰ باشد.',
  invalid_monthly_limit: 'سقف ماهانه باید بین ۱ و ۱٬۰۰۰٬۰۰۰ باشد.',
  provider_auth: 'سرویس کلید را نپذیرفت. کلید را بررسی کن.',
  provider_credit: 'اعتبار حساب این سرویس تمام شده است.',
  provider_forbidden: 'این کلید اجازه استفاده از این مدل را ندارد، یا سرویس سرور ما را نپذیرفت.',
  provider_not_found_path: 'این مدل یا نشانی در سرویس پیدا نشد.',
  provider_rate_limit: 'سرویس فعلاً درخواست بیشتری نمی‌پذیرد یا اعتبار کافی نیست.',
  provider_down: 'سرویس الان خطا دارد. کمی بعد دوباره امتحان کن.',
  provider_rejected: 'سرویس درخواست را نپذیرفت؛ شاید این مدل برای این کاربرد نیست.',
  provider_timeout: 'سرویس به‌موقع پاسخ نداد.',
  provider_unreachable: 'سرور به این سرویس نرسید. نشانی را بررسی کن.',
  provider_bad_response: 'پاسخ سرویس قابل خواندن نبود؛ شاید نشانی پایه کامل نیست.',
  daily_limit: 'سقف روزانه تو پر شده است.',
  monthly_limit: 'سقف ماهانه کل پر شده است.',
  ai_disabled: 'هوش مصنوعی خاموش است. روشنش کن و ذخیره بزن.',
  ai_not_configured: 'برای متن، سرویس و مدل انتخاب و ذخیره نشده است.',
  text_required: 'یک متن بنویس.',
};

let _aiState = null; // { settings, providers, usage, models }

function _aiErrorText(body, status) {
  const text = AI_ERRORS[body?.error] || (status === 503 ? 'ارتباط با سرور برقرار نشد.' : 'انجام نشد. دوباره امتحان کن.');
  return body?.detail ? text + ' (' + body.detail + ')' : text;
}

async function _aiRequest(path, method = 'GET', data) {
  let res;
  let body = null;
  try {
    res = await _apiFetch('/api/ai/admin' + path, { method, ...(data ? { body: JSON.stringify(data) } : {}) });
    body = await res.json().catch(() => null);
  } catch (_) {
    throw new Error('ارتباط با سرور برقرار نشد.');
  }
  if (!res.ok || !body) throw new Error(_aiErrorText(body, res.status));
  return body;
}

async function _aiBusy(button, work) {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  try { await work(); } catch (error) { showToast(error.message, 'error'); } finally { if (button) button.disabled = false; }
}

async function openAiAdmin() {
  if (!_auth.isAdmin()) return;
  try {
    const data = await _aiRequest('');
    _aiState = { ...data, models: _aiState?.models || {} };
    _aiRenderPanel();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

function _aiProviderOptions(selected, emptyLabel) {
  return `<option value="">${emptyLabel}</option>` + _aiState.providers.map(p =>
    `<option value="${escapeHtml(p.id)}"${p.id === selected ? ' selected' : ''}>${escapeHtml(p.name)}${p.enabled ? '' : ' (خاموش)'}</option>`).join('');
}

function _aiSlotHtml(kind, slot, route) {
  const prefix = slot === 'backup' ? 'backup_' : '';
  const id = 'ai-' + kind + '-' + slot;
  return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;align-items:end;margin-top:8px">
      <div class="form-group" style="margin:0"><label class="form-label" for="${id}-provider">${slot === 'backup' ? 'سرویس پشتیبان' : 'سرویس'}</label>
        <select class="form-select" id="${id}-provider" onchange="_aiLoadModels('${kind}','${slot}')">${_aiProviderOptions(route[prefix + 'provider'], slot === 'backup' ? 'بدون پشتیبان' : 'انتخاب کن')}</select></div>
      <div class="form-group" style="margin:0"><label class="form-label" for="${id}-model">مدل</label>
        <input class="form-input" id="${id}-model" dir="ltr" autocomplete="off" list="${id}-list" value="${escapeHtml(route[prefix + 'model'])}" placeholder="جستجو یا نوشتن نام" oninput="_aiShowPrice('${kind}','${slot}')">
        <datalist id="${id}-list"></datalist></div>
      <button class="btn btn-ghost btn-sm" style="min-height:38px;justify-content:center;text-align:center;color:var(--accent2);border-color:var(--accent2)" onclick="_aiTest('${kind}','${slot}',this)">آزمایش اتصال</button>
    </div>
    <div id="${id}-note" role="status" style="font-size:11px;color:var(--text3);line-height:1.8;margin-top:4px;overflow-wrap:anywhere"></div>`;
}

function _aiProvidersHtml() {
  if (!_aiState.providers.length) {
    return '<p style="font-size:12px;color:var(--text3);line-height:1.9;margin:0">هنوز سرویسی ثبت نشده. اول AvalAI را با کلیدت اضافه کن.</p>';
  }
  return _aiState.providers.map(p => `
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--border)">
      <div style="flex:1;min-width:170px">
        <b style="font-size:13px">${escapeHtml(p.name)}</b>
        <span style="font-size:11px;color:${p.enabled && p.key_ok ? 'var(--green)' : 'var(--red)'}">${!p.key_ok ? 'کلید را دوباره وارد کن' : p.enabled ? 'روشن' : 'خاموش'}</span>
        <div dir="ltr" style="font-size:11px;color:var(--text3);text-align:right;overflow-wrap:anywhere">${escapeHtml(p.base_url)} · ${escapeHtml(p.key_hint)}</div>
      </div>
      <button class="btn btn-ghost btn-sm" onclick="_aiEditProvider('${_tpOnclickStr(p.id)}')">ویرایش</button>
      <button class="btn btn-ghost btn-sm" onclick="_aiDeleteProvider('${_tpOnclickStr(p.id)}')">حذف</button>
    </div>`).join('');
}

function _aiRenderPanel() {
  const { settings: s, usage: u } = _aiState;
  openModal('🤖 هوش مصنوعی', `
    <div class="detail-section" style="margin-bottom:12px">
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;cursor:pointer">
        <input type="checkbox" id="ai-enabled"${s.enabled ? ' checked' : ''}> هوش مصنوعی روشن باشد</label>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-top:10px">
        <div class="form-group" style="margin:0"><label class="form-label" for="ai-audience">برای چه کسانی</label>
          <select class="form-select" id="ai-audience">
            <option value="admin"${s.audience === 'admin' ? ' selected' : ''}>فقط مدیر سایت</option>
            <option value="all"${s.audience === 'all' ? ' selected' : ''}>همه کاربران</option></select></div>
        <div class="form-group" style="margin:0"><label class="form-label" for="ai-daily">سقف روزانه هر کاربر (درخواست)</label>
          <input class="form-input" id="ai-daily" type="number" min="1" max="1000" value="${Number(s.daily_per_user)}"></div>
        <div class="form-group" style="margin:0"><label class="form-label" for="ai-monthly">سقف ماهانه کل (درخواست)</label>
          <input class="form-input" id="ai-monthly" type="number" min="1" max="1000000" value="${Number(s.monthly_total)}"></div>
      </div>
      <p style="font-size:11.5px;color:var(--text3);line-height:1.9;margin:10px 0 0">این ماه: ${fa(u.requests)} از ${fa(s.monthly_total)} درخواست · امروز ${fa(u.today)} · ناموفق ${fa(u.failed)} · توکن ورودی ${fa(u.input_tokens)} و خروجی ${fa(u.output_tokens)}</p>
    </div>
    <div class="detail-section" style="margin-bottom:12px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
        <h3 style="margin:0">سرویس‌ها</h3>
        <button class="btn btn-ghost btn-sm" onclick="_aiEditProvider('')">＋ افزودن سرویس</button></div>
      ${_aiProvidersHtml()}
    </div>
    ${_aiState.providers.length ? `<div class="detail-section" style="margin-bottom:12px">
      <h3 style="margin-bottom:4px">هر کاربرد با کدام مدل؟</h3>
      <p style="font-size:11.5px;color:var(--text3);line-height:1.9;margin:0">اگر سرویس اصلی پاسخ نداد، همان درخواست به پشتیبان می‌رود. هر آزمایش یک درخواست واقعی است و کمی از اعتبارت کم می‌کند.</p>
      ${AI_KINDS.map(([kind, icon, title, hint]) => `<div style="border-top:1px solid var(--border);margin-top:12px;padding-top:10px">
        <b style="font-size:13px">${icon} ${title}</b> <span style="font-size:11px;color:var(--text3)">${hint}</span>
        ${_aiSlotHtml(kind, 'main', s.routes[kind])}${_aiSlotHtml(kind, 'backup', s.routes[kind])}</div>`).join('')}
    </div>
    <div class="detail-section">
      <h3 style="margin-bottom:8px">امتحان با متن خودت</h3>
      <textarea class="form-input" id="ai-try-text" rows="2" maxlength="1000" aria-label="متن آزمایشی" placeholder="مثلاً: سه راه ساده برای پیگیری مشتری قبلی بگو"></textarea>
      <button class="btn btn-ghost btn-sm" style="margin-top:8px" onclick="_aiTry(this)">بفرست</button>
      <div id="ai-try-result" role="status" style="white-space:pre-wrap;font-size:12.5px;line-height:2;margin-top:8px;overflow-wrap:anywhere"></div>
    </div>` : ''}`,
  [{ label: '💾 ذخیره', cls: 'btn-primary', action: '_aiSaveSettings(this)' }, { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
  AI_KINDS.forEach(([kind]) => ['main', 'backup'].forEach(slot => _aiFillModels(kind, slot)));
}

// مقدارهای فرم (حتی ذخیره‌نشده) در حافظه بماند تا با رفتن به «ویرایش سرویس» از دست نرود.
function _aiReadForm() {
  const val = id => document.getElementById(id)?.value ?? '';
  if (!document.getElementById('ai-enabled')) return _aiState.settings;
  const routes = { ..._aiState.settings.routes };
  AI_KINDS.forEach(([kind]) => {
    if (!document.getElementById('ai-' + kind + '-main-provider')) return;
    routes[kind] = {
      provider: val('ai-' + kind + '-main-provider'), model: val('ai-' + kind + '-main-model').trim(),
      backup_provider: val('ai-' + kind + '-backup-provider'), backup_model: val('ai-' + kind + '-backup-model').trim(),
    };
  });
  _aiState.settings = {
    enabled: document.getElementById('ai-enabled').checked,
    audience: val('ai-audience'),
    daily_per_user: Number(val('ai-daily')),
    monthly_total: Number(val('ai-monthly')),
    routes,
  };
  return _aiState.settings;
}

function _aiSaveSettings(button) {
  return _aiBusy(button, async () => {
    const data = await _aiRequest('/settings', 'PUT', _aiReadForm());
    _aiState = { ..._aiState, ...data };
    _aiRenderPanel();
    showToast('تنظیمات هوش مصنوعی ذخیره شد ✓', 'success');
  });
}

function _aiModelFits(kind, model) {
  const voice = /transcri|whisper|scribe/i.test(model.id) || /transcription/i.test(model.mode);
  if (kind === 'voice') return voice;
  return !voice && (!model.mode || /chat|responses|completion/i.test(model.mode));
}

function _aiFillModels(kind, slot) {
  const id = 'ai-' + kind + '-' + slot;
  const list = document.getElementById(id + '-list');
  if (!list) return;
  const models = _aiState.models[document.getElementById(id + '-provider').value] || [];
  const fit = models.filter(m => _aiModelFits(kind, m));
  list.innerHTML = (fit.length ? fit : models).map(m => `<option value="${escapeHtml(m.id)}"></option>`).join('');
  _aiShowPrice(kind, slot);
}

function _aiNote(kind, slot, text, color = 'var(--text3)') {
  const note = document.getElementById('ai-' + kind + '-' + slot + '-note');
  if (note) { note.textContent = text; note.style.color = color; }
}

function _aiShowPrice(kind, slot) {
  const id = 'ai-' + kind + '-' + slot;
  const models = _aiState.models[document.getElementById(id + '-provider')?.value] || [];
  const model = models.find(m => m.id === document.getElementById(id + '-model').value.trim());
  const priced = model && model.input_price !== null && model.output_price !== null;
  _aiNote(kind, slot, priced
    ? `قیمت هر یک میلیون توکن: ورودی ${fa(model.input_price)} و خروجی ${fa(model.output_price)} دلار`
    : models.length ? `${fa(models.length)} مدل در این سرویس هست؛ بخشی از نام را بنویس.` : '');
}

async function _aiLoadModels(kind, slot) {
  const provider = document.getElementById('ai-' + kind + '-' + slot + '-provider').value;
  if (provider && !_aiState.models[provider]) {
    _aiNote(kind, slot, 'در حال گرفتن فهرست مدل‌ها…');
    try {
      _aiState.models[provider] = (await _aiRequest('/providers/' + encodeURIComponent(provider) + '/models')).models;
    } catch (error) {
      _aiNote(kind, slot, 'فهرست مدل‌ها نیامد: ' + error.message + ' نام مدل را دستی هم می‌توانی بنویسی.', 'var(--red)');
      return;
    }
  }
  AI_KINDS.forEach(([k]) => ['main', 'backup'].forEach(sl => {
    if (document.getElementById('ai-' + k + '-' + sl + '-provider')?.value === provider) _aiFillModels(k, sl);
  }));
}

function _aiTest(kind, slot, button) {
  const id = 'ai-' + kind + '-' + slot;
  const provider = document.getElementById(id + '-provider').value;
  const model = document.getElementById(id + '-model').value.trim();
  return _aiBusy(button, async () => {
    _aiNote(kind, slot, 'در حال آزمایش…');
    try {
      const r = await _aiRequest('/test', 'POST', { kind, provider, model });
      const took = fa((r.ms / 1000).toFixed(1)) + ' ثانیه';
      // صدای آزمایشی سکوت است؛ متن خالی یعنی مدل درست کار کرده.
      const said = kind === 'voice' ? 'مدل صدا پاسخ داد' : r.text ? 'پاسخ: ' + r.text.slice(0, 120) : 'پاسخ خالی بود؛ مدل دیگری را هم امتحان کن';
      _aiNote(kind, slot, '✓ وصل شد · ' + took + ' · ' + said, 'var(--green)');
    } catch (error) {
      _aiNote(kind, slot, '✕ ' + error.message, 'var(--red)');
    }
  });
}

function _aiTry(button) {
  const out = document.getElementById('ai-try-result');
  return _aiBusy(button, async () => {
    out.textContent = 'در حال گرفتن پاسخ…';
    try {
      const r = await _aiRequest('/try', 'POST', { text: document.getElementById('ai-try-text').value });
      out.textContent = (r.text || 'پاسخ خالی بود.') + '\n\n— ' + r.provider + ' · ' + r.model + (r.used_backup ? ' · سرویس پشتیبان' : '') + ' · ' + fa((r.ms / 1000).toFixed(1)) + ' ثانیه';
    } catch (error) {
      out.textContent = '✕ ' + error.message;
    }
  });
}

function _aiEditProvider(id) {
  _aiReadForm();
  const p = _aiState.providers.find(x => x.id === id);
  const first = !p && !_aiState.providers.length;
  openModal(p ? 'ویرایش سرویس' : 'افزودن سرویس', `
    <div class="form-group" style="margin-bottom:12px"><label class="form-label" for="ai-p-name">نام سرویس</label>
      <input class="form-input" id="ai-p-name" maxlength="60" value="${escapeHtml(p ? p.name : first ? 'AvalAI' : '')}"></div>
    <div class="form-group" style="margin-bottom:12px"><label class="form-label" for="ai-p-url">نشانی پایه (Base URL)</label>
      <input class="form-input" id="ai-p-url" dir="ltr" autocomplete="off" value="${escapeHtml(p ? p.base_url : first ? 'https://api.avalai.ir/v1' : '')}" placeholder="https://api.example.com/v1"></div>
    <div class="form-group" style="margin-bottom:12px"><label class="form-label" for="ai-p-key">کلید API</label>
      <input class="form-input" id="ai-p-key" type="password" dir="ltr" autocomplete="new-password" placeholder="${p ? escapeHtml(p.key_hint || '') + ' — خالی یعنی همان قبلی' : 'کلید را اینجا بچسبان'}"></div>
    <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer"><input type="checkbox" id="ai-p-enabled"${!p || p.enabled ? ' checked' : ''}> این سرویس روشن باشد</label>
    <p style="font-size:11.5px;color:var(--text3);line-height:1.9;margin:10px 0 0">هر سرویسی که با ساختار OpenAI سازگار باشد اینجا کار می‌کند. کلید رمزشده روی سرور می‌ماند و دوباره کامل نمایش داده نمی‌شود.</p>`,
  [{ label: '💾 ذخیره سرویس', cls: 'btn-primary', action: `_aiSaveProvider('${_tpOnclickStr(p ? p.id : '')}',this)` }, { label: 'برگشت', cls: 'btn-ghost', action: '_aiRenderPanel()' }]);
}

function _aiSaveProvider(id, button) {
  return _aiBusy(button, async () => {
    const { provider } = await _aiRequest('/providers', 'POST', {
      id: id || undefined,
      name: document.getElementById('ai-p-name').value,
      base_url: document.getElementById('ai-p-url').value,
      api_key: document.getElementById('ai-p-key').value,
      enabled: document.getElementById('ai-p-enabled').checked,
    });
    const at = _aiState.providers.findIndex(p => p.id === provider.id);
    if (at < 0) _aiState.providers.push(provider); else _aiState.providers[at] = provider;
    delete _aiState.models[provider.id];
    _aiRenderPanel();
    showToast('سرویس ذخیره شد ✓', 'success');
  });
}

async function _aiDeleteProvider(id) {
  const p = _aiState.providers.find(x => x.id === id);
  if (!p || !(await tpConfirm('سرویس «' + p.name + '» و کلید آن حذف شود؟'))) return;
  _aiReadForm();
  return _aiBusy(null, async () => {
    await _aiRequest('/providers/' + encodeURIComponent(id), 'DELETE');
    _aiState.providers = _aiState.providers.filter(x => x.id !== id);
    _aiRenderPanel();
    showToast('سرویس حذف شد', 'success');
  });
}
