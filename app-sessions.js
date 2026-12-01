// TeamPulse deferred UI — sessions board.
// Loaded when the sessions page opens.
function sessionsBoardFilter(){try{const v=localStorage.getItem('tp_sessions_board_filter')||'all';return ['all','open','overdue','no_month'].includes(v)?v:'all';}catch{return 'all';}}

function setSessionsBoardFilter(value){const allowed=new Set(['all','open','overdue','no_month']);const next=allowed.has(value)?value:'all';try{localStorage.setItem('tp_sessions_board_filter',next);}catch{}_sessionBoardShown=SESSION_BOARD_COLUMN_CHUNK;renderSessions(currentStudentAccountSearch());}

if(!window._expandedSessionCols) window._expandedSessionCols = new Set();
function toggleSessionsColumnExpand(ev, studentId){
  try{ if(ev){ ev.stopPropagation(); if(ev.preventDefault) ev.preventDefault(); } }catch(_){}
  try{
    if(!window._expandedSessionCols) window._expandedSessionCols = new Set();
    const id = Number(studentId);
    if(window._expandedSessionCols.has(id)) window._expandedSessionCols.delete(id);
    else window._expandedSessionCols.add(id);
    const cur = (typeof currentStudentAccountSearch==='function') ? currentStudentAccountSearch() : '';
    const tops = {};
    try{
      document.querySelectorAll('.session-column[data-student-id]').forEach(col=>{
        const b = col.querySelector('.session-column-body');
        if(b) tops[col.dataset.studentId] = b.scrollTop;
      });
    }catch(_){}
    Promise.resolve(renderSessions(cur)).then(()=>{
      try{
        Object.entries(tops).forEach(([sid, top])=>{
          if(String(sid) === String(id)) return;
          const b = document.querySelector('.session-column[data-student-id="'+sid+'"] .session-column-body');
          if(b) b.scrollTop = top;
        });
      }catch(_){}
    });
  }catch(_){}
}

function sessionGroupMatchesBoardFilter(g,filter,todayParts){
  const [ty,tm]=todayParts||_todayJalali();
  const fus=(g.sessions||[]).flatMap(s=>s.followups||[]);
  if(filter==='open')return fus.some(f=>!f.done);
  if(filter==='overdue')return fus.some(f=>_sessionFollowupOverdue(f));
  if(filter==='no_month')return !(g.sessions||[]).some(s=>{const[y,m]=_jalaliParse(s.date_jalali||'');return y===ty&&m===tm;});
  if(filter==='key')return (g.sessions||[]).some(s=>s.importance==='key'||s.flagged);
  return true;
}

function sessionsBoardFilterHtml(active){
  const filters=[
    ['all','همه','همه ستون‌ها'],
    ['open','اقدام‌باز','حداقل یک اقدام باز تا جلسه بعد'],
    ['overdue','موعدگذشته','اقدام باز با موعد قبل از امروز'],
    ['no_month','بی‌جلسهٔ‌ماه','در ماه جاری جلالی جلسه‌ای ثبت نشده'],
  ];
  const [,label,tooltip]=filters.find(([id])=>id===active)||filters[0];
  return '<details class="sessions-board-filter-menu"><summary class="btn btn-ghost" title="'+tooltip+'" aria-label="فیلتر بورد جلسات: '+label+'"><svg aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="M4 6h16M7 12h10m-7 6h4"/></svg><span>'+label+'</span></summary><div class="sessions-board-filter-options" role="menu" aria-label="فیلتر بورد جلسات">'+filters.map(([id,short,full])=>'<button type="button" role="menuitemradio" class="'+(active===id?'active':'')+'" title="'+full+'" aria-label="'+full+'" aria-checked="'+(active===id?'true':'false')+'" onclick="setSessionsBoardFilter(\''+id+'\')">'+short+'</button>').join('')+'</div></details>';
}


async function renderSessions(search = '') {
  const boardFilter = sessionsBoardFilter();
  const prevScroll = document.getElementById('sessions-board')?.scrollLeft || 0;
  updateTopbarActions(`
    <div class="table-search stu-topbar-search" style="margin-left:8px">
      <span class="search-toggle-icon" style="color:var(--text3)">🔍</span>
      <input placeholder="جستجوی ${_entityWord()}..." oninput="queueRenderSessions(this.value)" value="${escapeHtml(search)}">
    </div>
    ${sessionsBoardFilterHtml(boardFilter)}
    <div style="display:flex;align-items:stretch;border:1px solid var(--border2);border-radius:12px;overflow:hidden;background:var(--bg2);flex-shrink:0">
      <button class="btn btn-primary" onclick="openAddSessionGeneral()" style="border-radius:0;border:none;box-shadow:none">+ ثبت ${META.sessionSingular || 'جلسه'}</button>
      <button class="btn btn-ghost" onclick="openStudentModal()" style="border-radius:0;border:0;border-right:1px solid var(--border2)">+ افزودن ${_entityWord()}</button>
    </div>
  `);
  if (boardFilter === 'all') {
    await Promise.all(['students', 'sessions'].map(key => _ensureBusinessPartLoaded(key)));
  } else {
    setContent('<div class="loading sessions-board-filter-loading">در حال تکمیل فیلتر بورد جلسات…</div>');
    await _ensureCompleteBusinessParts(['students', 'sessions']);
  }
  const sessionPaging = _businessPagingState('sessions');
  allStudents = await window.api.students.getAll();
  const groups = await window.api.sessions.getAll();
  const keyOnes = await window.api.sessions.keyOnes();

  let html = studentSectionNav('sessions');

  // ── Board: students as vertical columns, in stable user-defined order ────
  const savedOrder = await window.api.sessions.getOrder();
  let groupsSorted;
  if (savedOrder && savedOrder.length) {
    const byId = new Map(groups.map(g => [g.student_id, g]));
    groupsSorted = savedOrder.map(id => byId.get(id)).filter(Boolean);
    const missing = groups.filter(g => !savedOrder.includes(g.student_id));
    missing.forEach(g => groupsSorted.push(g));
    // Customers added after the order was last saved are shown at the end;
    // store them there so the saved order covers everyone (owner only,
    // append-only — nothing already saved moves).
    if (missing.length && !_teamAccessSession()) {
      try { await window.api.sessions.setOrder([...savedOrder, ...missing.map(g => g.student_id)]); } catch (e) {}
    }
  } else {
    groupsSorted = groups.slice();
  }

  if (search) {
    groupsSorted = groupsSorted.filter(g => _tpPersonNameMatches(g, search));
  }
  const todayParts = _todayJalali();
  groupsSorted = groupsSorted.filter(g => sessionGroupMatchesBoardFilter(g, boardFilter, todayParts));

  if (groupsSorted.length === 0) {
    setContent(html + `<div class="empty"><span>🔍</span>چیزی پیدا نشد</div>`);
    return;
  }
  const _boardCap = Math.max(SESSION_BOARD_COLUMN_CHUNK, Number(_sessionBoardShown || SESSION_BOARD_COLUMN_CHUNK));
  const _boardHidden = Math.max(0, groupsSorted.length - _boardCap);
  groupsSorted = groupsSorted.slice(0, _boardCap);
  window._sessionBoardHiddenCount = _boardHidden;

  // Compute open followup counts per student
  const followupCounts = {};
  const overdueCounts = {};
  groupsSorted.forEach(g => {
    let openCount = 0, overdueCount = 0;
    g.sessions.forEach(s => { (s.followups||[]).forEach(f => { if (!f.done) { openCount++; if (_sessionFollowupOverdue(f)) overdueCount++; } }); });
    followupCounts[g.student_id] = openCount;
    overdueCounts[g.student_id] = overdueCount;
  });

  html += `<div class="sessions-board" id="sessions-board">`;
  groupsSorted.forEach(g => {
    const openFU = followupCounts[g.student_id] || 0;
    const odFU = overdueCounts[g.student_id] || 0;
    const _nameArg = escapeAttr((g.name) + ' ' + (g.lname));
    html += `
    <div class="session-column" data-student-id="${g.student_id}">
      <div class="session-column-header">
        <div class="scn-title-row">
          <span class="scn-drag" title="برای تغییر ترتیب، بکش و رها کن" aria-hidden="true">⠿</span>
          <span class="scn-name">${escapeHtml(g.name)} ${escapeHtml(g.lname)}</span>
          ${studentBoardPinHtml(g.student_id)}
          <span class="scn-count" title="تعداد ${META.sessionPlural||'جلسات'}">${fa(g.sessions.length)} ${META.sessionSingular||'جلسه'}</span>
        </div>
        <div class="scn-actions-row">
          ${openFU > 0 ? `<button type="button" class="session-fu-badge${odFU>0?' is-overdue':''}" title="${odFU>0 ? fa(odFU)+' اقدام موعدگذشته — ' : ''}مشاهده اقدامات باز" onclick="openStudentFollowups(${g.student_id}, ${_nameArg})">${fa(openFU)} اقدام باز</button>` : ''}
          <button type="button" class="session-column-add" onclick="openAddSessionGeneral(${g.student_id})">+ ${META.sessionSingular||'جلسه'}</button>
          <details class="scn-menu">
            <summary class="scn-menu-btn" title="گزینه‌های بیشتر" aria-label="گزینه‌های بیشتر برای ${escapeHtml(g.name)} ${escapeHtml(g.lname)}">⋯</summary>
            <div class="scn-menu-panel">
              <button type="button" onclick="openTopics(${g.student_id}, ${_nameArg})">📌 موضوعات مهم</button>
              <button type="button" onclick="openKeyEvents(${g.student_id}, ${_nameArg})">🌟 رویدادهای مهم</button>
              <button type="button" onclick="openSessionsSummary(${g.student_id}, ${_nameArg})">📋 خلاصه کل ${META.sessionPlural||'جلسات'}</button>
              <button type="button" onclick="openEvaluation(${g.student_id}, ${_nameArg})">📊 ارزیابی عملکرد</button>
              <button type="button" class="scn-menu-danger" onclick="archiveStudent(${g.student_id}, ${_nameArg})">📦 بایگانی این ${_entityWord()}</button>
            </div>
          </details>
        </div>
      </div>
      <div class="session-column-body">
        ${g.sessions.length === 0
          ? `<div class="empty" style="padding:14px;font-size:11px"><span>📅</span>هنوز ${META.sessionSingular||'جلسه'}‌ای ثبت نشده</div>`
          : (() => { const _isExp = !!(window._expandedSessionCols && window._expandedSessionCols.has(g.student_id)); const _vis = _isExp ? g.sessions : g.sessions.slice(0, 8); const _hid = g.sessions.length - _vis.length; const _totalExtra = g.sessions.length - 8; return _vis.map(s => { const _ct = _sessionCardText(s); return `
          <div class="session-card ${s.importance==='key' ? 'key' : ''}" onclick="openSessionDetail(${s.id})">
            <div class="sc-date">${s.importance==='key' ? '⭐ ' : ''}${DateService.disp(s.date_jalali)} <span style="color:var(--text3);font-weight:400">(${jalaliWeekdayName(s.date_jalali)})</span></div>
            <div class="sc-title${_ct.fromNote ? ' sc-title-from-note' : ''}"${_ct.fromNote ? ' title="عنوان ندارد؛ خط اول یادداشت"' : ''}>${escapeHtml(_ct.title) || '(بدون عنوان)'}</div>
            ${_ct.rest ? `<div class="sc-excerpt">${escapeHtml(excerpt(_ct.rest, 60))}</div>` : ''}
          </div>`; }).join('') + (!_isExp && _hid > 0 ? `<button type="button" class="btn btn-ghost btn-sm" style="width:100%;margin-top:6px" onclick="toggleSessionsColumnExpand(event, ${g.student_id})">+${fa(_hid)} جلسه دیگر</button>` : '') + (_isExp && _totalExtra > 0 ? `<button type="button" class="btn btn-ghost btn-sm" style="width:100%;margin-top:6px" onclick="toggleSessionsColumnExpand(event, ${g.student_id})">▲ بستن</button>` : ''); })()}
      </div>
    </div>`;
  });
  if (window._sessionBoardHiddenCount > 0) {
    html += '<div id="sessions-board-sentinel" aria-hidden="true" style="flex:0 0 1px;width:1px;min-width:1px;align-self:stretch;opacity:0;pointer-events:none"></div>';
  }
  html += `</div>`;

  // ── Key sessions summary — horizontal scroll AFTER board ──────────────
  if (!search && keyOnes.length > 0) {
    html += `
    <div class="detail-section key-sessions-panel" id="key-sessions-panel" style="border-color:var(--amber);margin-top:24px;background:linear-gradient(135deg,var(--bg2) 0%,rgba(251,191,36,.05) 100%)">
      <button class="key-sessions-toggle" onclick="toggleKeySessionsPanel()" aria-expanded="${_keySessionsExpanded ? 'true' : 'false'}">
        <span>⭐ نکات مهم و کلیدی</span>
        <span class="key-sessions-count">${fa(keyOnes.length)} مورد</span>
        <span class="key-sessions-arrow">${_keySessionsExpanded ? '−' : '+'}</span>
      </button>
      <div class="key-sessions-row" id="key-sessions-row" style="${_keySessionsExpanded ? '' : 'display:none'}">
        ${_keySessionsExpanded ? keyOnes.map(s => { const _ct = _sessionCardText(s); return `
          <div class="key-session-card" onclick="openSessionDetail(${s.id})">
            <div class="ks-top">
              <span class="ks-name">${escapeHtml(s.name)} ${escapeHtml(s.lname)}</span>
              <span class="ks-date">${DateService.disp(s.date_jalali)}</span>
            </div>
            <div class="ks-title${_ct.fromNote ? ' sc-title-from-note' : ''}">${escapeHtml(_ct.title) || '(بدون عنوان)'}</div>
            <div class="ks-excerpt">${_ct.fromNote ? escapeHtml(excerpt(_ct.rest)) : renderRich(excerpt(s.note))}</div>
          </div>`; }).join('') : ''}
      </div>
    </div>`;
  }

  // Column counts («N جلسه», «اقدام باز») need every session. Instead of a
  // «دریافت جلسات بیشتر» button, fetch the rest once in the background —
  // and only if rows are really missing (a cached device often has them all).
  const _sessLocal = Array.isArray(_db?.sessions) ? _db.sessions.length : 0;
  const _sessTotal = Number(sessionPaging.serverTotal || 0);
  const _sessMissing = !sessionPaging.done && !(_sessTotal > 0 && _sessLocal >= _sessTotal);
  const _walkRecentlyFailed = Date.now() - Number(window._tpSessionsBoardWalkFailedAt || 0) < 60000;
  setContent((html || `<div class="empty"><span>📅</span>${_entityWord()}‌ای ثبت نشده</div>`) +
    (_sessMissing && !_walkRecentlyFailed ? `<div class="sessions-board-loading-more" role="status">در حال دریافت بقیه ${META.sessionPlural||'جلسات'}…</div>` : ''));
  if (_sessMissing && !_walkRecentlyFailed && !window._tpSessionsBoardWalk) {
    window._tpSessionsBoardWalk = (async () => {
      try {
        await _ensureCompleteBusinessParts(['sessions']);
        if (!_businessPagingState('sessions').done) window._tpSessionsBoardWalkFailedAt = Date.now();
      } catch (e) {
        window._tpSessionsBoardWalkFailedAt = Date.now();
      }
      if (currentPage === 'students' && _studentsTab === 'sessions' && document.getElementById('sessions-board')) {
        await renderSessions(currentStudentAccountSearch());
      }
    })().finally(() => { window._tpSessionsBoardWalk = null; });
  }
  if (!search) initSessionsDragDrop();
  _tpBindLazyLoaders();

  const board = document.getElementById('sessions-board');
  if (board) board.scrollLeft = prevScroll;
  if (!search && !_keySessionsExpanded) {
    requestAnimationFrame(() => {
      const contentEl = document.getElementById('content');
      if (contentEl) contentEl.scrollTop = 0;
    });
  }

  if (search) {
    requestAnimationFrame(() => {
      const si = document.querySelector('#topbar-actions .table-search input, #tp-page-search .table-search input') ||
                 document.querySelector('.table-search input');
      if (si) { si.focus(); try { si.setSelectionRange(search.length, search.length); } catch(e){} }
    });
  }
}


function toggleKeySessionsPanel() {
  _keySessionsExpanded = !_keySessionsExpanded;
  renderSessions().then(() => {
    if (!_keySessionsExpanded) return;
    requestAnimationFrame(() => {
      const panel = document.getElementById('key-sessions-panel');
      if (!panel) return;
      panel.setAttribute('tabindex', '-1');
      panel.focus({ preventScroll: true });
      panel.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' });
    });
  });
}


function initSessionsDragDrop() {
  const board = document.getElementById('sessions-board');
  if (!board) return;
  let dragEl = null;
  const rtl = (() => { try { return getComputedStyle(board).direction === 'rtl'; } catch (e) { return true; } })();

  board.querySelectorAll('.session-column').forEach(col => {
    // Only the ⠿ handle starts a drag, so selecting text or clicking a
    // header button never moves the column by accident.
    const handle = col.querySelector('.scn-drag');
    if (handle) {
      const arm = () => { col.draggable = true; };
      const disarm = () => { if (dragEl !== col) col.draggable = false; };
      handle.addEventListener('mousedown', arm);
      handle.addEventListener('touchstart', arm, { passive: true });
      handle.addEventListener('mouseup', disarm);
      handle.addEventListener('mouseleave', disarm);
    }
    col.addEventListener('dragstart', (e) => {
      if (!col.draggable) { e.preventDefault(); return; }
      dragEl = col;
      col.style.opacity = '0.4';
    });
    col.addEventListener('dragend', () => {
      col.style.opacity = '';
      col.draggable = false;
      const moved = dragEl === col;
      dragEl = null;
      if (moved) saveSessionsOrder();
    });
    col.addEventListener('dragover', (e) => {
      if (!dragEl) return;
      e.preventDefault();
      if (dragEl === col) return;
      const rect = col.getBoundingClientRect();
      const mid = rect.left + rect.width / 2;
      // In RTL the first DOM child is the rightmost column: "before" is the
      // right half of the hovered column.
      const before = rtl ? e.clientX > mid : e.clientX < mid;
      board.insertBefore(dragEl, before ? col : col.nextSibling);
    });
  });
}

// The board shows only some columns (first chunk, or a filter's matches).
// Re-slot the visible columns inside the full saved order so the positions
// of columns that are not on screen are kept.
function _mergeSessionsBoardOrder(saved, visible) {
  const vis = (Array.isArray(visible) ? visible : []).map(Number).filter(Number.isFinite);
  const visSet = new Set(vis);
  const seen = new Set();
  const base = [];
  (Array.isArray(saved) ? saved : []).forEach(id => {
    const n = Number(id);
    if (Number.isFinite(n) && !seen.has(n)) { seen.add(n); base.push(n); }
  });
  vis.forEach(id => { if (!seen.has(id)) { seen.add(id); base.push(id); } });
  let i = 0;
  return base.map(id => (visSet.has(id) ? vis[i++] : id));
}

async function saveSessionsOrder() {
  const board = document.getElementById('sessions-board');
  if (!board) return;
  const visible = [...board.querySelectorAll('.session-column[data-student-id]')].map(el => +el.dataset.studentId).filter(id => Number.isFinite(id));
  if (!visible.length) return;
  let saved = [];
  try { saved = (await window.api.sessions.getOrder()) || []; } catch (e) { saved = []; }
  await window.api.sessions.setOrder(_mergeSessionsBoardOrder(saved, visible));
}

// Board ⋯ menus and the filter menu: close on outside click, Escape, or
// after picking an item.
if (!window._tpSessionsMenuCloserBound) {
  window._tpSessionsMenuCloserBound = true;
  const closeMenus = (except) => {
    document.querySelectorAll('details.scn-menu[open], details.sessions-board-filter-menu[open]').forEach(d => {
      if (d !== except) d.removeAttribute('open');
    });
  };
  document.addEventListener('click', (e) => {
    const t = e.target;
    const menu = t && t.closest ? t.closest('details.scn-menu, details.sessions-board-filter-menu') : null;
    if (menu && t.closest('.scn-menu-panel button')) { setTimeout(() => menu.removeAttribute('open'), 0); return; }
    closeMenus(menu);
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenus(null); });
}


