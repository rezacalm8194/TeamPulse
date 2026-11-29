
// ── Todo forms (فرم کار): data helpers ───────────────────────────────────────
// Form templates live in the scalar `_db.todo_forms_cfg` (always loaded). Each
// todo keeps its own copy of the form's fields (`t.form`), so editing or
// deleting a template never changes existing todos, and the server can see
// which required fields are still empty without the template.
const TODO_FORM_TYPES = {
  text: 'متن کوتاه',
  textarea: 'متن چندخطی',
  number: 'عدد',
  phone: 'شماره تماس',
  location: 'لوکیشن / آدرس',
  select: 'انتخاب از لیست',
};

function _todoFormsCfg() {
  const cur = _db && _db.todo_forms_cfg;
  if (!cur || typeof cur !== 'object' || Array.isArray(cur)) {
    _db.todo_forms_cfg = { forms: [], default_id: null, next_id: 1 };
  }
  const cfg = _db.todo_forms_cfg;
  if (!Array.isArray(cfg.forms)) cfg.forms = [];
  if (!(Number(cfg.next_id) > 0)) cfg.next_id = cfg.forms.reduce((m, f) => Math.max(m, Number(f?.id) || 0), 0) + 1;
  return cfg;
}

function _todoForms() {
  return _todoFormsCfg().forms.filter(f => f && Array.isArray(f.fields));
}

function _todoFormById(id) {
  if (id == null || id === '') return null;
  return _todoForms().find(f => String(f.id) === String(id)) || null;
}

function _todoFormSnapshot(form) {
  if (!form) return null;
  return {
    id: form.id,
    name: String(form.name || ''),
    fields: (form.fields || []).filter(f => f && String(f.label || '').trim()).map(f => ({
      id: String(f.id),
      label: String(f.label || '').trim(),
      type: TODO_FORM_TYPES[f.type] ? f.type : 'text',
      required: !!f.required,
      options: Array.isArray(f.options) ? f.options.map(o => String(o).trim()).filter(Boolean) : [],
    })),
  };
}

function _todoFormValue(t, fieldId) {
  const v = t && t.form_values ? t.form_values[fieldId] : '';
  return v == null ? '' : String(v);
}

// Labels of required fields that are still empty.
function _todoFormMissing(t) {
  if (!t || !t.form || !Array.isArray(t.form.fields)) return [];
  return t.form.fields
    .filter(f => f && f.required && !_todoFormValue(t, f.id).trim())
    .map(f => String(f.label || ''));
}

// Warn from the day before the task until it is done (today and overdue too).
function _todoFormNeedsWarning(t, todayKey = _jalaliToday()) {
  if (!t || t.done || t.archived || t._snapshot) return false;
  if (!_todoFormMissing(t).length) return false;
  const key = _jalaliKey(_todoScheduledDate(t) || '');
  if (!key) return false;
  const [jy, jm, jd] = _jalaliParse(_todayJalaliStr());
  const tomorrowKey = _jalaliKey(_formatJalali(..._addDays(jy, jm, jd, 1)));
  return key <= tomorrowKey;
}

function _todoFormBadgeHtml(t) {
  if (!_todoFormNeedsWarning(t)) return '';
  const missing = _todoFormMissing(t);
  const shown = missing.slice(0, 2).join('، ');
  const more = missing.length > 2 ? ` و ${fa(missing.length - 2)} مورد دیگر` : '';
  return `<span class="todo-form-warn" title="${escapeHtml('اطلاعات وارد نشده: ' + missing.join('، '))}" style="font-size:9px;padding:1px 7px;border-radius:4px;background:rgba(245,158,11,.16);color:var(--amber);font-weight:800;white-space:nowrap">⚠️ اطلاعات ناقص: ${escapeHtml(shown)}${more}</span>`;
}

// "label: value" lines of a todo's form (filled fields + extra items).
function _todoFormLines(t) {
  const lines = [];
  if (t && t.form && Array.isArray(t.form.fields)) {
    t.form.fields.forEach(f => {
      const v = _todoFormValue(t, f.id).trim();
      if (v) lines.push(`${f.label}: ${v}`);
    });
  }
  (Array.isArray(t?.form_extra) ? t.form_extra : []).forEach(x => {
    const label = String(x?.label || '').trim();
    const value = String(x?.value || '').trim();
    if (label || value) lines.push(label ? `${label}: ${value}` : value);
  });
  return lines;
}

function _todoFormLocation(t) {
  if (!t || !t.form || !Array.isArray(t.form.fields)) return '';
  const f = t.form.fields.find(x => x.type === 'location' && _todoFormValue(t, x.id).trim());
  return f ? _todoFormValue(t, f.id).trim() : '';
}

function _todoFormSummaryText(t, max = 3) {
  return _todoFormLines(t).slice(0, max).join(' · ');
}

function _todoFormDigits(value) {
  return String(value || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
}

function _todoFormTelHref(value) {
  const digits = _todoFormDigits(value).replace(/[^\d+]/g, '');
  return digits ? 'tel:' + digits : '';
}

function _todoFormMapHref(value) {
  const v = String(value || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(_todoFormDigits(v));
}

// Read-only list (details view): phone and location become links.
function _todoFormViewHtml(t) {
  if (!t || (!t.form && !(t.form_extra || []).length)) return '';
  const rows = [];
  (t.form?.fields || []).forEach(f => {
    const v = _todoFormValue(t, f.id).trim();
    let shown = v ? escapeHtml(v) : '<span style="color:var(--amber)">— وارد نشده</span>';
    if (v && f.type === 'phone') shown = `<a href="${escapeHtml(_todoFormTelHref(v))}" dir="ltr" style="color:var(--accent2)">📞 ${escapeHtml(v)}</a>`;
    if (v && f.type === 'location') shown = `<a href="${escapeHtml(_todoFormMapHref(v))}" target="_blank" rel="noopener" style="color:var(--accent2)">📍 ${escapeHtml(v)}</a>`;
    rows.push(`<div style="display:flex;gap:8px;justify-content:space-between;border-bottom:1px dashed var(--border);padding:4px 0"><span style="color:var(--text3)">${escapeHtml(f.label)}${f.required ? ' *' : ''}</span><span style="color:var(--text);text-align:left">${shown}</span></div>`);
  });
  (t.form_extra || []).forEach(x => {
    if (!String(x?.label || '').trim() && !String(x?.value || '').trim()) return;
    rows.push(`<div style="display:flex;gap:8px;justify-content:space-between;border-bottom:1px dashed var(--border);padding:4px 0"><span style="color:var(--text3)">${escapeHtml(x.label || '')}</span><span style="color:var(--text);text-align:left">${escapeHtml(x.value || '')}</span></div>`);
  });
  if (!rows.length) return '';
  return `<details open style="border:1px solid rgba(124,106,247,.25);border-radius:10px;padding:9px;background:rgba(124,106,247,.04)"><summary style="cursor:pointer;font-weight:800;color:var(--text)">📝 ${escapeHtml(t.form?.name || 'اطلاعات کار')}</summary><div style="margin-top:7px;font-size:12px">${rows.join('')}</div></details>`;
}
