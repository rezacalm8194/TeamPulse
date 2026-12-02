import io
p = 'app-todos.js'
s = io.open(p, encoding='utf-8').read()


def rep(old, new, cnt=1):
    global s
    n = s.count(old)
    assert n == cnt, (n, old[:90])
    s = s.replace(old, new)


# ── 1) برد جدا فقط برای هم‌تیمی؛ مدیر گروه «تمرکز امروز» می‌گیرد ──
rep("""  html += _todo135BoardHtml(boardTodos, {
    staffId: guestStaff ? guestStaff.id : '',
    titleSuffix: isGuestList ? 'شما' : '',
    canAssign: _todoCanCreateForStaff(guestStaff?.id || ''),
    collapsible: true,
  });""", """  const _tpUseFocusGroup = !isGuestList;
  if (!_tpUseFocusGroup) html += _todo135BoardHtml(boardTodos, {
    staffId: guestStaff ? guestStaff.id : '',
    titleSuffix: isGuestList ? 'شما' : '',
    canAssign: _todoCanCreateForStaff(guestStaff?.id || ''),
    collapsible: true,
  });""")

rep("""  html += _tpTodoProgressBar(doneCnt, todayTodos.length);
  if (todayTodos.length === 0) {""", """  html += _tpTodoProgressBar(doneCnt, todayTodos.length);
  if (_tpUseFocusGroup) html += _tpTodoFocusGroupHtml(boardTodos, todayTodos, renderTodo);
  if (todayTodos.length === 0) {""")

rep("""    const regularToday = todayTodos.filter(t => !mainTodayIds.has(t.id)).sort(_sortByTime);
    html += regularToday.length
      ? _tpTodoTimedSplitHtml(regularToday, 'today', renderTodo)
      : (pending > 0 ? `<div style="text-align:center;padding:14px;color:var(--text3);font-size:12px;background:var(--bg2);border-radius:10px;margin-bottom:8px">کارهای ۱-۳-۵ امروز در بخش بالا هستند.</div>` : '');""",
    """    const regularToday = todayTodos.filter(t => !mainTodayIds.has(t.id)).sort(_sortByTime);
    const _tpOpenToday = regularToday.filter(t => !t.done);
    const _tpDoneToday = regularToday.filter(t => t.done);
    if (_tpUseFocusGroup && _tpOpenToday.length && regularToday.length !== todayTodos.length) {
      html += '<div class="tp-untimed-label">بقیه‌ی کارهای امروز</div>';
    }
    html += _tpOpenToday.length
      ? _tpTodoTimedSplitHtml(_tpOpenToday, 'today', renderTodo)
      : (!_tpUseFocusGroup && pending > 0 ? `<div style="text-align:center;padding:14px;color:var(--text3);font-size:12px;background:var(--bg2);border-radius:10px;margin-bottom:8px">کارهای ۱-۳-۵ امروز در بخش بالا هستند.</div>` : '');
    html += _tpTodoDoneFoldHtml(_tpDoneToday, 'today-done', renderTodo);""")

# ── 2) کارت: کار بزرگ روز برجسته + منوی «خارج از ۱-۳-۵» ──
rep("""      class="todo-row todo-row-lite${t._isRepeatPreview ? ' is-preview' : ''}""",
    """      class="todo-row todo-row-lite${t._isRepeatPreview ? ' is-preview' : ''}${_tpIsTodayView && +t.main_today_rank === 1 && !t.done ? ' is-focus-big' : ''}""")
rep("""          ${_todoCanEdit(t) && !t._isRepeatPreview ? `<div class="row-menu-item" onclick="_tpTodoOpenSubAdd(${t.id})">➕ ریزکار جدید</div>` : ''}""",
    """          ${_todoCanEdit(t) && !t._isRepeatPreview ? `<div class="row-menu-item" onclick="_tpTodoOpenSubAdd(${t.id})">➕ ریزکار جدید</div>` : ''}
          ${_todoCanEdit(t) && !t._isRepeatPreview && +t.main_today_rank > 0 ? `<div class="row-menu-item" onclick="_clearTodo135Slot(${t.id})">🎯 خارج از ۱-۳-۵</div>` : ''}""")

# ── 3) نمای روزهای دیگر: انجام‌شده‌ها پایین ──
rep("""    h += _tpTodoTimedSplitHtml(items, 'day-' + k, renderFn);""",
    """    h += _tpTodoTimedSplitHtml(items.filter(t => !t.done), 'day-' + k, renderFn);
    h += _tpTodoDoneFoldHtml(items.filter(t => t.done), 'day-' + k + '-done', renderFn);""")

# ── 4) انتخاب‌گر ۱-۳-۵: کارهای یک‌باره اول، تکراری‌ها و عادت‌ها آخر ──
rep("""  const todayRows = todayTodos.map(t =>
    _todo135PickRowHtml(t.title, _todo135TodoPickMeta(t), `_assignTodo135Slot(${t.id},${slot.rank})`)
  ).join('');""", """  const todayRows = todayTodos.filter(t => !_isTodoRecurring(t)).map(t =>
    _todo135PickRowHtml(t.title, _todo135TodoPickMeta(t), `_assignTodo135Slot(${t.id},${slot.rank})`)
  ).join('');
  const recurringRows = todayTodos.filter(t => _isTodoRecurring(t)).map(t =>
    _todo135PickRowHtml(t.title, _todo135TodoPickMeta(t), `_assignTodo135Slot(${t.id},${slot.rank})`)
  ).join('');""")
rep("""    + _todo135PickSectionHtml('عقب‌افتاده', overdueRows)
    + _todo135PickSectionHtml('عادت‌ها', habitRows);""", """    + _todo135PickSectionHtml('عقب‌افتاده', overdueRows)
    + _todo135PickSectionHtml('کارهای تکراری', recurringRows)
    + _todo135PickSectionHtml('عادت‌ها', habitRows);""")
rep("""      <div class="tp-desc todo-135-pick-hint">اگر این کار""", """      <div class="tp-desc todo-135-pick-hint">۱-۳-۵ برای مهم‌ترین کارهای امروز است؛ کارهای تکراری و عادت‌ها آخر لیست آمده‌اند. اگر این کار""")

s = s.rstrip('\n') + """

// ── گروه «تمرکز امروز» (۱-۳-۵ داخل لیست امروز) ──
function _tpTodoDoneToggle(open) { _tpTodoLsSet('tp_todo_done_open', open ? '1' : '0'); }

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
  const status = filled.length
    ? (doneN >= filled.length ? '<b class="tp-prog-done">همه انجام شد ✓</b>' : `<b class="tp-prog-num">${fa(doneN)} از ${fa(filled.length)}</b> انجام شد`)
    : 'هنوز چیده نشده';
  const hint = !filled.length
    ? '<div class="tp-focus-hint">مهم‌ترین کارهای امروز را انتخاب کن: ۱ کار بزرگ، ۳ متوسط، ۵ کوچک. اگر فقط کار بزرگ انجام شود، روز موفقی بوده.</div>'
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
"""
io.open(p, 'w', encoding='utf-8', newline='').write(s)

c = 'app.css'
css = io.open(c, encoding='utf-8').read().rstrip('\n') + """
/* v2e: تمرکز امروز + انجام‌شده‌ها */
.tp-focus { border:1px solid rgba(124,106,247,.30); background:linear-gradient(180deg, rgba(124,106,247,.08), rgba(124,106,247,.02)); border-radius:14px; padding:10px 10px 4px; margin:4px 0 14px; }
.tp-focus-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin:0 2px 8px; }
.tp-focus-head h3 { margin:0; font-size:13px; font-weight:800; color:var(--text); }
.tp-focus-head h3 small { font-size:10px; font-weight:700; color:var(--accent2); background:rgba(124,106,247,.14); padding:1px 7px; border-radius:999px; margin-inline-start:4px; }
.tp-focus-head > span { font-size:11px; color:var(--text3); }
.tp-focus-hint { font-size:11.5px; color:var(--text2); line-height:1.9; margin:0 2px 8px; }
.tp-focus-adds { display:flex; flex-wrap:wrap; gap:6px; margin:2px 0 8px; }
.tp-focus-add { font-family:var(--font); font-size:11.5px; font-weight:700; padding:6px 12px; border-radius:10px; border:1px dashed var(--border2); background:transparent; color:var(--text2); cursor:pointer; }
.tp-focus-add:hover { border-color:var(--accent); color:var(--accent2); background:rgba(124,106,247,.08); }
.tp-focus-add.is-big { border-color:rgba(124,106,247,.55); color:var(--accent2); }
.tp-focus-add small { font-size:10px; color:var(--text3); font-weight:600; }
.tp-todo-v2 .todo-row-lite.is-focus-big { background:linear-gradient(90deg, rgba(124,106,247,.05), rgba(124,106,247,.16)) !important; border-color:rgba(124,106,247,.45) !important; padding-top:14px !important; padding-bottom:14px !important; }
.tp-todo-v2 .todo-row-lite.is-focus-big [data-todo-title] { font-size:14.5px !important; font-weight:800 !important; }
.tp-done-fold { margin:10px 0 4px; }
.tp-done-fold > summary { list-style:none; display:flex; align-items:center; gap:8px; padding:8px 12px; border-radius:10px; cursor:pointer; user-select:none; color:var(--text3); font-size:12px; font-weight:700; background:var(--bg2); border:1px solid var(--border); }
.tp-done-fold > summary::-webkit-details-marker { display:none; }
.tp-done-fold > summary b { font-size:10px; padding:0 7px; border-radius:999px; background:rgba(62,207,142,.15); color:var(--green); line-height:17px; }
.tp-done-fold > summary .tp-fold-chev { margin-inline-start:auto; }
.tp-done-title { color:var(--green); }
.tp-done-body { margin-top:6px; }
"""
io.open(c, 'w', encoding='utf-8', newline='').write(css)
print('ok')
