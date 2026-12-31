// TeamPulse deferred UI — todos list and calendar.
// Loaded when todos/calendar pages open.
function _todoTabButton(tab, label) {
  const active = _todoActiveTab === tab;
  return `<button class="${active ? 'active' : ''}" role="tab" aria-selected="${active ? 'true' : 'false'}" onclick="_setTodoTab('${tab}')">${label}</button>`;
}


function _setTodoTab(tab) {
  _todoStaffTabExplicit = tab === 'staff';
  _todoActiveTab = tab;
  renderTodoList();
}


function _todoTabsHtml() {
  return '';
}


function _todoOwnerOptionLabel() {
  const name = typeof _todoEmployerLabel === 'function' ? String(_todoEmployerLabel() || '').trim() : '';
  return name ? `👑 ${name} (مدیر)` : '👑 مدیر (کارهای مدیر)';
}

function _todoStaffOpenCount() {
  const todos = Array.isArray(_db && _db.todos) ? _db.todos : [];
  const todayKey = typeof _jalaliToday === 'function' ? _jalaliToday() : '';
  const isGuest = typeof _isTeamGuest === 'function' && _isTeamGuest();
  let count = 0;
  for (let i = 0; i < todos.length; i++) {
    const t = todos[i];
    if (!t || t.archived || t.done || t.status === 'skipped') continue;
    if (typeof _todoBelongsToActiveAccount === 'function' && !_todoBelongsToActiveAccount(t)) continue;
    if (typeof _todoIsStaffAssignedTask === 'function' && !_todoIsStaffAssignedTask(t)) continue;
    if (isGuest && typeof _todoIsOwnAssigned === 'function' && _todoIsOwnAssigned(t)) continue;
    if (typeof _todoCanView === 'function' && !_todoCanView(t)) continue;
    const sched = typeof _todoScheduledDate === 'function' ? _todoScheduledDate(t) : (t.date_jalali || '');
    const key = sched && typeof _jalaliKey === 'function' ? _jalaliKey(sched) : '';
    if (!key || !todayKey || key <= todayKey) count++;
  }
  return count;
}

function _todoPageHeaderHtml() {
  const tabs = [_todoTabButton('mine','<span class="todo-tab-full">کارهای من</span><span class="todo-tab-short">من</span>')];
  if (_todoCanOpenStaffTasksTab()) {
    const staffOpenCnt = _todoStaffOpenCount();
    const staffText = '<span class="todo-tab-full">کارهای پرسنل</span><span class="todo-tab-short">پرسنل</span>';
    const staffLabel = staffOpenCnt > 0
      ? `${staffText} <span class="todo-tab-badge" aria-label="${fa(staffOpenCnt)} کار باز">${fa(staffOpenCnt)}</span>`
      : staffText;
    tabs.push(_todoTabButton('staff', staffLabel));
  }
  const category = _TP_TODO_CATS.find(c => c.key === (_tpTodoCat === 'work' ? 'general' : _tpTodoCat) && c.key !== 'all');
  const add = _todoActiveTab !== 'staff' && _todoCanCreateForStaff('')
    ? `<button type="button" class="btn btn-primary tp-mobile-fab" onclick="openAddTodo()">+ کار جدید${category ? ' · ' + category.label : ''}</button>` : '';
  return `<div class="tp-page-head-bar">
    <div class="tp-page-actions">
      <div class="payments-segmented todo-topbar-tabs" role="tablist" aria-label="فهرست کارها">${tabs.join('')}</div>
      ${_todoGcalChipHtml()}
      ${_todoActiveTab === 'staff' ? '<button class="btn btn-ghost btn-sm todo-archive-btn" onclick="openTodoArchive()" title="بایگانی کارها" aria-label="بایگانی کارها">📦</button>' : ''}
    </div>
    ${add}
  </div>`;
  // ۱۴۰۵/۰۹/۲۵: در «کارهای من» بایگانی فقط در منوی «⋯» تقویم است (دکمه‌ی 📦 نوار بالا حذف شد).
}

// ۱۴۰۵/۰۹/۲۴: نشانگر Google Calendar در نوار بالای فهرست کارها — فقط وقتی مشکلی هست
// (آخرین دریافت بیش از ۲۴ ساعت پیش یا خطای دریافت). قطع اتصال را بنر جداگانه (_tpGcalLostBanner) می‌گوید.
const TODO_GCAL_STALE_MIN = 24 * 60;
function _todoGcalChipState() {
  const last = Number(_db._gcal_last_import_at || 0);
  const ageMin = last ? Math.floor((Date.now() - last) / 60000) : null;
  let when = 'هنوز دریافت نشده';
  if (ageMin != null) {
    if (ageMin < 1) when = 'همین الان';
    else if (ageMin < 60) when = `${fa(ageMin)} دقیقه پیش`;
    else if (ageMin < 24 * 60) when = `${fa(Math.floor(ageMin / 60))} ساعت پیش`;
    else when = `${fa(Math.floor(ageMin / 1440))} روز پیش`;
  }
  const error = (typeof _gcal !== 'undefined' && _gcal._lastImportError) || '';
  const stale = ageMin == null || ageMin > TODO_GCAL_STALE_MIN;
  const acct = String(_gcal.email || _db._gcal_account_email || '').trim();
  return { problem: !!error || stale, error, stale, when, acct };
}
function _todoGcalChipHtml() {
  try {
    if (typeof _gcal === 'undefined' || !_gcal.enabled) return '';
    if (typeof _teamAccessSession === 'function' && _teamAccessSession()) return '';
    if (window._impersonating) return '';
    const st = _todoGcalChipState();
    if (!st.problem && !_todoGcalChipBusy) return '<span id="todo-gcal-chip" hidden></span>';
    const why = st.error ? `خطا در دریافت: ${st.error}` : `آخرین دریافت: ${st.when}`;
    const title = `Google Calendar (${st.acct || '—'}) · ${why} — برای دوباره امتحان کردن بزن`;
    return `<button class="btn btn-ghost btn-sm todo-archive-btn todo-gcal-chip${_todoGcalChipBusy ? ' busy' : ''}" id="todo-gcal-chip" onclick="_todoGcalChipImport()" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">🗓️<span class="todo-gcal-dot ${st.error ? 'error' : 'stale'}"></span></button>`;
  } catch (e) { return ''; }
}
function _todoGcalChipRefresh() {
  const el = document.getElementById('todo-gcal-chip');
  if (el) el.outerHTML = _todoGcalChipHtml();
}
let _todoGcalChipBusy = false;
async function _todoGcalChipImport() {
  if (_todoGcalChipBusy) return;
  _todoGcalChipBusy = true;
  const refresh = _todoGcalChipRefresh;
  refresh();
  const st = _todoGcalChipState();
  if (st.error) showToast('آخرین دریافت از Google Calendar خطا داد: ' + st.error + ' — دوباره امتحان می‌شود…', 'warning');
  else showToast('از Google Calendar ' + st.when + ' چیزی دریافت نشده — دوباره امتحان می‌شود…', 'warning');
  try { await _gcal.importEvents({ silent: false, forceAuth: true }); }
  catch (e) { showToast('خطا در دریافت از Google Calendar: ' + (e && e.message || e), 'error'); }
  finally { _todoGcalChipBusy = false; refresh(); }
}


function _openMyTodoReport() {
  _todoReportFilter.staffIds = [];
  openModal('📈 گزارش عملکرد خودم', _todoReportHtml(true), [], { size:'large' });
}


function _openStaffTodoReport(staffId) {
  const saved = _readStaffTodoReportState();
  const passed = staffId === undefined || staffId === null ? '' : String(staffId);
  _todoStaffReportId = passed || saved.staffId || _todoStaffFilter.staffId || 'all';
  if (_todoStaffReportId && _todoStaffReportId !== 'all') {
    _todoStaffFilter.staffId = _todoStaffReportId;
  }
  _todoReportFilter.range = saved.range || 'month';
  _todoReportFilter.view = saved.view || 'all';
  _todoReportFilter.cursor = saved.cursor || _todayJalaliStr();
  _todoReportFilter.openTick = null;
  _writeStaffTodoReportState();
  openModal('گزارش کارهای پرسنل', _todoReportForStaffHtml(_todoStaffReportId), [
    { label:'بستن', cls:'btn-ghost', action:'closeModal()' }
  ], { size:'large' });
}


function _openAddTodoForStaff(staffId) {
  if (!_todoCanCreateForStaff(staffId)) { showToast('برای تعریف چک‌لیست این پرسنل دسترسی نداری', 'error'); return; }
  _todoActiveTab = _todoCanOpenStaffTasksTab() ? 'staff' : 'mine';
  openAddTodo('', staffId);
}


function _quickStaffDateShortcut(kind) {
  const today = _todayJalaliStr();
  if (kind === 'today') return today;
  const [jy,jm,jd] = _jalaliParse(today);
  if (kind === 'tomorrow') return _formatJalali(..._addDays(jy,jm,jd,1));
  if (kind === 'week' || kind === 'nextweek') return _formatJalali(..._addDays(jy,jm,jd,7));
  if (kind === 'thisweek') {
    const [gy,gm,gd] = jalaliToGregorian(jy,jm,jd);
    const dow = new Date(gy, gm - 1, gd).getDay();
    const daysFromSaturday = (dow + 1) % 7;
    return _formatJalali(..._addDays(jy, jm, jd, 6 - daysFromSaturday));
  }
  return today;
}


function _setQuickStaffChecklistDate(kind) {
  const input = document.getElementById('quick-staff-date');
  if (!input) return;
  input.value = _quickStaffDateShortcut(kind);
  input.dataset.kind = kind;
  _refreshQuickStaffStepUi();
}


function _quickStaffTimeValue() {
  return (document.getElementById('quick-staff-time')?.value || '').trim();
}


function _quickStaffDateChipText() {
  const input = document.getElementById('quick-staff-date');
  const date = (input?.value || '').trim() || _todayJalaliStr();
  const kind = input?.dataset.kind || '';
  const today = _todayJalaliStr();
  const tomorrow = _quickStaffDateShortcut('tomorrow');
  let label = date;
  if (date === today) label = 'امروز';
  else if (date === tomorrow) label = 'فردا';
  else if (kind === 'thisweek') label = 'این هفته';
  else if (kind === 'week' || kind === 'nextweek') label = 'هفته بعد';
  const time = _quickStaffTimeValue();
  if (time) label += '، ' + fa(time);
  return 'تاریخ: ' + label;
}


function _quickStaffRemindLabel(val) {
  const map = {
    '0': 'خاموش',
    '5': '۵ دقیقه قبل',
    '10': '۱۰ دقیقه قبل',
    '15': '۱۵ دقیقه قبل',
    '30': '۳۰ دقیقه قبل',
    '60': '۱ ساعت قبل',
    '120': '۲ ساعت قبل',
    '1440': '۱ روز قبل',
  };
  return map[String(val || '0')] || 'خاموش';
}


function _quickStaffRepeatLabel(val) {
  const map = {
    none: 'بدون تکرار',
    daily: 'روزانه',
    weekly: 'هفتگی',
    monthly: 'ماهانه',
    every2days: 'سفارشی',
  };
  return map[val || 'none'] || 'بدون تکرار';
}


function _refreshQuickStaffStepUi() {
  const form = document.getElementById('quick-staff-quick-form');
  const dateBtn = document.getElementById('qss-date-btn');
  const timeBtn = document.getElementById('qss-time-btn');
  const repeatBtn = document.getElementById('qss-repeat-btn');
  const remindBtn = document.getElementById('qss-remind-btn');
  const time = _quickStaffTimeValue();
  if (form) form.classList.toggle('has-time', !!time);
  if (dateBtn) dateBtn.textContent = _quickStaffDateChipText();
  if (timeBtn) timeBtn.textContent = time ? ('ساعت: ' + fa(time)) : 'ساعت: ندارد';
  const repeat = document.getElementById('quick-staff-repeat')?.value || 'none';
  if (repeatBtn) repeatBtn.innerHTML = `<span>تکرار: ${_quickStaffRepeatLabel(repeat)}</span><span class="qss-caret">›</span>`;
  if (remindBtn) {
    remindBtn.hidden = !time;
    const remind = document.getElementById('quick-staff-remind')?.value || '0';
    remindBtn.innerHTML = `<span>یادآوری: ${_quickStaffRemindLabel(remind)}</span><span class="qss-caret">›</span>`;
  }
}


function _closeQuickPickSheet() {
  document.getElementById('qss-pick-sheet')?.remove();
}


function _openQuickPickSheet(title, options, selected, onSelect) {
  _closeQuickPickSheet();
  const overlay = document.createElement('div');
  overlay.id = 'qss-pick-sheet';
  overlay.className = 'bottom-sheet-overlay open qss-sheet-overlay';
  overlay.onclick = (e) => { if (e.target === overlay) _closeQuickPickSheet(); };
  overlay.innerHTML = `<div class="bottom-sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
    <div class="bottom-sheet-handle"></div>
    <div class="bs-title">${escapeHtml(title)}</div>
    ${options.map(o => `<button type="button" class="bs-option${String(o.value) === String(selected) ? ' is-selected' : ''}" data-qss-val="${escapeHtml(String(o.value))}">
      <div><div class="bs-option-label">${escapeHtml(o.label)}</div>${o.desc ? `<div class="bs-option-desc">${escapeHtml(o.desc)}</div>` : ''}</div>
    </button>`).join('')}
  </div>`;
  overlay.querySelectorAll('[data-qss-val]').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const val = btn.getAttribute('data-qss-val');
      _closeQuickPickSheet();
      onSelect(val);
    };
  });
  document.body.appendChild(overlay);
}


function _openQuickStaffDateSheet() {
  const current = document.getElementById('quick-staff-date')?.dataset.kind || 'today';
  _openQuickPickSheet('تاریخ کار', [
    { value: 'today', label: 'امروز' },
    { value: 'tomorrow', label: 'فردا' },
    { value: 'thisweek', label: 'این هفته' },
    { value: 'nextweek', label: 'هفته بعد' },
    { value: 'calendar', label: 'انتخاب از تقویم', desc: 'تاریخ دلخواه از تقویم' },
  ], current, (val) => {
    if (val === 'calendar') _openQuickStaffCalendar();
    else _setQuickStaffChecklistDate(val);
  });
}


function _openQuickStaffCalendar() {
  const input = document.getElementById('quick-staff-date');
  if (!input || typeof openDatePicker !== 'function') return;
  input.addEventListener('change', () => {
    input.dataset.kind = 'custom';
    _refreshQuickStaffStepUi();
  }, { once: true });
  openDatePicker(input);
}


function _openQuickStaffTimeSheet() {
  _closeQuickPickSheet();
  const current = _quickStaffTimeValue() || '09:00';
  const overlay = document.createElement('div');
  overlay.id = 'qss-pick-sheet';
  overlay.className = 'bottom-sheet-overlay open qss-sheet-overlay';
  overlay.onclick = (e) => { if (e.target === overlay) _closeQuickPickSheet(); };
  overlay.innerHTML = `<div class="bottom-sheet" role="dialog" aria-modal="true" aria-label="ساعت انجام">
    <div class="bottom-sheet-handle"></div>
    <div class="bs-title">ساعت انجام</div>
    <input class="form-input qss-time-input" id="qss-time-picker" type="time" value="${current}" style="direction:ltr">
    <button type="button" class="btn btn-primary" id="qss-time-apply" style="width:100%;margin-top:12px">ثبت ساعت</button>
    <button type="button" class="btn btn-ghost" id="qss-time-clear" style="width:100%;margin-top:8px">بدون ساعت</button>
  </div>`;
  document.body.appendChild(overlay);
  overlay.querySelector('#qss-time-apply')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const val = overlay.querySelector('#qss-time-picker')?.value || '';
    const timeInput = document.getElementById('quick-staff-time');
    if (timeInput) timeInput.value = val;
    _closeQuickPickSheet();
    _refreshQuickStaffStepUi();
  });
  overlay.querySelector('#qss-time-clear')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const timeInput = document.getElementById('quick-staff-time');
    if (timeInput) timeInput.value = '';
    const remind = document.getElementById('quick-staff-remind');
    if (remind) remind.value = '0';
    _closeQuickPickSheet();
    _refreshQuickStaffStepUi();
  });
  setTimeout(() => overlay.querySelector('#qss-time-picker')?.focus(), 50);
}


function _openQuickStaffRepeatSheet() {
  const current = document.getElementById('quick-staff-repeat')?.value || 'none';
  _openQuickPickSheet('تکرار', [
    { value: 'none', label: 'بدون تکرار' },
    { value: 'daily', label: 'روزانه' },
    { value: 'weekly', label: 'هفتگی' },
    { value: 'monthly', label: 'ماهانه' },
    { value: 'every2days', label: 'سفارشی', desc: 'یک‌روزدرمیان' },
  ], current, (val) => {
    const sel = document.getElementById('quick-staff-repeat');
    if (sel) sel.value = val;
    _refreshQuickStaffStepUi();
  });
}


function _openQuickStaffRemindSheet() {
  if (!_quickStaffTimeValue()) return;
  const current = document.getElementById('quick-staff-remind')?.value || '0';
  _openQuickPickSheet('یادآوری', [
    { value: '0', label: 'بدون یادآوری' },
    { value: '5', label: '۵ دقیقه قبل' },
    { value: '10', label: '۱۰ دقیقه قبل' },
    { value: '15', label: '۱۵ دقیقه قبل' },
    { value: '30', label: '۳۰ دقیقه قبل' },
    { value: '60', label: '۱ ساعت قبل' },
    { value: '120', label: '۲ ساعت قبل' },
    { value: '1440', label: '۱ روز قبل' },
  ], current, (val) => {
    const sel = document.getElementById('quick-staff-remind');
    if (sel) sel.value = val;
    _refreshQuickStaffStepUi();
  });
}


function _openQuickStaffChecklist(staffId) {
  if (!_todoCanCreateForStaff(staffId)) { showToast('برای تعریف چک‌لیست این پرسنل دسترسی نداری', 'error'); return; }
  const staff = (_db.staff || []).find(s => staffIsPersonnel(s) && String(s.id) === String(staffId));
  if (!staff) { showToast('پرسنل پیدا نشد', 'error'); return; }
  const today = _todayJalaliStr();
  openModal('چک‌لیست سریع', `
    <div id="quick-staff-quick-form">
    <div style="background:rgba(124,106,247,.10);border:1px solid rgba(124,106,247,.22);border-radius:12px;padding:12px;margin-bottom:12px">
      <div style="font-size:13px;font-weight:900;color:var(--text);margin-bottom:4px">${escapeHtml(_todoStaffName(staff))}</div>
      <div class="tp-desc" style="font-size:11px;color:var(--text3);line-height:1.8">هر خط یک کار جدا می‌شود. دسترسی پیش‌فرض: فقط مسئول انجام.</div>
    </div>
    <div class="form-group full">
      <label class="form-label">عنوان کار</label>
      <textarea class="form-input" id="quick-staff-titles" rows="6" autofocus onkeydown="_tpOnCtrlEnter1(event,'_saveQuickStaffChecklist','${staff.id}')" placeholder="نوشتن عنوان... هر خط یک کار جدا"></textarea>
      <div class="quick-staff-title-hint" style="font-size:10px;color:var(--text3);margin-top:5px">برای ذخیره سریع می‌توانی Ctrl+Enter بزنی.</div>
    </div>
    <div class="quick-staff-step">
      <div class="qss-label">تاریخ و زمان</div>
      <button type="button" class="qss-chip" id="qss-date-btn" onclick="_openQuickStaffDateSheet()">تاریخ: امروز</button>
      <button type="button" class="qss-chip" id="qss-time-btn" onclick="_openQuickStaffTimeSheet()">ساعت: ندارد</button>
      <div class="qss-label">گزینه‌های بیشتر</div>
      <button type="button" class="qss-row" id="qss-repeat-btn" onclick="_openQuickStaffRepeatSheet()"><span>تکرار: بدون تکرار</span><span class="qss-caret">›</span></button>
      <button type="button" class="qss-row" id="qss-remind-btn" hidden onclick="_openQuickStaffRemindSheet()"><span>یادآوری: خاموش</span><span class="qss-caret">›</span></button>
    </div>
    <div class="quick-staff-schedule-grid">
      <div class="form-group">
        <label class="form-label">تاریخ</label>
        <div class="quick-staff-date-row">
          <input class="form-input jdate" id="quick-staff-date" value="${today}" data-kind="today">
          <button type="button" class="btn btn-ghost btn-sm" onclick="_setQuickStaffChecklistDate('today')">امروز</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_setQuickStaffChecklistDate('tomorrow')">فردا</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_setQuickStaffChecklistDate('week')">هفته دیگر</button>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">⏰ ساعت انجام</label>
        <input class="form-input" id="quick-staff-time" type="time" style="direction:ltr">
      </div>
      <div class="form-group">
        <label class="form-label">🔔 یادآوری</label>
        <select class="form-input" id="quick-staff-remind">
          <option value="0" selected>بدون یادآوری</option>
          <option value="5">۵ دقیقه قبل</option>
          <option value="10">۱۰ دقیقه قبل</option>
          <option value="15">۱۵ دقیقه قبل</option>
          <option value="30">۳۰ دقیقه قبل</option>
          <option value="60">۱ ساعت قبل</option>
          <option value="120">۲ ساعت قبل</option>
          <option value="1440">۱ روز قبل</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">🔁 تکرار</label>
        <select class="form-input" id="quick-staff-repeat">
          <option value="none">بدون تکرار</option>
          <option value="daily">روزانه</option>
          <option value="every2days">یک‌روزدرمیان</option>
          <option value="weekly">هفتگی</option>
          <option value="monthly">ماهانه</option>
        </select>
      </div>
    </div>
    <label style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px;color:var(--text2);cursor:pointer">
      <input type="checkbox" id="quick-staff-report" style="width:16px;height:16px;accent-color:var(--accent)">
      برای تکمیل، گزارش بخواهد
    </label>
    <div id="quick-staff-notif-status" class="quick-staff-notif" style="font-size:11px;padding:6px 10px;border-radius:6px;margin-top:8px;
      background:${('Notification' in window && Notification.permission==='granted')?'rgba(62,207,142,.1)':'rgba(251,191,36,.1)'};
      color:${('Notification' in window && Notification.permission==='granted')?'var(--green)':'var(--amber)'}">
      ${('Notification' in window && Notification.permission==='granted')
        ? '🔔 نوتیفیکیشن فعال است — در زمان مقرر یادآوری دریافت می‌کنید'
        : '⚠️ برای یادآوری باید اجازه نوتیفیکیشن بدهی'}
    </div>
    </div>
  `, [
    { label:'ذخیره سریع', cls:'btn-primary', action:`_saveQuickStaffChecklist('${staff.id}')` },
    { label:'فرم کامل', cls:'btn-ghost', action:`closeModal();_openAddTodoForStaff('${staff.id}')` },
    { label:'انصراف', cls:'btn-ghost', action:'closeModal()' },
  ]);
  setTimeout(() => { initDatePickers(); document.getElementById('quick-staff-titles')?.focus(); _refreshQuickStaffStepUi(); }, 50);
}


async function _saveQuickStaffChecklist(staffId) {
  _todosInit();
  const staff = (_db.staff || []).find(s => staffIsPersonnel(s) && String(s.id) === String(staffId));
  if (!staff) { showToast('پرسنل پیدا نشد', 'error'); return; }
  if (!_todoCanCreateForStaff(staffId)) { showToast('برای ساخت این چک‌لیست دسترسی نداری', 'error'); return; }
  const rawTitles = (document.getElementById('quick-staff-titles')?.value || '')
    .split(/\r?\n/)
    .map(x => x.trim())
    .filter(Boolean);
  const titleSeen = new Set();
  const duplicateInputCount = rawTitles.length;
  const titles = rawTitles.filter(title => {
    const key = _todoNormalizedTitle(title);
    if (!key || titleSeen.has(key)) return false;
    titleSeen.add(key);
    return true;
  });
  if (!titles.length) { showToast('حداقل یک عنوان وارد کن', 'error'); return; }
  const dateJalali = document.getElementById('quick-staff-date')?.value.trim() || _todayJalaliStr();
  const time = document.getElementById('quick-staff-time')?.value || '';
  const remindMin = parseInt(document.getElementById('quick-staff-remind')?.value || '0');
  const repeat = document.getElementById('quick-staff-repeat')?.value || 'none';
  if (remindMin > 0 && !time) {
    showToast('برای یادآوری باید ساعت انجام را وارد کنی', 'error');
    return;
  }
  if (remindMin > 0 && !(await _ensureReminderPushEnabled('quick-staff-notif-status'))) return;
  const priority = 'urgent';
  const requiresReport = document.getElementById('quick-staff-report')?.checked ? 'required' : 'none';
  const now = new Date().toISOString();
  const existingKeys = new Set((_db.todos || []).map(_todoDuplicateKey).filter(Boolean));
  let skipped = duplicateInputCount - titles.length;
  let created = 0;
  titles.forEach(title => {
    const duplicateKey = [String(staff.id), dateJalali, _todoNormalizedTitle(title)].join('|');
    if (existingKeys.has(duplicateKey)) { skipped++; return; }
    const id = _allocateTodoId();
    existingKeys.add(duplicateKey);
    created++;
    _db.todos.push({
      id, title, note:'', manager_note:'',
      assignee_id: staff.id,
      assignee_email: staff.email || '',
      visibility:'assignee',
      shared_with: [],
      requires_report: requiresReport,
      requires_attachment:'none',
      requires_signature:'none',
      requires_approval:false,
      ..._todoReviewerFields(staff.id),
      owner_id: _todoActiveOwnerId() || 'local-owner',
      created_by: _sbUser?.id || 'local-owner',
      created_by_name: _sbUser?.name || '',
      date_jalali: dateJalali,
      scheduled_date: dateJalali,
      scheduledDate: dateJalali,
      time,
      duration_min:0,
      repeat,
      weekdays:'',
      priority,
      category:'clients',
      goal_id:null,
      remind_min:remindMin,
      sync_gcal:false,
      gcal_event_id:null,
      gcal_calendar_id:null,
      done:false,
      done_at:null,
      completedAt:null,
      completed_at:null,
      archived:false,
      status:'pending',
      created_at: now,
      updated_at: now,
    });
    if (remindMin > 0 && time && dateJalali) {
      _scheduleTodoNotification(id, title, dateJalali, time, remindMin);
    }
  });
  if (!created) {
    showToast('همه آیتم‌ها تکراری بودند و چیزی اضافه نشد', 'warning');
    return;
  }
  _save();
  await _syncToServer();
  closeModal();
  showToast(`${fa(created)} کار برای ${_todoStaffName(staff)} ساخته شد${skipped ? `؛ ${fa(skipped)} تکراری اضافه نشد` : ''} ✓`, 'success');
  _todoActiveTab = _todoCanOpenStaffTasksTab() ? 'staff' : 'mine';
  _todoStaffFilter.staffId = String(staff.id);
  renderTodoList();
}


function _openQuickStaffChecklistFromFilter() {
  if (_todoStaffFilter.staffId && _todoStaffFilter.staffId !== 'all') {
    _openQuickStaffChecklist(_todoStaffFilter.staffId);
    return;
  }
  const rows = (_db.staff || []).filter(s => staffIsPersonnel(s) && s.is_active !== false && s.is_active !== 0);
  if (!rows.length) { showToast('اول یک پرسنل اضافه کن', 'error'); return; }
  openModal('انتخاب پرسنل', `
    <div class="form-group full">
      <label class="form-label">برای چه کسی چک‌لیست بسازم؟</label>
      <select class="form-input" id="quick-staff-pick">
        ${rows.map(s => `<option value="${s.id}">${escapeHtml(_todoStaffName(s))}</option>`).join('')}
      </select>
    </div>
  `, [
    { label:'ادامه', cls:'btn-primary', action:`_confirmQuickStaffPick()` },
    { label:'انصراف', cls:'btn-ghost', action:'closeModal()' },
  ]);
}


function _confirmQuickStaffPick() {
  try {
    const pick = document.getElementById('quick-staff-pick');
    const v = pick ? pick.value : '';
    if (!v) { showToast('یک پرسنل انتخاب کن', 'error'); return; }
    closeModal();
    const r = _openQuickStaffChecklist(v);
    if (r && typeof r.catch === 'function') {
      r.catch(err => {
        console.error('[quick-staff-pick]', err);
        showToast('خطا در باز کردن چک‌لیست؛ دوباره تلاش کن', 'error');
      });
    }
  } catch (err) {
    console.error('[quick-staff-pick]', err);
    showToast('خطا در باز کردن چک‌لیست؛ دوباره تلاش کن', 'error');
  }
}


// ── راهنمای پنجره‌ی کار جدید (۱۴۰۵/۰۹/۱۹) ──
// دکمه‌ی «؟» گوشه‌ی کادر؛ تا اولین باز شدن یک نقطه‌ی کوچک دارد. هر مثال با کلیک در کادر نوشته می‌شود.
function _tpQuickHelpKey() { return 'tp_quick_help_seen' + (typeof _sbUser !== 'undefined' && _sbUser?.id ? '_' + _sbUser.id : ''); }
function _tpQuickHelpSeen() { try { return localStorage.getItem(_tpQuickHelpKey()) === '1'; } catch (_) { return true; } }
var _TP_QHELP_EX = [
  'فردا ۱۰ صبح تماس با علی',
  'شنبه ۴ جلسه با تیم ۱ ساعت',
  'خرید: شیر، نان، ماست',
  'پیگیری پیش‌فاکتور @',
  'پرداخت قبض #شخصی !',
];
function _tpQuickHelpHtmlEn(touch, ex) {
  const row = (k, t, e) => `<div class="tp-qhelp-row" data-no-i18n><div class="tp-qhelp-k">${k}</div><div class="tp-qhelp-t">${t}${e ? '<div class="tp-qhelp-exs">' + e + '</div>' : ''}</div></div>`;
  return `<div class="tp-qhelp-head" data-no-i18n><b>How to add tasks quickly</b><button type="button" class="tp-qhelp-x" onclick="_tpQuickHelpToggle(false)" aria-label="Close">×</button></div>
    ${row('📅', 'Write the date and time in the text; the app understands it. «فردا ۱۰» means tomorrow at 10; 1–7 is read as afternoon.', ex(0) + ex(1))}
    ${row('↵', 'Each line is one task' + (touch ? '.' : ' (<kbd>Shift</kbd>+<kbd>Enter</kbd> for a new line).'), '')}
    ${row('☑', 'Shopping list: after «خرید:» separate items with «،», «-» or new lines; one task with subtasks is created.', ex(2))}
    ${row('<kbd>@</kbd>', 'Mention a <b>client</b> (linked to their file) or a <b>colleague</b> (becomes the assignee). Type a few letters after @ and pick from the list.', ex(3))}
    ${row('<kbd>#</kbd>', 'Category: <code>#شخصی</code> personal · <code>#کاری</code> work · <code>#مشتری</code> client · <code>#روتین</code> routine', '')}
    ${row('<kbd>!</kbd>', 'High priority; <code>!!</code> means urgent.', ex(4))}
    ${row('🕒', 'Free times for the next 7 days appear under the preview; tap one to set the date and time.', '')}
    ${row('↺', 'Type the first letters of an earlier task; suggestions appear' + (touch ? '. Tap to pick.' : ' and <kbd>Tab</kbd> picks the first.'), '')}
    ${touch ? '' : row('⌨', '<kbd>Enter</kbd> save · <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd> save &amp; next · <kbd>Esc</kbd> close', '')}
    <div class="tp-qhelp-foot" data-no-i18n>The category is detected automatically, and each category remembers the form, duration, reminder and Google Calendar choice of its last task.</div>`;
}
function _tpQuickHelpHtml() {
  const touch = _todoIsCoarsePointer();
  const ex = i => `<button type="button" class="tp-qhelp-ex" data-no-i18n onclick="_tpQuickHelpTry(${i})">${escapeHtml(_TP_QHELP_EX[i])}</button>`;
  if (_tpIsEn()) return _tpQuickHelpHtmlEn(touch, ex);
  const row = (k, t, e) => `<div class="tp-qhelp-row"><div class="tp-qhelp-k">${k}</div><div class="tp-qhelp-t">${t}${e ? '<div class="tp-qhelp-exs">' + e + '</div>' : ''}</div></div>`;
  return `<div class="tp-qhelp-head"><b>چطور سریع کار بنویسم؟</b><button type="button" class="tp-qhelp-x" onclick="_tpQuickHelpToggle(false)" aria-label="بستن راهنما">×</button></div>
    ${row('📅', 'تاریخ و ساعت را همان‌جا بنویس؛ برنامه خودش می‌فهمد. «فردا ۱۰» یعنی فردا ساعت ۱۰، و ۱ تا ۷ بعدازظهر حساب می‌شود.', ex(0) + ex(1))}
    ${row('↵', 'هر خط یک کار است' + (touch ? '.' : ' (<span dir="ltr"><kbd>Shift</kbd>+<kbd>Enter</kbd></span> خط بعد).'), '')}
    ${row('☑', 'لیست خرید: بعد از «خرید:» موارد را با «،» یا «-» یا هر کدام در یک خط بنویس؛ یک کار با چند ریزکار ساخته می‌شود.', ex(2))}
    ${row('<kbd>@</kbd>', 'صدا زدن <b>مشتری</b> (به پرونده‌اش وصل می‌شود) یا <b>همکار</b> (مسئول کار می‌شود). بعد از @ چند حرف از اسم را بنویس و از فهرست انتخاب کن.', ex(3))}
    ${row('<kbd>#</kbd>', 'انتخاب دسته: <code>#شخصی</code> <code>#کاری</code> <code>#مشتری</code> <code>#روتین</code>', '')}
    ${row('<kbd>!</kbd>', 'اولویت بالا؛ <code>!!</code> یعنی فوری.', ex(4))}
    ${row('🕒', 'ساعت‌های آزاد ۷ روز آینده زیر پیش‌نمایش می‌آید؛ روی یکی بزن تا تاریخ و ساعت کار گذاشته شود.', '')}
    ${row('↺', 'چند حرف اول کاری که قبلاً نوشته‌ای را بنویس؛ پیشنهادها زیر کادر می‌آیند' + (touch ? '. با لمس انتخاب کن.' : ' و <kbd>Tab</kbd> اولی را می‌گذارد.'), '')}
    ${touch ? '' : row('⌨', '<kbd>Enter</kbd> ذخیره · <span dir="ltr"><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd></span> ذخیره و کار بعدی · <kbd>Esc</kbd> بستن', '')}
    <div class="tp-qhelp-foot">دسته خودکار تشخیص داده می‌شود و هر دسته فرم، مدت، یادآوری و گوگل کلندرِ آخرین کارش را یادش می‌ماند. با تراشه‌های زیر کادر همیشه می‌توانی عوضش کنی.</div>`;
}
function _tpQuickHelpToggle(force) {
  const box = document.getElementById('tp-qhelp');
  const btn = document.getElementById('tp-qhelp-btn');
  if (!box) return;
  const open = typeof force === 'boolean' ? force : box.hidden;
  if (open) box.innerHTML = _tpQuickHelpHtml();
  box.hidden = !open;
  if (btn) { btn.setAttribute('aria-expanded', open ? 'true' : 'false'); btn.classList.toggle('is-on', open); btn.classList.remove('is-new'); }
  if (open) { try { localStorage.setItem(_tpQuickHelpKey(), '1'); } catch (_) {} }
}
function _tpQuickHelpTry(i) {
  const ta = document.getElementById('todo-quick');
  const text = _TP_QHELP_EX[i];
  if (!ta || !text) return;
  const cur = ta.value.replace(/\s+$/, '');
  ta.value = cur ? cur + '\n' + text : text;
  _tpQuickHelpToggle(false);
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

// ── پیشنهاد از کارهای قبلی (۱۴۰۵/۰۹/۱۹) ──
// آخرین کلمه‌های خط فعلی (بعد از «فردا ۱۰» و…) با شروع عنوان کارهای قبلی مقایسه می‌شود.
// ↓↑ انتخاب، Tab اولی را می‌گذارد، Enter فقط وقتی ردیفی انتخاب شده آن را می‌گذارد (وگرنه همان ذخیره است)، Esc بستن.
function _tpSuggestNorm(x) {
  return (typeof _tpSearchNormalize === 'function' ? _tpSearchNormalize(x) : String(x || '')).replace(/\s+/g, ' ').trim();
}
function _tpSuggestIndex() {
  const sig = (_db.todos || []).length;
  if (window._tpSuggestIdx && window._tpSuggestIdx.sig === sig) return window._tpSuggestIdx.list;
  const map = new Map();
  const todos = (_db.todos || []).slice(-3000);
  todos.forEach((t, i) => {
    if (!t || t.system || t.status === 'deleted' || t.deleted_at || t.snapshot) return;
    const title = String(t.title || '').replace(/\s+/g, ' ').trim();
    if (title.length < 3 || title.length > 90) return;
    const key = _tpSuggestNorm(title);
    const cur = map.get(key) || { title, key, n: 0, last: -1 };
    cur.n += 1;
    if (i >= cur.last) { cur.last = i; cur.title = title; }
    map.set(key, cur);
  });
  const list = [...map.values()];
  window._tpSuggestIdx = { sig, list };
  return list;
}
// خط فعلیِ تا مکان‌نما ← { lineStart, qStart, end, items }
function _tpSuggestFind() {
  const ta = document.getElementById('todo-quick');
  if (!ta || ta.selectionStart !== ta.selectionEnd) return null;
  const pos = ta.selectionStart;
  const after = ta.value.slice(pos);
  if (after && !/^\s*(\n|$)/.test(after)) return null; // فقط وقتی آخر خط تایپ می‌شود
  const lineStart = ta.value.lastIndexOf('\n', pos - 1) + 1;
  const line = ta.value.slice(lineStart, pos);
  if (/[@＠#＃!！]\S*$/.test(line)) return null;
  const words = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(line))) words.push({ s: m.index, w: m[0] });
  if (!words.length) return null;
  const list = _tpSuggestIndex();
  if (!list.length) return null;
  for (let k = Math.max(0, words.length - 5); k < words.length; k++) {
    const qStart = words[k].s;
    const q = _tpSuggestNorm(line.slice(qStart));
    if (q.length < 2) continue;
    const hits = list.filter(x => x.key.startsWith(q) && x.key !== q);
    if (hits.length) {
      hits.sort((a, b) => b.n - a.n || b.last - a.last);
      return { lineStart, qStart: lineStart + qStart, end: pos, items: hits.slice(0, 4) };
    }
  }
  return null;
}
function _tpSuggestInput() {
  const st = window._tpSuggest || (window._tpSuggest = {});
  if (window._tpMention && window._tpMention.open) { _tpSuggestClose(); return; }
  const f = _tpSuggestFind();
  if (!f) { _tpSuggestClose(); return; }
  Object.assign(st, f, { open: true, idx: -1 });
  _tpSuggestRender();
}
function _tpSuggestRender() {
  const st = window._tpSuggest;
  const ta = document.getElementById('todo-quick');
  if (!st || !ta) return;
  let box = document.getElementById('tp-suggest');
  if (!box) {
    box = document.createElement('div');
    box.id = 'tp-suggest';
    box.className = 'tp-mention tp-suggest';
    box.setAttribute('role', 'listbox');
    ta.insertAdjacentElement('afterend', box);
  }
  box.innerHTML = `<div class="tp-suggest-h">از کارهای قبلی · Tab</div>` + st.items.map((it, i) => `<button type="button" role="option" aria-selected="${i === st.idx}" class="tp-mention-row${i === st.idx ? ' is-on' : ''}" onmousedown="event.preventDefault()" onclick="_tpSuggestPick(${i})">
      <span class="tp-mention-ic">↺</span><span class="tp-mention-name">${escapeHtml(it.title)}</span>${it.n > 1 ? `<small>${fa(it.n)} بار</small>` : ''}
    </button>`).join('');
}
function _tpSuggestClose() {
  if (window._tpSuggest) window._tpSuggest.open = false;
  document.getElementById('tp-suggest')?.remove();
}
function _tpSuggestKeydown(e) {
  const st = window._tpSuggest;
  if (!st || !st.open || e.isComposing || (window._tpMention && window._tpMention.open)) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); e.stopImmediatePropagation();
    const n = st.items.length;
    st.idx = e.key === 'ArrowDown' ? (st.idx + 1) % n : (st.idx <= 0 ? n - 1 : st.idx - 1);
    _tpSuggestRender();
  } else if (e.key === 'Tab' && !e.shiftKey) {
    e.preventDefault(); e.stopImmediatePropagation();
    _tpSuggestPick(st.idx >= 0 ? st.idx : 0);
  } else if (e.key === 'Enter' && st.idx >= 0 && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault(); e.stopImmediatePropagation();
    _tpSuggestPick(st.idx);
  }
}
function _tpSuggestPick(i) {
  const st = window._tpSuggest;
  const it = st && st.items[i];
  const ta = document.getElementById('todo-quick');
  if (!it || !ta) return;
  ta.value = ta.value.slice(0, st.qStart) + it.title + ' ' + ta.value.slice(st.end).replace(/^ +/, '');
  const caret = st.qStart + it.title.length + 1;
  ta.setSelectionRange(caret, caret);
  _tpSuggestClose();
  _updateQuickTodoPreview();
  try { _tpQuickAutoGrow(); } catch (_) {}
  ta.focus();
}

// ── @ برای مشتری یا همکار (۱۴۰۵/۰۹/۱۹) ──
// «@فاط» ← فهرست کوچک زیر کادر. مشتری: اسم کاملش جای @ می‌نشیند و کار به پرونده‌اش وصل می‌شود.
// همکار: مسئول کار می‌شود و @ از متن پاک می‌شود. ↑↓ جابه‌جایی، Enter/Tab انتخاب، Esc بستن.
function _tpMentionQuery() {
  const ta = document.getElementById('todo-quick');
  if (!ta) return null;
  const pos = ta.selectionStart;
  const before = ta.value.slice(0, pos);
  const at = Math.max(before.lastIndexOf('@'), before.lastIndexOf('＠'));
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before[at - 1])) return null;
  const q = before.slice(at + 1);
  if (/\n/.test(q) || q.length > 30 || /\s{2}/.test(q)) return null;
  return { start: at, end: pos, q };
}
function _tpMentionMatches(q) {
  const out = [];
  const query = String(q || '').trim();
  const norm = x => (typeof _tpSearchNormalize === 'function' ? _tpSearchNormalize(x) : String(x || '').trim());
  const nq = norm(query);
  const asg = document.getElementById('todo-assignee');
  if (asg && !asg.disabled) {
    if (typeof _isTeamGuest === 'function' && _isTeamGuest() && (_teamPerm('todo_create_others') || _teamPerm('todo_manage_staff'))) {
      const ownerName = (typeof _todoEmployerLabel === 'function' && _todoEmployerLabel()) || 'مدیر';
      if (!nq || norm(ownerName).includes(nq) || norm('مدیر').includes(nq)) {
        out.push({ kind: 'owner', id: '__owner__', name: ownerName });
      }
    }
    (_db.staff || []).filter(s => typeof staffIsPersonnel === 'function' && staffIsPersonnel(s)).forEach(s => {
      const name = _todoStaffName(s);
      if (!nq || norm(name).includes(nq)) out.push({ kind: 'staff', id: String(s.id), name });
    });
  }
  const custs = (_db.students || []).filter(s => s && !s.deleted_at && (!query
    ? !s.archived
    : (typeof _tpPersonNameMatches === 'function' ? _tpPersonNameMatches(s, query) : _todoCustomerName(s).includes(query))));
  custs.slice(0, 8).forEach(s => out.push({ kind: 'customer', id: Number(s.id), name: _todoCustomerName(s), archived: !!s.archived }));
  // همکارها اول، بعد مشتری‌ها؛ حداکثر ۷ ردیف
  return out.slice(0, 7);
}
function _tpMentionInput() {
  const m = window._tpMention;
  if (!m) return;
  const q = _tpMentionQuery();
  if (!q) { _tpMentionClose(); return; }
  m.items = _tpMentionMatches(q.q);
  m.start = q.start;
  m.idx = 0;
  m.open = true;
  _tpMentionRender(q.q);
}
function _tpMentionRender(q) {
  const m = window._tpMention;
  let box = document.getElementById('tp-mention');
  const ta = document.getElementById('todo-quick');
  if (!ta) return;
  if (!box) {
    box = document.createElement('div');
    box.id = 'tp-mention';
    box.className = 'tp-mention';
    box.setAttribute('role', 'listbox');
    ta.insertAdjacentElement('afterend', box);
  }
  if (!m.items.length) {
    box.innerHTML = `<div class="tp-mention-empty">${String(q || '').trim() ? 'کسی با این اسم پیدا نشد' : 'اسم مشتری یا همکار را بنویس'}</div>`;
    return;
  }
  box.innerHTML = m.items.map((it, i) => `<button type="button" role="option" aria-selected="${i === m.idx}" class="tp-mention-row${i === m.idx ? ' is-on' : ''}" onmousedown="event.preventDefault()" onclick="_tpMentionPick(${i})">
      <span class="tp-mention-ic">${it.kind === 'owner' ? '👑' : (it.kind === 'staff' ? '🧑‍💼' : '👤')}</span><span class="tp-mention-name">${escapeHtml(it.name)}</span><small>${it.kind === 'owner' ? 'مدیر' : (it.kind === 'staff' ? 'مسئول' : (it.archived ? 'بایگانی' : 'مشتری'))}</small>
    </button>`).join('');
}
function _tpMentionClose() {
  const m = window._tpMention;
  if (m) m.open = false;
  document.getElementById('tp-mention')?.remove();
}
function _tpMentionKeydown(e) {
  const m = window._tpMention;
  if (!m || !m.open || e.isComposing) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!m.items.length) return;
    e.preventDefault(); e.stopImmediatePropagation();
    m.idx = (m.idx + (e.key === 'ArrowDown' ? 1 : -1) + m.items.length) % m.items.length;
    _tpMentionRender();
  } else if ((e.key === 'Enter' || e.key === 'Tab') && !e.ctrlKey && !e.metaKey) {
    if (!m.items.length) { if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); _tpMentionClose(); } return; }
    e.preventDefault(); e.stopImmediatePropagation();
    _tpMentionPick(m.idx);
  }
}
function _tpMentionPick(i) {
  const m = window._tpMention;
  const it = m && m.items[i];
  const ta = document.getElementById('todo-quick');
  if (!it || !ta) return;
  const q = _tpMentionQuery();
  const start = q ? q.start : m.start;
  const end = q ? q.end : ta.selectionStart;
  const insert = it.kind === 'customer' ? it.name + ' ' : '';
  ta.value = ta.value.slice(0, start) + insert + ta.value.slice(end).replace(/^ +/, insert ? '' : '');
  const caret = start + insert.length;
  ta.setSelectionRange(caret, caret);
  _tpMentionClose();
  if (it.kind === 'customer') {
    _tpCustomerPickSet(it.id);
  } else {
    const asg = document.getElementById('todo-assignee');
    if (asg) { asg.value = it.id; asg.dispatchEvent(new Event('change', { bubbles: true })); }
    const vis = document.getElementById('todo-visibility');
    if (it.kind === 'owner') {
      if (vis && (!vis.value || vis.value === 'private' || vis.value === 'assignee')) vis.value = 'team';
      showToast('مسئول: 👑 ' + it.name + ' (مدیر)', 'success');
    } else {
      if (vis && vis.value === 'private') vis.value = 'assignee';
      showToast('مسئول: ' + it.name, 'success');
    }
  }
  _tpExtraSummary();
  _updateQuickTodoPreview();
  try { _tpQuickAutoGrow(); } catch (_) {}
  ta.focus();
}
function _tpQuickAutoGrow() {
  const ta = document.getElementById('todo-quick');
  if (!ta) return;
  ta.style.height = 'auto';
  ta.style.height = Math.min(Math.max(ta.scrollHeight + 2, 48), 200) + 'px';
}
function _tpQuickKeydown(e) {
  if (!e || e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return; // Shift+Enter: خط بعد · Ctrl+Enter: میان‌بر سراسری
  if (_todoIsCoarsePointer()) return; // روی موبایل Enter خط جدید است
  e.preventDefault();
  saveTodo();
}
function _tpIsEn() { try { return typeof META === 'object' && META && META.appLanguage === 'en'; } catch (_) { return false; } }
function _tpQuickPlaceholder() {
  if (_tpIsEn()) return _todoIsCoarsePointer()
    ? 'What needs doing? e.g. tomorrow 10am call Fatemeh\nOne task per line'
    : 'What needs doing? e.g. tomorrow 10am call Fatemeh\nEnter save · Shift+Enter new line · @ client or colleague · # category · ! important';
  return _todoIsCoarsePointer()
    ? 'چه کاری؟ مثلاً: فردا ۱۰ صبح تماس با فاطمه\nبرای چند کار، هر کار را در یک خط بنویس'
    : 'چه کاری؟ مثلاً: فردا ۱۰ صبح تماس با فاطمه\nEnter ذخیره · Shift+Enter خط بعد · @ مشتری یا همکار · # دسته · ! مهم';
}
function _tpInitUnifiedTodoModal() {
  const ta = document.getElementById('todo-quick');
  if (!ta || ta._tpUnified) return;
  ta._tpUnified = true;
  ta.placeholder = _tpQuickPlaceholder();
  ta.addEventListener('keydown', _tpMentionKeydown, true);
  ta.addEventListener('keydown', _tpSuggestKeydown, true);
  ta.addEventListener('keydown', _tpQuickKeydown);
  ta.addEventListener('input', _tpMentionInput);
  ta.addEventListener('input', _tpSuggestInput);
  ta.addEventListener('click', _tpMentionInput);
  ta.addEventListener('click', _tpSuggestInput);
  ta.addEventListener('blur', () => setTimeout(() => { _tpMentionClose(); _tpSuggestClose(); }, 180));
  window._tpMention = { open: false, items: [], idx: 0, start: -1 };
  window._tpSuggest = { open: false, items: [], idx: -1 };
  ta.addEventListener('input', _tpQuickAutoGrow);
  const _sendSync = () => ta.closest('.todo-quick-input')?.classList.toggle('has-text', !!ta.value.trim());
  ta.addEventListener('input', _sendSync);
  _sendSync();
  _tpQuickAutoGrow();
  _tpExtraSummary();
  setTimeout(() => {
    // اگر پیش‌نویس، مکان‌نما را به کادر دیگری از همین پنجره برگردانده، همان‌جا بماند
    const active = document.activeElement;
    if (!active?.matches?.('input, textarea') || !ta.closest('.modal-overlay')?.contains(active)) ta.focus();
  }, 30);
}


function _todoRangeBounds(range, from, to) {
  const today = _todayJalaliStr();
  const [jy,jm,jd] = _jalaliParse(today);
  if (range === 'today') return { from: today, to: today };
  if (range === 'week') {
    const [gy,gm,gd] = jalaliToGregorian(jy,jm,jd);
    const dow = new Date(gy,gm-1,gd).getDay();
    const daysFromSaturday = (dow + 1) % 7;
    const start = _addDays(jy,jm,jd,-daysFromSaturday);
    const end = _addDays(start[0],start[1],start[2],6);
    return { from:_formatJalali(...start), to:_formatJalali(...end) };
  }
  if (range === 'month') return _todoCalMonthBounds(_formatJalali(jy,jm,jd));
  if (range === 'year') return _todoCalYearBounds(_formatJalali(jy,jm,jd));
  return { from: from || today, to: to || today };
}


function _todoInRange(t, range, from, to) {
  const b = _todoRangeBounds(range, from, to);
  const key = _jalaliKey(_todoScheduledDate(t) || t.date_jalali || b.from);
  return key >= _jalaliKey(b.from) && key <= _jalaliKey(b.to);
}


function _todoPerf(tasks) {
  const todayKey = _jalaliToday();
  const planned = tasks.length;
  const done = tasks.filter(t => t.done && !_todoAwaitingReview(t)).length;
  const overdue = tasks.filter(t => !t.done && _todoScheduledDate(t) && _jalaliKey(_todoScheduledDate(t)) < todayKey).length;
  const late = tasks.filter(t => t.done && !_todoAwaitingReview(t) && _todoScheduledDate(t) && _todoDoneDayKey(t) > _jalaliKey(_todoScheduledDate(t))).length;
  const onTime = done - late;
  const activeDays = new Set(tasks
    .filter(t => t.done_at || t.completed_at)
    .map(t => _jalaliFromInstant(t.done_at || t.completed_at))
    .filter(Boolean)
    .map(parts => _formatJalali(...parts))).size;
  return {
    planned, done, pending: Math.max(0, planned - done), overdue, late,
    percent: planned ? Math.round(done / planned * 100) : 0,
    onTimePercent: done ? Math.round(onTime / done * 100) : 0,
    activeDays
  };
}


function _todoPerfCards(p) {
  const card = (label, value, color='var(--text)') => `<div style="background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:10px"><div style="font-size:10px;color:var(--text3);margin-bottom:5px">${label}</div><div style="font-size:18px;font-weight:900;color:${color}">${fa(value)}</div></div>`;
  return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin:10px 0">${[
    card('برنامه‌ریزی‌شده', p.planned, '#60a5fa'),
    card('انجام‌شده', p.done, 'var(--green)'),
    card('انجام‌نشده', p.pending, 'var(--amber)'),
    card('عقب‌افتاده', p.overdue, 'var(--red)'),
    card('با تأخیر', p.late, '#f97316'),
    card('درصد انجام', p.percent + '٪', 'var(--accent2)'),
    card('به‌موقع', p.onTimePercent + '٪', 'var(--green)'),
    card('روزهای فعال', p.activeDays, '#f472b6')
  ].join('')}</div>`;
}


function _todoIsCoarsePointer() {
  try {
    return !!(window.matchMedia?.('(pointer: coarse)')?.matches || /Android|iPhone|iPad/i.test(navigator.userAgent || ''));
  } catch (e) {
    return false;
  }
}


function _todoStaffPeople() {
  return (_db.staff || []).filter(s => staffIsPersonnel(s) && s.is_active !== false && s.is_active !== 0);
}


function _todoStaffChipStats() {
  const todayKey = _jalaliKey(_todayJalaliStr());
  const tasks = (_db.todos || []).filter(t => _todoCanView(t) && !t.archived && (t.assignee_id || t.staff_id || t.assignee_email));
  return _todoStaffPeople().map(s => {
    const mine = tasks.filter(t => String(t.assignee_id || t.staff_id) === String(s.id));
    const todayOpen = mine.filter(t => {
      const scheduled = _todoScheduledDate(t);
      const key = scheduled ? _jalaliKey(scheduled) : todayKey;
      return !t.done && key === todayKey;
    }).length;
    const overdue = mine.filter(t => !t.done && _todoIsOverdue(t, todayKey)).length;
    return { s, todayOpen, overdue };
  });
}


function _todoStaffChipsHtml() {
  const selected = String(_todoStaffFilter.staffId || 'all');
  const stats = _todoStaffChipStats();
  const allOpen = stats.reduce((n, x) => n + x.todayOpen, 0);
  const allOverdue = stats.reduce((n, x) => n + x.overdue, 0);
  const chip = (id, label, openCount, overdueCount) => {
    const on = selected === String(id);
    const more = id !== 'all'
      ? `<button type="button" class="todo-staff-chip-more" onclick="_openTodoStaffPersonMenu('${id}')" aria-label="عملیات ${escapeHtml(label)}">⋮</button>`
      : '';
    return `<div class="todo-staff-chip-wrap${on ? ' on' : ''}">
      <button type="button" class="todo-staff-chip" onclick="_selectTodoStaffChip('${id}')">
        <b>${escapeHtml(label)}</b>
        <span>${fa(openCount)}</span>
        ${overdueCount ? `<i>${fa(overdueCount)}</i>` : ''}
      </button>
      ${more}
    </div>`;
  };
  if (!stats.length) {
    return `<div class="todo-staff-empty">پرسنلی ثبت نشده است.</div>`;
  }
  return chip('all', 'همه', allOpen, allOverdue) + stats.map(x => chip(x.s.id, _todoStaffName(x.s), x.todayOpen, x.overdue)).join('');
}


function _selectTodoStaffChip(staffId) {
  _todoStaffReportId = '';
  _todoStaffFilter.staffId = String(staffId || 'all');
  const chips = document.getElementById('todo-staff-chips');
  if (chips) chips.innerHTML = _todoStaffChipsHtml();
  _renderTodoStaffFilteredList();
}


function _openTodoStaffPersonMenu(staffId) {
  const staff = (_db.staff || []).find(s => staffIsPersonnel(s) && String(s.id) === String(staffId));
  if (!staff) { showToast('پرسنل پیدا نشد', 'error'); return; }
  const canCreate = _todoCanCreateForStaff(staffId);
  openModal(escapeHtml(_todoStaffName(staff)), `
    <div class="todo-staff-person-menu">
      ${canCreate ? `<button type="button" class="btn btn-primary" onclick="closeModal();_openQuickStaffChecklist('${staffId}')">+ کار سریع</button>
      <button type="button" class="btn btn-ghost" onclick="closeModal();_openAddTodoForStaff('${staffId}')">فرم کامل</button>` : ''}
      <button type="button" class="btn btn-ghost" onclick="closeModal();_openStaffInstructions('${staffId}')">دستورالعمل‌ها</button>
      <button type="button" class="btn btn-ghost" onclick="closeModal();_openStaffTodoReport('${staffId}')">گزارش عملکرد</button>
    </div>
  `, [{ label:'بستن', cls:'btn-ghost', action:'closeModal()' }]);
}


// ── «مرور تیم» ────────────────────────────────────────────────────────────────
// یک صفحه برای مدیر: چه چیزی منتظر اوست، چه چیزی دست همکار است، چه برگشته، عقب مانده یا تمام شده.
let _teamReview = {
  view: (() => { try { return localStorage.getItem('tp_todo_staff_view') === 'review' ? 'review' : 'list'; } catch (e) { return 'list'; } })(),
  range: 'week', open: { peer: true, returned: true, overdue: true, done: false }, more: {}, loading: false,
};

function _teamReviewSince() {
  if (_teamReview.range === 'today') { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
  return Date.now() - (_teamReview.range === 'month' ? 30 : 7) * 86400000;
}

function _teamReviewStaffId(t) {
  return String(t.assignee_id || t.staff_id || '');
}

// هر کار فقط در یک دسته می‌آید تا جمع عددها درست بماند.
function _teamReviewGroups(staffId = 'all') {
  const todayKey = _jalaliToday();
  const since = _teamReviewSince();
  const groups = { action: [], peer: [], returned: [], overdue: [], done: [] };
  const doneRows = [];
  _todoStaffReportSource(staffId).forEach(t => {
    if (_todoAwaitingReview(t)) {
      const mine = _todoCanDecideReview(t) && (_isTeamGuest() || t.status === 'pending_approval' || _todoReviewLate(t));
      groups[mine ? 'action' : 'peer'].push(t);
    } else if (t.done) {
      if ((Date.parse(t.done_at || t.completed_at || '') || 0) >= since) doneRows.push(t);
    } else if (!t.archived) {
      if (t.return_reason) groups.returned.push(t);
      else if (_todoIsOverdue(t, todayKey)) groups.overdue.push(t);
    }
  });
  groups.done = _uniqueTodoStaffDoneItems(doneRows);
  const time = key => (a, b) => String(a[key] || '').localeCompare(String(b[key] || ''));
  groups.action.sort(time('done_at'));
  groups.peer.sort(time('done_at'));
  groups.returned.sort(time('returned_at'));
  groups.overdue.sort((a, b) => _jalaliKey(_todoScheduledDate(a)) - _jalaliKey(_todoScheduledDate(b)));
  groups.done.sort((a, b) => time('done_at')(b, a));
  return groups;
}

// «به‌موقع»: تیک در همان روز موعد یا زودتر. «بار اول»: از کارهای بررسی‌شده، چند درصد بدون برگشت تأیید شد.
function _teamReviewQuality(done) {
  const dated = done.filter(t => _todoScheduledDate(t) && _todoDoneDayKey(t));
  const onTime = dated.filter(t => _todoDoneDayKey(t) <= _jalaliKey(_todoScheduledDate(t))).length;
  const checked = done.filter(t => t.reviewed_at || t.approved_at);
  const first = checked.filter(t => !(Number(t.return_count) > 0)).length;
  return {
    onTime: dated.length ? Math.round(onTime / dated.length * 100) : null,
    first: checked.length ? Math.round(first / checked.length * 100) : null,
  };
}

function _teamReviewRowHtml(t, kind) {
  const scheduled = _todoScheduledDate(t);
  const open = !t.done && _todoCanEdit(t) ? `openEditTodo(${Number(t.id)})` : `_openTodoReadonly(${Number(t.id)})`;
  const answers = Array.isArray(t.completion_answers) ? t.completion_answers : [];
  const note = kind === 'peer' ? `<span style="color:var(--amber)">⏳ ${_todoStatusLabel(t)}</span>`
    : kind === 'action' && t.status === 'pending_review' ? `<span style="color:var(--amber)">بیش از یک روز منتظر ${escapeHtml(_todoReviewerName(t))} مانده</span>`
    : kind === 'overdue' ? `<span style="color:var(--red)">${_tpTodoDaysAgoLabel(scheduled)}</span>`
    : t.reviewed_at ? `<span style="color:var(--green)">✓ تأیید ${escapeHtml(t.reviewed_by_name || _todoReviewerName(t))}</span>`
    : t.approved_at ? '<span style="color:var(--green)">✓ تأیید مدیر</span>' : '';
  const meta = [scheduled ? `<span>${DateService.disp(scheduled)}</span>` : '', note,
    Number(t.return_count) > 0 ? `<span>${fa(t.return_count)} بار برگشت</span>` : ''].filter(Boolean).join(' · ');
  return `<div class="tp-review-item" data-team-review="${Number(t.id)}">
    <button type="button" class="tp-review-title" onclick="${open}">${escapeHtml(t.title || 'بدون عنوان')}</button>
    <div class="tp-review-meta">${meta}</div>
    ${t.done && t.staff_report ? `<div class="tp-review-report" data-no-i18n>${escapeHtml(t.staff_report)}</div>` : ''}
    ${t.done && answers.length ? `<div class="tp-review-meta">📋 ${fa(answers.filter(a => a.checked).length)}/${fa(answers.length)}</div>` : ''}
    ${t.done ? _todoAttachmentsHtml(t) + _todoSignatureHtml(t) : ''}
    ${_todoReturnNoteHtml(t)}
    ${_todoReviewButtonsHtml(t)}
  </div>`;
}

function _teamReviewSectionHtml(kind, title, items, emptyText = '') {
  if (!items.length && !emptyText) return '';
  const limit = _teamReview.more[kind] || 20;
  const shown = items.slice(0, limit);
  const byPerson = new Map();
  shown.forEach(t => {
    const name = _todoAssigneeLabel(t) || 'پرسنل';
    if (!byPerson.has(name)) byPerson.set(name, []);
    byPerson.get(name).push(t);
  });
  const all = String(_todoStaffFilter.staffId || 'all') === 'all';
  const rows = [...byPerson].map(([name, list]) =>
    `${all ? `<div class="tp-team-person">👤 <span>${escapeHtml(name)}</span></div>` : ''}${list.map(t => _teamReviewRowHtml(t, kind)).join('')}`).join('');
  const more = items.length > limit
    ? `<button type="button" class="btn btn-ghost btn-sm" style="width:100%;margin-top:8px" onclick="_teamReviewMore('${kind}')">نمایش ${fa(items.length - limit)} کار دیگر</button>` : '';
  const head = `<b>${title}</b><span class="tp-team-count">${fa(items.length)}</span>`;
  const body = rows ? rows + more : `<div class="tp-review-meta" style="padding-block:8px">${emptyText}</div>`;
  if (kind === 'action') return `<section class="tp-team-sec is-action"><div class="tp-team-head">${head}</div>${body}</section>`;
  return `<details class="tp-team-sec is-${kind}" ${_teamReview.open[kind] ? 'open' : ''} ontoggle="_teamReviewToggle('${kind}',this.open)"><summary class="tp-team-head">${head}</summary>${body}</details>`;
}

function _teamReviewPeopleHtml() {
  const all = _teamReviewGroups('all');
  const people = _todoStaffPeople();
  if (!people.length) return '';
  const count = (key, id) => all[key].filter(t => _teamReviewStaffId(t) === id).length;
  const cell = (label, value, color) => `<span class="tp-team-num"><b style="${value === '—' || value === fa(0) ? '' : `color:var(--${color})`}">${value}</b><i>${label}</i></span>`;
  return `<div class="tp-team-people">${people.map(s => {
    const id = String(s.id);
    const q = _teamReviewQuality(all.done.filter(t => _teamReviewStaffId(t) === id));
    return `<button type="button" class="tp-team-card" onclick="_selectTodoStaffChip('${escapeHtml(id)}')">
      <strong>${escapeHtml(_todoStaffName(s))}</strong>
      <span class="tp-team-nums">${cell('منتظر تأیید', fa(count('action', id) + count('peer', id)), 'amber')}${cell('برگشت‌خورده', fa(count('returned', id)), 'amber')}${cell('عقب‌افتاده', fa(count('overdue', id)), 'red')}${cell('تمام‌شده', fa(count('done', id)), 'green')}${cell('به‌موقع', q.onTime == null ? '—' : fa(q.onTime) + '٪', 'text')}${cell('تأیید بار اول', q.first == null ? '—' : fa(q.first) + '٪', 'text')}</span>
    </button>`;
  }).join('')}</div>`;
}

function _teamReviewHtml() {
  const staffId = String(_todoStaffFilter.staffId || 'all');
  const g = _teamReviewGroups(staffId);
  const range = (key, label) => `<button type="button" class="${_teamReview.range === key ? 'on' : ''}" aria-pressed="${_teamReview.range === key}" onclick="_setTeamReviewRange('${key}')">${label}</button>`;
  const q = staffId === 'all' ? null : _teamReviewQuality(g.done);
  return `${_teamReviewSectionHtml('action', 'نیاز به اقدام شما', g.action, 'فعلاً چیزی منتظر شما نیست ✓')}
    <div class="tp-team-range">${range('today', 'امروز')}${range('week', '۷ روز اخیر')}${range('month', '۳۰ روز اخیر')}</div>
    ${_teamReview.loading ? '<div class="tp-review-meta" role="status">در حال آوردن کارهای قبلی…</div>' : ''}
    ${staffId === 'all' ? _teamReviewPeopleHtml() : `<div class="tp-review-meta" style="margin-block-end:8px">${[
      `<span>${fa(g.done.length)} کار تمام‌شده</span>`, q.onTime == null ? '' : `<span>${fa(q.onTime)}٪ به‌موقع</span>`, q.first == null ? '' : `<span>${fa(q.first)}٪ تأیید بار اول</span>`].filter(Boolean).join(' · ')}</div>`}
    ${_teamReviewSectionHtml('peer', _isTeamGuest() ? 'منتظر تأیید دیگران' : 'منتظر بررسی همکار', g.peer)}
    ${_teamReviewSectionHtml('returned', 'برگشت‌خورده', g.returned)}
    ${_teamReviewSectionHtml('overdue', 'عقب‌افتاده', g.overdue)}
    ${_teamReviewSectionHtml('done', 'تمام‌شده', g.done)}`;
}

function _teamReviewToggle(kind, open) {
  _teamReview.open[kind] = !!open;
}

function _teamReviewMore(kind) {
  _teamReview.more[kind] = (_teamReview.more[kind] || 20) + 50;
  _teamReviewPaint();
}

function _teamReviewPaint() {
  const box = document.getElementById('todo-staff-filtered-list');
  if (!box || _teamReview.view !== 'review') return;
  delete box.dataset.sig;
  _renderTodoStaffFilteredList();
}

function _setTeamReviewRange(range) {
  _teamReview.range = ['today', 'week', 'month'].includes(range) ? range : 'week';
  _teamReview.more = {};
  _teamReviewPaint();
  void _teamReviewLoadHistory();
}

function _setTodoStaffView(view) {
  _teamReview.view = view === 'review' ? 'review' : 'list';
  try { localStorage.setItem('tp_todo_staff_view', _teamReview.view); } catch (e) {}
  renderTodoList({ skipMaintenance: true });
}

// کارهای تمام‌شدهٔ روزهای قبل بایگانی شده‌اند و صفحه‌به‌صفحه (تازه‌ترین اول) از سرور می‌آیند.
async function _teamReviewLoadHistory() {
  if (_teamReview.loading || !_sbSession?.token || !navigator.onLine) return;
  const since = _teamReviewSince();
  const covered = () => {
    const state = _todoPagingState(true);
    if (state.done) return true;
    if (!state.cursor) return false;
    try {
      const at = JSON.parse(atob(String(state.cursor).replace(/-/g, '+').replace(/_/g, '/'))).u;
      return (Date.parse(at) || 0) < since;
    } catch (e) { return false; }
  };
  if (covered()) return;
  _teamReview.loading = true;
  _teamReviewPaint();
  try {
    for (let page = 0; page < 15 && !covered(); page++) if (!await _loadTodoPage(true)) break;
  } finally {
    _teamReview.loading = false;
    _teamReviewPaint();
  }
}

function _todoStaffBodyHtml() {
  return _teamReview.view === 'review' ? _teamReviewHtml() : _todoStaffFilteredListHtml();
}


function _todoStaffLiveSig() {
  return JSON.stringify({
    staff: _todoStaffFilter.staffId,
    range: _todoStaffFilter.range,
    status: _todoStaffFilter.status,
    view: _teamReview.view === 'review' ? [_teamReview.range, _teamReview.loading, _teamReview.more] : '',
    todos: (_db.todos || []).map(t => [
      t.id, t.done ? 1 : 0, t.archived ? 1 : 0, t.title || '', t.date_jalali || '',
      t.assignee_id || t.staff_id || '', t.main_today_rank || 0, t.updated_at || '', t.done_at || '', t.status || ''
    ])
  });
}


function _patchTodoStaffLive() {
  const list = document.getElementById('todo-staff-filtered-list');
  const chips = document.getElementById('todo-staff-chips');
  if (!list) {
    renderTodoList({ skipMaintenance: true });
    return;
  }
  const sig = _todoStaffLiveSig();
  if (list.dataset.sig === sig) return;
  list.dataset.sig = sig;
  list.innerHTML = _todoStaffBodyHtml();
  const reviewBox = document.getElementById('todo-review-box');
  if (reviewBox) reviewBox.innerHTML = _todoReviewBoxHtml();
  if (chips) chips.innerHTML = _todoStaffChipsHtml();
}


function _todoStaffDashboardHtml() {
  const range = _todoStaffFilter.range || 'today';
  const status = _todoStaffFilter.status || 'all';
  const listHtml = _todoStaffBodyHtml();
  const review = _teamReview.view === 'review';
  const waiting = _teamReviewGroups('all').action.length;
  if (review) setTimeout(_teamReviewLoadHistory, 0);
  return `${_todoTabsHtml()}<div class="todo-staff-lite">
    <div class="tp-team-switch">
      <button type="button" class="${review ? 'on' : ''}" aria-pressed="${review}" onclick="_setTodoStaffView('review')">مرور تیم${waiting ? ` <span class="tp-team-count">${fa(waiting)}</span>` : ''}</button>
      <button type="button" class="${review ? '' : 'on'}" aria-pressed="${!review}" onclick="_setTodoStaffView('list')">فهرست کارها</button>
    </div>
    <div class="todo-staff-lite-bar">
      <button type="button" class="btn btn-primary btn-sm" onclick="_openQuickStaffChecklistFromFilter()">+ کار پرسنل</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="_openStaffTodoReport('${String(_todoStaffFilter.staffId || 'all')}')">گزارش</button>
    </div>
    ${review ? '' : `<div id="todo-review-box">${_todoReviewBoxHtml()}</div>`}
    <div class="todo-staff-chips" id="todo-staff-chips">${_todoStaffChipsHtml()}</div>
    ${review ? '' : `<div class="todo-staff-filters">
      <select class="form-input" onchange="_tpTodoStaffField('range',this)">
        <option value="today" ${range==='today'?'selected':''}>امروز</option>
        <option value="week" ${range==='week'?'selected':''}>هفته</option>
        <option value="month" ${range==='month'?'selected':''}>ماه</option>
        <option value="year" ${range==='year'?'selected':''}>سال</option>
      </select>
      <select class="form-input" onchange="_tpTodoStaffField('status',this)">
        <option value="all" ${status==='all'?'selected':''}>همه وضعیت‌ها</option>
        <option value="open" ${status==='open'?'selected':''}>مانده</option>
        <option value="done" ${status==='done'?'selected':''}>انجام‌شده</option>
        <option value="overdue" ${status==='overdue'?'selected':''}>عقب‌افتاده</option>
      </select>
    </div>`}
    <div id="todo-staff-filtered-list">${listHtml}</div>
  </div>`;
}


function _todoStaffOverdueNoticeHtml(todayKey) {
  if (_isTeamGuest()) return '';
  const overdue = (_db.todos || [])
    .filter(t => _todoCanView(t) && !t.archived && !t.done && _todoIsStaffAssignedTask(t))
    .filter(t => _todoIsOverdue(t, todayKey));
  if (!overdue.length) return '';

  const grouped = new Map();
  overdue.forEach(t => {
    const key = String(t.assignee_id || t.staff_id || t.assignee_email || 'unknown');
    const label = _todoAssigneeLabel(t) || 'پرسنل بدون نام';
    const current = grouped.get(key) || { label, count: 0 };
    current.count++;
    grouped.set(key, current);
  });

  const people = [...grouped.values()].sort((a,b) => b.count - a.count || a.label.localeCompare(b.label));
  const names = people.slice(0, 2).map(x => x.label).join('، ');
  return `<button type="button" class="todo-staff-overdue-strip" onclick="_setTodoTab('staff')">${fa(overdue.length)} کار عقب‌افتاده${names ? ' · ' + escapeHtml(names) : ''}</button>`;
}


function _todoStaffDoneToday(t, todayKey = _jalaliToday()) {
  return !!t?.done && _todoIsDoneToday(t, todayKey);
}


function _todoStaffDoneUniqueKey(t) {
  const root = String(_todoRootId(t) || t?.id || '');
  const date = _todoScheduledDate(t) || '';
  const assignee = String(t?.assignee_id || t?.staff_id || t?.assignee_email || '').trim().toLowerCase();
  const title = _todoNormalizedTitle(t?.title);
  return [root, date, assignee, title].join('|');
}


function _uniqueTodoStaffDoneItems(items) {
  const seen = new Set();
  return (items || []).filter(t => {
    const key = _todoStaffDoneUniqueKey(t);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}


// ۱۴۰۵/۰۹/۲۰: شماره‌ی پشت‌سرهم اولویت امروز یک کار، بین کارهای امروز همان نفر (۰ یعنی شماره ندارد)
function _tpTodoPrioSeqOf(t) {
  const r = _parseMainTodayRank(t?.main_today_rank);
  if (!(r > 0)) return 0;
  const todayKey = _jalaliToday();
  const s = _todoScheduledDate(t);
  if (s && _jalaliKey(s) !== todayKey) return 0;
  const list = _todo135TodosForPerson(_todo135PersonKey(t), todayKey)
    .filter(x => _parseMainTodayRank(x.main_today_rank) > 0)
    .sort((a, b) => _parseMainTodayRank(a.main_today_rank) - _parseMainTodayRank(b.main_today_rank));
  const seen = [];
  list.forEach(x => { if (!seen.includes(String(x.id))) seen.push(String(x.id)); });
  const i = seen.indexOf(String(t.id));
  return i >= 0 ? i + 1 : 0;
}

function _todoStaffTaskRow(t, todayKey = _jalaliToday()) {
  const scheduled = _todoScheduledDate(t);
  const scheduledKey = scheduled ? _jalaliKey(scheduled) : 0;
  const isOverdue = !t.done && scheduledKey && scheduledKey < todayKey;
  const canEdit = _todoCanEdit(t);
  const canDelete = _todoCanDelete(t);
  const todoMenuId = `staff-todo-menu-${t.id}`;
  const deleteMenuItem = canDelete
    ? `<div class="row-menu-item" style="color:var(--red)" onclick="_deleteStaffTodoCompletely(${t.id})">🗑 حذف کامل</div>`
    : '';
  // ۱۴۰۵/۰۹/۲۰: برای کار امروز تاریخ نمی‌آید (زیر «امروز» است) و مدت هم نه (از ساعت شروع/پایان پیداست)
  const dateLabel = !scheduled ? 'بدون تاریخ' : (scheduledKey === todayKey ? '' : DateService.disp(scheduled));
  const _end = t.time ? _todoEndTime(t.time, _todoDurationMinutes(t)) : '';
  const timeLabel = t.time ? (t.time + (_end ? ' تا ' + _end : '')) : '';
  const showPerson = String(_todoStaffFilter.staffId || 'all') === 'all';
  const person = showPerson ? escapeHtml(_todoAssigneeLabel(t) || 'پرسنل') : '';
  const _seq = _tpTodoPrioSeqOf(t);
  const rankBadge = '';
  const subBadge = _todoSubtaskBadgeHtml(t) + _todoFormBadgeHtml(t) + _tpTravelChipHtml(t) + (t.sync_gcal ? _todoCalendarDeliveryHtml(t) : '');
  const meta = [person, dateLabel, timeLabel].filter(Boolean).join(' · ');
  return `<div data-todo-id="${t.id}" class="todo-row todo-row-lite${t.done ? ' is-done' : ''}${isOverdue ? ' is-overdue' : ''}${_tpTodoSubOpenId == t.id ? ' tp-sub-open' : ''}">
    <button data-todo-complete onpointerdown="_todoCompletePointerDown(event,${t.id})" onpointerup="_todoCompletePointerUp(event,${t.id})" onpointercancel="_todoCompletePointerCancel(event)" onclick="_todoCompleteClick(event,${t.id})" aria-pressed="${t.done ? 'true' : 'false'}" title="${t.done?'برداشتن تیک':'تیک انجام'}">
      ${t.done?'✓':''}
    </button>
    <div class="todo-row-body" onclick="${canEdit ? `openEditTodo(${t.id})` : `_openTodoReadonly(${t.id})`}">
      <span data-todo-title class="todo-row-title">${_seq ? `<span class="tp-prio-num" title="اولویت ${fa(_seq)} امروز">${fa(_seq)}</span> ` : ''}${escapeHtml(t.title || 'بدون عنوان')}</span>${subBadge}
      <span class="todo-row-sub">${meta}</span>
      ${_todoReviewChipHtml(t)}${_todoReturnNoteHtml(t)}
      ${_todoFeedbackHtml(t)}
    </div>
    <div class="row-menu" onclick="event.stopPropagation()">
      <button class="row-menu-btn todo-overdue-menu-btn" onclick="toggleRowMenu(event,'${todoMenuId}')" aria-label="عملیات کار">⋮</button>
      <div class="row-menu-panel" id="${todoMenuId}">
        ${canEdit && !t.done ? `<div class="row-menu-item" onclick="_tpTodoOpenSubAdd(${t.id})">➕ ریزکار جدید</div>` : ''}
        ${canEdit && !t.done && _seq ? `<div class="row-menu-item" onclick="_clearTodo135Slot(${t.id})">✕ حذف شماره اولویت</div>` : ''}
        ${canEdit && !t.done && !_seq && (!scheduledKey || scheduledKey === todayKey) ? `<div class="row-menu-item" onclick="_tpTodoGivePriority(${t.id})">🔢 شماره اولویت بده</div>` : ''}
        <div class="row-menu-item" onclick="_resolveTodoMenuAction(${t.id},'move_tomorrow')">↪ ببر به فردا</div>
        <div class="row-menu-item" onclick="_resolveTodoMenuAction(${t.id},'move_today')">↩ ببر به امروز</div>
        <div class="row-menu-item" onclick="_resolveTodoMenuAction(${t.id},'skip')">⏭ رد کردن این نوبت</div>
        ${deleteMenuItem}
      </div>
    </div>
    ${_todoSubtasksBlockHtml(t)}
  </div>`;
}


function _todoStaffFilteredListHtml() {
  const todayKey = _jalaliToday();
  const today = _todayJalaliStr();
  const todayParts = _jalaliParse(today);
  let tomorrowStr = '';
  try {
    const gToday = jalaliToGregorian(todayParts[0], todayParts[1], todayParts[2]);
    const tmDate = new Date(gToday[0], gToday[1]-1, gToday[2]+1);
    const tmJ = gregorianToJalali(tmDate.getFullYear(), tmDate.getMonth()+1, tmDate.getDate());
    tomorrowStr = _formatJalali(tmJ[0], tmJ[1], tmJ[2]);
  } catch(e) {}
  const tomorrowKey = tomorrowStr ? _jalaliKey(tomorrowStr) : 0;
  const todaySnapshots = (_db.todos || []).filter(t => _todoCanView(t) && t.archived && t._snapshot && _todoStaffDoneToday(t, todayKey));
  let list = [...(_db.todos || []).filter(t => _todoCanView(t) && !t.archived), ...todaySnapshots]
    .filter(t => t.assignee_id || t.staff_id || t.assignee_email);
  if (_todoStaffFilter.staffId !== 'all') list = list.filter(t => String(t.assignee_id || t.staff_id) === String(_todoStaffFilter.staffId));
  const todayMode = _todoStaffFilter.range === 'today';
  if (!todayMode) list = list.filter(t => _todoInRange(t, _todoStaffFilter.range, _todoStaffFilter.from, _todoStaffFilter.to));
  const statusAllows = (t) => {
    if (_todoStaffFilter.status === 'done') return !!t.done;
    if (_todoStaffFilter.status === 'open') return !t.done;
    if (_todoStaffFilter.status === 'overdue') return _todoIsOverdue(t, todayKey);
    return true;
  };
  list = list.filter(statusAllows);
  const sortByDateTime = (a,b) => {
    const ak = _jalaliKey(_todoScheduledDate(a) || today);
    const bk = _jalaliKey(_todoScheduledDate(b) || today);
    return ak - bk || _sortByTime(a,b);
  };
  const overdueItems = list.filter(t => _todoIsOverdue(t, todayKey)).sort(sortByDateTime);
  const todayItems = list.filter(t => {
    const scheduled = _todoScheduledDate(t);
    const key = scheduled ? _jalaliKey(scheduled) : 0;
    return !scheduled || key === todayKey;
  }).sort(_sortByTime);
  // ۱۴۰۵/۰۹/۲۰: جدول ۹ خانه‌ای ۱-۳-۵ از تب پرسنل هم حذف شد؛ شماره‌ی اولویت کنار خود کار است
  const staff135Html = '';
  const hideRankedToday = false;
  const _tpRk = t => (_tpTodoPrioSeqOf(t) || 99);
  const todayOpenItems = todayItems.filter(t => !t.done && !(hideRankedToday && _parseMainTodayRank(t.main_today_rank) > 0))
    .sort((a, b) => (_tpRk(a) - _tpRk(b)) || _sortByTime(a, b));
  const doneTodayAll = _uniqueTodoStaffDoneItems(list.filter(t => _todoStaffDoneToday(t, todayKey)))
    .sort((a,b) => new Date(b.done_at || b.completed_at || 0) - new Date(a.done_at || a.completed_at || 0));
  const pendingReviewToday = doneTodayAll.filter(t => t.status === 'pending_review' || t.review_status === 'pending');
  const doneTodayItems = doneTodayAll.filter(t => t.status !== 'pending_review' && t.review_status !== 'pending');
  const tomorrowItems = list.filter(t => !t.done && t.date_jalali && tomorrowKey && _jalaliKey(t.date_jalali) === tomorrowKey).sort(_sortByTime);
  const futureItems = list.filter(t => !t.done && t.date_jalali && _jalaliKey(t.date_jalali) > (tomorrowKey || todayKey)).sort(sortByDateTime);
  const noDateItems = list.filter(t => !t.done && !_todoScheduledDate(t)).sort(_sortByTime);
  const openItems = list.filter(t => !t.done).sort(sortByDateTime);
  const oldDoneItems = list.filter(t => t.done && !_todoStaffDoneToday(t, todayKey)).sort((a,b) => new Date(b.done_at || b.completed_at || 0) - new Date(a.done_at || a.completed_at || 0));
  const staffName = _todoStaffFilter.staffId !== 'all'
    ? _todoStaffName((_db.staff || []).find(s => String(s.id) === String(_todoStaffFilter.staffId)) || {})
    : 'همه پرسنل';
  const empty = '<div class="todo-staff-empty">موردی نیست.</div>';
  const block = (title, count, body, extraClass = '', always = false) => (count || always)
    ? `<section class="todo-staff-block ${extraClass}"><div class="todo-staff-block-head"><span>${title}</span><span>${fa(count)}</span></div>${body || empty}</section>`
    : '';
  const fold = (title, count, body) => count
    ? `<details class="todo-staff-block is-fold"><summary class="todo-staff-block-head"><span>${title}</span><span>${fa(count)}</span></summary>${body}</details>`
    : '';
  const rangeTitle = ({today:'امروز', week:'این هفته', month:'این ماه', year:'امسال', custom:'بازه دلخواه'})[_todoStaffFilter.range] || 'این بازه';
  const summary = `<div class="todo-staff-summary"><span>${escapeHtml(staffName)}</span><span>${fa(todayOpenItems.length)} مانده${pendingReviewToday.length ? ` · ${fa(pendingReviewToday.length)} منتظر تأیید` : ''} · ${fa(doneTodayItems.length)} تأییدشده</span></div>`;
  const rangeList = `${staff135Html}${summary}
    ${block('مانده', openItems.length, openItems.map(t => _todoStaffTaskRow(t, todayKey)).join('') || empty)}
    ${block('منتظر تأیید', pendingReviewToday.length, pendingReviewToday.map(t => _todoStaffTaskRow(t, todayKey)).join(''))}
    ${fold('انجام‌شده امروز', doneTodayItems.length, doneTodayItems.map(t => _todoStaffTaskRow(t, todayKey)).join(''))}
    ${oldDoneItems.length && _todoStaffFilter.status === 'done' ? fold('قدیمی‌تر', oldDoneItems.length, oldDoneItems.map(t => _todoStaffTaskRow(t, todayKey)).join('')) : ''}`;
  const todayLayout = `${staff135Html}${summary}
    ${overdueItems.some(t => _todoCanEdit(t)) ? `<div style="display:flex;justify-content:flex-end;margin-block:4px"><button type="button" class="btn btn-ghost btn-sm" onclick="_openResolveAllOverdueTodos('staff')">تعیین تکلیف عقب‌افتاده‌ها</button></div>` : ''}
    ${block('عقب‌افتاده', overdueItems.length, overdueItems.map(t => _todoStaffTaskRow(t, todayKey)).join(''), 'is-overdue')}
    ${block('امروز', todayOpenItems.length, todayOpenItems.map(t => _todoStaffTaskRow(t, todayKey)).join(''), '', true)}
    ${block('منتظر تأیید', pendingReviewToday.length, pendingReviewToday.map(t => _todoStaffTaskRow(t, todayKey)).join(''))}
    ${fold('انجام‌شده امروز', doneTodayItems.length, doneTodayItems.map(t => _todoStaffTaskRow(t, todayKey)).join(''))}
    ${fold('فردا', tomorrowItems.length, tomorrowItems.map(t => _todoStaffTaskRow(t, todayKey)).join(''))}
    ${fold('بعد', futureItems.length, futureItems.map(t => _todoStaffTaskRow(t, todayKey)).join(''))}
    ${fold('بدون تاریخ', noDateItems.length, noDateItems.map(t => _todoStaffTaskRow(t, todayKey)).join(''))}`;
  return todayMode ? todayLayout : `<div class="todo-staff-summary"><span>نمای ${rangeTitle}</span></div>${rangeList}`;
}


function _renderTodoStaffFilteredList() {
  const box = document.getElementById('todo-staff-filtered-list');
  if (!box) return;
  const html = _todoStaffBodyHtml();
  const sig = _todoStaffLiveSig();
  if (box.dataset.sig === sig) return;
  box.dataset.sig = sig;
  box.innerHTML = html;
}


function _openStaffTodoChecklist(staffId) {
  _todoStaffReportId = '';
  _todoStaffFilter.staffId = String(staffId);
  renderTodoList();
}


function _todoStaffReportStateKey() { return 'tp_staff_todo_report'; }

function _readStaffTodoReportState() {
  try { return JSON.parse(localStorage.getItem(_todoStaffReportStateKey()) || '{}') || {}; }
  catch (e) { return {}; }
}

function _writeStaffTodoReportState() {
  try {
    localStorage.setItem(_todoStaffReportStateKey(), JSON.stringify({
      staffId: _todoStaffReportId || 'all',
      range: _todoReportFilter.range || 'month',
      cursor: _todoReportFilter.cursor || _todayJalaliStr(),
      view: _todoReportFilter.view || 'all',
    }));
  } catch (e) {}
}

function _todoStaffReportCursorParts() {
  const raw = _todoReportFilter.cursor || _todayJalaliStr();
  const p = _jalaliParse(raw);
  if (p && p.length === 3 && p.every(n => Number.isFinite(n))) return p;
  return _jalaliParse(_todayJalaliStr());
}

function _todoStaffReportBoundsFromCursor(range, cursorParts) {
  const [jy, jm, jd] = cursorParts;
  const kind = range || 'month';
  if (kind === 'today') {
    const d = _formatJalali(jy, jm, jd);
    return { from: d, to: d };
  }
  if (kind === 'week') {
    const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
    const dow = new Date(gy, gm - 1, gd).getDay();
    const daysFromSaturday = (dow + 1) % 7;
    const start = _addDays(jy, jm, jd, -daysFromSaturday);
    const end = _addDays(start[0], start[1], start[2], 6);
    return { from: _formatJalali(...start), to: _formatJalali(...end) };
  }
  if (kind === 'month') return _todoCalMonthBounds(_formatJalali(jy, jm, jd || 1));
  if (kind === 'year') return _todoCalYearBounds(_formatJalali(jy, jm, jd || 1));
  return _todoRangeBounds(kind, _todoReportFilter.from, _todoReportFilter.to);
}

function _todoStaffReportBounds() {
  return _todoStaffReportBoundsFromCursor(_todoReportFilter.range || 'month', _todoStaffReportCursorParts());
}

function _todoStaffReportShiftedCursor(dir) {
  const range = _todoReportFilter.range || 'month';
  const [jy, jm, jd] = _todoStaffReportCursorParts();
  let next;
  if (range === 'today') next = _addDays(jy, jm, jd, dir);
  else if (range === 'week') next = _addDays(jy, jm, jd, dir * 7);
  else if (range === 'month') return _todoCalMonthBounds(_formatJalali(jy, jm, jd), dir).from;
  else if (range === 'year') return _todoCalYearBounds(_formatJalali(jy, jm, jd), dir).from;
  else next = _addDays(jy, jm, jd, dir);
  return _formatJalali(...next);
}

function _todoStaffReportCanShift(dir) {
  if (dir < 0) return true;
  const nextCursor = _todoStaffReportShiftedCursor(1);
  const nextBounds = _todoStaffReportBoundsFromCursor(_todoReportFilter.range || 'month', _jalaliParse(nextCursor));
  return _jalaliKey(nextBounds.from) <= _jalaliToday();
}

function _shiftStaffTodoReport(dir) {
  if (!_todoStaffReportCanShift(dir)) return;
  _todoReportFilter.cursor = _todoStaffReportShiftedCursor(dir);
  _todoReportFilter.openTick = null;
  _writeStaffTodoReportState();
  _tpRefreshStaffTodoReportModal();
}

function _setStaffTodoReportView(view) {
  _todoReportFilter.view = view || 'all';
  _writeStaffTodoReportState();
  _tpRefreshStaffTodoReportModal();
}

// ماه/سال گزارش به تقویم حساب (شمسی یا میلادی). تاریخ‌های ورودی/خروجی رشتهٔ شمسیِ ذخیره‌اند.
function _todoCalMonthBounds(dateStr, delta = 0) {
  const ym = DateService.shiftMonth(DateService.monthOf(dateStr) || DateService.currentMonth(), delta);
  const [from, to] = DateService.monthRange(ym);
  return { from, to };
}
function _todoCalYearBounds(dateStr, delta = 0) {
  const y = (DateService.monthOf(dateStr) || DateService.currentMonth()).y + delta;
  return { from: DateService.monthRange({ y, m: 1 })[0], to: DateService.monthRange({ y, m: 12 })[1] };
}
function _todoStaffReportPeriodTitle(bounds, range) {
  const mo = DateService.monthOf(bounds.from) || DateService.currentMonth();
  if (range === 'today') return DateService.disp(bounds.from);
  if (range === 'week') return `${DateService.disp(bounds.from)} تا ${DateService.disp(bounds.to)}`;
  if (range === 'month') return DateService.monthLabel(mo);
  if (range === 'year') return fa(mo.y);
  return `${DateService.disp(bounds.from)} تا ${DateService.disp(bounds.to)}`;
}

function _todoStaffReportPrevLabel(range) {
  return ({ today: 'روز قبل', week: 'هفته قبل', month: 'ماه قبل', year: 'سال قبل' })[range] || 'بازه قبل';
}

function _todoStaffReportSource(staffId) {
  const want = String(staffId || 'all');
  return (_db.todos || []).filter(t => {
    if (!_todoCanView(t) || !_todoIsStaffAssignedTask(t)) return false;
    if (t.status === 'skipped') return false;
    if (want && want !== 'all' && String(t.assignee_id || t.staff_id) !== want) return false;
    return true;
  });
}

function _todoStaffReportInRange(t, bounds) {
  const fromK = _jalaliKey(bounds.from);
  const toK = _jalaliKey(bounds.to);
  const doneKey = _todoDoneDayKey(t);
  const schedKey = _jalaliKey(_todoScheduledDate(t) || '');
  const key = doneKey || schedKey;
  if (!key) return false;
  return key >= fromK && key <= toK;
}

function _todoStaffReportGroupKey(t) {
  const root = String(_todoRootId(t) || t?.id || '');
  const assignee = String(t?.assignee_id || t?.staff_id || t?.assignee_email || '').trim().toLowerCase();
  return root + '|' + assignee;
}

function _todoStaffReportAnchorDate(t, ticks) {
  let fromTicks = '';
  (ticks || []).forEach(x => {
    const d = _todoScheduledDate(x);
    if (d && (!fromTicks || _jalaliKey(d) < _jalaliKey(fromTicks))) fromTicks = d;
  });
  if (fromTicks) return fromTicks;
  const created = t?.created_at ? _jalaliFromInstant(t.created_at) : null;
  if (created) return _formatJalali(...created);
  return _todoScheduledDate(t) || _todayJalaliStr();
}

function _todoJalaliDayDiff(from, to) {
  const a = _jalaliParse(from);
  const b = _jalaliParse(to);
  if (!a || !b || a.length !== 3 || b.length !== 3) return 0;
  const ag = jalaliToGregorian(a[0], a[1], a[2]);
  const bg = jalaliToGregorian(b[0], b[1], b[2]);
  return Math.round((Date.UTC(bg[0], bg[1] - 1, bg[2]) - Date.UTC(ag[0], ag[1] - 1, ag[2])) / 86400000);
}

function _todoStaffReportOccursOn(t, dateStr, ticks) {
  const repeat = t?.repeat || 'none';
  const created = t?.created_at ? _jalaliFromInstant(t.created_at) : null;
  const createdKey = created ? _jalaliKey(_formatJalali(...created)) : 0;
  const k = _jalaliKey(dateStr);
  if (createdKey && k < createdKey) return false;
  if (!repeat || repeat === 'none') return _todoScheduledDate(t) === dateStr;
  const [jy, jm, jd] = _jalaliParse(dateStr);
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
  const jsDay = new Date(gy, gm - 1, gd).getDay();
  const anchor = _todoStaffReportAnchorDate(t, ticks);
  if (repeat === 'daily') return true;
  if (repeat === 'every2days') {
    const diff = _todoJalaliDayDiff(anchor, dateStr);
    return ((diff % 2) + 2) % 2 === 0;
  }
  if (repeat === 'weekly') {
    const ap = _jalaliParse(anchor);
    const ag = jalaliToGregorian(ap[0], ap[1], ap[2]);
    return new Date(ag[0], ag[1] - 1, ag[2]).getDay() === jsDay;
  }
  if (repeat === 'monthly') {
    const ad = _jalaliParse(anchor)[2];
    return jd === Math.min(ad, _jalaliDaysInMonth(jy, jm));
  }
  if (repeat === 'yearly') {
    const ap = _jalaliParse(anchor);
    return jm === ap[1] && jd === ap[2];
  }
  if (repeat === 'custom_weekdays') {
    const dayMap = { sat:6, sun:0, mon:1, tue:2, wed:3, thu:4, fri:5 };
    const days = String(t.weekdays || '').split(',').map(s => s.trim()).filter(Boolean);
    const name = Object.keys(dayMap).find(x => dayMap[x] === jsDay);
    return days.includes(name);
  }
  return false;
}

function _todoStaffReportExpectedDates(template, bounds, ticks) {
  if (!template) return [];
  const repeat = template.repeat || 'none';
  if (!repeat || repeat === 'none') {
    const sched = _todoScheduledDate(template);
    return sched && _jalaliKey(sched) >= _jalaliKey(bounds.from) && _jalaliKey(sched) <= _jalaliKey(bounds.to) ? [sched] : [];
  }
  const dates = [];
  const toK = _jalaliKey(bounds.to);
  let [jy, jm, jd] = _jalaliParse(bounds.from);
  for (let i = 0; i < 400; i++) {
    const str = _formatJalali(jy, jm, jd);
    const k = _jalaliKey(str);
    if (!k || k > toK) break;
    if (_todoStaffReportOccursOn(template, str, ticks)) dates.push(str);
    const n = _addDays(jy, jm, jd, 1);
    jy = n[0]; jm = n[1]; jd = n[2];
  }
  return dates;
}

function _todoStaffReportTickDate(t) {
  const scheduled = _todoScheduledDate(t);
  if (scheduled) return scheduled;
  const parts = t?.done_at ? _jalaliFromInstant(t.done_at) : null;
  return parts ? _formatJalali(...parts) : '';
}

function _todoStaffReportEnsureGroup(groups, t) {
  const key = _todoStaffReportGroupKey(t);
  if (!groups.has(key)) {
    groups.set(key, {
      key,
      title: t.title || 'بدون عنوان',
      person: _todoAssigneeLabel(t) || 'پرسنل',
      template: null,
      ticks: [],
      reports: [],
    });
  }
  const g = groups.get(key);
  const isLive = !t._snapshot && !t._occurrence && !t.archived;
  if (isLive) g.template = t;
  else if (!g.template) g.template = t;
  return g;
}

function _todoStaffReportGroups(staffId, bounds) {
  const groups = new Map();
  const source = _todoStaffReportSource(staffId);
  source.forEach(t => {
    if (!t._snapshot && !t._occurrence && !t.archived) _todoStaffReportEnsureGroup(groups, t);
  });
  // کار منتظر تأیید هنوز «انجام‌شده» حساب نمی‌شود.
  const waiting = source.filter(t => _todoAwaitingReview(t) && _todoStaffReportInRange(t, bounds));
  _uniqueTodoStaffDoneItems(source.filter(t => t.done && !_todoAwaitingReview(t) && _todoStaffReportInRange(t, bounds))).forEach(t => {
    _todoStaffReportEnsureGroup(groups, t).ticks.push(t);
  });
  _uniqueTodoStaffDoneItems(source.filter(t => t.done && String(t.staff_report || '').trim() && _todoStaffReportInRange(t, bounds))).forEach(t => {
    _todoStaffReportEnsureGroup(groups, t).reports.push(t);
  });
  const todayK = _jalaliToday();
  const sortByWhen = (a, b) => (b.done_at || b.completed_at || '') > (a.done_at || a.completed_at || '') ? 1 : -1;
  const out = [];
  groups.forEach(g => {
    g.ticks.sort(sortByWhen);
    g.reports.sort(sortByWhen);
    g.waitingDates = new Set(waiting.filter(t => _todoStaffReportGroupKey(t) === g.key).map(_todoStaffReportTickDate).filter(Boolean));
    const sample = g.template || g.ticks[0] || g.reports[0];
    const expected = sample && (sample.repeat && sample.repeat !== 'none')
      ? _todoStaffReportExpectedDates(sample, bounds, g.ticks)
      : [...new Set([...g.ticks.map(_todoStaffReportTickDate).filter(Boolean), ...g.waitingDates])].sort((a, b) => _jalaliKey(a) - _jalaliKey(b));
    const expectedPast = expected.filter(d => _jalaliKey(d) <= todayK);
    const byDate = new Map();
    g.ticks.forEach(t => {
      const d = _todoStaffReportTickDate(t);
      if (d) byDate.set(d, t);
    });
    g.expected = expected;
    g.expectedPast = expectedPast;
    g.byDate = byDate;
    g.prevTicks = 0;
    if (!g.ticks.length && !g.reports.length && !expectedPast.length) return;
    out.push(g);
  });
  return out;
}

function _todoStaffReportAttachPrev(groups, staffId, range, bounds) {
  const prevCursor = (() => {
    const [jy, jm, jd] = _jalaliParse(bounds.from);
    if (range === 'today') return _formatJalali(..._addDays(jy, jm, jd, -1));
    if (range === 'week') return _formatJalali(..._addDays(jy, jm, jd, -7));
    if (range === 'month') return _todoCalMonthBounds(bounds.from, -1).from;
    if (range === 'year') return _todoCalYearBounds(bounds.from, -1).from;
    return _formatJalali(..._addDays(jy, jm, jd, -1));
  })();
  const prevBounds = _todoStaffReportBoundsFromCursor(range, _jalaliParse(prevCursor));
  const prevGroups = _todoStaffReportGroups(staffId, prevBounds);
  const prevMap = new Map(prevGroups.map(g => [g.key, g.ticks.length]));
  groups.forEach(g => { g.prevTicks = prevMap.get(g.key) || 0; });
  return prevBounds;
}

function _todoStaffReportDeltaText(current, previous, prevLabel) {
  const diff = current - previous;
  if (!previous && !current) return '';
  if (diff === 0) return `بدون تغییر نسبت به ${prevLabel}`;
  if (diff > 0) return `${fa(diff)} تیک بیشتر از ${prevLabel}`;
  return `${fa(-diff)} تیک کمتر از ${prevLabel}`;
}

function _todoStaffReportRangeLabel(range) {
  return ({ today: 'امروز', week: 'این هفته', month: 'این ماه', year: 'امسال' })[range] || 'این بازه';
}

function _todoStaffReportTickKind(g, dateStr) {
  const t = g.byDate.get(dateStr);
  const todayK = _jalaliToday();
  const k = _jalaliKey(dateStr);
  if (t) {
    const late = _todoScheduledDate(t) && _todoDoneDayKey(t) > _jalaliKey(_todoScheduledDate(t));
    return late ? 'late' : 'done';
  }
  if (g.waitingDates?.has(dateStr)) return 'review';
  if (k > todayK) return 'future';
  return 'missed';
}

function _openStaffReportTick(groupKey, dateStr) {
  let key = String(groupKey || '');
  try { key = decodeURIComponent(key); } catch (e) {}
  _todoReportFilter.openTick = { groupKey: key, date: String(dateStr || '') };
  _tpRefreshStaffTodoReportModal();
  requestAnimationFrame(() => {
    document.getElementById('staff-report-tick-panel')?.scrollIntoView({ block: 'nearest' });
  });
}

// کاری که فقط امضا دارد و متن گزارش ندارد هم در گزارش پرسنل دیده شود.
function _todoStaffReportNotes(g) {
  return [...g.reports, ...g.ticks.filter(t => !g.reports.includes(t) && _todoCustomerSignature(t))];
}

function _todoStaffReportTickPanelHtml(g, dateStr) {
  const t = g.byDate.get(dateStr);
  const kind = _todoStaffReportTickKind(g, dateStr);
  const when = DateService.disp(dateStr);
  const status = kind === 'done' ? 'انجام شده' : kind === 'late' ? 'انجام‌شده با تأخیر' : kind === 'review' ? 'منتظر تأیید' : kind === 'future' ? 'هنوز نرسیده' : 'انجام نشده';
  const report = t && String(t.staff_report || '').trim();
  const file = t ? _todoAttachmentsHtml(t) + _todoSignatureHtml(t) : '';
  return `<div class="todo-staff-report-tick-panel" id="staff-report-tick-panel">
    <div class="todo-staff-report-tick-panel-head">${escapeHtml(when)} · ${status}</div>
    ${report || file ? `<div class="todo-staff-report-note">${escapeHtml(report || '')}${file}</div>` : `<div class="todo-staff-report-empty">${t ? 'برای این نوبت گزارشی ثبت نشده است.' : 'برای این نوبت تیک یا گزارشی نیست.'}</div>`}
  </div>`;
}

function _todoStaffReportTimelineHtml(g, range, openTick) {
  const openDate = openTick && openTick.groupKey === g.key ? openTick.date : '';
  if (range === 'year') {
    const months = ['فرو','ارد','خرد','تیر','مرد','شهر','مهر','آبا','آذر','دی','بهم','اسف'];
    const [jy] = _jalaliParse(g.expected[0] || _todoStaffReportBounds().from);
    const cells = months.map((label, i) => {
      const jm = i + 1;
      const monthFrom = _formatJalali(jy, jm, 1);
      const monthTo = _formatJalali(jy, jm, _jalaliDaysInMonth(jy, jm));
      const fromK = _jalaliKey(monthFrom);
      const toK = _jalaliKey(monthTo);
      const done = g.ticks.filter(t => {
        const k = _jalaliKey(_todoStaffReportTickDate(t));
        return k >= fromK && k <= toK;
      }).length;
      const expected = g.expected.filter(d => {
        const k = _jalaliKey(d);
        return k >= fromK && k <= toK && k <= _jalaliToday();
      }).length;
      const cls = done && expected && done >= expected ? 'is-done' : done ? 'is-late' : expected ? 'is-missed' : 'is-future';
      return `<button type="button" class="todo-staff-report-month ${cls}" onclick="_focusStaffTodoReportMonth(${jy},${jm})" title="${label}">${label}<b>${fa(done)}${expected ? '/' + fa(expected) : ''}</b></button>`;
    }).join('');
    return `<div class="todo-staff-report-year">${cells}</div>`;
  }
  const dates = g.expected.length ? g.expected : [...g.byDate.keys()].sort((a, b) => _jalaliKey(a) - _jalaliKey(b));
  const dots = dates.map(d => {
    const kind = _todoStaffReportTickKind(g, d);
    const day = _tpTodoCalDayNum(d);
    const open = openDate === d ? ' is-open' : '';
    return `<button type="button" class="todo-staff-report-dot is-${kind}${open}" onclick="_openStaffReportTick('${encodeURIComponent(g.key)}','${d}')" title="${DateService.disp(d)}">${fa(day)}</button>`;
  }).join('');
  const panel = openDate ? _todoStaffReportTickPanelHtml(g, openDate) : '';
  return `<div class="todo-staff-report-dots">${dots}</div>${panel}`;
}

function _focusStaffTodoReportMonth(jy, jm) {
  _todoReportFilter.range = 'month';
  _todoReportFilter.cursor = _formatJalali(jy, jm, 1);
  _todoReportFilter.openTick = null;
  _writeStaffTodoReportState();
  _tpRefreshStaffTodoReportModal();
}

function _todoStaffReportUniverse(staffId, bounds) {
  const fromK = _jalaliKey(bounds.from);
  const toK = _jalaliKey(bounds.to);
  return _uniqueTodoStaffDoneItems(
    _todoStaffReportSource(staffId).filter(t => {
      const schedK = _jalaliKey(_todoScheduledDate(t) || '');
      const inSched = schedK && schedK >= fromK && schedK <= toK;
      return inSched || (t.done && _todoStaffReportInRange(t, bounds));
    })
  );
}

function _todoStaffReportVisibleGroups(groups) {
  const view = _todoReportFilter.view || 'all';
  return (groups || []).filter(g => {
    if (view === 'reported') return g.reports.length > 0;
    if (view === 'plain') return g.reports.length === 0;
    return true;
  }).sort((a, b) =>
    (b.reports.length > 0) - (a.reports.length > 0) ||
    b.ticks.length - a.ticks.length ||
    String(a.title).localeCompare(String(b.title), 'fa')
  );
}

function _staffTodoReportPlainText(staffId) {
  const selected = String(staffId || 'all');
  const range = _todoReportFilter.range || 'month';
  const bounds = _todoStaffReportBounds();
  const allGroups = _todoStaffReportGroups(selected, bounds);
  _todoStaffReportAttachPrev(allGroups, selected, range, bounds);
  const groups = _todoStaffReportVisibleGroups(allGroups);
  const heading = selected === 'all'
    ? 'همه پرسنل'
    : _todoStaffName((_db.staff || []).find(s => String(s.id) === selected) || {});
  const period = _todoStaffReportPeriodTitle(bounds, range);
  const lines = [`گزارش کارهای پرسنل — ${heading}`, period, ''];
  groups.forEach(g => {
    const expectedN = g.expectedPast.length;
    lines.push(`${g.title}${selected === 'all' ? ' · ' + g.person : ''}`);
    lines.push(`تیک: ${g.ticks.length}${expectedN ? ' از ' + expectedN : ''}`);
    g.reports.forEach(t => {
      const when = _todoStaffReportTickDate(t);
      lines.push((when ? DateService.disp(when) + ' — ' : '') + String(t.staff_report || '').trim());
    });
    lines.push('');
  });
  return lines.join('\n').trim();
}

function _copyStaffTodoReport() {
  copyToClipboard(_staffTodoReportPlainText(_todoStaffReportId || 'all'), 'گزارش کپی شد ✓');
}

function _printStaffTodoReport() {
  const selected = String(_todoStaffReportId || 'all');
  const range = _todoReportFilter.range || 'month';
  const bounds = _todoStaffReportBounds();
  const allGroups = _todoStaffReportGroups(selected, bounds);
  _todoStaffReportAttachPrev(allGroups, selected, range, bounds);
  const groups = _todoStaffReportVisibleGroups(allGroups);
  const heading = selected === 'all'
    ? 'همه پرسنل'
    : _todoStaffName((_db.staff || []).find(s => String(s.id) === selected) || {});
  const period = _todoStaffReportPeriodTitle(bounds, range);
  const body = groups.map(g => {
    const expectedN = g.expectedPast.length;
    const reports = _todoStaffReportNotes(g).map(t => {
      const s = _todoCustomerSignature(t);
      const when = _todoStaffReportTickDate(t);
      return `<div class="note"><b>${when ? DateService.disp(when) + ' · ' : ''}${String(t.staff_report || '').trim() ? 'گزارش' : 'امضای پایان کار'}</b>${escapeHtml(String(t.staff_report || '').trim())}${s ? `<div class="sign"><img src="${s.data_url}" alt="امضای مشتری"><span>${escapeHtml(['امضای مشتری', s.signer_name, _todoSignatureWhen(s)].filter(Boolean).join(' · '))}</span></div>` : ''}</div>`;
    }).join('');
    return `<article><h2>${escapeHtml(g.title)}</h2><div class="meta">${selected === 'all' ? escapeHtml(g.person) + ' · ' : ''}${fa(g.ticks.length)} تیک${expectedN ? ' از ' + fa(expectedN) : ''}</div>${reports}</article>`;
  }).join('') || '<p>موردی نیست.</p>';
  const popup = window.open('', '_blank', 'width=960,height=760');
  if (!popup) { showToast('مرورگر اجازه بازکردن پنجره چاپ را نداد', 'error'); return; }
  popup.document.open();
  popup.document.write(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>گزارش کارهای پرسنل</title><style>
    body{direction:rtl;font-family:Tahoma,Arial,sans-serif;color:#1f2937;background:#fff;max-width:860px;margin:0 auto;padding:28px 32px;font-size:13px;line-height:1.9}
    h1{font-size:20px;margin:0 0 4px} .sub{color:#6b7280;margin-bottom:18px;padding-bottom:10px;border-bottom:1px solid #e5e7eb}
    article{margin:0 0 16px;padding-bottom:12px;border-bottom:1px solid #e5e7eb} h2{font-size:14px;margin:0 0 4px}
    .meta{font-size:12px;color:#6b7280;margin-bottom:6px} .note{margin-top:8px;white-space:pre-wrap} .note b{display:block;font-size:11px;color:#6b7280}
    .sign img{display:block;width:240px;max-width:100%;border:1px solid #e5e7eb;border-radius:6px;margin-top:6px} .sign span{font-size:11px;color:#6b7280}
    @page{size:A4;margin:14mm}
  </style></head><body><h1>گزارش کارهای پرسنل — ${escapeHtml(heading)}</h1><div class="sub">${escapeHtml(period)}</div>${body}<script>window.onload=()=>{window.focus();setTimeout(()=>window.print(),300);}<\/script></body></html>`);
  popup.document.close();
}

function _todoReportForStaffHtml(staffId) {
  const selected = String(staffId || 'all');
  const staff = selected !== 'all'
    ? (_db.staff || []).find(s => staffIsPersonnel(s) && String(s.id) === selected)
    : null;
  const range = _todoReportFilter.range || 'month';
  const view = _todoReportFilter.view || 'all';
  const bounds = _todoStaffReportBounds();
  const list = _todoStaffReportUniverse(selected, bounds);
  const perf = _todoPerf(list);
  const groups = _todoStaffReportGroups(selected, bounds);
  _todoStaffReportAttachPrev(groups, selected, range, bounds);
  const rangeLabel = _todoStaffReportRangeLabel(range);
  const periodTitle = _todoStaffReportPeriodTitle(bounds, range);
  const prevLabel = _todoStaffReportPrevLabel(range);
  const heading = staff ? _todoStaffName(staff) : 'همه پرسنل';
  const showPerson = selected === 'all';
  const filtered = _todoStaffReportVisibleGroups(groups);
  const withReport = groups.filter(g => g.reports.length).length;
  const tickSum = groups.reduce((n, g) => n + g.ticks.length, 0);
  const expectSum = groups.reduce((n, g) => n + g.expectedPast.length, 0);
  const prevSum = groups.reduce((n, g) => n + g.prevTicks, 0);
  const delta = _todoStaffReportDeltaText(tickSum, prevSum, prevLabel);
  const expectLine = expectSum
    ? `${fa(tickSum)} از ${fa(expectSum)} نوبت مورد انتظار`
    : `${fa(tickSum)} تیک ${rangeLabel}`;
  const canNext = _todoStaffReportCanShift(1);
  const openTick = _todoReportFilter.openTick;
  const taskHtml = filtered.map(g => {
    const expectedN = g.expectedPast.length;
    const countLabel = expectedN
      ? `${fa(g.ticks.length)} از ${fa(expectedN)}`
      : `${fa(g.ticks.length)} تیک`;
    const deltaG = _todoStaffReportDeltaText(g.ticks.length, g.prevTicks, prevLabel);
    const reportHtml = _todoStaffReportNotes(g).map(t => {
      const when = _todoStaffReportTickDate(t);
      const whenLabel = when ? DateService.disp(when) : '';
      const file = _todoAttachmentsHtml(t) + _todoSignatureHtml(t);
      return `<div class="todo-staff-report-note"><b>${whenLabel ? escapeHtml(whenLabel) + ' · ' : ''}${String(t.staff_report || '').trim() ? 'گزارش انجام کار' : 'امضای پایان کار'}</b>${escapeHtml(String(t.staff_report || '').trim())}${file}</div>`;
    }).join('');
    return `<article class="todo-staff-report-task" id="staff-report-task-${encodeURIComponent(g.key)}">
      <div class="todo-staff-report-task-head">
        <div>
          <div class="todo-staff-report-title">${escapeHtml(g.title)}</div>
          <div class="todo-staff-report-meta">${[showPerson ? g.person : '', deltaG].filter(Boolean).map(escapeHtml).join(' · ')}</div>
        </div>
        <span class="todo-staff-report-count">${countLabel}</span>
      </div>
      ${_todoStaffReportTimelineHtml(g, range, openTick)}
      ${reportHtml}
    </article>`;
  }).join('');
  const tab = (id, label) => `<button type="button" class="todo-staff-report-tab${view === id ? ' on' : ''}" onclick="_setStaffTodoReportView('${id}')">${label}</button>`;
  return `<div class="todo-staff-report">
    <div class="todo-staff-report-toolbar">
      <div class="todo-staff-report-heading">گزارش کارهای ${escapeHtml(heading)}</div>
      <select class="form-input" onchange="_tpTodoReportStaff(this)">
        ${_todoStaffOptions(selected)}
      </select>
      <select class="form-input" onchange="_tpTodoReportRange(this,'modal')">
        <option value="today" ${range==='today'?'selected':''}>روزانه</option>
        <option value="week" ${range==='week'?'selected':''}>هفتگی</option>
        <option value="month" ${range==='month'?'selected':''}>ماهانه</option>
        <option value="year" ${range==='year'?'selected':''}>سالانه</option>
      </select>
    </div>
    <div class="todo-staff-report-nav">
      <button type="button" class="btn btn-ghost btn-sm" onclick="_shiftStaffTodoReport(-1)">قبلی</button>
      <div class="todo-staff-report-period">${escapeHtml(periodTitle)}</div>
      <button type="button" class="btn btn-ghost btn-sm" ${canNext ? '' : 'disabled'} onclick="_shiftStaffTodoReport(1)">بعدی</button>
    </div>
    <div class="todo-staff-report-summary">
      <div>${escapeHtml(expectLine)}${delta ? ' · ' + escapeHtml(delta) : ''}</div>
      <div>${fa(perf.percent)}٪ انجام · ${fa(withReport)} کار با گزارش</div>
    </div>
    <details class="todo-staff-report-stats"><summary>جزئیات آماری</summary>${_todoPerfCards(perf)}</details>
    <div class="todo-staff-report-tabs" role="tablist">
      ${tab('all', 'همه')}
      ${tab('reported', 'با گزارش')}
      ${tab('plain', 'بدون گزارش')}
    </div>
    <div class="todo-staff-report-actions">
      <button type="button" class="btn btn-ghost btn-sm" onclick="_copyStaffTodoReport()">کپی</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="_printStaffTodoReport()">چاپ / PDF</button>
    </div>
    <div class="todo-staff-report-body">
      ${taskHtml || `<div class="todo-staff-empty">برای ${escapeHtml(periodTitle)} موردی در این فیلتر نیست.</div>`}
    </div>
  </div>`;
}


function _todoReportHtml(myOnly = false) {
  let list = (_db.todos || []).filter(t => _todoCanView(t));
  if (myOnly) list = list.filter(t => _todoIsOwnAssigned(t));
  if (!myOnly && _todoReportFilter.staffIds.length) list = list.filter(t => _todoReportFilter.staffIds.includes(String(t.assignee_id)));
  list = list.filter(t => _todoInRange(t, myOnly ? 'month' : _todoReportFilter.range, _todoReportFilter.from, _todoReportFilter.to));
  const perf = _todoPerf(list);
  const byDay = {};
  list.forEach(t => { const d = _todoScheduledDate(t) || 'بدون تاریخ'; (byDay[d] ||= []).push(t); });
  const details = Object.keys(byDay).sort((a,b)=>_jalaliKey(a)-_jalaliKey(b)).map(d => `<details style="border:1px solid var(--border);border-radius:10px;padding:9px;background:var(--bg2);margin-bottom:7px"><summary style="cursor:pointer;font-size:12px;font-weight:800">${DateService.disp(d)} · ${fa(byDay[d].length)} کار</summary><div style="margin-top:8px">${byDay[d].map(t => `<div style="font-size:12px;color:var(--text2);padding:6px 0;border-top:1px solid var(--border)">${t.done?'✅':'○'} ${escapeHtml(t.title)} ${t.staff_report ? `<div style="font-size:11px;color:var(--text3);margin-top:3px">گزارش: ${escapeHtml(t.staff_report)}</div>` : ''}</div>`).join('')}</div></details>`).join('');
  return `${_todoTabsHtml()}${myOnly ? '' : `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><select class="form-input" style="max-width:160px" onchange="_tpTodoReportRange(this,'list')"><option value="today">روزانه</option><option value="week" selected>هفتگی</option><option value="month">ماهانه</option><option value="year">سالانه</option><option value="custom">دلخواه</option></select></div>`}${_todoPerfCards(perf)}<div style="height:8px;background:rgba(255,255,255,.06);border-radius:999px;overflow:hidden;margin-bottom:12px"><div style="height:100%;width:${perf.percent}%;background:linear-gradient(90deg,var(--green),var(--accent2))"></div></div>${details || '<div style="font-size:12px;color:var(--text3);text-align:center;padding:18px">برای این بازه گزارشی وجود ندارد.</div>'}`;
}


function _todoEndTime(time, durationMin) {
  if (!time || !durationMin) return '';
  const parts = String(time).split(':').map(Number);
  if (parts.length < 2 || parts.some(n => !Number.isFinite(n))) return '';
  const total = ((parts[0] * 60 + parts[1] + durationMin) % 1440 + 1440) % 1440;
  return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
}


function _todoDurationLabel(minutes) {
  const n = parseInt(minutes || '0', 10);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 60) return fa(n) + ' دقیقه';
  const h = Math.floor(n / 60);
  const m = n % 60;
  return fa(h) + ' ساعت' + (m ? ' و ' + fa(m) + ' دقیقه' : '');
}


function _setTodoTomorrowExpanded(open) {
  const next = !!open;
  const needPaint = next && !_todoTomorrowExpanded;
  _todoTomorrowExpanded = next;
  localStorage.setItem('tp_todo_tomorrow_expanded', next ? '1' : '0');
  if (needPaint && typeof currentPage === 'string' && currentPage === 'todolist') {
    renderTodoList({ skipMaintenance: true });
  }
}


function _setTodoFutureExpanded(key, open) {
  const next = !!open;
  const needPaint = next && !_todoFutureExpanded[key];
  _todoFutureExpanded[key] = next;
  localStorage.setItem('tp_todo_future_expanded', JSON.stringify(_todoFutureExpanded));
  if (needPaint && typeof currentPage === 'string' && currentPage === 'todolist') {
    renderTodoList({ skipMaintenance: true });
  }
}


function _renderTodoSurface() {
  if (currentPage === 'calendar') renderCalendar();
  else renderTodoList();
}


function _setTodoViewMode(mode) {
  _todoViewMode = mode || 'list';
  localStorage.setItem('tp_todo_view_mode', _todoViewMode);
  _renderTodoSurface();
}


function _cycleTodoCalendarView() {
  const order = ['week','month','year'];
  if (!order.includes(_todoViewMode)) {
    _setTodoViewMode('week');
    return;
  }
  const current = order.includes(_todoViewMode) ? _todoViewMode : 'week';
  const next = order[(order.indexOf(current) + 1) % order.length];
  _setTodoViewMode(next);
}


function _todoCalendarShift(delta) {
  const [jy,jm,jd] = _jalaliParse(_todoCalendarCursor || _todayJalaliStr());
  if (DateService.isGregorian()) {
    const [gy,gm,gd] = jalaliToGregorian(jy,jm,jd);
    const d = new Date(gy, gm - 1, gd);
    if (_todoViewMode === 'week') d.setDate(d.getDate() + delta * 7);
    else if (_todoViewMode === 'month') d.setMonth(d.getMonth() + delta);
    else if (_todoViewMode === 'year') d.setFullYear(d.getFullYear() + delta);
    const j = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
    _todoCalendarCursor = _formatJalali(j[0], j[1], j[2]);
  } else if (_todoViewMode === 'week') _todoCalendarCursor = _formatJalali(..._addDays(jy,jm,jd, delta * 7));
  else if (_todoViewMode === 'month') _todoCalendarCursor = _formatJalali(..._addMonths(jy,jm,jd, delta));
  else if (_todoViewMode === 'year') _todoCalendarCursor = _formatJalali(jy + delta, jm, jd);
  _renderTodoSurface();
}


function _todoCalendarToday() {
  _todoCalendarCursor = _todayJalaliStr();
  _renderTodoSurface();
}


function _setTodoCalendarFilter(filter) {
  _todoCalendarFilter = filter || 'all';
  localStorage.setItem('tp_todo_calendar_filter', _todoCalendarFilter);
  _renderTodoSurface();
}


function _setTodoCalendarSearch(value) {
  _todoCalendarSearch = (value || '').trim();
  _todoCalendarSearchOpen = true;
  clearTimeout(_todoCalendarSearchTimer);
  const pos = document.getElementById('todo-calendar-search')?.selectionStart ?? _todoCalendarSearch.length;
  _todoCalendarSearchTimer = setTimeout(() => {
    _renderTodoSurface();
    setTimeout(() => {
      const input = document.getElementById('todo-calendar-search');
      if (input) { input.focus(); input.setSelectionRange(pos, pos); }
    }, 0);
  }, 320);
}


function _openTodoCalendarSearch() {
  if (_todoCalendarSearchOpen) return;
  _todoCalendarSearchOpen = true;
  _renderTodoSurface();
  setTimeout(() => document.getElementById('todo-calendar-search')?.focus(), 0);
}


function _toggleTodoCalendarSearch(event) {
  event?.preventDefault?.();
  event?.stopPropagation?.();
  const nextOpen = !_todoCalendarSearchOpen;
  _todoCalendarSearchOpen = nextOpen;
  if (!nextOpen) document.getElementById('todo-calendar-search')?.blur();
  _renderTodoSurface();
  if (nextOpen) {
    setTimeout(() => document.getElementById('todo-calendar-search')?.focus(), 0);
  }
  return false;
}


function _maybeCloseTodoCalendarSearch() {
  if ((_todoCalendarSearch || '').trim()) return;
  _todoCalendarSearchOpen = false;
  setTimeout(_renderTodoSurface, 120);
}


function _toggleTodoCalendarRepeats(checked) {
  _todoCalendarShowRepeats = !!checked;
  localStorage.setItem('tp_todo_calendar_show_repeats', _todoCalendarShowRepeats ? '1' : '0');
  _renderTodoSurface();
}


function _toggleTodoCalendarHolidays(checked) {
  _todoCalendarShowHolidays = !!checked;
  localStorage.setItem('tp_todo_calendar_show_holidays', _todoCalendarShowHolidays ? '1' : '0');
  _renderTodoSurface();
}


function _selectTodoCalendarDay(date) {
  _todoCalendarSelectedDate = date || _todayJalaliStr();
  localStorage.setItem('tp_todo_calendar_selected_date', _todoCalendarSelectedDate);
  _renderTodoSurface();
}


function _openTodoWeekFromDate(date) {
  _todoCalendarSelectedDate = date || _todayJalaliStr();
  _todoCalendarCursor = _todoCalendarSelectedDate;
  _todoViewMode = 'week';
  localStorage.setItem('tp_todo_calendar_selected_date', _todoCalendarSelectedDate);
  localStorage.setItem('tp_todo_view_mode', _todoViewMode);
  _renderTodoSurface();
}


function _todoViewSwitcherHtml() {
  if (['open','sessions','habits'].includes(_todoCalendarFilter)) {
    _todoCalendarFilter = 'all';
    localStorage.setItem('tp_todo_calendar_filter', _todoCalendarFilter);
  }
  const viewValue = ['list','week','month','year'].includes(_todoViewMode) ? _todoViewMode : 'list';
  const viewSelect = `
    <label class="todo-overview-select" title="انتخاب نمای فهرست کارها">
      <span>نمای کلی</span>
      <select onchange="_setTodoViewMode(this.value)" aria-label="نمای کلی فهرست کارها">
        <option value="list" ${viewValue==='list'?'selected':''}>فهرست کارها</option>
        <option value="week" ${viewValue==='week'?'selected':''}>هفته</option>
        <option value="month" ${viewValue==='month'?'selected':''}>ماه</option>
        <option value="year" ${viewValue==='year'?'selected':''}>سال</option>
      </select>
    </label>
  `;
  const navName = _todoViewMode === 'month' ? 'ماه' : _todoViewMode === 'year' ? 'سال' : 'هفته';
  return `<div class="todo-calendar-toolbar">
    <div class="todo-calendar-toolbar-row">
      <div class="todo-calendar-mode-row">${viewSelect}</div>
    </div>
    ${_todoViewMode !== 'list' ? `<div class="todo-calendar-search-row">
      <div class="todo-calendar-search-box ${(_todoCalendarSearchOpen || _todoCalendarSearch) ? 'open' : ''}">
        <button type="button" class="btn btn-ghost btn-sm todo-calendar-search-trigger ${_todoCalendarSearch ? 'active' : ''}" onpointerdown="event.preventDefault();_toggleTodoCalendarSearch(event)" onclick="return false" title="جستجو" aria-label="جستجو">🔍</button>
        <input class="input" id="todo-calendar-search" value="${escapeHtml(_todoCalendarSearch)}" onfocus="_openTodoCalendarSearch()" onblur="_maybeCloseTodoCalendarSearch()" oninput="_setTodoCalendarSearch(this.value)" placeholder="جستجوی سریع..." style="min-width:220px;max-width:360px;height:38px">
        ${_todoCalendarSearchResultsHtml()}
      </div>
      <label class="todo-calendar-repeat-toggle" style="display:flex;align-items:center;gap:6px;color:var(--text2);font-size:12px;background:rgba(255,255,255,.04);border:1px solid var(--border);border-radius:10px;padding:8px 10px">
        <input type="checkbox" ${_todoCalendarShowRepeats?'checked':''} onchange="_toggleTodoCalendarRepeats(this.checked)">
        نمایش تکرارهای آینده
      </label>
      ${_todoCalendarDataFilterChipsHtml()}
    </div>` : ''}
  </div>`;
}


function _todoStickyAddBoxHtml() {
  const category = _TP_TODO_CATS.find(c => c.key === (_tpTodoCat === 'work' ? 'general' : _tpTodoCat) && c.key !== 'all');
  const label = category ? 'افزودن کار در دستهٔ ' + category.label : 'افزودن کار';
  const add = _todoCanCreateForStaff('') ? `<button type="button" class="tp-todo-add${category ? ' is-category' : ''}"${category ? ` style="--cat:${category.color}"` : ''} onclick="openAddTodo()" aria-label="${label}" title="${label}"><span aria-hidden="true">+</span>${category ? `<span class="tp-todo-add-category">${category.label}</span>` : ''}</button>` : '';
  return `<div class="todo-sticky-add-box">${add}
    <button type="button" class="btn btn-ghost tp-todo-search" onclick="_tpSearchOpen(true)">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg>
      جست‌وجو در همه کارها
    </button>
  </div>`;
}

// ── ویرایش گروهی کارها (۱۴۰۵/۰۹/۲۴) ─────────────────────────────────────────
// فیلتر گوگل/بدون فرم/جست‌وجو، جایگزینی فرم با اجازه، پر کردن شماره‌ی فرم از متن کار،
// و اتصال کارهای «مشتریان» به پرونده‌ها (خودکار با شماره یا اسم، یا انتخاب/ساخت دستی).
function _todoBulkFormEligible(t) {
  return t && !t.archived && _todoCanView(t) && _todoCanEdit(t);
}
function _todoBulkIsGoogle(t) {
  return !!(t && (t.source === 'google_calendar' || t.gcal_import_id));
}
function _todoBulkNorm(v) {
  return String(v || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').toLowerCase();
}
// اولین چیزی شبیه شماره تلفن در متن (۸ تا ۱۵ رقم، با فاصله/خط تیره/+)
function _todoBulkPhoneIn(text) {
  const s = _todoBulkNorm(text);
  const re = /(?:\+|00)?\d[\d\s\-()]{6,18}\d/g;
  let m;
  while ((m = re.exec(s))) {
    const digits = m[0].replace(/\D/g, '');
    if (digits.length >= 8 && digits.length <= 15 && _todoPhoneKey(m[0])) return m[0].replace(/[\s()-]/g, '');
  }
  return '';
}
function _todoBulkTodoPhone(t) {
  const fromForm = t && t.form ? _todoFormIdentity(t.form, t.form_values || {}).phone : '';
  return fromForm || _todoBulkPhoneIn(`${t?.title || ''} ${t?.note || ''}`);
}
// مشتری‌ای که این کار خودکار به آن وصل می‌شود: اول شماره، بعد اسم کامل در عنوان
function _todoBulkAutoCustomer(t) {
  const phone = _todoBulkTodoPhone(t);
  const byPhone = phone ? _todoFindCustomerByPhone(phone) : null;
  if (byPhone && !byPhone.deleted_at) return byPhone;
  const sid = typeof _tpQuickCustomerMatch === 'function' ? _tpQuickCustomerMatch(t?.title || '') : null;
  const byName = sid != null ? _todoCustomerById(sid) : null;
  return byName && !byName.deleted_at ? byName : null;
}

async function _openTodoBulkForm(trigger) {
  const menu = trigger.closest('details');
  if (menu) menu.open = false;
  trigger.disabled = true;
  const db = _db;
  try {
    if (_sbUser && _sbSession?.token) {
      while (currentPage === 'todolist' && _db === db && !_todoPagingState(false).done) {
        if (!await _loadTodoPage(false)) {
          if (currentPage === 'todolist' && _db === db) showToast('همهٔ کارها بارگیری نشدند. دوباره تلاش کن.', 'error');
          return;
        }
      }
    }
    if (currentPage !== 'todolist' || _db !== db || !trigger.isConnected) return;
    const forms = _todoForms();
    window._todoBulkCust = {};
    window._todoBulkSearch = new Map();
    const cards = (_db.todos || []).filter(_todoBulkFormEligible).map(t => {
      const date = _todoScheduledDate(t);
      const g = _todoBulkIsGoogle(t);
      const s = _todoCustomerById(t.student_id);
      window._todoBulkSearch.set(String(t.id), _todoBulkNorm(`${t.title || ''} ${t.note || ''}`));
      return `<label data-bulk-todo-category="${_tpTodoCatOf(t)}" data-bulk-google="${g ? 1 : 0}" data-bulk-form="${t.form ? 1 : 0}" style="align-items:center;gap:8px;padding:5px 0">
        <input type="checkbox" value="${escapeHtml(String(t.id))}" onchange="_todoBulkFormSyncSelection()">
        <span>${escapeHtml(t.title || 'کار بدون عنوان')}${date ? ' · ' + escapeHtml(DateService.disp(date)) : ''}</span>
        ${g ? '<small class="tp-bulk-tag">گوگل</small>' : ''}${t.form ? `<small class="tp-bulk-tag">📝 ${escapeHtml(t.form.name || 'فرم')}</small>` : ''}${s ? `<small class="tp-bulk-tag">👤 ${escapeHtml(_todoCustomerName(s))}</small>` : ''}
      </label>`;
    }).join('');
    const hasGoogle = (_db.todos || []).some(t => _todoBulkFormEligible(t) && _todoBulkIsGoogle(t));
    openModal('ویرایش گروهی کارها', `<div id="todo-bulk-form">
      <label class="form-group">فرم مقصد<select class="form-input" id="todo-bulk-form-id" onchange="_todoBulkFormSyncSelection()">
        <option value="">بدون تغییر فرم</option>
        ${forms.map(f => `<option value="${escapeHtml(String(f.id))}">${escapeHtml(f.name)}</option>`).join('')}
      </select></label>
      <label id="todo-bulk-form-replace-row" hidden style="font-size:12px"><input id="todo-bulk-form-replace" type="checkbox"> فرم کارهایی که فرم دیگری دارند هم عوض شود</label>
      <label class="form-group">دستهٔ فعلی<select class="form-input" id="todo-bulk-form-category" onchange="_todoBulkFormFilter()">
        ${_TP_TODO_CATS.map(c => `<option value="${c.key}" ${c.key === (_tpTodoCat === 'work' ? 'all' : _tpTodoCat) ? 'selected' : ''}>${c.key === 'clients' ? 'فقط امور مشتریان' : c.label}</option>`).join('')}
      </select></label>
      <label class="form-group">دستهٔ مقصد<select class="form-input" id="todo-bulk-form-destination" onchange="_todoBulkCustomerRender()">
        <option value="">بدون تغییر دسته</option>
        ${_TP_TODO_CATS.filter(c => c.key !== 'all').map(c => `<option value="${c.key}">${c.key === 'clients' ? 'امور مشتریان' : c.label}</option>`).join('')}
      </select></label>
      <div class="tp-bulk-filters" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:4px 0 8px">
        <input class="form-input" id="todo-bulk-form-search" placeholder="جست‌وجو در عنوان و یادداشت" oninput="_todoBulkFormFilter()" style="flex:1;min-width:180px">
        ${hasGoogle ? '<label style="font-size:12px"><input id="todo-bulk-form-google" type="checkbox" onchange="_todoBulkFormFilter()"> فقط کارهای آمده از گوگل</label>' : ''}
        <label style="font-size:12px"><input id="todo-bulk-form-noform" type="checkbox" onchange="_todoBulkFormFilter()"> فقط کارهای بدون فرم</label>
      </div>
      <label><input id="todo-bulk-form-all" type="checkbox" onchange="_todoBulkFormSelectAll(this.checked)"> انتخاب همهٔ کارهای این فهرست</label>
      <span id="todo-bulk-form-count" aria-live="polite"></span>
      <div style="max-height:42vh;overflow:auto">${cards}</div>
      <div id="todo-bulk-form-empty">در این دسته کار قابل‌ویرایشی پیدا نشد.</div>
      <div id="todo-bulk-customer" hidden></div>
    </div>`, [
      { label:'انصراف', cls:'btn-ghost', action:'closeModal()' },
      { label:'اعمال به کارهای انتخاب‌شده', cls:'btn-primary', action:'_saveTodoBulkForm()' },
    ]);
    _todoBulkFormFilter();
  } finally {
    trigger.disabled = false;
  }
}

function _todoBulkFormFilter() {
  const category = document.getElementById('todo-bulk-form-category').value;
  const q = _todoBulkNorm(document.getElementById('todo-bulk-form-search')?.value || '').trim();
  const onlyGoogle = !!document.getElementById('todo-bulk-form-google')?.checked;
  const onlyNoForm = !!document.getElementById('todo-bulk-form-noform')?.checked;
  document.querySelectorAll('#todo-bulk-form [data-bulk-todo-category]').forEach(row => {
    const input = row.querySelector('input');
    const text = (window._todoBulkSearch && window._todoBulkSearch.get(input.value)) || '';
    const visible = (category === 'all' || row.dataset.bulkTodoCategory === category)
      && (!onlyGoogle || row.dataset.bulkGoogle === '1')
      && (!onlyNoForm || row.dataset.bulkForm === '0')
      && (!q || text.includes(q));
    row.style.display = visible ? 'flex' : 'none';
    input.disabled = !visible;
    if (!visible) input.checked = false;
  });
  _todoBulkFormSyncSelection();
}

function _todoBulkFormSelectAll(checked) {
  document.querySelectorAll('#todo-bulk-form [data-bulk-todo-category] input:enabled').forEach(input => { input.checked = checked; });
  _todoBulkFormSyncSelection();
}

function _todoBulkSelectedTodos() {
  const ids = new Set([...document.querySelectorAll('#todo-bulk-form [data-bulk-todo-category] input:enabled:checked')].map(input => input.value));
  return (_db.todos || []).filter(t => _todoBulkFormEligible(t) && ids.has(String(t.id)));
}

function _todoBulkFormSyncSelection() {
  const inputs = [...document.querySelectorAll('#todo-bulk-form [data-bulk-todo-category] input:enabled')];
  const count = inputs.filter(input => input.checked).length;
  const all = document.getElementById('todo-bulk-form-all');
  all.disabled = !inputs.length;
  all.checked = inputs.length > 0 && count === inputs.length;
  all.indeterminate = count > 0 && count < inputs.length;
  document.getElementById('todo-bulk-form-count').textContent = ' · ' + fa(count) + ' انتخاب';
  document.getElementById('todo-bulk-form-empty').hidden = inputs.length > 0;
  // تیک «جایگزینی فرم» فقط وقتی معنی دارد که فرمی انتخاب شده و بین انتخاب‌ها کار فرم‌دار هست
  const formId = document.getElementById('todo-bulk-form-id')?.value;
  const withForm = formId ? _todoBulkSelectedTodos().filter(t => t.form && String(t.form.id) !== String(formId)).length : 0;
  const rr = document.getElementById('todo-bulk-form-replace-row');
  if (rr) {
    rr.hidden = !withForm;
    const lab = rr.lastChild;
    if (lab && lab.nodeType === 3) lab.textContent = ` فرم ${fa(withForm)} کار که فرم دیگری دارند هم عوض شود`;
  }
  _todoBulkCustomerRender();
}

// ── بخش «اتصال به امور مشتریان» ──
function _todoBulkCustState(t) {
  const map = window._todoBulkCust || (window._todoBulkCust = {});
  const id = String(t.id);
  if (!map[id]) {
    const auto = _todoBulkAutoCustomer(t);
    const phone = _todoBulkTodoPhone(t);
    map[id] = { auto: auto ? Number(auto.id) : null, phone, mode: auto ? 'auto' : (phone && _todoCanCreateCustomer() ? 'lead' : 'off'), pickId: null, q: '' };
  }
  return map[id];
}
function _todoBulkCustomerRowHtml(t) {
  const st = _todoBulkCustState(t);
  const id = escapeHtml(String(t.id));
  const autoS = st.auto != null ? _todoCustomerById(st.auto) : null;
  const pickS = st.pickId != null ? _todoCustomerById(st.pickId) : null;
  const canCreate = !!st.phone && _todoCanCreateCustomer();
  const opt = (m, label) => `<option value="${m}" ${st.mode === m ? 'selected' : ''}>${label}</option>`;
  const select = `<select class="form-input" style="max-width:190px;height:34px;padding:4px 8px" onchange="_todoBulkCustSetMode('${id}', this.value)">
    ${autoS ? opt('auto', 'وصل به ' + escapeHtml(_todoCustomerName(autoS))) : ''}
    ${opt('pick', pickS ? 'وصل به ' + escapeHtml(_todoCustomerName(pickS)) : 'وصل به مشتری موجود…')}
    ${canCreate ? opt('lead', 'سرنخ در بایگانی') + opt('customer', 'مشتری قطعی') : ''}
    ${opt('off', 'وصل نشود')}
  </select>`;
  const picker = st.mode === 'pick' && !pickS ? `<div style="width:100%"><input class="form-input" style="height:34px" placeholder="اسم یا شماره‌ی مشتری" value="${escapeHtml(st.q)}" oninput="_todoBulkCustSearch('${id}', this.value)"><div class="tp-bulk-cust-results" id="todo-bulk-cust-res-${id}">${_todoBulkCustResultsHtml(String(t.id), st.q)}</div></div>` : '';
  const hint = canCreate && (st.mode === 'lead' || st.mode === 'customer') ? `<small style="color:var(--text3)">با شماره ${escapeHtml(st.phone)}</small>`
    : (st.mode === 'pick' && pickS ? `<button type="button" class="btn btn-ghost btn-sm" onclick="_todoBulkCustPick('${id}', null)">تغییر</button>` : '');
  return `<div class="tp-bulk-cust-row" data-bulk-cust="${id}" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 0;border-top:1px solid var(--border)">
    <span style="flex:1;min-width:140px">${escapeHtml(t.title || 'کار بدون عنوان')}</span>${select}${hint}${picker}</div>`;
}
function _todoBulkCustResultsHtml(todoId, q) {
  const query = String(q || '').trim();
  if (!query) return '<div class="tp-cust-hint">اسم یا شماره‌ی مشتری را بنویس</div>';
  const nq = _todoBulkNorm(query);
  const digits = nq.replace(/\D/g, '');
  const rows = (_db.students || []).filter(s => s && !s.deleted_at && (
    (typeof _tpPersonNameMatches === 'function' ? _tpPersonNameMatches(s, query) : _todoBulkNorm(_todoCustomerName(s)).includes(nq)) ||
    (digits.length >= 4 && String(s.phone || '').replace(/\D/g, '').includes(digits))
  )).slice(0, 6);
  if (!rows.length) return '<div class="tp-cust-hint">مشتری‌ای با این اسم پیدا نشد</div>';
  return rows.map(s => `<button type="button" class="tp-cust-row" onclick="_todoBulkCustPick('${escapeHtml(todoId)}', ${Number(s.id)})"><span>${escapeHtml(_todoCustomerName(s))}</span>${s.archived ? '<small>بایگانی</small>' : ''}</button>`).join('');
}
function _todoBulkCustSetMode(todoId, mode) {
  const st = (window._todoBulkCust || {})[todoId];
  if (!st) return;
  st.mode = mode;
  _todoBulkCustomerRender();
}
function _todoBulkCustSearch(todoId, q) {
  const st = (window._todoBulkCust || {})[todoId];
  if (!st) return;
  st.q = q;
  const box = document.getElementById('todo-bulk-cust-res-' + todoId);
  if (box) box.innerHTML = _todoBulkCustResultsHtml(todoId, q);
}
function _todoBulkCustPick(todoId, sid) {
  const st = (window._todoBulkCust || {})[todoId];
  if (!st) return;
  st.pickId = sid == null ? null : Number(sid);
  st.mode = 'pick';
  if (sid == null) st.q = '';
  _todoBulkCustomerRender();
}
function _todoBulkCustomerRender() {
  const box = document.getElementById('todo-bulk-customer');
  if (!box) return;
  const dest = document.getElementById('todo-bulk-form-destination')?.value;
  const rows = dest === 'clients' ? _todoBulkSelectedTodos().filter(t => !_todoCustomerById(t.student_id)) : [];
  if (!rows.length) { box.hidden = true; box.innerHTML = ''; return; }
  // اگر کاربر در کادر جست‌وجوی یک ردیف می‌نویسد، کل بخش را از نو نساز (نوشته‌اش نپرد)
  const active = document.activeElement;
  if (active && box.contains(active) && active.tagName === 'INPUT' && box.dataset.sig === rows.map(t => t.id).join(',')) return;
  box.dataset.sig = rows.map(t => t.id).join(',');
  box.hidden = false;
  box.innerHTML = `<div style="margin-top:12px;padding:10px;border:1px solid rgba(232,121,249,.35);border-radius:10px;background:rgba(232,121,249,.05)">
    <b>👥 اتصال به امور مشتریان</b>
    <div style="font-size:12px;color:var(--text3);margin:4px 0 6px">${fa(rows.length)} کار انتخاب‌شده هنوز به پرونده‌ی کسی وصل نیست. کار وصل‌شده در بُرد جلسات و پرونده‌ی همان مشتری دیده می‌شود.</div>
    ${rows.map(_todoBulkCustomerRowHtml).join('')}
  </div>`;
}

async function _saveTodoBulkForm() {
  const formId = document.getElementById('todo-bulk-form-id')?.value;
  const form = formId ? _todoFormById(formId) : null;
  const category = document.getElementById('todo-bulk-form-destination')?.value;
  const validCategory = _TP_TODO_CATS.some(c => c.key === category && c.key !== 'all');
  if (!form && !validCategory) { showToast('فرم یا دستهٔ مقصد را انتخاب کن.', 'error'); return; }
  const replace = !!document.getElementById('todo-bulk-form-replace')?.checked;
  const chosen = _todoBulkSelectedTodos();
  if (!chosen.length) { showToast('هیچ کاری انتخاب نشده.', 'error'); return; }
  const custMap = window._todoBulkCust || {};
  const now = new Date().toISOString();
  let skippedForm = 0, linked = 0, created = 0;
  const changed = [];
  for (const t of chosen) {
    let touched = false;
    if (form) {
      const hasOther = t.form && String(t.form.id) !== String(form.id);
      if (!t.form || (hasOther && replace)) {
        const snap = _todoFormSnapshot(form);
        // مقدار فیلدهای هم‌شناسه حفظ می‌شود؛ بقیه‌ی مقدارها در خود کار می‌مانند (پاک نمی‌شوند)
        const values = { ...(t.form_values || {}) };
        const phoneF = (snap.fields || []).find(f => f.type === 'phone');
        if (phoneF && !String(values[phoneF.id] || '').trim()) {
          const p = _todoBulkPhoneIn(`${t.title || ''} ${t.note || ''}`);
          if (p) values[phoneF.id] = p;
        }
        t.form = snap;
        t.form_values = values;
        if (!Array.isArray(t.form_extra)) t.form_extra = [];
        touched = true;
      } else if (hasOther) skippedForm++;
    }
    if (validCategory && _tpTodoCatOf(t) !== category) { t.category = category; touched = true; }
    if (category === 'clients' && !_todoCustomerById(t.student_id)) {
      const st = custMap[String(t.id)] || _todoBulkCustState(t);
      let s = null;
      if (st.mode === 'auto' && st.auto != null) s = _todoCustomerById(st.auto);
      else if (st.mode === 'pick' && st.pickId != null) s = _todoCustomerById(st.pickId);
      else if ((st.mode === 'lead' || st.mode === 'customer') && st.phone && _todoCanCreateCustomer()) {
        s = _todoFindCustomerByPhone(st.phone);
        if (!s) {
          const idn = t.form ? _todoFormIdentity(t.form, t.form_values || {}) : { fullName: '', phone: '', city: '', address: '' };
          s = _todoCreateLeadFromForm({ ...idn, phone: idn.phone || st.phone, fullName: idn.fullName || String(t.title || '').trim() }, st.mode === 'customer');
          if (s) created++;
        }
      }
      if (s && !s.deleted_at) { t.student_id = Number(s.id); linked++; touched = true; }
    }
    if (touched) { delete t.gcal_inbox; delete t.gcal_guess; t.updated_at = now; changed.push(t); }
  }
  if (!changed.length) {
    showToast(skippedForm ? `چیزی عوض نشد: ${fa(skippedForm)} کار فرم دیگری دارند (برای عوض کردنشان تیک «فرم … هم عوض شود» را بزن).` : 'چیزی عوض نشد: کارهای انتخاب‌شده همین دسته و فرم را دارند.', 'error');
    return;
  }
  _save(true, { scheduleServerSync: false });
  changed.forEach(t => { void _syncTodoDelta(t, 'edit'); });
  closeModal();
  _tpTodoRerender();
  const parts = [`${fa(changed.length)} کار به‌روزرسانی شد`];
  if (skippedForm) parts.push(`${fa(skippedForm)} کار فرمش عوض نشد (فرم دیگری داشت)`);
  if (linked) parts.push(`${fa(linked)} کار به مشتری وصل شد` + (created ? ` (${fa(created)} پرونده‌ی تازه)` : ''));
  showToast(parts.join(' · '), 'success');
}


function _todoCalendarTasksSignature() {
  return JSON.stringify({
    repeats: _todoCalendarShowRepeats ? 1 : 0,
    scope: _isTeamGuest() ? 'guest' : 'owner-mine',
    todos: (_db.todos || []).map(t => [
      t.id, t.date_jalali, t.scheduled_date, t.time, t.repeat, t.weekdays,
      t.done ? 1 : 0, t.archived ? 1 : 0, t.assignee_id || '', t.staff_id || '', t.assignee_email || '', t.status || '', t.updated_at || '', t.done_at || ''
    ])
  });
}


// Repeat previews are only needed up to the end of what the calendar can show:
// the cursor month + the next one (covers month grid tails and week views
// that cross a month), or the whole cursor year in year view. Expanding a
// full year ahead for a month view built ~6,600 copies and took ~0.8 s.
function _todoCalendarPreviewHorizonKey() {
  const today = _todayJalaliStr();
  const [cy, cm] = _jalaliParse(_todoCalendarCursor || today);
  let y = cy, m = _todoViewMode === 'year' ? 13 : cm + 2;
  while (m > 12) { m -= 12; y += 1; }
  const viewEnd = y * 10000 + m * 100 + 31;
  const selected = _jalaliKey(_todoCalendarSelectedDate || '') || 0;
  return Math.max(viewEnd, selected);
}

function _todoTasksForCalendar() {
  _todosInit();
  const horizonKey = _todoCalendarPreviewHorizonKey();
  const sig = _todoCalendarTasksSignature() + '|' + horizonKey;
  if (_todoCalendarTasksCache.sig === sig) return _todoCalendarTasksCache.items;
  const base = (_db.todos || [])
    .filter(t => _todoCanView(t) && _todoIsMineScope(t) && !t.archived && t.date_jalali)
    .map(t => ({ ...t, _key: _jalaliKey(t.date_jalali) }))
    .sort((a,b) => a._key - b._key || (a.time||'').localeCompare(b.time||''));
  if (!_todoCalendarShowRepeats) {
    _todoCalendarTasksCache = { sig, items: base };
    return base;
  }
  const out = [...base];
  const seen = new Set(base.map(t => `${t.id}:${t.date_jalali}`));
  base.filter(t => !t.done && t.repeat && t.repeat !== 'none').forEach(t => {
    let cursor = { ...t };
    for (let i = 0; i < 370; i++) {
      const nextDate = _calcNextRepeatDate(cursor);
      if (!nextDate) break;
      if (_jalaliKey(nextDate) > horizonKey) break;
      const key = `${t.id}:${nextDate}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ ...t, id:t.id, date_jalali:nextDate, _key:_jalaliKey(nextDate), _repeatPreview:true });
      }
      cursor = { ...cursor, date_jalali: nextDate };
    }
  });
  const items = out.sort((a,b) => a._key - b._key || (a.time||'').localeCompare(b.time||''));
  _todoCalendarTasksCache = { sig, items };
  return items;
}


function _todoCalendarHeat(list) {
  const count = list.length;
  if (count > 8) return { bg:'rgba(239,68,68,.16)', border:'rgba(239,68,68,.55)', label:'سنگین' };
  if (count >= 6) return { bg:'rgba(249,115,22,.14)', border:'rgba(249,115,22,.48)', label:'شلوغ' };
  if (count >= 3) return { bg:'rgba(245,158,11,.13)', border:'rgba(245,158,11,.42)', label:'متوسط' };
  if (count >= 1) return { bg:'rgba(34,197,94,.12)', border:'rgba(34,197,94,.38)', label:'سبک' };
  return { bg:'var(--bg2)', border:'var(--border)', label:'خالی' };
}


function _todoDayTimeStats(list) {
  const sessions = list.filter(t => _todoCategoryMeta(t).kind === 'sessions').length;
  const deep = list.filter(t => ['education','goals'].includes(_todoCategoryMeta(t).kind) || t.priority === 'high').length;
  const work = Math.max(0, list.length - sessions - deep);
  const sessionHours = sessions;
  const deepHours = deep;
  const workHours = Math.max(0, Math.round(work * .75));
  const busy = sessionHours + deepHours + workHours;
  const free = Math.max(0, 8 - busy);
  return { free, sessionHours, deepHours, workHours, busy };
}


function _todoBirthdayIndex() {
  const students = _db.students || [];
  const sig = students.map(s => [s.id, s.name, s.lname, s.birth_jalali, s.birthday_jalali, s.birth_date, s.birthday].join('|')).join('~');
  if (_todoBirthdayIndexCache.sig === sig) return _todoBirthdayIndexCache.map;
  const map = new Map();
  students.forEach(s => {
    const raw = s.birth_jalali || s.birthday_jalali || s.birth_date || s.birthday || '';
    if (!raw) return;
    const [,sm,sd] = _jalaliParse(raw);
    const key = `${sm}/${sd}`;
    const name = `${s.name || ''} ${s.lname || ''}`.trim();
    if (!name) return;
    const arr = map.get(key) || [];
    arr.push({ id:s.id, name });
    map.set(key, arr);
  });
  _todoBirthdayIndexCache = { sig, map };
  return map;
}


function _todoCalendarBirthdays(date, force = false) {
  if (!_db.students || (!force && !_todoCalendarFilterActive('birthdays')) || !_todoOccasionCategoryEnabled('birthdays')) return [];
  const [,m,d] = _jalaliParse(date);
  const list = _todoBirthdayIndex().get(`${m}/${d}`) || [];
  const q = (_todoCalendarSearch || '').trim().toLowerCase();
  return q ? list.filter(x => (x.name || '').toLowerCase().includes(q)) : list;
}


function _todoCalendarSearchResultsHtml() {
  const q = (_todoCalendarSearch || '').trim().toLowerCase();
  if (!q) return '';
  const results = [];
  const add = (type, icon, title, subtitle, action) => {
    if (`${title || ''} ${subtitle || ''}`.toLowerCase().includes(q)) results.push({type,icon,title,subtitle,action});
  };
  (_db.todos || []).filter(t => !t.archived).forEach(t => add('task',_todoCategoryMeta(t).icon,t.title || 'کار',DateService.disp(t.date_jalali || ''),`openEditTodo(${Number(t.id)})`));
  (_db.sessions || []).forEach(s => add('session','👥',s.title || s.subject || (META.sessionSingular || 'جلسه'),DateService.disp(s.date_jalali || ''),`openSessionDetail(${Number(s.id)})`));
  (_db.habits || []).filter(h => !h.archived).forEach(h => add('habit',h.icon || '🔥',h.title || 'عادت',h.desc || '',`openHabitDetail(${Number(h.id)})`));
  (_db.todo_calendar_events || []).forEach(e => add('occasion',_todoEventTypeMeta(e.type).icon,e.title || 'مناسبت',DateService.disp(e.date_jalali || ''),`_openTodoDayPopover('${e.date_jalali}')`));
  (_db.reminders || []).filter(r => !r.done).forEach(r => {
    const date = r.due_date_jalali || r.due_date || r.date_jalali || '';
    add('reminder','🔔',r.title || 'یادآوری',DateService.disp(date),`_openTodoDayPopover('${date}')`);
  });
  (_db.key_events || []).forEach(e => add('key_event','⭐',(e.text || '').replace(/<[^>]*>/g,' '),`رویداد مهم · ${DateService.disp(e.date_jalali || e.remind_date || '')}`,`_openTodoDayPopover('${e.date_jalali || e.remind_date || ''}')`));
  (_db.students || []).forEach(s => {
    const raw = s.birth_jalali || s.birthday_jalali || s.birth_date || s.birthday || '';
    if (!raw) return;
    const [,m,d] = _jalaliParse(raw);
    const [y] = _jalaliParse(_todoCalendarCursor || _todayJalaliStr());
    const date = _formatJalali(y,m,d);
    add('birthday','🎂',`${s.name || ''} ${s.lname || ''}`.trim(),`تولد · ${DateService.disp(date)}`,`_openTodoDayPopover('${date}')`);
  });
  Object.entries(_db.todo_day_notes || {}).forEach(([date,note]) => add('note','📝',note,`یادداشت روز · ${DateService.disp(date)}`,`_openTodoDayPopover('${date}')`));
  const shown = results.slice(0,14);
  return `<div class="calendar-search-results">
    ${shown.map(r => `<button type="button" class="calendar-search-result" onclick="${r.action}">
      <span style="font-size:16px">${escapeHtml(r.icon)}</span>
      <span style="min-width:0;flex:1"><b style="display:block;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(r.title)}</b><small style="color:var(--text3)">${escapeHtml(r.subtitle || '')}</small></span>
    </button>`).join('') || '<div style="padding:18px;text-align:center;font-size:12px;color:var(--text3)">نتیجه‌ای پیدا نشد.</div>'}
    ${results.length > shown.length ? `<div style="padding:6px;text-align:center;font-size:10px;color:var(--text3)">و ${fa(results.length-shown.length)} نتیجه دیگر؛ عبارت دقیق‌تری بنویسید.</div>` : ''}
  </div>`;
}


const _IRAN_SOLAR_OCCASIONS = {
  '1/1':[['نوروز','official']], '1/2':[['عید نوروز','official']], '1/3':[['عید نوروز','official']],
  '1/4':[['عید نوروز','official']], '1/6':[['زادروز زرتشت','national']],
  '1/12':[['روز جمهوری اسلامی ایران','official']], '1/13':[['روز طبیعت','official']],
  '1/20':[['روز ملی فناوری هسته‌ای','national']], '1/25':[['روز بزرگداشت عطار نیشابوری','national']],
  '2/1':[['روز بزرگداشت سعدی','national']], '2/2':[['تأسیس سپاه پاسداران','national']],
  '2/10':[['روز ملی خلیج فارس','national']], '2/12':[['روز معلم','national']],
  '2/25':[['روز پاسداشت زبان فارسی و بزرگداشت فردوسی','national']],
  '3/1':[['روز بزرگداشت ملاصدرا','national']], '3/3':[['فتح خرمشهر','national']],
  '3/14':[['رحلت امام خمینی','official']], '3/15':[['قیام ۱۵ خرداد','official']],
  '3/20':[['روز جهانی صنایع دستی','global']], '3/31':[['شهادت دکتر مصطفی چمران','national']],
  '4/7':[['روز قوه قضائیه','national']], '4/10':[['روز صنعت و معدن','national']],
  '4/14':[['روز قلم','national']], '4/25':[['روز بهزیستی و تأمین اجتماعی','national']],
  '5/8':[['روز بزرگداشت شیخ شهاب‌الدین سهروردی','national']], '5/14':[['روز حقوق بشر اسلامی','national']],
  '5/17':[['روز خبرنگار','national']], '5/28':[['سالروز کودتای ۲۸ مرداد','national']],
  '6/1':[['روز بزرگداشت ابوعلی سینا و روز پزشک','national']], '6/4':[['روز کارمند','national']],
  '6/5':[['روز بزرگداشت زکریای رازی و روز داروساز','national']], '6/8':[['روز مبارزه با تروریسم','national']],
  '6/13':[['روز تعاون','national']], '6/27':[['روز شعر و ادب فارسی','national']],
  '6/31':[['آغاز هفته دفاع مقدس','national']], '7/1':[['روز آتش‌نشانی و ایمنی','national']],
  '7/8':[['روز بزرگداشت مولوی','national']], '7/13':[['روز نیروی انتظامی','national']],
  '7/14':[['روز دامپزشکی','national']], '7/20':[['روز بزرگداشت حافظ','national']],
  '7/24':[['روز ملی پارالمپیک','national']], '7/26':[['روز تربیت بدنی و ورزش','national']],
  '8/1':[['روز آمار و برنامه‌ریزی','national']], '8/8':[['روز نوجوان','national']],
  '8/13':[['روز دانش‌آموز','national']], '8/14':[['روز فرهنگ عمومی','national']],
  '8/24':[['روز کتاب و کتاب‌خوانی','national']], '9/7':[['روز نیروی دریایی','national']],
  '9/16':[['روز دانشجو','national']], '9/25':[['روز پژوهش','national']],
  '9/30':[['شب یلدا','national']], '10/5':[['روز ایمنی در برابر زلزله','national']],
  '10/13':[['روز جهانی مقاومت','national']], '10/19':[['قیام مردم قم','national']],
  '10/29':[['روز هوای پاک','national']], '11/12':[['بازگشت امام خمینی به ایران','national']],
  '11/22':[['پیروزی انقلاب اسلامی ایران','official']], '12/5':[['روز بزرگداشت خواجه نصیرالدین طوسی و روز مهندس','national']],
  '12/14':[['روز احسان و نیکوکاری','national']], '12/15':[['روز درختکاری','national']],
  '12/29':[['روز ملی شدن صنعت نفت ایران','official']]
};


const _GLOBAL_GREGORIAN_OCCASIONS = {
  '1/1':'سال نو میلادی', '1/24':'روز جهانی آموزش', '2/4':'روز جهانی مبارزه با سرطان',
  '2/14':'روز ولنتاین', '2/21':'روز جهانی زبان مادری', '3/8':'روز جهانی زنان',
  '3/20':'روز جهانی شادی', '3/21':'روز جهانی نوروز', '3/22':'روز جهانی آب',
  '4/2':'روز جهانی آگاهی از اوتیسم', '4/7':'روز جهانی بهداشت', '4/22':'روز زمین',
  '4/23':'روز جهانی کتاب', '5/1':'روز جهانی کارگر', '5/15':'روز جهانی خانواده',
  '5/17':'روز جهانی ارتباطات', '6/5':'روز جهانی محیط زیست', '6/20':'روز جهانی پناهندگان',
  '7/30':'روز جهانی دوستی', '8/12':'روز جهانی جوانان', '9/8':'روز جهانی سوادآموزی',
  '9/21':'روز جهانی صلح', '9/27':'روز جهانی گردشگری', '10/1':'روز جهانی سالمندان',
  '10/5':'روز جهانی معلم', '10/10':'روز جهانی سلامت روان', '10/16':'روز جهانی غذا',
  '11/14':'روز جهانی دیابت', '11/20':'روز جهانی کودک', '12/1':'روز جهانی ایدز',
  '12/3':'روز جهانی افراد دارای معلولیت', '12/10':'روز جهانی حقوق بشر', '12/25':'کریسمس'
};


const _ISLAMIC_OCCASIONS = {
  '1/1':[['آغاز سال هجری قمری','religious',false]], '1/9':[['تاسوعای حسینی','religious',true]],
  '1/10':[['عاشورای حسینی','religious',true]], '2/20':[['اربعین حسینی','religious',true]],
  '2/28':[['رحلت پیامبر اکرم و شهادت امام حسن مجتبی','religious',true]],
  '2/30':[['شهادت امام رضا','religious',true]], '3/8':[['شهادت امام حسن عسکری','religious',true]],
  '3/17':[['میلاد پیامبر اکرم و امام جعفر صادق','religious',true]],
  '5/13':[['شهادت حضرت فاطمه زهرا','religious',true]], '7/13':[['میلاد امام علی','religious',true]],
  '7/27':[['مبعث پیامبر اکرم','religious',true]], '8/3':[['میلاد امام حسین','religious',false]],
  '8/4':[['میلاد حضرت عباس','religious',false]], '8/5':[['میلاد امام سجاد','religious',false]],
  '8/15':[['میلاد امام مهدی','religious',true]], '9/15':[['میلاد امام حسن مجتبی','religious',false]],
  '9/19':[['شب قدر','religious',false]], '9/21':[['شهادت امام علی','religious',true]],
  '9/23':[['شب قدر','religious',false]], '10/1':[['عید فطر','religious',true]],
  '10/2':[['تعطیل عید فطر','religious',true]], '10/25':[['شهادت امام جعفر صادق','religious',true]],
  '12/10':[['عید قربان','religious',true]], '12/18':[['عید غدیر خم','religious',true]]
};


let _todoIslamicPartsFormatter = null;

function _todoIslamicParts(gy, gm, gd) {
  try {
    _todoIslamicPartsFormatter ||= new Intl.DateTimeFormat('en-u-ca-islamic', {year:'numeric',month:'numeric',day:'numeric',timeZone:'UTC'});
    const parts = Object.fromEntries(_todoIslamicPartsFormatter.formatToParts(new Date(Date.UTC(gy,gm-1,gd))).map(p => [p.type,p.value]));
    return [Number(parts.year), Number(parts.month), Number(parts.day)];
  } catch(e) { return [0,0,0]; }
}

// تقویم رسمی ایران ممکن است به‌دلیل رؤیت هلال با تقویم محاسباتی مرورگر
// یک روز اختلاف داشته باشد. این جدول، اختلاف رسمی هر سال شمسی را نگه می‌دارد.

const _IRAN_OFFICIAL_HIJRI_DAY_OFFSETS = { 1405: 1 };

function _todoOfficialIranIslamicParts(jy, gy, gm, gd) {
  const offset = _IRAN_OFFICIAL_HIJRI_DAY_OFFSETS[jy] || 0;
  const source = new Date(Date.UTC(gy,gm-1,gd));
  source.setUTCDate(source.getUTCDate() - offset);
  return _todoIslamicParts(source.getUTCFullYear(), source.getUTCMonth()+1, source.getUTCDate());
}


function _todoBuiltInOccasions(date, force = false) {
  if (!force && !_todoCalendarFilterActive('occasions')) return [];
  const [jy,jm,jd] = _jalaliParse(date);
  const [gy,gm,gd] = jalaliToGregorian(jy,jm,jd);
  const out = [];
  // ۱۴۰۵/۰۹/۲۰: حساب با تقویم میلادی فقط مناسبت‌های جهانی را می‌بیند (نه مناسبت‌ها و تعطیلات ایران و قمری)
  const iranOcc = !_todoIsGregorianAccount();
  if (iranOcc) (_IRAN_SOLAR_OCCASIONS[`${jm}/${jd}`] || []).forEach(([title,category]) => {
    if (_todoOccasionCategoryEnabled(category)) out.push({id:`solar-${category}-${jm}-${jd}`,title,type:'holiday',category,system:true,officialHoliday:category==='official'});
  });
  if (_todoOccasionCategoryEnabled('global')) {
    const title = _GLOBAL_GREGORIAN_OCCASIONS[`${gm}/${gd}`];
    if (title) out.push({id:`global-${gm}-${gd}`,title,type:'custom',category:'global',system:true});
  }
  if (iranOcc && _todoOccasionCategoryEnabled('religious')) {
    const [,hm,hd] = _todoOfficialIranIslamicParts(jy,gy,gm,gd);
    const next = _addDays(jy,jm,jd,1);
    const ng = jalaliToGregorian(...next);
    const [,nextHm] = _todoOfficialIranIslamicParts(next[0],ng[0],ng[1],ng[2]);
    const islamicItems = [...(_ISLAMIC_OCCASIONS[`${hm}/${hd}`] || [])];
    if (hm === 2 && nextHm === 3 && hd !== 30) islamicItems.push(...(_ISLAMIC_OCCASIONS['2/30'] || []));
    islamicItems.forEach(([title,category,officialHoliday]) => {
      out.push({id:`islamic-${hm}-${hd}`,title,type:'holiday',category,system:true,officialHoliday, hijriDate:`${hm}/${hd}`});
    });
  }
  return out;
}


function _todoIsGregorianAccount() {
  try { return typeof META !== 'undefined' && META && META.calendarType === 'gregorian'; } catch (e) { return false; }
}

function _todoOfficialHolidaysForDate(date) {
  if (_todoIsGregorianAccount()) return []; // تعطیلات رسمی ایران برای حساب میلادی معنا ندارد
  const [jy,jm,jd] = _jalaliParse(date);
  const [gy,gm,gd] = jalaliToGregorian(jy,jm,jd);
  const out = [];
  (_IRAN_SOLAR_OCCASIONS[`${jm}/${jd}`] || []).forEach(([title,category]) => {
    if (category === 'official') out.push(title);
  });
  const [,hm,hd] = _todoOfficialIranIslamicParts(jy,gy,gm,gd);
  const next = _addDays(jy,jm,jd,1);
  const ng = jalaliToGregorian(...next);
  const [,nextHm] = _todoOfficialIranIslamicParts(next[0],ng[0],ng[1],ng[2]);
  const items = [...(_ISLAMIC_OCCASIONS[`${hm}/${hd}`] || [])];
  if (hm === 2 && nextHm === 3 && hd !== 30) items.push(...(_ISLAMIC_OCCASIONS['2/30'] || []));
  items.filter(x => x[2]).forEach(x => out.push(x[0]));
  return out;
}


function _todoEventTypeMeta(type) {
  const t = type === 'anniversary' ? 'wedding_anniversary' : (type || 'custom');
  const map = {
    custom: { icon:'📝', label:'مناسبت شخصی', color:'#60a5fa' },
    birthday: { icon:'🎂', label:'تولد', color:'#ec4899' },
    wedding_anniversary: { icon:'👩‍❤️‍👨', label:'سالگرد ازدواج', color:'#f472b6' },
    holiday: { icon:'🏖️', label:'تعطیل/مناسبت', color:'#f59e0b' },
  };
  return map[t] || map.custom;
}


function _todoEventMatchesDate(e, date) {
  if (!e || !date) return false;
  if (e.date_jalali === date) return true;
  if (!e.date_jalali || !e.repeat || e.repeat === 'none') return false;
  const [ey,em,ed] = _jalaliParse(e.date_jalali);
  const [y,m,d] = _jalaliParse(date);
  const [egy,egm,egd] = jalaliToGregorian(ey,em,ed);
  const [gy,gm,gd] = jalaliToGregorian(y,m,d);
  const elapsedDays = Math.round((Date.UTC(gy,gm-1,gd) - Date.UTC(egy,egm-1,egd)) / 86400000);
  if (elapsedDays < 0) return false;
  if (e.repeat === 'weekly') return elapsedDays % 7 === 0;
  if (e.repeat === 'every_days') {
    const interval = Math.max(1, Number(e.repeat_days) || 1);
    return elapsedDays % interval === 0;
  }
  if (e.repeat === 'monthly') return d === ed;
  if (e.repeat === 'yearly') return m === em && d === ed;
  return false;
}


function _todoCalendarFilterActive(key) {
  return _todoCalendarDataFilters.has(key);
}


function _saveTodoCalendarDataFilters() {
  localStorage.setItem('tp_todo_calendar_data_filters', JSON.stringify([..._todoCalendarDataFilters]));
}


function _toggleTodoCalendarDataFilter(key) {
  if (!_TODO_CALENDAR_FILTER_KEYS.includes(key)) return;
  if (_todoCalendarDataFilters.has(key)) _todoCalendarDataFilters.delete(key);
  else _todoCalendarDataFilters.add(key);
  _saveTodoCalendarDataFilters();
  _renderTodoSurface();
}


function _setAllTodoCalendarDataFilters(enabled) {
  _todoCalendarDataFilters = new Set(enabled ? _TODO_CALENDAR_FILTER_KEYS : []);
  _saveTodoCalendarDataFilters();
  _renderTodoSurface();
}


function _toggleAllTodoCalendarDataFilters() {
  _setAllTodoCalendarDataFilters(_todoCalendarDataFilters.size !== _TODO_CALENDAR_FILTER_KEYS.length);
}


function _todoCalendarTaskDataType(t) {
  const kind = _todoCategoryMeta(t).kind;
  if (kind === 'sessions') return 'sessions';
  if (kind === 'habits') return 'habits';
  return 'tasks';
}


function _todoCalendarHasTaskFilters() {
  return ['tasks','sessions','habits'].some(key => _todoCalendarFilterActive(key));
}


function _todoCalendarDataFilterChipsHtml() {
  const chips = [
    ['tasks','✅','کارها'], ['sessions','👥','جلسات'], ['habits','🔥','عادت‌ها'],
    ['reminders','🔔','یادآورها'], ['occasions','📌','مناسبت‌ها'], ['birthdays','🎂','تولدها']
  ];
  const all = _todoCalendarDataFilters.size === _TODO_CALENDAR_FILTER_KEYS.length;
  return `<details class="todo-calendar-filter-panel" aria-label="فیلتر داده‌های تقویم">
    <summary class="todo-calendar-filter-title">
      <span>فیلتر نمایش تقویم</span>
      <span>${fa(_todoCalendarDataFilters.size)} از ${fa(_TODO_CALENDAR_FILTER_KEYS.length)} نوع فعال</span>
    </summary>
    <div class="todo-calendar-filter-chips">
      <button type="button" class="todo-filter-chip all ${all?'active':''}" onclick="_toggleAllTodoCalendarDataFilters()" aria-pressed="${all}">همه</button>
      ${chips.map(([key,icon,label]) => {
        const active = _todoCalendarFilterActive(key);
        return `<button type="button" class="todo-filter-chip ${active?'active':''}" onclick="_toggleTodoCalendarDataFilter('${key}')" aria-pressed="${active}"><span>${icon}</span>${label}</button>`;
      }).join('')}
      <button type="button" class="todo-filter-clear" onclick="_setAllTodoCalendarDataFilters(false)" ${_todoCalendarDataFilters.size?'':'disabled'}>پاک کردن فیلترها</button>
    </div>
  </details>`;
}


function _toggleCalendarAddMenu() {
  _calendarAddMenuOpen = !_calendarAddMenuOpen;
  _renderTodoSurface();
}


function _closeCalendarAddMenu() {
  if (!_calendarAddMenuOpen) return;
  _calendarAddMenuOpen = false;
  document.querySelectorAll('.calendar-add-menu').forEach(el => el.remove());
}

if (!window._calendarAddMenuDismissBound) {
  window._calendarAddMenuDismissBound = true;
  document.addEventListener('pointerdown', e => {
    if (_calendarAddMenuOpen && !e.target.closest?.('.calendar-add-wrap,.calendar-add-menu,.topbar-calendar-add')) _closeCalendarAddMenu();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') _closeCalendarAddMenu(); });
  document.addEventListener('scroll', _closeCalendarAddMenu, true);
}


function _calendarAddMenuHtml() {
  if (!_calendarAddMenuOpen) return '';
  const item = (kind,icon,label) => `<button type="button" onclick="_tpOpenCalendarCreate('${kind}')">${icon} ${label}</button>`;
  return `<div class="calendar-add-menu" onclick="event.stopPropagation()">
    ${item('task','✅','کار جدید')}
    ${item('session','👥','جلسه')}
    ${item('habit','🔥','عادت')}
    ${item('reminder','🔔','یادآور')}
    ${item('occasion','📌','مناسبت شخصی')}
    ${item('birthday','🎂','تولد')}
  </div>`;
}


async function _openCalendarCreate(kind, date) {
  _calendarAddMenuOpen = false;
  closeCalendarDayPanel();
  if (kind === 'task') return openAddTodo(date);
  if (kind === 'session') {
    await openAddSessionGeneral();
    setTimeout(() => { const input=document.getElementById('f-ses-date'); if(input){input.value=date;input.dispatchEvent(new Event('change',{bubbles:true}));} },0);
    return;
  }
  if (kind === 'habit') return openAddHabit();
  if (kind === 'reminder') {
    openAddReminder();
    setTimeout(() => { const input=document.getElementById('r-date'); if(input) input.value=date; },0);
    return;
  }
  return openAddTodoCalendarEvent(date, kind === 'birthday' ? 'birthday' : 'custom');
}


function _todoCustomEvents(date, force = false) {
  return (_db.todo_calendar_events || []).filter(e => {
    if (!_todoEventMatchesDate(e, date)) return false;
    if (e.type === 'birthday') return (force || _todoCalendarFilterActive('birthdays')) && _todoOccasionCategoryEnabled('birthdays');
    if (e.type === 'wedding_anniversary' || e.type === 'anniversary') return (force || _todoCalendarFilterActive('occasions')) && _todoOccasionCategoryEnabled('anniversaries');
    return (force || _todoCalendarFilterActive('occasions')) && _todoOccasionCategoryEnabled('personal');
  });
}


function _todoEventReminderDate(e, occurrenceDate) {
  const days = Number(e?.remind_days ?? -1);
  if (!Number.isFinite(days) || days < 0 || !occurrenceDate) return '';
  const [jy,jm,jd] = _jalaliParse(occurrenceDate);
  return _formatJalali(..._addDays(jy,jm,jd,-days));
}


function _todoEventReminderItems(date, force = false) {
  if (!force && !_todoCalendarFilterActive('reminders')) return [];
  const out = [];
  (_db.todo_calendar_events || []).forEach(e => {
    const days = Number(e.remind_days ?? -1);
    if (!Number.isFinite(days) || days <= 0 || !e.date_jalali) return;
    const occurrenceDate = _formatJalali(..._addDays(..._jalaliParse(date), days));
    if (_todoEventMatchesDate(e, occurrenceDate)) {
      out.push({ ...e, id:`event-reminder-${e.id}-${occurrenceDate}`, title:`یادآوری: ${e.title}`, date_jalali:date, _reminder:true, _occurrence_date:occurrenceDate, system:true });
    }
  });
  return out;
}


function _todoCalendarEvents(date, force = false) {
  const list = [..._todoBuiltInOccasions(date, force), ..._todoCustomEvents(date, force), ..._todoEventReminderItems(date, force)];
  const q = (_todoCalendarSearch || '').trim().toLowerCase();
  return q ? list.filter(e => `${e.title || ''} ${_todoEventTypeMeta(e.type).label || ''}`.toLowerCase().includes(q)) : list;
}


function _todoCalendarSessions(date, force = false) {
  if (!force && !_todoCalendarFilterActive('sessions')) return [];
  return (_db.sessions || []).filter(s => _jalaliKey(s.date_jalali || s.date || '') === _jalaliKey(date));
}


function _todoCalendarHabits(date, force = false) {
  if (!force && !_todoCalendarFilterActive('habits')) return [];
  const dateKey = _jalaliKey(date);
  return (_db.habits || []).filter(h => {
    if (h.archived) return false;
    if (!h.created_at) return true;
    const created = new Date(h.created_at);
    if (Number.isNaN(created.getTime())) return true;
    const j = gregorianToJalali(created.getFullYear(),created.getMonth()+1,created.getDate());
    return _jalaliKey(_formatJalali(...j)) <= dateKey;
  }).map(h => {
    const customs = typeof _habitCustomOnDate === 'function' ? _habitCustomOnDate(h, date) : [];
    return {
      ...h,
      _doneOnDate: (_db.habit_logs || []).some(l => String(l.habit_id) === String(h.id) && _jalaliKey(l.date) === dateKey && l.done),
      _customAction: customs.map(r => r.action).filter(Boolean).join(' · '),
    };
  });
}


function _todoCalendarPaymentReminders(date, force = false) {
  if (!force && !_todoCalendarFilterActive('reminders')) return [];
  const key = _jalaliKey(date);
  const studentName = id => {
    const s = (_db.students || []).find(x => String(x.id) === String(id));
    return s ? `${s.name || ''} ${s.lname || ''}`.trim() : '';
  };
  const customer = (_db.reminders || []).filter(r => !r.done && _jalaliKey(r.due_date_jalali || r.due_date || r.date_jalali || '') === key)
    .map(r => ({...r,_calendarReminderKind:'customer',_personName:studentName(r.student_id)}));
  const staff = (_db.staff_reminders || []).filter(r => !r.done && _jalaliKey(r.due_date_jalali || r.due_date || '') === key)
    .map(r => ({...r,_calendarReminderKind:'staff'}));
  return [...customer,...staff];
}


function _todoCalendarKeyEvents(date, force = false) {
  if (!force && !_todoCalendarFilterActive('reminders')) return [];
  const key = _jalaliKey(date);
  return (_db.key_events || [])
    .filter(e => _jalaliKey(e.date_jalali || '') === key || (!e.remind_done && _jalaliKey(e.remind_date || '') === key))
    .map(e => {
      const person = (_db.students || []).find(s => String(s.id) === String(e.student_id));
      return {...e,_personName:person ? `${person.name || ''} ${person.lname || ''}`.trim() : ''};
    });
}


function _openTodoCalendarKeyEvent(id) {
  const event = (_db.key_events || []).find(e => String(e.id) === String(id));
  if (!event) return;
  const person = (_db.students || []).find(s => String(s.id) === String(event.student_id));
  const name = person ? `${person.name || ''} ${person.lname || ''}`.trim() : '';
  if (typeof openKeyEvents === 'function' && event.student_id != null) openKeyEvents(event.student_id, name);
}


function _todoMiniSessionHtml(s) {
  const title = s.title || s.subject || `${META.sessionSingular || 'جلسه'}`;
  return `<div class="todo-mini-session" onclick="event.stopPropagation();openSessionDetail(${s.id})" style="display:flex;align-items:center;gap:5px;min-width:0;padding:4px 6px;border-radius:7px;background:rgba(96,165,250,.12);border-right:3px solid #60a5fa;cursor:pointer">
    <span>👥</span><span style="font-size:10px;color:#60a5fa;font-weight:800">${escapeHtml(s.time || '')}</span><span style="font-size:11px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(title)}</span>
  </div>`;
}


function _todoMiniHabitHtml(h) {
  return `<div class="todo-mini-habit" onclick="event.stopPropagation();openHabitDetail(${h.id})" style="display:flex;align-items:center;gap:5px;min-width:0;padding:4px 6px;border-radius:7px;background:${h.color || '#34d399'}18;border-right:3px solid ${h.color || '#34d399'};cursor:pointer">
    <span>${escapeHtml(h.icon || '🔥')}</span><span style="font-size:10px;color:${h.color || '#34d399'};font-weight:800">${h._doneOnDate?'✓':(h._customAction?'🔔':'عادت')}</span><span style="font-size:11px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(h._customAction ? (h.title + ' — ' + h._customAction) : (h.title || ''))}</span>
  </div>`;
}


function _todoMiniReminderHtml(r) {
  return `<div class="todo-mini-reminder" style="display:flex;align-items:center;gap:5px;min-width:0;padding:4px 6px;border-radius:7px;background:rgba(245,158,11,.11);border-right:3px solid #f59e0b">
    <span>🔔</span><span style="font-size:10px;color:#f59e0b;font-weight:800">یادآور</span><span style="font-size:11px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(r.title || 'یادآوری')}${r._personName?' · '+escapeHtml(r._personName):''}</span>
  </div>`;
}


function _todoMiniKeyEventHtml(e) {
  const personName = e._personName || (() => {
    const person = (_db.students || []).find(s => String(s.id) === String(e.student_id));
    return person ? `${person.name || ''} ${person.lname || ''}`.trim() : '';
  })();
  const plainText = (e.text || '').replace(/<[^>]*>/g,' ');
  return `<div class="todo-mini-key-event" onclick="event.stopPropagation();_openTodoCalendarKeyEvent('${_tpOnclickStr(e.id)}')" title="${escapeHtml(personName ? personName + ' · ' + plainText : plainText)}" style="display:flex;align-items:center;gap:5px;min-width:0;padding:4px 6px;border-radius:7px;background:rgba(251,191,36,.10);border-right:3px solid #fbbf24;cursor:${personName?'pointer':'default'}">
    <span>⭐</span><span style="font-size:10px;color:#fbbf24;font-weight:800;flex-shrink:0">رویداد مهم</span>${personName?`<span style="font-size:10px;color:#fde68a;font-weight:900;flex-shrink:0;background:rgba(251,191,36,.14);border:1px solid rgba(251,191,36,.22);border-radius:999px;padding:1px 6px">👤 ${escapeHtml(personName)}</span>`:''}<span style="font-size:11px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(plainText)}</span>
  </div>`;
}


function _todoEventReminderLabel(e) {
  const days = Number(e?.remind_days ?? -1);
  if (!Number.isFinite(days) || days < 0) return '';
  return days === 0 ? 'یادآوری در همان روز' : `یادآوری ${fa(days)} روز قبل`;
}


function _todoEventRepeatLabel(e) {
  const repeat = e?.repeat || 'none';
  if (repeat === 'weekly') return 'هفتگی';
  if (repeat === 'every_days') return `هر ${fa(Math.max(1, Number(e.repeat_days) || 1))} روز`;
  if (repeat === 'monthly') return 'ماهانه';
  if (repeat === 'yearly') return 'سالانه';
  return '';
}


function _syncTodoEventRepeatDays() {
  const wrap = document.getElementById('cal-event-repeat-days-wrap');
  if (wrap) wrap.style.display = document.getElementById('cal-event-repeat')?.value === 'every_days' ? 'block' : 'none';
}


async function _clearStudentBirthday(studentId) {
  const s = (_db.students || []).find(x => x.id == studentId);
  if (!s) return;
  if (!await tpConfirm(`تاریخ تولد این ${_entityWordPlain()} از تقویم حذف شود؟`)) return;
  const before = _studentBeforeEdit(s);
  ['birth_jalali','birthday_jalali','birth_date','birthday'].forEach(k => { if (s[k] !== undefined) s[k] = ''; });
  s.updated_at = new Date().toISOString();
  _stampStudentEdit(s, before);
  _todoBirthdayIndexCache = { sig: '', map: new Map() };
  _save();
  closeModal();
  _renderTodoSurface();
  showToast('تولد از تقویم حذف شد', 'success');
}


function openAddTodoCalendarEvent(date = _todoCalendarSelectedDate || _todayJalaliStr(), presetType = 'custom') {
  openModal('افزودن مناسبت', `
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">عنوان مناسبت</label>
        <input class="form-input" id="cal-event-title" placeholder="مثلاً: سالگرد شروع همکاری">
      </div>
      <div class="form-group">
        <label class="form-label">تاریخ</label>
        <input class="form-input jdate" id="cal-event-date" value="${date}">
      </div>
      <div class="form-group">
        <label class="form-label">نوع</label>
        <select class="form-input" id="cal-event-type">
          <option value="custom" ${presetType==='custom'?'selected':''}>📝 مناسبت شخصی</option>
          <option value="birthday" ${presetType==='birthday'?'selected':''}>🎂 تولد</option>
          <option value="wedding_anniversary" ${presetType==='wedding_anniversary'?'selected':''}>👩‍❤️‍👨 سالگرد ازدواج</option>
          <option value="holiday" ${presetType==='holiday'?'selected':''}>🏖️ تعطیل/مناسبت</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">تکرار</label>
        <select class="form-input" id="cal-event-repeat" onchange="_syncTodoEventRepeatDays()">
          <option value="none">بدون تکرار</option>
          <option value="weekly">هفتگی</option>
          <option value="every_days">هر X روز</option>
          <option value="monthly">ماهانه</option>
          <option value="yearly">سالانه</option>
        </select>
      </div>
      <div class="form-group" id="cal-event-repeat-days-wrap" style="display:none">
        <label class="form-label">تکرار هر چند روز؟</label>
        <input class="form-input" id="cal-event-repeat-days" type="text" data-num min="1" step="1" value="2" inputmode="numeric">
      </div>
      <div class="form-group">
        <label class="form-label">یادآوری</label>
        <select class="form-input" id="cal-event-remind">
          <option value="-1">بدون یادآوری</option>
          <option value="0">همان روز</option>
          <option value="1">۱ روز قبل</option>
          <option value="3">۳ روز قبل</option>
          <option value="7">۷ روز قبل</option>
          <option value="30">۳۰ روز قبل</option>
        </select>
      </div>
    </div>
  `, [
    { label:'ثبت مناسبت', cls:'btn-primary', action:'saveTodoCalendarEvent()' },
    { label:'انصراف', cls:'btn-ghost', action:'closeModal()' },
  ]);
  setTimeout(() => document.querySelectorAll('.modal-overlay.open .jdate, .modal .jdate').forEach(el => attachJalaliDatePicker(el)), 0);
}


function saveTodoCalendarEvent() {
  _todosInit();
  const title = document.getElementById('cal-event-title')?.value.trim();
  const date = document.getElementById('cal-event-date')?.value.trim();
  const type = document.getElementById('cal-event-type')?.value || 'custom';
  const repeat = document.getElementById('cal-event-repeat')?.value || 'none';
  const repeatDays = repeat === 'every_days' ? Math.max(1, +(document.getElementById('cal-event-repeat-days')?.value || 1)) : null;
  const remindDays = +(document.getElementById('cal-event-remind')?.value ?? -1);
  if (!title || !date) { showToast('عنوان و تاریخ مناسبت را وارد کنید', 'error'); return; }
  _db.todo_calendar_events.push({ id:_db._nextId.todo_calendar_events++, title, date_jalali:date, type, repeat, repeat_days:repeatDays, remind_days:remindDays, created_at:new Date().toISOString() });
  _save();
  closeModal();
  _renderTodoSurface();
  showToast('مناسبت اضافه شد', 'success');
}


async function deleteTodoCalendarEvent(id) {
  if (!await tpConfirm('این مناسبت حذف شود؟')) return;
  _db.todo_calendar_events = (_db.todo_calendar_events || []).filter(e => String(e.id) !== String(id));
  _save();
  closeModal();
  _renderTodoSurface();
  showToast('مناسبت حذف شد', 'success');
}


function _saveTodoDayNote(date) {
  const val = document.getElementById('todo-day-note')?.value || '';
  if (!_db.todo_day_notes) _db.todo_day_notes = {};
  _db.todo_day_notes[date] = val.trim();
  _save(false);
}


function _moveTodoToDate(id, date) {
  _todosInit();
  const t = _db.todos.find(x => x.id == id);
  if (!t || !date) return;
  t.date_jalali = date;
  t.archived = false;
  _save();
  _selectTodoCalendarDay(date);
  showToast('تاریخ کار جابه‌جا شد', 'success');
}


function _todoDragStart(event, id) {
  _todoDragId = id;
  event.dataTransfer?.setData('text/plain', String(id));
  event.dataTransfer && (event.dataTransfer.effectAllowed = 'move');
}


function _todoDropOnDate(event, date) {
  event.preventDefault();
  event.stopPropagation();
  const id = event.dataTransfer?.getData('text/plain') || _todoDragId;
  _todoDragId = null;
  if (id) _moveTodoToDate(id, date);
}


function _todoCalendarResponsiveCss() {
  // Calendar layout lives in app.css; keep this helper for older call sites.
  return '';
}

function _todoCategoryMeta(t) {
  const text = `${escapeHtml(t.title || '')} ${escapeHtml(t.description || '')}`.toLowerCase();
  const cat = t.category || '';
  if (/جلسه|کال|ملاقات|رزرو/.test(text)) return { icon:'📅', label:'جلسه', kind:'sessions', color:'#60a5fa' };
  if (/تماس|زنگ|پیگیری/.test(text)) return { icon:'📞', label:'تماس', kind:'call', color:'#38bdf8' };
  if (/آموزش|درس|مطالعه|یادگیری|تمرین|دانش/.test(text)) return { icon:'🧠', label:'آموزش', kind:'education', color:'#22d3ee' };
  if (/ورزش|پیاده|باشگاه|دویدن|روتین|عادت/.test(text) || cat === 'routine') return { icon:'🏃', label:'روتین', kind:'habits', color:'#34d399' };
  if (/پرداخت|هزینه|مالی|قسط|حقوق|پول|فاکتور/.test(text)) return { icon:'💰', label:'مالی', kind:'finance', color:'#f59e0b' };
  if (t.goal_id) return { icon:'🎯', label:'هدف', kind:'goals', color:'var(--accent2)' };
  if (cat === 'personal') return { icon:'👤', label:'شخصی', kind:'personal', color:'var(--accent2)' };
  if (cat === 'clients') return { icon:'👥', label:'مشتریان', kind:'clients', color:'#60a5fa' };
  return { icon:'📝', label:'کار', kind:'task', color:'var(--accent2)' };
}


function _todoStatusColor(t) {
  const meta = _todoCategoryMeta(t);
  if (t.done) return { color:'var(--green)', bg:'rgba(62,207,142,.12)', label:'انجام شده' };
  if (t.priority === 'urgent') return { color:'var(--red)', bg:'rgba(255,107,107,.14)', label:'فوری' };
  if (t.priority === 'high') return { color:'var(--amber)', bg:'rgba(245,158,11,.14)', label:'مهم' };
  if (meta.kind === 'sessions') return { color:'#60a5fa', bg:'rgba(96,165,250,.14)', label:'جلسه' };
  if (meta.kind === 'personal') return { color:'var(--accent2)', bg:'rgba(124,106,247,.14)', label:'شخصی' };
  return { color:meta.color, bg:'rgba(124,106,247,.11)', label:meta.label };
}


function _todoFilteredCalendarTasks(tasks) {
  const q = (_todoCalendarSearch || '').trim().toLowerCase();
  return tasks.filter(t => {
    if (!_todoCalendarFilterActive(_todoCalendarTaskDataType(t))) return false;
    const meta = _todoCategoryMeta(t);
    const hay = `${t.title || ''} ${t.description || ''} ${meta.label || ''}`.toLowerCase();
    if (q && !hay.includes(q)) return false;
    if (['week','month','year'].includes(_todoViewMode)) return true;
    if (_todoCalendarFilter === 'urgent') return t.priority === 'urgent';
    if (_todoCalendarFilter === 'open') return !t.done;
    if (_todoCalendarFilter === 'sessions') return meta.kind === 'sessions';
    if (_todoCalendarFilter === 'habits') return meta.kind === 'habits';
    if (_todoCalendarFilter === 'goals') return !!t.goal_id || meta.kind === 'goals';
    return true;
  });
}


function _todoTimeBucket(t) {
  if (!t.time) return 'بدون ساعت';
  const h = parseInt(String(t.time).split(':')[0], 10);
  if (h < 12) return 'صبح';
  if (h < 17) return 'ظهر';
  return 'عصر';
}


function _todoCalendarStats(tasks, weekCells) {
  const today = _todayJalaliStr();
  const todayKey = _jalaliKey(today);
  const weekKeys = new Set((weekCells || []).map(d => _jalaliKey(_formatJalali(d[0],d[1],d[2]))));
  const active = tasks.filter(t => !t.done).length;
  const todayTasks = tasks.filter(t => t.date_jalali === today);
  const done = tasks.filter(t => t.done && !_todoAwaitingReview(t)).length;
  const overdue = tasks.filter(t => !t.done && t._key < todayKey);
  const weekTasks = weekCells ? tasks.filter(t => weekKeys.has(t._key)) : [];
  const weekDone = weekTasks.filter(t => t.done).length;
  const weekPercent = weekTasks.length ? Math.round((weekDone / weekTasks.length) * 100) : 0;
  const nearest = tasks.filter(t => !t.done && t._key >= todayKey).sort((a,b) => a._key - b._key || (a.time||'').localeCompare(b.time||''))[0];
  return { active, todayTasks, done, overdue, weekTasks, weekDone, weekPercent, nearest };
}


function _todoRangePerformance(tasks, currentKeys, previousKeys) {
  const inSet = (set) => (t) => set.has(t._key);
  const current = tasks.filter(inSet(currentKeys));
  const previous = tasks.filter(inSet(previousKeys));
  const done = current.filter(t => t.done).length;
  const prevDone = previous.filter(t => t.done).length;
  const percent = current.length ? Math.round(done / current.length * 100) : 0;
  const prevPercent = previous.length ? Math.round(prevDone / previous.length * 100) : 0;
  return { total: current.length, done, percent, prevTotal: previous.length, prevDone, prevPercent, delta: percent - prevPercent };
}


function _todoPerformanceReportHtml(title, perf) {
  const delta = perf.delta || 0;
  const deltaColor = delta > 0 ? 'var(--green)' : delta < 0 ? 'var(--red)' : 'var(--text3)';
  const deltaText = perf.prevTotal
    ? (delta > 0 ? `+${fa(delta)}٪ بهتر از بازه قبل` : delta < 0 ? `${fa(delta)}٪ نسبت به بازه قبل` : 'بدون تغییر نسبت به بازه قبل')
    : 'برای مقایسه با بازه قبل داده‌ای نیست';
  return `<div style="background:var(--bg2);border:1px solid var(--border);border-radius:12px;padding:12px;margin-bottom:10px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:10px;flex-wrap:wrap">
      <div>
        <b style="font-size:13px;color:var(--text)">${title}</b>
        <div style="font-size:11px;color:var(--text3);margin-top:4px">${fa(perf.done)} از ${fa(perf.total)} کار انجام شده</div>
      </div>
      <div style="text-align:left">
        <div style="font-size:20px;font-weight:900;color:${perf.percent >= 80 ? 'var(--green)' : perf.percent >= 50 ? 'var(--accent2)' : 'var(--amber)'}">${fa(perf.percent)}٪</div>
        <div style="font-size:11px;font-weight:800;color:${deltaColor};margin-top:2px">${deltaText}</div>
      </div>
    </div>
    <div style="height:8px;background:rgba(255,255,255,.06);border-radius:999px;overflow:hidden">
      <div style="height:100%;width:${perf.percent}%;background:linear-gradient(90deg,var(--green),var(--accent2));border-radius:999px"></div>
    </div>
    ${perf.prevTotal ? `<div style="margin-top:8px;font-size:11px;color:var(--text3)">بازه قبل: ${fa(perf.prevDone)} از ${fa(perf.prevTotal)} کار (${fa(perf.prevPercent)}٪)</div>` : ''}
  </div>`;
}


function _todoDateKeysBetween(startArr, count) {
  return new Set(Array.from({length: count}, (_,i) => {
    const d = _addDays(startArr[0], startArr[1], startArr[2], i);
    return _jalaliKey(_formatJalali(d[0], d[1], d[2]));
  }));
}


function _todoMonthKeys(jy, jm) {
  const days = _jalaliDaysInMonth(jy, jm);
  return _todoDateKeysBetween([jy, jm, 1], days);
}


function _todoYearKeys(jy) {
  const keys = new Set();
  for (let jm = 1; jm <= 12; jm++) {
    _todoMonthKeys(jy, jm).forEach(k => keys.add(k));
  }
  return keys;
}


function _todoWeekRangeLabel(cells) {
  if (!cells || !cells.length) return '';
  const first = cells[0], last = cells[cells.length - 1];
  const a = DateService.dayMonth(_formatJalali(...first));
  const b = DateService.dayMonth(_formatJalali(...last));
  return `${a} تا ${b}`;
}


function _todoMiniEventHtml(t) {
  const meta = _todoCategoryMeta(t);
  const s = _todoStatusColor(t);
  return `<div draggable="true" ondragstart="_todoDragStart(event,${t.id})" onclick="event.stopPropagation();openEditTodo(${t.id})"
    title="${escapeHtml(meta.label)} - ${escapeHtml(t.title)}"
    style="display:flex;align-items:center;gap:5px;min-width:0;padding:4px 6px;border-radius:7px;background:${s.bg};border-right:3px solid ${s.color};cursor:pointer">
    <span style="font-size:12px;line-height:1;flex-shrink:0">${escapeHtml(meta.icon)}</span>
    ${t._repeatPreview ? '<span style="font-size:10px;line-height:1;flex-shrink:0" title="تکرار آینده">🔁</span>' : ''}
    <span style="font-size:10px;color:${s.color};font-weight:800;flex-shrink:0">${t.time ? escapeHtml(_todoTimeRangeLabel(t)) : '•'}</span>
    <span style="font-size:11px;color:${t.done?'var(--text3)':'var(--text)'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-decoration:${t.done?'line-through':'none'}">${escapeHtml(t.title)}</span>
  </div>`;
}


function _openTodoDayPopover(date) {
  _todoCalendarSelectedDate = date || _todayJalaliStr();
  localStorage.setItem('tp_todo_calendar_selected_date', _todoCalendarSelectedDate);
  const list = _todoTasksForCalendar().filter(t => t.date_jalali === _todoCalendarSelectedDate);
  const sessions = _todoCalendarSessions(_todoCalendarSelectedDate, true);
  const habits = _todoCalendarHabits(_todoCalendarSelectedDate, true);
  const reminders = _todoCalendarPaymentReminders(_todoCalendarSelectedDate, true);
  const keyEvents = _todoCalendarKeyEvents(_todoCalendarSelectedDate, true);
  const birthdays = _todoCalendarBirthdays(_todoCalendarSelectedDate, true);
  const events = _todoCalendarEvents(_todoCalendarSelectedDate, true);
  const note = (_db.todo_day_notes && _db.todo_day_notes[_todoCalendarSelectedDate]) || '';
  const section = (icon,title,items,render,empty='موردی ثبت نشده است.') => `<div class="calendar-day-section">
    <div class="calendar-day-section-title"><span>${icon} ${title}</span><span>${fa(items.length)}</span></div>
    <div style="display:flex;flex-direction:column;gap:6px">${items.map(render).join('') || `<span style="font-size:11px;color:var(--text3)">${empty}</span>`}</div>
  </div>`;
  const panel = document.createElement('div');
  panel.className = 'calendar-day-panel-overlay';
  panel.id = 'calendar-day-panel-overlay';
  panel.onclick = e => { if (e.target === panel) closeCalendarDayPanel(); };
  panel.innerHTML = `<aside class="calendar-day-panel" role="dialog" aria-label="جزئیات روز">
    <div class="calendar-day-panel-head">
      <div><b style="font-size:15px;color:var(--text)">جزئیات روز</b><div style="font-size:11px;color:var(--accent2);margin-top:3px">${DateService.disp(_todoCalendarSelectedDate)} · ${jalaliWeekdayName(_todoCalendarSelectedDate)}</div></div>
      <button class="btn btn-ghost btn-sm" onclick="closeCalendarDayPanel()">✕</button>
    </div>
    <div class="calendar-day-create-grid">
      <button class="btn btn-primary btn-sm" onclick="_openCalendarCreate('task','${_todoCalendarSelectedDate}')">✅ کار</button>
      <button class="btn btn-ghost btn-sm" onclick="_openCalendarCreate('session','${_todoCalendarSelectedDate}')">👥 جلسه</button>
      <button class="btn btn-ghost btn-sm" onclick="_openCalendarCreate('habit','${_todoCalendarSelectedDate}')">🔥 عادت</button>
      <button class="btn btn-ghost btn-sm" onclick="_openCalendarCreate('reminder','${_todoCalendarSelectedDate}')">🔔 یادآور</button>
      <button class="btn btn-ghost btn-sm" onclick="_openCalendarCreate('occasion','${_todoCalendarSelectedDate}')">📌 مناسبت</button>
      <button class="btn btn-ghost btn-sm" onclick="_openCalendarCreate('birthday','${_todoCalendarSelectedDate}')">🎂 تولد</button>
    </div>
    ${section('✅','کارها',list,_todoMiniEventHtml)}
    ${section('👥','جلسات',sessions,_todoMiniSessionHtml)}
    ${section('🔥','عادت‌ها',habits,_todoMiniHabitHtml)}
    ${section('🔔','یادآورها',reminders,_todoMiniReminderHtml)}
    ${section('⭐','رویدادهای مهم',keyEvents,_todoMiniKeyEventHtml)}
    ${section('📌','مناسبت‌ها',events,_todoMiniOccasionHtml)}
    ${section('🎂','تولدها',birthdays,_todoMiniBirthdayHtml)}
    <div class="calendar-day-section">
      <div class="calendar-day-section-title"><span>📝 یادداشت روز</span><span style="font-weight:500">ذخیره خودکار</span></div>
      <textarea class="form-textarea" id="todo-day-note" rows="4" oninput="_saveTodoDayNote('${_todoCalendarSelectedDate}')" placeholder="یادداشت این روز...">${escapeHtml(note)}</textarea>
    </div>
  </aside>`;
  closeCalendarDayPanel();
  document.body.appendChild(panel);
}


function closeCalendarDayPanel() {
  document.getElementById('calendar-day-panel-overlay')?.remove();
}


function _calendarDateFromJalali(date = _todoCalendarCursor || _todayJalaliStr()) {
  const [jy,jm,jd] = _jalaliParse(date);
  const [gy,gm,gd] = jalaliToGregorian(jy,jm,jd);
  return new Date(gy, gm - 1, gd);
}


function _jalaliFromDateObj(date) {
  const [jy,jm,jd] = gregorianToJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
  return _formatJalali(jy,jm,jd);
}


function _calendarModeLabel() {
  return DateService.isGregorian() ? 'میلادی' : 'شمسی';
}


function _calendarPeriodLabel() {
  const view = ['week','month','year'].includes(_todoViewMode) ? _todoViewMode : 'month';
  if (DateService.isGregorian()) {
    const d = _calendarDateFromJalali(_todoCalendarCursor || _todayJalaliStr());
    const months = GMONTHS; // نام فارسی ماه‌های میلادی
    if (view === 'year') return `سال ${fa(d.getFullYear())}`;
    if (view === 'month') return `${months[d.getMonth()]} ${fa(d.getFullYear())}`;
    const start = new Date(d);
    start.setDate(d.getDate() - ((d.getDay() + 1) % 7));
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return `${fa(start.getDate())} ${months[start.getMonth()]} تا ${fa(end.getDate())} ${months[end.getMonth()]}`;
  }
  const [jy,jm] = _jalaliParse(_todoCalendarCursor || _todayJalaliStr());
  if (view === 'year') return `سال ${fa(jy)}`;
  if (view === 'month') return `${JMONTHS[jm - 1]} ${fa(jy)}`;
  const cells = (() => {
    const [cy,cm,cd] = _jalaliParse(_todoCalendarCursor || _todayJalaliStr());
    const [gy,gm,gd] = jalaliToGregorian(cy,cm,cd);
    const dow = new Date(gy,gm - 1,gd).getDay();
    const daysFromSaturday = (dow + 1) % 7;
    const start = _addDays(cy,cm,cd,-daysFromSaturday);
    return [start, _addDays(start[0],start[1],start[2],6)];
  })();
  return `${fa(cells[0][2])} ${JMONTHS[cells[0][1]-1]} تا ${fa(cells[1][2])} ${JMONTHS[cells[1][1]-1]}`;
}


function _calendarPageHeaderHtml() {
  const view = ['week','month','year'].includes(_todoViewMode) ? _todoViewMode : 'month';
  const option = (value, label) => `<option value="${value}" ${view === value ? 'selected' : ''}>${label}</option>`;
  return `<div class="todo-calendar-header">
    <div class="todo-calendar-header-main" style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap">
      <div>
        <div class="todo-calendar-period-title">${_calendarPeriodLabel()}</div>
      </div>
      <div class="calendar-add-wrap">
        <button class="btn btn-primary btn-sm" onclick="event.stopPropagation();_toggleCalendarAddMenu()">+ افزودن <span style="font-size:9px">⌄</span></button>
        ${_calendarAddMenuHtml()}
      </div>
    </div>
    <div class="todo-calendar-toolbar" style="margin-top:12px;margin-bottom:0">
      <div class="todo-calendar-toolbar-row">
        <div class="todo-calendar-mode-row">
          <label class="todo-overview-select" title="نمای تقویم">
            <span>نمای تقویم</span>
            <select onchange="_setTodoViewMode(this.value)" aria-label="نمای تقویم">
              ${option('week','هفته')}
              ${option('month','ماه')}
              ${option('year','سال')}
            </select>
          </label>
        </div>
        <div class="todo-calendar-nav-row">
          <button class="btn btn-ghost btn-sm" onclick="_todoCalendarShift(-1)">قبلی</button>
          <button class="btn btn-ghost btn-sm" onclick="_todoCalendarToday()">امروز</button>
          <button class="btn btn-ghost btn-sm" onclick="_todoCalendarShift(1)">بعدی</button>
        </div>
      </div>
      <div class="todo-calendar-search-row">
        <div class="todo-calendar-search-box ${(_todoCalendarSearchOpen || _todoCalendarSearch) ? 'open' : ''}">
          <button type="button" class="btn btn-ghost btn-sm todo-calendar-search-trigger ${_todoCalendarSearch ? 'active' : ''}" onpointerdown="event.preventDefault();_toggleTodoCalendarSearch(event)" onclick="return false" title="جستجو" aria-label="جستجو">🔍</button>
          <input class="input" id="todo-calendar-search" value="${escapeHtml(_todoCalendarSearch)}" onfocus="_openTodoCalendarSearch()" onblur="_maybeCloseTodoCalendarSearch()" oninput="_setTodoCalendarSearch(this.value)" placeholder="جستجوی کار یا مناسبت..." style="min-width:220px;max-width:360px;height:38px">
          ${_todoCalendarSearchResultsHtml()}
        </div>
        <label class="todo-calendar-repeat-toggle" style="display:flex;align-items:center;gap:6px;color:var(--text2);font-size:12px;background:rgba(255,255,255,.04);border:1px solid var(--border);border-radius:10px;padding:8px 10px">
          <input type="checkbox" ${_todoCalendarShowRepeats?'checked':''} onchange="_toggleTodoCalendarRepeats(this.checked)">
          نمایش تکرارها
        </label>
      </div>
      ${_todoCalendarDataFilterChipsHtml()}
    </div>
  </div>`;
}


function _todoMiniOccasionHtml(e) {
  const meta = _todoEventTypeMeta(e.type);
  const color = e._reminder ? '#f59e0b' : (e.category === 'religious' ? '#34d399' : e.category === 'global' ? '#60a5fa' : meta.color);
  const label = e._reminder ? 'یادآور' : e.category === 'official' ? 'تعطیل رسمی' : e.category === 'religious' ? 'مذهبی' : e.category === 'global' ? 'جهانی' : meta.label;
  return `<div class="todo-mini-occasion" title="${escapeHtml(label)} — ${escapeHtml(e.title)}"
    style="display:flex;align-items:center;gap:5px;min-width:0;padding:4px 6px;border-radius:7px;background:${color}18;border-right:3px solid ${color}">
    <span style="font-size:11px;line-height:1;flex-shrink:0">${e._reminder?'🔔':meta.icon}</span>
    <span style="font-size:10px;color:${color};font-weight:800;flex-shrink:0">${escapeHtml(label)}</span>
    <span style="font-size:11px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(e.title)}</span>
  </div>`;
}


function _todoMiniBirthdayHtml(b) {
  return `<div class="todo-mini-birthday" title="تولد ${escapeHtml(b.name)}" style="display:flex;align-items:center;gap:5px;min-width:0;padding:4px 6px;border-radius:7px;background:rgba(236,72,153,.11);border-right:3px solid #ec4899">
    <span style="font-size:11px">🎂</span><span style="font-size:10px;color:#ec4899;font-weight:800">تولد</span>
    <span style="font-size:11px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(b.name)}</span>
  </div>`;
}


function _renderGregorianTodoCalendarView() {
  const allTasks = _todoTasksForCalendar();
  const tasks = _todoFilteredCalendarTasks(allTasks);
  const today = _todayJalaliStr();
  const todayKey = _jalaliKey(today);
  const cursorDate = _calendarDateFromJalali(_todoCalendarCursor || today);
  const byDate = new Map();
  tasks.forEach(t => {
    const arr = byDate.get(t.date_jalali) || [];
    arr.push(t);
    byDate.set(t.date_jalali, arr);
  });
  const months = ['ژانویه','فوریه','مارس','آوریل','مه','ژوئن','ژوئیه','اوت','سپتامبر','اکتبر','نوامبر','دسامبر'];
  const weekDays = ['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
  const selectedDate = _todoCalendarSelectedDate || today;
  const dateKey = (d) => _jalaliKey(_jalaliFromDateObj(d));
  const weekStart = (d) => {
    const start = new Date(d);
    start.setDate(d.getDate() - ((d.getDay() + 1) % 7));
    return start;
  };
  const weekCells = Array.from({ length: 7 }, (_,i) => {
    const d = weekStart(cursorDate);
    d.setDate(d.getDate() + i);
    const j = _jalaliFromDateObj(d);
    const [jy,jm,jd] = _jalaliParse(j);
    return [jy,jm,jd];
  });
  const stats = _todoCalendarStats(tasks, weekCells);
  const statChip = (label, value, color='var(--text)') => `<div style="background:rgba(255,255,255,.035);border:1px solid var(--border);border-radius:10px;padding:8px 10px;min-width:92px">
    <div style="font-size:10px;color:var(--text3);margin-bottom:3px">${label}</div>
    <div style="font-size:16px;font-weight:900;color:${color}">${value}</div>
  </div>`;
  const listPreview = (title, list, empty) => `<div style="background:var(--bg2);border:1px solid var(--border);border-radius:12px;padding:10px">
    <div style="font-size:12px;font-weight:900;color:var(--text);margin-bottom:8px">${title}</div>
    <div style="display:flex;flex-direction:column;gap:6px">${list.slice(0,5).map(_todoMiniEventHtml).join('') || `<span style="font-size:11px;color:var(--text3)">${empty}</span>`}</div>
  </div>`;
  const mobileRangeList = (title, list, rawList = list) => {
    const sorted = [...rawList].sort((a,b) => a._key - b._key || (a.time||'').localeCompare(b.time||''));
    const filterNames = { all:'همه', urgent:'فوری', open:'انجام نشده', sessions:'جلسات', habits:'عادت‌ها', goals:'اهداف' };
    const filterHint = !sorted.length && rawList.length && _todoCalendarFilter !== 'all'
      ? `<div style="font-size:12px;color:var(--amber);line-height:1.8;background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.22);border-radius:10px;padding:9px">
          فیلتر «${filterNames[_todoCalendarFilter] || _todoCalendarFilter}» فعال است.
          <button class="btn btn-primary btn-sm" onclick="_setTodoCalendarFilter('all')" style="height:30px;margin-top:8px;width:100%;justify-content:center">نمایش همه</button>
        </div>` : '';
    return `<div class="todo-calendar-mobile-range-list">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
        <b style="font-size:12px;color:var(--text)">${title}</b>
        <span style="font-size:11px;color:var(--text3)">${fa(sorted.length)} کار</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px">${sorted.map(_todoMiniEventHtml).join('') || filterHint || '<span style="font-size:11px;color:var(--text3)">در این بازه کاری ثبت نشده است.</span>'}</div>
    </div>`;
  };
  const dayCard = (dateObj, opts = {}) => {
    const date = _jalaliFromDateObj(dateObj);
    const list = byDate.get(date) || [];
    const isToday = _jalaliKey(date) === todayKey;
    const isSelected = date === selectedDate;
    const isWeekend = dateObj.getDay() === 0 || dateObj.getDay() === 6;
    const heat = _todoCalendarHeat(list);
    const birthdays = _todoCalendarBirthdays(date);
    const events = _todoCalendarEvents(date);
    const sessions = _todoCalendarSessions(date);
    const habits = _todoCalendarHabits(date);
    const paymentReminders = _todoCalendarPaymentReminders(date);
    const keyEvents = _todoCalendarKeyEvents(date);
    const officialHolidays = _todoOfficialHolidaysForDate(date);
    const isOfficialDay = officialHolidays.length > 0 || dateObj.getDay() === 5;
    const calendarItemsCount = list.length + birthdays.length + events.length + sessions.length + habits.length + paymentReminders.length + keyEvents.length;
    const hasNote = !!(_db.todo_day_notes && _db.todo_day_notes[date]);
    const hasRepeat = list.some(t => (t.repeat && t.repeat !== 'none') || t._repeatPreview);
    const doneCount = list.filter(t => t.done).length;
    const remain = Math.max(0, list.length - doneCount);
    const visibleCount = _todoViewMode === 'week' ? 6 : 2;
    const shownCalendarCount = Math.min(events.length,_todoViewMode==='week'?3:1) + Math.min(birthdays.length,_todoViewMode==='week'?2:1) + Math.min(sessions.length,_todoViewMode==='week'?2:1) + Math.min(habits.length,_todoViewMode==='week'?2:1) + Math.min(paymentReminders.length,_todoViewMode==='week'?2:1) + Math.min(keyEvents.length,_todoViewMode==='week'?2:1) + Math.min(list.length,visibleCount);
    const hiddenCalendarCount = Math.max(0,calendarItemsCount-shownCalendarCount);
    const faded = opts.faded ? '.38' : '1';
    return `<div class="todo-day-card" onclick="_openTodoDayPopover('${date}')" ondragover="event.preventDefault()" ondrop="_todoDropOnDate(event,'${date}')"
      style="min-height:${calendarItemsCount ? (_todoViewMode==='week'?'154px':'96px') : (_todoViewMode==='week'?'76px':'58px')};padding:8px;border:1px solid ${isSelected?'var(--accent2)':isToday?'var(--accent2)':isOfficialDay?'rgba(255,107,107,.55)':isWeekend?'rgba(96,165,250,.30)':heat.border};border-top:${isToday?'3px solid var(--accent2)':isSelected?'3px solid var(--accent2)':isOfficialDay?'3px solid var(--red)':'1px solid '+(isWeekend?'rgba(96,165,250,.30)':heat.border)};border-radius:10px;background:${isSelected?'rgba(124,106,247,.18)':isToday?'rgba(124,106,247,.16)':isOfficialDay?'rgba(255,107,107,.075)':isWeekend?'rgba(96,165,250,.055)':heat.bg};opacity:${faded};overflow:hidden;cursor:pointer">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:6px;margin-bottom:${calendarItemsCount?'7px':'0'}">
        <div>
          <div style="font-size:12px;color:${isOfficialDay?'var(--red)':isToday||isSelected?'var(--accent2)':isWeekend?'#60a5fa':'var(--text3)'};font-weight:900">${fa(dateObj.getDate())} ${isToday?'<span style="font-size:9px;background:rgba(124,106,247,.22);border-radius:999px;padding:1px 5px;margin-right:3px">امروز</span>':''} ${isOfficialDay?'🔴':''} ${birthdays.length?'🎂':''} ${events.map(e=>e._reminder?'🔔':_todoEventTypeMeta(e.type).icon).join('')} ${keyEvents.length?'⭐':''} ${hasRepeat?'🔁':''} ${hasNote?'📝':''}</div>
          ${list.length ? `<div style="font-size:9px;color:var(--text3);margin-top:3px">${fa(list.length)} کار · ${fa(doneCount)} انجام · ${fa(remain)} مانده</div>` : ''}
        </div>
        ${list.length ? `<span title="${escapeHtml(heat.label)}" style="font-size:10px;color:var(--text3);background:rgba(255,255,255,.05);border-radius:999px;padding:2px 6px">${fa(list.length)}</span>` : ''}
      </div>
      <div style="display:flex;flex-direction:column;gap:4px">
        ${events.slice(0, _todoViewMode==='week'?3:1).map(_todoMiniOccasionHtml).join('')}
        ${birthdays.slice(0, _todoViewMode==='week'?2:1).map(_todoMiniBirthdayHtml).join('')}
        ${sessions.slice(0, _todoViewMode==='week'?2:1).map(_todoMiniSessionHtml).join('')}
        ${habits.slice(0, _todoViewMode==='week'?2:1).map(_todoMiniHabitHtml).join('')}
        ${paymentReminders.slice(0, _todoViewMode==='week'?2:1).map(_todoMiniReminderHtml).join('')}
        ${keyEvents.slice(0, _todoViewMode==='week'?2:1).map(_todoMiniKeyEventHtml).join('')}
        ${list.slice(0, visibleCount).map(_todoMiniEventHtml).join('')}
        ${hiddenCalendarCount ? `<button class="todo-more-badge" onclick="event.stopPropagation();_openTodoDayPopover('${date}')" title="نمایش همه آیتم‌ها">+${fa(hiddenCalendarCount)}</button>` : ''}
      </div>
    </div>`;
  };

  if (_todoViewMode === 'week') {
    const start = weekStart(cursorDate);
    const cells = Array.from({length:7}, (_,i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
    const weekKeys = new Set(cells.map(dateKey));
    const prev = new Date(start); prev.setDate(start.getDate() - 7);
    const prevKeys = new Set(Array.from({length:7}, (_,i) => { const d = new Date(prev); d.setDate(prev.getDate() + i); return dateKey(d); }));
    const weekPerf = _todoRangePerformance(allTasks, weekKeys, prevKeys);
    const weekTasks = tasks.filter(t => weekKeys.has(t._key));
    const rawWeekTasks = allTasks.filter(t => weekKeys.has(t._key));
    return `<div class="todo-calendar-week-layout">
      <div class="todo-calendar-week-grid">
        ${cells.map((d,i)=>`<div><div class="todo-calendar-week-day-label" style="font-size:11px;color:${i===0||i===6?'#60a5fa':'var(--text3)'};font-weight:800;margin-bottom:6px;text-align:center">${weekDays[i]}</div>${dayCard(d)}</div>`).join('')}
      </div>
      ${mobileRangeList('فهرست کارهای این هفته', weekTasks, rawWeekTasks)}
      <div class="todo-calendar-side">
        ${_todoPerformanceReportHtml('گزارش عملکرد هفته', weekPerf)}
        ${listPreview('کارهای امروز', stats.todayTasks, 'امروز کاری ندارید.')}
        ${listPreview('عقب‌افتاده‌ها', stats.overdue, 'کار عقب‌افتاده‌ای نیست.')}
        ${listPreview('نزدیک‌ترین موعد', stats.nearest ? [stats.nearest] : [], 'موعد نزدیکی وجود ندارد.')}
      </div>
    </div>`;
  }

  if (_todoViewMode === 'month') {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const first = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = (first.getDay() + 1) % 7; i > 0; i--) { const d = new Date(year, month, 1 - i); cells.push({ d, faded:true }); }
    for (let day = 1; day <= daysInMonth; day++) cells.push({ d:new Date(year, month, day), faded:false });
    while (cells.length % 7 !== 0) {
      const last = cells[cells.length - 1].d;
      const d = new Date(last); d.setDate(last.getDate() + 1);
      cells.push({ d, faded:true });
    }
    const monthKeys = new Set(Array.from({length:daysInMonth}, (_,i) => dateKey(new Date(year, month, i + 1))));
    const prevDays = new Date(year, month, 0).getDate();
    const prevKeys = new Set(Array.from({length:prevDays}, (_,i) => dateKey(new Date(year, month - 1, i + 1))));
    const monthTasks = tasks.filter(t => monthKeys.has(t._key));
    const rawMonthTasks = allTasks.filter(t => monthKeys.has(t._key));
    return `<div class="todo-calendar-month-layout">
      <div>
        ${_todoPerformanceReportHtml('گزارش عملکرد ماه', _todoRangePerformance(allTasks, monthKeys, prevKeys))}
        <div class="todo-calendar-month-grid">
          ${weekDays.map(w=>`<div style="font-size:10px;color:var(--text3);font-weight:700;text-align:center;padding-bottom:2px">${w}</div>`).join('')}
          ${cells.map(x=>dayCard(x.d,{faded:x.faded})).join('')}
        </div>
        ${mobileRangeList('فهرست کارهای این ماه', monthTasks, rawMonthTasks)}
      </div>
    </div>`;
  }

  const year = cursorDate.getFullYear();
  const yearKeys = new Set();
  for (let month = 0; month < 12; month++) {
    const days = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= days; day++) yearKeys.add(dateKey(new Date(year, month, day)));
  }
  const prevYearKeys = new Set();
  for (let month = 0; month < 12; month++) {
    const days = new Date(year - 1, month + 1, 0).getDate();
    for (let day = 1; day <= days; day++) prevYearKeys.add(dateKey(new Date(year - 1, month, day)));
  }
  const monthCards = Array.from({length:12}, (_,month) => {
    const days = new Date(year, month + 1, 0).getDate();
    let count = 0;
    const dayDots = Array.from({length:days}, (_,idx) => {
      const d = new Date(year, month, idx + 1);
      const date = _jalaliFromDateObj(d);
      const list = byDate.get(date) || [];
      count += list.length;
      const heat = _todoCalendarHeat(list);
      const birthdays = _todoCalendarBirthdays(date);
      const events = _todoCalendarEvents(date);
      const officialHolidays = _todoOfficialHolidaysForDate(date);
      const isSelected = date === selectedDate;
      return `<button onclick="_openTodoWeekFromDate('${date}')" title="${fa(d.getDate())} ${months[month]} ${fa(year)} · ${fa(list.length)} کار"
        style="width:14px;height:14px;border-radius:3px;border:1px solid ${isSelected?'var(--accent2)':officialHolidays.length?'var(--red)':heat.border};background:${officialHolidays.length?'rgba(255,107,107,.18)':heat.bg};padding:0;cursor:pointer;position:relative">
          ${birthdays.length?'<span style="position:absolute;inset:auto -3px -7px auto;font-size:8px">🎂</span>':''}
          ${events.length?`<span style="position:absolute;inset:-8px auto auto -3px;font-size:8px">${events[0]._reminder?'🔔':_todoEventTypeMeta(events[0].type).icon}</span>`:''}
        </button>`;
    }).join('');
    return `<div class="todo-calendar-year-card">
      <button onclick="_tpTodoCalCursor('${_jalaliFromDateObj(new Date(year, month, 1))}','month')"
        style="all:unset;display:flex;justify-content:space-between;align-items:center;width:100%;cursor:pointer;margin-bottom:8px">
        <b style="font-size:13px;color:var(--text)">${months[month]}</b>
        <span style="font-size:11px;color:var(--text3)">${fa(count)} کار</span>
      </button>
      <div class="todo-calendar-year-dots">${dayDots}</div>
    </div>`;
  }).join('');
  const yearTasks = tasks.filter(t => yearKeys.has(t._key));
  const rawYearTasks = allTasks.filter(t => yearKeys.has(t._key));
  return `<div class="todo-calendar-year-head" style="display:flex;align-items:center;justify-content:space-between;margin:2px 0 10px">
    <div style="font-size:15px;font-weight:800;color:var(--text)">${fa(year)}</div>
    <div class="todo-calendar-legend" style="display:flex;gap:8px;font-size:11px;color:var(--text3);align-items:center;flex-wrap:wrap">
      <span>Light</span><span style="width:14px;height:14px;border-radius:3px;background:rgba(34,197,94,.12);border:1px solid rgba(34,197,94,.38)"></span>
      <span>Medium</span><span style="width:14px;height:14px;border-radius:3px;background:rgba(245,158,11,.13);border:1px solid rgba(245,158,11,.42)"></span>
      <span>Busy</span><span style="width:14px;height:14px;border-radius:3px;background:rgba(249,115,22,.14);border:1px solid rgba(249,115,22,.48)"></span>
      <span>Heavy</span><span style="width:14px;height:14px;border-radius:3px;background:rgba(239,68,68,.16);border:1px solid rgba(239,68,68,.55)"></span>
    </div>
  </div>
  ${_todoPerformanceReportHtml('گزارش عملکرد سال', _todoRangePerformance(allTasks, yearKeys, prevYearKeys))}
  <div class="todo-calendar-year-layout">
    <div class="todo-calendar-year-grid">${monthCards}</div>
    ${mobileRangeList('فهرست کارهای امسال', yearTasks, rawYearTasks)}
  </div>`;
}


function _renderTodoCalendarView() {
  if (DateService.isGregorian()) return _renderGregorianTodoCalendarView();
  const allTasks = _todoTasksForCalendar();
  const tasks = _todoFilteredCalendarTasks(allTasks);
  const today = _todayJalaliStr();
  const todayKey = _jalaliKey(today);
  const [cy, cm, cd] = _jalaliParse(_todoCalendarCursor || today);
  const byDate = new Map();
  tasks.forEach(t => {
    const arr = byDate.get(t.date_jalali) || [];
    arr.push(t);
    byDate.set(t.date_jalali, arr);
  });

  const weekStartFromCursor = () => {
    const [gy,gm,gd] = jalaliToGregorian(cy,cm,cd);
    const dow = new Date(gy,gm-1,gd).getDay();
    const daysFromSaturday = (dow + 1) % 7;
    const start = _addDays(cy,cm,cd,-daysFromSaturday);
    return Array.from({length:7}, (_,i) => _addDays(start[0],start[1],start[2],i));
  };
  const activeWeekCells = weekStartFromCursor();
  const stats = _todoCalendarStats(tasks, activeWeekCells);

  const statChip = (label, value, color='var(--text)') => `<div style="background:rgba(255,255,255,.035);border:1px solid var(--border);border-radius:10px;padding:8px 10px;min-width:92px">
    <div style="font-size:10px;color:var(--text3);margin-bottom:3px">${label}</div>
    <div style="font-size:16px;font-weight:900;color:${color}">${value}</div>
  </div>`;

  const listPreview = (title, list, empty) => `<div style="background:var(--bg2);border:1px solid var(--border);border-radius:12px;padding:10px">
    <div style="font-size:12px;font-weight:900;color:var(--text);margin-bottom:8px">${title}</div>
    <div style="display:flex;flex-direction:column;gap:6px">${list.slice(0,5).map(_todoMiniEventHtml).join('') || `<span style="font-size:11px;color:var(--text3)">${empty}</span>`}</div>
  </div>`;

  const mobileRangeList = (title, list, rawList = list) => {
    const sorted = [...rawList].sort((a,b) => a._key - b._key || (a.time||'').localeCompare(b.time||''));
    const filterNames = { all:'همه', urgent:'فوری', open:'انجام نشده', sessions:'جلسات', habits:'عادت‌ها', goals:'اهداف' };
    const filterHint = !sorted.length && rawList.length && _todoCalendarFilter !== 'all'
      ? `<div style="font-size:12px;color:var(--amber);line-height:1.8;background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.22);border-radius:10px;padding:9px">
          فیلتر «${filterNames[_todoCalendarFilter] || _todoCalendarFilter}» فعال است و کارهای این بازه را پنهان کرده.
          <button class="btn btn-primary btn-sm" onclick="_setTodoCalendarFilter('all')" style="height:30px;margin-top:8px;width:100%;justify-content:center">نمایش همه کارها</button>
        </div>`
      : '';
    return `<div class="todo-calendar-mobile-range-list">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
        <b style="font-size:12px;color:var(--text)">${title}</b>
        <span style="font-size:11px;color:var(--text3)">${fa(sorted.length)} کار</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px">
        ${sorted.map(_todoMiniEventHtml).join('') || filterHint || '<span style="font-size:11px;color:var(--text3)">در این بازه کاری ثبت نشده است.</span>'}
      </div>
    </div>`;
  };

  const selectedDate = _todoCalendarSelectedDate || today;
  const dayCard = (jy,jm,jd, opts={}) => {
    const date = _formatJalali(jy,jm,jd);
    const list = byDate.get(date) || [];
    const isToday = _jalaliKey(date) === todayKey;
    const isSelected = date === selectedDate;
    const isFriday = opts.weekIndex === 6;
    const heat = _todoCalendarHeat(list);
    const birthdays = _todoCalendarBirthdays(date);
    const events = _todoCalendarEvents(date);
    const sessions = _todoCalendarSessions(date);
    const habits = _todoCalendarHabits(date);
    const paymentReminders = _todoCalendarPaymentReminders(date);
    const keyEvents = _todoCalendarKeyEvents(date);
    const officialHolidays = _todoOfficialHolidaysForDate(date);
    const isOfficialDay = isFriday || officialHolidays.length > 0;
    const calendarItemsCount = list.length + birthdays.length + events.length + sessions.length + habits.length + paymentReminders.length + keyEvents.length;
    const hasNote = !!(_db.todo_day_notes && _db.todo_day_notes[date]);
    const hasRepeat = list.some(t => t.repeat && t.repeat !== 'none' || t._repeatPreview);
    const faded = opts.faded ? '.38' : '1';
    const doneCount = list.filter(t => t.done).length;
    const remain = Math.max(0, list.length - doneCount);
    const visibleCount = _todoViewMode === 'week' ? 6 : 2;
    const shownCalendarCount = Math.min(events.length,_todoViewMode==='week'?3:1) + Math.min(birthdays.length,_todoViewMode==='week'?2:1) + Math.min(sessions.length,_todoViewMode==='week'?2:1) + Math.min(habits.length,_todoViewMode==='week'?2:1) + Math.min(paymentReminders.length,_todoViewMode==='week'?2:1) + Math.min(keyEvents.length,_todoViewMode==='week'?2:1) + Math.min(list.length,visibleCount);
    const hiddenCalendarCount = Math.max(0,calendarItemsCount-shownCalendarCount);
    let shownCount = 0;
    const grouped = ['صبح','ظهر','عصر','بدون ساعت'].map(bucket => {
      const items = list.filter(t => _todoTimeBucket(t) === bucket).filter(() => shownCount++ < visibleCount);
      if (!items.length) return '';
      return `<div style="display:flex;flex-direction:column;gap:4px">
        ${_todoViewMode === 'week' ? `<div style="font-size:9px;color:var(--text3);font-weight:800;margin-top:2px">${bucket}</div>` : ''}
        ${items.map(_todoMiniEventHtml).join('')}
      </div>`;
    }).join('');
    return `<div class="todo-day-card" onclick="_openTodoDayPopover('${date}')" ondragover="event.preventDefault()" ondrop="_todoDropOnDate(event,'${date}')"
      style="min-height:${calendarItemsCount ? (_todoViewMode==='week'?'154px':'96px') : (_todoViewMode==='week'?'76px':'58px')};padding:8px;border:1px solid ${isSelected?'var(--accent2)':isToday?'var(--accent2)':isOfficialDay?'rgba(255,107,107,.55)':heat.border};border-top:${isToday?'3px solid var(--accent2)':isSelected?'3px solid var(--accent2)':isOfficialDay?'3px solid var(--red)':'1px solid '+heat.border};border-radius:10px;background:${isSelected?'rgba(124,106,247,.18)':isToday?'rgba(124,106,247,.16)':isOfficialDay?'rgba(255,107,107,.075)':heat.bg};opacity:${faded};overflow:hidden;cursor:pointer">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:6px;margin-bottom:${calendarItemsCount?'7px':'0'}">
        <div>
          <div style="font-size:12px;color:${isOfficialDay?'var(--red)':isToday||isSelected?'var(--accent2)':'var(--text3)'};font-weight:900">${fa(jd)} ${isToday?'<span style="font-size:9px;background:rgba(124,106,247,.22);border-radius:999px;padding:1px 5px;margin-right:3px">امروز</span>':''} ${isOfficialDay?'🔴':''} ${birthdays.length?'🎂':''} ${events.map(e=>e._reminder?'🔔':_todoEventTypeMeta(e.type).icon).join('')} ${keyEvents.length?'⭐':''} ${hasRepeat?'🔁':''} ${hasNote?'📝':''}</div>
          ${list.length ? `<div style="font-size:9px;color:var(--text3);margin-top:3px">${fa(list.length)} کار · ${fa(doneCount)} انجام · ${fa(remain)} مانده</div>` : ''}
        </div>
        ${list.length ? `<span title="${escapeHtml(heat.label)}" style="font-size:10px;color:var(--text3);background:rgba(255,255,255,.05);border-radius:999px;padding:2px 6px">${fa(list.length)}</span>` : ''}
      </div>
      <div style="display:flex;flex-direction:column;gap:4px">
        ${events.slice(0, _todoViewMode==='week'?3:1).map(_todoMiniOccasionHtml).join('')}
        ${birthdays.slice(0, _todoViewMode==='week'?2:1).map(_todoMiniBirthdayHtml).join('')}
        ${sessions.slice(0, _todoViewMode==='week'?2:1).map(_todoMiniSessionHtml).join('')}
        ${habits.slice(0, _todoViewMode==='week'?2:1).map(_todoMiniHabitHtml).join('')}
        ${paymentReminders.slice(0, _todoViewMode==='week'?2:1).map(_todoMiniReminderHtml).join('')}
        ${keyEvents.slice(0, _todoViewMode==='week'?2:1).map(_todoMiniKeyEventHtml).join('')}
        ${_todoViewMode === 'week' ? grouped : list.slice(0, visibleCount).map(_todoMiniEventHtml).join('')}
        ${hiddenCalendarCount ? `<button class="todo-more-badge" onclick="event.stopPropagation();_openTodoDayPopover('${date}')" title="نمایش همه آیتم‌ها">+${fa(hiddenCalendarCount)}</button>` : ''}
      </div>
    </div>`;
  };

  const weekDays = ['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
  const header = '';

  if (_todoViewMode === 'week') {
    const cells = activeWeekCells;
    const weekKeys = new Set(cells.map(d => _jalaliKey(_formatJalali(d[0],d[1],d[2]))));
    const prevWeekStart = _addDays(cells[0][0], cells[0][1], cells[0][2], -7);
    const prevWeekKeys = _todoDateKeysBetween(prevWeekStart, 7);
    const weekPerf = _todoRangePerformance(allTasks, weekKeys, prevWeekKeys);
    const weekTasks = tasks.filter(t => weekKeys.has(t._key));
    const rawWeekTasks = allTasks.filter(t => weekKeys.has(t._key));
    const nearest = stats.nearest ? [stats.nearest] : [];
    return header + `<div class="todo-calendar-week-layout">
      <div class="todo-calendar-week-grid">
        ${cells.map((d,i)=>`<div><div class="todo-calendar-week-day-label" style="font-size:11px;color:${i===6?'var(--red)':'var(--text3)'};font-weight:800;margin-bottom:6px;text-align:center">${weekDays[i]}</div>${dayCard(d[0],d[1],d[2],{weekIndex:i})}</div>`).join('')}
      </div>
      ${mobileRangeList('فهرست کارهای این هفته', weekTasks, rawWeekTasks)}
      <div class="todo-calendar-side">
        ${listPreview('کارهای امروز', stats.todayTasks, 'امروز کاری ندارید.')}
        ${listPreview('عقب‌افتاده‌ها', stats.overdue, 'کار عقب‌افتاده‌ای نیست.')}
        ${listPreview('نزدیک‌ترین موعد', nearest, 'موعد نزدیکی وجود ندارد.')}
        <div class="todo-calendar-report-section">${_todoPerformanceReportHtml('گزارش عملکرد هفته', weekPerf)}</div>
      </div>
    </div>`;
  }

  if (_todoViewMode === 'month') {
    const daysInMonth = _jalaliDaysInMonth(cy, cm);
    const [fgY,fgM,fgD] = jalaliToGregorian(cy,cm,1);
    const firstDow = new Date(fgY,fgM-1,fgD).getDay();
    const leading = (firstDow + 1) % 7;
    const cells = [];
    for (let i=leading; i>0; i--) cells.push({d:_addDays(cy,cm,1,-i), faded:true});
    for (let d=1; d<=daysInMonth; d++) cells.push({d:[cy,cm,d], faded:false});
    while (cells.length % 7 !== 0) {
      const last = cells[cells.length-1].d;
      cells.push({d:_addDays(last[0],last[1],last[2],1), faded:true});
    }
    const monthTasks = tasks.filter(t => { const [y,m] = _jalaliParse(t.date_jalali); return y === cy && m === cm; });
    const rawMonthTasks = allTasks.filter(t => { const [y,m] = _jalaliParse(t.date_jalali); return y === cy && m === cm; });
    const prevMonth = cm === 1 ? [cy - 1, 12] : [cy, cm - 1];
    const monthPerf = _todoRangePerformance(allTasks, _todoMonthKeys(cy, cm), _todoMonthKeys(prevMonth[0], prevMonth[1]));
    return header + `<div class="todo-calendar-month-layout">
      <div>
        <div class="todo-calendar-month-grid">
          ${weekDays.map(w=>`<div style="font-size:10px;color:var(--text3);font-weight:700;text-align:center;padding-bottom:2px">${w}</div>`).join('')}
          ${cells.map((x,i)=>dayCard(x.d[0],x.d[1],x.d[2],{faded:x.faded,weekIndex:i%7})).join('')}
        </div>
        ${mobileRangeList('فهرست کارهای این ماه', monthTasks, rawMonthTasks)}
        <div class="todo-calendar-report-section">${_todoPerformanceReportHtml('گزارش عملکرد ماه', monthPerf)}</div>
      </div>
    </div>`;
  }

  const yearMonthCounts = new Map();
  tasks.forEach(t => {
    const [y,m] = _jalaliParse(t.date_jalali);
    if (y === cy) yearMonthCounts.set(m, (yearMonthCounts.get(m) || 0) + 1);
  });
  const monthCards = Array.from({length:12}, (_,i) => {
    const jm = i + 1;
    const daysInMonth = _jalaliDaysInMonth(cy, jm);
    const dayDots = Array.from({length:daysInMonth}, (_,idx) => {
      const date = _formatJalali(cy,jm,idx+1);
      const list = byDate.get(date) || [];
      const heat = _todoCalendarHeat(list);
      const birthdays = _todoCalendarBirthdays(date);
      const events = _todoCalendarEvents(date);
      const officialHolidays = _todoOfficialHolidaysForDate(date);
      const isSelected = date === selectedDate;
      return `<button onclick="_openTodoWeekFromDate('${date}')" title="${DateService.disp(date)} · ورود به هفته · ${fa(list.length)} کار"
        style="width:14px;height:14px;border-radius:3px;border:1px solid ${isSelected?'var(--accent2)':officialHolidays.length?'var(--red)':heat.border};background:${officialHolidays.length?'rgba(255,107,107,.18)':heat.bg};padding:0;cursor:pointer;position:relative">
          ${birthdays.length?'<span style="position:absolute;inset:auto -3px -7px auto;font-size:8px">🎂</span>':''}
          ${events.length?`<span style="position:absolute;inset:-8px auto auto -3px;font-size:8px">${events[0]._reminder?'🔔':_todoEventTypeMeta(events[0].type).icon}</span>`:''}
        </button>`;
    }).join('');
    return `<div class="todo-calendar-year-card">
      <button onclick="_tpTodoCalCursor('${_formatJalali(cy,jm,1)}','month')"
        style="all:unset;display:flex;justify-content:space-between;align-items:center;width:100%;cursor:pointer;margin-bottom:8px">
        <b style="font-size:13px;color:var(--text)">${JMONTHS[i]}</b>
        <span style="font-size:11px;color:var(--text3)">${fa(yearMonthCounts.get(jm) || 0)} کار</span>
      </button>
      <div class="todo-calendar-year-dots">${dayDots}</div>
    </div>`;
  }).join('');
  const yearTasks = tasks.filter(t => { const [y] = _jalaliParse(t.date_jalali); return y === cy; });
  const rawYearTasks = allTasks.filter(t => { const [y] = _jalaliParse(t.date_jalali); return y === cy; });
  const yearPerf = _todoRangePerformance(allTasks, _todoYearKeys(cy), _todoYearKeys(cy - 1));
  return header + `<div class="todo-calendar-year-head" style="display:flex;align-items:center;justify-content:space-between;margin:2px 0 10px">
    <div style="font-size:15px;font-weight:800;color:var(--text)">سال ${fa(cy)}</div>
    <div class="todo-calendar-legend" style="display:flex;gap:8px;font-size:11px;color:var(--text3);align-items:center;flex-wrap:wrap">
      <span>سبک</span><span style="width:14px;height:14px;border-radius:3px;background:rgba(34,197,94,.12);border:1px solid rgba(34,197,94,.38)"></span>
      <span>متوسط</span><span style="width:14px;height:14px;border-radius:3px;background:rgba(245,158,11,.13);border:1px solid rgba(245,158,11,.42)"></span>
      <span>شلوغ</span><span style="width:14px;height:14px;border-radius:3px;background:rgba(249,115,22,.14);border:1px solid rgba(249,115,22,.48)"></span>
      <span>سنگین</span><span style="width:14px;height:14px;border-radius:3px;background:rgba(239,68,68,.16);border:1px solid rgba(239,68,68,.55)"></span>
    </div>
  </div>
  <div class="todo-calendar-year-layout">
    <div class="todo-calendar-year-grid">${monthCards}</div>
    ${mobileRangeList('فهرست کارهای امسال', yearTasks, rawYearTasks)}
  </div>
  <div class="todo-calendar-report-section">${_todoPerformanceReportHtml('گزارش عملکرد سال', yearPerf)}</div>`;
}


async function renderCalendar() {
  _todosInit();
  if (!['week','month','year'].includes(_todoViewMode)) {
    _todoViewMode = 'month';
    localStorage.setItem('tp_todo_view_mode', _todoViewMode);
  }
  updateTopbarActions('');
  setContent(`${_todoCalendarResponsiveCss()}<div class="todo-calendar-shell">${_calendarPageHeaderHtml()}${_renderTodoCalendarView()}</div>`);
  _checkTodoReminders();
}


function _todoShowMore(key) {
  _todoListShown[key] = (_todoListShown[key] || TODO_LIST_CHUNK) + TODO_LIST_CHUNK;
  renderTodoList({ skipMaintenance: true });
}

const _TODO_135_SLOTS = [
  { rank: 1, kind: 'big', kindLabel: 'بزرگ', slotLabel: 'اولویت ۱' },
  { rank: 2, kind: 'medium', kindLabel: 'متوسط', slotLabel: 'اولویت ۲' },
  { rank: 3, kind: 'medium', kindLabel: 'متوسط', slotLabel: 'اولویت ۳' },
  { rank: 4, kind: 'medium', kindLabel: 'متوسط', slotLabel: 'اولویت ۴' },
  { rank: 5, kind: 'small', kindLabel: 'کوچک', slotLabel: 'اولویت ۵' },
  { rank: 6, kind: 'small', kindLabel: 'کوچک', slotLabel: 'اولویت ۶' },
  { rank: 7, kind: 'small', kindLabel: 'کوچک', slotLabel: 'اولویت ۷' },
  { rank: 8, kind: 'small', kindLabel: 'کوچک', slotLabel: 'اولویت ۸' },
  { rank: 9, kind: 'small', kindLabel: 'کوچک', slotLabel: 'اولویت ۹' },
];
const _TODO_135_BANDS = [
  { kind: 'big', title: '۱ بزرگ', hint: 'تمرکز اصلی', ranks: [1] },
  { kind: 'medium', title: '۳ متوسط', hint: 'کارهای مهم', ranks: [2, 3, 4] },
  { kind: 'small', title: '۵ کوچک', hint: 'کارهای سریع', ranks: [5, 6, 7, 8, 9] },
];

function _parseMainTodayRank(value) {
  const n = parseInt(value || '0', 10) || 0;
  return Math.max(0, Math.min(9, n));
}

function _todo135SlotMeta(rank) {
  return _TODO_135_SLOTS.find(s => s.rank === +rank) || null;
}

function _todo135RankSelectHtml(selectedRank) {
  const selected = _parseMainTodayRank(selectedRank);
  const opts = ['<option value="0"' + (selected === 0 ? ' selected' : '') + '>بدون شماره اولویت</option>']
    .concat(_TODO_135_SLOTS.map(s =>
      '<option value="' + s.rank + '"' + (selected === s.rank ? ' selected' : '') + '>' + s.slotLabel + '</option>'
    ));
  return opts.join('');
}

function _todo135StaffIdArg(staffId) {
  if (staffId == null || staffId === '' || staffId === 'all' || staffId === 'false' || staffId === '__owner__') return '';
  return String(staffId);
}

function _todo135PersonKey(t) {
  const id = String(t?.assignee_id || t?.staff_id || '').trim();
  if (id) return 'staff:' + id;
  const email = String(t?.assignee_email || '').trim().toLowerCase();
  if (email) return 'email:' + email;
  return 'owner';
}

function _todo135PersonKeyFromStaffId(staffId) {
  const id = _todo135StaffIdArg(staffId);
  return id ? ('staff:' + id) : 'owner';
}

function _todo135SlotBadgeHtml(t) {
  const meta = _todo135SlotMeta(t?.main_today_rank);
  if (!meta) return '';
  return `<span class="todo-135-pick-badge">${escapeHtml(meta.slotLabel)}</span>`;
}

function _todo135ByRank(todayTodos) {
  const map = {};
  (todayTodos || []).forEach(t => {
    const rank = _parseMainTodayRank(t.main_today_rank);
    if (rank > 0 && !map[rank]) map[rank] = t;
  });
  return map;
}

function _todo135IsTodayItem(t, todayKey = _jalaliToday()) {
  const scheduled = typeof _todoScheduledDate === 'function' ? _todoScheduledDate(t) : (t?.date_jalali || t?.scheduled_date || t?.scheduledDate || '');
  const scheduledKey = scheduled ? _jalaliKey(scheduled) : 0;
  return !scheduledKey || scheduledKey === todayKey;
}

function _todo135TodosForPerson(personKey, todayKey = _jalaliToday()) {
  return (_db.todos || []).filter(t => {
    // ۱۴۰۵/۰۹/۱۹: نسخه‌ی انجام‌شده‌ی امروزِ کار تکراری (snapshot/occurrence بایگانی‌شده) جای شماره‌اش را نگه می‌دارد؛
    // وگرنه با تیک خوردن «اولویت ۱ هر روز»، شماره‌ی ۱ آزاد به نظر می‌رسید و به کار تازه داده می‌شد.
    if (!_todoCanView(t)) return false;
    if (t.archived && !((t._snapshot || t._occurrence) && _todoIsDoneToday(t, todayKey))) return false;
    if (t.done && !_todoIsDoneToday(t, todayKey)) return false;
    if (_todo135PersonKey(t) !== personKey) return false;
    return _todo135IsTodayItem(t, todayKey);
  });
}

function _clearConflictingTodo135Ranks(rank, exceptId, personKey) {
  const extras = [];
  const slot = _parseMainTodayRank(rank);
  if (slot <= 0) return extras;
  const todayKey = _jalaliToday();
  const except = (_db.todos || []).find(t => String(t.id) === String(exceptId));
  const key = personKey || _todo135PersonKey(except || {});
  (_db.todos || []).forEach(t => {
    if (String(t.id) === String(exceptId)) return;
    if (t.archived) return;
    if (_todo135PersonKey(t) !== key) return;
    if (!_todo135IsTodayItem(t, todayKey)) return;
    if (_parseMainTodayRank(t.main_today_rank) !== slot) return;
    t.main_today_rank = 0;
    t.updated_at = new Date().toISOString();
    extras.push(t);
  });
  return extras;
}

function _todo135BoardHtml(todayTodos, opts = {}) {
  const staffId = _todo135StaffIdArg(opts.staffId);
  const canAssign = opts.canAssign !== false;
  const titleSuffix = opts.titleSuffix ? ` · ${escapeHtml(opts.titleSuffix)}` : '';
  const pickerArg = staffId ? `,${JSON.stringify(staffId)}` : '';
  const byRank = _todo135ByRank(todayTodos);
  const filled = _TODO_135_SLOTS.filter(s => byRank[s.rank]).length;
  const doneCnt = _TODO_135_SLOTS.filter(s => byRank[s.rank]?.done).length;
  const bands = _TODO_135_BANDS.map(band => {
    const slots = band.ranks.map(rank => {
      const t = byRank[rank];
      const meta = _todo135SlotMeta(rank);
      if (!t) {
        if (!canAssign) {
          return `<div class="todo-135-empty is-locked" aria-label="${escapeHtml(meta?.slotLabel || '')} خالی"><span>خالی</span></div>`;
        }
        return `<button type="button" class="todo-135-empty" onclick="_openTodo135Picker(${rank}${pickerArg})" aria-label="انتخاب ${escapeHtml(meta?.slotLabel || '')}">
          <span class="todo-135-plus">+</span><span>انتخاب</span>
        </button>`;
      }
      const repeating = t.repeat && t.repeat !== 'none';
      const canEdit = _todoCanEdit(t);
      const repeatBtn = canEdit
        ? `<button type="button" class="todo-135-repeat${repeating ? ' is-on' : ''}" onclick="event.stopPropagation();_openTodo135RepeatSheet(${t.id})" title="${repeating ? 'تغییر تکرار' : 'تکرار این کار'}" aria-label="${repeating ? 'تغییر تکرار' : 'تکرار این کار'}">🔁</button>`
        : '';
      const unpinBtn = (canAssign && canEdit)
        ? `<button type="button" class="todo-135-unpin" onclick="event.stopPropagation();_clearTodo135Slot(${t.id})" title="خارج از ۱-۳-۵" aria-label="خارج از ۱-۳-۵">×</button>`
        : '';
      return `<div class="todo-135-item${t.done ? ' is-done' : ''}${repeating ? ' is-repeat' : ''}" data-todo-id="${t.id}" draggable="false">
        <button data-todo-complete onpointerdown="_todoCompletePointerDown(event,${t.id})" onpointerup="_todoCompletePointerUp(event,${t.id})" onpointercancel="_todoCompletePointerCancel(event)" onclick="_todoCompleteClick(event,${t.id})" aria-pressed="${t.done ? 'true' : 'false'}" aria-label="تکمیل">${t.done ? '✓' : ''}</button>
        <span class="todo-135-item-title" onclick="${canEdit ? `openEditTodo(${t.id})` : `_openTodoReadonly(${t.id})`}">${escapeHtml(t.title || 'بدون عنوان')}${_todoSubtaskBadgeHtml(t)}${_todoFormBadgeHtml(t)}</span>
        ${t.sync_gcal ? _todoCalendarDeliveryHtml(t) : ''}
        ${repeatBtn}
        ${unpinBtn}
      </div>`;
    }).join('');
    return `<div class="todo-135-band">
      <div class="todo-135-band-label"><span>${band.title}</span><span>${band.hint}</span></div>
      <div class="todo-135-slots is-${band.kind}">${slots}</div>
    </div>`;
  }).join('');
  if (opts.collapsible) {
    const open135 = _tpTodoLsGet('tp_todo_135_open') === '1';
    return `<details class="todo-135 tp-135-fold" ${open135 ? 'open' : ''} ontoggle="_tpTodo135Toggle(this.open)" aria-label="قانون ۱-۳-۵">
      <summary class="todo-135-head">
        <h3 class="todo-135-title">قانون ۱-۳-۵${titleSuffix}</h3>
        <span class="todo-135-count">${fa(doneCnt)} / ${fa(filled)} از ۹</span>
        <span class="tp-fold-chev" aria-hidden="true">▾</span>
      </summary>
      ${bands}
    </details>`;
  }
  return `<section class="todo-135" aria-label="قانون ۱-۳-۵${opts.titleSuffix ? ' ' + escapeHtml(opts.titleSuffix) : ''}">
    <div class="todo-135-head">
      <h3 class="todo-135-title">قانون ۱-۳-۵${titleSuffix}</h3>
      <span class="todo-135-count">${fa(doneCnt)} / ${fa(filled)} از ۹${canAssign ? ' · تکرار با 🔁' : ''}</span>
    </div>
    ${bands}
  </section>`;
}

function _todoStaff135TargetId() {
  const selected = String(_todoStaffFilter.staffId || 'all');
  if (selected && selected !== 'all') return selected;
  if (typeof _isTeamGuest === 'function' && _isTeamGuest()) {
    const own = typeof _todoSessionStaff === 'function' ? _todoSessionStaff() : null;
    if (own?.id) return String(own.id);
  }
  return '';
}

function _todoStaff135SectionHtml() {
  const staffId = _todoStaff135TargetId();
  if (!staffId) {
    return `<div class="todo-135-staff-hint">برای دیدن و چیدن قانون ۱-۳-۵ هر پرسنل، نام او را از بالا انتخاب کنید.</div>`;
  }
  const staff = (_db.staff || []).find(s => staffIsPersonnel(s) && String(s.id) === String(staffId));
  const name = staff ? _todoStaffName(staff) : '';
  return _todo135BoardHtml(_todo135TodosForPerson(_todo135PersonKeyFromStaffId(staffId)), {
    staffId,
    titleSuffix: name,
    canAssign: _todoCanCreateForStaff(staffId),
  });
}

function _todo135PickRowHtml(title, metaHtml, onclick) {
  return `<button type="button" class="todo-135-pick-row" onclick="${onclick}">
      <span class="todo-135-pick-title">${escapeHtml(title || 'بدون عنوان')}</span>
      <span class="todo-135-pick-meta">${metaHtml || ''}</span>
    </button>`;
}

function _todo135PickSectionHtml(label, rowsHtml) {
  if (!rowsHtml) return '';
  return `<div class="todo-135-pick-section"><div class="todo-135-pick-section-title">${escapeHtml(label)}</div>${rowsHtml}</div>`;
}

function _todo135TodoPickMeta(t, extraBadge) {
  const current = _todo135SlotMeta(t.main_today_rank);
  const badge = current ? `<span class="todo-135-pick-badge">${escapeHtml(current.slotLabel)}</span>` : '';
  const when = t.time ? `<span class="todo-135-pick-time">${escapeHtml(t.time)}</span>` : '';
  const repeating = t.repeat && t.repeat !== 'none'
    ? `<span class="todo-135-pick-badge is-repeat">🔁 ${escapeHtml(_todo135RepeatLabel(t.repeat))}</span>`
    : '';
  return `${when}${extraBadge || ''}${repeating}${badge}`;
}

function _openTodo135Picker(rank, staffId) {
  _todosInit();
  if (typeof _habitsInit === 'function') _habitsInit();
  const slot = _todo135SlotMeta(_parseMainTodayRank(rank));
  if (!slot) return;
  const staffArg = _todo135StaffIdArg(staffId);
  if (staffArg && !_todoCanCreateForStaff(staffArg)) {
    showToast('برای چیدن قانون ۱-۳-۵ این پرسنل دسترسی نداری', 'error');
    return;
  }
  const todayKey = _jalaliToday();
  const todayStr = _todayJalaliStr();
  const personKey = staffArg ? _todo135PersonKeyFromStaffId(staffArg) : null;
  const visibleTodos = (_db.todos || []).filter(t => {
    if (!_todoCanView(t) || t.archived || t.done) return false;
    if (staffArg) {
      if (_todo135PersonKey(t) !== personKey) return false;
    } else if (!_todoIsMineScope(t)) {
      return false;
    }
    const scheduled = _todoScheduledDate(t);
    if (!scheduled) return true;
    return _jalaliKey(scheduled) <= todayKey;
  }).sort((a, b) => {
    const ak = _jalaliKey(_todoScheduledDate(a)) || todayKey;
    const bk = _jalaliKey(_todoScheduledDate(b)) || todayKey;
    if (ak !== bk) return ak - bk;
    return _sortByTime(a, b);
  });
  const todayTodos = visibleTodos.filter(t => !_todoIsOverdue(t, todayKey));
  const overdueTodos = visibleTodos.filter(t => _todoIsOverdue(t, todayKey));
  const todayRows = todayTodos.filter(t => !_isTodoRecurring(t)).map(t =>
    _todo135PickRowHtml(t.title, _todo135TodoPickMeta(t), `_assignTodo135Slot(${t.id},${slot.rank})`)
  ).join('');
  const recurringRows = todayTodos.filter(t => _isTodoRecurring(t)).map(t =>
    _todo135PickRowHtml(t.title, _todo135TodoPickMeta(t), `_assignTodo135Slot(${t.id},${slot.rank})`)
  ).join('');
  const overdueRows = overdueTodos.map(t => {
    const dateLabel = DateService.disp(_todoScheduledDate(t));
    const overdueBadge = `<span class="todo-135-pick-badge is-overdue">${escapeHtml(dateLabel || 'عقب‌افتاده')}</span>`;
    return _todo135PickRowHtml(t.title, _todo135TodoPickMeta(t, overdueBadge), `_assignTodo135Slot(${t.id},${slot.rank})`);
  }).join('');
  let habitRows = '';
  if (!staffArg) {
    const doneHabitIds = new Set((_db.habit_logs || [])
      .filter(l => l.date === todayStr && l.done)
      .map(l => String(l.habit_id)));
    const habits = (_db.habits || []).filter(h => !h.archived && !doneHabitIds.has(String(h.id)));
    habitRows = habits.map(h => {
      const linked = todayTodos.find(t => String(t.habit_id) === String(h.id));
      const current = linked ? _todo135SlotMeta(linked.main_today_rank) : null;
      const time = h.time ? `<span class="todo-135-pick-time">${escapeHtml(h.time)}</span>` : '';
      const kind = `<span class="todo-135-pick-badge is-habit">${escapeHtml(h.icon || '🔥')} عادت</span>`;
      const badge = current ? `<span class="todo-135-pick-badge">${escapeHtml(current.slotLabel)}</span>` : '';
      return _todo135PickRowHtml(h.title, `${time}${kind}${badge}`, `_assignHabitTo135Slot(${h.id},${slot.rank})`);
    }).join('');
  }
  const lists = _todo135PickSectionHtml('امروز', todayRows)
    + _todo135PickSectionHtml('عقب‌افتاده', overdueRows)
    + _todo135PickSectionHtml('کارهای تکراری', recurringRows)
    + _todo135PickSectionHtml('عادت‌ها', habitRows);
  const createArg = staffArg ? `,${JSON.stringify(staffArg)}` : '';
  openModal('جایگاه ' + slot.slotLabel, `
    <div class="todo-135-picker">
      <form class="todo-135-pick-composer" id="todo-135-new-form" onsubmit="event.preventDefault();_addTodoTo135Slot(${slot.rank}${createArg})">
        <input class="form-input" id="todo-135-new-title" maxlength="200" autocomplete="off" placeholder="عنوان کار جدید در این جایگاه">
        <select class="form-input todo-135-pick-repeat" id="todo-135-new-repeat" aria-label="تکرار کار">${_todo135RepeatSelectHtml('none')}</select>
        <button type="submit" class="btn btn-primary todo-135-pick-submit">افزودن</button>
      </form>
      <div class="tp-desc todo-135-pick-hint">۱-۳-۵ برای کارهای کلیدی امروز است؛ کارهای تکراری و عادت‌ها آخر لیست آمده‌اند. اگر این کار باید هر روز یا طبق برنامه در همین جایگاه بماند، تکرار را همین‌جا مشخص کن. برای کارهای موجود بعد از انتخاب، 🔁 روی کارت را بزن.</div>
      ${lists || '<div class="todo-135-pick-empty">کار بازی برای امروز، عقب‌افتاده یا عادت انجام‌نشده نیست. یک کار جدید اضافه کن.</div>'}
    </div>
  `, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
  setTimeout(() => document.getElementById('todo-135-new-title')?.focus(), 40);
}

function _todo135DefaultCreateMeta(staffId) {
  const ownStaff = _todoSessionStaff();
  const staffArg = _todo135StaffIdArg(staffId);
  if (_isTeamGuest() && !ownStaff && !staffArg) {
    return { error: 'حساب شما به رکورد پرسنلی متصل نشده است. مدیر باید دعوت‌نامه را دوباره ایجاد کند.' };
  }
  let assignee = null;
  if (staffArg) {
    assignee = (_db.staff || []).find(s => staffIsPersonnel(s) && String(s.id) === staffArg) || null;
    if (!assignee) return { error: 'پرسنل پیدا نشد' };
  } else if (_isTeamGuest()) {
    assignee = ownStaff;
  }
  if (!_todoCanCreateForStaff(assignee?.id || '')) {
    return { error: 'برای ساخت این کار دسترسی نداری' };
  }
  return {
    repeat: 'none',
    weekdays: '',
    remindMin: 0,
    dateJalali: _todayJalaliStr(),
    time: '',
    durationMin: 0,
    priority: assignee ? 'urgent' : 'high',
    category: assignee ? 'clients' : 'personal',
    goalId: '',
    mainTodayRank: 0,
    syncGcal: false,
    assignee,
    ownStaff,
    visibility: assignee ? 'assignee' : 'private',
    note: '',
    requires_report: 'none',
    requires_attachment: 'none',
    requires_signature: 'none',
    requires_approval: false,
  };
}

function _addTodoTo135Slot(rank, staffId) {
  const title = document.getElementById('todo-135-new-title')?.value.trim();
  if (!title) {
    document.getElementById('todo-135-new-title')?.focus();
    showToast('عنوان کار را وارد کنید', 'error');
    return;
  }
  const repeat = _todo135NormalizeRepeat(document.getElementById('todo-135-new-repeat')?.value);
  void _createTodoIn135Slot(rank, title, staffId, repeat);
}

async function _createTodoIn135Slot(rank, title, staffId, repeat) {
  const slot = _parseMainTodayRank(rank);
  const name = String(title || '').trim();
  if (slot <= 0 || !name) return;
  if (window._todoSaveInProgress) return;
  window._todoSaveInProgress = true;
  _todosInit();
  const meta = _todo135DefaultCreateMeta(staffId);
  if (meta.error) {
    window._todoSaveInProgress = false;
    showToast(meta.error, 'error');
    return;
  }
  meta.repeat = _todo135NormalizeRepeat(repeat);
  const today = _todayJalaliStr();
  const newTodo = _buildTodoRecord(meta, {
    title: name,
    dateJalali: today,
    time: '',
    durationMin: 0,
    mainTodayRank: slot,
  });
  if (_isTeamGuest() && !meta.forOwner && !newTodo.assignee_id && !newTodo.assignee_email) {
    window._todoSaveInProgress = false;
    showToast('کار بدون مسئول ذخیره نمی‌شود', 'error');
    return;
  }
  const relatedRankChanged = _applyTodoMainTodayRank(newTodo);
  _db.todos.push(newTodo);
  await _commitNewTodos([newTodo], relatedRankChanged);
  if (newTodo.repeat === 'custom_weekdays') _openTodo135WeekdaysSheet(newTodo.id);
}

function _todo135SyncLinkedHabit(habitId, done) {
  if (habitId == null || habitId === '') return;
  if (typeof _habitsInit === 'function') _habitsInit();
  const todayStr = _todayJalaliStr();
  const logId = String(habitId) + '__' + String(todayStr);
  const existing = (_db.habit_logs || []).find(l =>
    String(l.id) === logId || (String(l.habit_id) === String(habitId) && l.date === todayStr)
  );
  if (existing) {
    if (existing.id == null) existing.id = logId;
    existing.habit_id = habitId;
    existing.date = todayStr;
    existing.done = !!done;
    existing.logged_at = new Date().toISOString();
    return;
  }
  if (!done) return;
  _db.habit_logs.push({
    id: logId,
    habit_id: habitId,
    date: todayStr,
    done: true,
    logged_at: new Date().toISOString(),
  });
}

async function _assignHabitTo135Slot(habitId, rank) {
  _todosInit();
  if (typeof _habitsInit === 'function') _habitsInit();
  const slot = _parseMainTodayRank(rank);
  const habit = (_db.habits || []).find(h => String(h.id) === String(habitId));
  if (!habit || slot <= 0) return;
  const todayKey = _jalaliToday();
  const existing = (_db.todos || []).find(t => {
    if (!_todoCanView(t) || !_todoIsMineScope(t) || t.archived || t.done) return false;
    if (String(t.habit_id) !== String(habit.id)) return false;
    const scheduled = _todoScheduledDate(t);
    const key = scheduled ? _jalaliKey(scheduled) : todayKey;
    return !scheduled || key === todayKey;
  });
  if (existing) {
    _assignTodo135Slot(existing.id, slot);
    return;
  }
  if (window._todoSaveInProgress) return;
  window._todoSaveInProgress = true;
  const meta = _todo135DefaultCreateMeta();
  if (meta.error) {
    window._todoSaveInProgress = false;
    showToast(meta.error, 'error');
    return;
  }
  const newTodo = _buildTodoRecord(meta, {
    title: habit.title || 'عادت',
    dateJalali: _todayJalaliStr(),
    time: habit.time || '',
    durationMin: 0,
    mainTodayRank: slot,
  });
  newTodo.habit_id = habit.id;
  if (habit.goal_id) newTodo.goal_id = +habit.goal_id;
  if (_isTeamGuest() && !meta.forOwner && !newTodo.assignee_id && !newTodo.assignee_email) {
    window._todoSaveInProgress = false;
    showToast('کار بدون مسئول ذخیره نمی‌شود', 'error');
    return;
  }
  const relatedRankChanged = _applyTodoMainTodayRank(newTodo);
  _db.todos.push(newTodo);
  await _commitNewTodos([newTodo], relatedRankChanged);
}

function _assignTodo135Slot(id, rank) {
  _todosInit();
  const t = (_db.todos || []).find(x => x.id == id);
  if (!t) return;
  if (!_todoCanEdit(t)) { showToast('برای این کار دسترسی نداری', 'error'); return; }
  const slot = _parseMainTodayRank(rank);
  if (slot <= 0) return;
  const today = _todayJalaliStr();
  const extras = _clearConflictingTodo135Ranks(slot, t.id, _todo135PersonKey(t));
  t.date_jalali = today;
  t.scheduled_date = today;
  t.scheduledDate = today;
  t.main_today_rank = slot;
  t.updated_at = new Date().toISOString();
  _save(true, { scheduleServerSync: false });
  closeModal();
  renderTodoList();
  if (extras.length) void _syncToServer();
  else void _syncTodoDelta(t, 'edit');
}

// «شماره اولویت بده» از منوی ⋮: اولین شماره‌ی خالی امروزِ همان نفر (۱۴۰۵/۰۹/۱۶)
function _tpTodoGivePriority(id) {
  _todosInit();
  const t = (_db.todos || []).find(x => x.id == id);
  if (!t) return;
  const byRank = _todo135ByRank(_todo135TodosForPerson(_todo135PersonKey(t)).filter(x => x.id != t.id));
  const free = _TODO_135_SLOTS.map(sl => sl.rank).filter(r => !byRank[r]);
  if (!free.length) { showToast('هر ۹ شماره‌ی اولویت امروز پر است', 'error'); return; }
  _assignTodo135Slot(id, free[0]);
}

function _clearTodo135Slot(id) {
  _todosInit();
  const t = (_db.todos || []).find(x => x.id == id);
  if (!t) return;
  if (!_todoCanEdit(t)) { showToast('برای این کار دسترسی نداری', 'error'); return; }
  t.main_today_rank = 0;
  t.updated_at = new Date().toISOString();
  _save(true, { scheduleServerSync: false });
  renderTodoList();
  void _syncTodoDelta(t, 'edit');
}

function _todo135RepeatOptions() {
  return [
    { value: 'none', label: 'بدون تکرار' },
    { value: 'daily', label: 'روزانه' },
    { value: 'every2days', label: 'یک روز در میان' },
    { value: 'weekly', label: 'هفتگی' },
    { value: 'custom_weekdays', label: 'روزهای خاص هفته' },
    { value: 'monthly', label: 'ماهانه' },
  ];
}

function _todo135NormalizeRepeat(value) {
  return _todo135RepeatOptions().some(o => o.value === value) ? value : 'none';
}

function _todo135RepeatSelectHtml(selected) {
  const current = _todo135NormalizeRepeat(selected);
  return _todo135RepeatOptions().map(o =>
    '<option value="' + o.value + '"' + (o.value === current ? ' selected' : '') + '>' + o.label + '</option>'
  ).join('');
}

function _todo135RepeatLabel(val) {
  return (_todo135RepeatOptions().find(o => o.value === (val || 'none')) || { label: 'بدون تکرار' }).label;
}

function _openTodo135RepeatSheet(id) {
  _todosInit();
  const t = (_db.todos || []).find(x => x.id == id);
  if (!t) return;
  if (!_todoCanEdit(t)) { showToast('برای این کار دسترسی نداری', 'error'); return; }
  const current = t.repeat || 'none';
  _openQuickPickSheet('تکرار این کار', _todo135RepeatOptions(), current, (val) => {
    if (val === 'custom_weekdays') _openTodo135WeekdaysSheet(id);
    else _setTodo135Repeat(id, val, '');
  });
}

function _openTodo135WeekdaysSheet(id) {
  _todosInit();
  const t = (_db.todos || []).find(x => x.id == id);
  if (!t) return;
  if (!_todoCanEdit(t)) { showToast('برای این کار دسترسی نداری', 'error'); return; }
  document.getElementById('todo-135-wd-sheet')?.remove();
  const selected = new Set(String(t.weekdays || '').split(',').map(s => s.trim()).filter(Boolean));
  const days = [
    { key: 'sat', label: 'ش' }, { key: 'sun', label: 'ی' }, { key: 'mon', label: 'د' },
    { key: 'tue', label: 'س' }, { key: 'wed', label: 'چ' }, { key: 'thu', label: 'پ' }, { key: 'fri', label: 'ج' },
  ];
  const overlay = document.createElement('div');
  overlay.id = 'todo-135-wd-sheet';
  overlay.className = 'bottom-sheet-overlay open qss-sheet-overlay';
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  overlay.innerHTML = `<div class="bottom-sheet" role="dialog" aria-modal="true" aria-label="روزهای هفته">
    <div class="bottom-sheet-handle"></div>
    <div class="bs-title">روزهای تکرار</div>
    <div class="todo-135-wd-row">${days.map(d =>
      `<button type="button" class="todo-135-wd-btn${selected.has(d.key) ? ' is-on' : ''}" data-wd="${d.key}">${d.label}</button>`
    ).join('')}</div>
    <button type="button" class="btn btn-primary" id="todo-135-wd-apply" style="width:100%;margin-top:12px">ثبت تکرار</button>
  </div>`;
  overlay.querySelectorAll('[data-wd]').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      btn.classList.toggle('is-on');
    };
  });
  overlay.querySelector('#todo-135-wd-apply')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const weekdays = [...overlay.querySelectorAll('[data-wd].is-on')].map(b => b.getAttribute('data-wd')).filter(Boolean).join(',');
    if (!weekdays) { showToast('حداقل یک روز هفته را انتخاب کن', 'error'); return; }
    overlay.remove();
    _setTodo135Repeat(id, 'custom_weekdays', weekdays);
  });
  document.body.appendChild(overlay);
}

function _setTodo135Repeat(id, repeat, weekdays) {
  _todosInit();
  const t = (_db.todos || []).find(x => x.id == id);
  if (!t) return;
  if (!_todoCanEdit(t)) { showToast('برای این کار دسترسی نداری', 'error'); return; }
  const next = ['none', 'daily', 'every2days', 'weekly', 'custom_weekdays', 'monthly'].includes(repeat) ? repeat : 'none';
  t.repeat = next;
  t.weekdays = next === 'custom_weekdays' ? String(weekdays || '') : '';
  t.updated_at = new Date().toISOString();
  _save(true, { scheduleServerSync: false });
  renderTodoList();
  void _syncTodoDelta(t, 'edit');
  showToast(next === 'none' ? 'تکرار این کار برداشته شد' : ('تکرار: ' + _todo135RepeatLabel(next)), 'success');
}

function renderTodoList(options = {}) {
  // تیک‌زدن کار از بُرد جلسات (امور مشتریان) همین تابع را صدا می‌زند؛
  // آن‌جا نباید صفحه به فهرست کارها عوض شود، فقط نوار «امروز» ستون‌ها تازه شود.
  if (typeof currentPage !== 'undefined' && currentPage === 'students') {
    if (typeof _sessionsRefreshTodayStrips === 'function') _sessionsRefreshTodayStrips();
    if (typeof _studentTodosRefresh === 'function') _studentTodosRefresh();
    return;
  }
  // تیک و قبول کار از «صفحهٔ من»: همان صفحه تازه شود، نه اینکه فهرست کارها جایش بنشیند.
  if (typeof currentPage !== 'undefined' && currentPage === 'my-page') {
    _todosInit();
    if (typeof _paintMyPage === 'function') _paintMyPage();
    return;
  }
  if (typeof currentPage !== 'undefined' && currentPage === 'staff' && window._staffHubTab === 'tasks') {
    if (typeof renderStaff === 'function') renderStaff();
    return;
  }
  // تیک و برگرداندن از «دستیار هوشمند»: گفتگو و دکمه «برگرداندن» باید روی صفحه بماند.
  if (typeof currentPage !== 'undefined' && currentPage === 'tutorial') {
    _todosInit();
    if (typeof _tpGuidePaintChips === 'function') _tpGuidePaintChips();
    return;
  }
  const _renderT0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  window._todoRenderRowCount = 0;
  _todosInit();
  if (_isTeamGuest() && !window._teamTodoPushAsked) {
    window._teamTodoPushAsked = true;
    _requestNotificationPermission();
  }
  const skipMaintenance = options.skipMaintenance === true;
  if (!skipMaintenance) _todoListShown = {};
  if (_todoViewMode !== 'list') {
    _todoViewMode = 'list';
    localStorage.setItem('tp_todo_view_mode', _todoViewMode);
  }

  // بایگانی/ترمیم خودکار: کارهایی که روز قبل done شدن رو archive کن؛
  // تکراری‌های گیرکرده از روز قبل را هم به دوره بعدی همان روز انجام منتقل کن.
  const _todayStr = _todayJalaliStr();
  const _todayK = _jalaliKey(_todayStr);
  let _archiveChanged = false;
  if (!skipMaintenance) {
  const duplicateCleanupCount = _dedupeOpenTodos();
  _archiveChanged = duplicateCleanupCount > 0;
  _db.todos.forEach(t => {
    if (t.done && !t.archived && t.repeat && t.repeat !== 'none') {
      const rawDoneAt = t.done_at || t.completed_at || t.completedAt;
      if (!rawDoneAt) return;
      const parts = _jalaliFromInstant(rawDoneAt);
      if (!parts) return;
      const [dy,dm,dd] = parts;
      const doneDayStr = _formatJalali(dy,dm,dd);
      const doneDayKey = _jalaliKey(doneDayStr);
      if (doneDayKey < _todayK) {
        _db.todos.push({
          ...t,
          id: _allocateTodoId(),
          done: true,
          archived: true,
          repeat: 'none',
          _snapshot: true,
        });
        t.archived = false;
        t.done = false;
        t.done_at = null;
        t.updated_at = new Date().toISOString();
        _advanceTodoDate(t, doneDayStr);
        if (Array.isArray(t.subtasks)) t.subtasks = _advanceRecurringTodoSubtasks(t.subtasks);
        _archiveChanged = true;
      }
    }
    if (t.done && !t.archived && (!t.repeat || t.repeat === 'none')) {
      const doneDayKey = _todoDoneDayKey(t);
      if (doneDayKey && doneDayKey < _todayK) { t.archived = true; _archiveChanged = true; }
    }
    if (!t.done && !t.archived && _isTodoRecurring(t)) {
      const scheduledKey = _jalaliKey(_todoScheduledDate(t) || '');
      if (scheduledKey && scheduledKey < _todayK && _todoHasCatchUpOnScheduledDay(t)) {
        _setRecurringTodoOnOrAfterToday(t);
        t.updated_at = new Date().toISOString();
        _archiveChanged = true;
      }
      if (_pruneRevivedOneShotSubtasks(t)) _archiveChanged = true;
    }
  });
  if (_archiveChanged) {
    if (_isTeamGuest()) {
      // هم‌تیمی صاحب واقعیِ این دیتا نیست: تغییرات بایگانیِ خودکار فقط باید
      // در همین حافظه‌ی محلی اعمال بشن تا نمایش لحظه‌ای درست باشه، بدون اینکه
      // با _save()/_syncToServer() چیزی روی سرور نوشته بشه. اگر اینجا سینک می‌شد،
      // چون _db محلیِ هم‌تیمی ممکنه هنوز کارهای تازه‌ی مدیر رو نگرفته باشه،
      // همون snapshot ناقص با یه timestamp «جدیدتر» جای دیتای واقعی مدیر می‌نشست
      // و کارهای تازه از سرور پاک می‌شدن.
    } else {
      _save(); _syncToServer();
    }
  }
  }

  if (!skipMaintenance) {
    if (_isTeamGuest() && _todoActiveTab === 'staff' && !_todoStaffTabExplicit) _todoActiveTab = 'mine';
    if (_isTeamGuest() && _todoActiveTab !== 'mine' && !(_todoActiveTab === 'staff' && _todoCanOpenStaffTasksTab())) _todoActiveTab = 'mine';
    if (['my_report','report'].includes(_todoActiveTab)) _todoActiveTab = 'mine';
    updateTopbarActions('');
  }
  const pageBar = _todoPageHeaderHtml();
  if (_todoActiveTab === 'staff') {
    setContent(`${pageBar}${_todoCalendarResponsiveCss()}<div class="todo-calendar-shell">${_todoStaffDashboardHtml()}</div>`);
    return;
  }
  if (_todoActiveTab === 'report' || _todoActiveTab === 'my_report') {
    setContent(`${pageBar}${_todoCalendarResponsiveCss()}<div class="todo-calendar-shell">${_todoReportHtml(_todoActiveTab === 'my_report')}</div>`);
    return;
  }

  const todayKey = _jalaliToday();
  const today = _todayJalaliStr();

  // محاسبه کلید فردا
  const todayParts = _jalaliParse(today);
  let tomorrowStr = '';
  try {
    const gToday = jalaliToGregorian(todayParts[0], todayParts[1], todayParts[2]);
    const tmDate = new Date(gToday[0], gToday[1]-1, gToday[2]+1);
    const tmJ = gregorianToJalali(tmDate.getFullYear(), tmDate.getMonth()+1, tmDate.getDate());
    tomorrowStr = _formatJalali(tmJ[0], tmJ[1], tmJ[2]);
  } catch(e) {}
  const tomorrowKey = tomorrowStr ? _jalaliKey(tomorrowStr) : 0;

  // کارهای اصلی + occurrence/snapshot های تکمیل‌شده امروز — یک‌بار پیمایش
  const _todayKeyForFilter = _jalaliKey(_todayJalaliStr());
  const _afterKey = tomorrowKey || todayKey;
  const overdueTodos = [];
  const todayTodos = [];
  const tomorrowTodos = [];
  const futureTodos = [];
  const _allTodos = _db.todos || [];
  const _tpBoardExtra = [];
  for (let i = 0; i < _allTodos.length; i++) {
    const t = _allTodos[i];
    if (!_todoCanView(t) || !_todoIsMineScope(t)) continue;
    // تیک روزهای قبل — حتی اگر هنوز archive نشده — در لیست روزانه نماند.
    // skipMaintenance بعد از hydrate نباید آن‌ها را یک لحظه نشان بدهد.
    if (t.done && !_todoIsDoneToday(t, todayKey)) continue;
    if (t.archived && !_todoIsDoneToday(t, _todayKeyForFilter)) continue;
    if (!_tpTodoCatMatch(t)) {
      const _tpS = _todoScheduledDate(t);
      if (!_tpS || _jalaliKey(_tpS) === todayKey) _tpBoardExtra.push(t);
      continue;
    }
    const doneToday = _todoIsDoneToday(t, todayKey);
    const scheduled = _todoScheduledDate(t);
    const scheduledKey = scheduled ? _jalaliKey(scheduled) : 0;
    if (_todoIsOverdue(t, todayKey) && !doneToday) overdueTodos.push(t);
    if (!scheduled || scheduledKey === todayKey) todayTodos.push(t);
    else if (tomorrowKey && scheduledKey === tomorrowKey) tomorrowTodos.push(t);
    else if (scheduled && scheduledKey > _afterKey) futureTodos.push(t);
  }
  overdueTodos.sort((a,b) => {
    const dk = _jalaliKey(_todoScheduledDate(a)) - _jalaliKey(_todoScheduledDate(b));
    if (dk !== 0) return dk;
    return (a.time||'').localeCompare(b.time||'');
  });
  futureTodos.sort((a,b) => _jalaliKey(_todoScheduledDate(a))-_jalaliKey(_todoScheduledDate(b)));

  // کارهای repeat عقب‌افتاده: پیش‌نمایش نوبت بعدی فقط اگر بعد از امروز باشد.
  // نوبت امروز همان catch-up است و نباید جداگانه به «فردا» برود.
  const _repeatPreviewItems = [];
  overdueTodos.filter(t => t.repeat && t.repeat !== 'none' && !t.done).forEach(t => {
    const nextDate = _calcNextRepeatDate(t);
    if (!nextDate) return;
    const nextKey = _jalaliKey(nextDate);
    if (nextKey === tomorrowKey) {
      // اگه قبلاً نیست اضافه کن
      if (!tomorrowTodos.find(x => x.id === t.id)) {
        tomorrowTodos.push({ ...t, date_jalali: nextDate, _isRepeatPreview: true });
      }
    } else if (nextKey > (tomorrowKey || todayKey)) {
      if (!futureTodos.find(x => x.id === t.id)) {
        futureTodos.push({ ...t, date_jalali: nextDate, _isRepeatPreview: true });
        futureTodos.sort((a,b) => _jalaliKey(a.date_jalali)-_jalaliKey(b.date_jalali));
      }
    }
  });

  const pending = todayTodos.filter(t=>!t.done).length;
  // ۱۴۰۵/۰۹/۱۷: شماره‌ی اولویت پشت سر هم نمایش داده می‌شود (۱، ۲، ۳ …) حتی اگر رتبه‌ی ذخیره‌شده فاصله داشته باشد
  const _tpPrioSeq = new Map();
  // ۱۴۰۵/۰۹/۲۴: در «همه»، روتین‌های امروز در یک ردیف جمع‌شونده جدا می‌آیند و در شماره‌گذاری اولویت لیست اصلی حساب نمی‌شوند.
  const _tpGroupRoutines = _tpTodoCat === 'all';
  const _tpIsRoutine = t => _tpTodoCatOf(t) === 'routine';
  (() => {
    const byPerson = new Map();
    todayTodos.concat(_tpBoardExtra).forEach(t => {
      const r = _parseMainTodayRank(t.main_today_rank);
      if (!(r > 0)) return;
      if (_tpGroupRoutines && _tpIsRoutine(t)) return;
      const s = _todoScheduledDate(t);
      if (s && _jalaliKey(s) !== todayKey) return;
      const k = _todo135PersonKey(t);
      if (!byPerson.has(k)) byPerson.set(k, []);
      byPerson.get(k).push(t);
    });
    byPerson.forEach(list => {
      const seen = new Set();
      list.sort((a, b) => _parseMainTodayRank(a.main_today_rank) - _parseMainTodayRank(b.main_today_rank))
        .forEach(t => { if (seen.has(t.id)) return; seen.add(t.id); _tpPrioSeq.set(t.id, seen.size); });
    });
  })();
  const doneCnt = todayTodos.filter(t=>t.done).length;
  const mainTodayTodos = todayTodos
    .filter(t => +t.main_today_rank > 0)
    .sort((a,b) => (+a.main_today_rank || 99) - (+b.main_today_rank || 99) || _sortByTime(a,b));
  const mainTodayIds = new Set(mainTodayTodos.map(t => t.id));
  const goalById = new Map();
  (_db.goals || []).forEach(g => {
    if (!g || g.id == null) return;
    goalById.set(g.id, g);
    goalById.set(String(g.id), g);
  });
  const staffById = new Map();
  (_db.staff || []).forEach(s => {
    if (!s || s.id == null || (typeof staffIsPersonnel === 'function' && !staffIsPersonnel(s))) return;
    staffById.set(String(s.id), s);
  });
  const isGuestList = typeof _isTeamGuest === 'function' && _isTeamGuest();
  const employerLabel = isGuestList ? (_todoEmployerLabel() || '') : '';
  const coarsePointer = typeof _todoIsCoarsePointer === 'function' && _todoIsCoarsePointer();
  const _tpNowMin = (() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); })();
  const _tpHm = (v) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '')); return m ? (+m[1]) * 60 + (+m[2]) : -1; };
  // کار «الان» (در حال انجام) یا «بعدی» امروز
  const _tpNextInfo = (() => {
    let best = null;
    todayTodos.forEach(x => {
      if (x.done || !x.time) return;
      const st = _tpHm(x.time);
      if (st < 0) return;
      const en = st + Math.max(_todoDurationMinutes(x) || 0, 0);
      if (st <= _tpNowMin && _tpNowMin < en) { if (!best || best.kind !== 'now' || st < best.st) best = { id: x.id, kind: 'now', st }; return; }
      if (st > _tpNowMin && (!best || (best.kind === 'next' && st < best.st))) best = { id: x.id, kind: 'next', st };
    });
    return best;
  })();
  const repeatIcons = {none:'',daily:'🔄',every2days:'↩️',weekly:'📅',monthly:'🗓',custom_weekdays:'⚙️'};

  const _tpViewDay = _tpTodoSelectedDay();
  const _tpViewKey = _jalaliKey(_tpViewDay);
  const _tpIsTodayView = _tpViewKey === todayKey;
  const _tpDayItemsForOverlap = _tpIsTodayView ? todayTodos : _tpTodoItemsForDay(_tpViewDay);
  const _tpOverlapIds = typeof _tpTodoOverlapIds === 'function' ? _tpTodoOverlapIds(_tpDayItemsForOverlap) : new Set();

  const renderTodo = (t) => {
    const isOverdue = _todoIsOverdue(t);
    const priority = t.priority || 'none';
    const repeatIcon = repeatIcons[t.repeat||'none'];
    const todoMenuId = `todo-menu-${t.id}`;
    const assigneeLabel = (() => {
      const staff = staffById.get(String(t.assignee_id || t.staff_id || ''));
      if (staff) return _todoStaffName(staff);
      return t.assignee_email || '';
    })();
    const goal = t.goal_id ? (goalById.get(t.goal_id) || goalById.get(String(t.goal_id))) : null;
    const cat = _TP_TODO_CATS.find(c => c.key === _tpTodoCatOf(t));
    const tpSched = _todoScheduledDate(t);
    const tpHideDate = !isOverdue && (!tpSched || _jalaliKey(tpSched) === _tpViewKey || (t._isRepeatPreview && _jalaliKey(t.date_jalali) === _tpViewKey));
    let tpEnd = '';
    try { tpEnd = t.time ? (_todoEndTime(t.time, _todoDurationMinutes(t)) || '') : ''; } catch (e) {}
    let tpTimeState = '';
    let tpTimeTag = '';
    if (t.time && _tpIsTodayView && !t.done && !t._isRepeatPreview && (!tpSched || _jalaliKey(tpSched) === todayKey)) {
      if (_tpNextInfo && _tpNextInfo.id === t.id) { tpTimeState = ' is-next'; tpTimeTag = _tpNextInfo.kind === 'now' ? 'الان' : 'بعدی'; }
      else {
        const st = _tpHm(t.time);
        const en = st + Math.max(_todoDurationMinutes(t) || 0, 0);
        if (st >= 0 && en <= _tpNowMin) { tpTimeState = ' is-late'; tpTimeTag = 'گذشته'; }
      }
    }
    const tpHasOverlap = !t.done && !t._isRepeatPreview && _tpOverlapIds.has(t.id);
    const tpTimeCol = (t.time && tpHideDate) ? `<div class="tp-todo-timecol${tpTimeState}${tpHasOverlap ? ' is-overlap' : ''}"><span class="tp-tc-time" dir="ltr"><b>${escapeHtml(t.time)}</b>${tpEnd ? ` <span>– ${escapeHtml(tpEnd)}</span>` : ''}</span>${tpTimeTag ? `<i>${tpTimeTag}</i>` : ''}${tpHasOverlap ? '<em class="tp-tc-overlap" title="تداخل زمانی با کار دیگری در همین روز">تداخل</em>' : ''}</div>` : '';
    const tpDateBadge = tpHideDate ? '' : _todoDateBadge(t, todayKey, tomorrowKey, isOverdue);

    let borderColor = 'var(--border)';
    let titleColor = 'var(--text)', priorityBadge = '';
    if (t.done) {
      titleColor = 'var(--text3)';
    } else if (isOverdue) {
      borderColor = 'rgba(239,68,68,.38)';
    }
    if (!t.done) {
      if (priority === 'urgent') priorityBadge = '<span class="tp-prio is-urgent">فوری</span>';
      else if (priority === 'high') priorityBadge = '<span class="tp-prio is-high">بالا</span>';
    }
    return `<div data-todo-id="${t.id}" draggable="${coarsePointer ? 'false' : 'true'}"
      class="todo-row todo-row-lite${t._isRepeatPreview ? ' is-preview' : ''}${_tpTodoSubOpenId == t.id ? ' tp-sub-open' : ''}"
      style="display:flex;align-items:flex-start;flex-wrap:wrap;gap:10px;padding:10px 12px;
        background:var(--bg2);
        border:1px solid ${borderColor};
        border-radius:10px;margin-bottom:6px;opacity:${t.done?.5:1};
        cursor:default;user-select:none">
      <span class="todo-drag-handle">⠿</span>
      <button data-todo-complete onpointerdown="_todoCompletePointerDown(event,${t.id})" onpointerup="_todoCompletePointerUp(event,${t.id})" onpointercancel="_todoCompletePointerCancel(event)" onclick="_todoCompleteClick(event,${t.id})" aria-pressed="${t.done ? 'true' : 'false'}"
        style="width:22px;height:22px;border-radius:50%;flex-shrink:0;margin-top:2px;cursor:pointer;
          border:2px solid ${t.done?'var(--green)':priority==='urgent'?'var(--red)':priority==='high'?'var(--amber)':isOverdue?'rgba(239,68,68,.7)':'var(--text3)'};
          background:${t.done?'var(--green)':'transparent'};
          color:white;font-size:11px;font-weight:700">
        ${t.done?'✓':''}
      </button>
      <div style="flex:1;min-width:0;cursor:pointer" onclick="${_todoCanEdit(t)?`openEditTodo(${t.id})`:`_openTodoReadonly(${t.id})`}">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:2px">
          ${_tpPrioSeq.has(t.id) ? `<span class="tp-prio-num" title="اولویت ${fa(_tpPrioSeq.get(t.id))} امروز">${fa(_tpPrioSeq.get(t.id))}</span>` : ''}
          <span data-todo-title style="font-size:13px;font-weight:${t.done?'400':'600'};text-decoration:${t.done?'line-through':'none'};color:${titleColor}">
            ${escapeHtml(t.title)}
          </span>
          ${cat?.key === 'clients'
            ? (_todoCustomerGotoChipHtml(t, cat) || `<span class="tp-todo-category-badge" style="--cat:${cat.color}">امور مشتریان</span>`)
            : (cat ? `<span class="tp-todo-category-badge" style="--cat:${cat.color}">${cat.label}</span>` : '')}
          ${_todoSubtaskBadgeHtml(t)}
          ${_todoFormBadgeHtml(t)}
          ${_tpTravelChipHtml(t)}
          ${t.sync_gcal ? _todoCalendarDeliveryHtml(t) : ''}
          ${typeof _tpSharedBadgeHtml === 'function' ? _tpSharedBadgeHtml(t) : ''}
          ${cat?.key === 'clients' ? '' : _todoCustomerGotoChipHtml(t)}
          ${isOverdue?'<span class="tp-prio is-overdue">' + _tpTodoDaysAgoLabel(_todoScheduledDate(t)) + '</span>':''}
          ${goal ? '<span class="tp-chip" title="هدف: ' + escapeHtml(goal.title) + '">' + escapeHtml(String(goal.title || '').length > 22 ? String(goal.title).slice(0, 22) + '…' : String(goal.title || '')) + '</span>'
              + (t.goal_action_kind === 'micro'
                ? '<span class="tp-chip">اقدامک</span>'
                : t.goal_action_kind === 'action'
                  ? '<span class="tp-chip">اقدام</span>'
                  : '')
            : ''}
          ${assigneeLabel?`<span class="tp-chip" style="background:rgba(124,106,247,.14);color:var(--accent2)">👤 ${escapeHtml(assigneeLabel)}</span>`:''}
          ${!assigneeLabel && Array.isArray(t.invited_names) && t.invited_names.length ? `<span class="tp-chip" style="background:rgba(124,106,247,.14);color:var(--accent2)">👥 ${escapeHtml(t.invited_names.join('، '))}</span>` : ''}
          ${typeof _todoPartnerStageChipHtml === 'function' ? _todoPartnerStageChipHtml(t) : ''}
          ${employerLabel?`<span class="tp-chip">🏢 ${escapeHtml(employerLabel)}</span>`:''}
          ${Array.isArray(t.completion_checklist) && t.completion_checklist.length ? `<span class="tp-chip">${t.done && Array.isArray(t.completion_answers) ? `📋 ${fa(t.completion_answers.filter(a => a.checked).length)}/${fa(t.completion_answers.length)}` : '📋 سوالات پایان کار'}</span>` : ''}
          ${_todoSignatureChipHtml(t)}
          ${typeof _todoSettlementBadgeHtml === 'function' ? _todoSettlementBadgeHtml(t) : ''}
          ${_todoReviewChipHtml(t)}
          ${t.requires_report && t.requires_report !== 'none' && !(Array.isArray(t.completion_checklist) && t.completion_checklist.length) ?`<span class="tp-chip">گزارش ${t.requires_report==='required'?'الزامی':'اختیاری'}</span>`:''}
        </div>
        ${t.note?`<button type="button" class="tp-note-toggle" onclick="event.stopPropagation();this.classList.toggle('is-open')" title="${escapeHtml(t.note.slice(0,300))}" aria-label="نمایش توضیحات"><span class="tp-note-ic">توضیحات</span><span class="tp-note-text">${escapeHtml(t.note.slice(0,300))}${t.note.length>300?'…':''}</span></button>`:''}
        ${_tpTodoFormChipsHtml(t)}
        ${_todoReturnNoteHtml(t)}
        ${_todoFeedbackHtml(t)}
        ${tpDateBadge ? `<div style="font-size:11px;margin-top:5px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">${tpDateBadge}</div>` : ''}
      </div>
      ${tpTimeCol}
      ${!t.done && !t._isRepeatPreview && _todoCanEdit(t) ? `<button type="button" class="tp-todo-quick-defer" onclick="_tpTodoQuickDefer(event,${t.id})" title="انتقال به فردا">فردا ↪</button>` : ''}
      <div class="row-menu" onclick="event.stopPropagation()">
        <button class="row-menu-btn todo-overdue-menu-btn" onclick="toggleRowMenu(event,'${todoMenuId}')" aria-label="عملیات کار">⋮</button>
        <div class="row-menu-panel" id="${todoMenuId}">
          ${_todoCanEdit(t) && !t._isRepeatPreview ? `<div class="row-menu-item" onclick="_tpTodoOpenSubAdd(${t.id})">➕ ریزکار جدید</div>` : ''}
          ${!_isTeamGuest() && !t._isRepeatPreview && (!t.repeat || t.repeat === 'none') ? `<div class="row-menu-item" onclick="_tpOpenShareTodo('${_tpSharedIdArg(t.id)}')">👥 دعوت همکار</div>` : ''}
          ${_todoCanEdit(t) && !t._isRepeatPreview && !t.done && +t.main_today_rank > 0 ? `<div class="row-menu-item" onclick="_clearTodo135Slot(${t.id})">✕ حذف شماره اولویت</div>` : ''}
          ${_todoCanEdit(t) && !t._isRepeatPreview && !t.done && !(+t.main_today_rank > 0) && (!tpSched || _jalaliKey(tpSched) === todayKey) ? `<div class="row-menu-item" onclick="_tpTodoGivePriority(${t.id})">🔢 شماره اولویت بده</div>` : ''}
          <div class="row-menu-item" onclick="_resolveTodoMenuAction(${t.id},'move_tomorrow')">↪ ببر به فردا</div>
          <div class="row-menu-item" onclick="_resolveTodoMenuAction(${t.id},'move_today')">↩ ببر به امروز</div>
          <div class="row-menu-item" onclick="_resolveTodoMenuAction(${t.id},'skip')">⏭ رد کردن این نوبت</div>
          <div class="row-menu-item" style="color:var(--red)" onclick="_resolveTodoMenuAction(${t.id},'delete')">🗑 حذف</div>
        </div>
      </div>
      ${_todoSubtasksBlockHtml(t)}
    </div>`;
  };

  const sectionHeader = (icon, title, subtitle, color='var(--text)') => `
    <div style="display:flex;align-items:center;justify-content:space-between;margin:16px 0 8px">
      <h3 style="font-size:14px;font-weight:700;color:${color};margin:0;display:flex;align-items:center;gap:6px">
        ${icon} ${title}
      </h3>
      ${subtitle?`<span style="font-size:11px;color:var(--text3)">${subtitle}</span>`:''}
    </div>`;

  const shiftStaff = _isTeamGuest() && _todoSessionStaff();
  const shiftButton = shiftStaff && shiftStaff.work_mode !== 'project' ? `<button class="btn btn-ghost" style="width:100%;margin-bottom:10px" onclick="openStaffShifts(${Number(shiftStaff.id)})">شروع و پایان فعالیت · گزارش کار</button>` : '';
  let html = _todoTabsHtml() + shiftButton;
  // ۱۴۰۵/۰۹/۲۴: عنوان «امروز · تاریخ · انجام‌شده/کل» در همان ردیف ثابتِ دکمه‌های دسته می‌آید.
  if (_tpIsTodayView) {
    const _shH = typeof _tpSharedDayStats === 'function' ? _tpSharedDayStats(today) : { total: 0, done: 0 };
    window._tpTodayHeadInfo = { date: today, done: doneCnt + _shH.done, total: todayTodos.length + _shH.total, title: 'امروز' };
  } else {
    // ۱۴۰۵/۰۹/۲۴: روزهای دیگر هم همان ردیف «عنوان روز · تاریخ · انجام‌شده/کل + دسته‌ها» را دارند.
    const _dItems = _tpTodoItemsForDay(_tpViewDay).filter(t => !t._isRepeatPreview);
    const _dSh = typeof _tpSharedDayStats === 'function' ? _tpSharedDayStats(_tpViewDay) : { total: 0, done: 0 };
    const _isTomorrow = _jalaliKey(_tpViewDay) === _jalaliKey(_tomorrowJalaliStr());
    window._tpTodayHeadInfo = { date: _tpViewDay, done: _dItems.filter(t => t.done).length + _dSh.done, total: _dItems.length + _dSh.total, title: _isTomorrow ? 'فردا' : jalaliWeekdayName(_tpViewDay) };
  }
  html += _tpTodoHeaderHtml(_tpViewDay);
  html += _todoReviewBoxHtml();
  html += _tpTodoDayExtrasHtml(_tpViewDay);
  if (!isGuestList && typeof _tpSharedTasksHtml === 'function') html += _tpSharedTasksHtml(_tpViewDay);

  // ── عقب‌افتاده ──
  if (!_tpIsTodayView) {
    html += _tpTodoDayViewHtml(_tpViewDay, renderTodo);
  } else {
  const guestStaff = isGuestList && typeof _todoSessionStaff === 'function' ? _todoSessionStaff() : null;
  const boardTodos = guestStaff
    ? _todo135TodosForPerson(_todo135PersonKeyFromStaffId(guestStaff.id))
    : todayTodos.concat(_tpBoardExtra);
  boardTodos.forEach(t => {
    if (_parseMainTodayRank(t.main_today_rank) > 0) mainTodayIds.add(t.id);
  });
  // ۱۴۰۵/۰۹/۱۶: بخش «تمرکز امروز» حذف شد؛ کارهای شماره‌دار (اولویت ۱، ۲، …) بالای همین لیست امروز می‌آیند.

  // ── امروز ──
  const _tpShToday = typeof _tpSharedDayStats === 'function' ? _tpSharedDayStats(today) : { total: 0, done: 0 };
  const _tpSortMode = _tpTodaySortMode();
  if (todayTodos.length === 0) {
    html += `<div style="text-align:center;padding:20px;color:var(--text3);font-size:13px;background:var(--bg2);border-radius:10px;margin-bottom:8px">
      ${_tpTodoCat === 'all' ? (typeof _tpSharedDayCount === 'function' && _tpSharedDayCount(today) ? 'کار دیگری برای امروز نداری.' : 'امروز کاری نداری.') : 'در این دسته برای امروز کاری نیست.'}
    </div>`;
  } else {
    const _tpRk = t => _parseMainTodayRank(t.main_today_rank);
    const _tpRoutinesAll = _tpGroupRoutines ? todayTodos.filter(_tpIsRoutine) : [];
    const _tpMain = _tpGroupRoutines ? todayTodos.filter(t => !_tpIsRoutine(t)) : todayTodos;
    if (_tpRoutinesAll.length) html += _tpTodoRoutineGroupHtml(_tpRoutinesAll, renderTodo);
    if (_tpSortMode === 'time') {
      const _tpOpenAll = _tpMain.filter(t => !t.done);
      if (_tpOpenAll.length) html += _tpTodoTimedSplitHtml(_tpOpenAll, 'today', renderTodo);
    } else {
      const _tpRanked = _tpMain.filter(t => !t.done && _tpRk(t) > 0).sort((a, b) => _tpRk(a) - _tpRk(b));
      const _tpOpenToday = _tpMain.filter(t => !t.done && !(_tpRk(t) > 0));
      if (_tpRanked.length) html += _todoRenderedListHtml(_tpRanked, 'today-ranked', renderTodo);
      if (_tpOpenToday.length) html += _tpTodoTimedSplitHtml(_tpOpenToday, 'today', renderTodo);
    }
    // تیک‌خورده‌های امروز در «انجام‌شده» می‌مانند تا نوبت بعدی برسد (روتین‌های انجام‌شده داخل ردیف روتین‌اند).
    const _tpDoneToday = _tpMain.filter(t => t.done).sort((a, b) => ((_tpRk(a) || 99) - (_tpRk(b) || 99)) || _sortByTime(a, b));
    html += _tpTodoDoneFoldHtml(_tpDoneToday, 'today-done', renderTodo);
  }

  html += _tpTodoOverdueBarHtml(overdueTodos, renderTodo, todayKey);

  // ── فردا (کشویی - بدنه فقط وقتی باز است) ──
  if (_tpTodoCalMode === 'week' && tomorrowTodos.length > 0) {
    const tomorrowOpen = !!( _todoTomorrowExpanded || _todoListShown.tomorrow );
    const _tomorrowSorted = tomorrowOpen ? tomorrowTodos.sort(_sortByTime) : tomorrowTodos;
    html += `<details ${tomorrowOpen ? 'open' : ''} ontoggle="_setTodoTomorrowExpanded(this.open)" style="margin-top:12px">
      <summary style="list-style:none;cursor:pointer;user-select:none;margin-bottom:2px">
        ${sectionHeader('🌙', 'فردا', tomorrowStr + ' · ' + fa(tomorrowTodos.length) + ' کار', 'var(--accent2)')}
      </summary>
      <div style="margin-top:4px">
        ${tomorrowOpen ? _todoRenderedListHtml(_tomorrowSorted, 'tomorrow', renderTodo) : ''}
      </div>
    </details>`;
  }

  // ── محاسبه کلیدهای هفته / ماه / فصل / سال ──
  const _getWeekMonthSeasonYear = () => {
    const [jy, jm, jd] = _todayJalali();
    // آخر هفته جاری = شنبه آینده (در تقویم شمسی هفته شنبه تا جمعه است)
    const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
    const dow = new Date(gy, gm-1, gd).getDay(); // 0=Sun..6=Sat
    // شنبه = 6 در JS → روزهای تا شنبه بعدی
    const daysToSat = dow === 6 ? 7 : (6 - dow + 7) % 7 || 7;
    const endOfWeekArr = _addDays(jy, jm, jd, daysToSat);
    const endOfWeekKey = _jalaliKey(_formatJalali(...endOfWeekArr));
    // آخر ماه جاری
    const daysInMonth = jm <= 6 ? 31 : jm <= 11 ? 30 : 29;
    const endOfMonthKey = _jalaliKey(_formatJalali(jy, jm, daysInMonth));
    // آخر فصل جاری (فصل‌های شمسی: ۱-۳ بهار، ۴-۶ تابستان، ۷-۹ پاییز، ۱۰-۱۲ زمستان)
    const endSeasonMonth = jm <= 3 ? 3 : jm <= 6 ? 6 : jm <= 9 ? 9 : 12;
    const endSeasonDays = endSeasonMonth <= 6 ? 31 : 30;
    const endOfSeasonKey = _jalaliKey(_formatJalali(jy, endSeasonMonth, endSeasonDays));
    // آخر سال
    const endOfYearKey = _jalaliKey(_formatJalali(jy, 12, 29));
    return { endOfWeekKey, endOfMonthKey, endOfSeasonKey, endOfYearKey, jy };
  };

  // ── دسته‌بندی آینده ──
  if (_tpTodoCalMode === 'week' && futureTodos.length > 0) {
    const { endOfWeekKey, endOfMonthKey, endOfSeasonKey, endOfYearKey } = _getWeekMonthSeasonYear();
    const _renderCollapsible = (key, icon, title, subtitle, color, items) => {
      if (!items.length) return '';
      const isOpen = !!_todoFutureExpanded[key];
      const itemsHTML = isOpen ? _todoRenderedListHtml(items.sort(_sortByTime), 'future-' + key, renderTodo) : '';
      return '<details ' + (isOpen ? 'open ' : '') + 'ontoggle="_setTodoFutureExpanded(\'' + key + '\', this.open)" style="margin-top:10px">' +
        '<summary style="list-style:none;cursor:pointer;user-select:none;margin-bottom:2px">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;margin:10px 0 6px">' +
            '<h3 style="font-size:14px;font-weight:700;color:' + color + ';margin:0;display:flex;align-items:center;gap:6px">' +
              icon + ' ' + title +
            '</h3>' +
            '<span style="font-size:11px;color:var(--text3)">' + subtitle + '</span>' +
          '</div>' +
        '</summary>' +
        '<div style="margin-top:4px">' + itemsHTML + '</div>' +
        '</details>';
    };

    // مرز اول: بزرگتر از tomorrowKey
    const _afterTomorrow = Math.max(tomorrowKey, 0);
    // «این هفته» = از پس‌فردا تا آخر هفته (یا اگه endOfWeekKey < tomorrowKey، خالیه)
    const _weekEnd   = Math.max(endOfWeekKey, _afterTomorrow);
    const _monthEnd  = Math.max(endOfMonthKey, _weekEnd);
    const _seasonEnd = Math.max(endOfSeasonKey, _monthEnd);
    const _yearEnd   = Math.max(endOfYearKey, _seasonEnd);

    const _thisWeek   = futureTodos.filter(t => { const k = _jalaliKey(t.date_jalali); return k > _afterTomorrow && k <= endOfWeekKey; });
    const _thisMonth  = futureTodos.filter(t => { const k = _jalaliKey(t.date_jalali); return k > endOfWeekKey && k <= endOfMonthKey; });
    const _thisSeason = futureTodos.filter(t => { const k = _jalaliKey(t.date_jalali); return k > endOfMonthKey && k <= endOfSeasonKey; });
    const _thisYear   = futureTodos.filter(t => { const k = _jalaliKey(t.date_jalali); return k > endOfSeasonKey && k <= endOfYearKey; });
    const _beyond     = futureTodos.filter(t => _jalaliKey(t.date_jalali) > endOfYearKey);

    html += _renderCollapsible('week', '📅', 'این هفته', fa(_thisWeek.length) + ' کار', '#a78bfa', _thisWeek);
    html += _renderCollapsible('month', '🗓', 'این ماه', fa(_thisMonth.length) + ' کار', '#60a5fa', _thisMonth);
    html += _renderCollapsible('season', '🍂', 'این فصل', fa(_thisSeason.length) + ' کار', '#34d399', _thisSeason);
    html += _renderCollapsible('year', '📆', 'امسال', fa(_thisYear.length) + ' کار', '#fbbf24', _thisYear);
    if (_beyond.length > 0) {
      html += _renderCollapsible('beyond', '🔮', 'سال‌های بعد', fa(_beyond.length) + ' کار', '#9399ab', _beyond);
    }
  }

  // ── بدون تاریخ (اگه موجود) ──
  const noDateTodos = todayTodos.filter(t => !t.date_jalali && !t.done && !t.archived);
  if (noDateTodos.length > 0 && todayTodos.length === 0) {
    // اگه بدون تاریخ هستن و امروز نیستن (نباید پیش بیاد ولی safety)
  }

  } // پایان نمای امروز

  const paging = _todoPagingState(false);
  if (!paging.done && !paging.failed && typeof _scheduleTodoBackgroundPaging === 'function') {
    _scheduleTodoBackgroundPaging(false);
  }
  setContent(`${pageBar}${_todoCalendarResponsiveCss()}<div class="todo-calendar-shell tp-todo-v2">${_tpLinkCustomersBannerHtml()}${html}</div>`);
  if (!skipMaintenance) _checkTodoReminders();
  _initTodoDragDrop();
  const _renderMs = ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - _renderT0;
  window._todoListRenderStats = {
    ms: Math.round(_renderMs * 10) / 10,
    rows: window._todoRenderRowCount || 0,
    htmlChars: html.length,
    skipMaintenance,
  };
  try {
    if (localStorage.getItem('tp_todo_perf') === '1') {
      console.info('[TeamPulse] renderTodoList', window._todoListRenderStats);
    }
  } catch (e) {}
}


function _initTodoDragDrop() {
  if (_todoIsCoarsePointer()) return;
  const shell = document.querySelector('.todo-calendar-shell');
  if (!shell) return;
  let dragId = null, dragEl = null;
  const rowOf = (node) => {
    const el = node && node.closest ? node.closest('.todo-row[data-todo-id]') : null;
    if (!el || el.getAttribute('draggable') !== 'true') return null;
    return el;
  };

  shell.addEventListener('dragstart', e => {
    const el = rowOf(e.target);
    if (!el) return;
    dragId = +el.dataset.todoId;
    dragEl = el;
    el.style.opacity = '.3';
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  });

  shell.addEventListener('dragend', () => {
    if (dragEl) dragEl.style.opacity = '';
    document.querySelectorAll('.todo-drop-indicator').forEach(d => d.remove());
    dragEl = null; dragId = null;
  });

  shell.addEventListener('dragover', e => {
    const el = rowOf(e.target);
    if (!dragEl || !el || el === dragEl) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    document.querySelectorAll('.todo-drop-indicator').forEach(d => d.remove());
    const indicator = document.createElement('div');
    indicator.className = 'todo-drop-indicator';
    indicator.style.cssText = 'height:2px;background:var(--accent);border-radius:2px;margin:2px 0;transition:none';
    el.parentNode.insertBefore(indicator, el);
  });

  shell.addEventListener('drop', e => {
    const el = rowOf(e.target);
    e.preventDefault();
    if (!dragId || !el || +el.dataset.todoId === dragId) return;
    const targetId = +el.dataset.todoId;
    const todos = _db.todos;
    const fromIdx = todos.findIndex(t => t.id === dragId);
    const toIdx = todos.findIndex(t => t.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = todos.splice(fromIdx, 1);
    const newToIdx = todos.findIndex(t => t.id === targetId);
    todos.splice(newToIdx, 0, moved);
    _save(false);
    renderTodoList();
  });
}


function _normalizeTodoSubtasks(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  list.forEach((item, index) => {
    const text = String(item && item.text != null ? item.text : item || '').trim().slice(0, 200);
    if (!text) return;
    let id = Number(item && item.id);
    if (!Number.isFinite(id) || id <= 0 || seen.has(id)) id = index + 1;
    while (seen.has(id)) id += 1;
    seen.add(id);
    const done = !!(item && item.done);
    const deferTo = done ? '' : _todoSubtaskDeferTo(item);
    out.push({ id, text, done, defer_to: deferTo, deferred: !!deferTo });
  });
  return out.slice(0, 40);
}

function _todoSubtasks(t) {
  return _normalizeTodoSubtasks(t && t.subtasks);
}

function _todoSubtaskDeferTo(item) {
  if (!item || item.done) return '';
  if (item.defer_to === 'next' || item.defer_to === 'tomorrow') return item.defer_to;
  if (item.deferred) return 'tomorrow';
  return '';
}

function _todoSubtaskDeferLabel(item) {
  const dest = _todoSubtaskDeferTo(item);
  if (dest === 'next') return 'دور بعدی';
  if (dest === 'tomorrow') return 'فردا';
  return '↪ انتقال';
}

function _todoSubtaskProgress(t) {
  const list = _todoSubtasks(t);
  const done = t?._occurrence ? 0 : list.filter(item => item.done).length;
  return { total: list.length, done };
}

function _todoSubtaskBadgeHtml(t) {
  const progress = _todoSubtaskProgress(t);
  if (!progress.total) return '';
  return `<span class="todo-subtask-badge" data-todo-sub-progress="${t.id}">${fa(progress.done)}/${fa(progress.total)} ریزکار</span>`;
}

function _todoSubtaskTickColors(t, item) {
  if (item.done || t.done) return { border: 'var(--green)', background: 'var(--green)' };
  if (_todoIsOverdue(t) || t.priority === 'urgent') return { border: 'var(--red)', background: 'transparent' };
  if (t.priority === 'high') return { border: 'var(--amber)', background: 'transparent' };
  return { border: 'var(--border2)', background: 'transparent' };
}

function _applyParentTickToSubtasks(list) {
  let leftover = 0;
  let next = 0;
  const subtasks = _normalizeTodoSubtasks(list).map(item => {
    if (item.defer_to === 'next' && !item.done) {
      next += 1;
      return { ...item, done: false, defer_to: 'next', deferred: true };
    }
    if ((item.defer_to === 'tomorrow' || item.deferred) && !item.done) {
      leftover += 1;
      return { ...item, done: false, defer_to: '', deferred: false };
    }
    return { ...item, done: true, defer_to: '', deferred: false };
  });
  return { subtasks, leftover, next };
}

function _carryDeferredSubtasks(t) {
  const applied = _applyParentTickToSubtasks(t.subtasks);
  t.subtasks = applied.subtasks;
  t.updated_at = new Date().toISOString();
  if (applied.leftover) {
    const tomorrow = typeof _tomorrowJalaliStr === 'function' ? _tomorrowJalaliStr() : '';
    const currentKey = _jalaliKey(_todoScheduledDate(t) || '');
    if (tomorrow && (!currentKey || currentKey <= _jalaliToday())) {
      t.date_jalali = tomorrow;
      t.scheduled_date = tomorrow;
      t.scheduledDate = tomorrow;
      t.main_today_rank = 0;
    }
    return applied;
  }
  return applied;
}

function _todoParentTickShouldHold(t, carried) {
  if (!carried) return false;
  if (carried.leftover) return true;
  return !!(carried.next && !_isTodoRecurring(t));
}

function _todoParentTickHoldToast(carried) {
  if (carried?.leftover) return 'ریزکارهای امروز تیک شد؛ بقیه برای فردای همین کار ماند';
  return 'ریزکارهای دور بعد تیک نشدند؛ این کار تکرار ندارد و باز ماند';
}

function _carryDeferredSubtasksToTomorrow(t) {
  const carried = _carryDeferredSubtasks(t);
  return _todoParentTickShouldHold(t, carried);
}

function _todoSubtaskAddRowHtml(todoId) {
  return `<div class="todo-subtask-add">
    <span class="todo-subtask-add-mark" aria-hidden="true"></span>
    <input class="todo-subtask-add-input" id="todo-sub-add-${todoId}" maxlength="200" placeholder="ریزکار جدید..." aria-label="ریزکار جدید" onkeydown="_tpOnEnter1(event,'_addTodoSubtaskFromList',${todoId})">
    <button type="button" class="todo-subtask-add-btn" onclick="_addTodoSubtaskFromList(${todoId})" aria-label="افزودن">+</button>
  </div>`;
}

function _todoSubtasksBlockHtml(t) {
  const list = _todoSubtasks(t);
  const isFutureOcc = !!t?._occurrence;
  const canEdit = !isFutureOcc && _todoCanEdit(t);
  const canComplete = !isFutureOcc && _todoCanComplete(t);
  if (!list.length && !canEdit) return '';
  const items = list.map(rawItem => {
    const item = isFutureOcc ? { ...rawItem, done: false, deferred: false, defer_to: '' } : rawItem;
    const colors = _todoSubtaskTickColors(t, item);
    const dest = _todoSubtaskDeferTo(item);
    const deferBtn = (canComplete || canEdit) && !item.done
      ? `<button type="button" class="todo-subtask-defer${dest ? ' is-on' : ''}${dest === 'next' ? ' is-next' : ''}" onclick="_openTodoSubtaskDeferSheet(${t.id},${item.id})" title="انتقال ریزکار به فردا یا دور بعدی">${_todoSubtaskDeferLabel(item)}</button>`
      : '';
    return `<div class="todo-subtask${item.done ? ' is-done' : ''}${dest ? ' is-deferred' : ''}${dest === 'next' ? ' is-next' : ''}" data-subtask-id="${item.id}">
    <button type="button" class="todo-subtask-tick" ${canComplete ? '' : 'disabled'} aria-pressed="${item.done ? 'true' : 'false'}" onclick="_toggleTodoSubtask(${t.id},${item.id})"
      style="border-color:${colors.border};background:${colors.background}">${item.done ? '✓' : ''}</button>
    <span>${escapeHtml(item.text)}</span>
    ${deferBtn}
    ${canEdit ? `<button type="button" class="todo-subtask-del" onclick="_deleteTodoSubtask(${t.id},${item.id})" aria-label="حذف ریزکار">×</button>` : ''}
  </div>`;
  }).join('');
  return `<div class="todo-subtasks${list.length ? '' : ' is-empty'}">
    ${items}
    ${canEdit ? _todoSubtaskAddRowHtml(t.id) : ''}
  </div>`;
}

function _todoSubtaskEditorHtml() {
  const list = Array.isArray(window._todoSubtaskDraft) ? window._todoSubtaskDraft : [];
  return `<div class="form-group full todo-subtasks-editor">
    <label class="form-label">ریزکارها</label>
    <div id="todo-subtask-draft-list">${list.map(_todoSubtaskDraftRowHtml).join('') || '<div class="todo-subtask-empty">هنوز ریزکاری تعریف نشده</div>'}</div>
    <div class="todo-subtask-add">
      <span class="todo-subtask-add-mark" aria-hidden="true"></span>
      <input class="todo-subtask-add-input" id="todo-subtask-new" maxlength="200" placeholder="مثلاً: پیام بده، فایل را بفرست..." aria-label="ریزکار جدید" onkeydown="_tpOnEnter(event,'_addTodoSubtaskDraft')">
      <button type="button" class="todo-subtask-add-btn" onclick="_addTodoSubtaskDraft()" aria-label="افزودن">+</button>
    </div>
  </div>`;
}

function _todoSubtaskDraftRowHtml(item) {
  return `<div class="todo-subtask${item.done ? ' is-done' : ''}${item.deferred ? ' is-deferred' : ''}" data-subtask-id="${item.id}">
    <button type="button" class="todo-subtask-tick" aria-pressed="${item.done ? 'true' : 'false'}" onclick="_toggleTodoSubtaskDraft(${item.id})"
      style="border-color:${item.done ? 'var(--green)' : 'var(--border2)'};background:${item.done ? 'var(--green)' : 'transparent'}">${item.done ? '✓' : ''}</button>
    <span>${escapeHtml(item.text)}</span>
    ${item.done ? '' : `<button type="button" class="todo-subtask-defer${_todoSubtaskDeferTo(item) ? ' is-on' : ''}${_todoSubtaskDeferTo(item) === 'next' ? ' is-next' : ''}" onclick="_openTodoSubtaskDraftDeferSheet(${item.id})">${_todoSubtaskDeferLabel(item)}</button>`}
    <button type="button" class="todo-subtask-del" onclick="_removeTodoSubtaskDraft(${item.id})" aria-label="حذف ریزکار">×</button>
  </div>`;
}

function _nextTodoSubtaskId(list) {
  return Math.max(0, ...(list || []).map(item => Number(item.id) || 0)) + 1;
}

function _addTodoSubtaskDraft() {
  const input = document.getElementById('todo-subtask-new');
  const text = String(input?.value || '').trim();
  if (!text) return;
  const draft = Array.isArray(window._todoSubtaskDraft) ? window._todoSubtaskDraft : [];
  draft.push({ id: _nextTodoSubtaskId(draft), text: text.slice(0, 200), done: false });
  window._todoSubtaskDraft = _normalizeTodoSubtasks(draft);
  if (input) input.value = '';
  _refreshTodoSubtaskDraftList();
}

function _removeTodoSubtaskDraft(id) {
  window._todoSubtaskDraft = _normalizeTodoSubtasks((window._todoSubtaskDraft || []).filter(item => Number(item.id) !== Number(id)));
  _refreshTodoSubtaskDraftList();
}

function _toggleTodoSubtaskDraft(id, checked) {
  const draft = Array.isArray(window._todoSubtaskDraft) ? window._todoSubtaskDraft : [];
  const item = draft.find(row => Number(row.id) === Number(id));
  if (!item) return;
  item.done = arguments.length > 1 ? !!checked : !item.done;
  if (item.done) { item.deferred = false; item.defer_to = ''; }
  _refreshTodoSubtaskDraftList();
}

function _todoSubtaskDeferChoices() {
  return [
    { value: '', label: 'همین نوبت', desc: 'با تیک کار، این ریزکار هم تیک می‌شود' },
    { value: 'tomorrow', label: 'فردا', desc: 'با تیک کار، به فردای همین کار می‌رود' },
    { value: 'next', label: 'دور بعدی', desc: 'با تیک کار، برای نوبت تکرار بعد می‌ماند' },
  ];
}

function _openTodoSubtaskDraftDeferSheet(id) {
  const draft = Array.isArray(window._todoSubtaskDraft) ? window._todoSubtaskDraft : [];
  const item = draft.find(row => Number(row.id) === Number(id));
  if (!item || item.done) return;
  _openQuickPickSheet('انتقال ریزکار', _todoSubtaskDeferChoices(), _todoSubtaskDeferTo(item), (val) => {
    _setTodoSubtaskDraftDefer(id, val);
  });
}

function _setTodoSubtaskDraftDefer(id, val) {
  const draft = Array.isArray(window._todoSubtaskDraft) ? window._todoSubtaskDraft : [];
  const item = draft.find(row => Number(row.id) === Number(id));
  if (!item || item.done) return;
  item.defer_to = val === 'next' || val === 'tomorrow' ? val : '';
  item.deferred = !!item.defer_to;
  _refreshTodoSubtaskDraftList();
}

function _deferTodoSubtaskDraft(id) {
  _openTodoSubtaskDraftDeferSheet(id);
}

function _takeTodoSubtaskDraftForSave() {
  const input = document.getElementById('todo-subtask-new');
  const pending = String(input?.value || '').trim();
  const draft = Array.isArray(window._todoSubtaskDraft) ? window._todoSubtaskDraft.slice() : [];
  if (pending) {
    draft.push({ id: _nextTodoSubtaskId(draft), text: pending.slice(0, 200), done: false });
    if (input) input.value = '';
  }
  window._todoSubtaskDraft = _normalizeTodoSubtasks(draft);
  return window._todoSubtaskDraft.slice();
}

function _refreshTodoSubtaskDraftList() {
  const el = document.getElementById('todo-subtask-draft-list');
  if (!el) return;
  const list = Array.isArray(window._todoSubtaskDraft) ? window._todoSubtaskDraft : [];
  el.innerHTML = list.map(_todoSubtaskDraftRowHtml).join('') || '<div class="todo-subtask-empty">هنوز ریزکاری تعریف نشده</div>';
  _tpExtraSummary();
}

function _persistTodoSubtasks(t) {
  t.subtasks = _normalizeTodoSubtasks(t.subtasks);
  t.updated_at = new Date().toISOString();
  try {
    _save(true, { scheduleServerSync: false, quiet: true });
    void _syncTodoDelta(t, 'edit');
  } catch (e) {
    console.error('[TeamPulse] todo subtask persist failed:', e);
  }
}

function _paintTodoSubtasks(t) {
  if (!t) return;
  const parseEl = html => {
    if (!html) return null;
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return tmp.firstElementChild;
  };
  document.querySelectorAll('.todo-row[data-todo-id="' + t.id + '"]').forEach(row => {
    const nextEl = parseEl(_todoSubtasksBlockHtml(t));
    const current = row.querySelector('.todo-subtasks');
    if (current) {
      if (nextEl) current.replaceWith(nextEl);
      else current.remove();
    } else if (nextEl) {
      row.appendChild(nextEl);
    }
    const badge = row.querySelector('[data-todo-sub-progress]');
    const nextBadgeEl = parseEl(_todoSubtaskBadgeHtml(t));
    if (badge) {
      if (nextBadgeEl) badge.replaceWith(nextBadgeEl);
      else badge.remove();
    } else if (nextBadgeEl) {
      row.querySelector('[data-todo-title]')?.after(nextBadgeEl);
    }
  });
  document.querySelectorAll('.todo-135-item[data-todo-id="' + t.id + '"] [data-todo-sub-progress]').forEach(badge => {
    const nextBadgeEl = parseEl(_todoSubtaskBadgeHtml(t));
    if (nextBadgeEl) badge.replaceWith(nextBadgeEl);
    else badge.remove();
  });
}

function _toggleTodoSubtask(todoId, subId, checked) {
  _todosInit();
  const t = _db.todos.find(x => x.id == todoId);
  if (!t) return;
  if (!_todoCanComplete(t)) { showToast('برای تیک‌زدن این ریزکار دسترسی نداری', 'error'); return; }
  t.subtasks = _todoSubtasks(t);
  const item = t.subtasks.find(row => Number(row.id) === Number(subId));
  if (!item) return;
  item.done = arguments.length > 2 ? !!checked : !item.done;
  if (item.done) { item.deferred = false; item.defer_to = ''; }
  _persistTodoSubtasks(t);
  _paintTodoSubtasks(t);
}

function _openTodoSubtaskDeferSheet(todoId, subId) {
  _todosInit();
  const t = _db.todos.find(x => x.id == todoId);
  if (!t) return;
  if (!_todoCanComplete(t) && !_todoCanEdit(t)) {
    showToast('برای انتقال این ریزکار دسترسی نداری', 'error');
    return;
  }
  const item = _todoSubtasks(t).find(row => Number(row.id) === Number(subId));
  if (!item || item.done) return;
  _openQuickPickSheet('انتقال ریزکار', _todoSubtaskDeferChoices(), _todoSubtaskDeferTo(item), (val) => {
    _setTodoSubtaskDefer(todoId, subId, val);
  });
}

function _setTodoSubtaskDefer(todoId, subId, val) {
  _todosInit();
  const t = _db.todos.find(x => x.id == todoId);
  if (!t) return;
  t.subtasks = _todoSubtasks(t);
  const item = t.subtasks.find(row => Number(row.id) === Number(subId));
  if (!item || item.done) return;
  item.defer_to = val === 'next' || val === 'tomorrow' ? val : '';
  item.deferred = !!item.defer_to;
  _persistTodoSubtasks(t);
  _paintTodoSubtasks(t);
  showToast(
    item.defer_to === 'next' ? 'این ریزکار برای دور بعدی همین کار ماند'
      : item.defer_to === 'tomorrow' ? 'این ریزکار برای فردای همین کار ماند'
      : 'ریزکار به همین نوبت برگشت',
    'success'
  );
}

function _deferTodoSubtaskTomorrow(todoId, subId) {
  _openTodoSubtaskDeferSheet(todoId, subId);
}

function _addTodoSubtaskFromList(todoId) {
  _todosInit();
  const t = _db.todos.find(x => x.id == todoId);
  if (!t) return;
  if (!_todoCanEdit(t)) { showToast('برای افزودن ریزکار دسترسی نداری', 'error'); return; }
  const input = document.getElementById('todo-sub-add-' + todoId);
  const text = String(input?.value || '').trim();
  if (!text) return;
  t.subtasks = _todoSubtasks(t);
  t.subtasks.push({ id: _nextTodoSubtaskId(t.subtasks), text: text.slice(0, 200), done: false });
  if (input) input.value = '';
  _persistTodoSubtasks(t);
  _paintTodoSubtasks(t);
  document.getElementById('todo-sub-add-' + todoId)?.focus();
}

function _deleteTodoSubtask(todoId, subId) {
  _todosInit();
  const t = _db.todos.find(x => x.id == todoId);
  if (!t) return;
  if (!_todoCanEdit(t)) { showToast('برای حذف ریزکار دسترسی نداری', 'error'); return; }
  t.subtasks = _todoSubtasks(t).filter(row => Number(row.id) !== Number(subId));
  _persistTodoSubtasks(t);
  _paintTodoSubtasks(t);
}

function _quickAddTodo(title, extra = null) {
  _todosInit();
  const id = _allocateTodoId();
  const today = _todayJalaliStr();
  const now = new Date().toISOString();
  const todo = {
    id, title, note: extra?.note || '', date_jalali: extra?.date_jalali || today, time: extra?.time || '',
    ...(extra?.duration_min ? { duration_min: extra.duration_min } : {}),
    ...(extra?.category ? { category: extra.category } : {}),
    repeat: extra?.repeat || 'none', weekdays: extra?.weekdays || '', remind_min: extra?.remind_min || 0,
    done: false, done_at: null, archived: false,
    created_at: now, updated_at: now, status: 'pending',
  };
  _db.todos.push(todo);
  if (!extra?.silent) {
    _save(true, { scheduleServerSync: false });
    void _syncTodoDelta(todo, 'create');
    showToast('✓ ' + title, 'success');
    renderTodoList();
  } else {
    void _syncTodoDelta(todo, 'create');
  }
  return todo;
}

// ── Toggle done ───────────────────────────────────────────────────────────────

function _todoCompletionRequiresForm(t) {
  return !t.done && (
    t.requires_report === 'required' || t.requires_report === 'optional' ||
    t.requires_attachment === 'required' || t.requires_attachment === 'optional' ||
    t.requires_signature === 'required' || t.requires_signature === 'optional' ||
    (Array.isArray(t.completion_checklist) && t.completion_checklist.length > 0)
  );
}

// اعلان گوشی جای فرم ندارد؛ فقط وقتی چیزی الزامی مانده باشد فرم پایان کار باز می‌شود.
function _todoCompletionHasMandatory(t) {
  return !t.done && (
    t.requires_report === 'required' ||
    (t.requires_attachment === 'required' && !_todoAttachments(t).length) ||
    (t.requires_signature === 'required' && !_todoCustomerSignature(t)) ||
    (Array.isArray(t.completion_checklist) && t.completion_checklist.some(item => item?.required))
  );
}

function _todoCompletePointerDown(event, id) {
  if (event?.button != null && event.button !== 0) return;
  const t = _db?.todos?.find(x => x.id == id);
  // A report/attachment opens the existing form; never make it look completed.
  if (!t || _todoCompletionRequiresForm(t)) return;
  event.currentTarget?.classList.add('todo-tick-press');
  try { event.currentTarget?.setPointerCapture?.(event.pointerId); } catch (e) {}
}

function _todoCompletePointerCancel(event) {
  event.currentTarget?.classList.remove('todo-tick-press');
}

function _todoCompletePointerUp(event, id) {
  if (event?.button != null && event.button !== 0) return;
  const button = event.currentTarget;
  button?.classList.remove('todo-tick-press');
  try { button?.releasePointerCapture?.(event.pointerId); } catch (e) {}
  if (!button) return;
  // Keep the synthesized click from running the same toggle a second time.
  button.dataset.todoPointerHandledAt = String(Date.now());
  event.preventDefault();
  _completeTodoFromList(id);
}

function _todoCompleteClick(event, id) {
  const handledAt = Number(event?.currentTarget?.dataset?.todoPointerHandledAt || 0);
  if (handledAt && Date.now() - handledAt < 750) {
    event.preventDefault();
    event.stopPropagation();
    return false;
  }
  // Retain keyboard activation while touch/pointer completion happens on pointerup.
  _completeTodoFromList(id);
  return false;
}

function _completeTodoFromList(id) {
  _todosInit();
  const t = _db.todos.find(x => x.id == id);
  if (!t) return;
  const scheduled = _todoScheduledDate(t);
  const needsCompletionForm = _todoCompletionRequiresForm(t);
  if (!needsCompletionForm && !t.done && scheduled && _jalaliKey(scheduled) < _jalaliToday()) {
    _resolveOverdueTodo(id, 'done');
    return;
  }
  _toggleTodo(id);
}


async function _toggleTodo(id) {
  _todosInit();
  const t = _db.todos.find(x => x.id == id);
  if (!t) return;
  if (typeof _clearTodoDeltaSyncBlock === 'function') _clearTodoDeltaSyncBlock(t.id);
  if (typeof _dropStaleTodoTickPersists === 'function') _dropStaleTodoTickPersists([t.id]);
  const clickedDoneOccurrence = !!(t.done && (t._snapshot || t._occurrence || t.archived));
  // Open rows always complete. A leftover snapshot must not turn a tick into
  // «حذف تیک» — that dialog is only for an already-done occurrence row.
  const snapshot = clickedDoneOccurrence ? t : null;
  if (snapshot) {
    if (!_todoCanComplete(snapshot) && !_todoCanComplete(t)) {
      showToast('برای برداشتن تیک این کار دسترسی نداری', 'error');
      return;
    }
    if (!await tpConfirm('تیک امروز این کار حذف شود؟')) return;
    _undoTodoTick(snapshot);
    return;
  }
  if (!_todoCanComplete(t)) { showToast('برای تیک‌زدن این کار دسترسی نداری', 'error'); return; }
  if (_todoCompletionRequiresForm(t)) {
    _openTodoCompletionReport(id);
    return;
  }
  _completeTodoWithReport(t, '');
}

function _undoTodoTick(t) {
  if (!t) return;
  if (typeof _clearTodoDeltaSyncBlock === 'function') _clearTodoDeltaSyncBlock(t.id);
  const occDate = (typeof _todoScheduledDate === 'function' ? _todoScheduledDate(t) : '') || (typeof _todayJalaliStr === 'function' ? _todayJalaliStr() : '');
  if (t._snapshot || t._occurrence) {
    const template = (!_isTeamGuest() && typeof _rewindRecurringTemplateFromSnapshot === 'function')
      ? _rewindRecurringTemplateFromSnapshot(t)
      : null;
    if (template) {
      try { if (typeof _gcal !== 'undefined') _gcal.onOccurrenceUndone(t, template); } catch (e) {}
      if (occDate) {
        template.date_jalali = occDate;
        template.scheduled_date = occDate;
        template.scheduledDate = occDate;
      }
      template.done = false;
      template.archived = false;
      template._snapshot = false;
      template.status = 'pending';
      template.done_at = null;
      template.completedAt = null;
      template.completed_at = null;
      template.updated_at = new Date().toISOString();
      _todoAddHistory(template, 'unchecked', true, false);
      if (typeof _dropStaleTodoTickPersists === 'function') _dropStaleTodoTickPersists([t.id, template.id]);
      if (typeof _rememberDeletedTodos === 'function') _rememberDeletedTodos([t.id]);
      _db.todos = (_db.todos || []).filter(row => String(row.id) !== String(t.id));
      if (typeof _partnerAfterTodoReopen === 'function') void _partnerAfterTodoReopen(null, t.id);
      renderTodoList({ skipMaintenance: true });
      try {
        _save(true, { scheduleServerSync: false, quiet: true });
        void _syncTodoDelta(t, 'delete');
        void _syncTodoDelta(template, 'reopen');
      } catch (e) {
        console.error('[TeamPulse] todo undo persist failed:', e);
      }
      return;
    }
    try { if (typeof _gcal !== 'undefined') _gcal.onOccurrenceUndone(t, null); } catch (e) {}
    t.done = false;
    t.archived = false;
    t._snapshot = false;
    t._occurrence = false;
    t.status = 'pending';
    t.done_at = null;
    t.completedAt = null;
    t.completed_at = null;
    if (occDate) {
      t.date_jalali = occDate;
      t.scheduled_date = occDate;
      t.scheduledDate = occDate;
    }
    t.updated_at = new Date().toISOString();
    _todoAddHistory(t, 'unchecked', true, false);
    if (typeof _partnerAfterTodoReopen === 'function') void _partnerAfterTodoReopen(t);
    if (typeof _dropStaleTodoTickPersists === 'function') _dropStaleTodoTickPersists([t.id]);
    renderTodoList({ skipMaintenance: true });
    try {
      _save(true, { scheduleServerSync: false, quiet: true });
      void _syncTodoDelta(t, 'reopen');
    } catch (e) {
      console.error('[TeamPulse] todo undo persist failed:', e);
    }
    return;
  }
  if (typeof _dropStaleTodoTickPersists === 'function') _dropStaleTodoTickPersists([t.id]);
  _completeTodoWithReport(t, '');
}


const _TODO_DEFAULT_COMPLETION_CHECKLIST = [
  { id: 'c1', text: 'به‌موقع پیش مشتری حاضر شدم', required: true },
  { id: 'c2', text: 'کار طبق توافق و با کیفیت انجام شد', required: true },
  { id: 'c3', text: 'توضیحات یا نکات بعدی به مشتری داده شد', required: false },
  { id: 'c4', text: 'مبلغ باقیمانده تسویه شد', required: false },
];
function _todoCompletionChecklistDefaults() {
  const saved = Array.isArray(_db?.todo_completion_checklist) ? _db.todo_completion_checklist : null;
  const list = saved && saved.length ? saved : _TODO_DEFAULT_COMPLETION_CHECKLIST;
  return list.filter(x => x && String(x.text || '').trim()).map((x, i) => ({
    id: String(x.id || ('c' + (i + 1))),
    text: String(x.text || '').trim(),
    required: !!x.required,
  }));
}
function _todoIsPartnerAssigned(t) {
  return !!(t && (t.assignee_id || t.staff_id || t.assignee_email || (Array.isArray(t.invited_names) && t.invited_names.length > 0)));
}
function _setTodoPartnerStage(id, stage) {
  const t = (_db?.todos || []).find(x => String(x.id) === String(id));
  if (!t || t.done) return;
  const prev = t.partner_stage || 'new';
  if (stage !== 'accepted' && stage !== 'in_progress') return;
  const now = new Date().toISOString();
  t.partner_stage = stage;
  if (stage === 'accepted' && !t.partner_accepted_at) t.partner_accepted_at = now;
  if (stage === 'in_progress') {
    if (!t.partner_accepted_at) t.partner_accepted_at = now;
    if (!t.partner_started_at) t.partner_started_at = now;
  }
  t.partner_stage_by = _sbUser?.name || _teamEmail() || 'local';
  t.updated_at = now;
  _todoAddHistory(t, 'partner_' + stage, prev, stage);
  _save(true, { scheduleServerSync: false });
  void _syncTodoDelta(t, 'edit');
  showToast(stage === 'accepted' ? 'نوبت پذیرفته شد ✓' : 'شروع کار ثبت شد ⚡', 'success');
  renderTodoList({ skipMaintenance: true });
}
function _todoPartnerStageChipHtml(t) {
  if (!_todoIsPartnerAssigned(t) || t.done || t._isRepeatPreview) return '';
  const st = t.partner_stage || '';
  if (st === 'in_progress') {
    return `<span class="tp-chip" style="color:var(--amber);background:rgba(251,191,36,.12)">⚡ در حال انجام</span>`;
  }
  if (st === 'accepted') {
    return `<span class="tp-chip" style="color:var(--green)">✓ پذیرفته‌شده</span><button type="button" class="tp-chip" style="color:var(--accent2);cursor:pointer;border:1px solid rgba(124,106,247,.35)" onclick="event.stopPropagation();_setTodoPartnerStage(${Number(t.id)},'in_progress')">▶ شروع کار</button>`;
  }
  return `<button type="button" class="tp-chip" style="color:var(--green);cursor:pointer;border:1px solid rgba(62,207,142,.35)" onclick="event.stopPropagation();_setTodoPartnerStage(${Number(t.id)},'accepted')">👍 قبول کردم</button>`;
}
function _todoSettlementBadgeHtml(t) {
  const st = t && t.completion_settlement;
  if (!st || !(Number(st.amount) > 0)) return '';
  const cur = typeof _curLabel === 'function' ? _curLabel() : 'تومان';
  const amt = typeof fa === 'function' ? fa(Number(st.amount).toLocaleString('en-US')) : String(st.amount);
  if (st.payment_id != null && (_db?.payments || []).some(p => String(p.id) === String(st.payment_id))) {
    return `<span class="tp-chip" style="color:var(--green)">💰 تسویه ${amt} ${cur} ✓</span>`;
  }
  const approveBtn = typeof _todoCanRecordFinance === 'function' && _todoCanRecordFinance()
    ? `<button type="button" class="tp-chip" style="color:var(--green);cursor:pointer;border:1px solid rgba(62,207,142,.35)" onclick="event.stopPropagation();_approveTodoSettlement(${Number(t.id)})">✓ ثبت در مالی</button>`
    : '';
  return `<span class="tp-chip" style="color:var(--amber)">💰 تسویه ${amt} ${cur} (منتظر تایید مالی)</span>${approveBtn}`;
}
function _recordTodoSettlementPayment(t) {
  const st = t && t.completion_settlement;
  if (!st || !(Number(st.amount) > 0)) return false;
  if (st.payment_id != null && (_db?.payments || []).some(p => String(p.id) === String(st.payment_id))) return false;
  if (typeof _todoCanRecordFinance === 'function' && !_todoCanRecordFinance()) return false;
  const sid = Number(t.student_id);
  const s = typeof _todoCustomerById === 'function' ? _todoCustomerById(sid) : null;
  if (!s || !window.api?.payments?.add) return false;
  if (s.archived && typeof _todoCanCreateCustomer === 'function' && _todoCanCreateCustomer()) {
    try { window.api.students.setArchived({ id: sid, archived: false }); } catch (e) {}
  }
  const today = typeof _todayJalaliStr === 'function' ? _todayJalaliStr() : (typeof _formatJalali === 'function' && typeof _todayJalali === 'function' ? _formatJalali(..._todayJalali()) : '');
  const method = st.method || 'کارت به کارت';
  const account_id = (st.account_id !== undefined && st.account_id !== null && String(st.account_id).trim() !== '')
    ? st.account_id
    : ((typeof _pickDefaultFinancialAccountId === 'function' ? _pickDefaultFinancialAccountId(method) : null) || null);
  const prevLen = (_db.payments || []).length;
  window.api.payments.add({
    student_id: sid,
    package_id: t.form_package_id || null,
    amount: Number(st.amount),
    date: today,
    method,
    account_id,
    note: `تسویه پایان کار — ${t.title || 'نوبت'}`,
  });
  if ((_db.payments || []).length > prevLen) {
    st.payment_id = _db.payments[_db.payments.length - 1].id;
    st.status = 'recorded';
    st.approved_at = new Date().toISOString();
    return true;
  }
  return false;
}
function _approveTodoSettlement(id) {
  const t = (_db?.todos || []).find(x => String(x.id) === String(id));
  if (!t || !t.completion_settlement) return;
  if (typeof _todoCanRecordFinance === 'function' && !_todoCanRecordFinance()) return;
  const ok = _recordTodoSettlementPayment(t);
  if (!ok) { showToast('ثبت دریافتی انجام نشد (مشتری یا مبلغ را بررسی کنید)', 'error'); return; }
  t.updated_at = new Date().toISOString();
  _save(true, { scheduleServerSync: false });
  void _syncTodoDelta(t, 'edit');
  showToast('تسویه در مدیریت مالی ثبت شد ✓', 'success');
  renderTodoList({ skipMaintenance: true });
}
function _todoFeedbackHtml(t) {
  if (!t?.done || !(t.assignee_id || t.staff_id || t.student_id)) return '';
  const id = Number(t.id);
  if (!Number.isSafeInteger(id)) return '';
  if (_isTeamGuest() && !_todoCanView(t)) return '';
  _scheduleFeedbackRefresh();
  return `<div><button type="button" class="btn btn-ghost btn-sm" onclick="event.stopPropagation();_openTodoFeedback(${id}, this)">⭐ گرفتن نظر مشتری</button>
    <span data-feedback-todo="${id}" data-feedback-scope="${escapeHtml(_feedbackScope())}"></span></div>`;
}

function _copyTodoFeedbackUrl() {
  copyToClipboard(document.getElementById('todo-feedback-url')?.value || '', 'لینک کپی شد');
}

async function _openTodoFeedback(id, button) {
  const todo = (_db.todos || []).find(item => Number(item.id) === id);
  if (!todo?.done) return;
  const scope = _feedbackScope();
  button.disabled = true;
  try {
    const customer = _todoCustomerById(todo.student_id);
    const response = await _apiFetch('/api/feedback/create?' + scope, {
      method: 'POST',
      body: JSON.stringify({
        todo_id: id,
        business_name: _teamAccessSession()?.businessName || _db.meta?.business_name ||
          (typeof META !== 'undefined' && (META.businessName || META.companyName)) || '',
      }),
    });
    if (_feedbackScope() !== scope) return;
    if (!response.ok) {
      showToast(response.status === 409
        ? 'ابتدا منتظر همگام‌سازی کار انجام‌شده بمانید و دوباره تلاش کنید.'
        : 'ساخت لینک نظرسنجی ممکن نشد. دسترسی و اتصال را بررسی کنید.', 'error');
      return;
    }
    const survey = await response.json();
    if (_feedbackScope() !== scope) return;
    const { wa } = _crmNormalizePhoneForLinks(customer?.phone);
    const message = encodeURIComponent('سلام، از همراهی شما سپاسگزاریم. لطفاً نظر خود را درباره خدمات ما در این لینک ثبت کنید: ' + survey.url);
    const whatsapp = /^\d{8,15}$/.test(wa)
      ? `<a class="btn btn-ghost btn-sm" href="https://wa.me/${wa}?text=${message}" target="_blank" rel="noopener noreferrer">ارسال در واتساپ</a>` : '';
    openModal('نظر مشتری', `<div style="text-align:center">
      <img src="${escapeHtml(survey.qr)}" width="240" height="240" style="max-width:100%;height:auto" alt="کد QR لینک نظرسنجی">
      <input class="form-input" id="todo-feedback-url" dir="ltr" readonly aria-label="لینک نظرسنجی" value="${escapeHtml(survey.url)}">
      <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:8px">
      <button type="button" class="btn btn-primary btn-sm" onclick="_copyTodoFeedbackUrl()">کپی لینک</button>
      ${whatsapp}</div><div>${_feedbackReviewHtml(survey)}</div></div>`);
    _scheduleFeedbackRefresh();
  } catch (error) {
    showToast('ارتباط با سرور برقرار نشد.', 'error');
  } finally {
    button.disabled = false;
  }
}

function _todoCompletionSummaryHtml(t) {
  const answers = Array.isArray(t?.completion_answers) ? t.completion_answers : [];
  const report = String(t?.staff_report || '').trim();
  const attHtml = _todoAttachmentsHtml(t);
  const signHtml = _todoSignatureHtml(t);
  const att = !!(attHtml || signHtml);
  const st = t?.completion_settlement;
  const hasSettlement = !!(st && Number(st.amount) > 0);
  const feedback = typeof _todoFeedbackHtml === 'function' && typeof _feedbackScope === 'function' ? _todoFeedbackHtml(t) : '';
  if (!answers.length && !report && !att && !hasSettlement) return feedback;
  const listHtml = answers.length ? `<div style="display:grid;gap:4px;margin-bottom:${report || att || hasSettlement ? '8px' : '0'}">${answers.map(a =>
    `<div style="display:flex;align-items:center;gap:6px;font-size:12px;color:${a.checked ? 'var(--green)' : 'var(--text3)'}"><span>${a.checked ? '✓' : '○'}</span><span>${escapeHtml(a.text || '')}</span></div>`
  ).join('')}</div>` : '';
  const reportHtml = report ? `<div style="font-size:12px;color:var(--text2);line-height:1.8">${escapeHtml(report)}</div>` : '';
  let setHtml = '';
  if (hasSettlement) {
    const cur = typeof _curLabel === 'function' ? _curLabel() : 'تومان';
    const amt = typeof fa === 'function' ? fa(Number(st.amount).toLocaleString('en-US')) : String(st.amount);
    const recorded = st.payment_id != null && (_db?.payments || []).some(p => String(p.id) === String(st.payment_id));
    setHtml = `<div style="margin-top:6px;padding:6px 8px;border-radius:8px;background:rgba(124,106,247,.08);font-size:12px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      <span>💰 تسویه در محل: <b>${amt} ${cur}</b> (${escapeHtml(st.method || '—')})</span>
      ${recorded ? '<span style="color:var(--green)">✓ ثبت‌شده در مدیریت مالی</span>' : `<span style="color:var(--amber)">در انتظار تأیید مالی</span>${typeof _todoCanRecordFinance === 'function' && _todoCanRecordFinance() ? `<button type="button" class="btn btn-primary btn-sm" style="margin-right:auto;padding:2px 8px;font-size:11px" onclick="closeModal();_approveTodoSettlement(${Number(t.id)})">✓ ثبت در مالی</button>` : ''}`}
    </div>`;
  }
  return `<details open style="border:1px solid rgba(62,207,142,.24);border-radius:10px;padding:9px;background:rgba(62,207,142,.05);margin-top:8px"><summary style="cursor:pointer;font-weight:800;color:var(--green);font-size:12px">📋 گزارش و چک‌لیست پایان کار</summary><div style="margin-top:7px">${listHtml}${reportHtml}${attHtml}${signHtml}${setHtml}</div></details>${feedback}`;
}
// ── «بررسی همکار» ─────────────────────────────────────────────────────────────
// پرسنل تیک می‌زند، بررسی‌کننده تأیید یا با دلیل برمی‌گرداند، و اگر لازم باشد مدیر تأیید نهایی می‌کند.
function _todoCanSetReview() {
  return !_isTeamGuest() || _teamPerm('todo_edit_manager') || _teamPerm('todo_manage_staff') || _teamPerm('todo_create_others');
}

// chosen تعریف‌نشده یعنی فرم این بخش را ندارد: بررسی‌کنندهٔ پیش‌فرض همان پرسنل.
function _todoReviewerFields(assigneeId, chosen) {
  if (!assigneeId) return {};
  const staff = _db.staff || [];
  const id = chosen === undefined
    ? staff.find(s => String(s.id) === String(assigneeId))?.todo_reviewer_id
    : chosen;
  const reviewer = id && String(id) !== String(assigneeId)
    ? staff.find(s => staffIsPersonnel(s) && s.is_active !== false && s.is_active !== 0 && String(s.id) === String(id)) : null;
  const doer = staff.find(s => String(s.id) === String(assigneeId));
  // بررسی‌کننده فهرست پرسنل را ندارد؛ نام انجام‌دهنده همراه خود کار می‌رود.
  return reviewer ? { assignee_name: doer ? _todoStaffName(doer) : '', reviewer_id: reviewer.id, reviewer_name: _todoStaffName(reviewer), reviewer_email: reviewer.email || '' } : {};
}

function _todoReviewerOptionsHtml(assigneeId, value) {
  const people = (_db.staff || []).filter(s => staffIsPersonnel(s) && String(s.id) !== String(assigneeId) &&
    ((s.is_active !== false && s.is_active !== 0) || String(s.id) === String(value)));
  return `<option value="">بدون بررسی همکار</option>` + people.map(s =>
    `<option value="${escapeHtml(String(s.id))}" ${String(value || '') === String(s.id) ? 'selected' : ''}>${escapeHtml(_todoStaffName(s))}</option>`).join('');
}

function _todoReviewerFieldHtml(t, assigneeId) {
  const who = assigneeId === '__owner__' ? '' : (assigneeId || '');
  if (!_todoCanSetReview()) return '';
  const value = t ? t.reviewer_id : _todoReviewerFields(who).reviewer_id;
  return `<div id="todo-reviewer-wrap" style="margin-top:10px" ${who ? '' : 'hidden'}>
    <label class="form-label" for="todo-reviewer">چه کسی انجام کار را بررسی کند؟</label>
    <select class="form-input" id="todo-reviewer" onchange="_tpExtraSummary()">${_todoReviewerOptionsHtml(who, value)}</select>
    <div style="font-size:11px;color:var(--text3);line-height:1.8;margin-top:4px">بعد از تیک، کار منتظر تأیید این همکار می‌ماند.</div>
  </div>`;
}

function _todoReviewerSync(assigneeId) {
  const wrap = document.getElementById('todo-reviewer-wrap');
  const select = document.getElementById('todo-reviewer');
  if (!wrap || !select) return;
  const who = assigneeId === '__owner__' ? '' : (assigneeId || '');
  wrap.hidden = !who;
  select.innerHTML = _todoReviewerOptionsHtml(who, _todoReviewerFields(who).reviewer_id);
}

function _todoReviewerName(t) {
  const staff = (_db.staff || []).find(s => String(s.id) === String(t?.reviewer_id));
  return (staff && _todoStaffName(staff)) || t?.reviewer_name || 'همکار';
}

function _todoStatusLabel(t) {
  if (t.status === 'pending_review') return `منتظر بررسی ${escapeHtml(_todoReviewerName(t))}`;
  if (t.status === 'pending_approval') return 'منتظر تأیید مدیر';
  if (t.status === 'skipped') return 'رد شده';
  return t.done ? 'انجام‌شده' : 'انجام‌نشده';
}

// مدیر همیشه می‌تواند نظر بدهد؛ همکار فقط روی کاری که بررسی‌اش به او سپرده شده.
function _todoCanDecideReview(t) {
  if (!_todoAwaitingReview(t)) return false;
  return !_isTeamGuest() || (t.status === 'pending_review' && _todoIsReviewer(t));
}

function _todoReviewButtonsHtml(t, inModal = false) {
  if (!_todoCanDecideReview(t)) return '';
  return `<div class="tp-review-actions">
    <button type="button" class="btn btn-primary btn-sm" onclick="event.stopPropagation();_approveTodoCompletion(${Number(t.id)},${!!inModal})">✓ درست انجام شده</button>
    <button type="button" class="btn btn-ghost btn-sm" onclick="event.stopPropagation();_returnTodoForFix(${Number(t.id)},${!!inModal})">↩ برگشت برای اصلاح</button>
  </div>`;
}

function _todoReviewChipHtml(t) {
  if (_todoAwaitingReview(t)) return `<span class="tp-chip" style="color:var(--amber)">⏳ ${_todoStatusLabel(t)}</span>${_todoReviewButtonsHtml(t)}`;
  if (t.done && t.reviewed_at) return `<span class="tp-chip" style="color:var(--green)">✓ تأیید ${escapeHtml(t.reviewed_by_name || _todoReviewerName(t))}</span>`;
  return '';
}

function _todoReturnNoteHtml(t) {
  if (t.done || !t.return_reason) return '';
  return `<div class="tp-review-return">↩ <b>برگشت برای اصلاح</b>${t.returned_by_name ? ` · ${escapeHtml(t.returned_by_name)}` : ''}<div data-no-i18n>${escapeHtml(t.return_reason)}</div></div>`;
}

function _todoReviewLate(t) {
  const at = Date.parse(t?.done_at || '') || 0;
  return !!at && Date.now() - at > 86400000;
}

// همکار: کارهای سپرده‌شده به او. مدیر: تأییدهای نهایی و بررسی‌هایی که بیش از یک روز مانده‌اند.
function _todoReviewQueue() {
  const guest = _isTeamGuest();
  return (_db.todos || []).filter(t => _todoBelongsToActiveAccount(t) && _todoCanDecideReview(t) &&
    (guest || t.status === 'pending_approval' || _todoReviewLate(t)))
    .sort((a, b) => String(a.done_at || '').localeCompare(String(b.done_at || '')));
}

function _todoReviewBoxHtml() {
  void _todoFlushUploads();
  const items = _todoReviewQueue();
  if (!items.length) return '';
  const guest = _isTeamGuest();
  return `<section class="tp-review-box">
    <div class="tp-review-head"><b>${guest ? 'منتظر بررسی تو' : 'منتظر نظر شما'}</b><span>${fa(items.length)}</span></div>
    ${items.slice(0, 30).map(t => `<div class="tp-review-item">
      <button type="button" class="tp-review-title" onclick="_openTodoReadonly(${Number(t.id)})">${escapeHtml(t.title || 'بدون عنوان')}</button>
      <div class="tp-review-meta"><span>${escapeHtml(_todoAssigneeLabel(t) || t.completed_by_email || '')}</span>${_todoScheduledDate(t) ? ` · <span>${DateService.disp(_todoScheduledDate(t))}</span>` : ''}</div>
      ${!guest && t.status === 'pending_review' ? `<div class="tp-review-meta" style="color:var(--amber)">بیش از یک روز منتظر ${escapeHtml(_todoReviewerName(t))} مانده</div>` : ''}
      ${t.reviewed_at ? `<div class="tp-review-meta" style="color:var(--green)">✓ تأیید ${escapeHtml(t.reviewed_by_name || _todoReviewerName(t))}</div>` : ''}
      ${t.staff_report ? `<div class="tp-review-report" data-no-i18n>${escapeHtml(t.staff_report)}</div>` : ''}
      ${Array.isArray(t.completion_answers) && t.completion_answers.length ? `<div class="tp-review-meta">📋 ${fa(t.completion_answers.filter(a => a.checked).length)}/${fa(t.completion_answers.length)}</div>` : ''}
      ${_todoAttachmentsHtml(t)}
      ${_todoSignatureHtml(t)}
      ${_todoReviewButtonsHtml(t)}
    </div>`).join('')}
    ${items.length > 30 ? `<div class="tp-review-meta">و ${fa(items.length - 30)} کار دیگر</div>` : ''}
  </section>`;
}

function _todoReviewMyName() {
  const staff = _isTeamGuest() ? _todoSessionStaff() : null;
  return (staff && _todoStaffName(staff)) || _sbUser?.name || _teamEmail() || (_isTeamGuest() ? 'همکار' : 'مدیر');
}

// همکار دیگری زودتر نظر داده باشد، سرور کار را همان‌طور که هست برمی‌گرداند.
async function _todoReviewSync(t, operation) {
  _save(true, { scheduleServerSync: false });
  renderTodoList({ skipMaintenance: true });
  const res = await _syncTodoDelta(t, operation);
  const answer = res?.ok ? await res.clone().json().catch(() => null) : null;
  if (!answer?.review_conflict) return;
  const live = (_db.todos || []).find(x => String(x.id) === String(t.id));
  if (live && answer.todo) {
    Object.keys(live).forEach(key => { delete live[key]; });
    Object.assign(live, answer.todo);
  }
  _save(true, { scheduleServerSync: false });
  renderTodoList({ skipMaintenance: true });
  showToast('درباره این کار قبلاً تصمیم گرفته شده بود', 'info');
}

function _approveTodoCompletion(id, inModal = false) {
  const t = (_db?.todos || []).find(x => String(x.id) === String(id));
  if (!t || !_todoCanDecideReview(t)) return;
  if (inModal) closeModal();
  const from = t.status;
  const now = new Date().toISOString();
  if (_isTeamGuest()) {
    t.status = t.requires_approval ? 'pending_approval' : 'completed';
    t.reviewed_at = now;
    t.reviewed_by = _sbUser?.id || _teamEmail();
    t.reviewed_by_name = _todoReviewMyName();
  } else {
    t.status = 'completed';
    t.approved_at = now;
    t.approved_by = _sbUser?.id || 'owner';
  }
  t.updated_at = now;
  _todoAddHistory(t, _isTeamGuest() ? 'reviewed' : 'approved', from, t.status);
  showToast(t.status === 'pending_approval' ? 'تأیید شد و برای تأیید نهایی به مدیر رفت ✓' : 'انجام کار تأیید شد ✓', 'success');
  if (typeof _partnerAfterTodoDone === 'function') void _partnerAfterTodoDone(t);
  void _todoReviewSync(t, 'edit');
}

async function _returnTodoForFix(id, inModal = false) {
  const find = () => (_db?.todos || []).find(x => String(x.id) === String(id));
  if (!_todoCanDecideReview(find())) return;
  const answer = await tpPrompt('چه چیزی باید اصلاح شود؟ این متن برای انجام‌دهنده نمایش داده می‌شود.');
  if (answer === null) return;
  const reason = String(answer || '').trim().slice(0, 500);
  if (!reason) { showToast('برای برگشت کار، دلیل را بنویس', 'error'); return; }
  const t = find();
  if (!_todoCanDecideReview(t)) { showToast('درباره این کار قبلاً تصمیم گرفته شده بود', 'info'); return; }
  if (inModal) closeModal();
  const from = t.status;
  // از زمان تیک جلوتر باشد، وگرنه دستگاه‌های دیگر تیک را تازه‌تر می‌بینند.
  const now = new Date(Math.max(Date.now(), (Date.parse(t.done_at || '') || 0) + 1)).toISOString();
  _todoClearReviewResult(t);
  Object.assign(t, {
    done: false, done_at: null, completedAt: null, completed_at: null, completed_by: '', completed_by_email: '',
    status: 'pending', archived: false, _snapshot: false,
    returned_at: now, returned_by_name: _todoReviewMyName(), return_reason: reason, return_count: (Number(t.return_count) || 0) + 1,
    updated_at: now,
  });
  _todoAddHistory(t, 'returned', from, reason);
  _todoAddHistory(t, 'unchecked', true, false);
  t.history[t.history.length - 1].created_at = now;
  if (typeof _partnerAfterTodoReopen === 'function') void _partnerAfterTodoReopen(t);
  showToast('کار برای اصلاح برگشت ✓', 'success');
  void _todoReviewSync(t, _isTeamGuest() ? 'edit' : 'reopen');
}
function _closeCompletionChecklistEditor() {
  const ov = document.getElementById('tp-cc-editor-overlay');
  if (ov) ov.remove();
  if (window._tpCcEditorEscHandler) {
    document.removeEventListener('keydown', window._tpCcEditorEscHandler, true);
    window._tpCcEditorEscHandler = null;
  }
}
function _openCompletionChecklistEditor() {
  _closeCompletionChecklistEditor();
  const items = _todoCompletionChecklistDefaults();
  const rowHtml = (x) => `<div class="tp-cc-row" style="display:flex;gap:6px;align-items:center;margin-bottom:6px">
    <input class="form-input tp-cc-text" value="${escapeHtml(x.text || '')}" placeholder="متن سوال یا مورد چک‌لیست…" style="flex:1;min-width:0">
    <label style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text2);white-space:nowrap;cursor:pointer"><input type="checkbox" class="tp-cc-req" ${x.required ? 'checked' : ''}> الزامی</label>
    <button type="button" class="btn btn-ghost btn-sm" style="color:var(--red);padding:4px 8px" onclick="this.closest('.tp-cc-row').remove()" title="حذف">✕</button>
  </div>`;
  const overlay = document.createElement('div');
  overlay.id = 'tp-cc-editor-overlay';
  overlay.className = 'modal-overlay';
  overlay.style.zIndex = '10040';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'تنظیم سوالات پایان کار همکاران');
  overlay.innerHTML = `<div class="modal" style="max-width:540px">
    <div class="modal-header">
      <div class="modal-title">⚙️ تنظیم سوالات پایان کار همکاران</div>
      <button type="button" class="modal-close" aria-label="بستن" onclick="_closeCompletionChecklistEditor()">✕</button>
    </div>
    <div class="modal-body">
      <div style="font-size:12px;color:var(--text2);margin-bottom:10px;line-height:1.7">این سوالات هنگام تیک زدن کار توسط همکار نمایش داده می‌شود. موارد «الزامی» باید حتماً تیک بخورند.</div>
      <div id="tp-cc-editor-list">${items.map(rowHtml).join('')}</div>
      <button type="button" class="btn btn-ghost btn-sm" style="margin-top:4px" onclick="_addCompletionChecklistRow()">+ افزودن سوال جدید</button>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-primary" onclick="_saveCompletionChecklistEditor()">ذخیره سوالات</button>
      <button type="button" class="btn btn-ghost" onclick="_closeCompletionChecklistEditor()">بستن</button>
    </div>
  </div>`;
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) _closeCompletionChecklistEditor();
  });
  document.body.appendChild(overlay);
  window._tpCcEditorEscHandler = (e) => {
    if (e.key === 'Escape' && document.getElementById('tp-cc-editor-overlay')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      _closeCompletionChecklistEditor();
    }
  };
  document.addEventListener('keydown', window._tpCcEditorEscHandler, true);
}
function _addCompletionChecklistRow() {
  const list = document.getElementById('tp-cc-editor-list');
  if (!list) return;
  list.insertAdjacentHTML('beforeend', `<div class="tp-cc-row" style="display:flex;gap:6px;align-items:center;margin-bottom:6px">
    <input class="form-input tp-cc-text" value="" placeholder="متن سوال یا مورد چک‌لیست…" style="flex:1;min-width:0">
    <label style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text2);white-space:nowrap;cursor:pointer"><input type="checkbox" class="tp-cc-req"> الزامی</label>
    <button type="button" class="btn btn-ghost btn-sm" style="color:var(--red);padding:4px 8px" onclick="this.closest('.tp-cc-row').remove()" title="حذف">✕</button>
  </div>`);
  const rows = list.querySelectorAll('.tp-cc-text');
  rows[rows.length - 1]?.focus();
}
function _saveCompletionChecklistEditor() {
  const rows = [...document.querySelectorAll('#tp-cc-editor-list .tp-cc-row')].map((row, idx) => ({
    id: 'c' + (idx + 1),
    text: String(row.querySelector('.tp-cc-text')?.value || '').trim(),
    required: !!row.querySelector('.tp-cc-req')?.checked,
  })).filter(x => x.text);
  _db.todo_completion_checklist = rows;
  _save(true, { urgent: true });
  _closeCompletionChecklistEditor();
  showToast('سوالات پایان کار ذخیره شد ✓', 'success');
}

function _openTodoCompletionReport(id) {
  const t = _db.todos.find(x => x.id == id);
  if (!t) return;
  const checklist = Array.isArray(t.completion_checklist) ? t.completion_checklist : [];
  const prevById = new Map((Array.isArray(t.completion_answers) ? t.completion_answers : []).map(a => [String(a.id), !!a.checked]));
  const checklistHtml = checklist.length ? `<div style="margin-bottom:12px;padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--bg2)">
    <div style="font-size:12px;font-weight:700;color:var(--text);margin-bottom:8px">📋 چک‌لیست پایان کار</div>
    <div style="display:grid;gap:8px" id="todo-completion-checklist">${checklist.map(item => `
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text);cursor:pointer">
        <input type="checkbox" class="todo-cc-cb" data-cc-id="${escapeHtml(String(item.id))}" data-cc-req="${item.required ? '1' : '0'}" ${prevById.get(String(item.id)) ? 'checked' : ''} style="width:17px;height:17px;accent-color:var(--green)">
        <span>${escapeHtml(item.text || '')}${item.required ? ' <b style="color:var(--red)">*</b>' : ''}</span>
      </label>`).join('')}
    </div>
  </div>` : '';
  const assignee = _todoAssigneeLabel(t) || (Array.isArray(t.invited_names) && t.invited_names.length ? t.invited_names.join('، ') : '');
  const linkedCustomer = t.student_id != null && typeof _todoCustomerById === 'function' ? _todoCustomerById(t.student_id) : null;
  const alreadySettled = !!(t.completion_settlement?.payment_id != null && (_db?.payments || []).some(p => String(p.id) === String(t.completion_settlement.payment_id)));
  let settlementHtml = '';
  if (linkedCustomer && !alreadySettled) {
    const cur = typeof _curLabel === 'function' ? _curLabel() : 'تومان';
    const canSeeBal = typeof _teamCanSeeFinanceAmounts !== 'function' || _teamCanSeeFinanceAmounts();
    const bal = canSeeBal && typeof _studentSummary === 'function' ? Number(_studentSummary(linkedCustomer).balance || 0) : 0;
    const prevAmt = Number(t.completion_settlement?.amount || 0);
    const prevMethod = t.completion_settlement?.method || 'کارت به کارت';
    const methods = ['کارت به کارت', 'کارت‌خوان', 'نقدی', 'انتقال بانکی'];
    const canFin = typeof _todoCanRecordFinance === 'function' && _todoCanRecordFinance();
    const accounts = canFin && Array.isArray(_db?.financial_accounts) ? _db.financial_accounts : [];
    const defaultAcc = t.completion_settlement?.account_id || (typeof _pickDefaultFinancialAccountId === 'function' ? _pickDefaultFinancialAccountId(prevMethod) : '');
    settlementHtml = `<div style="margin-top:10px;padding:10px;border-radius:10px;border:1px solid rgba(124,106,247,.28);background:rgba(124,106,247,.06)">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px">
        <span style="font-size:12px;font-weight:700;color:var(--text)">💰 دریافت مبلغ / تسویه در محل (اختیاری)</span>
        ${bal > 0 ? `<span style="font-size:11px;color:var(--amber)">مانده فعلی: ${fa(bal.toLocaleString('en-US'))} ${cur}</span>` : ''}
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <input class="form-input" id="todo-completion-paid-amount" type="text" inputmode="numeric" placeholder="مبلغ دریافتی (${cur})" value="${prevAmt > 0 ? prevAmt : ''}" style="flex:1.2;min-width:120px;direction:ltr;text-align:right">
        <select class="form-select" id="todo-completion-paid-method" style="flex:1;min-width:110px">${methods.map(m => `<option value="${escapeHtml(m)}" ${m === prevMethod ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}</select>
        ${accounts.length && typeof financialAccountOptionsHtml === 'function' ? `<select class="form-select" id="todo-completion-paid-account" style="flex:1;min-width:120px">${financialAccountOptionsHtml(defaultAcc || null)}</select>` : ''}
      </div>
      ${!canFin ? '<div style="font-size:11px;color:var(--text3);margin-top:5px">پس از ثبت، برای تأیید و درج در مدیریت مالی به مدیر نمایش داده می‌شود.</div>' : ''}
    </div>`;
  }
  openModal('ثبت نتیجه کار', `
    <div style="font-size:13px;font-weight:700;color:var(--text);margin-bottom:4px">${escapeHtml(t.title || '')}</div>
    ${assignee ? `<div style="font-size:11.5px;color:var(--text3);margin-bottom:10px">👤 همکار: ${escapeHtml(assignee)}</div>` : '<div style="margin-bottom:8px"></div>'}
    ${checklistHtml}
    <label class="form-label">گزارش و توضیحات انجام کار ${t.requires_report === 'required' ? '*' : ''}</label>
    <textarea class="form-input" id="todo-completion-report" rows="3" placeholder="نتیجه انجام کار، وضعیت مشتری یا نکات مهم را بنویس...">${escapeHtml(t.staff_report || '')}</textarea>
    ${settlementHtml}
    <label class="form-label" style="margin-top:10px">تصویر یا فایل پیوست ${t.requires_attachment === 'required' ? '*' : '(اختیاری)'}</label>
    <input class="form-input" id="todo-completion-file" type="file" multiple accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt,audio/*">
    <div style="font-size:11px;color:var(--text3);margin-top:4px">تا ۵ فایل. عکس خودکار سبک می‌شود.</div>
    ${_todoAttachments(t).length ? `<div style="font-size:11px;color:var(--text2);margin-top:8px">فایل‌های قبلی همین کار:</div>${_todoAttachmentsHtml(t)}` : ''}
    ${_todoSignatureFieldHtml(t)}
  `, [
    {label:'ثبت و تکمیل', cls:'btn-primary', action:`_submitTodoCompletionReport(${id})`},
    {label:'انصراف', cls:'btn-ghost', action:'closeModal()'},
  ]);
}


// ── امضای مشتری ──────────────────────────────────────────────────────────────
// تصویر کوچک امضا (۴۸۰×۱۸۰) روی خود کار می‌ماند تا بدون اینترنت هم ثبت شود. سرور همین قاعده‌ها را دوباره بررسی می‌کند.
const _TODO_SIGN_URL = /^data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const _TODO_SIGN_MAX = 100 * 1024;
const _TODO_SIGN_W = 480;
const _TODO_SIGN_H = 180;

function _todoCustomerSignature(t) {
  const s = t?.customer_signature;
  const url = s && typeof s === 'object' ? s.data_url : '';
  return typeof url === 'string' && url.length <= _TODO_SIGN_MAX && _TODO_SIGN_URL.test(url) ? s : null;
}

function _todoSignatureWhen(s) {
  const d = new Date(s?.signed_at || '');
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(typeof _tpIsEn === 'function' && _tpIsEn() ? 'en-GB' : 'fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' });
}

function _todoSignatureChipHtml(t) {
  if (_todoCustomerSignature(t)) return '<span class="tp-chip" style="color:var(--green)">✍️ امضا شد</span>';
  if (!t.done && t.requires_signature === 'required') return '<span class="tp-chip" style="color:var(--amber)">✍️ نیاز به امضا</span>';
  return '';
}

function _todoSignatureHtml(t) {
  const s = _todoCustomerSignature(t);
  if (!s) return '';
  const name = String(s.signer_name || '').trim();
  const when = _todoSignatureWhen(s);
  return `<div class="tp-sign-view">
    <button type="button" class="tp-sign-img" onclick="event.stopPropagation();_openTodoSignature(this)" aria-label="بزرگ‌نمایی امضای مشتری" title="بزرگ‌نمایی"><img src="${s.data_url}" alt="امضای مشتری"></button>
    <div class="tp-sign-meta"><b>✍️ امضای مشتری</b>${name ? `<span data-no-i18n>${escapeHtml(name)}</span>` : ''}${when ? `<span data-no-i18n>${escapeHtml(when)}</span>` : ''}</div>
  </div>`;
}

// روی پنجره فعلی باز می‌شود تا فرم نیمه‌کاره زیر آن بسته نشود.
function _openTodoSignature(button) {
  const src = button?.querySelector('img')?.getAttribute('src') || '';
  if (!_TODO_SIGN_URL.test(src)) return;
  const box = document.createElement('dialog');
  box.className = 'tp-sign-zoom';
  box.setAttribute('aria-label', 'امضای مشتری');
  const img = document.createElement('img');
  img.src = src;
  img.alt = 'امضای مشتری';
  const meta = button.parentElement?.querySelector('.tp-sign-meta')?.cloneNode(true);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn btn-ghost btn-sm';
  close.textContent = 'بستن';
  box.append(img, ...(meta ? [meta] : []), close);
  box.addEventListener('click', event => { event.stopPropagation(); if (event.target !== img) box.close(); });
  box.addEventListener('keydown', event => event.stopPropagation());
  box.addEventListener('close', () => box.remove());
  document.body.appendChild(box);
  box.showModal();
}

// همان قاعده سرور: امضای ثبت‌شده را پرسنل عادی فقط بعد از برگشت کار برای اصلاح می‌تواند عوض کند.
function _todoSignatureLocked(t) {
  if (!_todoCustomerSignature(t) || !_isTeamGuest()) return false;
  if (_teamPerm('todo_edit_manager') || _teamPerm('todo_manage_staff')) return false;
  return !(t.returned_at && !t.done);
}

function _todoSignatureFieldHtml(t) {
  const saved = _todoCustomerSignature(t);
  const need = t.requires_signature === 'required';
  const open = !saved && (need || t.requires_signature === 'optional');
  const customer = t.student_id != null && typeof _todoCustomerById === 'function' ? _todoCustomerById(t.student_id) : null;
  const signer = (saved && saved.signer_name) || (customer ? `${customer.name || ''} ${customer.lname || ''}`.trim() : '');
  return `<div class="tp-sign-field">
    ${saved ? _todoSignatureHtml(t) : ''}
    ${saved && _todoSignatureLocked(t) ? '' : `
    ${open ? '' : `<button type="button" class="btn btn-ghost btn-sm" onclick="_openTodoSignaturePad(this)">${saved ? '✍️ امضای دوباره' : '✍️ گرفتن امضای مشتری'}</button>`}
    <div id="todo-sign-pad" ${open ? '' : 'hidden'}>
      <div class="tp-sign-head"><b>✍️ امضای مشتری ${need ? '*' : '(اختیاری)'}</b><button type="button" class="btn btn-ghost btn-sm" onclick="_clearTodoSignature()">پاک کردن</button></div>
      <div class="tp-sign-text">انجام و تحویل کار مورد تأیید است</div>
      <canvas id="todo-sign-canvas" class="tp-sign-canvas" width="${_TODO_SIGN_W}" height="${_TODO_SIGN_H}" style="touch-action: none" role="img" aria-label="جای امضای مشتری"
        onpointerdown="_todoSignDown(event,this)" onpointermove="_todoSignMove(event,this)" onpointerup="_todoSignUp(event,this)" onpointercancel="_todoSignUp(event,this)"></canvas>
      <label class="form-label" for="todo-sign-name" style="margin-top:8px">نام امضاکننده</label>
      <input class="form-input" id="todo-sign-name" maxlength="120" autocomplete="off" value="${escapeHtml(signer)}">
    </div>`}
  </div>`;
}

function _openTodoSignaturePad(button) {
  const pad = document.getElementById('todo-sign-pad');
  if (!pad) return;
  pad.hidden = false;
  button?.remove();
  pad.scrollIntoView({ block: 'nearest' });
}

function _todoSignReset(canvas) {
  const g = canvas.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.strokeStyle = g.fillStyle = '#111827';
  g.lineWidth = 3;
  g.lineCap = g.lineJoin = 'round';
  canvas._sign = { g, strokes: 0, pointer: null, last: null, moved: 0 };
  return canvas._sign;
}

function _clearTodoSignature() {
  const canvas = document.getElementById('todo-sign-canvas');
  if (canvas) _todoSignReset(canvas);
}

function _todoSignPoint(event, canvas) {
  const box = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - box.left) * canvas.width / (box.width || canvas.width),
    y: (event.clientY - box.top) * canvas.height / (box.height || canvas.height),
  };
}

function _todoSignDown(event, canvas) {
  if (event.button) return;
  const s = canvas._sign || _todoSignReset(canvas);
  if (s.pointer != null) return; // کف دست یا انگشت دوم
  event.preventDefault();
  document.activeElement?.blur?.();
  try { canvas.setPointerCapture(event.pointerId); } catch (e) {}
  s.pointer = event.pointerId;
  s.moved = 0;
  s.last = _todoSignPoint(event, canvas);
  s.g.beginPath();
  s.g.arc(s.last.x, s.last.y, 1.5, 0, Math.PI * 2);
  s.g.fill();
}

function _todoSignMove(event, canvas) {
  const s = canvas._sign;
  if (!s || s.pointer !== event.pointerId) return;
  event.preventDefault();
  const list = event.getCoalescedEvents?.() || [];
  (list.length ? list : [event]).forEach(item => {
    const p = _todoSignPoint(item, canvas);
    s.g.beginPath();
    s.g.moveTo(s.last.x, s.last.y);
    s.g.lineTo(p.x, p.y);
    s.g.stroke();
    const before = s.moved;
    s.moved += Math.hypot(p.x - s.last.x, p.y - s.last.y);
    // یک لمس اتفاقی امضا نیست؛ خط باید کشیده شده باشد.
    if (before < 8 && s.moved >= 8) s.strokes += 1;
    s.last = p;
  });
}

function _todoSignUp(event, canvas) {
  const s = canvas._sign;
  if (s && s.pointer === event.pointerId) s.pointer = null;
}

// null یعنی خط تازه‌ای کشیده نشده؛ false یعنی مرورگر تصویر درستی نداد.
function _readTodoSignature() {
  const canvas = document.getElementById('todo-sign-canvas');
  const strokes = canvas?._sign?.strokes || 0;
  if (!strokes) return null;
  const signature = {
    data_url: canvas.toDataURL('image/png'),
    signer_name: String(document.getElementById('todo-sign-name')?.value || '').trim().slice(0, 120),
    signed_at: new Date().toISOString(),
    stroke_count: strokes,
  };
  return _todoCustomerSignature({ customer_signature: signature }) ? signature : false;
}


// ── عکس و فایل پایان کار ──────────────────────────────────────────────────────
// فایل روی سرور می‌ماند و خود کار فقط شناسه، نام و یک تصویر خیلی کوچک را نگه می‌دارد.
const _TODO_ATT_ID = /^todo-att-[a-z0-9]{20,40}$/;
const _TODO_ATT_THUMB = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,8000}$/;
const _TODO_ATT_QUEUE_KEY = 'tp_todo_upload_queue';

function _todoAttachments(t) {
  return (Array.isArray(t?.report_attachments) ? t.report_attachments : []).filter(a => a && _TODO_ATT_ID.test(String(a.id || '')));
}

function _todoAttachmentsHtml(t) {
  const files = _todoAttachments(t);
  if (!files.length) {
    // کارهای قدیمی فقط نام فایل را دارند.
    const name = String(t?.report_attachment_name || '').trim();
    return name ? `<div class="todo-staff-report-file">📎 پیوست: ${escapeHtml(name)} <span style="color:var(--text3)">(خود فایل ذخیره نشده)</span></div>` : '';
  }
  return `<div class="tp-todo-files">${files.map((a, i) => {
    const image = _TODO_ATT_THUMB.test(String(a.thumb || ''));
    return `<button type="button" class="tp-todo-file" onclick="event.stopPropagation();_openTodoAttachment('${a.id}')" aria-label="${escapeHtml(a.name || 'فایل')}" title="${escapeHtml(a.name || 'فایل')}">${image
      ? `<img src="${a.thumb}" alt="">` : `<span class="tp-todo-file-name" data-no-i18n>📄 ${escapeHtml(a.name || 'فایل ' + (i + 1))}</span>`}</button>`;
  }).join('')}</div>`;
}

async function _openTodoAttachment(fileId) {
  const id = String(fileId);
  if (!_TODO_ATT_ID.test(id)) return;
  const file = (_db.todos || []).flatMap(_todoAttachments).find(a => a.id === id) || { name: 'file', type: '' };
  const data = await _attachmentDataURL(id);
  if (!data) { showToast('این فایل هنوز از گوشی انجام‌دهنده نرسیده یا اینترنت قطع است', 'error'); return; }
  await _openAttachment(id, file.name || 'file', file.type || '');
}

function _todoAttachmentNewId() {
  return 'todo-att-' + [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
}

function _todoShrinkImage(file) {
  return new Promise(resolve => {
    if (!/^image\/(jpeg|png|webp|heic|heif|avif|bmp)$/i.test(file.type || '')) { resolve({ blob: file, thumb: '' }); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    const finish = value => { URL.revokeObjectURL(url); resolve(value); };
    img.onerror = () => finish({ blob: file, thumb: '' });
    img.onload = () => {
      try {
        const draw = max => {
          const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          const g = canvas.getContext('2d');
          g.fillStyle = '#fff';
          g.fillRect(0, 0, canvas.width, canvas.height);
          g.drawImage(img, 0, 0, canvas.width, canvas.height);
          return canvas;
        };
        const thumb = draw(96).toDataURL('image/jpeg', 0.6);
        draw(1600).toBlob(blob => finish({
          blob: blob && (blob.size < file.size || !/jpeg|png|webp/i.test(file.type)) ? blob : file,
          thumb: _TODO_ATT_THUMB.test(thumb) ? thumb : '',
        }), 'image/jpeg', 0.82);
      } catch (e) { finish({ blob: file, thumb: '' }); }
    };
    img.src = url;
  });
}

// 'ok' رسید، 'refused' سرور نپذیرفت (حجم یا فضای پر)، 'later' اینترنت نبود و باید دوباره فرستاده شود.
async function _todoUploadFile(id, blob, name, owner, workspace) {
  if (!_sbSession?.token || !owner) return 'later';
  const form = new FormData();
  form.append('id', id);
  form.append('owner_account_id', owner);
  form.append('workspace_id', workspace);
  form.append('file', blob, name || 'file');
  try {
    const res = await Promise.race([
      _apiFetch('/api/files', { method: 'POST', body: form }),
      new Promise(resolve => setTimeout(resolve, 30000, null)),
    ]);
    if (!res) return 'later';
    if (res.ok) return 'ok';
    if (res.status === 413) {
      const body = await res.json().catch(() => ({}));
      showToast(body.error === 'storage_quota' ? 'فضای ذخیره فایل این حساب پر است' : 'حداکثر حجم هر فایل ۱۰ مگابایت است', 'error');
      return 'refused';
    }
    return [400, 403, 409].includes(res.status) ? 'refused' : 'later';
  } catch (e) { return 'later'; }
}

function _todoUploadQueue() {
  try {
    const list = JSON.parse(localStorage.getItem(_TODO_ATT_QUEUE_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) { return []; }
}

function _todoUploadScope() {
  return { user: String(_sbUser?.id || ''), owner: String(_teamAccessSession()?.ownerUserId || _sbUser?.id || ''), workspace: _currentAccountId() };
}

// فایل‌هایی که بدون اینترنت ثبت شده‌اند، بعد از وصل شدن با همان شناسه فرستاده می‌شوند.
async function _todoFlushUploads() {
  if (window._todoUploadsBusy || !navigator.onLine || !_sbSession?.token) return;
  const user = String(_sbUser?.id || '');
  const mine = _todoUploadQueue().filter(item => item.user === user);
  if (!mine.length || Date.now() < (window._todoUploadsNext || 0)) return;
  window._todoUploadsBusy = true;
  let sent = 0;
  try {
    for (const item of mine) {
      const data = await _IDB.get(item.id).catch(() => null);
      const result = data
        ? await _todoUploadFile(item.id, _dataUrlToBlob(data), item.name, item.owner, item.workspace) : 'refused';
      if (result === 'later') { window._todoUploadsNext = Date.now() + 60000; break; }
      if (result === 'ok') sent++;
      localStorage.setItem(_TODO_ATT_QUEUE_KEY, JSON.stringify(_todoUploadQueue().filter(row => row.id !== item.id)));
    }
  } catch (e) { window._todoUploadsNext = Date.now() + 60000; } finally { window._todoUploadsBusy = false; }
  if (sent) showToast('فایل‌های پایان کار فرستاده شد ✓', 'success');
}
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('online', () => { window._todoUploadsNext = 0; setTimeout(_todoFlushUploads, 1500); });
}

// null یعنی فایلی پذیرفته نشد و کار نباید تیک بخورد.
async function _todoPrepareFiles(files) {
  const scope = _todoUploadScope();
  const out = [];
  for (const file of files) {
    const { blob, thumb } = await _todoShrinkImage(file);
    if (blob.size > TP_MAX_ATTACHMENT_BYTES) { showToast('حداکثر حجم هر فایل ۱۰ مگابایت است', 'error'); return null; }
    const id = _todoAttachmentNewId();
    const type = blob.type || file.type || '';
    const name = String(file.name || 'file').slice(0, 120);
    const result = await _todoUploadFile(id, blob, name, scope.owner, scope.workspace);
    if (result === 'refused') return null;
    if (result === 'later') {
      try {
        await _IDB.save(id, await _readFileAsDataURL(blob));
        localStorage.setItem(_TODO_ATT_QUEUE_KEY, JSON.stringify([..._todoUploadQueue(), { id, name, ...scope }]));
      } catch (e) { showToast('فایل روی این دستگاه ذخیره نشد؛ دوباره امتحان کن', 'error'); return null; }
    }
    out.push({ id, name, type, size: blob.size, at: new Date().toISOString(), ...(thumb ? { thumb } : {}), _later: result === 'later' });
  }
  return out;
}

async function _submitTodoFiles(id, input) {
  if (window._todoFilesBusy) return;
  const files = [...input.files];
  if (files.length > 5) { showToast('هر بار حداکثر ۵ فایل را انتخاب کن', 'error'); return; }
  window._todoFilesBusy = true;
  const button = [...document.querySelectorAll('.modal-actions .btn-primary')].find(el => /_submitTodoCompletionReport/.test(el.getAttribute('onclick') || ''));
  const label = button?.textContent;
  if (button) { button.disabled = true; button.textContent = 'در حال فرستادن فایل…'; }
  let ready = null;
  try { ready = await _todoPrepareFiles(files); } catch (e) { showToast('فرستادن فایل انجام نشد؛ دوباره امتحان کن', 'error'); }
  finally {
    window._todoFilesBusy = false;
    if (button) { button.disabled = false; button.textContent = label; }
  }
  // فرم وسط کار بسته شده: چیزی ثبت نمی‌شود.
  if (!ready || !input.isConnected) return;
  if (ready.some(a => a._later)) showToast('اینترنت نیست؛ فایل بعد از وصل شدن فرستاده می‌شود', 'info');
  _submitTodoCompletionReport(id, ready.map(({ _later, ...a }) => a));
}


function _submitTodoCompletionReport(id, uploaded = null) {
  const t = _db.todos.find(x => x.id == id);
  if (!t) return;
  const checklist = Array.isArray(t.completion_checklist) ? t.completion_checklist : [];
  if (checklist.length) {
    const cbs = [...document.querySelectorAll('#todo-completion-checklist .todo-cc-cb')];
    const answers = checklist.map(item => {
      const el = cbs.find(c => c.getAttribute('data-cc-id') === String(item.id));
      return { id: String(item.id), text: item.text, required: !!item.required, checked: !!el?.checked };
    });
    const missingReq = answers.find(a => a.required && !a.checked);
    if (missingReq) { showToast(`لطفاً مورد الزامی «${missingReq.text}» را تیک بزنید`, 'error'); return; }
    t.completion_answers = answers;
    t.completion_answered_at = new Date().toISOString();
    t.completion_answered_by = _sbUser?.name || _teamEmail() || 'local';
  }
  const report = document.getElementById('todo-completion-report')?.value.trim() || '';
  const fileInput = document.getElementById('todo-completion-file');
  if (t.requires_report === 'required' && !report) { showToast('ثبت گزارش برای این کار الزامی است', 'error'); return; }
  const kept = _todoAttachments(t);
  if (t.requires_attachment === 'required' && !uploaded && !fileInput?.files?.length && !kept.length) { showToast('افزودن فایل یا تصویر برای این کار الزامی است', 'error'); return; }
  const signature = _readTodoSignature();
  if (signature === false) { showToast('امضا روی این مرورگر ذخیره نشد؛ دوباره امضا بگیر یا با مرورگر دیگری امتحان کن', 'error'); return; }
  if (t.requires_signature === 'required' && !signature && !_todoCustomerSignature(t)) { showToast('دریافت امضای مشتری برای پایان این کار الزامی است', 'error'); return; }
  if (!uploaded && fileInput?.files?.length) { void _submitTodoFiles(id, fileInput); return; }
  if (signature) t.customer_signature = signature;
  if (uploaded?.length) {
    t.report_attachments = [...kept, ...uploaded].slice(-10);
    t.report_attachment_name = uploaded[0].name;
    t.report_attachment_at = new Date().toISOString();
  }
  const paidRaw = document.getElementById('todo-completion-paid-amount')?.value || '';
  const paidAmount = typeof _todoFormMoneyNum === 'function' ? _todoFormMoneyNum(paidRaw) : (parseInt(String(paidRaw).replace(/[^\d]/g, ''), 10) || 0);
  if (paidAmount > 0 && t.student_id != null) {
    const method = document.getElementById('todo-completion-paid-method')?.value || 'کارت به کارت';
    const account_id = document.getElementById('todo-completion-paid-account')?.value || '';
    t.completion_settlement = {
      amount: paidAmount,
      method,
      account_id: account_id || null,
      status: 'pending',
      recorded_at: new Date().toISOString(),
      recorded_by: _sbUser?.name || _teamEmail() || 'local',
      payment_id: null,
    };
    const recordedNow = _recordTodoSettlementPayment(t);
    if (recordedNow) showToast('تسویه در مدیریت مالی ثبت شد ✓', 'success');
    else showToast('مبلغ تسویه ثبت شد و در انتظار تأیید مالی مدیر است', 'success');
  }
  closeModal();
  _completeTodoWithReport(t, report);
}


function _todoAddHistory(t, action, oldValue, newValue) {
  _db.todo_history = _db.todo_history || [];
  const row = { task_id:t.id, user_id:_sbUser?.id || _teamEmail() || 'local', action, old_value:oldValue, new_value:newValue, created_at:new Date().toISOString() };
  _db.todo_history.push(row);
  t.history = Array.isArray(t.history) ? t.history : [];
  t.history.push(row);
  if (action === 'completed' && typeof _todoTouchLinkedCustomer === 'function') _todoTouchLinkedCustomer(t);
}


function _completeTodoWithReport(t, report) {
  const scheduledDate = _todoScheduledDate(t);
  const scheduledKey = scheduledDate ? _jalaliKey(scheduledDate) : 0;
  const todayKey = _jalaliToday();
  const oldDone = !!t.done;
  const intendedOp = oldDone ? 'reopen' : 'complete';
  let extraTodos = [];
  if (!oldDone) {
    const carried = _carryDeferredSubtasks(t);
    if (_todoParentTickShouldHold(t, carried)) {
      if (report) {
        t.staff_report = report;
        t.report_updated_at = new Date().toISOString();
      }
      renderTodoList();
      try {
        _save(true, { scheduleServerSync: false, quiet: true });
        void _syncTodoDelta(t, 'edit');
      } catch (e) {
        console.error('[TeamPulse] todo subtask carry persist failed:', e);
      }
      showToast(_todoParentTickHoldToast(carried), 'success');
      return;
    }
  }
  t.done = !t.done;
  t.done_at = t.done ? new Date().toISOString() : null;
  t.completedAt = t.done_at;
  t.completed_at = t.done_at;
  t.completed_by = t.done ? (_sbUser?.id || _teamEmail() || 'local') : '';
  t.completed_by_email = t.done ? _teamEmail() : '';
  if (report) {
    t.staff_report = report;
    t.report_updated_at = new Date().toISOString();
  }
  t.status = t.done
    ? _todoTickStatus(t, scheduledKey && scheduledKey < todayKey)
    : 'pending';
  _todoClearReviewResult(t);
  if (oldDone && !t.done) {
    t.archived = false;
    t._snapshot = false;
    if (t._occurrence) t.repeat = 'none';
    t.completedAt = null;
    t.completed_at = null;
    t.skipped_at = null;
    if (typeof _dropStaleTodoTickPersists === 'function') _dropStaleTodoTickPersists([t.id]);
  }
  t.updated_at = new Date().toISOString();
  _todoAddHistory(t, t.done ? 'completed' : 'unchecked', oldDone, t.done);
  if (t.habit_id != null && t.habit_id !== '') _todo135SyncLinkedHabit(t.habit_id, t.done);
  if (t.goal_id && typeof _syncGoalProgressFromLinkedWork === 'function') {
    _syncGoalProgressFromLinkedWork(t.goal_id);
  }

  if (t.done) {
    if (t.repeat && t.repeat !== 'none') {
      const completedAt = t.done_at || new Date().toISOString();
      extraTodos.push(_createTodoOccurrenceRecord(t, t.status, completedAt));
      _advanceRecurringTodoOccurrence(t, scheduledDate);
      if (scheduledKey && scheduledKey < todayKey) {
        showToast(`نوبت ${DateService.disp(scheduledDate)} تکمیل شد.`, 'success');
      }
    }
    // کارهای غیر تکراری: در renderTodoList روز بعد archive میشن
  }
  if (typeof _partnerAfterTodoDone === 'function') void (intendedOp === 'complete' ? _partnerAfterTodoDone(extraTodos[0] || t) : _partnerAfterTodoReopen(t));
  // ابتدا نتیجه کلیک را فوراً نشان بده. ذخیره localStorage نباید پشت setTimeout
  // بماند؛ در اندروید با رفتن برنامه به پس‌زمینه آن تایمر اجرا نمی‌شود و تیک برمی‌گردد.
  const stillOpenToday = !t.done && _todoRemainsOpenToday(t);
  if (intendedOp === 'complete' && !stillOpenToday && _paintTodoCheckedFast(t.id)) {
    _queueTodoTickPersist(t, intendedOp, extraTodos);
    return;
  }
  renderTodoList(intendedOp === 'reopen' ? { skipMaintenance: true } : {});
  try {
    _save(true, { scheduleServerSync: false, quiet: true });
    void _syncTodoDelta(t, intendedOp, extraTodos);
  } catch(e) {
    console.error('[TeamPulse] todo persist failed:', e);
  }
}


async function _resolveOverdueTodo(id, action) {
  _todosInit();
  const t = _db.todos.find(x => x.id == id);
  if (!t) return;
  const scheduledDate = _todoScheduledDate(t);
  const today = _todayJalaliStr();
  const scheduledKey = scheduledDate ? _jalaliKey(scheduledDate) : 0;
  const todayKey = _jalaliKey(today);
  if (!scheduledDate || scheduledKey >= todayKey) return;

  if (action === 'done') {
    if (!_todoCanComplete(t)) { showToast('برای تیک‌زدن این کار دسترسی نداری', 'error'); return; }
    const carried = _carryDeferredSubtasks(t);
    if (_todoParentTickShouldHold(t, carried)) {
      renderTodoList();
      try {
        _save(true, { scheduleServerSync: false, quiet: true });
        void _syncTodoDelta(t, 'edit');
      } catch (e) {
        console.error('[TeamPulse] todo subtask carry persist failed:', e);
      }
      showToast(_todoParentTickHoldToast(carried), 'success');
      return;
    }
    if (_isTodoRecurring(t)) {
      const completedAt = new Date().toISOString();
      const snapshot = _createTodoOccurrenceRecord(t, _todoTickStatus(t, true), completedAt);
      _advanceRecurringTodoOccurrence(t, scheduledDate);
      _todoAddHistory(t, 'completed', false, true);
      t.updated_at = completedAt;
      showToast(`نوبت ${DateService.disp(scheduledDate)} تکمیل شد.`, 'success');
      if (typeof _partnerAfterTodoDone === 'function') void _partnerAfterTodoDone(snapshot);
      if (!_todoRemainsOpenToday(t) && _paintTodoCheckedFast(t.id)) {
        _queueTodoTickPersist(t, 'complete', [snapshot]);
        return;
      }
      renderTodoList();
      _queueTodoTickPersist(t, 'complete', [snapshot]);
      return;
    }
    t.done = true;
    t.done_at = new Date().toISOString();
    t.completedAt = t.done_at;
    t.completed_at = t.done_at;
    t.status = _todoTickStatus(t, true);
    _todoClearReviewResult(t);
    t.updated_at = t.done_at;
    _todoAddHistory(t, 'completed', false, true);
    if (typeof _partnerAfterTodoDone === 'function') void _partnerAfterTodoDone(t);
    if (!_paintTodoCheckedFast(t.id)) renderTodoList();
    _queueTodoTickPersist(t, 'complete');
    return;
  }

  if (action === 'skip') {
    if (_isTodoRecurring(t)) {
      _createTodoOccurrenceRecord(t, 'skipped', new Date().toISOString());
      _advanceRecurringTodoOccurrence(t, scheduledDate);
    } else {
      t.status = 'skipped';
      t.skipped_at = new Date().toISOString();
      t.archived = true;
      t.done = false;
      t.done_at = null;
      t.updated_at = t.skipped_at;
    }
    _save();
    showToast(`نوبت ${DateService.disp(scheduledDate)} رد شد؛ برنامه امروز بدون تغییر ادامه دارد.`, 'warning');
    renderTodoList();
    return;
  }

  if (action === 'delete_occurrence') {
    if (!await tpConfirm('فقط همین نوبت حذف شود؟ قالب تکرار و نوبت امروز دست‌نخورده می‌ماند.')) return;
    _deleteTodoOccurrenceOnly(t, scheduledDate);
    _save();
    showToast('نوبت حذف شد؛ زنجیره تکرار حفظ شد.', 'success');
    renderTodoList();
    return;
  }

  if (action === 'move_today') {
    _moveTodoOccurrenceToToday(t, scheduledDate, today);
    return;
  }
}


function _resolveTodoMenuAction(id, action) {
  _todosInit();
  const t = _db.todos.find(x => x.id == id);
  if (!t) return;
  const scheduledDate = _todoScheduledDate(t);
  const today = _todayJalaliStr();
  const scheduledKey = scheduledDate ? _jalaliKey(scheduledDate) : 0;
  const todayKey = _jalaliKey(today);

  if (scheduledDate && scheduledKey < todayKey && ['done','skip','move_today','delete_occurrence'].includes(action)) {
    _resolveOverdueTodo(id, action);
    return;
  }

  if (action === 'done') {
    _toggleTodo(id);
    return;
  }

  if (action === 'move_today') {
    if (!_todoCanEdit(t)) { showToast('برای جابه‌جایی این کار دسترسی نداری', 'error'); return; }
    if (scheduledDate && scheduledKey === todayKey) { showToast('این کار همین امروز است', 'info'); return; }
    _moveTodoOccurrenceToToday(t, scheduledDate || today, today);
    return;
  }

  if (action === 'move_tomorrow') {
    if (!_todoCanEdit(t)) { showToast('برای جابه‌جایی این کار دسترسی نداری', 'error'); return; }
    const tomorrow = _tomorrowJalaliStr();
    if (scheduledDate && _jalaliKey(scheduledDate) === _jalaliKey(tomorrow)) { showToast('این کار همین فرداست', 'info'); return; }
    _moveTodoOccurrenceToDate(t, scheduledDate || today, tomorrow, 'فردا');
    return;
  }

  if (action === 'skip') {
    if (!_todoCanComplete(t) && !_todoCanEdit(t)) { showToast('برای تعیین تکلیف این کار دسترسی نداری', 'error'); return; }
    if (_isTodoRecurring(t)) {
      _createTodoOccurrenceRecord(t, 'skipped', new Date().toISOString());
      _advanceRecurringTodoOccurrence(t, scheduledDate || today);
    } else {
      t.status = 'skipped';
      t.skipped_at = new Date().toISOString();
      t.archived = true;
      t.done = false;
      t.done_at = null;
      t.updated_at = t.skipped_at;
    }
    _save(); _syncToServer();
    showToast('این نوبت رد شد و در گزارش انجام‌نشده‌ها می‌ماند', 'warning');
    renderTodoList();
    return;
  }

  if (action === 'delete') {
    _deleteTodoCompletely(id);
  }
}


function _deleteTodoOccurrenceOnly(t, scheduledDate = _todoScheduledDate(t)) {
  if (!t) return;
  if (_isTodoRecurring(t)) {
    _advanceRecurringTodoOccurrence(t, scheduledDate);
  } else {
    _db.todos = _db.todos.filter(x => x.id != t.id);
  }
}


async function _moveTodoOccurrenceToDate(t, scheduledDate, targetDate, targetLabel) {
  const rootId = _todoRootId(t);
  const existingTarget = _todoHasOccurrenceFor(rootId, targetDate, t.id);
  if (existingTarget) {
    const makeBoth = await tpChoose(`از همین کار یک نوبت برای ${targetLabel} وجود دارد. نوبت قبلی (${DateService.disp(scheduledDate)}) هم برای ${targetLabel} منتقل شود، یا نوبت قبلی انجام‌نشده بسته شود؟`, { okText: `هر دو برای ${targetLabel}`, cancelText: 'بستن نوبت قبلی' });
    if (makeBoth === null) return;
    if (!makeBoth) {
      if (_isTodoRecurring(t)) _createTodoOccurrenceRecord(t, 'skipped', new Date().toISOString());
      _db.todos = _db.todos.filter(x => x.id != t.id);
      _save(); _syncToServer();
      showToast(`نوبت ${DateService.disp(scheduledDate)} انجام‌نشده بسته شد؛ برنامه ${targetLabel} بدون تغییر ادامه دارد.`, 'warning');
      renderTodoList();
      return;
    }
    const copy = {
      ...t,
      id: _allocateTodoId(),
      recurrence_parent_id: rootId,
      scheduled_date: targetDate,
      scheduledDate: targetDate,
      date_jalali: targetDate,
      repeat: 'none',
      done: false,
      done_at: null,
      completedAt: null,
      completed_at: null,
      status: 'pending',
      archived: false,
      _occurrence: true,
      _moved_from: scheduledDate,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    _db.todos.push(copy);
    _db.todos = _db.todos.filter(x => x.id != t.id);
  } else {
    t.date_jalali = targetDate;
    t.scheduled_date = targetDate;
    t.scheduledDate = targetDate;
    t.status = 'pending';
    t.done = false;
    t.done_at = null;
    t.completedAt = null;
    t.completed_at = null;
    t.updated_at = new Date().toISOString();
  }
  _save(); _syncToServer();
  showToast(`نوبت ${DateService.disp(scheduledDate)} به ${targetLabel} منتقل شد.`, 'success');
  renderTodoList();
}


function _moveTodoOccurrenceToToday(t, scheduledDate, today) {
  _moveTodoOccurrenceToDate(t, scheduledDate, today, 'امروز');
}


// scope 'mine': the user's own list; 'staff': what the team tab shows for the picked person.
function _currentOverdueTodos(scope = 'mine') {
  const todayKey = _jalaliToday();
  const staffId = String(_todoStaffFilter.staffId || 'all');
  return (_db.todos || []).filter(t => {
    if (!_todoIsOverdue(t, todayKey) || !_todoCanView(t)) return false;
    if (scope !== 'staff') return _todoIsMineScope(t);
    if (!(t.assignee_id || t.staff_id || t.assignee_email)) return false;
    return staffId === 'all' || String(t.assignee_id || t.staff_id) === staffId;
  });
}


// Only the tasks listed in the window are touched, even if the list changes while it is open.
let _tpOverdueBatch = [];
function _openResolveAllOverdueTodos(scope = 'mine') {
  _todosInit();
  const items = _currentOverdueTodos(scope);
  if (!items.length) { showToast('نوبت عقب‌افتاده‌ای وجود ندارد.', 'info'); return; }
  _tpOverdueBatch = items.map(t => String(t.id));
  const staff = scope === 'staff';
  const recurring = items.filter(_isTodoRecurring).length;
  const many = staff && String(_todoStaffFilter.staffId || 'all') === 'all';
  const rows = items.slice(0, 8).map(t => `<li>${escapeHtml(t.title || 'بدون عنوان')}<span style="color:var(--text3)"> · ${[many ? escapeHtml(_todoAssigneeLabel(t) || '') : '', DateService.disp(_todoScheduledDate(t)), _isTodoRecurring(t) ? 'تکراری' : ''].filter(Boolean).join(' · ')}</span></li>`).join('');
  openModal(staff ? 'تعیین تکلیف عقب‌افتاده‌های پرسنل' : 'تعیین تکلیف عقب‌افتاده‌ها', `
    <ul style="font-size:13px;color:var(--text);line-height:2;margin:0 0 10px;padding-inline-start:18px">${rows}${items.length > 8 ? `<li style="color:var(--text3)">و ${fa(items.length - 8)} کار دیگر</li>` : ''}</ul>
    ${recurring ? `<p style="font-size:12px;color:var(--text2);line-height:1.9;margin:0 0 12px">کار تکراری حذف نمی‌شود: نوبت گذشته «انجام‌نشده» بسته می‌شود و کار از امروز یا نوبت بعدی‌اش ادامه پیدا می‌کند.</p>` : ''}
    <div style="display:grid;gap:8px">
      <button class="btn btn-primary" onclick="_resolveAllOverdueTodos('move_today')">همه را به امروز ببر</button>
      <button class="btn btn-ghost" style="color:var(--amber)" onclick="_resolveAllOverdueTodos('skip')">همه رد شوند</button>
      ${staff ? '' : `<button class="btn btn-success" onclick="_resolveAllOverdueTodos('done')">همه انجام شد</button>
      <button class="btn btn-danger" onclick="_resolveAllOverdueTodos('delete_occurrence')">حذف همه نوبت‌های گذشته</button>`}
    </div>
  `, [{label:'انصراف', cls:'btn-ghost', action:'closeModal()'}]);
}


function _resolveOverdueInBatch(t, action, today) {
  const scheduledDate = _todoScheduledDate(t);
  const now = new Date().toISOString();
  if (action === 'delete_occurrence') { _deleteTodoOccurrenceOnly(t, scheduledDate); return; }
  if (_isTodoRecurring(t)) {
    // Moving the series itself would shift its weekday or day of month; closing the missed turn keeps the rhythm.
    _createTodoOccurrenceRecord(t, action === 'done' ? _todoTickStatus(t, true) : 'skipped', now);
    _advanceRecurringTodoOccurrence(t, scheduledDate);
  } else if (action === 'done') {
    t.done = true; t.done_at = now; t.completedAt = now; t.completed_at = now; t.status = _todoTickStatus(t, true); t.updated_at = now;
    try { _gcal.onTodoStateChanged(t); } catch (e) {}
  } else if (action === 'skip') {
    t.status = 'skipped'; t.skipped_at = now; t.archived = true; t.done = false; t.done_at = null; t.updated_at = now;
  } else if (action === 'move_today') {
    t.date_jalali = today; t.scheduled_date = today; t.scheduledDate = today; t.status = 'pending'; t.updated_at = now;
  }
}


async function _resolveAllOverdueTodos(action) {
  const todayKey = _jalaliToday();
  const picked = new Set(_tpOverdueBatch);
  const listed = (_db.todos || []).filter(t => picked.has(String(t.id)) && _todoIsOverdue(t, todayKey));
  const items = listed.filter(t => _todoCanEdit(t) || (action === 'done' && _todoCanComplete(t)));
  if (!items.length) {
    closeModal();
    if (listed.length) showToast('برای تعیین تکلیف این کارها دسترسی نداری', 'error');
    return;
  }
  const labels = { move_today:'بردن به امروز', done:'انجام‌شده', skip:'رد کردن', delete_occurrence:'حذف' };
  if (!await tpConfirm(`برای ${fa(items.length)} نوبت عقب‌افتاده عملیات «${labels[action] || action}» انجام شود؟`, { danger: action === 'delete_occurrence' })) return;
  const today = _todayJalaliStr();
  items.slice().forEach(t => _resolveOverdueInBatch(t, action, today));
  _tpOverdueBatch = [];
  _save(); _syncToServer(); closeModal(); renderTodoList();
  const left = listed.length - items.length;
  showToast(left ? `انجام شد؛ ${fa(left)} کار به خاطر دسترسی تغییر نکرد.` : 'تعیین تکلیف گروهی انجام شد.', left ? 'warning' : 'success');
}


function _todoRemainsOpenToday(t) {
  if (!t || t.done || t.archived || t.status === 'deleted') return false;
  const scheduled = _todoScheduledDate(t);
  if (!scheduled) return true;
  const key = _jalaliKey(scheduled);
  return !!key && key <= _jalaliToday();
}


const _QUICK_TODO_NEAR_MIN = 15;
const _FA_NUM_WORDS = [
  ['بیست و چهار', 24], ['بیست و سه', 23], ['بیست و دو', 22], ['بیست و یک', 21], ['بیست', 20],
  ['نوزده', 19], ['هجده', 18], ['هفده', 17], ['شانزده', 16], ['پانزده', 15], ['چهارده', 14], ['سیزده', 13],
  ['دوازده', 12], ['یازده', 11], ['ده', 10], ['نه', 9], ['هشت', 8], ['هفت', 7], ['شش', 6],
  ['پنج', 5], ['چهار', 4], ['سه', 3], ['دو', 2], ['یک', 1], ['صفر', 0],
  ['نود', 90], ['هشتاد', 80], ['هفتاد', 70], ['شصت', 60], ['پنجاه', 50], ['چهل', 40], ['سی', 30],
];
const _QUICK_TODO_WEEKDAYS = [
  { re: /جمعه/, js: 5 },
  { re: /پنج[\s‌]*شنبه/, js: 4 },
  { re: /چهارشنبه/, js: 3 },
  { re: /سه[\s‌]*شنبه/, js: 2 },
  { re: /دوشنبه/, js: 1 },
  { re: /یکشنبه/, js: 0 },
  { re: /شنبه/, js: 6 },
];

function _quickTodoPadTime(h, m) {
  const hour = ((Number(h) || 0) % 24 + 24) % 24;
  const min = Math.max(0, Math.min(59, Number(m) || 0));
  return String(hour).padStart(2, '0') + ':' + String(min).padStart(2, '0');
}

function _quickTodoMinutes(time) {
  const parts = String(time || '').split(':').map(Number);
  if (parts.length < 2 || parts.some(n => !Number.isFinite(n))) return null;
  return parts[0] * 60 + parts[1];
}

function _faNumWordAlt() {
  return _FA_NUM_WORDS.map(([w]) => w.replace(/ /g, '\\s+')).join('|');
}

function _faNumWordValue(token) {
  const found = _FA_NUM_WORDS.find(([word]) => new RegExp('^' + word.replace(/ /g, '\\s+') + '$').test(String(token || '').trim()));
  return found ? found[1] : null;
}

// روز ماه با حروف قبل از نام ماه → عدد: «بیست و چهارم اسفند» → «24 اسفند»، «پنجم»، «سوم»، «اول»، «سی‌ام»
// (فهرست جدا از _FA_NUM_WORDS تا تشخیص ساعت/مدت دست نخورد). بدون lookbehind، چون Safari قدیمی پشتیبانی نمی‌کند.
function _quickTodoDayWordRe() {
  if (_quickTodoDayWordRe._re) return _quickTodoDayWordRe._re;
  const units = ['یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه'];
  const teens = ['ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
  const words = [];
  units.forEach((u, i) => words.push([u, i + 1]));
  teens.forEach((t, i) => words.push([t, i + 10]));
  words.push(['بیست', 20]);
  units.forEach((u, i) => words.push(['بیست و ' + u, 21 + i]));
  words.push(['سی', 30], ['سی و یک', 31]);
  const variants = [];
  words.forEach(([w, n]) => {
    const forms = [w, w + 'م', w + ' ام'];
    if (/سه$/.test(w)) forms.push(w.replace(/سه$/, 'سوم'));
    if (w === 'یک') forms.push('اول');
    forms.forEach(f => variants.push([f, n]));
  });
  variants.sort((a, b) => b[0].length - a[0].length);
  const map = new Map(variants.map(([f, n]) => [f.replace(/\s+/g, ' '), n]));
  const alt = variants.map(([f]) => f.replace(/ /g, '\\s+')).join('|');
  _quickTodoDayWordRe._re = {
    re: new RegExp('(^|[^\\u0600-\\u06FF])(' + alt + ')\\s+(' + _QUICK_TODO_ALL_MONTHS + ')' + _QUICK_TODO_MONTH_END, 'giu'),
    map,
  };
  return _quickTodoDayWordRe._re;
}
function _quickTodoDayWordsToDigits(s) {
  const { re, map } = _quickTodoDayWordRe();
  re.lastIndex = 0;
  return s.replace(re, (all, pre, word, month) => {
    const n = map.get(word.replace(/\s+/g, ' '));
    return n ? pre + n + ' ' + month : all;
  });
}
// باقی‌مانده‌ی تاریخ‌مانند در عنوان (یعنی تاریخی که تشخیص داده نشد)
function _quickTodoLooksLikeDate(title) {
  const t = String(title || '');
  return new RegExp(_quickTodoMonthDateSrc(), 'iu').test(t)
    || new RegExp('(?:^|[^\\p{L}\\p{M}])(?:' + _QUICK_TODO_MONTHS.join('|') + ')' + _QUICK_TODO_MONTH_END, 'u').test(t)
    || /(?:^|[^\p{L}])تاریخ(?!\p{L})/u.test(t) && /\d/.test(t)
    || /(^|\D)\d{1,2}\s*[\/\-]\s*\d{1,2}(\D|$)/.test(t);
}

function _normalizeQuickTodoText(text) {
  let s = enDigits(String(text || ''))
    .replace(/(?<!(?:مه|می))‌|‌(?![\u0600-\u06FF])/g, ' ')
    .replace(/[ـ]/g, '')
    .replace(/نیم[\s]*ساعت/g, '30 دقیقه')
    .replace(/یک[\s]*ساعت[\s]*و[\s]*نیم/g, '90 دقیقه')
    .replace(/["'«»]+/g, ' ')
    .replace(/\s*(?:را|رو)?\s*(?:اضافه|ثبت|بذار|بگذار)\s*کن(?:ید)?\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const alt = _faNumWordAlt();
  s = s.replace(/سه[\s‌]+شنبه/g, 'سه‌شنبه')
    .replace(/یک[\s‌]+شنبه/g, 'یکشنبه')
    .replace(/پنج[\s‌]+شنبه/g, 'پنجشنبه');
  s = s.replace(new RegExp('(ساعت\\s*)(' + alt + ')(?![\\s‌]*شنبه)', 'g'), (_, p, w) => {
    const n = _faNumWordValue(w);
    return p + (n != null ? n : w);
  });
  s = s.replace(new RegExp('(^|[^\\p{L}\\p{M}])(' + alt + ')(?![\\s‌]*شنبه)(\\s*(?:دقیقه|ساعت|ماه|سال|روز|صبح|ظهر|عصر|شب(?!نبه)|بعد[\\s]*از[\\s]*ظهر))', 'gu'), (_, prefix, w, rest) => {
    const n = _faNumWordValue(w);
    return prefix + (n != null ? n : w) + rest;
  });
  s = _quickTodoDayWordsToDigits(s);
  return s;
}

function _quickTodoTodayParts(defaults) {
  if (defaults && defaults.todayJalali && _jalaliKey(defaults.todayJalali)) {
    return _jalaliParse(defaults.todayJalali);
  }
  return _todayJalali();
}

function _quickTodoShiftDate(parts, days) {
  return _formatJalali(..._addDays(parts[0], parts[1], parts[2], days));
}

function _quickTodoNextWeekday(parts, jsDay) {
  const [gy, gm, gd] = jalaliToGregorian(parts[0], parts[1], parts[2]);
  const current = new Date(gy, gm - 1, gd).getDay();
  const delta = (jsDay - current + 7) % 7;
  return _quickTodoShiftDate(parts, delta);
}

function _quickTodoWeekStartParts(parts) {
  const [gy, gm, gd] = jalaliToGregorian(parts[0], parts[1], parts[2]);
  const js = new Date(gy, gm - 1, gd).getDay();
  const daysFromSat = (js + 1) % 7;
  return _addDays(parts[0], parts[1], parts[2], -daysFromSat);
}

function _quickTodoWeekdayInWeek(weekStartParts, jsDay) {
  const offset = (jsDay + 1) % 7;
  return _formatJalali(..._addDays(weekStartParts[0], weekStartParts[1], weekStartParts[2], offset));
}

function _quickTodoNextWeekRe() {
  return /هفته[\s]*(?:ی\s*)?(?:آینده|بعد|دیگر|دیگه)/;
}

function _quickTodoFindWeekday(work) {
  return _QUICK_TODO_WEEKDAYS.find(wd => wd.re.test(String(work || ''))) || null;
}

function _quickTodoRelDateRe() {
  return /(\d+)\s*(روز|ماه|سال)[\s]*(?:ی\s*)?(?:دیگه|دیگر|بعد)/;
}

function _quickTodoShiftByRel(parts, n, unit) {
  const count = parseInt(n, 10) || 0;
  if (unit === 'سال') return _addMonths(parts[0], parts[1], parts[2], count * 12);
  if (unit === 'ماه') return _addMonths(parts[0], parts[1], parts[2], count);
  return _addDays(parts[0], parts[1], parts[2], count);
}

function _quickTodoGuessHour(h, periodWord) {
  let hour = parseInt(h, 10) || 0;
  const p = String(periodWord || '');
  if (/ظهر/.test(p) && !/بعد/.test(p)) {
    if (hour <= 4) hour += 12;
  } else if (/عصر|بعد/.test(p)) {
    if (hour < 12) hour += 12;
  } else if (/شب/.test(p)) {
    if (hour === 12) hour = 0;
    else if (hour < 12) hour += 12;
  } else if (/صبح/.test(p) && hour === 12) {
    hour = 0;
  } else if (!p && hour >= 1 && hour <= 7) {
    hour += 12;
  }
  return hour;
}

function _extractQuickTodoDate(line, defaults) {
  const todayParts = _quickTodoTodayParts(defaults);
  let work = line;
  let dateJalali = '';
  const nextWeekRe = _quickTodoNextWeekRe();
  const wantsNextWeek = nextWeekRe.test(work);
  const weekday = _quickTodoFindWeekday(work);
  const rel = work.match(_quickTodoRelDateRe());
  const stripWeekday = () => {
    if (!weekday) return;
    work = work.replace(nextWeekRe, ' ');
    work = work.replace(new RegExp('(?:این\\s+)?' + weekday.re.source), ' ');
  };
  if (rel) {
    const shifted = _quickTodoShiftByRel(todayParts, rel[1], rel[2]);
    work = work.replace(rel[0], ' ');
    if (weekday) {
      dateJalali = _quickTodoNextWeekday(shifted, weekday.js);
      stripWeekday();
    } else {
      dateJalali = _formatJalali(...shifted);
    }
  } else if (weekday && wantsNextWeek) {
    const nextWeekStart = _addDays(..._quickTodoWeekStartParts(todayParts), 7);
    dateJalali = _quickTodoWeekdayInWeek(nextWeekStart, weekday.js);
    stripWeekday();
  } else if (/پس[\s-]*فردا/.test(work)) {
    dateJalali = _quickTodoShiftDate(todayParts, 2);
    work = work.replace(/پس[\s-]*فردا/g, ' ');
  } else if (/فردا/.test(work)) {
    dateJalali = _quickTodoShiftDate(todayParts, 1);
    work = work.replace(/فردا/g, ' ');
  } else if (/امروز/.test(work)) {
    dateJalali = _formatJalali(...todayParts);
    work = work.replace(/امروز/g, ' ');
  } else if (wantsNextWeek) {
    dateJalali = _quickTodoShiftDate(todayParts, 7);
    work = work.replace(nextWeekRe, ' ');
  }
  const dateMatch = work.match(/(14\d{2}|13\d{2})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (dateMatch) {
    dateJalali = _formatJalali(+dateMatch[1], +dateMatch[2], +dateMatch[3]);
    work = work.replace(dateMatch[0], ' ');
  }
  if (!dateMatch) {
    const monthMatch = work.match(new RegExp(_quickTodoMonthDateSrc(), 'iu'));
    const monthDate = monthMatch ? _quickTodoMonthDate(monthMatch, todayParts) : null;
    if (monthDate) {
      dateJalali = monthDate;
      work = work.replace(monthMatch[0], ' ');
    }
  }
  if (!dateJalali && weekday) {
    dateJalali = _quickTodoNextWeekday(todayParts, weekday.js);
    work = work.replace(new RegExp('(?:این\\s+)?' + weekday.re.source), ' ');
  }
  return { dateJalali, rest: work };
}

function _extractQuickTodoDuration(line) {
  let work = line;
  let durationMin = 0;
  const hourDur = work.match(/(\d+(?:\.\d+)?)\s*ساعت(?!\s*\d)/);
  const minDur = work.match(/(\d+)\s*دقیقه/);
  if (hourDur) {
    durationMin += Math.round(Number(hourDur[1]) * 60);
    work = work.replace(hourDur[0], ' ');
  }
  if (minDur) {
    durationMin += parseInt(minDur[1], 10) || 0;
    work = work.replace(minDur[0], ' ');
  }
  return { durationMin, rest: work };
}

function _extractQuickTodoTime(line) {
  let work = String(line || '').replace(_quickTodoRelDateRe(), ' ');
  let time = '';
  const applyPeriod = (hRaw, mRaw, periodWord) => {
    return _quickTodoPadTime(_quickTodoGuessHour(hRaw, periodWord), parseInt(mRaw || '0', 10));
  };
  const range = _extractQuickTodoRange(work);
  if (range) return range;
  const clockPeriod = work.match(/ساعت\s*(\d{1,2})(?:[:\.](\d{2}))?\s*(صبح|ظهر|عصر|شب|بعد[\s]*از[\s]*ظهر)?/);
  const period = work.match(/(\d{1,2})(?:[:\.](\d{2}))?\s*(صبح|ظهر|عصر|شب|بعد[\s]*از[\s]*ظهر)/);
  const clock = work.match(/ساعت\s*(\d{1,2})(?:[:\.](\d{2}))?/);
  const colon = work.match(/(\d{1,2})[:\.](\d{2})/);
  if (clockPeriod && (clockPeriod[3] || period)) {
    time = applyPeriod(clockPeriod[1], clockPeriod[2], clockPeriod[3] || (period && period[3]) || '');
    work = work.replace(clockPeriod[0], ' ');
    if (period && !clockPeriod[3]) work = work.replace(period[0], ' ');
  } else if (period) {
    time = applyPeriod(period[1], period[2], period[3]);
    work = work.replace(period[0], ' ');
  } else if (clock) {
    time = applyPeriod(clock[1], clock[2] || 0, '');
    work = work.replace(clock[0], ' ');
  } else if (colon) {
    time = _quickTodoPadTime(colon[1], colon[2]);
    work = work.replace(colon[0], ' ');
  } else {
    const military = work.match(/(?:^|[^\d])(1[3-9]|2[0-3])(?![\d.\/])(?!\s*(?:دقیقه|ساعت|روز|ماه|سال|هفته|لیتر|لیتری|کیلو|کیلویی|گرم|گرمی|متر|متری|سانت|سانتی|اینچ|اینچی|عدد|عددی|تا|تایی|نفر|نفره|بسته|جلد|کارتن|درصد|هزار|میلیون|تومن|تومان|ریال|قلم|کالا|محصول|مورد|قطعه|جلسه|سفارش|فاکتور|پکیج|ردیف|برگ|شماره|مشتری|پرسنل|کار|کد|مدل|واحد|جفت|حلقه|دست|ست|تخته|ورق|شاخه|رول|کلاف|ام|م(?![\u0600-\u06FF])))/);
    if (military) {
      time = _quickTodoPadTime(military[1], 0);
      work = work.replace(military[1], ' ');
    }
  }
  return { time, rest: work };
}

function _cleanQuickTodoTitle(s, opts) {
  opts = opts || {};
  const dropWords = ['آینده', 'دیگر', 'دیگه'];
  if (opts.hadDate !== false) dropWords.push('تاریخ');
  if (opts.hadTime !== false) dropWords.push('ساعت', 'صبح', 'ظهر', 'عصر', 'شب');
  if (opts.hadDuration !== false) dropWords.push('مدت');
  const wordRe = new RegExp(`(?:^|[\\s،,;؛])(?:${dropWords.join('|')})(?=[\\s،,;؛]|$)`, 'g');
  return String(s || '')
    .replace(/بعد[\s]*از[\s]*ظهر/g, ' ')
    .replace(/\d+\s*(?:روز|ماه|سال)\s*(?:دیگه|دیگر|بعد)/g, ' ')
    .replace(wordRe, ' ')
    .replace(/^[و،,؛;:.+\-*/|\\()\[\]{}"'\s]+/g, '')
    .replace(/[،,؛;:.+\-*/|\\()\[\]{}"'\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// ۱۴۰۵/۰۹/۱۹: تشخیص زنده‌ی دسته. ترتیب: اسم مشتری ← کلمه‌های مشتری ← روتین ← خرید و شخصی ← جلسه و کاری ← آخرین دسته.
// مرز کلمه بدون lookbehind (برای مرورگرهای قدیمی‌تر iOS).
var _QT_W = '(?:^|[^\\u0600-\\u06FF])(?:';
var _QT_E = ')(?![\\u0600-\\u06FF])';
function _qtRe(src) { return new RegExp(String(src).replace(/\u200c/g, '[\u200c ]?')); }
var _QT_CAT_RES = {
  clients: _qtRe(_QT_W + 'تماس|زنگ|پیگیری|مشتری|مشتریان|نوبت|مراجعه|مراجعه‌کننده|مشاوره|پیش‌فاکتور|فاکتور|بیعانه' + _QT_E),
  routine: _qtRe(_QT_W + 'ورزش|پیاده‌روی|پیاده|باشگاه|دویدن|روتین|عادت|مدیتیشن|یوگا|نرمش' + _QT_E),
  personal: _qtRe('^\\s*(?:لیست\\s*)?خرید|' + _QT_W + 'بخر|بخرم|بخریم|خرید|سوپر|سوپرمارکت|میوه|نان|نون|شیر|تخم‌مرغ|دکتر|دندانپزشک|دندون‌پزشکی|داروخانه|تولد|مهمانی|مهمونی|خانواده|خانه|خونه|بچه|بچه‌ها|مدرسه|شخصی|قبض|آرایشگاه|سلمانی' + _QT_E),
  general: _qtRe(_QT_W + 'جلسه|میتینگ|قرار|ملاقات|کنفرانس|وبینار|ارائه|گزارش|پروژه|ایمیل|پروپوزال|قرارداد|همکار|تیم' + _QT_E),
};
function _guessQuickTodoCategory(title, fallback) {
  const t = String(title || '');
  try { if (typeof _tpQuickCustomerMatch === 'function' && _tpQuickCustomerMatch(t) != null) return 'clients'; } catch (e) {}
  if (_QT_CAT_RES.clients.test(t)) return 'clients';
  if (_QT_CAT_RES.routine.test(t)) return 'routine';
  if (_QT_CAT_RES.personal.test(t)) return 'personal';
  if (_QT_CAT_RES.general.test(t)) return 'general';
  return fallback || 'general';
}

// تاریخ با نام ماه: «24 اسفند»، «24ام اسفند»، «24 اسفند 1405»، «24 اسفند ماه»
const _QUICK_TODO_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const _QUICK_TODO_GREGORIAN_MONTHS = [
  'ژانویهٔ|ژانویه|ژانوی|جنوری|January|Jan', 'فوریه|فبروری|February|Feb',
  'مارس|مارچ|March|Mar', 'آوریل|آپریل|April|Apr', 'مه|می|May',
  'ژوئن|جون|June|Jun', 'ژوئیه|جولای|July|Jul', 'اوت|آگوست|آگست|August|Aug',
  'سپتامبر|September|Sept|Sep', 'اکتبر|اکتوبر|October|Oct',
  'نوامبر|November|Nov', 'دسامبر|دیسامبر|دسمبر|December|Dec',
];
const _QUICK_TODO_MONTH_END = '(?![\\p{L}\\p{M}]|‌[\\p{L}\\p{M}])';
const _QUICK_TODO_GREGORIAN_NAMES = _QUICK_TODO_GREGORIAN_MONTHS.join('|');
const _QUICK_TODO_ALL_MONTHS = _QUICK_TODO_MONTHS.join('|') + '|' + _QUICK_TODO_GREGORIAN_NAMES;
function _quickTodoMonthDateSrc() {
  // عدد بعد از «ساعت» روز نیست: «ساعت ۱۰ دی» یا «ساعت ۱۰ می‌رم».
  const day = '(?<!ساعت\\s*)(?<!\\d)(\\d{1,2})(?!\\d)\\s*(?:ام|م)?\\s*';
  // «می» و «مه» پیش از فعل («۱۰ می رم») ماه نیستند.
  const notVerb = '(?!(?<=(?:^|[^\\p{L}])(?:مه|می))\\s+(?:رم|ری|ره|ریم|رید|رن|خوام|خواهم|خواد|خوایم|گیرم|گیره|گم|گه|کنم|کنه|کنیم|زنم|زنه|یام|یاد|آیم|آم|شه|شود|دم|ده|دیم|بینم|رسم|رسه|مونم|مونه|تونم|تونه|دونم|دونه)(?![\\p{L}\\p{M}]))';
  const suffix = '(?:\\s*ماه' + _QUICK_TODO_MONTH_END + ')?(?:\\s*(?:سال\\s*)?';
  const year = '((?:19|20)\\d{2})(?!\\d)';
  return '(?:' + day + '(' + _QUICK_TODO_MONTHS.join('|') + ')' + _QUICK_TODO_MONTH_END + suffix + '(1[34]\\d{2})(?!\\d))?'
    + '|' + day + '(' + _QUICK_TODO_GREGORIAN_NAMES + ')' + _QUICK_TODO_MONTH_END + notVerb + suffix + year + ')?'
    + '|(?<![\\p{L}\\p{M}])(' + _QUICK_TODO_GREGORIAN_NAMES.replace('مه|می|', '') + ')\\s+(\\d{1,2})(?!\\d)(?:\\s+' + year + ')?)';
}
function _quickTodoMonthDate(m, todayParts) {
  if (m[4] || m[7]) {
    const d = Number(m[4] || m[8]);
    const name = (m[5] || m[7]).toLowerCase();
    const month = _QUICK_TODO_GREGORIAN_MONTHS.findIndex(names => names.toLowerCase().split('|').includes(name));
    const [gy, gm, gd] = jalaliToGregorian(...todayParts);
    const explicit = Number(m[6] || m[9]) || 0;
    const passed = month + 1 < gm || (month + 1 === gm && d < gd);
    const y = explicit || gy + (passed ? 1 : 0);
    const date = new Date(y, month, d, 12);
    if (date.getMonth() !== month || date.getDate() !== d) return null;
    return _formatJalali(...gregorianToJalali(y, month + 1, d));
  }
  const d = Number(m[1]);
  const mo = _QUICK_TODO_MONTHS.indexOf(m[2]) + 1;
  if (!mo || !d) return null;
  let y = m[3] ? Number(m[3]) : todayParts[0];
  if (!m[3] && (mo < todayParts[1] || (mo === todayParts[1] && d < todayParts[2]))) y += 1;
  const maxD = typeof _jalaliDaysInMonth === 'function' ? _jalaliDaysInMonth(y, mo) : (mo <= 6 ? 31 : 30);
  if (d > maxD) return null;
  return _formatJalali(y, mo, d);
}

function _quickTodoDateAnchorRe() {
  const weekday = '(?:جمعه|پنج[\\s‌]*شنبه|چهارشنبه|سه[\\s‌]*شنبه|دوشنبه|یکشنبه|شنبه)';
  const nextWeek = 'هفته[\\s]*(?:ی\\s*)?(?:آینده|بعد|دیگر|دیگه)';
  return new RegExp(
    'امروز|فردا|پس[\\s-]*فردا|' +
    '\\d+\\s*(?:روز|ماه|سال)[\\s]*(?:ی\\s*)?(?:دیگه|دیگر|بعد)|' +
    '(?:این\\s+)?' + weekday + '(?:\\s+' + nextWeek + ')?|' +
    nextWeek + '(?:\\s+' + weekday + ')?|' +
    '(14\\d{2}|13\\d{2})[\\/\\-]\\d{1,2}[\\/\\-]\\d{1,2}|' +
    _quickTodoMonthDateSrc(),
    'giu'
  );
}

function _quickTodoRangeSrc() {
  const hour = '(\\d{1,2}|نُه|' + _FA_NUM_WORDS.filter(([, n]) => n <= 24).map(([word]) => word).join('|') + ')';
  const period = '(بعد\\s*از\\s*ظهر|صبح|ظهر|عصر|شب)(?![\\p{L}\\p{M}])';
  const clock = hour + '(?::([0-5]\\d))?(?:\\s*' + period + ')?';
  return '(?<![\\p{L}\\p{N}:./-])(?:(?:از\\s+(?:ساعت\\s*)?|ساعت\\s*))?'
    + clock + '\\s*(?:تا|الی|[-–—])\\s*(?:ساعت\\s*)?' + clock
    + '(?![\\p{L}\\p{N}:./-]|\\s*(?:تا|عدد|نفر|دقیقه)(?![\\p{L}]))';
}

function _extractQuickTodoRange(work) {
  const match = work.match(new RegExp(_quickTodoRangeSrc(), 'u'));
  if (!match) return null;
  const hour = raw => /^\d+$/.test(raw) ? Number(raw) : (raw === 'نُه' ? 9 : _faNumWordValue(raw));
  const first = hour(match[1]);
  const last = hour(match[4]);
  const firstMin = Number(match[2]) || 0;
  const lastMin = Number(match[5]) || 0;
  if (first == null || last == null || first > 23 || last > 24 || (last === 24 && lastMin)) return null;
  const start = _quickTodoGuessHour(first, match[3] || match[6]) * 60 + firstMin;
  const endPeriod = match[6] || '';
  const endHour = endPeriod ? _quickTodoGuessHour(last, endPeriod) : last;
  let end = endHour * 60 + lastMin;
  const step = !endPeriod && last >= 1 && last <= 12 ? 720 : 1440;
  while (end <= start) end += step;
  return { time: _quickTodoPadTime(Math.floor(start / 60), start % 60),
    endTime: _quickTodoPadTime(Math.floor(end / 60), end % 60),
    durationMin: end - start, rest: work.replace(match[0], ' ') };
}

function _quickTodoTimeAnchorRe() {
  return new RegExp(_quickTodoRangeSrc() + '|' + /ساعت\s*\d{1,2}(?:[:.]\d{2})?(?:\s*(?:صبح|ظهر|عصر|شب(?!نبه)|بعد[\s]*از[\s]*ظهر))?|\d{1,2}[:.]\d{2}|\d{1,2}\s*(?:صبح|ظهر|عصر|شب(?!نبه)|بعد[\s]*از[\s]*ظهر)/.source, 'gu');
}

function _quickTodoTokenSpecs() {
  const weekday = '(?:جمعه|پنج[\\s‌]*شنبه|چهارشنبه|سه[\\s‌]*شنبه|دوشنبه|یکشنبه|شنبه)';
  const nextWeek = 'هفته[\\s]*(?:ی\\s*)?(?:آینده|بعد|دیگر|دیگه)';
  const period = '(?:صبح|ظهر|عصر|شب(?!نبه)|بعد[\\s]*از[\\s]*ظهر)';
  return [
    { type: 'date', re: /^(?:پس[\s-]*فردا|امروز|فردا)/ },
    { type: 'date', re: new RegExp('^' + _quickTodoMonthDateSrc(), 'iu') },
    { type: 'date', re: /^\d+\s*(?:روز|ماه|سال)[\s]*(?:ی\s*)?(?:دیگه|دیگر|بعد)/ },
    { type: 'date', re: new RegExp('^(?:این\\s+)?' + weekday + '(?:\\s+' + nextWeek + ')?') },
    { type: 'date', re: new RegExp('^' + nextWeek + '(?:\\s+' + weekday + ')?') },
    { type: 'date', re: /^(?:14\d{2}|13\d{2})[\/\-]\d{1,2}[\/\-]\d{1,2}/ },
    { type: 'time', re: new RegExp('^' + _quickTodoRangeSrc(), 'u') },
    { type: 'time', re: new RegExp('^ساعت\\s*\\d{1,2}(?:[:.]\\d{2})?(?:\\s*' + period + ')?') },
    { type: 'time', re: /^\d{1,2}[:.]\d{2}/ },
    { type: 'time', re: new RegExp('^\\d{1,2}\\s*' + period) },
    { type: 'time', re: /^(?:1[3-9]|2[0-3])(?!\s*(?:دقیقه|ساعت|روز|ماه|سال|هفته|قلم|کالا|محصول|مورد|قطعه|جلسه|سفارش|فاکتور|پکیج|عدد|تا|نفر|تومان|ریال|\d))/ },
    { type: 'time', re: /^\d+(?:\.\d+)?\s*(?:دقیقه|ساعت)(?!\s*\d)/ },
    { type: 'title', re: new RegExp('^(?:جلسه|تماس|زنگ|قرار)' + _QUICK_TODO_VERB_NEXT + '\\s+(?:با\\s+)?\\S+') },
  ];
}

// «به علی زنگ بزنم»، «با مینا تماس بگیرم»: این کلمه‌ها ادامه همان کارند، نه شروع کار بعدی.
var _QUICK_TODO_VERB_NEXT = '(?!\\s+(?:بزن|زد|می|نمی|بگیر|گرفت|بذار|بگذار|گذاشت|دار|داشت|کن|کرد|شد|شود|بشه|هست|است)[\\u0600-\\u06FF]*)';
function _quickTodoMatchAt(line, index) {
  const raw = String(line || '').slice(index);
  const ws = raw.match(/^\s*/);
  const at = index + (ws ? ws[0].length : 0);
  const rest = String(line || '').slice(at);
  if (!rest) return null;
  const specs = _quickTodoTokenSpecs();
  for (const spec of specs) {
    const m = rest.match(spec.re);
    if (m) return { type: spec.type, text: m[0], start: at, end: at + m[0].length };
  }
  let next = rest.length;
  for (const spec of specs) {
    const found = rest.search(new RegExp(spec.re.source.replace(/^\^/, ''), spec.re.flags));
    if (found > 0 && found < next) next = found;
  }
  return { type: 'title', text: rest.slice(0, next).trim(), start: at, end: at + next };
}

function _tokenizeQuickTodoLine(line) {
  const tokens = [];
  let i = 0;
  while (i < line.length) {
    const tok = _quickTodoMatchAt(line, i);
    if (!tok || tok.end <= i) break;
    if (tok.text) tokens.push(tok);
    i = tok.end;
  }
  return tokens;
}

function _splitQuickTodoLine(line) {
  const tokens = _tokenizeQuickTodoLine(line);
  if (!tokens.length) return line ? [line] : [];
  const chunks = [];
  let parts = [];
  let title = '';
  let hasDate = false;
  let pending = [];
  const emit = () => {
    const text = parts.join(' ').replace(/\s{2,}/g, ' ').trim();
    if (text) chunks.push(text);
  };
  for (const tok of tokens) {
    if (tok.type === 'title') {
      const named = new RegExp('^(?:جلسه|تماس|زنگ|قرار)(?=\\s|$)' + _QUICK_TODO_VERB_NEXT).test(tok.text);
      if (title && named) {
        emit();
        parts = pending.concat([tok.text]);
        hasDate = pending.length > 0;
        pending = [];
        title = tok.text;
      } else if (title) {
        parts.push(tok.text);
      } else {
        title = tok.text;
        hasDate = parts.length > 0;
        parts.push(tok.text);
      }
      continue;
    }
    if (!title) {
      parts.push(tok.text);
      continue;
    }
    if (tok.type === 'date' && hasDate) {
      pending.push(tok.text);
      continue;
    }
    if (pending.length) {
      pending.push(tok.text);
      continue;
    }
    parts.push(tok.text);
    if (tok.type === 'date') hasDate = true;
  }
  if (pending.length) parts.push(...pending);
  emit();
  return chunks.filter(Boolean);
}

function _splitQuickTodoChunks(text, wholeLines) {
  const chunks = [];
  const lines = String(text || '').split(/\n+|؛|;/);
  for (const raw of lines) {
    const line = _quickTodoBareHourRewrite(_normalizeQuickTodoText(raw));
    if (!line) continue;
    chunks.push(...(wholeLines ? [line] : _splitQuickTodoLine(line)));
  }
  return chunks;
}

// «فردا ۱۰ فاطمه»: عدد تنها درست بعد از امروز/فردا/پس‌فردا/روز هفته ساعت است (۱ تا ۷ ← بعدازظهر).
// به «فردا ساعت ۱۰» تبدیل می‌شود تا بقیه‌ی پارسر (جدا کردن کارها، ساعت) همان مسیر همیشگی را برود.
// «فردا ۲ تا نان»، «فردا ۳ نفر»، «شنبه ۲۰ دقیقه» ساعت نیستند.
function _quickTodoBareHourRewrite(line) {
  const anchor = '(امروز|پس[\\s-]*فردا|فردا|جمعه|پنج[\\s‌]*شنبه|چهارشنبه|سه[\\s‌]*شنبه|دوشنبه|یکشنبه|شنبه)';
  const unit = '(?:تا|دقیقه|ساعت|روز|ماه|سال|هفته|نفر|عدد|کیلو|گرم|لیتر|متر|سانت|اینچ|بسته|جلد|کارتن|بار|هزار|میلیون|تومن|تومان|ریال|درصد|ام|م(?![\\u0600-\\u06FF])|صبح|ظهر|عصر|شب|بعد)';
  const re = new RegExp(anchor + '\\s+(\\d{1,2})(?![\\d:\\.\\/])(?!\\s*' + unit + ')');
  return String(line || '').replace(re, (all, day, h) => {
    const n = parseInt(h, 10);
    return n >= 1 && n <= 23 ? day + ' ساعت ' + h : all;
  });
}

// میان‌برهای تایپی: #شخصی #کاری #مشتری #روتین ← دسته · «!» ← اولویت بالا · «!!» ← فوری
var _QT_TAG_CATS = { 'شخصی': 'personal', 'کاری': 'general', 'کار': 'general', 'مشتری': 'clients', 'مشتریان': 'clients', 'روتین': 'routine' };
function _quickTodoTags(chunk) {
  let rest = String(chunk || '');
  let cat = '', priority = '';
  rest = rest.replace(/(^|\s)[#＃]([\u0600-\u06FF‌]+)/g, (all, sp, w) => {
    const k = _QT_TAG_CATS[w.replace(/‌/g, '')];
    if (!k) return all;
    cat = k;
    return sp + ' ';
  });
  rest = rest.replace(/(^|\s)([!！]{1,3})(?=\s|$)/g, (all, sp, bang) => { priority = bang.length >= 2 ? 'urgent' : 'high'; return sp + ' '; });
  rest = rest.replace(/([\u0600-\u06FFa-zA-Z0-9])([!！]{1,3})(?=\s|$)/g, (all, ch, bang) => { priority = bang.length >= 2 ? 'urgent' : 'high'; return ch + ' '; });
  return { rest: rest.replace(/\s{2,}/g, ' ').trim(), cat, priority };
}

function _parseQuickTodoChunk(chunk, defaults) {
  const tags = _quickTodoTags(chunk);
  chunk = tags.rest;
  const dated = _extractQuickTodoDate(chunk, defaults);
  const timed = _extractQuickTodoTime(dated.rest);
  const dur = _extractQuickTodoDuration(timed.rest);
  const cleanOpts = { hadDate: !!dated.dateJalali, hadTime: !!timed.time, hadDuration: !!dur.durationMin };
  const phoneLess = _cleanQuickTodoTitle(String(dur.rest || '').replace(_QUICK_TODO_PHONE_RE, ' '), cleanOpts);
  const title = phoneLess || _cleanQuickTodoTitle(dur.rest, cleanOpts);
  if (!title) return null;
  const dateJalali = dated.dateJalali || defaults?.dateJalali || _formatJalali(..._quickTodoTodayParts(defaults));
  const time = timed.time || '';
  const durationMin = time ? (timed.durationMin || dur.durationMin || Number(defaults?.durationMin) || 30) : 0;
  return {
    title,
    dateJalali,
    time,
    durationMin,
    category: tags.cat || _guessQuickTodoCategory(title, defaults?.category),
    catTag: tags.cat || '',
    priority: tags.priority || '',
    dateWarning: _quickTodoLooksLikeDate(timed.durationMin ? timed.rest : dated.rest),
    dateExplicit: !!dated.dateJalali,
    ...(timed.durationMin || dur.durationMin ? { durationText: timed.durationMin || dur.durationMin } : {}),
    ...(timed.durationMin ? { endTime: timed.endTime } : {}),
  };
}

// ── لیست خرید / چک‌لیست: یک کار با چند ریزکار (۱۴۰۵/۰۹/۱۹) ──
// «خرید: شیر، نان» یا «خرید» + خط‌های زیرش ← یک کار «خرید» با ریزکار.
// mode: '' خودکار · 'list' چند خط = یک کار (خط اول عنوان) · 'lines' هر خط یک کار
function _quickTodoListSplit(text, mode) {
  if (mode === 'lines') return null;
  const lines = String(text || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
  if (!lines.length) return null;
  // جداکننده: «،» «,» «؛» یا خط تیره با فاصله («لامپ - پمپ»، «ماهلین -خرید»)؛ «A-B» بدون فاصله جدا نمی‌شود
  // داخل پرانتز جدا نمی‌شود: «لوازم اصلاح مو (شانه - قیچی)» یک مورد است
  const splitItems = str => String(str || '')
    .replace(/[(（][^)）]*[)）]/g, m => m.replace(/[-–—،,؛;]/g, ch => '\u0001' + ch.charCodeAt(0) + '\u0002'))
    .split(/[،,؛;]+|\s+[-–—]+\s*|\s*[-–—]+\s+/)
    .map(x => x.replace(/\u0001(\d+)\u0002/g, (m, c) => String.fromCharCode(+c))).map(x => x.replace(/^(?:[-•*]+|\d+[.)])\s*/, '').trim()).filter(Boolean);
  const first = lines[0];
  // دونقطه‌ای که بین دو رقم نیست (۱۰:۳۰ ساعت است، نه سرِ لیست)
  let head = '', items = [];
  let ci = -1;
  for (let i = 0; i < first.length; i++) {
    const c = first[i];
    if (c !== ':' && c !== '：') continue;
    if (/[\d۰-۹]/.test(first[i - 1] || '') && /[\d۰-۹]/.test(first[i + 1] || '')) continue;
    ci = i; break;
  }
  if (ci > 0 && first.slice(0, ci).trim()) {
    head = first.slice(0, ci).trim();
    items = splitItems(first.slice(ci + 1)).concat(...lines.slice(1).map(splitItems));
  }
  if (!head) {
    const shop = /^((?:لیست\s*)?خرید(?:\s*(?:از|برای)\s+[^\s،,]+)?)\s*(.*)$/.exec(first);
    if (shop && /[،,]/.test(shop[2])) { head = shop[1].trim(); items = splitItems(shop[2]).concat(...lines.slice(1).map(splitItems)); }
    else if (shop && lines.length > 1) { head = first; items = lines.slice(1).flatMap(splitItems); }
  }
  if (!head && mode === 'list' && lines.length > 1) { head = first; items = lines.slice(1).flatMap(splitItems); }
  // یک خط با فقط یک مورد («یادداشت: به علی بگو») لیست نیست
  if (!head || _quickTodoNameField({ label: head }) || !items.length || (lines.length === 1 && items.length < 2)) return null;
  return { head, items: items.map(x => x.slice(0, 200)).slice(0, 40) };
}

// نیم‌فاصله‌ی متن اصلی در عنوان برمی‌گردد («پیش فاکتور» ← «پیش‌فاکتور»)؛ پارسر روی متن بدون نیم‌فاصله کار می‌کند.
function _quickTodoRestoreZwnj(title, raw) {
  let out = String(title || '');
  const words = String(raw || '').match(/[\u0600-\u06FF]+(?:\u200c[\u0600-\u06FF]+)+/g);
  if (!words) return out;
  [...new Set(words)].sort((a, b) => b.length - a.length).forEach(w => {
    const plain = w.replace(/\u200c/g, ' ');
    if (out.includes(plain)) out = out.split(plain).join(w);
  });
  return out;
}

function _parseQuickTodos(text, defaults) {
  const items = _parseQuickTodosInner(text, defaults);
  items.forEach(it => { it.title = _quickTodoRestoreZwnj(it.title, text); });
  return items;
}
function _parseQuickTodosInner(text, defaults) {
  const list = _quickTodoListSplit(text, defaults && defaults.listMode);
  if (list) {
    const item = _parseQuickTodoChunk(_quickTodoBareHourRewrite(_normalizeQuickTodoText(list.head)), defaults || {});
    if (item) {
      item.raw = list.head;
      item.qIndex = 0;
      item.subtasks = list.items;
      return [item];
    }
  }
  const seen = new Set();
  // «هر خط یک کار»: داخل خط دیگر جدا نمی‌شود.
  return _splitQuickTodoChunks(text, !!defaults && defaults.listMode === 'lines')
    .map(chunk => {
      const item = _parseQuickTodoChunk(chunk, defaults || {});
      if (item) item.raw = chunk; // متن همین کار، برای پر کردن فرم همین نفر
      return item;
    })
    .filter(item => {
      if (!item) return false;
      const key = _quickTodoItemKey(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((item, i) => { item.qIndex = i; return item; });
}

function _todoSameAssigneeId(t, assigneeId) {
  const raw = String(assigneeId || '');
  const id = raw === '__owner__' ? '' : raw;
  const todoId = String(t?.assignee_id || t?.staff_id || '');
  if (id) return todoId === id;
  return !todoId && !String(t?.assignee_email || '').trim();
}

function _quickTodoRange(time, durationMin) {
  const start = _quickTodoMinutes(time);
  if (start == null) return null;
  const dur = Math.max(5, Number(durationMin) || 30);
  return { start, end: start + dur };
}

function _todoConflictHtml(c) {
  const label = c.other?.title || 'کار ثبت‌شده';
  const where = c.fromBatch ? ' در همین متن' : '';
  if (c.kind === 'overlap') return `<div class="todo-quick-warn is-overlap">تداخل با «${escapeHtml(label)}»${where}</div>`;
  if (c.kind === 'travel') return `<div class="todo-quick-warn is-near">🚗 تا «${escapeHtml(label)}»${where} ${c.gap ? 'فقط ' + fa(c.gap) + ' دقیقه فاصله است' : 'هیچ فاصله‌ای نیست'}؛ رفت‌وآمد ${c.estimated ? 'به تخمین ' : ''}${fa(c.need)} دقیقه</div>`;
  return `<div class="todo-quick-warn is-near">نزدیک به «${escapeHtml(label)}»${where} (${fa(c.gap)} دقیقه فاصله)</div>`;
}
// ── همان هشدارها در «ویرایش کار»: تاریخ، ساعت، مدت، آدرس و مسئولِ همین لحظه‌ی پنجره ──
let _todoEditConflictsTimer = 0;
function _todoEditConflictsSoon() {
  if (!document.getElementById('todo-edit-conflicts')) return;
  clearTimeout(_todoEditConflictsTimer);
  _todoEditConflictsTimer = setTimeout(_todoEditConflictsRefresh, 250);
}
function _todoEditConflictsRefresh() {
  const box = typeof document !== 'undefined' ? document.getElementById('todo-edit-conflicts') : null;
  if (!box) return;
  const val = id => String(document.getElementById(id)?.value || '').trim();
  const form = window._todoFormDraft?.form;
  const values = form ? _todoFormReadDom().values : {};
  const placeField = (form?.fields || []).find(f => f.type === 'location' && values[f.id]);
  const item = { selfId: box.dataset.id, dateJalali: val('todo-date'), time: val('todo-time'), durationMin: _quickTodoBoxMinutes(),
    place: placeField ? values[placeField.id] : '' };
  let html = '';
  if (item.time && _jalaliKey(item.dateJalali) >= _jalaliKey(_todayJalaliStr())) {
    const who = val('todo-assignee');
    const conflicts = _quickTodoConflicts(item, { assigneeId: who });
    const slots = conflicts.some(c => c.kind !== 'near') ? _tpQuickNearestFree(item, [], who) : [];
    html = conflicts.map(_todoConflictHtml).join('')
      + (slots.length ? `<div class="tq-slots">ساعت آزاد نزدیک: ${slots.map(t => `<button type="button" class="tq-slot" dir="ltr" onclick="_todoEditUseSlot('${t}')">${t}</button>`).join('')}</div>` : '')
      + _tpTravelControlHtml(item, [], who);
  }
  if (box._html !== html) { box.innerHTML = html; box._html = html; }
}
function _todoEditUseSlot(time) {
  const input = document.getElementById('todo-time');
  if (!input) return;
  input.value = time;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  _todoEditConflictsRefresh();
}

// ── مسیر تا نوبت: مبدا + زمان با ترافیک + ساعت حرکت (۱۴۰۵/۱۰/۰۴) ──
// مقصد = آدرس فرم. مبدا خودکار: نوبت قبلی همان روز، وگرنه «محل ثابت». سرور زمان را حساب می‌کند (backend/utils/travelTime.js).
// روی کار: t.travel = { from, from_kind, from_label, min, km, source, from_ll, to_ll, at }؛ ساعت حرکت ذخیره نمی‌شود و از ساعت کار حساب می‌شود.
function _tpTravelBaseKey() {
  return 'tp_travel_base_' + (_sbUser?.id || '') + '_' + (_todoActiveOwnerId() || '');
}
function _tpTravelBase() {
  try { return localStorage.getItem(_tpTravelBaseKey()) || ''; } catch (_) { return ''; }
}
// ── ساعت شلوغی: فقط روی تخمین بی‌ترافیک اثر دارد؛ جواب گوگل خودش ترافیک دارد ──
// پیش‌فرض غروب امارات. فقط همان بخشی از راه که در ساعت شلوغی می‌افتد بیشتر می‌شود.
const _TP_RUSH_DEFAULT = { from: 17, to: 20, pct: 50 };
function _tpRushKey() {
  return 'tp_travel_rush_' + (_sbUser?.id || '') + '_' + (_todoActiveOwnerId() || '');
}
function _tpRush() {
  try {
    const v = JSON.parse(localStorage.getItem(_tpRushKey()) || 'null');
    if (v && [v.from, v.to, v.pct].every(Number.isInteger) && v.from >= 0 && v.to <= 24 && v.pct >= 0 && v.pct <= 200) return v;
  } catch (_) {}
  return _TP_RUSH_DEFAULT;
}
// ── یادگیری از زمان واقعی: هستی زمان گوگل‌مپ را می‌نویسد (t.travel.actual) و همراه خود کار بین همه دستگاه‌ها می‌رود ──
// همان مسیر در همان وضعیت (شلوغ/خلوت) ← همان زمان. مسیرهای دیگر ← وقتی دست‌کم ۳ نمونه باشد، میانه‌ی نسبت واقعی به تخمین.
function _tpTravelNear(a, b) {
  return Array.isArray(a) && Array.isArray(b) && Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01;
}
function _tpTravelLearned(value, busy) {
  const rows = (_db.todos || []).map(t => t && t.travel).filter(v => v && v.actual > 0 && v.est > 0 && !!v.rush === busy)
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  const same = rows.find(v => (_tpTravelNear(v.from_ll, value.from_ll) && _tpTravelNear(v.to_ll, value.to_ll))
    || (_tpTravelNear(v.from_ll, value.to_ll) && _tpTravelNear(v.to_ll, value.from_ll)));
  if (same) return { min: same.actual, learned: 'route' };
  const ratios = rows.slice(0, 20).map(v => v.actual / v.est).sort((a, b) => a - b);
  if (ratios.length < 3) return null;
  return { factor: Math.min(2, Math.max(0.6, ratios[Math.floor(ratios.length / 2)])), learned: 'habit' };
}
// est = تخمین پیش از یادگیری؛ min = عددی که به کار می‌رود
function _tpTravelAdjust(value, time, rush = _tpRush()) {
  const base = _tpTravelRushMin(value, time, rush);
  if (value.source === 'google' || !base.min) return base;
  const out = { ...base, est: base.min, learned: '' };
  if (value.actual > 0) return { ...out, min: value.actual };
  const known = _tpTravelLearned(value, base.rush);
  if (!known) return out;
  return { ...out, learned: known.learned, min: known.min || Math.max(5, Math.ceil(base.min * known.factor / 5) * 5) };
}
function _tpTravelActual(text) {
  const d = window._tpTravelDraft;
  const ctx = _tpTravelContext();
  if (!d?.result || !ctx) return;
  const n = _todoFormDurationValue(text, 'دقیقه');
  const { actual, ...rest } = d.result;
  d.result = _tpTravelAdjust(n ? { ...rest, actual: n } : rest, ctx.time);
  _tpTravelRemember(_tpTravelFrom(ctx).from, ctx.to, d.result.min);
  document.getElementById('tp-travel-actual')?.blur();
  _tpTravelRefresh();
  _updateQuickTodoPreview();
  _todoEditConflictsRefresh();
}
function _tpTravelRushMin(value, time, rush) {
  const raw = Number(value.raw) || Number(value.min);
  const clean = { ...value, min: raw, raw, rush: false };
  const at = _quickTodoMinutes(time);
  if (value.source === 'google' || at == null || !raw || !rush.pct || rush.from >= rush.to) return clean;
  let busy = 0;
  // شب قبل هم: نوبت ۰۰:۳۰ راهش از شب قبل شروع می‌شود
  for (const day of [0, -1440]) busy += Math.max(0, Math.min(at, day + rush.to * 60) - Math.max(at - raw, day + rush.from * 60));
  if (!busy) return clean;
  return { ...clean, min: Math.ceil((raw + busy * rush.pct / 100) / 5) * 5, rush: true };
}
function _tpRushHtml() {
  const rush = _tpRush();
  const hours = (sel, from) => Array.from({ length: 24 }, (_, i) => i + from).map(h => `<option value="${h}" ${h === sel ? 'selected' : ''}>${fa(h)}</option>`).join('');
  return `<div id="tp-travel-fix" class="tp-travel-row tp-travel-fix" hidden><label for="tp-travel-actual">زمان گوگل‌مپ فرق دارد؟</label>
            <input class="form-input" id="tp-travel-actual" type="text" inputmode="numeric" data-num placeholder="دقیقه" onchange="_tpTravelActual(this.value)"></div>
          <details id="tp-travel-rush" class="tp-travel-rush" hidden><summary id="tp-travel-rush-sum"></summary>
            <div class="tp-travel-row">از <select class="form-input" id="tp-travel-rush-from" aria-label="شروع شلوغی" onchange="_tpRushChanged()">${hours(rush.from, 0)}</select>
              تا <select class="form-input" id="tp-travel-rush-to" aria-label="پایان شلوغی" onchange="_tpRushChanged()">${hours(rush.to, 1)}</select>
              <select class="form-input" id="tp-travel-rush-pct" aria-label="چقدر بیشتر" onchange="_tpRushChanged()">${[0, 25, 50, 75, 100, 150].map(n => `<option value="${n}" ${n === rush.pct ? 'selected' : ''}>${n ? '٪' + fa(n) + ' بیشتر' : 'حساب نشود'}</option>`).join('')}</select></div>
          </details>`;
}
function _tpRushSummary() {
  const rush = _tpRush();
  return !rush.pct ? 'ساعت شلوغی حساب نمی‌شود' : rush.from >= rush.to ? 'پایان شلوغی باید بعد از شروعش باشد'
    : `ساعت شلوغی: ${fa(rush.from)} تا ${fa(rush.to)}، ٪${fa(rush.pct)} بیشتر`;
}
function _tpRushChanged() {
  const num = id => Number(document.getElementById('tp-travel-rush-' + id)?.value);
  try { localStorage.setItem(_tpRushKey(), JSON.stringify({ from: num('from'), to: num('to'), pct: num('pct') })); } catch (_) {}
  const d = window._tpTravelDraft;
  const ctx = _tpTravelContext();
  if (d?.result && ctx) {
    d.result = _tpTravelAdjust(d.result, ctx.time);
    _tpTravelRemember(_tpTravelFrom(ctx).from, ctx.to, d.result.min);
  }
  _tpTravelRefresh();
  _updateQuickTodoPreview();
  _todoEditConflictsRefresh();
}
function _tpTravelBoxHtml() {
  return `<div id="tp-travel-box" class="tp-travel-box" hidden>
          <div class="tp-travel-row"><label class="form-label" for="tp-travel-from">🚗 مبدا</label><select class="form-input" id="tp-travel-from" onchange="_tpTravelPickFrom(this.value)"></select></div>
          <input class="form-input" id="tp-travel-text" type="text" hidden placeholder="لینک گوگل‌مپ یا آدرس مبدا" aria-label="آدرس مبدا" onchange="_tpTravelText(this.value)">
          <div id="tp-travel-result" class="tp-travel-result" aria-live="polite"></div>
          ${_tpRushHtml()}
        </div>`;
}
function _tpTravelInit(t) {
  const saved = t?.travel || null;
  window._tpTravelDraft = { selfId: t?.id ?? null, kind: saved?.from_kind || '', custom: saved?.from_kind === 'custom' ? saved.from : '',
    key: '', result: null, error: '', busy: false };
  if (saved?.from && saved.min > 0) {
    const d = window._tpTravelDraft;
    d.key = _tpTravelReqKey(saved.from, _todoFormLocation(t), _todoScheduledDate(t) || t.date_jalali, t.time);
    d.result = { ...saved };
    _tpTravelRemember(saved.from, _todoFormLocation(t), saved.min);
  }
  _tpTravelRefresh();
}
function _tpTravelReqKey(from, to, date, time) {
  return JSON.stringify([from, to, _jalaliKey(date || ''), time || '']);
}
// وضعیت همین لحظه‌ی پنجره؛ در متن سریع فقط وقتی یک کار است
function _tpTravelContext() {
  const val = id => String(document.getElementById(id)?.value || '').trim();
  const form = window._todoFormDraft?.form;
  const values = form ? _todoFormReadDom().values : {};
  const field = (form?.fields || []).find(f => f.type === 'location' && values[f.id]);
  const ctx = { to: field ? values[field.id] : '', date: val('todo-date'), time: val('todo-time'), who: val('todo-assignee') };
  if (val('todo-quick')) {
    const live = window._tpQuickLive || [];
    if (live.length !== 1) return null;
    Object.assign(ctx, { date: live[0].dateJalali, time: live[0].time, to: live[0].place || ctx.to });
  }
  return ctx.to && ctx.time && ctx.date ? ctx : null;
}
function _tpTravelPrev(ctx) {
  const at = _quickTodoMinutes(ctx.time);
  const selfId = window._tpTravelDraft?.selfId;
  return (_quickTodoSchedule(ctx.who).byDate.get(_jalaliKey(ctx.date)) || [])
    .filter(t => (selfId == null || String(t.id) !== String(selfId)) && _todoFormLocation(t) && _quickTodoMinutes(t.time) < at)
    .sort((a, b) => _quickTodoMinutes(b.time) - _quickTodoMinutes(a.time))[0] || null;
}
function _tpTravelFrom(ctx) {
  const d = window._tpTravelDraft;
  const prev = _tpTravelPrev(ctx);
  const kind = d.kind === 'prev' && !prev ? 'base' : (d.kind || (prev ? 'prev' : 'base'));
  return { kind, prev, from: kind === 'prev' ? _todoFormLocation(prev) : kind === 'custom' ? d.custom : _tpTravelBase(),
    label: kind === 'prev' ? (prev.title || 'نوبت قبلی') : kind === 'custom' ? 'جای دیگر' : 'محل ثابت' };
}
let _tpTravelTimer = 0;
function _tpTravelRefresh() {
  const box = typeof document !== 'undefined' ? document.getElementById('tp-travel-box') : null;
  const d = window._tpTravelDraft;
  if (!box || !d) return;
  const ctx = _tpTravelContext();
  box.hidden = !ctx;
  if (!ctx) { clearTimeout(_tpTravelTimer); return; }
  const src = _tpTravelFrom(ctx);
  const select = document.getElementById('tp-travel-from');
  const opts = (src.prev ? `<option value="prev">نوبت قبلی: ${escapeHtml(String(src.prev.title || '').slice(0, 30))}</option>` : '')
    + '<option value="base">محل ثابت (خانه یا سالن)</option><option value="custom">جای دیگر</option>';
  if (select._html !== opts) { select.innerHTML = opts; select._html = opts; }
  select.value = src.kind;
  const input = document.getElementById('tp-travel-text');
  input.hidden = src.kind === 'prev';
  if (document.activeElement !== input) input.value = src.kind === 'prev' ? '' : src.from;
  const key = _tpTravelReqKey(src.from, ctx.to, ctx.date, ctx.time);
  if (src.from && key !== d.key) {
    Object.assign(d, { key, result: null, error: '', busy: true });
    clearTimeout(_tpTravelTimer);
    _tpTravelTimer = setTimeout(() => { void _tpTravelAsk(src, ctx, key); }, 900);
  }
  const out = document.getElementById('tp-travel-result');
  const res = d.result;
  const rushBox = document.getElementById('tp-travel-rush');
  rushBox.hidden = !res || res.source === 'google' || !!d.error || d.busy;
  document.getElementById('tp-travel-fix').hidden = rushBox.hidden;
  const actual = document.getElementById('tp-travel-actual');
  if (document.activeElement !== actual) actual.value = res?.actual || '';
  document.getElementById('tp-travel-rush-sum').textContent = _tpRushSummary();
  out.innerHTML = !src.from ? 'مبدا را یک بار بنویس؛ برای نوبت‌های بعدی یادش می‌ماند.'
    : d.busy ? 'در حال محاسبه‌ی مسیر…'
    : d.error ? `<span class="is-bad">${escapeHtml(d.error)}</span> <button type="button" class="tq-slot" onclick="_tpTravelRetry()">دوباره</button>`
    : res ? `<b>حرکت ${escapeHtml(_tpTravelLeave(ctx.time, res.min))}</b> · ${fa(res.min)} دقیقه${res.km ? ' · ' + fa(res.km) + ' کیلومتر' : ''} · ${res.source === 'google' ? 'با ترافیک آن ساعت' : res.actual ? 'زمان ثبت‌شده' : res.learned === 'route' ? 'زمان ثبت‌شده‌ی قبلی' : `تخمین${res.learned ? ' اصلاح‌شده' : ''}${res.rush ? ' با شلوغی' : ''}`}${_tpTravelMapLink({ ...res, from: src.from }, ctx.to)}` : '';
}
function _tpTravelLeave(time, min) {
  const at = _quickTodoMinutes(time);
  return at == null ? '' : _tpHm(((at - min) % 1440 + 1440) % 1440);
}
function _tpTravelMapLink(travel, to) {
  const point = (ll, text) => (Array.isArray(ll) ? ll.join(',') : /https?:/i.test(text || '') ? '' : text || '');
  const a = point(travel.from_ll, travel.from), b = point(travel.to_ll, to);
  if (!a || !b) return '';
  const href = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=' + encodeURIComponent(a) + '&destination=' + encodeURIComponent(b);
  return ` · <a href="${escapeHtml(href)}" target="_blank" rel="noopener">نقشه</a>`;
}
const _TP_TRAVEL_ERRORS = {
  origin_unknown: 'مکان دقیق مبدا پیدا نشد؛ لینک گوگل‌مپ آن را بگذار.',
  destination_unknown: 'مکان دقیق مقصد پیدا نشد؛ لینک گوگل‌مپ آن را بگذار.',
  no_route: 'مسیر ماشین‌رو بین این دو پیدا نشد.',
  map_unreachable: 'سرور الان به لینک نقشه نرسید.',
  travel_daily_limit: 'سقف محاسبه‌ی امروز پر شده؛ فردا دوباره کار می‌کند.',
};
async function _tpTravelFetch(from, to, arriveMs) {
  try {
    const res = await _apiFetch('/api/travel/estimate', { method: 'POST', body: JSON.stringify({ from, to, ...(arriveMs ? { arrive_at: new Date(arriveMs).toISOString() } : {}) }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { error: _TP_TRAVEL_ERRORS[json.error] || 'الان محاسبه نشد؛ اینترنت را ببین.' };
    return { value: { min: Math.max(1, Number(json.min) || 1), km: Number(json.km) || 0, source: json.source === 'google' ? 'google' : 'estimate',
      from_ll: json.from_ll || null, to_ll: json.to_ll || null, at: new Date().toISOString() } };
  } catch (_) { return { error: 'الان محاسبه نشد؛ اینترنت را ببین.' }; }
}
function _tpTravelWhen(date, time) {
  const m = _quickTodoMinutes(time);
  if (m == null || !_jalaliKey(date)) return 0;
  return _zonedWallTimeToLocalDate(...jalaliToGregorian(..._jalaliParse(date)), Math.floor(m / 60), m % 60).getTime();
}
async function _tpTravelAsk(src, ctx, key) {
  const { value, error } = await _tpTravelFetch(src.from, ctx.to, _tpTravelWhen(ctx.date, ctx.time));
  const d = window._tpTravelDraft;
  if (!d || d.key !== key) return; // کاربر وسط محاسبه چیزی را عوض کرده
  const result = value ? _tpTravelAdjust(value, ctx.time) : null;
  Object.assign(d, { busy: false, error: error || '', result });
  if (result) _tpTravelRemember(src.from, ctx.to, result.min);
  _tpTravelRefresh();
  _updateQuickTodoPreview();
  _todoEditConflictsRefresh();
}
function _tpTravelRetry() {
  if (window._tpTravelDraft) window._tpTravelDraft.key = '';
  _tpTravelRefresh();
}
function _tpTravelPickFrom(kind) {
  const d = window._tpTravelDraft;
  if (!d) return;
  d.kind = kind;
  _tpTravelRefresh();
  const input = document.getElementById('tp-travel-text');
  if (input && !input.hidden && !input.value) input.focus();
}
function _tpTravelText(value) {
  const d = window._tpTravelDraft;
  if (!d) return;
  const text = String(value || '').trim().slice(0, 1000);
  if (document.getElementById('tp-travel-from')?.value === 'custom') d.custom = text;
  else try { localStorage.setItem(_tpTravelBaseKey(), text); } catch (_) {}
  document.getElementById('tp-travel-text')?.blur();
  _tpTravelRefresh();
}
// هنگام ذخیره (از _todoFormApply): فقط نتیجه‌ای که مال همین مقصد، تاریخ و ساعت است روی کار می‌ماند
function _tpTravelApply(t) {
  if (typeof document === 'undefined' || !document.getElementById('tp-travel-box') || !window._tpTravelDraft) return;
  if (String(document.getElementById('todo-quick')?.value || '').trim() && window._tpQuickItemCount !== 1) return;
  const to = _todoFormLocation(t);
  const date = _todoScheduledDate(t) || t.date_jalali;
  if (!to || !t.time) { delete t.travel; return; }
  const src = _tpTravelFrom({ to, date, time: t.time, who: String(document.getElementById('todo-assignee')?.value || '') });
  if (!src.from) { delete t.travel; return; }
  const d = window._tpTravelDraft;
  const fits = d.result && d.key === _tpTravelReqKey(src.from, to, date, t.time);
  const { min, raw, rush, est, actual, km, source, from_ll, to_ll, at } = fits ? d.result : {};
  t.travel = { from: src.from, from_kind: src.kind, from_label: src.label, ...(fits ? { min, ...(est ? { raw, est } : {}), ...(rush ? { rush } : {}), ...(actual ? { actual } : {}), km, source, from_ll, to_ll, at } : {}) };
}
// ── روی کارت کار: ساعت حرکت و «ترافیک الان» ──
function _tpTravelChipHtml(t) {
  if (!t || t.done || !t.time || !t.form) return '';
  const to = _todoFormLocation(t);
  if (!to) return '';
  const map = _tpTravelCardMap(t, to);
  if (!t.travel?.from) return map;
  const live = window._tpTravelLive?.[t.id];
  const min = live?.min || t.travel.min;
  const text = min ? `🚗 حرکت ${escapeHtml(_tpTravelLeave(t.time, min))} · ${fa(min)} دقیقه${live?.now ? ' (ترافیک الان)' : ''}` : '🚗 محاسبه‌ی مسیر';
  // تخمین با زدن دوباره عوض نمی‌شود؛ ترافیک واقعی‌اش در دکمه‌ی نقشه است
  if (min && (live?.source || t.travel.source) !== 'google') return `<span class="tp-travel-chip is-text">${text}</span>${map}`;
  _tpTravelAutoSoon(t);
  return `<button type="button" class="tp-travel-chip" onclick="event.stopPropagation();_tpTravelCheckNow(${Number(t.id)})" title="برای دیدن ترافیک الان بزن">${text}</button>${map}`;
}
// گوگل‌مپ با ترافیک همان لحظه. امروز مبدا نوشته نمی‌شود تا از جایی که گوشی الان هست حساب کند
function _tpTravelCardMap(t, to) {
  const day = _jalaliKey(_todoScheduledDate(t) || t.date_jalali);
  const today = _jalaliKey(_todayJalaliStr());
  if (day < today) return '';
  const ll = t.travel?.to_ll;
  const loc = _tpSplitLoc(to);
  const dest = Array.isArray(ll) ? ll.join(',') : (_tpPlaceCoords(to)?.join(',') || (loc.url ? '' : loc.text));
  const from = t.travel?.from_ll;
  const href = dest ? 'https://www.google.com/maps/dir/?api=1&travelmode=driving' + (day > today && Array.isArray(from) ? '&origin=' + encodeURIComponent(from.join(',')) : '') + '&destination=' + encodeURIComponent(dest) : loc.url;
  return /^https?:\/\//i.test(href) ? `<a class="tp-travel-chip" href="${escapeHtml(href)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="مسیر و ترافیک در نقشه">🗺 ترافیک مسیر</a>` : '';
}
// تا سه ساعت مانده به نوبت، ترافیک خودش هر ۲۰ دقیقه یک بار تازه می‌شود (فقط نمایش؛ کار ذخیره نمی‌شود)
let _tpTravelAutoTimer = 0;
const _tpTravelAutoAt = {};
function _tpTravelAutoSoon(t) {
  if (t.travel.source !== 'google') return;
  const left = _tpTravelWhen(_todoScheduledDate(t) || t.date_jalali, t.time) - Date.now();
  if (left < 0 || left > 3 * 3600000 || Date.now() - (_tpTravelAutoAt[t.id] || 0) < 20 * 60000) return;
  _tpTravelAutoAt[t.id] = Date.now();
  clearTimeout(_tpTravelAutoTimer);
  const id = t.id;
  _tpTravelAutoTimer = setTimeout(() => { void _tpTravelCheckNow(id, true); }, 1500);
}
async function _tpTravelCheckNow(id, quiet = false) {
  const t = (_db.todos || []).find(x => String(x.id) === String(id));
  if (!t?.travel?.from) return;
  const to = _todoFormLocation(t);
  const when = _tpTravelWhen(_todoScheduledDate(t) || t.date_jalali, t.time);
  const near = when - Date.now() < 3 * 3600000;
  if (!quiet) showToast('در حال گرفتن وضعیت مسیر…', '');
  const point = (ll, text) => (Array.isArray(ll) ? ll.join(',') : text);
  const { value, error } = await _tpTravelFetch(point(t.travel.from_ll, t.travel.from), point(t.travel.to_ll, to), near ? 0 : when);
  if (error) { if (!quiet) showToast(error, 'error'); return; }
  (window._tpTravelLive = window._tpTravelLive || {})[t.id] = { ..._tpTravelAdjust(value, t.time), now: near && value.source === 'google' };
  Object.assign(value, window._tpTravelLive[t.id]);
  _tpTravelRemember(t.travel.from, to, value.min);
  if (!quiet) {
    const text = `${value.source === 'google' ? (near ? 'با ترافیک الان ' : 'با ترافیک آن ساعت ') : 'به تخمین '}${fa(value.min)} دقیقه؛ ساعت ${_tpTravelLeave(t.time, value.min)} حرکت کن`;
    if (typeof _tpLongToast === 'function') _tpLongToast(text, 'success'); else showToast(text, 'success');
  }
  _tpTodoRerender();
}

// ── هشدار رفت‌وآمد (۱۴۰۵/۱۰/۰۴) ──
// بین دو کار با آدرس متفاوت باید وقت رفت‌وآمد باشد. اگر هر دو لینک مختصات داشته باشند تخمین از فاصله‌ی مستقیم،
// وگرنه (لینک کوتاه یا متن) عددی که کاربر روی همین دستگاه انتخاب کرده. سرویس نقشه صدا زده نمی‌شود.
const _TP_TRAVEL_DEFAULT = 45;
function _tpTravelKey() {
  return 'tp_travel_min' + (typeof _sbUser !== 'undefined' && _sbUser?.id ? '_' + _sbUser.id : '');
}
function _tpTravelMin() {
  let raw = null;
  try { raw = localStorage.getItem(_tpTravelKey()); } catch (_) {}
  const n = raw == null ? NaN : Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 240 ? n : _TP_TRAVEL_DEFAULT;
}
function _tpSetTravelMin(value) {
  try { localStorage.setItem(_tpTravelKey(), String(Number(value) || 0)); } catch (_) {}
  _updateQuickTodoPreview();
  _todoEditConflictsRefresh();
}
function _tpPlaceCoords(place) {
  let v = String(place || '');
  try { v = decodeURIComponent(v); } catch (_) {}
  v = enDigits(v);
  const num = '(-?\\d{1,3}\\.\\d{3,})';
  const m = v.match(new RegExp('!3d' + num + '!4d' + num)) || v.match(new RegExp(num + '\\s*[,،|]\\s*' + num));
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}
function _tpSamePlace(a, b) {
  const split = v => {
    const s = enDigits(String(v || '').trim());
    const url = (s.match(/https?:\/\/\S+/i) || [''])[0];
    const text = s.replace(url, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200c،,.\-–]+/g, ' ').trim().toLowerCase();
    return { text, url: url.replace(/[?&](?:g_st|entry|utm_\w+|hl)=[^&]*/g, '').replace(/\/+$/, '') };
  };
  const x = split(a), y = split(b);
  return (!!x.url && x.url === y.url) || (!!x.text && x.text === y.text && !(x.url && y.url));
}
// زمانی که سرور برای همین دو آدرس داده (این نشست یا ذخیره‌شده روی کارها)
function _tpTravelKnown(a, b) {
  const pairs = typeof window !== 'undefined' ? window._tpTravelPairs : null;
  return pairs ? (pairs[a + '|' + b] || pairs[b + '|' + a] || 0) : 0;
}
function _tpTravelRemember(from, to, min) {
  if (!from || !to || !(min > 0)) return;
  (window._tpTravelPairs = window._tpTravelPairs || {})[from + '|' + to] = min;
}
// { need, estimated } یا null وقتی آدرس یکی از دو کار معلوم نیست، یکی هستند یا هشدار خاموش است
function _tpTravelNeed(a, b) {
  const base = _tpTravelMin();
  if (!a || !b || !base) return null;
  const known = _tpTravelKnown(a, b);
  if (known) return { need: known, estimated: false };
  const p = _tpPlaceCoords(a), q = _tpPlaceCoords(b);
  if (p && q) {
    const rad = d => d * Math.PI / 180;
    const h = Math.sin(rad(q[0] - p[0]) / 2) ** 2 + Math.cos(rad(p[0])) * Math.cos(rad(q[0])) * Math.sin(rad(q[1] - p[1]) / 2) ** 2;
    const km = 12742 * Math.asin(Math.sqrt(h));
    if (km < 0.3) return null;
    // همان فرمول estimate در backend/utils/travelTime.js
    return { need: Math.min(240, Math.ceil((km * 1.4 * 0.8 + 12) / 5) * 5), estimated: true };
  }
  return _tpSamePlace(a, b) ? null : { need: base, estimated: false };
}
// انتخاب فاصله وقتی دیده می‌شود که همان روز کار دیگری با آدرس متفاوت باشد؛ حتی خاموش، تا بشود دوباره روشنش کرد
function _tpTravelControlHtml(item, others, assigneeId) {
  if (!item?.time || !item.place) return '';
  const key = _jalaliKey(item.dateJalali);
  const places = (_quickTodoSchedule(assigneeId || '').byDate.get(key) || [])
    .filter(t => item.selfId == null || String(t.id) !== String(item.selfId)).map(t => _todoFormLocation(t))
    .concat((others || []).filter(o => o.time && _jalaliKey(o.dateJalali) === key).map(o => o.place));
  if (!places.some(p => p && !_tpSamePlace(p, item.place))) return '';
  const cur = _tpTravelMin();
  const opts = [...new Set([0, 15, 30, 45, 60, 90, 120, cur])].sort((a, b) => a - b);
  return `<label class="tq-travel">🚗 وقت رفت‌وآمد بین دو آدرس <select onchange="_tpSetTravelMin(this.value)">${opts.map(n => `<option value="${n}" ${n === cur ? 'selected' : ''}>${n ? fa(n) + ' دقیقه' : 'هشدار نده'}</option>`).join('')}</select></label>`;
}
function _quickTodoConflictAgainst(item, other, nearMin) {
  if (!item?.time || !other?.time) return null;
  if (_jalaliKey(item.dateJalali || item.date_jalali) !== _jalaliKey(other.dateJalali || other.scheduled_date || other.date_jalali || '')) return null;
  const a = _quickTodoRange(item.time, item.durationMin || item.duration_min);
  const b = _quickTodoRange(other.time, other.durationMin || other.duration_min);
  if (!a || !b) return null;
  const overlap = a.start < b.end && b.start < a.end;
  if (overlap) return { kind: 'overlap', other };
  const gap = a.start >= b.end ? a.start - b.end : b.start - a.end;
  const travel = _tpTravelNeed(item.place, other.place);
  if (travel && gap < travel.need) return { kind: 'travel', other, gap, ...travel };
  if (gap > 0 && gap <= (nearMin || _QUICK_TODO_NEAR_MIN)) return { kind: 'near', other, gap };
  return null;
}

let _quickTodoScheduleCache;
function _invalidateQuickTodoSchedule() {
  _quickTodoScheduleCache = null;
}
function _quickTodoSchedule(assigneeId) {
  const todos = _db.todos || [];
  const today = typeof _todayJalaliStr === 'function' ? _todayJalaliStr() : '';
  if (_quickTodoScheduleCache?.todos !== todos || _quickTodoScheduleCache.today !== today) {
    _quickTodoScheduleCache = { todos, today, byAssignee: new Map() };
  }
  const byAssignee = _quickTodoScheduleCache.byAssignee;
  if (!byAssignee.has(assigneeId)) {
    const byDate = new Map();
    for (const t of todos) {
      if (!t || t.done || t.archived || !t.time || !_todoSameAssigneeId(t, assigneeId)) continue;
      const date = _jalaliKey(_todoScheduledDate(t) || t.date_jalali);
      if (!byDate.has(date)) byDate.set(date, []);
      byDate.get(date).push(t);
    }
    byAssignee.set(assigneeId, { byDate, busy: new Map() });
  }
  return byAssignee.get(assigneeId);
}

function _quickTodoConflicts(item, opts) {
  const nearMin = opts?.nearMin ?? _QUICK_TODO_NEAR_MIN;
  const assigneeId = opts?.assigneeId || '';
  const extras = Array.isArray(opts?.extras) ? opts.extras : [];
  const existing = (_quickTodoSchedule(assigneeId).byDate.get(_jalaliKey(item.dateJalali)) || [])
    .filter(t => t.status !== 'deleted' && (item.selfId == null || String(t.id) !== String(item.selfId))); // selfId: کاری که خودش دارد ویرایش می‌شود
  const hits = [];
  existing.forEach(other => {
    const hit = _quickTodoConflictAgainst(item, {
      title: other.title,
      time: other.time,
      durationMin: _todoDurationMinutes(other) || 30,
      dateJalali: _todoScheduledDate(other) || other.date_jalali,
      place: typeof _todoFormLocation === 'function' ? _todoFormLocation(other) : '',
    }, nearMin);
    if (hit) hits.push(hit);
  });
  extras.forEach(other => {
    if (!other || other === item) return;
    const hit = _quickTodoConflictAgainst(item, other, nearMin);
    if (hit) hits.push({ ...hit, other, fromBatch: true });
  });
  return hits;
}

function _quickTodoScheduleDefault(kind) {
  const input = document.getElementById('todo-' + kind);
  return input?.dataset?.quickTodoDefault ?? input?.value ?? '';
}

function _renderQuickTodoTextSchedule(items) {
  const hint = document.getElementById('todo-quick-time-source');
  if (!hint) return;
  const first = items[0];
  const mixed = new Set(items.filter(item => item.dateExplicit).map(item => _jalaliKey(item.dateJalali))).size > 1;
  let fromText = false;
  for (const [kind, value] of [['date', first?.dateExplicit ? first.dateJalali : ''], ['time', first?.time || '']]) {
    const input = document.getElementById('todo-' + kind);
    if (!input || input.dataset.quickTodoManual || document.activeElement === input) continue;
    if (value && !mixed) {
      input.dataset.quickTodoDefault ??= input.value;
      input.value = value;
      fromText = true;
    } else if (input.dataset.quickTodoDefault != null) {
      input.value = input.dataset.quickTodoDefault;
      delete input.dataset.quickTodoDefault;
    }
  }
  hint.hidden = !mixed && !fromText;
  hint.textContent = mixed ? 'هر کار تاریخ خودش را دارد؛ در پیش‌نمایش ببین' : fromText ? 'از متن خوانده شد' : '';
}

// کادر «مدت (دقیقه)» پنجره. کاری که ساعتش در متن نیست (کادر ساعت، فرم، «ساعت آزاد») مدت ندارد و باید همین را بگیرد، نه ۳۰
function _quickTodoBoxMinutes() {
  const el = typeof document !== 'undefined' ? document.getElementById('todo-duration') : null;
  return _todoDurationMinutes(el?.dataset?.quickTodoDefault ?? el?.value ?? '30') || 30;
}
// مدتی که در خود متن آمده («۶۰ دقیقه»، «۱۰ تا ۱۲») حتی وقتی ساعت جدا انتخاب شده؛ وگرنه کادر مدت
function _quickTodoItemMinutes(item) {
  return Number(item?.durationText) || _quickTodoBoxMinutes();
}
// کادر و دکمه‌های مدت همان چیزی را نشان دهند که ذخیره می‌شود (فقط وقتی یک کار است و کاربر خودش مدت را نزده)
function _quickTodoShowDuration(live) {
  const input = document.getElementById('todo-duration');
  if (!input) return;
  window._tpQuickItemCount = live.length;
  const text = live.length === 1 ? String(live[0].durationText || '') : '';
  if (input.dataset.quickTodoManual && text && text !== input.dataset.quickTodoText) delete input.dataset.quickTodoManual;
  if (!input.dataset.quickTodoManual && document.activeElement !== input) {
    const min = live.length === 1 ? (live[0].time ? live[0].durationMin : Number(text)) : 0;
    const base = input.dataset.quickTodoDefault ?? input.value;
    if (min && String(min) !== base) {
      input.dataset.quickTodoDefault = base;
      input.value = String(min);
    } else if (input.dataset.quickTodoDefault != null) {
      input.value = base;
      delete input.dataset.quickTodoDefault;
    }
  }
  input.dataset.quickTodoText = text;
  _updateTodoEndPreview();
}
// ── ردیف «مدت» کنار تاریخ و ساعت (۱۴۰۵/۱۰/۰۴) ──
const _TODO_DURATION_CHIPS = [30, 60, 90, 120];
function _todoDurationRowHtml(value) {
  const cur = Number(value) || 30;
  return `<div class="todo-duration-row">
          <label class="form-label" for="todo-duration">مدت (دقیقه)</label>
          <div class="todo-duration-line">
            <input class="form-input" id="todo-duration" type="text" inputmode="decimal" data-num min="5" step="5" value="${cur}" onchange="_onTodoDurationChange()" oninput="_onTodoDurationChange()">
            ${_TODO_DURATION_CHIPS.map(n => `<button type="button" class="todo-duration-chip" data-min="${n}" aria-pressed="${n === cur}" onclick="_setTodoDuration(${n})">${fa(n)}</button>`).join('')}
          </div>
        </div>`;
}
function _onTodoDurationChange() {
  _updateTodoEndPreview();
  if (typeof _updateQuickTodoPreview === 'function') _updateQuickTodoPreview();
}
function _setTodoDuration(min) {
  const input = document.getElementById('todo-duration');
  if (!input) return;
  input.value = String(min);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  if (typeof _updateQuickTodoPreview === 'function') _updateQuickTodoPreview();
}
function _todoDurationChipsSync() {
  const cur = _todoDurationMinutes(document.getElementById('todo-duration')?.value);
  document.querySelectorAll('.todo-duration-chip').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.min) === cur)));
}
function _quickTodoDefaultsFromForm() {
  return {
    dateJalali: _quickTodoScheduleDefault('date').trim() || _todayJalaliStr(),
    durationMin: _quickTodoBoxMinutes(),
    category: ((document.getElementById('todo-repeat')?.value || 'none') !== 'none' && !window._tpQuickCat) ? 'routine' : (document.getElementById('todo-category')?.value || 'general'),
    assigneeId: document.getElementById('todo-assignee')?.value || '',
    listMode: window._tpQuickListMode || '',
  };
}

function _quickTodoItemKey(item) {
  return [item.title || '', item.dateJalali || '', item.time || ''].join('\t');
}

function _quickTodoExtrasStore() {
  return (window._quickTodoExtras = window._quickTodoExtras || {});
}

function _patchQuickTodoExtra(el) {
  const card = el?.closest?.('.todo-quick-hit');
  if (!card) return;
  const key = decodeURIComponent(card.dataset.qk || '');
  if (!key) return;
  const extras = _quickTodoExtrasStore();
  extras[key] = extras[key] || { open: true };
  extras[key].open = true;
  const field = el.dataset.field;
  if (field === 'durationMin' || field === 'remindMin') extras[key][field] = el.value === '' ? '' : Number(el.value);
  else extras[key][field] = el.value;
}

function _removeQuickTodoPreview(btn) {
  const card = btn?.closest?.('.todo-quick-hit');
  if (!card) return;
  const key = decodeURIComponent(card.dataset.qk || '');
  if (!key) return;
  const extras = _quickTodoExtrasStore();
  extras[key] = extras[key] || {};
  extras[key].deleted = true;
  extras[key].open = false;
  _updateQuickTodoPreview();
}

function _toggleQuickTodoExtra(btn) {
  const card = btn?.closest?.('.todo-quick-hit');
  if (!card) return;
  const key = decodeURIComponent(card.dataset.qk || '');
  const extras = _quickTodoExtrasStore();
  extras[key] = extras[key] || {};
  extras[key].open = !extras[key].open;
  _updateQuickTodoPreview();
}

function _mergeQuickTodoExtras(item) {
  const extra = _quickTodoExtrasStore()[_quickTodoItemKey(item)] || {};
  // ساعت/روزی که از «ساعت آزاد» برای کار اول انتخاب شده، با ادامه‌ی تایپ عنوان گم نمی‌شود
  const pick = item.qIndex === 0 && typeof window !== 'undefined' ? window._tpQuickPick : null;
  const time = extra.time != null && extra.time !== '' ? extra.time : (pick && pick.time) || item.time;
  const durationMin = extra.durationMin ? Number(extra.durationMin) : item.durationMin;
  const remindMin = extra.remindMin === '' || extra.remindMin == null ? null : Number(extra.remindMin);
  return {
    ...item,
    dateJalali: extra.dateJalali || (pick && pick.date) || item.dateJalali,
    time,
    durationMin: time ? (durationMin || _quickTodoItemMinutes(item)) : 0,
    ...(extra.durationMin ? { durationManual: true } : {}),
    note: extra.note || '',
    remindMin,
    extraOpen: !!extra.open,
    extraFilled: !!(extra.note || extra.time || (extra.remindMin !== '' && extra.remindMin != null)),
  };
}

function _collectQuickTodosForSave() {
  const fresh = _quickTodoPreviewTimer ? _updateQuickTodoPreview() : null;
  const defaults = _quickTodoDefaultsFromForm();
  const raw = document.getElementById('todo-quick')?.value || '';
  const items = (fresh || _parseQuickTodos(raw, defaults))
    .map(_mergeQuickTodoExtras)
    .filter(item => !(_quickTodoExtrasStore()[_quickTodoItemKey(item)] || {}).deleted);
  return _quickTodoApplyFormTitles(items, raw);
}

function _quickTodoRemindOptions(selected) {
  const opts = [
    ['', 'یادآوری فرم'],
    ['0', 'بدون یادآوری'],
    ['5', '۵ دقیقه قبل'],
    ['15', '۱۵ دقیقه قبل'],
    ['30', '۳۰ دقیقه قبل'],
    ['60', '۱ ساعت قبل'],
  ];
  const cur = selected == null || selected === '' ? '' : String(selected);
  return opts.map(([val, label]) => `<option value="${val}" ${cur === val ? 'selected' : ''}>${label}</option>`).join('');
}

// ── پر کردن خودکار «فرم کار» از متن سریع ─────────────────────────────────
// هر خطِ متن سریع یک نفر است و فرم مالِ خطی است که مکان‌نما روی آن است (_quickTodoSyncForm).
// فیلدی که کاربر خودش پر/ویرایش کرده هیچ‌وقت با حدس عوض نمی‌شود.
const _QUICK_TODO_PHONE_RE = /(?:\+98|0098|0)?9\d{2}[\s-]?\d{3}[\s-]?\d{4}(?!\d)/g;
const _QUICK_TODO_NAME_STOP = new Set( [
  ..._QUICK_TODO_MONTHS, ..._QUICK_TODO_GREGORIAN_MONTHS.flatMap(month => month.split('|')),
  'رزرو', 'تماس', 'جلسه', 'پیگیری', 'پیگیر', 'قرار', 'زنگ', 'کار', 'با', 'برای', 'از', 'به', 'در', 'را', 'رو',
  'الی', 'تا', 'ساعت', 'صبح', 'ظهر', 'عصر', 'شب', 'تاریخ', 'امروز', 'فردا', 'پس', 'هفته',
  'شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'ماه', 'سال',
  'شماره', 'موبایل', 'شهر', 'آدرس', 'خیابان', 'کوچه', 'تالار', 'محل', 'تعداد', 'مشتری', 'اتاق',
  'قرارداد', 'فاکتور', 'خرید', 'ارسال', 'ثبت', 'بفرست', 'بگیر', 'بزن', 'بذار', 'کن', 'کند', 'انجام', 'عروس', 'داماد', 'نفر', 'و',
]);
function _quickTodoNormPhone(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  const m = d.match(/9\d{9}$/);
  return m ? '0' + m[0] : '';
}
function _quickTodoFieldAliases(f) {
  const label = String(f.label || '').trim();
  const out = label ? [label] : [];
  if (/نام/.test(label)) out.push('نام');
  if (/اتاق/.test(label)) out.push('شماره اتاق', 'اتاق');
  if (/تعداد/.test(label)) out.push('تعداد');
  if (f.type === 'location' || /لوکیشن|آدرس|محل|مکان/.test(label)) out.push('لوکیشن', 'آدرس', 'محل', 'مکان');
  if (f.type === 'phone' || /تماس|موبایل|تلفن|همراه/.test(label)) out.push('شماره تماس', 'تلفن', 'موبایل', 'شماره');
  return [...new Set(out)].sort((a, b) => b.length - a.length);
}
function _quickTodoWordRe(word) {
  return new RegExp('(^|[^\\u0600-\\u06FF])' + String(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+') + '(?![\\u0600-\\u06FF])');
}
// حدس مقدار فیلدها از متن. خروجی: { [fieldId]: value }
function _quickTodoFormGuess(fields, rawText) {
  return _quickTodoFormGuessFull(fields, rawText).values;
}
const _QUICK_TODO_ADDR_WORDS = ['خیابان', 'خ', 'کوچه', 'بلوار', 'میدان', 'ساختمان', 'برج', 'مجتمع', 'پلاک', 'شهرک', 'بزرگراه', 'اتوبان', 'جاده', 'محله', 'بلوک', 'طبقه', 'کوی'];
const _QUICK_TODO_CITIES = ['تهران', 'کرج', 'مشهد', 'اصفهان', 'شیراز', 'تبریز', 'قم', 'اهواز', 'رشت', 'کرمان', 'یزد', 'ارومیه', 'همدان', 'قزوین', 'زنجان', 'اراک', 'ساری', 'گرگان', 'بابل', 'آمل', 'کیش', 'قشم', 'لواسان', 'شمال', 'دبی', 'استانبول', 'تفلیس', 'ایروان', 'آنتالیا', 'کرمانشاه', 'اردبیل', 'سنندج', 'بوشهر', 'بندرعباس', 'خرم‌آباد', 'سمنان', 'بیرجند', 'زاهدان', 'ایلام', 'یاسوج', 'شهرکرد', 'بجنورد', 'کاشان', 'شمیران', 'پردیس', 'دماوند', 'رامسر', 'نوشهر', 'چالوس', 'انزلی', 'لاهیجان', 'شارجه', 'ابوظبی', 'مسقط', 'دوحه'];
// فیلد «شهر»: برچسب‌هایی که شهر حساب می‌شوند
function _quickTodoIsCityField(f) { return /^\s*شهر\s*$|شهر محل|نام شهر/.test(String(f && f.label || '')) && (f.type === 'text' || !f.type); }
// آدرس بدون کلمه‌ی «لوکیشن/آدرس»: از اولین کلمه‌ی آدرسی (خیابان، کوچه، ساختمان…) — با شهرِ قبلش — تا اولین برچسب/ساعت/تاریخ/شماره تلفن
function _quickTodoFindAddress(text, stopRe) {
  const kw = new RegExp('(^|[^\\u0600-\\u06FF])(' + _QUICK_TODO_ADDR_WORDS.join('|') + ')(?![\\u0600-\\u06FF])');
  const m = text.match(kw);
  if (!m) return '';
  let start = m.index + m[1].length;
  const before = text.slice(0, start).trim().split(/\s+/);
  const prev = before[before.length - 1];
  if (prev && _QUICK_TODO_CITIES.includes(prev)) start = text.lastIndexOf(prev, start);
  const after = text.slice(m.index + m[0].length);
  const cut = after.search(stopRe);
  const raw = text.slice(start, m.index + m[0].length) + (cut >= 0 ? after.slice(0, cut) : after);
  return raw.replace(_QUICK_TODO_PHONE_RE, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 12).join(' ');
}
function _quickTodoNameField(field) {
  return (!field.type || field.type === 'text') && /^\s*نام(?:\s+و\s+نام\s+خانوادگی|\s+مشتری|\s+کامل)?\s*$/.test(String(field.label || ''));
}

function _quickTodoCustomerNameFromText(text) {
  const cue = text.match(/(?:^|[^\p{L}\p{M}])(?:(سرکار\s+خانم|آقای|خانم|آقا|جناب)(?=\s)|(?:نام(?:\s+و\s+نام\s+خانوادگی|\s+مشتری|\s+کامل)?\s*[:：]))\s*/u);
  if (!cue) return '';
  const tokens = (text.slice(cue.index + cue[0].length).match(/^[\p{Script=Arabic}\u200c]+(?:\s+[\p{Script=Arabic}\u200c]+){0,2}/u)?.[0] || '').split(/\s+/);
  const name = [];
  for (const token of tokens) {
    if (!token || !/^\p{L}[\p{L}\p{M}\u200c]*$/u.test(token) || _QUICK_TODO_NAME_STOP.has(token)
        || _QUICK_TODO_CITIES.includes(token) || _QUICK_TODO_ADDR_WORDS.includes(token) || _faNumWordValue(token) != null) break;
    name.push(token);
  }
  return name.length ? [cue[1], ...name].filter(Boolean).join(' ') : '';
}

function _quickTodoFormGuessFull(fields, rawText) {
  const text = String(rawText || '');
  const out = {};
  const used = [];
  const list = (fields || []).filter(f => f && f.id != null);
  const allAliases = list.flatMap(_quickTodoFieldAliases);
  const stopRe = new RegExp('[،,؛;\\n]|(?:^|\\s)(?:\\d{1,2}\\s*(?:' + _QUICK_TODO_MONTHS.join('|') + ')|ساعت|امروز|فردا|پس\\s*فردا|' + allAliases.map(a => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('|') + ')(?![\\u0600-\\u06FF])');
  const phone = (text.match(_QUICK_TODO_PHONE_RE) || [])[0] || '';
  const phoneNorm = _quickTodoNormPhone(phone);
  if (phone) used.push(phone);
  // ۱) «برچسب + مقدار»
  list.forEach(f => {
    if (f.type === 'phone' || f.type === 'select' || f.type === 'date' || f.type === 'time' || _quickTodoIsCityField(f) || _quickTodoNameField(f) || _quickTodoScheduleFieldKind(f)) return;
    for (const alias of _quickTodoFieldAliases(f)) {
      if (alias === 'شماره' || alias === 'شماره تماس' || alias === 'تلفن' || alias === 'موبایل') continue;
      const m = text.match(new RegExp('(^|[^\\u0600-\\u06FF])(' + alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+') + ')\\s*[:：]?\\s*'));
      if (!m) continue;
      const after = text.slice(m.index + m[0].length);
      let val = '';
      if (f.type === 'number') {
        const n = after.match(/^(\d+)/);
        val = n ? n[1] : '';
      } else {
        const cut = after.search(stopRe);
        val = (cut >= 0 ? after.slice(0, cut) : after).replace(_QUICK_TODO_PHONE_RE, ' ').trim().split(/\s+/).slice(0, 6).join(' ');
      }
      if (val) { out[f.id] = val; used.push(m[2] + ' ' + val, val); break; }
    }
  });
  // ۱.۵) شهر: «شهر X» یا یکی از شهرهای شناخته‌شده
  const cityField = list.find(_quickTodoIsCityField);
  let city = '';
  if (cityField) {
    const ex = text.match(/(?:^|[^\u0600-\u06FF])شهر(?:\s*[:：]\s*|\s+)([\u0600-\u06FF\u200c]+)/);
    if (ex && ex[1] !== 'محل') city = ex[1];
    else {
      const known = _QUICK_TODO_CITIES.slice().sort((x, y) => y.length - x.length).find(c => _quickTodoWordRe(c).test(text));
      if (known) city = known;
    }
    if (city) { out[cityField.id] = city; used.push(city); if (ex) used.push(ex[0].trim()); }
  }
  // ۲) الگوهای خاص هر نوع
  list.forEach(f => {
    if (out[f.id]) return;
    const label = String(f.label || '');
    if (f.type === 'phone' || /تماس|موبایل|تلفن|همراه/.test(label)) {
      if (phoneNorm) out[f.id] = phoneNorm;
    } else if (f.type === 'select') {
      const opt = (f.options || []).slice().sort((a, b) => b.length - a.length).find(o => o && _quickTodoWordRe(o).test(text));
      if (opt) { out[f.id] = opt; used.push(opt); }
    } else if (f.type === 'number' && /تعداد|نفر/.test(label)) {
      const m = text.match(/(\d+)\s*(?:نفر|نفره|تا|عدد)(?![؀-ۿ])/);
      if (m) { out[f.id] = m[1]; used.push(m[0]); }
    } else if (f.type === 'location' || /لوکیشن|آدرس|محل|مکان/.test(label)) {
      const url = text.match(/https?:\/\/\S+/);
      const hall = text.match(/(?:^|[^؀-ۿ])((?:تالار|باغ|هتل|سالن)\s+[؀-ۿ]+(?:\s+[؀-ۿ]+)?)/);
      const addr = !url && !hall ? _quickTodoFindAddress(text, stopRe) : '';
      if (url) { out[f.id] = url[0]; used.push(url[0]); }
      else if (addr) {
        // وقتی فرم فیلد «شهر» جدا دارد، شهر در لوکیشن تکرار نمی‌شود
        const a2 = city && addr.startsWith(city + ' ') ? addr.slice(city.length + 1).trim() : addr;
        out[f.id] = a2; used.push(addr, a2);
      }
      else if (hall) {
        const stopWords = new Set(allAliases.flatMap(a => a.split(/\s+/)).concat(['ساعت', 'امروز', 'فردا', 'تعداد', 'نفر']));
        const parts = hall[1].split(/\s+/);
        const v = parts[0] + (parts[1] && !stopWords.has(parts[1]) ? ' ' + parts[1] : '');
        out[f.id] = v; used.push(v);
      }
    }
  });
  const nameField = list.find(_quickTodoNameField);
  const name = nameField && _quickTodoCustomerNameFromText(text);
  if (name) out[nameField.id] = name;
  return { values: out, used: used.concat(Object.values(out)).filter(Boolean) };
}
// عنوان کار بدون چیزهایی که به فرم رفت (آدرس، شماره اتاق، تعداد، تلفن…). اگر چیزی نماند، عنوان اصلی.
function _quickTodoTitleWithoutForm(title, fields, rawText) {
  const full = _quickTodoFormGuessFull(fields, _normalizeQuickTodoText(rawText));
  const nameField = (fields || []).find(_quickTodoNameField);
  let rest = ' ' + String(title || '') + ' ';
  const labels = (fields || []).flatMap(_quickTodoFieldAliases);
  full.used
    .filter(u => !(nameField && u === full.values[nameField.id])) // نام در عنوان می‌ماند
    .sort((a, b) => b.length - a.length)
    .forEach(u => { rest = rest.split(u).join(' '); });
  labels.sort((a, b) => b.length - a.length).forEach(l => {
    rest = rest.replace(new RegExp('(^|\\s)' + l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+') + '\\s*[:：]?\\s*\\d*(?=\\s|$)', 'g'), ' ');
  });
  rest = rest.replace(/(^|\s)\d+\s*(?:نفر|نفره)(?=\s|$)/g, ' ');
  const cleaned = _cleanQuickTodoTitle(rest);
  return cleaned || title;
}
function _quickTodoApplyFormTitles(items, rawText) {
  const d = window._todoFormDraft;
  if (!d || !d.form || !document.getElementById('todo-form-block')) return items;
  return items.map(it => ({ ...it, title: _quickTodoTitleWithoutForm(it.title, d.form.fields, it.raw || rawText) }));
}

// ── فرم جدا برای هر نفر (هر خط متن سریع) ───────────────────────────────────
// فرم همیشه مال خطی است که مکان‌نما روی آن است. برای هر نفر نگه می‌داریم:
//   auto: آنچه از متن همان خط حدس زده شد، manual: آنچه کاربر خودش در فرم نوشت/پاک کرد، extra: «آیتم دیگر»ها.
// مقدار نهایی هر فیلد = manual اگر هست، وگرنه auto. چیزی که کاربر نوشته هیچ‌وقت با حدس عوض نمی‌شود.
// حالت هر نفر در window._quickTodoPeopleState (نه window._quickTodoPeople که همان نام این تابع است و آن را پاک می‌کرد)
function _quickTodoPeople() { return Array.isArray(window._quickTodoPeopleState) ? window._quickTodoPeopleState : (window._quickTodoPeopleState = []); }
function _quickTodoPerson(i) {
  const list = _quickTodoPeople();
  return list[i] || (list[i] = { auto: {}, manual: {}, extra: [] });
}
function _todoFormPlainLabel(field) {
  return String(field?.label || '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[\u200c\s]+/g, ' ').replace(/[\s:：؟?*]+$/, '').trim();
}
// مدتِ چیزی غیر از خود کار (قرارداد، گارانتی، تحویل…) نباید طول کار را عوض کند
const _TODO_FORM_NOT_WORK_TIME = /قرارداد|گارانتی|ضمانت|اعتبار|اشتراک|پرداخت|تسویه|قسط|اقساط|تحویل|ارسال|سابقه|اقامت|دوره/;
// انتخاب مدیر در «مدیریت فرم‌ها» (is_duration) بر تشخیص از روی نام مقدم است؛ بدون انتخاب، از روی نام
function _quickTodoScheduleFieldKind(field) {
  if (field?.is_duration === true) return 'duration';
  const label = _todoFormPlainLabel(field);
  if (/^(?:ساعت|زمان) (?:پایان|اتمام)(?: (?:کار|جلسه|نوبت|مراسم|برنامه))?$/.test(label)) return 'end';
  if (field?.is_duration === false || field?.type === 'date' || _TODO_FORM_NOT_WORK_TIME.test(label)) return '';
  // «مدت…»، «بازه زمانی…» (و غلط رایج «بازده زمانی…»)، «طول زمان/کار…»
  if (/(?:^| )(?:مدت|باز(?:ه|ده) ?(?:ی )?زمان(?:ی)?|طول (?:زمان|کار|جلسه|انجام|نوبت))(?: |\(|$)/.test(label) || /\bduration\b/i.test(label)) return 'duration';
  return '';
}
// «زمان انجام کار» هم می‌تواند ساعت باشد هم مدت؛ فقط وقتی مقدارش روشن است («۶۰ دقیقه»، «یک ساعت»، ۶۰) مدت حساب می‌شود
function _todoFormMaybeDuration(field) {
  if (!field || field.is_duration === false || field.type === 'date' || field.type === 'time' || _quickTodoScheduleFieldKind(field)) return false;
  const label = _todoFormPlainLabel(field);
  return !_TODO_FORM_NOT_WORK_TIME.test(label) && !/قیمت|مبلغ|سن|تعداد|شماره|فاصله|تماس/.test(label)
    && /(?:^| )(?:زمان|تایم|بازه|بازده|ساعت کار|ساعت انجام|چند ساعت|چند دقیقه|دقیقه)(?: |\(|$)|\b(?:time|minutes?|hours?|length)\b/i.test(label);
}
// «یه ساعت»، «60 min»، «1 hour»، «۶۰ دقه»، «سه ربع» → شکلی که بقیه‌ی کد می‌فهمد
function _todoFormDurationText(value) {
  return _normalizeQuickTodoText(String(value || '').replace(/٫/g, '.')
    .replace(/(^|\s)یه(?=\s*ساعت)/g, '$1یک').replace(/^\s*ساعت\s*و\s*نیم/, 'یک ساعت و نیم')
    .replace(/سه\s*ربع(?:\s*ساعت)?/g, '45 دقیقه').replace(/(^|\s)(?:یک |یه )?ربع\s*ساعت/g, (_, p) => p + '15 دقیقه')
    .replace(/([\d۰-۹])\s*(?:hours?|hrs?|h)(?![a-z])/gi, '$1 ساعت')
    .replace(/([\d۰-۹])\s*(?:minutes?|mins?|m|دقه|دق|د)(?![a-z\p{L}])/giu, '$1 دقیقه'));
}
function _todoFormFieldMinutes(field, value) {
  if (_quickTodoScheduleFieldKind(field) === 'duration') return _todoFormDurationValue(value, field.label);
  if (!_todoFormMaybeDuration(field)) return 0;
  const s = _todoFormDurationText(value);
  const clear = /\d\s*(?:ساعت|دقیقه)/.test(s) || (/^\d+$/.test(s) && Number(s) > 24);
  return clear ? _todoFormDurationValue(value, field.label) : 0;
}
// متن فیلد «مدت» فرم → دقیقه: «یک ساعت»، «۱ ساعت و نیم»، «90»، «1:30». عدد تنهای کمتر از ۵ یعنی ساعت. نامفهوم = 0
function _todoFormDurationValue(value, label) {
  const s = _todoFormDurationText(value).replace(/(\d)\/(\d)/g, '$1.$2');
  if (!s) return 0;
  let min = 0;
  // «۱۴ تا ۱۵:۳۰» در فیلد بازه زمانی (نه «۱ تا ۲ ساعت»)
  const range = /(?:ساعت|دقیقه)$/.test(s) ? null : _extractQuickTodoRange(s);
  if (range) return range.durationMin >= 5 && range.durationMin <= 1440 ? range.durationMin : 0;
  const clock = s.match(/^(\d{1,2}):([0-5]\d)$/);
  const word = _faNumWordValue(s);
  const bare = /^\d+(?:\.\d+)?$/.test(s) ? Number(s) : word;
  if (clock) min = Number(clock[1]) * 60 + Number(clock[2]);
  else if (bare != null) {
    const hours = /ساعت/.test(label || '') || (!/دقیقه/.test(label || '') && bare < 5);
    min = hours ? bare * 60 : bare;
  } else {
    const h = s.match(/(\d+(?:\.\d+)?)\s*ساعت/);
    const m = s.match(/(\d+)\s*دقیقه/) || (h && s.match(/ساعت\s*و\s*(\d+)$/));
    if (h) min += Number(h[1]) * 60;
    if (m) min += Number(m[1]);
    if (/ساعت\s*و\s*نیم/.test(s)) min += 30;
    else if (/ساعت\s*و\s*ربع/.test(s)) min += 15;
  }
  min = Math.round(min);
  return min >= 5 && min <= 1440 ? min : 0;
}
// مدتی که فرم می‌گوید: اول فیلد «مدت»، بعد «ساعت پایان» منهای شروع. 0 = فرم چیزی نگفته
function _todoFormDuration(form, values, startTime) {
  const fields = form?.fields || [];
  for (const f of [...fields].sort((a, b) => (b.is_duration === true) - (a.is_duration === true))) {
    const min = _todoFormFieldMinutes(f, values?.[f.id]);
    if (min) return min;
  }
  const start = _quickTodoMinutes(startTime);
  const endField = fields.find(f => _quickTodoScheduleFieldKind(f) === 'end' && values?.[f.id]);
  const end = endField ? _quickTodoMinutes(_todoFormNormTime(values[endField.id])) : null;
  if (start == null || end == null || start === end) return 0;
  if (end > start) return end - start;
  const overnight = end + 1440 - start;
  return overnight <= 720 ? overnight : 0; // بیشتر از ۱۲ ساعت یعنی پایان قدیمی مانده، نه کار شبانه
}

function _quickTodoAutoFor(item, fields) {
  if (!item) return {};
  const guess = _quickTodoFormGuess(fields, _normalizeQuickTodoText(item.raw || ''));
  const pickedId = window._tpCustomerPick?.id;
  const nameField = (fields || []).find(_quickTodoNameField);
  if (pickedId != null && nameField) {
    const pickedName = _tpCustomerPickName(pickedId);
    if (pickedName) guess[nameField.id] = pickedName;
  }
  (fields || []).forEach(f => {
    // تاریخ/ساعت فرم = تاریخ/ساعت همین کار (فقط وقتی در متن گفته شده؛ پیش‌فرض «امروز» فرم را پر نمی‌کند)
    if (f.type === 'date' && item.dateExplicit && item.dateJalali) guess[f.id] = item.dateJalali;
    const scheduleKind = _quickTodoScheduleFieldKind(f);
    if (scheduleKind === 'end') {
      if (item.endTime) guess[f.id] = item.endTime;
    } else if (scheduleKind === 'duration') {
      if (item.endTime) guess[f.id] = String(/ساعت/.test(f.label || '') ? item.durationMin / 60 : item.durationMin);
    } else if (f.type === 'time' && item.time) guess[f.id] = item.time;
  });
  return guess;
}
function _quickTodoEffective(person, fields) {
  const out = {};
  (fields || []).forEach(f => {
    const id = String(f.id);
    const v = Object.prototype.hasOwnProperty.call(person.manual, id) ? person.manual[id] : (person.auto[id] || '');
    if (v) out[id] = v;
  });
  return out;
}
// کدام نفر؟ خطِ مکان‌نما. خط خالی = نفر تازه (فرم خالی).
function _quickTodoActiveIndex(ta, defaults) {
  if (!ta) return 0;
  const v = String(ta.value || '');
  const pos = Math.min(v.length, ta.selectionStart == null ? v.length : ta.selectionStart);
  const lineStart = v.lastIndexOf('\n', pos - 1) + 1;
  let lineEnd = v.indexOf('\n', pos);
  if (lineEnd < 0) lineEnd = v.length;
  const before = lineStart ? _parseQuickTodos(v.slice(0, lineStart), defaults).length : 0;
  const lineAll = _parseQuickTodos(v.slice(lineStart, lineEnd), defaults).length;
  if (!lineAll) return before;
  const upto = _parseQuickTodos(v.slice(lineStart, pos), defaults).length;
  return before + Math.max(0, Math.min(lineAll, upto || 1) - 1);
}
function _quickTodoFieldEls(box) {
  const map = {};
  box.querySelectorAll('.todo-ff').forEach(el => { map[el.getAttribute('data-ff')] = el; });
  return map;
}
// آنچه الان در فرم است را برای نفر i ذخیره کن (تشخیص ویرایش دستی = فرق با حدس)
function _quickTodoStoreDom(i) {
  const d = window._todoFormDraft;
  const box = document.getElementById('todo-form-fields');
  if (!d || !d.form || !box || i == null) return;
  const person = _quickTodoPerson(i);
  const read = _todoFormReadDom();
  (d.form.fields || []).forEach(f => {
    const id = String(f.id);
    if (!Object.prototype.hasOwnProperty.call(read.values, id)) return;
    const cur = read.values[id] || '';
    const auto = person.auto[id] || '';
    if (!person.manualBase) person.manualBase = {};
    if (cur === auto || (cur === '' && auto)) {
      // برابر حدس، یا کاربر فیلد را پاک کرده تا دوباره از متن پر شود
      delete person.manual[id]; delete person.manualBase[id];
    } else {
      person.manual[id] = cur;
      if (!Object.prototype.hasOwnProperty.call(person.manualBase, id)) person.manualBase[id] = auto;
    }
  });
  person.extra = read.extra;
}
function _quickTodoSyncForm(items, ta, defaults) {
  const d = window._todoFormDraft;
  const box = document.getElementById('todo-form-fields');
  const total = items.length;
  if (!d || !d.form || !box) return { filled: [], active: 0, total };
  const fields = d.form.fields || [];
  const active = ta ? _quickTodoActiveIndex(ta, defaults) : 0;
  const prev = window._quickTodoActive;
  // اول ویرایش‌های دستی نفر قبلی (یا همین نفر) را نگه دار. بار اول: آنچه کاربر قبل از نوشتن متن در فرم زده مال همین نفر است
  _quickTodoStoreDom(prev != null ? prev : active);
  const item = items.find(it => it.qIndex === active) || null;
  const person = _quickTodoPerson(active);
  person.auto = _quickTodoAutoFor(item, fields);
  // تاریخ/ساعت: اگر کاربر حدسِ متن را در فرم اصلاح کرده بود و بعد تاریخ/ساعتِ متن را عوض کرد، متن تازه برنده است.
  // (برای فیلدهای متنی نه؛ حدس نام وسط تایپ عوض می‌شود و نباید نوشته‌ی کاربر را پاک کند.)
  if (person.manualBase) {
    const typeOf = {};
    fields.forEach(f => { typeOf[String(f.id)] = _quickTodoScheduleFieldKind(f) ? 'time' : f.type; });
    Object.keys(person.manualBase).forEach(id => {
      const base = person.manualBase[id];
      const next = person.auto[id] || '';
      if ((typeOf[id] === 'date' || typeOf[id] === 'time') && base && next && next !== base) {
        delete person.manual[id]; delete person.manualBase[id];
      }
    });
  }
  const values = _quickTodoEffective(person, fields);
  const els = _quickTodoFieldEls(box);
  const filled = [];
  fields.forEach(f => {
    const id = String(f.id);
    const el = els[id];
    if (!el) return;
    const next = values[id] || '';
    if (String(el.value || '').trim() !== next) {
      el.value = next;
      el.classList.remove('todo-ff-auto');
      if (next && prev === active) { void el.offsetWidth; el.classList.add('todo-ff-auto'); }
    }
    if (person.auto[id] && !Object.prototype.hasOwnProperty.call(person.manual, id)) filled.push(f.label);
  });
  if (prev !== active) {
    const ex = document.getElementById('todo-ff-extras');
    if (ex) ex.innerHTML = (person.extra || []).map(_todoFormExtraRowHtml).join('');
  }
  window._quickTodoActive = active;
  if (typeof _todoLinkRefresh === 'function') _todoLinkRefresh();
  if (typeof _tpQuickFormMarkMissing === 'function') _tpQuickFormMarkMissing();
  // سرِ فرم: این فرم مال کدام نفر است
  const head = document.getElementById('todo-form-person');
  if (head) {
    const count = Math.max(total, active + 1);
    const nameField = fields.find(f => /نام/.test(String(f.label || '')) && (f.type === 'text' || !f.type));
    const who = (nameField && values[String(nameField.id)]) || (item && item.title) || '';
    head.innerHTML = count > 1
      ? `<b>👤 فرم نفر ${fa(active + 1)} از ${fa(count)}</b>${who ? ` · ${escapeHtml(who)}` : (item ? '' : ' · نفر جدید')}<small>برای پر کردن فرم نفر دیگر، مکان‌نما را روی خط او ببر.</small>`
      : '';
    head.style.display = count > 1 ? '' : 'none';
  }
  if (document.getElementById('todo-form-summary')) _tpExtraSummary();
  return { filled, active, total };
}
let _quickTodoCaretFrame;
function _quickTodoCaretMoved() {
  const ta = document.getElementById('todo-quick');
  if (!ta || ta._quickTodoComposing || !window._todoFormDraft?.form) return;
  if (_quickTodoCaretFrame) return;
  _quickTodoCaretFrame = requestAnimationFrame(() => {
    _quickTodoCaretFrame = 0;
    if (_quickTodoPreviewTimer || ta._quickTodoComposing || ta !== document.getElementById('todo-quick') || !window._todoFormDraft?.form) return;
    if (_quickTodoActiveIndex(ta, _quickTodoDefaultsFromForm()) !== window._quickTodoActive) _updateQuickTodoPreview();
  });
}
// فرم هر کار هنگام ذخیره: هر نفر فرم خودش را می‌گیرد
function _quickTodoFormsForSave(items) {
  const d = window._todoFormDraft;
  if (!d || !document.getElementById('todo-form-block')) return [];
  if (!d.form) return items.map(() => ({ form: null, form_values: {}, form_extra: [] }));
  if (window._quickTodoActive != null) _quickTodoStoreDom(window._quickTodoActive);
  const fields = d.form.fields || [];
  const ids = new Set(fields.map(f => String(f.id)));
  return items.map(item => {
    const person = _quickTodoPerson(item.qIndex != null ? item.qIndex : 0);
    person.auto = _quickTodoAutoFor(item, fields);
    const all = _quickTodoEffective(person, fields);
    const values = {};
    Object.keys(all).forEach(k => { if (ids.has(k) && all[k]) values[k] = all[k]; });
    const customer_mode = typeof _todoCustMode === 'function' ? _todoCustMode(person, d.form, values) : (person.addCustomer ? 'lead' : 'off');
    const finance = typeof _todoFormFinanceState === 'function' ? _todoFormFinanceState(person, d.form, values) : null;
    return { form: d.form, form_values: values, form_extra: (person.extra || []).filter(x => x.label || x.value), add_customer: customer_mode !== 'off', customer_mode, linked_id: null, finance };
  });
}

let _quickTodoPreviewTimer;
function _scheduleQuickTodoPreview(event) {
  clearTimeout(_quickTodoPreviewTimer);
  _quickTodoPreviewTimer = null;
  const ta = event.target;
  if (event.type === 'compositionstart' || event.type === 'compositionend') ta._quickTodoComposing = event.type === 'compositionstart';
  if (event.isComposing || ta._quickTodoComposing) return;
  _quickTodoPreviewTimer = setTimeout(() => {
    _quickTodoPreviewTimer = null;
    if (ta === document.getElementById('todo-quick')) _updateQuickTodoPreview();
  }, 250);
}

function _updateQuickTodoPreview() {
  clearTimeout(_quickTodoPreviewTimer);
  _quickTodoPreviewTimer = null;
  const el = document.getElementById('todo-quick-preview');
  const ta = document.getElementById('todo-quick');
  if (!el || !ta) return;
  const defaults = _quickTodoDefaultsFromForm();
  const items = _parseQuickTodos(ta.value, defaults).filter(item => {
    return !(_quickTodoExtrasStore()[_quickTodoItemKey(item)] || {}).deleted;
  });
  const render = html => {
    if (el._quickTodoHtml === html) return;
    el.innerHTML = html;
    el._quickTodoHtml = html;
  };
  _tpQuickRefreshOpts(items);
  _renderQuickTodoTextSchedule(items);
  _tpCustomerSuggestRefresh();
  if (!items.length) {
    _quickTodoShowDuration([]);
    if (!ta.value.trim()) { window._tpAiSplit = null; window._tpQuickPick = null; window._tpFreeDay = null; window._tpFreeTarget = null; }
    _quickTodoSyncForm([], ta, defaults);
    _updateQuickTodoGcalCount(0);
    render(ta.value.trim()
      ? '<div style="font-size:11px;color:var(--amber)">کاری برای ثبت نمانده. متن را عوض کن یا حذف را برگردان.</div>'
      : ''); // ساعت‌های آزاد بدون متن پنهان است (.tp-quick-free:not(.is-relevant))؛ چیزی نگذار تا کادر خالی فاصله و پرش نسازد
    return items;
  }
  const formSync = _quickTodoSyncForm(items, ta, defaults);
  const live = _tpQuickApplyOverrides(_quickTodoApplyFormTitles(items.map(_mergeQuickTodoExtras), ta.value), true);
  _updateQuickTodoGcalCount(live.length);
  _quickTodoShowDuration(live);
  window._tpQuickLive = live;
  _tpTravelRefresh();
  const who = formSync.total > 1 ? ` نفر ${fa(formSync.active + 1)}` : '';
  const formNote = formSync.filled.length
    ? `<div class="todo-quick-formnote">📝 در فرم${who} پر شد: ${formSync.filled.map(escapeHtml).join('، ')}</div>`
    : '';
  render(`<div style="font-size:11px;color:var(--text2);margin-bottom:6px">${fa(live.length)} کار · جزئیات یا حذف برای هر مورد</div>${formNote}` +
    live.map((item, idx) => {
      const parsed = items[idx];
      const others = live.filter((_, i) => i !== idx);
      const conflicts = _quickTodoConflicts(item, { extras: others, assigneeId: defaults.assigneeId });
      const when = `${DateService.disp(item.dateJalali)}${item.time ? '' : ' · بدون ساعت'}`; // ساعت در تراشه‌ی کنارش هست
      const warn = conflicts.map(_todoConflictHtml).join('');
      const slots = conflicts.some(c => c.kind === 'overlap' || c.kind === 'travel') ? _tpQuickNearestFree(item, others, defaults.assigneeId) : [];
      const slotHtml = slots.length
        ? `<div class="tq-slots">ساعت آزاد نزدیک: ${slots.map(t => `<button type="button" class="tq-slot" dir="ltr" onclick="_tpQuickUseSlot(this,'${t}')">${t}</button>`).join('')}</div>`
        : '';
      const dateWarn = parsed.dateWarning
        ? `<div class="todo-quick-warn is-near is-date">⚠️ تاریخ تشخیص داده نشد؛ ${escapeHtml(DateService.disp(item.dateJalali))} ثبت می‌شود. اگر تاریخ دیگری منظورت است، آن را مثل «۲۴ اسفند» یا «۱۴۰۵/۱۲/۲۴» بنویس.</div>`
        : '';
      const key = encodeURIComponent(_quickTodoItemKey(parsed));
      const extra = item.extraOpen ? `<div class="todo-quick-extra">
        <textarea class="form-textarea" rows="2" data-field="note" data-no-voice placeholder="توضیح همین کار" oninput="_patchQuickTodoExtra(this)">${escapeHtml(item.note || '')}</textarea>
        <div class="todo-quick-extra-row">
          <input class="form-input" type="time" data-field="time" value="${escapeHtml(item.time || '')}" oninput="_patchQuickTodoExtra(this)" style="direction:ltr">
          <input class="form-input" type="text" inputmode="decimal" data-num min="5" step="5" data-field="durationMin" value="${item.durationMin || _quickTodoBoxMinutes()}" oninput="_patchQuickTodoExtra(this)" placeholder="دقیقه" style="direction:ltr;text-align:center">
          <select class="form-input" data-field="remindMin" onchange="_patchQuickTodoExtra(this)">${_quickTodoRemindOptions(item.remindMin)}</select>
        </div>
      </div>` : '';
      const formActive = live.length > 1 && parsed.qIndex === formSync.active && window._todoFormDraft?.form;
      const catMeta = _TP_TODO_CATS.find(c => c.key === _tpTodoCatOf({ category: item.category })) || _TP_TODO_CATS[1];
      const _rl = window._tpQuickFocus && _jalaliKey(item.dateJalali) === _jalaliToday() ? _tpQuickFocusRankList() : [];
      const _rIdx = live.slice(0, idx).filter(x => _jalaliKey(x.dateJalali) === _jalaliToday()).length;
      const focusTag = (_rl[_rIdx] ? `<span class="tp-prio is-high">🔢 اولویت ${fa(_rl[_rIdx])}</span>` : '')
        + (item.priority === 'urgent' ? '<span class="tp-prio is-urgent">‼ فوری</span>' : item.priority === 'high' ? '<span class="tp-prio is-high">! بالا</span>' : '');
      return `<div class="todo-quick-hit tp-qh${parsed.dateWarning ? ' is-date-warning' : ''}${item.extraOpen ? ' is-open' : ''}${formActive ? ' is-form-active' : ''}" data-qk="${key}" data-dk="${_jalaliKey(item.dateJalali)}" style="--cat:${catMeta.color}">
        <div class="todo-quick-hit-head">
          <div>
            <div class="tq-title">${escapeHtml(item.title)}${item.extraFilled ? ' ·' : ''} <span class="tp-cat-tag" style="--cat:${catMeta.color}">${catMeta.label}</span>${focusTag}</div>
            <div class="tq-meta">${item.time ? `<span class="tp-qh-time" dir="ltr">${escapeHtml(item.time)}${item.durationMin ? ' – ' + escapeHtml(_todoEndTime(item.time, item.durationMin) || '') : ''}</span> ` : ''}${escapeHtml(when)}</div>
          </div>
          <div class="tq-actions">
            <button type="button" class="tq-more" onclick="_toggleQuickTodoExtra(this)">${item.extraOpen ? 'بستن' : 'جزئیات'}</button>
            <button type="button" class="tq-del" onclick="_removeQuickTodoPreview(this)" title="حذف این کار">حذف</button>
          </div>
        </div>
        ${(item.subtasks || []).length ? `<div class="tq-subs">☑ ${fa(item.subtasks.length)} ریزکار: ${item.subtasks.slice(0, 6).map(escapeHtml).join('، ')}${item.subtasks.length > 6 ? '، …' : ''}</div>` : ''}
        ${dateWarn}${warn}${slotHtml}${_tpTravelControlHtml(item, others, defaults.assigneeId)}${extra}
      </div>`;
    }).join('') + _tpQuickListToggleHtml(ta.value, live) + _tpAiSplitHtml(ta.value) + _tpQuickFreePickerHtml(live, defaults.assigneeId));
  return items;
}

const _TODO_DRAFT_LIMIT = 32768;
let _openTodoDraft;

function _todoDraftKey(id) {
  const account = _sbUser?.id || 'local';
  return 'tp_todo_draft:' + JSON.stringify([account, _workspaceOwnerId() || account, _currentAccountId(), id == null ? 'new' : String(id)]);
}

function _todoDraftFields(overlay) {
  return Array.from(overlay.querySelectorAll('input[id^="todo-"], textarea[id^="todo-"], select[id^="todo-"]'))
    .filter(el => el.type !== 'file' && !el.disabled);
}

// پیش‌نویس «کار جدید»: فقط چیزی که خود کاربر نوشته یا عوض کرده، تا پیش‌فرض‌های خودکار پیش‌نویس بی‌جا نسازد.
const _TODO_NEW_DRAFT_FIELDS = ['todo-note', 'todo-duration', 'todo-repeat', 'todo-remind', 'todo-weekdays'];
function _captureNewTodoDraft(fields) {
  const data = { fields: { 'todo-quick': fields['todo-quick'] || '' } };
  const subtasks = window._todoSubtaskDraft || [];
  const formTouched = !!window._tpFormTouched;
  if (!data.fields['todo-quick'].trim() && !String(fields['todo-note'] || '').trim() && !subtasks.length && !formTouched) return data;
  const initial = _openTodoDraft?.initialFields || {};
  _TODO_NEW_DRAFT_FIELDS.forEach(key => { if (key in fields && fields[key] !== initial[key]) data.fields[key] = fields[key]; });
  // تاریخ/ساعتی که از متن خوانده شده ذخیره نمی‌شود؛ با برگشتن متن دوباره خوانده می‌شود
  const manual = [];
  ['todo-date', 'todo-time'].forEach(key => {
    const el = document.getElementById(key);
    const value = el?.dataset?.quickTodoDefault ?? fields[key];
    if (value !== undefined && value !== initial[key]) data.fields[key] = value;
    if (el?.dataset?.quickTodoManual) manual.push(key);
  });
  if (manual.length) data.manual = manual;
  if (subtasks.length) data.subtasks = subtasks;
  if (window._tpQuickCat) data.cat = window._tpQuickCat;
  if (window._tpQuickListMode) data.listMode = window._tpQuickListMode;
  const customer = window._tpCustomerPick;
  if (customer?.touched && customer.id != null) data.customer = customer.id;
  const d = window._todoFormDraft;
  if (d && (formTouched || window._tpCatTouched?.form)) {
    const active = window._quickTodoActive;
    if (d.form && active != null) _quickTodoStoreDom(active);
    const read = d.form ? _todoFormReadDom() : { values: {}, extra: [] };
    data.form = { id: d.form ? String(d.form.id) : '', touched: formTouched, ...read, active, people: window._quickTodoPeopleState || [], addCustomer: d.addCustomer, custMode: d.custMode };
  }
  return data;
}

function _restoreNewTodoDraft(overlay, data, draft) {
  const preset = window._tpCustomerPick?.id;
  if (preset != null && preset !== data.customer) return; // کار برای مشتری دیگری باز شده؛ فرم مشتری قبلی نیاید
  draft.touched = {};
  if ('todo-duration' in data.fields) draft.touched.dur = true;
  if ('todo-remind' in data.fields) draft.touched.remind = true;
  (data.manual || []).forEach(key => { const el = document.getElementById(key); if (el) el.dataset.quickTodoManual = '1'; });
  if (Array.isArray(data.subtasks)) {
    window._todoSubtaskDraft = _normalizeTodoSubtasks(data.subtasks);
    _refreshTodoSubtaskDraftList();
  }
  if (data.fields['todo-weekdays']) {
    const days = data.fields['todo-weekdays'].split(',');
    days.forEach(day => { const btn = document.getElementById('wd-' + day); if (btn) _toggleWeekDay(btn, day); });
  }
  if (data.customer != null && _todoCustomerById(data.customer)) {
    _tpCustomerPickReset(data.customer, true);
    _tpCustomerPickRender();
  }
  if (data.listMode) window._tpQuickListMode = data.listMode;
  const saved = data.form;
  const select = document.getElementById('todo-form-select');
  if (saved && select && (!saved.id || _todoFormById(saved.id))) {
    draft.touched.form = true;
    select.value = saved.id;
    _onTodoFormSelect(saved.id);
    Object.assign(window._todoFormDraft, { values: saved.values || {}, extra: saved.extra || [], addCustomer: !!saved.addCustomer, custMode: saved.custMode });
    window._quickTodoPeopleState = Array.isArray(saved.people) ? saved.people : [];
    window._quickTodoActive = saved.active ?? null;
    window._tpFormTouched = !!saved.touched;
    _todoFormRenderFields();
    const section = document.getElementById('todo-form-block')?.closest('details');
    if (section && saved.id && saved.touched) section.open = true;
  }
  if (data.cat) _tpQuickSetCat(data.cat);
  showToast('نوشته‌های نیمه‌تمام قبلی برگشت', 'info');
}

function _captureTodoDraft(overlay, id) {
  const fields = Object.fromEntries(_todoDraftFields(overlay).map(el =>
    [el.id, el.type === 'checkbox' ? el.checked : el.value]));
  if (id == null) return _captureNewTodoDraft(fields);
  const customer = _tpCustomerPickState();
  return { fields, ..._todoFormReadDom(), subtasks: window._todoSubtaskDraft, customer: { id: customer.id, touched: customer.touched } };
}

function _persistOpenTodoDraft() {
  const draft = _openTodoDraft;
  if (!draft?.overlay.isConnected || draft.key !== _todoDraftKey(draft.id)) return;
  const data = _captureTodoDraft(draft.overlay, draft.id);
  const serialized = JSON.stringify(data);
  try {
    if (serialized === draft.initial) {
      if (draft.last) localStorage.removeItem(draft.key);
      draft.last = null;
    } else {
      const field = draft.overlay.contains(document.activeElement) ? document.activeElement : draft.field;
      const selection = field?.id && typeof field.selectionStart === 'number'
        ? [field.id, field.selectionStart, field.selectionEnd] : null;
      const scroll = {
        modal: draft.overlay.querySelector('.modal-body')?.scrollTop || 0,
        content: document.getElementById('content')?.scrollTop || 0,
        page: typeof _modalScrollLocked !== 'undefined' && _modalScrollLocked ? _modalScrollY : (window.scrollY || 0),
      };
      const payload = JSON.stringify({ data, signature: draft.signature, selection, scroll });
      if (payload === draft.last || payload.length > _TODO_DRAFT_LIMIT) return;
      localStorage.setItem(draft.key, payload);
      draft.last = payload;
    }
  } catch (_) {}
}

function _clearOpenTodoDraft() {
  const draft = _openTodoDraft;
  if (!draft?.overlay.isConnected) return;
  _openTodoDraft = null;
  clearInterval(draft.timer);
  try { localStorage.removeItem(draft.key); } catch (_) {}
}

function _todoDraftSignature(todo) {
  if (!todo) return '';
  const fields = Object.keys(todo).sort().map(key => [key, todo[key]]);
  return _dataFingerprint(JSON.stringify(fields));
}

function _checkOpenTodoDraftConflict() {
  const draft = _openTodoDraft;
  if (!draft?.overlay.isConnected || draft.id == null || draft.key !== _todoDraftKey(draft.id)) return false;
  const current = (_db.todos || []).find(t => String(t.id) === String(draft.id));
  const signature = _todoDraftSignature(current);
  if (signature === draft.signature) return false;
  if (draft.warning !== signature) {
    draft.warning = signature;
    showToast('این کار در دستگاه دیگری تغییر کرد', 'warning');
  }
  return true;
}

function _startTodoDraft(id = null, todo = null) {
  const overlay = document.getElementById('modal-overlay');
  if (!overlay) return;
  clearInterval(_openTodoDraft?.timer);
  const key = _todoDraftKey(id);
  const initial = JSON.stringify(_captureTodoDraft(overlay, id));
  const signature = _todoDraftSignature(todo);
  const initialFields = id == null ? Object.fromEntries(_todoDraftFields(overlay).map(el => [el.id, el.value])) : null;
  const draft = _openTodoDraft = { id, key, initial, initialFields, last: null, signature, overlay };
  try {
    const raw = localStorage.getItem(key);
    const saved = raw && raw.length <= _TODO_DRAFT_LIMIT ? JSON.parse(raw) : null;
    if (saved?.data?.fields) {
      const foreign = id == null && window._tpCustomerPick?.id != null && window._tpCustomerPick.id !== saved.data.customer;
      _todoDraftFields(overlay).forEach(el => {
        if (foreign && el.id !== 'todo-quick') return;
        if (!Object.hasOwn(saved.data.fields, el.id)) return;
        const value = saved.data.fields[el.id];
        if (el.type === 'checkbox') el.checked = value === true;
        else if (typeof value === 'string') el.value = value;
      });
      if (id == null && Object.keys(saved.data).length + Object.keys(saved.data.fields).length > 2) _restoreNewTodoDraft(overlay, saved.data, draft);
      if (id != null && saved.data.customer) {
        _tpCustomerPickReset(saved.data.customer.id, saved.data.customer.touched);
        _tpCustomerPickRender();
      }
      if (id != null && window._todoFormDraft) {
        const formSelect = document.getElementById('todo-form-select');
        if (formSelect) _onTodoFormSelect(formSelect.value);
        window._todoFormDraft.values = saved.data.values || {};
        window._todoFormDraft.extra = saved.data.extra || [];
        _todoFormRenderFields();
      }
      if (id != null && Array.isArray(saved.data.subtasks)) {
        window._todoSubtaskDraft = _normalizeTodoSubtasks(saved.data.subtasks);
        _refreshTodoSubtaskDraftList();
      }
      if (id != null) {
        const get = name => overlay.querySelector('#todo-' + name)?.value;
        _onTodoRepeatChange(get('repeat'));
        ['category', 'priority'].forEach(name => {
          const value = get(name);
          const btn = Array.from(overlay.querySelectorAll('[data-' + name.replace('category', 'cat') + ']'))
            .find(el => (el.dataset.cat || el.dataset.priority) === value);
          if (btn) (name === 'category' ? _setTodoCategory : _setTodoPriority)(btn, value);
        });
        const weekdays = (get('weekdays') || '').split(',');
        overlay.querySelectorAll('#weekdays-picker [data-active]').forEach(btn => {
          const day = btn.id.slice(3);
          if ((btn.dataset.active === '1') !== weekdays.includes(day)) _toggleWeekDay(btn, day);
        });
        _refreshTodoExtraSummary();
      }
      if (id != null && typeof saved.signature === 'string') draft.signature = saved.signature;
      draft.last = raw;
      requestAnimationFrame(() => {
        if (!overlay.isConnected) return;
        const body = overlay.querySelector('.modal-body');
        const content = document.getElementById('content');
        if (saved.scroll) {
          if (body) body.scrollTop = Number(saved.scroll.modal) || 0;
          if (content) content.scrollTop = Number(saved.scroll.content) || 0;
          if (_modalScrollLocked) {
            _modalScrollY = Number(saved.scroll.page) || 0;
            document.documentElement.style.setProperty('--modal-scroll-y', _modalScrollY + 'px');
          } else window.scrollTo(0, Number(saved.scroll.page) || 0);
        }
        if (Array.isArray(saved.selection)) {
          const [fieldId, start, end] = saved.selection;
          const field = document.getElementById(fieldId);
          for (let box = field?.closest?.('details'); box; box = box.parentElement.closest('details')) box.open = true;
          if (!overlay.isConnected || !overlay.contains(field) || typeof field.setSelectionRange !== 'function') return;
          field.focus({ preventScroll: true });
          try { field.setSelectionRange(start, end); } catch (_) {}
          const rect = field.getBoundingClientRect();
          if (rect.top < 0 || rect.bottom > (window.visualViewport?.height || window.innerHeight)) {
            field.scrollIntoView({ block: 'center' });
          }
        }
      });
      _checkOpenTodoDraftConflict();
    }
  } catch (_) {}
  overlay.addEventListener('focusin', event => { draft.field = event.target; });
  draft.timer = setInterval(() => {
    if (overlay.isConnected) _persistOpenTodoDraft();
    else clearInterval(draft.timer);
  }, 2500);
  if (!window._todoDraftLifecycleBound) {
    window._todoDraftLifecycleBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) _persistOpenTodoDraft();
    });
    window.addEventListener('pagehide', _persistOpenTodoDraft);
  }
}

function openAddTodo(dateStr, presetAssigneeId = '', presetMainTodayRank = 0, presetCustomerId = null) {
  if (!_todoCanCreateForStaff(presetAssigneeId)) { showToast('برای ساخت این کار دسترسی نداری', 'error'); return; }
  const ownStaff = _todoSessionStaff();
  if (_isTeamGuest() && !ownStaff) {
    showToast(
      'حساب شما به رکورد پرسنلی متصل نشده است. مدیر باید دعوت‌نامه را دوباره ایجاد کند.',
      'error'
    );
    return;
  }
  _requestNotificationPermission();
  window._quickTodoExtras = {};
  window._todoSubtaskDraft = [];
  window._tpQuickCat = '';
  window._tpQuickFocus = false;
  window._tpQuickFocusRank = 0;
  window._tpFreeDay = null;
  window._tpFreeTarget = null;
  window._tpQuickPick = null;
  window._tpQuickRankOpen = false;
  window._tpQuickListMode = '';
  window._tpAiSplit = null;
  window._tpFormOpen = false;
  window._tpCatTouched = null; // پیش‌فرض دسته تا _tpCatTouchInit اعمال نشود
  window._tpQuickInvitees = [];
  window._tpQuickInviteOpen = false;
  window._tpFormTouched = false;
  _tpCustomerPickReset(presetCustomerId, presetCustomerId != null && presetCustomerId !== '');
  if (window._tpCustomerPick.id != null) window._tpQuickCat = 'clients';
  // ۱۴۰۵/۰۹/۱۷: اگر در فهرست کارها دسته‌ای (کاری/مشتریان/روتین/شخصی) انتخاب شده، کار جدید در همان دسته ساخته می‌شود
  else if (typeof currentPage === 'string' && currentPage === 'todolist' && typeof _tpTodoCat === 'string' && _tpTodoCat !== 'all') window._tpQuickCat = _tpTodoCat === 'work' ? 'general' : _tpTodoCat;
  _tpCustomerPickEnsureLoaded().then(() => _tpCustomerSuggestRefresh());
  const today = _todayJalaliStr();
  const presetRank = _parseMainTodayRank(presetMainTodayRank);
  const isGuest = _isTeamGuest();
  const canChooseAssignee = !isGuest || _teamPerm('todo_create_others') || _teamPerm('todo_manage_staff');
  const selectedAssigneeId = isGuest
    ? String(presetAssigneeId || (ownStaff && (_teamPerm('todo_create_self') || !canChooseAssignee) ? ownStaff.id : (canChooseAssignee ? '__owner__' : '')))
    : String(presetAssigneeId || '');
  const isStaffTodo = !!selectedAssigneeId && selectedAssigneeId !== '__owner__';
  const isForOwnerGuest = isGuest && selectedAssigneeId === '__owner__';
  const defaultVisibility = isForOwnerGuest ? 'team' : (isStaffTodo ? 'assignee' : 'private');
  const defaultCategory = window._tpQuickCat || ((isStaffTodo || isForOwnerGuest || window._tpCustomerPick.id != null) ? 'clients' : 'personal');
  const defaultPriority = isStaffTodo ? 'urgent' : 'high';
  const staffRows = (_db.staff || []).filter(s => staffIsPersonnel(s) && (!isGuest || canChooseAssignee || String(s.id) === selectedAssigneeId));
  const staffIndex = typeof _partnerIndex === 'function' ? _partnerIndex() : null;
  const staffPick = staffIndex ? _staffRowsForPick(staffRows, staffIndex) : staffRows;
  const staffPickText = s => escapeHtml(staffIndex ? _staffOptionText(s, staffIndex) : _todoStaffName(s));
  const assigneeOptions = isGuest
    ? (canChooseAssignee ? `<option value="__owner__" ${selectedAssigneeId === '__owner__' ? 'selected' : ''}>${escapeHtml(_todoOwnerOptionLabel())}</option>` : '') +
      staffPick.map(s=>`<option value="${s.id}" ${String(s.id)===selectedAssigneeId?'selected':''}>${staffPickText(s)}</option>`).join('')
    : `<option value="" ${selectedAssigneeId ? '' : 'selected'}>کار شخصی من</option>` +
      staffPick.map(s=>`<option value="${s.id}" ${String(s.id)===selectedAssigneeId?'selected':''}>${staffPickText(s)}</option>`).join('');
  const weekDays = [
    {key:'sat', label:'ش'}, {key:'sun', label:'ی'}, {key:'mon', label:'د'},
    {key:'tue', label:'س'}, {key:'wed', label:'چ'}, {key:'thu', label:'پ'}, {key:'fri', label:'ج'}
  ];
  const weekBtns = weekDays.map(d =>
    '<button type="button" id="wd-' + d.key + '" onclick="_toggleWeekDay(this,\'' + d.key + '\')" ' +
    'style="width:34px;height:34px;border-radius:50%;border:1.5px solid var(--border2);background:var(--bg3);' +
    'color:var(--text2);cursor:pointer;font-size:12px;font-weight:600;font-family:var(--font);transition:all .15s">' +
    d.label + '</button>'
  ).join('');

  openModal(`✅ کار جدید <button type="button" class="tp-qhelp-btn${_tpQuickHelpSeen() ? '' : ' is-new'}" id="tp-qhelp-btn" onclick="_tpQuickHelpToggle()" aria-expanded="false" aria-controls="tp-qhelp" title="راهنمای نوشتن کار و میان‌برها">${_tpIsEn() ? '?' : '؟'} راهنما</button>`, `
    <div class="form-group full todo-quick-box">
      <div class="todo-quick-input">
        <textarea class="form-textarea" id="todo-quick" rows="2" oninput="_scheduleQuickTodoPreview(event)" onkeyup="_quickTodoCaretMoved()" onclick="_quickTodoCaretMoved()" autofocus aria-label="عنوان کار" placeholder="${escapeHtml(_tpQuickPlaceholder())}"></textarea>
        <button type="button" class="tp-quick-send" id="tp-quick-send" onmousedown="event.preventDefault()" onclick="saveTodo()" aria-label="ذخیره">✓ ذخیره</button>
      </div>
      <div id="tp-qhelp" class="tp-qhelp" hidden></div>
      <div id="todo-quick-preview"></div>
      ${_tpQuickOptsHtml()}
    </div>
    <div class="form-group full" style="display:none" aria-hidden="true">
      <input class="form-input" id="todo-title" tabindex="-1">
    </div>
    <div class="todo-compact-form">
      <div class="todo-compact-time"><div class="todo-compact-time-title"><span>زمان</span> <small id="todo-shared-time-label" hidden>(یک بار، برای کار و فرم)</small> <small id="todo-quick-time-source" aria-live="polite" hidden></small></div>
        <div id="todo-schedule-row" class="todo-compact-time-grid">

          <div class="todo-compact-shortcuts todo-date-quick-row">
            <button type="button" onclick="_setTodoDateShortcut('today')">امروز</button>
            <button type="button" onclick="_setTodoDateShortcut('tomorrow')">فردا</button>
            <button type="button" onclick="_setTodoDateShortcut('nextweek')">هفته دیگر</button>
          </div>
          <div class="form-group">
            <label class="form-label" for="todo-date">تاریخ</label>
            <input class="form-input jdate" id="todo-date" value="${dateStr||_tpTodoDefaultAddDay()||today}" placeholder="۱۴۰۳/۰۳/۱۵">
        </div>
        <div class="form-group">
          <label class="form-label">ساعت</label>
          <input class="form-input" id="todo-time" type="time" placeholder="09:00" onchange="_updateTodoEndPreview()" oninput="_updateTodoEndPreview()" style="direction:ltr">
        </div>
        </div>
        ${_todoDurationRowHtml(30)}
        <div id="todo-end-preview" class="todo-end-preview"></div>
        ${_tpTravelBoxHtml()}
      </div>
      ${_todoFormBlockHtml(null)}
      <details class="todo-edit-accordion todo-compact-section">
        <summary><span>یادآوری و تکرار</span><span class="todo-acc-hint" id="todo-reminder-summary"></span><span class="todo-acc-chevron" aria-hidden="true">⌄</span></summary>
        <div class="todo-edit-accordion-body">
      <div class="todo-grid2">
        <div class="form-group">
          <label class="form-label">تکرار</label>
          <select class="form-input" id="todo-repeat" onchange="_onTodoRepeatChange(this.value)">
        <option value="none">بدون تکرار</option>
        <option value="daily">روزانه</option>
        <option value="every2days">یک روز در میان</option>
        <option value="weekly">هفتگی</option>
        <option value="custom_weekdays">روزهای خاص هفته</option>
        <option value="monthly">ماهانه</option>
      </select>
        </div>
        <div class="form-group">
          <label class="form-label">یادآوری</label>
          <select class="form-input" id="todo-remind">
        <option value="0" selected>بدون یادآوری</option>
        <option value="5">۵ دقیقه قبل</option>
        <option value="10">۱۰ دقیقه قبل</option>
        <option value="15">۱۵ دقیقه قبل</option>
        <option value="30">۳۰ دقیقه قبل</option>
        <option value="60">۱ ساعت قبل</option>
        <option value="120">۲ ساعت قبل</option>
        <option value="1440">۱ روز قبل</option>
      </select>
        </div>
      </div>
      <div id="weekdays-picker" style="display:none;margin-top:8px">
        <label class="form-label" style="margin-bottom:8px">روزهای هفته را انتخاب کن:</label>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${weekBtns}</div>
        <input type="hidden" id="todo-weekdays" value="">
      </div>
      <div id="notif-status" class="todo-notif-status">${('Notification' in window && Notification.permission==='granted') ? '' : '⚠️ نوتیفیکیشن غیرفعال است؛ یادآوری‌ها نمی‌رسند. <button type="button" onclick="_requestNotifPermission()">فعال‌سازی</button>'}</div>
        </div>
      </details>
      <details class="todo-edit-accordion todo-compact-section">
        <summary><span>ریزکارها</span><span class="todo-acc-hint" id="todo-subtasks-summary"></span><span class="todo-acc-chevron" aria-hidden="true">⌄</span></summary>
        <div class="todo-edit-accordion-body">
          ${_todoSubtaskEditorHtml()}
        </div>
      </details>
      <details class="todo-edit-accordion todo-compact-section"${(isGuest && canChooseAssignee) ? ' open' : ''}>
        <summary><span>مسئول و دسترسی</span><span class="todo-acc-hint" id="todo-access-summary"></span><span class="todo-acc-chevron" aria-hidden="true">⌄</span></summary>
        <div class="todo-edit-accordion-body">
          <div class="todo-grid2">
          <select class="form-input" id="todo-assignee" onchange="_onTodoAddAssigneeChange()" ${canChooseAssignee ? '' : 'disabled'}>${assigneeOptions}</select>
          <select class="form-input" id="todo-visibility"><option value="private" ${defaultVisibility === 'private' ? 'selected' : ''}>فقط من</option><option value="assignee" ${defaultVisibility === 'assignee' ? 'selected' : ''}>فقط مسئول انجام</option><option value="selected" ${defaultVisibility === 'selected' ? 'selected' : ''}>افراد انتخاب‌شده</option><option value="team" ${defaultVisibility === 'team' ? 'selected' : ''}>اعضای مجاز تیم</option></select>
          </div>
          ${_todoReviewerFieldHtml(null, selectedAssigneeId)}
          ${typeof _partnerShareFieldHtml === 'function' ? _partnerShareFieldHtml('todo') : ''}
        </div>
      </details>
      <details class="todo-edit-accordion todo-compact-section">
        <summary><span>بیشتر</span><span class="todo-acc-hint" id="todo-org-summary"></span><span class="todo-acc-chevron" aria-hidden="true">⌄</span></summary>
        <div class="todo-edit-accordion-body">
    <div class="form-group full">
      <label class="form-label">توضیحات</label>
      <textarea class="form-input" id="todo-note" rows="2" placeholder="جزئیات..."></textarea>
    </div>
    <div class="todo-sec" id="todo-sec-type">
      <div class="form-group full" style="display:none">
        <label class="form-label">دسته‌بندی</label>
        <div class="todo-chips">
          ${_buildCategoryButtons(defaultCategory)}
          <input type="hidden" id="todo-category" value="${defaultCategory}">
        </div>
      </div>
      <div class="form-group full">
        <label class="form-label">اولویت</label>
        <div class="todo-chips">
          ${_buildPriorityButtons(defaultPriority)}
          <input type="hidden" id="todo-priority" value="${defaultPriority}">
        </div>
      </div>
    </div>
      <div class="form-group full">
        <div class="todo-grid2">
          <select class="form-input" id="todo-requires-report"><option value="none">گزارش لازم نیست</option><option value="optional">گزارش اختیاری</option><option value="required">گزارش الزامی</option></select>
          <select class="form-input" id="todo-requires-attachment"><option value="none">فایل لازم نیست</option><option value="optional">فایل اختیاری</option><option value="required">فایل الزامی</option></select>
          <select class="form-input" id="todo-requires-signature" aria-label="امضای مشتری"><option value="none">امضا لازم نیست</option><option value="optional">امضا اختیاری</option><option value="required">امضا الزامی</option></select>
        </div>
        <label class="todo-check-row"><input type="checkbox" id="todo-requires-approval" style="width:16px;height:16px;accent-color:var(--accent)"> نیاز به تأیید مدیر دارد</label>
      </div>
      <div class="form-group full">
        <label class="form-label">شماره اولویت امروز</label>
        <select class="form-input" id="todo-main-today-rank">
          ${_todo135RankSelectHtml(presetRank)}
        </select>
        <div class="tp-desc" style="font-size:11px;color:var(--text3);margin-top:5px">اگر تاریخ کار امروز باشد، با همین شماره بالای لیست امروز می‌آید.</div>
      </div>
      <div class="form-group full">
        <label class="form-label">مرتبط با هدف</label>
        <select class="form-input" id="todo-goal">${_buildGoalSelectOptions('')}</select>
      </div>
        </div>
      </details>
    </div>
    ${_todoGcalCheckboxHtml(_todoGcalRemembered(), true)}
  `, [
    {label: '+ ذخیره', cls: 'btn-primary', action: 'saveTodo()'},
    {label: 'ذخیره و بعدی', cls: 'btn-secondary', action: '_tpSaveTodoAndNext()'},
  ], { overlayClass: 'tp-new-todo' + (window._todoFormDraft && window._todoFormDraft.form ? '' : ' tp-form-collapsed') });
  _invalidateQuickTodoSchedule();
  _startTodoDraft();
  _bindCompactTodoModal();
  window._tpQuickLive = [];
  _tpTravelInit(null);
  const quickInput = document.getElementById('todo-quick');
  quickInput?.addEventListener('compositionstart', _scheduleQuickTodoPreview);
  quickInput?.addEventListener('compositionend', _scheduleQuickTodoPreview);
  setTimeout(() => {
    initDatePickers();
    _updateTodoEndPreview();
    _onTodoRepeatChange(document.getElementById('todo-repeat')?.value || 'none');
    _tpCatTouchInit();
    _updateQuickTodoPreview();
    _tpBindTodoModalKeys();
    _tpQuickFormMarkMissing();
    _tpTodoModalChrome();
    _tpInitUnifiedTodoModal();
    document.getElementById('todo-time')?.addEventListener('change', _updateQuickTodoPreview);
    document.getElementById('todo-time')?.addEventListener('input', _updateQuickTodoPreview);
    document.getElementById('todo-date')?.addEventListener('change', _updateQuickTodoPreview);
    document.getElementById('todo-date')?.addEventListener('input', _updateQuickTodoPreview);
  }, 50);
}


function _onTodoRepeatChange(val) {
  const el = document.getElementById('weekdays-picker');
  if (el) el.style.display = val === 'custom_weekdays' ? 'block' : 'none';
  // کار جدید: تکرار روی دسته‌ی خودکار اثر دارد (کار تکراری ← روتین)
  if (document.getElementById('todo-quick') && typeof _updateQuickTodoPreview === 'function') _updateQuickTodoPreview();
}


function _toggleWeekDay(btn, day) {
  const active = btn.dataset.active === '1';
  if (active) {
    btn.dataset.active = '0';
    btn.style.background = 'var(--bg3)';
    btn.style.color = 'var(--text2)';
    btn.style.borderColor = 'var(--border2)';
  } else {
    btn.dataset.active = '1';
    btn.style.background = 'var(--accent)';
    btn.style.color = 'white';
    btn.style.borderColor = 'var(--accent)';
  }
  // update hidden input
  const days = ['sat','sun','mon','tue','wed','thu','fri']
    .filter(d => { const b = document.getElementById('wd-' + d); return b && b.dataset.active === '1'; });
  const inp = document.getElementById('todo-weekdays');
  if (inp) inp.value = days.join(',');
}


// انتخاب «افزودن به Google Calendar» برای کار جدید یادش می‌ماند (فقط وقتی به گوگل وصل است روشن شروع می‌شود)
// در دسترسی هم‌تیمی، رویداد را سرور با اتصال گوگل صاحب حساب ثبت می‌کند؛ پرسنل لازم نیست به گوگل وصل شود.
function _todoCalendarDeliveryHtml(t) {
  if (!t.sync_gcal || t._snapshot || t._occurrence || t.recurrence_parent_id != null || t.archived) return '';
  const failed = t.gcal_delivery === 'failed' || !t.date_jalali;
  const sent = !failed && t.gcal_event_id && t.gcal_delivery !== 'pending';
  const label = sent ? '✓ ثبت در گوگل' : !t.date_jalali ? 'تاریخ لازم است' : failed ? 'ارسال به گوگل ناموفق' : 'در انتظار ارسال به گوگل';
  const color = sent ? 'green' : failed ? 'red' : 'amber';
  const retry = !sent && t.date_jalali && !t.done && Number.isSafeInteger(Number(t.id))
    ? `<button type="button" class="tp-chip" style="color:inherit;cursor:pointer" onclick="event.stopPropagation();_retryTodoCalendar(${Number(t.id)},this)">↻ تلاش مجدد</button>` : '';
  return `<span class="tp-gcal-state" data-gcal-task="${escapeHtml(String(t.id))}" style="display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--${color})">📅 ${label}${retry}</span>`;
}

function _refreshTodoCalendarDelivery(t) {
  if (!t || !Number.isSafeInteger(Number(t.id))) return;
  document.querySelectorAll('[data-gcal-task="' + Number(t.id) + '"]').forEach(el => {
    el.outerHTML = _todoCalendarDeliveryHtml(t);
  });
}

async function _retryTodoCalendar(id, button) {
  const t = (_db.todos || []).find(x => String(x.id) === String(id));
  if (!t?.sync_gcal || button.disabled) return;
  const session = _teamAccessSession();
  const owner = session?.ownerUserId || _sbUser?.id;
  const workspace = _workspaceQuery();
  const original = _db;
  button.disabled = true;
  button.textContent = 'در حال ارسال…';
  try {
    if (!session && !t.gcal_insert_key && (!t.created_by || String(t.created_by) === String(owner))) {
      if (!_gcal.enabled) throw new Error('ابتدا Google Calendar را از تنظیمات وصل کنید.');
      _gcal.upsertEvent(t);
      return;
    }
    if (!owner || !_tpSyncTargetIsSafe('todo-delta')) throw new Error('اتصال به حساب را بررسی کنید.');
    const res = await _apiFetch('/api/data/' + encodeURIComponent(owner) + '/todos/' + id + '/calendar-retry' + workspace, {
      method: 'POST', body: JSON.stringify({ workspace: _currentAccountId() }),
    });
    if (!res.ok) throw new Error(res.status === 404 ? 'کار برای ارسال در دسترس نیست. همگام‌سازی و دسترسی را بررسی کنید.' : 'ارسال مجدد انجام نشد.');
    const status = await res.json();
    if (_db !== original || workspace !== _workspaceQuery() || !_db.todos.includes(t) || !t.sync_gcal) return;
    Object.assign(t, status);
    _save(false);
    if (t.gcal_delivery === 'failed') showToast('ارسال ناموفق بود. تاریخ و اتصال تقویم را بررسی کنید.', 'error');
    else if (t.gcal_event_id && t.gcal_delivery !== 'pending') showToast('در Google Calendar ثبت شد ✓','success');
    else showToast('سرور دوباره برای ثبت در گوگل تلاش می‌کند.', 'warning');
  } catch (e) {
    showToast(e.message || 'ارتباط با سرور برقرار نشد.', 'error');
  } finally {
    button.disabled = false;
    button.textContent = '↻ تلاش مجدد';
    if (_db === original) _refreshTodoCalendarDelivery(t);
  }
}

function _todoGcalTeamMode() {
  try { return typeof _gcal.requiresTeamOwnerCalendar === 'function' && _gcal.requiresTeamOwnerCalendar(); } catch (_) { return false; }
}
function _todoGcalRemembered() {
  try {
    const pref = localStorage.getItem('tp_todo_gcal_default');
    if (_todoGcalTeamMode()) return pref !== '0'; // پیش‌فرض روشن برای هم‌تیمی
    return !!_gcal.enabled && pref === '1';
  } catch (_) { return false; }
}
function _todoGcalCheckboxHtml(checked, isNew) {
  const team = _todoGcalTeamMode();
  if (isNew) {
    const tip = team
      ? 'ثبت در Google Calendar صاحب حساب (اگر صاحب حساب به گوگل وصل باشد)'
      : `افزودن به Google Calendar (${_gcal.calendarName()})` + (_gcal.enabled ? '' : ' — با زدن این تیک یک‌بار به گوگل وصل می‌شوی');
    return `<label class="todo-gcal-foot" title="${escapeHtml(tip)}">
        <input type="checkbox" id="todo-gcal" data-new="1" onchange="_onTodoGcalToggle(this)" ${checked ? 'checked' : ''}>
        <span>🗓️ گوگل کلندر</span>
        <span id="todo-gcal-count" class="todo-gcal-count" style="display:none"></span>
        <span id="todo-gcal-hint" style="display:none"></span>
      </label>`;
  }
  return `
    <div class="form-group full todo-gcal-group" style="margin-top:4px">
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;color:var(--text2);flex-wrap:wrap">
        <input type="checkbox" id="todo-gcal" ${isNew ? 'data-new="1"' : ''} onchange="_onTodoGcalToggle(this)" ${checked?'checked':''}>
        🗓️ ${team ? 'ثبت در Google Calendar صاحب حساب' : `افزودن به Google Calendar (${escapeHtml(_gcal.calendarName())})`}
        <span id="todo-gcal-count" class="todo-gcal-count" style="display:none"></span>
        <span id="todo-gcal-hint" style="display:${(_gcal.enabled || team)?'none':'inline'};font-size:11px;color:var(--amber)">(با زدن این تیک یک‌بار به گوگل وصل می‌شوی)</span>
      </label>
    </div>`;
}
// «۳ رویداد به تقویم اضافه می‌شود» — فقط در ثبت سریع و وقتی تیک روشن است
function _updateQuickTodoGcalCount(count) {
  const cb = document.getElementById('todo-gcal');
  const el = document.getElementById('todo-gcal-count');
  if (!el) return;
  if (count == null) {
    const ta = document.getElementById('todo-quick');
    count = ta && ta.value.trim() ? _collectQuickTodosForSave().length : 0;
  }
  const show = !!(cb && cb.checked && count > 0);
  el.style.display = show ? '' : 'none';
  if (show) el.textContent = count === 1 ? '· ۱ رویداد به تقویم اضافه می‌شود' : `· ${fa(count)} رویداد به تقویم اضافه می‌شود`;
}


async function _onTodoGcalToggle(cb) {
  await _onTodoGcalToggleInner(cb);
  if (cb.dataset.new === '1') { try { localStorage.setItem('tp_todo_gcal_default', cb.checked ? '1' : '0'); } catch (_) {} }
  _updateQuickTodoGcalCount();
}
async function _onTodoGcalToggleInner(cb) {
  if (_todoGcalTeamMode()) return; // اتصال گوگل پرسنل لازم نیست
  if (cb.checked && !_gcal.enabled) {
    cb.checked = false;
    cb.disabled = true;
    try {
      await _gcal.connect();
      cb.checked = _gcal.enabled;
    } catch (e) {
      showToast('اتصال ناموفق: ' + e.message, 'error');
    } finally {
      cb.disabled = false;
      const hint = document.getElementById('todo-gcal-hint');
      if (hint) hint.style.display = _gcal.enabled ? 'none' : 'inline';
    }
  }
}


function _isValidTodoJalaliDate(str) {
  const raw = String(str || '').trim();
  if (!raw) return true;
  const norm = typeof enDigits === 'function' ? enDigits(raw) : raw;
  const m = norm.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < 1200 || y > 1600 || mo < 1 || mo > 12 || d < 1) return false;
  const maxD = typeof _jalaliDaysInMonth === 'function' ? _jalaliDaysInMonth(y, mo) : (mo <= 6 ? 31 : 30);
  return d <= maxD;
}

function _todoCreateMetaFromForm() {
  const repeat = document.getElementById('todo-repeat')?.value || 'none';
  const weekdays = repeat === 'custom_weekdays'
    ? (document.getElementById('todo-weekdays')?.value || '')
    : '';
  const remindMin = parseInt(document.getElementById('todo-remind')?.value || '0');
  const isQuick = !!String(document.getElementById('todo-quick')?.value || '').trim();
  const formSched = isQuick ? { date: '', time: '' } : (() => { const c = _todoFormCollect(); return c && c.form ? _todoFormSchedule(c.form, c.form_values) : { date: '', time: '' }; })();
  const dateJalali = formSched.date || _quickTodoScheduleDefault('date').trim() || _todayJalaliStr();
  if (!_isValidTodoJalaliDate(dateJalali)) {
    return { error: 'تاریخ واردشده معتبر نیست؛ تاریخ شمسی صحیح وارد کن (مثلاً ۱۴۰۵/۱۰/۱۰)' };
  }
  const rawDurVal = String(document.getElementById('todo-duration')?.value || '').trim();
  if (rawDurVal && Number(typeof enDigits === 'function' ? enDigits(rawDurVal) : rawDurVal) < 0) {
    return { error: 'مدت زمان کار نمی‌تواند منفی باشد' };
  }
  const time = formSched.time || _quickTodoScheduleDefault('time');
  const durationMin = time ? (_todoDurationMinutes(document.getElementById('todo-duration')?.value || '30') || 30) : 0;
  const priority = document.getElementById('todo-priority')?.value || 'medium';
  const category = document.getElementById('todo-category')?.value || 'general';
  const goalId = document.getElementById('todo-goal')?.value || '';
  const mainTodayRank = _parseMainTodayRank(document.getElementById('todo-main-today-rank')?.value);
  const syncGcal = !!document.getElementById('todo-gcal')?.checked;
  const assigneeEl = document.getElementById('todo-assignee');
  const ownStaff = _todoSessionStaff();
  const note = document.getElementById('todo-note')?.value.trim() || '';

  const isGuest = _isTeamGuest();
  const canAssignOthers = _teamPerm('todo_create_others') || _teamPerm('todo_manage_staff');
  let assigneeId = assigneeEl?.value || (assigneeEl?.disabled && ownStaff ? String(ownStaff.id) : '');
  if (isGuest && ownStaff && !canAssignOthers) {
    assigneeId = String(ownStaff.id);
  }
  const forOwner = isGuest && assigneeId === '__owner__' && canAssignOthers;
  if (isGuest && _teamPerm('todo_create_self') && !ownStaff && !forOwner && (!canAssignOthers || !assigneeId)) {
    return { error: 'حساب پرسنلی شما شناسایی نشد' };
  }
  if (!_todoCanCreateForStaff(assigneeId)) {
    return { error: 'برای ساخت این چک‌لیست دسترسی نداری' };
  }
  const assignee = forOwner ? null : (_db.staff || []).find(s => staffIsPersonnel(s) && String(s.id) === String(assigneeId));
  let visibility = document.getElementById('todo-visibility')?.value || (forOwner ? 'team' : (assignee ? 'assignee' : 'private'));
  if (forOwner && (visibility === 'private' || visibility === 'assignee')) visibility = 'team';
  const invitedNames = (window._tpQuickInvitees || []).map(x => String(x.name || x.phone || x.email || '').trim()).filter(Boolean);
  const useChecklist = !!(window._tpQuickChecklistOn || document.getElementById('todo-use-completion-checklist')?.checked);
  const rawReqReport = document.getElementById('todo-requires-report')?.value || 'none';
  return {
    repeat, weekdays, remindMin, dateJalali, time, durationMin, priority, category, goalId,
    mainTodayRank, syncGcal, assignee, ownStaff, forOwner, visibility, note,
    requires_report: useChecklist && rawReqReport === 'none' ? 'optional' : rawReqReport,
    requires_attachment: document.getElementById('todo-requires-attachment')?.value || 'none',
    requires_signature: document.getElementById('todo-requires-signature')?.value || 'none',
    requires_approval: !!document.getElementById('todo-requires-approval')?.checked,
    reviewer_id: document.getElementById('todo-reviewer')?.value,
    completion_checklist: useChecklist ? _todoCompletionChecklistDefaults() : [],
    invited_names: invitedNames,
  };
}

function _buildTodoRecord(meta, fields) {
  const dateJalali = fields.dateJalali || meta.dateJalali;
  const time = fields.time != null ? fields.time : meta.time;
  const durationMin = time ? (Number(fields.durationMin) || Number(meta.durationMin) || 30) : 0;
  const title = fields.title;
  const note = fields.note != null ? fields.note : (meta.note || '');
  const id = _allocateTodoId();
  const assignee = meta.assignee;
  const ownStaff = meta.ownStaff;
  const forOwner = !!meta.forOwner;
  const mainTodayRank = fields.mainTodayRank != null ? fields.mainTodayRank : meta.mainTodayRank;
  return {
    id, title,
    note,
    manager_note: note,
    assignee_id: forOwner ? null : (assignee?.id || ownStaff?.id || null),
    assignee_email: forOwner
      ? ''
      : (assignee?.email ||
        ownStaff?.email ||
        (_isTeamGuest() ? _teamEmail() : '') ||
        ''),
    visibility: meta.visibility,
    shared_with: [],
    requires_report: meta.requires_report,
    requires_attachment: meta.requires_attachment,
    requires_signature: meta.requires_signature || 'none',
    requires_approval: meta.requires_approval,
    ..._todoReviewerFields(forOwner ? null : (assignee?.id || ownStaff?.id), meta.reviewer_id),
    ...(Array.isArray(meta.completion_checklist) && meta.completion_checklist.length ? { completion_checklist: meta.completion_checklist } : {}),
    ...(Array.isArray(meta.invited_names) && meta.invited_names.length ? { invited_names: meta.invited_names } : {}),
    owner_id: _todoActiveOwnerId() || 'local-owner',
    created_by: _sbUser?.id || 'local-owner',
    created_by_name: _sbUser?.name || '',
    date_jalali: dateJalali,
    scheduled_date: dateJalali,
    scheduledDate: dateJalali,
    time,
    duration_min: durationMin,
    repeat: meta.repeat,
    weekdays: meta.weekdays,
    priority: fields.priority || meta.priority,
    category: fields.category || meta.category,
    main_today_rank: _jalaliKey(dateJalali) === _jalaliToday() ? (mainTodayRank || 0) : 0,
    goal_id: meta.goalId ? +meta.goalId : null,
    remind_min: fields.remindMin != null ? Number(fields.remindMin) : meta.remindMin,
    sync_gcal: meta.syncGcal,
    gcal_event_id: null,
    gcal_calendar_id: meta.syncGcal ? _gcal.calendarId() : null,
    subtasks: _normalizeTodoSubtasks(fields.subtasks),
    done: false, done_at: null, completedAt: null, completed_at: null, archived: false, status: 'pending',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function _applyTodoMainTodayRank(newTodo) {
  const extras = _clearConflictingTodo135Ranks(newTodo.main_today_rank, newTodo.id, _todo135PersonKey(newTodo));
  return extras.length > 0;
}

async function _commitNewTodos(created, relatedRankChanged) {
  const partnerShare = typeof _partnerReadShare === 'function' ? _partnerReadShare() : null;
  created.forEach(newTodo => {
    if (newTodo.remind_min > 0 && newTodo.time && newTodo.date_jalali) {
      _scheduleTodoNotification(newTodo.id, newTodo.title, newTodo.date_jalali, newTodo.time, newTodo.remind_min);
    }
    if (newTodo.sync_gcal && newTodo.date_jalali) _gcal.upsertEvent(newTodo);
  });
  closeModal();
  window._tpQuickChecklistOn = undefined;
  if ((window._tpQuickInvitees || []).length) setTimeout(() => { _tpQuickSendInvites(created); }, 600);
  const ownerCreated = typeof _isTeamGuest === 'function' && _isTeamGuest() && created.length && created.every(t => !t.assignee_id && !t.staff_id && !t.assignee_email);
  const ownerName = ownerCreated && typeof _todoEmployerLabel === 'function' ? (_todoEmployerLabel() || 'مدیر') : 'مدیر';
  const savedToast = ownerCreated
    ? (created.length === 1 ? `کار برای ${ownerName} ثبت شد (در «کارهای من» مدیر دیده می‌شود) ✓` : `${fa(created.length)} کار برای ${ownerName} ثبت شد (در «کارهای من» مدیر دیده می‌شود) ✓`)
    : (created.length === 1 ? 'کار روی دستگاه ذخیره شد ✓' : `${fa(created.length)} کار روی دستگاه ذخیره شد ✓`);
  showToast(savedToast, 'success');
  // کاری که از راهنمای هوشمند، مرکز دانش یا صفحه دیگری ثبت شد، صفحه فعلی و عنوان نوار بالا را خراب نکند.
  const repaint = () => (typeof currentPage === 'string' && currentPage !== 'todolist' ? renderPage() : renderTodoList());
  repaint();
  await new Promise(resolve => requestAnimationFrame(() => resolve()));
  _save(true, { scheduleServerSync: false });
  if (typeof _partnerSaveTodos === 'function') void _partnerSaveTodos(created, partnerShare);
  window._todoSaveInProgress = false;
  const syncPromise = relatedRankChanged
    ? _syncToServer()
    : _syncTodoDelta(created[0], 'create', created.slice(1));
  const ids = created.map(t => t.id);
  void syncPromise.then(async syncRes => {
    if (syncRes && syncRes.status === 403 && _teamAccessSession()) {
      _db.todos = _db.todos.filter(t => !ids.includes(t.id));
      _save();
      showToast('ذخیره کار رد شد؛ دسترسی هم‌تیمی را بررسی کن', 'error');
      await _loadFromServer();
      repaint();
    }
  });
}

async function saveTodo() {
  if (window._todoSaveInProgress) return;
  window._todoSaveInProgress = true;
  _todosInit();
  const quickRaw = document.getElementById('todo-quick')?.value || '';
  const quickItems = typeof _tpQuickApplyOverrides === 'function' ? _tpQuickApplyOverrides(_collectQuickTodosForSave(), false) : _collectQuickTodosForSave();
  if (quickRaw.trim()) {
    if (!quickItems.length) {
      window._todoSaveInProgress = false;
      showToast('در متن سریع کاری تشخیص داده نشد', 'error');
      return;
    }
    const meta = _todoCreateMetaFromForm();
    if (meta.error) { window._todoSaveInProgress = false; showToast(meta.error, 'error'); return; }
    // یادآوریِ آمده از پیش‌فرض دسته برای کار بدون ساعت جلوی ذخیره را نمی‌گیرد
    if (window._tpCatRemindAuto && !quickItems.some(item => item.time)) meta.remindMin = 0;
    const perForms = _quickTodoFormsForSave(quickItems);
    quickItems.forEach((item, i) => {
      const pf = perForms[i];
      if (!pf || !pf.form) return;
      const sc = _todoFormSchedule(pf.form, pf.form_values);
      if (sc.date) item.dateJalali = sc.date;
      if (sc.time) { item.time = sc.time; if (!item.durationMin) item.durationMin = _quickTodoItemMinutes(item); }
      // مدت فرم = مدت کار (وگرنه در گوگل کلندر همان ۳۰ دقیقه می‌نشیند)
      const formDur = item.durationManual ? 0 : _todoFormDuration(pf.form, pf.form_values, item.time);
      if (formDur) item.durationMin = formDur;
    });
    const anyRemind = quickItems.some(item => (item.remindMin != null ? item.remindMin : meta.remindMin) > 0);
    if (anyRemind && !quickItems.some(item => item.time)) {
      window._todoSaveInProgress = false;
      showToast('برای ارسال نوتیفیکیشن، ساعت کار را مشخص کن', 'error');
      _focusTodoInvalidField('todo-time');
      return;
    }
    if (anyRemind && !(await _ensureReminderPushEnabled('notif-status'))) {
      window._todoSaveInProgress = false;
      return;
    }
    const subtasks = _takeTodoSubtaskDraftForSave();
    const _tpFocusRanks = _tpQuickFocusRankList();
    const single = quickItems.length === 1;
    const created = quickItems.map(item => _buildTodoRecord(meta, {
      title: item.title,
      dateJalali: item.dateJalali,
      time: item.time,
      durationMin: item.durationMin,
      category: item.category,
      priority: item.priority || '',
      note: item.note || (single ? meta.note : ''),
      mainTodayRank: (window._tpQuickFocus && _jalaliKey(item.dateJalali) === _jalaliToday() && _tpFocusRanks.length) ? _tpFocusRanks.shift() : (single && !window._tpQuickFocus ? meta.mainTodayRank : 0),
      remindMin: item.remindMin != null ? item.remindMin : meta.remindMin,
      subtasks: (item.subtasks || []).length
        ? _normalizeTodoSubtasks(item.subtasks.map(text => ({ text })).concat(single ? subtasks.map(x => ({ text: x.text, done: x.done, defer_to: x.defer_to })) : []))
        : (single ? subtasks : []),
    }));
    if (_isTeamGuest() && !meta.forOwner && created.some(t => !t.assignee_id && !t.assignee_email)) {
      window._todoSaveInProgress = false;
      showToast('کار بدون مسئول ذخیره نمی‌شود', 'error');
      return;
    }
    created.forEach((t, i) => { _tpCustomerPickApply(t); if (perForms[i]) _todoFormApply(t, perForms[i]); });
    const quickRankChanged = single && created[0].main_today_rank > 0 && !window._tpQuickFocus ? _applyTodoMainTodayRank(created[0]) : false;
    created.forEach(t => _db.todos.push(t));
    _todoRememberLastForm();
    _tpCatDefaultsRemember(created[0] && created[0].category, created);
    await _commitNewTodos(created, quickRankChanged);
    return;
  }

  // حالت سریع با متن خالی ولی فرم پر: عنوان از نام فرد (یا نام فرم) ساخته می‌شود
  const title = document.getElementById('todo-title')?.value.trim() || _tpTitleFromForm();
  if (!title) { window._todoSaveInProgress = false; showToast('یک خط در کادر بالا بنویس؛ مثلاً «فردا ساعت ۱۰ تماس با علی»', 'error'); document.getElementById('todo-quick')?.focus(); return; }
  _tpApplyFocusToSingleTodo();
  const meta = _todoCreateMetaFromForm();
  if (meta.error) { window._todoSaveInProgress = false; showToast(meta.error, 'error'); return; }
  if (window._tpCatRemindAuto && !meta.time) meta.remindMin = 0;
  if (meta.remindMin > 0 && !meta.time) {
    window._todoSaveInProgress = false;
    showToast('برای ارسال نوتیفیکیشن، ساعت کار را مشخص کن', 'error');
    _focusTodoInvalidField('todo-time');
    return;
  }
  if (meta.remindMin > 0 && !(await _ensureReminderPushEnabled('notif-status'))) {
    window._todoSaveInProgress = false;
    return;
  }
  const newTodo = _buildTodoRecord(meta, { title, subtasks: _takeTodoSubtaskDraftForSave() });
  _tpCustomerPickApply(newTodo);
  _todoFormApply(newTodo, _todoFormCollect());
  if (_isTeamGuest() && !meta.forOwner && !newTodo.assignee_id && !newTodo.assignee_email) {
    window._todoSaveInProgress = false;
    showToast('کار بدون مسئول ذخیره نمی‌شود', 'error');
    return;
  }
  const relatedRankChanged = _applyTodoMainTodayRank(newTodo);
  _db.todos.push(newTodo);
  _todoRememberLastForm();
  _tpCatDefaultsRemember(newTodo.category, [newTodo]);
  await _commitNewTodos([newTodo], relatedRankChanged);
}


function _openTodoReadonly(id) {
  const t = _db.todos.find(x => x.id == id);
  if (!t) return;
  openModal('جزئیات کار', `
    <div style="display:grid;gap:10px;font-size:13px;color:var(--text2);line-height:1.9">
      <div><b style="color:var(--text)">عنوان:</b> ${escapeHtml(t.title || '')}</div>
      ${t.manager_note || t.note ? `<details open style="border:1px solid var(--border);border-radius:10px;padding:9px;background:var(--bg2)"><summary style="cursor:pointer;font-weight:800;color:var(--text)">توضیحات مدیر</summary><div style="margin-top:7px">${escapeHtml(t.manager_note || t.note || '')}</div></details>` : ''}
      ${_todoCustomerChipHtml(t)}
      ${_todoFormViewHtml(t)}
      <div><b style="color:var(--text)">مسئول:</b> ${escapeHtml(_todoAssigneeLabel(t) || '—')}</div>
      ${(typeof _isTeamGuest === 'function' && _isTeamGuest() && _todoEmployerLabel()) ? `<div><b style="color:var(--text)">کارفرما:</b> 🏢 ${escapeHtml(_todoEmployerLabel())}</div>` : ''}
      <div><b style="color:var(--text)">تاریخ:</b> ${DateService.disp(_todoScheduledDate(t) || '')} ${t.time ? ' · ' + escapeHtml(_todoTimeRangeLabel(t)) : ''}</div>
      <div><b style="color:var(--text)">وضعیت:</b> ${_todoStatusLabel(t)}</div>
      ${_todoCompletionSummaryHtml(t)}
      ${_todoReturnNoteHtml(t)}
      ${_todoReviewButtonsHtml(t, true)}
      ${_todoSubtasks(t).length ? `<div><b style="color:var(--text)">ریزکارها:</b></div>${_todoSubtasksBlockHtml(t)}` : ''}
    </div>
  `, [{label:'بستن', cls:'btn-ghost', action:'closeModal()'}]);
}


function openEditTodo(id) {
  _todosInit();
  const t = _db.todos.find(x => x.id == id);
  if (!t) return;
  _tpCustomerPickReset(t.student_id, false);
  _tpCustomerPickEnsureLoaded().then(() => { _tpCustomerPickRender(); _tpCustomerSuggestRefresh(); });
  if (!_todoCanEdit(t)) { _openTodoReadonly(id); return; }
  _requestNotificationPermission();
  window._todoSubtaskDraft = _todoSubtasks(t);

  const weekDays = [
    {key:'sat', label:'ش'}, {key:'sun', label:'ی'}, {key:'mon', label:'د'},
    {key:'tue', label:'س'}, {key:'wed', label:'چ'}, {key:'thu', label:'پ'}, {key:'fri', label:'ج'}
  ];
  const savedWeekdays = (t.weekdays || '').split(',').filter(Boolean);
  const weekBtns = weekDays.map(d => {
    const active = savedWeekdays.includes(d.key);
    return '<button type="button" id="wd-' + d.key + '" data-active="' + (active?'1':'0') + '" onclick="_toggleWeekDay(this,\'' + d.key + '\')" ' +
      'style="width:34px;height:34px;border-radius:50%;border:1.5px solid var(--border2);' +
      'background:' + (active?'var(--accent)':'var(--bg3)') + ';' +
      'color:' + (active?'white':'var(--text2)') + ';' +
      'cursor:pointer;font-size:12px;font-weight:600;font-family:var(--font)">' + d.label + '</button>';
  }).join('');

  const repeatVal = t.repeat || 'none';
  const editNotePreview = t.note ? escapeHtml(String(t.note).replace(/\s+/g, ' ').slice(0, 110)) : 'افزودن توضیحات...';
  openModal('✏️ ویرایش کار', `
    <div class="todo-edit-form">
        <div class="form-group full">
          <label class="form-label">عنوان کار *</label>
          <input class="form-input" id="todo-title" value="${escapeHtml(t.title)}" oninput="_tpCustomerSuggestRefresh()" autofocus>
        </div>
      <div class="todo-compact-time"><div class="todo-compact-time-title"><span>زمان</span> <small id="todo-shared-time-label" hidden>(یک بار، برای کار و فرم)</small></div>
        <div class="todo-compact-time-grid">

          <div class="todo-compact-shortcuts todo-date-quick-row">
            <button type="button" onclick="_setTodoDateShortcut('today')">امروز</button>
            <button type="button" onclick="_setTodoDateShortcut('tomorrow')">فردا</button>
            <button type="button" onclick="_setTodoDateShortcut('nextweek')">هفته دیگر</button>
          </div>
          <div class="form-group">
            <label class="form-label" for="todo-date">تاریخ</label>
            <input class="form-input jdate" id="todo-date" value="${escapeHtml(t.date_jalali||'')}">
          </div>
          <div class="form-group">
            <label class="form-label">ساعت</label>
            <input class="form-input" id="todo-time" type="time" value="${t.time||''}" onchange="_updateTodoEndPreview()" oninput="_updateTodoEndPreview()" style="direction:ltr">
          </div>
        </div>
        ${_todoDurationRowHtml(_todoDurationMinutes(t) || 30)}
        <div id="todo-end-preview" class="todo-edit-summary-line">با انتخاب ساعت، زمان پایان نمایش داده می‌شود</div>
        ${_tpTravelBoxHtml()}
        <div id="todo-edit-conflicts" class="todo-edit-conflicts" data-id="${escapeHtml(String(t.id))}" aria-live="polite"></div>
      </div>
        <div class="form-group full">
          <label class="form-label">مشتری مرتبط</label>
          <div id="tp-cust-suggest"></div>
          <div id="tp-cust-box" class="tp-cust-box" data-quick="0">${_tpCustomerPickerInner()}</div>
          <div class="tp-desc" style="font-size:11px;color:var(--text3);margin-top:5px">این کار روی ستون همین مشتری در «امور مشتریان» دیده می‌شود.</div>
        </div>
      ${_todoFormBlockHtml(t)}
      <details class="todo-edit-accordion todo-compact-section">
        <summary><span>یادآوری و تکرار</span><span class="todo-acc-hint" id="todo-reminder-summary"></span><span class="todo-acc-chevron" aria-hidden="true">⌄</span></summary>
        <div class="todo-edit-accordion-body">
        <div class="todo-edit-grid-2">
          <div class="form-group">
            <label class="form-label">تکرار</label>
            <select class="form-input" id="todo-repeat" onchange="_onTodoRepeatChange(this.value)">
              <option value="none" ${repeatVal==='none'?'selected':''}>بدون تکرار</option>
              <option value="daily" ${repeatVal==='daily'?'selected':''}>روزانه</option>
              <option value="every2days" ${repeatVal==='every2days'?'selected':''}>یک روز در میان</option>
              <option value="weekly" ${repeatVal==='weekly'?'selected':''}>هفتگی</option>
              <option value="custom_weekdays" ${repeatVal==='custom_weekdays'?'selected':''}>روزهای خاص هفته</option>
              <option value="monthly" ${repeatVal==='monthly'?'selected':''}>ماهانه</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">یادآوری</label>
            <select class="form-input" id="todo-remind">
              <option value="0" ${!t.remind_min?'selected':''}>بدون یادآوری</option>
              <option value="5" ${t.remind_min===5?'selected':''}>۵ دقیقه قبل</option>
              <option value="10" ${t.remind_min===10?'selected':''}>۱۰ دقیقه قبل</option>
              <option value="15" ${t.remind_min===15?'selected':''}>۱۵ دقیقه قبل</option>
              <option value="30" ${t.remind_min===30?'selected':''}>۳۰ دقیقه قبل</option>
              <option value="60" ${t.remind_min===60?'selected':''}>۱ ساعت قبل</option>
              <option value="120" ${t.remind_min===120?'selected':''}>۲ ساعت قبل</option>
              <option value="1440" ${t.remind_min===1440?'selected':''}>۱ روز قبل</option>
            </select>
          </div>
        </div>
        <div id="weekdays-picker" style="display:${repeatVal==='custom_weekdays'?'block':'none'}">
          <label class="form-label" style="margin-bottom:8px">روزهای هفته:</label>
          <div style="display:flex;gap:6px;flex-wrap:wrap">${weekBtns}</div>
          <input type="hidden" id="todo-weekdays" value="${t.weekdays||''}">
        </div>
        </div>
      </details>
      <details class="todo-edit-accordion todo-compact-section">
        <summary><span>ریزکارها</span><span class="todo-acc-hint" id="todo-subtasks-summary"></span><span class="todo-acc-chevron" aria-hidden="true">⌄</span></summary>
        <div class="todo-edit-accordion-body">
          ${_todoSubtaskEditorHtml()}
        </div>
      </details>
      <details class="todo-edit-accordion todo-compact-section">
        <summary><span>مسئول و دسترسی</span><span class="todo-acc-hint" id="todo-access-summary"></span><span class="todo-acc-chevron" aria-hidden="true">⌄</span></summary>
        <div class="todo-edit-accordion-body">
        <div class="todo-edit-grid-2">
          <div class="form-group">
            <label class="form-label">مسئول انجام</label>
            <select class="form-input" id="todo-assignee" onchange="_suggestTodoVisibilityForAssignee()" ${(_isTeamGuest() && !_teamPerm('todo_edit_manager') && !_teamPerm('todo_manage_staff')) ? 'disabled' : ''}>${_isTeamGuest() ? `<option value="__owner__" ${(!t.assignee_id && !t.staff_id && !t.assignee_email) ? 'selected' : ''}>${escapeHtml(_todoOwnerOptionLabel())}</option>` : `<option value="" ${(!t.assignee_id && !t.staff_id && !t.assignee_email) ? 'selected' : ''}>کار شخصی من</option>`}${_staffRowsForPick((_db.staff||[]).filter(staffIsPersonnel)).map(s=>`<option value="${s.id}" ${String(t.assignee_id||t.staff_id||'')===String(s.id)?'selected':''}>${escapeHtml(_staffOptionText(s))}</option>`).join('')}</select>
          </div>
          <div class="form-group">
            <label class="form-label">سطح دسترسی</label>
            <select class="form-input" id="todo-visibility"><option value="private" ${(t.visibility||'private')==='private'?'selected':''}>فقط من</option><option value="assignee" ${t.visibility==='assignee'?'selected':''}>فقط مسئول انجام</option><option value="selected" ${t.visibility==='selected'?'selected':''}>افراد انتخاب‌شده</option><option value="team" ${t.visibility==='team'?'selected':''}>اعضای مجاز تیم</option></select>
          </div>
        </div>
        ${_todoReviewerFieldHtml(t, t.assignee_id || t.staff_id)}
        ${typeof _partnerShareFieldHtml === 'function' ? _partnerShareFieldHtml('todo', `pj-t-${t.id}`) : ''}
        </div>
      </details>
      <details class="todo-edit-accordion todo-compact-section">
        <summary><span>بیشتر</span><span class="todo-acc-hint" id="todo-org-summary"></span><span class="todo-acc-chevron" aria-hidden="true">⌄</span></summary>
        <div class="todo-edit-accordion-body">
        <details class="todo-note-disclosure">
          <summary>
            <span>جزئیات</span>
            <span class="todo-note-preview">${editNotePreview}</span>
            <span class="todo-acc-chevron">⌄</span>
          </summary>
          <div class="todo-note-body">
            <textarea class="form-input" id="todo-note" rows="2" placeholder="جزئیات...">${escapeHtml(t.note||'')}</textarea>
          </div>
        </details>
          <div>
          <div class="form-group">
            <label class="form-label">شماره اولویت امروز</label>
            <select class="form-input" id="todo-main-today-rank">
              ${_todo135RankSelectHtml(t.main_today_rank)}
            </select>
            <div class="tp-desc" style="font-size:10px;color:var(--text3);margin-top:5px;line-height:1.6">اگر تاریخ کار امروز باشد، با همین شماره بالای لیست امروز می‌آید.</div>
          </div>
          </div>
          <div class="todo-edit-subgrid">
            <div class="form-group">
              <label class="form-label">دسته‌بندی</label>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${_buildCategoryButtons(t.category||'general')}
                <input type="hidden" id="todo-category" value="${escapeHtml(t.category||'general')}">
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">اولویت</label>
              <div style="display:flex;gap:6px">
                ${_buildPriorityButtons(t.priority||'medium')}
                <input type="hidden" id="todo-priority" value="${t.priority||'medium'}">
              </div>
            </div>
          </div>
          <div class="form-group full" style="margin-top:12px">
            <label class="form-label">مرتبط با هدف (اختیاری)</label>
            <select class="form-input" id="todo-goal" onchange="_refreshTodoOrgSummary()">${_buildGoalSelectOptions(t.goal_id||'')}</select>
          </div>
          <div class="todo-acc-hint" id="todo-extra-summary"></div>
          <div class="todo-edit-grid-2">
            <div class="form-group">
              <label class="form-label">گزارش انجام کار</label>
              <select class="form-input" id="todo-requires-report" onchange="_refreshTodoExtraSummary()"><option value="none" ${(t.requires_report||'none')==='none'?'selected':''}>گزارش لازم نیست</option><option value="optional" ${t.requires_report==='optional'?'selected':''}>گزارش اختیاری</option><option value="required" ${t.requires_report==='required'?'selected':''}>گزارش الزامی</option></select>
            </div>
            <div class="form-group">
              <label class="form-label">فایل و پیوست</label>
              <select class="form-input" id="todo-requires-attachment" onchange="_refreshTodoExtraSummary()"><option value="none" ${(t.requires_attachment||'none')==='none'?'selected':''}>فایل لازم نیست</option><option value="optional" ${t.requires_attachment==='optional'?'selected':''}>فایل اختیاری</option><option value="required" ${t.requires_attachment==='required'?'selected':''}>فایل الزامی</option></select>
            </div>
            <div class="form-group">
              <label class="form-label" for="todo-requires-signature">امضای مشتری</label>
              <select class="form-input" id="todo-requires-signature" onchange="_refreshTodoExtraSummary()" ${_todoCanSetReview() ? '' : 'disabled'}><option value="none" ${(t.requires_signature||'none')==='none'?'selected':''}>امضا لازم نیست</option><option value="optional" ${t.requires_signature==='optional'?'selected':''}>امضا اختیاری</option><option value="required" ${t.requires_signature==='required'?'selected':''}>امضا الزامی</option></select>
            </div>
          </div>
          <label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:12px;color:var(--text2);cursor:pointer"><input type="checkbox" id="todo-requires-approval" onchange="_refreshTodoExtraSummary()" ${t.requires_approval?'checked':''} ${_todoCanSetReview() ? '' : 'disabled'} style="width:16px;height:16px;accent-color:var(--accent)"> نیاز به تأیید مدیر دارد</label>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px">
            <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text2);cursor:pointer"><input type="checkbox" id="todo-use-completion-checklist" ${Array.isArray(t.completion_checklist) && t.completion_checklist.length ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--accent)"> سوالات پایان کار هنگام تیک زدن</label>
            ${!_isTeamGuest() ? `<button type="button" class="btn btn-ghost btn-sm" style="font-size:11px;padding:2px 8px" onclick="_openCompletionChecklistEditor()">⚙️ تنظیم سوالات</button>` : ''}
          </div>
          ${_todoCompletionSummaryHtml(t)}
          ${_todoReturnNoteHtml(t)}
          ${_todoReviewButtonsHtml(t, true)}
          <div style="margin-top:10px;font-size:11px;padding:7px 10px;border-radius:8px;
            background:${'Notification' in window && Notification.permission==='granted'?'rgba(62,207,142,.1)':'rgba(251,191,36,.1)'};
            color:${'Notification' in window && Notification.permission==='granted'?'var(--green)':'var(--amber)'}">
            ${'Notification' in window && Notification.permission==='granted'
              ? 'نوتیفیکیشن فعال است'
              : 'نوتیفیکیشن غیرفعال — <button onclick="_requestNotifPermission()" style="background:none;border:none;cursor:pointer;color:var(--amber);font-size:11px;font-family:var(--font);text-decoration:underline">فعال‌سازی</button>'}
          </div>
          ${_todoGcalCheckboxHtml(t.sync_gcal)}
        </div>
      </details>
    </div>
  `, [
    {label: '💾 ذخیره', cls: 'btn-primary', action: 'updateTodo(' + id + ')'},
    {label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()'},
  ], { overlayClass: 'todo-edit-modal' });
  _bindCompactTodoModal();
  _refreshTodoSharedTime(true);
  _todoFormRepairDuration(t);
  _startTodoDraft(id, t);
  _tpExtraSummary();
  _tpTravelInit(t);
  if (!t.done) _todoEditConflictsRefresh();
  setTimeout(() => { initDatePickers(); _updateTodoEndPreview(); }, 50);
}


function _setTodoDateShortcut(when) {
  const [jy, jm, jd] = _todayJalali();
  let targetJalali;
  if (when === 'today') {
    targetJalali = _formatJalali(jy, jm, jd);
  } else if (when === 'tomorrow') {
    const greg = jalaliToGregorian(jy, jm, jd);
    const d = new Date(greg[0], greg[1]-1, greg[2]+1);
    const j = gregorianToJalali(d.getFullYear(), d.getMonth()+1, d.getDate());
    targetJalali = _formatJalali(...j);
  } else if (when === 'nextweek') {
    const greg = jalaliToGregorian(jy, jm, jd);
    const d = new Date(greg[0], greg[1]-1, greg[2]+7);
    const j = gregorianToJalali(d.getFullYear(), d.getMonth()+1, d.getDate());
    targetJalali = _formatJalali(...j);
  }
  const inp = document.getElementById('todo-date');
  if (inp && targetJalali) {
    inp.value = targetJalali;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  }
}


function _suggestTodoVisibilityForAssignee() {
  const assignee = document.getElementById('todo-assignee')?.value || '';
  const visibility = document.getElementById('todo-visibility');
  if (!visibility) return;
  if (assignee === '__owner__') {
    if (!visibility.value || visibility.value === 'private' || visibility.value === 'assignee') visibility.value = 'team';
  } else if (assignee && (!visibility.value || visibility.value === 'private')) {
    visibility.value = 'assignee';
  } else if (!assignee && visibility.value === 'assignee') {
    visibility.value = 'private';
  }
  _todoReviewerSync(assignee);
  _tpExtraSummary();
}

function _onTodoAddAssigneeChange() {
  _suggestTodoVisibilityForAssignee();
  _updateQuickTodoPreview();
}


function _tpExtraSummary() {
  if (!document.getElementById('todo-reminder-summary')) return;
  const field = id => document.getElementById('todo-' + id);
  const selected = id => {
    const select = field(id);
    const label = select?.options?.[select.selectedIndex]?.text || '';
    return _tpIsEn() ? (window.TP_I18N_EN?.tr(label) || label) : label;
  };
  const set = (id, value) => {
    const el = field(id);
    if (el) el.textContent = value;
  };
  set('reminder-summary', [selected('remind'), selected('repeat')].filter(Boolean).join(' · '));
  const subtasks = window._todoSubtaskDraft || [];
  const done = subtasks.filter(t => t.done).length;
  set('subtasks-summary', _tpIsEn() ? (subtasks.length ? done + ' of ' + subtasks.length + ' done' : 'None')
    : (subtasks.length ? fa(done) + ' از ' + fa(subtasks.length) + ' انجام شده' : 'ندارد'));
  set('access-summary', [field('assignee')?.value ? selected('assignee') : (_tpIsEn() ? 'Me' : 'خودم'), selected('visibility'), field('reviewer')?.value ? (_tpIsEn() ? 'Review: ' : 'بررسی: ') + field('reviewer').options[field('reviewer').selectedIndex].text : ''].filter(Boolean).join(' · '));
  const formSummary = field('form-summary');
  if (formSummary) {
    const form = window._todoFormDraft?.form;
    const fields = form?.fields || [];
    const filled = fields.filter(f => field('ff-' + f.id)?.value.trim()).length;
    const count = _tpIsEn() ? filled + ' of ' + fields.length + ' filled' : fa(filled) + ' از ' + fa(fields.length) + ' پر شده';
    formSummary.textContent = form ? form.name + ' — ' + count : 'بدون فرم';
  }
  _refreshTodoOrgSummary();
  _refreshTodoExtraSummary();
}

function _todoSharedScheduleActive() {
  return !document.getElementById('todo-quick')?.value.trim();
}

function _refreshTodoSharedTime(loadForm = false) {
  const modal = document.getElementById('modal-overlay');
  if (!modal) return;
  const shared = _todoSharedScheduleActive();
  modal.classList.toggle('todo-shared-time', shared);
  const fields = modal.querySelectorAll('[data-todo-shared-schedule] .todo-ff');
  const label = document.getElementById('todo-shared-time-label');
  if (label) label.hidden = !shared || !fields.length;
  if (!loadForm || !shared || !modal.classList.contains('todo-edit-modal')) return;
  for (const kind of ['date', 'time']) {
    const input = document.getElementById('todo-' + kind);
    if (!input) continue;
    const linked = modal.querySelector('[data-todo-shared-schedule="' + kind + '"] .todo-ff');
    const normalize = kind === 'date' ? _todoFormNormDate : _todoFormNormTime;
    input.dataset.todoBaseSchedule ??= input.value;
    input.value = (linked && normalize(linked.value)) || input.dataset.todoBaseSchedule;
  }
}

function _bindCompactTodoModal() {
  const modal = document.getElementById('modal-overlay');
  if (!modal) return;
  const sync = event => {
    const field = event.target;
    _todoEditConflictsSoon();
    if (!String(field.id).startsWith('tp-travel')) setTimeout(_tpTravelRefresh, 0);
    if (field.id === 'todo-quick') {
      if (_todoSharedScheduleActive() !== modal.classList.contains('todo-shared-time')) _refreshTodoSharedTime();
      return;
    }
    const kind = field.id === 'todo-date' ? 'date' : field.id === 'todo-time' ? 'time' : '';
    if (kind && document.getElementById('todo-quick')) {
      field.dataset.quickTodoManual = '1';
      delete field.dataset.quickTodoDefault;
    }
    if (kind && _todoSharedScheduleActive()) {
      field.dataset.todoBaseSchedule = field.value;
      const linked = modal.querySelector('[data-todo-shared-schedule="' + kind + '"] .todo-ff');
      if (linked && linked.value !== field.value) {
        linked.value = field.value;
        window._tpFormTouched = true;
        _tpQuickFormMarkMissing();
      }
    }
    if (kind === 'time') _todoFormSyncDuration('start');
    if (field.id === 'todo-duration') {
      if (document.getElementById('todo-quick')) {
        field.dataset.quickTodoManual = '1';
        delete field.dataset.quickTodoDefault;
      }
      _todoFormWriteDuration();
      if (event.type === 'input' && String(document.getElementById('todo-quick')?.value || '').trim()) {
        clearTimeout(_tpQuickFormTimer);
        _tpQuickFormTimer = setTimeout(() => _updateQuickTodoPreview(), 250);
      }
    }
    _tpExtraSummary();
  };
  modal.addEventListener('input', sync, true);
  modal.addEventListener('change', sync, true);
  _refreshTodoSharedTime();
  _tpExtraSummary();
}

function _focusTodoInvalidField(id) {
  const field = document.getElementById(id);
  if (!field) return;
  for (let parent = field.parentElement; parent; parent = parent.parentElement) {
    if (parent.tagName === 'DETAILS') parent.open = true;
    if (parent.id === 'modal-overlay') break;
  }
  field.focus({ preventScroll: true });
  field.scrollIntoView({ block: 'nearest' });
}

function _refreshTodoOrgSummary() {
  const el = document.getElementById('todo-org-summary');
  if (!el) return;
  const catLabels = {clients:'مشتریان', routine:'روتین‌ها', general:'کاری', personal:'شخصی'};
  const priorityLabels = {low:'پایین', medium:'متوسط', high:'بالا', urgent:'فوری'};
  const cat = document.getElementById('todo-category')?.value || 'general';
  const priority = document.getElementById('todo-priority')?.value || 'medium';
  const goal = document.getElementById('todo-goal');
  const goalText = goal?.value ? (goal.options[goal.selectedIndex]?.text || 'هدف انتخاب‌شده') : 'بدون هدف';
  const rank = document.getElementById('todo-main-today-rank')?.value;
  const en = _tpIsEn();
  const enCategories = { clients: 'Clients', routine: 'Routine', general: 'Work', personal: 'Personal' };
  const enPriorities = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };
  const bits = en ? [enCategories[cat] || 'Work', (enPriorities[priority] || 'Medium') + ' priority']
    : [catLabels[cat] || 'کاری', 'اولویت ' + (priorityLabels[priority] || 'متوسط')];
  if (goal?.value) bits.push(goalText);
  if (Number(rank) > 0) bits.push(en ? 'Rank ' + rank : 'شماره ' + fa(rank));
  if (document.getElementById('todo-note')?.value.trim()) bits.push(en ? 'Notes' : 'توضیحات');
  for (const id of ['todo-requires-report', 'todo-requires-attachment', 'todo-requires-signature']) {
    const select = document.getElementById(id);
    if (!select?.value || select.value === 'none') continue;
    const label = select.options[select.selectedIndex]?.text || '';
    bits.push(en ? (window.TP_I18N_EN?.tr(label) || label) : label);
  }
  if (document.getElementById('todo-requires-approval')?.checked) bits.push(en ? 'Approval' : 'تأیید مدیر');
  el.textContent = bits.join(' · ');
}


function _refreshTodoExtraSummary() {
  const el = document.getElementById('todo-extra-summary');
  if (!el) return;
  const reportLabels = {none:'گزارش لازم نیست', optional:'گزارش اختیاری', required:'گزارش الزامی'};
  const attachLabels = {none:'بدون فایل', optional:'فایل اختیاری', required:'فایل الزامی'};
  const signLabels = {optional:'امضا اختیاری', required:'امضا الزامی'};
  const sign = document.getElementById('todo-requires-signature')?.value || 'none';
  const report = document.getElementById('todo-requires-report')?.value || 'none';
  const attach = document.getElementById('todo-requires-attachment')?.value || 'none';
  const approval = document.getElementById('todo-requires-approval')?.checked;
  el.textContent = [
    reportLabels[report] || 'گزارش لازم نیست',
    approval ? 'تأیید مدیر فعال' : 'بدون تأیید مدیر',
    attachLabels[attach] || 'بدون فایل',
    ...(signLabels[sign] ? [signLabels[sign]] : [])
  ].join(' • ');
}


function _setTodoPriority(btn, val) {
  const colors = {low:'#60a5fa', medium:'#fbbf24', high:'#f97316', urgent:'#ef4444'};
  document.querySelectorAll('[data-priority]').forEach(b => {
    const c = colors[b.dataset.priority];
    b.style.borderColor = 'var(--border2)';
    b.style.background = 'var(--bg3)';
    b.style.color = 'var(--text2)';
  });
  btn.style.borderColor = colors[val];
  btn.style.background = colors[val] + '22';
  btn.style.color = colors[val];
  const inp = document.getElementById('todo-priority');
  if (inp) inp.value = val;
  _refreshTodoOrgSummary();
}


function _buildPriorityButtons(selected) {
  const colors = {low:'#60a5fa', medium:'#fbbf24', high:'#f97316', urgent:'#ef4444'};
  const labels = {low:'پایین', medium:'متوسط', high:'بالا', urgent:'فوری'};
  return ['low','medium','high','urgent'].map(priority => {
    const sel = selected === priority;
    const border = sel ? colors[priority] : 'var(--border2)';
    const bg = sel ? colors[priority] + '22' : 'var(--bg3)';
    const color = sel ? colors[priority] : 'var(--text2)';
    return `<button type="button" onclick="_setTodoPriority(this,'${priority}')" data-priority="${priority}"
      style="flex:1;padding:6px 4px;border-radius:8px;font-size:11px;font-weight:600;cursor:pointer;font-family:var(--font);border:2px solid ${border};background:${bg};color:${color}">${labels[priority]}</button>`;
  }).join('');
}


function _buildCategoryButtons(selected) {
  const cats = [
    {val:'general', label:'💼 کاری',    color:'#60a5fa'},
    {val:'clients', label:'👥 مشتریان', color:'#e879f9'},
    {val:'routine', label:'🔄 روتین‌ها', color:'#34d399'},
    {val:'personal',label:'🧘 شخصی',    color:'#a78bfa'},
  ];
  return cats.map(cat => {
    const sel = selected === cat.val;
    const border = sel ? cat.color : 'var(--border2)';
    const bg     = sel ? cat.color + '22' : 'var(--bg3)';
    const color  = sel ? cat.color : 'var(--text2)';
    return '<button type="button" onclick="_setTodoCategory(this,&apos;' + cat.val + '&apos;)" data-cat="' + cat.val + '" ' +
      'style="flex:1;min-width:80px;padding:7px 4px;border-radius:8px;font-size:12px;font-weight:600;' +
      'cursor:pointer;font-family:var(--font);border:2px solid ' + border + ';background:' + bg + ';color:' + color + '">' +
      cat.label + '</button>';
  }).join('');
}


function _setTodoCategory(btn, val) {
  const colors = {clients:'#e879f9', routine:'#34d399', general:'#60a5fa', personal:'#a78bfa'};
  document.querySelectorAll('[data-cat]').forEach(b => {
    b.style.borderColor = 'var(--border2)';
    b.style.background = 'var(--bg3)';
    b.style.color = 'var(--text2)';
  });
  btn.style.borderColor = colors[val] || '#60a5fa';
  btn.style.background = (colors[val] || '#60a5fa') + '22';
  btn.style.color = colors[val] || '#60a5fa';
  const inp = document.getElementById('todo-category');
  if (inp) inp.value = val;
  _refreshTodoOrgSummary();
}


async function updateTodo(id) {
  _todosInit();
  let t = _db.todos.find(x => x.id == id);
  if (!t) { _checkOpenTodoDraftConflict(); return; }
  if (!_todoCanEdit(t)) { showToast('برای ویرایش این کار دسترسی نداری', 'error'); return; }
  const title = document.getElementById('todo-title')?.value.trim();
  if (!title) { showToast('عنوان را وارد کنید', 'error'); _focusTodoInvalidField('todo-title'); return; }
  const repeat = document.getElementById('todo-repeat')?.value || 'none';
  const weekdays = repeat === 'custom_weekdays'
    ? (document.getElementById('todo-weekdays')?.value || '')
    : '';
  const remindMin = parseInt(document.getElementById('todo-remind')?.value || '0');
  const formSched = (() => { const c = _todoFormCollect(); return c && c.form ? _todoFormSchedule(c.form, c.form_values) : { date: '', time: '' }; })();
  const dateJalali = formSched.date || document.getElementById('todo-date')?.value.trim() || t.date_jalali;
  if (!_isValidTodoJalaliDate(dateJalali)) {
    showToast('تاریخ واردشده معتبر نیست؛ تاریخ شمسی صحیح وارد کن (مثلاً ۱۴۰۵/۱۰/۱۰)', 'error');
    _focusTodoInvalidField('todo-date');
    return;
  }
  const rawDurEdit = String(document.getElementById('todo-duration')?.value || '').trim();
  if (rawDurEdit && Number(typeof enDigits === 'function' ? enDigits(rawDurEdit) : rawDurEdit) < 0) {
    showToast('مدت زمان کار نمی‌تواند منفی باشد', 'error');
    _focusTodoInvalidField('todo-duration');
    return;
  }
  const time = formSched.time || document.getElementById('todo-time')?.value || '';
  const durationMin = time ? (_todoDurationMinutes(document.getElementById('todo-duration')?.value || '30') || 30) : 0;
  const mainTodayRank = _parseMainTodayRank(document.getElementById('todo-main-today-rank')?.value);
  const normalizedMainTodayRank = _jalaliKey(dateJalali) === _jalaliToday() ? mainTodayRank : 0;
  if (remindMin > 0 && !time) {
    showToast('برای ارسال نوتیفیکیشن، ساعت کار را مشخص کن', 'error');
    _focusTodoInvalidField('todo-time');
    return;
  }
  if (remindMin > 0 && !(await _ensureReminderPushEnabled())) return;
  t = _db.todos.find(x => x.id == id);
  if (!t || !_todoCanEdit(t)) { _checkOpenTodoDraftConflict(); return; }
  if (_checkOpenTodoDraftConflict() && !window.confirm('این کار در دستگاه دیگری تغییر کرد. تغییرات این فرم روی نسخهٔ تازه ذخیره شود؟')) return;
  const priority = document.getElementById('todo-priority')?.value || 'medium';

  const category2 = document.getElementById('todo-category')?.value || t.category || 'general';
  const goalId2 = document.getElementById('todo-goal')?.value || '';
  const syncGcalWanted = !!document.getElementById('todo-gcal')?.checked;
  const assigneeId = document.getElementById('todo-assignee')?.value || '';
  const isOwnerAssign = !assigneeId || assigneeId === '__owner__';
  const assignee = isOwnerAssign ? null : (_db.staff || []).find(s => staffIsPersonnel(s) && String(s.id) === String(assigneeId));
  const reviewerEl = document.getElementById('todo-reviewer');
  const reviewChoice = reviewerEl && _todoCanSetReview()
    ? { fields: _todoReviewerFields(assignee?.id, reviewerEl.value), approval: !!document.getElementById('todo-requires-approval')?.checked } : null;
  const applyReviewChoice = row => {
    if (!reviewChoice) return;
    ['reviewer_id', 'reviewer_name', 'reviewer_email', 'assignee_name'].forEach(key => { delete row[key]; });
    Object.assign(row, reviewChoice.fields, { requires_approval: reviewChoice.approval });
    if (_todoAwaitingReview(row)) row.status = _todoTickStatus(row, false);
  };
  const wasSynced = !!t.sync_gcal;
  const prevEventId = t.gcal_event_id;
  const prevCalendarId = t.gcal_calendar_id || _gcal.calendarId();
  const originalScheduledDate = _todoScheduledDate(t);
  const subtasks = window._todoSubtaskDraft != null
    ? _normalizeTodoSubtasks(window._todoSubtaskDraft)
    : _todoSubtasks(t);
  if (normalizedMainTodayRank > 0) {
    _clearConflictingTodo135Ranks(normalizedMainTodayRank, t.id, _todo135PersonKey({
      ...t,
      assignee_id: assignee ? assignee.id : null,
      staff_id: assignee ? assignee.id : null,
      assignee_email: assignee?.email || '',
    }));
  }
  const isPastRecurringOccurrence = _isTodoRecurring(t) && originalScheduledDate && _jalaliKey(originalScheduledDate) < _jalaliToday();
  if (isPastRecurringOccurrence) {
    const beforeChoice = _todoDraftSignature(t);
    const editOnlyThis = await tpChoose('این کار یک نوبت عقب‌افتاده از کار تکرارشونده است. تغییرات فقط روی همین نوبت اعمال شود یا روی کل زنجیره‌ی تکرار؟', { okText: 'فقط همین نوبت', cancelText: 'کل زنجیره‌ی تکرار' });
    if (editOnlyThis === null) return;
    const latest = _db.todos.find(row => row.id == id);
    if (_todoDraftSignature(latest) !== beforeChoice) { _checkOpenTodoDraftConflict(); return; }
    t = latest;
    if (editOnlyThis) {
      const occurrence = {
        ...t,
        id: _allocateTodoId(),
        recurrence_parent_id: _todoRootId(t),
        title,
        note: document.getElementById('todo-note')?.value.trim() || '',
        date_jalali: dateJalali,
        scheduled_date: dateJalali,
        scheduledDate: dateJalali,
        time,
        duration_min: durationMin,
        repeat: 'none',
        weekdays: '',
        priority,
        category: category2,
        main_today_rank: normalizedMainTodayRank,
        goal_id: goalId2 ? +goalId2 : null,
        remind_min: remindMin,
        sync_gcal: syncGcalWanted,
        gcal_event_id: null,
        gcal_calendar_id: syncGcalWanted ? _gcal.calendarId() : null,
        done: false,
        done_at: null,
        completedAt: null,
        completed_at: null,
        status: 'pending',
        archived: false,
        _occurrence: true,
        subtasks,
        updated_at: new Date().toISOString(),
      };
      applyReviewChoice(occurrence);
      _todoFormApply(occurrence, _todoFormCollect());
      _tpCustomerPickApply(occurrence);
      _db.todos.push(occurrence);
      _advanceRecurringTodoOccurrence(t, originalScheduledDate);
      try { _gcal.onOccurrenceDetached(t, originalScheduledDate); } catch (e) {}
      _save();
      if (typeof _partnerSaveTodos === 'function') void _partnerSaveTodos([occurrence], _partnerReadShare());
      if (remindMin > 0 && time && dateJalali) _scheduleTodoNotification(occurrence.id, title, dateJalali, time, remindMin);
      if (syncGcalWanted && dateJalali) _gcal.upsertEvent(occurrence);
      closeModal();
      showToast('فقط همین نوبت ویرایش شد؛ زنجیره تکرار بدون تغییر ادامه دارد.', 'success');
      renderTodoList();
      return;
    }
  }
  applyReviewChoice(t);
  Object.assign(t, { title,
    note: document.getElementById('todo-note')?.value.trim() || '',
    manager_note: document.getElementById('todo-note')?.value.trim() || '',
    assignee_id: assignee ? assignee.id : null,
    staff_id: assignee ? assignee.id : null,
    assignee_email: assignee?.email || '',
    visibility: document.getElementById('todo-visibility')?.value || (assignee ? 'assignee' : (_isTeamGuest() ? 'team' : 'private')),
    requires_report: document.getElementById('todo-requires-report')?.value || 'none',
    requires_attachment: document.getElementById('todo-requires-attachment')?.value || 'none',
    requires_signature: document.getElementById('todo-requires-signature')?.value || t.requires_signature || 'none',
    requires_approval: !!document.getElementById('todo-requires-approval')?.checked,
    completion_checklist: document.getElementById('todo-use-completion-checklist')?.checked
      ? (Array.isArray(t.completion_checklist) && t.completion_checklist.length ? t.completion_checklist : _todoCompletionChecklistDefaults())
      : [],
    date_jalali: dateJalali, scheduled_date: dateJalali, scheduledDate: dateJalali, time, duration_min: durationMin, repeat, weekdays,
    priority, category: category2, main_today_rank: normalizedMainTodayRank, goal_id: goalId2 ? +goalId2 : null, remind_min: remindMin,
    subtasks,
    sync_gcal: syncGcalWanted,
    updated_at: new Date().toISOString(),
  });
  _tpCustomerPickApply(t);
  _todoFormApply(t, _todoFormCollect());
  _save(true, { scheduleServerSync: false });
  if (typeof _partnerSaveTodos === 'function') void _partnerSaveTodos([t], _partnerReadShare());

  if (remindMin > 0 && time && dateJalali) {
    _scheduleTodoNotification(t.id, title, dateJalali, time, remindMin);
  }

  // همگام‌سازی با Google Calendar
  if (syncGcalWanted && dateJalali) {
    try { _gcal.upsertEvent(t); } catch(e) { console.warn('Google Calendar sync failed:', e.message); }
  } else if (wasSynced && !syncGcalWanted && prevEventId) {
    try { _gcal.deleteEvent(prevEventId, prevCalendarId); } catch(e) { console.warn('Google Calendar delete failed:', e.message); }
    t.gcal_event_id = null;
    t.gcal_calendar_id = null;
    _save(false);
  }

  closeModal();
  showToast('ذخیره شد ✓', 'success');
  renderTodoList();
  if (normalizedMainTodayRank > 0) void _syncToServer();
  else void _syncTodoDelta(t, 'edit');
}


async function deleteTodo(id) {
  const t = _db.todos.find(x => x.id == id);
  if (!t) return;
  if (!_todoCanDelete(t)) { showToast('برای حذف این کار دسترسی نداری', 'error'); return; }
  const scheduledDate = _todoScheduledDate(t);
  if (_isTodoRecurring(t) && scheduledDate && _jalaliKey(scheduledDate) < _jalaliToday()) {
    if (!await tpConfirm('فقط همین نوبت عقب‌افتاده حذف شود؟ قالب تکرار و نوبت امروز حذف نمی‌شود.')) return;
    _deleteTodoOccurrenceOnly(t, scheduledDate);
    _save();
    await _syncToServer();
    if (_teamAccessSession() && (_db._lastSaved || 0) > (window._teamLastOwnerDataSavedAt || 0)) {
      showToast('حذف روی حساب اصلی ذخیره نشد؛ دسترسی هم‌تیمی را دوباره باز کن', 'error');
      return;
    }
    showToast('فقط همان نوبت حذف شد؛ تکرار کار حفظ شد.', 'success');
    renderTodoList();
    return;
  }
  if (typeof _automationDismissPackageDueTodo === 'function' && _automationDismissPackageDueTodo(t)) {
    _save(true, { scheduleServerSync: false });
    void _syncTodoDelta(t, 'edit');
    showToast('اعلان این سررسید بسته شد', 'success');
    renderTodoList();
    return;
  }
  // No confirm: the delete can be undone for a few seconds instead. The
  // Google Calendar event is removed only when the undo window ends.
  const tombIds = [t.id, _todoRootId(t)].filter(x => x != null && x !== '').map(String);
  const hadTodoTomb = new Set(Array.isArray(_db._deletedTodoIds) ? _db._deletedTodoIds.map(String) : []);
  const hadItemTomb = new Set(Object.keys(_db._deletedItems?.todos || {}));
  const gcalEvent = t.gcal_event_id ? [t.gcal_event_id, t.gcal_calendar_id] : null;
  await _tpUndoableDelete({
    label: 'کار حذف شد',
    collections: ['todos'],
    run: () => {
      _rememberDeletedTodos(tombIds);
      _db.todos = _db.todos.filter(x => x.id != id);
      _save();
    },
    onUndo: () => {
      // The root id may differ from the row id; clear only tombstones we added.
      const added = tombIds.filter(x => !hadTodoTomb.has(x));
      if (Array.isArray(_db._deletedTodoIds)) _db._deletedTodoIds = _db._deletedTodoIds.filter(x => !added.includes(String(x)));
      const items = _db._deletedItems?.todos;
      if (items) tombIds.forEach(x => { if (!hadItemTomb.has(x)) delete items[x]; });
    },
    refresh: () => renderTodoList(),
    commit: async () => {
      if (gcalEvent) _gcal.deleteEvent(gcalEvent[0], gcalEvent[1]);
      if (!_teamAccessSession()) return;
      await _syncToServer();
      if (!window._tpSyncHoldUntil && (_db._lastSaved || 0) > (window._teamLastOwnerDataSavedAt || 0)) {
        showToast('حذف روی حساب اصلی ذخیره نشد؛ دسترسی هم‌تیمی را دوباره باز کن', 'error');
      }
    },
  });
  renderTodoList();
}


async function _deleteTodoCompletely(id, options = {}) {
  if (_teamAccessSession() && !window._teamOwnerDataReady) {
    const loaded = await _loadFromServer();
    window._teamOwnerDataReady = true;
    if (!loaded && !_readDurableTodoDeltaQueue().length) {
      // Still allow delete via /todos/delta; invite GET is often truncated.
    }
  }
  const t = _db.todos.find(x => x.id == id);
  if (!t) return;
  if (!_todoCanDelete(t)) { showToast('برای حذف این کار دسترسی نداری', 'error'); return; }
  const rootId = String(_todoRootId(t));
  const isSeries = _isTodoRecurring(t) || (_db.todos || []).some(x => String(_todoRootId(x)) === rootId && String(x.id) !== String(t.id));
  const msg = isSeries
    ? 'این کار تکرارشونده است. حذف کامل شود؟'
    : 'این کار حذف شود؟';
  if (!await tpConfirm(msg)) return;
  if (typeof _automationDismissPackageDueTodo === 'function' && _automationDismissPackageDueTodo(t)) {
    _save(true, { scheduleServerSync: false });
    void _syncTodoDelta(t, 'edit');
    _refreshTodoAfterDelete(options.refresh);
    showToast('اعلان این سررسید بسته شد', 'success');
    return;
  }
  const removedTodos = (_db.todos || []).filter(x => String(x.id) === String(t.id) || String(_todoRootId(x)) === rootId);
  removedTodos.forEach(x => { if (x.gcal_event_id) _gcal.deleteEvent(x.gcal_event_id, x.gcal_calendar_id); });
  _rememberDeletedTodos([t.id, rootId, ...removedTodos.map(x => x.id)]);
  _db.todos = (_db.todos || []).filter(x => String(x.id) !== String(t.id) && String(_todoRootId(x)) !== rootId);
  _save(true, { scheduleServerSync: false });
  removedTodos.forEach(x => {
    document.querySelectorAll(`[data-todo-id="${CSS.escape(String(x.id))}"]`).forEach(el => el.remove());
  });
  _refreshTodoAfterDelete(options.refresh);
  clearTimeout(window._serverSyncTimer);
  const res = await _syncTodoDelta(t, 'delete', removedTodos);
  if (_sbUser && (!res || !res.ok)) {
    showToast('حذف روی حساب اصلی ذخیره نشد؛ دسترسی هم‌تیمی را دوباره باز کن', 'error');
    return;
  }
  showToast('کار حذف شد', 'success');
}


async function _deleteStaffTodoCompletely(id) {
  _todoActiveTab = 'staff';
  _todoStaffTabExplicit = true;
  await _deleteTodoCompletely(id, { refresh: 'staff' });
}


function _refreshTodoAfterDelete(refresh = '') {
  if (refresh === 'staff' || _todoActiveTab === 'staff') {
    _todoActiveTab = 'staff';
    renderTodoList();
    return;
  }
  renderTodoList();
}


async function openTodoArchive(activeArchive = window._todoArchiveTab || 'mine') {
  _todosInit();
  window._todoArchiveTab = activeArchive;
  const archivePaging = _todoPagingState(true);
  if (!archivePaging.done) await _loadTodoPage(true);

  // Safety: اگه در حال impersonate هستیم و todos خالیه، یه بار دیگه از سرور بکش
  // (جلوگیری از باگ احتمالی sync بعد از رفرش صفحه)
  if (window._impersonating && (!_db.todos || _db.todos.length === 0)) {
    try {
      const dataRes = await _apiFetch('/api/data/' + window._impersonating.userId);
      if (dataRes.ok) {
        const ct = dataRes.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const json = await dataRes.json();
          if (json.data && Object.keys(json.data).length > 0) {
            _db = json.data;
            _migrate(_db);
            _persistDatabaseSnapshot(window._activeDBKey, _db);
          }
        }
      }
    } catch(e) {}
  }

  // چک اتوماتیک: اگه الان ۱ فروردین هست، بایگانی سال قبل رو پاک کن
  const todayJ = _todayJalaliStr();
  const todayParts = _jalaliParse(todayJ);
  if (archivePaging.done && todayParts[1] === 1 && todayParts[2] === 1) {
    const lastClear = localStorage.getItem('tp_archive_clear_year');
    if (lastClear !== String(todayParts[0])) {
      _db.todos = _db.todos.filter(t => !t.archived);
      _save();
      localStorage.setItem('tp_archive_clear_year', String(todayParts[0]));
    }
  }

  // نمایش همه کارهای done (چه archived شده چه امروز انجام شده)
  const allArchived = _db.todos.filter(t => (t.archived || t.done) && _todoCanView(t))
    .sort((a,b) => new Date(b.done_at||0) - new Date(a.done_at||0));
  const isStaffArchiveTodo = (t) => !!(t.assignee_id || t.assignee_email || t.staff_id);
  const mineArchived = allArchived.filter(_todoIsMineScope);
  const staffArchived = allArchived.filter(t => !_todoIsMineScope(t) && isStaffArchiveTodo(t));
  const archived = activeArchive === 'staff' ? staffArchived : mineArchived;
  const archiveTabs = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">
      <button class="btn ${activeArchive === 'mine' ? 'btn-primary' : 'btn-ghost'} btn-sm" onclick="openTodoArchive('mine')" style="justify-content:center">
        بایگانی کارهای من <span style="opacity:.75">(${fa(mineArchived.length)})</span>
      </button>
      <button class="btn ${activeArchive === 'staff' ? 'btn-primary' : 'btn-ghost'} btn-sm" onclick="openTodoArchive('staff')" style="justify-content:center">
        بایگانی کارهای پرسنل <span style="opacity:.75">(${fa(staffArchived.length)})</span>
      </button>
    </div>`;

  if (allArchived.length === 0) {
    openModal('📦 بایگانی کارها', archiveTabs + '<p style="color:var(--text3);font-size:13px;text-align:center;padding:30px">بایگانی خالیه 🎉</p>',
      [{label:'بستن', cls:'btn-ghost', action:'closeModal()'}]);
    return;
  }

  // دسته‌بندی بر اساس هفته/ماه/سال جاری
  const now = new Date();
  const startOfWeek = new Date(now); startOfWeek.setDate(now.getDate() - now.getDay());
  startOfWeek.setHours(0,0,0,0);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfYear  = new Date(now.getFullYear(), 0, 1);

  const groups = [
    { label: '📅 این هفته',  items: [] },
    { label: '🗓 این ماه',   items: [] },
    { label: '📆 امسال',     items: [] },
    { label: '🗃 قدیمی‌تر',  items: [] },
  ];

  archived.forEach(t => {
    const d = t.done_at ? new Date(t.done_at) : new Date(0);
    if (d >= startOfWeek)       groups[0].items.push(t);
    else if (d >= startOfMonth) groups[1].items.push(t);
    else if (d >= startOfYear)  groups[2].items.push(t);
    else                        groups[3].items.push(t);
  });

  const renderRow = (t) => {
    const catMap = {clients:'👥',routine:'🔄',general:'💼',personal:'🧘'};
    const catIcon = t.category ? (catMap[t.category] || '') : '';
    const assignee = _todoAssigneeLabel(t);
    const todayK = _jalaliKey(_todayJalaliStr());
    const doneParts = t.done_at ? _jalaliFromInstant(t.done_at) : null;
    const doneDay = doneParts ? _jalaliKey(_formatJalali(...doneParts)) : 0;
    const isToday = doneDay === todayK;
    const statusBadge = isToday
      ? '<span style="font-size:9px;padding:1px 6px;border-radius:4px;background:rgba(62,207,142,.15);color:#3ecf8e;font-weight:700">امروز</span>'
      : '<span style="font-size:9px;padding:1px 6px;border-radius:4px;background:rgba(124,106,247,.12);color:#9d8fff;font-weight:600">بایگانی</span>';
    const doneDate = doneParts ? DateService.disp(_formatJalali(...doneParts)) : '';
    return '<div id="archive-row-' + t.id + '" style="display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--bg3);border-radius:10px;margin-bottom:6px;border:1px solid var(--border)">' +
      '<span style="font-size:15px;flex-shrink:0">✅</span>' +
      '<div style="flex:1;min-width:0">' +
        '<div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;flex-wrap:wrap">' +
          '<span style="font-size:13px;font-weight:600;text-decoration:line-through;color:var(--text2)">' + escapeHtml(t.title) + '</span>' +
          statusBadge +
          (catIcon ? '<span style="font-size:11px">' + catIcon + '</span>' : '') +
        '</div>' +
        '<div style="font-size:10px;color:var(--text3);display:flex;gap:8px;flex-wrap:wrap">' +
          (doneDate ? '<span>✓ ' + doneDate + '</span>' : '') +
          (t.date_jalali ? '<span>📅 ' + DateService.disp(t.date_jalali) + '</span>' : '') +
          (t.time ? '<span>⏰ ' + _todoTimeRangeLabel(t) + '</span>' : '') +
          (assignee ? '<span>👤 ' + escapeHtml(assignee) + '</span>' : '') +
        '</div>' +
      '</div>' +
      '<div style="display:flex;flex-direction:column;gap:4px;flex-shrink:0">' +
        '<button onclick="_restoreTodo(' + t.id + ')" style="font-size:10px;padding:4px 8px;background:var(--bg2);border:1px solid var(--accent);border-radius:6px;cursor:pointer;color:var(--accent);white-space:nowrap;font-weight:600">↩️ بازگشت</button>' +
        '<button onclick="_deleteTodoForever(' + t.id + ')" style="font-size:10px;padding:4px 8px;background:var(--bg2);border:1px solid rgba(248,113,113,.4);border-radius:6px;cursor:pointer;color:var(--red);white-space:nowrap;font-weight:600">🗑 حذف</button>' +
      '</div>' +
    '</div>';
  };

  const rows = groups
    .filter(g => g.items.length > 0)
    .map(g => `
      <div style="margin-bottom:16px">
        <div style="font-size:11px;font-weight:700;color:var(--text3);padding:6px 4px;border-bottom:1px solid var(--border);margin-bottom:8px">
          ${escapeHtml(g.label)} <span style="opacity:.6">(${fa(g.items.length)})</span>
        </div>
        ${g.items.map(renderRow).join('')}
      </div>`).join('');

  const clearAllBtn = `
    <div style="margin-top:4px;padding-top:12px;border-top:1px solid var(--border)">
      <button class="btn btn-danger" style="width:100%;font-size:12px" onclick="_clearTodoArchive('${activeArchive}')">
        🗑 حذف همه ${activeArchive === 'staff' ? 'بایگانی کارهای پرسنل' : 'بایگانی کارهای من'} (${fa(archived.length)} کار)
      </button>
    </div>`;

  openModal('📦 بایگانی کارها', `
    ${archiveTabs}
    <div style="font-size:11px;color:var(--text3);margin-bottom:12px;display:flex;justify-content:space-between;align-items:center">
      <span>${activeArchive === 'staff' ? 'بایگانی کارهای پرسنل' : 'بایگانی کارهای من'} — ${fa(archived.length)} کار انجام‌شده</span>
      <span style="opacity:.6">هر سال ۱ فروردین خودکار پاک می‌شه</span>
    </div>
    <div style="max-height:420px;overflow-y:auto">${rows || '<p style="color:var(--text3);font-size:13px;text-align:center;padding:30px">در این بخش هنوز کاری نیست.</p>'}</div>
    ${archivePaging.done ? '' : '<button type="button" class="todo-show-more" onclick="_loadMoreTodoArchive()">دریافت بایگانی بیشتر از سرور</button>'}
    ${clearAllBtn}
  `, [{label:'بستن', cls:'btn-ghost', action:'closeModal()'}]);
}


async function _loadMoreTodoArchive() {
  await _loadTodoPage(true);
  return openTodoArchive(window._todoArchiveTab || 'mine');
}


async function _clearTodoArchive(kind = window._todoArchiveTab || 'mine') {
  const isStaffArchiveTodo = (t) => !!(t.assignee_id || t.assignee_email || t.staff_id);
  const label = kind === 'staff' ? 'بایگانی کارهای پرسنل' : 'بایگانی کارهای من';
  if (!await tpConfirm('همه ' + label + ' پاک شود؟')) return;
  _db.todos = _db.todos.filter(t => {
    if (!t.archived) return true;
    const isStaff = isStaffArchiveTodo(t);
    return kind === 'staff' ? !isStaff : isStaff;
  });
  _save();
  closeModal();
  showToast(label + ' پاک شد', 'error');
}


function _restoreTodo(id) {
  const t = _db.todos.find(x => x.id == id);
  if (t) {
    t.archived = false;
    t.done = false;
    t.done_at = null;
    t.completed_at = null;
    t.completedAt = null;
    t.status = 'pending';
    t.updated_at = new Date().toISOString();
    _save(true, { scheduleServerSync: false });
    void _syncTodoDelta(t, 'edit');
    closeModal();
    renderTodoList();
  }
}

function _deleteTodoForever(id) {
  const t = _db.todos.find(x => x.id == id);
  if (t && t.gcal_event_id) {
    _gcal.deleteEvent(t.gcal_event_id, t.gcal_calendar_id);
  }
  _rememberDeletedTodos([id, t ? _todoRootId(t) : id]);
  _db.todos = _db.todos.filter(x => x.id != id);
  _save(); openTodoArchive(window._todoArchiveTab || 'mine');
}




// ── Todo forms (فرم کار): manager, editor, fields in the todo modal ─────────
const _TODO_FORM_PRESET_SHINION = [
  { label: 'نام و نام خانوادگی', type: 'text', required: true },
  { label: 'تاریخ', type: 'date', required: true },
  { label: 'ساعت', type: 'time', required: true },
  { label: 'شماره تماس', type: 'phone', required: true },
  { label: 'شهر', type: 'text', required: true },
  { label: 'آدرس', type: 'location', required: true },
];

function _todoFormNewFieldId() {
  return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function _todoFormsCanManage() {
  return !(typeof _isTeamGuest === 'function' && _isTeamGuest());
}

// Where to go back after the manager (the new-todo modal keeps its draft).
function _todoFormRememberDraft() {
  const val = id => document.getElementById(id)?.value || '';
  if (!document.getElementById('todo-title')) { window._todoFormReturnDraft = null; return; }
  const read = _todoFormReadDom();
  window._todoFormReturnDraft = {
    title: val('todo-title'), note: val('todo-note'), date: _quickTodoScheduleDefault('date'), time: _quickTodoScheduleDefault('time'),
    // بدون لیست فرم (هنوز فرمی نبود) = null، تا بعد از ساخت فرم، فرم پیش‌فرض جدید انتخاب شود نه «بدون فرم»
    formId: document.getElementById('todo-form-select') ? val('todo-form-select') : null,
    values: read.values, extra: read.extra,
    quick: val('todo-quick'),
  };
}

function _todoFormBackToTodo() {
  const d = window._todoFormReturnDraft;
  window._todoFormReturnDraft = null;
  if (!d) { closeModal(); return; }
  openAddTodo(d.date || undefined);
  const set = (id, v) => { const el = document.getElementById(id); if (el && v) el.value = v; };
  set('todo-title', d.title); set('todo-note', d.note); set('todo-time', d.time);
  const draft = window._todoFormDraft;
  const sel = document.getElementById('todo-form-select');
  if (draft) {
    // the form chosen before (if it still exists), otherwise the default
    if (d.formId && d.formId !== '__own' && _todoFormById(d.formId)) {
      draft.form = _todoFormSnapshot(_todoFormById(d.formId));
      if (sel) sel.value = String(d.formId);
    } else if (d.formId === '' && sel && sel.querySelector('option[value=""]')) {
      draft.form = null;
      sel.value = '';
    }
    draft.values = { ...(draft.values || {}), ...(d.values || {}) };
    draft.extra = d.extra || [];
    _todoFormRenderFields();
  }
  // متن سریعی که قبل از رفتن به فرم‌ها نوشته شده بود برگردد (و فرم/پیش‌نمایش دوباره پر شود)
  const quick = document.getElementById('todo-quick');
  if (quick && d.quick) { quick.value = d.quick; _updateQuickTodoPreview(); }
  try { _updateTodoEndPreview(); } catch (e) {}
}

// یک کلیک: فرم نمونه‌ی «اطلاعات مشتری» (بعد از ذخیره، دکمه‌ی «بازگشت به کار جدید» هست)
function _todoFormStartPreset() {
  if (!_todoFormsCanManage()) { showToast('فرم‌ها را فقط صاحب حساب می‌تواند تعریف کند', 'error'); return; }
  if (document.getElementById('todo-quick')) _todoFormRememberDraft();
  _openTodoFormEditor(-1);
}

function _openTodoFormsManager(fromTodo) {
  if (!_todoFormsCanManage()) { showToast('فرم‌ها را فقط صاحب حساب می‌تواند تعریف کند', 'error'); return; }
  // true: opened from the new-todo modal (come back to it); false: from
  // settings; undefined: back from the form editor (keep what we had)
  if (fromTodo === true) _todoFormRememberDraft();
  else if (fromTodo === false) window._todoFormReturnDraft = null;
  const cfg = _todoFormsCfg();
  const forms = _todoForms();
  const rows = forms.map(f => {
    const req = (f.fields || []).filter(x => x.required).length;
    const isDefault = String(cfg.default_id) === String(f.id);
    return `<div style="display:flex;align-items:center;gap:8px;padding:10px 12px;background:var(--bg3);border:1px solid var(--border);border-radius:10px;margin-bottom:8px">
      <div style="flex:1;min-width:0">
        <div style="font-weight:800;color:var(--text);font-size:13px">${escapeHtml(f.name || 'بدون نام')} ${isDefault ? '<span style="font-size:10px;padding:1px 7px;border-radius:5px;background:rgba(124,106,247,.15);color:var(--accent2)">پیش‌فرض</span>' : ''}</div>
        <div style="font-size:11px;color:var(--text3);margin-top:3px">${fa((f.fields || []).length)} فیلد${req ? ` · ${fa(req)} الزامی` : ''}</div>
      </div>
      <button class="btn btn-ghost" style="padding:6px 10px" onclick="_openTodoFormEditor(${Number(f.id)})">ویرایش</button>
      <button class="btn btn-ghost" style="padding:6px 10px;color:var(--red)" onclick="_deleteTodoForm(${Number(f.id)})">حذف</button>
    </div>`;
  }).join('');
  const back = window._todoFormReturnDraft
    ? [{ label: 'بازگشت به کار جدید', cls: 'btn-primary', action: '_todoFormBackToTodo()' }]
    : [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }];
  openModal('📝 فرم‌های کار', `
    <div id="todo-forms-manager">
      <div class="tp-desc" style="font-size:12px;color:var(--text2);line-height:1.9;margin-bottom:12px">
        برای کارهایی که هر بار اطلاعات مشخصی لازم دارند فرم بساز. موقع ساخت کار فرم را انتخاب کن و فیلدها را پر کن.
        اگر فیلدهای <b>الزامی</b> تا یک روز قبل از تاریخ کار پر نشده باشند، کار با برچسب «⚠️ اطلاعات ناقص» نشان داده می‌شود و شب قبل (ساعت ۲۰) نوتیفیکیشن می‌آید.
      </div>
      ${rows || '<div style="font-size:12px;color:var(--text3);padding:14px;text-align:center;border:1px dashed var(--border2);border-radius:10px;margin-bottom:10px">هنوز فرمی نساخته‌ای.</div>'}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
        <button class="btn btn-primary" onclick="_openTodoFormEditor(0)">+ فرم جدید</button>
        ${forms.length ? '' : '<button class="btn btn-ghost" onclick="_openTodoFormEditor(-1)">شروع با نمونهٔ «اطلاعات مشتری»</button>'}
      </div>
    </div>
  `, back);
}

function _todoFormFieldRowHtml(f) {
  const field = f || { id: _todoFormNewFieldId(), label: '', type: 'text', required: false, options: [] };
  const typeOpts = Object.keys(TODO_FORM_TYPES).map(k => `<option value="${k}" ${field.type === k ? 'selected' : ''}>${TODO_FORM_TYPES[k]}</option>`).join('');
  const mini = 'width:28px;height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:7px;border:1px solid var(--border2);background:var(--bg2);color:var(--text2);cursor:pointer;font-size:11px;flex-shrink:0';
  // one line per field: order ▲▼ · name · type · required · remove
  const durSet = typeof field.is_duration === 'boolean';
  return `<div class="tpf-row" data-field-id="${escapeHtml(field.id)}"${durSet ? ' data-dur-set="1"' : ''} style="border:1px solid var(--border);border-radius:10px;padding:6px 8px;margin-bottom:6px;background:var(--bg3)">
    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
      <span style="display:flex;flex-direction:column;gap:2px">
        <button type="button" style="${mini};height:16px" onclick="_todoFormMoveRow(this,-1)" title="بالا" aria-label="بالا">▲</button>
        <button type="button" style="${mini};height:16px" onclick="_todoFormMoveRow(this,1)" title="پایین" aria-label="پایین">▼</button>
      </span>
      <input class="form-input tpf-label" placeholder="نام فیلد" value="${escapeHtml(field.label || '')}" oninput="_todoFormDurationAuto()" style="flex:1;min-width:120px;padding:7px 9px">
      <select class="tpf-type" title="نوع فیلد" style="flex:0 0 auto;width:auto;max-width:96px;height:26px;padding:0 6px;border-radius:6px;border:1px solid var(--border);background:transparent;color:var(--text3);font-family:var(--font);font-size:10.5px;cursor:pointer" onchange="_todoFormTypeChanged(this)">${typeOpts}</select>
      <label title="اگر تا یک روز قبل پر نشود هشدار می‌دهد" style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text2);cursor:pointer;white-space:nowrap"><input type="checkbox" class="tpf-required" ${field.required ? 'checked' : ''} style="width:15px;height:15px;accent-color:var(--accent)"> الزامی</label>
      <label title="مقدار این فیلد زیر عنوان کار در فهرست کارها دیده شود" style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--text2);cursor:pointer;white-space:nowrap"><input type="checkbox" class="tpf-inlist" ${_todoFormFieldInList(field) ? 'checked' : ''} style="width:15px;height:15px;accent-color:var(--accent)"> در لیست</label>
      <label class="tpf-duration-wrap" title="عدد این فیلد طول کار می‌شود؛ در تقویم و گوگل کلندر هم همین مدت می‌نشیند. فقط یک فیلد در هر فرم" style="display:${_todoFormCanBeDuration(field.type) ? 'flex' : 'none'};align-items:center;gap:4px;font-size:11px;color:var(--text2);cursor:pointer;white-space:nowrap"><input type="checkbox" class="tpf-duration" ${field.is_duration === true ? 'checked' : ''} onchange="_todoFormDurationPicked(this)" style="width:15px;height:15px;accent-color:var(--accent)"> مدت کار</label>
      <button type="button" style="${mini};color:var(--red)" onclick="_todoFormRemoveRow(this)" title="حذف فیلد" aria-label="حذف فیلد">✕</button>
    </div>
    <input class="form-input tpf-options" placeholder="گزینه‌های لیست با ویرگول: عروس، مادر عروس، ساقدوش" value="${escapeHtml((field.options || []).join('، '))}" style="margin-top:6px;padding:7px 9px;${field.type === 'select' ? '' : 'display:none'}">
  </div>`;
}

function _todoFormTypeChanged(sel) {
  const row = sel && sel.closest('.tpf-row');
  const opts = row && row.querySelector('.tpf-options');
  if (opts) opts.style.display = sel.value === 'select' ? '' : 'none';
  const wrap = row && row.querySelector('.tpf-duration-wrap');
  if (wrap) {
    const can = _todoFormCanBeDuration(sel.value);
    wrap.style.display = can ? 'flex' : 'none';
    if (!can) { wrap.querySelector('.tpf-duration').checked = false; row.removeAttribute('data-dur-set'); }
    _todoFormDurationAuto();
  }
}

// ── تیک «مدت کار»: کدام فیلد فرم طول کار است (حداکثر یکی در هر فرم) ──
// data-dur-set یعنی مدیر خودش انتخاب کرده و در فرم ذخیره می‌شود؛ وگرنه تیک فقط حدس از روی نام است.
function _todoFormCanBeDuration(type) {
  return ['text', 'number', 'select', 'time'].includes(type || 'text');
}
function _todoFormDurationPicked(box) {
  const picked = box && box.closest('.tpf-row');
  if (!picked) return;
  if (box.checked) {
    document.querySelectorAll('#tpf-fields .tpf-row').forEach(row => {
      const other = row.querySelector('.tpf-duration');
      if (row === picked || !other || !other.checked) return;
      other.checked = false;
      row.setAttribute('data-dur-set', '1');
    });
  }
  picked.setAttribute('data-dur-set', '1');
  _todoFormDurationAuto();
}
function _todoFormDurationAuto() {
  const rows = [...document.querySelectorAll('#tpf-fields .tpf-row')];
  let taken = rows.some(row => row.hasAttribute('data-dur-set') && row.querySelector('.tpf-duration')?.checked);
  rows.forEach(row => {
    const box = row.querySelector('.tpf-duration');
    if (!box || row.hasAttribute('data-dur-set')) return;
    const field = { label: row.querySelector('.tpf-label')?.value || '', type: row.querySelector('.tpf-type')?.value || 'text' };
    box.checked = !taken && _todoFormCanBeDuration(field.type)
      && (_quickTodoScheduleFieldKind(field) === 'duration' || _todoFormMaybeDuration(field));
    if (box.checked) taken = true;
  });
}
// کارهای قبلی نسخه‌ی خودشان از فرم را دارند؛ انتخاب تازه‌ی «مدت کار» هنگام ویرایش به آن‌ها هم برسد
function _todoFormAdoptDuration(form) {
  const live = form && form.id != null ? _todoFormById(form.id) : null;
  if (!live) return form;
  (form.fields || []).forEach(f => {
    const now = (live.fields || []).find(x => String(x.id) === String(f.id));
    if (now && typeof now.is_duration === 'boolean') f.is_duration = now.is_duration;
  });
  return form;
}

function _todoFormMoveRow(btn, dir) {
  const row = btn && btn.closest('.tpf-row');
  if (!row) return;
  if (dir < 0 && row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling);
  if (dir > 0 && row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row);
}

function _todoFormRemoveRow(btn) {
  const row = btn && btn.closest('.tpf-row');
  if (row) row.remove();
  _todoFormDurationAuto();
}

function _todoFormAddFieldRow() {
  const list = document.getElementById('tpf-fields');
  if (!list) return;
  list.insertAdjacentHTML('beforeend', _todoFormFieldRowHtml(null));
  const rows = list.querySelectorAll('.tpf-row');
  rows[rows.length - 1]?.querySelector('.tpf-label')?.focus();
}

// id > 0: edit, 0: new empty form, -1: new form from the customer-info preset
function _openTodoFormEditor(id) {
  if (!_todoFormsCanManage()) return;
  const cfg = _todoFormsCfg();
  const form = id > 0 ? _todoFormById(id) : null;
  const preset = id === -1 ? _TODO_FORM_PRESET_SHINION.map(f => ({ ...f, id: _todoFormNewFieldId(), options: [] })) : null;
  const fields = form ? form.fields : (preset || [{ id: _todoFormNewFieldId(), label: '', type: 'text', required: true, options: [] }]);
  const name = form ? form.name : (preset ? 'اطلاعات مشتری' : '');
  const isDefault = form ? String(cfg.default_id) === String(form.id) : !_todoForms().length;
  openModal(form ? '✏️ ویرایش فرم' : '📝 فرم جدید', `
    <input type="hidden" id="tpf-id" value="${form ? Number(form.id) : 0}">
    <div class="form-group full">
      <label class="form-label">نام فرم *</label>
      <input class="form-input" id="tpf-name" value="${escapeHtml(name)}" placeholder="مثلاً: اطلاعات مشتریان">
    </div>
    <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text2);cursor:pointer;margin-bottom:12px"><input type="checkbox" id="tpf-default" ${isDefault ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--accent)"> فرم پیش‌فرض (در کار جدید خودکار انتخاب شود)</label>
    <label class="form-label">فیلدها</label>
    <div id="tpf-fields">${fields.map(_todoFormFieldRowHtml).join('')}</div>
    <button type="button" class="btn btn-ghost" onclick="_todoFormAddFieldRow()">+ فیلد</button>
  `, [
    { label: 'ذخیره فرم', cls: 'btn-primary', action: 'saveTodoFormEditor()' },
    { label: 'انصراف', cls: 'btn-ghost', action: '_openTodoFormsManager()' },
  ]);
  _todoFormDurationAuto();
}

function saveTodoFormEditor() {
  const cfg = _todoFormsCfg();
  const id = Number(document.getElementById('tpf-id')?.value || 0);
  const name = String(document.getElementById('tpf-name')?.value || '').trim();
  if (!name) { showToast('نام فرم را وارد کن', 'error'); return; }
  const fields = [...document.querySelectorAll('#tpf-fields .tpf-row')].map(row => ({
    id: row.getAttribute('data-field-id') || _todoFormNewFieldId(),
    label: String(row.querySelector('.tpf-label')?.value || '').trim(),
    type: row.querySelector('.tpf-type')?.value || 'text',
    required: !!row.querySelector('.tpf-required')?.checked,
    in_list: !!row.querySelector('.tpf-inlist')?.checked,
    ...(row.hasAttribute('data-dur-set') ? { is_duration: !!row.querySelector('.tpf-duration')?.checked } : {}),
    options: String(row.querySelector('.tpf-options')?.value || '').split(/[,،\n]/).map(s => s.trim()).filter(Boolean),
  })).filter(f => f.label);
  if (!fields.length) { showToast('حداقل یک فیلد با نام اضافه کن', 'error'); return; }
  const bad = fields.find(f => f.type === 'select' && !f.options.length);
  if (bad) { showToast(`برای «${bad.label}» گزینه‌های لیست را وارد کن`, 'error'); return; }
  const dup = _todoForms().find(f => f.name.trim() === name && Number(f.id) !== id);
  if (dup) { showToast('فرمی با همین نام وجود دارد', 'error'); return; }
  let form = id > 0 ? cfg.forms.find(f => Number(f.id) === id) : null;
  if (form) {
    form.name = name;
    form.fields = fields;
    form.updated_at = new Date().toISOString();
  } else {
    form = { id: cfg.next_id++, name, fields, created_at: new Date().toISOString() };
    cfg.forms.push(form);
  }
  if (document.getElementById('tpf-default')?.checked) cfg.default_id = form.id;
  else if (String(cfg.default_id) === String(form.id)) cfg.default_id = null;
  _save();
  showToast('فرم ذخیره شد ✓', 'success');
  _openTodoFormsManager();
}

async function _deleteTodoForm(id) {
  const cfg = _todoFormsCfg();
  const form = _todoFormById(id);
  if (!form) return;
  if (!await tpConfirm(`فرم «${form.name}» حذف شود؟ کارهایی که قبلاً با این فرم ساخته شده‌اند اطلاعاتشان را نگه می‌دارند.`)) return;
  cfg.forms = cfg.forms.filter(f => Number(f.id) !== Number(id));
  if (String(cfg.default_id) === String(id)) cfg.default_id = null;
  _save();
  showToast('فرم حذف شد', '');
  _openTodoFormsManager();
}

// ── fields inside the new / edit todo modal ─────────────────────────────────
// window._todoFormDraft = { form (snapshot or null), values, extra }

// کار جدید با همان انتخاب دفعه قبل باز می‌شود: اگر آخرین کار با فرم ثبت شد همان فرم،
// اگر بدون فرم بود ساده و بدون فرم. (برای هر کاربر روی هر دستگاه جدا)
function _todoLastFormKey() {
  return 'tp_todo_last_form' + (typeof _sbUser !== 'undefined' && _sbUser?.id ? '_' + _sbUser.id : '');
}
function _todoLastFormId(cfg) {
  let v = null;
  try { v = localStorage.getItem(_todoLastFormKey()); } catch (_) {}
  if (v === 'none') return '';
  if (v && _todoFormById(v)) return v;
  return cfg.default_id;
}
function _todoRememberLastForm() {
  const f = window._todoFormDraft && window._todoFormDraft.form;
  try { localStorage.setItem(_todoLastFormKey(), f && f.id != null ? String(f.id) : 'none'); } catch (_) {}
}

function _todoFormBlockHtml(t) {
  const forms = _todoForms();
  const cfg = _todoFormsCfg();
  const own = t && t.form ? t.form : null;
  let current = own;
  // کار جدید همیشه بدون فرم و بسته شروع می‌شود تا کارهای ساده بی‌دلیل برچسب «اطلاعات ناقص» نگیرند.
  if (!t) {
    current = null;
    window._tpFormOpen = false;
  }
  window._quickTodoPeopleState = [];
  window._quickTodoActive = null;
  window._todoFormDraft = {
    form: current ? _todoFormAdoptDuration(JSON.parse(JSON.stringify(current))) : null,
    values: { ...(t?.form_values || {}) },
    extra: Array.isArray(t?.form_extra) ? t.form_extra.map(x => ({ label: x.label || '', value: x.value || '' })) : [],
    linkedId: t && t.student_id != null ? t.student_id : null,
    financePackageId: t && t.form_package_id != null ? t.form_package_id : null,
    financePaymentId: t && t.form_payment_id != null ? t.form_payment_id : null,
    addCustomer: false,
  };
  setTimeout(() => { try { _todoLinkRefresh(); } catch (e) {} }, 0);
  if (!forms.length && !own) {
    if (!_todoFormsCanManage()) return '';
    return `<div class="form-group full todo-form-cta" id="todo-form-block-empty">
      ${t ? '' : '<button type="button" class="tp-form-close" onclick="_tpQuickCloseForm()" aria-label="بستن" title="بستن">×</button>'}
      <div class="todo-form-cta-body">
        <div class="todo-form-cta-title">برای کارهایت فرم بساز</div>
        <div class="tp-desc todo-form-cta-text">نام، تاریخ و ساعت، شماره تماس، شهر و آدرس هر مشتری را منظم ثبت کن. از متن سریع خودکار پر می‌شود و اگر چیزی جا بماند، یک روز قبل هشدار می‌دهد.</div>
        <div class="todo-form-cta-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="_todoFormStartPreset()">✨ ساخت فرم «اطلاعات مشتری»</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_openTodoFormsManager(${t ? 'false' : 'true'})">فرم دلخواه</button>
        </div>
      </div>
    </div>`;
  }
  const curId = current ? String(current.id) : '';
  const listed = forms.some(f => String(f.id) === curId);
  const options = [`<option value="">بدون فرم</option>`]
    .concat(own && !listed ? [`<option value="__own" selected>${escapeHtml(own.name || 'فرم این کار')}</option>`] : [])
    .concat(forms.map(f => `<option value="${Number(f.id)}" ${listed && String(f.id) === curId ? 'selected' : ''}>${escapeHtml(f.name)}</option>`))
    .join('');
  const manageBtn = _todoFormsCanManage() && !t
    ? `<button type="button" onclick="_openTodoFormsManager(true)" style="margin-right:auto;font-size:10px;padding:2px 8px;border-radius:5px;border:1px solid var(--border2);background:var(--bg3);color:var(--text2);cursor:pointer;font-family:var(--font)">مدیریت فرم‌ها</button>`
    : '';
  const closeBtn = !t ? `<button type="button" class="tp-form-close" onclick="_tpQuickCloseForm()" aria-label="برداشتن فرم" title="برداشتن فرم از این کار">×</button>` : '';
  return `<details class="todo-edit-accordion todo-compact-section todo-compact-work-form"><summary><span>فرم</span><span class="todo-acc-hint" id="todo-form-summary"></span><span class="todo-acc-chevron" aria-hidden="true">⌄</span></summary>
  <div class="form-group full" id="todo-form-block" style="border:1px solid rgba(124,106,247,.28);border-radius:10px;padding:10px;background:rgba(124,106,247,.045)">
    <label class="form-label" style="display:flex;align-items:center;gap:6px">📝 فرم کار${typeof tpHint === 'function' ? ' ' + tpHint('موارد غیر اختیاری اگر تا شب قبل از انجام کار پر نشوند، یادآوری «اطلاعات ناقص» می‌آید؛ ذخیره بدون آن‌ها هم ممکن است. اینکه کدام مورد زیر عنوان کار در فهرست دیده شود از «مدیریت فرم‌ها» تنظیم می‌شود.') : ''} ${manageBtn}${closeBtn}</label>
    <select class="form-input" id="todo-form-select" onchange="_onTodoFormSelect(this.value)">${options}</select>
    ${t ? '' : '<div id="todo-form-person" class="todo-form-person" style="display:none"></div>'}
    <div id="todo-form-fields" style="margin-top:8px" oninput="_tpQuickFormInput(event)" onchange="_tpQuickFormInput(event)">${_todoFormFieldsHtml()}</div>
  </div></details>`;
}

function _todoFormInputHtml(f, value) {
  const id = 'todo-ff-' + f.id;
  const sync = f.type === 'date' || f.type === 'time' ? ` data-ff-sched="${f.type}" oninput="_todoFormSyncSchedule(this)" onchange="_todoFormSyncSchedule(this)"` : '';
  const common = `class="form-input todo-ff" id="${escapeHtml(id)}" data-ff="${escapeHtml(f.id)}"${sync}`;
  const v = escapeHtml(value || '');
  if (f.type === 'textarea') return `<textarea ${common} rows="2">${v}</textarea>`;
  if (f.type === 'number') return `<input ${common} type="text" inputmode="numeric" value="${v}" style="direction:ltr;text-align:right">`;
  if (f.type === 'date') return `<input ${common.replace('class="form-input todo-ff"', 'class="form-input todo-ff jdate"')} type="text" inputmode="numeric" value="${v}" placeholder="از تقویم انتخاب کن 📅" style="direction:ltr;text-align:right">`;
  if (f.type === 'time') return `<input ${common} type="time" value="${v}" style="direction:ltr;text-align:right">`;
  if (f.type === 'phone') return `<input ${common} type="tel" inputmode="tel" value="${v}" placeholder="۰۹۱۲..." style="direction:ltr;text-align:right">`;
  if (f.type === 'location') return `<div class="tp-loc-wrap"><input ${common} type="text" value="${v}" placeholder="آدرس یا نام تالار"><button type="button" class="tp-loc-paste" onclick="_tpPasteMapLink('${escapeHtml(id)}')" title="لینک لوکیشن را از نشان یا گوگل‌مپ کپی کن و این را بزن">📍 لینک</button></div>`;
  if (f.type === 'select') {
    const opts = (f.options || []);
    const extraOpt = value && !opts.includes(value) ? [value] : [];
    return `<select ${common}><option value="">— انتخاب کن —</option>${extraOpt.concat(opts).map(o => `<option value="${escapeHtml(o)}" ${o === value ? 'selected' : ''}>${escapeHtml(o)}</option>`).join('')}</select>`;
  }
  return `<input ${common} type="text" value="${v}">`;
}

function _todoFormExtraRowHtml(x) {
  return `<div class="todo-ff-extra-row" style="display:flex;gap:6px;align-items:center;margin-bottom:6px">
    <input class="form-input todo-ff-extra-label" placeholder="عنوان (مثلاً رنگ مو)" value="${escapeHtml(x?.label || '')}" style="flex:1;min-width:0">
    <input class="form-input todo-ff-extra-value" placeholder="مقدار" value="${escapeHtml(x?.value || '')}" style="flex:1.4;min-width:0">
    <button type="button" class="btn btn-ghost" style="padding:4px 8px;color:var(--red)" onclick="_todoFormRemoveExtra(this)" title="حذف">✕</button>
  </div>`;
}

// فیلدهای فرم در پنجره‌ی کار: بدون دکمه‌ی «👁 لیست» (این تنظیم در «مدیریت فرم‌ها» است)،
// به جای ستاره روی همه، فقط کنار موارد غیرضروری «اختیاری»، و دو گروه «مشخصات» و «زمان و مبلغ»
function _tpFormIsWhenField(f) {
  return f.type === 'date' || f.type === 'time' || f.type === 'number' || /مبلغ|بیعانه|قیمت|هزینه|پرداخت/.test(String(f.label || ''));
}
function _todoFormSharedScheduleFields(fields) {
  // The form schema has no schedule-role flag. Keep every control visible when
  // several fields can feed the same task date or time.
  return ['date', 'time'].flatMap(type => {
    const matches = fields.filter(field => field.type === type && !_quickTodoScheduleFieldKind(field));
    return matches.length === 1 ? matches : [];
  });
}

function _todoFormFieldsHtml() {
  const d = window._todoFormDraft;
  if (!d || !d.form) return '';
  const all = d.form.fields || [];
  const anyRequired = all.some(f => f.required);
  const shared = _todoFormSharedScheduleFields(all);
  const cell = f => `<div class="form-group tp-ff-cell${f.type === 'textarea' ? ' is-wide' : ''}"${shared.includes(f) ? ' data-todo-shared-schedule="' + f.type + '"' : ''}>
      <label class="form-label tp-ff-label" for="${escapeHtml('todo-ff-' + f.id)}"><span>${escapeHtml(f.label)}${anyRequired && !f.required ? ' <i class="tp-ff-opt">اختیاری</i>' : ''}</span></label>
      ${_todoFormInputHtml(f, d.values?.[f.id] || '')}
    </div>`;
  const who = all.filter(f => !_tpFormIsWhenField(f));
  const when = all.filter(f => _tpFormIsWhenField(f));
  const group = (title, list) => list.length ? `${who.length && when.length ? `<div class="tp-ff-group-title">${title}</div>` : ''}<div class="tp-ff-grid">${list.map(cell).join('')}</div>` : '';
  const sharedNote = shared.length === 2 ? 'تاریخ و ساعت، همان زمان کار (بالا)'
    : shared[0]?.type === 'date' ? 'تاریخ، همان زمان کار (بالا)' : 'ساعت، همان زمان کار (بالا)';
  return `${shared.length ? '<div class="todo-shared-time-note">' + sharedNote + '</div>' : ''}${group('مشخصات', who)}${group('زمان و مبلغ', when)}
    <div id="todo-ff-link"></div>
    <div id="todo-ff-extras">${(d.extra || []).map(_todoFormExtraRowHtml).join('')}</div>
    <button type="button" class="tp-ff-add-extra" onclick="_todoFormAddExtra()">+ آیتم دیگر</button>`;
}

function _todoFormRenderFields() {
  const box = document.getElementById('todo-form-fields');
  if (box) box.innerHTML = _todoFormFieldsHtml();
  if (box && typeof attachJalaliDatePicker === 'function') box.querySelectorAll('.jdate').forEach(el => attachJalaliDatePicker(el));
  _refreshTodoSharedTime(true);
  _tpExtraSummary();
  if (typeof _todoLinkRefresh === 'function') _todoLinkRefresh();
  if (typeof _tpQuickFormMarkMissing === 'function') _tpQuickFormMarkMissing();
}

function _todoFormReadDom() {
  const values = {};
  document.querySelectorAll('#todo-form-fields .todo-ff').forEach(el => {
    values[el.getAttribute('data-ff')] = String(el.value || '').trim();
  });
  const extra = [...document.querySelectorAll('#todo-form-fields .todo-ff-extra-row')].map(row => ({
    label: String(row.querySelector('.todo-ff-extra-label')?.value || '').trim(),
    value: String(row.querySelector('.todo-ff-extra-value')?.value || '').trim(),
  })).filter(x => x.label || x.value);
  return { values, extra };
}

function _onTodoFormSelect(value) {
  const d = window._todoFormDraft || (window._todoFormDraft = { form: null, values: {}, extra: [] });
  const read = _todoFormReadDom();
  d.values = { ...(d.values || {}), ...read.values }; // keep values of fields with the same id
  d.extra = read.extra;
  if (value === '__own') return;
  d.form = value ? _todoFormSnapshot(_todoFormById(value)) : null;
  _todoFormRenderFields();
  _tpQuickCompactSync();
  if (typeof _tpFormRowSync === 'function') _tpFormRowSync();
}

function _todoFormAddExtra() {
  const box = document.getElementById('todo-ff-extras');
  if (!box) return;
  box.insertAdjacentHTML('beforeend', _todoFormExtraRowHtml(null));
  const rows = box.querySelectorAll('.todo-ff-extra-row');
  rows[rows.length - 1]?.querySelector('.todo-ff-extra-label')?.focus();
}

function _todoFormRemoveExtra(btn) {
  const row = btn && btn.closest('.todo-ff-extra-row');
  if (row) row.remove();
}

// What the modal holds now: { form, form_values, form_extra } (form may be null).
function _todoFormCollect() {
  const d = window._todoFormDraft;
  if (!d || !document.getElementById('todo-form-block')) return null;
  if (!d.form) return { form: null, form_values: {}, form_extra: [] };
  const read = _todoFormReadDom();
  const ids = new Set(d.form.fields.map(f => String(f.id)));
  const values = {};
  Object.keys(read.values).forEach(k => { if (ids.has(k) && read.values[k]) values[k] = read.values[k]; });
  const customer_mode = _todoCustMode(d, d.form, values);
  const finance = typeof _todoFormFinanceState === 'function' ? _todoFormFinanceState(d, d.form, values) : null;
  return { form: d.form, form_values: values, form_extra: read.extra, add_customer: customer_mode !== 'off', customer_mode, linked_id: d.linkedId ?? null, finance };
}

// تاریخ/ساعتِ فرم = زمانی که کار قرار است انجام شود.
function _todoFormNormDate(v) {
  const m = _todoFormDigits(v).trim().match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (!m) return '';
  const mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return m[1] + '/' + String(mo).padStart(2, '0') + '/' + String(d).padStart(2, '0');
}
function _todoFormNormTime(v) {
  const m = _todoFormDigits(v).trim().match(/^(\d{1,2})(?:[:.](\d{2}))?$/);
  if (!m) return '';
  const h = +m[1], mi = +(m[2] || 0);
  if (h > 23 || mi > 59) return '';
  return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
}
// { date, time } from a form snapshot + its values (empty strings when not set)
function _todoFormSchedule(form, values) {
  const out = { date: '', time: '' };
  (form?.fields || []).forEach(f => {
    const v = values?.[f.id];
    if (!v) return;
    if (f.type === 'date' && !out.date) out.date = _todoFormNormDate(v);
    if (f.type === 'time' && !out.time && !_quickTodoScheduleFieldKind(f)) out.time = _todoFormNormTime(v);
  });
  return out;
}
// While typing in the form's date/time, the task's own date/time follow it (single task only;
// with quick text each line keeps its own date and the form value is applied on save).
function _todoFormSyncSchedule(el) {
  if (!el) return;
  if (String(document.getElementById('todo-quick')?.value || '').trim()) return;
  const field = window._todoFormDraft?.form?.fields.find(f => String(f.id) === el.getAttribute('data-ff'));
  if (_quickTodoScheduleFieldKind(field || {})) return;
  const isDate = el.getAttribute('data-ff-sched') === 'date';
  const v = isDate ? _todoFormNormDate(el.value) : _todoFormNormTime(el.value);
  if (!v) return;
  const target = document.getElementById(isDate ? 'todo-date' : 'todo-time');
  if (!target || target.value === v) return;
  target.value = v;
  if (!isDate && typeof _updateTodoEndPreview === 'function') _updateTodoEndPreview();
}
// مدت/پایان فرم ← کادر «مدت» کار (فقط یک کار؛ در متن سریع هنگام ذخیره‌ی هر خط اعمال می‌شود).
// kind: فیلدی که عوض شده. با عوض شدن ساعت شروع فقط «ساعت پایان» مدت را عوض می‌کند، نه فیلد «مدت».
function _todoFormSyncDuration(kind) {
  const form = window._todoFormDraft?.form;
  const target = document.getElementById('todo-duration');
  if (!form || !target || String(document.getElementById('todo-quick')?.value || '').trim()) return;
  const values = _todoFormReadDom().values;
  if (kind === 'start' && form.fields.some(f => _todoFormFieldMinutes(f, values[f.id]))) return;
  const min = _todoFormDuration(form, values, document.getElementById('todo-time')?.value || '');
  if (!min || _todoDurationMinutes(target.value) === min) return;
  target.value = String(min);
  if (window._tpCatTouched) window._tpCatTouched.dur = true;
  _updateTodoEndPreview();
}
// برعکس: کادر «مدت» کار با دست عوض شد ← فیلدهای مدت/پایان فرم هم همان را نشان دهند
function _todoFormWriteDuration() {
  const form = window._todoFormDraft?.form;
  const min = _todoDurationMinutes(document.getElementById('todo-duration')?.value);
  if (!form || min < 5 || (String(document.getElementById('todo-quick')?.value || '').trim() && window._tpQuickItemCount !== 1)) return;
  const time = document.getElementById('todo-time')?.value || '';
  document.querySelectorAll('#todo-form-fields .todo-ff').forEach(el => {
    const f = form.fields.find(x => String(x.id) === el.getAttribute('data-ff'));
    const kind = f ? (_quickTodoScheduleFieldKind(f) || (_todoFormFieldMinutes(f, el.value) ? 'duration' : '')) : '';
    if (!kind || !el.value || f.type === 'select') return;
    if (kind === 'end') { if (time) el.value = _todoEndTime(time, min); return; }
    if (f.type === 'time') el.value = _tpHm(min);
    else if (f.type === 'number') el.value = String(/ساعت/.test(f.label) ? min / 60 : min);
    else el.value = _todoDurationLabel(min);
  });
}
// کارهای قبلی: فرم «یک ساعت» دارد ولی خود کار روی پیش‌فرض ۳۰ مانده ← در ویرایش مدت فرم بنشیند
function _todoFormRepairDuration(t) {
  const stored = _todoDurationMinutes(t);
  if (!stored || stored === 30) _todoFormSyncDuration('open');
}

// ── Todo ↔ customer link ────────────────────────────────────────────────────
// شماره تماس فرم = کلید شناسایی. اگر این شماره بین مشتری‌ها/بایگانی هست، کار به همان فرد وصل می‌شود.
// اگر نیست و تیک «به مشتریان هم اضافه شود» خورده، یک فرد در بایگانی با وضعیت «نیازمند پیگیری» ساخته می‌شود.
const TODO_LEAD_STATUS = 'نیازمند پیگیری';
function _todoPhoneKey(v) {
  const d = _todoFormDigits(v).replace(/\D/g, '');
  return d.length >= 8 ? d.slice(-10) : '';
}
function _todoFindCustomerByPhone(phone) {
  const k = _todoPhoneKey(phone);
  if (!k) return null;
  return (_db.students || []).find(s => s && !s.deleted_at && _todoPhoneKey(s.phone) === k) || null;
}
function _todoNormPersonName(v) {
  return String(v || '').replace(/[يئ]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]+/g, ' ').trim().toLowerCase();
}
function _todoFindCustomerByName(fullName) {
  const target = _todoNormPersonName(fullName);
  if (target.length < 2) return null;
  return (_db.students || []).find(s => s && !s.deleted_at && _todoNormPersonName(_todoCustomerName(s)) === target) || null;
}
function _todoCustomerById(id) {
  if (id == null || id === '') return null;
  return (_db.students || []).find(s => Number(s.id) === Number(id)) || null;
}
function _todoCanCreateCustomer() {
  return !(typeof _isTeamGuest === 'function' && _isTeamGuest());
}
function _todoFormIdentity(form, values) {
  const out = { fullName: '', phone: '', city: '', address: '' };
  (form?.fields || []).forEach(f => {
    const v = String(values?.[f.id] || '').trim();
    if (!v) return;
    const label = String(f.label || '');
    if (f.type === 'phone' && !out.phone) out.phone = v;
    else if (f.type === 'location' && !out.address) out.address = v;
    else if ((f.type === 'text' || !f.type) && /شهر/.test(label) && !out.city) out.city = v;
    else if ((f.type === 'text' || !f.type) && /نام/.test(label) && !out.fullName) out.fullName = v;
  });
  return out;
}
function _todoCustomerName(s) {
  return `${s?.name || ''} ${s?.lname || ''}`.trim() || 'بدون نام';
}
function _todoCustomerKindLabel(s) {
  return s.archived ? `بایگانی · ${s.relationship_status || '—'}` : 'مشتری';
}
// بیعانه ثبت شده = مشتری قطعی (پیش‌فرض انتخاب «مشتری قطعی»)
function _todoFormMoneyNum(v) {
  const s = _todoFormDigits(String(v ?? '')).replace(/[^\d]/g, '');
  if (!s) return 0;
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function _todoFormFinanceAmounts(form, values) {
  const fields = (form && Array.isArray(form.fields)) ? form.fields : [];
  let paidAmount = 0, paidLabel = '', paidFieldId = null;
  let totalAmount = 0, totalLabel = '', totalPriority = 0;
  for (const f of fields) {
    const label = String(f.label || '').trim();
    if (!label || /مانده|باقی/.test(label)) continue;
    const n = _todoFormMoneyNum(values?.[f.id]);
    if (n <= 0) continue;
    if (!paidAmount && /بیعانه|پیش[\s\u200c]*پرداخت|دریافتی|پرداخت[\s\u200c]*شده|پرداختی|واریزی/.test(label) && !/کل/.test(label)) {
      paidAmount = n;
      paidLabel = label;
      paidFieldId = String(f.id);
    }
  }
  for (const f of fields) {
    if (String(f.id) === paidFieldId) continue;
    const label = String(f.label || '').trim();
    if (!label || /مانده|باقی/.test(label)) continue;
    const n = _todoFormMoneyNum(values?.[f.id]);
    if (n <= 0) continue;
    const isStrongTotal = /مبلغ[\s\u200c]*کل|جمع[\s\u200c]*کل|قیمت[\s\u200c]*کل|هزینه[\s\u200c]*کل|کل[\s\u200c]*مبلغ|قرارداد/.test(label);
    const isGenericMoney = /مبلغ|قیمت|هزینه/.test(label);
    const prio = isStrongTotal ? 2 : isGenericMoney ? 1 : 0;
    if (prio > totalPriority) {
      totalPriority = prio;
      totalAmount = n;
      totalLabel = label;
    }
  }
  return { totalAmount, paidAmount, totalLabel, paidLabel, hasAny: totalAmount > 0 || paidAmount > 0 };
}
function _todoFormDepositFilled(form, values) {
  return _todoFormFinanceAmounts(form, values).paidAmount > 0;
}
function _todoCanRecordFinance() {
  if (typeof _isTeamGuest === 'function' && _isTeamGuest()) {
    return typeof _teamCan === 'function' && _teamCan('payments');
  }
  return true;
}
function _todoFormDefaultPackageTypeId(form, title) {
  const types = (typeof PKG_TYPES !== 'undefined' && Array.isArray(PKG_TYPES) && PKG_TYPES.length)
    ? PKG_TYPES
    : ((_db && Array.isArray(_db.package_types)) ? _db.package_types : []);
  if (!types.length) return null;
  const hay = `${form?.name || ''} ${title || ''}`.trim().toLowerCase();
  if (hay) {
    const matched = types.find(pt => pt && pt.label && hay.includes(String(pt.label).trim().toLowerCase()));
    if (matched) return matched.id;
  }
  return types[0].id;
}
function _todoFormFinanceState(st, form, values) {
  const fin = _todoFormFinanceAmounts(form, values);
  const method = (st && st.finMethod) || 'کارت به کارت';
  const defaultAccountId = (typeof _pickDefaultFinancialAccountId === 'function' ? _pickDefaultFinancialAccountId(method) : '') || '';
  const accountId = (st && st.finAccountId !== undefined) ? st.finAccountId : defaultAccountId;
  const typeId = (st && st.finTypeId !== undefined) ? st.finTypeId : _todoFormDefaultPackageTypeId(form, '');
  const enabled = (st && st.finEnabled !== undefined) ? !!st.finEnabled : fin.hasAny;
  return { enabled: fin.hasAny && enabled, method, accountId, typeId, totalAmount: fin.totalAmount, paidAmount: fin.paidAmount, totalLabel: fin.totalLabel, paidLabel: fin.paidLabel };
}
function _todoFinToggle(on) {
  const st = _todoLinkState();
  st.finEnabled = !!on;
  _todoLinkRefresh();
}
function _todoFinSet(field, value) {
  const st = _todoLinkState();
  if (field === 'method') {
    st.finMethod = value;
    if (st.finAccountId === undefined && typeof _pickDefaultFinancialAccountId === 'function') {
      st.finAccountId = _pickDefaultFinancialAccountId(value) || '';
    }
  } else if (field === 'accountId') {
    st.finAccountId = value;
  } else if (field === 'typeId') {
    st.finTypeId = value;
  }
}
function _todoFormFinanceBoxHtml(st, form, values, hasCustomerTarget) {
  if (!_todoCanRecordFinance() || !hasCustomerTarget) return '';
  const fin = _todoFormFinanceAmounts(form, values);
  const d = window._todoFormDraft || {};
  const existingPkg = d.financePackageId != null && (_db.packages || []).some(p => String(p.id) === String(d.financePackageId));
  const existingPay = d.financePaymentId != null && (_db.payments || []).some(p => String(p.id) === String(d.financePaymentId));
  if (existingPkg || existingPay) {
    const what = existingPkg && existingPay ? 'قرارداد و دریافتی' : existingPay ? 'دریافتی' : 'قرارداد';
    return `<div style="display:flex;align-items:center;gap:6px;margin-top:6px;padding:6px 10px;border-radius:9px;font-size:11.5px;border:1px solid rgba(62,207,142,.28);background:rgba(62,207,142,.06);color:var(--green)">💰 ${what} این فرم قبلاً در مدیریت مالی ثبت شده ✓</div>`;
  }
  if (!fin.hasAny) return '';
  const cur = typeof _curLabel === 'function' ? _curLabel() : 'تومان';
  const fmt = n => (typeof fa === 'function' ? fa(Number(n).toLocaleString('en-US')) : String(n));
  const fState = _todoFormFinanceState(st, form, values);
  let title = '';
  if (fin.totalAmount > 0 && fin.paidAmount > 0) {
    title = `ثبت قرارداد ${fmt(fin.totalAmount)} ${cur} و دریافتی ${fmt(fin.paidAmount)} ${cur} در مدیریت مالی`;
  } else if (fin.paidAmount > 0) {
    title = `ثبت دریافتی ${fmt(fin.paidAmount)} ${cur} در مدیریت مالی`;
  } else {
    title = `ثبت قرارداد ${fmt(fin.totalAmount)} ${cur} در مدیریت مالی`;
  }
  const types = (typeof PKG_TYPES !== 'undefined' && Array.isArray(PKG_TYPES) && PKG_TYPES.length)
    ? PKG_TYPES
    : ((_db && Array.isArray(_db.package_types)) ? _db.package_types : []);
  const methods = ['کارت به کارت', 'کارت‌خوان', 'نقدی', 'انتقال بانکی'];
  const accounts = Array.isArray(_db?.financial_accounts) ? _db.financial_accounts : [];
  const controls = fState.enabled ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
    ${fin.totalAmount > 0 && types.length ? `<select class="form-select" style="flex:1;min-width:110px;font-size:11.5px;padding:4px 8px;height:30px" aria-label="خدمت قرارداد" onchange="_todoFinSet('typeId', this.value)">${types.map(pt => `<option value="${escapeHtml(String(pt.id))}" ${String(pt.id) === String(fState.typeId) ? 'selected' : ''}>${escapeHtml(pt.label)}</option>`).join('')}</select>` : ''}
    ${fin.paidAmount > 0 ? `<select class="form-select" style="flex:1;min-width:105px;font-size:11.5px;padding:4px 8px;height:30px" aria-label="روش پرداخت" onchange="_todoFinSet('method', this.value)">${methods.map(m => `<option value="${escapeHtml(m)}" ${m === fState.method ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}</select>` : ''}
    ${fin.paidAmount > 0 && accounts.length && typeof financialAccountOptionsHtml === 'function' ? `<select class="form-select" style="flex:1;min-width:120px;font-size:11.5px;padding:4px 8px;height:30px" aria-label="حساب مالی" onchange="_todoFinSet('accountId', this.value)">${financialAccountOptionsHtml(fState.accountId || null)}</select>` : ''}
  </div>` : '';
  return `<div style="margin-top:6px;padding:7px 10px;border-radius:9px;font-size:12px;border:1px solid rgba(124,106,247,.32);background:rgba(124,106,247,.07)">
    <label style="display:flex;align-items:center;gap:7px;cursor:pointer;margin:0">
      <input type="checkbox" ${fState.enabled ? 'checked' : ''} onchange="_todoFinToggle(this.checked)">
      <span>💰 ${escapeHtml(title)}</span>
    </label>
    ${controls}
  </div>`;
}
function _todoApplyFormFinance(t, collected) {
  if (!t || !collected || !collected.form || !collected.finance || !collected.finance.enabled) return;
  if (!_todoCanRecordFinance()) return;
  const sid = Number(t.student_id);
  const s = _todoCustomerById(sid);
  if (!s) return;
  const fin = _todoFormFinanceAmounts(collected.form, collected.form_values);
  if (!fin.hasAny) return;
  const hasPkg = t.form_package_id != null && (_db.packages || []).some(p => String(p.id) === String(t.form_package_id));
  const hasPay = t.form_payment_id != null && (_db.payments || []).some(p => String(p.id) === String(t.form_payment_id));
  if (s.archived && fin.paidAmount > 0 && _todoCanCreateCustomer()) {
    try { window.api.students.setArchived({ id: sid, archived: false }); } catch (e) {}
  }
  const today = typeof _todayJalaliStr === 'function' ? _todayJalaliStr() : (typeof _formatJalali === 'function' && typeof _todayJalali === 'function' ? _formatJalali(..._todayJalali()) : '');
  const refLabel = String(t.title || collected.form?.name || 'رزرو').trim();
  let pkgId = hasPkg ? t.form_package_id : null;
  let createdPkg = false;
  let createdPay = false;
  // اینجا پنجره پرسش نداریم: برای پرسنل در حالت سخت‌گیرانه قرارداد ثبت نمی‌شود و پولی که گرفته شده جدا ثبت می‌شود.
  const credit = fin.totalAmount > 0 && !hasPkg && typeof _creditLimitState === 'function'
    ? _creditLimitState(sid, fin.totalAmount - (hasPay ? 0 : fin.paidAmount)) : null;
  const creditBlocked = credit?.action === 'block';
  if (credit?.exceeded) {
    showToast(creditBlocked ? 'قرارداد این فرم از سقف اعتبار مشتری بیشتر است و ثبت نشد؛ از مدیر بخواه ثبتش کند' : 'این قرارداد از سقف اعتبار مشتری بیشتر است', creditBlocked ? 'error' : 'warning');
  }
  if (fin.totalAmount > 0 && !hasPkg && !creditBlocked && window.api?.packages?.add) {
    const typeId = collected.finance.typeId || _todoFormDefaultPackageTypeId(collected.form, t.title);
    try {
      const prevLen = (_db.packages || []).length;
      window.api.packages.add({
        student_id: sid,
        type_id: typeId,
        total_amount: fin.totalAmount,
        initial_cost: 0,
        current_payment: 0,
        date: today,
        note: `${fin.totalLabel || 'قرارداد'} — ${refLabel}`,
      });
      if ((_db.packages || []).length > prevLen) {
        pkgId = _db.packages[_db.packages.length - 1].id;
        t.form_package_id = pkgId;
        createdPkg = true;
      }
    } catch (e) { console.warn('[TeamPulse] form package record failed:', e); }
  }
  if (fin.paidAmount > 0 && !hasPay && window.api?.payments?.add) {
    const method = collected.finance.method || 'کارت به کارت';
    const rawAcc = collected.finance.accountId;
    const account_id = (rawAcc !== undefined && rawAcc !== null && String(rawAcc).trim() !== '') ? rawAcc : null;
    try {
      const prevLen = (_db.payments || []).length;
      window.api.payments.add({
        student_id: sid,
        package_id: pkgId || null,
        amount: fin.paidAmount,
        date: today,
        method,
        account_id,
        note: `${fin.paidLabel || 'بیعانه'} — ${refLabel}`,
      });
      if ((_db.payments || []).length > prevLen) {
        t.form_payment_id = _db.payments[_db.payments.length - 1].id;
        createdPay = true;
      }
    } catch (e) { console.warn('[TeamPulse] form payment record failed:', e); }
  }
  if (createdPkg || createdPay) {
    t.form_finance_synced_at = new Date().toISOString();
    const msg = createdPkg && createdPay
      ? 'قرارداد و دریافتی در مدیریت مالی ثبت شد ✓'
      : createdPay ? 'دریافتی در مدیریت مالی ثبت شد ✓' : 'قرارداد در مدیریت مالی ثبت شد ✓';
    if (typeof showToast === 'function') showToast(msg, 'success');
  }
}
// حالت افزودن فرد جدید: off | lead (بایگانی · نیازمند پیگیری) | customer (مستقیم به مشتریان)
function _todoCustMode(state, form, values) {
  if (state && state.custMode) return state.custMode;
  if (_todoFormDepositFilled(form, values)) return 'customer';
  return state && state.addCustomer ? 'lead' : 'off';
}
function _todoCreateLeadFromForm(idn, asCustomer) {
  const parts = String(idn.fullName || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const cityKey = typeof archiveHeaderKey === 'function' ? archiveHeaderKey('شهر') : 'شهر';
  const row = {
    name: parts.shift() || idn.phone, lname: parts.join(' '),
    phone: idn.phone || '', description: idn.address || '',
    relationship_status: asCustomer ? 'مشتری شد' : TODO_LEAD_STATUS,
    customer_category: 'شخصی', referral_source: 'متفرقه',
    date: typeof _todayJalaliStr === 'function' ? _todayJalaliStr() : '',
    archive_data: idn.city ? { [cityKey]: idn.city } : {},
  };
  const prevLen = Array.isArray(_db.students) ? _db.students.length : 0;
  try { window.api.students.addArchivedBulk([row]); } catch (e) { return null; }
  const s = (Array.isArray(_db.students) && _db.students.length > prevLen ? _db.students[_db.students.length - 1] : null)
    || (idn.phone ? _todoFindCustomerByPhone(idn.phone) : null)
    || (idn.fullName ? _todoFindCustomerByName(idn.fullName) : null);
  if (s && asCustomer) {
    try { window.api.students.setArchived({ id: s.id, archived: false }); } catch (e) {}
    showToast(`«${_todoCustomerName(s)}» به مشتریان اضافه شد`, 'success');
  } else if (s) showToast(`«${_todoCustomerName(s)}» با وضعیت «${TODO_LEAD_STATUS}» به بایگانی مشتریان اضافه شد`, 'success');
  return s;
}
function _todoApplyCustomerLink(t, collected) {
  if (!t || !collected || !collected.form) return;
  const idn = _todoFormIdentity(collected.form, collected.form_values);
  const hasPhone = !!_todoPhoneKey(idn.phone);
  const hasName = _todoNormPersonName(idn.fullName).length >= 2;
  let s = hasPhone ? _todoFindCustomerByPhone(idn.phone) : null;
  if (!s && hasName) s = _todoFindCustomerByName(idn.fullName);
  const mode = collected.customer_mode || (collected.add_customer ? 'lead' : 'off');
  if (!s && (hasPhone || hasName) && mode !== 'off' && _todoCanCreateCustomer()) s = _todoCreateLeadFromForm(idn, mode === 'customer');
  if (s) t.student_id = Number(s.id);
  else if (hasPhone) delete t.student_id; // شماره عوض شد و به کسی نمی‌خورد
  else if (!t.student_id && _todoCustomerById(collected.linked_id)) t.student_id = Number(collected.linked_id);
}
// کار انجام شد → «آخرین فعالیت» فرد به‌روز شود
function _todoTouchLinkedCustomer(t) {
  if (!_todoCanCreateCustomer()) return;
  const s = _todoCustomerById(t && t.student_id);
  if (!s) return;
  const now = new Date().toISOString();
  s.last_activity_at = now;
  s.updated_at = now;
  setTimeout(() => { try { _save(); } catch (e) {} }, 0);
}
// state of the «add to customers» tick: per person with quick text, otherwise the modal draft
function _todoLinkState() {
  const d = window._todoFormDraft || {};
  const quick = String(document.getElementById('todo-quick')?.value || '').trim();
  if (quick && window._quickTodoActive != null) {
    const p = _quickTodoPerson(window._quickTodoActive);
    if (p.addCustomer === undefined) p.addCustomer = window._quickTodoActive === 0 ? !!d.addCustomer : false;
    return p;
  }
  return d;
}
function _todoLinkToggle(on) {
  _todoLinkState().addCustomer = !!on;
}
function _todoLinkSetMode(mode) {
  const st = _todoLinkState();
  st.custMode = mode;
  st.addCustomer = mode !== 'off';
  _todoLinkRefresh();
}
// فردِ بایگانی (سرنخ) که به این کار وصل است → همین‌جا مستقیم مشتری شود
async function _todoLinkConvert(id) {
  const s = _todoCustomerById(id);
  if (!s) return;
  try { await window.api.students.setArchived({ id: Number(id), archived: false }); } catch (e) { showToast('تبدیل به مشتری ناموفق بود', 'error'); return; }
  showToast(`«${_todoCustomerName(s)}» به مشتریان منتقل شد ✓`, 'success');
  _todoLinkRefresh();
}
function _todoLinkRefresh() {
  const box = document.getElementById('todo-ff-link');
  const d = window._todoFormDraft;
  if (!box) return;
  if (!d || !d.form) { _tpSetLinkHtml(box, ''); return; }
  const st = _todoLinkState();
  const values = typeof _todoFormReadDom === 'function' ? _todoFormReadDom().values : {};
  const idn = _todoFormIdentity(d.form, values);
  const hasPhone = !!_todoPhoneKey(idn.phone);
  const hasName = _todoNormPersonName(idn.fullName).length >= 2;
  let s = hasPhone ? _todoFindCustomerByPhone(idn.phone) : null;
  if (!s && hasName) s = _todoFindCustomerByName(idn.fullName);
  if (!s && !hasPhone) s = _todoCustomerById(d.linkedId) || (window._tpCustomerPick?.id != null ? _todoCustomerById(window._tpCustomerPick.id) : null);
  const wrap = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px;padding:7px 10px;border-radius:9px;font-size:12px';
  if (s) {
    const convert = s.archived && _todoCanCreateCustomer()
      ? `<button type="button" class="tp-link-convert" onclick="_todoLinkConvert(${Number(s.id)})">✓ تبدیل به مشتری</button>`
      : `<span style="color:var(--text3);margin-right:auto">این کار به پرونده‌اش وصل می‌شود</span>`;
    const finHtml = _todoFormFinanceBoxHtml(st, d.form, values, true);
    _tpSetLinkHtml(box, `<div style="${wrap};border:1px solid rgba(62,207,142,.3);background:rgba(62,207,142,.06)">👤 <b>${escapeHtml(_todoCustomerName(s))}</b><span style="color:var(--text3)">${escapeHtml(_todoCustomerKindLabel(s))}</span>${convert}</div>${finHtml}`);
    return;
  }
  if ((hasPhone || hasName) && _todoCanCreateCustomer()) {
    const mode = _todoCustMode(st, d.form, values);
    const auto = !st.custMode && mode === 'customer';
    const who = idn.fullName ? `«${escapeHtml(idn.fullName)}» ` : '';
    const opt = (m, label) => `<button type="button" class="${mode === m ? 'is-on' : ''}" aria-pressed="${mode === m}" onclick="_todoLinkSetMode('${m}')">${label}</button>`;
    const finHtml = _todoFormFinanceBoxHtml(st, d.form, values, mode !== 'off');
    _tpSetLinkHtml(box, `<div class="tp-link-pick"><span class="tp-link-q">👤 ${who}فرد جدید است. اضافه شود به:</span>
      <span class="tp-link-seg" role="group">${opt('off', 'اضافه نشود')}${opt('lead', 'سرنخ · بایگانی')}${opt('customer', 'مشتری قطعی')}</span>
      ${auto ? '<span class="tp-link-auto">چون بیعانه ثبت شده</span>' : ''}</div>${finHtml}`);
    return;
  }
  _tpSetLinkHtml(box, '');
}
// بازسازی جعبه‌ی «اتصال به مشتری» فقط وقتی محتوا واقعاً عوض شده؛
// وگرنه blurِ فیلد شماره (رویداد change) چک‌باکس را وسط کلیک عوض می‌کرد و کلیک گم می‌شد
function _tpSetLinkHtml(box, html) {
  if (box._tpLinkHtml === html) return;
  box._tpLinkHtml = html;
  box.innerHTML = html;
}
// نشان «👥 مشتری» روی کارت کارِ وصل‌شده؛ کلیک = رفتن به ستون همان مشتری در بُرد جلسات (۱۴۰۵/۰۹/۱۷).
function _todoCustomerGotoChipHtml(t, category) {
  const sid = Number(t?.student_id);
  if (!Number.isSafeInteger(sid) || sid <= 0 || !_teamCan('students')) return '';
  const s = _todoCustomerById(sid);
  if (s?.deleted_at || (!s && !category)) return '';
  const name = s ? _todoCustomerName(s) : '';
  const title = name ? `باز کردن ${name} در امور مشتریان` : 'باز کردن مشتری مرتبط در امور مشتریان';
  return `<button type="button" ${category ? `class="tp-todo-category-badge tp-cust-goto" style="--cat:${category.color}"` : 'class="tp-chip tp-cust-goto"'} onclick="_todoGotoCustomerColumn(event,${sid})" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">${category ? 'امور مشتریان ↗' : '👥 ' + escapeHtml(name)}</button>`;
}
function _todoGotoCustomerColumn(ev, sid) {
  try { if (ev) { ev.stopPropagation(); if (ev.preventDefault) ev.preventDefault(); } } catch (_) {}
  const s = _todoCustomerById(sid);
  if (s && s.archived) { if (typeof _openLinkedCustomer === 'function') _openLinkedCustomer(Number(sid)); return; }
  window._sessFocusKeep = null;
  window._sessFocusStudentId = Number(sid);
  if (typeof _homeNavigate === 'function') _homeNavigate('students', 'sessions');
}
function _todoCustomerChipHtml(t) {
  const s = _todoCustomerById(t && t.student_id);
  if (!s) return '';
  return `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;border:1px solid rgba(62,207,142,.28);border-radius:10px;padding:8px 10px;background:rgba(62,207,142,.05)">👤 <b style="color:var(--text)">${escapeHtml(_todoCustomerName(s))}</b><span style="color:var(--text3);font-size:11px">${escapeHtml(_todoCustomerKindLabel(s))}</span><button type="button" class="btn btn-ghost btn-sm" style="margin-right:auto" onclick="closeModal();_openLinkedCustomer(${Number(s.id)})">مشاهده پرونده</button></div>`;
}

// ── انتخاب مشتری برای کار (۱۴۰۵/۰۹/۱۶) ─────────────────────────────────────
// کار با student_id به پرونده‌ی مشتری وصل می‌شود؛ همان چیزی که نوار «امروز» بُرد جلسات و
// بخش کارهای پرونده‌ی مشتری می‌خوانند. انتخاب دستی بر اتصال خودکار از روی شماره‌ی فرم مقدم است.
function _tpCustomerPickReset(id, touched) {
  window._tpCustomerPick = { id: id != null && id !== '' ? Number(id) : null, touched: !!touched, open: false, q: '', dismissed: [] };
}
function _tpCustomerPickState() {
  if (!window._tpCustomerPick) _tpCustomerPickReset(null, false);
  return window._tpCustomerPick;
}
function _tpCustomerPickName(id) {
  const s = id != null ? _todoCustomerById(id) : null;
  return s ? _todoCustomerName(s) : '';
}
function _tpCustomerPickResultsHtml(q) {
  const query = String(q || '').trim();
  if (!query) return '<div class="tp-cust-hint">اسم یا شماره‌ی مشتری را بنویس</div>';
  const digits = query.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\D/g, '');
  const rows = (_db.students || []).filter(s => s && !s.deleted_at && (
    (typeof _tpPersonNameMatches === 'function' ? _tpPersonNameMatches(s, query) : _todoCustomerName(s).includes(query)) ||
    (digits.length >= 4 && String(s.phone || '').replace(/\D/g, '').includes(digits))
  )).slice(0, 6);
  const exactExists = rows.some(s => _todoNormPersonName(_todoCustomerName(s)) === _todoNormPersonName(query) || (digits.length >= 8 && _todoPhoneKey(s.phone) === _todoPhoneKey(query)));
  const addNewBtn = _todoCanCreateCustomer() && !exactExists && query.length >= 2
    ? `<button type="button" class="tp-cust-row" style="color:var(--accent2);font-weight:600" onclick="_tpCustomerPickCreateNew()">➕ افزودن «${escapeHtml(query)}» به عنوان مشتری جدید</button>`
    : '';
  if (!rows.length) return addNewBtn || '<div class="tp-cust-hint">مشتری‌ای با این اسم پیدا نشد</div>';
  return rows.map(s => `<button type="button" class="tp-cust-row" onclick="_tpCustomerPickSet(${Number(s.id)})"><span>${escapeHtml(_todoCustomerName(s))}</span>${s.archived ? '<small>بایگانی</small>' : ''}</button>`).join('') + addNewBtn;
}
function _tpCustomerPickCreateNew() {
  if (!_todoCanCreateCustomer()) return;
  const st = _tpCustomerPickState();
  const raw = String(st.q || '').trim();
  if (raw.length < 2) return;
  const phoneMatch = raw.match(/(?:\+|00)?[0-9۰-۹٠-٩][\s\-0-9۰-۹٠-٩]{7,16}/);
  const phone = phoneMatch ? phoneMatch[0].trim() : '';
  const fullName = phone ? raw.replace(phoneMatch[0], ' ').replace(/\s+/g, ' ').trim() : raw;
  const existing = (phone ? _todoFindCustomerByPhone(phone) : null) || (fullName ? _todoFindCustomerByName(fullName) : null);
  if (existing) {
    _tpCustomerPickSet(existing.id);
    return;
  }
  const s = _todoCreateLeadFromForm({ fullName: fullName || phone, phone, city: '', address: '' }, true);
  if (s) _tpCustomerPickSet(s.id);
}
function _tpCustomerPickerInner() {
  const st = _tpCustomerPickState();
  const name = _tpCustomerPickName(st.id);
  if (name) {
    return `<div class="tp-cust-picked"><span>👤 ${escapeHtml(name)}</span><button type="button" onclick="_tpCustomerPickSet(null)" aria-label="برداشتن مشتری" title="برداشتن مشتری">×</button></div>`;
  }
  return `<input class="form-input tp-cust-q" id="tp-cust-q" autocomplete="off" value="${escapeHtml(st.q || '')}" placeholder="نام یا شماره‌ی مشتری…" oninput="_tpCustomerPickSearch(this.value)" onkeydown="_tpCustomerPickKey(event)">
    <div class="tp-cust-results" id="tp-cust-results">${_tpCustomerPickResultsHtml(st.q)}</div>`;
}
function _tpCustomerPickRender() {
  const st = _tpCustomerPickState();
  const box = document.getElementById('tp-cust-box');
  if (box) {
    const quick = box.dataset.quick === '1';
    box.innerHTML = (!quick || st.open) ? _tpCustomerPickerInner() : '';
  }
  const chip = document.getElementById('tp-qo-customer');
  if (chip) {
    const name = _tpCustomerPickName(st.id);
    chip.classList.toggle('is-on', !!name || !!st.open);
    chip.textContent = name ? '👤 ' + name : '👤 مشتری';
  }
}
async function _tpCustomerPickEnsureLoaded() {
  if (window._tpCustomerPickLoaded) return;
  try {
    if (typeof _ensureCompleteBusinessParts === 'function') await _ensureCompleteBusinessParts(['students']);
    window._tpCustomerPickLoaded = true;
  } catch (e) {}
}
// Enter = اولین نتیجه (handler ساده تا با CSP / tp-inline-bind سازگار باشد).
function _tpCustomerPickKey(ev) {
  if (!ev || ev.key !== 'Enter') return;
  ev.preventDefault();
  const b = document.querySelector('#tp-cust-results .tp-cust-row');
  if (b) b.click();
}
function _tpCustomerPickSearch(q) {
  const st = _tpCustomerPickState();
  st.q = q;
  const res = document.getElementById('tp-cust-results');
  if (res) res.innerHTML = _tpCustomerPickResultsHtml(q);
}
async function _tpQuickToggleCustomer() {
  const st = _tpCustomerPickState();
  st.open = !st.open;
  _tpCustomerPickRender();
  if (st.open) {
    setTimeout(() => document.getElementById('tp-cust-q')?.focus(), 0);
    await _tpCustomerPickEnsureLoaded();
    if (st.q) _tpCustomerPickSearch(st.q);
  }
}
function _tpCustomerPickSet(id) {
  const st = _tpCustomerPickState();
  st.id = id != null ? Number(id) : null;
  st.touched = true;
  st.q = '';
  if (st.id != null) {
    st.open = false;
    // کار مشتری: دسته‌ی «مشتریان» اگر دسته هنوز خودکار است.
    if (document.getElementById('tp-quick-opts') && !(window._tpQuickCat || '') && typeof _tpQuickSetCat === 'function') _tpQuickSetCat('clients');
  }
  _tpCustomerPickRender();
  _tpCustomerSuggestRefresh();
  if (typeof _todoLinkRefresh === 'function') _todoLinkRefresh();
  if (document.getElementById('todo-quick')) _updateQuickTodoPreview();
  if (st.id == null && st.open) setTimeout(() => document.getElementById('tp-cust-q')?.focus(), 0);
}
// پیشنهاد خودکار: اگر متن کار اسم یک مشتری را دارد (حتی با یک حرف اختلاف در فامیل)
// و هنوز مشتری‌ای انتخاب نشده، زیر چیپ‌ها می‌پرسد «به فلانی وصل بشه؟».
// اسم یک مشتری در متن هست؟ (برای تشخیص دسته؛ «نه» گفتن به پیشنهاد وصل، دسته را عوض نمی‌کند)
function _tpQuickCustomerMatch(text) {
  if (!String(text || '').trim() || typeof _sessCustomerNameMatcher !== 'function' || typeof _db === 'undefined') return null;
  const sig = (_db.students || []).length;
  if (!window._tpCustomerSuggestMatcher || window._tpCustomerSuggestSig !== sig) {
    window._tpCustomerSuggestMatcher = _sessCustomerNameMatcher();
    window._tpCustomerSuggestSig = sig;
  }
  const id = window._tpCustomerSuggestMatcher(text);
  return id == null ? null : Number(id);
}
function _tpCustomerSuggestId() {
  const st = _tpCustomerPickState();
  if (st.id != null) return null;
  // پنجره‌ی کار جدید: کادر متن سریع؛ پنجره‌ی ویرایش: عنوان کار.
  const quick = document.getElementById('todo-quick');
  const text = (quick ? quick.value : document.getElementById('todo-title')?.value) || '';
  if (!text.trim() || typeof _sessCustomerNameMatcher !== 'function') return null;
  const sig = (_db.students || []).length;
  if (!window._tpCustomerSuggestMatcher || window._tpCustomerSuggestSig !== sig) {
    window._tpCustomerSuggestMatcher = _sessCustomerNameMatcher();
    window._tpCustomerSuggestSig = sig;
  }
  const id = window._tpCustomerSuggestMatcher(text);
  if (id == null || (st.dismissed || []).includes(Number(id)) || !_todoCustomerById(id)) return null;
  return Number(id);
}
function _tpCustomerSuggestRefresh() {
  const box = document.getElementById('tp-cust-suggest');
  if (!box) return;
  const id = _tpCustomerSuggestId();
  if (id == null) { box.innerHTML = ''; return; }
  const name = _tpCustomerPickName(id);
  box.innerHTML = `<div class="tp-cust-suggest" role="status"><span>👤 به «${escapeHtml(name)}» وصل بشه؟</span><button type="button" class="btn btn-primary btn-sm" onclick="_tpCustomerSuggestAccept(${id})">وصل کن</button><button type="button" class="btn btn-ghost btn-sm" onclick="_tpCustomerSuggestDismiss(${id})">نه</button></div>`;
}
function _tpCustomerSuggestAccept(id) {
  _tpCustomerPickSet(id);
  _tpCustomerSuggestRefresh();
}
function _tpCustomerSuggestDismiss(id) {
  const st = _tpCustomerPickState();
  st.dismissed = (st.dismissed || []).concat([Number(id)]);
  _tpCustomerSuggestRefresh();
}
function _tpCustomerPickApply(t) {
  const st = window._tpCustomerPick;
  if (!t || !st || !st.touched) return;
  if (st.id != null && _todoCustomerById(st.id)) t.student_id = Number(st.id);
  else if (st.id == null) delete t.student_id;
}

// ── وصل گروهی کارها به مشتری (۱۴۰۵/۰۹/۱۷) ─────────────────────────────────
// کارهای بازِ وصل‌نشده‌ای که اسم یک مشتری در عنوانشان است (همان تطبیق بُرد جلسات)
// یک‌جا نشان داده می‌شوند تا با یک دکمه student_id بگیرند.
function _tpLinkCustomerCandidates() {
  if (typeof _sessCustomerNameMatcher !== 'function') return [];
  // ۱۴۰۵/۱۰/۰۱: تطبیق اسم با همه‌ی مشتری‌ها برای هر عنوان کار گران است (هر رندر فهرست کارها ~۷۰ms)؛
  // نتیجه‌ی هر عنوان تا وقتی فهرست مشتری‌ها عوض نشده (حداکثر ۶۰ ثانیه) روی خود تابع می‌ماند.
  const st = _db.students || [];
  const sig = st.length + '|' + (st.length ? String(st[st.length - 1]?.id) + String(st[0]?.id) : '');
  let mc = _tpLinkCustomerCandidates._c;
  if (!mc || mc.sig !== sig || Date.now() - mc.at > 60000) mc = _tpLinkCustomerCandidates._c = { sig, at: Date.now(), m: _sessCustomerNameMatcher(), map: new Map() };
  const match = title => {
    const k = String(title || '');
    if (!mc.map.has(k)) mc.map.set(k, mc.m(k));
    return mc.map.get(k);
  };
  const out = [];
  (_db.todos || []).forEach(t => {
    if (!t || t.status === 'deleted' || t.deleted_at || t._deleted) return;
    if (t.student_id != null && t.student_id !== '') return;
    if (t.done || t.archived || t._snapshot || t._occurrence) return;
    if (typeof _todoCanEdit === 'function' && !_todoCanEdit(t)) return;
    const sid = match(t.title);
    if (sid == null) return;
    const s = _todoCustomerById(sid);
    if (!s || s.deleted_at) return;
    out.push({ t, s });
  });
  return out;
}
function _tpLinkCustomersDismissKey() { return 'tp_link_cust_dismiss_' + (typeof _sbUser !== 'undefined' && _sbUser?.id ? _sbUser.id : ''); }
function _tpLinkCustomersBannerInner() {
  try { if (localStorage.getItem(_tpLinkCustomersDismissKey()) === _todayJalaliStr()) return ''; } catch (_) {}
  const n = _tpLinkCustomerCandidates().length;
  if (!n) return '';
  return `<div class="tp-link-cust-banner" role="status"><span>🔗 ${fa(n)} کار اسم یک مشتری را دارد ولی به پرونده‌اش وصل نیست؛ برای همین در «امور مشتریان» کامل دیده نمی‌شود.</span><button type="button" class="btn btn-primary btn-sm" onclick="_tpOpenLinkCustomers()">بررسی و وصل</button><button type="button" class="btn btn-ghost btn-sm" onclick="_tpDismissLinkCustomers()">بعداً</button></div>`;
}
function _tpLinkCustomersBannerHtml() {
  // مشتری‌ها در صفحه‌ی کارها همیشه بار نیستند؛ بعد از بار شدن، همین نوار تازه می‌شود.
  if (!window._tpCustomerPickLoaded && !window._tpLinkCustLoading && typeof _tpCustomerPickEnsureLoaded === 'function') {
    window._tpLinkCustLoading = true;
    _tpCustomerPickEnsureLoaded().finally(() => {
      window._tpLinkCustLoading = false;
      const el = document.getElementById('tp-link-cust-banner');
      if (el) el.innerHTML = _tpLinkCustomersBannerInner();
    });
  }
  return `<div id="tp-link-cust-banner">${_tpLinkCustomersBannerInner()}</div>`;
}
function _tpDismissLinkCustomers() {
  try { localStorage.setItem(_tpLinkCustomersDismissKey(), _todayJalaliStr()); } catch (_) {}
  const el = document.getElementById('tp-link-cust-banner');
  if (el) el.innerHTML = '';
}
function _tpOpenLinkCustomers() {
  const rows = _tpLinkCustomerCandidates();
  if (!rows.length) { showToast('کار وصل‌نشده‌ای با اسم مشتری پیدا نشد', 'success'); return; }
  const list = rows.map(({ t, s }) => `<label class="tp-link-cust-row"><input type="checkbox" checked data-tp-link-todo="${escapeHtml(String(t.id))}" data-tp-link-sid="${Number(s.id)}"><span class="tp-link-cust-title">${escapeHtml(t.title || '')}</span><span class="tp-link-cust-arrow">←</span><span class="tp-link-cust-name">👤 ${escapeHtml(_todoCustomerName(s))}</span></label>`).join('');
  openModal('🔗 وصل کارها به مشتری', `
    <div class="tp-desc" style="font-size:12px;color:var(--text2);line-height:1.8;margin-bottom:10px">این کارها اسم یک مشتری را دارند. هر کدام که درست نیست تیکش را بردار؛ بقیه به پرونده‌ی همان مشتری وصل می‌شوند و از این به بعد روی ستونش در «امور مشتریان» می‌آیند. عنوان و تاریخ کارها عوض نمی‌شود.</div>
    <div class="tp-link-cust-list">${list}</div>
  `, [
    { label: 'وصل کن', cls: 'btn-primary', action: '_tpApplyLinkCustomers()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}
function _tpApplyLinkCustomers() {
  const boxes = [...document.querySelectorAll('input[data-tp-link-todo]')].filter(b => b.checked);
  if (!boxes.length) { showToast('هیچ کاری انتخاب نشده', 'error'); return; }
  const now = new Date().toISOString();
  const changed = [];
  boxes.forEach(b => {
    const t = (_db.todos || []).find(x => String(x.id) === String(b.dataset.tpLinkTodo));
    const sid = Number(b.dataset.tpLinkSid);
    if (!t || !Number.isFinite(sid) || !_todoCustomerById(sid)) return;
    if (t.student_id != null && t.student_id !== '') return;
    t.student_id = sid;
    t.updated_at = now;
    changed.push(t);
  });
  closeModal();
  if (!changed.length) return;
  try {
    _save(true, { scheduleServerSync: false, quiet: true });
    changed.forEach(t => { void _syncTodoDelta(t, 'edit'); });
  } catch (e) {
    console.error('[TeamPulse] link todos to customers persist failed:', e);
  }
  showToast(`${fa(changed.length)} کار به مشتری وصل شد ✓`, 'success');
  renderTodoList({ skipMaintenance: true });
}

function _todoFormApply(t, collected) {
  if (!t || !collected) return;
  if (!collected.form) {
    delete t.form; delete t.form_values; delete t.form_extra; delete t.travel;
    return;
  }
  t.form = collected.form;
  t.form_values = collected.form_values;
  t.form_extra = collected.form_extra;
  if (typeof _todoApplyCustomerLink === 'function') _todoApplyCustomerLink(t, collected);
  if (typeof _todoApplyFormFinance === 'function') _todoApplyFormFinance(t, collected);
  _tpTravelApply(t);
}


// ═══════════════════════════════════════════════════════════════════════════
// فهرست کارها v2 (۱۴۰۵/۰۹/۱۱): نوار روزهای هفته، فیلتر دسته‌بندی، عقب‌افتاده‌ی
// جمع‌وجور، ۱-۳-۵ جمع‌شونده، ستون ساعت، کارت‌های کم‌ارتفاع، یادآوری فیلترها.
// ═══════════════════════════════════════════════════════════════════════════
var _TP_TODO_CATS = [
  { key: 'all', label: 'همه', icon: '', color: '#9d8fff' },
  { key: 'general', label: 'کاری', icon: '💼', color: '#60a5fa' },
  { key: 'clients', label: 'مشتریان', icon: '👥', color: '#e879f9' },
  { key: 'routine', label: 'روتین', icon: '🔄', color: '#34d399' },
  { key: 'personal', label: 'شخصی', icon: '🧘', color: '#a78bfa' },
];
var _TP_TODO_WD_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

function _tpTodoLsGet(key) { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } }
function _tpTodoLsSet(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }

var _tpTodoCat = (() => {
  const v = _tpTodoLsGet('tp_todo_list_cat');
  return v === 'work' || _TP_TODO_CATS.some(c => c.key === v) ? v : 'all';
})();
var _tpTodoDay = '';
var _tpTodoWeekStart = '';
var _tpTodoSubOpenId = null;
var _tpTodoTouchX = null;

function _tpTodoCatOf(t) {
  const c = t && t.category;
  return (c === 'clients' || c === 'routine' || c === 'personal' || c === 'general') ? c : 'general';
}
function _tpTodoCatColor(key) {
  if (key === 'shared') return '#22d3ee';
  const c = _TP_TODO_CATS.find(x => x.key === key);
  return c ? c.color : '#60a5fa';
}
function _tpTodoCatMatch(t) {
  const key = _tpTodoCatOf(t);
  return _tpTodoCat === 'all' || key === _tpTodoCat
    || (_tpTodoCat === 'work' && (key === 'general' || key === 'clients'));
}
function _tpTodoSelectedDay() {
  return (_tpTodoDay && _jalaliKey(_tpTodoDay)) ? _tpTodoDay : _todayJalaliStr();
}
function _tpTodoIsTodayView() {
  return _jalaliKey(_tpTodoSelectedDay()) === _jalaliKey(_todayJalaliStr());
}
function _tpTodoWeekStartOf(dateStr) {
  const [jy, jm, jd] = _jalaliParse(dateStr);
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
  const dow = new Date(gy, gm - 1, gd).getDay(); // 6 = شنبه
  return _formatJalali(..._addDays(jy, jm, jd, -((dow + 1) % 7)));
}
function _tpTodoWeekDays() {
  if (!_tpTodoWeekStart || !_jalaliKey(_tpTodoWeekStart)) _tpTodoWeekStart = _tpTodoWeekStartOf(_tpTodoSelectedDay());
  const [jy, jm, jd] = _jalaliParse(_tpTodoWeekStart);
  return Array.from({ length: 7 }, (_, i) => _formatJalali(..._addDays(jy, jm, jd, i)));
}
function _tpTodoRerender() {
  if (typeof currentPage === 'string' && currentPage !== 'todolist') return;
  renderTodoList({ skipMaintenance: true });
}
function _tpTodoSelectDay(day) {
  const today = _todayJalaliStr();
  const target = day && _jalaliKey(day) ? day : today;
  _tpTodoDay = _jalaliKey(target) === _jalaliKey(today) ? '' : target;
  _tpTodoWeekStart = _tpTodoWeekStartOf(target);
  _tpTodoSubOpenId = null;
  _tpTodoRerender();
}
function _tpTodoGoToday() { _tpTodoSelectDay(''); }
function _tpTodoShiftWeek(dir) {
  const [jy, jm, jd] = _jalaliParse(_tpTodoWeekStart || _tpTodoWeekStartOf(_tpTodoSelectedDay()));
  _tpTodoWeekStart = _formatJalali(..._addDays(jy, jm, jd, (+dir || 0) * 7));
  _tpTodoRerender();
}
function _tpTodoWeekTouchStart(ev) {
  const t = ev && ev.touches && ev.touches[0];
  _tpTodoTouchX = t ? t.clientX : null;
}
function _tpTodoWeekTouchEnd(ev) {
  const t = ev && ev.changedTouches && ev.changedTouches[0];
  if (_tpTodoTouchX == null || !t) return;
  const dx = t.clientX - _tpTodoTouchX;
  _tpTodoTouchX = null;
  if (Math.abs(dx) < 50) return;
  // راست‌به‌چپ: کشیدن به راست = هفته بعد، به چپ = هفته قبل
  _tpTodoShiftWeek(dx > 0 ? 1 : -1);
}
function _tpTodoSetCat(key) {
  _tpTodoCat = key === 'work' || _TP_TODO_CATS.some(c => c.key === key) ? key : 'all';
  _tpTodoLsSet('tp_todo_list_cat', _tpTodoCat);
  _tpTodoRerender();
}
let _tpTodoOverdueOpen = false;
function _tpTodoOverdueToggle(open) { _tpTodoOverdueOpen = open; }
function _tpTodo135Toggle(open) { _tpTodoLsSet('tp_todo_135_open', open ? '1' : '0'); }
function _tpTodoOpenSubAdd(id) {
  _tpTodoSubOpenId = id;
  document.querySelectorAll('.todo-row-lite.tp-sub-open').forEach(el => el.classList.remove('tp-sub-open'));
  document.querySelectorAll('.todo-row-lite[data-todo-id="' + id + '"]').forEach(el => el.classList.add('tp-sub-open'));
  setTimeout(() => { const inp = document.getElementById('todo-sub-add-' + id); if (inp) inp.focus(); }, 40);
}

// شمارش کارهای باز/انجام‌شده برای چند روز (+ نوبت‌های آینده‌ی تکراری‌ها)
function _tpTodoDayIndex(days) {
  const todayKey = _jalaliKey(_todayJalaliStr());
  const keys = days.map(d => _jalaliKey(d)).filter(Boolean);
  const maxK = Math.max(...keys);
  const idx = {};
  keys.forEach(k => { idx[k] = {}; });
  const overdue = {};
  const bump = (bucket, cat, done) => {
    ['all', cat].forEach(c => {
      const b = bucket[c] || (bucket[c] = { open: 0, done: 0 });
      if (done) b.done++; else b.open++;
    });
  };
  const all = _db.todos || [];
  for (let i = 0; i < all.length; i++) {
    const t = all[i];
    if (!t || !_todoCanView(t) || !_todoIsMineScope(t)) continue;
    if (t.archived && !t.done) continue;
    const cat = _tpTodoCatOf(t);
    const sched = _todoScheduledDate(t);
    const sk = sched ? _jalaliKey(sched) : todayKey;
    if (!t.done && sk < todayKey) bump(overdue, cat, false);
    if (idx[sk]) {
      if (t.done) { if (sk >= todayKey || _todoIsDoneToday(t, todayKey) || t.archived) bump(idx[sk], cat, true); }
      else bump(idx[sk], cat, false);
    }
    if (!t.done && !t.archived && t.repeat && t.repeat !== 'none' && maxK > todayKey) {
      let cursor = { ...t };
      for (let n = 0; n < 60; n++) {
        const nd = _calcNextRepeatDate(cursor);
        if (!nd) break;
        const nk = _jalaliKey(nd);
        if (!nk || nk > maxK) break;
        if (nk > todayKey && nk !== sk && idx[nk]) bump(idx[nk], cat, false);
        if (nd === cursor.date_jalali) break;
        cursor = { ...cursor, date_jalali: nd };
      }
    }
  }
  // کار مشترکِ پذیرفته‌شده از حساب دیگر: فقط زیر «همه» شمرده می‌شود (دسته ندارد).
  if (typeof _tpSharedAccepted === 'function') {
    _tpSharedAccepted().forEach(x => {
      const k = _jalaliKey(x.date_jalali);
      if (!idx[k]) return;
      const b = idx[k].all || (idx[k].all = { open: 0, done: 0 });
      if (x.done) b.done++; else b.open++;
    });
  }
  return { idx, overdue };
}

// کارهای یک روز غیر از امروز (به‌همراه پیش‌نمایش نوبت‌های تکراری)
function _tpTodoItemsForDay(day, ignoreCat) {
  const k = _jalaliKey(day);
  const todayKey = _jalaliKey(_todayJalaliStr());
  const out = [];
  const seen = new Set();
  (_db.todos || []).forEach(t => {
    if (!t || !_todoCanView(t) || !_todoIsMineScope(t) || (!ignoreCat && !_tpTodoCatMatch(t))) return;
    if (t.archived && !t.done) return;
    const sched = _todoScheduledDate(t);
    const sk = sched ? _jalaliKey(sched) : 0;
    if (sk === k) {
      if (k > todayKey && t.done) return;
      out.push(t); seen.add(t.id);
      return;
    }
    if (k > todayKey && !t.done && !t.archived && t.repeat && t.repeat !== 'none' && !seen.has(t.id)) {
      let cursor = { ...t };
      for (let n = 0; n < 60; n++) {
        const nd = _calcNextRepeatDate(cursor);
        if (!nd) break;
        const nk = _jalaliKey(nd);
        if (!nk || nk > k) break;
        if (nk === k) { out.push({ ...t, date_jalali: nd, _isRepeatPreview: true }); seen.add(t.id); break; }
        if (nd === cursor.date_jalali) break;
        cursor = { ...cursor, date_jalali: nd };
      }
    }
  });
  return out;
}

function _tpTodoWeekStripHtml(index, days) {
  const todayStr = _todayJalaliStr();
  const todayK = _jalaliKey(todayStr);
  const selK = _jalaliKey(_tpTodoSelectedDay());
  const cat = _tpTodoCat;
  // ماه و روز در تقویم حساب (شمسی یا میلادی) — ۱۴۰۵/۰۹/۱۷
  const first = DateService.monthOf(days[0]) || DateService.currentMonth();
  const last = DateService.monthOf(days[6]) || first;
  const mName = m => DateService.monthName(m);
  const monthLabel = first.m === last.m
    ? `${mName(first.m)} ${fa(first.y)}`
    : `${mName(first.m)} – ${mName(last.m)} ${fa(last.y)}`;
  const thisWeek = days.some(d => _jalaliKey(d) === todayK);
  const cells = days.map((d, i) => {
    const k = _jalaliKey(d);
    const b = (index.idx[k] || {})[cat] || { open: 0, done: 0 };
    let open = b.open;
    let late = false;
    if (k === todayK) late = !!((index.overdue[cat] || {}).open);
    else if (k < todayK && open > 0) late = true;
    const allDone = !open && b.done > 0;
    const badge = open
      ? `<span class="tp-wk-count${late ? ' is-late' : ''}">${fa(open)}</span>`
      : allDone ? '<span class="tp-wk-count is-done">✓</span>' : '<span class="tp-wk-count is-empty"></span>';
    const cls = ['tp-wk-day'];
    if (k === todayK) cls.push('is-today');
    if (k === selK) cls.push('is-sel');
    if (k < todayK) cls.push('is-past');
    if (late && k === todayK) cls.push('has-late');
    return `<button type="button" class="${cls.join(' ')}" onclick="_tpTodoSelectDay('${d}')" aria-pressed="${k === selK ? 'true' : 'false'}" aria-label="${escapeHtml(jalaliWeekdayName(d) + ' ' + DateService.disp(d))}">
      <span class="tp-wk-wd">${_TP_TODO_WD_SHORT[i]}</span>
      <span class="tp-wk-num">${fa(_tpTodoCalDayNum(d))}</span>
      ${badge}
    </button>`;
  }).join('');
  const showToday = !thisWeek || selK !== todayK;
  return `<div class="tp-wk" ontouchstart="_tpTodoWeekTouchStart(event)" ontouchend="_tpTodoWeekTouchEnd(event)">
    <div class="tp-wk-head">
      <button type="button" class="tp-wk-month" onclick="_tpTodoCalSetMode('month')" aria-expanded="false" title="باز کردن تقویم ماه و سال">${monthLabel}<span class="tp-wk-caret" aria-hidden="true">▾</span></button>
      ${showToday ? '<button type="button" class="tp-wk-today" onclick="_tpTodoGoToday()">امروز</button>' : ''}
      ${_tpTodoCalOptionsHtml('week')}
    </div>
    <div class="tp-wk-row">
      <button type="button" class="tp-wk-nav" onclick="_tpTodoShiftWeek(-1)" aria-label="هفته قبل">›</button>
      <div class="tp-wk-days">${cells}</div>
      <button type="button" class="tp-wk-nav" onclick="_tpTodoShiftWeek(1)" aria-label="هفته بعد">‹</button>
    </div>
  </div>`;
}

function _tpTodoCatChipsHtml(index, selDay) {
  const selK = _jalaliKey(selDay);
  const isToday = selK === _jalaliKey(_todayJalaliStr());
  const bucket = index.idx[selK] || {};
  const count = key => (bucket[key]?.open || 0) + (isToday ? index.overdue[key]?.open || 0 : 0);
  const workOn = ['work', 'general', 'clients'].includes(_tpTodoCat);
  const chips = _TP_TODO_CATS.filter(c => c.key !== 'clients').map(c => {
    const work = c.key === 'general';
    const n = work ? count('general') + count('clients') : count(c.key);
    const on = work ? workOn : _tpTodoCat === c.key;
    const dots = c.key === 'all' ? '' : '<i class="tp-cat-dot" aria-hidden="true"></i>';
    return `<button type="button" class="tp-cat-chip${on ? ' is-on' : ''}" style="--cat:${c.color}" onclick="_tpTodoSetCat('${work ? 'work' : c.key}')" aria-pressed="${on ? 'true' : 'false'}">
      ${dots}<span>${c.label}</span>${n ? `<b>${fa(n)}</b>` : ''}
    </button>`;
  }).join('');
  // ۱۴۰۵/۰۹/۲۵: زیردسته‌های «کاری» زبانه‌های متنی کوچک با خط زیر و تعداد، با برچسب «کاری ›» — نه ردیف دوم هم‌شکل ردیف اصلی
  const nGen = count('general'), nCli = count('clients');
  const workFilters = workOn ? [
    { key:'work', label:'همه', n: nGen + nCli },
    { key:'general', label:'قرارهای کاری', n: nGen },
    { key:'clients', label:'امور مشتریان', n: nCli },
  ].map(c => `<button type="button" class="tp-sub-tab${_tpTodoCat === c.key ? ' is-on' : ''}" style="--cat:${c.key === 'work' ? _tpTodoCatColor('general') : _tpTodoCatColor(c.key)}" onclick="_tpTodoSetCat('${c.key}')" aria-pressed="${_tpTodoCat === c.key}">${c.key === 'work' ? '' : '<i class="tp-cat-dot" aria-hidden="true"></i>'}<span>${c.label}</span>${c.n ? `<b>${fa(c.n)}</b>` : ''}</button>`).join('') : '';
  return `<div class="tp-cat-chips" role="toolbar" aria-label="فیلتر دسته‌بندی">${chips}</div>${workOn ? `<div class="tp-sub-tabs" role="group" aria-label="فیلتر کارهای کاری"><span class="tp-sub-lbl">کاری ›</span>${workFilters}</div>` : ''}`;
}

// ── صندوق «تازه از گوگل» (۱۴۰۵/۰۹/۲۴) ─────────────────────────────────────────
// کارهای تازه‌ای که از تقویمِ بی‌قانون آمده‌اند و هنوز دست‌نخورده‌اند (دسته‌ی کاری، بی‌فرم، بی‌مشتری).
function _todoGcalInboxList() {
  return (_db.todos || []).filter(t => t && t.gcal_inbox && !t.archived && !t.done && !t._snapshot && !t._occurrence &&
    !t.form && (!t.category || t.category === 'general') && t.student_id == null && _todoCanEdit(t));
}
function _todoGcalInboxDismissKey() { return 'tp_gcal_inbox_later_' + (_sbUser?.id || ''); }
function _todoGcalInboxStripHtml() {
  try {
    if (_isTeamGuest() || window._impersonating) return '';
    const n = _todoGcalInboxList().length;
    if (!n) return '';
    let later = 0;
    try { later = Number(sessionStorage.getItem(_todoGcalInboxDismissKey()) || 0); } catch (e) {}
    if (later >= n) return '';
    return `<div class="tp-gcal-inbox" role="status">
      <span>📥 ${fa(n)} کار تازه از Google Calendar هنوز دسته‌بندی نشده</span>
      <button type="button" class="btn btn-primary btn-sm" onclick="_todoGcalInboxOpen()">دسته‌بندی</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="_todoGcalInboxLater(${n})">بعداً</button>
    </div>`;
  } catch (e) { return ''; }
}
function _todoGcalInboxLater(n) {
  try { sessionStorage.setItem(_todoGcalInboxDismissKey(), String(n)); } catch (e) {}
  _tpTodoRerender();
}
function _todoGcalInboxDefaultForm(cat) {
  try {
    const rec = (typeof _tpCatDefaultsAll === 'function' ? _tpCatDefaultsAll() : {})[cat];
    const id = rec && rec.formId && rec.formId !== 'none' ? rec.formId : '';
    return id && _todoFormById(id) ? String(id) : '';
  } catch (e) { return ''; }
}
function _todoGcalInboxOpen() {
  const list = _todoGcalInboxList();
  if (!list.length) { _tpTodoRerender(); return; }
  const forms = _todoForms();
  const cats = _TP_TODO_CATS.filter(c => c.key !== 'all');
  const rows = list.map(t => {
    const guess = t.gcal_guess && cats.some(c => c.key === t.gcal_guess) ? t.gcal_guess : 'general';
    const formId = _todoGcalInboxDefaultForm(guess);
    const date = _todoScheduledDate(t);
    const id = escapeHtml(String(t.id));
    return `<div class="tp-gcal-inbox-row" data-inbox-id="${id}">
      <div class="tp-gcal-inbox-title"><b>${escapeHtml(t.title || 'کار بدون عنوان')}</b>${date ? `<small>${escapeHtml(DateService.disp(date))}${t.time ? ' · ' + escapeHtml(t.time) : ''}</small>` : ''}</div>
      <select class="form-input" data-inbox-cat onchange="_todoGcalInboxCatChanged(this)">
        ${cats.map(c => `<option value="${c.key}" ${c.key === guess ? 'selected' : ''}>${c.label}${c.key === guess && guess !== 'general' ? ' (پیشنهاد)' : ''}</option>`).join('')}
      </select>
      ${forms.length ? `<select class="form-input" data-inbox-form onchange="_todoGcalInboxFormTouched(this)">
        <option value="">بدون فرم</option>
        ${forms.map(f => `<option value="${escapeHtml(String(f.id))}" ${String(f.id) === formId ? 'selected' : ''}>${escapeHtml(f.name)}</option>`).join('')}
      </select>` : ''}
    </div>`;
  }).join('');
  openModal('📥 کارهای تازه از Google Calendar', `<div id="tp-gcal-inbox-form">
    <div style="font-size:12px;color:var(--text3);margin-bottom:8px">دسته و فرم هر کار را انتخاب کن. کارهای «مشتریان» اگر شماره یا اسم کامل یک مشتری را داشته باشند، به پرونده‌اش وصل می‌شوند. برای اینکه رویدادهای یک تقویم همیشه خودکار دسته بگیرند، در تنظیمات ← Google Calendar برایش قانون بگذار.</div>
    <div style="max-height:55vh;overflow:auto">${rows}</div>
  </div>`, [
    { label:'همه «کاری» بمانند', cls:'btn-ghost', action:'_todoGcalInboxSave(true)' },
    { label:'ثبت دسته‌بندی', cls:'btn-primary', action:'_todoGcalInboxSave(false)' },
  ]);
}
function _todoGcalInboxFormTouched(sel) { sel.dataset.touched = '1'; }
function _todoGcalInboxCatChanged(sel) {
  const row = sel.closest('[data-inbox-id]');
  const formSel = row && row.querySelector('[data-inbox-form]');
  if (!formSel || formSel.dataset.touched) return;
  formSel.value = _todoGcalInboxDefaultForm(sel.value);
}
function _todoGcalInboxSave(keepAll) {
  const now = new Date().toISOString();
  const changed = [];
  let linked = 0;
  document.querySelectorAll('#tp-gcal-inbox-form [data-inbox-id]').forEach(row => {
    const t = (_db.todos || []).find(x => String(x.id) === row.dataset.inboxId);
    if (!t || !_todoCanEdit(t)) return;
    if (!keepAll) {
      const cat = row.querySelector('[data-inbox-cat]')?.value || 'general';
      const formId = row.querySelector('[data-inbox-form]')?.value || '';
      if (_TP_TODO_CATS.some(c => c.key === cat && c.key !== 'all')) t.category = cat;
      const form = formId ? _todoFormById(formId) : null;
      if (form && !t.form) {
        const snap = _todoFormSnapshot(form);
        const values = { ...(t.form_values || {}) };
        const phoneF = (snap.fields || []).find(f => f.type === 'phone');
        const p = _todoBulkPhoneIn(`${t.title || ''} ${t.note || ''}`);
        if (phoneF && p && !values[phoneF.id]) values[phoneF.id] = p;
        t.form = snap;
        t.form_values = values;
        if (!Array.isArray(t.form_extra)) t.form_extra = [];
      }
      if (t.category === 'clients' && t.student_id == null) {
        const s = _todoBulkAutoCustomer(t);
        if (s) { t.student_id = Number(s.id); linked++; }
      }
    }
    delete t.gcal_inbox;
    delete t.gcal_guess;
    t.updated_at = now;
    changed.push(t);
  });
  if (!changed.length) { closeModal(); return; }
  _save(true, { scheduleServerSync: false });
  changed.forEach(t => { void _syncTodoDelta(t, 'edit'); });
  closeModal();
  _tpTodoRerender();
  showToast(keepAll ? `${fa(changed.length)} کار در دسته‌ی «کاری» ماند` : `${fa(changed.length)} کار دسته‌بندی شد` + (linked ? ` · ${fa(linked)} کار به مشتری وصل شد` : ''), 'success');
}

function _tpTodoHeaderHtml(selDay) {
  const days = _tpTodoWeekDays();
  const all = days.slice();
  if (!days.some(d => _jalaliKey(d) === _jalaliKey(selDay))) all.push(selDay);
  const today = _todayJalaliStr();
  if (!all.some(d => _jalaliKey(d) === _jalaliKey(today))) all.push(today);
  const index = _tpTodoDayIndex(all);
  const open = _tpTodoCalMode === 'month' || _tpTodoCalMode === 'year';
  const top = open ? _tpTodoCalPanelHtml() : _tpTodoWeekStripHtml(index, days);
  // ۱۴۰۵/۰۹/۱۷: موقع اسکرول فقط چیپ‌های دسته ثابت می‌مانند؛ نوار هفته همراه صفحه بالا می‌رود
  const info = window._tpTodayHeadInfo;
  let head = '';
  // ۱۴۰۵/۰۹/۲۵: برای امروز عنوانی لازم نیست (تقویم روز را نشان می‌دهد)؛ برای روز دیگر «پنج‌شنبه ۲۷ آذر» + «امروز ↩»
  if (info && info.date && _jalaliKey(info.date) !== _jalaliKey(today)) {
    const mo = DateService.monthOf(info.date);
    const lbl = `${jalaliWeekdayName(info.date)} ${fa(_tpTodoCalDayNum(info.date))}${mo ? ' ' + DateService.monthName(mo.m) : ''}`;
    head = `<h3 class="tp-db-title">${escapeHtml(lbl)}<button type="button" class="tp-db-back" onclick="_tpTodoCalPickDay('${today}')" title="برگشت به امروز" aria-label="برگشت به امروز"><span>امروز</span> ↩</button></h3>`;
  }
  return `${_todoGcalInboxStripHtml()}<div class="tp-todo-top${open ? ' is-cal-open' : ''}">${top}</div><div class="tp-todo-sticky${open ? ' is-cal-open' : ''}${info ? ' has-daybar' : ''}">${info ? (() => { const all = _tpTodoCatChipsHtml(index, selDay); const cut = all.indexOf('<div class="tp-sub-tabs"'); return `<div class="tp-day-bar">${head}${cut > 0 ? all.slice(0, cut) : all}</div>${cut > 0 ? all.slice(cut) : ''}`; })() : _tpTodoCatChipsHtml(index, selDay)}</div>`;
}

// ═══════════════════════════════════════════════════════════════════════════
// تقویم ادغام‌شده در فهرست کارها (۱۴۰۵/۰۹/۱۲): نوار هفته با کلیک روی عنوان ماه
// به تقویم ماه و سال باز می‌شود؛ نقطه‌ها هم‌رنگ دسته‌بندی کارها هستند.
// ═══════════════════════════════════════════════════════════════════════════
var _tpTodoCalMode = 'month'; // month | year (۱۴۰۵/۰۹/۲۴: هفته حذف شد)
var _tpTodoCalYM = null;     // {y, m} در تقویم حساب (شمسی یا میلادی)
var _tpTodoCalRepeats = _tpTodoLsGet('tp_todo_cal_repeats') === '1';
// ۱۴۰۵/۰۹/۲۱: نمای ماهانه‌ی «جزئیات» (عنوان و ساعت کارها داخل خانه‌ی روز، مثل گوگل کلندر)
var _tpTodoCalDetail = false;
var _tpTodoCalTouchX = null;
var _tpTodoCalAnimate = false; // انیمیشن فقط لحظه‌ی باز شدن، نه در هر رندر دوباره
var _tpTodoCalSlideIn = 0;     // ۱۴۰۵/۰۹/۱۷: ورق زدن نرم ماه/سال (جهت دیداری خروج: ۱ راست، ‎-1 چپ)
var _tpTodoCalBusy = false;
var _tpTodoCalDrag = null;
var _TP_TODO_MONTH_WD = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

// روزهای یک ماهِ تقویم حساب، به فرمت ذخیره (رشته‌ی شمسی)
function _tpTodoCalMonthDays(ym) {
  const [a, b] = DateService.monthRange(ym);
  const out = [];
  let cur = _jalaliParse(a);
  const endK = _jalaliKey(b);
  for (let i = 0; i < 32; i++) {
    const d = _formatJalali(...cur);
    if (_jalaliKey(d) > endK) break;
    out.push(d);
    cur = _addDays(cur[0], cur[1], cur[2], 1);
  }
  return out;
}
// شماره‌ی روز در تقویم حساب
function _tpTodoCalDayNum(day) {
  const p = _jalaliParse(day);
  if (!DateService.isGregorian()) return p[2];
  return jalaliToGregorian(p[0], p[1], p[2])[2];
}
function _tpTodoCalCurYM() {
  if (!_tpTodoCalYM) {
    // ماهِ هفته‌ای که الان روی نوار دیده می‌شود (وسط هفته)
    _tpTodoCalYM = DateService.monthOf(_tpTodoSelectedDay()) || DateService.currentMonth();
  }
  return _tpTodoCalYM;
}
function _tpTodoCalSetMode(mode) {
  _tpTodoCalAnimate = _tpTodoCalMode === 'week' && mode !== 'week';
  // ۱۴۰۵/۰۹/۲۴: نمای «هفته» حذف شد؛ هر درخواست هفته به ماه می‌رود.
  _tpTodoCalMode = mode === 'year' ? 'year' : 'month';
  if (_tpTodoCalMode === 'week') _tpTodoCalYM = null;
  else _tpTodoCalCurYM();
  _tpTodoRerender();
}
// کلیک روی عنوان: هفته → ماه → سال
function _tpTodoCalCycle() {
  _tpTodoCalSetMode(_tpTodoCalMode === 'week' ? 'month' : (_tpTodoCalMode === 'month' ? 'year' : 'month'));
}
function _tpTodoCalShift(dir) {
  const ym = _tpTodoCalCurYM();
  _tpTodoCalYM = _tpTodoCalMode === 'year' ? { y: ym.y + (+dir || 0), m: ym.m } : DateService.shiftMonth(ym, +dir || 0);
  _tpTodoRerender();
}
function _tpTodoCalToday() {
  _tpTodoCalYM = DateService.currentMonth();
  _tpTodoGoToday();
}
function _tpTodoCalPickDay(day) {
  _tpTodoCalMode = 'month';
  _tpTodoCalYM = DateService.monthOf(day) || DateService.currentMonth();
  _tpTodoSelectDay(day);
}
function _tpTodoCalPickMonth(y, m) {
  _tpTodoCalYM = { y: +y, m: +m };
  _tpTodoCalSetMode('month');
}
function _tpTodoCalToggleDetail() {
  _tpTodoCalDetail = !_tpTodoCalDetail;
  _tpTodoRerender();
}
function _tpTodoCalToggleRepeats() {
  _tpTodoCalRepeats = !_tpTodoCalRepeats;
  _tpTodoLsSet('tp_todo_cal_repeats', _tpTodoCalRepeats ? '1' : '0');
  _tpTodoRerender();
}
function _tpTodoCalAddOccasion() {
  const d = _tpTodoSelectedDay();
  if (typeof openAddTodoCalendarEvent === 'function') openAddTodoCalendarEvent(d, 'custom');
}
function _tpTodoCalRtl() {
  try { return (document.documentElement.getAttribute('dir') || 'rtl') !== 'ltr'; } catch (e) { return true; }
}
function _tpTodoCalReducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
}
// dir: ‎-1 ماه/سال قبل، 1 بعد. ماه فعلی به سمت «گذشته» یا «آینده» می‌لغزد و ماه تازه از سمت مقابل می‌آید.
// در راست‌به‌چپ زمان به سمت چپ جلو می‌رود: «بعد» = خروج به راست.
function _tpTodoCalGo(dir) {
  dir = +dir || 0;
  if (!dir || _tpTodoCalBusy) return;
  const body = document.getElementById('tp-cal-body');
  if (!body || _tpTodoCalReducedMotion()) { _tpTodoCalShift(dir); return; }
  _tpTodoCalBusy = true;
  const exit = dir * (_tpTodoCalRtl() ? 1 : -1);
  body.classList.remove('is-sliding');
  body.style.transition = 'transform .19s cubic-bezier(.4,0,.6,1), opacity .19s ease';
  body.style.transform = `translateX(${exit * 36}%)`;
  body.style.opacity = '0';
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    _tpTodoCalBusy = false;
    _tpTodoCalSlideIn = exit;
    _tpTodoCalShift(dir);
  };
  body.addEventListener('transitionend', finish, { once: true });
  setTimeout(finish, 240);
}
function _tpTodoCalTouchStart(ev) {
  const t = ev && ev.touches && ev.touches[0];
  if (!t || _tpTodoCalBusy || (ev.touches && ev.touches.length > 1)) { _tpTodoCalDrag = null; return; }
  _tpTodoCalDrag = { x: t.clientX, y: t.clientY, at: Date.now(), dx: 0, lock: null };
}
// ماه زیر انگشت حرکت می‌کند (مثل ورق زدن)
function _tpTodoCalTouchMove(ev) {
  const d = _tpTodoCalDrag;
  const t = ev && ev.touches && ev.touches[0];
  if (!d || !t) return;
  const dx = t.clientX - d.x;
  const dy = t.clientY - d.y;
  if (d.lock == null) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    d.lock = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
  }
  if (d.lock !== 'x') return;
  d.dx = dx;
  const body = document.getElementById('tp-cal-body');
  if (!body) return;
  body.classList.remove('is-sliding');
  body.style.transition = 'none';
  body.style.transform = `translateX(${dx}px)`;
  body.style.opacity = String(Math.max(0.35, 1 - Math.abs(dx) / 420));
}
function _tpTodoCalTouchEnd(ev) {
  const d = _tpTodoCalDrag;
  _tpTodoCalDrag = null;
  if (!d || d.lock !== 'x') return;
  const body = document.getElementById('tp-cal-body');
  const speed = Math.abs(d.dx) / Math.max(1, Date.now() - d.at);
  if (ev?.cancelable) ev.preventDefault();
  if (ev?.type !== 'touchcancel' && (Math.abs(d.dx) > 60 || (speed > 0.45 && Math.abs(d.dx) > 24))) {
    const exit = d.dx > 0 ? 1 : -1;
    _tpTodoCalGo(exit * (_tpTodoCalRtl() ? 1 : -1));
  } else if (body) {
    body.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1), opacity .22s ease';
    body.style.transform = '';
    body.style.opacity = '';
  }
}
function _tpTodoCalEsc(ev) {
  if (ev && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && _tpTodoCalMode !== 'week' && !(ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName))) {
    ev.preventDefault();
    const visual = ev.key === 'ArrowRight' ? 1 : -1;
    _tpTodoCalGo(visual * (_tpTodoCalRtl() ? -1 : 1));
    return;
  }
  if (ev && ev.key === 'Escape' && _tpTodoCalMode === 'year') _tpTodoCalSetMode('month');
}

// شمارش کارها در بازه‌ی [fromKey, toKey] به تفکیک دسته (با رعایت فیلتر دسته‌بندی)
function _tpTodoCalIndex(fromKey, toKey) {
  const todayKey = _jalaliKey(_todayJalaliStr());
  const idx = {};
  const bump = (k, cat, done, item) => {
    if (k < fromKey || k > toKey) return;
    const b = idx[k] || (idx[k] = { total: 0, open: 0, done: 0, cats: {}, openCats: {}, items: [] });
    b.total++;
    if (done) b.done++; else { b.open++; b.openCats[cat] = (b.openCats[cat] || 0) + 1; if (item) b.items.push({ ...item, cat }); }
    b.cats[cat] = (b.cats[cat] || 0) + 1;
  };
  (_db.todos || []).forEach(t => {
    if (!t || !_todoCanView(t) || !_todoIsMineScope(t) || !_tpTodoCatMatch(t)) return;
    if (t.archived && !t.done) return;
    const isRepeat = !!(t.repeat && t.repeat !== 'none');
    // ۱۴۰۵/۰۹/۲۱: تیک «نمایش کارهای تکراری» فقط تکرارهای آینده را پنهان می‌کند؛ نوبت فعلی کار تکراری
    // (همان که در فهرست امروز/آن روز هست) همیشه شمرده و نشان داده می‌شود.
    const cat = _tpTodoCatOf(t);
    const sched = _todoScheduledDate(t);
    const sk = sched ? _jalaliKey(sched) : todayKey;
    const item = { title: String(t.title || ''), time: t.time || '', id: t.id };
    bump(sk, cat, !!t.done, item);
    if (isRepeat && _tpTodoCalRepeats && !t.done && !t.archived && toKey > todayKey) {
      let cursor = { ...t };
      for (let n = 0; n < 400; n++) {
        const nd = _calcNextRepeatDate(cursor);
        if (!nd) break;
        const nk = _jalaliKey(nd);
        if (!nk || nk > toKey) break;
        if (nk > todayKey && nk !== sk) bump(nk, cat, false, item);
        if (nd === cursor.date_jalali) break;
        cursor = { ...cursor, date_jalali: nd };
      }
    }
  });
  if (_tpTodoCat === 'all' && typeof _tpSharedAccepted === 'function') {
    _tpSharedAccepted().forEach(x => bump(_jalaliKey(x.date_jalali), 'shared', !!x.done, { title: String(x.title || ''), time: x.time || '' }));
  }
  return idx;
}

function _tpTodoCalIsHoliday(day) {
  const [jy, jm, jd] = _jalaliParse(day);
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
  if (new Date(gy, gm - 1, gd).getDay() === 5) return true; // جمعه
  try { return typeof _todoOfficialHolidaysForDate === 'function' && _todoOfficialHolidaysForDate(day).length > 0; } catch (e) { return false; }
}
function _tpTodoCalOccasions(day) {
  const out = [];
  try { if (typeof _todoBuiltInOccasions === 'function') _todoBuiltInOccasions(day, true).forEach(e => out.push(e)); } catch (e) {}
  try { if (typeof _todoCustomEvents === 'function') _todoCustomEvents(day, true).forEach(e => out.push(e)); } catch (e) {}
  return out;
}
function _tpTodoCalReminderCount(day) {
  let n = 0;
  try { if (typeof _todoCalendarPaymentReminders === 'function') n += _todoCalendarPaymentReminders(day, true).length; } catch (e) {}
  try { if (typeof _todoCalendarKeyEvents === 'function') n += _todoCalendarKeyEvents(day, true).length; } catch (e) {}
  return n;
}
function _tpTodoCalWeekdayIdx(day) {
  const [jy, jm, jd] = _jalaliParse(day);
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
  return (new Date(gy, gm - 1, gd).getDay() + 1) % 7; // ۰ = شنبه
}
// ۱۴۰۵/۰۹/۲۱: نقطه‌ها دقیق‌اند — هر نقطه یک کار باز (انجام‌شده‌ها شمرده نمی‌شوند)، به رنگ دسته‌اش.
// تا ۴ کار از یک دسته = همان تعداد نقطه؛ بیشتر از ۴ (یا وقتی جا نمی‌شود) = یک نقطه با عدد دقیق، مثل «● ۹».
var _TP_CAL_DOT_ORDER = ['clients', 'general', 'personal', 'routine', 'shared'];
function _tpTodoCalDotGroups(b) {
  const oc = (b && b.openCats) || {};
  // ۱۴۰۵/۰۹/۲۴: روتین‌ها هر روز تکرار می‌شوند و نقطه‌شان چیزی نمی‌گوید؛ در «همه» نشان داده نمی‌شوند (با فیلتر «روتین» دیده می‌شوند).
  // ۱۴۰۵/۰۹/۲۵: در «همه» و «کاری» فقط کاری و مشتریان نقطه می‌گیرند (شخصی و روتین نه)؛ با فیلتر شخصی/روتین همان دسته.
  const only = ['all', 'work', 'general', 'clients'].includes(_tpTodoCat) ? ['clients', 'general'] : null;
  const groups = _TP_CAL_DOT_ORDER.filter(c => oc[c] > 0 && (!only || only.includes(c))).map(c => ({
    c, n: oc[c], num: c === 'general' || c === 'clients' || oc[c] > 4,
  }));
  // جای خانه محدود است (موبایل ~۵۰px): حداکثر ~۶ واحد (نقطه = ۱، نقطه+عدد = ۲)؛ اگر بیشتر شد، پرتعدادترها عددی
  // می‌شوند (فقط وقتی جا باز می‌کند، یعنی بیش از ۲ کار). اگر باز هم جا نشد، ردیف دوم (flex-wrap).
  const width = () => groups.reduce((s2, g) => s2 + (g.num ? 2 : g.n), 0);
  const byN = groups.slice().sort((a, b2) => b2.n - a.n);
  for (const g of byN) { if (width() <= 6) break; if (!g.num && g.n > 2) g.num = true; }
  return groups;
}
function _tpTodoCalDots(b) {
  const groups = _tpTodoCalDotGroups(b);
  if (!groups.length) return '<span class="tp-cal-dots"></span>';
  return `<span class="tp-cal-dots">${groups.map(g => `<span class="tp-cal-dg" style="--c:${_tpTodoCatColor(g.c)}">${g.num
    ? `<i></i><b>${fa(g.n)}</b>`
    : '<i></i>'.repeat(g.n)}</span>`).join('')}</span>`;
}
// خانه‌ی روز در حالت «جزئیات»: مناسبت (اگر هست) + کارهای باز به ترتیب ساعت؛ دسکتاپ ۴ ردیف، موبایل ۳ ردیف
function _tpTodoCalChips(b) {
  const items = ((b && b.items) || []).slice().sort((x, y) => {
    if (!!x.time !== !!y.time) return x.time ? -1 : 1;
    return String(x.time).localeCompare(String(y.time));
  });
  const rows = [];
  items.forEach(it => rows.push(`<span class="tp-cal-chip" style="--c:${_tpTodoCatColor(it.cat)}" title="${escapeHtml((it.time ? it.time + ' ' : '') + it.title)}">${it.time ? `<em dir="ltr">${escapeHtml(it.time)}</em>` : ''}${escapeHtml(it.title)}</span>`));
  const DESK = 4, MOB = 3;
  const shown = rows.slice(0, DESK).map((r, i) => i >= MOB ? r.replace('class="tp-cal-chip', 'class="tp-cal-chip is-desk') : r).join('');
  const moreD = rows.length - DESK, moreM = rows.length - MOB;
  return `<span class="tp-cal-chips">${shown}${moreD > 0 ? `<span class="tp-cal-chipmore is-desk">+${fa(moreD)} بیشتر</span>` : ''}${moreM > 0 ? `<span class="tp-cal-chipmore is-mob">+${fa(moreM)} بیشتر</span>` : ''}</span>`;
}
function _tpTodoCalDotsTip(b) {
  const oc = (b && b.openCats) || {};
  const label = c => c === 'shared' ? 'مشترک' : ((_TP_TODO_CATS.find(x => x.key === c) || {}).label || c);
  return _TP_CAL_DOT_ORDER.filter(c => oc[c] > 0).map(c => fa(oc[c]) + ' ' + label(c)).join(' · ');
}

function _tpTodoCalMonthHtml(ym) {
  const days = _tpTodoCalMonthDays(ym);
  const first = days[0];
  const last = days[days.length - 1];
  const todayK = _jalaliKey(_todayJalaliStr());
  const selK = _jalaliKey(_tpTodoSelectedDay());
  const idx = _tpTodoCalIndex(_jalaliKey(first), _jalaliKey(last));
  const off = _tpTodoCalWeekdayIdx(first);
  // ۱۴۰۵/۰۹/۲۴: در ماه جاری، ردیف هفته‌هایی که تمام شده‌اند (و روز انتخاب‌شده در آن‌ها نیست) کوتاه و کم‌رنگ می‌شوند.
  const _hasToday = _jalaliKey(first) <= todayK && todayK <= _jalaliKey(last);
  const _rowPast = [];
  if (_hasToday) days.forEach((day, i) => { const r = Math.floor((off + i) / 7); const k2 = _jalaliKey(day); _rowPast[r] = (_rowPast[r] !== false) && k2 < todayK && k2 !== selK; });
  const _pastCls = i => (_hasToday && !_tpTodoCalDetail && _rowPast[Math.floor(i / 7)]) ? ' is-pastweek' : '';
  const _hidePastRows = _hasToday && !_tpTodoCalDetail && !_tpTodoCalShowPastWeeks && _rowPast.some(Boolean);
  let pastDayMin = null, pastDayMax = null;
  if (_hidePastRows) {
    days.forEach((day, i) => {
      if (_rowPast[Math.floor((off + i) / 7)]) {
        const dn = _tpTodoCalDayNum(day);
        if (pastDayMin === null) pastDayMin = dn;
        pastDayMax = dn;
      }
    });
  }
  let cells = '';
  for (let i = 0; i < off; i++) {
    cells += `<span class="tp-cal-cell is-blank${_pastCls(i)}"></span>`;
  }
  let _ci = off;
  for (const day of days) {
    const _idxCell = _ci++;
    const _pw = _pastCls(_idxCell);
    const d = _tpTodoCalDayNum(day);
    const k = _jalaliKey(day);
    const showDetails = k >= todayK || k === selK;
    const b = showDetails ? idx[k] : undefined;
    const occ = showDetails ? _tpTodoCalOccasions(day) : [];
    const rem = showDetails ? _tpTodoCalReminderCount(day) : 0;
    const cls = ['tp-cal-cell'];
    if (_pw) cls.push('is-pastweek');
    if (k === todayK) cls.push('is-today');
    if (k === selK) cls.push('is-sel');
    if (k < todayK) cls.push('is-past');
    if (_tpTodoCalIsHoliday(day)) cls.push('is-holiday');
    const tip = [jalaliWeekdayName(day) + ' ' + DateService.disp(day)];
    if (b && b.open) tip.push(fa(b.open) + ' کار باز: ' + _tpTodoCalDotsTip(b));
    if (b && b.done) tip.push(fa(b.done) + ' انجام شد');
    occ.forEach(e => tip.push((_todoEventTypeMeta(e.type).icon || '') + ' ' + (e.title || '')));
    if (rem) tip.push('🔔 ' + fa(rem) + ' یادآور');
    // ۱۴۰۵/۰۹/۲۵: مناسبت و یادآور (سررسید، تولد…) نقطه نمی‌گیرند؛ در «جزئیات بیشتر» و بالای فهرست روز نوشته می‌شوند (و در title خانه)
    const marks = '';
    cells += `<button type="button" class="${cls.join(' ')}" onclick="_tpTodoCalPickDay('${day}')" aria-pressed="${k === selK}"${k === todayK ? ' aria-current="date"' : ''} title="${escapeHtml(tip.join('\n'))}" aria-label="${escapeHtml(tip.join('، '))}">
      <span class="tp-cal-numrow"><span class="tp-cal-num">${fa(d)}</span>${marks ? `<span class="tp-cal-marks">${marks}</span>` : ''}</span>
      ${_tpTodoCalDetail ? _tpTodoCalChips(b) : _tpTodoCalDots(b)}
    </button>`;
  }
  const pastBar = (_hasToday && !_tpTodoCalDetail && _rowPast.some(Boolean))
    ? `<button type="button" class="tp-cal-pastbar" onclick="_tpTodoCalTogglePastWeeks()">${_hidePastRows
      ? `روزهای گذشته ماه (${fa(pastDayMin)} تا ${fa(pastDayMax)}) · نمایش ▾`
      : 'جمع‌کردن روزهای گذشته ▴'}</button>`
    : '';
  const head = _TP_TODO_MONTH_WD.map((w, i) => `<span class="tp-cal-wd${i === 6 ? ' is-fri' : ''}">${w}</span>`).join('');
  return `<div class="tp-cal-month${_tpTodoCalDetail ? ' is-detail' : ''}${_hidePastRows ? ' is-past-hidden' : ''}">
    <div class="tp-cal-grid tp-cal-wds">${head}</div>
    ${pastBar}
    <div class="tp-cal-grid">${cells}</div>
  </div>`;
}

// ۱۴۰۵/۰۹/۲۵: نمای سالانه هم‌خوان با نقطه‌های ماه — فقط کارهای باز، و در «همه/کاری» فقط مشتریان و کاری.
// خلاصه: پررنگی خانه = تعداد این کارها، رنگ = دسته‌ی غالب؛ کنار اسم ماه جمع ماه.
// جزئیات (همان دکمه‌ی «نمای جزئیات» منوی ⋯): زیر هر ماه تعداد به تفکیک دسته + مناسبت‌های ماه.
function _tpTodoCalCountKeys() {
  if (['all', 'work', 'general', 'clients'].includes(_tpTodoCat)) return ['clients', 'general'];
  return [_tpTodoCat];
}
function _tpTodoCalYearHtml(y) {
  const monthsDays = Array.from({ length: 12 }, (_, i) => _tpTodoCalMonthDays({ y, m: i + 1 }));
  const idx = _tpTodoCalIndex(_jalaliKey(monthsDays[0][0]), _jalaliKey(monthsDays[11][monthsDays[11].length - 1]));
  const todayK = _jalaliKey(_todayJalaliStr());
  const curM = DateService.currentMonth();
  const keys = _tpTodoCalCountKeys();
  const label = c => c === 'shared' ? 'مشترک' : ((_TP_TODO_CATS.find(x => x.key === c) || {}).label || c);
  const heat = n => !n ? '' : (n <= 2 ? ' h1' : (n <= 5 ? ' h2' : (n <= 8 ? ' h3' : ' h4')));
  let months = '';
  for (let m = 1; m <= 12; m++) {
    const mDays = monthsDays[m - 1];
    const off = _tpTodoCalWeekdayIdx(mDays[0]);
    let total = 0;
    const byCat = {};
    const occs = [];
    let cells = '';
    for (let i = 0; i < off; i++) cells += '<i class="is-blank"></i>';
    for (let d = 1; d <= mDays.length; d++) {
      const day = mDays[d - 1];
      const k = _jalaliKey(day);
      const oc = (idx[k] || {}).openCats || {};
      const n = keys.reduce((s2, c) => s2 + (oc[c] || 0), 0);
      total += n;
      keys.forEach(c => { if (oc[c]) byCat[c] = (byCat[c] || 0) + oc[c]; });
      const fri = (off + d - 1) % 7 === 6;
      let tip = DateService.disp(day);
      let style = '';
      if (n) {
        const top = keys.filter(c => oc[c]).sort((a2, b2) => oc[b2] - oc[a2])[0];
        if (top) style = ` style="--c:${_tpTodoCatColor(top)}"`;
        tip += ' · ' + keys.filter(c => oc[c]).map(c => `${label(c)} ${fa(oc[c])}`).join('، ');
      }
      if (_tpTodoCalDetail) _tpTodoCalOccasions(day).forEach(e => { if (e && e.title) occs.push({ title: e.title, d }); });
      cells += `<i class="tp-yr-d${heat(n)}${k === todayK ? ' is-today' : ''}${fri ? ' is-fri' : ''}"${style} title="${escapeHtml(tip)}" onclick="event.stopPropagation();_tpTodoCalPickDay('${day}')"></i>`;
    }
    const isCur = y === curM.y && m === curM.m;
    let sum = '';
    if (_tpTodoCalDetail) {
      const cats = keys.filter(c => byCat[c]).map(c => `<span class="tp-yr-cnt" style="--c:${_tpTodoCatColor(c)}"><i></i>${escapeHtml(label(c))} <b>${fa(byCat[c])}</b></span>`).join('');
      const seen = new Set();
      const uniq = occs.filter(o => !seen.has(o.title) && seen.add(o.title));
      const occHtml = uniq.length
        ? `<div class="tp-yr-occ" title="${escapeHtml(uniq.map(o => fa(o.d) + ' ' + o.title).join('\n'))}">${uniq.slice(0, 2).map(o => `<span>${fa(o.d)} ${escapeHtml(o.title)}</span>`).join('')}${uniq.length > 2 ? `<em>+${fa(uniq.length - 2)} بیشتر</em>` : ''}</div>`
        : '';
      sum = `<div class="tp-yr-sum">${cats || '<span class="tp-yr-none">کاری ثبت نشده</span>'}</div>${occHtml}`;
    }
    months += `<div class="tp-yr-m${isCur ? ' is-cur' : ''}" role="button" tabindex="0" onclick="_tpTodoCalPickMonth(${y},${m})" onkeydown="if(event.key==='Enter'){_tpTodoCalPickMonth(${y},${m})}">
      <div class="tp-yr-mh"><b>${DateService.monthName(m)}</b>${total ? `<span>${fa(total)} کار</span>` : ''}</div>
      <div class="tp-yr-g">${cells}</div>
      ${sum}
    </div>`;
  }
  return `<div class="tp-cal-year${_tpTodoCalDetail ? ' is-detail' : ''}">${months}</div>`;
}

function _tpTodoCalOptionsClick(event, menu) {
  if (event.target.closest('button.tp-cal-option')) menu.open = false;
}

function _tpTodoCalOptionsHtml(mode) {
  return `<details class="tp-cal-options" onclick="_tpTodoCalOptionsClick(event,this)">
    <summary aria-label="گزینه‌های فهرست کارها" title="گزینه‌های فهرست کارها">⋯</summary>
    <div class="tp-cal-options-panel">
      <button type="button" class="tp-cal-option" onclick="_openTodoBulkForm(this)">ویرایش گروهی</button>
      <button type="button" class="tp-cal-option" onclick="openTodoArchive()">بایگانی کارها</button>
      <button type="button" class="tp-cal-option" onclick="_tpTodoCalAddOccasion()">افزودن مناسبت</button>
      <div class="tp-cal-option-divider"></div>
      <button type="button" class="tp-cal-option" onclick="_tpToggleTodaySort()" title="ترتیب لیست امروز">${_tpTodaySortMode() === 'time' ? 'مرتب‌سازی امروز بر اساس اولویت' : 'مرتب‌سازی امروز بر اساس ساعت'}</button>
      ${mode === 'week' ? '' : `<div class="tp-cal-option-divider"></div>
        ${mode === 'month' || mode === 'year' ? `<button type="button" class="tp-cal-option" onclick="_tpTodoCalToggleDetail()">${_tpTodoCalDetail ? 'نمای خلاصه' : 'نمای جزئیات'}</button>` : ''}
        <label class="tp-cal-option tp-cal-rep">نمایش کارهای تکراری<input type="checkbox" ${_tpTodoCalRepeats ? 'checked' : ''} onchange="_tpTodoCalToggleRepeats()"></label>`}
    </div>
  </details>`;
}

let _tpTodoCalShowPastWeeks = false;
function _tpTodoCalTogglePastWeeks() {
  _tpTodoCalShowPastWeeks = !_tpTodoCalShowPastWeeks;
  renderTodoList();
}
function _tpTodoCalIsCollapsed() {
  return _tpTodoLsGet('tp_todo_cal_collapsed') === '1';
}
function _tpTodoCalToggleCollapsed() {
  _tpTodoLsSet('tp_todo_cal_collapsed', _tpTodoCalIsCollapsed() ? '0' : '1');
  renderTodoList();
}
function _tpTodoOverlapIds(items) {
  const parseHm = v => {
    const clean = String(v || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
    const m = /^(\d{1,2}):(\d{2})/.exec(clean.trim());
    return m ? (+m[1]) * 60 + (+m[2]) : -1;
  };
  const timed = (items || [])
    .filter(t => t && !t.done && !t._isRepeatPreview && t.time)
    .map(t => {
      const start = parseHm(t.time);
      const dur = Math.max(Number(_todoDurationMinutes(t) || 30), 15);
      return { id: t.id, start, end: start + dur };
    })
    .filter(x => x.start >= 0)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const bad = new Set();
  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) {
      if (timed[j].start < timed[i].end) {
        bad.add(timed[i].id);
        bad.add(timed[j].id);
      } else break;
    }
  }
  return bad;
}
function _tpTodoQuickDefer(event, id) {
  if (event) event.stopPropagation();
  _resolveTodoMenuAction(id, 'move_tomorrow');
}

function _tpTodoCalPanelHtml() {
  const ym = _tpTodoCalCurYM();
  const isYear = _tpTodoCalMode === 'year';
  const collapsed = _tpTodoCalIsCollapsed();
  const label = isYear ? `سال ${fa(ym.y)}` : DateService.monthLabel(ym);
  const today = DateService.currentMonth();
  const onToday = _tpTodoIsTodayView() && (isYear ? ym.y === today.y : DateService.sameMonth(ym, today));
  const seg = ['month', 'year'].map(m => {
    const lbl = m === 'week' ? 'هفته' : (m === 'month' ? 'ماه' : 'سال');
    return `<button type="button" class="${_tpTodoCalMode === m ? 'is-on' : ''}" onclick="_tpTodoCalSetMode('${m}')" aria-pressed="${_tpTodoCalMode === m}">${lbl}</button>`;
  }).join('');
  const extra = isYear
    ? `<span class="tp-cal-heatlg" style="--c:${_tpTodoCat === 'all' ? '#9aa3b8' : _tpTodoCatColor(_tpTodoCat)}">کم<i class="h1"></i><i class="h2"></i><i class="h3"></i><i class="h4"></i>زیاد</span>`
    : '';
  const enter = _tpTodoCalAnimate ? ' is-entering' : '';
  _tpTodoCalAnimate = false;
  const slide = _tpTodoCalSlideIn; // جهت خروج ماه قبلی؛ ماه تازه از سمت مقابل می‌آید
  _tpTodoCalSlideIn = 0;
  return `<div class="tp-cal${enter}${collapsed ? ' is-collapsed' : ''}" tabindex="-1" onkeydown="_tpTodoCalEsc(event)">
    <div class="tp-cal-head">
      <div class="tp-cal-nav">
        <button type="button" class="tp-cal-arrow" onclick="_tpTodoCalGo(-1)" aria-label="${isYear ? 'سال قبل' : 'ماه قبل'}" title="${isYear ? 'سال قبل' : 'ماه قبل'}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button type="button" class="tp-cal-title" onclick="_tpTodoCalCycle()" title="${isYear ? 'نمای ماه' : 'نمای سال'}">${label}</button>
        <button type="button" class="tp-cal-arrow" onclick="_tpTodoCalGo(1)" aria-label="${isYear ? 'سال بعد' : 'ماه بعد'}" title="${isYear ? 'سال بعد' : 'ماه بعد'}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        ${onToday ? '' : '<button type="button" class="tp-wk-today tp-cal-today-mini" onclick="_tpTodoCalToday()" title="برگشت به امروز">امروز</button>'}
      </div>
      <div class="tp-cal-tools">
        <button type="button" class="tp-cal-fold-btn" onclick="_tpTodoCalToggleCollapsed()" title="${collapsed ? 'باز کردن تقویم' : 'جمع کردن تقویم'}" aria-expanded="${!collapsed}">${collapsed ? 'نمایش تقویم ▾' : 'بستن ▴'}</button>
        <div class="tp-cal-seg" role="group" aria-label="نمای تقویم">${seg}</div>
        ${_tpTodoCalOptionsHtml(_tpTodoCalMode)}
      </div>
    </div>
    ${collapsed ? '' : `<div class="tp-cal-viewport" ontouchstart="_tpTodoCalTouchStart(event)" ontouchmove="_tpTodoCalTouchMove(event)" ontouchend="_tpTodoCalTouchEnd(event)" ontouchcancel="_tpTodoCalTouchEnd(event)">
      <div class="tp-cal-body${slide ? ' is-sliding' : ''}" id="tp-cal-body"${slide ? ` style="--tp-cal-from:${slide * -36}%"` : ''}>
        ${isYear ? _tpTodoCalYearHtml(ym.y) : _tpTodoCalMonthHtml(ym)}
      </div>
    </div>`}
    ${!collapsed && isYear ? `<div class="tp-cal-foot"><div class="tp-cal-legend">${extra}</div></div>` : ''}
  </div>`;
}

// کارهای ساعت‌دار بالا (به ترتیب ساعت)، بعد «بدون ساعت»
function _tpTodoTimedSplitHtml(items, keyPrefix, renderFn) {
  const timed = items.filter(t => t.time).sort(_sortByTime);
  const untimed = items.filter(t => !t.time);
  let h = _todoRenderedListHtml(timed, keyPrefix + '-timed', renderFn);
  if (untimed.length) {
    if (timed.length) h += '<div class="tp-untimed-label">بدون ساعت</div>';
    h += _todoRenderedListHtml(untimed, keyPrefix + '-untimed', renderFn);
  }
  return h;
}

// ۱۴۰۵/۰۹/۱۷: یک نوار جمع‌وجور برای عقب‌افتاده‌ها: «من» (باز/بسته می‌شود) + چیپ هر پرسنل (می‌رود به کارهای همان نفر)
function _tpTodoOverdueStaffGroups(todayKey, ownIds) {
  if (_isTeamGuest()) return [];
  const grouped = new Map();
  (_db.todos || [])
    .filter(t => _todoCanView(t) && !ownIds.has(t.id) && !t.archived && !t.done && _todoIsStaffAssignedTask(t) && _todoIsOverdue(t, todayKey))
    .forEach(t => {
      const sid = String(t.assignee_id || t.staff_id || '');
      const key = sid || String(t.assignee_email || 'unknown');
      const g = grouped.get(key) || { staffId: sid, label: _todoAssigneeLabel(t) || 'پرسنل', count: 0 };
      g.count++;
      grouped.set(key, g);
    });
  return [...grouped.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
function _tpOverdueOpenStaff(staffId) {
  _todoStaffReportId = '';
  _todoStaffFilter.staffId = String(staffId || 'all');
  _setTodoTab('staff');
}
function _tpTodoOverdueBarHtml(overdueTodos, renderFn, todayKey) {
  const mine = overdueTodos || [];
  const people = _tpTodoOverdueStaffGroups(todayKey || _jalaliToday(), new Set(mine.map(t => t.id)));
  if (!mine.length && !people.length) return '';
  const shown = people.slice(0, 4);
  const more = people.length - shown.length;
  const staffChips = shown.map(g => `<button type="button" class="tp-ovb-chip" onclick="event.preventDefault();event.stopPropagation();_tpOverdueOpenStaff('${escapeHtml(g.staffId)}')" title="کارهای عقب‌افتاده‌ی ${escapeHtml(g.label)}"><b>${fa(g.count)}</b>${escapeHtml(g.label)}</button>`).join('')
    + (more > 0 ? `<button type="button" class="tp-ovb-chip" onclick="event.preventDefault();event.stopPropagation();_tpOverdueOpenStaff('all')">+${fa(more)} نفر</button>` : '');
  const count = mine.length + people.reduce((sum, group) => sum + group.count, 0);
  const open = _tpTodoOverdueOpen;
  return `<details class="tp-ovb" ${open ? 'open' : ''} ontoggle="_tpTodoOverdueToggle(this.open)">
    <summary class="tp-ovb-head">
      <span class="tp-ovb-label">عقب‌افتاده‌ها · ${fa(count)}</span>
      <span class="tp-fold-chev" aria-hidden="true">▾</span>
    </summary>
    <div class="tp-ovb-body">
      <div class="tp-ovb-actions">
        ${staffChips}
        ${mine.length ? `<button type="button" class="tp-ovb-act" onclick="_openResolveAllOverdueTodos()">تعیین تکلیف</button>` : ''}
      </div>
      ${_todoRenderedListHtml(mine, 'overdue', renderFn)}
    </div>
  </details>`;
}

function _tpTodoOverdueStripHtml(overdueTodos, renderFn) {
  if (!overdueTodos.length) return '';
  const open = _tpTodoOverdueOpen;
  const oldest = _todoScheduledDate(overdueTodos[0]);
  return `<details class="tp-overdue-strip" ${open ? 'open' : ''} ontoggle="_tpTodoOverdueToggle(this.open)">
    <summary>
      <span class="tp-ov-title">🚨 ${fa(overdueTodos.length)} کار عقب‌افتاده</span>
      ${oldest ? `<span class="tp-ov-sub">قدیمی‌ترین: ${DateService.disp(oldest)} · ${_tpTodoDaysAgoLabel(oldest)}</span>` : ''}
      <button type="button" class="tp-ov-all" onclick="event.preventDefault();event.stopPropagation();_openResolveAllOverdueTodos()">تعیین تکلیف همه</button>
      <span class="tp-fold-chev" aria-hidden="true">▾</span>
    </summary>
    <div class="tp-ov-body">${_todoRenderedListHtml(overdueTodos, 'overdue', renderFn)}</div>
  </details>`;
}

function _tpTodoDayViewHtml(day, renderFn) {
  const todayK = _jalaliKey(_todayJalaliStr());
  const k = _jalaliKey(day);
  const items = _tpTodoItemsForDay(day);
  const real = items.filter(t => !t._isRepeatPreview);
  const sh = typeof _tpSharedDayStats === 'function' ? _tpSharedDayStats(day) : { total: 0, done: 0 };
  const doneN = real.filter(t => t.done).length + sh.done;
  const realN = real.length + sh.total;
  // ۱۴۰۵/۰۹/۲۴: عنوان روز و پیشرفت در ردیف ثابت بالا (`_tpTodoHeaderHtml`) است؛ چیدمان مثل امروز:
  // روتین‌ها در ردیف جمع‌شونده (در «همه»)، بقیه به ترتیب ساعت، انجام‌شده‌ها جمع‌شده.
  void doneN; void realN; void todayK;
  let h = '';
  const dayFollowups = [];
  if (k && typeof _db === 'object' && Array.isArray(_db?.sessions)) {
    const stuMap = new Map((_db.students || []).map(st => [String(st.id), `${st.name || ''} ${st.lname || ''}`.trim()]));
    for (const sess of _db.sessions) {
      if (!sess || !Array.isArray(sess.followups)) continue;
      for (const f of sess.followups) {
        if (!f || f.done || !f.due_date_jalali || _jalaliKey(f.due_date_jalali) !== k) continue;
        dayFollowups.push({ studentId: sess.student_id, studentName: stuMap.get(String(sess.student_id)) || 'مشتری', text: String(f.text || '').trim(), due: f.due_date_jalali });
      }
    }
  }
  if (!items.length && !dayFollowups.length) {
    h += `<div class="tp-day-empty">${_tpTodoCat === 'all' ? (sh.total ? 'کار دیگری برای این روز ثبت نشده.' : 'برای این روز کاری ثبت نشده.') : 'در این دسته برای این روز کاری نیست.'}</div>`;
  } else if (items.length) {
    const isRt = t => _tpTodoCat === 'all' && _tpTodoCatOf(t) === 'routine';
    const routines = items.filter(isRt);
    const main = items.filter(t => !isRt(t));
    if (routines.length) h += _tpTodoRoutineGroupHtml(routines, renderFn);
    h += _tpTodoTimedSplitHtml(main.filter(t => !t.done), 'day-' + k, renderFn);
    h += _tpTodoDoneFoldHtml(main.filter(t => t.done), 'day-' + k + '-done', renderFn);
  }
  if (dayFollowups.length) {
    h += `<div class="tp-day-followups" style="margin-top:10px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:var(--bg2)">
      <div style="font-size:12px;font-weight:700;color:var(--text2);margin-bottom:6px">📌 اقدام‌های پیگیری مشتریان (${fa(dayFollowups.length)})</div>
      ${dayFollowups.map(f => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;font-size:12.5px">
        <span><b>${escapeHtml(f.studentName)}</b> · ${escapeHtml(f.text)}</span>
        <button type="button" class="btn btn-ghost btn-sm" onclick="_convertSessionActionToTodo(${Number(f.studentId)}, ${escapeAttr(f.due)}, ${escapeAttr(f.text)})">✅ تبدیل به کار</button>
      </div>`).join('')}
    </div>`;
  }
  if (items.some(t => t._isRepeatPreview)) {
    h += '<div class="tp-day-note">کارهای کم‌رنگ نوبت‌های آینده‌ی کارهای تکراری‌اند و در روز خودشان تیک می‌خورند.</div>';
  }
  return h;
}

// چند روز از تاریخ شمسی گذشته (برای عقب‌افتاده‌ها)
function _tpTodoDaysAgo(dateStr) {
  try {
    const p = _jalaliParse(dateStr || '');
    const q = _jalaliParse(_todayJalaliStr());
    if (p.length !== 3 || p.some(isNaN)) return 0;
    const a = jalaliToGregorian(p[0], p[1], p[2]);
    const b = jalaliToGregorian(q[0], q[1], q[2]);
    return Math.max(0, Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000));
  } catch (e) { return 0; }
}
function _tpTodoDaysAgoLabel(dateStr) {
  const n = _tpTodoDaysAgo(dateStr);
  if (n <= 0) return 'گذشته';
  if (n === 1) return 'دیروز';
  return fa(n) + ' روز پیش';
}

// پیشرفت کنار عنوان روز (جای بلوک «پیشرفت امروز» بالای صفحه)
function _tpTodoProgressLabel(done, total, prefix) {
  const head = prefix ? prefix + ' · ' : '';
  if (!total) return prefix || '';
  if (done >= total) return head + '<b class="tp-prog-done">همه انجام شد ✓</b>';
  return head + `<b class="tp-prog-num">${fa(done)} از ${fa(total)}</b> انجام شد`;
}
// ── گروه «تمرکز امروز» (۱-۳-۵ داخل لیست امروز) ──
function _tpTodoDoneToggle(open) { _tpTodoLsSet('tp_todo_done_open', open ? '1' : '0'); }

// ۱۴۰۵/۰۹/۲۴: ترتیب لیست امروز — «اولویت» (شماره‌دارها اول) یا «ساعت» (همه به ترتیب زمان).
function _tpTodaySortMode() { return _tpTodoLsGet('tp_todo_today_sort') === 'rank' ? 'rank' : 'time'; }
function _tpToggleTodaySort() { _tpSetTodaySort(_tpTodaySortMode() === 'time' ? 'rank' : 'time'); }
function _tpSetTodaySort(mode) { _tpTodoLsSet('tp_todo_today_sort', mode === 'time' ? 'time' : 'rank'); renderTodoList(); }
// ردیف جمع‌شونده‌ی روتین‌های امروز: بسته که باشد، هر روتین یک تراشه با تیک سریع است؛ باز که باشد کارت‌های کامل.
function _tpSaveRoutineOpen(open) { _tpTodoLsSet('tp_todo_routine_open', open ? '1' : '0'); }
function _tpTodoRoutineGroupHtml(items, renderFn) {
  const open = _tpTodoLsGet('tp_todo_routine_open') === '1';
  const done = items.filter(t => t.done).length;
  const sorted = items.slice().sort((a, b) => (a.done - b.done) || _sortByTime(a, b));
  const chips = sorted.map(t => `<span class="tp-rt-chip${t.done ? ' is-done' : ''}${t._isRepeatPreview ? ' is-preview' : ''}" data-todo-id="${t.id}">
      ${t._isRepeatPreview ? '<span class="tp-rt-tick" aria-hidden="true"></span>' : `<button type="button" class="tp-rt-tick" data-todo-complete onclick="event.preventDefault();event.stopPropagation();_completeTodoFromList(${t.id})" aria-pressed="${t.done ? 'true' : 'false'}" aria-label="${t.done ? 'برداشتن تیک' : 'انجام شد'}: ${escapeHtml(t.title || '')}">${t.done ? '✓' : ''}</button>`}
      <span class="tp-rt-title">${escapeHtml(t.title || '')}</span>${t.time ? `<span class="tp-rt-time" dir="ltr">${escapeHtml(t.time)}</span>` : ''}
    </span>`).join('');
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  return `<details class="tp-routine-fold" ${open ? 'open' : ''} ontoggle="_tpSaveRoutineOpen(this.open)">
    <summary><span class="tp-rt-row"><span class="tp-rt-head">🔁 روتین‌ها <b>${fa(done)} از ${fa(items.length)}</b><span class="tp-rt-bar" aria-hidden="true"><i style="width:${pct}%"></i></span></span><span class="tp-fold-chev" aria-hidden="true">▾</span></span>
      <span class="tp-rt-chips">${chips}</span></summary>
    <div class="tp-rt-body">${_todoRenderedListHtml(sorted, 'today-routine', renderFn)}</div>
  </details>`;
}
function _tpTodoDoneFoldHtml(items, key, renderFn) {
  if (!items || !items.length) return '';
  const open = _tpTodoLsGet('tp_todo_done_open') === '1';
  return `<details class="tp-done-fold" ${open ? 'open' : ''} ontoggle="_tpTodoDoneToggle(this.open)">
    <summary><span class="tp-done-title">✓ انجام‌شده</span><b>${fa(items.length)}</b><span class="tp-fold-chev" aria-hidden="true">▾</span></summary>
    <div class="tp-done-body">${_todoRenderedListHtml(items, key, renderFn)}</div>
  </details>`;
}

function _tpTodoFocusGroupHtml(boardTodos, visibleToday, renderFn) {
  const byRank = _todo135ByRank(boardTodos);
  const filled = _TODO_135_SLOTS.filter(sl => byRank[sl.rank]);
  const doneN = filled.filter(sl => byRank[sl.rank].done).length;
  const visibleIds = new Set((visibleToday || []).map(t => t.id));
  const items = _TODO_135_SLOTS.map(sl => byRank[sl.rank]).filter(t => t && visibleIds.has(t.id));
  const openItems = items.filter(t => !t.done);
  const doneItems = items.filter(t => t.done);
  const canAssign = _todoCanCreateForStaff('');
  const bandLabel = { big: 'کار بزرگ روز', medium: 'متوسط', small: 'کوچک' };
  const adds = canAssign ? _TODO_135_BANDS.map(b => {
    const free = b.ranks.filter(r => !byRank[r]);
    if (!free.length) return '';
    return `<button type="button" class="tp-focus-add is-${b.kind}" onclick="_openTodo135Picker(${free[0]})">+ ${bandLabel[b.kind]}${b.ranks.length > 1 ? ` <small>${fa(free.length)} جای خالی</small>` : ''}</button>`;
  }).join('') : '';
  // با فیلتر دسته، شمارش فقط کارهای همان دسته است (هم‌خوان با پیشرفت «امروز»)
  const cntTotal = items.length;
  const cntDone = doneItems.length;
  const status = !filled.length
    ? 'هنوز چیده نشده'
    : !cntTotal
      ? 'در این دسته کاری نیست'
      : (cntDone >= cntTotal ? '<b class="tp-prog-done">همه انجام شد ✓</b>' : `<b class="tp-prog-num">${fa(cntDone)} از ${fa(cntTotal)}</b> انجام شد`);
  const hint = !filled.length
    ? '<div class="tp-focus-hint">کارهای کلیدی امروز را انتخاب کن: ۱ کار بزرگ، ۳ متوسط، ۵ کوچک. اگر فقط کار بزرگ انجام شود، روز موفقی بوده.</div>'
    : '';
  const hiddenByFilter = filled.length - items.length;
  return `<section class="tp-focus" aria-label="تمرکز امروز">
    <div class="tp-focus-head">
      <h3>🎯 تمرکز امروز <small>۱-۳-۵</small></h3>
      <span>${status}</span>
    </div>
    ${hint}
    ${openItems.map(renderFn).join('')}${doneItems.map(renderFn).join('')}
    ${hiddenByFilter > 0 && _tpTodoCat !== 'all' ? `<div class="tp-day-note">${fa(hiddenByFilter)} کار ۱-۳-۵ در دسته‌های دیگر است.</div>` : ''}
    ${adds ? `<div class="tp-focus-adds">${adds}</div>` : ''}
  </section>`;
}

// ═══ پنجره‌ی «کار جدید»: دسته/تمرکز در حالت سریع، ساعت‌های آزاد، ذخیره و بعدی، فیلدهای اجباری ═══
function _tpTodoDefaultAddDay() {
  try {
    if (typeof currentPage === 'string' && currentPage === 'todolist' && typeof _tpTodoSelectedDay === 'function') return _tpTodoSelectedDay();
  } catch (e) {}
  return '';
}

function _tpQuickOptsHtml() {
  const chip = (key, label, color) => `<button type="button" class="tp-qo-chip${(window._tpQuickCat || '') === key ? ' is-on' : ''}" data-qcat="${key}" style="--cat:${color}" onclick="_tpQuickSetCat('${key}')"${key === 'routine' && window._tpQuickCat !== 'routine' ? ' hidden' : ''}>${key ? '<i class="tp-cat-dot"></i>' : ''}<span>${label}</span></button>`;
  const cats = _TP_TODO_CATS.filter(c => c.key !== 'all').map(c => chip(c.key, c.label, c.color)).join('');
  return `<div class="tp-quick-opts" id="tp-quick-opts">
    <div class="tp-qo-row">
      <div class="tp-qo-cats" role="radiogroup" aria-label="دسته">${chip('', 'خودکار', '#9d8fff')}${cats}</div>
      <div class="tp-qo-adds" aria-label="افزودن به کار">
      ${(() => { const _cn = _tpCustomerPickName(_tpCustomerPickState().id); return `<button type="button" class="tp-qo-chip tp-qo-customer${_cn || _tpCustomerPickState().open ? ' is-on' : ''}" id="tp-qo-customer" onclick="_tpQuickToggleCustomer()">${_cn ? '👤 ' + escapeHtml(_cn) : '👤 مشتری'}</button>`; })()}
      <button type="button" class="tp-qo-chip tp-qo-form" id="tp-qo-form" onclick="_tpQuickToggleForm()"${(_todoForms().length || _todoFormsCanManage()) ? '' : ' hidden'}>📝 فرم</button>
      <button type="button" class="tp-qo-chip tp-qo-focus${window._tpQuickFocus ? ' is-on' : ''}" id="tp-qo-focus" onclick="_tpQuickToggleFocus()" aria-expanded="false" title="انتخاب شماره‌ی اولویت در لیست امروز (۱-۳-۵)">🔢 اولویت امروز</button>
      ${typeof _tpSharedEnabled === 'function' && _tpSharedEnabled() ? `<button type="button" class="tp-qo-chip tp-qo-invite${(window._tpQuickInvitees || []).length ? ' is-on' : ''}" id="tp-qo-invite" onclick="_tpQuickToggleInvite()" title="دعوت همکار به این کار">👥 همکار${(window._tpQuickInvitees || []).length ? ' (' + fa(window._tpQuickInvitees.length) + ')' : ''}</button>` : ''}
      </div>
    </div>
    <div id="tp-cat-mem" class="tp-cat-mem" aria-live="polite"></div>
    <div id="tp-cust-suggest"></div>
    <div id="tp-cust-box" class="tp-cust-box" data-quick="1">${_tpCustomerPickState().open ? _tpCustomerPickerInner() : ''}</div>
    <div id="tp-qo-rank-box"></div>
    <div id="tp-qo-invite-box">${window._tpQuickInviteOpen ? _tpQuickInviteBoxHtml() : ''}</div>
  </div>`;
}
// دعوت همکار از همان پنجره‌ی «کار جدید» (۱۴۰۵/۰۹/۱۲): همکاران انتخاب‌شده بعد از ذخیره دعوت می‌شوند.
function _tpSetQuickChecklist(on) { window._tpQuickChecklistOn = !!on; }

function _tpQuickInviteBoxHtml() {
  const picked = window._tpQuickInvitees || [];
  const pickedKeys = new Set(picked.map(x => x.account_id || x.phone || x.email));
  const contacts = (typeof _tpShared === 'object' ? _tpShared.contacts || [] : []).filter(c => !pickedKeys.has(c.account_id)).slice(0, 8);
  const activeStaffId = String(document.getElementById('todo-assignee')?.value || '');
  const teamStaff = (!_isTeamGuest() ? (_db?.staff || []).filter(s => s && staffIsPersonnel(s) && !s.ended_at && !s.archived) : []);
  const staffHtml = teamStaff.length ? `<div style="margin-bottom:8px">
    <div style="font-size:11px;color:var(--text3);margin-bottom:5px">واگذاری به همکار تیم:</div>
    <div class="tp-share-contacts">${teamStaff.map(s => {
      const on = activeStaffId === String(s.id);
      const fullName = `${s.name || ''} ${s.lname || ''}`.trim() || s.email || 'همکار';
      return `<button type="button" class="tp-share-contact${on ? ' is-picked' : ''}" onclick="_tpQuickAssignStaff('${escapeHtml(String(s.id))}')"><span class="tp-share-avatar">${escapeHtml(fullName.charAt(0))}</span><span>${escapeHtml(staffIsPartner(s) ? _staffOptionText(s) : fullName)}</span><b>${on ? '✓' : '+'}</b></button>`;
    }).join('')}</div>
  </div>` : '';
  const hasPartner = !!activeStaffId || picked.length > 0;
  const checklistHtml = hasPartner ? `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:6px 0 8px;padding:6px 8px;border-radius:8px;background:rgba(124,106,247,.08);border:1px solid rgba(124,106,247,.22);font-size:11.5px">
    <label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin:0"><input type="checkbox" ${window._tpQuickChecklistOn ? 'checked' : ''} onchange="_tpSetQuickChecklist(this.checked)"><span>📋 سوالات پایان کار هنگام تیک زدن</span></label>
    ${!_isTeamGuest() ? `<button type="button" class="btn btn-ghost btn-sm" style="margin-right:auto;font-size:11px;padding:2px 8px" onclick="_openCompletionChecklistEditor()">⚙️ تنظیم سوالات</button>` : ''}
  </div>` : '';
  return `<div class="tp-qo-invite-box">
    ${staffHtml}
    ${checklistHtml}
    ${picked.length ? `<div class="tp-share-contacts">${picked.map((x, i) => `<button type="button" class="tp-share-contact is-picked" onclick="_tpQuickRemoveInvitee(${i})"><span>${escapeHtml(x.name || x.phone || x.email)}</span><b>×</b></button>`).join('')}</div>` : ''}
    ${contacts.length ? `<div class="tp-share-contacts">${contacts.map(c => `<button type="button" class="tp-share-contact" onclick="_tpQuickAddContact('${_tpSharedIdArg(c.account_id)}')"><span class="tp-share-avatar">${escapeHtml((c.name || '؟').trim().charAt(0))}</span><span>${escapeHtml(c.name)}</span><b>+</b></button>`).join('')}</div>` : ''}
    <div class="tp-qo-invite-row">
      <input class="form-input" id="tp-qo-invite-input" dir="ltr" autocomplete="off" placeholder="09123456789 یا name@gmail.com">
      <button type="button" class="btn btn-ghost btn-sm" onclick="_tpQuickAddTyped()">افزودن</button>
    </div>
    <div class="tp-share-hint">بعد از ذخیره، دعوت برای این‌ها می‌رود. فقط برای کار یک‌باره.</div>
  </div>`;
}
function _tpQuickAssignStaff(staffId) {
  const sel = document.getElementById('todo-assignee');
  if (!sel) return;
  const next = String(sel.value) === String(staffId) ? '' : String(staffId);
  sel.value = next;
  if (next) {
    const vis = document.getElementById('todo-visibility');
    if (vis && vis.value === 'private') vis.value = 'assignee';
    if (window._tpQuickChecklistOn === undefined) window._tpQuickChecklistOn = true;
  }
  if (typeof _onTodoAddAssigneeChange === 'function') _onTodoAddAssigneeChange();
  _tpQuickRenderInvite();
}
function _tpQuickRenderInvite() {
  const box = document.getElementById('tp-qo-invite-box');
  if (box) box.innerHTML = window._tpQuickInviteOpen ? _tpQuickInviteBoxHtml() : '';
  const chip = document.getElementById('tp-qo-invite');
  const n = (window._tpQuickInvitees || []).length;
  const activeStaffId = String(document.getElementById('todo-assignee')?.value || '');
  const staff = activeStaffId ? (_db?.staff || []).find(s => String(s.id) === activeStaffId) : null;
  const staffName = staff ? (`${staff.name || ''} ${staff.lname || ''}`.trim() || staff.email || '') : '';
  if (chip) {
    chip.classList.toggle('is-on', !!n || !!staffName || !!window._tpQuickInviteOpen);
    chip.textContent = staffName
      ? ('👥 ' + staffName + (n ? ' +' + fa(n) : ''))
      : ('👥 همکار' + (n ? ' (' + fa(n) + ')' : ''));
  }
}
async function _tpQuickToggleInvite() {
  window._tpQuickInviteOpen = !window._tpQuickInviteOpen;
  _tpQuickRenderInvite();
  if (window._tpQuickInviteOpen && typeof _tpSharedLoadContacts === 'function' && !(_tpShared.contacts || []).length) {
    await _tpSharedLoadContacts();
    _tpQuickRenderInvite();
  }
}
function _tpQuickAddContact(accountId) {
  const c = (_tpShared.contacts || []).find(x => x.account_id === accountId);
  if (!c) return;
  window._tpQuickInvitees = (window._tpQuickInvitees || []).concat([{ account_id: c.account_id, name: c.name }]);
  if (window._tpQuickChecklistOn === undefined) window._tpQuickChecklistOn = true;
  _tpQuickRenderInvite();
}
function _tpQuickAddTyped() {
  const el = document.getElementById('tp-qo-invite-input');
  const raw = enDigits(String(el?.value || '')).trim();
  if (!raw) return;
  let x = null;
  if (raw.includes('@')) { if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw)) x = { email: raw.toLowerCase() }; }
  else { const ph = raw.replace(/\D/g, '').replace(/^98/, '0').replace(/^9/, '09'); if (/^09\d{9}$/.test(ph)) x = { phone: ph }; }
  if (!x) return showToast('شماره موبایل یا ایمیل درست نیست', 'error');
  window._tpQuickInvitees = (window._tpQuickInvitees || []).concat([x]);
  if (window._tpQuickChecklistOn === undefined) window._tpQuickChecklistOn = true;
  _tpQuickRenderInvite();
  setTimeout(() => document.getElementById('tp-qo-invite-input')?.focus(), 0);
}
function _tpQuickRemoveInvitee(i) {
  (window._tpQuickInvitees || []).splice(i, 1);
  _tpQuickRenderInvite();
}
// بعد از ذخیره: برای هر کار یک‌باره‌ی تازه، اشتراک ساخته و دعوت‌ها فرستاده می‌شود.
async function _tpQuickSendInvites(created) {
  const list = (window._tpQuickInvitees || []).slice();
  window._tpQuickInvitees = [];
  window._tpQuickChecklistOn = undefined;
  if (!list.length || typeof _tpShareEnsureTask !== 'function') return;
  const todos = (created || []).filter(t => !t.repeat || t.repeat === 'none');
  if (!todos.length) return showToast('دعوت همکار فقط برای کار یک‌باره است', 'error');
  let ok = 0, fail = 0;
  for (const t of todos) {
    try {
      const task = await _tpShareEnsureTask(t);
      for (const x of list) {
        const res = await _apiFetch('/api/shared-tasks/' + encodeURIComponent(task.id) + '/members', { method: 'POST', body: JSON.stringify(x.account_id ? { account_id: x.account_id } : x) });
        if (res.ok) ok++; else fail++;
      }
    } catch (e) { fail++; }
  }
  if (ok) showToast(`دعوت همکار ثبت شد ✓ (${fa(ok)})`, 'success');
  if (fail) showToast(`${fa(fail)} دعوت ثبت نشد؛ از منوی ⋮ کار دوباره امتحان کن`, 'error');
  await _tpSharedRefresh(true);
  _tpTodoRerender();
}
function _tpQuickRefreshOpts(items) {
  const box = document.getElementById('tp-quick-opts');
  if (!box) return;
  const auto = box.querySelector('[data-qcat=""] span');
  if (auto) {
    const first = (items || [])[0];
    const guess = first ? (_TP_TODO_CATS.find(c => c.key === _tpTodoCatOf({ category: first.category })) || {}).label : '';
    auto.textContent = guess && !window._tpQuickCat ? 'خودکار · ' + guess : 'خودکار';
  }
  box.querySelectorAll('[data-qcat]').forEach(b => { const on = b.getAttribute('data-qcat') === (window._tpQuickCat || ''); b.classList.toggle('is-on', on); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
  const f = document.getElementById('tp-qo-focus');
  if (f) {
    f.classList.toggle('is-on', !!window._tpQuickFocus);
    const free = _tpQuickFocusRankList();
    f.textContent = window._tpQuickFocus && free.length ? '🔢 اولویت ' + fa(free[0]) : '🔢 اولویت امروز';
    f.setAttribute('aria-pressed', window._tpQuickFocus ? 'true' : 'false');
  }
  const first = (items || [])[0];
  const effCat = window._tpQuickCat || (first && first.category) || document.getElementById('todo-category')?.value || '';
  _tpCatDefaultsApply(effCat);
  // «روتین» فقط وقتی دسته‌ی همین کار است دیده می‌شود؛ کار تکراری بدون کلمه‌ی خاص خودکار روتین است.
  const rt = box.querySelector('[data-qcat="routine"]');
  if (rt) rt.hidden = effCat !== 'routine';
  _tpFormRowSync();
}
// ردیف «فرم کار» فقط وقتی فرمی انتخاب شده (یا کاربر تراشه‌ی «📝 فرم» را زده) باز است.
function _tpFormRowSync() {
  const ov = document.getElementById('modal-overlay');
  if (!ov || !ov.classList.contains('tp-new-todo')) return;
  const hasBlock = document.getElementById('todo-form-block') || document.getElementById('todo-form-block-empty');
  const d = window._todoFormDraft;
  const hasForm = !!(d && d.form);
  const open = hasForm || !!window._tpFormOpen;
  ov.classList.toggle('tp-form-collapsed', !!hasBlock && !open);
  const chip = document.getElementById('tp-qo-form');
  if (chip) {
    chip.hidden = !hasBlock;
    chip.classList.toggle('is-on', hasForm);
    chip.setAttribute('aria-pressed', hasForm ? 'true' : 'false');
    chip.title = hasForm ? 'برداشتن فرم از این کار' : (open ? 'بستن بخش فرم' : 'افزودن فرم به این کار');
  }
}
// تراشه‌ی «📝 فرم» باز و بسته می‌کند؛ بستن یعنی «بدون فرم» (اگر چیزی در فرم نوشته شده، اول می‌پرسد)
async function _tpQuickCloseForm() {
  const d = window._todoFormDraft;
  if (d && d.form && window._tpFormTouched && !await tpConfirm('فرم و چیزهایی که در آن نوشته‌ای از این کار برداشته شود؟')) return;
  window._tpFormOpen = false;
  if (window._tpCatTouched) window._tpCatTouched.form = true; // پیش‌فرض دسته دوباره بازش نکند
  const sel = document.getElementById('todo-form-select');
  if (sel && d && d.form) { sel.value = ''; _onTodoFormSelect(''); }
  window._tpFormTouched = false;
  _tpFormRowSync();
  try { _updateQuickTodoPreview(); } catch (_) {}
}
function _tpQuickToggleForm() {
  const d = window._todoFormDraft;
  const open = !!(d && d.form) || !!window._tpFormOpen;
  if (open) { _tpQuickCloseForm(); return; }
  window._tpFormOpen = true;
  _tpFormRowSync();
  setTimeout(() => {
    const sel = document.getElementById('todo-form-select');
    if (sel) _focusTodoInvalidField('todo-form-select');
  }, 0);
}

// ═══ تنظیمات پیش‌فرض هر دسته (۱۴۰۵/۰۹/۱۹) ═══
// هر دسته آخرین فرم، مدت، یادآوری و تیک گوگل کلندرِ کار جدید را یادش می‌ماند و با عوض شدن دسته
// (دستی یا خودکار از متن) همان‌ها روی پنجره می‌نشیند؛ هر چیزی که کاربر در همین پنجره دست زده عوض نمی‌شود.
function _tpCatDefaultsKey() {
  return 'tp_todo_cat_defaults' + (typeof _sbUser !== 'undefined' && _sbUser?.id ? '_' + _sbUser.id : '');
}
function _tpCatDefaultsAll() {
  try { const o = JSON.parse(localStorage.getItem(_tpCatDefaultsKey()) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (_) { return {}; }
}
function _tpCatDefaultsRemember(cat, items) {
  if (!cat || cat === 'all') return;
  const all = _tpCatDefaultsAll();
  const f = window._todoFormDraft && window._todoFormDraft.form;
  const rec = {};
  if (document.getElementById('todo-form-select')) rec.formId = f && f.id != null ? String(f.id) : 'none';
  const gc = document.getElementById('todo-gcal');
  if (gc) rec.gcal = !!gc.checked;
  const rm = document.getElementById('todo-remind');
  if (rm) rec.remind = String(rm.value || '0');
  const timed = (items || []).find(x => x && x.time && (x.durationMin || x.duration_min));
  if (timed) rec.dur = Number(timed.durationMin || timed.duration_min) || 30;
  else if (all[cat] && all[cat].dur) rec.dur = all[cat].dur;
  all[cat] = rec;
  try { localStorage.setItem(_tpCatDefaultsKey(), JSON.stringify(all)); } catch (_) {}
}
function _tpCatTouchInit() {
  window._tpCatTouched = { ..._openTodoDraft?.touched }; // چیزی که از پیش‌نویس برگشته با پیش‌فرض دسته عوض نشود
  window._tpCatApplied = null;
  window._tpCatRemindAuto = false;
  // حالت اول پنجره: دسته‌ای که چیزی یادش نیست به همین برمی‌گردد
  const sel = document.getElementById('todo-form-select');
  window._tpCatBase = {
    formId: sel ? (sel.value === '__own' ? null : (sel.value || 'none')) : null,
    dur: Number(document.getElementById('todo-duration')?.value) || 30,
    remind: document.getElementById('todo-remind')?.value || '0',
    gcal: !!document.getElementById('todo-gcal')?.checked,
  };
  const mark = k => () => { window._tpCatTouched[k] = true; if (k === 'remind') window._tpCatRemindAuto = false; _tpCatMemNote(); };
  // تغییر برنامه‌ای value رویداد change نمی‌دهد؛ پس هر change یعنی دست کاربر.
  document.getElementById('todo-form-select')?.addEventListener('change', mark('form'));
  document.getElementById('todo-gcal')?.addEventListener('change', mark('gcal'));
  document.getElementById('todo-remind')?.addEventListener('change', mark('remind'));
  const du = document.getElementById('todo-duration');
  du?.addEventListener('change', mark('dur'));
  du?.addEventListener('input', mark('dur'));
}
function _tpCatDefaultsApply(cat) {
  if (!window._tpCatTouched || !cat || cat === 'all' || window._tpCatApplied === cat) return;
  window._tpCatApplied = cat;
  const mem = _tpCatDefaultsAll()[cat];
  // هر مورد که این دسته یادش نیست، به حالت اول پنجره برمی‌گردد
  const rec = { ...(window._tpCatBase || {}), ...(mem || {}) };
  const own = k => !!(mem && mem[k] != null);
  window._tpCatMemBits = [];
  if (!rec) { _tpCatMemNote(); return; }
  const touched = window._tpCatTouched;
  const bits = [];
  let changed = false;
  const sel = document.getElementById('todo-form-select');
  window._tpCatSuggestedFormId = '';
  if (sel && !touched.form && !window._tpFormTouched && own('formId') && rec.formId && rec.formId !== 'none') {
    const suggested = _todoFormById(rec.formId);
    if (suggested && String(sel.value || '') !== String(suggested.id)) {
      window._tpCatSuggestedFormId = String(suggested.id);
      bits.push(`<button type="button" class="tp-cat-mem-apply" onclick="_tpQuickApplySuggestedForm('${escapeHtml(String(suggested.id))}')">+ 📝 ${escapeHtml(suggested.name || 'فرم')}</button>`);
    }
  }
  const du = document.getElementById('todo-duration');
  if (du && !touched.dur && rec.dur && String(du.dataset.quickTodoDefault ?? du.value) !== String(rec.dur)) {
    if (du.dataset.quickTodoDefault != null) du.dataset.quickTodoDefault = String(rec.dur);
    else du.value = rec.dur;
    try { _updateTodoEndPreview(); } catch (_) {}
    changed = true;
  }
  if (own('dur') && rec.dur !== 30) bits.push('⏱ ' + fa(rec.dur) + ' دقیقه');
  const rm = document.getElementById('todo-remind');
  if (rm && !touched.remind && rec.remind != null && rm.querySelector('option[value="' + rec.remind + '"]')) {
    if (rm.value !== rec.remind) { rm.value = rec.remind; changed = true; }
    window._tpCatRemindAuto = own('remind') && rec.remind !== '0';
    if (window._tpCatRemindAuto) bits.push('🔔 ' + escapeHtml(rm.options[rm.selectedIndex]?.text || ''));
  }
  const gc = document.getElementById('todo-gcal');
  if (gc && !touched.gcal && typeof rec.gcal === 'boolean') {
    // بدون اتصال گوگل تیک خودکار زده نمی‌شود (زدنش پنجره‌ی اتصال را باز می‌کند)
    const can = !rec.gcal || _todoGcalTeamMode() || (typeof _gcal !== 'undefined' && _gcal.enabled);
    if (can && gc.checked !== rec.gcal) { gc.checked = rec.gcal; changed = true; }
    if (gc.checked && own('gcal')) bits.push('🗓️ گوگل کلندر');
  }
  window._tpCatMemBits = bits;
  try { _tpExtraSummary(); } catch (_) {}
  _tpCatMemNote();
  if (changed) setTimeout(() => { try { _updateQuickTodoPreview(); } catch (_) {} }, 0);
}
function _tpQuickApplySuggestedForm(formId) {
  const id = String(formId || '');
  const sel = document.getElementById('todo-form-select');
  if (!sel || !id || !_todoFormById(id)) return;
  window._tpFormOpen = true;
  if (window._tpCatTouched) window._tpCatTouched.form = true;
  window._tpCatSuggestedFormId = '';
  sel.value = id;
  _onTodoFormSelect(id);
  _tpFormRowSync();
  window._tpCatMemBits = (window._tpCatMemBits || []).filter(b => !String(b).includes('_tpQuickApplySuggestedForm'));
  _tpCatMemNote();
  try { _updateQuickTodoPreview(); } catch (_) {}
}
function _tpCatMemNote() {
  const box = document.getElementById('tp-cat-mem');
  if (!box) return;
  const bits = window._tpCatMemBits || [];
  const cat = _TP_TODO_CATS.find(c => c.key === window._tpCatApplied);
  box.innerHTML = bits.length && cat
    ? `<span class="tp-cat-mem-l">مثل آخرین کار «${escapeHtml(cat.label)}»:</span> ${bits.map(b => '<span class="tp-cat-mem-b">' + b + '</span>').join('')}`
    : '';
}
function _tpQuickSetCat(key) {
  window._tpQuickCat = key || '';
  if (key) {
    const btn = document.querySelector('#todo-sec-type [data-cat="' + key + '"]');
    if (btn && typeof _setTodoCategory === 'function') _setTodoCategory(btn, key);
  }
  _updateQuickTodoPreview();
}
// چند خط نوشته شده: «یک کار با ریزکار» یا «هر خط یک کار»
function _tpQuickListToggleHtml(raw, live) {
  const lines = String(raw || '').split(/\n+/).filter(x => x.trim()).length;
  const isList = (live || []).length === 1 && ((live[0].subtasks || []).length > 0);
  if (lines < 2 && !isList) return '';
  const opt = (mode, label, on) => `<button type="button" class="tp-ql-opt${on ? ' is-on' : ''}" onclick="_tpQuickSetListMode('${mode}')">${label}</button>`;
  return `<div class="tp-ql-toggle" role="group" aria-label="نحوه‌ی ثبت چند خط">${opt('list', '☑ یک کار با ریزکار', isList)}${opt('lines', '☰ هر خط یک کار', !isList)}</div>`;
}
// متن یک‌تکه چند کار دارد؟ فقط اقدام‌های خود کاربر شمرده می‌شود («زنگ بزنم»، «بفرستم»، یا بند تازه‌ای که با «ارسال …» شروع شود).
// توضیح کار («جلسه درباره قیمت و قرارداد») و متن چندخطی شمرده نمی‌شود.
function _tpActionCount(raw) {
  const text = String(raw || '').trim();
  if (!text || /[\n؛;]/.test(text)) return 0;
  const edge = '(?![\\p{L}\\p{M}])';
  const day = '(?:امروز|پس[\\s-]*فردا|فردا|جمعه|(?:پنج|چهار|سه|دو|یک)?\\s*شنبه|هفته\\s*(?:ی\\s*)?(?:آینده|بعد|دیگر|دیگه))';
  const time = '(?:ساعت\\s*)?\\d{1,2}(?:[:.]\\d{2})?(?:\\s*(?:صبح|ظهر|عصر|شب))?|صبح|ظهر|عصر|شب';
  const lead = new RegExp('^(?:\\s|(?:' + day + '|' + time + '|هم|یک|یه|باید)' + edge + ')+', 'u');
  const noun = new RegExp('^(?:جلسه|تماس|زنگ|قرار|ارسال|پیگیری|خرید|پرداخت|واریز|تحویل|تهیه|تنظیم|بررسی|هماهنگی|ثبت|رفتن|گرفتن|فرستادن|نوشتن)' + edge, 'u');
  const verb = /(?<![\p{L}\p{M}])(?:(?:بزن|بفرست|بخر|بگیر|ببر|بیار|بیاور|بساز|بنویس|بذار|بگذار|بپرداز|بکن|بر|بد|بده|کن)(?:م|یم)|(?:بزن|بفرست|بخر|بگیر|ببر|بیار|بساز|بنویس|بذار|بگذار|برو|بده|کن))(?![\p{L}\p{M}])/gu;
  return _normalizeQuickTodoText(text)
    .split(/[،,.!؟?]\s+|\s+(?:و|بعد|بعدش|بعدشم|سپس|همچنین)(?=\s)/u)
    .reduce((sum, part) => {
      const clause = String(part || '').replace(lead, '');
      const verbs = clause.match(verb) || [];
      // «برم نان بخرم» یک کار است.
      const own = verbs.length > 1 ? verbs.filter(v => !/^(?:برم|بریم|برو)$/.test(v)) : verbs;
      return sum + Math.max(own.length, noun.test(clause) ? 1 : 0);
    }, 0);
}
function _tpAiSplitHtml(raw) {
  let state = window._tpAiSplit;
  const text = String(raw || '').trim();
  if ((state?.step === 'busy' || state?.step === 'found') && state.text !== text) state = window._tpAiSplit = null;
  const wrap = html => `<div class="tp-ai-split" data-ai-text${_aiTextHidden()}>${html}</div>`;
  const link = (action, label) => `<button type="button" class="tp-ai-split-link" onclick="${action}">${label}</button>`;
  if (state?.step === 'busy') return wrap('<span role="status">در حال جدا کردن…</span>');
  if (state?.step === 'done') return wrap(link('_todoAiUndo()', '↩ برگشت به متن خودم'));
  if (state?.step === 'found') {
    return wrap(`<div class="tp-ai-split-box"><b>${fa(state.lines.length)} کار پیدا شد</b>
      <ol>${state.lines.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ol>
      ${state.newNumbers ? '<p>عددها را نگاه کن؛ یکی از آن‌ها دقیقاً مثل متن تو نیست.</p>' : ''}
      <div class="tp-ai-split-actions"><button type="button" class="btn btn-ghost btn-sm" onclick="_todoAiApply()">جدا کن</button><button type="button" class="btn btn-ghost btn-sm" onclick="_todoAiKeepOne()">همان یک کار بماند</button></div></div>`);
  }
  if (window._tpQuickListMode === 'list') return '';
  const count = _tpActionCount(text);
  if (count < 2 || (state?.step === 'one' && count <= state.count)) return '';
  return wrap(`<span>چند کار نوشتی؟</span> ${link('splitTodosWithAi()', 'جداشان کن')}`);
}
function _tpQuickSetListMode(mode) {
  window._tpQuickListMode = mode === 'list' || mode === 'lines' ? mode : '';
  window._quickTodoExtras = {};
  _updateQuickTodoPreview();
  document.getElementById('todo-quick')?.focus();
}
// نزدیک‌ترین ساعت‌های آزادِ همان روز با همان مدت (هر ۳۰ دقیقه، ۸ تا ۲۲؛ امروز فقط از حالا به بعد)
function _tpQuickNearestFree(item, others, assigneeId) {
  const want = _quickTodoMinutes(item && item.time);
  if (want == null) return [];
  const dur = Math.max(Number(item.durationMin) || 30, 15);
  let from = 8 * 60;
  if (_jalaliKey(item.dateJalali) === _jalaliKey(_todayJalaliStr())) {
    const n = new Date(); from = Math.max(from, Math.ceil((n.getHours() * 60 + n.getMinutes()) / 30) * 30);
  }
  const out = [];
  for (let st = from; st + dur <= 22 * 60; st += 30) {
    if (st === want) continue;
    const cand = { ...item, time: _tpHm(st), durationMin: dur };
    const hit = _quickTodoConflicts(cand, { extras: others, assigneeId, nearMin: 0 }).some(c => c.kind === 'overlap' || c.kind === 'travel');
    if (!hit) out.push(st);
  }
  // یکی قبل، یکی بعد، بعد نزدیک‌ترینِ باقی‌مانده
  const before = out.filter(t => t < want).pop();
  const after = out.find(t => t > want);
  const pick = [before, after].filter(t => t != null);
  out.sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || a - b).forEach(t => { if (pick.length < 3 && !pick.includes(t)) pick.push(t); });
  return pick.sort((a, b) => a - b).map(_tpHm);
}
function _tpQuickUseSlot(btn, time) {
  const card = btn && btn.closest('.todo-quick-hit');
  const key = card ? decodeURIComponent(card.dataset.qk || '') : '';
  if (!key) return;
  const extras = _quickTodoExtrasStore();
  extras[key] = { ...(extras[key] || {}), time };
  _updateQuickTodoPreview();
}
// «🔢 اولویت امروز» یک انتخاب‌گر کوچک باز می‌کند: ۱ بزرگ · ۲-۴ متوسط · ۵-۹ کوچک.
// شماره‌های پر (حتی کار انجام‌شده‌ی امروز) غیرفعال‌اند و عنوان کارشان را نشان می‌دهند.
function _tpQuickRankOccupants() {
  const assignee = document.getElementById('todo-assignee')?.value || '';
  return _todo135ByRank(_todo135TodosForPerson(_todo135PersonKeyFromStaffId(assignee)));
}
function _tpQuickRankBoxHtml() {
  const occ = _tpQuickRankOccupants();
  const cur = window._tpQuickFocus ? (window._tpQuickFocusRank || 0) : 0;
  const bands = _TODO_135_BANDS.map(b => `<div class="tp-rk-band is-${b.kind}">
      <span class="tp-rk-label">${escapeHtml(b.title)}<small>${escapeHtml(b.hint)}</small></span>
      <span class="tp-rk-btns">${b.ranks.map(r => {
        const t = occ[r];
        if (t) return `<button type="button" class="tp-rk is-busy${t.done ? ' is-done' : ''}" disabled title="${escapeHtml((t.done ? 'انجام شد: ' : 'پر: ') + (t.title || ''))}">${t.done ? '✓' : fa(r)}</button>`;
        return `<button type="button" class="tp-rk${cur === r ? ' is-on' : ''}" onclick="_tpQuickPickRank(${r})" aria-pressed="${cur === r}">${fa(r)}</button>`;
      }).join('')}</span>
    </div>`).join('');
  const anyFree = _TODO_135_SLOTS.some(sl => !occ[sl.rank]);
  return `<div class="tp-rk-box">
    <div class="tp-rk-head"><b>شماره‌ی اولویت در لیست امروز</b>${cur ? `<button type="button" class="tp-rk-clear" onclick="_tpQuickPickRank(0)">برداشتن</button>` : ''}</div>
    ${bands}
    ${anyFree ? '' : '<div class="tp-rk-note">هر ۹ شماره‌ی امروز پر است؛ اول یکی را از لیست امروز آزاد کن.</div>'}
  </div>`;
}
function _tpQuickRenderRankBox() {
  const box = document.getElementById('tp-qo-rank-box');
  if (box) box.innerHTML = window._tpQuickRankOpen ? _tpQuickRankBoxHtml() : '';
}
function _tpQuickToggleFocus() {
  window._tpQuickRankOpen = !window._tpQuickRankOpen;
  _tpQuickRenderRankBox();
  const f = document.getElementById('tp-qo-focus');
  if (f) f.setAttribute('aria-expanded', window._tpQuickRankOpen ? 'true' : 'false');
}
function _tpQuickPickRank(rank) {
  const r = _parseMainTodayRank(rank);
  window._tpQuickFocus = r > 0;
  window._tpQuickFocusRank = r;
  window._tpQuickRankOpen = false;
  _tpQuickRenderRankBox();
  if (r > 0) {
    const items = _collectQuickTodosForSave();
    const date = items[0] ? items[0].dateJalali : (document.getElementById('todo-date')?.value || _todayJalaliStr());
    if (_jalaliKey(date) !== _jalaliToday()) showToast('شماره‌ی اولویت فقط به کار امروز داده می‌شود؛ تاریخ این کار امروز نیست', 'info');
  }
  _updateQuickTodoPreview();
}
// شماره‌هایی که به کارهای امروزِ همین متن داده می‌شود: اول شماره‌ی انتخابی، بعد بقیه‌ی آزادها
function _tpQuickFocusRankList() {
  if (!window._tpQuickFocus) return [];
  const free = _tpQuickFreeRanks();
  const chosen = window._tpQuickFocusRank;
  // بعد از شماره‌ی انتخابی، شماره‌های بعدی و در آخر کوچک‌ترها (انتخاب ۵ با دو کار ← ۵ و ۶)
  return chosen && free.includes(chosen) ? [chosen].concat(free.filter(r => r > chosen), free.filter(r => r < chosen)) : free;
}
// دسته‌ی انتخابی + (در پیش‌نمایش) تاریخ/ساعت فرم همان نفر، تا پیش‌نمایش همان چیزی باشد که ذخیره می‌شود
function _tpQuickApplyOverrides(items, withFormSchedule) {
  const d = window._todoFormDraft;
  const hasForm = withFormSchedule && d && d.form && document.getElementById('todo-form-block');
  const timeField = document.getElementById('todo-time');
  const manualTime = (items || []).length === 1 || timeField?.dataset?.quickTodoManual ? _quickTodoScheduleDefault('time') : '';
  const durBox = document.getElementById('todo-duration');
  // یک کار و مدت با دست (کادر یا دکمه): آخرین انتخاب کاربر از متن و فرم جلوتر است
  const pickedMin = (items || []).length === 1 && durBox?.dataset?.quickTodoManual ? _todoDurationMinutes(durBox.value) : 0;
  return (items || []).map(it => {
    const out = window._tpQuickCat && !it.catTag ? { ...it, category: window._tpQuickCat } : { ...it };
    if (!out.time && manualTime) { out.time = manualTime; if (!out.durationMin) out.durationMin = _quickTodoItemMinutes(it); }
    if (pickedMin && !out.durationManual) { out.durationMin = pickedMin; out.durationManual = true; }
    if (hasForm) {
      const person = _quickTodoPerson(it.qIndex != null ? it.qIndex : 0);
      const formValues = _quickTodoEffective(person, d.form.fields || []);
      const placeField = (d.form.fields || []).find(f => f.type === 'location' && String(formValues[f.id] || '').trim());
      if (placeField) out.place = String(formValues[placeField.id]).trim();
      const sc = _todoFormSchedule(d.form, formValues);
      if (sc.date) out.dateJalali = sc.date;
      if (sc.time) { out.time = sc.time; if (!out.durationMin) out.durationMin = _quickTodoItemMinutes(it); }
      const formDur = out.time && !out.durationManual ? _todoFormDuration(d.form, formValues, out.time) : 0;
      if (formDur) out.durationMin = formDur;
    }
    return out;
  });
}
function _tpQuickFreeRanks() {
  const assignee = document.getElementById('todo-assignee')?.value || '';
  const key = _todo135PersonKeyFromStaffId(assignee);
  const byRank = _todo135ByRank(_todo135TodosForPerson(key));
  return _TODO_135_SLOTS.map(sl => sl.rank).filter(r => !byRank[r]);
}
function _tpHm(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}
// ── ساعت‌های آزاد (۱۴۰۵/۰۹/۱۹): بازه‌های بلند به ساعت‌های رُند شکسته می‌شوند؛ پیش‌نمایش ۷ روز آینده را با زبانه نشان می‌دهد ──
function _tpFreeBusy(day, batch, assigneeId) {
  const k = _jalaliKey(day);
  const schedule = _quickTodoSchedule(assigneeId);
  if (!schedule.busy.has(k)) {
    const src = assigneeId ? schedule.byDate.get(k) || [] : _tpTodoItemsForDay(day, true).filter(t => !t.done && t.time);
    const busy = [];
    src.forEach(t => { const st = _quickTodoMinutes(t.time); if (st != null) busy.push([st, st + Math.max(_todoDurationMinutes(t) || 30, 15), typeof _todoFormLocation === 'function' ? _todoFormLocation(t) : '']); });
    if (!assigneeId && typeof _tpSharedAccepted === 'function') {
      _tpSharedAccepted().forEach(x => {
        if (x.done || !x.time || _jalaliKey(x.date_jalali) !== k) return;
        const st = _quickTodoMinutes(x.time);
        if (st != null) busy.push([st, st + Math.max(Number(x.duration_min) || 30, 15)]);
      });
    }
    schedule.busy.set(k, busy);
  }
  const busy = schedule.busy.get(k).slice();
  (batch || []).forEach(it => { if (it && it.time && _jalaliKey(it.dateJalali) === k) { const st = _quickTodoMinutes(it.time); if (st != null) busy.push([st, st + (it.durationMin || 30), it.place || '']); } });
  return busy.sort((x, y) => x[0] - y[0]);
}
// شروع‌های ممکن در یک روز (۸ تا ۲۲) برای کاری به مدت dur: اول هر بازه‌ی آزاد + ساعت‌های رُند داخلش
function _tpFreeSlots(day, batch, assigneeId, dur, max, place) {
  const k = _jalaliKey(day);
  const todayK = _jalaliKey(_todayJalaliStr());
  if (k < todayK) return [];
  const need = Math.max(Number(dur) || 30, 15);
  let start = 8 * 60;
  const end = 22 * 60;
  if (k === todayK) { const n = new Date(); start = Math.max(start, Math.ceil((n.getHours() * 60 + n.getMinutes()) / 15) * 15); }
  if (start + need > end) return [];
  const gaps = [];
  let cur = start;
  // آدرس متفاوت: وقت رفت‌وآمد قبل و بعد نوبت دیگر هم پر است (نوبت بیرون از ۸ تا ۲۲ هم حساب می‌شود)
  _tpFreeBusy(day, batch, assigneeId).map(([a, b2, where]) => {
    const travel = _tpTravelNeed(place, where);
    return travel ? [a - travel.need, b2 + travel.need] : [a, b2];
  }).sort((x, y) => x[0] - y[0]).forEach(([a, b2]) => {
    if (b2 <= cur) return;
    if (a - cur >= need) gaps.push([cur, Math.min(a, end)]);
    cur = Math.max(cur, b2);
  });
  if (end - cur >= need) gaps.push([cur, end]);
  const out = [];
  gaps.forEach(([a, b2]) => {
    if (a % 60 && a + need <= b2) out.push(a); // شروع بازه اگر رُند نیست (مثلاً ۱۱:۳۰ بعد از یک جلسه)
    for (let t = Math.ceil(a / 60) * 60; t + need <= b2; t += 60) out.push(t);
  });
  return out.slice(0, max || 12);
}
function _tpFreeBtn(t, day) {
  return `<button type="button" class="tp-free-pick" dir="ltr" data-day="${escapeHtml(day || '')}" onmousedown="event.preventDefault()" onclick="_tpFreePick(this,'${_tpHm(t)}')" title="ساعت ${_tpHm(t)}">${_tpHm(t)}</button>`;
}
function _tpFreeDayLabel(day, short) {
  const k = _jalaliKey(day);
  const t0 = _jalaliKey(_todayJalaliStr());
  const t1 = _jalaliKey(_formatJalali(..._addDays(..._jalaliParse(_todayJalaliStr()), 1)));
  if (k === t0) return 'امروز';
  if (k === t1) return 'فردا';
  const wd = jalaliWeekdayName(day);
  return short ? `${wd} ${fa(_tpTodoCalDayNum(day))}` : `${wd} ${DateService.disp(_formatJalali(..._jalaliParse(day)))}`;
}
// زیر فیلدهای ساعت (جزئیات بیشتر، فرم): یک روز، ساعت‌های رُند
function _tpQuickFreeHtml(dates, batch, assigneeId) {
  const day = (dates || []).find(Boolean);
  if (!day || _jalaliKey(day) < _jalaliKey(_todayJalaliStr())) return '';
  const slots = _tpFreeSlots(day, batch, assigneeId, 30, 10);
  const text = slots.length ? slots.map(t => _tpFreeBtn(t, '')).join(' ') : 'تا ساعت ۲۲ وقت آزادی نمانده';
  return `<div class="tp-quick-free is-relevant"><div class="tp-quick-free-row">🕒 <b>${escapeHtml(_tpFreeDayLabel(day))}</b>: ${text}</div></div>`;
}
// پیش‌نمایش: زبانه‌ی ۷ روز آینده + ساعت‌های آزاد روز انتخابی برای اولین کار متن؛ کلیک ← تاریخ و ساعت همان کار
function _tpQuickFreePickerHtml(live, assigneeId) {
  if (!(live || []).length) return '';
  const multi = live.length > 1;
  const ti = _tpFreeTargetIndex(live);
  const target = live[ti];
  const others = live.filter((_, i) => i !== ti);
  const dur = target.time ? (Number(target.durationMin) || 30) : (_todoDurationMinutes(document.getElementById('todo-duration')?.value || '30') || 30);
  const tp = _jalaliParse(_todayJalaliStr());
  const days = [];
  for (let i = 0; i < 7; i++) days.push(_formatJalali(..._addDays(...tp, i)));
  // کاری که برای بعد از این هفته است، زبانه روز خودش را هم دارد تا انتخاب ساعت روزش را جلو نیندازد.
  const ownKey = _jalaliKey(target.dateJalali);
  if (ownKey > _jalaliKey(days[6])) days.unshift(target.dateJalali);
  const keys = days.map(d => _jalaliKey(d));
  const slotsOf = days.map(d => _tpFreeSlots(d, others, assigneeId, dur, 12, target.place));
  let sel = keys.indexOf(window._tpFreeDay);
  if (sel < 0) sel = keys.indexOf(_jalaliKey(target.dateJalali));
  if (sel < 0) sel = Math.max(0, slotsOf.findIndex(x => x.length));
  const tabs = days.map((d, i) => `<button type="button" class="tp-free-day${i === sel ? ' is-on' : ''}${slotsOf[i].length ? '' : ' is-full'}" onmousedown="event.preventDefault()" onclick="_tpFreeSetDay(${keys[i]})" aria-pressed="${i === sel}"${slotsOf[i].length ? '' : ' title="وقت آزادی نمانده"'}>${escapeHtml(_tpFreeDayLabel(d, true))}</button>`).join('');
  const sl = slotsOf[sel];
  const tasks = multi ? `<div class="tp-free-tasks" role="group" aria-label="کار">${live.map((it, i) => `<button type="button" class="tp-free-task${i === ti ? ' is-on' : ''}" onmousedown="event.preventDefault()" onclick="_tpFreeSetTarget(${Number(it.qIndex) || 0})" aria-pressed="${i === ti}"><span>${escapeHtml(String(it.title || ''))}</span> <small>${it.time ? `<bdi dir="ltr">${escapeHtml(it.time)}</bdi> ✓` : 'بدون ساعت'}</small></button>`).join('')}</div>` : '';
  return `<div class="tp-quick-free is-relevant tp-free2" data-target="${ti}">
    <div class="tp-free-head">🕒 ساعت آزاد <small>${multi ? '(کار را انتخاب کن، بعد روز و ساعتش را بزن)' : '(بزن تا تاریخ و ساعت گذاشته شود)'}</small></div>
    ${tasks}
    <div class="tp-free-days" role="group" aria-label="روز">${tabs}</div>
    <div class="tp-free-slots">${sl.length ? sl.map(t => _tpFreeBtn(t, days[sel])).join('') : '<span class="tp-free-none">این روز تا ساعت ۲۲ وقت آزادی ندارد</span>'}</div>
  </div>`;
}
// کاری که ساعت می‌گیرد: انتخاب کاربر؛ وگرنه اولین کار بدون ساعت
function _tpFreeTargetIndex(live) {
  const chosen = window._tpFreeTarget == null ? -1 : live.findIndex(it => (Number(it.qIndex) || 0) === window._tpFreeTarget);
  return chosen >= 0 ? chosen : Math.max(0, live.findIndex(it => !it.time));
}
function _tpFreeSetTarget(qIndex) {
  window._tpFreeTarget = Number(qIndex);
  window._tpFreeDay = null;
  _updateQuickTodoPreview();
}
function _tpFreeSetDay(key) {
  window._tpFreeDay = Number(key);
  _updateQuickTodoPreview();
}
// کلیک روی بازه‌ی آزاد: زیر فیلد ساعت ← همان فیلد؛ در پیش‌نمایش ← ساعت اولین کارِ همان روز
function _tpFreePick(btn, time) {
  if (!btn || !time) return;
  const fieldBox = btn.closest('#tp-time-free');
  if (fieldBox) {
    const input = fieldBox.previousElementSibling;
    if (input && input.type === 'time') {
      input.value = time;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    fieldBox.remove();
    return;
  }
  const cards = document.querySelectorAll('#todo-quick-preview .todo-quick-hit');
  const card = cards[Number(btn.closest('.tp-free2')?.dataset.target) || 0];
  const key = card ? decodeURIComponent(card.dataset.qk || '') : '';
  if (!key) return;
  const extras = _quickTodoExtrasStore();
  if (cards.length > 1) {
    extras[key] = { ...(extras[key] || {}), time, ...(btn.dataset.day ? { dateJalali: btn.dataset.day } : {}) };
    window._tpFreeTarget = null; // نوبت کار بعدیِ بدون ساعت
    window._tpFreeDay = null;
    _updateQuickTodoPreview();
    return;
  }
  if (extras[key]) { delete extras[key].time; delete extras[key].dateJalali; }
  window._tpQuickPick = { time, date: btn.dataset.day || null };
  if (btn.dataset.day) window._tpFreeDay = _jalaliKey(btn.dataset.day);
  _updateQuickTodoPreview();
}
// ساعت‌های آزاد زیر فیلد ساعت، فقط وقتی کاربر روی آن است
function _tpTimeFocusIn(ev) {
  const el = ev && ev.target;
  if (!el || el.type !== 'time' || !el.closest('#modal-overlay')) return;
  clearTimeout(window._tpTimeFreeHide);
  const sched = document.getElementById('todo-date')?.value || '';
  const date = (el.closest('#todo-form-fields') && _tpQuickFormDate()) || sched || _todayJalaliStr();
  const html = _tpQuickFreeHtml([date], [], document.getElementById('todo-assignee')?.value || '');
  let box = document.getElementById('tp-time-free');
  if (!box) { box = document.createElement('div'); box.id = 'tp-time-free'; }
  box.innerHTML = html;
  el.insertAdjacentElement('afterend', box);
}
function _tpTimeFocusOut(ev) {
  const el = ev && ev.target;
  if (!el || el.type !== 'time') return;
  window._tpTimeFreeHide = setTimeout(() => document.getElementById('tp-time-free')?.remove(), 150);
}
// متن سریع وقتی فرمی انتخاب شده جمع‌وجور می‌شود (با فوکوس باز می‌شود)
function _tpQuickCompactSync() {
  const box = document.querySelector('#modal-overlay .todo-quick-box');
  if (!box) return;
  const d = window._todoFormDraft;
  const empty = !String(document.getElementById('todo-quick')?.value || '').trim();
  box.classList.toggle('is-compact', !!(d && d.form) && empty);
}
// تنظیمات پایین پنجره‌ی کار جدید: گوگل کلندر کنار دکمه‌ها، میان‌برها در راهنمای دکمه‌ها
function _tpTodoModalChrome() {
  const act = document.querySelector('#modal-overlay .modal-actions');
  if (!act) return;
  const g = document.querySelector('#modal-overlay .modal-body .todo-gcal-foot');
  if (g) act.appendChild(g);
  const btns = act.querySelectorAll('.btn');
  if (btns[0]) btns[0].title = 'Ctrl+Enter';
  if (btns[1]) btns[1].title = 'Ctrl+Shift+Enter';
  const ov = document.getElementById('modal-overlay');
  if (ov && !ov._tpTimeBound) {
    ov._tpTimeBound = true;
    ov.addEventListener('focusin', _tpTimeFocusIn);
    ov.addEventListener('focusout', _tpTimeFocusOut);
  }
  const ta = document.getElementById('todo-quick');
  if (ta && !ta._tpCompactBound) {
    ta._tpCompactBound = true;
    ta.addEventListener('input', _tpQuickCompactSync);
  }
  _tpQuickCompactSync();
}

let _tpQuickFormTimer = 0;
function _tpQuickFormInput(ev) {
  const tgt = ev && ev.target;
  if (tgt && tgt.closest && tgt.closest('#todo-ff-link')) return; // چک‌باکس مشتری خودش onchange دارد
  window._tpFormTouched = true;
  if (typeof _todoLinkRefresh === 'function') _todoLinkRefresh();
  _tpQuickFormMarkMissing();
  const el = ev && ev.target;
  const ffId = el && el.getAttribute ? el.getAttribute('data-ff') : null;
  const ffField = ffId != null ? window._todoFormDraft?.form?.fields.find(f => String(f.id) === ffId) : null;
  const ffKind = ffField ? (_quickTodoScheduleFieldKind(ffField) || (_todoFormMaybeDuration(ffField) ? 'duration' : '')) : '';
  if (ffKind) delete document.getElementById('todo-duration')?.dataset.quickTodoManual; // آخرین انتخاب: فرم
  if (ffKind || (ffField && ffField.type === 'time')) _todoFormSyncDuration(ffKind || 'start');
  // فقط تاریخ/ساعت/مدت فرم روی زمان کار اثر دارد؛ وقتی فیلد خالی است صبر کن تا کاربر دوباره بنویسد
  if (!el || !el.getAttribute || !(ffKind || ffField?.type === 'location' || el.getAttribute('data-ff-sched')) || (ffField?.type !== 'location' && !String(el.value || '').trim())) return;
  clearTimeout(_tpQuickFormTimer);
  _tpQuickFormTimer = setTimeout(() => _updateQuickTodoPreview(), 250);
}
// زیر فرم: مدتی که از فرم فهمیده شد، پیش از ذخیره دیده شود (قبلاً نامفهوم بی‌صدا ۳۰ دقیقه می‌شد)
function _todoFormDurationNote(box) {
  let note = document.getElementById('tp-ff-duration-note');
  const form = window._todoFormDraft?.form;
  const values = form ? _todoFormReadDom().values : {};
  const filled = form ? form.fields.filter(f => values[f.id] && (_quickTodoScheduleFieldKind(f) === 'duration' || _todoFormMaybeDuration(f))) : [];
  const min = filled.map(f => _todoFormFieldMinutes(f, values[f.id])).find(Boolean) || 0;
  const unclear = !min && filled.find(f => _quickTodoScheduleFieldKind(f) === 'duration');
  if (!min && !unclear) { if (note) note.remove(); return; }
  if (!note) {
    note = document.createElement('div');
    note.id = 'tp-ff-duration-note';
    note.style.cssText = 'margin-top:6px;font-size:12px;line-height:1.8';
    box.parentNode.insertBefore(note, box.nextSibling);
  }
  note.style.color = min ? 'var(--text2)' : 'var(--red)';
  note.textContent = min ? '⏱ مدت کار: ' + _todoDurationLabel(min) : '⏱ مدت کار فهمیده نشد؛ مثلاً بنویس: ۶۰ دقیقه';
}
function _tpQuickFormMarkMissing() {
  const box = document.getElementById('todo-form-fields');
  if (!box) return;
  _todoFormDurationNote(box);
  const d = window._todoFormDraft;
  const fields = (d && d.form && d.form.fields) || [];
  const active = window._tpFormTouched || String(document.getElementById('todo-quick')?.value || '').trim();
  const req = new Map(fields.filter(f => f.required).map(f => [String(f.id), f.label]));
  const missing = [];
  box.querySelectorAll('.todo-ff').forEach(el => {
    const id = el.getAttribute('data-ff');
    const miss = !!(active && req.has(id) && !String(el.value || '').trim());
    el.classList.toggle('tp-ff-missing', miss);
    if (miss) missing.push(req.get(id));
  });
  let note = document.getElementById('tp-ff-missing-note');
  if (!note && box.parentNode) {
    note = document.createElement('div');
    note.id = 'tp-ff-missing-note';
    note.className = 'tp-ff-missing-note';
    box.parentNode.insertBefore(note, box.nextSibling);
  }
  if (note) {
    note.textContent = missing.length ? '⚠️ هنوز خالی: ' + missing.join('، ') + ' — ذخیره ممکن است؛ اگر کامل نشود، شب قبل از انجام کار (ساعت ۲۰) یادآوری می‌آید.' : '';
    note.style.display = missing.length ? '' : 'none';
  }
}

function _tpBindTodoModalKeys() {
  // یک بار روی document: فوکوس ممکن است بعد از انتخاب از تقویم روی body باشد
  if (window._tpTodoKeysBound) return;
  window._tpTodoKeysBound = true;
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!document.getElementById('todo-quick')) return;
      e.stopPropagation();
      if (e.shiftKey) _tpSaveTodoAndNext(); else saveTodo();
      return;
    }
    // Esc پنجره‌ی «کار جدید» را می‌بندد؛ اگر چیزی نوشته شده، Esc دوم لازم است تا متن از دست نرود
    if (e.key === 'Escape' && !e.isComposing && document.querySelector('#modal-overlay.tp-new-todo')) {
      if (typeof activeDatePicker !== 'undefined' && activeDatePicker) return;
      if (window._tpMention && window._tpMention.open) { e.preventDefault(); e.stopPropagation(); _tpMentionClose(); return; }
      if (window._tpSuggest && window._tpSuggest.open) { e.preventDefault(); e.stopPropagation(); _tpSuggestClose(); return; }
      const qh = document.getElementById('tp-qhelp');
      if (qh && !qh.hidden) { e.preventDefault(); e.stopPropagation(); _tpQuickHelpToggle(false); return; }
      e.preventDefault();
      e.stopPropagation();
      const dirty = String(document.getElementById('todo-quick')?.value || '').trim() || window._tpFormTouched || String(document.getElementById('todo-note')?.value || '').trim();
      const now = Date.now();
      if (dirty && !(window._tpEscArmedAt && now - window._tpEscArmedAt < 1800)) {
        window._tpEscArmedAt = now;
        showToast('برای بستن بدون ذخیره، دوباره Esc بزن', 'info');
        return;
      }
      window._tpEscArmedAt = 0;
      closeModal();
    }
  }, true);
}
async function _tpSaveTodoAndNext() {
  const before = (_db.todos || []).length;
  const date = _quickTodoScheduleDefault('date');
  await saveTodo();
  if ((_db.todos || []).length > before) {
    setTimeout(() => {
      openAddTodo(date);
      setTimeout(() => document.getElementById('todo-quick')?.focus(), 120);
    }, 150);
  }
}

// تاریخِ واردشده در فرم کار (برای ساعت‌های آزاد وقتی متن سریع خالی است)
function _tpQuickFormDate() {
  const el = document.querySelector('#todo-form-fields .todo-ff[data-ff-sched="date"]');
  return el ? _todoFormNormDate(el.value) : '';
}


// عنوان کار وقتی فقط فرم پر شده: نام فرد، وگرنه نام فرم
function _tpTitleFromForm() {
  const d = window._todoFormDraft;
  if (!d || !d.form || !document.getElementById('todo-form-block')) return '';
  const read = _todoFormReadDom().values;
  const fields = d.form.fields || [];
  const nameField = fields.find(f => /نام/.test(String(f.label || '')) && (f.type === 'text' || !f.type));
  const name = nameField ? String(read[String(nameField.id)] || '').trim() : '';
  if (name) return name;
  const anyFilled = fields.some(f => String(read[String(f.id)] || '').trim());
  return anyFilled ? String(d.form.name || '').trim() : '';
}
// «به تمرکز امروز» برای کارِ تکی (بدون متن سریع)
function _tpApplyFocusToSingleTodo() {
  if (!window._tpQuickFocus) return;
  const sel = document.getElementById('todo-main-today-rank');
  if (!sel || _parseMainTodayRank(sel.value) > 0) return;
  const date = document.getElementById('todo-date')?.value || '';
  if (_jalaliKey(date) !== _jalaliToday()) return;
  const free = _tpQuickFocusRankList();
  if (free.length) sel.value = String(free[0]);
}

// انتخاب فیلدهای فرم که زیر عنوان کار در فهرست کارها دیده شوند (روی نسخه‌ی فرمِ همین کار ذخیره می‌شود)
function _tpFormEyeHtml(f) {
  const on = _todoFormFieldInList(f);
  return `<button type="button" class="tp-ff-eye${on ? ' is-on' : ''}" data-eye="${escapeHtml(String(f.id))}" onclick="event.preventDefault();event.stopPropagation();_tpToggleFormListField('${escapeHtml(String(f.id))}')" title="${on ? 'در فهرست کارها دیده می‌شود؛ برای پنهان کردن بزن' : 'در فهرست کارها دیده نمی‌شود؛ برای نمایش بزن'}" aria-pressed="${on ? 'true' : 'false'}">👁 لیست</button>`;
}
function _tpToggleFormListField(id) {
  const d = window._todoFormDraft;
  const f = d && d.form && (d.form.fields || []).find(x => String(x.id) === String(id));
  if (!f) return;
  f.in_list = !_todoFormFieldInList(f);
  const btn = document.querySelector('#todo-form-fields .tp-ff-eye[data-eye="' + String(id).replace(/"/g, '') + '"]');
  if (btn) {
    btn.classList.toggle('is-on', f.in_list);
    btn.setAttribute('aria-pressed', f.in_list ? 'true' : 'false');
    btn.title = f.in_list ? 'در فهرست کارها دیده می‌شود؛ برای پنهان کردن بزن' : 'در فهرست کارها دیده نمی‌شود؛ برای نمایش بزن';
  }
}


// ═══ فیلدهای فرم روی کارت کار: همه‌ی موارد «در لیست» به‌صورت چیپ (۱۴۰۵/۰۹/۱۲) ═══
function _tpTodoMoneyText(v) {
  const digits = String(_todoFormDigits(v)).replace(/[,\s٬]/g, '');
  if (!/^\d+$/.test(digits)) return v;
  return fa(Number(digits).toLocaleString('en-US').replace(/,/g, '٬'));
}
function _tpTodoFormChipsHtml(t) {
  const items = typeof _todoFormListItems === 'function' ? _todoFormListItems(t) : [];
  if (!items.length) return '';
  const chips = items.map(it => {
    const isMoney = it.type === 'number' && /مبلغ|بیعانه|قیمت|هزینه|پرداخت|مانده/.test(it.label);
    if (it.type === 'phone') {
      const tel = String(_todoFormDigits(it.value)).replace(/[^\d+]/g, '');
      return `<a class="tp-fchip is-phone" href="tel:${escapeHtml(tel)}" onclick="event.stopPropagation()" title="${escapeHtml(it.label)}" dir="ltr">📞 ${escapeHtml(it.value)}</a>`;
    }
    if (it.type === 'location') {
      const loc = _tpSplitLoc(it.value);
      const url = _tpTodoMapUrl(t, it.value);
      const label = loc.text || 'لوکیشن روی نقشه';
      const tip = loc.url ? 'باز کردن لوکیشن ثبت‌شده' : 'جستجو روی نقشه: ' + _tpTodoMapQuery(t, loc.text);
      return `<a class="tp-fchip is-map${loc.url ? ' has-pin' : ''}" href="${escapeHtml(url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="${escapeHtml(tip)}">📍 ${escapeHtml(label)}${loc.url ? '<b>نقشه</b>' : ''}</a>`;
    }
    if (isMoney) return `<span class="tp-fchip is-money" title="${escapeHtml(it.label)}"><i>${escapeHtml(it.label)}</i> ${_tpTodoMoneyText(it.value)}</span>`;
    const text = it.label ? `<i>${escapeHtml(it.label)}</i> ${escapeHtml(it.value)}` : escapeHtml(it.value);
    return `<span class="tp-fchip" title="${escapeHtml((it.label ? it.label + ': ' : '') + it.value)}">${text}</span>`;
  }).join('');
  return `<div class="tp-fchips">${chips}</div>`;
}

// آدرس + شهرِ همان فرم → جستجو در نقشه. اگر خود آدرس لینک نقشه باشد همان باز می‌شود.
// مقدار فیلد آدرس می‌تواند «آدرس متنی + لینک نقشه» باشد
function _tpSplitLoc(value) {
  const v = String(value || '').trim();
  const m = v.match(/https?:\/\/\S+/i);
  const url = m ? m[0] : '';
  const text = (url ? v.replace(url, '') : v).replace(/\s{2,}/g, ' ').replace(/^[\s،,|\-–]+|[\s،,|\-–]+$/g, '').trim();
  return { text, url };
}
async function _tpPasteMapLink(inputId) {
  const el = document.getElementById(inputId);
  if (!el) return;
  let clip = '';
  try { clip = await navigator.clipboard.readText(); } catch (e) {}
  if (!clip) clip = await tpPrompt('لینک لوکیشن (از نشان، بلد یا گوگل‌مپ) را اینجا بچسبان:') || '';
  const m = String(clip).match(/https?:\/\/\S+/i);
  if (!m) { showToast('لینکی پیدا نشد؛ اول در نشان یا گوگل‌مپ «اشتراک‌گذاری ← کپی لینک» را بزن', 'error'); return; }
  const cur = _tpSplitLoc(el.value);
  el.value = (cur.text ? cur.text + ' ' : '') + m[0];
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  showToast('لینک لوکیشن اضافه شد ✓', 'success');
}
function _tpTodoMapQuery(t, address) {
  const addr = _tpSplitLoc(address).text;
  const cityF = ((t && t.form && t.form.fields) || []).find(f => (f.type === 'text' || !f.type) && /شهر/.test(String(f.label || '')));
  const city = cityF ? _todoFormValue(t, cityF.id).trim() : '';
  return city && !addr.includes(city) ? `${addr}، ${city}` : addr;
}
function _tpTodoMapUrl(t, address) {
  const loc = _tpSplitLoc(address);
  if (loc.url) return loc.url;
  const addr = loc.text;
  const q = encodeURIComponent(_tpTodoMapQuery(t, addr));
  // اندروید: geo: تا کاربر بین گوگل‌مپ، نشان و بلد انتخاب کند؛ بقیه: گوگل‌مپ
  const android = /Android/i.test((typeof navigator !== 'undefined' && navigator.userAgent) || '');
  return android ? `geo:0,0?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`;
}

// ── کار مشترک بین حساب‌ها، مرحله ۱ (۱۴۰۵/۰۹/۱۲) ─────────────────────────────
// سازنده از منوی ⋮ کار، همکار را با شماره یا ایمیل تأییدشده دعوت می‌کند. کار کپی نمی‌شود: سرور
// (/api/shared-tasks) یک تصویر از عنوان، روز و ساعت نگه می‌دارد. همکار دعوت را در فهرست کارهای
// خودش می‌بیند، می‌پذیرد و از آن به بعد کار در روز خودش نشان داده می‌شود؛ تیک او جدا از سازنده است.
const _tpShared = { incoming: [], mine: [], contacts: [], at: 0, loading: null, pushTimer: null, pushed: {} };
function _tpSharedEnabled() {
  return !!(typeof _sbUser !== 'undefined' && _sbUser?.id && _sbSession?.token)
    && !(typeof _isTeamGuest === 'function' && _isTeamGuest());
}
function _tpSharedWs() {
  try { return encodeURIComponent(_currentAccountId() || 'default'); } catch (e) { return 'default'; }
}
async function _tpSharedRefresh(force) {
  if (!_tpSharedEnabled()) return false;
  if (!force && Date.now() - _tpShared.at < 60000) return false;
  if (_tpShared.loading) return _tpShared.loading;
  _tpShared.at = Date.now();
  _tpShared.loading = (async () => {
    try {
      const [a, b] = await Promise.all([
        _apiFetch('/api/shared-tasks/incoming'),
        _apiFetch('/api/shared-tasks/mine?workspace=' + _tpSharedWs()),
      ]);
      if (!a.ok || !b.ok) return false;
      const incoming = (await a.json()).items || [];
      const mineBody = await b.json();
      const mine = mineBody.tasks || [];
      _tpShared.delivery = mineBody.delivery || {};
      const before = JSON.stringify([_tpShared.incoming, _tpShared.mine]);
      _tpShared.incoming = incoming;
      _invalidateQuickTodoSchedule();
      _tpShared.mine = mine;
      _tpSharedOwnerSyncSoon();
      if (typeof _tpSharedSummaryFromLists === 'function') _tpSharedSummaryFromLists(incoming, mine);
      return before !== JSON.stringify([incoming, mine]);
    } catch (e) {
      return false;
    } finally {
      _tpShared.loading = null;
    }
  })();
  return _tpShared.loading;
}
function _tpSharedKick(force) {
  _tpSharedRefresh(force).then(changed => {
    if (changed && currentPage === 'todolist') _refreshUiAfterServerLoad(true);
  });
}
function _tpSharedTaskForTodo(t) {
  return t && t.id != null ? _tpShared.mine.find(x => String(x.todo_id) === String(t.id)) || null : null;
}
function _tpSharedSnapshot(t) {
  const date = _todoScheduledDate(t) || t.date_jalali || '';
  return {
    title: String(t.title || '').trim(),
    note: String(t.note || ''),
    date_jalali: date ? _tpSharedLatinDate(date) : '',
    time: t.time || '',
    duration_min: Number(_todoDurationMinutes(t) || 0),
    done: !!t.done,
  };
}
function _tpSharedLatinDate(d) {
  const k = _jalaliKey(d);
  if (!k) return '';
  const y = Math.floor(k / 10000), m = Math.floor(k / 100) % 100, day = k % 100;
  return `${y}/${String(m).padStart(2, '0')}/${String(day).padStart(2, '0')}`;
}
// تغییرات سازنده (روز، ساعت، عنوان، تیک) از هر مسیری که آمده باشد بعد از رندر به سرور می‌رود.
function _tpSharedOwnerSyncSoon() {
  if (!_tpSharedEnabled() || !_tpShared.mine.length) return;
  clearTimeout(_tpShared.pushTimer);
  _tpShared.pushTimer = setTimeout(_tpSharedOwnerSync, 1500);
}
async function _tpSharedOwnerSync() {
  const todos = Array.isArray(_db?.todos) ? _db.todos : [];
  const deleted = new Set(Array.isArray(_db?._deletedTodoIds) ? _db._deletedTodoIds.map(String) : []);
  for (const task of _tpShared.mine) {
    const id = String(task.todo_id);
    if (deleted.has(id)) {
      try { await _apiFetch('/api/shared-tasks/' + encodeURIComponent(task.id) + '/cancel', { method: 'POST', body: '{}' }); } catch (e) {}
      _tpShared.mine = _tpShared.mine.filter(x => x !== task);
      continue;
    }
    const t = todos.find(x => String(x.id) === id);
    if (!t) continue;
    const snap = _tpSharedSnapshot(t);
    if (!snap.title) continue;
    const same = snap.title === task.title && snap.note === (task.note || '') && snap.date_jalali === (task.date_jalali || '')
      && snap.time === (task.time || '') && snap.duration_min === Number(task.duration_min || 0) && snap.done === !!task.owner_done;
    if (same) continue;
    try {
      const res = await _apiFetch('/api/shared-tasks', { method: 'POST', body: JSON.stringify({ workspace: decodeURIComponent(_tpSharedWs()), todo_id: id, owner_name: _tpSharedOwnerName(), ...snap }) });
      if (res.ok) Object.assign(task, (await res.json()).task || {});
    } catch (e) { /* offline: next render retries */ }
  }
}
function _tpSharedOwnerName() {
  return (typeof META === 'object' && META?.appTitle && META.appTitle !== 'TeamPulse' ? META.appTitle : '')
    || _sbUser?.name || (_sbUser?.email ? _sbUser.email.split('@')[0] : '');
}

// نشان «👥» روی کارت سازنده.
function _tpSharedBadgeHtml(t) {
  const task = _tpSharedTaskForTodo(t);
  if (!task || !task.members?.length) return '';
  const acc = task.members.filter(m => m.status === 'accepted').length;
  const done = task.members.filter(m => m.done).length;
  const title = task.members.map(m => (m.name || m.target) + ': ' + _tpSharedStatusLabel(m)).join('، ');
  const chat = task.message_count || acc
    ? `<span class="tp-shared-badge${task.unread_count ? ' has-unread' : ''}" onclick="event.stopPropagation();_tpSharedOpenThread('${_tpSharedIdArg(task.id)}')">💬${task.message_count ? ' ' + fa(task.message_count) : ''}${task.unread_count ? ' · ' + fa(task.unread_count) + ' تازه' : ''}</span>` : '';
  return `<span class="tp-shared-badge" title="${escapeHtml(title)}" onclick="event.stopPropagation();_tpOpenShareTodo('${_tpSharedIdArg(t.id)}')">👥 ${fa(acc)}/${fa(task.members.length)}${done ? ' · ✓' + fa(done) : ''}</span>${chat}`;
}
function _tpSharedIdArg(id) {
  return String(id ?? '').replace(/[^A-Za-z0-9_-]/g, '');
}
function _tpSharedStatusLabel(m) {
  if (m.done) return '✓ انجام داد';
  return { pending: 'در انتظار پاسخ', accepted: 'پذیرفت', maybe: 'شاید', declined: 'رد کرد' }[m.status] || m.status;
}

// بخش «کارهای مشترک» در فهرست کارها: دعوت‌های تازه + کارهای پذیرفته‌شده‌ی همین روز.
function _tpSharedTasksHtml(day) {
  if (!_tpSharedEnabled()) return '';
  setTimeout(() => _tpSharedKick(false), 0);
  _tpSharedOwnerSyncSoon();
  const k = _jalaliKey(day);
  const pending = _tpShared.incoming.filter(x => x.status === 'pending' && !x.cancelled);
  const items = (typeof _tpTodoCat === 'undefined' || _tpTodoCat === 'all') ? _tpShared.incoming.filter(x => (x.status === 'accepted' || x.status === 'maybe')
    && (x.date_jalali ? _jalaliKey(x.date_jalali) === k : _jalaliKey(_todayJalaliStr()) === k)) : [];
  if (!pending.length && !items.length) return '';
  let h = '<div class="tp-shared-wrap">';
  if (pending.length) {
    h += `<div class="tp-shared-head">📨 دعوت به کار مشترک <span>${fa(pending.length)}</span></div>`;
    h += pending.map(x => `<div class="tp-shared-card is-invite">
      <div class="tp-shared-main">
        <div class="tp-shared-title">${escapeHtml(x.title)}</div>
        <div class="tp-shared-meta">از <b>${escapeHtml(x.owner_name || 'یک همکار')}</b> · ${_tpSharedWhenHtml(x)}</div>
        ${x.note ? `<div class="tp-shared-note">${escapeHtml(x.note.slice(0, 120))}</div>` : ''}
      </div>
      <div class="tp-shared-actions">
        <button type="button" class="btn btn-primary btn-sm" onclick="_tpSharedRespond('${x.id}','accepted')">پذیرفتن</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="_tpSharedRespond('${x.id}','maybe')">شاید</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="_tpSharedRespond('${x.id}','declined')">رد</button>
      </div>
    </div>`).join('');
  }
  if (items.length) {
    h += `<div class="tp-shared-head">👥 کارهای مشترک این روز</div>`;
    h += items.map(x => `<div class="tp-shared-card${x.done ? ' is-done' : ''}${x.cancelled ? ' is-cancelled' : ''}">
      <button type="button" class="tp-shared-check" ${x.cancelled ? 'disabled' : ''} onclick="_tpSharedToggleDone('${x.id}',${x.done ? 'false' : 'true'})" aria-label="انجام شد">${x.done ? '✓' : ''}</button>
      <div class="tp-shared-main">
        <div class="tp-shared-title">${escapeHtml(x.title)}${x.cancelled ? ' <small>لغو شد</small>' : ''}${x.status === 'maybe' ? ' <small>شاید</small>' : ''}</div>
        <div class="tp-shared-meta">با <b>${escapeHtml(x.owner_name || 'همکار')}</b>${x.accepted_count > 1 ? ' و ' + fa(x.accepted_count - 1) + ' نفر دیگر' : ''} · ${_tpSharedWhenHtml(x)}${x.owner_done ? ' · سازنده انجام داد' : ''}</div>
      </div>
      ${_tpSharedChatBtnHtml(x.task_id, x.message_count, x.unread_count)}
      ${x.time && !x.cancelled && !x.done ? `<button type="button" class="tp-shared-bell${(x.remind_mins || []).length ? '' : ' is-off'}" onclick="_tpSharedOpenReminders('${x.id}')" title="یادآوری" aria-label="یادآوری">🔔 ${_tpSharedRemindShort(x.remind_mins)}</button>` : ''}
    </div>`).join('');
  }
  return h + '</div>';
}
// کارهای مشترکِ پذیرفته‌شده‌ی دارای روز (برای تقویم، نوار هفته، پیشرفت و ساعت‌های آزاد).
function _tpSharedAccepted() {
  if (!_tpSharedEnabled()) return [];
  return _tpShared.incoming.filter(x => (x.status === 'accepted' || x.status === 'maybe') && !x.cancelled && x.date_jalali && _jalaliKey(x.date_jalali));
}
function _tpSharedDayStats(day) {
  if (typeof _tpTodoCat !== 'undefined' && _tpTodoCat !== 'all') return { total: 0, done: 0 };
  const k = _jalaliKey(day);
  const list = _tpSharedAccepted().filter(x => _jalaliKey(x.date_jalali) === k);
  return { total: list.length, done: list.filter(x => x.done).length };
}
function _tpSharedDayCount(day) {
  if (!_tpSharedEnabled()) return 0;
  const k = _jalaliKey(day);
  return _tpShared.incoming.filter(x => (x.status === 'accepted' || x.status === 'maybe') && x.date_jalali && _jalaliKey(x.date_jalali) === k).length;
}
// ── پیام کوتاه روی کار مشترک (مرحله ۶) ──
function _tpSharedChatBtnHtml(taskId, count, unread) {
  if (!taskId) return '';
  return `<button type="button" class="tp-shared-bell tp-shared-chat${unread ? ' has-unread' : ''}" onclick="_tpSharedOpenThread('${_tpSharedIdArg(taskId)}')" aria-label="پیام‌ها">💬${count ? ' ' + fa(count) : ''}${unread ? `<i>${fa(unread)}</i>` : ''}</button>`;
}
const _TP_SHARED_QUICK_MSGS = ['دیرتر می‌رسم', 'رسیدم', 'لوازم با من', 'تمام شد ✓'];
async function _tpSharedOpenThread(taskId) {
  let data;
  try {
    const res = await _apiFetch('/api/shared-tasks/tasks/' + encodeURIComponent(taskId) + '/messages');
    data = await _readApiJson(res);
    if (!res.ok) throw new Error(data.message || 'پیام‌ها باز نشد');
  } catch (e) { return showToast(e.message || 'پیام‌ها باز نشد', 'error'); }
  // شمارش «تازه» همان لحظه صفر شود.
  _tpShared.mine.forEach(x => { if (x.id === taskId) x.unread_count = 0; });
  _tpShared.incoming.forEach(x => { if (x.task_id === taskId) x.unread_count = 0; });
  window._tpSharedThreadId = taskId;
  if (typeof _tpSharedSummaryFromLists === 'function') _tpSharedSummaryFromLists(_tpShared.incoming, _tpShared.mine);
  const msgs = (data.messages || []).map(m => `<div class="tp-msg${m.mine ? ' is-mine' : ''}">
      ${m.mine ? '' : `<div class="tp-msg-author">${escapeHtml(m.author || 'همکار')}${m.is_owner ? ' <small>سازنده</small>' : ''}</div>`}
      <div class="tp-msg-body">${escapeHtml(m.body).replace(/\n/g, '<br>')}</div>
      <div class="tp-msg-time">${_tpSharedMsgTime(m.created_at)}${m.mine ? ` · <button type="button" class="tp-msg-del" onclick="_tpSharedDeleteMsg('${_tpSharedIdArg(taskId)}','${_tpSharedIdArg(m.id)}')">حذف</button>` : ''}</div>
    </div>`).join('') || '<div class="tp-share-empty">هنوز پیامی نیست. هماهنگی‌های کوچک را همین‌جا بنویس؛ بقیه نوتیفیکیشن می‌گیرند.</div>';
  openModal('💬 ' + escapeHtml(data.title || 'کار مشترک'), `
    <div class="tp-msg-list" id="tp-msg-list">${msgs}</div>
    ${data.cancelled ? '<div class="tp-share-hint">این کار لغو شده و پیام تازه نمی‌شود فرستاد.</div>' : `
    <div class="tp-msg-quick">${_TP_SHARED_QUICK_MSGS.map((q, i) => `<button type="button" onclick="_tpSharedQuickMsg(${i})">${escapeHtml(q)}</button>`).join('')}</div>
    <div class="tp-msg-compose">
      <textarea class="form-input" id="tp-msg-input" rows="2" maxlength="500" placeholder="پیام کوتاه…"></textarea>
      <button type="button" class="btn btn-primary" onclick="_tpSharedSendMsg()">ارسال</button>
    </div>`}
  `, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
  setTimeout(() => { const l = document.getElementById('tp-msg-list'); if (l) l.scrollTop = l.scrollHeight; }, 30);
  _tpTodoRerender();
}
function _tpSharedMsgTime(at) {
  const d = new Date(String(at || '').replace(' ', 'T') + 'Z');
  if (isNaN(d)) return '';
  const hm = d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' });
  const sameDay = new Date().toDateString() === d.toDateString();
  return sameDay ? hm : `${d.toLocaleDateString('fa-IR', { month: 'short', day: 'numeric', timeZone: 'Asia/Tehran' })} ${hm}`;
}
function _tpSharedQuickMsg(i) {
  const el = document.getElementById('tp-msg-input');
  if (el) { el.value = _TP_SHARED_QUICK_MSGS[i] || ''; _tpSharedSendMsg(); }
}
async function _tpSharedSendMsg() {
  const taskId = window._tpSharedThreadId;
  const el = document.getElementById('tp-msg-input');
  const body = String(el?.value || '').trim();
  if (!taskId || !body) return;
  if (el) el.disabled = true;
  try {
    const res = await _apiFetch('/api/shared-tasks/tasks/' + encodeURIComponent(taskId) + '/messages', { method: 'POST', body: JSON.stringify({ body }) });
    const data = await _readApiJson(res);
    if (!res.ok) throw new Error(data.message || 'ارسال نشد');
    _tpShared.mine.forEach(x => { if (x.id === taskId) x.message_count = (x.message_count || 0) + 1; });
    _tpShared.incoming.forEach(x => { if (x.task_id === taskId) x.message_count = (x.message_count || 0) + 1; });
    await _tpSharedOpenThread(taskId);
  } catch (e) {
    if (el) el.disabled = false;
    showToast(e.message || 'ارسال نشد', 'error');
  }
}
async function _tpSharedDeleteMsg(taskId, msgId) {
  try {
    const res = await _apiFetch('/api/shared-tasks/tasks/' + encodeURIComponent(taskId) + '/messages/' + encodeURIComponent(msgId), { method: 'DELETE' });
    if (!res.ok) throw new Error();
    _tpShared.mine.forEach(x => { if (x.id === taskId) x.message_count = Math.max(0, (x.message_count || 1) - 1); });
    _tpShared.incoming.forEach(x => { if (x.task_id === taskId) x.message_count = Math.max(0, (x.message_count || 1) - 1); });
    await _tpSharedOpenThread(taskId);
  } catch (e) { showToast('حذف نشد', 'error'); }
}

// یادآوری همکار (مرحله ۲): هر همکار زمان‌های خودش را دارد؛ سرور push می‌فرستد.
const _TP_SHARED_REMIND_CHOICES = [[10, '۱۰ دقیقه قبل'], [15, '۱۵ دقیقه قبل'], [30, '۳۰ دقیقه قبل'], [60, '۱ ساعت قبل'],
  [120, '۲ ساعت قبل'], [180, '۳ ساعت قبل'], [1440, '۱ روز قبل'], [2880, '۲ روز قبل']];
function _tpSharedRemindShort(mins) {
  const list = (mins || []).slice().sort((a, b) => a - b);
  if (!list.length) return 'خاموش';
  if (list.length > 1) return fa(list.length) + ' یادآوری';
  const label = (_TP_SHARED_REMIND_CHOICES.find(([m]) => m === list[0]) || [0, ''])[1];
  return label || fa(list[0]) + ' دقیقه قبل';
}
function _tpSharedOpenReminders(memberId) {
  const x = _tpShared.incoming.find(i => i.id === memberId);
  if (!x) return;
  const on = new Set(x.remind_mins || []);
  openModal('🔔 یادآوری کار مشترک', `
    <div class="tp-share-task"><b>${escapeHtml(x.title)}</b><div>${_tpSharedWhenHtml(x)}</div></div>
    <div class="tp-share-hint">تا ۳ زمان انتخاب کن. یادآوری به همین حساب (گوشی و لپ‌تاپی که نوتیفیکیشن را روشن کرده) می‌آید و به سازنده ربطی ندارد.</div>
    <div class="tp-remind-grid">${_TP_SHARED_REMIND_CHOICES.map(([m, label]) =>
      `<label class="tp-remind-opt"><input type="checkbox" class="tp-remind-cb" value="${m}" ${on.has(m) ? 'checked' : ''}> ${label}</label>`).join('')}</div>
  `, [
    { label: 'ذخیره', cls: 'btn-primary', action: `_tpSharedSaveReminders('${memberId}')` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}
async function _tpSharedSaveReminders(memberId) {
  const mins = [...document.querySelectorAll('.tp-remind-cb:checked')].map(el => Number(el.value));
  if (mins.length > 3) return showToast('حداکثر ۳ یادآوری', 'error');
  try {
    const res = await _apiFetch('/api/shared-tasks/incoming/' + encodeURIComponent(memberId) + '/reminders', { method: 'POST', body: JSON.stringify({ mins }) });
    const data = await _readApiJson(res);
    if (!res.ok) throw new Error(data.message || 'ذخیره نشد');
    const x = _tpShared.incoming.find(i => i.id === memberId);
    if (x) x.remind_mins = data.remind_mins || mins;
    closeModal();
    showToast(mins.length ? 'یادآوری ذخیره شد ✓' : 'یادآوری خاموش شد', 'success');
    _tpTodoRerender();
  } catch (e) { showToast(e.message || 'ذخیره نشد', 'error'); }
}
function _tpSharedWhenHtml(x) {
  const parts = [];
  if (x.date_jalali) parts.push(`${escapeHtml(jalaliWeekdayName(x.date_jalali) || '')} ${fa(DateService.disp(x.date_jalali))}`);
  if (x.time) {
    let end = '';
    try { end = x.duration_min ? _todoEndTime(x.time, x.duration_min) : ''; } catch (e) {}
    parts.push(`<span dir="ltr">${fa(x.time)}${end ? '–' + fa(end) : ''}</span>`);
  }
  return parts.join(' · ') || 'بدون تاریخ';
}
async function _tpSharedRespond(memberId, status) {
  try {
    const res = await _apiFetch('/api/shared-tasks/incoming/' + encodeURIComponent(memberId) + '/respond', { method: 'POST', body: JSON.stringify({ status }) });
    const data = await _readApiJson(res);
    if (!res.ok) throw new Error(data.message || 'ثبت نشد');
    showToast(status === 'accepted' ? 'کار به فهرست کارهایت اضافه شد ✓ یادآوری: ۲ ساعت قبل (با 🔔 عوضش کن)' : status === 'maybe' ? 'ثبت شد: شاید' : 'دعوت رد شد', 'success');
    const item = data.item;
    if (status === 'accepted' && item?.date_jalali && typeof _tpTodoSelectDay === 'function') _tpTodoSelectDay(item.date_jalali);
  } catch (e) { showToast(e.message || 'ثبت نشد', 'error'); }
  await _tpSharedRefresh(true);
  _tpTodoRerender();
}
async function _tpSharedToggleDone(memberId, done) {
  const x = _tpShared.incoming.find(i => i.id === memberId);
  if (x) { x.done = done; _invalidateQuickTodoSchedule(); _tpTodoRerender(); }
  try {
    const res = await _apiFetch('/api/shared-tasks/incoming/' + encodeURIComponent(memberId) + '/done', { method: 'POST', body: JSON.stringify({ done }) });
    if (!res.ok) throw new Error();
  } catch (e) {
    if (x) { x.done = !done; _invalidateQuickTodoSchedule(); _tpTodoRerender(); }
    showToast('ذخیره نشد؛ اتصال را بررسی کن', 'error');
  }
}

// پنجره‌ی «دعوت همکار» برای سازنده.
async function _tpOpenShareTodo(todoId) {
  const t = (_db.todos || []).find(x => String(x.id) === String(todoId));
  if (!t) return showToast('کار پیدا نشد', 'error');
  if (!_tpSharedEnabled()) return showToast('برای دعوت همکار باید با حساب خودت وارد شده باشی', 'error');
  if (t.repeat && t.repeat !== 'none') return showToast('فعلاً فقط کارهای یک‌باره را می‌شود مشترک کرد', 'error');
  await Promise.all([_tpSharedRefresh(true), _tpSharedLoadContacts()]);
  _tpShareModal(t);
}
async function _tpSharedLoadContacts() {
  try {
    const res = await _apiFetch('/api/shared-tasks/contacts');
    if (res.ok) _tpShared.contacts = (await res.json()).contacts || [];
  } catch (e) { /* offline: بدون پیشنهاد */ }
}
// همکاران اخیر: دعوت با یک لمس (مرحله ۵). کسی که همین الان عضو این کار است نشان داده نمی‌شود.
function _tpShareContactsHtml(t, task) {
  const members = task?.members || [];
  const taken = new Set(members.map(m => String(m.name || '') + '|' + String(m.target || '')));
  const names = new Set(members.map(m => m.name).filter(Boolean));
  const list = (_tpShared.contacts || []).filter(c => !names.has(c.name) && !taken.has(c.name + '|' + c.target)).slice(0, 12);
  if (!list.length) return '';
  return `<div class="tp-share-list-head">همکاران اخیر</div>
    <div class="tp-share-contacts">${list.map(c => `<button type="button" class="tp-share-contact" onclick="_tpShareInviteContact('${_tpSharedIdArg(t.id)}','${_tpSharedIdArg(c.account_id)}')" title="${escapeHtml(c.target || '')}">
      <span class="tp-share-avatar">${escapeHtml((c.name || '؟').trim().charAt(0))}</span><span>${escapeHtml(c.name)}</span><b>+</b></button>`).join('')}</div>`;
}
async function _tpShareInviteContact(todoId, accountId) {
  const t = (_db.todos || []).find(x => String(x.id) === String(todoId));
  if (!t) return;
  try {
    const task = await _tpShareEnsureTask(t);
    const res = await _apiFetch('/api/shared-tasks/' + encodeURIComponent(task.id) + '/members', { method: 'POST', body: JSON.stringify({ account_id: accountId }) });
    const data = await _readApiJson(res);
    if (!res.ok) throw new Error(data.message || 'دعوت ارسال نشد');
    showToast(`دعوت برای ${data.member?.name || 'همکار'} فرستاده شد ✓`, 'success');
    await _tpSharedRefresh(true);
    _tpShareModal(t);
    _tpTodoRerender();
  } catch (e) { showToast(e.message || 'دعوت ارسال نشد', 'error'); }
}
function _tpShareModal(t) {
  const task = _tpSharedTaskForTodo(t);
  const members = task?.members || [];
  const list = members.length
    ? members.map(m => `<div class="tp-share-member">
        <div><b>${escapeHtml(m.name || m.target)}</b>${m.name ? ` <small dir="ltr">${escapeHtml(m.via_link ? '🔗' : m.target)}</small>` : ''}<div class="tp-share-st is-${m.done ? 'done' : m.status}">${m.link_expired ? 'لینک منقضی شد' : (m.via_link && m.status === 'pending' ? 'لینک فرستاده شده؛ هنوز باز نشده' : _tpSharedStatusLabel(m))}</div></div>
        <div style="display:flex;gap:6px">
          ${m.status === 'pending' && !m.via_link && !m.name ? `<button type="button" class="btn btn-ghost btn-sm" onclick="_tpShareResend('${_tpSharedIdArg(t.id)}','${m.id}')">ارسال دوباره</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" onclick="_tpShareRemove('${_tpSharedIdArg(t.id)}','${m.id}')">حذف</button>
        </div>
      </div>`).join('')
    : '<div class="tp-share-empty">هنوز کسی دعوت نشده.</div>';
  openModal('👥 دعوت همکار به این کار', `
    <div class="tp-share-task"><b>${escapeHtml(t.title || '')}</b><div>${_tpSharedWhenHtml(_tpSharedSnapshot(t))}</div></div>
    ${_tpShareContactsHtml(t, task)}
    <div class="form-group">
      <label class="form-label" for="tp-share-target">شماره موبایل یا جیمیل همکار</label>
      <input class="form-input" id="tp-share-target" dir="ltr" autocomplete="off" placeholder="09123456789 یا name@gmail.com">
    </div>
    <div class="tp-share-hint">${_tpShareTargetHint()}</div>
    <button type="button" class="btn btn-primary" style="width:100%;margin:6px 0 8px" onclick="_tpShareInvite('${_tpSharedIdArg(t.id)}')">📨 ارسال دعوت</button>
    <div class="tp-share-or">یا</div>
    <button type="button" class="btn btn-ghost" style="width:100%;margin:0 0 6px" onclick="_tpShareMakeLink('${_tpSharedIdArg(t.id)}')">🔗 ساخت لینک دعوت (برای واتساپ، تلگرام…)</button>
    <div id="tp-share-link-box"></div>
    <div class="tp-share-hint">لینک یک‌بارمصرف و ۷ روزه است و برای کسی که هنوز عضو تیم‌پالس نیست هم کار می‌کند: با لینک ثبت‌نام یا وارد می‌شود و کار در برنامه‌اش ثبت می‌شود.</div>
    <div style="height:8px"></div>
    <div class="tp-share-list-head">دعوت‌شده‌ها</div>
    <div id="tp-share-list">${list}</div>
    ${task ? `<button type="button" class="btn btn-ghost btn-sm" style="margin-top:12px;color:var(--red)" onclick="_tpShareCancel('${_tpSharedIdArg(t.id)}')">لغو اشتراک این کار</button>` : ''}
  `, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
  setTimeout(() => document.getElementById('tp-share-target')?.focus(), 50);
}
function _tpShareTargetHint() {
  const d = _tpShared.delivery || {};
  const out = d.sms && d.email ? 'اگر عضو نباشد، لینک دعوت برایش پیامک یا ایمیل می‌شود.'
    : d.sms ? 'اگر با شماره دعوت کنی و عضو نباشد، لینک دعوت برایش پیامک می‌شود. برای ایمیلِ غیرعضو از «ساخت لینک» استفاده کن.'
    : d.email ? 'اگر با ایمیل دعوت کنی و عضو نباشد، لینک دعوت برایش ایمیل می‌شود. برای شماره‌ی غیرعضو از «ساخت لینک» استفاده کن.'
    : 'اگر همکار هنوز عضو تیم‌پالس نیست، از «ساخت لینک دعوت» پایین استفاده کن و لینک را برایش بفرست.';
  return 'اگر همکار عضو تیم‌پالس است و همین شماره یا جیمیل را تأیید کرده، دعوت در فهرست کارهایش می‌آید. ' + out + ' او فقط همین کار را می‌بیند، نه بقیه‌ی اطلاعات حسابت.';
}
async function _tpShareEnsureTask(t) {
  let task = _tpSharedTaskForTodo(t);
  if (task) return task;
  const res = await _apiFetch('/api/shared-tasks', { method: 'POST', body: JSON.stringify({ workspace: decodeURIComponent(_tpSharedWs()), todo_id: String(t.id), owner_name: _tpSharedOwnerName(), ..._tpSharedSnapshot(t) }) });
  const data = await _readApiJson(res);
  if (!res.ok) throw new Error(data.message || 'اشتراک ساخته نشد');
  task = { ...data.task, todo_id: String(t.id), members: [] };
  _tpShared.mine.push(task);
  return task;
}
async function _tpShareInvite(todoId) {
  const t = (_db.todos || []).find(x => String(x.id) === String(todoId));
  const raw = enDigits(String(document.getElementById('tp-share-target')?.value || '')).trim();
  if (!t || !raw) return showToast('شماره یا ایمیل همکار را بنویس', 'error');
  const body = raw.includes('@') ? { email: raw.toLowerCase() } : { phone: raw };
  try {
    const task = await _tpShareEnsureTask(t);
    const res = await _apiFetch('/api/shared-tasks/' + encodeURIComponent(task.id) + '/members', { method: 'POST', body: JSON.stringify(body) });
    const data = await _readApiJson(res);
    if (!res.ok) throw new Error(data.message || 'دعوت ارسال نشد');
    showToast('دعوت ثبت شد ✓ اگر همکار عضو باشد، آن را در فهرست کارهایش می‌بیند', 'success');
    await _tpSharedRefresh(true);
    _tpShareModal(t);
    _tpTodoRerender();
  } catch (e) { showToast(e.message || 'دعوت ارسال نشد', 'error'); }
}
async function _tpShareMakeLink(todoId) {
  const t = (_db.todos || []).find(x => String(x.id) === String(todoId));
  if (!t) return;
  try {
    const task = await _tpShareEnsureTask(t);
    const res = await _apiFetch('/api/shared-tasks/' + encodeURIComponent(task.id) + '/link', { method: 'POST', body: '{}' });
    const data = await _readApiJson(res);
    if (!res.ok) throw new Error(data.message || 'لینک ساخته نشد');
    await _tpSharedRefresh(true);
    _tpShareModal(t);
    const box = document.getElementById('tp-share-link-box');
    window._tpShareLastLink = { url: data.url, title: t.title || '' };
    if (box) box.innerHTML = `<div class="tp-share-linkrow">
        <input class="form-input" id="tp-share-link" dir="ltr" readonly value="${escapeHtml(data.url)}">
        <button type="button" class="btn btn-primary btn-sm" onclick="_tpShareCopyLink()">کپی</button>
        ${navigator.share ? '<button type="button" class="btn btn-ghost btn-sm" onclick="_tpShareSendLink()">ارسال…</button>' : ''}
      </div>`;
    _tpTodoRerender();
  } catch (e) { showToast(e.message || 'لینک ساخته نشد', 'error'); }
}
function _tpShareInviteText() {
  const l = window._tpShareLastLink || {};
  return `دعوت به کار مشترک در تیم‌پالس: «${l.title || ''}»\n${l.url || ''}`;
}
async function _tpShareCopyLink() {
  const l = window._tpShareLastLink;
  if (!l) return;
  try { await navigator.clipboard.writeText(_tpShareInviteText()); showToast('لینک دعوت کپی شد ✓', 'success'); }
  catch (e) { const el = document.getElementById('tp-share-link'); if (el) { el.select(); } showToast('لینک را انتخاب کن و کپی کن', 'error'); }
}
async function _tpShareSendLink() {
  const l = window._tpShareLastLink;
  if (!l || !navigator.share) return;
  try { await navigator.share({ title: 'دعوت به کار مشترک', text: _tpShareInviteText() }); } catch (e) { /* user cancelled */ }
}
async function _tpShareResend(todoId, memberId) {
  const t = (_db.todos || []).find(x => String(x.id) === String(todoId));
  const task = t && _tpSharedTaskForTodo(t);
  if (!task) return;
  try {
    const res = await _apiFetch('/api/shared-tasks/' + encodeURIComponent(task.id) + '/members/' + encodeURIComponent(memberId) + '/resend', { method: 'POST', body: '{}' });
    const data = await _readApiJson(res);
    if (!res.ok) throw new Error(data.message || 'ارسال نشد');
    showToast('دعوت دوباره فرستاده شد ✓ اگر ایمیل نرسید، پوشه‌ی Spam را هم ببیند', 'success');
  } catch (e) { showToast(e.message || 'ارسال نشد', 'error'); }
}
async function _tpShareRemove(todoId, memberId) {
  const t = (_db.todos || []).find(x => String(x.id) === String(todoId));
  const task = t && _tpSharedTaskForTodo(t);
  if (!task) return;
  try {
    const res = await _apiFetch('/api/shared-tasks/' + encodeURIComponent(task.id) + '/members/' + encodeURIComponent(memberId), { method: 'DELETE' });
    if (!res.ok) throw new Error();
    await _tpSharedRefresh(true);
    _tpShareModal(t);
    _tpTodoRerender();
  } catch (e) { showToast('حذف نشد', 'error'); }
}
async function _tpShareCancel(todoId) {
  const t = (_db.todos || []).find(x => String(x.id) === String(todoId));
  const task = t && _tpSharedTaskForTodo(t);
  if (!task) return;
  const ok = await tpConfirm('اشتراک این کار لغو شود؟ همکاران پیام لغو می‌گیرند و کار از فهرستشان کنار می‌رود.');
  if (!ok) return;
  try {
    const res = await _apiFetch('/api/shared-tasks/' + encodeURIComponent(task.id) + '/cancel', { method: 'POST', body: '{}' });
    if (!res.ok) throw new Error();
    _tpShared.mine = _tpShared.mine.filter(x => x !== task);
    closeModal();
    showToast('اشتراک لغو شد', 'success');
    _tpTodoRerender();
  } catch (e) { showToast('لغو نشد', 'error'); }
}

// ۱۴۰۵/۰۹/۲۴: منوی «⋯» تقویم با کلیک بیرون از آن بسته می‌شود.
if (typeof document !== 'undefined' && !window._tpCalOptionsOutsideBound) {
  window._tpCalOptionsOutsideBound = true;
  document.addEventListener('click', e => {
    document.querySelectorAll('details.tp-cal-options[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; });
  }, true);
}

// ۱۴۰۵/۰۹/۲۴: مناسبت‌ها و یادآورهای روزِ انتخاب‌شده با اسم، زیر نوار امروز (روی تقویم فقط نقطه بودند).
function _tpTodoDayExtrasHtml(day) {
  let occ = [], pay = [], keys = [];
  try { occ = _tpTodoCalOccasions(day) || []; } catch (e) {}
  try { if (typeof _todoCalendarPaymentReminders === 'function') pay = _todoCalendarPaymentReminders(day, true) || []; } catch (e) {}
  try { if (typeof _todoCalendarKeyEvents === 'function') keys = _todoCalendarKeyEvents(day, true) || []; } catch (e) {}
  if (!occ.length && !pay.length && !keys.length) return '';
  const cut = (v, n) => { v = String(v || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); return v.length > n ? v.slice(0, n) + '…' : v; };
  const staffName = id => { const st = (_db.staff || []).find(x => String(x.id) === String(id)); return st ? `${st.name || ''} ${st.lname || ''}`.trim() : ''; };
  const items = [];
  occ.forEach(e => { const t = String(e.title || '').trim(); if (t) items.push({ k: 'occ', label: 'مناسبت', text: cut(t, 30), full: t, on: '' }); });
  pay.forEach(r => {
    if (r._calendarReminderKind === 'staff') {
      const who = staffName(r.staff_id) || cut(r.title || r.text, 20) || 'پرسنل';
      items.push({ k: 'rem', label: 'پرداخت به پرسنل', text: who, full: [who, r.title, r.note].filter(Boolean).join(' · '), on: `goStudentSection('staff')` });
    } else {
      const who = r._personName || '';
      const what = cut(r.title || r.text || r.note, 22);
      items.push({ k: 'rem', label: 'سررسید پرداخت', text: who || what || 'مشتری', full: [who, r.title, r.note].filter(Boolean).join(' · '), on: r.student_id != null ? `openStudentDetail(${Number(r.student_id)})` : '' });
    }
  });
  keys.forEach(e => {
    const who = e._personName || '';
    const what = cut(e.title || e.text, who ? 18 : 28);
    items.push({ k: 'key', label: 'رویداد مهم', text: who ? `${who}: ${what}` : what, full: [who, String(e.title || e.text || '').replace(/<[^>]*>/g, ' ')].filter(Boolean).join(' · '), on: `_openTodoCalendarKeyEvent('${_tpOnclickStr(e.id)}')` });
  });
  const shown = items.slice(0, 4);
  const more = items.length - shown.length;
  const chip = x => x.on
    ? `<button type="button" class="tp-dx is-${x.k}" onclick="${x.on}" title="${escapeHtml(x.full)}"><i>${x.label}</i>${escapeHtml(x.text)}</button>`
    : `<span class="tp-dx is-${x.k}" title="${escapeHtml(x.full)}"><i>${x.label}</i>${escapeHtml(x.text)}</span>`;
  return `<div class="tp-day-extras">${shown.map(chip).join('')}${more > 0 ? `<span class="tp-dx is-more" title="${escapeHtml(items.slice(4).map(x => x.label + ': ' + x.full).join('\n'))}">+${fa(more)}</span>` : ''}</div>`;
}
