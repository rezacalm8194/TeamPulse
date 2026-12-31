// TeamPulse deferred UI — dashboard, staff, knowledge, tutorial.
// Loaded after first paint (idle) or on first visit to those pages.
// ════════════════════════════════════════════════════════════════════════════
// DASHBOARD
// ════════════════════════════════════════════════════════════════════════════
// فهرست‌های بلند صفحه‌های مالی تکه‌تکه ساخته می‌شوند: ساختن هزاران ردیف پنهان،
// باز شدن صفحه را روی گوشی چند ثانیه عقب می‌انداخت. جمع‌ها و جست‌وجو از همه‌ی داده‌اند.
const _TP_LONG_LIST_STEP = 50;
function toggleTopEarners(button) {
  const list = button?.closest('#tp-earner-list');
  if (!list) return;
  const total = Number(button.dataset.total) || 0;
  const shown = Number(window._earnerShown) || 10;
  window._earnerShown = shown >= total ? 10 : shown + _TP_LONG_LIST_STEP;
  list.innerHTML = _earnerListHtml();
}

// ── رتبه‌بندی مشتریان با قالب‌های قابل انتخاب ──────────────────────────────
// هر معیار با «رتبه‌ی نسبی» به نمره‌ی ۰ تا ۱ تبدیل می‌شود: بهترین ۱، بدترین ۰ و
// بقیه به نسبت جایگاهشان (مساوی‌ها نمره‌ی بالاتر را می‌گیرند). نسبت به «بزرگ‌ترین
// مقدار» نمی‌سنجیم، چون یک مشتری خیلی بزرگ نمره‌ی بقیه را نزدیک صفر می‌کرد.
// امتیاز نهایی = جمع وزن‌دار نمره‌ها (۰ تا ۱۰۰).
// dir: ۱ یعنی «بیشتر بهتر»، ۱- یعنی «کمتر بهتر». pre(e): نمره‌ی ثابت در حالت خاص
// (مثلاً بدون داده) — اگر عدد برگرداند، از رتبه‌بندی استفاده نمی‌شود.
const _EARNER_METRICS = {
  paid:     { label: 'میزان پرداختی', dir: 1,  val: e => _earnerNum(e.paid) },
  speed:    { label: 'سرعت پرداخت',  dir: -1, val: e => e.delay == null ? null : _earnerNum(e.delay),
              pre: e => _earnerNum(e.paid) <= 0 ? 0 : (e.delay == null ? 0.5 : null) },
  noDebt:   { label: 'بدهی کم',       dir: -1, val: e => _earnerNum(e.debt) },
  sessions: { label: 'تعداد جلسات',   dir: 1,  val: e => _earnerNum(e.sessions) },
  tenure:   { label: 'مدت همکاری',    dir: 1,  val: e => e.tenure == null ? null : _earnerNum(e.tenure), pre: e => e.tenure == null ? 0 : null },
  recent:   { label: 'فعالیت اخیر',   dir: -1, val: e => e.sinceLast == null ? null : _earnerNum(e.sinceLast), pre: e => e.sinceLast == null ? 0 : null },
  inactive: { label: 'مدت بی‌فعالیتی', dir: 1,  val: e => e.sinceLast == null ? null : _earnerNum(e.sinceLast), pre: e => e.sinceLast == null ? 0 : null },
  // «در خطر ریزش»: بیشتر = خطر بیشتر. بدون دیس‌لایک یعنی بدون خطر از این بابت (نه رتبه‌ی مساوی).
  dislikes: { label: 'دیس‌لایک جلسات', dir: 1,  val: e => _earnerNum(e.dislikes), pre: e => _earnerNum(e.dislikes) <= 0 ? 0 : null },
  lowPaid:  { label: 'پرداخت کم',     dir: -1, val: e => _earnerNum(e.paid) },
  // هیچ پرداختی نداشته = بیشترین خطر؛ پرداخت دارد ولی تأخیر نامعلوم = نصف
  slowPay:  { label: 'پرداخت دیر',    dir: 1,  val: e => e.delay == null ? null : _earnerNum(e.delay),
              pre: e => _earnerNum(e.paid) <= 0 ? 1 : (e.delay == null ? 0.5 : null) },
};
function _earnerNum(v) { v = Number(v); return isFinite(v) ? v : 0; }
const _EARNER_PRESETS = {
  money:    { label: 'پول‌سازترین',   icon: '💰', w: { paid: 70, speed: 30 }, filter: e => _earnerNum(e.paid) > 0,
              show: e => `${fmt(e.paid)} ${_curLabel()}` },
  reliable: { label: 'خوش‌حساب‌ترین', icon: '🤝', w: { speed: 60, noDebt: 40 }, filter: e => _earnerNum(e.paid) > 0,
              show: e => _earnerNum(e.debt) > 0 ? `بدهی ${fmt(e.debt)}` : 'بدون بدهی' },
  loyal:    { label: 'وفادارترین',    icon: '💎', w: { tenure: 50, sessions: 50 }, filter: e => e.tenure != null || _earnerNum(e.sessions) > 0,
              show: e => `${fa(_earnerNum(e.sessions))} جلسه${e.tenure != null ? ` · ${fa(Math.round(e.tenure / 30))} ماه` : ''}` },
  active:   { label: 'فعال‌ترین اخیر', icon: '⚡', w: { recent: 70, sessions: 30 }, filter: e => e.sinceLast != null,
              show: e => e.sinceLast === 0 ? 'امروز' : `${fa(e.sinceLast)} روز پیش` },
  risk:     { label: 'در خطر ریزش',   icon: '⚠️', w: { dislikes: 40, lowPaid: 30, slowPay: 30 },
              // فقط کسانی که واقعاً مشتری بوده‌اند (جلسه یا پرداخت داشته‌اند)
              filter: e => _earnerNum(e.sessions) > 0 || _earnerNum(e.paid) > 0,
              empty: 'مشتری‌ای با جلسه یا پرداخت پیدا نشد.',
              show: e => [_earnerNum(e.dislikes) > 0 ? `${fa(_earnerNum(e.dislikes))} 👎` : '',
                          _earnerNum(e.paid) > 0 ? `${fmt(e.paid)} ${_curLabel()}` : 'بدون پرداخت'].filter(Boolean).join(' · ') },
};
// ── معیار سفارشی کاربر (اسلایدر وزن) ─────────────────────────────────────
// وزن‌های خام اسلایدرها (۰ تا ۱۰۰) ذخیره می‌شوند و موقع استفاده به درصد با جمع ۱۰۰ تبدیل می‌شوند.
// ذخیره در _db.meta.earner_custom (همراه بقیه‌ی داده‌های کسب‌وکار) + localStorage برای پشتیبان.
const _EARNER_EDITABLE = {
  paid:     'مبلغ بیشتر = امتیاز بیشتر',
  speed:    'پرداخت سریع‌تر بعد از شروع پکیج = امتیاز بیشتر',
  noDebt:   'بدهی کمتر = امتیاز بیشتر',
  sessions: 'جلسه‌ی بیشتر = امتیاز بیشتر',
  tenure:   'همکاری طولانی‌تر = امتیاز بیشتر',
  recent:   'فعالیت تازه‌تر = امتیاز بیشتر',
  inactive: 'غیبت طولانی‌تر = امتیاز بیشتر (برای پیدا کردن ریزشی‌ها)',
  dislikes: 'دیس‌لایک بیشتر = امتیاز بیشتر (برای پیدا کردن ناراضی‌ها)',
};
const _EARNER_SHOW = {
  paid:     e => `${fmt(_earnerNum(e.paid))} ${_curLabel()}`,
  speed:    e => e.delay == null ? '' : `تأخیر ${fa(_earnerNum(e.delay))} روز`,
  noDebt:   e => _earnerNum(e.debt) > 0 ? `بدهی ${fmt(e.debt)}` : 'بدون بدهی',
  sessions: e => `${fa(_earnerNum(e.sessions))} جلسه`,
  tenure:   e => e.tenure == null ? '' : `${fa(Math.round(e.tenure / 30))} ماه همکاری`,
  recent:   e => e.sinceLast == null ? '' : (e.sinceLast === 0 ? 'امروز' : `${fa(e.sinceLast)} روز پیش`),
  inactive: e => e.sinceLast == null ? '' : `${fa(e.sinceLast)} روز بی‌فعالیت`,
  dislikes: e => `${fa(_earnerNum(e.dislikes))} 👎`,
};
function _earnerCleanCustom(c) {
  if (!c || typeof c !== 'object' || !c.w) return null;
  const w = {};
  Object.keys(_EARNER_EDITABLE).forEach(k => { w[k] = Math.max(0, Math.min(100, Math.round(Number(c.w[k]) || 0))); });
  return { name: String(c.name || '').trim().slice(0, 30) || 'معیار من', w };
}
function _earnerCustomSaved() {
  let c = null;
  try { if (typeof _db !== 'undefined' && _db && _db.meta && _db.meta.earner_custom) c = _db.meta.earner_custom; } catch (_) {}
  if (!c) { try { c = JSON.parse(localStorage.getItem('tp_earner_custom') || 'null'); } catch (_) {} }
  c = _earnerCleanCustom(c);
  return c && Object.values(c.w).some(v => v > 0) ? c : null;
}
// وزن‌های خام → درصدهای صحیح با جمع دقیق ۱۰۰ (بزرگ‌ترین باقیمانده)
function _earnerPercents(raw) {
  const ents = Object.entries(raw).filter(([, v]) => v > 0);
  const sum = ents.reduce((a, [, v]) => a + v, 0);
  if (!sum) return {};
  const parts = ents.map(([k, v]) => { const x = v * 100 / sum; return { k, f: Math.floor(x), r: x - Math.floor(x) }; });
  let left = 100 - parts.reduce((a, p) => a + p.f, 0);
  parts.slice().sort((a, b) => b.r - a.r).forEach(p => { if (left > 0) { p.f++; left--; } });
  const out = {};
  parts.forEach(p => { if (p.f > 0) out[p.k] = p.f; });
  return out;
}
function _earnerBuildPreset(c) {
  const w = _earnerPercents(c.w);
  const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k);
  return { label: c.name, icon: '⚙️', w, isCustom: true,
           show: e => top.map(k => _EARNER_SHOW[k] ? _EARNER_SHOW[k](e) : '').filter(Boolean).join(' · ') || '—' };
}
function _earnerSyncCustomPreset() {
  const c = _earnerCustomSaved();
  if (c) _EARNER_PRESETS.custom = _earnerBuildPreset(c); else delete _EARNER_PRESETS.custom;
  if (window._earnerDraft) _EARNER_PRESETS.__draft = _earnerBuildPreset(window._earnerDraft); else delete _EARNER_PRESETS.__draft;
}
function _earnerPresetKey() {
  _earnerSyncCustomPreset();
  if (window._earnerDraft) return '__draft';
  let k = window._earnerPreset;
  if (!k) { try { k = localStorage.getItem('tp_earner_preset'); } catch (_) {} }
  return (_EARNER_PRESETS[k] && k !== '__draft') ? k : 'money';
}
function _earnerRerender() {
  const box = document.getElementById('top-earners-box');
  if (box) box.innerHTML = _topEarnersSectionHtml();
}
function openEarnerCustom() {
  const saved = _earnerCustomSaved();
  if (saved) {
    window._earnerDraft = saved;
  } else {
    // شروع از قالب فعلی (فقط معیارهای قابل تنظیم)؛ اگر چیزی نماند، از «پول‌سازترین»
    const cur = _EARNER_PRESETS[_earnerPresetKey()] || _EARNER_PRESETS.money;
    let w = {};
    Object.entries(cur.w).forEach(([k, v]) => { if (_EARNER_EDITABLE[k]) w[k] = v; });
    if (!Object.keys(w).length) w = { ..._EARNER_PRESETS.money.w };
    window._earnerDraft = _earnerCleanCustom({ name: 'معیار من', w });
  }
  _earnerRerender();
  const ed = document.querySelector('#top-earners-box .tp-earner-editor');
  if (ed && ed.scrollIntoView) { try { ed.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {} }
}
function earnerCustomInput(el) {
  const d = window._earnerDraft;
  if (!d || !el || !_EARNER_EDITABLE[el.dataset.metric]) return;
  d.w[el.dataset.metric] = Math.max(0, Math.min(100, Math.round(Number(el.value) || 0)));
  _earnerSyncCustomPreset();
  const pct = _earnerPercents(d.w);
  const box = document.getElementById('top-earners-box');
  if (!box) return;
  box.querySelectorAll('[data-earner-pct]').forEach(sp => {
    const v = pct[sp.getAttribute('data-earner-pct')] || 0;
    sp.textContent = `${fa(v)}٪`;
    sp.classList.toggle('is-zero', !v);
  });
  const f = box.querySelector('#tp-earner-formula');
  if (f) f.textContent = _earnerFormulaText(_EARNER_PRESETS.__draft);
  const list = box.querySelector('#tp-earner-list');
  if (list) list.innerHTML = _earnerListHtml();
  const save = box.querySelector('.tp-ee-save');
  if (save) save.disabled = !Object.keys(pct).length;
}
function earnerCustomName(el) {
  if (!window._earnerDraft || !el) return;
  window._earnerDraft.name = String(el.value || '').slice(0, 30);
}
async function saveEarnerCustom() {
  const d = _earnerCleanCustom(window._earnerDraft);
  if (!d || !Object.values(d.w).some(v => v > 0)) { showToast('حداقل یک معیار را بیشتر از صفر بگذارید', 'error'); return; }
  try { localStorage.setItem('tp_earner_custom', JSON.stringify(d)); } catch (_) {}
  try { if (window.api && window.api.meta && window.api.meta.update) await window.api.meta.update({ earner_custom: d }); } catch (err) { console.warn('earner_custom save failed', err); }
  window._earnerDraft = null;
  window._earnerPreset = 'custom';
  try { localStorage.setItem('tp_earner_preset', 'custom'); } catch (_) {}
  _earnerRerender();
  showToast(`معیار «${d.name}» ذخیره شد`, 'success');
}
function cancelEarnerCustom() {
  window._earnerDraft = null;
  _earnerRerender();
}
async function deleteEarnerCustom() {
  const saved = _earnerCustomSaved();
  if (!saved) { cancelEarnerCustom(); return; }
  const ok = await tpConfirm(`معیار «${saved.name}» حذف شود؟`, { title: 'حذف معیار سفارشی', danger: true, okText: 'حذف', cancelText: 'انصراف' });
  if (ok !== true) return;
  try { localStorage.removeItem('tp_earner_custom'); } catch (_) {}
  try { if (window.api && window.api.meta && window.api.meta.update) await window.api.meta.update({ earner_custom: null }); } catch (err) { console.warn('earner_custom delete failed', err); }
  window._earnerDraft = null;
  window._earnerPreset = 'money';
  try { localStorage.setItem('tp_earner_preset', 'money'); } catch (_) {}
  _earnerRerender();
}
function _earnerFormulaText(preset) {
  const ents = Object.entries((preset && preset.w) || {});
  return ents.length ? `(${ents.map(([k, w]) => `${fa(w)}٪ ${_EARNER_METRICS[k].label}`).join(' + ')})` : '';
}
function _earnerEditorHtml() {
  const d = window._earnerDraft;
  if (!d) return '';
  const pct = _earnerPercents(d.w);
  const rows = Object.entries(_EARNER_EDITABLE).map(([k, hint]) => `
      <div class="tp-ee-row">
        <div class="tp-ee-label"><b>${escapeHtml(_EARNER_METRICS[k].label)}</b><small>${escapeHtml(hint)}</small></div>
        <input type="range" class="tp-ee-range" min="0" max="100" step="5" value="${d.w[k] || 0}" data-metric="${k}" oninput="earnerCustomInput(this)" aria-label="${escapeHtml(_EARNER_METRICS[k].label)}">
        <span class="tp-ee-pct ${pct[k] ? '' : 'is-zero'}" data-earner-pct="${k}">${fa(pct[k] || 0)}٪</span>
      </div>`).join('');
  const hasSaved = !!_earnerCustomSaved();
  return `
    <div class="tp-earner-editor">
      <div class="tp-ee-title">⚙️ ساخت معیار دلخواه</div>
      <input type="text" class="form-input tp-ee-name" maxlength="30" value="${escapeHtml(d.name)}" placeholder="نام معیار، مثلاً «مشتری‌های ارزشمند من»" oninput="earnerCustomName(this)">
      <div class="tp-desc tp-ee-hint">وزن هر معیار را با اسلایدر تعیین کنید. درصدها خودکار حساب می‌شوند و لیست پایین همان لحظه دوباره مرتب می‌شود.</div>
      ${rows}
      <div class="tp-ee-actions">
        <button type="button" class="btn btn-primary btn-sm tp-ee-save" onclick="saveEarnerCustom()" ${Object.keys(pct).length ? '' : 'disabled'}>💾 ذخیره</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="cancelEarnerCustom()">انصراف</button>
        ${hasSaved ? '<button type="button" class="btn btn-ghost btn-sm tp-ee-del" onclick="deleteEarnerCustom()">🗑 حذف معیار</button>' : ''}
      </div>
    </div>`;
}
// نمره‌ی رتبه‌ی نسبی v بین مقادیر vals: سهم بقیه‌ای که بدتر یا مساوی‌اند.
function _earnerRankScore(v, vals, dir) {
  const n = vals.length;
  if (n <= 1) return 1;
  let worseOrEqual = -1; // خودِ v یک بار شمرده می‌شود
  for (const x of vals) if (dir > 0 ? x <= v : x >= v) worseOrEqual++;
  return Math.max(0, Math.min(1, worseOrEqual / (n - 1)));
}
function _rankEarners(list, key) {
  const preset = _EARNER_PRESETS[key];
  const rows = list.filter(e => !preset.filter || preset.filter(e));
  const pools = {};
  Object.keys(preset.w).forEach(k => {
    const mt = _EARNER_METRICS[k];
    pools[k] = rows.filter(e => !(mt.pre && mt.pre(e) != null)).map(mt.val).filter(v => v != null);
  });
  return rows.map(e => {
    const parts = Object.entries(preset.w).map(([k, w]) => {
      const mt = _EARNER_METRICS[k];
      const fixed = mt.pre ? mt.pre(e) : null;
      const v = fixed != null ? fixed : (mt.val(e) == null ? 0 : _earnerRankScore(mt.val(e), pools[k], mt.dir));
      return { label: mt.label, max: w, got: v * w };
    });
    return { ...e, rankScore: parts.reduce((a, p) => a + p.got, 0), parts };
  }).sort((a, b) => b.rankScore - a.rankScore || _earnerNum(b.paid) - _earnerNum(a.paid));
}
// حساب مشترک: معمولاً یک نفر برای همه‌ی اعضا پرداخت می‌کند، پس اعضای یک حساب مشترک
// در رتبه‌بندی یک ردیف می‌شوند: مبلغ و جلسه‌ها جمع، بدهی = مانده‌ی کل حساب مشترک،
// سرعت پرداخت = از اولین شروع پکیج تا اولین پرداخت در کل خانواده، مدت همکاری از
// قدیمی‌ترین عضو و فعالیت اخیر از آخرین فعالیت هر عضو.
function _earnerSplitFamilies() {
  if (window._earnerSplit != null) return !!window._earnerSplit;
  try { return localStorage.getItem('tp_earner_split') === '1'; } catch (_) { return false; }
}
function _mergeFamilyEarners(list, families) {
  const famById = new Map((families || []).map(f => [String(f.id), f]));
  const out = [];
  const groups = new Map();
  list.forEach(e => {
    const f = e.family_id != null ? famById.get(String(e.family_id)) : null;
    if (!f) { out.push(e); return; }
    let g = groups.get(String(f.id));
    if (!g) { g = { _fam: f, members: [] }; groups.set(String(f.id), g); out.push(g); }
    g.members.push(e);
  });
  const minOf = arr => { const v = arr.filter(x => x != null).map(Number); return v.length ? Math.min(...v) : null; };
  const maxOf = arr => { const v = arr.filter(x => x != null).map(Number); return v.length ? Math.max(...v) : null; };
  return out.map(x => {
    if (!x._fam) return x;
    const ms = x.members;
    if (ms.length < 2) return ms[0];
    const firstStart = minOf(ms.map(m => m.firstStart));
    const firstPay = minOf(ms.map(m => m.firstPay));
    const delayFromDays = (firstStart != null && firstPay != null) ? Math.max(0, firstPay - firstStart) : null;
    return {
      id: 'family-' + x._fam.id,
      isFamily: true,
      name: x._fam.name || 'حساب مشترک',
      lname: '',
      memberNames: ms.map(m => `${m.name || ''} ${m.lname || ''}`.trim()),
      memberIds: ms.map(m => m.id),
      paid: ms.reduce((a, m) => a + _earnerNum(m.paid), 0),
      // داده‌ی قدیمی بدون firstStart/firstPay: کمترین تأخیر اعضا
      delay: delayFromDays != null ? delayFromDays : minOf(ms.map(m => m.delay)),
      debt: Math.max(0, _earnerNum(x._fam.totalBalance)),
      sessions: ms.reduce((a, m) => a + _earnerNum(m.sessions), 0),
      likes: ms.reduce((a, m) => a + _earnerNum(m.likes), 0),
      dislikes: ms.reduce((a, m) => a + _earnerNum(m.dislikes), 0),
      sinceLast: minOf(ms.map(m => m.sinceLast)),
      tenure: maxOf(ms.map(m => m.tenure)),
    };
  });
}
function _earnerSource() {
  const list = window._topEarnersData || [];
  const families = window._topEarnersFamilies || [];
  const hasFamilies = list.some(e => e.family_id != null && families.some(f => String(f.id) === String(e.family_id)));
  const split = _earnerSplitFamilies();
  return { source: (hasFamilies && !split) ? _mergeFamilyEarners(list, families) : list, hasFamilies, split };
}
// Top 20% gold, next 30% silver, the rest bronze. Equal scores share one level (by the middle of the tie), members of a shared
// account share one level, and people who never paid or met stay without a level.
function _computeCustomerLevels() {
  _earnerSyncCustomPreset();
  const options = ['money', 'reliable', 'loyal', 'active', 'custom'].filter(key => _EARNER_PRESETS[key])
    .map(key => [key, _EARNER_PRESETS[key].label]);
  const saved = _db.meta?.customer_level_by;
  const by = options.some(([key]) => key === saved) ? saved : 'money';
  const clients = (_db.students || []).filter(s => !s.archived && _isClientStudent(s)).map(_studentSummary);
  const rows = _mergeFamilyEarners(_customerMetrics(clients), (_db.families || []).map(_familySummary))
    .filter(e => _earnerNum(e.paid) > 0 || _earnerNum(e.sessions) > 0);
  const ranked = _rankEarners(rows, by);
  const goldEnd = Math.ceil(ranked.length * 0.2);
  const silverEnd = Math.ceil(ranked.length * 0.5);
  const levels = new Map();
  for (let start = 0, end; start < ranked.length; start = end) {
    end = start + 1;
    while (end < ranked.length && Math.abs(ranked[end].rankScore - ranked[start].rankScore) < 1e-9) end++;
    const middle = (start + end - 1) / 2;
    const level = middle < goldEnd ? 'gold' : middle < silverEnd ? 'silver' : 'bronze';
    for (const row of ranked.slice(start, end)) for (const id of row.memberIds || [row.id]) levels.set(String(id), level);
  }
  return { by, options, levels };
}

const BULK_FOLLOWUP_MAX = 50;
// One linked task per chosen customer, so the follow-up shows in the assignee's list and in the customer's file.
async function openBulkFollowup(opts = null) {
  if (!_canCreateFollowups()) return;
  const t = _invoiceText;
  try {
    await _tpEnsureChunk('app-todos.js');
    await _ensureDocumentParts(['staff', 'todos']);
  } catch (e) { showToast(t('فهرست کارها بارگذاری نشد', 'The task list could not be loaded'), 'error'); return; }
  const targetIds = opts && Array.isArray(opts.studentIds) ? new Set(opts.studentIds.map(String)) : null;
  const rows = targetIds
    ? (_db.students || []).filter(s => !s.archived && _isClientStudent(s) && targetIds.has(String(s.id)))
    : filterAccountStudents(allStudents, currentStudentAccountSearch()).filter(s => !s.archived && _isClientStudent(s));
  if (!rows.length) { showToast(t('با این فیلتر مشتری‌ای نیست', 'No customers match this filter'), 'error'); return; }
  const open = new Set((_db.todos || []).filter(row => row && row.student_id != null && !_studentTodoDone(row) && !row.archived &&
    row.status !== 'deleted' && !row.deleted_at && !row._deleted).map(row => String(row.student_id)));
  const quiet = _customerQuietDaysIndex();
  // A short filtered list is most likely meant as a whole; a long one is picked by hand.
  const preselect = rows.length <= 20;
  const ownOnly = _teamAccessSession() && !_teamPerm('todo_create_others') && !_teamPerm('todo_manage_staff');
  const staff = ownOnly ? [] : (_db.staff || []).filter(s => staffIsPersonnel(s) && s.is_active !== false && s.is_active !== 0);
  const initTitle = (opts && typeof opts.defaultTitle === 'string' && opts.defaultTitle.trim()) ? opts.defaultTitle.trim().slice(0, 80) : t('پیگیری', 'Follow up');
  const initNote = (opts && typeof opts.defaultNote === 'string') ? opts.defaultNote.trim().slice(0, 500) : '';
  openModal(t('پیگیری گروهی', 'Group follow-up'), `
    <div class="form-grid">
      <div class="form-group"><label class="form-label" for="bf-title">${t('عنوان', 'Title')}</label>
        <input class="form-input" id="bf-title" maxlength="80" value="${escapeHtml(initTitle)}">
        <span class="tp-field-hint">${t('نام مشتری خودش به آخر عنوان اضافه می‌شود', 'The customer name is added at the end')}</span></div>
      <div class="form-group"><label class="form-label" for="bf-assignee">${t('مسئول', 'Assignee')}</label>
        <select class="form-select" id="bf-assignee"><option value="">${t('خودم', 'Me')}</option>${staff.map(s => `<option value="${Number(s.id)}">${escapeHtml(_todoStaffName(s))}</option>`).join('')}</select></div>
      <div class="form-group">${calendarDateFieldHtml('bf-date', _todayJalaliStr(), t('تاریخ', 'Date'))}</div>
      <div class="form-group"><label class="form-label" for="bf-note">${t('توضیح برای مسئول', 'Note for the assignee')}</label>
        <input class="form-input" id="bf-note" maxlength="500" value="${escapeHtml(initNote)}" placeholder="${t('اختیاری؛ مثلاً تخفیف آخر ماه را بگو', 'Optional')}"></div>
      <label class="form-group full bf-check"><input type="checkbox" id="bf-report" checked> ${t('موقع تیک زدن، نتیجه نوشته شود', 'Ask for the result when it is ticked')}</label>
    </div>
    <div class="bf-head"><strong id="bf-count" aria-live="polite"></strong>
      <button type="button" class="btn btn-ghost btn-sm" onclick="_toggleBulkFollowup()">${t('انتخاب همه / هیچ‌کدام', 'Select all / none')}</button></div>
    <div class="bf-list" id="bf-list" onchange="_countBulkFollowup()">${rows.map(s => {
      const days = quiet.get(String(s.id));
      const busy = open.has(String(s.id));
      return `<label class="bf-row"><input type="checkbox" value="${Number(s.id)}"${preselect && !busy ? ' checked' : ''}>
        <span class="bf-name">${escapeHtml([s.name, s.lname].filter(Boolean).join(' '))}${customerLevelBadgeHtml(s.id)}</span>
        <small>${busy ? t('کار باز دارد', 'Has an open task') + ' · ' : ''}${days == null ? t('ارتباطی ثبت نشده', 'No contact recorded') : days === 0 ? t('امروز', 'Today') : t(`${fa(days)} روز پیش`, `${days} days ago`)}</small></label>`;
    }).join('')}</div>`, [
    { label: t('ساختن کارها', 'Create tasks'), cls: 'btn-primary', action: 'saveBulkFollowup()' },
    { label: t('انصراف', 'Cancel'), cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
  _countBulkFollowup();
}
function _countBulkFollowup() {
  const boxes = [...document.querySelectorAll('#bf-list input')];
  const n = boxes.filter(box => box.checked).length;
  document.getElementById('bf-count').textContent = _invoiceText(`${fa(n)} نفر از ${fa(boxes.length)} انتخاب شده`, `${n} of ${boxes.length} selected`);
}
function _toggleBulkFollowup() {
  const boxes = [...document.querySelectorAll('#bf-list input')];
  const on = boxes.some(box => !box.checked);
  boxes.forEach(box => { box.checked = on; });
  _countBulkFollowup();
}
async function saveBulkFollowup() {
  const t = _invoiceText;
  const ids = [...document.querySelectorAll('#bf-list input:checked')].map(box => Number(box.value));
  const title = document.getElementById('bf-title')?.value.trim();
  const dateJalali = readCalendarDateField('bf-date');
  if (!ids.length) { showToast(t('هیچ مشتری‌ای انتخاب نشده', 'No customer is selected'), 'error'); return; }
  if (ids.length > BULK_FOLLOWUP_MAX) { showToast(t(`هر بار حداکثر ${fa(BULK_FOLLOWUP_MAX)} نفر را انتخاب کنید`, `Choose at most ${BULK_FOLLOWUP_MAX} customers at a time`), 'error'); return; }
  if (!title) { showToast(t('عنوان را بنویسید', 'Enter a title'), 'error'); return; }
  if (!dateJalali) { showToast(t('تاریخ را وارد کنید', 'Enter a date'), 'error'); return; }
  const assigneeId = document.getElementById('bf-assignee')?.value || '';
  if (window._todoSaveInProgress || !_todoCanCreateForStaff(assigneeId)) return;
  const assignee = (_db.staff || []).find(s => staffIsPersonnel(s) && String(s.id) === assigneeId);
  const ownStaff = _todoSessionStaff();
  if (_isTeamGuest() && !assignee && !ownStaff) { showToast(t('حساب پرسنلی شما شناسایی نشد', 'Your staff record was not found'), 'error'); return; }
  window._todoSaveInProgress = true;
  window._tpQuickInvitees = [];
  _todosInit();
  const meta = {
    repeat: 'none', weekdays: '', remindMin: 0, dateJalali, time: '', durationMin: 0, priority: 'medium', category: 'clients',
    goalId: '', mainTodayRank: 0, syncGcal: false, assignee, ownStaff: _isTeamGuest() ? ownStaff : null,
    visibility: assignee ? 'assignee' : 'private', note: document.getElementById('bf-note')?.value.trim() || '',
    requires_report: document.getElementById('bf-report')?.checked ? 'required' : 'none', requires_attachment: 'none', requires_approval: false,
  };
  const created = ids.map(id => {
    const s = (_db.students || []).find(row => Number(row.id) === id);
    return s && { ..._buildTodoRecord(meta, { title: `${title} ${[s.name, s.lname].filter(Boolean).join(' ')}`.trim() }), student_id: id };
  }).filter(Boolean);
  if (!created.length) { window._todoSaveInProgress = false; return; }
  _db.todos.push(...created);
  try { await _commitNewTodos(created, false); } finally { window._todoSaveInProgress = false; }
}

function _earnerListHtml() {
  const key = _earnerPresetKey();
  const preset = _EARNER_PRESETS[key];
  if (!preset || !Object.keys(preset.w || {}).length) {
    return `<div style="color:var(--text3);font-size:12px;padding:10px 0">حداقل یک معیار را بیشتر از صفر بگذارید تا رتبه‌بندی نمایش داده شود.</div>`;
  }
  const ranked = _rankEarners(_earnerSource().source, key);
  const shown = Math.max(10, Number(window._earnerShown) || 10);
  const rows = ranked.slice(0, shown).map((e, i) => `
      <div class="detail-row tp-earner-row" onclick="toggleEarnerBreakdown(this)" title="نمایش جزئیات امتیاز">
        <span class="detail-key">${fa(i + 1)}. ${e.isFamily ? '👨‍👩‍👧 ' : ''}${escapeHtml(e.name)} ${escapeHtml(e.lname)}${e.isFamily ? ` <span class="tp-earner-fam">${fa(e.memberNames.length)} نفر</span>` : ''}</span>
        <span class="detail-val"><span class="${key === 'money' ? 'amount-paid' : 'tp-earner-meta'}">${preset.show(e)}</span><span class="tp-earner-score">${fa(Math.round(e.rankScore))}</span></span>
      </div>
      <div class="tp-earner-breakdown" style="display:none">
        ${e.isFamily ? `<div class="tp-earner-members">حساب مشترک: ${e.memberNames.map(escapeHtml).join('، ')}</div>` : ''}
        ${e.parts.map(p => `<div><span>${escapeHtml(p.label)}</span><b>${fa(Math.round(p.got))} از ${fa(p.max)}</b></div>`).join('')}
      </div>`).join('');
  return `
    ${rows || `<div style="color:var(--text3);font-size:12px;padding:10px 0">${preset.empty ? escapeHtml(preset.empty) : `${_entityWord(true)}ی با این معیار پیدا نشد.`}</div>`}
    ${ranked.length > 10 ? `
      <div style="display:flex;justify-content:center;padding-top:12px">
        <button type="button" class="btn btn-ghost btn-sm" aria-expanded="${shown > 10}" data-total="${ranked.length}" onclick="toggleTopEarners(this)">${shown >= ranked.length ? 'نمایش کمتر' : 'مشاهده ادامه'}</button>
      </div>` : ''}`;
}
function _topEarnersSectionHtml(list, families) {
  if (list) window._topEarnersData = list;
  if (families) window._topEarnersFamilies = families;
  const { hasFamilies, split } = _earnerSource();
  const key = _earnerPresetKey();
  const preset = _EARNER_PRESETS[key];
  const editing = key === '__draft';
  const chips = Object.entries(_EARNER_PRESETS).filter(([k]) => k !== '__draft').map(([k, p]) =>
    `<button type="button" class="finance-range-btn ${k === key ? 'is-active' : ''}" onclick="changeEarnerPreset('${k}')">${p.icon} ${escapeHtml(p.label)}</button>`).join('')
    + `<button type="button" class="finance-range-btn tp-earner-custom-btn ${editing ? 'is-active' : ''}" onclick="openEarnerCustom()" title="ساخت یا ویرایش معیار دلخواه">${_EARNER_PRESETS.custom ? '✎ ویرایش معیار' : '⚙️ معیار دلخواه'}</button>`;
  return `
    <h3>${preset.icon} ${escapeHtml(preset.label)} ${_entityWord(true)} <span id="tp-earner-formula" style="font-size:10px;color:var(--text3);font-weight:400">${_earnerFormulaText(preset)}</span></h3>
    <div class="finance-range tp-earner-presets" role="group" aria-label="معیار رتبه‌بندی">${chips}</div>
    ${_earnerEditorHtml()}
    ${hasFamilies ? `<label class="tp-earner-split"><input type="checkbox" ${split ? 'checked' : ''} onchange="toggleEarnerSplit(this.checked)"> نمایش اعضای حساب مشترک به‌صورت جداگانه</label>` : ''}
    <div id="tp-earner-list">${_earnerListHtml()}</div>`;
}
function toggleEarnerSplit(on) {
  window._earnerSplit = !!on;
  try { localStorage.setItem('tp_earner_split', on ? '1' : '0'); } catch (_) {}
  const box = document.getElementById('top-earners-box');
  if (box) box.innerHTML = _topEarnersSectionHtml();
}
function changeEarnerPreset(key) {
  _earnerSyncCustomPreset();
  if (!_EARNER_PRESETS[key] || key === '__draft') return;
  window._earnerDraft = null; // انتخاب قالب دیگر = خروج از ویرایش بدون ذخیره
  window._earnerPreset = key;
  try { localStorage.setItem('tp_earner_preset', key); } catch (_) {}
  const box = document.getElementById('top-earners-box');
  if (box) box.innerHTML = _topEarnersSectionHtml();
}
function toggleEarnerBreakdown(row) {
  const next = row && row.nextElementSibling;
  if (!next || !next.classList.contains('tp-earner-breakdown')) return;
  const open = next.style.display === 'none';
  next.style.display = open ? '' : 'none';
  row.classList.toggle('is-open', open);
}

function toggleMonthlyIncome(button) {
  const section = button?.closest('.detail-section');
  if (!section) return;
  const shouldExpand = button.getAttribute('aria-expanded') !== 'true';
  section.querySelectorAll('[data-monthly-income-extra]').forEach(row => {
    row.style.display = shouldExpand ? '' : 'none';
  });
  button.setAttribute('aria-expanded', String(shouldExpand));
  button.textContent = shouldExpand ? 'نمایش کمتر' : 'مشاهده ادامه';
}

function changeDashboardIncomeYear(value) {
  window._dashboardIncomeYear = Number(value) || null;
  renderDashboard();
}

function changeDashboardTrendRange(months) {
  window._dashboardTrendMonths = Number(months) || 6;
  renderDashboard();
}

function _dashboardTrendDetailHtml(month) {
  if (!month) return '';
  const profitColor = month.profit >= 0 ? 'var(--green)' : 'var(--red)';
  return `<div class="finance-trend-metric">درآمد <b style="color:var(--green)">${fmt(month.income)}</b></div><div class="finance-trend-metric">هزینه <b style="color:var(--red)">${fmt(month.expense)}</b></div><div class="finance-trend-metric">مانده <b style="color:${profitColor}">${month.profit>=0?'+':''}${fmt(month.profit)}</b></div>`;
}

function selectDashboardTrendMonth(index) {
  const data = window._dashboardTrend || [];
  const month = data[index];
  if (!month) return;
  document.querySelectorAll('.finance-trend-col').forEach((el, i) => {
    el.classList.toggle('is-active', i === index);
    el.setAttribute('aria-pressed', i === index ? 'true' : 'false');
  });
  const panel = document.getElementById('finance-trend-detail');
  const label = document.getElementById('finance-trend-detail-label');
  if (label) label.textContent = month.label;
  if (panel) panel.innerHTML = _dashboardTrendDetailHtml(month);
}

// «تعهد» یعنی پولی که ما باید بدهیم؛ طلب از مشتری تعهد ما نیست.
function openDashboardCommitments() {
  return openCashForecast(30);
}

function _dashboardAlertActionLabel(item) {
  if (item?.kind === 'stock' || item?.kind === 'expiry') return 'انبار';
  if (item?.kind === 'cheque') return 'چک‌ها';
  if (item?.kind === 'budget') return 'بودجه';
  if (item?.kind === 'commitment') return 'جزئیات';
  if (item?.kind === 'quotes') return 'بررسی';
  return item?.kind === 'expense' ? 'جزئیات' : 'پرداخت';
}

async function _openDashboardStockAlert(filter = 'alert') {
  try { if (typeof _tpEnsureChunk === 'function') await _tpEnsureChunk('app-suppliers.js'); } catch (e) { /* offline */ }
  if (typeof openStockTab === 'function') return openStockTab(filter);
  currentPage = 'suppliers';
  return renderPage();
}

function _dashboardExpiryAlert() {
  if (typeof expiryAlertsSummary !== 'function' || typeof _jalaliDayNum !== 'function' || typeof _formatJalali !== 'function' || typeof _todayJalali !== 'function') return null;
  const todayDay = _jalaliDayNum(_formatJalali(..._todayJalali()));
  const summary = expiryAlertsSummary(_db?.package_types || [], _db?.stock_moves || [], { todayDay, dayOf: _jalaliDayNum });
  if (!summary.alertItems.length) return null;
  const expCount = summary.expiredItems.length;
  const soonCount = summary.urgentItems.length + summary.soonItems.length;
  const parts = [expCount ? `${fa(expCount)} منقضی` : '', soonCount ? `${fa(soonCount)} نزدیک انقضا` : ''].filter(Boolean).join(' · ');
  const names = summary.alertItems.slice(0, 3).map(x => x.pt?.label).filter(Boolean).join('، ');
  return { kind: 'expiry', title: '📅 انقضای کالاها', detail: `${parts}${names ? ` · ${names}` : ''}`, urgent: expCount > 0 || summary.urgentItems.length > 0 };
}

// هشدار انبار: کالاهایی که به نقطه سفارش رسیده‌اند یا ناموجودند.
function _dashboardStockAlert() {
  if (typeof _stockStatus !== 'function') return null;
  const tracked = (_db?.package_types || []).filter(pt => pt && pt.track_stock === true);
  if (!tracked.length) return null;
  const low = tracked.filter(pt => _stockStatus(pt) === 'low');
  const out = tracked.filter(pt => _stockStatus(pt) === 'out');
  if (!low.length && !out.length) return null;
  const names = [...out, ...low].slice(0, 3).map(pt => pt.label).filter(Boolean).join('، ');
  const parts = [out.length ? `${fa(out.length)} ناموجود` : '', low.length ? `${fa(low.length)} رو به اتمام` : ''].filter(Boolean).join(' · ');
  return { kind: 'stock', title: '📦 موجودی انبار', detail: `${parts}${names ? ` · ${names}` : ''}`, urgent: out.length > 0 };
}

// پیش‌فاکتورهایی که بیش از یک هفته بی‌تکلیف مانده‌اند؛ فوری نیست، چون بدهی و موجودی را عوض نمی‌کند.
function _dashboardQuoteAlert() {
  if (!_moduleEnabled('invoices') || !_teamPerm('payments') || typeof _oldOpenQuotes !== 'function') return null;
  const old = _oldOpenQuotes();
  if (!old.length) return null;
  const oldest = Math.max(...old.map(_quoteOpenDays));
  return { kind: 'quotes', title: `📄 ${fa(old.length)} پیش‌فاکتور بازِ قدیمی داری`, detail: `قطعی شدند یا لغو؟ · قدیمی‌ترین از ${fa(oldest)} روز پیش`, urgent: false };
}

function runDashboardAlertAction(index) {
  const item = (window._dashboardFinanceAlerts || [])[index];
  if (!item) return;
  if (item.kind === 'stock') { if (typeof closeModal === 'function') closeModal(); return _openDashboardStockAlert('alert'); }
  if (item.kind === 'expiry') { if (typeof closeModal === 'function') closeModal(); return _openDashboardStockAlert('expiry'); }
  if (item.kind === 'quotes') return openOpenQuotes();
  if (item.kind === 'cheque') {
    if (!_teamCan('payments')) return openCashForecast(30);
    closeModal();
    return openFinanceDestination('cheques');
  }
  if (item.kind === 'purchase') return _moduleEnabled('suppliers') && _teamCan('suppliers') ? openSupplierPaymentModal(item.id) : openCashForecast(30);
  if (item.kind === 'commitment') return openCashForecast(30);
  if (item.kind === 'budget') return openBudgetManager();
  if (item.kind === 'recurring') {
    const source = (_db.expenses || []).find(e => String(e.id) === String(item.id));
    // بدون تکرار باز می‌شود: خود یادآور اصلی نوبت بعد را نگه می‌دارد.
    return openExpenseForm(null, { amount: item.amount, category: source?.category, payment_method: source?.payment_method,
      account_id: source?.account_id, description: source?.description });
  }
  if (item.kind === 'customer') return openDashboardCustomerAccount(item.id);
  if (item.kind === 'staff') return openStaffPayment(item.id, item.name || '');
  return openExpenseManager();
}

function _dashboardAlertRowHtml(item, index) {
  return `<div class="finance-alert-row ${item.urgent?'is-urgent':''}"><div class="finance-alert-copy"><b>${escapeHtml(item.title)}</b><small style="color:${item.urgent?'var(--red)':'var(--text3)'}">${escapeHtml(item.detail)}</small></div><button type="button" class="btn btn-primary btn-sm" onclick="runDashboardAlertAction(${Number(index)})">${_dashboardAlertActionLabel(item)}</button></div>`;
}

function openDashboardAllAlerts() {
  const alerts = window._dashboardFinanceAlerts || [];
  const body = alerts.length
    ? `<div class="finance-alerts-all">${alerts.map((item, index) => _dashboardAlertRowHtml(item, index)).join('')}</div>`
    : '<div style="padding:12px 0;color:var(--green);font-size:12px">✓ مورد مالی فوری برای پیگیری نیست</div>';
  openModal('پیگیری‌های مالی', body, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
}

function openDashboardIncomeReport() {
  const section = document.getElementById('dashboard-income-report');
  if (!section) return;
  section.scrollIntoView({ behavior:'smooth', block:'start' });
  section.animate(
    [{ boxShadow:'0 0 0 0 rgba(62,207,142,0)' },{ boxShadow:'0 0 0 3px rgba(62,207,142,.38)' },{ boxShadow:'0 0 0 0 rgba(62,207,142,0)' }],
    { duration:900, easing:'ease-out' }
  );
}

function openDashboardFinanceSection(page) {
  if (page === 'payments') window._paymentsTab = 'payments';
  currentPage = page;
  location.hash = page;
  renderPage();
}

function _financialTransactionsFilters() {
  return window._financialTransactionsFilter || (window._financialTransactionsFilter={type:'all',account:'all',year:'all',period:'all',from:'',to:'',query:''});
}
function loanSummary(loan) {
  const total = Number(loan.total_installments || 0);
  const before = Number(loan.paid_before_count || 0);
  const instAmt = Number(loan.installment_amount || 0);
  const paidByNo = new Map();
  for (const p of loan.payments || []) {
    const no = Number(p?.installment_no || 0);
    if (no > 0) paidByNo.set(no, Math.round(((paidByNo.get(no) || 0) + Number(p.amount || 0)) * 100) / 100);
  }
  let paid = Math.min(total, before);
  while (paid < total && (paidByNo.get(paid + 1) || 0) >= instAmt - 0.005 && instAmt > 0) {
    paid++;
  }
  const remaining = Math.max(0, total - paid);
  const currentPaid = remaining > 0 ? Math.min(instAmt, Math.round((paidByNo.get(paid + 1) || 0) * 100) / 100) : 0;
  const currentRemaining = remaining > 0 ? Math.max(0, Math.round((instAmt - currentPaid) * 100) / 100) : 0;
  const balance = Math.max(0, Math.round((remaining * instAmt - currentPaid) * 100) / 100);
  return { paid, remaining, balance, currentPaid, currentRemaining };
}

function loanDueDate(loan, offset = 0) {
  const date = parseJalali(loan.next_due_date);
  if (!date) return '';
  return _formatJalali(..._addMonths(...date, offset * Number(loan.interval_months || 1)));
}

function loanSchedule(loan, days, ref) {
  const dues = [];
  if (loan.status === 'settled') return dues;
  const { paid, remaining, currentRemaining } = loanSummary(loan);
  for (let i = 0; i < remaining; i++) {
    const date = loanDueDate(loan, i);
    if (!date || _daysUntil(date, ref) > days) break;
    const amt = i === 0 && currentRemaining > 0 ? currentRemaining : Number(loan.installment_amount);
    dues.push({ date, number: paid + i + 1, amount: amt });
  }
  return dues;
}

function applyLoanPayment(loan, payment) {
  const before = loanSummary(loan);
  if (!before.remaining || loan.status === 'settled' || payment.installment_no !== before.paid + 1) return null;
  const payAmt = Number(payment.amount || 0);
  if (!(payAmt > 0)) return null;
  const nextLoan = { ...loan, payments: [...(loan.payments || []), payment], updated_at: payment.created_at };
  const after = loanSummary(nextLoan);
  const completedCurrent = after.paid > before.paid;
  return {
    ...nextLoan,
    next_due_date: after.remaining === 0 ? '' : (completedCurrent ? loanDueDate(loan, 1) : loan.next_due_date),
    status: after.remaining === 0 ? 'settled' : 'active',
  };
}

function loanAmountIn(amount, currency, target) {
  if (currency === target) return Number(amount);
  if (currency === 'ریال' && target === 'تومان') return Number(amount) / 10;
  if (currency === 'تومان' && target === 'ریال') return Number(amount) * 10;
  return 0;
}

function loanDebit(account) {
  const target = account.currency || _mainCurrency();
  return (_db.loans || []).reduce((total, loan) => total + (loan.payments || []).reduce((sum, payment) =>
    String(payment.account_id) === String(account.id)
      ? sum + loanAmountIn(payment.amount, loan.currency || _mainCurrency(), target) : sum, 0), 0);
}

function _financialTransactionRows() {
  const accounts=new Map((_db.financial_accounts||[]).map(a=>[String(a.id),a.name]));
  const staff=new Map((_db.staff||[]).map(s=>[String(s.id),`${s.name||''} ${s.lname||''}`.trim()||'پرسنل']));
  const income=(_db.payments||[]).filter(p=>!(p.cheque && Number(p.cheque.status)!==1)).map(p=>{
    const customer=(_db.students||[]).find(s=>String(s.id)===String(p.student_id));
    return{id:`income-${p.id}`,rawId:Number(p.id)||0,kind:'income',kindLabel:'دریافت مشتری',date:p.date_jalali||'',amount:Number(p.amount||0),currency:p.currency||_mainCurrency(),accountId:p.account_id||'',account:accounts.get(String(p.account_id||''))||'—',party:customer?`${customer.name||''} ${customer.lname||''}`.trim():'مشتری',description:p.note||p.method||'دریافت از مشتری'};
  });
  const salary=(_db.staff_payments||[]).map(p=>({id:`salary-${p.id}`,rawId:Number(p.id)||0,kind:'salary',kindLabel:'حقوق و پرسنل',date:p.date_jalali||'',amount:Number(p.amount||0),currency:_mainCurrency(),accountId:p.account_id||'',account:accounts.get(String(p.account_id||''))||'—',party:staff.get(String(p.staff_id))||'پرسنل',description:p.note||'پرداخت حقوق'}));
  const expense=(_db.expenses||[]).filter(e=>e.source!=='staff_payment').map(e=>({id:`expense-${e.id}`,rawId:Number(e.id)||0,kind:'expense',kindLabel:e.source==='reconcile'?'تعدیل مغایرت':'هزینه',date:e.date_jalali||'',amount:Number(e.amount||0),currency:_mainCurrency(),accountId:e.account_id||'',account:accounts.get(String(e.account_id||''))||'—',party:e.category||'سایر',description:e.description||e.payment_method||'هزینه'}));
  const transfers=(_db.account_transfers||[]).map(t=>{
    const fromName=accounts.get(String(t.from_account_id||''))||'حساب مبدأ';
    const toName=accounts.get(String(t.to_account_id||''))||'حساب مقصد';
    return{id:`transfer-${t.id}`,rawId:Number(t.id)||0,kind:'transfer',kindLabel:'انتقال حساب',date:t.date_jalali||'',amount:Number(t.amount||0),currency:_mainCurrency(),accountId:'',transferFromId:String(t.from_account_id||''),transferToId:String(t.to_account_id||''),account:`${fromName} ← ${toName}`,party:`${fromName} ← ${toName}`,description:t.note||'انتقال بین حساب‌های مالی'};
  });
  const installments = (_db.loans || []).flatMap(loan => (loan.payments || []).map((payment, idx) => ({
    id: 'loan-' + loan.id + '-' + (payment.id || `${payment.installment_no}-${idx}`), rawId: payment.installment_no,
    kind: 'loan', kindLabel: '🏦 قسط وام', date: payment.date_jalali, amount: Number(payment.amount),
    currency: loan.currency || _mainCurrency(), accountId: String(payment.account_id),
    account: accounts.get(String(payment.account_id)) || '—', party: loan.lender || loan.title,
    description: 'قسط ' + fa(payment.installment_no) + ' از ' + fa(loan.total_installments) + ' — ' + loan.title + ' ' + (payment.note || '')
  })));
  const reconcileAdjs = (_db.financial_accounts || []).flatMap(acc => (acc.reconcile_adjustments || []).map((adj, idx) => ({
    id: `recadj-${acc.id}-${adj.id || idx}`, rawId: 0,
    kind: 'reconcile_adj', kindLabel: 'تعدیل مغایرت', date: adj.date_jalali || '',
    amount: Number(adj.amount || 0), currency: acc.currency || _mainCurrency(),
    accountId: String(acc.id), account: acc.name || 'حساب مالی',
    party: 'تعدیل مغایرت حساب', description: adj.note || 'تعدیل مازاد مغایرت‌گیری',
  })));
  return [...income,...salary,...expense,...transfers,...installments,...reconcileAdjs].sort((a,b)=>_jalaliKey(b.date)-_jalaliKey(a.date)||(b.rawId-a.rawId));
}

function _ftRowMatchesAccount(row, accountFilter) {
  if (!accountFilter || accountFilter === 'all') return true;
  if (accountFilter === '__none__') return row.kind !== 'transfer' && !String(row.accountId || '').trim();
  const aid = String(accountFilter);
  if (row.kind === 'transfer') return row.transferFromId === aid || row.transferToId === aid;
  return String(row.accountId || '') === aid;
}

function _ftSignedAmountForAccount(row, accountId) {
  const aid = String(accountId || '');
  if (row.kind === 'loan') {
    const account = (_db.financial_accounts || []).find(a => String(a.id) === aid);
    return -loanAmountIn(row.amount, row.currency, account?.currency || _mainCurrency());
  }
  if (row.kind === 'income') return (row.currency === _mainCurrency()) ? Number(row.amount || 0) : 0;
  if (row.kind === 'reconcile_adj') return String(row.accountId || '') === aid ? Number(row.amount || 0) : 0;
  if (row.kind === 'transfer') {
    if (row.transferToId === aid) return Number(row.amount || 0);
    if (row.transferFromId === aid) return -Number(row.amount || 0);
    return 0;
  }
  return -Number(row.amount || 0);
}

function _computeAccountRunningBalances(allRows, account) {
  const map = new Map();
  if (!account || account.id == null) return map;
  const aid = String(account.id);
  const relevant = (allRows || []).filter(r => _ftRowMatchesAccount(r, aid)).slice().sort((a, b) =>
    _jalaliKey(a.date) - _jalaliKey(b.date) || (Number(a.rawId || 0) - Number(b.rawId || 0))
  );
  let bal = Number(account.opening_balance || 0);
  for (let i = 0; i < relevant.length; i++) {
    const r = relevant[i];
    bal += _ftSignedAmountForAccount(r, aid);
    map.set(r.id, bal);
  }
  return map;
}

function _ftMatchesPeriod(dateStr, period, refMonth) {
  if (!period || period === 'all') return true;
  if (!dateStr) return false;
  if (period === 'today') return _jalaliKey(dateStr) === _jalaliKey(_formatJalali(..._todayJalali()));
  return _plInPeriod(dateStr, period, refMonth);
}

function _ftFilteredRows(allRows, f) {
  const from = _jalaliKey(f.from), to = _jalaliKey(f.to);
  const refMonth = DateService.currentMonth();
  const rawQ = String(f.query || '').trim();
  const q = typeof _tpSearchNormalize === 'function' ? _tpSearchNormalize(rawQ) : rawQ.toLowerCase();
  return (allRows || []).filter(x => {
    if (f.type !== 'all' && x.kind !== f.type) return false;
    if (!_ftRowMatchesAccount(x, f.account)) return false;
    if (f.year !== 'all' && DateService.monthOfForYear(x.date, f.year)?.y !== Number(f.year)) return false;
    if (f.period && f.period !== 'all' && !_ftMatchesPeriod(x.date, f.period, refMonth)) return false;
    if (from && _jalaliKey(x.date) < from) return false;
    if (to && _jalaliKey(x.date) > to) return false;
    if (q) {
      const hay = [x.party, x.description, x.account, x.kindLabel, x.date, String(x.amount)].filter(Boolean).join(' ');
      const norm = typeof _tpSearchNormalize === 'function' ? _tpSearchNormalize(hay) : hay.toLowerCase();
      if (!norm.includes(q)) return false;
    }
    return true;
  });
}

function setFinancialTransactionsPeriod(period) {
  const f = _financialTransactionsFilters();
  f.period = period;
  if (period !== 'all') { f.from = ''; f.to = ''; }
  renderFinancialTransactions();
}
function setFinancialTransactionsQuery(val) {
  _financialTransactionsFilters().query = String(val || '');
  renderFinancialTransactions();
}
function resetFinancialTransactionsFilters() {
  window._financialTransactionsFilter = { type:'all', account:'all', year:'all', period:'all', from:'', to:'', query:'' };
  renderFinancialTransactions();
}
function updateFinancialTransactionsFilters() {
  const filter=_financialTransactionsFilters();
  filter.type=document.getElementById('ft-type')?.value||'all';
  filter.account=document.getElementById('ft-account')?.value||'all';
  filter.year=document.getElementById('ft-year')?.value||'all';
  filter.from=document.getElementById('ft-from')?.value||'';
  filter.to=document.getElementById('ft-to')?.value||'';
  if (filter.from || filter.to) filter.period = 'all';
  renderFinancialTransactions();
}
function downloadFinancialTransactionsCsv() {
  const f=_financialTransactionsFilters();
  const allRows=_financialTransactionRows();
  const rows=_ftFilteredRows(allRows, f);
  const selAcc=(f.account && f.account!=='all' && f.account!=='__none__') ? (_db.financial_accounts||[]).find(a=>String(a.id)===String(f.account)) : null;
  const runMap=selAcc ? _computeAccountRunningBalances(allRows, selAcc) : null;
  const header=runMap ? 'تاریخ,نوع,طرف حساب,شرح,حساب مالی,مبلغ,واحد پول,مانده پس از تراکنش' : 'تاریخ,نوع,طرف حساب,شرح,حساب مالی,مبلغ,واحد پول';
  const csv=[header,...rows.map(x=>{
    const cols=[x.date,x.kindLabel,x.party,x.description,x.account,x.amount,x.currency];
    if (runMap) cols.push(runMap.has(x.id) ? runMap.get(x.id) : '');
    return cols.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',');
  })].join('\n');
  const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='financial-transactions.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
}
function showMoreFinancialTransactions() {
  window._ftShown = Math.max(_TP_LONG_LIST_STEP, Number(window._ftShown) || 0) + _TP_LONG_LIST_STEP;
  return renderFinancialTransactions();
}
async function renderFinancialTransactions() {
  updateTopbarActions('');
  const f=_financialTransactionsFilters();
  const allRows=_financialTransactionRows();
  const rows=_ftFilteredRows(allRows, f);
  const selAcc=(f.account && f.account!=='all' && f.account!=='__none__') ? (_db.financial_accounts||[]).find(a=>String(a.id)===String(f.account)) : null;
  const runMap=selAcc ? _computeAccountRunningBalances(allRows, selAcc) : null;
  const unlinkedCount=allRows.filter(r=>r.kind!=='transfer' && !String(r.accountId||'').trim()).length;
  const income=selAcc
    ? rows.reduce((s,x)=>{ const v=_ftSignedAmountForAccount(x, selAcc.id); return v>0 ? s+v : s; }, 0)
    : rows.filter(x=>x.kind==='income'&&x.currency===_mainCurrency()).reduce((s,x)=>s+x.amount,0);
  const outgoing=selAcc
    ? rows.reduce((s,x)=>{ const v=_ftSignedAmountForAccount(x, selAcc.id); return v<0 ? s+Math.abs(v) : s; }, 0)
    : rows.filter(x=>x.kind==='salary'||x.kind==='expense'||x.kind==='loan').reduce((s,x)=>s+(x.kind==='loan'?loanAmountIn(x.amount,x.currency,_mainCurrency()):x.amount),0);
  const accountOptions=(_db.financial_accounts||[]).map(a=>`<option value="${a.id}" ${String(f.account)===String(a.id)?'selected':''}>${escapeHtml(a.name)}</option>`).join('');
  const years=[...new Set(allRows.map(x=>DateService.monthOf(x.date)?.y).filter(Boolean))].sort((a,b)=>b-a);
  const yearOptions=years.map(y=>`<option value="${y}" ${String(f.year)===String(y)?'selected':''}>${fa(y)}</option>`).join('');
  const kindColor={loan:'var(--red)',income:'var(--green)',salary:'var(--amber)',expense:'var(--red)',transfer:'#60a5fa',reconcile_adj:'#38bdf8'};
  const periodChips=[['all','همه'],['today','امروز'],['this_month','این ماه'],['last_month','ماه قبل'],['quarter','۳ ماه اخیر']].map(([k,l])=>
    `<button type="button" class="exp-period-chip${(f.period||'all')===k?' active':''}" onclick="setFinancialTransactionsPeriod('${k}')">${l}</button>`
  ).join('');
  const hasFilters=f.type!=='all'||f.account!=='all'||f.year!=='all'||(f.period&&f.period!=='all')||f.from||f.to||f.query;
  const canTransfer=(_db.financial_accounts||[]).length>=2;
  // با عوض شدن فیلتر یا جست‌وجو، فهرست دوباره از سر کوتاه می‌شود.
  const listKey=JSON.stringify(f);
  if (window._ftListKey!==listKey) { window._ftListKey=listKey; window._ftShown=0; }
  const shown=Math.max(_TP_LONG_LIST_STEP, Number(window._ftShown)||0);
  const html=`<div class="table-card" style="margin-bottom:12px">
    <div class="table-header">
      <div><div class="title">📒 تراکنش‌های مالی (دفترکل)</div><div class="subtitle">${selAcc ? `گردش حساب «${escapeHtml(selAcc.name)}» با مانده لحظه‌ای` : 'همهٔ دریافت‌ها، پرداخت‌ها و انتقال‌های حساب در یک نما'}</div></div>
      <div style="display:flex;gap:7px;flex-wrap:wrap">
        ${canTransfer ? `<button type="button" class="btn btn-primary btn-sm" onclick="openAccountTransfer(${selAcc ? Number(selAcc.id) : 'null'})">🔄 انتقال بین حساب‌ها</button>` : ''}
        ${selAcc ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openAccountReconcile(${Number(selAcc.id)})">⚖️ مغایرت‌گیری</button>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" onclick="downloadFinancialTransactionsCsv()">↓ اکسل</button>
      </div>
    </div>
    <div class="ft-toolbar">
      <div class="ft-periods">${periodChips}</div>
      <div class="ft-search-row">
        <input class="form-input" id="ft-query" placeholder="🔍 جست‌وجو در طرف حساب، شرح، دسته یا مبلغ..." value="${escapeHtml(f.query||'')}" oninput="setFinancialTransactionsQuery(this.value)">
        ${hasFilters ? `<button type="button" class="btn btn-ghost btn-sm" onclick="resetFinancialTransactionsFilters()">✕ پاک‌کردن فیلترها</button>` : ''}
      </div>
    </div>
    <div class="ft-filters-row">
      <div class="form-group"><label class="form-label" for="ft-account">حساب مالی</label><select class="form-select" id="ft-account" onchange="updateFinancialTransactionsFilters()"><option value="all">همه حساب‌ها</option>${accountOptions}<option value="__none__" ${f.account==='__none__'?'selected':''}>⚠️ بدون حساب مالی${unlinkedCount ? ` (${fa(unlinkedCount)})` : ''}</option></select></div>
      <div class="form-group"><label class="form-label" for="ft-type">نوع تراکنش</label><select class="form-select" id="ft-type" onchange="updateFinancialTransactionsFilters()"><option value="all">همه</option><option value="income" ${f.type==='income'?'selected':''}>دریافت مشتری</option><option value="salary" ${f.type==='salary'?'selected':''}>حقوق و پرسنل</option><option value="expense" ${f.type==='expense'?'selected':''}>هزینه</option><option value="loan" ${f.type==='loan'?'selected':''}>🏦 قسط وام</option><option value="transfer" ${f.type==='transfer'?'selected':''}>انتقال بین حساب‌ها</option></select></div>
      <div class="form-group"><label class="form-label" for="ft-year">سال مالی</label><select class="form-select" id="ft-year" onchange="updateFinancialTransactionsFilters()"><option value="all">همه سال‌ها</option>${yearOptions}</select></div>
      <div class="form-group"><label class="form-label" for="ft-from">از تاریخ</label><input class="form-input jdate" id="ft-from" value="${escapeHtml(f.from)}" onchange="updateFinancialTransactionsFilters()" placeholder="۱۴۰۵/۰۱/۰۱"></div>
      <div class="form-group"><label class="form-label" for="ft-to">تا تاریخ</label><input class="form-input jdate" id="ft-to" value="${escapeHtml(f.to)}" onchange="updateFinancialTransactionsFilters()" placeholder="۱۴۰۵/۱۲/۲۹"></div>
    </div>
  </div>
  <div class="stats-row" style="margin-bottom:12px">
    <div class="stat-card s-green"><div class="stat-label">${selAcc ? 'کل واریز به حساب' : 'ورود وجه'}</div><div class="stat-value">${fmt(income)}</div><div class="stat-sub">${_curLabel()} · نتایج فیلترشده</div></div>
    <div class="stat-card s-red"><div class="stat-label">${selAcc ? 'کل برداشت از حساب' : 'خروج وجه'}</div><div class="stat-value">${fmt(outgoing)}</div><div class="stat-sub">${_curLabel()} · ${selAcc ? 'هزینه، حقوق و انتقال خروجی' : 'هزینه و حقوق'}</div></div>
    <div class="stat-card"><div class="stat-label">${selAcc ? 'موجودی فعلی حساب' : 'خالص جریان نقدی'}</div><div class="stat-value" style="color:${(selAcc ? _financialAccountBalance(selAcc) : income-outgoing)>=0?'var(--green)':'var(--red)'}">${fmt(selAcc ? _financialAccountBalance(selAcc) : income-outgoing)}</div><div class="stat-sub">${selAcc ? `موجودی اولیه: ${fmt(selAcc.opening_balance||0)}` : _curLabel()}</div></div>
  </div>
  <div class="table-card tbl-responsive">
    <div class="table-header"><span class="title">${fa(rows.length)} تراکنش</span>${selAcc ? `<span class="subtitle">مانده لحظه‌ای از روی موجودی اولیه محاسبه شده است</span>` : ''}</div>
    <table><thead><tr><th>تاریخ</th><th>نوع</th><th>طرف حساب</th><th>شرح</th><th>حساب مالی</th><th>مبلغ</th>${runMap ? '<th>مانده پس از تراکنش</th>' : ''}</tr></thead>
    <tbody>${rows.length?rows.slice(0, shown).map(x=>{
      const signed=selAcc ? _ftSignedAmountForAccount(x, selAcc.id) : (x.kind==='income'||x.kind==='reconcile_adj' ? x.amount : x.kind==='transfer' ? 0 : -x.amount);
      const amtColor=x.kind==='transfer' && !selAcc ? '#60a5fa' : (signed>=0 ? 'var(--green)' : 'var(--red)');
      const amtSign=x.kind==='transfer' && !selAcc ? '⇄ ' : (signed>=0 ? '+' : '−');
      const runBal=runMap && runMap.has(x.id) ? runMap.get(x.id) : null;
      return `<tr><td data-label="تاریخ">${DateService.disp(x.date)||'—'}</td><td data-label="نوع"><span class="tag" style="color:${kindColor[x.kind]};background:color-mix(in srgb, ${kindColor[x.kind]} 15%, transparent)">${x.kindLabel}</span></td><td data-label="طرف حساب">${escapeHtml(x.party)}</td><td data-label="شرح" style="color:var(--text2);font-size:11px">${escapeHtml(x.description)}</td><td data-label="حساب مالی" style="color:${(x.accountId||x.kind==='transfer')?'var(--accent2)':'var(--text3)'}">${escapeHtml(x.account)}</td><td data-label="مبلغ" style="font-weight:800;color:${amtColor}">${amtSign}${fmt(Math.abs(x.amount))} <small>${escapeHtml(x.currency)}</small></td>${runMap ? `<td data-label="مانده" style="font-weight:700;color:${runBal>=0?'var(--text)':'var(--red)'}">${runBal!=null?fmt(runBal):'—'}</td>` : ''}</tr>`;
    }).join(''):`<tr><td colspan="${runMap?7:6}"><div class="empty"><span>📒</span>تراکنشی با این فیلتر پیدا نشد</div></td></tr>`}</tbody></table>
    ${rows.length > shown ? `<button type="button" class="todo-show-more" onclick="showMoreFinancialTransactions()">نمایش بیشتر (${fa(rows.length - shown)} تراکنش دیگر)</button>` : ''}
  </div>`;
  setContent(html);initDatePickers();
  if (f.query) {
    const qi = document.getElementById('ft-query');
    if (qi) { qi.focus(); try { qi.setSelectionRange(f.query.length, f.query.length); } catch (e) {} }
  }
}

function _fiscalYearReport(year) {
  const inYear=d=>DateService.monthOfForYear(d,year)?.y===Number(year); // سالِ گزارش در تقویم خودش
  const rows=_financialTransactionRows().filter(x=>inYear(x.date));
  const income=rows.filter(x=>x.kind==='income'&&x.currency===_mainCurrency()).reduce((s,x)=>s+x.amount,0);
  const salaries=rows.filter(x=>x.kind==='salary').reduce((s,x)=>s+x.amount,0);
  const expenses=rows.filter(x=>x.kind==='expense').reduce((s,x)=>s+x.amount,0);
  const loanPayments=rows.filter(x=>x.kind==='loan'&&x.currency===_mainCurrency()).reduce((s,x)=>s+x.amount,0);
  const byCategory={};
  (_db.expenses||[]).filter(e=>inYear(e.date_jalali)).forEach(e=>{const k=e.category||'سایر';byCategory[k]=(byCategory[k]||0)+Number(e.amount||0);});
  const topCategory=Object.entries(byCategory).sort((a,b)=>b[1]-a[1])[0]||null;
  let receivables=0;
  let customerCredit=0;
  const fxMap=new Map();
  for (const stu of (_db.students||[])) {
    const sum = typeof _studentListSummary === 'function' ? _studentListSummary(stu) : stu;
    const bal = Number(sum?.balance || 0);
    if (bal > 0) receivables += bal;
    else if (bal < 0) customerCredit += Math.abs(bal);
    for (const fx of (sum?.fxBooks || [])) {
      const fBal = Number(fx?.balance || 0);
      if (fBal > 0) fxMap.set(fx.currency, Math.round(((fxMap.get(fx.currency) || 0) + fBal) * 100) / 100);
    }
  }
  receivables = Math.round(receivables * 100) / 100;
  customerCredit = Math.round(customerCredit * 100) / 100;
  const fxReceivables = [...fxMap.entries()].map(([currency, amount]) => ({ currency, amount }));
  const unpaidStaff=(_db.staff_monthly||[]).filter(x=>!x.paid).reduce((s,x)=>s+Number(x.total||0),0);
  return {year,rows:rows.length,income,salaries,expenses,loanPayments,outgoing:salaries+expenses,cashOutgoing:salaries+expenses+loanPayments,profit:income-salaries-expenses,cashNet:income-salaries-expenses-loanPayments,receivables,customerCredit,fxReceivables,unpaidStaff,topCategory};
}
function openFiscalYearClosing(year=null) {
  const available=[...new Set(_financialTransactionRows().map(x=>DateService.monthOf(x.date)?.y).filter(Boolean))].sort((a,b)=>b-a);
  const selected=Number(year||(_financialTransactionsFilters().year!=='all'&&_financialTransactionsFilters().year)||available[0]||DateService.currentMonth().y);
  const report=_fiscalYearReport(selected);
  _db.fiscal_year_closings=_db.fiscal_year_closings||[];
  const closing=_db.fiscal_year_closings.find(x=>Number(x.year)===selected&&x.closed!==false);
  const opts=available.length?available.map(y=>`<option value="${y}" ${Number(y)===selected?'selected':''}>${fa(y)}</option>`).join(''):`<option value="${selected}">${fa(selected)}</option>`;
  const status=closing?`<div style="padding:10px 12px;border-radius:10px;background:rgba(62,207,142,.11);color:var(--green);font-size:12px;margin-bottom:12px">✓ گزارش سال ${fa(selected)} در ${DateService.disp(closing.closed_date||'')} بسته و ثبت شده است.</div>`:`<div style="padding:10px 12px;border-radius:10px;background:rgba(251,191,36,.10);color:var(--amber);font-size:12px;margin-bottom:12px">این عمل یک تصویر ثابت از گزارش سال ثبت می‌کند و داده‌های تراکنش را حذف نمی‌کند.</div>`;
  const lockNote=_fiscalYearLockHtml(selected,closing);
  const fxRecHtml=(report.fxReceivables||[]).map(f=>`<span style="margin-inline-start:6px">+ ${fmt(f.amount)} ${escapeHtml(f.currency)}</span>`).join('');
  const creditRowHtml=report.customerCredit>0?`<div class="detail-row"><span class="detail-key">بستانکاری (اعتبار) مشتریان</span><span class="detail-val balance-credit">${fmt(report.customerCredit)} ${_curLabel()}</span></div>`:'';
  const loanRowHtml=report.loanPayments>0?`<div class="detail-row"><span class="detail-key">اقساط وام پرداخت‌شده در سال</span><span class="detail-val amount-debt">${fmt(report.loanPayments)} ${_curLabel()}</span></div>`:'';
  const content=`<div class="form-group"><label class="form-label">سال مالی</label><select class="form-select" id="fy-year" onchange="openFiscalYearClosing(this.value)">${opts}</select></div>${status}${lockNote}<div class="stats-row" style="margin:12px 0"><div class="stat-card s-green"><div class="stat-label">درآمد واقعی</div><div class="stat-value">${fmt(report.income)}</div><div class="stat-sub">${_curLabel()} · دریافت مشتریان</div></div><div class="stat-card s-red"><div class="stat-label">هزینه و حقوق</div><div class="stat-value">${fmt(report.outgoing)}</div><div class="stat-sub">${_curLabel()}${report.loanPayments>0?` (جدا از ${fmt(report.loanPayments)} قسط وام)`:''}</div></div><div class="stat-card"><div class="stat-label">سود نقدی</div><div class="stat-value" style="color:${report.profit>=0?'var(--green)':'var(--red)'}">${fmt(report.profit)}</div><div class="stat-sub">${_curLabel()}${report.loanPayments>0?` · خالص با قسط: ${fmt(report.cashNet)}`:''}</div></div></div><div class="detail-section"><div class="detail-row"><span class="detail-key">تعداد تراکنش‌های سال</span><span class="detail-val">${fa(report.rows)}</span></div><div class="detail-row"><span class="detail-key">بیشترین دسته هزینه</span><span class="detail-val">${report.topCategory?`${escapeHtml(report.topCategory[0])} · ${fmt(report.topCategory[1])} ${_curLabel()}`:'—'}</span></div><div class="detail-row"><span class="detail-key">مطالبات باز فعلی مشتریان</span><span class="detail-val amount-debt">${fmt(report.receivables)} ${_curLabel()}${fxRecHtml}</span></div>${creditRowHtml}${loanRowHtml}<div class="detail-row"><span class="detail-key">تعهدات پرداخت‌نشده پرسنل</span><span class="detail-val amount-debt">${fmt(report.unpaidStaff)} ${_curLabel()}</span></div></div><div class="form-group" style="margin-top:12px"><label class="form-label">یادداشت مدیریتی سال</label><textarea class="form-input" id="fy-note" rows="3" placeholder="مثلاً: تمرکز سال بعد روی کاهش هزینه تبلیغات">${escapeHtml(closing?.note||'')}</textarea></div>`;
  const actions=closing?[{label:'بازگشایی گزارش',cls:'btn-ghost',action:`reopenFiscalYear(${selected})`},{label:'بستن',cls:'btn-primary',action:'closeModal()'}]:[{label:'ثبت و بستن سال',cls:'btn-primary',action:`confirmFiscalYearClosing(${selected})`},{label:'انصراف',cls:'btn-ghost',action:'closeModal()'}];
  openModal(`🏁 بستن سال مالی ${fa(selected)}`,content,actions,{fullPage:true});
}
// آخرین روز سال مالی در تقویم خود حساب؛ سالی که تمام نشده قفل نمی‌شود.
function _fiscalYearEnd(year) {
  const end=DateService.monthRange({y:Number(year),m:12})[1];
  return financeDateKey(end)<financeDateKey(_formatJalali(..._todayJalali()))?end:'';
}
function _fiscalYearLockHtml(year,closing) {
  if(_teamAccessSession())return '';
  const end=_fiscalYearEnd(year);
  const locked=end&&financeDateKey(_financeLockDate())>=financeDateKey(end);
  if(locked)return `<div class="fin-lock-line"><span>🔒 اسناد این سال قفل است و عوض نمی‌شود.</span><button type="button" class="btn btn-ghost btn-sm" onclick="openFinanceLockForm()">تغییر یا باز کردن قفل</button></div>`;
  if(!end)return '<p class="tp-field-hint">این سال هنوز تمام نشده؛ بعد از پایان سال می‌توانی اسنادش را هم قفل کنی.</p>';
  if(closing)return `<div class="fin-lock-line"><span>اسناد این سال هنوز قابل تغییر است.</span><button type="button" class="btn btn-ghost btn-sm" onclick="openFinanceLockForm('${end}')">🔒 قفل تا ${escapeHtml(DateService.disp(end))}</button></div>`;
  return `<label class="fin-lock-line"><input type="checkbox" id="fy-lock" checked><span>🔒 اسناد تا ${escapeHtml(DateService.disp(end))} هم قفل شود<small>بعد از آن، ثبت، ویرایش یا حذف سند با تاریخ این سال ممکن نیست، تا خودت قفل را باز کنی.</small></span></label>`;
}
async function confirmFiscalYearClosing(year) {
  const lockTo=document.getElementById('fy-lock')?.checked?_fiscalYearEnd(year):'';
  if(!await tpConfirm(`گزارش سال مالی ${fa(year)} ثبت و بسته شود؟${lockTo?` اسناد مالی تا ${DateService.disp(lockTo)} هم قفل می‌شود.`:''}`))return;
  _db.fiscal_year_closings=_db.fiscal_year_closings||[];
  const snapshot={..._fiscalYearReport(year),created_at:new Date().toISOString()};
  const existing=_db.fiscal_year_closings.find(x=>Number(x.year)===Number(year));
  const record={year:Number(year),closed:true,closed_date:_formatJalali(..._todayJalali()),note:(document.getElementById('fy-note')?.value||'').trim(),snapshot,updated_at:new Date().toISOString()};
  if(existing)Object.assign(existing,record);else _db.fiscal_year_closings.push({id:_nextId('fiscal_year_closings'),...record,created_at:new Date().toISOString()});
  _save();closeModal();
  const lockError=lockTo?await _saveFinanceLock(lockTo):'';
  if(lockError)void tpAlert(`گزارش سال ${fa(year)} بسته شد، ولی اسناد قفل نشد: ${lockError}`,{title:'قفل نشد'});
  else showToast(`سال مالی ${fa(year)} بسته ${lockTo?'و قفل ':''}شد ✓`,'success');
  if(currentPage==='transactions')renderFinancialTransactions();
}
function reopenFiscalYear(year) {
  const record=(_db.fiscal_year_closings||[]).find(x=>Number(x.year)===Number(year));
  if(!record)return;
  record.closed=false;record.reopened_at=new Date().toISOString();record.updated_at=new Date().toISOString();_save();showToast(`گزارش سال ${fa(year)} بازگشایی شد`,'success');openFiscalYearClosing(year);
}

// ── گزارش تغییرات مالی و قفل دوره ──
// تاریخچه فقط روی سرور است و هر بار صفحه‌به‌صفحه خوانده می‌شود؛ در داده همگام‌شونده گوشی چیزی از آن نیست.
const FA_LOG_TYPES = [['', 'همه سندها'], ['payments', 'دریافت‌ها'], ['expenses', 'هزینه‌ها'], ['packages', 'فروش‌های تکی'], ['invoices', 'فاکتورها'],
  ['returns', 'مرجوعی‌ها'], ['account_transfers', 'انتقال بین حساب‌ها'], ['purchases', 'خرید از تأمین‌کننده'], ['period_lock', 'قفل دوره'], ['backup', 'بازگردانی پشتیبان']];
const FA_LOG_DOC = { payments: 'دریافت', expenses: 'هزینه', packages: 'فروش', invoices: 'فاکتور', invoice_returns: 'مرجوعی فاکتور', sale_returns: 'مرجوعی فروش',
  account_transfers: 'انتقال بین حساب‌ها', purchases: 'خرید', period_lock: 'قفل دوره مالی', backup: 'پشتیبان' };
const FA_LOG_ACTION = { create: ['ثبت', 'good'], update: ['ویرایش', 'warn'], delete: ['حذف', 'bad'], void: ['ابطال', 'bad'], cancel: ['لغو', 'bad'],
  restore: ['بازگردانی', 'warn'], lock: ['بستن قفل', 'good'], unlock: ['باز کردن قفل', 'bad'] };
const FA_LOG_FIELD = { amount: 'مبلغ', date: 'تاریخ سند', account: 'حساب', to_account: 'به حساب', party: 'طرف حساب', item: 'کالا یا خدمت', quantity: 'تعداد', category: 'دسته',
  method: 'روش', cheque: 'چک', number: 'شماره', due: 'سررسید', status: 'وضعیت', mode: 'نوع مرجوعی', currency: 'ارز', note: 'شرح', lock_date: 'قفل تا', count: 'تعداد سند', from: 'از تاریخ', to: 'تا تاریخ' };
const FA_LOG_WORD = { status: { final: 'قطعی', void: 'باطل', quote: 'پیش‌فاکتور', quote_closed: 'پیش‌فاکتور بسته‌شده' }, mode: { refund: 'پس دادن پول', exchange: 'تعویض', credit: 'بستانکاری', deduct: 'کم شدن از مانده' } };
let _faLog = null;

function _faLogValue(key, value, currency) {
  if (value === '' || value == null) return key === 'lock_date' ? 'بدون قفل' : 'خالی';
  if (key === 'amount') return `${fmt(value)} ${_moneyCurrency(currency)}`;
  if (['date', 'due', 'lock_date', 'from', 'to'].includes(key)) return _financeLockDay(value);
  if (key === 'cheque') return CHEQUE_STATUS[value] || '';
  if (key === 'quantity' || key === 'count') return fa(value);
  return FA_LOG_WORD[key]?.[value] || String(value);
}
function _faLogRowHtml(row) {
  const [verb, tone] = FA_LOG_ACTION[row.action] || [row.action, 'warn'];
  const doc = FA_LOG_DOC[row.doc_type] || 'سند';
  const group = row.after?.count > 0;
  const currency = row.currency;
  const text = (key, side) => escapeHtml(_faLogValue(key, side?.[key], currency));
  let detail = '';
  if (row.before && row.after) { // ویرایش: فقط چیزهایی که عوض شده
    detail = `<ul class="fa-log-diff">${Object.keys(row.after).map(key => `<li><span>${FA_LOG_FIELD[key] || key}</span><b><del>${text(key, row.before)}</del> ← <ins>${text(key, row.after)}</ins></b></li>`).join('')}</ul>`;
  } else {
    const side = row.after || row.before;
    const keys = Object.keys(side || {}).filter(key => key !== 'currency' && !(group && key === 'count'));
    if (keys.length) detail = `<details class="fa-log-more"><summary>جزئیات</summary><ul class="fa-log-diff">${keys.map(key => `<li><span>${FA_LOG_FIELD[key] || key}</span><b>${text(key, side)}</b></li>`).join('')}</ul></details>`;
  }
  const showAmount = row.amount != null && row.doc_type !== 'period_lock' && row.doc_type !== 'backup';
  return `<article class="fa-log-row is-${tone}">
    <header><b>${verb} ${row.action.endsWith('lock') ? '' : `${group ? `${fa(row.after.count)} ` : ''}${doc}`}</b>${showAmount ? `<strong>${fmt(row.amount)} ${escapeHtml(_moneyCurrency(currency))}</strong>` : ''}</header>
    ${row.title ? `<div class="fa-log-title">${escapeHtml(row.title)}</div>` : ''}
    ${detail}
    <small>${escapeHtml(row.actor_name || 'کاربر حذف‌شده')} · ${escapeHtml(DateService.fromInstantTime(new Date(row.at)))}</small>
  </article>`;
}

// تاریخچه یک سند داخل فرم خودش؛ هر بار باز شدن دوباره خوانده می‌شود تا تغییر تازه همکار هم بیاید.
async function _faDocLogOpen(box) {
  if (!box?.open) return;
  const list = box.querySelector('.fa-doc-log-list');
  const run = box._faRun = (box._faRun || 0) + 1;
  list.innerHTML = '<p class="tp-field-hint">در حال خواندن…</p>';
  let page = null;
  try {
    const response = await _apiFetch(_faLogUrl('/finance-audit') + '&docs=' + encodeURIComponent(box.dataset.docs));
    if (response.ok) page = await response.json();
  } catch (e) { /* پیام پایین */ }
  if (!list.isConnected || box._faRun !== run) return;
  list.innerHTML = !page ? '<p class="tp-field-hint">تاریخچه خوانده نشد؛ اینترنت لازم دارد. ببند و دوباره باز کن.</p>'
    : !page.items.length ? '<p class="tp-field-hint">برای این سند تغییری ثبت نشده است. سندهای پیش از اضافه شدن تاریخچه یا ورود گروهی از اکسل، ردیف «ثبت» جدا ندارند.</p>'
      : page.items.map(_faLogRowHtml).join('') + (page.next_cursor ? '<p class="tp-field-hint">۵۰ تغییر آخر نشان داده شده است.</p>' : '');
}

// بازه بر اساس زمان انجام تغییر است، نه تاریخ خود سند.
function _faLogRange() {
  const start = jalali => { const parts = parseJalali(jalali); if (!parts) return 0; const [y, m, d] = jalaliToGregorian(...parts); return new Date(y, m - 1, d).getTime(); };
  if (_faLog.period === 'custom') {
    const to = start(_faLog.to);
    return { from: start(_faLog.from), to: to ? to + 86400000 : 0 };
  }
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  return { from: _faLog.period === 'all' ? 0 : midnight.getTime() - (Number(_faLog.period) - 1) * 86400000, to: 0 };
}

function _faLogUrl(path) {
  return '/api/data/' + encodeURIComponent(_sbUser?.id || '') + path + _workspaceQuery();
}

async function openFinanceAuditLog() {
  if (_teamAccessSession()) { showToast('گزارش تغییرات مالی فقط برای صاحب حساب است', 'error'); return; }
  _faLog = { period: '30', from: '', to: '', type: '', actor: '', items: [], actors: [], cursor: null, run: 0 };
  const option = ([value, label], chosen) => `<option value="${value}"${value === chosen ? ' selected' : ''}>${label}</option>`;
  openModal('🕘 گزارش تغییرات مالی', `<div class="fa-log">
    <div id="fa-log-lock">${_faLogLockHtml()}</div>
    <div class="fa-log-filters">
      <label><span>زمان تغییر</span><select class="form-select" id="fa-log-period" onchange="_faLogFilter()">${[['1', 'امروز'], ['7', '۷ روز اخیر'], ['30', '۳۰ روز اخیر'], ['all', 'همه'], ['custom', 'انتخاب تاریخ…']].map(item => option(item, '30')).join('')}</select></label>
      <label><span>نوع سند</span><select class="form-select" id="fa-log-type" onchange="_faLogFilter()">${FA_LOG_TYPES.map(item => option(item, '')).join('')}</select></label>
      <label><span>کاربر</span><select class="form-select" id="fa-log-actor" onchange="_faLogFilter()"><option value="">همه کاربران</option></select></label>
    </div>
    <div class="fa-log-dates" id="fa-log-dates" hidden>
      ${calendarDateFieldHtml('fa-log-from', _formatJalali(..._todayJalali()), 'از تاریخ')}
      ${calendarDateFieldHtml('fa-log-to', _formatJalali(..._todayJalali()), 'تا تاریخ')}
      <button type="button" class="btn btn-primary btn-sm" onclick="_faLogFilter()">نمایش</button>
    </div>
    <div id="fa-log-list" aria-live="polite"><p class="tp-field-hint">در حال خواندن…</p></div>
  </div>`, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }], { fullPage: true });
  initDatePickers();
  await _faLogLoad();
}

function _faLogFilter() {
  if (!_faLog) return;
  const value = id => document.getElementById(id)?.value || '';
  Object.assign(_faLog, { period: value('fa-log-period'), type: value('fa-log-type'), actor: value('fa-log-actor'), from: readCalendarDateField('fa-log-from'), to: readCalendarDateField('fa-log-to') });
  const dates = document.getElementById('fa-log-dates');
  if (dates) dates.hidden = _faLog.period !== 'custom';
  return _faLogLoad();
}

async function _faLogLoad(more = false) {
  const job = _faLog, list = document.getElementById('fa-log-list');
  if (!job || !list) return;
  const run = ++job.run;
  if (!more) Object.assign(job, { items: [], cursor: null });
  const range = _faLogRange();
  const query = Object.entries({ type: job.type, actor: job.actor, from: range.from || '', to: range.to || '', cursor: job.cursor || '' })
    .filter(([, value]) => value).map(([key, value]) => `&${key}=${encodeURIComponent(value)}`).join('');
  let page = null;
  try {
    const response = await _apiFetch(_faLogUrl('/finance-audit') + query);
    if (response.ok) page = await response.json();
  } catch (e) { /* پیام پایین */ }
  if (_faLog !== job || job.run !== run || !list.isConnected) return;
  if (!page) {
    list.innerHTML = '<p class="tp-field-hint">گزارش خوانده نشد. این گزارش روی سرور است و اینترنت لازم دارد.</p><button type="button" class="btn btn-ghost btn-sm" onclick="_faLogLoad()">تلاش دوباره</button>';
    return;
  }
  job.items.push(...(page.items || []));
  job.cursor = page.next_cursor;
  if (page.actors) {
    const select = document.getElementById('fa-log-actor');
    if (select) select.innerHTML = '<option value="">همه کاربران</option>' + page.actors.map(row => `<option value="${escapeHtml(row.id)}"${row.id === job.actor ? ' selected' : ''}>${escapeHtml(row.name || 'کاربر حذف‌شده')}</option>`).join('');
  }
  _setFinanceLockDate(page.lock?.date || '');
  const lock = document.getElementById('fa-log-lock');
  if (lock) lock.innerHTML = _faLogLockHtml(page.lock);
  list.innerHTML = job.items.length
    ? job.items.map(_faLogRowHtml).join('') + (job.cursor ? '<button type="button" class="todo-show-more" onclick="_faLogLoad(true)">نمایش بیشتر</button>' : '')
    : '<div class="empty"><span>🕘</span>با این فیلتر تغییری ثبت نشده است. تاریخچه از زمان اضافه شدن همین بخش شروع می‌شود.</div>';
}

function _faLogLockHtml(lock = null) {
  const date = _financeLockDate();
  return `<div class="fin-lock-line"><span>${date ? `🔒 اسناد تا <b>${escapeHtml(_financeLockDay(date))}</b> قفل است${lock?.by ? ` <small>${escapeHtml(lock.by)} · ${escapeHtml(DateService.fromInstant(new Date(lock.at)))}</small>` : ''}`
    : '🔓 هیچ دوره‌ای قفل نیست'}</span><button type="button" class="btn btn-ghost btn-sm" onclick="openFinanceLockForm()">${date ? 'تغییر یا باز کردن قفل' : 'قفل تغییرات تا تاریخ…'}</button></div>`;
}

function openFinanceLockForm(suggested = '') {
  if (_teamAccessSession()) { showToast('قفل دوره مالی فقط با صاحب حساب است', 'error'); return; }
  const date = _financeLockDate();
  const month = DateService.currentMonth();
  const lastMonthEnd = DateService.monthRange(DateService.shiftMonth(month, -1))[1];
  openModal('🔒 قفل دوره مالی', `<div class="fa-log">
    ${date ? `<div class="fin-lock-line"><span>الان اسناد تا <b>${escapeHtml(_financeLockDay(date))}</b> قفل است.</span></div>` : ''}
    ${calendarDateFieldHtml('fin-lock-date', suggested || date || lastMonthEnd, 'قفل تغییرات تا تاریخ')}
    <p class="tp-field-hint">بعد از قفل، هیچ‌کس، حتی خودت، نمی‌تواند دریافت، هزینه، فروش، فاکتور، مرجوعی، خرید، انتقال یا حقوقی با تاریخ همان روز یا پیش از آن ثبت، ویرایش یا حذف کند.</p>
    <p class="tp-field-hint">چک قدیمی با تاریخ امروز وصول می‌شود و فاکتور قدیمی با تاریخ امروز مرجوع می‌شود.</p>
  </div>`, [
    { label: '🔒 قفل کن', cls: 'btn-primary', action: 'saveFinanceLock()' },
    ...(date ? [{ label: '🔓 باز کردن قفل', cls: 'btn-danger', action: 'clearFinanceLock()' }] : []),
    { label: 'بازگشت', cls: 'btn-ghost', action: 'openFinanceAuditLog()' },
  ]);
  initDatePickers();
}

const _FINANCE_LOCK_ERRORS = { invalid_finance_lock_date: 'تاریخ قفل معتبر نیست.', finance_lock_future: 'تاریخ قفل نمی‌تواند بعد از امروز باشد.', finance_audit_owner_only: 'قفل دوره مالی فقط با صاحب حساب است.' };
// متن خطا، یا خالی یعنی انجام شد.
async function _saveFinanceLock(date, confirm = false) {
  try {
    // کارهای مالیِ فرستاده‌نشده همین دستگاه اول برسند، وگرنه پشت قفل می‌مانند.
    if (date) await _syncToServer();
    const response = await _apiFetch(_faLogUrl('/finance-lock'), { method: 'POST', body: JSON.stringify({ date, confirm }) });
    const answer = await response.json();
    if (!response.ok) return _FINANCE_LOCK_ERRORS[answer.error] || 'سرور قفل را ذخیره نکرد؛ دوباره تلاش کن.';
    _setFinanceLockDate(answer.lock?.date || '');
    return '';
  } catch (e) { return 'برای تغییر قفل، اتصال اینترنت لازم است.'; }
}
async function saveFinanceLock() {
  const date = readCalendarDateField('fin-lock-date'), key = financeDateKey(date), current = financeDateKey(_financeLockDate());
  if (!key) { showToast('تاریخ قفل را انتخاب کن', 'error'); return; }
  if (key === current) { showToast('همین تاریخ از قبل قفل است', 'info'); return; }
  const back = key < current;
  const question = back ? `قفل عقب می‌رود و اسناد بعد از ${_financeLockDay(date)} تا ${_financeLockDay()} دوباره قابل تغییر می‌شود. ادامه می‌دهی؟`
    : `اسناد مالی تا ${_financeLockDay(date)} قفل شود؟`;
  if (!await tpConfirm(question, { danger: back, okText: back ? 'بله، عقب ببر' : 'قفل کن' })) return;
  const error = await _saveFinanceLock(date, back);
  if (error) { showToast(error, 'error'); return; }
  showToast('قفل دوره مالی ذخیره شد ✓', 'success');
  await openFinanceAuditLog();
}
async function clearFinanceLock() {
  if (!await tpConfirm(`همه اسناد تا ${_financeLockDay()} دوباره قابل ثبت، ویرایش و حذف می‌شود. این کار با نام تو در گزارش تغییرات مالی می‌ماند. قفل باز شود؟`,
    { danger: true, okText: 'بله، قفل را باز کن', title: 'باز کردن قفل دوره مالی' })) return;
  const error = await _saveFinanceLock('', true);
  if (error) { showToast(error, 'error'); return; }
  showToast('قفل دوره مالی باز شد', 'success');
  await openFinanceAuditLog();
}

function _budgetFor(year, month=0) { return (_db.financial_budgets||[]).find(b=>Number(b.year)===Number(year)&&Number(b.month||0)===Number(month||0)); }
function _budgetActual(year, month=0) {
  // سال/ماه بودجه در تقویم خودش (سال بالای ۱۷۰۰ = میلادی)
  const match=date=>{const mo=DateService.monthOfForYear(date,year);return !!mo&&Number(mo.y)===Number(year)&&(!month||Number(mo.m)===Number(month));};
  const income=(_db.payments||[]).filter(p=>(p.currency||_mainCurrency())===_mainCurrency()&&match(p.date_jalali)).reduce((s,p)=>s+Number(p.amount||0),0);
  const rows=(_db.expenses||[]).filter(e=>(e.currency||_mainCurrency())===_mainCurrency()&&match(e.date_jalali));
  const expenses=rows.reduce((s,e)=>s+Number(e.amount||0),0);
  const categories={};rows.forEach(e=>{const k=e.category||'سایر';categories[k]=(categories[k]||0)+Number(e.amount||0);});
  return {income,expenses,profit:income-expenses,categories};
}
function _budgetProgress(value,target) { return target>0?Math.round(value/target*100):0; }
function _budgetBar(value,target,color='var(--accent)') { const p=Math.min(100,_budgetProgress(value,target));return `<div style="height:7px;border-radius:99px;background:var(--bg3);overflow:hidden;margin-top:6px"><span style="display:block;height:100%;width:${p}%;background:${color};border-radius:99px"></span></div>`; }
function _budgetCategoryFields(limits={}) { return EXPENSE_CATEGORIES.map(c=>`<div class="form-group"><label class="form-label">سقف ${c}</label><input class="form-input amount-input" data-budget-category="${c}" inputmode="numeric" value="${limits[c]?fmt(limits[c]):''}" placeholder="بدون سقف"></div>`).join(''); }
function openBudgetManager() {
  _db.financial_budgets=_db.financial_budgets||[];
  const rows=[..._db.financial_budgets].sort((a,b)=>Number(b.year)*100+Number(b.month||0)-(Number(a.year)*100+Number(a.month||0)));
  const header='<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px"><div style="font-size:11px;color:var(--text3)">هدف درآمد، سقف هزینه و سقف دسته‌ها را برای کنترل مالی تعیین کنید.</div><button class="btn btn-primary btn-sm" onclick="openBudgetForm()">+ بودجه جدید</button></div>';
  const cards=rows.map(b=>{const a=_budgetActual(b.year,b.month);const label=b.month?DateService.recordMonthLabel(b.year,b.month):`سال ${fa(b.year)}`;const profitColor=a.profit>=0?'var(--green)':'var(--red)';return `<div style="padding:12px;border:1px solid var(--border2);border-radius:12px;background:var(--bg3)"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b>${label}</b><div style="display:flex;gap:5px"><button class="btn btn-ghost btn-sm" onclick="openBudgetForm(${b.id})">ویرایش</button><button class="btn btn-danger btn-sm" onclick="deleteFinancialBudget(${b.id})">حذف</button></div></div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-top:10px;font-size:11px"><div>درآمد: <b style="color:var(--green)">${fmt(a.income)} / ${fmt(b.income_target||0)}</b>${_budgetBar(a.income,b.income_target,'var(--green)')}</div><div>هزینه: <b style="color:var(--red)">${fmt(a.expenses)} / ${fmt(b.expense_limit||0)}</b>${_budgetBar(a.expenses,b.expense_limit,'var(--red)')}</div><div>سود: <b style="color:${profitColor}">${fmt(a.profit)} / ${fmt(b.profit_target||0)}</b>${_budgetBar(a.profit,b.profit_target,'var(--accent)')}</div></div></div>`;}).join('');
  const html=header+(cards?`<div style="display:flex;flex-direction:column;gap:8px">${cards}</div>`:'<div style="text-align:center;color:var(--text3);padding:30px">هنوز بودجه‌ای تعریف نشده است.</div>');
  openModal('🎯 بودجه و هدف مالی',html,[{label:'بستن',cls:'btn-ghost',action:'closeModal()'}],{fullPage:true});
}
function openBudgetForm(id=null) {
  const b=id==null?{}:(_db.financial_budgets||[]).find(x=>Number(x.id)===Number(id))||{};
  const{y:year,m:month}=DateService.currentMonth();const months=DateService.isGregorianYear(b.year||year)?GMONTHS:JMONTHS;
  const html=`<div class="form-grid"><div class="form-group"><label class="form-label">سال</label><input class="form-input" id="budget-year" type="text" inputmode="decimal" data-num value="${b.year||year}"></div><div class="form-group"><label class="form-label">دوره</label><select class="form-select" id="budget-month"><option value="0" ${!b.month?'selected':''}>بودجه سالانه</option>${months.map((n,i)=>`<option value="${i+1}" ${Number(b.month)===i+1?'selected':''}>${n}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">هدف درآمد (${_curLabel()})</label><input class="form-input amount-input" id="budget-income" inputmode="numeric" value="${b.income_target?fmt(b.income_target):''}"></div><div class="form-group"><label class="form-label">سقف هزینه کل (${_curLabel()})</label><input class="form-input amount-input" id="budget-expense" inputmode="numeric" value="${b.expense_limit?fmt(b.expense_limit):''}"></div><div class="form-group full"><label class="form-label">هدف سود نقدی (${_curLabel()})</label><input class="form-input amount-input" id="budget-profit" inputmode="numeric" value="${b.profit_target?fmt(b.profit_target):''}"></div><div class="form-group full"><label class="form-label">سقف هزینه بر اساس دسته (اختیاری)</label><div class="form-grid" style="margin-top:8px">${_budgetCategoryFields(b.category_limits||{})}</div></div></div>`;
  openModal(id==null?'🎯 بودجه جدید':'✏️ ویرایش بودجه',html,[{label:'ذخیره',cls:'btn-primary',action:`saveFinancialBudget(${id==null?'null':Number(id)})`},{label:'انصراف',cls:'btn-ghost',action:'openBudgetManager()'}],{fullPage:true});
}
function saveFinancialBudget(id=null) {
  const year=Number(document.getElementById('budget-year')?.value),month=Number(document.getElementById('budget-month')?.value||0);
  if(!year||year<1300){showToast('سال مالی معتبر وارد کنید','error');return;}
  const limits={};document.querySelectorAll('[data-budget-category]').forEach(el=>{const v=_expenseAmountValue(el.value);if(v>0)limits[el.dataset.budgetCategory]=v;});
  const data={year,month,income_target:_expenseAmountValue(document.getElementById('budget-income')?.value),expense_limit:_expenseAmountValue(document.getElementById('budget-expense')?.value),profit_target:_expenseAmountValue(document.getElementById('budget-profit')?.value),category_limits:limits,updated_at:new Date().toISOString()};
  _db.financial_budgets=_db.financial_budgets||[];const duplicate=_db.financial_budgets.find(b=>Number(b.year)===year&&Number(b.month||0)===month&&Number(b.id)!==Number(id));
  if(duplicate){Object.assign(duplicate,data);showToast('بودجه همان دوره به‌روزرسانی شد ✓','success');}else if(id==null){_db.financial_budgets.push({id:_nextId('financial_budgets'),...data,created_at:new Date().toISOString()});showToast('بودجه ذخیره شد ✓','success');}else{const b=_db.financial_budgets.find(x=>Number(x.id)===Number(id));if(b)Object.assign(b,data);}
  _save();openBudgetManager();if(currentPage==='dashboard')renderDashboard();
}
async function deleteFinancialBudget(id) { if(!await tpConfirm('این بودجه حذف شود؟'))return;_db.financial_budgets=(_db.financial_budgets||[]).filter(b=>Number(b.id)!==Number(id));_save();openBudgetManager(); }
function budgetDashboardHtml(year,month) { const b=_budgetFor(year,month);if(!b)return `<div class="detail-section"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div><h3 style="margin:0">🎯 بودجه ماه</h3><p style="font-size:11px;color:var(--text3);margin:5px 0 0">برای این ماه هنوز بودجه‌ای ثبت نشده است.</p></div><button class="btn btn-ghost btn-sm" onclick="openBudgetForm()">تعریف بودجه</button></div></div>`;const a=_budgetActual(year,month);const alerts=_budgetAlerts([b]).map(x=>`${x.title}: ${x.detail}`);return `<div class="detail-section"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3 style="margin:0">🎯 بودجه ${fa(year)}/${fa(month)}</h3><button class="btn btn-ghost btn-sm" onclick="openBudgetManager()">مدیریت</button></div><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin-top:12px;font-size:11px"><div>درآمد ${fmt(a.income)} / ${fmt(b.income_target)}${_budgetBar(a.income,b.income_target,'var(--green)')}</div><div>هزینه ${fmt(a.expenses)} / ${fmt(b.expense_limit)}${_budgetBar(a.expenses,b.expense_limit,'var(--red)')}</div><div>سود ${fmt(a.profit)} / ${fmt(b.profit_target)}${_budgetBar(a.profit,b.profit_target,'var(--accent)')}</div></div>${alerts.length?`<div style="font-size:11px;color:var(--amber);margin-top:10px">⚠️ ${alerts.map(escapeHtml).join('<br>⚠️ ')}</div>`:''}</div>`; }

// بودجه‌های ماه و سال جاری. «تعهد» = چیزی که هنوز هزینه نشده ولی تا پایان همان دوره (حداکثر ۳۰ روز) باید پرداخت شود.
function _currentBudgets() {
  const { y, m } = DateService.currentMonth();
  return [_budgetFor(y, m), _budgetFor(y, 0)].filter(Boolean);
}
function _budgetCoversItem(b, item) {
  if (item.kind === 'loan') return false;
  if (item.dueIn < 0) return true; // عقب‌افتاده همین حالا پرداخت می‌شود
  const mo = DateService.monthOfForYear(item.date, b.year);
  return !!mo && Number(mo.y) === Number(b.year) && (!Number(b.month) || Number(mo.m) === Number(b.month));
}
function _budgetAlerts(budgets = _currentBudgets(), forecast = _cashForecastReady() ? _cashForecast(30) : null) {
  const alerts = [];
  for (const b of budgets) {
    const actual = _budgetActual(b.year, b.month);
    const pending = (forecast?.outgoing || []).filter(item => _budgetCoversItem(b, item));
    const period = Number(b.month) ? DateService.recordMonthLabel(b.year, b.month) : `سال ${fa(b.year)}`;
    const check = (name, limit, spent, items) => {
      limit = Number(limit) || 0;
      if (!(limit > 0)) return;
      const committed = items.reduce((sum, item) => sum + item.amount, 0);
      const money = value => `${fmt(value)} ${_curLabel()}`;
      const title = `بودجه ${name} ${period}`;
      if (spent > limit) alerts.push({ kind: 'budget', title, detail: `${money(spent - limit)} بیشتر از سقف خرج شده`, urgent: true });
      else if (spent + committed > limit) alerts.push({ kind: 'budget', title, detail: `با ${money(committed)} تعهد پیش رو، ${money(spent + committed - limit)} از سقف رد می‌شود`, urgent: true });
      else if (spent >= limit * .8) alerts.push({ kind: 'budget', title, detail: `${fa(Math.round(spent / limit * 100))}٪ سقف خرج شده؛ ${money(limit - spent - committed)} آزاد مانده`, urgent: false });
    };
    check('کل هزینه', b.expense_limit, actual.expenses, pending);
    Object.entries(b.category_limits || {}).forEach(([category, limit]) =>
      check(category, limit, actual.categories[category] || 0, pending.filter(item => item.category === category)));
  }
  return alerts;
}

function _forecastDate(value) {
  const parts = parseJalali(String(value || ''));
  if (!parts) return '';
  const [year, month, day] = parts;
  if (DateService.isGregorianYear(year)) {
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
      ? isoToJalaliStr(date.toISOString().slice(0, 10)) : '';
  }
  return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= _jalaliDaysInMonth(year, month)
    ? _formatJalali(year, month, day) : '';
}

// نوبت‌های پیش روی هزینه‌های تکرارشونده (اجاره، اشتراک…). فقط‌خواندنی است: یادآور ذخیره‌شده بعد از پرداخت جلو نمی‌رود،
// پس هزینه‌ای هم‌دسته با همان شرح (یا اگر شرح ندارد، مبلغ نزدیک تا ۲۵٪) یعنی آن نوبت پرداخت شده است.
function _recurringExpenseDues(days = 30, refJalali) {
  const main = _mainCurrency();
  // «اجاره آذر» و «اجاره دی ۱۴۰۵» یک هزینه‌اند.
  const months = new Set([...JMONTHS, ...GMONTHS, 'ماه']);
  const text = value => enDigits(String(value || '')).replace(/[\d/]+/g, ' ').split(/\s+/).filter(word => word && !months.has(word)).join(' ');
  const expenses = (_db.expenses || []).filter(e => Number(e.amount) > 0 && e.source !== 'staff_payment');
  const byId = new Map(expenses.map(e => [String(e.id), e]));
  const series = new Map();
  for (const row of _db.expense_reminders || []) {
    const amount = Number(row.amount) || 0, repeat = Number(row.repeat_months) || 0;
    if (row.done || !(amount > 0) || !(repeat > 0) || !_forecastDate(row.due_date_jalali)) continue;
    if ((byId.get(String(row.expense_id))?.currency || main) !== main) continue;
    const label = text(row.description);
    const key = JSON.stringify([row.category || 'سایر', repeat, label || amount]);
    const known = series.get(key);
    if (!known || _jalaliKey(row.due_date_jalali) > _jalaliKey(known.due_date_jalali)) series.set(key, row);
  }
  const dues = [];
  for (const row of series.values()) {
    const amount = Number(row.amount), repeat = Number(row.repeat_months), label = text(row.description);
    const base = _jalaliParse(_forecastDate(row.due_date_jalali));
    const paidIn = Math.max(-Infinity, ...expenses.filter(e => (e.currency || main) === main &&
      (e.category || 'سایر') === (row.category || 'سایر') &&
      (label && text(e.description) ? text(e.description) === label : Math.abs(Number(e.amount) - amount) <= amount * .25) &&
      _forecastDate(e.date_jalali)).map(e => _daysUntil(_forecastDate(e.date_jalali), refJalali)));
    const at = step => _formatJalali(..._addMonths(...base, step * repeat));
    let step = 0;
    // پرداختِ تا ۱۰ روز زودتر هم همان نوبت است؛ از نوبت‌های قدیمیِ ثبت‌نشده فقط آخری می‌ماند.
    while (step < 600 && (_daysUntil(at(step), refJalali) < paidIn + 10 || _daysUntil(at(step + 1), refJalali) <= 0)) step++;
    for (let count = 0; count < 12 && _daysUntil(at(step), refJalali) <= days; count++, step++) {
      dues.push({ date: at(step), amount, category: row.category || 'سایر', label: String(row.description || '').trim(), expenseId: row.expense_id,
        reminderDays: Math.max(0, Number(row.reminder_days) || 0) });
    }
  }
  return dues;
}

function _cashForecast(days = 30, { excludeExpenseId, draftCheque, draftPurchase, recurring = true, refJalali, settledOnly = false } = {}) {
  const currency = _mainCurrency();
  const isMain = row => (row.currency || currency) === currency;
  const amountOf = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
  const byId = rows => new Map((rows || []).map(row => [String(row.id), row]));
  const students = byId(_db.students);
  const staff = byId(_db.staff);
  const packages = byId(_db.packages);
  const receipts = byId(_db.payments);
  const outgoing = [], cheques = [], incoming = [], undated = [];
  const append = (list, date, amount, party, fallback, title, handoffCoverage = 0, extra = {}) => {
    if (!(amount > 0)) return;
    if (!date) {
      if (list === outgoing && extra.kind !== 'cheque' && amount > handoffCoverage) undated.push({ amount: amount - handoffCoverage, name: [party?.name, party?.lname].filter(Boolean).join(' ') || fallback, title, ...extra });
      return;
    }
    const dueIn = _daysUntil(date, refJalali);
    if (dueIn <= days) {
      list.push({ date, dueIn, amount, name: [party?.name, party?.lname].filter(Boolean).join(' ') || fallback, title, handoffCoverage, ...extra });
    }
  };
  const addCredit = (credits, key, amount) => credits.set(key, (credits.get(key) || 0) + amount);
  const useCredit = (credits, key, amount) => {
    const balance = credits.get(key) || 0;
    const used = Math.min(balance, amount);
    if (used) credits.set(key, balance - used);
    return used;
  };

  const allSupplierPayments = (_db.expenses || []).filter(row => row.source === 'supplier_payment');
  const editedPayment = excludeExpenseId == null ? null
    : allSupplierPayments.find(row => String(row.id) === String(excludeExpenseId));
  const supplierPayments = allSupplierPayments.filter(row => row !== editedPayment);
  const handoffs = new Map(supplierPayments.filter(row => row.cheque_handoff?.payment_id != null)
    .map(row => [String(row.cheque_handoff.payment_id), row.cheque_handoff.status]));
  const pending = row => [0, '0'].includes(row.cheque?.status);
  const activeHandoff = status => status === 'pending' || status === 'confirmed';
  // Reserve the face value even when the cheque clears outside the selected period.
  const reservedByPackage = new Map();
  const reservedByInvoice = new Map();
  const settledByInvoice = new Map();
  for (const payment of _db.payments || []) {
    const invoiceId = packages.get(String(payment.package_id))?.invoice_id;
    if (!isMain(payment) || (payment.cheque && Number(payment.cheque.status) !== 1)) continue;
    if (invoiceId) addCredit(settledByInvoice, String(invoiceId), amountOf(payment.amount));
    if (!payment.package_id && payment.allocations?.length) {
      for (const share of paymentAllocationParts(payment).shares) {
        addCredit(settledByInvoice, share.invoice_id, share.amount);
      }
    }
  }
  for (const row of _db.packages || []) { // مرجوعیِ کم‌شده از مانده، دیگر دریافتنی نیست
    if (row?.sale_return && isMain(row) && Number(row.invoice_credit) > 0) addCredit(settledByInvoice, String(row.invoice_id), Number(row.invoice_credit));
  }
  const reservedByCustomer = new Map();
  const splitReservedByCustomer = new Map();
  const receiptCustomerByPackage = new Map();
  const packageKey = (pid, sid) => JSON.stringify([pid, sid]);

  for (const payment of _db.payments || []) {
    if (!isMain(payment) || !pending(payment)) continue;
    const status = handoffs.get(String(payment.id)) || payment.cheque.handoff_status;
    const handedOff = status ? status !== 'cancelled' : payment.cheque.handed_off;
    const amount = amountOf(payment.cheque.amount);
    const date = _forecastDate(payment.cheque.due);
    if (!handedOff) append(cheques, date, amount, students.get(String(payment.student_id)), 'مشتری', 'چک دریافتی');
    if (!date || (handedOff && status && !activeHandoff(status))) continue;
    const pid = String(payment.package_id ?? '');
    const sid = String(payment.student_id ?? packages.get(pid)?.student_id ?? '');
    const invoiceId = packages.get(pid)?.invoice_id;
    if (invoiceId) {
      addCredit(reservedByInvoice, String(invoiceId), amount);
    } else if (pid) {
      if (sid && !receiptCustomerByPackage.has(pid)) receiptCustomerByPackage.set(pid, sid);
      addCredit(reservedByPackage, packageKey(pid, sid), amount);
    } else if (sid) {
      const parts = payment.allocations?.length ? paymentAllocationParts(payment) : { shares: [], unallocated: amount };
      for (const share of parts.shares) addCredit(reservedByInvoice, share.invoice_id, share.amount);
      addCredit(parts.shares.length ? splitReservedByCustomer : reservedByCustomer, sid, parts.unallocated);
    }
  }

  // خرید داخل فرم (ذخیره‌نشده) جای نسخه ذخیره‌شده همان خرید می‌نشیند.
  const purchaseRows = draftPurchase ? [...(_db.purchases || []).filter(row => String(row.id) !== String(draftPurchase.id)), draftPurchase] : _db.purchases || [];
  const purchases = purchaseRows.filter(isMain).map(row => ({
    row,
    date: _forecastDate(row.date_jalali),
    remaining: amountOf(_supplierPurchaseTotal(row)),
  })).sort((a, b) => _jalaliKey(a.date) - _jalaliKey(b.date) || Number(a.row.id) - Number(b.row.id));
  const purchasesById = new Map(purchases.map(p => [String(p.row.id), p]));
  const unlinked = new Map();
  const linkedHandoffCoverage = new Map();
  const unlinkedHandoffCoverage = new Map();
  const projectedPayments = draftCheque ? [...supplierPayments, draftCheque] : supplierPayments;
  for (const payment of projectedPayments.filter(isMain)) {
    const sid = String(payment.supplier_id);
    const handoff = payment.cheque_handoff;
    if (activeHandoff(handoff?.status)) {
      const receipt = handoff.payment_id == null ? null : receipts.get(String(handoff.payment_id));
      if ((payment.cheque?.status != null && !pending(payment)) ||
          (receipt?.cheque?.status != null && !pending(receipt))) continue;
      const amount = amountOf(payment.cheque?.amount ?? receipt?.cheque?.amount);
      const pid = String(payment.purchase_id ?? '');
      const purchase = purchasesById.get(pid);
      if (purchase && String(purchase.row.supplier_id) === sid) addCredit(linkedHandoffCoverage, pid, amount);
      else addCredit(unlinkedHandoffCoverage, sid, amount);
      continue;
    }
    const date = _forecastDate(payment.cheque?.due);
    const bankCheque = pending(payment) && !payment.cheque_handoff &&
      !payment.cheque.handed_off && (!payment.cheque.handoff_status || payment.cheque.handoff_status === 'cancelled');
    if (bankCheque && payment !== draftCheque) {
      append(outgoing, date, amountOf(payment.cheque.amount), students.get(sid), 'تأمین‌کننده', 'چک پرداختی', 0,
        { kind: 'cheque', category: payment.category || 'پرداخت تامین‌کننده' });
    }
    const settled = !payment.cheque ? !payment.cheque_handoff
      : [1, '1'].includes(payment.cheque.status) &&
        (!payment.cheque_handoff || payment.cheque_handoff.status === 'cleared');
    const credit = bankCheque && date ? amountOf(payment.cheque.amount) : settled ? amountOf(payment.amount) : 0;
    if (payment.purchase_id == null || payment.purchase_id === '') {
      addCredit(unlinked, sid, credit);
    } else {
      const purchase = purchasesById.get(String(payment.purchase_id));
      if (purchase && String(purchase.row.supplier_id) === sid) {
        purchase.remaining = Math.max(0, purchase.remaining - credit);
      }
    }
  }
  // Undated purchases still absorb general payments before later purchases do.
  for (const purchase of purchases) {
    const { row } = purchase;
    const sid = String(row.supplier_id);
    purchase.remaining -= useCredit(unlinked, sid, purchase.remaining);
    const linked = linkedHandoffCoverage.get(String(row.id)) || 0;
    purchase.handoffCoverage = Math.min(purchase.remaining, linked);
    addCredit(unlinkedHandoffCoverage, sid, linked - purchase.handoffCoverage);
  }
  // Apply every linked allocation before using excess or unlinked coverage.
  for (const { row, remaining, handoffCoverage } of purchases) {
    const sid = String(row.supplier_id);
    const coverage = handoffCoverage + useCredit(unlinkedHandoffCoverage, sid, remaining - handoffCoverage);
    append(outgoing, _forecastDate(row.due_date_jalali || row.due_date), remaining,
      students.get(sid), 'تأمین‌کننده', 'مانده خرید', coverage,
      { kind: 'purchase', purchaseId: row.id, supplierId: row.supplier_id, category: 'پرداخت تامین‌کننده' });
  }

  const scheduled = typeof installmentDocuments === 'function' ? installmentDocuments(_db).filter(isMain) : [];
  const scheduledIds = new Set(scheduled.flatMap(doc => (doc.package_ids || [doc.id]).map(String)));
  const scheduledInvoices = new Set(scheduled.filter(doc => doc.package_ids).map(doc => String(doc.id)));
  const due = scheduled.flatMap(doc => installmentLedger(doc, _db.payments || [], refJalali, currency, true)
    .filter(row => row.remaining > 0).map(row => ({
      student_id: doc.student_id, currency, due_date_jalali: row.dueDate, amount: row.remaining,
      title: 'قسط ' + row.index, source: 'installment',
    })));
  const reminders = [...(_db.reminders || []).filter(r => !r.done && _isPaymentReminder(r) && !_reminderPausedByArchive(r))
    .filter(r => !scheduledIds.has(String(r.package_id)) && !scheduledInvoices.has(String(r.invoice_id))), ...due]
    .map(row => ({ row, date: _forecastDate(row.due_date_jalali) }))
    .filter(r => r.date)
    .sort((a, b) => _jalaliKey(a.date) - _jalaliKey(b.date));
  // قرار پرداخت، همان بدهیِ سررسیدگذشته را به روز تازه می‌برد؛ نباید دو بار دریافت حساب شود.
  const promises = new Map(reminders.filter(r => r.row.source === 'payment_promise')
    .map(r => [String(r.row.student_id), { key: _jalaliKey(r.date), left: amountOf(r.row.amount) }]));
  // سقف وصول واقعی هر مشتری: اگر مشتری سابقه فروش/دریافت دارد، جمع پیش‌بینی وصول از مانده خالص پس از اعتبارش بیشتر نشود (FIN-06).
  const customerCollectCap = new Map();
  if (typeof _studentListSummary === 'function') {
    const ledgerStudents = new Set([
      ...(_db.packages || []).map(p => String(p?.student_id ?? '')),
      ...(_db.payments || []).map(p => String(p?.student_id ?? '')),
    ]);
    for (const sid of ledgerStudents) {
      if (!sid) continue;
      const stu = students.get(sid);
      if (!stu) continue;
      const netBal = Math.max(0, Number(_studentListSummary(stu)?.balance || 0));
      customerCollectCap.set(sid, netBal);
    }
  }
  for (const { row, date } of reminders) {
    const pid = String(row.package_id ?? '');
    const pkg = packages.get(pid);
    if ((row.currency || pkg?.currency || currency) !== currency) continue;
    const sid = String(row.student_id ?? pkg?.student_id ?? receiptCustomerByPackage.get(pid) ?? '');
    let remaining = amountOf(row.amount);
    const promise = row.source === 'payment_promise' ? null : promises.get(sid);
    if (promise && _jalaliKey(date) <= promise.key && !_isPackageRenewalReminder(row)) {
      const moved = Math.min(promise.left, remaining);
      promise.left -= moved;
      remaining -= moved;
    }
    if (row.source === 'installment') {
      // دریافت و چک متصل در دفترچه کسر شده‌اند.
    } else if (row.invoice_id) {
      remaining -= useCredit(settledByInvoice, String(row.invoice_id), remaining);
      remaining -= useCredit(reservedByInvoice, String(row.invoice_id), remaining);
    } else {
      remaining -= useCredit(reservedByPackage, packageKey(pid, sid), remaining);
      remaining -= useCredit(splitReservedByCustomer, sid, remaining);
    }
    remaining -= useCredit(reservedByCustomer, sid, remaining);
    if (remaining > 0 && !(typeof _isPackageRenewalReminder === 'function' && _isPackageRenewalReminder(row)) && customerCollectCap.has(sid)) {
      const cap = customerCollectCap.get(sid);
      const capped = Math.min(remaining, cap);
      customerCollectCap.set(sid, Math.max(0, cap - capped));
      remaining = capped;
    }
    append(incoming, date, remaining, students.get(sid), 'مشتری', row.title || 'دریافت مشتری');
  }
  let staffDue = 0;
  for (const row of _db.staff_reminders || []) {
    if (row.done || !isMain(row)) continue;
    const settlement = _staffReminderSettlement(row, refJalali);
    staffDue += amountOf(settlement.remaining);
    append(outgoing, _forecastDate(row.due_date_jalali), settlement.remaining,
      staff.get(String(row.staff_id)), 'پرسنل', row.title || 'پرداخت پرسنل', 0, { kind: 'staff', category: 'حقوق و دستمزد' });
  }
  // حقوق ثبت‌شده و پرداخت‌نشده‌ای که یادآور تاریخ‌دار آن را پوشش نمی‌دهد.
  const unpaidSalary = (_db.staff_monthly || []).filter(row => !row.paid && isMain(row)).reduce((sum, row) => sum + amountOf(row.total), 0);
  append(outgoing, '', unpaidSalary - staffDue, null, 'پرسنل', 'حقوق پرداخت‌نشده', 0, { kind: 'staff', category: 'حقوق و دستمزد' });
  if (recurring) for (const due of _recurringExpenseDues(days, refJalali)) {
    append(outgoing, due.date, due.amount, null, due.category, due.label || 'هزینه تکرارشونده', 0,
      { kind: 'recurring', category: due.category, expenseId: due.expenseId, reminderDays: due.reminderDays });
  }

  const foreignLoans = [];
  for (const loan of _db.loans || []) {
    for (const due of loanSchedule(loan, days, refJalali)) {
      const amount = loanAmountIn(due.amount, loan.currency || currency, currency);
      if (!amount) {
        append(foreignLoans, due.date, due.amount, null, loan.lender || 'قسط ' + fa(due.number),
          'قسط وام — ' + loan.title, 0, { kind: 'loan', currency: loan.currency, loanId: loan.id });
        continue;
      }
      append(outgoing, due.date, amount, null, loan.lender || 'قسط ' + fa(due.number),
        'قسط وام — ' + loan.title, 0, { kind: 'loan', loanId: loan.id, installment_no: due.number });
    }
  }
  const sum = list => list.reduce((total, item) => total + item.amount, 0);
  [outgoing, cheques, incoming].forEach(list => list.sort((a, b) => a.dueIn - b.dueIn));
  const accounts = (_db.financial_accounts || []).filter(isMain);
  const cash = accounts
    .reduce((total, account) => total + _financialAccountBalance(account, { mainCurrencyOnly: true, settledOnly }), 0);
  const totals = { outgoing: sum(outgoing), cheques: sum(cheques), incoming: sum(incoming) };
  const handoffCoverage = outgoing.reduce((total, item) => total + item.handoffCoverage, 0);
  const reversedDebit = editedPayment && isMain(editedPayment) &&
    accounts.some(account => String(account.id) === String(editedPayment.account_id || ''))
    ? Number(editedPayment.amount || 0) : 0;
  let withoutUncertainReceipts = cash + reversedDebit;
  let ifAllCollected = cash + reversedDebit;
  const today = refJalali || _formatJalali(..._todayJalali());
  const lowest = { withoutUncertainReceipts: { amount: cash, date: today }, ifAllCollected: { amount: cash, date: today } };
  // The stable sort keeps outflows ahead of receipts on the same effective day.
  const timeline = [...outgoing.map(item => ({ ...item, debit: true })), ...cheques, ...incoming]
    .sort((a, b) => Math.max(0, a.dueIn) - Math.max(0, b.dueIn));
  for (const item of timeline) {
    const date = item.dueIn <= 0 ? today : item.date;
    if (item.debit) {
      withoutUncertainReceipts -= item.amount;
      ifAllCollected -= item.amount - item.handoffCoverage;
    } else {
      ifAllCollected += item.amount;
    }
    if (withoutUncertainReceipts < lowest.withoutUncertainReceipts.amount) {
      lowest.withoutUncertainReceipts = { amount: withoutUncertainReceipts, date };
    }
    if (ifAllCollected < lowest.ifAllCollected.amount) lowest.ifAllCollected = { amount: ifAllCollected, date };
  }
  return { cash, hasAccounts: accounts.length > 0, foreignLoans, outgoing, cheques, incoming, undated, totals, handoffCoverage, withoutUncertainReceipts, ifAllCollected, lowest };
}

const _CASH_FORECAST_DOCUMENT_PARTS = ['financial_accounts', 'staff', 'staff_payments', 'staff_reminders',
  'staff_adjustments', 'staff_monthly', 'staff_roles', 'staff_role_entries'];

// بخش‌هایی که پیش‌بینی را کامل‌تر می‌کنند ولی نبودنشان (حساب قدیمی، دسترسی محدود) نباید آن را متوقف کند.
const _COMMITMENT_EXTRA_PARTS = ['invoices', 'loans', 'expense_reminders', 'financial_budgets', 'account_transfers'];

// آمادگی هر تعهد: پول امروز به ترتیب سررسید خرج می‌شود و روی دریافتی‌های نامطمئن حساب نمی‌شود.
// state: ready = پولش هست، depends = فقط اگر دریافتی‌های قبل از آن روز برسد، short = با همه دریافتی‌ها هم کم است.
function _commitmentPlan(f) {
  const day = item => Math.max(0, item.dueIn);
  const receipts = [...f.cheques, ...f.incoming];
  let left = f.cash, paid = 0, dailySave = 0;
  const items = [...f.outgoing].sort((a, b) => day(a) - day(b)).map(item => {
    const before = left;
    left -= item.amount;
    paid += item.amount - (item.handoffCoverage || 0);
    // هم‌روز حساب نمی‌شود: شاید دریافتی بعد از برداشت چک برسد.
    const expected = f.cash + receipts.filter(r => day(r) < day(item)).reduce((sum, r) => sum + r.amount, 0) - paid;
    const missing = Math.max(0, -left);
    if (missing && day(item) > 0) dailySave = Math.max(dailySave, Math.ceil(missing / day(item)));
    // deficit: کمبودی که حتی با رسیدن همه دریافتی‌ها هم می‌ماند.
    return { ...item, missing, expected, deficit: Math.min(item.amount, Math.max(0, -expected)), gap: Math.min(item.amount, Math.max(0, item.amount - Math.max(0, before))),
      state: !missing ? 'ready' : expected >= 0 ? 'depends' : 'short' };
  });
  const first = f.hasAccounts ? items.find(item => item.missing > 0) || null : null;
  const sources = first ? receipts.filter(r => day(r) < Math.max(1, day(first))).sort((a, b) => b.amount - a.amount) : [];
  return { items, first, sources, dailySave, missing: f.hasAccounts ? Math.max(0, -left) : 0 };
}

// با تعهدهای پیش رو، امروز تا چه مبلغی می‌شود خرید کرد؟
// safe = بدون حساب کردن روی دریافتی‌ها؛ hopeful = اگر دریافتی‌ها سر وقت برسند (هیچ‌وقت بیشتر از موجودی امروز نیست).
const _SAFE_PURCHASE_DAYS = 30;
function _safePurchaseBudget() {
  const f = _cashForecast(_SAFE_PURCHASE_DAYS);
  const committed = f.totals.outgoing;
  const lowest = Math.min(f.cash, ..._commitmentPlan(f).items.map(item => item.expected));
  // خرید هم وقتی پرداخت شود جزو «سقف هزینه کل» ماه و سال است.
  let budgetLeft = Infinity, budgetLabel = '';
  for (const b of _currentBudgets().filter(row => Number(row.expense_limit) > 0)) {
    const pending = f.outgoing.filter(item => _budgetCoversItem(b, item)).reduce((sum, item) => sum + item.amount, 0);
    const left = Math.max(0, Number(b.expense_limit) - _budgetActual(b.year, b.month).expenses - pending);
    if (left < budgetLeft) { budgetLeft = left; budgetLabel = Number(b.month) ? DateService.recordMonthLabel(b.year, b.month) : `سال ${fa(b.year)}`; }
  }
  const round = value => { const n = Math.max(0, Math.min(value, budgetLeft)); return n >= 1e6 ? Math.floor(n / 1000) * 1000 : Math.floor(n); };
  const free = f.cash - committed;
  return { hasAccounts: f.hasAccounts, cash: f.cash, committed, missing: Math.max(0, -free), safe: round(free), hopeful: round(lowest),
    limitedBy: budgetLeft < Math.max(0, free, lowest) ? budgetLabel : '' };
}

// پول یک خرید نسیه تا سررسیدش جور می‌شود؟ هم خود خرید سنجیده می‌شود، هم تعهدی که به خاطر آن بی‌پول می‌ماند.
// خرید یک بار حساب می‌شود و برای هر تاریخ فقط روزش جابه‌جا می‌شود.
const _PURCHASE_COVER_DAYS = 90;
function _purchaseCoverage(purchase) {
  const today = _todayJalali();
  const f = _cashForecast(_PURCHASE_COVER_DAYS, { draftPurchase: { ...purchase, due_date_jalali: _formatJalali(...today), due_date: '' } });
  const mine = item => item.kind === 'purchase' && String(item.purchaseId) === String(purchase.id);
  const target = f.outgoing.find(mine);
  if (!target) return null; // با پرداخت‌ها یا اعتبار نزد تأمین‌کننده تسویه است
  const others = f.outgoing.filter(item => item !== target);
  const base = _commitmentPlan({ ...f, outgoing: others }).items;
  const rank = { ready: 0, depends: 1, short: 2 };
  const at = dueIn => {
    const item = { ...target, dueIn, date: _formatJalali(..._jalaliParse(isoToJalaliStr(new Date(Date.parse(jalaliStrToISO(_formatJalali(...today)) + 'T12:00:00Z') + dueIn * 86400000).toISOString().slice(0, 10)))) };
    const items = _commitmentPlan({ ...f, outgoing: [...others, item] }).items;
    const own = items.find(mine);
    // ترتیب بقیه تعهدها در هر دو برنامه یکی است.
    const harmed = items.filter(x => !mine(x)).filter((x, i) => rank[x.state] > rank[base[i].state] && x.dueIn <= Math.max(30, dueIn))[0] || null;
    const state = [own, harmed].some(x => x?.state === 'short') ? 'short' : own.state === 'depends' || harmed ? 'depends' : 'ready';
    return { dueIn, date: item.date, own, harmed, state };
  };
  return { hasAccounts: f.hasAccounts, amount: target.amount, at };
}

// تاریخ‌های بعد از هر دریافتی ثبت‌شده و چند فاصله معمول؛ جمعه‌ها به شنبه می‌روند. فقط تاریخی که کمبود نمی‌سازد.
function _purchaseDueSuggestions(cover, receipts, fromDay) {
  const todayDow = new Date(jalaliStrToISO(_formatJalali(..._todayJalali())) + 'T12:00:00Z').getUTCDay();
  const days = [...receipts.map(r => Math.max(0, r.dueIn) + 1), 7, 14, 30, 45, 60, 90]
    .map(day => (todayDow + day) % 7 === 5 ? day + 1 : day)
    .filter(day => day > fromDay && day <= _PURCHASE_COVER_DAYS);
  const options = [...new Set(days)].sort((a, b) => a - b).map(cover.at).filter(option => option.state !== 'short');
  return [...options.filter(o => o.state === 'ready'), ...options.filter(o => o.state === 'depends')].slice(0, 3)
    .sort((a, b) => a.dueIn - b.dueIn);
}

function _commitmentStateText(item) {
  return item.state === 'ready' ? '✓ پولش آماده است'
    : `${fmt(item.gap)} ${_curLabel()} کم است${item.state === 'depends' ? '؛ به رسیدن دریافتی‌ها وابسته است' : ''}`;
}

function _commitmentAlerts(f) {
  const plan = _commitmentPlan(f);
  const seen = item => item === plan.first || item.dueIn <= (item.kind === 'recurring' ? Math.max(3, item.reminderDays || 0) : 7);
  const alerts = plan.items.filter(item => seen(item) && (item.kind !== 'staff' || item === plan.first)).map(item => ({
    kind: ['staff','loan'].includes(item.kind) ? 'commitment' : item.kind,
    title: `${item.title} · ${item.name}`,
    detail: `${_forecastDueLabel(item.dueIn)} · ${fmt(item.amount)} ${_curLabel()}${f.hasAccounts ? ` · ${_commitmentStateText(item)}` : ''}`,
    urgent: item.dueIn <= 0 || (f.hasAccounts && item.state !== 'ready') || (item.kind === 'cheque' && item.dueIn <= 3),
    id: item.kind === 'purchase' ? item.supplierId : item.expenseId,
    amount: item.amount,
  }));
  for (const item of f.foreignLoans || []) {
    alerts.push({ kind: 'commitment', title: item.title, urgent: item.dueIn <= 0,
      detail: _forecastDueLabel(item.dueIn) + ' · ' + fmt(item.amount) + ' ' + item.currency });
  }
  if (f.undated.length) {
    const undatedSum = f.undated.reduce((sum, item) => sum + item.amount, 0);
    const shortIfPaid = f.hasAccounts && (f.withoutUncertainReceipts - undatedSum) < 0;
    alerts.push({ kind: 'commitment', title: `${fa(f.undated.length)} تعهد بدون سررسید`,
      detail: `جمع ${fmt(undatedSum)} ${_curLabel()} در پیش‌بینی نیامده${shortIfPaid ? ` · با لحاظ آن‌ها احتمال کسری ${fmt(undatedSum - f.withoutUncertainReceipts)} ${_curLabel()}` : '؛ برای دقت پیش‌بینی تاریخ بگذار'}`,
      urgent: shortIfPaid });
  }
  return alerts;
}

function _commitmentPlanHtml(f, plan) {
  if (!f.outgoing.length && !(f.undated && f.undated.length)) return '';
  const money = value => `${fmt(value)} ${escapeHtml(_curShort())}`;
  const box = (cls, body) => `<div class="commit-plan ${cls}">${body}</div>`;
  const undated = Array.isArray(f.undated) ? f.undated : [];
  const undatedSum = undated.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const afterUndated = (Number(f.withoutUncertainReceipts) || 0) - undatedSum;
  const undatedNoteHtml = undated.length ? `<div class="commit-plan-undated-note">
    <strong>⚠️ ${fa(undated.length)} تعهد بدون سررسید (${money(undatedSum)}) در محاسبه بالا نیامده است</strong>
    <p>${afterUndated < 0
      ? `در صورت پرداخت این موارد در همین بازه، احتمال کسری <b>${money(-afterUndated)}</b> وجود دارد.`
      : `در صورت پرداخت این موارد در همین بازه، مانده بدون دریافت نامطمئن حدود <b>${money(afterUndated)}</b> می‌شود.`}</p>
    ${_teamCan('staff') ? '<button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();_homeNavigate(\'staff\')">تنظیم تاریخ سررسید / بررسی پرسنل</button>' : ''}
  </div>` : '';
  if (!f.hasAccounts) return box('is-warn', `<b>موجودی حساب‌ها ثبت نشده است</b>
    <p>برای اینکه بگوییم پول کدام تعهد آماده است، اول موجودی بانک و صندوق را ثبت کن.</p>
    <button type="button" class="btn btn-primary btn-sm" onclick="openFinancialAccounts()">ثبت حساب‌ها</button>${undatedNoteHtml}`);
  const { first } = plan;
  if (!first) {
    if (undated.length) {
      return box(afterUndated < 0 ? 'is-warn' : 'is-ok', `<b>${afterUndated < 0 ? '⚠️ تعهدهای تاریخ‌دار پوشش دارند، اما تعهد بدون سررسید دارید' : '✓ پول تعهدهای تاریخ‌دار این بازه آماده است'}</b>
        <p>بدون حساب کردن روی دریافتی‌های نامطمئن.</p>${undatedNoteHtml}`);
    }
    return box('is-ok', '<b>✓ پول همه تعهدهای این بازه آماده است</b><p>بدون حساب کردن روی دریافتی‌های نامطمئن.</p>');
  }
  const late = first.dueIn <= 0;
  return box(first.state === 'depends' ? 'is-warn' : 'is-danger', `
    <b>اولین کمبود: ${escapeHtml(first.title)} · ${escapeHtml(first.name)}</b>
    <p>${_forecastDueLabel(first.dueIn)} · ${money(first.gap)} کم است${plan.missing > first.gap ? ` · تا آخر این بازه جمعاً ${money(plan.missing)}` : ''}</p>
    ${!late && plan.dailySave ? `<p>برای رسیدن به همه سررسیدها، از امروز روزی حدود <b>${money(plan.dailySave)}</b> کنار بگذار.</p>` : ''}
    ${plan.sources.length ? `<p>دریافتی‌هایی که تا آن روز باید برسد؛ این‌ها را پیگیری کن:</p>
      <ul>${plan.sources.slice(0, 5).map(r => `<li>${escapeHtml(r.name)} · ${money(r.amount)} · ${_forecastDueLabel(r.dueIn)}</li>`).join('')}</ul>`
      : '<p>تا آن روز دریافتی تاریخ‌داری ثبت نشده است.</p>'}
    ${_teamCan('reports') ? '<button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();openDashboardFinanceSection(\'reports\')">پیگیری بدهکاران</button>' : ''}${undatedNoteHtml}`);
}

function _cashForecastReady() {
  if (!_teamCan('dashboard') || window._initialServerLoadPending) return false;
  return _CASH_FORECAST_DOCUMENT_PARTS.every(_tpPartLoaded) &&
    (_sbUser ? _DASHBOARD_PARTS.every(_businessPartCompleteAndFresh) : _DASHBOARD_PARTS.every(_tpPartLoaded));
}

function _forecastDueLabel(days) {
  return days < 0 ? `${fa(Math.abs(days))} روز عقب‌افتاده` : days === 0 ? 'امروز' : `${fa(days)} روز دیگر`;
}

function _cashForecastBalancesHtml(f) {
  const scenarios = [
    ['withoutUncertainReceipts', 'بدون دریافت‌های نامطمئن'],
    ['ifAllCollected', 'اگر همه وصول شوند'],
  ];
  return `<div class="stats-row" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));margin:12px 0">
    ${scenarios.map(([key, title]) => {
      const { amount, date } = f.lowest[key];
      return `<div class="stat-card"><div class="stat-label">${title}</div>
        <div class="stat-value">${fmt(f[key])}</div><div class="stat-sub">${escapeHtml(_curLabel())}</div>
        ${amount < 0 ? `<div class="stat-sub" style="color:var(--red)">احتمال کسری ${fmt(-amount)} در تاریخ ${escapeHtml(DateService.disp(date))}</div>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}

function cashForecastDashboardHtml() {
  if (!_teamCan('dashboard')) return '';
  const ready = _cashForecastReady();
  return `<div class="detail-section" style="margin-top:14px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
    <h3 style="margin:0">پیش‌بینی جریان نقدی ۳۰ روز آینده</h3>
    <button class="btn btn-ghost btn-sm" onclick="openCashForecast()">جزئیات</button></div>
    ${ready ? _cashForecastBalancesHtml(_cashForecast()) : '<p>داده‌های پیش‌بینی هنوز کامل نیست.</p>'}
  </div>`;
}

async function openCashForecast(days = 30) {
  if (!_teamCan('dashboard')) return;
  if (![7, 30, 90].includes(days)) days = 30;
  const show = body => openModal('پیش‌بینی جریان نقدی', `<div id="cash-forecast-view">${body}</div>`,
    [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }], { fullPage: true });
  const workspace = window._activeDBKey;
  if (!_cashForecastReady()) {
    show('<p role="status">در حال بارگیری داده‌های پیش‌بینی…</p>');
    const view = document.getElementById('cash-forecast-view');
    try {
      await _ensureDocumentParts([..._CASH_FORECAST_DOCUMENT_PARTS, ..._COMMITMENT_EXTRA_PARTS]);
      await _ensureCompleteBusinessParts(_DASHBOARD_PARTS);
    } catch (e) {
      console.warn('[TeamPulse] cash forecast load failed', e);
    }
    if (!view?.isConnected || workspace !== window._activeDBKey || !_teamCan('dashboard')) return;
    if (!_cashForecastReady()) {
      view.innerHTML = `<p role="status">داده‌های پیش‌بینی هنوز کامل نیست.</p>
        <button class="btn btn-ghost" onclick="openCashForecast(${days})">تلاش مجدد</button>`;
      return;
    }
  }
  const f = _cashForecast(days);
  const plan = _commitmentPlan(f);
  const money = amount => `${fmt(amount)} ${escapeHtml(_curShort())}`;
  const sections = [
    ['outgoing', 'تعهد پرداخت', 'var(--red)'],
    ['cheques', 'چک دریافتی در جریان', 'var(--green)'],
    ['incoming', 'دریافت احتمالی', 'var(--text2)'],
  ];
  show(`<div style="display:flex;flex-wrap:wrap;gap:8px" role="group" aria-label="بازه پیش‌بینی">
    ${[7, 30, 90].map(n => `<button class="btn ${n === days ? 'btn-primary' : 'btn-ghost'} btn-sm"
      aria-pressed="${n === days}" onclick="openCashForecast(${n})">${fa(n)} روز</button>`).join('')}
    </div>
    <p><span>مانده فعلی حساب‌ها</span> <b>${money(f.cash)}</b></p>
    ${f.foreignLoans.map(item => `<p>${escapeHtml(item.title)} · ${escapeHtml(item.date)} · ${fmt(item.amount)} ${escapeHtml(item.currency)}</p>`).join('')}
    ${_commitmentPlanHtml(f, plan)}
    ${_cashForecastBalancesHtml(f)}
    ${sections.map(([key, title, color]) => {
      const list = key === 'outgoing' ? plan.items : f[key];
      return `<div class="detail-section"><h3>${title}</h3>
      <div><span>جمع</span> <b style="color:${color}">${money(f.totals[key])}</b></div>
      ${key === 'outgoing' && f.handoffCoverage > 0 ? `<div style="font-size:11px;color:var(--text2)">
        <span>پوشش با چک واگذارشده</span> <b>${money(f.handoffCoverage)}</b> · <span>اگر همه وصول شوند</span></div>` : ''}
      ${list.length ? list.map(x => `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;padding:9px 0;border-bottom:1px solid var(--border)">
        <div><b>${escapeHtml(x.name)}</b><div style="font-size:11px;color:var(--text3)">
          <span>${escapeHtml(x.title)}</span> · <span>${escapeHtml(DateService.disp(x.date))}</span> · <span>${_forecastDueLabel(x.dueIn)}</span></div>
          ${x.state && f.hasAccounts ? `<div class="commit-state is-${x.state}">${escapeHtml(_commitmentStateText(x))}</div>` : ''}</div>
        <b style="color:${color}">${money(x.amount)}</b></div>`).join('') : '<p>در این بازه موردی ثبت نشده است.</p>'}
      ${key === 'outgoing' && f.undated.length ? `<div class="commit-undated"><b>بدون سررسید (در محاسبه نیامده)</b>${f.undated.map(x =>
        `<div>${escapeHtml(x.name)} · ${escapeHtml(x.title)} · ${money(x.amount)}</div>`).join('')}</div>` : ''}
    </div>`;
    }).join('')}`);
}

async function openDashboardCustomerAccount(id) {
  currentPage='students'; _studentsTab='students'; location.hash='students';
  await renderPage();
  await openStudentDetail(id);
}

async function openDashboardStaffAccount(id) {
  currentPage='staff'; location.hash='staff';
  await renderPage();
  await openStaffDetail(id);
}

const EXPENSE_CATEGORIES = ['اجاره','حقوق و دستمزد','تبلیغات','تجهیزات','نرم‌افزار و اشتراک','حمل‌ونقل','پذیرایی','مالیات و بیمه','آموزش','سایر'];
const EXPENSE_PAYMENT_METHODS = ['کارت','انتقال بانکی','نقدی','چک','کیف پول','سایر'];
window._pendingExpenseReceipts = window._pendingExpenseReceipts || [];

function _expenseAmountValue(value) {
  return Math.max(0, Number(enDigits(String(value||'').replace(/[,٬،\s]/g,''))) || 0);
}

// ── ثبت سریع چند هزینه از روی یک متن ─────────────────────────────
// هر خط = حداقل یک هزینه؛ اگر در یک خط دو عدد (مبلغ) بیاید، دو هزینه جدا می‌سازد.
// مثال: "500 هزار تومان گوشت" / "300 هزارتومان اسنپ" / "گوشت 500 هزار، اسنپ 300 هزار"
function _quickExpenseAmountFromMatch(numRaw, unitWord, tomanWord) {
  const base = Number(String(numRaw||'').replace(/[^0-9]/g, '')) || 0;
  if (!base) return 0;
  const u = String(unitWord||'');
  let mult = 1;
  if (/میلیارد/.test(u)) mult = 1e9;
  else if (/میلیون|ملیون/.test(u)) mult = 1e6;
  else if (/هزار/.test(u)) mult = 1e3;
  else if (tomanWord && base < 1000) mult = 1; // مثل «۵۰۰ تومان»
  else if (!tomanWord && base < 1000) return 0; // عدد کوچک بدون واحد = مبلغ نیست
  return base * mult;
}
function _cleanQuickExpenseDesc(s) {
  return String(s||'')
    .replace(/^[،,؛;:.+\-*/|\\()\[\]{}"'\s]+/g,'')
    .replace(/^[وHo]\s+/,'')
    .replace(/[،,؛;:.+\-*/|\\()\[\]{}"'\s]+$/g,'')
    .replace(/\s{2,}/g,' ')
    .trim();
}
function _guessExpenseCategory(desc) {
  const t = String(desc||'');
  if (/اجاره/.test(t)) return 'اجاره';
  if (/حقوق|دستمزد|کارگر|کارمند/.test(t)) return 'حقوق و دستمزد';
  if (/تبلیغ|اینستا|بنر|تراکت|سئو/.test(t)) return 'تبلیغات';
  if (/ابزار|تجهیز|موبایل|لپ‌تاپ|گوشی|سخت‌افزار/.test(t)) return 'تجهیزات';
  if (/اشتراک|اینترنت|نرم‌افزار|هاست|دامنه|فیلترشکن|شارژ/.test(t)) return 'نرم‌افزار و اشتراک';
  if (/اسنپ|تپسی|تاکسی|حمل|بنزین|مترو|اتوبوس|پارکینگ|پیک|پست|کرایه راه/.test(t)) return 'حمل‌ونقل';
  if (/گوشت|مرغ|نان|میوه|غذا|رستوران|کافه|پذیرایی|چای|قهوه|خوراک|سبزی|برنج|روغن/.test(t)) return 'پذیرایی';
  if (/مالیات|بیمه|عوارض/.test(t)) return 'مالیات و بیمه';
  if (/آموزش|کتاب|کلاس|دوره|دانشگاه/.test(t)) return 'آموزش';
  return null;
}
function _parseQuickExpenses(text) {
  const out = [];
  const lines = String(text||'').split(/\n+/);
  const amtRe = /(\d[\d,\.٬،\s]*\d|\d)\s*(میلیارد|میلیون|ملیون|هزار)?\s*(تومانی|تومان|تومن|ت)?/g;
  for (const rawLine of lines) {
    const line = String(rawLine||'').trim();
    if (!line) continue;
    // ابتدا خط را با جداکننده‌های رایج هم بشکن تا «نقطه/ویرگول/؛» هم جدا شود، ولی مبلغ‌ها حفظ شوند
    const norm = enDigits(line);
    const matches = [...norm.matchAll(amtRe)]
      .map(m => ({ raw: m[0], num: m[1], unit: m[2]||'', toman: m[3]||'', idx: m.index||0, len: m[0].length }))
      .filter(m => _quickExpenseAmountFromMatch(m.num, m.unit, m.toman) > 0);
    if (!matches.length) continue;
    // تکه‌های متنی بین مبلغ‌ها: pre | mid0 | mid1 ... | post
    const pre = _cleanQuickExpenseDesc(line.slice(0, matches[0].idx));
    const mids = matches.map((m, i) => i + 1 < matches.length
      ? _cleanQuickExpenseDesc(line.slice(m.idx + m.len, matches[i+1].idx))
      : '');
    const post = _cleanQuickExpenseDesc(line.slice(matches[matches.length-1].idx + matches[matches.length-1].len));
    const descs = matches.map((m, i) => {
      let d = '';
      if (matches.length === 1) d = _cleanQuickExpenseDesc(pre + ' ' + post);
      else if (pre) d = i === 0 ? pre : (i < matches.length - 1 ? (mids[i-1] || post) : _cleanQuickExpenseDesc(mids[i-1] + ' ' + post));
      else d = i < matches.length - 1 ? mids[i] : (post || mids[i-1] || '');
      if (!d) {
        let tmp = line;
        matches.forEach(x => { tmp = tmp.replace(x.raw, ' '); });
        d = _cleanQuickExpenseDesc(tmp) || 'هزینه';
      }
      return d;
    });
    matches.forEach((m, i) => {
      out.push({ amount: _quickExpenseAmountFromMatch(m.num, m.unit, m.toman), description: descs[i], category: _guessExpenseCategory(descs[i]) });
    });
  }
  return out;
}
function _updateQuickExpensePreview() {
  const el = document.getElementById('expense-quick-preview');
  const ta = document.getElementById('expense-quick');
  if (!el || !ta) return;
  const items = _parseQuickExpenses(ta.value);
  if (!items.length) {
    el.innerHTML = ta.value.trim()
      ? '<div style="font-size:11px;color:var(--amber)">مبلغی تشخیص داده نشد — مثلاً بنویس: ۵۰۰ هزار تومان گوشت</div>'
      : '<div style="font-size:11px;color:var(--text3)">هر خط یک هزینه. اگر در یک خط دو مبلغ بنویسی، دو هزینه جدا ثبت می‌شود.</div>';
    return;
  }
  const total = items.reduce((s,x)=>s+Number(x.amount||0),0);
  el.innerHTML = `<div style="font-size:11px;color:var(--text2);margin-bottom:6px">${fa(items.length)} هزینه تشخیص داده شد · جمع: <b style="color:var(--red)">${fmt(total)} تومان</b></div>` +
    items.map(x=>`<div style="display:flex;justify-content:space-between;gap:8px;padding:7px 10px;border:1px solid var(--border2);border-radius:9px;background:var(--bg2);margin-bottom:5px"><span style="font-size:12px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(x.description)}${x.category?` <small style="color:var(--text3)">· ${escapeHtml(x.category)}</small>`:''}</span><b style="font-size:12px;color:var(--red);white-space:nowrap">${fmt(x.amount)}</b></div>`).join('');
}

const FINANCIAL_ACCOUNT_TYPES = { cash:'نقد', bank:'حساب بانکی', pos:'کارت‌خوان', wallet:'کیف پول', other:'سایر' };
function financialAccountOptionsHtml(selectedId=null, emptyLabel='بدون اتصال به حساب') {
  const accounts=_db.financial_accounts||[];
  return `<option value="">${emptyLabel}</option>${accounts.map(a=>`<option value="${a.id}" ${String(a.id)===String(selectedId||'')?'selected':''}>${escapeHtml(a.name)} · ${FINANCIAL_ACCOUNT_TYPES[a.type]||'سایر'}</option>`).join('')}`;
}
function _financialAccountBalance(account, { mainCurrencyOnly = false, settledOnly = false } = {}) {
  const id=String(account.id);
  const received=(_db.payments||[]).filter(p=>String(p.account_id||'')===id&&(p.currency||_mainCurrency())===_mainCurrency()&&!(p.cheque&&Number(p.cheque.status)!==1)).reduce((sum,p)=>sum+Number(p.amount||0),0);
  const spent=(_db.expenses||[]).filter(e=>(!settledOnly || (!e.cheque_handoff && (!e.cheque || Number(e.cheque.status) === 1)))&&String(e.account_id||'')===id&&(!mainCurrencyOnly||(e.currency||_mainCurrency())===_mainCurrency())).reduce((sum,e)=>sum+Number(e.amount||0),0);
  const transfers=_db.account_transfers||[];
  const transferIn=transfers.filter(t=>String(t.to_account_id||'')===id).reduce((sum,t)=>sum+Number(t.amount||0),0);
  const transferOut=transfers.filter(t=>String(t.from_account_id||'')===id).reduce((sum,t)=>sum+Number(t.amount||0),0);
  const reconcileAdj=(account.reconcile_adjustments||[]).reduce((sum,r)=>sum+Number(r?.amount||0),0);
  return Number(account.opening_balance||0)+received-spent+transferIn-transferOut+reconcileAdj-(_db.loans?.length ? loanDebit(account) : 0);
}
function _syncStaffPaymentExpense(payment) {
  if (!payment) return null;
  _db.expenses = _db.expenses || [];
  const staff = (_db.staff||[]).find(s=>String(s.id)===String(payment.staff_id));
  const partner = payment.purpose === 'partner';
  const title = `${partner ? 'تسویه با همکار' : 'حقوق و دستمزد'} — ${[staff?.name,staff?.lname].filter(Boolean).join(' ')||'پرسنل'}`;
  // One expense per staff payment. payment.expense_id is not always kept, so
  // also match on staff_payment_id (otherwise every edit added a new expense).
  const linked = _db.expenses.filter(e => (payment.expense_id != null && String(e.id) === String(payment.expense_id))
    || (e.source === 'staff_payment' && String(e.staff_payment_id) === String(payment.id)));
  linked.sort((a, b) => Number(a.id) - Number(b.id));
  let expense = linked[0] || null;
  linked.slice(1).forEach(extra => {
    if (typeof _recordDeletedItems === 'function') _recordDeletedItems('expenses', extra.id);
    _db.expenses = _db.expenses.filter(e => e !== extra);
    if (typeof _enqueueDurableBusinessDelta === 'function') _enqueueDurableBusinessDelta('expenses', extra, 'delete');
  });
  const data = {amount:Number(payment.amount||0),date_jalali:payment.date_jalali||'',category:'حقوق و دستمزد',payment_method:'پرداخت پرسنل',account_id:payment.account_id||null,description:partner?[title,payment.note,payment.tracking&&`پیگیری ${payment.tracking}`].filter(Boolean).join(' · '):payment.note||title,source:'staff_payment',staff_payment_id:payment.id,updated_at:new Date().toISOString()};
  if (expense) Object.assign(expense,data);
  else { expense={id:_nextId('expenses'),...data,created_at:new Date().toISOString()};_db.expenses.push(expense); }
  payment.expense_id=expense.id;
  if (typeof _enqueueDurableBusinessDelta === 'function') _enqueueDurableBusinessDelta('expenses', expense, 'upsert');
  return expense;
}
function _removeStaffPaymentExpense(payment) {
  if (!payment) return;
  const linked = (_db.expenses||[]).filter(e => (payment.expense_id != null && String(e.id) === String(payment.expense_id))
    || (e.source === 'staff_payment' && String(e.staff_payment_id) === String(payment.id)));
  if (!linked.length) return;
  linked.forEach(e => {
    if (typeof _recordDeletedItems === 'function') _recordDeletedItems('expenses', e.id);
    if (typeof _enqueueDurableBusinessDelta === 'function') _enqueueDurableBusinessDelta('expenses', e, 'delete');
  });
  _db.expenses=(_db.expenses||[]).filter(e=>!linked.includes(e));
}
function openFinancialAccounts() {
  if (typeof _bankRecReturning === 'function' && _bankRecReturning()) return _bankRecOpen();
  const accounts=(_db.financial_accounts||[]).slice();
  const stillLoading = !accounts.length && (window._initialServerLoadPending || (typeof _tpPartLoaded === 'function' && !_tpPartLoaded('financial_accounts')));
  const cards=accounts.map(a=>{
    const bal=_financialAccountBalance(a);
    const lastRec=a.last_reconciled_at
      ? `<span class="fa-rec-badge is-ok">✓ تطبیق: ${escapeHtml(DateService.disp(a.last_reconciled_at)||a.last_reconciled_at)}</span>`
      : `<span class="fa-rec-badge">تطبیق نشده</span>`;
    return `<div class="fa-account-card"><div class="fa-account-head"><div class="fa-account-name">${escapeHtml(a.name)} · ${FINANCIAL_ACCOUNT_TYPES[a.type]||'سایر'}</div>${lastRec}</div><div class="fa-account-bal" style="color:${bal>=0?'var(--green)':'var(--red)'}">${fmt(bal)}</div><div class="fa-account-sub">موجودی فعلی (${_curLabel()})</div><div class="fa-account-actions"><button type="button" class="btn btn-primary btn-sm" onclick="openAccountReconcile(${a.id})">⚖️ مغایرت‌گیری</button><button type="button" class="btn btn-ghost btn-sm" onclick="openFinancialAccountForm(${a.id})">ویرایش</button><button type="button" class="btn btn-danger btn-sm" onclick="deleteFinancialAccount(${a.id})">حذف</button></div></div>`;
  }).join('');
  const list=accounts.length
    ? `<div class="fa-accounts-grid">${cards}</div>`
    : stillLoading
      ? '<div id="fa-accounts-loading" role="status" style="text-align:center;padding:28px;color:var(--text3)">⏳ در حال بارگذاری حساب‌های مالی…</div>'
      : '<div style="text-align:center;padding:28px;color:var(--text3)">حسابی ثبت نشده است. با ثبت نقد، بانک یا کارت‌خوان شروع کنید.</div>';
  const header=`<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:14px"><div class="tp-desc" style="font-size:11px;color:var(--text3)">مانده از موجودی اولیه، تراکنش‌ها و انتقال‌ها محاسبه می‌شود</div><div style="display:flex;gap:6px;flex-wrap:wrap">${accounts.length>=2?'<button type="button" class="btn btn-ghost btn-sm" onclick="openAccountTransfer()">🔄 انتقال بین حساب‌ها</button>':''}<button type="button" class="btn btn-primary btn-sm" onclick="openFinancialAccountForm()">+ حساب جدید</button></div></div>`;
  openModal('🏦 حساب‌های مالی',header+list,[{label:'بستن',cls:'btn-ghost',action:'closeModal()'}]);
  if (stillLoading && typeof _ensureDocumentParts === 'function') {
    const ws = window._activeDBKey;
    _ensureDocumentParts(['financial_accounts']).then(() => {
      if (ws === window._activeDBKey && document.getElementById('fa-accounts-loading')) openFinancialAccounts();
    }).catch(() => {});
  }
}

function _updateAccountTransferPreview() {
  const box = document.getElementById('tr-preview');
  if (!box) return;
  const fromId = document.getElementById('tr-from')?.value || '';
  const toId = document.getElementById('tr-to')?.value || '';
  const amt = _expenseAmountValue(document.getElementById('tr-amount')?.value || '');
  if (!fromId || !toId || !(amt > 0)) { box.innerHTML = ''; return; }
  if (fromId === toId) {
    box.innerHTML = `<div class="fa-rec-preview is-deficit">⚠️ حساب مبدأ و مقصد نمی‌توانند یکی باشند.</div>`;
    return;
  }
  const accounts = _db.financial_accounts || [];
  const fromAcc = accounts.find(a => String(a.id) === String(fromId));
  const toAcc = accounts.find(a => String(a.id) === String(toId));
  if (!fromAcc || !toAcc) { box.innerHTML = ''; return; }
  const fromAfter = _financialAccountBalance(fromAcc) - amt;
  const toAfter = _financialAccountBalance(toAcc) + amt;
  if (fromAfter < -0.005) {
    box.innerHTML = `<div class="fa-rec-preview is-deficit">
      ⛔ موجودی «${escapeHtml(fromAcc.name)}» برای این انتقال کافی نیست (موجودی فعلی: ${fmt(_financialAccountBalance(fromAcc))} ${_curLabel()}، کسری: ${fmt(Math.abs(fromAfter))} ${_curLabel()})
    </div>`;
    return;
  }
  box.innerHTML = `<div class="fa-rec-preview is-surplus">
    🔄 انتقال <b>${fmt(amt)} ${_curLabel()}</b> (بدون اثر روی سود و زیان)
    <small>${escapeHtml(fromAcc.name)}: ${fmt(fromAfter)} ${_curShort()} · ${escapeHtml(toAcc.name)}: ${fmt(toAfter)} ${_curShort()}</small>
  </div>`;
}

function openAccountTransfer(presetFromId = null) {
  const accounts = (_db.financial_accounts || []).slice();
  if (accounts.length < 2) {
    showToast('برای انتقال وجه حداقل باید ۲ حساب مالی تعریف شده باشد', 'error');
    return;
  }
  const fromId = presetFromId != null ? String(presetFromId) : String(accounts[0].id);
  const toAcc = accounts.find(a => String(a.id) !== fromId) || accounts[1];
  const toId = String(toAcc.id);
  const opts = (selected) => accounts.map(a =>
    `<option value="${a.id}" ${String(a.id) === selected ? 'selected' : ''}>${escapeHtml(a.name)} (موجودی: ${fmt(_financialAccountBalance(a))})</option>`
  ).join('');
  const today = _formatJalali(..._todayJalali());
  const accMap = new Map(accounts.map(a => [String(a.id), a.name]));
  const recent = (_db.account_transfers || []).slice().sort((a, b) => _jalaliKey(b.date_jalali) - _jalaliKey(a.date_jalali) || Number(b.id) - Number(a.id)).slice(0, 6);
  const recentHtml = recent.length ? `
    <details class="fa-rec-history">
      <summary>انتقال‌های اخیر (${fa(recent.length)})</summary>
      <div class="fa-rec-history-list">${recent.map(t => `<div class="fa-rec-log-row">
        <span>${escapeHtml(DateService.disp(t.date_jalali) || t.date_jalali)} · ${escapeHtml(accMap.get(String(t.from_account_id)) || '—')} ← ${escapeHtml(accMap.get(String(t.to_account_id)) || '—')}${t.note ? ` (${escapeHtml(t.note)})` : ''}</span>
        <span style="display:inline-flex;align-items:center;gap:6px"><b>${fmt(t.amount)}</b><button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;font-size:10px" onclick="deleteAccountTransfer(${Number(t.id)})">حذف</button></span>
      </div>`).join('')}</div>
    </details>` : '';

  openModal('🔄 انتقال وجه بین حساب‌ها', `
    <div class="form-grid">
      <div class="form-group">
        <label class="form-label">از حساب (مبدأ) *</label>
        <select class="form-select" id="tr-from" onchange="_updateAccountTransferPreview()">${opts(fromId)}</select>
      </div>
      <div class="form-group">
        <label class="form-label">به حساب (مقصد) *</label>
        <select class="form-select" id="tr-to" onchange="_updateAccountTransferPreview()">${opts(toId)}</select>
      </div>
      <div class="form-group">
        <label class="form-label">مبلغ انتقال (${_curLabel()}) *</label>
        <input class="form-input amount-input" id="tr-amount" inputmode="numeric" placeholder="مثلاً ۱۰,۰۰۰,۰۰۰" oninput="_updateAccountTransferPreview()">
      </div>
      <div class="form-group">
        <label class="form-label">تاریخ *</label>
        <input class="form-input jdate" id="tr-date" value="${escapeHtml(today)}">
      </div>
      <div class="form-group full" id="tr-preview"></div>
      <div class="form-group full">
        <label class="form-label">شرح (اختیاری)</label>
        <input class="form-input" id="tr-note" placeholder="مثلاً: تسویه کارت‌خوان به حساب بانکی یا برداشت نقد برای صندوق">
      </div>
    </div>
    ${recentHtml}
  `, [
    { label: 'ثبت انتقال', cls: 'btn-primary', action: 'saveAccountTransfer()' },
    { label: 'بازگشت', cls: 'btn-ghost', action: 'openFinancialAccounts()' },
  ]);
  initDatePickers();
  setTimeout(() => document.getElementById('tr-amount')?.focus(), 50);
}

function saveAccountTransfer() {
  const fromId = document.getElementById('tr-from')?.value || '';
  const toId = document.getElementById('tr-to')?.value || '';
  const amount = _expenseAmountValue(document.getElementById('tr-amount')?.value || '');
  const date = (document.getElementById('tr-date')?.value || '').trim();
  const note = (document.getElementById('tr-note')?.value || '').trim();
  if (!fromId || !toId) { showToast('حساب مبدأ و مقصد را انتخاب کنید', 'error'); return; }
  if (fromId === toId) { showToast('حساب مبدأ و مقصد نمی‌توانند یکی باشند', 'error'); return; }
  if (!(amount > 0)) { showToast('مبلغ انتقال باید بیشتر از صفر باشد', 'error'); return; }
  if (!_jalaliKey(date)) { showToast('تاریخ معتبر نیست', 'error'); return; }
  const fromAcc = (_db.financial_accounts || []).find(a => String(a.id) === String(fromId));
  if (fromAcc && typeof _financialAccountBalance === 'function') {
    const avail = Number(_financialAccountBalance(fromAcc) || 0);
    if (amount > avail + 0.005) {
      showToast(`موجودی حساب مبدأ «${fromAcc.name}» کافی نیست (موجودی فعلی: ${fmt(avail)} ${_curLabel()})`, 'error');
      return;
    }
  }
  if (window._financeLockStops?.('account_transfers', null, { date_jalali: date })) return;
  _db.account_transfers = _db.account_transfers || [];
  const now = new Date().toISOString();
  _db.account_transfers.push({
    id: _nextId('account_transfers'),
    from_account_id: Number(fromId) || fromId,
    to_account_id: Number(toId) || toId,
    amount,
    date_jalali: date,
    note,
    created_at: now,
    updated_at: now,
  });
  _save();
  showToast('انتقال بین حساب‌ها ثبت شد ✓', 'success');
  if (currentPage === 'transactions') { closeModal(); renderFinancialTransactions(); }
  else {
    openFinancialAccounts();
    if (currentPage === 'dashboard') renderDashboard();
  }
}

async function deleteAccountTransfer(id) {
  if (window._financeLockStops?.('account_transfers', (_db.account_transfers || []).find(t => String(t.id) === String(id)), null)) return;
  if (!await tpConfirm('این انتقال حذف شود؟ موجودی هر دو حساب به حالت قبل برمی‌گردد.')) return;
  if (typeof _recordDeletedItems === 'function') _recordDeletedItems('account_transfers', id);
  _db.account_transfers = (_db.account_transfers || []).filter(t => String(t.id) !== String(id));
  _save();
  showToast('انتقال حذف شد', 'error');
  if (currentPage === 'transactions') renderFinancialTransactions();
  else openAccountTransfer();
}

function _computeAccountReconcilePlan(bookBalance, actualBalance, mode = 'expense') {
  const book = Math.round(Number(bookBalance || 0));
  const actual = Math.round(Number(actualBalance || 0));
  const diff = actual - book;
  if (diff === 0) return { book, actual, diff: 0, action: 'verify' };
  if (diff < 0 && mode === 'expense') {
    return { book, actual, diff, action: 'expense', expenseAmount: Math.abs(diff) };
  }
  return { book, actual, diff, action: 'opening', openingDelta: diff };
}

function _reconcilePreviewHtml(plan) {
  if (!plan) return '';
  if (plan.diff === 0) {
    return `<div class="fa-rec-preview is-ok">✓ بدون اختلاف — موجودی برنامه دقیقاً با موجودی واقعی منطبق است.</div>`;
  }
  if (plan.diff < 0) {
    return `<div class="fa-rec-preview is-deficit">⚠️ کسری نسبت به برنامه: <b>${fmt(Math.abs(plan.diff))} ${_curLabel()}</b><small>${plan.action === 'expense' ? 'به‌عنوان یک هزینه ثبت‌نشده در این حساب ثبت می‌شود تا موجودی دقیقاً برابر عدد واقعی شود.' : 'مستقیم از موجودی اولیه حساب کسر می‌شود (بدون تغییر در جمع هزینه‌ها).'}</small></div>`;
  }
  return `<div class="fa-rec-preview is-surplus">ℹ️ مازاد نسبت به برنامه: <b>+${fmt(plan.diff)} ${_curLabel()}</b><small>به‌عنوان تعدیل مستقیم روی موجودی حساب اعمال می‌شود (بدون ایجاد دریافت مشتری جعلی).</small></div>`;
}

function _updateAccountReconcilePreview(id) {
  const acc = (_db.financial_accounts || []).find(a => String(a.id) === String(id));
  if (!acc) return;
  const raw = document.getElementById('rec-actual')?.value || '';
  const hasVal = String(raw).trim() !== '';
  const box = document.getElementById('rec-preview');
  const modeWrap = document.getElementById('rec-deficit-wrap');
  const catWrap = document.getElementById('rec-cat-wrap');
  if (!hasVal) {
    if (box) box.innerHTML = '';
    if (modeWrap) modeWrap.hidden = true;
    if (catWrap) catWrap.hidden = true;
    return;
  }
  const actual = _expenseAmountValue(raw);
  const book = _financialAccountBalance(acc);
  const mode = document.getElementById('rec-deficit-mode')?.value || 'expense';
  const plan = _computeAccountReconcilePlan(book, actual, mode);
  if (modeWrap) modeWrap.hidden = !(plan.diff < 0);
  if (catWrap) catWrap.hidden = !(plan.diff < 0 && mode === 'expense');
  if (box) box.innerHTML = _reconcilePreviewHtml(plan);
}

function openAccountReconcile(id) {
  const acc = (_db.financial_accounts || []).find(a => String(a.id) === String(id));
  if (!acc) return;
  const book = _financialAccountBalance(acc);
  const logs = Array.isArray(acc.reconcile_log) ? acc.reconcile_log : [];
  const logHtml = logs.length ? `
    <details class="fa-rec-history">
      <summary>سوابق مغایرت‌گیری (${fa(logs.length)})</summary>
      <div class="fa-rec-history-list">${logs.slice(0, 8).map(l => {
        const d = Number(l.diff || 0);
        const diffTxt = d === 0 ? 'منطبق ✓' : (d > 0 ? `+${fmt(d)}` : `−${fmt(Math.abs(d))}`);
        const modeTxt = l.action === 'expense' ? 'ثبت هزینه' : l.action === 'opening' ? 'تعدیل موجودی' : 'تأیید';
        return `<div class="fa-rec-log-row"><span>${escapeHtml(DateService.disp(l.date) || l.date || '—')} · ${modeTxt}${l.note ? ` — ${escapeHtml(l.note)}` : ''}</span><b>${diffTxt}</b></div>`;
      }).join('')}</div>
    </details>` : '';
  const catOptions = ['تعدیل مغایرت حساب', ...EXPENSE_CATEGORIES.filter(c => c !== 'تعدیل مغایرت حساب')]
    .map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  openModal(`⚖️ مغایرت‌گیری — ${escapeHtml(acc.name)}`, `
    <div class="fa-rec-book-box">
      <span>موجودی فعلی در برنامه</span>
      <strong>${fmt(book)} ${_curLabel()}</strong>
    </div>
    ${typeof _canImportFinance === 'function' && _canImportFinance() ? `<button type="button" class="btn btn-ghost bank-rec-entry" onclick="openBankReconcile(${Number(acc.id)})"><b>📄 ورود فایل صورتحساب بانک / کارت‌خوان (اکسل/CSV)</b><small>اختلاف‌ها را ردیف‌به‌ردیف پیدا کن</small></button>` : ''}
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">موجودی واقعی حساب طبق بانک یا صندوق (${_curLabel()}) *</label>
        <input class="form-input amount-input" id="rec-actual" inputmode="numeric" value="${fmt(book)}" oninput="_updateAccountReconcilePreview(${acc.id})" placeholder="عدد دقیق موجودی واقعی">
      </div>
      <div class="form-group full" id="rec-deficit-wrap" hidden>
        <label class="form-label">روش ثبت کسری</label>
        <select class="form-select" id="rec-deficit-mode" onchange="_updateAccountReconcilePreview(${acc.id})">
          <option value="expense">ثبت به‌عنوان هزینه ثبت‌نشده (پیشنهادی برای کارمزد یا خرج روزمره)</option>
          <option value="opening">اصلاح موجودی اولیه حساب (بدون اثر روی جمع هزینه‌ها)</option>
        </select>
      </div>
      <div class="form-group full" id="rec-cat-wrap" hidden>
        <label class="form-label">دسته‌بندی هزینه تعدیل</label>
        <select class="form-select" id="rec-category">${catOptions}</select>
      </div>
      <div class="form-group full" id="rec-preview">${_reconcilePreviewHtml({ book, actual: book, diff: 0, action: 'verify' })}</div>
      <div class="form-group full">
        <label class="form-label">توضیح (اختیاری)</label>
        <input class="form-input" id="rec-note" placeholder="مثلاً: کارمزد بانکی، خرید نقدی ثبت‌نشده یا تطبیق پایان ماه">
      </div>
    </div>
    ${logHtml}
  `, [
    { label: 'ثبت مغایرت‌گیری', cls: 'btn-primary', action: `saveAccountReconcile(${acc.id})` },
    { label: 'بازگشت', cls: 'btn-ghost', action: 'openFinancialAccounts()' },
  ]);
  setTimeout(() => document.getElementById('rec-actual')?.select(), 50);
}

function saveAccountReconcile(id) {
  const acc = (_db.financial_accounts || []).find(a => String(a.id) === String(id));
  if (!acc) return;
  const raw = document.getElementById('rec-actual')?.value || '';
  if (!String(raw).trim()) { showToast('موجودی واقعی حساب را وارد کنید', 'error'); return; }
  const actual = _expenseAmountValue(raw);
  const book = _financialAccountBalance(acc);
  const mode = document.getElementById('rec-deficit-mode')?.value || 'expense';
  const note = (document.getElementById('rec-note')?.value || '').trim();
  const category = document.getElementById('rec-category')?.value || 'تعدیل مغایرت حساب';
  const plan = _computeAccountReconcilePlan(book, actual, mode);
  const today = _formatJalali(..._todayJalali());
  const nowIso = new Date().toISOString();

  if (plan.action === 'expense') {
    _db.expenses = _db.expenses || [];
    const exp = {
      id: _nextId('expenses'),
      amount: plan.expenseAmount,
      date_jalali: today,
      category,
      payment_method: FINANCIAL_ACCOUNT_TYPES[acc.type] || 'سایر',
      account_id: acc.id,
      description: note ? `مغایرت‌گیری ${acc.name}: ${note}` : `تعدیل مغایرت‌گیری حساب ${acc.name}`,
      source: 'reconcile',
      repeat_months: 0,
      reminder_days: 0,
      receipts: [],
      created_at: nowIso,
      updated_at: nowIso,
    };
    _db.expenses.push(exp);
    if (typeof _enqueueDurableBusinessDelta === 'function') _enqueueDurableBusinessDelta('expenses', exp, 'upsert');
  } else if (plan.action === 'opening') {
    if (plan.openingDelta > 0) {
      acc.reconcile_adjustments = Array.isArray(acc.reconcile_adjustments) ? acc.reconcile_adjustments : [];
      acc.reconcile_adjustments.push({
        id: 'rec-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        date_jalali: today,
        amount: plan.openingDelta,
        note: note || `تعدیل مازاد مغایرت‌گیری ${acc.name}`,
        created_at: nowIso,
      });
    } else {
      acc.opening_balance = Number(acc.opening_balance || 0) + plan.openingDelta;
    }
  }

  acc.last_reconciled_at = today;
  acc.last_reconciled_balance = actual;
  acc.reconcile_log = Array.isArray(acc.reconcile_log) ? acc.reconcile_log : [];
  acc.reconcile_log.unshift({
    date: today,
    at: nowIso,
    book_before: plan.book,
    actual: plan.actual,
    diff: plan.diff,
    action: plan.action,
    note,
  });
  if (acc.reconcile_log.length > 20) acc.reconcile_log = acc.reconcile_log.slice(0, 20);
  _save();
  showToast(plan.diff === 0 ? 'موجودی حساب تطبیق و تأیید شد ✓' : 'مغایرت‌گیری با موفقیت ثبت شد ✓', 'success');
  openFinancialAccounts();
  if (currentPage === 'dashboard') renderDashboard();
  else if (currentPage === 'expenses') renderExpenses();
}

// ── مغایرت‌گیری با فایل بانک / کارت‌خوان (۱۴۰۵/۱۰/۰۹) ─────────────────────────
// فایل فقط در مرورگر خوانده می‌شود؛ نه ذخیره می‌شود، نه به سرور یا هوش مصنوعی می‌رود.
// ── موتور تطبیق ──
const _bankRecOther = /تاریخ|شناسه|شماره|کد|مانده|موجودی|کارمزد|مالیات|کننده|نام|شرح|حساب|نوع|تعداد/;
const _bankRecIn = /واریز|بستانکار|^بس$|credit|deposit/;
const _bankRecOut = /برداشت|بدهکار|^بد$|debit|withdraw/;
// هر ستون چند الگو دارد؛ الگوی جلوتر مطمئن‌تر است.
const BANK_REC_COLUMNS = {
  date: [/^تاریخ$/, /^تاریخ(تراکنش|عملیات|گردش|انجام|و?ساعت|و?زمان)/, /^تاریخ(?!تسویه|واریز|سررسید|چاپ|صدور|گزارش|تولد)/, /^تاریخ/, /^(transaction|posting)?date/, /^زمان/],
  deposit: [name => _bankRecIn.test(name) && !_bankRecOut.test(name) && !_bankRecOther.test(name)],
  withdraw: [name => _bankRecOut.test(name) && !_bankRecIn.test(name) && !_bankRecOther.test(name)],
  amount: [/^مبلغ(تراکنش|خرید|کل|سند|عملیات|گردش)?$/, name => /^(مبلغ|amount)/.test(name) && !_bankRecOther.test(name) && !_bankRecIn.test(name) && !_bankRecOut.test(name)],
  kind: [name => _bankRecIn.test(name) && _bankRecOut.test(name) && !/مانده|شرح/.test(name), /^بدبس$/, /^(نوع|ماهیت)(تراکنش|عملیات|سند|گردش)?$/, /^تشخیص$/, /^(transaction)?type$/],
  desc: [/^شرح/, /^توضیح/, /^بابت/, /شرح|description|توضیح/],
  ref: [/پیگیری|رهگیری/, /مرجع|ارجاع|^rrn|reference/, /trace/, /^(شماره)?سند$/, /شناسه(تراکنش|واریز|پرداخت)/],
  status: [/^(وضعیت|نتیجه)(تراکنش|عملیات)?$/, /^status$/],
};

function _bankRecHeader(value) {
  return _financeImportText(value).replace(/[^a-z0-9\u0600-\u06ff]|[،؛؟٪٫٬]/g, '').replace(/(به)?(ریال|تومان|rials?|irr)$/, '');
}

function _bankRecColumns(headers) {
  const names = Array.from(headers || [], _bankRecHeader);
  const used = new Set();
  const columns = {};
  for (const [field, tests] of Object.entries(BANK_REC_COLUMNS)) {
    columns[field] = -1;
    for (const rule of tests) {
      const at = names.findIndex((name, i) => name && !used.has(i) && (typeof rule === 'function' ? rule(name) : rule.test(name)));
      if (at < 0) continue;
      columns[field] = at;
      used.add(at);
      break;
    }
  }
  // گزارش کارت‌خوان گاهی «مبلغ تراکنش» و «مبلغ واریز» دارد؛ آنچه در تیم‌پالس ثبت شده مبلغ خود تراکنش است.
  if (columns.amount >= 0 && columns.deposit >= 0 && columns.withdraw < 0) columns.deposit = -1;
  return columns;
}

function _bankRecUsable(columns) {
  return columns.date >= 0 && (columns.deposit >= 0 || columns.withdraw >= 0 || columns.amount >= 0);
}

// بالای صورتحساب چند سطر مشخصات حساب است؛ ردیف عنوان آن است که بیشترین ستون شناخته‌شده را دارد.
function _bankRecHeaderRow(matrix) {
  let best = -1, score = 0;
  (matrix || []).slice(0, 40).forEach((row, i) => {
    const columns = _bankRecColumns(row);
    const found = _bankRecUsable(columns) ? Object.values(columns).filter(at => at >= 0).length : 0;
    if (found > score) { best = i; score = found; }
  });
  return best;
}

// عدد با علامت، به واحد خود فایل. خالی ۰ است و متن نامفهوم null.
function _bankRecAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  let text = _financeImportDigits(value).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[−–—]/g, '-')
    .replace(/ریال|تومان/g, '').trim();
  if (!text || /^-+$/.test(text)) return 0;
  const negative = /^-|-$|^\(.*\)$/.test(text);
  text = text.replace(/^[-+(]\s*|\s*[-+)]$/g, '');
  if (!/^(?:\d+|\d{1,3}(?:[,٬،' \u00a0]\d{3})+)(?:[٫.]\d+)?$/.test(text)) return null;
  const amount = Number(text.replace(/[,٬،'\s]/g, '').replace('٫', '.'));
  return Number.isSafeInteger(Math.round(amount)) ? (negative ? -amount : amount) : null;
}

function _bankRecDate(value) {
  // تاریخ اکسل شماره روز است؛ از خود عدد خوانده می‌شود تا ساعت محلی یک روز جابه‌جایش نکند.
  if (typeof value === 'number' && value > 30000 && value < 80000) {
    const day = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 864e5);
    return _financeImportDate([day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate()].join('/'));
  }
  const text = _financeImportDigits(value).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  let m = text.match(/(?:^|\D)(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/);
  if (m) return _financeImportDate(m.slice(1, 4).join('/'));
  m = text.match(/(?:^|\D)(\d{1,2})[/.-](\d{1,2})[/.-](1[34]\d{2})(?!\d)/);
  if (m) return _financeImportDate([m[3], m[2], m[1]].join('/'));
  m = text.match(/(?:^|\D)((?:1[34]|20)\d{2})(\d{2})(\d{2})(?!\d{1,5}(?:\D|$))/);
  if (m) return _financeImportDate(m.slice(1, 4).join('/'));
  m = text.match(/^\s*(0\d)\/(\d{1,2})\/(\d{1,2})(?!\d)/);
  return m ? _financeImportDate(['14' + m[1], m[2], m[3]].join('/')) : '';
}

function _bankRecDay(date) {
  const clean = _financeImportDate(date);
  if (!clean) return null;
  const [y, m, d] = jalaliToGregorian(...clean.split('/').map(Number));
  return Date.UTC(y, m - 1, d) / 864e5;
}

// شماره‌های پیگیری داخل یک متن؛ تاریخ، ساعت و خود مبلغ شماره پیگیری نیستند.
function _bankRecRefs(text, amount = 0, min = 5) {
  const clean = _financeImportDigits(text).replace(/\d{4}[/.-]\d{1,2}[/.-]\d{1,2}|\d{1,2}:\d{2}(?::\d{2})?/g, ' ')
    .replace(/\d{1,3}(?:[,٬]\d{3})+/g, ' ');
  return [...new Set((clean.match(/\d+/g) || []).map(n => n.replace(/^0+/, ''))
    .filter(n => n.length >= min && ![1, 10].some(k => Number(n) === Math.abs(amount) * k)))];
}

// مبلغ به واحد حساب. ریال و تومان گرد می‌شوند؛ ارزهای دیگر تا دو رقم اعشار می‌مانند.
function _bankRecMoney(value, unit, main) {
  if (main === 'تومان') return Math.round(unit === 'rial' ? value / 10 : value);
  if (main === 'ریال') return Math.round(unit === 'toman' ? value * 10 : value);
  return Math.round(value * 100) / 100;
}

function _bankRecRows(matrix, columns, unit, main, firstLine = 1) {
  const split = columns.deposit >= 0 || columns.withdraw >= 0;
  return (matrix || []).map((cells, index) => {
    const cell = field => (columns[field] >= 0 ? cells?.[columns[field]] ?? '' : '');
    let raw;
    if (split) {
      const plus = _bankRecAmount(cell('deposit')), minus = _bankRecAmount(cell('withdraw'));
      raw = plus === null || minus === null ? null : plus - Math.abs(minus);
    } else {
      raw = _bankRecAmount(cell('amount'));
      const kind = _bankRecHeader(cell('kind'));
      if (/استرداد|برگشت.{0,4}خرید/.test(kind) || (_bankRecOut.test(kind) && !_bankRecIn.test(kind))) raw = raw && -Math.abs(raw);
      else if (_bankRecIn.test(kind) && !_bankRecOut.test(kind)) raw = raw && Math.abs(raw);
    }
    const date = _bankRecDate(cell('date'));
    const desc = String(cell('desc')).replace(/\s+/g, ' ').trim();
    const ref = String(cell('ref')).trim();
    const failed = /ناموفق|خطا|ردشده|لغو|ابطال|باطل|برگشت|اصلاحیه|fail|revers|cancel|declin/.test(_bankRecHeader(cell('status')));
    const blank = !Array.from(cells || []).some(value => String(value ?? '').trim());
    const amount = raw ? _bankRecMoney(raw, unit, main) : 0;
    return {
      index, line: firstLine + index, date, day: _bankRecDay(date), amount, desc, ref,
      refs: [...new Set([ref, ...(columns.refs || []).map(at => cells?.[at] ?? '')].flatMap(text => _bankRecRefs(text, amount, 4))
        .concat(_bankRecRefs(desc, raw || 0)))],
      // skip: سطر خالی یا بی‌مبلغ (مثل «مانده از قبل») · bad: ردیف تراکنش که تاریخ یا مبلغش خوانده نشد
      state: blank || raw === 0 || (raw === null && !date) ? 'skip' : failed ? 'failed' : raw === null || !date || !amount ? 'bad' : 'ok',
    };
  });
}

// بیشترین تعداد جفت و بین آن‌ها کمترین فاصله روز. هر دو فهرست هم‌مبلغ و مرتب بر روزند، پس جفت‌ها از هم رد نمی‌شوند.
// انتخاب «نزدیک‌ترین» به‌تنهایی، برای مبلغ ثابتی که هر روز با یک روز تأخیر می‌نشیند، یکی را بی‌جفت می‌گذاشت.
function _bankRecPairs(bank, book, days, allowed) {
  const fits = (a, b) => Math.abs(a.day - b.day) <= days && allowed(a, b);
  const pairs = [];
  let i = 0, j = 0;
  if (bank.length * book.length > 4e6) {
    while (i < bank.length && j < book.length) {
      if (fits(bank[i], book[j])) pairs.push([bank[i++], book[j++]]);
      else if (bank[i].day <= book[j].day) i++;
      else j++;
    }
    return pairs;
  }
  const n = bank.length, m = book.length, w = m + 1;
  const best = new Float64Array((n + 1) * w);
  const gain = (a, b) => {
    const lag = a.day - b.day;
    const refsDiffer = a.refs.length && b.refs.length && !a.refs.some(ref => b.refs.includes(ref));
    return 1e6 - Math.abs(lag) * 4 - (lag < 0 ? 1 : 0) - (refsDiffer ? 2 : 0);
  };
  for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) {
    let top = Math.max(best[(i + 1) * w + j], best[i * w + j + 1]);
    if (fits(bank[i], book[j])) top = Math.max(top, gain(bank[i], book[j]) + best[(i + 1) * w + j + 1]);
    best[i * w + j] = top;
  }
  for (i = 0, j = 0; i < n && j < m;) {
    const now = best[i * w + j];
    if (fits(bank[i], book[j]) && now === gain(bank[i], book[j]) + best[(i + 1) * w + j + 1]) pairs.push([bank[i++], book[j++]]);
    else if (now === best[(i + 1) * w + j]) i++;
    else j++;
  }
  return pairs;
}

// واریز یکجای کارت‌خوان: همه دریافت‌های یک روز، یا چند روز پشت هم (تعطیلی)، که جمعشان دقیقاً همین واریز است.
// ترکیب دلخواه امتحان نمی‌شود، چون بین ده‌ها مبلغ تقریباً همیشه یک جمع اتفاقی پیدا می‌شود.
function _bankRecBulk(row, records, days, ok = () => true) {
  if (!(row.amount > 0)) return null;
  const near = records.filter(r => r.amount > 0 && r.day <= row.day && row.day - r.day <= days);
  for (const pool of [near.filter(r => r.card), near]) {
    for (let span = 0; span <= days; span++) for (let last = row.day; last - span >= row.day - days; last--) {
      const members = pool.filter(r => r.day <= last && r.day >= last - span);
      if (members.length < 2 || Math.round(members.reduce((sum, r) => sum + r.amount, 0) * 100) !== Math.round(row.amount * 100)) continue;
      const bulk = { id: 'bulk-' + members.map(r => r.id).join(','), members, date: members[0].date, day: members.at(-1).day };
      if (ok(bulk)) return bulk;
    }
  }
  return null;
}

// bank: خروجی _bankRecRows · book: ردیف‌های همان حساب {id, day, amount با علامت، refs}
// others: ثبت‌های حساب‌های دیگر یا بی‌حساب؛ فقط برای هشدار «جای دیگری ثبت شده».
function _bankRecMatch(bank, book, { days = 2, rejected = new Set(), others = [] } = {}) {
  const rows = bank.filter(row => row.state === 'ok');
  const known = book.filter(row => row.day != null && row.amount);
  const byDay = (a, b) => a.day - b.day;
  const group = list => {
    const map = new Map();
    for (const row of list.slice().sort(byDay)) {
      if (!map.has(row.amount)) map.set(row.amount, []);
      map.get(row.amount).push(row);
    }
    return map;
  };
  const owners = list => {
    const map = new Map();
    for (const row of list) for (const ref of row.refs) map.set(ref, map.has(ref) ? null : row);
    return map;
  };
  const bankGroups = group(rows), bookGroups = group(known);
  const allowed = (a, b) => !rejected.has(a.index + '|' + b.id);
  const matched = [], doneBank = new Set(), doneBook = new Set();
  const pair = (a, b, by) => { matched.push({ bank: a, book: b, lag: a.day - b.day, by }); doneBank.add(a); doneBook.add(b); };
  for (const [amount, left] of bankGroups) {
    const right = bookGroups.get(amount) || [];
    if (!right.length) continue;
    // اول شماره پیگیریِ مشترک، فقط اگر در هر دو طرف یکتا باشد.
    const mine = owners(right);
    for (const [ref, a] of owners(left)) {
      const b = mine.get(ref);
      if (a && b && !doneBank.has(a) && !doneBook.has(b) && Math.abs(a.day - b.day) <= 10 && allowed(a, b)) pair(a, b, 'ref');
    }
    for (const [a, b] of _bankRecPairs(left.filter(r => !doneBank.has(r)), right.filter(r => !doneBook.has(r)), days, allowed)) pair(a, b, 'date');
  }
  const incomes = known.filter(r => r.kind === 'income').sort(byDay);
  for (const a of rows.filter(r => !doneBank.has(r)).sort(byDay)) {
    const bulk = _bankRecBulk(a, incomes.filter(r => !doneBook.has(r)), days, b => allowed(a, b));
    if (bulk) { pair(a, bulk, 'bulk'); bulk.members.forEach(r => doneBook.add(r)); }
  }
  const from = rows.reduce((min, r) => Math.min(min, r.day), Infinity), to = rows.reduce((max, r) => Math.max(max, r.day), -Infinity);
  const near = (groups, row) => (groups.get(row.amount) || []).filter(other => Math.abs(other.day - row.day) <= days).length;
  const closest = (list, row) => list.sort((a, b) => Math.abs(a.day - row.day) - Math.abs(b.day - row.day))[0] || null;
  const openBank = rows.filter(r => !doneBank.has(r)).sort(byDay);
  const openBook = known.filter(r => !doneBook.has(r) && r.day >= from && r.day <= to).sort(byDay);
  const otherGroups = group(others.filter(row => row.day != null && row.amount)), taken = new Set();
  const terminals = new Set(others.map(row => row.terminal).filter(Boolean));
  for (const row of openBank) {
    const twins = { bank: near(bankGroups, row), book: near(bookGroups, row) };
    row.twins = twins.bank > 1 && twins.book ? twins : null;
    row.elsewhere = closest((otherGroups.get(row.amount) || []).filter(other => !taken.has(other) && Math.abs(other.day - row.day) <= days), row);
    if (row.elsewhere) taken.add(row.elsewhere);
    // همین واریز، جمع دریافت‌های ثبت‌شده روی یک حساب کارت‌خوان است: انتقالِ ثبت‌نشده، نه دریافت تازه.
    row.bulk = null;
    if (!row.elsewhere) for (const id of terminals) {
      row.bulk = _bankRecBulk(row, others.filter(r => r.terminal === id && r.day != null && !taken.has(r)).sort(byDay), days);
      if (row.bulk) { row.bulk.members.forEach(r => taken.add(r)); break; }
    }
  }
  for (const row of openBook) {
    const twins = { bank: near(bankGroups, row), book: near(bookGroups, row) };
    row.twins = twins.book > 1 && twins.bank ? twins : null;
    row.far = closest(openBank.filter(other => other.amount === row.amount), row);
    row.flipped = !row.far && openBank.some(other => other.amount === -row.amount && Math.abs(other.day - row.day) <= days);
    row.late = row.amount > 0 && row.day > to - days;
  }
  const sum = list => Math.round(list.reduce((total, row) => total + row.amount, 0) * 100) / 100;
  matched.sort((a, b) => byDay(a.bank, b.bank));
  const bankOpenSum = sum(openBank), bookOpenSum = sum(openBook);
  return { matched, openBank, openBook, from, to, matchedSum: sum(matched.map(item => item.bank)), bankOpenSum, bookOpenSum,
    diff: Math.round((bankOpenSum - bookOpenSum) * 100) / 100 };
}
// ── پایان موتور تطبیق ──

let _bankRec = null; // فقط در حافظه همین صفحه

// همه ثبت‌هایی که موجودی حساب‌ها را عوض می‌کنند، به شکل ردیف دفتر.
function _bankRecBook(accountId) {
  const main = _mainCurrency();
  const expenses = new Map((_db.expenses || []).map(e => [String(e.id), e]));
  const payments = new Map((_db.payments || []).map(p => [String(p.id), p]));
  const rows = _financialTransactionRows();
  // همکاری که خود پرداخت حقوق را نمی‌بیند، هزینه همزادش را دارد؛ وگرنه برداشت حقوق «ثبت‌نشده» می‌شد.
  const salaries = new Set((_db.staff_payments || []).map(p => String(p.id)));
  for (const e of _db.expenses || []) {
    if (e.source === 'staff_payment' && !salaries.has(String(e.staff_payment_id))) rows.push({ id: `salary-x${e.id}`, rawId: Number(e.id) || 0, kind: 'salary',
      kindLabel: 'حقوق و پرسنل', date: e.date_jalali || '', amount: Number(e.amount || 0), currency: main, accountId: e.account_id || '', party: '', description: e.description || '' });
  }
  const terminals = new Set((_db.financial_accounts || []).filter(a => a.type === 'pos').map(a => String(a.id)));
  const own = [], others = [];
  let foreign = 0;
  for (const row of rows) {
    const mine = _ftRowMatchesAccount(row, String(accountId));
    if (!mine && row.kind === 'transfer') continue;
    const signed = _bankRecMoney(_ftSignedAmountForAccount(row, String(accountId)), '', main);
    if (!signed) { if (mine && row.kind === 'income' && row.currency !== main) foreign++; continue; }
    const source = row.kind === 'expense' ? expenses.get(String(row.rawId)) : null;
    const text = row.kind === 'income' ? payments.get(String(row.rawId))?.note : [source?.tracking, row.description].filter(Boolean).join(' · ');
    (mine ? own : others).push({ id: row.id, rawId: row.rawId, kind: row.kind, kindLabel: row.kindLabel, date: _financeImportDate(row.date),
      day: _bankRecDay(row.date), amount: signed, party: row.party || '', desc: row.description || '', account: row.account || '',
      card: row.kind === 'income' && /کارت.?خوان|پوز|\bpos\b/i.test(payments.get(String(row.rawId))?.method || ''),
      terminal: !mine && row.kind === 'income' && terminals.has(String(row.accountId)) ? String(row.accountId) : null,
      refs: _bankRecRefs(text, signed), pending: !!(source?.cheque && Number(source.cheque.status) !== 1),
      supplier: source?.source === 'supplier_payment' ? source.supplier_id : null });
  }
  return { own, others, foreign };
}

function openBankReconcile(id) {
  const acc = (_db.financial_accounts || []).find(a => String(a.id) === String(id));
  if (!acc) return;
  if (!_canImportFinance()) { showToast('برای این بخش، دسترسی دریافت‌ها و مدیریت مالی لازم است', 'error'); return; }
  const scope = _financeImportScope();
  if (_bankRec?.scope !== scope || String(_bankRec.accountId) !== String(id)) {
    _bankRec = { scope, accountId: acc.id, fileName: '', sheets: [], sheet: 0, header: 0, columns: null, unit: 'rial', unitBy: 'guess',
      days: 2, tab: 'bank', shown: 100, rejected: new Set(), result: null, ready: false, error: '', returning: false };
  }
  _bankRecOpen();
  void _bankRecLoadBook();
}

function _bankRecOpen() {
  const state = _bankRec;
  const acc = state && (_db.financial_accounts || []).find(a => String(a.id) === String(state.accountId));
  if (!acc || state.scope !== _financeImportScope()) { _bankRec = null; return; }
  state.returning = false;
  openModal(`📄 تطبیق با فایل بانک — ${escapeHtml(acc.name)}`, '<div id="bank-rec" class="bank-rec"></div>', [
    { label: '🖨 چاپ اقلام باز', cls: 'btn-ghost', action: '_bankRecPrint()' },
    { label: '⬇ اکسل اقلام باز', cls: 'btn-ghost', action: '_bankRecExport()' },
    { label: 'بازگشت', cls: 'btn-ghost', action: `openAccountReconcile(${Number(acc.id)})` },
  ], { overlayClass: 'finance-import-overlay' });
  const root = document.getElementById('bank-rec');
  root.addEventListener('click', _bankRecClick);
  root.addEventListener('change', _bankRecChange);
  _bankRecCompute();
  _bankRecPaint();
}

// فرمی که از این فهرست باز شده بسته شد؟ با محاسبه تازه به همین فهرست برمی‌گردیم.
function _bankRecLeave() {
  _bankRec.returning = true;
  _bankRec.page = currentPage;
}
function _bankRecReturning() {
  if (!_bankRec?.returning) return false;
  _bankRec.returning = _bankRec.page === currentPage && !document.getElementById('bank-rec');
  return _bankRec.returning;
}
function _bankRecReturn() {
  setTimeout(() => {
    if (_bankRec?.returning && _bankRec.page === currentPage && !document.getElementById('modal-overlay')) _bankRecOpen();
  }, 200);
}

// بدون فهرست کامل تراکنش‌ها، ردیف ثبت‌شده هم «ثبت‌نشده» دیده می‌شد؛ پس تا کامل نشود نتیجه‌ای نشان داده نمی‌شود.
async function _bankRecLoadBook() {
  const state = _bankRec;
  const business = ['payments', 'expenses', 'students'];
  state.error = '';
  try {
    const [, parts] = await Promise.all([_ensureCompleteBusinessParts(business),
      _ensureDocumentParts(['financial_accounts', 'account_transfers', 'loans', 'staff', 'staff_payments'])]);
    state.ready = !_sbSession?.token || (parts !== false && business.every(_paginatedCollectionFullyLoaded));
  } catch (e) { state.ready = false; }
  if (!state.ready) state.error = 'همه تراکنش‌های تیم‌پالس هنوز بار نشده؛ برای مقایسه درست، اینترنت را بررسی کن و دوباره بزن.';
  if (_bankRec !== state || !document.getElementById('bank-rec')) return;
  _bankRecCompute();
  _bankRecPaint();
}

async function _bankRecReadFile(file) {
  if (file.size > TP_MAX_ATTACHMENT_BYTES) throw new Error('حداکثر حجم فایل ۱۰ مگابایت است.');
  const xlsx = await loadXlsxLibrary();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const real = (bytes[0] === 0x50 && bytes[1] === 0x4B) || (bytes[0] === 0xD0 && bytes[1] === 0xCF);
  // خروجی «اکسل» بعضی بانک‌ها در اصل متن یا جدول وب است و گاهی رمزگذاری قدیمی ویندوز دارد.
  const book = real ? xlsx.read(bytes, { type: 'array', cellDates: false }) : xlsx.read(_archiveDecodeText(bytes), { type: 'string', raw: true });
  return book.SheetNames.filter(name => book.Sheets[name]?.['!ref']).map(name => {
    const range = xlsx.utils.decode_range(book.Sheets[name]['!ref']);
    // از ردیف ۱ خوانده می‌شود تا شماره ردیف‌ها با خود اکسل یکی باشد.
    range.s.r = 0;
    range.e.c = Math.min(range.e.c, range.s.c + 80);
    return { name, matrix: xlsx.utils.sheet_to_json(book.Sheets[name], { header: 1, defval: '', raw: true, range, blankrows: range.e.r < 1e5 }) };
  });
}

async function _bankRecPickFile(input) {
  const state = _bankRec, file = input.files?.[0];
  if (!file) return;
  const request = state.request = (state.request || 0) + 1;
  try {
    const sheets = await _bankRecReadFile(file);
    if (_bankRec !== state || request !== state.request) return;
    if (!sheets.some(sheet => sheet.matrix.length)) throw new Error('فایل ردیفی ندارد.');
    const heads = sheets.map(sheet => _bankRecHeaderRow(sheet.matrix));
    Object.assign(state, { sheets, fileName: file.name, sheet: Math.max(0, heads.findIndex(at => at >= 0)), unitBy: 'guess', setup: false, tab: 'bank' });
    _bankRecUseSheet();
  } catch (error) {
    if (_bankRec !== state) return;
    showToast('فایل خوانده نشد. ' + (error?.message || ''), 'error');
  }
  _bankRecPaint();
}

function _bankRecUseSheet(header = null) {
  const state = _bankRec, matrix = state.sheets[state.sheet]?.matrix || [];
  state.header = Math.max(0, header ?? _bankRecHeaderRow(matrix));
  state.columns = _bankRecColumns(matrix[state.header]);
  state.shown = 100;
  state.rejected = new Set();
  if (state.unitBy !== 'user') {
    const hint = _importMoneyHint(matrix.slice(0, state.header + 1));
    Object.assign(state, hint ? { unit: hint, unitBy: 'file' } : { unitBy: 'guess' });
  }
  _bankRecCompute();
}

function _bankRecCompute() {
  const state = _bankRec;
  state.result = null;
  const matrix = state.sheets[state.sheet]?.matrix;
  if (!matrix || !state.ready || !_bankRecUsable(state.columns)) return;
  const main = _mainCurrency();
  const refs = Array.from(matrix[state.header] || [], _bankRecHeader).flatMap((name, at) => (/پیگیری|رهگیری|مرجع|ارجاع|^rrn|trace/.test(name) ? [at] : []));
  const body = matrix.slice(state.header + 1).map(row => (_importIsTotalRow(row) ? [] : row));
  const { own, others, foreign } = _bankRecBook(state.accountId);
  const run = unit => {
    const rows = _bankRecRows(body, { ...state.columns, refs }, unit, main, state.header + 2);
    return { rows, ..._bankRecMatch(rows, own, { days: state.days, rejected: state.rejected, others }) };
  };
  let result;
  if (state.unitBy === 'guess' && ['تومان', 'ریال'].includes(main)) {
    // واحد در فایل نوشته نشده: واحدی که ردیف‌های بیشتری را جور کند؛ در تساوی، ریال.
    const rial = run('rial'), toman = run('toman');
    state.unit = toman.matched.length > rial.matched.length ? 'toman' : 'rial';
    result = state.unit === 'toman' ? toman : rial;
  } else result = run(state.unit);
  const count = kind => result.rows.filter(row => row.state === kind);
  state.result = { ...result, foreign, ok: count('ok').length, bad: count('bad'), failed: count('failed').length };
}

const _bankRecSign = amount => (amount < 0 ? '−' : '+') + fmt(Math.abs(amount));
const _bankRecShowDate = date => DateService.disp(date) || date || '—';
const _bankRecBulkDates = bulk => [...new Set([bulk.members[0], bulk.members.at(-1)].map(r => _bankRecShowDate(r.date)))].join(' تا ');

function _bankRecNote(row, side) {
  if (side === 'bank') {
    if (row.elsewhere) {
      const where = row.elsewhere.account && row.elsewhere.account !== '—' ? `در حساب «${row.elsewhere.account}»` : 'بدون حساب مالی';
      return `⚠️ همین مبلغ (${row.elsewhere.party || row.elsewhere.kindLabel}، ${_bankRecShowDate(row.elsewhere.date)}) ${where} ثبت شده. اگر همان است، دوباره ثبت نکن؛ حسابش را اصلاح کن.`;
    }
    if (row.bulk) return `این مبلغ جمع ${fa(row.bulk.members.length)} دریافت حساب «${row.bulk.members[0].account}» در ${_bankRecBulkDates(row.bulk)} است؛ تسویه کارت‌خوان را «ثبت انتقال» بزن، نه دریافت.`;
    return row.twins ? `این مبلغ در این روزها ${fa(row.twins.bank)} بار در بانک آمده و ${fa(row.twins.book)} بار در تیم‌پالس ثبت شده.` : '';
  }
  if (row.pending) return '🧾 چک هنوز پاس نشده؛ طبیعی است که در بانک نباشد.';
  if (row.twins) return `این مبلغ در این روزها ${fa(row.twins.book)} بار در تیم‌پالس ثبت شده و ${fa(row.twins.bank)} بار در بانک آمده؛ شاید تکراری ثبت شده.`;
  if (row.far) return `همین مبلغ در بانک با تاریخ ${_bankRecShowDate(row.far.date)} هست؛ شاید تاریخ اشتباه ثبت شده.`;
  if (row.flipped) return 'همین مبلغ در بانک برعکس آمده: واریز به جای برداشت، یا برداشت به جای واریز.';
  if (row.late) return 'نزدیک پایان فایل است؛ شاید در روزهای بعد به حساب بنشیند.';
  return '';
}

function _bankRecRowHtml(tab, item) {
  const row = tab === 'matched' ? item.bank : item;
  const button = (label, action, key, primary) => `<button type="button" class="btn ${primary ? 'btn-primary' : 'btn-ghost'} btn-sm" data-rec="${action}" data-key="${escapeHtml(String(key))}">${label}</button>`;
  const who = book => (book.members ? `جمع ${fa(book.members.length)} دریافت` : [book.kindLabel, book.party].filter(Boolean).join(' · '));
  const title = tab === 'book' ? who(row) : row.desc || (row.amount > 0 ? 'واریز' : 'برداشت');
  const meta = tab === 'book' ? [_bankRecShowDate(row.date), row.desc]
    : [_bankRecShowDate(row.date), row.ref && `پیگیری ${row.ref}`, `ردیف ${fa(row.line)} فایل`];
  let note, actions = '', members = '';
  if (tab === 'matched') {
    const { book, lag, by } = item;
    if (book.members) members = `<details class="bank-rec-members"><summary>ریز دریافت‌ها</summary>${book.members.map(r => `<div><span>${escapeHtml(r.party)} · <bdi>${escapeHtml(_bankRecShowDate(r.date))}</bdi></span><bdi>${fmt(r.amount)}</bdi></div>`).join('')}</details>`;
    note = `↔ ${who(book)} · ${book.members ? _bankRecBulkDates(book) : _bankRecShowDate(book.date)}${lag ? ` · ${fa(Math.abs(lag))} روز ${lag > 0 ? 'دیرتر' : 'زودتر'} در بانک` : ''}${by === 'ref' ? ' · با شماره پیگیری' : ''}`;
    actions = button('جدا کن', 'split', row.index + '|' + book.id);
  } else {
    note = _bankRecNote(row, tab);
    if (tab === 'book') {
      if (['income', 'expense'].includes(row.kind)) actions = button('باز کردن', 'open', row.id);
    } else {
      const fresh = !row.elsewhere && !row.bulk;
      if (row.elsewhere && ['income', 'expense'].includes(row.elsewhere.kind)) actions += button('اصلاح همان ثبت', 'open', row.elsewhere.id, true);
      if (row.amount > 0) actions += button('💰 ثبت دریافت', 'receipt', row.index, fresh);
      else actions += button(/کارمزد|آبونمان/.test(_financeImportText(row.desc)) ? '🧾 ثبت کارمزد' : '🧾 ثبت هزینه', 'expense', row.index, fresh);
      if ((_db.financial_accounts || []).length > 1) actions += button('🔄 ثبت انتقال', 'transfer', row.index, !!row.bulk);
    }
  }
  return `<li class="bank-rec-row"><div class="bank-rec-main"><b>${escapeHtml(title)}</b><small>${meta.filter(Boolean).map(text => `<bdi>${escapeHtml(text)}</bdi>`).join(' · ')}</small>
    ${note ? `<small class="bank-rec-note">${escapeHtml(note)}</small>` : ''}${members}</div>
    <strong class="${row.amount < 0 ? 'is-out' : 'is-in'}"><bdi dir="ltr">${_bankRecSign(row.amount)}</bdi></strong>${actions ? `<div class="bank-rec-actions">${actions}</div>` : ''}</li>`;
}

function _bankRecSetupHtml(state) {
  const matrix = state.sheets[state.sheet]?.matrix || [];
  const head = matrix[state.header] || [];
  const near = matrix.slice(state.header + 1, state.header + 15);
  const width = near.reduce((max, row) => Math.max(max, row.length), head.length);
  const text = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const options = picked => '<option value="-1">انتخاب نشده</option>' + Array.from({ length: width }, (_, at) => {
    const sample = near.map(row => text(row[at])).find(Boolean) || '';
    return `<option value="${at}" ${at === picked ? 'selected' : ''}>${escapeHtml((text(head[at]) || 'ستون ' + fa(at + 1)) + (sample ? ` (${sample.slice(0, 22)})` : ''))}</option>`;
  }).join('');
  const labels = { date: 'تاریخ', deposit: 'مبلغ واریز / بستانکار', withdraw: 'مبلغ برداشت / بدهکار', amount: 'مبلغ (اگر یک ستون است)',
    kind: 'نوع: واریز یا برداشت', desc: 'شرح', ref: 'شماره پیگیری / مرجع', status: 'وضعیت تراکنش' };
  const usable = _bankRecUsable(state.columns);
  return `<details class="bank-rec-setup" ${usable && !state.setup ? '' : 'open'}><summary>ستون‌های فایل</summary>
    ${usable ? '' : '<p class="fa-rec-preview is-deficit">ستون تاریخ یا مبلغ پیدا نشد؛ شماره ردیف عنوان‌ها را درست کن یا ستون‌ها را خودت انتخاب کن.</p>'}
    <div class="finance-import-fields">
      ${state.sheets.length > 1 ? `<label>برگه <select class="form-select" data-set="sheet">${state.sheets.map((s, i) => `<option value="${i}" ${i === state.sheet ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select></label>` : ''}
      <label>شماره ردیف عنوان ستون‌ها <input class="form-input" data-set="header" inputmode="numeric" value="${fa(state.header + 1)}"></label>
      ${Object.entries(labels).map(([field, label]) => `<label>${label} <select class="form-select" data-column="${field}">${options(state.columns[field])}</select></label>`).join('')}
    </div></details>`;
}

function _bankRecPaint() {
  const root = document.getElementById('bank-rec'), state = _bankRec;
  if (!root || !state) return;
  const r = state.result;
  const picker = `<label class="btn ${state.fileName ? 'btn-ghost' : 'btn-primary'} btn-sm">📄 ${state.fileName ? 'فایل دیگر' : 'انتخاب فایل اکسل یا CSV'}<input type="file" data-set="file" accept=".xlsx,.xls,.csv,.txt,.htm,.html" style="display:none"></label>`;
  if (!state.fileName) {
    root.innerHTML = `<p class="finance-import-hint">از اینترنت‌بانک، صورتحساب همین حساب را با خروجی اکسل یا CSV بگیر؛ برای کارت‌خوان، گزارش تراکنش‌ها را از شرکت پرداخت. بعد همان فایل را اینجا انتخاب کن.</p>
      <div class="finance-import-actions">${picker}</div><p class="finance-import-hint">🔒 فایل فقط در همین دستگاه خوانده می‌شود؛ ذخیره نمی‌شود و به سرور یا هوش مصنوعی نمی‌رود.</p>`;
    return;
  }
  const unitNote = state.unitBy === 'file' ? 'از روی نوشته فایل' : state.unitBy === 'user' ? '' : 'در فایل نوشته نشده؛ اگر مبلغ‌ها ده برابر کم یا زیاد است، عوضش کن.';
  const top = `<div class="bank-rec-file"><span><b><bdi>${escapeHtml(state.fileName)}</bdi></b>${r?.ok ? `<small>${fa(r.ok)} ردیف</small>` : ''}</span>${picker}</div>
    <div class="finance-import-fields">
      ${['تومان', 'ریال'].includes(_mainCurrency()) ? `<label>مبلغ‌های فایل <select class="form-select" data-set="unit"><option value="rial" ${state.unit === 'rial' ? 'selected' : ''}>به ریال</option><option value="toman" ${state.unit === 'toman' ? 'selected' : ''}>به تومان</option></select>${unitNote ? `<small>${unitNote}</small>` : ''}</label>` : ''}
      <label>فاصله مجاز تاریخ <select class="form-select" data-set="days">${[0, 1, 2, 3].map(n => `<option value="${n}" ${n === state.days ? 'selected' : ''}>${n ? `تا ${fa(n)} روز` : 'همان روز'}</option>`).join('')}</select><small>برای تأخیر تسویه کارت‌خوان</small></label>
    </div>${_bankRecSetupHtml(state)}`;
  if (state.error) {
    root.innerHTML = `${top}<p class="fa-rec-preview is-deficit">${state.error}</p><button type="button" class="btn btn-primary" data-rec="reload">تلاش دوباره</button>`;
    return;
  }
  if (!state.ready) { root.innerHTML = `${top}<p class="finance-import-hint" role="status">در حال آماده کردن تراکنش‌های تیم‌پالس…</p>`; return; }
  if (!r) { root.innerHTML = top; return; }
  if (!r.ok) {
    root.innerHTML = `${top}<p class="fa-rec-preview is-deficit">در این فایل ردیفی با تاریخ و مبلغ خوانا پیدا نشد؛ ستون‌ها را بررسی کن.</p>`;
    return;
  }
  const box = !r.openBank.length && !r.openBook.length ? '<div class="fa-rec-preview is-ok">✓ همه ردیف‌ها با تیم‌پالس می‌خواند.</div>'
    : `<div class="fa-rec-preview ${r.diff ? 'is-deficit' : 'is-surplus'}">جمع اختلاف باقیمانده: <b>${fmt(Math.abs(r.diff))} ${_curLabel()}</b>
      <small>${r.diff > 0 ? 'گردش بانک از تیم‌پالس بیشتر است.' : r.diff < 0 ? 'گردش تیم‌پالس از بانک بیشتر است.' : 'جمع‌ها برابر است، ولی این قلم‌ها هنوز جفت نشده‌اند.'}</small></div>`;
  const warnings = [
    r.bad.length ? `⚠️ ${fa(r.bad.length)} ردیف فایل تاریخ یا مبلغ خوانا نداشت و در نتیجه نیست: ردیف ${r.bad.slice(0, 8).map(row => fa(row.line)).join('، ')}${r.bad.length > 8 ? ' و …' : ''}` : '',
    r.failed ? `${fa(r.failed)} تراکنش ناموفق یا برگشتی کنار گذاشته شد.` : '',
    r.foreign ? `${fa(r.foreign)} دریافت ارزی این حساب مقایسه نشد.` : '',
    state.rejected.size ? `${fa(state.rejected.size)} جفت را جدا کرده‌ای. <button type="button" class="btn btn-ghost btn-sm" data-rec="rejoin">برگرداندن</button>` : '',
  ].filter(Boolean).map(text => `<p class="finance-import-hint">${text}</p>`).join('');
  const tabs = [['matched', 'تطبیق‌یافته', r.matched, r.matchedSum], ['bank', 'در بانک هست، ثبت نشده', r.openBank, r.bankOpenSum], ['book', 'ثبت شده، در بانک نیست', r.openBook, r.bookOpenSum]];
  const [, , list, total] = tabs.find(([key]) => key === state.tab);
  const empty = { matched: 'هیچ ردیفی جفت نشد. واحد پول، ستون‌ها و حساب انتخاب‌شده را بررسی کن.', bank: '✓ هر چه در بانک هست، در تیم‌پالس ثبت شده.', book: '✓ هر چه در این بازه ثبت شده، در بانک هم هست.' }[state.tab];
  root.innerHTML = `${top}${box}${warnings}
    <div class="bank-rec-tabs" role="group" aria-label="نتیجه تطبیق">${tabs.map(([key, label, rows]) =>
      `<button type="button" class="btn btn-ghost btn-sm" data-rec="tab" data-key="${key}" aria-pressed="${key === state.tab}">${label} <b>${fa(rows.length)}</b></button>`).join('')}</div>
    ${list.length ? `<p class="finance-import-hint">خالص این فهرست: <bdi dir="ltr">${_bankRecSign(total)}</bdi> ${_curLabel()}</p><ul class="bank-rec-list">${list.slice(0, state.shown).map(item => _bankRecRowHtml(state.tab, item)).join('')}</ul>` : `<p class="finance-import-hint">${empty}</p>`}
    ${list.length > state.shown ? `<button type="button" class="todo-show-more" data-rec="more">نمایش بیشتر (${fa(list.length - state.shown)})</button>` : ''}`;
}

function _bankRecChange({ target }) {
  const state = _bankRec, { set, column } = target.dataset;
  if (!state) return;
  if (set === 'file') return _bankRecPickFile(target);
  if (column) {
    state.columns[column] = Number(target.value);
    state.setup = true;
    state.rejected = new Set();
    _bankRecCompute();
  } else if (set === 'sheet') {
    state.sheet = Number(target.value);
    _bankRecUseSheet();
  } else if (set === 'header') {
    state.setup = true;
    _bankRecUseSheet(Math.max(0, (Number(_financeImportDigits(target.value)) || 1) - 1));
  } else if (set === 'unit') {
    Object.assign(state, { unit: target.value, unitBy: 'user' });
    _bankRecCompute();
  } else if (set === 'days') {
    state.days = Number(target.value);
    _bankRecCompute();
  } else return;
  _bankRecPaint();
}

async function _bankRecClick(event) {
  const button = event.target.closest('[data-rec]'), state = _bankRec;
  if (!button || !state) return;
  const { rec, key } = button.dataset;
  if (rec === 'reload') return _bankRecLoadBook();
  if (rec === 'tab') { state.tab = key; state.shown = 100; return _bankRecPaint(); }
  if (rec === 'more') { state.shown += 100; return _bankRecPaint(); }
  if (rec === 'split' || rec === 'rejoin') {
    if (rec === 'split') state.rejected.add(key); else state.rejected.clear();
    _bankRecCompute();
    return _bankRecPaint();
  }
  if (rec === 'open') {
    const row = [...state.result.openBook, ...state.result.openBank.map(item => item.elsewhere)].find(item => item?.id === key);
    if (!row) return;
    _bankRecLeave();
    if (row.kind === 'income') return openEditPayment(row.rawId);
    return row.supplier != null ? openSupplierPaymentModal(row.supplier, row.rawId) : openExpenseForm(row.rawId);
  }
  const row = state.result.openBank.find(item => String(item.index) === key);
  const acc = (_db.financial_accounts || []).find(a => String(a.id) === String(state.accountId));
  if (!row || !acc) return;
  const amount = Math.abs(row.amount), note = [row.desc, row.ref && `پیگیری: ${row.ref}`].filter(Boolean).join(' · ');
  if (rec === 'receipt') {
    await _tpEnsureChunk('app-banksms.js');
    if (_bankRec !== state) return;
    _bankRecLeave();
    return openBankRowReceipt({ amount, currency: _mainCurrency(), dateText: row.date, accountId: String(acc.id), tracking: row.ref, pos: acc.type === 'pos' });
  }
  _bankRecLeave();
  if (rec === 'expense') {
    openExpenseForm(null, { amount, date_jalali: row.date, category: 'سایر', payment_method: acc.type === 'pos' ? 'کارت' : 'انتقال بانکی', account_id: acc.id, description: note });
    // ثبت گروهی اینجا کاربردی ندارد و اگر پر شود، مبلغ ردیف بانک نادیده گرفته می‌شود.
    document.getElementById('expense-quick')?.closest('.form-group')?.remove();
  } else if (rec === 'transfer') {
    // تسویه کارت‌خوان یا جابه‌جایی بین حساب‌های خودمان درآمد و هزینه نیست.
    const others = _db.financial_accounts.filter(a => String(a.id) !== String(acc.id));
    const other = (row.bulk && others.find(a => String(a.id) === row.bulk.members[0].terminal)) || (row.amount > 0 && others.find(a => a.type === 'pos')) || others[0];
    openAccountTransfer(row.amount > 0 ? other.id : acc.id);
    const fill = (id, value) => { const field = document.getElementById(id); if (field) field.value = String(value); };
    fill('tr-to', row.amount > 0 ? acc.id : other.id);
    fill('tr-amount', fmt(amount));
    fill('tr-date', row.date);
    fill('tr-note', note);
    _updateAccountTransferPreview();
  }
}

function _bankRecSheets() {
  const state = _bankRec, r = state.result;
  const account = (_db.financial_accounts || []).find(a => String(a.id) === String(state.accountId))?.name || '';
  const days = r.rows.filter(row => row.state === 'ok').sort((a, b) => a.day - b.day);
  const period = `${_bankRecShowDate(days[0].date)} تا ${_bankRecShowDate(days.at(-1).date)}`;
  const summary = [['حساب', account], ['فایل', state.fileName], ['بازه فایل', period], ['واحد پول', _curLabel()], [],
    ['', 'تعداد', 'جمع'], ['تطبیق‌یافته', r.matched.length, r.matchedSum], ['در بانک هست، ثبت نشده', r.openBank.length, r.bankOpenSum],
    ['ثبت شده، در بانک نیست', r.openBook.length, r.bookOpenSum], ['جمع اختلاف باقیمانده', '', r.diff],
    ...(r.bad.length ? [['ردیف خوانده‌نشده فایل', r.bad.length, r.bad.map(row => row.line).join('، ')]] : [])];
  const bank = [['تاریخ', 'شرح', 'شماره پیگیری', 'مبلغ', 'ردیف فایل', 'نکته'],
    ...r.openBank.map(row => [_bankRecShowDate(row.date), row.desc, row.ref, row.amount, row.line, _bankRecNote(row, 'bank')])];
  const book = [['تاریخ', 'نوع', 'طرف حساب', 'شرح', 'مبلغ', 'نکته'],
    ...r.openBook.map(row => [_bankRecShowDate(row.date), row.kindLabel, row.party, row.desc, row.amount, _bankRecNote(row, 'book')])];
  const matched = [['تاریخ بانک', 'شرح بانک', 'شماره پیگیری', 'مبلغ', 'تاریخ تیم‌پالس', 'نوع', 'طرف حساب'],
    ...r.matched.map(({ bank: a, book: b }) => [_bankRecShowDate(a.date), a.desc, a.ref, a.amount, b.members ? _bankRecBulkDates(b) : _bankRecShowDate(b.date),
      b.members ? `جمع ${fa(b.members.length)} دریافت` : b.kindLabel, b.members ? b.members.map(r => `${r.party}: ${fmt(r.amount)}`).join('، ') : b.party])];
  return { account, period, summary, bank, book, matched };
}
function _bankRecHasResult() {
  if (_bankRec?.result?.ok) return true;
  showToast('اول فایل بانک را انتخاب کن', 'error');
  return false;
}
async function _bankRecExport() {
  if (!_bankRecHasResult()) return;
  const s = _bankRecSheets();
  await _rpWriteBook([['خلاصه', s.summary], ['در بانک، ثبت نشده', s.bank], ['ثبت شده، نه در بانک', s.book], ['تطبیق‌یافته', s.matched]],
    `مغایرت بانکی ${s.account.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.xlsx`);
}
function _bankRecPrint() {
  if (!_bankRecHasResult()) return;
  const s = _bankRecSheets();
  const win = window.open('', '_blank', 'width=860,height=900');
  if (!win) { showToast('پنجره چاپ باز نشد؛ اجازه باز شدن پنجره را بده', 'error'); return; }
  const cell = value => (typeof value === 'number' ? `<bdi dir="ltr">${value < 0 ? '−' : ''}${fmt(Math.abs(value))}</bdi>` : escapeHtml(fa(value ?? '')));
  const section = (title, rows) => `<h2>${title} (${fa(rows.length - 1)})</h2>${rows.length > 1
    ? `<table>${rows.map((row, i) => `<tr>${row.map(value => (i ? `<td>${cell(value)}</td>` : `<th>${cell(value)}</th>`)).join('')}</tr>`).join('')}</table>` : '<p>موردی نیست</p>'}`;
  win.document.write(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>اقلام باز مغایرت بانکی</title><style>
    body{font-family:Vazirmatn,Tahoma,sans-serif;padding:24px;color:#111;line-height:1.8;font-size:12px}h1{font-size:18px;margin:0}h2{font-size:14px;margin:18px 0 6px}
    table{width:100%;border-collapse:collapse}th,td{border:1px solid #ddd;padding:5px 8px;text-align:right}th{background:#f5f5f7}tr{break-inside:avoid}@page{size:A4;margin:12mm}
  </style></head><body><h1>اقلام باز مغایرت بانکی — ${escapeHtml(s.account)}</h1>
    <div>${escapeHtml(fa(s.period))} · تاریخ تهیه: ${escapeHtml(DateService.disp(_formatJalali(..._todayJalali())))}</div>
    <p><b>جمع اختلاف باقیمانده: ${cell(_bankRec.result.diff)} ${escapeHtml(_curLabel())}</b></p>
    ${section('در بانک هست، ثبت نشده', s.bank)}${section('ثبت شده، در بانک نیست', s.book)}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => { try { win.print(); } catch (e) {} }, 400);
}

// ── گزارش سود و زیان (Profit & Loss Statement) ────────────────────────────────
const PL_PERIOD_OPTIONS = [
  ['this_month', 'ماه جاری'],
  ['last_month', 'ماه قبل'],
  ['quarter', '۳ ماه اخیر'],
  ['last6', '۶ ماه اخیر'],
  ['this_year', 'امسال'],
  ['all', 'همه زمان‌ها'],
];

function _plInPeriod(dateStr, period, refMonth) {
  if (!period || period === 'all') return true;
  if (!dateStr) return false;
  if (period === 'this_month') return DateService.inMonth(dateStr, refMonth);
  if (period === 'last_month') return DateService.inMonth(dateStr, _expensePrevMonth(refMonth));
  const month = DateService.monthOf(dateStr);
  if (!month) return false;
  const { y, m } = month;
  if (period === 'this_year') return y === refMonth.y;
  const diffMonths = (refMonth.y * 12 + refMonth.m) - (y * 12 + m);
  if (period === 'quarter') return diffMonths >= 0 && diffMonths < 3;
  if (period === 'last6') return diffMonths >= 0 && diffMonths < 6;
  return true;
}

function _plPeriodLabel(period, refMonth) {
  const names = DateService.monthNames();
  if (period === 'this_month') return `${names[(refMonth.m || 1) - 1] || ''} ${fa(refMonth.y)}`;
  if (period === 'last_month') {
    const prev = _expensePrevMonth(refMonth);
    return `${names[(prev.m || 1) - 1] || ''} ${fa(prev.y)}`;
  }
  if (period === 'this_year') return `سال ${fa(refMonth.y)}`;
  const found = PL_PERIOD_OPTIONS.find(([k]) => k === period);
  return found ? found[1] : 'همه زمان‌ها';
}

function _computeProfitLossReport(period = 'this_month', {
  refMonth = DateService.currentMonth(),
  payments = (_db && _db.payments) || [],
  packages = (_db && _db.packages) || [],
  expenses = (_db && _db.expenses) || [],
  mainCurrency = (typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان'),
} = {}) {
  const isMainCur = (cur) => !cur || cur === mainCurrency;

  // ۱. درآمد فروش ثبت‌شده (تعهدی: پکیج‌ها و فاکتورها در بازه)
  let bookedSales = 0;
  let salesTax = 0; // مالیات بر ارزش افزوده فاکتورها؛ بدهی به دولت است، نه فروش یا سود
  let salesCount = 0;
  for (let i = 0; i < packages.length; i++) {
    const pkg = packages[i];
    if (!pkg || !isMainCur(pkg.currency)) continue;
    const d = pkg.start_date || pkg.date_jalali || '';
    if (!_plInPeriod(d, period, refMonth)) continue;
    const tax = Number(pkg.tax_amount || 0);
    const gross = Number(pkg.total_amount || 0) + Number(pkg.initial_cost || 0) - tax;
    salesTax += tax;
    if (pkg.sale_return) bookedSales += gross; // مرجوعی منفی است
    else if (gross > 0) { bookedSales += gross; salesCount++; }
  }

  // ۲. درآمد نقدی دریافت‌شده (فقط دریافت‌های وصول‌شده؛ چک‌های در جریان/برگشتی حذف می‌شوند)
  // دریافت منفی یعنی پولی که به مشتری پس داده شده؛ تعداد و مبلغش جدا می‌ماند و از دریافت نقدی کم می‌شود.
  let grossReceived = 0;
  let receiptsCount = 0;
  let refunds = 0;
  let refundsCount = 0;
  for (let i = 0; i < payments.length; i++) {
    const p = payments[i];
    if (!p || !isMainCur(p.currency)) continue;
    if (p.cheque && Number(p.cheque.status) !== 1) continue;
    const d = p.date_jalali || p.date || '';
    if (!_plInPeriod(d, period, refMonth)) continue;
    const amt = Number(p.amount || 0);
    if (amt > 0) { grossReceived += amt; receiptsCount++; }
    else if (amt < 0) { refunds -= amt; refundsCount++; }
  }
  const cashReceived = grossReceived - refunds;

  // ۳. هزینه‌ها به تفکیک حقوق، عملیاتی (به تفکیک دسته) و تعدیل مغایرت
  let payrollExpenses = 0;
  let reconcileExpenses = 0;
  let operatingExpenses = 0;
  const opsByCat = new Map();
  let expenseCount = 0;
  for (let i = 0; i < expenses.length; i++) {
    const e = expenses[i];
    if (!e || !isMainCur(e.currency)) continue;
    if (!_plInPeriod(e.date_jalali || '', period, refMonth)) continue;
    const amt = Number(e.amount || 0);
    if (!(amt > 0)) continue;
    expenseCount++;
    if (e.source === 'staff_payment' || e.category === 'حقوق و دستمزد') {
      payrollExpenses += amt;
    } else if (e.source === 'reconcile') {
      reconcileExpenses += amt;
    } else {
      operatingExpenses += amt;
      const cat = String(e.category || 'سایر').trim() || 'سایر';
      opsByCat.set(cat, (opsByCat.get(cat) || 0) + amt);
    }
  }
  const totalExpenses = payrollExpenses + operatingExpenses + reconcileExpenses;
  const operatingBreakdown = [...opsByCat.entries()]
    .map(([category, amount]) => ({
      category,
      amount,
      share: totalExpenses > 0 ? Math.round((amount / totalExpenses) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const cashNetProfit = cashReceived - totalExpenses;
  const accrualNetProfit = bookedSales - totalExpenses;
  const cashMargin = cashReceived > 0 ? Math.round((cashNetProfit / cashReceived) * 100) : 0;
  const accrualMargin = bookedSales > 0 ? Math.round((accrualNetProfit / bookedSales) * 100) : 0;
  const billed = bookedSales + salesTax; // مشتری مالیات را هم می‌پردازد
  const collectionRate = billed > 0 ? Math.max(0, Math.round((cashReceived / billed) * 100)) : 0;

  return {
    period,
    periodLabel: _plPeriodLabel(period, refMonth),
    bookedSales,
    salesTax,
    salesCount,
    grossReceived,
    refunds,
    refundsCount,
    cashReceived,
    receiptsCount,
    collectionRate,
    payrollExpenses,
    operatingExpenses,
    reconcileExpenses,
    totalExpenses,
    expenseCount,
    operatingBreakdown,
    cashNetProfit,
    accrualNetProfit,
    cashMargin,
    accrualMargin,
  };
}

const _plMoney = value => `${value < 0 ? '−' : ''}${fmt(Math.abs(value))}`;

function openProfitLossReport(period = null) {
  const p = period || window._plPeriod || 'this_month';
  window._plPeriod = p;
  const rep = _computeProfitLossReport(p);
  window._lastProfitLossReport = rep;
  const cur = _curLabel();
  const periodBtns = PL_PERIOD_OPTIONS.map(([key, label]) =>
    `<button type="button" class="exp-period-chip${p === key ? ' active' : ''}" onclick="openProfitLossReport('${key}')">${label}</button>`
  ).join('');
  const payrollShare = rep.totalExpenses > 0 ? Math.round((rep.payrollExpenses / rep.totalExpenses) * 100) : 0;
  const opsRows = rep.operatingBreakdown.length
    ? rep.operatingBreakdown.map(r => `<div class="pl-row"><span>${escapeHtml(r.category)} <small class="pl-share">${fa(r.share)}٪</small></span><b>${fmt(r.amount)} ${cur}</b></div>`).join('')
    : '<div class="pl-empty">هزینه عملیاتی در این بازه ثبت نشده است</div>';
  const recRow = rep.reconcileExpenses > 0
    ? `<div class="pl-row"><span>تعدیل مغایرت حساب</span><b>${fmt(rep.reconcileExpenses)} ${cur}</b></div>`
    : '';

  const html = `
    <div class="pl-wrap">
      <div class="pl-periods" role="group" aria-label="بازه گزارش سود و زیان">${periodBtns}</div>
      <div class="pl-summary-grid">
        <div class="pl-kpi is-green">
          <span>درآمد نقدی (${fa(rep.receiptsCount)} دریافت)</span>
          <strong>${_plMoney(rep.cashReceived)} <small>${cur}</small></strong>
          ${rep.refunds > 0 ? `<small>پس از کسر ${fmt(rep.refunds)} عودت وجه</small>` : ''}
          <small>فروش ثبت‌شده: ${fmt(rep.bookedSales)} ${cur}${rep.bookedSales > 0 ? ` · وصولی ${fa(rep.collectionRate)}٪` : ''}</small>
        </div>
        <div class="pl-kpi is-red">
          <span>جمع کل هزینه‌ها (${fa(rep.expenseCount)} مورد)</span>
          <strong>${fmt(rep.totalExpenses)} <small>${cur}</small></strong>
          <small>حقوق: ${fmt(rep.payrollExpenses)} · عملیاتی: ${fmt(rep.operatingExpenses)}</small>
        </div>
        <div class="pl-kpi ${rep.cashNetProfit >= 0 ? 'is-accent' : 'is-red'}">
          <span>سود / زیان خالص نقدی</span>
          <strong>${rep.cashNetProfit >= 0 ? '+' : '−'}${fmt(Math.abs(rep.cashNetProfit))} <small>${cur}</small></strong>
          <small>حاشیه سود نقدی: ${fa(rep.cashMargin)}٪${rep.bookedSales > 0 ? ` · سود فروش: ${rep.accrualNetProfit >= 0 ? '+' : '−'}${fmt(Math.abs(rep.accrualNetProfit))}` : ''}</small>
        </div>
      </div>

      <div class="pl-section">
        <div class="pl-section-title">۱) درآمدها — ${escapeHtml(rep.periodLabel)}</div>
        ${rep.refunds > 0 ? `<div class="pl-row"><span>دریافت از مشتری</span><b>${fmt(rep.grossReceived)} ${cur}</b></div>
        <div class="pl-row"><span>عودت وجه به مشتری (${fa(rep.refundsCount)} مورد)</span><b class="is-red">−${fmt(rep.refunds)} ${cur}</b></div>` : ''}
        <div class="pl-row"><span>درآمد نقدی دریافت‌شده (وصولی واقعی)</span><b class="${rep.cashReceived < 0 ? 'is-red' : 'is-green'}">${_plMoney(rep.cashReceived)} ${cur}</b></div>
        <div class="pl-row"><span>فروش ثبت‌شده (فاکتور و پکیج)</span><b>${fmt(rep.bookedSales)} ${cur}</b></div>
        ${rep.salesTax ? `<div class="pl-row"><span>مالیات بر ارزش افزوده فاکتورها (جدا از فروش)</span><b>${_plMoney(rep.salesTax)} ${cur}</b></div>` : ''}
      </div>

      <div class="pl-section">
        <div class="pl-section-title">۲) هزینه‌ها به تفکیک</div>
        <div class="pl-row"><span>حقوق و دستمزد پرسنل ${rep.payrollExpenses > 0 ? `<small class="pl-share">${fa(payrollShare)}٪</small>` : ''}</span><b class="is-red">${fmt(rep.payrollExpenses)} ${cur}</b></div>
        ${opsRows}
        ${recRow}
        <div class="pl-row is-total"><span>جمع کل هزینه‌ها</span><b class="is-red">${fmt(rep.totalExpenses)} ${cur}</b></div>
      </div>

      <div class="pl-section is-net">
        <div class="pl-row is-total">
          <span>سود / زیان خالص نقدی دوره</span>
          <b class="${rep.cashNetProfit >= 0 ? 'is-green' : 'is-red'}">${rep.cashNetProfit >= 0 ? '+' : '−'}${fmt(Math.abs(rep.cashNetProfit))} ${cur} (${fa(rep.cashMargin)}٪)</b>
        </div>
      </div>
    </div>`;

  openModal(`📊 گزارش سود و زیان — ${escapeHtml(rep.periodLabel)}`, html, [
    { label: '🖨 چاپ / PDF', cls: 'btn-primary', action: 'printProfitLossReport()' },
    { label: '⬇ اکسل (CSV)', cls: 'btn-ghost', action: 'exportProfitLossCsv()' },
    { label: '📋 کپی خلاصه', cls: 'btn-ghost', action: 'copyProfitLossSummary()' },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function printProfitLossReport() {
  const rep = window._lastProfitLossReport || _computeProfitLossReport(window._plPeriod || 'this_month');
  const cur = _curLabel();
  const biz = escapeHtml((_db && _db.meta && _db.meta.appTitle) || 'تیم‌پالس');
  const today = escapeHtml(DateService.disp(_formatJalali(..._todayJalali())) || '');
  const opsRows = rep.operatingBreakdown.map(r =>
    `<tr><td>هزینه عملیاتی — ${escapeHtml(r.category)}</td><td>${fa(r.share)}٪</td><td style="text-align:left">${fmt(r.amount)} ${cur}</td></tr>`
  ).join('');
  const win = window.open('', '_blank', 'width=820,height=900');
  if (!win) { showToast('پنجره چاپ مسدود شد؛ اجازه باز شدن پاپ‌آپ را بده', 'error'); return; }
  win.document.write(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش سود و زیان — ${escapeHtml(rep.periodLabel)}</title><style>
    body{font-family:Vazirmatn,Tahoma,sans-serif;padding:28px;color:#111;line-height:1.8}
    h1{margin:0 0 4px;font-size:20px} .sub{color:#555;font-size:12px;margin-bottom:20px}
    table{width:100%;border-collapse:collapse;margin-bottom:18px}
    th,td{border:1px solid #ddd;padding:8px 12px;font-size:13px}
    th{background:#f5f5f7;text-align:right}
    .total td{font-weight:800;background:#f9fafb}
    .pos{color:#0f766e} .neg{color:#b91c1c}
    @media print{button{display:none}}
  </style></head><body>
    <h1>صورت سود و زیان — ${biz}</h1>
    <div class="sub">دوره: ${escapeHtml(rep.periodLabel)} · تاریخ صدور: ${today}</div>
    <table>
      <thead><tr><th>شرح ردیف</th><th>توضیح / سهم</th><th style="text-align:left">مبلغ</th></tr></thead>
      <tbody>
        ${rep.refunds > 0 ? `<tr><td>دریافت از مشتری</td><td>${fa(rep.receiptsCount)} دریافت</td><td style="text-align:left">${fmt(rep.grossReceived)} ${cur}</td></tr>
        <tr><td>عودت وجه به مشتری</td><td>${fa(rep.refundsCount)} مورد</td><td style="text-align:left" class="neg">−${fmt(rep.refunds)} ${cur}</td></tr>` : ''}
        <tr><td>درآمد نقدی دریافت‌شده (وصولی واقعی)</td><td>${rep.refunds > 0 ? 'پس از عودت وجه' : `${fa(rep.receiptsCount)} دریافت`}</td><td style="text-align:left" class="${rep.cashReceived < 0 ? 'neg' : 'pos'}">${_plMoney(rep.cashReceived)} ${cur}</td></tr>
        <tr><td>فروش ثبت‌شده (فاکتور و پکیج)</td><td>${fa(rep.salesCount)} فروش · وصولی ${fa(rep.collectionRate)}٪</td><td style="text-align:left">${fmt(rep.bookedSales)} ${cur}</td></tr>
        ${rep.salesTax ? `<tr><td>مالیات بر ارزش افزوده فاکتورها</td><td>جدا از فروش</td><td style="text-align:left">${_plMoney(rep.salesTax)} ${cur}</td></tr>` : ''}
        <tr><td>حقوق و دستمزد پرسنل</td><td>${rep.totalExpenses > 0 ? fa(Math.round((rep.payrollExpenses / rep.totalExpenses) * 100)) + '٪' : '—'}</td><td style="text-align:left" class="neg">${fmt(rep.payrollExpenses)} ${cur}</td></tr>
        ${opsRows}
        ${rep.reconcileExpenses > 0 ? `<tr><td>تعدیل مغایرت حساب‌ها</td><td>—</td><td style="text-align:left" class="neg">${fmt(rep.reconcileExpenses)} ${cur}</td></tr>` : ''}
        <tr class="total"><td>جمع کل هزینه‌ها</td><td>${fa(rep.expenseCount)} مورد</td><td style="text-align:left" class="neg">${fmt(rep.totalExpenses)} ${cur}</td></tr>
        <tr class="total"><td>سود / زیان خالص نقدی دوره</td><td>حاشیه سود: ${fa(rep.cashMargin)}٪</td><td style="text-align:left" class="${rep.cashNetProfit >= 0 ? 'pos' : 'neg'}">${rep.cashNetProfit >= 0 ? '+' : '−'}${fmt(Math.abs(rep.cashNetProfit))} ${cur}</td></tr>
      </tbody>
    </table>
    <button onclick="window.print()">🖨 چاپ / ذخیره PDF</button>
  </body></html>`);
  win.document.close();
}

function exportProfitLossCsv() {
  const rep = window._lastProfitLossReport || _computeProfitLossReport(window._plPeriod || 'this_month');
  const rows = [
    ['بخش', 'شرح', 'تعداد / سهم', 'مبلغ'],
    ...(rep.refunds > 0 ? [['درآمد', 'دریافت از مشتری', `${rep.receiptsCount} دریافت`, rep.grossReceived],
      ['درآمد', 'عودت وجه به مشتری', `${rep.refundsCount} مورد`, -rep.refunds]] : []),
    ['درآمد', 'درآمد نقدی دریافت‌شده', rep.refunds > 0 ? 'پس از عودت وجه' : `${rep.receiptsCount} دریافت`, rep.cashReceived],
    ['درآمد', 'فروش ثبت‌شده', `${rep.salesCount} فروش`, rep.bookedSales],
    ...(rep.salesTax ? [['مالیات', 'مالیات بر ارزش افزوده فاکتورها', 'جدا از فروش', rep.salesTax]] : []),
    ['هزینه', 'حقوق و دستمزد پرسنل', rep.totalExpenses > 0 ? `${Math.round((rep.payrollExpenses / rep.totalExpenses) * 100)}%` : '0%', rep.payrollExpenses],
    ...rep.operatingBreakdown.map(r => ['هزینه عملیاتی', r.category, `${r.share}%`, r.amount]),
    ...(rep.reconcileExpenses > 0 ? [['تعدیل', 'تعدیل مغایرت حساب‌ها', '', rep.reconcileExpenses]] : []),
    ['جمع', 'جمع کل هزینه‌ها', `${rep.expenseCount} مورد`, rep.totalExpenses],
    ['نتیجه', 'سود / زیان خالص نقدی', `${rep.cashMargin}%`, rep.cashNetProfit],
    ['نتیجه', 'سود / زیان فروش (تعهدی)', `${rep.accrualMargin}%`, rep.accrualNetProfit],
  ];
  const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `teampulse-profit-loss-${rep.period}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

// ── مرکز گزارش‌ها (۱۴۰۵/۱۰/۰۲) ────────────────────────────────────────────────
// فقط می‌خواند. هر عدد از همان قاعده‌ای می‌آید که صفحه خودش دارد: سود و زیان (_plInPeriod)،
// مانده مشتری (_studentsForFinance)، موجودی حساب و پیش‌بینی نقدینگی (_cashForecast).
const RP_PERIODS = [['days30', '۳۰ روز اخیر'], ['this_month', 'این ماه'], ['last_month', 'ماه قبل'], ['quarter', '۳ ماه اخیر'], ['this_year', 'امسال'], ['all', 'همه'], ['custom', 'دلخواه']];
const RP_PRIOR = 'بدهی قبلی و مانده اول دوره';
const _rp = { period: 'days30', from: '', to: '', salesBy: 'item', due: false, open: new Set(), all: new Set(), rows: new Set(), why: new Set(), models: null };

function _rpDay(date) {
  const clean = _forecastDate(date);
  return clean ? _daysUntil(clean) : null;
}
const _rpName = person => [person?.name, person?.lname].filter(Boolean).join(' ').trim();
const _rpMain = row => !row.currency || row.currency === _mainCurrency();

// has: آیا تاریخ در بازه است؛ before: همان مدت در دوره قبل (ماه ناتمام با همان چند روزِ ماه قبل سنجیده می‌شود)
function _rpRange({ period, from, to }) {
  const ref = DateService.currentMonth();
  const between = (a, b) => date => { const day = _rpDay(date); return day !== null && day >= a && day <= b; };
  if (period === 'custom') {
    const a = _rpDay(from), b = _rpDay(to);
    if (a === null || b === null || a > b) return null;
    return { has: between(a, b), before: between(a - (b - a + 1), a - 1), label: `${DateService.disp(from)} تا ${DateService.disp(to)}` };
  }
  if (period === 'days30') return { has: between(-29, 0), before: between(-59, -30), label: '۳۰ روز اخیر' };
  const has = date => _plInPeriod(date, period, ref);
  const label = _plPeriodLabel(period, ref);
  if (period === 'all') return { has, before: null, label };
  const start = period === 'this_year' ? { y: ref.y, m: 1 } : DateService.shiftMonth(ref, period === 'last_month' ? -1 : period === 'quarter' ? -2 : 0);
  const previous = period === 'this_year' ? { y: ref.y - 1, m: 1 } : DateService.shiftMonth(start, period === 'quarter' ? -3 : -1);
  const first = _rpDay(DateService.monthRange(start)[0]);
  const a = _rpDay(DateService.monthRange(previous)[0]);
  return { has, before: between(a, period === 'last_month' ? first - 1 : Math.min(first - 1, a - first)), label };
}

function _rpGroups(lines) {
  const map = new Map();
  for (const line of lines) {
    const group = map.get(line.key) || { key: line.key, label: line.group, amount: 0, qty: 0, lines: [], studentId: line.studentId };
    group.amount += line.amount;
    group.qty += line.qty || 0;
    group.lines.push(line);
    map.set(line.key, group);
  }
  return [...map.values()].sort((x, y) => y.amount - x.amount);
}

// ماندهٔ هر مشتری بین فروش‌های پرداخت‌نشده‌اش پخش می‌شود: اول پرداخت‌هایی که به همان فروش وصل‌اند،
// بعد بقیه پرداخت‌ها و اعتبار از قدیمی‌ترین. پس جمع ردیف‌ها همیشه برابر مانده مشتری است.
function _rpDebtLines(summary) {
  return _saleBalances(summary, _mainCurrency(), _forecastDate).filter(row => row.left > 0).map(({ p, left, date }) => {
    const day = date ? _daysUntil(date) : null;
    return { date, days: day === null ? null : -day, amount: left,
      text: p.opening_balance ? RP_PRIOR : (p.invoice_id && p.type_label) || _packageTypeDisplayFields(p.type_id).type_label };
  });
}
const RP_AGES = [['سررسید نشده', d => d !== null && d < 0], ['تا ۳۰ روز', d => d !== null && d >= 0 && d <= 30], ['۳۱ تا ۶۰ روز', d => d > 30 && d <= 60],
  ['۶۱ تا ۹۰ روز', d => d > 60 && d <= 90], ['بیشتر از ۹۰ روز', d => d > 90], ['بدون تاریخ', d => d === null]];

// قرار باز و آخرین ارتباط هر بدهکار؛ هر دو از داده موجود (یادآوری پرداخت و سوابق ارتباط) خوانده می‌شوند.
function _rpPromiseOf(studentId) {
  return (_db.reminders || []).find(r => r && r.source === 'payment_promise' && !r.done && String(r.student_id) === String(studentId)) || null;
}
function _rpFollow({ id }, oldest) {
  // خلاصه مالی مشتری کش می‌شود؛ سوابق ارتباط باید از خود پرونده خوانده شود.
  const student = (_db.students || []).find(s => String(s.id) === String(id)) || {};
  const promise = _rpPromiseOf(id);
  const contact = (Array.isArray(student.contact_history) ? student.contact_history : []).find(row => row?.type !== 'sale'); // یادداشت فروش پیگیری بدهی نیست
  const contactDay = contact ? _rpDay(studentIsoJalali(contact.at)) : null;
  const ago = contactDay === null ? null : Math.max(0, -contactDay);
  const day = promise ? _rpDay(promise.due_date_jalali) : null;
  const when = day === null ? '' : day < 0 ? `${fa(-day)} روز از قرار گذشته` : day === 0 ? 'قرار امروز است' : `قرار ${fa(DateService.disp(promise.due_date_jalali))}`;
  return { promise, due: promise ? day === null || day <= 0 : oldest >= 0 && (ago === null || ago > 7), late: !!promise && day !== null && day <= 0,
    text: [promise ? `🤝 ${when} · ${fmt(promise.amount)}` : '', ago === null ? 'هنوز پیگیری نشده' : `آخرین ارتباط: ${ago ? `${fa(ago)} روز پیش` : 'امروز'}`].filter(Boolean).join(' · '),
    last: contact ? [contact.result, contact.note].filter(Boolean).join(' · ') : '' };
}

function _rpAging() {
  const people = _studentsForFinance();
  const groups = people.filter(s => s.balance > 0).map(s => {
    const lines = _rpDebtLines(s);
    const oldest = Math.max(...lines.map(l => l.days ?? -Infinity));
    return { key: String(s.id), label: _rpName(s) || 'بدون نام', studentId: s.id, amount: s.balance, lines, oldest, follow: _rpFollow(s, oldest),
      meta: [Number.isFinite(oldest) && oldest > 0 ? `قدیمی‌ترین: ${fa(oldest)} روز` : '', s.phone ? `📞 ${s.phone}` : '', s.archived ? 'بایگانی' : ''].filter(Boolean).join(' · ') };
  }).sort((x, y) => y.amount - x.amount);
  const all = groups.flatMap(g => g.lines);
  const chips = RP_AGES.map(([label, test]) => [label, all.filter(l => test(l.days)).reduce((sum, l) => sum + l.amount, 0)]).filter(([, n]) => n > 0);
  const total = groups.reduce((sum, g) => sum + g.amount, 0);
  const fx = people.filter(s => (s.fxBooks || []).some(b => Number(b.balance) > 0)).length;
  return { id: 'aging', icon: '⏳', title: 'بدهکاران بر اساس عمر بدهی', scope: 'تا امروز', value: total, tone: total ? 'is-red' : 'is-green',
    sub: groups.length ? `${fa(groups.length)} نفر بدهکار` : 'کسی بدهکار نیست ✓', chips, warnChip: 'بیشتر از ۹۰ روز',
    notes: ['عمر بدهی از سررسید فروش حساب می‌شود؛ اگر سررسید ندارد، از تاریخ فروش.', fx ? `${fa(fx)} مشتری مانده ارزی هم دارد که در این جمع نیست.` : ''],
    sections: [{ title: 'مشتری‌ها', groups, due: groups.filter(g => g.follow.due) }] };
}

function _rpSalesLines(has) {
  const people = new Map((_db.students || []).map(s => [String(s.id), s]));
  const invById = new Map((_db.invoices || []).map(inv => [String(inv.id), inv]));
  const lines = [];
  for (const p of _db.packages || []) {
    if (!p || !_rpMain(p)) continue;
    const date = p.start_date || p.date_jalali || '';
    const tax = Number(p.tax_amount || 0);
    const gross = Number(p.total_amount || 0) + Number(p.initial_cost || 0) - tax; // فروش بدون مالیات بر ارزش افزوده
    if (!(gross > 0 || p.sale_return) || !has(date)) continue;
    const prior = p.opening_balance ? gross : Math.max(0, Number(p.initial_cost || 0));
    const pt = _resolvePackageType(p.type_id);
    const item = pt?.label || (p.invoice_id && p.type_label) || 'بدون نام کالا';
    const customer = _rpName(people.get(String(p.student_id))) || 'بدون مشتری';
    const inv = p.invoice_id ? invById.get(String(p.invoice_id)) : null;
    const profileId = inv?.profile_id && inv.profile_id !== 'default' ? String(inv.profile_id) : (p.invoice_id ? 'default' : 'single');
    const profileLabel = inv?.profile_label || (p.invoice_id ? 'فاکتور پیش‌فرض' : 'فروش تکی');
    const base = { date, item, pt, customer, customerId: p.student_id, profileId, profileLabel, ...(p.sale_return ? { back: true, invoiceId: p.invoice_id } : {}) };
    if (gross - prior > 0 || p.sale_return) lines.push({ ...base, itemKey: pt ? `t${pt.id}` : `n${item}`, amount: gross - prior, qty: _packageQuantity(p), ...(tax ? { tax } : {}) });
    if (prior > 0) lines.push({ ...base, item: RP_PRIOR, amount: prior, qty: 0, prior: true });
  }
  return lines;
}

function _rpSales(range) {
  const every = _rpSalesLines(range.has);
  const lines = every.filter(l => !l.prior);
  const sum = list => list.reduce((total, l) => total + l.amount, 0);
  const byItem = _rp.salesBy !== 'customer';
  const total = sum(lines), prior = sum(every) - total;
  const tax = lines.reduce((n, l) => n + (l.tax || 0), 0);
  const groups = _rpGroups(lines.map(l => byItem
    ? { ...l, key: l.itemKey, group: l.item, text: l.back ? `${l.customer} · مرجوعی` : l.customer }
    : { ...l, key: String(l.customerId ?? ''), group: l.customer, studentId: l.customerId, text: l.back ? `${l.item} · مرجوعی` : l.item }))
    .map(g => ({ ...g, meta: `${fa(g.lines.filter(l => !l.back).length)} فروش${byItem && g.qty !== g.lines.length ? ` · تعداد ${fa(g.qty)}` : ''} · ${fa(total ? Math.round(g.amount / total * 100) : 0)}٪` }));
  const sections = [{ title: byItem ? 'بر اساس کالا و خدمت' : 'بر اساس مشتری', groups }];
  if (lines.some(l => l.profileId && l.profileId !== 'default' && l.profileId !== 'single')) {
    const profileGroups = _rpGroups(lines.map(l => ({
      ...l, key: l.profileId, group: l.profileLabel, text: `${l.customer} · ${l.item}`,
    }))).map(g => ({ ...g, meta: `${fa(g.lines.length)} فروش · ${fa(total ? Math.round(g.amount / total * 100) : 0)}٪` }));
    sections.push({ title: 'بر اساس پروفایل فاکتور', groups: profileGroups });
  }
  return { id: 'sales', icon: '🛒', title: 'فروش', scope: range.label, value: total, tone: 'is-accent', sub: lines.length ? `${fa(lines.filter(l => !l.back).length)} فروش` : 'در این بازه فروشی ثبت نشده',
    previous: range.before ? sum(_rpSalesLines(range.before).filter(l => !l.prior)) : null,
    notes: [prior ? `${RP_PRIOR} (${fmt(prior)}) فروش این دوره نیست و جدا مانده؛ در «سود و زیان» داخل «فروش ثبت‌شده» حساب می‌شود.` : '',
      tax ? `مالیات بر ارزش افزوده فاکتورها (${fmt(tax)}) جدا از فروش است و در این جمع نیست.` : ''],
    switcher: true, sections };
}

function _rpCashLines(has) {
  const people = new Map((_db.students || []).map(s => [String(s.id), s]));
  const settled = (_db.payments || []).filter(p => p && _rpMain(p) && !(p.cheque && Number(p.cheque.status) !== 1) && has(p.date_jalali || p.date || ''));
  const inside = settled.filter(p => Number(p.amount) > 0)
    .map(p => ({ key: String(p.student_id ?? ''), group: _rpName(people.get(String(p.student_id))) || 'بدون مشتری', studentId: p.student_id,
      date: p.date_jalali || p.date || '', amount: Number(p.amount), text: p.note || 'دریافت', accountId: String(p.account_id || '') }));
  const outside = (_db.expenses || []).filter(e => e && _rpMain(e) && Number(e.amount) > 0 && has(e.date_jalali || '')).map(e => {
    const group = e.source === 'staff_payment' || e.category === 'حقوق و دستمزد' ? 'حقوق و دستمزد' : e.source === 'reconcile' ? 'تعدیل مغایرت حساب' : String(e.category || '').trim() || 'سایر';
    return { key: group, group, date: e.date_jalali || '', amount: Number(e.amount), text: e.title || e.description || e.note || group, accountId: String(e.account_id || '') };
  });
  // دریافت منفی = پولی که به مشتری پس داده شده؛ مثل بستن صندوق و سود و زیان، پول خارج‌شده است.
  for (const p of settled.filter(p => Number(p.amount) < 0)) {
    outside.push({ key: 'عودت وجه به مشتری', group: 'عودت وجه به مشتری', refund: true, date: p.date_jalali || p.date || '', amount: -Number(p.amount),
      text: [_rpName(people.get(String(p.student_id))), p.note].filter(Boolean).join(' · ') || 'عودت وجه', accountId: String(p.account_id || '') });
  }
  return { inside, outside };
}

function _rpCash(range) {
  const { inside, outside } = _rpCashLines(range.has);
  const sum = list => list.reduce((total, l) => total + l.amount, 0);
  const count = g => ({ ...g, meta: `${fa(g.lines.length)} مورد` });
  let previous = null;
  if (range.before) { const old = _rpCashLines(range.before); previous = sum(old.inside) - sum(old.outside); }
  const transfers = (_db.account_transfers || []).filter(t => range.has(t.date_jalali || ''));
  const accounts = (_db.financial_accounts || []).filter(_rpMain).map(account => {
    const id = String(account.id);
    const move = side => sum(transfers.filter(t => String(t[side] || '') === id).map(t => ({ amount: Number(t.amount) || 0 })));
    const got = sum(inside.filter(l => l.accountId === id)) + move('to_account_id');
    const gave = sum(outside.filter(l => l.accountId === id)) + move('from_account_id');
    return { key: id, label: account.name || 'حساب', amount: _financialAccountBalance(account), meta: `ورود ${fmt(got)} · خروج ${fmt(gave)}`, lines: [] };
  });
  const loose = [...inside, ...outside].filter(l => !l.accountId).length;
  const net = sum(inside) - sum(outside);
  return { id: 'cash', icon: '💵', title: 'دریافت و پرداخت', scope: range.label, value: net, signed: true, tone: net < 0 ? 'is-red' : 'is-green',
    sub: `ورود ${fmt(sum(inside))} · خروج ${fmt(sum(outside))}`, previous,
    notes: ['چک تا وصول نشود حساب نمی‌شود.', loose && accounts.length ? `${fa(loose)} دریافت یا پرداخت به هیچ حسابی وصل نیست و در گردش حساب‌ها نیامده.` : ''],
    sections: [{ title: 'پول از کجا آمد', groups: _rpGroups(inside).map(count), total: sum(inside) }, { title: 'پول کجا رفت', groups: _rpGroups(outside).map(count), total: sum(outside) },
      ...(accounts.length ? [{ title: 'مانده امروز حساب‌ها', groups: accounts, flat: true }] : [])] };
}

function _rpPayables() {
  const forecast = _cashForecast(36500, { recurring: false }); // هزینه‌های تکرارشونده آینده بدهی امروز نیستند
  const when = [['late', 'عقب‌افتاده', d => d < 0], ['week', 'امروز تا ۷ روز', d => d >= 0 && d <= 7], ['month', '۸ تا ۳۰ روز', d => d > 7 && d <= 30], ['later', 'بعد از ۳۰ روز', d => d > 30]];
  const group = list => when.map(([key, label, test]) => {
    const lines = list.filter(x => test(x.dueIn)).map(x => ({ date: x.date, amount: x.amount, text: `${x.name} · ${x.title}` }));
    return { key, label, amount: lines.reduce((total, l) => total + l.amount, 0), meta: `${fa(lines.length)} مورد`, lines };
  }).filter(g => g.lines.length);
  const soon = forecast.outgoing.filter(x => x.dueIn <= 30).reduce((total, x) => total + x.amount, 0);
  const late = forecast.outgoing.filter(x => x.dueIn < 0).length;
  const owed = _suppliersForFinance({ includeArchived: true }).filter(s => s.balance > 0);
  const owing = new Set(owed.map(s => String(s.id)));
  const undated = (_db.purchases || []).filter(p => owing.has(String(p.supplier_id)) && !_forecastDate(p.due_date_jalali || p.due_date)).length;
  return { id: 'payables', icon: '📤', title: 'بدهی ما و چک‌ها', scope: 'از امروز', value: soon, tone: soon ? 'is-red' : 'is-green',
    sub: `${soon ? 'باید تا ۳۰ روز آینده بپردازیم' : 'تا ۳۰ روز آینده پرداختی نداریم ✓'}${late ? ` · ${fa(late)} مورد عقب‌افتاده` : ''}`,
    notes: [owed.length ? `کل مانده بدهی به تأمین‌کنندگان: ${fmt(owed.reduce((total, s) => total + s.balance, 0))}` : '',
      undated ? `${fa(undated)} خرید سررسید ندارد و در این جدول نیامده است.` : ''],
    sections: [{ title: 'باید بپردازیم', groups: group(forecast.outgoing) }, { title: 'چک‌های دریافتی در انتظار وصول', groups: group(forecast.cheques) }] };
}

// هزینه هر فروش = بهای همان روز (آخرین خرید تا روز فروش، یا میانگین موزون تا آن روز)، نه قیمت امروز؛ وگرنه با گران شدن خرید، سود گذشته عوض می‌شد.
// مرجوعی فاکتور (invoiceId) با بهای روز خود فروش برمی‌گردد.
function _rpCosts(book = _costBook(_rpDay)) {
  return (pt, date, invoiceId = null) => (pt ? book.saleCost({ type_id: pt.id, start_date: date, sale_return: !!invoiceId, invoice_id: invoiceId }) : null);
}

function _rpProfit(range) {
  const book = _costBook(_rpDay);
  const costOf = _rpCosts(book);
  const build = has => {
    const priced = [], unpriced = [];
    let later = 0;
    for (const l of _rpSalesLines(has).filter(x => !x.prior)) {
      const unit = costOf(l.pt, l.date, l.invoiceId);
      const base = { ...l, key: l.itemKey, group: l.item, sale: l.amount };
      if (!unit) { unpriced.push({ ...base, text: l.customer }); continue; }
      if (unit.later) later++;
      const cost = Math.round(unit.price * l.qty);
      priced.push({ ...base, cost, unit, amount: l.amount - cost, text: `${l.customer} · ${l.back ? 'مرجوعی' : 'فروش'} ${fmt(Math.abs(l.amount))} · خرید ${fmt(Math.abs(cost))}` });
    }
    return { priced, unpriced, later };
  };
  const sum = (list, key = 'amount') => list.reduce((total, l) => total + l[key], 0);
  const now = build(range.has);
  const sale = sum(now.priced, 'sale'), profit = sum(now.priced), missing = sum(now.unpriced);
  const pct = (part, whole) => fa(whole ? Math.round(part / whole * 100) : 0);
  const groups = _rpGroups(now.priced).map(g => { const sold = sum(g.lines, 'sale'); return { ...g, meta: `فروش ${fmt(sold)} · ${g.amount < 0 ? 'ضرر' : 'سود'} ${pct(Math.abs(g.amount), sold)}٪` }; });
  const losing = groups.filter(g => g.amount < 0).length;
  const sections = [{ title: 'سود هر کالا', groups,
    why: g => _profitWhyHtml(explainProductProfit({ lines: g.lines, book, profit: g.amount }), { unit: _pkgTypeUnitLabel(g.lines[0].pt) || 'عدد' }) }];
  if (now.priced.some(l => l.profileId && l.profileId !== 'default' && l.profileId !== 'single')) {
    const profileGroups = _rpGroups(now.priced.map(l => ({
      ...l, key: l.profileId, group: l.profileLabel, text: `${l.customer} · ${l.item}`,
    }))).map(g => {
      const sold = sum(g.lines, 'sale');
      return { ...g, meta: `فروش ${fmt(sold)} · ${g.amount < 0 ? 'ضرر' : 'سود'} ${pct(Math.abs(g.amount), sold)}٪` };
    });
    sections.push({ title: 'سود بر اساس پروفایل فاکتور', groups: profileGroups });
  }
  if (now.unpriced.length) {
    sections.push({ title: 'قیمت خرید ندارند (مبلغ فروش، نه سود)', total: missing, groups: _rpGroups(now.unpriced).map(g => ({ ...g, meta: `${fa(g.lines.length)} فروش` })) });
  }
  return { id: 'profit', icon: '📈', title: 'سود هر کالا', scope: range.label, value: profit, signed: true, tone: profit < 0 ? 'is-red' : 'is-green',
    sub: now.priced.length ? `${profit < 0 ? 'ضرر، ' : ''}${pct(Math.abs(profit), sale)}٪ از ${fmt(sale)} فروشی که قیمت خرید دارد${losing ? ` · ${fa(losing)} کالا با ضرر` : ''}`
      : missing ? 'برای کالاهای فروخته‌شده قیمت خرید ثبت نشده' : 'در این بازه فروشی ثبت نشده',
    previous: range.before ? sum(build(range.before).priced) : null,
    notes: [`سود = مبلغ فروش منهای ${book.method === 'average' ? 'میانگین موزون خریدها تا' : 'قیمت خرید'} همان زمان. روی عدد سود هر کالا بزن تا ریز محاسبه‌اش را ببینی.`, 'اجاره، حقوق و هزینه‌های دیگر از آن کم نشده؛ برای سود نهایی «سود و زیان» را ببین.',
      now.later ? `${fa(now.later)} فروش پیش از اولین خرید ثبت‌شده بوده و با قیمت همان اولین خرید حساب شده است.` : ''],
    sections };
}

function _rpStock() {
  const tracked = (_db.package_types || []).filter(pt => pt && pt.track_stock === true);
  if (!tracked.length) return null;
  const prices = _stockCostPrices(tracked);
  const summary = _stockSummary(tracked, prices);
  const lastSale = new Map();
  for (const p of _db.packages || []) {
    const pt = p.opening_balance || p.sale_return ? null : _resolvePackageType(p.type_id);
    const day = pt ? _rpDay(p.start_date || p.date_jalali) : null;
    if (day !== null && day <= 0 && day > (lastSale.get(String(pt.id)) ?? -Infinity)) lastSale.set(String(pt.id), day);
  }
  const firstMove = new Map();
  for (const m of _db.stock_moves || []) {
    const day = _rpDay(m?.date_jalali);
    if (day !== null && day < (firstMove.get(String(m.type_id)) ?? Infinity)) firstMove.set(String(m.type_id), day);
  }
  const rows = tracked.map(pt => {
    const id = String(pt.id), qty = _stockQty(pt.stock_qty), price = Number(prices.get(id)?.price) || 0;
    const sold = lastSale.get(id);
    const idle = -(sold ?? firstMove.get(id) ?? 0);
    const unit = pt.unit_label || pt.unit || 'عدد';
    return { key: id, label: pt.label || 'بدون نام', amount: Math.round(Math.max(0, qty) * price), qty, idle, lines: [], status: _stockStatus(pt),
      meta: `موجودی ${fa(qty)} ${unit} · ${price ? `${_costMethod() === 'average' ? 'میانگین خرید' : 'قیمت خرید'} ${fmt(Math.round(price))}` : 'قیمت خرید ندارد'}`,
      idleText: sold === undefined ? `${fa(idle)} روز در انبار، بدون فروش` : `آخرین فروش ${fa(idle)} روز پیش` };
  }).sort((a, b) => b.amount - a.amount);
  const slow = rows.filter(r => r.qty > 0 && r.idle >= 90).map(r => ({ ...r, meta: `${r.idleText} · موجودی ${fa(r.qty)}` }));
  const short = rows.filter(r => r.status === 'out' || r.status === 'low').map(r => ({ ...r, display: r.status === 'out' ? 'ناموجود' : `مانده ${fa(r.qty)}` }));
  const asleep = slow.reduce((total, r) => total + r.amount, 0);
  return { id: 'stock', icon: '📦', title: 'ارزش انبار و کالای کم‌فروش', scope: 'تا امروز', value: summary.value, tone: 'is-accent',
    sub: `${fa(summary.tracked)} کالا${summary.low + summary.out ? ` · ${fa(summary.low + summary.out)} رو به اتمام یا ناموجود` : ''}`,
    chips: asleep ? [['خوابیده در کالای کم‌فروش', asleep]] : [], warnChip: 'خوابیده در کالای کم‌فروش',
    notes: [`ارزش با ${_costMethodLabel()} حساب می‌شود، مثل صفحه انبار.`, summary.priced < summary.tracked ? `${fa(summary.tracked - summary.priced)} کالا قیمت خرید ندارد و در ارزش انبار نیامده.` : ''],
    sections: [{ title: 'کم‌فروش: ۹۰ روز یا بیشتر بدون فروش', groups: slow, flat: true }, { title: 'رو به اتمام و ناموجود', groups: short, flat: true }, { title: 'ارزش هر کالا', groups: rows, flat: true }] };
}

function _rpStaff(range) {
  if (!_teamCan('staff')) return null;
  const people = new Map((_db.staff || []).map(s => [String(s.id), s]));
  const paid = new Map((_db.staff_payments || []).map(p => [String(p.id), p]));
  const payroll = has => (_db.expenses || []).filter(e => e && _rpMain(e) && Number(e.amount) > 0 && (e.source === 'staff_payment' || e.category === 'حقوق و دستمزد') && has(e.date_jalali || ''));
  if (!people.size && !payroll(() => true).length) return null;
  const sum = list => list.reduce((total, e) => total + Number(e.amount), 0);
  const lines = payroll(range.has).map(e => {
    const id = String(paid.get(String(e.staff_payment_id))?.staff_id ?? '');
    const name = _rpName(people.get(id));
    return { key: name ? id : '', group: name || 'بدون نام پرسنل', date: e.date_jalali || '', amount: Number(e.amount), text: e.title || e.description || e.note || 'پرداخت پرسنل' };
  });
  const total = sum(lines);
  const sales = _rpSalesLines(range.has).filter(l => !l.prior).reduce((n, l) => n + l.amount, 0);
  const unpaid = (_db.staff_reminders || []).filter(r => r && !r.done && _rpMain(r)).map(r => {
    const left = _staffReminderSettlement(r).remaining;
    return { key: String(r.staff_id), group: _rpName(people.get(String(r.staff_id))) || 'بدون نام پرسنل', date: r.due_date_jalali || '', amount: left, text: r.title || 'پرداخت پرسنل' };
  }).filter(l => l.amount > 0);
  const count = g => ({ ...g, meta: `${fa(g.lines.length)} پرداخت${total ? ` · ${fa(Math.round(g.amount / total * 100))}٪` : ''}` });
  return { id: 'staff', icon: '👥', title: 'هزینه پرسنل', scope: range.label, value: total, tone: 'is-accent',
    sub: total ? `${sales ? `${fa(Math.round(total / sales * 100))}٪ فروش همین بازه` : `${fa(lines.length)} پرداخت`}` : 'در این بازه پرداختی به پرسنل ثبت نشده',
    previous: range.before ? sum(payroll(range.before)) : null,
    notes: ['پولی است که در این بازه پرداخت شده، نه حقوقی که هنوز بدهکاریم.'],
    sections: [{ title: 'پرداخت‌شده به هر نفر', groups: _rpGroups(lines).map(count) },
      ...(unpaid.length ? [{ title: 'هنوز پرداخت نشده (از یادآورهای حقوق)', groups: _rpGroups(unpaid).map(g => ({ ...g, meta: `سررسید ${fa(DateService.disp(g.lines[0].date))}` })) }] : [])] };
}

// ورود و خروج پول در شش ماه اخیر؛ مستقل از بازه انتخابی
function _rpTrend() {
  const now = DateService.currentMonth();
  const months = [-5, -4, -3, -2, -1, 0].map(step => { const ym = DateService.shiftMonth(now, step); return { ym, label: DateService.monthLabel(ym), name: DateService.monthNames()[ym.m - 1], inn: 0, out: 0 }; });
  const { inside, outside } = _rpCashLines(() => true);
  const put = (list, key) => list.forEach(l => {
    const at = l.date ? DateService.monthOf(l.date) : null;
    const month = at && months.find(m => m.ym.y === at.y && m.ym.m === at.m);
    if (month) month[key] += l.amount;
  });
  put(inside, 'inn'); put(outside, 'out');
  return months;
}

function _rpBuild() {
  const range = _rpRange(_rp);
  _rp.trend = _rpTrend();
  const margin = _canViewFinanceMargin();
  const timed = range ? [_rpSales(range), margin && _rpProfit(range), _rpCash(range), _rpStaff(range)].filter(Boolean) : [];
  const today = [_rpAging(), _rpPayables(), margin && _rpStock()].filter(Boolean);
  return { range, timed, today, list: [...timed, ...today] };
}

function _rpTrendHtml() {
  const months = _rp.trend || [];
  const top = Math.max(...months.map(m => Math.max(m.inn, m.out)), 0);
  if (!top) return '';
  const picked = months[_rp.month] || months[months.length - 1];
  const bar = (kind, n) => `<i class="rp-bar is-${kind}" style="block-size:${n ? Math.max(2, Math.round(n / top * 100)) : 0}%"></i>`;
  const text = m => `${m.label}: ورود ${fmt(m.inn)} · خروج ${fmt(m.out)} · خالص ${_rpMoney(m.inn - m.out, true)}`;
  return `<section class="rp-card rp-trend"><div class="rp-trend-head"><b>ورود و خروج پول، ۶ ماه اخیر</b><span><i class="rp-key is-in"></i> ورود</span><span><i class="rp-key is-out"></i> خروج</span></div>
    <div class="rp-bars">${months.map((m, i) => `<button type="button" class="rp-month${m === picked ? ' is-picked' : ''}" title="${escapeHtml(text(m))}" aria-label="${escapeHtml(text(m))}" aria-pressed="${m === picked}" onclick="_rpPickMonth(${i})"><span class="rp-pair">${bar('in', m.inn)}${bar('out', m.out)}</span><small>${escapeHtml(m.name)}</small></button>`).join('')}</div>
    <p class="rp-trend-read">${escapeHtml(text(picked))} ${escapeHtml(_curLabel())}</p></section>`;
}
function _rpPickMonth(index) { _rp.month = index; _paintReports(); }

const _rpMoney = (n, signed) => `${n < 0 ? '−' : signed && n > 0 ? '+' : ''}${fmt(Math.abs(n))}`;
function _rpDelta(report) {
  if (report.previous == null) return '';
  if (!report.previous || !report.value || report.signed) return `<small>همین مدت در دوره قبل: ${_rpMoney(report.previous, report.signed)}</small>`;
  const pct = Math.round((report.value - report.previous) / Math.abs(report.previous) * 100);
  return `<small class="${pct < 0 ? 'rp-down' : 'rp-up'}">${pct < 0 ? '▼' : '▲'} ${fa(Math.abs(pct))}٪ نسبت به همین مدت در دوره قبل</small>`;
}

function _rpSectionHtml(report, section, index) {
  const id = `${report.id}-${index}`;
  const all = _rp.all.has(id);
  const listed = section.due && _rp.due ? section.due : section.groups;
  const rows = all ? listed : listed.slice(0, 10);
  return `<div class="rp-section"><h4>${escapeHtml(section.title)}${section.total != null ? ` · ${fmt(section.total)}` : ''}</h4>
    ${section.due ? `<div class="staff-guide-tabs">${[[false, 'همه', section.groups], [true, '📌 نیاز به پیگیری', section.due]].map(([on, label, list]) =>
      `<button type="button" class="btn btn-sm ${_rp.due === on ? 'btn-primary' : 'btn-ghost'}" aria-pressed="${_rp.due === on}" onclick="_rpDueOnly(${on})">${label} (${fa(list.length)})</button>`).join('')}</div>` : ''}
    ${rows.length ? rows.map((g, i) => {
      const key = `${id}-${section.due ? Number(g.studentId) : i}`;
      const open = _rp.rows.has(key);
      const head = `<span class="sup-cat-mini-text"><b>${escapeHtml(g.label)}</b>${g.meta ? `<small>${escapeHtml(g.meta)}</small>` : ''}${g.follow ? `<small class="${g.follow.late ? 'rp-down' : ''}">${escapeHtml(g.follow.text)}</small>` : ''}</span>${section.why ? '' : `<span class="sup-cat-mini-price${g.amount < 0 ? ' rp-down' : ''}">${g.display || _rpMoney(g.amount)}</span>`}`;
      if (section.flat) return `<div class="sup-mini-row"><div class="sup-cat-toggle rp-flat">${head}</div></div>`;
      const why = !!section.why && _rp.why.has(key);
      return `<div class="sup-mini-row${section.why ? ' rp-profit' : ''}"><button type="button" class="sup-cat-toggle" aria-expanded="${open}" onclick="_rpToggle('rows','${key}')">${head}<span class="sup-cat-mini-arrow" aria-hidden="true">▾</span></button>
        ${section.why ? _profitNumHtml(_rpMoney(g.amount), { open: why, bad: g.amount < 0, action: `_rpToggle('why','${key}')` }) : ''}${why ? section.why(g) : ''}
        ${open ? `<div class="sup-mini-body">${g.lines.slice(0, 30).map(l => `<div class="rp-line"><span>${escapeHtml([l.date ? fa(DateService.disp(l.date)) : 'بدون تاریخ', l.text, l.days > 0 ? `${fa(l.days)} روز گذشته` : ''].filter(Boolean).join(' · '))}</span><b>${_rpMoney(l.amount)}</b></div>`).join('')}
          ${g.lines.length > 30 ? `<small>و ${fa(g.lines.length - 30)} مورد دیگر؛ همه در فایل اکسل هست.</small>` : ''}
          ${g.follow?.last ? `<small>آخرین ارتباط: ${escapeHtml(g.follow.last)}</small>` : ''}
          ${g.studentId != null ? `<div class="rp-actions">${g.follow ? _rpActionsHtml(Number(g.studentId)) : ''}<button type="button" class="btn btn-ghost btn-sm" onclick="openStudentTransactions(${Number(g.studentId)})">📑 حساب مشتری</button></div>` : ''}</div>` : ''}</div>`;
    }).join('') : `<p class="staff-guide-hint">${section.due && _rp.due ? 'کسی نیاز به پیگیری ندارد ✓' : 'موردی نیست.'}</p>`}
    ${section.due && _rp.due ? '<p class="staff-guide-hint">کسی که قرارش رسیده یا گذشته، یا بدهی سررسیدشده دارد و بیش از ۷ روز است پیگیری نشده.</p>' : ''}
    ${listed.length > 10 ? `<button type="button" class="btn btn-ghost btn-sm" onclick="_rpToggle('all','${id}')">${all ? 'کوتاه کردن ▴' : `نمایش همه (${fa(listed.length)}) ▾`}</button>` : ''}</div>`;
}

function _rpCardHtml(report) {
  const open = _rp.open.has(report.id);
  return `<section class="rp-card${open ? ' is-open' : ''}"><button type="button" class="rp-head" aria-expanded="${open}" onclick="_rpToggle('open','${report.id}')">
      <span class="rp-title"><b>${report.icon} ${escapeHtml(report.title)}</b> <small>${escapeHtml(report.scope)}</small></span>
      <span class="rp-value ${report.tone}">${_rpMoney(report.value, report.signed)} <small>${escapeHtml(_curLabel())}</small></span>
      <span class="rp-sub">${escapeHtml(report.sub)}${_rpDelta(report)}</span><span class="sup-cat-mini-arrow" aria-hidden="true">${open ? '▴' : '▾'}</span></button>
    ${report.chips?.length ? `<div class="rp-chips">${report.chips.map(([label, n]) => `<span class="${label === report.warnChip ? 'is-warn' : ''}">${label}: <b>${fmt(n)}</b></span>`).join('')}</div>` : ''}
    ${open ? `<div class="rp-body">
      <div class="staff-guide-tabs">${report.switcher ? [['item', 'کالا و خدمت'], ['customer', 'مشتری']].map(([key, label]) => `<button type="button" class="btn btn-sm ${_rp.salesBy === key ? 'btn-primary' : 'btn-ghost'}" onclick="_rpSalesBy('${key}')">${label}</button>`).join('') : ''}
        <button type="button" class="btn btn-ghost btn-sm" onclick="exportReport('${report.id}')">⬇ اکسل</button><button type="button" class="btn btn-ghost btn-sm" onclick="printReport('${report.id}')">🖨 چاپ / PDF</button></div>
      ${report.sections.map((section, i) => _rpSectionHtml(report, section, i)).join('')}
      ${report.notes.filter(Boolean).map(note => `<p class="staff-guide-hint">${escapeHtml(note)}</p>`).join('')}</div>` : ''}</section>`;
}

function _paintReports() {
  if (currentPage !== 'reports') return;
  const built = _rp.models;
  const cards = list => `<div class="rp-grid">${list.map(_rpCardHtml).join('')}</div>`;
  setContent(`<div class="rp-page">${_rp.note ? `<div class="rp-note" role="status">${escapeHtml(_rp.note)}${_rp.stale ? ' <button type="button" class="btn btn-ghost btn-sm" onclick="renderReports()">تلاش دوباره</button>' : ''}</div>` : ''}
    ${_rpTrendHtml()}
    <h3 class="rp-group">در بازه انتخابی${built.range ? ` <small>${escapeHtml(built.range.label)}</small>` : ''}</h3>
    <div class="chip-bar" role="group" aria-label="بازه گزارش‌ها">${RP_PERIODS.map(([key, label]) =>
      `<button type="button" class="chip${_rp.period === key ? ' active' : ''}" aria-pressed="${_rp.period === key}" onclick="setReportPeriod('${key}')">${label}</button>`).join('')}</div>
    ${_rp.period === 'custom' ? `<div class="form-grid rp-custom"><div class="form-group">${calendarDateFieldHtml('rp-from', _rp.from, 'از تاریخ', false)}</div>
      <div class="form-group">${calendarDateFieldHtml('rp-to', _rp.to, 'تا تاریخ')}</div>
      <button type="button" class="btn btn-primary btn-sm" onclick="applyReportRange()">نمایش</button></div>` : ''}
    ${built.range ? cards(built.timed) : '<div class="empty">تاریخ شروع و پایان را انتخاب کن.</div>'}
    <h3 class="rp-group">وضعیت امروز</h3>${cards(built.today)}
    <div class="rp-exports">${built.range ? '<button type="button" class="btn btn-primary btn-sm" onclick="exportAccountantPackage()">📦 بسته اکسل حسابدار</button>' : ''}
      <button type="button" class="btn btn-ghost btn-sm" onclick="exportReport()">⬇ همه گزارش‌ها در یک اکسل</button></div>
    <p class="staff-guide-hint">بسته حسابدار ریز فروش (با تخفیف و مالیات)، دریافت، هزینه، خرید، چک و مانده‌ها را برای بازه انتخابی دارد و پایین برگه‌های اصلی جمع کل می‌آید.</p></div>`);
  if (_rp.period === 'custom') initDatePickers();
}

async function renderReports() {
  updatePageTitle();
  updateTopbarActions('');
  const workspace = window._activeDBKey;
  // با هر تغییر تازه روی سرور، داده دوباره گرفته می‌شود؛ گزارش قبلی همان حساب تا آن موقع روی صفحه می‌ماند.
  const kept = _rp.models && _rp.workspace === workspace && _teamCan('dashboard');
  if (!_cashForecastReady()) {
    if (kept) { _rp.note = 'در حال به‌روزرسانی عددها…'; _rp.stale = false; _paintReports(); }
    // جمع ناقص نشان داده نمی‌شود: تا همه داده مالی نرسیده، گزارشی نیست.
    else setContent(`<div class="rp-page" role="status" aria-label="در حال بارگیری"><p class="staff-guide-hint">در حال جمع‌کردن داده‌های مالی… بار اول کمی طول می‌کشد.</p><div class="rp-grid">${'<div class="rp-card rp-wait"></div>'.repeat(4)}</div></div>`);
    try {
      await _ensureDocumentParts([..._CASH_FORECAST_DOCUMENT_PARTS, 'account_transfers', 'package_types', 'stock_moves']);
      await _ensureCompleteBusinessParts(_DASHBOARD_PARTS);
      // اگر وسط بارگیری چیزی روی سرور عوض شد، یک بار دیگر کامل می‌شود.
      if (!_cashForecastReady()) await _ensureCompleteBusinessParts(_DASHBOARD_PARTS);
    } catch (e) {}
    if (currentPage !== 'reports' || workspace !== window._activeDBKey) return;
    if (!_cashForecastReady()) {
      if (kept) { _rp.note = 'داده تازه نرسید؛ این عددها از به‌روزرسانی قبلی است.'; _rp.stale = true; _paintReports(); return; }
      setContent('<div class="empty">همه داده‌های مالی هنوز نرسیده است. اینترنت را بررسی کن.<div style="margin-block-start:12px"><button type="button" class="btn btn-ghost" onclick="renderReports()">تلاش دوباره</button></div></div>');
      return;
    }
  }
  _rp.note = '';
  _rp.stale = false;
  _rp.workspace = workspace;
  _rp.models = _rpBuild();
  _paintReports();
}

// ── پیگیری بدهی از داخل گزارش ──
const _rpCanContact = () => _teamCanWriteOwnerStudents();
const _rpCanPromise = () => !_teamAccessSession() || ['payments', 'families', 'reminders'].some(key => _teamPerm(key));
function _rpActionsHtml(id) {
  return (_rpCanContact() ? `<button type="button" class="btn btn-primary btn-sm" onclick="openDebtMessage(${id})">💬 پیام یادآوری</button>` : '') +
    (_rpCanContact() || _rpCanPromise() ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openDebtFollowup(${id})">🤝 تماس و قرار پرداخت</button>` : '');
}
const _rpDebtor = id => _rp.models?.list.find(r => r.id === 'aging')?.sections[0].groups.find(g => String(g.studentId) === String(id)) || null;

function _rpDebtText(g) {
  const promise = g.follow.promise;
  const day = promise ? _rpDay(promise.due_date_jalali) : null;
  const money = n => `${fmt(n)} ${_curLabel()}`;
  const promised = promise ? Math.min(typeof _liveReminderBalances === 'function' ? _liveReminderBalances().get(String(promise.id))?.remaining ?? promise.amount : promise.amount, g.amount) : 0;
  const body = promise && day !== null && promised > 0
    ? day < 0 ? `طبق قرارمان، پرداخت ${money(promised)} برای ${fa(DateService.disp(promise.due_date_jalali))} بود و هنوز ثبت نشده است.`
      : `یادآوری دوستانه: قرار پرداخت ${money(promised)}، ${day === 0 ? 'امروز' : fa(DateService.disp(promise.due_date_jalali))} است.`
    : `یادآوری دوستانه: مانده حساب شما ${money(g.amount)} است${g.oldest > 30 && Number.isFinite(g.oldest) ? ` و قدیمی‌ترین بخش آن مربوط به ${fa(g.oldest)} روز پیش است` : ''}.`;
  const sign = String(META.appTitle || '').trim();
  return `سلام ${g.label} عزیز، وقتتان بخیر.\n${body}\nاگر پرداخت کرده‌اید، لطفاً رسیدش را بفرستید؛ وگرنه بفرمایید چه روزی برایتان ممکن است.` +
    (sign && !['TeamPulse', 'میزکار جدید', 'تیم‌پالس'].includes(sign) ? `\n${sign}` : '');
}
function openDebtMessage(id) {
  const g = _rpDebtor(id);
  if (g && _rpCanContact()) openCustomerMessageModal(id, 'debt_reminder', _rpDebtText(g));
}

function openDebtFollowup(id) {
  const g = _rpDebtor(id);
  if (!g) return;
  const promise = _rpPromiseOf(id);
  openModal(`🤝 پیگیری ${escapeHtml(g.label)}`, `<p class="staff-guide-hint">مانده بدهی: ${fmt(g.amount)} ${escapeHtml(_curLabel())}</p>
    ${_rpCanContact() ? `<div class="form-group"><label class="form-label" for="rp-result">نتیجه تماس</label>
      <div class="archive-followup-chips">${['قول پرداخت داد', 'پاسخ نداد', 'گفت پرداخت کرده', 'مهلت خواست'].map(text => `<button type="button" class="btn btn-ghost btn-sm" onclick="_tpSetInputValue('rp-result','${text}')">${text}</button>`).join('')}</div>
      <input class="form-input" id="rp-result" maxlength="120" placeholder="مثلاً: گفت آخر هفته واریز می‌کند"></div>` : ''}
    ${_rpCanPromise() ? `<div class="form-grid rp-promise"><div class="form-group">${calendarDateFieldHtml('rp-promise-date', promise?.due_date_jalali || '', 'روز قرار پرداخت، اختیاری', false)}</div>
      <div class="form-group"><label class="form-label" for="rp-promise-amount">مبلغ قرار (${escapeHtml(_curLabel())})</label><input class="form-input amount-input" id="rp-promise-amount" type="text" inputmode="decimal" data-num min="0" value="${Number(promise?.amount) || g.amount}"></div></div>
      <p class="staff-guide-hint">روز قرار، یادآوری می‌آید. با ثبت دریافت همین مبلغ، قرار خودکار بسته می‌شود.</p>` : ''}`, [
    { label: 'ذخیره', cls: 'btn-primary', action: `saveDebtFollowup(${Number(id)})` },
    ...(promise && _rpCanPromise() ? [{ label: 'لغو قرار', cls: 'btn-ghost', action: `cancelDebtPromise(${Number(id)})` }] : []),
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}
function _rpAddContact(id, result, note) {
  const student = (_db.students || []).find(s => String(s.id) === String(id));
  if (!student || !_rpCanContact()) return;
  const at = new Date().toISOString();
  student.contact_history = [{ type: 'call', result, note, at, actor: _teamEmail() }, ...(Array.isArray(student.contact_history) ? student.contact_history : [])];
  student.last_activity_at = at;
  student.updated_at = at;
  _queueStudentRow(student);
  _save(true, { urgent: true });
}
async function saveDebtFollowup(id) {
  const g = _rpDebtor(id);
  if (!g) return;
  const existing = _rpPromiseOf(id);
  const typed = String(document.getElementById('rp-result')?.value || '').trim();
  const date = _rpCanPromise() ? _forecastDate(readCalendarDateField('rp-promise-date')) : '';
  const amount = date ? _expenseAmountValue(document.getElementById('rp-promise-amount')?.value) : 0;
  const changed = !!date && (!existing || existing.due_date_jalali !== date || Number(existing.amount) !== amount);
  if (!typed && !changed) { showToast('نتیجه تماس یا روز قرار را وارد کن', 'error'); return; }
  if (changed) {
    if (_daysUntil(date) < 0) { showToast('روز قرار نباید گذشته باشد', 'error'); return; }
    if (!(amount > 0) || amount > g.amount) { showToast(`مبلغ قرار باید بین ۱ و ${fmt(g.amount)} باشد`, 'error'); return; }
    if (existing) await window.api.reminders.update({ id: existing.id, patch: { due_date_jalali: date, amount, notified_levels: [], promised_at: new Date().toISOString() } });
    else await window.api.reminders.add({ student_id: Number(id), source: 'payment_promise', title: 'قرار پرداخت', due_date: date, amount });
  }
  _rpAddContact(id, typed || 'قول پرداخت داد', changed ? `قرار پرداخت ${fmt(amount)} ${_curLabel()} برای ${DateService.disp(date)}` : '');
  closeModal();
  showToast(changed ? 'پیگیری و قرار پرداخت ثبت شد ✓' : 'پیگیری ثبت شد ✓', 'success');
  _rpRepaint();
}
async function cancelDebtPromise(id) {
  const promise = _rpPromiseOf(id);
  if (!promise || !await tpConfirm('این قرار پرداخت لغو شود؟')) return;
  void window.api.reminders.delete(promise.id); // همین‌جا حذف می‌شود؛ منتظر رسیدن به سرور نمی‌مانیم
  _rpAddContact(id, 'قرار پرداخت لغو شد', '');
  closeModal();
  showToast('قرار لغو شد', 'success');
  _rpRepaint();
}
// بعد از ثبت روی همین دستگاه، بدون بارگیری دوباره
function _rpRepaint() {
  if (currentPage !== 'reports' || !_rp.models) return;
  _rp.models = _rpBuild();
  _paintReports();
}
function _rpDueOnly(on) {
  _rp.due = on;
  _rp.all.delete('aging-0');
  _paintReports();
}

function _rpToggle(kind, key) {
  if (!_rp[kind].delete(key)) _rp[kind].add(key);
  _paintReports();
}
function setReportPeriod(period) {
  _rp.period = period;
  _rp.rows.clear();
  _rp.why.clear();
  _rp.models = _rpBuild();
  _paintReports();
}
function applyReportRange() {
  _rp.from = readCalendarDateField('rp-from');
  _rp.to = readCalendarDateField('rp-to');
  if (!_rpRange(_rp)) { showToast('تاریخ پایان باید بعد از تاریخ شروع باشد', 'error'); return; }
  setReportPeriod('custom');
}
function _rpSalesBy(by) {
  _rp.salesBy = by;
  _rp.rows.clear();
  _rp.models = _rpBuild();
  _paintReports();
}

function _rpSheetRows(report) {
  const summary = [[report.title, report.scope], ['جمع', report.value, _curLabel()], [], ['بخش', 'عنوان', 'مبلغ', 'توضیح']];
  const lines = [['بخش', 'عنوان', 'تاریخ', 'شرح', 'مبلغ', ...(report.id === 'aging' ? ['روز گذشته'] : [])]];
  for (const section of report.sections) for (const g of section.groups) {
    summary.push([section.title, g.label, g.amount, [g.display, g.meta, g.follow?.text].filter(Boolean).join(' · ')]);
    for (const l of g.lines) lines.push([section.title, g.label, l.date ? DateService.disp(l.date) : '', l.text || '', l.amount, ...(report.id === 'aging' ? [l.days ?? ''] : [])]);
  }
  return { summary, lines };
}
async function exportReport(id) {
  const names = { aging: 'بدهکاران', sales: 'فروش', cash: 'دریافت و پرداخت', payables: 'بدهی ما و چک‌ها', profit: 'سود کالا', stock: 'انبار', staff: 'پرسنل' };
  const reports = (_rp.models?.list || []).filter(r => !id || r.id === id);
  if (!reports.length) return;
  await _rpWriteBook(reports.flatMap(report => {
    const { summary, lines } = _rpSheetRows(report);
    return [[names[report.id], summary], ...(lines.length > 1 ? [[`${names[report.id]} - ریز`, lines]] : [])];
  }), `گزارش-${id ? names[id].replace(/\s/g, '-') : 'مالی'}.xlsx`);
}
// شماره پیگیری یا ارجاع بانکی: خانه خودش، چک، یا «پیگیری: …» که فرم دریافت و رسیدخوان در یادداشت می‌نویسند.
function _rpTracking(row) {
  const text = [row.note, row.description, row.title, row.method, row.payment_method].filter(Boolean).join(' · ');
  const found = row.tracking || row.cheque?.tracking || (text.match(/پیگیری:\s*([^·\n)]+)/) || text.match(/پیگیری\s+([0-9۰-۹٠-٩]{4,})(?![0-9۰-۹٠-٩/])/) || [])[1];
  return _fpNormalizeDigits(found);
}
// یک برگه با ردیف «جمع کل» برای هر ارز. ردیف خالی پیش از جمع می‌ماند تا فیلتر و واردکردن فایل، جمع را یک سند حساب نکند.
function _rpSheet(title, columns, rows) {
  const sums = new Map();
  const at = columns.findIndex(([name]) => name === 'ارز');
  for (const row of rows) {
    const key = row[at];
    if (!sums.has(key)) sums.set(key, { count: 0, cells: columns.map(() => 0) });
    const entry = sums.get(key);
    entry.count++;
    columns.forEach(([, sum], i) => { if (sum) entry.cells[i] += Number(row[i]) || 0; });
  }
  const totals = [...sums].map(([currency, { count, cells }]) => columns.map(([, sum], i) =>
    i === 0 ? 'جمع کل' : i === 1 ? `${count} ردیف` : i === at ? currency : sum ? Math.round(cells[i] * 1000) / 1000 : ''));
  return [title, [columns.map(([name]) => name), ...rows, ...(totals.length ? [[], ...totals] : [])]];
}
// ریز داده برای حسابدار، با همه ارزها و ستون ارز جدا. جمع‌های برگه «خلاصه» فقط ارز اصلی است.
function _rpAccountantSheets({ range, list }) {
  const main = _mainCurrency();
  const students = new Map((_db.students || []).map(s => [String(s.id), s]));
  const accounts = new Map((_db.financial_accounts || []).map(a => [String(a.id), a.name || 'حساب']));
  const invoices = new Map((_db.invoices || []).map(inv => [String(inv.id), inv]));
  const who = id => _rpName(students.get(String(id ?? '')));
  // کدِ زمان صدور روی خود فاکتور هست؛ وگرنه پرونده طرف حساب.
  const ids = (id, invoice) => { const own = customerTaxIds(students.get(String(id ?? '')));
    return [invoice?.customer_national_id || own.national_id, invoice?.customer_economic_code || own.economic_code]; };
  const account = id => accounts.get(String(id ?? '')) || '';
  const date = value => (value ? _fpNormalizeDigits(DateService.disp(value)) : ''); // رقم لاتین، تا نرم‌افزار حسابداری تاریخ را بخواند
  const inRange = (rows, field) => (rows || []).filter(r => r && range.has(field(r) || '')).sort((a, b) => _jalaliKey(field(a)) - _jalaliKey(field(b)));
  const saleDate = p => p.start_date || p.date_jalali, paidDate = p => p.date_jalali || p.date, day = r => r.date_jalali;
  const chequeText = c => (c ? CHEQUE_STATUS[Number(c.status) || 0] || '' : '');
  const sales = inRange(_db.packages, saleDate).filter(p => p.sale_return || Number(p.total_amount || 0) + Number(p.initial_cost || 0) > 0);
  const purchases = inRange(_db.purchases, day).filter(p => p.status !== 'cancelled');
  const cheques = [...(_db.payments || []).filter(p => p?.cheque).map(p => ['دریافتی', 'RCPT-', p.student_id, p]),
    ...(_db.expenses || []).filter(e => e?.cheque).map(e => ['پرداختی', 'EXP-', e.supplier_id, e])]
    .filter(([, , , r]) => Number(r.cheque.status) === 0 || range.has(r.cheque.due || '') || range.has(paidDate(r) || ''));
  const report = id => list.find(r => r.id === id);
  const cash = _rpCashLines(range.has), total = rows => rows.reduce((n, r) => n + Number(r.amount || 0), 0);
  const refunds = cash.outside.filter(l => l.refund), spent = cash.outside.filter(l => !l.refund);
  const saleLines = _rpSalesLines(range.has), prior = saleLines.filter(l => l.prior);
  const tax = saleLines.reduce((n, l) => n + (l.tax || 0), 0);
  // خالص = فروش پس از همه تخفیف‌ها و بدون مالیات. تخفیف فقط روی فاکتور ثبت می‌شود و از قلم همان فاکتور خوانده می‌شود.
  const saleRow = p => {
    const invoice = invoices.get(String(p.invoice_id ?? ''));
    const line = p.sale_return ? null : invoice?.lines?.[(invoice.package_ids || []).findIndex(id => String(id) === String(p.id))];
    const amount = Number(p.total_amount || 0), vat = Number(p.tax_amount || 0);
    const net = p.opening_balance ? 0 : amount - vat;
    const discount = line ? Number(line.discount || 0) + Number(line.invoice_discount || 0) : 0;
    return [`SALE-${p.id}`, date(saleDate(p)), p.invoice_number ?? '', who(p.student_id), ...ids(p.student_id, invoice),
      p.opening_balance ? RP_PRIOR : p.sale_return ? p.type_label : _resolvePackageType(p.type_id)?.label || p.type_label || '', _packageQuantity(p),
      net + discount, discount, net, p.opening_balance ? 0 : vat, p.opening_balance ? 0 : amount,
      Number(p.initial_cost || 0) + (p.opening_balance ? amount : 0), p.currency || main, date(p.payment_due_date),
      invoice?.tax_exempt || p.tax_exempt || line?.tax_exempt ? 'معاف' : invoice?.tax_rate || vat ? 'مشمول' : ''];
  };
  const PARTY_IDS = [['کد ملی / شناسه ملی'], ['کد اقتصادی']];
  const chequeRows = kind => cheques.filter(([name]) => name === kind).map(([, prefix, party, r]) => [prefix + r.id, kind, who(party), ...ids(party),
    Number(r.cheque.amount ?? r.amount ?? 0), r.currency || main, r.cheque.sayad_id || '', date(r.cheque.due), chequeText(r.cheque),
    (r.cheque?.handed_off || r.cheque_handoff) ? 'واگذارشده' : '']);
  const chequeColumns = [['شناسه سند'], ['نوع'], ['طرف حساب'], ...PARTY_IDS, ['مبلغ', 1], ['ارز'], ['شناسه صیادی'], ['سررسید'], ['وضعیت'], ['واگذاری']];
  // جمع چک دریافتی و پرداختی با هم معنی ندارد؛ هر کدام جمع خودش را دارد.
  const [incoming, outgoing] = ['دریافتی', 'پرداختی'].map(kind => _rpSheet(kind, chequeColumns, chequeRows(kind))[1].slice(1));
  const chequeTotals = (rows, kind) => rows.filter(row => row[0] === 'جمع کل').map(row => [`جمع کل ${kind}`, ...row.slice(1)]);
  const chequeLines = rows => rows.filter(row => row.length && row[0] !== 'جمع کل');
  const chequeSums = [...chequeTotals(incoming, 'دریافتی'), ...chequeTotals(outgoing, 'پرداختی')];
  return [
    ['خلاصه', [['بازه', range.label], ['تاریخ تهیه', DateService.disp(_formatJalali(..._todayJalali()))], ['ارز جمع‌ها', main], [],
      ['شرح', 'مبلغ'], ['فروش', report('sales').value], ...(tax ? [['مالیات بر ارزش افزوده فروش', tax], ['فروش با مالیات', report('sales').value + tax]] : []),
      [RP_PRIOR, total(prior)], ['دریافت‌شده (بدون چک وصول‌نشده)', total(cash.inside)], ...(refunds.length ? [['عودت وجه به مشتری', total(refunds)]] : []), ['هزینه و پرداخت', total(spent)],
      ..._rpGroups(spent).map(g => [`— ${g.label}`, g.amount]), ['خالص دریافت و پرداخت', report('cash').value],
      ['بدهی مشتری‌ها تا امروز', report('aging').value], ['بدهی ما به تأمین‌کنندگان تا امروز', _suppliersForFinance({ includeArchived: true }).reduce((n, s) => n + Math.max(0, s.balance), 0)],
      [], ['کنترل: جمع «مبلغ خالص» در برگه فروش = «فروش» همین برگه. جمع برگه دریافت = دریافت‌شده منهای عودت وجه.'],
      ['شناسه سند در هر بار خروجی همان است؛ اگر سندی را قبلاً ثبت کرده‌اید، از روی آن تکراری را پیدا کنید.'],
      ['این فایل ریز ثبت‌های تیم‌پالس است و جای دفتر رسمی یا اظهارنامه را نمی‌گیرد.']]],
    _rpSheet('فروش', [['شناسه سند'], ['تاریخ'], ['شماره فاکتور'], ['مشتری'], ...PARTY_IDS, ['کالا یا خدمت'], ['تعداد'], ['مبلغ پیش از تخفیف', 1], ['تخفیف', 1],
      ['مبلغ خالص', 1], ['مالیات بر ارزش افزوده', 1], ['جمع کل با مالیات', 1], ['بدهی قبلی', 1], ['ارز'], ['سررسید'], ['وضعیت مالیاتی']], sales.map(saleRow)),
    _rpSheet('دریافت', [['شناسه سند'], ['تاریخ'], ['مشتری'], ...PARTY_IDS, ['مبلغ', 1], ['ارز'], ['روش'], ['حساب'], ['شماره پیگیری'], ['وضعیت چک'], ['یادداشت']],
      inRange(_db.payments, paidDate).map(p => [`RCPT-${p.id}`, date(paidDate(p)), who(p.student_id), ...ids(p.student_id), Number(p.amount || 0), p.currency || main,
        p.method || p.payment_method || '', account(p.account_id), _rpTracking(p), chequeText(p.cheque), p.note || ''])),
    _rpSheet('هزینه و پرداخت', [['شناسه سند'], ['تاریخ'], ['دسته'], ['شرح'], ['طرف حساب'], ...PARTY_IDS, ['مبلغ', 1], ['ارز'], ['روش'], ['حساب'], ['شماره پیگیری'], ['وضعیت چک']],
      inRange(_db.expenses, day).map(e => [`EXP-${e.id}`, date(day(e)), e.category || 'سایر', e.title || e.description || e.note || '', who(e.supplier_id), ...ids(e.supplier_id),
        Number(e.amount || 0), e.currency || main, e.payment_method || '', account(e.account_id), _rpTracking(e), chequeText(e.cheque)])),
    _rpSheet('خرید', [['شناسه سند'], ['تاریخ'], ['تأمین‌کننده'], ...PARTY_IDS, ['شماره فاکتور فروشنده'], ['کالا'], ['تعداد'], ['واحد'], ['قیمت واحد'], ['مبلغ', 1], ['ارز'], ['سررسید']],
      purchases.flatMap(p => { const items = (p.items || []).filter(i => Number(i?.qty) * Number(i?.unit_price) > 0);
        const row = (n, name, qty, unit, price, amount) => [`BUY-${p.id}${n ? `-${n}` : ''}`, date(day(p)), who(p.supplier_id), ...ids(p.supplier_id), p.invoice_no || '', name, qty, unit, price, amount, p.currency || main, date(p.due_date_jalali || p.due_date)];
        return items.length ? items.map((i, n) => row(n + 1, i.name || '', Number(i.qty), i.unit || '', Number(i.unit_price), Number(i.qty) * Number(i.unit_price)))
          : [row(0, p.opening_balance ? 'مانده اول دوره' : p.title || p.note || 'خرید', '', '', '', _supplierPurchaseTotal(p))]; })),
    ['چک‌ها', [chequeColumns.map(([name]) => name), ...chequeLines(incoming), ...chequeLines(outgoing), ...(chequeSums.length ? [[], ...chequeSums] : [])]],
    ['مانده مشتری‌ها', [['مشتری', 'تلفن', 'مانده تا امروز (منفی = بستانکار)', 'ارز'],
      ..._studentsForFinance().flatMap(s => [...(s.balance ? [[_rpName(s), s.phone || '', s.balance, main]] : []), ...(s.fxBooks || []).filter(b => Number(b.balance)).map(b => [_rpName(s), s.phone || '', Number(b.balance), b.currency || ''])])]],
    ['مانده تأمین‌کنندگان', [['تأمین‌کننده', 'مانده تا امروز (مثبت = بدهی ما)', 'ارز'], ..._suppliersForFinance({ includeArchived: true }).filter(s => s.balance).map(s => [_rpName(s), s.balance, main])]],
    ['حساب‌ها', [['حساب', 'مانده امروز', 'ارز'], ...(_db.financial_accounts || []).map(a => [a.name || 'حساب', _financialAccountBalance(a), a.currency || main])]],
    ['انتقال بین حساب‌ها', [['شناسه سند', 'تاریخ', 'از', 'به', 'مبلغ', 'شرح'], ...inRange(_db.account_transfers, day).map(t => [`TRF-${t.id}`, date(day(t)), account(t.from_account_id), account(t.to_account_id), Number(t.amount || 0), t.note || ''])]],
  ];
}
async function _rpWriteBook(sheets, name) {
  try {
    const X = await loadXlsxLibrary();
    const book = X.utils.book_new();
    for (const [title, rows] of sheets) {
      const sheet = X.utils.aoa_to_sheet(rows);
      const widths = [24, 26, 22, 28, 18, 18, 18, 16, 16];
      sheet['!cols'] = Array.from({ length: Math.max(widths.length, ...rows.map(row => row.length)) }, (_, i) => ({ wch: widths[i] || 20 }));
      X.utils.book_append_sheet(book, sheet, title);
    }
    book.Workbook = { Views: [{ RTL: true }] };
    X.writeFile(book, name, { compression: true });
  } catch (e) { showToast('فایل اکسل ساخته نشد. اینترنت را بررسی کن و دوباره بزن.', 'error'); }
}
async function exportAccountantPackage() {
  if (!_rp.models?.range) return;
  // تخفیف و کد خریدار از خود فاکتور می‌آید؛ تا همه فاکتورها نرسیده، فایل ناقص ساخته نمی‌شود.
  if ((_db.packages || []).some(p => p?.invoice_id)) {
    try { await _ensureCompleteBusinessParts(['invoices']); } catch (e) {}
    if (_sbUser && !_businessPartCompleteAndFresh('invoices')) { showToast('همه فاکتورها هنوز نرسیده است. اینترنت را بررسی کن و دوباره بزن.', 'error'); return; }
  }
  await _rpWriteBook(_rpAccountantSheets(_rp.models), `بسته-حسابدار-${_rp.models.range.label.replace(/[\s/]+/g, '-')}.xlsx`);
}
function printReport(id) {
  const report = _rp.models?.list.find(r => r.id === id);
  if (!report) return;
  const win = window.open('', '_blank', 'width=860,height=900');
  if (!win) { showToast('پنجره چاپ باز نشد؛ اجازه باز شدن پنجره را بده', 'error'); return; }
  const sections = report.sections.map(section => `<h2>${escapeHtml(section.title)}</h2><table><tr><th>عنوان</th><th>توضیح</th><th>مبلغ</th></tr>${section.groups.map(g =>
    `<tr><td>${escapeHtml(g.label)}</td><td>${escapeHtml([g.meta, g.follow?.text].filter(Boolean).join(' · '))}</td><td>${g.display || _rpMoney(g.amount)}</td></tr>`).join('') || '<tr><td colspan="3">موردی نیست</td></tr>'}</table>`).join('');
  win.document.write(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${escapeHtml(report.title)}</title><style>
    body{font-family:Vazirmatn,Tahoma,sans-serif;padding:24px;color:#111;line-height:1.8;font-size:13px}h1{font-size:19px;margin:0}h2{font-size:14px;margin:18px 0 6px}
    table{width:100%;border-collapse:collapse}th,td{border:1px solid #ddd;padding:6px 10px;text-align:right}th{background:#f5f5f7}@page{size:A4;margin:14mm}
  </style></head><body><h1>${escapeHtml(report.title)} — ${escapeHtml(_db?.meta?.appTitle || 'تیم‌پالس')}</h1>
    <div>${escapeHtml(report.scope)} · تاریخ صدور: ${escapeHtml(DateService.disp(_formatJalali(..._todayJalali())))}</div>
    <p><b>${_rpMoney(report.value, report.signed)} ${escapeHtml(_curLabel())}</b> · ${escapeHtml(report.sub)}</p>${sections}
    ${report.notes.filter(Boolean).map(note => `<p>${escapeHtml(note)}</p>`).join('')}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => { try { win.print(); } catch (e) {} }, 400);
}

function copyProfitLossSummary() {
  const rep = window._lastProfitLossReport || _computeProfitLossReport(window._plPeriod || 'this_month');
  const cur = _curLabel();
  const lines = [
    `📊 گزارش سود و زیان (${rep.periodLabel})`,
    `• درآمد نقدی: ${_plMoney(rep.cashReceived)} ${cur} (${fa(rep.receiptsCount)} دریافت${rep.refunds > 0 ? ` · پس از کسر ${fmt(rep.refunds)} عودت وجه` : ''})`,
    `• فروش ثبت‌شده: ${fmt(rep.bookedSales)} ${cur}`,
    `• جمع کل هزینه‌ها: ${fmt(rep.totalExpenses)} ${cur} (حقوق: ${fmt(rep.payrollExpenses)} · عملیاتی: ${fmt(rep.operatingExpenses)})`,
    `• سود/زیان خالص نقدی: ${rep.cashNetProfit >= 0 ? '+' : '−'}${fmt(Math.abs(rep.cashNetProfit))} ${cur} (حاشیه سود: ${fa(rep.cashMargin)}٪)`,
  ];
  const txt = lines.join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => showToast('خلاصه سود و زیان کپی شد ✓', 'success')).catch(() => showToast('کپی انجام نشد', 'error'));
  } else {
    showToast('مرورگر امکان کپی مستقیم ندارد', 'error');
  }
}
function openFinancialAccountForm(id=null) {
  const a=id==null?{}:(_db.financial_accounts||[]).find(a=>String(a.id)===String(id))||{};
  openModal(id==null?'➕ حساب مالی جدید':'✏️ ویرایش حساب مالی',`<div class="form-grid"><div class="form-group"><label class="form-label">نام حساب *</label><input class="form-input" id="fa-name" value="${escapeHtml(a.name||'')}" placeholder="مثلاً: کارت‌خوان فروشگاه"></div><div class="form-group"><label class="form-label">نوع</label><select class="form-select" id="fa-type">${Object.entries(FINANCIAL_ACCOUNT_TYPES).map(([key,label])=>`<option value="${key}" ${a.type===key?'selected':''}>${label}</option>`).join('')}</select></div><div class="form-group full"><label class="form-label">موجودی اولیه (${_curLabel()})</label><input class="form-input amount-input" id="fa-opening" inputmode="numeric" value="${a.opening_balance?fmt(a.opening_balance):''}" placeholder="برای شروع مانده فعلی حساب را وارد کنید"></div></div>`,[{label:'ذخیره',cls:'btn-primary',action:`saveFinancialAccount(${id==null?'null':Number(id)})`},{label:'انصراف',cls:'btn-ghost',action:'openFinancialAccounts()'}]);
}
function saveFinancialAccount(id=null) {
  const name=(document.getElementById('fa-name')?.value||'').trim();
  if(!name){showToast('نام حساب را وارد کنید','error');return;}
  const data={name,type:document.getElementById('fa-type')?.value||'other',opening_balance:_expenseAmountValue(document.getElementById('fa-opening')?.value)};
  if(id==null){const item={id:_nextId('financial_accounts'),...data,created_at:new Date().toISOString()};_db.financial_accounts.push(item);}else{const item=(_db.financial_accounts||[]).find(a=>String(a.id)===String(id));if(item)Object.assign(item,data);}
  _save();showToast('حساب مالی ذخیره شد ✓','success');openFinancialAccounts();
}
async function deleteFinancialAccount(id) {
  const used=(_db.payments||[]).some(p=>String(p.account_id||'')===String(id))
    ||(_db.expenses||[]).some(e=>String(e.account_id||'')===String(id))
    ||(_db.loans||[]).some(l=>String(l.account_id)===String(id)||(l.payments||[]).some(p=>String(p.account_id)===String(id)))
    ||(_db.account_transfers||[]).some(t=>String(t.from_account_id||'')===String(id)||String(t.to_account_id||'')===String(id));
  if(used){showToast('این حساب به تراکنش‌ها یا انتقال‌ها متصل است و قابل حذف نیست','error');return;}
  if(!await tpConfirm('این حساب حذف شود؟'))return;
  _db.financial_accounts=_db.financial_accounts.filter(a=>String(a.id)!==String(id));_save();openFinancialAccounts();
}

function _expenseRepeatLabel(months) {
  const n=Number(months||0);
  return n===1?'هر ماه':n===2?'هر ۲ ماه':n===3?'هر ۳ ماه':n===6?'هر ۶ ماه':n===12?'سالانه':n?`هر ${n} ماه`:'یک‌بار';
}
function toggleExpenseRepeatOptions() {
  const enabled=!!document.getElementById('expense-recurring')?.checked;
  const options=document.getElementById('expense-repeat-options');
  if(options)options.style.display=enabled?'grid':'none';
}
function _updateExpenseAmountWords() {
  const el = document.getElementById('expense-amount-words');
  if (!el) return;
  const val = _expenseAmountValue(document.getElementById('expense-amount')?.value);
  const words = val > 0 && typeof _numToPersianWords === 'function' ? _numToPersianWords(val) : '';
  el.textContent = words ? `${words} ${_curLabel()}` : '';
}
function _expenseFormHtml(expense={}, isNew=false) {
  const today = _formatJalali(..._todayJalali());
  const defaultAccountId = isNew && !expense.account_id && typeof _pickDefaultFinancialAccountId === 'function'
    ? _pickDefaultFinancialAccountId(expense.payment_method || EXPENSE_PAYMENT_METHODS[0], typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان')
    : (expense.account_id || null);
  const quickBox = isNew ? `<div class="form-group full" style="border:1px dashed var(--accent);border-radius:12px;padding:12px;background:rgba(124,106,247,.06)">
    ${typeof _voiceGuideBannerHtml === 'function' ? _voiceGuideBannerHtml('expense') : ''}
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-block-end:6px">
      <label class="form-label" style="margin:0">⚡🎤 ثبت سریع یا صوتی هزینه (اختیاری)</label>
    </div>
    <div class="voice-form-field tp-voice-field">
      <textarea class="form-textarea" id="expense-quick" data-voice data-voice-hint="expense" rows="2" oninput="_updateQuickExpensePreview()" placeholder="بگو یا بنویس — مثلاً: پانصد تومن پیک موتوری دیروز از کارت بانکی&#10;یا چند خط برای ثبت گروهی"></textarea>
      <button data-voice-apply type="button" class="btn btn-primary btn-sm" onclick="applyExpenseVoice(this)">✨ پر کردن هوشمند فرم</button>
    </div>
    <div id="expense-voice-status" class="tp-desc" role="status" style="font-size:11.5px;color:var(--accent2);margin-block-start:6px"></div>
    <div id="expense-quick-preview" style="margin-top:6px"><div class="tp-desc" style="font-size:11px;color:var(--text3)">با دکمه «پر کردن هوشمند» مبلغ، تاریخ، دسته و حساب خودکار پر می‌شود؛ یا هر خط یک هزینه بنویس.</div></div>
  </div>` : '';
  const initWords = expense.amount && typeof _numToPersianWords === 'function' ? `${_numToPersianWords(expense.amount)} ${_curLabel()}` : '';
  return `<div class="form-grid">
    ${quickBox}
    <div class="form-group"><label class="form-label">مبلغ (${_curLabel()}) *</label><input class="form-input amount-input" id="expense-amount" inputmode="numeric" value="${expense.amount?fmt(expense.amount):''}" oninput="_updateExpenseAmountWords()" placeholder="مثلاً ۷۲,۰۰۰,۰۰۰"><div id="expense-amount-words" class="tp-amount-words">${escapeHtml(initWords)}</div><div id="expense-budget-note" class="expense-budget-note" role="status"></div></div>
    <div class="form-group"><label class="form-label">تاریخ *</label><input class="form-input jdate" id="expense-date" value="${escapeHtml(expense.date_jalali||today)}" placeholder="۱۴۰۵/۰۵/۲۲"></div>
    <div class="form-group"><label class="form-label">دسته‌بندی *</label><select class="form-select" id="expense-category">${EXPENSE_CATEGORIES.map(c=>`<option ${expense.category===c?'selected':''}>${c}</option>`).join('')}</select></div>
    <div class="form-group"><label class="form-label">روش پرداخت</label><select class="form-select" id="expense-method">${EXPENSE_PAYMENT_METHODS.map(m=>`<option ${expense.payment_method===m?'selected':''}>${m}</option>`).join('')}</select></div>
    <div class="form-group"><label class="form-label">پرداخت از حساب</label><select class="form-select" id="expense-account">${financialAccountOptionsHtml(defaultAccountId)}</select></div>
    <div class="form-group"><label class="form-label" for="expense-tracking">شماره پیگیری / ارجاع (اختیاری)</label><input class="form-input" id="expense-tracking" maxlength="40" inputmode="numeric" autocomplete="off" placeholder="از رسید بانک یا کارت‌خوان" value="${escapeHtml(expense.tracking||'')}"></div>
    <div class="form-group full" style="border:1px solid var(--border2);border-radius:12px;padding:12px;background:var(--bg3)"><label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;cursor:pointer"><input type="checkbox" id="expense-recurring" ${Number(expense.repeat_months||0)>0?'checked':''} onchange="toggleExpenseRepeatOptions()"> 🔁 هزینه تکرارشونده است</label><div id="expense-repeat-options" style="display:${Number(expense.repeat_months||0)>0?'grid':'none'};grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:12px"><div><label class="form-label">تکرار</label><select class="form-select" id="expense-repeat-months"><option value="1" ${Number(expense.repeat_months||0)===1?'selected':''}>هر ماه</option><option value="2" ${Number(expense.repeat_months||0)===2?'selected':''}>هر ۲ ماه</option><option value="3" ${Number(expense.repeat_months||0)===3?'selected':''}>هر ۳ ماه</option><option value="6" ${Number(expense.repeat_months||0)===6?'selected':''}>هر ۶ ماه</option><option value="12" ${Number(expense.repeat_months||0)===12?'selected':''}>سالانه</option></select></div><div><label class="form-label">یادآوری پیش از سررسید</label><select class="form-select" id="expense-reminder-days"><option value="0" ${Number(expense.reminder_days||3)===0?'selected':''}>همان روز</option><option value="1" ${Number(expense.reminder_days||3)===1?'selected':''}>۱ روز قبل</option><option value="3" ${Number(expense.reminder_days||3)===3?'selected':''}>۳ روز قبل</option><option value="7" ${Number(expense.reminder_days||3)===7?'selected':''}>۷ روز قبل</option></select></div><div class="tp-desc" style="grid-column:1/-1;font-size:11px;color:var(--text3)">برای نوبت بعدی هزینه، در بخش پیگیری‌های مالی یادآوری دریافت می‌کنید.</div></div></div>
    <div class="form-group full"><label class="form-label">شرح</label><textarea class="form-textarea" id="expense-description" rows="3" placeholder="این هزینه بابت چه چیزی بوده است؟">${escapeHtml(expense.description||'')}</textarea></div>
    <div class="form-group full"><label class="form-label">تصویر رسید (اختیاری)</label><button type="button" class="btn btn-ghost" onclick="addExpenseReceipt()">📎 افزودن رسید</button><div id="expense-receipts">${renderAttachmentsGrid(window._pendingExpenseReceipts, `(fid)=>removePendingExpenseReceipt(fid)`)}</div></div>
  </div>`;
}

function openExpenseForm(id=null, preset=null) {
  const expense = id==null ? (preset || {}) : (_db.expenses||[]).find(e=>String(e.id)===String(id)) || {};
  window._editingExpenseId = id;
  window._pendingExpenseReceipts = _cloneData(id==null ? [] : (expense.receipts||[]));
  openModal(id==null?'➕ ثبت هزینه جدید':'✏️ ویرایش هزینه',_expenseFormHtml(expense, id==null)+(id==null?'':window._financeDocHistoryHtml?.(['expenses',id])||''),[
    {label:'ذخیره هزینه',cls:'btn-primary',action:'saveExpense()'},
    {label:'انصراف',cls:'btn-ghost',action:'closeModal()'}
  ]);
  initDatePickers();
  _bindExpenseBudgetNote(id);
}

// پیش از ذخیره گفته شود که این هزینه از سقف بودجه همان ماه یا سال رد می‌شود. جلوی ذخیره را نمی‌گیرد.
function _expenseBudgetWarnings({ amount, category, date, excludeId = null }) {
  const mo = DateService.monthOf(_forecastDate(date));
  if (!mo || !(amount > 0)) return [];
  const old = excludeId == null ? null : (_db.expenses || []).find(e => String(e.id) === String(excludeId));
  const warnings = [];
  for (const b of [_budgetFor(mo.y, mo.m), _budgetFor(mo.y, 0)].filter(Boolean)) {
    const actual = _budgetActual(b.year, b.month);
    const oldMonth = old && (old.currency || _mainCurrency()) === _mainCurrency() ? DateService.monthOfForYear(old.date_jalali, b.year) : null;
    const oldAmount = oldMonth && Number(oldMonth.y) === Number(b.year) && (!Number(b.month) || Number(oldMonth.m) === Number(b.month)) ? Number(old.amount) || 0 : 0;
    const period = Number(b.month) ? DateService.recordMonthLabel(b.year, b.month) : `سال ${fa(b.year)}`;
    const check = (name, limit, spent) => {
      const over = spent + amount - (Number(limit) || 0);
      if (Number(limit) > 0 && over > 0) warnings.push(`با این هزینه، بودجه ${name} ${period} ${fmt(over)} ${_curLabel()} از سقف رد می‌شود.`);
    };
    check(category, b.category_limits?.[category], (actual.categories[category] || 0) - (old && (old.category || 'سایر') === category ? oldAmount : 0));
    check('کل هزینه', b.expense_limit, actual.expenses - oldAmount);
  }
  return warnings;
}

async function _bindExpenseBudgetNote(id) {
  const note = document.getElementById('expense-budget-note');
  if (!note || !_teamCan('dashboard')) return;
  const workspace = window._activeDBKey;
  try {
    await _ensureDocumentParts(['financial_budgets']);
    if (!(_db.financial_budgets || []).length) return;
    await _ensureCompleteBusinessParts(['expenses']);
  } catch (e) { return; }
  if (!note.isConnected || workspace !== window._activeDBKey) return;
  const value = key => document.getElementById('expense-' + key)?.value || '';
  const update = () => {
    note.innerHTML = _expenseBudgetWarnings({ amount: _expenseAmountValue(value('amount')), category: value('category') || 'سایر',
      date: value('date'), excludeId: id }).map(text => `<div>⚠️ ${escapeHtml(text)}</div>`).join('');
  };
  ['amount', 'category', 'date'].forEach(key => ['input', 'change'].forEach(type =>
    document.getElementById('expense-' + key)?.addEventListener(type, update)));
  update();
}

function duplicateExpense(id) {
  const e = (_db.expenses||[]).find(x=>String(x.id)===String(id));
  if (!e) return;
  openExpenseForm(null, {
    amount: e.amount,
    category: e.category,
    payment_method: e.payment_method,
    account_id: e.account_id,
    description: e.description,
    date_jalali: _formatJalali(..._todayJalali()),
  });
}

async function addExpenseReceipt() {
  window._pendingExpenseReceipts = await attachFiles('expense',window._editingExpenseId,window._pendingExpenseReceipts||[]);
  const el=document.getElementById('expense-receipts');
  if(el)el.innerHTML=renderAttachmentsGrid(window._pendingExpenseReceipts,`(fid)=>removePendingExpenseReceipt(fid)`);
}

async function removePendingExpenseReceipt(id) {
  window._pendingExpenseReceipts=(window._pendingExpenseReceipts||[]).filter(a=>a.id!==id);
  try{await _IDB.delete(id);}catch(e){}
  const el=document.getElementById('expense-receipts');
  if(el)el.innerHTML=renderAttachmentsGrid(window._pendingExpenseReceipts,`(fid)=>removePendingExpenseReceipt(fid)`);
}

function saveExpense() {
  const date=(document.getElementById('expense-date')?.value||'').trim();
  if(!_jalaliKey(date)){showToast('تاریخ هزینه معتبر نیست','error');return;}
  const id=window._editingExpenseId;
  const expenseBefore=id==null?null:(_db.expenses||[]).find(e=>String(e.id)===String(id));
  // فرم ویرایش مبلغ و حساب را هم می‌فرستد؛ باز کردن و ذخیره کردن سند دوره قفل هم ویرایش است.
  if(window._financeLockStopsAny?.([['expenses',expenseBefore||null,null],['expenses',null,{date_jalali:date}]].filter(([,before,after])=>before||after)))return;
  const repeatMonths=document.getElementById('expense-recurring')?.checked?Number(document.getElementById('expense-repeat-months')?.value||1):0;
  const reminderDays=repeatMonths?Number(document.getElementById('expense-reminder-days')?.value||0):0;
  const baseCategory=document.getElementById('expense-category')?.value||'سایر';
  const baseMethod=document.getElementById('expense-method')?.value||'سایر';
  const baseAccount=document.getElementById('expense-account')?.value||null;
  const baseDesc=(document.getElementById('expense-description')?.value||'').trim();
  const baseReceipts=_cloneData(window._pendingExpenseReceipts||[]);
  // ── حالت ثبت سریع: فقط در «هزینه جدید» و وقتی باکس سریع مبلغی دارد ──
  if (id == null) {
    const quickItems = _parseQuickExpenses(document.getElementById('expense-quick')?.value||'');
    if (quickItems.length) {
      if (repeatMonths > 0) { showToast('ثبت گروهی با تکرارشونده پشتیبانی نمی‌شود؛ تکرار را خاموش کن یا تکی ثبت کن','error'); return; }
      const now = new Date().toISOString();
      quickItems.forEach((q, i) => {
        const desc = baseDesc ? `${q.description} — ${baseDesc}` : q.description;
        // _nextId skips ids already used or deleted (a reused deleted id
        // would be hidden by its tombstone).
        const quickExpense = { id:_nextId('expenses'), created_at:now, amount:q.amount, date_jalali:date,
          category: q.category || baseCategory, payment_method: baseMethod, account_id: baseAccount,
          description: desc, repeat_months:0, reminder_days:0,
          receipts: i===0 ? baseReceipts : [], updated_at: now };
        _db.expenses.push(quickExpense);
        if (typeof _enqueueDurableBusinessDelta === 'function') _enqueueDurableBusinessDelta('expenses', quickExpense, 'upsert');
      });
      _save();
      showToast(`${fa(quickItems.length)} هزینه ثبت شد ✓`,'success');
      closeModal();
      if (currentPage === 'expenses') renderExpenses();
      else if (currentPage === 'dashboard') renderDashboard();
      else if (currentPage === 'transactions') renderFinancialTransactions();
      return;
    }
  }
  const amount=_expenseAmountValue(document.getElementById('expense-amount')?.value);
  if(!amount){showToast('مبلغ هزینه را وارد کنید','error');return;}
  const expense=id==null?{id:_nextId('expenses'),created_at:new Date().toISOString()}:(_db.expenses||[]).find(e=>String(e.id)===String(id));
  if(!expense){showToast('هزینه پیدا نشد','error');return;}
  Object.assign(expense,{amount,date_jalali:date,category:document.getElementById('expense-category')?.value||'سایر',payment_method:document.getElementById('expense-method')?.value||'سایر',account_id:document.getElementById('expense-account')?.value||null,description:(document.getElementById('expense-description')?.value||'').trim(),repeat_months:repeatMonths,reminder_days:reminderDays,receipts:_cloneData(window._pendingExpenseReceipts||[]),updated_at:new Date().toISOString()});
  const tracking=(document.getElementById('expense-tracking')?.value||'').replace(/\s+/g,' ').trim();
  if(tracking||expense.tracking)expense.tracking=tracking;
  if(id==null)_db.expenses.push(expense);
  if(typeof _enqueueDurableBusinessDelta==='function')_enqueueDurableBusinessDelta('expenses',expense,'upsert');
  _db.expense_reminders=_db.expense_reminders||[];
  const existingReminder=_db.expense_reminders.find(r=>String(r.expense_id)===String(expense.id)&&!r.done);
  if(repeatMonths>0){
    const [jy,jm,jd]=_jalaliParse(date);
    const nextDate=_formatJalali(..._addMonths(jy,jm,jd,repeatMonths));
    if(existingReminder)Object.assign(existingReminder,{due_date_jalali:nextDate,repeat_months:repeatMonths,reminder_days:reminderDays,amount,category:expense.category,description:expense.description||'',updated_at:new Date().toISOString()});
    else _db.expense_reminders.push({id:_nextId('expense_reminders'),expense_id:expense.id,due_date_jalali:nextDate,repeat_months:repeatMonths,reminder_days:reminderDays,amount,category:expense.category,description:expense.description||'',done:false,created_at:new Date().toISOString()});
  }else if(existingReminder){_db.expense_reminders=_db.expense_reminders.filter(r=>r!==existingReminder);}
  _save();
  showToast('هزینه ذخیره شد ✓','success');
  closeModal();
  if (currentPage === 'expenses') renderExpenses();
  else if (currentPage === 'dashboard') renderDashboard();
  else if (currentPage === 'transactions') renderFinancialTransactions();
}

async function deleteExpense(id) {
  const expense=(_db.expenses||[]).find(e=>String(e.id)===String(id));
  if(expense?.source==='staff_payment'){showToast('این هزینه از پرداخت حقوق ساخته شده؛ آن را از حساب پرسنل اصلاح کنید','error');return;}
  if(!expense)return;
  if(window._financeLockStops?.('expenses',expense,null))return;
  // No confirm: undoable for a few seconds. Receipt files are deleted only
  // when the undo window ends, so «بازگردانی» brings them back too.
  const receiptIds=(expense.receipts||[]).map(a=>a.id);
  const refreshAfter = () => {
    if (currentPage === 'expenses') renderExpenses();
    else if (currentPage === 'dashboard') renderDashboard();
    else if (currentPage === 'transactions') renderFinancialTransactions();
  };
  await _tpUndoableDelete({
    label:'هزینه حذف شد',
    collections:['expenses','expense_reminders'],
    run:()=>{
      _db.expenses=_db.expenses.filter(e=>String(e.id)!==String(id));
      _recordDeletedItems('expenses', id);
      if (typeof _enqueueDurableBusinessDelta === 'function') _enqueueDurableBusinessDelta('expenses', expense, 'delete');
      _db.expense_reminders=(_db.expense_reminders||[]).filter(r=>String(r.expense_id)!==String(id));
      _save();
    },
    refresh:refreshAfter,
    commit:async()=>{ try{await _IDB.deleteMany(receiptIds);}catch(e){} },
  });
  refreshAfter();
}

function _expensesFilters() {
  return window._expensesPageFilter || (window._expensesPageFilter = {
    period: 'all',
    category: 'all',
    account: 'all',
    hidePayroll: false,
    query: '',
  });
}

function _expensePrevMonth(ym) {
  return ym.m === 1 ? { y: ym.y - 1, m: 12 } : { y: ym.y, m: ym.m - 1 };
}

function _expenseInPeriod(dateStr, period, refMonth) {
  if (!period || period === 'all') return true;
  const cur = refMonth || DateService.currentMonth();
  if (period === 'this_month') return DateService.inMonth(dateStr, cur);
  if (period === 'prev_month') return DateService.inMonth(dateStr, _expensePrevMonth(cur));
  if (period === 'last_3m') {
    const m1 = _expensePrevMonth(cur);
    const m2 = _expensePrevMonth(m1);
    return DateService.inMonth(dateStr, cur) || DateService.inMonth(dateStr, m1) || DateService.inMonth(dateStr, m2);
  }
  if (period === 'this_year') return DateService.monthOf(dateStr)?.y === cur.y;
  return true;
}

function _expenseStaffName(expense, staffPayById, staffById) {
  if (!expense || expense.source !== 'staff_payment') return '';
  const pay = staffPayById.get(String(expense.staff_payment_id ?? ''));
  const st = pay ? staffById.get(String(pay.staff_id ?? '')) : null;
  if (!st) return '';
  return `${st.name || ''} ${st.lname || ''}`.trim();
}

function _expenseFilteredRows(filter = _expensesFilters()) {
  const all = (_db.expenses || []).slice().sort((a, b) => _jalaliKey(b.date_jalali) - _jalaliKey(a.date_jalali) || Number(b.id) - Number(a.id));
  const accountsById = new Map((_db.financial_accounts || []).map(a => [String(a.id), a.name]));
  const staffById = new Map((_db.staff || []).map(s => [String(s.id), s]));
  const staffPayById = new Map((_db.staff_payments || []).map(p => [String(p.id), p]));
  const refMonth = DateService.currentMonth();
  const q = typeof _tpSearchNormalize === 'function' ? _tpSearchNormalize(filter.query || '').trim() : String(filter.query || '').trim().toLowerCase();

  return all.map(e => {
    const staffName = _expenseStaffName(e, staffPayById, staffById);
    const accountName = e.account_id != null && e.account_id !== '' ? (accountsById.get(String(e.account_id)) || '') : '';
    return { e, staffName, accountName };
  }).filter(({ e, staffName, accountName }) => {
    if (filter.hidePayroll && e.source === 'staff_payment') return false;
    if (!_expenseInPeriod(e.date_jalali, filter.period, refMonth)) return false;
    if (filter.category && filter.category !== 'all' && (e.category || 'سایر') !== filter.category) return false;
    if (filter.account && filter.account !== 'all') {
      if (filter.account === '__none__') {
        if (e.account_id != null && e.account_id !== '') return false;
      } else if (String(e.account_id ?? '') !== String(filter.account)) {
        return false;
      }
    }
    if (q) {
      const hay = [e.category, e.description, e.payment_method, e.tracking, staffName, accountName, e.date_jalali].filter(Boolean).join(' ');
      const norm = typeof _tpSearchNormalize === 'function' ? _tpSearchNormalize(hay) : hay.toLowerCase();
      if (!norm.includes(q)) return false;
    }
    return true;
  });
}

function setExpensesPeriod(period) {
  _expensesFilters().period = period;
  renderExpenses();
}

function toggleExpensesHidePayroll() {
  const f = _expensesFilters();
  f.hidePayroll = !f.hidePayroll;
  renderExpenses();
}

function updateExpensesFilterField(key, value) {
  _expensesFilters()[key] = value;
  renderExpenses();
}

function resetExpensesFilters() {
  window._expensesPageFilter = { period: 'all', category: 'all', account: 'all', hidePayroll: false, query: '' };
  renderExpenses();
}

function downloadExpensesCsv() {
  const rows = _expenseFilteredRows();
  const header = 'تاریخ,دسته‌بندی,پرسنل / منبع,شرح,حساب مالی,روش پرداخت,مبلغ';
  const lines = rows.map(({ e, staffName, accountName }) => [
    e.date_jalali || '',
    e.category || 'سایر',
    e.source === 'staff_payment' ? (staffName || 'حقوق خودکار') : 'دستی',
    e.description || '',
    accountName || 'بدون حساب',
    e.payment_method || '',
    Number(e.amount || 0),
  ].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
  const csv = [header, ...lines].join('\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'teampulse-expenses.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

function openExpenseManager() {
  closeModal();
  currentPage = 'expenses';
  location.hash = 'expenses';
  renderPage();
}

let loanFilter = 'active';

function filterLoans(status) {
  loanFilter = status === 'settled' ? 'settled' : 'active';
  renderLoans();
}

function loanById(id) {
  return _teamCan('expenses') && (_db.loans || []).find(loan => Number(loan.id) === Number(id));
}

function renderLoans() {
  if (!_teamCan('expenses')) return;
  updateTopbarActions('');
  const loans = _db.loans || [];
  const active = loans.filter(l => l.status !== 'settled');
  const today = _todayJalali();
  const end = _formatJalali(today[0], today[1], _jalaliDaysInMonth(today[0], today[1]));
  const totals = new Map();
  const monthly = new Map();
  const add = (map, currency, amount) => map.set(currency, (map.get(currency) || 0) + amount);
  const display = map => [...map].map(([currency, value]) => fmt(value) + ' ' + escapeHtml(currency)).join('<br>') || '۰';
  for (const loan of active) {
    const currency = loan.currency || _mainCurrency();
    add(totals, currency, loanSummary(loan).balance);
    for (const due of loanSchedule(loan, _daysUntil(end))) {
      if (_jalaliKey(due.date) >= today[0] * 10000 + today[1] * 100 + 1) add(monthly, currency, due.amount);
    }
  }
  const sorted = active.slice().sort((a,b) => _jalaliKey(a.next_due_date) - _jalaliKey(b.next_due_date));
  const nearest = sorted[0];
  const list = loanFilter === 'active' ? sorted : loans.filter(l => l.status === 'settled');
  const debts = typeof _suppliersForFinance === 'function' && _canSeeSupplierDebts()
    ? _suppliersForFinance({ includeArchived: true }).filter(s => Number(s.balance) > 0).length : 0;
  const canAddLoan = _teamPerm('dashboard') || _teamPerm('payments');
  const actions = _expensesPageActionsHtml(canAddLoan ? ['+ وام جدید', 'openLoanForm()'] : null);
  setContent(`${_expensesMainTabsHtml(debts, actions)}
    <div class="loan-summary">
      <div>کل مانده اقساط<strong>${display(totals)}</strong></div>
      <div>اقساط این ماه<strong>${display(monthly)}</strong></div>
      <div>نزدیک‌ترین سررسید<strong>${nearest ? escapeHtml(nearest.next_due_date) : '—'}</strong></div>
    </div>
    <div class="loan-actions">
      <select aria-label="وضعیت وام" class="form-select" onchange="filterLoans(this.value)">
        <option value="active">فعال</option><option value="settled" ${loanFilter === 'settled' ? 'selected' : ''}>تسویه‌شده</option>
      </select>
    </div>
    <div class="loan-list">${list.map(loanCard).join('') || '<p>در این فهرست وامی ندارید.</p>'}</div>`);
}

function loanCard(loan) {
  const id = Number(loan.id);
  const { paid, remaining, balance } = loanSummary(loan);
  const currency = escapeHtml(loan.currency || _mainCurrency());
  const late = remaining && _daysUntil(loan.next_due_date) < 0;
  return `<article class="loan-card">
    <strong>${escapeHtml(loan.title)}</strong> <small>${escapeHtml(loan.lender || '')}</small>
    <div>${fa(paid)} از ${fa(loan.total_installments)} قسط · ${fa(remaining)} باقی‌مانده</div>
    <progress value="${paid}" max="${Number(loan.total_installments)}" aria-label="اقساط پرداخت‌شده"></progress>
    <div>هر قسط ${fmt(loan.installment_amount)} ${currency}</div>
    <div>مانده تقریبی <strong>${fmt(balance)} ${currency}</strong></div>
    <div class="${late ? 'loan-late' : ''}">${remaining ? 'سررسید بعدی ' + escapeHtml(loan.next_due_date) + (late ? ' · سررسید گذشته' : '') : '✓ تسویه‌شده'}</div>
    <div class="loan-actions">
      ${remaining ? `<button class="btn btn-primary" onclick="openLoanPayment(${id})">✓ ثبت پرداخت قسط ${fa(paid+1)}</button>` : ''}
      <details><summary>گزینه‌ها</summary>
        <button class="btn btn-ghost" onclick="openLoanForm(${id})">ویرایش</button>
        <button class="btn btn-ghost" onclick="loanHistory(${id})">تاریخچه اقساط</button>
        <button class="btn btn-ghost loan-late" onclick="deleteLoan(${id})">حذف</button>
      </details>
    </div>
  </article>`;
}

function loanInput(key, label, value, numeric = false, locked = false) {
  return `<label class="form-group">${label}<input class="form-input" id="loan-${key}"
    ${numeric ? 'inputmode="decimal"' : ''} ${locked ? 'readonly' : ''} value="${escapeHtml(String(value ?? ''))}"></label>`;
}

function loanValue(key) {
  return document.getElementById('loan-' + key).value.trim();
}

function loanNumber(key) {
  return Number(enDigits(loanValue(key)).replace(/[,٬]/g, '').replace('٫', '.'));
}

function loanDate() {
  const date = parseJalali(readCalendarDateField('loan-date'));
  if (!date) return '';
  const [y,m,d] = date;
  if (y < 1200 || y > 1600 || m < 1 || m > 12 || d < 1 || d > _jalaliDaysInMonth(y,m)) return '';
  return _formatJalali(...date);
}

function loanAccount(id, currency) {
  return (_db.financial_accounts || []).find(a => String(a.id) === id &&
    loanAmountIn(1, currency, a.currency || _mainCurrency()) > 0);
}

function openLoanForm(id = 0) {
  if (!_teamCan('expenses')) return;
  const loan = id ? loanById(id) : {};
  if (!loan) return;
  const locked = !!loan.payments?.length;
  openModal(id ? 'ویرایش وام' : '➕ ثبت وام جدید', `
    <p>برای وام در جریان، تعداد کل و تعداد اقساطی را که پیش از ثبت در تیم‌پالس پرداخت کرده‌اید وارد کنید.</p>
    <div class="form-grid">
      ${loanInput('title','عنوان وام',loan.title)}
      ${loanInput('lender','بانک یا وام‌دهنده (اختیاری)',loan.lender)}
      ${loanInput('principal','اصل وام (اختیاری)',loan.principal,true)}
      <label class="form-group">ارز<select class="form-select" id="loan-currency" ${locked ? 'disabled' : ''}>${currencyOptions(loan.currency)}</select></label>
      ${loanInput('amount','مبلغ هر قسط',loan.installment_amount,true)}
      ${loanInput('total','تعداد کل اقساط',loan.total_installments,true)}
      ${loanInput('before','پرداخت‌شده پیش از ثبت',loan.paid_before_count ?? 0,true,locked)}
      <label class="form-group">فاصله اقساط<select class="form-select" id="loan-interval">${[1,2,3].map(n=>`<option value="${n}" ${n===loan.interval_months?'selected':''}>هر ${fa(n)} ماه</option>`).join('')}</select></label>
      <div>${calendarDateFieldHtml('loan-date',loan.next_due_date,'سررسید قسط بعدی',false)}</div>
      <label class="form-group">حساب پیش‌فرض<select class="form-select" id="loan-account">${financialAccountOptionsHtml(loan.account_id,'انتخاب هنگام پرداخت')}</select></label>
      ${loanInput('note','یادداشت',loan.note)}
    </div>`, [{label:'ذخیره', cls:'btn-primary', action:'saveLoan('+id+')'}]);
}

function saveLoan(id) {
  if (!_teamCan('expenses')) return;
  const old = id ? loanById(id) : null;
  if (id && !old) return;
  const total = loanNumber('total');
  const before = loanNumber('before');
  const amount = loanNumber('amount');
  const principal = loanNumber('principal');
  const payments = old?.payments || [];
  const paid = before + payments.length;
  const currency = loanValue('currency');
  const account = loanValue('account');
  if (!loanValue('title') || !Number.isSafeInteger(total) || total < 1 || total > 1200 ||
      !Number.isInteger(before) || before < 0 || paid > total || !Number.isFinite(amount) || amount <= 0 ||
      !Number.isFinite(principal) || principal < 0 || (paid < total && !loanDate())) {
    return showToast('عنوان، مبلغ، تعداد اقساط و سررسید را بررسی کنید','error');
  }
  if (account && !loanAccount(account,currency)) return showToast('حساب متناسب با ارز وام را انتخاب کنید','error');
  const loan = { id: id || _nextId('loans'), title: loanValue('title'), lender: loanValue('lender'),
    principal, installment_amount: amount, total_installments: total, paid_before_count: before,
    next_due_date: paid === total ? '' : loanDate(), interval_months: Number(loanValue('interval')),
    account_id: account, currency, note: loanValue('note'), payments,
    status: paid === total ? 'settled' : 'active', updated_at: new Date().toISOString() };
  storeLoan(loan);
}

function storeLoan(loan) {
  _db.loans = (_db.loans || []).filter(l => String(l.id) !== String(loan.id));
  _db.loans.push(loan);
  _enqueueDurableBusinessDelta('loans',loan);
  _save();
  closeModal();
  filterLoans(loan.status);
  showToast(loan.status === 'settled' ? 'وام تسویه شد ✓' : 'ذخیره شد ✓','success');
}

function openLoanPayment(id) {
  const loan = loanById(id);
  if (!loan || loan.status === 'settled') return;
  const sum = loanSummary(loan);
  const number = sum.paid + 1;
  const defaultAmt = sum.currentRemaining > 0 ? sum.currentRemaining : loan.installment_amount;
  const partialHint = sum.currentPaid > 0
    ? `<p class="tp-field-hint">از قسط ${fa(number)} تا الان ${fmt(sum.currentPaid)} ${escapeHtml(loan.currency)} پرداخت شده؛ مانده همین قسط: <strong>${fmt(sum.currentRemaining)} ${escapeHtml(loan.currency)}</strong></p>`
    : '';
  openModal('ثبت پرداخت قسط ' + fa(number), `
    <p>${escapeHtml(loan.title)} · سررسید ${escapeHtml(loan.next_due_date)}</p>
    ${partialHint}
    ${loanInput('amount','مبلغ پرداختی (' + escapeHtml(loan.currency) + ')',defaultAmt,true)}
    ${calendarDateFieldHtml('loan-date',null,'تاریخ پرداخت')}
    <label class="form-group">حساب برداشت<select class="form-select" id="loan-account">${financialAccountOptionsHtml(loan.account_id,'انتخاب حساب')}</select></label>
    ${loanInput('note','یادداشت (اختیاری)')}`,
    [{label:'✓ ثبت پرداخت',cls:'btn-primary',action:'saveLoanPayment('+id+','+number+')'}]);
}

function saveLoanPayment(id, number) {
  const loan = loanById(id);
  if (!loan || !document.getElementById('loan-amount')) return;
  const amount = loanNumber('amount');
  const date = loanDate();
  const account = loanValue('account');
  if (!Number.isFinite(amount) || amount <= 0 || !date || _daysUntil(date) > 0) return showToast('مبلغ و تاریخ پرداخت را بررسی کنید','error');
  if (!loanAccount(account,loan.currency)) return showToast('حساب متناسب با ارز وام را انتخاب کنید','error');
  const sum = loanSummary(loan);
  if (amount > sum.currentRemaining + 0.005) {
    return showToast(`مبلغ پرداختی از مانده قسط ${fa(number)} (${fmt(sum.currentRemaining)} ${loan.currency}) بیشتر است`, 'error');
  }
  const partIdx = (loan.payments || []).filter(p => Number(p.installment_no) === Number(number)).length;
  const payId = partIdx > 0 ? `${id}-${number}-p${partIdx + 1}` : `${id}-${number}`;
  const updated = applyLoanPayment(loan, { id: payId, installment_no: number,
    date_jalali: date, amount, account_id: account, method: 'برداشت بانکی', note: loanValue('note'),
    created_at: new Date().toISOString() });
  if (!updated) return showToast('این قسط قبلاً تسویه شده یا مبلغ معتبر نیست','error');
  if (window._financeLockStops?.('loans', loan, updated)) return;
  storeLoan(updated);
}

function loanHistory(id) {
  const loan = loanById(id);
  if (!loan) return;
  const rows = (loan.payments || []).map(p => {
    const account = (_db.financial_accounts || []).find(a => String(a.id) === String(p.account_id));
    return `<p>قسط ${fa(p.installment_no)} · ${escapeHtml(p.date_jalali)} · ${fmt(p.amount)} ${escapeHtml(loan.currency)}
      <br>${escapeHtml(account?.name || '')} ${escapeHtml(p.note || '')}</p>`;
  });
  openModal('تاریخچه اقساط', `<strong>${escapeHtml(loan.title)}</strong><p>پیش از ثبت در تیم‌پالس ${fa(loan.paid_before_count)} قسط</p>${rows.join('') || 'هنوز پرداختی ثبت نشده است.'}`);
}

async function deleteLoan(id) {
  const loan = loanById(id);
  if (window._financeLockStops?.('loans', loan, null)) return;
  if (!loan || !await tpConfirm('وام و همه پرداخت‌هایش حذف شوند؟ موجودی حساب‌ها هم تغییر می‌کند.')) return;
  return _tpUndoableDelete({ label:'وام حذف شد', collections:['loans'], refresh:renderLoans, run() {
    _recordDeletedItems('loans',id);
    _db.loans = _db.loans.filter(l => Number(l.id) !== id);
    _enqueueDurableBusinessDelta('loans',loan,'delete');
    _save();
    renderLoans();
  }});
}

let _expensesMainTab = 'expenses';
let _supplierDebtsFilter = 'debt';
let _supplierDebtsQuery = '';

function _setExpensesMainTab(tab) {
  _expensesMainTab = tab === 'loans' && _teamCan('expenses') ? 'loans' : (tab === 'debts' && typeof _canSeeSupplierDebts === 'function' && _canSeeSupplierDebts()) ? 'debts' : 'expenses';
  renderExpenses();
}

function _setSupplierDebtsFilter(filter) {
  _supplierDebtsFilter = filter === 'all' ? 'all' : 'debt';
  renderExpenses();
}

function _setSupplierDebtsQuery(value) {
  _supplierDebtsQuery = String(value || '');
  renderExpenses();
}

function _openSuppliersPageFromFinance() {
  currentPage = 'suppliers';
  location.hash = 'suppliers';
  renderPage();
}

async function _openSupplierPaymentFromFinance(supplierId = null, chequeOnly = false) {
  try {
    if (typeof openSupplierPaymentModal !== 'function' && typeof _tpEnsureChunk === 'function') {
      await _tpEnsureChunk('app-suppliers.js');
    }
    if (typeof openSupplierPaymentModal === 'function') {
      return await openSupplierPaymentModal(supplierId, null, chequeOnly);
    }
  } catch (e) { /* */ }
  showToast('بخش تأمین‌کنندگان بارگذاری نشد', 'error');
}

// دکمه‌های بالای «هزینه و بدهی». دسکتاپ: همه کنار هم؛ گوشی: فقط «+» می‌ماند و بقیه زیر ⋮ می‌روند.
// نام کارها داخل ⋮ هم (پنهان) هست تا صفحه‌خوان و «نشانم بده» راهنما پیدایش کنند.
function _expensesPageActionsHtml(add, more = []) {
  return `<div class="exp-topbar-actions">
    ${more.map(([label, action]) => `<button type="button" class="btn btn-ghost btn-sm mob-hide" onclick="${action}">${label}</button>`).join('')}
    ${add ? `<button type="button" class="btn btn-primary exp-topbar-add tp-mobile-fab" onclick="${add[1]}"><span class="btn-icon">+</span><span>${add[0].replace('+', '')}</span></button>` : ''}
    ${more.length ? `<div class="row-menu exp-topbar-more">
      <button type="button" class="row-menu-btn" onclick="toggleRowMenu(event,'exp-topbar-menu')" aria-haspopup="menu" title="کارهای بیشتر">⋮<span class="exp-topbar-more-names">${more.map(([label]) => label).join('، ')}</span></button>
      <div class="row-menu-panel" id="exp-topbar-menu">${more.map(([label, action]) => `<div class="row-menu-item" role="menuitem" onclick="${action}">${label}</div>`).join('')}</div>
    </div>` : ''}
  </div>`;
}

function _toggleExpMobileFilters(btn) {
  window._expMobileFiltersOpen = !window._expMobileFiltersOpen;
  btn?.closest?.('.exp-filter-card')?.classList.toggle('is-filters-open', window._expMobileFiltersOpen);
  btn?.setAttribute('aria-expanded', window._expMobileFiltersOpen ? 'true' : 'false');
}

function _expensesMainTabsHtml(debtCount = 0, actions = '') {
  const canDebts = typeof _canSeeSupplierDebts === 'function' && _canSeeSupplierDebts();
  const canLoans = typeof _teamCan === 'function' && _teamCan('expenses');
  if (!canDebts && !canLoans) return `<div class="tp-page-head-bar">${actions}</div>`;
  const active = _expensesMainTab;
  const count = (canLoans ? _db.loans || [] : []).reduce((sum, loan) => sum + loanSchedule(loan, 7).length, 0);
  const badge = debtCount > 0 ? ` (${fa(debtCount)})` : '';
  return `<div class="payments-toolbar account-tabs-toolbar tp-page-head-bar">
    <div class="payments-segmented" role="tablist" aria-label="هزینه و بدهی">
      <button type="button" class="${active === 'expenses' ? 'active' : ''}" role="tab" aria-selected="${active === 'expenses'}" onclick="_setExpensesMainTab('expenses')"><span class="exp-tab-ic" aria-hidden="true">🧾 </span>هزینه‌ها</button>
      ${canDebts ? `<button type="button" class="${active === 'debts' ? 'active' : ''}" role="tab" aria-selected="${active === 'debts'}" onclick="_setExpensesMainTab('debts')"><span class="exp-tab-ic" aria-hidden="true">🏭 </span>بدهی به تأمین‌کنندگان${badge}</button>` : ''}
      ${canLoans ? `<button type="button" role="tab" class="${active === 'loans' ? 'active' : ''}" aria-selected="${active === 'loans'}" onclick="_setExpensesMainTab('loans')"><span class="exp-tab-ic" aria-hidden="true">🏦 </span>وام‌ها و اقساط${count ? ' ('+fa(count)+')' : ''}</button>` : ''}
    </div>
    ${actions}
  </div>`;
}

async function _renderSupplierDebtsTab() {
  if (typeof _ensureCompleteBusinessParts === 'function') {
    await _ensureCompleteBusinessParts(['students', 'purchases', 'expenses']);
  }
  const canPay = typeof _teamPerm !== 'function' || _teamPerm('suppliers');
  updateTopbarActions('');
  const actions = _expensesPageActionsHtml(
    canPay ? ['+ پرداخت به تأمین‌کننده', '_openSupplierPaymentFromFinance(null, false)'] : null,
    [['📦 کالا و خدمات', '_openSuppliersPageFromFinance()']],
  );

  const allSuppliers = typeof _suppliersForFinance === 'function' ? _suppliersForFinance({ includeArchived: true }) : [];
  const expenses = _db.expenses || [];
  const mainCur = _mainCurrency();
  const pendingChequesBySup = new Map();
  let totalPendingCheques = 0;
  let totalPendingChequeCount = 0;
  for (const e of expenses) {
    if (e?.source === 'supplier_payment' && !e.cheque_handoff && e.cheque && Number(e.cheque.status) === 0 && (e.currency || mainCur) === mainCur) {
      const sid = String(e.supplier_id || '');
      const amt = Number(e.cheque.amount || 0);
      if (amt > 0) {
        const cur = pendingChequesBySup.get(sid) || { amount: 0, count: 0 };
        cur.amount += amt;
        cur.count += 1;
        pendingChequesBySup.set(sid, cur);
        totalPendingCheques += amt;
        totalPendingChequeCount += 1;
      }
    }
  }

  let totalDebt = 0;
  let debtCount = 0;
  let totalCredit = 0;
  const enriched = allSuppliers.map(s => {
    const bal = Number(s.balance || 0);
    if (bal > 0) { totalDebt += bal; debtCount++; }
    else if (bal < 0) { totalCredit += Math.abs(bal); }
    const cq = pendingChequesBySup.get(String(s.id)) || { amount: 0, count: 0 };
    return { s, bal, pendingCheque: cq.amount, pendingChequeCount: cq.count };
  });

  const q = _supplierDebtsQuery.trim().toLowerCase();
  const filtered = enriched
    .filter(item => _supplierDebtsFilter === 'all' ? (item.bal !== 0 || item.s.purchaseToman > 0 || item.pendingCheque > 0) : item.bal > 0)
    .filter(item => {
      if (!q) return true;
      const blob = `${item.s.name || ''} ${item.s.lname || ''} ${item.s.organization_name || ''} ${item.s.supplier_category || ''} ${item.s.phone || ''}`.toLowerCase();
      return blob.includes(q);
    })
    .sort((a, b) => b.bal - a.bal || (b.s.purchaseToman || 0) - (a.s.purchaseToman || 0));

  const netDebt = Math.max(0, totalDebt - totalPendingCheques);
  const tableRows = filtered.map(({ s, bal, pendingCheque, pendingChequeCount }) => {
    const displayName = [s.name, s.lname].filter(Boolean).join(' ') || s.organization_name || 'تأمین‌کننده';
    const meta = [s.supplier_category, s.phone].filter(Boolean).join(' · ');
    const balHtml = bal > 0
      ? `<span class="amount amount-debt">${fmt(bal)} <small>${_curShort()}</small></span>`
      : bal < 0
        ? `<span class="amount amount-paid">${fmt(Math.abs(bal))} <small>${_curShort()} طلب ما</small></span>`
        : `<span style="color:var(--green);font-size:12px">✓ تسویه</span>`;
    const cqHtml = pendingCheque > 0
      ? `<span style="color:var(--amber);font-weight:700">${fmt(pendingCheque)} <small>${_curShort()}</small></span><div class="exp-meta-sub">${fa(pendingChequeCount)} چک در جریان</div>`
      : '<span style="color:var(--text3)">—</span>';
    return `<tr>
      <td data-label="تأمین‌کننده">
        <div class="exp-desc-main">${escapeHtml(displayName)}${s.supplier_archived ? ' <span class="tag">بایگانی</span>' : ''}</div>
        ${meta ? `<div class="exp-meta-sub">${escapeHtml(meta)}</div>` : ''}
      </td>
      <td data-label="کل خرید">${fmt(s.purchaseToman || 0)} <small>${_curShort()}</small></td>
      <td data-label="پرداخت‌شده">${fmt(s.paidToman || 0)} <small>${_curShort()}</small></td>
      <td data-label="چک در جریان">${cqHtml}</td>
      <td data-label="مانده بدهی ما">${balHtml}</td>
      <td data-label="عملیات" class="exp-actions-cell">
        <div class="exp-row-actions">
          ${canPay ? `<button type="button" class="btn btn-primary btn-sm" onclick="_openSupplierPaymentFromFinance(${Number(s.id)}, false)">ثبت پرداخت</button>` : ''}
          ${canPay ? `<button type="button" class="btn btn-ghost btn-sm" onclick="_openSupplierPaymentFromFinance(${Number(s.id)}, true)">🧾 چک</button>` : ''}
        </div>
      </td>
    </tr>`;
  }).join('');

  const html = `${_expensesMainTabsHtml(debtCount, actions)}
  <div class="stats-row stats-bento exp-stats">
    <div class="stat-card s-red">
      <div class="stat-label">کل بدهی به تأمین‌کنندگان</div>
      <div class="stat-value">${fmt(totalDebt)}</div>
      <div class="stat-sub">${fa(debtCount)} تأمین‌کننده · ${_curLabel()}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">چک‌های پرداختی در جریان</div>
      <div class="stat-value" style="color:var(--amber)">${fmt(totalPendingCheques)}</div>
      <div class="stat-sub">${fa(totalPendingChequeCount)} چک وصول‌نشده</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">بدهی خالص (پس از چک‌ها)</div>
      <div class="stat-value">${fmt(netDebt)}</div>
      <div class="stat-sub">${totalCredit > 0 ? `طلب ما از تأمین‌کنندگان: ${fmt(totalCredit)} ${_curShort()}` : 'جدا از جمع هزینه‌های پرداخت‌شده'}</div>
    </div>
  </div>
  <div class="table-card exp-filter-card">
    <div class="exp-filter-top">
      <div class="chip-bar" role="tablist" aria-label="فیلتر بدهی تأمین‌کنندگان">
        <button type="button" class="chip ${_supplierDebtsFilter === 'debt' ? 'active' : ''}" onclick="_setSupplierDebtsFilter('debt')">بدهی ما (${fa(debtCount)})</button>
        <button type="button" class="chip ${_supplierDebtsFilter === 'all' ? 'active' : ''}" onclick="_setSupplierDebtsFilter('all')">همه تأمین‌کنندگان (${fa(allSuppliers.length)})</button>
      </div>
      <div class="table-search exp-search-wrap tp-list-search-source" style="flex:1;min-inline-size:180px">
        <input class="form-input" type="search" placeholder="جست‌وجوی نام یا دستهٔ تأمین‌کننده..." value="${escapeHtml(_supplierDebtsQuery)}" oninput="_setSupplierDebtsQuery(this.value)">
      </div>
    </div>
  </div>
  <div class="table-card tbl-responsive">
    ${filtered.length ? `<table>
      <thead><tr><th>تأمین‌کننده</th><th>کل خرید</th><th>پرداخت‌شده</th><th>چک در جریان</th><th>مانده بدهی ما</th><th>عملیات</th></tr></thead>
      <tbody>${tableRows}</tbody>
    </table>` : `<div class="empty"><span>🏭</span>${_supplierDebtsFilter === 'debt' ? 'بدهی باز به تأمین‌کننده‌ای ثبت نشده است' : 'تأمین‌کننده‌ای با این جست‌وجو پیدا نشد'}</div>`}
  </div>`;
  setContent(html);
}

async function renderExpenses() {
  if (typeof _tpRecordPageVisit === 'function') _tpRecordPageVisit();
  const canDebts = typeof _canSeeSupplierDebts === 'function' && _canSeeSupplierDebts();
  if (_expensesMainTab === 'loans' && _teamCan('expenses')) return renderLoans();
  if (!canDebts) _expensesMainTab = 'expenses';
  if (canDebts && _expensesMainTab === 'debts') {
    return _renderSupplierDebtsTab();
  }
  const supplierDebtCount = canDebts && typeof _suppliersForFinance === 'function'
    ? _suppliersForFinance({ includeArchived: true }).filter(s => Number(s.balance || 0) > 0).length : 0;
  updateTopbarActions('');
  const actions = _expensesPageActionsHtml(!_isTeamGuest() ? ['+ هزینه جدید', 'openExpenseForm()'] : null, [
    ...(_canImportFinance() ? [['📥 ورود اکسل هزینه‌ها', 'openFinanceImportModal()']] : []),
    ['📩 از پیامک بانک', 'openBankSms()'],
  ]);
  const f = _expensesFilters();
  const all = _db.expenses || [];
  const curMonth = DateService.currentMonth();
  const prevMonth = _expensePrevMonth(curMonth);
  const thisMonthTotal = all.filter(e => DateService.inMonth(e.date_jalali, curMonth)).reduce((s, e) => s + Number(e.amount || 0), 0);
  const prevMonthTotal = all.filter(e => DateService.inMonth(e.date_jalali, prevMonth)).reduce((s, e) => s + Number(e.amount || 0), 0);
  let monthSub = `ماه قبل: ${fmt(prevMonthTotal)} ${_curShort()}`;
  if (prevMonthTotal > 0) {
    const pct = Math.round(((thisMonthTotal - prevMonthTotal) / prevMonthTotal) * 100);
    monthSub = pct > 0 ? `▲ ${fa(pct)}٪ بیشتر از ماه قبل` : pct < 0 ? `▼ ${fa(Math.abs(pct))}٪ کمتر از ماه قبل` : 'برابر با ماه قبل';
  }

  const rows = _expenseFilteredRows(f);
  const filteredTotal = rows.reduce((s, r) => s + Number(r.e.amount || 0), 0);
  const payrollTotal = rows.filter(r => r.e.source === 'staff_payment').reduce((s, r) => s + Number(r.e.amount || 0), 0);
  const opsTotal = filteredTotal - payrollTotal;
  const byCat = {};
  rows.forEach(({ e }) => { const c = e.category || 'سایر'; byCat[c] = (byCat[c] || 0) + Number(e.amount || 0); });
  const topCat = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0] || null;
  const topCatPct = topCat && filteredTotal > 0 ? Math.round((topCat[1] / filteredTotal) * 100) : 0;

  const reminderByExpense = new Map((_db.expense_reminders || []).filter(r => !r.done).map(r => [String(r.expense_id), r]));
  const categories = [...new Set([...(EXPENSE_CATEGORIES || []), ...all.map(e => e.category || 'سایر')])];
  const accounts = _db.financial_accounts || [];
  const hasFilter = f.period !== 'all' || f.category !== 'all' || f.account !== 'all' || f.hidePayroll || !!f.query;
  const periods = [
    ['all', 'همه'],
    ['this_month', `این ماه (${DateService.monthName(curMonth.m)})`],
    ['prev_month', 'ماه قبل'],
    ['last_3m', '۳ ماه اخیر'],
    ['this_year', `امسال (${fa(curMonth.y)})`],
  ];

  const tableRows = rows.map(({ e, staffName, accountName }, idx) => {
    const isPayroll = e.source === 'staff_payment';
    const reminder = reminderByExpense.get(String(e.id));
    const desc = e.description || e.payment_method || 'بدون شرح';
    const showStaffBadge = isPayroll && staffName && !desc.includes(staffName);
    const repeatTag = Number(e.repeat_months || 0) > 0
      ? `<div class="exp-meta-line">🔁 ${_expenseRepeatLabel(e.repeat_months)} · یادآوری: ${DateService.disp(reminder?.due_date_jalali || '—')}</div>` : '';
    const receiptBtn = (e.receipts || []).length
      ? `<button type="button" class="btn btn-ghost btn-sm exp-receipt-btn" onclick="_openAttachment('${e.receipts[0].id}',${escapeAttr(e.receipts[0].name)},${escapeAttr(e.receipts[0].type)})">🖼 رسید</button>` : '';
    const accountCell = accountName
      ? `<span class="exp-acc-name">${escapeHtml(accountName)}</span>`
      : `<span class="exp-acc-none">بدون حساب</span>`;
    const methodSub = e.payment_method ? `<div class="exp-meta-sub">${escapeHtml(e.payment_method)}</div>` : '';
    const hideRow = !_expListShowAll && idx >= 8;
    // گوشی: ردیف دو خطی است و همین دکمه‌ها با ⋮ در منو باز می‌شوند (toggleRowMenu خودشان را جابه‌جا می‌کند).
    return `<tr data-exp-row="${idx}"${hideRow ? ' hidden' : ''}>
      <td data-label="تاریخ" class="exp-date-cell">${DateService.disp(e.date_jalali || '') || '—'}</td>
      <td data-label="دسته‌بندی" class="exp-cat-cell">
        <span class="tag exp-cat-tag">${escapeHtml(e.category || 'سایر')}</span>
        ${isPayroll ? '<span class="tag exp-payroll-tag">خودکار از حقوق</span>' : ''}
      </td>
      <td data-label="شرح" class="exp-desc-cell">
        <div class="exp-desc-main">${escapeHtml(desc)}${showStaffBadge ? ` <span class="tag exp-staff-tag">👤 ${escapeHtml(staffName)}</span>` : ''}</div>
        ${repeatTag}${receiptBtn}
      </td>
      <td data-label="حساب / روش" class="exp-acc-cell">${accountCell}${methodSub}</td>
      <td data-label="مبلغ" class="exp-amt-cell"><span class="amount amount-debt">${fmt(e.amount)} <small>${_curShort()}</small></span></td>
      <td data-label="عملیات" class="exp-actions-cell">
        <button type="button" class="row-menu-btn exp-row-more" onclick="toggleRowMenu(event,'exp-row-menu-${Number(e.id)}')" aria-haspopup="menu" aria-label="عملیات">⋮</button>
        <div class="exp-row-actions" id="exp-row-menu-${Number(e.id)}">
          ${!isPayroll ? `<button type="button" class="btn btn-ghost btn-sm exp-act" title="تکرار هزینه با تاریخ امروز" onclick="duplicateExpense(${Number(e.id)})">🔁 تکرار</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm exp-act" onclick="openExpenseForm(${Number(e.id)})">ویرایش</button>
          ${isPayroll
            ? `<button type="button" class="btn btn-ghost btn-sm exp-act" onclick="openFinanceDestination('staff')">حساب پرسنل</button>`
            : `<button type="button" class="btn btn-danger btn-sm exp-act" onclick="deleteExpense(${Number(e.id)})">حذف</button>`}
        </div>
      </td>
    </tr>`;
  }).join('');

  // فیلترهایی که در گوشی پشت دکمه «فیلترها» می‌روند؛ بازه و جست‌وجو همیشه دیده می‌شوند.
  const foldedFilterCount = (f.category !== 'all' ? 1 : 0) + (f.account !== 'all' ? 1 : 0) + (f.hidePayroll ? 1 : 0);
  const filtersOpen = !!window._expMobileFiltersOpen;
  const html = `${_expensesMainTabsHtml(supplierDebtCount, actions)}
  <div class="stats-row stats-bento exp-stats">
    <div class="stat-card s-red">
      <div class="stat-label">هزینه این ماه (${DateService.monthName(curMonth.m)})</div>
      <div class="stat-value">${fmt(thisMonthTotal)}</div>
      <div class="stat-sub">${monthSub}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">${hasFilter ? 'جمع نتایج فیلترشده' : 'جمع کل هزینه‌ها'}</div>
      <div class="stat-value" style="color:var(--red)">${fmt(filteredTotal)}</div>
      <div class="stat-sub">${fa(rows.length)} هزینه · ${_curLabel()}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">بیشترین دسته</div>
      <div class="stat-value exp-top-cat">${topCat ? escapeHtml(topCat[0]) : '—'}</div>
      <div class="stat-sub">${topCat ? `${fmt(topCat[1])} ${_curShort()} (${fa(topCatPct)}٪)` : 'بدون داده'}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">هزینه عملیاتی (بدون حقوق)</div>
      <div class="stat-value">${fmt(opsTotal)}</div>
      <div class="stat-sub">حقوق خودکار: ${fmt(payrollTotal)} ${_curShort()}</div>
    </div>
  </div>

  <div class="table-card exp-filter-card exp-filter-fold${filtersOpen ? ' is-filters-open' : ''}">
    <div class="exp-filter-top">
      <div class="chip-bar exp-period-chips" role="tablist" aria-label="بازه زمانی هزینه‌ها">
        ${periods.map(([key, label]) => `<button type="button" class="chip ${f.period === key ? 'active' : ''}" onclick="setExpensesPeriod('${key}')">${label}</button>`).join('')}
      </div>
      <button type="button" class="btn btn-sm ${f.hidePayroll ? 'btn-primary' : 'btn-ghost'} exp-payroll-toggle" onclick="toggleExpensesHidePayroll()">${f.hidePayroll ? '✓ حقوق خودکار مخفی است' : 'مخفی‌کردن حقوق خودکار'}</button>
    </div>
    <div class="exp-filter-grid">
      <div class="table-search exp-search-wrap tp-list-search-source">
        <input class="form-input" id="exp-search" type="search" value="${escapeHtml(f.query)}" placeholder="${_expIsPhone() ? 'جست‌وجو در هزینه‌ها…' : 'جست‌وجو در شرح، دسته، نام پرسنل یا حساب...'}" aria-label="جست‌وجو در شرح، دسته، نام پرسنل یا حساب" oninput="updateExpensesFilterField('query', this.value)">
      </div>
      <button type="button" class="btn btn-ghost btn-sm sales-mobile-filter-btn${foldedFilterCount ? ' is-active' : ''}" onclick="_toggleExpMobileFilters(this)" aria-expanded="${filtersOpen ? 'true' : 'false'}">🎛 فیلترها${foldedFilterCount ? ` (${fa(foldedFilterCount)})` : ''}</button>
      <select class="form-select" id="exp-cat-filter" aria-label="فیلتر دسته‌بندی" onchange="updateExpensesFilterField('category', this.value)">
        <option value="all">همه دسته‌ها</option>
        ${categories.map(c => `<option value="${escapeHtml(c)}" ${f.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
      </select>
      <select class="form-select" id="exp-acc-filter" aria-label="فیلتر حساب مالی" onchange="updateExpensesFilterField('account', this.value)">
        <option value="all">همه حساب‌ها</option>
        <option value="__none__" ${f.account === '__none__' ? 'selected' : ''}>بدون حساب</option>
        ${accounts.map(a => `<option value="${a.id}" ${String(f.account) === String(a.id) ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}
      </select>
      ${hasFilter ? `<button type="button" class="btn btn-ghost btn-sm exp-filter-reset" onclick="resetExpensesFilters()">پاک‌کردن فیلترها</button>` : ''}
    </div>
  </div>

  ${_financeImportUndoBanner()}
  ${_buildExpensesCollapsibleHubHtml({ rows, tableRows, filteredTotal, payrollTotal, opsTotal, byCat, hasFilter })}`;

  setContent(html);
}

const _EXP_CAT_PALETTE = ['#f87171', '#a78bfa', '#60a5fa', '#34d399', '#fbbf24', '#f472b6', '#94a3b8'];
let _expHubTab = 'list';
let _expListOpen = null; // تا کاربر خودش باز یا بسته نکرده: گوشی باز (تا ردیف اول دیده شود)، دسکتاپ بسته
function _expIsPhone() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 768px)').matches;
}
let _expListShowAll = false;

function _onExpHubToggle(isOpen) {
  _expListOpen = !!isOpen;
}

function _setExpHubTab(tab) {
  _expHubTab = tab === 'chart' ? 'chart' : 'list';
  document.querySelectorAll('[data-exp-hub-tab]').forEach(btn => {
    const active = btn.dataset.expHubTab === _expHubTab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('[data-exp-hub-panel]').forEach(panel => {
    panel.hidden = panel.dataset.expHubPanel !== _expHubTab;
  });
}

function _toggleExpListShowAll() {
  _expListShowAll = !_expListShowAll;
  const rows = [...document.querySelectorAll('#exp-hub-tbody tr[data-exp-row]')];
  rows.forEach((tr, idx) => { tr.hidden = !_expListShowAll && idx >= 8; });
  const btn = document.getElementById('exp-hub-more-btn');
  if (btn) btn.textContent = _expListShowAll ? 'نمایش کمتر' : `نمایش همه (${fa(rows.length)} هزینه)`;
}

function _buildExpenseCatMixBarHtml(sortedCats, total) {
  if (!sortedCats.length || !(total > 0)) return '';
  const top = sortedCats.slice(0, 4);
  const rest = sortedCats.slice(4).reduce((s, [, v]) => s + v, 0);
  const segs = top.map(([name, val], i) => ({ name, val, color: _EXP_CAT_PALETTE[i % _EXP_CAT_PALETTE.length] }));
  if (rest > 0) segs.push({ name: 'سایر دسته‌ها', val: rest, color: '#64748b' });
  return `<span class="exp-mix-bar" title="توزیع دسته‌بندی هزینه‌ها">${segs.map(seg => {
    const rawPct = (seg.val / total) * 100;
    const widthPct = Math.max(4, Math.round(rawPct));
    const labelPct = rawPct > 0 && rawPct < 1 ? 'کمتر از ۱٪' : `${fa(Math.round(rawPct))}٪`;
    return `<i style="width:${widthPct}%;background:${seg.color}" title="${escapeHtml(seg.name)}: ${labelPct}"></i>`;
  }).join('')}</span>`;
}

function _buildExpenseCategoryAnalyticsHtml(sortedCats, total, opsTotal, payrollTotal) {
  if (!sortedCats.length || !(total > 0)) {
    return `<div class="empty"><span>📊</span>برای نمایش تحلیل و نمودار، حداقل یک هزینه ثبت کنید</div>`;
  }
  const cur = _curLabel();
  const R = 52, C = 2 * Math.PI * R;
  const top = sortedCats.slice(0, 6);
  const otherVal = sortedCats.slice(6).reduce((s, [, v]) => s + v, 0);
  const items = top.map(([name, val], i) => ({ name, val, pct: Math.round((val / total) * 100), color: _EXP_CAT_PALETTE[i % _EXP_CAT_PALETTE.length] }));
  if (otherVal > 0) items.push({ name: 'سایر دسته‌ها', val: otherVal, pct: Math.max(1, Math.round((otherVal / total) * 100)), color: '#64748b', isOther: true });

  let offset = 0;
  const arcs = items.map(it => {
    const len = (it.val / total) * C;
    const svg = `<circle cx="70" cy="70" r="${R}" fill="none" stroke="${it.color}" stroke-width="18" stroke-dasharray="${len.toFixed(1)} ${(C - len).toFixed(1)}" stroke-dashoffset="${(-offset).toFixed(1)}" transform="rotate(-90 70 70)"><title>${escapeHtml(it.name)}: ${fmt(it.val)} ${cur} (${fa(it.pct)}٪)</title></circle>`;
    offset += len;
    return svg;
  }).join('');

  const opsPct = Math.round((opsTotal / total) * 100);
  const payPct = Math.max(0, 100 - opsPct);

  const listHtml = items.map(it => `
    <button type="button" class="exp-cat-bar-row" ${it.isOther ? 'disabled' : `onclick="updateExpensesFilterField('category', ${escapeAttr(it.name)})" title="فیلتر روی دسته ${escapeHtml(it.name)}"`}>
      <div class="exp-cat-bar-top">
        <span class="exp-cat-bar-name"><i style="background:${it.color}"></i>${escapeHtml(it.name)}</span>
        <span class="exp-cat-bar-val"><b>${fmt(it.val)}</b> <small>${cur}</small> · <em>${fa(it.pct)}٪</em></span>
      </div>
      <div class="exp-cat-bar-track"><span style="width:${Math.max(3, it.pct)}%;background:${it.color}"></span></div>
    </button>`).join('');

  return `<div class="exp-analytics-wrap">
    <div class="exp-analytics-grid">
      <div class="exp-donut-card">
        <svg class="exp-donut-svg" viewBox="0 0 140 140" role="img" aria-label="نمودار سهم دسته‌های هزینه">
          <circle cx="70" cy="70" r="${R}" fill="none" stroke="var(--bg2)" stroke-width="18"/>
          ${arcs}
          <text x="70" y="66" text-anchor="middle" fill="var(--text3)" font-size="10">جمع کل</text>
          <text x="70" y="83" text-anchor="middle" fill="var(--text)" font-size="12" font-weight="800">${fmt(total)}</text>
        </svg>
        <div class="exp-donut-sub">${fa(sortedCats.length)} دسته‌بندی فعال · ${cur}</div>
      </div>
      <div class="exp-cat-bars">${listHtml}</div>
    </div>
    <div class="exp-ops-split">
      <div class="exp-ops-split-head">
        <span>⚙️ عملیاتی: <b>${fmt(opsTotal)}</b> ${cur} (${fa(opsPct)}٪)</span>
        <span>👥 حقوق خودکار: <b>${fmt(payrollTotal)}</b> ${cur} (${fa(payPct)}٪)</span>
      </div>
      <div class="exp-ops-split-track">
        <span style="width:${opsPct}%;background:var(--accent)"></span>
        <span style="width:${payPct}%;background:var(--green)"></span>
      </div>
    </div>
  </div>`;
}

function _buildExpensesCollapsibleHubHtml({ rows, tableRows, filteredTotal, payrollTotal, opsTotal, byCat, hasFilter }) {
  const sortedCats = Object.entries(byCat || {}).sort((a, b) => b[1] - a[1]);
  const topCat = sortedCats[0] || null;
  const topPct = topCat && filteredTotal > 0 ? Math.round((topCat[1] / filteredTotal) * 100) : 0;
  const isOpen = !!((_expListOpen ?? _expIsPhone()) || hasFilter);
  const topChip = topCat ? `<span class="exp-hub-topchip">${escapeHtml(topCat[0])} · ${fa(topPct)}٪</span>` : '';
  const listBody = `<table>
      <thead><tr><th>تاریخ</th><th>دسته‌بندی</th><th>شرح / طرف حساب</th><th>حساب / روش</th><th>مبلغ</th><th>عملیات</th></tr></thead>
      <tbody id="exp-hub-tbody">
        ${rows.length ? tableRows : `<tr><td colspan="6"><div class="empty"><span>🧾</span>${hasFilter ? 'هزینه‌ای با این فیلتر پیدا نشد' : 'هنوز هزینه‌ای ثبت نشده است'}${hasFilter ? '<div style="margin-top:10px"><button type="button" class="btn btn-ghost btn-sm" onclick="resetExpensesFilters()">پاک‌کردن فیلترها</button></div>' : ''}</div></td></tr>`}
      </tbody>
    </table>
    ${rows.length > 8 ? `<div class="exp-hub-foot"><button type="button" id="exp-hub-more-btn" class="btn btn-ghost btn-sm" onclick="_toggleExpListShowAll()">${_expListShowAll ? 'نمایش کمتر' : `نمایش همه (${fa(rows.length)} هزینه)`}</button></div>` : ''}`;
  const chartBody = _buildExpenseCategoryAnalyticsHtml(sortedCats, filteredTotal, opsTotal, payrollTotal);

  return `<details class="table-card tbl-responsive exp-list-card exp-hub" id="exp-list-hub"${isOpen ? ' open' : ''} ontoggle="_onExpHubToggle(this.open)">
    <summary class="exp-hub-head">
      <div class="title-wrap">
        <span class="title">🧾 فهرست و تحلیل هزینه‌ها</span>
        <span class="subtitle">${fa(rows.length)} مورد · جمع ${fmt(filteredTotal)} ${_curLabel()}</span>
      </div>
      <div class="exp-hub-preview">
        ${_buildExpenseCatMixBarHtml(sortedCats, filteredTotal)}
        ${topChip}
        <button type="button" class="btn btn-ghost btn-sm" onclick="event.preventDefault();event.stopPropagation();downloadExpensesCsv()" title="خروجی اکسل هزینه‌ها">↓ اکسل</button>
        <span class="exp-hub-chev" aria-hidden="true">▾</span>
      </div>
    </summary>
    <div class="exp-hub-body">
      <div class="staff-pay-hub-tabs" role="tablist">
        <button type="button" role="tab" class="staff-pay-hub-tab${_expHubTab === 'list' ? ' is-active' : ''}" data-exp-hub-tab="list" aria-selected="${_expHubTab === 'list' ? 'true' : 'false'}" onclick="_setExpHubTab('list')">🧾 فهرست هزینه‌ها (${fa(rows.length)})</button>
        <button type="button" role="tab" class="staff-pay-hub-tab${_expHubTab === 'chart' ? ' is-active' : ''}" data-exp-hub-tab="chart" aria-selected="${_expHubTab === 'chart' ? 'true' : 'false'}" onclick="_setExpHubTab('chart')">📊 نمودار و سهم دسته‌ها</button>
      </div>
      <div class="exp-hub-panel" data-exp-hub-panel="list"${_expHubTab !== 'list' ? ' hidden' : ''}>${listBody}</div>
      <div class="exp-hub-panel" data-exp-hub-panel="chart"${_expHubTab !== 'chart' ? ' hidden' : ''}>${chartBody}</div>
    </div>
  </details>`;
}

var _DASHBOARD_PARTS = ['students', 'packages', 'payments', 'sessions', 'reminders', 'expenses', 'wallet_tx', 'purchases'];
async function renderDashboard() {
  // Financial totals must be calculated from every server page. Desktop often
  // already has the complete cache, while a new mobile install starts with
  // only the first 200 rows and otherwise appears to have "lost" older data.
  // Previously every render (including each 3/6/12-month or year click)
  // awaited a full re-download of all 7 collections before painting anything.
  // Now: paint at once from the local cache, finish syncing in the background
  // (skipped entirely when already complete for the current server etag),
  // then repaint once with complete totals.
  // فاکتورها فقط برای یادآور «پیش‌فاکتور باز» لازم‌اند، پس به پیش‌نیازهای پیش‌بینی نقدینگی اضافه نمی‌شوند.
  const parts = _moduleEnabled('invoices') && _teamPerm('payments') ? [..._DASHBOARD_PARTS, 'invoices'] : _DASHBOARD_PARTS;
  const needsSync = typeof _businessPartCompleteAndFresh === 'function'
    ? parts.some(key => !_businessPartCompleteAndFresh(key))
    : true;
  if (!needsSync) return _paintDashboard(false);
  const hasLocalData = parts.some(key => Array.isArray(_db?.[key]) && _db[key].length > 0);
  if (!hasLocalData) {
    // Nothing cached yet (fresh install): avoid flashing zero totals.
    await _ensureCompleteBusinessParts(parts);
    return _paintDashboard(false);
  }
  const token = (window._dashboardPaintToken = (window._dashboardPaintToken || 0) + 1);
  await _paintDashboard(true);
  _ensureCompleteBusinessParts(parts).then(() => {
    if (token !== window._dashboardPaintToken || currentPage !== 'dashboard') return;
    return _paintDashboard(false);
  }).catch(() => {
    if (token !== window._dashboardPaintToken || currentPage !== 'dashboard') return;
    document.querySelectorAll('#content .finance-dash-syncing').forEach(el => el.remove());
  });
}
function _dashboardAccountsSummary() {
  const accounts = Array.isArray(_db && _db.financial_accounts) ? _db.financial_accounts.filter(a => a && a.id != null) : [];
  let totalBalance = 0;
  for (let i = 0; i < accounts.length; i++) {
    const a = accounts[i];
    totalBalance += typeof _financialAccountBalance === 'function'
      ? Number(_financialAccountBalance(a) || 0)
      : Number(a.opening_balance || 0);
  }
  return { count: accounts.length, totalBalance };
}

function _dashboardMomDeltaHtml(current, previous, invertColor = false) {
  const prev = Number(previous || 0);
  const cur = Number(current || 0);
  if (!(prev > 0)) return '';
  const pct = Math.round(((cur - prev) / prev) * 100);
  const positiveGood = invertColor ? pct <= 0 : pct >= 0;
  const cls = positiveGood ? 'is-good' : 'is-bad';
  return `<span class="finance-mom ${cls}" title="نسبت به ماه قبل">${pct >= 0 ? '▲' : '▼'} ${fa(Math.abs(pct))}٪</span>`;
}

function _dashboardQuickActionsHtml() {
  const canPay = typeof _teamPerm !== 'function' || _teamPerm('payments');
  const canExp = typeof _teamCan !== 'function' || _teamCan('expenses');
  const canSms = canPay || (typeof _teamCan !== 'function' || _teamCan('dashboard'));
  const hasInv = typeof _moduleEnabled === 'function' && _moduleEnabled('invoices');
  const btns = [];
  if (canPay) btns.push(`<button type="button" class="finance-qa-btn is-income" onclick="openGeneralPaymentModal()"><span>💳</span><b>+ دریافت</b></button>`);
  if (canPay) btns.push(`<button type="button" class="finance-qa-btn is-sale" onclick="${hasInv ? 'openInvoiceForm()' : 'openGeneralPurchaseModal()'}"><span>🧾</span><b>${hasInv ? '+ فاکتور' : '+ فروش'}</b></button>`);
  if (canExp) btns.push(`<button type="button" class="finance-qa-btn is-expense" onclick="openExpenseForm()"><span>💸</span><b>+ هزینه</b></button>`);
  if (canSms) btns.push(`<button type="button" class="finance-qa-btn is-sms" onclick="openBankSms()"><span>📩</span><b>پیامک بانک</b></button>`);
  return btns.length ? `<div class="finance-quick-actions" aria-label="ثبت سریع مالی">${btns.join('')}</div>` : '';
}

function _dashboardDebtorRowHtml(d) {
  return `
                  <tr>
                    <td>
                      <div class="name-cell">
                        ${avatar(d.name, d.id)}
                        <div>
                          <div style="font-weight:500">${escapeHtml(d.name)} ${escapeHtml(d.lname)}${d.archived ? ' <span class="tag" style="font-size:10px;opacity:.9">بایگانی‌شده</span>' : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td class="stu-pkgs-cell">${pkgTagsHtml(d.packages)}</td>
                    <td><span class="amount amount-neutral">${fmt(d.totalAmount)}</span></td>
                    <td>${balanceHtml(d.debt)}</td>
                  </tr>`;
}
function _debtorsShown() { return Math.max(_TP_LONG_LIST_STEP, Number(window._dashboardDebtorsShown) || 0); }
function _dashboardDebtorsMoreHtml() {
  const left = (window._dashboardDebtors || []).length - _debtorsShown();
  return left > 0 ? `<button type="button" class="todo-show-more" onclick="showMoreDashboardDebtors(this)">نمایش بیشتر (${fa(left)} نفر دیگر)</button>` : '';
}
function showMoreDashboardDebtors(button) {
  const wrap = button?.closest('.detail-section')?.querySelector('.dashboard-debtors-wrap');
  if (!wrap) return;
  const from = _debtorsShown();
  window._dashboardDebtorsShown = from + _TP_LONG_LIST_STEP;
  wrap.querySelector('tbody').insertAdjacentHTML('beforeend', (window._dashboardDebtors || []).slice(from, _debtorsShown()).map(_dashboardDebtorRowHtml).join(''));
  button.outerHTML = _dashboardDebtorsMoreHtml();
  if (typeof _applyResponsiveTableLabels === 'function') { try { _applyResponsiveTableLabels(); } catch (e) {} }
}

async function _paintDashboard(syncing) {
  updateTopbarActions('');
  const stats = await window.api.dashboard.stats();
  const { totalStudents, totalPaid, totalAmount, totalWallet, totalSessions, debtors, topEarners, familyGroups, pkgDistribution, upcomingReminders, monthlyIncome, monthlyExpenses, currentMonthIncome, currentMonthLabel, currentYearTotal, currentJalaliYear, currentMonthExpenses, previousMonthExpenses, expenseChangePercent, topExpenseCategory, unpaidStaffSalary, staffPaymentAlerts, customerDueAlerts, expenseDueAlerts } = stats;
  window._dashboardDebtors = debtors;
  const netDebt = Math.max(0, totalAmount - totalPaid - totalWallet);
  const monthlyCashProfit = Number(currentMonthIncome || 0) - Number(currentMonthExpenses || 0);
  const collected = totalAmount > 0 ? Math.round(totalPaid / totalAmount * 100) : 0;
  const incomeMonthNames = DateService.monthNames(); // تقویم حساب (شمسی/میلادی)
  const incomeYears = [...new Set([currentJalaliYear, ...monthlyIncome.map(m => Number(m.jy)).filter(Boolean)])].sort((a,b) => b-a);
  let selectedIncomeYear = Number(window._dashboardIncomeYear || currentJalaliYear);
  if (!incomeYears.includes(selectedIncomeYear)) selectedIncomeYear = currentJalaliYear;
  window._dashboardIncomeYear = selectedIncomeYear;
  const currentJalaliMonth = DateService.currentMonth().m;
  const incomeMonthLimit = selectedIncomeYear === currentJalaliYear ? currentJalaliMonth : 12;
  const incomeByMonth = new Map(monthlyIncome.filter(m => Number(m.jy) === selectedIncomeYear).map(m => [Number(m.jm), Number(m.total || 0)]));
  const selectedYearMonths = Array.from({length: incomeMonthLimit}, (_, index) => {
    const jm = index + 1;
    return { jy: selectedIncomeYear, jm, label: `${incomeMonthNames[index]} ${fa(selectedIncomeYear)}`, total: incomeByMonth.get(jm) || 0 };
  }).reverse();
  const selectedYearTotal = selectedYearMonths.reduce((sum, month) => sum + month.total, 0);
  const selectedFocusMonth = selectedYearMonths[0] || { label: `سال ${fa(selectedIncomeYear)}`, total: 0, jm: 0 };
  const incomeTrendMap = new Map(monthlyIncome.map(m => [`${m.jy}-${m.jm}`, Number(m.total||0)]));
  const expenseTrendMap = new Map((monthlyExpenses||[]).map(m => [`${m.jy}-${m.jm}`, Number(m.total||0)]));
  const { y: trendYear, m: trendMonth } = DateService.currentMonth();
  const trendMonths = [3, 6, 12].includes(Number(window._dashboardTrendMonths)) ? Number(window._dashboardTrendMonths) : 6;
  window._dashboardTrendMonths = trendMonths;
  const financialTrend = Array.from({length:trendMonths}, (_,index) => {
    const offset = trendMonths-1-index;
    const totalMonths = trendYear * 12 + (trendMonth - 1) - offset;
    const jy = Math.floor(totalMonths / 12), jm = totalMonths % 12 + 1;
    const income = incomeTrendMap.get(`${jy}-${jm}`) || 0;
    const expense = expenseTrendMap.get(`${jy}-${jm}`) || 0;
    return { jy, jm, label: `${incomeMonthNames[jm-1]} ${fa(jy)}`, income, expense, profit:income-expense };
  });
  window._dashboardTrend = financialTrend;
  const selectedTrendIndex = financialTrend.length - 1;
  const selectedTrendMonth = financialTrend[selectedTrendIndex];
  const trendMax = Math.max(1,...financialTrend.flatMap(m=>[m.income,m.expense,Math.abs(m.profit)]));
  const financialTrendHtml = financialTrend.map((m, index) => {
    const incomeHeight=Math.max(m.income?8:0,Math.round(m.income/trendMax*68));
    const expenseHeight=Math.max(m.expense?8:0,Math.round(m.expense/trendMax*68));
    const profitColor=m.profit>=0?'var(--green)':'var(--red)';
    return `<button type="button" class="finance-trend-col ${index===selectedTrendIndex?'is-active':''}" onclick="selectDashboardTrendMonth(${index})" aria-pressed="${index===selectedTrendIndex?'true':'false'}" aria-label="${escapeHtml(m.label)}"><span class="finance-trend-bars"><span class="finance-trend-bar is-income" style="height:${incomeHeight}px"></span><span class="finance-trend-bar is-expense" style="height:${expenseHeight}px"></span></span><span class="finance-trend-label">${escapeHtml(incomeMonthNames[m.jm-1])}</span><span class="finance-trend-profit" style="color:${profitColor}">${m.profit>=0?'+':''}${fmt(m.profit)}</span></button>`;
  }).join('');
  const dueLabel = days => days < 0 ? `${fa(Math.abs(days))} روز تأخیر` : days === 0 ? 'سررسید امروز' : `${fa(days)} روز مانده`;
  const forecast = _cashForecastReady() ? _cashForecast(30) : null;
  const financialAlerts = [
    ...(forecast ? [..._commitmentAlerts(forecast), ..._budgetAlerts(_currentBudgets(), forecast)] : []),
    ...(customerDueAlerts||[]).map(item=>({kind:'customer',title:`پرداخت ${item.name} ${item.lname}`,detail:`${dueLabel(item.dueIn)} · ${fmt(item.amount)} ${_curLabel()}`,id:item.studentId,name:`${item.name||''} ${item.lname||''}`.trim(),urgent:item.dueIn<=0})),
    ...(staffPaymentAlerts||[]).map(item=>({kind:'staff',title:`حقوق ${item.name} ${item.lname}`,detail:`${dueLabel(item.dueIn)} · ${fmt(item.amount)} ${_curLabel()}`,id:item.staffId,name:`${item.name||''} ${item.lname||''}`.trim(),urgent:item.dueIn<=0})),
    ...(forecast ? [] : expenseDueAlerts||[]).map(item=>({kind:'expense-reminder',title:`هزینه ${item.category}`,detail:`${dueLabel(item.dueIn)} · ${fmt(item.amount)} ${_curLabel()}${item.description?` · ${item.description}`:''}`,id:item.expenseId,urgent:item.dueIn<=0})),
    ...(previousMonthExpenses>0&&expenseChangePercent>=20?[{kind:'expense',title:'افزایش هزینه ماهانه',detail:`هزینه‌ها ${fa(expenseChangePercent)}٪ بیشتر از ماه قبل شده‌اند`,urgent:true}]:[]),
    ...[_dashboardQuoteAlert(), _dashboardStockAlert(), _dashboardExpiryAlert()].filter(Boolean)
  ];
  window._dashboardFinanceAlerts = financialAlerts;
  const urgentAlerts = financialAlerts.filter(item => item.urgent);
  const visibleAlerts = [...urgentAlerts, ...financialAlerts.filter(item => !item.urgent)].slice(0, 3);
  const expenseBreakdown = Object.entries((() => {
    const totals = {};
    (_db.expenses || []).forEach(expense => {
      const [year, month] = _jalaliParse(expense.date_jalali);
      if (year === trendYear && month === trendMonth) {
        const category = expense.category || 'سایر';
        totals[category] = (totals[category] || 0) + Number(expense.amount || 0);
      }
    });
    return totals;
  })()).sort((a, b) => b[1] - a[1]);
  updateTopbarActions(forecast?.totals.outgoing > 0
    ? `<button type="button" class="finance-commit-badge" onclick="openDashboardCommitments()">تعهدات ۳۰ روز ${fmt(forecast.totals.outgoing)}</button>`
    : '');
  const prevMonthIdx = trendYear * 12 + (trendMonth - 1) - 1;
  const previousMonthIncome = incomeTrendMap.get(`${Math.floor(prevMonthIdx / 12)}-${(prevMonthIdx % 12) + 1}`) || 0;
  const acctSummary = _dashboardAccountsSummary();

  const html = `<div class="finance-dashboard">
  <section class="finance-panel">
  <div class="finance-dash-head">
    <div>
      <h3 class="finance-dash-title">وضعیت مالی</h3>
      <div class="finance-dash-period">${escapeHtml(currentMonthLabel||'ماه جاری')}${syncing ? '<span class="finance-dash-syncing"> · در حال به‌روزرسانی…</span>' : ''}</div>
    </div>
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
      ${(typeof _teamCan !== 'function' || _teamCan('payments')) ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openFinanceDestination('cheques')">🧾 چک‌ها${typeof _pendingChequesCount === 'function' && _pendingChequesCount() ? ` <span class="badge">${fa(_pendingChequesCount())}</span>` : ''}</button>` : ''}
      <button type="button" class="btn btn-ghost btn-sm" onclick="openProfitLossReport('this_month')">📊 سود و زیان</button>
    </div>
  </div>
  ${_dashboardQuickActionsHtml()}
  ${_financeImportUndoBanner()}
  <div class="stats-row finance-dashboard-stats" aria-label="خلاصه مالی ماه جاری">
    <button type="button" class="stat-card s-green finance-kpi-btn" onclick="openFinanceDestination('income')">
      <div class="stat-label"><span>درآمد</span>${_dashboardMomDeltaHtml(currentMonthIncome, previousMonthIncome, false)}</div>
      <div class="stat-value">${fmt(currentMonthIncome||0)}</div>
      <div class="stat-sub">${escapeHtml(currentMonthLabel||'ماه جاری')} · دریافت مشتریان</div>
    </button>
    <button type="button" class="stat-card s-red finance-kpi-btn" onclick="openFinanceDestination('expense')">
      <div class="stat-label"><span>هزینه</span>${_dashboardMomDeltaHtml(currentMonthExpenses, previousMonthExpenses, true)}</div>
      <div class="stat-value">${fmt(currentMonthExpenses||0)}</div>
      <div class="stat-sub">${topExpenseCategory?`بیشترین: ${escapeHtml(topExpenseCategory[0])}`:'بدون هزینه ثبت‌شده'}</div>
    </button>
    <button type="button" class="stat-card ${monthlyCashProfit>=0?'s-accent':'s-red'} finance-kpi-btn" onclick="openFinanceDestination('income')">
      <div class="stat-label"><span>مانده خالص</span></div>
      <div class="stat-value">${fmt(monthlyCashProfit)}</div>
      <div class="stat-sub">${netDebt > 0 ? `طلب باز مشتریان: ${fmt(netDebt)}` : 'درآمد دریافت‌شده − هزینه پرداخت‌شده'}</div>
    </button>
    <button type="button" class="stat-card s-blue finance-kpi-btn" onclick="openFinancialAccounts()">
      <div class="stat-label"><span>موجودی حساب‌ها</span></div>
      <div class="stat-value">${acctSummary.count ? fmt(acctSummary.totalBalance) : '—'}</div>
      <div class="stat-sub">${acctSummary.count ? `${fa(acctSummary.count)} حساب فعال · بانک و صندوق` : 'کلیک برای تعریف حساب مالی'}</div>
    </button>
  </div>
  </section>

  <section class="finance-panel finance-alerts" aria-label="پیگیری‌های مالی">
    <div class="finance-section-head">
      <h3>پیگیری‌های مالی</h3>
      ${financialAlerts.length ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openDashboardAllAlerts()">مشاهده همه${financialAlerts.length>visibleAlerts.length?` (${fa(financialAlerts.length)})`:''}</button>` : ''}
    </div>
    ${visibleAlerts.length
      ? visibleAlerts.map(item => _dashboardAlertRowHtml(item, financialAlerts.indexOf(item))).join('')
      : '<div class="finance-alerts-empty">✓ مورد مالی فوری برای پیگیری نیست</div>'}
  </section>

  <section class="finance-panel finance-trend" aria-label="روند مالی">
    <div class="finance-section-head">
      <div>
        <h3>روند مالی</h3>
        <div class="finance-trend-legend"><span class="is-income">درآمد</span><span class="is-expense">هزینه</span></div>
      </div>
      <div class="finance-range" role="group" aria-label="بازه نمودار">
        ${[3,6,12].map(n => `<button type="button" class="finance-range-btn ${trendMonths===n?'is-active':''}" onclick="changeDashboardTrendRange(${n})">${fa(n)} ماه</button>`).join('')}
      </div>
    </div>
    <div class="finance-trend-chart">${financialTrendHtml}</div>
    <div class="finance-trend-detail">
      <div id="finance-trend-detail-label">${escapeHtml(selectedTrendMonth?.label || '')}</div>
      <div id="finance-trend-detail" class="finance-trend-detail-grid">${_dashboardTrendDetailHtml(selectedTrendMonth)}</div>
    </div>
  </section>

  <details class="finance-fold" open>
    <summary>
      <span>
        <b>خلاصه هزینه‌ها</b>
        <small>${topExpenseCategory ? `دسته اصلی: ${escapeHtml(topExpenseCategory[0])}` : 'هنوز هزینه‌ای ثبت نشده'}</small>
      </span>
      <strong style="color:var(--red)">${fmt(currentMonthExpenses||0)}</strong>
    </summary>
    <div class="finance-fold-body">
      <div class="detail-row"><span class="detail-key">هزینه ${escapeHtml(currentMonthLabel||'ماه جاری')}</span><span class="detail-val" style="color:var(--red)">${fmt(currentMonthExpenses||0)} ${_curLabel()}</span></div>
      <div class="detail-row"><span class="detail-key">تغییر نسبت به ماه قبل</span><span class="detail-val" style="color:${expenseChangePercent>0?'var(--red)':'var(--green)'}">${previousMonthExpenses?`${expenseChangePercent>=0?'▲':'▼'} ${fa(Math.abs(expenseChangePercent))}٪`:'—'}</span></div>
      ${expenseBreakdown.map(([category, amount]) => `<div class="detail-row"><span class="detail-key">${escapeHtml(category)}</span><span class="detail-val">${fmt(amount)} ${_curLabel()}</span></div>`).join('')}
      <div class="finance-fold-actions"><button class="btn btn-ghost btn-sm" onclick="openExpenseManager()">مدیریت هزینه‌ها</button></div>
    </div>
  </details>

  <details class="finance-fold">
    <summary>
      <span>
        <b>گزارش‌ها</b>
        <small>بدهکاران، درآمد ماهانه، بودجه و پیش‌بینی</small>
      </span>
    </summary>
    <div class="finance-fold-body">
      ${budgetDashboardHtml(currentJalaliYear,currentJalaliMonth)}
      ${cashForecastDashboardHtml()}
  <div class="dash-grid">
    <div class="detail-section">
      <h3>توزیع پکیج‌ها / خدمات</h3>
      ${pkgDistribution.filter(p=>p.count>0).map(p => `
        <div class="bar-item">
          <div class="bar-label">
            <span>${escapeHtml(p.label)}</span>
            <span style="font-weight:600;color:var(--text)">${fa(p.count)} نفر</span>
          </div>
          <div class="progress-bar">
            <div class="progress-fill" style="width:${totalStudents ? p.count/totalStudents*100 : 0}%;background:${p.color}"></div>
          </div>
        </div>`).join('') || '<p style="color:var(--text3);font-size:12px">پکیجی ثبت نشده</p>'}
    </div>

    <div class="detail-section">
      <h3>بدهکاران</h3>
      ${debtors.length === 0
        ? '<div style="color:var(--green);font-size:13px;padding:8px 0">✓ همه تسویه هستند</div>'
        : `<div class="stu-table-wrap dashboard-debtors-wrap">
            <table>
              <thead>
                <tr>
                  <th>نام</th>
                  <th>پکیج</th>
                  <th>قرارداد کل</th>
                  <th>مانده حساب</th>
                </tr>
              </thead>
              <tbody>
                ${debtors.slice(0, _debtorsShown()).map(_dashboardDebtorRowHtml).join('')}
              </tbody>
            </table>
          </div>${_dashboardDebtorsMoreHtml()}`}
    </div>
  </div>

  ${familyGroups.length > 0 ? `
  <div class="detail-section" style="margin-top:14px">
    <h3>👨‍👩‍👧 مانده حساب‌های مشترک</h3>
    ${familyGroups.map(f => `
      <div class="detail-row">
        <span class="detail-key">${escapeHtml(f.name)} (${fa(f.members.length)} نفر)</span>
        <span class="detail-val">${familyBalanceHtml(f.totalBalance)}</span>
      </div>`).join('')}
  </div>` : ''}

  ${topEarners.length > 0 ? `
  <div class="detail-section" id="top-earners-box" style="margin-top:14px">${_topEarnersSectionHtml(topEarners, familyGroups)}</div>` : ''}

  <div class="detail-section" id="dashboard-income-report" style="margin-top:14px;scroll-margin-top:18px">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px">
      <h3 style="margin:0">📅 گزارش درآمد ماهانه</h3>
      <label style="display:flex;align-items:center;gap:7px;font-size:11px;color:var(--text2)">
        <span>انتخاب سال</span>
        <select class="form-select" aria-label="انتخاب سال گزارش درآمد" onchange="changeDashboardIncomeYear(this.value)" style="width:auto;min-width:108px;padding:7px 30px 7px 10px">
          ${incomeYears.map(year => `<option value="${year}" ${year===selectedIncomeYear?'selected':''}>${fa(year)}</option>`).join('')}
        </select>
      </label>
    </div>
    <div class="stats-row" style="margin-bottom:14px">
      <div class="stat-card s-green">
        <div class="stat-label">درآمد ${escapeHtml(selectedFocusMonth.label)}${selectedIncomeYear===currentJalaliYear?' (ماه جاری)':''}</div>
        <div class="stat-value">${fmt(selectedFocusMonth.total)}</div>
        <div class="stat-sub">${_curLabel()}</div>
      </div>
      <div class="stat-card s-accent">
        <div class="stat-label">جمع درآمد سال ${fa(selectedIncomeYear)}</div>
        <div class="stat-value">${fmt(selectedYearTotal)}</div>
        <div class="stat-sub">${_curLabel()} — مناسب گزارش پایان سال</div>
      </div>
    </div>
    ${selectedYearMonths.map((m, index) => `
        <div class="detail-row" ${index >= 6 ? 'data-monthly-income-extra style="display:none"' : ''}>
          <span class="detail-key">${escapeHtml(m.label)}${selectedIncomeYear===currentJalaliYear && m.jm===currentJalaliMonth ? ' <span style="color:var(--accent2);font-size:10px">(ماه جاری)</span>' : ''}</span>
          <span class="detail-val amount-paid">${fmt(m.total)} ${_curLabel()}</span>
        </div>`).join('')}
    ${selectedYearMonths.length > 6 ? `
      <div style="display:flex;justify-content:center;padding-top:12px">
        <button type="button" class="btn btn-ghost btn-sm" aria-expanded="false" onclick="toggleMonthlyIncome(this)">مشاهده ادامه</button>
      </div>` : ''}
  </div>
    </div>
  </details>
  </div>
  `;
  // Keep the user's expanded sections open across repaints (filter clicks,
  // background sync finishing).
  const content = document.getElementById('content');
  const openFolds = content && content.querySelector('.finance-dashboard')
    ? [...content.querySelectorAll('.finance-dashboard details.finance-fold')].map(d => d.open)
    : null;
  setContent(html);
  if (openFolds && content) {
    content.querySelectorAll('.finance-dashboard details.finance-fold').forEach((d, i) => {
      if (i < openFolds.length) d.open = openFolds[i];
    });
  }
}

// ════════════════════════════════════════════════════════════════════════════
// STAFF / MEMBER ACCOUNTS — separate from students
// ════════════════════════════════════════════════════════════════════════════
let STAFF_ROLES = [];
let _staffReturnToTodoAfterSave = false;
let _staffTrendSelectedId = null;

function staffIsPersonnel(s) {
  return ['personnel', 'partner'].includes(s?.person_type || 'personnel');
}

function staffIsActive(s) {
  return s?.is_active !== false && s?.is_active !== 0;
}

async function setStaffActive(id, active) {
  const s = (_db.staff || []).find(x => String(x.id) === String(id));
  if (!s) return;
  const name = `${s.name || ''} ${s.lname || ''}`.trim();
  if (!active) {
    const ok = await tpConfirm(`همکاری «${name}» پایان یابد؟ همه پرداخت‌ها، هزینه‌ها و سوابق او حفظ می‌شود؛ فقط یادآوری‌های پرداخت حقوق آینده‌اش حذف می‌شود و از «جمع حقوق ثابت ماهانه» کنار می‌رود.`);
    if (!ok) return;
  } else if (!await tpConfirm(`همکاری «${name}» از سر گرفته شود؟ برای ساخت دوباره یادآوری حقوق، حساب‌وکتاب او را ویرایش کن.`)) return;
  await window.api.staff.setActive({ id: s.id, active: !!active });
  showToast(active ? 'همکاری از سر گرفته شد ✓' : 'پایان همکاری ثبت شد ✓', 'success');
  await renderStaff();
}

const STAFF_WORK_MODES = {
  onsite: { label: 'حضوری', hint: 'برای شروع کار، موقعیت محل کار و سلفی لازم است.' },
  remote: { label: 'دورکار ساعتی', hint: 'موقعیت و عکس لازم نیست. شروع و پایان را خودش می‌زند، گزارش کار می‌فرستد و شما ساعتش را تأیید می‌کنید.' },
  project: { label: 'پروژه‌ای / فریلنسر', hint: 'ساعت ثبت نمی‌شود و دکمه شروع را نمی‌بیند. پرداخت از روی نقش‌ها و تعداد کار است.' },
};
function staffWorkMode(s) {
  return STAFF_WORK_MODES[s?.work_mode] ? s.work_mode : 'onsite';
}
function _syncStaffWorkModeHint() {
  const hint = document.getElementById('st-work-mode-hint');
  if (hint) hint.textContent = STAFF_WORK_MODES[document.getElementById('st-work-mode')?.value]?.hint || '';
}

// The one salary cell of the staff list: what is left this month, or why it is not known yet.
function staffMonthPayHtml(s, isPaid) {
  const paid = s.paidThisMonthAmount || 0;
  const left = s.remainingThisMonth || 0;
  const money = n => `<span class="amount amount-neutral">${fmt(n)} ${_curShort()}</span>`;
  const sub = text => `<div class="staff-month-sub">${text}</div>`;
  if (s.counts_missing) return `${left > 0 ? money(left) : ''}<div style="font-size:12px;color:var(--amber);white-space:normal">کارکرد این ماه ثبت نشده</div>`;
  if (left > 0) return money(left) + (paid > 0 ? sub(`پرداخت‌شده: ${fmt(paid)}`) : '');
  if (isPaid || paid > 0) return `<span class="amount amount-paid">تسویه ✓</span>${paid > 0 ? sub(`${fmt(paid)} ${_curShort()}`) : ''}`;
  return money(0);
}

function staffPersonTypeLabel(s) {
  return staffIsPartner(s) ? 'همکار پروژه‌ای' : staffIsPersonnel(s) ? 'پرسنل' : 'عضو';
}

let _staffListFilter = 'active';
function setStaffListFilter(mode) {
  _staffListFilter = mode === 'ended' ? 'ended' : 'active';
  renderStaff();
}

function _staffHubOpenTasksCount() {
  if (typeof _todoStaffOpenCount === 'function') return _todoStaffOpenCount();
  const todos = Array.isArray(_db && _db.todos) ? _db.todos : [];
  const todayKey = typeof _jalaliToday === 'function' ? _jalaliToday() : '';
  let cnt = 0;
  for (let i = 0; i < todos.length; i++) {
    const t = todos[i];
    if (!t || t.archived || t.done || t.status === 'skipped') continue;
    if (typeof _todoIsStaffAssignedTask === 'function' && !_todoIsStaffAssignedTask(t)) continue;
    const d = (typeof _todoScheduledDate === 'function' ? _todoScheduledDate(t) : (t.date_jalali || ''));
    const k = d && typeof _jalaliKey === 'function' ? _jalaliKey(d) : '';
    if (!k || !todayKey || k <= todayKey) cnt++;
  }
  return cnt;
}

function _staffHubAvailableTabs() {
  const tabs = ['members'];
  if (typeof _todoCanOpenStaffTasksTab === 'function' && _todoCanOpenStaffTasksTab()) tabs.push('tasks');
  if (!(typeof _isTeamGuest === 'function' && _isTeamGuest())) tabs.push('access');
  return tabs;
}

function setStaffHubTab(tab) {
  window._staffProfileId = null;
  window._staffHubTab = tab;
  renderStaff();
}

function _staffHubNavHtml(activeTab) {
  const avail = _staffHubAvailableTabs();
  const activeCount = (_db.staff || []).filter(staffIsActive).length;
  const openTasks = avail.includes('tasks') ? _staffHubOpenTasksCount() : 0;
  const teamCount = avail.includes('access') ? (_db.team_members || []).filter(m => m && m.status !== 'حذف‌شده').length : 0;
  const defs = [
    { key: 'members', icon: '🧑‍💼', label: 'اعضا و حقوق', badge: activeCount > 0 ? fa(activeCount) : '', badgeCls: 'is-muted' },
    { key: 'tasks',   icon: '✅', label: 'کارهای تیم', badge: openTasks > 0 ? fa(openTasks) : '', badgeCls: 'is-warn' },
    { key: 'access',  icon: '🔐', label: 'دسترسی هم‌تیمی‌ها', badge: teamCount > 0 ? fa(teamCount) : '', badgeCls: 'is-muted' },
  ].filter(d => avail.includes(d.key));
  return `<nav class="staff-hub-nav" role="tablist" aria-label="بخش‌های پرسنل و همکاران">${defs.map(d => {
    const on = activeTab === d.key;
    return `<button type="button" role="tab" aria-selected="${on ? 'true' : 'false'}" class="staff-hub-btn${on ? ' active' : ''}" onclick="setStaffHubTab('${d.key}')"><span class="staff-hub-ic">${d.icon}</span><span class="staff-hub-lbl">${d.label}</span>${d.badge ? `<span class="staff-hub-badge ${d.badgeCls}">${d.badge}</span>` : ''}</button>`;
  }).join('')}</nav>`;
}

// زیر «پرداختی این ماه»: پاداش و جریمه جدا، و اگر هزینه حقوق همین ماه عدد دیگری است، علتش.
function _staffPaidNotesHtml({ paidThisMonth, bonusThisMonth, penaltyThisMonth, payrollExpense }) {
  const parts = [bonusThisMonth ? `پاداش و پروژه ${fmt(bonusThisMonth)}` : '', penaltyThisMonth ? `جریمه ${fmt(penaltyThisMonth)}` : ''].filter(Boolean);
  const gap = payrollExpense == null ? 0 : payrollExpense - paidThisMonth;
  return `<div class="stat-sub">پول پرداخت‌شده به پرسنل</div>${parts.length ? `<div class="stat-sub">ثبت‌شده، جدا از این عدد: ${parts.join(' · ')}</div>` : ''}${
    gap ? `<div class="stat-sub">هزینه حقوق این ماه: ${fmt(payrollExpense)} (${gap > 0 ? `${fmt(gap)} هزینه حقوقِ دستی` : `${fmt(-gap)} پرداخت بدون هزینه`})</div>` : ''}`;
}

async function renderStaff() {
  const availTabs = _staffHubAvailableTabs();
  let hubTab = window._staffHubTab || 'members';
  if (!availTabs.includes(hubTab)) hubTab = availTabs[0] || 'members';
  window._staffHubTab = hubTab;
  const hubNav = _staffHubNavHtml(hubTab);

  if (hubTab === 'tasks') {
    if (typeof _todoStaffDashboardHtml !== 'function' && typeof _tpEnsureChunk === 'function') {
      try { await _tpEnsureChunk('app-todos.js'); } catch (e) {}
    }
    if (typeof _todosInit === 'function') _todosInit();
    updateTopbarActions(`<button type="button" class="btn btn-ghost btn-sm todo-archive-btn" onclick="openTodoArchive()" title="بایگانی کارها" aria-label="بایگانی کارها">📦</button>`);
    const body = typeof _todoStaffDashboardHtml === 'function'
      ? `${typeof _todoCalendarResponsiveCss === 'function' ? _todoCalendarResponsiveCss() : ''}<div class="todo-calendar-shell">${_todoStaffDashboardHtml()}</div>`
      : '<div class="empty"><span>✅</span>بارگذاری کارهای پرسنل ممکن نشد</div>';
    setContent(hubNav + body);
    return;
  }

  if (hubTab === 'members' && window._staffProfileId != null) {
    await _tpEnsureChunk('app-partners.js');
    await renderPartnerProfile();
    return;
  }

  if (hubTab === 'access') {
    updateTopbarActions('');
    const body = typeof _teamSettingsHtml === 'function' ? _teamSettingsHtml() : '';
    setContent(`${hubNav}<div class="staff-access-pane">${body}</div>`);
    return;
  }

  updateTopbarActions('');
  STAFF_ROLES = await window.api.staffRoles.getAll();
  const staffList = (await window.api.staff.getAll())
    .map((s, i) => ({ s, i }))
    .sort((a, b) => (staffIsActive(a.s) === staffIsActive(b.s) ? a.i - b.i : (staffIsActive(a.s) ? -1 : 1)))
    .map(x => x.s);
  const activeStaffList = staffList.filter(staffIsActive);
  const endedStaffList = staffList.filter(s => !staffIsActive(s));
  if (endedStaffList.length === 0) _staffListFilter = 'active';
  const shownStaff = _staffListFilter === 'ended' ? endedStaffList : activeStaffList;
  // نوار «همه / پرسنل / همکاران»، کارت همکارها و رتبه‌بندی در app-partners.js است.
  await _tpEnsureChunk('app-partners.js');
  if (staffList.some(staffIsPartner)) await _partnerPrepare();
  if (currentPage !== 'staff' || window._staffProfileId != null) return;
  const peopleBar = shownStaff.length ? _staffPeopleBarHtml(shownStaff) : '';
  const people = shownStaff.length ? _partnerView.people : 'all';
  const matched = shownStaff.filter(_staffPeopleMatches);
  const partners = matched.filter(staffIsPartner);
  const visibleStaff = matched.filter(s => !staffIsPartner(s) && (people === 'all' || (people === 'member') !== staffIsPersonnel(s)));
  const activePartnerCount = activeStaffList.filter(staffIsPartner).length;
  const activePersonnelCount = activeStaffList.filter(staffIsPersonnel).length - activePartnerCount;
  const activeMemberCount = activeStaffList.length - activePersonnelCount - activePartnerCount;
  const dash = await window.api.staff.getDashboard();
  const reminders = await window.api.staffReminders.getAll();
  const remByStaff = {};
  reminders.forEach(r => { if (!remByStaff[r.staff_id]) remByStaff[r.staff_id] = r; });
  const today = jalaliKey(formatJalali(...todayJalali()));
  const curMonthName = DateService.monthName(DateService.currentMonth().m);

  _scheduleFeedbackRefresh();
  const feedbackScope = escapeHtml(_feedbackScope());
  let html = `${hubNav}
  <div class="tp-page-head-bar">
    ${endedStaffList.length ? `<div class="staff-status-tabs" role="tablist" aria-label="فیلتر وضعیت همکاری">
      <button type="button" class="btn btn-sm ${_staffListFilter==='active'?'btn-primary':'btn-ghost'}" onclick="setStaffListFilter('active')">فعال (${fa(activeStaffList.length)})</button>
      <button type="button" class="btn btn-sm ${_staffListFilter==='ended'?'btn-primary':'btn-ghost'}" onclick="setStaffListFilter('ended')">پایان همکاری (${fa(endedStaffList.length)})</button>
    </div>` : '<strong>پرسنل و همکاران</strong>'}
    ${!_isTeamGuest() ? '<button class="btn btn-primary tp-mobile-fab" onclick="openAddStaffChoice()">+ پرسنل جدید</button>' : ''}
  </div>
  <div data-feedback-alerts data-feedback-scope="${feedbackScope}"></div>
  <div class="stats-row stats-bento">
    <div class="stat-card s-accent">
      <div class="stat-label">پرسنل و اعضای فعال</div>
      <div class="stat-value">${fa(dash.totalStaff)}</div>
      <div class="stat-sub">${fa(activePersonnelCount)} پرسنل، ${activePartnerCount ? `${fa(activePartnerCount)} همکار، ` : ''}${fa(activeMemberCount)} عضو${endedStaffList.length ? ` · ${fa(endedStaffList.length)} پایان همکاری` : ''}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">جمع حقوق ثابت ماهانه</div>
      <div class="stat-value">${fmt(dash.totalMonthlySalary)}</div>
      <div class="stat-sub">${_curLabel()}</div>
    </div>
    <div class="stat-card s-green">
      <div class="stat-label">پرداختی این ماه</div>
      <div class="stat-value">${fmt(dash.paidThisMonth)}</div>
      ${_staffPaidNotesHtml(dash)}
    </div>
    <div class="stat-card">
      <div class="stat-label">یادآوری‌های باز</div>
      <div class="stat-value" style="color:${dash.upcomingReminders>0?'var(--amber)':'var(--text)'}">${fa(dash.upcomingReminders)}</div>
      <div class="stat-sub">⏰ پرداخت حقوق</div>
    </div>
  </div>

  <div id="staff-requests">${_staffRequestsBoxHtml()}</div>
  ${peopleBar}
  ${people === 'partner' || (people === 'all' && partners.length) ? `<div class="staff-accounts-table">${_partnerListHtml(partners)}</div>` : ''}`;
  if (people === 'partner') {
    // رتبه‌بندی همکاران تنها؛ جدول حقوق و یادآوری‌هایش مربوط به پرسنل است.
    setContent(html);
    if (!_isTeamGuest()) refreshStaffShifts();
    void _refreshStaffRequests();
    return;
  }
  html += `<div class="table-card staff-accounts-table tbl-responsive">
    <div class="table-header">
      <div class="title-wrap">
        <span class="title">لیست پرسنل و اعضا</span>
        <span class="subtitle">${fa(activeStaffList.length - activePartnerCount)} نفر فعال${endedStaffList.length ? ` · ${fa(endedStaffList.length)} پایان همکاری` : ''}</span>
      </div>
      ${!_isTeamGuest()?'<button class="btn btn-ghost btn-sm" onclick="openWorksite()">تعیین محل کار</button>':''}
      <button class="btn btn-ghost btn-sm" style="margin-inline-start:auto" onclick="openManageRoles()">🏷 مدیریت نقش‌ها</button>
      ${!_isTeamGuest()?'<button class="btn btn-ghost btn-sm" onclick="openStaffGuide()">📜 قوانین و انتظارات</button>':''}
    </div>
    <table>
      <thead><tr><th>نام</th><th>حقوق ${curMonthName}</th><th>سررسید</th><th>عملیات</th></tr></thead>
      <tbody>`;

  if (visibleStaff.length === 0) {
    html += `<tr><td colspan="4"><div class="empty"><span>🧑‍💼</span>${_staffListFilter === 'ended' ? 'موردی با وضعیت پایان همکاری وجود ندارد' : 'هنوز پرسنل یا عضو فعالی ثبت نشده'}</div></td></tr>`;
  } else {
    visibleStaff.forEach((s,i) => {
      // سررسید این ماه = تاریخ سررسید یادآوری
      const rem = remByStaff[s.id];
      const dueDateCell = rem ? DateService.disp(rem.due_date_jalali) : '';

      // Status: is this staff member already paid for the current cycle?
      const isPaid = !!s.paid_this_month;

      const rowMenuId = `staff-menu-${s.id}`;
      const ended = !staffIsActive(s);
      html += `<tr${ended ? ' class="staff-row-ended"' : ''}>
        <td data-label="نام">
          <div class="name-cell">
            <button type="button" class="staff-avatar-edit" onclick="openStaffModal(${Number(s.id)})" aria-label="ویرایش ${escapeHtml([s.name, s.lname].filter(Boolean).join(' '))}" title="ویرایش پرسنل"><span id="shift-avatar-${s.id}">${avatar(s.name, i)}</span><span class="staff-avatar-pencil" aria-hidden="true">✎</span></button>
            <div><div style="font-weight:500">${staffIsPersonnel(s) && _partnerCanSee() ? `<button type="button" class="staff-name-link" onclick="openStaffProfile('${_tpOnclickStr(String(s.id))}')">${escapeHtml(s.name)} ${escapeHtml(s.lname)}</button>` : `${escapeHtml(s.name)} ${escapeHtml(s.lname)}`}${ended ? ' <span class="tag staff-ended-tag">پایان همکاری</span>' : ''}</div>
              ${staffIsPersonnel(s) ? `<div style="font-size:12px;color:var(--text2)">${escapeHtml([(s.roles||[]).map(r=>r.role_label).filter(Boolean).join('، ') || 'بدون نقش', staffWorkMode(s) !== 'onsite' ? STAFF_WORK_MODES[staffWorkMode(s)].label : ''].filter(Boolean).join(' · '))}</div>
                ${!_isTeamGuest() ? `<div id="shift-info-${s.id}" style="font-size:11px;white-space:normal"></div>` : ''}
                ${!_isTeamGuest() && !ended && !_teamMemberForStaff(s)
                  ? `<button type="button" class="staff-invite-link" onclick="openStaffInvite('${escapeHtml(String(s.id))}')">دعوت به برنامه</button>` : ''}
                ${!_isTeamGuest() && !ended && _teamMemberForStaff(s) ? `<div class="staff-guide-state" data-guide-staff="${escapeHtml(String(s.id))}"></div>` : ''}` : '<div style="font-size:12px;color:var(--text2)">عضو پرداختی</div>'}
              <div data-feedback-staff="${Number(s.id)}" data-feedback-scope="${feedbackScope}"></div>
              ${ended && s.ended_at ? `<div class="name-cell-sub">از ${escapeHtml(s.ended_at)}</div>` : ''}</div>
          </div>
        </td>
        <td data-label="حقوق ${curMonthName}">${ended
          ? '<span style="color:var(--text3)">—</span>'
          : `<div>${staffMonthPayHtml(s, isPaid)}</div>`}</td>
        <td data-label="سررسید" style="font-size:12px;color:var(--text2)">${dueDateCell}</td>
        <td data-label="عملیات" class="staff-actions-cell">
          <div class="staff-row-action-wrap">
          ${!ended && !isPaid ? (s.counts_missing
            ? `<button type="button" class="btn btn-ghost btn-sm" style="white-space:nowrap" onclick="openStaffCounts(${s.id})">ثبت کارکرد</button>`
            : `<button type="button" class="btn btn-primary btn-sm staff-pay-btn" onclick="openSalaryTransfer(${s.id})">پرداخت</button>`) : ''}
          <div class="row-menu">
            <button class="row-menu-btn" onclick="toggleRowMenu(event,'${rowMenuId}')">⋮</button>
            <div class="row-menu-panel" id="${rowMenuId}">
              ${!isPaid ? `<div class="row-menu-item" onclick="openSalaryTransfer(${s.id})">💳 واریز حقوق</div><div class="row-menu-item" onclick="payStaffSalary(${s.id}, ${escapeAttr((s.name) + ' ' + (s.lname))})">✓ ثبت دستی پرداخت</div>` : `<div class="row-menu-item" onclick="payStaffSalary(${s.id}, ${escapeAttr((s.name) + ' ' + (s.lname))})">✓ ثبت پرداخت اصلاحی</div>`}
              <div class="row-menu-item" onclick="openStaffDetail(${s.id})">📊 جزئیات و آمار</div>
              ${s.card_number ? `<div class="row-menu-item" onclick="copyToClipboard('${(s.card_number||'').replace(/\D/g,'')}', 'شماره کارت کپی شد ✓')">📋 کپی شماره کارت</div>` : ''}
              ${staffIsPersonnel(s) && !_isTeamGuest() ? `<div class="row-menu-item" onclick="openStaffShifts(${Number(s.id)})">فعالیت‌ها</div>` : ''}
              <div class="row-menu-item" onclick="openStaffModal(${s.id})">✏️ حساب و کتاب</div>
              ${!_isTeamGuest() ? `<div class="row-menu-item" onclick="openStaffConvert('${_tpOnclickStr(String(s.id))}')">⇄ تبدیل به همکار پروژه‌ای</div>` : ''}
              <div class="row-menu-item" onclick="openSetStaffPassword(${s.id})">🔐 تغییر رمز</div>
              <div class="row-menu-item" onclick="setStaffActive(${s.id}, ${ended ? 'true' : 'false'})">${ended ? '▶ ازسرگیری همکاری' : '⏹ پایان همکاری'}</div>
              <div class="row-menu-divider"></div>
              <div class="row-menu-item danger" onclick="deleteStaff(${s.id}, ${escapeAttr((s.name) + ' ' + (s.lname))})">🗑 حذف</div>
            </div>
          </div>
          </div>
        </td>
      </tr>`;
    });
  }
  html += `</tbody></table></div>`;

  // ── Salary reminders ────────────────────────────────────────────────────
  const isRemPaid = r => !!(r.settled_by_payments || r.paid_this_month || r.paid_for_due_month);
  const openReminders = reminders.filter(r => !isRemPaid(r));
  const paidReminders = reminders.filter(isRemPaid);
  const renderRemRow = r => {
    const du = r.days_until;
    let statusBadge;
    if (r.settled_by_payments) {
      statusBadge = `<span class="status status-ok">تسویه کامل شد ✓</span>`;
    } else if (r.paid_this_month || r.paid_for_due_month) {
      statusBadge = `<span class="status status-ok">پرداخت شد ✓ — ${fa(Math.abs(du))} روز تا سررسید آینده</span>`;
    } else if (du < 0) {
      statusBadge = `<span class="status status-debt">${fa(Math.abs(du))} روز تاخیر در پرداخت</span>`;
    } else if (du <= 3) {
      statusBadge = `<span class="status" style="color:var(--amber);font-weight:600">به زمان واریز حقوق نزدیک می‌شویم (${fa(du)} روز مانده)</span>`;
    } else {
      const months = Math.floor(du/30), remDays = du%30;
      const remainText = months>0 ? (remDays>0?`${fa(months)} ماه و ${fa(remDays)} روز مانده`:`${fa(months)} ماه مانده`) : `${fa(remDays)} روز مانده`;
      statusBadge = `<span class="status" style="color:var(--green)">هنوز نرسیده (${remainText})</span>`;
    }
    const remMenuId = `rem-menu-${r.id}`;
    return `<tr>
      <td style="font-weight:500">${escapeHtml(r.name)} ${escapeHtml(r.lname)}</td>
      <td style="font-size:12px">${DateService.disp(r.due_date_jalali)}</td>
      <td>${r.counts_missing && !(r.live_amount > 0) ? '' : `<span class="amount" style="${du<0&&!isRemPaid(r)?'color:var(--red);font-weight:700':''}">${fmt(r.live_amount)} ${_curShort()}</span>`}${r.counts_missing ? `<div style="font-size:12px;color:var(--amber);white-space:normal">کارکرد این ماه ثبت نشده</div>` : ''}</td>
      <td style="font-size:11px;color:var(--text2)">${r.repeat_months>0?`هر ${fa(r.repeat_months)} ماه`:'یک‌بار'}</td>
      <td>${statusBadge}</td>
      <td>
        <div class="row-menu">
          <button class="row-menu-btn" onclick="toggleRowMenu(event,'${remMenuId}')">⋮</button>
          <div class="row-menu-panel" id="${remMenuId}">
            <div class="row-menu-item" onclick="openStaffDetail(${r.staff_id})">📊 جزئیات</div>
            <div class="row-menu-item" onclick="openEditStaffReminder(${r.id})">✏️ ویرایش</div>
            <div class="row-menu-divider"></div>
            <div class="row-menu-item danger" onclick="deleteStaffReminder(${r.id})">🗑 حذف</div>
          </div>
        </div>
      </td>
    </tr>`;
  };
  html += `<div class="table-card"><div class="table-header"><div class="title-wrap"><span class="title">⏰ یادآوری‌های پرداخت حقوق</span><span class="subtitle">${openReminders.length ? `${fa(openReminders.length)} سررسید در انتظار` : (reminders.length ? 'همه سررسیدهای این دوره پرداخت شده‌اند' : 'یادآوری سررسیدی ثبت نشده')}${paidReminders.length ? ` · ${fa(paidReminders.length)} پرداخت‌شده` : ''}</span></div><button class="btn btn-primary btn-sm" style="margin-inline-start:auto" onclick="openAddStaffReminder()">+ یادآوری حقوق</button></div>`;
  if (reminders.length === 0) {
    html += `<div class="empty"><span>⏰</span>یادآوری‌ای ثبت نشده — با ثبت پرداخت برای یک نفر، یادآوری به‌صورت خودکار اینجا اضافه می‌شود</div>`;
  } else {
    if (openReminders.length) {
      html += `<table><thead><tr><th>پرسنل/عضو</th><th>سررسید آینده</th><th>مانده قابل پرداخت</th><th>تکرار</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>${openReminders.map(renderRemRow).join('')}</tbody></table>`;
    } else {
      html += `<div class="staff-rem-all-paid">✓ همه یادآوری‌های حقوق این دوره پرداخت شده‌اند.</div>`;
    }
    if (paidReminders.length) {
      html += `<details class="staff-paid-rem-fold"><summary>پرداخت‌شده‌ها (${fa(paidReminders.length)})</summary><table><thead><tr><th>پرسنل/عضو</th><th>سررسید آینده</th><th>مانده قابل پرداخت</th><th>تکرار</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>${paidReminders.map(renderRemRow).join('')}</tbody></table></details>`;
    }
  }
  html += `</div>`;

  // ── Salary payment history & trend hub (collapsible, 2 tabs) ─────────────
  const paidHistory = await window.api.staffMonthly.getAllPaid();
  const allTrends = await window.api.staffMonthly.getTrends();
  const personnelIds = new Set(staffList.filter(s => staffIsPersonnel(s) && !staffIsPartner(s)).map(s => +s.id));
  const trends = allTrends.filter(t => personnelIds.has(+t.staff_id));
  html += _buildStaffPayrollHubHtml(paidHistory, trends);

  setContent(html);
  if (!_isTeamGuest()) { refreshStaffShifts(); void _refreshStaffGuideStates(); }
  void _refreshStaffRequests();
}

// ── قوانین مجموعه و انتظارات (۱۴۰۵/۱۰/۰۱) ──────────────────────────────────────
// در جدول جدا روی سرور است، نه در سند میزکار؛ تا پرسنل فقط بخش خودشان را بگیرند.
const STAFF_GUIDE_SAMPLES = [
  { title: 'ساعت پاسخ‌گویی', text: 'در ساعت کاری، پیام‌های کاری حداکثر تا ۲ ساعت جواب داده می‌شود.' },
  { title: 'خبر دادن تأخیر یا غیبت', text: 'تأخیر را همان لحظه و غیبت را حداقل از روز قبل به مدیر خبر بده.' },
  { title: 'حفظ اطلاعات مشتری', text: 'شماره، قرارداد و اطلاعات مشتری بیرون از مجموعه فرستاده یا نگه داشته نمی‌شود.' },
  { title: 'گزارش به‌موقع کار', text: 'نتیجه هر کار همان روز ثبت می‌شود و اگر کاری عقب می‌افتد، قبل از موعد خبر بده.' },
];
let _staffGuide = null;

async function _loadStaffGuide() {
  const response = await _apiFetch('/api/staff/guide?' + _feedbackScope());
  if (!response.ok) throw new Error('بارگیری قوانین انجام نشد. اینترنت را بررسی کن و دوباره بزن.');
  return response.json();
}

function _staffGuideAck(guide, staff) {
  const member = _teamMemberForStaff(staff);
  const email = String(member?.email || '').trim().toLowerCase();
  const own = guide.acks.filter(a => a.staff_id === String(staff.id) || (email && a.member_email === email));
  return own.find(a => a.version === guide.rules.version) || own[0] || null;
}

function _paintStaffGuideStates(guide) {
  document.querySelectorAll('[data-guide-staff]').forEach(el => {
    const staff = (_db.staff || []).find(s => String(s.id) === el.dataset.guideStaff);
    if (!staff || !guide.rules.items.length) { el.textContent = ''; return; }
    const ok = _staffGuideAck(guide, staff)?.version === guide.rules.version;
    el.classList.toggle('is-ok', ok);
    el.classList.toggle('is-wait', !ok);
    el.textContent = ok ? '✓ قوانین تأیید شد' : '⏳ منتظر مطالعه قوانین';
  });
}

async function _refreshStaffGuideStates() {
  if (!document.querySelector('[data-guide-staff]')) return;
  try {
    const scope = _feedbackScope();
    const guide = await _loadStaffGuide();
    if (scope === _feedbackScope()) _paintStaffGuideStates(guide);
  } catch (e) {}
}

async function openStaffGuide() {
  try {
    const scope = _feedbackScope();
    const [guide, roles] = await Promise.all([
      _loadStaffGuide(), window.api.staffRoles.getAll(), _ensureDocumentParts(['instructions']),
    ]);
    if (scope !== _feedbackScope()) return;
    STAFF_ROLES = roles;
    const people = (_db.staff || []).filter(s => staffIsActive(s) && staffIsPersonnel(s));
    _staffGuide = { ...guide, scope, tab: 'rules', people, role: String(roles[0]?.id ?? ''), person: String(people[0]?.id ?? ''), requestAck: false };
    openModal('📜 قوانین و انتظارات', '<div id="staff-guide-body"></div>', [
      { label: 'ذخیره', cls: 'btn-primary', action: 'saveStaffGuide()' },
      { label: 'بستن', cls: 'btn-ghost', action: 'confirmFullpageClose()' },
    ], { fullPage: true });
    _renderStaffGuide();
  } catch (e) {
    showToast(e.message || 'بارگیری قوانین انجام نشد', 'error');
  }
}

function _staffGuideList() {
  const g = _staffGuide;
  if (g.tab === 'rules') return g.rules.items;
  const [map, key] = g.tab === 'roles' ? [g.roles, g.role] : [g.staff, g.person];
  return map[key] || (map[key] = []);
}

function _staffGuideLinkHtml(item, index) {
  const nodes = (_db.instructions || []).filter(n => n && !['category', 'kcategory'].includes(n.type));
  const selected = String(item.instruction_id || '');
  if (!nodes.length && !selected) return '';
  const missing = selected && !nodes.some(n => String(n.id) === selected);
  return `<select class="form-input" data-i="${index}" data-k="instruction_id" onchange="setStaffGuideField(this)" aria-label="راهنمای مرکز دانش">
    <option value="">بدون راهنما</option>
    ${missing ? `<option value="${escapeHtml(selected)}" selected>راهنمای حذف‌شده</option>` : ''}
    ${nodes.map(n => `<option value="${escapeHtml(String(n.id))}"${String(n.id) === selected ? ' selected' : ''}>📖 ${escapeHtml(n.title || 'بدون عنوان')}</option>`).join('')}
  </select>`;
}

function _staffGuidePickerHtml(kind, rows) {
  return `<select class="form-input" style="margin-block-end:12px" data-pick="${kind}" onchange="pickStaffGuideTarget(this)" aria-label="${kind === 'role' ? 'انتخاب نقش' : 'انتخاب فرد'}">
    ${rows.map(r => `<option value="${escapeHtml(r.id)}"${r.id === _staffGuide[kind] ? ' selected' : ''}>${escapeHtml(r.label)}</option>`).join('')}</select>`;
}

function _staffGuideExpectationsHtml() {
  const list = _staffGuideList();
  return `${list.map((item, i) => `<div class="staff-guide-item">
      <div class="staff-guide-line">
        <input class="form-input" maxlength="300" data-i="${i}" data-k="text" value="${escapeHtml(item.text)}" placeholder="مثلاً هفته‌ای ۳ مقاله منتشر شود" oninput="setStaffGuideField(this)" aria-label="انتظار ${fa(i + 1)}">
        <button type="button" class="btn btn-ghost btn-sm" onclick="removeStaffGuideItem(${i})" aria-label="حذف انتظار ${fa(i + 1)}">🗑</button>
      </div>${_staffGuideLinkHtml(item, i)}</div>`).join('')}
    <button type="button" class="btn btn-ghost btn-sm" onclick="addStaffGuideItem()">+ افزودن انتظار</button>`;
}

function _staffGuideReportHtml() {
  const g = _staffGuide;
  if (!g.rules.items.length) return '<p class="staff-guide-hint">هنوز قانونی نوشته نشده است.</p>';
  return g.people.map(s => {
    const ack = _staffGuideAck(g, s);
    const state = !_teamMemberForStaff(s) ? '<span style="color:var(--text3)">دعوت نشده</span>'
      : ack?.version === g.rules.version ? `<span class="staff-guide-state is-ok">✓ ${escapeHtml(DateService.fromInstantTime(new Date(ack.acknowledged_at)))}</span>`
      : `<span class="staff-guide-state is-wait">⏳ نخوانده${ack ? ` (نسخه ${fa(ack.version)} را تأیید کرده)` : ''}</span>`;
    return `<div class="staff-guide-row"><span>${escapeHtml([s.name, s.lname].filter(Boolean).join(' '))}</span>${state}</div>`;
  }).join('');
}

function _renderStaffGuide() {
  const body = document.getElementById('staff-guide-body');
  const g = _staffGuide;
  if (!body || !g) return;
  const tabs = [['rules', 'قوانین مجموعه'], ['roles', 'انتظارات هر نقش'], ['staff', 'هر فرد و وضعیت مطالعه']];
  const linkHint = 'اگر راهنمایی وصل کنی، همان نفر متن آن راهنما را می‌بیند.';
  let html = `<div class="staff-guide-tabs" role="tablist">${tabs.map(([key, label]) =>
    `<button type="button" role="tab" aria-selected="${g.tab === key}" class="btn btn-sm ${g.tab === key ? 'btn-primary' : 'btn-ghost'}" onclick="setStaffGuideTab('${key}')">${label}</button>`).join('')}</div>`;
  if (g.tab === 'rules') {
    html += `<p class="staff-guide-hint">قانون‌های کوتاه برای همه پرسنل. نسخه فعلی: ${fa(g.rules.version)}</p>
      ${g.rules.items.map((item, i) => `<div class="staff-guide-item">
        <div class="staff-guide-line">
          <input class="form-input" maxlength="120" data-i="${i}" data-k="title" value="${escapeHtml(item.title)}" placeholder="عنوان قانون" oninput="setStaffGuideField(this)" aria-label="عنوان قانون ${fa(i + 1)}">
          <button type="button" class="btn btn-ghost btn-sm" onclick="removeStaffGuideItem(${i})" aria-label="حذف قانون ${fa(i + 1)}">🗑</button>
        </div>
        <textarea class="form-input" rows="2" maxlength="1000" data-i="${i}" data-k="text" placeholder="توضیح کوتاه" oninput="setStaffGuideField(this)" aria-label="توضیح قانون ${fa(i + 1)}">${escapeHtml(item.text)}</textarea>
      </div>`).join('')}
      <div class="staff-guide-tabs">
        <button type="button" class="btn btn-ghost btn-sm" onclick="addStaffGuideItem()">+ افزودن قانون</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="addStaffGuideSamples()">✨ افزودن نمونه آماده قوانین</button>
      </div>
      <label class="staff-guide-hint" style="display:flex;gap:8px;align-items:flex-start;cursor:pointer">
        <input type="checkbox" ${g.requestAck ? 'checked' : ''} onchange="setStaffGuideRequest(this)" style="margin-block-start:6px">
        <span>درخواست تأیید مجدد از همه پرسنل<br><small>برای تغییر مهم روشن کن تا همه دوباره بخوانند. برای اصلاح غلط املایی لازم نیست.</small></span></label>`;
  } else if (g.tab === 'roles') {
    html += STAFF_ROLES.length
      ? `<p class="staff-guide-hint">برای هر نقش ۳ تا ۷ انتظار کوتاه و قابل اندازه‌گیری بنویس. ${linkHint}</p>
        ${_staffGuidePickerHtml('role', STAFF_ROLES.map(r => ({ id: String(r.id), label: r.label })))}${_staffGuideExpectationsHtml()}`
      : '<p class="staff-guide-hint">هنوز نقشی نداری. اول از «مدیریت نقش‌ها» یک نقش بساز.</p>';
  } else {
    html += g.people.length
      ? `<p class="staff-guide-hint">چیزهایی که فقط از همین فرد انتظار داری. ${linkHint}</p>
        ${_staffGuidePickerHtml('person', g.people.map(s => ({ id: String(s.id), label: [s.name, s.lname].filter(Boolean).join(' ') })))}${_staffGuideExpectationsHtml()}
        <h3 style="margin-block:22px 4px;font-size:14px">وضعیت مطالعه قوانین (نسخه ${fa(g.rules.version)})</h3>${_staffGuideReportHtml()}`
      : '<p class="staff-guide-hint">هنوز پرسنل فعالی ثبت نشده است.</p>';
  }
  body.innerHTML = html;
}

function setStaffGuideTab(tab) { _staffGuide.tab = tab; _renderStaffGuide(); }
function pickStaffGuideTarget(el) { _staffGuide[el.dataset.pick] = el.value; _renderStaffGuide(); }
function setStaffGuideRequest(el) { _staffGuide.requestAck = el.checked; }
function setStaffGuideField(el) {
  const item = _staffGuideList()[Number(el.dataset.i)];
  if (item) item[el.dataset.k] = el.value;
}
function addStaffGuideItem() {
  const list = _staffGuideList();
  const limit = _staffGuide.tab === 'rules' ? 40 : 20;
  if (list.length >= limit) { showToast(`حداکثر ${fa(limit)} مورد می‌شود ثبت کرد`, 'error'); return; }
  list.push({ title: '', text: '' });
  window._fullpageModalDirty = true;
  _renderStaffGuide();
  document.querySelector(`#staff-guide-body input[data-i="${list.length - 1}"]`)?.focus();
}
function removeStaffGuideItem(index) {
  _staffGuideList().splice(index, 1);
  window._fullpageModalDirty = true;
  _renderStaffGuide();
}
function addStaffGuideSamples() {
  const items = _staffGuide.rules.items;
  const fresh = STAFF_GUIDE_SAMPLES.filter(sample => !items.some(item => item.title === sample.title)).slice(0, 40 - items.length);
  if (!fresh.length) { showToast('نمونه‌ها قبلاً اضافه شده‌اند', 'info'); return; }
  items.push(...fresh.map(sample => ({ ...sample })));
  window._fullpageModalDirty = true;
  _renderStaffGuide();
}

async function saveStaffGuide() {
  const g = _staffGuide;
  if (!g || g.saving) return;
  if (g.scope !== _feedbackScope()) { showToast('حساب عوض شده است؛ پنجره را ببند و دوباره باز کن', 'error'); return; }
  g.saving = true;
  try {
    const response = await _apiFetch('/api/staff/guide?' + g.scope, {
      method: 'POST',
      body: JSON.stringify({ revision: g.revision, rules: g.rules.items, roles: g.roles, staff: g.staff, request_ack: g.requestAck }),
    });
    if (response.status === 409) throw new Error('قوانین در دستگاه دیگری تغییر کرده است. پنجره را ببند و دوباره باز کن.');
    if (!response.ok) throw new Error('ذخیره نشد. نوشته‌هایت همین‌جا مانده؛ دوباره بزن.');
    const saved = await response.json();
    if (_staffGuide === g && document.getElementById('staff-guide-body')) {
      window._fullpageModalDirty = false;
      closeModal();
    }
    if (g.scope === _feedbackScope()) _paintStaffGuideStates(saved);
    showToast(g.requestAck && saved.rules.version > g.rules.version ? `ذخیره شد؛ همه باید نسخه ${fa(saved.rules.version)} را تأیید کنند` : 'ذخیره شد ✓', 'success');
  } catch (e) {
    showToast(e instanceof TypeError ? 'ذخیره نشد. اینترنت را بررسی کن و دوباره بزن.' : e.message, 'error');
  } finally {
    g.saving = false;
  }
}

// ── درخواست‌های مرخصی و هماهنگی، سمت مدیر (۱۴۰۵/۱۰/۰۱) ──────────────────────────
let _staffRequests = null; // { scope, rows }

async function _staffRequestCall(path, options, query = '') {
  const response = await _apiFetch(`/api/staff/requests${path}?${_feedbackScope()}${query}`, options);
  if (response.ok) return response.json();
  const { error } = await response.json().catch(() => ({}));
  throw new Error({
    duplicate: 'همین درخواست قبلاً ثبت شده و منتظر بررسی است.',
    too_many_pending: 'درخواست‌های بررسی‌نشده‌ات زیاد است؛ اول منتظر پاسخ مدیر بمان.',
    already_decided: 'وضعیت این درخواست همین حالا عوض شده است.',
    invalid_request: 'تاریخ، ساعت یا توضیح درست نیست.',
  }[error] || (response.status === 404 ? 'این درخواست دیگر وجود ندارد.' : response.status === 403 ? 'برای این کار دسترسی نداری.' : 'انجام نشد. دوباره بزن.'));
}
function _staffRequestFail(error) {
  showToast(error instanceof TypeError ? 'انجام نشد. اینترنت را بررسی کن و دوباره بزن.' : error.message, 'error');
}

function _staffRequestsBoxHtml() {
  const rows = _staffRequests?.scope === _feedbackScope() ? _staffRequests.rows.filter(r => r.status === 'pending') : [];
  if (!rows.length) return '';
  const shown = rows.slice(0, 5);
  return `<div class="detail-section staff-requests-box"><h3>📩 درخواست‌های در انتظار بررسی (${fa(rows.length)})</h3>
    ${shown.map(r => `<div class="staff-guide-row"><div class="staff-request-title"><b>${escapeHtml(r.staff_name || 'پرسنل')}</b> · ${_staffRequestText(r)}</div>
      ${r.own ? '<small>درخواست خودت؛ مدیر دیگری باید بررسی کند.</small>' : `<div class="staff-request-actions">
        <button type="button" class="btn btn-primary btn-sm" onclick="decideStaffRequest(${Number(r.id)},'approved')">✓ تأیید</button>
        <button type="button" class="btn btn-danger btn-sm" onclick="decideStaffRequest(${Number(r.id)},'rejected')">✕ رد</button></div>`}</div>`).join('')}
    ${rows.length > shown.length ? `<p class="staff-guide-hint" style="margin-block:8px 0">و ${fa(rows.length - shown.length)} درخواست دیگر</p>` : ''}</div>`;
}

function _paintStaffRequests() {
  const box = document.getElementById('staff-requests');
  if (box) box.innerHTML = _staffRequestsBoxHtml();
}

async function _refreshStaffRequests() {
  try {
    const scope = _feedbackScope();
    const { rows } = await _staffRequestCall('');
    if (scope !== _feedbackScope()) return;
    _staffRequests = { scope, rows };
    _paintStaffRequests();
  } catch (e) { /* صفحه پرسنل بدون این بخش هم باید کار کند */ }
}

async function decideStaffRequest(id, status, from = 'pending') {
  const approve = status === 'approved';
  const note = await tpPrompt('پاسخ کوتاه برای پرسنل (اختیاری)', '', { title: approve ? 'تأیید درخواست' : 'رد درخواست', okText: approve ? '✓ تأیید شود' : '✕ رد شود' });
  if (note === null) return;
  const staffId = document.getElementById('staff-detail-requests')?.dataset.staff;
  try {
    await _staffRequestCall('/' + Number(id), { method: 'PATCH', body: JSON.stringify({ status, manager_note: note.slice(0, 300), from }) });
    showToast(approve ? 'درخواست تأیید شد ✓' : 'درخواست رد شد', 'success');
  } catch (e) { _staffRequestFail(e); }
  await _refreshStaffRequests();
  if (staffId) await _loadStaffRequestHistory(staffId);
}

async function removeStaffRequest(id) {
  if (await tpConfirm('این درخواست برای همیشه حذف شود؟') !== true) return;
  const staffId = document.getElementById('staff-detail-requests')?.dataset.staff;
  try {
    await _staffRequestCall('/' + Number(id), { method: 'DELETE' });
    showToast('درخواست حذف شد', 'success');
  } catch (e) { _staffRequestFail(e); }
  await _refreshStaffRequests();
  if (staffId) await _loadStaffRequestHistory(staffId);
}

// سابقه یک نفر در پنجره جزئیات؛ تا درخواستی نباشد چیزی نشان داده نمی‌شود.
async function _loadStaffRequestHistory(staffId) {
  const target = () => document.querySelector(`#staff-detail-requests[data-staff="${Number(staffId)}"]`);
  if (!target()) return;
  let rows;
  try { ({ rows } = await _staffRequestCall('', {}, '&staff_id=' + encodeURIComponent(staffId))); } catch (e) { return; }
  const el = target();
  if (!el) return;
  const approved = Object.entries(STAFF_REQUEST_KINDS)
    .map(([kind, label]) => [label, rows.filter(r => r.kind === kind && r.status === 'approved').length]).filter(([, n]) => n);
  el.innerHTML = !rows.length ? '' : `<div class="detail-section staff-requests-box"><h3>📩 مرخصی و هماهنگی</h3>
    <p class="staff-guide-hint">تأییدشده: ${approved.length ? approved.map(([label, n]) => `${label} ${fa(n)}`).join(' · ') : 'هنوز هیچ'}</p>
    ${rows.slice(0, 8).map(r => `<div class="staff-guide-row"><div class="staff-request-title">${_staffRequestText(r)}<br>${_staffRequestStatusHtml(r)}</div>
      ${r.own ? '' : `<div class="staff-request-actions">
        ${r.status !== 'approved' ? `<button type="button" class="btn btn-ghost btn-sm" onclick="decideStaffRequest(${Number(r.id)},'approved','${r.status}')">تأیید</button>` : ''}
        ${r.status !== 'rejected' ? `<button type="button" class="btn btn-ghost btn-sm" onclick="decideStaffRequest(${Number(r.id)},'rejected','${r.status}')">رد</button>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" onclick="removeStaffRequest(${Number(r.id)})" aria-label="حذف درخواست">🗑</button></div>`}</div>`).join('')}</div>`;
}

// ── «صفحهٔ من» برای پرسنل ─────────────────────────────────────────────────────
let _myPage = null; // { scope, data, shift, feedback, requests, html }

function _myPageExpectationsHtml(title, items, group) {
  if (!items.length) return '';
  return `<h4>${escapeHtml(title)}</h4><ul>${items.map((item, i) => `<li>${escapeHtml(item.text)}
    ${item.guide ? `<div><button type="button" class="btn btn-ghost btn-sm" onclick="openMyPageGuide(${group},${i})">📖 مشاهده راهنما</button></div>` : ''}</li>`).join('')}</ul>`;
}

// ── «کار من» ──
const STAFF_REQUEST_KINDS = { leave_day: 'مرخصی روزانه', leave_hour: 'مرخصی ساعتی', late: 'اعلام تأخیر', other: 'هماهنگی کاری' };

function _staffRequestText(r) {
  const time = r.kind === 'leave_hour' ? ` · از ${fa(r.from_time)} تا ${fa(r.to_time)}` : r.kind === 'late' && r.to_time ? ` · رسیدن ساعت ${fa(r.to_time)}` : '';
  return `${STAFF_REQUEST_KINDS[r.kind] || ''} · ${escapeHtml(fa(DateService.disp(r.date_jalali)))}${escapeHtml(time)}${r.reason ? `<br><small>${escapeHtml(r.reason)}</small>` : ''}`;
}

function _staffRequestStatusHtml(r) {
  const state = { approved: '<span class="staff-guide-state is-ok">✓ تأیید شد</span>', rejected: '<span class="staff-guide-state is-no">✕ رد شد</span>' }[r.status]
    || '<span class="staff-guide-state is-wait">⏳ در انتظار بررسی</span>';
  return `${state}${r.manager_note ? ` <small>پاسخ مدیر: ${escapeHtml(r.manager_note)}</small>` : ''}`;
}

function _myPageRequestsHtml(page) {
  if (!page.data.person.id) return '';
  const rows = (page.requests || []).slice(0, 5);
  return `<section class="detail-section"><h3>📩 مرخصی و هماهنگی با مدیر</h3>
    ${rows.length ? `<ul>${rows.map(r => `<li class="staff-request-title">${_staffRequestText(r)}<div class="staff-request-actions">${_staffRequestStatusHtml(r)}
      ${r.status === 'pending' ? `<button type="button" class="btn btn-ghost btn-sm" onclick="cancelMyRequest(${Number(r.id)})">لغو</button>` : ''}</div></li>`).join('')}</ul>` : ''}
    <button type="button" class="btn btn-ghost" onclick="openMyRequest()">+ ثبت درخواست</button></section>`;
}

function openMyRequest() {
  openModal('📩 ثبت درخواست', `<div class="form-grid">
    <div class="form-group full"><label class="form-label" for="sr-kind">نوع درخواست</label>
      <select class="form-select" id="sr-kind" onchange="syncMyRequestForm()">${Object.entries(STAFF_REQUEST_KINDS).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></div>
    <div class="form-group full">${calendarDateFieldHtml('sr-date', _todayJalaliStr(), 'تاریخ')}</div>
    <div class="form-group" id="sr-from-box"><label class="form-label" for="sr-from">از ساعت</label><input class="form-input" id="sr-from" type="time" dir="ltr"></div>
    <div class="form-group" id="sr-to-box"><label class="form-label" for="sr-to" id="sr-to-label">تا ساعت</label><input class="form-input" id="sr-to" type="time" dir="ltr"></div>
    <div class="form-group full"><label class="form-label" for="sr-reason" id="sr-reason-label">توضیح کوتاه</label><textarea class="form-input" id="sr-reason" rows="3" maxlength="400"></textarea></div>
  </div>`, [
    { label: 'ارسال برای مدیر', cls: 'btn-primary', action: 'saveMyRequest()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
  syncMyRequestForm();
}

function syncMyRequestForm() {
  const kind = document.getElementById('sr-kind').value;
  document.getElementById('sr-from-box').style.display = kind === 'leave_hour' ? '' : 'none';
  document.getElementById('sr-to-box').style.display = kind === 'leave_hour' || kind === 'late' ? '' : 'none';
  document.getElementById('sr-to-label').textContent = kind === 'late' ? 'ساعت رسیدن (اختیاری)' : 'تا ساعت';
  document.getElementById('sr-reason-label').textContent = kind === 'other' ? 'توضیح کوتاه' : 'توضیح کوتاه (اختیاری)';
}

async function saveMyRequest() {
  const page = _myPage;
  if (!page || page.sending) return;
  const value = id => document.getElementById(id)?.value.trim() || '';
  const body = { kind: value('sr-kind'), date_jalali: readCalendarDateField('sr-date'), from_time: value('sr-from'), to_time: value('sr-to'), reason: value('sr-reason') };
  const problem = !body.date_jalali ? 'تاریخ را انتخاب کن'
    : body.kind === 'leave_hour' && !(body.from_time && body.to_time) ? 'ساعت شروع و پایان مرخصی را وارد کن'
    : body.kind === 'leave_hour' && body.from_time >= body.to_time ? 'ساعت پایان باید بعد از شروع باشد'
    : body.kind === 'other' && !body.reason ? 'بنویس درباره چه چیزی هماهنگی لازم است' : '';
  if (problem) { showToast(problem, 'error'); return; }
  page.sending = true;
  try {
    await _staffRequestCall('', { method: 'POST', body: JSON.stringify(body) });
    if (document.getElementById('sr-kind')) closeModal();
    showToast('درخواست برای مدیر ثبت شد ✓', 'success');
    _requestNotificationPermission(); // تا پاسخ مدیر روی گوشی هم برسد
    await _loadMyRequests(page);
  } catch (e) { _staffRequestFail(e); }
  finally { page.sending = false; }
}

async function cancelMyRequest(id) {
  const page = _myPage;
  if (!page || await tpConfirm('این درخواست لغو شود؟', { okText: 'لغو درخواست', cancelText: 'نه' }) !== true) return;
  try {
    await _staffRequestCall('/' + Number(id), { method: 'DELETE' });
    showToast('درخواست لغو شد', 'success');
  } catch (e) { _staffRequestFail(e); }
  await _loadMyRequests(page);
}

async function _loadMyRequests(page) {
  try {
    const response = await _apiFetch('/api/staff/requests?' + page.scope + '&mine=1');
    if (!response.ok || _myPage !== page) return;
    page.requests = (await response.json()).rows || [];
    _paintMyPage();
  } catch (e) {}
}

function _myPageClock(date) {
  const p = _timeZoneParts(new Date(date));
  return fa(`${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`);
}

function _myPageShiftHtml(page) {
  const id = page.data.person.id;
  const shift = page.shift;
  if (!id) return '';
  if (!shift) return '<section class="detail-section"><h3>شروع و پایان کار</h3><p class="staff-guide-hint">در حال بارگیری…</p></section>';
  if (shift.error) return `<section class="detail-section"><h3>شروع و پایان کار</h3><p class="staff-guide-hint">${escapeHtml(shift.error)}</p>
    <button type="button" class="btn btn-ghost btn-sm" onclick="renderMyPage()">تلاش دوباره</button></section>`;
  const { active, sum, today } = shift;
  // همکاری پروژه‌ای ساعت ندارد؛ فقط شیفت بازمانده از قبل باید قابل بستن باشد.
  if (shift.workMode === 'project' && !active) return '';
  const kept = sum.rows.filter(row => row.decision !== 'rejected');
  const days = new Set(kept.map(shiftDay)).size;
  const old = active && shiftDay(active) !== today;
  const state = active
    ? `در حال کار از ساعت ${_myPageClock(active.started)}${old ? ` (${escapeHtml(DateService.fromInstant(new Date(active.started)))})` : ''}`
    : kept.some(row => shiftDay(row) === today) ? 'کار امروز ثبت شد ✓' : 'هنوز شروع نشده';
  return `<section class="detail-section"><h3>شروع و پایان کار</h3>
    <div class="my-page-shift"><strong${active ? ' class="my-page-acked"' : ''}>${state}</strong>
      <button type="button" class="btn btn-primary" onclick="openStaffShifts('${escapeHtml(id)}')">${active ? 'پایان کار' : 'شروع کار'}</button></div>
    ${old ? '<p class="staff-guide-hint my-page-late" style="margin-block:8px 0">این کار از روز قبل باز مانده است. پایانش را ثبت کن.</p>' : ''}
    <div class="my-page-month">${escapeHtml(DateService.monthLabel(shift.month))}: ${days ? `<b>${fa(days)} روز</b> حضور · <b>${shiftDuration(sum.minutes + sum.pendingMinutes)}</b> کار ثبت‌شده` : 'هنوز کاری ثبت نشده است.'}
      ${active ? '<br>ساعت کار جاری بعد از ثبت پایان حساب می‌شود.' : ''}
      ${sum.pendingMinutes ? `<br>${shiftDuration(sum.pendingMinutes)} از این مقدار منتظر تأیید مدیر است.` : ''}</div>
  </section>`;
}

function _myPageTasks() {
  const todayKey = _jalaliToday();
  const mine = (_db.todos || []).filter(t => t && t.status !== 'deleted' && _todoIsOwnAssigned(t) && _todoCanView(t));
  const isToday = t => { const day = _todoScheduledDate(t); return !day || _jalaliKey(day) === todayKey; };
  return {
    open: mine.filter(t => !t.done && !t.archived && isToday(t)).sort(_sortByTime),
    done: mine.filter(t => _todoIsDoneToday(t, todayKey) && isToday(t)).length,
    overdue: mine.filter(t => _todoIsOverdue(t, todayKey)).length,
  };
}

function _myPageTasksHtml() {
  if (!_teamCan('todolist')) return '';
  if (!_tpPartLoaded('todos')) return `<section class="detail-section"><h3>کارهای امروز من</h3>${_myPage?.todosFailed
    ? '<p class="staff-guide-hint">کارها بارگیری نشد. اینترنت را بررسی کن.</p><button type="button" class="btn btn-ghost btn-sm" onclick="renderMyPage()">تلاش دوباره</button>'
    : '<p class="staff-guide-hint">در حال بارگیری…</p>'}</section>`;
  const { open, done, overdue } = _myPageTasks();
  const shown = open.slice(0, 6);
  const row = t => `<li class="my-page-task">
    ${_todoCanComplete(t) ? `<button type="button" class="my-page-tick" onclick="_toggleTodo(${Number(t.id)})" aria-label="انجام شد: ${escapeHtml(t.title || 'بدون عنوان')}"></button>` : ''}
    <div class="my-page-task-main"><button type="button" class="my-page-task-title" onclick="openEditTodo(${Number(t.id)})">${escapeHtml(t.title || 'بدون عنوان')}</button>
      <div class="my-page-task-meta">${t.time ? `<span>${escapeHtml(fa(t.time))}</span>` : ''}${typeof _todoPartnerStageChipHtml === 'function' ? _todoPartnerStageChipHtml(t) : ''}</div></div></li>`;
  return `<section class="detail-section"><h3>کارهای امروز من${done ? ` · ${fa(done)} از ${fa(done + open.length)} انجام شد` : ''}</h3>
    ${overdue ? `<button type="button" class="btn btn-ghost btn-sm my-page-late" onclick="_homeNavigate('todolist')">⏰ ${fa(overdue)} کار عقب‌افتاده</button>` : ''}
    ${shown.length ? `<ul>${shown.map(row).join('')}</ul>${open.length > shown.length ? `<p class="staff-guide-hint">و ${fa(open.length - shown.length)} کار دیگر</p>` : ''}`
      : `<p class="staff-guide-hint" style="margin-block:8px">${done ? 'کارهای امروز تمام شد ✓' : 'برای امروز کاری ثبت نشده ✓'}</p>`}
    <button type="button" class="btn btn-ghost btn-sm" onclick="_homeNavigate('todolist')">مشاهده همه کارها ←</button></section>`;
}

function _myPageFeedbackHtml(stats) {
  if (!stats?.count) return '';
  return `<section class="detail-section"><h3>رضایت مشتریان از کارهای من</h3><strong>${_feedbackStaffHtml(stats)}</strong>
    <ul>${stats.recent.slice(0, 3).map(r => `<li>${escapeHtml(r.task_title)}<br>${_feedbackReviewHtml(r)}</li>`).join('')}</ul></section>`;
}

function _myPageHtml(page) {
  const { data } = page;
  const { rules, ack } = data;
  const acked = ack && !data.needs_ack;
  const roles = data.roles.map(r => r.label).join('، ');
  const expectations = data.roles.map((r, i) => _myPageExpectationsHtml(`نقش ${r.label}`, r.expectations, i)).join('')
    + _myPageExpectationsHtml('ویژه خودت', data.expectations, -1);
  const list = `<ol>${rules.items.map((item, i) => `<li><b>${fa(i + 1)}. ${escapeHtml(item.title || item.text)}</b>${item.title && item.text ? `<p>${escapeHtml(item.text)}</p>` : ''}</li>`).join('')}</ol>`;
  const note = '<small>این تأیید صرفاً سابقه داخلی است و جایگزین قرارداد کاری نیست.</small>';
  const rulesHtml = !rules.items.length
    ? '<section class="detail-section"><h3>قوانین مجموعه</h3><p class="staff-guide-hint">مدیر هنوز قانونی ننوشته است.</p></section>'
    : acked
      ? `<details class="detail-section"><summary>قوانین مجموعه</summary>${list}
        <div class="my-page-ack"><div class="my-page-acked">✓ قوانین نسخه ${fa(ack.version)} در تاریخ ${escapeHtml(DateService.fromInstant(new Date(ack.acknowledged_at)))} تأیید شد</div>${note}</div></details>`
      : `<section class="detail-section"><h3>قوانین مجموعه</h3>${list}
        <div class="my-page-ack">${ack ? '<p class="staff-guide-hint">قوانین تغییر کرده است؛ لطفاً دوباره بخوان.</p>' : ''}<button type="button" class="btn btn-primary" onclick="ackMyRules()">✓ خواندم و قبول دارم</button>${note}</div></section>`;
  const guide = `${rulesHtml}<section class="detail-section"><h3>نقش و انتظارات من</h3>
      ${roles ? `<div style="font-size:13.5px">نقش: ${escapeHtml(roles)}</div>` : ''}
      ${expectations || '<p class="staff-guide-hint">مدیر هنوز انتظاری برای تو ننوشته است.</p>'}
    </section>`;
  const work = `<h2>کار من</h2>${_myPageShiftHtml(page)}${_myPageTasksHtml()}${_myPageRequestsHtml(page)}${_myPageFeedbackHtml(page.feedback)}`;
  // تا قوانین تأیید نشده اول قوانین؛ بعد از آن «کار من» برای استفاده روزانه بالا می‌آید.
  return `<div class="my-page">${data.needs_ack ? guide + work : work + guide}</div>`;
}

function _paintMyPage() {
  if (currentPage !== 'my-page' || !_myPage?.data) return;
  const html = _myPageHtml(_myPage);
  const node = document.querySelector('#content .my-page');
  if (node && _myPage.html === html) return;
  const open = !!node?.querySelector('details')?.open;
  _myPage.html = html;
  setContent(html);
  if (open) document.querySelector('#content .my-page details')?.setAttribute('open', '');
}

// ساعت و نظرها هر کدام جدا می‌رسند؛ خطای یکی جلوی بقیه صفحه را نمی‌گیرد.
async function _loadMyPageWork(page) {
  const id = page.data.person.id;
  if (!id) return;
  const run = page.run = (page.run || 0) + 1;
  const done = (key, value) => {
    if (_myPage !== page || page.run !== run) return;
    page[key] = value;
    _paintMyPage();
  };
  const shifts = (async () => {
    try {
      const month = DateService.currentMonth();
      const first = await shiftRequest('list', id);
      const sum = await loadShiftMonth(id, month, { rows: [...first.rows], more: first.more });
      const active = first.rows.find(row => !row.finished && row.decision !== 'rejected') || null;
      done('shift', { month, sum, active, workMode: first.workMode, today: shiftDay({ started: new Date().toISOString() }) });
    } catch (e) {
      if (!page.shift || page.shift.error) done('shift', { error: 'وضعیت شروع و پایان کار بارگیری نشد.' });
    }
  })();
  const feedback = (async () => {
    try {
      const response = await _apiFetch('/api/feedback/summary?' + page.scope);
      if (response.ok) done('feedback', (await response.json()).byStaff?.[id] || null);
    } catch (e) {}
  })();
  await Promise.all([shifts, feedback, _loadMyRequests(page)]);
}

// Nothing repainted this page when the task list arrived, so it kept saying «loading» until the
// next background sync. Ask for the list here and paint as soon as it is in.
async function _loadMyPageTodos(page) {
  if (!_teamCan('todolist') || _tpPartLoaded('todos') || page.todosLoading) return;
  page.todosLoading = true;
  page.todosFailed = false;
  try {
    // The first load of the account may still be running; it brings the list itself.
    for (let i = 0; i < 20 && _myPage === page && currentPage === 'my-page' && !_tpPartLoaded('todos'); i++) {
      if (i) await new Promise(resolve => setTimeout(resolve, 500));
      // reset: after joining a team the paging state can still say «done» for the previous account.
      await _loadTodoPage(false, { reset: true });
    }
  } catch (e) {} finally { page.todosLoading = false; }
  if (_myPage !== page) return;
  page.todosFailed = !_tpPartLoaded('todos');
  _paintMyPage();
}

async function renderMyPage() {
  updateTopbarActions('');
  const scope = _feedbackScope();
  const visible = () => currentPage === 'my-page' && _feedbackScope() === scope;
  if (_myPage?.scope !== scope) _myPage = null;
  if (_myPage) _paintMyPage();
  else setContent('<div class="empty">در حال بارگیری…</div>');
  try {
    const [response] = await Promise.all([
      _apiFetch('/api/staff/my-profile?' + scope),
      _tpEnsureChunk('app-todos.js').catch(() => {}),
    ]);
    if (!response.ok) {
      if (response.status === 403) _myPage = null;
      throw new Error(response.status === 403 ? 'این صفحه برای حساب تو فعال نیست.' : '');
    }
    const data = await response.json();
    if (!visible()) return;
    if (!_myPage) _myPage = { scope, data };
    else if (!_myPage.saving) _myPage.data = data;
    _todosInit();
    _paintMyPage();
    void _loadMyPageTodos(_myPage);
    await _loadMyPageWork(_myPage);
  } catch (e) {
    if (!visible() || _myPage) return;
    const message = e instanceof TypeError || !e.message ? 'بارگیری نشد. اینترنت را بررسی کن.' : e.message;
    setContent(`<div class="empty">${escapeHtml(message)}<div style="margin-block-start:12px"><button type="button" class="btn btn-ghost" onclick="renderMyPage()">تلاش دوباره</button></div></div>`);
  }
}

async function ackMyRules() {
  const page = _myPage;
  if (!page || page.saving) return;
  page.saving = true;
  try {
    const { version, updated_at } = page.data.rules;
    const response = await _apiFetch('/api/staff/ack-rules?' + page.scope, { method: 'POST', body: JSON.stringify({ version, updated_at }) });
    if (response.status === 409) {
      showToast('قوانین همین حالا تغییر کرد؛ لطفاً متن تازه را بخوان', 'info');
      if (currentPage === 'my-page') await renderMyPage();
      return;
    }
    if (!response.ok) throw new Error();
    const { ack, needs_ack } = await response.json();
    page.data = { ...page.data, ack, needs_ack };
    if (page === _myPage) {
      _paintMyPage();
      // «کار من» حالا بالای صفحه است
      requestAnimationFrame(() => { document.getElementById('content')?.scrollTo(0, 0); window.scrollTo(0, 0); });
    }
    showToast('تأیید تو ثبت شد ✓', 'success');
  } catch (e) {
    showToast('ثبت نشد. اینترنت را بررسی کن و دوباره بزن.', 'error');
  } finally {
    page.saving = false;
  }
}

function openMyPageGuide(group, index) {
  const list = group < 0 ? _myPage?.data.expectations : _myPage?.data.roles[group]?.expectations;
  const guide = list?.[index]?.guide;
  if (guide) openModal(`📖 ${escapeHtml(guide.title || 'راهنما')}`, `<div style="line-height:2;overflow-wrap:anywhere">${renderRich(guide.content) || 'متنی ندارد.'}</div>`, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
}

let _staffPayrollHubTab = 'trend';
let _staffHistoryFilterId = 'all';
let _staffHistoryShowAll = false;

function _setStaffPayrollHubTab(tab) {
  _staffPayrollHubTab = tab === 'history' ? 'history' : 'trend';
  document.querySelectorAll('[data-payroll-tab]').forEach(btn => {
    const active = btn.dataset.payrollTab === _staffPayrollHubTab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('[data-payroll-panel]').forEach(panel => {
    panel.hidden = panel.dataset.payrollPanel !== _staffPayrollHubTab;
  });
}

function _filterStaffPayHistory(staffId) {
  _staffHistoryFilterId = String(staffId || 'all');
  _staffHistoryShowAll = false;
  _applyStaffPayHistoryFilter();
}

function _toggleStaffPayHistoryAll() {
  _staffHistoryShowAll = !_staffHistoryShowAll;
  _applyStaffPayHistoryFilter();
}

function _applyStaffPayHistoryFilter() {
  const rows = [...document.querySelectorAll('#staff-pay-history-tbody tr[data-history-staff]')];
  if (!rows.length) return;
  const limit = _staffHistoryShowAll ? Infinity : 6;
  let matched = 0;
  let shown = 0;
  rows.forEach(row => {
    const ok = _staffHistoryFilterId === 'all' || row.dataset.historyStaff === _staffHistoryFilterId;
    if (ok) {
      matched++;
      const vis = shown < limit;
      row.hidden = !vis;
      if (vis) shown++;
    } else {
      row.hidden = true;
    }
  });
  const moreBtn = document.getElementById('staff-pay-history-more');
  if (moreBtn) {
    if (matched <= 6) {
      moreBtn.hidden = true;
    } else {
      moreBtn.hidden = false;
      moreBtn.textContent = _staffHistoryShowAll
        ? 'نمایش کمتر'
        : `نمایش همه (${fa(matched)} پرداخت)`;
    }
  }
  const cnt = document.getElementById('staff-pay-history-count');
  if (cnt) cnt.textContent = `${fa(matched)} پرداخت`;
}

function _staffTeamMonthlySeries(paidHistory, trends) {
  const byMonth = new Map();
  (paidHistory || []).forEach(m => {
    const key = `${Number(m.jy) || 0}-${String(Number(m.jm) || 0).padStart(2, '0')}`;
    if (!Number(m.jy) || !Number(m.jm)) return;
    const prev = byMonth.get(key) || { key, jy: Number(m.jy), jm: Number(m.jm), label: m.label || key, total: 0, count: 0 };
    prev.total += Number(m.grand_total || m.total || 0);
    prev.count += 1;
    byMonth.set(key, prev);
  });
  if (!byMonth.size && Array.isArray(trends)) {
    trends.forEach(t => (t.months || []).forEach(m => {
      const key = `${Number(m.jy) || 0}-${String(Number(m.jm) || 0).padStart(2, '0')}`;
      if (!Number(m.jy) || !Number(m.jm)) return;
      const prev = byMonth.get(key) || { key, jy: Number(m.jy), jm: Number(m.jm), label: m.label || key, total: 0, count: 0 };
      prev.total += Number(m.total || 0);
      prev.count += 1;
      byMonth.set(key, prev);
    }));
  }
  return [...byMonth.values()].sort((a, b) => (a.jy - b.jy) || (a.jm - b.jm));
}

function _buildMiniSparklineSvg(series) {
  const pts = (series || []).slice(-8);
  if (pts.length < 2) return '';
  const W = 86, H = 26, PAD = 3;
  const vals = pts.map(p => Number(p.total) || 0);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = Math.max(maxV - minV, 1);
  const step = (W - PAD * 2) / (pts.length - 1);
  const coords = vals.map((v, i) => ({
    x: PAD + i * step,
    y: PAD + (H - PAD * 2) * (1 - (v - minV) / span),
  }));
  const dLine = coords.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const dArea = `${dLine} L${coords[coords.length - 1].x.toFixed(1)},${H - PAD} L${coords[0].x.toFixed(1)},${H - PAD} Z`;
  const up = vals[vals.length - 1] >= vals[vals.length - 2];
  const stroke = up ? 'var(--green)' : 'var(--accent2)';
  const last = coords[coords.length - 1];
  return `<svg class="staff-pay-spark" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <defs><linearGradient id="tpPaySparkGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${stroke}" stop-opacity="0.34"/><stop offset="100%" stop-color="${stroke}" stop-opacity="0"/></linearGradient></defs>
    <path d="${dArea}" fill="url(#tpPaySparkGrad)"/>
    <path d="${dLine}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="2.6" fill="${stroke}"/>
  </svg>`;
}

function _buildTeamSalaryTrendCard(series) {
  const months = (series || []).slice(-12);
  if (!months.length) {
    return `<div class="empty"><span>📈</span>هنوز پرداختی برای نمایش نمودار کل تیم ثبت نشده است</div>`;
  }
  const totals = months.map(m => Number(m.total) || 0);
  const last = months[months.length - 1];
  const prev = months.length > 1 ? months[months.length - 2] : null;
  const avg = Math.round(totals.reduce((a, b) => a + b, 0) / totals.length);
  const maxV = Math.max(...totals, 1);
  const diff = prev ? (last.total - prev.total) : 0;
  const pct = prev && prev.total ? Math.round((diff / prev.total) * 100) : 0;

  const W = 640, H = 176, PAD_X = 22, PAD_TOP = 18, PAD_BOT = 28;
  const chartH = H - PAD_TOP - PAD_BOT;
  const slotW = (W - PAD_X * 2) / Math.max(months.length, 1);
  const barW = Math.min(34, Math.max(12, slotW * 0.46));
  const avgY = PAD_TOP + chartH * (1 - avg / maxV);

  const pts = months.map((m, i) => {
    const cx = PAD_X + slotW * i + slotW / 2;
    const bh = Math.max(4, (m.total / maxV) * chartH);
    const y = PAD_TOP + chartH - bh;
    return { cx, y, bh, m, isLast: i === months.length - 1 };
  });
  const linePath = pts.length > 1 ? pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.cx.toFixed(1)},${p.y.toFixed(1)}`).join(' ') : '';
  const barsSvg = pts.map(p => `
    <g class="staff-team-bar">
      <rect x="${(p.cx - barW / 2).toFixed(1)}" y="${p.y.toFixed(1)}" width="${barW.toFixed(1)}" height="${p.bh.toFixed(1)}" rx="6" fill="url(#${p.isLast ? 'tpTeamBarLast' : 'tpTeamBarGrad'})"/>
      <circle cx="${p.cx.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.isLast ? '4.5' : '3'}" fill="${p.isLast ? 'var(--green)' : 'var(--accent2)'}" stroke="var(--bg2)" stroke-width="2"/>
      <text x="${p.cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="var(--text3)" font-size="10">${escapeHtml(String(p.m.label || '').split(' ')[0])}</text>
      <title>${escapeHtml(p.m.label)} — جمع کل: ${fmt(p.m.total)} ${_curLabel()} (${fa(p.m.count)} نفر)</title>
    </g>`).join('');

  const cur = _curLabel();
  const deltaTone = diff > 0 ? 'is-up' : diff < 0 ? 'is-down' : 'is-flat';
  const deltaText = prev
    ? `${diff > 0 ? '▲' : diff < 0 ? '▼' : '='} ${fa(Math.abs(pct))}٪ نسبت به ${escapeHtml(prev.label)}`
    : 'اولین ماه ثبت‌شده';

  return `<div class="staff-team-trend-card">
    <div class="staff-team-kpis">
      <div class="staff-team-kpi">
        <span class="k-lbl">آخرین ماه (${escapeHtml(last.label)})</span>
        <strong class="k-val">${fmt(last.total)} <small>${cur}</small></strong>
        <span class="k-sub">${fa(last.count)} پرداخت</span>
      </div>
      <div class="staff-team-kpi">
        <span class="k-lbl">میانگین ماهانه کل تیم</span>
        <strong class="k-val">${fmt(avg)} <small>${cur}</small></strong>
        <span class="k-sub">در ${fa(months.length)} ماه اخیر</span>
      </div>
      <div class="staff-team-kpi">
        <span class="k-lbl">تغییر نسبت به ماه قبل</span>
        <strong class="k-val ${deltaTone}">${deltaText}</strong>
        <span class="k-sub">${prev && diff !== 0 ? `${diff > 0 ? '+' : '-'}${fmt(Math.abs(diff))} ${cur}` : 'پایدار'}</span>
      </div>
    </div>
    <div class="staff-team-chart-wrap">
      <svg class="staff-team-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="نمودار روند پرداخت کل تیم">
        <defs>
          <linearGradient id="tpTeamBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.72"/>
            <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.14"/>
          </linearGradient>
          <linearGradient id="tpTeamBarLast" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--green)" stop-opacity="0.88"/>
            <stop offset="100%" stop-color="var(--green)" stop-opacity="0.22"/>
          </linearGradient>
        </defs>
        <line x1="${PAD_X}" y1="${avgY.toFixed(1)}" x2="${W - PAD_X}" y2="${avgY.toFixed(1)}" stroke="var(--border2)" stroke-width="1.2" stroke-dasharray="4 4"/>
        ${linePath ? `<path d="${linePath}" fill="none" stroke="var(--accent2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>` : ''}
        ${barsSvg}
      </svg>
      <div class="staff-team-chart-legend">
        <span><i style="background:var(--green)"></i>آخرین ماه</span>
        <span><i style="background:var(--accent)"></i>ماه‌های قبل</span>
        <span><i class="is-dash"></i>خط‌چین میانگین (${fmt(avg)} ${cur})</span>
      </div>
    </div>
  </div>`;
}

function _buildStaffPayrollHubHtml(paidHistory, trends) {
  const series = _staffTeamMonthlySeries(paidHistory, trends);
  const hasTrends = series.length > 0 || trends.length > 0;
  if (_staffPayrollHubTab === 'trend' && !hasTrends && paidHistory.length > 0) _staffPayrollHubTab = 'history';

  const selectedKey = _staffTrendSelectedId == null
    ? 'team'
    : (String(_staffTrendSelectedId) === 'team' || trends.some(t => String(t.staff_id) === String(_staffTrendSelectedId))
      ? String(_staffTrendSelectedId)
      : 'team');
  _staffTrendSelectedId = selectedKey;

  const latest = series.length ? series[series.length - 1] : null;
  const prev = series.length > 1 ? series[series.length - 2] : null;
  const pct = latest && prev && prev.total ? Math.round(((latest.total - prev.total) / prev.total) * 100) : null;
  const pctChip = pct != null
    ? `<span class="staff-pay-delta ${pct > 0 ? 'is-up' : pct < 0 ? 'is-down' : ''}">${pct > 0 ? '▲' : pct < 0 ? '▼' : '='} ${fa(Math.abs(pct))}٪</span>`
    : '';
  const summarySub = paidHistory.length
    ? `${fa(paidHistory.length)} پرداخت ثبت‌شده${latest ? ` · آخرین: ${escapeHtml(latest.label)} (${fmt(latest.total)} ${_curLabel()})` : ''}`
    : 'هنوز پرداختی ثبت نشده';

  const latestTotals = trends
    .map(t => t.months && t.months.length ? t.months[t.months.length - 1].total : 0)
    .filter(Boolean);
  const teamAvg = latestTotals.length ? Math.round(latestTotals.reduce((a, b) => a + b, 0) / latestTotals.length) : 0;

  // Trend panel (Team + individual pills)
  const trendPills = `<div class="staff-trend-pills" role="tablist" aria-label="انتخاب پرسنل برای نمودار">
    <button type="button" class="staff-trend-pill${selectedKey === 'team' ? ' is-active' : ''}" data-trend-pick="team" onclick="_selectStaffTrend('team')">👥 کل تیم</button>
    ${trends.map(t => `<button type="button" class="staff-trend-pill${selectedKey === String(t.staff_id) ? ' is-active' : ''}" data-trend-pick="${t.staff_id}" onclick="_selectStaffTrend('${t.staff_id}')">${escapeHtml(`${t.name} ${t.lname}`.trim())}</button>`).join('')}
  </div>`;

  const trendBody = !hasTrends
    ? `<div class="empty"><span>📈</span>برای نمایش نمودار، حداقل یک پرداخت حقوق ثبت کنید</div>`
    : `${trendPills}<div id="trends-container">
        <div class="staff-trend-panel" data-staff-id="team" style="display:${selectedKey === 'team' ? 'block' : 'none'}">${_buildTeamSalaryTrendCard(series)}</div>
        ${trends.map(t => `<div class="staff-trend-panel" data-staff-id="${t.staff_id}" style="display:${selectedKey === String(t.staff_id) ? 'block' : 'none'}">${buildSalaryReportCard(t, teamAvg)}</div>`).join('')}
      </div>`;

  // History panel (with quick staff filter + initial 6 rows)
  let historyBody = '';
  if (paidHistory.length === 0) {
    historyBody = `<div class="empty"><span>📜</span>هنوز پرداختی ثبت نشده</div>`;
  } else {
    const uniqueStaff = [...new Map(paidHistory.map(m => [String(m.staff_id), `${m.name || ''} ${m.lname || ''}`.trim()])).entries()];
    const filterValid = _staffHistoryFilterId === 'all' || uniqueStaff.some(([id]) => id === _staffHistoryFilterId);
    if (!filterValid) _staffHistoryFilterId = 'all';
    const limit = _staffHistoryShowAll ? Infinity : 6;
    let matchedCount = 0;
    let shownCount = 0;
    const rowsHtml = paidHistory.map(m => {
      const historyMenuId = `salary-history-menu-${m.id}`;
      const staffPlainName = `${m.name || ''} ${m.lname || ''}`.trim();
      const staffFullName = escapeHtml(staffPlainName);
      const ok = _staffHistoryFilterId === 'all' || String(m.staff_id) === _staffHistoryFilterId;
      let hideRow = true;
      if (ok) {
        matchedCount++;
        if (shownCount < limit) { hideRow = false; shownCount++; }
      }
      return `<tr data-history-staff="${escapeHtml(String(m.staff_id))}"${hideRow ? ' hidden' : ''}>
        <td style="font-weight:500">${escapeHtml(m.name)} ${escapeHtml(m.lname)}</td>
        <td>${escapeHtml(m.label)}</td>
        <td>
          <span class="amount amount-paid">${fmt(m.grand_total)} ${_curLabel()}</span>
          ${m.adj_total !== 0 ? `<div style="font-size:10px;color:${m.adj_total>0?'var(--green)':'var(--red)'};margin-top:2px">(حقوق: ${fmt(m.total)} ${m.adj_total>0?'+ پاداش':'- جریمه'}: ${fmt(Math.abs(m.adj_total))})</div>` : ''}
          ${staffPayRolesHtml(m.roles, m.fixed_salary)}
        </td>
        <td data-label="عملیات">
          <div class="staff-row-action-wrap">
          <button type="button" class="btn btn-ghost btn-sm staff-payslip-btn" onclick="openStaffPayslip(${Number(m.id)})" title="مشاهده و چاپ فیش حقوقی">🖨 فیش</button>
          <div class="row-menu">
            <button class="row-menu-btn" type="button" aria-label="عملیات پرداخت ${staffFullName}" aria-haspopup="menu" onclick="toggleRowMenu(event,'${historyMenuId}')">⋮</button>
            <div class="row-menu-panel" id="${historyMenuId}" role="menu">
              <div class="row-menu-item" role="menuitem" onclick="openStaffPayslip(${Number(m.id)})">🖨 فیش حقوقی</div>
              <div class="row-menu-item" role="menuitem" onclick="openStaffDetail(${m.staff_id})">📊 جزئیات</div>
              <div class="row-menu-item" role="menuitem" onclick="openFixMonthlyMonth(${m.id}, ${m.staff_id}, ${escapeAttr(staffPlainName)}, ${m.jy}, ${m.jm}, true)">✏️ ویرایش</div>
              <div class="row-menu-divider"></div>
              <div class="row-menu-item danger" role="menuitem" onclick="deleteSalaryHistory(${m.id})">🗑 حذف</div>
            </div>
          </div>
          </div>
        </td>
      </tr>`;
    }).join('');
    historyBody = `<div class="staff-pay-history-bar">
      <select class="form-select staff-pay-history-filter" aria-label="فیلتر پرسنل در تاریخچه" onchange="_filterStaffPayHistory(this.value)">
        <option value="all" ${_staffHistoryFilterId === 'all' ? 'selected' : ''}>همه پرسنل</option>
        ${uniqueStaff.map(([id, name]) => `<option value="${escapeHtml(id)}" ${_staffHistoryFilterId === id ? 'selected' : ''}>${escapeHtml(name)}</option>`).join('')}
      </select>
      <span id="staff-pay-history-count" class="staff-pay-history-count">${fa(matchedCount)} پرداخت</span>
    </div>
    <table><thead><tr><th>نام و نام‌خانوادگی</th><th>ماه و سال</th><th>حقوق آن ماه</th><th>عملیات</th></tr></thead>
    <tbody id="staff-pay-history-tbody">${rowsHtml}</tbody></table>
    <div class="staff-pay-history-foot"><button type="button" id="staff-pay-history-more" class="btn btn-ghost btn-sm" onclick="_toggleStaffPayHistoryAll()"${matchedCount <= 6 ? ' hidden' : ''}>${_staffHistoryShowAll ? 'نمایش کمتر' : `نمایش همه (${fa(matchedCount)} پرداخت)`}</button></div>`;
  }

  return `<details class="table-card staff-pay-hub" id="staff-pay-hub">
    <summary class="staff-pay-hub-head">
      <div class="title-wrap">
        <span class="title">📊 تاریخچه و روند پرداخت حقوق</span>
        <span class="subtitle">${summarySub}</span>
      </div>
      <div class="staff-pay-hub-preview">
        ${_buildMiniSparklineSvg(series)}
        ${pctChip}
        <span class="staff-pay-hub-chev" aria-hidden="true">▾</span>
      </div>
    </summary>
    <div class="staff-pay-hub-body">
      <div class="staff-pay-hub-tabs" role="tablist">
        <button type="button" role="tab" class="staff-pay-hub-tab${_staffPayrollHubTab === 'trend' ? ' is-active' : ''}" data-payroll-tab="trend" aria-selected="${_staffPayrollHubTab === 'trend' ? 'true' : 'false'}" onclick="_setStaffPayrollHubTab('trend')">📈 روند پرداخت و نمودار</button>
        <button type="button" role="tab" class="staff-pay-hub-tab${_staffPayrollHubTab === 'history' ? ' is-active' : ''}" data-payroll-tab="history" aria-selected="${_staffPayrollHubTab === 'history' ? 'true' : 'false'}" onclick="_setStaffPayrollHubTab('history')">📜 تاریخچه پرداخت‌ها (${fa(paidHistory.length)})</button>
      </div>
      <div class="staff-pay-hub-panel" data-payroll-panel="trend"${_staffPayrollHubTab !== 'trend' ? ' hidden' : ''}>${trendBody}</div>
      <div class="staff-pay-hub-panel" data-payroll-panel="history"${_staffPayrollHubTab !== 'history' ? ' hidden' : ''}>${historyBody}</div>
    </div>
  </details>`;
}

function _selectStaffTrend(staffId) {
  _staffTrendSelectedId = String(staffId);
  document.querySelectorAll('.staff-trend-panel').forEach(panel => {
    panel.style.display = String(panel.dataset.staffId) === _staffTrendSelectedId ? 'block' : 'none';
  });
  document.querySelectorAll('.staff-trend-pill[data-trend-pick]').forEach(btn => {
    btn.classList.toggle('is-active', String(btn.dataset.trendPick) === _staffTrendSelectedId);
  });
}

// ── Salary report card (financial profile + chart + insight) ───────────────────
function buildSalaryReportCard(t, teamAvg = 0) {
  const months = t.months;
  const last = months[months.length - 1];
  const prev = months.length > 1 ? months[months.length - 2] : null;
  const totals = months.map(m => m.total);
  const avg = Math.round(totals.reduce((a, b) => a + b, 0) / totals.length);
  const maxV = Math.max(...totals);
  const minV = Math.min(...totals);
  const totalPaid = totals.reduce((a, b) => a + b, 0);
  const paidCount = months.filter(m => m.paid).length;
  const rangeLabel = months.length <= 3 ? '۳ ماه' : months.length <= 6 ? '۶ ماه' : months.length <= 12 ? '۱۲ ماه' : 'همه';
  const salaryGoal = Math.max(20000000, Math.ceil(last.total * 1.16 / 1000000) * 1000000);
  const goalPct = Math.min(100, Math.round((last.total / salaryGoal) * 100));
  const teamDeltaPct = teamAvg ? Math.round(((last.total - teamAvg) / teamAvg) * 100) : 0;

  // Change vs previous month
  let changeHtml = `<div class="salary-change flat">— بدون سابقه ماه قبل</div>`;
  let changeHero = `<div class="salary-change-hero"><div><strong style="color:var(--text3)">—</strong><small>بدون سابقه ماه قبل</small></div><div class="amount">اولین داده روند</div></div>`;
  let diff = 0, pct = 0;
  if (prev) {
    diff = last.total - prev.total;
    pct = prev.total ? Math.round((diff / prev.total) * 100) : 0;
    const sign = diff > 0 ? '+' : diff < 0 ? '-' : '';
    const changeClass = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
    const changeColor = diff > 0 ? 'var(--green)' : diff < 0 ? 'var(--red)' : 'var(--text3)';
    if (diff > 0) changeHtml = `<div class="salary-change up">▲ ${fmt(diff)} (${fa('+' + pct)}٪) نسبت به ماه قبل</div>`;
    else if (diff < 0) changeHtml = `<div class="salary-change down">▼ ${fmt(-diff)} (${fa(pct)}٪) نسبت به ماه قبل</div>`;
    else changeHtml = `<div class="salary-change flat">= بدون تغییر نسبت به ماه قبل</div>`;
    changeHero = `<div class="salary-change-hero">
      <div><strong style="color:${changeColor}">${diff > 0 ? '▲' : diff < 0 ? '▼' : '='} ${fa(sign + Math.abs(pct))}٪</strong><small>${changeClass === 'up' ? 'افزایش' : changeClass === 'down' ? 'کاهش' : 'بدون تغییر'} نسبت به ماه قبل</small></div>
      <div class="amount">${diff === 0 ? 'بدون تغییر مبلغ' : `${diff > 0 ? '+' : '-'}${fmt(Math.abs(diff))} ${_curLabel()}`}</div>
    </div>`;
  }

  // ── Sparkline / area chart (SVG) ──
  const chartMonths = months.slice(-12);
  const W = 600, H = chartMonths.length <= 2 ? 76 : 112, PAD = 8;
  const cMin = Math.min(...chartMonths.map(m => m.total));
  const cMax = Math.max(...chartMonths.map(m => m.total));
  const range = Math.max(cMax - cMin, 1);
  const n = chartMonths.length;
  const stepX = n > 1 ? (W - PAD * 2) / (n - 1) : 0;
  const pts = chartMonths.map((m, i) => {
    const x = PAD + i * stepX;
    const y = PAD + (H - PAD * 2) * (1 - (m.total - cMin) / range);
    return { x, y, m };
  });
  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${H - PAD} L${pts[0].x.toFixed(1)},${H - PAD} Z`;
  const dots = pts.map((p, i) => {
    const rolesTotal = (p.m.roles || []).reduce((a, r) => a + (r.amount || 0), 0);
    const bonus = (p.m.roles || []).filter(r => /پاداش|bonus/i.test(r.role_label || '')).reduce((a, r) => a + (r.amount || 0), 0);
    const benefit = Math.max(rolesTotal - bonus, 0);
    const isLast = i === pts.length - 1;
    return `
    <circle class="salary-chart-point" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isLast ? '4.5' : '3.5'}" fill="${isLast && diff >= 0 ? 'var(--green)' : 'var(--accent2)'}" stroke="var(--bg3)" stroke-width="2">
      <title>${escapeHtml(p.m.label)}
حقوق: ${fmt(p.m.total)}
پایه: ${fmt(p.m.fixed_salary || 0)}
مزایا: ${fmt(benefit)}
پاداش: ${fmt(bonus)}
${p.m.paid ? 'پرداخت شد' : 'در انتظار پرداخت'}</title>
    </circle>`;
  }).join('');
  const svg = `
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <defs>
        <linearGradient id="sgrad${t.staff_id}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--accent2)" stop-opacity="0.35"/>
          <stop offset="100%" stop-color="var(--accent2)" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <path d="${areaPath}" fill="url(#sgrad${t.staff_id})" stroke="none"/>
      <path d="${linePath}" fill="none" stroke="${diff >= 0 ? 'var(--green)' : 'var(--accent2)'}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      ${dots}
    </svg>`;
  // Show a few month labels beneath the chart (avoid crowding)
  const labelIdxs = n <= 6 ? pts.map((_, i) => i) : [0, Math.floor((n - 1) / 2), n - 1];
  const chartLabels = labelIdxs.map(i => `<span>${chartMonths[i].label.split(' ')[0]}</span>`).join('');

  // ── Salary breakdown for latest month ──
  let breakdownHtml = '';
  if (last.fixed_salary || (last.roles && last.roles.length)) {
    const rows = [];
    const addBreakdownRow = (label, value) => {
      const pct = last.total ? Math.max(2, Math.round((Math.abs(value) / last.total) * 100)) : 0;
      rows.push(`<div class="salary-breakdown-row">
        <div class="top"><span class="label">${label}</span><span class="val">${value ? `${fmt(value)} ${_curLabel()}` : '—'}</span></div>
        <div class="salary-bar"><span style="width:${pct}%"></span></div>
      </div>`);
    };
    if (last.fixed_salary) addBreakdownRow('حقوق پایه', last.fixed_salary);
    (last.roles || []).forEach(r => {
      addBreakdownRow(r.role_label || 'مزایا', r.amount || 0);
    });
    if (!(last.roles || []).some(r => /پاداش|bonus/i.test(r.role_label || ''))) addBreakdownRow('پاداش', 0);
    addBreakdownRow('کسورات', 0);
    breakdownHtml = `<div class="salary-breakdown">
      <div class="salary-breakdown-title">ترکیب حقوق ${escapeHtml(last.label)}</div>
      ${rows.join('')}
    </div>`;
  }

  // ── Smart insight sentence ──
  let insight = '';
  if (prev && diff !== 0) {
    const dominant = (last.roles && last.roles.length)
      ? [...last.roles].sort((a, b) => b.amount - a.amount)[0]
      : null;
    const reason = diff > 0
      ? (dominant ? `که عمدتاً به دلیل <b>${escapeHtml(dominant.role_label)}</b> بوده است` : `که به دلیل افزایش حقوق پایه بوده است`)
      : '';
    insight = `<div class="salary-insight"><div class="salary-insight-title">تحلیل هوشمند</div>حقوق این ماه نسبت به ماه قبل <b>${fa(Math.abs(pct))}٪ ${diff > 0 ? 'افزایش' : 'کاهش'}</b> داشته است${reason}. روند پرداخت در ${fa(months.length)} ماه اخیر ${paidCount === months.length ? '<b>منظم</b>' : `<b>${fa(paidCount)} پرداخت ثبت‌شده</b>`} بوده و میانگین دریافتی <b>${fmt(avg)} ${_curLabel()}</b> است.</div>`;
  } else {
    insight = `<div class="salary-insight"><div class="salary-insight-title">تحلیل هوشمند</div>میانگین حقوق <b>${escapeHtml(t.name)} ${escapeHtml(t.lname)}</b> در ${fa(months.length)} ماه اخیر <b>${fmt(avg)} ${_curLabel()}</b> بوده است. برای تحلیل تغییرات، حداقل یک ماه دیگر داده لازم است.</div>`;
  }

  const goalHtml = `<div>
    <div class="salary-goal-card">
      <div class="salary-goal-label">هدف حقوق</div>
      <div class="salary-goal-value">${fmt(salaryGoal)} ${_curLabel()}</div>
      <div class="salary-bar" style="margin-top:8px"><span style="width:${goalPct}%"></span></div>
      <div class="salary-goal-sub">فعلی: ${fmt(last.total)} تومان، ${fa(goalPct)}٪ هدف</div>
    </div>
    ${teamAvg ? `<div class="salary-goal-card">
      <div class="salary-goal-label">مقایسه با تیم</div>
      <div class="salary-goal-value">${fa(Math.abs(teamDeltaPct))}٪ ${teamDeltaPct >= 0 ? 'بیشتر' : 'کمتر'}</div>
      <div class="salary-goal-sub">میانگین تیم: ${fmt(teamAvg)} ${_curLabel()}</div>
    </div>` : ''}
  </div>`;

  const slipPayload = (m) => encodeURIComponent(JSON.stringify({
    staff: `${t.name || ''} ${t.lname || ''}`.trim(),
    label: m.label,
    total: m.total || 0,
    paid: !!m.paid,
    paid_date: m.paid_date || '',
    fixed_salary: m.fixed_salary || 0,
    roles: m.roles || [],
  }));

  const timelineHtml = months.slice(-2).reverse().map(m => `<div class="salary-timeline-item">
    <div>
      <div class="salary-timeline-month">${escapeHtml(m.label)}</div>
      <div class="salary-timeline-status">${m.paid ? '✓ پرداخت شد' : 'در انتظار پرداخت'}</div>
    </div>
    <div>
      <div class="salary-timeline-amount">${fmt(m.total)} ${_curLabel()}</div>
      <button class="salary-slip-link" type="button" onclick="openSalarySlip('${slipPayload(m)}')">مشاهده فیش</button>
    </div>
  </div>`).join('');
  const reportTitle = `گزارش حقوق ${escapeHtml(t.name)} ${escapeHtml(t.lname)}`;
  const reportText = `${reportTitle}
حقوق این ماه: ${fmt(last.total)} ${_curLabel()}
تغییر نسبت به ماه قبل: ${prev ? `${pct > 0 ? '+' : ''}${fa(pct)}٪، ${fmt(Math.abs(diff))} ${_curLabel()}` : 'بدون سابقه'}
میانگین: ${fmt(avg)} ${_curLabel()}
وضعیت پرداخت: ${fa(paidCount)} از ${fa(months.length)} ماه پرداخت شده`;
  const encodedReportTitle = encodeURIComponent(reportTitle);
  const encodedReportText = encodeURIComponent(reportText);

  // ── Full month-by-month table (collapsible) ──
  const tableRows = months.slice().reverse().map((m, idx, arr) => {
    const p = arr[idx + 1];
    let changeBadge = '—', changeColor = 'var(--text3)';
    if (p) {
      const d = m.total - p.total;
      if (d > 0) { changeBadge = `▲ ${fmt(d)}`; changeColor = 'var(--green)'; }
      else if (d < 0) { changeBadge = `▼ ${fmt(-d)}`; changeColor = 'var(--red)'; }
      else changeBadge = '= بدون تغییر';
    }
    return `<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:4px 6px;font-weight:500">${escapeHtml(m.label)}</td>
      <td style="padding:4px 6px">${fmt(m.total)} ${_curLabel()}</td>
      <td style="padding:4px 6px;color:${changeColor};font-weight:600">${changeBadge}</td>
      <td style="padding:4px 6px">${m.paid ? '<span style="color:var(--green)">✓ پرداخت شد</span>' : '<span style="color:var(--text3)">در انتظار</span>'}</td>
      <td style="padding:4px 6px"><button class="salary-slip-link" type="button" onclick="openSalarySlip('${slipPayload(m)}')">مشاهده فیش</button></td>
    </tr>`;
  }).join('');

  return `<div class="trend-block" data-name="${escapeHtml(t.name)} ${escapeHtml(t.lname)}">
    <div class="salary-toolbar">
      <div class="salary-range-tabs" aria-label="بازه زمانی">
        ${['۳ ماه','۶ ماه','۱۲ ماه','همه'].map(x => `<button class="${x === rangeLabel ? 'active' : ''}" type="button">${x}</button>`).join('')}
      </div>
      <div class="salary-actions">
        <button class="salary-action-btn" type="button" onclick="window.print()">دانلود PDF</button>
        <button class="salary-action-btn" type="button" onclick="shareSalaryReport('${encodedReportText}')">اشتراک‌گذاری</button>
        <button class="salary-action-btn" type="button" onclick="emailSalaryReport('${encodedReportTitle}','${encodedReportText}')">ارسال ایمیل</button>
        <button class="salary-action-btn" type="button" onclick="window.print()">چاپ</button>
      </div>
    </div>

    <div class="salary-head">
      <div class="salary-who">
        <div class="salary-avatar">${(t.name || '؟').charAt(0)}</div>
        <div>
          <div class="salary-name">${escapeHtml(t.name)} ${escapeHtml(t.lname)}</div>
          <div class="salary-name-sub">پروفایل مالی پرسنل/عضو، پرداخت ${escapeHtml(last.label)}</div>
        </div>
      </div>
      <div class="salary-current">
        <div class="salary-current-kicker">حقوق این ماه</div>
        <div class="salary-current-amount">${fmt(last.total)} <span>${_curLabel()}</span></div>
        ${changeHtml}
      </div>
    </div>

    ${changeHero}

    <div class="salary-chart-wrap">
      ${svg}
      <div class="salary-chart-labels">${chartLabels}</div>
    </div>

    <div class="salary-mini-stats">
      <div class="salary-mini-stat primary"><div class="salary-mini-label">بیشترین حقوق</div><div class="salary-mini-value">${fmt(maxV)}</div><div class="salary-mini-hint">▲ رکورد</div></div>
      <div class="salary-mini-stat"><div class="salary-mini-label">میانگین</div><div class="salary-mini-value">${fmt(avg)}</div></div>
      <div class="salary-mini-stat"><div class="salary-mini-label">مجموع پرداخت</div><div class="salary-mini-value">${fmt(totalPaid)}</div></div>
      <div class="salary-mini-stat"><div class="salary-mini-label">تعداد پرداخت</div><div class="salary-mini-value">${fa(paidCount)} از ${fa(months.length)} ماه</div></div>
    </div>

    <div class="salary-finance-grid">
      ${breakdownHtml}
      ${goalHtml}
    </div>

    ${insight}

    <div class="salary-timeline">${timelineHtml}</div>

    <details class="salary-details">
      <summary>مشاهده تاریخچه کامل</summary>
      <table style="width:100%;font-size:11px;border-collapse:collapse">
        <thead><tr style="color:var(--text3)"><th style="text-align:right;padding:3px 6px">ماه</th><th style="text-align:right;padding:3px 6px">حقوق کل</th><th style="text-align:right;padding:3px 6px">تغییر</th><th style="text-align:right;padding:3px 6px">وضعیت</th><th style="text-align:right;padding:3px 6px">فیش</th></tr></thead>
        <tbody>${tableRows}</tbody>
      </table>
    </details>
  </div>`;
}

// ── Add/Edit staff ────────────────────────────────────────────────────────────
function openAddStaffChoice(defaultType = '') {
  openModal('افزودن', `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px">
      <button type="button" onclick="closeModal();openStaffModal(null,'personnel')" style="text-align:right;border:1px solid rgba(124,106,247,.35);background:rgba(124,106,247,.12);border-radius:12px;padding:14px;color:var(--text);font-family:var(--font);cursor:pointer">
        <div style="font-size:15px;font-weight:900;margin-bottom:6px">پرسنل</div>
        <div class="tp-desc" style="font-size:12px;color:var(--text3);line-height:1.8">کارمند یا نیروی اجرایی که نقش، چک‌لیست و گزارش عملکرد دارد.</div>
      </button>
      <button type="button" onclick="closeModal();openPartnerForm()" style="text-align:start;border:1px solid rgba(62,207,142,.35);background:rgba(62,207,142,.10);border-radius:12px;padding:14px;color:var(--text);font-family:var(--font);cursor:pointer">
        <div style="font-size:15px;font-weight:900;margin-bottom:6px">همکار پروژه‌ای</div>
        <div class="tp-desc" style="font-size:12px;color:var(--text3);line-height:1.8">مجری کارهای جدا جدا، مثل شینیون‌کار، تدوین‌گر یا تکنسین. برای هر کار سهم می‌گیرد و امتیاز و دفتر تسویه دارد.</div>
      </button>
      <button type="button" onclick="closeModal();openStaffModal(null,'member')" style="text-align:right;border:1px solid rgba(96,165,250,.35);background:rgba(96,165,250,.10);border-radius:12px;padding:14px;color:var(--text);font-family:var(--font);cursor:pointer">
        <div style="font-size:15px;font-weight:900;margin-bottom:6px">عضو</div>
        <div class="tp-desc" style="font-size:12px;color:var(--text3);line-height:1.8">فرد یا طرف حساب پرداختی مثل صاحب دفتر یا موجر.</div>
      </button>
    </div>
  `, [
    { label:'انصراف', cls:'btn-ghost', action:'closeModal()' },
  ]);
}

function openAddPersonnelFromTodo() {
  _staffReturnToTodoAfterSave = true;
  openStaffModal(null, 'personnel');
}

function openStaffModal(id = null, personType = 'personnel') {
  const editing = id !== null;
  const partner = editing ? _partnerById(id) : null;
  if (partner) return openPartnerForm(partner.id);
  return refreshRolesAndOpenStaffModal(editing, id, personType);
}

// Opens the salary form at the role counts.
async function openStaffCounts(id) {
  await openStaffModal(id);
  document.getElementById('staff-role-rows')?.previousElementSibling?.scrollIntoView({ block: 'start' });
}

// Paying while the counts are still 0 would record the month as paid with a wrong amount.
async function _staffCountsConfirmed(s) {
  if (!_staffCountsMissing(s)) return true;
  const choice = await _tpDialog({
    message: `کارکرد این ماه «${`${s.name || ''} ${s.lname || ''}`.trim()}» ثبت نشده است؛ مبلغ حقوق فعلاً کامل نیست.`,
    buttons: [
      { label: 'ثبت کارکرد', value: 'counts', primary: true },
      { label: 'با همین مبلغ ادامه بده', value: 'go' },
      { label: 'انصراف', value: 'cancel' },
    ],
  });
  if (choice === 'counts') await openStaffCounts(s.id);
  return choice === 'go';
}

function _staffLastCountsHtml(staffId) {
  const last = (_db.staff_monthly || []).filter(m => m.paid && String(m.staff_id) === String(staffId))
    .sort((a, b) => (b.jy * 100 + b.jm) - (a.jy * 100 + a.jm))[0];
  const parts = (last?.roles || []).filter(r => r.amount > 0).map(r => `${escapeHtml(r.role_label)} ${fa(r.count)} (${fmt(r.amount)})`);
  return `<div style="border:1px solid var(--border2);border-radius:10px;padding:10px 12px;margin-bottom:10px;font-size:12px;line-height:1.9">
    <div style="color:var(--amber)">کارکرد این ماه ثبت نشده است. جلوی هر نقش، تعداد کار این ماه را بنویسید؛ برای کار ماهانه عدد ۱ بگذارید. مبلغ حقوق خودش حساب می‌شود.</div>
    ${parts.length ? `<div style="color:var(--text2)">آخرین پرداخت، ${DateService.recordMonthLabel(last.jy, last.jm)}: ${parts.join(' · ')}</div>` : ''}
  </div>`;
}

async function openQuickStaffModal() {
  STAFF_ROLES = await window.api.staffRoles.getAll();
  openModal('⚡ افزودن سریع همکار', `
    <div style="background:rgba(124,106,247,.10);border:1px solid rgba(124,106,247,.22);border-radius:12px;padding:12px;margin-bottom:12px">
      <div class="tp-desc" style="font-size:13px;font-weight:800;color:var(--text);margin-bottom:4px">ثبت سریع برای وقتی که فقط می‌خواهی همکار را وارد لیست کنی.</div>
      <div class="tp-desc" style="font-size:11px;color:var(--text3);line-height:1.8">بعداً از گزینه تنظیمات همکاری می‌توانی نقش‌ها، یادآوری حقوق و جزئیات کامل را تکمیل کنی.</div>
    </div>
    <div class="form-grid">
      <div class="form-group">
        <label class="form-label">نام *</label>
        <input class="form-input" id="qst-name" placeholder="نام" autofocus>
      </div>
      <div class="form-group">
        <label class="form-label">نام خانوادگی</label>
        <input class="form-input" id="qst-lname" placeholder="نام خانوادگی">
      </div>
      <div class="form-group">
        <label class="form-label">شماره تماس</label>
        <input class="form-input" id="qst-phone" inputmode="tel" placeholder="مثلاً 0912...">
      </div>
      <div class="form-group">
        <label class="form-label">حقوق ثابت ماهانه</label>
        <input class="form-input amount-input" id="qst-salary" type="text" inputmode="decimal" data-num placeholder="اختیاری">
      </div>
      <div class="form-group full">
        <label class="form-label">شماره کارت</label>
        <input class="form-input" id="qst-card" style="direction:ltr;text-align:right" placeholder="اختیاری">
      </div>
    </div>
  `, [
    { label: 'افزودن سریع', cls: 'btn-primary', action: 'saveQuickStaff()' },
    { label: 'افزودن کامل به‌جایش', cls: 'btn-ghost', action: 'closeModal();openStaffModal()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  setTimeout(() => document.getElementById('qst-name')?.focus(), 80);
}

async function saveQuickStaff() {
  const name = document.getElementById('qst-name')?.value.trim();
  if (!name) { showToast('نام را وارد کنید', 'error'); return; }
  await window.api.staff.add({
    name,
    lname: document.getElementById('qst-lname')?.value || '',
    phone: document.getElementById('qst-phone')?.value || '',
    card_number: document.getElementById('qst-card')?.value || '',
    role_id: STAFF_ROLES[0]?.id,
    roles: [],
    salary: +(document.getElementById('qst-salary')?.value || 0),
    start_date: '',
    repeat_months: 0,
    note: 'ثبت سریع',
  });
  closeModal();
  showToast(`${name} سریع اضافه شد ✓`, 'success');
  await renderStaff();
}

function staffRoleTagSuffix(r) {
  const label = r.role_label || r.label || '';
  const items = Array.isArray(r.bonus_items) ? r.bonus_items.filter(i => i.amount > 0 || String(i.note || '').trim() || +(i.count || 0) > 0) : [];
  const total = _staffRolePayTotal({ ...r, label });
  if (!total) return '';
  if (isStaffBonusRoleLabel(label)) {
    if (items.length > 1) return `: ${fmt(total)} (${fa(items.length)} آیتم)`;
    return `: ${fmt(total)}`;
  }
  const rates = [...new Set(items.map(i => _staffRoleItemRate(r, i)).filter(n => n > 0))];
  const count = items.reduce((a, i) => a + Math.max(0, +(i.count || 0)), 0) || Math.max(0, +(r.count ?? 1));
  if (rates.length > 1) return `: ${fmt(total)} (${fa(count)} واحد، نرخ‌های مختلف)`;
  if (count > 1 && rates.length === 1) return `: ${fmt(rates[0])}×${fa(count)}`;
  return `: ${fmt(total)}`;
}

async function openStaffPayslip(monthlyId) {
  const paidHistory = await window.api.staffMonthly.getAllPaid();
  const m = paidHistory.find(x => String(x.id) === String(monthlyId));
  if (!m) { showToast('فیش حقوقی پیدا نشد', 'error'); return; }
  const staffName = `${m.name || ''} ${m.lname || ''}`.trim() || 'پرسنل';
  const bizName = (META?.business_name || META?.app_title || 'TeamPulse').trim();
  const cur = _curLabel();
  const lines = [];
  if (Number(m.fixed_salary || 0) > 0) lines.push({ label: 'حقوق ثابت', amount: Number(m.fixed_salary) });
  (m.roles || []).forEach(r => {
    const amt = Number(r.total ?? r.amount ?? 0);
    if (amt > 0) lines.push({ label: r.role_label || r.label || 'نقش', amount: amt });
  });
  if (!lines.length && Number(m.total || 0) > 0) lines.push({ label: 'حقوق پایه', amount: Number(m.total) });
  const adj = Number(m.adj_total || 0);
  if (adj !== 0) lines.push({ label: adj > 0 ? 'پاداش / اضافه' : 'جریمه / کسور', amount: adj });
  const grand = Number(m.grand_total ?? m.total ?? 0);
  const words = grand > 0 && typeof numberToPersianWords === 'function' ? `${numberToPersianWords(Math.floor(grand))} ${cur}` : '';
  const paidDate = m.paid_date ? DateService.disp(m.paid_date) : '—';
  const textLines = [
    `فیش حقوقی — ${bizName}`,
    `پرسنل: ${staffName}`,
    `دوره: ${m.label || '—'}`,
    `تاریخ پرداخت: ${paidDate}`,
    '──────────────',
    ...lines.map(l => `${l.label}: ${l.amount < 0 ? '-' : ''}${fmt(Math.abs(l.amount))} ${cur}`),
    '──────────────',
    `جمع قابل پرداخت: ${fmt(grand)} ${cur}`,
    ...(words ? [`به حروف: ${words}`] : []),
  ].join('\n');
  window._lastStaffPayslipText = textLines;
  window._lastStaffPayslipHtml = `<div class="tp-payslip" id="tp-payslip-doc">
    <div class="tp-payslip-head">
      <div><strong>${escapeHtml(bizName)}</strong><span>فیش حقوقی</span></div>
      <div class="tp-payslip-period">${escapeHtml(m.label || '—')}</div>
    </div>
    <div class="tp-payslip-meta">
      <div><span>نام و نام‌خانوادگی:</span><b>${escapeHtml(staffName)}</b></div>
      <div><span>تاریخ پرداخت:</span><b>${escapeHtml(paidDate)}</b></div>
    </div>
    <div class="tp-payslip-rows">
      ${lines.map(l => `<div class="tp-payslip-row"><span>${escapeHtml(l.label)}</span><b class="${l.amount < 0 ? 'is-neg' : ''}">${l.amount < 0 ? '-' : ''}${fmt(Math.abs(l.amount))} ${cur}</b></div>`).join('')}
    </div>
    <div class="tp-payslip-total">
      <div><span>جمع پرداخت‌شده</span><strong>${fmt(grand)} ${cur}</strong></div>
      ${words ? `<div class="tp-payslip-words">${escapeHtml(words)}</div>` : ''}
    </div>
  </div>`;
  openModal(`🖨 فیش حقوقی — ${escapeHtml(staffName)}`, window._lastStaffPayslipHtml, [
    { label: '🖨 چاپ / PDF', cls: 'btn-primary', action: 'printStaffPayslip()' },
    { label: '📋 کپی متن', cls: 'btn-ghost', action: 'copyStaffPayslip()' },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function copyStaffPayslip() {
  if (!window._lastStaffPayslipText) return;
  copyToClipboard(window._lastStaffPayslipText, 'متن فیش حقوقی کپی شد ✓');
}

function printStaffPayslip() {
  const doc = document.getElementById('tp-payslip-doc');
  if (!doc) return;
  const w = window.open('', '_blank', 'width=640,height=720');
  if (!w) { showToast('پنجره چاپ مسدود شد؛ اجازه باز شدن پاپ‌آپ بدهید', 'error'); return; }
  w.document.write(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>فیش حقوقی</title><style>body{font-family:Tahoma,Vazirmatn,sans-serif;padding:24px;color:#111;background:#fff}.tp-payslip{border:1px solid #ccc;border-radius:12px;padding:20px;max-width:520px;margin:0 auto}.tp-payslip-head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #222;padding-bottom:10px;margin-bottom:14px}.tp-payslip-head span{display:block;font-size:12px;color:#555}.tp-payslip-meta{display:flex;justify-content:space-between;gap:12px;margin-bottom:14px;font-size:13px}.tp-payslip-row{display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px dashed #ddd;font-size:13px}.tp-payslip-row b.is-neg{color:#c00}.tp-payslip-total{margin-top:14px;padding-top:10px;border-top:2px solid #222}.tp-payslip-total>div:first-child{display:flex;justify-content:space-between;font-size:15px}.tp-payslip-words{font-size:12px;color:#444;margin-top:4px}</style></head><body>${doc.outerHTML}</body></html>`);
  w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch (_) {} }, 150);
}

function isStaffBonusRoleLabel(label) {
  return /پاداش|bonus/i.test(label || '');
}

function findStaffMonthlyForPayment(payment, monthlyRecords) {
  const list = monthlyRecords || [];
  if (payment?.monthly_id != null && payment.monthly_id !== '') {
    const byId = list.find(m => String(m.id) === String(payment.monthly_id));
    if (byId) return byId;
  }
  const note = String(payment?.note || '').trim();
  if (!note) return null;
  return list.find(m => note === `حقوق ${m.label}`) || null;
}

function staffPayRoleItemHtml(role, item) {
  const isBonus = isStaffBonusRoleLabel(role.role_label || role.label);
  const note = String(item.note || '').trim();
  const count = Math.max(0, +(item.count || 0));
  const unit = _staffRoleItemRate(role, item);
  const noteHtml = note ? `<span class="staff-pay-item-note">${escapeHtml(note)}</span>` : '';
  if (isBonus) {
    return `<li>${noteHtml}${noteHtml && unit ? '<span class="staff-pay-item-dot">·</span>' : ''}${unit ? `<span class="staff-pay-item-amt">${fmt(unit)} ${_curLabel()}</span>` : ''}</li>`;
  }
  const total = unit * count;
  const bits = [
    noteHtml,
    unit ? `<span class="staff-pay-item-amt">${fmt(unit)}</span>` : '',
    count ? `<span class="staff-pay-item-count">× ${fa(count)}</span>` : '',
    total ? `<span class="staff-pay-item-total">${fmt(total)} ${_curLabel()}</span>` : '',
  ].filter(Boolean);
  return `<li>${bits.join('<span class="staff-pay-item-dot">·</span>')}</li>`;
}

function staffPayRoleChipHtml(role, amount, items) {
  const label = role.role_label || role.label || 'نقش';
  const isBonus = isStaffBonusRoleLabel(label);
  const count = items.reduce((a, i) => a + Math.max(0, +(i.count || 0)), 0);
  const meta = isBonus
    ? (items.length > 1 ? `${fa(items.length)} آیتم` : '')
    : (count > 0 ? `${fa(count)} نفر` : '');
  const head = `
    <span class="staff-pay-role-name">${escapeHtml(label)}</span>
    ${meta ? `<span class="staff-pay-role-meta">${meta}</span>` : ''}
    <span class="staff-pay-role-amt">${amount ? `${fmt(amount)} ${_curLabel()}` : '—'}</span>`;
  if (!items.length) return `<div class="staff-pay-role">${head}</div>`;
  return `<details class="staff-pay-role is-expandable">
    <summary>${head}</summary>
    <ul class="staff-pay-role-items">${items.map(item => staffPayRoleItemHtml(role, item)).join('')}</ul>
  </details>`;
}

function staffPayRolesHtml(roles, fixedSalary = 0) {
  const chips = [];
  if (+fixedSalary > 0) {
    chips.push(staffPayRoleChipHtml({ role_label: 'حقوق ثابت' }, +fixedSalary, []));
  }
  (roles || []).forEach(role => {
    const items = _staffRoleFilledItems(role);
    const amount = +(role.amount || 0) || _staffRolePayTotal(role);
    if (!amount && !items.length) return;
    chips.push(staffPayRoleChipHtml(role, amount, items));
  });
  if (!chips.length) return '';
  return `<div class="staff-pay-roles">${chips.join('')}</div>`;
}

function staffBonusItemsFromRole(role) {
  const saved = Array.isArray(role?.bonus_items) ? role.bonus_items : [];
  const defaultRate = Math.max(0, +(role?.amount || 0));
  const isBonus = isStaffBonusRoleLabel(role?.role_label || role?.label || '');
  const items = (saved.length ? saved : [{ amount: 0, note: '', count: 0 }]).map(item => ({
    amount: +(item?.amount || 0),
    note: item?.note || '',
    count: Math.max(0, +(item?.count || 0)),
  }));
  const hasRowCount = items.some(item => item.count > 0);
  if (!hasRowCount && Math.max(0, +(role?.count || 0)) > 0) items[0].count = Math.max(0, +(role.count || 0));
  if (!isBonus && defaultRate > 0) {
    items.forEach(item => { if (item.amount <= 0) item.amount = defaultRate; });
  }
  return items;
}

function staffBonusItemHtml(item = {}, disabled = false, roleLabel = '') {
  const isBonus = isStaffBonusRoleLabel(roleLabel);
  if (!isBonus) {
    return `
    <div class="bonus-item bonus-item-note">
      <div class="role-field">
        <label class="form-label">شرح کار</label>
        <input class="form-input bonus-note" value="${escapeHtml(item.note || '')}" ${disabled ? 'disabled' : ''} placeholder="مثلاً از Export 101 تا 126 — رضا" oninput="updateStaffBonusTotal(this)">
      </div>
      <div class="role-field role-field-sm">
        <label class="form-label">نرخ</label>
        <input class="form-input work-rate" type="text" data-num min="0" inputmode="numeric" value="${Math.max(0, +(item.amount || 0))}" ${disabled ? 'disabled' : ''} oninput="updateStaffBonusTotal(this)">
      </div>
      <div class="role-field role-field-sm">
        <label class="form-label">تعداد</label>
        <input class="form-input bonus-count" type="text" data-num min="0" step="1" inputmode="numeric" value="${Math.max(0, +(item.count || 0))}" ${disabled ? 'disabled' : ''} oninput="updateStaffBonusTotal(this)">
      </div>
      <button type="button" class="bonus-remove" onclick="removeStaffBonusItem(this)" title="حذف شرح">×</button>
    </div>`;
  }
  return `
    <div class="bonus-item">
      <div class="role-field">
        <label class="form-label">مبلغ پاداش</label>
        <input class="form-input bonus-amount amount-input" type="text" inputmode="decimal" data-num min="0" value="${item.amount || 0}" ${disabled ? 'disabled' : ''} oninput="updateStaffBonusTotal(this)">
      </div>
      <div class="role-field">
        <label class="form-label">دلیل / توضیحات</label>
        <input class="form-input bonus-note" value="${escapeHtml(item.note || '')}" ${disabled ? 'disabled' : ''} placeholder="مثلاً عملکرد عالی، جذب ${_entityWord()}، انجام پروژه...">
      </div>
      <button type="button" class="bonus-remove" onclick="removeStaffBonusItem(this)" title="حذف آیتم">×</button>
    </div>`;
}

function staffRoleRowHtml(role, existing) {
  const checked = !!existing;
  const isBonus = isStaffBonusRoleLabel(role.label);
  const defaultRate = isBonus
    ? 0
    : (Math.max(0, +(existing?.amount || 0)) || (+(existing?.bonus_items?.find(item => +(item.amount || 0) > 0)?.amount || 0)));
  const items = staffBonusItemsFromRole({ ...(existing || {}), amount: isBonus ? existing?.amount : defaultRate, label: role.label });
  const count = isBonus
    ? Math.max(0, +(existing?.count ?? 1))
    : items.reduce((a, item) => a + Math.max(0, +(item.count || 0)), 0);
  const rate = isBonus
    ? items.reduce((a, item) => a + (+(item.amount || 0)), 0)
    : defaultRate;
  const total = _staffRolePayTotal({ ...(existing || {}), amount: isBonus ? rate : defaultRate, count, bonus_items: items, label: role.label });
  const summaryText = isBonus ? `${fmt(rate)} ${_curLabel()}` : (count ? `${fa(count)} نفر` : 'بدون تعداد');
  return `
    <div class="role-row staff-items-row" data-role-label="${escapeHtml(role.label)}" data-role-kind="${isBonus ? 'bonus' : 'rate'}" data-pay-total="${total}">
      <label class="role-row-label">
        <input type="checkbox" class="role-checkbox" data-role-id="${role.id}" ${checked ? 'checked' : ''}
          onchange="onRoleCheckChange(this)">
        <span>${escapeHtml(role.label)}</span>
      </label>
      ${isBonus ? '' : `
      <div class="role-rate-row">
        <div class="role-field">
          <label class="form-label">نرخ پیش‌فرض (${_curLabel()})</label>
          <input class="form-input role-amount amount-input" type="text" inputmode="decimal" data-num min="0" placeholder="0" value="${rate ?? ''}" ${checked ? '' : 'disabled'} oninput="updateRoleRowTotal(this)">
        </div>
      </div>
      <p class="tp-desc role-rate-hint">این نرخ روی ردیف جدید می‌نشیند. برای یک مشتری خاص، نرخ همان ردیف را عوض کن؛ جمع پایین از ردیف‌ها حساب می‌شود.</p>
      `}
      <details class="bonus-details" ${checked ? 'open' : ''}>
        <summary>
          ${isBonus ? `آیتم‌های ${escapeHtml(role.label)}` : `شرح کارهای ${escapeHtml(role.label)}`}
          <button type="button" class="bonus-add-btn" onclick="event.preventDefault();event.stopPropagation();addStaffBonusItem(this)" title="${isBonus ? 'افزودن پاداش' : 'افزودن شرح'}">+</button>
          <span class="bonus-summary-amount">${summaryText}</span>
        </summary>
        <div class="bonus-items">
          ${items.map(item => staffBonusItemHtml(item, !checked, role.label)).join('')}
        </div>
      </details>
      <div class="role-row-fields">
        ${isBonus ? `
        <div class="role-field">
          <label class="form-label">جمع آیتم‌ها (${_curLabel()})</label>
          <input class="form-input role-amount" type="text" inputmode="decimal" data-num placeholder="0" value="${rate ?? ''}" ${checked ? '' : 'disabled'} readonly oninput="updateRoleRowTotal(this)">
        </div>` : ''}
        <div class="role-field role-field-sm">
          <label class="form-label">${isBonus ? 'تعداد' : 'جمع تعداد'}</label>
          <input class="form-input role-count" type="text" data-num min="0" step="1" inputmode="numeric" placeholder="1" value="${count ?? ''}" ${checked ? '' : 'disabled'} ${isBonus ? 'oninput="updateRoleRowTotal(this)"' : 'readonly'}>
        </div>
        <div class="role-field role-total-wrap">
          <label class="form-label">${isBonus ? 'جمع کل این نقش' : 'جمع ردیف‌ها'}</label>
          <div class="role-total-amount">${fmt(total)} ${_curLabel()}</div>
          <div class="role-total-words">${total > 0 ? numberToPersianWords(total) + (' '+_curLabel()+'') : ''}</div>
        </div>
      </div>
    </div>`;
}

async function refreshRolesAndOpenStaffModal(editing, id, personType = 'personnel') {
  STAFF_ROLES = await window.api.staffRoles.getAll();
  let s = null;
  if (editing) {
    const list = await window.api.staff.getAll();
    s = list.find(x => x.id === id);
  }
  const currentType = s?.person_type || personType || 'personnel';
  const isPersonnel = currentType === 'personnel';
  // Find existing reminder repeat setting for this staff member
  const allReminders = editing ? await window.api.staffReminders.getAll() : [];
  const existingRem = allReminders.find(r => r.staff_id === id);
  const currentRepeat = existingRem ? Number(existingRem.repeat_months || 0) : (editing ? Number(s?.repeat_months ?? 0) : 1);
  const roleRows = STAFF_ROLES.map(r => staffRoleRowHtml(r, (s?.roles || []).find(x => x.role_id === r.id))).join('');

  const hasExtraStaff = !!(editing && (s?.email || s?.card_number || s?.todo_reviewer_id || s?.note || (s?.payment_timing && s.payment_timing !== 'end')));
  openModal(editing ? 'حساب و کتاب' : (isPersonnel ? 'افزودن پرسنل' : 'افزودن عضو'), `
    ${editing && s && isPersonnel && !_isTeamGuest() ? `<div class="form-group">
      <label class="form-label" for="st-profile-photo">عکس پروفایل</label>
      <input type="file" class="form-input" id="st-profile-photo" accept="image/*">
      <div><button type="button" class="btn btn-ghost btn-sm" id="st-profile-save" onclick="saveStaffProfilePhotoFromEdit(${Number(id)})">ذخیره عکس</button></div>
    </div>` : ''}
    <input type="hidden" id="st-person-type" value="${currentType}">
    <div class="form-grid stu-form-compact">
      <div class="form-group">
        <label class="form-label">نام *</label>
        <input class="form-input" id="st-name" placeholder="نام" value="${s?.name||''}">
      </div>
      <div class="form-group">
        <label class="form-label">نام خانوادگی</label>
        <input class="form-input" id="st-lname" placeholder="نام خانوادگی" value="${s?.lname||''}">
      </div>
      <div class="form-group">
        <label class="form-label">شماره تماس</label>
        <input class="form-input" id="st-phone" dir="ltr" inputmode="tel" placeholder="09xxxxxxxxx" value="${s?.phone||''}">
      </div>
      <div class="form-group">
        <label class="form-label">حقوق ثابت ماهانه (${_curLabel()})</label>
        <input class="form-input amount-input" id="st-salary" type="text" inputmode="decimal" data-num placeholder="۰" value="${s?.salary||0}" oninput="updateStaffModalGrandTotal()">
      </div>
      ${isPersonnel && !_isTeamGuest() ? `<div class="form-group">
        <label class="form-label" for="st-work-mode">نحوه کار</label>
        <select class="form-select" id="st-work-mode" onchange="_syncStaffWorkModeHint()">
          ${Object.entries(STAFF_WORK_MODES).map(([key, m]) => `<option value="${key}" ${staffWorkMode(s) === key ? 'selected' : ''}>${m.label}</option>`).join('')}
        </select>
        <div id="st-work-mode-hint" style="font-size:10.5px;color:var(--text3);line-height:1.6;margin-top:3px">${STAFF_WORK_MODES[staffWorkMode(s)].hint}</div>
      </div>` : ''}
      <div class="form-group">
        ${calendarDateFieldHtml('st-start', s?.start_date || '', 'تاریخ شروع همکاری')}
      </div>
    </div>

    ${isPersonnel ? `
      <details class="stu-more-box st-roles-box" style="margin-top:12px" ${editing && (s?.roles || []).length ? 'open' : ''}>
        <summary class="stu-more-summary st-roles-summary">
          <span>نقش‌ها و تعرفه کارها</span>
          <span class="st-roles-badge">${(s?.roles || []).length ? `${fa((s.roles || []).length)} نقش فعال` : `${fa(STAFF_ROLES.length)} نقش`}</span>
        </summary>
        <div style="margin-top:10px">
          ${editing && _staffCountsMissing(s) ? _staffLastCountsHtml(id) : ''}
          <div id="staff-role-rows">
            ${roleRows}
          </div>
          <div class="st-add-role-row">
            <input class="form-input" id="st-newrole" placeholder="نام نقش جدید...">
            <button type="button" class="btn btn-ghost btn-sm" onclick="addRoleInline()">+ افزودن نقش</button>
          </div>
        </div>
      </details>
    ` : `
      <div id="staff-role-rows" style="display:none"></div>
    `}

    <details class="stu-more-box" style="margin-top:12px" ${hasExtraStaff ? 'open' : ''}>
      <summary class="stu-more-summary">جزئیات بیشتر (شماره کارت، ایمیل، سرپرست، موعد حقوق، یادداشت)</summary>
      <div class="form-grid stu-more-grid">
        <div class="form-group">
          <label class="form-label">شماره کارت</label>
          <input class="form-input" id="st-card" dir="ltr" value="${s?.card_number||''}" placeholder="xxxx-xxxx-xxxx-xxxx">
        </div>
        <div class="form-group">
          <label class="form-label">ایمیل دسترسی</label>
          <input class="form-input" id="st-email" type="email" dir="ltr" value="${s?.email||''}" placeholder="برای لینک هم‌تیمی">
        </div>
        ${isPersonnel && !_isTeamGuest() ? `<div class="form-group full">
          <label class="form-label" for="st-todo-reviewer">کارهایش را چه کسی بررسی کند؟</label>
          <select class="form-select" id="st-todo-reviewer">
            <option value="">بدون بررسی همکار</option>
            ${(_db.staff || []).filter(x => staffIsPersonnel(x) && staffIsActive(x) && String(x.id) !== String(s?.id)).map(x => `<option value="${escapeHtml(String(x.id))}" ${String(s?.todo_reviewer_id || '') === String(x.id) ? 'selected' : ''}>${escapeHtml(_todoStaffName(x))}</option>`).join('')}
          </select>
        </div>` : ''}
        <div class="form-group">
          <label class="form-label">زمان پرداخت حقوق</label>
          <select class="form-select" id="st-payment-timing">
            <option value="end" ${(s?.payment_timing||'end')==='end'?'selected':''}>انتهای برج (پیش‌فرض)</option>
            <option value="start" ${s?.payment_timing==='start'?'selected':''}>ابتدای برج</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">تکرار یادآوری حقوق</label>
          <select class="form-select" id="st-repeat">
            <option value="1" ${currentRepeat > 0 ? 'selected' : ''}>ماهانه</option>
            <option value="0" ${currentRepeat === 0 ? 'selected' : ''}>بدون یادآوری</option>
          </select>
        </div>
        <div class="form-group full">
          <label class="form-label">یادداشت</label>
          <textarea class="form-textarea" id="st-note" rows="2" placeholder="یادداشت / اطلاعات تکمیلی">${s?.note||''}</textarea>
        </div>
      </div>
    </details>
  `, [
    { label: 'ذخیره', cls: 'btn-primary', action: editing ? `saveStaffEdit(${id})` : 'saveStaffNew()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  const actionsEl = document.querySelector('#modal-overlay .modal > .modal-actions');
  if (actionsEl && !actionsEl.querySelector('#staff-modal-grand-total')) {
    actionsEl.insertAdjacentHTML('beforeend', `
      <div id="staff-modal-grand-total" class="staff-modal-grand-total" data-editing="${editing ? '1' : '0'}">
        <div class="staff-modal-grand-label">مجموع حساب</div>
        <div class="staff-modal-grand-amount">۰ ${_curLabel()}</div>
        <div class="staff-modal-grand-words"></div>
      </div>`);
  }
  initDatePickers();
  initAmountHints();
  updateStaffModalGrandTotal();
}

function onRoleCheckChange(checkbox) {
  const row = checkbox.closest('.role-row');
  row.querySelectorAll('.role-amount,.role-count,.bonus-amount,.bonus-note,.bonus-count,.work-rate').forEach(el => el.disabled = !checkbox.checked);
  const bonusDetails = row.querySelector('.bonus-details');
  if (bonusDetails && checkbox.checked) bonusDetails.open = true;
  updateRoleRowTotal(row.querySelector('.role-amount'));
}

function updateRoleRowTotal(input) {
  const row = input.closest('.role-row');
  if (row.classList.contains('staff-items-row') || row.classList.contains('staff-bonus-row') || row.querySelector('.bonus-items')) {
    updateStaffBonusTotal(row);
    return;
  }
  const amount = +(row.querySelector('.role-amount').value || 0);
  const count = +(row.querySelector('.role-count').value || 0);
  const total = amount * count;
  row.dataset.payTotal = String(total);
  row.querySelector('.role-total-amount').textContent = `${fmt(total)} ${_curLabel()}`;
  row.querySelector('.role-total-words').textContent = total > 0 ? `${numberToPersianWords(total)} ${_curLabel()}` : '';
  updateStaffModalGrandTotal();
}

function updateStaffBonusTotal(elOrRow) {
  const row = elOrRow.closest ? elOrRow.closest('.role-row') : elOrRow;
  const isBonus = row.dataset.roleKind === 'bonus' || isStaffBonusRoleLabel(row.dataset.roleLabel);
  const amount = row.querySelector('.role-amount');
  const count = row.querySelector('.role-count');
  let unitRate = +(amount?.value || 0);
  let countValue = Math.max(0, +(count?.value || 0));
  let total;
  if (isBonus) {
    unitRate = [...row.querySelectorAll('.bonus-amount')].reduce((a, input) => a + (+(input.value || 0)), 0);
    if (amount) amount.value = unitRate;
    total = unitRate * countValue;
  } else {
    const defaultRate = Math.max(0, +(amount?.value || 0));
    countValue = 0;
    total = 0;
    row.querySelectorAll('.bonus-item').forEach(item => {
      const n = Math.max(0, +(item.querySelector('.bonus-count')?.value || 0));
      const rate = Math.max(0, +(item.querySelector('.work-rate')?.value || 0)) || defaultRate;
      countValue += n;
      total += rate * n;
    });
    if (count) count.value = countValue;
  }
  row.dataset.payTotal = String(total);
  row.querySelector('.role-total-amount').textContent = `${fmt(total)} ${_curLabel()}`;
  row.querySelector('.role-total-words').textContent = total > 0 ? `${numberToPersianWords(total)} ${_curLabel()}` : '';
  const summaryAmount = row.querySelector('.bonus-summary-amount');
  if (summaryAmount) {
    if (isBonus) summaryAmount.textContent = `${fmt(unitRate)} ${_curLabel()}`;
    else summaryAmount.textContent = countValue ? `${fa(countValue)} نفر` : 'بدون تعداد';
  }
  updateStaffModalGrandTotal();
}

function updateStaffModalGrandTotal() {
  const el = document.getElementById('staff-modal-grand-total');
  if (!el) return;
  let total = +(document.getElementById('st-salary')?.value || 0);
  document.querySelectorAll('#staff-role-rows .role-row').forEach(row => {
    if (!row.querySelector('.role-checkbox')?.checked) return;
    total += +(row.dataset.payTotal || 0);
  });
  const amountEl = el.querySelector('.staff-modal-grand-amount');
  const wordsEl = el.querySelector('.staff-modal-grand-words');
  el.hidden = el.dataset.editing !== '1' && total <= 0;
  if (amountEl) amountEl.textContent = `${fmt(total)} ${_curLabel()}`;
  if (wordsEl) wordsEl.textContent = total > 0 ? `${numberToPersianWords(total)} ${_curLabel()}` : '';
}

function addStaffBonusItem(button) {
  const row = button.closest('.role-row');
  const checkbox = row.querySelector('.role-checkbox');
  if (checkbox && !checkbox.checked) {
    checkbox.checked = true;
    onRoleCheckChange(checkbox);
  }
  const box = row.querySelector('.bonus-items');
  const defaultRate = +(row.querySelector('.role-amount')?.value || 0);
  box.insertAdjacentHTML('beforeend', staffBonusItemHtml({ amount: defaultRate, count: 0, note: '' }, false, row.dataset.roleLabel || ''));
  updateStaffBonusTotal(row);
  initAmountHints();
}

function removeStaffBonusItem(button) {
  const row = button.closest('.role-row');
  const items = row.querySelectorAll('.bonus-item');
  if (items.length <= 1) {
    const item = button.closest('.bonus-item');
    const amount = item.querySelector('.bonus-amount');
    const note = item.querySelector('.bonus-note');
    const rowCount = item.querySelector('.bonus-count');
    const workRate = item.querySelector('.work-rate');
    if (amount) amount.value = 0;
    if (note) note.value = '';
    if (rowCount) rowCount.value = 0;
    if (workRate) workRate.value = 0;
  } else {
    button.closest('.bonus-item').remove();
  }
  updateStaffBonusTotal(row);
}

async function addRoleInline() {
  const label = document.getElementById('st-newrole')?.value.trim();
  if (!label) return;
  await window.api.staffRoles.add({ label });
  STAFF_ROLES = await window.api.staffRoles.getAll();
  const newRole = STAFF_ROLES[STAFF_ROLES.length-1];
  const container = document.getElementById('staff-role-rows');
  container.insertAdjacentHTML('beforeend', staffRoleRowHtml(newRole, { amount: 0, count: 1 }));
  document.getElementById('st-newrole').value = '';
  initAmountHints();
  updateStaffModalGrandTotal();
  showToast('نقش اضافه شد ✓', 'success');
}

function collectStaffRoleItems(row) {
  const isBonus = row.dataset.roleKind === 'bonus' || isStaffBonusRoleLabel(row.dataset.roleLabel);
  return [...row.querySelectorAll('.bonus-item')].map(item => ({
    amount: +(item.querySelector('.work-rate')?.value || item.querySelector('.bonus-amount')?.value || 0),
    note: item.querySelector('.bonus-note')?.value || '',
    count: Math.max(0, +(item.querySelector('.bonus-count')?.value || 0)),
  })).filter(item => isBonus ? (item.amount > 0 || item.note.trim()) : (item.note.trim() || item.count > 0));
}

function collectStaffRoles() {
  const roles = [];
  document.querySelectorAll('#staff-role-rows .role-row').forEach(row => {
    const cb = row.querySelector('.role-checkbox');
    if (!cb.checked) return;
    if (row.querySelector('.bonus-items')) {
      const bonusItems = collectStaffRoleItems(row);
      const isBonus = row.dataset.roleKind === 'bonus' || isStaffBonusRoleLabel(row.dataset.roleLabel);
      const amount = isBonus
        ? bonusItems.reduce((a, item) => a + item.amount, 0)
        : +(row.querySelector('.role-amount')?.value || 0);
      roles.push({
        role_id: +cb.dataset.roleId,
        amount,
        count: Math.max(0, +(row.querySelector('.role-count')?.value || 0)),
        bonus_items: bonusItems.length ? bonusItems : [{ amount: 0, note: '' }],
      });
      return;
    }
    roles.push({
      role_id: +cb.dataset.roleId,
      amount: +(row.querySelector('.role-amount').value || 0),
      count: +(row.querySelector('.role-count').value || 0),
    });
  });
  return roles;
}

async function saveStaffNew() {
  const name = document.getElementById('st-name')?.value.trim();
  if (!name) { showToast('نام را وارد کنید', 'error'); return; }
  const personType = document.getElementById('st-person-type')?.value || 'personnel';
  const roles = collectStaffRoles();
  await window.api.staff.add({
    name, lname: document.getElementById('st-lname')?.value||'',
    phone: document.getElementById('st-phone')?.value||'',
    email: document.getElementById('st-email')?.value||'',
    card_number: document.getElementById('st-card')?.value||'',
    person_type: personType,
    role_id: roles[0]?.role_id || STAFF_ROLES[0]?.id,
    roles: personType === 'personnel' ? roles : [],
    salary: +(document.getElementById('st-salary')?.value||0),
    start_date: readCalendarDateField('st-start'),
    payment_timing: document.getElementById('st-payment-timing')?.value || 'end',
    work_mode: document.getElementById('st-work-mode')?.value,
    todo_reviewer_id: document.getElementById('st-todo-reviewer')?.value,
    repeat_months: +(document.getElementById('st-repeat')?.value||0),
    note: document.getElementById('st-note')?.value||'',
  });
  closeModal();
  showToast(`${name} اضافه شد ✓`, 'success');
  if (_staffReturnToTodoAfterSave) {
    _staffReturnToTodoAfterSave = false;
    currentPage = 'todolist';
    localStorage.setItem('tp_last_page', 'todolist');
    _todoActiveTab = _todoCanOpenStaffTasksTab() ? 'staff' : 'mine';
    updatePageTitle();
    renderTodoList();
  } else {
    await renderStaff();
  }
}

async function saveStaffEdit(id) {
  const name = document.getElementById('st-name')?.value.trim();
  if (!name) { showToast('نام را وارد کنید', 'error'); return; }
  const personType = document.getElementById('st-person-type')?.value || 'personnel';
  const roles = collectStaffRoles();
  const repeat = +(document.getElementById('st-repeat')?.value || 0);
  await window.api.staff.update({
    id, name, lname: document.getElementById('st-lname')?.value||'',
    phone: document.getElementById('st-phone')?.value||'',
    email: document.getElementById('st-email')?.value||'',
    card_number: document.getElementById('st-card')?.value||'',
    person_type: personType,
    role_id: roles[0]?.role_id || STAFF_ROLES[0]?.id,
    roles: personType === 'personnel' ? roles : [],
    salary: +(document.getElementById('st-salary')?.value||0),
    start_date: readCalendarDateField('st-start'),
    payment_timing: document.getElementById('st-payment-timing')?.value || 'end',
    work_mode: document.getElementById('st-work-mode')?.value,
    todo_reviewer_id: document.getElementById('st-todo-reviewer')?.value,
    note: document.getElementById('st-note')?.value||'',
    repeat_months: repeat, // pass to backend for reminder handling
  });
  closeModal();
  showToast('ذخیره شد ✓', 'success');
  await renderStaff();
}

async function deleteStaff(id, name) {
  const payCount = (_db.staff_payments || []).filter(p => String(p.staff_id) === String(id)).length;
  const adjCount = (_db.staff_adjustments || []).filter(p => String(p.staff_id) === String(id)).length;
  const jobCount = (_db.partner_jobs || []).filter(row => String(row.staff_id) === String(id) && !row.void && (row.share != null || row.ratings || row.review_note)).length;
  if (payCount || adjCount || jobCount) {
    const choice = await _tpDialog({
      message: `این پرسنل ${fa(payCount)} پرداخت و ${fa(adjCount)} تعدیل${jobCount ? ` و ${fa(jobCount)} کار با سهم یا امتیاز` : ''} دارد. حذف او سوابق مالی و گزارش‌های گذشته را تغییر می‌دهد؛ برای حفظ سوابق، او را در سیستم نگه دار.`,
      buttons: [
        ...(staffIsActive((_db.staff || []).find(x => String(x.id) === String(id))) ? [{ label: 'پایان همکاری', value: 'end', primary: true }] : []),
        { label: 'انصراف', value: 'cancel' },
      ],
    });
    if (choice === 'end') await setStaffActive(id, false);
    return;
  }
  if (!await tpConfirm(`آیا مطمئنی "${name}" حذف شود؟ تمام سوابق پرداخت و ارزیابی او نیز حذف می‌شود.`)) return;
  await window.api.staff.delete(id);
  showToast('حذف شد', 'error');
  await renderStaff();
}

// ── Manage roles ──────────────────────────────────────────────────────────────
async function openManageRoles() {
  STAFF_ROLES = await window.api.staffRoles.getAll();
  openModal('🏷 مدیریت نقش‌ها', `
    <div style="display:flex;justify-content:flex-end;margin-bottom:10px">
      <button class="btn btn-ghost btn-sm" onclick="mergeDuplicateStaffRoles()">پاک‌سازی و ادغام نقش‌های تکراری</button>
    </div>
    <div class="settings-list" id="staff-roles-list">
      ${STAFF_ROLES.map(r => `
        <div class="settings-pkg-row">
          <input class="form-input" style="flex:1" value="${escapeHtml(r.label)}" onchange="updateStaffRole(${r.id}, this.value)">
          <button class="btn btn-danger btn-sm" onclick="deleteStaffRole(${r.id})">🗑</button>
        </div>`).join('')}
    </div>
    <div class="modal-actions" style="justify-content:flex-start;margin-top:12px">
      <input class="form-input" id="new-role-label" placeholder="نقش جدید" style="max-width:220px">
      <button class="btn btn-primary" onclick="addStaffRole()">+ افزودن</button>
    </div>
  `, [{ label: 'بستن', cls: 'btn-primary', action: 'closeModal()' }]);
}

async function addStaffRole() {
  const label = document.getElementById('new-role-label')?.value.trim();
  if (!label) return;
  await window.api.staffRoles.add({ label });
  await openManageRoles();
}
async function updateStaffRole(id, label) {
  const result=await window.api.staffRoles.update({ id, label });
  if(result.merged||result.retired){showToast(`${fa(result.merged+result.retired)} نقش با حفظ سوابق یکپارچه شد ✓`,'success');await openManageRoles();return;}
  showToast('ذخیره شد ✓', 'success');
}
async function mergeDuplicateStaffRoles() {
  if(!await tpConfirm('نقش‌های هم‌نام و نقش‌های بدون استفاده‌ای که از خدمات وارد شده‌اند یکپارچه شوند؟ تمام ارجاع‌ها و مبالغ حفظ می‌شوند و نسخه قبلی در آرشیو داخلی می‌ماند.'))return;
  const result=await window.api.staffRoles.mergeDuplicates();
  const total=Number(result.merged||0)+Number(result.retired||0);
  showToast(total?`${fa(total)} نقش یکپارچه و ${fa(result.reassigned||0)} ارجاع منتقل شد ✓`:'مورد تکراری یا اضافی پیدا نشد','success');
  await openManageRoles();
}
// ── اصلاح ماه یک رکورد حقوق ماهانه (وقتی پرداخت زودتر/دیرتر از موعد ثبت شده) ──
function openFixMonthlyMonth(monthlyId, staffId, name, curJy, curJm, returnToStaffPage = false) {
  // ماه‌ها در تقویم خودِ رکورد (سال بالای ۱۷۰۰ = میلادی)
  const monthOptions = (DateService.isGregorianYear(curJy) ? GMONTHS : JMONTHS).map((mn, i) =>
    `<option value="${i+1}" ${i+1===curJm?'selected':''}>${mn}</option>`).join('');

  openModal(`✏️ اصلاح ماه رکورد حقوق — ${name}`, `
    <p style="font-size:12px;color:var(--text2);margin-bottom:10px">
      الان این رکورد به عنوان حقوق <b>${DateService.recordMonthLabel(curJy, curJm)}</b> ثبت شده.
      اگه اشتباه ثبت شده (مثلاً حقوق یه ماه دیگه رو زودتر پرداخت کردی)، اینجا ماه درست رو انتخاب کن.
    </p>
    <div class="form-group full">
      <label class="form-label">ماه صحیح</label>
      <div style="display:flex;gap:8px">
        <select class="form-input" id="fmm-month" style="flex:1.4">${monthOptions}</select>
        <input class="form-input" id="fmm-year" type="text" inputmode="decimal" data-num value="${curJy}" style="flex:1" placeholder="سال">
      </div>
    </div>
  `, [
    { label: 'ذخیره اصلاح', cls: 'btn-primary', action: `confirmFixMonthlyMonth(${monthlyId},${staffId},${escapeAttr(name)},${returnToStaffPage})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}
async function confirmFixMonthlyMonth(monthlyId, staffId, name, returnToStaffPage = false) {
  const jm = parseInt(document.getElementById('fmm-month')?.value);
  const jy = parseInt(document.getElementById('fmm-year')?.value);
  const res = await window.api.staffMonthly.updateMonth({ id: monthlyId, jy, jm });
  if (!res.ok) { showToast(res.error || 'خطا در اصلاح', 'error'); return; }
  closeModal();
  showToast('ماه رکورد اصلاح شد ✅', 'success');
  if (returnToStaffPage) await renderStaff();
  else await openStaffDetail(staffId);
}

async function deleteSalaryHistory(monthlyId) {
  if (!await tpConfirm('این رکورد از تاریخچه پرداخت‌های حقوق حذف شود؟')) return;
  await window.api.staffMonthly.delete(monthlyId);
  showToast('رکورد پرداخت حذف شد', 'error');
  await renderStaff();
}

async function deleteStaffRole(id) {
  const result = await window.api.staffRoles.delete(id);
  if (!result.ok) { showToast(result.error, 'error'); return; }
  await openManageRoles();
}

// ── Staff detail (performance dashboard) ──────────────────────────────────────
async function openStaffDetail(id) {
  const list = await window.api.staff.getAll();
  const s = list.find(x => x.id === id);
  if (!s) return;
  const payments = await window.api.staffPayments.getByStaff(id);
  const adjustments = await window.api.staffAdjustments.getByStaff(id);
  const monthly = await window.api.staffMonthly.getByStaff(id);

  const adjLabel = { bonus: '🎁 پاداش', penalty: '⚠️ جریمه', project: '📁 پروژه' };
  const adjColor = { bonus: 'var(--green)', penalty: 'var(--red)', project: 'var(--accent2)' };

  _scheduleFeedbackRefresh();
  openModal(`📊 جزئیات و عملکرد — ${escapeHtml(s.name)} ${escapeHtml(s.lname)}`, `
    <div data-feedback-staff="${Number(id)}" data-feedback-detail data-feedback-scope="${escapeHtml(_feedbackScope())}"></div>
    <div id="staff-detail-requests" data-staff="${Number(id)}"></div>
    <div class="detail-section">
      <h3>اطلاعات پایه</h3>
      <div class="detail-row"><span class="detail-key">نقش‌ها</span><span class="detail-val">${(s.roles||[]).map(r=>{
        const items = (r.bonus_items||[]).filter(i => i.amount > 0 || String(i.note||'').trim() || +(i.count || 0) > 0);
        if (!items.length) return escapeHtml(r.role_label);
        const bits = items.map(i => {
          const note = String(i.note || '').trim();
          const n = Math.max(0, +(i.count || 0));
          const rate = +(i.amount || 0);
          if (note && n && rate) return `${escapeHtml(note)} · ${fmt(rate)} × ${fa(n)}`;
          if (note && n) return `${escapeHtml(note)} × ${fa(n)}`;
          if (note && rate) return `${escapeHtml(note)} · ${fmt(rate)}`;
          if (note) return escapeHtml(note);
          if (n && rate) return `${fmt(rate)} × ${fa(n)}`;
          return rate ? fmt(rate) : 'شرح';
        }).join('، ');
        return `${escapeHtml(r.role_label)}: ${bits}`;
      }).join('؛ ')||'—'}</span></div>
      <div class="detail-row"><span class="detail-key">تلفن</span><span class="detail-val">${escapeHtml(s.phone||'—')}</span></div>
      <div class="detail-row"><span class="detail-key">شماره کارت</span><span class="detail-val" style="direction:ltr">${s.card_number||'—'}</span></div>
      <div class="detail-row"><span class="detail-key">حقوق ثابت ماهانه</span><span class="detail-val">${fmt(s.salary)} ${_curLabel()}</span></div>
      <div class="detail-row"><span class="detail-key">حقوق کل تخمینی این ماه</span><span class="detail-val" style="font-weight:700">${fmt(s.expectedMonthly)} ${_curLabel()}</span></div>
      <div class="detail-row"><span class="detail-key">جمع پرداختی تا امروز</span><span class="detail-val">${fmt(s.totalPaid)} ${_curLabel()}</span></div>
      <div class="detail-row"><span class="detail-key">یادداشت</span><span class="detail-val">${escapeHtml(s.note||'')||'—'}</span></div>
    </div>

    <div class="detail-section">
      <h3>💰 حقوق و دستمزد (پرداخت‌های آزاد) <button class="btn btn-ghost btn-sm" style="margin-right:8px" onclick="openStaffPayment(${id}, ${escapeAttr((s.name) + ' ' + (s.lname))})">+ ثبت پرداخت</button></h3>
      ${payments.length===0?'<p style="font-size:12px;color:var(--text3)">پرداختی ثبت نشده</p>':payments.slice(0,10).map(p=>{
        const monthRec = findStaffMonthlyForPayment(p, monthly);
        return `
        <div class="staff-pay-history-item">
          <div class="staff-pay-history-top">
            <div>
              <div class="staff-pay-history-date">${DateService.disp(p.date_jalali)}</div>
              ${p.note ? `<div class="staff-pay-history-note">${escapeHtml(p.note)}</div>` : ''}
            </div>
            <span class="detail-val amount-paid" style="display:flex;align-items:center;gap:6px">
              ${fmt(p.amount)} ${_curLabel()}
              <button class="btn btn-ghost btn-sm" onclick="openEditStaffPayment(${p.id}, ${id}, ${escapeAttr((s.name) + ' ' + (s.lname))})">✏️</button>
              <button class="btn btn-danger btn-sm" onclick="deleteStaffPayment(${p.id}, ${id}, ${escapeAttr((s.name) + ' ' + (s.lname))})">🗑</button>
            </span>
          </div>
          ${monthRec ? staffPayRolesHtml(monthRec.roles, monthRec.fixed_salary) : ''}
        </div>`;
      }).join('')}
    </div>

    <div class="detail-section">
      <h3>🎁 پاداش / ⚠️ جریمه / 📁 دستمزد پروژه <button class="btn btn-ghost btn-sm" style="margin-right:8px" onclick="openStaffAdjustment(${id}, ${escapeAttr((s.name) + ' ' + (s.lname))})">+ افزودن</button></h3>
      ${adjustments.length===0?'<p style="font-size:12px;color:var(--text3)">موردی ثبت نشده</p>':adjustments.slice(0,10).map(a=>`
        <div class="detail-row">
          <span class="detail-key">${DateService.disp(a.date_jalali)} — ${adjLabel[a.type]}${a.title?`: ${escapeHtml(a.title)}`:''}</span>
          <span class="detail-val" style="color:${adjColor[a.type]};display:flex;align-items:center;gap:6px">
            ${a.type==='penalty'?'-':'+'}${fmt(a.amount)} ${_curLabel()}
            <button class="btn btn-ghost btn-sm" onclick="openEditStaffAdjustment(${a.id}, ${id}, ${escapeAttr((s.name) + ' ' + (s.lname))})">✏️</button>
            <button class="btn btn-danger btn-sm" onclick="deleteStaffAdjustment(${a.id}, ${id}, ${escapeAttr((s.name) + ' ' + (s.lname))})">🗑</button>
          </span>
        </div>`).join('')}
    </div>

    <div class="detail-section">
      <h3>📅 گزارش حقوق ماه‌به‌ماه <button class="btn btn-ghost btn-sm" style="margin-right:8px" onclick="openStaffMonthly(${id}, ${escapeAttr((s.name) + ' ' + (s.lname))})">+ ثبت حقوق یک ماه</button></h3>
      <p class="tp-desc" style="font-size:11px;color:var(--text3);margin-bottom:6px">برای ثبت سوابق ماه‌های گذشته (مثلاً اردیبهشت، خرداد و...) از این بخش استفاده کن. روند صعودی/نزولی نسبت به ماه قبل نشان داده می‌شود.</p>
      ${monthly.length===0?'<p style="font-size:12px;color:var(--text3)">هنوز رکوردی ثبت نشده</p>':monthly.map(m=>{
        let trendBadge = '';
        if (m.trend !== null) {
          if (m.trend > 0) trendBadge = `<span style="color:var(--green);font-size:11px">▲ ${fmt(m.trend)}</span>`;
          else if (m.trend < 0) trendBadge = `<span style="color:var(--red);font-size:11px">▼ ${fmt(-m.trend)}</span>`;
          else trendBadge = `<span style="color:var(--text3);font-size:11px">= بدون تغییر</span>`;
        }
        return `
        <div class="staff-pay-history-item">
          <div class="staff-pay-history-top">
            <div>
              <div class="staff-pay-history-date">${escapeHtml(m.label)} ${trendBadge}${m.paid?' <span class="status status-ok" style="margin-right:4px">پرداخت‌شده</span>':''}</div>
            </div>
            <span class="detail-val" style="display:flex;align-items:center;gap:6px">
              ${fmt(m.total)} ${_curLabel()}
              ${!m.paid?`<button class="btn btn-primary btn-sm" onclick="markMonthlyPaid(${m.id}, ${id}, ${escapeAttr((s.name) + ' ' + (s.lname))})">✓ پرداخت شد</button>`:''}
              <button class="btn btn-ghost btn-sm" onclick="openFixMonthlyMonth(${m.id}, ${id}, ${escapeAttr((s.name) + ' ' + (s.lname))}, ${m.jy}, ${m.jm})">✏️ اصلاح ماه</button>
              <button class="btn btn-danger btn-sm" onclick="deleteMonthly(${m.id}, ${id}, ${escapeAttr((s.name) + ' ' + (s.lname))})">🗑</button>
            </span>
          </div>
          ${staffPayRolesHtml(m.roles, m.fixed_salary)}
        </div>`;
      }).join('')}
    </div>
  `, [
    { label: 'بستن', cls: 'btn-primary', action: 'closeModal()' },
  ]);
  void _loadStaffRequestHistory(id);
}

async function openEditStaffPayment(id, staffId, name) {
  const payments = await window.api.staffPayments.getByStaff(staffId);
  const p = payments.find(x => x.id === id);
  if (!p) return;
  openModal(`✏️ ویرایش پرداخت — ${name}`, `
    <div class="form-grid">
      <div class="form-group">
        <label class="form-label">مبلغ (${_curLabel()})</label>
        <input class="form-input amount-input" id="esp-amount" type="text" inputmode="decimal" data-num value="${p.amount ?? ''}">
      </div>
      <div class="form-group">
        <label class="form-label">تاریخ (شمسی)</label>
        <input class="form-input jdate" id="esp-date" value="${p.date_jalali}">
      </div>
      <div class="form-group full">
        <label class="form-label">یادداشت</label>
        <input class="form-input" id="esp-note" value="${escapeHtml(p.note||'')}">
      </div>
    </div>
  `, [
    { label: 'ذخیره', cls: 'btn-primary', action: `saveEditStaffPayment(${id}, ${staffId}, ${escapeAttr(name)})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}
async function saveEditStaffPayment(id, staffId, name) {
  await window.api.staffPayments.update({
    id, amount: +(document.getElementById('esp-amount')?.value||0),
    date: document.getElementById('esp-date')?.value,
    note: document.getElementById('esp-note')?.value,
  });
  closeModal();
  showToast('ذخیره شد ✓', 'success');
  await openStaffDetail(staffId);
}
async function deleteStaffPayment(id, staffId, name) {
  if (!await tpConfirm('این پرداخت حذف شود؟')) return;
  await window.api.staffPayments.delete(id);
  showToast('حذف شد', 'error');
  await openStaffDetail(staffId);
}

async function openEditStaffAdjustment(id, staffId, name) {
  const adjustments = await window.api.staffAdjustments.getByStaff(staffId);
  const a = adjustments.find(x => x.id === id);
  if (!a) return;
  openModal(`✏️ ویرایش — ${name}`, `
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">نوع</label>
        <select class="form-select" id="esa-type">
          <option value="bonus" ${a.type==='bonus'?'selected':''}>🎁 پاداش</option>
          <option value="penalty" ${a.type==='penalty'?'selected':''}>⚠️ جریمه</option>
          <option value="project" ${a.type==='project'?'selected':''}>📁 دستمزد پروژه</option>
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label">عنوان</label>
        <input class="form-input" id="esa-title" value="${escapeHtml(a.title||'')}">
      </div>
      <div class="form-group">
        <label class="form-label">مبلغ (${_curLabel()})</label>
        <input class="form-input amount-input" id="esa-amount" type="text" inputmode="decimal" data-num value="${a.amount ?? ''}">
      </div>
      <div class="form-group">
        <label class="form-label">تاریخ (شمسی)</label>
        <input class="form-input jdate" id="esa-date" value="${a.date_jalali}">
      </div>
      <div class="form-group full">
        <label class="form-label">یادداشت</label>
        <input class="form-input" id="esa-note" value="${escapeHtml(a.note||'')}">
      </div>
    </div>
  `, [
    { label: 'ذخیره', cls: 'btn-primary', action: `saveEditStaffAdjustment(${id}, ${staffId}, ${escapeAttr(name)})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}
async function saveEditStaffAdjustment(id, staffId, name) {
  await window.api.staffAdjustments.update({
    id, type: document.getElementById('esa-type')?.value,
    title: document.getElementById('esa-title')?.value,
    amount: +(document.getElementById('esa-amount')?.value||0),
    date: document.getElementById('esa-date')?.value,
    note: document.getElementById('esa-note')?.value,
  });
  closeModal();
  showToast('ذخیره شد ✓', 'success');
  await openStaffDetail(staffId);
}
async function deleteStaffAdjustment(id, staffId, name) {
  if (!await tpConfirm('این مورد حذف شود؟')) return;
  await window.api.staffAdjustments.delete(id);
  showToast('حذف شد', 'error');
  await openStaffDetail(staffId);
}

// ── Staff: register payment ────────────────────────────────────────────────
function openStaffPayment(staffId, name) {
  const { y: curJy, m: curJm } = DateService.currentMonth();
  const prevM = curJm === 1 ? { y: curJy - 1, m: 12 } : { y: curJy, m: curJm - 1 };
  const nextM = curJm === 12 ? { y: curJy + 1, m: 1 } : { y: curJy, m: curJm + 1 };
  openModal(`💳 ثبت پرداخت حقوق — ${name}`, `
    <div class="form-grid">
      <div class="form-group">
        <label class="form-label">مبلغ (${_curLabel()}) *</label>
        <input class="form-input amount-input" id="sp-amount" type="text" inputmode="decimal" data-num>
      </div>
      <div class="form-group">
        <label class="form-label">تاریخ (شمسی)</label>
        <input class="form-input jdate" id="sp-date" value="${formatJalali(...todayJalali())}">
      </div>
      <div class="form-group full">
        <label class="form-label">تخصیص به ماه حقوق</label>
        <select class="form-select" id="sp-alloc">
          <option value="month:${curJy}:${curJm}" selected>علی‌الحساب / پرداخت حقوق ${DateService.recordMonthLabel(curJy, curJm)} (از مانده کسر می‌شود)</option>
          <option value="month:${prevM.y}:${prevM.m}">بابت حقوق ${DateService.recordMonthLabel(prevM.y, prevM.m)}</option>
          <option value="month:${nextM.y}:${nextM.m}">پیش‌پرداخت حقوق ${DateService.recordMonthLabel(nextM.y, nextM.m)}</option>
          <option value="other">پرداخت غیرحقوقی (بدون کسر از مانده حقوق ماه)</option>
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label">پرداخت از حساب</label>
        <select class="form-select" id="sp-account">${financialAccountOptionsHtml()}</select>
      </div>
      <div class="form-group full">
        <label class="form-label">یادداشت</label>
        <input class="form-input" id="sp-note" placeholder="مثلاً: علی‌الحساب حقوق دی">
      </div>
    </div>
  `, [
    { label: 'ثبت', cls: 'btn-primary', action: `saveStaffPayment(${staffId})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}
async function saveStaffPayment(staffId) {
  const amount = +(document.getElementById('sp-amount')?.value||0);
  if (!(amount > 0)) { showToast('مبلغ پرداخت باید بیشتر از صفر باشد', 'error'); return; }
  const allocVal = document.getElementById('sp-alloc')?.value || '';
  let alloc = {};
  if (allocVal === 'other') alloc = { alloc_type: 'other' };
  else if (allocVal.startsWith('month:')) {
    const [, ay, am] = allocVal.split(':');
    alloc = { alloc_type: 'month', alloc_jy: Number(ay), alloc_jm: Number(am) };
  }
  const res = await window.api.staffPayments.add({ staff_id: staffId, amount, date: document.getElementById('sp-date')?.value, account_id: document.getElementById('sp-account')?.value||null, note: document.getElementById('sp-note')?.value, ...alloc });
  if (res && res.ok === false) { showToast(res.error || 'ثبت انجام نشد', 'error'); return; }
  closeModal();
  showToast('ثبت شد ✓', 'success');
  if (typeof currentPage !== 'undefined' && currentPage === 'staff') await renderStaff();
  await openStaffDetail(staffId);
}

// ── Staff: bonus/penalty/project ──────────────────────────────────────────────
function openStaffAdjustment(staffId, name) {
  openModal(`🎁/⚠️/📁 پاداش، جریمه یا دستمزد پروژه — ${name}`, `
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">نوع</label>
        <select class="form-select" id="sa-type">
          <option value="bonus">🎁 پاداش</option>
          <option value="penalty">⚠️ جریمه</option>
          <option value="project">📁 دستمزد پروژه (مثلاً پروژه منیجر، ادیت ویدیو، سئو، پاسخگویی...)</option>
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label">عنوان</label>
        <input class="form-input" id="sa-title" placeholder="مثلاً: پروژه ادیت ویدیو محصول جدید">
      </div>
      <div class="form-group">
        <label class="form-label">مبلغ (${_curLabel()}) *</label>
        <input class="form-input amount-input" id="sa-amount" type="text" inputmode="decimal" data-num>
      </div>
      <div class="form-group">
        <label class="form-label">تاریخ (شمسی)</label>
        <input class="form-input jdate" id="sa-date" value="${formatJalali(...todayJalali())}">
      </div>
      <div class="form-group full">
        <label class="form-label">یادداشت</label>
        <input class="form-input" id="sa-note">
      </div>
    </div>
  `, [
    { label: 'ثبت', cls: 'btn-primary', action: `saveStaffAdjustment(${staffId})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}
async function saveStaffAdjustment(staffId) {
  const amount = +(document.getElementById('sa-amount')?.value||0);
  if (!amount) { showToast('مبلغ را وارد کنید', 'error'); return; }
  await window.api.staffAdjustments.add({
    staff_id: staffId, type: document.getElementById('sa-type')?.value,
    title: document.getElementById('sa-title')?.value,
    amount, date: document.getElementById('sa-date')?.value,
    note: document.getElementById('sa-note')?.value,
  });
  closeModal();
  showToast('ثبت شد ✓', 'success');
  await openStaffDetail(staffId);
}

// ── Staff: monthly salary record (backfill past months + trend) ─────────────────
async function openStaffMonthly(staffId, name) {
  const list = await window.api.staff.getAll();
  const s = list.find(x => x.id === staffId);
  const { y: tjy, m: tjm } = DateService.currentMonth(); // تقویم حساب

  const roleRows = (s.roles||[]).flatMap(r => {
    const items = typeof _staffRoleFilledItems === 'function' ? _staffRoleFilledItems(r) : [];
    const hasSubItems = items.some(it => +(it.count || 0) > 0);
    if (hasSubItems) {
      return items.filter(it => +(it.count || 0) > 0).map(it => {
        const rate = typeof _staffRoleItemRate === 'function' ? _staffRoleItemRate(r, it) : (Number(it.amount) > 0 ? Number(it.amount) : Number(r.amount || 0));
        const cnt = Number(it.count || 0);
        const noteSuffix = String(it.note || '').trim() ? ` (${escapeHtml(it.note)})` : '';
        return `
    <div class="role-row" style="align-items:flex-end">
      <span style="min-width:100px;font-size:13px">${escapeHtml(r.role_label)}${noteSuffix}</span>
      <div style="flex:1">
        <label class="form-label">دستمزد هر واحد (${_curLabel()})</label>
        <input class="form-input amount-input sm-role-rate" data-role-id="${r.role_id}" data-role-label="${escapeHtml(r.role_label)}" data-item-note="${escapeAttr(it.note || '')}" type="text" inputmode="decimal" data-num value="${rate}">
      </div>
      <div style="flex:1">
        <label class="form-label">تعداد / ساعت</label>
        <input class="form-input sm-role-count" type="text" inputmode="decimal" data-num min="0" value="${cnt}">
      </div>
      <div style="flex:1;font-size:11px;color:var(--text2)">
        جمع: <span class="sm-role-total">${fmt(Math.round(rate * cnt * 100) / 100)}</span> ${_curLabel()}
      </div>
    </div>`;
      });
    }
    return [`
    <div class="role-row" style="align-items:flex-end">
      <span style="min-width:100px;font-size:13px">${escapeHtml(r.role_label)}</span>
      <div style="flex:1">
        <label class="form-label">دستمزد هر واحد (${_curLabel()})</label>
        <input class="form-input amount-input sm-role-rate" data-role-id="${r.role_id}" data-role-label="${escapeHtml(r.role_label)}" type="text" inputmode="decimal" data-num value="${r.amount||0}">
      </div>
      <div style="flex:1">
        <label class="form-label">تعداد / ساعت</label>
        <input class="form-input sm-role-count" type="text" inputmode="decimal" data-num min="0" value="${r.count ?? 1}">
      </div>
      <div style="flex:1;font-size:11px;color:var(--text2)">
        جمع: <span class="sm-role-total">${fmt((r.amount||0)*(r.count??1))}</span> ${_curLabel()}
      </div>
    </div>`];
  }).join('');

  openModal(`📅 ثبت حقوق یک ماه — ${name}`, `
    <div class="form-grid">
      <div class="form-group">
        <label class="form-label">ماه</label>
        <select class="form-select" id="sm-month">
          ${DateService.monthNames().map((m,i)=>`<option value="${i+1}" ${i+1===tjm?'selected':''}>${m}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">سال (شمسی)</label>
        <input class="form-input" id="sm-year" type="text" inputmode="decimal" data-num value="${fa(tjy).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d))}" dir="ltr">
      </div>
      <div class="form-group full">
        <label class="form-label">حقوق ثابت این ماه (${_curLabel()})</label>
        <input class="form-input amount-input" id="sm-fixed" type="text" inputmode="decimal" data-num value="${s.salary||0}">
      </div>
    </div>
    ${roleRows ? `<div class="form-section">دستمزد نقش‌ها در این ماه</div>${roleRows}` : ''}
    <label class="pkg-check" style="width:100%;margin-top:10px" onclick="_tpToggleCheckLabel(this)">
      <input type="checkbox" id="sm-paid"> این ماه پرداخت شده است
    </label>
    <div class="form-group full" id="sm-paid-date-wrap" style="display:none;margin-top:8px">
      <label class="form-label">تاریخ پرداخت (شمسی)</label>
      <input class="form-input jdate" id="sm-paid-date" value="${formatJalali(...todayJalali())}">
    </div>
  `, [
    { label: 'ثبت', cls: 'btn-primary', action: `saveStaffMonthly(${staffId}, ${escapeAttr(name)})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
  initAmountHints();
  document.getElementById('sm-paid').parentElement.addEventListener('click', () => {
    setTimeout(() => {
      document.getElementById('sm-paid-date-wrap').style.display = document.getElementById('sm-paid').checked ? 'block' : 'none';
    }, 0);
  });
  document.querySelectorAll('.role-row').forEach(row => {
    const rate = row.querySelector('.sm-role-rate');
    const count = row.querySelector('.sm-role-count');
    const totalEl = row.querySelector('.sm-role-total');
    if (!rate || !count) return;
    const update = () => { totalEl.textContent = fmt((+rate.value||0) * (+count.value||0)); };
    rate.addEventListener('input', update);
    count.addEventListener('input', update);
  });
}

async function saveStaffMonthly(staffId, name) {
  const roles = [...document.querySelectorAll('.sm-role-rate')].map(el => {
    const row = el.closest('.role-row');
    const rate = +(el.value || 0);
    const count = +(row.querySelector('.sm-role-count').value || 0);
    return {
      role_id: +el.dataset.roleId,
      role_label: el.dataset.roleLabel || '',
      note: el.dataset.itemNote || '',
      rate,
      count,
      amount: Math.round(rate * count * 100) / 100,
    };
  });
  await window.api.staffMonthly.add({
    staff_id: staffId,
    jy: +(document.getElementById('sm-year')?.value || 0),
    jm: +(document.getElementById('sm-month')?.value || 1),
    fixed_salary: +(document.getElementById('sm-fixed')?.value || 0),
    roles,
    mark_paid: document.getElementById('sm-paid')?.checked,
    paid_date: document.getElementById('sm-paid-date')?.value,
  });
  closeModal();
  showToast('ثبت شد ✓', 'success');
  await openStaffDetail(staffId);
}

async function markMonthlyPaid(monthlyId, staffId, name) {
  openModal(`✓ تأیید پرداخت — ${name}`, `
    <div class="form-group full">
      <label class="form-label">تاریخ پرداخت (شمسی)</label>
      <input class="form-input jdate" id="mp-date" value="${formatJalali(...todayJalali())}">
    </div>
  `, [
    { label: 'ثبت پرداخت', cls: 'btn-primary', action: `confirmMonthlyPaid(${monthlyId}, ${staffId})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}
async function confirmMonthlyPaid(monthlyId, staffId) {
  await window.api.staffMonthly.markPaid({ id: monthlyId, date: document.getElementById('mp-date')?.value });
  closeModal();
  showToast('ثبت شد ✓', 'success');
  await openStaffDetail(staffId);
}

async function deleteMonthly(monthlyId, staffId, name) {
  if (!await tpConfirm('این رکورد حقوق ماهانه حذف شود؟')) return;
  await window.api.staffMonthly.delete(monthlyId);
  showToast('حذف شد', 'error');
  await openStaffDetail(staffId);
}

// ── Salary Transfer Helper (واریز حقوق) ──────────────────────────────────────
async function openSalaryTransfer(staffId) {
  const list = await window.api.staff.getAll();
  const s = list.find(x => x.id === staffId);
  if (!s) return;
  if (staffIsPartner(s)) return openPartnerPayment(s.id);
  if (!await _staffCountsConfirmed(s)) return;

  if (!s.card_number) {
    showToast('شماره کارت این همکار ثبت نشده. ابتدا از بخش تنظیمات همکاری، شماره کارت را وارد کنید.', 'error');
    return;
  }

  // Compute total for this month: salary + active roles + bonuses - penalties this month
  // ماه جاری به تقویم حساب. (قبلاً با split('/') روی ارقام فارسی، پاداش/جریمه‌ها همیشه صفر می‌شد)
  const curMonth = DateService.currentMonth();
  const adjustments = await window.api.staffAdjustments.getByStaff(staffId);
  const monthAdj = adjustments.filter(a => DateService.inMonth(a.date_jalali, curMonth)).reduce((sum, a) => sum + (a.type === 'penalty' ? -(a.amount||0) : (a.amount||0)), 0);

  const baseSalary = s.expectedMonthly;
  const totalToman = baseSalary + monthAdj;
  const totalRial = totalToman * 10;

  const cardFormatted = (s.card_number || '').replace(/\D/g, '').replace(/(.{4})/g, '$1-').replace(/-$/, '');
  const monthName = DateService.monthName(curMonth.m);

  openModal(`💳 واریز حقوق — ${escapeHtml(s.name)} ${escapeHtml(s.lname)}`, `
    <div style="background:var(--bg3);border:1px solid var(--border2);border-radius:12px;padding:16px 20px;margin-bottom:12px">
      <div style="font-size:11px;color:var(--text3);margin-bottom:4px">نام همکار</div>
      <div style="font-size:15px;font-weight:700">${escapeHtml(s.name)} ${escapeHtml(s.lname)}</div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px">
      <div style="background:var(--bg3);border:1px solid var(--border2);border-radius:12px;padding:14px 16px">
        <div style="font-size:11px;color:var(--text3);margin-bottom:6px">شماره کارت</div>
        <div style="font-size:15px;font-weight:700;letter-spacing:2px;direction:ltr;text-align:right;color:var(--accent2)">${cardFormatted}</div>
        <button class="btn btn-ghost btn-sm" style="margin-top:8px;width:100%" onclick="copyToClipboard('${(s.card_number||'').replace(/\D/g,'')}', 'شماره کارت کپی شد ✓')">📋 کپی شماره کارت</button>
      </div>
      <div style="background:var(--bg3);border:1px solid var(--border2);border-radius:12px;padding:14px 16px">
        <div style="font-size:11px;color:var(--text3);margin-bottom:6px">مبلغ واریزی (ریال)</div>
        <div style="font-size:15px;font-weight:700;color:var(--green)">${fmt(totalRial)}</div>
        <button class="btn btn-ghost btn-sm" style="margin-top:8px;width:100%" onclick="copyToClipboard('${totalRial}', 'مبلغ به ریال کپی شد ✓')">📋 کپی مبلغ (ریال)</button>
      </div>
    </div>

    <div style="background:var(--bg3);border:1px solid var(--border2);border-radius:10px;padding:12px 16px;font-size:12px;margin-bottom:14px">
      <div style="display:flex;justify-content:space-between;margin-bottom:4px">
        <span style="color:var(--text3)">حقوق پایه ${monthName}</span>
        <span>${fmt(baseSalary)} ${_curLabel()}</span>
      </div>
      ${monthAdj !== 0 ? `
      <div style="display:flex;justify-content:space-between;margin-bottom:4px">
        <span style="color:var(--text3)">پاداش/جریمه این ماه</span>
        <span style="color:${monthAdj>0?'var(--green)':'var(--red)'}">${monthAdj>0?'+':''}${fmt(monthAdj)} ${_curLabel()}</span>
      </div>` : ''}
      <div style="display:flex;justify-content:space-between;border-top:1px solid var(--border2);padding-top:6px;margin-top:6px;font-weight:700">
        <span>جمع قابل پرداخت</span>
        <span style="color:var(--green)">${fmt(totalToman)} ${_curLabel()}${_mainCurrency() === 'تومان' ? ` = ${fmt(totalRial)} ریال` : ''}</span>
      </div>
    </div>

    <div id="salary-hours"></div>
    <button class="btn btn-primary" style="width:100%;font-size:14px;padding:12px;background:var(--green);border-color:var(--green)" onclick="openBankTransfer()">
      🏦 رفتن به اینترنت‌بانک ملت
    </button>
    <p class="tp-desc" style="font-size:10px;color:var(--text3);text-align:center;margin-top:6px">شماره کارت و مبلغ را کپی کنید، سپس در اینترنت‌بانک paste کنید</p>
  `, [
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  if (staffIsPersonnel(s)) showSalaryHours(staffId, curMonth);
}

// ── Row kebab menus (staff / reminders tables) ────────────────────────────
/* ── Portal dropdown system ──────────────────────────────────────────────
   منو در <body> رندر می‌شود و با position:fixed از هر overflow/clip آزاد است.
   مشابه رویکرد Radix UI / Material UI / Ant Design.
   ────────────────────────────────────────────────────────────────────── */
(function () {
  // Create the single portal element once
  const portal = document.createElement('div');
  portal.id = 'row-menu-portal';
  if (document.body) document.body.appendChild(portal);
  else document.addEventListener('DOMContentLoaded', function () { document.body.appendChild(portal); });

  let _currentMenuId = null; // which logical menu is open
  let _sourcePanel = null;   // original panel whose children were moved into the portal

  function closePortal() {
    if (_sourcePanel) {
      while (portal.firstChild) _sourcePanel.appendChild(portal.firstChild);
      _sourcePanel = null;
    } else {
      portal.innerHTML = '';
    }
    portal.classList.remove('open');
    _currentMenuId = null;
  }

  // Close after a menu action. Capture so stopPropagation on items cannot skip it.
  portal.addEventListener('click', function (event) {
    if (event.target.closest('.row-menu-item')) setTimeout(closePortal, 0);
  }, true);

  // Close on outside click
  document.addEventListener('click', closePortal);
  // Close on scroll (keeps portal aligned)
  document.addEventListener('scroll', closePortal, true);

  window.toggleRowMenu = function (ev, menuId) {
    ev.stopPropagation();

    // If the same menu is already open → just close
    if (_currentMenuId === menuId) { closePortal(); return; }

    closePortal();

    // Find the hidden source panel
    const source = document.getElementById(menuId);
    if (!source) return;

    // Move the original nodes (with CSP-bound listeners) into the portal.
    // Cloning via innerHTML drops those listeners, so Delete/Edit would no-op.
    while (source.firstChild) portal.appendChild(source.firstChild);
    _sourcePanel = source;
    _currentMenuId = menuId;

    // Position: align portal below the button that was clicked
    const btn = ev.currentTarget;
    const rect = btn.getBoundingClientRect();
    const MARGIN = 4;

    portal.classList.add('open'); // make visible so we can measure
    const pw = portal.offsetWidth;
    const ph = portal.offsetHeight;

    // RTL: prefer opening to the right (towards start of line)
    // Flip left if it would overflow the viewport
    let left = rect.right - pw;
    if (left < 8) left = rect.left;
    if (left + pw > window.innerWidth - 8) left = window.innerWidth - pw - 8;

    let top = rect.bottom + MARGIN;
    // Flip upward if not enough space below
    if (top + ph > window.innerHeight - 8) top = rect.top - ph - MARGIN;

    portal.style.top  = top  + 'px';
    portal.style.left = left + 'px';
  };
})();

// ── Masked card number for table display (e.g. 6037 •••• •••• 0534) ──────
function maskCardNumber(num) {
  if (!num) return '—';
  const digits = String(num).replace(/\D/g, '');
  if (digits.length < 8) return num;
  return digits.slice(0, 4) + ' •••• •••• ' + digits.slice(-4);
}

function copyToClipboard(text, successMsg) {
  navigator.clipboard.writeText(text).then(() => {
    showToast(successMsg || 'کپی شد ✓', 'success');
  }).catch(() => {
    // Fallback for Electron
    const el = document.createElement('textarea');
    el.value = text;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
    showToast(successMsg || 'کپی شد ✓', 'success');
  });
}

async function shareSalaryReport(encodedText) {
  const text = decodeURIComponent(encodedText || '');
  try {
    if (navigator.share) {
      await navigator.share({ title: 'گزارش حقوق TeamPulse', text });
      showToast('گزارش آماده اشتراک‌گذاری شد ✓', 'success');
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  copyToClipboard(text, 'متن گزارش کپی شد ✓');
}

function emailSalaryReport(encodedSubject, encodedBody) {
  window.location.href = `mailto:?subject=${encodedSubject || ''}&body=${encodedBody || ''}`;
}

function openSalarySlip(encodedPayload) {
  let slip = null;
  try {
    slip = JSON.parse(decodeURIComponent(encodedPayload || ''));
  } catch (e) {
    showToast('فیش حقوقی باز نشد', 'error');
    return;
  }
  const roles = slip.roles || [];
  const base = slip.fixed_salary || 0;
  const rolesTotal = roles.reduce((sum, r) => sum + (r.amount || 0), 0);
  const rows = [
    base ? `<div class="detail-row"><span class="detail-key">حقوق پایه</span><span class="detail-val">${fmt(base)} ${_curLabel()}</span></div>` : '',
    ...roles.map(r => `<div class="detail-row"><span class="detail-key">${escapeHtml(r.role_label || 'مزایا')}</span><span class="detail-val">${fmt(r.amount || 0)} ${_curLabel()}</span></div>`),
    !roles.some(r => /پاداش|bonus/i.test(r.role_label || '')) ? `<div class="detail-row"><span class="detail-key">پاداش</span><span class="detail-val">—</span></div>` : '',
    `<div class="detail-row"><span class="detail-key">کسورات</span><span class="detail-val">—</span></div>`,
  ].filter(Boolean).join('');

  openModal(`فیش حقوقی — ${escapeHtml(slip.label || '')}`, `
    <div class="detail-section">
      <h3>${escapeHtml(slip.staff || 'همکار')}</h3>
      <div class="detail-row"><span class="detail-key">ماه</span><span class="detail-val">${escapeHtml(slip.label || '—')}</span></div>
      <div class="detail-row"><span class="detail-key">وضعیت پرداخت</span><span class="detail-val" style="color:${slip.paid ? 'var(--green)' : 'var(--text3)'}">${slip.paid ? '✓ پرداخت شد' : 'در انتظار پرداخت'}</span></div>
      ${slip.paid_date ? `<div class="detail-row"><span class="detail-key">تاریخ پرداخت</span><span class="detail-val">${escapeHtml(DateService.disp(slip.paid_date))}</span></div>` : ''}
    </div>
    <div class="detail-section">
      <h3>ریز فیش</h3>
      ${rows}
      <div class="detail-row" style="border-top:1px solid var(--border);margin-top:8px;padding-top:10px">
        <span class="detail-key" style="font-weight:800;color:var(--text)">جمع کل</span>
        <span class="detail-val" style="font-size:16px;font-weight:900">${fmt(slip.total || base + rolesTotal)} ${_curLabel()}</span>
      </div>
    </div>
  `, [
    { label: 'چاپ', cls: 'btn-ghost', action: 'window.print()' },
    { label: 'بستن', cls: 'btn-primary', action: 'closeModal()' },
  ]);
}

function openBankTransfer() {
  window.api.openExternal('https://ebanking.bankmellat.ir/ebanking/#/');
}


async function payStaffSalary(staffId, name) {
  const list = await window.api.staff.getAll();
  const s = list.find(x => x.id === staffId);
  if (!await _staffCountsConfirmed(s)) return;
  const reminders = await window.api.staffReminders.getAll();
  const rem = reminders.find(r => r.staff_id === staffId);
  const { y: curJy, m: curJm } = DateService.currentMonth(); // تقویم حساب
  const advCur = (_db.staff_payments || []).filter(p => String(p.staff_id) === String(staffId) && p.monthly_id == null && p.alloc_type !== 'other' && ((p.alloc_jy && p.alloc_jm) ? (Number(p.alloc_jy) === curJy && Number(p.alloc_jm) === curJm) : DateService.inMonth(p.date_jalali, { y: curJy, m: curJm }))).reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const remainingAmount = Math.max(0, rem ? Math.min(rem.live_amount, Math.max(0, (s.expectedMonthly || 0) - advCur)) : Math.max(0, (s.expectedMonthly || 0) - advCur));
  if (!(s.expectedMonthly > 0) || !(remainingAmount > 0)) {
    showToast(s.expectedMonthly > 0 ? 'کل حقوق این ماه قبلاً به‌صورت علی‌الحساب پرداخت شده است' : 'مبلغ حقوق این ماه صفر است و نیازی به ثبت پرداخت ندارد', 'info');
    return;
  }
  let defJy = curJy;
  let defJm = curJm;
  if (rem && rem.due_date_jalali) {
    const due = DateService.monthOf(rem.due_date_jalali);
    if (due) defJm = due.m;
  }

  const monthOptions = DateService.monthNames().map((mn, i) =>
    `<option value="${i+1}" ${i+1===defJm?'selected':''}>${mn}</option>`).join('');

  openModal(`✓ تأیید پرداخت حقوق — ${name}`, `
    <p style="font-size:12px;color:var(--text2);margin-bottom:4px">حقوق کل این ماه: <b>${fmt(s.expectedMonthly)} ${_curLabel()}</b> (حقوق ثابت + جمع ردیف‌های نقش‌ها)</p>
    <p style="font-size:13px;color:var(--amber);margin-bottom:8px">مانده قابل پرداخت: <b>${fmt(remainingAmount)} ${_curLabel()}</b></p>
    <div id="salary-hours"></div>

    <div class="form-group full">
      <label class="form-label">تاریخ واقعی پرداخت (شمسی)</label>
      <input class="form-input jdate" id="psp-date" value="${formatJalali(...todayJalali())}">
      <div class="tp-desc" style="font-size:10px;color:var(--text3);margin-top:3px">یعنی امروز چه زمانی پول رو واریز کردی — حتی اگه زودتر یا دیرتر از موعد باشه</div>
    </div>

    <div class="form-group full" style="margin-top:10px">
      <label class="form-label">این پرداخت برای حقوق کدوم ماه است؟ ⚠️</label>
      <div style="display:flex;gap:8px">
        <select class="form-input" id="psp-month" style="flex:1.4">${monthOptions}</select>
        <input class="form-input" id="psp-year" type="text" inputmode="decimal" data-num value="${defJy}" style="flex:1" placeholder="سال">
      </div>
      <div style="font-size:10px;color:var(--amber);margin-top:3px">
        💡 اگه زودتر از موعد پرداخت می‌کنی (مثلاً حقوق تیر رو در خرداد می‌دی)، اینجا «تیر» رو انتخاب کن — نه ماهی که الان توشی.
      </div>
    </div>

    <div class="form-group full" style="margin-top:10px">
      <label class="form-label">پرداخت از حساب</label>
      <select class="form-select" id="psp-account">${financialAccountOptionsHtml()}</select>
      <div class="tp-desc" style="font-size:10px;color:var(--text3);margin-top:3px">با انتخاب حساب، خروج وجه و هزینه «حقوق و دستمزد» خودکار ثبت می‌شود.</div>
    </div>

    <p class="tp-desc" style="font-size:11px;color:var(--text3);margin-top:10px">پس از تأیید: این مبلغ در تاریخچه پرداخت‌ها ثبت می‌شود، یادآوری ماه بعد تنظیم می‌شود و تعداد دفعات نقش‌ها برای ورود اطلاعات ماه جدید صفر می‌شود.</p>
  `, [
    { label: 'تأیید پرداخت', cls: 'btn-primary', action: `confirmPayStaffSalary(${staffId})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
  if (staffIsPersonnel(s)) {
    const monthEl = document.getElementById('psp-month');
    const yearEl = document.getElementById('psp-year');
    const refreshHours = () => showSalaryHours(staffId, { y: Number(yearEl.value), m: Number(monthEl.value) });
    monthEl.onchange = yearEl.onchange = refreshHours;
    refreshHours();
  }
}
async function confirmPayStaffSalary(staffId) {
  const forMonth = parseInt(document.getElementById('psp-month')?.value);
  const forYear = parseInt(document.getElementById('psp-year')?.value);
  const result = await window.api.staff.paySalary({
    staff_id: staffId,
    date: document.getElementById('psp-date')?.value,
    account_id: document.getElementById('psp-account')?.value||null,
    for_jy: forYear,
    for_jm: forMonth,
  });
  if (result && result.ok === false) { showToast(result.error || 'پرداخت ثبت نشد', 'error'); return; }
  closeModal();
  showToast(`پرداخت ${fmt(result.amount)} ${_curLabel()} ثبت شد ✓`, 'success');
  await renderStaff();
}

let _staffReminderDateRowSeq = 0;

function _staffReminderRepeatOptions(selected = 1) {
  const opts = [
    [0, 'بدون تکرار'],
    [1, 'ماهانه'],
    [2, 'هر ۲ ماه'],
    [3, 'هر ۳ ماه'],
    [6, 'هر ۶ ماه'],
    [12, 'هر ۱۲ ماه'],
    ['custom', 'دوره دلخواه'],
  ];
  const isCustom = selected !== 'custom' && ![0,1,2,3,6,12].includes(+selected);
  return opts.map(([v, label]) => `<option value="${v}" ${(isCustom && v === 'custom') || String(selected) === String(v) ? 'selected' : ''}>${label}</option>`).join('');
}

function _syncStaffReminderRepeatCustom(prefix = 'sr') {
  const select = document.getElementById(prefix + '-repeat');
  const wrap = document.getElementById(prefix + '-repeat-custom-wrap');
  if (wrap) wrap.style.display = select?.value === 'custom' ? 'block' : 'none';
}

function _readStaffReminderRepeat(prefix = 'sr') {
  const select = document.getElementById(prefix + '-repeat');
  if (select?.value === 'custom') return Math.max(0, +(document.getElementById(prefix + '-repeat-custom')?.value || 0));
  return +(select?.value || 0);
}

function _staffReminderDateRowHtml(idx, value) {
  return `
    <div class="staff-reminder-date-row" data-index="${idx}" style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end;background:var(--bg3);border:1px solid var(--border);border-radius:10px;padding:10px;margin-bottom:8px">
      <div>${calendarDateFieldHtml('sr-date-' + idx, value || formatJalali(...todayJalali()), 'تاریخ سررسید')}</div>
      <button type="button" class="btn btn-ghost btn-sm" onclick="_removeStaffReminderDateRow(this)" title="حذف تاریخ">×</button>
    </div>`;
}

function _addStaffReminderDateRow(value) {
  const box = document.getElementById('sr-dates');
  if (!box) return;
  const idx = ++_staffReminderDateRowSeq;
  box.insertAdjacentHTML('beforeend', _staffReminderDateRowHtml(idx, value));
  initDatePickers && initDatePickers();
}

function _removeStaffReminderDateRow(btn) {
  const row = btn.closest('.staff-reminder-date-row');
  const box = document.getElementById('sr-dates');
  if (!row || !box) return;
  if (box.querySelectorAll('.staff-reminder-date-row').length <= 1) {
    showToast('حداقل یک تاریخ لازم است', 'error');
    return;
  }
  row.remove();
}

function _markStaffReminderAmountEdited(el) {
  if (el && el.dataset) el.dataset.userEdited = '1';
}

function _syncStaffReminderAmountFromStaff() {
  const staffId = +(document.getElementById('sr-staff')?.value || 0);
  const staff = (window._staffReminderStaffList || []).find(s => s.id === staffId);
  const amount = document.getElementById('sr-amount');
  if (!amount || !staff) return;
  const userEdited = amount.dataset.userEdited === '1';
  if (!userEdited || !String(amount.value || '').trim() || Number(amount.value) === 0) {
    amount.value = staff.remainingThisMonth ?? staff.expectedMonthly ?? 0;
    delete amount.dataset.userEdited;
  }
}

async function openAddStaffReminder() {
  const staffList = await window.api.staff.getAll();
  window._staffReminderStaffList = staffList;
  _staffReminderDateRowSeq = 0;
  const staffOptions = staffList.map((s, i) =>
    `<option value="${s.id}" ${i === 0 ? 'selected' : ''}>${escapeHtml((s.name + ' ' + (s.lname || '')).trim())} — ${fmt(s.expectedMonthly || 0)} ${_curLabel()}</option>`
  ).join('') || '<option value="">هنوز همکاری ثبت نشده</option>';
  const defaultAmount = staffList[0]?.expectedMonthly || 0;
  openModal('⏰ افزودن یادآوری پرداخت حقوق', `
    <div style="background:rgba(124,106,247,.10);border:1px solid rgba(124,106,247,.22);border-radius:12px;padding:12px;margin-bottom:12px">
      <div class="tp-desc" style="font-size:13px;font-weight:800;color:var(--text);margin-bottom:4px">برای یک همکار، هر تعداد تاریخ لازم داری بساز.</div>
      <div class="tp-desc" style="font-size:11px;color:var(--text3);line-height:1.8">هر تاریخ به‌صورت یک یادآوری جدا ثبت می‌شود؛ اگر تکرار انتخاب شود، بعد از پرداخت، سررسید بعدی خودش ساخته می‌شود.</div>
    </div>
    <div style="border:1px dashed var(--border2);border-radius:12px;padding:10px;margin-bottom:12px;background:rgba(31,37,56,.42)">
      <div style="display:flex;align-items:center;gap:8px;justify-content:space-between;flex-wrap:wrap;margin-bottom:8px">
        <div>
          <div style="font-size:12px;font-weight:800;color:var(--text)">همکار موردنظرت در لیست نیست؟</div>
          <div class="tp-desc" style="font-size:10.5px;color:var(--text3);margin-top:3px">همین‌جا سریع اضافه کن یا فرم کامل همکار را باز کن.</div>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();openStaffModal()">+ افزودن کامل همکار</button>
      </div>
      <div class="form-grid" style="gap:8px;margin:0">
        <div class="form-group">
          <label class="form-label">نام همکار جدید</label>
          <input class="form-input" id="sr-quick-name" placeholder="نام">
        </div>
        <div class="form-group">
          <label class="form-label">نام خانوادگی</label>
          <input class="form-input" id="sr-quick-lname" placeholder="نام خانوادگی">
        </div>
      </div>
      <button type="button" class="btn btn-primary btn-sm" style="margin-top:8px" onclick="_quickAddStaffFromReminder()">+ افزودن سریع و انتخاب</button>
    </div>
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">همکار</label>
        <select class="form-select" id="sr-staff" onchange="_syncStaffReminderAmountFromStaff()">${staffOptions}</select>
      </div>
      <div class="form-group">
        <label class="form-label">عنوان</label>
        <input class="form-input" id="sr-title" value="پرداخت حقوق">
      </div>
      <div class="form-group">
        <label class="form-label">مبلغ مرجع (${_curLabel()})</label>
        <input class="form-input amount-input" id="sr-amount" type="text" inputmode="decimal" data-num value="${defaultAmount ?? ''}" oninput="_markStaffReminderAmountEdited(this)">
      </div>
      <div class="form-group">
        <label class="form-label">دوره تکرار</label>
        <select class="form-select" id="sr-repeat" onchange="_syncStaffReminderRepeatCustom('sr')">${_staffReminderRepeatOptions(1)}</select>
      </div>
      <div class="form-group" id="sr-repeat-custom-wrap" style="display:none">
        <label class="form-label">تکرار هر چند ماه؟</label>
        <input class="form-input" id="sr-repeat-custom" type="text" inputmode="decimal" data-num min="0" value="1">
      </div>
    </div>
    <div class="form-section">📅 تاریخ‌های یادآوری</div>
    <div id="sr-dates"></div>
    <button type="button" class="btn btn-ghost btn-sm" onclick="_addStaffReminderDateRow()">+ افزودن تاریخ دیگر</button>
  `, [
    { label: 'ثبت یادآوری‌ها', cls: 'btn-primary', action: 'saveNewStaffReminders()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  _addStaffReminderDateRow(formatJalali(...todayJalali()));
  initDatePickers && initDatePickers();
}

async function _quickAddStaffFromReminder() {
  const name = document.getElementById('sr-quick-name')?.value.trim();
  const lname = document.getElementById('sr-quick-lname')?.value.trim() || '';
  if (!name) { showToast('نام همکار را وارد کنید', 'error'); return; }
  if (!STAFF_ROLES.length) {
    try { STAFF_ROLES = await window.api.staffRoles.getAll(); } catch(e) {}
  }
  await window.api.staff.add({
    name,
    lname,
    phone: '',
    card_number: '',
    role_id: STAFF_ROLES[0]?.id,
    roles: [],
    salary: 0,
    start_date: '',
    repeat_months: 0,
    note: 'ثبت سریع از یادآوری حقوق',
  });
  const staffList = await window.api.staff.getAll();
  window._staffReminderStaffList = staffList;
  const added = [...staffList].reverse().find(s =>
    (s.name || '') === name && ((s.lname || '') === lname)
  ) || staffList[staffList.length - 1];
  const select = document.getElementById('sr-staff');
  if (select) {
    select.innerHTML = staffList.map(s =>
      `<option value="${s.id}" ${added && s.id === added.id ? 'selected' : ''}>${escapeHtml((s.name + ' ' + (s.lname || '')).trim())} — ${fmt(s.expectedMonthly || 0)} ${_curLabel()}</option>`
    ).join('');
  }
  const amountInput = document.getElementById('sr-amount');
  if (amountInput && added) amountInput.value = added.expectedMonthly || 0;
  const nameInput = document.getElementById('sr-quick-name');
  const lnameInput = document.getElementById('sr-quick-lname');
  if (nameInput) nameInput.value = '';
  if (lnameInput) lnameInput.value = '';
  showToast(`${name} به همکاران اضافه و انتخاب شد ✓`, 'success');
}

async function saveNewStaffReminders() {
  const staffId = +(document.getElementById('sr-staff')?.value || 0);
  const title = document.getElementById('sr-title')?.value.trim() || 'پرداخت حقوق';
  const amount = +(document.getElementById('sr-amount')?.value || 0);
  const repeat = _readStaffReminderRepeat('sr');
  const rows = Array.from(document.querySelectorAll('#sr-dates .staff-reminder-date-row'));
  const dates = rows.map(row => readCalendarDateField('sr-date-' + row.dataset.index)).filter(Boolean);
  const uniqueDates = [...new Set(dates)];
  if (!staffId) { showToast('همکار را انتخاب کنید', 'error'); return; }
  if (!uniqueDates.length) { showToast('حداقل یک تاریخ سررسید انتخاب کنید', 'error'); return; }
  for (const date of uniqueDates) {
    await window.api.staffReminders.add({ staff_id: staffId, title, due_date: date, amount, repeat_months: repeat });
  }
  closeModal();
  showToast(`${fa(uniqueDates.length)} یادآوری ثبت شد ✓`, 'success');
  await renderStaff();
}

async function openEditStaffReminder(id) {
  const reminders = await window.api.staffReminders.getAll();
  const r = reminders.find(x => x.id === id);
  if (!r) return;
  openModal(`✏️ ویرایش یادآوری — ${escapeHtml(r.name)} ${escapeHtml(r.lname)}`, `
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">عنوان</label>
        <input class="form-input" id="esr-title" value="${escapeHtml(r.title)}">
      </div>
      <div class="form-group">
        <label class="form-label">تاریخ سررسید (شمسی)</label>
        <input class="form-input jdate" id="esr-date" value="${r.due_date_jalali}">
      </div>
      <div class="form-group">
        <label class="form-label">مبلغ (${_curLabel()})</label>
        <input class="form-input amount-input" id="esr-amount" type="text" inputmode="decimal" data-num value="${r.amount||0}">
      </div>
      <div class="form-group full">
        <label class="form-label">تکرار</label>
        <select class="form-select" id="esr-repeat" onchange="_syncStaffReminderRepeatCustom('esr')">${_staffReminderRepeatOptions(r.repeat_months ?? 1)}</select>
      </div>
      <div class="form-group full" id="esr-repeat-custom-wrap" style="display:${[0,1,2,3,6,12].includes(+(r.repeat_months ?? 1)) ? 'none' : 'block'}">
        <label class="form-label">تکرار هر چند ماه؟</label>
        <input class="form-input" id="esr-repeat-custom" type="text" inputmode="decimal" data-num min="0" value="${[0,1,2,3,6,12].includes(+(r.repeat_months ?? 1)) ? 1 : +(r.repeat_months ?? 1)}">
      </div>
    </div>
  `, [
    { label: 'ذخیره', cls: 'btn-primary', action: `saveEditStaffReminder(${id})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}
async function saveEditStaffReminder(id) {
  await window.api.staffReminders.update({ id, patch: {
    title: document.getElementById('esr-title')?.value,
    due_date_jalali: document.getElementById('esr-date')?.value,
    amount: +(document.getElementById('esr-amount')?.value||0),
    repeat_months: _readStaffReminderRepeat('esr'),
    notified_levels: [],
  }});
  closeModal();
  showToast('ذخیره شد ✓', 'success');
  await renderStaff();
}
async function deleteStaffReminder(id) {
  if (!await tpConfirm('این یادآوری حذف شود؟')) return;
  await window.api.staffReminders.delete(id);
  showToast('حذف شد', 'error');
  await renderStaff();
}


// ════════════════════════════════════════════════════════════════════════════
// INSTRUCTIONS PAGE — مرکز دانش
// ════════════════════════════════════════════════════════════════════════════
function _buildInstrTree(flat, parentId) {
  const pid = parentId ? +parentId : null;
  return (flat||[])
    .filter(function(n){ return (n.parent_id ? +n.parent_id : null) === pid; })
    .map(function(n){ 
      const children = _buildInstrTree(flat, n.id);
      return Object.assign({}, n, {items: children}); 
    });
}
let _instrPath = []; // breadcrumb path: [{id, title, icon}]
let _instrParentId = null; // current folder

/* ── Instructions page state ──────────────────────────────────────────────── */
let _instrView = 'list'; // 'gallery' | 'list' | 'compact'
let _instrViewLoaded = false;
const INSTR_VIEW_STORAGE_KEY = 'teampulse_knowledge_view';
function _instrLoadViewPreference() {
  if (_instrViewLoaded) return;
  const accountValue = _db && _db.preferences && _db.preferences.knowledgeView;
  let localValue = '';
  try { localValue = localStorage.getItem(INSTR_VIEW_STORAGE_KEY) || ''; } catch(e) {}
  const value = accountValue || localValue;
  if (['gallery','list','compact'].includes(value)) {
    _instrView = value;
    _instrViewLoaded = true;
    return;
  }
  // کاربر هنوز چیزی انتخاب نکرده: دسکتاپ کارتی، موبایل فهرست
  _instrView = window.matchMedia && window.matchMedia('(min-width: 769px)').matches ? 'gallery' : 'list';
}
function _instrSetView(value) {
  if (!['gallery','list','compact'].includes(value)) value = 'list';
  _instrView = value;
  _instrViewLoaded = true;
  try { localStorage.setItem(INSTR_VIEW_STORAGE_KEY, value); } catch(e) {}
  if (_db) {
    if (!_db.preferences) _db.preferences = {};
    if (_db.preferences.knowledgeView !== value) {
      _db.preferences.knowledgeView = value;
      _save();
    }
  }
  renderInstructions();
}
let _instrFilter = 'all';   // 'all' | 'pinned' | 'folder' | 'note'
let _instrSort = 'default'; // 'default' | 'name' | 'recent' | 'oldest'
function _instrAccent(item) {
  const strong = item?.pinned || item?.importance === 'key';
  return strong ? (item.color || '#7c6af7') : 'rgba(148,163,184,.28)';
}
const INSTR_DEFAULT_CATEGORIES = [
  { key:'personal', icon:'🏠', title:'شخصی', folders:['قوانین زندگی','اهداف و برنامه‌ها','سلامت','ارتباطات'] },
  { key:'projects', icon:'🚀', title:'پروژه‌ها', folders:[] },
  { key:'staff', icon:'👥', title:'همکاران', folders:[] },
  { key:'business', icon:'💼', title:'کسب‌وکار', folders:[] },
  { key:'education', icon:'📚', title:'آموزش', folders:[] },
  { key:'public', icon:'🌍', title:'عمومی', folders:[] },
];
function _instrNextLocalId() {
  if (typeof _nextId === 'function') return _nextId('instructions');
  if (!_db._nextId) _db._nextId = {};
  if (!_db._nextId.instructions) {
    _db._nextId.instructions = ((_db.instructions||[]).reduce((m,n)=>Math.max(m,+n.id||0),0) || 0) + 1;
  }
  return _db._nextId.instructions++;
}
function _instrEnsureKnowledgeStructure() {
  if (!_db.instructions) _db.instructions = [];
  const items = _db.instructions;
  function removeEmptyDefaultStudentsCategory() {
    const idx = items.findIndex(n => n.type === 'kcategory' && (n.kcat_key === 'students' || n.title === 'شاگردان'));
    if (idx < 0) return false;
    const cat = items[idx];
    const hasChildren = items.some(n => n.parent_id && +n.parent_id === +cat.id);
    if (hasChildren) return false;
    items.splice(idx, 1);
    return true;
  }
  if (_db._knowledgeSchemaVersion >= 3) return;
  // این نسخه فقط روی خود دستگاه ثبت می‌شود. دستگاه تازه تا رسیدن یادداشت‌های سرور نباید چیزی بسازد،
  // وگرنه دسته‌های پیش‌فرض کنار دسته‌های قبلی کاربر تکراری می‌شوند.
  if (_sbSession?.token && !window._tpSessionFetchedParts?.has('instructions')) return;
  if (_db._knowledgeSchemaVersion >= 2) {
    removeEmptyDefaultStudentsCategory();
    _db._knowledgeSchemaVersion = 3;
    _save();
    return;
  }
  const hadUserItems = items.length > 0;
  // حسابی که دسته‌بندی دارد قبلاً چیده شده؛ دسته‌ای که کاربر پاک کرده دوباره ساخته نمی‌شود.
  const arranged = items.some(n => n.type === 'kcategory');
  const roots = items.filter(n => !n.parent_id && n.type !== 'kcategory' && !n.staff_id);
  const catByKey = {};
  INSTR_DEFAULT_CATEGORIES.forEach((cat, idx) => {
    let node = items.find(n => n.type === 'kcategory' && n.kcat_key === cat.key);
    if (!node) {
      if (arranged && !(cat.key === 'public' && roots.length)) return;
      node = {
        id:_instrNextLocalId(), parent_id:null, type:'kcategory',
        kcat_key:cat.key, title:cat.title, icon:cat.icon, color:'#7c6af7',
        content:'', extra_note:'', importance:'normal', status:'active',
        tags:[], stickers:[], attachments:[],
        created_at:new Date(Date.now() + idx).toISOString(),
        updated_at:new Date().toISOString(),
      };
      items.push(node);
    }
    catByKey[cat.key] = node;
  });
  const publicCat = catByKey.public;
  let publicNotesFolder = null;
  roots.forEach(n => {
    if (n.type === 'category') {
      n.parent_id = publicCat.id;
    } else {
      if (!publicNotesFolder) {
        publicNotesFolder = items.find(x => x.type === 'category' && +x.parent_id === +publicCat.id && x.title === 'یادداشت‌های عمومی');
        if (!publicNotesFolder) {
          publicNotesFolder = {
            id:_instrNextLocalId(), parent_id:publicCat.id, type:'category',
            title:'یادداشت‌های عمومی', icon:'📝', color:'#64748b',
            content:'', extra_note:'', importance:'normal', status:'active',
            tags:[], stickers:[], attachments:[],
            created_at:new Date().toISOString(), updated_at:new Date().toISOString(),
          };
          items.push(publicNotesFolder);
        }
      }
      n.parent_id = publicNotesFolder.id;
    }
  });
  if (!hadUserItems) {
    INSTR_DEFAULT_CATEGORIES.forEach(cat => {
      const parent = catByKey[cat.key];
      cat.folders.forEach((title, i) => {
        const exists = items.some(n => n.type === 'category' && +n.parent_id === +parent.id && n.title === title);
        if (!exists) {
          items.push({
            id:_instrNextLocalId(), parent_id:parent.id, type:'category',
            title, icon:'📁', color:'#64748b',
            content:'', extra_note:'', importance:'normal', status:'active',
            tags:[], stickers:[], attachments:[],
            created_at:new Date(Date.now() + i).toISOString(), updated_at:new Date().toISOString(),
          });
        }
      });
    });
  }
  items.forEach(n => {
    if (!Array.isArray(n.tags)) n.tags = [];
    if (!n.status) n.status = 'active';
  });
  removeEmptyDefaultStudentsCategory();
  _db._knowledgeSchemaVersion = 3;
  _save();
}
function _instrSameParent(nodeParentId, folderId) {
  const left = nodeParentId == null || nodeParentId === '' ? null : +nodeParentId;
  const right = folderId == null || folderId === '' ? null : +folderId;
  if (!Number.isFinite(left) && left !== 0) return right == null || !Number.isFinite(right);
  if (!Number.isFinite(right) && right !== 0) return false;
  return left === right;
}
function _restoreInstrNavFromHash() {
  if (typeof _parseAppHash !== 'function') return;
  const parsed = _parseAppHash();
  if (parsed.page !== 'instructions') return;
  const targetId = parsed.ids.length ? parsed.ids[parsed.ids.length - 1] : null;
  if (!targetId) return;
  const node = (_db.instructions || []).find(n => +n.id === +targetId);
  if (!node) return;
  const path = [];
  let cur = node;
  const seen = new Set();
  while (cur && !seen.has(+cur.id)) {
    seen.add(+cur.id);
    path.unshift({ id: cur.id, icon: cur.icon || '📁', title: cur.title || '' });
    cur = cur.parent_id ? (_db.instructions || []).find(n => +n.id === +cur.parent_id) : null;
  }
  _instrParentId = targetId;
  _instrPath = path;
}
function _instrCurrentNode() {
  return _instrParentId ? (_db.instructions||[]).find(n => +n.id === +_instrParentId) : null;
}
function _instrCurrentLevel() {
  const node = _instrCurrentNode();
  if (!node) return 'root';
  if (node.type === 'kcategory') return 'category';
  return 'folder';
}
/* CSP binder parses literals, this/event, nested calls, arrays/objects, and a
   few DOM statements (classList.toggle, closest().remove, this.style). It still
   rejects live identifiers like `_instrParentId` — bake those at render time. */
function _instrParentLiteral() {
  return (_instrParentId == null || _instrParentId === '') ? 'null' : String(+_instrParentId);
}
function _parseTags(value) {
  return String(value||'').split(/[،,\n#]+/).map(t => t.trim()).filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i);
}
function _instrTagsHtml(tags, dense) {
  tags = Array.isArray(tags) ? tags : [];
  if (!tags.length) return '';
  return `<div style="display:flex;flex-wrap:wrap;gap:${dense?'3':'5'}px;margin-top:${dense?'4':'8'}px">
    ${tags.slice(0, dense ? 3 : 8).map(t => `<span style="font-size:${dense?'9':'10'}px;padding:${dense?'1px 5px':'2px 7px'};border-radius:999px;background:rgba(124,106,247,.13);color:var(--accent2);font-weight:700">#${escapeHtml(t)}</span>`).join('')}
  </div>`;
}
function _instrTypeMeta(item) {
  if (item?.type === 'kcategory') return { cls:'kcategory', icon:'🗂', label:'دسته‌بندی' };
  if (item?.type === 'category') return { cls:'category', icon:'📁', label:'پوشه' };
  if (item?.type === 'file') return { cls:'file', icon:'📎', label:'فایل' };
  return { cls:'note', icon:'📝', label:'یادداشت' };
}
function _instrTypeBadge(item) {
  const m = _instrTypeMeta(item);
  return `<span class="_instr-type-badge _instr-type-${m.cls}" title="${escapeHtml(m.label)}">${escapeHtml(m.icon)} ${escapeHtml(m.label)}</span>`;
}

/* ─────────────────────────────────────────────────────────────────────────── */
async function renderInstructions(instrSearch) {
  document.body.classList.add('knowledge-page');
  instrSearch = instrSearch || '';
  try {
  updateTopbarActions(`
    <div class="table-search" style="margin-left:8px">
      <span style="color:var(--text3)">🔍</span>
      <input id="instr-search-input" placeholder="جستجو در دسته‌بندی، پوشه، یادداشت، فایل و برچسب... (کنترل + K)" oninput="renderInstructions(this.value)" value="${escapeHtml(instrSearch)}">
    </div>
  `);

  if (!_db) {
    void _loadPrimaryDatabase().then(() => renderInstructions(instrSearch));
    return;
  }
  if (!_db) { _db = _freshData(); }
  if (!_db.instructions) { _db.instructions = []; }
  _instrEnsureKnowledgeStructure();
  _restoreInstrNavFromHash();
  _instrLoadViewPreference();

  const rawFlat = (_db.instructions || []).filter(n => !n.staff_id);
  if (_instrParentId && !_teamCanInstructionNode(_instrParentId)) {
    updateTopbarActions('');
    setContent(_teamAccessDeniedHtml('instructions'));
    return;
  }
  const flat = rawFlat.filter(n => _teamCanInstructionNode(n.id));

  /* ── Stats bar removed: folder/note/pin counters had no effect on what the user
     was trying to do (find & open something) — pure visual noise on every load. ── */
  const statsBar = '';

  /* ── Breadcrumb (only shown once inside a folder — at the root it's just noise) ──
     Two variants rendered together, toggled by CSS (same pattern stats used to use):
     full clickable trail on desktop, compact "home / parent / current" pill on mobile —
     so the path is never simply hidden, it's just adapted to the screen. ── */
  let breadcrumb = '';
  if (_instrPath.length) {
    const backTargetPath = _instrPath.slice(0, -1);
    const backTarget = backTargetPath.length ? backTargetPath[backTargetPath.length - 1] : null;
    const crumbButton = (label, parentId, path, className, extraStyle) => {
      const encodedPath = encodeURIComponent(JSON.stringify(path || [])).replace(/'/g, '%27');
      const parentValue = parentId == null ? '' : String(+parentId);
      return `<button type="button" class="${className}" data-instr-parent="${parentValue}" data-instr-path="${encodedPath}" onclick="_instrCrumbGo(this)"${extraStyle ? ` style="${extraStyle}"` : ''}>${label}</button>`;
    };
    let full = `<div class="instr-breadcrumb instr-breadcrumb-full">
      ${crumbButton('‹ عقب', backTarget ? backTarget.id : null, backTargetPath, 'instr-crumb-back')}
      ${crumbButton('🏠 مرکز دانش', null, [], 'instr-crumb-link')}`;
    _instrPath.forEach((p, i) => {
      const isCurrent = i === _instrPath.length - 1;
      full += `<span class="instr-crumb-sep">‹</span>
        ${crumbButton(`${escapeHtml(p.icon||'📁')} ${escapeHtml(p.title)}`, p.id, _instrPath.slice(0,i+1), `instr-crumb-link ${isCurrent ? 'instr-crumb-current' : ''}`)}`;
    });
    full += `</div>`;

    const parent = _instrPath.length > 1 ? _instrPath[_instrPath.length-2] : null;
    /* روی موبایل جای کم است و عنوان پوشه‌ی فعلی همین حالا توی هدر (کنار دکمه‌ی بازگشت) دیده می‌شه،
       پس این‌جا فقط «خانه ‹ بالادست» به‌صورت کوتاه نشون داده می‌شه — نه کل مسیر که باعث بریدگی می‌شد */
    const compact = `<div class="instr-breadcrumb instr-breadcrumb-compact" style="max-width:100%;min-width:0">
      ${crumbButton('‹ عقب', backTarget ? backTarget.id : null, backTargetPath, 'instr-crumb-back')}
      ${crumbButton('🏠', null, [], 'instr-crumb-link', 'flex-shrink:0')}
      ${parent ? `<span class="instr-crumb-sep">‹</span>${crumbButton(escapeHtml(parent.title), parent.id, _instrPath.slice(0,_instrPath.length-1), 'instr-crumb-link', 'max-width:30vw')}` : ''}
      <span class="instr-crumb-sep">‹</span><span class="instr-crumb-link instr-crumb-current" style="max-width:36vw">${escapeHtml(_instrPath[_instrPath.length-1].title)}</span>
    </div>`;

    breadcrumb = full + compact;
  }
  _instrSetHeaderNav(_instrPath.length > 0, _instrPath.length ? `${escapeHtml(_instrPath[_instrPath.length-1].icon||'📁')} ${_instrPath[_instrPath.length-1].title}` : null);

  /* ── Windows/desktop toolbar: centralizes every create/sort/search action that used
     to be split between the topbar and per-folder buttons. Hidden on mobile — the FAB
     already covers create actions there, and there's no room for a toolbar row too. ── */
  const toolbar = _instrToolbarHtml();

  /* ── Get items for current folder ── */
  let items = flat.filter(n => _instrSameParent(n.parent_id, _instrParentId));
  const currentLevel = _instrCurrentLevel();
  if (!instrSearch) {
    if (currentLevel === 'root') items = items.filter(n => n.type === 'kcategory');
    else if (currentLevel === 'category') items = items.filter(n => n.type !== 'kcategory');
    else items = items.filter(n => n.type !== 'kcategory');
  }

  /* ── Search: full-text across ALL items (KN-02 attachments + KN-04 numeric normalization) ── */
  if (instrSearch) {
    const _normSearch = s => String(s || '')
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/ي/g, 'ی').replace(/ك/g, 'ک')
      .toLowerCase();
    const _stripSeps = s => s.replace(/(\d)[,٬،](?=\d{3}(?!\d))/g, '$1').replace(/(\d)[,٬،](?=\d{3}(?!\d))/g, '$1');
    const q = _normSearch(instrSearch).trim();
    const qNum = _stripSeps(q);
    const qPureNum = /^\d+(?:\.\d+)?$/.test(qNum);
    const _matchesField = raw => {
      const text = _normSearch(raw);
      if (!text) return false;
      if (text.includes(q)) return true;
      if (qNum !== q || /\d/.test(qNum)) {
        const tNum = _stripSeps(text);
        if (qPureNum) {
          const esc = qNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return new RegExp(`(?<!\\d)${esc}(?!\\d)`).test(tNum);
        }
        return tNum.includes(qNum);
      }
      return false;
    };
    function _getAllDesc(pid) {
      const res = [];
      flat.filter(function(n){ return _instrSameParent(n.parent_id, pid); }).forEach(function(c){
        res.push(c);
        if (c.type==='category' || c.type==='kcategory') res.push.apply(res, _getAllDesc(c.id));
      });
      return res;
    }
    const scope = _instrParentId ? _getAllDesc(_instrParentId) : flat;
    items = scope.filter(function(n){
      return _matchesField(n.title) ||
        _matchesField(n.content) ||
        _matchesField(n.extra_note) ||
        (Array.isArray(n.tags) && n.tags.some(t => _matchesField(t))) ||
        (Array.isArray(n.attachments) && n.attachments.some(a => _matchesField(a?.name || a?.filename || '')));
    });
  }

  /* ── Filter ── */
  if (!instrSearch) {
    if (_instrFilter === 'pinned') items = items.filter(x => x.pinned);
    else if (_instrFilter === 'folder') items = items.filter(x => x.type === 'category' || x.type === 'kcategory');
    else if (_instrFilter === 'note') items = items.filter(x => x.type !== 'category' && x.type !== 'kcategory');
  }

  /* ── Pinned section (root only) ── */
  let pinnedBar = '';
  if (false && !_instrParentId && !instrSearch && _instrFilter === 'all') {
    const pinned = flat.filter(x => x.pinned);
    if (pinned.length) {
      pinnedBar = `<div class="instr-pinned-section" style="margin-bottom:20px">
        ${pinned.length > 1 ? `<div style="font-size:11px;font-weight:700;color:var(--text3);letter-spacing:.06em;margin-bottom:8px;text-transform:uppercase">📌 پین‌شده‌ها</div>` : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap">`;
      pinned.forEach(item => {
        const c = item.color || '#7c6af7';
        pinnedBar += `<div onclick="${(item.type==='category'||item.type==='kcategory')?`_instrOpenFolder(${item.id},'${(item.icon||'📁').replace(/'/g,"\\'")}','${item.title.replace(/'/g,"\\'")}')`:``}${(item.type!=='category'&&item.type!=='kcategory')?`openNoteDetail(${item.id})`:''}"
          style="display:flex;align-items:center;gap:7px;padding:7px 12px;background:var(--bg2);border:1px solid var(--border);border-right:3px solid ${c};border-radius:20px;cursor:pointer;font-size:12px;font-weight:600;color:var(--text);transition:all .15s"
          onmouseover="this.style.background='var(--bg3)'" onmouseout="this.style.background='var(--bg2)'">
          <span>${escapeHtml(item.icon||'📁')}</span><span>${escapeHtml(item.title)}</span>
        </div>`;
      });
      pinnedBar += `</div></div>`;
    }
  }

  /* ── آخرین یادداشت‌های ویرایش‌شده (فقط صفحه اول، بدون جستجو) ── */
  const recentBar = !_instrParentId && !instrSearch && _instrFilter === 'all' ? _instrRecentHtml(flat) : '';
  const folderStats = _instrFolderStats(flat);

  /* ── Empty state ── */
  if (items.length === 0) {
    const canCreateHere = _teamCanCreateInstruction(_instrParentId);
    const emptyIcon = instrSearch ? '🔍' : (currentLevel === 'root' ? '🗂' : '📁');
    const emptyHint = currentLevel === 'root'
      ? 'برای شروع، دانش‌ها را در دسته‌بندی‌های اصلی مرتب کن.'
      : 'اینجا می‌توانی زیرپوشه بسازی یا مستقیم یادداشت و فایل اضافه کنی.';
    const emptyCreate = currentLevel === 'root'
      ? `<button class="btn btn-primary" onclick="openAddInstruction(null,'kcategory')">🗂 دسته‌بندی جدید</button>`
      : `<button class="btn btn-primary" onclick="openAddInstruction(${_instrParentLiteral()},'category')">📁 پوشه جدید</button>
         <button class="btn btn-ghost" onclick="openAddInstruction(${_instrParentLiteral()},'note')">📝 یادداشت جدید</button>
         <button class="btn btn-ghost" onclick="openAddInstruction(${_instrParentLiteral()},'file')">📎 فایل جدید</button>`;
    setContent(statsBar + breadcrumb + toolbar + pinnedBar + recentBar + `
      <div class="empty" style="padding:48px 24px">
        <span style="font-size:52px">${emptyIcon}</span>
        <p style="font-size:15px;font-weight:700;margin:12px 0 6px">${instrSearch ? 'چیزی پیدا نشد' : 'هنوز چیزی اضافه نشده'}</p>
        ${!instrSearch && canCreateHere ? `
          <p style="font-size:12px;color:var(--text3);line-height:1.8;max-width:300px;margin:0 auto 16px">
            ${emptyHint}
          </p>
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
            ${emptyCreate}
          </div>` : ''}
      </div>` + _instrFabHtml());
    return;
  }

  /* ── Separate folders / notes ── */
  const folders = items.filter(x => x.type === 'category' || x.type === 'kcategory');
  const notes   = items.filter(x => x.type !== 'category' && x.type !== 'kcategory');

  /* ── Sort: pinned always float first; within each group, order depends on _instrSort ── */
  const sortItems = arr => {
    const byMode = (a, b) => {
      if (_instrSort === 'name') return a.title.localeCompare(b.title, 'fa');
      if (_instrSort === 'recent') return new Date(b.updated_at||0) - new Date(a.updated_at||0);
      if (_instrSort === 'oldest') return new Date(a.updated_at||0) - new Date(b.updated_at||0);
      return 0; // 'default' — keep original/creation order
    };
    return [...arr].sort(byMode);
  };

  let html = statsBar + breadcrumb + toolbar + pinnedBar + recentBar;

  /* ── FOLDERS ── */
  if (folders.length > 0) {
    const folderTitle = currentLevel === 'root' && !instrSearch ? 'دسته‌بندی‌ها' : 'پوشه‌ها';
    html += `<div class="instr-folders-section" style="margin-bottom:24px">
      <div style="font-size:11px;font-weight:700;color:var(--text3);letter-spacing:.06em;margin-bottom:10px">${currentLevel === 'root' && !instrSearch ? '🗂' : '📁'} ${folderTitle} (${fa(folders.length)})</div>`;

    if (_instrView === 'gallery') {
      /* ── GALLERY: tall cards, big icon, preview of 3 notes, color bar ── */
      html += `<div class="_ifgrid _ifgrid-folders">`;
      sortItems(folders).forEach(item => {
        const statsHtml = _instrStatsHtml(folderStats.get(+item.id));
        const color = _instrAccent(item);
        const subfolders = flat.filter(x => x.parent_id && +x.parent_id === +item.id && (x.type === 'category' || x.type === 'kcategory'));
        const visibleSubfolders = subfolders.slice(0, 6);
        const subfoldersHtml = visibleSubfolders.length ? `
          <div class="_ifcard-subfolders" title="${escapeHtml(subfolders.map(x => x.title).join('، '))}">
            ${visibleSubfolders.map(f => `<span class="_ifcard-subfolder-chip"><span>📁 ${escapeHtml(f.title)}</span></span>`).join('')}
            ${subfolders.length > visibleSubfolders.length ? `<span class="_ifcard-subfolder-chip"><span>+${fa(subfolders.length - visibleSubfolders.length)}</span></span>` : ''}
          </div>` : '';
        const preview = flat.filter(x => x.parent_id && +x.parent_id === +item.id && x.type !== 'category' && x.type !== 'kcategory').slice(0,3);
        const previewHtml = preview.length ? `
          <div class="_ifcard-preview" style="border-top:1px solid var(--border);padding:8px 14px 10px;display:flex;flex-direction:column;gap:4px">
            ${preview.map(n=>`<div style="font-size:11.5px;color:var(--text2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">✓ ${escapeHtml(n.title)}</div>`).join('')}
          </div>` : '';

        const iconSafe = (item.icon||'📁').replace(/'/g,"\\'");
        const titleSafe = item.title.replace(/'/g,"\\'");

        html += `
          <div class="_ifcard _ifcard-gallery" data-id="${item.id}" data-type="folder"
            style="--if-accent:${color};background:var(--bg2);border:1px solid var(--border);border-radius:14px;overflow:hidden;cursor:pointer;position:relative;display:flex;flex-direction:column"
            onclick="_instrOpenFolder(${item.id},'${iconSafe}','${titleSafe}')">
            <div style="height:3px;background:${color}"></div>
            ${_instrCoverHtml(item)}
            <div class="_ifcard-body" style="padding:13px 14px 11px">
              ${item.pinned ? `<span style="position:absolute;top:10px;left:10px;font-size:12px" title="پین شده">📌</span>` : ''}
              <div class="_ifcard-icon" style="font-size:28px;margin-bottom:7px">${escapeHtml(item.icon||'📁')}</div>
              <div class="_ifcard-title-row" style="display:flex;align-items:center;gap:6px;margin-bottom:6px;min-width:0">
                <div class="_ifcard-title" style="font-weight:700;font-size:14px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:1">${escapeHtml(item.title)}</div>
                ${_instrTypeBadge(item)}
              </div>
              <div class="_ifcard-divider" style="height:1px;background:var(--border);margin-bottom:6px"></div>
              ${statsHtml}
              ${_instrPhotoBadge(item)}
              ${subfoldersHtml}
            </div>
            ${previewHtml}
            <button type="button" class="_ifcard-more-btn" aria-label="گزینه‌ها" aria-haspopup="menu" style="position:absolute;top:8px;left:8px" title="بیشتر">⋮</button>
            <div class="_ifcard-actions" style="position:absolute;top:8px;left:8px;display:flex;gap:3px;opacity:0;transition:opacity .15s;pointer-events:none">
              <button onclick="event.stopPropagation();openEditInstruction(${item.id})" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--text2);cursor:pointer;font-size:11px" title="ویرایش">✏️</button>
              <button onclick="event.stopPropagation();_instrOpenTransferModal([${item.id}],'move')" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--purple);cursor:pointer;font-size:11px" title="انتقال">📁</button>
              <button onclick="event.stopPropagation();_instrOpenTransferModal([${item.id}],'copy')" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--green);cursor:pointer;font-size:11px" title="کپی">📋</button>
              <button onclick="event.stopPropagation();_instrTogglePin(${item.id})" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--amber);cursor:pointer;font-size:11px" title="${item.pinned?'حذف پین':'پین کردن'}">${item.pinned?'📌':'📍'}</button>
              <button onclick="event.stopPropagation();deleteInstruction(${item.id})" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--red);cursor:pointer;font-size:11px" title="حذف">🗑</button>
            </div>
          </div>`;
      });
      html += `</div>`;

    } else if (_instrView === 'list') {
      /* ── LIST: horizontal rows — icon | title + item count | last edit | actions ── */
      html += `<div style="background:var(--bg2);border:1px solid var(--border);border-radius:14px;overflow:hidden">`;
      sortItems(folders).forEach((item, idx, arr) => {
        const statsHtml = _instrStatsHtml(folderStats.get(+item.id));
        const color = _instrAccent(item);
        const isLast = idx === arr.length - 1;
        const iconSafe = (item.icon||'📁').replace(/'/g,"\\'");
        const titleSafe = item.title.replace(/'/g,"\\'");
        html += `
          <div class="_ifcard _ifcard-list-row" data-id="${item.id}" data-type="folder"
            style="display:flex;align-items:center;gap:12px;min-height:46px;padding:8px 14px;cursor:pointer;position:relative;border-right:3px solid ${color};${!isLast?'border-bottom:1px solid var(--border)':''}"
            onclick="_instrOpenFolder(${item.id},'${iconSafe}','${titleSafe}')">
            <span style="font-size:20px;flex-shrink:0;width:28px;text-align:center">${escapeHtml(item.icon||'📁')}</span>
            <div style="flex:1;min-width:0">
              <div class="_ifcard-title-row" style="display:flex;align-items:center;gap:8px">
                <span class="_ifcard-title" style="font-weight:600;font-size:13px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:280px">${escapeHtml(item.title)}</span>
                ${_instrTypeBadge(item)}
                ${item.pinned ? `<span style="font-size:11px;flex-shrink:0">📌</span>` : ''}
              </div>
              ${statsHtml}${_instrPhotoBadge(item)}
            </div>
            <span style="color:var(--text3);flex-shrink:0;font-size:14px">‹</span>
            <button type="button" class="_ifcard-more-btn" aria-label="گزینه‌ها" aria-haspopup="menu" title="بیشتر">⋮</button>
            <div class="_ifcard-actions" style="display:flex;gap:3px;opacity:0;transition:opacity .15s;pointer-events:none;flex-shrink:0">
              <button onclick="event.stopPropagation();openEditInstruction(${item.id})" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--text2);cursor:pointer;font-size:11px" title="ویرایش">✏️</button>
              <button onclick="event.stopPropagation();_instrOpenTransferModal([${item.id}],'move')" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--purple);cursor:pointer;font-size:11px" title="انتقال">📁</button>
              <button onclick="event.stopPropagation();_instrOpenTransferModal([${item.id}],'copy')" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--green);cursor:pointer;font-size:11px" title="کپی">📋</button>
              <button onclick="event.stopPropagation();_instrTogglePin(${item.id})" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--amber);cursor:pointer;font-size:11px" title="${item.pinned?'حذف پین':'پین'}">${item.pinned?'📌':'📍'}</button>
              <button onclick="event.stopPropagation();deleteInstruction(${item.id})" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--red);cursor:pointer;font-size:11px" title="حذف">🗑</button>
            </div>
          </div>`;
      });
      html += `</div>`;

    } else {
      /* ── COMPACT: pure density — icon + title + count only, no preview ── */
      html += `<div style="background:var(--bg2);border:1px solid var(--border);border-radius:12px;overflow:hidden">`;
      sortItems(folders).forEach((item, idx, arr) => {
        const statsHtml = _instrStatsHtml(folderStats.get(+item.id));
        const color = _instrAccent(item);
        const isLast = idx === arr.length - 1;
        const iconSafe = (item.icon||'📁').replace(/'/g,"\\'");
        const titleSafe = item.title.replace(/'/g,"\\'");
        html += `
          <div class="_ifcard" data-id="${item.id}" data-type="folder"
            style="display:flex;align-items:center;gap:9px;min-height:36px;padding:6px 12px;cursor:pointer;position:relative;border-right:2px solid ${color};${!isLast?'border-bottom:1px solid var(--border)':''}"
            onclick="_instrOpenFolder(${item.id},'${iconSafe}','${titleSafe}')">
            <span style="font-size:15px;width:20px;text-align:center;flex-shrink:0">${escapeHtml(item.icon||'📁')}</span>
            <span class="_ifcard-title" style="font-size:12px;font-weight:500;color:var(--text);flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(item.title)}</span>
            ${_instrTypeBadge(item)}
            ${item.pinned ? `<span style="font-size:11px;flex-shrink:0">📌</span>` : ''}
            ${_instrPhotoBadge(item)}
            ${statsHtml}
            <button type="button" class="_ifcard-more-btn" aria-label="گزینه‌ها" aria-haspopup="menu" title="بیشتر">⋮</button>
            <div class="_ifcard-actions" style="display:flex;gap:3px;opacity:0;transition:opacity .15s;pointer-events:none;flex-shrink:0">
              <button onclick="event.stopPropagation();openEditInstruction(${item.id})" style="width:22px;height:22px;border-radius:6px;border:1px solid var(--border2);background:var(--bg3);color:var(--text2);cursor:pointer;font-size:10px">✏️</button>
              <button onclick="event.stopPropagation();_instrOpenTransferModal([${item.id}],'move')" style="width:22px;height:22px;border-radius:6px;border:1px solid var(--border2);background:var(--bg3);color:var(--purple);cursor:pointer;font-size:10px" title="انتقال">📁</button>
              <button onclick="event.stopPropagation();_instrOpenTransferModal([${item.id}],'copy')" style="width:22px;height:22px;border-radius:6px;border:1px solid var(--border2);background:var(--bg3);color:var(--green);cursor:pointer;font-size:10px" title="کپی">📋</button>
              <button onclick="event.stopPropagation();_instrTogglePin(${item.id})" style="width:22px;height:22px;border-radius:6px;border:1px solid var(--border2);background:var(--bg3);color:var(--amber);cursor:pointer;font-size:10px">${item.pinned?'📌':'📍'}</button>
              <button onclick="event.stopPropagation();deleteInstruction(${item.id})" style="width:22px;height:22px;border-radius:6px;border:1px solid var(--border2);background:var(--bg3);color:var(--red);cursor:pointer;font-size:10px">🗑</button>
            </div>
          </div>`;
      });
      html += `</div>`;
    }

    html += `</div>`;
  }

  /* ── NOTES ── */
  if (notes.length > 0) {
    html += `<div>
      <div style="font-size:11px;font-weight:700;color:var(--text3);letter-spacing:.06em;margin-bottom:10px;text-transform:uppercase">📝 یادداشت‌ها و فایل‌ها (${fa(notes.length)})</div>`;

    if (_instrView === 'gallery') {
      /* ── GALLERY: tall cards, big icon, full excerpt, color top bar ── */
      html += `<div class="_ifgrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px">`;
      sortItems(notes).forEach(item => {
        const color = _instrAccent(item);
        const isKey = item.importance === 'key';
        const excerptText = _instrPlainExcerpt(item.content, 95);
        const lastEdit = item.updated_at ? _relTime(item.updated_at) : '';
        html += `
          <div class="_ifcard _ifcard-gallery" data-id="${item.id}" data-type="note"
            style="--if-accent:${color};background:var(--bg2);border:1px solid ${isKey?'var(--amber)':'var(--border)'};border-top:3px solid ${color};border-radius:14px;padding:14px 14px 12px;cursor:pointer;position:relative;min-height:112px;display:flex;flex-direction:column"
            onclick="openNoteDetail(${item.id})">
            ${item.pinned ? `<span style="position:absolute;top:10px;left:10px;font-size:12px">📌</span>` : ''}
            ${_instrCoverHtml(item)}
            <div class="_ifcard-icon" style="font-size:25px;margin-bottom:7px">${escapeHtml(item.icon||_instrTypeMeta(item).icon)}</div>
            <div class="_ifcard-title-row" style="display:flex;align-items:center;gap:6px;margin-bottom:6px;min-width:0">
              <div class="_ifcard-title" style="font-weight:700;font-size:14px;color:var(--text);line-height:1.4;min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis">${escapeHtml(item.title)}</div>
              ${_instrTypeBadge(item)}
            </div>
            ${isKey ? `<span style="display:inline-block;font-size:10px;background:rgba(251,191,36,.15);color:var(--amber);border-radius:5px;padding:2px 7px;font-weight:600;margin-bottom:8px">⭐ مهم</span>` : ''}
            ${_instrTagsHtml(item.tags||[], true)}
            ${_instrPhotoBadge(item)}
            ${excerptText ? `<div class="_ifcard-preview" style="font-size:12px;color:var(--text2);line-height:1.65;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical">${escapeHtml(excerptText)}</div>` : '<div style="flex:1"></div>'}
            ${lastEdit ? `<div style="font-size:10px;color:var(--text3);margin-top:10px;padding-top:8px;border-top:1px solid var(--border)">✏️ ${lastEdit}</div>` : ''}
            <button type="button" class="_ifcard-more-btn" aria-label="گزینه‌ها" aria-haspopup="menu" style="position:absolute;top:8px;left:8px" title="بیشتر">⋮</button>
            <div class="_ifcard-actions" style="position:absolute;top:8px;left:8px;display:flex;gap:3px;opacity:0;transition:opacity .15s;pointer-events:none">
              <button onclick="event.stopPropagation();openEditInstruction(${item.id})" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--text2);cursor:pointer;font-size:11px" title="ویرایش">✏️</button>
              <button onclick="event.stopPropagation();_instrOpenTransferModal([${item.id}],'move')" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--purple);cursor:pointer;font-size:11px" title="انتقال">📁</button>
              <button onclick="event.stopPropagation();_instrOpenTransferModal([${item.id}],'copy')" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--green);cursor:pointer;font-size:11px" title="کپی">📋</button>
              <button onclick="event.stopPropagation();_instrTogglePin(${item.id})" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--amber);cursor:pointer;font-size:11px" title="${item.pinned?'حذف پین':'پین'}">${item.pinned?'📌':'📍'}</button>
              <button onclick="event.stopPropagation();deleteInstruction(${item.id})" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--red);cursor:pointer;font-size:11px" title="حذف">🗑</button>
            </div>
          </div>`;
      });
      html += `</div>`;

    } else if (_instrView === 'list') {
      /* ── LIST: horizontal rows — icon | title + excerpt | meta | actions ── */
      html += `<div style="background:var(--bg2);border:1px solid var(--border);border-radius:14px;overflow:hidden">`;
      sortItems(notes).forEach((item, idx, arr) => {
        const color = _instrAccent(item);
        const isKey = item.importance === 'key';
        const excerptText = _instrPlainExcerpt(item.content, 85);
        const lastEdit = item.updated_at ? _relTime(item.updated_at) : '';
        const isLast = idx === arr.length - 1;
        html += `
          <div class="_ifcard _ifcard-list-row" data-id="${item.id}" data-type="note"
            style="display:flex;align-items:center;gap:12px;min-height:46px;padding:8px 14px;cursor:pointer;position:relative;border-right:3px solid ${color};${!isLast?'border-bottom:1px solid var(--border)':''}"
            onclick="openNoteDetail(${item.id})">
            <span style="font-size:20px;flex-shrink:0;width:28px;text-align:center">${escapeHtml(item.icon||_instrTypeMeta(item).icon)}</span>
            <div style="flex:1;min-width:0">
              <div class="_ifcard-title-row" style="display:flex;align-items:center;gap:8px">
                <span class="_ifcard-title" style="font-weight:600;font-size:13px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:280px">${escapeHtml(item.title)}</span>
                ${_instrTypeBadge(item)}
                ${isKey ? `<span style="font-size:10px;background:rgba(251,191,36,.15);color:var(--amber);border-radius:4px;padding:1px 6px;font-weight:600;flex-shrink:0">⭐ مهم</span>` : ''}
                ${item.pinned ? `<span style="font-size:11px;flex-shrink:0">📌</span>` : ''}
                ${_instrPhotoBadge(item)}
              </div>
              ${excerptText ? `<div style="font-size:11px;color:var(--text3);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(excerptText)}</div>` : ''}
              ${_instrTagsHtml(item.tags||[], true)}
            </div>
            ${lastEdit ? `<div style="font-size:10px;color:var(--text3);flex-shrink:0;white-space:nowrap">${lastEdit}</div>` : ''}
            <button type="button" class="_ifcard-more-btn" aria-label="گزینه‌ها" aria-haspopup="menu" title="بیشتر">⋮</button>
            <div class="_ifcard-actions" style="display:flex;gap:3px;opacity:0;transition:opacity .15s;pointer-events:none;flex-shrink:0">
              <button onclick="event.stopPropagation();openEditInstruction(${item.id})" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--text2);cursor:pointer;font-size:11px" title="ویرایش">✏️</button>
              <button onclick="event.stopPropagation();_instrOpenTransferModal([${item.id}],'move')" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--purple);cursor:pointer;font-size:11px" title="انتقال">📁</button>
              <button onclick="event.stopPropagation();_instrOpenTransferModal([${item.id}],'copy')" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--green);cursor:pointer;font-size:11px" title="کپی">📋</button>
              <button onclick="event.stopPropagation();_instrTogglePin(${item.id})" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--amber);cursor:pointer;font-size:11px" title="${item.pinned?'حذف پین':'پین'}">${item.pinned?'📌':'📍'}</button>
              <button onclick="event.stopPropagation();deleteInstruction(${item.id})" style="width:26px;height:26px;border-radius:7px;border:1px solid var(--border2);background:var(--bg3);color:var(--red);cursor:pointer;font-size:11px" title="حذف">🗑</button>
            </div>
          </div>`;
      });
      html += `</div>`;

    } else {
      /* ── COMPACT: pure density — just icon + title, no excerpt, no meta ── */
      html += `<div style="background:var(--bg2);border:1px solid var(--border);border-radius:12px;overflow:hidden">`;
      sortItems(notes).forEach((item, idx, arr) => {
        const color = _instrAccent(item);
        const isKey = item.importance === 'key';
        const isLast = idx === arr.length - 1;
        html += `
          <div class="_ifcard" data-id="${item.id}" data-type="note"
            style="display:flex;align-items:center;gap:9px;min-height:36px;padding:6px 12px;cursor:pointer;position:relative;border-right:2px solid ${color};${!isLast?'border-bottom:1px solid var(--border)':''}"
            onclick="openNoteDetail(${item.id})">
            <span style="font-size:15px;width:20px;text-align:center;flex-shrink:0">${escapeHtml(item.icon||_instrTypeMeta(item).icon)}</span>
            <span class="_ifcard-title" style="font-size:12px;font-weight:500;color:var(--text);flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(item.title)}</span>
            ${_instrTypeBadge(item)}
            ${isKey ? `<span style="font-size:10px;color:var(--amber);flex-shrink:0">⭐</span>` : ''}
            ${item.pinned ? `<span style="font-size:11px;flex-shrink:0">📌</span>` : ''}
            ${_instrPhotoBadge(item)}
            <button type="button" class="_ifcard-more-btn" aria-label="گزینه‌ها" aria-haspopup="menu" title="بیشتر">⋮</button>
            <div class="_ifcard-actions" style="display:flex;gap:3px;opacity:0;transition:opacity .15s;pointer-events:none;flex-shrink:0">
              <button onclick="event.stopPropagation();openEditInstruction(${item.id})" style="width:22px;height:22px;border-radius:6px;border:1px solid var(--border2);background:var(--bg3);color:var(--text2);cursor:pointer;font-size:10px">✏️</button>
              <button onclick="event.stopPropagation();_instrOpenTransferModal([${item.id}],'move')" style="width:22px;height:22px;border-radius:6px;border:1px solid var(--border2);background:var(--bg3);color:var(--purple);cursor:pointer;font-size:10px" title="انتقال">📁</button>
              <button onclick="event.stopPropagation();_instrOpenTransferModal([${item.id}],'copy')" style="width:22px;height:22px;border-radius:6px;border:1px solid var(--border2);background:var(--bg3);color:var(--green);cursor:pointer;font-size:10px" title="کپی">📋</button>
              <button onclick="event.stopPropagation();_instrTogglePin(${item.id})" style="width:22px;height:22px;border-radius:6px;border:1px solid var(--border2);background:var(--bg3);color:var(--amber);cursor:pointer;font-size:10px">${item.pinned?'📌':'📍'}</button>
              <button onclick="event.stopPropagation();deleteInstruction(${item.id})" style="width:22px;height:22px;border-radius:6px;border:1px solid var(--border2);background:var(--bg3);color:var(--red);cursor:pointer;font-size:10px">🗑</button>
            </div>
          </div>`;
      });
      html += `</div>`;
    }
    html += `</div>`;
  }

  /* ── Floating action button (mobile create shortcut) ── */
  html += _instrFabHtml();

  setContent(html);

  if (instrSearch) {
    requestAnimationFrame(() => {
      const si = document.querySelector('#topbar-actions .table-search input, #tp-page-search input');
      if (si) { si.focus(); try { si.setSelectionRange(instrSearch.length, instrSearch.length); } catch(e){} }
    });
  }
  } catch(e) {
    console.error('[TeamPulse] renderInstructions error:', e);
    setContent('<div style="text-align:center;padding:40px;color:var(--red)">'
      + '<div style="font-size:32px">⚠️</div>'
      + '<div style="font-weight:700;margin:8px 0">خطا در بارگذاری</div>'
      + '<div style="font-size:11px;color:var(--text3);margin-bottom:12px">' + escapeHtml(e.message||'') + '</div>'
      + '<button class="btn btn-primary" onclick="renderInstructions()">🔄 تلاش مجدد</button>'
      + '</div>');
  }
}

function _instrPlainExcerpt(raw, maxLen = 90) {
  const clean = String(raw || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/gm, ' ')
    .replace(/\|/g, ' · ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, '✓ ')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\*\*|__|==|~~|`/g, '')
    .replace(/\s*·\s*(?:·\s*)+/g, ' · ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  return clean.length > maxLen ? clean.slice(0, maxLen).trimEnd() + '…' : clean;
}

/* ── Helpers ───────────────────────────────────────────────────────────────── */
function _filterBtn(key, label) {
  const active = _instrFilter === key;
  return `<button onclick="_tpInstrFilter('${key}')"
    style="padding:5px 13px;border-radius:20px;border:1px solid ${active?'var(--accent)':'var(--border)'};
    background:${active?'rgba(124,106,247,.15)':'var(--bg2)'};color:${active?'var(--accent2)':'var(--text2)'};
    font-size:11px;font-weight:${active?700:400};cursor:pointer;font-family:var(--font);transition:all .15s">${label}</button>`;
}

function _viewBtn(key, label) {
  const active = _instrView === key;
  return `<button onclick="_instrSetView('${key}')"
    style="padding:5px 11px;border-radius:8px;border:1px solid ${active?'var(--accent)':'var(--border)'};
    background:${active?'rgba(124,106,247,.15)':'var(--bg2)'};color:${active?'var(--accent2)':'var(--text2)'};
    font-size:11px;font-weight:${active?700:400};cursor:pointer;font-family:var(--font);transition:all .15s">${label}</button>`;
}

/* ── تولبار اختصاصی ویندوز/دسکتاپ ── جایگزین دکمه‌های پراکنده‌ی قبلی و ردیف فیلتر
   جداگانه؛ ساخت، فیلتر و مرتب‌سازی همه در یک ردیف — همان الگویی که کاربران از
   File Explorer، Notion و Google Drive می‌شناسند. (فقط دسکتاپ؛ در موبایل ردیف
   فیلتر قدیمی زیر نوار نمایش/فیلتر همچنان جدا نمایش داده می‌شود.) ── */
function _instrToolbarHtml() {
  const level = _instrCurrentLevel();
  const canCreate = _teamCanCreateInstruction(_instrParentId);
  // هم‌تیمی‌ای که فقط به چند پوشه دسترسی دارد، دسته‌بندی نمی‌سازد ولی یادداشت سریع می‌نویسد
  const quickButton = level === 'root' && _instrQuickFolders().length ? `
      <button class="btn btn-primary instr-toolbar-create-btn" onclick="openQuickInstruction()" style="font-size:12px">+ یادداشت سریع</button>` : '';
  const createButtons = !canCreate ? quickButton : level === 'root' ? `${quickButton}
      <button class="btn ${quickButton ? 'btn-ghost' : 'btn-primary'} instr-toolbar-create-btn" onclick="openAddInstruction(null,'kcategory')" style="font-size:12px">
        <span class="btn-icon">🗂</span><span> دسته‌بندی جدید</span>
      </button>` : `
      <button class="btn btn-primary instr-toolbar-create-btn" onclick="openAddInstruction(${_instrParentLiteral()},'category')" style="font-size:12px">
        <span class="btn-icon">📁</span><span> پوشه جدید</span>
      </button>
      <button class="btn btn-ghost instr-toolbar-create-btn" onclick="openAddInstruction(${_instrParentLiteral()},'note')" style="font-size:12px">
        <span class="btn-icon">📝</span><span> یادداشت جدید</span>
      </button>
      <button class="btn btn-ghost instr-toolbar-create-btn" onclick="openAddInstruction(${_instrParentLiteral()},'file')" style="font-size:12px">
        <span class="btn-icon">📎</span><span> فایل جدید</span>
      </button>`;
  return `
    <div class="instr-toolbar" style="align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:12px;padding:6px;background:var(--bg2);border:1px solid var(--border);border-radius:10px">
      ${createButtons}
      ${createButtons ? `<div class="instr-toolbar-divider" style="width:1px;align-self:stretch;background:var(--border);margin:0 2px"></div>` : ''}
      <div class="instr-toolbar-segment">
        <span class="instr-control-label">فیلتر</span>
        ${_filterBtn('all','همه')}
        ${_filterBtn('pinned','📌 پین‌شده‌ها')}
      </div>
      <div class="instr-toolbar-divider" style="width:1px;align-self:stretch;background:var(--border);margin:0 2px"></div>
      <label id="instr-view-group" class="instr-view-select" title="انتخاب حالت نمایش مرکز دانش">
        <span>نمایش</span>
        <select onchange="_instrSetView(this.value)" aria-label="نمایش مرکز دانش">
          <option value="gallery" ${_instrView==='gallery'?'selected':''}>کارتی</option>
          <option value="list" ${_instrView==='list'?'selected':''}>فهرست</option>
          <option value="compact" ${_instrView==='compact'?'selected':''}>فشرده</option>
        </select>
      </label>
    </div>`;
}
function _instrCycleSort() {
  _instrSort = _instrSort === 'default' ? 'name' : _instrSort === 'name' ? 'recent' : _instrSort === 'recent' ? 'oldest' : 'default';
  renderInstructions();
}
function _instrFocusSearch() {
  const el = document.getElementById('instr-search-input');
  if (el) el.focus();
}
/* Ctrl/Cmd+K still jumps to the search field that already lives in the topbar —
   no separate search button needed in the toolbar itself. */
if (!window._instrQuickSearchBound) {
  window._instrQuickSearchBound = true;
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && typeof currentPage !== 'undefined' && currentPage === 'instructions') {
      e.preventDefault();
      _instrFocusSearch();
    }
  });
}

/* ── دکمه شناور (FAB) ایجاد یادداشت/پوشه — فقط موبایل ── */
function _instrFabHtml() {
  const level = _instrCurrentLevel();
  const canCreate = _teamCanCreateInstruction(_instrParentId);
  const quick = level === 'root' && _instrQuickFolders().length > 0;
  if (!canCreate && !quick) return '';
  const actions = level === 'root'
    ? [quick && { type:'quick', icon:'📝', label:'یادداشت سریع' }, canCreate && { type:'kcategory', icon:'🗂', label:'دسته‌بندی جدید' }].filter(Boolean)
    : [
        { type:'category', icon:'📁', label:'پوشه جدید' },
        { type:'note', icon:'📝', label:'یادداشت جدید' },
        { type:'file', icon:'📎', label:'فایل جدید' },
        { type:'checklist', icon:'✅', label:'چک‌لیست جدید' },
      ];
  return `
    <div class="instr-fab-spacer"></div>
    <div class="instr-fab-wrap" id="instr-fab-wrap">
      <div class="instr-fab-menu" id="instr-fab-menu">
        ${actions.map(a => `<button type="button" class="instr-fab-menu-item" onclick="_closeInstrFab();${a.type === 'quick' ? 'openQuickInstruction()' : `openAddInstruction(${level === 'root' ? 'null' : _instrParentLiteral()},${escapeAttr(a.type)})`}">
          <span>${escapeHtml(a.icon)}</span><span>${escapeHtml(a.label)}</span>
        </button>`).join('')}
      </div>
      <button type="button" class="instr-fab-btn" id="instr-fab-btn" onclick="_toggleInstrFab()">+</button>
    </div>`;
}
function _toggleInstrFab() {
  const menu = document.getElementById('instr-fab-menu');
  const btn = document.getElementById('instr-fab-btn');
  if (!menu || !btn) return;
  const open = menu.classList.toggle('open');
  btn.classList.toggle('open', open);
}
function _closeInstrFab() {
  const menu = document.getElementById('instr-fab-menu');
  const btn = document.getElementById('instr-fab-btn');
  if (menu) menu.classList.remove('open');
  if (btn) btn.classList.remove('open');
}
if (!window._instrFabOutsideClickBound) {
  window._instrFabOutsideClickBound = true;
  document.addEventListener('click', function(e) {
    if (!e.target.closest || !e.target.closest('#instr-fab-wrap')) _closeInstrFab();
  });
}

function _relTime(iso) {
  if (!iso) return '';
  try {
    const diff = Date.now() - new Date(iso).getTime();
    const mins  = Math.floor(diff/60000);
    const hours = Math.floor(diff/3600000);
    const days  = Math.floor(diff/86400000);
    if (mins < 2)   return 'همین الان';
    if (mins < 60)  return fa(mins) + ' دقیقه پیش';
    if (hours < 24) return fa(hours) + ' ساعت پیش';
    if (days === 1) return 'دیروز';
    if (days < 30)  return fa(days) + ' روز پیش';
    return DateService.fromInstant(iso) || iso.slice(0,10); // تقویم حساب، نه ISO خام
  } catch(e){ return ''; }
}

function _instrHoverCard() {}
function _instrUnhoverCard() {}

/* ── انتخاب چندتایی: نگه‌داشتن انگشت روی کارت حالت انتخاب را فعال می‌کنه، بعد
   لمس ساده روی هر کارت فقط انتخاب/عدم‌انتخاب را toggle می‌کنه تا کاربر بتواند
   حذف گروهی، انتقال، تغییر برچسب، پین یا خروجی‌گیری گروهی انجام دهد. ── */
let _instrSelectMode = false;
let _instrSelectedIds = new Set();
let _instrLPTimer = null, _instrLPStartX = 0, _instrLPStartY = 0, _instrLPCard = null;

function _instrClearNativeSelection() {
  try {
    const sel = window.getSelection && window.getSelection();
    if (sel && sel.removeAllRanges) sel.removeAllRanges();
  } catch(e) {}
  try {
    if (document.selection && document.selection.empty) document.selection.empty();
  } catch(e) {}
}
function _instrEnterSelectMode(firstId) {
  if (_instrSelectMode) return;
  _instrClearNativeSelection();
  _instrSelectMode = true;
  document.body.classList.add('instr-select-mode');
  if (firstId != null) _instrToggleSelect(firstId, true);
  else _instrRenderBulkBar();
  if (navigator.vibrate) { try { navigator.vibrate(15); } catch(e){} }
}
function _instrExitSelectMode() {
  _instrSelectMode = false;
  _instrSelectedIds.clear();
  _instrClearNativeSelection();
  document.body.classList.remove('instr-select-mode');
  document.querySelectorAll('._ifcard.instr-selected').forEach(c => c.classList.remove('instr-selected'));
  const bar = document.getElementById('instr-bulkbar');
  if (bar) bar.remove();
}
function _instrToggleSelect(id, forceOn) {
  _instrClearNativeSelection();
  id = +id;
  const card = document.querySelector('._ifcard[data-id="'+id+'"]');
  const on = forceOn === true ? true : !_instrSelectedIds.has(id);
  if (on) { _instrSelectedIds.add(id); if (card) card.classList.add('instr-selected'); }
  else { _instrSelectedIds.delete(id); if (card) card.classList.remove('instr-selected'); }
  if (_instrSelectedIds.size === 0) { _instrExitSelectMode(); return; }
  _instrRenderBulkBar();
}
function _instrRenderBulkBar() {
  let bar = document.getElementById('instr-bulkbar');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'instr-bulkbar';
    bar.id = 'instr-bulkbar';
    document.body.appendChild(bar);
  }
  const n = _instrSelectedIds.size;
  bar.innerHTML = `
    <button type="button" class="instr-bulkbar-btn" onclick="_instrExitSelectMode()" title="لغو انتخاب"><span class="ic">✕</span><span>${fa(n)} مورد</span></button>
    <button type="button" class="instr-bulkbar-btn" onclick="_instrBulkPin()"><span class="ic">📌</span><span>پین</span></button>
    <button type="button" class="instr-bulkbar-btn" onclick="_instrBulkMove()"><span class="ic">📁</span><span>انتقال</span></button>
    <button type="button" class="instr-bulkbar-btn" onclick="_instrBulkCopy()"><span class="ic">📋</span><span>کپی</span></button>
    <button type="button" class="instr-bulkbar-btn" onclick="_instrBulkLabel()"><span class="ic">🏷</span><span>برچسب</span></button>
    <button type="button" class="instr-bulkbar-btn" onclick="_instrBulkExport()"><span class="ic">📤</span><span>خروجی</span></button>
    <button type="button" class="instr-bulkbar-btn danger" onclick="_instrBulkDelete()"><span class="ic">🗑</span><span>حذف</span></button>`;
  requestAnimationFrame(() => bar.classList.add('open'));
}

/* Long-press detection: کار با موس و لمس هر دو، با آستانه‌ی جابه‌جایی برای این‌که
   اسکرول کردن صفحه به‌اشتباه حالت انتخاب را فعال نکنه. */
function _instrCardLPStart(e) {
  if (_instrSelectMode) return; // در حالت انتخاب، کلیک‌ها را handler دیگری مدیریت می‌کنه
  const card = e.target.closest && e.target.closest('._ifcard');
  if (!card || !card.dataset.id) return;
  if (e.target.closest('._ifcard-more-btn, ._ifcard-actions')) return;
  const pt = e.touches ? e.touches[0] : e;
  _instrLPStartX = pt.clientX; _instrLPStartY = pt.clientY;
  _instrLPCard = card;
  clearTimeout(_instrLPTimer);
  _instrLPTimer = setTimeout(function () {
    _instrLPTimer = null;
    if (_instrLPCard) _instrEnterSelectMode(+_instrLPCard.dataset.id);
  }, 480);
}
function _instrCardLPMove(e) {
  if (!_instrLPTimer) return;
  const pt = e.touches ? e.touches[0] : e;
  if (Math.abs(pt.clientX - _instrLPStartX) > 10 || Math.abs(pt.clientY - _instrLPStartY) > 10) {
    clearTimeout(_instrLPTimer); _instrLPTimer = null;
  }
}
function _instrCardLPEnd() {
  if (_instrLPTimer) { clearTimeout(_instrLPTimer); _instrLPTimer = null; }
  _instrLPCard = null;
}
if (!window._instrSelectBound) {
  window._instrSelectBound = true;
  document.addEventListener('mousedown', _instrCardLPStart, true);
  document.addEventListener('touchstart', _instrCardLPStart, { capture: true, passive: true });
  document.addEventListener('mousemove', _instrCardLPMove, true);
  document.addEventListener('touchmove', _instrCardLPMove, { capture: true, passive: true });
  document.addEventListener('mouseup', _instrCardLPEnd, true);
  document.addEventListener('touchend', _instrCardLPEnd, true);
  document.addEventListener('touchcancel', _instrCardLPEnd, true);
  document.addEventListener('selectstart', function (e) {
    if (e.target && e.target.closest && e.target.closest('._ifcard, .instr-bulkbar')) {
      e.preventDefault();
      _instrClearNativeSelection();
    }
  }, true);
  document.addEventListener('contextmenu', function (e) {
    if (e.target && e.target.closest && e.target.closest('._ifcard, .instr-bulkbar')) {
      e.preventDefault();
      _instrClearNativeSelection();
    }
  }, true);
  // در حالت انتخاب، کلیک روی کارت باید فقط toggle کنه، نه این‌که پوشه/یادداشت را باز کنه؛
  // چون در فاز capture قبل از رسیدن به onclick خود کارت اجرا می‌شه، جلوش را می‌گیریم.
  document.addEventListener('click', function (e) {
    if (!_instrSelectMode) return;
    const card = e.target.closest && e.target.closest('._ifcard');
    if (!card || !card.dataset.id) return;
    e.preventDefault(); e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    _instrToggleSelect(card.dataset.id);
  }, true);
}

/* ── اقدامات گروهی ── */
function _instrBulkPin() {
  if (!_db || !_db.instructions) return;
  const items = [..._instrSelectedIds].map(id => _db.instructions.find(x => x.id === id)).filter(Boolean);
  if (!items.length) return;
  const allPinned = items.every(x => x.pinned);
  items.forEach(x => { x.pinned = !allPinned; x.updated_at = new Date().toISOString(); });
  _save();
  showToast(allPinned ? 'پین برداشته شد' : '📌 پین شد', 'success');
  _instrExitSelectMode();
  renderInstructions();
}

function _instrBulkMove() {
  if (!_instrSelectedIds.size) return;
  _instrOpenTransferModal([..._instrSelectedIds], 'move');
}
function _instrBulkCopy() {
  if (!_instrSelectedIds.size) return;
  _instrOpenTransferModal([..._instrSelectedIds], 'copy');
}
function _instrSelectedRootIds(ids) {
  const idSet = new Set((ids || []).map(Number).filter(Boolean));
  return [...idSet].filter(id => {
    let cur = (_db.instructions || []).find(x => +x.id === +id);
    while (cur && cur.parent_id) {
      if (idSet.has(+cur.parent_id)) return false;
      cur = (_db.instructions || []).find(x => +x.id === +cur.parent_id);
    }
    return true;
  });
}
function _instrIsContainerNode(node) {
  return !!node && (node.type === 'category' || node.type === 'kcategory');
}
// پوشه‌های بالادست از بیرونی‌ترین تا نزدیک‌ترین (‎_instrAncestors‎ فقط شناسه‌ها را، از نزدیک‌ترین، می‌دهد)
function _instrPathNodes(id) {
  return _instrAncestors(id).map(pid => (_db.instructions || []).find(x => +x.id === +pid)).filter(Boolean).reverse();
}
function _instrTargetLabel(targetId) {
  if (!targetId) return 'ریشه مرکز دانش';
  const node = (_db.instructions || []).find(x => +x.id === +targetId);
  if (!node) return '';
  const parts = _instrPathNodes(node.id).map(x => `${x.icon || '📁'} ${x.title}`);
  parts.push(`${node.icon || '📁'} ${node.title}`);
  return parts.join(' / ');
}
function _instrIsDescendantOf(nodeId, ancestorId) {
  let cur = (_db.instructions || []).find(x => +x.id === +nodeId);
  while (cur && cur.parent_id) {
    if (+cur.parent_id === +ancestorId) return true;
    cur = (_db.instructions || []).find(x => +x.id === +cur.parent_id);
  }
  return false;
}
function _instrCanPlaceInTarget(item, targetId) {
  if (!item) return false;
  if (targetId === null || targetId === undefined || targetId === '') {
    return item.type === 'kcategory' && _teamCanCreateInstruction(null);
  }
  const target = (_db.instructions || []).find(x => +x.id === +targetId);
  if (!_instrIsContainerNode(target)) return false;
  if (!_teamCanCreateInstruction(+targetId)) return false;
  if (item.type === 'kcategory') return false;
  // یادداشت‌ها و پوشه‌ها می‌توانند مستقیماً داخل یک دسته‌بندی (kcategory) هم قرار بگیرند؛
  // دیگر لازم نیست از قبل حتماً پوشه‌ای داخل آن دسته‌بندی ساخته شده باشد.
  return true;
}
function _instrTransferDestinationOptions(rootIds) {
  const roots = (rootIds || []).map(id => (_db.instructions || []).find(x => +x.id === +id)).filter(Boolean);
  const rootSet = new Set(roots.map(x => +x.id));
  const opts = [];
  if (roots.length && roots.every(x => _instrCanPlaceInTarget(x, null)) && _teamCanCreateInstruction(null)) {
    opts.push({ id:null, icon:'🏠', title:'ریشه مرکز دانش', path:'سطح اول دسته‌بندی‌ها', depth:0 });
  }
  (_db.instructions || [])
    .filter(_instrIsContainerNode)
    .sort((a,b) => _instrTargetLabel(a.id).localeCompare(_instrTargetLabel(b.id), 'fa'))
    .forEach(target => {
      if (rootSet.has(+target.id)) return;
      const invalid = roots.some(item =>
        !_instrCanPlaceInTarget(item, target.id) ||
        +item.id === +target.id ||
        _instrIsDescendantOf(target.id, item.id)
      );
      if (invalid) return;
      opts.push({
        id:+target.id,
        icon:target.icon || (target.type === 'kcategory' ? '🗂' : '📁'),
        title:target.title,
        path:_instrTargetLabel(target.id),
        depth:Math.min(_instrAncestors(target.id).length, 4)
      });
    });
  return opts;
}
function _instrUniqueCopyTitle(title, parentId) {
  const base = `${title || 'بدون عنوان'} (کپی)`;
  const siblings = (_db.instructions || []).filter(x => {
    const a = x.parent_id ? +x.parent_id : null;
    const b = parentId ? +parentId : null;
    return a === b;
  }).map(x => x.title);
  if (!siblings.includes(base)) return base;
  let i = 2;
  while (siblings.includes(`${title || 'بدون عنوان'} (کپی ${fa(i)})`)) i++;
  return `${title || 'بدون عنوان'} (کپی ${fa(i)})`;
}
function _instrCloneSubtree(sourceId, newParentId, isRoot) {
  const items = _db.instructions || [];
  const src = items.find(x => +x.id === +sourceId);
  if (!src || !_teamCanInstructionNode(src.id)) return null;
  const now = new Date().toISOString();
  const children = items.filter(x => x.parent_id && +x.parent_id === +src.id).map(x => +x.id);
  const clone = JSON.parse(JSON.stringify(src));
  clone.id = _instrNextLocalId();
  clone.parent_id = newParentId == null ? null : +newParentId;
  clone.title = isRoot ? _instrUniqueCopyTitle(src.title, clone.parent_id) : src.title;
  clone.created_at = now;
  clone.updated_at = now;
  clone.pinned = false;
  if (clone.type === 'kcategory') delete clone.kcat_key;
  items.push(clone);
  children.forEach(childId => _instrCloneSubtree(childId, clone.id, false));
  return clone;
}
function _instrOpenTransferModal(ids, mode) {
  if (!_db || !_db.instructions) return;
  const rootIds = _instrSelectedRootIds(ids).filter(id => {
    const item = _db.instructions.find(x => +x.id === +id);
    return item && _teamCanInstructionNode(id);
  });
  if (!rootIds.length) { showToast('مورد قابل انتقالی انتخاب نشده', 'error'); return; }
  const op = mode === 'copy' ? 'copy' : 'move';
  const title = op === 'copy' ? '📋 کپی به...' : '📁 انتقال به...';
  const verb = op === 'copy' ? 'کپی' : 'انتقال';
  const options = _instrTransferDestinationOptions(rootIds);
  const selectedPreview = rootIds.map(id => {
    const item = _db.instructions.find(x => +x.id === +id);
    return item ? `<span style="display:inline-flex;align-items:center;gap:5px;border:1px solid var(--border2);background:var(--bg3);border-radius:999px;padding:4px 9px;font-size:11px;color:var(--text2)">${escapeHtml(item.icon || (item.type === 'category' ? '📁' : '📝'))} ${escapeHtml(item.title)}</span>` : '';
  }).join('');
  const optionsHtml = options.map(opt => {
    const idArg = opt.id == null ? 'null' : opt.id;
    // ساخت پوشهٔ جدید فقط داخل یک دسته‌بندی/پوشهٔ واقعی معنا دارد، نه در ریشهٔ مرکز دانش
    const canMakeFolderHere = opt.id != null;
    const searchKey = `${escapeHtml(opt.title || '')} ${opt.path || ''}`.toLowerCase();
    return `
      <div class="_instrTransferOpt" data-search="${escapeHtml(searchKey)}" style="display:flex;align-items:stretch;gap:6px;margin-bottom:7px">
        <button type="button" onclick="_instrConfirmTransfer('${op}', ${idArg})"
          style="flex:1;min-width:0;display:flex;align-items:center;gap:10px;text-align:right;padding:11px 12px;border-radius:10px;border:1px solid var(--border2);background:var(--bg2);color:var(--text);cursor:pointer"
          onmouseover="this.style.background='var(--bg3)'" onmouseout="this.style.background='var(--bg2)'">
          <span style="width:26px;height:26px;border-radius:8px;background:rgba(124,106,247,.14);display:flex;align-items:center;justify-content:center;flex-shrink:0">${escapeHtml(opt.icon)}</span>
          <span style="flex:1;min-width:0;padding-right:${opt.depth * 12}px">
            <strong style="display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(opt.title)}</strong>
            <small style="display:block;color:var(--text3);font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px">${escapeHtml(opt.path)}</small>
          </span>
          <span style="color:var(--purple);font-size:15px">‹</span>
        </button>
        ${canMakeFolderHere ? `
        <button type="button" title="ساخت پوشهٔ جدید داخل «${escapeHtml(opt.title)}» و ${verb} به آن" onclick="_instrCreateFolderAndTransfer(${idArg})"
          style="flex-shrink:0;width:42px;border-radius:10px;border:1px dashed var(--border2);background:var(--bg2);color:var(--text2);cursor:pointer;font-size:16px"
          onmouseover="this.style.background='var(--bg3)';this.style.color='var(--text)'" onmouseout="this.style.background='var(--bg2)';this.style.color='var(--text2)'">📁+</button>` : ''}
      </div>`;
  }).join('');
  window._instrPendingTransfer = { ids: rootIds, mode: op };
  openModal(title, `
    <div style="display:grid;gap:12px">
      <div style="border:1px solid var(--border);background:linear-gradient(135deg,rgba(124,106,247,.12),rgba(62,207,142,.08));border-radius:12px;padding:12px">
        <div style="font-size:12px;color:var(--text2);margin-bottom:8px">${verb} ${fa(rootIds.length)} مورد انتخاب‌شده</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${selectedPreview}</div>
      </div>
      <div class="tp-desc" style="font-size:12px;color:var(--text3)">مقصد را انتخاب کن؛ نیازی نیست از قبل پوشه‌ای در آن ساخته شده باشد. پوشه‌ها همراه با تمام زیرپوشه‌ها و یادداشت‌های داخلشان ${op === 'copy' ? 'کپی می‌شوند' : 'منتقل می‌شوند'}. با دکمهٔ 📁+ هم می‌توانید همین‌جا یک پوشهٔ جدید بسازید و مستقیماً داخل آن ${verb} کنید.</div>
      <div style="position:relative">
        <input type="text" id="_instrTransferSearch" placeholder="🔍 جستجو بین پوشه‌ها و دسته‌بندی‌ها..." oninput="_instrFilterTransferOptions(this.value)"
          style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid var(--border2);background:var(--bg2);color:var(--text);font-size:13px;outline:none"
          onfocus="this.style.borderColor='var(--purple)'" onblur="this.style.borderColor='var(--border2)'">
      </div>
      <div id="_instrTransferOptionsWrap" style="max-height:min(420px,55vh);overflow:auto;padding-left:3px">
        ${optionsHtml || '<p style="font-size:12px;color:var(--text3);text-align:center;padding:18px 0;border:1px dashed var(--border2);border-radius:12px">مقصد معتبری برای این انتخاب وجود ندارد.</p>'}
        <p id="_instrTransferNoMatch" style="display:none;font-size:12px;color:var(--text3);text-align:center;padding:18px 0;border:1px dashed var(--border2);border-radius:12px">نتیجه‌ای یافت نشد.</p>
      </div>
    </div>`, [
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  setTimeout(() => { const s = document.getElementById('_instrTransferSearch'); if (s) s.focus(); }, 50);
}
function _instrFilterTransferOptions(query) {
  const q = (query || '').trim().toLowerCase();
  const wrap = document.getElementById('_instrTransferOptionsWrap');
  if (!wrap) return;
  const rows = wrap.querySelectorAll('._instrTransferOpt');
  let visibleCount = 0;
  rows.forEach(row => {
    const match = !q || (row.getAttribute('data-search') || '').includes(q);
    row.style.display = match ? '' : 'none';
    if (match) visibleCount++;
  });
  const noMatch = document.getElementById('_instrTransferNoMatch');
  if (noMatch) noMatch.style.display = (rows.length && !visibleCount) ? '' : 'none';
}
function _instrCreateFolderAndTransfer(parentId) {
  const pending = window._instrPendingTransfer;
  if (!pending) return;
  const pId = (parentId === null || parentId === undefined || parentId === 'null' || parentId === '') ? null : +parentId;
  if (pId == null) return; // ساخت پوشه در ریشهٔ مرکز دانش معنا ندارد
  if (!_teamCanCreateInstruction(pId)) { showToast('برای ساختن پوشه در این مقصد دسترسی نداری', 'error'); return; }
  const title = (window.prompt('نام پوشهٔ جدید:') || '').trim();
  if (!title) return;
  const now = new Date().toISOString();
  const folder = {
    id: _instrNextLocalId(),
    parent_id: pId,
    type: 'category',
    title,
    icon: '📁',
    color: '#7c6af7',
    created_at: now,
    updated_at: now,
  };
  if (!_db.instructions) _db.instructions = [];
  _db.instructions.push(folder);
  _instrConfirmTransfer(pending.mode, folder.id);
}
function _instrConfirmTransfer(mode, targetId) {
  const pending = window._instrPendingTransfer || {};
  const ids = _instrSelectedRootIds(pending.ids || [..._instrSelectedIds]);
  const op = mode || pending.mode || 'move';
  const items = ids.map(id => (_db.instructions || []).find(x => +x.id === +id)).filter(Boolean);
  if (!items.length) return;
  const dest = targetId == null ? null : +targetId;
  const invalid = items.some(item => !_teamCanInstructionNode(item.id) || !_teamCanCreateInstruction(dest) || !_instrCanPlaceInTarget(item, dest) || (dest && (+item.id === dest || _instrIsDescendantOf(dest, item.id))));
  if (invalid) { showToast('این مقصد برای مورد انتخاب‌شده مجاز نیست', 'error'); return; }
  if (op === 'copy') {
    items.forEach(item => _instrCloneSubtree(item.id, dest, true));
  } else {
    items.forEach(item => { item.parent_id = dest; item.updated_at = new Date().toISOString(); });
  }
  _save();
  closeModal();
  window._instrPendingTransfer = null;
  showToast(op === 'copy' ? 'کپی ساخته شد ✓' : 'منتقل شد ✓', 'success');
  _instrExitSelectMode();
  renderInstructions();
}
function _confirmBulkMove(targetId) {
  _instrConfirmTransfer('move', targetId);
}
function _instrLegacyBulkMove() {
  if (!_instrSelectedIds.size) return;
  const idSet = new Set(_instrSelectedIds);
  function isDescendantOfSelected(nodeId) {
    let cur = (_db.instructions || []).find(x => x.id === nodeId);
    while (cur && cur.parent_id) {
      if (idSet.has(+cur.parent_id)) return true;
      cur = (_db.instructions || []).find(x => x.id === +cur.parent_id);
    }
    return false;
  }
  const folders = (_db.instructions || []).filter(x => (x.type === 'category' || x.type === 'kcategory') && !idSet.has(x.id) && !isDescendantOfSelected(x.id));
  const optionsHtml = folders.map(f => `
    <div onclick="_confirmBulkMove(${f.id})" style="display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:8px;cursor:pointer;border:1px solid var(--border2);margin-bottom:6px" onmouseover="this.style.background='var(--bg3)'" onmouseout="this.style.background=''">
      <span>${escapeHtml(f.icon || '📁')}</span><span style="font-size:13px">${escapeHtml(f.title)}</span>
    </div>`).join('');
  openModal('📁 انتقال به پوشه', `
    <p style="font-size:12px;color:var(--text3);margin-bottom:10px">مقصد را برای ${fa(_instrSelectedIds.size)} مورد انتخاب‌شده مشخص کن.</p>
    <div style="max-height:320px;overflow-y:auto">
      <div onclick="_confirmBulkMove(null)" style="display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:8px;cursor:pointer;border:1px solid var(--border2);margin-bottom:6px" onmouseover="this.style.background='var(--bg3)'" onmouseout="this.style.background=''">
        <span>🏠</span><span style="font-size:13px">ریشه (مرکز دانش)</span>
      </div>
      ${optionsHtml || '<p style="font-size:12px;color:var(--text3);text-align:center;padding:10px 0">پوشه‌ی دیگری وجود ندارد</p>'}
    </div>`, [
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function _instrBulkLabel() {
  const colorOpts = ['#7c6af7','#3ecf8e','#f87171','#60a5fa','#fbbf24','#f472b6','#34d399','#a78bfa','#fb923c','#06b6d4'].map(c =>
    `<div onclick="_confirmBulkLabel('${c}')" style="width:36px;height:36px;border-radius:50%;background:${c};cursor:pointer;flex-shrink:0" onmouseover="this.style.outline='3px solid var(--text)'" onmouseout="this.style.outline='none'"></div>`
  ).join('');
  openModal('🏷 تغییر برچسب رنگی', `
    <p style="font-size:12px;color:var(--text3);margin-bottom:12px">رنگ جدید برای ${fa(_instrSelectedIds.size)} مورد انتخاب‌شده را انتخاب کن.</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap">${colorOpts}</div>`, [
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}
function _confirmBulkLabel(color) {
  const ids = [..._instrSelectedIds];
  ids.forEach(id => {
    const item = (_db.instructions || []).find(x => x.id === id);
    if (item && _teamCanInstructionNode(id)) { item.color = color; item.updated_at = new Date().toISOString(); }
  });
  _save();
  closeModal();
  showToast('برچسب تغییر کرد ✓', 'success');
  _instrExitSelectMode();
  renderInstructions();
}

function _instrBulkExport() {
  const ids = [..._instrSelectedIds];
  if (!ids.length) return;
  function collect(id) {
    const node = (_db.instructions || []).find(x => x.id === id);
    if (!node) return [];
    let list = [node];
    if (node.type === 'category' || node.type === 'kcategory') {
      (_db.instructions || []).filter(x => x.parent_id === node.id).forEach(c => { list = list.concat(collect(c.id)); });
    }
    return list;
  }
  let allNodes = [];
  ids.forEach(id => { allNodes = allNodes.concat(collect(id)); });
  const seen = new Set();
  allNodes = allNodes.filter(n => { if (seen.has(n.id)) return false; seen.add(n.id); return true; });

  let text = '';
  allNodes.forEach(n => {
    if (n.type === 'category' || n.type === 'kcategory') {
      text += `\n\n# ${n.icon || '📁'} ${n.title}\n`;
    } else {
      text += `\n\n## ${n.icon || '📝'} ${n.title}\n`;
      if (n.content) text += n.content + '\n';
      if (n.extra_note) text += '\n' + n.extra_note + '\n';
    }
  });
  const blob = new Blob([text.trim() || 'موردی برای خروجی وجود ندارد'], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'خروجی-مرکز-دانش.txt';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  showToast('خروجی گرفته شد ✓', 'success');
  _instrExitSelectMode();
}

async function _instrBulkDelete() {
  const ids = [..._instrSelectedIds];
  if (!ids.length) return;
  const n = ids.length;
  // از tpConfirm استفاده می‌کنیم (نه openModal): دیالوگ مستقل با z-index بالا و
  // safe-area پایین که دکمه‌هایش روی آیفون همیشه دیده می‌شوند. در openModal دکمه‌ها
  // داخل .modal (که transform دارد) position:fixed می‌شدند و روی iOS از دید خارج می‌شدند.
  const ok = await tpConfirm(
    `آیا از حذف ${fa(n)} مورد انتخاب‌شده مطمئن هستید؟\nپوشه‌های انتخاب‌شده همراه با تمام زیرشاخه‌هایشان حذف می‌شوند. این عملیات قابل بازگشت نیست.`,
    { title: '⚠️ تأیید حذف گروهی', danger: true, okText: '🗑️ بله، حذف شوند', cancelText: 'انصراف' }
  );
  if (ok === true) await _confirmBulkDelete();
}
async function _confirmBulkDelete() {
  const ids = [..._instrSelectedIds];
  closeModal();
  for (const id of ids) {
    if (!_teamCanInstructionNode(id)) continue;
    if (window.api && window.api.instructions) {
      await window.api.instructions.delete(id);
    } else {
      const ds = new Set();
      (function dc(x) { ds.add(x); (_db.instructions || []).filter(n => n.parent_id == x).forEach(n => dc(n.id)); })(id);
      _db.instructions = (_db.instructions || []).filter(n => !ds.has(n.id));
      try {
        if (!_db._deletedItems || typeof _db._deletedItems !== 'object' || Array.isArray(_db._deletedItems)) _db._deletedItems = {};
        const tomb = _db._deletedItems.instructions && typeof _db._deletedItems.instructions === 'object' && !Array.isArray(_db._deletedItems.instructions)
          ? _db._deletedItems.instructions
          : (_db._deletedItems.instructions = {});
        const stamp = new Date().toISOString();
        ds.forEach(delId => { if (delId != null && delId !== '') tomb[String(delId)] = tomb[String(delId)] || stamp; });
      } catch (e) {}
    }
  }
  _forceNextServerSync();
  _save();
  clearTimeout(window._serverSyncTimer);
  _syncToServer();
  showToast('موارد انتخاب‌شده حذف شدند', 'error');
  _instrExitSelectMode();
  renderInstructions();
}

function _instrTogglePin(id) {
  if (!_db.instructions) return;
  if (!_teamCanInstructionNode(id)) { showToast('به این مورد دسترسی نداری', 'error'); return; }
  const item = _db.instructions.find(x => x.id === +id);
  if (!item) return;
  item.pinned = !item.pinned;
  _save();
  showToast(item.pinned ? '📌 پین شد' : 'پین برداشته شد', 'success');
  renderInstructions();
}

/* ── Card action menu (edit/pin/delete, quick-add) — tap-to-reveal instead of hover ──
   On touch devices, :hover doesn't exist, so relying on it made the FIRST tap on a
   folder/note card only "reveal" these buttons instead of opening it (iOS's ghost-hover
   behavior) — a second tap was needed to actually navigate. The card's main onclick
   still fires immediately on tap; this "⋮" button is a separate, always-tappable
   target for the secondary actions, with its own stopPropagation. ── */
/* ریشهٔ «⋮ کار نمی‌کند» روی موبایل: ظرف دکمهٔ شناور «+» (‎.instr-fab-wrap‎) با منوی
   نامرئی‌اش یک کادر شفاف ۱۵۰×۲۴۰ پیکسلی در پایین-چپ صفحه می‌ساخت و همهٔ لمس‌ها را
   می‌بلعید؛ در چیدمان راست‌به‌چپ دکمه‌های ⋮ دقیقاً همان سمت چپ‌اند (رفع در app.css).
   اینجا هم ⋮ دیگر به onclick درون‌خطی (که از tp-inline-bind و window.event عبور می‌کرد)
   وابسته نیست: یک شنوندهٔ واحد در فاز capture روی document، قبل از onclick کارت اجرا می‌شود،
   جلوی باز شدن آیتم را می‌گیرد و منو را مستقیم با شناسهٔ آیتم می‌سازد. */
function _ifToggleActions(btn) {
  const card = btn && btn.closest ? btn.closest('._ifcard') : null;
  if (card) _ifOpenActionsMenu(card);
}
function _ifActionDefs(item) {
  const id = +item.id;
  return [
    { key: 'edit', label: '✏️ ویرایش', run: () => openEditInstruction(id) },
    { key: 'move', label: '📁 انتقال', run: () => _instrOpenTransferModal([id], 'move') },
    { key: 'copy', label: '📋 کپی', run: () => _instrOpenTransferModal([id], 'copy') },
    { key: 'pin', label: item.pinned ? '📌 حذف پین' : '📍 پین کردن', run: () => _instrTogglePin(id) },
    { key: 'delete', label: '🗑 حذف', danger: true, run: () => deleteInstruction(id) },
  ];
}
let _ifMenuOpen = false;
async function _ifOpenActionsMenu(card) {
  if (_ifMenuOpen || !card || !card.dataset.id) return;
  const item = (_db && _db.instructions || []).find(x => +x.id === +card.dataset.id);
  if (!item) return;
  const defs = _ifActionDefs(item);
  const titleEl = card.querySelector('._ifcard-title');
  _ifMenuOpen = true;
  let choice = null;
  try {
    choice = await _tpDialog({
      title: titleEl ? titleEl.textContent.trim() : (item.title || ''),
      message: '',
      buttons: defs.map(d => ({ label: d.label, value: d.key, danger: !!d.danger }))
        .concat([{ label: 'انصراف', value: 'cancel' }]),
      extraClass: 'tp-dialog-menu',
    });
  } finally { _ifMenuOpen = false; }
  const def = defs.find(d => d.key === choice);
  if (def) def.run();
}
if (!window._ifMoreBtnBound) {
  window._ifMoreBtnBound = true;
  document.addEventListener('click', function (e) {
    const btn = e.target && e.target.closest ? e.target.closest('._ifcard-more-btn') : null;
    if (!btn) return;
    // در حالت انتخاب چندتایی ⋮ مخفی است؛ کلیک را به handler انتخاب بسپار.
    if (typeof _instrSelectMode !== 'undefined' && _instrSelectMode) return;
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    _ifToggleActions(btn);
  }, true);
}

function _instrOpenFolder(id, icon, title) {
  if (!_teamCanInstructionNode(id)) { showToast('به این پوشه دسترسی نداری', 'error'); return; }
  const contentEl = document.querySelector('.content');
  if (contentEl && history.state && history.state.instrNav) {
    history.replaceState(Object.assign({}, history.state, {scrollTop: contentEl.scrollTop}), '');
  }
  _instrPath.push({id, icon, title});
  _instrParentId = id;
  _instrPushHistory();
  renderInstructions();
}

/* ── Jump to an arbitrary point in the folder path (breadcrumb / home button) ──
   Pushed as a new history entry too, so the hardware/gesture back button always
   steps back exactly one place the user has actually been — never closes the app. */
function _instrGoTo(parentId, path) {
  const contentEl = document.querySelector('.content');
  if (contentEl && history.state && history.state.instrNav) {
    history.replaceState(Object.assign({}, history.state, {scrollTop: contentEl.scrollTop}), '');
  }
  _instrParentId = parentId;
  _instrPath = path || [];
  _instrPushHistory();
  renderInstructions();
}

function _instrCrumbGo(el) {
  if (!el) return;
  const parentValue = el.dataset.instrParent;
  let path = [];
  try { path = JSON.parse(decodeURIComponent(el.dataset.instrPath || '%5B%5D')); } catch (e) {}
  _instrGoTo(parentValue === '' ? null : +parentValue, path);
}

function _instrPushHistory() {
  try {
    const state = {instrNav: true, parentId: _instrParentId, path: JSON.parse(JSON.stringify(_instrPath))};
    const hash = _instrParentId ? ('#instructions/' + _instrParentId) : '#instructions';
    history.pushState(state, '', hash);
  } catch (e) {}
}

/* ── Keep the knowledge-center topbar simple; folder navigation lives in-page. ── */
function _instrSetHeaderNav(inFolder, title) {
  const hb = document.getElementById('hamburger-btn');
  if (hb) {
    // tp-inline-bind.js already attached a click listener from the inline
    // onclick="toggleSidebar()". Assigning .onclick on top would fire twice
    // per tap (open+instant close) so the TOP hamburger looks dead on mobile.
    // Clone once to drop duplicate listeners, then keep exactly one binding.
    const fresh = hb.cloneNode(true);
    hb.replaceWith(fresh);
    fresh.dataset.role = 'menu';
    fresh.textContent = '☰';
    fresh.classList.remove('open');
    fresh.onclick = toggleSidebar;
    fresh.title = '';
  }
  const pt = document.getElementById('page-title');
  if (pt && currentPage === 'instructions') pt.textContent = 'مرکز دانش';
}

/* ── Hardware/gesture back button (Android back, browser back) drives the folder stack
   instead of closing the app, and restores scroll position where we left off ── */
if (!window._instrPopstateBound) {
  window._instrPopstateBound = true;
  window.addEventListener('popstate', _instrOnBack); // پیش از شنونده پوشه‌ها: ویرایشگر باز اولویت دارد
  window.addEventListener('popstate', function (e) {
    const st = e.state;
    if (st && st.instrNav) {
      _instrParentId = st.parentId;
      _instrPath = st.path || [];
    } else {
      _instrParentId = null;
      _instrPath = [];
    }
    if (typeof currentPage !== 'undefined' && currentPage === 'instructions') {
      renderInstructions().then(function () {
        if (st && typeof st.scrollTop === 'number') {
          const contentEl = document.querySelector('.content');
          if (contentEl) contentEl.scrollTop = st.scrollTop;
        }
      });
    }
  });
}

// ── Note detail (rich view) ───────────────────────────────────────────────
function openNoteDetail(id) {
  const numId = +id;
  const node = (_db.instructions||[]).find(n => n.id === numId);
  if (!node) { showToast('مورد پیدا نشد','error'); return; }
  if (!_teamCanInstructionNode(numId)) { showToast('به این مورد دسترسی نداری', 'error'); return; }

  const isFile = node.type === 'file';

  const stickers = node.stickers || [];
  const stickerBtns = ['⭐','🔥','💡','✅','❗','🚀','🎯','🔑','📌','💰','⚠️','🎉','🔒','💻','📱','🌟','🏆','🔔','💎','🎵']
    .map(s => `<button onclick="_toggleNoteSticker(${id},'${s}',this)"
      style="font-size:16px;width:32px;height:32px;border-radius:7px;border:1px solid ${stickers.includes(s)?'var(--accent)':'var(--border)'};background:${stickers.includes(s)?'rgba(124,106,247,.15)':'var(--bg3)'};cursor:pointer;transition:all .15s">${s}</button>`).join('');

  const isKey = node.importance === 'key';
  const dateStr = node.date_jalali ? `<div class="detail-row"><span class="detail-key">📅 تاریخ</span><span class="detail-val">${DateService.disp(node.date_jalali)}</span></div>` : '';
  const impStr = `<div class="detail-row"><span class="detail-key">اهمیت</span><span class="detail-val">${isKey?'<span style="color:var(--amber);font-weight:600">⭐ مهم و کلیدی</span>':'معمولی'}</span></div>`;
  const statusMap = { active:'در حال انجام', done:'انجام شده', paused:'متوقف' };
  const statusStr = `<div class="detail-row"><span class="detail-key">وضعیت</span><span class="detail-val">${statusMap[node.status||'active'] || 'در حال انجام'}</span></div>`;
  const authorStr = node.author ? `<div class="detail-row"><span class="detail-key">نویسنده</span><span class="detail-val">${escapeHtml(node.author)}</span></div>` : '';
  const tagsStr = _instrTagsHtml(node.tags||[]);

  openModal(`${escapeHtml(node.icon || (isFile ? '📎' : '📝'))} ${escapeHtml(node.title)}`, `
    <div id="note-sticker-display-${id}" style="font-size:20px;letter-spacing:3px;margin-bottom:${stickers.length?'8':'0'}px">${stickers.join(' ')}</div>
    ${isFile ? `<div class="detail-section">${_instrAttachSectionHtml(id, true)}</div>` : ''}
    <details class="detail-section" style="${isKey?'border-color:var(--amber);background:rgba(251,191,36,.04)':''}">
      <summary style="cursor:pointer;font-size:13px;font-weight:800;color:var(--text)">📅 تاریخ و اطلاعات ${isFile ? 'فایل' : 'یادداشت'}</summary>
      <div style="margin-top:10px">
      ${dateStr}${impStr}${statusStr}${authorStr}
      ${tagsStr ? `<div style="margin-top:10px">${tagsStr}</div>` : ''}
      </div>
    </details>
    ${(!isFile || node.content) ? `
    <div class="detail-section">
      <h3>${isFile ? '📄 توضیح' : '📄 محتوا'}</h3>
      <div style="margin-top:10px;font-size:13px;color:var(--text);line-height:1.9;white-space:pre-wrap">${renderRich(node.content, {interactive:true,noteId:numId,field:'content'}) || '<span style="color:var(--text3)">محتوایی ثبت نشده</span>'}</div>
    </div>` : ''}
    ${node.extra_note ? `
    <div class="detail-section">
      <h3>📎 یادداشت تکمیلی</h3>
      <div style="margin-top:10px;font-size:13px;color:var(--text);line-height:1.9;white-space:pre-wrap">${renderRich(node.extra_note, {interactive:true,noteId:numId,field:'extra_note'})}</div>
    </div>` : ''}
    ${isFile ? '' : `<div class="detail-section">
      ${_instrAttachSectionHtml(id)}
    </div>`}
    <details class="detail-section">
      <summary style="cursor:pointer;font-size:13px;font-weight:800;color:var(--text)">🏷 استیکر${stickers.length ? ` (${fa(stickers.length)})` : ''}</summary>
      <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:10px">${stickerBtns}</div>
    </details>
  `, [
    { label: '✏️ ویرایش', cls: 'btn-primary', action: `closeModal();openEditInstruction(${id})`, style: 'min-width:0;padding:8px 16px;font-size:12.5px;box-shadow:none' },
    { label: '📋 کپی', cls: 'btn-ghost', action: `copyInstructionText(${id})`, style: 'min-width:0;padding:8px 16px;font-size:12.5px' },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
    { label: '🗑 حذف', cls: 'btn-danger', action: `closeModal();deleteInstruction(${id})`, style: 'margin-left:auto' },
  ]);
}

function copyInstructionText(id) {
  const node = (_db.instructions || []).find(function(item) { return +item.id === +id; });
  if (!node) { showToast('متن برای کپی پیدا نشد', 'error'); return; }
  const parts = [];
  if (node.title) parts.push('# ' + node.title.trim());
  if (node.content && node.content.trim()) parts.push(node.content.trim());
  if (node.extra_note && node.extra_note.trim()) {
    parts.push('یادداشت تکمیلی:\n' + node.extra_note.trim());
  }
  const text = parts.join('\n\n');
  if (!text) { showToast('متنی برای کپی وجود ندارد', 'error'); return; }
  copyToClipboard(text, 'متن و فرم کپی شد ✓');
}

async function _toggleNoteSticker(id, sticker, btn) {
  const node = (_db.instructions||[]).find(n => n.id === +id);
  if (!node) return;
  if (!node.stickers) node.stickers = [];
  const idx = node.stickers.indexOf(sticker);
  if (idx >= 0) {
    node.stickers.splice(idx, 1);
    btn.style.border = '1px solid var(--border)';
    btn.style.background = 'var(--bg3)';
  } else {
    node.stickers.push(sticker);
    btn.style.border = '1px solid var(--accent)';
    btn.style.background = 'rgba(124,106,247,.15)';
  }
  _save();
  const displayEl = document.getElementById('note-sticker-display-' + id);
  if (displayEl) displayEl.textContent = (node.stickers || []).join(' ');
}

// Icons for picker
const INSTR_ICONS = ['📝','📋','🔑','💼','🎯','💡','📌','🔒','🌐','📱','💰','🏆','⚙️','📊','🎨','📚','🔗','💻','🔔','📧','🗺️','🎪','🧩','🛡️','🚀','📁','⭐','🔥','🌟','✅'];

/* ── Progressive-disclosure helpers for the note/folder form ── */
function _toggleAdvanced(sectionId, btnId) {
  const el = document.getElementById(sectionId);
  const btn = document.getElementById(btnId);
  if (!el) return;
  const willShow = el.style.display === 'none';
  el.style.display = willShow ? 'block' : 'none';
  if (btn) btn.textContent = willShow
    ? 'تنظیمات کمتر ▴'
    : 'تنظیمات بیشتر (آیکون، رنگ، اهمیت، تاریخ، یادداشت تکمیلی) ▾';
}
function _setImportanceChip(inputId, value, btn) {
  const input = document.getElementById(inputId);
  if (input) input.value = value;
  const group = btn.parentElement;
  group.querySelectorAll('.imp-chip').forEach(function(b) {
    b.style.background = 'var(--bg3)';
    b.style.color = 'var(--text2)';
    b.style.borderColor = 'var(--border2)';
  });
  btn.style.background = value === 'key' ? 'rgba(251,191,36,.15)' : 'rgba(124,106,247,.15)';
  btn.style.color = value === 'key' ? 'var(--amber)' : 'var(--accent2)';
  btn.style.borderColor = value === 'key' ? 'var(--amber)' : 'var(--accent)';
}
function _impChipsHtml(inputId, selected) {
  const items = [['normal','○ معمولی'], ['key','⭐ مهم']];
  return `<input type="hidden" id="${inputId}" value="${selected}">
    <div style="display:flex;gap:6px">
      ${items.map(function(pair) {
        const val = pair[0], label = pair[1];
        const active = val === selected;
        const border = active ? (val==='key' ? 'var(--amber)' : 'var(--accent)') : 'var(--border2)';
        const bg = active ? (val==='key' ? 'rgba(251,191,36,.15)' : 'rgba(124,106,247,.15)') : 'var(--bg3)';
        const color = active ? (val==='key' ? 'var(--amber)' : 'var(--accent2)') : 'var(--text2)';
        return `<button type="button" class="imp-chip" onclick="_setImportanceChip('${inputId}','${val}',this)" style="padding:7px 14px;border-radius:20px;border:1px solid ${border};background:${bg};color:${color};font-size:12px;font-weight:600;cursor:pointer;font-family:var(--font)">${label}</button>`;
      }).join('')}
    </div>`;
}

/* ── Photos/files on notes and folders ── */
function _instrCoverHtml(item) {
  const cover = (item.attachments || []).find(a => a.thumb && String(a.type || '').startsWith('image/'));
  if (!cover) return '';
  return `<div class="_ifcard-cover"><img src="${cover.thumb}" alt=""></div>`;
}
function _instrPhotoBadge(item) {
  const n = (item.attachments || []).length;
  if (!n) return '';
  const imgs = (item.attachments || []).filter(a => String(a.type || '').startsWith('image/')).length;
  return `<span class="_instr-photo-badge" title="پیوست">${imgs ? '📷' : '📎'} ${fa(n)}</span>`;
}
// fold: در ویرایشگر یادداشت، تا پیوستی نیست فقط یک خط است؛ _refreshInstrAttachPreview با اولین پیوست بازش می‌کند
function _instrAttachSectionHtml(id, fileFirst, fold) {
  const saved = id != null && id !== '' && id !== 'null';
  const attachments = saved
    ? (((_db.instructions || []).find(n => +n.id === +id) || {}).attachments || [])
    : (window._pendingInstructionAttachments || []);
  const cameraAction = saved ? `_captureKnowledgeCamera(${+id})` : `_captureKnowledgeCamera(null)`;
  const fileAction = saved ? `_triggerAttach('instruction',${+id})` : `_pickInstructionFiles()`;
  const fileBtn = `<button type="button" class="btn ${fileFirst ? 'btn-primary' : 'btn-ghost'} btn-sm" onclick="${fileAction}">📎 فایل</button>`;
  const cameraBtn = `<button type="button" class="btn btn-ghost btn-sm" onclick="${cameraAction}">📸 عکس گرفتن</button>`;
  if (fold) return `
    <details class="detail-section instr-attach-section instr-attach-fold"${attachments.length ? ' open' : ''}>
      <summary>📷 عکس و فایل <span id="instr-attach-count" class="instr-attach-fold-count">${attachments.length ? fa(attachments.length) + ' پیوست' : ''}</span></summary>
      <div class="instr-attach-fold-hint">عکس را با Ctrl+V بچسبان یا فایل را بکش و همین‌جا رها کن — حداکثر ۱۰ مگابایت</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${cameraBtn}${fileBtn}</div>
      <div id="instr-attach-preview">
        ${attachments.length
          ? renderAttachmentsGrid(attachments, _instrAttachOnDelete(saved ? id : null))
          : '<p style="font-size:12px;color:var(--text3);margin:0">هنوز پیوستی اضافه نشده</p>'}
      </div>
    </details>`;
  return `
    <div class="form-group full instr-attach-section">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;flex-wrap:wrap">
        <div>
          <label class="form-label" style="margin:0">${fileFirst ? '📎 فایل' : '📷 عکس و فایل'}</label>
          <div style="font-size:10px;color:var(--text3);margin-top:3px">عنوان و توضیح لازم نیست — حداکثر ۱۰ مگابایت</div>
        </div>
        <span id="instr-attach-count" style="font-size:11px;color:var(--text3)">${attachments.length ? fa(attachments.length) + ' پیوست' : ''}</span>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
        ${fileFirst ? `${fileBtn}${cameraBtn}` : `${cameraBtn}${fileBtn}`}
      </div>
      <div id="instr-attach-preview">
        ${attachments.length
          ? renderAttachmentsGrid(attachments, _instrAttachOnDelete(saved ? id : null))
          : '<p style="font-size:12px;color:var(--text3);margin:0">هنوز پیوستی اضافه نشده</p>'}
      </div>
    </div>`;
}

// ── ویرایشگر یادداشت: پیش‌نویس، ذخیره خودکار و جلوگیری از بستن اشتباهی (۱۴۰۵/۱۰/۰۶) ──────────
// نوشته سه لایه محافظ دارد: پیش‌نویس روی همین دستگاه (۱.۵ ثانیه بعد از تایپ)، ذخیره خودکار یادداشت
// موجود (۳ ثانیه بعد از تایپ) و پرسش پیش از بستن. پیش‌نویس فقط بعد از ذخیره یا «رها کردن» پاک می‌شود.
const _INSTR_DRAFT_PREFIX = 'tp_instr_draft:';
const _INSTR_DRAFT_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
const _INSTR_DRAFT_DELAY = 1500;
const _INSTR_AUTOSAVE_DELAY = 3000;
// نام کادر در فرم ← نام فیلد یادداشت
const _INSTR_ED_FIELDS = { title: 'title', content: 'content', extra: 'extra_note', importance: 'importance', status: 'status', date: 'date_jalali', tags: 'tags', icon: 'icon', color: 'color' };
let _instrEd = null;
let _instrHistSkip = false;

function _instrWsKey() {
  const account = _sbUser?.id || 'local';
  return [account, _workspaceOwnerId() || account, _currentAccountId()].join('~');
}
// ref: شناسه یادداشت، یا «new:شناسه پوشه» برای یادداشت تازه
function _instrDraftKey(ref, ws = _instrWsKey()) { return _INSTR_DRAFT_PREFIX + ws + ':' + ref; }
function _instrNewRef(parentId, staffId) { return 'new:' + (staffId ? 'staff' + staffId + '-' : '') + (parentId || 'root'); }
function _instrDraftRead(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (!saved?.values) return null;
    if (Date.now() - Number(saved.at || 0) > _INSTR_DRAFT_MAX_AGE) { localStorage.removeItem(key); return null; }
    return saved;
  } catch (_) { return null; }
}
function _instrDraftWrite(key, draft) {
  try { localStorage.setItem(key, JSON.stringify(draft)); return true; } catch (_) { return false; }
}
function _instrDraftRemove(key) { try { localStorage.removeItem(key); } catch (_) {} }
// یادداشت سریع پوشه ثابت ندارد؛ تازه‌ترین پیش‌نویس سریعِ همین میزکار پیدا می‌شود.
function _instrFindQuickDraft() {
  const start = _instrDraftKey('new:');
  let found = null;
  try {
    Object.keys(localStorage).filter(key => key.startsWith(start)).forEach(key => {
      const draft = _instrDraftRead(key);
      if (draft?.quick && (!found || draft.at > found.draft.at)) found = { key, draft };
    });
  } catch (_) {}
  return found;
}

// متن بدون نشانه‌های Markdown، برای کپی، عنوان کار و شمارش کلمه‌ها
function _instrPlainText(text) {
  return String(text || '').replace(/\r/g, '')
    .replace(/\{\{c:#[0-9a-fA-F]{3,8}\}\}|\{\{\/c\}\}|\{\{field\}\}\s*/g, '')
    .replace(/^```.*$/gm, '').replace(/`([^`\n]+)`/g, '$1')
    .replace(/!\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)/g, '$1 $2')
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => label === url ? url : `${label} (${url})`)
    .replace(/^(\s*)(?:[-+*]\s+)?\[ \][ \t]*/gm, '$1☐ ').replace(/^(\s*)(?:[-+*]\s+)?\[[xX]\][ \t]*/gm, '$1☑ ')
    .replace(/^\s*#{1,6}\s+/gm, '').replace(/^\s*>\s?/gm, '').replace(/^(\s*)[-+]\s+/gm, '$1• ')
    .replace(/<\/?u>/g, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/==(.+?)==/g, '$1').replace(/~~(.+?)~~/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
    .replace(/\n{3,}/g, '\n\n').trim();
}
function _instrPlainLines(text) {
  return _instrPlainText(text).split('\n').map(line => line.replace(/^\s*(?:[☐☑•]|[0-9۰-۹]+[.)])\s*/, '').trim()).filter(Boolean);
}
function _instrTitleFromText(text) {
  const line = _instrPlainLines(text)[0] || '';
  return line.length > 60 ? line.slice(0, 60).trim() + '…' : line;
}
function _instrTextCount(text) {
  const plain = _instrPlainText(text);
  return { words: plain ? plain.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).length : 0, chars: plain.length };
}

function _instrEdTopHtml() { return '<div class="note-ed-top"><div id="note-ed-draft"></div></div>'; }
// یک ردیف: ابزارهای پرکاربرد + دو دکمه بازشو (نشان‌ها 😊 و بقیه ابزارها ⋯).
// بازشوها بیرون از ردیف‌اند تا در گوشی، اسکرول افقی ردیف آن‌ها را نبُرد.
const _INSTR_EMOJIS = ['⭐', '📌', '✅', '🔥', '⚠️', '❗', '💡', '👍', '❤️', '🎯', '📞', '💰'];
function _instrEdToolsHtml(contentId) {
  const format = (title, label, call) => `<button type="button" class="rt-btn" title="${title}" aria-label="${title}" onclick="${call}">${label}</button>`;
  return `<div class="note-ed-bar">
    <div class="note-ed-tools" role="toolbar" aria-label="ابزارهای یادداشت">
      <div class="note-ed-scroll">
        <button type="button" class="note-ed-tool" data-ned="check" title="افزودن ردیف چک‌لیست">☐ چک‌لیست</button>
        <button type="button" class="note-ed-tool" data-ned="heading" title="خط فعلی تیتر شود یا از تیتر دربیاید">تیتر</button>
        <button type="button" class="note-ed-tool" data-ned="bullet" title="خط فعلی یا خط‌های انتخاب‌شده فهرست شوند">• فهرست</button>
        <button type="button" class="note-ed-tool note-ed-ai-btn" data-ned="tidy" data-ai-text${_aiTextHidden()} title="ویراستاری با هوش مصنوعی؛ همه متن یا فقط بخشی که انتخاب کرده‌ای. اول نتیجه را می‌بینی">✨ مرتب‌سازی</button>
        <button type="button" class="note-ed-tool" data-ned="todo" title="از متن انتخاب‌شده، خط فعلی یا عنوان یک کار بساز">✅ ارسال به کارها</button>
        <button type="button" class="note-ed-tool note-ed-icon" data-ned="preview" title="پیش‌نمایش Markdown" aria-label="پیش‌نمایش Markdown">👁️</button>
      </div>
      <button type="button" class="note-ed-tool note-ed-icon" data-ned="pop" data-pop="emoji" title="افزودن نشان" aria-label="افزودن نشان" aria-expanded="false">😊</button>
      <button type="button" class="note-ed-tool note-ed-icon" data-ned="pop" data-pop="more" title="ابزارهای بیشتر" aria-label="ابزارهای بیشتر" aria-expanded="false">⋯</button>
    </div>
    <div class="note-ed-pop note-ed-emojis" id="note-ed-pop-emoji" hidden>
      ${_INSTR_EMOJIS.map(emoji => `<button type="button" class="rt-btn" data-ned="emoji" data-emoji="${emoji}">${emoji}</button>`).join('')}
    </div>
    <div class="note-ed-pop" id="note-ed-pop-more" hidden>
      <div class="note-ed-format">
        <div class="rt-color-wrap">
          <button type="button" class="rt-color-btn" title="رنگ متن" onclick="_toggleColorPicker('${contentId}-cpicker')"><span style="font-size:10px;font-weight:700;line-height:1">A</span><span class="rt-color-bar"></span></button>
          ${_buildColorPicker(contentId, contentId + '-cpicker')}
        </div>
        ${format('پررنگ', '<b>B</b>', `wrapSelection('${contentId}','**','**')`)}
        ${format('زیرخط', '<u>U</u>', `insertUnderline('${contentId}')`)}
        ${format('کج', '<i>I</i>', `wrapSelection('${contentId}','*','*')`)}
        ${format('هایلایت', '🖍️', `wrapSelection('${contentId}','==','==')`)}
        ${format('لیست شماره‌دار', '<span class="rt-list-icon">1.</span>', `insertNumberedItem('${contentId}')`)}
        ${format('درج لینک', '🔗', `insertLink('${contentId}')`)}
        ${format('خط افقی', '<span class="rt-hr-icon"></span>', `insertHorizontalLine('${contentId}')`)}
        ${format('جدول', '⊞', `insertTable('${contentId}')`)}
      </div>
      <button type="button" class="note-ed-item" data-ned="copy" title="کپی متن بدون نشانه‌ها">📋 کپی تمیز</button>
      <button type="button" class="note-ed-item" data-ned="print" title="چاپ یا ذخیره PDF">🖨️ چاپ / PDF</button>
    </div>
  </div>
  <div id="note-ed-ai" aria-live="polite"></div>`;
}
// کادر متن و نوار باریک پایینش (میکروفون در شروع، شمارنده در پایان) یک قاب‌اند؛ پس هیچ‌وقت روی نوشته نمی‌افتند.
function _instrEdBoxHtml(textareaHtml) {
  return `<div class="note-ed-box">${textareaHtml}
    <div class="note-ed-foot"><div class="note-ed-count" id="note-ed-count"></div></div>
  </div>`;
}

function _instrEdField(ed, name) { return ed.overlay.querySelector('#' + ed.prefix + name); }
function _instrEdValues(ed) {
  return Object.fromEntries(Object.keys(_INSTR_ED_FIELDS).map(name => [name, String(_instrEdField(ed, name)?.value ?? '')]));
}
function _instrEdFolder(ed) { return ed.overlay.querySelector('#instr-folder'); }
function _instrEdParent(ed) {
  const folder = _instrEdFolder(ed);
  return folder ? (+folder.value || null) : ed.parentId;
}
function _instrEdChanged(ed) {
  const now = _instrEdValues(ed);
  return Object.fromEntries(Object.entries(now).filter(([name, value]) => value !== ed.base[name]));
}
function _instrEdDirty(ed) {
  return Object.keys(_instrEdChanged(ed)).length > 0 || (ed.id == null && (!!ed.attaching || (window._pendingInstructionAttachments || []).length > 0));
}
function _instrNodeValue(node, name) {
  const value = node?.[_INSTR_ED_FIELDS[name]];
  if (name === 'tags') return (Array.isArray(value) ? value : []).join('،');
  return String(value || ({ importance: 'normal', status: 'active' })[name] || '');
}
function _instrEdPatch(changed) {
  return Object.fromEntries(Object.entries(changed).map(([name, value]) =>
    [_INSTR_ED_FIELDS[name], name === 'tags' ? _parseTags(value) : name === 'title' ? value.trim() : value]));
}
function _instrEdNode(ed) { return ed.id == null ? null : (_db.instructions || []).find(n => +n.id === +ed.id); }
// آیا همان بخش‌هایی که اینجا عوض شده، در این فاصله در دستگاه دیگری هم عوض شده؟
function _instrEdConflict(ed) {
  if (ed.id == null) return '';
  const node = _instrEdNode(ed);
  if (!node) return 'gone';
  const changed = _instrEdChanged(ed);
  return Object.keys(changed).some(name => {
    const server = _instrNodeValue(node, name);
    return server !== ed.node[name] && server !== changed[name];
  }) ? 'changed' : '';
}
// بعد از ذخیره: چیزی که ذخیره شد مبنای تازه است؛ نوشته‌های بعد از آن هنوز «ذخیره‌نشده» می‌مانند.
function _instrEdMarkSaved(ed, values) {
  const node = _instrEdNode(ed);
  const known = ed.node || {};
  ed.node = Object.fromEntries(Object.keys(_INSTR_ED_FIELDS).map(name =>
    [name, name in known && values[name] === ed.base[name] ? known[name] : _instrNodeValue(node, name)]));
  ed.base = values;
  ed.savedOnce = true;
  _instrEdFlushDraft(ed);
  _instrEdWatchUnload(ed);
}

function _instrEdStatus(ed, text, tone = '') {
  const el = ed.overlay.querySelector('#note-ed-status');
  if (!el) return;
  el.textContent = text;
  el.className = 'note-ed-status' + (tone ? ' is-' + tone : '');
}
function _instrEdFlushDraft(ed) {
  clearTimeout(ed.draftTimer);
  if (ed.ws !== _instrWsKey()) return; // حساب یا میزکار عوض شده
  const forget = () => {
    if (!ed.draftKey) return;
    // پیش‌نویس قدیمی‌تری که هنوز درباره‌اش تصمیم گرفته نشده، نباید با این یکی پاک شود
    if (ed.found && ed.found.key === ed.draftKey) _instrDraftWrite(ed.draftKey, ed.found.draft);
    else _instrDraftRemove(ed.draftKey);
    ed.draftKey = null;
  };
  const values = _instrEdChanged(ed);
  if (!Object.keys(values).length) { forget(); return; }
  const parentId = _instrEdParent(ed);
  const key = _instrDraftKey(ed.id != null ? ed.id : _instrNewRef(parentId, ed.staffId), ed.ws);
  if (ed.draftKey && ed.draftKey !== key) forget();
  const older = ed.found && ed.found.key === key ? ed.found.draft : undefined;
  if (_instrDraftWrite(key, { at: Date.now(), values, parentId, quick: ed.quick || undefined, older })) {
    ed.draftKey = key;
    if (ed.id == null) _instrEdStatus(ed, 'پیش‌نویس روی این دستگاه ماند ✓', 'ok');
  } else _instrEdStatus(ed, 'حافظه دستگاه پر است؛ همین حالا ذخیره کن', 'warn');
}
const _instrBeforeUnload = e => {
  const ed = _instrEd;
  if (!ed || !(ed.parked || ed.overlay.isConnected) || !_instrEdDirty(ed)) return;
  _instrEdFlushDraft(ed);
  e.preventDefault();
  e.returnValue = '';
};
function _instrEdWatchUnload(ed) {
  const on = !!ed && _instrEdDirty(ed);
  if (on === !!window._instrUnloadOn) return;
  window._instrUnloadOn = on;
  window[on ? 'addEventListener' : 'removeEventListener']('beforeunload', _instrBeforeUnload);
}
function _instrEdCount(ed) {
  const el = ed.overlay.querySelector('#note-ed-count');
  if (!el) return;
  const { words, chars } = _instrTextCount(_instrEdField(ed, 'content')?.value);
  el.textContent = `${fa(words)} کلمه · ${fa(chars)} کاراکتر`;
}
function _instrEdTouched(ed) {
  if (ed !== _instrEd) return;
  const sig = JSON.stringify([_instrEdValues(ed), _instrEdParent(ed)]);
  _instrEdWatchUnload(ed); // پیوست تازه هم «ذخیره‌نشده» است
  if (sig === ed.sig) return;
  ed.sig = sig;
  _instrEdCount(ed);
  if (_instrEdDirty(ed)) _instrEdStatus(ed, ''); // «ذخیره شد ✓» قبلی دیگر درست نیست
  clearTimeout(ed.draftTimer);
  ed.draftTimer = setTimeout(() => _instrEdFlushDraft(ed), _INSTR_DRAFT_DELAY);
  _instrEdPlanAutoSave(ed);
}
function _instrValidateJalaliDate(raw) {
  const s = String(raw || '').trim()
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  if (!s) return true;
  const m = s.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < 1300 || y > 1500 || mo < 1 || mo > 12 || d < 1) return false;
  const maxDay = typeof _jalaliDaysInMonth === 'function'
    ? _jalaliDaysInMonth(y, mo)
    : (mo <= 6 ? 31 : mo <= 11 ? 30 : ([1, 5, 9, 13, 17, 22, 26, 30].includes(((y % 33) + 33) % 33) ? 30 : 29));
  return d <= maxDay;
}
function _instrEdPlanAutoSave(ed) {
  clearTimeout(ed.saveTimer);
  if (ed.id == null || ed.suspendAutoSave || !_instrEdDirty(ed)) return;
  ed.saveTimer = setTimeout(() => { void _instrEdAutoSave(ed); }, _INSTR_AUTOSAVE_DELAY);
}
// فقط بخش‌های عوض‌شده ذخیره می‌شود و کادر متن دست نمی‌خورد؛ پس فوکوس و مکان‌نما سر جایش می‌ماند.
// ذخیره از همان مسیر معمول (instructions.update ← updated_at و صف ارسال و _save) می‌گذرد.
async function _instrEdAutoSave(ed) {
  const ready = () => ed === _instrEd && !ed.parked && !ed.asking && !ed.suspendAutoSave && ed.id != null && ed.ws === _instrWsKey()
    && !window._instrSaveInProgress && _instrEdDirty(ed);
  if (!ready()) return;
  const vals0 = _instrEdValues(ed);
  if (!vals0.title.trim()) { _instrEdStatus(ed, 'عنوان خالی است؛ هنوز ذخیره نشده', 'warn'); return; }
  if (!_instrValidateJalaliDate(vals0.date)) { _instrEdStatus(ed, 'تاریخ معتبر نیست؛ هنوز ذخیره نشده', 'warn'); return; }
  const conflict = () => {
    const kind = _instrEdConflict(ed);
    if (kind) _instrEdStatus(ed, kind === 'gone' ? 'این یادداشت جای دیگری حذف شده؛ برای نگه داشتن، «ذخیره» را بزن' : 'در دستگاه دیگری هم عوض شده؛ برای انتخاب، «ذخیره» را بزن', 'warn');
    return !!kind;
  };
  if (conflict()) return;
  _instrEdStatus(ed, 'در حال ذخیره…');
  await new Promise(resolve => setTimeout(resolve, 30)); // تا نوشته بالا دیده شود
  if (!ready() || conflict()) return;
  const values = _instrEdValues(ed);
  let res = null;
  try { res = await window.api.instructions.update({ id: ed.id, ..._instrEdPatch(_instrEdChanged(ed)) }); } catch (_) {}
  if (!res || res.ok === false) { _instrEdStatus(ed, (res && res.error) || 'ذخیره نشد؛ پیش‌نویس روی دستگاه هست', 'warn'); return; }
  _instrEdMarkSaved(ed, values);
  _instrEdStatus(ed, 'ذخیره شد ✓', 'ok');
}

// نوار «پیش‌نویس پیدا شد»
function _instrEdDraftBar(ed) {
  const box = ed.overlay.querySelector('#note-ed-draft');
  if (!box) return;
  const draft = ed.found?.draft;
  if (!draft) { box.innerHTML = ''; return; }
  const peek = _instrPlainText(draft.values.content || draft.values.title || draft.values.extra || '').replace(/\s+/g, ' ').slice(0, 70);
  const node = _instrEdNode(ed);
  const stale = node && new Date(node.updated_at || 0).getTime() > draft.at;
  box.innerHTML = `<div class="note-ed-draft" role="status">
    <div class="note-ed-draft-text"><b>پیش‌نویس ذخیره‌نشده از ${escapeHtml(_relTime(new Date(draft.at).toISOString()))} پیدا شد</b>
      ${stale ? '<span>خود یادداشت بعد از این پیش‌نویس تغییر کرده است.</span>' : ''}
      ${peek ? `<span data-no-i18n>«${escapeHtml(peek)}»</span>` : ''}</div>
    <div class="note-ed-draft-btns">
      <button type="button" class="btn btn-primary btn-sm" data-ned="restore">بازیابی پیش‌نویس</button>
      <button type="button" class="btn btn-ghost btn-sm" data-ned="drop">حذف پیش‌نویس</button>
    </div></div>`;
}
function _instrEdApply(ed, draft) {
  const folder = _instrEdFolder(ed);
  if (folder && [...folder.options].some(option => option.value === String(draft.parentId))) folder.value = String(draft.parentId);
  Object.entries(draft.values).forEach(([name, value]) => {
    const field = _instrEdField(ed, name);
    if (!field || field.value === value) return;
    field.value = value;
    if (name === 'importance') field.parentElement?.querySelectorAll('.imp-chip')[value === 'key' ? 1 : 0]?.click();
  });
}
function _instrEdResolveDraft(ed, restore) {
  const found = ed.found;
  if (!found) return;
  const older = found.draft.older || null;
  if (restore) {
    // نوشته‌ای که همین حالا در فرم است گم نمی‌شود؛ خودش پیش‌نویس بعدی نوار می‌شود
    const mine = _instrEdChanged(ed);
    const parentId = _instrEdParent(ed);
    Object.keys(mine).forEach(name => { const field = _instrEdField(ed, name); if (field) field.value = ed.base[name]; });
    _instrEdApply(ed, found.draft);
    const next = Object.keys(mine).length ? { at: Date.now(), values: mine, parentId, quick: ed.quick || undefined, older: older || undefined } : older;
    ed.found = next && { key: found.key, draft: next };
  } else ed.found = older && { key: found.key, draft: older };
  if (found.key !== ed.draftKey) {
    if (ed.found) _instrDraftWrite(found.key, ed.found.draft); else _instrDraftRemove(found.key);
  }
  _instrEdFlushDraft(ed);
  _instrEdDraftBar(ed);
  _instrEdTouched(ed);
  if (restore) _instrEdField(ed, 'content')?.focus();
}

// بعد از باز شدن فرم صدا زده می‌شود. prefix: ‎instr-‎ برای تازه و ‎ei-‎ برای ویرایش
function _instrEdStart({ id = null, prefix, parentId = null, quick = false, staffId = null }) {
  const overlay = document.getElementById('modal-overlay');
  const content = overlay?.querySelector('#' + prefix + 'content');
  if (!content) return;
  const ed = _instrEd = { id, prefix, parentId, quick, staffId, overlay, ws: _instrWsKey(), found: null, draftKey: null, last: null };
  ed.base = _instrEdValues(ed);
  if (id != null) ed.node = Object.fromEntries(Object.keys(_INSTR_ED_FIELDS).map(name => [name, _instrNodeValue(_instrEdNode(ed), name)]));
  ed.sig = JSON.stringify([ed.base, _instrEdParent(ed)]);

  const status = document.createElement('span');
  status.id = 'note-ed-status';
  status.className = 'note-ed-status';
  status.setAttribute('role', 'status');
  overlay.querySelector('.modal-header-start')?.insertAdjacentElement('afterend', status);
  overlay.querySelector('.modal-close')?.insertAdjacentHTML('beforebegin',
    '<button type="button" class="note-ed-full-btn" data-ned="full" aria-pressed="false"></button>');
  _instrEdFull(ed, false);

  const key = _instrDraftKey(id != null ? id : _instrNewRef(_instrEdParent(ed), staffId), ed.ws);
  let found = _instrDraftRead(key);
  found = found && { key, draft: found };
  if (quick) {
    const other = _instrFindQuickDraft();
    if (other && (!found || other.draft.at > found.draft.at)) found = other;
  }
  if (found && Object.entries(found.draft.values).every(([name, value]) => value === ed.base[name])) { _instrDraftRemove(found.key); found = null; }
  ed.found = found;
  _instrEdDraftBar(ed);
  _instrEdCount(ed);

  // میکروفون موجود برنامه، پایین کادر و در سمت شروع (در فارسی: راست) می‌نشیند
  const foot = overlay.querySelector('.note-ed-foot');
  if (foot && typeof _attachVoiceButton === 'function') {
    content.setAttribute('data-voice', '');
    _attachVoiceButton(content);
    const mic = content.parentElement.querySelector('.voice-mic-btn');
    const label = content.parentElement.querySelector('.voice-status-label');
    if (mic) {
      // کسی که هنوز در متن نرفته، انتظار دارد صدا آخر یادداشت نوشته شود
      mic.addEventListener('click', () => _instrEdCaret(ed), true);
      foot.prepend(mic);
      if (label) mic.after(label);
    }
  }

  ['input', 'change'].forEach(type => overlay.addEventListener(type, () => _instrEdTouched(ed)));
  overlay.addEventListener('focusin', e => {
    if ([_instrEdField(ed, 'title'), content, _instrEdField(ed, 'extra')].includes(e.target)) ed.last = e.target;
    if (e.target === content) ed.inContent = true;
  });
  const isText = el => el === content || (!!el && el === _instrEdField(ed, 'extra'));
  overlay.addEventListener('keydown', e => {
    if (!isText(e.target)) return;
    ed.softKey = e.key === 'Unidentified' || e.keyCode === 229; // بعضی کیبوردهای گوشی نام کلید را نمی‌گویند
    if (e.key === 'Enter' && !e.isComposing && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && _instrEdEnter(e.target)) e.preventDefault();
  });
  overlay.addEventListener('beforeinput', e => {
    if (ed.softKey && isText(e.target) && ['insertLineBreak', 'insertParagraph'].includes(e.inputType) && _instrEdEnter(e.target)) e.preventDefault();
  });
  _instrEdBindFiles(ed);
  // دکمه‌های ابزار نباید انتخاب متن و مکان‌نما را از کادر بگیرند
  overlay.addEventListener('mousedown', e => {
    ed.downOutside = e.target === overlay;
    if (e.target.closest('.note-ed-bar')) e.preventDefault();
  });
  overlay.addEventListener('click', e => {
    const own = e.target.closest('[data-ned]');
    if (!e.target.closest('.note-ed-bar')) _instrEdPop(ed, null);
    const leave = e.target.closest('.modal-close, .modal-actions .btn-ghost');
    const outside = e.target === overlay && ed.downOutside && _instrEdDirty(ed);
    if (own || leave || outside) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (own) _instrEdTool(ed, own.dataset.ned, own);
      else void _instrEdRequestClose();
      return;
    }
    setTimeout(() => _instrEdTouched(ed), 0); // آیکون، رنگ و اهمیت رویداد input ندارند
  }, true);

  if (!history.state?.tpNoteEditor) _instrHistPush();
  if (!window._instrEdBound) {
    window._instrEdBound = true;
    const keep = () => { if (_instrEd && !_instrEd.asking) _instrEdFlushDraft(_instrEd); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); });
    window.addEventListener('pagehide', keep);
    document.addEventListener('keydown', e => {
      const open = _instrEd;
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || !open || open.parked || !open.overlay.isConnected) return;
      if (document.querySelector('#focus-mode-overlay, .tp-dialog-overlay')) return;
      if (typeof activeDatePicker !== 'undefined' && activeDatePicker) return;
      e.preventDefault();
      if (!_instrEdStepBack(open)) void _instrEdRequestClose();
    });
  }
}

// Esc و دکمه برگشت، پیش از بستن یادداشت: اول منوی باز، بعد پیشنهاد مرتب‌سازی، بعد تمام‌صفحه
function _instrEdStepBack(ed) {
  if (ed.pop) _instrEdPop(ed, null);
  else if (ed.tidy) _instrEdTidyEnd(ed);
  else if (ed.full) _instrEdFull(ed, false);
  else return false;
  return true;
}
async function _instrEdRequestClose() {
  const ed = _instrEd;
  if (!ed || ed.asking || ed.parked) return;
  if (!_instrEdDirty(ed)) { _instrEdClose(ed); return; }
  if (window._instrSaveInProgress) { showToast('در حال ذخیره است؛ چند لحظه صبر کن', 'info'); return; }
  _instrEdFlushDraft(ed);
  ed.asking = true;
  const choice = await _tpDialog({
    title: 'تغییرات ذخیره نشده‌اند',
    message: 'نوشته‌ات هنوز ذخیره نشده. چه کار کنیم؟',
    buttons: [{ label: 'ذخیره و بستن', value: 'save', primary: true }, { label: 'ادامه نوشتن', value: 'cancel' }, { label: 'رها کردن تغییرات', value: 'discard', danger: true }],
    extraClass: 'note-ed-leave',
  });
  ed.asking = false;
  if (ed !== _instrEd) return;
  if (choice === 'save') ed.overlay.querySelector('.modal-actions .btn-primary')?.click();
  else if (choice === 'discard') {
    ed.base = _instrEdValues(ed);
    if (ed.id == null) window._pendingInstructionAttachments = [];
    _instrEdFlushDraft(ed);
    _instrEdClose(ed);
  } else _instrEdPlanAutoSave(ed);
}
function _instrEdClose(ed) {
  closeModal();
  if (ed.savedOnce && currentPage === 'instructions') renderInstructions();
}
// از closeModal و openModal (app.js): پنجره یادداشت بسته یا با پنجره دیگری عوض می‌شود.
// اگر چیزی ذخیره‌نشده مانده یا «کار جدید» باز می‌شود، خود پنجره کنار گذاشته می‌شود و بعد برمی‌گردد.
function _instrEdLeaving(next) {
  const ed = _instrEd;
  if (!ed || ed.parked) return;
  const kind = String(next?.overlayClass || '');
  _instrEdFlushDraft(ed);
  if (typeof _voiceSessions !== 'undefined') {
    const content = _instrEdField(ed, 'content');
    const voice = _voiceSessions.get(content);
    if (voice) { try { voice.engine.stop(); } catch (_) {} }
  }
  if (next && !kind.includes('note-editor-modal') && ed.overlay.isConnected && (kind.includes('tp-new-todo') || _instrEdDirty(ed))) {
    ed.scroll = ed.overlay.querySelector('.modal-body')?.scrollTop || 0;
    ed.parked = true;
    ed.overlay.remove();
    return;
  }
  clearTimeout(ed.draftTimer);
  clearTimeout(ed.saveTimer);
  _instrEd = null;
  if (window._instrUnloadOn) { window._instrUnloadOn = false; window.removeEventListener('beforeunload', _instrBeforeUnload); }
  setTimeout(() => { // قدمی که برای دکمه برگشت گوشی اضافه شده بود
    if (_instrEd || !history.state?.tpNoteEditor) return;
    _instrHistSkip = true;
    history.back();
    setTimeout(() => { _instrHistSkip = false; }, 600);
  }, 0);
}
// بعد از بسته شدن پنجره‌ای که روی یادداشت باز شده بود
function _instrEdReturn() {
  if (!_instrEd?.parked) return;
  // «ذخیره و بعدی» ۱۵۰ میلی‌ثانیه بعد فرم کار بعدی را باز می‌کند
  setTimeout(() => {
    const ed = _instrEd;
    if (!ed?.parked || document.getElementById('modal-overlay')) return;
    ed.parked = false;
    document.getElementById('modals').appendChild(ed.overlay);
    if (typeof _lockModalPageScroll === 'function') _lockModalPageScroll();
    const body = ed.overlay.querySelector('.modal-body');
    if (body) body.scrollTop = ed.scroll || 0;
    if (window.innerWidth > 768) ed.last?.focus({ preventScroll: true });
    if (ed.suspendAutoSave && _instrEdDirty(ed)) {
      _instrEdStatus(ed, 'تغییرات ذخیره نشده — برای ثبت، «ذخیره» را بزن', 'warn');
    } else {
      _instrEdPlanAutoSave(ed);
    }
  }, 250);
}

// دکمه برگشت گوشی: یک قدم اضافه در تاریخچه می‌گذاریم تا «برگشت» اول به خود ویرایشگر برسد
function _instrHistPush() {
  try { history.pushState({ ...(history.state || {}), tpNoteEditor: 1 }, '', location.href); } catch (_) {}
}
function _instrOnBack(e) {
  if (_instrHistSkip) { _instrHistSkip = false; e.stopImmediatePropagation(); return; }
  const ed = _instrEd;
  if (!ed || !(ed.parked || ed.overlay.isConnected)) return;
  e.stopImmediatePropagation();
  const focusMode = document.getElementById('focus-mode-overlay');
  if (!ed.parked && !focusMode && !ed.asking && !ed.pop && !ed.tidy && !ed.full && !_instrEdDirty(ed)) { _instrEdClose(ed); return; }
  _instrHistPush();
  if (ed.parked) return;
  if (focusMode) focusMode.querySelector('.x-close')?.click();
  else if (!ed.asking && _instrEdStepBack(ed)) return;
  else void _instrEdRequestClose();
}

// کسی که هنوز در متن نرفته، انتظار دارد ابزار و صدا آخر یادداشت بنویسند، نه اول آن
function _instrEdCaret(ed) {
  const content = _instrEdField(ed, 'content');
  if (!ed.inContent && ed.last !== content) content.selectionStart = content.selectionEnd = content.value.length;
  return content;
}
// نوشتن در کادر طوری که Ctrl+Z هم کار کند؛ اگر مرورگر نپذیرفت، مستقیم
function _instrEdInsert(field, start, end, text) {
  field.focus();
  field.selectionStart = start;
  field.selectionEnd = end;
  let done = start === end && !text;
  if (!done) try { done = document.execCommand(text ? 'insertText' : 'delete', false, text); } catch (_) {}
  if (done) return;
  field.value = field.value.slice(0, start) + text + field.value.slice(end);
  field.selectionStart = field.selectionEnd = start + text.length;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

// ── ادامه خودکار چک‌لیست و فهرست با Enter ──
// خروجی: چه بخشی از متن با چه چیزی عوض شود؛ null یعنی Enter معمولی
function _instrListEnter(value, start, end = start) {
  if (start !== end) return null;
  const from = start ? value.lastIndexOf('\n', start - 1) + 1 : 0;
  const stop = value.indexOf('\n', start);
  const line = value.slice(from, stop < 0 ? value.length : stop);
  const found = line.match(/^([ \t]*)([☐☑•]|(?:[-+*] )?\[[ xX]\]|-)[ \t]+/);
  if (!found || start < from + found[0].length) return null;
  if (!line.slice(found[0].length).trim()) return { start: from, end: from + line.length, text: '' };
  const marker = found[2].replace('☑', '☐').replace(/\[[xX]\]/, '[ ]'); // ردیف تازه هنوز انجام نشده
  return { start, end: start, text: '\n' + found[1] + marker + ' ' };
}
function _instrEdEnter(field) {
  const change = _instrListEnter(field.value, field.selectionStart, field.selectionEnd);
  if (!change) return false;
  _instrEdInsert(field, change.start, change.end, change.text);
  return true;
}
// تیتر و فهرست روی خط فعلی یا خط‌های انتخاب‌شده؛ زدن دوباره، نشانه را برمی‌دارد
function _instrToggleLines(lines, kind) {
  const own = kind === 'heading' ? /^\s*#{1,6}\s+/ : /^\s*•\s+/;
  const any = /^\s*(?:#{1,6}\s+|(?:[-+*] )?\[[ xX]\]\s+|[☐☑•+*-]\s+)/;
  const filled = lines.filter(line => line.trim());
  const off = filled.length > 0 && filled.every(line => own.test(line));
  return lines.map(line => off ? line.replace(own, '')
    : line.trim() || lines.length === 1 ? (kind === 'heading' ? '# ' : '• ') + line.replace(any, '') : line);
}
function _instrEdLines(ed, kind) {
  const field = _instrEdCaret(ed);
  const { value, selectionStart, selectionEnd } = field;
  const start = selectionStart ? value.lastIndexOf('\n', selectionStart - 1) + 1 : 0;
  // انتخابی که تا اول خط بعد آمده، خود آن خط را نمی‌خواهد
  const last = selectionEnd > selectionStart && value[selectionEnd - 1] === '\n' ? selectionEnd - 1 : selectionEnd;
  const stop = value.indexOf('\n', last);
  const end = stop < 0 ? value.length : stop;
  const old = value.slice(start, end);
  const text = _instrToggleLines(old.split('\n'), kind).join('\n');
  _instrEdInsert(field, start, end, text);
  if (selectionStart === selectionEnd) field.selectionStart = field.selectionEnd = Math.max(start, selectionStart + text.length - old.length);
  else { field.selectionStart = start; field.selectionEnd = start + text.length; }
}

// ── منوهای بازشو، پیش‌نمایش و تمام‌صفحه ──
function _instrEdPop(ed, name) {
  if (!ed.pop && !name) return;
  ed.pop = name && name !== ed.pop ? name : null;
  ['emoji', 'more'].forEach(key => {
    const box = ed.overlay.querySelector('#note-ed-pop-' + key);
    if (box) box.hidden = key !== ed.pop;
    ed.overlay.querySelector(`[data-pop="${key}"]`)?.setAttribute('aria-expanded', String(key === ed.pop));
  });
}
function _instrEdPreview(ed, on) {
  if (!!ed.preview === on) return;
  ed.preview = on;
  _toggleRichPreview(ed.prefix + 'content', ed.overlay.querySelector('[data-ned="preview"]'));
}
// در تمام‌صفحه فهرست پیوست‌ها یک خط می‌ماند تا جای نوشتن را نگیرد؛ با زدن رویش باز می‌شود
function _instrEdFold(ed) {
  const fold = ed.overlay.querySelector('.instr-attach-fold');
  if (fold) fold.open = !ed.full && !!fold.querySelector('#instr-attach-count')?.textContent;
}
function _instrEdFull(ed, on) {
  ed.full = on;
  ed.overlay.classList?.toggle('note-ed-full', on);
  _instrEdFold(ed);
  const button = ed.overlay.querySelector('.note-ed-full-btn');
  if (!button) return;
  const label = on ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه';
  button.innerHTML = (on ? '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3v5H3M12 3v5h5M8 17v-5H3M12 17v-5h5"/></svg>'
    : '<span aria-hidden="true">⛶</span>') + `<span class="note-ed-full-label">${label}</span>`;
  button.title = label;
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-pressed', String(on));
}

// ── چسباندن و کشیدن عکس و فایل ──
// متنی که از ورد یا اکسل کپی شده عکس هم همراه دارد؛ آنجا خود متن مهم است.
function _instrClipFiles(data) {
  const files = Array.from(data?.files || []);
  if (!files.length) for (const item of Array.from(data?.items || [])) {
    const file = item.kind === 'file' ? item.getAsFile() : null;
    if (file) files.push(file);
  }
  const onlyImages = files.every(file => String(file.type || '').startsWith('image/'));
  return onlyImages && String(data?.getData?.('text/plain') || '').trim() ? [] : files;
}
function _instrEdBindFiles(ed) {
  const { overlay } = ed;
  const light = on => overlay.classList?.toggle('note-ed-drop', on);
  const hasFiles = e => Array.from(e.dataTransfer?.types || []).includes('Files');
  overlay.addEventListener('paste', e => {
    const files = _instrClipFiles(e.clipboardData);
    if (!files.length) return;
    e.preventDefault();
    void _instrEdAttach(ed, files);
  });
  overlay.addEventListener('dragover', e => {
    if (!hasFiles(e)) return;
    e.preventDefault(); // بدون این، مرورگر فایل را به‌جای برنامه باز می‌کند
    e.dataTransfer.dropEffect = 'copy';
    light(true);
  });
  overlay.addEventListener('dragleave', e => { if (!e.relatedTarget || !overlay.contains(e.relatedTarget)) light(false); });
  overlay.addEventListener('drop', e => {
    light(false);
    if (!hasFiles(e)) return;
    e.preventDefault();
    void _instrEdAttach(ed, Array.from(e.dataTransfer.files || []));
  });
}
// پشت سر هم انجام می‌شود تا دو عکس هم‌زمان جای هم را نگیرند. «ذخیره» منتظر ed.attaching می‌ماند.
function _instrEdAttach(ed, files) {
  if (!files.length) return Promise.resolve();
  const work = (ed.attaching || Promise.resolve()).then(() => _instrEdAttachNow(ed, files))
    .catch(() => showToast('پیوست اضافه نشد؛ دوباره امتحان کن', 'error'))
    .finally(() => { if (ed.attaching === work) ed.attaching = null; });
  ed.attaching = work;
  return work;
}
async function _instrEdAttachNow(ed, files) {
  const allowed = () => ed.id == null || (!!_instrEdNode(ed) && _teamCanInstructionNode(ed.id));
  if (!allowed()) { showToast('به این مورد دسترسی نداری', 'error'); return; }
  const added = await _appendUploadedAttachments([], files); // سقف ۱۰ مگابایت و پیامش همان‌جاست
  if (!added.length || ed.ws !== _instrWsKey()) return;
  if (ed.id == null) {
    if (ed !== _instrEd) return; // یادداشت تازه رها شده؛ عکسش نباید به یادداشت بعدی برود
    window._pendingInstructionAttachments = [...(window._pendingInstructionAttachments || []), ...added];
  } else {
    if (!allowed()) { showToast('این یادداشت دیگر در دسترس نیست', 'error'); return; }
    const node = _instrEdNode(ed);
    node.attachments = [...(node.attachments || []), ...added];
    await window.api.instructions.update({ id: ed.id }); // زمان و صف ارسال به دستگاه‌های دیگر
  }
  if (ed === _instrEd) {
    _refreshInstrAttachPreview(ed.id);
    _instrEdFold(ed);
    _instrEdWatchUnload(ed);
  }
  showToast(added.length > 1 ? `${fa(added.length)} پیوست به یادداشت اضافه شد ✓` : 'پیوست به یادداشت اضافه شد ✓', 'success');
}

// ── مرتب‌سازی هوشمند ──
// ed.tidy: پیشنهاد در راه یا آماده · ed.undo: متن قبلی بعد از جایگزینی. متن کاربر فقط با «جایگزین کن» عوض می‌شود.
const _INSTR_TIDY_MAX = 5000;
function _instrEdTidyHtml(ed) {
  const { tidy, undo } = ed;
  if (tidy?.step === 'busy') return `<div class="note-ed-ai"><span>✨ در حال مرتب‌سازی… معمولاً چند ثانیه طول می‌کشد.</span>
    <button type="button" class="btn btn-ghost btn-sm" data-ned="tidy-cancel">انصراف</button></div>`;
  if (tidy) {
    const warn = [
      tidy.missing.length ? `این‌ها در متن پیشنهادی نیست یا عوض شده: ${tidy.missing.map(item => `<bdi>${escapeHtml(fa(item))}</bdi>`).join('، ')}` : '',
      tidy.newNumbers ? 'عددی در پیشنهاد هست که در متن تو نبود.' : '',
      tidy.shorter ? 'پیشنهاد کوتاه‌تر از متن توست؛ ببین چیزی جا نیفتاده باشد.' : '',
    ].filter(Boolean);
    return `<div class="note-ed-ai is-ready">
      <div class="note-ed-ai-head"><b>✨ پیشنهاد مرتب‌سازی</b>${tidy.partial ? '<span><b>فقط برای خط‌های انتخاب‌شده؛ بقیه یادداشت دست نمی‌خورد.</b></span>' : ''}<span>متن خودت هنوز عوض نشده است.</span></div>
      ${warn.length ? `<div class="note-ed-ai-warn">⚠️ ${warn.join('<br>')}</div>` : ''}
      <div class="note-ed-ai-text" data-no-i18n tabindex="0">${renderRich(tidy.text)}</div>
      <div class="note-ed-draft-btns">
        <button type="button" class="btn btn-primary btn-sm" data-ned="tidy-apply">جایگزین کن</button>
        <button type="button" class="btn btn-ghost btn-sm" data-ned="tidy-cancel">انصراف</button>
      </div></div>`;
  }
  if (undo) return `<div class="note-ed-ai"><span>${undo.back ? 'متن قبلی‌ات برگشت.' : 'متن مرتب‌شده جایگزین شد.'}</span>
    <button type="button" class="btn btn-ghost btn-sm" data-ned="tidy-undo">${undo.back ? '↪ آوردن متن مرتب‌شده' : '↩ برگرداندن متن قبلی'}</button></div>`;
  return '';
}
function _instrEdTidyShow(ed) {
  const box = ed.overlay.querySelector('#note-ed-ai');
  if (box) box.innerHTML = _instrEdTidyHtml(ed);
}
function _instrEdTidyEnd(ed) { ed.tidy = null; _instrEdTidyShow(ed); }
function _instrEdSetContent(ed, text) {
  const content = _instrEdField(ed, 'content');
  content.value = text;
  content.dispatchEvent(new Event('input', { bubbles: true }));
}
// کدام بخش مرتب شود: خط‌های کامل انتخاب، بدون فاصله‌های دو سرش؛ بی‌انتخاب، همه متن.
// نصفه‌خط فرستاده نمی‌شود، چون تیتر و فهرست فقط اول خط معنی دارند.
function _instrTidyRange(value, from, to) {
  let start = 0, end = value.length;
  if (value.slice(from, to).trim()) {
    from += value.slice(from, to).search(/\S/);
    to = from + value.slice(from, to).trimEnd().length;
    start = from ? value.lastIndexOf('\n', from - 1) + 1 : 0;
    const stop = value.indexOf('\n', to);
    end = stop < 0 ? value.length : stop;
  }
  const text = value.slice(start, end);
  start += text.length - text.trimStart().length;
  end = Math.max(start, end - (text.length - text.trimEnd().length));
  return { start, end, partial: end - start < value.trim().length };
}
async function _instrEdTidy(ed) {
  const content = _instrEdField(ed, 'content');
  if (ed.tidy?.step === 'busy') return;
  const source = content.value;
  // انتخابی که از قبل مانده ولی کادرش دیگر فعال نیست، دیده نمی‌شود؛ پس حساب نیست
  const active = document.activeElement === content;
  const { start, end, partial } = _instrTidyRange(source, active ? content.selectionStart : 0, active ? content.selectionEnd : 0);
  const part = source.slice(start, end);
  if (_instrTextCount(part).words < 3) { showToast(partial ? 'چند کلمه بیشتر انتخاب کن' : 'اول چند کلمه در متن یادداشت بنویس', 'error'); return; }
  if (part.length > _INSTR_TIDY_MAX) {
    showToast(partial ? `بخش انتخاب‌شده بلند است؛ تا ${fa(_INSTR_TIDY_MAX)} کاراکتر انتخاب کن`
      : `یادداشت بلند است؛ بخشی از متن را (تا ${fa(_INSTR_TIDY_MAX)} کاراکتر) انتخاب کن و دوباره بزن`, 'error');
    return;
  }
  if (!(await _aiConsent()) || ed !== _instrEd || ed.tidy?.step === 'busy') return;
  const mine = ed.tidy = { step: 'busy', source, start, end, partial };
  _instrEdTidyShow(ed);
  let res = null, body = null;
  try {
    res = await _apiFetch('/api/ai/note-tidy', { method: 'POST', timeoutMs: 58000, body: JSON.stringify({ text: part }) });
    body = await res.json().catch(() => null);
  } catch (_) { /* پیام پایین */ }
  if (ed !== _instrEd || ed.tidy !== mine) return; // انصراف داده یا یادداشت بسته شده
  if (!res?.ok || !body?.text) {
    _instrEdTidyEnd(ed);
    showToast(_goalAiErrorText(body, res ? res.status : 503, 'متن را خودت مرتب کن'), 'error');
    return;
  }
  if (body.text === part) { _instrEdTidyEnd(ed); showToast('متن همین حالا هم مرتب است ✓', 'success'); return; }
  ed.tidy = { ...mine, step: 'ready', text: body.text, missing: body.missing || [], newNumbers: !!body.new_numbers, shorter: !!body.shorter };
  _instrEdTidyShow(ed);
}
function _instrEdTidyApply(ed) {
  const { tidy } = ed;
  if (tidy?.step !== 'ready') return;
  const current = _instrEdField(ed, 'content').value;
  if (current !== tidy.source) { showToast('متن در این فاصله عوض شد؛ «انصراف» را بزن و دوباره مرتب‌سازی کن', 'info'); return; }
  _instrEdPreview(ed, false);
  ed.undo = { text: current, back: false };
  _instrEdSetContent(ed, current.slice(0, tidy.start) + tidy.text + current.slice(tidy.end));
  _instrEdTidyEnd(ed);
}
// دو متن جایشان عوض می‌شود؛ پس چیزی که بعد از جایگزینی نوشته شده هم گم نمی‌شود.
function _instrEdTidyUndo(ed) {
  if (!ed.undo) return;
  _instrEdPreview(ed, false);
  const current = _instrEdField(ed, 'content').value;
  const { text, back } = ed.undo;
  ed.undo = { text: current, back: !back };
  _instrEdSetContent(ed, text);
  _instrEdTidyShow(ed);
}

function _instrEdTool(ed, action, button) {
  if (action === 'pop') { _instrEdPop(ed, button.dataset.pop); return; }
  _instrEdPop(ed, null);
  if (['check', 'heading', 'bullet', 'emoji'].includes(action)) _instrEdPreview(ed, false); // نوشتن در متنِ پنهان دیده نمی‌شود
  if (action === 'restore' || action === 'drop') _instrEdResolveDraft(ed, action === 'restore');
  else if (action === 'full') _instrEdFull(ed, !ed.full);
  else if (action === 'preview') _instrEdPreview(ed, !ed.preview);
  else if (action === 'heading' || action === 'bullet') _instrEdLines(ed, action);
  else if (action === 'emoji') { const content = _instrEdCaret(ed); _instrEdInsert(content, content.selectionStart, content.selectionEnd, button.dataset.emoji); }
  else if (action === 'tidy') void _instrEdTidy(ed);
  else if (action === 'tidy-apply') _instrEdTidyApply(ed);
  else if (action === 'tidy-cancel') _instrEdTidyEnd(ed);
  else if (action === 'tidy-undo') _instrEdTidyUndo(ed);
  else if (action === 'check') {
    const content = _instrEdCaret(ed);
    // ردیف تازه زیر خط فعلی می‌آید، نه وسط آن
    if (content.selectionStart === content.selectionEnd) {
      const end = content.value.indexOf('\n', content.selectionStart);
      content.selectionStart = content.selectionEnd = end < 0 ? content.value.length : end;
    }
    insertChecklistItem(content.id);
  } else if (action === 'todo') void _instrEdToTodo(ed);
  else if (action === 'copy') {
    const text = _instrShareText(_instrEdValues(ed));
    if (text) copyToClipboard(text, 'متن یادداشت کپی شد ✓'); else showToast('متنی برای کپی وجود ندارد', 'error');
  } else if (action === 'print') _instrPrint(_instrEdValues(ed));
}
// متن انتخاب‌شده ← خط زیر مکان‌نما ← عنوان ← خط اول متن
function _instrTodoText(field, values) {
  let text = '';
  if (field && field.tagName === 'TEXTAREA') {
    text = field.value.slice(field.selectionStart, field.selectionEnd);
    if (!text.trim()) {
      const start = field.value.lastIndexOf('\n', field.selectionStart - 1) + 1;
      const end = field.value.indexOf('\n', field.selectionStart);
      text = field.value.slice(start, end < 0 ? undefined : end);
    }
  }
  return _instrPlainLines(text).join('\n') || values.title.trim() || _instrPlainLines(values.content)[0] || '';
}
async function _instrEdToTodo(ed) {
  const text = _instrTodoText(ed.last, _instrEdValues(ed));
  if (!text) { showToast('اول عنوان یا متنی بنویس', 'error'); return; }
  // KN-03: هنگام ارسال به کارها، تغییرات ذخیره‌نشده یادداشت نباید خودکار روی سند اصلی ذخیره شوند.
  clearTimeout(ed.saveTimer);
  if (_instrEdDirty(ed)) ed.suspendAutoSave = true;
  await openAddTodo(); // openModal همین پنجره را کنار می‌گذارد و بعد از بستن فرم کار برمی‌گرداند
  const quick = document.getElementById('todo-quick');
  if (!quick) return;
  quick.value = quick.value.trim() ? quick.value.trimEnd() + '\n' + text : text;
  quick.dispatchEvent(new Event('input', { bubbles: true }));
  quick.focus();
  quick.selectionStart = quick.selectionEnd = quick.value.length;
}
function _instrShareText(values) {
  return [values.title.trim(), _instrPlainText(values.content), values.extra.trim() && 'یادداشت تکمیلی:\n' + _instrPlainText(values.extra)].filter(Boolean).join('\n\n');
}
function _instrPrintHtml(values) {
  const title = values.title.trim() || _instrTitleFromText(values.content) || 'یادداشت';
  return `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/fonts/vazirmatn.css"><title>${escapeHtml(title)}</title><style>
:root{--text:#1a1d2e;--text2:#4b5563;--text3:#6b7280;--bg2:#fff;--bg3:#f6f7f9;--border:#e5e7eb;--border2:#d1d5db;--accent:#6d5ae6;--accent2:#6d5ae6}
*{box-sizing:border-box}body{margin:0;padding:32px 36px;font-family:'Vazirmatn',Tahoma,sans-serif;font-size:14px;line-height:2;color:var(--text);background:#fff;overflow-wrap:anywhere}
h1.t{font-size:20px;line-height:1.6;margin:0 0 4px}.m{font-size:11px;color:var(--text3);margin-bottom:18px}h2.x{font-size:14px;margin:24px 0 6px}
label{min-height:0!important;padding:2px 0!important}img{max-width:100%}@media print{body{padding:0}}</style></head><body>
<h1 class="t">${escapeHtml(title)}</h1><div class="m">${escapeHtml(DateService.disp(values.date) || '')}</div>
<div>${renderRich(values.content)}</div>${values.extra.trim() ? `<h2 class="x">یادداشت تکمیلی</h2><div>${renderRich(values.extra)}</div>` : ''}</body></html>`;
}
function _instrPrint(values) {
  if (!_instrShareText(values)) { showToast('متنی برای چاپ وجود ندارد', 'error'); return; }
  const w = window.open('', '_blank', 'width=860,height=900');
  if (!w) { showToast('مرورگر جلوی پنجره چاپ را گرفت؛ اجازه پنجره بازشو را بده', 'error'); return; }
  w.document.write(_instrPrintHtml(values));
  w.document.close();
  // قانون امنیتی سایت اسکریپت داخل پنجره چاپ را نمی‌پذیرد؛ چاپ از همین‌جا شروع می‌شود
  const print = () => { try { w.focus(); w.print(); } catch (_) {} };
  Promise.race([w.document.fonts?.ready, new Promise(resolve => setTimeout(resolve, 1500))]).then(() => setTimeout(print, 300));
}

// ── یادداشت سریع ──
function _instrLastFolderKey() { return 'tp_instr_last_folder:' + _instrWsKey(); }
function _instrRememberFolder(id) { try { if (id) localStorage.setItem(_instrLastFolderKey(), String(id)); } catch (_) {} }
function _instrQuickFolders() {
  return (_db.instructions || []).filter(n => !n.staff_id && _instrIsContainerNode(n) && _teamCanCreateInstruction(n.id))
    .map(n => ({ id: +n.id, node: n, label: _instrTargetLabel(n.id) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fa'));
}
function _instrDefaultFolder(folders) {
  let last = 0;
  try { last = +localStorage.getItem(_instrLastFolderKey()) || 0; } catch (_) {}
  const pick = folders.find(f => f.id === last)
    || folders.find(f => f.node.kcat_key === 'personal')
    || folders.find(f => f.node.type === 'kcategory') || folders[0];
  return pick ? pick.id : null;
}
function openQuickInstruction() {
  const id = _instrDefaultFolder(_instrQuickFolders());
  if (id == null) { showToast('اول یک دسته‌بندی بساز', 'error'); return; }
  openAddInstruction(id, 'note', { quick: true });
}
function _instrFolderSelectHtml(selected) {
  return `<div class="form-group full note-ed-folder">
      <label class="form-label" for="instr-folder">مسیر ذخیره (دسته‌بندی / پوشه)</label>
      <select class="form-input" id="instr-folder">${_instrQuickFolders().map(f => `<option value="${f.id}" ${f.id === +selected ? 'selected' : ''}>${escapeHtml(f.label)}</option>`).join('')}</select>
    </div>`;
}

// ── صفحه اول: آمار دسته‌بندی‌ها و آخرین یادداشت‌ها ──
function _instrIsNote(n) { return !!n && !['category', 'kcategory', 'file'].includes(n.type); }
// برای هر دسته یا پوشه: تعداد همه زیرپوشه‌ها، یادداشت‌ها و فایل‌ها، و آخرین تغییر در کل زیرمجموعه
function _instrFolderStats(flat) {
  const children = new Map();
  flat.forEach(n => {
    const parent = n.parent_id ? +n.parent_id : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(n);
  });
  const stats = new Map();
  const visit = (node, trail) => {
    const id = +node.id;
    if (stats.has(id)) return stats.get(id);
    const own = { folders: 0, notes: 0, files: 0, last: new Date(node.updated_at || 0).getTime() || 0 };
    if (trail.has(id)) return own; // داده خراب: پوشه‌ای که داخل خودش است
    trail.add(id);
    (children.get(id) || []).forEach(child => {
      if (_instrIsContainerNode(child)) {
        const sub = visit(child, trail);
        own.folders += 1 + sub.folders;
        own.notes += sub.notes;
        own.files += sub.files;
        own.last = Math.max(own.last, sub.last);
      } else {
        own[child.type === 'file' ? 'files' : 'notes'] += 1;
        own.last = Math.max(own.last, new Date(child.updated_at || 0).getTime() || 0);
      }
    });
    trail.delete(id);
    stats.set(id, own);
    return own;
  };
  flat.filter(_instrIsContainerNode).forEach(node => visit(node, new Set()));
  return stats;
}
function _instrStatsHtml(stat) {
  if (!stat) return '';
  const parts = [
    stat.folders && `📁 ${fa(stat.folders)} پوشه`,
    stat.notes && `📝 ${fa(stat.notes)} یادداشت`,
    stat.files && `📎 ${fa(stat.files)} فایل`,
  ].filter(Boolean);
  if (!parts.length) parts.push('خالی');
  if (stat.last) parts.push(`✏️ ${_relTime(new Date(stat.last).toISOString())}`);
  return `<div class="instr-stats">${parts.map(part => `<span>${part}</span>`).join('')}</div>`;
}
function _instrRecentNotes(flat, limit = 5) {
  const time = n => new Date(n.updated_at || n.created_at || 0).getTime() || 0;
  return flat.filter(n => _instrIsNote(n) && time(n)).sort((a, b) => time(b) - time(a)).slice(0, limit);
}
function _instrRecentHtml(flat) {
  const notes = _instrRecentNotes(flat);
  if (!notes.length) return '';
  return `<section class="instr-latest" aria-label="آخرین یادداشت‌ها">
    <div class="instr-latest-title">⏱ آخرین یادداشت‌ها</div>
    <div class="instr-latest-row">${notes.map(n => {
      const where = _instrPathNodes(n.id).map(p => p.title).join(' / ');
      return `<button type="button" class="instr-latest-card" onclick="openNoteDetail(${+n.id})">
        <span class="instr-latest-name">${escapeHtml(n.icon || '📝')} ${escapeHtml(n.title || 'بدون عنوان')}</span>
        ${where ? `<span class="instr-latest-where">${escapeHtml(where)}</span>` : ''}
        <span class="instr-latest-time">${_relTime(n.updated_at || n.created_at)}</span>
      </button>`;
    }).join('')}</div>
  </section>`;
}

function openAddInstruction(parentId, type, opts = {}) {
  if (!window._openingStaffInstruction) _staffInstructionContext = null;
  if (!_teamCanCreateInstruction(parentId)) { showToast('برای ساختن مورد جدید در این پوشه دسترسی نداری', 'error'); return; }
  if (!type) type = 'note';
  const iconBtns = INSTR_ICONS.map(i =>
    `<button type="button" onclick="_tpPickInstrIcon('instr-icon','.icon-pick-btn',this,'${i}')" class="icon-pick-btn" style="width:34px;height:34px;font-size:16px;border-radius:8px;border:1px solid var(--border2);background:var(--bg3);cursor:pointer">${i}</button>`
  ).join('');
  const colorOpts = ['#7c6af7','#3ecf8e','#f87171','#60a5fa','#fbbf24','#f472b6','#34d399','#a78bfa','#fb923c','#06b6d4'].map(c =>
    `<div onclick="_tpPickInstrColor('instr-color','.color-pick-dot',this,'${c}')" class="color-pick-dot" style="width:22px;height:22px;border-radius:50%;background:${c};cursor:pointer;flex-shrink:0"></div>`
  ).join('');

  const isFile = type === 'file';
  const defaultIcon = type === 'kcategory' ? '🗂' : (type === 'category' ? '📁' : (type === 'checklist' ? '✅' : (isFile ? '📎' : '📝')));
  const pholder = type === 'kcategory' ? 'مثلاً: مالی، طراحی، منابع' : (type === 'category' ? 'مثلاً: پسوردها، ایده‌های کسب‌وکار' : (type === 'checklist' ? 'مثلاً: چک‌لیست شروع پروژه' : (isFile ? 'مثلاً: قرارداد، فاکتور، PDF جلسه' : 'مثلاً: نکاتی که امروز یاد گرفتم')));
  const modalTitle = type === 'kcategory' ? '🗂 دسته‌بندی جدید' : (type === 'category' ? '📁 پوشه جدید' : (type === 'checklist' ? '✅ چک‌لیست جدید' : (isFile ? '📎 فایل جدید' : '📝 یادداشت جدید')));
  const _pId = (parentId && parentId !== 'null') ? +parentId : null;
  /* چک‌لیست از نظر ساختار داده همان «یادداشت» است، فقط محتوای اولیه‌اش با چند خط
     «[ ] ...» پر می‌شه تا کاربر مستقیم آیتم‌ها را تایپ کنه؛ ذخیره هم مثل note انجام می‌شه */
  const isChecklist = type === 'checklist';
  window._pendingInstructionAttachments = [];

  const iconColorBlock = `
    <div class="form-group full">
      <label class="form-label">آیکون</label>
      <input type="hidden" id="instr-icon" value="${defaultIcon}">
      <div style="display:flex;flex-wrap:wrap;gap:5px">${iconBtns}</div>
    </div>
    <div class="form-group full">
      <label class="form-label">رنگ</label>
      <input type="hidden" id="instr-color" value="#7c6af7">
      <div style="display:flex;gap:8px;flex-wrap:wrap">${colorOpts}</div>
    </div>`;

  let bodyHtml;
  if (type === 'category' || type === 'kcategory') {
    /* ── Categories/Folders: title + photos ── */
    bodyHtml = `
      <div class="form-group full">
        <label class="form-label">عنوان *</label>
        <input class="form-input" id="instr-title" placeholder="${pholder}" autofocus>
      </div>
      ${iconColorBlock}
      ${_instrAttachSectionHtml(null)}`;
  } else if (isFile) {
    bodyHtml = `
      ${_instrAttachSectionHtml(null, true)}
      <input type="hidden" id="instr-title" value="">
      <input type="hidden" id="instr-content" value="">
      ${iconColorBlock}`;
  } else {
    /* ── Notes: title + content up front; secondary fields are collapsible. ── */
    bodyHtml = `
      <div class="form-group full">
        <label class="form-label">عنوان</label>
        <input class="form-input" id="instr-title" placeholder="${pholder} — خالی بماند، خط اول متن عنوان می‌شود" autofocus>
      </div>
      ${opts.quick ? _instrFolderSelectHtml(_pId) : ''}
      <div class="form-group full note-content-wrap">
        <label class="form-label">${isChecklist ? '✅ آیتم‌های چک‌لیست' : '📄 محتوا'}</label>
        ${_instrEdToolsHtml('instr-content')}
        ${_instrEdBoxHtml(`<textarea class="form-textarea note-content-textarea" id="instr-content" rows="6" placeholder="${isChecklist ? 'هر خط یک آیتم — مثلاً: خرید بلیط' : 'محتوای یادداشت...'}">${isChecklist ? '[ ] \n[ ] \n[ ] ' : ''}</textarea>`)}
      </div>
      ${_instrAttachSectionHtml(null, false, true)}
      <div class="form-group full note-ed-extra">
        <button type="button" id="instr-adv-toggle" onclick="_toggleAdvanced('instr-advanced','instr-adv-toggle')"
          style="width:100%;text-align:center;padding:9px;border-radius:8px;border:1px dashed var(--border2);background:none;color:var(--text2);font-size:12px;font-family:var(--font);cursor:pointer">
          تنظیمات بیشتر (آیکون، رنگ، اهمیت، تاریخ، یادداشت تکمیلی) ▾
        </button>
      </div>
      <div id="instr-advanced" style="display:none" class="form-group full note-ed-extra">
        <div class="form-grid">
          ${iconColorBlock}
          <div class="form-group">
            <label class="form-label">اهمیت</label>
            ${_impChipsHtml('instr-importance','normal')}
          </div>
          <div class="form-group">
            <label class="form-label">وضعیت</label>
            <select class="form-input" id="instr-status">
              <option value="active">در حال انجام</option>
              <option value="done">انجام شده</option>
              <option value="paused">متوقف</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">📅 تاریخ (شمسی)</label>
            <input class="form-input jdate" id="instr-date" value="${formatJalali(...todayJalali())}">
          </div>
          <div class="form-group full">
            <label class="form-label">🏷 برچسب‌ها</label>
            <input class="form-input" id="instr-tags" placeholder="مثلاً: UI، UX، مهم، در حال انجام">
          </div>
          <div class="form-group full">
            <label class="form-label">📝 یادداشت تکمیلی</label>
            ${richToolbar('instr-extra')}
            <textarea class="form-textarea" id="instr-extra" rows="3" placeholder="نکات تکمیلی..."></textarea>
          </div>
        </div>
      </div>`;
  }

  const isNote = type !== 'category' && type !== 'kcategory' && !isFile;
  openModal(opts.quick ? '📝 یادداشت سریع' : modalTitle, `${isNote ? _instrEdTopHtml() : ''}<div class="form-grid">${bodyHtml}</div>`, [
    { label: 'ذخیره', cls: 'btn-primary', action: `saveAddInstruction(${_pId||'null'},'${type === 'checklist' ? 'note' : type}')` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ], isNote ? { overlayClass: 'note-editor-modal' } : {});
  if (isNote) {
    initDatePickers();
    _instrEdStart({ prefix: 'instr-', parentId: _pId, quick: !!opts.quick, staffId: _staffInstructionContext?.staffId || null });
  }
  // note-content-textarea نباید هیچ‌وقت auto-grow بگیرد (باعث jump کیبورد iOS می‌شد)؛
  // اگر به هر دلیلی data-autogrow-ready یا style.height از قبل روی این المان مانده،
  // اینجا پاکش می‌کنیم تا CSS اسکرول داخلی (height:100%) بدون تداخل اعمال شود.
  (function _stripAutoGrowFromNoteContent() {
    const ta = document.getElementById('instr-content');
    if (!ta) return;
    delete ta.dataset.autogrowReady;
    ta.style.height = '';
    ta.style.overflowY = '';
  })();
  setTimeout(() => {
    const first = document.querySelector('.icon-pick-btn');
    if (first) first.style.background = 'var(--accent2)33';
    const firstDot = document.querySelector('.color-pick-dot');
    if (firstDot) firstDot.style.outline = '3px solid var(--text)';
    if (!isFile) document.getElementById('instr-title')?.focus();
    ['instr-content','instr-extra'].forEach(function(id) {
      const ta = document.getElementById(id);
      const fmap = {'instr-content':'content','instr-extra':'extra_note'};
      if (ta && ta.tagName === 'TEXTAREA') ta.addEventListener('dblclick', function(){ if (!_instrEd?.full) _openFocusMode(ta, null, fmap[id]); });
    });
    if (isChecklist) {
      const ta = document.getElementById('instr-content');
      if (ta) { const pos = ta.value.indexOf('[ ] ') + 4; ta.selectionStart = ta.selectionEnd = pos >= 4 ? pos : 0; }
    }
  }, 50);
}

function _setInstructionSaveBusy(busy) {
  const actions = document.querySelector('#modal-overlay .modal-actions');
  if (!actions) return;
  actions.querySelectorAll('button').forEach(btn => {
    btn.disabled = !!busy;
    if (!btn.classList.contains('btn-primary')) return;
    if (busy) {
      if (!btn.dataset.prevLabel) btn.dataset.prevLabel = btn.textContent;
      btn.textContent = 'در حال ذخیره...';
    } else if (btn.dataset.prevLabel) {
      btn.textContent = btn.dataset.prevLabel;
      delete btn.dataset.prevLabel;
    }
  });
}

async function saveAddInstruction(parentId, type) {
  if (window._instrSaveInProgress) return;
  window._instrSaveInProgress = true;
  _setInstructionSaveBusy(true);
  try {
  const ed = type === 'note' && _instrEd?.prefix === 'instr-' && _instrEd.id == null ? _instrEd : null;
  if (ed?.attaching) await ed.attaching; // عکسی که هنوز در راه است جا نماند
  const pending = window._pendingInstructionAttachments || [];
  const typed = ed ? _instrEdValues(ed) : null;
  if (ed) parentId = _instrEdParent(ed);
  let title = document.getElementById('instr-title')?.value.trim();
  if (!title && ed) title = _instrTitleFromText(typed.content);
  if (type === 'file') {
    if (!pending.length) { showToast('حداقل یک فایل انتخاب کنید', 'error'); return; }
    if (!title) {
      const first = pending[0] || {};
      const raw = String(first.name || '').replace(/\.[^.]+$/, '').trim();
      const isImg = String(first.type || '').startsWith('image/');
      title = raw && raw !== 'file' && raw !== 'عکس' ? raw : (isImg ? 'عکس' : 'فایل');
    }
  } else if (!title) {
    showToast('عنوان را وارد کنید', 'error'); return;
  }
  const staffCtx = _staffInstructionContext;
  const _parentId = (!parentId || parentId === 'null' || parentId === '') ? null : +parentId;
  if (!_teamCanCreateInstruction(_parentId)) { showToast('برای ذخیره در این پوشه دسترسی نداری', 'error'); return; }
  const icon = document.getElementById('instr-icon')?.value || (type === 'file' ? '📎' : '📝');
  const color = document.getElementById('instr-color')?.value || '#7c6af7';
  const content = document.getElementById('instr-content')?.value || '';
  const extra_note = document.getElementById('instr-extra')?.value || '';
  const importance = document.getElementById('instr-importance')?.value || 'normal';
  const date_jalali = document.getElementById('instr-date')?.value || '';
  if (!_instrValidateJalaliDate(date_jalali)) {
    showToast('تاریخ واردشده معتبر نیست؛ تاریخ شمسی صحیح وارد کن (مثلاً ۱۴۰۵/۱۰/۰۹)', 'error');
    return;
  }
  const status = document.getElementById('instr-status')?.value || 'active';
  const tags = _parseTags(document.getElementById('instr-tags')?.value || '');
  const res = await window.api.instructions.add({
    parent_id: _parentId, title, icon, color, type: type||'note', content, extra_note, importance, date_jalali, status, tags,
    attachments: pending,
    staff_id: staffCtx?.staffId || null,
    instruction_scope: staffCtx ? 'staff' : ''
  });
  if (res && res.ok === false) { showToast(res.error || 'ذخیره نشد', 'error'); return; }
  window._pendingInstructionAttachments = [];
  if (type === 'note') _instrRememberFolder(staffCtx ? null : _parentId);
  if (ed) {
    // از این لحظه یادداشت ساخته شده؛ اگر برنامه وسط همگام‌سازی بسته شود، پیش‌نویس نباید نسخه دوم بسازد
    ed.id = res.id;
    _instrEdMarkSaved(ed, typed);
  }

  // Do not claim cross-device success until the server has acknowledged this
  // exact database revision. The local copy remains safe when offline, while
  // the pending marker makes the next focus/online event retry automatically.
  let synced = true;
  if (typeof _syncToServer === 'function' && _sbSession?.token) {
    try {
      const syncResult = await _syncToServer();
      synced = !!syncResult?.ok || (typeof _hasServerSyncPending === 'function' && !_hasServerSyncPending());
    } catch (e) {
      synced = false;
    }
  }
  // چیزی که در زمان همگام‌سازی به متن اضافه شده هم ذخیره شود
  if (ed && ed === _instrEd && _instrEdDirty(ed)) {
    const later = _instrEdValues(ed);
    const patch = _instrEdPatch(_instrEdChanged(ed));
    if ('title' in patch && !patch.title) delete patch.title;
    const more = await window.api.instructions.update({ id: ed.id, ...patch });
    if (more && more.ok !== false) _instrEdMarkSaved(ed, later);
  }
  if (!ed || ed === _instrEd) closeModal();
  showToast(
    synced ? 'ذخیره و بین دستگاه‌ها همگام شد ✓' : 'روی این دستگاه ذخیره شد؛ همگام‌سازی با اینترنت دوباره انجام می‌شود',
    synced ? 'success' : 'error'
  );
  if (staffCtx) {
    _staffInstructionContext = null;
    _openStaffInstructions(staffCtx.staffId, _parentId);
    return;
  }
  renderInstructions();
  } finally {
    window._instrSaveInProgress = false;
    _setInstructionSaveBusy(false);
  }
}

function openEditInstruction(id) {
  const numId = +id;
  const node = (_db.instructions||[]).find(n => n.id === numId);
  if (!node) { showToast('مورد پیدا نشد','error'); return; }
  if (!_teamCanInstructionNode(numId)) { showToast('به این مورد دسترسی نداری', 'error'); return; }
  window._currentEditNoteId = numId;

  const iconBtns = INSTR_ICONS.map(i =>
    `<button type="button" onclick="_tpPickInstrIcon('ei-icon','.icon-pick-btn2',this,'${i}')" class="icon-pick-btn2" style="width:34px;height:34px;font-size:16px;border-radius:8px;border:1px solid var(--border2);background:${i===node.icon?'var(--accent2)33':'var(--bg3)'};cursor:pointer">${i}</button>`
  ).join('');
  const colorOpts = ['#7c6af7','#3ecf8e','#f87171','#60a5fa','#fbbf24','#f472b6','#34d399','#a78bfa','#fb923c','#06b6d4'].map(c =>
    `<div onclick="_tpPickInstrColor('ei-color','.color-pick-dot2',this,'${c}')" class="color-pick-dot2" style="width:22px;height:22px;border-radius:50%;background:${c};cursor:pointer;flex-shrink:0;outline:${c===node.color?'3px solid var(--text)':'none'}"></div>`
  ).join('');

  const iconColorBlock = `
    <div class="form-group full">
      <label class="form-label">آیکون</label>
      <input type="hidden" id="ei-icon" value="${escapeHtml(node.icon||_instrTypeMeta(node).icon)}">
      <div style="display:flex;flex-wrap:wrap;gap:5px">${iconBtns}</div>
    </div>
    <div class="form-group full">
      <label class="form-label">رنگ</label>
      <input type="hidden" id="ei-color" value="${node.color||'#7c6af7'}">
      <div style="display:flex;gap:8px;flex-wrap:wrap">${colorOpts}</div>
    </div>`;

  let bodyHtml;
  if (node.type === 'category' || node.type === 'kcategory') {
    /* ── Categories/Folders: title, color, photos ── */
    bodyHtml = `
      <div class="form-group full">
        <label class="form-label">عنوان</label>
        <input class="form-input" id="ei-title" value="${escapeHtml(node.title)}">
      </div>
      ${iconColorBlock}
      ${_instrAttachSectionHtml(id)}`;
  } else if (node.type === 'file') {
    bodyHtml = `
      ${_instrAttachSectionHtml(id, true)}
      <div class="form-group full">
        <label class="form-label">عنوان (اختیاری)</label>
        <input class="form-input" id="ei-title" value="${escapeHtml(node.title)}">
      </div>
      <input type="hidden" id="ei-content" value="${escapeHtml(_cleanupColorMarkers(node.content||''))}">
      ${iconColorBlock}`;
  } else {
    /* ── Notes: title + content up front; secondary fields are collapsible. ── */
    bodyHtml = `
      <div class="form-group full">
        <label class="form-label">عنوان</label>
        <input class="form-input" id="ei-title" value="${escapeHtml(node.title)}">
      </div>
      <div class="form-group full note-content-wrap">
        <label class="form-label">📄 محتوا</label>
        ${_instrEdToolsHtml('ei-content')}
        ${_instrEdBoxHtml(`<textarea class="form-textarea note-content-textarea" id="ei-content" rows="6">${escapeHtml(_cleanupColorMarkers(node.content||''))}</textarea>`)}
      </div>
      ${_instrAttachSectionHtml(id, false, true)}
      <details class="detail-section note-ed-extra" style="margin:0 0 12px">
        <summary style="cursor:pointer;font-size:13px;font-weight:800;color:var(--text)">ℹ️ اطلاعات تکمیلی (تاریخ، اهمیت و وضعیت)</summary>
        <div class="form-grid" style="margin-top:12px">
          <div class="form-group">
            <label class="form-label">اهمیت</label>
            ${_impChipsHtml('ei-importance', node.importance==='key' ? 'key' : 'normal')}
          </div>
          <div class="form-group">
            <label class="form-label">وضعیت</label>
            <select class="form-input" id="ei-status">
              <option value="active" ${(node.status||'active')==='active'?'selected':''}>در حال انجام</option>
              <option value="done" ${node.status==='done'?'selected':''}>انجام شده</option>
              <option value="paused" ${node.status==='paused'?'selected':''}>متوقف</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">📅 تاریخ (شمسی)</label>
            <input class="form-input jdate" id="ei-date" value="${node.date_jalali||''}">
          </div>
          <div class="form-group full">
            <label class="form-label">🏷 برچسب‌ها</label>
            <input class="form-input" id="ei-tags" value="${escapeHtml((node.tags||[]).join('، '))}" placeholder="مثلاً: UI، UX، مهم، در حال انجام">
          </div>
          <div class="form-group full">
            <label class="form-label">📝 یادداشت تکمیلی</label>
            ${richToolbar('ei-extra')}
            <textarea class="form-textarea" id="ei-extra" rows="3">${escapeHtml(_cleanupColorMarkers(node.extra_note||''))}</textarea>
          </div>
        </div>
      </details>
      <details class="detail-section note-ed-extra" style="margin:0">
        <summary style="cursor:pointer;font-size:13px;font-weight:800;color:var(--text)">🏷 استیکر و رنگ</summary>
        <div class="form-grid" style="margin-top:12px">
          ${iconColorBlock}
        </div>
      </details>
      `;
  }

  const isNote = _instrIsNote(node);
  openModal(`✏️ ویرایش — ${escapeHtml(node.title)}`, `${isNote ? _instrEdTopHtml() : ''}<div class="form-grid">${bodyHtml}</div>`, [
    { label: 'ذخیره', cls: 'btn-primary', action: `saveEditInstruction(${id},${escapeAttr(node.type)})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ], isNote ? { overlayClass: 'note-editor-modal' } : {});
  if (isNote) {
    initDatePickers();
    _instrEdStart({ id: numId, prefix: 'ei-', parentId: node.parent_id ? +node.parent_id : null, staffId: node.staff_id || null });
    // پاک‌سازی دفاعی auto-grow برای textarea محتوای یادداشت (رجوع به توضیح مشابه در openAddInstruction)
    (function _stripAutoGrowFromNoteContent() {
      const ta = document.getElementById('ei-content');
      if (!ta) return;
      delete ta.dataset.autogrowReady;
      ta.style.height = '';
      ta.style.overflowY = '';
    })();
    setTimeout(function() {
      ['ei-content','ei-extra'].forEach(function(fid) {
        const ta = document.getElementById(fid);
        const fmap2 = {'ei-content':'content','ei-extra':'extra_note'};
        if (ta) ta.addEventListener('dblclick', function(){ if (!_instrEd?.full) _openFocusMode(ta, numId, fmap2[fid]); });
      });
    }, 80);
  }
}

// دکمه «ذخیره» در ویرایش یادداشت. اگر همان بخش در دستگاه دیگری هم عوض شده باشد، هیچ نسخه‌ای بی‌خبر پاک نمی‌شود.
async function _instrEdSaveNow(ed) {
  const conflict = _instrEdConflict(ed);
  const values = _instrEdValues(ed);
  if (!_instrValidateJalaliDate(values.date)) {
    showToast('تاریخ واردشده معتبر نیست؛ تاریخ شمسی صحیح وارد کن (مثلاً ۱۴۰۵/۱۰/۰۹)', 'error');
    return '';
  }
  ed.suspendAutoSave = false;
  let choice = 'replace';
  if (conflict) {
    ed.asking = true;
    choice = await _tpDialog({
      title: conflict === 'gone' ? 'این یادداشت حذف شده' : 'این یادداشت در دستگاه دیگری هم عوض شده',
      message: conflict === 'gone' ? 'اصل یادداشت دیگر وجود ندارد. نوشته‌ات را می‌توانی جدا نگه داری.' : 'می‌توانی نوشته‌ات را جدا نگه داری تا هر دو نسخه بمانند، یا جای نسخه دیگر بگذاری.',
      buttons: [
        { label: 'ذخیره به‌عنوان یادداشت جدید', value: 'copy', primary: true },
        ...(conflict === 'gone' ? [] : [{ label: 'جایگزین نسخه دیگر شود', value: 'replace', danger: true }]),
        { label: 'ادامه نوشتن', value: 'cancel' },
      ],
      extraClass: 'note-ed-leave',
    });
    ed.asking = false;
    if (choice !== 'copy' && choice !== 'replace') return '';
  }
  let res;
  if (choice === 'copy') {
    const home = (_db.instructions || []).some(n => +n.id === +ed.parentId) ? ed.parentId : (ed.staffId ? null : _instrDefaultFolder(_instrQuickFolders()));
    res = await window.api.instructions.add({
      ..._instrEdPatch(values), title: values.title.trim() + ' (نسخه این دستگاه)', type: 'note', parent_id: home,
      staff_id: ed.staffId, instruction_scope: ed.staffId ? 'staff' : '',
    });
  } else res = await window.api.instructions.update({ id: ed.id, ..._instrEdPatch(_instrEdChanged(ed)) });
  if (!res || res.ok === false) { showToast(res?.error || 'ذخیره نشد', 'error'); return ''; }
  _instrEdMarkSaved(ed, values);
  return choice;
}

async function saveEditInstruction(id, type) {
  if (window._instrSaveInProgress) return;
  window._instrSaveInProgress = true;
  _setInstructionSaveBusy(true);
  try {
  if (!_teamCanInstructionNode(id)) { showToast('به این مورد دسترسی نداری', 'error'); return; }
  const existingNode = (_db.instructions || []).find(n => +n.id === +id);
  const ed = _instrEd && !_instrEd.parked && +_instrEd.id === +id ? _instrEd : null;
  let title = document.getElementById('ei-title')?.value.trim();
  if (!title && ed) {
    title = _instrTitleFromText(document.getElementById('ei-content')?.value);
    if (title) document.getElementById('ei-title').value = title;
  }
  if (!title && (type === 'file' || existingNode?.type === 'file')) {
    title = existingNode?.title || 'فایل';
  } else if (!title) {
    showToast('عنوان را وارد کنید','error'); return;
  }
  if (ed) {
    const saved = await _instrEdSaveNow(ed);
    if (!saved) return;
    if (ed === _instrEd) closeModal();
    showToast(saved === 'copy' ? 'به‌عنوان یادداشت جدید ذخیره شد ✓' : 'ذخیره شد ✓', 'success');
    if (existingNode?.staff_id) { _openStaffInstructions(existingNode.staff_id, existingNode.parent_id || null); return; }
    renderInstructions();
    return;
  }
  const editDate = document.getElementById('ei-date')?.value || '';
  if (!_instrValidateJalaliDate(editDate)) {
    showToast('تاریخ واردشده معتبر نیست؛ تاریخ شمسی صحیح وارد کن (مثلاً ۱۴۰۵/۱۰/۰۹)', 'error');
    return;
  }
  const res = await window.api.instructions.update({
    id, title,
    icon: document.getElementById('ei-icon')?.value,
    color: document.getElementById('ei-color')?.value,
    content: document.getElementById('ei-content')?.value || '',
    extra_note: document.getElementById('ei-extra')?.value || '',
    importance: document.getElementById('ei-importance')?.value || 'normal',
    date_jalali: editDate,
    status: document.getElementById('ei-status')?.value || 'active',
    tags: _parseTags(document.getElementById('ei-tags')?.value || ''),
  });
  if (res && res.ok === false) { showToast(res.error || 'ذخیره نشد', 'error'); return; }
  closeModal();
  showToast('ذخیره شد ✓','success');
  if (existingNode?.staff_id) {
    _openStaffInstructions(existingNode.staff_id, existingNode.parent_id || null);
    return;
  }
  renderInstructions();
  } finally {
    window._instrSaveInProgress = false;
    _setInstructionSaveBusy(false);
  }
}

async function deleteInstruction(id) {
  const node = (_db.instructions||[]).find(n => n.id === +id);
  if (!_teamCanInstructionNode(id)) { showToast('به این مورد دسترسی نداری', 'error'); return; }
  const name = node ? escapeHtml(node.title) : 'این مورد';
  const isFolder = node && (node.type === 'category' || node.type === 'kcategory');
  const childCount = isFolder ? (_db.instructions||[]).filter(x => x.parent_id && +x.parent_id === +id).length : 0;
  const warnText = isFolder && childCount > 0
    ? `<div style="color:var(--red);background:rgba(248,113,113,.1);border-radius:8px;padding:10px 14px;margin-top:10px;font-size:13px">⚠️ این پوشه دارای ${fa(childCount)} مورد زیرشاخه است که همه حذف خواهند شد.</div>`
    : '';
  openModal('⚠️ تأیید حذف', `
    <div style="text-align:center;padding:10px 0">
      <div style="font-size:36px;margin-bottom:12px">🗑️</div>
      <p style="font-size:14px;color:var(--text);margin-bottom:8px">آیا از حذف <strong>${name}</strong> مطمئن هستید؟</p>
      ${warnText}
      <p style="font-size:12px;color:var(--text3);margin-top:10px">این عملیات قابل بازگشت نیست.</p>
    </div>
  `, [
    { label: '🗑️ بله، حذف شود', cls: 'btn-primary" style="background:var(--red);border-color:var(--red)', action: '_confirmDeleteInstruction(' + id + ')' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

async function _confirmDeleteInstruction(id) {
  if (!_teamCanInstructionNode(id)) { showToast('به این مورد دسترسی نداری', 'error'); return; }
  const nodeBeforeDelete = (_db.instructions || []).find(n => +n.id === +id);
  closeModal();
  if (window.api && window.api.instructions) {
    const res = await window.api.instructions.delete(id);
    if (res && res.ok === false) { showToast(res.error || 'حذف نشد', 'error'); return; }
  } else {
    const ds=new Set(); function dc(x){ds.add(x);(_db.instructions||[]).filter(n=>n.parent_id==x).forEach(n=>dc(n.id));} dc(id);
    _db.instructions=(_db.instructions||[]).filter(n=>!ds.has(n.id));
    try {
      if (!_db._deletedItems || typeof _db._deletedItems !== 'object' || Array.isArray(_db._deletedItems)) _db._deletedItems = {};
      const tomb2 = _db._deletedItems.instructions && typeof _db._deletedItems.instructions === 'object' && !Array.isArray(_db._deletedItems.instructions)
        ? _db._deletedItems.instructions
        : (_db._deletedItems.instructions = {});
      const stamp2 = new Date().toISOString();
      ds.forEach(delId => { if (delId != null && delId !== '') tomb2[String(delId)] = tomb2[String(delId)] || stamp2; });
    } catch (e) {}
    _forceNextServerSync(); _save();
  }
  clearTimeout(window._serverSyncTimer);
  _syncToServer();
  showToast('حذف شد','error');
  if (nodeBeforeDelete?.staff_id) {
    _openStaffInstructions(nodeBeforeDelete.staff_id, nodeBeforeDelete.parent_id || null);
    return;
  }
  renderInstructions();
}

// ════════════════════════════════════════════════════════════════════════════
// TUTORIAL PAGE — آموزش‌ها
// ════════════════════════════════════════════════════════════════════════════
async function renderTutorial() {
  // متن و صفحه راهنما در app-guide.js است.
  await _tpEnsureChunk('app-guide.js');
  if (currentPage === 'tutorial') await renderGuidePage();
}

// ============================================================================
// GOALS + HABITS PAGE UI - deferred from first paint
// ============================================================================
let _goalAchievementsOpen = false;
let _goalsPeriodOpen = {};
const GOAL_PIN_MAX = 8;

function toggleGoalAchievements() {
  _goalAchievementsOpen = !_goalAchievementsOpen;
  const panel = document.getElementById('goal-achievements-panel');
  const chevron = document.getElementById('goal-achievements-chevron');
  const trigger = document.getElementById('goal-achievements-trigger');
  if (panel) panel.hidden = !_goalAchievementsOpen;
  if (chevron) chevron.textContent = '⌄';
  if (trigger) trigger.setAttribute('aria-expanded', String(_goalAchievementsOpen));
}

const GOAL_PERIODS = [
  { key:'yearly', label:'سالانه', icon:'🗓️' },
  { key:'seasonal', label:'فصلی', icon:'🍃' },
  { key:'monthly', label:'ماهانه', icon:'📅' },
  { key:'weekly', label:'هفتگی', icon:'📆' },
];
function _goalPeriod(g) {
  const p = g?.period || g?.period_type || 'yearly';
  return GOAL_PERIODS.some(x => x.key === p) ? p : 'yearly';
}
function _goalPeriodMeta(period) {
  return GOAL_PERIODS.find(x => x.key === period) || GOAL_PERIODS[0];
}
function _goalCreatedStamp(g) {
  const ts = Date.parse(g?.created_at || '') || 0;
  const id = Number(g?.id) || 0;
  return ts || id;
}
function _sortGoalsNewestFirst(a, b) {
  const diff = _goalCreatedStamp(b) - _goalCreatedStamp(a);
  if (diff) return diff;
  return (Number(b?.id) || 0) - (Number(a?.id) || 0);
}
function _sortPinnedGoals(a, b) {
  const pa = Date.parse(a?.pinned_at || '') || 0;
  const pb = Date.parse(b?.pinned_at || '') || 0;
  if (pb !== pa) return pb - pa;
  return _sortGoalsNewestFirst(a, b);
}
function _goalPeriodIsOpen(key, defaultOpen) {
  if (Object.prototype.hasOwnProperty.call(_goalsPeriodOpen, key)) return !!_goalsPeriodOpen[key];
  return !!defaultOpen;
}
function toggleGoalPeriod(key, defaultOpen) {
  const next = !_goalPeriodIsOpen(key, !!defaultOpen);
  _goalsPeriodOpen[key] = next;
  const body = document.getElementById('goals-period-body-' + key);
  const chevron = document.getElementById('goals-period-chevron-' + key);
  const trigger = document.getElementById('goals-period-trigger-' + key);
  if (body) body.hidden = !next;
  if (chevron) chevron.textContent = next ? '⌄' : '‹';
  if (trigger) trigger.setAttribute('aria-expanded', String(next));
}
function toggleGoalPin(id) {
  _goalsInit();
  const g = (_db.goals || []).find(x => x.id === id);
  if (!g) return;
  if (!g.pinned) {
    const pinnedCount = (_db.goals || []).filter(x => x.pinned && x.id !== id).length;
    if (pinnedCount >= GOAL_PIN_MAX) {
      showToast('حداکثر ' + GOAL_PIN_MAX + ' هدف را می‌توان پین کرد', 'warning');
      return;
    }
  }
  g.pinned = !g.pinned;
  g.pinned_at = g.pinned ? new Date().toISOString() : '';
  if (g.pinned) _goalsPeriodOpen[_goalPeriod(g)] = true;
  _touchGoal(g);
  _save();
  if (currentPage === 'goals') renderGoals();
  showToast(g.pinned ? 'هدف در بالای صفحه پین شد 📌' : 'پین برداشته شد', 'success');
}
function _goalAiButtonHtml() {
  return `<div data-ai-text${_aiTextHidden()}>
      <button class="btn btn-ghost" onclick="openGoalAi()" style="width:100%;min-height:44px;margin-top:8px;justify-content:center;color:var(--accent2);border-color:var(--accent2)">✨ خواسته‌ام را به برنامه تبدیل کن</button>
    </div>`;
}
function _goalPinButtonHtml(g) {
  const on = !!g.pinned;
  return `<button type="button" onclick="event.stopPropagation();toggleGoalPin(${g.id})" title="${on ? 'برداشتن پین' : 'پین کردن در بالای صفحه'}"
    aria-label="${on ? 'برداشتن پین' : 'پین کردن'}" aria-pressed="${on ? 'true' : 'false'}"
    style="width:28px;height:28px;border-radius:8px;flex-shrink:0;display:flex;align-items:center;justify-content:center;cursor:pointer;
      border:1px solid ${on ? 'rgba(251,191,36,.55)' : 'var(--border2)'};background:${on ? 'rgba(251,191,36,.16)' : 'var(--bg3)'};font-size:14px">
    ${on ? '📌' : '📍'}
  </button>`;
}
function _goalPeriodSelectHtml(prefix, value) {
  const current = _goalPeriod({ period:value });
  return `
    <div class="form-group">
      <label class="form-label">بازه هدف</label>
      <select class="form-select" id="${prefix}-period">
        ${GOAL_PERIODS.map(p => `<option value="${p.key}" ${current===p.key?'selected':''}>${escapeHtml(p.icon)} ${escapeHtml(p.label)}</option>`).join('')}
      </select>
    </div>`;
}

function _goalAchievementDate(g) {
  if (g.completed_date_jalali) return g.completed_date_jalali;
  if (g.completed_at) {
    try {
      if (typeof _jalaliFromInstant === 'function') {
        const parts = _jalaliFromInstant(g.completed_at);
        if (parts) return _formatJalali(...parts);
      }
    } catch(e) {}
  }
  return _todayJalaliStr ? _todayJalaliStr() : '';
}

function _goalAchievementYear(date) {
  return String(date || '').split('/')[0] || (_todayJalaliStr ? _todayJalaliStr().split('/')[0] : '');
}

function _isGoalAchieved(g) {
  return !!g && ((g.status || 'active') === 'done' || +(g.progress || 0) >= 100);
}

function _goalTodayStr() {
  return (typeof _todayJalaliStr === 'function' && _todayJalaliStr()) || '';
}
function _goalStepLog(g) {
  if (!g) return [];
  if (!Array.isArray(g.step_log)) g.step_log = [];
  return g.step_log;
}
function _goalHasStepToday(g) {
  const today = _goalTodayStr();
  if (!g || !today) return false;
  return _goalStepLog(g).some(s => s && s.date_jalali === today);
}
function _applyGoalPartProgress(g) {
  if (!g || _isGoalAchieved(g)) return;
  const parts = g.milestones || [];
  if (!parts.length) return;
  const done = parts.filter(m => m && m.done).length;
  const pct = Math.round((done / parts.length) * 99);
  if (pct > +(g.progress || 0)) g.progress = pct;
}
function _recordGoalStep(g, partIdx) {
  if (!g) return { dup: true };
  const today = _goalTodayStr();
  const parts = g.milestones || [];
  const hasPart = partIdx != null && Number.isFinite(+partIdx) && parts[+partIdx];
  const idx = hasPart ? +partIdx : null;
  let partTitle = '';
  if (hasPart) {
    parts[idx].done = true;
    partTitle = parts[idx].title || '';
  }
  const log = _goalStepLog(g);
  const dup = log.some(s => s && s.date_jalali === today && (s.part_idx == null ? null : +s.part_idx) === idx);
  if (!dup) {
    log.push({
      date_jalali: today,
      at: new Date().toISOString(),
      part_idx: idx,
      title: partTitle || 'گام امروز',
    });
  }
  _applyGoalPartProgress(g);
  _touchGoal(g);
  return { dup, partTitle, allDone: parts.length > 0 && parts.every(m => m && m.done) };
}
function _markGoalAchieved(g) {
  if (!g) return;
  g.progress_before_done = +(g.progress || 0);
  g.progress = 100;
  g.status = 'done';
  g.completed_at = new Date().toISOString();
  g.completed_date_jalali = _goalAchievementDate(g);
  _ensureGoalAchievement(g);
}
function _goalTickCheckboxHtml(g, size) {
  const achieved = _isGoalAchieved(g);
  const stepped = !achieved && _goalHasStepToday(g);
  const px = size || 28;
  const title = achieved ? 'برگرداندن به اهداف فعال' : 'ثبت گام امروز یا دستاورد';
  const border = achieved ? 'var(--green)' : stepped ? 'var(--accent)' : 'var(--border2)';
  const bg = achieved ? 'var(--green)' : stepped ? 'rgba(124,106,247,.22)' : 'transparent';
  const color = achieved ? 'white' : 'var(--accent2)';
  return `<button type="button" onclick="event.stopPropagation();toggleGoalAchievement(${g.id})" title="${title}"
    aria-label="${title}" aria-pressed="${achieved || stepped ? 'true' : 'false'}"
    style="width:${px}px;height:${px}px;border-radius:8px;flex-shrink:0;display:flex;align-items:center;justify-content:center;cursor:pointer;
      border:2px solid ${border};background:${bg};color:${color};font-size:${px > 26 ? 15 : 14}px;font-weight:900">
    ${achieved || stepped ? '✓' : ''}
  </button>`;
}

function _ensureGoalAchievement(g) {
  _goalsInit();
  if (!g || !g.id) return null;
  if (!g.completed_at) g.completed_at = new Date().toISOString();
  if (!g.completed_date_jalali) g.completed_date_jalali = _goalAchievementDate(g);
  const completedDate = _goalAchievementDate(g);
  const year = _goalAchievementYear(completedDate);
  let ach = (_db.goal_achievements || []).find(x => x.goal_id === g.id);
  if (!ach) {
    ach = { id: _db._nextId.goal_achievements++, goal_id: g.id, created_at: new Date().toISOString() };
    _db.goal_achievements.push(ach);
  }
  ach.title = g.title || '';
  ach.icon = g.icon || '🎯';
  ach.category = g.category || '';
  ach.period = _goalPeriod(g);
  ach.why = g.why || '';
  ach.completed_at = g.completed_at;
  ach.completed_date_jalali = completedDate;
  ach.year = year;
  return ach;
}

function _removeGoalAchievement(goalId) {
  _db.goal_achievements = (_db.goal_achievements || []).filter(x => x.goal_id !== goalId);
}

function _syncGoalAchievements() {
  _goalsInit();
  const goals = _db.goals || [];
  const goalIds = new Set(goals.map(g => g.id));
  _db.goal_achievements = (_db.goal_achievements || []).filter(a => goalIds.has(a.goal_id));
  goals.forEach(g => {
    if (_isGoalAchieved(g)) _ensureGoalAchievement(g);
    else _removeGoalAchievement(g.id);
  });
}

function setGoalAchievementYear(year) {
  localStorage.setItem('tp_goal_achievement_year', year);
  if (currentPage === 'goals') renderGoals();
}

function _goalAchievementsHtml() {
  _syncGoalAchievements();
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const list = (_db.goal_achievements || []).slice().sort((a,b) => String(b.completed_date_jalali||'').localeCompare(String(a.completed_date_jalali||'')));
  const currentYear = _todayJalaliStr ? _todayJalaliStr().split('/')[0] : '';
  const years = Array.from(new Set([currentYear, ...list.map(a => a.year || _goalAchievementYear(a.completed_date_jalali)).filter(Boolean)])).sort((a,b) => String(b).localeCompare(String(a)));
  const selectedYear = localStorage.getItem('tp_goal_achievement_year') || years[0] || currentYear;
  const yearItems = list.filter(a => (a.year || _goalAchievementYear(a.completed_date_jalali)) === selectedYear);
  const yearButtons = years.map(y => `
    <button onclick="event.stopPropagation();setGoalAchievementYear(${escapeAttr(y)})" style="padding:7px 12px;border-radius:9px;border:1px solid ${y===selectedYear?'var(--accent)':'var(--border2)'};background:${y===selectedYear?'rgba(124,106,247,.22)':'var(--bg3)'};color:${y===selectedYear?'var(--accent2)':'var(--text2)'};font-family:var(--font);font-size:12px;font-weight:800;cursor:pointer">${fa(y)}</button>
  `).join('');
  const cards = yearItems.length ? yearItems.map(a => `
    <div class="goal-achievement-card" onclick="openGoalDetail(${a.goal_id})" style="background:var(--bg3);border:1px solid rgba(62,207,142,.24);border-radius:12px;padding:12px;cursor:pointer">
      <div style="display:flex;align-items:flex-start;gap:10px">
        <span style="font-size:24px;line-height:1">${escapeHtml(a.icon || '🏆')}</span>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:900;color:var(--text);line-height:1.6">${escapeHtml(a.title || 'هدف تکمیل‌شده')}</div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px">
            <span style="font-size:11px;color:var(--green);font-weight:800">🏆 ${DateService.disp(a.completed_date_jalali || '')}</span>
            <span style="font-size:10px;color:var(--accent2);background:rgba(124,106,247,.12);padding:2px 8px;border-radius:999px">${_goalPeriodMeta(a.period || 'yearly').icon} ${_goalPeriodMeta(a.period || 'yearly').label}</span>
            ${a.category ? `<span style="font-size:10px;color:var(--text3);background:rgba(255,255,255,.05);padding:2px 8px;border-radius:999px">${escapeHtml(a.category)}</span>` : ''}
          </div>
        </div>
      </div>
      ${a.why ? `<div style="font-size:11px;color:var(--text2);line-height:1.8;margin-top:8px;opacity:.85">${escapeHtml(a.why)}</div>` : ''}
    </div>
  `).join('') : `
    <div style="text-align:center;color:var(--text3);font-size:12px;padding:18px;border:1px dashed var(--border2);border-radius:12px;background:rgba(255,255,255,.02)">
      هنوز برای سال ${fa(selectedYear || '')} دستاوردی ثبت نشده.
    </div>`;

  return `
    <div class="goal-achievements-shell ${_goalAchievementsOpen?'is-open':''}" style="background:linear-gradient(135deg,rgba(62,207,142,.10),rgba(124,106,247,.08));border:1px solid rgba(62,207,142,.24);border-radius:14px;padding:14px 16px;margin-bottom:18px">
      <div id="goal-achievements-trigger" role="button" tabindex="0" aria-expanded="${_goalAchievementsOpen}" onclick="toggleGoalAchievements()" onkeydown="_tpOnEnterOrSpace(event,'toggleGoalAchievements')" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;cursor:pointer">
        <div style="display:flex;align-items:center;gap:10px">
          <span id="goal-achievements-chevron" class="goal-achievements-chevron">⌄</span>
          <div>
          <h2 style="font-size:15px;font-weight:900;color:var(--text);margin:0 0 4px">🏆 دستاوردها</h2>
          <div style="font-size:11px;color:var(--text3)">${fa(yearItems.length)} دستاورد در سال ${fa(selectedYear || '')}</div>
          </div>
          ${yearItems.length > 3 ? `<span class="goal-achievements-more">+${fa(yearItems.length - 3)} بیشتر</span>` : ''}
        </div>
        <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
          <button onclick="event.stopPropagation();openAddAchievementGoal()" style="padding:7px 12px;border-radius:9px;border:1px solid rgba(62,207,142,.45);background:rgba(62,207,142,.12);color:var(--green);font-family:var(--font);font-size:12px;font-weight:900;cursor:pointer">+ افزودن دستاورد</button>
          ${yearButtons}
        </div>
      </div>
      <div id="goal-achievements-panel" class="goal-achievements-panel" ${_goalAchievementsOpen?'':'hidden'}>
        ${yearItems.length > 3 ? `<div class="goal-achievements-scroll-hint"><span>برای دیدن بقیه، افقی بکشید</span><span class="goal-achievements-arrows">‹—›</span></div>` : ''}
        <div class="goal-achievements-viewport">
          <div class="goal-achievements-track">${cards}</div>
        </div>
      </div>
    </div>`;
}

function _goalDaysLeft(deadline) {
  if (!deadline) return null;
  try {
    const [jy,jm,jd] = parseJalali ? parseJalali(deadline) : [0,0,0];
    const [gy,gm,gd] = jalaliToGregorian(jy,jm,jd);
    return Math.ceil((new Date(gy,gm-1,gd) - new Date()) / 86400000);
  } catch(e) { return null; }
}
function _formatDaysLeft(daysLeft, fa) {
  if (daysLeft === null) return '';
  if (daysLeft < 0) return fa(Math.abs(daysLeft)) + ' روز گذشت';
  if (daysLeft === 0) return 'امروز آخرین مهلته!';
  if (daysLeft < 30) return fa(daysLeft) + ' روز مانده';
  const months = Math.floor(daysLeft / 30);
  const days = daysLeft % 30;
  return days > 0 ? `${fa(months)} ماه و ${fa(days)} روز مانده` : `${fa(months)} ماه مانده`;
}

function _goalVisionImages(g) {
  return _goalVisionItems(g).map(x => x.src).filter(Boolean);
}

function _goalVisionItems(g) {
  if (!g) return [];
  if (Array.isArray(g.vision_assets)) {
    return g.vision_assets.filter(x => x && (x.src || x.thumb || x.file_id)).map(x => ({
      ...x,
      src: x.src || x.thumb || ''
    }));
  }
  const raw = Array.isArray(g.vision_images) ? g.vision_images.join('\n') : (g.vision_images || '');
  return raw.split(/\n+/).map(x => x.trim()).filter(Boolean).map((src, i) => ({
    id: 'url-' + i + '-' + Date.now(),
    type: 'image',
    src,
    name: 'تصویر ' + (i + 1),
    category: '',
    source: 'url'
  }));
}

function _touchGoal(g) {
  if (g) g.updated_at = new Date().toISOString();
  return g;
}

const _VISION_INLINE_MAX = 80 * 1024;

function _visionSrcIsInlineBlob(src) {
  return typeof src === 'string' && src.startsWith('data:') && src.length > _VISION_INLINE_MAX;
}

function _visionDataUrlToFile(dataUrl, name) {
  const raw = String(dataUrl || '');
  const idx = raw.indexOf(',');
  const header = raw.slice(0, Math.max(0, idx));
  const mime = (header.match(/data:([^;]+)/i) || [])[1] || 'image/jpeg';
  const payload = raw.slice(idx + 1);
  try {
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], name || 'vision.jpg', { type: mime.split(';')[0] });
  } catch (e) {
    return null;
  }
}

function _visionThumbFromDataUrl(dataUrl) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const max = 320;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

async function _persistVisionAsset(item) {
  if (!item) return item;
  const src = item.src || '';
  if (item.source === 'url' && src && !src.startsWith('data:')) return { ...item, src };
  if (!_visionSrcIsInlineBlob(src)) {
    return { ...item, src: src || item.thumb || '' };
  }
  const id = item.file_id || (String(item.id || '').startsWith('f_') ? item.id : (typeof _fileId === 'function' ? _fileId() : ('f_' + Date.now())));
  try {
    if (typeof _IDB?.save === 'function') await _IDB.save(id, src);
    const thumb = item.thumb && !_visionSrcIsInlineBlob(item.thumb) ? item.thumb : await _visionThumbFromDataUrl(src);
    let serverStored = !!item.server_stored;
    const file = _visionDataUrlToFile(src, item.name || 'vision.jpg');
    if (file && typeof _uploadSharedAttachment === 'function' && !serverStored) {
      serverStored = await _uploadSharedAttachment(id, file, file.name);
    }
    if (!thumb && !serverStored) return { ...item };
    return {
      id,
      file_id: id,
      type: 'image',
      name: item.name || 'تصویر',
      category: item.category || '',
      source: item.source || 'upload',
      thumb: thumb || '',
      src: thumb || '',
      server_stored: serverStored
    };
  } catch (e) {
    return { ...item };
  }
}

async function _persistVisionAssets(items) {
  const list = Array.isArray(items) ? items : [];
  const out = [];
  for (const item of list) out.push(await _persistVisionAsset(item));
  return out;
}

async function _migrateInlineGoalVision() {
  if (!_db || window._goalVisionMigrating) return;
  const goals = Array.isArray(_db.goals) ? _db.goals : [];
  const needs = goals.filter(g => _goalVisionItems(g).some(x => _visionSrcIsInlineBlob(x.src)));
  if (!needs.length) return;
  window._goalVisionMigrating = true;
  try {
    for (const g of needs) {
      g.vision_assets = await _persistVisionAssets(_goalVisionItems(g));
      g.vision_images = '';
      _touchGoal(g);
    }
    _save();
  } finally {
    window._goalVisionMigrating = false;
  }
}

function _scheduleGoalVisionPersist() {
  if (window._goalVisionPersistScheduled) return;
  window._goalVisionPersistScheduled = true;
  setTimeout(() => { _migrateInlineGoalVision().catch(() => {}); }, 500);
}

function _hydrateGoalVisionSlides(g) {
  const items = _goalVisionItems(g);
  items.forEach(async (item, i) => {
    const fid = item.file_id;
    if (!fid || typeof _attachmentDataURL !== 'function') return;
    try {
      const full = await _attachmentDataURL(fid);
      if (!full) return;
      const img = document.querySelectorAll('#goal-experience-overlay .gv-slide')[i];
      if (img) img.src = full;
    } catch (e) {}
  });
}

function _goalLinkedStats(goalId) {
  if (typeof _todosInit === 'function') _todosInit();
  if (typeof _habitsInit === 'function') _habitsInit();
  const todayStr = _todayJalaliStr ? _todayJalaliStr() : '';
  const tasks = (_db.todos || []).filter(t => t.goal_id === goalId && !t.archived);
  const habits = (_db.habits || []).filter(h => h.goal_id === goalId && !h.archived);
  const doneTasks = tasks.filter(t => t.done).length;
  const doneHabitsToday = habits.filter(h => (_db.habit_logs || []).some(l => String(l.habit_id) === String(h.id) && l.date === todayStr && l.done)).length;
  return { tasks, habits, doneTasks, doneHabitsToday };
}

// وضعیت هدف فقط از روی داده واقعی: پیشرفت ثبت‌شده در برابر سهمی از زمان که گذشته است.
function _goalPace(g, now = Date.now()) {
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const progress = Math.max(0, Math.min(100, +(g.progress || 0)));
  if (_isGoalAchieved(g)) return { label: 'تکمیل شد', color: 'var(--green)', text: '' };
  if (g.status === 'paused') return { label: 'متوقف', color: 'var(--text2)', text: '' };
  const daysLeft = _goalDaysLeft(g.deadline);
  if (daysLeft === null) return { label: 'پایان باز', color: 'var(--text2)', text: 'تاریخ پایان ندارد.' };
  const left = _formatDaysLeft(daysLeft, fa);
  if (daysLeft < 0) return { label: 'مهلت گذشته', color: 'var(--red)', text: left + '؛ تاریخ پایان را عوض کن یا هدف را ببند.' };
  const created = Date.parse(g.created_at || '');
  const daysGone = Number.isFinite(created) ? Math.max(0, Math.floor((now - created) / 86400000)) : null;
  if (daysGone === null) return { label: 'در جریان', color: 'var(--text2)', text: left };
  if (progress >= 99) return { label: 'آماده ثبت دستاورد', color: 'var(--green)', text: 'همه مراحل انجام شد؛ برای ثبت دستاورد تأیید کن' };
  const total = daysGone + daysLeft;
  // در یک‌دهم اول راه (دست‌کم سه روز) هنوز قضاوتی نمی‌شود.
  if (daysGone < Math.max(3, total * .1) && daysLeft > 0) return { label: 'تازه شروع شده', color: 'var(--accent2)', text: left };
  const expected = total ? Math.round(daysGone / total * 100) : 100;
  if (progress >= expected - 10) return { label: 'طبق برنامه', color: 'var(--green)', text: left };
  return { label: 'عقب‌تر از برنامه', color: 'var(--amber)', text: `${left} · ${fa(expected)}٪ زمان گذشته` };
}


function _goalMotivationToday(g) {
  const chunks = String(g.why || g.vision || '').split(/[.\n،؛]+/).map(x => x.trim()).filter(x => x.length > 8);
  if (!chunks.length) return '';
  const day = new Date().getDate();
  return chunks[day % chunks.length];
}


let _goalsStatusFilter = 'active';
function setGoalsStatusFilter(status) {
  _goalsStatusFilter = ['active', 'done', 'paused', 'all'].includes(status) ? status : 'active';
  renderGoals();
}
function quickGoalStepToday(goalId, event) {
  if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
  const g = (_db.goals || []).find(x => String(x.id) === String(goalId));
  if (!g || _isGoalAchieved(g)) return;
  const res = _recordGoalStep(g, null);
  _save();
  if (currentPage === 'goals') renderGoals();
  showToast(res.dup ? 'گام امروز این هدف قبلاً ثبت شده ✓' : 'آفرین! گام امروز ثبت شد ✓', 'success');
}

const _GOAL_WEEKDAYS = [
  ['sat', 'ش'], ['sun', 'ی'], ['mon', 'د'], ['tue', 'س'], ['wed', 'چ'], ['thu', 'پ'], ['fri', 'ج'],
];
function _goalRepeatLabel(repeat, weekdays) {
  if (repeat === 'weekly') return 'هفتگی';
  if (repeat === 'custom_weekdays') {
    const map = Object.fromEntries(_GOAL_WEEKDAYS);
    const list = String(weekdays || '').split(',').map(s => s.trim().toLowerCase()).filter(k => map[k]);
    return list.length ? list.map(k => map[k]).join('، ') : 'هفتگی';
  }
  return '';
}
function _toggleGoalCardHabit(goalId, habitId, event) {
  if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
  toggleHabitToday(habitId);
  if (currentPage === 'goals') renderGoals();
}
function _toggleGoalCardTodo(goalId, todoId, event) {
  if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
  if (typeof _toggleTodo === 'function') _toggleTodo(todoId);
  setTimeout(() => {
    _syncGoalProgressFromLinkedWork(goalId);
    if (currentPage === 'goals') renderGoals();
  }, 40);
}
function _goalCardExecutionHtml(g, compact = false) {
  if (!g || _isGoalAchieved(g)) return '';
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const today = _todayJalaliStr ? _todayJalaliStr() : '';
  const logs = _db.habit_logs || [];
  const habits = (_db.habits || []).filter(h => !h.archived && String(h.goal_id) === String(g.id));
  const openTasks = (_db.todos || []).filter(t => String(t.goal_id) === String(g.id) && !t.archived && !t.done);
  const maxHabits = compact ? 3 : 5;
  const maxTasks = compact ? 2 : 3;

  const habitsHtml = habits.length ? `<div class="goal-exec-habits">${habits.slice(0, maxHabits).map(h => {
    const done = logs.some(l => String(l.habit_id) === String(h.id) && l.date === today && l.done);
    return `<button type="button" class="goal-exec-chip${done ? ' is-done' : ''}" onclick="_toggleGoalCardHabit(${g.id},${h.id},event)" title="${done ? 'لغو ثبت امروز' : 'ثبت انجام امروز'}">
      <span class="goal-exec-dot">${done ? '✓' : '○'}</span>
      <span>${escapeHtml(h.icon || '🔥')} ${escapeHtml(h.title)}</span>
    </button>`;
  }).join('')}${habits.length > maxHabits ? `<span class="goal-exec-more">+${fa(habits.length - maxHabits)}</span>` : ''}</div>` : '';

  const tasksHtml = openTasks.length ? `<div class="goal-exec-todos">${openTasks.slice(0, maxTasks).map(t => {
    const rep = _goalRepeatLabel(t.repeat, t.weekdays);
    return `<button type="button" class="goal-exec-todo" onclick="_toggleGoalCardTodo(${g.id},${t.id},event)" title="تیک زدن انجام کار">
      <span class="goal-exec-box"></span>
      <span class="goal-exec-title">${escapeHtml(t.title)}</span>
      ${rep ? `<span class="goal-exec-rep">🔁 ${escapeHtml(rep)}</span>` : ''}
    </button>`;
  }).join('')}${openTasks.length > maxTasks ? `<div class="goal-exec-more">+ ${fa(openTasks.length - maxTasks)} کار باز دیگر</div>` : ''}</div>` : '';

  return `<div class="goal-exec-strip">
    ${habitsHtml}
    ${tasksHtml}
    <div class="goal-exec-footer">
      <button type="button" class="goal-exec-add" onclick="openQuickGoalTodo(${g.id},event)">+ کار</button>
      <button type="button" class="goal-exec-add" onclick="openQuickGoalHabit(${g.id},event)">+ عادت</button>
    </div>
  </div>`;
}

function _goalWeekdaysPickerHtml(prefix, selectedStr = 'sat,mon,wed') {
  const chosen = new Set(String(selectedStr || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
  return `<div class="goal-wd-picker" id="${prefix}-wd-picker" role="group" aria-label="روزهای هفته">
    ${_GOAL_WEEKDAYS.map(([key, lbl]) => `<button type="button" class="goal-wd-btn${chosen.has(key) ? ' is-on' : ''}" data-wd="${key}" aria-pressed="${chosen.has(key)}" onclick="_toggleGoalWdBtn(this)">${lbl}</button>`).join('')}
  </div>`;
}
function _toggleGoalWdBtn(btn) {
  if (!btn) return;
  const on = btn.classList.toggle('is-on');
  btn.setAttribute('aria-pressed', String(on));
}
function _readGoalWeekdays(prefix) {
  const wrap = document.getElementById(prefix + '-wd-picker');
  if (!wrap) return '';
  return [...wrap.querySelectorAll('.goal-wd-btn.is-on')].map(b => b.dataset.wd).filter(Boolean).join(',');
}
function _onGoalRepeatChange(prefix) {
  const sel = document.getElementById(prefix + '-repeat');
  const wdWrap = document.getElementById(prefix + '-wd-wrap');
  if (wdWrap) wdWrap.hidden = sel?.value !== 'custom_weekdays';
}

function openQuickGoalTodo(goalId, event) {
  if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
  const g = (_db.goals || []).find(x => String(x.id) === String(goalId));
  if (!g) return;
  openModal('کار جدید برای هدف', `
    <div class="goal-quick-sub">🎯 ${escapeHtml(g.title)}</div>
    <div class="form-group">
      <label class="form-label" for="gqt-title">عنوان کار *</label>
      <input class="form-input" id="gqt-title" placeholder="مثلاً: جلسه تمرین قدرتی یا تماس با ۵ مشتری" autofocus>
    </div>
    <div class="form-group">
      <label class="form-label" for="gqt-repeat">تکرار</label>
      <select class="form-select" id="gqt-repeat" onchange="_onGoalRepeatChange('gqt')">
        <option value="none">یک‌باره (امروز)</option>
        <option value="custom_weekdays">چند روز در هفته</option>
        <option value="weekly">هفتگی (یک روز در هفته)</option>
      </select>
    </div>
    <div class="form-group" id="gqt-wd-wrap" hidden>
      <label class="form-label">روزهای اجرا</label>
      ${_goalWeekdaysPickerHtml('gqt', 'sat,mon,wed')}
    </div>`, [
    { label: 'ثبت کار', cls: 'btn-primary', action: `saveQuickGoalTodo(${g.id})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}
function saveQuickGoalTodo(goalId) {
  const title = (document.getElementById('gqt-title')?.value || '').trim();
  if (!title) { showToast('عنوان کار را بنویسید', 'error'); return; }
  const repeat = document.getElementById('gqt-repeat')?.value || 'none';
  const weekdays = repeat === 'custom_weekdays' ? _readGoalWeekdays('gqt') : '';
  if (repeat === 'custom_weekdays' && !weekdays) { showToast('حداقل یک روز هفته انتخاب کنید', 'error'); return; }
  const created = _createLinkedGoalTodo(goalId, title, 'action', { repeat, weekdays });
  if (!created) { showToast('این کار از قبل برای این هدف ثبت شده است', 'warning'); return; }
  if (typeof _syncTodoDelta === 'function') void _syncTodoDelta(created, 'create');
  _save();
  closeModal();
  if (currentPage === 'goals') renderGoals();
  showToast('کار به هدف و فهرست کارها اضافه شد ✓', 'success');
}
function openQuickGoalHabit(goalId, event) {
  if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
  const g = (_db.goals || []).find(x => String(x.id) === String(goalId));
  if (!g) return;
  openModal('عادت روزانه برای هدف', `
    <div class="goal-quick-sub">🎯 ${escapeHtml(g.title)}</div>
    <div class="form-group">
      <label class="form-label" for="gqh-title">نام عادت روزانه *</label>
      <input class="form-input" id="gqh-title" placeholder="مثلاً: ۲۰ دقیقه مطالعه یا ۱۵ دقیقه پیاده‌روی" autofocus>
    </div>
    <div class="form-group">
      <label class="form-label" for="gqh-time">ساعت یادآوری (اختیاری)</label>
      <input class="form-input" id="gqh-time" type="time" dir="ltr">
    </div>`, [
    { label: 'ثبت عادت', cls: 'btn-primary', action: `saveQuickGoalHabit(${g.id})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}
function saveQuickGoalHabit(goalId) {
  const title = (document.getElementById('gqh-title')?.value || '').trim();
  if (!title) { showToast('نام عادت را بنویسید', 'error'); return; }
  _habitsInit();
  const now = new Date().toISOString();
  _db.habits.push({
    id: _db._nextId.habits++,
    title,
    icon: '🔥',
    color: '#3ecf8e',
    time: document.getElementById('gqh-time')?.value || '',
    remind_min: 0,
    start_date: _todayJalaliStr ? _todayJalaliStr() : '',
    goal_id: +goalId,
    desc: '',
    created_at: now,
    updated_at: now,
  });
  _save();
  closeModal();
  if (currentPage === 'goals') renderGoals();
  showToast('عادت به هدف و صفحه عادت‌ها اضافه شد ✓', 'success');
}

function renderGoals() {
  _goalsInit();
  _scheduleGoalVisionPersist();
  _syncGoalAchievements();
  updateTopbarActions('');
  const pageBar = `<div class="tp-page-head-bar">
    <div class="tp-page-actions">
      <button class="btn btn-ghost btn-sm" onclick="openGoalsReportPicker()">📊 گزارش</button>
      <button class="btn btn-ghost btn-sm" data-ai-text${_aiTextHidden()} onclick="openGoalAi()">✨ هوش مصنوعی</button>
    </div>
    ${_teamPerm('goals') ? `<button class="btn btn-primary tp-mobile-fab" onclick="openAddGoal()">+ هدف جدید</button>` : ''}
  </div>`;

  const goals = _db.goals || [];
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);

  if (goals.length === 0) {
    setContent(`${pageBar}
      <div style="max-width:920px;margin:0 auto">
        ${_goalAiButtonHtml()}
        <div style="margin:40px auto;text-align:center;padding:40px 20px">
          <div style="font-size:56px;margin-bottom:16px">🎯</div>
          <h2 style="font-size:18px;font-weight:700;margin-bottom:8px;color:var(--text)">هنوز هدفی تعریف نکرده‌ای</h2>
          <p style="color:var(--text2);font-size:13px;margin-bottom:8px;line-height:1.8">
            اهداف بزرگ‌ات را از دکمه بالای صفحه ثبت کن. برای هر هدف می‌توانی مراحل، کارهای اجرایی و عادت روزانه بسازی.
          </p>
        </div>
      </div>`);
    return;
  }

  const statusColors = {
    active: { bg: 'rgba(96,165,250,.12)', color: '#60a5fa', label: 'در جریان' },
    done:   { bg: 'rgba(62,207,142,.12)', color: 'var(--green)', label: 'تکمیل شده' },
    paused: { bg: 'rgba(251,191,36,.12)', color: 'var(--amber)', label: 'متوقف' },
  };
  const diffColors = { easy: 'var(--green)', medium: 'var(--amber)', hard: 'var(--red)' };
  const diffLabels = { easy: 'آسان', medium: 'متوسط', hard: 'سخت' };

  const activeGoals = goals.filter(g => !_isGoalAchieved(g) && (g.status || 'active') === 'active');
  const doneGoals = goals.filter(g => _isGoalAchieved(g));
  const pausedGoals = goals.filter(g => !_isGoalAchieved(g) && g.status === 'paused');
  const activeCount = activeGoals.length;
  const doneCount = doneGoals.length;
  const pausedCount = pausedGoals.length;
  const avgActiveProgress = activeCount ? Math.round(activeGoals.reduce((s, g) => s + (g.progress || 0), 0) / activeCount) : null;

  if (_goalsStatusFilter === 'active' && activeCount === 0 && doneCount > 0) {
    _goalsStatusFilter = 'done';
  }

  const goalFilterTabs = [
    { key: 'active', label: 'در جریان', icon: '🚀', count: activeCount },
    { key: 'done', label: 'تکمیل‌شده و دستاوردها', icon: '🏆', count: doneCount },
    ...(pausedCount > 0 || _goalsStatusFilter === 'paused' ? [{ key: 'paused', label: 'متوقف', icon: '⏸', count: pausedCount }] : []),
    { key: 'all', label: 'همه', icon: '🎯', count: goals.length },
  ];
  const headerBarHTML = `
    <div class="goals-top-toolbar">
      <div class="goals-filter-bar" role="tablist" aria-label="فیلتر وضعیت اهداف">
        ${goalFilterTabs.map(tab => `<button type="button" role="tab" class="goals-filter-chip${_goalsStatusFilter === tab.key ? ' is-active' : ''}" aria-selected="${_goalsStatusFilter === tab.key}" onclick="setGoalsStatusFilter('${tab.key}')">${tab.icon} ${tab.label} <span>(${fa(tab.count)})</span></button>`).join('')}
      </div>
      <div class="goals-top-meta">
        <span class="goals-avg-pill" title="میانگین پیشرفت اهداف در جریان">📈 ${avgActiveProgress != null ? `${fa(avgActiveProgress)}٪` : '—'}</span>
        <button id="goals-view-toggle" type="button" onclick="_toggleGoalsView()" title="تغییر نما" class="goals-view-btn">
          <span id="goals-view-icon">${_goalsViewMode === 'compact' ? '📋' : '🗂'}</span><span id="goals-view-label">${_goalsViewMode === 'compact' ? 'نمای بازه‌ای' : 'نمای شبکه‌ای'}</span>
        </button>
      </div>
    </div>`;

  const filteredGoals = _goalsStatusFilter === 'active' ? activeGoals
    : _goalsStatusFilter === 'done' ? doneGoals
    : _goalsStatusFilter === 'paused' ? pausedGoals
    : goals;

  const todayGoal = activeGoals.slice().sort((a, b) => {
    const stepDiff = (_goalHasStepToday(a) ? 1 : 0) - (_goalHasStepToday(b) ? 1 : 0);
    if (stepDiff) return stepDiff;
    return (a.progress || 0) - (b.progress || 0);
  })[0];
  const todayStepped = todayGoal ? _goalHasStepToday(todayGoal) : false;
  const todayWidgetHTML = todayGoal && (_goalsStatusFilter === 'active' || _goalsStatusFilter === 'all') ? `
    <div class="goal-today-banner" onclick="openGoalDetail(${todayGoal.id})">
      <div class="goal-today-info">
        <span class="goal-today-kicker">${todayStepped ? 'گام امروز ثبت شد ✓' : 'پیشنهاد امروز'}</span>
        <strong class="goal-today-title">${escapeHtml(todayGoal.icon || '🎯')} ${escapeHtml(todayGoal.title)}</strong>
      </div>
      ${todayStepped
        ? `<span class="goal-today-step-done">✓ ثبت شد</span>`
        : `<button type="button" class="btn btn-primary btn-sm goal-today-step-btn" onclick="quickGoalStepToday(${todayGoal.id},event)">✓ گام امروز</button>`}
    </div>` : '';

  const goalDeadlineHtml = (g, daysLeft) => {
    if (_isGoalAchieved(g)) {
      const doneDate = g.completed_date_jalali ? ` · ${DateService.disp(g.completed_date_jalali)}` : '';
      return `<span style="font-size:11px;font-weight:700;color:var(--green)">✓ تکمیل شد${doneDate}</span>`;
    }
    if (!g.deadline) return '';
    const clr = daysLeft !== null && daysLeft < 0 ? 'var(--red)' : daysLeft !== null && daysLeft <= 7 ? 'var(--amber)' : 'var(--text3)';
    return `<span style="font-size:11px;font-weight:600;color:${clr}">⏳ ${_formatDaysLeft(daysLeft, fa)}</span>`;
  };

  const renderGoalCard = (g) => {
    const achieved = _isGoalAchieved(g);
    const sc = achieved ? statusColors.done : (statusColors[g.status || 'active'] || statusColors.active);
    const progress = achieved ? 100 : (g.progress || 0);
    const progressColor = progress >= 100 ? 'var(--green)' : progress >= 60 ? 'var(--accent)' : '#60a5fa';
    const milestones = g.milestones || [];
    const doneMilestones = milestones.filter(m => m.done).length;
    const daysLeft = _goalDaysLeft(g.deadline);
    const pace = _goalPace(g);

    let urgencyColor = 'var(--border)';
    if (!achieved && daysLeft !== null) {
      if (daysLeft < 0) urgencyColor = 'rgba(239,68,68,.5)';
      else if (daysLeft <= 3) urgencyColor = 'rgba(239,68,68,.4)';
      else if (daysLeft <= 7) urgencyColor = 'rgba(251,191,36,.4)';
      else if (daysLeft <= 30) urgencyColor = 'rgba(96,165,250,.35)';
      else urgencyColor = 'rgba(62,207,142,.3)';
    } else if (achieved) {
      urgencyColor = 'rgba(62,207,142,.35)';
    }

    const msPreview = milestones.slice(0, 4).map((m, i) => `
      <div onclick="event.stopPropagation();toggleMilestone(${g.id},${i})" style="display:flex;align-items:center;gap:8px;padding:5px 0;cursor:pointer">
        <div style="width:16px;height:16px;border-radius:5px;flex-shrink:0;display:flex;align-items:center;justify-content:center;
          background:${m.done?'var(--green)':'transparent'};border:2px solid ${m.done?'var(--green)':'var(--border2)'}">
          ${m.done?'<span style="color:white;font-size:10px">✓</span>':''}
        </div>
        <span style="font-size:11.5px;${m.done?'text-decoration:line-through;color:var(--text3)':'color:var(--text2)'}">${escapeHtml(m.title)}</span>
      </div>`).join('');

    return `<div style="background:var(--bg2);border:1px solid ${urgencyColor};border-radius:14px;padding:16px;margin-bottom:12px;cursor:pointer;transition:border-color .15s"
      onclick="openGoalDetail(${g.id})"
      onmouseenter="_tpStyle(this,'borderColor','rgba(62,207,142,.6)')"
      onmouseleave="_tpStyle(this,'borderColor','${urgencyColor}')">
      <div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:10px">
        ${_goalTickCheckboxHtml(g, 28)}
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
            <span style="font-size:15px;font-weight:700;color:var(--text)">${escapeHtml(g.title)}</span>
            <span style="font-size:10px;padding:2px 9px;border-radius:20px;background:${sc.bg};color:${sc.color};font-weight:600">${escapeHtml(sc.label)}</span>
            ${g.difficulty ? `<span style="font-size:10px;padding:2px 8px;border-radius:20px;background:var(--bg3);color:${diffColors[g.difficulty] || 'var(--text2)'}">⚡ ${diffLabels[g.difficulty] || g.difficulty}</span>` : ''}
            <span style="font-size:10px;padding:2px 8px;border-radius:20px;background:rgba(124,106,247,.10);color:var(--accent2);font-weight:700">${_goalPeriodMeta(_goalPeriod(g)).icon} ${_goalPeriodMeta(_goalPeriod(g)).label}</span>
          </div>
          ${g.category ? `<span style="font-size:11px;color:var(--text3)">${escapeHtml(g.category)}</span>` : ''}
        </div>
        <div style="text-align:center;flex-shrink:0;display:flex;flex-direction:column;align-items:center;gap:6px">
          ${_goalPinButtonHtml(g)}
          <div style="font-size:20px;font-weight:800;color:${progressColor}">${fa(progress)}٪</div>
        </div>
      </div>

      <div style="margin-bottom:10px">
        <div style="height:10px;background:var(--bg4);border-radius:6px;overflow:hidden">
          <div style="height:100%;width:${progress}%;background:${progressColor};border-radius:6px;transition:width .5s"></div>
        </div>
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:8px">
        ${goalDeadlineHtml(g, daysLeft)}
        ${_goalHasStepToday(g) && !achieved ? `<span style="font-size:11px;padding:2px 9px;border-radius:20px;background:rgba(124,106,247,.12);color:var(--accent2);font-weight:700">گام امروز ✓</span>` : ''}
        ${milestones.length > 0 ? `<span style="font-size:11px;color:var(--text3)">🏁 ${fa(doneMilestones)}/${fa(milestones.length)} مرحله</span>` : ''}
        ${!achieved ? `<span style="font-size:11px;padding:2px 9px;border-radius:20px;background:rgba(255,255,255,.05);color:${pace.color};font-weight:700">${pace.label}</span>` : ''}
        <span onclick="event.stopPropagation();openGoalJourneyReport(${g.id})" style="cursor:pointer;font-size:11px;padding:2px 9px;border-radius:20px;background:rgba(124,106,247,.12);color:var(--accent2);font-weight:600">📊 گزارش</span>
      </div>

      ${_goalCardExecutionHtml(g, false)}
      ${msPreview ? `<div style="border-top:1px solid var(--border);padding-top:8px;margin-top:8px">${msPreview}</div>` : ''}
      ${g.why ? `<div style="background:rgba(62,207,142,.07);border-radius:8px;padding:7px 10px;margin-top:8px;font-size:11.5px;color:var(--text2);line-height:1.6">💡 ${escapeHtml(g.why)}</div>` : ''}
    </div>`;
  };

  const firstOpenKey = GOAL_PERIODS.find(p => filteredGoals.some(g => _goalPeriod(g) === p.key))?.key;
  const html = filteredGoals.length ? GOAL_PERIODS.map(period => {
    const periodGoals = filteredGoals.filter(g => _goalPeriod(g) === period.key).slice().sort(_sortGoalsNewestFirst);
    if (!periodGoals.length) return '';
    const defaultOpen = period.key === firstOpenKey;
    const open = _goalPeriodIsOpen(period.key, defaultOpen);
    return `
      <section class="goals-period-section" style="margin-bottom:12px;background:var(--bg2);border:1px solid var(--border);border-radius:14px;overflow:hidden">
        <button type="button" id="goals-period-trigger-${period.key}" aria-expanded="${open}" onclick="toggleGoalPeriod('${period.key}', ${defaultOpen})"
          style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border:none;background:transparent;color:inherit;cursor:pointer;font-family:var(--font);text-align:right">
          <span style="display:flex;align-items:center;gap:8px;min-width:0">
            <span id="goals-period-chevron-${period.key}" style="font-size:16px;color:var(--text3);width:16px;flex-shrink:0">${open ? '⌄' : '‹'}</span>
            <h3 style="font-size:14px;font-weight:900;color:var(--text);margin:0">${escapeHtml(period.icon)} اهداف ${escapeHtml(period.label)}</h3>
          </span>
          <span style="font-size:11px;color:var(--text3);flex-shrink:0">${fa(periodGoals.length)} هدف</span>
        </button>
        <div id="goals-period-body-${period.key}" ${open ? '' : 'hidden'} style="padding:0 12px 12px">
          ${periodGoals.map(renderGoalCard).join('')}
        </div>
      </section>`;
  }).join('') : `<div style="text-align:center;color:var(--text3);font-size:13px;padding:28px 16px">هدفی در این وضعیت ثبت نشده است.</div>`;

  const sortCompactGoals = (a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    if (a.pinned && b.pinned) return _sortPinnedGoals(a, b);
    return _sortGoalsNewestFirst(a, b);
  };
  const renderCompactCard = (g) => {
    const achieved = _isGoalAchieved(g);
    const sc = achieved ? statusColors.done : (statusColors[g.status || 'active'] || statusColors.active);
    const progress = achieved ? 100 : (g.progress || 0);
    const progressColor = progress >= 100 ? 'var(--green)' : progress >= 60 ? 'var(--accent)' : '#60a5fa';
    const daysLeft = _goalDaysLeft(g.deadline);
    const milestones = g.milestones || [];
    const doneMilestones = milestones.filter(m => m.done).length;
    return `<div class="goal-clean-card" onclick="openGoalDetail(${g.id})">
      <div style="display:flex;align-items:flex-start;gap:10px">
        ${_goalTickCheckboxHtml(g, 26)}
        <div style="flex:1;min-width:0">
          <div style="font-size:13.5px;font-weight:700;color:var(--text);line-height:1.5">${escapeHtml(g.title)}</div>
          <div style="display:flex;align-items:center;gap:6px;margin-top:4px;flex-wrap:wrap">
            <span style="font-size:10px;padding:2px 8px;border-radius:20px;background:${sc.bg};color:${sc.color};font-weight:600">${escapeHtml(sc.label)}</span>
            ${g.category ? `<span style="font-size:10px;color:var(--text3)">${escapeHtml(g.category)}</span>` : ''}
            <span style="font-size:10px;color:var(--accent2)">${_goalPeriodMeta(_goalPeriod(g)).icon} ${_goalPeriodMeta(_goalPeriod(g)).label}</span>
          </div>
        </div>
        <div style="text-align:center;flex-shrink:0;display:flex;flex-direction:column;align-items:center;gap:4px">
          ${_goalPinButtonHtml(g)}
          <div style="font-size:17px;font-weight:800;color:${progressColor}">${fa(progress)}٪</div>
        </div>
      </div>
      <div style="height:7px;background:var(--bg4);border-radius:4px;overflow:hidden">
        <div style="height:100%;width:${progress}%;background:${progressColor};border-radius:4px;transition:width .4s"></div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        ${goalDeadlineHtml(g, daysLeft)}
        ${_goalHasStepToday(g) && !achieved ? `<span style="font-size:11px;color:var(--accent2);font-weight:700">گام امروز ✓</span>` : ''}
        ${milestones.length > 0 ? `<span style="font-size:11px;color:var(--text3)">🏁 ${fa(doneMilestones)}/${fa(milestones.length)}</span>` : ''}
      </div>
      ${_goalCardExecutionHtml(g, true)}
    </div>`;
  };

  const sortedCompactGoals = filteredGoals.slice().sort(sortCompactGoals);
  const compactGridHTML = sortedCompactGoals.length
    ? `<div class="goals-clean-grid">${sortedCompactGoals.map(renderCompactCard).join('')}</div>`
    : `<div style="text-align:center;color:var(--text3);font-size:13px;padding:28px 16px">هدفی در این وضعیت ثبت نشده است.</div>`;

  const achievementsSection = _goalsStatusFilter === 'done' ? _goalAchievementsHtml() : '';

  setContent(`${pageBar}
    <div class="goals-page-wrap${_goalsViewMode === 'compact' ? ' is-compact' : ''}">
      ${headerBarHTML}
      ${todayWidgetHTML}
      ${achievementsSection}
      <div id="goals-compact-view" style="display:${_goalsViewMode === 'compact' ? 'block' : 'none'};margin-bottom:16px">
        ${compactGridHTML}
      </div>
      <div id="goals-full-view" style="display:${_goalsViewMode === 'compact' ? 'none' : 'block'}">
        ${html}
      </div>
    </div>`);
}

function _toggleHabitsView() {
  _habitsViewMode = _habitsViewMode === 'compact' ? 'full' : 'compact';
  try { localStorage.setItem('tp_habits_view', _habitsViewMode); } catch {}
  const compact = document.getElementById('habits-compact-view');
  const full = document.getElementById('habits-full-view');
  const icon = document.getElementById('habits-view-icon');
  const label = document.getElementById('habits-view-label');
  if (!compact || !full) return;
  compact.style.display = _habitsViewMode === 'compact' ? 'block' : 'none';
  full.style.display = _habitsViewMode === 'compact' ? 'none' : 'block';
  if (icon) icon.textContent = _habitsViewMode === 'compact' ? '📋' : '🗂';
  if (label) label.textContent = _habitsViewMode === 'compact' ? 'نمای جزئیات' : 'نمای شبکه‌ای';
}

function _toggleGoalsView() {
  _goalsViewMode = _goalsViewMode === 'compact' ? 'full' : 'compact';
  try { localStorage.setItem('tp_goals_view', _goalsViewMode); } catch {}
  const compact = document.getElementById('goals-compact-view');
  const full = document.getElementById('goals-full-view');
  const icon = document.getElementById('goals-view-icon');
  const label = document.getElementById('goals-view-label');
  if (!compact || !full) return;
  compact.style.display = _goalsViewMode === 'compact' ? 'block' : 'none';
  full.style.display = _goalsViewMode === 'compact' ? 'none' : 'block';
  compact.closest('.goals-page-wrap')?.classList.toggle('is-compact', _goalsViewMode === 'compact');
  if (icon) icon.textContent = _goalsViewMode === 'compact' ? '📋' : '🗂';
  if (label) label.textContent = _goalsViewMode === 'compact' ? 'نمای بازه‌ای' : 'نمای شبکه‌ای';
}

function _goalPathDraft(prefix) {
  window._goalFormPath = window._goalFormPath || {};
  if (!window._goalFormPath[prefix]) window._goalFormPath[prefix] = { actions: [], micros: [] };
  return window._goalFormPath[prefix];
}

function _resetGoalPathDraft(prefix) {
  window._goalFormPath = window._goalFormPath || {};
  window._goalFormPath[prefix] = { actions: [], micros: [] };
}

function _goalPathTitleKey(title) {
  if (typeof _todoNormalizedTitle === 'function') return _todoNormalizedTitle(title);
  return String(title || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

// یک ردیف قابل ویرایش در فرم هدف (مرحله، اقدام یا اقدامک)
function _goalRowHtml(value, label, editAction, removeAction, tag = '') {
  return `<div class="goal-row">
    <input class="form-input" value="${escapeHtml(value)}" aria-label="${label}" oninput="${editAction}">
    ${tag ? `<span class="goal-row-tag">${tag}</span>` : ''}
    <button type="button" class="goal-row-del" onclick="${removeAction}" aria-label="حذف ${label}" title="حذف">×</button>
  </div>`;
}

// خانه‌ی خالی فقط با لمس «+ افزودن» باز می‌شود.
function _goalAddRowHtml(inputId, label, placeholder, addAction) {
  return `<div class="goal-add">
    <button type="button" class="goal-add-btn" onclick="_goalOpenAddRow('${inputId}',this)">+ ${label}</button>
    <div class="goal-row" hidden>
      <input class="form-input" id="${inputId}" aria-label="${label}" placeholder="${placeholder}" onkeydown="if(event.key==='Enter'){event.preventDefault();${addAction}}">
      <button type="button" class="btn btn-ghost btn-sm" onclick="${addAction}">افزودن</button>
    </div>
  </div>`;
}

function _goalOpenAddRow(inputId, button) {
  const input = document.getElementById(inputId);
  if (!input) return;
  button.hidden = true;
  const wrap = input.closest('.goal-path-compose') || input.parentElement;
  if (wrap) wrap.hidden = false;
  input.focus();
}

function _goalPathItemObj(item) {
  if (item && typeof item === 'object') {
    return { title: String(item.title || ''), repeat: item.repeat || 'none', weekdays: item.weekdays || '' };
  }
  return { title: String(item || ''), repeat: 'none', weekdays: '' };
}
function _editGoalPathItem(prefix, listKey, idx, value) {
  const list = _goalPathDraft(prefix)[listKey];
  if (!list || idx >= list.length) return;
  const cur = _goalPathItemObj(list[idx]);
  list[idx] = { ...cur, title: value };
}

function _editGoalPartItem(prefix, idx, value) {
  const part = _goalPartsDraft(prefix)[idx];
  if (part) part.title = value;
}

function _renderGoalPathDraft(prefix) {
  const draft = _goalPathDraft(prefix);
  const rows = (listKey, label, defaultTag) => draft[listKey].map((raw, i) => {
    const item = _goalPathItemObj(raw);
    const rep = _goalRepeatLabel(item.repeat, item.weekdays);
    const tag = rep ? `🔁 ${rep}` : defaultTag;
    return _goalRowHtml(item.title, label + ' ' + (i + 1),
      `_editGoalPathItem('${prefix}','${listKey}',${i},this.value)`, `_removeGoalPathItem('${prefix}','${listKey}',${i})`, tag);
  }).join('');
  const actionsEl = document.getElementById(prefix + '-path-actions-list');
  const microsEl = document.getElementById(prefix + '-path-micros-list');
  if (actionsEl) actionsEl.innerHTML = rows('actions', 'کار', '');
  if (microsEl) microsEl.innerHTML = rows('micros', 'کار فوری', 'فوری');
  _refreshGoalFormCompletion(prefix);
}

function _addGoalPathItem(prefix, kind) {
  const inputId = prefix + '-path-' + kind;
  const input = document.getElementById(inputId);
  const title = (input?.value || '').trim();
  if (!title) { showToast('عنوان کار را بنویس', 'error'); return; }
  const draft = _goalPathDraft(prefix);
  const listKey = kind === 'micro' ? 'micros' : 'actions';
  const max = 5;
  if (draft[listKey].length >= max) {
    showToast('در ساخت هدف حداکثر ۵ کار می‌توان اضافه کرد', 'warning');
    return;
  }
  const key = _goalPathTitleKey(title);
  if (draft[listKey].some(x => _goalPathTitleKey(_goalPathItemObj(x).title) === key)) {
    showToast('این کار را همین الان اضافه کردی', 'warning');
    return;
  }
  const repEl = document.getElementById(prefix + '-path-repeat');
  const repeat = kind === 'action' ? (repEl?.value || 'none') : 'none';
  const weekdays = repeat === 'custom_weekdays' ? _readGoalWeekdays(prefix + '-path') : '';
  if (repeat === 'custom_weekdays' && !weekdays) {
    showToast('حداقل یک روز هفته انتخاب کن', 'error');
    return;
  }
  draft[listKey].push({ title, repeat, weekdays });
  if (input) input.value = '';
  _renderGoalPathDraft(prefix);
}

function _removeGoalPathItem(prefix, listKey, idx) {
  const draft = _goalPathDraft(prefix);
  if (!draft[listKey]) return;
  draft[listKey].splice(idx, 1);
  _renderGoalPathDraft(prefix);
}

function _flushGoalPathInputs(prefix) {
  ['action', 'micro'].forEach(kind => {
    const input = document.getElementById(prefix + '-path-' + kind);
    const title = (input?.value || '').trim();
    if (!title) return;
    const draft = _goalPathDraft(prefix);
    const listKey = kind === 'micro' ? 'micros' : 'actions';
    if (draft[listKey].length >= 5) return;
    const key = _goalPathTitleKey(title);
    if (draft[listKey].some(x => _goalPathTitleKey(_goalPathItemObj(x).title) === key)) return;
    const repEl = document.getElementById(prefix + '-path-repeat');
    const repeat = kind === 'action' ? (repEl?.value || 'none') : 'none';
    const weekdays = repeat === 'custom_weekdays' ? _readGoalWeekdays(prefix + '-path') : '';
    draft[listKey].push({ title, repeat: repeat === 'custom_weekdays' && !weekdays ? 'none' : repeat, weekdays });
    input.value = '';
  });
}

function _goalLinkedTasks(goalId) {
  if (typeof _todosInit === 'function') _todosInit();
  return (_db.todos || []).filter(t => t.goal_id === goalId && !t.archived);
}

function _goalActionKind(t) {
  if (t?.goal_action_kind === 'micro' || t?.goal_action_kind === 'action') return t.goal_action_kind;
  const today = typeof _todayJalaliStr === 'function' ? _todayJalaliStr() : '';
  if (today && (t.date_jalali === today || t.scheduled_date === today)) return 'micro';
  return 'action';
}

function _createLinkedGoalTodo(goalId, title, kind, schedule = {}) {
  if (typeof _todosInit === 'function') _todosInit();
  const trimmed = String(title || '').trim();
  if (!trimmed || !goalId) return null;
  const key = _goalPathTitleKey(trimmed);
  const dup = _goalLinkedTasks(goalId).some(t => _goalPathTitleKey(t.title) === key);
  if (dup) return null;
  const today = (typeof _todayJalaliStr === 'function' ? _todayJalaliStr() : '') || '';
  const isMicro = kind === 'micro';
  const repeat = ['none', 'weekly', 'custom_weekdays'].includes(schedule?.repeat) ? schedule.repeat : 'none';
  const weekdays = repeat === 'custom_weekdays' ? String(schedule?.weekdays || '') : '';
  const dateJalali = today;
  const now = new Date().toISOString();
  const todo = {
    id: _allocateTodoId(),
    title: trimmed,
    note: '',
    manager_note: '',
    assignee_id: null,
    assignee_email: '',
    visibility: 'private',
    shared_with: [],
    requires_report: 'none',
    requires_attachment: 'none',
    requires_approval: false,
    owner_id: (typeof _todoActiveOwnerId === 'function' && _todoActiveOwnerId()) || 'local-owner',
    created_by: _sbUser?.id || 'local-owner',
    created_by_name: _sbUser?.name || '',
    date_jalali: dateJalali,
    scheduled_date: dateJalali,
    scheduledDate: dateJalali,
    occurrence_date: dateJalali,
    time: '',
    duration_min: 0,
    repeat,
    weekdays,
    priority: isMicro ? 'high' : 'medium',
    category: 'personal',
    goal_id: +goalId,
    goal_action_kind: isMicro ? 'micro' : 'action',
    remind_min: 0,
    sync_gcal: false,
    gcal_event_id: null,
    gcal_calendar_id: null,
    done: false,
    done_at: null,
    completedAt: null,
    completed_at: null,
    archived: false,
    status: 'pending',
    created_at: now,
    updated_at: now,
  };
  _db.todos.push(todo);
  return todo;
}

function _commitGoalPathTodos(goalId, prefix) {
  _flushGoalPathInputs(prefix);
  const draft = _goalPathDraft(prefix);
  const created = [];
  (draft.actions || []).forEach(raw => {
    const item = _goalPathItemObj(raw);
    const todo = _createLinkedGoalTodo(goalId, item.title, 'action', { repeat: item.repeat, weekdays: item.weekdays });
    if (todo) created.push(todo);
  });
  (draft.micros || []).forEach(raw => {
    const item = _goalPathItemObj(raw);
    const todo = _createLinkedGoalTodo(goalId, item.title, 'micro');
    if (todo) created.push(todo);
  });
  _resetGoalPathDraft(prefix);
  return created;
}

function _syncGoalProgressFromLinkedWork(goalId) {
  const g = (_db.goals || []).find(x => String(x.id) === String(goalId));
  if (!g || _isGoalAchieved(g) || _goalHasStepToday(g)) return;
  const hasDone = _goalLinkedTasks(g.id).some(t => t.done);
  if (hasDone) {
    _recordGoalStep(g, null);
    _save();
  }
}

function _goalLinkedPathPreviewHtml(g) {
  if (!g || !g.id) return '';
  const tasks = _goalLinkedTasks(g.id);
  if (!tasks.length) return '';
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const open = tasks.filter(t => !t.done).length;
  return `<div style="font-size:11px;color:var(--text3);line-height:1.8;margin-bottom:10px">الان ${fa(tasks.length)} کار لینک‌شده داری · ${fa(open)} باز.</div>`;
}

function _goalPathComposerHtml(prefix, g) {
  if (prefix === 'ach') return '';
  return `
    <section class="goal-sec">
      <h3>${prefix === 'eg' ? 'کار تازه برای این هدف' : 'کارهای اجرایی این هدف'}</h3>
      <p class="goal-hint">به فهرست کارهایت اضافه می‌شود (یک‌باره یا با تکرار هفتگی).</p>
      ${_goalLinkedPathPreviewHtml(g)}
      <div id="${prefix}-path-actions-list"></div>
      <div id="${prefix}-path-micros-list"></div>
      <div class="goal-add-line goal-path-add-box">
        <div class="goal-add">
          <button type="button" class="goal-add-btn" onclick="_goalOpenAddRow('${prefix}-path-action',this)">+ افزودن کار</button>
          <div class="goal-path-compose" hidden>
            <div class="goal-row">
              <input class="form-input" id="${prefix}-path-action" aria-label="عنوان کار" placeholder="مثلاً: جلسه تمرین قدرتی یا تماس با ۵ مشتری" onkeydown="if(event.key==='Enter'){event.preventDefault();_addGoalPathItem('${prefix}','action')}">
              <select class="form-select goal-repeat-sel" id="${prefix}-path-repeat" aria-label="تکرار کار" onchange="_onGoalRepeatChange('${prefix}-path')">
                <option value="none">یک‌باره</option>
                <option value="custom_weekdays">چند روز هفته</option>
                <option value="weekly">هفتگی</option>
              </select>
              <button type="button" class="btn btn-ghost btn-sm" onclick="_addGoalPathItem('${prefix}','action')">افزودن</button>
            </div>
            <div class="goal-path-wd-wrap" id="${prefix}-path-wd-wrap" hidden>
              ${_goalWeekdaysPickerHtml(prefix + '-path', 'sat,mon,wed')}
            </div>
          </div>
        </div>
      </div>
    </section>`;
}

function addGoalFormHabitRow() {
  const sec = document.getElementById('goal-ai-habits');
  if (!sec) return;
  const idx = sec.querySelectorAll('[data-ai-habit]').length + 1;
  const row = document.createElement('div');
  row.className = 'goal-row goal-habit-row';
  row.dataset.aiHabit = '🔥';
  row.innerHTML = `<label><input type="checkbox" data-ai-habit-on checked aria-label="ثبت عادت ${idx}"> 🔥</label>
    <input class="form-input" data-ai-habit-title value="" maxlength="100" placeholder="مثلاً: ۲۰ دقیقه مطالعه روزانه" aria-label="نام عادت ${idx}">
    <input class="form-input" data-ai-habit-time type="time" dir="ltr" aria-label="ساعت عادت ${idx}">`;
  const btnWrap = sec.querySelector('.goal-habit-add-wrap');
  if (btnWrap) sec.insertBefore(row, btnWrap);
  else sec.appendChild(row);
  row.querySelector('[data-ai-habit-title]')?.focus();
}

function _goalHabitsComposerHtml(prefix, g) {
  if (prefix !== 'goal') return g.ai_habits_html || '';
  const addBtn = `<div class="goal-habit-add-wrap"><button type="button" class="goal-add-btn" onclick="addGoalFormHabitRow()">+ افزودن عادت روزانه</button></div>`;
  if (g.ai_habits_html) {
    return g.ai_habits_html.replace(/<\/section>\s*$/, addBtn + '</section>');
  }
  return `<section class="goal-sec" id="goal-ai-habits">
    <h3>عادت‌های روزانه این هدف</h3>
    <p class="goal-hint">فقط تیک‌خورده‌ها در صفحه عادت‌ها ثبت می‌شوند و به این هدف وصل می‌شوند.</p>
    ${addBtn}
  </section>`;
}

function _goalPartsDraft(prefix) {
  window._goalFormParts = window._goalFormParts || {};
  if (!window._goalFormParts[prefix]) window._goalFormParts[prefix] = [];
  return window._goalFormParts[prefix];
}
function _resetGoalPartsDraft(prefix, milestones) {
  window._goalFormParts = window._goalFormParts || {};
  window._goalFormParts[prefix] = (milestones || []).map(m => ({ title: String(m.title || '').trim(), done: !!m.done })).filter(m => m.title);
}
function _renderGoalPartsDraft(prefix) {
  const list = document.getElementById(prefix + '-parts-list');
  if (!list) return;
  list.innerHTML = _goalPartsDraft(prefix).map((m, i) => _goalRowHtml(m.title, 'مرحله ' + (i + 1),
    `_editGoalPartItem('${prefix}',${i},this.value)`, `_removeGoalPartItem('${prefix}',${i})`, m.done ? '✓ انجام شد' : '')).join('');
  _refreshGoalFormCompletion(prefix);
}
function _addGoalPartItem(prefix) {
  const input = document.getElementById(prefix + '-part');
  const title = (input?.value || '').trim();
  if (!title) { showToast('عنوان مرحله را بنویس', 'error'); return; }
  const draft = _goalPartsDraft(prefix);
  if (draft.length >= 12) { showToast('حداکثر ۱۲ مرحله برای هر هدف', 'warning'); return; }
  const key = _goalPathTitleKey(title);
  if (draft.some(x => _goalPathTitleKey(x.title) === key)) {
    showToast('این مرحله را همین الان اضافه کردی', 'warning');
    return;
  }
  draft.push({ title, done: false });
  if (input) input.value = '';
  _renderGoalPartsDraft(prefix);
}
function _removeGoalPartItem(prefix, idx) {
  const draft = _goalPartsDraft(prefix);
  draft.splice(idx, 1);
  _renderGoalPartsDraft(prefix);
}
function _flushGoalPartInput(prefix) {
  const input = document.getElementById(prefix + '-part');
  const title = (input?.value || '').trim();
  if (!title) return;
  const draft = _goalPartsDraft(prefix);
  if (draft.length >= 12) return;
  const key = _goalPathTitleKey(title);
  if (draft.some(x => _goalPathTitleKey(x.title) === key)) return;
  draft.push({ title, done: false });
  input.value = '';
}
function _readGoalParts(prefix) {
  _flushGoalPartInput(prefix);
  return _goalPartsDraft(prefix).map(m => ({ title: String(m.title || '').trim(), done: !!m.done })).filter(m => m.title);
}
function _goalPartsComposerHtml(prefix, g) {
  if (prefix === 'ach') return '';
  return `
    <section class="goal-sec">
      <h3>مرحله‌ها</h3>
      <div id="${prefix}-parts-list"></div>
      ${_goalAddRowHtml(prefix + '-part', 'مرحله', 'مثلاً: پیگیری مشتریان قبلی', `_addGoalPartItem('${prefix}')`)}
    </section>`;
}

function _goalFormCompletion(prefix) {
  const draft = window._goalFormPath && window._goalFormPath[prefix];
  const hasPath = !!(draft && ((draft.actions && draft.actions.length) || (draft.micros && draft.micros.length)
    || document.getElementById(prefix + '-path-action')?.value.trim()
    || document.getElementById(prefix + '-path-micro')?.value.trim()));
  const partsDraft = window._goalFormParts && window._goalFormParts[prefix];
  const hasParts = !!(partsDraft && partsDraft.length) || !!document.getElementById(prefix + '-part')?.value.trim();
  const checks = [
    !!document.getElementById(prefix + '-title')?.value.trim(),
    !!document.getElementById(prefix + '-category')?.value.trim(),
    !!document.getElementById(prefix + '-icon')?.value.trim(),
    !!document.getElementById(prefix + '-why')?.value.trim(),
    hasParts,
    hasPath,
    !!document.getElementById(prefix + '-vision')?.value.trim(),
    !!readCalendarDateField(prefix + '-deadline'),
    !!((window._goalFormVisionAssets && window._goalFormVisionAssets[prefix] || []).length)
  ];
  return Math.round(checks.filter(Boolean).length / checks.length * 100);
}

function _goalMusicOptions(selected) {
  const opts = [
    ['none','بدون موسیقی'],
    ['preset:calm','🌿 آرامش'],
    ['preset:inspire','✨ انگیزشی'],
    ['preset:nature','🌊 طبیعت'],
    ['preset:rain','🌧 باران'],
    ['preset:piano','🎹 پیانو'],
    ['custom','آپلود / لینک اختصاصی'],
  ];
  return opts.map(([v,l]) => `<option value="${v}" ${selected===v?'selected':''}>${l}</option>`).join('');
}

const GOAL_CATEGORY_PRESETS = [
  { label:'سلامتی', icon:'💪', hint:'بدن، انرژی، تغذیه' },
  { label:'رابطه عاطفی', icon:'❤️', hint:'عشق، صمیمیت، همراهی' },
  { label:'رابطه خانوادگی', icon:'👨‍👩‍👧', hint:'خانواده، والدین، فرزندان' },
  { label:'آرامش', icon:'🌿', hint:'ذهن آرام، تنفس، تعادل' },
  { label:'شخصیت', icon:'🧠', hint:'رشد فردی و هویت' },
  { label:'سبک زندگی', icon:'🏡', hint:'خانه، سفر، کیفیت زندگی' },
  { label:'ایمان', icon:'🤲', hint:'معنا، معنویت، باور' },
  { label:'درآمد و کسب‌وکار', icon:'💼', hint:'پول، فروش، رشد شغلی' },
];

const GOAL_ICON_PRESETS = ['🎯','🚀','💪','❤️','👨‍👩‍👧','🌿','🧠','🏡','🤲','💼','💰','📚','✨','🏆','🔥','🧘','🌱','🛡️'];

function _goalCategoryPickerHtml(prefix, value) {
  const current = value || '';
  const preset = GOAL_CATEGORY_PRESETS.some(c => c.label === current);
  const customOpen = current && !preset;
  const options = GOAL_CATEGORY_PRESETS.map(c =>
    `<option value="${escapeHtml(c.label)}" ${current === c.label ? 'selected' : ''}>${escapeHtml(c.icon)} ${escapeHtml(c.label)}</option>`
  ).join('');
  return `
    <div class="form-group">
      <label class="form-label">دسته‌بندی</label>
      <input type="hidden" id="${prefix}-category" value="${escapeHtml(current)}">
      <select class="form-select" id="${prefix}-category-select" onchange="_syncGoalCategorySelect('${prefix}')">
        <option value="" ${current ? '' : 'selected'}>انتخاب دسته‌بندی</option>
        ${options}
        <option value="__custom__" ${customOpen ? 'selected' : ''}>✏️ دلخواه</option>
      </select>
      <input class="form-input" id="${prefix}-category-custom" value="${customOpen ? escapeHtml(current) : ''}" placeholder="نام دسته‌بندی دلخواه" style="display:${customOpen ? 'block' : 'none'};margin-top:8px" oninput="_syncGoalCustomCategory('${prefix}')">
    </div>`;
}

function _goalIconPickerHtml(prefix, value) {
  const current = value || '🎯';
  const preset = GOAL_ICON_PRESETS.includes(current);
  const customOpen = current && !preset;
  const options = GOAL_ICON_PRESETS.map(icon =>
    `<option value="${escapeHtml(icon)}" ${current === icon ? 'selected' : ''}>${icon}</option>`
  ).join('');
  return `
    <div class="form-group">
      <label class="form-label">آیکون هدف</label>
      <input type="hidden" id="${prefix}-icon" value="${escapeHtml(current)}">
      <select class="form-select" id="${prefix}-icon-select" onchange="_syncGoalIconSelect('${prefix}')" style="font-size:18px;text-align:center">
        ${options}
        <option value="__custom__" ${customOpen ? 'selected' : ''}>✏️ دلخواه</option>
      </select>
      <input class="form-input" id="${prefix}-icon-custom" value="${customOpen ? escapeHtml(current) : ''}" placeholder="آیکون دلخواه" style="display:${customOpen ? 'block' : 'none'};margin-top:8px;text-align:center;font-size:20px" oninput="_syncGoalCustomIcon('${prefix}')">
    </div>`;
}

function _syncGoalCategorySelect(prefix) {
  const select = document.getElementById(prefix + '-category-select');
  const input = document.getElementById(prefix + '-category');
  const custom = document.getElementById(prefix + '-category-custom');
  const value = select?.value || '';
  if (value === '__custom__') {
    if (custom) { custom.style.display = 'block'; custom.focus(); }
    if (input && custom) input.value = custom.value.trim();
  } else {
    if (input) input.value = value;
    if (custom) { custom.value = ''; custom.style.display = 'none'; }
  }
  _refreshGoalFormCompletion(prefix);
}

function _syncGoalCustomCategory(prefix) {
  const input = document.getElementById(prefix + '-category');
  const custom = document.getElementById(prefix + '-category-custom');
  if (input && custom) input.value = custom.value.trim();
  _refreshGoalFormCompletion(prefix);
}

function _syncGoalIconSelect(prefix) {
  const select = document.getElementById(prefix + '-icon-select');
  const input = document.getElementById(prefix + '-icon');
  const custom = document.getElementById(prefix + '-icon-custom');
  const value = select?.value || '🎯';
  if (value === '__custom__') {
    if (custom) { custom.style.display = 'block'; custom.focus(); }
    if (input && custom) input.value = custom.value.trim() || '🎯';
  } else {
    if (input) input.value = value;
    if (custom) { custom.value = ''; custom.style.display = 'none'; }
  }
  _refreshGoalFormCompletion(prefix);
}

function _syncGoalCustomIcon(prefix) {
  const input = document.getElementById(prefix + '-icon');
  const custom = document.getElementById(prefix + '-icon-custom');
  if (input && custom) input.value = custom.value.trim() || '🎯';
  _refreshGoalFormCompletion(prefix);
}

function _goalFormHtml(prefix, g) {
  g = g || {};
  const imageCount = _goalVisionItems(g).length;
  const isAch = prefix === 'ach';
  return `
    ${g.ai_note_html || ''}
    <div class="form-group goal-title-box">
      <label class="form-label" for="${prefix}-title">${isAch ? 'دستاورد' : 'هدف'} *</label>
      <input class="form-input" id="${prefix}-title" value="${escapeHtml(g.title||'')}" placeholder="مثلاً: ساختن بدن سالم و قوی" autofocus>
    </div>
    <div class="goal-meta">
      ${_goalCategoryPickerHtml(prefix, g.category || '')}
      ${_goalPeriodSelectHtml(prefix, g.period || 'yearly')}
      <div class="form-group">${calendarDateFieldHtml(prefix + '-deadline', g.deadline||'', isAch ? 'تاریخ پایان' : 'پایان، اختیاری', isAch)}</div>
      ${_goalIconPickerHtml(prefix, g.icon || '🎯')}
      ${prefix === 'eg' ? `<div class="form-group">
        <label class="form-label" for="eg-status">وضعیت</label>
        <select class="form-select" id="eg-status">
          <option value="active" ${(g.status||'active')==='active'?'selected':''}>در جریان</option>
          <option value="done" ${g.status==='done'?'selected':''}>تکمیل شده</option>
          <option value="paused" ${g.status==='paused'?'selected':''}>متوقف</option>
        </select>
      </div>` : ''}
    </div>

    ${_goalPartsComposerHtml(prefix, g)}
    ${_goalPathComposerHtml(prefix, g)}
    ${_goalHabitsComposerHtml(prefix, g)}

    <details class="goal-sec goal-more">
      <summary><span>جزئیات بیشتر</span> <small>چرایی، تصویر ذهنی، تابلو آرزو و سختی · <b id="${prefix}-completion-label">۰٪</b> فرم پر شده</small></summary>
      <div class="form-group">
        <label class="form-label" for="${prefix}-why">چرا این هدف برای من مهم است؟</label>
        <textarea class="form-textarea" id="${prefix}-why" rows="2" placeholder="همان چیزی که روزهای سخت نگهت می‌دارد...">${escapeHtml(g.why||'')}</textarea>
      </div>
      <div class="form-group">
        <label class="form-label" for="${prefix}-vision">وقتی رسیدی چه می‌بینی و چه احساسی داری؟</label>
        <textarea class="form-textarea" id="${prefix}-vision" rows="2" placeholder="مثلاً صبح بیدار می‌شوم و...">${escapeHtml(g.vision||'')}</textarea>
      </div>
      <div class="form-group">
        <label class="form-label" for="${prefix}-difficulty">سختی</label>
        <select class="form-select" id="${prefix}-difficulty">
          <option value="easy" ${(g.difficulty||'medium')==='easy'?'selected':''}>آسان</option>
          <option value="medium" ${(g.difficulty||'medium')==='medium'?'selected':''}>متوسط</option>
          <option value="hard" ${(g.difficulty||'medium')==='hard'?'selected':''}>سخت</option>
        </select>
      </div>
      <div class="goal-board-line">
        <div><span class="form-label">تابلو آرزو</span>
          <div id="${prefix}-vision-summary" class="goal-hint">${imageCount ? imageCount + ' تصویر اضافه شده' : 'هنوز تصویری اضافه نشده'}</div></div>
        <button type="button" class="btn btn-ghost btn-sm" onclick="openGoalVisionBoardManagerForForm('${prefix}')">مدیریت تابلو آرزو</button>
      </div>
      <div id="${prefix}-vision-preview" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(86px,1fr));gap:8px"></div>
    </details>`;
}

function _initGoalFormUX(prefix) {
  window._goalFormVisionAssets = window._goalFormVisionAssets || {};
  if (!window._goalFormVisionAssets[prefix]) {
    window._goalFormVisionAssets[prefix] = [];
  }
  const refresh = () => {
    const pct = _goalFormCompletion(prefix);
    const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
    const bar = document.getElementById(prefix + '-completion-bar');
    const label = document.getElementById(prefix + '-completion-label');
    if (bar) bar.style.width = pct + '%';
    if (label) label.textContent = fa(pct) + '٪';
    _renderGoalVisionPreview(prefix);
  };
  ['title','why','vision'].forEach(k => {
    const el = document.getElementById(prefix + '-' + k);
    if (el) el.addEventListener('input', refresh);
  });
  ['path-action','path-micro'].forEach(k => {
    const el = document.getElementById(prefix + '-' + k);
    if (el) el.addEventListener('input', refresh);
  });
  _renderGoalPathDraft(prefix);
  _renderGoalPartsDraft(prefix);
  const partInput = document.getElementById(prefix + '-part');
  if (partInput) partInput.addEventListener('input', refresh);
  refresh();
}

function _renderGoalVisionPreview(prefix) {
  const box = document.getElementById(prefix + '-vision-preview');
  if (!box) return;
  const imgs = (window._goalFormVisionAssets && window._goalFormVisionAssets[prefix]) || [];
  const summary = document.getElementById(prefix + '-vision-summary');
  if (summary) summary.textContent = imgs.length ? imgs.length + ' تصویر اضافه شده' : 'هنوز تصویری اضافه نشده';
  box.innerHTML = imgs.length ? imgs.slice(0, 6).map(item => `
    <div style="aspect-ratio:1.15;border-radius:10px;border:1px solid var(--border2);background:var(--bg3);overflow:hidden;position:relative">
      <img src="${escapeHtml(item.src)}" style="width:100%;height:100%;object-fit:cover;display:block" onerror="_tpImgParentPlaceholder(this)">
    </div>`).join('') : `
    <div style="grid-column:1/-1;border:1px dashed var(--border2);border-radius:12px;padding:18px;text-align:center;color:var(--text3);font-size:12px;background:var(--bg3)">
      📷 هنوز تصویری اضافه نشده
    </div>`;
}

function _refreshGoalFormCompletion(prefix) {
  const pct = _goalFormCompletion(prefix);
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const bar = document.getElementById(prefix + '-completion-bar');
  const label = document.getElementById(prefix + '-completion-label');
  if (bar) bar.style.width = pct + '%';
  if (label) label.textContent = fa(pct) + '٪';
}

function _readGoalMusic(prefix) {
  window._goalFormVisionMusic = window._goalFormVisionMusic || {};
  return window._goalFormVisionMusic[prefix] || '';
}

function _readGoalVisionAssets(prefix) {
  return ((window._goalFormVisionAssets && window._goalFormVisionAssets[prefix]) || []).map(x => ({...x}));
}

function openGoalVisionBoardManagerForForm(prefix) {
  window._goalFormVisionAssets = window._goalFormVisionAssets || {};
  window._goalFormVisionMusic = window._goalFormVisionMusic || {};
  window._goalFormVisionAssets[prefix] = window._goalFormVisionAssets[prefix] || [];
  if (typeof window._goalFormVisionMusic[prefix] === 'undefined') window._goalFormVisionMusic[prefix] = '';
  _openGoalVisionBoardManager({ prefix });
}

function openGoalVisionBoardManager(goalId) {
  const g = (_db.goals || []).find(x => x.id === goalId);
  if (!g) return;
  _openGoalVisionBoardManager({ goalId });
}

function _goalManagerState(ctx) {
  if (ctx.goalId) {
    const g = (_db.goals || []).find(x => x.id === ctx.goalId);
    return {
      items: _goalVisionItems(g).map(x => ({...x})),
      music: g.music_url || '',
      goal: g
    };
  }
  window._goalFormVisionAssets = window._goalFormVisionAssets || {};
  return {
    items: (window._goalFormVisionAssets[ctx.prefix] || []).map(x => ({...x})),
    music: _readGoalMusic(ctx.prefix),
    goal: null
  };
}

function _openGoalVisionBoardManager(ctx) {
  const state = _goalManagerState(ctx);
  window._visionManager = { ctx, items: state.items, music: state.music };
  document.getElementById('vision-manager-overlay')?.remove();
  const body = `
    <div>
      <div id="vision-drop-zone" ondragover="event.preventDefault();_tpStyle(this,'borderColor','var(--accent2)')" ondragleave="_tpStyle(this,'borderColor','var(--border2)')" ondrop="_visionDropFiles(event)"
        style="border:1.5px dashed var(--border2);border-radius:14px;padding:18px;text-align:center;background:var(--bg3);margin-bottom:12px">
        <div style="font-size:32px;margin-bottom:8px">🖼</div>
        <div style="font-size:13px;font-weight:800;color:var(--text);margin-bottom:5px">تصاویر را اینجا رها کن یا از دستگاه انتخاب کن</div>
        <div class="tp-desc" style="font-size:11px;color:var(--text3);line-height:1.8;margin-bottom:12px">تصویرهای رایج مثل جی‌پی‌جی، پی‌ان‌جی، وب‌پی و هیک - حداکثر ۱۰ مگابایت برای هر تصویر</div>
        <button type="button" onclick="_tpClickId('vision-image-picker')" class="btn btn-primary" style="padding:9px 14px">📷 افزودن تصاویر</button>
        <button type="button" onclick="_visionPromptUrl()" class="btn btn-ghost" style="padding:9px 12px">افزودن لینک</button>
        <input id="vision-image-picker" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple style="display:none" onchange="_visionHandleFiles(this.files)">
      </div>
      <div id="vision-manager-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:10px;margin-bottom:14px"></div>

      <div style="background:var(--bg3);border:1px solid var(--border);border-radius:12px;padding:12px">
        <div style="font-size:12px;font-weight:800;color:var(--text);margin-bottom:10px">🎵 موسیقی نمایش رؤیا</div>
        <div style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end">
          <div>
            <label class="form-label">انتخاب موسیقی</label>
            <select class="form-select" id="vision-music-choice" onchange="_visionToggleMusicUpload()">
              ${_goalMusicOptions(state.music && !state.music.startsWith('preset:') ? 'custom' : (state.music || 'none'))}
            </select>
          </div>
          <button type="button" onclick="_visionPreviewMusic()" class="btn btn-ghost" style="height:38px">▶ پیش‌نمایش</button>
        </div>
        <div id="vision-music-upload-wrap" style="display:${state.music && !state.music.startsWith('preset:') ? 'block' : 'none'};margin-top:10px">
          <button type="button" onclick="_tpClickId('vision-music-picker')" class="btn btn-ghost">⬆ آپلود موسیقی</button>
          <span id="vision-music-name" style="font-size:11px;color:var(--text3);margin-right:8px">${state.music && state.music.startsWith('data:') ? 'فایل اختصاصی انتخاب شده' : 'فایل‌های صوتی رایج - حداکثر ۲۰ مگابایت'}</span>
          <input id="vision-music-picker" type="file" accept="audio/mpeg,audio/wav,audio/mp4,audio/aac,audio/ogg" style="display:none" onchange="_tpVisionMusic(this)">
        </div>
      </div>
    </div>
  `;
  document.getElementById('modals').insertAdjacentHTML('beforeend', `
    <div class="modal-overlay open" id="vision-manager-overlay" style="z-index:10050" onclick="if(event.target===this)closeVisionBoardManager()">
      <div class="modal" style="max-width:720px">
        <div class="modal-header">
          <div class="modal-title">✨ مدیریت تابلو آرزو</div>
          <button class="modal-close" onclick="closeVisionBoardManager()">×</button>
        </div>
        <div class="modal-body">${body}</div>
        <div class="modal-actions">
          <button class="btn btn-primary" onclick="_saveVisionBoardManager()">💾 ذخیره تابلو آرزو</button>
          <button class="btn btn-ghost" onclick="_previewVisionBoardManager()">پیش‌نمایش رؤیا</button>
          <button class="btn btn-ghost" onclick="closeVisionBoardManager()">بستن</button>
        </div>
      </div>
    </div>`);
  setTimeout(_renderVisionManager, 20);
}

function closeVisionBoardManager() {
  if (window._visionMusicPreview) {
    try { window._visionMusicPreview.stop ? window._visionMusicPreview.stop() : window._visionMusicPreview.pause(); } catch(e) {}
    window._visionMusicPreview = null;
  }
  document.getElementById('vision-manager-overlay')?.remove();
}

function _renderVisionManager() {
  const box = document.getElementById('vision-manager-grid');
  if (!box || !window._visionManager) return;
  const items = window._visionManager.items || [];
  box.innerHTML = items.length ? items.map((item, i) => `
    <div draggable="true" ondragstart="_visionDragStart(event,${i})" ondragover="event.preventDefault()" ondrop="_visionDropReorder(event,${i})"
      style="position:relative;aspect-ratio:1;border-radius:12px;overflow:hidden;border:1px solid var(--border2);background:var(--bg3);cursor:grab">
      <img src="${escapeHtml(item.src)}" style="width:100%;height:100%;object-fit:cover;display:block" onerror="_tpHideBrokenImg(this)">
      <button type="button" onclick="_visionRemove(${i})" style="position:absolute;top:5px;left:5px;width:24px;height:24px;border-radius:50%;border:none;background:rgba(0,0,0,.62);color:white;cursor:pointer">×</button>
      <div style="position:absolute;right:5px;bottom:5px;font-size:10px;color:white;background:rgba(0,0,0,.55);border-radius:999px;padding:2px 6px">${i+1}</div>
    </div>`).join('') : `
    <div style="grid-column:1/-1;border:1px dashed var(--border2);border-radius:12px;padding:24px;text-align:center;color:var(--text3);background:var(--bg2)">
      🖼 هیچ تصویری اضافه نشده است
    </div>`;
}

function _visionDropFiles(e) {
  e.preventDefault();
  const dz = document.getElementById('vision-drop-zone');
  if (dz) dz.style.borderColor = 'var(--border2)';
  _visionHandleFiles(e.dataTransfer.files);
}

function _visionHandleFiles(files) {
  const list = Array.from(files || []).filter(Boolean);
  list.forEach(file => { _visionAddImageFile(file); });
}

async function _visionAddImageFile(file) {
  const ok = /image\/(jpeg|png|webp|heic|heif|gif)/i.test(file.type) || /\.(jpe?g|png|webp|heic|heif|gif)$/i.test(file.name);
  if (!ok) { showToast('این بخش فقط فایل تصویری را می‌پذیرد.', 'error'); return; }
  if (file.size > 10 * 1024 * 1024) { showToast('حداکثر حجم هر تصویر ۱۰ مگابایت است.', 'error'); return; }
  if (!window._visionManager) return;
  showToast('در حال افزودن تصویر...', '');
  const reader = new FileReader();
  reader.onload = () => {
    _visionCompressImage(reader.result, file.name, file.type).then(async src => {
      if (/heic|heif/i.test(file.type || file.name) && src === reader.result) {
        showToast('این فرمت تصویر در مرورگر پشتیبانی نشد. JPEG یا PNG بفرستید.', 'error');
        return;
      }
      const persisted = await _persistVisionAsset({
        id: typeof _fileId === 'function' ? _fileId() : ('f_' + Date.now()),
        type: 'image',
        src,
        name: file.name,
        category: '',
        source: 'upload'
      });
      if (!window._visionManager) return;
      window._visionManager.items.push(persisted);
      _renderVisionManager();
    });
  };
  reader.readAsDataURL(file);
}

function _visionCompressImage(dataUrl, name, type) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const max = 1600;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', .84));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function _visionPromptUrl() {
  const url = await tpPrompt('لینک تصویر:');
  if (!url) return;
  window._visionManager.items.push({ id:'url-' + Date.now(), type:'image', src:url.trim(), name:'تصویر لینک', category:'', source:'url' });
  _renderVisionManager();
}

function _visionRemove(i) {
  window._visionManager.items.splice(i, 1);
  _renderVisionManager();
}

function _visionDragStart(e, i) { e.dataTransfer.setData('text/plain', String(i)); }
function _visionDropReorder(e, to) {
  e.preventDefault();
  const from = +e.dataTransfer.getData('text/plain');
  if (Number.isNaN(from) || from === to) return;
  const arr = window._visionManager.items;
  const [item] = arr.splice(from, 1);
  arr.splice(to, 0, item);
  _renderVisionManager();
}

function _visionToggleMusicUpload() {
  const choice = document.getElementById('vision-music-choice')?.value || 'none';
  const wrap = document.getElementById('vision-music-upload-wrap');
  if (wrap) wrap.style.display = choice === 'custom' ? 'block' : 'none';
}

function _visionHandleMusic(file) {
  if (!file) return;
  const ok = /audio\/(mpeg|wav|mp4|aac|ogg)/i.test(file.type) || /\.(mp3|wav|m4a|aac|ogg)$/i.test(file.name);
  if (!ok) { showToast('این بخش فقط فایل صوتی را می‌پذیرد.', 'error'); return; }
  if (file.size > 20 * 1024 * 1024) { showToast('حداکثر حجم موسیقی ۲۰ مگابایت است.', 'error'); return; }
  const reader = new FileReader();
  reader.onload = () => {
    window._visionManager.music = reader.result;
    const name = document.getElementById('vision-music-name');
    if (name) name.textContent = '🎵 ' + file.name;
  };
  reader.readAsDataURL(file);
}

function _visionSelectedMusic() {
  const choice = document.getElementById('vision-music-choice')?.value || 'none';
  if (choice === 'custom') return window._visionManager.music || '';
  return choice === 'none' ? '' : choice;
}

function _visionPreviewMusic() {
  const music = _visionSelectedMusic();
  if (!music) { showToast('موسیقی انتخاب نشده', 'error'); return; }
  if (window._visionMusicPreview) {
    try { window._visionMusicPreview.stop ? window._visionMusicPreview.stop() : window._visionMusicPreview.pause(); } catch(e) {}
    window._visionMusicPreview = null;
    return;
  }
  if (music.startsWith('preset:')) {
    window._visionMusicPreview = _startGoalPresetMusic(music);
    setTimeout(() => { if (window._visionMusicPreview?.stop) { window._visionMusicPreview.stop(); window._visionMusicPreview = null; } }, 5000);
  } else if (music.startsWith('data:')) {
    const audio = new Audio(music);
    audio.volume = .45;
    audio.play().then(() => {
      window._visionMusicPreview = audio;
      setTimeout(() => { try { audio.pause(); } catch(e) {} window._visionMusicPreview = null; }, 5000);
    }).catch(() => showToast('مرورگر اجازه پخش نداد', 'error'));
  }
}

function _saveVisionBoardManager() {
  const vm = window._visionManager;
  if (!vm) return;
  const music = _visionSelectedMusic();
  _persistVisionAssets(vm.items).then(items => {
    if (!window._visionManager) return;
    window._visionManager.items = items;
    if (vm.ctx.goalId) {
      const g = (_db.goals || []).find(x => x.id === vm.ctx.goalId);
      if (g) {
        g.vision_assets = items;
        g.vision_images = '';
        g.music_url = music;
        _touchGoal(g);
        _save();
      }
      closeVisionBoardManager(); openGoalDetail(vm.ctx.goalId);
    } else {
      window._goalFormVisionAssets[vm.ctx.prefix] = items.map(x => ({...x}));
      window._goalFormVisionMusic = window._goalFormVisionMusic || {};
      window._goalFormVisionMusic[vm.ctx.prefix] = music || '';
      closeVisionBoardManager(); _renderGoalVisionPreview(vm.ctx.prefix); _refreshGoalFormCompletion(vm.ctx.prefix);
    }
    showToast('تابلو آرزو ذخیره شد ✓', 'success');
  });
}

function _previewVisionBoardManager() {
  const vm = window._visionManager;
  if (!vm) return;
  const music = _visionSelectedMusic();
  const prefix = vm.ctx.prefix;
  const goalId = vm.ctx.goalId;
  _persistVisionAssets(vm.items).then(items => {
    if (!window._visionManager) return;
    window._visionManager.items = items;
    if (goalId) {
      const g = (_db.goals || []).find(x => x.id === goalId);
      if (g) {
        g.vision_assets = items;
        g.vision_images = '';
        g.music_url = music;
        _touchGoal(g);
        _save();
      }
      closeVisionBoardManager();
      openGoalVisionMode(goalId);
      return;
    }
    const tempId = -Date.now();
    window._goalTempExperienceId = tempId;
    _db.goals = _db.goals || [];
    _db.goals.push({
      id: tempId,
      title: document.getElementById(prefix + '-title')?.value || 'هدف جدید',
      icon: document.getElementById(prefix + '-icon')?.value || '🎯',
      why: document.getElementById(prefix + '-why')?.value || '',
      vision: document.getElementById(prefix + '-vision')?.value || '',
      vision_assets: items,
      music_url: music,
      progress: 0,
      milestones: []
    });
    window._goalFormVisionAssets = window._goalFormVisionAssets || {};
    window._goalFormVisionAssets[prefix] = items.map(x => ({...x}));
    window._goalFormVisionMusic = window._goalFormVisionMusic || {};
    window._goalFormVisionMusic[prefix] = music || '';
    closeVisionBoardManager();
    openGoalVisionMode(tempId);
  });
}

// draft: پیش‌نویس هوش مصنوعی (اختیاری)
function openAddGoal(draft = {}) {
  window._goalFormVisionAssets = window._goalFormVisionAssets || {};
  window._goalFormVisionMusic = window._goalFormVisionMusic || {};
  window._goalFormVisionAssets.goal = [];
  window._goalFormVisionMusic.goal = '';
  _resetGoalPathDraft('goal');
  _goalPathDraft('goal').actions.push(...(draft.actions || []));
  _resetGoalPartsDraft('goal', (draft.stages || []).map(title => ({ title })));
  openModal('🎯 هدف جدید', _goalFormHtml('goal', draft), [
    { label: 'ثبت و شروع مسیر', cls: 'btn-primary', action: 'saveNewGoal()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  setTimeout(() => { initDatePickers && initDatePickers(); _initGoalFormUX('goal'); }, 50);
}

function openAddAchievementGoal() {
  window._goalFormVisionAssets = window._goalFormVisionAssets || {};
  window._goalFormVisionMusic = window._goalFormVisionMusic || {};
  window._goalFormVisionAssets.ach = [];
  window._goalFormVisionMusic.ach = '';
  openModal('🏆 دستاورد جدید', _goalFormHtml('ach', { status:'done', progress:100, period:'yearly' }), [
    { label: 'ثبت دستاورد', cls: 'btn-primary', action: 'saveAchievementGoal()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  setTimeout(() => { initDatePickers && initDatePickers(); _initGoalFormUX('ach'); }, 50);
}

function saveNewGoal() {
  _goalsInit();
  const title = document.getElementById('goal-title')?.value.trim();
  if (!title) { showToast('عنوان را وارد کنید', 'error'); return; }
  const now = new Date().toISOString();
  const goal = {
    id: _db._nextId.goals++,
    title,
    icon: document.getElementById('goal-icon')?.value || '🎯',
    category: document.getElementById('goal-category')?.value || '',
    period: document.getElementById('goal-period')?.value || 'yearly',
    why: document.getElementById('goal-why')?.value || '',
    vision: document.getElementById('goal-vision')?.value || '',
    vision_assets: _readGoalVisionAssets('goal'),
    vision_images: '',
    music_url: _readGoalMusic('goal'),
    deadline: readCalendarDateField('goal-deadline') || '',
    difficulty: document.getElementById('goal-difficulty')?.value || 'medium',
    status: 'active',
    progress: 0,
    milestones: _readGoalParts('goal'),
    step_log: [],
    notes: '',
    created_at: now,
    updated_at: now,
  };
  _persistVisionAssets(goal.vision_assets).then(items => {
    goal.vision_assets = items;
    _db.goals.push(goal);
    const created = _commitGoalPathTodos(goal.id, 'goal');
    const habits = _commitGoalAiHabits(goal.id);
    _save();
    if (created.length && typeof _syncTodoDelta === 'function') {
      void _syncTodoDelta(created[0], 'create', created.slice(1));
    }
    closeModal();
    const extra = (created.length
      ? (created.length === 1 ? ' · یک کار در فهرست کارها ثبت شد' : ` · ${created.length} کار در فهرست کارها ثبت شد`)
      : '') + (habits ? ` · ${fa(habits)} عادت ثبت شد` : '');
    showToast('هدف ذخیره شد ✓' + extra, 'success');
    if (currentPage === 'goals') renderGoals();
  });
}

// عادت‌های پیشنهادی که کاربر در فرم تیک‌خورده نگه داشته؛ در فرم معمولی هدف چیزی پیدا نمی‌شود.
function _commitGoalAiHabits(goalId) {
  let count = 0;
  document.querySelectorAll('#goal-ai-habits [data-ai-habit]').forEach(row => {
    const title = row.querySelector('[data-ai-habit-title]').value.trim();
    if (!title || !row.querySelector('[data-ai-habit-on]').checked) return;
    _habitsInit();
    const now = new Date().toISOString();
    _db.habits.push({
      id: _db._nextId.habits++,
      title,
      icon: row.dataset.aiHabit || '🔥',
      color: '#3ecf8e',
      time: row.querySelector('[data-ai-habit-time]').value || '',
      remind_min: 0,
      start_date: _todayJalaliStr(),
      goal_id: +goalId,
      desc: '',
      created_at: now,
      updated_at: now,
    });
    count++;
  });
  return count;
}

function saveAchievementGoal() {
  _goalsInit();
  const title = document.getElementById('ach-title')?.value.trim();
  if (!title) { showToast('عنوان دستاورد را وارد کنید', 'error'); return; }
  const now = new Date().toISOString();
  const goal = {
    id: _db._nextId.goals++,
    title,
    icon: document.getElementById('ach-icon')?.value || '🏆',
    category: document.getElementById('ach-category')?.value || '',
    period: document.getElementById('ach-period')?.value || 'yearly',
    why: document.getElementById('ach-why')?.value || '',
    vision: document.getElementById('ach-vision')?.value || '',
    vision_assets: _readGoalVisionAssets('ach'),
    vision_images: '',
    music_url: _readGoalMusic('ach'),
    deadline: readCalendarDateField('ach-deadline') || '',
    difficulty: document.getElementById('ach-difficulty')?.value || 'medium',
    status: 'done',
    progress: 100,
    milestones: [],
    notes: '',
    created_at: now,
    updated_at: now,
    completed_at: now,
    completed_date_jalali: _todayJalaliStr ? _todayJalaliStr() : '',
  };
  _persistVisionAssets(goal.vision_assets).then(items => {
    goal.vision_assets = items;
    _db.goals.push(goal);
    _ensureGoalAchievement(goal);
    _save();
    closeModal();
    showToast('دستاورد ثبت شد ✓', 'success');
    if (currentPage === 'goals') renderGoals();
  });
}

function _goalCheckHtml(done, action, label) {
  return `<button type="button" class="goal-check${done ? ' on' : ''}" role="checkbox" aria-checked="${!!done}" aria-label="${escapeHtml(label)}" onclick="${action}">${done ? '✓' : ''}</button>`;
}

function _goalPathTodoRowHtml(goalId, t) {
  const note = [_goalActionKind(t) === 'micro' ? 'اقدامک' : '', t.date_jalali ? DateService.disp(t.date_jalali) : ''].filter(Boolean).join(' · ');
  return `<div class="goal-item${t.done ? ' done' : ''}">
      ${_goalCheckHtml(t.done, `_toggleGoalPathTodo(${goalId},${t.id})`, t.title)}
      <span class="goal-item-title">${escapeHtml(t.title)}</span>
      ${note ? `<small>${note}</small>` : ''}
    </div>`;
}

function _goalDetailPathHtml(id) {
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const tasks = _goalLinkedTasks(id).slice().sort((a, b) => (_goalActionKind(a) === 'micro' ? 0 : 1) - (_goalActionKind(b) === 'micro' ? 0 : 1));
  const open = tasks.filter(t => !t.done);
  const done = tasks.filter(t => t.done);
  return `<section class="goal-sec">
      <h3>کارها ${tasks.length ? `<small>${fa(done.length)} از ${fa(tasks.length)} انجام شده</small>` : ''}</h3>
      ${open.map(t => _goalPathTodoRowHtml(id, t)).join('')}
      ${done.length ? `<details class="goal-done" data-goal-keep="done">
        <summary>انجام‌شده (${fa(done.length)})</summary>
        ${done.map(t => _goalPathTodoRowHtml(id, t)).join('')}
      </details>` : ''}
      <div class="goal-add-line">
        ${_goalAddRowHtml('goal-detail-path-action', 'اقدام برای امروز', 'اقدام بعدی مسیر...', `addGoalPathTodoFromDetail(${id},'action')`)}
        ${_goalAddRowHtml('goal-detail-path-micro', 'اقدامک (کوچک‌ترین حرکت امروز)', 'کوچک‌ترین حرکت امروز...', `addGoalPathTodoFromDetail(${id},'micro')`)}
      </div>
    </section>`;
}

function _goalDetailHabitsHtml(id, habits) {
  if (!habits.length) return '';
  const today = _todayJalaliStr();
  return `<section class="goal-sec">
      <h3>عادت‌های امروز</h3>
      ${habits.map(h => {
        const done = (_db.habit_logs || []).some(l => String(l.habit_id) === String(h.id) && l.date === today && l.done);
        return `<div class="goal-item${done ? ' done' : ''}">
          ${_goalCheckHtml(done, `_toggleGoalDetailHabit(${id},${h.id})`, h.title)}
          <span class="goal-item-title">${escapeHtml(h.icon || '🔥')} ${escapeHtml(h.title)}</span>
          ${h.time ? `<small dir="ltr">${_goalFaNum(escapeHtml(h.time))}</small>` : ''}
        </div>`;
      }).join('')}
    </section>`;
}

function _toggleGoalDetailHabit(goalId, habitId) {
  toggleHabitToday(habitId);
  openGoalDetail(goalId);
}

function addGoalPathTodoFromDetail(goalId, kind) {
  const input = document.getElementById(kind === 'micro' ? 'goal-detail-path-micro' : 'goal-detail-path-action');
  const title = (input?.value || '').trim();
  if (!title) { showToast(kind === 'micro' ? 'اقدامک را بنویس' : 'اقدام را بنویس', 'error'); return; }
  const created = _createLinkedGoalTodo(goalId, title, kind);
  if (!created) { showToast('این مورد از قبل در کارهای این هدف هست', 'warning'); return; }
  if (typeof _syncTodoDelta === 'function') void _syncTodoDelta(created, 'create');
  _save();
  _syncGoalProgressFromLinkedWork(goalId);
  openGoalDetail(goalId);
  _goalReopenAddRow(input.id);
  showToast(kind === 'micro' ? 'اقدامک در فهرست کارها ثبت شد ✓' : 'اقدام در فهرست کارها ثبت شد ✓', 'success');
}

function _toggleGoalPathTodo(goalId, todoId) {
  if (typeof _toggleTodo === 'function') _toggleTodo(todoId);
  setTimeout(() => {
    _syncGoalProgressFromLinkedWork(goalId);
    openGoalDetail(goalId);
  }, 40);
}

// بعد از افزودن، همان خانه باز می‌ماند تا مورد بعدی نوشته شود.
function _goalReopenAddRow(inputId) {
  const button = document.getElementById(inputId)?.closest('.goal-add')?.querySelector('.goal-add-btn');
  if (button) _goalOpenAddRow(inputId, button);
}

function openGoalDetail(id) {
  _goalsInit();
  const g = _db.goals.find(x => x.id === id);
  if (!g) return;
  const fa = _goalFaNum;
  const milestones = g.milestones || [];
  const linked = _goalLinkedStats(id);
  const pace = _goalPace(g);
  const images = _goalVisionImages(g);
  // هر تیک همین پنجره را دوباره می‌سازد؛ جای اسکرول و بخش‌های باز حفظ شود.
  const previous = document.querySelector(`.goal-detail[data-goal="${id}"]`);
  const scrollTop = previous?.closest('.modal-body')?.scrollTop || 0;
  const kept = previous ? [...previous.querySelectorAll('details[open]')].map(d => d.dataset.goalKeep) : [];

  openModal(`${escapeHtml(g.icon || '🎯')} ${escapeHtml(g.title)}`, `
    <div class="goal-detail" data-goal="${id}">
      <div class="goal-progress-line">
        <b id="goal-progress-label-${id}">${fa(g.progress || 0)}٪</b>
        <div><span style="color:${pace.color}">${pace.label}</span>${pace.text ? `<small>${pace.text}</small>` : ''}</div>
      </div>
      <input type="range" min="0" max="100" value="${g.progress || 0}" aria-label="پیشرفت هدف" style="width:100%;accent-color:var(--accent)"
        oninput="updateGoalProgress(${id},this.value)"
        onchange="updateGoalProgress(${id},this.value)">
      ${g.why ? `<p class="goal-why"><b>چرا؟</b> ${escapeHtml(g.why)}</p>` : ''}

      <section class="goal-sec">
        <h3>مرحله‌ها ${milestones.length ? `<small>${fa(milestones.filter(m => m.done).length)} از ${fa(milestones.length)} انجام شده</small>` : ''}</h3>
        <div id="milestones-list-${id}">${milestones.map((m, i) => `
          <div class="goal-item${m.done ? ' done' : ''}">
            ${_goalCheckHtml(m.done, `toggleMilestone(${id},${i})`, m.title)}
            <span class="goal-item-title">${escapeHtml(m.title)}</span>
            <button type="button" class="goal-row-del" onclick="deleteMilestone(${id},${i})" aria-label="حذف مرحله ${i + 1}" title="حذف">×</button>
          </div>`).join('')}</div>
        ${_goalAddRowHtml('goal-detail-part', 'مرحله', 'مثلاً: پیگیری مشتریان قبلی', `addMilestone(${id})`)}
      </section>

      ${_goalDetailPathHtml(id)}
      ${_goalDetailHabitsHtml(id, linked.habits)}

      <details class="goal-sec goal-more" data-goal-keep="more">
        <summary><span>بیشتر</span> <small>تابلو آرزو${images.length ? ` (${fa(images.length)} تصویر)` : ''}، حالت تمرکز${(g.step_log || []).length ? ' و گام‌های ثبت‌شده' : ''}</small></summary>
        ${g.vision ? `<p class="goal-why">${escapeHtml(g.vision)}</p>` : ''}
        ${images.length ? `<div style="display:flex;gap:8px;overflow-x:auto;padding-bottom:10px">
          ${images.map(src => `<img src="${escapeHtml(src)}" alt="" style="width:120px;height:82px;object-fit:cover;border-radius:10px;border:1px solid var(--border2);flex-shrink:0" onerror="_tpHideBrokenImg(this)">`).join('')}
        </div>` : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <button type="button" class="btn btn-ghost btn-sm" onclick="openGoalVisionBoardManager(${id})">مدیریت تابلو آرزو</button>
          ${images.length ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openGoalVisionMode(${id})">نمایش انگیزشی</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" onclick="openGoalFocusMode(${id})">حالت تمرکز</button>
        </div>
        ${_goalStepsHtml(g)}
      </details>
    </div>
  `, [
    { label: '💾 ذخیره', cls: 'btn-primary', action: `saveGoalDetailAndClose(${id})` },
    { label: '✏️ ویرایش', cls: 'btn-ghost', action: `closeModal();openEditGoal(${id})` },
    { label: '📊 گزارش', cls: 'btn-ghost', action: `openGoalJourneyReport(${id})` },
    { label: '🗑 حذف', cls: 'btn-ghost goal-delete-btn', action: `closeModal();deleteGoal(${id})` },
  ]);
  const root = document.querySelector('.goal-detail');
  root?.querySelectorAll('details').forEach(d => { d.open = kept.includes(d.dataset.goalKeep); });
  const body = root?.closest('.modal-body');
  if (body && previous) body.scrollTop = scrollTop;
}

// ذخیره تغییرات این مودال (پیشرفت/مراحل) و به‌روزرسانی زنده صفحه پشت مودال بدون نیاز به رفرش
function saveGoalDetailAndClose(id) {
  _save();
  if (currentPage === 'goals') renderGoals();
  closeModal();
  showToast('تغییرات هدف ذخیره شد ✓', 'success');
}

function _goalFaNum(n) {
  return String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
}

function _goalDispWhen(value) {
  if (!value) return '';
  const str = String(value);
  const isIso = /^\d{4}-\d{2}-\d{2}T/.test(str) || (str.includes('T') && Number.isFinite(Date.parse(str)));
  if (isIso && typeof _jalaliFromInstant === 'function') {
    const parts = _jalaliFromInstant(str);
    if (parts) return DateService.disp(formatJalali(...parts));
  }
  return DateService.disp(str) || str;
}

function _goalTodoDoneStamp(t) {
  return Date.parse(t?.done_at || t?.completed_at || t?.completedAt || '') || 0;
}

function _goalTodoCreatedStamp(t) {
  return Date.parse(t?.created_at || t?.updated_at || '') || (Number(t?.id) || 0);
}

function _goalTodoWhenLabel(t) {
  if (t?.done) {
    const done = _goalDispWhen(t.done_at || t.completed_at || t.completedAt);
    if (done) return done;
  }
  if (t?.date_jalali) return DateService.disp(t.date_jalali);
  return _goalDispWhen(t?.created_at) || 'بدون تاریخ';
}

function _goalStatusMeta(g) {
  const map = {
    active: { label: 'در جریان', color: '#60a5fa' },
    done: { label: 'تکمیل شده', color: 'var(--green)' },
    paused: { label: 'متوقف', color: 'var(--amber)' },
  };
  return map[g?.status || 'active'] || map.active;
}

function _goalJourneyData(id) {
  _goalsInit();
  if (typeof _todosInit === 'function') _todosInit();
  const g = (_db.goals || []).find(x => x.id === id);
  if (!g) return null;
  const linkedAll = (_db.todos || []).filter(t => t && Number(t.goal_id) === Number(id) && t.done && !t._deleted && t.status !== 'deleted');
  const seenIds = new Set(linkedAll.map(t => String(t.id)));
  const extraLinked = _goalLinkedTasks(id).filter(t => t.done && !seenIds.has(String(t.id)));
  const doneTasks = [...linkedAll, ...extraLinked].sort((a, b) =>
    (_goalTodoDoneStamp(a) - _goalTodoDoneStamp(b)) || (_goalTodoCreatedStamp(a) - _goalTodoCreatedStamp(b)));
  const doneActions = doneTasks.filter(t => _goalActionKind(t) !== 'micro');
  const doneMicros = doneTasks.filter(t => _goalActionKind(t) === 'micro');
  return {
    g,
    doneActions,
    doneMicros,
    milestones: g.milestones || [],
  };
}

function _goalTaskReportLine(t) {
  const kind = _goalActionKind(t) === 'micro' ? 'اقدامک' : 'اقدام';
  return `✓ ${t.title}${_goalTodoWhenLabel(t) ? ' — ' + _goalTodoWhenLabel(t) : ''} [${kind}]`;
}

function _goalJourneyText(id) {
  const data = _goalJourneyData(id);
  if (!data) return '';
  const { g, doneActions, doneMicros, milestones } = data;
  const fa = _goalFaNum;
  const lines = [
    `گزارش مسیر هدف`,
    `${g.icon || '🎯'} ${g.title}`,
    '',
    `اقدام‌های انجام‌شده (${fa(doneActions.length)})`,
    ...(doneActions.length ? doneActions.map(_goalTaskReportLine) : ['— هنوز اقدامی انجام نشده']),
    '',
    `اقدامک‌های انجام‌شده (${fa(doneMicros.length)})`,
    ...(doneMicros.length ? doneMicros.map(_goalTaskReportLine) : ['— هنوز اقدامکی انجام نشده']),
  ];
  if (milestones.length) {
    lines.push('', `مرحله‌ها (${fa(milestones.filter(m => m.done).length)}/${fa(milestones.length)})`);
    milestones.forEach(m => lines.push(`${m.done ? '✓' : '○'} ${m.title}`));
  }
  const steps = g.step_log || [];
  if (steps.length) {
    lines.push('', `گام‌های روز (${fa(steps.length)})`);
    steps.slice().reverse().forEach(s => lines.push(`✓ ${s.title || 'گام امروز'}${s.date_jalali ? ' — ' + DateService.disp(s.date_jalali) : ''}`));
  }
  lines.push('', `TeamPulse · ${DateService.disp((_todayJalaliStr && _todayJalaliStr()) || '')}`);
  return lines.filter((x, i, arr) => x !== '' || arr[i - 1] !== '').join('\n');
}

function _goalDoneCheckHtml(print) {
  const bg = print ? '#059669' : 'var(--green)';
  return `<span style="width:20px;height:20px;border-radius:50%;background:${bg};color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;flex-shrink:0;line-height:1">✓</span>`;
}

function _goalTaskRowHtml(t, print) {
  const kind = _goalActionKind(t) === 'micro' ? 'اقدامک' : 'اقدام';
  const kindColor = kind === 'اقدامک' ? (print ? '#b45309' : 'var(--amber)') : (print ? '#2563eb' : '#60a5fa');
  const text = print ? '#111827' : 'var(--text)';
  const bg = print ? '#fff' : 'var(--bg3)';
  return `<div style="display:flex;align-items:center;gap:10px;padding:9px 10px;background:${bg};border-radius:8px;margin-bottom:6px;border:1px solid ${print ? '#e5e7eb' : 'transparent'}">
    ${_goalDoneCheckHtml(print)}
    <span style="font-size:10px;font-weight:800;color:${kindColor};padding:2px 7px;border-radius:999px;flex-shrink:0">${kind}</span>
    <span style="flex:1;font-size:13px;color:${text};line-height:1.7">${escapeHtml(t.title)}</span>
    <span style="font-size:10px;color:${print ? '#9ca3af' : 'var(--text3)'};flex-shrink:0">${escapeHtml(_goalTodoWhenLabel(t))}</span>
  </div>`;
}

function _goalJourneyBodyHtml(data, print) {
  const fa = _goalFaNum;
  const { g, doneActions, doneMicros, milestones } = data;
  const text = print ? '#111827' : 'var(--text)';
  const muted = print ? '#6b7280' : 'var(--text3)';
  const heading = print ? '#6b7280' : 'var(--text2)';
  const border = print ? '#e5e7eb' : 'var(--border)';
  const section = (title, inner) => `<div style="margin-bottom:16px">
    <div style="font-size:12px;font-weight:800;color:${heading};margin-bottom:8px;padding-bottom:4px;border-bottom:1px solid ${border}">${title}</div>
    ${inner}
  </div>`;
  const empty = msg => `<div style="text-align:center;color:${muted};font-size:12px;padding:10px">${msg}</div>`;
  return `
    <div style="font-size:16px;font-weight:800;color:${text};line-height:1.7;margin-bottom:16px">${escapeHtml(g.icon || '🎯')} ${escapeHtml(g.title)}</div>
    ${section(`اقدام‌های انجام‌شده (${fa(doneActions.length)})`,
      doneActions.length ? doneActions.map(t => _goalTaskRowHtml(t, print)).join('') : empty('هنوز اقدامی انجام نشده'))}
    ${section(`اقدامک‌های انجام‌شده (${fa(doneMicros.length)})`,
      doneMicros.length ? doneMicros.map(t => _goalTaskRowHtml(t, print)).join('') : empty('هنوز اقدامکی انجام نشده'))}
    ${milestones.length ? section(`مرحله‌ها (${fa(milestones.filter(m => m.done).length)} از ${fa(milestones.length)})`,
      milestones.map(m => `<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;margin-bottom:6px;background:${print ? '#fff' : 'var(--bg3)'};border-radius:8px;border:1px solid ${print ? '#e5e7eb' : 'transparent'}">
        ${m.done ? _goalDoneCheckHtml(print) : `<span style="width:20px;height:20px;border-radius:50%;border:2px solid ${print ? '#d1d5db' : 'var(--border2)'};flex-shrink:0"></span>`}
        <span style="font-size:13px;color:${text};line-height:1.7">${escapeHtml(m.title)}</span>
      </div>`).join('')) : ''}
    ${(g.step_log || []).length ? section(`گام‌های روز (${fa((g.step_log || []).length)})`,
      (g.step_log || []).slice().reverse().map(s => `<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;margin-bottom:6px;background:${print ? '#fff' : 'var(--bg3)'};border-radius:8px;border:1px solid ${print ? '#e5e7eb' : 'transparent'}">
        ${_goalDoneCheckHtml(print)}
        <span style="flex:1;font-size:13px;color:${text};line-height:1.7">${escapeHtml(s.title || 'گام امروز')}</span>
        <span style="font-size:10px;color:${print ? '#9ca3af' : 'var(--text3)'}">${DateService.disp(s.date_jalali || '')}</span>
      </div>`).join('')) : ''}
  `;
}

function openGoalJourneyReport(id) {
  const data = _goalJourneyData(id);
  if (!data) { showToast('هدف پیدا نشد', 'error'); return; }
  openModal(`📊 گزارش مسیر`, `
    ${_goalJourneyBodyHtml(data, false)}
  `, [
    { label: '← جزئیات', cls: 'btn-ghost', action: `openGoalDetail(${id})` },
    { label: '📋 کپی', cls: 'btn-ghost', action: `copyGoalJourneyReport(${id})` },
    { label: '📤 اشتراک', cls: 'btn-ghost', action: `shareGoalJourneyReport(${id})` },
    { label: '🖨 چاپ / PDF', cls: 'btn-primary', action: `printGoalJourneyReport(${id})` },
  ]);
}

function copyGoalJourneyReport(id) {
  const text = _goalJourneyText(id);
  if (!text) return;
  copyToClipboard(text, 'متن گزارش مسیر کپی شد ✓');
}

async function shareGoalJourneyReport(id) {
  const text = _goalJourneyText(id);
  if (!text) return;
  const g = (_db.goals || []).find(x => x.id === id);
  const title = 'گزارش مسیر هدف' + (g ? ' · ' + g.title : '');
  try {
    if (navigator.share) {
      await navigator.share({ title, text });
      showToast('گزارش آماده اشتراک‌گذاری شد ✓', 'success');
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  copyToClipboard(text, 'متن گزارش کپی شد ✓');
}

function _goalPrintShell(title, bodyHtml) {
  const safeTitle = escapeHtml(title);
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/fonts/vazirmatn.css">
<title>${safeTitle}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Vazirmatn',Tahoma,sans-serif;direction:rtl;background:#fff;color:#1a1d2e;padding:32px 36px;font-size:13px;line-height:1.8}
h1{font-size:18px;font-weight:800;margin-bottom:4px}
.meta{font-size:11px;color:#6b7280;margin-bottom:18px}
.footer{margin-top:24px;padding-top:12px;border-top:1px solid #e5e7eb;font-size:10px;color:#9ca3af;display:flex;justify-content:space-between}
@media print{body{padding:16px 20px}}
</style>
</head>
<body>
<h1>${safeTitle}</h1>
<div class="meta">تاریخ تهیه: ${escapeHtml(DateService.disp((_todayJalaliStr && _todayJalaliStr()) || '') || '')}</div>
${bodyHtml}
<div class="footer"><span>TeamPulse · گزارش مسیر هدف</span><span>${safeTitle}</span></div>
</body></html>`;
}

function _goalOpenPrintHtml(filename, html) {
  const w = window.open('', '_blank');
  if (!w) {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast('فایل گزارش دانلود شد ✓', 'success');
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 400);
}

function printGoalJourneyReport(id) {
  const data = _goalJourneyData(id);
  if (!data) return;
  const title = `گزارش مسیر هدف · ${data.g.title || ''}`;
  const html = _goalPrintShell(title, _goalJourneyBodyHtml(data, true));
  _goalOpenPrintHtml(`گزارش-مسیر-${(data.g.title || 'هدف').replace(/[\\/:*?"<>|]/g, ' ')}.html`, html);
}

function openGoalsReportPicker() {
  _goalsInit();
  const goals = (_db.goals || []).slice().sort(_sortGoalsNewestFirst);
  if (!goals.length) { showToast('هنوز هدفی برای گزارش نیست', 'warning'); return; }
  if (goals.length === 1) { openGoalJourneyReport(goals[0].id); return; }
  const fa = _goalFaNum;
  const rows = goals.map(g => {
    const tasks = _goalLinkedTasks(g.id);
    const done = tasks.filter(t => t.done).length;
    const sc = _goalStatusMeta(g);
    return `<button type="button" onclick="openGoalJourneyReport(${g.id})" style="width:100%;text-align:right;display:flex;align-items:center;gap:10px;padding:12px;margin-bottom:8px;border-radius:12px;border:1px solid var(--border);background:var(--bg3);color:inherit;cursor:pointer;font-family:var(--font)">
      <span style="font-size:18px">${escapeHtml(g.icon || '🎯')}</span>
      <span style="flex:1;min-width:0">
        <span style="display:block;font-size:13px;font-weight:800;color:var(--text)">${escapeHtml(g.title)}</span>
        <span style="display:block;font-size:11px;color:var(--text3);margin-top:3px">${escapeHtml(sc.label)} · پیشرفت ${fa(g.progress || 0)}٪ · ${fa(done)}/${fa(tasks.length)} اقدام</span>
      </span>
      <span style="color:var(--accent2);font-size:16px">‹</span>
    </button>`;
  }).join('');
  openModal('📊 گزارش اهداف', `
    <div class="tp-desc" style="font-size:12px;color:var(--text2);line-height:1.8;margin-bottom:12px">یک هدف را انتخاب کن تا مسیر اقدامات انجام‌شده تا رسیدن به آن را ببینی.</div>
    <button type="button" onclick="openGoalsOverviewReport()" style="width:100%;margin-bottom:12px;padding:10px 12px;border-radius:10px;border:1px solid rgba(124,106,247,.3);background:rgba(124,106,247,.12);color:var(--accent2);cursor:pointer;font-family:var(--font);font-weight:800">گزارش کلی همه اهداف</button>
    ${rows}
  `, [
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function openGoalsOverviewReport() {
  _goalsInit();
  if (typeof _todosInit === 'function') _todosInit();
  const goals = (_db.goals || []).slice().sort(_sortGoalsNewestFirst);
  const fa = _goalFaNum;
  const rows = goals.map(g => {
    const tasks = _goalLinkedTasks(g.id);
    const done = tasks.filter(t => t.done).length;
    const sc = _goalStatusMeta(g);
    const ms = g.milestones || [];
    return `<tr>
      <td style="padding:8px 10px"><button type="button" onclick="openGoalJourneyReport(${g.id})" style="background:none;border:none;color:var(--accent2);cursor:pointer;font-family:var(--font);font-weight:800;padding:0">${escapeHtml(g.icon || '🎯')} ${escapeHtml(g.title)}</button></td>
      <td style="padding:8px 10px;color:${sc.color}">${escapeHtml(sc.label)}</td>
      <td style="padding:8px 10px">${fa(g.progress || 0)}٪</td>
      <td style="padding:8px 10px">${fa(done)}/${fa(tasks.length)}</td>
      <td style="padding:8px 10px">${fa(ms.filter(m => m.done).length)}/${fa(ms.length)}</td>
      <td style="padding:8px 10px;color:var(--text3)">${g.deadline ? escapeHtml(DateService.disp(g.deadline)) : '—'}</td>
    </tr>`;
  }).join('');
  const printRows = goals.map(g => {
    const tasks = _goalLinkedTasks(g.id);
    const done = tasks.filter(t => t.done).length;
    const sc = _goalStatusMeta(g);
    const ms = g.milestones || [];
    return `<tr>
      <td style="padding:8px 10px">${escapeHtml(g.title)}</td>
      <td style="padding:8px 10px">${escapeHtml(sc.label)}</td>
      <td style="padding:8px 10px">${fa(g.progress || 0)}٪</td>
      <td style="padding:8px 10px">${fa(done)}/${fa(tasks.length)}</td>
      <td style="padding:8px 10px">${fa(ms.filter(m => m.done).length)}/${fa(ms.length)}</td>
      <td style="padding:8px 10px">${g.deadline ? escapeHtml(DateService.disp(g.deadline)) : '—'}</td>
    </tr>`;
  }).join('');
  window._goalsOverviewPrintBody = `<table style="width:100%;border-collapse:collapse">
    <thead><tr>
      <th style="text-align:right;padding:8px 10px;border-bottom:2px solid #e5e7eb">هدف</th>
      <th style="text-align:right;padding:8px 10px;border-bottom:2px solid #e5e7eb">وضعیت</th>
      <th style="text-align:right;padding:8px 10px;border-bottom:2px solid #e5e7eb">پیشرفت</th>
      <th style="text-align:right;padding:8px 10px;border-bottom:2px solid #e5e7eb">اقدام‌ها</th>
      <th style="text-align:right;padding:8px 10px;border-bottom:2px solid #e5e7eb">مراحل</th>
      <th style="text-align:right;padding:8px 10px;border-bottom:2px solid #e5e7eb">ددلاین</th>
    </tr></thead>
    <tbody>${printRows}</tbody>
  </table>`;
  openModal('📊 گزارش کلی اهداف', `
    <div style="overflow-x:auto">
      <table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr style="color:var(--text3)">
          <th style="text-align:right;padding:8px 10px;border-bottom:1px solid var(--border)">هدف</th>
          <th style="text-align:right;padding:8px 10px;border-bottom:1px solid var(--border)">وضعیت</th>
          <th style="text-align:right;padding:8px 10px;border-bottom:1px solid var(--border)">پیشرفت</th>
          <th style="text-align:right;padding:8px 10px;border-bottom:1px solid var(--border)">اقدام‌ها</th>
          <th style="text-align:right;padding:8px 10px;border-bottom:1px solid var(--border)">مراحل</th>
          <th style="text-align:right;padding:8px 10px;border-bottom:1px solid var(--border)">ددلاین</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `, [
    { label: '← انتخاب هدف', cls: 'btn-ghost', action: 'openGoalsReportPicker()' },
    { label: '🖨 چاپ / PDF', cls: 'btn-primary', action: 'printGoalsOverviewReport()' },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function printGoalsOverviewReport() {
  const body = window._goalsOverviewPrintBody || '';
  if (!body) { openGoalsOverviewReport(); return; }
  const html = _goalPrintShell('گزارش کلی اهداف', body);
  _goalOpenPrintHtml('گزارش-کلی-اهداف.html', html);
}

function openGoalLinkedItems(id) {
  _goalsInit(); _todosInit(); _habitsInit();
  const g = _db.goals.find(x => x.id === id);
  if (!g) return;
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const todayStr = _todayJalaliStr ? _todayJalaliStr() : '';
  const tasks = (_db.todos||[]).filter(t => t.goal_id === id && !t.archived);
  const habits = (_db.habits||[]).filter(h => h.goal_id === id);

  const tasksHTML = tasks.length ? tasks.map(t => `
    <div style="display:flex;align-items:center;gap:10px;padding:8px 10px;background:var(--bg3);border-radius:8px;margin-bottom:6px">
      <button onclick="_toggleTodo(${t.id});openGoalLinkedItems(${id})" style="width:20px;height:20px;border-radius:50%;flex-shrink:0;cursor:pointer;
        border:2px solid ${t.done?'var(--green)':'var(--border2)'};background:${t.done?'var(--green)':'transparent'};color:white;font-size:11px;font-weight:700">
        ${t.done?'✓':''}
      </button>
      <span style="flex:1;font-size:13px;${t.done?'text-decoration:line-through;color:var(--text3)':'color:var(--text)'}">${escapeHtml(t.title)}</span>
    </div>`).join('') : '<div style="text-align:center;color:var(--text3);font-size:12px;padding:10px">کاری به این هدف لینک نشده</div>';

  const habitsHTML = habits.length ? habits.map(h => {
    const doneToday = (_db.habit_logs||[]).some(l => String(l.habit_id) === String(h.id) && l.date === todayStr && l.done);
    return `<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;background:var(--bg3);border-radius:8px;margin-bottom:6px">
      <button onclick="toggleHabitToday(${h.id});openGoalLinkedItems(${id})" style="width:24px;height:24px;border-radius:50%;flex-shrink:0;cursor:pointer;
        background:${doneToday?'var(--green)':'var(--bg4)'};border:2px solid ${doneToday?'var(--green)':'var(--border2)'};font-size:12px;display:flex;align-items:center;justify-content:center">
        ${doneToday?'✅':(h.icon||'🔥')}
      </button>
      <span style="flex:1;font-size:13px;color:var(--text)">${escapeHtml(h.title)}</span>
    </div>`;
  }).join('') : '<div style="text-align:center;color:var(--text3);font-size:12px;padding:10px">عادتی به این هدف لینک نشده</div>';

  openModal(`🔗 ارتباط‌های «${escapeHtml(g.title)}»`, `
    <div>
      <div style="margin-bottom:16px">
        <div style="font-size:12px;font-weight:600;color:var(--text2);margin-bottom:8px">✅ کارهای مرتبط (${fa(tasks.length)})</div>
        ${tasksHTML}
      </div>
      <div>
        <div style="font-size:12px;font-weight:600;color:var(--text2);margin-bottom:8px">🔥 عادت‌های مرتبط (${fa(habits.length)})</div>
        ${habitsHTML}
      </div>
    </div>
  `, [
    { label: 'بستن', cls: 'btn-primary', action: 'closeModal()' },
  ]);
}

function openAddTodoForGoal(goalId) {
  openAddTodo();
  setTimeout(() => {
    const sel = document.getElementById('todo-goal');
    if (sel) sel.value = String(goalId);
    const quick = document.getElementById('todo-quick');
    if (quick) quick.placeholder = 'اولین قدم امروز برای این هدف...';
    if (typeof _tpExtraSummary === 'function') _tpExtraSummary();
  }, 80);
}

function updateGoalProgress(id, val) {
  const g = (_db.goals||[]).find(x=>x.id===id);
  if (!g) return;
  const prevAchieved = _isGoalAchieved(g);
  if (+val < 100 && !prevAchieved) g.progress_before_done = +val;
  g.progress = +val;
  _touchGoal(g);
  if (g.progress >= 100) {
    g.progress = 100;
    g.status = 'done';
    if (!g.completed_at) g.completed_at = new Date().toISOString();
    g.completed_date_jalali = _goalAchievementDate(g);
    _ensureGoalAchievement(g);
    if (!prevAchieved) showToast('هدف به دستاوردها اضافه شد 🏆', 'success');
  } else if ((g.status || 'active') === 'done') {
    g.status = 'active';
    g.completed_at = '';
    g.completed_date_jalali = '';
    _removeGoalAchievement(g.id);
  }
  _save(false);
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const label = document.getElementById('goal-progress-label-'+id);
  if (label) label.textContent = fa(g.progress) + '٪';
  // به‌روزرسانی زنده صفحه اهداف پشت مودال، بدون نیاز به رفرش
  if (currentPage === 'goals') renderGoals();
}

function _goalStepsHtml(g) {
  const log = (g.step_log || []).slice().reverse().slice(0, 8);
  if (!log.length) return '';
  return `<div class="form-label" style="margin-bottom:4px">آخرین گام‌ها</div>
    ${log.map(s => `<div class="goal-item"><span class="goal-item-title">${escapeHtml(s.title || 'گام امروز')}</span><small>${DateService.disp(s.date_jalali || '')}</small></div>`).join('')}`;
}

function toggleGoalAchievement(id) {
  _goalsInit();
  const g = (_db.goals || []).find(x => x.id === id);
  if (!g) return;
  if (_isGoalAchieved(g)) {
    g.status = 'active';
    g.progress = Math.max(0, Math.min(99, +(g.progress_before_done ?? 99)));
    g.completed_at = '';
    g.completed_date_jalali = '';
    _removeGoalAchievement(g.id);
    _touchGoal(g);
    _save();
    if (currentPage === 'goals') renderGoals();
    showToast('هدف به لیست اهداف برگشت', 'success');
    return;
  }
  openGoalTickChooser(id);
}

function openGoalTickChooser(id) {
  const g = (_db.goals || []).find(x => x.id === id);
  if (!g) return;
  const parts = g.milestones || [];
  const openParts = parts.map((m, i) => ({ m, i })).filter(x => x.m && !x.m.done);
  const partsHtml = parts.length ? `
    <div style="font-size:12px;font-weight:800;color:var(--text);margin:14px 0 8px">کدام بخش را امروز برداشتی؟</div>
    <div style="display:flex;flex-direction:column;gap:6px">
      <label style="display:flex;align-items:flex-start;gap:8px;padding:9px 10px;background:var(--bg3);border:1px solid var(--border);border-radius:10px;cursor:pointer">
        <input type="radio" name="goal-tick-part" value="" checked style="margin-top:3px">
        <span style="font-size:13px;line-height:1.7;color:var(--text)">گام کلی امروز <span style="color:var(--text3);font-size:11px">(بدون بستن یک بخش)</span></span>
      </label>
      ${openParts.map(x => `
        <label style="display:flex;align-items:flex-start;gap:8px;padding:9px 10px;background:var(--bg3);border:1px solid var(--border);border-radius:10px;cursor:pointer">
          <input type="radio" name="goal-tick-part" value="${x.i}" style="margin-top:3px">
          <span style="font-size:13px;line-height:1.7;color:var(--text)">${escapeHtml(x.m.title)}</span>
        </label>`).join('')}
    </div>` : '';
  openModal('این تیک دستاورد است؟', `
    <div style="font-size:14px;font-weight:800;color:var(--text);line-height:1.8;margin-bottom:8px">${escapeHtml(g.icon || '🎯')} ${escapeHtml(g.title)}</div>
    <div class="tp-desc" style="font-size:13px;color:var(--text2);line-height:1.9">
      تیک زدن معمولاً یعنی امروز یک گام در مسیر این هدف برداشتی — نه اینکه هدف تمام شده و باید به دستاوردها برود.
      می‌خواهی این اقدام را به‌عنوان دستاورد ثبت کنم، یا فقط گام امروز؟
    </div>
    ${partsHtml}
  `, [
    { label: 'گام امروز', cls: 'btn-primary', action: `confirmGoalTickAsStep(${id})` },
    { label: 'ثبت دستاورد', cls: 'btn-ghost', action: `confirmGoalTickAsAchievement(${id})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function confirmGoalTickAsStep(id) {
  const picked = document.querySelector('input[name="goal-tick-part"]:checked');
  const raw = picked ? picked.value : '';
  const partIdx = raw === '' ? null : +raw;
  closeModal();
  _goalsInit();
  const g = (_db.goals || []).find(x => x.id === id);
  if (!g || _isGoalAchieved(g)) return;
  const result = _recordGoalStep(g, Number.isFinite(partIdx) ? partIdx : null);
  _save();
  if (currentPage === 'goals') renderGoals();
  if (result.allDone) showToast('گام امروز ثبت شد. همه مرحله‌ها انجام شده؛ اگر هدف تمام است دوباره تیک بزن و دستاورد را ثبت کن', 'success');
  else if (result.partTitle) showToast('گام امروز برای بخش «' + result.partTitle + '» ثبت شد ✓', 'success');
  else showToast('گام امروز در مسیر این هدف ثبت شد ✓', 'success');
}

function confirmGoalTickAsAchievement(id) {
  closeModal();
  _goalsInit();
  const g = (_db.goals || []).find(x => x.id === id);
  if (!g || _isGoalAchieved(g)) return;
  _markGoalAchieved(g);
  _touchGoal(g);
  _save();
  if (currentPage === 'goals') renderGoals();
  showToast('هدف به دستاوردها اضافه شد 🏆', 'success');
}

function toggleMilestone(goalId, idx) {
  const g = (_db.goals||[]).find(x=>x.id===goalId);
  if (!g || !g.milestones[idx]) return;
  g.milestones[idx].done = !g.milestones[idx].done;
  if (g.milestones[idx].done) _recordGoalStep(g, idx);
  else _applyGoalPartProgress(g);
  _touchGoal(g);
  _save();
  _syncGoalProgressFromLinkedWork(goalId);
  if (currentPage === 'goals') renderGoals();
  openGoalDetail(goalId);
}
function deleteMilestone(goalId, idx) {
  const g = (_db.goals||[]).find(x=>x.id===goalId);
  if (!g) return;
  g.milestones.splice(idx, 1);
  _touchGoal(g);
  _save();
  if (currentPage === 'goals') renderGoals();
  openGoalDetail(goalId);
}
function addMilestone(goalId) {
  const g = (_db.goals||[]).find(x=>x.id===goalId);
  if (!g) return;
  const title = (document.getElementById('goal-detail-part')?.value || '').trim();
  if (!title) { showToast('عنوان مرحله را بنویس', 'error'); return; }
  if (!g.milestones) g.milestones = [];
  g.milestones.push({ title, done: false });
  _touchGoal(g);
  _save();
  if (currentPage === 'goals') renderGoals();
  openGoalDetail(goalId);
  _goalReopenAddRow('goal-detail-part');
}

function closeGoalExperience() {
  if (window._goalExperienceCleanup) {
    try { window._goalExperienceCleanup(); } catch(e) {}
    window._goalExperienceCleanup = null;
  }
  if (window._goalTempExperienceId) {
    _db.goals = (_db.goals || []).filter(g => g.id !== window._goalTempExperienceId);
    window._goalTempExperienceId = null;
  }
  const el = document.getElementById('goal-experience-overlay');
  if (el) el.remove();
}

function _openGoalExperience(id, mode) {
  _goalsInit();
  const g = (_db.goals || []).find(x => x.id === id);
  if (!g) return;
  closeGoalExperience();
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const images = _goalVisionImages(g);
  const milestones = g.milestones || [];
  const pace = _goalPace(g);
  const motivation = _goalMotivationToday(g);
  const cinematic = mode === 'vision';
  const hasPresetMusic = !!(g.music_url && String(g.music_url).startsWith('preset:'));
  const hasAudioMusic = !!(g.music_url && !hasPresetMusic);
  let index = 0;

  const overlay = document.createElement('div');
  overlay.id = 'goal-experience-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:10000;background:#05060a;color:white;display:flex;flex-direction:column;overflow:hidden;direction:rtl';

  const slideHtml = images.length
    ? images.map((src, i) => `<img class="gv-slide" src="${escapeHtml(src)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:${i===0?'1':'0'};transform:scale(${i===0?'1.02':'1'});transition:opacity 1.2s ease,transform 6s ease" onerror="_tpHideBrokenImg(this)">`).join('')
    : `<div style="position:absolute;inset:0;background:radial-gradient(circle at 20% 20%,rgba(124,106,247,.35),transparent 34%),radial-gradient(circle at 80% 40%,rgba(62,207,142,.18),transparent 30%),#0f1117"></div>`;

  const milestoneHtml = milestones.length
    ? milestones.map(m => `<div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid rgba(255,255,255,.08)"><span>${m.done?'✅':'⭕'}</span><span style="${m.done?'opacity:.65;text-decoration:line-through':''}">${escapeHtml(m.title)}</span></div>`).join('')
    : '<div style="opacity:.65;font-size:13px">هنوز مرحله‌ای تعریف نشده.</div>';

  overlay.innerHTML = `
    <div style="position:absolute;inset:0">${slideHtml}</div>
    <div style="position:absolute;inset:0;background:${cinematic?'linear-gradient(180deg,rgba(0,0,0,.35),rgba(0,0,0,.78))':'rgba(5,6,10,.84)'}"></div>
    <div style="position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:calc(env(safe-area-inset-top,0px) + 16px) max(20px,env(safe-area-inset-right,0px)) 12px max(20px,env(safe-area-inset-left,0px));flex-shrink:0">
      <button onclick="closeGoalExperience()" style="width:42px;height:42px;border-radius:14px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:white;cursor:pointer;font-size:18px">✕</button>
      <div style="display:flex;align-items:center;gap:8px">
        ${g.music_url ? `<button id="goal-music-toggle" data-music="${escapeHtml(g.music_url)}" onclick="_toggleGoalExperienceMusic()" style="padding:10px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:white;cursor:pointer;font-family:var(--font);font-size:12px">🔇 موسیقی خاموش</button>` : ''}
        <span style="font-size:12px;opacity:.65">${cinematic ? 'نمایش انگیزشی' : 'حالت تمرکز'}</span>
      </div>
    </div>
    <div style="position:relative;z-index:1;flex:1;display:flex;align-items:${cinematic?'center':'stretch'};justify-content:center;padding:20px max(22px,env(safe-area-inset-right,0px)) max(28px,env(safe-area-inset-bottom,0px)) max(22px,env(safe-area-inset-left,0px));overflow:auto">
      <div style="width:100%;max-width:${cinematic?'760px':'860px'};text-align:${cinematic?'center':'right'};display:flex;flex-direction:column;gap:16px;justify-content:${cinematic?'center':'flex-start'}">
        <div style="font-size:${cinematic?'46px':'34px'};line-height:1">${escapeHtml(g.icon || '🎯')}</div>
        <h1 style="font-size:${cinematic?'clamp(28px,6vw,56px)':'clamp(24px,5vw,42px)'};line-height:1.45;margin:0;font-weight:900">${escapeHtml(g.title)}</h1>
        ${g.why ? `<div style="font-size:${cinematic?'clamp(18px,3vw,28px)':'clamp(16px,2.4vw,22px)'};line-height:1.9;font-weight:700;color:#e8eaf0;background:${cinematic?'transparent':'rgba(255,255,255,.06)'};border:${cinematic?'none':'1px solid rgba(255,255,255,.10)'};border-radius:16px;padding:${cinematic?'0':'16px'}">چرا؟<br>${escapeHtml(g.why)}</div>` : ''}
        ${motivation ? `<div style="font-size:15px;line-height:1.9;color:#c8cce0;opacity:.95">امروز یادت باشد: «${escapeHtml(motivation)}»</div>` : ''}
        ${!cinematic && g.vision ? `<div style="background:rgba(124,106,247,.12);border:1px solid rgba(124,106,247,.18);border-radius:16px;padding:16px;font-size:14px;line-height:1.9;color:#dfe2ff">${escapeHtml(g.vision)}</div>` : ''}
        ${!cinematic ? `<div style="background:rgba(255,255,255,.07);border-radius:14px;padding:14px"><b>${fa(g.progress || 0)}٪ · ${pace.label}</b>${pace.text ? `<div style="font-size:12px;opacity:.75;margin-top:4px">${pace.text}</div>` : ''}</div>
        <div style="background:rgba(255,255,255,.06);border-radius:16px;padding:16px">
          <div style="font-size:13px;font-weight:800;margin-bottom:8px">مرحله‌های هدف</div>${milestoneHtml}
        </div>` : ''}
      </div>
    </div>
    ${hasAudioMusic ? `<audio id="goal-experience-audio" src="${escapeHtml(g.music_url)}" loop preload="none"></audio>` : ''}
  `;

  document.body.appendChild(overlay);
  _hydrateGoalVisionSlides(g);
  const escClose = function(e) { if (e.key === 'Escape') closeGoalExperience(); };
  document.addEventListener('keydown', escClose);
  let timer = null;
  if (images.length > 1) {
    timer = setInterval(() => {
      const slides = overlay.querySelectorAll('.gv-slide');
      if (!slides.length) return;
      slides[index].style.opacity = '0';
      slides[index].style.transform = 'scale(1)';
      index = (index + 1) % slides.length;
      slides[index].style.opacity = '1';
      slides[index].style.transform = 'scale(1.05)';
    }, cinematic ? 5200 : 6200);
  }
  window._goalExperienceCleanup = function() {
    document.removeEventListener('keydown', escClose);
    if (timer) clearInterval(timer);
    const audio = document.getElementById('goal-experience-audio');
    if (audio) { try { audio.pause(); } catch(e) {} }
    if (window._goalPresetAudio) {
      try { window._goalPresetAudio.stop(); } catch(e) {}
      window._goalPresetAudio = null;
    }
  };
}

function openGoalVisionMode(id) { _openGoalExperience(id, 'vision'); }
function openGoalFocusMode(id) { _openGoalExperience(id, 'focus'); }

function _toggleGoalExperienceMusic() {
  const audio = document.getElementById('goal-experience-audio');
  const btn = document.getElementById('goal-music-toggle');
  if (!btn) return;
  const music = btn.dataset.music || '';
  if (music.startsWith('preset:')) {
    if (window._goalPresetAudio) {
      window._goalPresetAudio.stop();
      window._goalPresetAudio = null;
      btn.textContent = '🔇 موسیقی خاموش';
    } else {
      window._goalPresetAudio = _startGoalPresetMusic(music);
      if (window._goalPresetAudio) btn.textContent = '🔉 موسیقی روشن';
    }
    return;
  }
  if (!audio) return;
  if (audio.paused) {
    audio.play().then(() => { btn.textContent = '🔉 موسیقی روشن'; }).catch(() => showToast('مرورگر اجازه پخش موسیقی نداد', 'error'));
  } else {
    audio.pause();
    btn.textContent = '🔇 موسیقی خاموش';
  }
}

function _startGoalPresetMusic(kind) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) { showToast('مرورگر از موسیقی داخلی پشتیبانی نمی‌کند', 'error'); return null; }
  const ctx = new AudioCtx();
  const master = ctx.createGain();
  master.gain.value = 0.045;
  master.connect(ctx.destination);
  const presets = {
    'preset:calm': [196, 246.94, 329.63],
    'preset:inspire': [261.63, 329.63, 392],
    'preset:nature': [174.61, 220, 293.66],
    'preset:rain': [130.81, 196, 261.63],
    'preset:piano': [220, 277.18, 329.63],
  };
  const freqs = presets[kind] || presets['preset:calm'];
  const nodes = freqs.map((f, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = i === 0 ? 'sine' : 'triangle';
    osc.frequency.value = f;
    gain.gain.value = 0.18 / freqs.length;
    osc.connect(gain); gain.connect(master); osc.start();
    return { osc, gain };
  });
  return {
    stop() {
      nodes.forEach(n => { try { n.gain.gain.setTargetAtTime(0, ctx.currentTime, .08); n.osc.stop(ctx.currentTime + .25); } catch(e) {} });
      setTimeout(() => { try { ctx.close(); } catch(e) {} }, 350);
    }
  };
}

function openEditGoal(id) {
  const g = (_db.goals||[]).find(x=>x.id===id);
  if (!g) return;
  window._goalFormVisionAssets = window._goalFormVisionAssets || {};
  window._goalFormVisionMusic = window._goalFormVisionMusic || {};
  window._goalFormVisionAssets.eg = _goalVisionItems(g).map(x => ({...x}));
  window._goalFormVisionMusic.eg = g.music_url || '';
  _resetGoalPathDraft('eg');
  _resetGoalPartsDraft('eg', g.milestones || []);
  openModal('✏️ ویرایش هدف', _goalFormHtml('eg', g), [
    { label: '💾 ذخیره هدف', cls: 'btn-primary', action: `saveEditGoal(${id})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  setTimeout(() => { initDatePickers && initDatePickers(); _initGoalFormUX('eg'); }, 50);
}
function saveEditGoal(id) {
  const g = (_db.goals||[]).find(x=>x.id===id);
  if (!g) return;
  g.title = document.getElementById('eg-title')?.value || g.title;
  g.icon = document.getElementById('eg-icon')?.value || g.icon;
  g.category = document.getElementById('eg-category')?.value || '';
  g.period = document.getElementById('eg-period')?.value || 'yearly';
  g.deadline = readCalendarDateField('eg-deadline') || '';
  g.status = document.getElementById('eg-status')?.value || 'active';
  g.why = document.getElementById('eg-why')?.value || '';
  g.vision = document.getElementById('eg-vision')?.value || '';
  g.vision_assets = _readGoalVisionAssets('eg');
  g.vision_images = '';
  g.music_url = _readGoalMusic('eg');
  g.difficulty = document.getElementById('eg-difficulty')?.value || g.difficulty || 'medium';
  g.milestones = _readGoalParts('eg');
  if (_isGoalAchieved(g)) {
    if (g.progress < 100 && g.status === 'done') g.progress = 100;
    if (!g.completed_at) g.completed_at = new Date().toISOString();
    g.completed_date_jalali = _goalAchievementDate(g);
    _ensureGoalAchievement(g);
  } else {
    g.completed_at = '';
    g.completed_date_jalali = '';
    _removeGoalAchievement(g.id);
  }
  _persistVisionAssets(g.vision_assets).then(items => {
    g.vision_assets = items;
    const created = _commitGoalPathTodos(g.id, 'eg');
    _touchGoal(g);
    _save(); closeModal(); if (currentPage === 'goals') renderGoals();
    if (created.length && typeof _syncTodoDelta === 'function') {
      void _syncTodoDelta(created[0], 'create', created.slice(1));
    }
    const extra = created.length
      ? (created.length === 1 ? ' · یک کار جدید ثبت شد' : ` · ${created.length} کار جدید ثبت شد`)
      : '';
    showToast('تغییرات هدف ذخیره شد ✓' + extra, 'success');
  });
}
async function deleteGoal(id) {
  if (!await tpConfirm('این هدف حذف شود؟')) return;
  if (typeof _recordDeletedItems === 'function') _recordDeletedItems('goals', [id]);
  _db.goals = (_db.goals||[]).filter(x=>x.id!==id);
  _removeGoalAchievement(id);
  _save(); showToast('حذف شد','error'); if (currentPage === 'goals') renderGoals();
}

// ── Habits Page ──────────────────────────────────────────────
let _habitFilter = 'active';
let _justToggledHabitId = null;

function _jalaliOrdinal(dateStr) {
  const [jy,jm,jd] = parseJalali(dateStr);
  const [gy,gm,gd] = jalaliToGregorian(jy,jm,jd);
  return Math.floor(new Date(gy,gm-1,gd).getTime() / 86400000);
}

function _habitLogDone(logs, habitId, dateStr) {
  const canon = _habitCanonDate(dateStr);
  if (!canon) return false;
  const key = _jalaliKey(canon);
  return (logs || []).some(l => String(l.habit_id) === String(habitId) && l.done && (_habitCanonDate(l.date) === canon || _jalaliKey(l.date) === key));
}

function _habitStreak(habitId) {
  _habitsInit();
  const logs = _db.habit_logs || [];
  const habit = (_db.habits || []).find(h => String(h.id) === String(habitId));
  const todayStr = _todayJalaliStr ? _todayJalaliStr() : '';
  const startKey = _jalaliKey(_habitStartDate(habit));
  const doneKeys = new Set(logs.filter(l => String(l.habit_id) === String(habitId) && l.done).map(l => _jalaliKey(l.date)).filter(Boolean));
  if (!doneKeys.size) return 0;
  let streak = 0;
  let checkDate = todayStr;
  for (let i = 0; i < 365; i++) {
    const checkKey = _jalaliKey(checkDate);
    if (startKey && checkKey < startKey) break;
    if (doneKeys.has(checkKey)) { streak++; }
    else if (i === 0) { /* امروز هنوز نزده */ }
    else break;
    try {
      const [jy,jm,jd] = parseJalali(checkDate);
      const [gy,gm,gd] = jalaliToGregorian(jy,jm,jd);
      const prev = new Date(gy,gm-1,gd-1);
      const pj = gregorianToJalali(prev.getFullYear(),prev.getMonth()+1,prev.getDate());
      checkDate = formatJalali(...pj);
    } catch(e) { break; }
  }
  return streak;
}

function _habitBestStreak(habitId) {
  _habitsInit();
  const logs = _db.habit_logs || [];
  try {
    const habit = (_db.habits || []).find(h => String(h.id) === String(habitId));
    const startOrd = _jalaliOrdinal(_habitStartDate(habit));
    const ordinals = [...new Set(logs.filter(l => String(l.habit_id) === String(habitId) && l.done).map(l => _jalaliOrdinal(l.date)).filter(o => !startOrd || o >= startOrd))].sort((a,b)=>a-b);
    let best = 0, cur = 0, prev = null;
    for (const o of ordinals) {
      cur = (prev !== null && o === prev + 1) ? cur + 1 : 1;
      if (cur > best) best = cur;
      prev = o;
    }
    return best;
  } catch(e) { return 0; }
}

function _habitMonthSuccess(habitId) {
  _habitsInit();
  const logs = _db.habit_logs || [];
  const habit = (_db.habits || []).find(h => String(h.id) === String(habitId));
  const todayStr = _todayJalaliStr ? _todayJalaliStr() : '';
  try {
    const [ty, tm, td] = parseJalali(todayStr);
    const startKey = _jalaliKey(_habitStartDate(habit));
    const todayKey = _jalaliKey(todayStr);
    const monthStartKey = _jalaliKey(_formatJalali(ty, tm, 1));
    const fromKey = Math.max(startKey, monthStartKey);
    const toKey = todayKey;
    if (!fromKey || toKey < fromKey) return 0;
    let eligible = 0;
    for (let d = 1; d <= td; d++) {
      const key = _jalaliKey(_formatJalali(ty, tm, d));
      if (key >= fromKey && key <= toKey) eligible++;
    }
    if (!eligible) return 0;
    const doneThisMonth = [...new Set(logs.filter(l => String(l.habit_id) === String(habitId) && l.done).map(l => _habitCanonDate(l.date)).filter(Boolean))]
      .filter(d => {
        const p = parseJalali(d);
        if (!p) return false;
        const key = _jalaliKey(d);
        return p[0] === ty && p[1] === tm && key >= fromKey && key <= toKey;
      }).length;
    return Math.round(doneThisMonth / eligible * 100);
  } catch(e) { return 0; }
}

function _habitLastDone(habitId) {
  _habitsInit();
  const logs = _db.habit_logs || [];
  const todayStr = _todayJalaliStr ? _todayJalaliStr() : '';
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const doneLogs = logs.filter(l => String(l.habit_id) === String(habitId) && l.done && (l.date || l.logged_at))
    .sort((a, b) => (_jalaliKey(b.date) - _jalaliKey(a.date)) || (new Date(b.logged_at || 0) - new Date(a.logged_at || 0)));
  if (!doneLogs.length) return null;
  const last = doneLogs[0];
  const dt = last.logged_at ? _timeZoneParts(new Date(last.logged_at)) : null;
  const timeStr = dt ? (fa(String(dt.hour).padStart(2,'0')) + ':' + fa(String(dt.minute).padStart(2,'0'))) : '';
  if (last.date === todayStr) return timeStr ? `امروز ساعت ${timeStr}` : 'امروز';
  try {
    const daysAgo = _jalaliOrdinal(todayStr) - _jalaliOrdinal(last.date);
    if (daysAgo === 1) return 'دیروز';
    return `${fa(daysAgo)} روز پیش`;
  } catch(e) { return last.date; }
}

function renderHabits() {
  _habitsInit();
  updateTopbarActions('');
  const pageBar = `<div class="tp-page-head-bar">
    <div class="tp-page-actions">
      <button class="btn btn-ghost btn-sm" data-ai-text${_aiTextHidden()} onclick="openHabitAiCoach()">✨ تحلیل عادت‌ها</button>
    </div>
    ${_teamPerm('habits') ? `<button class="btn btn-primary tp-mobile-fab" onclick="openAddHabit()">+ عادت جدید</button>` : ''}
  </div>`;

  const habits = _db.habits || [];
  const logs = _db.habit_logs || [];
  const todayStr = _todayJalaliStr ? _todayJalaliStr() : '';
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const weekdayLabels = ['ش','ی','د','س','چ','پ','ج'];

  if (habits.length === 0) {
    setContent(`${pageBar}
      <div style="max-width:920px;margin:40px auto;text-align:center;padding:40px 20px">
        <div style="font-size:56px;margin-bottom:16px">🔥</div>
        <h2 style="font-size:18px;font-weight:700;margin-bottom:8px;color:var(--text)">هنوز عادتی تعریف نکرده‌ای</h2>
        <p style="color:var(--text2);font-size:13px;margin-bottom:24px;line-height:1.8">
          عادت‌های مثبت روزانه‌ات را اینجا پیگیری کن. استمرار بساز و ثابت‌قدم باش!
        </p>
      </div>`);
    return;
  }

  const getStreak = _habitStreak;
  const getBestStreak = _habitBestStreak;
  const getMonthSuccess = _habitMonthSuccess;
  const getLastDone = _habitLastDone;

  // ── فیلتر و آرشیو ─────────────────────────────
  const activeHabits = habits.filter(h => !h.archived);
  const archivedHabits = habits.filter(h => h.archived);
  const isHabitDoneToday = h => logs.some(l => String(l.habit_id) === String(h.id) && l.date === todayStr && l.done);
  const doneTodayCount = activeHabits.filter(isHabitDoneToday).length;
  const undoneTodayCount = activeHabits.length - doneTodayCount;

  let displayHabits;
  if (_habitFilter === 'archived') displayHabits = archivedHabits;
  else if (_habitFilter === 'today_done') displayHabits = activeHabits.filter(isHabitDoneToday);
  else if (_habitFilter === 'today_undone') displayHabits = activeHabits.filter(h => !isHabitDoneToday(h));
  else displayHabits = activeHabits;
  displayHabits = [...displayHabits].sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff) return pinDiff;
    if (_habitFilter === 'active') {
      const doneDiff = (isHabitDoneToday(a) ? 1 : 0) - (isHabitDoneToday(b) ? 1 : 0);
      if (doneDiff) return doneDiff;
    }
    return 0;
  });

  const bestStreakOverall = Math.max(0, ...activeHabits.map(h => getStreak(h.id)));
  const avgMonthSuccess = activeHabits.length ? Math.round(activeHabits.reduce((s, h) => s + getMonthSuccess(h.id), 0) / activeHabits.length) : 0;
  const todayPct = activeHabits.length ? Math.round((doneTodayCount / activeHabits.length) * 100) : 0;
  const allDoneToday = activeHabits.length > 0 && doneTodayCount === activeHabits.length;

  const filterTabs = [
    { key: 'active', label: 'فعال', icon: '🔥', count: activeHabits.length },
    { key: 'today_undone', label: 'باقی‌مانده', icon: '⭕', count: undoneTodayCount },
    { key: 'today_done', label: 'انجام‌شده', icon: '✅', count: doneTodayCount },
    ...(archivedHabits.length > 0 || _habitFilter === 'archived' ? [{ key: 'archived', label: 'آرشیو', icon: '🗃', count: archivedHabits.length }] : []),
  ];

  const topToolbarHTML = `
    <div class="habits-top-toolbar">
      <div class="habits-filter-bar" role="tablist" aria-label="فیلتر عادت‌ها">
        ${filterTabs.map(t => `<button type="button" role="tab" class="habits-filter-chip${_habitFilter === t.key ? ' is-active' : ''}" aria-selected="${_habitFilter === t.key}" onclick="_tpHabitFilter('${t.key}')">${escapeHtml(t.icon)} ${escapeHtml(t.label)} <span>(${fa(t.count)})</span></button>`).join('')}
      </div>
      <div class="habits-top-meta">
        ${bestStreakOverall > 0 ? `<span class="habits-stat-pill" title="بهترین استمرار فعال">🏆 ${fa(bestStreakOverall)} روز</span>` : ''}
        <span class="habits-stat-pill is-blue" title="میانگین موفقیت این ماه">📈 ${fa(avgMonthSuccess)}٪</span>
        <button id="habits-view-toggle" type="button" onclick="_toggleHabitsView()" title="تغییر نما" class="goals-view-btn">
          <span id="habits-view-icon">${_habitsViewMode === 'compact' ? '📋' : '🗂'}</span><span id="habits-view-label">${_habitsViewMode === 'compact' ? 'نمای جزئیات' : 'نمای شبکه‌ای'}</span>
        </button>
      </div>
    </div>`;

  const todayProgressBarHTML = `
    <div class="habits-today-bar${allDoneToday ? ' is-all-done' : ''}">
      <div class="habits-today-head">
        <div class="habits-today-title">
          <strong>${allDoneToday ? '🎉 همه عادت‌های امروز تکمیل شد!' : `پیشرفت امروز: ${fa(doneTodayCount)} از ${fa(activeHabits.length)} عادت`}</strong>
        </div>
        <span class="habits-today-pct">${fa(todayPct)}٪</span>
      </div>
      <div class="habits-today-track"><div class="habits-today-fill" style="width:${todayPct}%"></div></div>
    </div>`;

  if (displayHabits.length === 0) {
    setContent(`${pageBar}
      <div class="habits-page-wrap">
        ${topToolbarHTML}
        ${todayProgressBarHTML}
        <div style="text-align:center;color:var(--text3);font-size:13px;padding:36px 20px">
          ${_habitFilter === 'today_undone' && activeHabits.length ? '🎉 همه عادت‌های امروز انجام شده‌اند!' : 'موردی برای این فیلتر پیدا نشد.'}
        </div>
      </div>`);
    return;
  }

  const justToggledId = _justToggledHabitId;
  _justToggledHabitId = null;
  const nowHHMM = _appTimeLabel();

  const renderLast7 = (h) => {
    const startDate = _habitStartDate(h);
    const startKey = _jalaliKey(startDate);
    return `<div class="habit-week-strip">${Array.from({ length: 7 }, (_, i) => {
      try {
        const [jy, jm, jd] = parseJalali(todayStr);
        const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
        const d = new Date(gy, gm - 1, gd - (6 - i));
        const dj = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
        const dateStr = formatJalali(...dj);
        const done = _habitLogDone(logs, h.id, dateStr);
        const isToday = _jalaliKey(dateStr) === _jalaliKey(todayStr);
        const canTick = _habitDateAllowed(h, dateStr);
        const beforeStart = _jalaliKey(dateStr) < startKey;
        const wLabel = weekdayLabels[d.getDay() === 6 ? 0 : d.getDay() + 1] || '';
        const enDate = _habitEnDate(dateStr);
        return `<div class="habit-day-cell">
          <span class="habit-day-lbl${isToday ? ' is-today' : ''}">${wLabel}</span>
          <button type="button" class="habit-day-dot${done ? ' is-done' : ''}${isToday ? ' is-today' : ''}${beforeStart ? ' is-before' : ''}" ${canTick ? `data-habit-check="1" data-habit-date="${enDate}"` : 'disabled'}
            title="${DateService.disp(dateStr)}${isToday ? ' (امروز)' : ''}${canTick ? ' — برای ثبت یا لغو بزن' : beforeStart ? ' — قبل از تاریخ شروع' : ''}">${done ? '✓' : ''}</button>
        </div>`;
      } catch (e) { return '<div class="habit-day-cell"></div>'; }
    }).join('')}</div>`;
  };

  const fullCardsHtml = displayHabits.map(h => {
    const doneToday = isHabitDoneToday(h);
    const streak = getStreak(h.id);
    const bestStreak = getBestStreak(h.id);
    const monthSuccess = getMonthSuccess(h.id);
    const lastDone = getLastDone(h.id);
    const color = h.color || 'var(--amber)';
    const justToggled = h.id === justToggledId;
    const startDate = _habitStartDate(h);
    const wasBroken = !doneToday && bestStreak > 0 && streak === 0;
    const timeNotYetDue = !!h.time && !doneToday && nowHHMM < h.time;
    const status = doneToday
      ? { icon: '✅', text: 'انجام شد', color: 'var(--green)' }
      : timeNotYetDue
        ? { icon: '⏳', text: `ساعت ${h.time}`, color: 'var(--text3)' }
        : { icon: '⭕', text: 'انجام نشده', color: 'var(--text3)' };

    let motivation = '';
    if (wasBroken) motivation = '💪 استمرارت قطع شد؛ از امروز دوباره شروع کن.';
    else if (bestStreak > streak && bestStreak - streak <= 3) motivation = `🔥 فقط ${fa(bestStreak - streak)} روز دیگه تا رکورد جدیدت!`;

    const linkedGoal = h.goal_id ? (_db.goals || []).find(x => x.id === h.goal_id) : null;
    const nextR = _habitNextCustomReminder(h);

    return `<div class="habit-clean-card is-full${doneToday ? ' is-done' : ''}${wasBroken ? ' is-broken' : ''}${justToggled ? ' habit-card-flash' : ''}" onclick="_onHabitCardClick(event,${h.id})" style="opacity:${h.archived ? 0.6 : 1}">
      <div class="habit-card-head">
        <button type="button" data-habit-check="1" title="${doneToday ? 'برای لغو ثبت امروز بزن' : 'برای ثبت انجام امروز بزن'}"
          class="habit-check-btn${doneToday ? ' is-done' : ''}${justToggled ? ' habit-checkbox-pop' : ''}">${doneToday ? '✓' : ''}</button>
        <div class="habit-card-main">
          <div class="habit-card-title">${h.pinned ? '<span title="پین شده">📌</span>' : ''}<span>${escapeHtml(h.title)}</span><span>${escapeHtml(h.icon || '🔥')}</span></div>
          <div class="habit-card-meta">
            <span style="color:${status.color};font-weight:700">${status.icon} ${escapeHtml(status.text)}</span>
            ${lastDone ? `<span>· ${lastDone}</span>` : ''}
            ${startDate ? `<span>· شروع ${DateService.disp(startDate)}</span>` : ''}
            ${nextR ? `<span data-habit-skip="1" onclick="openHabitCustomReminders(${h.id})" style="cursor:pointer">· 🔔 ${DateService.disp(nextR.date)}${nextR.time ? ' ' + nextR.time : ''}</span>` : ''}
          </div>
        </div>
        <div class="habit-streak-box">
          <span class="${justToggled ? 'habit-streak-pop' : ''}" style="color:${color}">${streak > 0 ? '🔥' : ''} ${fa(streak)}</span>
          <small>رکورد ${fa(bestStreak)}</small>
        </div>
        <button type="button" data-habit-skip="1" class="habit-menu-btn" onclick="openHabitMenu(${h.id})" title="گزینه‌ها">⋮</button>
      </div>
      ${linkedGoal ? `<button type="button" data-habit-skip="1" class="habit-goal-link" onclick="openGoalDetail(${linkedGoal.id})">🎯 ${escapeHtml(linkedGoal.title)}</button>` : ''}
      ${renderLast7(h)}
      <div class="habit-month-row">
        <div class="habit-month-track"><div class="habit-month-fill" style="width:${monthSuccess}%"></div></div>
        <span>ماهانه ${fa(monthSuccess)}٪</span>
      </div>
      ${motivation ? `<div class="habit-note-line">${motivation}</div>` : ''}
    </div>`;
  }).join('');

  const compactCardsHtml = displayHabits.map(h => {
    const doneToday = isHabitDoneToday(h);
    const streak = getStreak(h.id);
    const monthSuccess = getMonthSuccess(h.id);
    const color = h.color || 'var(--amber)';
    const justToggled = h.id === justToggledId;
    const timeNotYetDue = !!h.time && !doneToday && nowHHMM < h.time;
    const linkedGoal = h.goal_id ? (_db.goals || []).find(x => x.id === h.goal_id) : null;

    return `<div class="habit-clean-card${doneToday ? ' is-done' : ''}${justToggled ? ' habit-card-flash' : ''}" onclick="_onHabitCardClick(event,${h.id})" style="opacity:${h.archived ? 0.6 : 1}">
      <div class="habit-card-head">
        <button type="button" data-habit-check="1" title="${doneToday ? 'برای لغو ثبت امروز بزن' : 'برای ثبت انجام امروز بزن'}"
          class="habit-check-btn${doneToday ? ' is-done' : ''}${justToggled ? ' habit-checkbox-pop' : ''}">${doneToday ? '✓' : ''}</button>
        <div class="habit-card-main">
          <div class="habit-card-title">${h.pinned ? '<span title="پین شده">📌</span>' : ''}<span>${escapeHtml(h.title)}</span><span>${escapeHtml(h.icon || '🔥')}</span></div>
          <div class="habit-card-meta">
            <span style="color:${doneToday ? 'var(--green)' : 'var(--text3)'};font-weight:700">${doneToday ? '✅ انجام شد' : timeNotYetDue ? `⏳ ساعت ${h.time}` : '⭕ انجام نشده'}</span>
            ${h.time && !timeNotYetDue ? `<span>· ⏰ ${h.time}</span>` : ''}
          </div>
        </div>
        <div class="habit-streak-box">
          <span style="color:${color}">${streak > 0 ? '🔥' : ''} ${fa(streak)}</span>
          <small>استمرار</small>
        </div>
        <button type="button" data-habit-skip="1" class="habit-menu-btn" onclick="openHabitMenu(${h.id})" title="گزینه‌ها">⋮</button>
      </div>
      ${linkedGoal ? `<button type="button" data-habit-skip="1" class="habit-goal-link" onclick="openGoalDetail(${linkedGoal.id})">🎯 ${escapeHtml(linkedGoal.title)}</button>` : ''}
      ${renderLast7(h)}
      <div class="habit-month-row">
        <div class="habit-month-track"><div class="habit-month-fill" style="width:${monthSuccess}%"></div></div>
        <span>${fa(monthSuccess)}٪</span>
      </div>
    </div>`;
  }).join('');

  setContent(`${pageBar}
    <div class="habits-page-wrap">
      ${topToolbarHTML}
      ${todayProgressBarHTML}
      <div id="habits-compact-view" style="display:${_habitsViewMode === 'compact' ? 'block' : 'none'};margin-bottom:16px">
        <div class="habits-clean-grid">${compactCardsHtml}</div>
      </div>
      <div id="habits-full-view" style="display:${_habitsViewMode === 'compact' ? 'none' : 'block'}">
        ${fullCardsHtml}
      </div>
    </div>`);
  _scheduleAllHabitCustomReminders();
}

function _onHabitCardClick(event, habitId) {
  let t = event && event.target;
  if (t && t.nodeType === 3) t = t.parentElement;
  if (t && typeof t.closest === 'function') {
    if (t.closest('[data-habit-skip]')) return;
    if (t.closest('[data-habit-check]')) {
      const dateEl = t.closest('[data-habit-date]') || t.closest('[data-habit-check]');
      const dateStr = dateEl && dateEl.getAttribute('data-habit-date');
      if (dateStr) toggleHabitDate(habitId, dateStr);
      else toggleHabitToday(habitId);
      return;
    }
  }
  openHabitDetail(habitId);
}

function toggleHabitToday(habitId) {
  return toggleHabitDate(habitId, _todayJalaliStr ? _todayJalaliStr() : '');
}

function toggleHabitDate(habitId, dateStr) {
  _habitsInit();
  const habit = (_db.habits || []).find(h => String(h.id) === String(habitId));
  if (!habit) return;
  const date = _habitCanonDate(dateStr || (_todayJalaliStr ? _todayJalaliStr() : ''));
  if (!date) { showToast('تاریخ نامعتبر است', 'error'); return; }
  if (!_habitDateAllowed(habit, date)) {
    showToast('فقط روزهای از تاریخ شروع تا امروز را می‌توان ثبت کرد', 'error');
    return;
  }
  const logId = String(habitId) + '__' + String(date);
  const existing = (_db.habit_logs || []).find(l => String(l.id) === logId || (String(l.habit_id) === String(habitId) && (_habitCanonDate(l.date) === date || l.date === dateStr)));
  let nowDone;
  if (existing) {
    if (existing.id == null) existing.id = logId;
    existing.habit_id = habitId;
    existing.date = date;
    existing.done = !existing.done;
    existing.logged_at = new Date().toISOString();
    nowDone = existing.done;
  }
  else { _db.habit_logs.push({ id: logId, habit_id: habitId, date, done: true, logged_at: new Date().toISOString() }); nowDone = true; }
  _justToggledHabitId = nowDone ? habitId : null;
  if (nowDone && habit.goal_id && typeof _todayJalaliStr === 'function' && date === _todayJalaliStr()) {
    const linkedGoal = (_db.goals || []).find(g => String(g.id) === String(habit.goal_id));
    if (linkedGoal && !_isGoalAchieved(linkedGoal) && !_goalHasStepToday(linkedGoal)) {
      _recordGoalStep(linkedGoal, null);
    }
  }
  _save();
  // Called from the dashboard too — renderHabits() would replace the home
  // content, so only re-render the habits page when we are actually on it.
  // The dashboard caller (_homeToggleHabit) re-renders home itself.
  if (typeof currentPage === 'undefined' || currentPage === 'habits') renderHabits();
}

function openAddHabit() {
  openModal('🔥 عادت جدید', `
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">نام عادت *</label>
        <input class="form-input" id="hab-title" placeholder="مثلاً: ورزش صبحگاهی" autofocus>
      </div>
      <div class="form-group">
        <label class="form-label">آیکون</label>
        <input class="form-input" id="hab-icon" value="🔥" placeholder="🔥" style="font-size:18px">
      </div>
      <div class="form-group">
        <label class="form-label">رنگ</label>
        <select class="form-select" id="hab-color">
          <option value="#fbbf24">🟡 طلایی</option>
          <option value="#3ecf8e">🟢 سبز</option>
          <option value="#60a5fa">🔵 آبی</option>
          <option value="#f472b6">🩷 صورتی</option>
          <option value="#f87171">🔴 قرمز</option>
          <option value="#a78bfa">🟣 بنفش</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">⏰ زمان انجام</label>
        <input class="form-input" id="hab-time" type="time" style="direction:ltr">
      </div>
      <div class="form-group">
        ${calendarDateFieldHtml('hab-start', _todayJalaliStr ? _todayJalaliStr() : '', '📅 تاریخ شروع')}
      </div>
      <div class="form-group full">
        <label class="form-label">🎯 مرتبط با هدف (اختیاری)</label>
        <select class="form-input" id="hab-goal">${_buildGoalSelectOptions('')}</select>
      </div>
      <div class="form-group full">
        <label class="form-label">📝 توضیحات</label>
        <input class="form-input" id="hab-desc" placeholder="توضیح کوتاه...">
      </div>
      <div class="form-group full">
        <label class="form-label">🔔 یادآوری</label>
        <select class="form-input" id="hab-remind">
          <option value="0">بدون یادآوری</option>
          <option value="5">۵ دقیقه قبل</option>
          <option value="10">۱۰ دقیقه قبل</option>
          <option value="15" selected>۱۵ دقیقه قبل</option>
          <option value="30">۳۰ دقیقه قبل</option>
          <option value="60">۱ ساعت قبل</option>
          <option value="120">۲ ساعت قبل</option>
        </select>
        <div class="tp-desc" style="font-size:11px;color:var(--text3);margin-top:6px;line-height:1.7">یادآوری روزانه نسبت به زمان انجام است. برای یک روز مشخص و اقدام خاص، بعد از ذخیره از منوی عادت «یادآوری سفارشی» را بزن.</div>
      </div>
      <div id="hab-notif-status" style="font-size:11px;padding:6px 10px;border-radius:6px;margin-top:4px;
        background:${('Notification' in window && Notification.permission==='granted')?'rgba(62,207,142,.1)':'rgba(251,191,36,.1)'};
        color:${('Notification' in window && Notification.permission==='granted')?'var(--green)':'var(--amber)'}">
        ${('Notification' in window && Notification.permission==='granted')
          ? '🔔 نوتیفیکیشن فعال است — در زمان مقرر یادآوری دریافت می‌کنید'
          : '⚠️ نوتیفیکیشن غیرفعال است — برای فعال‌سازی روی دکمه زیر کلیک کنید'}
        ${!('Notification' in window && Notification.permission==='granted')
          ? '<button onclick="_requestHabitNotifPermission()" style="margin-right:8px;font-size:11px;padding:2px 8px;border-radius:4px;border:1px solid var(--amber);background:transparent;color:var(--amber);cursor:pointer;font-family:var(--font)">فعال‌سازی</button>'
          : ''}
      </div>
    </div>
  `, [
    { label: '+ ذخیره', cls: 'btn-primary', action: 'saveNewHabit()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}

async function saveNewHabit() {
  _habitsInit();
  const title = document.getElementById('hab-title')?.value.trim();
  if (!title) { showToast('نام عادت را وارد کنید', 'error'); return; }
  const goalId = document.getElementById('hab-goal')?.value || '';
  const habitTime = document.getElementById('hab-time')?.value || '';
  const startDate = _habitCanonDate(readCalendarDateField('hab-start')) || (_todayJalaliStr ? _todayJalaliStr() : '');
  const remindMin = parseInt(document.getElementById('hab-remind')?.value || '0');
  if (remindMin > 0 && !habitTime) {
    showToast('برای ارسال نوتیفیکیشن، زمان انجام عادت را مشخص کن', 'error');
    return;
  }
  if (remindMin > 0 && !(await _ensureReminderPushEnabled('hab-notif-status'))) return;
  const newId = _db._nextId.habits++;
  _db.habits.push({
    id: newId,
    title,
    icon: document.getElementById('hab-icon')?.value || '🔥',
    color: document.getElementById('hab-color')?.value || '#fbbf24',
    time: habitTime,
    remind_min: remindMin,
    start_date: startDate,
    goal_id: goalId ? +goalId : null,
    desc: document.getElementById('hab-desc')?.value || '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  _save();
  if (remindMin > 0 && habitTime) _scheduleHabitNotification(newId, title, habitTime, remindMin);
  closeModal(); showToast('عادت ذخیره شد ✓', 'success');
  if (currentPage === 'habits') renderHabits();
}

function openEditHabit(id) {
  _habitsInit();
  const h = _db.habits.find(x => x.id === id);
  if (!h) return;
  const colors = ['#fbbf24','#3ecf8e','#60a5fa','#f472b6','#f87171','#a78bfa'];
  const colorLabels = ['🟡 طلایی','🟢 سبز','🔵 آبی','🩷 صورتی','🔴 قرمز','🟣 بنفش'];
  openModal('✏️ ویرایش عادت', `
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">نام عادت *</label>
        <input class="form-input" id="hab-title" value="${escapeHtml(h.title||'')}" autofocus>
      </div>
      <div class="form-group">
        <label class="form-label">آیکون</label>
        <input class="form-input" id="hab-icon" value="${escapeHtml(h.icon||'🔥')}" style="font-size:18px">
      </div>
      <div class="form-group">
        <label class="form-label">رنگ</label>
        <select class="form-select" id="hab-color">
          ${colors.map((c,i)=>`<option value="${c}" ${h.color===c?'selected':''}>${colorLabels[i]}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">⏰ زمان انجام</label>
        <input class="form-input" id="hab-time" type="time" value="${h.time||''}" style="direction:ltr">
      </div>
      <div class="form-group">
        ${calendarDateFieldHtml('hab-start', _habitStartDate(h), '📅 تاریخ شروع')}
      </div>
      <div class="form-group full">
        <label class="form-label">🎯 مرتبط با هدف (اختیاری)</label>
        <select class="form-input" id="hab-goal">${_buildGoalSelectOptions(h.goal_id||'')}</select>
      </div>
      <div class="form-group full">
        <label class="form-label">📝 توضیحات</label>
        <input class="form-input" id="hab-desc" value="${escapeHtml(h.desc||'')}">
      </div>
      <div class="form-group full">
        <label class="form-label">🔔 یادآوری</label>
        <select class="form-input" id="hab-remind">
          <option value="0" ${(h.remind_min||0)===0?'selected':''}>بدون یادآوری</option>
          <option value="5" ${(h.remind_min||0)===5?'selected':''}>۵ دقیقه قبل</option>
          <option value="10" ${(h.remind_min||0)===10?'selected':''}>۱۰ دقیقه قبل</option>
          <option value="15" ${(h.remind_min||0)===15?'selected':''}>۱۵ دقیقه قبل</option>
          <option value="30" ${(h.remind_min||0)===30?'selected':''}>۳۰ دقیقه قبل</option>
          <option value="60" ${(h.remind_min||0)===60?'selected':''}>۱ ساعت قبل</option>
          <option value="120" ${(h.remind_min||0)===120?'selected':''}>۲ ساعت قبل</option>
        </select>
        <div class="tp-desc" style="font-size:11px;color:var(--text3);margin-top:6px;line-height:1.7">یادآوری روزانه نسبت به زمان انجام است. برای یک روز مشخص و اقدام خاص از منوی عادت «یادآوری سفارشی» را باز کن.</div>
      </div>
      <div id="hab-notif-status" style="font-size:11px;padding:6px 10px;border-radius:6px;margin-top:4px;
        background:${('Notification' in window && Notification.permission==='granted')?'rgba(62,207,142,.1)':'rgba(251,191,36,.1)'};
        color:${('Notification' in window && Notification.permission==='granted')?'var(--green)':'var(--amber)'}">
        ${('Notification' in window && Notification.permission==='granted')
          ? '🔔 نوتیفیکیشن فعال است — در زمان مقرر یادآوری دریافت می‌کنید'
          : '⚠️ نوتیفیکیشن غیرفعال است — برای فعال‌سازی روی دکمه زیر کلیک کنید'}
        ${!('Notification' in window && Notification.permission==='granted')
          ? '<button onclick="_requestHabitNotifPermission()" style="margin-right:8px;font-size:11px;padding:2px 8px;border-radius:4px;border:1px solid var(--amber);background:transparent;color:var(--amber);cursor:pointer;font-family:var(--font)">فعال‌سازی</button>'
          : ''}
      </div>
    </div>
  `, [
    { label: '💾 ذخیره', cls: 'btn-primary', action: `saveEditHabit(${id})` },
    { label: '🗑 حذف', cls: 'btn-danger', action: `closeModal();deleteHabit(${id})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}

async function saveEditHabit(id) {
  const h = (_db.habits||[]).find(x => x.id === id);
  if (!h) return;
  const title = document.getElementById('hab-title')?.value.trim();
  if (!title) { showToast('نام عادت را وارد کنید', 'error'); return; }
  const goalId = document.getElementById('hab-goal')?.value || '';
  const habitTime = document.getElementById('hab-time')?.value || '';
  const startDate = _habitCanonDate(readCalendarDateField('hab-start')) || _habitStartDate(h);
  const remindMin = parseInt(document.getElementById('hab-remind')?.value || '0');
  if (remindMin > 0 && !habitTime) {
    showToast('برای ارسال نوتیفیکیشن، زمان انجام عادت را مشخص کن', 'error');
    return;
  }
  if (remindMin > 0 && !(await _ensureReminderPushEnabled('hab-notif-status'))) return;
  Object.assign(h, {
    title,
    icon: document.getElementById('hab-icon')?.value || '🔥',
    color: document.getElementById('hab-color')?.value || '#fbbf24',
    time: habitTime,
    remind_min: remindMin,
    start_date: startDate,
    goal_id: goalId ? +goalId : null,
    desc: document.getElementById('hab-desc')?.value || '',
    updated_at: new Date().toISOString(),
  });
  _save();
  if (remindMin > 0 && habitTime) _scheduleHabitNotification(id, title, habitTime, remindMin);
  closeModal(); showToast('ذخیره شد ✓', 'success');
  if (currentPage === 'habits') renderHabits();
}

function _requestHabitNotifPermission() {
  _ensureReminderPushEnabled('hab-notif-status');
}

function _scheduleHabitNotification(id, title, habitTime, remindMinutes) {
  if (typeof _isTeamGuest === 'function' && _isTeamGuest()) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (!habitTime || remindMinutes <= 0) return;
  try {
    const [h, m] = habitTime.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return;
    const now = new Date();
    const today = _appTodayGregorianParts();
    const notifDate = _zonedWallTimeToLocalDate(today.year, today.month, today.day, h, m, 0);
    notifDate.setMinutes(notifDate.getMinutes() - remindMinutes);
    if (notifDate <= now) {
      const tomorrowJ = _addDays(..._todayJalali(), 1);
      const [gy, gm, gd] = jalaliToGregorian(tomorrowJ[0], tomorrowJ[1], tomorrowJ[2]);
      const nextDate = _zonedWallTimeToLocalDate(gy, gm, gd, h, m, 0);
      notifDate.setTime(nextDate.getTime() - remindMinutes * 60000);
    }
    const delay = notifDate.getTime() - now.getTime();
    if (delay > 0 && delay < 48 * 3600 * 1000) {
      setTimeout(() => {
        _notify('🔥 ' + title, {
          body: 'وقت انجام عادتته — TeamPulse',
          icon: '/favicon.png',
          tag: 'habit-' + id,
        });
      }, delay);
    }
  } catch(e) { console.warn('Habit notification schedule failed:', e); }
}

const _habitCustomTimerKeys = new Set();

function _habitCustomNextFire(rem) {
  if (!rem || rem.done || !rem.time) return null;
  const [hh, mm] = String(rem.time).split(':').map(Number);
  if (isNaN(hh) || isNaN(mm)) return null;
  const toWhen = (dateStr) => {
    const p = parseJalali(dateStr);
    if (!p) return null;
    const [gy, gm, gd] = jalaliToGregorian(p[0], p[1], p[2]);
    return { when: _zonedWallTimeToLocalDate(gy, gm, gd, hh, mm, 0), date: dateStr };
  };
  if ((rem.repeat || 'once') === 'weekly') {
    let cur = _todayJalaliStr ? _todayJalaliStr() : '';
    const target = _habitWeekdayJs(rem.date);
    for (let i = 0; i < 8; i++) {
      if (_habitWeekdayJs(cur) === target) {
        const hit = toWhen(cur);
        if (hit && hit.when > new Date()) return hit;
      }
      const p = parseJalali(cur);
      if (!p) break;
      cur = _formatJalali(..._addDays(p[0], p[1], p[2], 1));
    }
    return null;
  }
  return toWhen(rem.date);
}

function _scheduleHabitCustomReminder(habit, rem) {
  if (typeof _isTeamGuest === 'function' && _isTeamGuest()) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const fire = _habitCustomNextFire(rem);
  if (!fire) return;
  const delay = fire.when.getTime() - Date.now();
  if (delay <= 0 || delay >= 48 * 3600 * 1000) return;
  const key = String(habit.id) + ':' + String(rem.id) + ':' + fire.date + ':' + rem.time;
  if (_habitCustomTimerKeys.has(key)) return;
  _habitCustomTimerKeys.add(key);
  setTimeout(() => {
    _notify('🔥 ' + (habit.title || 'عادت'), {
      body: (rem.action ? rem.action + ' — ' : '') + 'ساعت ' + rem.time,
      icon: '/favicon.png',
      tag: 'habit-custom-' + habit.id + '-' + rem.id,
    });
  }, delay);
}

function _scheduleAllHabitCustomReminders() {
  (_db.habits || []).forEach(h => {
    if (h.archived) return;
    _habitCustomList(h).forEach(r => _scheduleHabitCustomReminder(h, r));
  });
}

function openHabitCustomReminders(id) {
  _habitsInit();
  const h = (_db.habits || []).find(x => String(x.id) === String(id));
  if (!h) return;
  const todayKey = _jalaliKey(_todayJalaliStr ? _todayJalaliStr() : '');
  const rows = [..._habitCustomList(h)].sort((a, b) => _jalaliKey(a.date) - _jalaliKey(b.date));
  const itemHtml = rows.map(r => {
    const past = (r.repeat || 'once') !== 'weekly' && _jalaliKey(r.date) < todayKey;
    return `<div style="display:flex;align-items:flex-start;gap:8px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;margin-bottom:8px;background:var(--bg2);opacity:${past || r.done ? 0.55 : 1}">
      <div style="flex:1;min-width:0">
        <div style="font-size:13px;font-weight:700;color:var(--text)">${escapeHtml(r.action || 'اقدام سفارشی')}</div>
        <div style="font-size:11px;color:var(--text3);margin-top:3px">
          📅 ${DateService.disp(r.date)} · ⏰ ${escapeHtml(r.time || '—')}
          ${(r.repeat || 'once') === 'weekly' ? ' · هر هفته' : ''}
          ${r.done ? ' · انجام شد' : ''}
        </div>
      </div>
      <button type="button" onclick="openHabitCustomReminderForm(${id},${Number(r.id)})" style="padding:6px 8px;border-radius:8px;border:1px solid var(--border);background:var(--bg3);color:var(--text);font-family:var(--font);font-size:11px;cursor:pointer">ویرایش</button>
      <button type="button" onclick="deleteHabitCustomReminder(${id},${Number(r.id)})" style="padding:6px 8px;border-radius:8px;border:1px solid var(--border);background:var(--bg3);color:var(--red);font-family:var(--font);font-size:11px;cursor:pointer">حذف</button>
    </div>`;
  }).join('') || '<div style="text-align:center;color:var(--text3);font-size:12px;padding:20px 8px">هنوز یادآوری سفارشی نداری. یک تاریخ و اقدام مشخص کن.</div>';
  openModal(`🔔 یادآوری سفارشی: ${escapeHtml(h.title)}`, `
    <div class="tp-desc" style="font-size:12px;color:var(--text2);line-height:1.8;margin-bottom:12px">
      در یک روز مشخص بهت یادآوری می‌کنیم که برای این عادت، اقدام خاصی انجام بدهی.
    </div>
    ${itemHtml}
  `, [
    { label: '+ یادآوری جدید', cls: 'btn-primary', action: `openHabitCustomReminderForm(${id},null)` },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function openHabitCustomReminderForm(habitId, remId) {
  _habitsInit();
  const h = (_db.habits || []).find(x => String(x.id) === String(habitId));
  if (!h) return;
  const rem = remId != null ? _habitCustomList(h).find(r => String(r.id) === String(remId)) : null;
  const today = _todayJalaliStr ? _todayJalaliStr() : '';
  openModal(rem ? '✏️ ویرایش یادآوری سفارشی' : '🔔 یادآوری سفارشی جدید', `
    <div class="form-grid">
      <div class="form-group">
        ${calendarDateFieldHtml('hab-cr-date', rem?.date || today, '📅 روز یادآوری')}
      </div>
      <div class="form-group">
        <label class="form-label">⏰ ساعت</label>
        <input class="form-input" id="hab-cr-time" type="time" value="${escapeHtml(rem?.time || h.time || '09:00')}" style="direction:ltr">
      </div>
      <div class="form-group full">
        <label class="form-label">اقدام خاص *</label>
        <input class="form-input" id="hab-cr-action" value="${escapeHtml(rem?.action || '')}" placeholder="مثلاً: اسکوات، تماس با مربی، خرید مکمل">
      </div>
      <div class="form-group full">
        <label class="form-label">تکرار</label>
        <select class="form-input" id="hab-cr-repeat">
          <option value="once" ${(rem?.repeat || 'once') === 'once' ? 'selected' : ''}>فقط همین روز</option>
          <option value="weekly" ${rem?.repeat === 'weekly' ? 'selected' : ''}>هر هفته همین روز هفته</option>
        </select>
      </div>
      <div id="hab-notif-status" style="font-size:11px;padding:6px 10px;border-radius:6px;margin-top:4px;
        background:${('Notification' in window && Notification.permission==='granted')?'rgba(62,207,142,.1)':'rgba(251,191,36,.1)'};
        color:${('Notification' in window && Notification.permission==='granted')?'var(--green)':'var(--amber)'}">
        ${('Notification' in window && Notification.permission==='granted')
          ? '🔔 نوتیفیکیشن فعال است — در زمان مقرر یادآوری دریافت می‌کنید'
          : '⚠️ نوتیفیکیشن غیرفعال است — برای فعال‌سازی روی دکمه زیر کلیک کنید'}
        ${!('Notification' in window && Notification.permission==='granted')
          ? '<button onclick="_requestHabitNotifPermission()" style="margin-right:8px;font-size:11px;padding:2px 8px;border-radius:4px;border:1px solid var(--amber);background:transparent;color:var(--amber);cursor:pointer;font-family:var(--font)">فعال‌سازی</button>'
          : ''}
      </div>
    </div>
  `, [
    { label: '💾 ذخیره', cls: 'btn-primary', action: `saveHabitCustomReminder(${habitId},${remId == null ? 'null' : Number(remId)})` },
    { label: 'انصراف', cls: 'btn-ghost', action: `openHabitCustomReminders(${habitId})` },
  ]);
  initDatePickers();
}

async function saveHabitCustomReminder(habitId, remId) {
  _habitsInit();
  const h = (_db.habits || []).find(x => String(x.id) === String(habitId));
  if (!h) return;
  const action = document.getElementById('hab-cr-action')?.value.trim();
  const time = document.getElementById('hab-cr-time')?.value || '';
  const date = _habitCanonDate(readCalendarDateField('hab-cr-date'));
  const repeat = document.getElementById('hab-cr-repeat')?.value === 'weekly' ? 'weekly' : 'once';
  if (!action) { showToast('اقدام خاص را بنویس', 'error'); return; }
  if (!date) { showToast('روز یادآوری را انتخاب کن', 'error'); return; }
  if (!time) { showToast('ساعت یادآوری را مشخص کن', 'error'); return; }
  if (!(await _ensureReminderPushEnabled('hab-notif-status'))) return;
  if (!Array.isArray(h.custom_reminders)) h.custom_reminders = [];
  const existing = remId != null ? h.custom_reminders.find(r => String(r.id) === String(remId)) : null;
  if (existing) {
    Object.assign(existing, { date, time, action, repeat, done: false });
  } else {
    const nextId = h.custom_reminders.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1;
    h.custom_reminders.push({ id: nextId, date, time, action, repeat, done: false, created_at: new Date().toISOString() });
  }
  _touchHabit(h);
  _save();
  _scheduleAllHabitCustomReminders();
  showToast('یادآوری سفارشی ذخیره شد ✓', 'success');
  openHabitCustomReminders(habitId);
  if (currentPage === 'habits') renderHabits();
}

async function deleteHabitCustomReminder(habitId, remId) {
  const h = (_db.habits || []).find(x => String(x.id) === String(habitId));
  if (!h) return;
  if (!await tpConfirm('این یادآوری سفارشی حذف شود؟')) return;
  h.custom_reminders = _habitCustomList(h).filter(r => String(r.id) !== String(remId));
  _touchHabit(h);
  _save();
  showToast('یادآوری حذف شد', 'error');
  openHabitCustomReminders(habitId);
  if (currentPage === 'habits') renderHabits();
}

async function deleteHabit(id) {
  if (!await tpConfirm('این عادت حذف شود؟ این کار قابل بازگشت نیست.')) return;
  _db.habits = (_db.habits||[]).filter(x => String(x.id) !== String(id));
  _db.habit_logs = (_db.habit_logs||[]).filter(x => String(x.habit_id) !== String(id));
  _save(); showToast('حذف شد', 'error');
  if (currentPage === 'habits') renderHabits();
}

function openHabitDetail(id) {
  _habitsInit();
  const h = _db.habits.find(x => x.id === id);
  if (!h) return;
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const logs = _db.habit_logs || [];
  const todayStr = _todayJalaliStr ? _todayJalaliStr() : '';
  const doneToday = logs.some(l => String(l.habit_id) === String(id) && l.date === todayStr && l.done);
  const streak = _habitStreak(id);
  const bestStreak = _habitBestStreak(id);
  const monthSuccess = _habitMonthSuccess(id);
  const lastDone = _habitLastDone(id);
  const totalDone = logs.filter(l => String(l.habit_id) === String(id) && l.done).length;
  const linkedGoal = h.goal_id ? (_db.goals||[]).find(x => x.id === h.goal_id) : null;
  const color = h.color || 'var(--amber)';

  const statBox = (icon, value, label, c) => `
    <div style="flex:1;background:var(--bg3);border-radius:10px;padding:10px;text-align:center">
      <div style="font-size:16px;font-weight:800;color:${c||'var(--text)'}">${icon} ${value}</div>
      <div style="font-size:9px;color:var(--text3);margin-top:2px">${label}</div>
    </div>`;

  openModal(`${escapeHtml(h.icon || '🔥')} ${escapeHtml(h.title)}`, `
    <div>
      ${h.desc ? `<div style="font-size:13px;color:var(--text2);line-height:1.8;margin-bottom:14px;background:var(--bg3);border-radius:10px;padding:10px 12px">📝 ${escapeHtml(h.desc)}</div>` : ''}

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
        ${h.time ? `<span style="font-size:12px;background:var(--bg3);border-radius:20px;padding:5px 12px;color:var(--text2)">⏰ ${h.time}</span>` : ''}
        <span style="font-size:12px;background:var(--bg3);border-radius:20px;padding:5px 12px;color:var(--text2)">📅 شروع: ${DateService.disp(_habitStartDate(h))}</span>
        ${linkedGoal ? `<span onclick="closeModal();openGoalDetail(${linkedGoal.id})" style="cursor:pointer;font-size:12px;border-radius:20px;padding:5px 12px;background:rgba(124,106,247,.13);color:var(--accent2);font-weight:600">🎯 ${escapeHtml(linkedGoal.title)}</span>` : ''}
        ${h.pinned ? `<span style="font-size:12px;background:var(--bg3);border-radius:20px;padding:5px 12px;color:var(--text2)">📌 پین شده</span>` : ''}
        ${h.archived ? `<span style="font-size:12px;background:var(--bg3);border-radius:20px;padding:5px 12px;color:var(--text2)">🗃 آرشیو شده</span>` : ''}
        ${_habitCustomList(h).some(r => !r.done) ? `<span onclick="closeModal();openHabitCustomReminders(${id})" style="cursor:pointer;font-size:12px;background:rgba(251,191,36,.12);border-radius:20px;padding:5px 12px;color:var(--amber);font-weight:600">🔔 ${_habitCustomList(h).filter(r=>!r.done).length} یادآوری سفارشی</span>` : ''}
      </div>

      <div style="display:flex;gap:8px;margin-bottom:10px">
        ${statBox(streak>0?'🔥':'', fa(streak), 'روز استمرار', color)}
        ${statBox('🏆', fa(bestStreak), 'رکورد', 'var(--amber)')}
        ${statBox('📈', fa(monthSuccess)+'٪', 'موفقیت ماه', 'var(--green)')}
      </div>
      <div style="display:flex;gap:8px;margin-bottom:16px">
        ${statBox('✅', fa(totalDone), 'کل دفعات انجام', '#60a5fa')}
        ${statBox('🕐', lastDone || '—', 'آخرین انجام', 'var(--text)')}
      </div>

      <button onclick="closeModal();toggleHabitToday(${id})" style="width:100%;padding:12px;border-radius:10px;border:none;cursor:pointer;
        font-family:var(--font);font-size:14px;font-weight:700;margin-bottom:16px;
        background:${doneToday ? 'var(--bg3)' : 'var(--green)'};color:${doneToday?'var(--text)':'white'}">
        ${doneToday ? '↩️ لغو ثبت امروز' : '✅ ثبت انجام امروز'}
      </button>

      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button onclick="closeModal();openHabitCustomReminders(${id})" style="flex:1;min-width:120px;padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--bg2);color:var(--text);font-family:var(--font);font-size:12px;font-weight:600;cursor:pointer">🔔 یادآوری سفارشی</button>
        <button onclick="closeModal();openHabitHistory(${id})" style="flex:1;min-width:90px;padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--bg2);color:var(--text);font-family:var(--font);font-size:12px;font-weight:600;cursor:pointer">📊 تاریخچه</button>
        <button onclick="closeModal();openEditHabit(${id})" style="flex:1;min-width:90px;padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--bg2);color:var(--text);font-family:var(--font);font-size:12px;font-weight:600;cursor:pointer">✏️ ویرایش</button>
        <button onclick="closeModal();toggleArchiveHabit(${id})" style="flex:1;min-width:90px;padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--bg2);color:var(--text);font-family:var(--font);font-size:12px;font-weight:600;cursor:pointer">${h.archived?'↩️ بازگرداندن':'🗃 آرشیو'}</button>
      </div>
    </div>
  `, [
    { label: '🗑 حذف', cls: 'btn-danger', action: `closeModal();deleteHabit(${id})` },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function openHabitMenu(id) {
  _habitsInit();
  const h = _db.habits.find(x => x.id === id);
  if (!h) return;
  const rowBtn = (icon, label, action, danger) => `
    <button onclick="${action}" style="width:100%;display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:10px;
      border:1px solid var(--border);background:var(--bg2);color:${danger ? 'var(--red)' : 'var(--text)'};
      font-size:13px;font-weight:600;cursor:pointer;margin-bottom:8px;font-family:var(--font);text-align:right">
      <span style="font-size:16px">${icon}</span><span>${label}</span>
    </button>`;
  openModal(`${escapeHtml(h.icon || '🔥')} ${escapeHtml(h.title)}`, `
    <div>
      ${rowBtn('✏️', 'ویرایش', `closeModal();openEditHabit(${id})`)}
      ${rowBtn('📊', 'آمار و تاریخچه', `closeModal();openHabitHistory(${id})`)}
      ${rowBtn('🔔', 'یادآوری سفارشی', `closeModal();openHabitCustomReminders(${id})`)}
      ${rowBtn(h.pinned ? '📌' : '📍', h.pinned ? 'حذف پین' : 'پین کردن بالای لیست', `closeModal();togglePinHabit(${id})`)}
      ${rowBtn('📋', 'کپی کردن این عادت', `closeModal();duplicateHabit(${id})`)}
      ${rowBtn(h.archived ? '↩️' : '🗃', h.archived ? 'بازگرداندن از آرشیو' : 'آرشیو کردن', `closeModal();toggleArchiveHabit(${id})`)}
      ${rowBtn('🗑', 'حذف', `closeModal();deleteHabit(${id})`, true)}
    </div>
  `, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
}

function duplicateHabit(id) {
  _habitsInit();
  const h = _db.habits.find(x => x.id === id);
  if (!h) return;
  _db.habits.push({
    ...h,
    id: _db._nextId.habits++,
    title: h.title + ' (کپی)',
    pinned: false,
    archived: false,
    start_date: _todayJalaliStr ? _todayJalaliStr() : h.start_date,
    custom_reminders: _habitCustomList(h).map((r, i) => ({ ...r, id: i + 1 })),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  _save(); showToast('عادت کپی شد ✓', 'success');
  if (currentPage === 'habits') renderHabits();
}

function togglePinHabit(id) {
  _habitsInit();
  const h = _db.habits.find(x => x.id === id);
  if (!h) return;
  h.pinned = !h.pinned;
  _touchHabit(h);
  _save(); showToast(h.pinned ? 'به بالای لیست پین شد 📌' : 'پین برداشته شد', 'success');
  if (currentPage === 'habits') renderHabits();
}

function toggleArchiveHabit(id) {
  _habitsInit();
  const h = _db.habits.find(x => x.id === id);
  if (!h) return;
  h.archived = !h.archived;
  _touchHabit(h);
  _save(); showToast(h.archived ? 'آرشیو شد 🗃' : 'از آرشیو خارج شد ↩️', 'success');
  if (currentPage === 'habits') renderHabits();
}

let _habitHistoryCursor = '';
let _habitHistoryKeep = false;

function _habitHistShift(id, delta) {
  const cur = DateService.monthOf(_habitHistoryCursor || (_todayJalaliStr ? _todayJalaliStr() : '')) || DateService.currentMonth();
  _habitHistoryCursor = DateService.monthRange(DateService.shiftMonth(cur, delta))[0];
  _habitHistoryKeep = true;
  openHabitHistory(id);
}

function openHabitHistory(id) {
  _habitsInit();
  const h = _db.habits.find(x => x.id === id);
  if (!h) return;
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  const logs = _db.habit_logs || [];
  const todayStr = _todayJalaliStr ? _todayJalaliStr() : '';
  const startDate = _habitStartDate(h);
  const startKey = _jalaliKey(startDate);
  const todayKey = _jalaliKey(todayStr);
  if (!_habitHistoryKeep || !_habitHistoryCursor) _habitHistoryCursor = todayStr;
  _habitHistoryKeep = false;
  // ماه‌ها به تقویم حساب (شمسی یا میلادی). تاریخ هر خانه همچنان رشتهٔ شمسیِ ذخیره است.
  const startM = DateService.monthOf(startDate);
  const todayM = DateService.monthOf(todayStr) || DateService.currentMonth();
  let curM = DateService.monthOf(_habitHistoryCursor) || todayM;
  const before = (a, b) => a.y < b.y || (a.y === b.y && a.m < b.m);
  if (startM && before(curM, startM)) curM = startM;
  if (todayM && before(todayM, curM)) curM = todayM;
  _habitHistoryCursor = DateService.monthRange(curM)[0];
  const canPrev = startM && before(startM, curM);
  const canNext = todayM && before(curM, todayM);
  const greg = DateService.isGregorian();
  const dim = greg ? new Date(Date.UTC(curM.y, curM.m, 0)).getUTCDate() : jMonthLength(curM.y, curM.m);
  const firstG = greg ? [curM.y, curM.m, 1] : jalaliToGregorian(curM.y, curM.m, 1);
  const firstD = new Date(firstG[0], firstG[1] - 1, firstG[2]);
  const lead = firstD.getDay() === 6 ? 0 : firstD.getDay() + 1;
  const weekdayLabels = (typeof JWEEKDAYS !== 'undefined' ? JWEEKDAYS : ['ش','ی','د','س','چ','پ','ج']);
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<div></div>';
  for (let day = 1; day <= dim; day++) {
    const dateStr = greg ? _formatJalali(...gregorianToJalali(curM.y, curM.m, day)) : _formatJalali(curM.y, curM.m, day);
    const key = _jalaliKey(dateStr);
    const done = _habitLogDone(logs, id, dateStr);
    const canTick = _habitDateAllowed(h, dateStr);
    const isToday = key === todayKey;
    const enDate = _habitEnDate(dateStr);
    cells += `<button type="button" ${canTick ? `onclick="toggleHabitDate(${id},'${enDate}');openHabitHistory(${id})"` : 'disabled'}
      title="${DateService.disp(dateStr)}${canTick ? ' — برای ثبت یا لغو بزن' : ''}"
      style="min-height:36px;border-radius:10px;padding:4px 0;border:1px solid ${isToday ? 'var(--amber)' : 'var(--border)'};
      background:${done ? 'var(--green)' : 'var(--bg3)'};color:${done ? 'white' : (canTick ? 'var(--text)' : 'var(--text3)')};
      font-family:var(--font);font-size:12px;font-weight:${done || isToday ? 800 : 500};cursor:${canTick ? 'pointer' : 'default'};
      opacity:${canTick ? 1 : 0.35}">${fa(day)}${done ? ' ✓' : ''}</button>`;
  }
  const doneCount = logs.filter(l => String(l.habit_id) === String(id) && l.done && _jalaliKey(l.date) >= startKey && (!todayKey || _jalaliKey(l.date) <= todayKey)).length;
  openModal(`📊 تاریخچه: ${escapeHtml(h.title)}`, `
    <div style="margin-bottom:10px;font-size:12px;color:var(--text2);line-height:1.8">
      شروع از ${DateService.disp(startDate)} · مجموع ${fa(doneCount)} روز انجام‌شده
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
      <button type="button" ${canPrev ? `onclick="_habitHistShift(${id},-1)"` : 'disabled'}
        style="padding:6px 10px;border-radius:8px;border:1px solid var(--border);background:var(--bg3);color:var(--text);font-family:var(--font);cursor:${canPrev?'pointer':'default'};opacity:${canPrev?1:0.35}">‹</button>
      <div style="font-size:13px;font-weight:700">${escapeHtml(DateService.monthLabel(curM))}</div>
      <button type="button" ${canNext ? `onclick="_habitHistShift(${id},1)"` : 'disabled'}
        style="padding:6px 10px;border-radius:8px;border:1px solid var(--border);background:var(--bg3);color:var(--text);font-family:var(--font);cursor:${canNext?'pointer':'default'};opacity:${canNext?1:0.35}">›</button>
    </div>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-bottom:8px;text-align:center;font-size:10px;color:var(--text3);font-weight:700">
      ${weekdayLabels.map(w => `<div>${w}</div>`).join('')}
    </div>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px">${cells}</div>
    <div class="tp-desc" style="font-size:11px;color:var(--text3);margin-top:10px">روزهای از تاریخ شروع تا امروز را بزن تا ثبت یا لغو شوند.</div>
  `, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
}

const FINANCE_IMPORT_FIELDS = {
  date: ['تاریخ', 'تاریخ سند', 'تاریخ هزینه', 'تاریخ تراکنش', 'تاریخ پرداخت', 'date'],
  amount: ['مبلغ', 'بدهکار', 'برداشت', 'مبلغ هزینه', 'مبلغ بدهکار', 'مبلغ برداشت', 'مبلغ تراکنش', 'amount'],
  category: ['دسته‌بندی', 'دسته', 'سرفصل', 'حساب معین', 'شرح حساب', 'category'],
  description: ['شرح', 'توضیحات', 'بابت', 'شرح سند', 'شرح تراکنش', 'description'],
  method: ['روش پرداخت', 'نحوه پرداخت', 'method'],
};

const FINANCE_INCOME_IMPORT_FIELDS = {
  date: ['تاریخ', 'تاریخ سند', 'تاریخ واریز', 'تاریخ دریافت', 'تاریخ تراکنش', 'date'],
  amount: ['مبلغ', 'بستانکار', 'واریز', 'مبلغ واریز', 'مبلغ دریافتی', 'مبلغ بستانکار', 'مبلغ تراکنش', 'amount'],
  customer: ['مشتری', 'نام مشتری', 'طرف حساب', 'نام طرف حساب', 'واریزکننده', 'پرداخت کننده', 'پرداخت‌کننده', 'customer', 'party'],
  method: ['روش پرداخت', 'نحوه پرداخت', 'نوع پرداخت', 'کانال', 'method'],
  note: ['شرح', 'توضیحات', 'بابت', 'شرح سند', 'شرح تراکنش', 'note', 'description'],
};

const FINANCE_CHEQUE_IMPORT_FIELDS = {
  due: ['تاریخ سررسید', 'تاریخ سررسید چک', 'سررسید', 'سررسید چک', 'تاریخ چک', 'تاریخ', 'due', 'due_date'],
  amount: ['مبلغ', 'مبلغ چک', 'بهای چک', 'amount'],
  direction: ['نوع چک', 'نوع', 'جهت', 'دریافتی/پرداختی', 'ماهیت', 'direction', 'type'],
  party: ['طرف حساب', 'نام طرف حساب', 'شخص', 'نام شخص', 'پرداخت کننده', 'پرداخت‌کننده', 'دریافت کننده', 'دریافت‌کننده', 'مشتری', 'تأمین‌کننده', 'تامین‌کننده', 'تامین کننده', 'صادرکننده', 'ذی‌نفع', 'ذی نفع', 'party', 'customer', 'supplier'],
  sayad: ['شناسه صیادی', 'صیادی', 'شماره چک', 'شماره', 'سریال', 'کد صیادی', 'sayad', 'sayad_id', 'cheque_number', 'serial'],
  bank: ['بانک', 'نام بانک', 'بانک صادرکننده', 'bank'],
  state: ['وضعیت', 'وضعیت چک', 'آخرین وضعیت', 'آخرین وضعیت چک', 'status'],
  note: ['توضیحات', 'شرح', 'بابت', 'note', 'description'],
};

const FINANCE_BALANCE_IMPORT_FIELDS = {
  name: ['نام', 'نام طرف حساب', 'طرف حساب', 'شخص', 'مشتری', 'نام مشتری', 'تأمین‌کننده', 'تامین‌کننده', 'تامین کننده', 'نام و نام خانوادگی', 'name', 'party'],
  lname: ['نام خانوادگی', 'فامیلی', 'lname', 'lastname'],
  phone: ['موبایل', 'تلفن', 'شماره تماس', 'شماره موبایل', 'همراه', 'phone', 'mobile'],
  role: ['نقش', 'نوع', 'نوع شخص', 'گروه', 'مشتری/تأمین‌کننده', 'role', 'type'],
  debit: ['مانده بدهکار', 'بدهکار', 'مبلغ بدهکار', 'طلب ما', 'بدهی', 'debit'],
  credit: ['مانده بستانکار', 'بستانکار', 'مبلغ بستانکار', 'بدهی ما', 'بستانکاری', 'credit'],
  balance: ['مانده', 'مانده حساب', 'مانده کل', 'تراز', 'مانده (با علامت)', 'balance'],
  note: ['توضیحات', 'شرح', 'بابت', 'note', 'description'],
};

function _financeImportDigits(value) {
  return enDigits(value ?? '').replace(/[٠-٩]/g, digit => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit));
}

function _financeImportText(value) {
  return _financeImportDigits(value).normalize('NFKC').toLowerCase()
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\u200d]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function _financeImportMatchColumns(headers, fieldDefs) {
  const clean = value => _financeImportText(value).replace(/[\s()_-]/g, '');
  const names = headers.map(clean);
  return Object.fromEntries(Object.entries(fieldDefs).map(([field, aliases]) => {
    const keys = aliases.map(clean);
    return [field, names.findIndex(name => keys.includes(field === 'amount' ? name.replace(/(?:ریال|تومان)$/, '') : name))];
  }));
}

function _financeImportColumns(headers) {
  return _financeImportMatchColumns(headers, FINANCE_IMPORT_FIELDS);
}

function _financeImportIncomeColumns(headers) {
  return _financeImportMatchColumns(headers, FINANCE_INCOME_IMPORT_FIELDS);
}

function _financeImportChequeColumns(headers) {
  return _financeImportMatchColumns(headers, FINANCE_CHEQUE_IMPORT_FIELDS);
}

function _financeImportBalanceColumns(headers) {
  const clean = value => _financeImportText(value).replace(/[\s()_-]/g, '');
  const names = headers.map(clean);
  return Object.fromEntries(Object.entries(FINANCE_BALANCE_IMPORT_FIELDS).map(([field, aliases]) => {
    const keys = aliases.map(clean);
    const stripUnit = ['debit', 'credit', 'balance'].includes(field);
    return [field, names.findIndex(name => keys.includes(stripUnit ? name.replace(/(?:ریال|تومان)$/, '') : name))];
  }));
}

function _financeImportBalanceRole(value, fallback = 'client') {
  const t = _financeImportText(value);
  if (!t) return fallback === 'supplier' ? 'supplier' : 'client';
  if (/(هر ?دو|both)/.test(t)) return 'both';
  if (/(تامین|تأمین|فروشنده|پخش|supplier|vendor)/.test(t)) return 'supplier';
  if (/(مشتری|خریدار|شاگرد|client|customer)/.test(t)) return 'client';
  return fallback === 'supplier' ? 'supplier' : 'client';
}

function _financeImportSignedBalance(value, rial) {
  const raw = _financeImportText(value);
  if (!raw) return { debit: 0, credit: 0 };
  const isCreditHint = /(بستانکار|(?:^|\s)بس(?:\s|$)|credit|\bcr\b)/.test(raw);
  const isDebitHint = /(بدهکار|(?:^|\s)بد(?:\s|$)|debit|\bdr\b)/.test(raw);
  const isNegative = /^\s*[-−(]/.test(raw) || /[-−]\s*$/.test(raw);
  const cleaned = raw.replace(/(بدهکار|بستانکار|(?:^|\s)بد(?:\s|$)|(?:^|\s)بس(?:\s|$)|debit|credit|\bdr\b|\bcr\b|[()\-−])/g, ' ').trim();
  const amount = _financeImportAmount(cleaned, rial);
  if (!amount) return { debit: 0, credit: 0 };
  if (isCreditHint && !isDebitHint) return { debit: 0, credit: amount };
  if (isDebitHint && !isCreditHint) return { debit: amount, credit: 0 };
  return isNegative ? { debit: 0, credit: amount } : { debit: amount, credit: 0 };
}

function _financeImportBalanceRows(matrix, columns, rial, defaultRole, existingStudents, existingPackages, existingWalletTx, existingPurchases) {
  const byName = _financeImportStudentLookup(existingStudents);
  const cleanPhone = v => _financeImportDigits(v).replace(/\D/g, '');
  const byPhone = new Map();
  for (const s of (existingStudents || [])) {
    const p = cleanPhone(s.phone);
    if (p.length >= 7 && !byPhone.has(p)) byPhone.set(p, s);
  }
  const hasOpening = (sid, kind) => {
    const key = String(sid);
    if (kind === 'client_debit') return (existingPackages || []).some(p => p.opening_balance && !p.opening_cheques && String(p.student_id) === key);
    if (kind === 'client_credit') return (existingWalletTx || []).some(t => t.opening_balance && String(t.student_id) === key);
    return (existingPurchases || []).some(p => p.opening_balance && !p.opening_cheques && String(p.supplier_id) === key);
  };
  const seenKeys = new Set();
  return matrix.map((cells, index) => {
    const value = field => (columns[field] >= 0 ? cells[columns[field]] : '') ?? '';
    const name = String(value('name')).trim();
    const lname = String(value('lname')).trim();
    const fullName = [name, lname].filter(Boolean).join(' ').trim();
    const phoneRaw = String(value('phone')).trim();
    const phoneDigits = cleanPhone(phoneRaw);
    const role = _financeImportBalanceRole(value('role'), defaultRole);
    let debit = _financeImportAmount(value('debit'), rial);
    let credit = _financeImportAmount(value('credit'), rial);
    if (!debit && !credit && columns.balance >= 0) {
      const signed = _financeImportSignedBalance(value('balance'), rial);
      debit = signed.debit;
      credit = signed.credit;
    }
    if (debit > 0 && credit > 0) {
      if (debit >= credit) { debit = Math.round((debit - credit) * 100) / 100; credit = 0; }
      else { credit = Math.round((credit - debit) * 100) / 100; debit = 0; }
    }
    const note = String(value('note')).trim();
    const matched = (phoneDigits.length >= 7 ? byPhone.get(phoneDigits) : null) || (fullName ? byName.get(_financeImportNameKey(fullName)) : null) || null;
    const asSupplier = role === 'supplier' || (role === 'both' && credit > 0);
    const openingKind = asSupplier ? 'supplier' : (debit > 0 ? 'client_debit' : 'client_credit');
    const personKey = matched ? 'id:' + matched.id : (phoneDigits.length >= 7 ? 'p:' + phoneDigits : 'n:' + _financeImportText(fullName));
    const valid = !!fullName && (debit > 0 || credit > 0);
    const alreadyHasOpening = !!(matched && hasOpening(matched.id, openingKind));
    const duplicate = valid && (alreadyHasOpening || seenKeys.has(personKey));
    if (valid && personKey) seenKeys.add(personKey);
    const row = {
      name,
      lname,
      fullName,
      phone: phoneRaw,
      role,
      asSupplier,
      debit,
      credit,
      note,
      matched_id: matched ? matched.id : null,
      matched_name: matched ? [matched.name, matched.lname].filter(Boolean).join(' ') : '',
      alreadyHasOpening,
    };
    return { index, row, valid, duplicate };
  });
}

function _financeImportBuildBalanceRecords(chosenRows, dateJalali) {
  const newCustomers = [];
  const seenNew = new Map();
  const openings = [];
  for (const { row } of chosenRows) {
    let customerKey = null;
    if (!row.matched_id) {
      const key = _financeImportText(row.fullName) + '|' + _financeImportDigits(row.phone).replace(/\D/g, '');
      if (!seenNew.has(key)) {
        seenNew.set(key, true);
        newCustomers.push({
          key,
          name: row.name || row.fullName,
          lname: row.lname || '',
          phone: row.phone || '',
          is_supplier: row.role !== 'client',
          is_client: row.role !== 'supplier',
        });
      }
      customerKey = key;
    }
    openings.push({
      student_id: row.matched_id || null,
      _new_customer_key: customerKey,
      role: row.role,
      asSupplier: row.asSupplier,
      debit: row.debit,
      credit: row.credit,
      date_jalali: dateJalali,
      note: row.note ? ('مانده اول دوره (ورود از اکسل) — ' + row.note) : 'مانده اول دوره (ورود از اکسل)',
    });
  }
  return { expenses: [], payments: [], newCustomers, openings };
}

// «میرزایی(ابزار فیدار) .» و «میرزایی (ابزار فیدار)» یک نفرند.
function _financeImportNameKey(value) {
  return _financeImportText(value).replace(/[\s.\-_،,]+/g, '');
}

function _financeImportStudentLookup(students) {
  const map = new Map();
  for (const s of (students || [])) {
    const full = _financeImportNameKey([s.name, s.lname].filter(Boolean).join(' '));
    if (full && !map.has(full)) map.set(full, s);
  }
  return map;
}

function _financeImportIncomeRows(matrix, columns, rial, existingPayments, students) {
  const studentByName = _financeImportStudentLookup(students);
  const key = row => JSON.stringify([_financeImportDate(row.date_jalali), Number(row.amount), _financeImportText(row.note)]);
  const seen = new Set((existingPayments || [])
    .filter(p => !(p.cheque && Number(p.cheque.status) !== 1))
    .map(key));
  return matrix.map((cells, index) => {
    const value = field => (columns[field] >= 0 ? cells[columns[field]] : '') ?? '';
    const customerName = String(value('customer')).trim();
    const rawNote = String(value('note')).trim();
    const matched = customerName ? studentByName.get(_financeImportNameKey(customerName)) || null : null;
    const combinedNote = matched
      ? rawNote
      : [customerName, rawNote].filter(Boolean).join(' — ');
    const row = {
      date_jalali: _financeImportDate(value('date')),
      amount: _financeImportAmount(value('amount'), rial),
      student_id: matched ? matched.id : null,
      package_id: null,
      method: String(value('method')).trim(),
      note: combinedNote,
      _customer_name: customerName,
      _matched_student: matched ? [matched.name, matched.lname].filter(Boolean).join(' ') : '',
      _raw_note: rawNote,
    };
    const valid = !!row.date_jalali && row.amount > 0;
    const duplicate = valid && seen.has(key(row));
    if (valid) seen.add(key(row));
    return { index, row, valid, duplicate };
  });
}

// خالی یعنی «معلوم نیست»؛ جهت حدس زده نمی‌شود، چون جای طلب و بدهی عوض می‌شود.
function _financeImportChequeDirection(value, fallback = 'in') {
  const t = _financeImportText(value);
  if (!t) return fallback;
  if (/(پرداختی|پرداخت|تامین|تأمین|اسناد پرداختنی|صادره|\bout\b|payable)/.test(t)) return 'out';
  if (/(دریافتی|دریافت|مشتری|اسناد دریافتنی|وارده|\bin\b|receivable)/.test(t)) return 'in';
  return fallback;
}

// گزارش هلو و حساب‌پرداز ستون نوع ندارد؛ جهت فقط در نام برگه یا فایل است. نامی که هر دو را دارد جواب نیست.
function _financeImportChequeTitleDirection(...titles) {
  for (const title of titles) {
    const text = _financeImportText(title);
    const pays = /پرداخت/.test(text), gets = /دریافت/.test(text);
    if (pays !== gets) return pays ? 'out' : 'in';
  }
  return '';
}

// گزارش چک نرم‌افزارها چک‌های وصول‌شده، خرج‌شده و برگشتی را هم دارد؛ آن‌ها دیگر چک باز نیستند.
function _financeImportChequeClosed(value) {
  const text = _financeImportText(value);
  if (!text || /(نشده|در جریان|نزد|عدم|(^|\s)باز(\s|$))/.test(text)) return false;
  return /(وصول|پاس|نقد شد|خرج|واگذار|برگشت|واخواست|استرداد|مسترد|عودت|ابطال|باطل|پرداخت شد|تسویه)/.test(text);
}

function _financeImportChequeRows(matrix, columns, rial, defaultDirection, existingPayments, existingExpenses, students) {
  const studentByName = _financeImportStudentLookup(students);
  const cleanCode = v => _financeImportDigits(v).replace(/[\s-]/g, '').trim();
  const seenCodes = new Set();
  const seenFallback = new Set();
  // شناسه صیادی ۱۶ رقمی یکتاست؛ شماره کوتاه چک در دو بانک یا دو نرم‌افزار می‌تواند تکراری باشد.
  const codeKey = (code, amount, due) => (/^\d{16}$/.test(code) ? code : [code, Number(amount), due].join('|'));
  const addExisting = (list, dir) => {
    for (const r of (list || [])) {
      const ch = r?.cheque;
      if (!ch) continue;
      const sid = cleanCode(ch.sayad_id);
      const ser = cleanCode(ch.serial);
      for (const code of [sid, ser]) if (code) seenCodes.add(codeKey(code, ch.amount || 0, _financeImportDate(ch.due)));
      const party = dir === 'in' ? (ch.issuer || r.note || '') : (ch.beneficiary || r.description || '');
      seenFallback.add(JSON.stringify([dir, _financeImportDate(ch.due), Number(ch.amount || 0), _financeImportText(party)]));
    }
  };
  addExisting(existingPayments, 'in');
  addExisting(existingExpenses, 'out');
  return matrix.map((cells, index) => {
    const value = field => (columns[field] >= 0 ? cells[columns[field]] : '') ?? '';
    const due = _financeImportDate(value('due'));
    const amount = _financeImportAmount(value('amount'), rial);
    const typed = _financeImportChequeDirection(value('direction'), '');
    const direction = typed || (typeof defaultDirection === 'function' ? defaultDirection(index) : defaultDirection);
    const party = _importCleanName(value('party'));
    const rawCode = cleanCode(value('sayad'));
    const isSayad16 = /^\d{16}$/.test(rawCode);
    const bank = _importCleanName(value('bank'));
    const note = String(value('note')).trim();
    const matched = party ? studentByName.get(_financeImportNameKey(party)) || null : null;
    const fallbackKey = JSON.stringify([direction, due, Number(amount), _financeImportText(party || note)]);
    const closed = _financeImportChequeClosed(value('state'));
    const valid = !!due && amount > 0 && !closed;
    const duplicate = valid && (rawCode ? seenCodes.has(codeKey(rawCode, amount, due)) : seenFallback.has(fallbackKey));
    if (valid) {
      if (rawCode) seenCodes.add(codeKey(rawCode, amount, due));
      seenFallback.add(fallbackKey);
    }
    const row = {
      closed,
      due,
      date_jalali: due,
      amount,
      direction,
      direction_from_file: !!typed,
      party,
      sayad_id: rawCode,
      serial: isSayad16 ? '' : rawCode,
      bank,
      note,
      matched_id: matched ? matched.id : null,
      matched_name: matched ? [matched.name, matched.lname].filter(Boolean).join(' ') : '',
    };
    return { index, row, valid, duplicate };
  });
}

// نرم‌افزارهای حسابداری با گرفتن چک، مانده شخص را همان روز کم می‌کنند؛ تیم‌پالس بعد از وصول.
// پس مبلغ چک باید به مانده برگردد تا با وصول، دو بار کم نشود.
// چکی که به شرکت داده شده، اگر آنجا از بدهی شرکت هم کم شده باشد، به بدهی همان شرکت هم برمی‌گردد.
function _financeImportChequeOffsets(chosenRows, todayStr, handedOffset = false) {
  const sums = new Map();
  const add = (id, out, amount) => {
    if (!id) return;
    const key = (out ? 'out:' : 'in:') + id;
    const entry = sums.get(key) || { student_id: id, out, count: 0, amount: 0 };
    entry.count++;
    entry.amount += amount;
    sums.set(key, entry);
  };
  for (const { row } of chosenRows) {
    add(row.matched_id, row.direction === 'out', row.amount);
    if (handedOffset && row.handed_to) add(row.handed_to.id, true, row.amount);
  }
  return [...sums.values()].map(({ student_id, out, count, amount }) => ({
    student_id, asSupplier: out, debit: out ? 0 : amount, credit: out ? amount : 0, date_jalali: todayStr,
    opening_cheques: true, type_label: 'چک‌های وصول‌نشده (مانده اول دوره)',
    note: 'مبلغ ' + fa(count) + ' چک وصول‌نشده که در نرم‌افزار قبلی از مانده کم شده بود؛ با وصول هر چک تسویه می‌شود',
  }));
}

function _financeImportBuildChequeRecords(chosenRows, todayStr, offset = false, handedOffset = false) {
  const expenses = [], payments = [];
  for (const { row } of chosenRows) {
    const cheque = {
      sayad_id: row.sayad_id || '',
      serial: row.serial || '',
      bank: row.bank || '',
      branch: '',
      account: '',
      issuer: row.direction === 'in' ? row.party : '',
      issuer_id: '',
      beneficiary: row.direction === 'out' ? row.party : '',
      beneficiary_id: '',
      amount_words: '',
      purpose: row.note || '',
      tracking: '',
      amount: row.amount,
      recorded: todayStr,
      due: row.due,
      status: 0,
      sayad: 0,
      cleared: '',
      remind_days: 3,
      ...(row.handed_to ? { handed_off: true, handoff_status: 'confirmed' } : {}),
    };
    const desc = [row.party, row.note].filter(Boolean).join(' — ') || (row.direction === 'in' ? 'چک دریافتی (ورود از اکسل)' : 'چک پرداختی (ورود از اکسل)');
    if (row.direction === 'in') {
      payments.push({
        date_jalali: todayStr,
        amount: 0,
        student_id: row.matched_id || null,
        package_id: null,
        method: 'چک',
        note: desc,
        cheque,
        ...(row.handed_to ? { _handed_to: row.handed_to } : {}),
      });
    } else {
      expenses.push({
        date_jalali: todayStr,
        amount: 0,
        category: 'خرید از تامین‌کننده',
        payment_method: 'چک',
        source: 'supplier_payment',
        supplier_id: row.matched_id || null,
        description: desc,
        cheque,
      });
    }
  }
  const openings = offset ? _financeImportChequeOffsets(chosenRows, todayStr, handedOffset) : [];
  return openings.length ? { expenses, payments, openings } : { expenses, payments };
}

// همان رکوردی که فرم «واگذاری چک» می‌سازد؛ تا وصول، نه پول ماست و نه پرداختی از حساب ما.
function _financeImportHandoffExpense(payment, supplier, id) {
  const started = payment.date_jalali;
  return {
    id,
    amount: 0,
    date_jalali: started,
    category: 'خرید از تامین‌کننده',
    payment_method: 'واگذاری چک مشتری',
    cheque: { ...payment.cheque, beneficiary: supplier.name, beneficiary_id: '', sayad: 3 },
    cheque_handoff: {
      history: [{ status: 'confirmed', supplier: supplier.name, route: 'direct', at: payment.created_at }],
      payment_id: payment.id, route: 'direct', status: 'confirmed', started,
    },
    account_id: null,
    description: payment.note,
    source: 'supplier_payment',
    supplier_id: supplier.id,
    supplier_payment_id: id,
    purchase_id: null,
    currency: payment.currency,
    import_batch_id: payment.import_batch_id,
    import_source: payment.import_source,
    created_at: payment.created_at,
    updated_at: payment.updated_at,
  };
}

function _financeImportDate(value) {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    value = [value.getFullYear(), value.getMonth() + 1, value.getDate()].join('/');
  }
  const match = _financeImportDigits(value).trim().match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (!match) return '';
  let [y, m, d] = match.slice(1).map(Number);
  if (y >= 1700) {
    const check = new Date(Date.UTC(y, m - 1, d));
    if (check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return '';
    [y, m, d] = gregorianToJalali(y, m, d);
  }
  if (y < 1000 || m < 1 || m > 12 || d < 1 || d > (m <= 6 ? 31 : 30)) return '';
  if (m === 12 && d === 30 && gregorianToJalali(...jalaliToGregorian(y, m, d))[0] !== y) return '';
  return [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('/');
}

function _financeImportAmount(value, rial) {
  const text = _financeImportDigits(value).trim().replace(/(?:تومان|ریال)\s*$/, '').trim();
  if (!/^(?:\d+|\d{1,3}(?:[,٬، \u00a0]\d{3})+)(?:[٫.]\d+)?$/.test(text)) return 0;
  const amount = Number(text.replace(/[,٬،\s]/g, '').replace('٫', '.'));
  const mainCur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const div = mainCur === 'ریال' ? (rial ? 0.1 : 1) : (rial ? 10 : 1);
  return Number.isFinite(amount) && amount <= Number.MAX_SAFE_INTEGER ? Math.round(amount / div) : 0;
}

function _financeImportExpenseRows(matrix, columns, rial, existing) {
  const key = row => JSON.stringify([_financeImportDate(row.date_jalali), Number(row.amount), _financeImportText(row.description)]);
  const seen = new Set(existing.map(key));
  return matrix.map((cells, index) => {
    const value = field => cells[columns[field]] ?? '';
    const name = _financeImportText(value('category'));
    const category = name && (EXPENSE_CATEGORIES.find(c => _financeImportText(c) === name)
      || EXPENSE_CATEGORIES.find(c => name.includes(_financeImportText(c)) || (name.length >= 3 && _financeImportText(c).includes(name))));
    const row = {
      date_jalali: _financeImportDate(value('date')),
      amount: _financeImportAmount(value('amount'), rial),
      description: String(value('description')).trim(),
      category: category || 'سایر',
      payment_method: String(value('method')).trim(),
    };
    const valid = !!row.date_jalali && row.amount > 0;
    const duplicate = valid && seen.has(key(row));
    if (valid) seen.add(key(row));
    return { index, row, valid, duplicate };
  });
}

function _financeImportSelection(rows, selected, from, to) {
  const visible = rows.filter(({row}) => !row.date_jalali ||
    ((!from || row.date_jalali >= from) && (!to || row.date_jalali <= to)));
  const chosen = visible.filter(item => item.valid && !item.duplicate && selected.has(item.index));
  const months = new Map();
  let total = 0;
  for (const {row} of chosen) {
    const month = row.date_jalali.slice(0, 7);
    months.set(month, (months.get(month) || 0) + row.amount);
    total += row.amount;
  }
  return { visible, chosen, months, total };
}

function _financeImportMonthlyRows(year, values, rial) {
  const expenses = [], payments = [];
  if (!Number.isInteger(year) || year < 1000 || year >= 1700) return { expenses, payments };
  values.forEach(([incomeCell, expenseCell], index) => {
    const date_jalali = _financeImportDate(year + '/' + (index + 1) + '/15');
    const income = _financeImportAmount(incomeCell, rial);
    const expense = _financeImportAmount(expenseCell, rial);
    const suffix = JMONTHS[index] + ' (ورود از سیستم قبلی)';
    if (income) payments.push({date_jalali, amount: income, student_id: null, package_id: null, note: 'خلاصه درآمد ' + suffix});
    if (expense) expenses.push({date_jalali, amount: expense, category: 'سایر', description: 'خلاصه هزینه‌های ' + suffix});
  });
  return { expenses, payments };
}

function _financeImportBuildIncomeRecords(chosenRows, createCustomers) {
  const payments = [];
  const newCustomers = [];
  const seenNew = new Map();
  for (const { row } of chosenRows) {
    let customerKey = null;
    if (!row.student_id && createCustomers && row._customer_name) {
      const norm = _financeImportText(row._customer_name);
      if (!seenNew.has(norm)) {
        seenNew.set(norm, { key: norm, name: row._customer_name });
        newCustomers.push({ key: norm, name: row._customer_name });
      }
      customerKey = norm;
    }
    payments.push({
      date_jalali: row.date_jalali,
      amount: row.amount,
      student_id: row.student_id || null,
      package_id: null,
      method: row.method || '',
      note: customerKey ? (row._raw_note || '') : row.note,
      ...(customerKey ? { _new_customer_key: customerKey } : {}),
    });
  }
  return { expenses: [], payments, newCustomers };
}

function _financeImportCommit(db, records, accountId, batchId, currency, nextId, enqueue, syncChequeFn) {
  const now = new Date().toISOString();
  const ids = { expenses: [], payments: [], reminders: [], students: [], packages: [], purchases: [], wallet_tx: [] };
  const createdStudents = new Map();
  if (Array.isArray(records.newCustomers) && records.newCustomers.length) {
    db.students ||= [];
    for (const c of records.newCustomers) {
      const isSupplier = c.is_supplier === true;
      const isClient = c.is_client !== false;
      const student = {
        id: nextId('students'),
        name: c.name,
        lname: c.lname || '',
        phone: c.phone || '',
        status: 'active',
        is_supplier: isSupplier,
        is_client: isClient,
        ...(isSupplier && !isClient ? { relationship_status: '' } : {}),
        wallet: 0,
        wallet_base: 0,
        import_batch_id: batchId,
        import_source: 'excel_finance',
        created_at: now,
        updated_at: now,
      };
      db.students.push(student);
      ids.students.push(student.id);
      createdStudents.set(c.key, student.id);
      enqueue('students', student, 'upsert');
    }
  }
  const syncRem = typeof syncChequeFn === 'function' ? syncChequeFn
    : (typeof syncChequeReminder === 'function' ? syncChequeReminder : null);
  for (const collection of ['expenses', 'payments']) {
    db[collection] ||= [];
    for (const item of (records[collection] || [])) {
      const clean = { ...item };
      if (clean._new_customer_key) {
        clean.student_id = createdStudents.get(clean._new_customer_key) || null;
        delete clean._new_customer_key;
      }
      const handedTo = clean._handed_to;
      delete clean._handed_to;
      const effectiveAccountId = clean.cheque && Number(clean.cheque.status) === 0 ? null : accountId;
      const row = { ...clean, id: nextId(collection), account_id: effectiveAccountId, currency,
        import_batch_id: batchId, import_source: 'excel_finance', created_at: now, updated_at: now };
      db[collection].push(row);
      ids[collection].push(row.id);
      enqueue(collection, row, 'upsert');
      if (handedTo) {
        const expense = _financeImportHandoffExpense(row, handedTo, nextId('expenses'));
        db.expenses.push(expense);
        ids.expenses.push(expense.id);
        enqueue('expenses', expense, 'upsert');
      }
      if (row.cheque && syncRem) {
        const beforeCount = (db.reminders || []).length;
        syncRem(row, collection);
        const addedRem = (db.reminders || []).slice(beforeCount).find(r =>
          r.source === 'cheque_due' && r.cheque_collection === collection && String(r.cheque_record_id) === String(row.id));
        if (addedRem) {
          addedRem.import_batch_id = batchId;
          addedRem.import_source = 'excel_finance';
          ids.reminders.push(addedRem.id);
          enqueue('reminders', addedRem, 'upsert');
        }
      }
    }
  }
  if (Array.isArray(records.openings) && records.openings.length) {
    db.packages ||= [];
    db.purchases ||= [];
    db.wallet_tx ||= [];
    db.students ||= [];
    for (const op of records.openings) {
      const sid = op._new_customer_key ? createdStudents.get(op._new_customer_key) : op.student_id;
      const student = db.students.find(s => String(s.id) === String(sid));
      if (!student) continue;
      if (op.asSupplier && !student.is_supplier) {
        student.is_supplier = true;
        student.updated_at = now;
        enqueue('students', student, 'upsert');
      }
      if (!op.asSupplier && student.is_client === false) {
        student.is_client = true;
        student.updated_at = now;
        enqueue('students', student, 'upsert');
      }
      if (op.debit > 0 && !op.asSupplier) {
        const row = {
          id: nextId('packages'),
          student_id: student.id,
          type_id: null,
          staff_id: null,
          total_amount: 0,
          initial_cost: op.debit,
          quantity: 1,
          unit_price: 0,
          currency,
          repeat_months: 0,
          start_date: op.date_jalali,
          payment_due_date: '',
          note: op.note,
          public_note: '',
          type_label: op.type_label || 'مانده اول دوره',
          opening_balance: true,
          ...(op.opening_cheques ? { opening_cheques: true } : {}),
          import_batch_id: batchId,
          import_source: 'excel_finance',
          created_at: now,
          updated_at: now,
        };
        db.packages.push(row);
        ids.packages.push(row.id);
        enqueue('packages', row, 'upsert');
      } else if (op.credit > 0 && !op.asSupplier) {
        student.wallet = Number(student.wallet || 0) + op.credit;
        student.updated_at = now;
        enqueue('students', student, 'upsert');
        const tx = {
          id: nextId('wallet_tx'),
          student_id: student.id,
          delta: op.credit,
          date_jalali: op.date_jalali,
          note: op.note,
          opening_balance: true,
          import_batch_id: batchId,
          import_source: 'excel_finance',
          created_at: now,
          updated_at: now,
        };
        db.wallet_tx.push(tx);
        ids.wallet_tx.push(tx.id);
        enqueue('wallet_tx', tx, 'upsert');
      } else if (op.debit > 0 || op.credit > 0) {
        const amount = op.credit > 0 ? op.credit : -op.debit;
        const row = {
          id: nextId('purchases'),
          supplier_id: student.id,
          date_jalali: op.date_jalali,
          items: [],
          total_amount: amount,
          note: op.note,
          status: 'registered',
          opening_balance: true,
          ...(op.opening_cheques ? { opening_cheques: true } : {}),
          import_batch_id: batchId,
          import_source: 'excel_finance',
          created_at: now,
          updated_at: now,
        };
        db.purchases.push(row);
        ids.purchases.push(row.id);
        enqueue('purchases', row, 'upsert');
      }
    }
  }
  return ids;
}

function _financeImportUndo(db, batchId, remove, ids = {}, upsertFn = null) {
  const removedRecordKeys = new Set();
  for (const collection of ['expenses', 'payments', 'packages', 'purchases']) {
    const rows = db[collection] || [];
    const imported = rows.filter(row => row.import_batch_id === batchId && row.import_source === 'excel_finance');
    const removed = new Set(imported);
    for (const row of imported) {
      removedRecordKeys.add(collection + ':' + String(row.id));
      remove(collection, row);
    }
    const loadedIds = new Set(rows.map(row => String(row.id)));
    for (const id of ids[collection] || []) {
      removedRecordKeys.add(collection + ':' + String(id));
      if (!loadedIds.has(String(id))) remove(collection, {id, import_source: 'excel_finance'});
    }
    if (db[collection]) db[collection] = rows.filter(row => !removed.has(row));
  }
  if (Array.isArray(db.wallet_tx) || (ids.wallet_tx && ids.wallet_tx.length)) {
    const wRows = db.wallet_tx || [];
    const importedW = wRows.filter(row => row.import_batch_id === batchId && row.import_source === 'excel_finance');
    const removedW = new Set(importedW);
    const now = new Date().toISOString();
    for (const tx of importedW) {
      const student = (db.students || []).find(s => String(s.id) === String(tx.student_id));
      if (student) {
        student.wallet = Number(student.wallet || 0) - Number(tx.delta || 0);
        student.updated_at = now;
        if (typeof upsertFn === 'function') upsertFn('students', student);
      }
      remove('wallet_tx', tx);
    }
    const loadedWIds = new Set(wRows.map(row => String(row.id)));
    for (const id of ids.wallet_tx || []) {
      if (!loadedWIds.has(String(id))) remove('wallet_tx', {id, import_source: 'excel_finance'});
    }
    if (db.wallet_tx) db.wallet_tx = wRows.filter(row => !removedW.has(row));
  }
  if (Array.isArray(db.reminders) || (ids.reminders && ids.reminders.length)) {
    const remRows = db.reminders || [];
    const importedRems = remRows.filter(row =>
      (row.import_batch_id === batchId && row.import_source === 'excel_finance') ||
      (row.source === 'cheque_due' && removedRecordKeys.has(row.cheque_collection + ':' + String(row.cheque_record_id))));
    const removedRems = new Set(importedRems);
    for (const row of importedRems) remove('reminders', row);
    const loadedRemIds = new Set(remRows.map(row => String(row.id)));
    for (const id of ids.reminders || []) {
      if (!loadedRemIds.has(String(id))) remove('reminders', {id, import_source: 'excel_finance'});
    }
    db.reminders = remRows.filter(row => !removedRems.has(row));
  }
  if (Array.isArray(db.students) || (ids.students && ids.students.length)) {
    const stRows = db.students || [];
    const isReferenced = sid => {
      const s = String(sid);
      return (db.payments || []).some(r => String(r.student_id) === s) ||
        (db.packages || []).some(r => String(r.student_id) === s) ||
        (db.purchases || []).some(r => String(r.supplier_id) === s) ||
        (db.wallet_tx || []).some(r => String(r.student_id) === s) ||
        (db.invoices || []).some(r => String(r.student_id) === s) ||
        (db.sessions || []).some(r => String(r.student_id) === s) ||
        (db.reminders || []).some(r => String(r.student_id) === s);
    };
    const importedSt = stRows.filter(row =>
      row.import_batch_id === batchId && row.import_source === 'excel_finance' && !isReferenced(row.id));
    const removedSt = new Set(importedSt);
    for (const row of importedSt) remove('students', row);
    db.students = stRows.filter(row => !removedSt.has(row));
  }
}

function _financeImportScope() {
  return JSON.stringify([_workspaceOwnerId(), _localWorkspaceDBKey()]);
}

const _financeImportLastBatch = new Map();
const _financeImportBusy = new Set();

function _financeImportSessionBatch(scope, batch) {
  const key = 'teampulse_finance_import:' + scope;
  if (!_financeImportLastBatch.has(scope)) {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* storage-disabled tab */ }
    _financeImportLastBatch.set(scope, Array.isArray(saved) ? saved : []);
  }
  // تا ۳ روز و چند ورود پشت هم؛ «برگرداندن» هر بار آخری را برمی‌گرداند.
  const list = _financeImportLastBatch.get(scope).filter(item => item?.batchId && Date.now() - Number(item.at) < IMPORT_UNDO_MS);
  if (batch === undefined) return list.at(-1) || null;
  if (batch) list.push({ at: Date.now(), ...batch });
  else list.pop();
  const kept = list.slice(-10);
  _financeImportLastBatch.set(scope, kept);
  try {
    if (kept.length) localStorage.setItem(key, JSON.stringify(kept));
    else localStorage.removeItem(key);
  } catch { /* The in-memory list covers storage-disabled tabs. */ }
}

// چیزی که بعد از ورود عوض شده (چک وصول یا واگذار شده، پرداخت روی مانده) نباید با برگرداندن گم شود.
function _financeImportTouched(db, batchId) {
  const mine = row => row?.import_batch_id === batchId && row.import_source === 'excel_finance';
  // چکی که از همان اول «داده شده به شرکت» وارد شده، دست‌خورده نیست؛ مگر واگذاری‌اش عوض شده باشد.
  const handoffs = new Map((db.expenses || []).filter(row => mine(row) && row.cheque_handoff)
    .map(row => [String(row.cheque_handoff.payment_id), row.cheque_handoff]));
  const changed = row => {
    const handoff = handoffs.get(String(row.id));
    return handoff ? handoff.status !== 'confirmed' || handoff.history?.length > 1 : !!row.cheque.handed_off;
  };
  const cheques = (db.payments || []).filter(row => mine(row) && row.cheque && (Number(row.cheque.status) !== 0 || changed(row))).length
    + (db.expenses || []).filter(row => mine(row) && row.cheque && !row.cheque_handoff && Number(row.cheque.status) !== 0).length;
  const openings = new Set((db.packages || []).filter(mine).map(row => String(row.id)));
  return cheques + (db.payments || []).filter(row => row && !mine(row) && row.package_id != null && openings.has(String(row.package_id))).length;
}

function _financeImportUndoBanner() {
  return _canImportFinance() && _financeImportSessionBatch(_financeImportScope())
    ? '<div class="finance-import-status"><button type="button" class="btn btn-ghost btn-sm" onclick="undoLastFinanceImport()">↩ برگرداندن آخرین ورود مالی</button></div>' : '';
}

async function undoLastFinanceImport() {
  if (!_canImportFinance()) return;
  const scope = _financeImportScope();
  const batch = _financeImportSessionBatch(scope);
  if (!batch || _financeImportBusy.has(scope)) return;
  const { batchId, ids } = batch;
  if (!await tpConfirm('همه رکوردهای آخرین ورود مالی حذف شوند؟')) return;
  if (!_canImportFinance() || scope !== _financeImportScope() || _financeImportSessionBatch(scope)?.batchId !== batchId) return;
  const needed = ['students', 'packages', 'purchases', 'payments', 'expenses', 'wallet_tx', 'invoices', 'sessions', 'reminders'];
  try { await _ensureCompleteBusinessParts(needed); } catch { /* checked below */ }
  if (_sbUser && !needed.every(_businessPartCompleteAndFresh)) {
    showToast('برای برگرداندن باید به اینترنت وصل باشی تا همه سابقه بررسی شود', 'error');
    return;
  }
  const touched = _financeImportTouched(_db, batchId);
  if (touched) {
    showToast(fa(touched) + ' مورد از این ورود بعداً وصول، واگذار یا پرداخت شده؛ برای حفظ حساب‌ها یکجا برنمی‌گردد. همان موارد را جداگانه اصلاح کن.', 'error');
    return;
  }
  _writeDurableBusinessDeltaQueue(_readDurableBusinessDeltaQueue().filter(entry =>
    entry.operation !== 'upsert' || entry.item?.import_batch_id !== batchId ||
    entry.item?.import_source !== 'excel_finance'));
  _financeImportUndo(_db, batchId, (collection, row) => {
    _recordDeletedItems(collection, row.id);
    _enqueueDurableBusinessDelta(collection, row, 'delete');
  }, ids, (collection, row) => {
    _enqueueDurableBusinessDelta(collection, row, 'upsert');
  });
  _financeImportSessionBatch(scope, null);
  window._avoidFullDocumentSync = true;
  window._forceNextSync = false;
  _save(true, { urgent: true });
  const wizard = window._tpMigWizardOpen;
  closeModal();
  showToast('آخرین ورود مالی برگردانده شد', 'success');
  if (wizard) return openMigrationWizardModal();
  renderPage();
}

async function _financeImportWorkbook(file) {
  const xlsx = await loadXlsxLibrary();
  const workbook = /\.csv$/i.test(file.name)
    ? xlsx.read(await file.text(), {type: 'string', raw: true})
    : xlsx.read(await file.arrayBuffer(), {type: 'array', cellDates: true});
  return workbook.SheetNames.map(name => ({
    name, matrix: xlsx.utils.sheet_to_json(workbook.Sheets[name], {header: 1, defval: '', raw: true, blankrows: false}),
  }));
}

async function _downloadFinanceExpenseTemplate() {
  try {
    const xlsx = await loadXlsxLibrary();
    const book = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
      ['تاریخ', 'مبلغ', 'دسته‌بندی', 'شرح', 'روش پرداخت'],
      ['1405/06/12', 120000, 'حمل‌ونقل', 'هزینه نمونه', 'انتقال بانکی'],
    ]), 'هزینه‌ها');
    xlsx.writeFile(book, 'نمونه-ورود-هزینه‌ها.xlsx');
  } catch {
    showToast('ساخت فایل نمونه انجام نشد', 'error');
  }
}

async function _downloadFinanceIncomeTemplate() {
  try {
    const xlsx = await loadXlsxLibrary();
    const book = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
      ['تاریخ', 'مبلغ', 'مشتری', 'روش پرداخت', 'شرح'],
      ['1405/06/15', 2500000, 'علی رضایی', 'کارتخوان', 'فروش نقدی نمونه'],
      ['1405/06/18', 1800000, '', 'انتقال بانکی', 'درآمد متفرقه روزانه'],
    ]), 'درآمدها');
    xlsx.writeFile(book, 'نمونه-ورود-درآمدها.xlsx');
  } catch {
    showToast('ساخت فایل نمونه انجام نشد', 'error');
  }
}

async function _downloadFinanceChequeTemplate() {
  try {
    const xlsx = await loadXlsxLibrary();
    const book = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
      ['تاریخ سررسید', 'مبلغ', 'نوع چک', 'طرف حساب', 'شناسه صیادی', 'بانک', 'توضیحات'],
      ['1405/10/25', 15000000, 'دریافتی', 'علی رضایی', '1234567890123456', 'ملت', 'بابت فاکتور فروش'],
      ['1405/11/10', 8500000, 'پرداختی', 'پخش البرز', '6543210987654321', 'ملی', 'بابت خرید کالا'],
    ]), 'چک‌های باز');
    xlsx.writeFile(book, 'نمونه-ورود-چک‌ها.xlsx');
  } catch {
    showToast('ساخت فایل نمونه انجام نشد', 'error');
  }
}

async function _downloadFinanceBalanceTemplate() {
  try {
    const xlsx = await loadXlsxLibrary();
    const book = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
      ['نام', 'موبایل', 'نقش', 'مانده بدهکار', 'مانده بستانکار', 'توضیحات'],
      ['علی رضایی', '09121234567', 'مشتری', 4500000, 0, 'مانده از حسابداری قبلی'],
      ['پخش البرز', '09127654321', 'تأمین‌کننده', 0, 12000000, 'بدهی خرید کالا'],
    ]), 'بدهکاران و بستانکاران');
    xlsx.writeFile(book, 'نمونه-بدهکاران-و-بستانکاران.xlsx');
  } catch {
    showToast('ساخت فایل نمونه انجام نشد', 'error');
  }
}

async function openFinanceImportModal(tab = 'expenses', fromWizard = false) {
  if (!_canImportFinance()) return;
  window._tpMigWizardOpen = !!fromWizard;
  const scope = _financeImportScope();
  const fmtTotal = value => fmt(value) + ' ' + _curLabel();
  const button = (label, action, cls = 'btn-ghost') => '<button type="button" class="btn btn-sm ' + cls + '" data-action="' + action + '">' + label + '</button>';
  const fieldLabels = {
    expenses: { date: 'تاریخ', amount: 'مبلغ', category: 'دسته‌بندی', description: 'شرح', method: 'روش پرداخت' },
    income: { date: 'تاریخ', amount: 'مبلغ', customer: 'مشتری / طرف حساب', method: 'روش پرداخت', note: 'شرح' },
    cheques: { due: 'تاریخ سررسید', amount: 'مبلغ', direction: 'نوع چک', party: 'طرف حساب', sayad: 'شناسه صیادی / شماره', bank: 'بانک', state: 'وضعیت چک', note: 'توضیحات' },
    balances: { name: 'نام / طرف حساب', lname: 'نام خانوادگی', phone: 'موبایل', role: 'نقش', debit: 'مانده بدهکار', credit: 'مانده بستانکار', balance: 'مانده (با علامت)', note: 'توضیحات' },
  };
  const fileTabs = ['expenses', 'income', 'cheques', 'balances'];
  const tabState = Object.fromEntries(fileTabs.map(k => [k, { sheets: [], matrix: [], headers: [], columns: {}, rows: [], selected: new Set(), money: '' }]));
  const fileRequests = { expenses: 0, monthly: 0, income: 0, cheques: 0, balances: 0 };
  const loadingFiles = new Set();
  const dataReady = { expenses: false, payments: false, balances: false };
  const values = Array.from({ length: 12 }, () => ['', '']);
  const todayDefault = typeof _todayJalaliStr === 'function' ? _todayJalaliStr() : formatJalali(...todayJalali());

  const filePanelHtml = (key, title, tplAction, tplLabel, headersHtml, extraControls = '', withDateRange = true) =>
    '<div data-panel="' + key + '"><div class="finance-import-actions"><div class="finance-import-pick"><span>' + title + '</span><label class="btn btn-primary btn-sm">📄 انتخاب فایل اکسل یا CSV<input data-file="' + key + '" type="file" accept=".xlsx,.xls,.csv" style="display:none"></label><small data-file-name="' + key + '"></small></div>' +
    button(tplLabel, tplAction) + '</div><div data-controls="' + key + '" hidden>' +
    '<label data-sheet-label="' + key + '" hidden>برگه <select class="form-select" data-sheet="' + key + '"></select></label>' +
    '<label>شماره ردیف عنوان ستون‌ها <input class="form-input" data-header="' + key + '" type="text" inputmode="decimal" data-num min="1" value="1"></label>' +
    extraControls +
    '<div class="finance-import-fields" data-mapping="' + key + '"></div>' +
    (withDateRange
      ? '<div class="finance-import-fields"><label>از تاریخ <input class="form-input" data-from="' + key + '" placeholder="۱۴۰۵/۰۱/۰۱"></label>' +
        '<label>تا تاریخ <input class="form-input" data-to="' + key + '" placeholder="۱۴۰۵/۱۲/۲۹"></label></div>'
      : '') +
    '<div class="finance-import-actions">' + button('انتخاب همه', 'all') + button('هیچ‌کدام', 'none') + '</div>' +
    '<div class="finance-import-scroll" tabindex="0" aria-label="پیش‌نمایش ' + title + '"><table><thead><tr>' + headersHtml + '</tr></thead><tbody data-preview="' + key + '"></tbody></table></div></div></div>';

  // از راهنمای انتقال، فقط کار همان قدم دیده می‌شود تا کاربر بین بخش‌ها گم نشود.
  const shownTabs = !fromWizard ? null : tab === 'cheques' ? [] : ['expenses', 'monthly', 'income'];
  openModal(!fromWizard ? '📥 ورود داده‌های مالی از اکسل' : tab === 'cheques' ? '🧾 ورود چک‌های وصول‌نشده' : '📥 ورود درآمد و هزینه‌های گذشته',
    '<div id="finance-import" class="finance-import">' + _financeImportUndoBanner() +
    '<div class="finance-import-actions finance-import-tabs">' +
      button('هزینه‌ها', 'expenses') +
      button('خلاصه ماهانه', 'monthly') +
      button('ریز درآمدها', 'income') +
      button('چک‌های باز', 'cheques') +
      button('بدهکاران و بستانکاران', 'balances') +
    '</div>' +
    filePanelHtml('expenses', 'فایل هزینه‌ها', 'template-expenses', '⬇ فایل نمونه هزینه‌ها',
      '<th>انتخاب</th><th>تاریخ</th><th>مبلغ</th><th>دسته‌بندی</th><th>شرح</th><th>وضعیت</th>') +
    '<div data-panel="monthly"><div class="finance-import-fields"><label>سال شمسی <input class="form-input" inputmode="numeric" data-year value="' + todayJalali()[0] + '"></label>' +
    '<div class="finance-import-pick"><span>فایل خلاصه ماهانه</span><label class="btn btn-primary btn-sm">📄 انتخاب فایل اکسل یا CSV<input data-file="monthly" type="file" accept=".xlsx,.xls,.csv" style="display:none"></label><small data-file-name="monthly"></small></div></div>' +
    '<p>سه ستون به ترتیب ماه، جمع درآمد و جمع هزینه. می‌توانید این سه ستون را از اکسل در خانه‌های جدول بچسبانید. فایل خلاصه از برگه اول خوانده می‌شود.</p>' +
    '<div class="finance-import-scroll" tabindex="0" aria-label="خلاصه ماهانه"><table><thead><tr><th>ماه</th><th>درآمد</th><th>هزینه</th></tr></thead><tbody>' +
    JMONTHS.map((name, month) => '<tr><th>' + name + '</th>' + [0, 1].map((col) => '<td><input class="form-input" inputmode="decimal" aria-label="جمع ' + (col ? 'هزینه ' : 'درآمد ') + name + '" data-month="' + month + '" data-col="' + col + '"></td>').join('') + '</tr>').join('') +
    '</tbody></table></div></div>' +
    filePanelHtml('income', 'فایل درآمدها / واریزی‌ها', 'template-income', '⬇ فایل نمونه درآمدها',
      '<th>انتخاب</th><th>تاریخ</th><th>مبلغ</th><th>مشتری</th><th>روش</th><th>شرح</th><th>وضعیت</th>',
      '<label class="finance-import-check"><input type="checkbox" data-create-customers> ساخت مشتری جدید برای نام‌های ناشناخته (پیش‌فرض خاموش تا فهرست مشتریان شلوغ نشود)</label>') +
    filePanelHtml('cheques', 'فایل چک‌های باز', 'template-cheques', '⬇ فایل نمونه چک‌ها',
      '<th>انتخاب</th><th>سررسید</th><th>مبلغ</th><th>نوع</th><th>طرف حساب</th><th data-handed-col>داده شده به شرکت</th><th>شناسه/شماره</th><th>بانک</th><th>وضعیت</th>',
      '<label>همه چک‌ها دریافتی‌اند یا پرداختی؟ (اگر قاطی‌اند، جلوی هر چک انتخاب کن) <select class="form-select" data-cheque-dir><option value="">انتخاب کن…</option><option value="in">چک دریافتی (از مشتری)</option><option value="out">چک پرداختی (به تأمین‌کننده)</option></select></label>' +
      '<label class="finance-import-offset">این چک‌ها از کجا آمده‌اند؟ <select class="form-select" data-cheque-offset>' +
      (fromWizard ? '' : '<option value="">انتخاب کن…</option>') +
      '<option value="yes">از نرم‌افزار قبلی؛ آنجا از مانده اشخاص کم شده‌اند</option>' +
      '<option value="no">فروش یا خرید همین چک‌ها در تیم‌پالس ثبت شده</option></select></label>' +
      '<p class="finance-import-hint" data-handed-hint>چکی را که به شرکتی داده‌ای، نام شرکت را جلویش بنویس تا جزو پول خودت شمرده نشود. اگر برگشت خورد، از صفحه چک‌ها پیگیری‌اش کن.</p>' +
      '<label data-handed-question hidden>در نرم‌افزار قبلی، مبلغ این چک‌ها از بدهی تو به همان شرکت‌ها کم شده؟ <select class="form-select" data-handed-offset>' +
      '<option value="">انتخاب کن…</option><option value="yes">بله، کم شده</option><option value="no">نه، هنوز کم نشده</option></select></label>' +
      '<datalist id="finance-import-suppliers"></datalist>') +
    filePanelHtml('balances', 'فایل بدهکاران و بستانکاران', 'template-balances', '⬇ فایل نمونه بدهکاران/بستانکاران',
      '<th>انتخاب</th><th>نام</th><th>موبایل</th><th>نقش</th><th>بدهکار (طلب ما)</th><th>بستانکار (بدهی ما)</th><th>وضعیت</th>',
      '<div class="finance-import-fields">' +
        '<label>نقش پیش‌فرض (در صورت نبود ستون نقش) <select class="form-select" data-balance-role><option value="client">مشتری</option><option value="supplier">تأمین‌کننده</option></select></label>' +
        '<label>فیلتر نمایش <select class="form-select" data-balance-filter><option value="all">همه مانده‌دارها</option><option value="debit">فقط بدهکاران (طلب ما)</option><option value="credit">فقط بستانکاران (بدهی ما)</option></select></label>' +
        '<label>تاریخ ثبت مانده <input class="form-input" data-balance-date value="' + escapeHtml(todayDefault) + '" placeholder="۱۴۰۵/۰۹/۲۹"></label>' +
      '</div>', false) +
    `<label class="finance-import-check"><input type="checkbox" data-rial> ${typeof _mainCurrency === 'function' && _mainCurrency() === 'ریال' ? 'مبالغ فایل به تومان است ← تبدیل به ریال' : 'مبالغ فایل به ریال است ← تبدیل به تومان'}</label>` +
    '<label class="finance-import-check" data-safe-wrap><input type="checkbox" data-safe checked> فقط برای گزارش‌ها و نمودارها (موجودی فعلی بانک‌ها تغییر نکند)</label>' +
    '<p class="finance-import-hint" data-cheque-hint hidden>چک‌های باز تا زمان وصول اثری روی موجودی بانک ندارند و برای هر چک یادآور ۳ روز قبل از سررسید ساخته می‌شود.</p>' +
    '<p class="finance-import-hint" data-balance-hint hidden>مانده اول دوره روی موجودی فعلی بانک‌ها اثر نمی‌گذارد؛ «بدهکار» یعنی او به ما بدهکار است و «بستانکار» یعنی ما به او بدهکاریم.</p>' +
    '<label data-account-label hidden>حساب مالی مقصد <select class="form-select" data-account></select></label>' +
    '<p data-status role="status"></p><div data-total aria-live="polite"></div>' +
    button('ثبت ورود مالی', 'save', 'btn-primary') + '</div>', fromWizard ? [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }] : [], { overlayClass: 'finance-import-overlay' });

  const root = document.getElementById('finance-import');
  const get = selector => root.querySelector(selector);
  if (shownTabs) {
    root.querySelectorAll('.finance-import-tabs [data-action]').forEach(el => { el.hidden = !shownTabs.includes(el.dataset.action); });
    get('.finance-import-tabs').hidden = !shownTabs.length;
  }
  const status = message => { get('[data-status]').textContent = message; };
  const stillOpen = () => root.isConnected && scope === _financeImportScope() && _canImportFinance();
  const currentYear = () => Number(_financeImportDigits(get('[data-year]').value).trim());
  const accountSelect = get('[data-account]');
  function refreshAccounts() {
    const current = accountSelect.value;
    accountSelect.replaceChildren(new Option('انتخاب حساب مالی', ''),
      ...(_db.financial_accounts || []).map(account => new Option(account.name, String(account.id))));
    accountSelect.value = current;
  }
  refreshAccounts();
  const isRial = () => get('[data-rial]').checked;
  let rialPicked = false; // انتخاب خود کاربر؛ باز کردن فایل نباید بی‌صدا عوضش کند
  const chequeOffset = () => get('[data-cheque-offset]').value;
  const today = _financeImportDate(todayDefault);
  const isOverdue = row => !!row.due && row.due < today;
  const canHandOver = typeof canWriteChequeSuppliers === 'function' && canWriteChequeSuppliers();
  let suppliersByName = new Map();
  const handedTexts = new Map();
  const rowDirections = new Map();
  const directionOf = index => rowDirections.get(index) || get('[data-cheque-dir]').value;
  // نام دو شرکت یکی باشد، شماره شناسه کنارش می‌آید تا چک به شرکت اشتباه نرود.
  function refreshSuppliers() {
    if (!canHandOver) return;
    const list = _suppliersForFinance().map(s => ({ id: s.id, name: _importCleanName([s.name, s.lname].filter(Boolean).join(' ')) })).filter(s => s.name);
    const seen = new Map();
    for (const s of list) seen.set(_financeImportNameKey(s.name), (seen.get(_financeImportNameKey(s.name)) || 0) + 1);
    suppliersByName = new Map(list.map(s => {
      const label = seen.get(_financeImportNameKey(s.name)) > 1 ? s.name + ' (شناسه ' + s.id + ')' : s.name;
      return [_financeImportNameKey(label), { ...s, label }];
    }));
    get('#finance-import-suppliers').replaceChildren(...[...suppliersByName.values()].map(s => new Option(s.label, s.label)));
  }
  const handedText = item => canHandOver && item.row.direction === 'in' ? String(handedTexts.get(item.index) || '').trim() : '';
  const withHanded = item => {
    const supplier = handedText(item) && suppliersByName.get(_financeImportNameKey(handedText(item)));
    return supplier ? { ...item, row: { ...item.row, handed_to: { id: supplier.id, name: supplier.name } } } : item;
  };
  const unknownHanded = result => (result?.chosen || []).filter(item => handedText(item) && !withHanded(item).row.handed_to).length;
  const handedOffset = () => get('[data-handed-offset]').value;
  const undecidedCheques = result => (result?.chosen || []).filter(({ row }) => !row.direction).length;

  function selectionFor(key) {
    const st = tabState[key];
    if (!st) return null;
    if (key === 'balances') {
      const mode = get('[data-balance-filter]')?.value || 'all';
      const visible = st.rows.filter(item => {
        if (!item.valid) return true;
        if (mode === 'debit') return item.row.debit > 0;
        if (mode === 'credit') return item.row.credit > 0;
        return true;
      });
      const chosen = visible.filter(item => item.valid && st.selected.has(item.index));
      return { visible, chosen, months: new Map(), total: 0 };
    }
    const from = get('[data-from="' + key + '"]').value.trim();
    const to = get('[data-to="' + key + '"]').value.trim();
    const start = _financeImportDate(from), end = _financeImportDate(to);
    if ((from && !start) || (to && !end) || (start && end && start > end)) return null;
    return _financeImportSelection(st.rows, st.selected, start, end);
  }

  function previewFor(key) {
    const result = selectionFor(key);
    const st = tabState[key];
    const tbody = get('[data-preview="' + key + '"]');
    if (!tbody || !st) return;
    if (key === 'expenses') {
      tbody.innerHTML = (result?.visible || []).map(({ index, row, valid, duplicate }) =>
        '<tr><td><input type="checkbox" aria-label="انتخاب ردیف ' + (index + 1) + '" data-index="' + index + '" data-tab-idx="expenses"' +
        (st.selected.has(index) ? ' checked' : '') + (valid ? '' : ' disabled') + '></td><td>' +
        row.date_jalali + '</td><td>' + fmt(row.amount) + '</td><td>' + escapeHtml(row.category) + '</td><td>' +
        escapeHtml(row.description) + '</td><td>' + (!valid ? 'تاریخ یا مبلغ نامعتبر' : duplicate ? 'تکراری' : '') + '</td></tr>').join('');
    } else if (key === 'income') {
      tbody.innerHTML = (result?.visible || []).map(({ index, row, valid, duplicate }) => {
        const custLabel = row._matched_student
          ? escapeHtml(row._matched_student) + ' ✓'
          : (row._customer_name ? escapeHtml(row._customer_name) : '—');
        const stText = !valid ? 'تاریخ یا مبلغ نامعتبر' : duplicate ? 'تکراری' : (row._matched_student ? 'وصل به مشتری' : '');
        return '<tr><td><input type="checkbox" aria-label="انتخاب ردیف ' + (index + 1) + '" data-index="' + index + '" data-tab-idx="income"' +
          (st.selected.has(index) ? ' checked' : '') + (valid ? '' : ' disabled') + '></td><td>' +
          row.date_jalali + '</td><td>' + fmt(row.amount) + '</td><td>' + custLabel + '</td><td>' +
          escapeHtml(row.method) + '</td><td>' + escapeHtml(row._raw_note || row.note) + '</td><td>' + stText + '</td></tr>';
      }).join('');
    } else if (key === 'cheques') {
      const visible = result?.visible || [];
      const late = visible.filter(({ row, valid }) => valid && isOverdue(row));
      const rest = visible.filter(item => !late.includes(item));
      const groupHtml = text => '<tr class="finance-import-group"><th colspan="' + (canHandOver ? 9 : 8) + '">' + text + '</th></tr>';
      const rowHtml = ({ index, row, valid, duplicate }) => {
        const dirBadge = row.direction_from_file || !valid ? (row.direction === 'out' ? 'پرداختی' : row.direction === 'in' ? 'دریافتی' : '—')
          : '<select class="form-select" data-row-dir="' + index + '" aria-label="نوع چک ردیف ' + (index + 1) + '">' +
            [['', '⚠️ نامشخص'], ['in', 'دریافتی'], ['out', 'پرداختی']].filter(([v]) => v || !row.direction)
              .map(([v, label]) => '<option value="' + v + '"' + (v === row.direction ? ' selected' : '') + '>' + label + '</option>').join('') + '</select>';
        const stText = row.closed ? 'چک باز نیست' : !valid ? 'سررسید یا مبلغ نامعتبر' : duplicate ? 'تکراری' : isOverdue(row) ? 'سررسید گذشته' : '';
        const handedCell = !canHandOver ? '' : '<td>' + (valid && row.direction === 'in'
          ? '<input class="form-input" list="finance-import-suppliers" data-handed="' + index + '" aria-label="ردیف ' + (index + 1) + ' داده شده به شرکت" placeholder="نزد خودم" value="' + escapeHtml(handedTexts.get(index) || '') + '">' : '—') + '</td>';
        return '<tr><td><input type="checkbox" aria-label="انتخاب ردیف ' + (index + 1) + '" data-index="' + index + '" data-tab-idx="cheques"' +
          (st.selected.has(index) ? ' checked' : '') + (valid ? '' : ' disabled') + '></td><td>' +
          row.due + '</td><td>' + fmt(row.amount) + '</td><td>' + dirBadge + '</td><td>' +
          escapeHtml(row.matched_name || row.party || '—') + '</td>' + handedCell + '<td><bdi>' + escapeHtml(row.sayad_id || '—') + '</bdi></td><td>' +
          escapeHtml(row.bank || '—') + '</td><td>' + stText + '</td></tr>';
      };
      tbody.innerHTML = !late.length ? rest.map(rowHtml).join('')
        : groupHtml('⏰ سررسید گذشته: ' + fa(late.length) + ' چک. فقط چکی را تیک بزن که پولش هنوز نیامده یا برگشت خورده.') + late.map(rowHtml).join('') +
          (rest.length ? groupHtml('بقیه چک‌ها: ' + fa(rest.length)) + rest.map(rowHtml).join('') : '');
    } else if (key === 'balances') {
      const roleFa = r => r === 'supplier' ? 'تأمین‌کننده' : r === 'both' ? 'مشتری و تأمین‌کننده' : 'مشتری';
      tbody.innerHTML = (result?.visible || []).map(({ index, row, valid, duplicate }) => {
        const stText = !valid ? 'نام یا مبلغ نامعتبر'
          : row.alreadyHasOpening ? 'مانده اول دوره دارد'
            : duplicate ? 'تکراری در فایل'
              : row.matched_id ? 'شخص موجود ✓' : 'شخص جدید';
        return '<tr><td><input type="checkbox" aria-label="انتخاب ردیف ' + (index + 1) + '" data-index="' + index + '" data-tab-idx="balances"' +
          (st.selected.has(index) ? ' checked' : '') + (valid ? '' : ' disabled') + '></td><td>' +
          escapeHtml(row.matched_name || row.fullName || '—') + '</td><td><bdi>' + escapeHtml(row.phone || '—') + '</bdi></td><td>' +
          roleFa(row.role) + '</td><td>' + (row.debit ? fmt(row.debit) : '—') + '</td><td>' +
          (row.credit ? fmt(row.credit) : '—') + '</td><td>' + stText + '</td></tr>';
      }).join('');
    }
    totals();
  }

  function isTabDataReady(key) {
    if (key === 'expenses') return dataReady.expenses;
    if (key === 'income') return dataReady.payments;
    if (key === 'cheques') return dataReady.expenses && dataReady.payments && dataReady.balances;
    if (key === 'balances') return dataReady.balances;
    return true;
  }

  function totals() {
    let count = 0, text = '';
    if (tab === 'expenses' || tab === 'income') {
      const result = selectionFor(tab);
      if (!result) text = 'بازه تاریخ را به شکل سال/ماه/روز وارد کنید.';
      else {
        count = result.chosen.length;
        text = fa(count) + ' ردیف انتخاب شده · جمع ' + fmtTotal(result.total);
        const breakdown = [...result.months].sort().map(([month, amount]) =>
          JMONTHS[Number(month.slice(5)) - 1] + ' ' + fa(month.slice(0, 4)) + ' ' + fmtTotal(amount));
        if (breakdown.length) text += ' | ' + breakdown.join(' · ');
      }
    } else if (tab === 'cheques') {
      const result = selectionFor('cheques');
      if (!result) text = 'بازه تاریخ را به شکل سال/ماه/روز وارد کنید.';
      else {
        count = result.chosen.length;
        let inCount = 0, inSum = 0, outCount = 0, outSum = 0;
        let handedCount = 0, handedSum = 0;
        const undecided = undecidedCheques(result);
        const picked = result.chosen.map(withHanded);
        for (const { row } of picked) {
          if (!row.direction) continue;
          if (row.handed_to) { handedCount++; handedSum += row.amount; continue; }
          if (row.direction === 'out') { outCount++; outSum += row.amount; }
          else { inCount++; inSum += row.amount; }
        }
        text = 'دریافتی: ' + fa(inCount) + ' فقره (' + fmtTotal(inSum) + ') · پرداختی: ' + fa(outCount) + ' فقره (' + fmtTotal(outSum) + ')';
        if (handedCount) text += ' · داده‌شده به شرکت‌ها: ' + fa(handedCount) + ' فقره (' + fmtTotal(handedSum) + ')';
        const wrong = unknownHanded(result);
        if (wrong) text = '⚠️ نام شرکت ' + fa(wrong) + ' چک در تأمین‌کننده‌ها نیست؛ از فهرست انتخاب کن یا خالی بگذار · ' + text;
        const skipped = result.visible.filter(item => item.valid && !item.duplicate && isOverdue(item.row) && !tabState.cheques.selected.has(item.index)).length;
        if (skipped) text += ' · ' + fa(skipped) + ' چک سررسیدگذشته وارد نمی‌شود';
        get('[data-handed-question]').hidden = !handedCount || chequeOffset() !== 'yes';
        if (handedCount && chequeOffset() === 'yes' && !handedOffset()) text = '⚠️ معلوم کن مبلغ چک‌های داده‌شده از بدهی شرکت‌ها کم شده یا نه · ' + text;
        if (undecided) text = '⚠️ معلوم نیست ' + fa(undecided) + ' چک دریافتی است یا پرداختی؛ جلوی هر چک یا بالای جدول برای همه انتخاب کن تا ثبت فعال شود' + (inCount + outCount ? ' · ' + text : '');
        const loose = result.chosen.filter(({ row }) => !row.matched_id).length;
        if (loose) text += ' · ⚠️ ' + fa(loose) + ' چک به شخصی وصل نشد؛ اول اشخاص را وارد کن یا نام‌ها را یکی کن';
        if (chequeOffset() === 'yes' && !undecided) {
          const offsets = _financeImportChequeOffsets(picked, todayDefault, handedOffset() === 'yes');
          if (offsets.length) text += ' · مبلغ چک‌ها به مانده ' + fa(offsets.length) + ' نفر برمی‌گردد و با وصول هر چک کم می‌شود';
        }
      }
    } else if (tab === 'balances') {
      const result = selectionFor('balances');
      count = result?.chosen?.length || 0;
      let dCount = 0, dSum = 0, cCount = 0, cSum = 0, newPeople = 0;
      for (const { row } of (result?.chosen || [])) {
        if (row.debit > 0) { dCount++; dSum += row.debit; }
        if (row.credit > 0) { cCount++; cSum += row.credit; }
        if (!row.matched_id) newPeople++;
      }
      text = 'بدهکاران (طلب ما): ' + fa(dCount) + ' نفر (' + fmtTotal(dSum) + ') · بستانکاران (بدهی ما): ' + fa(cCount) + ' نفر (' + fmtTotal(cSum) + ')' +
        (newPeople ? ' · ' + fa(newPeople) + ' شخص جدید' : '');
    } else {
      const data = _financeImportMonthlyRows(currentYear(), values, isRial());
      count = data.expenses.length + data.payments.length;
      const sum = list => list.reduce((total, row) => total + row.amount, 0);
      const revenue = sum(data.payments), costs = sum(data.expenses);
      text = 'درآمد ' + fmtTotal(revenue) + ' · هزینه ' + fmtTotal(costs) + ' · سود خالص ' + fmtTotal(revenue - costs);
    }
    if (fileTabs.includes(tab) && !tabState[tab].matrix.length) text = '';
    get('[data-total]').textContent = text;
    const noBankAccount = tab === 'cheques' || tab === 'balances';
    const needsAccount = !noBankAccount && !get('[data-safe]').checked && !accountSelect.value;
    const needsOffset = tab === 'cheques' && count > 0 && !chequeOffset();
    const needsDirection = tab === 'cheques' && undecidedCheques(selectionFor('cheques')) > 0;
    const needsHanded = tab === 'cheques' && count > 0 && (unknownHanded(selectionFor('cheques')) > 0
      || (!get('[data-handed-question]').hidden && !handedOffset()));
    get('[data-action="save"]').disabled = !count || loadingFiles.has(tab) || !isTabDataReady(tab)
      || _financeImportBusy.has(scope) || needsAccount || needsOffset || needsDirection || needsHanded;
  }

  function rebuildRows(key) {
    const st = tabState[key];
    if (!st) return;
    if (key === 'expenses') {
      st.rows = _financeImportExpenseRows(st.matrix, st.columns, isRial(), _db.expenses || []);
    } else if (key === 'income') {
      st.rows = _financeImportIncomeRows(st.matrix, st.columns, isRial(), _db.payments || [], _db.students || []);
    } else if (key === 'cheques') {
      st.rows = _financeImportChequeRows(st.matrix, st.columns, isRial(), directionOf, _db.payments || [], _db.expenses || [], _db.students || []);
    } else if (key === 'balances') {
      const defRole = get('[data-balance-role]')?.value || 'client';
      st.rows = _financeImportBalanceRows(st.matrix, st.columns, isRial(), defRole,
        _db.students || [], _db.packages || [], _db.wallet_tx || [], _db.purchases || []);
    }
    // چک سررسیدگذشته معمولاً وصول یا خرج شده و فقط در نرم‌افزار قبلی بسته نشده؛ پیش‌فرض وارد نمی‌شود.
    // با عوض شدن جهت یا واحد پول، تیک‌هایی که کاربر زده یا برداشته می‌ماند.
    const usable = st.rows.filter(row => row.valid && !row.duplicate);
    const kept = key === 'cheques' && st.picks?.matrix === st.matrix && st.picks.due === st.columns.due ? st.picks.known : null;
    st.selected = new Set(usable.filter(({ index, row }) => key !== 'cheques' ? true
      : kept?.has(index) ? st.selected.has(index) : !isOverdue(row)).map(row => row.index));
    if (key === 'cheques') st.picks = { matrix: st.matrix, due: st.columns.due, known: new Set(usable.map(row => row.index)) };
    previewFor(key);
  }

  function detectColsFor(key, row) {
    if (key === 'expenses') return _financeImportColumns(row);
    if (key === 'income') return _financeImportIncomeColumns(row);
    if (key === 'cheques') return _financeImportChequeColumns(row);
    return _financeImportBalanceColumns(row);
  }

  function headerRowOf(key, matrix) {
    return matrix.slice(0, 30).findIndex(row => {
      const match = detectColsFor(key, row);
      if (key === 'balances') return match.name >= 0 && (match.debit >= 0 || match.credit >= 0 || match.balance >= 0);
      return match[key === 'cheques' ? 'due' : 'date'] >= 0 && match.amount >= 0;
    });
  }

  function readSheet(key, detectHeader) {
    const st = tabState[key];
    const sheet = st.sheets[Number(get('[data-sheet="' + key + '"]').value)];
    if (!sheet) return;
    if (detectHeader) {
      if (key === 'cheques') { handedTexts.clear(); rowDirections.clear(); }
      if (key === 'cheques') get('[data-cheque-dir]').value = _financeImportChequeTitleDirection(sheet.name, st.fileName);
      const found = headerRowOf(key, sheet.matrix);
      get('[data-header="' + key + '"]').value = found < 0 ? 1 : found + 1;
    }
    const header = Math.max(0, Number(get('[data-header="' + key + '"]').value) - 1);
    st.headers = sheet.matrix[header] || [];
    st.matrix = sheet.matrix.slice(header + 1).filter(row => !_importIsTotalRow(row));
    if (key === 'cheques' && st.matrix.length > 1 && _importIsFooterRow(st.matrix.at(-1))) st.matrix.pop();
    st.money = _importMoneyHint(sheet.matrix.slice(0, header + 1));
    // نوشته فایل با انتخاب کاربر نمی‌خواند: انتخاب کاربر می‌ماند و پیش از ثبت با یک نمونه پرسیده می‌شود.
    if (rialPicked && st.money && isRial() !== (st.money === 'rial')) st.money = '';
    if (detectHeader && st.money && _mainCurrency() === 'تومان' && isRial() !== (st.money === 'rial')) {
      get('[data-rial]').checked = st.money === 'rial';
      for (const other of fileTabs) if (other !== key && tabState[other].matrix.length) rebuildRows(other);
      status('از روی نوشته فایل، مبلغ‌ها ' + (st.money === 'rial' ? 'ریال است و به تومان تبدیل شد.' : 'تومان است.'));
    }
    st.columns = detectColsFor(key, st.headers);
    get('[data-mapping="' + key + '"]').replaceChildren(...Object.entries(fieldLabels[key]).map(([field, label]) => {
      const wrapper = document.createElement('label');
      wrapper.textContent = label;
      const select = document.createElement('select');
      select.className = 'form-select';
      select.dataset.field = field;
      select.dataset.mapTab = key;
      select.append(new Option('انتخاب نشده', '-1'),
        ...st.headers.map((value, index) => new Option(String(value || 'ستون ' + (index + 1)), index)));
      select.value = String(st.columns[field]);
      wrapper.append(select);
      return wrapper;
    }));
    rebuildRows(key);
  }

  function fillMonthly(matrixToRead) {
    const year = currentYear();
    const updates = new Map();
    const invalid = new Set();
    let skipped = 0;
    for (const [month, income, cost] of matrixToRead) {
      const date = _financeImportDate(month);
      const text = _financeImportText(month);
      const yearMonth = text.match(/^(\d{4})[/-](\d{1,2})$/);
      if (['ماه', 'تاریخ', 'ماه/تاریخ', 'month', 'date'].includes(text)) continue;
      const index = date ? Number(date.slice(5, 7)) - 1 : yearMonth ? Number(yearMonth[2]) - 1 :
        /^\d{1,2}$/.test(text) ? Number(text) - 1 : JMONTHS.indexOf(text);
      if (index < 0 || index >= 12 || (date && Number(date.slice(0, 4)) !== year) || (yearMonth && Number(yearMonth[1]) !== year)) {
        skipped++;
        continue;
      }
      if (updates.has(index) || invalid.has(index)) {
        updates.delete(index);
        invalid.add(index);
        skipped++;
        continue;
      }
      updates.set(index, [income, cost]);
    }
    for (const [index, amounts] of updates) {
      values[index] = amounts.map(value => String(value ?? ''));
      values[index].forEach((value, col) => {
        get('[data-month="' + index + '"][data-col="' + col + '"]').value = value;
      });
    }
    status('ماه‌های خوانده‌شده ' + fa(updates.size) + (skipped ? ' · ردیف‌های ردشده به دلیل ماه تکراری یا نامعتبر ' + fa(skipped) : ''));
    totals();
  }

  function switchTab(next) {
    tab = ['expenses', 'monthly', 'income', 'cheques', 'balances'].includes(next) ? next : 'expenses';
    for (const key of ['expenses', 'monthly', 'income', 'cheques', 'balances']) {
      get('[data-panel="' + key + '"]').hidden = key !== tab;
      get('[data-action="' + key + '"]').setAttribute('aria-pressed', String(key === tab));
    }
    const isChequeTab = tab === 'cheques';
    const isBalanceTab = tab === 'balances';
    get('[data-safe-wrap]').hidden = isChequeTab || isBalanceTab;
    get('[data-cheque-hint]').hidden = !isChequeTab;
    get('[data-balance-hint]').hidden = !isBalanceTab;
    get('[data-account-label]').hidden = isChequeTab || isBalanceTab || get('[data-safe]').checked;
    status('');
    totals();
  }

  async function saveImport() {
    if (!stillOpen() || loadingFiles.has(tab) || _financeImportBusy.has(scope)) return;
    const noBankAccount = tab === 'cheques' || tab === 'balances';
    const accountId = noBankAccount || get('[data-safe]').checked ? null : accountSelect.value;
    if (accountId !== null && !(_db.financial_accounts || []).some(account => String(account.id) === accountId)) {
      status('یک حساب مالی معتبر انتخاب کنید.');
      return;
    }
    let records = { expenses: [], payments: [] };
    let currentSelection = null;
    if (tab === 'expenses') {
      currentSelection = selectionFor('expenses');
      records = { expenses: (currentSelection?.chosen || []).map(item => item.row), payments: [] };
    } else if (tab === 'income') {
      currentSelection = selectionFor('income');
      const createCustomers = !!get('[data-create-customers]')?.checked;
      records = _financeImportBuildIncomeRecords(currentSelection?.chosen || [], createCustomers);
    } else if (tab === 'cheques') {
      currentSelection = selectionFor('cheques');
      if (undecidedCheques(currentSelection) || unknownHanded(currentSelection)) return;
      const picked = (currentSelection?.chosen || []).map(withHanded);
      if (chequeOffset() === 'yes' && !handedOffset() && picked.some(({ row }) => row.handed_to)) return;
      records = _financeImportBuildChequeRecords(picked, todayDefault, chequeOffset() === 'yes', handedOffset() === 'yes');
    } else if (tab === 'balances') {
      const balDate = _financeImportDate(get('[data-balance-date]')?.value.trim()) || todayDefault;
      currentSelection = selectionFor('balances');
      records = _financeImportBuildBalanceRecords(currentSelection?.chosen || [], balDate);
    } else {
      records = _financeImportMonthlyRows(currentYear(), values, isRial());
    }
    if (!records.expenses.length && !records.payments.length && !(records.openings && records.openings.length)) return;
    if (tab === 'monthly' && values.some(pair => pair.some(value =>
      value.trim() && _financeImportAmount(value, isRial()) === 0 && !/^0+(?:[.٫]0+)?$/.test(_financeImportDigits(value).trim())))) {
      status('مبلغ‌های نامعتبر جدول را اصلاح کنید.');
      return;
    }
    if (fileTabs.includes(tab) && _mainCurrency() === 'تومان' && !tabState[tab].money) {
      const first = currentSelection.chosen[0].row;
      const sample = first.amount || first.debit || first.credit;
      if (!await tpConfirm('در فایل واحد پول نوشته نشده. مبلغ اولین ردیف ' + fmt(sample) + ' ' + _curLabel() + ' ثبت می‌شود. درست است؟ اگر نه، «انصراف» را بزن و تیک تبدیل واحد پول را عوض کن.')) return;
      if (!stillOpen() || _financeImportBusy.has(scope)) return;
    }
    _financeImportBusy.add(scope);
    totals();
    try {
      if (fileTabs.includes(tab)) {
        if (!isTabDataReady(tab)) return;
        const st = tabState[tab];
        const latest = tab === 'expenses'
          ? _financeImportExpenseRows(st.matrix, st.columns, isRial(), _db.expenses || [])
          : tab === 'income'
            ? _financeImportIncomeRows(st.matrix, st.columns, isRial(), _db.payments || [], _db.students || [])
            : tab === 'cheques'
              ? _financeImportChequeRows(st.matrix, st.columns, isRial(), directionOf, _db.payments || [], _db.expenses || [], _db.students || [])
              : _financeImportBalanceRows(st.matrix, st.columns, isRial(), get('[data-balance-role]')?.value || 'client',
                _db.students || [], _db.packages || [], _db.wallet_tx || [], _db.purchases || []);
        if (currentSelection.chosen.some(item => !item.duplicate && latest[item.index]?.duplicate)) {
          rebuildRows(tab);
          status('ردیف تکراری تازه پیدا شد. انتخاب‌ها را دوباره بررسی کنید.');
          return;
        }
      }
      // ردیف دوره قفل را سرور نمی‌پذیرد؛ پیش از ثبت گفته می‌شود تا نیمی از فایل ثبت نشده نماند.
      const lockedRows = window._financeLockDate?.() ? ['payments', 'expenses', 'packages', 'purchases']
        .flatMap(key => (key === 'packages' ? (records.openings || []).map(op => ({ start_date: op.date_jalali || op.date })) : records[key] || [])
          .filter(row => financeEditLocked(key, null, row, financeDateKey(_financeLockDate())))) : [];
      if (lockedRows.length) {
        status(`${fa(lockedRows.length)} ردیف انتخاب‌شده در دوره مالی قفل‌شده (تا ${_financeLockDay()}) است. تیکشان را بردارید یا اول قفل را باز کنید.`);
        return;
      }
      const batchId = crypto.randomUUID();
      window._avoidFullDocumentSync = true;
      window._forceNextSync = false;
      // شماره و صف یکجا ساخته می‌شود تا ورود هزاران ردیف صفحه را قفل نکند.
      const allocators = {}, pending = {};
      const ids = _financeImportCommit(_db, records, accountId, batchId, _mainCurrency(),
        c => (allocators[c] ||= _idAllocator(c))(), (c, row) => { (pending[c] ||= new Set()).add(row); });
      Object.entries(pending).forEach(([c, rows]) => _enqueueDurableBusinessDeltas(c, [...rows]));
      if ((tab === 'balances' || tab === 'cheques') && typeof _reconcileStudentPaymentReminders === 'function') {
        for (const pkgId of (ids.packages || [])) {
          const p = (_db.packages || []).find(x => x.id === pkgId);
          if (p) _reconcileStudentPaymentReminders(p.student_id);
        }
      }
      _financeImportSessionBatch(scope, { batchId, ids });
      _save(true, { urgent: true });
      closeModal();
      showToast('ورود مالی ثبت شد', 'success');
      if (fromWizard) return openMigrationWizardModal();
      renderPage();
    } finally {
      _financeImportBusy.delete(scope);
      if (stillOpen()) totals();
    }
  }

  root.addEventListener('click', event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (['expenses', 'monthly', 'income', 'cheques', 'balances'].includes(action)) switchTab(action);
    if (action === 'template-expenses') _downloadFinanceExpenseTemplate();
    if (action === 'template-income') _downloadFinanceIncomeTemplate();
    if (action === 'template-cheques') _downloadFinanceChequeTemplate();
    if (action === 'template-balances') _downloadFinanceBalanceTemplate();
    if (action === 'save') saveImport();
    if ((action === 'all' || action === 'none') && fileTabs.includes(tab)) {
      const st = tabState[tab];
      for (const item of selectionFor(tab)?.visible || []) {
        if (action === 'all' && item.valid && !item.duplicate) st.selected.add(item.index);
        else st.selected.delete(item.index);
      }
      previewFor(tab);
    }
  });
  root.addEventListener('input', ({ target }) => {
    if (target.matches('[data-month]')) values[Number(target.dataset.month)][Number(target.dataset.col)] = target.value;
    if (target.matches('[data-handed]')) {
      handedTexts.set(Number(target.dataset.handed), target.value);
      totals();
      return;
    }
    if (target.matches('[data-from],[data-to]')) {
      const key = target.dataset.from || target.dataset.to;
      if (fileTabs.includes(key)) previewFor(key);
    } else if (target.matches('[data-month],[data-year]')) totals();
  });
  root.addEventListener('paste', event => {
    if (tab !== 'monthly' || !event.target.matches('[data-month]')) return;
    const text = event.clipboardData.getData('text');
    if (!text.includes('\t')) return;
    event.preventDefault();
    fillMonthly(text.trim().split(/\r?\n/).map(line => line.split('\t')));
  });
  root.addEventListener('change', async ({ target }) => {
    if (target.dataset.file) {
      const file = target.files[0];
      if (!file) return;
      const mode = target.dataset.file;
      const request = ++fileRequests[mode];
      loadingFiles.add(mode);
      totals();
      try {
        if (file.size > TP_MAX_ATTACHMENT_BYTES) throw new Error('حداکثر حجم فایل ۱۰ مگابایت است.');
        const loaded = await _financeImportWorkbook(file);
        if (!stillOpen() || request !== fileRequests[mode]) return;
        if (!loaded[0]?.matrix.length) throw new Error('فایل ردیفی برای ورود ندارد.');
        if (mode === 'monthly') fillMonthly(loaded[0].matrix);
        else {
          const st = tabState[mode];
          st.sheets = loaded;
          const bestSheet = Math.max(0, loaded.findIndex(sheet => headerRowOf(mode, sheet.matrix) >= 0));
          get('[data-sheet="' + mode + '"]').replaceChildren(...st.sheets.map((sheet, i) => new Option(sheet.name, i)));
          get('[data-sheet-label="' + mode + '"]').hidden = st.sheets.length < 2;
          get('[data-sheet="' + mode + '"]').value = String(bestSheet);
          get('[data-controls="' + mode + '"]').hidden = false;
          status('');
          st.fileName = file.name;
          if (!rialPicked && fromWizard && window._tpMigMoney && _mainCurrency() === 'تومان') get('[data-rial]').checked = window._tpMigMoney === 'rial';
          readSheet(mode, true);
        }
      } catch (error) {
        if (stillOpen() && request === fileRequests[mode]) status('خواندن فایل انجام نشد. ' + error.message);
      } finally {
        if (stillOpen() && request === fileRequests[mode]) {
          target.value = '';
          const label = get('[data-file-name="' + mode + '"]');
          if (label) label.textContent = file.name;
          loadingFiles.delete(mode);
          totals();
        }
      }
    } else if (target.matches('[data-field]')) {
      const key = target.dataset.mapTab;
      if (tabState[key]) {
        tabState[key].columns[target.dataset.field] = Number(target.value);
        rebuildRows(key);
      }
    } else if (target.matches('[data-sheet],[data-header]')) {
      const key = target.dataset.sheet || target.dataset.header;
      if (tabState[key]) readSheet(key, !!target.dataset.sheet);
    } else if (target.matches('[data-row-dir]')) {
      // چک‌های دیگرِ همان شخص که هنوز نوع ندارند هم پر می‌شوند؛ نوعی که انتخاب شده عوض نمی‌شود.
      const index = Number(target.dataset.rowDir);
      const party = _financeImportNameKey(tabState.cheques.rows.find(item => item.index === index)?.row.party);
      const same = !party ? [] : tabState.cheques.rows.filter(({ index: other, row, valid }) =>
        other !== index && valid && !row.direction && _financeImportNameKey(row.party) === party);
      for (const other of [index, ...same.map(item => item.index)]) rowDirections.set(other, target.value);
      rebuildRows('cheques');
      get('[data-row-dir="' + index + '"]')?.focus({ preventScroll: true });
      status(same.length ? fa(same.length) + ' چک دیگرِ همین شخص هم ' + (target.value === 'out' ? 'پرداختی' : 'دریافتی') + ' شد. اگر یکی فرق دارد، همان را عوض کن.' : '');
    } else if (target.matches('[data-cheque-dir]')) {
      if (tabState.cheques.matrix.length) rebuildRows('cheques');
    } else if (target.matches('[data-cheque-offset],[data-handed-offset]')) {
      totals();
    } else if (target.matches('[data-balance-role]')) {
      if (tabState.balances.matrix.length) rebuildRows('balances');
    } else if (target.matches('[data-balance-filter]')) {
      previewFor('balances');
    } else if (target.matches('[data-rial]')) {
      rialPicked = true;
      if (fromWizard) window._tpMigMoney = target.checked ? 'rial' : 'toman';
      for (const key of fileTabs) {
        if (tabState[key].matrix.length) rebuildRows(key);
      }
      totals();
    } else if (target.matches('[data-index]')) {
      const key = target.dataset.tabIdx;
      const st = tabState[key];
      if (st) {
        const index = Number(target.dataset.index);
        if (target.checked) st.selected.add(index);
        else st.selected.delete(index);
        totals();
      }
    } else if (target.matches('[data-safe],[data-account]')) {
      get('[data-account-label]').hidden = tab === 'cheques' || tab === 'balances' || get('[data-safe]').checked;
      totals();
    }
  });
  if (!canHandOver) root.querySelectorAll('[data-handed-col],[data-handed-hint]').forEach(el => el.remove());
  refreshSuppliers();
  switchTab(tab);
  try {
    await Promise.all([
      _ensureCompleteBusinessParts(['expenses', 'payments', 'students', 'reminders', 'packages', 'purchases', 'wallet_tx']),
      _ensureDocumentParts(['financial_accounts']),
    ]);
    if (stillOpen()) {
      dataReady.expenses = !_sbSession?.token || _paginatedCollectionFullyLoaded('expenses');
      dataReady.payments = !_sbSession?.token || _paginatedCollectionFullyLoaded('payments');
      dataReady.balances = !_sbSession?.token || (_paginatedCollectionFullyLoaded('students') && _paginatedCollectionFullyLoaded('packages'));
      refreshAccounts();
      refreshSuppliers();
      for (const key of fileTabs) {
        if (tabState[key].matrix.length) rebuildRows(key);
      }
      if (!isTabDataReady(tab)) status('فهرست کامل داده‌های مالی در دسترس نیست. پس از همگام‌سازی دوباره تلاش کنید.');
      totals();
    }
  } catch {
    if (stillOpen()) status('دریافت داده مالی انجام نشد. پیش از ورود داده‌ها دوباره تلاش کنید.');
  }
}
