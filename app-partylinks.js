// ─── اتصال به حساب تیم‌پالس مشتری و ارسال صورتحساب (مرحله ۳، قدم ۱ — ۱۴۰۵/۰۹/۱۰) ───
// فرستنده: در پنجره‌ی «صورتحساب» → «📤 ارسال به حساب مشتری». اگر اتصال نیست، لینک یک‌بارمصرف (۷۲ ساعت)
// ساخته می‌شود که خود کاربر برای مشتری می‌فرستد. گیرنده با باز کردن لینک و ورود به حساب خودش اتصال را می‌پذیرد.
// گیرنده: «صورتحساب‌های دریافتی» (بنر بخش تأمین‌کنندگان + اعلان بعد از ورود). نمایش در iframe با sandbox خالی.

// صورتحساب تأمین‌کننده (۱۴۰۵/۰۹/۱۰): party_kind = 'supplier' یعنی فرستنده خریدار است و صورتحساب خرید و
// پرداخت‌هایش را برای تأمین‌کننده‌اش می‌فرستد؛ نزد گیرنده در «مشتریان ← صورتحساب‌های دریافتی» دیده می‌شود.
// در این جهت «پرداخت کردم» و «ثبت در هزینه‌های من» نیست (گیرنده پرداخت‌کننده نیست). به‌جایش پرداخت‌های
// خریدار همراه صورتحساب می‌رود (direction = to_receiver) و تأمین‌کننده هر کدام را تأیید و به‌عنوان «دریافت»
// در حساب خودش ثبت یا رد می‌کند. تکراری نمی‌شود (source_ref = شناسه‌ی پرداخت در حساب خریدار).

const TP_PENDING_PARTY_LINK_KEY = 'tp_pending_party_link';
const _PL_OVERLAY_ID = 'party-link-overlay';

async function _plApi(path, opts = {}) {
  let res;
  try {
    res = await _apiFetch('/api/party-links' + path, opts.body !== undefined
      ? { method: opts.method || 'POST', body: JSON.stringify(opts.body) }
      : { method: opts.method || 'GET' });
  } catch (e) {
    return { ok: false, status: 0, data: { message: 'ارتباط با سرور برقرار نشد' } };
  }
  let data = {};
  try { data = await res.json(); } catch (_) {}
  return { ok: res.ok, status: res.status, data };
}

function _plWorkspace() {
  try { return typeof _currentAccountId === 'function' ? _currentAccountId() : 'default'; } catch (_) { return 'default'; }
}

function _plIsTeamSession() {
  try { return typeof _teamAccessSession === 'function' && !!_teamAccessSession(); } catch (_) { return false; }
}

function _plErr(r, fallback) {
  return (r && r.data && (r.data.message || r.data.error)) || fallback;
}

function _plDate(sqlDate) {
  if (!sqlDate) return '';
  try {
    const d = new Date(String(sqlDate).replace(' ', 'T') + 'Z');
    if (isNaN(d)) return '';
    const j = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return `${DateService.disp(formatJalali(...j)) || formatJalali(...j)} ${typeof fa === 'function' ? fa(hm) : hm}`;
  } catch (_) { return ''; }
}

function _plIsSupplierKind(kind) { return kind === 'supplier'; }
// side: 'supplier' = صورتحساب‌هایی که تأمین‌کنندگانِ ما فرستاده‌اند؛ 'customer' = صورتحساب خریدِ مشتریانِ ما.
function _plSideOfKind(kind) { return _plIsSupplierKind(kind) ? 'customer' : 'supplier'; }
function _plKindWords(kind) {
  return _plIsSupplierKind(kind)
    ? { party: 'تأمین‌کننده', where: '«مشتریان ← صورتحساب‌های دریافتی»' }
    : { party: 'مشتری', where: '«تأمین‌کنندگان ← حساب‌ها ← صورتحساب‌های دریافتی»' };
}

function _plCloseOverlay() {
  document.getElementById(_PL_OVERLAY_ID)?.remove();
}

function _plShowOverlay(title, bodyHtml) {
  _plCloseOverlay();
  document.getElementById('modals').insertAdjacentHTML('beforeend', `
    <div class="modal-overlay open" id="${_PL_OVERLAY_ID}" style="z-index:1001" onclick="if(event.target===this)_plCloseOverlay()">
      <div class="modal pl-modal">
        <div class="modal-header">
          <div class="modal-title">${title}</div>
          <button class="modal-close" onclick="_plCloseOverlay()">×</button>
        </div>
        <div class="modal-body" id="pl-body">${bodyHtml}</div>
      </div>
    </div>`);
}

function _plSetBody(html) {
  const el = document.getElementById('pl-body');
  if (el) el.innerHTML = html;
}

// ── فرستنده ──

async function openPartyTxSendPanel() {
  const view = window._partyTxPrintPayload;
  if (!view) { showToast('صورتحساب آماده نیست', 'error'); return; }
  const w = _plKindWords(view.partyKind);
  if (_plIsTeamSession()) { showToast(`ارسال به حساب ${w.party} فقط از حساب خود مدیر ممکن است`, 'error'); return; }
  if (!view.partyKind || view.partyId == null) { showToast('این صورتحساب قابل ارسال نیست', 'error'); return; }
  _plShowOverlay(`📤 ارسال به حساب تیم‌پالس ${w.party}`, '<div class="pl-loading">در حال بررسی اتصال…</div>');
  await _plRenderSendPanel();
}

async function _plRenderSendPanel() {
  const view = window._partyTxPrintPayload;
  if (!view) return;
  const w = _plKindWords(view.partyKind);
  const r = await _plApi('/links?workspace=' + encodeURIComponent(_plWorkspace()));
  if (!r.ok) { _plSetBody(`<div class="pl-error">${escapeHtml(_plErr(r, 'بررسی اتصال ناموفق بود'))}</div>`); return; }
  const link = (r.data.links || []).find(l => l.role === 'sender' && l.party_kind === view.partyKind && String(l.party_id) === String(view.partyId));
  view._plLink = link || null;
  if (!link) { _plSetBody(_plNotLinkedHtml(view)); _plRenderSentEmailInvites(); return; }
  const sent = await _plApi(`/statements/sent?workspace=${encodeURIComponent(_plWorkspace())}&link_id=${encodeURIComponent(link.id)}`);
  const list = sent.ok ? (sent.data.statements || []) : [];
  const internal = typeof _partyTxHasInternal === 'function' && _partyTxHasInternal(view);
  const historyHtml = list.length
    ? `<div class="pl-history">${list.map(s => `
        <div class="pl-history-row">
          <div><strong>نسخه ${fa(s.version)}</strong> · ${escapeHtml(s.period_label || s.title || '')}<div class="pl-sub">${escapeHtml(_plDate(s.created_at))}</div></div>
          <div class="pl-seen ${s.seen_at ? 'yes' : ''}">${s.seen_at ? '✓ دیده شد' : 'هنوز دیده نشده'}${_plResponseBadge(s)}</div>
          <button type="button" class="btn btn-ghost btn-sm" onclick="withdrawPartyStatement('${escapeHtml(s.id)}')">پس گرفتن</button>
        </div>`).join('')}</div>`
    : `<div class="pl-sub">هنوز صورتحسابی برای این ${w.party} نفرستاده‌اید.</div>`;
  _plSetBody(`
    <div class="pl-linked">✓ متصل به حساب تیم‌پالس <strong>${escapeHtml(link.receiver_name || w.party)}</strong></div>
    <div class="pl-sub">صورتحساب در حساب او، بخش ${w.where} دیده می‌شود. فقط ستون‌های همین قالب فرستاده می‌شود؛ یادداشت داخلی هرگز.</div>
    <div class="pl-summary">
      <div>بازه: <strong>${escapeHtml(view.periodLabel || 'همه تراکنش‌ها')}</strong></div>
      <div>قالب: <strong>${escapeHtml((_PARTY_TX_TEMPLATES[view.template] || {}).label || '')}</strong> · ${fa((view.items || []).length)} ردیف</div>
    </div>
    ${internal ? `<div class="tx-tpl-warn">🔒 قالب «داخلی» قابل ارسال نیست. اول در پنجره‌ی صورتحساب قالب «${w.party}» را انتخاب کنید.</div>` : ''}
    <div class="pl-actions">
      <button type="button" class="btn btn-primary" ${internal ? 'disabled' : ''} onclick="sendPartyStatementToAccount()">📤 ارسال این صورتحساب</button>
      <button type="button" class="btn btn-ghost" onclick="revokePartyLink('${escapeHtml(link.id)}')">قطع اتصال</button>
    </div>
    <div id="pl-claims-box"></div>
    <div class="pl-section-title">ارسال‌های قبلی</div>
    ${historyHtml}`);
  if (!_plIsSupplierKind(view.partyKind)) _plRenderClaimsInto('pl-claims-box', link.id);
  else _plRenderSentPaymentsInto('pl-claims-box', link.id);
}

// خریدار: وضعیت پرداخت‌هایی که برای تأیید تأمین‌کننده رفته‌اند.
const _PL_SENT_PAY_STATUS = { pending: 'منتظر تأیید تأمین‌کننده', confirmed: '✓ تأیید شد', rejected: '✗ رد شد' };
async function _plRenderSentPaymentsInto(boxId, linkId) {
  const box = document.getElementById(boxId);
  if (!box) return;
  const r = await _plApi(`/claims?workspace=${encodeURIComponent(_plWorkspace())}&role=sender&direction=to_receiver&link_id=${encodeURIComponent(linkId)}`);
  const list = (r.ok ? r.data.claims || [] : []).filter(c => c.status !== 'cancelled');
  if (!list.length) { box.innerHTML = '<div class="pl-sub">پرداخت‌های این بازه همراه صورتحساب می‌رود تا تأمین‌کننده دریافتشان را تأیید کند.</div>'; return; }
  box.innerHTML = `<div class="pl-section-title">💳 پرداخت‌های شما نزد تأمین‌کننده</div><div class="pl-history">${list.map(c => `
    <div class="pl-history-row">
      <div><strong>${fmt(c.amount)} ${escapeHtml(c.currency && c.currency !== 'تومان' ? c.currency : 'ت')}</strong>${c.method ? ` · ${escapeHtml(c.method)}` : ''}
        <div class="pl-sub">${escapeHtml(DateService.disp(c.paid_date) || c.paid_date || '')}${c.decision_note ? ` · ${escapeHtml(c.decision_note)}` : ''}</div></div>
      <div class="pl-claim-status ${c.status}">${_PL_SENT_PAY_STATUS[c.status] || c.status}</div>
      ${c.status === 'pending' ? `<button type="button" class="btn btn-ghost btn-sm" onclick="cancelSentSupplierPayment('${escapeHtml(c.id)}', '${escapeHtml(linkId)}')">پس گرفتن</button>` : ''}
    </div>`).join('')}</div>`;
}

async function cancelSentSupplierPayment(id, linkId) {
  const r = await _plApi(`/claims/${encodeURIComponent(id)}/cancel`, { body: {} });
  if (!r.ok) showToast(_plErr(r, 'ناموفق بود'), 'error');
  await _plRenderSentPaymentsInto('pl-claims-box', linkId);
}

function _plResponseBadge(s) {
  if (s.response_status === 'confirmed') return `<div class="pl-resp ok">✓ ${_plKindWords(s.party_kind).party} تأیید کرد</div>`;
  if (s.response_status === 'disputed') return `<div class="pl-resp bad">⚠ اعتراض: ${escapeHtml(s.response_note || '')}</div>`;
  return '';
}

// ── ارسال با ایمیل حساب تیم‌پالس طرف حساب (۱۴۰۵/۰۹/۱۰) ──
// درخواست و همین صورتحساب با هم می‌روند؛ گیرنده بعد از ورود می‌پذیرد و صورتحساب همان لحظه برایش ثبت می‌شود.
const _PL_PARTY_EMAIL_KEY = 'tp_pl_party_email_v1';
function _plPartyEmailKey(view) { return `${_plWorkspace()}:${view.partyKind}:${view.partyId}`; }
function _plRememberedEmail(view) {
  try { return (JSON.parse(localStorage.getItem(_PL_PARTY_EMAIL_KEY) || '{}') || {})[_plPartyEmailKey(view)] || ''; } catch (_) { return ''; }
}
// پیش‌فرض کادر ارسال: ایمیل یا شماره‌ی ثبت‌شده در پرونده‌ی همین مشتری/تأمین‌کننده (یا اعضای گروه).
function _plPartyContactGuess(view) {
  try {
    const list = (typeof allStudents !== 'undefined' && Array.isArray(allStudents) && allStudents.length) ? allStudents : (_db.students || []);
    const people = view.partyKind === 'family'
      ? list.filter(x => String(x.family_id) === String(view.partyId))
      : list.filter(x => String(x.id) === String(view.partyId));
    const withEmail = people.find(x => String(x.email || '').includes('@'));
    if (withEmail) return String(withEmail.email).trim().toLowerCase();
    const withPhone = people.find(x => String(x.phone || '').trim());
    return withPhone ? String(withPhone.phone).trim() : '';
  } catch (_) { return ''; }
}

function _plRememberEmail(view, email) {
  try {
    const map = JSON.parse(localStorage.getItem(_PL_PARTY_EMAIL_KEY) || '{}') || {};
    map[_plPartyEmailKey(view)] = email;
    localStorage.setItem(_PL_PARTY_EMAIL_KEY, JSON.stringify(map));
  } catch (_) {}
}

// محتوای صورتحساب برای ارسال (همان چیزی که در پیش‌نمایش دیده می‌شود).
function _plStatementBody(view) {
  const body = {
    html: _partyTxDocumentHtml(view, false),
    title: view.title || 'صورتحساب',
    period_label: view.periodLabel || '',
    balance: Number(view.balance || 0),
  };
  if (_plIsSupplierKind(view.partyKind)) {
    // پرداخت‌های همین بازه برای تأیید تأمین‌کننده؛ یادداشت داخلی و نام حساب بانکی ما فرستاده نمی‌شود.
    body.payments = (view.items || []).filter(it => it.kind === 'payment' && it.id != null && Number(it.credit) > 0).map(it => ({
      ref: 'exp:' + it.id,
      amount: Number(it.credit),
      currency: it.currency || 'تومان',
      paid_date: it.date || '',
      method: String(it.methodText || '').split(' · ')[0],
    }));
    body.payments_complete = view.period === 'all';
  }
  return body;
}

async function sendPartyStatementByEmail() {
  const view = window._partyTxPrintPayload;
  if (!view) return;
  if (typeof _partyTxHasInternal === 'function' && _partyTxHasInternal(view)) { showToast('قالب «داخلی» قابل ارسال نیست', 'error'); return; }
  const raw = _plLatinDigits(String(document.getElementById('pl-email')?.value || '').trim()).toLowerCase();
  // ایمیل یا شماره موبایلِ تأییدشده‌ی حساب تیم‌پالس طرف حساب.
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw);
  const phoneNorm = raw.replace(/[^0-9+]/g, '').replace(/^\+98/, '0').replace(/^0098/, '0').replace(/^9(\d{9})$/, '09$1');
  const isPhone = !isEmail && /^09\d{9}$/.test(phoneNorm);
  if (!isEmail && !isPhone) { showToast('ایمیل یا شماره موبایل را درست وارد کنید', 'error'); return; }
  const email = isEmail ? raw : '';
  const btn = document.getElementById('pl-email-btn');
  if (btn) btn.disabled = true;
  const r = await _plApi('/invites', {
    body: {
      workspace: _plWorkspace(),
      party_kind: view.partyKind,
      party_id: String(view.partyId),
      party_name: view.partyName || '',
      sender_name: view.brand || '',
      ...(isEmail ? { email } : { phone: phoneNorm }),
      statement: _plStatementBody(view),
    },
  });
  if (btn) btn.disabled = false;
  if (!r.ok) { showToast(_plErr(r, 'ارسال ناموفق بود'), 'error'); return; }
  _plRememberEmail(view, isEmail ? email : phoneNorm);
  showToast('درخواست و صورتحساب فرستاده شد ✓', 'success');
  await _plRenderSentEmailInvites();
}

async function _plRenderSentEmailInvites() {
  const view = window._partyTxPrintPayload;
  const box = document.getElementById('pl-email-sent');
  if (!view || !box) return;
  const r = await _plApi(`/invites/sent?workspace=${encodeURIComponent(_plWorkspace())}&party_kind=${encodeURIComponent(view.partyKind)}&party_id=${encodeURIComponent(String(view.partyId))}`);
  const list = r.ok ? (r.data.invites || []) : [];
  if (!list.length) { box.innerHTML = ''; return; }
  const w = _plKindWords(view.partyKind);
  box.innerHTML = `<div class="pl-history">${list.map(i => `
    <div class="pl-history-row">
      <div><strong dir="ltr">${escapeHtml(i.email)}</strong>${i.with_statement ? ' · همراه صورتحساب' : ''}<div class="pl-sub">فرستاده ${escapeHtml(_plDate(i.created_at))} · معتبر تا ${escapeHtml(_plDate(i.expires_at))}</div></div>
      <div class="pl-claim-status ${i.declined ? 'rejected' : 'pending'}">${i.declined ? '✗ رد کرد' : 'منتظر پذیرش'}</div>
      ${i.declined ? '' : `<button type="button" class="btn btn-ghost btn-sm" onclick="cancelSentEmailInvite('${escapeHtml(i.id)}')">لغو</button>`}
    </div>`).join('')}</div>
    <div class="pl-sub">اگر حسابی با این ایمیل در تیم‌پالس باشد، ${w.party} بعد از ورود درخواست را می‌بیند. با پذیرفتن، صورتحساب در بخش ${w.where} برایش می‌ماند و به شما خبر می‌دهیم.</div>`;
}

async function cancelSentEmailInvite(id) {
  const r = await _plApi(`/invites/sent/${encodeURIComponent(id)}/cancel`, { body: {} });
  if (!r.ok) showToast(_plErr(r, 'ناموفق بود'), 'error');
  await _plRenderSentEmailInvites();
}

function _plNotLinkedHtml(view) {
  const w = _plKindWords(view.partyKind);
  const internal = typeof _partyTxHasInternal === 'function' && _partyTxHasInternal(view);
  return `
    <div class="pl-sub"><strong>${escapeHtml(view.partyName || 'این ' + w.party)}</strong> هنوز به حساب تیم‌پالس خودش وصل نشده.</div>
    <div class="pl-card">
      <div class="pl-section-title" style="margin-top:0">✉️ ارسال با ایمیل یا شماره‌ی حساب تیم‌پالس ${w.party}</div>
      <div class="pl-sub">ایمیل یا شماره موبایلی را بنویسید که ${w.party} با آن در تیم‌پالس عضو شده (شماره باید در حسابش تأیید شده باشد). همین صورتحساب (${escapeHtml(view.periodLabel || 'همه تراکنش‌ها')} · قالب «${escapeHtml((_PARTY_TX_TEMPLATES[view.template] || {}).label || '')}») همراه درخواست می‌رود و بعد از پذیرفتن، در بخش ${w.where} او ثبت می‌شود.</div>
      ${internal ? `<div class="tx-tpl-warn">🔒 قالب «داخلی» قابل ارسال نیست. اول در پنجره‌ی صورتحساب قالب «${w.party}» را انتخاب کنید.</div>` : ''}
      <input class="form-input" id="pl-email" type="text" inputmode="email" dir="ltr" style="text-align:left" placeholder="name@example.com یا 09123456789" value="${escapeHtml(_plRememberedEmail(view) || _plPartyContactGuess(view))}">
      <div class="pl-actions" style="margin-top:0"><button type="button" class="btn btn-primary" id="pl-email-btn" ${internal ? 'disabled' : ''} onclick="sendPartyStatementByEmail()">📤 ارسال درخواست و صورتحساب</button></div>
      <div id="pl-email-sent"></div>
    </div>
    <div class="pl-section-title">یا با لینک اتصال</div>
    <ol class="pl-steps">
      <li>یک لینک اتصال یک‌بارمصرف بسازید (۷۲ ساعت اعتبار دارد).</li>
      <li>لینک را خودتان برای ${w.party} بفرستید (واتساپ، تلگرام، پیامک…).</li>
      <li>${w.party} با حساب تیم‌پالس خودش وارد می‌شود و اتصال را تأیید می‌کند.</li>
    </ol>
    <div class="pl-sub">فقط کسی که لینک را از شما بگیرد می‌تواند وصل شود. هر وقت خواستید اتصال را قطع کنید.</div>
    <div class="pl-actions"><button type="button" class="btn btn-primary" onclick="createPartyLinkInvite()">🔗 ساخت لینک اتصال</button></div>
    <div id="pl-invite"></div>`;
}

async function createPartyLinkInvite() {
  const view = window._partyTxPrintPayload;
  if (!view) return;
  const box = document.getElementById('pl-invite');
  if (box) box.innerHTML = '<div class="pl-loading">در حال ساخت لینک…</div>';
  const r = await _plApi('/invites', {
    body: {
      workspace: _plWorkspace(),
      party_kind: view.partyKind,
      party_id: String(view.partyId),
      party_name: view.partyName || '',
      sender_name: view.brand || '',
    },
  });
  if (!r.ok) { if (box) box.innerHTML = `<div class="pl-error">${escapeHtml(_plErr(r, 'ساخت لینک ناموفق بود'))}</div>`; return; }
  const url = r.data.url;
  const msg = `سلام، برای اینکه صورتحساب‌ها مستقیم در حساب تیم‌پالس شما بیاید، این لینک را باز کنید و اتصال را تأیید کنید (تا ۷۲ ساعت معتبر است):\n${url}\n\n— ${view.brand || ''}`;
  window._plInviteMessage = msg;
  if (box) box.innerHTML = `
    <div class="pl-invite">
      <input class="form-input" id="pl-invite-url" readonly value="${escapeHtml(url)}" style="direction:ltr;text-align:left">
      <div class="pl-actions">
        <button type="button" class="btn btn-ghost btn-sm" onclick="copyPartyLinkInvite()">📋 کپی پیام و لینک</button>
        <a class="btn btn-ghost btn-sm" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">واتساپ</a>
        <a class="btn btn-ghost btn-sm" href="https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent('لینک اتصال صورتحساب‌ها در تیم‌پالس')}" target="_blank" rel="noopener">تلگرام</a>
      </div>
      <div class="pl-sub">بعد از اینکه ${_plKindWords(view.partyKind).party} تأیید کرد، دوباره «📤 ارسال به حساب ${_plKindWords(view.partyKind).party}» را بزنید.</div>
    </div>`;
}

function copyPartyLinkInvite() {
  copyToClipboard(window._plInviteMessage || document.getElementById('pl-invite-url')?.value || '', 'پیام و لینک اتصال کپی شد ✓');
}

async function sendPartyStatementToAccount() {
  const view = window._partyTxPrintPayload;
  const link = view && view._plLink;
  if (!view || !link) return;
  if (typeof _partyTxHasInternal === 'function' && _partyTxHasInternal(view)) {
    showToast('قالب «داخلی» قابل ارسال نیست', 'error');
    return;
  }
  const body = { workspace: _plWorkspace(), link_id: link.id, ..._plStatementBody(view) };
  const r = await _plApi('/statements', { body });
  if (!r.ok) { showToast(_plErr(r, 'ارسال ناموفق بود'), 'error'); return; }
  const extra = r.data.new_payments ? ` · ${fa(r.data.new_payments)} پرداخت برای تأیید` : '';
  showToast(`صورتحساب (نسخه ${fa(r.data.version)}) به حساب ${_plKindWords(view.partyKind).party} فرستاده شد${extra} ✓`, 'success');
  await _plRenderSendPanel();
}

async function withdrawPartyStatement(id) {
  if (typeof tpConfirm === 'function' && !await tpConfirm('این صورتحساب از حساب طرف مقابل برداشته شود؟')) return;
  const r = await _plApi(`/statements/${encodeURIComponent(id)}/withdraw`, { body: {} });
  if (!r.ok) { showToast(_plErr(r, 'ناموفق بود'), 'error'); return; }
  showToast('صورتحساب پس گرفته شد ✓', 'success');
  if (window._partyTxPrintPayload?._plLink) await _plRenderSendPanel();
  else await _plRenderInbox();
}

async function revokePartyLink(id) {
  if (typeof tpConfirm === 'function' && !await tpConfirm('اتصال قطع شود؟ صورتحساب‌های فرستاده‌شده هم دیگر برای طرف مقابل نمایش داده نمی‌شوند.')) return;
  const r = await _plApi(`/links/${encodeURIComponent(id)}/revoke`, { body: {} });
  if (!r.ok) { showToast(_plErr(r, 'ناموفق بود'), 'error'); return; }
  showToast('اتصال قطع شد', 'success');
  if (document.getElementById('pl-inbox')) await _plRenderInbox();
  else await _plRenderSendPanel();
}

// ── گیرنده: پذیرفتن لینک ──

function _tpRememberPartyLinkFromUrl() {
  try {
    const token = new URLSearchParams(window.location.search).get('party_link');
    if (token && /^[A-Za-z0-9_-]{20,64}$/.test(token)) localStorage.setItem(TP_PENDING_PARTY_LINK_KEY, token);
  } catch (_) {}
}

async function _tpCheckPendingPartyLink() {
  let token = null;
  try { token = localStorage.getItem(TP_PENDING_PARTY_LINK_KEY); } catch (_) {}
  if (!token) return;
  if (_plIsTeamSession()) {
    showToast('برای پذیرفتن اتصال صورتحساب، با حساب خودتان (نه حساب تیمی) وارد شوید', 'error');
    return;
  }
  const r = await _plApi('/invites/' + encodeURIComponent(token));
  if (!r.ok) {
    if (r.status && r.status !== 401 && r.status !== 503) {
      try { localStorage.removeItem(TP_PENDING_PARTY_LINK_KEY); } catch (_) {}
      showToast(_plErr(r, 'لینک اتصال معتبر نیست'), 'error');
    }
    return;
  }
  const sender = escapeHtml(r.data.sender_name || 'یک کسب‌وکار');
  const party = escapeHtml(r.data.party_name || '');
  const asSupplier = _plIsSupplierKind(r.data.party_kind);
  const intro = asSupplier
    ? `<strong>${sender}</strong> (مشتری شما) می‌خواهد صورتحساب خریدها و پرداخت‌هایش ${party ? `به «${party}»` : 'به شما'} را مستقیم به حساب تیم‌پالس شما بفرستد تا با حساب خودتان تطبیق دهید.`
    : `<strong>${sender}</strong> می‌خواهد صورتحساب‌های ${party ? `«${party}»` : 'شما'} را مستقیم به حساب تیم‌پالس شما بفرستد.`;
  _plShowOverlay('🔗 درخواست اتصال صورتحساب', `
    <div class="pl-sub" style="font-size:13px;line-height:2">${intro}</div>
    <div class="pl-sub">صورتحساب‌ها در بخش ${_plKindWords(r.data.party_kind).where} دیده می‌شوند. فقط صورتحساب برای شما فرستاده می‌شود؛ هیچ اطلاعاتی از حساب شما به فرستنده نمی‌رود جز نام حساب و اینکه صورتحساب را دیده‌اید یا نه. هر وقت خواستید اتصال را قطع کنید.</div>
    <div class="pl-sub">اگر این کسب‌وکار را نمی‌شناسید، نپذیرید.</div>
    <div class="pl-actions">
      <button type="button" class="btn btn-primary" onclick="acceptPendingPartyLink()">پذیرفتن</button>
      <button type="button" class="btn btn-ghost" onclick="declinePendingPartyLink()">نه، ممنون</button>
    </div>`);
}

async function acceptPendingPartyLink() {
  let token = null;
  try { token = localStorage.getItem(TP_PENDING_PARTY_LINK_KEY); } catch (_) {}
  if (!token) { _plCloseOverlay(); return; }
  const r = await _plApi('/invites/' + encodeURIComponent(token) + '/accept', { body: { workspace: _plWorkspace() } });
  if (!r.ok && r.status === 0) { showToast(_plErr(r, 'ارتباط با سرور برقرار نشد'), 'error'); return; }
  try { localStorage.removeItem(TP_PENDING_PARTY_LINK_KEY); } catch (_) {}
  _plCloseOverlay();
  if (!r.ok) { showToast(_plErr(r, 'اتصال ناموفق بود'), 'error'); return; }
  showToast(`به «${r.data.link?.sender_name || 'فرستنده'}» وصل شدید ✓`, 'success');
  if (_plIsSupplierKind(r.data.link?.party_kind)) _plRememberCustomerInbox(true);
}

function declinePendingPartyLink() {
  try { localStorage.removeItem(TP_PENDING_PARTY_LINK_KEY); } catch (_) {}
  _plCloseOverlay();
}

// ── گیرنده: درخواست‌های اتصال با ایمیل ──

async function _plFetchIncomingInvites() {
  const r = await _plApi('/invites/incoming');
  const list = r.ok ? (r.data.invites || []) : [];
  window._plIncomingInvites = list;
  return list;
}

function _plIncomingInvitesHtml(list) {
  return list.map(i => {
    const w = _plKindWords(i.party_kind);
    const who = `<strong>${escapeHtml(i.sender_name || 'یک کسب‌وکار')}</strong>${_plIsSupplierKind(i.party_kind) ? ' (مشتری شما)' : ''}`;
    return `<div class="pl-card" style="margin-bottom:8px">
      <div class="pl-sub" style="font-size:13px;line-height:2">${who} می‌خواهد صورتحساب‌ها${i.party_name ? ` («${escapeHtml(i.party_name)}»)` : ''} را مستقیم به حساب تیم‌پالس شما بفرستد${i.with_statement ? ' و یک صورتحساب هم همراهش فرستاده' : ''}.</div>
      <div class="pl-sub">صورتحساب‌ها در بخش ${w.where} دیده می‌شوند. از حساب شما چیزی به فرستنده نمی‌رود جز نام حساب و اینکه صورتحساب را دیده‌اید یا نه. اگر این کسب‌وکار را نمی‌شناسید، نپذیرید.</div>
      <div class="pl-actions" style="margin-top:0">
        <button type="button" class="btn btn-primary btn-sm" onclick="acceptIncomingPartyInvite('${escapeHtml(i.id)}')">پذیرفتن</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="declineIncomingPartyInvite('${escapeHtml(i.id)}')">رد</button>
      </div>
    </div>`;
  }).join('');
}

async function openIncomingPartyInvites() {
  const list = window._plIncomingInvites || await _plFetchIncomingInvites();
  if (!list.length) { _plCloseOverlay(); return; }
  _plShowOverlay('🔗 درخواست اتصال صورتحساب', `<div id="pl-incoming">${_plIncomingInvitesHtml(list)}</div>`);
}

async function acceptIncomingPartyInvite(id) {
  const inv = (window._plIncomingInvites || []).find(i => i.id === id);
  const r = await _plApi(`/invites/incoming/${encodeURIComponent(id)}/accept`, { body: { workspace: _plWorkspace() } });
  if (!r.ok) { showToast(_plErr(r, 'اتصال ناموفق بود'), 'error'); }
  else {
    showToast(`به «${r.data.link?.sender_name || 'فرستنده'}» وصل شدید ✓`, 'success');
    if (_plIsSupplierKind(r.data.link?.party_kind)) { _plRememberCustomerInbox(true); window._plCustomerInbox = null; }
  }
  const rest = await _plFetchIncomingInvites();
  if (document.getElementById('pl-page-inbox')) {
    await _tpRenderPartyInboxPage('pl-page-inbox', 'supplier');
    if (!document.getElementById(_PL_OVERLAY_ID)) return;
  }
  if (rest.length) { openIncomingPartyInvites(); return; }
  if (r.ok && r.data.statement_delivered) { await openReceivedStatements(_plSideOfKind(r.data.link?.party_kind || inv?.party_kind)); return; }
  _plCloseOverlay();
}

async function declineIncomingPartyInvite(id) {
  if (typeof tpConfirm === 'function' && !await tpConfirm('این درخواست رد شود؟ فرستنده می‌بیند که رد کرده‌اید.')) return;
  const r = await _plApi(`/invites/incoming/${encodeURIComponent(id)}/decline`, { body: {} });
  if (!r.ok) showToast(_plErr(r, 'ناموفق بود'), 'error');
  const rest = await _plFetchIncomingInvites();
  if (document.getElementById('pl-page-inbox')) {
    await _tpRenderPartyInboxPage('pl-page-inbox', 'supplier');
    if (!document.getElementById(_PL_OVERLAY_ID)) return;
  }
  if (rest.length) openIncomingPartyInvites(); else _plCloseOverlay();
}

// ── گیرنده: صورتحساب‌های دریافتی ──

async function _tpCheckReceivedStatements() {
  if (_plIsTeamSession() || window._plInboxNotified) return;
  const incoming = await _plFetchIncomingInvites();
  if (incoming.length && !document.getElementById(_PL_OVERLAY_ID)) {
    window._plInboxNotified = true;
    openIncomingPartyInvites();
    return;
  }
  const claims = await _plApi(`/claims?workspace=${encodeURIComponent(_plWorkspace())}&role=sender&status=pending`);
  if (claims.ok && claims.data.pending > 0 && !document.getElementById(_PL_OVERLAY_ID)) {
    window._plInboxNotified = true;
    _plShowOverlay('💳 پرداخت اعلام‌شده', `
      <div class="pl-sub" style="font-size:13px">${fa(claims.data.pending)} مشتری اعلام کرده‌اند که پرداخت کرده‌اند و منتظر تأیید شما هستند.</div>
      <div class="pl-actions">
        <button type="button" class="btn btn-primary" onclick="openPartyPaymentClaims()">بررسی</button>
        <button type="button" class="btn btn-ghost" onclick="_plCloseOverlay()">بعداً</button>
      </div>`);
    return;
  }
  const r = await _plApi('/statements/received?workspace=' + encodeURIComponent(_plWorkspace()));
  if (!r.ok) return;
  window._plInboxCache = r.data;
  window._plInboxNotified = true;
  _plRememberCustomerInbox((r.data.statements || []).some(x => _plIsSupplierKind(x.party_kind)));
  if (!(r.data.unseen > 0) || document.getElementById(_PL_OVERLAY_ID)) return;
  const unseenRows = (r.data.statements || []).filter(x => !x.seen_at);
  const senders = [...new Set(unseenRows.map(x => x.sender_name).filter(Boolean))];
  // اگر همه‌ی تازه‌ها از یک جهت‌اند همان بخش باز شود؛ وگرنه بخش تأمین‌کنندگان (جهت قدیمی).
  const sides = [...new Set(unseenRows.map(x => _plSideOfKind(x.party_kind)))];
  const side = sides.length === 1 ? sides[0] : 'supplier';
  const where = sides.length > 1
    ? '«تأمین‌کنندگان» و «مشتریان» ← صورتحساب‌های دریافتی'
    : _plKindWords(side === 'customer' ? 'supplier' : 'student').where;
  _plShowOverlay('📥 صورتحساب تازه', `
    <div class="pl-sub" style="font-size:13px">${fa(r.data.unseen)} صورتحساب تازه${senders.length ? ` از ${escapeHtml(senders.slice(0, 3).join('، '))}` : ''} دریافت کرده‌اید.</div>
    <div class="pl-sub">بعداً هم از ${where} در دسترس است.</div>
    <div class="pl-actions">
      <button type="button" class="btn btn-primary" onclick="openReceivedStatements('${side}')">مشاهده</button>
      <button type="button" class="btn btn-ghost" onclick="_plCloseOverlay()">بعداً</button>
    </div>`);
}

// بنر بالای صفحه‌ی تأمین‌کنندگان (فقط وقتی اتصال یا صورتحسابی هست).
async function _partyInboxBannerHtml() {
  if (_plIsTeamSession()) return '';
  const ws = encodeURIComponent(_plWorkspace());
  const [st, ln] = await Promise.all([_plApi('/statements/received?workspace=' + ws), _plApi('/links?workspace=' + ws)]);
  if (!st.ok) return '';
  const receiving = (ln.ok ? ln.data.links || [] : []).filter(l => l.role === 'receiver' && !_plIsSupplierKind(l.party_kind));
  const rows = (st.data.statements || []).filter(x => !_plIsSupplierKind(x.party_kind));
  const total = rows.length;
  const incoming = (await _plFetchIncomingInvites()).filter(i => !_plIsSupplierKind(i.party_kind)).length;
  if (incoming) {
    return `<div class="pl-banner" onclick="openIncomingPartyInvites()">
      <span>🔗 ${fa(incoming)} درخواست اتصال صورتحساب منتظر پاسخ شما</span><span class="pl-badge">بررسی</span></div>`;
  }
  if (!total && !receiving.length) return '';
  const unseen = rows.filter(x => !x.seen_at).length;
  return `<div class="pl-banner" onclick="openReceivedStatements('supplier')">
    <span>📥 صورتحساب‌های دریافتی از ${fa(receiving.length)} کسب‌وکار متصل</span>
    ${unseen ? `<span class="pl-badge">${fa(unseen)} جدید</span>` : `<span class="pl-sub">${fa(total)} صورتحساب</span>`}
  </div>`;
}

// بنر بالای صفحه‌ی مشتریان: صورتحساب خریدی که مشتریانِ متصل (که ما تأمین‌کننده‌شانیم) فرستاده‌اند.
// فقط وقتی این حساب چنین اتصالی دارد درخواست می‌زند (پرچم محلی + کش ۳۰ ثانیه).
const _PL_CUSTOMER_INBOX_KEY = 'tp_pl_customer_inbox_v1';
function _plRememberCustomerInbox(on) {
  try { if (on) localStorage.setItem(_PL_CUSTOMER_INBOX_KEY + ':' + _plWorkspace(), '1'); } catch (_) {}
}
function _plHasCustomerInbox() {
  try { return localStorage.getItem(_PL_CUSTOMER_INBOX_KEY + ':' + _plWorkspace()) === '1'; } catch (_) { return false; }
}

async function _tpInjectCustomerInboxBanner() {
  if (_plIsTeamSession()) return;
  _plInjectDiscoverEntry();
  if (!_plHasCustomerInbox()) return;
  const now = Date.now();
  const ws = _plWorkspace();
  let info = window._plCustomerInbox;
  if (!info || info.ws !== ws || now - info.at > 30000) {
    const q = encodeURIComponent(ws);
    const [st, ln, pc] = await Promise.all([
      _plApi('/statements/received?workspace=' + q), _plApi('/links?workspace=' + q),
      _plApi(`/claims?workspace=${q}&role=receiver&direction=to_receiver&status=pending`),
    ]);
    if (!st.ok) return;
    const links = (ln.ok ? ln.data.links || [] : []).filter(l => l.role === 'receiver' && _plIsSupplierKind(l.party_kind));
    const rows = (st.data.statements || []).filter(x => _plIsSupplierKind(x.party_kind));
    info = { ws, at: now, links: links.length, total: rows.length, unseen: rows.filter(x => !x.seen_at).length, pays: pc.ok ? (pc.data.pending || 0) : 0 };
    window._plCustomerInbox = info;
  }
  const content = document.getElementById('content');
  if (!content || currentPage !== 'students' || (!info.links && !info.total) || content.querySelector('.pl-banner.customers')) return;
  const html = `<div class="pl-banner customers" onclick="openReceivedStatements('customer')">
    <span>📥 صورتحساب خرید از ${fa(info.links)} مشتری متصل</span>
    ${info.pays ? `<span class="pl-badge">${fa(info.pays)} پرداخت منتظر تأیید</span>` : ''}
    ${info.unseen ? `<span class="pl-badge">${fa(info.unseen)} جدید</span>` : (info.pays ? '' : `<span class="pl-sub">${fa(info.total)} صورتحساب</span>`)}
  </div>`;
  const nav = content.firstElementChild;
  if (nav) nav.insertAdjacentHTML('afterend', html);
  else content.insertAdjacentHTML('afterbegin', html);
}

// ── «مشتریان عضو تیم‌پالس» (۱۴۰۵/۰۹/۱۱) ──
// شماره (و ایمیل اگر ثبت شده) مشتری‌ها با حساب‌های تیم‌پالس تطبیق داده می‌شود؛ سرور فقط شماره‌ی تأییدشده و ایمیل
// تأییدشده (گوگل) را، آن هم برای حساب‌هایی که «مرا پیدا نکنند» را نزده‌اند، می‌شمارد و نام یا شناسه‌ی حساب نمی‌دهد.
function _plInjectDiscoverEntry() {
  const content = document.getElementById('content');
  if (!content || currentPage !== 'students' || content.querySelector('.pl-discover-entry')) return;
  const html = `<button type="button" class="pl-discover-entry" onclick="openPartyDiscover()">🔎 کدام مشتری‌ها عضو تیم‌پالس‌اند؟</button>`;
  const nav = content.firstElementChild;
  if (nav) nav.insertAdjacentHTML('afterend', html);
  else content.insertAdjacentHTML('afterbegin', html);
}

async function openPartyDiscover() {
  _plShowOverlay('👥 مشتریان عضو تیم‌پالس', '<div id="pl-discover"><div class="pl-loading">در حال بررسی مشتری‌ها…</div></div>');
  await _plRenderDiscover();
}

function _plDiscoverBrand() {
  try { return (META && META.appTitle) || 'TeamPulse'; } catch (_) { return 'TeamPulse'; }
}

async function _plRenderDiscover() {
  const box = () => document.getElementById('pl-discover');
  if (_plIsTeamSession()) { _plSetBody('<div id="pl-discover" class="pl-sub">این بخش فقط در حساب خود صاحب کسب‌وکار در دسترس است.</div>'); return; }
  try {
    if (typeof _ensureBusinessPartLoaded === 'function') { await _ensureBusinessPartLoaded('students'); await _ensureBusinessPartLoaded('families'); }
  } catch (e) { /* offline cache */ }
  try {
    if (window.api?.students?.getAll) allStudents = await window.api.students.getAll();
    if (window.api?.families?.getAll) FAMILIES = await window.api.families.getAll();
  } catch (e) {}
  const isClient = s => typeof _partyRoles !== 'function' || _partyRoles(s).is_client;
  const customers = (allStudents || []).filter(s => isClient(s) && (String(s.phone || '').trim() || String(s.email || '').trim()));
  if (!customers.length) { _plSetBody('<div id="pl-discover" class="pl-sub">هیچ مشتری‌ای شماره موبایل ثبت‌شده ندارد.</div>'); return; }
  const ws = _plWorkspace();
  const matches = new Map();
  for (let i = 0; i < customers.length; i += 500) {
    const chunk = customers.slice(i, i + 500).map(s => ({ key: 's:' + s.id, phone: s.phone || '', email: s.email || '' }));
    const r = await _plApi('/discover', { body: { workspace: ws, contacts: chunk } });
    if (!r.ok) { _plSetBody(`<div id="pl-discover" class="pl-error">${escapeHtml(_plErr(r, 'بررسی انجام نشد'))}</div>`); return; }
    (r.data.matches || []).forEach(m => matches.set(m.key, m));
  }
  const q = encodeURIComponent(ws);
  const [ln, sent] = await Promise.all([_plApi('/links?workspace=' + q), _plApi('/invites/sent-all?workspace=' + q)]);
  const links = (ln.ok ? ln.data.links || [] : []).filter(l => l.role === 'sender');
  const invites = sent.ok ? (sent.data.invites || []) : [];
  const famById = new Map((FAMILIES || []).map(f => [String(f.id), f]));
  const nameOf = s => `${s.name || ''} ${s.lname || ''}`.trim() || '—';
  // مشتری‌های یک خانواده یک صورتحساب مشترک دارند؛ اتصال برای خانواده ساخته می‌شود.
  const rows = new Map();
  customers.forEach(s => {
    const m = matches.get('s:' + s.id);
    if (!m) return;
    const fam = s.family_id ? famById.get(String(s.family_id)) : null;
    const party = fam ? { kind: 'family', id: String(fam.id), name: fam.name || nameOf(s) } : { kind: 'student', id: String(s.id), name: nameOf(s) };
    const pk = party.kind + ':' + party.id;
    if (!rows.has(pk)) rows.set(pk, { ...party, people: [], target: m });
    rows.get(pk).people.push({ name: nameOf(s), by: m.by });
  });
  window._plDiscoverRows = rows;
  const statusOf = r => {
    if (links.some(l => l.party_kind === r.kind && String(l.party_id) === r.id)) return 'linked';
    const inv = invites.find(i => i.party_kind === r.kind && String(i.party_id) === r.id);
    if (inv) return inv.declined ? 'declined' : 'pending';
    return 'none';
  };
  const list = [...rows.values()].map(r => ({ ...r, status: statusOf(r) }));
  const toSend = list.filter(r => r.status === 'none');
  window._plDiscoverToSend = toSend.map(r => r.kind + ':' + r.id);
  const statusHtml = (r, pk) => r.status === 'linked'
    ? `<span class="pl-claim-status confirmed">✓ متصل</span><button type="button" class="btn btn-ghost btn-sm" onclick="openDiscoverStatement('${escapeHtml(pk)}')">📑 صورتحساب</button>`
    : r.status === 'pending' ? '<span class="pl-claim-status pending">منتظر پذیرش</span>'
    : r.status === 'declined' ? '<span class="pl-claim-status rejected">رد کرد</span>'
    : `<button type="button" class="btn btn-primary btn-sm" onclick="sendDiscoverInvite('${escapeHtml(pk)}')">📤 درخواست اتصال</button>`;
  const body = list.length ? list.map(r => {
    const pk = r.kind + ':' + r.id;
    const who = r.kind === 'family' ? `<div class="pl-sub">${escapeHtml(r.people.map(p => p.name).join('، '))}</div>` : '';
    return `<div class="pl-history-row">
      <div><strong>${escapeHtml(r.name)}</strong>${r.kind === 'family' ? ' <span class="pl-sub">(گروه)</span>' : ''}${who}
        <div class="pl-sub">${r.target.by === 'phone' ? '📱 با شماره موبایل تأییدشده' : '✉️ با ایمیل تأییدشده'}</div></div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${statusHtml(r, pk)}</div>
    </div>`;
  }).join('') : '<div class="pl-sub">هنوز هیچ‌کدام از مشتری‌هایتان با شماره‌ی تأییدشده در تیم‌پالس عضو نشده‌اند.</div>';
  if (!box()) return;
  _plSetBody(`<div id="pl-discover">
    <div class="pl-sub" style="font-size:13px">از ${fa(customers.length)} مشتری که شماره دارند، <strong>${fa(list.length)}</strong> ${list.length ? 'نفر/گروه' : ''} عضو تیم‌پالس‌اند.</div>
    ${toSend.length > 1 ? `<div class="pl-actions"><button type="button" class="btn btn-primary btn-sm" onclick="sendDiscoverInviteAll()">📤 درخواست اتصال برای همه (${fa(toSend.length)})</button></div>` : ''}
    <div class="pl-history" style="margin-top:8px">${body}</div>
    <div class="pl-sub" style="margin-top:10px;line-height:1.9">فقط کسانی نشان داده می‌شوند که شماره یا ایمیلشان را در تیم‌پالس تأیید کرده‌اند و «مرا پیدا نکنند» را نزده‌اند. با پذیرفتن درخواست، صورتحساب‌هایشان با یک کلیک از «📑 صورتحساب» برایشان می‌رود.</div>
  </div>`);
}

async function _plSendDiscoverInvite(pk) {
  const r = (window._plDiscoverRows || new Map()).get(pk);
  if (!r) return false;
  const body = { workspace: _plWorkspace(), party_kind: r.kind, party_id: r.id, party_name: r.name, sender_name: _plDiscoverBrand() };
  if (r.target.by === 'phone') body.phone = r.target.phone; else body.email = r.target.email;
  const res = await _plApi('/invites', { body });
  if (!res.ok) { showToast(_plErr(res, 'ارسال درخواست انجام نشد'), 'error'); return false; }
  return true;
}

async function sendDiscoverInvite(pk) {
  if (await _plSendDiscoverInvite(pk)) showToast('درخواست اتصال فرستاده شد ✓', 'success');
  await _plRenderDiscover();
}

async function sendDiscoverInviteAll() {
  const rows = [...(window._plDiscoverRows || new Map()).keys()];
  if (typeof tpConfirm === 'function' && !await tpConfirm(`برای همه‌ی مشتری‌های عضو که هنوز درخواستی نگرفته‌اند درخواست اتصال فرستاده شود؟ هر کدام در حساب خودشان می‌پذیرند یا رد می‌کنند.`)) return;
  let sent = 0;
  const pending = (window._plDiscoverToSend || []).filter(pk => rows.includes(pk));
  for (const pk of pending) { if (await _plSendDiscoverInvite(pk)) sent++; }
  showToast(`${fa(sent)} درخواست اتصال فرستاده شد ✓`, 'success');
  await _plRenderDiscover();
}

async function openDiscoverStatement(pk) {
  const r = (window._plDiscoverRows || new Map()).get(pk);
  if (!r) return;
  _plCloseOverlay();
  try { await _tpEnsureChunk('app-finance.js'); } catch (e) {}
  if (r.kind === 'family' && typeof openFamilyTransactions === 'function') return openFamilyTransactions(Number(r.id));
  if (typeof openStudentTransactions === 'function') return openStudentTransactions(Number(r.id));
}

// صفحه‌ی ثابت «📥 صورتحساب‌های دریافتی» (تب تأمین‌کنندگان): همیشه دیده می‌شود، حتی وقتی خالی است،
// تا جای صورتحساب‌ها برای کاربر (و مدیر سایت هنگام «ورود به حساب») معلوم باشد. خطاها هم نمایش داده می‌شوند.
function _plShowSupplierInboxCount(rows) {
  const badge = document.getElementById('supplier-inbox-count');
  if (!badge) return;
  const count = rows.filter(row => !_plIsSupplierKind(row.party_kind) && !row.seen_at).length;
  badge.hidden = !count;
  badge.textContent = count ? fa(count) : '';
}

async function _plUpdateSupplierInboxCount() {
  const badge = document.getElementById('supplier-inbox-count');
  if (!badge || _plIsTeamSession()) return;
  const ws = _plWorkspace();
  const result = await _plApi('/statements/received?workspace=' + encodeURIComponent(ws));
  if (result.ok && ws === _plWorkspace() && badge === document.getElementById('supplier-inbox-count')) {
    _plShowSupplierInboxCount(result.data.statements || []);
  }
}

async function _tpRenderPartyInboxPage(boxId, side) {
  const box = document.getElementById(boxId);
  if (!box) return;
  const card = inner => `<div class="table-card" style="padding:14px 16px">${inner}</div>`;
  if (_plIsTeamSession()) {
    box.innerHTML = card('<div class="pl-sub">صورتحساب‌های دریافتی فقط در حساب خود صاحب کسب‌وکار دیده می‌شود.</div>');
    return;
  }
  const customerSide = side === 'customer';
  const ws = encodeURIComponent(_plWorkspace());
  const [st, ln, inc] = await Promise.all([
    _plApi('/statements/received?workspace=' + ws), _plApi('/links?workspace=' + ws), _plFetchIncomingInvites(),
  ]);
  if (!document.getElementById(boxId)) return;
  if (!st.ok) {
    box.innerHTML = card(`<div class="pl-error">${escapeHtml(_plErr(st, 'دریافت صورتحساب‌ها ناموفق بود'))}</div>`);
    return;
  }
  const links = (ln.ok ? ln.data.links || [] : []).filter(l => l.role === 'receiver' && _plIsSupplierKind(l.party_kind) === customerSide);
  const statements = (st.data.statements || []).filter(s => _plIsSupplierKind(s.party_kind) === customerSide);
  if (!customerSide) _plShowSupplierInboxCount(statements);
  const incoming = inc.filter(i => _plIsSupplierKind(i.party_kind) === customerSide);
  const byLink = new Map();
  statements.forEach(s => { if (!byLink.has(s.link_id)) byLink.set(s.link_id, []); byLink.get(s.link_id).push(s); });
  const incomingHtml = incoming.length
    ? `<div class="pl-section-title" style="margin-top:0">🔗 درخواست اتصال منتظر پاسخ</div>${_plIncomingInvitesHtml(incoming)}`
    : '';
  const groups = links.map(l => {
    const rows = byLink.get(l.id) || [];
    return `<div class="pl-group">
      <div class="pl-group-head">
        <div><strong>${escapeHtml(l.sender_name || 'کسب‌وکار')}</strong>${l.party_name ? `<div class="pl-sub">برای: ${escapeHtml(l.party_name)}</div>` : ''}</div>
        <button type="button" class="btn btn-ghost btn-sm" onclick="revokePartyLinkFromPage('${escapeHtml(l.id)}')">قطع اتصال</button>
      </div>
      ${rows.length ? rows.map(s => `
        <div class="pl-history-row clickable ${s.seen_at ? '' : 'unseen'}" onclick="openReceivedStatementFromPage('${escapeHtml(s.id)}')">
          <div><strong>${escapeHtml(s.title || 'صورتحساب')}</strong> · نسخه ${fa(s.version)}<div class="pl-sub">${escapeHtml(s.period_label || '')} · ${escapeHtml(_plDate(s.created_at))}</div></div>
          ${s.balance != null ? `<div class="pl-amount">${escapeHtml(_plBalanceText(s.balance, s.party_kind))}</div>` : ''}
          ${s.seen_at ? '' : '<span class="pl-badge">جدید</span>'}
        </div>`).join('') : '<div class="pl-sub">هنوز صورتحسابی نفرستاده.</div>'}
    </div>`;
  }).join('');
  const empty = !incoming.length && !links.length
    ? `<div class="empty" style="padding:28px 12px"><span>📥</span>هنوز هیچ کسب‌وکاری به این حساب وصل نشده.<br>
        <small style="color:var(--text3);line-height:2">وقتی کسب‌وکاری که از او خرید می‌کنید صورتحسابش را بفرستد، درخواست اتصال و صورتحساب‌ها همین‌جا نمایش داده می‌شود.</small></div>`
    : '';
  box.innerHTML = card(`${incomingHtml}${groups}${empty}`);
}

async function openReceivedStatementFromPage(id) {
  _plShowOverlay('📥 صورتحساب دریافتی', '<div class="pl-loading">در حال باز کردن…</div>');
  await openReceivedStatement(id);
}

async function revokePartyLinkFromPage(id) {
  if (typeof tpConfirm === 'function' && !await tpConfirm('اتصال قطع شود؟ صورتحساب‌های این کسب‌وکار دیگر برای شما نمایش داده نمی‌شوند.')) return;
  const r = await _plApi(`/links/${encodeURIComponent(id)}/revoke`, { body: {} });
  if (!r.ok) { showToast(_plErr(r, 'ناموفق بود'), 'error'); return; }
  showToast('اتصال قطع شد', 'success');
  await _tpRenderPartyInboxPage('pl-page-inbox', 'supplier');
}

async function openReceivedStatements(side) {
  window._plInboxSide = side === 'customer' ? 'customer' : 'supplier';
  const title = window._plInboxSide === 'customer' ? '📥 صورتحساب خرید مشتریان' : '📥 صورتحساب‌های دریافتی';
  _plShowOverlay(title, '<div id="pl-inbox"><div class="pl-loading">در حال دریافت…</div></div>');
  await _plRenderInbox();
}

async function _plRenderInbox() {
  const ws = encodeURIComponent(_plWorkspace());
  const [st, ln] = await Promise.all([_plApi('/statements/received?workspace=' + ws), _plApi('/links?workspace=' + ws)]);
  if (!st.ok) { _plSetBody(`<div id="pl-inbox" class="pl-error">${escapeHtml(_plErr(st, 'دریافت ناموفق بود'))}</div>`); return; }
  const customerSide = window._plInboxSide === 'customer';
  const links = (ln.ok ? ln.data.links || [] : []).filter(l => l.role === 'receiver' && _plIsSupplierKind(l.party_kind) === customerSide);
  const statements = (st.data.statements || []).filter(s => _plIsSupplierKind(s.party_kind) === customerSide);
  const byLink = new Map();
  statements.forEach(s => { if (!byLink.has(s.link_id)) byLink.set(s.link_id, []); byLink.get(s.link_id).push(s); });
  const groups = links.map(l => {
    const rows = byLink.get(l.id) || [];
    return `<div class="pl-group">
      <div class="pl-group-head">
        <div><strong>${escapeHtml(l.sender_name || 'کسب‌وکار')}</strong>${customerSide ? ' <span class="pl-sub">(مشتری شما)</span>' : ''}${l.party_name ? `<div class="pl-sub">${customerSide ? 'به نام' : 'برای'}: ${escapeHtml(l.party_name)}</div>` : ''}</div>
        <button type="button" class="btn btn-ghost btn-sm" onclick="revokePartyLink('${escapeHtml(l.id)}')">قطع اتصال</button>
      </div>
      ${rows.length ? rows.map(s => `
        <div class="pl-history-row clickable ${s.seen_at ? '' : 'unseen'}" onclick="openReceivedStatement('${escapeHtml(s.id)}')">
          <div><strong>${escapeHtml(s.title || 'صورتحساب')}</strong> · نسخه ${fa(s.version)}<div class="pl-sub">${escapeHtml(s.period_label || '')} · ${escapeHtml(_plDate(s.created_at))}</div></div>
          ${s.balance != null ? `<div class="pl-amount">${escapeHtml(_plBalanceText(s.balance, s.party_kind))}</div>` : ''}
          ${s.seen_at ? '' : '<span class="pl-badge">جدید</span>'}
        </div>`).join('') : '<div class="pl-sub">هنوز صورتحسابی نفرستاده.</div>'}
    </div>`;
  }).join('');
  if (customerSide) {
    const pr = await _plApi(`/claims?workspace=${ws}&role=receiver&direction=to_receiver&status=pending`);
    const pendingPays = pr.ok ? (pr.data.claims || []) : [];
    _plCacheIncoming(pendingPays);
    const payBox = pendingPays.length ? `<div class="pl-group">
        <div class="pl-section-title" style="margin-top:0">💳 پرداخت‌های اعلام‌شده از مشتریان — منتظر تأیید شما</div>
        ${pendingPays.map(c => _plIncomingRowHtml(c, true)).join('')}</div>` : '';
    _plSetBody(`<div id="pl-inbox">${payBox}${groups || '<div class="pl-sub">هیچ مشتری‌ای هنوز صورتحساب خریدش را برایتان نفرستاده.</div>'}</div>`);
    return;
  }
  const cl = await _plApi(`/claims?workspace=${ws}&role=receiver&status=confirmed`);
  const confirmed = cl.ok ? (cl.data.claims || []) : [];
  _plCacheMyClaims(confirmed);
  if (confirmed.length) await _plEnsureExpensesLoaded();
  const unrecorded = confirmed.filter(c => !_plExpenseForClaim(c.id));
  const toRecord = unrecorded.length ? `<div class="pl-group">
      <div class="pl-section-title" style="margin-top:0">💳 پرداخت‌های تأییدشده — هنوز در هزینه‌های شما ثبت نشده</div>
      ${unrecorded.map(c => `<div class="pl-history-row">
        <div><strong>${fmt(c.amount)} ت</strong> به ${escapeHtml(c.sender_name || '')}<div class="pl-sub">${escapeHtml(DateService.disp(c.paid_date) || c.paid_date || '')}</div></div>
        ${_plClaimExpenseButton(c)}
      </div>`).join('')}</div>` : '';
  _plSetBody(`<div id="pl-inbox">${toRecord}${groups || '<div class="pl-sub">به هیچ کسب‌وکاری وصل نیستید. اگر کسی لینک اتصال برایتان فرستاد، آن را باز کنید.</div>'}</div>`);
}

// مانده از دید گیرنده. در صورتحساب تأمین‌کننده مانده‌ی مثبت یعنی خریدار به گیرنده بدهکار است.
function _plBalanceText(n, kind) {
  const v = Number(n || 0);
  if (!v) return 'تسویه';
  if (_plIsSupplierKind(kind)) return v > 0 ? `${fmt(v)} ت طلب شما` : `${fmt(-v)} ت بدهی شما`;
  return v > 0 ? `${fmt(v)} ت بدهکار` : `${fmt(-v)} ت بستانکار`;
}

async function openReceivedStatement(id) {
  _plSetBody('<div class="pl-loading">در حال باز کردن…</div>');
  const r = await _plApi('/statements/' + encodeURIComponent(id));
  if (!r.ok) { _plSetBody(`<div class="pl-error">${escapeHtml(_plErr(r, 'صورتحساب پیدا نشد'))}</div>`); return; }
  window._plOpenStatement = r.data;
  _plSetBody(`
    <div class="pl-actions" style="margin-top:0">
      <button type="button" class="btn btn-ghost btn-sm" onclick="openReceivedStatements('${_plSideOfKind(r.data.party_kind)}')">→ برگشت</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="openReceivedStatementFull()">🔍 نمایش کامل</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="downloadReceivedStatement()">⬇ دانلود</button>
    </div>
    <div class="pl-frame-wrap"><iframe class="pl-frame" id="pl-frame" sandbox="" referrerpolicy="no-referrer" title="صورتحساب" width="100%" height="100%"></iframe></div>
    <div id="pl-respond"></div>
    <div id="pl-my-claims"></div>`);
  const frame = document.getElementById('pl-frame');
  if (frame) frame.srcdoc = r.data.html || '';
  _plRenderRespond();
  if (!_plIsSupplierKind(r.data.party_kind)) _plRenderMyClaims();
  else {
    window._plCustomerInbox = null; // بنر مشتریان با «دیده شد» تازه شود
    _plRenderIncomingPayments();
  }
}

// ── تأمین‌کننده: تأیید پرداخت‌هایی که مشتری (خریدار) همراه صورتحسابش فرستاده ──

const _PL_IN_PAY_STATUS = { pending: 'منتظر تأیید شما', confirmed: '✓ تأیید و ثبت شد', rejected: '✗ رد شد', cancelled: 'مشتری پس گرفت' };
function _plCacheIncoming(list) {
  window._plIncoming = window._plIncoming || {};
  (list || []).forEach(c => { window._plIncoming[c.id] = c; });
}

function _plIncomingRowHtml(c, withSender) {
  const cur = c.currency && c.currency !== 'تومان' ? c.currency : 'ت';
  return `<div class="pl-history-row">
    <div><strong>${fmt(c.amount)} ${escapeHtml(cur)}</strong>${withSender ? ` از ${escapeHtml(c.sender_name || '')}` : ''}${c.method ? ` · ${escapeHtml(c.method)}` : ''}
      <div class="pl-sub">${escapeHtml(DateService.disp(c.paid_date) || c.paid_date || '')}${c.decision_note ? ` · ${escapeHtml(c.decision_note)}` : ''}</div></div>
    ${c.status === 'pending'
      ? `<button type="button" class="btn btn-primary btn-sm" onclick="openConfirmIncomingPayment('${escapeHtml(c.id)}')">تأیید و ثبت دریافت</button>
         <button type="button" class="btn btn-ghost btn-sm" onclick="rejectIncomingPayment('${escapeHtml(c.id)}')">رد</button>`
      : `<div class="pl-claim-status ${c.status}">${_PL_IN_PAY_STATUS[c.status] || c.status}</div>`}
  </div>`;
}

async function _plRenderIncomingPayments() {
  const s = window._plOpenStatement;
  const box = document.getElementById('pl-my-claims');
  if (!s || !box) return;
  const r = await _plApi(`/claims?workspace=${encodeURIComponent(_plWorkspace())}&role=receiver&direction=to_receiver&link_id=${encodeURIComponent(s.link_id)}`);
  const list = (r.ok ? r.data.claims || [] : []).filter(c => c.status !== 'cancelled');
  _plCacheIncoming(list);
  if (!list.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="pl-section-title">💳 پرداخت‌های این مشتری به شما</div>
    <div class="pl-sub">هر پرداختی که در حساب بانکی‌تان رسیده تأیید کنید تا به‌عنوان «دریافت» در حساب مشتری ثبت شود.</div>
    <div class="pl-history">${list.map(c => _plIncomingRowHtml(c, false)).join('')}</div>`;
}

const _PL_LINK_CUSTOMER_KEY = 'tp_pl_link_customer_v1';
function _plLinkCustomerMap() {
  try { return JSON.parse(localStorage.getItem(_PL_LINK_CUSTOMER_KEY) || '{}') || {}; } catch (_) { return {}; }
}

async function openConfirmIncomingPayment(id) {
  const c = (window._plIncoming || {})[id];
  if (!c) return;
  try { if (typeof _ensureBusinessPartLoaded === 'function') await _ensureBusinessPartLoaded('students'); } catch (e) {}
  if (!allStudents.length && window.api?.students?.getAll) allStudents = await window.api.students.getAll();
  const customers = allStudents.filter(x => typeof _partyRoles !== 'function' || _partyRoles(x).is_client);
  if (!customers.length) { showToast('اول این مشتری را در «مشتریان» بسازید', 'error'); return; }
  const nameOf = x => `${x.name || ''} ${x.lname || ''}`.trim() || x.organization_name || '—';
  const remembered = _plLinkCustomerMap()[c.link_id];
  const key = String(c.sender_name || '').replace(/\s+/g, '');
  const guess = customers.find(x => String(x.id) === String(remembered))
    || customers.find(x => key && [nameOf(x), x.organization_name || ''].some(n => {
      const k = String(n).replace(/\s+/g, '');
      return k && (k.includes(key) || key.includes(k));
    }));
  const accOptions = typeof financialAccountOptionsHtml === 'function' ? financialAccountOptionsHtml() : '';
  window._plIncomingBack = document.getElementById('pl-inbox') ? 'inbox' : 'statement';
  _plSetBody(`
    <div class="pl-card">
      <div class="pl-section-title" style="margin-top:0">تأیید و ثبت دریافت</div>
      <div class="pl-sub"><strong>${fmt(c.amount)} ${escapeHtml(c.currency || 'تومان')}</strong> از ${escapeHtml(c.sender_name || 'مشتری')}${c.method ? ` · ${escapeHtml(c.method)}` : ''} · ${escapeHtml(DateService.disp(c.paid_date) || c.paid_date || '')}</div>
      <div class="pl-sub">اول در حساب بانکی‌تان مطمئن شوید پول رسیده. بعد از تأیید، یک «دریافت» در حساب مشتریِ انتخاب‌شده ثبت می‌شود و خریدار هم تأیید را می‌بیند.</div>
      <div class="form-grid">
        <div class="form-group full"><label class="form-label">ثبت برای مشتری *</label>
          <select class="form-select" id="pl-in-customer">
            <option value="">— انتخاب کنید —</option>
            ${customers.map(x => `<option value="${escapeHtml(String(x.id))}" ${guess && String(guess.id) === String(x.id) ? 'selected' : ''}>${escapeHtml(nameOf(x))}</option>`).join('')}
          </select></div>
        <div class="form-group">${calendarDateFieldHtml('pl-in-date', c.paid_date || formatJalali(...todayJalali()), 'تاریخ دریافت', false)}</div>
        ${accOptions ? `<div class="form-group"><label class="form-label">واریز به حساب</label><select class="form-select" id="pl-in-account">${accOptions}</select></div>` : ''}
      </div>
      <div class="pl-actions">
        <button type="button" class="btn btn-primary btn-sm" onclick="confirmIncomingPayment('${escapeHtml(c.id)}')">✓ پول رسیده؛ ثبت کن</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="_plBackFromIncoming()">انصراف</button>
      </div>
    </div>`);
  if (typeof initDatePickers === 'function') initDatePickers();
}

async function _plBackFromIncoming() {
  if (window._plIncomingBack === 'inbox' || !window._plOpenStatement) return openReceivedStatements('customer');
  return openReceivedStatement(window._plOpenStatement.id);
}

async function confirmIncomingPayment(id) {
  const c = (window._plIncoming || {})[id];
  if (!c) return;
  const studentId = Number(document.getElementById('pl-in-customer')?.value);
  if (!studentId) { showToast('مشتری را انتخاب کنید', 'error'); return; }
  const date = (typeof readCalendarDateField === 'function' ? readCalendarDateField('pl-in-date') : '') || c.paid_date || formatJalali(...todayJalali());
  const accountId = document.getElementById('pl-in-account')?.value || null;
  // اول سرور: اگر دستگاه دیگری زودتر تأیید کرده باشد (409)، دوباره ثبت نمی‌شود.
  const r = await _plApi(`/claims/${encodeURIComponent(id)}/decide`, { body: { decision: 'confirmed' } });
  if (!r.ok) { showToast(_plErr(r, 'تأیید ناموفق بود'), 'error'); return _plBackFromIncoming(); }
  await window.api.payments.add({
    package_id: null,
    student_id: studentId,
    amount: Number(c.amount),
    currency: c.currency || 'تومان',
    date,
    method: c.method || '',
    account_id: accountId,
    note: 'اعلام‌شده توسط مشتری در صورتحساب تیم‌پالس',
  });
  try { if (typeof _syncToServer === 'function') await _syncToServer(); } catch (e) {}
  const map = _plLinkCustomerMap();
  map[c.link_id] = String(studentId);
  try { localStorage.setItem(_PL_LINK_CUSTOMER_KEY, JSON.stringify(map)); } catch (_) {}
  delete window._plIncoming[id];
  window._plCustomerInbox = null;
  showToast(`${fmt(c.amount)} ${c.currency || 'تومان'} دریافت ثبت شد ✓`, 'success');
  try { if (currentPage === 'payments' && typeof renderPayments === 'function') renderPayments(); } catch (e) {}
  await _plBackFromIncoming();
}

async function rejectIncomingPayment(id) {
  const reason = typeof tpPrompt === 'function'
    ? await tpPrompt('دلیل رد (برای مشتری نمایش داده می‌شود):', 'این مبلغ به حساب نرسیده')
    : 'این مبلغ به حساب نرسیده';
  if (reason === null || reason === undefined || reason === false) return;
  const r = await _plApi(`/claims/${encodeURIComponent(id)}/decide`, { body: { decision: 'rejected', note: String(reason || '') } });
  if (!r.ok) showToast(_plErr(r, 'ناموفق بود'), 'error');
  else showToast('رد شد؛ مشتری می‌بیند', 'success');
  window._plCustomerInbox = null;
  if (document.getElementById('pl-inbox')) await _plRenderInbox();
  else await _plRenderIncomingPayments();
}

function _plRenderRespond(mode) {
  const s = window._plOpenStatement;
  const box = document.getElementById('pl-respond');
  if (!s || !box) return;
  if (mode === 'dispute') {
    box.innerHTML = `<div class="pl-card">
      <label class="form-label">کدام ردیف یا مبلغ درست نیست؟</label>
      <textarea class="form-textarea" id="pl-dispute-note" rows="3" maxlength="1000" placeholder="مثلاً: ردیف ۱۴۰۵/۰۹/۰۷ سرور سایت باید ۲۰ میلیون باشد">${escapeHtml(s.response_status === 'disputed' ? s.response_note : '')}</textarea>
      <div class="pl-actions"><button type="button" class="btn btn-primary btn-sm" onclick="respondReceivedStatement('disputed')">ارسال اعتراض</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="_plRenderRespond()">انصراف</button></div></div>`;
    return;
  }
  if (mode === 'pay') {
    const bal = Number(s.balance || 0);
    const today = formatJalali(...todayJalali());
    box.innerHTML = `<div class="pl-card">
      <div class="pl-section-title" style="margin-top:0">💳 اعلام پرداخت به «${escapeHtml(s.sender_name || 'فرستنده')}»</div>
      <div class="pl-sub">بعد از اینکه فرستنده دریافت را تأیید کند، در حساب او ثبت می‌شود.</div>
      <div class="form-grid">
        <div class="form-group"><label class="form-label">مبلغ (تومان) *</label><input class="form-input amount-input" id="pl-pay-amount" type="number" min="1" value="${bal > 0 ? bal : ''}"></div>
        <div class="form-group">${calendarDateFieldHtml('pl-pay-date', today, 'تاریخ پرداخت', false)}</div>
        <div class="form-group"><label class="form-label">روش</label><select class="form-select" id="pl-pay-method">
          <option>کارت به کارت</option><option>انتقال بانکی</option><option>نقدی</option><option>درگاه</option><option>سایر</option></select></div>
        <div class="form-group"><label class="form-label">شماره پیگیری</label><input class="form-input" id="pl-pay-tracking" maxlength="60" style="direction:ltr"></div>
        <div class="form-group full"><label class="form-label">توضیح</label><input class="form-input" id="pl-pay-note" maxlength="500"></div>
      </div>
      <div class="pl-actions"><button type="button" class="btn btn-primary btn-sm" onclick="submitPartyPaymentClaim()">ثبت «پرداخت کردم»</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="_plRenderRespond()">انصراف</button></div></div>`;
    if (typeof initDatePickers === 'function') initDatePickers();
    return;
  }
  const status = s.response_status === 'confirmed'
    ? '<div class="pl-resp ok">✓ این صورتحساب را تأیید کرده‌اید.</div>'
    : s.response_status === 'disputed'
      ? `<div class="pl-resp bad">⚠ اعتراض شما: ${escapeHtml(s.response_note || '')}</div>`
      : '';
  box.innerHTML = `${status}<div class="pl-actions">
    ${s.response_status !== 'confirmed' ? '<button type="button" class="btn btn-ghost btn-sm" onclick="respondReceivedStatement(\'confirmed\')">✓ تأیید صورتحساب</button>' : ''}
    <button type="button" class="btn btn-ghost btn-sm" onclick="_plRenderRespond('dispute')">⚠ ${s.response_status === 'disputed' ? 'ویرایش اعتراض' : 'اعتراض دارم'}</button>
    ${_plIsSupplierKind(s.party_kind) ? '' : '<button type="button" class="btn btn-primary btn-sm" onclick="_plRenderRespond(\'pay\')">💳 پرداخت کردم</button>'}
  </div>`;
}

async function respondReceivedStatement(status) {
  const s = window._plOpenStatement;
  if (!s) return;
  const note = status === 'disputed' ? String(document.getElementById('pl-dispute-note')?.value || '').trim() : '';
  if (status === 'disputed' && !note) { showToast('بنویسید کدام ردیف یا مبلغ درست نیست', 'error'); return; }
  const r = await _plApi(`/statements/${encodeURIComponent(s.id)}/respond`, { body: { status, note } });
  if (!r.ok) { showToast(_plErr(r, 'ناموفق بود'), 'error'); return; }
  s.response_status = status;
  s.response_note = note;
  showToast(status === 'confirmed' ? 'تأیید شما برای فرستنده ثبت شد ✓' : 'اعتراض برای فرستنده فرستاده شد ✓', 'success');
  _plRenderRespond();
}

function _plLatinDigits(v) {
  return String(v ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
}

async function submitPartyPaymentClaim() {
  const s = window._plOpenStatement;
  if (!s) return;
  const amount = Number(_plLatinDigits(document.getElementById('pl-pay-amount')?.value).replace(/[^\d.]/g, ''));
  if (!amount || amount <= 0) { showToast('مبلغ را وارد کنید', 'error'); return; }
  const date = _plLatinDigits((typeof readCalendarDateField === 'function' ? readCalendarDateField('pl-pay-date') : '') || formatJalali(...todayJalali()));
  const r = await _plApi('/claims', {
    body: {
      workspace: _plWorkspace(),
      link_id: s.link_id,
      statement_id: s.id,
      amount,
      paid_date: date,
      method: document.getElementById('pl-pay-method')?.value || '',
      tracking: _plLatinDigits(document.getElementById('pl-pay-tracking')?.value || ''),
      note: document.getElementById('pl-pay-note')?.value || '',
    },
  });
  if (!r.ok) { showToast(_plErr(r, 'ثبت ناموفق بود'), 'error'); return; }
  showToast('اعلام پرداخت برای فرستنده فرستاده شد ✓', 'success');
  _plRenderRespond();
  _plRenderMyClaims();
}

const _PL_CLAIM_STATUS = { pending: 'منتظر تأیید', confirmed: '✓ تأیید و ثبت شد', rejected: '✗ رد شد', cancelled: 'لغو شد' };

async function _plRenderMyClaims() {
  const s = window._plOpenStatement;
  const box = document.getElementById('pl-my-claims');
  if (!s || !box) return;
  const r = await _plApi(`/claims?workspace=${encodeURIComponent(_plWorkspace())}&role=receiver&link_id=${encodeURIComponent(s.link_id)}`);
  const list = r.ok ? (r.data.claims || []) : [];
  _plCacheMyClaims(list);
  if (!list.length) { box.innerHTML = ''; return; }
  await _plEnsureExpensesLoaded();
  box.innerHTML = `<div class="pl-section-title">پرداخت‌های اعلام‌شده</div><div class="pl-history">${list.map(c => `
    <div class="pl-history-row">
      <div><strong>${fmt(c.amount)} ت</strong> · ${escapeHtml(c.method || '')}${c.tracking ? ` · پیگیری ${escapeHtml(c.tracking)}` : ''}
        <div class="pl-sub">${escapeHtml(DateService.disp(c.paid_date) || c.paid_date || _plDate(c.created_at))}${c.decision_note ? ` · ${escapeHtml(c.decision_note)}` : ''}</div></div>
      <div class="pl-claim-status ${c.status}">${_PL_CLAIM_STATUS[c.status] || c.status}</div>
      ${c.status === 'pending' ? `<button type="button" class="btn btn-ghost btn-sm" onclick="cancelPartyPaymentClaim('${escapeHtml(c.id)}')">لغو</button>` : ''}
      ${_plClaimExpenseButton(c)}
    </div>`).join('')}</div>`;
}

// ── گیرنده: ثبت پرداخت تأییدشده در هزینه‌های خودش (قدم ۳) ──

function _plCacheMyClaims(list) {
  window._plMyClaims = window._plMyClaims || {};
  (list || []).forEach(c => { window._plMyClaims[c.id] = c; });
}

async function _plEnsureExpensesLoaded() {
  try {
    if (typeof _ensureBusinessPartLoaded === 'function') await _ensureBusinessPartLoaded('expenses');
  } catch (e) { /* offline cache */ }
}

function _plExpenseForClaim(claimId) {
  try { return (_db.expenses || []).find(e => String(e.party_claim_id || '') === String(claimId)) || null; } catch (_) { return null; }
}

function _plClaimExpenseButton(c) {
  if (c.status !== 'confirmed') return '';
  if (_plExpenseForClaim(c.id)) return '<span class="pl-claim-status confirmed">✓ در هزینه‌ها</span>';
  return `<button type="button" class="btn btn-ghost btn-sm" onclick="openRecordClaimExpense('${escapeHtml(c.id)}')">ثبت در هزینه‌های من</button>`;
}

const _PL_LINK_SUPPLIER_KEY = 'tp_pl_link_supplier_v1';
function _plLinkSupplierMap() {
  try { return JSON.parse(localStorage.getItem(_PL_LINK_SUPPLIER_KEY) || '{}') || {}; } catch (_) { return {}; }
}

async function openRecordClaimExpense(id) {
  const c = (window._plMyClaims || {})[id];
  if (!c) return;
  await _plEnsureExpensesLoaded();
  if (_plExpenseForClaim(id)) { showToast('این پرداخت قبلاً در هزینه‌ها ثبت شده', 'success'); return; }
  try { if (typeof _ensureBusinessPartLoaded === 'function') await _ensureBusinessPartLoaded('students'); } catch (e) {}
  const suppliers = typeof _suppliersForFinance === 'function' ? _suppliersForFinance() : [];
  const nameOf = x => `${x.name || ''} ${x.lname || ''}`.trim() || x.organization_name || '—';
  const remembered = _plLinkSupplierMap()[c.link_id];
  const senderKey = String(c.sender_name || '').replace(/\s+/g, '');
  const guess = suppliers.find(x => String(x.id) === String(remembered))
    || suppliers.find(x => senderKey && (nameOf(x).replace(/\s+/g, '').includes(senderKey) || senderKey.includes(nameOf(x).replace(/\s+/g, ''))));
  const accOptions = typeof financialAccountOptionsHtml === 'function' ? financialAccountOptionsHtml() : '';
  window._plExpenseBack = document.getElementById('pl-inbox') ? 'inbox' : 'statement';
  _plSetBody(`
    <div class="pl-card">
      <div class="pl-section-title" style="margin-top:0">ثبت در هزینه‌های من</div>
      <div class="pl-sub"><strong>${fmt(c.amount)} تومان</strong> به ${escapeHtml(c.sender_name || 'فرستنده')} · ${escapeHtml(c.method || '')} · ${escapeHtml(DateService.disp(c.paid_date) || c.paid_date || '')}</div>
      <div class="form-grid">
        <div class="form-group full"><label class="form-label">تأمین‌کننده در حساب شما</label>
          <select class="form-select" id="pl-ex-supplier">
            <option value="">— هزینه‌ی عمومی (بدون تأمین‌کننده) —</option>
            ${suppliers.map(x => `<option value="${escapeHtml(String(x.id))}" ${guess && String(guess.id) === String(x.id) ? 'selected' : ''}>${escapeHtml(nameOf(x))}</option>`).join('')}
          </select>
          <span class="tp-field-hint">با انتخاب تأمین‌کننده، این پرداخت در بدهی شما به او هم حساب می‌شود.</span></div>
        <div class="form-group">${calendarDateFieldHtml('pl-ex-date', c.paid_date || formatJalali(...todayJalali()), 'تاریخ پرداخت', false)}</div>
        ${accOptions ? `<div class="form-group"><label class="form-label">از حساب</label><select class="form-select" id="pl-ex-account">${accOptions}</select></div>` : ''}
      </div>
      <div class="pl-actions">
        <button type="button" class="btn btn-primary btn-sm" onclick="recordClaimExpense('${escapeHtml(c.id)}')">ثبت هزینه</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="_plBackFromExpense()">انصراف</button>
      </div>
    </div>`);
  if (typeof initDatePickers === 'function') initDatePickers();
}

async function _plBackFromExpense() {
  if (window._plExpenseBack === 'inbox' || !window._plOpenStatement) return openReceivedStatements();
  return openReceivedStatement(window._plOpenStatement.id);
}

async function recordClaimExpense(id) {
  const c = (window._plMyClaims || {})[id];
  if (!c) return;
  await _plEnsureExpensesLoaded();
  if (_plExpenseForClaim(id)) { showToast('این پرداخت قبلاً در هزینه‌ها ثبت شده', 'success'); return _plBackFromExpense(); }
  const supplierId = document.getElementById('pl-ex-supplier')?.value || '';
  const date = (typeof readCalendarDateField === 'function' ? readCalendarDateField('pl-ex-date') : '') || c.paid_date || formatJalali(...todayJalali());
  const accountId = document.getElementById('pl-ex-account')?.value || null;
  const method = [c.method, c.tracking ? `پیگیری ${c.tracking}` : ''].filter(Boolean).join(' · ') || 'سایر';
  const note = `پرداخت به ${c.sender_name || 'فرستنده'} (تأییدشده در تیم‌پالس)${c.note ? ' — ' + c.note : ''}`;
  let expense = null;
  if (supplierId && typeof _syncSupplierPaymentExpense === 'function') {
    expense = _syncSupplierPaymentExpense({
      supplier_id: Number(supplierId), amount: Number(c.amount), currency: c.currency || 'تومان',
      date_jalali: date, account_id: accountId, payment_method: method, note,
    });
  } else {
    const now = new Date().toISOString();
    expense = {
      id: _nextId('expenses'), amount: Number(c.amount), currency: c.currency || 'تومان', date_jalali: date,
      category: 'صورتحساب‌های دریافتی', payment_method: method, account_id: accountId,
      description: note, created_at: now, updated_at: now,
    };
    _db.expenses = _db.expenses || [];
    _db.expenses.push(expense);
  }
  if (!expense) { showToast('ثبت هزینه ناموفق بود', 'error'); return; }
  expense.party_claim_id = String(c.id);
  if (typeof _enqueueDurableBusinessDelta === 'function') _enqueueDurableBusinessDelta('expenses', expense, 'upsert');
  if (typeof _save === 'function') _save(true, { urgent: true });
  try { if (typeof _syncToServer === 'function') await _syncToServer(); } catch (e) {}
  if (supplierId) {
    const map = _plLinkSupplierMap();
    map[c.link_id] = supplierId;
    try { localStorage.setItem(_PL_LINK_SUPPLIER_KEY, JSON.stringify(map)); } catch (_) {}
  }
  showToast(`${fmt(c.amount)} تومان در هزینه‌های شما ثبت شد ✓`, 'success');
  await _plBackFromExpense();
}

async function cancelPartyPaymentClaim(id) {
  const r = await _plApi(`/claims/${encodeURIComponent(id)}/cancel`, { body: {} });
  if (!r.ok) { showToast(_plErr(r, 'ناموفق بود'), 'error'); }
  _plRenderMyClaims();
}

// ── فرستنده: بررسی «پرداخت کردم» ──

async function _plRenderClaimsInto(boxId, linkId) {
  const box = document.getElementById(boxId);
  if (!box) return;
  const q = `/claims?workspace=${encodeURIComponent(_plWorkspace())}&role=sender&status=pending${linkId ? '&link_id=' + encodeURIComponent(linkId) : ''}`;
  const r = await _plApi(q);
  const list = r.ok ? (r.data.claims || []) : [];
  window._plClaims = window._plClaims || {};
  list.forEach(c => { window._plClaims[c.id] = c; });
  if (!list.length) { box.innerHTML = linkId ? '' : '<div class="pl-sub">پرداخت اعلام‌شده‌ای منتظر بررسی نیست.</div>'; return; }
  box.innerHTML = `<div class="pl-section-title">💳 پرداخت‌های اعلام‌شده منتظر تأیید</div><div class="pl-history">${list.map(c => `
    <div class="pl-history-row">
      <div><strong>${fmt(c.amount)} ت</strong>${linkId ? '' : ` · ${escapeHtml(c.party_name || c.receiver_name || '')}`}
        <div class="pl-sub">${escapeHtml(c.method || '')}${c.tracking ? ` · پیگیری ${escapeHtml(c.tracking)}` : ''} · ${escapeHtml(DateService.disp(c.paid_date) || c.paid_date || _plDate(c.created_at))}${c.note ? ` · ${escapeHtml(c.note)}` : ''}</div></div>
      <button type="button" class="btn btn-primary btn-sm" onclick="openConfirmPartyClaim('${escapeHtml(c.id)}')">تأیید و ثبت</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="rejectPartyClaim('${escapeHtml(c.id)}')">رد</button>
    </div>`).join('')}</div>`;
}

async function openPartyPaymentClaims() {
  _plShowOverlay('💳 پرداخت‌های اعلام‌شده از مشتریان', '<div id="pl-claims-all"><div class="pl-loading">در حال دریافت…</div></div>');
  await _plRenderClaimsInto('pl-claims-all', '');
}

async function _plMembersForClaim(c) {
  if (c.party_kind === 'student') {
    if (!allStudents.length && window.api?.students?.getAll) allStudents = await window.api.students.getAll();
    const st = allStudents.find(x => String(x.id) === String(c.party_id));
    return st ? [{ id: st.id, name: `${st.name || ''} ${st.lname || ''}`.trim() }] : [];
  }
  if (!FAMILIES.length && window.api?.families?.getAll) FAMILIES = await window.api.families.getAll();
  const fam = FAMILIES.find(f => String(f.id) === String(c.party_id));
  return (fam?.members || []).map(m => ({ id: m.id, name: `${m.name || ''} ${m.lname || ''}`.trim() }));
}

async function openConfirmPartyClaim(id) {
  const c = (window._plClaims || {})[id];
  if (!c) return;
  const members = await _plMembersForClaim(c);
  if (!members.length) { showToast('این مشتری در حساب فعلی پیدا نشد؛ شاید در حساب دیگری هستید', 'error'); return; }
  const accOptions = typeof financialAccountOptionsHtml === 'function' ? financialAccountOptionsHtml() : '';
  const today = formatJalali(...todayJalali());
  window._plConfirmBack = document.getElementById('pl-claims-all') ? 'all' : 'panel';
  _plSetBody(`
    <div class="pl-card">
      <div class="pl-section-title" style="margin-top:0">تأیید و ثبت دریافت</div>
      <div class="pl-sub"><strong>${fmt(c.amount)} تومان</strong> از ${escapeHtml(c.party_name || c.receiver_name || '')} · ${escapeHtml(c.method || '')}${c.tracking ? ` · پیگیری ${escapeHtml(c.tracking)}` : ''}</div>
      <div class="pl-sub">اول در حساب بانکی‌تان مطمئن شوید پول رسیده. بعد از تأیید، یک «دریافت» در حساب این مشتری ثبت می‌شود.</div>
      <div class="form-grid">
        ${members.length > 1 ? `<div class="form-group"><label class="form-label">ثبت برای عضو</label><select class="form-select" id="pl-cf-member">${members.map(m => `<option value="${escapeHtml(String(m.id))}">${escapeHtml(m.name)}</option>`).join('')}</select></div>` : `<input type="hidden" id="pl-cf-member" value="${escapeHtml(String(members[0].id))}">`}
        <div class="form-group">${calendarDateFieldHtml('pl-cf-date', c.paid_date || today, 'تاریخ دریافت', false)}</div>
        ${accOptions ? `<div class="form-group"><label class="form-label">واریز به حساب</label><select class="form-select" id="pl-cf-account">${accOptions}</select></div>` : ''}
      </div>
      <div class="pl-actions">
        <button type="button" class="btn btn-primary btn-sm" onclick="confirmPartyClaim('${escapeHtml(c.id)}')">✓ پول رسیده؛ ثبت کن</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="_plBackFromConfirm()">انصراف</button>
      </div>
    </div>`);
  if (typeof initDatePickers === 'function') initDatePickers();
}

async function _plBackFromConfirm() {
  if (window._plConfirmBack === 'all') return openPartyPaymentClaims();
  _plSetBody('<div class="pl-loading">…</div>');
  await _plRenderSendPanel();
}

async function confirmPartyClaim(id) {
  const c = (window._plClaims || {})[id];
  if (!c) return;
  const studentId = Number(document.getElementById('pl-cf-member')?.value);
  const date = (typeof readCalendarDateField === 'function' ? readCalendarDateField('pl-cf-date') : '') || c.paid_date || formatJalali(...todayJalali());
  const accountId = document.getElementById('pl-cf-account')?.value || null;
  if (!studentId) { showToast('عضو را انتخاب کنید', 'error'); return; }
  // اول سرور: اگر دستگاه دیگری زودتر تأیید کرده باشد (409)، دوباره ثبت نمی‌شود.
  const r = await _plApi(`/claims/${encodeURIComponent(id)}/decide`, { body: { decision: 'confirmed' } });
  if (!r.ok) { showToast(_plErr(r, 'تأیید ناموفق بود'), 'error'); return _plBackFromConfirm(); }
  await window.api.payments.add({
    package_id: null,
    student_id: studentId,
    amount: Number(c.amount),
    currency: c.currency || 'تومان',
    date,
    method: [c.method, c.tracking ? `پیگیری ${c.tracking}` : ''].filter(Boolean).join(' · '),
    account_id: accountId,
    note: ['اعلام‌شده توسط مشتری در تیم‌پالس', c.note].filter(Boolean).join(' — '),
  });
  try { if (typeof _syncToServer === 'function') await _syncToServer(); } catch (e) {}
  delete window._plClaims[id];
  showToast(`${fmt(c.amount)} تومان دریافت ثبت شد ✓`, 'success');
  window._plClaimsSummaryAt = 0;
  try { if (currentPage === 'payments' && typeof renderPayments === 'function') renderPayments(); } catch (e) {}
  await _plBackFromConfirm();
}

async function rejectPartyClaim(id) {
  const reason = typeof tpPrompt === 'function'
    ? await tpPrompt('دلیل رد (برای مشتری نمایش داده می‌شود):', 'مبلغ به حساب نرسید')
    : 'مبلغ به حساب نرسید';
  if (reason === null || reason === undefined || reason === false) return;
  const r = await _plApi(`/claims/${encodeURIComponent(id)}/decide`, { body: { decision: 'rejected', note: String(reason || '') } });
  if (!r.ok) showToast(_plErr(r, 'ناموفق بود'), 'error');
  else showToast('رد شد؛ مشتری می‌بیند', 'success');
  window._plClaimsSummaryAt = 0;
  if (document.getElementById('pl-claims-all')) await _plRenderClaimsInto('pl-claims-all', '');
  else await _plRenderSendPanel();
}

// بنر بالای صفحه‌ی دریافت‌ها وقتی پرداخت اعلام‌شده منتظر تأیید است (کش ۳۰ ثانیه).
async function _tpInjectClaimsBanner() {
  if (_plIsTeamSession()) return;
  const now = Date.now();
  if (!window._plClaimsSummaryAt || now - window._plClaimsSummaryAt > 30000) {
    const r = await _plApi(`/claims?workspace=${encodeURIComponent(_plWorkspace())}&role=sender&status=pending`);
    window._plClaimsPending = r.ok ? (r.data.pending || 0) : 0;
    window._plClaimsSummaryAt = now;
  }
  const n = window._plClaimsPending || 0;
  const content = document.getElementById('content');
  if (!content || !n || currentPage !== 'payments' || content.querySelector('.pl-banner.claims')) return;
  content.insertAdjacentHTML('afterbegin', `<div class="pl-banner claims" onclick="openPartyPaymentClaims()">
    <span>💳 ${fa(n)} پرداخت اعلام‌شده از مشتریان منتظر تأیید شماست</span><span class="pl-badge">بررسی</span></div>`);
}

// نمایش صورتحساب در صفحه‌ی جدا. اسکریپت‌ها در سرور حذف شده‌اند؛ برای اطمینان CSP بدون اسکریپت هم به سند اضافه می‌شود.
function openReceivedStatementFull() {
  const s = window._plOpenStatement;
  if (!s) return;
  const guard = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; script-src \'none\'">';
  let html = String(s.html || '');
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + guard) : guard + html;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function downloadReceivedStatement() {
  const s = window._plOpenStatement;
  if (!s) return;
  const blob = new Blob(['﻿' + (s.html || '')], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${String(s.title || 'صورتحساب').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60)}-نسخه-${s.version}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// استایل‌های قدم ۲ همراه همین ماژول (تا app.css مشترک دست نخورد).
(function _plInjectStyles() {
  if (document.getElementById('pl-step2-styles')) return;
  const css = `
.pl-card { border: 1px solid var(--border); border-radius: 12px; padding: 10px 12px; background: var(--bg2); display: flex; flex-direction: column; gap: 8px; }
.pl-resp { font-size: 11px; margin-top: 2px; white-space: normal; }
.pl-resp.ok { color: var(--green); }
.pl-resp.bad { color: var(--amber, #d97706); }
.pl-claim-status { font-size: 11px; font-weight: 800; white-space: nowrap; color: var(--text3); }
.pl-claim-status.pending { color: var(--amber, #d97706); }
.pl-claim-status.confirmed { color: var(--green); }
.pl-claim-status.rejected { color: var(--red); }
.pl-banner.claims { border-color: rgba(16,185,129,.45); background: rgba(16,185,129,.08); }
.pl-discover-entry { display: inline-flex; align-items: center; gap: 6px; margin: 0 0 12px; padding: 7px 12px; border-radius: 999px; border: 1px dashed rgba(124,106,247,.5); background: transparent; color: var(--accent2); font-family: var(--font); font-size: 12px; font-weight: 700; cursor: pointer; }
.pl-discover-entry:hover { background: rgba(124,106,247,.08); }
/* بدنه‌ی پنجره flex ستونی با ارتفاع محدود است و در Safari آیفون قاب صورتحساب به صفر جمع می‌شد.
   قاب داخل یک جعبه با ارتفاع ثابت و بدون جمع‌شدن قرار می‌گیرد. */
.pl-modal .pl-frame-wrap { flex: 0 0 auto; height: min(52vh, 560px); min-height: 320px; display: block; }
.pl-modal .pl-frame-wrap .pl-frame { display: block; width: 100%; height: 100%; min-height: 0; }
@media (max-width: 640px) { .pl-modal .pl-frame-wrap { height: 62vh; } }`;
  const el = document.createElement('style');
  el.id = 'pl-step2-styles';
  el.textContent = css;
  document.head.appendChild(el);
})();
