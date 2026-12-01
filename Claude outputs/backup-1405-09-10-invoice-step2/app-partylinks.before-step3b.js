// ─── اتصال به حساب تیم‌پالس مشتری و ارسال صورتحساب (مرحله ۳، قدم ۱ — ۱۴۰۵/۰۹/۱۰) ───
// فرستنده: در پنجره‌ی «تراکنش‌ها» → «📤 ارسال به حساب مشتری». اگر اتصال نیست، لینک یک‌بارمصرف (۷۲ ساعت)
// ساخته می‌شود که خود کاربر برای مشتری می‌فرستد. گیرنده با باز کردن لینک و ورود به حساب خودش اتصال را می‌پذیرد.
// گیرنده: «صورتحساب‌های دریافتی» (بنر بخش تأمین‌کنندگان + اعلان بعد از ورود). نمایش در iframe با sandbox خالی.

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
  if (_plIsTeamSession()) { showToast('ارسال به حساب مشتری فقط از حساب خود مدیر ممکن است', 'error'); return; }
  if (!view.partyKind || view.partyId == null) { showToast('این صورتحساب قابل ارسال نیست', 'error'); return; }
  _plShowOverlay('📤 ارسال به حساب تیم‌پالس مشتری', '<div class="pl-loading">در حال بررسی اتصال…</div>');
  await _plRenderSendPanel();
}

async function _plRenderSendPanel() {
  const view = window._partyTxPrintPayload;
  if (!view) return;
  const r = await _plApi('/links?workspace=' + encodeURIComponent(_plWorkspace()));
  if (!r.ok) { _plSetBody(`<div class="pl-error">${escapeHtml(_plErr(r, 'بررسی اتصال ناموفق بود'))}</div>`); return; }
  const link = (r.data.links || []).find(l => l.role === 'sender' && l.party_kind === view.partyKind && String(l.party_id) === String(view.partyId));
  view._plLink = link || null;
  if (!link) { _plSetBody(_plNotLinkedHtml(view)); return; }
  const sent = await _plApi(`/statements/sent?workspace=${encodeURIComponent(_plWorkspace())}&link_id=${encodeURIComponent(link.id)}`);
  const list = sent.ok ? (sent.data.statements || []) : [];
  const internal = typeof _partyTxHasInternal === 'function' && _partyTxHasInternal(view);
  const historyHtml = list.length
    ? `<div class="pl-history">${list.map(s => `
        <div class="pl-history-row">
          <div><strong>نسخه ${fa(s.version)}</strong> · ${escapeHtml(s.period_label || s.title || '')}<div class="pl-sub">${escapeHtml(_plDate(s.created_at))}</div></div>
          <div class="pl-seen ${s.seen_at ? 'yes' : ''}">${s.seen_at ? '✓ دیده شد' : 'هنوز دیده نشده'}</div>
          <button type="button" class="btn btn-ghost btn-sm" onclick="withdrawPartyStatement('${escapeHtml(s.id)}')">پس گرفتن</button>
        </div>`).join('')}</div>`
    : '<div class="pl-sub">هنوز صورتحسابی برای این مشتری نفرستاده‌اید.</div>';
  _plSetBody(`
    <div class="pl-linked">✓ متصل به حساب تیم‌پالس <strong>${escapeHtml(link.receiver_name || 'مشتری')}</strong></div>
    <div class="pl-sub">صورتحساب در حساب او، بخش «تأمین‌کنندگان ← صورتحساب‌های دریافتی» دیده می‌شود. فقط ستون‌های همین قالب فرستاده می‌شود؛ یادداشت داخلی هرگز.</div>
    <div class="pl-summary">
      <div>بازه: <strong>${escapeHtml(view.periodLabel || 'همه تراکنش‌ها')}</strong></div>
      <div>قالب: <strong>${escapeHtml((_PARTY_TX_TEMPLATES[view.template] || {}).label || '')}</strong> · ${fa((view.items || []).length)} ردیف</div>
    </div>
    ${internal ? '<div class="tx-tpl-warn">🔒 قالب «داخلی» قابل ارسال نیست. اول در پنجره‌ی صورتحساب قالب «مشتری» را انتخاب کنید.</div>' : ''}
    <div class="pl-actions">
      <button type="button" class="btn btn-primary" ${internal ? 'disabled' : ''} onclick="sendPartyStatementToAccount()">📤 ارسال این صورتحساب</button>
      <button type="button" class="btn btn-ghost" onclick="revokePartyLink('${escapeHtml(link.id)}')">قطع اتصال</button>
    </div>
    <div class="pl-section-title">ارسال‌های قبلی</div>
    ${historyHtml}`);
}

function _plNotLinkedHtml(view) {
  return `
    <div class="pl-sub"><strong>${escapeHtml(view.partyName || 'این مشتری')}</strong> هنوز به حساب تیم‌پالس خودش وصل نشده.</div>
    <ol class="pl-steps">
      <li>یک لینک اتصال یک‌بارمصرف بسازید (۷۲ ساعت اعتبار دارد).</li>
      <li>لینک را خودتان برای مشتری بفرستید (واتساپ، تلگرام، پیامک…).</li>
      <li>مشتری با حساب تیم‌پالس خودش وارد می‌شود و اتصال را تأیید می‌کند.</li>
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
      <div class="pl-sub">بعد از اینکه مشتری تأیید کرد، دوباره «📤 ارسال به حساب مشتری» را بزنید.</div>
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
  const html = _partyTxDocumentHtml(view, false);
  const r = await _plApi('/statements', {
    body: {
      workspace: _plWorkspace(),
      link_id: link.id,
      html,
      title: view.title || 'صورتحساب',
      period_label: view.periodLabel || '',
      balance: Number(view.balance || 0),
    },
  });
  if (!r.ok) { showToast(_plErr(r, 'ارسال ناموفق بود'), 'error'); return; }
  showToast(`صورتحساب (نسخه ${fa(r.data.version)}) به حساب مشتری فرستاده شد ✓`, 'success');
  await _plRenderSendPanel();
}

async function withdrawPartyStatement(id) {
  if (typeof tpConfirm === 'function' && !await tpConfirm('این صورتحساب از حساب مشتری برداشته شود؟')) return;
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
  _plShowOverlay('🔗 درخواست اتصال صورتحساب', `
    <div class="pl-sub" style="font-size:13px;line-height:2"><strong>${sender}</strong> می‌خواهد صورتحساب‌های ${party ? `«${party}»` : 'شما'} را مستقیم به حساب تیم‌پالس شما بفرستد.</div>
    <div class="pl-sub">صورتحساب‌ها در بخش «تأمین‌کنندگان ← صورتحساب‌های دریافتی» دیده می‌شوند. فقط صورتحساب برای شما فرستاده می‌شود؛ هیچ اطلاعاتی از حساب شما به فرستنده نمی‌رود جز نام حساب و اینکه صورتحساب را دیده‌اید یا نه. هر وقت خواستید اتصال را قطع کنید.</div>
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
}

function declinePendingPartyLink() {
  try { localStorage.removeItem(TP_PENDING_PARTY_LINK_KEY); } catch (_) {}
  _plCloseOverlay();
}

// ── گیرنده: صورتحساب‌های دریافتی ──

async function _tpCheckReceivedStatements() {
  if (_plIsTeamSession() || window._plInboxNotified) return;
  const r = await _plApi('/statements/received?workspace=' + encodeURIComponent(_plWorkspace()));
  if (!r.ok) return;
  window._plInboxCache = r.data;
  window._plInboxNotified = true;
  if (!(r.data.unseen > 0) || document.getElementById(_PL_OVERLAY_ID)) return;
  const senders = [...new Set((r.data.statements || []).filter(x => !x.seen_at).map(x => x.sender_name).filter(Boolean))];
  _plShowOverlay('📥 صورتحساب تازه', `
    <div class="pl-sub" style="font-size:13px">${fa(r.data.unseen)} صورتحساب تازه${senders.length ? ` از ${escapeHtml(senders.slice(0, 3).join('، '))}` : ''} دریافت کرده‌اید.</div>
    <div class="pl-sub">بعداً هم از «تأمین‌کنندگان ← صورتحساب‌های دریافتی» در دسترس است.</div>
    <div class="pl-actions">
      <button type="button" class="btn btn-primary" onclick="openReceivedStatements()">مشاهده</button>
      <button type="button" class="btn btn-ghost" onclick="_plCloseOverlay()">بعداً</button>
    </div>`);
}

// بنر بالای صفحه‌ی تأمین‌کنندگان (فقط وقتی اتصال یا صورتحسابی هست).
async function _partyInboxBannerHtml() {
  if (_plIsTeamSession()) return '';
  const ws = encodeURIComponent(_plWorkspace());
  const [st, ln] = await Promise.all([_plApi('/statements/received?workspace=' + ws), _plApi('/links?workspace=' + ws)]);
  if (!st.ok) return '';
  const receiving = (ln.ok ? ln.data.links || [] : []).filter(l => l.role === 'receiver');
  const total = (st.data.statements || []).length;
  if (!total && !receiving.length) return '';
  const unseen = st.data.unseen || 0;
  return `<div class="pl-banner" onclick="openReceivedStatements()">
    <span>📥 صورتحساب‌های دریافتی از ${fa(receiving.length)} کسب‌وکار متصل</span>
    ${unseen ? `<span class="pl-badge">${fa(unseen)} جدید</span>` : `<span class="pl-sub">${fa(total)} صورتحساب</span>`}
  </div>`;
}

async function openReceivedStatements() {
  _plShowOverlay('📥 صورتحساب‌های دریافتی', '<div id="pl-inbox"><div class="pl-loading">در حال دریافت…</div></div>');
  await _plRenderInbox();
}

async function _plRenderInbox() {
  const ws = encodeURIComponent(_plWorkspace());
  const [st, ln] = await Promise.all([_plApi('/statements/received?workspace=' + ws), _plApi('/links?workspace=' + ws)]);
  if (!st.ok) { _plSetBody(`<div id="pl-inbox" class="pl-error">${escapeHtml(_plErr(st, 'دریافت ناموفق بود'))}</div>`); return; }
  const links = (ln.ok ? ln.data.links || [] : []).filter(l => l.role === 'receiver');
  const statements = st.data.statements || [];
  const byLink = new Map();
  statements.forEach(s => { if (!byLink.has(s.link_id)) byLink.set(s.link_id, []); byLink.get(s.link_id).push(s); });
  const groups = links.map(l => {
    const rows = byLink.get(l.id) || [];
    return `<div class="pl-group">
      <div class="pl-group-head">
        <div><strong>${escapeHtml(l.sender_name || 'کسب‌وکار')}</strong>${l.party_name ? `<div class="pl-sub">برای: ${escapeHtml(l.party_name)}</div>` : ''}</div>
        <button type="button" class="btn btn-ghost btn-sm" onclick="revokePartyLink('${escapeHtml(l.id)}')">قطع اتصال</button>
      </div>
      ${rows.length ? rows.map(s => `
        <div class="pl-history-row clickable ${s.seen_at ? '' : 'unseen'}" onclick="openReceivedStatement('${escapeHtml(s.id)}')">
          <div><strong>${escapeHtml(s.title || 'صورتحساب')}</strong> · نسخه ${fa(s.version)}<div class="pl-sub">${escapeHtml(s.period_label || '')} · ${escapeHtml(_plDate(s.created_at))}</div></div>
          ${s.balance != null ? `<div class="pl-amount">${escapeHtml(_plBalanceText(s.balance))}</div>` : ''}
          ${s.seen_at ? '' : '<span class="pl-badge">جدید</span>'}
        </div>`).join('') : '<div class="pl-sub">هنوز صورتحسابی نفرستاده.</div>'}
    </div>`;
  }).join('');
  _plSetBody(`<div id="pl-inbox">${groups || '<div class="pl-sub">به هیچ کسب‌وکاری وصل نیستید. اگر کسی لینک اتصال برایتان فرستاد، آن را باز کنید.</div>'}</div>`);
}

function _plBalanceText(n) {
  const v = Number(n || 0);
  if (!v) return 'تسویه';
  return v > 0 ? `${fmt(v)} ت بدهکار` : `${fmt(-v)} ت بستانکار`;
}

async function openReceivedStatement(id) {
  _plSetBody('<div class="pl-loading">در حال باز کردن…</div>');
  const r = await _plApi('/statements/' + encodeURIComponent(id));
  if (!r.ok) { _plSetBody(`<div class="pl-error">${escapeHtml(_plErr(r, 'صورتحساب پیدا نشد'))}</div>`); return; }
  window._plOpenStatement = r.data;
  _plSetBody(`
    <div class="pl-actions" style="margin-top:0">
      <button type="button" class="btn btn-ghost btn-sm" onclick="openReceivedStatements()">→ برگشت</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="downloadReceivedStatement()">⬇ دانلود</button>
    </div>
    <iframe class="pl-frame" id="pl-frame" sandbox="" referrerpolicy="no-referrer" title="صورتحساب"></iframe>`);
  const frame = document.getElementById('pl-frame');
  if (frame) frame.srcdoc = r.data.html || '';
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
