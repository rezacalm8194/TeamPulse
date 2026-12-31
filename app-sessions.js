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
  if(filter==='no_month'){
    const stu=(_db.students||[]).find(x=>Number(x.id)===Number(g.student_id));
    if(typeof _studentIsPaused==='function'&&_studentIsPaused(stu))return false;
    return !(g.sessions||[]).some(s=>{const[y,m]=_jalaliParse(s.date_jalali||'');return y===ty&&m===tm;});
  }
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
// _sessNameNorm و _sessCustomerNameMatcher در app.js هستند (پنجره‌ی کار جدید هم از آن‌ها استفاده می‌کند).
function _sessionsTodayTodoIndex(){
  const todayKey=_jalaliToday();
  const idx=new Map();
  let byName=null;
  ((typeof _db!=='undefined'&&_db&&_db.todos)||[]).forEach(t=>{
    if(_sessTodoIsGone(t))return;
    let sid=t.student_id==null||t.student_id===''?NaN:Number(t.student_id);
    if(!Number.isFinite(sid)){
      // تطبیق با اسم فقط برای کارهای دسته‌ی «مشتریان»؛ کار شخصی/کاری که اسم مشتری را دارد
      // فقط وقتی روی ستون می‌آید که واقعاً به مشتری وصل شده باشد (۱۴۰۵/۰۹/۱۷).
      if(t.category!=='clients')return;
      if(!byName)byName=_sessCustomerNameMatcher();
      const m=byName(t.title); if(m==null)return; sid=m;
    }
    const d=_sessTodoDateOf(t); const k=d?_jalaliKey(d):0; if(!k)return;
    const done=_sessTodoIsDone(t);
    let e=idx.get(sid); if(!e){e={items:[],next:null};idx.set(sid,e);}
    if(k===todayKey)e.items.push({t,k,state:done?'done':'today'});
    else if(k<todayKey&&!done&&!t.archived)e.items.push({t,k,state:'overdue'});
    else if(k>todayKey&&!done&&(!e.next||k<e.next.k))e.next={t,k};
    // «بعدی» روی سر ستون: نزدیک‌ترین تاریخ بعد از امروز، با حساب نوبت بعدی کارهای تکراری.
    // یادآورهای خودکار (سررسید پرداخت، تجدید پکیج: source = auto_…) جلسه نیستند؛ در «بعدی» حساب نمی‌شوند.
    if(!done&&!t._snapshot&&!t._occurrence&&!String(t.source||'').startsWith('auto_')){
      let nk=0,nd='';
      if(k>todayKey){nk=k;nd=d;}
      else if(t.repeat&&t.repeat!=='none'&&typeof _calcNextRepeatDate==='function'){
        try{const x=_calcNextRepeatDate(t);const xk=x?_jalaliKey(x):0;if(xk>todayKey){nk=xk;nd=x;}}catch(_){}
      }
      if(nk&&(!e.nextMeet||nk<e.nextMeet.k||(nk===e.nextMeet.k&&String(t.time||'99')<String(e.nextMeet.t.time||'99'))))e.nextMeet={t,k:nk,d:nd};
    }
  });
  const rank={overdue:0,today:1,done:2};
  idx.forEach(e=>e.items.sort((a,b)=>rank[a.state]-rank[b.state]||a.k-b.k||String(a.t.time||'99').localeCompare(String(b.t.time||'99'))));
  return idx;
}
// یادآورهای خودکار مالی (سررسید پرداخت / تجدید پکیج، source = auto_…) جلسه نیستند (۱۴۰۵/۰۹/۲۰):
// تیکشان «یادداشت جلسه» نمی‌خواهد، در خلاصه‌ی امروز «جلسه‌ی ثبت‌نشده» نمی‌سازند و «+ ثبت جلسه» تیکشان نمی‌زند.
function _sessTodoIsAuto(t){return String((t&&t.source)||'').startsWith('auto_');}
function _sessEntryActive(e){return !!(e&&e.items.length);}
function _sessNextMeetInner(e){
  const n=e&&e.nextMeet; if(!n)return '';
  const tomorrow=(()=>{try{const x=_calcNextRepeatDate({repeat:'daily',date_jalali:_todayJalaliStr()});return x?_jalaliKey(x):0;}catch(_){return 0;}})();
  const day=n.k===tomorrow?'فردا':(jalaliWeekdayName(n.d)||'');
  const time=n.t.time?' · '+fa(escapeHtml(String(n.t.time).slice(0,5))):'';
  return `🗓 بعدی: ${escapeHtml(day)} ${DateService.disp(n.d)}${time}`;
}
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
      const auto=_sessTodoIsAuto(t); const idq=JSON.stringify(String(t.id)).replace(/"/g,'&quot;');
      // سررسید مالی: تیک ← پنجره‌ی «ثبت دریافت این قسط / فقط ببند»؛ کلیک روی متن ← پنجره‌ی مالی مشتری.
      const tickFn=auto&&state!=='done'?'_sessAutoDueTick':'_sessToggleTodayTodo';
      return `<div class="scn-today-item is-${state}${auto?' is-auto':''}">
        <button type="button" class="scn-today-tick" onclick="${tickFn}(event,${idq},${Number(sid)})" aria-label="${escapeAttr(label)}" title="${state==='done'?'برداشتن تیک':auto?'پرداخت شد؟ — ثبت دریافت این قسط یا فقط بستن':'انجام شد — در فهرست کارها هم تیک می‌خورد'}">${state==='done'?'✓':''}</button>
        <button type="button" class="scn-today-text scn-today-open" onclick="${auto?`_sessFinPopup(event,${Number(sid)})`:`_sessOpenPrep(event,${Number(sid)},${idq})`}" title="${auto?'وضعیت مالی این مشتری':'آمادگی جلسه: خلاصه‌ی جلسه‌ی قبل و اقدام‌های باز'}"><span class="scn-today-meta">${auto?'<span class="scn-today-auto" aria-hidden="true">💰</span>':''}${meta}</span><span class="scn-today-title" title="${escapeAttr(t.title||'')}">${escapeHtml(_tpTaskTitleWithoutCustomer(t.title,sid)||sw)}</span></button>
      </div>`;
    }).join('');
    if(items.length>3)html+=`<button type="button" class="scn-today-more" onclick="_sessToggleTodayExpand(event,${Number(sid)})">${open?'بستن':'+'+fa(items.length-3)+' کار دیگر'}</button>`;
  }
  if(ask){
    if(ask.draft===undefined)ask.draft=_sessNoteDraftRead(sid);
    html+=`<div class="scn-today-ask" role="status"><span>${ask.manual?`یادداشت ${escapeHtml(sw)} امروز:`:`کار انجام شد. یادداشت ${escapeHtml(sw)} رو همین‌جا بنویس:`}</span>
      <div class="scn-quick-note-box"><textarea class="form-input scn-quick-note" data-voice id="scn-quick-note-${Number(sid)}" rows="2" placeholder="چند خط از ${escapeHtml(sw)} بنویس یا با صدا بگو…" oninput="_sessQuickNoteInput(this)" onkeydown="_sessQuickNoteKey(event,${Number(sid)})">${escapeHtml(ask.draft||'')}</textarea></div>
      <div class="scn-today-ask-btns"><button type="button" class="btn btn-primary btn-sm" onclick="_sessQuickSaveSession(event,${Number(sid)})">ذخیره ${escapeHtml(sw)}</button><button type="button" class="btn btn-ghost btn-sm" onclick="_sessTodoAskSession(event,${Number(sid)})">فرم کامل</button><button type="button" class="btn btn-ghost btn-sm" title="بستن" aria-label="بستن" onclick="_sessTodoAskDismiss(event)">✕</button></div>
      <button type="button" class="btn btn-ghost btn-sm ai-visit-btn" data-ai-text${_aiTextHidden()} onclick="_sessAiVisit(event,${Number(sid)})">✨ مرتبش کن و پیگیری بساز</button></div>`;
  } else if(_sessAfterSaleFor(sid,e)){
    // بعد از فروش از همین بُرد (۱۴۰۵/۰۹/۱۹): مشتری‌ای که جلسه‌ی بعدی ندارد ← پیشنهاد گذاشتن جلسه در فهرست کارها.
    html+=`<div class="scn-today-ask scn-after-sale" role="status"><span>🛒 فروش ثبت شد. ${escapeHtml(sw)} بعدی رو توی فهرست کارها بذارم؟</span><div class="scn-today-ask-btns"><button type="button" class="btn btn-primary btn-sm" onclick="_sessPlanNextMeeting(event,${Number(sid)})">+ گذاشتن ${escapeHtml(sw)} بعدی</button><button type="button" class="btn btn-ghost btn-sm" onclick="_sessAfterSaleDismiss(event)">نه</button></div></div>`;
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
    // وسط حرف زدن، کادر همان ستون عوض نشود
    const note=el.querySelector('.scn-quick-note');
    if(note&&_voiceSessions.has(note)&&Number(window._sessTodoAsk?.sid)===sid)return;
    el.innerHTML=_sessionTodayStripInner(sid,e);
    const col=el.closest('.session-column');
    if(col){
      col.classList.toggle('has-today-todo',_sessEntryActive(e));
      const a=window._sessTodoAsk;
      col.classList.toggle('has-quick-note',!!(a&&a.ready&&Number(a.sid)===sid));
    }
  });
  board.querySelectorAll('.scn-next[data-student-id]').forEach(el=>{el.innerHTML=_sessNextMeetInner(idx.get(Number(el.dataset.studentId)));});
  _sessDaySummaryRefresh();
}
// ── خلاصه‌ی امروز بالای بُرد جلسات (۱۴۰۵/۰۹/۱۹) ─────────────────────────────
// مشتری‌هایی که امروز کاری در فهرست کارها دارند: چند کار تیک خورده، و آیا امروز جلسه‌ای
// (یادداشت) برایشان ثبت شده. کار انجام‌شده بدون جلسه‌ی امروز ← دکمه‌ی «ثبت جلسه».
function _sessDaySummaryRows(){
  const idx=_sessionsTodayTodoIndex();
  const withSession=window._sessTodaySessionSids||new Set();
  const rows=[];
  idx.forEach((e,sid)=>{
    const today=e.items.filter(x=>(x.state==='today'||x.state==='done')&&!_sessTodoIsAuto(x.t));
    if(!today.length)return;
    const done=today.filter(x=>x.state==='done');
    const s=((typeof _db!=='undefined'&&_db&&_db.students)||[]).find(x=>Number(x.id)===Number(sid));
    if(!s||s.deleted_at)return;
    rows.push({sid,name:`${s.name||''} ${s.lname||''}`.trim(),total:today.length,done:done.length,
      hasSession:withSession.has(Number(sid)),title:String((done[0]||today[0]).t.title||'')});
  });
  // اول آن‌هایی که کار تیک‌خورده دارند ولی جلسه‌شان ثبت نشده.
  const rank=r=>r.done&&!r.hasSession?0:(!r.done?1:2);
  rows.sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name,'fa'));
  return rows;
}
function _sessDaySummaryInner(){
  const rows=_sessDaySummaryRows();
  if(!rows.length)return '';
  const sw=(typeof META!=='undefined'&&META.sessionSingular)||'جلسه';
  const missing=rows.filter(r=>r.done&&!r.hasSession).length;
  const doneAll=rows.reduce((n,r)=>n+r.done,0), totalAll=rows.reduce((n,r)=>n+r.total,0);
  // هیچ‌وقت خودش باز نمی‌شود (۱۴۰۵/۰۹/۱۹): با هر تیک یک «بی‌یادداشت» ساخته می‌شد و خلاصه باز می‌شد
  // و بُرد را پایین هل می‌داد. فقط با کلیک کاربر باز/بسته می‌شود و همان حالت یادش می‌ماند.
  let open=window._sessDaySummaryOpen;
  if(open==null){try{open=localStorage.getItem('tp_sessions_day_summary_open')==='1';}catch(_){open=false;}}
  const list=rows.map(r=>{
    const status=r.hasSession?`<span class="sds-chip is-ok">✓ ${escapeHtml(sw)} ثبت شد</span>`
      :r.done?`<span class="sds-chip is-warn">${escapeHtml(sw)}‌ای ثبت نشده</span><button type="button" class="btn btn-primary btn-sm" onclick="_sessDaySummaryAddSession(${Number(r.sid)})">ثبت ${escapeHtml(sw)}</button>`
      :`<span class="sds-chip">هنوز تیک نخورده</span>`;
    return `<div class="sds-row"><button type="button" class="sds-name" onclick="_sessFocusColumn(${Number(r.sid)})" title="رفتن به ستون ${escapeAttr(r.name)}">👥 ${escapeHtml(r.name)}</button><span class="sds-count">${fa(r.done)} از ${fa(r.total)} کار</span><span class="sds-status">${status}</span></div>`;
  }).join('');
  return `<details class="sessions-day-summary"${open?' open':''} ontoggle="_sessDaySummaryToggle(this.open)">
    <summary><span class="sds-title">📋 خلاصه‌ی امروز</span><span class="sds-sub">${fa(rows.length)} مشتری · ${fa(doneAll)} از ${fa(totalAll)} کار انجام شد${missing?` · <b>${fa(missing)} ${escapeHtml(sw)} بی‌یادداشت</b>`:''}</span></summary>
    <div class="sds-list">${list}</div>
  </details>`;
}
function _sessDaySummaryHtml(){return `<div id="sessions-day-summary">${_sessDaySummaryInner()}</div>`;}
function _sessDaySummaryRefresh(){const el=document.getElementById('sessions-day-summary');if(el)el.innerHTML=_sessDaySummaryInner();}
function _sessDaySummaryToggle(open){window._sessDaySummaryOpen=!!open;try{localStorage.setItem('tp_sessions_day_summary_open',open?'1':'0');}catch(_){}}
function _sessDaySummaryAddSession(sid){
  const r=_sessDaySummaryRows().find(x=>Number(x.sid)===Number(sid));
  openAddSessionGeneral(Number(sid),r?_sessSessionTitleFromTask(r.title,sid):'');
}
function _sessScrollColumnIntoCenter(col, instant = false) {
  if (!col) return;
  const contentEl = document.getElementById('content');
  if (contentEl && !_keySessionsExpanded) contentEl.scrollTop = 0;
  const board = document.getElementById('sessions-board');
  if (board && typeof board.getBoundingClientRect === 'function' && typeof col.getBoundingClientRect === 'function') {
    const bRect = board.getBoundingClientRect();
    const cRect = col.getBoundingClientRect();
    const delta = (cRect.left + cRect.width / 2) - (bRect.left + bRect.width / 2);
    if (Math.abs(delta) > 2) {
      try { board.scrollBy({ left: delta, behavior: instant ? 'auto' : 'smooth' }); }
      catch (_) { board.scrollLeft += delta; }
    }
    return;
  }
  try { col.scrollIntoView({ behavior: instant ? 'auto' : 'smooth', block: 'nearest', inline: 'center' }); }
  catch (_) { col.scrollIntoView(); }
}
function _sessFocusColumn(sid){
  const col=document.querySelector('.session-column[data-student-id="'+Number(sid)+'"]');
  if(!col){window._sessFocusKeep=null;window._sessFocusStudentId=Number(sid);renderSessions(currentStudentAccountSearch());return;}
  _sessScrollColumnIntoCenter(col, false);
  col.classList.remove('scn-focus-flash');void col.offsetWidth;col.classList.add('scn-focus-flash');
  setTimeout(()=>col.classList.remove('scn-focus-flash'),3000);
}
// ── مالی مشتری روی بُرد جلسات (۱۴۰۵/۰۹/۱۹) ─────────────────────────────────
// فقط برای کسی که اجازه‌ی دیدن مبالغ مالی را دارد (_teamCanSeeFinanceAmounts). داده‌ی مالی
// (پکیج‌ها/پرداخت‌ها) روی این صفحه از اول بار نمی‌شود؛ بعد از نمایش بُرد در پس‌زمینه بار می‌شود.
function _sessFinCanSee(){try{return typeof _teamCanSeeFinanceAmounts!=='function'||_teamCanSeeFinanceAmounts();}catch(_){return false;}}
function _sessFinLoaded(){
  if(typeof _businessPartCompleteAndFresh!=='function')return true;
  return ['packages','payments','reminders'].every(k=>_businessPartCompleteAndFresh(k));
}
async function _sessFinEnsureLoaded(){
  if(_sessFinLoaded())return true;
  if(!window._tpSessFinLoading){
    window._tpSessFinLoading=(async()=>{
      try{await _ensureCompleteBusinessParts(['packages','payments','families','reminders']);}catch(_){}
      try{if(typeof _invalidateStudentRelIndex==='function')_invalidateStudentRelIndex();}catch(_){}
    })().finally(()=>{window._tpSessFinLoading=null;});
  }
  await window._tpSessFinLoading;
  return _sessFinLoaded();
}
function _sessMoneyShort(n,compact){
  n=Math.round(Number(n)||0);
  const a=Math.abs(n);
  if(a>=1e6){const v=(a/1e6);return fa((v>=10?Math.round(v):Math.round(v*10)/10).toString())+(compact?'م':' میلیون');}
  if(a>=1e3)return fa(Math.round(a/1e3).toString())+(compact?'ه':' هزار');
  return fa(String(a));
}
function _sessFinanceInfo(sid){
  if(!_sessFinCanSee()||!_sessFinLoaded())return null;
  const raw=((_db&&_db.students)||[]).find(x=>Number(x.id)===Number(sid));
  if(!raw||typeof _studentSummary!=='function')return null;
  const s=_studentSummary(raw);
  const today=_todayJalaliStr(); const tk=_jalaliToday(); const td=_jalaliApproxDays(today);
  // سررسیدها از «یادآوری پرداخت» (reminders) می‌آیند؛ تاریخ سررسید خود پکیج هم اگر بود حساب می‌شود.
  const dues=[];
  const live=typeof _liveReminderBalances==='function'?_liveReminderBalances():null;
  ((_db&&_db.reminders)||[]).forEach(r=>{
    if(!r||r.done||r.deleted_at||Number(r.student_id)!==Number(sid))return;
    const d=String(r.due_date_jalali||''); const k=d?_jalaliKey(d):0; if(!k)return;
    const bal=live&&live.get(String(r.id));
    if(bal&&bal.amount>0&&bal.remaining<=0)return;
    dues.push({k,d,days:(_jalaliApproxDays(d)||td)-td,amount:bal?bal.remaining:Number(r.amount)||0,label:String(r.title||''),reminderId:r.id,packageId:r.package_id??null});
  });
  (s.packages||[]).forEach(p=>{
    const d=p.payment_due_date; const k=d?_jalaliKey(d):0;
    if(!k||k<tk)return;
    dues.push({k,d,days:(_jalaliApproxDays(d)||td)-td,amount:p.grand_total||p.total_amount||0,label:p.type_label||''});
  });
  dues.sort((a,b)=>a.k-b.k);
  const overdueDues=dues.filter(x=>x.k<tk);
  const nextDue=dues.find(x=>x.k>=tk)||null;
  const pays=((typeof _rowsForStudent==='function'?_rowsForStudent('payments',sid):[])||[]).slice().sort((a,b)=>_jalaliKey(b.date_jalali)-_jalaliKey(a.date_jalali));
  const last=pays[0]||null;
  const debtBy=(Number(s.balance)||0)>0?_sessDebtBreakdown(raw,s):null;
  return {balance:Number(s.balance)||0,wallet:Number(s.wallet)||0,totalPaid:Number(s.totalPaid)||0,nextDue,overdueDues,upcoming:dues.filter(x=>x.k>=tk).slice(0,3),last,debtBy};
}
// بدهی به تفکیک خدمت (۱۴۰۵/۰۹/۱۹): هر پکیجِ بدهی‌دار منهای دریافت‌های همان پکیج؛ دریافت‌های بدون پکیج
// («بابت مانده»)، کیف پول و اضافه‌پرداخت‌ها از قدیمی‌ترین پکیج کم می‌شوند. جمعش دقیقاً همان مانده است.
function _sessDebtBreakdown(raw,s){
  const toman=c=>typeof _isTomanCurrency!=='function'||_isTomanCurrency(c);
  const pk=(s.packages||[]).filter(p=>Number(p.due_total)>0).map(p=>({id:String(p.id),label:p.type_label||'خدمت',invoiceId:p.invoice_id,k:_jalaliKey(p.start_date||p.date_jalali||'')||0,rem:Number(p.due_total)||0}));
  let pool=Number(s.wallet)||0, spread=false;
  (s.packages||[]).forEach(p=>{if(p.sale_return)pool-=Number(p.due_total)||0;}); // مرجوعی منفی است و از بدهی کم می‌کند
  ((typeof _rowsForStudent==='function'?_rowsForStudent('payments',raw.id):[])||[]).filter(p=>toman(p.currency)).forEach(p=>{
    const t=p.package_id!=null?pk.find(x=>x.id===String(p.package_id)):null;
    if (t) {
      t.rem -= Number(p.amount) || 0;
    } else if (p.package_id == null && p.allocations?.length) {
      if (p.cheque && Number(p.cheque.status) !== 1) return;
      const { shares, unallocated } = paymentAllocationParts(p);
      pool += unallocated;
      for (const share of shares) {
        let left = share.amount;
        for (const line of pk) {
          if (String(line.invoiceId) !== share.invoice_id) continue;
          const covered = Math.min(left, Math.max(0, line.rem));
          line.rem -= covered;
          left -= covered;
        }
        pool += left;
      }
    } else {
      pool += Number(p.amount) || 0;
    }
  });
  pk.forEach(p=>{if(p.rem<0){pool+=-p.rem;p.rem=0;}});
  pk.sort((a,b)=>a.k-b.k||(Number(a.id)-Number(b.id)));
  pk.forEach(p=>{const u=Math.min(pool,p.rem);if(u>0)spread=true;p.rem-=u;pool-=u;});
  const by=new Map(); pk.filter(p=>p.rem>0).forEach(p=>by.set(p.label,(by.get(p.label)||0)+p.rem));
  return {items:[...by.entries()].map(([label,amount])=>({label,amount})).sort((a,b)=>b.amount-a.amount),spread};
}
function _sessDebtBreakdownHtml(f){
  if(!f||!(f.balance>0)||!f.debtBy||f.debtBy.items.length<1)return '';
  const chips=f.debtBy.items.map(x=>`<span class="sess-fin-svc"><b>${escapeHtml(x.label)}</b> ${_sessMoneyShort(x.amount)}</span>`).join('');
  return `<div class="sess-fin-svcs" title="${f.debtBy.spread?'دریافت‌های بدون پکیج از قدیمی‌ترین خرید کم شده‌اند':''}">${chips}</div>`;
}
function _sessFinChipInner(sid){
  const f=_sessFinanceInfo(sid); if(!f)return '';
  if(f.balance>0)return `<button type="button" class="scn-fin is-debt" onclick="_sessFinPopup(event,${Number(sid)})" title="مانده‌ی حساب: ${fmt(f.balance)} ${_curLabel()} — صورتحساب">بدهکار ${_sessMoneyShort(f.balance,true)}</button>`;
  if(f.overdueDues.length){
    const o=f.overdueDues[0];
    return `<button type="button" class="scn-fin is-debt" onclick="_sessFinPopup(event,${Number(sid)})" title="${escapeAttr(o.label)}: سررسید ${DateService.disp(o.d)} گذشته — صورتحساب">سررسید گذشته</button>`;
  }
  if(f.nextDue&&f.nextDue.days<=7){
    const day=f.nextDue.days<=0?'امروز':f.nextDue.days===1?'فردا':(jalaliWeekdayName(f.nextDue.d)||DateService.disp(f.nextDue.d));
    return `<button type="button" class="scn-fin is-due" onclick="_sessFinPopup(event,${Number(sid)})" title="سررسید پرداخت ${escapeAttr(f.nextDue.label)}: ${DateService.disp(f.nextDue.d)} — صورتحساب">سررسید: ${escapeHtml(day)}</button>`;
  }
  return '';
}
function _sessFinRefresh(){
  document.querySelectorAll('.scn-fin-slot[data-student-id]').forEach(el=>{el.innerHTML=_sessFinChipInner(Number(el.dataset.studentId));});
}
function _sessOpenFinance(ev,sid){
  try{ev&&ev.stopPropagation();ev&&ev.preventDefault&&ev.preventDefault();}catch(_){}
  try{closeModal();}catch(_){}
  openStudentTransactions(Number(sid));
}
// کلیک روی نشان مالی ستون (۱۴۰۵/۰۹/۱۹): پنجره‌ی کوچک «چه چیزی، کی، چقدر» + کار بعدی
// (ثبت دریافت / لینک بله‌پی / صورتحساب کامل) به‌جای پرش مستقیم به صورتحساب.
function _sessFinCanRecord(){try{return !(typeof _isTeamGuest==='function'&&_isTeamGuest())||(typeof _teamCan==='function'&&_teamCan('payments'));}catch(_){return false;}}
function _sessFinPopup(ev,sid){
  try{ev&&ev.stopPropagation();ev&&ev.preventDefault&&ev.preventDefault();}catch(_){}
  sid=Number(sid);
  const f=_sessFinanceInfo(sid); if(!f){openStudentTransactions(sid);return;}
  const st=((_db&&_db.students)||[]).find(x=>Number(x.id)===sid)||{};
  const name=`${st.name||''} ${st.lname||''}`.trim();
  const due=f.overdueDues[0]||f.nextDue||null;
  // مبلغ پیشنهادی لینک پرداخت: سررسید نزدیک، وگرنه مانده‌ی بدهی.
  const payAmount=due&&due.amount?due.amount:(f.balance>0?f.balance:0);
  window._sessFinCtx={sid,amount:Math.round(payAmount),title:due?due.label:'تسویه مانده',reminderId:due?due.reminderId:null,packageId:due?due.packageId:null,due:due?due.d:'',dueAmount:due?due.amount:0};
  const bal=f.balance>0?`<b class="sess-fin-debt">${fmt(f.balance)} ${_curLabel()} بدهکار</b>`:f.balance<0?`<b class="sess-fin-credit">${fmt(-f.balance)} ${_curLabel()} بستانکار</b>`:'<b class="sess-fin-ok">تسویه</b>';
  const dueRow=(x,late)=>{
    const when=x.days===0?'امروز':x.days===1?'فردا':(late?'گذشته · ':'')+(jalaliWeekdayName(x.d)||'');
    return `<div class="sess-fin-due${late?' is-late':''}"><div class="sess-fin-due-t">${escapeHtml(x.label||'سررسید پرداخت')}</div><div class="sess-fin-due-m">${escapeHtml(when)} ${DateService.disp(x.d)}${x.amount?` · <b>${fmt(x.amount)} ${_curLabel()}</b>`:''}</div></div>`;
  };
  const dues=f.overdueDues.slice(0,3).map(x=>dueRow(x,true)).join('')+f.upcoming.slice(0,3).map(x=>dueRow(x,false)).join('');
  const last=f.last?`آخرین دریافت: ${DateService.disp(f.last.date_jalali)} · ${fmt(f.last.amount)} ${escapeHtml(f.last.currency||_mainCurrency())}`:'هنوز دریافتی ثبت نشده';
  const btns=[];
  if(_sessFinCanRecord())btns.push({label:'💳 ثبت دریافت',cls:'btn-primary',action:'_sessFinAddPayment()'});
  if(_sessFinCanRecord()&&typeof openBalePaymentRequest==='function'&&payAmount>0)btns.push({label:'🔗 بله‌پی',cls:'btn-ghost',action:'_sessFinBaleRequest()'});
  if(_sessFinCanRecord())btns.push({label:'🛒 فروش',cls:'btn-ghost',action:'_sessFinNewSale()'});
  if(payAmount>0)btns.push({label:'💬 پیام یادآوری',cls:'btn-ghost',action:`openCustomerMessage(${sid},'pay')`});
  btns.push({label:'📑 صورتحساب',cls:'btn-ghost',action:'_sessFinStatement()'});
  openModal(`💰 ${escapeHtml(name)}`,`<div class="sess-fin-pop">
    <div class="sess-fin-bal">مانده‌ی حساب: ${bal}</div>
    ${_sessDebtBreakdownHtml(f)}
    ${dues?`<div class="sess-fin-dues">${dues}</div>`:'<div class="sess-fin-note">سررسید بازی ثبت نشده</div>'}
    <div class="sess-fin-note">${last}</div>
  </div>`,btns);
}
// «💰 مالی» در منوی ⋯ ستون: اول داده‌ی مالی کامل بار می‌شود، بعد همان پنجره‌ی مالی باز می‌شود.
async function _sessFinMenu(ev,sid){
  if(!_sessFinLoaded()){showToast('در حال آوردن اطلاعات مالی…','info');await _sessFinEnsureLoaded();}
  if(_sessFinanceInfo(sid))return _sessFinPopup(ev,sid);
  // بدون اینترنت مانده معلوم نیست، ولی ثبت دریافت و فروش باید ممکن بماند.
  const id=Number(sid), st=((_db&&_db.students)||[]).find(x=>Number(x.id)===id)||{};
  openModal(`💰 ${escapeHtml(`${st.name||''} ${st.lname||''}`.trim())}`,'<div class="sess-fin-note">مانده حساب الان بار نشد؛ اینترنت را بررسی کن.</div>',[
    ...(_sessFinCanRecord()?[{label:'💳 ثبت دریافت',cls:'btn-primary',action:`_sessNewPayment(${id})`},{label:'🛒 فروش',cls:'btn-ghost',action:`_sessNewSale(${id})`}]:[]),
    {label:'📑 صورتحساب',cls:'btn-ghost',action:`openStudentTransactions(${id})`}]);
}
// با باز شدن منو، وضعیت همان مشتری کنار «مالی» و «نکته‌های مهم» نوشته می‌شود.
async function _sessMenuHints(menu){
  const sid=Number(menu.closest('.session-column')?.dataset.studentId); if(!sid)return;
  const set=(key,text)=>{const el=menu.querySelector(`[data-menu-hint="${key}"]`);if(el)el.textContent=text;};
  const chip=document.createElement('div'); chip.innerHTML=_sessFinChipInner(sid);
  set('fin',chip.textContent.trim());
  try{await _ensureDocumentParts(['topics','key_events']);}catch(_){}
  const n=_customerNoteCounts(sid); set('notes',n.topics+n.events?fa(n.topics+n.events):'');
}
// همه‌ی راه‌های نگاه به گذشته‌ی مشتری در یک پنجره
function openCustomerReviewMenu(sid,displayName){
  const nameArg=escapeAttr(displayName), plural=META.sessionPlural||'جلسات';
  const row=(attrs,action,icon,title,note)=>`<button type="button" class="cust-review-row"${attrs} onclick="${action}"><span aria-hidden="true">${icon}</span><span><b>${title}</b><small>${note}</small></span></button>`;
  openModal(`📊 مرور و ارزیابی — ${escapeHtml(displayName)}`,`<div class="cust-review-list">
    ${_aiReviewAllowed()?row(` data-ai-text${_aiTextHidden()}`,`openCustomerReview(${Number(sid)})`,'✨',`مرور هوشمند ${plural}`,'قول‌های جامانده، موضوع‌های تکراری و فرصت فروش'):''}
    ${row('',`openSessionsSummary(${Number(sid)}, ${nameArg})`,'📋',`خلاصه کل ${plural}`,'همه یادداشت‌ها پشت سر هم، با کپی متن')}
    ${row('',`openEvaluation(${Number(sid)}, ${nameArg})`,'📊','ارزیابی عملکرد','امتیاز دوره‌ها و قدم‌های بعدی')}
  </div>`,[{label:'بستن',cls:'btn-ghost',action:'closeModal()'}]);
}
function _sessFinAddPayment(){
  const c=window._sessFinCtx||{};closeModal();if(c.sid==null)return;
  // ثبت دریافت برای همین سررسید: بعد از ذخیره، همان یادآوری بسته می‌شود (_tpConsumeTargetReminderAfterPayment در app.js).
  window._tpPayTargetReminder=c.reminderId!=null?{sid:Number(c.sid),reminderId:c.reminderId,due:c.due,at:Date.now()}:null;
  openAddPayment(Number(c.sid));
  setTimeout(()=>{
    const amt=document.getElementById('f-pay-amount'); if(amt&&!amt.value&&c.dueAmount)amt.value=String(Math.round(c.dueAmount));
    const pkg=document.getElementById('f-pkg');
    if(pkg&&c.packageId!=null&&[...pkg.options].some(o=>String(o.value)===String(c.packageId))){pkg.value=String(c.packageId);try{pkg.dispatchEvent(new Event('change'));}catch(_){}}
    const note=document.getElementById('f-pay-note'); if(note&&!note.value&&c.title)note.value=c.title;
  },0);
}
function _sessFinBaleRequest(){const c=window._sessFinCtx||{};closeModal();if(c.sid!=null)openBalePaymentRequest({student_id:Number(c.sid),amount:c.amount,title:c.title||'درخواست پرداخت',reminder_id:c.reminderId,package_id:c.packageId});}
function _sessFinNewSale(){const c=window._sessFinCtx||{};closeModal();if(c.sid!=null)_sessNewSale(c.sid);}
// دریافت/فروش جدید از منوی ⋯ ستون (۱۴۰۵/۰۹/۱۹): همان فرم‌های پرونده‌ی مشتری؛ بعد از ذخیره بُرد جلسات دوباره رسم می‌شود.
function _sessNewPayment(sid){window._tpPayTargetReminder=null;openAddPayment(Number(sid));}
function _sessNewSale(sid){openNewPurchase(Number(sid));}
function _sessFinStatement(){const c=window._sessFinCtx||{};closeModal();if(c.sid!=null)openStudentTransactions(Number(c.sid));}
function _sessFinPrepHtml(sid){
  const f=_sessFinanceInfo(sid); if(!f)return '';
  const bal=f.balance>0?`<b class="sess-fin-debt">${fmt(f.balance)} ${_curLabel()} بدهکار</b>`:f.balance<0?`<b class="sess-fin-credit">${fmt(-f.balance)} ${_curLabel()} بستانکار</b>`:'<b class="sess-fin-ok">تسویه</b>';
  const dueRow=(x,late)=>`<div class="sess-fin-due${late?' is-late':''}"><div class="sess-fin-due-t">${escapeHtml(x.label||'سررسید پرداخت')}</div><div class="sess-fin-due-m">${late?'گذشته · ':''}${DateService.disp(x.d)}${x.amount?` · <b>${fmt(x.amount)} ${_curLabel()}</b>`:''}</div></div>`;
  const dueList=f.overdueDues.slice(0,3).map(x=>dueRow(x,true)).join('')+f.upcoming.map(x=>dueRow(x,false)).join('');
  const due=dueList?`<div class="sess-fin-dues" style="margin:6px 0">${dueList}</div>`:'';
  const last=f.last?`<div>آخرین دریافت: ${DateService.disp(f.last.date_jalali)} · ${fmt(f.last.amount)} ${escapeHtml(f.last.currency||_mainCurrency())}</div>`:'<div>هنوز دریافتی ثبت نشده</div>';
  const wallet=f.wallet?`<div>کیف پول: ${fmt(f.wallet)} ${_curLabel()}</div>`:'';
  return `<div class="sess-prep-sec"><div class="sess-prep-h" style="display:flex;align-items:center;gap:8px">💰 وضعیت مالی <button type="button" class="btn btn-ghost btn-sm" style="margin-right:auto" onclick="_sessOpenFinance(event,${Number(sid)})">صورتحساب</button></div><div>مانده‌ی حساب: ${bal}</div>${_sessDebtBreakdownHtml(f)}${due}${last}${wallet}</div>`;
}
// ── آمادگی قبل از جلسه (۱۴۰۵/۰۹/۱۹) ─────────────────────────────────────────
// کلیک روی عنوان کار در نوار «امروز» (یا «📋 آمادگی جلسه» در منوی ⋯ ستون):
// یادداشت پین‌شده + خلاصه‌ی جلسه‌ی قبل، اقدام‌های باز و دستاوردها (همان خلاصه‌ی فرم ثبت جلسه).
// قدم‌هایی که در پایان دوره ارزیابی قبل برای دوره باز فعلی تعیین شده؛ فقط نمایش.
function _sessPrepStepsHtml(sid,name){
  const formId=_primaryEvalFormId(sid);
  const form=formId==null?null:loadEvalForms(sid).find(f=>f.id===formId);
  const idx=form?(form.periods||[]).findIndex(p=>!p.date):-1;
  const steps=idx<0?'':String(_evalPreviousPeriod(form,form.periods[idx])?.actions||'').trim();
  if(!steps)return '';
  return `<div class="sess-prep-sec sess-prep-steps"><div class="sess-prep-h">🎯 قدم‌های این دوره</div><div class="sess-prep-steps-text">${escapeHtml(steps)}</div><button type="button" class="btn btn-ghost btn-sm" onclick="openEvalFormDetail(${sid},${escapeAttr(name)},${Number(form.id)},${idx})">📊 باز کردن ارزیابی</button></div>`;
}
async function _sessOpenPrep(ev,sid,todoId){
  try{ev&&ev.stopPropagation();ev&&ev.preventDefault&&ev.preventDefault();}catch(_){}
  sid=Number(sid);
  const s=((_db&&_db.students)||[]).find(x=>Number(x.id)===sid);
  if(!s){showToast('این مشتری پیدا نشد','error');return;}
  const name=`${s.name||''} ${s.lname||''}`.trim();
  const sw=(typeof META!=='undefined'&&META.sessionSingular)||'جلسه';
  const t=todoId!=null?((_db.todos)||[]).find(x=>String(x.id)===String(todoId)):null;
  window._sessPrepCtx={sid,title:t?String(t.title||''):''};
  let summary='';
  if(_sessFinCanSee()){try{await _sessFinEnsureLoaded();}catch(_){}}
  try{summary=await _buildPreSessionSummary(sid,null,{tickable:true});}catch(e){console.error('[TeamPulse] pre-session summary failed:',e);}
  const pinned=String(s.pinned_note||'').trim();
  const cue=String(s.memory_cue||'').trim();
  const av=String(s.avatar_thumb||'').trim();
  const memHtml=(cue||av)?`<div class="sess-prep-sec stu-mem-prep">${typeof _studentAvatarHtml==='function'?_studentAvatarHtml(s,44):''}<div><div class="sess-prep-h">🧠 نشانه یادآوری</div><div>${cue?escapeHtml(cue):escapeHtml(name)}</div></div></div>`:'';
  const todayItems=((_sessionsTodayTodoIndex().get(sid)||{}).items||[]);
  const todayHtml=todayItems.length?`<div class="sess-prep-sec"><div class="sess-prep-h">🗓 کارهای امروز با ${escapeHtml(name)}</div>${todayItems.map(({t:x,state})=>`<div class="sess-prep-todo is-${state}">${state==='done'?'✓':state==='overdue'?'⏳':'○'} ${escapeHtml(_tpTaskTitleWithoutCustomer(x.title,sid)||sw)}${x.time?` <small>${fa(escapeHtml(String(x.time).slice(0,5)))}</small>`:''}</div>`).join('')}</div>`:'';
  const pinnedHtml=pinned?`<div class="sess-prep-sec sess-prep-pin"><div class="sess-prep-h">📌 یادداشت پین‌شده</div><div>${escapeHtml(pinned)}</div></div>`:'';
  const body=memHtml+pinnedHtml+todayHtml+_sessPrepStepsHtml(sid,name)+_sessFinPrepHtml(sid)+customerGlanceHtml(sid,'prep')+(summary||`<div class="sess-prep-empty">هنوز ${escapeHtml(sw)}‌ای برای ${escapeHtml(name)} ثبت نشده؛ این اولین ${escapeHtml(sw)} است.</div>`);
  openModal(`📋 آمادگی ${escapeHtml(sw)} با ${escapeHtml(name)}`,`<div class="sess-prep">${body}</div>`,[
    {label:`ثبت ${sw}`,cls:'btn-primary',action:'_sessPrepAddSession()'},
    {label:'بستن',cls:'btn-ghost',action:'closeModal()'},
  ]);
  // خلاصه این‌جا خودِ محتواست؛ جمع‌شده نباشد.
  setTimeout(()=>{
    const b=document.getElementById('ses-presummary-body'); if(b)b.style.display='block';
    const a=document.getElementById('ses-presummary-arrow'); if(a)a.style.transform='rotate(90deg)';
  },0);
}
// تیک اقدام باز در پنجره‌ی آمادگی: همان toggleFollowup جزئیات جلسه؛ بُرد پشت پنجره تازه می‌شود
// تا عدد «اقدام باز» ستون درست شود. برداشتن تیک هم برمی‌گرداند.
async function _sessPrepToggleFU(sessionId,itemId,cb){
  const row=cb&&cb.closest?cb.closest('.sess-prep-fu'):null;
  if(cb)cb.disabled=true;
  try{
    await window.api.sessions.toggleFollowup({session_id:sessionId,item_id:itemId});
    if(row)row.classList.toggle('is-done',!!cb.checked);
  }catch(e){
    if(cb)cb.checked=!cb.checked;
    showToast('ثبت اقدام انجام نشد','error');
  }finally{
    if(cb)cb.disabled=false;
  }
  clearTimeout(window._sessPrepBoardTimer);
  window._sessPrepBoardTimer=setTimeout(()=>{
    if(currentPage==='students'&&document.getElementById('sessions-board'))renderSessions(currentStudentAccountSearch());
  },400);
}
function _sessPrepAddSession(){
  const c=window._sessPrepCtx||{}; closeModal();
  if(c.sid!=null)openAddSessionGeneral(Number(c.sid),_sessSessionTitleFromTask(c.title,c.sid));
}
async function _sessToggleTodayTodo(ev,id,sid){
  try{ev&&ev.stopPropagation();ev&&ev.preventDefault&&ev.preventDefault();}catch(_){}
  const btn=ev&&ev.currentTarget; if(btn)btn.disabled=true;
  try{
    try{if(typeof _tpEnsureChunk==='function')await _tpEnsureChunk('app-todos.js');}catch(_){showToast('بارگذاری فهرست کارها ناموفق بود','error');return;}
    const t=((_db&&_db.todos)||[]).find(x=>String(x.id)===String(id)); if(!t)return;
    const wasDone=_sessTodoIsDone(t); const d=_sessTodoDateOf(t);
    window._sessTodoAsk=wasDone||_sessTodoIsAuto(t)?null:{id:String(id),sid:Number(sid),title:String(t.title||''),beforeDate:d,at:Date.now(),ready:false};
    const needsForm=typeof _todoCompletionRequiresForm==='function'&&_todoCompletionRequiresForm(t);
    if(!wasDone&&!needsForm&&d&&_jalaliKey(d)<_jalaliToday()&&typeof _resolveOverdueTodo==='function')await _resolveOverdueTodo(id,'done');
    else if(typeof _toggleTodo==='function')await _toggleTodo(id);
  }catch(e){console.error('[TeamPulse] sessions board todo tick failed:',e);}
  finally{if(btn&&btn.isConnected)btn.disabled=false;_sessionsRefreshTodayStrips();}
}
// تیک سررسید مالی روی نوار امروز (۱۴۰۵/۰۹/۲۰): به‌جای بستن خالیِ کار (که یادآوری مالی را باز می‌گذاشت)
// می‌پرسد: دریافت همین قسط ثبت شود (فرم آماده با همان مبلغ و خدمت؛ بعد از ذخیره یادآوری جلو می‌رود و
// کار خودش بسته می‌شود) یا فقط کار بسته شود. کسی که اجازه‌ی مالی ندارد ← مثل قبل فقط بسته می‌شود.
async function _sessAutoDueTick(ev,id,sid){
  try{ev&&ev.stopPropagation();ev&&ev.preventDefault&&ev.preventDefault();}catch(_){}
  sid=Number(sid);
  const t=((_db&&_db.todos)||[]).find(x=>String(x.id)===String(id));
  if(!t||!_sessFinCanSee()||!_sessFinCanRecord())return _sessToggleTodayTodo(null,id,sid);
  try{await _sessFinEnsureLoaded();}catch(_){}
  const r=((_db&&_db.reminders)||[]).find(x=>String(x.id)===String(t.source_key));
  if(!r||r.done)return _sessToggleTodayTodo(null,id,sid);
  const st=((_db&&_db.students)||[]).find(x=>Number(x.id)===sid)||{};
  const name=`${st.name||''} ${st.lname||''}`.trim();
  const live=typeof _liveReminderBalances==='function'?_liveReminderBalances().get(String(r.id)):null;
  const amount=live?live.remaining:Number(r.amount)||0; const due=String(r.due_date_jalali||'');
  const label=String(r.title||'سررسید پرداخت');
  const renewal=/تجدید|تمدید/.test(label);
  window._sessFinCtx={sid,amount:Math.round(amount),title:label,reminderId:r.id,packageId:r.package_id??null,due,dueAmount:amount};
  window._sessAutoDueCtx={id:String(id),sid};
  const btns=[];
  if(renewal)btns.push({label:'🛒 فروش / تمدید',cls:'btn-primary',action:'_sessFinNewSale()'});
  btns.push({label:'💳 ثبت دریافت این قسط',cls:renewal?'btn-ghost':'btn-primary',action:'_sessFinAddPayment()'});
  btns.push({label:'✓ فقط ببند',cls:'btn-ghost',action:'_sessAutoDueCloseOnly()'});
  openModal(`💰 ${escapeHtml(name)}`,`<div class="sess-fin-pop">
    <div class="sess-fin-dues"><div class="sess-fin-due"><div class="sess-fin-due-t">${escapeHtml(label)}</div><div class="sess-fin-due-m">${due?DateService.disp(due):''}${amount?` · <b>${fmt(amount)} ${_curLabel()}</b>`:''}</div></div></div>
    <div class="sess-fin-note">${renewal?'تمدید انجام شد؟ فروش تازه را ثبت کن تا یادآوری و این کار با هم بسته شوند.':'پرداخت شد؟ دریافت را ثبت کن تا یادآوری مالی به نوبت بعد برود و این کار خودش تیک بخورد.'} «فقط ببند» یعنی یادآوری مالی دست نمی‌خورد.</div>
  </div>`,btns);
}
async function _sessAutoDueCloseOnly(){
  const c=window._sessAutoDueCtx||{}; window._sessAutoDueCtx=null;
  try{closeModal();}catch(_){}
  if(c.id!=null)await _sessToggleTodayTodo(null,c.id,c.sid);
}
// «+ کار برای این مشتری» از منوی ⋯ ستون: پنجره‌ی کار جدید با مشتری انتخاب‌شده و تاریخ امروز.
async function _sessAddTodoForCustomer(sid){
  try{if(typeof _tpEnsureChunk==='function')await _tpEnsureChunk('app-todos.js');}catch(_){showToast('بارگذاری فهرست کارها ناموفق بود','error');return;}
  if(typeof openAddTodo==='function')openAddTodo(typeof _todayJalaliStr==='function'?_todayJalaliStr():'','',0,Number(sid));
}
// «+ ثبت جلسه» ستون (۱۴۰۵/۰۹/۱۹): به‌جای فرم کامل همان کادر یادداشت سریع را باز می‌کند.
// اگر امروز کار تیک‌نخورده‌ای با این مشتری هست، با ذخیره‌ی یادداشت خودش تیک می‌خورد.
function _sessOpenQuickNote(ev,sid){
  try{ev&&ev.stopPropagation();}catch(_){}
  sid=Number(sid);
  const cur=window._sessTodoAsk;
  if(cur&&cur.ready&&Number(cur.sid)===sid){window._sessTodoAsk=null;_sessionsRefreshTodayStrips();return;}
  const e=_sessionsTodayTodoIndex().get(sid);
  const open=((e&&e.items)||[]).find(x=>(x.state==='today'||x.state==='overdue')&&!_sessTodoIsAuto(x.t));
  window._sessTodoAsk={sid,id:open?String(open.t.id):null,title:open?String(open.t.title||''):'',beforeDate:'',at:Date.now(),ready:true,manual:true,autoTickId:open?String(open.t.id):null};
  _sessionsRefreshTodayStrips();
  setTimeout(()=>{
    const ta=document.getElementById('scn-quick-note-'+sid);
    if(!ta)return;
    ta.focus();
    const box=ta.closest('.scn-today-ask')||ta;
    try{box.scrollIntoView({block:'center',behavior:'smooth'});}catch(_){}
    setTimeout(()=>{if(box.isConnected){try{box.scrollIntoView({block:'center',behavior:'smooth'});}catch(_){}}},320);
  },0);
}
async function _sessAutoTickTodo(id){
  try{if(typeof _tpEnsureChunk==='function')await _tpEnsureChunk('app-todos.js');}catch(_){return false;}
  const t=((_db&&_db.todos)||[]).find(x=>String(x.id)===String(id));
  if(!t||_sessTodoIsDone(t))return false;
  if(typeof _todoCompletionRequiresForm==='function'&&_todoCompletionRequiresForm(t))return false;
  if(typeof _todoCanComplete==='function'&&!_todoCanComplete(t))return false;
  const d=_sessTodoDateOf(t);
  try{
    if(d&&_jalaliKey(d)<_jalaliToday()&&typeof _resolveOverdueTodo==='function')await _resolveOverdueTodo(id,'done');
    else if(typeof _toggleTodo==='function')await _toggleTodo(id);
  }catch(e){console.error('[TeamPulse] auto tick after quick session failed:',e);return false;}
  return true;
}
// _sessSessionTitleFromTask در app.js است (داشبورد هم از آن استفاده می‌کند).
// یادداشت سریع: جلسه با عنوان همان کار و تاریخ امروز، بدون فرم کامل (۱۴۰۵/۰۹/۱۹).
// همان متن کادر با هوش مصنوعی به یادداشت مرتب و کار پیگیری تبدیل می‌شود (app-ai.js).
function _sessAiVisit(ev,sid){
  try{ev&&ev.stopPropagation();}catch(_){}
  const a=window._sessTodoAsk||{}; const ta=document.getElementById('scn-quick-note-'+Number(sid));
  openAiVisit(Number(sid),ta?ta.value:'',a.manual&&Number(a.sid)===Number(sid)?a.autoTickId:null);
}
function _sessQuickNoteInput(el){
  const a=window._sessTodoAsk;if(!a||el.id!=='scn-quick-note-'+Number(a.sid))return;
  a.draft=el.value; _sessNoteDraftSave(a.sid,el.value);
  // اگر بُرد وسط حرف زدن از نو رسم شده باشد، متن صدا در کادر تازه هم بیاید.
  if(!el.isConnected){const now=document.getElementById(el.id);if(now)now.value=el.value;}
}
function _sessQuickNoteKey(ev,sid){
  if(!ev||ev.key!=='Enter'||ev.shiftKey||ev.isComposing)return;
  ev.preventDefault();_sessQuickSaveSession(ev,sid);
}
async function _sessQuickSaveSession(ev,sid){
  try{ev&&ev.stopPropagation();}catch(_){}
  sid=Number(sid);
  const ta=document.getElementById('scn-quick-note-'+sid);
  const note=String((ta&&ta.value)||'').trim();
  const sw=(typeof META!=='undefined'&&META.sessionSingular)||'جلسه';
  if(!note){showToast('چند کلمه از '+sw+' بنویس','error');if(ta)ta.focus();return;}
  const a=window._sessTodoAsk||{};
  if(window._sessQuickSaving)return; window._sessQuickSaving=true;
  try{
    const date=formatJalali(...todayJalali());
    const per=typeof _matchPeriodForDate==='function'?(_matchPeriodForDate(sid,date)||{}):{};
    await window.api.sessions.add({student_id:sid,date,title:Number(a.sid)===sid?_sessSessionTitleFromTask(a.title,sid):'',importance:'normal',note,followups:[],achievements:'',eval_form_id:per.formId||null,eval_period_id:per.pid||null});
    window._sessTodoAsk=null; _sessNoteDraftSave(sid,'');
    let ticked=false;
    if(a.manual&&a.autoTickId&&Number(a.sid)===sid)ticked=await _sessAutoTickTodo(a.autoTickId);
    showToast(sw+' ثبت شد ✓'+(ticked?' — کار امروز هم تیک خورد':''),'success');
    if(typeof openSessionGroups!=='undefined'&&openSessionGroups&&openSessionGroups.add)openSessionGroups.add(sid);
    await renderSessions(currentStudentAccountSearch());
  }catch(e){
    console.error('[TeamPulse] quick session save failed:',e);
    showToast('ثبت '+sw+' انجام نشد','error');
  }finally{window._sessQuickSaving=false;}
}
function _sessAfterSaleFor(sid,e){
  const a=window._sessAfterSale;
  if(!a||Number(a.sid)!==Number(sid))return false;
  if(Date.now()-Number(a.at||0)>15*60*1000){window._sessAfterSale=null;return false;}
  // جلسه‌ی بعدی یا کار امروزِ باز دارد ← پیشنهاد لازم نیست.
  if(e&&(e.nextMeet||(e.items||[]).some(x=>x.state==='today'||x.state==='overdue'))){window._sessAfterSale=null;return false;}
  return true;
}
function _sessAfterSaleDismiss(ev){try{ev&&ev.stopPropagation();}catch(_){}window._sessAfterSale=null;_sessionsRefreshTodayStrips();}
async function _sessPlanNextMeeting(ev,sid){
  try{ev&&ev.stopPropagation();}catch(_){}
  sid=Number(sid); window._sessAfterSale=null; _sessionsRefreshTodayStrips();
  try{if(typeof _tpEnsureChunk==='function')await _tpEnsureChunk('app-todos.js');}catch(_){showToast('بارگذاری فهرست کارها ناموفق بود','error');return;}
  const s=((_db&&_db.students)||[]).find(x=>Number(x.id)===sid);
  openAddTodo('','',0,sid);
  // عنوان = اسم مشتری (همان روال کارهای جلسه‌ی کاربر)؛ تاریخ/ساعت/تکرار را خودش در همان پنجره می‌گذارد.
  setTimeout(()=>{
    const q=document.getElementById('todo-quick');
    if(q&&!q.value&&s){q.value=`${s.name||''} ${s.lname||''}`.trim();try{q.dispatchEvent(new Event('input',{bubbles:true}));}catch(_){} if(typeof _updateQuickTodoPreview==='function')_updateQuickTodoPreview();q.focus();}
  },0);
}
function _sessTodoAskDismiss(ev){try{ev&&ev.stopPropagation();}catch(_){}if(window._sessTodoAsk)_sessNoteDraftSave(window._sessTodoAsk.sid,'');window._sessTodoAsk=null;_sessionsRefreshTodayStrips();}
function _sessTodoAskSession(ev,sid){
  try{ev&&ev.stopPropagation();}catch(_){}
  const a=window._sessTodoAsk; const own=a&&Number(a.sid)===Number(sid);
  // چیزی که در کادر سریع نوشته شده با «فرم کامل» از دست نرود
  const note=own?String(a.draft||'').trim():'';
  window._sessTodoAsk=null; _sessionsRefreshTodayStrips();
  Promise.resolve(openAddSessionGeneral(Number(sid),own?_sessSessionTitleFromTask(a.title,sid):'',note))
    .then(()=>setTimeout(()=>{if(note&&document.getElementById('f-ses-note'))_sessNoteDraftSave(sid,'');},50));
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
  `);
  const _pendingFocusSid = window._sessFocusStudentId != null ? Number(window._sessFocusStudentId) : null;
  const _keepFocus = window._sessFocusKeep && Date.now() < Number(window._sessFocusKeep.until || 0)
    ? Number(window._sessFocusKeep.sid) : null;
  const _activeFocusSid = _pendingFocusSid != null ? _pendingFocusSid : _keepFocus;
  const _isFreshFocus = _pendingFocusSid != null;
  if (boardFilter === 'all') {
    await Promise.all(['students', 'sessions'].map(key => _ensureBusinessPartLoaded(key)));
    if (_activeFocusSid != null && !(_db.students || []).some(s => Number(s.id) === _activeFocusSid)) {
      await _ensureCompleteBusinessParts(['students']);
    }
  } else {
    setContent('<div class="loading sessions-board-filter-loading">در حال تکمیل فیلتر بورد جلسات…</div>');
    await _ensureCompleteBusinessParts(['students', 'sessions']);
  }
  if (_activeFocusSid != null) {
    const _focusStu = (_db.students || []).find(s => Number(s.id) === _activeFocusSid);
    if (_focusStu && _focusStu.archived) {
      window._sessFocusStudentId = null;
      window._sessFocusKeep = null;
      if (typeof _openLinkedCustomer === 'function') _openLinkedCustomer(_activeFocusSid);
    }
  }
  const sessionPaging = _businessPagingState('sessions');
  allStudents = await window.api.students.getAll();
  const groups = await window.api.sessions.getAll();
  const keyOnes = await window.api.sessions.keyOnes();

  let html = `<div class="tp-page-head-bar">
    ${studentSectionNav('sessions')}
    <div class="tp-page-actions">
      ${typeof _teamCanWriteOwnerStudents !== 'function' || _teamCanWriteOwnerStudents() ? `<button type="button" class="btn btn-primary tp-mobile-fab" onclick="openStudentModal()">+ ${_entityWord()} جدید</button>` : ''}
    </div>
  </div>`;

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
  } else {
    const stuById = new Map((allStudents || []).map(s => [Number(s.id), s]));
    groupsSorted = groupsSorted.filter(g => {
      const stu = stuById.get(Number(g.student_id));
      if ((g.sessions || []).length > 0) return true;
      if (stu && typeof _isClientStudent === 'function' && !_isClientStudent(stu)) return false;
      if (!stu?.family_id) return true;
      const isProjectSub = stu.customer_category === 'پروژه' || /^\([^)]+\)$/.test(String(stu.lname || '').trim());
      return !isProjectSub;
    });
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
  // آمدن از نشان «👥 مشتری» روی یک کار: ستون همان مشتری حتماً روی بُرد باشد (حتی اگر جستجو/فیلتر آن را نمی‌گرفت).
  const _focusSid = _activeFocusSid;
  if (_focusSid != null && !groupsSorted.some(g => Number(g.student_id) === _focusSid)) {
    const fg = groups.find(g => Number(g.student_id) === _focusSid);
    if (fg) groupsSorted.unshift(fg);
  }

  if (groupsSorted.length === 0) {
    setContent(html + (_noCustomersYet() ? _firstCustomerHtml() : `<div class="empty"><span>🔍</span>چیزی پیدا نشد</div>`));
    return;
  }
  const _focusIdx = _focusSid != null ? groupsSorted.findIndex(g => Number(g.student_id) === _focusSid) : -1;
  const _boardCap = Math.max(SESSION_BOARD_COLUMN_CHUNK, Number(_sessionBoardShown || SESSION_BOARD_COLUMN_CHUNK), _focusIdx + 1);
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

  // چه مشتری‌هایی امروز جلسه‌ی ثبت‌شده دارند (از همه‌ی گروه‌ها، نه فقط ستون‌های دیده‌شده).
  {
    const _tk = _jalaliToday();
    window._sessTodaySessionSids = new Set(groups.filter(g => (g.sessions || []).some(x => _jalaliKey(x.date_jalali || '') === _tk)).map(g => Number(g.student_id)));
  }
  if (!search) html += _sessDaySummaryHtml();
  html += `<div class="sessions-board" id="sessions-board">`;
  groupsSorted.forEach(g => {
    const openFU = followupCounts[g.student_id] || 0;
    const odFU = overdueCounts[g.student_id] || 0;
    const _stuRow = (_db.students || []).find(x => Number(x.id) === Number(g.student_id));
    const _isPaused = typeof _studentIsPaused === 'function' && _studentIsPaused(_stuRow);
    const _nameArg = escapeAttr((g.name) + ' ' + (g.lname));
    const _todayEntry = todayIdx.get(Number(g.student_id));
    const _floated = _sessEntryActive(_todayEntry);
    html += `
    <div class="session-column${_floated ? ' has-today-todo' : ''}${_isPaused ? ' is-paused' : ''}" data-student-id="${g.student_id}"${_floated ? ' data-floated="1"' : ''}>
      <div class="session-column-header">
        <div class="scn-title-row">
          <span class="scn-drag" title="${_floated ? 'امروز با این مشتری کار داری؛ برای همین اول بُرد آمده' : 'برای تغییر ترتیب، بکش و رها کن'}" aria-hidden="true">⠿</span>
          <span class="scn-name-wrap"><span class="scn-name">${escapeHtml(g.name)} ${escapeHtml(g.lname)}</span><span class="scn-next" data-student-id="${g.student_id}" title="${escapeAttr((_todayEntry&&_todayEntry.nextMeet&&_todayEntry.nextMeet.t.title)||'')}">${_sessNextMeetInner(_todayEntry)}</span></span>
          ${studentBoardPinHtml(g.student_id)}
          <span class="scn-count" title="تعداد ${META.sessionPlural||'جلسات'}">${fa(g.sessions.length)} ${META.sessionSingular||'جلسه'}</span>
          <details class="scn-menu">
            <summary class="scn-menu-btn" title="گزینه‌های بیشتر" aria-label="گزینه‌های بیشتر برای ${escapeHtml(g.name)} ${escapeHtml(g.lname)}">⋯</summary>
            <div class="scn-menu-panel">
              <button type="button" onclick="_sessOpenPrep(event,${g.student_id},null)">📋 آمادگی ${META.sessionSingular||'جلسه'}</button>
              <button type="button" onclick="_sessAddTodoForCustomer(${g.student_id})">✅ کار جدید</button>
              <button type="button" onclick="openCustomerMessage(${g.student_id})">💬 پیام</button>
              ${_sessFinCanSee() ? `<button type="button" onclick="_sessFinMenu(event,${g.student_id})">💰 مالی<small data-menu-hint="fin"></small></button>` : ''}
              <button type="button" onclick="openCustomerNotes(${g.student_id}, ${_nameArg})">📌 نکته‌های مهم<small data-menu-hint="notes"></small></button>
              <button type="button" onclick="openCustomerReviewMenu(${g.student_id}, ${_nameArg})">📊 مرور و ارزیابی</button>
              <button type="button" onclick="${_isPaused ? `openStudentResumeModal(${g.student_id})` : `openStudentPauseModal(${g.student_id})`}">${_isPaused ? '▶ از سرگیری دوره' : '⏸ توقف موقت دوره'}</button>
              <button type="button" class="scn-menu-danger" onclick="archiveStudent(${g.student_id}, ${_nameArg})">📦 بایگانی این ${_entityWord()}</button>
            </div>
          </details>
        </div>
        <div class="scn-meta-row">
          ${_isPaused ? `<button type="button" class="stu-pause-badge" onclick="openStudentResumeModal(${g.student_id})" title="${escapeAttr(_stuRow?.pause_reason || 'متوقف‌شده — برای از سرگیری کلیک کن')}">⏸ متوقف از ${escapeHtml(DateService.disp(_stuRow.paused_from) || fa(_stuRow.paused_from))}</button>` : ''}
          <span class="scn-fin-slot" data-student-id="${g.student_id}">${_sessFinChipInner(g.student_id)}</span>
          ${openFU > 0 ? `<button type="button" class="session-fu-badge${odFU>0?' is-overdue':''}" title="${fa(openFU)} اقدام باز${odFU>0 ? ' — '+fa(odFU)+' موعدگذشته' : ''} — مشاهده" onclick="openStudentFollowups(${g.student_id}, ${_nameArg})">${fa(openFU)} اقدام</button>` : ''}
        </div>
        ${_sessionTodayStripHtml(g.student_id, _todayEntry)}
        <div class="scn-actions-row">
          <button type="button" class="session-column-add" onclick="_sessOpenQuickNote(event,${g.student_id})">+ ثبت ${META.sessionSingular||'جلسه'}</button>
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
  if (!_todosReady && !window._tpSessTodosLoading && typeof _ensureDocumentParts === 'function') {
    window._tpSessTodosLoading = _ensureDocumentParts(['todos']).catch(() => {}).then(() => {
      if (currentPage === 'students' && _studentsTab === 'sessions' && document.getElementById('sessions-board') &&
          (typeof _tpPartLoaded !== 'function' || _tpPartLoaded('todos'))) {
        return renderSessions(currentStudentAccountSearch());
      }
    }).finally(() => { window._tpSessTodosLoading = null; });
  }
  if (_sessFinCanSee() && !_sessFinLoaded()) {
    _sessFinEnsureLoaded().then(ok => { if (ok && document.getElementById('sessions-board')) _sessFinRefresh(); });
  }
  if (!search) initSessionsDragDrop();
  _tpBindLazyLoaders();

  const board = document.getElementById('sessions-board');
  if (board && _focusSid == null) board.scrollLeft = prevScroll;
  if (_focusSid != null) {
    const _targetCol = document.querySelector('.session-column[data-student-id="' + _focusSid + '"]');
    if (_targetCol) {
      if (_isFreshFocus) {
        window._sessFocusStudentId = null;
        window._sessFocusKeep = { sid: _focusSid, until: Date.now() + 4000 };
      }
      requestAnimationFrame(() => {
        const col = document.querySelector('.session-column[data-student-id="' + _focusSid + '"]');
        if (!col) return;
        _sessScrollColumnIntoCenter(col, !_isFreshFocus);
        col.classList.remove('scn-focus-flash');
        void col.offsetWidth;
        col.classList.add('scn-focus-flash');
        setTimeout(() => col.classList.remove('scn-focus-flash'), 3000);
      });
    } else if (_isFreshFocus) {
      window._sessFocusStudentId = null;
      window._sessFocusKeep = null;
    }
  } else if (!search && !_keySessionsExpanded) {
    requestAnimationFrame(() => {
      const contentEl = document.getElementById('content');
      if (contentEl) contentEl.scrollTop = 0;
    });
  }

  if (search) {
    requestAnimationFrame(() => {
      const si = document.querySelector('#topbar-actions .table-search input, #tp-page-search input') ||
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
  // toggle حباب نمی‌شود؛ باید در مرحله‌ی capture گرفته شود.
  document.addEventListener('toggle', (e) => {
    if (e.target.open && e.target.matches?.('details.scn-menu')) _sessMenuHints(e.target).catch(() => {});
  }, true);
}


