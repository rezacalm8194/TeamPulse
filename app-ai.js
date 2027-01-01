// هوش مصنوعی (۱۴۰۵/۰۹/۲۶): پنل مدیر سایت (سرویس‌ها، مدل‌ها، سقف و آزمایش) و «خواسته به برنامه» در اهداف.
// کلید سرویس فقط به سرور فرستاده می‌شود؛ سرور آن را برنمی‌گرداند و اینجا هم ذخیره نمی‌شود.

const AI_KINDS = [
  ['text', '💬', 'متن', 'هدف، عادت و پیام پیگیری'],
  ['image', '🖼', 'خواندن عکس', 'فاکتور از عکس'],
  ['voice', '🎙', 'تبدیل صدا به متن', 'ثبت مراجعه و کار با صدا'],
  ['speech', '🔊', 'خواندن با صدا', 'خواندن جواب راهنما برای کاربر'],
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
  voice_required: 'برای این مدل نام یا شناسه گوینده را بنویس.',
  invalid_voice: 'نام گوینده درست نیست؛ فقط حرف انگلیسی و عدد.',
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
  text_too_long: 'متن خیلی بلند است؛ آن را در دو بخش بفرست.',
  wish_required: 'خواسته‌ات را کمی کامل‌تر بنویس.',
  ai_bad_answer: 'پاسخ هوش مصنوعی کامل نبود. دوباره امتحان کن.',
  audio_required: 'صدای کافی ضبط نشد. نزدیک‌تر به میکروفون حرف بزن.',
  invalid_audio: 'این نوع صدا قابل خواندن نیست.',
  audio_too_large: 'صدا خیلی بلند شد. کوتاه‌تر ضبط کن.',
  no_tasks: 'در این متن کاری پیدا نشد.',
  ai_not_allowed: 'این قابلیت هنوز برای حساب تو باز نشده است.',
  image_required: 'یک عکس انتخاب کن.',
  invalid_image: 'این فایل عکس قابل خواندن نیست. عکس JPG یا PNG بفرست.',
  image_too_large: 'حجم عکس زیاد است.',
  not_an_invoice: 'در این عکس فاکتور یا فهرست کالا دیده نشد.',
  no_voice_lines: 'کالایی در این متن پیدا نشد. مثلاً بگو: سه تا چیزکیک، هر کدام سیصد و بیست هزار تومان.',
  text_required: 'اول بگو یا بنویس که فاکتور چه قلم‌هایی دارد.',
  no_invoice_lines: 'هیچ ردیف کالایی خوانده نشد. عکس را نزدیک‌تر و روشن‌تر بگیر.',
  not_a_cheque: 'در این عکس یا متن، چک یا رسید صیاد دیده نشد.',
  no_cheque_data: 'مشخصات چک خوانده نشد. عکس روشن‌تر یا متن کامل‌تر بفرست.',
  not_a_receipt: 'این عکس شبیه فیش واریزی یا رسید پرداخت نیست.',
  no_receipt_data: 'اطلاعات فیش خوانده نشد. عکس روشن‌تر و کامل‌تر بفرست.',
  not_a_price_list: 'این عکس شبیه لیست قیمت یا جدول کالا و خدمات نیست.',
  no_catalog_items: 'قلم خوانایی در این عکس پیدا نشد.',
  too_many_jobs: 'چند عکس هم‌زمان در حال خواندن است. تا تمام شدنشان صبر کن.',
  job_not_found: 'نتیجه پیدا نشد؛ شاید سرور تازه راه‌اندازی شده. دوباره امتحان کن.',
  image_wait: 'خواندن عکس خیلی طول کشید. دوباره امتحان کن یا عکس کوچک‌تری بگیر.',
  too_many_ai_requests: 'درخواست‌ها زیاد شد. چند دقیقه بعد دوباره امتحان کن.',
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
    // آزمایش متن ممکن است تا پاسخ مدل پشتیبان طول بکشد.
    res = await _apiFetch('/api/ai/admin' + path, { method, timeoutMs: 58000, ...(data ? { body: JSON.stringify(data) } : {}) });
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

// ── پنل مدیر سایت: کلید گوگل‌مپ برای زمان رفت‌وآمد با ترافیک (۱۴۰۵/۱۰/۰۴) ──
const TRAVEL_ADMIN_ERRORS = {
  invalid_key: 'کلید درست نیست؛ آن را کامل و بدون فاصله وارد کن.',
  invalid_cap: 'سقف ماهانه باید عددی بین ۰ و ۱٬۰۰۰٬۰۰۰ باشد.',
  encryption_unavailable: 'رمزنگاری روی سرور تنظیم نیست؛ کلید ذخیره نشد.',
  travel_daily_limit: 'سقف آزمایش امروز پر شده است.',
};
async function _travelAdminCall(path, opts) {
  try {
    const res = await _apiFetch('/api/travel/config' + path, opts);
    const json = await res.json().catch(() => ({}));
    if (res.ok) return json;
    showToast(TRAVEL_ADMIN_ERRORS[json.error] || 'انجام نشد؛ دوباره امتحان کن.', 'error');
  } catch (_) { showToast('ارتباط با سرور برقرار نشد.', 'error'); }
  return null;
}
async function openTravelAdmin() {
  const c = await _travelAdminCall('', {});
  if (!c) return;
  openModal('🚗 نقشه و ترافیک', `
    <p style="font-size:12px;color:var(--text2);line-height:2;margin:0 0 10px">با کلید Google Routes، زمان رفت‌وآمد نوبت‌ها با ترافیک همان ساعت حساب می‌شود. بدون کلید فقط تخمین از فاصله است. ایران در فهرست مناطق ممنوع این سرویس گوگل است؛ پیش از گرفتن کلید شرایط گوگل را ببین.</p>
    <p style="font-size:12px;margin:0 0 10px">کلید: <b style="color:${c.key_ok ? 'var(--green)' : 'var(--amber)'}">${c.key_ok ? 'ثبت شده' : 'ثبت نشده'}</b> · این ماه ${fa(c.calls)} از ${fa(c.monthly_cap)} درخواست</p>
    <div class="form-group"><label class="form-label" for="travel-key">کلید تازه</label>
      <input class="form-input" id="travel-key" type="password" dir="ltr" autocomplete="new-password" placeholder="${c.key_ok ? 'خالی = همان کلید قبلی' : 'کلید Google Routes API'}"></div>
    <div class="form-group"><label class="form-label" for="travel-cap">سقف درخواست در ماه (سهمیه رایگان گوگل ۵۰۰۰ است)</label>
      <input class="form-input" id="travel-cap" type="text" inputmode="numeric" data-num value="${Number(c.monthly_cap)}"></div>
    <button class="btn btn-ghost btn-sm" onclick="testTravelAdmin()">آزمایش اتصال</button>
    <div id="travel-note" role="status" style="font-size:12px;line-height:1.9;margin-top:8px"></div>
  `, [{ label: 'ذخیره', cls: 'btn-primary', action: 'saveTravelAdmin()' }, { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
}
async function saveTravelAdmin() {
  const key = document.getElementById('travel-key')?.value.trim() || '';
  const cap = enDigits(document.getElementById('travel-cap')?.value || '').replace(/[^\d]/g, '');
  const c = await _travelAdminCall('', { method: 'PUT', body: JSON.stringify({ key, monthly_cap: cap === '' ? null : Number(cap) }) });
  if (!c) return;
  showToast('تنظیمات نقشه ذخیره شد ✓', 'success');
  openTravelAdmin();
}
async function testTravelAdmin() {
  const note = document.getElementById('travel-note');
  if (note) note.textContent = 'در حال آزمایش…';
  const c = await _travelAdminCall('/test', { method: 'POST' });
  if (!note) return;
  if (!c) { note.textContent = ''; return; }
  const why = c.detail ? ` (${c.detail.status || 'network'} ${c.detail.reason || ''})` : '';
  note.textContent = c.source === 'google' ? `✓ گوگل جواب داد: مسیر آزمایشی ${fa(c.min)} دقیقه با ترافیک الان`
    : c.key_ok ? `گوگل جواب نداد${why}؛ فعلاً تخمین به کار می‌رود. فعال بودن Routes API و حساب پرداخت (Billing) را ببین.` : 'کلیدی ثبت نشده؛ فقط تخمین کار می‌کند.';
}

async function openAiAdmin() {
  if (!_auth.isAdmin()) return;
  try {
    const data = await _aiRequest('');
    _aiState = { ...data, models: _aiState?.models || {}, pricing: _aiState?.pricing || null };
    _aiRenderPanel();
    _aiLoadPricing(false);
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
      ${kind === 'speech' ? `<div class="form-group" style="margin:0"><label class="form-label" for="${id}-voice">گوینده</label>
        <input class="form-input" id="${id}-voice" dir="ltr" autocomplete="off" maxlength="60" list="${id}-voices" value="${escapeHtml(route[prefix + 'voice'] || '')}" placeholder="خالی = Kore برای Gemini">
        <datalist id="${id}-voices">${['Kore', 'Aoede', 'Leda', 'Zephyr', 'Sulafat', 'Puck', 'Charon', 'Orus'].map(name => `<option value="${name}"></option>`).join('')}</datalist></div>` : ''}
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
          <input class="form-input" id="ai-daily" type="text" inputmode="decimal" data-num min="1" max="1000" value="${Number(s.daily_per_user)}"></div>
        <div class="form-group" style="margin:0"><label class="form-label" for="ai-monthly">سقف ماهانه کل (درخواست)</label>
          <input class="form-input" id="ai-monthly" type="text" inputmode="decimal" data-num min="1" max="1000000" value="${Number(s.monthly_total)}" oninput="_aiRenderCostEstimate()"></div>
        <div class="form-group" style="margin:0"><label class="form-label" for="ai-guide-daily">سقف روزانه راهنمای هوشمند برای هر کاربر</label>
          <input class="form-input" id="ai-guide-daily" type="text" inputmode="decimal" data-num min="1" max="1000" value="${Number(s.guide_daily_per_user)}"></div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-top:10px;cursor:pointer">
        <input type="checkbox" id="ai-guide-all"${s.guide_for_all ? ' checked' : ''}> راهنمای هوشمند برای همه کاربران باز باشد</label>
      <p style="font-size:11.5px;color:var(--text3);line-height:1.9;margin:4px 0 0">با این تیک، حتی وقتی بالا «فقط مدیر سایت» است، همه می‌توانند از راهنما سؤال بپرسند. سؤال‌ها از سقف ماهانه کل کم می‌شوند.</p>
      <p style="font-size:11.5px;color:var(--text3);line-height:1.9;margin:10px 0 0">این ماه: ${fa(u.requests)} از ${fa(s.monthly_total)} درخواست · امروز ${fa(u.today)} · ناموفق ${fa(u.failed)} · توکن ورودی ${fa(u.input_tokens)} و خروجی ${fa(u.output_tokens)}</p>
      <div id="ai-cost-box" style="margin-top:10px;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--surface2)">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px">
          <b style="font-size:12.5px">💰 استعلام هزینه از AvalAI</b>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <label for="ai-usd-rate" style="font-size:11px;color:var(--text3)">نرخ دلار (تومان):</label>
            <input class="form-input" id="ai-usd-rate" type="text" inputmode="numeric" dir="ltr" style="width:105px;min-height:28px;padding:3px 7px;font-size:12px" placeholder="مثلاً 287000" value="${escapeHtml(_aiSavedUsdRate())}" oninput="_aiOnUsdRateInput(this)">
            <button class="btn btn-ghost btn-sm" style="min-height:28px;padding:3px 8px;font-size:11px" onclick="_aiLoadPricing(true,this)">↻ بروزرسانی</button>
          </div>
        </div>
        <div id="ai-cost-summary" style="font-size:11.5px;color:var(--text2);line-height:1.9">در حال دریافت قیمت زنده از AvalAI…</div>
      </div>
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
      <h3 style="margin-bottom:4px">سنجش خواندن فاکتور</h3>
      <p style="font-size:11.5px;color:var(--text3);line-height:1.9;margin:0 0 8px">چند عکس انتخاب کن تا مدل اصلی و پشتیبانِ «خواندن عکس» روی همه مقایسه شوند. چیزی ثبت نمی‌شود. هر عکس برای هر مدل یک درخواست است.</p>
      <button class="btn btn-ghost btn-sm" onclick="_aiInvoiceBench(this)">انتخاب عکس‌ها</button>
      <div id="ai-bench" role="status" style="font-size:12px;line-height:1.9;margin-top:8px;overflow-x:auto"></div>
    </div>
    <div class="detail-section" style="margin-top:12px">
      <h3 style="margin-bottom:4px">سنجش تبدیل صدا</h3>
      <p style="font-size:11.5px;color:var(--text3);line-height:1.9;margin:0 0 8px">هر جمله را با لحن معمولی خودت بخوان. همان صدا به مدل اصلی و پشتیبانِ «تبدیل صدا به متن» و موتور فعلی سایت داده می‌شود. صدا ذخیره نمی‌شود. هر جمله برای هر مدل یک درخواست است.</p>
      <div id="ai-voice-bench">${_aiVoiceBenchHtml()}</div>
    </div>
    <div class="detail-section" style="margin-top:12px">
      <h3 style="margin-bottom:8px">امتحان با متن خودت</h3>
      <textarea class="form-input" id="ai-try-text" rows="2" maxlength="1000" aria-label="متن آزمایشی" placeholder="مثلاً: سه راه ساده برای پیگیری مشتری قبلی بگو"></textarea>
      <button class="btn btn-ghost btn-sm" style="margin-top:8px" onclick="_aiTry(this)">بفرست</button>
      <div id="ai-try-result" role="status" style="white-space:pre-wrap;font-size:12.5px;line-height:2;margin-top:8px;overflow-wrap:anywhere"></div>
    </div>` : ''}`,
  [{ label: '💾 ذخیره', cls: 'btn-primary', action: '_aiSaveSettings(this)' }, { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
  AI_KINDS.forEach(([kind]) => ['main', 'backup'].forEach(slot => _aiFillModels(kind, slot)));
  _aiRenderCostEstimate();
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
      ...(kind === 'speech' ? { voice: val('ai-speech-main-voice').trim(), backup_voice: val('ai-speech-backup-voice').trim() } : {}),
    };
  });
  _aiState.settings = {
    enabled: document.getElementById('ai-enabled').checked,
    audience: val('ai-audience'),
    daily_per_user: Number(val('ai-daily')),
    monthly_total: Number(val('ai-monthly')),
    guide_for_all: document.getElementById('ai-guide-all').checked,
    guide_daily_per_user: Number(val('ai-guide-daily')),
    routes,
  };
  return _aiState.settings;
}

function _aiSaveSettings(button) {
  return _aiBusy(button, async () => {
    const data = await _aiRequest('/settings', 'PUT', _aiReadForm());
    _aiState = { ..._aiState, ...data };
    closeModal();
    showToast('تنظیمات هوش مصنوعی ذخیره شد ✓', 'success');
  });
}

function _aiModelFits(kind, model) {
  const voice = /transcri|whisper|scribe/i.test(model.id) || /transcription/i.test(model.mode);
  if (kind === 'voice') return voice;
  const speech = /tts|eleven_|text-to-speech/i.test(model.id) || /audio_speech/i.test(model.mode);
  if (kind === 'speech') return speech && !voice;
  return !voice && !speech && (!model.mode || /chat|responses|completion/i.test(model.mode));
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

function _aiSavedUsdRate() {
  try { return String(localStorage.getItem('tp_ai_usd_toman') || '').replace(/[^\d]/g, ''); } catch (_) { return ''; }
}

function _aiOnUsdRateInput(el) {
  const clean = enDigits(el?.value || '').replace(/[^\d]/g, '').slice(0, 9);
  try { localStorage.setItem('tp_ai_usd_toman', clean); } catch (_) {}
  _aiRenderCostEstimate();
}

function _aiPriceInfo(kind, slot, modelName) {
  const id = String(modelName || '').trim();
  if (!id) return null;
  const fromCatalog = _aiState?.pricing?.models?.[id];
  if (fromCatalog) return fromCatalog;
  const providerId = document.getElementById('ai-' + kind + '-' + slot + '-provider')?.value || '';
  const list = _aiState?.models?.[providerId] || [];
  const m = list.find(x => x.id === id);
  if (m && (m.input_price !== null || m.output_price !== null)) {
    return { mode: m.mode || '', input: m.input_price, output: m.output_price, input_per_sec: null, output_per_sec: null, input_per_char: null };
  }
  return null;
}

function _aiEstimatePerRequestUsd(kind, p, usageKind) {
  if (!p) return null;
  if (kind === 'voice') {
    if (p.input_per_sec > 0) return 12 * p.input_per_sec;
    if (p.input > 0) return (400 / 1e6) * p.input;
    return null;
  }
  if (kind === 'speech') {
    if (p.output_per_sec > 0) return 15 * p.output_per_sec;
    if (p.input_per_char > 0) return 220 * p.input_per_char;
    if (p.output > 0 || p.input > 0) return (120 / 1e6) * (p.input || 0) + (480 / 1e6) * (p.output || 0);
    return null;
  }
  const hasReal = usageKind && usageKind.requests >= 3 && (usageKind.input_tokens > 0 || usageKind.output_tokens > 0);
  const avgIn = hasReal ? (usageKind.input_tokens / usageKind.requests) : (kind === 'image' ? 1800 : 2500);
  const avgOut = hasReal ? (usageKind.output_tokens / usageKind.requests) : (kind === 'image' ? 350 : 200);
  if (p.input === null && p.output === null) return null;
  return (avgIn / 1e6) * (p.input || 0) + (avgOut / 1e6) * (p.output || 0);
}

function _aiFmtUsd(usd) {
  if (!Number.isFinite(usd)) return '—';
  return '$' + (usd < 0.01 ? usd.toFixed(4) : usd < 1 ? usd.toFixed(3) : usd.toFixed(2));
}

function _aiFmtToman(usd, rate) {
  if (!rate || !Number.isFinite(usd)) return '';
  const t = Math.round(usd * rate);
  return ' (≈ ' + fa(t.toLocaleString('en-US')) + ' تومان)';
}

async function _aiLoadPricing(refresh = false, button = null) {
  const box = document.getElementById('ai-cost-summary');
  if (refresh && box) box.textContent = 'در حال بروزرسانی قیمت‌ها از AvalAI…';
  if (button) button.disabled = true;
  try {
    const data = await _aiRequest('/pricing' + (refresh ? '?refresh=1' : ''));
    if (_aiState) _aiState.pricing = data;
    AI_KINDS.forEach(([k]) => ['main', 'backup'].forEach(sl => _aiShowPrice(k, sl, true)));
    _aiRenderCostEstimate();
  } catch (_) {
    if (box) box.textContent = 'دریافت قیمت زنده از AvalAI الان ممکن نشد؛ کمی بعد «بروزرسانی» را بزن.';
  } finally {
    if (button) button.disabled = false;
  }
}

function _aiRenderCostEstimate() {
  const box = document.getElementById('ai-cost-summary');
  if (!box || !_aiState) return;
  const pricing = _aiState.pricing;
  if (!pricing) {
    box.textContent = 'در حال دریافت قیمت زنده از AvalAI…';
    return;
  }
  const monthlyRaw = enDigits(document.getElementById('ai-monthly')?.value || '').replace(/[^\d]/g, '');
  const monthly = Math.max(1, Math.min(1000000, Number(monthlyRaw) || Number(_aiState.settings?.monthly_total) || 1000));
  const rateRaw = enDigits(document.getElementById('ai-usd-rate')?.value || _aiSavedUsdRate()).replace(/[^\d]/g, '');
  const usdRate = Number(rateRaw) >= 1000 ? Number(rateRaw) : 0;
  const byKind = pricing.usage_by_kind || {};
  const defaults = { text: 0.75, voice: 0.15, image: 0.05, speech: 0.05 };

  const activeKinds = [];
  const warnings = [];
  let spentUsd = 0;

  AI_KINDS.forEach(([kind, icon, title]) => {
    const mainModel = (document.getElementById('ai-' + kind + '-main-model')?.value ?? _aiState.settings?.routes?.[kind]?.model ?? '').trim();
    const backupModel = (document.getElementById('ai-' + kind + '-backup-model')?.value ?? _aiState.settings?.routes?.[kind]?.backup_model ?? '').trim();
    const uk = byKind[kind] || { requests: 0, input_tokens: 0, output_tokens: 0 };

    if (mainModel) {
      const p = _aiPriceInfo(kind, 'main', mainModel);
      const perReq = _aiEstimatePerRequestUsd(kind, p, uk);
      activeKinds.push({ kind, icon, title, model: mainModel, perReq, uk });
      if (perReq !== null) {
        if (uk.requests > 0) {
          if ((kind === 'text' || kind === 'image') && (uk.input_tokens > 0 || uk.output_tokens > 0)) {
            spentUsd += (uk.input_tokens / 1e6) * (p.input || 0) + (uk.output_tokens / 1e6) * (p.output || 0);
          } else {
            spentUsd += uk.requests * perReq;
          }
        }
        if (perReq * 1000 >= 10) {
          warnings.push(`${title} (${mainModel}): حدود ${_aiFmtUsd(perReq * 1000)}${_aiFmtToman(perReq * 1000, usdRate)} برای هر ۱٬۰۰۰ درخواست`);
        }
      }
    }
    if (backupModel) {
      const bp = _aiPriceInfo(kind, 'backup', backupModel);
      const bPerReq = _aiEstimatePerRequestUsd(kind, bp, uk);
      if (bPerReq !== null && bPerReq * 1000 >= 10) {
        warnings.push(`پشتیبان ${title} (${backupModel}): حدود ${_aiFmtUsd(bPerReq * 1000)}${_aiFmtToman(bPerReq * 1000, usdRate)} برای هر ۱٬۰۰۰ درخواست`);
      }
    }
  });

  if (!activeKinds.length) {
    box.textContent = 'هنوز مدلی انتخاب نشده تا هزینه حساب شود.';
    return;
  }

  const pricedKinds = activeKinds.filter(k => k.perReq !== null);
  if (!pricedKinds.length) {
    box.textContent = pricing.error
      ? 'دریافت قیمت زنده از AvalAI انجام نشد؛ دکمه «بروزرسانی» را دوباره بزن.'
      : 'قیمت مدل‌های انتخاب‌شده در فهرست عمومی AvalAI پیدا نشد.';
    return;
  }

  const realTotal = pricedKinds.reduce((s, k) => s + (k.uk.requests || 0), 0);
  const useRealMix = realTotal >= 10;
  let weightSum = 0;
  pricedKinds.forEach(k => {
    k.weight = useRealMix ? (k.uk.requests / realTotal) : (defaults[k.kind] || 0.1);
    weightSum += k.weight;
  });
  let blendedPerReq = 0;
  pricedKinds.forEach(k => { blendedPerReq += (k.weight / (weightSum || 1)) * k.perReq; });
  const totalEstUsd = blendedPerReq * monthly;

  const rowsHtml = activeKinds.map(k => {
    const costStr = k.perReq !== null
      ? `<b>${_aiFmtUsd(k.perReq * monthly)}</b>${_aiFmtToman(k.perReq * monthly, usdRate)}`
      : '<span style="color:var(--text3)">قیمت نامشخص</span>';
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:3px 0;border-top:1px dashed var(--border)">
      <span>${k.icon} ${k.title} <span dir="ltr" style="color:var(--text3);font-size:11px">(${escapeHtml(k.model)})</span></span>
      <span dir="ltr" style="font-size:11.5px">${costStr}</span>
    </div>`;
  }).join('');

  const warnHtml = warnings.length
    ? `<div style="margin-top:6px;padding:6px 8px;border-radius:8px;background:rgba(245,158,11,.12);color:var(--amber);font-size:11px">⚠️ مدل پرهزینه: ${warnings.map(w => escapeHtml(w)).join(' · ')}</div>`
    : '';
  const staleNote = pricing.error ? ' · <span style="color:var(--amber)">از کش قبلی</span>' : '';

  box.innerHTML = `
    <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px">
      <span>برآورد ترکیبی برای <b>${fa(monthly.toLocaleString('en-US'))}</b> درخواست:</span>
      <span style="font-size:13px;font-weight:700;color:var(--accent2)">${_aiFmtUsd(totalEstUsd)}${_aiFmtToman(totalEstUsd, usdRate)}</span>
    </div>
    <div style="font-size:11px;color:var(--text3);margin-bottom:6px">
      مصرف تقریبی این ماه تا الان: <b>${_aiFmtUsd(spentUsd)}</b>${_aiFmtToman(spentUsd, usdRate)} · مبنای ترکیب: ${useRealMix ? 'الگوی واقعی این ماه' : 'ترکیب معمول (۷۵٪ متن)'}${staleNote}
    </div>
    <details style="font-size:11.5px">
      <summary style="cursor:pointer;color:var(--text3);user-select:none">تفکیک هزینه اگر همه ${fa(monthly.toLocaleString('en-US'))} درخواست از یک نوع باشد</summary>
      <div style="margin-top:4px">${rowsHtml}</div>
    </details>
    ${warnHtml}`;
}

function _aiShowPrice(kind, slot, skipCostRefresh = false) {
  const id = 'ai-' + kind + '-' + slot;
  const modelName = document.getElementById(id + '-model')?.value.trim() || '';
  const models = _aiState.models[document.getElementById(id + '-provider')?.value] || [];
  const p = _aiPriceInfo(kind, slot, modelName);
  let text = '';
  if (p) {
    if (p.output_per_sec > 0) text = `قیمت AvalAI: هر ثانیه صدا ${fa(p.output_per_sec)} دلار`;
    else if (p.input_per_sec > 0) text = `قیمت AvalAI: هر ثانیه صدا ${fa(p.input_per_sec)} دلار`;
    else if (p.input_per_char > 0) text = `قیمت AvalAI: هر کاراکتر ${fa(p.input_per_char)} دلار`;
    else if (p.input !== null && p.output !== null) text = `قیمت هر یک میلیون توکن: ورودی ${fa(p.input)} و خروجی ${fa(p.output)} دلار`;
  } else if (models.length) {
    text = `${fa(models.length)} مدل در این سرویس هست؛ بخشی از نام را بنویس.`;
  }
  _aiNote(kind, slot, text);
  if (!skipCostRefresh) _aiRenderCostEstimate();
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
      const r = await _aiRequest('/test', 'POST', { kind, provider, model, ...(kind === 'speech' ? { voice: document.getElementById(id + '-voice').value.trim() } : {}) });
      if (r.audio) new Audio(r.audio).play().catch(() => _aiNote(kind, slot, 'صدا آمد ولی مرورگر پخشش نکرد؛ دوباره بزن.', 'var(--red)'));
      const took = fa((r.ms / 1000).toFixed(1)) + ' ثانیه';
      // صدای آزمایشی سکوت است؛ متن خالی یعنی مدل درست کار کرده.
      const said = kind === 'speech' ? 'نمونه صدا پخش می‌شود؛ تلفظ فارسی را گوش کن' : kind === 'voice' ? 'مدل صدا پاسخ داد' : r.text ? 'پاسخ: ' + r.text.slice(0, 120) : 'پاسخ خالی بود؛ مدل دیگری را هم امتحان کن';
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

// ── پیام آماده به مشتری ──
// متن پایه بدون هوش مصنوعی هم آماده است. نام، مبلغ و تاریخ را همیشه همین برنامه پر می‌کند.
// فرستادن با خود کاربر است؛ برنامه پیامی نمی‌فرستد.

let _message = null; // { sid, name, phones, options, purpose, previous }

const MESSAGE_TEXTS = {
  follow: 'سلام {نام} عزیز، وقتتان بخیر.\nخواستم پیگیری کنم که به نتیجه‌ای رسیدید؟ اگر سؤالی دارید، خوشحال می‌شوم راهنمایی کنم.',
  thanks: 'سلام {نام} عزیز.\nاز وقتی که گذاشتید ممنونم. اگر سؤال یا نکته‌ای بود، همین‌جا برایم بنویسید.',
  meet: 'سلام {نام} عزیز، وقتتان بخیر.\nیادآوری {قرار} ما: {تاریخ}{ساعت}.\nاگر این زمان برایتان مناسب نیست، لطفاً خبر بدهید.',
  pay_next: 'سلام {نام} عزیز، وقتتان بخیر.\nیادآوری دوستانه: سررسید پرداخت {مبلغ}، {تاریخ} است.\nاگر سؤالی دارید، در خدمتم.',
  pay_late: 'سلام {نام} عزیز، وقتتان بخیر.\nپرداخت {مبلغ} با سررسید {تاریخ} هنوز در حساب ما ثبت نشده است.\nاگر پرداخت کرده‌اید، لطفاً رسیدش را برایم بفرستید.',
  pay_rest: 'سلام {نام} عزیز، وقتتان بخیر.\nمانده حساب شما {مبلغ} است.\nاگر پرداخت کرده‌اید یا سؤالی دارید، لطفاً خبر بدهید.',
};

// فقط کاری که واقعاً قرار با مشتری است، نه کار داخلی مثل «ارسال نمونه‌کار»
function _messageNextMeeting(sid) {
  const words = new RegExp('جلسه|مراجعه|قرار ملاقات|نوبت|ملاقات' + (META.sessionSingular ? '|' + META.sessionSingular.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : ''));
  const today = _jalaliToday();
  const now = new Date();
  const clock = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  return _studentTodoRows(sid).filter(t => {
    if (_studentTodoDone(t) || t.archived || t._snapshot || String(t.source || '').startsWith('auto_')) return false;
    const day = _jalaliKey(_studentTodoDate(t));
    if (!(day > today || (day === today && t.time && String(t.time).slice(0, 5) > clock))) return false;
    const title = _sessSessionTitleFromTask(t.title, sid);
    return !title || (words.test(title) && !/پیگیری|تماس|زنگ|ارسال|آماده/.test(title));
  }).sort((a, b) => _jalaliKey(_studentTodoDate(a)) - _jalaliKey(_studentTodoDate(b)) || String(a.time || '99').localeCompare(String(b.time || '99')))[0] || null;
}

function _messageOptions(sid) {
  const day = date => `${jalaliWeekdayName(date) || ''} ${DateService.disp(date)}`.trim();
  const options = [{ key: 'follow', label: 'خبر گرفتن' }];
  const meeting = _messageNextMeeting(sid);
  if (meeting) options.push({ key: 'meet', label: 'یادآوری ' + _visitWord(), values: { تاریخ: day(_studentTodoDate(meeting)), ساعت: meeting.time ? fa(String(meeting.time).slice(0, 5)) : '' } });
  const money = _sessFinanceInfo(sid); // بدون دسترسی مالی null است
  if (money) {
    const due = money.overdueDues.find(d => d.amount > 0) || (money.nextDue?.amount > 0 ? money.nextDue : null);
    const late = due && money.overdueDues.includes(due);
    const currency = due && (_db.reminders || []).find(r => String(r.id) === String(due.reminderId))?.currency;
    if (due) options.push({ key: late ? 'pay_late' : 'pay_next', label: 'یادآوری پرداخت', pay: true, values: { مبلغ: `${fmt(due.amount)} ${_curLabel(currency)}`, تاریخ: day(due.d) } });
    else if (money.balance > 0) options.push({ key: 'pay_rest', label: 'یادآوری پرداخت', pay: true, values: { مبلغ: `${fmt(money.balance)} ${_curLabel()}` } });
  }
  options.push({ key: 'thanks', label: 'تشکر' });
  return options;
}

function _messageFill(text, option) {
  const values = { نام: _message.name, قرار: _visitWord(), ...(option.values || {}) };
  // در متن پایه {ساعت} چسبیده به تاریخ است؛ در متن مدل جدا نوشته می‌شود.
  const time = values.ساعت || '';
  const body = text.replace('{تاریخ}{ساعت}', '{تاریخ}' + (time ? '، ساعت ' + time : '')).replace(/\{([^{}]+)\}/g, (_, key) => values[key] ?? '');
  const sign = String(META.appTitle || '').trim();
  return body + (sign && !['TeamPulse', 'میزکار جدید', 'تیم‌پالس'].includes(sign) ? '\n' + sign : '');
}

async function openCustomerMessage(sid, purpose = '') {
  const student = (_db.students || []).find(s => Number(s.id) === Number(sid));
  if (!student) return showToast('این فرد پیدا نشد', 'error');
  try {
    await Promise.all([_tpEnsureChunk('app-sessions.js'), _ensureDocumentParts(['todos'])]);
    if (_sessFinCanSee()) await _sessFinEnsureLoaded();
  } catch (_) { /* بدون قرار و مبلغ هم پیام ساده ممکن است */ }
  const phones = _tpPhoneCanonical(student.phone).split('، ').filter(p => /^(?:0\d{9,10}|\+\d{8,15})$/.test(p));
  _message = { sid: Number(sid), name: `${student.name || ''} ${student.lname || ''}`.trim(), phones, options: _messageOptions(sid), previous: null };
  const wanted = _message.options.find(o => (purpose === 'pay' ? o.pay : o.key === purpose)) || _message.options[0];
  _message.purpose = wanted.key;
  openModal('💬 پیام به ' + escapeHtml(_message.name), `
    <div class="message-kinds" role="group" aria-label="نوع پیام">${_message.options.map(o => `<button type="button" class="btn btn-ghost btn-sm" data-message-kind="${o.key}" onclick="_messagePick('${o.key}')">${escapeHtml(o.label)}</button>`).join('')}</div>
    <div class="form-group visit-note-box"><textarea class="form-textarea" id="message-text" rows="7" maxlength="1500" aria-label="متن پیام"></textarea></div>
    <div id="message-ai" data-ai-text${_aiTextHidden()}><label class="form-label" for="message-note">چه چیزی را هم بگوید؟ (اختیاری)</label>
      <div class="message-ai-row"><input class="form-input" id="message-note" maxlength="500" placeholder="مثلاً: نمونه‌کار آماده است، صمیمی‌تر باشد" onkeydown="_tpOnEnter(event,'_messageRewrite')">
        <button type="button" class="btn btn-ghost btn-sm ai-visit-btn" id="message-rewrite" onclick="_messageRewrite()">✨ بازنویسی</button></div>
      <div id="message-status" role="status" class="goal-hint" style="margin-top:6px"></div></div>
    ${phones.length > 1 ? `<label class="form-label" for="message-phone" style="margin-top:8px">به کدام شماره؟</label><select class="form-select" id="message-phone">${phones.map(p => `<option>${escapeHtml(p)}</option>`).join('')}</select>` : ''}
    <p class="goal-hint" style="margin:10px 0 0">${phones.length ? 'برنامه پیام را فقط آماده می‌کند؛ فرستادنش با خودت است.' : 'برای این فرد شماره درستی ثبت نشده؛ گیرنده را خودت در واتساپ انتخاب می‌کنی.'}</p>`,
  [{ label: 'باز کردن واتساپ', cls: 'btn-primary', action: "_messageSend('whatsapp')" },
    ...(_voiceIsMobile() ? [{ label: 'پیامک', cls: 'btn-ghost', action: "_messageSend('sms')" }] : []),
    { label: '📋 کپی', cls: 'btn-ghost', action: "_messageSend('copy')" }]);
  _messagePick(wanted.key);
}

function _messagePick(key) {
  const option = _message.options.find(o => o.key === key);
  if (!option) return;
  _message.purpose = key;
  _message.previous = null;
  document.getElementById('message-text').value = _messageFill(MESSAGE_TEXTS[key], option);
  document.querySelectorAll('[data-message-kind]').forEach(b => {
    const on = b.dataset.messageKind === key;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  _messageStatus('');
}

function _messageStatus(text, color = '', undo = false) {
  const box = document.getElementById('message-status');
  if (!box) return;
  box.textContent = text;
  box.style.color = color;
  if (undo) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-ghost btn-sm';
    button.textContent = '↩ متن قبلی';
    button.style.marginInlineStart = '8px';
    button.addEventListener('click', _messageUndo);
    box.append(button);
  }
}

function _messageUndo() {
  if (_message.previous == null) return;
  document.getElementById('message-text').value = _message.previous;
  _message.previous = null;
  _messageStatus('');
}

async function _messageRewrite() {
  const button = document.getElementById('message-rewrite');
  const message = _message;
  if (button.disabled || !(await _aiConsent()) || button.disabled || !button.isConnected) return;
  const option = message.options.find(o => o.key === message.purpose);
  const area = document.getElementById('message-text');
  const before = area.value;
  button.disabled = true;
  _messageStatus('در حال نوشتن…');
  let res = null;
  let body = null;
  try {
    res = await _apiFetch('/api/ai/customer-message', { method: 'POST', timeoutMs: 58000, body: JSON.stringify({
      purpose: option.key, note: document.getElementById('message-note').value.trim(), word: _visitWord(), time: !!option.values?.ساعت,
    }) });
    body = await res.json().catch(() => null);
  } catch (_) { /* پیام پایین */ }
  if (!button.isConnected || _message !== message) return; // پنجره بسته شده
  button.disabled = false;
  if (!res?.ok || !body?.text) return _messageStatus(_goalAiErrorText(body, res ? res.status : 503, 'همین متن را دستی کامل کن'), 'var(--red)');
  if (message.purpose !== option.key || area.value !== before) return _messageStatus('متن در این فاصله عوض شد؛ دوباره بزن.');
  message.previous = before;
  area.value = _messageFill(body.text, option);
  _messageStatus('نوشته شد. پیش از فرستادن یک بار بخوان.', '', true);
}

function _messageSend(way) {
  const text = document.getElementById('message-text').value.trim();
  if (!text) return showToast('متن پیام خالی است.', 'error');
  if (way === 'copy') return copyToClipboard(text, 'متن پیام کپی شد ✓');
  // شماره‌های سایت آزمایشی ساختگی‌اند و ممکن است مال آدم‌های واقعی باشند.
  if (_tpIsStaging()) return showToast('در نسخه آزمایشی پیام باز نمی‌شود؛ متن را کپی کن.', 'info');
  const phone = document.getElementById('message-phone')?.value || _message.phones[0] || '';
  const mobile = phone.startsWith('+') ? phone.slice(1) : /^09\d{9}$/.test(phone) ? '98' + phone.slice(1) : '';
  if (way === 'sms') { window.location.href = `sms:${phone}${_voiceIsIOS() ? '&' : '?'}body=${encodeURIComponent(text)}`; return; }
  window.open(`https://wa.me/${mobile}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

// ── سنجش تبدیل صدا ──

const VOICE_SENTENCES = [
  'زنگ زدم به خانم کریمی، قیمت دو میلیون و پانصد هزار تومان را پرسید و گفت شنبه صبح خبر می‌دهد.',
  'دیروز آقای محمدی آمد، از کار راضی بود و بیعانه را کارت به کارت کرد.',
  'فردا ساعت ده و نیم به علی رضایی زنگ بزنم و پیش‌فاکتور را برایش بفرستم.',
  'دو هفته دیگه جلسه بعدی داریم، قرارداد انبار رو هم باید تمدید کنم.',
  'نمونه‌کار خواست، گفت با همسرش صحبت می‌کنه، اگه تا پنج‌شنبه جواب نداد خودم پیگیری کنم.',
];
let _voiceBench = { results: [], recorder: null, busy: -1 };

// فاصله، نیم‌فاصله، علامت و شکل نوشتن عدد نباید خطا حساب شود.
function _voicePlain(text) {
  return enDigits(String(text || '')).toLowerCase()
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[أإآ]/g, 'ا').replace(/[\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/(\d)[,٬،](?=\d{3})/g, '$1')
    .replace(/2500000|2[./]5\s*میلیون|2\s*میلیون\s*و\s*500(?:\s*هزار)?/g, 'دو میلیون و پانصد هزار').replace(/پانصد هزار\s*هزار/g, 'پانصد هزار')
    .replace(/10[:.]30|10\s*و\s*نیم/g, 'ده و نیم').replace(/(^|\s)2(?=\s*هفته)/g, '$1دو').replace(/5\s*شنبه/g, 'پنجشنبه')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

// درصد شباهت بر اساس تعداد حرف‌های اشتباه
function _voiceScore(expected, heard) {
  const a = _voicePlain(expected);
  const b = _voicePlain(heard);
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return Math.max(0, Math.round(100 * (1 - row[b.length] / Math.max(1, a.length))));
}

function _aiVoiceBenchHtml() {
  const { results, recorder, busy } = _voiceBench;
  const engines = [...new Set(results.flatMap(r => (r || []).map(x => x.engine)))];
  return VOICE_SENTENCES.map((sentence, i) => {
    const recording = busy === i && recorder;
    return `<div style="border-top:1px solid var(--border);padding:10px 0">
      <div style="font-size:13px;line-height:2">${fa(i + 1)}. ${escapeHtml(sentence)}</div>
      <button type="button" class="btn ${recording ? 'btn-danger' : 'btn-ghost'} btn-sm" onclick="_aiVoiceRecord(${i})"${busy >= 0 && !recording ? ' disabled' : ''}>${recording ? '⏹ پایان ضبط' : busy === i ? 'در حال تبدیل…' : results[i] ? '🎙 دوباره' : '🎙 بخوان'}</button>
      ${(results[i] || []).map(r => `<div style="font-size:12px;line-height:2;margin-top:6px"><b>${escapeHtml(r.engine)}</b> ${r.error
    ? `<span style="color:var(--red)">${escapeHtml(r.error)}</span>`
    : `<span style="color:${r.score >= 95 ? 'var(--green)' : r.score >= 85 ? 'var(--amber)' : 'var(--red)'}">${fa(r.score)}٪</span> <span style="color:var(--text3)">${fa(r.seconds)} ثانیه</span><br>${escapeHtml(r.text || '— چیزی نشنید —')}`}</div>`).join('')}</div>`;
  }).join('') + (engines.length ? `<div style="border-top:1px solid var(--border);padding-top:10px;font-size:12.5px;line-height:2"><b>میانگین</b>${engines.map(engine => {
    const ok = results.flatMap(r => (r || []).filter(x => x.engine === engine && !x.error));
    return `<div>${escapeHtml(engine)}: ${ok.length ? `${fa(Math.round(ok.reduce((sum, r) => sum + r.score, 0) / ok.length))}٪ از ${fa(ok.length)} جمله` : 'بدون نتیجه'}</div>`;
  }).join('')}<button type="button" class="btn btn-ghost btn-sm" style="margin-top:8px" onclick="_aiVoiceCopy()">کپی نتیجه</button></div>` : '');
}

function _aiVoiceDraw() {
  const box = document.getElementById('ai-voice-bench');
  if (box) box.innerHTML = _aiVoiceBenchHtml();
  return !!box;
}

async function _aiVoiceRecord(index) {
  if (_voiceBench.recorder) return _voiceBench.recorder.stop();
  if (_voiceBench.busy >= 0) return;
  const slots = ['main', 'backup'].map(slot => ({
    provider: document.getElementById('ai-voice-' + slot + '-provider').value,
    model: document.getElementById('ai-voice-' + slot + '-model').value.trim(),
  })).filter(slot => slot.provider && slot.model);
  _voiceBench.busy = index;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48000 });
    const chunks = [];
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start();
    _voiceBench.recorder = recorder;
    _aiVoiceDraw();
    // اگر پنل بسته شد یا ضبط فراموش شد، میکروفون باز نماند.
    const limit = setTimeout(() => recorder.state !== 'inactive' && recorder.stop(), 40000);
    const watch = setInterval(() => { if (!document.getElementById('ai-voice-bench') && recorder.state !== 'inactive') recorder.stop(); }, 1000);
    await stopped;
    clearTimeout(limit);
    clearInterval(watch);
    stream.getTracks().forEach(track => track.stop());
    _voiceBench.recorder = null;
    if (!_aiVoiceDraw()) return;
    const blob = new Blob(chunks, { type: (recorder.mimeType || type || 'audio/webm').split(';')[0] });
    _voiceBench.results[index] = await Promise.all([...slots.map(slot => _aiVoiceByModel(slot, blob, index)), _aiVoiceBySite(blob, index)]);
  } catch (error) {
    const denied = /NotAllowed|Security/.test(error?.name || '');
    showToast(denied ? 'دسترسی میکروفون بسته است. از کنار نشانی سایت بازش کن.' : 'ضبط صدا انجام نشد. میکروفون را بررسی کن.', 'error');
  } finally {
    stream?.getTracks().forEach(track => track.stop());
    _voiceBench.recorder = null;
    _voiceBench.busy = -1;
    _aiVoiceDraw();
  }
}

async function _aiVoiceRun(engine, index, work) {
  const started = Date.now();
  try {
    const text = await work();
    return { engine, text, score: _voiceScore(VOICE_SENTENCES[index], text), seconds: +((Date.now() - started) / 1000).toFixed(1) };
  } catch (error) {
    return { engine, error: error.message };
  }
}

function _aiVoiceByModel(slot, blob, index) {
  return _aiVoiceRun(slot.model, index, async () => {
    return (await _aiRequest('/voice-test', 'POST', { ...slot, audio: await _aiAudioUrl(blob) })).text;
  });
}

function _aiVoiceBySite(blob, index) {
  return _aiVoiceRun('موتور فعلی سایت', index, async () => {
    const form = new FormData();
    form.append('audio', blob, blob.type.includes('mp4') ? 'audio.m4a' : blob.type.includes('ogg') ? 'audio.ogg' : 'audio.webm');
    form.append('language', 'fa');
    let res;
    try {
      res = await _apiFetch('/api/speech/transcribe', { method: 'POST', body: form, timeoutMs: 58000, headers: { Authorization: 'Bearer ' + _getApiAuthToken() } });
    } catch (_) { throw new Error('پاسخ نداد.'); }
    const body = await res.json().catch(() => null);
    if (!res.ok || !body) throw new Error(res.status === 404 || body?.error === 'disabled_in_staging' ? 'روی این سایت بسته است؛ روی سایت اصلی سنجیده می‌شود.' : 'خطا داد' + (body?.error ? ' (' + body.error + ')' : '') + '.');
    return body.text || '';
  });
}

async function _aiVoiceCopy() {
  try {
    await navigator.clipboard.writeText(JSON.stringify(_voiceBench.results.map((r, i) => ({ جمله: VOICE_SENTENCES[i], نتیجه: r })).filter(Boolean), null, 1));
    showToast('نتیجه کپی شد ✓', 'success');
  } catch (_) {
    showToast('کپی نشد؛ از صفحه عکس بگیر.', 'error');
  }
}

// ── میکروفون برنامه ──

// { text } یا { error }. خطا را میکروفون با تبدیل‌گر خود سایت جبران می‌کند.
async function _aiTranscribe(blob, prompt) {
  try {
    const type = blob.type.split(';')[0];
    const audio = await _aiAudioUrl(new Blob([blob], { type }));
    const payload = prompt ? { audio, prompt: String(prompt).slice(0, 450) } : { audio };
    const res = await _apiFetch('/api/ai/transcribe', { method: 'POST', timeoutMs: 58000, body: JSON.stringify(payload) });
    const body = await res.json().catch(() => null);
    if (res.ok && typeof body?.text === 'string') return { text: body.text.trim() };
    return { error: ['audio_required', 'audio_too_large', 'daily_limit'].includes(body?.error) ? AI_ERRORS[body.error] : 'تبدیل صدا الان در دسترس نیست. کمی بعد امتحان کن یا بنویس.' };
  } catch (_) {
    return { error: 'ارتباط با سرور برقرار نشد.' };
  }
}

function _aiAudioUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(AI_ERRORS.invalid_audio));
    reader.readAsDataURL(blob);
  });
}

// ── اجازه کاربر ──
// پیش از اولین ارسال روی هر دستگاه یک بار گفته می‌شود که متن از تیم‌پالس بیرون می‌رود.
async function _aiConsent() {
  const key = 'tp_ai_consent_v1:' + (_sbUser?.id || '');
  try { if (localStorage.getItem(key)) return true; } catch (_) { /* هر بار پرسیده می‌شود */ }
  const ok = await tpConfirm('متن، عکس یا صدایی که در این بخش می‌فرستی، برای آماده شدن جواب به یک سرویس هوش مصنوعی بیرون از تیم‌پالس می‌رود.\n\nشماره کارت، کد ملی و اطلاعات پزشکی را در آن نگذار.\n\nتوضیح کامل: ' + location.host + '/privacy.html', { title: '✨ پیش از اولین استفاده', okText: 'متوجه شدم، بفرست', danger: false });
  if (ok) try { localStorage.setItem(key, new Date().toISOString()); } catch (_) { /* مرورگر اجازه نداد */ }
  return !!ok;
}

// ── خواسته به برنامه (بخش اهداف) ──
// پیش‌نویس در همان فرم معمولی هدف باز می‌شود؛ تا کاربر «ثبت» نزند چیزی ذخیره نمی‌شود.

let _goalAi = { wish: '', questions: [] };

// خطاهایی که فقط مدیر سایت می‌تواند رفع کند، برای کاربر ساده گفته می‌شود.
function _goalAiErrorText(body, status, manual = 'هدف را دستی بساز') {
  const own = ['wish_required', 'text_required', 'text_too_long', 'no_tasks', 'no_voice_lines', 'ai_bad_answer', 'ai_not_allowed', 'daily_limit', 'provider_timeout', 'too_many_ai_requests'];
  if (own.includes(body?.error)) return AI_ERRORS[body.error];
  return status === 503 ? 'ارتباط با سرور برقرار نشد.' : 'هوش مصنوعی الان در دسترس نیست. کمی بعد امتحان کن یا ' + manual + '.';
}

function openGoalAi() {
  _goalAi = { wish: '', questions: [] };
  _goalAiWishForm();
}

function _goalAiWishForm() {
  _goalAi.questions = [];
  openModal('✨ خواسته به برنامه', `
    <div class="form-group"><label class="form-label" for="goal-ai-wish">چه می‌خواهی؟</label>
      <textarea class="form-textarea" id="goal-ai-wish" rows="4" maxlength="500" placeholder="مثلاً: می‌خواهم فروش سه ماه آینده‌ام بهتر شود. الان ماهی ۲۰ مشتری دارم.">${escapeHtml(_goalAi.wish)}</textarea></div>
    <p style="font-size:11.5px;color:var(--text3);line-height:1.9;margin:8px 0 0">هر چه عدد و زمان بیشتری بگویی، برنامه دقیق‌تر می‌شود. این متن برای سرویس هوش مصنوعی فرستاده می‌شود؛ نام و شماره مشتری ننویس.</p>
    <div id="goal-ai-status" role="status" style="font-size:12.5px;line-height:1.9;margin-top:10px"></div>`,
  [{ label: 'ساخت برنامه', cls: 'btn-primary', action: '_goalAiSubmit(this)' }, { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' }]);
}

function _goalAiQuestionForm() {
  openModal('✨ برای برنامه دقیق‌تر', `
    ${_goalAi.questions.map((q, i) => `<div class="form-group" style="margin-bottom:12px"><label class="form-label" for="goal-ai-q${i}">${escapeHtml(q)}</label>
      <input class="form-input" id="goal-ai-q${i}" maxlength="300" autocomplete="off"></div>`).join('')}
    <p style="font-size:11.5px;color:var(--text3);line-height:1.9;margin:0">اگر نمی‌دانی، خالی بگذار.</p>
    <div id="goal-ai-status" role="status" style="font-size:12.5px;line-height:1.9;margin-top:10px"></div>`,
  [{ label: 'ساخت برنامه', cls: 'btn-primary', action: '_goalAiSubmit(this)' }, { label: 'برگشت', cls: 'btn-ghost', action: '_goalAiWishForm()' }]);
}

async function _goalAiSubmit(button) {
  if (button.disabled) return;
  const wishInput = document.getElementById('goal-ai-wish');
  if (wishInput) _goalAi.wish = wishInput.value.trim();
  const status = document.getElementById('goal-ai-status');
  const say = (text, color) => { status.textContent = text; status.style.color = color; };
  if (_goalAi.wish.length < 5) return say(AI_ERRORS.wish_required, 'var(--red)');
  if (!(await _aiConsent()) || button.disabled || !status.isConnected) return;
  const answers = _goalAi.questions.map((question, i) => ({ question, answer: document.getElementById('goal-ai-q' + i).value.trim() }));
  button.disabled = true;
  say('در حال ساخت برنامه… معمولاً کمتر از ۲۰ ثانیه طول می‌کشد.', 'var(--text2)');
  let res = null;
  let body = null;
  try {
    await _tpEnsureExtra();
    // فقط بخش‌های بارشده به سرور همگام می‌شوند.
    await _ensureDocumentParts(['goals', 'todos', 'habits', 'habit_logs']);
    res = await _apiFetch('/api/ai/goal-plan', { method: 'POST', timeoutMs: 58000, body: JSON.stringify({
      wish: _goalAi.wish, answers, categories: GOAL_CATEGORY_PRESETS.map(c => c.label),
    }) });
    body = await res.json().catch(() => null);
  } catch (_) { /* پیام پایین */ }
  if (!status.isConnected) return; // کاربر پنجره را بسته؛ چیزی روی کارش باز نشود.
  button.disabled = false;
  if (!res?.ok || !body) return say(_goalAiErrorText(body, res ? res.status : 503), 'var(--red)');
  if (body.questions) {
    _goalAi.questions = body.questions;
    return _goalAiQuestionForm();
  }
  _goalAiReview(body.plan);
}

function _goalAiPeriod(days) {
  return days <= 10 ? 'weekly' : days <= 45 ? 'monthly' : days <= 135 ? 'seasonal' : 'yearly';
}

function _goalAiHabitsHtml(habits) {
  if (!habits.length) return '';
  return `<section class="goal-sec" id="goal-ai-habits">
    <h3>عادت‌های روزانه</h3>
    <p class="goal-hint">فقط تیک‌خورده‌ها ثبت می‌شوند. ساعت اختیاری است.</p>
    ${habits.map((h, i) => `<div class="goal-row goal-habit-row" data-ai-habit="${escapeHtml(h.icon)}">
      <label><input type="checkbox" data-ai-habit-on checked aria-label="ثبت عادت ${i + 1}"> ${escapeHtml(h.icon)}</label>
      <input class="form-input" data-ai-habit-title value="${escapeHtml(h.title)}" maxlength="100" aria-label="نام عادت ${i + 1}">
      <input class="form-input" data-ai-habit-time type="time" dir="ltr" aria-label="ساعت عادت ${i + 1}"></div>`).join('')}
  </section>`;
}

function _goalAiReview(plan) {
  const deadline = formatJalali(..._addDays(...todayJalali(), plan.days));
  openAddGoal({
    title: plan.title,
    category: plan.category,
    icon: GOAL_CATEGORY_PRESETS.find(c => c.label === plan.category)?.icon || '🎯',
    period: _goalAiPeriod(plan.days),
    deadline,
    stages: plan.stages,
    actions: plan.first_action ? [plan.first_action] : [],
    ai_note_html: `<div class="goal-ai-note">
      <div><b>✨ پیش‌نویس آماده است.</b> مرور کن و هر چه خواستی عوض کن؛ هنوز چیزی ذخیره نشده.
      ${plan.note ? `<div class="goal-hint">${escapeHtml(plan.note)}</div>` : ''}</div>
      <button type="button" class="btn btn-ghost btn-sm" onclick="_goalAiWishForm()">تغییر خواسته</button></div>`,
    ai_habits_html: _goalAiHabitsHtml(plan.habits),
  });
}

// ── بعد از تماس یا مراجعه چه شد؟ ──
// متن آزاد ← پیش‌نویس یادداشت + کارهای پیگیری. تاریخ‌ها را همین برنامه حساب می‌کند، نه مدل؛
// و تا کاربر «ثبت» نزند چیزی ذخیره نمی‌شود.

let _visitAi = null; // { sid, text, tickId, open }

const _visitWord = () => META.sessionSingular || 'جلسه';

// «شنبه صبح» ← تاریخ دقیق. ساعت فقط وقتی می‌آید که گفته شده باشد.
function _visitWhen(phrase, past = false) {
  if (!phrase) return { date: '', time: '' };
  const today = _todayJalali();
  let text = _normalizeQuickTodoText(phrase);
  if (past && /پریروز/.test(text)) return { date: _quickTodoShiftDate(today, -2), time: '' };
  if (past && /دیروز|دیشب/.test(text)) return { date: _quickTodoShiftDate(today, -1), time: '' };
  const count = { یک: 1, یه: 1, دو: 2, سه: 3, چهار: 4 };
  text = text.replace(/امشب/g, 'امروز')
    .replace(/(\d+|یک|یه|دو|سه|چهار)\s*هفته\s*(?:ی\s*)?(?:دیگه|دیگر|بعد|آینده)/, (_, n) => (count[n] || Number(n)) * 7 + ' روز دیگه')
    .replace(/(\d+\s*)?(ماه|سال)\s*(?:ی\s*)?(?:دیگه|دیگر|بعد|آینده)/, (_, n, unit) => (n || '1 ') + unit + ' دیگه')
    .replace(/آخر\s*(?:این\s*)?هفته/, 'پنجشنبه');
  text = _quickTodoBareHourRewrite(text);
  const found = _extractQuickTodoDate(text, {});
  const { time } = _extractQuickTodoTime(found.rest);
  let date = found.dateJalali;
  const isToday = date && _jalaliKey(date) === _jalaliToday();
  if (past && date && _jalaliKey(date) > _jalaliToday()) date = _quickTodoShiftDate(_jalaliParse(date), -7);
  // شنبه بگوید «شنبه زنگ می‌زنم» یعنی شنبه بعد.
  else if (!past && isToday && /شنبه|جمعه/.test(text) && !/امروز|\d{4}/.test(text)) date = _quickTodoShiftDate(today, 7);
  if (!past && date && _jalaliKey(date) < _jalaliToday()) date = '';
  return { date, time };
}

// کارهای باز همین مشتری، تا پیگیری دوباره ساخته نشود. یادآورهای خودکار مالی جدا هستند.
function _visitOpenTodos(sid) {
  return _studentTodoRows(sid)
    .filter(t => !_studentTodoDone(t) && !t.archived && !t._snapshot && !t._occurrence && !String(t.source || '').startsWith('auto_') && _studentTodoDate(t))
    .sort((a, b) => _jalaliKey(_studentTodoDate(a)) - _jalaliKey(_studentTodoDate(b))).slice(0, 4);
}

function openAiVisit(sid, text = '', tickId = null) {
  const student = (_db.students || []).find(s => Number(s.id) === Number(sid));
  if (!student) return showToast('این فرد پیدا نشد', 'error');
  _visitAi = { sid: Number(sid), name: `${student.name || ''} ${student.lname || ''}`.trim(), text: String(text).trim(), tickId };
  _visitAiForm();
  if (_visitAi.text.length >= 5) return _visitAiSubmit(document.querySelector('.modal-actions .btn-primary'));
}

function _visitAiForm() {
  openModal('✨ با ' + escapeHtml(_visitAi.name) + ' چه شد؟', `
    <div class="form-group"><textarea class="form-textarea" id="visit-ai-text" rows="5" maxlength="2000" aria-label="شرح ${escapeHtml(_visitWord())}" placeholder="همان‌طور که تعریف می‌کنی بنویس. مثلاً: زنگ زدم، قیمت پرسید، گفت با همسرش صحبت می‌کند. شنبه صبح زنگ بزنم. نمونه‌کار هم بفرستم.">${escapeHtml(_visitAi.text)}</textarea></div>
    <p class="goal-hint" style="margin-top:8px">یادداشت ${escapeHtml(_visitWord())} و کارهای پیگیری آماده می‌شود و قبل از ثبت می‌بینی. این متن برای سرویس هوش مصنوعی فرستاده می‌شود.</p>
    <div id="visit-ai-status" role="status" style="font-size:12.5px;line-height:1.9"></div>`,
  [{ label: 'آماده کن', cls: 'btn-primary', action: '_visitAiSubmit(this)' }, { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' }]);
  const input = document.getElementById('visit-ai-text');
  // متن نیمه‌تمام قبلی فقط در کادر می‌نشیند؛ بدون زدن دکمه فرستاده نمی‌شود
  if (!input.value) input.value = _sessNoteDraftRead(_visitAi.sid);
  input.addEventListener('input', () => {
    _sessNoteDraftSave(_visitAi.sid, input.value);
    if (window._sessTodoAsk && Number(window._sessTodoAsk.sid) === _visitAi.sid) window._sessTodoAsk.draft = input.value;
  });
}

// بستن پنجره یعنی متن لازم نیست؛ مگر از کادر سریع بُرد آمده باشد که متن هنوز همان‌جاست
function _visitAiDraftClosed() {
  if (!_visitAi || !document.querySelector('#visit-ai-text, #visit-note')) return;
  if (Number(window._sessTodoAsk?.sid) !== _visitAi.sid) _sessNoteDraftSave(_visitAi.sid, '');
}

async function _visitRequest(text) {
  try {
    await Promise.all([_tpEnsureChunk('app-todos.js'), _tpEnsureChunk('app-sessions.js')]);
    // فقط بخش‌های بارشده به سرور همگام می‌شوند.
    await _ensureDocumentParts(['sessions', 'todos']);
    const res = await _apiFetch('/api/ai/visit-note', { method: 'POST', timeoutMs: 58000, body: JSON.stringify({ text, word: _visitWord() }) });
    const body = await res.json().catch(() => null);
    return { ok: res.ok && !!body, status: res.status, body };
  } catch (_) {
    return { ok: false, status: 503, body: null };
  }
}

async function _visitAiSubmit(button) {
  if (!button || button.disabled) return;
  const visit = _visitAi;
  const status = document.getElementById('visit-ai-status');
  const say = (text, color) => { status.textContent = text; status.style.color = color; };
  visit.text = document.getElementById('visit-ai-text').value.trim();
  if (visit.text.length < 5) return say('چند کلمه بنویس که چه شد.', 'var(--red)');
  if (!(await _aiConsent()) || button.disabled || !status.isConnected) return;
  button.disabled = true;
  say('در حال آماده کردن… معمولاً چند ثانیه طول می‌کشد.', 'var(--text2)');
  const { ok, status: code, body } = await _visitRequest(visit.text);
  if (!status.isConnected || _visitAi !== visit) return; // پنجره بسته شده
  button.disabled = false;
  if (!ok) return say(_goalAiErrorText(body, code, 'یادداشت را دستی ثبت کن'), 'var(--red)');
  _visitAiReview(body);
}

// در فهرست کارها نام مشتری فقط از عنوان معلوم است؛ پرونده و بُرد همین پسوند را خودشان پنهان می‌کنند.
function _visitTaskTitle(title) {
  return _tpSearchNormalize(title).includes(_tpSearchNormalize(_visitAi.name)) ? title : title + ' — ' + _visitAi.name;
}

function _visitTaskHtml(task, i) {
  const when = _visitWhen(task.when);
  return `<div class="visit-task" data-visit-task="${i}" data-said="${escapeHtml(task.when)}" onchange="_visitTaskHint(${i})">
    <div class="visit-task-head"><input type="checkbox" data-visit-on checked aria-label="ساختن کار ${fa(i + 1)}">
      <input class="form-input" data-visit-title maxlength="250" value="${escapeHtml(_visitTaskTitle(task.title))}" aria-label="عنوان کار ${fa(i + 1)}"></div>
    <div class="visit-task-when"><div>${calendarDateFieldHtml('visit-date-' + i, when.date, 'تاریخ', false)}</div>
      <div><label class="form-label" for="visit-time-${i}">ساعت (اختیاری)</label><input class="form-input" id="visit-time-${i}" type="time" dir="ltr" value="${when.time}"></div></div>
    <div class="visit-chips">${[[1, 'فردا'], [3, '۳ روز دیگر'], [7, 'هفته بعد']].map(([days, label]) => `<button type="button" class="btn btn-ghost btn-sm" onclick="_visitSetDate(${i},${days})">${label}</button>`).join('')}</div>
    <div class="goal-hint" data-visit-hint></div></div>`;
}

function _visitTaskHint(i) {
  const row = document.querySelector(`[data-visit-task="${i}"]`);
  if (!row) return;
  const date = readCalendarDateField('visit-date-' + i);
  const said = row.dataset.said ? ` · گفتی: «${row.dataset.said}»` : '';
  const hint = row.querySelector('[data-visit-hint]');
  hint.textContent = date ? `${jalaliWeekdayName(date) || ''} ${DateService.disp(date)}${said}` : `تاریخش را انتخاب کن${said}`;
  hint.style.color = date ? '' : 'var(--amber)';
}

function _visitSetDate(i, days) {
  const input = document.getElementById('visit-date-' + i);
  const date = _quickTodoShiftDate(_todayJalali(), days);
  input.value = input.dataset.cal === 'gregorian' ? jalaliStrToISO(date) : date;
  _visitTaskHint(i);
}

// کارهای پیگیری + کارهای باز قبلی؛ هم در پنجره پیش‌نویس و هم در فرم کامل
function _visitPlanHtml(draft) {
  const open = _visitOpenTodos(_visitAi.sid);
  return `<section class="goal-sec"><h3>کارهای پیگیری</h3>
      ${draft.tasks.length ? '<p class="goal-hint">تیک‌خورده‌ها در فهرست کارها و وصل به همین فرد ساخته می‌شوند.</p>' + draft.tasks.map(_visitTaskHtml).join('') : '<p class="goal-hint">در متن کاری برای بعد نبود.</p>'}</section>
    ${open.length ? `<section class="goal-sec"><h3>این‌ها انجام شد؟</h3><p class="goal-hint">کارهای باز قبلی. اگر با همین ${escapeHtml(_visitWord())} انجام شد، تیک بزن تا پیگیری تکراری نماند.</p>
      ${open.map(t => `<label class="visit-open"><input type="checkbox" data-visit-done="${escapeHtml(t.id)}"${String(t.id) === String(_visitAi.tickId) ? ' checked' : ''}> <span>${escapeHtml(t.title || '')} <small>${DateService.disp(_studentTodoDate(t))}</small></span></label>`).join('')}</section>` : ''}
    <div id="visit-error" role="alert" style="color:var(--red);font-size:12.5px;margin-top:10px"></div>`;
}

function _visitFail(text) {
  const box = document.getElementById('visit-error');
  box.textContent = text;
  box.scrollIntoView({ block: 'center' });
  return false;
}

// کارهای تیک‌خورده را از صفحه می‌خواند؛ اگر چیزی کم باشد پیام می‌دهد و false برمی‌گرداند.
function _visitReadPlan(sid) {
  _visitFail('');
  if (Number(sid) !== _visitAi.sid) return _visitFail('فرد عوض شده است. دکمه ✨ را دوباره بزن تا کارها برای همین فرد آماده شود.');
  const tasks = [...document.querySelectorAll('[data-visit-task]')].filter(row => row.querySelector('[data-visit-on]').checked)
    .map(row => ({
      title: row.querySelector('[data-visit-title]').value.trim(),
      dateJalali: readCalendarDateField('visit-date-' + row.dataset.visitTask),
      time: document.getElementById('visit-time-' + row.dataset.visitTask).value,
    }));
  if (tasks.some(t => !t.title || !t.dateJalali)) return _visitFail('برای هر کارِ تیک‌خورده عنوان و تاریخ بگذار، یا تیکش را بردار.');
  const done = [...document.querySelectorAll('[data-visit-done]:checked')].map(el => el.dataset.visitDone);
  const meta = tasks.length ? _todoCreateMetaFromForm() : null;
  if (meta?.error) return _visitFail(meta.error + '؛ تیک کارها را بردار تا فقط یادداشت ثبت شود.');
  return { tasks, done, meta };
}

// بعد از ثبت یادداشت: ساختن کارهای تازه و تیک زدن کارهای قبلی
async function _visitCommitPlan(sid, { tasks, done, meta }) {
  let ticked = 0;
  let problem = false;
  try {
    if (tasks.length) {
      _todosInit();
      const created = tasks.map(t => ({ ..._buildTodoRecord(meta, { ...t, category: 'clients', note: '', mainTodayRank: 0, remindMin: 0, subtasks: [] }), student_id: Number(sid) }));
      window._tpQuickInvitees = [];
      _db.todos.push(...created);
      await _commitNewTodos(created, false);
    }
    for (const id of done) if (await _sessAutoTickTodo(id)) ticked++;
  } catch (error) {
    console.error('[TeamPulse] visit follow-up failed:', error);
    problem = true;
  }
  if (problem) showToast(_visitWord() + ' ثبت شد، ولی کارها کامل ثبت نشد. فهرست کارها را نگاه کن.', 'error');
  else if (ticked < done.length) showToast(_visitWord() + ' ثبت شد؛ بعضی کارهای قبلی گزارش می‌خواهند و باید در فهرست کارها بسته شوند.', 'info');
  else showToast(_visitWord() + ' ثبت شد ✓' + (tasks.length ? ` و ${fa(tasks.length)} کار پیگیری ساخته شد` : ''), 'success');
}

// همان کار داخل فرم کامل «ثبت مراجعه»: یادداشت در خود فرم مرتب می‌شود و بقیه فرم دست نمی‌خورد.
async function fillSessionWithAi(button) {
  if (button.disabled) return;
  const note = document.getElementById('f-ses-note');
  const panel = document.getElementById('ses-ai-panel');
  const text = note.value.trim();
  if (text.length < 5) { note.focus(); return showToast('اول بنویس چه شد.', 'error'); }
  if (!(await _aiConsent()) || button.disabled || !panel.isConnected) return;
  const student = (_db.students || []).find(s => Number(s.id) === Number(document.getElementById('f-ses-student').value));
  if (!student) return showToast('این فرد پیدا نشد', 'error');
  const visit = { sid: Number(student.id), name: `${student.name || ''} ${student.lname || ''}`.trim(), text, tickId: null };
  button.disabled = true;
  panel.innerHTML = '<p class="goal-hint" role="status" style="margin-top:8px">در حال آماده کردن… معمولاً چند ثانیه طول می‌کشد.</p>';
  const { ok, status, body } = await _visitRequest(text);
  if (!panel.isConnected) return; // فرم بسته شده
  button.disabled = false;
  panel.innerHTML = '';
  if (!ok) return showToast(_goalAiErrorText(body, status, 'یادداشت را دستی ثبت کن'), 'error');
  if (note.value.trim() !== text) return showToast('متن در این فاصله عوض شد؛ دوباره بزن.', 'info');
  _visitAi = visit;
  const title = document.getElementById('f-ses-title');
  if (!title.value.trim()) title.value = body.title;
  const date = _visitWhen(body.visit_when, true).date;
  if (date) {
    document.getElementById('f-ses-date').value = date;
    _updateSesPeriodBadge();
    _updateSesMetaSummary();
  }
  _visitSetFormNote(body.note);
  note.closest('.ses-composer').classList.add('has-ai'); // کادر یادداشت کوچک‌تر ولی کامل دیده شود
  panel.innerHTML = `<div class="goal-ai-note" style="margin:10px 0"><div>یادداشت بالا مرتب شد${date ? ' و تاریخ آن شد ' + DateService.disp(date) : ''}. هنوز چیزی ذخیره نشده.
      ${body.new_numbers ? '<div style="color:var(--amber)">عددها را نگاه کن؛ یکی از آن‌ها دقیقاً مثل متن تو نیست.</div>' : ''}</div>
      <button type="button" class="btn btn-ghost btn-sm" onclick="_visitUseOwnText()">متن خودم را بگذار</button></div>
    ${_visitPlanHtml(body)}`;
  initDatePickers();
  body.tasks.forEach((_, i) => _visitTaskHint(i));
}

function _visitSetFormNote(text) {
  const note = document.getElementById('f-ses-note');
  note.value = text;
  note.dispatchEvent(new Event('input', { bubbles: true }));
}

function _visitAiReview(draft) {
  const word = escapeHtml(_visitWord());
  const visitDate = _visitWhen(draft.visit_when, true).date || formatJalali(...todayJalali());
  openModal('✨ ' + escapeHtml(_visitAi.name), `
    <div class="goal-ai-note"><div><b>پیش‌نویس آماده است.</b> هر چه خواستی عوض کن؛ هنوز چیزی ذخیره نشده.
      ${draft.new_numbers ? '<div style="color:var(--amber)">عددها را نگاه کن؛ یکی از آن‌ها دقیقاً مثل متن تو نیست.</div>' : ''}</div></div>
    <section class="goal-sec visit-first"><h3>یادداشت ${word}</h3>
      <input class="form-input" id="visit-title" maxlength="100" value="${escapeHtml(draft.title)}" aria-label="عنوان ${word}">
      <div class="form-group visit-note-box"><textarea class="form-textarea" id="visit-note" rows="5" maxlength="3000" aria-label="یادداشت ${word}">${escapeHtml(draft.note)}</textarea></div>
      <button type="button" class="btn btn-ghost btn-sm" onclick="_visitUseOwnText()">متن خودم را بگذار</button>
      <div style="margin-top:8px">${calendarDateFieldHtml('visit-date', visitDate, 'تاریخ ' + word)}</div></section>
    ${_visitPlanHtml(draft)}`,
  [{ label: 'ثبت', cls: 'btn-primary', action: '_visitAiSave(this)' }, { label: 'برگشت به متن', cls: 'btn-ghost', action: '_visitAiForm()' }]);
  initDatePickers();
  draft.tasks.forEach((_, i) => _visitTaskHint(i));
}

function _visitUseOwnText() {
  const note = document.getElementById('visit-note');
  if (note) note.value = _visitAi.text;
  else _visitSetFormNote(_visitAi.text);
}

async function _visitAiSave(button) {
  if (button.disabled) return;
  const { sid } = _visitAi;
  const date = readCalendarDateField('visit-date');
  const note = document.getElementById('visit-note').value.trim();
  if (!note || !date) return _visitFail('یادداشت و تاریخ را کامل کن.');
  const plan = _visitReadPlan(sid);
  if (!plan) return;
  button.disabled = true;
  try {
    const period = _matchPeriodForDate(sid, date) || {};
    await window.api.sessions.add({ student_id: sid, date, title: document.getElementById('visit-title').value.trim(), importance: 'normal', note,
      followups: [], achievements: '', eval_form_id: period.formId || null, eval_period_id: period.pid || null });
  } catch (error) {
    console.error('[TeamPulse] visit save failed:', error);
    button.disabled = false;
    return _visitFail('ثبت ' + _visitWord() + ' انجام نشد. دوباره امتحان کن.');
  }
  window._sessTodoAsk = null;
  closeModal();
  await _visitCommitPlan(sid, plan);
  if (document.getElementById('sessions-board')) {
    openSessionGroups.add(sid);
    await renderSessions(currentStudentAccountSearch());
  }
}

// ── چند کار یک‌جا (فرم «کار جدید») ──
// پیشنهاد فقط برای متنی می‌آید که چند کار دارد (_tpAiSplitHtml در app-todos.js).
// اول فهرست کارها نشان داده می‌شود؛ متن فقط با «جدا کن» به «هر خط یک کار» تبدیل می‌شود.

function _todoAiLine(task) {
  const { date, time } = _visitWhen(task.when);
  const days = date ? [0, 1].find(n => _jalaliKey(_quickTodoShiftDate(_todayJalali(), n)) === _jalaliKey(date)) : null;
  const day = date ? ['امروز', 'فردا'][days] || fa(date) : '';
  return [day, time ? 'ساعت ' + fa(time) : '', task.title].filter(Boolean).join(' ');
}

function _todoAiFill(text, listMode) {
  const input = document.getElementById('todo-quick');
  window._tpQuickListMode = listMode;
  window._quickTodoExtras = {};
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  _updateQuickTodoPreview();
}

async function splitTodosWithAi() {
  const input = document.getElementById('todo-quick');
  if (!input || window._tpAiSplit?.step === 'busy') return;
  const text = input.value.trim();
  if (text.length < 5) return showToast('اول کارها را بنویس.', 'error');
  if (!(await _aiConsent()) || !input.isConnected || window._tpAiSplit?.step === 'busy') return;
  const mine = window._tpAiSplit = { step: 'busy', text };
  _updateQuickTodoPreview();
  let res = null;
  let body = null;
  try {
    res = await _apiFetch('/api/ai/todo-split', { method: 'POST', timeoutMs: 58000, body: JSON.stringify({ text }) });
    body = await res.json().catch(() => null);
  } catch (_) { /* پیام پایین */ }
  if (!input.isConnected || window._tpAiSplit !== mine) return; // فرم بسته یا متن عوض شده
  window._tpAiSplit = null;
  if (!res?.ok || !body) {
    showToast(_goalAiErrorText(body, res ? res.status : 503, 'هر کار را در یک خط بنویس'), 'error');
  } else if (input.value.trim() !== text) {
    showToast('متن در این فاصله عوض شد؛ دوباره بزن.', 'info');
  } else if (body.tasks.length < 2) {
    _todoAiKeepOne();
    return showToast('این یک کار است؛ همین را ذخیره کن.', 'info');
  } else {
    window._tpAiSplit = { step: 'found', text, lines: body.tasks.map(_todoAiLine), newNumbers: !!body.new_numbers };
  }
  _updateQuickTodoPreview();
}

function _todoAiApply() {
  const state = window._tpAiSplit;
  if (state?.step !== 'found') return;
  window._tpAiSplit = { step: 'done', text: state.text };
  _todoAiFill(state.lines.join('\n'), 'lines');
}

// یک خط در حالت «هر خط یک کار» همان یک کار می‌ماند؛ تا کار تازه‌ای به متن اضافه نشود دوباره پرسیده نمی‌شود.
function _todoAiKeepOne() {
  const text = document.getElementById('todo-quick')?.value || '';
  window._tpAiSplit = { step: 'one', count: _tpActionCount(text) };
  window._tpQuickListMode = 'lines';
  window._quickTodoExtras = {};
  _updateQuickTodoPreview();
}

function _todoAiUndo() {
  const state = window._tpAiSplit;
  if (state?.step !== 'done') return;
  window._tpAiSplit = null;
  _todoAiFill(state.text, '');
}

// ── عکس فاکتور ──
// عکس در همین دستگاه کوچک می‌شود، یک بار برای خواندن فرستاده می‌شود و ذخیره نمی‌شود.
// سرور حساب هر ردیف را کنترل می‌کند؛ اینجا فرم پر و مورد مشکوک علامت‌دار می‌شود.

const PHOTO_MAX_CHARS = 700000; // زیر سقف وب‌سرور و سبک برای اینترنت موبایل
const PHOTO_ISSUES = {
  price_scaled: 'مبلغ را به هزار تومان حساب کردیم؛ اگر درست است تأیید کن',
  name: 'نام کالا خوانده نشد',
  quantity: 'تعداد خوانده نشد',
  unit_price: 'قیمت خوانده نشد',
  price_not_said: 'قیمت گفته نشد؛ وارد کن',
  discount: 'تخفیف ردیف با مبلغ نمی‌خواند',
  price_from_total: 'قیمت واحد نوشته نشده بود؛ از تقسیم جمع ردیف به‌دست آمد',
  name_changed: 'نام کالا دقیقاً مثل گفته‌ات نیست',
  unsure: 'این ردیف در عکس خوب خوانا نبود',
  rounded: 'قیمت به تومان گرد شد',
  handwritten: 'دست‌نویس است؛ نام، تعداد و قیمت را با کاغذ مقایسه کن',
};

function openInvoiceVoice(button) {
  const panel = button.parentElement.querySelector('.invoice-voice-panel');
  panel.hidden = !panel.hidden;
  if (!panel.hidden) panel.querySelector('textarea').focus();
}

function _matchCustomerFuzzy(query, students) {
  const clean = value => String(value || '').toLowerCase()
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[آأإ]/g, 'ا')
    .replace(/[\u064b-\u065fـ]/g, '').replace(/[^\p{L}]+/gu, ' ').trim();
  const sound = value => value.replace(/[صث]/g, 'س').replace(/[ذضظ]/g, 'ز')
    .replace(/ط/g, 'ت').replace(/غ/g, 'ق').replace(/ح/g, 'ه');
  function distance(a, b) {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let diagonal = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const previous = row[j];
        row[j] = Math.min(previous + 1, row[j - 1] + 1, diagonal + Number(a[i - 1] !== b[j - 1]));
        diagonal = previous;
      }
    }
    return row[b.length];
  }

  const target = clean(query);
  if (!target) return { winner: null, suggestions: [] };
  const words = sound(target).split(' ');
  const ranked = [];
  for (const student of students) {
    if (!student || student.archived) continue;
    const name = clean(student.label || [student.name, student.lname].join(' '));
    if (!name) continue;
    let score = name === target ? 4 : name.includes(target) ? 3 : 0;
    if (!score) {
      const parts = sound(name).split(' ');
      let total = 0;
      let strong = true;
      for (const word of words) {
        let best = 0;
        for (const part of parts) {
          const length = Math.max(word.length, part.length);
          if (length < 4 && word !== part) continue;
          const edits = distance(word, part);
          const similarity = 1 - edits / length;
          const close = edits <= (length >= 7 ? 2 : 1) || similarity >= 0.75;
          const weight = close ? 0.8 + similarity * 0.2 : similarity;
          best = Math.max(best, weight);
        }
        if (best < 0.5) {
          total = 0;
          break;
        }
        if (best < 0.8) strong = false;
        total += best;
      }
      if (!total) continue;
      score = (strong ? 1 : 0) + total / words.length;
    }
    ranked.push({ student, score });
  }
  ranked.sort((a, b) => b.score - a.score);
  const first = ranked[0];
  const clear = first && first.score >= 1.8 && (!ranked[1] || first.score - ranked[1].score >= 0.1);
  return { winner: clear ? first.student : null, suggestions: ranked.map(item => item.student) };
}

async function applyInvoiceVoice(button) {
  const box = button.closest('#invoice-voice');
  const input = box.querySelector('textarea');
  const text = input.value.trim();
  const status = box.querySelector('[role="status"]');
  if (button.disabled) return;
  if (!text) { status.textContent = AI_ERRORS.text_required; return; }
  button.disabled = true;
  try {
    if (!await _aiConsent() || !box.isConnected) return;
    status.textContent = 'در حال آماده کردن… معمولاً چند ثانیه طول می‌کشد.';
    const currency = _invoicePhotoCurrency();
    const names = await _invoiceVoiceProductNames(text);
    if (!box.isConnected) return;
    const payload = names.length ? { text, currency, products: names } : { text, currency };
    const response = await _apiFetch('/api/ai/invoice-voice', { method: 'POST', timeoutMs: 58000, body: JSON.stringify(payload) })
      .catch(() => { throw new Error('ارتباط با سرور برقرار نشد. متنت سر جایش است؛ دوباره امتحان کن.'); });
    const body = await response.json().catch(() => null);
    if (!box.isConnected) return;
    if (!response.ok || !body?.invoice) throw new Error(_auth.isAdmin() ? _aiErrorText(body, response.status) : _goalAiErrorText(body, response.status, 'قلم‌ها را دستی وارد کن'));
    if (currency !== _invoicePhotoCurrency()) throw new Error('ارز فرم عوض شد؛ دوباره تلاش کن.');
    const invoice = body.invoice;
    const container = document.getElementById('invoice-lines');
    const blank = container.children.length === 1 && container.firstElementChild === box.blankRow &&
      !box.touchedRow && box.blankState === _invoiceVoiceRowState(box.blankRow);
    const count = Math.min(invoice.lines.length, 200 - container.children.length + Number(blank));
    const added = new Map();
    const updatedRows = new Map();
    const products = _invoicePhotoProducts(true);
    const activeTier = typeof _invoiceActivePriceTier === 'function' ? _invoiceActivePriceTier() : 'retail';
    const catalogPriceOf = p => (typeof _pkgTypeEffectivePrice === 'function' ? _pkgTypeEffectivePrice(p, activeTier) : _pkgTypePrice(p?.price));
    const _ivPhonetic = s => String(s || '')
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ')
      .replace(/(?:^|\s)(?:آقای|اقای|آقا|اقا|خانم|خانوم|دکتر|مهندس|استاد)(?=\s)/g, ' ')
      .replace(/[عآأإء]/g, 'ا').replace(/[صث]/g, 'س').replace(/[ذضظ]/g, 'ز')
      .replace(/ط/g, 'ت').replace(/غ/g, 'ق').replace(/ح/g, 'ه')
      .replace(/([^\s]{3,})ی(?=\s|$)/g, '$1ا')
      .replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
    const _ivDigits = s => (String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).match(/\d+/g) || []).join(' ');
    const _ivMatchProduct = rawName => {
      const pKey = _ivPhonetic(rawName);
      if (!pKey) return null;
      const pWords = pKey.split(' ').filter(Boolean);
      const rawDigits = _ivDigits(rawName);
      const allPts = (typeof _db !== 'undefined' && Array.isArray(_db?.package_types) ? _db.package_types : []);
      const hits = allPts.filter(pt => {
        if (!pt || !pt.label) return false;
        if (rawDigits && _ivDigits(pt.label) !== rawDigits) return false;
        const own = _ivPhonetic(pt.label);
        if (!own) return false;
        if (own === pKey) return true;
        const ownW = own.split(' ').filter(Boolean);
        return pWords.length > 0 && pWords.every(w => ownW.some(ow => ow.startsWith(w)));
      });
      return hits.length === 1 ? hits[0] : null;
    };
    const _ivFindReusableRow = (product, lineName) => {
      const rows = [...container.children].filter(r => !added.has(r) && !updatedRows.has(r));
      if (!rows.length) return null;
      const targetKey = _ivPhonetic(product ? product.label : lineName);
      const targetId = product?.id != null ? String(product.id) : '';
      // ۱) اگر ردیفی دقیقاً همین کالا را دارد و هنوز قیمتش ۰/خالی است (یا تنها ردیف فاکتور است)، همان را کامل کن
      const sameProd = rows.find(r => {
        const typeIn = r.querySelector?.('[data-invoice-line="type_id"]');
        const priceIn = r.querySelector?.('[data-invoice-line="unit_price"]');
        if (!typeIn || typeIn === priceIn) return false;
        const rId = String(typeIn.dataset?.selected || '').trim();
        const rName = String(typeIn.value || '').trim();
        const rPrice = typeof _invoiceInteger === 'function' ? _invoiceInteger(priceIn?.value) : Number(priceIn?.value || 0);
        const matchesProd = (targetId && rId === targetId) || (targetKey && rName && _ivPhonetic(rName) === targetKey);
        return matchesProd && (!rPrice || container.children.length === 1);
      });
      if (sameProd) return sameProd;
      // ۲) اگر فقط یک ردیف خالی بدون نام کالا و بدون قیمت داریم، اول همان را پر کن
      if (rows.length === 1 && container.children.length === 1) {
        const r = rows[0];
        const typeIn = r.querySelector?.('[data-invoice-line="type_id"]');
        const priceIn = r.querySelector?.('[data-invoice-line="unit_price"]');
        if (typeIn && typeIn !== priceIn) {
          const rId = String(typeIn.dataset?.selected || '').trim();
          const rName = String(typeIn.value || '').trim();
          const rPrice = typeof _invoiceInteger === 'function' ? _invoiceInteger(priceIn?.value) : Number(priceIn?.value || 0);
          if (!rId && !rName && !rPrice) return r;
        }
      }
      return null;
    };
    if (count && blank) box.blankRow.remove();
    let updatedCount = 0;
    let addedCount = 0;
    invoice.lines.slice(0, count).forEach(line => {
      const catalog = names.includes(line.catalog_name) ? products(line.catalog_name) : null;
      const product = catalog || products(line.name) || _ivMatchProduct(line.name);
      const catPrice = product ? catalogPriceOf(product) : 0;
      const priceFromCatalog = line.unit_price == null && line.priceMissing && product && currency === _mainCurrency() && catPrice > 0;
      const price = line.unit_price ?? (priceFromCatalog ? catPrice : null);
      const qty = line.quantity != null ? line.quantity : (line.qtyMissing ? 1 : '');
      const reuseRow = _ivFindReusableRow(product, line.name);
      let row;
      if (reuseRow) {
        const typeIn = reuseRow.querySelector('[data-invoice-line="type_id"]');
        const qtyIn = reuseRow.querySelector('[data-invoice-line="quantity"]');
        const priceIn = reuseRow.querySelector('[data-invoice-line="unit_price"]');
        const discIn = reuseRow.querySelector('[data-invoice-line="discount"]');
        updatedRows.set(reuseRow, {
          snapshot: _invoiceVoiceRowState(reuseRow),
          typeVal: typeIn?.value ?? '', typeSel: typeIn?.dataset?.selected ?? '',
          qtyVal: qtyIn?.value ?? '', priceVal: priceIn?.value ?? '', discVal: discIn?.value ?? '',
          voice: reuseRow.dataset.invoiceVoice || '', photoPrice: reuseRow.dataset.photoPrice || '',
        });
        if (typeIn) {
          typeIn.value = product ? product.label : (line.name || typeIn.value);
          if (product?.id != null) typeIn.dataset.selected = String(product.id);
        }
        if (qtyIn && qty !== '') {
          qtyIn.value = String(qty);
          if (typeof formatInvoiceInput === 'function') formatInvoiceInput(qtyIn);
        }
        if (priceIn) {
          priceIn.value = price === null ? '' : String(Math.round(price));
          if (typeof formatInvoiceInput === 'function') formatInvoiceInput(priceIn);
        }
        if (discIn && Math.round(line.discount) > 0) {
          discIn.value = String(Math.round(line.discount));
          if (typeof formatInvoiceInput === 'function') formatInvoiceInput(discIn);
        }
        reuseRow.querySelector('.tp-voice-catalog-note')?.remove();
        row = reuseRow;
        updatedCount++;
      } else {
        addInvoiceLine({ type_id: product?.id, name: product ? product.label : line.name, quantity: qty,
          unit_price: price === null ? '' : Math.round(price), discount: Math.round(line.discount) });
        row = container.lastElementChild;
        addedCount++;
      }
      row.dataset.invoiceVoice = '1';
      if (price === null) row.querySelector('[data-invoice-line="unit_price"]').value = '';
      if (priceFromCatalog) {
        const isPartnerPrice = activeTier === 'partner' && _pkgTypePrice(product?.partner_price) > 0;
        const badge = document.createElement('div');
        badge.className = 'tp-voice-catalog-note';
        badge.textContent = isPartnerPrice ? '✓ قیمت همکاری از کاتالوگ پر شد' : '✓ قیمت از کاتالوگ پر شد';
        row.querySelector('[data-invoice-line="unit_price"]')?.parentElement?.appendChild(badge);
      }
      row.dataset.photoPrice = '1';
      const issues = line.issues.filter(issue =>
        (issue !== 'unit_price' || price === null) &&
        (issue !== 'quantity' || !line.qtyMissing) &&
        (issue !== 'catalog_guess' || catalog))
        .map(issue => issue === 'unit_price' && line.priceMissing ? 'price_not_said' : issue);
      if ((price !== null && !Number.isInteger(price)) || !Number.isInteger(line.discount)) issues.push('rounded');
      if (issues.length) _markInvoicePhotoLine(row, line, issues, 1);
      if (!product && line.name) _markInvoicePhotoProduct(row, line.name);
      row.addEventListener('input', () => { added.delete(row); updatedRows.delete(row); });
      row.addEventListener('change', () => { added.delete(row); updatedRows.delete(row); });
      if (!reuseRow) added.set(row, _invoiceVoiceRowState(row));
    });
    const customer = document.getElementById('invoice-customer');
    const curCustVal = String(customer?.value || '').trim();
    const isWalkInCust = !curCustVal || curCustVal === 'مشتری گذری' || curCustVal === 'Walk-in customer' || !customer.dataset.selected;
    let selectedCustomer;
    if (customer && isWalkInCust && invoice.customer) {
      const allCust = typeof _invoiceLookupRows === 'function' ? _invoiceLookupRows('customer') : [];
      const { winner, suggestions } = _matchCustomerFuzzy(invoice.customer, allCust);
      if (winner) {
        await selectInvoiceLookup(customer, winner.id);
        selectedCustomer = winner.label;
      } else {
        customer.value = invoice.customer;
        customer.dispatchEvent?.(new Event('input', { bubbles: true }));
        _openInvoiceLookup(customer, false, suggestions);
      }
    }
    const _ivParseDate = (rawStr, future = false) => {
      const clean = String(rawStr || '').replace(/‌/g, ' ').trim();
      if (!clean) return '';
      const offsets = { 'پریروز': -2, 'دیروز': -1, 'امروز': 0, 'فردا': 1, 'پس فردا': 2 };
      if (Object.hasOwn(offsets, clean)) return formatJalali(..._addDays(...todayJalali(), offsets[clean]));
      const daysMatch = clean.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).match(/(\d+)\s*روز(?:ه| دیگر| دیگه| بعد)?/);
      if (future && daysMatch) return formatJalali(..._addDays(...todayJalali(), Number(daysMatch[1])));
      const monthMatch = clean.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).match(/(?:یک|یه|1)\s*ماه(?:ه| دیگر| دیگه| بعد)?/);
      if (future && monthMatch) return formatJalali(..._addDays(...todayJalali(), 30));
      if (/^[0-9۰-۹]{4}[/.-][0-9۰-۹]{1,2}[/.-][0-9۰-۹]{1,2}$/.test(clean) && typeof parseJalali === 'function' && parseJalali(clean)) {
        const [year, month, day] = parseJalali(clean);
        if (month >= 1 && month <= 12 && day >= 1 && day <= jMonthLength(year, month)) return formatJalali(year, month, day);
      }
      if (typeof _visitWhen === 'function') {
        const vw = _visitWhen(clean, !future);
        if (vw?.date) return vw.date;
      }
      return '';
    };
    const date = document.getElementById('invoice-date');
    if (date && !box.dateChosen && !box.voiceDate && invoice.date) {
      const parsedDate = _ivParseDate(invoice.date, false);
      if (parsedDate) {
        writeCalendarDateField(date.id, parsedDate);
        box.voiceDate = true;
      }
    }
    const dueEl = document.getElementById('invoice-due') || document.getElementById('invoice-due-date');
    if (dueEl && invoice.due_date) {
      const parsedDue = _ivParseDate(invoice.due_date, true);
      if (parsedDue) writeCalendarDateField(dueEl.id, parsedDue);
    }
    const messages = [];
    if (selectedCustomer) messages.push(`مشتری: ${selectedCustomer}`);
    if (updatedCount && addedCount) messages.push(`${fa(updatedCount)} ردیف کامل و ${fa(addedCount)} قلم اضافه شد.`);
    else if (updatedCount) messages.push(`${fa(updatedCount)} ردیف کامل شد.`);
    else messages.push(count ? fa(count) + ' قلم اضافه شد.' : 'قلمی اضافه نشد.');
    if (count < invoice.lines.length || invoice.issues.includes('too_many_lines')) messages.push('ظرفیت قلم‌ها پر شد.');
    const discount = document.getElementById('invoice-discount');
    if (invoice.discount !== null) {
      if (_invoiceInteger(discount.value)) messages.push('تخفیف فعلی فاکتور حفظ شد.');
      else discount.value = fmt(Math.round(invoice.discount));
    }
    if (invoice.issues.includes('price_scaled')) messages.push('تخفیف گفته‌شده به هزار تومان تبدیل شد؛ بررسی کن.');
    if (invoice.issues.includes('discount')) messages.push('تخفیف گفته‌شده قابل خواندن نبود.');
    const addedTotal = invoice.lines.slice(0, count).reduce((sum, l) => {
      const cat = names.includes(l.catalog_name) ? products(l.catalog_name) : null;
      const prod = cat || products(l.name) || _ivMatchProduct(l.name);
      const up = l.unit_price ?? (l.priceMissing && prod && currency === _mainCurrency() ? catalogPriceOf(prod) : 0);
      return sum + Math.max(0, Math.round((Number(up) || 0) * (Number(l.quantity) || 1) - (Number(l.discount) || 0)));
    }, 0);
    const initPayEl = document.getElementById('invoice-initial') || document.getElementById('invoice-initial-payment');
    if (initPayEl && invoice.initial_payment != null) {
      const netEst = Math.max(0, addedTotal - (Number(invoice.discount) || 0));
      const payAmt = invoice.initial_payment === 'all'
        ? netEst
        : (invoice.initial_payment === 'half' ? Math.round(netEst / 2) : Math.round(Number(invoice.initial_payment) || 0));
      if (payAmt > 0) {
        initPayEl.value = fmt(payAmt);
        initPayEl.dispatchEvent?.(new Event('input', { bubbles: true }));
        if (invoice.initial_payment === 'all') messages.push('تسویه کامل لحاظ شد.');
        else if (invoice.initial_payment === 'half') messages.push(`نصف مبلغ (${fmt(payAmt)} ${currency}) پر شد.`);
        else messages.push(`دریافت اولیه ${fmt(payAmt)} ${currency} پر شد.`);
      }
    }
    if (invoice.payment_mode === 'cheque' && typeof selectInvoiceMethodChip === 'function') {
      selectInvoiceMethodChip('چک');
      messages.push('روش دریافت روی «چک» گذاشته شد.');
    }
    if (addedTotal > 0 && typeof _numToPersianWords === 'function') {
      const words = _numToPersianWords(addedTotal);
      if (words) messages.push(`جمع تقریبی: ${words} ${currency}`);
    }
    if (input.value.trim() === text) input.value = '';
    status.textContent = messages.join(' ');
    const undo = box.querySelector('.invoice-voice-undo');
    undo.hidden = !count;
    undo.onclick = () => {
      for (const [row, snapshot] of added) {
        if (row.parentElement === container && snapshot === _invoiceVoiceRowState(row)) row.remove();
      }
      for (const [row, prev] of updatedRows) {
        if (row.parentElement !== container) continue;
        const typeIn = row.querySelector('[data-invoice-line="type_id"]');
        const qtyIn = row.querySelector('[data-invoice-line="quantity"]');
        const priceIn = row.querySelector('[data-invoice-line="unit_price"]');
        const discIn = row.querySelector('[data-invoice-line="discount"]');
        if (typeIn) { typeIn.value = prev.typeVal; typeIn.dataset.selected = prev.typeSel; }
        if (qtyIn) qtyIn.value = prev.qtyVal;
        if (priceIn) priceIn.value = prev.priceVal;
        if (discIn) discIn.value = prev.discVal;
        row.querySelector('.tp-voice-catalog-note')?.remove();
        row.querySelector('.invoice-photo-note')?.remove();
        row.querySelector('.invoice-photo-product')?.remove();
        row.classList.remove('invoice-photo-check');
        if (prev.voice) row.dataset.invoiceVoice = prev.voice; else delete row.dataset.invoiceVoice;
        if (prev.photoPrice) row.dataset.photoPrice = prev.photoPrice; else delete row.dataset.photoPrice;
      }
      if (!container.children.length) {
        if (blank) container.append(box.blankRow);
        else addInvoiceLine();
      }
      undo.hidden = true;
      status.textContent = '';
      refreshInvoiceTotals();
      _renderInvoicePhotoPanel();
      _refreshInvoiceVoiceProducts();
    };
    refreshInvoiceTotals();
    _renderInvoicePhotoPanel();
    _refreshInvoiceVoiceProducts();
  } catch (error) {
    if (box.isConnected) status.textContent = error.message || 'ارتباط قطع شد. دوباره تلاش کن.';
  } finally { button.disabled = false; }
}

// مثل پنل عکس، کالاهای تازه یکجا به فهرست اضافه می‌شوند.
function _refreshInvoiceVoiceProducts() {
  const button = document.querySelector('#invoice-voice .invoice-voice-products');
  if (button) button.hidden = !!_teamAccessSession() || !document.querySelector('#invoice-lines [data-invoice-voice] .invoice-photo-product');
}

// ── بگو تا پر شود در فرم «ثبت فروش جدید» ──
function openSaleVoice(button) {
  const box = button?.closest?.('#np-ai-voice') || document.getElementById('np-ai-voice');
  const panel = box?.querySelector('.invoice-voice-panel');
  if (!panel) return;
  panel.hidden = !panel.hidden;
  if (!panel.hidden) panel.querySelector('textarea')?.focus();
}

async function applySaleVoice(button) {
  const box = button?.closest?.('#np-ai-voice') || document.getElementById('np-ai-voice');
  if (!box) return;
  const input = box.querySelector('textarea');
  const text = String(input?.value || '').trim();
  const status = box.querySelector('[role="status"]');
  if (button.disabled) return;
  if (!text) { if (status) status.textContent = AI_ERRORS.text_required; return; }
  button.disabled = true;
  try {
    if (!await _aiConsent() || !box.isConnected) return;
    if (status) status.textContent = 'در حال آماده کردن… معمولاً چند ثانیه طول می‌کشد.';
    const payCurEl = document.getElementById('np-pay-currency');
    const currency = typeof _moneyCurrency === 'function' ? _moneyCurrency(payCurEl?.value) : (payCurEl?.value || _mainCurrency());
    const allPts = (typeof _packageTypesList === 'function' ? _packageTypesList() : (_db?.package_types || [])).filter(p => p && p.label);
    const names = [...new Set(allPts.map(p => String(p.label).trim()).filter(Boolean))].slice(0, 400);
    const payload = names.length ? { text, currency, products: names } : { text, currency };
    const response = await _apiFetch('/api/ai/invoice-voice', { method: 'POST', timeoutMs: 58000, body: JSON.stringify(payload) })
      .catch(() => { throw new Error('ارتباط با سرور برقرار نشد. متنت سر جایش است؛ دوباره امتحان کن.'); });
    const body = await response.json().catch(() => null);
    if (!box.isConnected) return;
    if (!response.ok || !body?.invoice) throw new Error(_auth.isAdmin() ? _aiErrorText(body, response.status) : _goalAiErrorText(body, response.status, 'قلم‌ها را دستی وارد کن'));
    const invoice = body.invoice;
    const _svPhonetic = s => String(s || '')
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ')
      .replace(/(?:^|\s)(?:آقای|اقای|آقا|اقا|خانم|خانوم|دکتر|مهندس|استاد)(?=\s)/g, ' ')
      .replace(/[عآأإء]/g, 'ا').replace(/[صث]/g, 'س').replace(/[ذضظ]/g, 'ز')
      .replace(/ط/g, 'ت').replace(/غ/g, 'ق').replace(/ح/g, 'ه')
      .replace(/([^\s]{3,})ی(?=\s|$)/g, '$1ا')
      .replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
    const _svDigits = s => (String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).match(/\d+/g) || []).join(' ');
    const _svParseDate = (rawStr, future = false) => {
      const clean = String(rawStr || '').replace(/‌/g, ' ').trim();
      if (!clean) return '';
      const offsets = { 'پریروز': -2, 'دیروز': -1, 'امروز': 0, 'فردا': 1, 'پس فردا': 2 };
      if (Object.hasOwn(offsets, clean)) return formatJalali(..._addDays(...todayJalali(), offsets[clean]));
      const daysMatch = clean.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).match(/(\d+)\s*روز(?:ه| دیگر| دیگه| بعد)?/);
      if (future && daysMatch) return formatJalali(..._addDays(...todayJalali(), Number(daysMatch[1])));
      const monthMatch = clean.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).match(/(?:یک|یه|1)\s*ماه(?:ه| دیگر| دیگه| بعد)?/);
      if (future && monthMatch) return formatJalali(..._addDays(...todayJalali(), 30));
      if (/^[0-9۰-۹]{4}[/.-][0-9۰-۹]{1,2}[/.-][0-9۰-۹]{1,2}$/.test(clean) && typeof parseJalali === 'function' && parseJalali(clean)) {
        const [year, month, day] = parseJalali(clean);
        if (month >= 1 && month <= 12 && day >= 1 && day <= jMonthLength(year, month)) return formatJalali(year, month, day);
      }
      if (typeof _visitWhen === 'function') {
        const vw = _visitWhen(clean, !future);
        if (vw?.date) return vw.date;
      }
      return '';
    };

    const summary = [];

    // ۱) مشتری
    const stuSearch = document.getElementById('np-student-search');
    const stuIdEl = document.getElementById('np-student-id');
    if (stuSearch && stuIdEl && invoice.customer) {
      const custNorm = _svPhonetic(invoice.customer);
      if (/گذر/.test(custNorm)) {
        if (typeof _npSelectWalkInStudent === 'function') await _npSelectWalkInStudent();
        summary.push('مشتری: گذری');
      } else {
        const { winner, suggestions } = _matchCustomerFuzzy(invoice.customer, _npFilterStudents('', true));
        if (winner && typeof _npSelectStudent === 'function') {
          _npSelectStudent(winner.id);
          summary.push(`مشتری: ${winner.name || ''} ${winner.lname || ''}`.trim());
        } else {
          stuSearch.value = invoice.customer;
          if (typeof _npOnStudentSearchInput === 'function') _npOnStudentSearchInput(invoice.customer, suggestions);
          summary.push(`مشتری «${invoice.customer}» را از فهرست انتخاب کن`);
        }
      }
    }

    // ۲) کالاها و خدمات
    // از خود فهرست کالا، نه ردیف‌های روی صفحه؛ در فهرست بزرگ همه ردیف‌ها ساخته نمی‌شوند.
    const svcRows = _packageTypesList().map(pt => ({ id: pt.id, dataset: { label: pt.label || '' } }));
    const matchRow = line => {
      const candidates = [line.catalog_name, line.name].filter(Boolean);
      for (const cand of candidates) {
        const key = _svPhonetic(cand);
        const digs = _svDigits(cand);
        if (!key) continue;
        const exact = svcRows.filter(r => _svPhonetic(r.dataset.label) === key);
        if (exact.length === 1) return exact[0];
        const pWords = key.split(' ').filter(Boolean);
        const fuzzy = svcRows.filter(r => {
          if (digs && _svDigits(r.dataset.label) !== digs) return false;
          const own = _svPhonetic(r.dataset.label);
          if (!own) return false;
          const ownW = own.split(' ').filter(Boolean);
          return pWords.length > 0 && pWords.every(w => ownW.some(ow => ow.startsWith(w)));
        });
        if (fuzzy.length === 1) return fuzzy[0];
      }
      return null;
    };
    let matchedItems = 0;
    let estTotal = 0;
    const unmatched = [];
    for (const line of invoice.lines) {
      const hit = matchRow(line);
      const row = hit ? _npRow(hit.id) : null;
      const qty = line.quantity != null ? line.quantity : 1;
      if (row) {
        const cb = row.querySelector('.np-svc-cb');
        const qtyIn = row.querySelector('.np-svc-qty');
        const amtIn = row.querySelector('.np-svc-amount');
        if (cb && !cb.checked) {
          cb.checked = true;
          if (typeof onNewPurchaseServiceToggle === 'function') onNewPurchaseServiceToggle(cb);
        }
        if (qtyIn) qtyIn.value = String(qty);
        if (amtIn && line.unit_price != null) {
          amtIn.value = fmt(Math.round(line.unit_price));
        }
        const unitPriceVal = line.unit_price != null
          ? Math.round(line.unit_price)
          : (typeof parseMoney === 'function' ? parseMoney(amtIn?.value) : Number(String(amtIn?.value || '').replace(/[^\d.]/g, '')) || 0);
        estTotal += Math.max(0, Math.round(unitPriceVal * Number(qty || 1)));
        if (typeof onNewPurchaseServiceField === 'function' && (qtyIn || amtIn)) onNewPurchaseServiceField(qtyIn || amtIn);
        matchedItems++;
      } else if (line.name) {
        unmatched.push(line);
      }
    }
    if (unmatched.length === 1) {
      const u = unmatched[0];
      const toggle = document.getElementById('np-new-toggle');
      if (toggle && !toggle.checked) {
        toggle.checked = true;
        if (typeof toggleNewPurchaseNewService === 'function') toggleNewPurchaseNewService();
      }
      const lblEl = document.getElementById('np-new-service-label');
      const qtyEl = document.getElementById('np-new-service-qty');
      const amtEl = document.getElementById('np-new-service-amount');
      if (lblEl) lblEl.value = u.name;
      if (qtyEl) qtyEl.value = String(u.quantity != null ? u.quantity : 1);
      if (amtEl && u.unit_price != null) {
        amtEl.value = fmt(Math.round(u.unit_price));
        estTotal += Math.max(0, Math.round(u.unit_price * Number(u.quantity || 1)));
      }
      matchedItems++;
    } else if (unmatched.length > 1) {
      summary.push(`در کاتالوگ پیدا نشد: ${unmatched.map(u => u.name).join('، ')}`);
    }
    if (matchedItems) summary.unshift(`✓ ${fa(matchedItems)} قلم پر شد`);

    // ۳) تاریخ و سررسید
    if (invoice.date) {
      const d = _svParseDate(invoice.date, false);
      if (d) writeCalendarDateField('np-date', d);
    }
    if (invoice.due_date) {
      const dd = _svParseDate(invoice.due_date, true);
      if (dd) { writeCalendarDateField('np-payment-due', dd); summary.push(`سررسید: ${dd}`); }
    }

    // ۴) پرداخت الآن
    const curPayEl = document.getElementById('np-current');
    if (curPayEl && invoice.initial_payment != null) {
      if (invoice.initial_payment === 'all') {
        if (typeof _npFillFullPayment === 'function') _npFillFullPayment(true);
        else if (estTotal > 0) { curPayEl.value = fmt(estTotal); if (typeof _onNewPurchasePaidInput === 'function') _onNewPurchasePaidInput(); }
        summary.push('پرداخت الآن: تسویه کامل');
      } else if (invoice.initial_payment === 'half' && estTotal > 0) {
        const half = Math.round(estTotal / 2);
        curPayEl.value = fmt(half);
        if (typeof _onNewPurchasePaidInput === 'function') _onNewPurchasePaidInput();
        summary.push(`پرداخت الآن: ${fmt(half)} ${currency}`);
      } else if (Number(invoice.initial_payment) > 0) {
        const amt = Math.round(Number(invoice.initial_payment));
        curPayEl.value = fmt(amt);
        if (typeof _onNewPurchasePaidInput === 'function') _onNewPurchasePaidInput();
        summary.push(`پرداخت الآن: ${fmt(amt)} ${currency}`);
      }
    }

    // ۵) پیشنهاد اقدام بعدی (چک یا فاکتور — بدون ثبت خودکار)
    const modal = box.closest('.modal');
    modal?.querySelectorAll('.tp-voice-cta-highlight').forEach(el => el.classList.remove('tp-voice-cta-highlight'));
    if (invoice.payment_mode === 'cheque') {
      const chBtn = modal?.querySelector('.np-cheque-btn');
      if (chBtn) chBtn.classList.add('tp-voice-cta-highlight');
      summary.push('پیشنهاد: «ثبت فروش + چک» را بزن');
    }
    if (invoice.issue_invoice) {
      const invBtn = modal?.querySelector('.np-invoice-btn');
      if (invBtn) invBtn.classList.add('tp-voice-cta-highlight');
      summary.push('پیشنهاد: «صدور فاکتور» را بزن');
    }

    if (typeof updateNewPurchaseSummary === 'function') updateNewPurchaseSummary();
    if (input && input.value.trim() === text) input.value = '';
    if (status) status.textContent = summary.length ? summary.join(' · ') : 'اطلاعاتی برای پر کردن پیدا نشد.';
    if (summary.length) {
      const panel = box.querySelector('.invoice-voice-panel');
      if (panel) {
        if (status && panel.contains(status)) panel.before(status);
        panel.hidden = true;
      }
    }
  } catch (error) {
    if (box.isConnected && status) status.textContent = error.message || 'ارتباط قطع شد. دوباره تلاش کن.';
  } finally { button.disabled = false; }
}

// ── ثبت صوتی سریع هزینه ──
async function applyExpenseVoice(button) {
  const box = document.getElementById('expense-quick');
  const status = document.getElementById('expense-voice-status');
  const text = String(box?.value || '').trim();
  if (!button || button.disabled) return;
  if (!text) {
    if (status) status.textContent = 'اول توضیح هزینه را بگو یا بنویس (مثلاً: پانصد تومن پیک موتوری دیروز از کارت بانکی).';
    return;
  }
  button.disabled = true;
  try {
    if (!await _aiConsent()) return;
    if (status) status.textContent = 'در حال تشخیص مبلغ، دسته و حساب…';
    const currency = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
    const categories = typeof EXPENSE_CATEGORIES !== 'undefined' && Array.isArray(EXPENSE_CATEGORIES) ? EXPENSE_CATEGORIES : [];
    const accounts = (_db?.financial_accounts || []).map(a => a?.name).filter(Boolean);
    const res = await _apiFetch('/api/ai/expense-voice', {
      method: 'POST',
      timeoutMs: 58000,
      body: JSON.stringify({ text, currency, categories, accounts }),
    }).catch(() => { throw new Error('ارتباط با سرور برقرار نشد.'); });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.expense) {
      throw new Error(_auth.isAdmin() ? _aiErrorText(body, res.status) : 'تشخیص صوتی هزینه الان انجام نشد؛ دستی وارد کن.');
    }
    const exp = body.expense;
    const amtEl = document.getElementById('expense-amount');
    if (amtEl && exp.amount > 0) {
      amtEl.value = fmt(exp.amount);
      amtEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const dateEl = document.getElementById('expense-date');
    if (dateEl && exp.date) {
      const offsets = { 'پریروز': -2, 'دیروز': -1, 'امروز': 0, 'فردا': 1 };
      const off = offsets[exp.date.replace(/‌/g, ' ')];
      const val = Number.isInteger(off) ? _formatJalali(..._addDays(...todayJalali(), off)) : exp.date.trim();
      if (/^[0-9۰-۹]{4}[/.-][0-9۰-۹]{1,2}[/.-][0-9۰-۹]{1,2}$/.test(val)) {
        dateEl.value = val;
        dateEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    const catEl = document.getElementById('expense-category');
    if (catEl && exp.category) {
      catEl.value = exp.category;
      catEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const metEl = document.getElementById('expense-method');
    if (metEl && exp.payment_method) metEl.value = exp.payment_method;
    const accEl = document.getElementById('expense-account');
    if (accEl && exp.account) {
      const match = (_db?.financial_accounts || []).find(a => a?.name === exp.account);
      if (match) {
        accEl.value = String(match.id);
        accEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    if (amtEl && exp.amount > 0) amtEl.dispatchEvent(new Event('input', { bubbles: true }));
    const descEl = document.getElementById('expense-description');
    if (descEl && exp.description) descEl.value = exp.description;
    if (box) { box.value = ''; if (typeof _updateQuickExpensePreview === 'function') _updateQuickExpensePreview(); }
    const words = exp.amount > 0 && typeof _numToPersianWords === 'function' ? _numToPersianWords(exp.amount) : '';
    const notes = ['✓ فرم هزینه پر شد.'];
    if (words) notes.push(`مبلغ: ${words} ${currency}`);
    if (exp.issues?.includes('price_scaled')) notes.push('(مبلغ محاوره‌ای به هزار تومان تبدیل شد؛ بررسی کن)');
    if (status) status.textContent = notes.join(' · ');
  } catch (err) {
    if (status) status.textContent = err?.message || 'خطا در تحلیل هزینه.';
  } finally {
    button.disabled = false;
  }
}

// ── ثبت صوتی سریع خرید از تأمین‌کننده ──
async function applySupplierPurchaseVoice(button) {
  const input = document.getElementById('sp-voice-text');
  const status = document.getElementById('sp-voice-status');
  const text = String(input?.value || '').trim();
  if (!button || button.disabled) return;
  if (!text) {
    if (status) status.textContent = 'اول اقلام خرید را بگو یا بنویس (مثلاً: ۵ کارتن قهوه هر کدام ۸۰۰ هزار تومان).';
    return;
  }
  button.disabled = true;
  try {
    if (!await _aiConsent()) return;
    if (status) status.textContent = 'در حال استخراج اقلام خرید…';
    const currency = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
    const names = (typeof PKG_TYPES !== 'undefined' && Array.isArray(PKG_TYPES) ? PKG_TYPES : (_db?.package_types || []))
      .map(pt => pt?.label).filter(Boolean).slice(0, 400);
    const res = await _apiFetch('/api/ai/invoice-voice', {
      method: 'POST',
      timeoutMs: 58000,
      body: JSON.stringify(names.length ? { text, currency, products: names } : { text, currency }),
    }).catch(() => { throw new Error('ارتباط با سرور برقرار نشد.'); });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.invoice) {
      throw new Error(_auth.isAdmin() ? _aiErrorText(body, res.status) : 'تشخیص صوتی خرید الان ممکن نشد؛ دستی وارد کن.');
    }
    const inv = body.invoice;
    const box = document.getElementById('sp-items');
    if (box && Array.isArray(inv.lines) && inv.lines.length) {
      const existingRows = [...box.querySelectorAll('.sp-item-row')];
      if (existingRows.length === 1) {
        const firstName = existingRows[0].querySelector('[data-invoice-lookup]')?.value?.trim();
        const firstPrice = existingRows[0].querySelector('.sp-item-price')?.value?.trim();
        if (!firstName && !firstPrice) existingRows[0].remove();
      }
      const catalogList = _db?.package_types || [];
      const findCatalog = (label) => {
        if (!label) return null;
        const k = typeof _serviceMergeKey === 'function' ? _serviceMergeKey(label) : String(label).trim().toLowerCase();
        return catalogList.find(pt => (typeof _serviceMergeKey === 'function' ? _serviceMergeKey(pt.label) : String(pt.label || '').trim().toLowerCase()) === k) || null;
      };
      inv.lines.forEach(line => {
        const pt = findCatalog(line.catalog_name) || findCatalog(line.name);
        const idx = box.querySelectorAll('.sp-item-row').length;
        const itemObj = {
          ...(pt ? { type_id: pt.id, name: pt.label, unit: pt.unit || '' } : { name: line.name || '' }),
          qty: Number(line.quantity) > 0 ? Number(line.quantity) : 1,
          unit_price: line.unit_price != null ? Math.round(Number(line.unit_price)) : '',
        };
        if (typeof _supplierPurchaseItemRowHtml === 'function') {
          box.insertAdjacentHTML('beforeend', _supplierPurchaseItemRowHtml(itemObj, idx));
        }
      });
      if (typeof _refreshSupplierPurchaseItems === 'function') _refreshSupplierPurchaseItems();
      if (typeof _recalcSupplierPurchaseTotal === 'function') _recalcSupplierPurchaseTotal();
    }
    if (inv.date) {
      const offsets = { 'پریروز': -2, 'دیروز': -1, 'امروز': 0, 'فردا': 1 };
      const off = offsets[inv.date.replace(/‌/g, ' ')];
      const val = Number.isInteger(off) ? _formatJalali(..._addDays(...todayJalali(), off)) : inv.date.trim();
      if (/^[0-9۰-۹]{4}[/.-][0-9۰-۹]{1,2}[/.-][0-9۰-۹]{1,2}$/.test(val) && typeof writeCalendarDateField === 'function') {
        writeCalendarDateField('sp-date', val);
      }
    }
    if (input) input.value = '';
    const totalVal = Number(document.getElementById('sp-total')?.value || 0);
    const words = totalVal > 0 && typeof _numToPersianWords === 'function' ? _numToPersianWords(totalVal) : '';
    const msg = [`✓ ${fa(inv.lines?.length || 0)} قلم خرید اضافه شد.`];
    if (words) msg.push(`جمع کل: ${words} ${currency}`);
    if (status) status.textContent = msg.join(' · ');
  } catch (err) {
    if (status) status.textContent = err?.message || 'خطا در تحلیل خرید صوتی.';
  } finally {
    button.disabled = false;
  }
}

// ── پنجره راهنمای ۱ دقیقه‌ای راه‌اندازی واژگان صوتی برای هر کاربر ──
async function _openVoiceGuideAccounts() {
  try {
    if (typeof _tpEnsureExtra === 'function') await _tpEnsureExtra();
    if (typeof _ensureBusinessPartLoaded === 'function') await _ensureBusinessPartLoaded('financial_accounts');
    if (typeof window.openFinancialAccounts === 'function') {
      window.openFinancialAccounts();
      return;
    }
    showToast('بخش حساب‌های مالی در دسترس نیست', 'error');
  } catch (e) {
    showToast('باز کردن مدیریت حساب‌ها ممکن نشد', 'error');
  }
}

async function openVoiceSetupGuideModal(context = 'catalog') {
  try {
    if (typeof _ensureBusinessPartLoaded === 'function') await _ensureBusinessPartLoaded('financial_accounts');
  } catch (e) { /* offline */ }
  const r = typeof _voiceReadinessSummary === 'function' ? _voiceReadinessSummary() : { itemsCount: 0, pricedCount: 0, accountsCount: 0, glossaryCount: 0, catalogOk: false, financeOk: false, glossaryOk: false, score: 0 };
  const pct = Math.round((r.score / 3) * 100);
  const currentGlossary = String(META?.voiceGlossary || '').trim();
  const sampleItems = (typeof PKG_TYPES !== 'undefined' && Array.isArray(PKG_TYPES) ? PKG_TYPES : (_db?.package_types || []))
    .slice(0, 6).map(pt => pt?.label).filter(Boolean);
  openModal('🎯 راهنمای ۱ دقیقه‌ای ثبت صوتی دقیق', `
    <p class="service-price-hint" style="margin-block-end:10px">
      برای اینکه تیم‌پالس هنگام <strong>فاکتور فروش، خرید از تأمین‌کننده و ثبت هزینه</strong> اسم کالاها، دسته‌ها و مبلغ‌ها را دقیق بشناسد، این ۳ مورد ساده را برای کسب‌وکارت آماده کن:
    </p>
    <div class="vg-progress">
      <div class="vg-progress-head"><span>آمادگی ثبت صوتی کسب‌وکار شما</span><strong>${fa(pct)}٪</strong></div>
      <div class="vg-progress-track"><div class="vg-progress-fill" style="inline-size:${pct}%"></div></div>
    </div>

    <div class="vg-step ${r.catalogOk ? 'is-done' : ''}">
      <div class="vg-step-head">
        <span class="vg-step-badge">${r.catalogOk ? '✓' : '۱'}</span>
        <div>
          <strong>کالاها، خدمات و قیمت پایه</strong>
          <small>${r.itemsCount ? `${fa(r.itemsCount)} مورد ثبت شده (${fa(r.pricedCount)} مورد دارای قیمت پایه)` : 'هنوز کالا یا خدمتی ثبت نشده'}</small>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();_tpSuppliersTab('catalog')">رفتن به کاتالوگ</button>
      </div>
    </div>

    <div class="vg-step ${r.financeOk ? 'is-done' : ''}">
      <div class="vg-step-head">
        <span class="vg-step-badge">${r.financeOk ? '✓' : '۲'}</span>
        <div>
          <strong>حساب‌های مالی و دسته‌های هزینه</strong>
          <small>${r.accountsCount ? `${fa(r.accountsCount)} حساب مالی ثبت شده (مثل بانک/صندوق)` : 'هنوز حساب بانکی یا صندوقی تعریف نشده'}</small>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" onclick="_openVoiceGuideAccounts()">مدیریت حساب‌ها</button>
      </div>
    </div>

    <div class="vg-step ${r.glossaryOk ? 'is-done' : ''}">
      <div class="vg-step-head">
        <span class="vg-step-badge">${r.glossaryOk ? '✓' : '۳'}</span>
        <div>
          <strong>واژگان و اصطلاحات خاص کسب‌وکار من</strong>
          <small>کلماتی که زیاد در ویس می‌گویی (نام برندها، اصطلاحات تخصصی، نام تأمین‌کننده‌ها) — بدون شماره تلفن یا اطلاعات خصوصی مشتری.</small>
        </div>
      </div>
      <div class="tp-voice-field"><textarea class="form-textarea" id="vg-glossary-input" rows="3" maxlength="400" placeholder="با ویرگول جدا کن — مثلاً: کوچینگ، هاست ابری، نوین‌هاب، پیک موتوری، اسنپ، کارتن قهوه">${escapeHtml(currentGlossary)}</textarea></div>
      ${sampleItems.length ? `<div class="vg-sample-hint">کالاهای فعلی شما خودکار ارسال می‌شوند (${escapeHtml(sampleItems.join('، '))}${r.itemsCount > 6 ? '…' : ''}) — اینجا فقط کلمات خاصِ اضافی را بنویس.</div>` : ''}
    </div>
  `, [
    { label: 'ذخیره راهنمای واژگان ✓', cls: 'btn-primary', action: `saveVoiceGlossaryFromGuide('${escapeHtml(context)}')` },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function saveVoiceGlossaryFromGuide(context) {
  const raw = String(document.getElementById('vg-glossary-input')?.value || '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
  if (typeof META === 'object' && META) {
    META.voiceGlossary = raw;
    if (_db && _db.meta) _db.meta.voiceGlossary = raw;
    if (typeof _save === 'function') _save();
  }
  closeModal();
  showToast('راهنمای واژگان صوتی ذخیره شد ✓', 'success');
  if (context === 'catalog' && currentPage === 'suppliers' && typeof renderSuppliers === 'function') {
    renderSuppliers(typeof currentSuppliersSearch === 'function' ? currentSuppliersSearch() : '');
  }
}

function _invoiceVoiceRowState(row) {
  return JSON.stringify([...row.querySelectorAll('input')].map(input => [input.value, input.dataset.selected])
    .concat(row.className));
}

let _invoicePhoto = null; // { url, invoice, unit }

function _choosePhotos(multiple, camera = false) {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = multiple;
    if (camera) input.setAttribute('capture', 'environment');
    input.addEventListener('change', () => resolve([...input.files]));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

async function _shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    for (const [side, quality] of [[2000, .85], [2000, .7], [1700, .7], [1400, .65]]) {
      const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length <= PHOTO_MAX_CHARS) return data;
    }
  } catch (_) {
    throw new Error(AI_ERRORS.invalid_image);
  } finally {
    URL.revokeObjectURL(url);
  }
  throw new Error(AI_ERRORS.image_too_large);
}

// کار را شروع می‌کند و تا آماده شدن نتیجه می‌پرسد. همیشه { ok, status, body } برمی‌گرداند.
async function _aiJob(path, data, alive) {
  const call = async (url, options) => {
    try {
      const res = await _apiFetch(url, options);
      return { ok: res.ok, status: res.status, body: await res.json().catch(() => null) };
    } catch (_) {
      return { ok: false, status: 503, body: null };
    }
  };
  const started = await call('/api/ai' + path, { method: 'POST', timeoutMs: 58000, body: JSON.stringify(data) });
  if (!started.ok || !started.body?.job) return { ...started, ok: false };
  const until = Date.now() + 170000;
  while (Date.now() < until && alive()) {
    await new Promise(resolve => setTimeout(resolve, 2000));
    const state = await call('/api/ai/jobs/' + encodeURIComponent(started.body.job), {});
    // قطعی کوتاه اینترنت کار سرور را خراب نمی‌کند؛ دوباره پرسیده می‌شود.
    if (state.status >= 500 || (state.ok && state.body?.running)) continue;
    return state;
  }
  return { ok: false, status: 408, body: { error: 'image_wait' } };
}

async function pickInvoiceTemplatePhoto(button) {
  if (button.disabled) return;
  const panel = button.closest('#invoice-template');
  const status = panel.querySelector('#invoice-template-photo-status');
  const t = _invoiceText;
  const alive = () => panel.isConnected;
  button.disabled = true;
  try {
    const [file] = await _choosePhotos(false);
    if (!file || !alive() || !await _aiConsent() || !alive()) return;
    status.textContent = t('در حال خواندن عکس…', 'Reading photo…');
    const image = await _shrinkPhoto(file);
    if (!alive()) return;
    const result = await _aiJob('/invoice-template', { image }, alive);
    if (!alive()) return;
    if (!result.ok) throw new Error(_aiErrorText(result.body, result.status));
    for (const field of panel.querySelectorAll('[data-template]')) {
      const key = field.dataset.template;
      if (!Object.hasOwn(result.body.template, key) || (key === 'title' && field.value.trim())) continue;
      if (field.type === 'checkbox') field.checked = result.body.template[key] === true;
      else field.value = result.body.template[key];
    }
    for (const key of ['name', 'footer']) {
      const field = document.getElementById('invoice-brand-' + key);
      if (field && !field.value.trim() && result.body[key]) field.value = result.body[key];
    }
    refreshInvoiceTemplate();
    status.textContent = t('نزدیک‌ترین شکل ساخته شد؛ کپی دقیق نیست.', 'The closest layout was created. It is an approximation.');
  } catch (error) {
    if (alive()) status.textContent = error.message || t('خواندن عکس انجام نشد.', 'Could not read the photo.');
  } finally { button.disabled = false; }
}

// همین مسیر عکس برای دو فرم است: فاکتور فروش (sale) و خرید از تأمین‌کننده (purchase)
function _invoicePhotoBox(kind) { return document.getElementById(kind === 'purchase' ? 'sp-photo' : 'invoice-photo'); }

async function pickInvoicePhoto(kind = 'sale') {
  const [file] = await _choosePhotos(false);
  const box = _invoicePhotoBox(kind);
  if (!file || !box) return;
  box.innerHTML = '<p role="status">در حال آماده کردن عکس…</p>';
  try {
    _invoicePhoto = { url: await _shrinkPhoto(file), invoice: null, unit: '', box, kind };
  } catch (error) {
    return _invoicePhotoStart(error.message, kind);
  }
  if (!box.isConnected) return;
  box.innerHTML = `<img src="${_invoicePhoto.url}" alt="عکس فاکتور">
    <p>عکس برای خواندن به سرویس هوش مصنوعی فرستاده می‌شود و در تیم‌پالس ذخیره نمی‌شود. اگر شماره کارت یا اطلاعات خصوصی دارد، اول عکس را ببُر.</p>
    <div class="invoice-photo-actions"><button type="button" class="btn btn-primary btn-sm" onclick="readInvoicePhoto()">خواندن عکس</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="pickInvoicePhoto('${kind}')">عکس دیگر</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="_invoicePhotoStart('','${kind}')">انصراف</button></div>`;
}

function _invoicePhotoStart(message = '', kind = 'sale') {
  const box = _invoicePhotoBox(kind);
  if (!box) return;
  _invoicePhoto = null;
  box.innerHTML = `${message ? `<p role="alert" style="color:var(--red)">${escapeHtml(message)}</p>` : ''}
    <button type="button" class="btn btn-ghost btn-sm" onclick="pickInvoicePhoto('${kind}')">📷 ${kind === 'purchase' ? 'ورود از عکس فاکتور' : 'ورود از عکس'}</button>`;
}

// فرم فاکتور و دستیار هوشمند هر دو همین متن را نشان می‌دهند.
function _invoicePhotoErrorText(body, status) {
  // مدیر سایت علت دقیق را می‌بیند تا مدل یا اعتبار را درست کند.
  if (_auth.isAdmin()) return status === 413 ? AI_ERRORS.image_too_large : _aiErrorText(body, status);
  const own = ['image_wait', 'too_many_jobs', 'job_not_found', 'invalid_image', 'image_too_large', 'not_an_invoice', 'no_invoice_lines', 'not_a_receipt', 'no_receipt_data', 'not_a_cheque', 'no_cheque_data', 'not_a_price_list', 'no_catalog_items', 'ai_bad_answer', 'ai_not_allowed', 'daily_limit', 'provider_timeout', 'too_many_ai_requests'];
  return own.includes(body?.error) ? AI_ERRORS[body.error]
    : status === 413 ? AI_ERRORS.image_too_large : 'عکس خوانده نشد. کمی بعد امتحان کن یا دستی وارد کن.';
}

async function readInvoicePhoto() {
  const photo = _invoicePhoto;
  const box = _invoicePhotoBox(photo?.kind);
  if (!box || !photo) return;
  if (!(await _aiConsent()) || !box.isConnected || _invoicePhoto !== photo) return;
  box.innerHTML = `<img src="${photo.url}" alt="عکس فاکتور"><p role="status">در حال خواندن عکس… برای فاکتور بلند یکی دو دقیقه طول می‌کشد. <span id="invoice-photo-time"></span></p>`;
  const started = Date.now();
  const clock = setInterval(() => {
    const time = document.getElementById('invoice-photo-time');
    if (time) time.textContent = fa(Math.round((Date.now() - started) / 1000)) + ' ثانیه';
  }, 1000);
  const { ok, status, body } = await _aiJob('/invoice-photo', { image: photo.url, ...(photo.kind === 'purchase' ? { mode: 'purchase' } : {}) }, () => box.isConnected && _invoicePhoto === photo);
  clearInterval(clock);
  if (!box.isConnected || _invoicePhoto !== photo) return;
  if (!ok || !body?.invoice) return _invoicePhotoStart(_invoicePhotoErrorText(body, status), photo.kind);
  photo.invoice = body.invoice;
  const purchase = photo.kind === 'purchase';
  if (photo.invoice.currency !== 'unknown') return (purchase ? _fillPurchaseFromPhoto : _fillInvoiceFromPhoto)(photo.invoice.currency);
  (purchase ? _renderPurchasePhotoPanel : _renderInvoicePhotoPanel)();
}

function _invoicePhotoCurrency() {
  return document.getElementById('invoice-currency')?.value || _mainCurrency();
}

// مبلغ فرم به تومان است؛ فاکتور ریالی تقسیم بر ده می‌شود. ارزهای دیگر تبدیل نمی‌شوند.
function _invoicePhotoDivisor(unit) {
  const cur = _invoicePhotoCurrency();
  return unit === 'rial' && cur === 'تومان' ? 10 : unit === 'toman' && cur === 'ریال' ? 0.1 : 1;
}

// ── خواندن عکس فیش واریزی در فرم «دریافت جدید» ──
function _savePhotoToDevice(file, namePrefix = 'receipt') {
  try {
    if (!file) return;
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${namePrefix}-${stamp}.${ext}`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
  } catch (_) {}
}

async function _showReceiptPhotoButton(prefix = 'gp') {
  const menu = document.getElementById(prefix + '-receipt-photo-menu');
  const btn = document.getElementById(prefix + '-receipt-photo-btn');
  const target = menu || btn;
  if (!target) return;
  try {
    const response = await _apiFetch('/api/ai/status');
    if (!response.ok || !target.isConnected) return;
    const status = await response.json();
    if (target.isConnected && status.image === true) {
      target.hidden = false;
      const overlay = target.closest('.modal-overlay');
      if (overlay && !overlay.dataset.receiptPasteBound) {
        overlay.dataset.receiptPasteBound = '1';
        overlay.addEventListener('paste', event => {
          if (!target.isConnected || target.hidden) return;
          const file = [...(event.clipboardData?.files || [])].find(f => !f.type || f.type.startsWith('image/'));
          if (!file) return;
          const text = event.clipboardData.getData('text/plain').trim();
          if (text && text !== file.name) return;
          event.preventDefault();
          void _readReceiptPhotoFileForModal(prefix, file, false);
        });
      }
    }
  } catch (_) {}
}

async function pickReceiptPhotoForModal(prefix = 'gp', camera = false) {
  document.getElementById(prefix + '-receipt-photo-menu')?.removeAttribute?.('open');
  const btn = document.getElementById(prefix + '-receipt-photo-btn');
  if (!btn || btn.dataset.busy === '1') return;
  try {
    const [file] = await _choosePhotos(false, !!camera);
    if (!file || !btn.isConnected) return;
    await _readReceiptPhotoFileForModal(prefix, file, !!camera);
  } catch (err) {
    showToast(err?.message || 'عکس فیش انتخاب نشد.', 'error');
  }
}

async function _readReceiptPhotoFileForModal(prefix, file, saveToDevice = false) {
  const btn = document.getElementById(prefix + '-receipt-photo-btn');
  if (!btn || btn.dataset.busy === '1') return;
  if (!(await _aiConsent()) || !btn.isConnected) return;
  if (saveToDevice) _savePhotoToDevice(file, 'receipt');
  const prevText = btn.textContent;
  btn.dataset.busy = '1';
  btn.textContent = '⏳ در حال خواندن فیش…';
  try {
    let image;
    try {
      image = await _shrinkPhoto(file);
    } catch (err) {
      showToast(err?.message || AI_ERRORS.invalid_image, 'error');
      return;
    }
    const { ok, status, body } = await _aiJob('/receipt-photo', { image, currency: _mainCurrency() }, () => btn.isConnected);
    if (!btn.isConnected) return;
    const receipt = body?.receipt;
    if (!ok || !receipt) {
      showToast(_invoicePhotoErrorText(body, status), 'error');
      return;
    }
    const amountEl = document.getElementById(prefix + '-amount');
    if (amountEl && receipt.amount > 0) {
      amountEl.value = fmt(receipt.amount);
      amountEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (receipt.date) {
      const dateEl = document.getElementById(prefix + '-date');
      if (dateEl) {
        dateEl.value = faDigits(receipt.date);
        dateEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    if (receipt.method && typeof selectReceiptMethodChip === 'function') {
      const methodKey = receipt.method === 'انتقال بانکی' ? 'کارت‌به‌کارت' : receipt.method;
      if (['کارت‌به‌کارت', 'کارت‌خوان', 'نقدی', 'سایر'].includes(methodKey)) selectReceiptMethodChip(prefix, methodKey);
    }
    const trackEl = document.getElementById(prefix + '-track');
    if (trackEl && receipt.tracking_code) {
      trackEl.value = faDigits(receipt.tracking_code);
      trackEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const noteEl = document.getElementById(prefix + '-note');
    const noteParts = [receipt.note, receipt.bank ? `بانک ${receipt.bank}` : ''].filter(Boolean);
    if (noteEl && noteParts.length && !noteEl.value.trim()) noteEl.value = noteParts.join(' · ');
    if (prefix === 'gp' && receipt.payer_name && !document.getElementById('gp-student')?.value && typeof _studentsForFinance === 'function') {
      const hits = _studentsForFinance().filter(c => typeof financeCustomerSearchMatch === 'function' && financeCustomerSearchMatch(c, receipt.payer_name));
      if (hits.length === 1 && typeof _gpSelectStudent === 'function') {
        _gpSelectStudent(hits[0].id);
      } else {
        const searchEl = document.getElementById('gp-student-search');
        if (searchEl) {
          searchEl.value = receipt.payer_name;
          if (typeof _gpRenderStudentResults === 'function') _gpRenderStudentResults(receipt.payer_name);
        }
      }
    }
    if (typeof _updateReceiptAmountPreview === 'function') _updateReceiptAmountPreview(prefix);
    const warn = receipt.amount_unit === 'unknown' ? ' (واحد ریال/تومان را بررسی کن)' : '';
    const savedNote = saveToDevice ? ' · عکس در دستگاه ذخیره شد' : '';
    showToast(`اطلاعات فیش در فرم پر شد${warn}${savedNote} — بررسی کن و ثبت بزن.`, 'info');
  } catch (err) {
    showToast(err?.message || 'عکس فیش خوانده نشد.', 'error');
  } finally {
    if (btn?.isConnected) { delete btn.dataset.busy; btn.textContent = prevText; }
  }
}

// عکسی که در دستیار هوشمند خوانده شده: فرم نو باز و با همان منطق ورود از عکس پر می‌شود. ثبت با کاربر است.
async function openInvoiceFromPhoto({ url, invoice, unit }) {
  // prefill خالی: فاکتور نیمه‌تمام قبلی روی دستگاه می‌ماند و با ردیف‌های این عکس قاطی نمی‌شود.
  await openInvoiceForm('', false, false, '', {});
  const box = document.getElementById('invoice-photo');
  if (!box) return false;
  box.hidden = false;
  _invoicePhoto = { url, invoice, unit: '', box };
  await _fillInvoiceFromPhoto(unit);
  _persistOpenInvDraft();
  return true;
}

// عکس فاکتور خرید که در دستیار هوشمند خوانده شده: فرم خرید باز و با همان منطق _fillPurchaseFromPhoto پر می‌شود.
async function openPurchaseFromPhoto({ url, invoice, unit }) {
  await _tpEnsureChunk('app-suppliers.js');
  await openSupplierPurchaseModal(null, null, { items: [{ name: '', qty: 1, unit_price: 0 }] });
  const box = document.getElementById('sp-photo');
  if (!box) return false;
  box.hidden = false;
  _invoicePhoto = { url, invoice, unit: '', box, kind: 'purchase' };
  await _fillPurchaseFromPhoto(unit);
  _persistOpenPurDraft();
  return true;
}

async function _fillInvoiceFromPhoto(unit) {
  const photo = _invoicePhoto;
  const container = document.getElementById('invoice-lines');
  if (!photo?.invoice || !container) return;
  const typed = !photo.unit && [...container.querySelectorAll('[data-invoice-line="type_id"]')].some(input => input.value.trim());
  if (typed && !await tpConfirm('ردیف‌های فعلی فاکتور با ردیف‌های عکس جایگزین شوند؟', { danger: false })) return _invoicePhotoStart();
  const { invoice } = photo;
  photo.unit = unit;
  const divisor = _invoicePhotoDivisor(unit);
  const products = _invoicePhotoProducts();
  container.innerHTML = '';
  if (!container.dataset.photo) {
    container.dataset.photo = '1';
    container.addEventListener('change', () => _renderInvoicePhotoPanel());
  }
  invoice.lines.forEach(line => {
    const price = line.unit_price === null ? null : line.unit_price / divisor;
    const discount = line.discount / divisor;
    const issues = [...line.issues];
    if ((price !== null && !Number.isInteger(price)) || !Number.isInteger(discount)) issues.push('rounded');
    const match = products(line.name);
    addInvoiceLine({ type_id: match?.id, name: line.name, quantity: line.quantity ?? '', unit_price: Math.round(price ?? 0), discount: Math.round(discount) });
    const item = container.lastElementChild;
    if (!item) return;
    item.dataset.photoPrice = '1';
    if (price === null) item.querySelector('[data-invoice-line="unit_price"]').value = '';
    if (issues.length) _markInvoicePhotoLine(item, line, issues, divisor);
    if (!match && line.name) _markInvoicePhotoProduct(item, line.name);
  });
  const discountField = document.getElementById('invoice-discount');
  if (discountField) discountField.value = fmt(Math.round(invoice.discount / divisor));
  if (invoice.paid > 0) {
    const initialField = document.getElementById('invoice-initial');
    if (initialField) initialField.value = fmt(Math.round(invoice.paid / divisor));
    if (invoice.payment_method && typeof selectReceiptMethodChip === 'function') {
      selectReceiptMethodChip('invoice', { 'چک': 'cheque', 'سایر': 'other' }[invoice.payment_method] || invoice.payment_method);
    }
  }
  _fillInvoicePhotoHead(invoice);
  // کاغذ مبناست: اگر مالیات ندارد، تیک فرم هم برداشته می‌شود.
  const taxBox = document.getElementById('invoice-tax');
  if (taxBox) taxBox.checked = invoice.tax > 0;
  refreshInvoiceTotals();
  _renderInvoicePhotoPanel();
}

// نام یکسان با فرق رقم فارسی/لاتین یا فاصله هم همان کالاست؛ اگر دو کالا این‌طور یکی شوند، انتخاب با کاربر است.
function _invoicePhotoProducts(strict = false) {
  const types = _db.package_types || [];
  const normSku = v => (typeof _normalizeCatalogSku === 'function' ? _normalizeCatalogSku(v) : String(v || '').trim().toUpperCase().replace(/\s+/g, ''));
  const normBar = v => (typeof _normalizeCatalogBarcode === 'function' ? _normalizeCatalogBarcode(v) : String(v || '').trim().replace(/\s+/g, ''));
  const bySku = new Map();
  const byBar = new Map();
  for (const type of types) {
    const sku = normSku(type.sku);
    if (sku) bySku.set(sku, bySku.has(sku) ? null : type);
    const bar = normBar(type.barcode);
    if (bar && bar.length >= 3) byBar.set(bar, byBar.has(bar) ? null : type);
  }
  const matchCode = raw => {
    const s = String(raw || '').trim();
    if (!s) return null;
    const directSku = bySku.get(normSku(s));
    if (directSku) return directSku;
    const directBar = byBar.get(normBar(s));
    if (directBar) return directBar;
    const tokens = s.split(/[\s,،:;/()\[\]]+/).filter(t => t.length >= 3);
    for (const tok of tokens) {
      const hit = bySku.get(normSku(tok)) || byBar.get(normBar(tok));
      if (hit) return hit;
    }
    return null;
  };
  if (strict) {
    const matches = new Map();
    for (const type of types) {
      const key = _serviceLabelKey(type.label);
      matches.set(key, matches.has(key) ? null : type);
    }
    return name => name ? (matchCode(name) || matches.get(_serviceLabelKey(name)) || null) : null;
  }
  const exact = new Map(types.map(type => [_serviceMergeKey(type.label), type]));
  const loose = new Map();
  types.forEach(type => { const key = _invoiceSearchKey(type.label); loose.set(key, loose.has(key) ? null : type); });
  return name => matchCode(name) || exact.get(_serviceMergeKey(name)) || loose.get(_invoiceSearchKey(name)) || null;
}

// تاریخ بی‌سال، نزدیک‌ترین گذشته است؛ تاریخ نادرست خالی می‌ماند.
function _invoicePhotoDate(date) {
  if (!date) return '';
  const today = todayJalali();
  const { month, day } = date;
  let year = date.year || today[0];
  const key = (y, m, d) => y * 10000 + m * 100 + d;
  if (!date.year && key(year, month, day) > key(...today)) year -= 1;
  return month >= 1 && month <= 12 && day >= 1 && day <= jMonthLength(year, month) ? formatJalali(year, month, day) : '';
}

function _fillInvoicePhotoHead(invoice) {
  const customer = document.getElementById('invoice-customer');
  if (customer && !customer.dataset.selected && invoice.customer) {
    const key = _invoiceSearchKey(invoice.customer);
    const exact = _invoiceLookupRows('customer').filter(row => row.key === key);
    customer.value = invoice.customer;
    if (exact.length === 1) void selectInvoiceLookup(customer, exact[0].id);
  }
  const date = _invoicePhotoDate(invoice.date);
  if (date) writeCalendarDateField('invoice-date', date);
  const note = document.getElementById('invoice-internal');
  if (note && !note.value.trim()) note.value = 'از عکس' + (invoice.number ? '، شماره ' + invoice.number : '');
}

function _invoicePhotoIssueTexts(line, issues, divisor, voice) {
  return issues.map(issue => issue === 'catalog_guess'
    ? `گفتی «${line.name}»، «${line.catalog_name}» از فهرستت گذاشته شد؛ درست است؟`
    : voice && issue === 'total' ? 'جمع گفته‌شده را بررسی کن' : issue === 'total'
    ? `تعداد × قیمت می‌شود ${fmt(line.quantity * line.unit_price / divisor)}، ولی در عکس ${fmt(line.total / divisor)} نوشته شده`
    : PHOTO_ISSUES[issue]).filter(Boolean);
}

function _markInvoicePhotoLine(item, line, issues, divisor) {
  const voice = item.dataset.invoiceVoice;
  const texts = _invoicePhotoIssueTexts(line, issues, divisor, voice);
  item.classList.add('invoice-photo-check');
  const note = document.createElement('div');
  note.className = 'invoice-photo-note';
  note.innerHTML = `<span>⚠ ${texts.map(text => issues.includes('price_not_said') && text === PHOTO_ISSUES.price_not_said
    ? '<span data-price-not-said>' + escapeHtml(text) + '</span>'
    : '<span' + (!voice && text === PHOTO_ISSUES.unit_price ? ' data-photo-price-unread' : '') + '>' + escapeHtml(text) + '</span>').join(' ')}</span>
    <button type="button" class="btn btn-ghost btn-sm" onclick="confirmInvoicePhotoLine(this)">درست است</button>`;
  item.prepend(note);
  if (issues.includes('price_not_said')) {
    item.querySelector('[data-invoice-line="unit_price"]').addEventListener('input', () => _clearInvoiceMissingPrice(item));
  }
}

// هشدار ردیف از پیش‌نویس محلی: همان متن‌ها و همان دکمه تأیید
function _restoreInvoicePhotoNote(item, texts) {
  const note = document.createElement('div');
  note.className = 'invoice-photo-note';
  note.innerHTML = `<span>⚠ ${texts.map(row => `<span${row.notSaid ? ' data-price-not-said' : row.unread ? ' data-photo-price-unread' : ''}>${escapeHtml(row.text)}</span>`).join(' ')}</span>
    <button type="button" class="btn btn-ghost btn-sm" onclick="confirmInvoicePhotoLine(this)">درست است</button>`;
  item.prepend(note);
  if (texts.some(row => row.notSaid)) {
    item.querySelector('[data-invoice-line="unit_price"]').addEventListener('input', () => _clearInvoiceMissingPrice(item));
  }
}

function _clearInvoiceMissingPrice(item, catalog = false) {
  const price = item.querySelector('[data-invoice-line="unit_price"]');
  if (!price.value.trim() || !Number.isSafeInteger(_invoiceInteger(price.value)) || _invoiceInteger(price.value) < 0) return;
  const missing = item.querySelector(catalog ? '[data-price-not-said], [data-photo-price-unread]' : '[data-price-not-said]');
  if (!missing) return;
  item.dataset.photoPrice = '1';
  const note = missing.closest('.invoice-photo-note');
  missing.remove();
  if (!note.querySelector('span span')) {
    note.remove();
    item.classList.remove('invoice-photo-check');
  }
  _renderInvoicePhotoPanel();
}

function confirmInvoicePhotoLine(button) {
  const item = button.closest('fieldset');
  item.classList.remove('invoice-photo-check');
  button.closest('.invoice-photo-note').remove();
  _renderInvoicePhotoPanel();
}

// نام نزدیک فقط پیشنهاد می‌شود؛ «رولبولت ۸» و «رولبولت ۱۰» نباید خودکار یکی شوند.
function _suggestInvoiceProduct(name) {
  const text = value => _invoiceSearchKey(value);
  const numbers = value => (text(value).match(/\d+/g) || []).sort().join(' ');
  const pairs = value => { const t = text(value); const out = new Set(); for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2)); return out; };
  const wanted = pairs(name);
  const saidNumbers = numbers(name);
  const word = text(name);
  const scored = [];
  for (const type of _db.package_types || []) {
    if (type.archived || type.is_active === false || type.is_active === 0) continue;
    if (saidNumbers && numbers(type.label) !== saidNumbers) continue;
    const wholeWord = word && type.label.split(/[\s‌]+/).some(part => text(part) === word);
    if (!wholeWord && numbers(type.label) !== saidNumbers) continue;
    const own = pairs(type.label);
    const score = wholeWord ? 1 + word.length / Math.max(1, text(type.label).length)
      : 2 * [...wanted].filter(pair => own.has(pair)).length / (wanted.size + own.size || 1);
    if (score >= .45) scored.push({ type, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 3).map(row => row.type);
}

function _markInvoicePhotoProduct(item, name) {
  const suggestions = _suggestInvoiceProduct(name);
  const note = document.createElement('div');
  note.className = 'invoice-photo-product';
  note.innerHTML = `<span>این کالا در فهرستت نیست.</span>
    <button type="button" class="btn btn-ghost btn-sm invoice-product-lookup">انتخاب از فهرست</button>
    ${!_teamAccessSession() ? '<button type="button" class="btn btn-ghost btn-sm" onclick="addInvoicePhotoProducts(this)">افزودن به فهرست کالا</button>' : ''}
    ${suggestions.map(type => `<button type="button" class="btn btn-ghost btn-sm" onclick="useInvoicePhotoProduct(this,'${_tpOnclickStr(String(type.id))}')">همان «${escapeHtml(type.label)}» است</button>`).join('')}`;
  const lookup = item.querySelector('.invoice-lookup');
  lookup.before(note);
  const input = lookup.querySelector('input');
  note.querySelector('.invoice-product-lookup').onclick = () => { input.focus(); input.select(); _openInvoiceLookup(input, true); };
  input.addEventListener('change', () => {
    const type = (_db.package_types || []).find(row => String(row.id) === input.dataset.selected);
    if (type) _setInvoicePhotoProduct(item, type);
    _renderInvoicePhotoPanel();
  });
}

function _setInvoicePhotoProduct(item, type) {
  const input = item.querySelector('[data-invoice-line="type_id"]');
  input.value = _invoiceLookupRows('product').find(row => row.id === String(type.id))?.label || type.label;
  input.dataset.selected = String(type.id);
  item.querySelector('.invoice-photo-product')?.remove();
  const price = item.querySelector('[data-invoice-line="unit_price"]');
  if (!price.value.trim() && _invoicePhotoCurrency() === _mainCurrency()) {
    const activeTier = typeof _invoiceActivePriceTier === 'function' ? _invoiceActivePriceTier() : 'retail';
    price.value = fmt(typeof _pkgTypeEffectivePrice === 'function' ? _pkgTypeEffectivePrice(type, activeTier) : _pkgTypePrice(type.price));
    _clearInvoiceMissingPrice(item, true);
  }
  refreshInvoiceTotals();
}

function useInvoicePhotoProduct(button, id) {
  const type = (_db.package_types || []).find(row => String(row.id) === id);
  if (!type) return;
  _setInvoicePhotoProduct(button.closest('fieldset'), type);
  _renderInvoicePhotoPanel();
}

async function addInvoicePhotoProducts(button) {
  if (_teamAccessSession()) return;
  const single = button.closest('#invoice-lines fieldset');
  const candidates = single ? [single] : [...document.querySelectorAll('#invoice-lines fieldset')];
  const rows = candidates.filter(item => item.querySelector('.invoice-photo-product'))
    .map(item => ({ item, name: item.querySelector('[data-invoice-line="type_id"]').value.trim() })).filter(row => row.name);
  if (!rows.length) return;
  const names = [...new Set(rows.map(row => row.name))];
  const listed = names.slice(0, 8).join('، ') + (names.length > 8 ? ` و ${fa(names.length - 8)} کالای دیگر` : '');
  if (!await tpConfirm(`${fa(names.length)} کالا با قیمت همین فاکتور به فهرست کالاهایت اضافه شود؟\n${listed}`, { danger: false, okText: 'اضافه کن' }) || !button.isConnected) return;
  const sameMoney = _invoicePhotoCurrency() === _mainCurrency();
  await window.api.packageTypes.addMany({ items: rows.map(({ item, name }) => {
    const value = key => item.querySelector(`[data-invoice-line="${key}"]`).value;
    const whole = invoiceQuantityThousandths(value('quantity'), 'count') !== null;
    return { label: name, price: sameMoney ? _invoiceInteger(value('unit_price')) || 0 : 0, ...(whole ? { unit: 'count' } : { unit: 'custom', unit_label: 'واحد' }) };
  }) });
  const products = _invoicePhotoProducts();
  rows.forEach(({ item, name }) => {
    const type = products(name.replace(/\s+/g, ' ').slice(0, 120));
    if (type && item.isConnected) _setInvoicePhotoProduct(item, type);
  });
  refreshInvoiceTotals();
  _renderInvoicePhotoPanel();
}

function _renderInvoicePhotoPanel() {
  const box = document.getElementById('invoice-photo');
  const photo = _invoicePhoto;
  _refreshInvoiceVoiceProducts();
  // عکسِ فرم قبلی نباید در فرم تازه دیده شود.
  if (!box || !photo?.invoice || photo.box !== box) return;
  const { invoice, unit } = photo;
  const opened = box.querySelector('details')?.open;
  const picture = `<details${opened ? ' open' : ''}><summary>دیدن عکس</summary><img class="full" src="${photo.url}" alt="عکس فاکتور"></details>`;
  if (!unit) {
    box.innerHTML = `<p><b>${fa(invoice.lines.length)} قلم خوانده شد.</b> واحد پول روی عکس معلوم نیست. مبلغ‌های این عکس به چیست؟</p>
      <div class="invoice-photo-actions"><button type="button" class="btn btn-primary btn-sm" onclick="_fillInvoiceFromPhoto('toman')">تومان</button>
        <button type="button" class="btn btn-primary btn-sm" onclick="_fillInvoiceFromPhoto('rial')">ریال</button></div>${picture}`;
    return;
  }
  const divisor = _invoicePhotoDivisor(unit);
  const money = value => fmt(value / divisor) + ' ' + _invoicePhotoCurrency();
  const lines = document.querySelectorAll('#invoice-lines fieldset');
  const checks = document.querySelectorAll('#invoice-lines .invoice-photo-check').length;
  const missing = document.querySelectorAll('#invoice-lines .invoice-photo-product').length;
  const totals = refreshInvoiceTotals();
  const written = invoice.total === null ? null : invoice.total / divisor;
  // وقتی فرم خودش مالیات را حساب کرده، مالیات عکس دوباره جمع نمی‌شود.
  const formTax = totals?.tax_amount;
  const now = totals ? totals.total_amount + (formTax === undefined ? invoice.tax / divisor : 0) : null;
  const amount = value => fmt(Math.round(value)) + ' ' + _invoicePhotoCurrency();
  // گرد کردن ریال به تومان در هر ردیف کمتر از یک واحد اثر دارد.
  const sum = invoice.issues.includes('words')
    ? ['bad', `جمع به عدد ${amount(written)} خوانده شد، ولی مبلغ به حروف ${amount(invoice.total_words / divisor)} است. شاید همه مبلغ‌ها یک صفر کم یا زیاد دارند؛ با کاغذ مقایسه کن.`]
    : written === null ? ['', 'جمع کل در عکس خوانده نشد؛ مبلغ نهایی را خودت با کاغذ مقایسه کن.']
    : now === null ? ['bad', `پایین عکس ${amount(written)} نوشته شده. اول ردیف‌های ناقص را کامل کن.`]
      : Math.abs(now - written) > lines.length ? ['bad', `جمع فاکتور ${amount(now)} است، ولی پایین عکس ${amount(written)} نوشته شده (اختلاف ${amount(Math.abs(now - written))}). ${checks ? 'ردیف‌های علامت‌دار را ببین.' : 'شاید ردیفی جا افتاده، عددی اشتباه خوانده شده یا جمع خود کاغذ غلط است.'}`]
        : ['good', `✓ جمع فاکتور با مبلغ پایین عکس می‌خواند: ${amount(written)}`];
  const customer = document.getElementById('invoice-customer');
  box.innerHTML = `<p><b>${fa(invoice.lines.length)} قلم از عکس وارد شد.</b> قبل از ثبت، با کاغذ مرور کن.</p>
    ${invoice.handwritten ? '<p class="bad">این فاکتور دست‌نویس است و احتمال اشتباه زیاد است. این فقط یک پیش‌نویس است؛ هر ردیف را با کاغذ مقایسه و تأیید کن.</p>' : ''}
    <p class="${sum[0]}">${sum[1]}</p>
    ${checks ? `<p class="bad">${fa(checks)} ردیف علامت‌دار باید بررسی شود.</p>` : ''}
    ${invoice.issues.includes('tax') && formTax === undefined ? `<p class="bad">در عکس ${money(invoice.tax)} مالیات هست، ولی در این فاکتور حساب نشده. اگر لازم است، در تنظیمات فاکتور «محاسبه مالیات بر ارزش افزوده» را روشن کن.</p>`
      : invoice.issues.includes('tax') && Math.abs(formTax - invoice.tax / divisor) > lines.length ? `<p class="bad">مالیات روی عکس ${money(invoice.tax)} است، ولی فرم با نرخ تنظیمات ${amount(formTax)} حساب کرده.</p>`
      : !invoice.tax && document.getElementById('invoice-tax-row')?.hidden === false && formTax === undefined ? '<p>روی عکس مالیات نبود؛ تیک «مالیات بر ارزش افزوده» برداشته شد. اگر لازم است دوباره بزن.</p>' : ''}
    ${invoice.issues.includes('too_many_lines') ? '<p class="bad">فقط ۲۰۰ ردیف اول وارد شد.</p>' : ''}
    ${customer?.value && !customer.dataset.selected ? '<p>مشتری در فهرستت پیدا نشد؛ انتخابش کن یا «مشتری جدید» را بزن.</p>' : ''}
    ${missing ? `<p>${fa(missing)} ردیف کالای تازه دارد. ${_teamAccessSession() ? 'از فهرست انتخابشان کن.' : ''}</p>` : ''}
    <div class="invoice-photo-actions">
      ${missing && !_teamAccessSession() ? '<button type="button" class="btn btn-primary btn-sm" onclick="addInvoicePhotoProducts(this)">افزودن همه به فهرست کالا</button>' : ''}
      ${_invoicePhotoCurrency() === 'تومان' ? `<button type="button" class="btn btn-ghost btn-sm" onclick="switchInvoicePhotoUnit('${unit === 'rial' ? 'toman' : 'rial'}')">مبلغ‌های عکس ${unit === 'rial' ? 'تومان است، نه ریال' : 'ریال است، نه تومان'}</button>` : ''}
      <button type="button" class="btn btn-ghost btn-sm" onclick="pickInvoicePhoto()">عکس دیگر</button></div>
    ${lines.length ? picture : ''}`;
}

async function switchInvoicePhotoUnit(unit) {
  if (await tpConfirm('ردیف‌ها با واحد تازه از نو پر می‌شوند و تغییرهایی که داده‌ای از بین می‌رود. ادامه بدهیم؟', { danger: false })) _fillInvoiceFromPhoto(unit);
}

// ── عکس فاکتور در فرم خرید از تأمین‌کننده ──
// فرم خرید ستون تخفیف و مالیات ندارد: تخفیف هر ردیف از قیمت واحدش کم می‌شود و تخفیف کل یا مالیات فقط با دکمه کاربر پخش می‌شود.
// ردیف علامت‌دار تا «درست است» نخورد، خرید ذخیره نمی‌شود (saveSupplierPurchase)؛ چون بدهی و موجودی را عوض می‌کند.
function _purchasePhotoUnitIssue(line, type) {
  const plain = value => ({ دانه: 'عدد', کیلوگرم: 'کیلو', kg: 'کیلو' })[_invoiceSearchKey(value)] || _invoiceSearchKey(value);
  const own = type ? _pkgTypeUnitLabel(type) : '';
  return own && line.unit && plain(own) !== plain(line.unit) ? `واحد روی عکس «${line.unit}» است، ولی واحد این کالا «${own}» است؛ تعداد و قیمت را به «${own}» بنویس` : '';
}

async function _fillPurchaseFromPhoto(unit) {
  const photo = _invoicePhoto;
  const box = document.getElementById('sp-items');
  if (!photo?.invoice || !box) return;
  if (!photo.unit && _readSupplierPurchaseItems().some(item => item.name || item.unit_price)
    && !await tpConfirm('ردیف‌های فعلی خرید با ردیف‌های عکس جایگزین شوند؟', { danger: false })) return _invoicePhotoStart('', 'purchase');
  if (!box.isConnected) return;
  const { invoice } = photo;
  photo.unit = unit;
  photo.spread = false;
  const divisor = _invoicePhotoDivisor(unit);
  const products = _invoicePhotoProducts();
  const lines = invoice.lines.map(line => {
    const type = products(line.name);
    const price = line.unit_price === null ? null : (line.unit_price - (line.quantity ? line.discount / line.quantity : 0)) / divisor;
    const issues = [...line.issues];
    if (line.unit_price !== null && !Number.isInteger(line.unit_price / divisor)) issues.push('rounded');
    return { line, type, price, texts: [..._invoicePhotoIssueTexts(line, issues, divisor), _purchasePhotoUnitIssue(line, type)].filter(Boolean) };
  });
  box.innerHTML = lines.map(({ line, type, price }, i) => _supplierPurchaseItemRowHtml({
    ...(type ? { type_id: type.id, name: type.label } : { name: line.name, unit: line.unit }), qty: line.quantity ?? 0, unit_price: Math.round(price ?? 0) }, i)).join('');
  [...box.querySelectorAll('.sp-item-row')].forEach((row, i) => {
    const { line, type, price, texts } = lines[i];
    row.dataset.photo = '1'; // قیمت عکس با آخرین قیمت خرید عوض نمی‌شود
    if (line.quantity === null) row.querySelector('.sp-item-qty').value = '';
    if (price === null) row.querySelector('.sp-item-price').value = '';
    if (texts.length) _markPurchasePhotoRow(row, texts);
    if (!type && line.name) _suggestPurchasePhotoProduct(row, line.name);
  });
  if (!box.dataset.photoBound) {
    box.dataset.photoBound = '1';
    for (const type of ['input', 'change']) box.addEventListener(type, () => _renderPurchasePhotoPanel());
  }
  _fillPurchasePhotoHead(photo);
  _refreshSupplierPurchaseItems();
  _recalcSupplierPurchaseTotal();
  _renderPurchasePhotoPanel();
  _persistOpenPurDraft();
}

function _fillPurchasePhotoHead(photo) {
  const { invoice } = photo;
  const select = document.getElementById('sp-supplier');
  const due = document.getElementById('sp-due');
  const terms = () => (_db.students || []).find(row => String(row.id) === select.value)?.payment_terms;
  // سررسیدی که خود کاربر نوشته عوض نمی‌شود.
  const autoDue = due.value === _dueDateFromPaymentTerms(terms(), readCalendarDateField('sp-date'));
  const date = _invoicePhotoDate(invoice.date);
  if (date) writeCalendarDateField('sp-date', date);
  const key = _invoiceSearchKey(invoice.seller);
  const found = key ? _suppliersForFinance().filter(row => [_supplierDisplayName(row), row.organization_name].some(name => name && _invoiceSearchKey(name) === key)) : [];
  photo.sellerId = found.length === 1 ? String(found[0].id) : '';
  // تأمین‌کننده‌ای که کاربر انتخاب کرده خودکار عوض نمی‌شود؛ فقط هشدار می‌آید.
  if (photo.sellerId && !select.dataset.chosen) select.value = photo.sellerId;
  if (autoDue) due.value = _dueDateFromPaymentTerms(terms(), readCalendarDateField('sp-date'));
  const number = document.getElementById('sp-invoice');
  if (number && !number.value.trim() && invoice.number) number.value = invoice.number;
}

function usePurchasePhotoSeller() {
  const select = document.getElementById('sp-supplier');
  if (!select || !_invoicePhoto?.sellerId) return;
  select.value = _invoicePhoto.sellerId;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function _suggestPurchasePhotoProduct(row, name) {
  const types = _suggestInvoiceProduct(name);
  if (!types.length) return;
  const note = document.createElement('div');
  note.className = 'invoice-photo-product';
  note.innerHTML = `<span>این کالا در فهرستت نیست.</span>${types.map(type =>
    `<button type="button" class="btn btn-ghost btn-sm" onclick="usePurchasePhotoProduct(this,'${_tpOnclickStr(String(type.id))}')">همان «${escapeHtml(type.label)}» است</button>`).join('')}`;
  row.querySelector('.sp-item-info').before(note);
}

async function usePurchasePhotoProduct(button, id) {
  const row = button.closest('.sp-item-row');
  await selectInvoiceLookup(row.querySelector('[data-invoice-lookup]'), id);
  _renderPurchasePhotoPanel();
}

const _newPurchasePhotoRows = () => [...document.querySelectorAll('#sp-items .sp-item-row[data-photo]')].filter(row => {
  const input = row.querySelector('[data-invoice-lookup]');
  return !input.dataset.selected && input.value.trim();
});

// قیمت خرید، قیمت فروش نیست؛ کالا بدون قیمت فروش اضافه می‌شود.
async function addPurchasePhotoProducts(button) {
  if (_teamAccessSession()) return;
  const rows = _newPurchasePhotoRows().map(row => ({ row, input: row.querySelector('[data-invoice-lookup]') })).map(item => ({ ...item, name: item.input.value.trim() }));
  if (!rows.length) return;
  const names = [...new Set(rows.map(item => item.name))];
  const listed = names.slice(0, 8).join('، ') + (names.length > 8 ? ` و ${fa(names.length - 8)} کالای دیگر` : '');
  if (!await tpConfirm(`${fa(names.length)} کالا به فهرست کالاهایت اضافه شود؟ قیمت فروش را بعداً خودت بنویس.\n${listed}`, { danger: false, okText: 'اضافه کن' }) || !button.isConnected) return;
  await window.api.packageTypes.addMany({ items: rows.map(({ row, name }) => {
    const unit = String(row.dataset.unit || '').trim();
    const whole = Number.isInteger(Number(row.querySelector('.sp-item-qty').value));
    const kg = /^(?:کیلو|کیلوگرم|kg)$/i.test(unit);
    return { label: name, price: 0, ...(kg ? { unit: 'kg' } : whole && (!unit || /^(?:عدد|دانه)$/.test(unit)) ? { unit: 'count' } : { unit: 'custom', unit_label: unit || 'واحد' }) };
  }) });
  const products = _invoicePhotoProducts();
  for (const { input, name } of rows) {
    const type = products(name.replace(/\s+/g, ' ').slice(0, 120));
    if (type && input.isConnected) await selectInvoiceLookup(input, type.id);
  }
  _renderPurchasePhotoPanel();
}

// تخفیف کل و مالیات به نسبت مبلغ، روی قیمت همه کالاها پخش می‌شود تا بدهی با کاغذ یکی شود.
function spreadPurchasePhotoExtras() {
  const photo = _invoicePhoto;
  const rows = [...document.querySelectorAll('#sp-items .sp-item-row')];
  const now = _computePurchaseTotal(_readSupplierPurchaseItems());
  if (!photo?.invoice?.total || photo.spread || !(now > 0)) return;
  const share = photo.invoice.total / _invoicePhotoDivisor(photo.unit) / now;
  rows.forEach(row => { const price = row.querySelector('.sp-item-price'); if (Number(price.value)) price.value = String(Math.round(Number(price.value) * share)); });
  photo.spread = true;
  _refreshSupplierPurchaseItems();
  _recalcSupplierPurchaseTotal();
  _renderPurchasePhotoPanel();
}

function _renderPurchasePhotoPanel() {
  const box = document.getElementById('sp-photo');
  const photo = _invoicePhoto;
  if (!box || !photo?.invoice || photo.box !== box) return;
  const { invoice, unit } = photo;
  const picture = `<details${box.querySelector('details')?.open ? ' open' : ''}><summary>دیدن عکس</summary><img class="full" src="${photo.url}" alt="عکس فاکتور خرید"></details>`;
  if (!unit) {
    box.innerHTML = `<p><b>${fa(invoice.lines.length)} قلم خوانده شد.</b> واحد پول روی عکس معلوم نیست. مبلغ‌های این عکس به چیست؟</p>
      <div class="invoice-photo-actions"><button type="button" class="btn btn-primary btn-sm" onclick="_fillPurchaseFromPhoto('toman')">تومان</button>
        <button type="button" class="btn btn-primary btn-sm" onclick="_fillPurchaseFromPhoto('rial')">ریال</button></div>${picture}`;
    return;
  }
  const divisor = _invoicePhotoDivisor(unit);
  const currency = _mainCurrency();
  const amount = value => `${fmt(Math.round(value))} ${escapeHtml(currency)}`;
  const items = _readSupplierPurchaseItems();
  const rows = document.querySelectorAll('#sp-items .sp-item-row');
  const checks = document.querySelectorAll('#sp-items .sp-photo-check').length;
  const fresh = _newPurchasePhotoRows().length;
  // کالایی که وصل شد، پیشنهادش دیگر لازم نیست.
  rows.forEach(row => { if (row.querySelector('[data-invoice-lookup]').dataset.selected) row.querySelector('.invoice-photo-product')?.remove(); });
  const now = _computePurchaseTotal(items);
  const written = invoice.total === null ? null : invoice.total / divisor;
  const gap = Math.abs(now - written);
  const rounding = items.reduce((sum, item) => sum + item.qty / 2, 1);
  const extras = [invoice.discount && `${amount(invoice.discount / divisor)} تخفیف کل`, invoice.tax && `${amount(invoice.tax / divisor)} مالیات`].filter(Boolean).join(' و ');
  const sound = !invoice.issues.includes('total') && !invoice.issues.includes('words');
  let spread = false;
  let sum;
  if (invoice.issues.includes('words')) sum = ['bad', `جمع به عدد ${amount(written)} خوانده شد، ولی مبلغ به حروف ${amount(invoice.total_words / divisor)} است. شاید همه مبلغ‌ها یک صفر کم یا زیاد دارند؛ با کاغذ مقایسه کن.`];
  else if (written === null) sum = ['', 'جمع کل در عکس خوانده نشد؛ مبلغ نهایی را خودت با کاغذ مقایسه کن.'];
  else if (items.some(item => !(item.qty > 0) || !(item.unit_price > 0))) sum = ['bad', `پایین عکس ${amount(written)} نوشته شده. اول ردیف‌های ناقص را کامل کن.`];
  else if (gap <= rounding) sum = ['good', `✓ جمع خرید با مبلغ پایین عکس می‌خواند: ${amount(written)}${gap >= 1 ? ` (${amount(gap)} اختلاف از گرد شدن قیمت‌هاست)` : ''}`];
  else {
    spread = sound && !!extras && !photo.spread;
    sum = ['bad', spread ? `در عکس ${extras} هست، ولی فرم خرید برای آن جا ندارد. جمع ردیف‌ها ${amount(now)} و قابل پرداخت ${amount(written)} است.`
      : `جمع خرید ${amount(now)} است، ولی پایین عکس ${amount(written)} نوشته شده (اختلاف ${amount(gap)}). ${checks ? 'ردیف‌های علامت‌دار را ببین.' : 'شاید ردیفی جا افتاده، عددی اشتباه خوانده شده یا جمع خود کاغذ غلط است.'}`];
  }
  const select = document.getElementById('sp-supplier');
  const chosen = escapeHtml(select.selectedOptions[0]?.textContent || '');
  const seller = escapeHtml(invoice.seller || '');
  const supplier = photo.sellerId === select.value && photo.sellerId ? `<p class="good">✓ فروشنده روی عکس: ${seller}</p>`
    : photo.sellerId ? `<p class="bad">فروشنده روی عکس «${seller}» است، ولی تأمین‌کننده فرم «${chosen}» است.</p>`
      : `<p class="bad">${seller ? `فروشنده روی عکس «${seller}» با این نام در فهرستت نیست` : 'نام فروشنده روی عکس خوانده نشد'}؛ بررسی کن که «${chosen}» تأمین‌کننده درست باشد.</p>`;
  const number = _invoiceSearchKey(document.getElementById('sp-invoice')?.value);
  const twin = number && (_db.purchases || []).find(row => String(row.supplier_id) === select.value && _invoiceSearchKey(row.invoice_no) === number);
  const discounted = invoice.lines.filter(line => line.discount).length;
  box.innerHTML = `<p><b>${fa(invoice.lines.length)} قلم از عکس وارد شد.</b> قبل از ذخیره، با کاغذ مرور کن.</p>
    ${twin ? `<p class="bad" role="alert">خریدی با همین شماره فاکتور از «${chosen}» در تاریخ ${escapeHtml(DateService.disp(twin.date_jalali) || '—')} ثبت شده است؛ شاید تکراری باشد.</p>` : ''}
    ${invoice.handwritten ? '<p class="bad">این فاکتور دست‌نویس است و احتمال اشتباه زیاد است؛ هر ردیف را با کاغذ مقایسه و تأیید کن.</p>' : ''}
    ${supplier}
    <p class="${sum[0]}">${sum[1]}</p>
    ${checks ? `<p class="bad">${fa(checks)} ردیف علامت‌دار باید بررسی شود؛ تا تأیید نشود خرید ذخیره نمی‌شود.</p>` : ''}
    ${discounted ? `<p>${fa(discounted)} ردیف تخفیف دارد؛ قیمت واحدش بعد از تخفیف نوشته شده.</p>` : ''}
    ${invoice.issues.includes('too_many_lines') ? '<p class="bad">فقط ۲۰۰ ردیف اول وارد شد.</p>' : ''}
    ${fresh ? `<p>${fa(fresh)} ردیف به فهرست کالا وصل نیست و موجودی انبار را زیاد نمی‌کند.</p>` : ''}
    <div class="invoice-photo-actions">
      ${photo.sellerId && photo.sellerId !== select.value ? `<button type="button" class="btn btn-primary btn-sm" onclick="usePurchasePhotoSeller()">انتخاب «${seller}»</button>` : ''}
      ${spread ? '<button type="button" class="btn btn-primary btn-sm" onclick="spreadPurchasePhotoExtras()">پخش روی قیمت کالاها</button>' : ''}
      ${fresh && !_teamAccessSession() ? '<button type="button" class="btn btn-ghost btn-sm" onclick="addPurchasePhotoProducts(this)">افزودن همه به فهرست کالا</button>' : ''}
      ${currency === 'تومان' ? `<button type="button" class="btn btn-ghost btn-sm" onclick="switchPurchasePhotoUnit('${unit === 'rial' ? 'toman' : 'rial'}')">مبلغ‌های عکس ${unit === 'rial' ? 'تومان است، نه ریال' : 'ریال است، نه تومان'}</button>` : ''}
      <button type="button" class="btn btn-ghost btn-sm" onclick="pickInvoicePhoto('purchase')">عکس دیگر</button></div>
    ${rows.length ? picture : ''}`;
}

async function switchPurchasePhotoUnit(unit) {
  if (await tpConfirm('ردیف‌ها با واحد تازه از نو پر می‌شوند و تغییرهایی که داده‌ای از بین می‌رود. ادامه بدهیم؟', { danger: false })) _fillPurchaseFromPhoto(unit);
}

// ── سنجش مدل‌ها روی چند عکس (پنل مدیر) ──
async function _aiInvoiceBench(button) {
  const slots = ['main', 'backup'].map(slot => ({
    provider: document.getElementById('ai-image-' + slot + '-provider').value,
    model: document.getElementById('ai-image-' + slot + '-model').value.trim(),
  })).filter(slot => slot.provider && slot.model);
  if (!slots.length) return showToast('اول در ردیف «خواندن عکس» سرویس و مدل را انتخاب کن.', 'error');
  const files = await _choosePhotos(true);
  const out = document.getElementById('ai-bench');
  if (!files.length || !out) return;
  return _aiBusy(button, async () => {
    const results = [];
    const draw = waiting => {
      out.innerHTML = `<table style="width:100%;border-collapse:collapse;text-align:right"><thead><tr>${['عکس', 'مدل', 'قلم', 'جمع', 'ردیف مشکوک', 'ثانیه', 'هزینه (دلار)'].map(h => `<th style="padding:4px 6px;font-weight:700">${h}</th>`).join('')}</tr></thead><tbody>
        ${results.map(r => `<tr style="border-top:1px solid var(--border)"><td style="padding:4px 6px">${fa(r.photo)}</td><td dir="ltr" style="padding:4px 6px">${escapeHtml(r.model)}</td>${r.error
    ? `<td colspan="5" style="padding:4px 6px;color:var(--red)">${escapeHtml(r.error)}</td>`
    : `<td style="padding:4px 6px">${fa(r.lines.length)}</td><td style="padding:4px 6px;color:${r.sum_ok ? 'var(--green)' : 'var(--red)'}">${r.sum_ok ? '✓ می‌خواند' : '✕ نمی‌خواند'}</td><td style="padding:4px 6px">${fa(r.flagged)}</td><td style="padding:4px 6px">${fa(r.seconds)}</td><td style="padding:4px 6px">${r.cost === null ? '—' : fa(r.cost)}</td>`}</tr>`).join('')}
        </tbody></table>${waiting ? `<p>${escapeHtml(waiting)}</p>` : '<button type="button" class="btn btn-ghost btn-sm" style="margin-top:8px" onclick="_aiCopyBench()">کپی نتیجه (بدون نام مشتری)</button>'}`;
      window._aiBenchResults = results;
    };
    for (const [index, file] of files.entries()) {
      let image;
      try { image = await _shrinkPhoto(file); } catch (error) { results.push({ photo: index + 1, model: '', error: error.message }); continue; }
      for (const slot of slots) {
        if (!out.isConnected) return;
        const tag = { photo: index + 1, file: file.name, model: slot.model };
        draw(`عکس ${fa(index + 1)} از ${fa(files.length)} با ${slot.model}…`);
        try {
          const answer = await _aiJob('/admin/invoice-test', { ...slot, image }, () => out.isConnected);
          if (!answer.ok) throw new Error(answer.status === 413 ? AI_ERRORS.image_too_large : _aiErrorText(answer.body, answer.status));
          const { invoice, ms, usage } = answer.body;
          const price = (_aiState.models[slot.provider] || []).find(m => m.id === slot.model);
          results.push({ ...tag, seconds: +(ms / 1000).toFixed(1), currency: invoice.currency, total: invoice.total, words: invoice.total_words, handwritten: invoice.handwritten,
            sum_ok: !['total', 'no_total', 'words'].some(issue => invoice.issues.includes(issue)), flagged: invoice.lines.filter(l => l.issues.some(issue => issue !== 'handwritten')).length,
            cost: price && price.input_price !== null && price.output_price !== null ? +((usage.input * price.input_price + usage.output * price.output_price) / 1e6).toFixed(5) : null,
            lines: invoice.lines.map(l => [l.name, l.quantity, l.unit_price, l.discount, l.total, l.issues.join(',')]) });
        } catch (error) {
          results.push({ ...tag, error: error.message });
        }
      }
    }
    if (out.isConnected) draw('');
  });
}

async function _aiCopyBench() {
  try {
    await navigator.clipboard.writeText(JSON.stringify(window._aiBenchResults || []));
    showToast('نتیجه کپی شد ✓', 'success');
  } catch (_) { showToast('کپی نشد.', 'error'); }
}

// ── ۵ تصمیم مهم این هفته (ابزارهای مالی) ──
// اول کل عددها روی دستگاه حساب می‌شوند و فقط خلاصه عددی بی‌نام (با «مشتری A») با اجازه کاربر به هوش مصنوعی می‌رود.

let _weeklyBriefState = null;

async function openWeeklyFinanceBrief() {
  if (typeof _canViewFinanceMargin === 'function' && !_canViewFinanceMargin()) return;
  const t = typeof _invoiceText === 'function' ? _invoiceText : (fa) => fa;
  try {
    const parts = ['students', 'packages', 'payments'];
    if (typeof _moduleEnabled === 'function' && _moduleEnabled('suppliers')) parts.push('purchases');
    await Promise.all([
      _ensureCompleteBusinessParts(parts),
      _ensureDocumentParts(['package_types']),
    ]);
  } catch (_) { /* با داده‌های موجود ادامه می‌دهیم */ }

  const isStaff = typeof _isTeamGuest === 'function' && _isTeamGuest();
  const policy = typeof _financePolicy === 'function' ? _financePolicy() : undefined;
  const mainCur = _mainCurrency();
  const clients = (_db.students || []).filter(s => !s.archived && _isClientStudent(s));
  const suppliers = (_db.students || []).filter(s => !s.archived && typeof _isSupplierStudent === 'function' && _isSupplierStudent(s))
    .map(s => ({ id: s.id, name: [s.name, s.lname].filter(Boolean).join(' ').trim() }));
  const customerHistories = clients.map(s => {
    const h = _invoiceCustomerHistory(s.id);
    if (!h) return null;
    if (s.credit_limit != null && s.credit_limit !== '') h.creditLimit = Number(s.credit_limit);
    return h;
  }).filter(Boolean);
  const fxMap = new Map();
  for (const s of clients) {
    const sum = typeof _studentSummary === 'function' ? _studentSummary(s) : null;
    for (const book of (sum?.fxBooks || [])) {
      if (Number(book.balance) > 0) fxMap.set(book.currency, (fxMap.get(book.currency) || 0) + Number(book.balance));
    }
  }
  const fxOpenBalances = [...fxMap.entries()].map(([currency, amount]) => ({ currency, amount }));
  let liquiditySnapshot = null;
  try {
    if (typeof chequeQueueRows === 'function') {
      const cq = chequeQueueRows(_db.payments || [], _db.expenses || [], _db.students || [], typeof chequeQueueDueDate === 'function' ? chequeQueueDueDate : undefined);
      const near7 = cq.filter(r => r.pending && r.days >= 0 && r.days <= 7 && (_moneyCurrency(r.record?.currency) === mainCur));
      const payableCheques7d = near7.filter(r => r.direction === 'out' && !r.handedOff).reduce((s, r) => s + (Number(r.record?.cheque?.amount) || 0), 0);
      const receivableCheques7d = near7.filter(r => r.direction === 'in' && !r.handedOff).reduce((s, r) => s + (Number(r.record?.cheque?.amount) || 0), 0);
      const totalCash = (_db.financial_accounts || []).reduce((s, acc) => s + (typeof _financialAccountBalance === 'function' ? _financialAccountBalance(acc, { mainCurrencyOnly: true, settledOnly: true }) : 0), 0);
      liquiditySnapshot = { payableCheques7d, receivableCheques7d, netCheques7d: receivableCheques7d - payableCheques7d, totalCash };
    }
  } catch (_) {}
  const todayDayNum = typeof _jalaliDayNum === 'function' && typeof _todayJalaliStr === 'function'
    ? _jalaliDayNum(_todayJalaliStr())
    : null;

  const summary = buildWeeklyFinanceSummary({
    policy,
    includeFixedCost: !isStaff,
    currency: mainCur,
    products: _db.package_types || [],
    purchases: _db.purchases || [],
    packages: _db.packages || [],
    customerHistories,
    suppliers,
    todayDayNum,
    slowThresholdDays: 90,
    fxOpenBalances,
    liquiditySnapshot,
    jalaliDayNumFn: typeof _jalaliDayNum === 'function' ? _jalaliDayNum : null,
    resolveProductIdFn: item => {
      if (item?.type_id != null && item.type_id !== '' && typeof _resolvePackageType === 'function') {
        const pt = _resolvePackageType(item.type_id);
        if (pt) return String(pt.id);
      }
      return '';
    },
  });
  _weeklyBriefState = summary;

  const missingHtml = summary.missingPolicyFields.length
    ? `<div class="weekly-brief-policy-warn">${isStaff
        ? t('برخی عددهای سیاست مالی در تنظیمات وارد نشده‌اند.', 'Some financial policy numbers are not set in Settings.')
        : `${t('برخی عددهای سیاست مالی هنوز تنظیم نشده‌اند؛ برای نتیجه دقیق‌تر،', 'Some financial policy numbers are unset; for better advice, set them')} <button type="button" class="invoice-credit-link" onclick="openFinancePolicySettings()">${t('در تنظیمات وارد کن', 'in Settings')}</button>.`
      }</div>`
    : '';

  const fxBadgeHtml = fxOpenBalances.length
    ? `<span>${t('مطالبات ارزی:', 'FX receivables:')} <strong>${fxOpenBalances.map(x => escapeHtml(_moneyLabel(x.amount, x.currency))).join(' · ')}</strong></span>`
    : '';
  const statsHtml = `<div class="weekly-brief-stats">
    <span>${t('مانده باز مشتریان:', 'Open balances:')} <strong>${escapeHtml(_moneyLabel(summary.customerStats.totalOpenBalance, mainCur))}</strong></span>
    ${fxBadgeHtml}
    <span>${t('چک برگشتی:', 'Bounced cheques:')} <strong>${fmt(summary.customerStats.totalBouncedCheques)}</strong></span>
    <span>${t('کالای کم‌سود/زیان‌ده:', 'Low/loss items:')} <strong>${fmt(summary.marginStats.lossCount + summary.marginStats.lowCount)}</strong></span>
    <span>${t('کم‌فروش (تقریبی):', 'Slow-moving (approx.):')} <strong>${fmt(summary.slowStats.count)}</strong></span>
  </div>`;

  openModal(t('✨ ۵ تصمیم مهم این هفته', '✨ 5 key decisions this week'), `
    <div class="weekly-brief-wrap">
      ${missingHtml}
      ${statsHtml}
      <p class="weekly-brief-privacy">${t(
        'فقط یک خلاصه عددی بی‌نام (بدون نام و شماره مشتری، با کدهایی مثل «مشتری A») بعد از تأیید شما به هوش مصنوعی فرستاده می‌شود. هیچ داده‌ای خودکار تغییر نمی‌کند.',
        'Only an anonymized numeric summary (no customer names or phone numbers, using codes like "Customer A") is sent to AI after your confirmation. Nothing is changed automatically.'
      )}</p>
      <div id="weekly-brief-status" role="status" class="weekly-brief-status"></div>
      <div id="weekly-brief-output" class="weekly-brief-output"></div>
    </div>`, [
    { label: t('✨ دریافت ۵ تصمیم این هفته', '✨ Get 5 weekly decisions'), cls: 'btn-primary', action: '_submitWeeklyFinanceBrief(this)' },
    { label: t('بستن', 'Close'), cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

async function _submitWeeklyFinanceBrief(button) {
  if (!button || button.disabled || !_weeklyBriefState) return;
  const status = document.getElementById('weekly-brief-status');
  const out = document.getElementById('weekly-brief-output');
  if (!status || !out) return;
  const t = typeof _invoiceText === 'function' ? _invoiceText : (fa) => fa;
  const say = (text, color) => { status.textContent = text; status.style.color = color || ''; };
  if (!(await _aiConsent()) || button.disabled || !status.isConnected) return;
  button.disabled = true;
  say(t('در حال آماده کردن ۵ تصمیم مهم… معمولاً چند ثانیه طول می‌کشد.', 'Preparing 5 key decisions… usually takes a few seconds.'), 'var(--text2)');
  let res = null;
  let body = null;
  try {
    res = await _apiFetch('/api/ai/weekly-finance-brief', {
      method: 'POST',
      timeoutMs: 58000,
      body: JSON.stringify({ summary_text: _weeklyBriefState.summaryText }),
    });
    body = await res.json().catch(() => null);
  } catch (_) { /* خطا پایین */ }
  if (!status.isConnected) return;
  button.disabled = false;
  if (!res?.ok || !body || !Array.isArray(body.decisions)) {
    const msg = body?.error === 'pii_not_allowed'
      ? t('در خلاصه اطلاعات تماس شناسایی شد و ارسال متوقف شد.', 'Contact details were detected and sending was blocked.')
      : _goalAiErrorText(body, res ? res.status : 503, t('خلاصه بالا را دستی بررسی کن', 'review the summary above manually'));
    return say(msg, 'var(--red)');
  }
  say('', '');
  const warnHtml = body.new_numbers
    ? `<div class="weekly-brief-num-warn">${t(
        '⚠️ در متن پاسخ عددی دیده شد که در خلاصه ارسالی نبود؛ پیش از تصمیم عددها را بررسی کن.',
        '⚠️ The reply contained a number not present in the sent summary; verify the numbers before acting.'
      )}</div>`
    : '';
  const itemsHtml = `<ol class="weekly-brief-list">${body.decisions.map(d =>
    `<li class="weekly-brief-item">
      <div class="weekly-brief-title">${escapeHtml(d.title)}</div>
      <div class="weekly-brief-reason">${escapeHtml(d.reason)}</div>
    </li>`
  ).join('')}</ol>`;
  const legend = _weeklyBriefState.localLegend || {};
  const legendRows = [
    ...(legend.customers || []).map(x => `${x.code} = ${x.name}`),
    ...(legend.suppliers || []).map(x => `${x.code} = ${x.name}`),
    ...(legend.products || []).map(x => `${x.code} = ${x.name}`),
  ];
  const legendHtml = legendRows.length
    ? `<details class="weekly-brief-legend">
        <summary>${t('راهنمای کدها (فقط روی دستگاه خودت — به هوش مصنوعی فرستاده نشد)', 'Code legend (local only — never sent to AI)')}</summary>
        <ul>${legendRows.map(r => `<li>${escapeHtml(r)}</li>`).join('')}</ul>
      </details>`
    : '';
  out.innerHTML = `${warnHtml}${itemsHtml}${legendHtml}`;
}

// ── تحلیل و مربی عادت‌ها (AI) ──
// آمار ۳۰ روز اخیر عادت‌های فعال روی دستگاه خلاصه می‌شود و فقط با تأیید کاربر به هوش مصنوعی می‌رود.
// هر پیشنهاد دکمه اعمال اختیاری دارد و هیچ‌چیز خودکار تغییر نمی‌کند.

let _habitCoachState = null;

function _buildHabitCoachPayload() {
  if (typeof _habitsInit === 'function') _habitsInit();
  const activeHabits = (_db.habits || []).filter(h => !h.archived).slice(0, 25);
  const logs = _db.habit_logs || [];
  const todayStr = typeof _todayJalaliStr === 'function' ? _todayJalaliStr() : '';
  const dayNames = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه'];
  const activeGoals = (_db.goals || []).filter(g => (g.status || 'active') === 'active' && +(g.progress || 0) < 100).slice(0, 20);

  const codeToHabit = {};
  const codeToGoal = {};
  const habitCodes = [];
  const goalCodes = [];

  const goalLines = activeGoals.map((g, idx) => {
    const code = 'G' + (idx + 1);
    codeToGoal[code] = g;
    goalCodes.push(code);
    return `- ${code}: ${String(g.title || '').trim().slice(0, 80)}`;
  });

  const habitLines = activeHabits.map((h, idx) => {
    const code = 'H' + (idx + 1);
    codeToHabit[code] = h;
    habitCodes.push(code);
    const streak = typeof _habitStreak === 'function' ? _habitStreak(h.id) : 0;
    const best = typeof _habitBestStreak === 'function' ? _habitBestStreak(h.id) : 0;
    const monthPct = typeof _habitMonthSuccess === 'function' ? _habitMonthSuccess(h.id) : 0;
    const doneToday = logs.some(l => String(l.habit_id) === String(h.id) && l.date === todayStr && l.done);

    // شمارش روزهای انجام‌شده در ۳۰ روز اخیر و پیدا کردن روزهای ضعیف هفته
    let done30 = 0;
    const byWdDone = [0, 0, 0, 0, 0, 0, 0];
    const byWdTotal = [0, 0, 0, 0, 0, 0, 0];
    try {
      const [jy, jm, jd] = parseJalali(todayStr);
      const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
      const startKey = _jalaliKey(typeof _habitStartDate === 'function' ? _habitStartDate(h) : '');
      for (let i = 0; i < 30; i++) {
        const d = new Date(gy, gm - 1, gd - i);
        const dj = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
        const dStr = formatJalali(...dj);
        if (startKey && _jalaliKey(dStr) < startKey) continue;
        const wd = d.getDay() === 6 ? 0 : d.getDay() + 1;
        byWdTotal[wd]++;
        if (typeof _habitLogDone === 'function' && _habitLogDone(logs, h.id, dStr)) {
          done30++;
          byWdDone[wd]++;
        }
      }
    } catch (_) {}

    const weakDays = byWdTotal
      .map((tot, wd) => ({ wd, tot, rate: tot ? byWdDone[wd] / tot : 1 }))
      .filter(x => x.tot >= 2 && x.rate <= 0.4)
      .sort((a, b) => a.rate - b.rate)
      .slice(0, 2)
      .map(x => dayNames[x.wd]);

    const linkedGoal = h.goal_id ? (_db.goals || []).find(g => String(g.id) === String(h.goal_id)) : null;
    const parts = [
      `${code}: «${String(h.title || '').trim().slice(0, 80)}»`,
      `استمرار فعلی ${streak} روز`,
      `رکورد ${best} روز`,
      `موفقیت ماهانه ${monthPct}%`,
      `۳۰ روز اخیر ${done30} بار`,
      doneToday ? 'امروز انجام شده' : 'امروز انجام نشده',
      h.time ? `ساعت ${h.time}` : 'بدون ساعت',
      linkedGoal ? `متصل به هدف «${String(linkedGoal.title || '').trim().slice(0, 50)}»` : 'بدون هدف مرتبط',
      weakDays.length ? `روزهای ضعیف: ${weakDays.join(' و ')}` : '',
      (!doneToday && best >= 3 && streak === 0) ? 'استمرار قطع شده' : '',
    ].filter(Boolean);
    return '- ' + parts.join(' | ');
  });

  const summaryParts = [
    `تعداد عادت‌های فعال: ${activeHabits.length}`,
    'فهرست عادت‌ها:',
    ...habitLines,
  ];
  if (goalLines.length) {
    summaryParts.push('', 'اهداف فعال (برای پیشنهاد اتصال در صورت نیاز):', ...goalLines);
  }

  return {
    activeCount: activeHabits.length,
    summaryText: summaryParts.join('\n'),
    habitCodes,
    goalCodes,
    codeToHabit,
    codeToGoal,
    tips: [],
  };
}

function openHabitAiCoach() {
  const payload = _buildHabitCoachPayload();
  if (!payload.activeCount) {
    showToast('اول حداقل یک عادت فعال ثبت کن تا تحلیل انجام شود.', 'warning');
    return;
  }
  _habitCoachState = payload;
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  openModal('✨ تحلیل و مربی عادت‌ها', `
    <div class="habit-coach-wrap">
      <div class="habit-coach-intro">
        بر اساس الگوی ۳۰ روز اخیر <strong>${fa(payload.activeCount)} عادت فعال</strong>، نقاط ضعف و ۲ تا ۴ پیشنهاد عملی آماده می‌شود. هیچ تغییری بدون کلیک شما اعمال نمی‌شود.
      </div>
      <div id="habit-coach-status" role="status" class="weekly-brief-status"></div>
      <div id="habit-coach-output" class="habit-coach-output"></div>
    </div>`, [
    { label: '✨ تحلیل عادت‌های من', cls: 'btn-primary', action: '_submitHabitAiCoach(this)' },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

async function _submitHabitAiCoach(button) {
  if (!button || button.disabled || !_habitCoachState) return;
  const status = document.getElementById('habit-coach-status');
  const out = document.getElementById('habit-coach-output');
  if (!status || !out) return;
  const say = (text, color) => { status.textContent = text; status.style.color = color || ''; };
  if (!(await _aiConsent()) || button.disabled || !status.isConnected) return;
  button.disabled = true;
  say('در حال تحلیل الگوی عادت‌ها… چند ثانیه صبر کن.', 'var(--text2)');
  let res = null;
  let body = null;
  try {
    res = await _apiFetch('/api/ai/habit-coach', {
      method: 'POST',
      timeoutMs: 58000,
      body: JSON.stringify({
        summary_text: _habitCoachState.summaryText,
        habit_codes: _habitCoachState.habitCodes,
        goal_codes: _habitCoachState.goalCodes,
      }),
    });
    body = await res.json().catch(() => null);
  } catch (_) {}
  if (!status.isConnected) return;
  button.disabled = false;
  if (!res?.ok || !body || !Array.isArray(body.tips)) {
    const msg = body?.error === 'pii_not_allowed'
      ? 'در متن عادت‌ها شماره تماس شناسایی شد و ارسال متوقف شد.'
      : _goalAiErrorText(body, res ? res.status : 503, 'عادت‌ها را دستی بررسی کن');
    return say(msg, 'var(--red)');
  }
  say('', '');
  _habitCoachState.tips = body.tips;
  const summaryHtml = body.summary ? `<div class="habit-coach-summary">💡 ${escapeHtml(body.summary)}</div>` : '';
  const warnHtml = body.new_numbers
    ? `<div class="weekly-brief-num-warn">⚠️ در پاسخ عددی دیده شد که در آمار ارسالی نبود؛ پیش از اعمال بررسی کن.</div>`
    : '';

  const cardsHtml = body.tips.map((tip, idx) => {
    const h = tip.habit_code ? _habitCoachState.codeToHabit[tip.habit_code] : null;
    const g = tip.suggested_goal_code ? _habitCoachState.codeToGoal[tip.suggested_goal_code] : null;
    let actionBtn = '';
    if (h && tip.action_type === 'set_time' && tip.suggested_time) {
      actionBtn = `<button type="button" class="btn btn-ghost btn-sm habit-coach-apply" onclick="_applyHabitCoachTip(${idx},this)">⏰ اعمال ساعت ${escapeHtml(tip.suggested_time)}</button>`;
    } else if (h && tip.action_type === 'rename_smaller' && tip.suggested_title) {
      actionBtn = `<button type="button" class="btn btn-ghost btn-sm habit-coach-apply" onclick="_applyHabitCoachTip(${idx},this)">✏️ تغییر به «${escapeHtml(tip.suggested_title)}»</button>`;
    } else if (h && tip.action_type === 'link_goal' && g) {
      actionBtn = `<button type="button" class="btn btn-ghost btn-sm habit-coach-apply" onclick="_applyHabitCoachTip(${idx},this)">🎯 اتصال به هدف «${escapeHtml(g.title)}»</button>`;
    }
    return `<article class="habit-coach-card">
      ${h ? `<div class="habit-coach-badge">${escapeHtml(h.icon || '🔥')} ${escapeHtml(h.title)}</div>` : ''}
      <div class="habit-coach-title">${escapeHtml(tip.title)}</div>
      <div class="habit-coach-reason">${escapeHtml(tip.reason)}</div>
      ${actionBtn ? `<div class="habit-coach-actions">${actionBtn}</div>` : ''}
    </article>`;
  }).join('');

  out.innerHTML = `${summaryHtml}${warnHtml}<div class="habit-coach-list">${cardsHtml}</div>`;
}

function _applyHabitCoachTip(index, button) {
  const tip = _habitCoachState?.tips?.[index];
  if (!tip || !tip.habit_code) return;
  const cached = _habitCoachState.codeToHabit?.[tip.habit_code];
  const habit = cached && (_db.habits || []).find(h => String(h.id) === String(cached.id));
  if (!habit) { showToast('عادت پیدا نشد', 'error'); return; }

  let msg = '';
  if (tip.action_type === 'set_time' && tip.suggested_time) {
    habit.time = tip.suggested_time;
    msg = `ساعت عادت روی ${tip.suggested_time} تنظیم شد ✓`;
  } else if (tip.action_type === 'rename_smaller' && tip.suggested_title) {
    habit.title = tip.suggested_title;
    msg = 'عنوان عادت به‌روز شد ✓';
  } else if (tip.action_type === 'link_goal' && tip.suggested_goal_code) {
    const goal = _habitCoachState.codeToGoal?.[tip.suggested_goal_code];
    if (!goal) { showToast('هدف پیدا نشد', 'error'); return; }
    habit.goal_id = +goal.id;
    msg = `عادت به هدف «${goal.title}» وصل شد ✓`;
  } else {
    return;
  }

  habit.updated_at = new Date().toISOString();
  _save();
  if (button) {
    button.disabled = true;
    button.textContent = '✓ اعمال شد';
  }
  if (currentPage === 'habits' && typeof renderHabits === 'function') renderHabits();
  showToast(msg, 'success');
}

// ── خلاصه فوری پرونده مشتری قبل از تماس / جلسه (AI) ──
// نام، نام خانوادگی، نام مجموعه، شماره تلفن و ایمیل روی دستگاه حذف می‌شوند؛ فقط خلاصه بی‌نام با اجازه کاربر می‌رود.

function _sanitizeCustomerBriefText(raw, student) {
  let text = String(raw || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const secrets = [
    [student?.name, student?.lname].filter(Boolean).join(' ').trim(),
    String(student?.name || '').trim(),
    String(student?.lname || '').trim(),
    String(student?.organization_name || '').trim(),
    String(student?.phone || '').trim(),
    String(student?.email || '').trim(),
  ].filter(v => v.length >= 2).sort((a, b) => b.length - a.length);
  for (const token of secrets) {
    text = text.replace(new RegExp(escapeRe(token), 'gi'), 'مشتری');
  }
  // حذف هر شماره موبایل/تلفن، ایمیل یا شماره کارت ۱۶ رقمی از متن یادداشت‌ها
  text = text
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[ایمیل]')
    .replace(/(?:\+?[9۹٩][8۸٨]|[0۰٠]{2}[9۹٩][8۸٨]|[0۰٠])[\s-]*[9۹٩](?:[\s-]*[\d۰-۹٠-٩]){9}/g, '[شماره]')
    .replace(/(?:[\d۰-۹٠-٩][\s-]?){16}/g, '[شماره]');
  return text.replace(/\s+/g, ' ').trim();
}

function _buildCustomerBriefPayload(studentId) {
  const sid = Number(studentId);
  const raw = (_db.students || []).find(x => Number(x.id) === sid);
  if (!raw) return null;
  const clean = (v, max = 180) => _sanitizeCustomerBriefText(v, raw).slice(0, max);
  const canFinance = typeof _teamPerm !== 'function' || _teamPerm('payments');
  const mainCur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const lines = [];

  const stateLabel = typeof customerState === 'function' ? customerState(raw) : (raw.customer_status || 'فعال');
  lines.push(`وضعیت پرونده: ${stateLabel}${raw.customer_category ? ` | دسته‌بندی: ${clean(raw.customer_category, 40)}` : ''}`);
  if (raw.date_jalali) lines.push(`تاریخ ثبت‌نام: ${raw.date_jalali}`);
  if (raw.pinned_note) lines.push(`یادداشت پین‌شده: ${clean(raw.pinned_note, 260)}`);
  if (raw.note) lines.push(`یادداشت پرونده: ${clean(raw.note, 260)}`);
  if (raw.next_activity_date) {
    const cTypes = { call: 'تماس', meeting: 'جلسه', message: 'پیام' };
    lines.push(`پیگیری زمان‌بندی‌شده بعدی: ${cTypes[raw.next_activity_type] || 'تماس'} در تاریخ ${raw.next_activity_date}${raw.next_activity_note ? ' — ' + clean(raw.next_activity_note, 140) : ''}`);
  }

  const contacts = Array.isArray(raw.contact_history) ? raw.contact_history.slice(0, 5) : [];
  if (contacts.length) {
    lines.push('', 'آخرین سوابق ارتباط:');
    contacts.forEach(c => {
      const cTypes = { call: 'تماس', meeting: 'جلسه', message: 'پیام', sale: 'فروش' };
      const dateLbl = typeof studentIsoJalali === 'function' ? studentIsoJalali(c.at) : String(c.at || '').slice(0, 10);
      lines.push(`- ${dateLbl} (${cTypes[c.type] || 'تماس'}): ${clean(c.result, 100)}${c.note ? ' — ' + clean(c.note, 140) : ''}`);
    });
  }

  const sessions = (_db.sessions || [])
    .filter(x => Number(x.student_id) === sid)
    .slice()
    .sort((a, b) => String(b.date_jalali || b.created_at || '').localeCompare(String(a.date_jalali || a.created_at || '')))
    .slice(0, 5);
  if (sessions.length) {
    lines.push('', 'آخرین جلسات/مراجعه‌ها:');
    sessions.forEach(ses => {
      // مقدارهای ذخیره‌شده: like / dislike (_sessionRatingValue). جلسه فیلد done ندارد؛ فقط تاریخ آینده یعنی هنوز برگزار نشده.
      const rating = ses.rating === 'dislike' ? ' [نارضایتی 👎]' : (ses.rating === 'like' ? ' [رضایت 👍]' : '');
      const status = _jalaliKey(ses.date_jalali) > _jalaliToday() ? 'برنامه‌ریزی‌شده' : 'انجام شده';
      const note = clean(ses.note || ses.summary || ses.result || '', 160);
      lines.push(`- ${ses.date_jalali || '—'} (${status}${rating})${note ? ': ' + note : ''}`);
    });
  }

  const openTodos = (_db.todos || [])
    .filter(t => Number(t.student_id) === sid && !t.archived && !t.done)
    .slice(0, 5);
  if (openTodos.length) {
    lines.push('', 'کارهای باز مرتبط با این مشتری:');
    openTodos.forEach(t => {
      lines.push(`- ${clean(t.title, 120)}${t.date_jalali ? ` (تاریخ ${t.date_jalali})` : ''}`);
    });
  }

  if (canFinance) {
    const summary = typeof _studentSummary === 'function' ? _studentSummary(raw) : null;
    const pkgs = (_db.packages || []).filter(p => Number(p.student_id) === sid).slice(-6);
    const payments = (_db.payments || []).filter(p => Number(p.student_id) === sid);
    const pendingCheques = payments.filter(p => p.cheque && Number(p.cheque.status) === 0);
    const bouncedCheques = payments.filter(p => p.cheque && Number(p.cheque.status) === 2);
    const openPayReminders = (_db.reminders || []).filter(r => Number(r.student_id) === sid && !r.done && r.kind === 'payment');

    lines.push('', 'خلاصه مالی:');
    if (pkgs.length) {
      lines.push(`خدمات/پکیج‌ها: ${pkgs.map(p => clean(_customerPackageLabel(p) || 'خدمت', 40)).join('، ')}`);
    } else {
      lines.push('خریدی ثبت نشده است.');
    }
    if (summary) {
      const bal = Number(summary.balance || 0);
      const balText = bal > 0 ? `بدهکار به مبلغ ${bal} ${mainCur}` : bal < 0 ? `بستانکار به مبلغ ${Math.abs(bal)} ${mainCur}` : 'تسویه کامل (مانده 0)';
      lines.push(`جمع پرداختی: ${Number(summary.totalPaid || 0)} ${mainCur} | وضعیت حساب: ${balText}`);
    }
    if (pendingCheques.length) lines.push(`چک در جریان: ${pendingCheques.length} فقره`);
    if (bouncedCheques.length) lines.push(`هشدار چک برگشتی: ${bouncedCheques.length} فقره`);
    if (openPayReminders.length) lines.push(`یادآور پرداخت باز: ${openPayReminders.length} مورد`);
  }

  return {
    studentId: sid,
    canFinance,
    summaryText: lines.join('\n').trim(),
  };
}

async function runCustomerPreCallBrief(studentId, button) {
  if (!button || button.disabled) return;
  const status = document.getElementById('customer-brief-status');
  const out = document.getElementById('customer-brief-output');
  if (!status || !out) return;
  const say = (text, color) => { status.textContent = text; status.style.color = color || ''; };
  if (!(await _aiConsent()) || button.disabled || !status.isConnected) return;
  button.disabled = true;
  say('در حال آماده‌سازی خلاصه پرونده… چند ثانیه صبر کن.', 'var(--text2)');
  try {
    if (typeof _ensureCompleteBusinessParts === 'function') {
      await _ensureCompleteBusinessParts(['sessions', 'todos', 'reminders']);
    }
  } catch (_) {}
  const payload = _buildCustomerBriefPayload(studentId);
  if (!payload || payload.summaryText.length < 20) {
    button.disabled = false;
    return say('اطلاعات کافی در پرونده برای خلاصه‌سازی ثبت نشده است.', 'var(--amber)');
  }
  let res = null;
  let body = null;
  try {
    res = await _apiFetch('/api/ai/customer-brief', {
      method: 'POST',
      timeoutMs: 58000,
      body: JSON.stringify({ summary_text: payload.summaryText }),
    });
    body = await res.json().catch(() => null);
  } catch (_) {}
  if (!status.isConnected) return;
  button.disabled = false;
  if (!res?.ok || !body || !body.overview || !body.opener) {
    const msg = body?.error === 'pii_not_allowed'
      ? 'در متن پرونده شماره تماس یا ایمیل شناسایی شد و ارسال متوقف شد.'
      : _goalAiErrorText(body, res ? res.status : 503, 'پرونده را دستی مرور کن');
    return say(msg, 'var(--red)');
  }
  say('', '');
  const warnHtml = body.new_numbers
    ? `<div class="weekly-brief-num-warn">⚠️ در پاسخ عددی دیده شد که در خلاصه پرونده نبود؛ پیش از تماس بررسی کن.</div>`
    : '';
  const sid = Number(studentId);
  out.innerHTML = `${warnHtml}
    <div class="customer-brief-card">
      <div class="customer-brief-row"><strong>📌 وضعیت کلی:</strong> <span>${escapeHtml(body.overview)}</span></div>
      ${body.open_topic ? `<div class="customer-brief-row"><strong>🔁 موضوع باز:</strong> <span>${escapeHtml(body.open_topic)}</span></div>` : ''}
      ${body.watch_out ? `<div class="customer-brief-row is-warn"><strong>⚠️ نکته حساس:</strong> <span>${escapeHtml(body.watch_out)}</span></div>` : ''}
      <div class="customer-brief-opener"><strong>💬 پیشنهاد شروع تماس:</strong> <span>${escapeHtml(body.opener)}</span></div>
      <div class="customer-brief-actions">
        <button type="button" class="btn btn-ghost btn-sm" onclick="openCustomerMessage(${sid})">💬 پیام به مشتری</button>
        ${typeof _teamCanWriteOwnerStudents === 'function' && _teamCanWriteOwnerStudents() ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openCustomerFollowup(${sid})">📞 ثبت پیگیری</button>` : ''}
      </div>
    </div>`;
  button.textContent = '🔄 خلاصه مجدد';
}

// ── مرور هوشمند پرونده: قول‌های جامانده، موضوع‌های تکراری، فرصت فروش (AI) ──
// چیزی ذخیره نمی‌شود. نتیجه تا بسته شدن برنامه در حافظه می‌ماند تا بعد از ساختن کار دوباره درخواست نرود.
const _customerReviews = new Map();
const _customerReviewKey = sid => `${_sbUser?.id || ''}:${Number(sid)}`;

async function _customerReviewLoad(parts = ['sessions', 'packages', 'todos']) {
  let partial = false;
  try {
    await _ensureCompleteBusinessParts(parts.filter(p => p !== 'todos'));
    if (_sbUser && _sbSession?.token) {
      for (const archived of parts.includes('todos') ? [false, true] : []) {
        for (let page = 0; page < 10 && !_todoPagingState(archived).done; page++) if (!(await _loadTodoPage(archived))) break;
        if (!_todoPagingState(archived).done) partial = true;
      }
      if (!_paginatedCollectionFullyLoaded('sessions')) partial = true;
    }
  } catch (_) { partial = true; }
  return partial;
}

// متن پاک‌شده جلسه‌های یک بازه (after < تاریخ <= until)، تازه‌ترها اول انتخاب و از قدیم به جدید شماره‌گذاری می‌شوند.
const _aiNoteText = (v, student, max) => _sanitizeCustomerBriefText(String(v || '').replace(/==|\*\*|__|`|^#+\s|^\s*[-*]\s(?:\[[ x]\]\s)?/gm, ' '), student).slice(0, max).trim();
function _aiSessionTexts(sid, student, after, until) {
  const all = (_db.sessions || [])
    .filter(x => { const k = _jalaliKey(x.date_jalali); return Number(x.student_id) === Number(sid) && !x._deleted && k > after && k <= until; })
    .sort((a, b) => _jalaliKey(b.date_jalali) - _jalaliKey(a.date_jalali) || Number(b.id) - Number(a.id));
  const picked = [];
  let chars = 0;
  let skipped = 0;
  for (const ses of all) {
    const text = _aiNoteText([ses.title, ses.note, ses.extra_note, ses.achievements && 'دستاورد: ' + ses.achievements].filter(Boolean).join(' — '), student, 900);
    if (!text) continue;
    if (picked.length >= 120 || chars + text.length > 29000) { skipped++; continue; }
    chars += text.length;
    picked.push({ ses, text });
  }
  picked.reverse();
  return {
    sessionIds: picked.map(p => p.ses.id), dates: picked.map(p => p.ses.date_jalali), skipped, chars, rows: picked.map(p => p.ses),
    sessions: picked.map((p, i) => ({ n: i + 1, date: p.ses.date_jalali, text: p.text })),
  };
}

function _buildCustomerReviewPayload(studentId) {
  const sid = Number(studentId);
  const student = (_db.students || []).find(x => Number(x.id) === sid);
  if (!student) return null;
  const clean = (v, max) => _aiNoteText(v, student, max);
  const picked = _aiSessionTexts(sid, student, 0, _jalaliToday());
  const tracked = [];
  picked.rows.slice().reverse().forEach(ses => (ses.followups || []).forEach(f => {
    const t = clean(f?.text, 160);
    if (t) tracked.push(`${t} (${f.done ? 'انجام شد' : 'باز'})`);
  }));
  _studentTodoRows(sid).slice()
    .sort((a, b) => _jalaliKey(_studentTodoDate(b)) - _jalaliKey(_studentTodoDate(a)))
    .slice(0, 60)
    .forEach(t => { const title = clean(t.title, 160); if (title) tracked.unshift(`${title} (${_studentTodoDone(t) ? 'انجام شد' : 'باز'})`); });
  const bought = _teamPerm('payments')
    ? [...new Set((_db.packages || []).filter(p => Number(p.student_id) === sid).map(p => clean(_customerPackageLabel(p), 60)).filter(Boolean))].slice(0, 40)
    : null;
  return {
    ...picked,
    body: {
      sessions: picked.sessions,
      tracked: tracked.slice(0, 120),
      bought,
      services: bought ? _packageTypesList().map(p => clean(p.label, 60)).filter(Boolean).slice(0, 60) : [],
    },
  };
}

function _customerPackageLabel(p) {
  if (p.type_label && (p.invoice_id || p.opening_balance)) return p.type_label;
  const type = _packageTypeDisplayFields(p.type_id);
  return type.type_orphan || type.type_label === '—' ? (p.type_label || p.label || '') : type.type_label;
}

// پنجره جدا: از منوی ستون بُرد، منوی پرونده‌ها و جزئیات مشتری باز می‌شود.
function openCustomerReview(studentId) {
  const sid = Number(studentId);
  const student = (_db.students || []).find(x => Number(x.id) === sid);
  if (!student) return showToast('این فرد پیدا نشد', 'error');
  const saved = _customerReviewHtml(sid);
  const name = escapeHtml(`${student.name || ''} ${student.lname || ''}`.trim());
  openModal(`🔎 مرور ${escapeHtml(META.sessionPlural || 'جلسات')} — ${name}`, `
    <p class="customer-review-note" style="margin-top:0">یادداشت‌ها خوانده می‌شود تا قول‌های جامانده، موضوع‌های تکراری و فرصت‌های فروش پیدا شود. نام و شماره ${name} فرستاده نمی‌شود.</p>
    <button type="button" class="btn btn-primary btn-sm" id="customer-review-run" onclick="runCustomerReview(${sid},this)">${saved ? '🔄 مرور دوباره' : '✨ شروع مرور'}</button>
    <div id="customer-review-status" role="status" class="weekly-brief-status"></div>
    <div id="customer-review-output">${saved}</div>`, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
}

async function runCustomerReview(studentId, button) {
  if (!button || button.disabled) return;
  const sid = Number(studentId);
  const status = document.getElementById('customer-review-status');
  const out = document.getElementById('customer-review-output');
  if (!status || !out) return;
  const say = (text, color) => { status.textContent = text; status.style.color = color || ''; };
  if (!(await _aiConsent()) || button.disabled || !status.isConnected) return;
  button.disabled = true;
  say('در حال خواندن جلسه‌ها… ممکن است تا یک دقیقه طول بکشد.', 'var(--text2)');
  const partial = await _customerReviewLoad();
  if (!status.isConnected) return;
  const payload = _buildCustomerReviewPayload(sid);
  if (!payload || payload.body.sessions.length < 2 || payload.chars < 60) {
    button.disabled = false;
    return say('برای مرور، دست‌کم دو جلسه با یادداشت لازم است.', 'var(--amber)');
  }
  const key = _customerReviewKey(sid);
  let res = null;
  let body = null;
  try {
    res = await _apiFetch('/api/ai/customer-review', { method: 'POST', timeoutMs: 58000, body: JSON.stringify(payload.body) });
    body = await res.json().catch(() => null);
  } catch (_) {}
  const ok = res?.ok && Array.isArray(body?.promises) && Array.isArray(body?.repeats) && Array.isArray(body?.opportunities);
  if (ok) _customerReviews.set(key, { ...body, partial, sessionIds: payload.sessionIds, dates: payload.dates, skipped: payload.skipped });
  if (!status.isConnected) return; // پرونده بسته شده؛ نتیجه با باز شدن دوباره دیده می‌شود
  button.disabled = false;
  if (!ok) {
    return say(body?.error === 'pii_not_allowed'
      ? 'در یادداشت‌ها شماره تماس یا ایمیل پیدا شد و ارسال متوقف شد.'
      : _goalAiErrorText(body, res ? res.status : 503, 'جلسه‌ها را دستی مرور کن'), 'var(--red)');
  }
  say('', '');
  button.textContent = '🔄 مرور دوباره';
  out.innerHTML = _customerReviewHtml(sid);
}

function _customerReviewHtml(studentId) {
  const sid = Number(studentId);
  const r = _customerReviews.get(_customerReviewKey(sid));
  if (!r) return '';
  const openTitles = new Set(_studentTodoRows(sid).map(t => _tpSearchNormalize(_tpTaskTitleWithoutCustomer(t.title, sid) || t.title)));
  const source = item => {
    const id = Number(r.sessionIds[item.session - 1]);
    return `<button type="button" class="customer-review-quote" onclick="openSessionDetail(${id})" title="باز کردن جلسه"><b>${fa(DateService.disp(r.dates[item.session - 1]))}</b> «${escapeHtml(item.quote)}»</button>`;
  };
  const make = (kind, item, i) => openTitles.has(_tpSearchNormalize(item.task))
    ? '<span class="customer-review-made">✓ کارش ساخته شده</span>'
    : `<button type="button" class="btn btn-ghost btn-sm" onclick="customerReviewAddTodo(${sid},'${kind}',${i})">＋ کار بساز</button>`;
  const row = (item, tag, sources, action) => `<div class="customer-review-item">
      <div class="customer-review-text">${tag ? `<span class="customer-review-tag">${tag}</span> ` : ''}${escapeHtml(item.text)}</div>
      ${sources}${action ? `<div class="customer-review-action">${action}</div>` : ''}</div>`;
  const group = (title, rows) => rows.length ? `<div class="customer-review-group"><h4>${title}</h4>${rows.join('')}</div>` : '';
  const body = group('🤝 قول‌هایی که شاید جا مانده', r.promises.map((x, i) => row(x, x.who === 'customer' ? 'قول مشتری' : 'قول تو', source(x), make('promises', x, i))))
    + group('🔁 موضوع‌های تکراری', r.repeats.map(x => row(x, `در ${fa(x.evidence.length)} جلسه`, x.evidence.map(source).join(''), '')))
    + group('💡 فرصت فروش', r.opportunities.map((x, i) => row(x, '', source(x), make('opportunities', x, i))));
  const notes = [
    `${fa(r.sessionIds.length)} جلسه خوانده شد${r.skipped > 0 ? `؛ ${fa(r.skipped)} جلسه قدیمی‌تر نه` : ''}.`,
    r.partial || _isTeamGuest() ? 'همه کارها یا جلسه‌ها در دسترس نبود؛ شاید برای بعضی موردها قبلاً کار ثبت شده باشد.' : '',
    r.new_numbers ? '⚠️ در متن عددی هست که در یادداشت‌ها نبود؛ با جمله اصلی مقایسه کن.' : '',
  ].filter(Boolean).join(' ');
  return `<div class="customer-review">${body || '<div class="customer-review-empty">مورد روشنی پیدا نشد که جا مانده باشد.</div>'}<div class="customer-review-note">${notes}</div></div>`;
}

// فقط فرم «کار جدید» را پر می‌کند؛ تاریخ و ذخیره با کاربر است.
async function customerReviewAddTodo(studentId, kind, index) {
  const item = _customerReviews.get(_customerReviewKey(studentId))?.[kind]?.[index];
  if (!item) return;
  await _studentAddTodo(Number(studentId));
  const input = document.getElementById('todo-quick');
  if (!input) return;
  input.value = item.task;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

// ── مرور دوره ارزیابی (AI): دستاوردها، جمع‌بندی و قدم‌های بعدی ──
// پیش‌نویس در حافظه می‌ماند؛ فقط «ثبت در این دوره» در جمع‌بندی و اقدام بعدی همان دوره می‌نویسد.
function _evalReviewFind(formId, periodIdx) {
  const sid = _studentIdForForm(formId);
  if (sid == null) return null;
  const forms = loadEvalForms(sid);
  const form = forms.find(f => +f.id === +formId);
  const period = form?.periods?.[periodIdx];
  return period ? { sid, forms, form, period, key: _evalAiKey(formId, period.id) } : null;
}

function _buildEvalReviewPayload(formId, periodIdx, coachNote) {
  const found = _evalReviewFind(formId, periodIdx);
  const student = found && (_db.students || []).find(x => Number(x.id) === Number(found.sid));
  if (!student) return null;
  const { form, period } = found;
  const clean = (v, max) => _aiNoteText(v, student, max);
  // دوره بسته تا تاریخ خودش (با همان روز) و از روز بعد از پایان دوره قبلی است؛ مثل _matchPeriodForDate.
  const end = period.date ? Math.min(_jalaliKey(period.date), _jalaliToday()) : _jalaliToday();
  const earlier = _evalPreviousPeriod(form, period);
  const picked = _aiSessionTexts(found.sid, student, earlier ? _jalaliKey(earlier.date) : 0, end);
  const value = (p, field, row) => { const v = p?.[field]?.[row.id]; return v === undefined || v === '' ? null : v; };
  const rows = _isImportedEvalForm(form) ? [] : (form.rows || []).map(row => {
    const type = row.type || 'score';
    const label = clean(row.label, 80);
    const note = clean(value(period, 'notes', row), 160);
    if (type === 'checklist') return `${label}: ${value(period, 'checks', row) ? 'انجام شد' : 'انجام نشده'}`;
    if (type !== 'score') return note || value(period, 'targets', row) ? `${label}: ${[note, clean(value(period, 'targets', row), 120)].filter(Boolean).join(' — ')}` : '';
    const now = value(period, 'scores', row);
    const before = value(earlier, 'scores', row);
    const target = value(period, 'targets', row);
    if (now === null && before === null && target === null && !note) return '';
    return `${label}: ${now === null ? 'امتیاز این دوره ثبت نشده' : `${now} از ${row.maxScore}`}${before === null ? '' : `؛ دوره قبل ${before}`}${target === null ? '' : `؛ هدف ${target}`}${note ? '؛ ' + note : ''}`;
  }).filter(Boolean);
  return {
    ...picked,
    body: {
      sessions: picked.sessions,
      coach_note: clean(coachNote, 2000),
      rows,
      form_text: _isImportedEvalForm(form) && period.form_content !== form.source_case_form_content ? clean(period.form_content, 3000) : '',
      previous_actions: clean(earlier?.actions, 1200),
    },
  };
}

async function runEvalReview(formId, periodIdx, button) {
  const found = _evalReviewFind(formId, periodIdx);
  const status = document.getElementById('eval-ai-status');
  const note = document.getElementById('eval-ai-note');
  if (!found || !status || !note || button.disabled) return;
  const say = (text, color) => { status.textContent = text; status.style.color = color || ''; };
  if (!(await _aiConsent()) || button.disabled || !status.isConnected) return;
  const draft = _evalAiDraft(found.key);
  draft.note = note.value.trim();
  button.disabled = true;
  say('در حال خواندن جلسه‌های این دوره… ممکن است تا یک دقیقه طول بکشد.', 'var(--text2)');
  const partial = await _customerReviewLoad(['sessions']);
  const payload = _buildEvalReviewPayload(formId, periodIdx, draft.note);
  if (!payload || (payload.chars < 40 && payload.body.coach_note.length < 20)) {
    button.disabled = false;
    return say('جلسه‌ای با یادداشت در این دوره نیست. چند جمله درباره تغییرهایش بنویس یا بگو.', 'var(--amber)');
  }
  let res = null;
  let body = null;
  try {
    res = await _apiFetch('/api/ai/eval-review', { method: 'POST', timeoutMs: 58000, body: JSON.stringify(payload.body) });
    body = await res.json().catch(() => null);
  } catch (_) {}
  const ok = res?.ok && body?.summary && Array.isArray(body.next_steps) && Array.isArray(body.achievements);
  if (ok) draft.result = { ...body, partial, sessionIds: payload.sessionIds, dates: payload.dates, skipped: payload.skipped };
  if (!status.isConnected) return; // با باز شدن دوباره همین دوره دیده می‌شود
  button.disabled = false;
  if (!ok) {
    return say(body?.error === 'pii_not_allowed'
      ? 'در متن‌ها شماره تماس یا ایمیل پیدا شد و ارسال متوقف شد.'
      : _goalAiErrorText(body, res ? res.status : 503, 'جمع‌بندی را دستی بنویس'), 'var(--red)');
  }
  say('', '');
  document.getElementById('eval-ai-output').innerHTML = _evalReviewHtml(formId, periodIdx, found.key);
}

function _evalReviewHtml(formId, periodIdx, key) {
  const r = _evalAiDraft(key).result;
  if (!r) return '';
  const quote = a => a.session === 0
    ? `<div class="customer-review-quote is-static"><b>گفته خودت</b> «${escapeHtml(a.quote)}»</div>`
    : `<button type="button" class="customer-review-quote" onclick="openSessionDetail(${Number(r.sessionIds[a.session - 1])})" title="باز کردن جلسه"><b>${fa(DateService.disp(r.dates[a.session - 1]))}</b> «${escapeHtml(a.quote)}»</button>`;
  const notes = [
    `${fa(r.sessionIds.length)} جلسه خوانده شد${r.skipped > 0 ? `؛ ${fa(r.skipped)} جلسه قدیمی‌تر نه` : ''}.`,
    r.partial ? 'همه جلسه‌ها در دسترس نبود.' : '',
    r.new_numbers ? '⚠️ در متن عددی هست که در یادداشت‌ها نبود؛ پیش از ثبت بررسی کن.' : '',
  ].filter(Boolean).join(' ');
  return `<div class="customer-review">
    ${r.achievements.length ? `<div class="customer-review-group"><h4>🌱 دستاوردها و تغییرها</h4>${r.achievements.map((a, i) => `<div class="customer-review-item">
      <label class="eval-ai-check"><input type="checkbox" data-eval-ai-ach="${i}" checked> <span>${escapeHtml(a.text)}</span></label>${quote(a)}</div>`).join('')}</div>` : ''}
    <div class="customer-review-group"><h4>📝 جمع‌بندی</h4><textarea class="form-textarea" id="eval-ai-summary" rows="4" data-no-voice>${escapeHtml(r.summary)}</textarea></div>
    <div class="customer-review-group"><h4>🎯 قدم‌های بعدی</h4><textarea class="form-textarea" id="eval-ai-steps" rows="${Math.max(3, r.next_steps.length + 1)}" data-no-voice>${escapeHtml(r.next_steps.map(s => '• ' + s).join('\n'))}</textarea></div>
    <div class="customer-review-note">${notes} پیش از ثبت می‌توانی متن‌ها را عوض کنی.</div>
    <button type="button" class="btn btn-primary btn-sm" onclick="applyEvalReview(${Number(formId)},${Number(periodIdx)})">✓ ثبت در این دوره</button></div>`;
}

function applyEvalReview(formId, periodIdx) {
  const found = _evalReviewFind(formId, periodIdx);
  const draft = found && _evalAiDraft(found.key);
  const summary = document.getElementById('eval-ai-summary');
  const steps = document.getElementById('eval-ai-steps');
  if (!draft?.result || !summary || !steps) return;
  const picked = [...document.querySelectorAll('[data-eval-ai-ach]:checked')].map(el => draft.result.achievements[Number(el.dataset.evalAiAch)]?.text).filter(Boolean);
  const text = [summary.value.trim(), picked.length ? 'دستاوردها:\n' + picked.map(t => '• ' + t).join('\n') : ''].filter(Boolean).join('\n\n');
  // نوشته قبلی مربی پاک نمی‌شود؛ متن تازه زیر آن می‌آید.
  const join = (old, next) => [String(old || '').trim(), next].filter(Boolean).join('\n\n');
  found.period.summary = join(found.period.summary, text);
  found.period.actions = join(found.period.actions, steps.value.trim());
  _evalSaveByKey(evalFindKey(formId), found.forms);
  _evalAiDrafts.delete(found.key);
  const box = document.getElementById('eval-table-container');
  if (box) {
    box.innerHTML = buildEvalTable(found.form, periodIdx, found.sid);
    box.querySelectorAll('.jdate').forEach(el => attachJalaliDatePicker(el));
    document.getElementById('eval-coach-section')?.scrollIntoView({ block: 'nearest' });
  }
  showToast('جمع‌بندی و قدم‌های بعدی در این دوره ثبت شد ✓', 'success');
}

// ── ۱) خواندن لیست قیمت از عکس (AI) برای پنجره ورود و آپدیت کاتالوگ ──────────
async function pickCatalogImageForImport(button) {
  if (!button || button.disabled) return;
  const statusEl = document.getElementById('svc-import-ai-status');
  const say = (text, color) => { if (statusEl) { statusEl.textContent = text; statusEl.style.color = color || ''; } };
  const [file] = await _choosePhotos(false);
  if (!file || !button.isConnected) return;
  if (!(await _aiConsent()) || !button.isConnected) return;
  button.disabled = true;
  say('در حال آماده‌سازی عکس لیست قیمت…', 'var(--text2)');
  let image = '';
  try {
    image = await _shrinkPhoto(file);
  } catch (err) {
    button.disabled = false;
    return say(err?.message || 'عکس نامعتبر یا بیش از حد بزرگ است.', 'var(--red)');
  }
  if (!button.isConnected) return;
  const started = Date.now();
  say('📷 در حال خواندن عکس لیست قیمت… چند ثانیه صبر کن.', 'var(--text2)');
  const clock = setInterval(() => {
    if (statusEl && statusEl.isConnected) {
      statusEl.textContent = `📷 در حال خواندن عکس لیست قیمت… ${fa(Math.round((Date.now() - started) / 1000))} ثانیه`;
    }
  }, 1000);
  const result = await _aiJob('/catalog-from-image', { image }, () => button.isConnected);
  clearInterval(clock);
  if (!button.isConnected) return;
  button.disabled = false;
  if (!result.ok || !Array.isArray(result.body?.items) || !result.body.items.length) {
    const code = result.body?.error;
    const msg = code === 'not_a_price_list' ? 'این عکس شبیه لیست قیمت یا جدول کالا و خدمات نیست.'
      : code === 'no_catalog_items' ? 'قلم خوانایی در این عکس پیدا نشد.'
      : _goalAiErrorText(result.body, result.status, 'فایل اکسل را وارد کن یا دستی بنویس');
    return say(msg, 'var(--red)');
  }
  const mainCur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const rialToToman = result.body.currency === 'rial' && mainCur === 'تومان';
  const rows = [['نام', 'قیمت', 'واحد', 'نوع', 'کد']];
  for (const it of result.body.items) {
    const rawP = Number(it.price || 0);
    const price = rialToToman && rawP > 0 ? Math.round(rawP / 10) : rawP;
    const kindFa = it.kind === 'service' ? 'خدمت' : (it.kind === 'product' ? 'کالا' : '');
    rows.push([it.name || '', price || '', it.unit || '', kindFa, it.sku || '']);
  }
  PKG_TYPES = await window.api.packageTypes.getAll();
  // واحد پول عکس همین بالا تبدیل شده؛ فایل قبلی هم نباید با نتیجه عکس قاطی شود.
  _svcImportRaw = [];
  _svcImportMap = null;
  _svcImportRows = _svcImportFromRows(rows);
  renderServicesImportPreview('عکس لیست قیمت (AI)');
  say(
    `✓ ${fa(result.body.items.length)} قلم از عکس استخراج شد${rialToToman ? ' (مبالغ ریالی به تومان تبدیل شد)' : ''}. پیش‌نمایش پایین را بررسی کن و «اعمال تغییرات» را بزن.`,
    'var(--green)'
  );
}

// عکس لیست قیمت که در دستیار هوشمند خوانده شده: مودال ورود گروهی کالا باز و پیش‌نمایش پر می‌شود.
async function openCatalogFromPhoto({ items, unit }) {
  if (!Array.isArray(items) || !items.length) return false;
  await _tpEnsureChunk('app-finance.js');
  openServicesBulkImport();
  const mainCur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const rialToToman = unit === 'rial' && mainCur === 'تومان';
  const tomanToRial = unit === 'toman' && mainCur === 'ریال';
  const rows = [['نام', 'قیمت', 'واحد', 'نوع', 'کد']];
  for (const it of items) {
    const rawP = Number(it.price || 0);
    const price = rialToToman && rawP > 0 ? Math.round(rawP / 10) : tomanToRial && rawP > 0 ? Math.round(rawP * 10) : rawP;
    const kindFa = it.kind === 'service' ? 'خدمت' : (it.kind === 'product' ? 'کالا' : '');
    rows.push([it.name || '', price || '', it.unit || '', kindFa, it.sku || '']);
  }
  PKG_TYPES = await window.api.packageTypes.getAll();
  _svcImportRaw = [];
  _svcImportMap = null;
  _svcImportRows = _svcImportFromRows(rows);
  renderServicesImportPreview('عکس لیست قیمت (دستیار هوشمند)');
  return true;
}

// ── ۲) مشاور هوشمند قیمت‌گذاری و سودآوری کاتالوگ (AI — کاملاً بدون نام مشتری/تأمین‌کننده) ──
let _catalogAdvisorState = { tips: [], codeMap: new Map() };

function _sanitizeCatalogItemLabel(raw) {
  return String(raw || '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '')
    .replace(/(?:\+98|0098|0)[\s-]*[9۹][\s-\d۰-۹٠-٩]{9,13}/g, '')
    .replace(/\s+/g, ' ').trim().slice(0, 80);
}

function _buildCatalogAdvisorPayload() {
  const types = Array.isArray(PKG_TYPES) && PKG_TYPES.length ? PKG_TYPES : (_db.package_types || []);
  const mainCur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const lastBuys = _moduleEnabled('suppliers') && typeof _lastPurchasePrices === 'function'
    ? _lastPurchasePrices() : new Map();
  const policy = typeof _financePolicy === 'function' ? _financePolicy() : undefined;
  const minMargin = policy?.min_margin_pct;

  const salesMap = new Map();
  for (const pkg of (_db.packages || [])) {
    if (!pkg || pkg.deleted_at || pkg.voided || pkg.status === 'void') continue;
    const key = String(pkg.type_id ?? '');
    if (!key) continue;
    const prev = salesMap.get(key) || { count: 0, total: 0 };
    if (!pkg.sale_return) prev.count += 1;
    prev.total += Number(pkg.total_amount || 0) - Number(pkg.tax_amount || 0);
    salesMap.set(key, prev);
  }

  const enriched = types.map(pt => {
    const price = _pkgTypePrice(pt.price);
    const buy = lastBuys.get(String(pt.id))?.price || 0;
    const marginPct = price > 0 && buy > 0 ? Math.round(profitOnCostPct(price, buy)) : null;
    const stat = salesMap.get(String(pt.id)) || { count: 0, total: 0 };
    const priority = (marginPct != null && marginPct < (policyMinMarginFor(policy, pt.category) ?? 15) ? 1000 : 0) + stat.count * 10 + (buy > 0 ? 5 : 0) + (price > 0 ? 1 : 0);
    return { pt, price, buy, marginPct, stat, priority };
  }).sort((a, b) => b.priority - a.priority).slice(0, 40);

  const codeMap = new Map();
  const itemCodes = [];
  const lines = [
    `ارز اصلی: ${mainCur} | تعداد کل اقلام: ${types.length}${minMargin != null ? ` | حداقل سود هدف: ${minMargin}%` : ''}`,
    'فهرست اقلام (بدون نام مشتری و تأمین‌کننده):',
  ];
  enriched.forEach((row, idx) => {
    const code = 'P' + (idx + 1);
    codeMap.set(code, row.pt);
    itemCodes.push(code);
    const kind = typeof _pkgTypeItemKindLabel === 'function' ? _pkgTypeItemKindLabel(row.pt.item_kind) : '';
    const parts = [
      `${code}: ${_sanitizeCatalogItemLabel(row.pt.label) || 'قلم'}`,
      kind ? `(${kind})` : '',
      `قیمت فروش: ${row.price}`,
      row.buy > 0 ? `آخرین خرید: ${row.buy}` : '',
      row.marginPct != null ? `سود روی خرید: ${row.marginPct}%` : '',
      `تعداد فروش: ${row.stat.count}`,
    ].filter(Boolean);
    lines.push('- ' + parts.join(' | '));
  });

  return { summaryText: lines.join('\n').trim(), itemCodes, codeMap, count: enriched.length };
}

async function openCatalogAiAdvisor() {
  if (typeof _canViewFinanceMargin === 'function' && !_canViewFinanceMargin()) {
    showToast('برای تحلیل قیمت‌گذاری نیاز به دسترسی مالی دارید', 'error');
    return;
  }
  PKG_TYPES = await window.api.packageTypes.getAll();
  if (!PKG_TYPES.length) {
    showToast('ابتدا چند کالا یا خدمت ثبت کنید', 'error');
    return;
  }
  _catalogAdvisorState = { tips: [], codeMap: new Map() };
  openModal('✨ مشاور هوشمند قیمت‌گذاری و سودآوری', `
    <div class="habit-coach-wrap">
      <div class="habit-coach-intro">
        فقط نام اقلام، قیمت فروش، آخرین قیمت خرید و تعداد فروش (<strong>بدون هیچ نام مشتری یا تأمین‌کننده</strong>) بررسی می‌شود و ۳ تا ۵ پیشنهاد عملی با امکان اعمال یک‌کلیک ارائه می‌گردد.
      </div>
      <div id="catalog-advisor-status" class="weekly-brief-status" role="status"></div>
      <div id="catalog-advisor-output"></div>
    </div>
  `, [
    { label: '✨ شروع تحلیل کاتالوگ', cls: 'btn-primary', action: 'runCatalogAiAdvisor(this)' },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ], { fullPage: true });
}

async function runCatalogAiAdvisor(button) {
  if (!button || button.disabled) return;
  const status = document.getElementById('catalog-advisor-status');
  const out = document.getElementById('catalog-advisor-output');
  if (!status || !out) return;
  const say = (text, color) => { status.textContent = text; status.style.color = color || ''; };
  if (!(await _aiConsent()) || button.disabled || !status.isConnected) return;
  button.disabled = true;
  say('✨ در حال تحلیل قیمت‌گذاری و سودآوری کاتالوگ… چند ثانیه صبر کن.', 'var(--text2)');
  const payload = _buildCatalogAdvisorPayload();
  let res = null;
  let body = null;
  try {
    res = await _apiFetch('/api/ai/catalog-advisor', {
      method: 'POST',
      timeoutMs: 58000,
      body: JSON.stringify({ summary_text: payload.summaryText, item_codes: payload.itemCodes }),
    });
    body = await res.json().catch(() => null);
  } catch (_) {}
  if (!status.isConnected) return;
  button.disabled = false;
  if (!res?.ok || !body || !Array.isArray(body.tips) || !body.tips.length) {
    const msg = body?.error === 'pii_not_allowed'
      ? 'در نام یکی از اقلام شماره تماس یا ایمیل وجود دارد؛ لطفاً آن را اصلاح کنید.'
      : _goalAiErrorText(body, res ? res.status : 503, 'قیمت‌ها را دستی مرور کن');
    return say(msg, 'var(--red)');
  }
  say('', '');
  _catalogAdvisorState = { tips: body.tips, codeMap: payload.codeMap };
  const cur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const catMeta = {
    margin: ['⚠️ اصلاح سود', 'is-danger'],
    star: ['⭐ ستاره فروش', 'is-ok'],
    slow: ['🐢 کم‌فروش / راکد', 'is-warn'],
    bundle: ['🎁 پکیج و سیاست', ''],
  };
  const cards = body.tips.map((tip, idx) => {
    const [catLbl, catCls] = catMeta[tip.category] || ['💡 پیشنهاد', ''];
    const targetPt = tip.item_code ? payload.codeMap.get(tip.item_code) : null;
    const canApply = targetPt && tip.suggested_price > 0 && tip.suggested_price !== _pkgTypePrice(targetPt.price);
    return `<div class="habit-coach-card">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <span class="habit-coach-badge ${catCls}">${catLbl}</span>
        ${targetPt ? `<span style="font-size:11.5px;font-weight:700;color:var(--text)">${escapeHtml(targetPt.label)}</span>` : ''}
      </div>
      <div class="habit-coach-title">${escapeHtml(tip.title)}</div>
      <div class="habit-coach-reason">${escapeHtml(tip.reason)}</div>
      ${canApply ? `<div class="habit-coach-actions">
        <button type="button" class="btn btn-ghost btn-sm habit-coach-apply" onclick="applyCatalogAdvisorPrice(${idx}, this)">
          ✓ اعمال قیمت ${fmt(tip.suggested_price)} ${escapeHtml(cur)} (به‌جای ${fmt(_pkgTypePrice(targetPt.price))})
        </button>
      </div>` : ''}
    </div>`;
  }).join('');

  out.innerHTML = `
    ${body.summary ? `<div class="habit-coach-summary">${escapeHtml(body.summary)}</div>` : ''}
    <div class="habit-coach-list">${cards}</div>`;
  button.textContent = '🔄 تحلیل مجدد';
}

async function applyCatalogAdvisorPrice(index, button) {
  const tip = _catalogAdvisorState.tips?.[index];
  const pt = tip?.item_code ? _catalogAdvisorState.codeMap?.get(tip.item_code) : null;
  if (!tip || !pt || !(tip.suggested_price > 0)) return;
  if (typeof _recordCatalogBulkUndo === 'function') {
    _recordCatalogBulkUndo('پیشنهاد قیمت AI', [pt.id]);
  }
  await window.api.packageTypes.update({ id: pt.id, price: tip.suggested_price, price_source: 'پیشنهاد AI' });
  pt.price = tip.suggested_price;
  try { await _syncToServer(); } catch (_) {}
  PKG_TYPES = await window.api.packageTypes.getAll();
  if (button) {
    button.disabled = true;
    button.textContent = '✓ قیمت جدید اعمال شد';
  }
  showToast(`قیمت «${pt.label}» به ${fmt(tip.suggested_price)} به‌روزرسانی شد ✓`, 'success');
  if (currentPage === 'suppliers' && typeof _suppliersTab !== 'undefined' && _suppliersTab === 'catalog' && typeof renderSuppliers === 'function') {
    await renderSuppliers(typeof currentSuppliersSearch === 'function' ? currentSuppliersSearch() : '');
  }
}

// ── ثبت چک با عکس یا متن پیامک صیاد ─────────────────────────────────────────
// خروجی فقط همان فرم چک دریافتی/پرداختی را پیش‌پر می‌کند؛ ذخیره همیشه با کاربر است.
let _chequeCapture = null; // { data, text, busy }

// پیامک در همین دستگاه خوانده می‌شود. هر چه مبهم باشد خالی می‌ماند تا کاربر وارد کند.
// نرمال‌سازی و نام بانک‌ها از app-banksms.js می‌آید.
function _parseIranianChequeSms(text, accountCurrency = 'تومان') {
  let body = _bankSmsNormalize(text).replace(/تومن/g, 'تومان');
  const notes = [];

  // شماره کارت هم ۱۶ رقم است؛ با برچسب «کارت» کنار گذاشته می‌شود.
  const ids = [...body.matchAll(/(?<!\d)(?:\d{16}|\d{4}([ -])\d{4}\1\d{4}\1\d{4})(?!\d)/g)].filter(match =>
    !/کارت[^\d\n]{0,12}$/.test(body.slice(Math.max(0, match.index - 25), match.index)));
  const labelled = ids.filter(match => /صیاد|شناسه/.test(body.slice(Math.max(0, match.index - 25), match.index)));
  const found = [...new Set((labelled.length ? labelled : ids).map(match => match[0].replace(/\D/g, '')))];
  const sayad_id = found[0] || '';
  if (found.length > 1) notes.push('در متن بیش از یک شناسه صیادی بود؛ هر بار متن یک چک را بچسبان.');
  body = body.replace(/(?<!\d)(?:\d{16}|\d{4}([ -])\d{4}\1\d{4}\1\d{4})(?!\d)/g, ' # ');

  const serial = (body.match(/سریال(?: ?چک)?\s*:?\s*(\d[\d/-]{2,20})/) || [])[1] || '';

  const dates = [];
  let end = 0;
  for (const match of body.matchAll(/(?<!\d)(1[34]\d{2})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/g)) {
    const label = body.slice(Math.max(end, match.index - 30), match.index);
    end = match.index + match[0].length;
    const [y, m, d] = match.slice(1, 4).map(Number);
    if (m < 1 || m > 12 || d < 1 || d > jMonthLength(y, m)) continue;
    // تاریخِ کنار ساعت یا برچسب «ثبت/صدور» زمان ارسال پیامک است، نه سررسید؛
    // «تا تاریخ …» هم در استعلام اعتبار صادرکننده، روز استعلام است.
    const due = /سر ?رسید/.test(label);
    if (!due && (/^[\s_،-]*(?:ساعت\s*)?\d{1,2}:\d{2}/.test(body.slice(end)) ||
        /(?:ثبت|صدور|ارسال|استعلام|تایید|تأیید)[\s:]*$|(?<![آ-ی])تا\s+تاریخ[\s:]*$/.test(label))) continue;
    dates.push({
      value: [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('/'),
      score: due ? 2 : /تاریخ|مورخ/.test(label) ? 1 : 0,
    });
  }
  const topDate = Math.max(...dates.map(row => row.score));
  const dueDates = [...new Set(dates.filter(row => row.score === topDate).map(row => row.value))];
  const due_date = dueDates.length === 1 ? dueDates[0] : '';
  if (dueDates.length > 1) notes.push('چند تاریخ در متن بود و سررسید معلوم نشد.');
  const plain = body.replace(/(?<!\d)1[34]\d{2}[/.-]\d{1,2}[/.-]\d{1,2}(?!\d)/g, ' # ');

  const amounts = [];
  end = 0;
  for (const match of plain.matchAll(/(?<![\d*,./])(\d{1,3}(?:[,./]\d{3})+|\d+(?:\.\d+)?)(?![\d*])\s*(هزار|میلیون|میلیارد)?\s*(ریال|تومان)?/g)) {
    const label = plain.slice(Math.max(end, match.index - 25), match.index);
    end = match.index + match[0].length;
    if (/مانده|موجودی|کارمزد/.test(label)) continue;
    const scale = { 'هزار': 1e3, 'میلیون': 1e6, 'میلیارد': 1e9 }[match[2]] || 1;
    const score = (/مبلغ[^\d]*$/.test(label) ? 2 : 0) + (match[3] ? 1 : 0);
    if (!score) continue;
    // «۵۰ میلیون و ۵۰۰ هزار» نصفه خوانده نشود.
    const compound = scale > 1 && /^\s*و\s*\d/.test(plain.slice(end));
    const value = compound ? 0 : Math.round(scale > 1
      ? Number(match[1].replace(/,/g, '').replace('/', '.')) * scale
      : Number(/^\d+\.\d{1,2}$/.test(match[1]) ? match[1] : match[1].replace(/\D/g, '')));
    amounts.push({ value: value >= 1000 && value <= 1e15 ? value : 0, score,
      unit: match[3] === 'ریال' ? 'rial' : match[3] ? 'toman' : '' });
    if (compound) break;
  }
  const topAmount = Math.max(...amounts.map(row => row.score));
  const best = amounts.filter(row => row.score === topAmount);
  const same = best.length > 0 && best.every(row => row.value === best[0].value && row.unit === best[0].unit);
  if (best.length > 1 && !same) notes.push('چند مبلغ در متن بود و مبلغ چک معلوم نشد.');
  const amount_raw = same ? best[0].value : 0;
  const rial = /ریال/.test(plain);
  const toman = /تومان/.test(plain);
  let amount_unit = (same && best[0].unit) || (rial === toman ? 'unknown' : rial ? 'rial' : 'toman');
  // پیامک‌های ثبت، تأیید و انتقال 4040701701 واحد را نمی‌نویسند، ولی مبلغ صیاد به ریال است.
  if (amount_raw && sayad_id && !rial && !toman &&
      /شناسه چک\s*:|با موفقیت (?:ثبت|تایید|تأیید|منتقل)|جهت (?:ثبت|تایید|تأیید|انتقال) ارسال/.test(body.replace(/\s+/g, ' '))) {
    amount_unit = 'rial';
    notes.push('پیامک صیاد واحد مبلغ را ننوشته بود؛ طبق روال این سامانه ریال در نظر گرفته شد.');
  }
  if (!amount_raw && !due_date && /اطلاعات صادر ?کننده|در وضعیت (?:سفید|زرد|نارنجی|قهوه|قرمز)/.test(body)) {
    notes.push('این پیامک استعلام اعتبار صادرکننده است و مبلغ و سررسید چک را ندارد.');
  }

  const banks = BANK_SMS_NAMES.map(name => ({ name, at: body.search(new RegExp(
    (name === 'پست بانک' ? '' : 'بانک ?') + name + '(?![\\u0600-\\u06FF])')) }))
    .filter(row => row.at >= 0).sort((a, b) => a.at - b.at);
  const party = (body.match(/(?:صادر ?کننده|صاحب حساب|ذی ?نفع|گیرنده|در وجه)\s*:\s*([^\n\d#،,.:]{3,60})/) ||
    body.match(/متعلق به\s+([^\n\d#،,.:]{3,60}?)\s+می ?باشد/) ||
    // فهرست گیرندگان فقط وقتی یک نام کامل دارد؛ صیاد گاهی نام را کوتاه می‌کند (مثل «ا.نام»).
    body.match(/(?:گیرندگان|دارندگان) چک\s*:\s*([^\n\d#،,.:]{3,60})(?=\n|$)/) || [])[1] || '';
  const incoming = /به نام شما|در وجه شما|به شما (?:انتقال|منتقل|واگذار)/.test(body);
  const outgoing = /توسط شما|از حساب شما|از سوی شما|چک شما/.test(body);
  const data = {
    sayad_id, serial, amount_raw, amount_unit, due_date, bank: banks[0]?.name || '',
    party_name: /شما/.test(party) ? '' : party.trim(),
    direction_hint: incoming === outgoing ? 'unknown' : incoming ? 'in' : 'out',
    confidence: sayad_id && amount_raw && due_date && amount_unit !== 'unknown' && !notes.length ? 'high' : 'medium',
    notes,
  };
  return { ...data, amount: _chequeCaptureAmount(data, accountCurrency).amount,
    warnings: _chequeCaptureWarnings(data, accountCurrency) };
}

// همان قاعده سرور (aiChequeTools)، تا با عوض کردن واحد در پیش‌نمایش مبلغ دوباره حساب شود.
function _chequeCaptureAmount({ amount_raw: raw, amount_unit: unit }, currency) {
  if (!raw) return { amount: 0, warning: 'مبلغ خوانده نشد؛ دستی وارد کن.' };
  if (currency === 'ریال') {
    if (unit === 'rial') return { amount: raw, warning: '' };
    if (unit === 'toman') return { amount: Math.round(raw * 10), warning: 'مبلغ روی چک به تومان بود و به ریال تبدیل شد.' };
    return { amount: raw, warning: 'واحد مبلغ معلوم نبود؛ ریال یا تومان بودن آن را بررسی کن.' };
  }
  if (currency !== 'تومان') return { amount: 0, warning: `ارز اصلی حساب «${currency}» است؛ مبلغ چک را دستی وارد کن.` };
  if (unit === 'rial') {
    return { amount: Math.round(raw / 10), warning: 'مبلغ روی چک به ریال بود و به تومان تبدیل شد' + (raw % 10 ? ' (گرد شد).' : '.') };
  }
  if (unit === 'toman') return { amount: raw, warning: '' };
  return { amount: raw, warning: 'واحد مبلغ معلوم نبود؛ ریال یا تومان بودن آن را بررسی کن.' };
}

function _chequeCaptureWarnings(data, currency) {
  return [...new Set([
    ...(data.notes || []),
    _chequeCaptureAmount(data, currency).warning,
    data.sayad_id ? '' : 'شناسه صیادی ۱۶ رقمی خوانده نشد؛ دستی وارد کن.',
    data.due_date ? '' : 'تاریخ سررسید خوانده نشد؛ دستی وارد کن.',
  ])].filter(Boolean);
}

// داده‌ای که به فرم موجود داده می‌شود.
function _chequeCapturePrefill(data, currency) {
  return {
    amount: _chequeCaptureAmount(data, currency).amount,
    party_name: data.party_name,
    note: data.party_name ? 'نام خوانده‌شده از چک: ' + data.party_name : '',
    cheque: {
      sayad_id: data.sayad_id, serial: data.serial, bank: data.bank,
      due: data.due_date ? formatJalali(...parseJalali(data.due_date)) : '',
    },
  };
}

async function openChequeCapture() {
  try { await _tpEnsureChunk('app-banksms.js'); }
  catch (_) { showToast('این بخش بارگیری نشد؛ اتصال را بررسی کن', 'error'); return; }
  _chequeCapture = { data: null, text: '', busy: false };
  const aiOn = _aiChequeOn();
  const photo = aiOn && _aiTextStatus.image ? '' : ' hidden';
  openModal(aiOn ? '📷 ثبت چک با عکس یا پیامک' : '💬 ثبت چک با پیامک', `
    <div class="cheque-capture" id="cheque-capture">
      <section class="cheque-capture-box"${photo}>
        <strong>عکس چک یا اسکرین‌شات صیاد</strong>
        <div class="cheque-capture-actions">
          <button type="button" class="btn btn-primary btn-sm cheque-capture-camera" onclick="readChequePhoto(true)">📷 گرفتن عکس</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="readChequePhoto(false)">🖼 انتخاب عکس</button>
        </div>
        <p class="tp-field-hint">عکس برای خواندن به سرویس هوش مصنوعی فرستاده می‌شود و در تیم‌پالس ذخیره نمی‌شود. اگر کد ملی در آن دیده می‌شود، اول عکس را ببُر.</p>
      </section>
      <section class="cheque-capture-box">
        <label class="form-label" for="cheque-capture-text">متن پیامک صیاد</label>
        <textarea class="form-textarea" id="cheque-capture-text" rows="3" maxlength="2000" data-no-voice dir="auto" placeholder="متن پیامک یک چک را اینجا بچسبان"></textarea>
        <div class="cheque-capture-actions"><button type="button" class="btn btn-ghost btn-sm" onclick="readChequeSms()">خواندن متن</button></div>
        <p class="tp-field-hint">${aiOn && _aiTextStatus.on
          ? 'متن در همین دستگاه خوانده می‌شود؛ فقط اگر «تکمیل با هوش مصنوعی» را بزنی فرستاده می‌شود.'
          : 'متن در همین دستگاه خوانده می‌شود و جایی فرستاده نمی‌شود.'}</p>
      </section>
      <p id="cheque-capture-status" class="cheque-capture-status" role="status"></p>
      <div id="cheque-capture-result" aria-live="polite"></div>
    </div>`, [{ label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' }]);
}

function _chequeCaptureSay(text, error = false) {
  const status = document.getElementById('cheque-capture-status');
  if (!status) return;
  status.textContent = text;
  status.classList.toggle('is-error', error);
}

function _chequeCaptureError(body, status) {
  if (_auth.isAdmin()) return status === 413 ? AI_ERRORS.image_too_large : _aiErrorText(body, status);
  const own = ['not_a_cheque', 'no_cheque_data', 'image_wait', 'too_many_jobs', 'job_not_found', 'invalid_image', 'image_too_large',
    'ai_bad_answer', 'ai_not_allowed', 'daily_limit', 'provider_timeout', 'too_many_ai_requests'];
  return own.includes(body?.error) ? AI_ERRORS[body.error] : status === 413 ? AI_ERRORS.image_too_large
    : status === 503 ? 'ارتباط با سرور برقرار نشد.' : 'خوانده نشد. کمی بعد امتحان کن یا چک را دستی ثبت کن.';
}

// دکمه‌ها تا پایان خواندن قفل می‌مانند تا جواب قدیمی روی جواب تازه ننشیند.
function _chequeCaptureBusy(state, busy) {
  state.busy = busy;
  document.getElementById('cheque-capture')?.querySelectorAll('button, textarea, select').forEach(el => { el.disabled = busy; });
}

let _chequeVoiceRec = null;

function _chequeFastSay(prefix, text, isErr = false) {
  const el = document.getElementById(prefix + '-cheque-fast-status');
  if (!el) return;
  el.textContent = text || '';
  el.hidden = !text;
  el.style.color = isErr ? 'var(--red)' : 'var(--text2)';
}

async function fillChequeFromPhoto(prefix) {
  const fields = document.getElementById(prefix + '-cheque-fields');
  const alive = () => !!fields?.isConnected;
  if (!alive()) return;
  const [file] = await _choosePhotos(false, false);
  if (!file || !alive()) return;
  if (!(await _aiConsent()) || !alive()) return;
  _chequeFastSay(prefix, 'در حال خواندن عکس چک با هوش مصنوعی…');
  try {
    const image = await _shrinkPhoto(file);
    if (!alive()) return;
    const result = await _aiJob('/cheque-from-image', { image, currency: _mainCurrency() }, alive);
    if (!alive()) return;
    if (!result.ok) throw new Error(_chequeCaptureError(result.body, result.status));
    const body = result.body || {};
    const mainCur = _mainCurrency();
    const rawNum = Number(body.amount_raw || body.amount || 0);
    const amount = body.amount_raw ? _chequeCaptureAmount({ amount_raw: rawNum, amount_unit: body.amount_unit || 'unknown' }, mainCur).amount : rawNum;
    const n = _applyExtractedChequeToForm(prefix, { ...body, amount });
    _chequeFastSay(prefix, n ? `✓ ${fa(n)} فیلد چک از روی عکس پر شد؛ لطفاً بررسی کن.` : 'مشخصات چک از عکس خوانده نشد.', !n);
  } catch (error) {
    if (alive()) _chequeFastSay(prefix, error.message || 'خواندن عکس چک انجام نشد.', true);
  }
}

function _tpOpenTracedCheque(dir, id) {
  closeModal();
  if (typeof openChequeTraceModal === 'function') openChequeTraceModal(dir, id);
}

async function traceChequeFromPhoto() {
  if (typeof _teamPerm === 'function' && !_teamPerm('payments')) {
    showToast('برای استعلام چک دسترسی نداری.', 'error');
    return;
  }
  const [file] = await _choosePhotos(false, false);
  if (!file) return;
  if (!(await _aiConsent())) return;
  showToast('در حال خواندن عکس چک برای استعلام…', 'info');
  try {
    const image = await _shrinkPhoto(file);
    const result = await _aiJob('/cheque-from-image', { image, currency: _mainCurrency() }, () => true);
    if (!result.ok) throw new Error(_chequeCaptureError(result.body, result.status));
    const body = result.body || {};
    const digits = s => (typeof enDigits === 'function' ? enDigits(String(s || '')) : String(s || '')).replace(/\D/g, '');
    const sayad = digits(body.sayad_id);
    const serial = String(body.serial || '').trim();
    const mainCur = _mainCurrency();
    const rawNum = Number(body.amount_raw || body.amount || 0);
    const amount = body.amount_raw
      ? _chequeCaptureAmount({ amount_raw: rawNum, amount_unit: body.amount_unit || 'unknown' }, mainCur).amount
      : rawNum;
    const due = String(body.due || '').trim();
    const bank = String(body.bank || '').trim();
    const canSup = typeof canSeeChequeSuppliers === 'function' && canSeeChequeSuppliers();
    try {
      await _ensureCompleteBusinessParts(['students', 'payments', ...(canSup ? ['expenses'] : [])]);
    } catch (_) {}
    const pool = [];
    for (const p of (_db?.payments || [])) {
      if (p && !p.deleted_at && p.cheque) pool.push({ direction: 'in', id: p.id, cheque: p.cheque, rec: p });
    }
    if (canSup) {
      for (const e of (_db?.expenses || [])) {
        if (e && !e.deleted_at && e.cheque) pool.push({ direction: 'out', id: e.id, cheque: e.cheque, rec: e });
      }
    }
    let hits = [];
    if (sayad.length >= 6) {
      hits = pool.filter(x => digits(x.cheque.sayad_id) && (digits(x.cheque.sayad_id) === sayad || digits(x.cheque.sayad_id).endsWith(sayad) || sayad.endsWith(digits(x.cheque.sayad_id))));
    }
    if (!hits.length && serial) {
      const ns = _tpSearchNormalize(serial).replace(/\s+/g, '');
      hits = pool.filter(x => _tpSearchNormalize(x.cheque.serial || '').replace(/\s+/g, '') === ns);
    }
    if (!hits.length && amount > 0) {
      hits = pool.filter(x => Math.abs((Number(x.cheque.amount ?? x.rec.amount) || 0) - amount) <= 1 && (!due || String(x.cheque.due || '').trim() === due));
    }
    if (hits.length === 1 && typeof openChequeTraceModal === 'function') {
      openChequeTraceModal(hits[0].direction, hits[0].id);
      return;
    }
    if (hits.length > 1) {
      const stuMap = new Map((_db?.students || []).map(s => [String(s.id), [s.name, s.lname].filter(Boolean).join(' ').trim()]));
      const itemsHtml = hits.slice(0, 8).map(h => {
        const who = h.direction === 'out' ? (stuMap.get(String(h.rec.supplier_id)) || 'تأمین‌کننده') : (stuMap.get(String(h.rec.student_id)) || 'مشتری');
        const amt = Number(h.cheque.amount ?? h.rec.amount) || 0;
        return `<div class="detail-row">
          <span><strong>${escapeHtml(who)}</strong> <small style="color:var(--text3)">${h.direction === 'out' ? 'پرداختی' : 'دریافتی'} · ${escapeHtml(h.cheque.sayad_id || h.cheque.serial || '')}</small></span>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_tpOpenTracedCheque('${h.direction}',${Number(h.id)})">${fmt(amt)} · مشاهده مسیر</button>
        </div>`;
      }).join('');
      openModal('🔎 چند چک مشابه پیدا شد', `<div class="detail-section">${itemsHtml}</div>`, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
      return;
    }
    const row = (l, v) => v ? `<div class="detail-row"><span>${l}</span><strong>${v}</strong></div>` : '';
    openModal('🔎 نتیجه استعلام عکس چک', `
      <p style="margin:0 0 12px;font-size:13px;color:var(--amber);font-weight:600">این چک در سیستم شما ثبت نشده است.</p>
      <div class="detail-section">
        ${row('شناسه صیادی', sayad ? `<bdi dir="ltr">${escapeHtml(faDigits(sayad))}</bdi>` : 'خوانده نشد')}
        ${row('سریال', serial ? `<bdi dir="ltr">${escapeHtml(faDigits(serial))}</bdi>` : '')}
        ${row('مبلغ', amount > 0 ? `${fmt(amount)} ${escapeHtml(_mainCurrency())}` : '')}
        ${row('سررسید', due ? escapeHtml(DateService.disp(due)) : '')}
        ${row('بانک', escapeHtml(bank))}
      </div>
    `, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
  } catch (error) {
    showToast(error?.message || 'خواندن عکس چک انجام نشد.', 'error');
  }
}

async function fillChequeFromVoice(prefix, btn) {
  const fields = document.getElementById(prefix + '-cheque-fields');
  const alive = () => !!fields?.isConnected;
  if (!alive()) return;
  if (_chequeVoiceRec && _chequeVoiceRec.prefix === prefix) {
    _chequeVoiceRec.stop();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    _chequeFastSay(prefix, 'ضبط صدا در این مرورگر پشتیبانی نمی‌شود.', true);
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!alive()) { stream.getTracks().forEach(t => t.stop()); return; }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48000 });
    const chunks = [];
    recorder.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
    const stopRec = () => {
      try { if (recorder.state !== 'inactive') recorder.stop(); } catch (_) {}
    };
    _chequeVoiceRec = { prefix, stop: stopRec };
    if (btn) btn.textContent = '⏹ پایان ضبط';
    _chequeFastSay(prefix, 'در حال گوش دادن… مبلغ، تاریخ سررسید، بانک و شناسه صیادی را بگو.');
    recorder.onstop = async () => {
      _chequeVoiceRec = null;
      stream.getTracks().forEach(t => t.stop());
      if (btn) btn.textContent = '🎤 با ویس';
      if (!alive() || !chunks.length) return;
      _chequeFastSay(prefix, 'در حال تبدیل صدا و استخراج مشخصات چک…');
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      const res = await _aiTranscribe(blob, 'چک صیادی، مبلغ، سررسید، شناسه ۱۶ رقمی صیادی، بانک ملت ملی سپه صادرات تجارت سامان پاسارگاد');
      if (!alive()) return;
      if (res.error || !res.text) {
        _chequeFastSay(prefix, res.error || 'صدایی تشخیص داده نشد.', true);
        return;
      }
      const parsed = _parseChequeVoiceText(res.text);
      const n = _applyExtractedChequeToForm(prefix, parsed);
      _chequeFastSay(prefix, n
        ? `✓ از ویس پر شد («${res.text.slice(0, 70)}${res.text.length > 70 ? '…' : ''}»)`
        : `متن شنیده‌شده: «${res.text.slice(0, 70)}» — مشخصات چک پیدا نشد.`, !n);
    };
    recorder.start();
  } catch (_) {
    _chequeVoiceRec = null;
    if (btn) btn.textContent = '🎤 با ویس';
    _chequeFastSay(prefix, 'اجازهٔ دسترسی به میکروفون داده نشد.', true);
  }
}

async function readChequePhoto(camera) {
  const state = _chequeCapture;
  const box = document.getElementById('cheque-capture');
  const alive = () => !!box?.isConnected && _chequeCapture === state;
  if (!state || state.busy || !alive()) return;
  const [file] = await _choosePhotos(false, camera);
  if (!file || state.busy || !alive() || !(await _aiConsent()) || state.busy || !alive()) return;
  _chequeCaptureBusy(state, true);
  _chequeCaptureSay('در حال خواندن عکس چک… چند ثانیه صبر کن.');
  try {
    const image = await _shrinkPhoto(file);
    if (!alive()) return;
    const result = await _aiJob('/cheque-from-image', { image, currency: _mainCurrency() }, alive);
    if (!alive()) return;
    if (!result.ok) throw new Error(_chequeCaptureError(result.body, result.status));
    state.data = result.body;
    state.text = '';
    _chequeCaptureSay('');
  } catch (error) {
    if (alive()) _chequeCaptureSay(error.message, true);
  } finally {
    if (alive()) { _chequeCaptureBusy(state, false); _renderChequeCapture(); }
  }
}

function readChequeSms() {
  const state = _chequeCapture;
  const text = document.getElementById('cheque-capture-text')?.value.trim();
  if (!state || state.busy) return;
  if (!text) { _chequeCaptureSay('متن پیامک را بچسبان.', true); return; }
  const data = _parseIranianChequeSms(text, _mainCurrency());
  const empty = !data.sayad_id && !data.amount_raw && !data.due_date;
  state.text = text;
  state.data = empty ? null : data;
  _chequeCaptureSay(empty ? 'مشخصات چک در این متن پیدا نشد.' : '', empty);
  _renderChequeCapture();
}

// متن رمز یا کد تأیید هیچ‌وقت برای هوش مصنوعی پیشنهاد نمی‌شود.
function _chequeCaptureCanAskAi(state) {
  const data = state.data;
  return _aiChequeOn() && _aiTextStatus.on && !!state.text && !/رمز|کد ?(?:تایید|تأیید|ورود|فعال)|OTP/i.test(state.text) &&
    !(data?.sayad_id && data.amount_raw && data.amount_unit !== 'unknown' && data.due_date);
}

// خوانده‌های محلی می‌مانند؛ هوش مصنوعی فقط جاهای خالی را پر می‌کند.
function _mergeChequeCapture(local, ai) {
  if (!local) return ai;
  const merged = { ...local, notes: [...(local.notes || []), ...(ai.notes || [])] };
  for (const key of ['sayad_id', 'serial', 'due_date', 'bank', 'party_name']) merged[key] ||= ai[key];
  if (!local.amount_raw) Object.assign(merged, { amount_raw: ai.amount_raw, amount_unit: ai.amount_unit });
  else if (local.amount_unit === 'unknown' && ai.amount_raw === local.amount_raw) merged.amount_unit = ai.amount_unit;
  if (local.direction_hint === 'unknown') merged.direction_hint = ai.direction_hint;
  merged.confidence = ai.confidence;
  return merged;
}

async function completeChequeSmsWithAi() {
  const state = _chequeCapture;
  const box = document.getElementById('cheque-capture');
  const alive = () => !!box?.isConnected && _chequeCapture === state;
  if (!state || state.busy || !alive() || !_chequeCaptureCanAskAi(state)) return;
  if (!(await _aiConsent()) || state.busy || !alive()) return;
  _chequeCaptureBusy(state, true);
  _chequeCaptureSay('در حال خواندن متن با هوش مصنوعی…');
  let res = null;
  let body = null;
  try {
    res = await _apiFetch('/api/ai/cheque-from-text', {
      method: 'POST', timeoutMs: 58000, body: JSON.stringify({ text: state.text, currency: _mainCurrency() }),
    });
    body = await res.json().catch(() => null);
  } catch (_) { /* پایین‌تر پیام داده می‌شود */ }
  if (!alive()) return;
  _chequeCaptureBusy(state, false);
  if (!res?.ok || !body) return _chequeCaptureSay(_chequeCaptureError(body, res ? res.status : 503), true);
  state.data = _mergeChequeCapture(state.data, body);
  state.text = '';
  _chequeCaptureSay('');
  _renderChequeCapture();
}

function setChequeCaptureUnit(unit) {
  if (!_chequeCapture?.data) return;
  _chequeCapture.data.amount_unit = ['rial', 'toman'].includes(unit) ? unit : 'unknown';
  _renderChequeCapture();
}

function _renderChequeCapture() {
  const target = document.getElementById('cheque-capture-result');
  const state = _chequeCapture;
  if (!target || !state) return;
  const askAi = _chequeCaptureCanAskAi(state)
    ? '<button type="button" class="btn btn-ghost btn-sm" onclick="completeChequeSmsWithAi()">✨ تکمیل با هوش مصنوعی</button>' : '';
  const data = state.data;
  if (!data) { target.innerHTML = askAi; return; }
  const currency = _mainCurrency();
  const { amount } = _chequeCaptureAmount(data, currency);
  const missing = '<span class="cheque-capture-missing">خوانده نشد</span>';
  const units = { unknown: 'واحد؟', rial: 'ریال', toman: 'تومان' };
  const row = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const unitKnown = data.amount_unit !== 'unknown';
  const warnings = _chequeCaptureWarnings(data, currency);
  if (data.confidence === 'low') warnings.unshift('خوانایی کم بود؛ همه فیلدها را با برگه چک مقایسه کن.');
  const outgoing = canSeeChequeSuppliers();
  target.innerHTML = `<div class="cheque-capture-box">
    <dl class="cheque-capture-fields">
      ${row('شناسه صیادی', data.sayad_id ? `<bdi dir="ltr">${escapeHtml(data.sayad_id)}</bdi>` : missing)}
      ${row('مبلغ خوانده‌شده', data.amount_raw ? `${fmt(data.amount_raw)}
        <select class="form-select cheque-capture-unit" aria-label="واحد مبلغ" onchange="setChequeCaptureUnit(this.value)">${Object.entries(units).map(([key, label]) =>
          `<option value="${key}" ${key === data.amount_unit ? 'selected' : ''}>${label}</option>`).join('')}</select>` : missing)}
      ${amount && unitKnown ? row('مبلغ در فرم', `<strong>${_moneyLabel(amount, currency)}</strong>`) : ''}
      ${row('سررسید', data.due_date ? escapeHtml(DateService.disp(formatJalali(...parseJalali(data.due_date)))) : missing)}
      ${data.bank ? row('بانک', escapeHtml(data.bank)) : ''}
      ${data.serial ? row('سری و سریال', `<bdi dir="ltr">${escapeHtml(data.serial)}</bdi>`) : ''}
      ${data.party_name ? row('نام روی چک', escapeHtml(data.party_name)) : ''}
    </dl>
    ${warnings.length ? `<ul class="cheque-capture-warnings">${warnings.map(text => `<li>${escapeHtml(text)}</li>`).join('')}</ul>` : ''}
    ${askAi}
    <div class="cheque-capture-actions">
      <button type="button" class="btn ${data.direction_hint === 'out' && outgoing ? 'btn-ghost' : 'btn-primary'}" onclick="continueChequeCapture('in')">ادامه در فرم چک دریافتی</button>
      ${outgoing ? `<button type="button" class="btn ${data.direction_hint === 'out' ? 'btn-primary' : 'btn-ghost'}" onclick="continueChequeCapture('out')">ادامه در فرم چک پرداختی</button>` : ''}
    </div>
    <p class="tp-field-hint">هنوز چیزی ثبت نشده است. فرم باز می‌شود تا بررسی کنی و خودت ذخیره بزنی.</p>
  </div>`;
  target.scrollIntoView?.({ block: 'nearest' });
}

async function continueChequeCapture(direction) {
  const state = _chequeCapture;
  if (!state?.data || state.busy) return;
  const currency = _mainCurrency();
  // اشتباه گرفتن ریال و تومان مبلغ را ده برابر می‌کند؛ بدون انتخاب واحد فرم باز نمی‌شود.
  if (state.data.amount_raw && state.data.amount_unit === 'unknown' && currency === 'تومان') {
    showToast('اول واحد مبلغ (ریال یا تومان) را انتخاب کن', 'error');
    document.querySelector('.cheque-capture-unit')?.focus();
    return;
  }
  if (direction === 'out' && !canSeeChequeSuppliers()) return;
  const prefill = _chequeCapturePrefill(state.data, currency);
  if (direction === 'out') await openSupplierPaymentModal(null, null, true, prefill);
  else await openGeneralPaymentModal(true, prefill);
}

// ── تحلیل هوشمند چک‌ها ───────────────────────────────────────────────────────
// همه عددها روی دستگاه حساب می‌شوند. فقط خلاصه بی‌نام با کدهای C1 و S1 فرستاده می‌شود
// و نگاشت کد به نام در حافظه همین صفحه می‌ماند. هیچ داده‌ای تغییر نمی‌کند.
let _chequeAdvisorRun = 0;

// rows: خروجی chequeQueueRows. suppliers: خروجی _suppliersForFinance. dateText: تاریخ شمسی ← متن تقویم حساب.
// dateAt: چند روز بعد از امروز ← تاریخ شمسی. بدون دسترسی مالی یا بدون چک باز/برگشتی null برمی‌گرداند.
function _buildChequeAdvisorPayload({ rows, expenses = [], suppliers = [], forecast, currency, dateText, dateAt }) {
  if (!_teamCanSeeFinanceAmounts()) return null;
  const isMain = record => _moneyCurrency(record.currency) === currency;
  const amountOf = row => Math.max(0, Number(row.record.cheque.amount) || 0);
  const isBounced = row => [2, '2'].includes(row.record.cheque.status);
  const relevant = rows.filter(row => row.pending || isBounced(row));
  const main = relevant.filter(row => isMain(row.record));
  if (!main.length) return null;

  const latin = value => enDigits(String(value ?? '')).replace(/[٠-٩]/g, digit => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit));
  const date = value => latin(dateText(value));
  const money = value => (value < 0 ? 'منفی ' : '') + Math.abs(Math.round(value)).toLocaleString('en-US');
  const total = list => list.reduce((sum, row) => sum + amountOf(row), 0);
  const brief = list => `${list.length} چک | جمع ${money(total(list))}`;
  const hasDue = row => !!row.due && Number.isFinite(row.days);

  // کدها فقط برای کسی ساخته می‌شوند که در خلاصه آمده باشد.
  const codeToName = {};
  const codes = new Map();
  const counters = { C: 0, S: 0 };
  const code = (letter, id, name) => {
    const key = letter + ':' + id;
    if (!codes.has(key)) {
      const next = letter + (++counters[letter]);
      codes.set(key, next);
      codeToName[next] = String(name || '').trim() || (letter === 'C' ? 'مشتری بدون نام' : 'تأمین‌کننده بدون نام');
    }
    return codes.get(key);
  };

  const pending = main.filter(row => row.pending);
  const incoming = pending.filter(row => row.direction === 'in' && !row.handedOff);
  const outgoing = pending.filter(row => row.direction === 'out' && !row.handedOff);
  const handed = pending.filter(row => row.handedOff);
  const overdue = list => list.filter(row => hasDue(row) && row.days < 0);
  const urgentSayad = pending.filter(row => row.awaitingSayad && hasDue(row) && row.days <= 7);
  const bounced = main.filter(isBounced);

  const lines = [
    `ارز: ${latin(currency)} | تاریخ امروز: ${date(dateAt(0))}`,
    `موجودی نقد فعلی: ${money(forecast.cash)}`,
    'چک‌های باز:',
    `دریافتی در جریان: ${brief(incoming)} | عقب‌افتاده: ${brief(overdue(incoming))}`,
    `پرداختی در جریان: ${brief(outgoing)} | عقب‌افتاده: ${brief(overdue(outgoing))}`,
    `واگذارشده در جریان: ${brief(handed)}`,
    `در انتظار صیاد با سررسید تا 7 روز یا عقب‌افتاده: ${brief(urgentSayad)}`,
    `چک برگشتی: ${bounced.length} مورد`,
    'پیش‌بینی نقدینگی 90 روز آینده:',
  ];
  for (const [key, label] of [['withoutUncertainReceipts', 'پایین‌ترین مانده بدون دریافتی‌های نامطمئن'],
    ['ifAllCollected', 'پایین‌ترین مانده با وصول همه دریافتی‌ها']]) {
    const low = forecast.lowest[key];
    lines.push(`${label}: ${money(low.amount)} | تاریخ: ${date(low.date)}`);
  }

  // هفته‌ها از امروز شمرده می‌شوند؛ عقب‌افتاده‌ها مثل موتور پیش‌بینی در هفته اول می‌آیند.
  const week = row => (hasDue(row) && row.days <= 90 ? Math.floor(Math.max(0, row.days) / 7) : -1);
  const windows = [...new Set(outgoing.map(week).filter(index => index >= 0))].map(index => {
    const out = outgoing.filter(row => week(row) === index);
    const into = incoming.filter(row => week(row) === index);
    return { index, out, into, outTotal: total(out), inTotal: total(into) };
  }).sort((a, b) => b.outTotal - a.outTotal || b.out.length - a.out.length).slice(0, 6)
    .sort((a, b) => a.index - b.index);
  if (windows.length) lines.push('هفته‌های پرتراکم چک پرداختی (عقب‌افتاده‌ها در هفته اول):');
  for (const item of windows) {
    const gap = item.outTotal - item.inTotal;
    lines.push(`از ${date(dateAt(item.index * 7))} تا ${date(dateAt(Math.min(90, item.index * 7 + 6)))}: پرداختی ${brief(item.out)} | دریافتی ${brief(item.into)}${gap > 0 ? ` | کمبود نسبت به دریافتی ${money(gap)}` : ''}`);
  }

  // تمرکز: سهم هر مشتری از چک‌های دریافتی باز، با سابقه برگشتی همان مشتری.
  const customers = new Map();
  for (const row of main) {
    if (row.direction !== 'in') continue;
    const id = row.record.student_id ?? 'نام:' + row.customer;
    if (!customers.has(id)) customers.set(id, { id, name: row.customer, open: 0, count: 0, bounced: 0 });
    const person = customers.get(id);
    if (row.pending && !row.handedOff) { person.open += amountOf(row); person.count += 1; }
    if (isBounced(row)) person.bounced += 1;
  }
  const ranked = [...customers.values()].filter(person => person.count).sort((a, b) => b.open - a.open).slice(0, 5);
  const risky = [...customers.values()].filter(person => person.bounced && !ranked.includes(person))
    .sort((a, b) => b.bounced - a.bounced).slice(0, 3);
  const incomingTotal = total(incoming);
  if (ranked.length || risky.length) lines.push('تمرکز و سابقه مشتریان:');
  for (const person of [...ranked, ...risky]) {
    const share = incomingTotal ? Math.round(person.open / incomingTotal * 100) : 0;
    lines.push(`${code('C', person.id, person.name)}: ${person.count} چک باز | جمع ${money(person.open)} | سهم ${share} درصد | برگشتی ${person.bounced}`);
  }

  // بدهی هر تأمین‌کننده منهای چک‌هایی که بابتش صادر یا واگذار شده‌اند، تا یک بدهی دو بار پوشش داده نشود.
  const covered = new Map();
  for (const expense of expenses) {
    if (expense.source !== 'supplier_payment' || !isMain(expense) || ![0, '0'].includes(expense.cheque?.status)) continue;
    const id = String(expense.supplier_id);
    covered.set(id, (covered.get(id) || 0) + (Number(expense.cheque.amount) || 0));
  }
  const targets = [
    ...outgoing.filter(row => hasDue(row) && row.days >= 0).map(row => ({
      id: String(row.record.supplier_id), name: row.supplier, amount: amountOf(row), days: row.days, due: row.due })),
    ...suppliers.map(row => ({ id: String(row.id), name: [row.name, row.lname].filter(Boolean).join(' '),
      amount: (Number(row.balance) || 0) - (covered.get(String(row.id)) || 0) })),
  ].filter(target => target.amount > 0);
  // نزدیک = حداکثر ۱۰ درصد اختلاف مبلغ؛ برای جایگزینی چک پرداختی، سررسیدها هم حداکثر ۳۰ روز فاصله دارند.
  const candidates = incoming.filter(row => hasDue(row) && row.days >= 0 && amountOf(row) > 0).flatMap(row =>
    targets.filter(target => String(row.record.student_id) !== target.id).map(target => ({
      row, target,
      distance: Math.abs(amountOf(row) - target.amount) / target.amount,
      gap: target.due ? Math.abs(row.days - target.days) : 0,
    }))).filter(pair => pair.distance <= 0.1 && pair.gap <= 30)
    .sort((a, b) => a.distance - b.distance || a.gap - b.gap || a.row.days - b.row.days);
  const pairs = [];
  for (const pair of candidates) {
    if (pairs.length === 3) break;
    if (!pairs.some(used => used.row === pair.row || used.target === pair.target)) pairs.push(pair);
  }
  if (pairs.length) lines.push('جفت‌های ممکن برای واگذاری چک دریافتی:');
  // شناسه چک و تأمین‌کننده فقط همین‌جا روی دستگاه می‌ماند، برای دکمه «باز کردن فرم واگذاری».
  const handoffs = [];
  for (const { row, target } of pairs) {
    const customer = code('C', row.record.student_id ?? 'نام:' + row.customer, row.customer);
    const supplier = code('S', target.id, target.name);
    handoffs.push({ customer, supplier, amount: money(amountOf(row)), due: date(row.due),
      paymentId: row.record.id, supplierId: target.id });
    lines.push(`چک ${customer} مبلغ ${money(amountOf(row))} سررسید ${date(row.due)} برای ${supplier}، ${target.due
      ? `به‌جای چک پرداختی ${money(target.amount)} سررسید ${date(target.due)}` : `بابت مانده بدهی ${money(target.amount)}`}`);
  }
  return { summaryText: lines.join('\n'), codeToName, handoffs, excluded: relevant.length - main.length };
}

function _chequeAdvisorText(text, codeToName) {
  const named = String(text || '').replace(/(?<![A-Za-z])[CS][0-9۰-۹]+/g, match => {
    const key = enDigits(match);
    return Object.hasOwn(codeToName, key) ? '\u0000' + key + '\u0000' : match;
  });
  // رقم‌ها فارسی می‌شوند، ولی نام همان‌طور که ثبت شده می‌ماند.
  return named.split('\u0000').map((part, index) => index % 2
    ? `<strong>${escapeHtml(codeToName[part])}</strong>` : escapeHtml(fa(part))).join('');
}

// دکمه فقط وقتی می‌آید که متن پیشنهاد دقیقاً به یک چک و یک تأمین‌کننده برسد:
// همان دو کد، بدون شخص دیگر، با مبلغ همان چک. اگر باز هم چند چک ماند، سررسید باید یکی را مشخص کند.
function _chequeAdvisorHandoff(item, handoffs) {
  const text = enDigits(`${item.title} ${item.detail}`).replace(/(\d)[,٬،](?=\d{3})/g, '$1');
  if (!/واگذار|خرج|انتقال/.test(text)) return null;
  const only = (letter, code) => {
    const found = new Set(text.match(new RegExp('(?<![A-Za-z])' + letter + '\\d+', 'g')) || []);
    return found.size === 1 && found.has(code);
  };
  const numbers = new Set(text.match(/\d+/g) || []);
  const matches = handoffs.filter(pair => only('C', pair.customer) && only('S', pair.supplier) &&
    numbers.has(pair.amount.replace(/,/g, '')));
  if (matches.length === 1) return matches[0];
  const dated = matches.filter(pair => text.includes(pair.due));
  return dated.length === 1 ? dated[0] : null;
}

// فقط فرم موجود واگذاری را باز می‌کند؛ ذخیره با کاربر است.
async function openChequeAdvisorHandoff(paymentId, supplierId) {
  if (!canWriteChequeSuppliers()) return;
  // شاید بعد از تحلیل، چک روی دستگاه دیگری وصول یا واگذار شده باشد.
  if (!eligibleChequeHandoffs(_db.payments || [], _db.expenses || [], 0, () => 0)
    .some(payment => String(payment.id) === String(paymentId))) {
    showToast('وضعیت این چک تغییر کرده است. تحلیل را دوباره بگیر.', 'error');
    return;
  }
  closeModal();
  await openChequeHandoff(paymentId, supplierId);
}

function _chequeAdvisorHtml(body, { codeToName, handoffs = [], excluded }) {
  const text = value => _chequeAdvisorText(value, codeToName);
  const risk = { low: ['is-ok', 'ریسک کم'], medium: ['is-warn', 'ریسک متوسط'], high: ['is-danger', 'ریسک زیاد'] }[body.risk_level];
  const priority = { high: ['is-danger', 'فوری'], medium: ['is-warn', 'مهم'], low: ['is-ok', 'عادی'] };
  const card = (item, badge = '', button = '') => `<li class="cheque-advisor-item">${badge}<strong>${text(item.title)}</strong><p>${text(item.detail)}</p>${button}</li>`;
  const handoffButton = item => {
    const pair = canWriteChequeSuppliers() ? _chequeAdvisorHandoff(item, handoffs) : null;
    return pair ? `<button type="button" class="btn btn-ghost btn-sm cheque-advisor-handoff" onclick="openChequeAdvisorHandoff(${Number(pair.paymentId)}, ${Number(pair.supplierId)})">🔄 باز کردن فرم واگذاری</button>` : '';
  };
  const badge = ([cls, label]) => `<span class="habit-coach-badge ${cls}">${label}</span>`;
  return `${body.new_numbers ? '<div class="weekly-brief-num-warn">⚠️ در پاسخ عدد یا کدی دیده شد که در خلاصه ارسالی نبود؛ پیش از تصمیم با فهرست چک‌ها مقایسه کن.</div>' : ''}
    <div class="cheque-advisor-summary ${risk[0]}">${badge(risk)}<p>${text(body.summary)}</p></div>
    <h3 class="cheque-advisor-heading">گلوگاه‌های نقدینگی</h3>
    ${body.bottlenecks.length ? `<ul class="cheque-advisor-list">${body.bottlenecks.map(item => card(item)).join('')}</ul>`
      : '<p class="tp-field-hint">در ۹۰ روز آینده گلوگاه مهمی گزارش نشد.</p>'}
    ${body.actions.length ? `<h3 class="cheque-advisor-heading">اقدام‌های پیشنهادی</h3>
      <ul class="cheque-advisor-list">${body.actions.map(item => card(item, badge(priority[item.priority] || priority.medium), handoffButton(item))).join('')}</ul>` : ''}
    ${excluded ? `<p class="tp-field-hint">${fa(excluded)} چک با ارز دیگر در این تحلیل حساب نشده است.</p>` : ''}
    <p class="tp-field-hint">این تحلیل پیشنهادی است و هیچ داده‌ای را تغییر نمی‌دهد.</p>`;
}

async function openChequeAdvisor() {
  if (!_teamCanSeeFinanceAmounts()) return;
  const run = ++_chequeAdvisorRun;
  if (!(await _aiConsent()) || run !== _chequeAdvisorRun) return;
  const workspace = window._activeDBKey;
  openModal('✨ تحلیل هوشمند چک‌ها', `<div class="cheque-advisor" id="cheque-advisor">
      <div id="cheque-advisor-output" role="status"><p>در حال آماده کردن خلاصه چک‌ها…</p></div>
      <p class="weekly-brief-privacy">🔒 نام اشخاص، شماره تماس و شناسه صیادی به هوش مصنوعی ارسال نشده است.</p>
    </div>`, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }], { fullPage: true });
  const out = document.getElementById('cheque-advisor-output');
  const alive = () => out.isConnected && run === _chequeAdvisorRun && workspace === window._activeDBKey;
  const say = (text, retry = false) => {
    out.innerHTML = `<p>${escapeHtml(text)}</p>${retry
      ? '<button type="button" class="btn btn-ghost btn-sm" onclick="openChequeAdvisor()">تلاش دوباره</button>' : ''}`;
  };
  let payload = null;
  try {
    await _tpEnsureExtra();
    // تحلیل روی داده نیمه‌کاره گمراه‌کننده است؛ تا همه بخش‌ها کامل نشوند چیزی فرستاده نمی‌شود.
    const business = ['students', 'packages', 'payments', 'expenses', 'purchases', 'reminders'];
    const documents = [..._CASH_FORECAST_DOCUMENT_PARTS, 'account_transfers'];
    await Promise.all([_ensureDocumentParts(documents), _ensureCompleteBusinessParts(business)]);
    if (!alive()) return;
    if (window._initialServerLoadPending || !documents.every(_tpPartLoaded) ||
        !business.every(_sbUser ? _businessPartCompleteAndFresh : _tpPartLoaded)) {
      return say('داده‌های چک و نقدینگی هنوز کامل بارگیری نشده است.', true);
    }
    const supplierAccess = canSeeChequeSuppliers();
    const expenses = supplierAccess ? _db.expenses || [] : [];
    payload = _buildChequeAdvisorPayload({
      rows: chequeQueueRows(_db.payments || [], expenses, _db.students || [], chequeQueueDueDate),
      expenses, suppliers: supplierAccess ? _suppliersForFinance() : [],
      forecast: _cashForecast(90), currency: _mainCurrency(),
      dateText: value => DateService.disp(value),
      dateAt: days => formatJalali(..._addDays(...todayJalali(), days)),
    });
  } catch (error) {
    console.warn('[TeamPulse] cheque advisor data failed', error);
    if (alive()) say('داده‌های چک و نقدینگی کامل بارگیری نشد. اتصال را بررسی کن.', true);
    return;
  }
  if (!payload) return say('فعلاً چک باز یا برگشتی برای تحلیل نیست. بعد از ثبت چک، تحلیل اینجا آماده می‌شود.');
  say('در حال تحلیل چک‌ها… معمولاً چند ثانیه طول می‌کشد.');
  let res = null;
  let body = null;
  try {
    res = await _apiFetch('/api/ai/cheque-advisor', {
      method: 'POST', timeoutMs: 58000, body: JSON.stringify({ summary_text: payload.summaryText }),
    });
    body = await res.json().catch(() => null);
  } catch (_) { /* پایین‌تر پیام داده می‌شود */ }
  if (!alive()) return;
  if (!res?.ok || !body?.risk_level) {
    return say(body?.error === 'pii_not_allowed' ? 'در خلاصه چیزی شبیه شماره تماس یا شناسه دیده شد و ارسال متوقف شد.'
      : _goalAiErrorText(body, res ? res.status : 503, 'چک‌ها را دستی مرور کن'), true);
  }
  out.innerHTML = _chequeAdvisorHtml(body, payload);
}
