import io
p = 'app-todos.js'
s = io.open(p, encoding='utf-8').read()


def rep(old, new, cnt=1):
    global s
    n = s.count(old)
    assert n == cnt, (n, old[:80])
    s = s.replace(old, new)


# پالت دسته‌ها: هیچ‌کدام شبیه قرمز/زرد هشدار نباشد
rep("""const catMap = {clients:['👥','#f472b6'],routine:['🔄','#34d399'],general:['💼','#60a5fa'],personal:['🧘','#a78bfa']};""",
    """const catMap = {clients:['مشتریان','#e879f9'],routine:['روتین','#34d399'],general:['کاری','#60a5fa'],personal:['شخصی','#a78bfa']};
  const _tpNowMin = (() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); })();
  const _tpHm = (v) => { const m = /^(\\d{1,2}):(\\d{2})/.exec(String(v || '')); return m ? (+m[1]) * 60 + (+m[2]) : -1; };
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
  })();""")

rep("""    const tpTimeCol = (t.time && tpHideDate) ? `<div class="tp-todo-timecol" dir="ltr" style="--cat:${tpCatColor || '#60a5fa'}"><b>${escapeHtml(t.time)}</b>${tpEnd ? ` <span>– ${escapeHtml(tpEnd)}</span>` : ''}</div>` : '';""",
    """    let tpTimeState = '';
    let tpTimeTag = '';
    if (t.time && _tpIsTodayView && !t.done && !t._isRepeatPreview && (!tpSched || _jalaliKey(tpSched) === todayKey)) {
      if (_tpNextInfo && _tpNextInfo.id === t.id) { tpTimeState = ' is-next'; tpTimeTag = _tpNextInfo.kind === 'now' ? 'الان' : 'بعدی'; }
      else {
        const st = _tpHm(t.time);
        const en = st + Math.max(_todoDurationMinutes(t) || 0, 0);
        if (st >= 0 && en <= _tpNowMin) { tpTimeState = ' is-late'; tpTimeTag = 'گذشته'; }
      }
    }
    const tpTimeCol = (t.time && tpHideDate) ? `<div class="tp-todo-timecol${tpTimeState}"><span class="tp-tc-time" dir="ltr"><b>${escapeHtml(t.time)}</b>${tpEnd ? ` <span>– ${escapeHtml(tpEnd)}</span>` : ''}</span>${tpTimeTag ? `<i>${tpTimeTag}</i>` : ''}</div>` : '';""")

# رنگ کارت: پس‌زمینه خنثی، نوار راست = دسته، قرمز فقط برای عقب‌افتاده
old_colors = s[s.index("    // رنگ‌بندی بر اساس اولویت و وضعیت\n    let bgColor"):s.index("    return `<div data-todo-id=\"${t.id}\" draggable")]
new_colors = """    // رنگ‌بندی: دسته = نوار راست، اولویت = دایره + برچسب، قرمز فقط عقب‌افتاده
    const tpBar = tpCatColor || '#60a5fa';
    let bgColor = 'var(--bg2)', borderColor = 'var(--border)', titleColor = 'var(--text)', leftBorder = tpBar, priorityBadge = '';
    if (t.done) {
      titleColor = 'var(--text3)'; leftBorder = 'var(--border2)';
    } else if (isOverdue) {
      bgColor = 'rgba(239,68,68,.07)'; borderColor = 'rgba(239,68,68,.38)'; leftBorder = 'var(--red)';
    }
    if (!t.done) {
      if (priority === 'urgent') priorityBadge = '<span class="tp-prio is-urgent">فوری</span>';
      else if (priority === 'high') priorityBadge = '<span class="tp-prio is-high">بالا</span>';
    }
"""
s = s.replace(old_colors, new_colors)

rep("""        border-right:3px solid ${leftBorder};${tpCatColor ? `border-left:3px solid ${tpCatColor};` : ''}""",
    """        border-right:4px solid ${leftBorder};""")
rep("""          border:2px solid ${t.done?'var(--green)':isOverdue||priority==='urgent'?'var(--red)':priority==='high'?'var(--amber)':'var(--border2)'};""",
    """          border:2px solid ${t.done?'var(--green)':priority==='urgent'?'var(--red)':priority==='high'?'var(--amber)':isOverdue?'rgba(239,68,68,.7)':'var(--text3)'};""")
rep("""            ${repeatIcon?`<span style="font-size:10px;opacity:.6"> ${repeatIcon}</span>`:''}
          </span>""", """            ${repeatIcon?`<span class="tp-muted-ic"> ${repeatIcon}</span>`:''}
          </span>""")
rep("""          ${cat ? '<span style="font-size:9px;padding:1px 6px;border-radius:4px;background:' + cat[1] + '22;color:' + cat[1] + ';font-weight:600">' + cat[0] + '</span>' : ''}""",
    """          ${cat ? '<span class="tp-cat-tag" style="--cat:' + cat[1] + '">' + cat[0] + '</span>' : ''}""")
rep("""          ${isOverdue?'<span style="font-size:9px;padding:1px 6px;border-radius:4px;background:rgba(239,68,68,.15);color:var(--red);font-weight:700">⚠️ ' + _tpTodoDaysAgoLabel(_todoScheduledDate(t)) + '</span>':''}""",
    """          ${isOverdue?'<span class="tp-prio is-overdue">' + _tpTodoDaysAgoLabel(_todoScheduledDate(t)) + '</span>':''}""")
rep("""          ${t.remind_min>0&&!t.done?'<span style="font-size:10px;color:var(--amber)">🔔</span>':''}
          ${assigneeLabel""", """          ${t.remind_min>0&&!t.done?'<span class="tp-muted-ic" title="یادآوری">🔔</span>':''}
          ${assigneeLabel""")

# پالت در فیلترها و فرم
rep("""  { key: 'clients', label: 'مشتریان', icon: '👥', color: '#f472b6' },""", """  { key: 'clients', label: 'مشتریان', icon: '👥', color: '#e879f9' },""")
rep("""    {val:'clients', label:'👥 مشتریان', color:'#f472b6'},""", """    {val:'clients', label:'👥 مشتریان', color:'#e879f9'},""")
rep("""  const colors = {clients:'#f472b6', routine:'#34d399', general:'#60a5fa', personal:'#a78bfa'};""",
    """  const colors = {clients:'#e879f9', routine:'#34d399', general:'#60a5fa', personal:'#a78bfa'};""")

io.open(p, 'w', encoding='utf-8', newline='').write(s)

c = 'app.css'
css = io.open(c, encoding='utf-8').read()
i = css.index('.tp-todo-timecol {')
j = css.index('}', css.index('.tp-todo-timecol span {')) + 1
css = css[:i] + """.tp-todo-timecol { flex:0 0 auto; display:flex; flex-direction:column; align-items:center; gap:2px; white-space:nowrap; min-width:52px; padding:4px 9px; border-radius:8px; background:var(--bg3); border:1px solid var(--border); align-self:center; }
.tp-tc-time { direction:ltr; unicode-bidi:isolate; }
.tp-todo-timecol b { font-size:12px; font-weight:800; color:var(--text); font-variant-numeric:tabular-nums; }
.tp-todo-timecol .tp-tc-time span { font-size:10px; color:var(--text3); font-variant-numeric:tabular-nums; }
.tp-todo-timecol i { font-style:normal; font-size:9px; font-weight:800; line-height:1; }
.tp-todo-timecol.is-next { background:rgba(124,106,247,.18); border-color:rgba(124,106,247,.55); }
.tp-todo-timecol.is-next b, .tp-todo-timecol.is-next i { color:var(--accent2); }
.tp-todo-timecol.is-late { background:rgba(251,146,60,.10); border-color:rgba(251,146,60,.35); }
.tp-todo-timecol.is-late b, .tp-todo-timecol.is-late i { color:#fb923c; }""" + css[j:]
css = css.replace("@media (max-width:420px) { .tp-todo-timecol span { display:none; } }",
                  "@media (max-width:420px) { .tp-todo-timecol .tp-tc-time span { display:none; } }")
css = css.rstrip('\n') + """
/* v2c: رنگ‌بندی کارت‌ها */
.tp-cat-tag { font-size:10px; font-weight:700; padding:1px 7px; border-radius:999px; color:var(--cat); background:color-mix(in srgb, var(--cat) 14%, transparent); border:1px solid color-mix(in srgb, var(--cat) 35%, transparent); line-height:16px; }
.tp-prio { font-size:10px; font-weight:800; padding:1px 7px; border-radius:999px; line-height:16px; }
.tp-prio.is-urgent { color:var(--red); background:rgba(248,113,113,.12); }
.tp-prio.is-high { color:var(--amber); background:rgba(251,191,36,.12); }
.tp-prio.is-overdue { color:var(--red); background:rgba(248,113,113,.16); border:1px solid rgba(248,113,113,.35); }
.tp-muted-ic { font-size:10px; filter:grayscale(1); opacity:.45; }
.tp-todo-v2 .todo-row-lite:hover { border-color:var(--border2) !important; }
"""
io.open(c, 'w', encoding='utf-8', newline='').write(css)
print('ok')
