

// ── Todo forms (فرم کار): manager, editor, fields in the todo modal ─────────
const _TODO_FORM_PRESET_SHINION = [
  { label: 'لوکیشن', type: 'location', required: true },
  { label: 'نام و نام خانوادگی', type: 'text', required: true },
  { label: 'شماره اتاق', type: 'text', required: true },
  { label: 'تعداد', type: 'number', required: true },
  { label: 'شماره تماس', type: 'phone', required: true },
];

function _todoFormNewFieldId() {
  return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function _todoFormsCanManage() {
  return !(typeof _isTeamGuest === 'function' && _isTeamGuest());
}

// Where to go back after the manager (the new-todo modal keeps its draft).
function _todoFormRememberDraft() {
  const val = id => document.getElementById(id)?.value || '';
  if (!document.getElementById('todo-title')) { window._todoFormReturnDraft = null; return; }
  const read = _todoFormReadDom();
  window._todoFormReturnDraft = {
    title: val('todo-title'), note: val('todo-note'), date: val('todo-date'), time: val('todo-time'),
    formId: val('todo-form-select'), values: read.values, extra: read.extra,
  };
}

function _todoFormBackToTodo() {
  const d = window._todoFormReturnDraft;
  window._todoFormReturnDraft = null;
  if (!d) { closeModal(); return; }
  openAddTodo(d.date || undefined);
  const set = (id, v) => { const el = document.getElementById(id); if (el && v) el.value = v; };
  set('todo-title', d.title); set('todo-note', d.note); set('todo-time', d.time);
  const draft = window._todoFormDraft;
  const sel = document.getElementById('todo-form-select');
  if (draft) {
    // the form chosen before (if it still exists), otherwise the default
    if (d.formId && d.formId !== '__own' && _todoFormById(d.formId)) {
      draft.form = _todoFormSnapshot(_todoFormById(d.formId));
      if (sel) sel.value = String(d.formId);
    } else if (d.formId === '' && sel && sel.querySelector('option[value=""]')) {
      draft.form = null;
      sel.value = '';
    }
    draft.values = { ...(draft.values || {}), ...(d.values || {}) };
    draft.extra = d.extra || [];
    _todoFormRenderFields();
  }
  try { _updateTodoEndPreview(); } catch (e) {}
}

function _openTodoFormsManager(fromTodo) {
  if (!_todoFormsCanManage()) { showToast('فرم‌ها را فقط صاحب حساب می‌تواند تعریف کند', 'error'); return; }
  // true: opened from the new-todo modal (come back to it); false: from
  // settings; undefined: back from the form editor (keep what we had)
  if (fromTodo === true) _todoFormRememberDraft();
  else if (fromTodo === false) window._todoFormReturnDraft = null;
  const cfg = _todoFormsCfg();
  const forms = _todoForms();
  const rows = forms.map(f => {
    const req = (f.fields || []).filter(x => x.required).length;
    const isDefault = String(cfg.default_id) === String(f.id);
    return `<div style="display:flex;align-items:center;gap:8px;padding:10px 12px;background:var(--bg3);border:1px solid var(--border);border-radius:10px;margin-bottom:8px">
      <div style="flex:1;min-width:0">
        <div style="font-weight:800;color:var(--text);font-size:13px">${escapeHtml(f.name || 'بدون نام')} ${isDefault ? '<span style="font-size:10px;padding:1px 7px;border-radius:5px;background:rgba(124,106,247,.15);color:var(--accent2)">پیش‌فرض</span>' : ''}</div>
        <div style="font-size:11px;color:var(--text3);margin-top:3px">${fa((f.fields || []).length)} فیلد${req ? ` · ${fa(req)} الزامی` : ''}</div>
      </div>
      <button class="btn btn-ghost" style="padding:6px 10px" onclick="_openTodoFormEditor(${Number(f.id)})">ویرایش</button>
      <button class="btn btn-ghost" style="padding:6px 10px;color:var(--red)" onclick="_deleteTodoForm(${Number(f.id)})">حذف</button>
    </div>`;
  }).join('');
  const back = window._todoFormReturnDraft
    ? [{ label: 'بازگشت به کار جدید', cls: 'btn-primary', action: '_todoFormBackToTodo()' }]
    : [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }];
  openModal('📝 فرم‌های کار', `
    <div id="todo-forms-manager">
      <div style="font-size:12px;color:var(--text2);line-height:1.9;margin-bottom:12px">
        برای کارهایی که هر بار اطلاعات مشخصی لازم دارند فرم بساز. موقع ساخت کار فرم را انتخاب کن و فیلدها را پر کن.
        اگر فیلدهای <b>الزامی</b> تا یک روز قبل از تاریخ کار پر نشده باشند، کار با برچسب «⚠️ اطلاعات ناقص» نشان داده می‌شود و شب قبل (ساعت ۲۰) نوتیفیکیشن می‌آید.
      </div>
      ${rows || '<div style="font-size:12px;color:var(--text3);padding:14px;text-align:center;border:1px dashed var(--border2);border-radius:10px;margin-bottom:10px">هنوز فرمی نساخته‌ای.</div>'}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
        <button class="btn btn-primary" onclick="_openTodoFormEditor(0)">+ فرم جدید</button>
        ${forms.length ? '' : '<button class="btn btn-ghost" onclick="_openTodoFormEditor(-1)">شروع با نمونهٔ «اطلاعات مشتری»</button>'}
      </div>
    </div>
  `, back);
}

function _todoFormFieldRowHtml(f) {
  const field = f || { id: _todoFormNewFieldId(), label: '', type: 'text', required: false, options: [] };
  const typeOpts = Object.keys(TODO_FORM_TYPES).map(k => `<option value="${k}" ${field.type === k ? 'selected' : ''}>${TODO_FORM_TYPES[k]}</option>`).join('');
  return `<div class="tpf-row" data-field-id="${escapeHtml(field.id)}" style="border:1px solid var(--border);border-radius:10px;padding:8px;margin-bottom:8px;background:var(--bg3)">
    <div style="display:flex;gap:6px;align-items:center">
      <input class="form-input tpf-label" placeholder="نام فیلد (مثلاً شماره اتاق)" value="${escapeHtml(field.label || '')}" style="flex:2;min-width:0">
      <select class="form-input tpf-type" style="flex:1;min-width:0" onchange="_todoFormTypeChanged(this)">${typeOpts}</select>
    </div>
    <div style="display:flex;gap:8px;align-items:center;margin-top:6px;flex-wrap:wrap">
      <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--text2);cursor:pointer"><input type="checkbox" class="tpf-required" ${field.required ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--accent)"> الزامی</label>
      <input class="form-input tpf-options" placeholder="گزینه‌ها با ویرگول: عروس، مادر عروس" value="${escapeHtml((field.options || []).join('، '))}" style="flex:1;min-width:160px;${field.type === 'select' ? '' : 'display:none'}">
      <span style="margin-right:auto;display:flex;gap:4px">
        <button type="button" class="btn btn-ghost" style="padding:4px 8px" onclick="_todoFormMoveRow(this,-1)" title="بالا">▲</button>
        <button type="button" class="btn btn-ghost" style="padding:4px 8px" onclick="_todoFormMoveRow(this,1)" title="پایین">▼</button>
        <button type="button" class="btn btn-ghost" style="padding:4px 8px;color:var(--red)" onclick="_todoFormRemoveRow(this)" title="حذف فیلد">✕</button>
      </span>
    </div>
  </div>`;
}

function _todoFormTypeChanged(sel) {
  const row = sel && sel.closest('.tpf-row');
  const opts = row && row.querySelector('.tpf-options');
  if (opts) opts.style.display = sel.value === 'select' ? '' : 'none';
}

function _todoFormMoveRow(btn, dir) {
  const row = btn && btn.closest('.tpf-row');
  if (!row) return;
  if (dir < 0 && row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling);
  if (dir > 0 && row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row);
}

function _todoFormRemoveRow(btn) {
  const row = btn && btn.closest('.tpf-row');
  if (row) row.remove();
}

function _todoFormAddFieldRow() {
  const list = document.getElementById('tpf-fields');
  if (!list) return;
  list.insertAdjacentHTML('beforeend', _todoFormFieldRowHtml(null));
  const rows = list.querySelectorAll('.tpf-row');
  rows[rows.length - 1]?.querySelector('.tpf-label')?.focus();
}

// id > 0: edit, 0: new empty form, -1: new form from the customer-info preset
function _openTodoFormEditor(id) {
  if (!_todoFormsCanManage()) return;
  const cfg = _todoFormsCfg();
  const form = id > 0 ? _todoFormById(id) : null;
  const preset = id === -1 ? _TODO_FORM_PRESET_SHINION.map(f => ({ ...f, id: _todoFormNewFieldId(), options: [] })) : null;
  const fields = form ? form.fields : (preset || [{ id: _todoFormNewFieldId(), label: '', type: 'text', required: true, options: [] }]);
  const name = form ? form.name : (preset ? 'اطلاعات مشتری' : '');
  const isDefault = form ? String(cfg.default_id) === String(form.id) : !_todoForms().length;
  openModal(form ? '✏️ ویرایش فرم' : '📝 فرم جدید', `
    <input type="hidden" id="tpf-id" value="${form ? Number(form.id) : 0}">
    <div class="form-group full">
      <label class="form-label">نام فرم *</label>
      <input class="form-input" id="tpf-name" value="${escapeHtml(name)}" placeholder="مثلاً: شینیون عروس">
    </div>
    <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text2);cursor:pointer;margin-bottom:12px"><input type="checkbox" id="tpf-default" ${isDefault ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--accent)"> فرم پیش‌فرض (در کار جدید خودکار انتخاب شود)</label>
    <label class="form-label">فیلدها</label>
    <div id="tpf-fields">${fields.map(_todoFormFieldRowHtml).join('')}</div>
    <button type="button" class="btn btn-ghost" onclick="_todoFormAddFieldRow()">+ فیلد</button>
  `, [
    { label: 'ذخیره فرم', cls: 'btn-primary', action: 'saveTodoFormEditor()' },
    { label: 'انصراف', cls: 'btn-ghost', action: '_openTodoFormsManager()' },
  ]);
}

function saveTodoFormEditor() {
  const cfg = _todoFormsCfg();
  const id = Number(document.getElementById('tpf-id')?.value || 0);
  const name = String(document.getElementById('tpf-name')?.value || '').trim();
  if (!name) { showToast('نام فرم را وارد کن', 'error'); return; }
  const fields = [...document.querySelectorAll('#tpf-fields .tpf-row')].map(row => ({
    id: row.getAttribute('data-field-id') || _todoFormNewFieldId(),
    label: String(row.querySelector('.tpf-label')?.value || '').trim(),
    type: row.querySelector('.tpf-type')?.value || 'text',
    required: !!row.querySelector('.tpf-required')?.checked,
    options: String(row.querySelector('.tpf-options')?.value || '').split(/[,،\n]/).map(s => s.trim()).filter(Boolean),
  })).filter(f => f.label);
  if (!fields.length) { showToast('حداقل یک فیلد با نام اضافه کن', 'error'); return; }
  const bad = fields.find(f => f.type === 'select' && !f.options.length);
  if (bad) { showToast(`برای «${bad.label}» گزینه‌های لیست را وارد کن`, 'error'); return; }
  const dup = _todoForms().find(f => f.name.trim() === name && Number(f.id) !== id);
  if (dup) { showToast('فرمی با همین نام وجود دارد', 'error'); return; }
  let form = id > 0 ? cfg.forms.find(f => Number(f.id) === id) : null;
  if (form) {
    form.name = name;
    form.fields = fields;
    form.updated_at = new Date().toISOString();
  } else {
    form = { id: cfg.next_id++, name, fields, created_at: new Date().toISOString() };
    cfg.forms.push(form);
  }
  if (document.getElementById('tpf-default')?.checked) cfg.default_id = form.id;
  else if (String(cfg.default_id) === String(form.id)) cfg.default_id = null;
  _save();
  showToast('فرم ذخیره شد ✓', 'success');
  _openTodoFormsManager();
}

async function _deleteTodoForm(id) {
  const cfg = _todoFormsCfg();
  const form = _todoFormById(id);
  if (!form) return;
  if (!await tpConfirm(`فرم «${form.name}» حذف شود؟ کارهایی که قبلاً با این فرم ساخته شده‌اند اطلاعاتشان را نگه می‌دارند.`)) return;
  cfg.forms = cfg.forms.filter(f => Number(f.id) !== Number(id));
  if (String(cfg.default_id) === String(id)) cfg.default_id = null;
  _save();
  showToast('فرم حذف شد', '');
  _openTodoFormsManager();
}

// ── fields inside the new / edit todo modal ─────────────────────────────────
// window._todoFormDraft = { form (snapshot or null), values, extra }

function _todoFormBlockHtml(t) {
  const forms = _todoForms();
  const cfg = _todoFormsCfg();
  const own = t && t.form ? t.form : null;
  let current = own;
  if (!t) current = _todoFormSnapshot(_todoFormById(cfg.default_id));
  window._todoFormDraft = {
    form: current ? JSON.parse(JSON.stringify(current)) : null,
    values: { ...(t?.form_values || {}) },
    extra: Array.isArray(t?.form_extra) ? t.form_extra.map(x => ({ label: x.label || '', value: x.value || '' })) : [],
  };
  if (!forms.length && !own) {
    if (!_todoFormsCanManage()) return '';
    return `<div class="form-group full" style="margin-top:-4px">
      <button type="button" class="btn btn-ghost" style="font-size:11px;padding:4px 10px" onclick="_openTodoFormsManager(${t ? 'false' : 'true'})">📝 برای کارها فرم بساز (مثلاً اطلاعات مشتری)</button>
    </div>`;
  }
  const curId = current ? String(current.id) : '';
  const listed = forms.some(f => String(f.id) === curId);
  const options = [`<option value="">بدون فرم</option>`]
    .concat(own && !listed ? [`<option value="__own" selected>${escapeHtml(own.name || 'فرم این کار')}</option>`] : [])
    .concat(forms.map(f => `<option value="${Number(f.id)}" ${listed && String(f.id) === curId ? 'selected' : ''}>${escapeHtml(f.name)}</option>`))
    .join('');
  const manageBtn = _todoFormsCanManage() && !t
    ? `<button type="button" onclick="_openTodoFormsManager(true)" style="margin-right:auto;font-size:10px;padding:2px 8px;border-radius:5px;border:1px solid var(--border2);background:var(--bg3);color:var(--text2);cursor:pointer;font-family:var(--font)">مدیریت فرم‌ها</button>`
    : '';
  return `<div class="form-group full" id="todo-form-block" style="border:1px solid rgba(124,106,247,.28);border-radius:10px;padding:10px;background:rgba(124,106,247,.045)">
    <label class="form-label" style="display:flex;align-items:center;gap:6px">📝 فرم کار ${manageBtn}</label>
    <select class="form-input" id="todo-form-select" onchange="_onTodoFormSelect(this.value)">${options}</select>
    <div id="todo-form-fields" style="margin-top:8px">${_todoFormFieldsHtml()}</div>
  </div>`;
}

function _todoFormInputHtml(f, value) {
  const id = 'todo-ff-' + f.id;
  const common = `class="form-input todo-ff" id="${escapeHtml(id)}" data-ff="${escapeHtml(f.id)}"`;
  const v = escapeHtml(value || '');
  if (f.type === 'textarea') return `<textarea ${common} rows="2">${v}</textarea>`;
  if (f.type === 'number') return `<input ${common} type="text" inputmode="numeric" value="${v}" style="direction:ltr;text-align:right">`;
  if (f.type === 'phone') return `<input ${common} type="tel" inputmode="tel" value="${v}" placeholder="۰۹۱۲..." style="direction:ltr;text-align:right">`;
  if (f.type === 'location') return `<input ${common} type="text" value="${v}" placeholder="آدرس، نام تالار یا لینک نقشه">`;
  if (f.type === 'select') {
    const opts = (f.options || []);
    const extraOpt = value && !opts.includes(value) ? [value] : [];
    return `<select ${common}><option value="">— انتخاب کن —</option>${extraOpt.concat(opts).map(o => `<option value="${escapeHtml(o)}" ${o === value ? 'selected' : ''}>${escapeHtml(o)}</option>`).join('')}</select>`;
  }
  return `<input ${common} type="text" value="${v}">`;
}

function _todoFormExtraRowHtml(x) {
  return `<div class="todo-ff-extra-row" style="display:flex;gap:6px;align-items:center;margin-bottom:6px">
    <input class="form-input todo-ff-extra-label" placeholder="عنوان (مثلاً رنگ مو)" value="${escapeHtml(x?.label || '')}" style="flex:1;min-width:0">
    <input class="form-input todo-ff-extra-value" placeholder="مقدار" value="${escapeHtml(x?.value || '')}" style="flex:1.4;min-width:0">
    <button type="button" class="btn btn-ghost" style="padding:4px 8px;color:var(--red)" onclick="_todoFormRemoveExtra(this)" title="حذف">✕</button>
  </div>`;
}

function _todoFormFieldsHtml() {
  const d = window._todoFormDraft;
  if (!d || !d.form) return '';
  const fields = (d.form.fields || []).map(f => `<div class="form-group" style="margin-bottom:8px">
      <label class="form-label" for="${escapeHtml('todo-ff-' + f.id)}">${escapeHtml(f.label)}${f.required ? ' <span style="color:var(--amber)">*</span>' : ''}</label>
      ${_todoFormInputHtml(f, d.values?.[f.id] || '')}
    </div>`).join('');
  return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:0 10px">${fields}</div>
    <div id="todo-ff-extras">${(d.extra || []).map(_todoFormExtraRowHtml).join('')}</div>
    <button type="button" class="btn btn-ghost" style="font-size:11px;padding:4px 10px" onclick="_todoFormAddExtra()">+ آیتم دیگر</button>
    ${d.form.fields.some(f => f.required) ? '<div style="font-size:10px;color:var(--text3);margin-top:6px">موارد ستاره‌دار اگر تا یک روز قبل پر نشوند، هشدار «اطلاعات ناقص» نشان داده می‌شود. ذخیره بدون آن‌ها هم ممکن است.</div>' : ''}`;
}

function _todoFormRenderFields() {
  const box = document.getElementById('todo-form-fields');
  if (box) box.innerHTML = _todoFormFieldsHtml();
}

function _todoFormReadDom() {
  const values = {};
  document.querySelectorAll('#todo-form-fields .todo-ff').forEach(el => {
    values[el.getAttribute('data-ff')] = String(el.value || '').trim();
  });
  const extra = [...document.querySelectorAll('#todo-form-fields .todo-ff-extra-row')].map(row => ({
    label: String(row.querySelector('.todo-ff-extra-label')?.value || '').trim(),
    value: String(row.querySelector('.todo-ff-extra-value')?.value || '').trim(),
  })).filter(x => x.label || x.value);
  return { values, extra };
}

function _onTodoFormSelect(value) {
  const d = window._todoFormDraft || (window._todoFormDraft = { form: null, values: {}, extra: [] });
  const read = _todoFormReadDom();
  d.values = { ...(d.values || {}), ...read.values }; // keep values of fields with the same id
  d.extra = read.extra;
  if (value === '__own') return;
  d.form = value ? _todoFormSnapshot(_todoFormById(value)) : null;
  _todoFormRenderFields();
}

function _todoFormAddExtra() {
  const box = document.getElementById('todo-ff-extras');
  if (!box) return;
  box.insertAdjacentHTML('beforeend', _todoFormExtraRowHtml(null));
  const rows = box.querySelectorAll('.todo-ff-extra-row');
  rows[rows.length - 1]?.querySelector('.todo-ff-extra-label')?.focus();
}

function _todoFormRemoveExtra(btn) {
  const row = btn && btn.closest('.todo-ff-extra-row');
  if (row) row.remove();
}

// What the modal holds now: { form, form_values, form_extra } (form may be null).
function _todoFormCollect() {
  const d = window._todoFormDraft;
  if (!d || !document.getElementById('todo-form-block')) return null;
  if (!d.form) return { form: null, form_values: {}, form_extra: [] };
  const read = _todoFormReadDom();
  const ids = new Set(d.form.fields.map(f => String(f.id)));
  const values = {};
  Object.keys(read.values).forEach(k => { if (ids.has(k) && read.values[k]) values[k] = read.values[k]; });
  return { form: d.form, form_values: values, form_extra: read.extra };
}

function _todoFormApply(t, collected) {
  if (!t || !collected) return;
  if (!collected.form) {
    delete t.form; delete t.form_values; delete t.form_extra;
    return;
  }
  t.form = collected.form;
  t.form_values = collected.form_values;
  t.form_extra = collected.form_extra;
}
