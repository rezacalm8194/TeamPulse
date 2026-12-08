// TeamPulse deferred UI — sessions board.
// Loaded when the sessions page opens.
function sessionsBoardFilter(){try{const v=localStorage.getItem('tp_sessions_board_filter')||'all';return ['all','today','open','overdue','no_month'].includes(v)?v:'all';}catch{return 'all';}}

function setSessionsBoardFilter(value){const allowed=new Set(['all','today','open','overdue','no_month']);const next=allowed.has(value)?value:'all';try{localStorage.setItem('tp_sessions_board_filter',next);}catch{}_sessionBoardShown=SESSION_BOARD_COLUMN_CHUNK;renderSessions(currentStudentAccountSearch());}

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

function sessionGroupMatchesBoardFilter(g,filter,todayParts,todayIdx){
  const [ty,tm]=todayParts||_todayJalali();
  if(filter==='today')return _sessEntryActive((todayIdx||_sessionsTodayTodoIndex()).get(Number(g.student_id)));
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
    ['today','امروز','مشتری‌هایی که امروز (یا عقب‌افتاده) کاری در فهرست کارها دارند'],
    ['open','اقدام‌باز','حداقل یک اقدام باز تا جلسه بعد'],
    ['overdue','موعدگذشته','اقدام باز با موعد قبل از امروز'],
    ['no_month','بی‌جلسهٔ‌ماه','در ماه جاری جلالی جلسه‌ای ثبت نشده'],
  ];
  const [,label,tooltip]=filters.find(([id])=>id===active)||filters[0];
  return '<details class="sessions-board-filter-menu"><summary class="btn btn-ghost" title="'+tooltip+'" aria-label="فیلتر بورد جلسات: '+label+'"><svg aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="M4 6h16M7 12h10m-7 6h4"/></svg><span>'+label+'</span></summary><div class="sessions-board-filter-options" role="menu" aria-label="فیلتر بورد جلسات">'+filters.map(([id,short,full])=>'<button type="button" role="menuitemradio" class="'+(active===id?'active':'')+'" title="'+full+'" aria-label="'+full+'" aria-checked="'+(active===id?'true':'false')+'" onclick="setSessionsBoardFilter(\''+id+'\')">'+short+'</button>').join('')+'</div></details>';
}


// ── «امروز» روی ستون هر مشتری: کارهای فهرست کارها که به این مشتری وصل‌اند ──
// تیک همین‌جا همان تیک فهرست کارهاست (همان رکورد کار)، پس هر دو صفحه با هم عوض می‌شوند.
function _sessTodoDateOf(t){return String((t&&(t.scheduled_date||t.scheduledDate||t.date_jalali))||'');}
function _sessTodoIsDone(t){return !!(t&&(t.done||t.status==='completed'||t.status==='late_completed'));}
function _sessTodoIsGone(t){return !t||t.status==='deleted'||!!t.deleted_at||!!t._deleted;}
// کاری که مستقیم به مشتری وصل نیست ولی نام کامل مشتری در عنوانش آمده (مثلاً کار «فاطمه حسن تبار»
// در دسته‌ی مشتریان) هم مال همان مشتری حساب می‌شود. اگر دو مشتری با یک اندازه جور شوند، به هیچ‌کدام نمی‌چسبد.
function _sessNameNorm(v){
  const n=typeof _tpSearchNormalize==='function'?_tpSearchNormalize(v):String(v||'');
  return String(n).toLowerCase().replace(/[\u200c\u200f\u200e]/g,' ').replace(/\s+/g,' ').trim();
}
function _sessCustomerNameMatcher(){
  const list=[];
  ((typeof _db!=='undefined'&&_db&&_db.students)||[]).forEach(s=>{
    if(!s||s.deleted_at||!String(s.name||'').trim()||!String(s.lname||'').trim())return;
    const full=_sessNameNorm(`${s.name} ${s.lname}`); if(full.length<5)return;
    const first=_sessNameNorm(s.name).replace(/ /g,''), last=_sessNameNorm(s.lname).replace(/ /g,'');
    list.push({id:Number(s.id),full,tight:full.replace(/ /g,''),first,last,lastWords:_sessNameNorm(s.lname).split(' ').length});
  });
  // یک حرف اختلاف در نام خانوادگی (مثل «الافیان» / «علافیان»)؛ اسم کوچک باید دقیق باشد.
  const oneOff=(a,b)=>{if(a.length!==b.length||a.length<5)return false;let d=0;for(let i=0;i<a.length;i++){if(a[i]!==b[i]&&++d>1)return false;}return d===1;};
  return title=>{
    const t=_sessNameNorm(title); if(!t)return null;
    const tt=t.replace(/ /g,'');
    let best=null,bestLen=0,tie=false;
    list.forEach(c=>{
      if(!(t.includes(c.full)||tt.includes(c.tight)))return;
      if(c.tight.length>bestLen){best=c.id;bestLen=c.tight.length;tie=false;}
      else if(c.tight.length===bestLen&&c.id!==best)tie=true;
    });
    if(best!=null||tie)return tie?null:best;
    const words=t.split(' ');
    const hits=new Set();
    list.forEach(c=>{
      for(let i=0;i+c.lastWords<words.length;i++){
        if(words[i]!==c.first)continue;
        if(oneOff(words.slice(i+1,i+1+c.lastWords).join(''),c.last)){hits.add(c.id);break;}
      }
    });
    return hits.size===1?[...hits][0]:null;
  };
}
function _sessionsTodayTodoIndex(){
  const todayKey=_jalaliToday();
  const idx=new Map();
  let byName=null;
  ((typeof _db!=='undefined'&&_db&&_db.todos)||[]).forEach(t=>{
    if(_sessTodoIsGone(t))return;
    let sid=t.student_id==null||t.student_id===''?NaN:Number(t.student_id);
    if(!Number.isFinite(sid)){
      if(!byName)byName=_sessCustomerNameMatcher();
      const m=byName(t.title); if(m==null)return; sid=m;
    }
    const d=_sessTodoDateOf(t); const k=d?_jalaliKey(d):0; if(!k)return;
    const done=_sessTodoIsDone(t);
    let e=idx.get(sid); if(!e){e={items:[],next:null};idx.set(sid,e);}
    if(k===todayKey)e.items.push({t,k,state:done?'done':'today'});
    else if(k<todayKey&&!done&&!t.archived)e.items.push({t,k,state:'overdue'});
    else if(k>todayKey&&!done&&(!e.next||k<e.next.k))e.next={t,k};
  });
  const rank={overdue:0,today:1,done:2};
  idx.forEach(e=>e.items.sort((a,b)=>rank[a.state]-rank[b.state]||a.k-b.k||String(a.t.time||'99').localeCompare(String(b.t.time||'99'))));
  return idx;
}
function _sessEntryActive(e){return !!(e&&e.items.length);}
if(!window._sessTodayExpanded)window._sessTodayExpanded=new Set();
function _sessToggleTodayExpand(ev,sid){
  try{ev&&ev.stopPropagation();}catch(_){}
  const s=window._sessTodayExpanded; const n=Number(sid);
  if(s.has(n))s.delete(n);else s.add(n);
  _sessionsRefreshTodayStrips();
}
// بعد از تیک یک کار، اگر واقعاً انجام شد، پیشنهاد «ثبت جلسه» در همان ستون نشان داده می‌شود.
function _sessTodoAskResolve(){
  const a=window._sessTodoAsk; if(!a||a.ready)return;
  if(Date.now()-a.at>10*60*1000){window._sessTodoAsk=null;return;}
  const t=((_db&&_db.todos)||[]).find(x=>String(x.id)===String(a.id));
  if(!t){window._sessTodoAsk=null;return;}
  // کار تکراری: خودِ کار به نوبت بعد می‌رود و تاریخش عوض می‌شود.
  if(_sessTodoIsDone(t)||_sessTodoDateOf(t)!==a.beforeDate)a.ready=true;
}
function _sessionTodayStripInner(sid,e){
  const ask=window._sessTodoAsk&&window._sessTodoAsk.ready&&Number(window._sessTodoAsk.sid)===Number(sid)?window._sessTodoAsk:null;
  const sw=(typeof META!=='undefined'&&META.sessionSingular)||'جلسه';
  let html='';
  const items=(e&&e.items)||[];
  if(items.length){
    const open=window._sessTodayExpanded.has(Number(sid));
    const shown=open?items:items.slice(0,3);
    html+=shown.map(({t,state})=>{
      const d=_sessTodoDateOf(t);
      const time=t.time?' · '+fa(escapeHtml(String(t.time).slice(0,5))):'';
      const meta=state==='done'?'انجام شد'+time:(state==='overdue'?'عقب‌افتاده از '+DateService.disp(d):'امروز'+time);
      const label=(state==='done'?'برداشتن تیک: ':'انجام شد: ')+(t.title||'کار');
      return `<div class="scn-today-item is-${state}">
        <button type="button" class="scn-today-tick" onclick="_sessToggleTodayTodo(event,${JSON.stringify(String(t.id)).replace(/"/g,'&quot;')},${Number(sid)})" aria-label="${escapeAttr(label)}" title="${state==='done'?'برداشتن تیک':'انجام شد — در فهرست کارها هم تیک می‌خورد'}">${state==='done'?'✓':''}</button>
        <div class="scn-today-text"><span class="scn-today-meta">${meta}</span><span class="scn-today-title">${escapeHtml(t.title||'(بدون عنوان)')}</span></div>
      </div>`;
    }).join('');
    if(items.length>3)html+=`<button type="button" class="scn-today-more" onclick="_sessToggleTodayExpand(event,${Number(sid)})">${open?'بستن':'+'+fa(items.length-3)+' کار دیگر'}</button>`;
  } else if(e&&e.next){
    const d=_sessTodoDateOf(e.next.t);
    html+=`<div class="scn-today-next" title="${escapeAttr(e.next.t.title||'')}">کار بعدی: ${escapeHtml(jalaliWeekdayName(d)||'')} ${DateService.disp(d)}</div>`;
  }
  if(ask){
    html+=`<div class="scn-today-ask" role="status"><span>کار انجام شد. ${escapeHtml(sw)}‌اش رو ثبت کنی؟</span><div class="scn-today-ask-btns"><button type="button" class="btn btn-primary btn-sm" onclick="_sessTodoAskSession(event,${Number(sid)})">ثبت ${escapeHtml(sw)}</button><button type="button" class="btn btn-ghost btn-sm" onclick="_sessTodoAskDismiss(event)">نه</button></div></div>`;
  }
  return html;
}
function _sessionTodayStripHtml(sid,e){return `<div class="scn-today" data-student-id="${Number(sid)}">${_sessionTodayStripInner(sid,e)}</div>`;}
function _sessionsRefreshTodayStrips(){
  const board=document.getElementById('sessions-board'); if(!board)return;
  _sessTodoAskResolve();
  const idx=_sessionsTodayTodoIndex();
  board.querySelectorAll('.scn-today[data-student-id]').forEach(el=>{
    const sid=Number(el.dataset.studentId); const e=idx.get(sid);
    el.innerHTML=_sessionTodayStripInner(sid,e);
    const col=el.closest('.session-column'); if(col)col.classList.toggle('has-today-todo',_sessEntryActive(e));
  });
}
async function _sessToggleTodayTodo(ev,id,sid){
  try{ev&&ev.stopPropagation();ev&&ev.preventDefault&&ev.preventDefault();}catch(_){}
  const btn=ev&&ev.currentTarget; if(btn)btn.disabled=true;
  try{
    try{if(typeof _tpEnsureChunk==='function')await _tpEnsureChunk('app-todos.js');}catch(_){showToast('بارگذاری فهرست کارها ناموفق بود','error');return;}
    const t=((_db&&_db.todos)||[]).find(x=>String(x.id)===String(id)); if(!t)return;
    const wasDone=_sessTodoIsDone(t); const d=_sessTodoDateOf(t);
    window._sessTodoAsk=wasDone?null:{id:String(id),sid:Number(sid),title:String(t.title||''),beforeDate:d,at:Date.now(),ready:false};
    const needsForm=typeof _todoCompletionRequiresForm==='function'&&_todoCompletionRequiresForm(t);
    if(!wasDone&&!needsForm&&d&&_jalaliKey(d)<_jalaliToday()&&typeof _resolveOverdueTodo==='function')await _resolveOverdueTodo(id,'done');
    else if(typeof _toggleTodo==='function')await _toggleTodo(id);
  }catch(e){console.error('[TeamPulse] sessions board todo tick failed:',e);}
  finally{if(btn&&btn.isConnected)btn.disabled=false;_sessionsRefreshTodayStrips();}
}
// «+ کار برای این مشتری» از منوی ⋯ ستون: پنجره‌ی کار جدید با مشتری انتخاب‌شده و تاریخ امروز.
async function _sessAddTodoForCustomer(sid){
  try{if(typeof _tpEnsureChunk==='function')await _tpEnsureChunk('app-todos.js');}catch(_){showToast('بارگذاری فهرست کارها ناموفق بود','error');return;}
  if(typeof openAddTodo==='function')openAddTodo(typeof _todayJalaliStr==='function'?_todayJalaliStr():'','',0,Number(sid));
}
function _sessTodoAskDismiss(ev){try{ev&&ev.stopPropagation();}catch(_){}window._sessTodoAsk=null;_sessionsRefreshTodayStrips();}
function _sessTodoAskSession(ev,sid){
  try{ev&&ev.stopPropagation();}catch(_){}
  const a=window._sessTodoAsk; window._sessTodoAsk=null; _sessionsRefreshTodayStrips();
  openAddSessionGeneral(Number(sid),a&&Number(a.sid)===Number(sid)?a.title:'');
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
  // کارهای فهرست کارها برای نوار «امروز» هر ستون. اگر هنوز بار نشده‌اند،
  // فیلتر «امروز» منتظر می‌ماند؛ بقیه حالت‌ها اول بُرد را نشان می‌دهند و بعد تازه می‌شوند.
  let _todosReady = typeof _tpPartLoaded !== 'function' || _tpPartLoaded('todos');
  if (!_todosReady && boardFilter === 'today' && typeof _ensureDocumentParts === 'function') {
    try { await _ensureDocumentParts(['todos']); } catch (e) {}
    _todosReady = true;
  }
  const todayIdx = _sessionsTodayTodoIndex();
  const todayParts = _todayJalali();
  groupsSorted = groupsSorted.filter(g => sessionGroupMatchesBoardFilter(g, boardFilter, todayParts, todayIdx));
  // مشتری‌هایی که امروز کار دارند اول بُرد می‌آیند (ترتیب ذخیره‌شده عوض نمی‌شود).
  const _hasToday = g => _sessEntryActive(todayIdx.get(Number(g.student_id)));
  groupsSorted = [...groupsSorted.filter(_hasToday), ...groupsSorted.filter(g => !_hasToday(g))];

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
    const _todayEntry = todayIdx.get(Number(g.student_id));
    const _floated = _sessEntryActive(_todayEntry);
    html += `
    <div class="session-column${_floated ? ' has-today-todo' : ''}" data-student-id="${g.student_id}"${_floated ? ' data-floated="1"' : ''}>
      <div class="session-column-header">
        <div class="scn-title-row">
          <span class="scn-drag" title="${_floated ? 'امروز با این مشتری کار داری؛ برای همین اول بُرد آمده' : 'برای تغییر ترتیب، بکش و رها کن'}" aria-hidden="true">⠿</span>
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
              <button type="button" onclick="_sessAddTodoForCustomer(${g.student_id})">✅ کار برای این ${_entityWord()}</button>
              <button type="button" onclick="openTopics(${g.student_id}, ${_nameArg})">📌 موضوعات مهم</button>
              <button type="button" onclick="openKeyEvents(${g.student_id}, ${_nameArg})">🌟 رویدادهای مهم</button>
              <button type="button" onclick="openSessionsSummary(${g.student_id}, ${_nameArg})">📋 خلاصه کل ${META.sessionPlural||'جلسات'}</button>
              <button type="button" onclick="openEvaluation(${g.student_id}, ${_nameArg})">📊 ارزیابی عملکرد</button>
              <button type="button" class="scn-menu-danger" onclick="archiveStudent(${g.student_id}, ${_nameArg})">📦 بایگانی این ${_entityWord()}</button>
            </div>
          </details>
        </div>
        ${_sessionTodayStripHtml(g.student_id, _todayEntry)}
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
  if (!_todosReady && !window._tpSessTodosLoading && typeof _ensureDocumentParts === 'function') {
    window._tpSessTodosLoading = _ensureDocumentParts(['todos']).catch(() => {}).then(() => {
      if (currentPage === 'students' && _studentsTab === 'sessions' && document.getElementById('sessions-board') &&
          (typeof _tpPartLoaded !== 'function' || _tpPartLoaded('todos'))) {
        return renderSessions(currentStudentAccountSearch());
      }
    }).finally(() => { window._tpSessTodosLoading = null; });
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
    const handle = col.dataset.floated === '1' ? null : col.querySelector('.scn-drag');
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
  // Columns floated to the front for today's todos keep their saved slot.
  const visible = [...board.querySelectorAll('.session-column[data-student-id]:not([data-floated="1"])')].map(el => +el.dataset.studentId).filter(id => Number.isFinite(id));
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


