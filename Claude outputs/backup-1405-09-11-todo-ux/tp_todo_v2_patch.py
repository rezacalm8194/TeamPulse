import sys, io

root = sys.argv[1]
addon_js = sys.argv[2]
addon_css = sys.argv[3]
p = root + '/app-todos.js'
src = io.open(p, encoding='utf-8').read()
if '_tpTodoHeaderHtml' in src:
    sys.exit('already patched')


def rep(text, old, new, count=1, where=''):
    n = text.count(old)
    if n != count:
        raise SystemExit('pattern count %d != %d (%s): %r' % (n, count, where, old[:90]))
    return text.replace(old, new)


# ── outside renderTodoList ──
src = rep(src, "<span>پیشرفت امروز</span>", "<span>${stats.progressLabel || 'پیشرفت امروز'}</span>", where='progress label')

old_135 = """  return `<section class="todo-135" aria-label="قانون ۱-۳-۵${opts.titleSuffix ? ' ' + escapeHtml(opts.titleSuffix) : ''}">"""
new_135 = """  if (opts.collapsible) {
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
""" + old_135
src = rep(src, old_135, new_135, where='135')

src = rep(src, """  return `<div class="todo-subtasks">
    ${items}""", """  return `<div class="todo-subtasks${list.length ? '' : ' is-empty'}">
    ${items}""", where='subtasks')

# ── inside renderTodoList ──
a = src.index('function renderTodoList(options = {}) {')
b = src.index('function _initTodoDragDrop()', a)
f = src[a:b]

f = rep(f, """  const _allTodos = _db.todos || [];
""", """  const _allTodos = _db.todos || [];
  const _tpBoardExtra = [];
""", where='board extra decl')

f = rep(f, """    const doneToday = _todoIsDoneToday(t, todayKey);
    if (doneToday) completedTodayTotal++;""", """    if (!_tpTodoCatMatch(t)) {
      const _tpS = _todoScheduledDate(t);
      if (!_tpS || _jalaliKey(_tpS) === todayKey) _tpBoardExtra.push(t);
      continue;
    }
    const doneToday = _todoIsDoneToday(t, todayKey);
    if (doneToday) completedTodayTotal++;""", where='cat filter')

f = rep(f, """  const renderTodo = (t) => {""", """  const _tpViewDay = _tpTodoSelectedDay();
  const _tpViewKey = _jalaliKey(_tpViewDay);
  const _tpIsTodayView = _tpViewKey === todayKey;

  const renderTodo = (t) => {""", where='view vars')

f = rep(f, """    const cat = t.category && catMap[t.category] ? catMap[t.category] : null;
""", """    const cat = t.category && catMap[t.category] ? catMap[t.category] : null;
    const tpCatColor = cat ? cat[1] : '';
    const tpSched = _todoScheduledDate(t);
    const tpHideDate = !isOverdue && (!tpSched || _jalaliKey(tpSched) === _tpViewKey || (t._isRepeatPreview && _jalaliKey(t.date_jalali) === _tpViewKey));
    let tpEnd = '';
    try { tpEnd = t.time ? (_todoEndTime(t.time, _todoDurationMinutes(t)) || '') : ''; } catch (e) {}
    const tpTimeCol = (t.time && tpHideDate) ? `<div class="tp-todo-timecol" style="--cat:${tpCatColor || '#60a5fa'}"><b>${escapeHtml(t.time)}</b>${tpEnd ? `<span>${escapeHtml(tpEnd)}</span>` : ''}</div>` : '';
    const tpDateBadge = tpHideDate ? '' : _todoDateBadge(t, todayKey, tomorrowKey, isOverdue);
""", where='render vars')

f = rep(f, """      class="todo-row todo-row-lite"
""", """      class="todo-row todo-row-lite${t._isRepeatPreview ? ' is-preview' : ''}${_tpTodoSubOpenId == t.id ? ' tp-sub-open' : ''}"
""", where='row class')

f = rep(f, """        border-right:3px solid ${leftBorder};
""", """        border-right:3px solid ${leftBorder};${tpCatColor ? `border-left:3px solid ${tpCatColor};` : ''}
""", where='cat border')

f = rep(f, """        <div style="font-size:11px;margin-top:5px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          ${_todoDateBadge(t, todayKey, tomorrowKey, isOverdue)}
        </div>
      </div>
      <div class="row-menu" onclick="event.stopPropagation()">""", """        ${tpDateBadge ? `<div style="font-size:11px;margin-top:5px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">${tpDateBadge}</div>` : ''}
      </div>
      ${tpTimeCol}
      <div class="row-menu" onclick="event.stopPropagation()">""", where='date line')

f = rep(f, """        <div class="row-menu-panel" id="${todoMenuId}">
""", """        <div class="row-menu-panel" id="${todoMenuId}">
          ${_todoCanEdit(t) && !t._isRepeatPreview ? `<div class="row-menu-item" onclick="_tpTodoOpenSubAdd(${t.id})">➕ ریزکار جدید</div>` : ''}
""", where='menu item')

old_head = """  let html = _todoTabsHtml() + _todoStickyAddBoxHtml({
    activeCount,"""
new_head = """  const _tpDayItems = _tpIsTodayView ? null : _tpTodoItemsForDay(_tpViewDay).filter(x => !x._isRepeatPreview);
  const _tpDayDone = _tpDayItems ? _tpDayItems.filter(x => x.done).length : 0;
  let html = _todoTabsHtml() + _todoStickyAddBoxHtml(_tpDayItems ? {
    todayCount: _tpDayItems.length,
    doneCnt: _tpDayDone,
    totalToday: _tpDayItems.length,
    progress: _tpDayItems.length ? Math.round(_tpDayDone / _tpDayItems.length * 100) : 0,
    progressLabel: 'پیشرفت ' + jalaliWeekdayName(_tpViewDay),
  } : {
    activeCount,"""
f = rep(f, old_head, new_head, where='sticky head')
f = rep(f, """  html += _todoStaffOverdueNoticeHtml(todayKey);
""", """  html += _todoStaffOverdueNoticeHtml(todayKey);
  html += _tpTodoHeaderHtml(_tpViewDay);
""", where='header')

f = rep(f, """  if (overdueTodos.length > 0) {
    html += sectionHeader('🚨', 'عقب‌افتاده', `${fa(overdueTodos.length)} کار از قبل`, 'var(--red)');
    html += `<div style="background:rgba(248,113,113,.06);border:1px solid rgba(248,113,113,.2);border-radius:10px;padding:8px;margin-bottom:8px">`;
    html += _todoRenderedListHtml(overdueTodos, 'overdue', renderTodo);
    html += `</div>`;
  }
""", """  if (!_tpIsTodayView) {
    html += _tpTodoDayViewHtml(_tpViewDay, renderTodo);
  } else {
  html += _tpTodoOverdueStripHtml(overdueTodos, renderTodo);
""", where='overdue')

f = rep(f, """    : todayTodos;
  boardTodos.forEach""", """    : todayTodos.concat(_tpBoardExtra);
  boardTodos.forEach""", where='board todos')
f = rep(f, """    canAssign: _todoCanCreateForStaff(guestStaff?.id || ''),
  });""", """    canAssign: _todoCanCreateForStaff(guestStaff?.id || ''),
    collapsible: true,
  });""", where='135 collapsible')

f = rep(f, """      🎉 امروز کاری نداری!""", """      ${_tpTodoCat === 'all' ? '🎉 امروز کاری نداری!' : 'در این دسته برای امروز کاری نیست.'}""", where='empty')
f = rep(f, """      ? _todoRenderedListHtml(regularToday, 'today', renderTodo)""", """      ? _tpTodoTimedSplitHtml(regularToday, 'today', renderTodo)""", where='today timed')

f = rep(f, """  const paging = _todoPagingState(false);""", """  } // پایان نمای امروز

  const paging = _todoPagingState(false);""", where='close view')
f = rep(f, """  setContent(`${_todoCalendarResponsiveCss()}<div class="todo-calendar-shell">${html}</div>`);
  if (!skipMaintenance) _checkTodoReminders();""", """  setContent(`${_todoCalendarResponsiveCss()}<div class="todo-calendar-shell tp-todo-v2">${html}</div>`);
  if (!skipMaintenance) _checkTodoReminders();""", where='shell class')

src = src[:a] + f + src[b:]
src = src.rstrip('\n') + '\n' + io.open(addon_js, encoding='utf-8').read()
io.open(p, 'w', encoding='utf-8', newline='').write(src)

c = root + '/app.css'
css = io.open(c, encoding='utf-8').read()
if 'tp-todo-sticky' not in css:
    css = css.rstrip('\n') + '\n' + io.open(addon_css, encoding='utf-8').read()
    io.open(c, 'w', encoding='utf-8', newline='').write(css)
print('ok')
