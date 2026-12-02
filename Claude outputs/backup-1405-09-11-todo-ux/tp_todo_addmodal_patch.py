import io
p = 'app-todos.js'
s = io.open(p, encoding='utf-8').read()


def rep(old, new, cnt=1):
    global s
    n = s.count(old)
    assert n == cnt, (n, old[:90])
    s = s.replace(old, new)


# ── openAddTodo: روز پیش‌فرض، دکمه‌های دسته/تمرکز، ذخیره و بعدی، Ctrl+Enter ──
rep("""          <input class="form-input jdate" id="todo-date" value="${dateStr||today}" placeholder="۱۴۰۳/۰۳/۱۵">""",
    """          <input class="form-input jdate" id="todo-date" value="${dateStr||_tpTodoDefaultAddDay()||today}" placeholder="۱۴۰۳/۰۳/۱۵">""")
rep("""      <div id="todo-quick-preview"></div>
    </div>
    <div class="form-group full">
      <label class="form-label">عنوان کار *</label>""", """      ${_tpQuickOptsHtml()}
      <div id="todo-quick-preview"></div>
    </div>
    <div class="form-group full">
      <label class="form-label">عنوان کار *</label>""")
rep("""  window._quickTodoExtras = {};
  window._todoSubtaskDraft = [];
  const today = _todayJalaliStr();
  const presetRank = _parseMainTodayRank(presetMainTodayRank);""", """  window._quickTodoExtras = {};
  window._todoSubtaskDraft = [];
  window._tpQuickCat = '';
  window._tpQuickFocus = false;
  window._tpFormTouched = false;
  const today = _todayJalaliStr();
  const presetRank = _parseMainTodayRank(presetMainTodayRank);""")
rep("""    {label: '+ ذخیره', cls: 'btn-primary', action: 'saveTodo()'},
    {label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()'},
  ]);
  setTimeout(() => {
    initDatePickers();
    _updateTodoEndPreview();
    _initTodoFormTabs();
    _updateQuickTodoPreview();""", """    {label: '+ ذخیره', cls: 'btn-primary', action: 'saveTodo()'},
    {label: 'ذخیره و بعدی', cls: 'btn-ghost', action: '_tpSaveTodoAndNext()'},
    {label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()'},
  ]);
  setTimeout(() => {
    initDatePickers();
    _updateTodoEndPreview();
    _initTodoFormTabs();
    _updateQuickTodoPreview();
    _tpBindTodoModalKeys();
    _tpQuickFormMarkMissing();""")

# ── فرم: ورودی فرم → پیش‌نمایش (تاریخ/ساعت فرم = زمان کار) + هشدار فیلد اجباری ──
rep("""    <div id="todo-form-fields" style="margin-top:8px" oninput="_todoLinkRefresh()">""",
    """    <div id="todo-form-fields" style="margin-top:8px" oninput="_tpQuickFormInput(event)" onchange="_tpQuickFormInput(event)">""")
rep("""  if (box && typeof attachJalaliDatePicker === 'function') box.querySelectorAll('.jdate').forEach(el => attachJalaliDatePicker(el));
  if (typeof _todoLinkRefresh === 'function') _todoLinkRefresh();""", """  if (box && typeof attachJalaliDatePicker === 'function') box.querySelectorAll('.jdate').forEach(el => attachJalaliDatePicker(el));
  if (typeof _todoLinkRefresh === 'function') _todoLinkRefresh();
  _tpQuickFormMarkMissing();""")
rep("""  window._quickTodoActive = active;
  if (typeof _todoLinkRefresh === 'function') _todoLinkRefresh();""", """  window._quickTodoActive = active;
  if (typeof _todoLinkRefresh === 'function') _todoLinkRefresh();
  _tpQuickFormMarkMissing();""")

# ── پیش‌نمایش: دسته‌ی انتخابی، تاریخ فرم، رنگ دسته، ساعت‌های آزاد ──
rep("""  if (!items.length) {
    _quickTodoSyncForm([], ta, defaults);
    _updateQuickTodoGcalCount(0);
    el.innerHTML = ta.value.trim()
      ? '<div style="font-size:11px;color:var(--amber)">کاری برای ثبت نمانده. متن را عوض کن یا حذف را برگردان.</div>'
      : '';
    return;
  }""", """  _tpQuickRefreshOpts(items);
  if (!items.length) {
    _quickTodoSyncForm([], ta, defaults);
    _updateQuickTodoGcalCount(0);
    el.innerHTML = ta.value.trim()
      ? '<div style="font-size:11px;color:var(--amber)">کاری برای ثبت نمانده. متن را عوض کن یا حذف را برگردان.</div>'
      : _tpQuickFreeHtml([defaults.dateJalali], [], defaults.assigneeId);
    return;
  }""")
rep("""  const live = _quickTodoApplyFormTitles(items.map(_mergeQuickTodoExtras), ta.value);
  _updateQuickTodoGcalCount(live.length);""", """  const live = _tpQuickApplyOverrides(_quickTodoApplyFormTitles(items.map(_mergeQuickTodoExtras), ta.value), true);
  _updateQuickTodoGcalCount(live.length);""")
rep("""      return `<div class="todo-quick-hit${item.extraOpen ? ' is-open' : ''}${formActive ? ' is-form-active' : ''}" data-qk="${key}">
        <div class="todo-quick-hit-head">
          <div>
            <div class="tq-title">${escapeHtml(item.title)}${item.extraFilled ? ' ·' : ''}</div>
            <div class="tq-meta">${escapeHtml(when)}</div>
          </div>""", """      const catMeta = _TP_TODO_CATS.find(c => c.key === _tpTodoCatOf({ category: item.category })) || _TP_TODO_CATS[1];
      const focusTag = window._tpQuickFocus && _jalaliKey(item.dateJalali) === _jalaliToday() ? '<span class="tp-prio is-high">🎯 تمرکز امروز</span>' : '';
      return `<div class="todo-quick-hit tp-qh${item.extraOpen ? ' is-open' : ''}${formActive ? ' is-form-active' : ''}" data-qk="${key}" style="--cat:${catMeta.color}">
        <div class="todo-quick-hit-head">
          <div>
            <div class="tq-title">${escapeHtml(item.title)}${item.extraFilled ? ' ·' : ''} <span class="tp-cat-tag" style="--cat:${catMeta.color}">${catMeta.label}</span>${focusTag}</div>
            <div class="tq-meta">${item.time ? `<span class="tp-qh-time" dir="ltr">${escapeHtml(item.time)}${item.durationMin ? ' – ' + escapeHtml(_todoEndTime(item.time, item.durationMin) || '') : ''}</span> ` : ''}${escapeHtml(when)}</div>
          </div>""")
rep("""        ${dateWarn}${warn}${extra}
      </div>`;
    }).join('');
}""", """        ${dateWarn}${warn}${extra}
      </div>`;
    }).join('') + _tpQuickFreeHtml(live.map(it => it.dateJalali), live, defaults.assigneeId);
}""")

# ذخیره: دسته‌ی انتخابی روی کارهای سریع
rep("""  const items = _parseQuickTodos(raw, defaults)
    .map(_mergeQuickTodoExtras)
    .filter(item => !(_quickTodoExtrasStore()[_quickTodoItemKey(item)] || {}).deleted);
  return _quickTodoApplyFormTitles(items, raw);""", """  const items = _parseQuickTodos(raw, defaults)
    .map(_mergeQuickTodoExtras)
    .filter(item => !(_quickTodoExtrasStore()[_quickTodoItemKey(item)] || {}).deleted);
  return _tpQuickApplyOverrides(_quickTodoApplyFormTitles(items, raw), false);""")

# ذخیره: «به تمرکز امروز» → اولین جای خالی ۱-۳-۵ برای کارهای امروز
rep("""    const subtasks = _takeTodoSubtaskDraftForSave();
    const created = quickItems.map(item => _buildTodoRecord(meta, {""", """    const subtasks = _takeTodoSubtaskDraftForSave();
    const _tpFocusRanks = window._tpQuickFocus ? _tpQuickFreeRanks() : [];
    const created = quickItems.map(item => _buildTodoRecord(meta, {""")
rep("""      mainTodayRank: 0,
      remindMin: item.remindMin != null ? item.remindMin : meta.remindMin,""", """      mainTodayRank: (window._tpQuickFocus && _jalaliKey(item.dateJalali) === _jalaliToday() && _tpFocusRanks.length) ? _tpFocusRanks.shift() : 0,
      remindMin: item.remindMin != null ? item.remindMin : meta.remindMin,""")

# نمای روزهای دیگر: «+ افزودن به این روز»
rep("""  if (items.some(t => t._isRepeatPreview)) {
    h += '<div class="tp-day-note">""", """  h += `<button type="button" class="tp-day-add" onclick="openAddTodo('${day}')">+ افزودن کار به ${escapeHtml(jalaliWeekdayName(day))}</button>`;
  if (items.some(t => t._isRepeatPreview)) {
    h += '<div class="tp-day-note">""")
# _tpTodoItemsForDay: امکان نادیده گرفتن فیلتر دسته (برای ساعت‌های آزاد)
rep("""function _tpTodoItemsForDay(day) {""", """function _tpTodoItemsForDay(day, ignoreCat) {""")
rep("""    if (!t || !_todoCanView(t) || !_todoIsMineScope(t) || !_tpTodoCatMatch(t)) return;""",
    """    if (!t || !_todoCanView(t) || !_todoIsMineScope(t) || (!ignoreCat && !_tpTodoCatMatch(t))) return;""")

s = s.rstrip('\n') + r"""

// ═══ پنجره‌ی «کار جدید»: دسته/تمرکز در حالت سریع، ساعت‌های آزاد، ذخیره و بعدی، فیلدهای اجباری ═══
function _tpTodoDefaultAddDay() {
  try {
    if (typeof currentPage === 'string' && currentPage === 'todolist' && typeof _tpTodoSelectedDay === 'function') return _tpTodoSelectedDay();
  } catch (e) {}
  return '';
}

function _tpQuickOptsHtml() {
  const chip = (key, label, color) => `<button type="button" class="tp-qo-chip${(window._tpQuickCat || '') === key ? ' is-on' : ''}" data-qcat="${key}" style="--cat:${color}" onclick="_tpQuickSetCat('${key}')">${key ? '<i class="tp-cat-dot"></i>' : ''}<span>${label}</span></button>`;
  const cats = _TP_TODO_CATS.filter(c => c.key !== 'all').map(c => chip(c.key, c.label, c.color)).join('');
  return `<div class="tp-quick-opts" id="tp-quick-opts">
    <div class="tp-qo-row">
      ${chip('', 'دسته: خودکار', '#9d8fff')}${cats}
      <button type="button" class="tp-qo-chip tp-qo-focus${window._tpQuickFocus ? ' is-on' : ''}" id="tp-qo-focus" onclick="_tpQuickToggleFocus()">🎯 به تمرکز امروز</button>
    </div>
    <div class="tp-qo-hint">Ctrl+Enter = ذخیره</div>
  </div>`;
}
function _tpQuickRefreshOpts(items) {
  const box = document.getElementById('tp-quick-opts');
  if (!box) return;
  const auto = box.querySelector('[data-qcat=""] span');
  if (auto) {
    const first = (items || [])[0];
    const guess = first ? (_TP_TODO_CATS.find(c => c.key === _tpTodoCatOf({ category: first.category })) || {}).label : '';
    auto.textContent = guess && !window._tpQuickCat ? 'خودکار: ' + guess : 'دسته: خودکار';
  }
  box.querySelectorAll('[data-qcat]').forEach(b => b.classList.toggle('is-on', b.getAttribute('data-qcat') === (window._tpQuickCat || '')));
  const f = document.getElementById('tp-qo-focus');
  if (f) f.classList.toggle('is-on', !!window._tpQuickFocus);
}
function _tpQuickSetCat(key) {
  window._tpQuickCat = key || '';
  if (key) {
    const btn = document.querySelector('#todo-sec-type [data-cat="' + key + '"]');
    if (btn && typeof _setTodoCategory === 'function') _setTodoCategory(btn, key);
  }
  _updateQuickTodoPreview();
}
function _tpQuickToggleFocus() {
  window._tpQuickFocus = !window._tpQuickFocus;
  _updateQuickTodoPreview();
}
// دسته‌ی انتخابی + (در پیش‌نمایش) تاریخ/ساعت فرم همان نفر، تا پیش‌نمایش همان چیزی باشد که ذخیره می‌شود
function _tpQuickApplyOverrides(items, withFormSchedule) {
  const d = window._todoFormDraft;
  const hasForm = withFormSchedule && d && d.form && document.getElementById('todo-form-block');
  return (items || []).map(it => {
    const out = window._tpQuickCat ? { ...it, category: window._tpQuickCat } : { ...it };
    if (hasForm) {
      const person = _quickTodoPerson(it.qIndex != null ? it.qIndex : 0);
      const sc = _todoFormSchedule(d.form, _quickTodoEffective(person, d.form.fields || []));
      if (sc.date) out.dateJalali = sc.date;
      if (sc.time) { out.time = sc.time; if (!out.durationMin) out.durationMin = 30; }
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
function _tpQuickFreeHtml(dates, batch, assigneeId) {
  const seen = new Set();
  const days = [];
  (dates || []).forEach(d => {
    const k = _jalaliKey(d || '');
    if (!k || seen.has(k)) return;
    seen.add(k); days.push(d);
  });
  if (!days.length) return '';
  const todayK = _jalaliKey(_todayJalaliStr());
  const rows = days.slice(0, 2).map(day => {
    const k = _jalaliKey(day);
    if (k < todayK) return '';
    const src = assigneeId
      ? (_db.todos || []).filter(t => t && !t.done && !t.archived && t.time && _todoSameAssigneeId(t, assigneeId) && _jalaliKey(_todoScheduledDate(t) || t.date_jalali) === k)
      : _tpTodoItemsForDay(day, true).filter(t => !t.done && t.time);
    const busy = [];
    src.forEach(t => { const st = _quickTodoMinutes(t.time); if (st != null) busy.push([st, st + Math.max(_todoDurationMinutes(t) || 30, 15)]); });
    (batch || []).forEach(it => { if (it.time && _jalaliKey(it.dateJalali) === k) { const st = _quickTodoMinutes(it.time); if (st != null) busy.push([st, st + (it.durationMin || 30)]); } });
    let start = 8 * 60;
    const end = 22 * 60;
    if (k === todayK) { const n = new Date(); start = Math.max(start, Math.ceil((n.getHours() * 60 + n.getMinutes()) / 15) * 15); }
    if (start >= end) return '';
    busy.sort((a, b) => a[0] - b[0]);
    const gaps = [];
    let cur = start;
    busy.forEach(([a, b]) => {
      if (b <= cur) return;
      if (a - cur >= 30) gaps.push([cur, Math.min(a, end)]);
      cur = Math.max(cur, b);
    });
    if (end - cur >= 30) gaps.push([cur, end]);
    const label = k === todayK ? 'امروز' : `${jalaliWeekdayName(day)} ${DateService.disp(day)}`;
    let text;
    if (!busy.length) text = 'کل روز آزاد است';
    else if (!gaps.length) text = 'تا ساعت ۲۲ وقت آزادی نمانده';
    else text = 'آزاد ' + gaps.slice(0, 4).map(([a, b]) => `<span dir="ltr">${b >= end ? _tpHm(a) + '+' : _tpHm(a) + '–' + _tpHm(b)}</span>`).join(' · ');
    return `<div class="tp-quick-free-row">🕒 <b>${escapeHtml(label)}</b>: ${text}</div>`;
  }).join('');
  return rows ? `<div class="tp-quick-free">${rows}</div>` : '';
}

let _tpQuickFormTimer = 0;
function _tpQuickFormInput(ev) {
  window._tpFormTouched = true;
  if (typeof _todoLinkRefresh === 'function') _todoLinkRefresh();
  _tpQuickFormMarkMissing();
  const el = ev && ev.target;
  // فقط تاریخ/ساعت فرم روی زمان کار اثر دارد؛ وقتی فیلد خالی است صبر کن تا کاربر دوباره بنویسد
  if (!el || !el.getAttribute || !el.getAttribute('data-ff-sched') || !String(el.value || '').trim()) return;
  if (!String(document.getElementById('todo-quick')?.value || '').trim()) return;
  clearTimeout(_tpQuickFormTimer);
  _tpQuickFormTimer = setTimeout(() => _updateQuickTodoPreview(), 250);
}
function _tpQuickFormMarkMissing() {
  const box = document.getElementById('todo-form-fields');
  if (!box) return;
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
    note.textContent = missing.length ? '⚠️ هنوز خالی: ' + missing.join('، ') + ' — ذخیره ممکن است، ولی بهتر است کامل شود.' : '';
    note.style.display = missing.length ? '' : 'none';
  }
}

function _tpBindTodoModalKeys() {
  const ta = document.getElementById('todo-quick');
  const root = (ta && (ta.closest('.modal') || ta.closest('.modal-overlay'))) || document.getElementById('modals');
  if (!root || root._tpKeysBound) return;
  root._tpKeysBound = true;
  root.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!document.getElementById('todo-quick')) return;
      if (e.shiftKey) _tpSaveTodoAndNext(); else saveTodo();
    }
  });
}
async function _tpSaveTodoAndNext() {
  const before = (_db.todos || []).length;
  const date = document.getElementById('todo-date')?.value || '';
  await saveTodo();
  if ((_db.todos || []).length > before) {
    setTimeout(() => {
      openAddTodo(date);
      setTimeout(() => document.getElementById('todo-quick')?.focus(), 120);
    }, 150);
  }
}
"""
io.open(p, 'w', encoding='utf-8', newline='').write(s)

c = 'app.css'
css = io.open(c, encoding='utf-8').read().rstrip('\n') + """
/* v2g: پنجره‌ی کار جدید */
.tp-quick-opts { margin:8px 0 4px; }
.tp-qo-row { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.tp-qo-chip { font-family:var(--font); display:inline-flex; align-items:center; gap:5px; padding:5px 11px; border-radius:999px; border:1px solid var(--border2); background:var(--bg2); color:var(--text2); font-size:11.5px; font-weight:700; cursor:pointer; }
.tp-qo-chip.is-on { border-color:var(--cat, var(--accent)); color:var(--text); background:color-mix(in srgb, var(--cat, #7c6af7) 16%, var(--bg2)); }
.tp-qo-focus { margin-inline-start:auto; }
.tp-qo-focus.is-on { border-color:var(--accent); color:var(--accent2); background:rgba(124,106,247,.16); }
.tp-qo-hint { font-size:10px; color:var(--text3); margin-top:5px; direction:ltr; text-align:left; }
.todo-quick-hit.tp-qh { border-right:4px solid var(--cat) !important; }
.tp-qh .tq-title .tp-cat-tag, .tp-qh .tq-title .tp-prio { margin-inline-start:4px; vertical-align:middle; }
.tp-qh-time { display:inline-block; font-weight:800; font-size:11px; padding:1px 7px; border-radius:6px; background:var(--bg3); color:var(--text); margin-inline-end:4px; }
.tp-quick-free { margin-top:8px; padding:8px 10px; border-radius:10px; background:rgba(62,207,142,.06); border:1px solid rgba(62,207,142,.22); }
.tp-quick-free-row { font-size:11.5px; color:var(--text2); line-height:1.9; }
.tp-quick-free-row b { color:var(--text); }
.tp-quick-free-row span[dir="ltr"] { font-variant-numeric:tabular-nums; color:var(--green); font-weight:700; }
.todo-ff.tp-ff-missing { border-color:rgba(251,146,60,.75) !important; background:rgba(251,146,60,.06) !important; }
.tp-ff-missing-note { font-size:11px; color:#fb923c; margin-top:6px; line-height:1.8; }
.tp-day-add { font-family:var(--font); width:100%; margin-top:8px; padding:9px; border-radius:10px; border:1px dashed var(--border2); background:transparent; color:var(--text2); font-size:12px; font-weight:700; cursor:pointer; }
.tp-day-add:hover { border-color:var(--accent); color:var(--accent2); background:rgba(124,106,247,.06); }
"""
io.open(c, 'w', encoding='utf-8', newline='').write(css)
print('ok')
