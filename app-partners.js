// همکاران پروژه‌ای: فهرست و رتبه‌بندی، پروفایل، امتیاز، سهم و تسویه، تبدیل پرسنل ↔ همکار.
// محاسبه‌ها در app-allocations.js (مشترک با سرور) و اتصال به فروش و فهرست کارها در app.js است.
const PARTNER_SETTLE = { percent: 'درصد از مبلغ فروش', fixed: 'مبلغ ثابت برای هر کار', manual: 'توافقی / دستی' };
const PARTNER_AVAILABILITY = { free: ['آزاد', 'is-free'], busy: ['پر', 'is-busy'], days: ['فقط روزهای خاص', 'is-days'] };
const PARTNER_SORT_LABELS = { score: 'بالاترین امتیاز کل', satisfaction: 'بیشترین رضایت مشتری', punctual: 'خوش‌قول‌ترین', free: 'خلوت‌ترین امروز', balance: 'بیشترین مانده تسویه' };
const PARTNER_PAID_TAGS = { paid: ['تسویه شد', 'is-ok'], partial: ['بخشی تسویه شد', 'is-part'], unpaid: ['تسویه نشده', 'is-due'], unset: ['سهم ثبت نشده', 'is-muted'], open: ['در حال انجام', 'is-muted'] };
const PARTNER_HISTORY_STEP = 20;
const _partnerView = { people: 'all', skill: '', sort: 'score', history: 'all', shown: PARTNER_HISTORY_STEP };

const _partnerName = s => _todoStaffName(s);
const _partnerMoney = n => `${fmt(n)} ${_curLabel()}`;
const _partnerWords = n => (Math.abs(Number(n) || 0) >= 1 ? `${_numToPersianWords(Math.round(Math.abs(n)))} ${_curLabel()}` : '');
const _partnerPct = rate => (rate == null ? '—' : `${fa(Math.round(rate * 100))}٪`);
const _partnerStaff = id => (_db.staff || []).find(s => String(s.id) === String(id)) || null;
// آرگومان امن برای onclick؛ برای value و title از escapeHtml استفاده می‌شود.
const _partnerArg = id => `'${_tpOnclickStr(String(id))}'`;
const _partnerPhone = s => _tpPhoneList(s?.phone)[0] || '';
function _partnerWa(s) {
  const digits = _partnerPhone(s).replace(/\D/g, '');
  return /^09\d{9}$/.test(digits) ? '98' + digits.slice(1) : digits;
}
function _partnerAvailabilityHtml(s) {
  const [label, cls] = PARTNER_AVAILABILITY[s.availability] || PARTNER_AVAILABILITY.free;
  return `<span class="partner-avail ${cls}">${label}</span>`;
}
function _partnerScoreHtml(score) {
  return score?.overall == null ? '<span class="partner-score is-empty">بدون امتیاز</span>'
    : `<span class="partner-score">⭐ ${_partnerStars(score.overall)}<small>(${fa(score.count)} نظر)</small></span>`;
}
// تخصص‌های ثبت‌شده و نقش‌ها، برای پیشنهاد و فیلتر.
function _partnerSkills(s) {
  return [...new Set([...(s.skills || []), ...(s.roles || []).map(r => (_db.staff_roles || []).find(x => x.id === r.role_id)?.label)].map(x => String(x || '').trim()).filter(Boolean))];
}
function _partnerAllSkills(rows = _db.staff || []) {
  return [...new Set(rows.flatMap(_partnerSkills))].sort((a, b) => a.localeCompare(b, 'fa'));
}
function _partnerCard(s) {
  const rows = partnerActiveJobs(_db.partner_jobs, s.id);
  return { s, name: _partnerName(s), rows, score: partnerScore(rows), stats: partnerStats(rows), ledger: partnerLedger(rows, _db.staff_payments, s.id),
    openToday: _tpPartLoaded('todos') ? _partnerOpenTodos(s.id, { dueOnly: true }).length : null };
}

// ── فهرست و رتبه‌بندی ──
async function _partnerPrepare() {
  if (!_partnerCanSee()) { await _ensureDocumentParts(['todos']).catch(() => false); return false; }
  // هنگام باز شدن برنامه، صفحه فوراً با نسخه روی دستگاه نشان داده می‌شود و بعد از رسیدن داده سرور تازه می‌شود.
  if (window._initialServerLoadPending) {
    if (!window._partnerWaiting) {
      window._partnerWaiting = true;
      void _ensurePartnerJobs().then(() => { window._partnerWaiting = false; _partnerRepaint(); });
    }
    return _tpPartLoaded('partner_jobs');
  }
  const ready = await _ensurePartnerJobs();
  await _ensureDocumentParts(['todos']).catch(() => false);
  if (ready) await _ensureOptionalPart('sale_returns').catch(() => false);
  if (ready) _partnerReconcile();
  return ready;
}
function setPartnerView(key, value) {
  _partnerView[key] = value;
  if (key !== 'history') return renderStaff();
  _partnerView.shown = PARTNER_HISTORY_STEP;
  return _paintPartnerProfile(window._staffProfileId);
}
function _staffPeopleMatches(s) {
  return !_partnerView.skill || _partnerSkills(s).includes(_partnerView.skill);
}
function _staffPeopleBarHtml(list) {
  const count = { all: list.length, personnel: 0, partner: 0, member: 0 };
  list.forEach(s => { count[staffIsPartner(s) ? 'partner' : staffIsPersonnel(s) ? 'personnel' : 'member'] += 1; });
  const tabs = [['all', 'همه'], ['personnel', 'پرسنل'], ['partner', 'همکاران'], ...(count.member ? [['member', 'اعضای پرداختی']] : [])];
  if (!tabs.some(([key]) => key === _partnerView.people)) _partnerView.people = 'all';
  const skills = _partnerAllSkills(list);
  if (!skills.includes(_partnerView.skill)) _partnerView.skill = '';
  return `<div class="partner-bar">
    <div class="payments-segmented" role="group" aria-label="پرسنل یا همکار">${tabs.map(([key, label]) =>
      `<button type="button" class="${_partnerView.people === key ? 'active' : ''}" aria-pressed="${_partnerView.people === key}" onclick="setPartnerView('people','${key}')">${label} (${fa(count[key])})</button>`).join('')}</div>
    ${skills.length ? `<select class="form-select partner-bar-select" aria-label="فیلتر تخصص" onchange="setPartnerView('skill', this.value)"><option value="">همه تخصص‌ها</option>${skills.map(skill =>
      `<option value="${escapeHtml(skill)}"${skill === _partnerView.skill ? ' selected' : ''}>${escapeHtml(skill)}</option>`).join('')}</select>` : ''}
    ${!_isTeamGuest() && count.personnel + count.partner > 1 ? '<button type="button" class="btn btn-ghost btn-sm" onclick="openStaffBulkConvert()">⇄ تبدیل گروهی</button>' : ''}
  </div>`;
}
function _partnerListHtml(partners) {
  if (!partners.length) {
    return `<div class="table-card"><div class="empty"><span>🤝</span>${_partnerView.skill ? 'همکاری با این تخصص پیدا نشد' : 'هنوز همکار پروژه‌ای ثبت نشده'}
      ${!_isTeamGuest() ? '<div style="margin-block-start:12px"><button type="button" class="btn btn-primary btn-sm" onclick="openPartnerForm()">+ همکار جدید</button></div>' : ''}</div></div>`;
  }
  const sees = _partnerCanSee();
  const cards = rankPartners(partners.map(_partnerCard), sees ? _partnerView.sort : 'free');
  const due = cards.reduce((sum, card) => sum + Math.max(0, card.ledger.balance), 0);
  return `<section class="partner-list" aria-label="همکاران پروژه‌ای">
    <div class="partner-list-head"><div><strong>همکاران پروژه‌ای</strong>${sees ? `<small>جمع مانده قابل تسویه: ${_partnerMoney(due)}</small>` : ''}</div>
      ${sees ? `<label>مرتب‌سازی <select class="form-select partner-bar-select" onchange="setPartnerView('sort', this.value)">${Object.entries(PARTNER_SORT_LABELS).map(([key, label]) =>
        `<option value="${key}"${key === _partnerView.sort ? ' selected' : ''}>${label}</option>`).join('')}</select></label>` : ''}
    </div>
    <div class="partner-grid">${cards.map((card, i) => _partnerCardHtml(card, i, sees)).join('')}</div>
  </section>`;
}
function _partnerCardHtml({ s, name, score, stats, ledger, openToday }, i, sees) {
  const skills = _partnerSkills(s);
  const ended = !staffIsActive(s);
  const domId = escapeHtml(String(s.id));
  return `<article class="partner-card${ended ? ' is-ended' : ''}">
    <button type="button" class="partner-card-main" onclick="openStaffProfile(${_partnerArg(s.id)})" aria-label="پروفایل ${escapeHtml(name)}">
      <span id="shift-avatar-${domId}">${avatar(s.name, i)}</span>
      <span class="partner-card-title"><b>${escapeHtml(name)}</b><span>${_partnerAvailabilityHtml(s)}${sees ? _partnerScoreHtml(score) : ''}</span></span>
    </button>
    ${skills.length ? `<div class="partner-tags">${skills.slice(0, 4).map(skill => `<span>${escapeHtml(skill)}</span>`).join('')}${skills.length > 4 ? `<span>+${fa(skills.length - 4)}</span>` : ''}</div>` : ''}
    <dl class="partner-facts">
      <div><dt>کار باز امروز</dt><dd>${openToday == null ? '—' : fa(openToday)}</dd></div>
      ${sees ? `<div><dt>تحویل به‌موقع</dt><dd>${_partnerPct(stats.onTimeRate)}</dd></div>
      <div class="${ledger.balance > 0 ? 'is-due' : ''}"><dt>${ledger.balance < 0 ? 'پیش‌پرداخت' : 'مانده تسویه'}</dt><dd>${fmt(Math.abs(ledger.balance))}</dd></div>` : ''}
    </dl>
    <div class="partner-card-actions">
      ${sees ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openStaffProfile(${_partnerArg(s.id)})">پروفایل</button>` : ''}
      ${_partnerCanPay() && ledger.balance > 0 ? `<button type="button" class="btn btn-primary btn-sm" onclick="openPartnerPayment(${_partnerArg(s.id)})">تسویه</button>` : ''}
      ${!_isTeamGuest() ? `<div class="row-menu"><button type="button" class="row-menu-btn" aria-label="گزینه‌های ${escapeHtml(name)}" onclick="toggleRowMenu(event,'partner-menu-${domId}')">⋮</button>
        <div class="row-menu-panel" id="partner-menu-${domId}">
          <div class="row-menu-item" onclick="openPartnerForm(${_partnerArg(s.id)})">✏️ ویرایش همکار</div>
          <div class="row-menu-item" onclick="openStaffConvert(${_partnerArg(s.id)})">⇄ تبدیل به پرسنل</div>
          ${!ended && !_teamMemberForStaff(s) ? `<div class="row-menu-item" onclick="openStaffInvite(${_partnerArg(s.id)})">🔐 دعوت به برنامه</div>` : ''}
          <div class="row-menu-item" onclick="setStaffActive(${_partnerArg(s.id)}, ${ended})">${ended ? '▶ ازسرگیری همکاری' : '⏹ پایان همکاری'}</div>
          <div class="row-menu-divider"></div>
          <div class="row-menu-item danger" onclick="deleteStaff(${Number(s.id)}, ${escapeAttr(name)})">🗑 حذف</div>
        </div></div>` : ''}
    </div>
  </article>`;
}

// ── پروفایل ──
function openStaffProfile(id) {
  if (!_partnerCanSee()) return;
  _partnerView.history = 'all';
  _partnerView.shown = PARTNER_HISTORY_STEP;
  window._staffHubTab = 'members';
  if (currentPage !== 'staff') {
    _homeNavigate('staff'); // پروفایل قبلی را پاک می‌کند
    window._staffProfileId = String(id);
    return;
  }
  window._staffProfileId = String(id);
  _tpRecordPageVisit();
  void renderStaff().then(() => document.querySelector('.partner-profile')?.scrollIntoView?.({ block: 'start' }));
}
function closeStaffProfile() {
  window._staffProfileId = null;
  _tpRecordPageVisit();
  renderStaff();
}
// کارهای باز زنده از فهرست کارها می‌آیند؛ ردیف ذخیره‌شده فقط وقتی هست که کار سهم گرفته یا انجام شده باشد.
function _partnerProfileRows(id) {
  const rows = partnerActiveJobs(_db.partner_jobs, id);
  const known = new Set(rows.map(row => String(row.id)));
  // کار تکراری فقط قالب ذخیره‌شده دارد؛ نوبت باز فعلی‌اش با همان سهم نشان داده می‌شود.
  const live = _partnerOpenTodos(id).filter(t => !known.has(`pj-t-${t.id}`))
    .map(t => ({ ...partnerJobFromTodo(t, { customerName: _partnerCustomerName(t.student_id) }), share: _partnerJob(`pj-t-${t.id}`)?.share ?? null }));
  return rows.concat(live).sort((a, b) => (a.status === b.status ? 0 : a.status === 'open' ? -1 : 1)
    || financeDateKey(b.done_date || b.date_jalali) - financeDateKey(a.done_date || a.date_jalali) || String(b.id).localeCompare(String(a.id)));
}
// کارهای پیش از شروع همکاری (دوره پرسنلی) سهم بدهکار نیستند، پس در «بدون سهم» هم نمی‌آیند.
function _partnerMissing(s, rows) {
  const last = (s.type_history || []).filter(row => row.to === 'partner').pop();
  const day = last ? _jalaliFromInstant(last.at) : null;
  const since = day ? financeDateKey(_formatJalali(...day)) : 0;
  return rows.filter(row => row.status === 'done' && row.share == null && financeDateKey(row.done_date) >= since);
}
function _partnerRowSuggestion(s, row) {
  const pkg = row.package_id == null ? null : (_db.packages || []).find(p => String(p.id) === String(row.package_id));
  return partnerShareSuggestion(s, pkg && _moneyCurrency(pkg.currency) === _mainCurrency() ? pkg.total_amount : 0);
}
// null یعنی فروش‌ها کامل بارگیری نشده و نرخ بازگشت هنوز قابل اعتماد نیست.
function _partnerVisits() {
  const whole = _sbUser ? _businessPartCompleteAndFresh('packages') || _tpLocalPartsWhole(['packages']) : true;
  return whole ? (_db.packages || []).map(p => ({ id: p.id, customer_id: p.student_id, date: p.start_date })) : null;
}

async function renderPartnerProfile() {
  const id = window._staffProfileId;
  const shown = () => window._staffProfileId === id && currentPage === 'staff';
  if (!staffIsPersonnel(_partnerStaff(id) || { person_type: '-' }) || !_partnerCanSee()) { window._staffProfileId = null; return renderStaff(); }
  const ready = await _partnerPrepare();
  if (!shown()) return;
  _paintPartnerProfile(id, ready);
  if (_partnerVisits() !== null) return;
  try { await _ensureCompleteBusinessParts(['students', 'packages']); } catch (e) { return; }
  if (!shown()) return;
  _partnerReconcile();
  _paintPartnerProfile(id, ready);
}
function _paintPartnerProfile(id, ready = _tpPartLoaded('partner_jobs')) {
  const s = _partnerStaff(id);
  if (!s) return;
  updateTopbarActions('');
  const rows = _partnerProfileRows(id);
  const paysOpen = document.querySelector('.partner-pays')?.open;
  setContent(`${_staffHubNavHtml('members')}<div class="partner-profile staff-accounts-table">
    <div class="partner-profile-top"><button type="button" class="btn btn-ghost btn-sm" onclick="closeStaffProfile()">→ همه پرسنل و همکاران</button>
      ${ready ? '' : '<span class="partner-warn" role="status">سابقه همکار هنوز از سرور نرسیده؛ عددها کامل نیست.</span>'}</div>
    <div class="partner-cols">${_partnerIdentityHtml(s)}${_partnerScoreCardHtml(s, rows)}${_partnerLedgerHtml(s, rows)}</div>
    ${_partnerHistoryHtml(s, rows)}
  </div>`);
  if (paysOpen) document.querySelector('.partner-pays')?.setAttribute('open', '');
  if (!_isTeamGuest()) refreshStaffShifts();
}

function _partnerIdentityHtml(s) {
  const partner = staffIsPartner(s);
  const phone = _partnerPhone(s);
  const card = String(s.card_number || '').replace(/\D/g, '');
  const iban = String(s.iban || '').replace(/[^A-Z0-9]/gi, '');
  const skills = _partnerSkills(s);
  const value = Number(s.settle_value) || 0;
  const deal = s.settle_type === 'percent' && value > 0 ? `${fa(value)}٪ از مبلغ فروش` : s.settle_type === 'fixed' && value > 0 ? `هر کار ${_partnerMoney(value)}` : 'توافقی / دستی';
  const line = (label, html) => `<div class="partner-line"><span>${label}</span><div>${html}</div></div>`;
  return `<section class="partner-box" aria-label="هویت و شرایط همکاری">
    <div class="partner-id"><button type="button" class="staff-avatar-edit" onclick="openPartnerPhoto(${_partnerArg(s.id)})" aria-label="عکس ${escapeHtml(_partnerName(s))}"><span id="shift-avatar-${escapeHtml(String(s.id))}">${avatar(s.name, 0)}</span>${_isTeamGuest() ? '' : '<span class="staff-avatar-pencil" aria-hidden="true">✎</span>'}</button>
      <div><h2>${escapeHtml(_partnerName(s))}</h2><span class="partner-kind">${staffPersonTypeLabel(s)}</span> ${partner ? _partnerAvailabilityHtml(s) : ''}${staffIsActive(s) ? '' : ' <span class="tag staff-ended-tag">پایان همکاری</span>'}</div></div>
    ${skills.length ? `<div class="partner-tags">${skills.map(skill => `<span>${escapeHtml(skill)}</span>`).join('')}</div>` : ''}
    ${line('تماس', phone ? `<bdi dir="ltr">${escapeHtml(phone)}</bdi><a class="btn btn-ghost btn-sm" href="tel:${escapeHtml(phone)}">📞 تماس</a><a class="btn btn-ghost btn-sm" href="https://wa.me/${_partnerWa(s)}" target="_blank" rel="noopener noreferrer">واتساپ</a>` : '—')}
    ${line('کارت', card ? `<bdi dir="ltr">${escapeHtml(_receiptCardText(card))}</bdi><button type="button" class="btn btn-ghost btn-sm" onclick="copyToClipboard('${card}', 'شماره کارت کپی شد ✓')">📋 کپی</button>` : '—')}
    ${partner || iban ? line('شبا', iban ? `<bdi dir="ltr">${iban}</bdi><button type="button" class="btn btn-ghost btn-sm" onclick="copyToClipboard('${iban}', 'شبا کپی شد ✓')">📋 کپی</button>` : '—') : ''}
    ${partner ? line('توافق مالی', deal) : line('نحوه کار', STAFF_WORK_MODES[staffWorkMode(s)].label)}
    ${partner && s.availability_note ? line('زمان آزاد', escapeHtml(s.availability_note)) : ''}
    ${s.partner_note ? line('🔒 یادداشت مدیر', `<span class="partner-note">${escapeHtml(s.partner_note)}</span>`) : ''}
    ${_isTeamGuest() ? '' : `<div class="partner-actions"><button type="button" class="btn btn-ghost btn-sm" onclick="${partner ? `openPartnerForm(${_partnerArg(s.id)})` : `openStaffModal(${Number(s.id)})`}">✏️ ویرایش</button>
      ${partner ? '' : `<button type="button" class="btn btn-ghost btn-sm" onclick="openStaffDetail(${Number(s.id)})">📊 حقوق و جزئیات</button>`}
      <button type="button" class="btn btn-ghost btn-sm" onclick="openStaffConvert(${_partnerArg(s.id)})">⇄ ${partner ? 'تبدیل به پرسنل' : 'تبدیل به همکار پروژه‌ای'}</button></div>`}
  </section>`;
}

function _partnerScoreCardHtml(s, rows) {
  const score = partnerScore(rows);
  const visits = _partnerVisits();
  const stats = partnerStats(rows, visits);
  return `<section class="partner-box" aria-label="امتیاز و عملکرد">
    <h3>⭐ امتیاز و عملکرد</h3>
    <div class="partner-overall"><b>${score.overall == null ? '—' : _partnerStars(score.overall)}</b><span>از ۵<small>${score.count ? `${fa(score.count)} کار امتیاز گرفته` : 'هنوز امتیازی ثبت نشده'}</small></span></div>
    ${PARTNER_CRITERIA.map(([key, label]) => `<div class="partner-meter"><span>${label}</span><i><em style="inline-size:${score[key] == null ? 0 : Math.round(score[key] * 20)}%"></em></i><b>${score[key] == null ? '—' : _partnerStars(score[key])}</b></div>`).join('')}
    <dl class="partner-facts">
      <div><dt>کار انجام‌شده</dt><dd>${fa(stats.done)}</dd></div>
      <div><dt>تحویل به‌موقع</dt><dd>${_partnerPct(stats.onTimeRate)}</dd><small>${stats.timed ? `${fa(stats.onTime)} از ${fa(stats.timed)}` : ''}</small></div>
      <div><dt>بازگشت مشتری</dt><dd>${visits === null ? '…' : _partnerPct(stats.returnRate)}</dd><small>${visits !== null && stats.customers ? `${fa(stats.returned)} از ${fa(stats.customers)}` : ''}</small></div>
    </dl>
  </section>`;
}

function _partnerLedgerHtml(s, rows) {
  const ledger = partnerLedger(rows, _db.staff_payments, s.id);
  const payments = partnerPayments(_db.staff_payments, s.id).slice().sort((a, b) => financeDateKey(b.date_jalali) - financeDateKey(a.date_jalali) || Number(b.id) - Number(a.id));
  if (!staffIsPartner(s) && !ledger.earned && !payments.length && !ledger.pending) {
    return '<section class="partner-box" aria-label="حساب و تسویه"><h3>💳 حساب و تسویه</h3><p class="partner-empty">این بخش برای همکار پروژه‌ای است. حقوق پرسنل در «📊 حقوق و جزئیات» است.</p></section>';
  }
  const missing = staffIsPartner(s) ? _partnerMissing(s, rows) : [];
  const fillable = missing.some(row => _partnerRowSuggestion(s, row)?.amount != null);
  const owe = ledger.balance < 0 ? 'پیش‌پرداخت' : 'مانده قابل تسویه';
  return `<section class="partner-box" aria-label="حساب و تسویه">
    <h3>💳 حساب و تسویه</h3>
    <div class="partner-ledger">
      <div><span>سهم کل همکار</span><b>${fmt(ledger.earned)}</b></div>
      <div><span>پرداخت‌شده</span><b class="is-paid">${fmt(ledger.paid)}</b></div>
      <div><span>${owe}</span><b class="${ledger.balance > 0 ? 'is-due' : ''}">${fmt(Math.abs(ledger.balance))}</b></div>
    </div>
    <p class="partner-words">${ledger.balance ? `${owe}: ${_partnerWords(ledger.balance)}` : 'حساب صاف است.'}${ledger.pending ? ` · سهم کارهای در حال انجام: ${_partnerMoney(ledger.pending)}` : ''}</p>
    ${missing.length ? `<div class="partner-warn">${fa(missing.length)} کار انجام‌شده سهم ندارد و در مانده حساب نشده.${fillable ? ` <button type="button" class="btn btn-ghost btn-sm" onclick="fillPartnerShares(${_partnerArg(s.id)})">ثبت سهم پیشنهادی</button>` : ''}</div>` : ''}
    ${_partnerCanPay() ? `<button type="button" class="btn btn-primary" onclick="openPartnerPayment(${_partnerArg(s.id)})">+ ثبت تسویه / پرداخت به همکار</button>` : ''}
    ${payments.length ? `<details class="partner-pays"${payments.length <= 3 ? ' open' : ''}><summary>پرداخت‌ها (${fa(payments.length)})</summary>${payments.map(pay => `<div class="partner-pay"><div><b>${_partnerMoney(pay.amount)}</b><small>${DateService.disp(pay.date_jalali)}${pay.tracking ? ` · پیگیری ${escapeHtml(pay.tracking)}` : ''}${pay.note ? ` · ${escapeHtml(pay.note)}` : ''}</small></div>
      <span><button type="button" class="btn btn-ghost btn-sm" onclick="openPartnerReceipt(${_partnerArg(pay.id)})">رسید</button>${_partnerCanPay() ? `<button type="button" class="btn btn-ghost btn-sm" aria-label="ویرایش پرداخت" onclick="openPartnerPayment(${_partnerArg(s.id)}, ${_partnerArg(pay.id)})">✏️</button><button type="button" class="btn btn-ghost btn-sm" aria-label="حذف پرداخت" onclick="deletePartnerPayment(${_partnerArg(pay.id)})">🗑</button>` : ''}</span></div>`).join('')}</details>` : ''}
  </section>`;
}

function _partnerHistoryHtml(s, rows) {
  const settled = partnerSettlement(rows, _db.staff_payments, s.id);
  const filters = { all: ['همه', () => true], open: ['در حال انجام', row => row.status !== 'done'], unset: ['بدون سهم', row => row.status === 'done' && row.share == null], unrated: ['بدون امتیاز', row => row.status === 'done' && partnerRowScore(row) == null] };
  const list = rows.filter((filters[_partnerView.history] || filters.all)[1]);
  const customers = new Set(rows.map(row => String(row.customer_id ?? '')).filter(Boolean)).size;
  return `<section class="partner-box partner-history" aria-label="مشتریان و کارها">
    <div class="partner-history-head"><h3>👥 مشتریان، کارها و نظر مشتری</h3><small>${fa(rows.length)} کار · ${fa(customers)} مشتری</small>
      <div class="payments-segmented" role="group" aria-label="فیلتر کارها">${Object.entries(filters).map(([key, [label, test]]) => `<button type="button" class="${_partnerView.history === key ? 'active' : ''}" aria-pressed="${_partnerView.history === key}" onclick="setPartnerView('history','${key}')">${label} (${fa(rows.filter(test).length)})</button>`).join('')}</div></div>
    ${list.length ? list.slice(0, _partnerView.shown).map(row => _partnerRowHtml(row, settled.get(row.id) || 'open')).join('') : '<p class="partner-empty">موردی نیست. کاری که از «فهرست کارها» یا «مجری» در فروش به او بسپاری، اینجا می‌آید.</p>'}
    ${list.length > _partnerView.shown ? `<button type="button" class="btn btn-ghost btn-sm" onclick="showMorePartnerRows()">نمایش بیشتر (${fa(list.length - _partnerView.shown)})</button>` : ''}
  </section>`;
}
function showMorePartnerRows() {
  _partnerView.shown += PARTNER_HISTORY_STEP;
  _paintPartnerProfile(window._staffProfileId);
}
function _partnerRowHtml(row, state) {
  const [label, cls] = PARTNER_PAID_TAGS[state];
  const score = partnerRowScore(row);
  const customer = _partnerCustomerName(row.customer_id) || row.customer_name;
  const when = row.done_date || row.date_jalali;
  return `<div class="partner-row">
    <div class="partner-row-main"><b>${escapeHtml(customer || 'بدون مشتری')}</b><span>${escapeHtml(row.title || 'کار')}</span>
      <small>${when ? DateService.disp(when) : '—'}${row.on_time === false ? ' · با تأخیر' : ''}${row.share_set != null && row.share !== row.share_set ? ` · ↩ سهم بعد از مرجوعی (قبلاً ${fmt(row.share_set)})` : ''}</small></div>
    <div class="partner-row-money"><b>${row.share == null ? '—' : _partnerMoney(row.share)}</b><span class="partner-tag ${cls}">${label}</span></div>
    <div class="partner-row-review">${score == null ? '' : `<b>⭐ ${_partnerStars(score)}</b>`}${row.review_note ? `<span>«${escapeHtml(row.review_note)}»</span>` : ''}</div>
    <div class="partner-row-actions">${row.status === 'done' ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openPartnerReview(${_partnerArg(row.id)})">${score == null && !row.review_note ? '⭐ امتیاز و نظر' : '✏️ امتیاز و نظر'}</button>` : ''}
      <button type="button" class="btn btn-ghost btn-sm" onclick="openPartnerShare(${_partnerArg(row.id)})">${row.share == null ? '+ سهم' : '✏️ سهم'}</button></div>
  </div>`;
}

// ردیف کار بازی که هنوز ذخیره نشده همین‌جا ساخته می‌شود.
function _partnerRowForEdit(id) {
  const stored = _partnerJob(id);
  if (stored) return partnerActiveJobs(_db.partner_jobs, stored.staff_id).find(row => row.id === id) || stored;
  const todo = (_db.todos || []).find(t => `pj-t-${t.id}` === String(id));
  return todo ? _partnerTodoRow(todo, { open: true }) : null;
}
async function _partnerReady() {
  if (_partnerCanSee() && await _ensurePartnerJobs()) return true;
  showToast('سابقه همکار از سرور نرسید؛ اینترنت را بررسی کن و دوباره بزن.', 'error');
  return false;
}
function _partnerRepaint() {
  if (currentPage === 'staff') void renderStaff();
}
const _partnerJobLine = row => escapeHtml([row.title, _partnerCustomerName(row.customer_id) || row.customer_name].filter(Boolean).join(' · '));
const _partnerInputAmount = raw => Math.max(0, Math.round(_receiptAmountNumber(raw) || 0));

// ── سهم ──
async function openPartnerShare(id) {
  if (!await _partnerReady()) return;
  const row = _partnerRowForEdit(id), s = _partnerStaff(row?.staff_id);
  if (!row || !s) return;
  const suggestion = _partnerRowSuggestion(s, row);
  openModal(`سهم ${escapeHtml(_partnerName(s))}`, `<p class="partner-empty">${_partnerJobLine(row)}</p>
    <div class="form-group"><label class="form-label" for="pj-share">سهم همکار (${_curLabel()})</label>
      <input class="form-input amount-input" id="pj-share" type="text" inputmode="decimal" data-num value="${row.share ?? suggestion?.amount ?? ''}" placeholder="خالی = هنوز معلوم نیست">
      <span class="tp-field-hint">${escapeHtml(_partnerShareText(suggestion))}</span></div>`,
  [{ label: 'ذخیره', cls: 'btn-primary', action: `savePartnerShare(${_partnerArg(id)})` }, { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' }]);
}
function savePartnerShare(id) {
  const row = _partnerRowForEdit(id);
  if (!row) return closeModal();
  const raw = document.getElementById('pj-share').value.trim();
  _storePartnerJobs([_partnerWithShare(row, { auto: false }, raw === '' ? null : _partnerInputAmount(raw))]);
  closeModal();
  showToast('سهم همکار ذخیره شد ✓', 'success');
  return _partnerRepaint();
}
async function fillPartnerShares(id) {
  if (!await _partnerReady()) return;
  const s = _partnerStaff(id);
  const plan = _partnerMissing(s, _partnerProfileRows(id)).map(row => ({ row, suggestion: _partnerRowSuggestion(s, row) })).filter(item => item.suggestion?.amount != null);
  if (!plan.length) return;
  const total = plan.reduce((sum, item) => sum + item.suggestion.amount, 0);
  if (!await tpConfirm(`برای ${fa(plan.length)} کار انجام‌شده، سهم طبق توافق ثبت شود؟\nجمع: ${_partnerMoney(total)}\nاین مبلغ به مانده قابل تسویه اضافه می‌شود.`)) return;
  _storePartnerJobs(plan.map(({ row, suggestion }) => _partnerWithShare(row, { ...suggestion, auto: true })));
  showToast(`سهم ${fa(plan.length)} کار ثبت شد ✓`, 'success');
  _partnerRepaint();
}

// ── امتیاز ──
let _partnerDraft = null;
function _partnerStarsHtml() {
  return `<div class="partner-stars" id="partner-stars">${PARTNER_CRITERIA.map(([key, label]) => `<div role="group" aria-label="${label}"><span>${label}</span><span class="partner-star-row">${[1, 2, 3, 4, 5].map(n =>
    `<button type="button" class="${n <= (_partnerDraft.ratings[key] || 0) ? 'on' : ''}" aria-pressed="${n === _partnerDraft.ratings[key]}" aria-label="${label}: ${fa(n)} از ۵" onclick="setPartnerStar('${key}',${n})">★</button>`).join('')}</span></div>`).join('')}</div>`;
}
function setPartnerStar(key, n) {
  if (!_partnerDraft) return;
  if (key === 'all') PARTNER_CRITERIA.forEach(([k]) => { _partnerDraft.ratings[k] = n; });
  // زدن دوباره همان ستاره، امتیاز آن معیار را برمی‌دارد.
  else if (_partnerDraft.ratings[key] === n) delete _partnerDraft.ratings[key];
  else _partnerDraft.ratings[key] = n;
  const box = document.getElementById('partner-stars-box');
  if (box) box.innerHTML = _partnerStarsHtml();
}
function _partnerReviewFieldsHtml(row) {
  return `<div id="partner-stars-box">${_partnerStarsHtml()}</div>
    <button type="button" class="btn btn-ghost btn-sm" onclick="setPartnerStar('all',5)">همه عالی بود (۵)</button>
    <input class="form-input" id="pj-review" maxlength="500" value="${escapeHtml(row.review_note || '')}" placeholder="تجربه / نظر مشتری (اختیاری)" aria-label="تجربه یا نظر مشتری">`;
}
function _partnerReviewed(row) {
  const now = new Date().toISOString();
  return { ...row, ratings: Object.keys(_partnerDraft.ratings).length ? { ..._partnerDraft.ratings } : null,
    review_note: document.getElementById('pj-review').value.trim().slice(0, 500), review_at: now, updated_at: now };
}
async function openPartnerReview(id) {
  if (!await _partnerReady()) return;
  const row = _partnerRowForEdit(id), s = _partnerStaff(row?.staff_id);
  if (!row || !s) return;
  closePartnerQuickCard();
  _partnerDraft = { id, ratings: { ...(row.ratings || {}) } };
  openModal(`امتیاز و نظر · ${escapeHtml(_partnerName(s))}`, `<p class="partner-empty">${_partnerJobLine(row)}</p><div class="partner-review">${_partnerReviewFieldsHtml(row)}</div>`,
    [{ label: 'ذخیره', cls: 'btn-primary', action: 'savePartnerReview()' }, { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' }]);
}
function savePartnerReview() {
  const row = _partnerDraft && _partnerRowForEdit(_partnerDraft.id);
  if (row) { _storePartnerJobs([_partnerReviewed(row)]); showToast('امتیاز ذخیره شد ✓', 'success'); }
  closeModal();
  _partnerRepaint();
}
// کارت کوچک پایین صفحه بعد از تیک؛ جلوی کار را نمی‌گیرد و فوکوس را عوض نمی‌کند.
function openPartnerQuickCard(id) {
  const row = _partnerJob(id), s = _partnerStaff(row?.staff_id);
  if (!row || !s || row.void) return;
  closePartnerQuickCard();
  _partnerDraft = { id, ratings: { ...(row.ratings || {}) } };
  const share = _partnerRowForEdit(id).share;
  const card = document.createElement('section');
  card.id = 'partner-quick-card';
  card.className = 'partner-quick';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', 'امتیاز سریع همکار');
  card.innerHTML = `<div class="partner-quick-head"><div><b>کار ${escapeHtml(_partnerName(s))} چطور بود؟</b><small>${_partnerJobLine(row)}</small></div>
      <button type="button" class="partner-quick-x" onclick="closePartnerQuickCard()" aria-label="بستن">×</button></div>
    <div class="partner-review">${_partnerReviewFieldsHtml(row)}
      ${share == null ? `<div class="form-group"><label class="form-label" for="pj-quick-share">سهم همکار (${_curLabel()})</label><input class="form-input amount-input" id="pj-quick-share" type="text" inputmode="decimal" data-num value="${_partnerRowSuggestion(s, row)?.amount ?? ''}" placeholder="اختیاری"></div>` : ''}</div>
    <div class="partner-actions"><button type="button" class="btn btn-primary btn-sm" onclick="savePartnerQuickCard()">ثبت</button><button type="button" class="btn btn-ghost btn-sm" onclick="closePartnerQuickCard()">بعداً / رد شدن</button></div>`;
  document.body.appendChild(card);
  initAmountHints();
}
function closePartnerQuickCard() { document.getElementById('partner-quick-card')?.remove(); }
function savePartnerQuickCard() {
  let row = _partnerDraft && _partnerRowForEdit(_partnerDraft.id);
  const raw = document.getElementById('pj-quick-share')?.value.trim() || '';
  const rated = Object.keys(_partnerDraft?.ratings || {}).length > 0 || !!document.getElementById('pj-review')?.value.trim();
  if (!row || (!rated && !raw)) return closePartnerQuickCard();
  if (rated) row = _partnerReviewed(row);
  if (raw) row = _partnerWithShare(row, { auto: false }, _partnerInputAmount(raw));
  _storePartnerJobs([row]);
  closePartnerQuickCard();
  showToast('ثبت شد ✓', 'success');
  return _partnerRepaint();
}

// ── تسویه ──
const _partnerBalance = id => partnerLedger(partnerActiveJobs(_db.partner_jobs, id), _db.staff_payments, id).balance;
const _partnerPayment = id => partnerPaymentsById().get(String(id)) || null;
function partnerPaymentsById() { return new Map((_db.staff_payments || []).filter(row => row?.purpose === 'partner').map(row => [String(row.id), row])); }
async function openPartnerPayment(staffId, payId = '') {
  if (!_partnerCanPay() || !await _partnerReady()) return;
  // هزینه همزاد هر پرداخت باید روی دستگاه باشد، وگرنه ویرایش به‌جای اصلاح، هزینه دوم می‌ساخت.
  await Promise.all([_ensureDocumentParts(['financial_accounts', 'staff_payments']), payId ? _ensureCompleteBusinessParts(['expenses']) : null]).catch(() => {});
  const s = _partnerStaff(staffId);
  const pay = payId ? _partnerPayment(payId) : null;
  if (!s || (payId && !pay)) return;
  const balance = _partnerBalance(s.id);
  const card = String(s.card_number || '').replace(/\D/g, '');
  openModal(`${pay ? 'ویرایش پرداخت' : 'تسویه با همکار'} · ${escapeHtml(_partnerName(s))}`, `<div class="form-grid">
    <div class="form-group full partner-words">${balance > 0 ? `مانده قابل تسویه: ${_partnerMoney(balance)}` : balance < 0 ? `پیش‌پرداخت فعلی: ${_partnerMoney(-balance)}` : pay ? 'حساب صاف است.' : 'مانده‌ای برای تسویه نیست؛ این مبلغ پیش‌پرداخت حساب می‌شود.'}
      ${card ? `<button type="button" class="btn btn-ghost btn-sm" onclick="copyToClipboard('${card}', 'شماره کارت کپی شد ✓')">📋 کپی کارت</button>` : ''}</div>
    <div class="form-group"><label class="form-label" for="pp-amount">مبلغ (${_curLabel()}) *</label><input class="form-input amount-input" id="pp-amount" type="text" inputmode="decimal" data-num value="${pay ? pay.amount : balance > 0 ? balance : ''}"></div>
    <div class="form-group">${calendarDateFieldHtml('pp-date', pay?.date_jalali || '', 'تاریخ پرداخت')}</div>
    <div class="form-group full"><label class="form-label" for="pp-account">پرداخت از حساب</label><select class="form-select" id="pp-account">${financialAccountOptionsHtml(pay ? pay.account_id : _pickDefaultFinancialAccountId('کارت به کارت'))}</select></div>
    <div class="form-group"><label class="form-label" for="pp-tracking">شماره پیگیری</label><input class="form-input" id="pp-tracking" dir="ltr" maxlength="60" value="${escapeHtml(pay?.tracking || '')}"></div>
    <div class="form-group"><label class="form-label" for="pp-note">یادداشت</label><input class="form-input" id="pp-note" maxlength="200" value="${escapeHtml(pay?.note || '')}" placeholder="مثلاً: تسویه کارهای دی"></div>
  </div>`, [{ label: 'ثبت پرداخت', cls: 'btn-primary', action: `savePartnerPayment(${_partnerArg(s.id)}, ${_partnerArg(payId)})` }, { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' }]);
  initDatePickers();
}
async function savePartnerPayment(staffId, payId = '') {
  if (window._savingPartnerPayment || !_partnerCanPay()) return;
  window._savingPartnerPayment = true;
  try {
    const s = _partnerStaff(staffId);
    const value = id => document.getElementById(id)?.value.trim() || '';
    const amount = _partnerInputAmount(value('pp-amount'));
    const row = { date: readCalendarDateField('pp-date'), amount, account_id: value('pp-account') || null, tracking: value('pp-tracking'), note: value('pp-note') };
    if (!s) return;
    if (!(amount > 0)) { showToast('مبلغ پرداخت باید بیشتر از صفر باشد', 'error'); return; }
    if (!financeDateKey(row.date)) { showToast('تاریخ پرداخت را درست وارد کن', 'error'); return; }
    const old = payId ? _partnerPayment(payId) : null;
    if (payId && !old) { closeModal(); showToast('این پرداخت روی دستگاه دیگری حذف شده است', 'error'); return; }
    const extra = amount - Math.max(0, _partnerBalance(s.id) + (Number(old?.amount) || 0));
    if (extra > 0 && !await tpConfirm(`این مبلغ ${_partnerMoney(extra)} بیشتر از مانده قابل تسویه است و پیش‌پرداخت حساب می‌شود. ثبت شود؟`)) return;
    const res = old ? await window.api.staffPayments.update({ id: old.id, ...row }) : await window.api.staffPayments.add({ staff_id: s.id, purpose: 'partner', ...row });
    if (!res || res.ok === false) { showToast(res?.error || 'ثبت انجام نشد', 'error'); return; }
    _partnerRepaint();
    showToast('پرداخت ثبت شد ✓', 'success');
    openPartnerReceipt(old ? old.id : res.id);
  } finally { window._savingPartnerPayment = false; }
}
async function deletePartnerPayment(id) {
  if (!_partnerCanPay()) return;
  await _ensureCompleteBusinessParts(['expenses']).catch(() => {});
  const pay = _partnerPayment(id);
  if (!pay || !await tpConfirm(`پرداخت ${_partnerMoney(pay.amount)} حذف شود؟ هزینه همین پرداخت هم حذف می‌شود و مبلغ به حساب مالی و مانده همکار برمی‌گردد.`)) return;
  const res = await window.api.staffPayments.delete(pay.id);
  if (res?.ok === false) { showToast(res.error || 'حذف نشد', 'error'); return; }
  showToast('پرداخت حذف شد', 'success');
  _partnerRepaint();
}
function _partnerReceiptLines(pay) {
  const balance = _partnerBalance(pay.staff_id);
  const shop = String(_receiptSettings()?.store_name || '').trim();
  return [...(shop ? [['پرداخت‌کننده', shop]] : []), ['همکار', _partnerName(_partnerStaff(pay.staff_id))], ['مبلغ', `${_partnerMoney(pay.amount)} (${_partnerWords(pay.amount)})`],
    ['تاریخ', DateService.disp(pay.date_jalali)], ...(pay.tracking ? [['شماره پیگیری', pay.tracking]] : []), ...(pay.note ? [['بابت', pay.note]] : []),
    [balance < 0 ? 'پیش‌پرداخت نزد همکار' : 'مانده حساب تا امروز', balance ? _partnerMoney(Math.abs(balance)) : 'صفر']];
}
const _partnerReceiptText = pay => ['رسید تسویه با همکار', ..._partnerReceiptLines(pay).map(([label, value]) => `${label}: ${value}`)].join('\n');
const _partnerReceiptRows = pay => _partnerReceiptLines(pay).map(([label, value]) => `<div><span>${label}</span><b>${escapeHtml(value)}</b></div>`).join('');
function openPartnerReceipt(id) {
  const pay = _partnerPayment(id);
  if (!pay) return;
  openModal('رسید تسویه', `<div class="partner-receipt">${_partnerReceiptRows(pay)}</div>`,
    [{ label: '📋 کپی متن رسید', cls: 'btn-primary', action: `copyPartnerReceipt(${_partnerArg(id)})` }, ...(_partnerPhone(_partnerStaff(pay.staff_id)) ? [{ label: 'واتساپ', cls: 'btn-ghost', action: `sendPartnerReceipt(${_partnerArg(id)})` }] : []),
      { label: '🖨️ چاپ', cls: 'btn-ghost', action: `printPartnerReceipt(${_partnerArg(id)})` }, { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
}
function copyPartnerReceipt(id) { copyToClipboard(_partnerReceiptText(_partnerPayment(id)), 'متن رسید کپی شد ✓'); }
function sendPartnerReceipt(id) {
  const pay = _partnerPayment(id);
  window.open(`https://wa.me/${_partnerWa(_partnerStaff(pay.staff_id))}?text=${encodeURIComponent(_partnerReceiptText(pay))}`, '_blank', 'noopener');
}
function printPartnerReceipt(id) {
  const popup = window.open('', '_blank');
  if (!popup) return showToast('مرورگر پنجره چاپ را مسدود کرد', 'error');
  popup.opener = null;
  popup.document.write(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>رسید تسویه</title><style>body{font-family:Vazirmatn,Tahoma,sans-serif;max-inline-size:420px;margin:24px auto;padding-inline:16px;color:#111}h1{font-size:18px}div{display:flex;justify-content:space-between;gap:16px;border-block-end:1px solid #ddd;padding-block:9px;font-size:13px}b{text-align:end}</style></head><body><h1>رسید تسویه با همکار</h1>${_partnerReceiptRows(_partnerPayment(id))}</body></html>`);
  popup.document.close();
  popup.focus();
  popup.print();
}

// ── فرم همکار ──
function openPartnerForm(id = '') {
  if (_isTeamGuest()) return;
  const editing = id !== '' && id != null;
  const s = editing ? _partnerStaff(id) : {};
  if (!s) return;
  const others = _partnerAllSkills().filter(skill => !(s.skills || []).includes(skill));
  const options = (list, selected) => Object.entries(list).map(([key, label]) => `<option value="${key}"${key === selected ? ' selected' : ''}>${Array.isArray(label) ? label[0] : label}</option>`).join('');
  const text = (key, label, value, extra = '') => `<div class="form-group"><label class="form-label" for="pf-${key}">${label}</label><input class="form-input" id="pf-${key}" value="${escapeHtml(value || '')}" ${extra}></div>`;
  openModal(editing ? 'ویرایش همکار' : 'همکار پروژه‌ای جدید', `<div class="form-grid">
    ${text('name', 'نام *', s.name)}${text('lname', 'نام خانوادگی', s.lname)}
    ${text('phone', 'شماره تماس', s.phone, 'dir="ltr" inputmode="tel" placeholder="09xxxxxxxxx"')}${text('email', 'ایمیل دسترسی (اختیاری)', s.email, 'type="email" dir="ltr"')}
    <div class="form-group full"><label class="form-label" for="pf-skills">تخصص‌ها (با ویرگول جدا کن)</label><input class="form-input" id="pf-skills" value="${escapeHtml((s.skills || []).join('، '))}" placeholder="مثلاً: شینیون، میکاپ">
      ${others.length ? `<div class="partner-tags partner-tags-pick" aria-label="تخصص‌های قبلی">${others.slice(0, 12).map(skill => `<button type="button" onclick="addPartnerSkill(this)">${escapeHtml(skill)}</button>`).join('')}</div>` : ''}</div>
    <div class="form-group"><label class="form-label" for="pf-settle">توافق مالی پیش‌فرض</label><select class="form-select" id="pf-settle" onchange="_partnerSettleHint()">${options(PARTNER_SETTLE, PARTNER_SETTLE[s.settle_type] ? s.settle_type : 'manual')}</select></div>
    <div class="form-group" id="pf-value-box"><label class="form-label" for="pf-value" id="pf-value-label"></label><input class="form-input" id="pf-value" type="text" inputmode="decimal" data-num value="${Number(s.settle_value) || ''}" oninput="_partnerSettleHint()"><span class="tp-money-words" id="pf-value-words" aria-live="polite"></span></div>
    ${text('card', 'شماره کارت', s.card_number, 'dir="ltr" inputmode="numeric"')}${text('iban', 'شبا', s.iban, 'dir="ltr" placeholder="IR…"')}
    <div class="form-group"><label class="form-label" for="pf-avail">وضعیت در دسترس بودن</label><select class="form-select" id="pf-avail">${options(PARTNER_AVAILABILITY, s.availability || 'free')}</select></div>
    ${text('avail-note', 'روزها یا توضیح', s.availability_note, 'maxlength="120" placeholder="مثلاً: پنج‌شنبه و جمعه"')}
    <div class="form-group full"><label class="form-label" for="pf-note">🔒 یادداشت داخلی مدیر</label><textarea class="form-textarea" id="pf-note" rows="2" maxlength="1000">${escapeHtml(s.partner_note || '')}</textarea><span class="tp-field-hint">خود همکار این یادداشت، توافق و امتیازهایش را نمی‌بیند.</span></div>
  </div>`, [{ label: 'ذخیره', cls: 'btn-primary', action: `savePartnerForm(${_partnerArg(editing ? s.id : '')})` }, { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' }]);
  _partnerSettleHint();
}
const _partnerSkillList = text => [...new Set(String(text || '').split(/[،,؛;\n]+/).map(x => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 20);
function addPartnerSkill(button) {
  const input = document.getElementById('pf-skills');
  input.value = _partnerSkillList(`${input.value}، ${button.textContent}`).join('، ');
  button.remove();
}
function _partnerSettleHint() {
  const type = document.getElementById('pf-settle')?.value;
  if (!type) return;
  document.getElementById('pf-value-box').hidden = type === 'manual';
  document.getElementById('pf-value-label').textContent = type === 'percent' ? 'درصد سهم (۱ تا ۱۰۰)' : `مبلغ هر کار (${_curLabel()})`;
  document.getElementById('pf-value-words').textContent = type === 'fixed' ? _partnerWords(_receiptAmountNumber(document.getElementById('pf-value').value)) : '';
}
async function savePartnerForm(id = '') {
  const value = key => document.getElementById('pf-' + key)?.value.trim() || '';
  const fail = text => { showToast(text, 'error'); };
  if (!value('name')) return fail('نام را وارد کنید');
  const settle_type = value('settle');
  const settle_value = settle_type === 'manual' ? 0 : Number(_receiptAmountNumber(value('value'))) || 0;
  if (settle_type !== 'manual' && !(settle_value > 0)) return fail('مقدار توافق را وارد کن یا «توافقی / دستی» را بزن');
  if (settle_type === 'percent' && settle_value > 100) return fail('درصد سهم نمی‌تواند بیشتر از ۱۰۰ باشد');
  const card_number = enDigits(value('card')).replace(/\D/g, '');
  const iban = enDigits(value('iban')).replace(/[\s-]/g, '').toUpperCase().replace(/^(?=\d{24}$)/, 'IR');
  const old = id !== '' ? _partnerStaff(id) : null;
  // شماره‌ای که از قبل ثبت شده و عوض نشده، جلوی ذخیره بقیه فرم را نمی‌گیرد.
  if (card_number && card_number !== String(old?.card_number || '').replace(/\D/g, '') && !_receiptCardValid(card_number)) return fail('شماره کارت درست نیست؛ رقم‌ها را دوباره ببین');
  if (iban && !_receiptIbanValid(iban)) return fail('شبا درست نیست؛ رقم‌ها را دوباره ببین');
  const res = await window.api.staff.savePartner({ ...(old ? { id: old.id } : {}), name: value('name'), lname: value('lname'), phone: value('phone'), email: value('email'), card_number, iban,
    skills: _partnerSkillList(value('skills')), settle_type, settle_value, availability: value('avail'), availability_note: value('avail-note'), partner_note: value('note') });
  if (!res?.ok) return fail('ذخیره نشد');
  closeModal();
  showToast('همکار ذخیره شد ✓', 'success');
  if (!old && currentPage === 'staff') return openStaffProfile(res.id);
  return _partnerRepaint();
}
function openPartnerPhoto(id) {
  if (_isTeamGuest()) return;
  openModal('عکس پروفایل', `<div class="form-group"><label class="form-label" for="st-profile-photo">یک عکس انتخاب کن</label><input type="file" class="form-input" id="st-profile-photo" accept="image/*"></div>
    <button type="button" class="btn btn-primary" id="st-profile-save" onclick="saveStaffProfilePhotoFromEdit(${Number(id)})">ذخیره عکس</button>`, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
}

// ── تبدیل پرسنل ↔ همکار ──
function _staffWorkModeOptions(selected) {
  return Object.entries(STAFF_WORK_MODES).map(([key, mode]) => `<option value="${key}"${key === selected ? ' selected' : ''}>${mode.label}</option>`).join('');
}
function openStaffConvert(id) {
  const s = _partnerStaff(id);
  if (!s || _isTeamGuest()) return;
  const toPersonnel = staffIsPartner(s);
  const keep = '<p class="partner-words">همه کارها، مشتریان، امتیازها، پرداخت‌ها و تسویه‌های قبلی می‌ماند و مانده تسویه عوض نمی‌شود.</p>';
  openModal(`${toPersonnel ? 'تبدیل به پرسنل' : 'تبدیل به همکار پروژه‌ای'} · ${escapeHtml(_partnerName(s))}`, toPersonnel ? `${keep}<div class="form-grid">
      <div class="form-group"><label class="form-label" for="pc-mode">نحوه کار</label><select class="form-select" id="pc-mode">${_staffWorkModeOptions(s.personnel_work_mode || 'onsite')}</select></div>
      <div class="form-group"><label class="form-label" for="pc-salary">حقوق ثابت ماهانه (${_curLabel()})</label><input class="form-input amount-input" id="pc-salary" type="text" inputmode="decimal" data-num value="${Number(s.salary) || ''}" placeholder="اختیاری"></div>
      ${_teamMemberForStaff(s) ? '' : '<label class="form-group full partner-check"><input type="checkbox" id="pc-access"><span>بعد از تبدیل، دسترسی ورودش به برنامه را هم تنظیم کنم</span></label>'}</div>`
    : `${keep}<p class="partner-empty">حقوق ماهانه و یادآوری‌اش کنار می‌رود (پاک نمی‌شود) و به‌جایش برای هر کار سهم ثبت می‌کنی.</p>`,
  [{ label: toPersonnel ? 'تبدیل به پرسنل' : 'تبدیل به همکار', cls: 'btn-primary', action: `saveStaffConvert(${_partnerArg(s.id)})` }, { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' }]);
}
async function saveStaffConvert(id) {
  const s = _partnerStaff(id);
  if (!s) return closeModal();
  const to = staffIsPartner(s) ? 'personnel' : 'partner';
  const access = !!document.getElementById('pc-access')?.checked;
  const salary = document.getElementById('pc-salary')?.value.trim();
  const res = await window.api.staff.convert({ ids: [s.id], to, work_mode: document.getElementById('pc-mode')?.value, ...(salary ? { salary: _partnerInputAmount(salary) } : {}) });
  closeModal();
  if (!res?.ok) return showToast('تبدیل انجام نشد', 'error');
  showToast(to === 'partner' ? 'همکار پروژه‌ای شد ✓ توافق مالی‌اش را در «ویرایش» بنویس' : 'پرسنل شد ✓ همه سوابقش ماند', 'success');
  return access ? openStaffInvite(s.id) : _partnerRepaint();
}
function openStaffBulkConvert(to = '') {
  if (_isTeamGuest()) return;
  const active = (_db.staff || []).filter(s => staffIsActive(s) && staffIsPersonnel(s));
  const target = to || (active.some(staffIsPartner) ? 'personnel' : 'partner');
  const people = active.filter(s => (target === 'personnel') === staffIsPartner(s));
  openModal('تبدیل گروهی', `<div class="payments-segmented" role="group" aria-label="جهت تبدیل"><button type="button" class="${target === 'personnel' ? 'active' : ''}" onclick="openStaffBulkConvert('personnel')">همکارها را پرسنل کن</button><button type="button" class="${target === 'partner' ? 'active' : ''}" onclick="openStaffBulkConvert('partner')">پرسنل را همکار کن</button></div>
    <p class="partner-words">سوابق، امتیازها و پرداخت‌های همه می‌ماند.${target === 'personnel' ? ' حقوق و دسترسی هر نفر را بعداً از پروفایلش تنظیم کن.' : ''}</p>
    ${people.length ? `<div class="partner-pick">${people.map(s => `<label class="partner-check"><input type="checkbox" name="pc-bulk" value="${escapeHtml(String(s.id))}"><span>${escapeHtml(_partnerName(s))}<small>${escapeHtml(_partnerSkills(s).join('، '))}</small></span></label>`).join('')}</div>
      ${target === 'personnel' ? `<div class="form-group"><label class="form-label" for="pc-mode">نحوه کار</label><select class="form-select" id="pc-mode"><option value="">مثل قبل (برای نفر تازه: حضوری)</option>${_staffWorkModeOptions('')}</select></div>` : ''}`
      : '<p class="partner-empty">کسی برای این تبدیل نیست.</p>'}`,
  [...(people.length ? [{ label: 'تبدیل انتخاب‌شده‌ها', cls: 'btn-primary', action: `saveStaffBulkConvert('${target}')` }] : []), { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' }]);
}
async function saveStaffBulkConvert(to) {
  const ids = [...document.querySelectorAll('input[name="pc-bulk"]:checked')].map(el => el.value);
  if (!ids.length) return showToast('حداقل یک نفر را انتخاب کن', 'error');
  const res = await window.api.staff.convert({ ids, to, work_mode: document.getElementById('pc-mode')?.value || undefined });
  closeModal();
  showToast(res?.ok ? `${fa(res.changed.length)} نفر تبدیل شد ✓` : 'تبدیل انجام نشد', res?.ok ? 'success' : 'error');
  return _partnerRepaint();
}
