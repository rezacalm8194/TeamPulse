

// ═══════════════════════════════════════════════════════════════════════════
// فهرست کارها v2 (۱۴۰۵/۰۹/۱۱): نوار روزهای هفته، فیلتر دسته‌بندی، عقب‌افتاده‌ی
// جمع‌وجور، ۱-۳-۵ جمع‌شونده، ستون ساعت، کارت‌های کم‌ارتفاع، یادآوری فیلترها.
// ═══════════════════════════════════════════════════════════════════════════
var _TP_TODO_CATS = [
  { key: 'all', label: 'همه', icon: '', color: '#9d8fff' },
  { key: 'clients', label: 'مشتریان', icon: '👥', color: '#f472b6' },
  { key: 'routine', label: 'روتین', icon: '🔄', color: '#34d399' },
  { key: 'personal', label: 'شخصی', icon: '🧘', color: '#a78bfa' },
  { key: 'general', label: 'عمومی', icon: '🌐', color: '#60a5fa' },
];
var _TP_TODO_WD_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

function _tpTodoLsGet(key) { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } }
function _tpTodoLsSet(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }

var _tpTodoCat = (() => {
  const v = _tpTodoLsGet('tp_todo_list_cat');
  return _TP_TODO_CATS.some(c => c.key === v) ? v : 'all';
})();
var _tpTodoDay = '';
var _tpTodoWeekStart = '';
var _tpTodoSubOpenId = null;
var _tpTodoTouchX = null;
(function _tpTodoRestoreDay() {
  try {
    const parts = _tpTodoLsGet('tp_todo_list_day').split('|');
    if (parts[0] && parts[1] && parts[0] === _todayJalaliStr()) _tpTodoDay = parts[1];
  } catch (e) {}
})();

function _tpTodoCatOf(t) {
  const c = t && t.category;
  return (c === 'clients' || c === 'routine' || c === 'personal' || c === 'general') ? c : 'general';
}
function _tpTodoCatColor(key) {
  const c = _TP_TODO_CATS.find(x => x.key === key);
  return c ? c.color : '#60a5fa';
}
function _tpTodoCatMatch(t) {
  return _tpTodoCat === 'all' || _tpTodoCatOf(t) === _tpTodoCat;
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
  _tpTodoLsSet('tp_todo_list_day', today + '|' + (_tpTodoDay || ''));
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
  _tpTodoCat = _TP_TODO_CATS.some(c => c.key === key) ? key : 'all';
  _tpTodoLsSet('tp_todo_list_cat', _tpTodoCat);
  _tpTodoRerender();
}
function _tpTodoOverdueToggle(open) { _tpTodoLsSet('tp_todo_overdue_open', open ? '1' : '0'); }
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
  return { idx, overdue };
}

// کارهای یک روز غیر از امروز (به‌همراه پیش‌نمایش نوبت‌های تکراری)
function _tpTodoItemsForDay(day) {
  const k = _jalaliKey(day);
  const todayKey = _jalaliKey(_todayJalaliStr());
  const out = [];
  const seen = new Set();
  (_db.todos || []).forEach(t => {
    if (!t || !_todoCanView(t) || !_todoIsMineScope(t) || !_tpTodoCatMatch(t)) return;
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
  const first = _jalaliParse(days[0]);
  const last = _jalaliParse(days[6]);
  const mName = m => (typeof JMONTHS !== 'undefined' && JMONTHS[m - 1]) || '';
  const monthLabel = first[1] === last[1]
    ? `${mName(first[1])} ${fa(first[0])}`
    : `${mName(first[1])} – ${mName(last[1])} ${fa(last[0])}`;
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
      <span class="tp-wk-num">${fa(_jalaliParse(d)[2])}</span>
      ${badge}
    </button>`;
  }).join('');
  const showToday = !thisWeek || selK !== todayK;
  return `<div class="tp-wk" ontouchstart="_tpTodoWeekTouchStart(event)" ontouchend="_tpTodoWeekTouchEnd(event)">
    <div class="tp-wk-head">
      <span class="tp-wk-month">${monthLabel}</span>
      ${showToday ? '<button type="button" class="tp-wk-today" onclick="_tpTodoGoToday()">امروز</button>' : ''}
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
  const chips = _TP_TODO_CATS.map(c => {
    let n = (bucket[c.key] || {}).open || 0;
    if (isToday) n += (index.overdue[c.key] || {}).open || 0;
    const on = _tpTodoCat === c.key;
    return `<button type="button" class="tp-cat-chip${on ? ' is-on' : ''}" style="--cat:${c.color}" onclick="_tpTodoSetCat('${c.key}')" aria-pressed="${on ? 'true' : 'false'}">
      ${c.key === 'all' ? '' : '<i class="tp-cat-dot"></i>'}<span>${c.label}</span>${n ? `<b>${fa(n)}</b>` : ''}
    </button>`;
  }).join('');
  return `<div class="tp-cat-chips" role="toolbar" aria-label="فیلتر دسته‌بندی">${chips}</div>`;
}

function _tpTodoHeaderHtml(selDay) {
  const days = _tpTodoWeekDays();
  const all = days.slice();
  if (!days.some(d => _jalaliKey(d) === _jalaliKey(selDay))) all.push(selDay);
  const today = _todayJalaliStr();
  if (!all.some(d => _jalaliKey(d) === _jalaliKey(today))) all.push(today);
  const index = _tpTodoDayIndex(all);
  return `<div class="tp-todo-sticky">${_tpTodoWeekStripHtml(index, days)}${_tpTodoCatChipsHtml(index, selDay)}</div>`;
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

function _tpTodoOverdueStripHtml(overdueTodos, renderFn) {
  if (!overdueTodos.length) return '';
  const open = _tpTodoLsGet('tp_todo_overdue_open') === '1';
  const oldest = _todoScheduledDate(overdueTodos[0]);
  return `<details class="tp-overdue-strip" ${open ? 'open' : ''} ontoggle="_tpTodoOverdueToggle(this.open)">
    <summary>
      <span class="tp-ov-title">🚨 ${fa(overdueTodos.length)} کار عقب‌افتاده</span>
      ${oldest ? `<span class="tp-ov-sub">از ${DateService.disp(oldest)}</span>` : ''}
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
  const openCnt = items.filter(t => !t.done).length;
  const rel = k < todayK ? 'گذشته' : (k === _jalaliKey(_tomorrowJalaliStr()) ? 'فردا' : '');
  let h = `<div class="tp-day-head">
    <h3>📅 ${escapeHtml(jalaliWeekdayName(day))} ${DateService.disp(day)}${rel ? ` <small>${rel}</small>` : ''}</h3>
    <span>${fa(items.length)} کار${openCnt && openCnt !== items.length ? ' · ' + fa(openCnt) + ' باز' : ''}</span>
  </div>`;
  if (!items.length) {
    h += `<div class="tp-day-empty">${_tpTodoCat === 'all' ? 'برای این روز کاری ثبت نشده.' : 'در این دسته برای این روز کاری نیست.'}</div>`;
  } else {
    h += _tpTodoTimedSplitHtml(items, 'day-' + k, renderFn);
  }
  if (items.some(t => t._isRepeatPreview)) {
    h += '<div class="tp-day-note">کارهای کم‌رنگ نوبت‌های آینده‌ی کارهای تکراری‌اند و در روز خودشان تیک می‌خورند.</div>';
  }
  return h;
}
