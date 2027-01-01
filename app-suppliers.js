// TeamPulse deferred UI — Supply & Services (تأمین و خدمات): catalog, suppliers, buys, payments & debts.
// Loaded when the suppliers page opens.

var _suppliersTab = 'catalog';
var _suppliersCatalogFilter = 'all';
var _suppliersCatalogSort = 'top_sales';
var _suppliersCatalogCategory = '';
var _supCatAddOpen = false;
var _supCatToolsBound = false;
var _supCatSelectedIds = new Set();
window._suppliersBuysHistoryView = window._suppliersBuysHistoryView || { range: 'all' };
var _suppliersCategoryFilter = '';
var _suppliersArchiveView = false;
var _suppliersListRenderKey = '';
var _suppliersListShown = {
  catalog: 40,
  buys: typeof PAYMENTS_LIST_CHUNK === 'number' ? PAYMENTS_LIST_CHUNK : 12,
  payments: typeof PAYMENTS_LIST_CHUNK === 'number' ? PAYMENTS_LIST_CHUNK : 12,
  suppliers: typeof STUDENT_LIST_CHUNK === 'number' ? STUDENT_LIST_CHUNK : 20,
  debts: typeof STUDENT_LIST_CHUNK === 'number' ? STUDENT_LIST_CHUNK : 20,
};

function _suppliersModuleOn() {
  return typeof _moduleEnabled !== 'function' || _moduleEnabled('suppliers');
}

function _suppliersSeeMoney() {
  return typeof _teamCanSeeFinanceAmounts !== 'function' || _teamCanSeeFinanceAmounts();
}

function currentSuppliersSearch() {
  const cur = document.querySelector('#content .income-inline-search input') ||
    document.querySelector('#topbar-actions .table-search input, #tp-page-search input') ||
    document.querySelector('#content .table-search input');
  return cur ? cur.value : '';
}

function _syncSuppliersListShown(tab, searchExtra) {
  const key = String(tab || '') + '\0' + String(searchExtra || '');
  if (_suppliersListRenderKey === key) return;
  _suppliersListRenderKey = key;
  const chunk = tab === 'buys' || tab === 'payments'
    ? (typeof PAYMENTS_LIST_CHUNK === 'number' ? PAYMENTS_LIST_CHUNK : 12)
    : (typeof STUDENT_LIST_CHUNK === 'number' ? STUDENT_LIST_CHUNK : 20);
  _suppliersListShown[tab] = chunk;
}

function _visibleSuppliersSlice(tab, items) {
  const list = Array.isArray(items) ? items : [];
  const base = tab === 'buys' || tab === 'payments'
    ? (typeof PAYMENTS_LIST_CHUNK === 'number' ? PAYMENTS_LIST_CHUNK : 12)
    : (typeof STUDENT_LIST_CHUNK === 'number' ? STUDENT_LIST_CHUNK : 20);
  const cap = Math.max(base, Number(_suppliersListShown[tab] || base));
  return { rows: list.slice(0, cap), remaining: Math.max(0, list.length - cap), cap };
}

function _suppliersMoreButtonHtml(tab, remaining) {
  if (!(remaining > 0)) return '';
  return `<button type="button" class="todo-show-more income-show-more" onclick="_suppliersShowMore('${escapeHtml(tab)}')">موارد بیشتر +</button>`;
}

function _suppliersShowMore(tab) {
  const base = tab === 'buys' || tab === 'payments'
    ? (typeof PAYMENTS_LIST_CHUNK === 'number' ? PAYMENTS_LIST_CHUNK : 12)
    : (typeof STUDENT_LIST_CHUNK === 'number' ? STUDENT_LIST_CHUNK : 20);
  _suppliersListShown[tab] = (_suppliersListShown[tab] || base) + base;
  return renderSuppliers(currentSuppliersSearch());
}

function suppliersInlineSearchHtml(search, placeholder) {
  return `<div class="table-search income-inline-search">
    <span style="color:var(--text3)">🔍</span>
    <input placeholder="${escapeHtml(placeholder || 'جست‌وجو در همین فهرست…')}" oninput="renderSuppliers(this.value)" value="${escapeHtml(search)}" aria-label="جست‌وجو">
  </div>`;
}

function suppliersTabsHtml(tab) {
  const tabs = [['catalog', '📦 کالا و خدمات']];
  if (typeof _stockTabVisible === 'function' && _stockTabVisible()) tabs.push(['stock', '🏬 انبار و موجودی']);
  if (_suppliersModuleOn()) tabs.push(['suppliers', '🏭 تأمین‌کنندگان']);
  const isSupplierSection = ['suppliers', 'buys', 'payments', 'debts', 'inbox'].includes(tab);
  const active = isSupplierSection ? 'suppliers' : tab;
  const btns = tabs.map(([id, label]) =>
    `<button type="button" class="${active === id ? 'active' : ''}" role="tab" aria-selected="${active === id}" onclick="_tpSuppliersTab('${id}',1)">${label}</button>`
  ).join('');
  let subHtml = '';
  if (isSupplierSection && _suppliersModuleOn()) {
    const subTabs = [
      ['suppliers', '🏭 لیست'],
      ['buys', '🛍 خریدها'],
      ['payments', '💸 پرداخت‌ها'],
      ['debts', '📋 مانده حساب‌ها'],
      ['inbox', '📥 صورتحساب‌ها <span id="supplier-inbox-count" class="pl-badge" hidden></span>'],
    ];
    subHtml = `<div class="sup-section-subtabs" role="tablist" aria-label="بخش‌های تأمین‌کنندگان">
      ${subTabs.map(([id, label]) =>
        `<button type="button" class="sup-subtab-btn${tab === id ? ' active' : ''}" role="tab" aria-selected="${tab === id}" onclick="_tpSuppliersTab('${id}',1)">${label}</button>`
      ).join('')}
    </div>`;
  }
  return `<div class="payments-toolbar account-tabs-toolbar sup-main-tabs tp-page-head-bar">
    <div class="payments-segmented" role="tablist" aria-label="کالا و خدمات">
      ${btns}
    </div>
    ${suppliersPageActionsHtml(tab)}
  </div>${subHtml}`;
}

function supplierAccountTabsHtml(tab) {
  return `<div class="payments-toolbar account-tabs-toolbar sup-sub-toolbar">
    <div class="payments-segmented" role="tablist" aria-label="پرداخت و مانده تأمین‌کنندگان">
      <button type="button" class="${tab === 'payments' ? 'active' : ''}" role="tab" aria-selected="${tab === 'payments'}" onclick="_tpSuppliersTab('payments')">💸 پرداخت‌ها</button>
      <button type="button" class="${tab === 'debts' ? 'active' : ''}" role="tab" aria-selected="${tab === 'debts'}" onclick="_tpSuppliersTab('debts')">📋 مانده حساب‌ها</button>
      <button type="button" class="${tab === 'inbox' ? 'active' : ''}" role="tab" aria-selected="${tab === 'inbox'}" onclick="_tpSuppliersTab('inbox')">📥 صورتحساب‌های دریافتی <span id="supplier-inbox-count" class="pl-badge" hidden></span></button>
    </div>
  </div>`;
}

function suppliersTopbarHtml(tab, search) {
  if (tab === 'catalog') return suppliersInlineSearchHtml(search, 'جستجو در کالاها و خدمات…');
  if (tab === 'suppliers') return suppliersInlineSearchHtml(search, 'جستجو با نام تامین‌کننده…');
  if (tab === 'stock') return suppliersInlineSearchHtml(search, 'جستجو در کالاهای انبار…');
  if (tab === 'buys' || tab === 'payments' || tab === 'debts') {
    const ph = tab === 'payments' ? 'جستجو در پرداخت‌ها…' : tab === 'buys' ? 'جستجو در خریدها…' : 'جستجو در بدهی‌ها…';
    return suppliersInlineSearchHtml(search, ph);
  }
  return '';
}

function suppliersPageActionsHtml(tab) {
  if (tab === 'suppliers' && _canManageSuppliers()) {
    return `<button class="btn btn-primary tp-mobile-fab" type="button" onclick="openAddSupplierStudent()">+ تأمین‌کننده جدید</button>`;
  }
  if (tab !== 'catalog' && tab !== 'stock') return '';
  return `<div class="tp-page-actions sup-catalog-actions">
    <button class="btn btn-ghost tp-scan-btn" type="button" onclick="_suppliersScanBarcode()" title="اسکن بارکد" aria-label="اسکن بارکد">📷</button>
    ${tab === 'catalog' && !_teamAccessSession() ? '<button class="btn btn-primary sup-new-item-btn" type="button" onclick="_supFocusNewCatalogItem()">+ کالا / خدمت جدید</button>' : ''}
  </div>`;
}

function _supFocusNewCatalogItem() {
  _supCatAddOpen = true;
  const box = document.getElementById('sup-cat-add-box');
  if (box) box.hidden = false;
  const el = document.getElementById('svc-cat-new-label');
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus();
  }
}

function _toggleSupCatAddBox(forceOpen) {
  _supCatAddOpen = typeof forceOpen === 'boolean' ? forceOpen : !_supCatAddOpen;
  const box = document.getElementById('sup-cat-add-box');
  if (box) box.hidden = !_supCatAddOpen;
  if (_supCatAddOpen) {
    _syncNewItemSku();
    const el = document.getElementById('svc-cat-new-label');
    if (el) el.focus();
  }
}

// کد پیشنهادی فرم «مورد جدید». کسب‌وکاری که هنوز کدی ندارد یا فقط خدمت می‌فروشد، ناخواسته کد نمی‌گیرد؛
// با انتخاب نوع «کالا» یا دکمه «کد بعدی» پیشنهاد می‌آید.
function _autoSkuForNewItem(kind) {
  const list = PKG_TYPES || [];
  const usesCodes = list.some(pt => _normalizeCatalogSku(pt?.sku) && (!kind || pt.item_kind === kind));
  return kind === 'product' || usesCodes ? _suggestNextCatalogSku(list, { kind }) : '';
}

// کد پیشنهادیِ دست‌نخورده با ورود به کادر انتخاب می‌شود تا بارکدخوان جایش بنویسد، نه دنباله‌اش.
function _selectAutoSku(inp) {
  if (inp?.value && inp.value === inp.dataset.auto) inp.select();
}

// با عوض شدن نوع، فقط کد دست‌نخورده عوض می‌شود؛ کد نوشته‌شده یا بارکد اسکن‌شده می‌ماند.
function _syncNewItemSku() {
  const inp = document.getElementById('svc-cat-new-sku');
  if (!inp || inp.value !== (inp.dataset.auto || '')) return;
  inp.value = inp.dataset.auto = _autoSkuForNewItem(document.getElementById('svc-cat-new-kind')?.value || '');
}

function _closeSupCatToolsMenu() {
  const menu = document.getElementById('sup-cat-tools-menu');
  if (!menu) return;
  const pop = menu.querySelector('.sup-tools-popover');
  const btn = menu.querySelector('.sup-tools-trigger');
  if (pop) pop.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function _syncSupCatBulkBar() {
  const bar = document.getElementById('sup-cat-bulk-bar');
  const countEl = document.getElementById('sup-cat-sel-count');
  const allChk = document.getElementById('sup-cat-sel-all');
  const n = _supCatSelectedIds.size;
  if (bar) bar.hidden = n === 0;
  if (countEl) countEl.textContent = `${fa(n)} مورد انتخاب شده`;
  if (allChk) {
    const allChecked = _supCatFilteredIds.length > 0 && _supCatFilteredIds.every(id => _supCatSelectedIds.has(id));
    allChk.checked = allChecked;
    allChk.indeterminate = !allChecked && n > 0;
  }
}

function _toggleSupCatSelect(id, checked) {
  const key = String(id);
  if (checked) _supCatSelectedIds.add(key);
  else _supCatSelectedIds.delete(key);
  const row = document.querySelector(`.sup-cat-row[data-service-row="${key}"]`);
  if (row) row.classList.toggle('is-selected', !!checked);
  _syncSupCatBulkBar();
}

function _toggleSupCatSelectAllVisible(checked) {
  // «همه» یعنی همه موارد همین فیلتر، حتی آن‌هایی که هنوز در صفحه نیامده‌اند.
  _supCatFilteredIds.forEach(key => {
    if (checked) _supCatSelectedIds.add(key);
    else _supCatSelectedIds.delete(key);
  });
  document.querySelectorAll('.sup-cat-check[data-cat-sel]').forEach(c => {
    c.checked = !!checked;
    const row = c.closest('.sup-cat-row');
    if (row) row.classList.toggle('is-selected', !!checked);
  });
  _syncSupCatBulkBar();
}

function _clearSupCatSelection() {
  _supCatSelectedIds.clear();
  document.querySelectorAll('.sup-cat-check[data-cat-sel]').forEach(c => { c.checked = false; });
  document.querySelectorAll('.sup-cat-row.is-selected').forEach(r => r.classList.remove('is-selected'));
  _syncSupCatBulkBar();
}

async function _applySupCatBulkKind(kind) {
  const ids = [..._supCatSelectedIds];
  if (!ids.length) return;
  const norm = typeof _pkgTypeItemKind === 'function' ? _pkgTypeItemKind(kind) : '';
  let changed = 0;
  for (const idStr of ids) {
    const pt = (PKG_TYPES || []).find(x => String(x.id) === idStr);
    if (!pt) continue;
    await window.api.packageTypes.update({ id: pt.id, item_kind: norm });
    pt.item_kind = norm;
    changed++;
  }
  PKG_TYPES = await window.api.packageTypes.getAll();
  _supCatSelectedIds.clear();
  const lbl = norm === 'product' ? 'کالا' : norm === 'service' ? 'خدمت' : 'بدون نوع';
  showToast(`نوع ${fa(changed)} مورد به «${lbl}» تغییر کرد ✓`, 'success');
  await renderSuppliers(currentSuppliersSearch());
}

function _catalogCategoriesList() {
  const set = new Set();
  (PKG_TYPES || []).forEach(pt => {
    const c = typeof _pkgTypeCategory === 'function' ? _pkgTypeCategory(pt?.category) : String(pt?.category || '').trim();
    if (c) set.add(c);
  });
  return [...set].sort((a, b) => a.localeCompare(b, 'fa'));
}

function _openSupCatBulkPrice() { return openBulkPriceUpdateModal([..._supCatSelectedIds]); }
function _openSupCatBulkSku() { return openBulkAutoSkuModal([..._supCatSelectedIds]); }
function _openSupCatPriceList() { return openPriceListShareModal([..._supCatSelectedIds]); }

function _openSupCatBulkCategoryModal() {
  const ids = [..._supCatSelectedIds];
  if (!ids.length) return;
  const cats = _catalogCategoriesList();
  const chipsHtml = cats.length
    ? `<div class="sup-bulk-cat-chips">${cats.map(c => `<button type="button" class="chip" onclick="_tpSetInputValue('sup-bulk-cat-input','${_tpOnclickStr(c)}')">📁 ${escapeHtml(c)}</button>`).join('')}</div>`
    : '';
  openModal(`📁 دسته‌بندی برای ${fa(ids.length)} مورد انتخاب‌شده`, `
    <p class="service-price-hint" style="margin-block-end:8px">نام دسته‌بندی را بنویسید یا یکی از دسته‌های موجود را انتخاب کنید (برای حذف دسته‌بندی، خالی بگذارید):</p>
    <input class="form-input" id="sup-bulk-cat-input" list="sup-cat-categories-list" maxlength="40" placeholder="مثلاً: خدمات وب، کوچینگ، قطعات…">
    ${chipsHtml}
  `, [
    { label: 'ثبت دسته‌بندی', cls: 'btn-primary', action: '_applySupCatBulkCategory()' },
    { label: 'حذف دسته‌بندی', cls: 'btn-ghost', action: "_applySupCatBulkCategory('')" },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  requestAnimationFrame(() => document.getElementById('sup-bulk-cat-input')?.focus());
}

function _applyCatalogCategoryChange(types, matchFn, nextRaw, nowIso = new Date().toISOString()) {
  const next = String(nextRaw ?? '').replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[\u200e\u200f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  let changed = 0;
  for (const pt of types) {
    if (!matchFn(pt) || (next ? pt.category === next : !Object.hasOwn(pt, 'category'))) continue;
    if (next) pt.category = next;
    else delete pt.category;
    pt.updated_at = nowIso;
    changed++;
  }
  return { changed, next };
}

async function _saveCatalogCategoryChange(matchFn, raw) {
  const local = typeof _db !== 'undefined' && Array.isArray(_db?.package_types);
  const types = local ? _db.package_types : PKG_TYPES.filter(matchFn).map(pt => ({ ...pt }));
  const result = _applyCatalogCategoryChange(types, matchFn, raw);
  if (result.changed && local) {
    _forceNextServerSync();
    _save(true, { urgent: true });
  } else if (result.changed) {
    for (const pt of types) {
      await window.api.packageTypes.update({ id: pt.id, category: result.next });
    }
  }
  return result;
}

async function _applySupCatBulkCategory(forcedValue) {
  const ids = [..._supCatSelectedIds];
  if (!ids.length) { closeModal(); return; }
  const raw = forcedValue !== undefined ? forcedValue : (document.getElementById('sup-bulk-cat-input')?.value || '');
  const selected = new Set(ids);
  const { changed, next } = await _saveCatalogCategoryChange(pt => selected.has(String(pt.id)), raw);
  _suppliersListRenderKey = '';
  _supCatSelectedIds.clear();
  closeModal();
  showToast(next ? `دسته‌بندی «${next}» برای ${fa(changed)} مورد ثبت شد ✓` : `دسته‌بندی ${fa(changed)} مورد حذف شد ✓`, 'success');
  await renderSuppliers(currentSuppliersSearch());
}

function openCatalogCategoryManagerModal() {
  const counts = new Map([['', 0]]);
  for (const pt of PKG_TYPES) {
    const name = String(pt.category || '').trim();
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  const categories = _catalogCategoriesList();
  const rows = [...categories, ''].map(name => {
    const arg = _tpOnclickStr(name);
    return `<div class="sup-cat-mgr-row${name ? '' : ' is-none'}">
      <button type="button" class="sup-cat-mgr-name" onclick="_filterCatalogByCategoryFromManager('${arg}')">
        <span style="overflow-wrap:anywhere">${escapeHtml(name || 'بدون دسته')}</span>
        <small>${fa(counts.get(name) || 0)}</small>
      </button>
      ${name ? `<div class="sup-cat-mgr-actions">
        <button type="button" class="btn btn-ghost btn-sm" onclick="_renameCatalogCategory('${arg}')">تغییر نام</button>
        ${categories.length > 1 ? `<button type="button" class="btn btn-ghost btn-sm" onclick="_renameCatalogCategory('${arg}', true)">ادغام</button>` : ''}
      </div>` : ''}
    </div>`;
  });
  openModal('📁 مدیریت و ادغام دسته‌ها', `<div class="sup-cat-mgr-list">${rows.join('')}</div>`, [
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function _filterCatalogByCategoryFromManager(name) {
  closeModal();
  _supCatListCollapsed = false;
  return _setSuppliersCatalogCategory(name || '__none__');
}

function _renameCatalogCategory(source, merge = false) {
  const choices = _catalogCategoriesList().filter(name => name !== source);
  const input = merge
    ? `<select class="form-input" id="sup-cat-mgr-target" aria-label="دسته مقصد">
        <option value="">دسته مقصد را انتخاب کنید</option>
        ${choices.map(name => `<option>${escapeHtml(name)}</option>`).join('')}
      </select>`
    : `<input class="form-input" id="sup-cat-mgr-target" aria-label="نام جدید" maxlength="40" value="${escapeHtml(source)}">`;
  openModal(merge ? 'ادغام در دسته دیگر' : 'تغییر نام دسته',
    `<p>${escapeHtml(source)}</p>${input}`, [
      { label: merge ? 'ادغام' : 'ثبت نام', cls: 'btn-primary', action: `_commitCatalogCategoryRename('${_tpOnclickStr(source)}')` },
      { label: 'بازگشت', cls: 'btn-ghost', action: 'openCatalogCategoryManagerModal()' },
    ]);
}

// حداقل سود جدای دسته با تغییر نامش می‌آید؛ در ادغام، عدد دسته مقصد می‌ماند.
function _moveCategoryMargin(source, next) {
  if (typeof _db === 'undefined' || (typeof _isTeamGuest === 'function' && _isTeamGuest())) return;
  const policy = _db?.meta?.finance_policy, map = policy?.category_margins;
  const from = _fpCategoryKey(source), to = _fpCategoryKey(next);
  if (!map || from === to || !Object.hasOwn(map, from)) return;
  const { [from]: value, ...rest } = map;
  const finance_policy = { ...policy, category_margins: Object.hasOwn(rest, to) ? rest : { ...rest, [to]: value } };
  _db.meta = { ..._db.meta, finance_policy };
  META.finance_policy = finance_policy;
}

async function _commitCatalogCategoryRename(source) {
  const raw = document.getElementById('sup-cat-mgr-target')?.value;
  const next = _svcImportResolveCategory(raw, '');
  if (!next || next === '__none__') return showToast('نام معتبر دسته را وارد کنید', 'error');
  if (next === source) return openCatalogCategoryManagerModal();
  const destination = _catalogCategoriesList().find(name => name !== source && _svcImportResolveCategory(name, '') === next);
  if (destination && !await tpConfirm(`همه کالاهای «${source}» به «${destination}» منتقل شوند؟`, { okText: 'ادغام' })) return;
  const ids = new Set(PKG_TYPES.filter(pt => [source, destination].includes(String(pt.category || '').trim())).map(pt => String(pt.id)));
  _moveCategoryMargin(source, next);
  const { changed } = await _saveCatalogCategoryChange(pt => ids.has(String(pt.id)), next);
  if (_suppliersCatalogCategory === source) _suppliersCatalogCategory = next;
  _suppliersListRenderKey = '';
  closeModal();
  await renderSuppliers(currentSuppliersSearch());
  showToast(`دسته‌بندی ${fa(changed)} مورد به‌روز شد`, 'success');
  openCatalogCategoryManagerModal();
}

function _toggleSupCatToolsMenu(ev) {
  if (ev) ev.stopPropagation();
  const menu = document.getElementById('sup-cat-tools-menu');
  if (!menu) return;
  const pop = menu.querySelector('.sup-tools-popover');
  const btn = menu.querySelector('.sup-tools-trigger');
  if (!pop) return;
  const willOpen = pop.hidden;
  pop.hidden = !willOpen;
  if (btn) btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  if (!_supCatToolsBound) {
    _supCatToolsBound = true;
    document.addEventListener('click', (e) => {
      const m = document.getElementById('sup-cat-tools-menu');
      if (m && !m.contains(e.target)) _closeSupCatToolsMenu();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') _closeSupCatToolsMenu();
    });
  }
}

const _SUP_CAT_PAGE_SIZE = 12;

// فهرست‌های کوتاه «انبار و موجودی» و «تأمین‌کنندگان»: چند ردیف اول، هر ردیف یک خط، جزئیات با باز کردن.
const _supList = () => ({ limit: _SUP_CAT_PAGE_SIZE, sig: null, folded: false, open: new Set(), newIds: [], body: null });
const _supLists = { stock: _supList(), suppliers: _supList() };

function _supListView(tab, ids, sig, openSingle = false, pinNew = false) {
  const list = _supLists[tab];
  if (list.sig !== sig) {
    if (list.sig !== null) list.folded = false;
    list.sig = sig;
    list.limit = _SUP_CAT_PAGE_SIZE;
    list.open.clear();
    // جستجو یا اسکن به یک مورد رسید: همان را باز نشان بده
    if (openSingle && ids.length === 1) list.open.add(ids[0]);
  }
  // کالای اسکن‌شده، حتی اگر کدش بخشی از کد کالاهای دیگر باشد، اول و باز نشان داده می‌شود.
  const scanned = tab === 'stock' ? String(window._tpScanHighlightId ?? '') : '';
  const pinned = ids.includes(scanned) ? [scanned] : pinNew ? list.newIds.filter(id => ids.includes(id)) : [];
  if (pinned[0] === scanned) list.open.add(scanned);
  const ordered = pinned.length ? [...pinned, ...ids.filter(id => !pinned.includes(id))] : ids;
  return { ids: list.folded ? [] : ordered.slice(0, list.limit), total: ids.length, folded: list.folded, tab };
}

function _supListRowHtml(tab, id, cls, attrs, headHtml) {
  const open = _supLists[tab].open.has(id);
  return `<div class="sup-mini-row ${cls}" data-mini-row="${tab}-${escapeHtml(id)}" ${attrs}>
    <button type="button" class="sup-cat-toggle" aria-expanded="${open}" onclick="_supListToggleRow('${tab}','${_tpOnclickStr(id)}')">${headHtml}<span class="sup-cat-mini-arrow" aria-hidden="true">▾</span></button>
    <div class="sup-mini-body"${open ? '' : ' hidden'}>${open ? _supLists[tab].body(id) : ''}</div>
  </div>`;
}

function _supListToggleRow(tab, id) {
  const list = _supLists[tab];
  const row = document.querySelector(`[data-mini-row="${tab}-${id}"]`);
  if (!row || !list?.body) return;
  const open = !list.open.delete(id);
  if (open) list.open.add(id);
  const body = row.querySelector('.sup-mini-body');
  body.innerHTML = open ? list.body(id) : '';
  body.hidden = !open;
  row.querySelector('.sup-cat-toggle').setAttribute('aria-expanded', String(open));
}

function _supListFoldHtml(view, noun) {
  if (view.total <= _SUP_CAT_PAGE_SIZE) return '';
  const text = view.folded ? `فهرست جمع شده · <b>${fa(view.total)}</b> ${noun}`
    : view.ids.length < view.total ? `نمایش <b>${fa(view.ids.length)}</b> از <b>${fa(view.total)}</b> ${noun}` : `همه <b>${fa(view.total)}</b> ${noun} نمایش داده شده`;
  return `<div class="sup-cat-fold-bar"><div class="sup-cat-fold-info"><span class="sup-cat-fold-text">${text}</span></div>
    <button type="button" class="btn btn-ghost btn-sm sup-cat-fold-btn" onclick="_supListSet('${view.tab}','fold')">${view.folded ? 'باز کردن فهرست ▾' : 'جمع‌کردن فهرست ▴'}</button></div>`;
}

function _supListPagerHtml(tab, view) {
  if (view.folded || view.total <= _SUP_CAT_PAGE_SIZE) return '';
  const left = view.total - view.ids.length;
  return `<div class="sup-cat-pager">
    ${left > 0 ? `<button type="button" class="btn btn-primary btn-sm" onclick="_supListSet('${tab}','more')">+ نمایش ${fa(Math.min(24, left))} مورد بیشتر (${fa(left)} مورد مانده)</button>
    <button type="button" class="btn btn-ghost btn-sm" onclick="_supListSet('${tab}','all')">نمایش همه (${fa(view.total)})</button>` : ''}
    ${view.ids.length > _SUP_CAT_PAGE_SIZE ? `<button type="button" class="btn btn-ghost btn-sm" onclick="_supListSet('${tab}','reset')">جمع‌کردن به ${fa(_SUP_CAT_PAGE_SIZE)} مورد ▴</button>` : ''}
  </div>`;
}

async function _supListSet(tab, action) {
  const list = _supLists[tab];
  if (action === 'fold') list.folded = !list.folded;
  else list.limit = action === 'more' ? list.limit + 24 : action === 'all' ? Infinity : _SUP_CAT_PAGE_SIZE;
  await renderSuppliers(currentSuppliersSearch());
  if (action === 'reset') document.querySelector('.sup-mini-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
let _supCatVisibleLimit = _SUP_CAT_PAGE_SIZE;
let _supCatLastQuerySig = '';
let _supCatListCollapsed = false;
let _supCatFilteredIds = []; // شناسه همه موارد فیلتر فعلی، نه فقط ردیف‌های داخل صفحه
let _supCatNewIds = []; // موارد تازه همین بازدید؛ بالای فهرست می‌آیند تا گم نشوند
let _supCatRowHtml = null;
const _supCatOpenIds = new Set();

// هر قلم یک ردیف کوتاه است؛ فیلدهای ویرایش فقط وقتی بازش کنی ساخته می‌شوند.
// هر ردیف سه حالت دارد: بسته (یک خط خلاصه)، باز (خواندنی)، و ویرایش (فقط با دکمه «ویرایش»).
const _supCatEditIds = new Set();

function _redrawSupCatRow(key, focusSelector) {
  const row = document.querySelector(`.sup-cat-row[data-service-row="${key}"]`);
  const html = _supCatRowHtml?.(key);
  if (!row || !html) return;
  row.insertAdjacentHTML('beforebegin', html);
  const next = row.previousElementSibling;
  row.remove();
  next.querySelector(focusSelector)?.focus();
}

function _toggleSupCatRow(id) {
  const key = String(id);
  if (!_supCatOpenIds.delete(key)) _supCatOpenIds.add(key);
  _supCatEditIds.delete(key);
  _redrawSupCatRow(key, '.sup-cat-toggle');
}

function _editSupCatRow(id, on = true) {
  const key = String(id);
  _supCatOpenIds.add(key);
  if (on) _supCatEditIds.add(key);
  else _supCatEditIds.delete(key);
  _redrawSupCatRow(key, on ? '.service-price-name' : '.sup-cat-toggle');
}

function _supMoneyShort(value) {
  const n = Math.round(Number(value) || 0);
  const short = (div, unit) => `${fa(Math.round(n / div * 10) / 10)} ${unit}`;
  if (n >= 1e9) return short(1e9, 'میلیارد');
  if (n >= 1e6) return short(1e6, 'میلیون');
  return fmt(n);
}

function _supDaysAgo(days) {
  if (days == null || !Number.isFinite(days)) return '';
  if (days <= 0) return 'امروز';
  if (days === 1) return 'دیروز';
  if (days < 30) return `${fa(days)} روز پیش`;
  if (days < 365) return `${fa(Math.round(days / 30))} ماه پیش`;
  return 'بیش از یک سال پیش';
}

// سرعت فروش هر قلم از ۹۰ روز اخیر. کالای تازه بر روزهای خودش (حداقل ۱۴) تقسیم می‌شود، مثل «خرید با بودجه».
function _salesPaceMap(packages, purchases, today, dayOf) {
  const out = new Map();
  const row = id => out.get(id) || out.set(id, { qty90: 0, count: 0, lastDays: null, firstDay: null, daily: 0 }).get(id);
  const seen = (entry, day) => { if (entry.firstDay == null || day < entry.firstDay) entry.firstDay = day; };
  for (const pkg of packages || []) {
    if (!pkg || pkg.type_id == null || pkg.deleted_at || pkg.voided || pkg.status === 'void') continue;
    const day = dayOf(pkg.start_date);
    if (day == null || day > today) continue;
    const entry = row(String(pkg.type_id));
    if (pkg.sale_return) { if (today - day < 90) entry.qty90 += Number(pkg.quantity) || 0; continue; }
    seen(entry, day);
    entry.count += 1;
    if (entry.lastDays == null || today - day < entry.lastDays) entry.lastDays = today - day;
    if (today - day < 90) entry.qty90 += Number(pkg.quantity) > 0 ? Number(pkg.quantity) : 1;
  }
  for (const buy of purchases || []) {
    if (!buy || buy.deleted_at || buy.status === 'cancelled') continue;
    const day = dayOf(buy.date_jalali);
    if (day == null || day > today) continue;
    for (const item of Array.isArray(buy.items) ? buy.items : []) if (item?.type_id != null && item.type_id !== '') seen(row(String(item.type_id)), day);
  }
  for (const entry of out.values()) entry.qty90 = Math.max(0, entry.qty90);
  for (const entry of out.values()) entry.daily = entry.firstDay == null ? 0 : entry.qty90 / Math.min(90, Math.max(14, today - entry.firstDay + 1));
  return out;
}

function _monthlySalesText(daily) {
  const monthly = (Number(daily) || 0) * 30;
  return monthly > 0 ? `ماهی ${fa(monthly >= 10 ? Math.round(monthly) : Math.max(0.1, Math.round(monthly * 10) / 10))} فروش` : '';
}

// «تا کی کافی است؟» فقط با حداقل ۳ فروش حساب می‌شود؛ با داده کمتر عدد ساخته نمی‌شود.
function _stockOutlook(qty, pace) {
  if (!pace) return { days: null, text: 'هنوز فروشی ندارد' };
  const sold = _monthlySalesText(pace.daily);
  if (!pace.count) return { days: null, text: pace.firstDay != null && pace.stale ? '۹۰ روز بی‌فروش' : 'هنوز فروشی ندارد' };
  if (!sold) return { days: null, text: `۹۰ روز بی‌فروش · آخرین فروش: ${_supDaysAgo(pace.lastDays)}` };
  if (qty <= 0) return { days: 0, text: sold };
  if (pace.count < 3) return { days: null, text: `آخرین فروش: ${_supDaysAgo(pace.lastDays)}` };
  const days = Math.floor(qty / pace.daily);
  const span = days > 365 ? 'بیش از یک سال' : days >= 60 ? `حدود ${fa(Math.round(days / 30))} ماه` : `حدود ${fa(days)} روز`;
  return { days, soon: days <= 7, text: days < 1 ? 'امروز یا فردا تمام می‌شود' : days <= 7 ? `${span} دیگر تمام می‌شود` : `برای ${span} کافی است`, sold };
}

function _supFactHtml(label, value) {
  return value === '' || value == null ? '' : `<div class="sup-cat-fact"><span>${label}</span><b>${value}</b></div>`;
}

function _supMoreMenuHtml(menuId, items, extra = '') {
  if (!items.length && !extra) return '';
  return `<div class="row-menu"><button class="row-menu-btn" type="button" aria-label="کارهای بیشتر" aria-haspopup="menu" onclick="toggleRowMenu(event,'${menuId}')">⋯</button>
    <div class="row-menu-panel" id="${menuId}" role="menu">${items.map(([label, action]) => `<div class="row-menu-item" role="menuitem" onclick="${action}">${label}</div>`).join('')}${extra}</div></div>`;
}

// یک خط زیر نام: برای کالای انبار موجودی و سرعت فروش و سود؛ برای بقیه تعداد و زمان آخرین فروش.
function _supCatSummaryParts({ pt, stat = {}, marginPct = null }) {
  const count = stat.count || 0;
  if (pt.track_stock === true) {
    const sold = _monthlySalesText(stat.daily);
    return [_stockBadgeHtml(pt), sold ? sold : count ? `آخرین فروش: ${_supDaysAgo(stat.lastDays)}` : 'هنوز فروشی ندارد',
      marginPct != null ? `${marginPct < 0 ? 'زیان' : 'سود روی خرید'} ${fa(Math.abs(Math.round(marginPct)))}٪` : ''];
  }
  if (!count) return ['هنوز فروشی ندارد'];
  return [`${fa(count)} فروش`, stat.lastDays != null ? `آخرین: ${_supDaysAgo(stat.lastDays)}` : ''];
}

function _supCatHeadHtml(entry, open, isSelected, thumbInner, img, currency) {
  const { pt, price, marginState, stat = {}, showKind = false, canFinance = true, kind } = entry;
  const kindText = !showKind ? '' : kind === 'service' ? '✨ خدمت' : kind === 'product' ? '📦 کالا' : '';
  const warn = /is-loss/.test(marginState.rowClass) ? 'زیر قیمت خرید' : marginState.rowClass ? 'سود کم' : '';
  const parts = [..._supCatSummaryParts(entry), kindText, String(pt.category || '').trim() ? '📁 ' + escapeHtml(pt.category) : ''].filter(Boolean);
  // ستون عدد باید در همه خدمت‌ها یک معنی داشته باشد: جمع فروش. قیمت ثبت‌شده فقط برای کالا یا قلم بی‌فروش، با برچسب.
  const priceWords = price > 0 && typeof _tpFormatMoneyWords === 'function' ? _tpFormatMoneyWords(price, currency) : '';
  const priceFirst = pt.track_stock === true || kind === 'product' || !canFinance || !(stat.total > 0);
  const value = price > 0 && priceFirst ? `<small>قیمت</small> ${fmt(price)} <small>${escapeHtml(currency)}</small>${priceWords ? `<small class="sup-cat-words sup-cat-words-block">${escapeHtml(priceWords)}</small>` : ''}`
    : canFinance && stat.total > 0 ? `${_supMoneyShort(stat.total)} <small>جمع فروش</small>`
      : '<small class="sup-cat-noprice">بدون قیمت</small>';
  const midPriceHtml = !priceFirst && canFinance && price > 0
    ? `<span class="sup-cat-mid-price">فی: <b>${fmt(price)}</b>${priceWords ? ` <small class="sup-cat-words">(${escapeHtml(priceWords)})</small>` : ''}</span>`
    : '';
  return `<div class="sup-cat-lead">
      <label class="sup-cat-check-wrap" title="انتخاب برای ویرایش گروهی">
        <input type="checkbox" class="sup-cat-check" data-cat-sel="${pt.id}" ${isSelected ? 'checked' : ''} onchange="_toggleSupCatSelect(${pt.id}, this.checked)" aria-label="انتخاب ${escapeHtml(pt.label)}">
      </label>
      <button type="button" class="sup-cat-thumb${img ? ' has-img' : ''}" style="background:${img ? 'transparent' : escapeHtml(pt.color || '#7c6af7')}" title="تغییر عکس یا رنگ" aria-label="تغییر عکس یا رنگ ${escapeHtml(pt.label)}" onclick="openCatalogItemMediaModal(${pt.id})">${thumbInner}</button>
    </div>
    <button type="button" class="sup-cat-toggle" aria-expanded="${open}" onclick="_toggleSupCatRow(${pt.id})">
      <span class="sup-cat-mini-text"><b>${escapeHtml(pt.label)}</b>
        <small>${_supCatNewIds.includes(String(pt.id)) ? '<span class="sup-cat-new">تازه</span>' : ''}${warn ? `<span class="service-margin-badge ${/is-loss/.test(marginState.rowClass) ? 'is-loss' : 'is-low'}">${warn}</span>` : ''}${parts.map(part => `<span class="sup-cat-part">${part}</span>`).join('')}</small></span>
      ${midPriceHtml}
      <span class="sup-cat-mini-price">${value}</span>
      <span class="sup-cat-mini-arrow" aria-hidden="true">▾</span>
    </button>`;
}

function _supCatMiniRowHtml(entry, isSelected, thumbInner, img, currency) {
  const { pt, marginState } = entry;
  return `<div class="sup-cat-row sup-cat-mini${marginState.rowClass}${isSelected ? ' is-selected' : ''}" data-service-row="${pt.id}">
    ${_supCatHeadHtml(entry, false, isSelected, thumbInner, img, currency)}
  </div>`;
}

function _canSellCatalogItem() {
  return !_teamAccessSession() || ['payments', 'families'].some(key => _teamPerm(key));
}

// فروش همین قلم: اول مشتری، بعد همان فرم فروش همیشگی با این قلم انتخاب‌شده.
async function useLastSalePrice(typeId, price) {
  await saveServiceProductPrice(typeId, price);
  _redrawSupCatRow(String(typeId), '.sup-cat-edit-done');
}

async function openCatalogSale(typeId) {
  if (!_canSellCatalogItem()) return;
  const pt = (_db.package_types || []).find(row => String(row.id) === String(typeId));
  if (!pt) return;
  try { await _ensureCompleteBusinessParts(['students', 'packages']); } catch (e) { /* offline */ }
  allStudents = await window.api.students.getAll();
  const people = allStudents.filter(s => !s.archived && _isClientStudent(s));
  if (!people.length) return openNewPurchase(null, { type_id: Number(pt.id) });
  openModal(`🛍 فروش «${escapeHtml(pt.label)}»`, `<div class="form-group full"><label class="form-label" for="cat-sale-student">به چه کسی؟</label>
    <select class="form-select" id="cat-sale-student"><option value="">مشتری گذری / جدید…</option>${people.map(s => `<option value="${Number(s.id)}">${escapeHtml([s.name, s.lname].filter(Boolean).join(' '))}</option>`).join('')}</select></div>`, [
    { label: 'ادامه', cls: 'btn-primary', action: `continueCatalogSale(${Number(pt.id)})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function continueCatalogSale(typeId) {
  const raw = document.getElementById('cat-sale-student')?.value;
  const studentId = raw ? Number(raw) : null;
  return openNewPurchase(studentId, { type_id: typeId });
}

function openCatalogBuyers(typeId) {
  const pt = (_db.package_types || []).find(row => String(row.id) === String(typeId));
  if (!pt) return;
  const buyers = new Map();
  for (const pkg of _db.packages || []) {
    if (!pkg || pkg.deleted_at || pkg.voided || pkg.status === 'void' || pkg.sale_return || pkg.student_id == null || String(pkg.type_id) !== String(typeId)) continue;
    const row = buyers.get(String(pkg.student_id)) || { id: pkg.student_id, count: 0, last: '' };
    row.count += 1;
    if (String(pkg.start_date || '') > row.last) row.last = String(pkg.start_date);
    buyers.set(String(pkg.student_id), row);
  }
  const people = new Map((_db.students || []).map(s => [String(s.id), s]));
  const canOpen = !_teamAccessSession() || _teamPerm('students');
  const rows = [...buyers.values()].sort((a, b) => b.last.localeCompare(a.last)).map(row => {
    const s = people.get(String(row.id));
    const name = escapeHtml(s ? [s.name, s.lname].filter(Boolean).join(' ') : 'حذف‌شده');
    return `<div class="budget-buy-skip-row"><span>${s && canOpen ? `<button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();openStudentDetail(${Number(s.id)})">${name}</button>` : name}</span>
      <small>${fa(row.count)} بار${row.last ? ` · آخرین: ${fa(row.last)}` : ''}</small></div>`;
  });
  openModal(`👥 ${escapeHtml(_entityWordPlain(true))}ی «${escapeHtml(pt.label)}»`, rows.length ? rows.join('') : '<div class="empty">هنوز فروشی ثبت نشده است.</div>', [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
}

// نوع خدمت/کالا: یک بار پرسیده می‌شود، نه با خانه خالی در همه ردیف‌ها.
function _untypedCatalogItems() {
  return (_db.package_types || []).filter(pt => pt && !pt.archived && !_pkgTypeItemKind(pt.item_kind));
}

function _catalogKindPromptKey() { return 'tp_catalog_kind_later:' + (window._activeDBKey || ''); }

function _catalogKindPromptHtml() {
  if (_teamAccessSession()) return '';
  if (window._tpCatalogKindUndo?.length) {
    return `<div class="sup-undo-banner" role="status"><span>✅ نوع ${fa(window._tpCatalogKindUndo.length)} مورد ثبت شد.</span>
      <div class="sup-undo-actions"><button type="button" class="btn btn-ghost btn-sm" onclick="undoCatalogKinds()">↩ برگرداندن</button>
      <button type="button" class="btn btn-ghost btn-sm" aria-label="بستن" onclick="dismissCatalogKinds()">×</button></div></div>`;
  }
  const items = _untypedCatalogItems();
  let later = false;
  try { later = localStorage.getItem(_catalogKindPromptKey()) === '1'; } catch (e) { /* storage blocked */ }
  if (items.length < 3 || later) return '';
  return `<div class="sup-kind-prompt"><span><b>${fa(items.length)} مورد نوع ندارد.</b> همه‌شان چه هستند؟ اگر قاطی‌اند، ردیف‌ها را تیک بزن و نوع را از نوار بالا انتخاب کن.</span>
    <div class="sup-undo-actions"><button type="button" class="btn btn-ghost btn-sm" onclick="setCatalogKinds('service')">✨ همه خدمت‌اند</button>
    <button type="button" class="btn btn-ghost btn-sm" onclick="setCatalogKinds('product')">📦 همه کالا هستند</button>
    <button type="button" class="btn btn-ghost btn-sm" onclick="dismissCatalogKinds(true)">بعداً</button></div></div>`;
}

function setCatalogKinds(kind) {
  if (_teamAccessSession() || !['service', 'product'].includes(kind)) return;
  // چیزی که موجودی‌اش شمرده می‌شود خدمت نیست.
  const items = _untypedCatalogItems().filter(pt => kind === 'product' || pt.track_stock !== true);
  const now = new Date().toISOString();
  items.forEach(pt => { pt.item_kind = kind; pt.updated_at = now; });
  window._tpCatalogKindUndo = items.map(pt => String(pt.id));
  _save(true, { urgent: true });
  return renderSuppliers(currentSuppliersSearch());
}

function undoCatalogKinds() {
  const ids = new Set(window._tpCatalogKindUndo || []);
  const now = new Date().toISOString();
  (_db.package_types || []).forEach(pt => { if (ids.has(String(pt.id))) { pt.item_kind = ''; pt.updated_at = now; } });
  window._tpCatalogKindUndo = null;
  _save(true, { urgent: true });
  return renderSuppliers(currentSuppliersSearch());
}

function dismissCatalogKinds(later = false) {
  window._tpCatalogKindUndo = null;
  if (later) { try { localStorage.setItem(_catalogKindPromptKey(), '1'); } catch (e) { /* storage blocked */ } }
  return renderSuppliers(currentSuppliersSearch());
}

function _supCatLoadMore(step = 24) {
  _supCatListCollapsed = false;
  _supCatVisibleLimit = Math.max(_SUP_CAT_PAGE_SIZE, _supCatVisibleLimit + (Number(step) || 24));
  return renderSuppliers(currentSuppliersSearch());
}

function _supCatShowAll(total) {
  _supCatListCollapsed = false;
  _supCatVisibleLimit = Math.max(_SUP_CAT_PAGE_SIZE, Number(total) || 9999);
  return renderSuppliers(currentSuppliersSearch());
}

function _supCatCollapseToDefault() {
  _supCatVisibleLimit = _SUP_CAT_PAGE_SIZE;
  return renderSuppliers(currentSuppliersSearch()).then(() => {
    document.querySelector('.sup-cat-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

function _toggleSupCatListCollapse() {
  _supCatListCollapsed = !_supCatListCollapsed;
  return renderSuppliers(currentSuppliersSearch());
}

function _setSuppliersCatalogFilter(filter) {
  const allowed = ['all', 'service', 'product', 'noprice', 'lowmargin', 'stock_alert'];
  _suppliersCatalogFilter = allowed.includes(filter) ? filter : 'all';
  _suppliersListRenderKey = '';
  return renderSuppliers(currentSuppliersSearch());
}

function _setSuppliersCatalogSort(sort) {
  const allowed = ['default', 'top_sales', 'top_revenue', 'lowest_margin', 'price_desc', 'price_asc', 'name_asc', 'sku_asc'];
  _suppliersCatalogSort = allowed.includes(sort) ? sort : 'top_sales';
  _suppliersListRenderKey = '';
  return renderSuppliers(currentSuppliersSearch());
}

function _setSuppliersCatalogCategory(cat) {
  _suppliersCatalogCategory = String(cat || '');
  _suppliersListRenderKey = '';
  return renderSuppliers(currentSuppliersSearch());
}

function _sortCatalogEntries(list, sort) {
  const arr = (list || []).slice();
  if (sort === 'top_sales') return arr.sort((a, b) => (b.stat.count - a.stat.count) || (b.stat.total - a.stat.total));
  if (sort === 'top_revenue') return arr.sort((a, b) => (b.stat.total - a.stat.total) || (b.stat.count - a.stat.count));
  if (sort === 'lowest_margin') {
    const rank = r => {
      if (r.marginPct != null) return r.marginPct;
      return Infinity;
    };
    return arr.sort((a, b) => rank(a) - rank(b));
  }
  if (sort === 'price_desc') return arr.sort((a, b) => b.price - a.price);
  if (sort === 'price_asc') return arr.sort((a, b) => (a.price || Infinity) - (b.price || Infinity));
  if (sort === 'name_asc') return arr.sort((a, b) => String(a.pt.label || '').localeCompare(String(b.pt.label || ''), 'fa'));
  if (sort === 'sku_asc') {
    // موارد بدون کد همیشه آخر می‌آیند، به ترتیب نام.
    return arr.map(r => ({ r, sku: _normalizeCatalogSku(r.pt.sku), name: String(r.pt.label || '') }))
      .sort((a, b) => (!a.sku - !b.sku) || (a.sku ? _catalogSkuCompare(a.sku, b.sku) : 0) || a.name.localeCompare(b.name, 'fa'))
      .map(x => x.r);
  }
  return arr;
}

async function _deleteCatalogItem(id) {
  const pt = (PKG_TYPES || []).find(x => String(x.id) === String(id));
  const name = pt ? pt.label : 'این مورد';
  if (!await tpConfirm(`«${name}» حذف شود؟`, { danger: true })) return;
  const res = await window.api.packageTypes.delete(id);
  if (!res?.ok) {
    showToast(res?.error || 'این مورد در سوابق استفاده شده و قابل حذف نیست', 'error');
    return;
  }
  _supCatSelectedIds.delete(String(id));
  PKG_TYPES = await window.api.packageTypes.getAll();
  showToast('حذف شد ✓', 'success');
  await renderSuppliers(currentSuppliersSearch());
}

async function _deleteSelectedCatalogItems() {
  const ids = [..._supCatSelectedIds];
  if (!ids.length) return;
  const deletable = [];
  const locked = [];
  for (const idStr of ids) {
    const pt = (PKG_TYPES || []).find(x => String(x.id) === idStr);
    if (!pt) continue;
    const hasRefs = typeof _packageTypeHasReferences === 'function' ? _packageTypeHasReferences(_db, pt.id) : false;
    if (hasRefs) locked.push(pt);
    else deletable.push(pt);
  }
  if (!deletable.length) {
    showToast('موارد انتخاب‌شده در سوابق فروش یا خرید استفاده شده‌اند و برای حفظ آمار قابل حذف نیستند', 'error');
    return;
  }
  const msg = locked.length
    ? `${fa(deletable.length)} مورد بدون سابقه حذف شود؟ (${fa(locked.length)} مورد دارای سابقه فروش/خرید حفظ می‌شوند)`
    : `${fa(deletable.length)} مورد انتخاب‌شده حذف شود؟`;
  if (!await tpConfirm(msg, { danger: true })) return;
  let removed = 0;
  for (const pt of deletable) {
    const res = await window.api.packageTypes.delete(pt.id);
    if (res?.ok) {
      removed++;
      _supCatSelectedIds.delete(String(pt.id));
    }
  }
  PKG_TYPES = await window.api.packageTypes.getAll();
  showToast(
    locked.length
      ? `${fa(removed)} مورد حذف شد ✓ (${fa(locked.length)} مورد دارای سابقه حفظ شد)`
      : `${fa(removed)} مورد حذف شد ✓`,
    'success'
  );
  await renderSuppliers(currentSuppliersSearch());
}

async function _mergeCatalogDuplicatesFromHub() {
  if (typeof mergeDuplicatePkgTypes === 'function') {
    await mergeDuplicatePkgTypes();
    if (currentPage === 'suppliers' && _suppliersTab === 'catalog') {
      await renderSuppliers(currentSuppliersSearch());
    }
  }
}

function _tpSuppliersTab(tab, keepSearch) {
  const next = tab || 'catalog';
  if (!['catalog', 'stock', 'suppliers', 'buys', 'payments', 'debts', 'inbox'].includes(next)) return;
  _suppliersTab = (!_suppliersModuleOn() && next !== 'catalog' && next !== 'stock') ? 'catalog' : next;
  _supCatNewIds = [];
  _supCatOpenIds.clear();
  Object.values(_supLists).forEach(list => { list.open.clear(); list.newIds = []; });
  _suppliersListRenderKey = '';
  const search = keepSearch ? currentSuppliersSearch() : '';
  if (currentPage === 'suppliers') {
    if (typeof setActiveMenu === 'function') setActiveMenu('suppliers');
    if (typeof updatePageTitle === 'function') updatePageTitle();
    renderSuppliers(search);
  } else {
    currentPage = 'suppliers';
    try { localStorage.setItem('tp_last_page', 'suppliers'); } catch (_) {}
    if (location.hash !== '#suppliers') location.hash = 'suppliers';
    if (typeof setActiveMenu === 'function') setActiveMenu('suppliers');
    if (typeof updatePageTitle === 'function') updatePageTitle();
    renderPage();
  }
}

function _supplierBuysMonthHeaderStats(rowsInSlice, allInMonth) {
  const rows = (Array.isArray(allInMonth) && allInMonth.length) ? allInMonth : (rowsInSlice || []);
  let tomanSum = 0;
  const fx = new Map();
  for (const r of rows) {
    const amt = _computePurchaseTotal(r);
    if (_isTomanCurrency(r.currency)) tomanSum += amt;
    else {
      const cur = _moneyCurrency(r.currency);
      fx.set(cur, (fx.get(cur) || 0) + amt);
    }
  }
  return { count: rows.length, tomanSum, fx, partial: false };
}

function _supplierBuysMonthHeaderLabel(mk, stats) {
  const partial = stats.partial ? ' (تا اینجا)' : '';
  let sum = '';
  if (_suppliersSeeMoney()) {
    sum = `جمع ${fmt(stats.tomanSum)} ${_curLabel()}${partial}`;
    if (stats.fx.size) {
      sum += [...stats.fx.entries()].map(([cur, amt]) => ` · ${fmt(amt)} ${escapeHtml(cur)}`).join('');
    }
  }
  return `${DateService.monthLabel({ y: mk.jy, m: mk.jm })} — ${fa(stats.count)} خرید${sum ? ' — ' + sum : ''}`;
}

function _supplierPaymentMonthHeaderStats(rowsInSlice, allInMonth) {
  const rows = (Array.isArray(allInMonth) && allInMonth.length) ? allInMonth : (rowsInSlice || []);
  let tomanSum = 0;
  const fx = new Map();
  for (const r of rows) {
    const amt = Number(r.amount) || 0;
    if (_isTomanCurrency(r.currency)) tomanSum += amt;
    else {
      const cur = _moneyCurrency(r.currency);
      fx.set(cur, (fx.get(cur) || 0) + amt);
    }
  }
  return { count: rows.length, tomanSum, fx, partial: false };
}

function _supplierPaymentMonthHeaderLabel(mk, stats) {
  const partial = stats.partial ? ' (تا اینجا)' : '';
  let sum = '';
  if (_suppliersSeeMoney()) {
    sum = `جمع ${fmt(stats.tomanSum)} ${_curLabel()}${partial}`;
    if (stats.fx.size) {
      sum += [...stats.fx.entries()].map(([cur, amt]) => ` · ${fmt(amt)} ${escapeHtml(cur)}`).join('');
    }
  }
  return `${DateService.monthLabel({ y: mk.jy, m: mk.jm })} — ${fa(stats.count)} پرداخت${sum ? ' — ' + sum : ''}`;
}

function suppliersBuysFiltersHtml() {
  const view = window._suppliersBuysHistoryView || { range: 'all' };
  const ranges = [
    ['all', 'همه'],
    ['this_month', 'این ماه'],
    ['last_month', 'ماه قبل'],
    ['last3', '۳ ماه اخیر'],
    ['year', 'امسال'],
  ];
  const rangeChips = ranges.map(([id, label]) =>
    `<button type="button" class="chip ${view.range === id ? 'active' : ''}" onclick="_setSuppliersBuysRange('${id}')">${escapeHtml(label)}</button>`
  ).join('');
  return `<div class="payments-history-filters" style="margin-bottom:10px">
    <div class="chip-bar payments-history-range">${rangeChips}</div>
  </div>`;
}

function _setSuppliersBuysRange(range) {
  window._suppliersBuysHistoryView = { ...(window._suppliersBuysHistoryView || {}), range: range || 'all' };
  _suppliersListRenderKey = '';
  renderSuppliers(currentSuppliersSearch());
}

function _filterSupplierBuysView(rows) {
  const view = window._suppliersBuysHistoryView || { range: 'all' };
  let list = rows || [];
  if (view.range && view.range !== 'all') {
    const matchFn = typeof _paymentsHistoryRangeMatch === 'function'
      ? _paymentsHistoryRangeMatch
      : null;
    if (matchFn) list = list.filter(r => matchFn(r.date_jalali, view.range));
  }
  return list;
}

function _supplierDisplayName(s) {
  if (!s) return '—';
  return `${s.name || ''} ${s.lname || ''}`.trim() || s.organization_name || '—';
}

const _SUPPLIER_CLIENT_HISTORY = ['packages', 'payments', 'sessions', 'invoices', 'wallet_tx', 'reminders', 'topics', 'key_events'];

function _supplierRemovalPlan(supplier, db) {
  const id = String(supplier.id);
  const hasSupplierHistory = ['purchases', 'expenses', 'stock_moves'].some(key =>
    (db[key] || []).some(row => String(row?.supplier_id) === id));
  const hasClientHistory = !!supplier.is_client || !!supplier.family_id || !!Number(supplier.wallet) ||
    (Array.isArray(supplier.packages) && supplier.packages.length > 0) ||
    _SUPPLIER_CLIENT_HISTORY.some(key => (db[key] || []).some(row => String(row?.student_id) === id));
  return { mode: hasSupplierHistory ? 'archive_only' : hasClientHistory ? 'unlink_supplier' : 'delete' };
}

function _canManageSuppliers() {
  return _teamCan('suppliers') && _teamCanWriteOwnerStudents();
}

async function _loadSupplierRemovalHistory() {
  const paginated = ['students', 'purchases', 'expenses', ..._SUPPLIER_CLIENT_HISTORY.filter(key => BUSINESS_PAGINATED_KEYS.includes(key))];
  const documents = ['stock_moves', ..._SUPPLIER_CLIENT_HISTORY.filter(key => !BUSINESS_PAGINATED_KEYS.includes(key))];
  if (!_sbUser) return [...paginated, ...documents].every(_tpPartLoaded) &&
    (!window._tpLoadedParts || paginated.every(_paginatedCollectionFullyLoaded));
  if (window._initialServerLoadPending) return false;
  try {
    const [, loaded] = await Promise.all([
      _ensureCompleteBusinessParts(paginated), _ensureDocumentParts(documents),
    ]);
    return !!loaded && documents.every(key =>
      _tpPartLoaded(key) || window._tpAvailableParts?.has(key) === false
    ) && paginated.every(_businessPartCompleteAndFresh);
  } catch (error) {
    return false;
  }
}

async function _refreshAfterSupplierChange(workspace) {
  if (workspace !== window._activeDBKey) return;
  allStudents = await window.api.students.getAll();
  if (workspace === window._activeDBKey && currentPage === 'suppliers') await renderSuppliers(currentSuppliersSearch());
}

async function deleteOrArchiveSupplier(id) {
  if (!_canManageSuppliers()) { showToast('دسترسی ویرایش تأمین‌کننده لازم است', 'error'); return; }
  const workspace = window._activeDBKey;
  const find = () => (_db.students || []).find(row => String(row.id) === String(id) && _isSupplierStudent(row));
  const initial = find();
  if (!initial || initial.supplier_archived === true) return;
  if (!await _loadSupplierRemovalHistory()) {
    if (workspace === window._activeDBKey) showToast('سوابق تأمین‌کننده کامل بارگذاری نشد؛ اتصال اینترنت را بررسی کن.', 'error');
    return;
  }
  if (workspace !== window._activeDBKey || !_canManageSuppliers()) return;
  const supplier = find();
  if (!supplier || supplier.supplier_archived === true) return;
  const { mode } = _supplierRemovalPlan(supplier, _db);
  const name = _supplierDisplayName(supplier);
  if (mode === 'archive_only') {
    if (await tpConfirm(`«${name}» سابقهٔ تأمین‌کنندگی دارد و حذف کامل آن ممکن نیست. بایگانی شود؟`)) {
      if (workspace === window._activeDBKey) await toggleSupplierArchive(id, true);
    }
    return;
  }
  if (mode === 'delete' && _isTeamGuest() && !_teamPerm('students') && !_teamPerm('archive')) {
    showToast('دسترسی حذف پرونده لازم است', 'error');
    return;
  }
  const prompt = mode === 'delete'
    ? `تأمین‌کننده «${name}» به‌طور کامل حذف شود؟`
    : `«${name}» همزمان مشتری است؛ فقط از فهرست تأمین‌کنندگان حذف شود (پرونده مشتری حفظ می‌شود)؟`;
  if (!await tpConfirm(prompt, { danger: mode === 'delete' })) return;
  if (workspace !== window._activeDBKey || !_canManageSuppliers()) return;
  const fresh = await _loadSupplierRemovalHistory();
  if (workspace !== window._activeDBKey || !_canManageSuppliers()) return;
  const current = find();
  if (!fresh || !current || current.supplier_archived === true || _supplierRemovalPlan(current, _db).mode !== mode) {
    showToast('اطلاعات تأمین‌کننده تغییر کرده یا کامل نیست. دوباره بررسی کن.', 'error');
    return;
  }
  if (mode === 'delete') {
    if (_isTeamGuest() && !_teamPerm('students') && !_teamPerm('archive')) return;
    await _tpUndoableDelete({
      label: `«${name}» حذف شد`,
      collections: ['students'],
      run: () => window.api.students.delete(current.id),
      refresh: () => _refreshAfterSupplierChange(workspace),
      commit: () => workspace === window._activeDBKey ? _syncToServer() : undefined,
    });
  } else {
    const result = await window.api.students.update({ id: current.id, is_supplier: false });
    if (!result?.ok || workspace !== window._activeDBKey) return;
    showToast('نقش تأمین‌کننده برداشته شد ✓', 'success');
    try { await _syncToServer(); } catch (error) { /* durable local changes retry on sync */ }
  }
  await _refreshAfterSupplierChange(workspace);
}

async function toggleSupplierArchive(id, archive) {
  if (!_canManageSuppliers()) { showToast('دسترسی ویرایش تأمین‌کننده لازم است', 'error'); return; }
  const workspace = window._activeDBKey;
  const supplier = (_db.students || []).find(row => String(row.id) === String(id) && _isSupplierStudent(row));
  const archived = archive === true;
  if (!supplier || (supplier.supplier_archived === true) === archived) return;
  const result = await window.api.students.update({ id: supplier.id, supplier_archived: archived });
  if (!result?.ok || workspace !== window._activeDBKey) return;
  showToast(archived ? 'تأمین‌کننده بایگانی شد ✓' : 'تأمین‌کننده بازگردانی شد ✓', 'success');
  try { await _syncToServer(); } catch (error) { /* durable local changes retry on sync */ }
  await _refreshAfterSupplierChange(workspace);
}

function _setSuppliersArchiveView(archive) {
  _suppliersArchiveView = archive === true;
  _suppliersCategoryFilter = '';
  _suppliersTierFilter = '';
  _suppliersListRenderKey = '';
  renderSuppliers(currentSuppliersSearch());
}

function _supplierCategoryOptionsHtml(selected, suppliers) {
  const cats = new Set();
  suppliers.forEach(s => {
    const c = String(s.supplier_category || '').trim();
    if (c) cats.add(c);
  });
  const opts = ['<option value="">همه دسته‌ها</option>'];
  [...cats].sort((a, b) => a.localeCompare(b, 'fa')).forEach(c => {
    opts.push(`<option value="${escapeHtml(c)}" ${String(selected) === c ? 'selected' : ''}>${escapeHtml(c)}</option>`);
  });
  return opts.join('');
}

function _setSuppliersCategoryFilter(val) {
  _suppliersCategoryFilter = String(val || '').trim();
  _suppliersListRenderKey = '';
  renderSuppliers(currentSuppliersSearch());
}

// خرید، پرداخت و صورتحساب دکمه خودشان را در ردیف باز دارند؛ اینجا فقط کارهای کم‌استفاده می‌آید.
function _supplierRowActionsHtml(s, extra = []) {
  const sid = Number(s.id);
  const archived = s.supplier_archived === true;
  const management = !_canManageSuppliers() ? '' : archived
    ? `<div class="row-menu-item" role="menuitem" onclick="toggleSupplierArchive(${sid},false)">↩ بازگردانی از بایگانی</div>`
    : _supplierRemovalPlan(s, _db).mode === 'archive_only'
      ? `<div class="row-menu-item" role="menuitem" onclick="toggleSupplierArchive(${sid},true)">📦 بایگانی</div>`
      : `<div class="row-menu-item danger" role="menuitem" onclick="deleteOrArchiveSupplier(${sid})">🗑 حذف</div>`;
  return _supMoreMenuHtml(`supplier-menu-${sid}`, [...extra, ['✏️ ویرایش', `openSupplierEditForm(${sid})`]],
    management ? `<div class="row-menu-divider"></div>${management}` : '');
}

function _purchaseRowActionsHtml(p) {
  const menuId = `sup-buy-menu-${p.id}`;
  return `<div class="row-menu">
    <button class="row-menu-btn" type="button" aria-label="عملیات خرید" aria-haspopup="menu" onclick="toggleRowMenu(event,'${menuId}')">⋮</button>
    <div class="row-menu-panel" id="${menuId}" role="menu">
      <div class="row-menu-item" role="menuitem" onclick="openSupplierPurchaseModal(${Number(p.supplier_id) || 'null'}, ${Number(p.id)})">✏️ ویرایش</div>
      <div class="row-menu-item" role="menuitem" onclick="openSupplierOrderShareModal(${Number(p.id)})">📤 ارسال سفارش به تأمین‌کننده</div>
      <div class="row-menu-divider"></div>
      <div class="row-menu-item danger" role="menuitem" onclick="deleteSupplierPurchase(${Number(p.id)})">🗑 حذف</div>
    </div>
  </div>`;
}

function _supplierPaymentRowActionsHtml(e) {
  const menuId = `sup-pay-menu-${e.id}`;
  return `<div class="row-menu">
    <button class="row-menu-btn" type="button" aria-label="عملیات پرداخت" aria-haspopup="menu" onclick="toggleRowMenu(event,'${menuId}')">⋮</button>
    <div class="row-menu-panel" id="${menuId}" role="menu">
      <div class="row-menu-item" role="menuitem" onclick="openSupplierPaymentModal(${Number(e.supplier_id) || 'null'}, ${Number(e.id)})">${e.cheque_handoff ? 'پیگیری واگذاری' : '✏️ ویرایش'}</div>
      <div class="row-menu-divider"></div>
      <div class="row-menu-item danger" role="menuitem" onclick="deleteSupplierPayment(${Number(e.id)})">🗑 حذف</div>
    </div>
  </div>`;
}

function _moneyCell(amount, currency) {
  if (!_suppliersSeeMoney()) return '<span style="color:var(--text3)">—</span>';
  return `<span class="amount amount-paid">${_moneyLabel(amount, currency || _mainCurrency())}</span>`;
}

const SUPPLIER_TIER_META = {
  gold: { icon: '🥇', fa: 'طلایی', cls: 'is-gold' },
  silver: { icon: '🥈', fa: 'نقره‌ای', cls: 'is-silver' },
  bronze: { icon: '🥉', fa: 'برنزی', cls: 'is-bronze' },
};

function _supplierTermsScore(terms) {
  const t = String(terms || '').trim();
  if (!t || t === 'نقدی') return 3;
  if (/۶۰|60|۳۰|30|چکی|اعتباری/.test(t)) return 15;
  if (/۱۵|15/.test(t)) return 11;
  if (/۷|7/.test(t)) return 7;
  return 6;
}

function _computeSupplierRankings(suppliers, purchases) {
  const list = Array.isArray(suppliers) ? suppliers : [];
  const buys = Array.isArray(purchases) ? purchases.filter(p => !p.opening_balance) : [];
  const bySup = new Map();
  const itemMinPrice = new Map();
  const supItemLast = new Map();

  for (const p of buys) {
    const sid = String(p.supplier_id || '');
    if (!sid) continue;
    let st = bySup.get(sid);
    if (!st) { st = { count: 0, total: 0, lastDate: '', itemIds: new Set() }; bySup.set(sid, st); }
    st.count += 1;
    st.total += Number(p.total_amount || 0);
    const d = String(p.date_jalali || '');
    if (d && (!st.lastDate || d > st.lastDate)) st.lastDate = d;
    for (const it of (p.items || [])) {
      const key = it.type_id ? ('t:' + it.type_id) : ('n:' + String(it.name || '').trim().toLowerCase());
      const unit = Number(it.unit_price || 0);
      if (key && key !== 'n:') st.itemIds.add(key);
      if (unit > 0 && key && key !== 'n:') {
        const supKey = sid + '|' + key;
        const prev = supItemLast.get(supKey);
        if (!prev || d >= prev.date) supItemLast.set(supKey, { price: unit, date: d, key });
      }
    }
  }
  const itemSupplierCount = new Map();
  for (const entry of supItemLast.values()) {
    itemSupplierCount.set(entry.key, (itemSupplierCount.get(entry.key) || 0) + 1);
    const cur = itemMinPrice.get(entry.key);
    if (cur == null || entry.price < cur) itemMinPrice.set(entry.key, entry.price);
  }

  let maxTotal = 0;
  let maxCount = 0;
  for (const st of bySup.values()) {
    if (st.total > maxTotal) maxTotal = st.total;
    if (st.count > maxCount) maxCount = st.count;
  }

  const out = new Map();
  for (const s of list) {
    const sid = String(s.id);
    const st = bySup.get(sid) || { count: 0, total: 0, lastDate: '', itemIds: new Set() };
    const rating = Math.max(0, Math.min(5, Math.round(Number(s.supplier_rating) || 0)));
    if (st.count === 0 && rating === 0) {
      out.set(sid, { tier: null, score: 0, rating: 0, reasons: [] });
      continue;
    }

    // ۱) حجم و تداوم خرید (۰..۲۵)
    const volRatio = maxTotal > 0 ? Math.min(1, st.total / maxTotal) : 0;
    const cntRatio = maxCount > 0 ? Math.min(1, st.count / maxCount) : 0;
    const volumeScore = st.count > 0 ? Math.round((volRatio * 15) + (cntRatio * 10)) : 0;

    // ۲) قیمت رقابتی (۰..۲۰)
    let compMatches = 0;
    let compSum = 0;
    for (const [supKey, entry] of supItemLast.entries()) {
      if (!supKey.startsWith(sid + '|')) continue;
      if ((itemSupplierCount.get(entry.key) || 0) < 2) continue;
      const best = itemMinPrice.get(entry.key);
      if (best > 0 && entry.price > 0) {
        compMatches++;
        compSum += Math.min(1, best / entry.price);
      }
    }
    const priceScore = compMatches > 0 ? Math.round((compSum / compMatches) * 20) : 10;

    // ۳) شرایط پرداخت (۳..۱۵)
    const termsScore = _supplierTermsScore(s.payment_terms);

    // ۴) تنوع اقلام و فعالیت (۰..۱۰)
    const varietyScore = Math.min(10, (st.count > 0 ? 4 : 0) + Math.min(6, st.itemIds.size * 2));

    // ۵) شخصیت و خوش‌قولی (۰..۳۰) — اگر ثبت نشده باشد، ۷۰ امتیاز دیگر به ۱۰۰ نرمال می‌شوند
    const base70 = volumeScore + priceScore + termsScore + varietyScore;
    let score = 0;
    if (rating > 0) {
      const charMap = [0, 0, 7, 16, 24, 30];
      score = Math.min(100, base70 + charMap[rating]);
    } else {
      score = Math.min(100, Math.round((base70 / 70) * 100));
    }

    const reasons = [];
    if (rating >= 4) reasons.push(rating === 5 ? 'شخصیت و خوش‌قولی عالی' : 'خوش‌قول و قابل اعتماد');
    else if (rating === 1 || rating === 2) reasons.push('نیاز به احتیاط در خوش‌قولی');
    if (termsScore >= 11) reasons.push('شرایط پرداخت ' + String(s.payment_terms || '').trim());
    if (compMatches > 0 && priceScore >= 17) reasons.push('قیمت رقابتی');
    if (st.count >= 3 || (maxTotal > 0 && st.total >= maxTotal * 0.5)) reasons.push('همکاری مستمر');

    let tier = score >= 72 ? 'gold' : score >= 48 ? 'silver' : 'bronze';
    // تأمین‌کننده با امتیاز شخصیت ۱ یا ۲ هیچ‌وقت طلایی یا نقره‌ای نمی‌شود
    if (rating === 1 || rating === 2) tier = 'bronze';

    out.set(sid, { tier, score, rating, reasons });
  }
  return out;
}

function _supplierTierBadgeHtml(rank) {
  if (!rank) return '';
  const meta = rank.tier ? SUPPLIER_TIER_META[rank.tier] : null;
  const stars = rank.rating > 0 ? `<span class="sup-char-stars" title="شخصیت و خوش‌قولی: ${fa(rank.rating)} از ۵">${'★'.repeat(rank.rating)}</span>` : '';
  if (!meta) return stars;
  const tip = [
    `رتبه ${meta.fa} (امتیاز ${fa(rank.score)} از ۱۰۰)`,
    ...(rank.reasons || []),
  ].join(' · ');
  return `<span class="sup-tier-badge ${meta.cls}" title="${escapeHtml(tip)}">${meta.icon} ${meta.fa}</span>${stars}`;
}

let _suppliersTierFilter = '';
let _suppliersSortBy = 'debt';

function _setSuppliersTierFilter(val) {
  _suppliersTierFilter = String(val || '');
  renderSuppliers();
}

function _setSuppliersSortBy(val) {
  _suppliersSortBy = ['rank', 'debt', 'buy', 'name'].includes(val) ? val : 'debt';
  renderSuppliers();
}

function _supplierBuyStats(purchases, today, dayOf) {
  const out = new Map();
  for (const row of purchases || []) {
    if (!row || row.supplier_id == null || row.deleted_at || row.status === 'cancelled' || row.opening_balance) continue;
    const key = String(row.supplier_id);
    const entry = out.get(key) || { count: 0, lastDays: null, items: new Set() };
    entry.count += 1;
    const day = dayOf(row.date_jalali);
    if (day != null && day <= today && (entry.lastDays == null || today - day < entry.lastDays)) entry.lastDays = today - day;
    for (const item of Array.isArray(row.items) ? row.items : []) {
      const id = item?.type_id != null && item.type_id !== '' ? `#${item.type_id}` : String(item?.name || '').trim();
      if (id) entry.items.add(id);
    }
    out.set(key, entry);
  }
  return out;
}

function _supplierBalanceShortHtml(balance, hasBuys) {
  const n = Number(balance || 0);
  if (!n) return hasBuys ? '<span class="sup-cat-mini-price"><small class="sup-ok">تسویه</small></span>' : '';
  return `<span class="sup-cat-mini-price"><span class="${n > 0 ? 'sup-danger' : 'sup-ok'}">${_supMoneyShort(Math.abs(n))}</span> <small>${n > 0 ? 'بدهی ما' : 'طلب ما'}</small></span>`;
}

function _renderSuppliersTab(search) {
  const q = String(search || '').trim().toLowerCase();
  const allSuppliers = _suppliersForFinance({ includeArchived: true });
  const archivedCount = allSuppliers.filter(s => s.supplier_archived === true).length;
  if (!archivedCount) _suppliersArchiveView = false;
  const viewSuppliers = allSuppliers.filter(s => (s.supplier_archived === true) === _suppliersArchiveView);
  const rankings = _computeSupplierRankings(allSuppliers, _db.purchases || []);
  const showMoney = _suppliersSeeMoney();
  // کسی که مبالغ را نمی‌بیند نباید از ترتیب فهرست بفهمد به چه کسی بدهکاریم.
  const sortBy = !showMoney && ['debt', 'buy'].includes(_suppliersSortBy) ? 'rank' : _suppliersSortBy;
  const canPay = typeof _teamCan !== 'function' || _teamCan('suppliers');
  const summaries = new Map(allSuppliers.map(s => [String(s.id), _supplierListSummary(s.id)]));

  // آمار ۴ کارت بالای صفحه
  let totalBuy = 0, totalDebt = 0, debtCount = 0, viewDebtCount = 0, goldCount = 0, silverCount = 0, bronzeCount = 0;
  let topSup = null, topScore = -1;
  const definedCats = new Set();
  for (const s of allSuppliers) {
    const sid = String(s.id);
    const sum = summaries.get(sid) || { purchaseToman: 0, paidToman: 0, balance: 0 };
    totalBuy += Number(sum.purchaseToman || 0);
    if (Number(sum.balance || 0) > 0) { totalDebt += Number(sum.balance || 0); debtCount++; }
  }
  for (const s of viewSuppliers) {
    const sid = String(s.id);
    const sum = summaries.get(sid) || {};
    const rank = rankings.get(sid);
    if (s.supplier_category) definedCats.add(String(s.supplier_category).trim());
    if (Number(sum.balance || 0) > 0) viewDebtCount++;
    if (rank?.tier === 'gold') goldCount++;
    else if (rank?.tier === 'silver') silverCount++;
    else if (rank?.tier === 'bronze') bronzeCount++;
    if (rank?.score > topScore && (rank.tier || sum.purchaseToman > 0)) {
      topScore = rank.score;
      topSup = { s, rank };
    }
  }

  let suppliers = viewSuppliers;
  if (_suppliersCategoryFilter) {
    suppliers = suppliers.filter(s => String(s.supplier_category || '') === _suppliersCategoryFilter);
  }
  if (_suppliersTierFilter === 'debt') {
    suppliers = suppliers.filter(s => Number(summaries.get(String(s.id))?.balance || 0) > 0);
  } else if (_suppliersTierFilter) {
    suppliers = suppliers.filter(s => (rankings.get(String(s.id))?.tier || '') === _suppliersTierFilter);
  }
  if (q) {
    suppliers = suppliers.filter(s => {
      const blob = `${s.name} ${s.lname} ${s.phone} ${s.organization_name} ${s.supplier_category} ${s.contact_name || ''}`.toLowerCase();
      return blob.includes(q);
    });
  }
  suppliers = suppliers.slice().sort((a, b) => {
    const sa = summaries.get(String(a.id)) || {};
    const sb = summaries.get(String(b.id)) || {};
    if (sortBy === 'debt') {
      const da = Number(sa.balance || 0), db = Number(sb.balance || 0);
      if (db !== da) return db - da;
    } else if (sortBy === 'buy') {
      const ba = Number(sa.purchaseToman || 0), bb = Number(sb.purchaseToman || 0);
      if (bb !== ba) return bb - ba;
    }
    if (sortBy === 'rank' || sortBy === 'debt') {
      const ra = rankings.get(String(a.id))?.score || 0;
      const rb = rankings.get(String(b.id))?.score || 0;
      if (rb !== ra) return rb - ra;
    }
    return _supplierDisplayName(a).localeCompare(_supplierDisplayName(b), 'fa');
  });
  const view = _supListView('suppliers', suppliers.map(s => String(s.id)),
    [q, _suppliersTierFilter, _suppliersCategoryFilter, sortBy, _suppliersArchiveView].join('|'),
    !!q, !q && !_suppliersTierFilter && !_suppliersCategoryFilter);
  // تغییر نقش گروهی: همان ابزار پرونده‌ها (app.js). ترتیب باید همان ترتیب روی صفحه باشد تا Shift درست کار کند.
  _stuBulkRoleSetList([...new Set([...view.ids, ...suppliers.map(s => String(s.id))])], allSuppliers.map(s => s.id));
  const roleMode = _stuBulkRoleMode;

  const cur = _curLabel();
  const kpiCards = [
    `<button type="button" class="sup-kpi-card${_suppliersTierFilter === '' ? ' is-active' : ''}" onclick="_setSuppliersTierFilter('')">
      <span class="sup-kpi-label">${_suppliersArchiveView ? 'تأمین‌کنندگان بایگانی‌شده' : 'تأمین‌کنندگان فعال'}</span>
      <strong class="sup-kpi-val">${fa(viewSuppliers.length)} <small>نفر</small></strong>
      ${goldCount ? `<span class="sup-kpi-sub">🥇 ${fa(goldCount)} طلایی</span>` : ''}
    </button>`,
    ...(showMoney ? [
      `<div class="sup-kpi-card">
        <span class="sup-kpi-label">جمع کل خرید</span>
        <strong class="sup-kpi-val is-green">${fmt(totalBuy)}</strong>
        <span class="sup-kpi-sub">${escapeHtml(cur)} · کل خریدهای ثبت‌شده</span>
      </div>`,
      `<button type="button" class="sup-kpi-card${_suppliersTierFilter === 'debt' ? ' is-active' : ''}" onclick="_setSuppliersTierFilter('${_suppliersTierFilter === 'debt' ? '' : 'debt'}')">
        <span class="sup-kpi-label">بدهی باز ما</span>
        <strong class="sup-kpi-val ${totalDebt > 0 ? 'is-danger' : 'is-green'}">${totalDebt > 0 ? fmt(totalDebt) : 'تسویه ✓'}</strong>
        <span class="sup-kpi-sub">${debtCount ? `${fa(debtCount)} نفر · کلیک برای فیلتر` : 'بدهی بازی نداریم'}</span>
      </button>`,
    ] : []),
    topSup
      ? `<button type="button" class="sup-kpi-card" onclick="openSupplierTransactions(${Number(topSup.s.id)})">
          <span class="sup-kpi-label">برترین تأمین‌کننده</span>
          <strong class="sup-kpi-val sup-kpi-name">${escapeHtml(_supplierDisplayName(topSup.s))}</strong>
          <span class="sup-kpi-sub">${topSup.rank?.tier ? `${SUPPLIER_TIER_META[topSup.rank.tier].icon} ${SUPPLIER_TIER_META[topSup.rank.tier].fa} · امتیاز ${fa(topSup.rank.score)}` : 'کلیک برای جزئیات'}</span>
        </button>`
      : `<div class="sup-kpi-card">
          <span class="sup-kpi-label">برترین تأمین‌کننده</span>
          <strong class="sup-kpi-val">—</strong>
          <span class="sup-kpi-sub">پس از ثبت خرید مشخص می‌شود</span>
        </div>`,
  ].join('');

  const chip = (val, label, count) => `<button type="button" class="sup-filter-chip${_suppliersTierFilter === val ? ' active' : ''}" aria-pressed="${_suppliersTierFilter === val}" onclick="_setSuppliersTierFilter('${val}')">${label}${count != null ? ` <span>${fa(count)}</span>` : ''}</button>`;
  const chipsHtml = [
    chip('', 'همه', viewSuppliers.length),
    ...(goldCount || _suppliersTierFilter === 'gold' ? [chip('gold', '🥇 طلایی', goldCount)] : []),
    ...(silverCount || _suppliersTierFilter === 'silver' ? [chip('silver', '🥈 نقره‌ای', silverCount)] : []),
    ...(bronzeCount || _suppliersTierFilter === 'bronze' ? [chip('bronze', '🥉 برنزی', bronzeCount)] : []),
    ...(showMoney && (viewDebtCount || _suppliersTierFilter === 'debt') ? [chip('debt', '🔴 بدهی باز', viewDebtCount)] : []),
  ].join('');

  let html = `${suppliersTabsHtml('suppliers')}
    <div class="sup-kpi-grid">${kpiCards}</div>
    <div class="table-card supplier-list-table">
      <div class="sup-toolbar">
        <div class="sup-filter-chips" role="group" aria-label="فیلتر تأمین‌کنندگان">${chipsHtml}</div>
        <div class="sup-toolbar-controls">
          ${archivedCount ? `<button type="button" class="sup-filter-chip${_suppliersArchiveView ? ' active' : ''}" aria-pressed="${_suppliersArchiveView}"
            onclick="_setSuppliersArchiveView(${!_suppliersArchiveView})">بایگانی‌شده‌ها (${fa(archivedCount)})</button>` : ''}
          ${definedCats.size ? `<select class="form-select sup-compact-select" aria-label="فیلتر دسته" onchange="_setSuppliersCategoryFilter(this.value)">${_supplierCategoryOptionsHtml(_suppliersCategoryFilter, viewSuppliers)}</select>` : ''}
          <select class="form-select sup-compact-select" aria-label="مرتب‌سازی" onchange="_setSuppliersSortBy(this.value)">
            ${showMoney ? `<option value="debt" ${sortBy === 'debt' ? 'selected' : ''}>بیشترین بدهی ما</option>` : ''}
            <option value="rank" ${sortBy === 'rank' ? 'selected' : ''}>بهترین رتبه</option>
            ${showMoney ? `<option value="buy" ${sortBy === 'buy' ? 'selected' : ''}>بیشترین خرید</option>` : ''}
            <option value="name" ${sortBy === 'name' ? 'selected' : ''}>حروف الفبا</option>
          </select>
          ${!roleMode && viewSuppliers.length && !_teamAccessSession() ? '<button type="button" class="sup-filter-chip" onclick="startStudentsBulkRole(\'suppliers\')">☑ تغییر نقش گروهی</button>' : ''}
        </div>
      </div>
      ${roleMode ? studentsBulkRoleBarHtml() : ''}`;

  const byId = new Map(suppliers.map(s => [String(s.id), s]));
  const emptySum = { purchaseToman: 0, paidToman: 0, balance: 0 };
  const todayNum = _jalaliDayNum(_formatJalali(..._todayJalali()));
  const buyStats = _supplierBuyStats(_db.purchases, todayNum, _jalaliDayNum);
  _supLists.suppliers.body = id => {
    const s = byId.get(id);
    if (!s) return '';
    const sid = Number(s.id);
    const sum = summaries.get(id) || emptySum;
    const active = s.supplier_archived !== true;
    const balance = Number(sum.balance || 0);
    const stats = buyStats.get(id);
    const facts = [
      showMoney && balance ? _supFactHtml(balance > 0 ? 'بدهی ما' : 'طلب ما', fmt(Math.abs(balance))) : '',
      showMoney && sum.purchaseToman ? _supFactHtml('جمع خرید', _supMoneyShort(sum.purchaseToman)) : '',
      showMoney && sum.paidToman ? _supFactHtml('پرداخت‌شده', _supMoneyShort(sum.paidToman)) : '',
      stats?.items.size ? _supFactHtml('کالاها', `${fa(stats.items.size)} قلم`) : '',
    ].join('');
    const notes = [
      _supplierTierBadgeHtml(rankings.get(id)),
      `شرایط پرداخت: ${escapeHtml(s.payment_terms || 'نقدی')}`,
      s.contact_name ? `👤 ${escapeHtml(s.contact_name)}` : '', s.phone ? `📞 <bdi>${escapeHtml(s.phone)}</bdi>` : '',
    ].filter(Boolean);
    const more = [
      active && _canBudgetPurchase() ? ['🎯 خرید با بودجه', `openBudgetPurchaseModal(${sid})`] : null,
      canPay && active && !(balance > 0) ? ['💳 ثبت پرداخت', `openSupplierPaymentModal(${sid})`] : null,
    ].filter(Boolean);
    return `${facts ? `<div class="sup-cat-facts">${facts}</div>` : ''}
      <div class="sup-cat-notes">${notes.map(note => `<span>${note}</span>`).join('')}</div>
      <div class="sup-cat-view-actions">
        ${active ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openSupplierPurchaseModal(${sid})">+ خرید</button>` : ''}
        ${canPay && active && balance > 0 ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openSupplierPaymentModal(${sid})">💳 پرداخت</button>` : ''}
        ${_priceAllowed() ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openSupplierPrices(${sid})">📄 لیست قیمت</button>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" onclick="openSupplierTransactions(${sid})">📑 صورتحساب</button>
        ${_supplierRowActionsHtml(s, more)}
      </div>`;
  };
  html += _supListFoldHtml(view, 'تأمین‌کننده');
  if (!suppliers.length) {
    html += `<div class="empty"><span>🏭</span>${viewSuppliers.length ? 'تأمین‌کننده‌ای با این فیلتر پیدا نشد' : 'تأمین‌کنندهٔ فعالی وجود ندارد'}</div>`;
  } else {
    html += `<div class="sup-mini-list">${view.ids.map(id => {
      const s = byId.get(id);
      const dName = _supplierDisplayName(s);
      const stats = buyStats.get(id);
      const marginRule = _supplierMarginRule(s);
      const plInfo = _supplierPriceListAgeInfo(s);
      const plPart = plInfo ? `<span class="sup-cat-part${plInfo.stale ? ' sup-price-stale' : ''}">📋 لیست قیمت: ${plInfo.days != null && plInfo.days > 0 ? _supDaysAgo(plInfo.days) : escapeHtml(DateService.disp(plInfo.date))}</span>` : '';
      const marginPart = marginRule.pct > 0 ? `<span class="sup-cat-part">📈 سود +${fa(marginRule.pct)}٪</span>` : '';
      const head = `
        <span class="sup-avatar" aria-hidden="true">${escapeHtml((dName || 'ت').trim().charAt(0))}</span>
        <span class="sup-cat-mini-text"><b>${escapeHtml(dName)}</b>
          <small>${_supLists.suppliers.newIds.includes(id) ? '<span class="sup-cat-new">تازه</span>' : ''}${[stats ? `${fa(stats.count)} خرید` : 'هنوز خریدی ندارد', stats?.lastDays != null ? `آخرین: ${_supDaysAgo(stats.lastDays)}` : '', s.supplier_category ? `📁 ${escapeHtml(s.supplier_category)}` : ''].filter(Boolean).map(part => `<span class="sup-cat-part">${part}</span>`).join('')}${plPart}${marginPart}</small></span>
        ${showMoney ? _supplierBalanceShortHtml((summaries.get(id) || emptySum).balance, !!stats) : ''}`;
      return roleMode
        ? `<div class="sup-mini-row sup-role-row" onclick="_stuBulkRoleToggle(event,${Number(id)})"><div class="sup-cat-toggle">${_stuBulkRoleCheckHtml(s)}${head}</div></div>`
        : _supListRowHtml('suppliers', id, '', '', head);
    }).join('')}</div>`;
  }
  html += `${_supListPagerHtml('suppliers', view)}</div>`;
  return html;
}

async function _renderSuppliersBuysTab(search) {
  let purchases = await window.api.purchases.getAll();
  const supById = new Map((_db.students || []).map(s => [String(s.id), _supplierDisplayName(s)]));
  const supNameOf = p => (p?.supplier_id != null && supById.get(String(p.supplier_id))) || p?.supplier_name || _supplierDisplayName({ name: p?.name, lname: p?.lname });
  const q = String(search || '').trim().toLowerCase();
  if (q) {
    purchases = purchases.filter(p => {
      const blob = `${supNameOf(p)} ${p.name || ''} ${p.lname || ''} ${_purchaseItemsSummary(p)} ${p.note || ''} ${p.invoice_no || ''}`.toLowerCase();
      return blob.includes(q);
    });
  }
  purchases = _filterSupplierBuysView(purchases);
  purchases = _sortPurchasesNewestFirst(purchases);
  _syncSuppliersListShown('buys', `${search}\x1e${(window._suppliersBuysHistoryView || {}).range || 'all'}`);
  const slice = _visibleSuppliersSlice('buys', purchases);
  const showMoney = _suppliersSeeMoney();
  const colSpan = showMoney ? 8 : 6;
  const buildLayout = typeof _buildIncomeMonthLayout === 'function' ? _buildIncomeMonthLayout : null;

  let html = `${suppliersTabsHtml('buys')}${suppliersBuysFiltersHtml()}<div class="table-card tbl-responsive supplier-buys-table">
    <div class="table-header payments-history-header" style="flex-wrap:wrap;gap:8px">
      <span class="title">🛍 تاریخچه خرید از تامین‌کنندگان (${fa(purchases.length)} مورد)</span>
      <button class="btn btn-primary btn-sm" type="button" title="خرید جدید" onclick="openSupplierPurchaseModal()">+</button>
    </div>`;

  if (!purchases.length) {
    html += `<div class="empty"><span>🛍</span>خریدی از تامین‌کنندگان ثبت نشده</div>`;
  } else if (buildLayout) {
    const layout = buildLayout(slice.rows, purchases, 'date_jalali', _supplierBuysMonthHeaderStats);
    html += '<table><thead><tr>' +
      '<th>تامین‌کننده</th><th>اقلام</th>' +
      (showMoney ? '<th>جمع</th>' : '') +
      '<th>تاریخ / سررسید</th><th>فاکتور</th><th>یادداشت</th><th>عملیات</th>' +
      '</tr></thead><tbody>';
    for (const block of layout) {
      if (block.kind === 'month') {
        html += `<tr class="payments-month-row"><td colspan="${colSpan}">${escapeHtml(_supplierBuysMonthHeaderLabel(block.mk, block.stats))}</td></tr>`;
        continue;
      }
      const p = block.p;
      html += `<tr id="sup-purchase-row-${p.id}">
        <td data-label="تامین‌کننده" style="font-weight:500">${escapeHtml(supNameOf(p))}</td>
        <td data-label="اقلام" style="font-size:12px">${escapeHtml(_purchaseItemsSummary(p))}</td>
        ${showMoney ? `<td data-label="جمع">${_moneyCell(_computePurchaseTotal(p), p.currency)}</td>` : ''}
        <td data-label="تاریخ" style="color:var(--text2);font-size:12px">
          <div>خرید: ${DateService.disp(p.date_jalali) || '—'}</div>
          <div style="font-size:10px;margin-top:2px">سررسید: ${DateService.disp(p.due_date_jalali || p.due_date) || '—'}</div>
        </td>
        <td data-label="فاکتور">${escapeHtml(p.invoice_no || '—')}</td>
        <td data-label="یادداشت" style="font-size:11px;color:var(--text3)">${escapeHtml(p.note || '')}</td>
        <td data-label="عملیات">${_purchaseRowActionsHtml(p)}</td>
      </tr>`;
    }
    html += '</tbody></table>';
  } else {
    html += '<table><tbody>';
    for (const p of slice.rows) {
      html += `<tr id="sup-purchase-row-${p.id}">
        <td data-label="تامین‌کننده">${escapeHtml(supNameOf(p))}</td>
        <td data-label="اقلام">${escapeHtml(_purchaseItemsSummary(p))}</td>
        ${showMoney ? `<td data-label="جمع">${_moneyCell(_computePurchaseTotal(p), p.currency)}</td>` : ''}
        <td data-label="تاریخ">${DateService.disp(p.date_jalali) || '—'}</td>
        <td data-label="عملیات">${_purchaseRowActionsHtml(p)}</td>
      </tr>`;
    }
    html += '</tbody></table>';
  }
  html += `${_suppliersMoreButtonHtml('buys', slice.remaining)}</div>`;
  return html;
}

function _renderSuppliersPaymentsTab(search) {
  const q = String(search || '').trim().toLowerCase();
  const supplierById = new Map(_suppliersForFinance({ includeArchived: true }).map(s => [String(s.id), s]));
  let expenses = (_db.expenses || []).filter(e => e && e.source === 'supplier_payment');
  expenses = expenses.map(e => {
    const sup = supplierById.get(String(e.supplier_id));
    return {
      ...e,
      name: sup ? sup.name : '',
      lname: sup ? sup.lname : '',
      supplier_name: sup ? _supplierDisplayName(sup) : '—',
      account_label: ((_db.financial_accounts || []).find(a => String(a.id) === String(e.account_id)) || {}).name || '',
    };
  });
  if (q) {
    expenses = expenses.filter(e => {
      const blob = `${e.supplier_name} ${e.note || ''} ${e.description || ''} ${e.payment_method || ''}`.toLowerCase();
      return blob.includes(q);
    });
  }
  if (typeof _sortPaymentsNewestFirst === 'function') {
    expenses = _sortPaymentsNewestFirst(expenses.map(e => ({ ...e, date_jalali: e.date_jalali })));
  } else {
    expenses = expenses.slice().sort((a, b) => _jalaliKey(b.date_jalali) - _jalaliKey(a.date_jalali) || Number(b.id) - Number(a.id));
  }
  _syncSuppliersListShown('payments', search);
  const slice = _visibleSuppliersSlice('payments', expenses);
  const showMoney = _suppliersSeeMoney();
  const buildLayout = typeof _buildIncomeMonthLayout === 'function' ? _buildIncomeMonthLayout : null;
  const colSpan = showMoney ? 7 : 5;

  const allSupPayments = (_db.expenses || []).filter(e => e && e.source === 'supplier_payment');
  let totalPaid = 0, pendingChqSum = 0, pendingChqCount = 0;
  for (const e of allSupPayments) {
    if (e.cheque && Number(e.cheque.status) === 0 && !e.cheque_handoff) {
      pendingChqCount++;
      pendingChqSum += Number(e.cheque.amount || 0);
    } else if (!e.cheque || Number(e.cheque.status) === 1) {
      totalPaid += Number(e.amount || 0);
    }
  }
  let totalDebt = 0, debtCount = 0;
  for (const s of _suppliersForFinance({ includeArchived: true })) {
    const bal = Number(_supplierListSummary(s.id)?.balance || 0);
    if (bal > 0) { totalDebt += bal; debtCount++; }
  }
  const cur = _curLabel();
  const kpiHtml = showMoney ? `<div class="sup-kpi-grid">
    <div class="sup-kpi-card">
      <span class="sup-kpi-label">جمع پرداخت‌شده</span>
      <strong class="sup-kpi-val is-green">${fmt(totalPaid)}</strong>
      <span class="sup-kpi-sub">${escapeHtml(cur)} · ${fa(allSupPayments.length)} پرداخت ثبت‌شده</span>
    </div>
    <button type="button" class="sup-kpi-card" onclick="_tpSuppliersTab('debts',1)">
      <span class="sup-kpi-label">بدهی باز ما</span>
      <strong class="sup-kpi-val ${totalDebt > 0 ? 'is-danger' : 'is-green'}">${totalDebt > 0 ? fmt(totalDebt) : 'تسویه ✓'}</strong>
      <span class="sup-kpi-sub">${debtCount ? `${fa(debtCount)} تأمین‌کننده · مشاهده مانده‌ها` : 'بدهی بازی نداریم'}</span>
    </button>
    <button type="button" class="sup-kpi-card" onclick="openFinanceDestination('cheques')">
      <span class="sup-kpi-label">چک پرداختی در جریان</span>
      <strong class="sup-kpi-val">${pendingChqCount ? fmt(pendingChqSum) : '۰'}</strong>
      <span class="sup-kpi-sub">${pendingChqCount ? `${fa(pendingChqCount)} فقره · مشاهده صف چک‌ها` : 'چک پرداختی بازی نداریم'}</span>
    </button>
  </div>` : '';

  let html = `${suppliersTabsHtml('payments')}${kpiHtml}<div class="table-card tbl-responsive supplier-payments-table">
    <div class="table-header payments-history-header sup-pay-header">
      <span class="title">💸 پرداخت به تامین‌کنندگان (${fa(expenses.length)} مورد)</span>
      <button class="btn btn-primary btn-sm" type="button" onclick="openSupplierPaymentModal()">+ ثبت پرداخت</button>
    </div>`;

  if (!expenses.length) {
    html += `<div class="empty sup-empty-cta">
      <span>💸</span>
      <strong>هنوز پرداختی به تأمین‌کنندگان ثبت نشده</strong>
      <p>پرداخت‌های نقدی، کارت‌به‌کارت و چکی به تأمین‌کنندگان اینجا ثبت و خودکار از مانده بدهی کم می‌شود.</p>
      <button class="btn btn-primary btn-sm" type="button" onclick="openSupplierPaymentModal()">+ ثبت اولین پرداخت</button>
    </div>`;
  } else if (buildLayout) {
    const layout = buildLayout(slice.rows, expenses, 'date_jalali', _supplierPaymentMonthHeaderStats);
    html += `<table><thead><tr>
      <th>تامین‌کننده</th><th>تاریخ</th>${showMoney ? '<th>مبلغ</th>' : ''}<th>حساب</th><th>روش</th><th>یادداشت</th><th>عملیات</th>
    </tr></thead><tbody>`;
    for (const block of layout) {
      if (block.kind === 'month') {
        html += `<tr class="payments-month-row"><td colspan="${colSpan}">${escapeHtml(_supplierPaymentMonthHeaderLabel(block.mk, block.stats))}</td></tr>`;
        continue;
      }
      const e = block.p;
      html += `<tr>
        <td data-label="تامین‌کننده" style="font-weight:500">${escapeHtml(e.supplier_name)}</td>
        <td data-label="تاریخ">${DateService.disp(e.date_jalali) || '—'}</td>
        ${showMoney ? `<td data-label="مبلغ">${_moneyCell(e.cheque?.amount ?? e.amount, e.currency)}</td>` : ''}
        <td data-label="حساب" style="font-size:12px;color:var(--text2)">${escapeHtml(e.account_label || '—')}</td>
        <td data-label="روش" style="font-size:12px">${escapeHtml(e.payment_method || '—')}${e.cheque_handoff ? escapeHtml(CHEQUE_HANDOFF_STATUS[e.cheque_handoff.status] || '') + ' · ' : ''}${e.cheque ? chequeStatusHtml(e.cheque) : ''}</td>
        <td data-label="یادداشت" style="font-size:11px;color:var(--text3)">${escapeHtml(e.note || e.description || '')}</td>
        <td data-label="عملیات">${_supplierPaymentRowActionsHtml(e)}</td>
      </tr>`;
    }
    html += '</tbody></table>';
  } else {
    html += `<table><thead><tr>
      <th>تامین‌کننده</th><th>تاریخ</th>${showMoney ? '<th>مبلغ</th>' : ''}<th>حساب</th><th>روش</th><th>یادداشت</th><th>عملیات</th>
    </tr></thead><tbody>`;
    for (const e of slice.rows) {
      html += `<tr>
        <td data-label="تامین‌کننده" style="font-weight:500">${escapeHtml(e.supplier_name)}</td>
        <td data-label="تاریخ">${DateService.disp(e.date_jalali) || '—'}</td>
        ${showMoney ? `<td data-label="مبلغ">${_moneyCell(e.cheque?.amount ?? e.amount, e.currency)}</td>` : ''}
        <td data-label="حساب" style="font-size:12px;color:var(--text2)">${escapeHtml(e.account_label || '—')}</td>
        <td data-label="روش" style="font-size:12px">${escapeHtml(e.payment_method || '—')}${e.cheque_handoff ? escapeHtml(CHEQUE_HANDOFF_STATUS[e.cheque_handoff.status] || '') + ' · ' : ''}${e.cheque ? chequeStatusHtml(e.cheque) : ''}</td>
        <td data-label="یادداشت" style="font-size:11px;color:var(--text3)">${escapeHtml(e.note || e.description || '')}</td>
        <td data-label="عملیات">${_supplierPaymentRowActionsHtml(e)}</td>
      </tr>`;
    }
    html += '</tbody></table>';
  }
  html += `${_suppliersMoreButtonHtml('payments', slice.remaining)}</div>`;
  return html;
}

function _renderSuppliersDebtsTab(search) {
  const q = String(search || '').trim().toLowerCase();
  let rows = _suppliersForFinance({ includeArchived: true }).map(s => {
    const sum = _supplierListSummary(s.id);
    return { ...s, ...sum };
  });
  if (q) {
    rows = rows.filter(s => `${s.name} ${s.lname} ${s.phone}`.toLowerCase().includes(q));
  }
  rows.sort((a, b) => Number(b.balance) - Number(a.balance));
  _syncSuppliersListShown('debts', search);
  const slice = _visibleSuppliersSlice('debts', rows);
  const showMoney = _suppliersSeeMoney();

  let html = `${suppliersTabsHtml('debts')}<div class="table-card tbl-responsive supplier-debts-table">
    <div class="table-header"><span class="title">📋 مانده حساب تأمین‌کنندگان (${fa(rows.length)} نفر)</span></div>`;

  if (!slice.rows.length) {
    html += `<div class="empty"><span>✓</span>حسابی برای نمایش وجود ندارد</div>`;
  } else {
    html += `<table><thead><tr>
      <th>تامین‌کننده</th><th>تماس</th>
      ${showMoney ? '<th>جمع خرید</th><th>پرداخت‌شده</th><th>بدهی ما</th>' : ''}
      <th>عملیات</th>
    </tr></thead><tbody>`;
    for (const s of slice.rows) {
      html += `<tr>
        <td data-label="تامین‌کننده" style="font-weight:500"><button class="btn btn-ghost btn-sm" onclick="openSupplierTransactions(${Number(s.id)})">${escapeHtml(_supplierDisplayName(s))}</button></td>
        <td data-label="تماس">${escapeHtml(s.phone || '—')}</td>
        ${showMoney ? `<td data-label="جمع خرید">${_moneyCell(s.purchaseToman, _mainCurrency())}</td>` : ''}
        ${showMoney ? `<td data-label="پرداخت‌شده">${_moneyCell(s.paidToman, _mainCurrency())}</td>` : ''}
        ${showMoney ? `<td data-label="بدهی ما">${balanceHtml(s.balance, true)}</td>` : ''}
        <td data-label="عملیات">
          ${s.supplier_archived === true ? 'بایگانی‌شده' : `<button class="btn btn-primary btn-sm" type="button" onclick="openSupplierPaymentModal(${Number(s.id)})">💸 پرداخت</button>`}
        </td>
      </tr>`;
    }
    html += '</tbody></table>';
  }
  html += `${_suppliersMoreButtonHtml('debts', slice.remaining)}</div>`;
  return html;
}

function _productSupplierSummaryMap(purchases, students) {
  const byProd = new Map();
  const nameOf = sid => {
    const s = (students || []).find(x => String(x.id) === String(sid));
    return s ? [s.name, s.lname].filter(Boolean).join(' ').trim() : '';
  };
  for (const pur of (purchases || [])) {
    if (!pur || pur.deleted_at || !pur.supplier_id) continue;
    const sid = String(pur.supplier_id);
    const items = Array.isArray(pur.items) ? pur.items : [];
    for (const it of items) {
      if (!it || it.type_id == null || it.type_id === '') continue;
      const pid = String(it.type_id);
      const price = Math.max(0, Math.round(Number(it.unit_price) || 0));
      let rec = byProd.get(pid);
      if (!rec) { rec = { suppliers: new Map() }; byProd.set(pid, rec); }
      let srec = rec.suppliers.get(sid);
      if (!srec) {
        srec = { supplierId: Number(pur.supplier_id) || pur.supplier_id, name: nameOf(sid), count: 0, minPrice: Infinity, lastPrice: 0, lastDate: '' };
        rec.suppliers.set(sid, srec);
      }
      srec.count += 1;
      if (price > 0 && price < srec.minPrice) srec.minPrice = price;
      if (price > 0 && (!srec.lastDate || String(pur.date_jalali || '') >= srec.lastDate)) {
        srec.lastDate = String(pur.date_jalali || '');
        srec.lastPrice = price;
      }
    }
  }
  const out = new Map();
  for (const [pid, rec] of byProd.entries()) {
    const list = [...rec.suppliers.values()].filter(x => x.name);
    if (!list.length) continue;
    const mostFrequent = list.slice().sort((a, b) => (b.count - a.count) || (a.minPrice - b.minPrice))[0];
    const withPrice = list.filter(x => Number.isFinite(x.minPrice) && x.minPrice > 0);
    const cheapest = withPrice.length ? withPrice.slice().sort((a, b) => a.minPrice - b.minPrice)[0] : null;
    out.set(pid, {
      mostFrequent,
      cheapest,
      defaultSupplierId: mostFrequent.supplierId,
    });
  }
  return out;
}

function _quickBuyForCatalogItem(typeId, supplierId) {
  return openSupplierPurchaseModal(supplierId || null, null, { type_id: typeId });
}

async function _renderSuppliersCatalogTab(search) {
  if (typeof _loadInvoiceProfiles === 'function' && _moduleEnabled('invoices')) await _loadInvoiceProfiles();
  const canFinance = typeof _canViewFinanceMargin === 'function' ? _canViewFinanceMargin() : !_teamAccessSession();
  const showBuys = _suppliersModuleOn() && canFinance;
  PKG_TYPES = await window.api.packageTypes.getAll();
  const lastBuys = showBuys && typeof _lastPurchasePrices === 'function' ? _lastPurchasePrices() : new Map();
  const policy = canFinance && typeof _financePolicy === 'function' ? _financePolicy() : undefined;
  const minMarginPct = policy ? policy.min_margin_pct : undefined;
  const slowState = typeof _serviceCatalogSlowState === 'function'
    ? _serviceCatalogSlowState(canFinance, lastBuys, window._svcSlowThresholdDays || 90)
    : { items: [], byId: new Map(), html: '' };
  const orphanGroups = typeof _orphanPackageTypeGroups === 'function' ? _orphanPackageTypeGroups() : [];
  const mainCur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';

  // آمار فروش واقعی هر قلم از روی پکیج‌های ثبت‌شده
  const salesStats = new Map();
  const [todayY, todayM, todayD] = _todayJalali();
  const todayNum = _jalaliDayNum(_formatJalali(todayY, todayM, todayD));
  const monthStart = todayNum - todayD + 1;
  for (const pkg of (_db.packages || [])) {
    if (!pkg || pkg.deleted_at || pkg.voided || pkg.status === 'void') continue;
    const key = String(pkg.type_id ?? '');
    if (!key) continue;
    const prev = salesStats.get(key) || { count: 0, total: 0, paid: 0, qty: 0, qty90: 0, month: 0, lastDay: null, lastPrice: 0, buyers: new Set() };
    const inMain = _moneyCurrency(pkg.currency) === mainCur;
    const amount = inMain ? Number(pkg.total_amount || 0) - Number(pkg.tax_amount || 0) : 0; // مالیات، فروش نیست
    const day = _jalaliDayNum(pkg.start_date);
    if (pkg.sale_return) { // مرجوعی از تعداد و مبلغ فروش کم می‌شود ولی خودش فروش یا «آخرین فروش» نیست
      const back = Number(pkg.quantity) || 0;
      Object.assign(prev, { qty: prev.qty + back, total: prev.total + amount, qty90: prev.qty90 + (day != null && day <= todayNum && todayNum - day < 90 ? back : 0) });
      salesStats.set(key, prev);
      continue;
    }
    const quantity = Number(pkg.quantity) > 0 ? Number(pkg.quantity) : 1;
    prev.count += 1;
    prev.qty += quantity;
    prev.total += amount;
    if (amount > 0) prev.paid += 1;
    if (pkg.student_id != null) prev.buyers.add(String(pkg.student_id));
    if (day != null && day <= todayNum) {
      if (todayNum - day < 90) prev.qty90 += quantity;
      if (day >= monthStart) prev.month += 1;
      if (prev.lastDay == null || day >= prev.lastDay) {
        prev.lastDay = day;
        if (amount > 0) prev.lastPrice = Math.round(amount / quantity);
      }
    }
    prev.lastDays = prev.lastDay == null ? null : todayNum - prev.lastDay;
    salesStats.set(key, prev);
  }
  const pace = _salesPaceMap(_db.packages, _db.purchases, todayNum, _jalaliDayNum);
  salesStats.forEach((stat, id) => { stat.daily = pace.get(id)?.daily || 0; });
  const supplierNameById = id => {
    if (!id) return '';
    const s = (_db.students || []).find(x => String(x.id) === String(id));
    return s ? [s.name, s.lname].filter(Boolean).join(' ').trim() : '';
  };
  const prodSupMap = _suppliersModuleOn()
    ? _productSupplierSummaryMap(_db.purchases || [], _db.students || [])
    : new Map();

  let serviceCount = 0, productCount = 0, noPriceCount = 0, noPriceProducts = 0, lowMarginCount = 0, totalSalesCount = 0;
  let topSeller = null;
  const enriched = (PKG_TYPES || []).map(pt => {
    const kind = typeof _pkgTypeItemKind === 'function' ? _pkgTypeItemKind(pt.item_kind) : '';
    const price = _pkgTypePrice(pt.price);
    const buyInfo = lastBuys.get(String(pt.id));
    const marginState = canFinance && typeof _serviceCatalogMarginState === 'function'
      ? _serviceCatalogMarginState(pt.id, price, buyInfo, policyMinMarginFor(policy, pt.category), 0, pt)
      : { rowClass: '', html: '' };
    const marginPct = canFinance && price > 0 ? profitOnCostPct(price, _catalogBaseCost(pt, buyInfo)) : null;
    const slowInfo = slowState.byId.get(String(pt.id));
    const stat = salesStats.get(String(pt.id)) || { count: 0, total: 0 };
    if (kind === 'service') serviceCount++;
    else if (kind === 'product') productCount++;
    if (!(price > 0)) { noPriceCount++; if (kind === 'product') noPriceProducts++; }
    if (marginState.rowClass) lowMarginCount++;
    totalSalesCount += stat.count;
    if (stat.count > 0 && (!topSeller || stat.count > topSeller.count)) {
      topSeller = { label: pt.label, count: stat.count, total: stat.total };
    }
    return { pt, kind, price, buyInfo, marginState, marginPct, slowInfo, stat, canFinance };
  });

  const q = String(search || '').trim().toLowerCase();
  const qCode = _normalizeCatalogBarcode(q); // ۶۲۶… و 626… یکی است
  const activeFilter = _suppliersCatalogFilter || 'all';
  const activeSort = _suppliersCatalogSort || 'top_sales';
  const categories = _catalogCategoriesList();
  const activeCategory = (_suppliersCatalogCategory === '__none__' || categories.includes(_suppliersCatalogCategory))
    ? _suppliersCatalogCategory
    : '';
  const priceSuppliers = showBuys && !_teamAccessSession() ? _suppliersForFinance({}) : [];
  if (!priceSuppliers.some(s => String(s.id) === _priceSupplierFilter)) _priceSupplierFilter = '';
  const filtered = _sortCatalogEntries(enriched.filter(row => {
    if (_priceSupplierFilter) {
      const matchPrimary = String(row.pt.supplier_id ?? '') === _priceSupplierFilter;
      const matchHist = String(row.supInfo?.defaultSupplierId ?? '') === _priceSupplierFilter
        || String(row.supInfo?.mostFrequent?.supplierId ?? '') === _priceSupplierFilter
        || String(row.buyInfo?.supplier_id ?? '') === _priceSupplierFilter;
      if (!matchPrimary && !matchHist) return false;
    }
    if (q) {
      const hay = `${row.pt.label || ''} ${row.pt.sku || ''} ${row.pt.barcode || ''} ${row.pt.category || ''}`.toLowerCase();
      if (!hay.includes(q) && !(qCode.length >= 3 && hay.includes(qCode))) return false;
    }
    if (activeCategory === '__none__') {
      if (String(row.pt.category || '').trim()) return false;
    } else if (activeCategory) {
      if (String(row.pt.category || '').trim() !== activeCategory) return false;
    }
    if (activeFilter === 'service') return row.kind === 'service';
    if (activeFilter === 'product') return row.kind === 'product';
    if (activeFilter === 'noprice') return !(row.price > 0);
    if (activeFilter === 'lowmargin') return !!row.marginState.rowClass;
    if (activeFilter === 'stock_alert') return ['low', 'out'].includes(_stockStatus(row.pt));
    return true;
  }), activeSort);

  const orphanSection = orphanGroups.length ? `<div class="svc-orphan-panel">
    <div class="svc-orphan-title">${fa(orphanGroups.reduce((a, g) => a + g.count, 0))} فروش به خدمت حذف‌شده وصل‌اند</div>
    ${orphanGroups.map(g => `
      <div class="svc-orphan-group">
        <div class="svc-orphan-head">
          <span>شناسه ${escapeHtml(g.type_id)} · ${fa(g.count)} فروش</span>
          <button type="button" class="btn btn-ghost btn-sm" onclick="openRelinkOrphanPackageType('${_tpOnclickStr(g.type_id)}')">وصل کردن به…</button>
        </div>
        ${g.aliasHint ? `<div class="svc-orphan-alias" style="font-size:11px;color:var(--amber);margin-top:4px">${escapeHtml(g.aliasHint)}</div>` : ''}
        <div class="svc-orphan-meta" style="font-size:11px;color:var(--text3)">${escapeHtml((g.students || []).slice(0, 4).join('، ') || '—')}${g.students?.length > 4 ? ` و ${fa(g.students.length - 4)} نفر دیگر` : ''}${g.sampleNote ? ` · ${escapeHtml(g.sampleNote)}` : ''}</div>
      </div>`).join('')}
  </div>` : '';

  const unsetMarginBanner = canFinance && lastBuys.size > 0 && minMarginPct === undefined && !policy?.category_margins
    ? `<div class="service-price-margin-banner">${_isTeamGuest()
        ? 'حداقل سود قابل قبول در تنظیمات وارد نشده است.'
        : `برای دیدن قیمت پیشنهادی کالاها، حداقل سود را <button type="button" class="invoice-credit-link" onclick="openFinancePolicySettings()">در تنظیمات وارد کن</button>.`
      }</div>`
    : '';

  const untypedCount = Math.max(0, PKG_TYPES.length - serviceCount - productCount);
  const splitParts = [
    serviceCount ? `${fa(serviceCount)} خدمت` : '',
    productCount ? `${fa(productCount)} کالا` : '',
    untypedCount ? `${fa(untypedCount)} بدون نوع` : '',
  ].filter(Boolean);
  const splitHint = splitParts.length ? splitParts.join(' · ') : 'نوع خدمت/کالا اختیاری است';

  const kpiHtml = `<div class="sup-cat-kpis">
    <button type="button" class="sup-cat-kpi${activeFilter === 'all' ? ' is-active' : ''}" onclick="_setSuppliersCatalogFilter('all')">
      <span>کل اقلام</span>
      <strong>${fa(PKG_TYPES.length)}</strong>
      <small>${escapeHtml(splitHint)}</small>
    </button>
    <button type="button" class="sup-cat-kpi${noPriceProducts ? ' is-warn' : ''}${activeFilter === 'noprice' ? ' is-active' : ''}" onclick="_setSuppliersCatalogFilter('noprice')">
      <span>بدون قیمت</span>
      <strong>${fa(noPriceCount)}</strong>
      <small>${noPriceProducts ? `${fa(noPriceProducts)} کالا قیمت ندارد` : noPriceCount ? 'خدمت بدون قیمت ثابت ایرادی ندارد' : 'همه قیمت دارند ✓'}</small>
    </button>
    ${lastBuys.size > 0 && canFinance ? `
    <button type="button" class="sup-cat-kpi${lowMarginCount ? ' is-danger' : ' is-ok'}${activeFilter === 'lowmargin' ? ' is-active' : ''}" onclick="_setSuppliersCatalogFilter('lowmargin')">
      <span>هشدار سود</span>
      <strong>${fa(lowMarginCount)}</strong>
      <small>${lowMarginCount ? 'زیر قیمت خرید یا حداقل سود' : 'سود کالاها سالم است ✓'}</small>
    </button>` : `
    <div class="sup-cat-kpi">
      <span>فروش ثبت‌شده</span>
      <strong>${fa(totalSalesCount)}</strong>
      <small>مجموع دفعات فروش اقلام</small>
    </div>`}
    <div class="sup-cat-kpi">
      <span>پرفروش‌ترین</span>
      <strong>${topSeller ? escapeHtml(topSeller.label) : '—'}</strong>
      <small>${topSeller ? `${fa(topSeller.count)} بار فروش${canFinance && topSeller.total > 0 ? ' · ' + fmt(topSeller.total) + ' ' + escapeHtml(mainCur) : ''}` : 'هنوز فروشی ثبت نشده'}</small>
    </div>
  </div>`;

  const stockAlertCount = (PKG_TYPES || []).filter(pt => pt?.track_stock === true && ['low', 'out'].includes(_stockStatus(pt))).length;
  const filterChips = [
    ['all', `همه (${fa(PKG_TYPES.length)})`],
    ['service', `✨ خدمات (${fa(serviceCount)})`],
    ...(productCount > 0 || activeFilter === 'product' ? [['product', `📦 کالاها (${fa(productCount)})`]] : []),
    ['noprice', `بدون قیمت (${fa(noPriceCount)})`],
    ...(lastBuys.size > 0 && canFinance ? [['lowmargin', `⚠️ سود پایین (${fa(lowMarginCount)})`]] : []),
    ...(stockAlertCount > 0 || activeFilter === 'stock_alert' ? [['stock_alert', `⚠️ رو به اتمام / ناموجود (${fa(stockAlertCount)})`]] : []),
  ].map(([k, lbl]) => `<button type="button" class="chip${activeFilter === k ? ' active' : ''}" onclick="_setSuppliersCatalogFilter('${k}')">${lbl}</button>`).join('');

  const categoriesDatalistHtml = `<datalist id="sup-cat-categories-list">${categories.map(c => `<option value="${escapeHtml(c)}"></option>`).join('')}</datalist>`;
  const addBoxVisible = _supCatAddOpen || !PKG_TYPES.length;
  const autoSku = addBoxVisible ? _autoSkuForNewItem('') : '';
  const addBoxHtml = `${categoriesDatalistHtml}<div class="sup-cat-add-card" id="sup-cat-add-box"${addBoxVisible ? '' : ' hidden'}>
    <div class="sup-cat-add-head">
      <div class="sup-cat-add-title">➕ افزودن کالا یا خدمت جدید</div>
      ${PKG_TYPES.length ? '<button type="button" class="btn btn-ghost btn-sm sup-cat-add-close" aria-label="بستن کادر افزودن" title="بستن" onclick="_toggleSupCatAddBox(false)">×</button>' : ''}
    </div>
    <div class="service-price-add sup-cat-add-row">
      <input class="form-input sup-cat-add-name" id="svc-cat-new-label" placeholder="نام کالا یا خدمت (مثلاً: طراحی سایت، کوچینگ، قطعه…)">
      <input class="form-input sup-cat-add-cat" id="svc-cat-new-category" list="sup-cat-categories-list" maxlength="40" placeholder="دسته‌بندی (اختیاری)">
      <div class="service-price-amount sup-cat-add-price">
        <input class="form-input amount-input" id="svc-cat-new-price" type="text" data-num min="0" inputmode="numeric" placeholder="قیمت (${escapeHtml(mainCur)})" oninput="_tpSyncFieldWords(this)">
        <span class="tp-money-words sup-cat-field-words" hidden></span>
      </div>
      <div class="service-price-amount sup-cat-add-price">
        <input class="form-input amount-input" id="svc-cat-new-partner-price" type="text" data-num min="0" inputmode="numeric" placeholder="قیمت همکاری (اختیاری)" title="قیمت همکاری / عمده (اختیاری)" oninput="_tpSyncFieldWords(this)">
        <span class="tp-money-words sup-cat-field-words" hidden></span>
      </div>
      ${typeof catalogTierPricesHtml === 'function' ? catalogTierPricesHtml() : ''}
      <div class="sup-cat-add-kind">
        ${typeof _pkgItemKindSelectHtml === 'function' ? _pkgItemKindSelectHtml({}, { id: 'svc-cat-new-kind', onchange: '_syncNewItemSku()' }) : ''}
      </div>
      <div class="sup-cat-add-unit">
        ${_pkgUnitSelectHtml({}, { id: 'svc-cat-new-unit', customId: 'svc-cat-new-unit-label', onchange: 'onPkgUnitKindChange(this)' })}
      </div>
      <div class="sup-sku-field-wrap">
        <input class="form-input sup-sku-input" id="svc-cat-new-sku" dir="ltr" maxlength="40" placeholder="کد (اختیاری)" title="کد پیشنهادی؛ می‌توانی عوضش کنی" value="${escapeHtml(autoSku)}" data-auto="${escapeHtml(autoSku)}" onfocus="_selectAutoSku(this)" onclick="_selectAutoSku(this)">
        <button type="button" class="btn btn-ghost btn-sm sup-sku-gen-btn" title="پیشنهاد کد بعدی" aria-label="پیشنهاد کد بعدی" onclick="fillSmartSkuForNewItem()">کد بعدی</button>
      </div>
      <div class="sup-sku-field-wrap sup-barcode-field-wrap">
        <input class="form-input sup-sku-input" id="svc-cat-new-barcode" dir="ltr" maxlength="60" autocomplete="off" placeholder="بارکد کارخانه‌ای (اختیاری)" title="بارکد روی جعبه؛ کد داخلی جدا و کوتاه می‌ماند" aria-label="بارکد کارخانه‌ای (اختیاری)">
        <button type="button" class="btn btn-ghost btn-sm sup-sku-gen-btn" title="اسکن بارکد جعبه" aria-label="اسکن بارکد جعبه" onclick="scanCatalogBarcodeField()">📷</button>
      </div>
      <div class="sup-cat-add-submit">
        <input type="color" class="color-input" id="svc-cat-new-color" value="#7c6af7" title="رنگ">
        <button class="btn btn-primary btn-sm" type="button" onclick="addServiceProductFromCatalog()">+ افزودن</button>
      </div>
    </div>
  </div>`;

  const validIds = new Set((PKG_TYPES || []).map(pt => String(pt.id)));
  for (const sid of [..._supCatSelectedIds]) {
    if (!validIds.has(sid)) _supCatSelectedIds.delete(sid);
  }

  const qSig = `${q || ''}|${activeFilter}|${activeCategory}|${activeSort}`;
  if (qSig !== _supCatLastQuerySig) {
    _supCatLastQuerySig = qSig;
    _supCatVisibleLimit = _SUP_CAT_PAGE_SIZE;
    if (q || activeFilter !== 'all' || activeCategory) _supCatListCollapsed = false;
    _supCatOpenIds.clear();
    _supCatEditIds.clear();
    // جستجو یا اسکن به یک مورد رسید: همان را باز نشان بده
    if (q && filtered.length === 1) _supCatOpenIds.add(String(filtered[0].pt.id));
  }
  _supCatFilteredIds = filtered.map(row => String(row.pt.id));
  const scanned = filtered.findIndex(row => String(row.pt.id) === String(window._tpScanHighlightId ?? ''));
  if (scanned >= 0) {
    _supCatOpenIds.add(String(filtered[scanned].pt.id));
    filtered.unshift(...filtered.splice(scanned, 1));
  } else if (!q && activeFilter === 'all' && !activeCategory && activeSort !== 'sku_asc' && _supCatNewIds.length) {
    const rank = row => { const i = _supCatNewIds.indexOf(String(row.pt.id)); return i < 0 ? _supCatNewIds.length : i; };
    filtered.sort((a, b) => rank(a) - rank(b));
  }
  const visibleItems = _supCatListCollapsed ? [] : filtered.slice(0, _supCatVisibleLimit);
  const remainingCount = Math.max(0, filtered.length - visibleItems.length);

  const rowHtml = entry => {
    const { pt, kind, price, buyInfo, marginState, slowInfo, stat } = entry;
    const hint = _pkgTypeUnitHint(pt);
    const buySup = buyInfo?.supplier_id ? supplierNameById(buyInfo.supplier_id) : '';
    const slowChip = slowInfo
      ? `<span class="service-margin-badge is-slow">کم‌فروش (تقریبی · ${fmt(slowInfo.inactiveDays)} روز)</span>`
      : '';
    const phCount = Array.isArray(pt.price_history) ? pt.price_history.length : 0;
    const supInfo = prodSupMap.get(String(pt.id));
    const showSupplierMeta = _suppliersModuleOn() && (kind === 'product' || !!supInfo);
    const hasRefs = typeof _packageTypeHasReferences === 'function' ? _packageTypeHasReferences(_db, pt.id) : (stat.count > 0);
    const isSelected = _supCatSelectedIds.has(String(pt.id));
    const img = typeof _pkgTypeImage === 'function' ? _pkgTypeImage(pt.image) : (pt.image || '');
    const isOpen = _supCatOpenIds.has(String(pt.id));
    const thumbInner = typeof _catalogItemThumbInnerHtml === 'function'
      ? _catalogItemThumbInnerHtml(pt)
      : (img ? `<img src="${escapeHtml(img)}" alt="" class="sup-cat-thumb-img">` : `<span class="sup-cat-thumb-letter">${escapeHtml(String(pt.label || '').trim().slice(0, 1) || '•')}</span>`);
    entry.showKind = serviceCount > 0 && productCount > 0;
    if (!isOpen) return _supCatMiniRowHtml(entry, isSelected, thumbInner, img, mainCur);
    const canEdit = !_teamAccessSession();
    if (!canEdit || !_supCatEditIds.has(String(pt.id))) {
      const isStock = pt.track_stock === true;
      const fact = (label, value) => (value === '' || value == null ? null : `<div class="sup-cat-fact"><span>${label}</span><b>${value}</b></div>`);
      const facts = stat.count || isStock ? [
        ...(isStock ? [
          fact('موجودی', `${fa(_stockQty(pt.stock_qty))} ${escapeHtml(_stockUnitLabel(pt))}`),
          fact('فروش ۹۰ روز اخیر', stat.qty90 ? fa(_stockQty(stat.qty90)) : 'ندارد'),
          canFinance && buyInfo ? fact('آخرین خرید', fmt(buyInfo.price)) : null,
          entry.marginPct != null ? fact(entry.marginPct < 0 ? 'زیان روی خرید' : 'سود روی خرید', `${fa(Math.abs(Math.round(entry.marginPct)))}٪`) : null,
        ] : []),
        price > 0 && stat.total > 0 && canFinance ? (kind === 'product' || isStock
          ? fact('جمع فروش', _supMoneyShort(stat.total))
          : fact('قیمت ثبت‌شده', `${fmt(price)}${typeof _tpFormatMoneyWords === 'function' && _tpFormatMoneyWords(price) ? `<small class="sup-cat-words sup-cat-words-block">${escapeHtml(_tpFormatMoneyWords(price))}</small>` : ''}`)) : null,
        _pkgTypePrice(pt.partner_price) > 0 && canFinance
          ? fact('قیمت همکاری', `${fmt(_pkgTypePrice(pt.partner_price))}${typeof _tpFormatMoneyWords === 'function' && _tpFormatMoneyWords(pt.partner_price) ? `<small class="sup-cat-words sup-cat-words-block">${escapeHtml(_tpFormatMoneyWords(pt.partner_price))}</small>` : ''}`) : null,
        stat.qty > stat.count ? fact('تعداد فروخته‌شده', fa(_stockQty(stat.qty))) : null,
        canFinance && stat.paid > 1 ? fact('میانگین هر فروش', _supMoneyShort(stat.total / stat.paid)) : null,
        stat.count ? fact('این ماه', stat.month ? `${fa(stat.month)} فروش` : 'فروشی نبوده') : null,
        stat.buyers?.size ? fact(escapeHtml(_entityWordPlain(true)), `${fa(stat.buyers.size)} نفر`) : null,
      ].filter(Boolean).slice(0, 4) : [];
      const mainSupName = supInfo && showSupplierMeta ? supInfo.mostFrequent.name : buySup || '';
      const primarySupName = priceSuppliers.length && pt.supplier_id ? supplierNameById(pt.supplier_id) : '';
      const notes = [
        mainSupName ? `🏭 ${escapeHtml(mainSupName)}` : '',
        canFinance && supInfo?.cheapest && String(supInfo.cheapest.supplierId) !== String(supInfo.mostFrequent.supplierId) ? `ارزان‌ترین: ${escapeHtml(supInfo.cheapest.name)} (${fmt(supInfo.cheapest.minPrice)})` : '',
        primarySupName && primarySupName !== mainSupName ? `تأمین‌کننده اصلی: ${escapeHtml(primarySupName)}` : '',
        pt.sku ? `کد: <bdi>${escapeHtml(pt.sku)}</bdi>` : '',
        pt.barcode ? `بارکد: <bdi>${escapeHtml(pt.barcode)}</bdi>` : '',
        slowChip,
      ].filter(Boolean);
      const isGoods = kind === 'product' || isStock;
      const buyAction = `_quickBuyForCatalogItem(${pt.id}, ${Number(supInfo?.defaultSupplierId || 0)})`;
      const lost = isGoods && _canLogLostDemand();
      const more = [
        lost ? ['🙋 مشتری خواست، نداشتیم', `openLostDemandModal(${pt.id})`] : null,
        isGoods && canEdit && _canBudgetPurchase() ? [`💡 تجربه فروش${pt.sale_notes?.length ? ` (${fa(pt.sale_notes.length)})` : ''}`, `openSaleNotes(${pt.id})`] : null,
        isStock && canEdit ? ['± تعدیل موجودی', `openStockAdjustModal(${pt.id})`] : null,
        isStock ? ['📜 کاردکس', `openStockKardexModal(${pt.id})`] : null,
        !isStock && canEdit && kind === 'product' ? ['📦 پیگیری موجودی', `toggleStockTracking(${pt.id}, true)`] : null,
        isStock && canEdit ? ['⏸ خاموش کردن پیگیری موجودی', `toggleStockTracking(${pt.id}, false)`] : null,
        phCount ? [`🕒 تاریخچه قیمت (${fa(phCount)})`, `openServicePriceHistory(${pt.id})`] : null,
        canEdit ? ['🖼 عکس و رنگ', `openCatalogItemMediaModal(${pt.id})`] : null,
        ['🏷️ چاپ اتیکت / بارکد', `openCatalogLabelModal(${pt.id})`],
      ].filter(Boolean);
      const del = canEdit && !hasRefs ? `<div class="row-menu-divider"></div><div class="row-menu-item danger" role="menuitem" onclick="_deleteCatalogItem(${pt.id})">🗑 حذف</div>` : '';
      return `<div class="sup-cat-row sup-cat-mini is-open${marginState.rowClass}${isSelected ? ' is-selected' : ''}" data-service-row="${pt.id}">
        ${_supCatHeadHtml(entry, true, isSelected, thumbInner, img, mainCur)}
        <div class="sup-cat-view">
          ${facts.length ? `<div class="sup-cat-facts">${facts.join('')}</div>` : ''}
          ${notes.length ? `<div class="sup-cat-notes">${notes.join('<span aria-hidden="true">·</span>')}</div>` : ''}
          <div class="sup-cat-view-actions">
            ${_canSellCatalogItem() ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openCatalogSale(${pt.id})">+ فروش جدید</button>` : ''}
            ${showSupplierMeta ? `<button type="button" class="btn btn-ghost btn-sm" onclick="${buyAction}">+ ثبت خرید</button>` : ''}
            ${stat.buyers?.size ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openCatalogBuyers(${pt.id})">👥 ${escapeHtml(_entityWordPlain(true))}</button>` : ''}
            ${canEdit ? `<button type="button" class="btn btn-ghost btn-sm" onclick="_editSupCatRow(${pt.id})">✏️ ویرایش</button>` : ''}
            ${more.length || del ? `<div class="row-menu"><button class="row-menu-btn" type="button" aria-label="کارهای بیشتر" aria-haspopup="menu" onclick="toggleRowMenu(event,'cat-menu-${pt.id}')">⋯</button>
              <div class="row-menu-panel" id="cat-menu-${pt.id}" role="menu">${more.map(([label, action]) => `<div class="row-menu-item" role="menuitem" onclick="${action}">${label}</div>`).join('')}${del}</div></div>` : ''}
          </div>
          ${marginState.rowClass ? marginState.html : ''}
        </div>
      </div>`;
    }
    return `<div class="service-price-row sup-cat-row${marginState.rowClass}${isSelected ? ' is-selected' : ''}" data-service-row="${pt.id}">
      <div class="sup-cat-lead">
        <label class="sup-cat-check-wrap" title="انتخاب برای ویرایش گروهی">
          <input type="checkbox" class="sup-cat-check" data-cat-sel="${pt.id}" ${isSelected ? 'checked' : ''} onchange="_toggleSupCatSelect(${pt.id}, this.checked)" aria-label="انتخاب ${escapeHtml(pt.label)}">
        </label>
        <button type="button" class="sup-cat-thumb${img ? ' has-img' : ''}" style="background:${img ? 'transparent' : escapeHtml(pt.color || '#7c6af7')}" title="تغییر عکس یا رنگ" aria-label="تغییر عکس یا رنگ ${escapeHtml(pt.label)}" onclick="openCatalogItemMediaModal(${pt.id})">${thumbInner}</button>
      </div>
      <input class="form-input service-price-name" value="${escapeHtml(pt.label)}" onchange="saveServiceProductLabel(${pt.id}, this.value)">
      ${typeof _pkgItemKindSelectHtml === 'function' ? _pkgItemKindSelectHtml(pt, { onchange: `saveServiceProductKind(${pt.id}, this.value)` }) : ''}
      ${_pkgUnitSelectHtml(pt, {
        onchange: `onPkgUnitKindChange(this);saveServiceProductUnit(${pt.id}, this)`,
        customOnchange: `saveServiceProductUnit(${pt.id}, this)`,
      })}
      <div class="service-price-amount">
        <input class="form-input amount-input" type="text" data-num min="0" inputmode="numeric" placeholder="${escapeHtml(hint)}" title="${escapeHtml(hint)}" value="${price || ''}" oninput="_tpSyncFieldWords(this)" onchange="saveServiceProductPrice(${pt.id}, this.value)">
        <span class="tp-money-words sup-cat-field-words"${price && typeof _tpFormatMoneyWords === 'function' ? '' : ' hidden'}>${price && typeof _tpFormatMoneyWords === 'function' ? escapeHtml(_tpFormatMoneyWords(price)) : ''}</span>
      </div>
      ${!hasRefs ? `<button type="button" class="btn btn-ghost btn-sm sup-cat-del" title="حذف" aria-label="حذف" onclick="_deleteCatalogItem(${pt.id})">🗑</button>` : '<button type="button" class="btn btn-ghost btn-sm sup-cat-lock" title="در سوابق فروش یا خرید استفاده شده" aria-label="قفل: در سوابق استفاده شده" onclick="showToast(\'این مورد در سوابق فروش یا خرید استفاده شده و برای حفظ آمار قابل حذف نیست\',\'info\')">🔒</button>'}
      <div class="sup-cat-meta-bar">
        ${typeof catalogTierPricesHtml === 'function' ? catalogTierPricesHtml(pt) : ''}
        ${typeof catalogTaxExemptionHtml === 'function' ? catalogTaxExemptionHtml(pt) : ''}
        ${typeof catalogExpiryTrackingHtml === 'function' ? catalogExpiryTrackingHtml(pt) : ''}
        ${typeof catalogSerialTrackingHtml === 'function' ? catalogSerialTrackingHtml(pt) : ''}
        <div class="sup-cat-partner-wrap">
          <input class="form-input amount-input sup-cat-inline sup-cat-partner-price" type="text" data-num min="0" inputmode="numeric" placeholder="قیمت همکاری (اختیاری)" title="قیمت همکاری / عمده (اختیاری)" value="${_pkgTypePrice(pt.partner_price) || ''}" oninput="_tpSyncFieldWords(this)" onchange="saveServiceProductPartnerPrice(${pt.id}, this.value)">
          <span class="tp-money-words sup-cat-field-words"${_pkgTypePrice(pt.partner_price) && typeof _tpFormatMoneyWords === 'function' ? '' : ' hidden'}>${_pkgTypePrice(pt.partner_price) && typeof _tpFormatMoneyWords === 'function' ? escapeHtml(_tpFormatMoneyWords(pt.partner_price)) : ''}</span>
        </div>
        <input class="form-input sup-cat-inline" list="sup-cat-categories-list" maxlength="40" placeholder="دسته (اختیاری)" title="دسته‌بندی (اختیاری)" value="${escapeHtml(pt.category || '')}" onchange="saveServiceProductCategory(${pt.id}, this.value)">
        ${priceSuppliers.length && pt.item_kind !== 'service' ? `<select class="form-select sup-cat-inline" aria-label="تأمین‌کننده اصلی" onchange="saveCatalogSupplier(${pt.id}, this.value)">
          <option value="">بدون تأمین‌کننده اصلی</option>${_supplierPickerOptionsHtml(pt.supplier_id, pt.supplier_id)}</select>` : ''}
        <span class="sup-sku-inline-wrap">
          <input class="form-input sup-sku-inline" dir="ltr" maxlength="40" placeholder="کد کالا (اختیاری)" title="کد کالا / SKU (اختیاری)" value="${escapeHtml(pt.sku || '')}" onchange="saveServiceProductSku(${pt.id}, this.value)">
          ${!pt.sku ? `<button type="button" class="sup-sku-inline-gen" title="پیشنهاد کد بعدی" aria-label="پیشنهاد کد بعدی" onclick="generateSmartSkuForCatalogItem(${pt.id})">✨</button>` : ''}
        </span>
        <span class="sup-sku-inline-wrap">
          <input class="form-input sup-sku-inline sup-barcode-inline" dir="ltr" maxlength="60" autocomplete="off" placeholder="بارکد کارخانه‌ای (اختیاری)" title="بارکد کارخانه‌ای (اختیاری)" aria-label="بارکد کارخانه‌ای (اختیاری)" value="${escapeHtml(pt.barcode || '')}" onchange="saveServiceProductBarcode(${pt.id}, this.value)">
          <button type="button" class="sup-sku-inline-gen" title="اسکن بارکد جعبه" aria-label="اسکن بارکد جعبه" onclick="scanCatalogBarcodeField(${pt.id})">📷</button>
        </span>
        ${_pkgTypeItemKind(pt.item_kind) !== 'service' || pt.track_stock === true ? `<label class="sup-pack-wrap">هر بسته <input class="form-input sup-cat-inline sup-pack-inline" type="text" inputmode="decimal" maxlength="12" placeholder="تعداد (اختیاری)" title="اگر جعبه‌ای هم می‌فروشی: هر جعبه چند تاست؟ قیمت و موجودی دانه‌ای می‌ماند" aria-label="تعداد در بسته (اختیاری)" value="${_packQty(pt) || ''}" onchange="saveServiceProductPackQty(${pt.id}, this)"> تا</label>` : ''}
        ${!(price > 0) && canFinance && stat.lastPrice > 0 ? `<button type="button" class="sup-cat-meta-btn" onclick="useLastSalePrice(${pt.id}, ${stat.lastPrice})">آخرین فروش ${fmt(stat.lastPrice)} بود؛ همین قیمت ثبت شود</button>` : ''}
        <button type="button" class="btn btn-primary btn-sm sup-cat-edit-done" onclick="_editSupCatRow(${pt.id}, false)">تمام</button>
      </div>
      ${marginState.html}
    </div>`;
  };
  // باز و بسته کردن یک ردیف کل صفحه را نمی‌سازد؛ قیمت و نوع از خود رکورد خوانده می‌شود تا ویرایش همان لحظه دیده شود.
  _supCatRowHtml = id => {
    const entry = enriched.find(row => String(row.pt.id) === String(id));
    if (!entry) return '';
    const price = _pkgTypePrice(entry.pt.price);
    return rowHtml({
      ...entry, price,
      kind: typeof _pkgTypeItemKind === 'function' ? _pkgTypeItemKind(entry.pt.item_kind) : '',
      marginState: canFinance && typeof _serviceCatalogMarginState === 'function'
        ? _serviceCatalogMarginState(entry.pt.id, price, entry.buyInfo, policyMinMarginFor(policy, entry.pt.category), 0, entry.pt) : entry.marginState,
    });
  };
  const rowsHtml = _supCatListCollapsed
    ? ''
    : (visibleItems.length ? visibleItems.map(rowHtml).join('') : `<div class="empty" style="padding:28px 12px"><span>📦</span>${PKG_TYPES.length ? 'موردی با این فیلتر پیدا نشد' : 'هنوز کالا یا خدمتی تعریف نشده — از کادر بالا اولین مورد را اضافه کن'}</div>`);

  const shownPct = filtered.length ? Math.min(100, Math.round((visibleItems.length / filtered.length) * 100)) : 0;
  const foldBarHtml = filtered.length > _SUP_CAT_PAGE_SIZE ? `<div class="sup-cat-fold-bar">
    <div class="sup-cat-fold-info">
      <span class="sup-cat-fold-text">${_supCatListCollapsed
        ? `📦 فهرست جمع شده · <b>${fa(filtered.length)}</b> کالا و خدمت`
        : (filtered.length > visibleItems.length
          ? `نمایش <b>${fa(visibleItems.length)}</b> از <b>${fa(filtered.length)}</b> مورد`
          : `همه <b>${fa(filtered.length)}</b> مورد نمایش داده شده`)}</span>
      ${!_supCatListCollapsed && filtered.length > _SUP_CAT_PAGE_SIZE ? `<span class="sup-cat-fold-prog" aria-hidden="true"><i style="width:${shownPct}%"></i></span>` : ''}
    </div>
    <button type="button" class="btn btn-ghost btn-sm sup-cat-fold-btn" onclick="_toggleSupCatListCollapse()">${_supCatListCollapsed ? 'باز کردن فهرست ▾' : 'جمع‌کردن فهرست ▴'}</button>
  </div>` : '';

  const pagerHtml = !_supCatListCollapsed && filtered.length > _SUP_CAT_PAGE_SIZE ? `<div class="sup-cat-pager">
    ${remainingCount > 0 ? `<button type="button" class="btn btn-primary btn-sm" onclick="_supCatLoadMore(24)">+ نمایش ${fa(Math.min(24, remainingCount))} مورد بیشتر (${fa(remainingCount)} مورد مانده)</button>
    <button type="button" class="btn btn-ghost btn-sm" onclick="_supCatShowAll(${filtered.length})">نمایش همه (${fa(filtered.length)})</button>` : ''}
    ${visibleItems.length > _SUP_CAT_PAGE_SIZE ? `<button type="button" class="btn btn-ghost btn-sm" onclick="_supCatCollapseToDefault()">جمع‌کردن به ${fa(_SUP_CAT_PAGE_SIZE)} مورد ▴</button>` : ''}
  </div>` : '';

  const sortOpts = [
    ['top_sales', '🔥 پرفروش‌ترین'],
    ['default', 'ترتیب ثبت'],
    ...(canFinance ? [['top_revenue', '💰 بیشترین درآمد']] : []),
    ...(lastBuys.size > 0 && canFinance ? [['lowest_margin', '⚠️ کمترین سود روی خرید']] : []),
    ['price_desc', '⬆️ گران‌ترین'],
    ['price_asc', '⬇️ ارزان‌ترین'],
    ['name_asc', '🔤 الفبایی'],
    ['sku_asc', '🔢 کد کالا (منظم)'],
  ].map(([v, l]) => `<option value="${v}"${activeSort === v ? ' selected' : ''}>${l}</option>`).join('');

  const undo = window._tpCatalogPriceUndo;
  const undoBannerHtml = (undo && Array.isArray(undo.snapshot) && undo.snapshot.length && (Date.now() - Number(undo.at || 0)) < 10 * 60 * 1000)
    ? `<div class="sup-undo-banner" id="sup-undo-banner" role="status">
        <span>✅ ${escapeHtml(undo.source || 'آپدیت گروهی')} روی <strong>${fa(undo.snapshot.length)} مورد</strong> انجام شد.</span>
        <div class="sup-undo-actions">
          <button type="button" class="btn btn-ghost btn-sm" onclick="undoLastCatalogBulkUpdate()">↩ برگرداندن قیمت‌های قبلی</button>
          <button type="button" class="btn btn-ghost btn-sm" aria-label="بستن" onclick="dismissCatalogBulkUndo()">×</button>
        </div>
      </div>`
    : '';

  return `${suppliersTabsHtml('catalog')}
    ${typeof _migrationUndoBannerHtml === 'function' ? _migrationUndoBannerHtml() : ''}
    ${undoBannerHtml}
    ${kpiHtml}
    ${_catalogKindPromptHtml()}
    ${typeof _voiceGuideBannerHtml === 'function' ? _voiceGuideBannerHtml('catalog') : ''}
    ${orphanSection}
    ${unsetMarginBanner}
    ${slowState.html}
    <div class="table-card sup-cat-card">
      <div class="sup-cat-head">
        <div class="chip-bar sup-cat-chips">${filterChips}</div>
        ${_priceUndoAvailable() ? '<button class="btn btn-ghost price-undo" onclick="undoSupplierPrices()">↩ بازگردانی آخرین آپدیت لیست قیمت</button>' : ''}
        <div class="sup-cat-tools">
          ${priceSuppliers.length ? `<select class="form-select sup-cat-catfilter" aria-label="فیلتر تأمین‌کننده" onchange="setPriceSupplierFilter(this.value)"><option value="">همه تأمین‌کننده‌ها</option>${_supplierPickerOptionsHtml(_priceSupplierFilter)}</select>` : ''}
          ${categories.length ? `<select class="form-select sup-cat-catfilter" aria-label="فیلتر دسته‌بندی" onchange="_setSuppliersCatalogCategory(this.value)">
            <option value="">همه دسته‌ها</option>
            ${categories.map(c => `<option value="${escapeHtml(c)}"${activeCategory === c ? ' selected' : ''}>📁 ${escapeHtml(c)}</option>`).join('')}
            <option value="__none__"${activeCategory === '__none__' ? ' selected' : ''}>بدون دسته</option>
          </select>` : ''}
          <select class="form-select sup-cat-sort" aria-label="مرتب‌سازی کالاها و خدمات" onchange="_setSuppliersCatalogSort(this.value)">${sortOpts}</select>
          <button type="button" class="btn btn-ghost btn-sm sup-cat-bulk-btn" onclick="openBulkPriceUpdateModal()">⚡ تغییر قیمت</button>
          <div class="sup-tools-menu" id="sup-cat-tools-menu">
            <button type="button" class="btn btn-ghost btn-sm sup-tools-trigger" aria-haspopup="true" aria-expanded="false" onclick="_toggleSupCatToolsMenu(event)">⋯ ابزارها ▾</button>
            <div class="sup-tools-popover" role="menu" hidden>
              <div class="sup-tools-group-label">ورود و قیمت‌گذاری</div>
              ${priceSuppliers.length ? '<button type="button" class="sup-tools-item" role="menuitem" onclick="openSupplierPrices()">📄 ورود و آپدیت از لیست قیمت تأمین‌کننده</button>' : ''}
              ${canFinance && !_teamAccessSession() ? '<button type="button" class="sup-tools-item" role="menuitem" onclick="openAtRiskPricesModal()">🛡 کالاهای در خطر ضرر</button>' : ''}
              <button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();openServicesBulkImport({updateMode:true})">📥 آپدیت / ورود اکسل</button>
              ${canFinance ? '<button type="button" class="sup-tools-item sup-ai-advisor-btn" role="menuitem" onclick="_closeSupCatToolsMenu();openCatalogAiAdvisor()">✨ مشاور قیمت‌گذاری AI</button>' : ''}
              ${!_teamAccessSession() ? '<button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();openPriceTiers()">تیپ‌های قیمتی</button>' : ''}
              ${canFinance && typeof openRenewalPriceIncrease === 'function' ? '<button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();openRenewalPriceIncrease()">📈 افزایش تمدیدها</button>' : ''}
              <div class="sup-tools-group-label">گزارش، چاپ و اشتراک</div>
              <button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();openPriceListShareModal()">📋 اشتراک لیست قیمت</button>
              ${PKG_TYPES.length && _canReadSales() ? '<button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();openCatalogInsightsModal()">📊 تحلیل فروش و کالاهای راکد</button>' : ''}
              <button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();exportServicesCatalogExcel()">📤 دانلود اکسل</button>
              ${PKG_TYPES.length && !_teamAccessSession() ? '<button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();openBarcodeRegisterModal()">⚡ ثبت سریع بارکد</button>' : ''}
              ${PKG_TYPES.length ? '<button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();_openSupCatLabelsFromTools()">🏷️ چاپ اتیکت و بارکد</button>' : ''}
              <div class="sup-tools-group-label">تنظیمات و نگهداری</div>
              ${!_teamAccessSession() ? '<button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();openMigrationWizardModal()">🚀 انتقال از نرم‌افزار قبلی</button>' : ''}
              ${!_teamAccessSession() ? '<button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();openSalesHistoryFromBudget()">📅 ورود فروش سال گذشته</button>' : ''}
              <button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();openCatalogCategoryManagerModal()">📁 مدیریت و ادغام دسته‌ها</button>
              <button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();_mergeCatalogDuplicatesFromHub()">🔗 ادغام تکراری‌ها</button>
              <button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();openBulkAutoSkuModal()">🔢 کدگذاری کالاهای بدون کد</button>
              <button type="button" class="sup-tools-item" role="menuitem" onclick="_closeSupCatToolsMenu();openVoiceSetupGuideModal('catalog')">🎯 راهنمای واژگان صوتی</button>
            </div>
          </div>
        </div>
      </div>
      ${_teamAccessSession() ? '' : addBoxHtml}
      <div class="sup-cat-bulk-bar" id="sup-cat-bulk-bar"${_supCatSelectedIds.size ? '' : ' hidden'}>
        <div class="sup-cat-bulk-info">
          <label class="sup-cat-bulk-all">
            <input type="checkbox" id="sup-cat-sel-all" ${filtered.length && filtered.every(x => _supCatSelectedIds.has(String(x.pt.id))) ? 'checked' : ''} onchange="_toggleSupCatSelectAllVisible(this.checked)">
            <span>همه (${fa(filtered.length)})</span>
          </label>
          <strong id="sup-cat-sel-count">${fa(_supCatSelectedIds.size)} مورد انتخاب شده</strong>
        </div>
        <div class="sup-cat-bulk-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="_applySupCatBulkKind('product')">📦 کالا</button>
          <button type="button" class="btn btn-primary btn-sm sup-bulk-service-btn" onclick="_applySupCatBulkKind('service')">✨ خدمت</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_applySupCatBulkKind('')">بدون نوع</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_openSupCatBulkCategoryModal()">📁 تغییر دسته</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_applySupCatBulkTrackStock(true)">📦 پیگیری موجودی</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_openSupCatBulkPrice()">⚡ تغییر قیمت</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_openSupCatBulkSku()">🏷 کدگذاری</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_openSupCatPriceList()">📋 لیست قیمت</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_openSupCatLabels()">🏷️ چاپ اتیکت و بارکد</button>
          <button type="button" class="btn btn-ghost btn-sm sup-cat-del" onclick="_deleteSelectedCatalogItems()">🗑 حذف</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_clearSupCatSelection()">لغو</button>
        </div>
      </div>
      ${foldBarHtml}
      <div class="service-price-list sup-cat-list"${_supCatListCollapsed ? ' hidden' : ''}>${rowsHtml}</div>
      ${pagerHtml}
    </div>`;
}

async function renderSuppliers(search) {
  if (currentPage !== 'suppliers') return;
  let tab = _suppliersTab || 'catalog';
  if (!_suppliersModuleOn() && tab !== 'catalog' && tab !== 'stock') {
    tab = 'catalog';
    _suppliersTab = 'catalog';
  }
  if (typeof _stuBulkRoleMode !== 'undefined' && _stuBulkRoleMode && !_stuBulkRoleHere()) _stuBulkRoleReset();
  updateTopbarActions(suppliersTopbarHtml(tab, search));
  if (tab === 'inbox') {
    setContent(`${suppliersTabsHtml('inbox')}<div id="pl-page-inbox"><div class="empty" style="padding:32px">در حال دریافت…</div></div>`);
    try {
      await _tpEnsureChunk('app-partylinks.js');
      if (currentPage === 'suppliers' && _suppliersTab === 'inbox' && typeof window._tpRenderPartyInboxPage === 'function') {
        await window._tpRenderPartyInboxPage('pl-page-inbox', 'supplier');
      }
    } catch (e) {
      const box = document.getElementById('pl-page-inbox');
      if (box) box.innerHTML = '<div class="empty" style="padding:32px">بارگذاری صورتحساب‌ها ممکن نشد؛ اتصال اینترنت را بررسی کنید.</div>';
    }
    return;
  }

  try {
    if (['stock', 'catalog'].includes(tab) && _canLogLostDemand()) await _ensureOptionalPart('lost_demand');
    if (tab === 'stock') {
      if (typeof _ensureDocumentParts === 'function') await _ensureDocumentParts(['package_types', 'stock_moves']);
      if (typeof _ensureCompleteBusinessParts === 'function') await _ensureCompleteBusinessParts([...(_canSellCatalogItem() ? ['packages'] : []), ...(_suppliersModuleOn() ? ['students', 'purchases'] : [])]);
    } else if (tab === 'catalog') {
      await _tpEnsureChunk('app-finance.js');
      if (typeof _ensureCompleteBusinessParts === 'function') {
        await _ensureCompleteBusinessParts(['packages', 'reminders', 'students', ...(_suppliersModuleOn() ? ['purchases'] : [])]);
      } else if (typeof _ensureBusinessPartLoaded === 'function') {
        await _ensureBusinessPartLoaded('packages');
        if (_suppliersModuleOn()) await _ensureBusinessPartLoaded('purchases');
      }
    } else if (typeof _ensureCompleteBusinessParts === 'function') {
      if (tab === 'buys') await _ensureCompleteBusinessParts(['students', 'purchases']);
      else if (tab === 'payments') await _ensureCompleteBusinessParts(['students', 'expenses', 'financial_accounts']);
      else if (tab === 'suppliers') await Promise.all([
        _ensureCompleteBusinessParts(['students', 'purchases', 'expenses']),
        _ensureDocumentParts(['stock_moves']),
      ]);
      else await _ensureCompleteBusinessParts(['students', 'purchases', 'expenses']);
    } else if (typeof _ensureBusinessPartLoaded === 'function') {
      await _ensureBusinessPartLoaded('students');
      if (tab === 'buys' || tab === 'suppliers' || tab === 'debts') await _ensureBusinessPartLoaded('purchases');
      if (tab === 'payments' || tab === 'suppliers' || tab === 'debts') await _ensureBusinessPartLoaded('expenses');
    }
  } catch (e) { /* offline cache */ }

  if (!allStudents.length && window.api?.students?.getAll) {
    allStudents = await window.api.students.getAll();
  }

  let html = '';
  if (tab === 'catalog') html = await _renderSuppliersCatalogTab(search);
  else if (tab === 'stock') html = await _renderSuppliersStockTab(search);
  else if (tab === 'suppliers') html = _renderSuppliersTab(search);
  else if (tab === 'buys') html = await _renderSuppliersBuysTab(search);
  else if (tab === 'payments') html = _renderSuppliersPaymentsTab(search);
  else if (tab === 'debts') html = _renderSuppliersDebtsTab(search);
  else html = await _renderSuppliersCatalogTab(search);

  if (tab === 'catalog' && typeof _atRiskPricesBannerHtml === 'function') {
    const riskBanner = _atRiskPricesBannerHtml();
    if (riskBanner) html = riskBanner + html;
  }
  if ((tab === 'catalog' || tab === 'suppliers') && typeof _stalePriceBannerHtml === 'function') {
    const staleBanner = _stalePriceBannerHtml(false);
    if (staleBanner) html = staleBanner + html;
  }

  // صورتحساب‌هایی که کسب‌وکارهای متصل برای این حساب فرستاده‌اند (app-partylinks.js)
  if (_suppliersModuleOn()) {
    try {
      if (typeof _partyInboxBannerHtml === 'function') {
        const banner = await _partyInboxBannerHtml();
        if (currentPage !== 'suppliers') return;
        if (banner) html = banner + html;
      }
    } catch (e) { /* offline */ }
  }

  setContent(html);
  if (typeof _stuBulkRoleSync === 'function') _stuBulkRoleSync();
  if (typeof _highlightScannedRow === 'function') _highlightScannedRow();
  if (tab === 'debts' || tab === 'payments') {
    _tpEnsureChunk('app-partylinks.js').then(() => window._plUpdateSupplierInboxCount?.()).catch(() => {});
  }
  if (search) {
    requestAnimationFrame(() => {
      const sp = document.querySelector('#topbar-actions .table-search input, #tp-page-search input') ||
        document.querySelector('.table-search input');
      if (sp) {
        sp.focus();
        try { sp.setSelectionRange(search.length, search.length); } catch (err) { /* */ }
      }
    });
  }
}

function _supplierPickerOptionsHtml(selectedId, existingSupplierId = null) {
  const suppliers = _suppliersForFinance({ existingSupplierId });
  return suppliers.map(s =>
  `<option value="${s.id}" ${String(selectedId) === String(s.id) ? 'selected' : ''}>${escapeHtml(_supplierDisplayName(s))}</option>`
  ).join('') || '<option value="">— تامین‌کننده‌ای نیست —</option>';
}

function _isSupplierAvailableForEntry(supplierId, existingSupplierId = null) {
  const supplier = (_db.students || []).find(row => String(row.id) === String(supplierId));
  return !!supplier && _isSupplierStudent(supplier) &&
    ((!supplier.archived && supplier.supplier_archived !== true) || String(supplierId) === String(existingSupplierId));
}

var _supplierPurchaseItemSeq = 0;
function _supplierPurchaseItemRowHtml(item, idx) {
  const it = item || {};
  const type = it.type_id ? _resolvePackageType(it.type_id) : null;
  const unit = (type && _pkgTypeUnitLabel(type)) || it.unit || '';
  const lookup = _invoiceLookup('sp-item-name-' + (++_supplierPurchaseItemSeq), 'product', type?.id);
  return `<div class="form-grid sp-item-row" data-sp-item="${idx}" data-type="${type ? Number(type.id) : ''}" data-name="${escapeHtml(it.name || '')}" data-unit="${escapeHtml(it.unit || '')}" style="margin-bottom:8px;padding:10px;border:1px solid var(--border2);border-radius:10px;background:var(--bg3)">
    <div class="form-group" style="grid-column:1/-1">
      <label class="form-label">شرح کالا / خدمت</label>
      ${type ? lookup : lookup.replace('value=""', () => `value="${escapeHtml(it.name || '')}"`)}
      <div class="sp-item-info tp-field-hint" aria-live="polite"></div>
      ${_teamAccessSession() ? '' : `<button type="button" class="btn btn-ghost btn-sm sp-item-new" onclick="_addSupplierPurchaseProduct(this)">+ ${_invoiceText('افزودن به فهرست کالا', 'Add to product list')}</button>`}
    </div>
    <div class="form-group">
      <label class="form-label">تعداد <span class="sp-item-unit">${unit ? `(${escapeHtml(unit)})` : ''}</span></label>
      <input class="form-input sp-item-qty" type="text" inputmode="decimal" data-num min="0" step="any" value="${it.qty != null ? Number(it.qty) : 1}" oninput="_recalcSupplierPurchaseTotal()">
    </div>
    <div class="form-group">
      <label class="form-label">قیمت واحد</label>
      <input class="form-input sp-item-price amount-input" type="text" inputmode="decimal" data-num min="0" value="${Number(it.unit_price) || ''}" oninput="_recalcSupplierPurchaseTotal()">
    </div>
    <div class="form-group sp-item-expiry-wrap"${(type?.track_expiry === true || it.expiry_date || it.batch_no) ? '' : ' hidden'}>
      <label class="form-label">تاریخ انقضا</label>
      <input class="form-input sp-item-expiry" dir="ltr" inputmode="numeric" maxlength="10" placeholder="مثلاً 1406/06/30" value="${escapeHtml(it.expiry_date || '')}">
    </div>
    <div class="form-group sp-item-batch-wrap"${(type?.track_expiry === true || it.expiry_date || it.batch_no) ? '' : ' hidden'}>
      <label class="form-label">شماره سری / لات (اختیاری)</label>
      <input class="form-input sp-item-batch" maxlength="40" placeholder="مثلاً B-104" value="${escapeHtml(it.batch_no || '')}">
    </div>
    <div class="form-group sp-item-serials-wrap" style="grid-column:1/-1"${(type?.track_serial === true || (it.serials && it.serials.length)) ? '' : ' hidden'}>
      <label class="form-label">🔢 شماره سریال / IMEI (هر خط یا با کاما)</label>
      <textarea class="form-input sp-item-serials" rows="2" dir="ltr" placeholder="مثلاً 354829104829101, 354829104829102">${escapeHtml(Array.isArray(it.serials) ? it.serials.join('\n') : '')}</textarea>
    </div>
    <div class="form-group" style="display:flex;align-items:flex-end">
      <button type="button" class="btn btn-danger btn-sm" onclick="_removeSupplierPurchaseItemRow(${idx})">حذف ردیف</button>
    </div>
  </div>`;
}

function _readSupplierPurchaseItems() {
  const rows = [...document.querySelectorAll('#sp-items .sp-item-row')];
  return rows.map(row => {
    const input = row.querySelector('[data-invoice-lookup]');
    const type = input?.dataset.selected ? _resolvePackageType(input.dataset.selected) : null;
    // A product renamed later does not rewrite the name saved on an earlier purchase.
    const same = type && row.dataset.name && row.dataset.type === String(type.id);
    const text = String(input?.value || '').trim();
    const unit = type ? _pkgTypeUnitLabel(type) : text === row.dataset.name ? row.dataset.unit : '';
    const expRaw = row.querySelector('.sp-item-expiry')?.value || '';
    const batchRaw = row.querySelector('.sp-item-batch')?.value || '';
    const expiry_date = typeof normalizeExpiryDate === 'function' ? normalizeExpiryDate(expRaw) : String(expRaw).trim();
    const batch_no = typeof normalizeBatchNo === 'function' ? normalizeBatchNo(batchRaw) : String(batchRaw).trim();
    const serialRaw = row.querySelector('.sp-item-serials')?.value || '';
    const serials = typeof parseSerialList === 'function' ? parseSerialList(serialRaw) : [];
    return {
    ...(type ? { type_id: type.id } : {}),
    name: same ? row.dataset.name : type ? type.label : text,
    ...(unit ? { unit } : {}),
    ...(expiry_date ? { expiry_date } : {}),
    ...(batch_no ? { batch_no } : {}),
    ...(serials.length ? { serials } : {}),
    qty: Number(row.querySelector('.sp-item-qty')?.value) || 0,
    unit_price: Number(row.querySelector('.sp-item-price')?.value) || 0,
    };
  }).filter(it => it.name || it.qty || it.unit_price);
}

// Unit, latest buying price and sale price of the chosen product, so a wrong price is noticed while typing.
function _refreshSupplierPurchaseItems() {
  const supplierId = document.getElementById('sp-supplier')?.value;
  const excludeId = document.getElementById('sp-items')?.dataset.purchase || null;
  const t = _invoiceText;
  const own = _lastPurchasePrices(supplierId, excludeId);
  const any = _lastPurchasePrices(null, excludeId);
  document.querySelectorAll('#sp-items .sp-item-row').forEach(row => {
    const input = row.querySelector('[data-invoice-lookup]');
    const type = input.dataset.selected ? _resolvePackageType(input.dataset.selected) : null;
    const unit = type ? _pkgTypeUnitLabel(type) : '';
    row.querySelector('.sp-item-unit').textContent = unit ? `(${unit})` : '';
    const showExp = type?.track_expiry === true || !!String(row.querySelector('.sp-item-expiry')?.value || '').trim() || !!String(row.querySelector('.sp-item-batch')?.value || '').trim();
    const expWrap = row.querySelector('.sp-item-expiry-wrap');
    const batchWrap = row.querySelector('.sp-item-batch-wrap');
    if (expWrap) expWrap.hidden = !showExp;
    if (batchWrap) batchWrap.hidden = !showExp;
    const serWrap = row.querySelector('.sp-item-serials-wrap');
    if (serWrap) serWrap.hidden = !(type?.track_serial === true || !!String(row.querySelector('.sp-item-serials')?.value || '').trim());
    const add = row.querySelector('.sp-item-new');
    if (add) add.style.display = type || !input.value.trim() ? 'none' : '';
    const price = row.querySelector('.sp-item-price');
    const info = row.querySelector('.sp-item-info');
    if (!type) {
      info.textContent = input.value.trim() ? t('متن آزاد؛ به فهرست کالا وصل نیست', 'Free text; not linked to the product list') : '';
      return;
    }
    const last = own.get(String(type.id)) || any.get(String(type.id));
    // Fill the price only while it is empty or still the one filled here.
    if (!row.dataset.photo && (!Number(price.value) || price.value === price.dataset.autoPrice)) {
      price.value = last ? String(last.price) : '';
      price.dataset.autoPrice = price.value;
      price.dispatchEvent(new Event('input'));
    }
    const sale = _pkgTypePrice(type.price);
    const supplier = last && String(last.supplier_id) !== String(supplierId)
      ? _supplierDisplayName((_db.students || []).find(s => String(s.id) === String(last.supplier_id))) : '';
    info.textContent = [
      last ? `${t('آخرین خرید', 'Last bought')}: ${fmt(last.price)} (${[DateService.disp(last.date), supplier].filter(Boolean).join('، ')})` : t('اولین خرید این کالا', 'First purchase of this product'),
      sale ? `${t('قیمت فروش', 'Sale price')}: ${fmt(sale)}` : '',
      sale && Number(price.value) > sale ? '⚠️ ' + t('خرید گران‌تر از قیمت فروش', 'Costs more than its sale price') : '',
    ].filter(Boolean).join(' · ');
  });
}

// ردیف خوانده‌شده از عکس که باید با کاغذ مقایسه شود. اینجاست تا پیش‌نویس برگشته هم بدون app-ai.js علامت داشته باشد.
function _markPurchasePhotoRow(row, texts) {
  row.classList.add('sp-photo-check');
  const note = document.createElement('div');
  note.className = 'invoice-photo-note';
  note.innerHTML = `<span>⚠ ${texts.map(text => `<span>${escapeHtml(text)}</span>`).join(' ')}</span>
    <button type="button" class="btn btn-ghost btn-sm" onclick="confirmPurchasePhotoRow(this)">درست است</button>`;
  row.prepend(note);
}
function confirmPurchasePhotoRow(button) {
  const row = button.closest('.sp-item-row');
  const missing = !row.querySelector('[data-invoice-lookup]').value.trim() ? row.querySelector('[data-invoice-lookup]')
    : !(Number(row.querySelector('.sp-item-qty').value) > 0) ? row.querySelector('.sp-item-qty')
      : row.querySelector('.sp-item-price').value === '' ? row.querySelector('.sp-item-price') : null;
  if (missing) { showToast('اول نام، تعداد و قیمت این ردیف را کامل کن', 'warning'); missing.focus(); return; }
  row.classList.remove('sp-photo-check');
  row.querySelector('.invoice-photo-note').remove();
  if (typeof _renderPurchasePhotoPanel === 'function') _renderPurchasePhotoPanel();
}
// دکمه فقط وقتی دیده می‌شود که مدیر سایت برای «خواندن عکس» مدلی روشن کرده باشد.
async function _showPurchasePhotoButton() {
  const box = document.getElementById('sp-photo');
  try {
    const response = await _apiFetch('/api/ai/status');
    if (response.ok && (await response.json()).image === true && box?.isConnected) box.hidden = false;
  } catch (_) { /* بدون هوش مصنوعی هم فرم کامل کار می‌کند */ }
}

function _onSupplierPurchaseProduct(input, explicit) {
  _refreshSupplierPurchaseItems();
  _recalcSupplierPurchaseTotal();
  if (explicit) input.closest('.sp-item-row').querySelector('.sp-item-qty').focus();
}

async function _addSupplierPurchaseProduct(button) {
  const input = button.parentElement.querySelector('[data-invoice-lookup]');
  const name = input.value.trim();
  if (!name || _teamAccessSession()) return;
  // Same name rules as the product list, so a second copy is never created.
  const existing = (_db.package_types || []).find(row => _serviceMergeKey(row.label) === _serviceMergeKey(name));
  const result = existing || await window.api.packageTypes.add({ label: name, unit: 'count' });
  if (result?.id == null || !input.isConnected) return;
  await selectInvoiceLookup(input, result.id, true);
  showToast(_invoiceText('به فهرست کالا وصل شد ✓', 'Linked to the product list ✓'), 'success');
}

function _recalcSupplierPurchaseTotal() {
  const items = _readSupplierPurchaseItems();
  const draft = { items };
  const manual = Number(document.getElementById('sp-total')?.value);
  const total = items.length ? _computePurchaseTotal(draft) : manual;
  const el = document.getElementById('sp-total-display');
  if (el) el.textContent = fmt(total);
  const wordsEl = document.getElementById('sp-total-words');
  if (wordsEl) {
    const w = total > 0 && typeof _numToPersianWords === 'function' ? _numToPersianWords(total) : '';
    wordsEl.textContent = w ? `${w} ${_curLabel()}` : '';
  }
  const inp = document.getElementById('sp-total');
  if (inp && items.length) inp.value = String(total);
  if (typeof window !== 'undefined') window._tpPurchaseCoverRefresh?.(); // جمع ردیف‌ها با کد عوض می‌شود و رویداد input ندارد
}

function _addSupplierPurchaseItemRow() {
  const box = document.getElementById('sp-items');
  if (!box) return;
  const idx = box.querySelectorAll('.sp-item-row').length;
  box.insertAdjacentHTML('beforeend', _supplierPurchaseItemRowHtml({}, idx));
  _refreshSupplierPurchaseItems();
  _recalcSupplierPurchaseTotal();
}

function _removeSupplierPurchaseItemRow(idx) {
  const row = document.querySelector(`#sp-items .sp-item-row[data-sp-item="${idx}"]`);
  if (row) row.remove();
  [...document.querySelectorAll('#sp-items .sp-item-row')].forEach((el, i) => { el.dataset.spItem = String(i); });
  _recalcSupplierPurchaseTotal();
  if (typeof _renderPurchasePhotoPanel === 'function') _renderPurchasePhotoPanel();
}

function onSupplierPurchaseSupplierChange() {
  const sid = document.getElementById('sp-supplier')?.value;
  const supplier = _supplierListSummary(sid);
  const dateVal = readCalendarDateField('sp-date') || _formatJalali(...todayJalali());
  const dueEl = document.getElementById('sp-due');
  if (dueEl && supplier && typeof _dueDateFromPaymentTerms === 'function') {
    dueEl.value = _dueDateFromPaymentTerms(supplier.payment_terms, dateVal) || '';
  }
  _refreshSupplierPurchaseItems();
  if (typeof _renderPurchasePhotoPanel === 'function') _renderPurchasePhotoPanel();
}

function _supplierPurchaseOptionsForPayment(supplierId, selectedPurchaseId) {
  const purchases = _rowsForSupplier('purchases', supplierId);
  const opts = ['<option value="">— بدون اتصال به خرید —</option>'];
  purchases.forEach(p => {
    const label = `${DateService.disp(p.date_jalali) || '—'} · ${escapeHtml(_purchaseItemsSummary(p))} · ${fmt(_computePurchaseTotal(p))}`;
    opts.push(`<option value="${p.id}" ${String(selectedPurchaseId) === String(p.id) ? 'selected' : ''}>${label}</option>`);
  });
  return opts.join('');
}

function onSupplierPaymentSupplierChange() {
  const sid = document.getElementById('spay-supplier')?.value;
  const sum = sid ? _supplierListSummary(sid) : { balance: 0 };
  const amt = document.getElementById('spay-amount');
  if (amt && !amt.dataset.userEdited) amt.value = sum.balance > 0 ? String(sum.balance) : '';
  const pur = document.getElementById('spay-purchase');
  if (pur) pur.innerHTML = _supplierPurchaseOptionsForPayment(sid, pur.value);
}

// ── پیش‌نویس محلی فرم خرید (۱۴۰۵/۱۰/۰۲) ───────────────────────────────────
// اگر گوشی برنامه را وسط پر کردن ببندد، فرم در همین دستگاه می‌ماند و با باز کردن دوباره برمی‌گردد.
// پیش‌نویس همان لحظه‌ی ثبت خرید پاک می‌شود (نه بعد از همگام‌سازی)، تا خرید و موجودی دوبار ثبت نشود.
let _openPurDraft = null;

function _purDraftScope() {
  const account = _sbUser?.id || 'local';
  return 'tp_purchase_draft:' + JSON.stringify([account, _workspaceOwnerId() || account, _currentAccountId()]) + ':';
}
function _findPurDraft(purchaseId, supplierId) {
  const scope = _purDraftScope();
  if (purchaseId != null) return _readSesDraft(scope + 'edit:' + purchaseId);
  let latest = null;
  try {
    for (const key of Object.keys(localStorage)) {
      const saved = key.startsWith(scope + 'new:') ? _readSesDraft(key) : null;
      if (!saved || (supplierId && saved.data.supplier !== String(supplierId))) continue;
      if (!latest || saved.at > latest.at) latest = saved;
    }
  } catch (_) {}
  return latest;
}
function _capturePurDraft() {
  const val = id => document.getElementById(id)?.value || '';
  return {
    ...(val('sp-warehouse') ? { warehouse_id: val('sp-warehouse') } : {}),
    supplier: val('sp-supplier'), date: readCalendarDateField('sp-date'), due: val('sp-due'), total: val('sp-total'),
    invoice: val('sp-invoice'), note: val('sp-note'), voiceText: val('sp-voice-text'), payNow: !!document.getElementById('sp-pay-now')?.checked,
    items: [...document.querySelectorAll('#sp-items .sp-item-row')].map(row => {
      const input = row.querySelector('[data-invoice-lookup]');
      const price = row.querySelector('.sp-item-price');
      return { type_id: input.dataset.selected || '', text: input.value, qty: row.querySelector('.sp-item-qty').value, price: price.value,
        auto: price.dataset.autoPrice ?? null, savedType: row.dataset.type, savedName: row.dataset.name, savedUnit: row.dataset.unit,
        // ردیف عکس که هنوز «درست است» نخورده، بعد از برگشت هم باید تأیید بخواهد
        ...(row.dataset.photo ? { photo: true, check: [...row.querySelectorAll('.invoice-photo-note span span')].map(span => span.textContent) } : {}) };
    }),
  };
}
function _persistOpenPurDraft() {
  const draft = _openPurDraft;
  if (!draft?.overlay.isConnected || !document.getElementById('sp-items')) return;
  try {
    if (draft.scope !== _purDraftScope()) return; // حساب یا فضای کاری عوض شده
    const data = _capturePurDraft();
    // برای خرید نو، تأمین‌کننده و تاریخ به‌تنهایی پیش‌نویس نمی‌سازد
    const pick = d => JSON.stringify(draft.editing ? d : [d.items, d.total, d.invoice, d.note, d.voiceText]);
    if (pick(data) === pick(draft.initial)) {
      if (draft.last) localStorage.removeItem(draft.key);
      draft.last = null;
      return;
    }
    const field = draft.overlay.contains(document.activeElement) ? document.activeElement : draft.field;
    let focus = null;
    if (field?.isConnected && typeof field.selectionStart === 'number') {
      const row = [...document.querySelectorAll('#sp-items .sp-item-row')].indexOf(field.closest('.sp-item-row'));
      focus = [row, row < 0 ? field.id : ['.sp-item-qty', '.sp-item-price'].find(name => field.matches(name)) || '[data-invoice-lookup]', field.selectionStart, field.selectionEnd];
    }
    const payload = JSON.stringify({ key: draft.key, base: draft.base, focus, scroll: draft.overlay.querySelector('.modal-body')?.scrollTop || 0, data });
    if (payload === draft.last) return;
    localStorage.setItem(draft.key, payload.slice(0, -1) + ',"at":' + Date.now() + '}');
    draft.last = payload;
  } catch (_) {}
}
function _clearOpenPurDraft() {
  const draft = _openPurDraft;
  if (!draft?.overlay.isConnected) return;
  _openPurDraft = null;
  clearInterval(draft.timer);
  try { localStorage.removeItem(draft.key); } catch (_) {}
}
function _startPurDraft(purchase, saved, prefilled) {
  const overlay = document.getElementById('modal-overlay');
  if (!overlay || !document.getElementById('sp-items')) return;
  clearInterval(_openPurDraft?.timer);
  const scope = _purDraftScope();
  const initial = _capturePurDraft();
  // اقلامی که از «سفارش خرید کم‌موجودی‌ها» آمده هم ارزش نگه داشتن دارد
  if (prefilled) initial.items = [];
  const draft = _openPurDraft = { overlay, scope, editing: !!purchase, base: purchase?.updated_at || '', initial, last: null,
    key: purchase ? scope + 'edit:' + purchase.id : saved?.key || scope + 'new:' + crypto.randomUUID() };
  if (saved) {
    draft.last = 'saved';
    _applyPurDraft(overlay, saved);
    if (saved.base !== draft.base) showToast('این خرید در این فاصله تغییر کرده؛ نوشته نیمه‌تمام تو در فرم است. پیش از ذخیره نگاه کن.', 'warning');
    else showToast('خرید نیمه‌تمام قبلی برگشت', 'info');
  }
  overlay.addEventListener('focusin', event => { draft.field = event.target; });
  draft.timer = setInterval(() => {
    if (overlay.isConnected) _persistOpenPurDraft();
    else clearInterval(draft.timer);
  }, 2500);
  if (!window._purDraftLifecycleBound) {
    window._purDraftLifecycleBound = true;
    document.addEventListener('visibilitychange', () => { if (document.hidden) _persistOpenPurDraft(); });
    window.addEventListener('pagehide', _persistOpenPurDraft);
  }
}
function _applyPurDraft(overlay, saved) {
  const data = saved.data;
  const set = (id, value) => { const field = document.getElementById(id); if (field && value != null) field.value = value; };
  const supplier = document.getElementById('sp-supplier');
  if ([...supplier.options].some(option => option.value === data.supplier)) supplier.value = data.supplier;
  supplier.dataset.chosen = '1';
  writeCalendarDateField('sp-date', data.date);
  if (data.warehouse_id) set('sp-warehouse', data.warehouse_id);
  for (const [id, key] of [['sp-due', 'due'], ['sp-invoice', 'invoice'], ['sp-note', 'note'], ['sp-voice-text', 'voiceText']]) set(id, data[key]);
  const pay = document.getElementById('sp-pay-now');
  if (pay) pay.checked = !!data.payNow;
  const box = document.getElementById('sp-items');
  // کالایی که در این فاصله حذف شده، با نامش به شکل متن آزاد برمی‌گردد
  box.innerHTML = data.items.map((item, i) => _supplierPurchaseItemRowHtml({ type_id: item.type_id && _resolvePackageType(item.type_id) ? item.type_id : null }, i)).join('');
  const rows = [...box.querySelectorAll('.sp-item-row')];
  data.items.forEach((item, i) => {
    Object.assign(rows[i].dataset, { type: item.savedType || '', name: item.savedName || '', unit: item.savedUnit || '' });
    rows[i].querySelector('[data-invoice-lookup]').value = item.text;
    rows[i].querySelector('.sp-item-qty').value = item.qty;
    rows[i].querySelector('.sp-item-price').value = item.price;
    if (item.photo) rows[i].dataset.photo = '1';
    if (item.check?.length) _markPurchasePhotoRow(rows[i], item.check);
  });
  _refreshSupplierPurchaseItems();
  // قیمت همان عددی می‌ماند که کاربر دیده؛ ولی قیمت خودکار با عوض کردن کالا دوباره به‌روز می‌شود
  data.items.forEach((item, i) => { if (item.price && item.auto != null) rows[i].querySelector('.sp-item-price').dataset.autoPrice = item.auto; });
  set('sp-total', data.total);
  _recalcSupplierPurchaseTotal();
  const [row, target, start, end] = saved.focus || [];
  setTimeout(() => {
    if (!overlay.isConnected) return;
    overlay.querySelector('.modal-body').scrollTop = Number(saved.scroll) || 0;
    const field = row >= 0 ? rows[row]?.querySelector(target) : target && document.getElementById(target);
    if (!field || !overlay.contains(field) || typeof field.setSelectionRange !== 'function') return;
    field.focus({ preventScroll: true });
    try { field.setSelectionRange(start, end); } catch (_) {}
    const rect = field.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > (window.visualViewport?.height || window.innerHeight)) field.scrollIntoView({ block: 'center' });
  }, 80);
}

async function _loadCashForecastData() {
  await _tpEnsureExtra();
  if (!_cashForecastReady()) {
    await Promise.all([_ensureDocumentParts([..._CASH_FORECAST_DOCUMENT_PARTS, ..._COMMITMENT_EXTRA_PARTS]), _ensureCompleteBusinessParts(_DASHBOARD_PARTS)]);
  }
  return _cashForecastReady();
}

// هنگام ثبت خرید نسیه همان‌جا گفته می‌شود پول سررسیدش جور می‌شود یا نه، و چه تاریخی بهتر است.
// فقط پیشنهاد است؛ چیزی ذخیره نمی‌کند و جلوی ثبت را نمی‌گیرد.
function _bindPurchaseCoverage(purchase) {
  window._tpPurchaseCoverRefresh = null;
  const panel = document.getElementById('sp-cover');
  if (!panel || !_teamCan('dashboard')) return;
  const workspace = window._activeDBKey;
  const alive = () => panel.isConnected && workspace === window._activeDBKey;
  const field = id => document.getElementById('sp-' + id);
  const money = value => `${fmt(value)} ${escapeHtml(_curShort())}`;
  const ready = () => typeof _cashForecastReady === 'function' && _cashForecastReady();
  let loading = false, failed = false, timer = 0, shown = '';

  async function load() {
    loading = true;
    try {
      failed = !await _loadCashForecastData();
    } catch (error) {
      failed = true;
      console.warn('[TeamPulse] purchase coverage load failed', error);
    } finally {
      loading = false;
      if (alive()) render();
    }
  }

  function show(level, html) {
    const key = level + html;
    if (key === shown && !panel.hidden) return; // پیشنهادهای بازشده با تایپ یادداشت بسته نشود
    shown = key;
    panel.hidden = !html;
    panel.className = 'form-group full cheque-liquidity-panel' + (level ? ' is-' + level : '');
    panel.innerHTML = html;
    const retry = panel.querySelector('[data-cover-retry]');
    if (retry) retry.onclick = () => { failed = false; render(); };
  }

  function pick(value) {
    const due = field('due');
    due.value = value;
    const visible = due.parentElement?.querySelector('input.cal-gregorian');
    if (visible) visible.value = jalaliStrToISO(value);
    due.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function render() {
    if (!alive()) return;
    const items = _readSupplierPurchaseItems();
    const amount = _supplierPurchaseTotal({ items, total_amount: field('total').value });
    if (!(amount > 0) || !field('supplier').value) return show('', '');
    if (!ready()) {
      if (!loading && !failed) void load();
      return show('', failed ? '<p>داده‌های مالی کامل نرسید؛ فعلاً نمی‌شود گفت پول این خرید جور است یا نه.</p><button type="button" class="btn btn-ghost btn-sm" data-cover-retry>تلاش مجدد</button>'
        : '<p>در حال بررسی اینکه پول این خرید جور می‌شود…</p>');
    }
    const cover = _purchaseCoverage({
      id: purchase?.id ?? Number.MAX_SAFE_INTEGER, supplier_id: field('supplier').value,
      date_jalali: readCalendarDateField('sp-date'), items, total_amount: amount, currency: purchase?.currency || _mainCurrency(),
    });
    if (!cover) return show('', '');
    if (!cover.hasAccounts) return show('', '<p>موجودی بانک و صندوق ثبت نشده است؛ برای همین نمی‌شود گفت پول این خرید جور است یا نه.</p>');
    const payNow = !!field('pay-now')?.checked;
    const due = payNow ? '' : _forecastDate(field('due').value);
    const dueIn = payNow ? 0 : due ? _daysUntil(due) : null;
    const far = dueIn > _PURCHASE_COVER_DAYS;
    const at = dueIn == null || far ? null : cover.at(dueIn);
    const receipts = (forecast => [...forecast.cheques, ...forecast.incoming])(_cashForecast(_PURCHASE_COVER_DAYS));
    const options = payNow || far || at?.state === 'ready' ? [] : _purchaseDueSuggestions(cover, receipts, Math.max(0, dueIn ?? 0));
    let title, detail = '';
    if (far) title = 'سررسید بیشتر از ۹۰ روز دیگر است؛ از حالا قابل پیش‌بینی نیست';
    else if (!at) {
      title = 'سررسید پرداخت ندارد';
      detail = 'تا تاریخ نداشته باشد، هشدار و پیش‌بینی برایش ساخته نمی‌شود.';
    } else {
      const { own, harmed } = at;
      const when = payNow ? 'امروز' : escapeHtml(DateService.disp(at.date));
      title = at.state === 'ready' ? `✓ پول این خرید برای ${when} آماده است`
        : own.state === 'short' ? `برای ${when}، ${money(own.gap)} کم است`
        : at.state === 'short' ? 'پول این خرید هست، ولی تعهد بعدی بی‌پول می‌ماند'
        : `پول این خرید به رسیدن دریافتی‌ها وابسته است`;
      if (own.state === 'depends' && at.state === 'depends') detail = `بدون دریافتی‌ها، ${money(own.gap)} کم است.`;
      if (harmed) detail += `${detail ? '<br>' : ''}با این خرید، برای «${escapeHtml(harmed.title)} · ${escapeHtml(harmed.name)}» در ${escapeHtml(DateService.disp(harmed.date))}، ${harmed.state === 'depends' ? `${money(harmed.gap)} کم می‌آید، مگر دریافتی‌ها برسد` : `حتی با رسیدن دریافتی‌ها ${money(harmed.deficit)} کم می‌آید`}.`;
    }
    const level = !at ? 'warn' : { ready: 'ok', depends: 'warn', short: 'danger' }[at.state];
    show(far ? '' : level, `<strong>${title}</strong>${detail ? `<p>${detail}</p>` : ''}
      ${options.length ? `<p>سررسید بهتر:</p><div class="cheque-date-options">${options.map(o =>
        `<button type="button" class="chip" data-cover-due="${escapeHtml(o.date)}">${escapeHtml(DateService.disp(o.date))} · ${o.state === 'ready' ? 'پولش آماده است' : 'اگر دریافتی‌ها برسد'}</button>`).join('')}</div>`
        : at && at.state === 'short' && !payNow ? '<p>تا ۹۰ روز آینده تاریخی بدون کمبود پیدا نشد؛ مبلغ کمتر یا پیگیری دریافتی‌ها را در نظر بگیر.</p>' : ''}
      <small>فقط با موجودی و دریافتی‌های ثبت‌شده حساب شده؛ فروش آینده در آن نیست.</small>`);
    panel.querySelectorAll('[data-cover-due]').forEach(button => { button.onclick = () => pick(button.dataset.coverDue); });
  }

  const refresh = () => { clearTimeout(timer); timer = setTimeout(render, 300); };
  window._tpPurchaseCoverRefresh = refresh;
  const form = panel.closest('.form-grid');
  for (const type of ['input', 'change']) form.addEventListener(type, refresh);
}

async function openSupplierPurchaseModal(supplierId, purchaseId, preset = null) {
  if (typeof _ensureBusinessPartLoaded === 'function') {
    try {
      // Wait for the full lists: while the page is still loading them the supplier list is briefly empty,
      // and the last buying price may be on an older page.
      await Promise.all([_ensureCompleteBusinessParts(['students', 'purchases']), _ensureDocumentParts(['package_types'])]);
    } catch (e) { /* */ }
  }
  const editing = purchaseId != null && purchaseId !== '';
  let purchase = null;
  if (editing) {
    const all = await window.api.purchases.getAll();
    purchase = all.find(p => String(p.id) === String(purchaseId));
    if (!purchase) { showToast('خرید پیدا نشد', 'error'); return; }
    supplierId = purchase.supplier_id;
  }
  // خریدی که با کالای مشخص باز شده (خرید سریع یا کم‌موجودی‌ها) پیش‌نویس قبلی را نمی‌آورد؛ آن پیش‌نویس می‌ماند
  const savedDraft = preset ? null : _findPurDraft(editing ? purchase.id : null, supplierId);
  const suppliers = _suppliersForFinance({ existingSupplierId: purchase?.supplier_id });
  const supplier = supplierId ? suppliers.find(s => String(s.id) === String(supplierId)) : suppliers[0];
  if (!supplier) { showToast('تأمین‌کنندهٔ قابل انتخابی پیدا نشد', 'error'); return; }
  const sid = supplier.id;
  let defaultItems = [{ name: '', qty: 1, unit_price: '' }];
  if (!editing && Array.isArray(preset?.items) && preset.items.length) {
    defaultItems = preset.items.map(it => {
      const pt = it?.type_id != null ? (_db.package_types || []).find(t => String(t.id) === String(it.type_id)) : null;
      return { ...(pt ? { type_id: pt.id } : {}), name: it?.name || pt?.label || '', unit: it?.unit || pt?.unit || 'count',
        qty: Number(it?.qty) > 0 ? Number(it.qty) : 1, unit_price: Number(it?.unit_price) > 0 ? Number(it.unit_price) : '' };
    });
  } else if (!editing && preset?.type_id != null) {
    const pt = (_db.package_types || []).find(t => String(t.id) === String(preset.type_id));
    if (pt) {
      defaultItems = [{ type_id: pt.id, name: pt.label || '', unit: pt.unit || 'count', unit_label: pt.unit_label || '', qty: 1, unit_price: '' }];
    }
  }
  const items = (purchase && Array.isArray(purchase.items) && purchase.items.length)
    ? purchase.items
    : defaultItems;
  const today = _formatJalali(...todayJalali());
  const dateVal = purchase?.date_jalali || today;
  const dueDefault = purchase?.due_date_jalali || purchase?.due_date
    || (typeof _dueDateFromPaymentTerms === 'function' ? _dueDateFromPaymentTerms(supplier.payment_terms, dateVal) : '');
  const total = purchase ? _computePurchaseTotal(purchase) : 0;
  const itemsHtml = items.map((it, i) => _supplierPurchaseItemRowHtml(it, i)).join('');

  const spVoiceHtml = !editing ? `<div class="form-group full sp-voice-card" id="sp-voice-box">
      ${typeof _voiceGuideBannerHtml === 'function' ? _voiceGuideBannerHtml('purchase') : ''}
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-block-end:6px">
        <label class="form-label" style="margin:0">🎤 ثبت خرید با صدا یا متن (اختیاری)</label>
      </div>
      <div class="voice-form-field tp-voice-field">
        <textarea class="form-textarea" id="sp-voice-text" data-voice data-voice-hint="purchase" rows="2" placeholder="بگو یا بنویس: ۵ کارتن قهوه هر کدام ۸۰۰ هزار تومان، ۱۰ بسته لیوان ۲۰۰ هزار تومان"></textarea>
        <button data-voice-apply type="button" class="btn btn-primary btn-sm" onclick="applySupplierPurchaseVoice(this)">✨ استخراج اقلام خرید</button>
      </div>
      <div id="sp-voice-status" class="tp-desc" role="status" style="font-size:11.5px;color:var(--accent2);margin-block-start:5px"></div>
    </div>` : '';
  const totalWordsInit = total > 0 && typeof _numToPersianWords === 'function' ? `${_numToPersianWords(total)} ${_curLabel()}` : '';

  openModal(editing ? '✏️ ویرایش خرید از تامین‌کننده' : '🛍 خرید از تامین‌کننده', `
    <div class="form-grid purchase-compact">
      ${editing ? '' : `<div class="form-group full" id="sp-photo" hidden><button type="button" class="btn btn-ghost btn-sm" onclick="pickInvoicePhoto('purchase')">📷 ورود از عکس فاکتور</button></div>`}
      ${spVoiceHtml}
      <div class="form-group full">
        <label class="form-label">تامین‌کننده *</label>
        <select class="form-select" id="sp-supplier" onchange="onSupplierPurchaseSupplierChange()">${_supplierPickerOptionsHtml(sid, purchase?.supplier_id)}</select>
      </div>
      <div class="form-group">
        ${calendarDateFieldHtml('sp-date', dateVal, 'تاریخ خرید')}
        ${typeof warehouseField === 'function' ? warehouseField('sp', editing ? purchase.warehouse_id || 'main' : preset?.warehouse_id) : ''}
      </div>
      <div class="form-group">
        <label class="form-label">سررسید پرداخت</label>
        <input class="form-input jdate" id="sp-due" value="${escapeHtml(dueDefault)}" placeholder="انتخاب تاریخ">
      </div>
      <div class="form-group full">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
          <label class="form-label" style="margin:0">اقلام خرید</label>
          <span class="sp-items-actions"><button type="button" class="btn btn-ghost btn-sm tp-scan-btn" onclick="scanSupplierPurchaseBarcode()" title="اسکن بارکد" aria-label="اسکن بارکد">📷 بارکد</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="_addSupplierPurchaseItemRow()">+ ردیف</button></span>
        </div>
        <div id="sp-items" data-purchase="${editing ? Number(purchaseId) : ''}">${itemsHtml}</div>
      </div>
      <div class="form-group">
        <label class="form-label">مبلغ کل</label>
        <input class="form-input amount-input" id="sp-total" type="text" inputmode="decimal" data-num value="${total || ''}" oninput="_recalcSupplierPurchaseTotal()">
        <p style="font-size:11px;color:var(--text3);margin:4px 0 0">جمع محاسبه‌شده: <strong id="sp-total-display">${fmt(total)}</strong></p>
        <div id="sp-total-words" class="tp-amount-words">${escapeHtml(totalWordsInit)}</div>
      </div>
      <div class="form-group">
        <label class="form-label">واحد پول</label>
        <select class="form-select" id="sp-currency" disabled title="فاز ۱: خرید فقط به تومان؛ گزارش هزینه‌ها چندارزی نیست"><option value="${_curLabel()}" selected>${_curLabel()}</option></select>
      </div>
      <div class="form-group full cheque-liquidity-panel" id="sp-cover" hidden aria-live="polite"></div>
      <div class="form-group">
        <label class="form-label">شماره فاکتور</label>
        <input class="form-input" id="sp-invoice" value="${escapeHtml(purchase?.invoice_no || '')}" placeholder="اختیاری">
      </div>
      <div class="form-group full">
        <label class="form-label">یادداشت</label>
        <input class="form-input" id="sp-note" value="${escapeHtml(purchase?.note || '')}">
      </div>
      ${editing ? '' : `<div class="form-group full">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px">
          <input type="checkbox" id="sp-pay-now"> همین الان پرداخت ثبت شود
        </label>
      </div>`}
    </div>
    ${editing ? window._financeDocHistoryHtml?.(['purchases', purchaseId]) || '' : ''}
  `, [
    { label: 'ذخیره', cls: 'btn-primary', action: `saveSupplierPurchase(${editing ? Number(purchaseId) : 'null'})` },
    { label: '📤 ارسال سفارش', cls: 'btn-ghost btn-sm', action: 'openSupplierOrderShareModal()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
  const supplierSelect = document.getElementById('sp-supplier');
  // بدون انتخاب کاربر، فرم نفر اول فهرست را نشان می‌دهد؛ فقط در آن حالت فروشنده عکس خودکار انتخاب می‌شود.
  if (supplierId) supplierSelect.dataset.chosen = '1';
  supplierSelect.addEventListener('change', () => { supplierSelect.dataset.chosen = '1'; });
  if (!editing) void _showPurchasePhotoButton();
  const box = document.getElementById('sp-items');
  _bindInvoiceLookups(box);
  // Also runs after free typing and after an exact name links itself.
  for (const type of ['input', 'change']) box.addEventListener(type, event => {
    if (event.target.matches('[data-invoice-lookup]') || (type === 'change' && event.target.matches('.sp-item-price'))) _refreshSupplierPurchaseItems();
  });
  if (typeof _bindPurchaseCoverage === 'function') _bindPurchaseCoverage(purchase);
  _refreshSupplierPurchaseItems();
  _recalcSupplierPurchaseTotal();
  _startPurDraft(purchase, savedDraft, !!preset?.items?.length);
}

function _supplierOrderDetails(purchase, supplier, branding, packageTypes) {
  const products = new Map(packageTypes.map(type => [String(type.id), type]));
  const items = (Array.isArray(purchase.items) ? purchase.items : []).map(item => {
    const type = products.get(String(item.type_id));
    const unit = _pkgTypeUnitLabel(item) || (item.unit !== 'custom' && item.unit) || _pkgTypeUnitLabel(type) || 'عدد';
    return {
      name: String(item.name || type?.label || '').trim(),
      qty: Number(item.qty),
      unit,
      sku: String(type?.sku ?? '').trim(),
    };
  }).filter(item => item.name || item.qty > 0);
  return {
    store: branding.name,
    phone: branding.phone,
    date: purchase.date_jalali || '—',
    supplier: supplier ? _supplierDisplayName(supplier) : purchase.supplier_name || '—',
    items,
  };
}

function _supplierOrderText(order, { codeTicks = false, compact = false } = {}) {
  const header = [order.store, order.phone,
    compact ? `${order.date} | ${order.supplier}` : `تاریخ سفارش: ${order.date}\nتأمین‌کننده: ${order.supplier}`];
  const rows = order.items.map((item, index) => {
    const code = item.sku && codeTicks ? `\`${item.sku}\`` : item.sku || '—';
    return `${index + 1}. ${item.name} | ${item.qty} ${item.unit} | ${code}`;
  });
  return [...header.filter(Boolean), ...(compact ? [] : ['']), ...rows].join('\n');
}

function _supplierOrderDialNumber(value) {
  const number = enDigits(value || '').replace(/[٠-٩]/g, digit => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit))
    .replace(/[\s().\-]/g, '');
  return /^\+?\d+$/.test(number) ? number : '';
}

function _supplierOrderLinks(order, supplierPhone) {
  const number = _supplierOrderDialNumber(supplierPhone);
  const international = number.replace(/^\+|^00/, '').replace(/^0(?=9\d{9}$)/, '98');
  const whatsapp = /^989\d{9}$/.test(international) ||
    (!international.startsWith('98') && (/^\+|^00/.test(number)) && /^[1-9]\d{6,14}$/.test(international))
    ? international : '';
  const message = encodeURIComponent(_supplierOrderText(order, { codeTicks: true }));
  return {
    telegram: `https://t.me/share/url?url=&text=${message}`,
    whatsapp: `https://wa.me/${whatsapp}?text=${message}`,
    sms: `sms:${number}?body=${encodeURIComponent(_supplierOrderText(order, { compact: true }))}`,
  };
}

function _supplierOrderTable(order, copyCodes = false) {
  const rows = order.items.map((item, index) => `<tr>
    <td>${index + 1}</td><td>${escapeHtml(item.name)}</td>
    <td>${escapeHtml(item.qty)} ${escapeHtml(item.unit)}</td>
    <td><bdi class="supplier-order-code">${escapeHtml(item.sku || '—')}</bdi>${copyCodes && item.sku
      ? ' <button type="button" data-copy-code>📋 کپی</button>' : ''}</td>
  </tr>`).join('');
  return `<table class="supplier-order-table"><thead><tr><th scope="col">ردیف</th><th scope="col">نام محصول</th><th scope="col">تعداد${copyCodes ? '' : ' / واحد'}</th><th scope="col">کد محصول</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// Also embedded in the offline HTML file. Keep this function self-contained.
async function _copySupplierOrderText(text, container) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement('textarea');
    field.value = text;
    field.readOnly = true;
    field.style.cssText = 'position:fixed;inset-block-start:0;inset-inline-start:0;opacity:0';
    const focused = document.activeElement;
    container.append(field);
    try {
      field.select();
      field.setSelectionRange(0, text.length);
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      field.remove();
      focused?.focus();
    }
  }
}

function _supplierOrderHtml(order) {
  const phones = String(order.phone || '').split(/\s*[/،,؛]\s*/).filter(Boolean).map(phone => {
    const number = _supplierOrderDialNumber(phone);
    return number ? `<a href="tel:${escapeHtml(number)}"><bdi>${escapeHtml(phone)}</bdi></a>` : escapeHtml(phone);
  }).join(' / ');
  return `<!doctype html>
<html lang="fa" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>سفارش خرید</title>
<style>
body{font:1rem/1.6 system-ui,sans-serif;color:#182035;background:#fff;max-inline-size:50rem;margin:1rem auto;padding-inline:0.75rem}
h1{font-size:1.35rem;margin-block:0 0.25rem} p{margin-block:0.25rem}
.actions{display:flex;flex-wrap:wrap;gap:0.5rem;margin-block:1rem 0.5rem}
button{font:inherit;color:#143a69;background:#eef5ff;border:1px solid #bacbe1;border-radius:0.35rem;padding:0.25rem 0.5rem;min-block-size:2.5rem;cursor:pointer}
table{border-collapse:collapse;inline-size:100%;text-align:start;font-size:0.9rem}
th,td{text-align:start;border-block-end:1px solid #d5dfeb;padding:0.35rem;overflow-wrap:anywhere}
th{background:#edf2f8} td button{margin-block:0.2rem} .supplier-order-code{font-variant-numeric:tabular-nums}
@media print{button,#copy-status{display:none}}
</style></head><body>
<h1>${escapeHtml(order.store)}</h1>
${phones ? `<p>${phones}</p>` : ''}
<p>تاریخ سفارش: ${escapeHtml(order.date)}</p><p>تأمین‌کننده: ${escapeHtml(order.supplier)}</p>
<div class="actions"><button type="button" id="copy-all"${order.items.some(item => item.sku) ? '' : ' disabled'}>📋 کپی همه کدها</button><button type="button" id="print-order">🖨 چاپ</button></div>
<p id="copy-status" role="status"></p>
${_supplierOrderTable(order, true)}
<script>
${_copySupplierOrderText.toString()}
const messages = new WeakMap();
async function copyCodes(button, text, label) {
  const copied = await _copySupplierOrderText(text, document.body);
  document.getElementById('copy-status').textContent = copied ? '' : 'کپی انجام نشد. کد را انتخاب و دستی کپی کنید.';
  if (!copied) return;
  clearTimeout(messages.get(button));
  button.textContent = '✓ کپی شد';
  messages.set(button, setTimeout(() => { button.textContent = label; }, 2000));
}
const codes = Array.from(document.querySelectorAll('[data-copy-code]'));
const codeFor = button => button.previousElementSibling.textContent;
codes.forEach(button => button.addEventListener('click', () => copyCodes(button, codeFor(button), '📋 کپی')));
document.getElementById('copy-all').addEventListener('click', event => copyCodes(event.currentTarget, codes.map(codeFor).join('\\n'), '📋 کپی همه کدها'));
document.getElementById('print-order').addEventListener('click', () => window.print());
</script></body></html>`;
}

async function _shareSupplierOrderFile(order) {
  const date = enDigits(order.date).replace(/[^\d]+/g, '-').replace(/^-|-$/g, '');
  const file = new File([_supplierOrderHtml(order)], `order-${date || 'undated'}.html`, { type: 'text/html' });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function openSupplierOrderShareModal(purchaseId) {
  if (document.getElementById('supplier-order-share')) return;
  const form = purchaseId == null ? document.getElementById('sp-items') : null;
  if (purchaseId == null && !form) return;
  let purchase;
  let branding;
  try {
    [purchase, branding] = await Promise.all([
      form ? {
        supplier_id: document.getElementById('sp-supplier')?.value,
        date_jalali: readCalendarDateField('sp-date'),
        items: _readSupplierPurchaseItems().filter(item => item.name || item.type_id || item.qty !== 1 || item.unit_price),
      } : window.api.purchases.getAll().then(rows => rows.find(row => String(row.id) === String(purchaseId))),
      _requestInvoiceAction('branding', {}).then(result => result.branding).catch(() => null),
      typeof _ensureDocumentParts === 'function' ? _ensureDocumentParts(['package_types']).catch(() => {}) : null,
      typeof _ensureCompleteBusinessParts === 'function' ? _ensureCompleteBusinessParts(['students']).catch(() => {}) : null,
    ]);
  } catch {
    showToast('خواندن سفارش ممکن نشد', 'error');
    return;
  }
  if ((form && !form.isConnected) || document.getElementById('supplier-order-share')) return;
  if (!purchase) { showToast('خرید پیدا نشد', 'error'); return; }
  if (form && !purchase.date_jalali) { showToast('تاریخ خرید را وارد کنید', 'error'); return; }
  const supplier = (_db.students || []).find(row => String(row.id) === String(purchase.supplier_id));
  const order = _supplierOrderDetails(purchase, supplier, {
    name: branding?.name?.trim() || (typeof META !== 'undefined' && META?.appTitle) || 'تیم‌پالس',
    phone: branding?.phone?.trim() || '',
  }, _db.package_types || []);
  if (!order.items.length || order.items.some(item => !item.name || !Number.isFinite(item.qty) || item.qty <= 0)) {
    showToast('نام و تعداد اقلام سفارش را کامل کنید', 'error');
    return;
  }

  const links = _supplierOrderLinks(order, supplier?.phone);
  const dialog = document.createElement('dialog');
  dialog.id = 'supplier-order-share';
  dialog.className = 'supplier-order-share';
  dialog.setAttribute('dir', 'rtl');
  dialog.setAttribute('aria-labelledby', 'supplier-order-share-title');
  dialog.innerHTML = `
    <div class="supplier-order-share-header">
      <h2 id="supplier-order-share-title">📤 ارسال سفارش به تأمین‌کننده</h2>
      <form method="dialog"><button type="submit" class="btn btn-ghost btn-sm" autofocus>بستن</button></form>
    </div>
    <div class="supplier-order-preview">
      <strong>${escapeHtml(order.store)}</strong>${order.phone ? ` · <bdi>${escapeHtml(order.phone)}</bdi>` : ''}
      <div>تاریخ سفارش: ${escapeHtml(order.date)}</div><div>تأمین‌کننده: ${escapeHtml(order.supplier)}</div>
    </div>
    ${_supplierOrderTable(order)}
    <div class="supplier-order-actions">
      <a class="btn btn-ghost btn-sm" href="${escapeHtml(links.telegram)}" target="_blank" rel="noopener noreferrer">✈️ تلگرام</a>
      <a class="btn btn-ghost btn-sm" href="${escapeHtml(links.whatsapp)}" target="_blank" rel="noopener noreferrer">💬 واتساپ</a>
      <a class="btn btn-ghost btn-sm" href="${escapeHtml(links.sms)}">📱 پیامک</a>
      <button type="button" class="btn btn-ghost btn-sm" data-copy-order>📋 کپی متن سفارش</button>
      <button type="button" class="btn btn-primary btn-sm" data-share-order>📥 دانلود / اشتراک فایل سفارش HTML</button>
    </div>
    <div role="status" data-order-status></div>`;
  dialog.querySelector('[data-copy-order]').addEventListener('click', async () => {
    const copied = await _copySupplierOrderText(_supplierOrderText(order), dialog);
    dialog.querySelector('[data-order-status]').textContent = copied ? '✓ متن سفارش کپی شد' : 'کپی متن سفارش انجام نشد';
  });
  dialog.querySelector('[data-share-order]').addEventListener('click', () => _shareSupplierOrderFile(order));
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

async function saveSupplierPurchase(purchaseId) {
  const supplierId = +(document.getElementById('sp-supplier')?.value || 0);
  if (!supplierId) { showToast('تامین‌کننده را انتخاب کنید', 'error'); return; }
  const previous = purchaseId == null ? null : (_db.purchases || []).find(row => String(row.id) === String(purchaseId));
  if (!_isSupplierAvailableForEntry(supplierId, previous?.supplier_id)) {
    showToast('برای ثبت جدید یک تأمین‌کنندهٔ فعال انتخاب کن', 'error'); return;
  }
  const dateJalali = readCalendarDateField('sp-date');
  if (!dateJalali) { showToast('تاریخ خرید را وارد کنید', 'error'); return; }
  const unchecked = document.querySelector('#sp-items .sp-photo-check');
  if (unchecked) {
    unchecked.scrollIntoView({ block: 'center' });
    showToast('اول ردیف‌های علامت‌دار عکس را با کاغذ مقایسه کن و «درست است» را بزن', 'warning'); return;
  }
  const items = _readSupplierPurchaseItems();
  const totalManual = +(document.getElementById('sp-total')?.value || 0);
  const draft = { items, total_amount: totalManual };
  const total = items.length ? _computePurchaseTotal(draft) : totalManual;
  if (!(total > 0)) { showToast('مبلغ خرید را وارد کنید', 'error'); return; }
  const payload = {
    supplier_id: supplierId,
    ...(typeof warehouseSelection === 'function' ? warehouseSelection('sp') : {}),
    date_jalali: dateJalali,
    due_date_jalali: (document.getElementById('sp-due')?.value || '').trim(),
    items,
    total_amount: total,
    currency: _mainCurrency(),
    invoice_no: (document.getElementById('sp-invoice')?.value || '').trim(),
    note: (document.getElementById('sp-note')?.value || '').trim(),
  };
  const editing = purchaseId != null && purchaseId !== '' && !Number.isNaN(Number(purchaseId));
  let savedId = editing ? Number(purchaseId) : null;
  if (editing) {
    await window.api.purchases.update({ id: savedId, ...payload });
    _clearOpenPurDraft();
  } else {
    const res = await window.api.purchases.add(payload);
    _clearOpenPurDraft();
    savedId = res?.id != null ? Number(res.id) : savedId;
    const payNow = !!document.getElementById('sp-pay-now')?.checked;
    if (payNow && savedId != null && typeof _syncSupplierPaymentExpense === 'function') {
      _syncSupplierPaymentExpense({
        supplier_id: supplierId,
        purchase_id: savedId,
        amount: total,
        currency: payload.currency,
        date_jalali: dateJalali,
        payment_method: 'نقدی',
        note: 'پرداخت هنگام ثبت خرید',
      });
    }
  }
  const nowIso = new Date().toISOString();
  if (items.length && Array.isArray(_db.package_types)) {
    let ptChanged = false;
    for (const it of items) {
      const unitCost = Number(it?.unit_price || 0);
      if (!(unitCost > 0) || !it?.type_id) continue;
      const pt = _db.package_types.find(x => String(x.id) === String(it.type_id));
      if (!pt || pt.item_kind === 'service') continue;
      pt.replacement_cost = unitCost;
      pt.replacement_cost_updated_at = nowIso;
      pt.updated_at = nowIso;
      ptChanged = true;
    }
    const sup = (_db.students || []).find(s => String(s.id) === String(supplierId));
    if (sup && ptChanged) {
      sup.price_list_updated_at = nowIso;
      sup.price_list_updated_jalali = dateJalali;
    }
    if (ptChanged && typeof _save === 'function') _save();
  }
  try { if (typeof _syncToServer === 'function') await _syncToServer(); } catch (e) { /* */ }
  closeModal();
  showToast('خرید ذخیره شد ✓', 'success');
  if (currentPage === 'suppliers') await renderSuppliers(currentSuppliersSearch());
  else if (currentPage === 'payments' && _paymentsTab === 'cheques') await renderPayments();
  else if (typeof renderPage === 'function') await renderPage();
  if (!editing && items.length && _priceAllowed()) {
    const sup = (_db.students || []).find(s => String(s.id) === String(supplierId));
    const sug = _purchaseSalePriceSuggestions(items, sup, _db.package_types || []);
    if (sug.length) _openPurchaseSalePriceUpdateModal(sug, sup);
  }
}
saveSupplierPurchase = _tpOncePerForm(saveSupplierPurchase);

async function deleteSupplierPurchase(id) {
  if (!id) return;
  if (window._financeLockStops?.('purchases', (_db.purchases || []).find(row => String(row.id) === String(id)), null)) return;
  if (!await tpConfirm('این خرید از تامین‌کننده حذف شود؟')) return;
  const refresh = async () => {
    if (currentPage === 'suppliers') await renderSuppliers(currentSuppliersSearch());
    else if (typeof renderPage === 'function') await renderPage();
  };
  if (typeof _tpUndoableDelete === 'function') {
    await _tpUndoableDelete({
      label: 'خرید حذف شد',
      collections: ['purchases'],
      run: async () => { await window.api.purchases.delete(id); },
      refresh,
    });
  } else {
    await window.api.purchases.delete(id);
    showToast('حذف شد ✓', 'success');
    await refresh();
  }
  const el = document.getElementById('sup-purchase-row-' + id);
  if (el) {
    el.style.transition = 'opacity .2s';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 200);
  }
}

function _analyzeOutgoingChequeLiquidity({ amount, dueDay, todayDay, monthKey, expenseId, outgoingCheques, forecast }) {
  const pending = outgoingCheques.filter(row => Number.isFinite(row.dueDay) &&
    (expenseId == null || String(row.expenseId) !== String(expenseId)));
  const nearby = pending.filter(row => Math.abs(row.dueDay - dueDay) <= 7)
    .sort((a, b) => a.dueDay - b.dueDay);
  const sameMonth = pending.filter(row => row.monthKey === monthKey);
  const future = pending.filter(row => row.dueDay >= todayDay);
  const summarize = rows => ({ count: rows.length, total: rows.reduce((sum, row) => sum + row.amount, 0) });
  const conservative = forecast.withoutUncertainReceipts - amount;
  const optimistic = forecast.ifAllCollected - amount;
  const shortfall = Math.max(0, -optimistic);
  const clustered = nearby.length >= 2;
  return {
    nearby, nearbySummary: summarize(nearby), sameMonth: summarize(sameMonth), future: summarize(future),
    cash: forecast.cash, conservative, optimistic, shortfall, clustered,
    level: shortfall > 0 ? 'danger' : conservative <= 0 || clustered ? 'warn' : 'ok',
    friday: new Date(dueDay * 86400000).getUTCDay() === 5,
  };
}

function _suggestSaferOutgoingChequeDates({ amount, dueDay, todayDay, expenseId, outgoingCheques, forecast }) {
  const start = Math.max(Number.isFinite(dueDay) ? dueDay : todayDay, todayDay);
  const changes = new Map();
  const add = (dueIn, conservative, optimistic) => {
    const key = todayDay + dueIn;
    const delta = changes.get(key) || { conservative: 0, optimistic: 0 };
    delta.conservative += conservative;
    delta.optimistic += optimistic;
    changes.set(key, delta);
  };
  for (const item of forecast.outgoing) add(item.dueIn, -item.amount, -item.amount + (item.handoffCoverage || 0));
  for (const item of [...forecast.cheques, ...forecast.incoming]) add(item.dueIn, 0, item.amount);

  // Start with the forecast on the final candidate day and unwind a day's movements after scoring it.
  let { withoutUncertainReceipts, ifAllCollected } = forecast;
  const candidates = [];
  for (let candidate = start + 60; candidate >= start + 7; candidate--) {
    const result = _analyzeOutgoingChequeLiquidity({
      amount, dueDay: candidate, todayDay, expenseId, outgoingCheques,
      forecast: { cash: forecast.cash, withoutUncertainReceipts, ifAllCollected },
    });
    if (!result.friday && result.level !== 'danger') {
      candidates.push({
        day: candidate, level: result.level, count: result.nearbySummary.count,
        conservative: result.conservative, optimistic: result.optimistic,
      });
    }
    const delta = changes.get(candidate);
    if (delta) {
      withoutUncertainReceipts -= delta.conservative;
      ifAllCollected -= delta.optimistic;
    }
  }
  return candidates.sort((a, b) => Number(a.level === 'warn') - Number(b.level === 'warn') ||
    a.count - b.count || b.conservative - a.conservative || b.optimistic - a.optimistic || a.day - b.day).slice(0, 3);
}

function _bindOutgoingChequeLiquidity(expenseId) {
  const panel = document.getElementById('spay-cheque-liquidity');
  const field = name => document.getElementById('spay-' + name);
  const workspace = window._activeDBKey;
  const businessParts = ['students', 'packages', 'payments', 'expenses', 'purchases', 'reminders'];
  const documentParts = () => [..._CASH_FORECAST_DOCUMENT_PARTS, 'account_transfers'];
  const ready = () => typeof _cashForecast === 'function' && !window._initialServerLoadPending &&
    documentParts().every(_tpPartLoaded) &&
    businessParts.every(_sbUser ? _businessPartCompleteAndFresh : _tpPartLoaded);
  const day = date => {
    const iso = jalaliStrToISO(date);
    return iso ? Date.parse(iso + 'T00:00:00Z') / 86400000 : NaN;
  };
  const money = value => `${value < 0 ? 'منفی ' : ''}${fmt(Math.abs(value))} ${escapeHtml(_curShort())}`;
  const summary = ({ count, total }) => `${fa(count)} چک، ${money(total)}`;
  let loading = false;
  let failed = false;
  let handoffRequested = false;

  function canSuggestHandoff() {
    return expenseId == null && typeof _teamCan === 'function' && _teamCan('suppliers') &&
      _moduleEnabled('suppliers');
  }

  async function loadHandoffChoices() {
    handoffRequested = true;
    try {
      await _tpEnsureChunk('app-finance.js');
      if (!panel.isConnected || workspace !== window._activeDBKey || !canSuggestHandoff()) return;
      if (_sbUser) await _ensureCompleteBusinessParts(['students', 'payments', 'expenses']);
    } catch (error) {
      console.warn('[TeamPulse] cheque handoff suggestions load failed', error);
    } finally {
      if (panel.isConnected && workspace === window._activeDBKey) render();
    }
  }

  function renderHandoffChoices(level, expanded) {
    if (!handoffRequested) void loadHandoffChoices();
    if (typeof eligibleChequeHandoffs !== 'function') return;
    const showAmounts = _teamCanSeeFinanceAmounts();
    const candidates = eligibleChequeHandoffs(_db.payments || [], _db.expenses || [],
      showAmounts ? field('amount').value : 0, date => {
        const due = chequeQueueDueDate(date);
        return due ? _daysUntil(due) : Infinity;
      }).slice(0, 5);
    if (!candidates.length) return;
    const students = new Map((_db.students || []).map(row => [String(row.id), row]));
    const details = document.createElement('details');
    details.className = 'cheque-handoff-suggestions' + (level === 'warn' || level === 'danger' ? ' is-emphasized' : '');
    details.open = expanded;
    const heading = document.createElement('summary');
    heading.textContent = '🔄 واگذاری چک مشتری به‌جای صدور چک جدید';
    const list = document.createElement('div');
    list.className = 'cheque-handoff-options';
    for (const payment of candidates) {
      const customer = students.get(String(payment.student_id));
      const name = [customer?.name, customer?.lname].filter(Boolean).join(' ') || payment.cheque.issuer || 'مشتری';
      const date = DateService.disp(chequeQueueDueDate(payment.cheque.due)) || 'سررسید ثبت نشده';
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.className = 'btn btn-ghost btn-sm';
      const parts = [name];
      if (showAmounts) parts.push(_moneyLabel(payment.cheque.amount, payment.currency));
      parts.push(date);
      choice.textContent = parts.join(' · ');
      choice.onclick = () => {
        if (panel.isConnected && workspace === window._activeDBKey && canSuggestHandoff()) {
          void openChequeHandoff(payment.id, field('supplier').value);
        }
      };
      list.append(choice);
    }
    details.append(heading, list);
    panel.append(details);
  }

  async function load() {
    loading = true;
    try {
      await _tpEnsureExtra();
      for (let attempt = 0; attempt < 60 && window._initialServerLoadPending && panel.isConnected &&
          workspace === window._activeDBKey; attempt += 1) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      if (!panel.isConnected || workspace !== window._activeDBKey || !_teamCanSeeFinanceAmounts()) return;
      if (!window._initialServerLoadPending && !ready()) {
        await Promise.all([_ensureDocumentParts([...documentParts(), ..._COMMITMENT_EXTRA_PARTS]), _ensureCompleteBusinessParts(businessParts)]);
      }
      failed = !ready();
    } catch (error) {
      failed = true;
      console.warn('[TeamPulse] cheque liquidity forecast load failed', error);
    } finally {
      loading = false;
      if (panel.isConnected && workspace === window._activeDBKey) render();
    }
  }

  function render() {
    if (!panel.isConnected || workspace !== window._activeDBKey) return;
    const suggestHandoff = field('method').value === 'cheque' && canSuggestHandoff();
    const expanded = suggestHandoff && !!panel.querySelector('.cheque-handoff-suggestions')?.open;
    const level = renderForecast();
    if (suggestHandoff) renderHandoffChoices(level, expanded);
  }

  function renderForecast() {
    panel.hidden = field('method').value !== 'cheque';
    panel.className = 'form-group full cheque-liquidity-panel';
    if (panel.hidden) {
      panel.replaceChildren();
      return;
    }
    if (!_teamCanSeeFinanceAmounts()) {
      panel.textContent = 'نمایش هشدار نقدینگی به دسترسی مبالغ مالی نیاز دارد.';
      return;
    }
    if (field('cheque-status').value !== '0') {
      panel.textContent = 'هشدار نقدینگی برای چک‌های در انتظار وصول محاسبه می‌شود.';
      return;
    }
    const due = readCalendarDateField('spay-cheque-due');
    const dueDay = day(due);
    const amount = Number(field('amount').value);
    const dataReady = ready();
    if (!dataReady && !loading && !failed) void load();
    if (!Number.isFinite(dueDay) || !Number.isFinite(amount) || amount <= 0) {
      panel.textContent = 'برای بررسی نقدینگی، مبلغ و تاریخ سررسید چک را وارد کنید.';
      return;
    }
    if (!dataReady) {
      panel.textContent = failed ? 'داده‌های پیش‌بینی هنوز کامل نیست.' : 'در حال بارگیری داده‌های پیش‌بینی…';
      if (failed) {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'btn btn-ghost btn-sm';
        retry.textContent = 'تلاش مجدد';
        retry.onclick = () => { failed = false; render(); };
        panel.append(retry);
      }
      return;
    }
    const currency = _mainCurrency();
    const suppliers = new Map(_suppliersForFinance({ includeArchived: true }).map(row => [String(row.id), row]));
    const outgoingCheques = (_db.expenses || []).filter(row => row.source === 'supplier_payment' &&
      (row.currency || currency) === currency && !row.cheque_handoff &&
      [0, '0'].includes(row.cheque?.status) && !row.cheque.handed_off &&
      (!row.cheque.handoff_status || row.cheque.handoff_status === 'cancelled')).map(row => {
      const date = _forecastDate(row.cheque.due);
      const supplier = suppliers.get(String(row.supplier_id));
      return {
        expenseId: row.id, date, dueDay: day(date), monthKey: DateService.monthKey(DateService.monthOf(date)),
        name: [supplier?.name, supplier?.lname].filter(Boolean).join(' ') || 'تأمین‌کننده',
        amount: Number(row.cheque.amount) || 0,
      };
    });
    const dueIn = _daysUntil(due);
    const month = DateService.monthOf(due);
    const draftCheque = {
      supplier_id: field('supplier').value, purchase_id: field('purchase').value,
      currency, cheque: { amount, due, status: 0 },
    };
    const todayDay = dueDay - dueIn;
    const result = _analyzeOutgoingChequeLiquidity({
      amount, dueDay, todayDay, monthKey: DateService.monthKey(month),
      expenseId, outgoingCheques, forecast: _cashForecast(Math.max(0, dueIn), { excludeExpenseId: expenseId, draftCheque }),
    });
    const selectedAccId = String(field('account')?.value || '').trim();
    const selectedAcc = selectedAccId ? (_db.financial_accounts || []).find(a => String(a.id) === selectedAccId) : null;
    const selectedAccBal = selectedAcc && typeof _financialAccountBalance === 'function' ? Number(_financialAccountBalance(selectedAcc) || 0) : null;
    const selectedAccShort = selectedAcc && selectedAccBal != null && amount > selectedAccBal + 0.005 ? Math.round((amount - selectedAccBal) * 100) / 100 : 0;
    const effectiveLevel = selectedAccShort > 0 && result.level === 'ok' ? 'warn' : result.level;
    const title = result.level === 'danger' ? `کسری پیش‌بینی‌شده: ${money(result.shortfall)}`
      : selectedAccShort > 0 ? `⚠️ کسری ${money(selectedAccShort)} در حساب منتخب «${escapeHtml(selectedAcc.name)}»`
      : result.level === 'ok' ? 'مانده پیش‌بینی‌شده مثبت است'
      : result.conservative < 0 ? 'پوشش پرداخت به وصول دریافتی‌ها وابسته است'
      : result.clustered ? 'چند چک نزدیک این سررسید است' : 'با این چک مانده محافظه‌کارانه صفر می‌شود';
    const accShortHtml = selectedAccShort > 0
      ? `<p style="color:var(--amber);margin:4px 0">موجودی فعلی «${escapeHtml(selectedAcc.name)}»: <b>${money(selectedAccBal)}</b> — برای پاس شدن این چک، <b>${money(selectedAccShort)}</b> کم دارد (از حساب دیگر انتقال دهید یا حساب دیگری انتخاب کنید).</p>`
      : '';
    panel.classList.add('is-' + effectiveLevel);
    panel.innerHTML = `<strong>${title}</strong>
      ${accShortHtml}
      <p>پیش‌بینی تا ${escapeHtml(DateService.disp(due))}</p>
      <div class="cheque-liquidity-balances">
        <span>موجودی فعلی <b>${money(result.cash)}</b></span>
        <span>مانده بدون دریافتی‌های نامطمئن <b>${money(result.conservative)}</b></span>
        <span>مانده در صورت وصول همه دریافتی‌ها <b>${money(result.optimistic)}</b></span>
      </div>
      <p>چک‌های نزدیک سررسید (±۷ روز): <b>${summary(result.nearbySummary)}</b></p>
      ${result.nearby.length ? `<ul>${result.nearby.map(row =>
        `<li>${escapeHtml(row.name)} · ${escapeHtml(DateService.disp(row.date))} · ${money(row.amount)}</li>`).join('')}</ul>` : ''}
      <p>چک‌های ${escapeHtml(DateService.monthLabel(month))}: <b>${summary(result.sameMonth)}</b></p>
      <p>کل چک‌های آینده: <b>${summary(result.future)}</b></p>
      ${result.friday ? '<p class="cheque-liquidity-friday">سررسید جمعه است. روز کاری بعد (شنبه) برای تسویه در نظر گرفته می‌شود و ممکن است با چک‌های شنبه هم‌زمان شود.</p>' : ''}
      ${result.level === 'ok' ? '' : `<div class="cheque-date-suggestions">
        <button type="button" class="btn btn-ghost btn-sm" aria-expanded="false"
          aria-controls="spay-cheque-suggestions">📅 پیشنهاد تاریخ خلوت‌تر</button>
        <div id="spay-cheque-suggestions" class="cheque-date-options" hidden></div>
      </div>`}
      <small>این هشدار مشورتی است و جلوی ذخیره را نمی‌گیرد.</small>`;
    if (result.level === 'ok') return result.level;
    const button = panel.querySelector('.cheque-date-suggestions > button');
    const options = panel.querySelector('#spay-cheque-suggestions');
    button.onclick = () => {
      if (!_teamCanSeeFinanceAmounts()) return;
      const open = options.hidden;
      options.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      if (!open || options.hasChildNodes()) return;
      const forecast = _cashForecast(Math.max(0, dueIn) + 60, { excludeExpenseId: expenseId, draftCheque });
      const dates = _suggestSaferOutgoingChequeDates({ amount, dueDay, todayDay, expenseId, outgoingCheques, forecast });
      if (!dates.length) {
        options.textContent = 'در این بازه تاریخی بدون کسری پیش‌بینی‌شده پیدا نشد.';
        return;
      }
      for (const date of dates) {
        const value = isoToJalaliStr(new Date(date.day * 86400000).toISOString().slice(0, 10));
        const choice = document.createElement('button');
        choice.type = 'button';
        choice.className = 'chip';
        const traffic = date.count ? `${fa(date.count)} چک نزدیک` : 'بدون چک نزدیک';
        choice.textContent = `${DateService.disp(value)} · ${date.level === 'ok' ? 'سبز' : 'زرد'} · ${traffic}`;
        choice.onclick = () => {
          if (!_teamCanSeeFinanceAmounts()) return;
          writeCalendarDateField('spay-cheque-due', value);
          field('cheque-due').focus();
        };
        options.append(choice);
      }
    };
    return result.level;
  }

  ['amount', 'cheque-due'].forEach(name => field(name).addEventListener('input', render));
  ['amount', 'cheque-due', 'method', 'cheque-status', 'supplier', 'purchase'].forEach(name => {
    field(name).addEventListener('change', render);
  });
  render();
}

async function openSupplierPaymentModal(supplierId, expenseId, chequeOnly = false, prefill = null) {
  if (typeof _ensureBusinessPartLoaded === 'function') {
    try {
      await _ensureBusinessPartLoaded('students');
      await _ensureBusinessPartLoaded('expenses');
      await _ensureBusinessPartLoaded('purchases');
    } catch (e) { /* */ }
  }
  const editing = expenseId != null && expenseId !== '';
  let expense = null;
  if (editing) {
    expense = (_db.expenses || []).find(e => String(e.id) === String(expenseId));
    if (!expense || expense.source !== 'supplier_payment') {
      showToast('پرداخت پیدا نشد', 'error');
      return;
    }
    if (expense.cheque_handoff) return openChequeHandoff(expense.cheque_handoff.payment_id);
    supplierId = expense.supplier_id;
  }
  const suppliers = _suppliersForFinance({ existingSupplierId: expense?.supplier_id });
  let sum = supplierId ? suppliers.find(s => String(s.id) === String(supplierId)) : suppliers[0];
  if (!sum) { showToast('تأمین‌کنندهٔ قابل انتخابی پیدا نشد', 'error'); return; }
  // چک خوانده‌شده از عکس یا پیامک نباید بی‌صدا به نام اولین تأمین‌کننده فهرست ثبت شود.
  if (prefill && !supplierId) sum = chequePrefillParty(suppliers, prefill.party_name) || { id: '', balance: 0 };
  const amountValue = expense ? Number(expense.cheque?.amount ?? expense.amount)
    : prefill ? prefill.amount || '' : sum.balance > 0 ? sum.balance : '';
  const sid = sum.id;
  const today = _formatJalali(...todayJalali());
  const methods = typeof EXPENSE_PAYMENT_METHODS !== 'undefined'
    ? EXPENSE_PAYMENT_METHODS
    : ['کارت', 'انتقال بانکی', 'نقدی', 'چک', 'کیف پول', 'سایر'];
  const pickedMethod = expense ? expense.payment_method : prefill?.method;
  const methodOpts = methods.filter(m => m !== 'چک' || (expense?.payment_method === 'چک' && !expense.cheque)).map(m =>
    `<option ${pickedMethod === m ? 'selected' : ''}>${escapeHtml(m)}</option>`
  ).join('') + `<option value="cheque" ${(expense?.cheque || chequeOnly || (!expense && pickedMethod === 'چک')) ? 'selected' : ''}>چک صیادی</option>`;

  openModal(editing ? '✏️ ویرایش پرداخت به تامین‌کننده' : chequeOnly ? 'ثبت چک پرداختی' : '💸 پرداخت به تامین‌کننده', `
    <div class="form-grid">
      ${prefill ? `<p class="form-group full tp-field-hint cheque-prefill-note">${chequeOnly ? 'فرم از روی چک پر شد و هنوز ثبت نشده است. طرف حساب، مبلغ و سررسید را بررسی کن.' : 'فرم از روی حرف خودت پر شد و هنوز ثبت نشده است. تأمین‌کننده، مبلغ و حساب را بررسی کن.'}</p>` : ''}
      <div class="form-group full">
        <label class="form-label">تامین‌کننده *</label>
        <select class="form-select" id="spay-supplier" onchange="onSupplierPaymentSupplierChange()">${prefill ? '<option value="">انتخاب تأمین‌کننده</option>' : ''}${_supplierPickerOptionsHtml(sid, expense?.supplier_id)}</select>
      </div>
      <div class="form-group">
        <label class="form-label">مبلغ *</label>
        <input class="form-input amount-input" id="spay-amount" type="text" inputmode="decimal" data-num ${prefill ? 'data-user-edited="1"' : ''} value="${amountValue ?? ''}">
        ${sum.balance > 0 ? `<p style="font-size:11px;color:var(--text3);margin:4px 0 0">بدهی فعلی: ${balanceHtml(sum.balance, true)}</p>` : ''}
      </div>
      <div class="form-group">
        ${calendarDateFieldHtml('spay-date', expense?.cheque?.recorded || expense?.date_jalali || prefill?.date || today, 'تاریخ پرداخت')}
      </div>
      <div class="form-group">
        <label class="form-label" for="spay-account">پرداخت از حساب</label>
        ${/* در ویرایش، حساب ذخیره‌شده (حتی خالی) نباید با حساب پیش‌فرض عوض شود. */''}<select class="form-select" id="spay-account" ${editing ? 'data-user-picked="1"' : ''} onchange="_onReceiptAccountManualChange('spay')">${financialAccountOptionsHtml(expense?.account_id)}</select>
        <span class="tp-field-warn" id="spay-account-warn" hidden></span>
      </div>
      <div class="form-group">
        <label class="form-label">روش پرداخت</label>
        <select class="form-select" id="spay-method" onchange="toggleChequeFields('spay')" ${(expense?.cheque || chequeOnly) ? 'disabled' : ''}>${methodOpts}</select>
      </div>
      ${chequeFieldsHtml('spay', expense?.cheque || prefill?.cheque, true)}
      <div class="form-group full cheque-liquidity-panel" id="spay-cheque-liquidity" hidden aria-live="polite"></div>
      <div class="form-group full">
        <label class="form-label">اتصال به خرید (اختیاری)</label>
        <select class="form-select" id="spay-purchase">${_supplierPurchaseOptionsForPayment(sid, expense?.purchase_id)}</select>
      </div>
      <div class="form-group full">
        <label class="form-label">یادداشت</label>
        <input class="form-input" id="spay-note" value="${escapeHtml(expense?.note || expense?.description || prefill?.note || '')}">
      </div>
    </div>
    ${editing ? window._financeDocHistoryHtml?.(['expenses', expenseId]) || '' : ''}
  `, [
    { label: 'ذخیره پرداخت', cls: 'btn-primary', action: `saveSupplierPayment(${editing ? Number(expenseId) : 'null'})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  toggleChequeFields('spay');
  initDatePickers();
  _bindOutgoingChequeLiquidity(editing ? expenseId : null);
}

async function saveSupplierPayment(expenseId) {
  const supplierId = +(document.getElementById('spay-supplier')?.value || 0);
  if (!supplierId) { showToast('تامین‌کننده را انتخاب کنید', 'error'); return; }
  const previous = expenseId == null ? null : (_db.expenses || []).find(row => String(row.id) === String(expenseId));
  if (!_isSupplierAvailableForEntry(supplierId, previous?.supplier_id)) {
    showToast('برای ثبت جدید یک تأمین‌کنندهٔ فعال انتخاب کن', 'error'); return;
  }
  const amount = +(document.getElementById('spay-amount')?.value || 0);
  if (!(amount > 0)) { showToast('مبلغ پرداخت را وارد کنید', 'error'); return; }
  const dateJalali = readCalendarDateField('spay-date');
  if (!dateJalali) { showToast('تاریخ پرداخت را وارد کنید', 'error'); return; }
  const method = document.getElementById('spay-method')?.value || 'سایر';
  let cheque;
  if (method === 'cheque') {
    try { cheque = readChequeFields('spay', amount, dateJalali, _db.expenses || [], expenseId); }
    catch (error) { showToast(error.message, 'error'); return; }
  }
  const payload = {
    supplier_id: supplierId,
    amount: cheque && !cheque.cleared ? 0 : amount,
    ...(cheque ? { cheque } : {}),
    currency: _mainCurrency(),
    date_jalali: cheque?.cleared || dateJalali,
    account_id: document.getElementById('spay-account')?.value || null,
    payment_method: cheque ? 'چک' : method,
    purchase_id: document.getElementById('spay-purchase')?.value || null,
    note: (document.getElementById('spay-note')?.value || '').trim(),
  };
  if (window._financeLockStops?.('expenses', previous, { ...previous, ...payload, note: previous?.note, description: payload.note || previous?.description })) return;
  const editing = expenseId != null && expenseId !== '' && !Number.isNaN(Number(expenseId));
  if (typeof _syncSupplierPaymentExpense === 'function') {
    _syncSupplierPaymentExpense({ ...payload, expense_id: editing ? Number(expenseId) : undefined, id: editing ? Number(expenseId) : undefined });
  } else {
    const data = {
      ...payload,
      category: 'پرداخت تامین‌کننده',
      description: payload.note || 'پرداخت به تامین‌کننده',
      source: 'supplier_payment',
      updated_at: new Date().toISOString(),
    };
    if (editing) {
      const ex = (_db.expenses || []).find(e => String(e.id) === String(expenseId));
      if (ex) {
        Object.assign(ex, data);
        if (typeof _enqueueDurableBusinessDelta === 'function') _enqueueDurableBusinessDelta('expenses', ex, 'upsert');
      }
    } else {
      const row = { id: _nextId('expenses'), created_at: new Date().toISOString(), ...data };
      _db.expenses = _db.expenses || [];
      _db.expenses.push(row);
      if (typeof _enqueueDurableBusinessDelta === 'function') _enqueueDurableBusinessDelta('expenses', row, 'upsert');
    }
  }
  if (typeof _save === 'function') _save(true, { urgent: true });
  try { if (typeof _syncToServer === 'function') await _syncToServer(); } catch (e) { /* */ }
  closeModal();
  showToast('پرداخت ذخیره شد ✓', 'success');
  if (currentPage === 'suppliers') await renderSuppliers(currentSuppliersSearch());
  else if (currentPage === 'payments' && _paymentsTab === 'cheques') await renderPayments();
  else if (typeof renderPage === 'function') await renderPage();
}
saveSupplierPayment = _tpOncePerForm(saveSupplierPayment);

async function deleteSupplierPayment(id) {
  if (!id) return;
  const expense = (_db.expenses || []).find(e => String(e.id) === String(id));
  if (!expense) return;
  if (expense.cheque_handoff) return openChequeHandoff(expense.cheque_handoff.payment_id);
  if (window._financeLockStops?.('expenses', expense, null)) return;
  if (!await tpConfirm('این پرداخت به تامین‌کننده حذف شود؟')) return;
  const refresh = async () => {
    if (currentPage === 'suppliers') await renderSuppliers(currentSuppliersSearch());
    else if (typeof renderPage === 'function') await renderPage();
  };
  if (typeof _removeSupplierPaymentExpense === 'function') {
    if (typeof _tpUndoableDelete === 'function') {
      await _tpUndoableDelete({
        label: 'پرداخت حذف شد',
        collections: ['expenses', 'reminders'],
        run: async () => { _removeSupplierPaymentExpense(expense); },
        refresh,
      });
    } else {
      _removeSupplierPaymentExpense(expense);
      showToast('حذف شد ✓', 'success');
      await refresh();
    }
  } else if (typeof _tpUndoableDelete === 'function') {
    await _tpUndoableDelete({
      label: 'پرداخت حذف شد',
      collections: ['expenses'],
      run: async () => {
        _recordDeletedItems('expenses', id);
        _db.expenses = (_db.expenses || []).filter(e => String(e.id) !== String(id));
        if (typeof _enqueueDurableBusinessDelta === 'function') _enqueueDurableBusinessDelta('expenses', expense, 'delete');
        if (typeof _save === 'function') _save(true, { urgent: true });
      },
      refresh,
    });
  }
}

function _supplierInsightsHtml(supplierId) {
  if (!_suppliersSeeMoney() || typeof analyzeSupplierProfile !== 'function') return '';
  const t = typeof _invoiceText === 'function' ? _invoiceText : (fa) => fa;
  const fmtPct = typeof _fmtMarginPct === 'function' ? _fmtMarginPct : n => String(Math.round(n * 10) / 10);
  const pctUnit = t('٪', '%');
  const mainCur = _mainCurrency();
  const analysis = analyzeSupplierProfile({
    supplierId,
    purchases: _db.purchases || [],
    products: _db.package_types || [],
    mainCurrency: mainCur,
    jalaliDayNumFn: typeof _jalaliDayNum === 'function' ? _jalaliDayNum : null,
    resolveProductIdFn: item => {
      if (item?.type_id != null && item.type_id !== '' && typeof _resolvePackageType === 'function') {
        const pt = _resolvePackageType(item.type_id);
        if (pt) return String(pt.id);
      }
      return '';
    },
  });
  const hasAny = analysis.avgPaymentTermDays != null || analysis.comparisons.length > 0 || analysis.priceTrends.length > 0;
  if (!hasAny) return '';

  const highlightHtml = analysis.bestCheaperHighlight
    ? `<p class="supplier-insight-highlight">${t(
        `برای کالای <strong>${escapeHtml(analysis.bestCheaperHighlight.productName)}</strong> این تأمین‌کننده <strong>${fmtPct(analysis.bestCheaperHighlight.cheaperPct)}٪</strong> ارزان‌تر است.`,
        `For <strong>${escapeHtml(analysis.bestCheaperHighlight.productName)}</strong>, this supplier is <strong>${fmtPct(analysis.bestCheaperHighlight.cheaperPct)}%</strong> cheaper.`
      )}</p>`
    : '';

  const termHtml = analysis.avgPaymentTermDays != null
    ? `<div class="supplier-insight-stat">${t('میانگین مهلت پرداخت:', 'Avg payment term:')} <strong>${fmt(analysis.avgPaymentTermDays)} ${t('روز', 'days')}</strong> <small>(${t(`بر اساس ${fmt(analysis.termSampleCount)} خرید`, `based on ${fmt(analysis.termSampleCount)} purchase(s)`)})</small></div>`
    : `<div class="supplier-insight-stat">${t('میانگین مهلت پرداخت:', 'Avg payment term:')} <span class="supplier-insight-muted">${t('سررسید ثبت نشده', 'No due dates recorded')}</span></div>`;

  const compHtml = analysis.comparisons.length
    ? `<div class="supplier-insight-group">
        <div class="supplier-insight-sub">${t('مقایسه قیمت با بقیه تأمین‌کنندگان', 'Price vs other suppliers')}</div>
        ${analysis.comparisons.map(c => {
          const badge = c.relation === 'cheaper'
            ? `<span class="service-margin-badge is-ok">${t(`${fmtPct(c.cheaperPct)}٪ ارزان‌تر`, `${fmtPct(c.cheaperPct)}% cheaper`)}</span>`
            : c.relation === 'pricier'
              ? `<span class="service-margin-badge is-low">${t(`${fmtPct(Math.abs(c.diffPct))}٪ گران‌تر`, `${fmtPct(Math.abs(c.diffPct))}% pricier`)}</span>`
              : `<span class="service-margin-badge">${t('هم‌قیمت', 'Same price')}</span>`;
          return `<div class="supplier-insight-row">
            <span><strong>${escapeHtml(c.productName)}</strong>: ${fmt(c.supplierPrice)} ${escapeHtml(mainCur)} <small>(${t('میانگین بقیه:', 'Others avg:')} ${fmt(c.otherAvgPrice)})</small></span>
            ${badge}
          </div>`;
        }).join('')}
      </div>`
    : `<div class="supplier-insight-muted">${t('کالای مشترکی با سایر تأمین‌کنندگان برای مقایسه ثبت نشده است.', 'No shared products with other suppliers to compare yet.')}</div>`;

  const trendHtml = analysis.priceTrends.length
    ? `<div class="supplier-insight-group">
        <div class="supplier-insight-sub">${t('روند قیمت (آخرین خرید نسبت به خرید قبلی)', 'Price trend (latest vs previous purchase)')}</div>
        ${analysis.priceTrends.map(tr => {
          const cls = tr.direction === 'up' ? 'is-loss' : tr.direction === 'down' ? 'is-ok' : '';
          const txt = tr.direction === 'up'
            ? t(`▲ ${fmtPct(tr.changePct)}٪ گران‌تر`, `▲ +${fmtPct(tr.changePct)}%`)
            : tr.direction === 'down'
              ? t(`▼ ${fmtPct(Math.abs(tr.changePct))}٪ ارزان‌تر`, `▼ -${fmtPct(Math.abs(tr.changePct))}%`)
              : t('بدون تغییر', 'Unchanged');
          return `<div class="supplier-insight-row">
            <span><strong>${escapeHtml(tr.productName)}</strong>: ${fmt(tr.prevPrice)} ← ${fmt(tr.latestPrice)} ${escapeHtml(mainCur)}</span>
            <span class="service-margin-badge ${cls}">${txt}</span>
          </div>`;
        }).join('')}
      </div>`
    : '';

  const rankMap = typeof _computeSupplierRankings === 'function' && typeof _suppliersForFinance === 'function'
    ? _computeSupplierRankings(_suppliersForFinance(), _db.purchases || []) : new Map();
  const rank = rankMap.get(String(supplierId));
  const rankBannerHtml = rank && (rank.tier || rank.rating > 0)
    ? `<div class="sup-rank-banner">
        <div class="sup-name-cell">${_supplierTierBadgeHtml(rank)}${rank.score ? `<span class="sup-rank-score">امتیاز ${fa(rank.score)} از ۱۰۰</span>` : ''}</div>
        ${rank.reasons?.length ? `<div class="sup-rank-reasons">${rank.reasons.map(escapeHtml).join(' · ')}</div>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" onclick="openSupplierForm(${Number(supplierId)})">★ ویرایش امتیاز شخصیت</button>
      </div>`
    : `<div class="sup-rank-banner">
        <span class="sup-rank-reasons">هنوز امتیاز شخصیت و خوش‌قولی ثبت نشده است.</span>
        <button type="button" class="btn btn-ghost btn-sm" onclick="openSupplierForm(${Number(supplierId)})">★ ثبت امتیاز شخصیت</button>
      </div>`;

  return `<section class="detail-section supplier-insights" id="supplier-insights-box">
    <h3>📊 ${t('تحلیل خرید از این تأمین‌کننده (داخلی)', 'Supplier buying analysis (internal)')}</h3>
    ${rankBannerHtml}
    ${highlightHtml}
    ${termHtml}
    ${compHtml}
    ${trendHtml}
  </section>`;
}

async function openSupplierTransactions(supplierId) {
  await Promise.all([
    _ensureCompleteBusinessParts(['students', 'purchases']),
    _ensureDocumentParts(['package_types']),
  ]);
  const s = (_suppliersForFinance() || []).find(x => String(x.id) === String(supplierId))
    || (_db.students || []).find(x => String(x.id) === String(supplierId))
    || allStudents.find(x => String(x.id) === String(supplierId));
  if (!s || !_isSupplierStudent(s)) {
    showToast('تامین‌کننده پیدا نشد', 'error');
    return;
  }
  if (typeof _openPartyTransactions !== 'function') {
    try {
      await _tpEnsureChunk('app-finance.js');
    } catch (e) {
      showToast('ماژول مالی هنوز بارگذاری نشده', 'error');
      return;
    }
    if (typeof _openPartyTransactions !== 'function') {
      showToast('صورتحساب در دسترس نیست', 'error');
      return;
    }
  }
  let purchases = _rowsForSupplier('purchases', supplierId);
  let payments = _rowsForSupplier('supplier_payments', supplierId);
  if (window.api?.purchases?.getBySupplier) {
    try { purchases = await window.api.purchases.getBySupplier(supplierId); } catch (e) { /* */ }
  }
  const expenses = (_db.expenses || []).filter(e => e.source === 'supplier_payment' && String(e.supplier_id) === String(supplierId));
  payments = expenses.map(e => ({
    ...e,
    date_jalali: e.date_jalali,
    amount: e.amount,
    currency: e.currency || _mainCurrency(),
    note: e.note || e.description,
    method: e.payment_method,
    pkg_label: e.purchase_id ? 'پرداخت بابت خرید' : 'پرداخت به تامین‌کننده',
  }));
  const sum = _supplierListSummary(supplierId);
  const sales = purchases.map(p => ({
    ...p,
    start_date: p.date_jalali,
    total_amount: _computePurchaseTotal(p),
    type_label: _purchaseItemsSummary(p),
    name: s.name,
    lname: s.lname,
    initial_cost: 0,
    currency: p.currency || _mainCurrency(),
  }));
  _openPartyTransactions({
    mode: 'supplier',
    // برای «📤 ارسال به حساب تأمین‌کننده» (app-partylinks.js)
    partyKind: 'supplier',
    partyId: s.id,
    title: `صورتحساب ${s.name} ${s.lname}`.trim(),
    partyName: _supplierDisplayName(s),
    partySub: [s.phone, s.organization_name, s.supplier_category].filter(Boolean).join(' · '),
    isGroup: false,
    sales,
    payments,
    totalAmount: sum.purchaseToman,
    totalPaid: sum.paidToman,
    wallet: 0,
    balance: sum.balance,
    supplierInsightsHtml: _supplierInsightsHtml(supplierId),
  });
}

function openAddSupplierStudent() {
  openSupplierForm(null);
}

// ویرایش: تامین‌کننده خالص با فرم فشرده؛ کسی که مشتری هم هست یا خدمت ثبت‌شده دارد با فرم کامل پرونده
function openSupplierEditForm(id) {
  const s = (_db.students || []).find(x => String(x.id) === String(id));
  if (!s) return;
  const roles = _partyRoles(s);
  const hasPackages = (_db.packages || []).some(p => String(p.student_id) === String(s.id));
  if (roles.is_client || hasPackages) { openStudentModal(s.id); return; }
  openSupplierForm(s.id);
}

const SUPPLIER_PAYMENT_TERMS = ['نقدی', '۷ روزه', '۱۵ روزه', '۳۰ روزه', '۶۰ روزه', 'چکی', 'سایر'];

function openSupplierForm(id) {
  const editing = id != null;
  const s = editing ? (_db.students || []).find(x => String(x.id) === String(id)) : null;
  if (editing && !s) return;
  const displayName = s ? `${s.name || ''} ${s.lname || ''}`.trim() : '';
  const cats = [...new Set((_db.students || []).map(x => String(x.supplier_category || '').trim()).filter(Boolean))];
  const terms = String(s?.payment_terms || 'نقدی');
  const rating = Number(s?.supplier_rating) || 0;
  const ratingLabels = ['بدون امتیاز', '★ خیلی ضعیف (پیشنهاد نمی‌شود)', '★★ ضعیف / بدقول', '★★★ معمولی', '★★★★ خوب و قابل اعتماد', '★★★★★ عالی (بسیار خوش‌قول و منصف)'];
  const ratingOpts = [0, 5, 4, 3, 2, 1].map(n =>
    `<option value="${n}" ${rating === n ? 'selected' : ''}>${ratingLabels[n]}</option>`).join('');
  openModal(editing ? 'ویرایش تامین‌کننده' : 'تامین‌کننده جدید', `
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">نام تامین‌کننده *</label>
        <input class="form-input" id="sf-name" placeholder="نام شرکت، فروشگاه یا شخص" value="${escapeHtml(displayName)}">
      </div>
      <div class="form-group">
        <label class="form-label">شخص رابط</label>
        <input class="form-input" id="sf-contact" placeholder="مثلاً آقای رضایی — فروش" value="${escapeHtml(s?.contact_name || '')}">
      </div>
      <div class="form-group">
        <label class="form-label">شماره تماس</label>
        <input class="form-input" id="sf-phone" inputmode="tel" placeholder="09xxxxxxxxx" value="${escapeHtml(s?.phone || '')}">
      </div>
      <div class="form-group">
        <label class="form-label">حوزه تامین</label>
        <input class="form-input" id="sf-category" list="sf-category-list" placeholder="مثلاً مواد اولیه، بسته‌بندی" value="${escapeHtml(s?.supplier_category || '')}">
        <datalist id="sf-category-list">${cats.map(c => `<option value="${escapeHtml(c)}"></option>`).join('')}</datalist>
      </div>
      <div class="form-group">
        <label class="form-label">شرایط پرداخت</label>
        <select class="form-select" id="sf-terms">${SUPPLIER_PAYMENT_TERMS.map(t => `<option ${terms === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}</select>
      </div>
      <div class="form-group">
        <label class="form-label">درصد سود پیش‌فرض برند (٪)</label>
        <input class="form-input" id="sf-margin-pct" type="text" inputmode="decimal" data-num placeholder="مثلاً 25 (اختیاری)" value="${_supplierMarginRule(s).pct || ''}">
      </div>
      <div class="form-group">
        <label class="form-label">گرد کردن قیمت فروش (${_curLabel()})</label>
        <select class="form-select" id="sf-margin-round">${[1000, 5000, 10000].map(step => `<option value="${step}"${_supplierMarginRule(s).round === step ? ' selected' : ''}>${fmt(step)}</option>`).join('')}</select>
      </div>
      <div class="form-group full">
        <label class="form-label">توضیحات</label>
        <textarea class="form-textarea" id="sf-desc" rows="2" placeholder="آدرس، کالاهای اصلی، شماره حساب یا هر نکته‌ای">${escapeHtml(s?.description || '')}</textarea>
      </div>
      ${_taxIdFieldsHtml('sf', s)}
      <div class="form-group">
        <label class="form-label">شخصیت و خوش‌قولی</label>
        <select class="form-select" id="sf-rating">${ratingOpts}</select>
      </div>
      <div class="form-group">
        <label class="form-label" for="sf-price-validity">بازه اعتبار لیست قیمت (روز)</label>
        <input class="form-input" id="sf-price-validity" type="text" inputmode="numeric" value="${s?.price_validity_days ? escapeHtml(String(s.price_validity_days)) : ''}" placeholder="خالی = پیش‌فرض فروشگاه (${typeof _belowCostPolicy === 'function' ? fa(_belowCostPolicy().validityDays) : '۱۴'} روز)">
      </div>
      <div class="form-group" style="justify-content:flex-end">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12.5px;color:var(--text2)">
          <input type="checkbox" id="sf-is-client" ${s && _partyRoles(s).is_client ? 'checked' : ''}>
          <span>از من خرید هم می‌کند (مشتری هم هست)</span>
        </label>
      </div>
    </div>
  `, [
    { label: 'ذخیره', cls: 'btn-primary', action: `saveSupplierForm(${editing ? Number(s.id) : 'null'})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  window._tpSupplierForm = editing ? { id: String(s.id), name: displayName, fields: _readSupplierForm() } : null;
  setTimeout(() => document.getElementById('sf-name')?.focus(), 50);
}

function _readSupplierForm() {
  const rawMargin = enDigits(String(document.getElementById('sf-margin-pct')?.value || '').trim()).replace('٫', '.');
  const marginNum = /^\d+(?:\.\d+)?$/.test(rawMargin) ? Number(rawMargin) : 0;
  const marginPct = marginNum > 0 && marginNum <= 1000 ? Math.round(marginNum * 100) / 100 : null;
  const roundRaw = Number(document.getElementById('sf-margin-round')?.value);
  const marginRound = [1000, 5000, 10000].includes(roundRaw) ? roundRaw : 1000;
  const rawValidity = enDigits(String(document.getElementById('sf-price-validity')?.value || '').trim());
  const validityNum = /^\d+$/.test(rawValidity) ? Number(rawValidity) : 0;
  const priceValidityDays = validityNum >= 1 && validityNum <= 365 ? validityNum : null;
  return {
    phone: (document.getElementById('sf-phone')?.value || '').trim(),
    contact_name: (document.getElementById('sf-contact')?.value || '').trim(),
    supplier_category: (document.getElementById('sf-category')?.value || '').trim(),
    payment_terms: document.getElementById('sf-terms')?.value || 'نقدی',
    supplier_rating: Number(document.getElementById('sf-rating')?.value) || 0,
    default_margin_pct: marginPct,
    default_margin_round: marginRound,
    price_validity_days: priceValidityDays,
    description: (document.getElementById('sf-desc')?.value || '').trim(),
    ..._readTaxIdFields('sf'),
    is_supplier: true,
    is_client: !!document.getElementById('sf-is-client')?.checked,
  };
}
async function saveSupplierForm(id) {
  const name = (document.getElementById('sf-name')?.value || '').trim();
  if (!name) { showToast('نام تامین‌کننده را وارد کنید', 'error'); return; }
  const fields = _readSupplierForm();
  const start = id != null && window._tpSupplierForm?.id === String(id) ? window._tpSupplierForm.fields : null;
  const taxIdError = _taxIdFieldsError(fields);
  if (taxIdError) { showToast(taxIdError, 'error'); return; }
  if ((!start || start.phone !== fields.phone) && !await _tpConfirmDuplicatePhone(fields.phone, id)) return;
  let added = null;
  if (id == null) {
    added = await window.api.students.add({
      name, lname: '', organization_name: '',
      date: typeof _todayJalali === 'function' ? _formatJalali(..._todayJalali()) : '',
      customer_category: '', referral_source: '', relationship_status: '',
      supplier_note: '', packages: [],
      ...fields,
    });
    showToast(`${name} اضافه شد ✓`, 'success');
  } else {
    const s = (_db.students || []).find(x => String(x.id) === String(id));
    if (!s) return;
    const sameName = name === [s.name, s.lname].filter(Boolean).join(' ').trim();
    await window.api.students.update({
      id: s.id, supplierProfile: true,
      ...(sameName || (start && window._tpSupplierForm.name === name) ? {} : { name, lname: '' }),
      ..._tpChangedFields(start, fields),
      is_supplier: true,
      is_client: s.is_client === true || fields.is_client,
    });
    showToast('تامین‌کننده ذخیره شد ✓', 'success');
  }
  try { if (typeof _syncToServer === 'function') await _syncToServer(); } catch (e) { /* */ }
  closeModal();
  if (currentPage === 'suppliers' && _suppliersTab === 'suppliers' && added?.id != null) {
    // تأمین‌کننده تازه بالای فهرست بیاید و فیلتر قبلی پنهانش نکند
    _suppliersTierFilter = '';
    _suppliersCategoryFilter = '';
    _suppliersArchiveView = false;
    const list = _supLists.suppliers;
    list.folded = false;
    list.newIds = [String(added.id), ...list.newIds.filter(x => x !== String(added.id))];
    await renderSuppliers('');
  } else if (currentPage === 'suppliers') await renderSuppliers(currentSuppliersSearch());
  else if (typeof renderPage === 'function') await renderPage();
}
saveSupplierForm = _tpOncePerForm(saveSupplierForm);
// ── انبار و موجودی (فاز ۱) ─────────────────────────────────────────────
var _suppliersStockFilter = 'all';

function _stockTabVisible() {
  return (PKG_TYPES || []).some(pt => pt && (pt.track_stock === true || pt.item_kind === 'product'));
}

function _stockUnitLabel(pt) {
  return (typeof _pkgTypeUnitLabel === 'function' ? _pkgTypeUnitLabel(pt) : '') || 'عدد';
}

function _stockBadgeHtml(pt) {
  const status = typeof _stockStatus === 'function' ? _stockStatus(pt) : '';
  if (!status) return '';
  const qty = _stockQty(pt.stock_qty);
  const unit = escapeHtml(_stockUnitLabel(pt));
  if (status === 'out') {
    return `<span class="stock-badge is-out" title="موجودی">❌ ${qty < 0 ? `ناموجود (${fa(qty)})` : 'ناموجود'}</span>`;
  }
  if (status === 'low') return `<span class="stock-badge is-low" title="موجودی رو به اتمام">⚠️ رو به اتمام: ${fa(qty)} ${unit}</span>`;
  return `<span class="stock-badge is-ok" title="موجودی">📦 ${fa(qty)} ${unit}</span>`;
}

async function _stockAfterChange(message) {
  try { if (typeof _save === 'function') _save(true, { urgent: true }); } catch (e) { /* */ }
  PKG_TYPES = await window.api.packageTypes.getAll();
  if (message) showToast(message, 'success');
  if (currentPage === 'suppliers') await renderSuppliers(currentSuppliersSearch());
}

async function toggleStockTracking(id, on) {
  const pt = (_db.package_types || []).find(x => String(x.id) === String(id));
  if (!pt) return;
  if (!on && !await tpConfirm(`پیگیری موجودی «${pt.label}» خاموش شود؟ خرید و فروش‌های بعدی دیگر شمرده نمی‌شوند.`)) return;
  await window.api.packageTypes.update({ id: pt.id, track_stock: !!on });
  PKG_TYPES = await window.api.packageTypes.getAll();
  if (on) {
    showToast('پیگیری موجودی روشن شد — موجودی فعلی را وارد کن', 'success');
    if (currentPage === 'suppliers') await renderSuppliers(currentSuppliersSearch());
    return openStockAdjustModal(pt.id, 'opening');
  }
  await _stockAfterChange('پیگیری موجودی خاموش شد');
}

async function _applySupCatBulkTrackStock(on = true) {
  const ids = [..._supCatSelectedIds];
  if (!ids.length) return;
  let changed = 0;
  for (const idStr of ids) {
    const pt = (_db.package_types || []).find(x => String(x.id) === idStr);
    if (!pt || (pt.track_stock === true) === !!on) continue;
    await window.api.packageTypes.update({ id: pt.id, track_stock: !!on });
    changed++;
  }
  _supCatSelectedIds.clear();
  await _stockAfterChange(on
    ? `پیگیری موجودی برای ${fa(changed)} کالا روشن شد — موجودی اول دوره را از تب «انبار و موجودی» وارد کن`
    : `پیگیری موجودی ${fa(changed)} کالا خاموش شد`);
}

function warehouseToolbar() {
  const active = activeWarehouses();
  const owner = _stockWritable();
  const manage = owner ? '<button class="btn btn-ghost btn-sm" onclick="openWarehouseManager()">🏬 مدیریت انبارها</button>' : '';
  if (active.length < 2) return manage;
  const selected = warehouseFilterId();
  return `<div class="warehouse-actions">${manage}
    ${owner ? '<button class="btn btn-primary btn-sm" onclick="openWarehouseTransfer()">🔄 انتقال بین انبارها</button>' : ''}
    ${[{ id: '', name: 'همه انبارها' }, ...active].map(w => `<button class="chip ${selected === w.id ? 'active' : ''}"
      onclick="filterWarehouse('${w.id}')">${escapeHtml(w.name)}</button>`).join('')}</div>`;
}

function warehouseFilterId() {
  const id = window._stockWarehouseFilter;
  return activeWarehouses().length > 1 && activeWarehouses().some(w => w.id === id) ? id : '';
}

function filterWarehouse(id) {
  window._stockWarehouseFilter = id;
  renderSuppliers(currentSuppliersSearch());
}

function warehouseBreakdown(pt) {
  const active = activeWarehouses();
  if (active.length < 2) return '';
  return `<small>کل ${fa(pt.stock_qty)} · ${active.map(w =>
    escapeHtml(w.name) + ' ' + fa(warehouseBalance(_db, pt.id, w.id))).join(' · ')}</small>`;
}

function openWarehouseManager() {
  if (!_stockWritable()) return;
  const active = activeWarehouses();
  const defaults = active.length < 2 ? '' : ['sale', 'purchase'].map(kind =>
    `<label class="form-group">پیش‌فرض ${kind === 'sale' ? 'فروش' : 'خرید'}
      <select class="form-select" onchange="setWarehouseDefault('${kind}',this.value)">
        ${warehouseOptions(_db.meta[kind + '_warehouse_id'] || 'main')}
      </select></label>`).join('');
  openModal('🏬 مدیریت انبارها', `<p>با افزودن انبار دوم، انتخاب انبار در فرم‌ها فعال می‌شود.</p>
    ${warehouseList(_db.meta, true).map(w => `<div class="warehouse-actions">
      <input class="form-input" id="warehouse-${w.id}" maxlength="50" value="${escapeHtml(w.name)}" aria-label="نام انبار">
      <button class="btn btn-ghost btn-sm" onclick="saveWarehouse('${w.id}')">تغییر نام</button>
      ${w.id === 'main' ? '' : w.archived ?
        `<button class="btn btn-ghost btn-sm" onclick="archiveWarehouse('${w.id}',false)">فعال‌سازی</button>` :
        `<button class="btn btn-ghost btn-sm" onclick="archiveWarehouse('${w.id}',true)">بایگانی</button>`}
    </div>`).join('')}
    <div class="warehouse-actions"><input class="form-input" id="warehouse-new" maxlength="50" placeholder="نام انبار جدید">
      <button class="btn btn-primary" onclick="saveWarehouse()">افزودن انبار</button></div>
    ${defaults}`, [{ label: 'تمام', cls: 'btn-ghost', action: 'closeModal()' }]);
}

function saveWarehouseConfig(patch) {
  Object.assign(_db.meta, patch);
  Object.assign(META, patch);
  _save(true, { urgent: true });
  if (currentPage === 'suppliers') renderSuppliers(currentSuppliersSearch());
}

function setWarehouseDefault(kind, id) {
  if (!_stockWritable() || !['sale', 'purchase'].includes(kind) || !activeWarehouses().some(w => w.id === id)) return;
  saveWarehouseConfig({ [kind + '_warehouse_id']: id });
}

function saveWarehouse(id) {
  if (!_stockWritable()) return;
  const name = document.getElementById('warehouse-' + (id || 'new'))?.value.trim();
  const rows = warehouseList(_db.meta, true);
  if (!name || rows.some(w => w.id !== id && _tpSearchNormalize(w.name) === _tpSearchNormalize(name))) {
    return showToast('نام انبار را وارد کنید. نام‌ها باید متفاوت باشند.', 'error');
  }
  if (id && !rows.some(w => w.id === id)) return;
  const warehouses = id ? rows.map(w => w.id === id ? { ...w, name } : w) :
    [...rows, { id: 'wh_' + crypto.randomUUID(), name }];
  saveWarehouseConfig({ warehouses });
  openWarehouseManager();
}

async function archiveWarehouse(id, archived) {
  if (!_stockWritable() || id === 'main') return;
  if (archived && !await tpConfirm('این انبار بایگانی شود؟ گردش‌های قبلی در کاردکس می‌مانند.')) return;
  const rows = warehouseList(_db.meta, true);
  if (!rows.some(w => w.id === id)) return;
  if (archived && warehouseHasStock(_db, id)) {
    return showToast('این انبار موجودی غیرصفر دارد. ابتدا انتقال یا انبارگردانی کنید.', 'error');
  }
  const patch = { warehouses: rows.map(w => w.id === id ? { ...w, archived } : w) };
  for (const key of ['sale_warehouse_id', 'purchase_warehouse_id']) {
    if (archived && _db.meta[key] === id) patch[key] = 'main';
  }
  saveWarehouseConfig(patch);
  openWarehouseManager();
}

function warehouseTransferRows() {
  const grouped = new Map();
  for (const move of _db.stock_moves || []) {
    if (move.ref_type !== 'warehouse_transfer') continue;
    if (!grouped.has(move.ref_id)) grouped.set(move.ref_id, []);
    grouped.get(move.ref_id).push(move);
  }
  return [...grouped.values()].sort((a, b) => String(b[0].created_at).localeCompare(String(a[0].created_at)));
}

function warehouseTransferHistory() {
  return warehouseTransferRows().slice(0, 20).map(moves => {
    const out = moves.filter(m => m.delta < 0);
    const incoming = moves.find(m => m.delta > 0);
    if (!out.length || !incoming) return '';
    const items = out.map(m => {
      const pt = (_db.package_types || []).find(t => String(t.id) === String(m.type_id));
      return escapeHtml(pt?.label || m.type_id) + ' × ' + fa(-m.delta);
    }).join('، ');
    return `<div class="detail-section"><strong>${escapeHtml(warehouseName(out[0].warehouse_id))} ← ${escapeHtml(warehouseName(incoming.warehouse_id))}</strong>
      <p>${escapeHtml(out[0].date_jalali)} · ${items} · ${escapeHtml(out[0].note || '')}</p>
      <button class="btn btn-danger btn-sm" data-transfer="${escapeHtml(out[0].ref_id)}" onclick="undoWarehouseTransfer(this.dataset.transfer)">برگرداندن انتقال</button></div>`;
  }).join('');
}

function openWarehouseTransfer() {
  const active = activeWarehouses();
  if (!_stockWritable() || active.length < 2) return;
  openModal('🔄 انتقال بین انبارها', `<div class="form-grid">
    <label>مبدأ<select class="form-select" id="transfer-from" onchange="refreshWarehouseTransfer()">${warehouseOptions('main')}</select></label>
    <label>مقصد<select class="form-select" id="transfer-to" onchange="refreshWarehouseTransfer()">${warehouseOptions(active[1].id)}</select></label>
    ${calendarDateFieldHtml('transfer-date', '', 'تاریخ')}
    <label>یادداشت<input class="form-input" maxlength="200" id="transfer-note"></label></div>
    <div id="transfer-lines"></div>
    <button class="btn btn-ghost btn-sm" onclick="addWarehouseTransferLine()">+ افزودن کالا</button>
    <p id="transfer-error" role="alert"></p>
    <details><summary>انتقال‌های اخیر</summary>${warehouseTransferHistory() || 'هنوز انتقالی ثبت نشده است.'}</details>`, [
    { label: 'ثبت انتقال', cls: 'btn-primary', action: 'saveWarehouseTransfer()' },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  addWarehouseTransferLine();
  initDatePickers();
}

function addWarehouseTransferLine() {
  const options = (_db.package_types || []).filter(t => t.track_stock === true)
    .map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.label)}</option>`).join('');
  document.getElementById('transfer-lines').insertAdjacentHTML('beforeend', `<div class="warehouse-actions">
    <select class="form-select" aria-label="کالا" onchange="refreshWarehouseTransfer()"><option value="">انتخاب کالا</option>${options}</select>
    <input class="form-input" inputmode="decimal" aria-label="تعداد" placeholder="تعداد" oninput="refreshWarehouseTransfer()">
    <small></small><button class="btn btn-ghost btn-sm" onclick="removeWarehouseTransferLine(this)">حذف</button></div>`);
  refreshWarehouseTransfer();
}

function removeWarehouseTransferLine(button) {
  button.closest('.warehouse-actions').remove();
  refreshWarehouseTransfer();
}

function refreshWarehouseTransfer() {
  const from = document.getElementById('transfer-from').value;
  const to = document.getElementById('transfer-to').value;
  const rows = [...document.querySelectorAll('#transfer-lines .warehouse-actions')];
  const lines = rows.map(row => {
    const type_id = row.querySelector('select').value;
    const qty = _stockParseQty(row.querySelector('input').value);
    const current = warehouseBalance(_db, type_id, from);
    row.querySelector('small').textContent = type_id ? 'موجودی مبدأ ' + fa(current) : '';
    return { type_id, qty };
  });
  const plan = warehouseTransferPlan(_db, from, to, lines);
  document.getElementById('transfer-error').textContent = from === to ? 'مبدأ و مقصد باید متفاوت باشند.' :
    plan ? '' : 'کالا و تعداد معتبر وارد کنید. جمع تعداد هر کالا نباید از موجودی مبدأ بیشتر باشد.';
  return { from, to, plan };
}

function recordWarehouseTransfer(data, from, to, lines, date, note) {
  const plan = warehouseTransferPlan(data, from, to, lines);
  if (!plan || !date) return [];
  const ref_id = 'wt_' + crypto.randomUUID();
  const moves = [];
  for (const row of plan) {
    for (const [warehouse_id, delta] of [[from, -row.qty], [to, row.qty]]) {
      const move = _recordStockMove(row.type_id, delta, {
        db: data, warehouse_id, reason: 'transfer', ref_type: 'warehouse_transfer', ref_id,
        date_jalali: date, note, allowRepeat: true,
      });
      moves.push(move);
    }
  }
  return moves;
}

async function saveWarehouseTransfer() {
  if (!_stockWritable()) return;
  const { from, to, plan } = refreshWarehouseTransfer();
  if (!plan) return;
  const date = readCalendarDateField('transfer-date');
  if (!date || !_invoiceDueFromDate(date, 0)) return showToast('تاریخ انتقال را بررسی کنید', 'error');
  const moves = recordWarehouseTransfer(_db, from, to, plan, date, document.getElementById('transfer-note').value);
  if (!moves.length) return;
  _enqueueDurableBusinessDeltas('stock_moves', moves);
  closeModal();
  await _stockAfterChange('انتقال ثبت شد ✓');
}

async function undoWarehouseTransfer(id) {
  if (!_stockWritable() || !await tpConfirm('هر دو سمت این انتقال از کاردکس حذف شوند؟')) return;
  const moves = warehouseTransferRows().find(group => group[0].ref_id === id);
  if (!moves) return;
  const incoming = moves.filter(m => m.delta > 0);
  const outgoing = moves.filter(m => m.delta < 0);
  if (!incoming.length || incoming.length !== outgoing.length || incoming.some(m =>
    !outgoing.some(out => String(out.type_id) === String(m.type_id) && out.delta === -m.delta) ||
    warehouseBalance(_db, m.type_id, m.warehouse_id) < m.delta)) {
    return showToast('گردش ناقص است یا موجودی مقصد برای برگشت کافی نیست.', 'error');
  }
  const ids = new Set(moves.map(m => m.id));
  _recordDeletedItems('stock_moves', [...ids]);
  _db.stock_moves = _db.stock_moves.filter(m => !ids.has(m.id));
  _enqueueDurableBusinessDeltas('stock_moves', moves, 'delete');
  closeModal();
  await _stockAfterChange('انتقال برگشت داده شد ✓');
}

function openStockTab(filter) {
  _suppliersStockFilter = ['all', 'low', 'out', 'alert', 'expiry'].includes(filter) ? filter : 'all';
  _tpSuppliersTab('stock');
}

function _setSuppliersStockFilter(filter) {
  _suppliersStockFilter = ['all', 'low', 'out', 'alert', 'expiry'].includes(filter) ? filter : 'all';
  return renderSuppliers(currentSuppliersSearch());
}

function openStockAdjustModal(typeId, mode) {
  const pt = (_db.package_types || []).find(x => String(x.id) === String(typeId));
  if (!pt) return;
  if (pt.track_stock !== true) return toggleStockTracking(pt.id, true);
  const hasMoves = (_db.stock_moves || []).some(m => String(m.type_id) === String(pt.id));
  const initial = mode || (hasMoves ? 'count' : 'opening');
  const unit = escapeHtml(_stockUnitLabel(pt));
  const opt = (v, l) => `<option value="${v}"${initial === v ? ' selected' : ''}>${l}</option>`;
  const body = `<div class="stock-adjust-form">
    ${typeof warehouseField === 'function' ? warehouseField('adjust', warehouseFilterId(), 'refreshWarehouseCount()') : ''}
    <div class="stock-adjust-now" data-adjust-id="${pt.id}">موجودی فعلی: <strong>${fa(_stockQty(pt.stock_qty))} ${unit}</strong> ${_stockBadgeHtml(pt)}</div>
    <div class="form-group"><label class="form-label" for="stock-adj-mode">نوع ثبت</label>
      <select class="form-select" id="stock-adj-mode" onchange="_onStockAdjustModeChange()">
        ${opt('opening', 'موجودی اول دوره')}${opt('count', 'انبارگردانی (شمارش واقعی)')}${opt('in', 'افزایش دستی (+)')}${opt('out', 'کاهش / ضایعات (−)')}
      </select></div>
    <div class="form-group"><label class="form-label" for="stock-adj-qty" id="stock-adj-qty-label">تعداد (${unit})</label>
      <input class="form-input" id="stock-adj-qty" type="text" data-num step="any" min="0" inputmode="decimal" placeholder="مثلاً ۱۲ یا ۱٫۵"></div>
    ${pt.track_expiry === true ? `<div class="expiry-adjust-fields" id="stock-adj-expiry-wrap">
      <div class="form-group"><label class="form-label" for="stock-adj-expiry">تاریخ انقضا (اختیاری)</label>
        <input class="form-input" id="stock-adj-expiry" dir="ltr" inputmode="numeric" maxlength="10" placeholder="مثلاً 1406/06/30"></div>
      <div class="form-group"><label class="form-label" for="stock-adj-batch">شماره سری / لات (اختیاری)</label>
        <input class="form-input" id="stock-adj-batch" maxlength="40" placeholder="مثلاً B-104"></div>
    </div>` : ''}
    ${pt.track_serial === true ? `<div class="form-group"><label class="form-label" for="stock-adj-serials">🔢 شماره سریال / IMEI (اختیاری، هر خط یا با کاما)</label>
      <textarea class="form-input" id="stock-adj-serials" rows="2" dir="ltr" placeholder="مثلاً 354829104829101"></textarea></div>` : ''}
    <div class="form-group"><label class="form-label" for="stock-adj-min">هشدار رو به اتمام (نقطه سفارش، اختیاری)</label>
      <input class="form-input" id="stock-adj-min" type="text" data-num step="any" min="0" inputmode="decimal" value="${pt.min_stock ? escapeHtml(String(pt.min_stock)) : ''}" placeholder="مثلاً ۵">
      <div id="stock-adj-min-hint"></div></div>
    <div class="form-group"><label class="form-label" for="stock-adj-note">یادداشت (اختیاری)</label>
      <input class="form-input" id="stock-adj-note" maxlength="200" placeholder="مثلاً: شکستگی هنگام حمل"></div>
    <p class="stock-adjust-hint" id="stock-adj-hint"></p>
  </div>`;
  openModal(`موجودی «${escapeHtml(pt.label)}»`, body, [
    { label: 'ثبت', cls: 'btn-primary', action: `saveStockAdjust(${pt.id})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  if (typeof refreshWarehouseCount === 'function') refreshWarehouseCount();
  setTimeout(_onStockAdjustModeChange, 0);
  const hint = document.getElementById('stock-adj-min-hint');
  if (hint && _canSellCatalogItem() && ['packages', 'purchases'].every(_sbUser ? _businessPartCompleteAndFresh : _tpPartLoaded)) {
    const pace = _salesPaceNow().get(String(pt.id));
    const suggested = _suggestMinStock(pace, _minStockDays());
    if (suggested && suggested !== Number(pt.min_stock)) {
      hint.innerHTML = `<button type="button" class="chip" style="margin-block-start:6px">پیشنهاد: ${fa(suggested)} (${_monthlySalesText(pace.daily)}، برای ${fa(_minStockDays())} روز)</button>`;
      hint.firstElementChild.onclick = () => { document.getElementById('stock-adj-min').value = String(suggested); };
    }
  }
}

function _onStockAdjustModeChange() {
  const mode = document.getElementById('stock-adj-mode')?.value;
  const hint = document.getElementById('stock-adj-hint');
  if (!hint) return;
  hint.textContent = ({
    opening: 'تعداد موجود در انبار را بنویس؛ اختلاف با موجودی فعلی به‌عنوان اول دوره ثبت می‌شود.',
    count: 'عددی که در شمارش واقعی دیدی را بنویس؛ اختلاف به‌عنوان تعدیل انبارگردانی ثبت می‌شود.',
    in: 'این تعداد به موجودی اضافه می‌شود.',
    out: 'این تعداد از موجودی کم می‌شود (ضایعات، مصرف داخلی، هدیه…).',
  })[mode] || '';
}

async function saveStockAdjust(typeId) {
  const pt = (_db.package_types || []).find(x => String(x.id) === String(typeId));
  if (!pt) return;
  const mode = document.getElementById('stock-adj-mode')?.value || 'count';
  const rawQty = String(document.getElementById('stock-adj-qty')?.value ?? '').trim();
  const minRaw = String(document.getElementById('stock-adj-min')?.value ?? '').trim();
  const note = String(document.getElementById('stock-adj-note')?.value ?? '').trim();
  const qty = _stockQty(typeof enDigits === 'function' ? enDigits(rawQty) : rawQty);
  const minChanged = String(pt.min_stock || '') !== String(minRaw ? _stockQty(minRaw) : '');
  if (!rawQty && !minChanged) { showToast('تعداد را وارد کنید', 'error'); return; }
  if (rawQty && (qty < 0 || !Number.isFinite(qty))) { showToast('تعداد معتبر نیست', 'error'); return; }
  let move = null;
  if (rawQty) {
    const warehouse_id = document.getElementById('adjust-warehouse')?.value;
    const current = warehouse_id ? warehouseBalance(_db, pt.id, warehouse_id) : _stockQty(pt.stock_qty);
    if (mode === 'out' && qty > current) {
      showToast(`موجودی این انبار ${fa(current)} ${_stockUnitLabel(pt)} است؛ نمی‌توان بیشتر از موجودی کم کرد.`, 'error');
      return;
    }
    const delta = mode === 'in' ? qty : mode === 'out' ? -qty : _stockQty(qty - current);
    if (!delta && !minChanged) { showToast('موجودی همین عدد است؛ تغییری لازم نبود', 'info'); closeModal(); return; }
    if (delta) {
      const expRaw = document.getElementById('stock-adj-expiry')?.value || '';
      const batchRaw = document.getElementById('stock-adj-batch')?.value || '';
      const expiry_date = typeof normalizeExpiryDate === 'function' ? normalizeExpiryDate(expRaw) : '';
      const batch_no = typeof normalizeBatchNo === 'function' ? normalizeBatchNo(batchRaw) : '';
      const serials = typeof parseSerialList === 'function' ? parseSerialList(document.getElementById('stock-adj-serials')?.value || '') : [];
      if (expRaw.trim() && !expiry_date) { showToast('تاریخ انقضا را به شکل ۱۴۰۶/۰۶/۳۰ وارد کنید', 'error'); return; }
      move = _recordStockMove(pt.id, delta, {
        warehouse_id, reason: mode === 'opening' ? 'opening' : 'adjust',
        ...(expiry_date ? { expiry_date } : {}),
        ...(batch_no ? { batch_no } : {}),
        ...(serials.length ? { serials } : {}),
        note: note || (mode === 'count' ? 'انبارگردانی' : mode === 'out' ? 'کاهش / ضایعات' : ''),
      });
    }
  }
  if (minChanged) await window.api.packageTypes.update({ id: pt.id, min_stock: minRaw });
  closeModal();
  await _stockAfterChange(move ? `موجودی «${pt.label}»: ${fa(move.warehouse_id ? warehouseBalance(_db, pt.id, move.warehouse_id) : move.qty_after)} ${_stockUnitLabel(pt)} ✓` : 'ذخیره شد ✓');
}

function openStockKardexModal(typeId) {
  const pt = (_db.package_types || []).find(x => String(x.id) === String(typeId));
  if (!pt) return;
  const selected = typeof warehouseFilterId === 'function' ? warehouseFilterId() : '';
  const moves = (_db.stock_moves || []).filter(m => m && String(m.type_id) === String(pt.id) &&
    (!selected || (m.warehouse_id || 'main') === selected))
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const refLabel = m => m.ref_type === 'purchase' ? `خرید #${fa(m.ref_id)}`
    : m.ref_type === 'invoice' ? 'فاکتور فروش'
    : m.ref_type === 'invoice_return' ? 'مرجوعی فاکتور'
      : m.ref_type === 'package' ? `فروش #${fa(m.ref_id)}` : '';
  const rows = moves.map(m => `<tr class="${m.delta < 0 ? 'is-out' : 'is-in'}">
      <td>${escapeHtml(typeof _invoiceDisplayDate === 'function' ? _invoiceDisplayDate(m.date_jalali) : (m.date_jalali || ''))}</td>
      <td>${typeof activeWarehouses === 'function' && activeWarehouses().length > 1 ? `<small>${escapeHtml(warehouseName(m.warehouse_id))}</small>` : ''}${escapeHtml(STOCK_MOVE_REASON_LABELS[m.reason] || m.reason || '')}${refLabel(m) ? `<small>${escapeHtml(refLabel(m))}</small>` : ''}${m.expiry_date ? `<small>📅 انقضا ${escapeHtml(typeof _invoiceDisplayDate === 'function' ? _invoiceDisplayDate(m.expiry_date) : m.expiry_date)}${m.batch_no ? ` · سری ${escapeHtml(m.batch_no)}` : ''}</small>` : ''}${Array.isArray(m.serials) && m.serials.length ? `<small dir="ltr">🔢 ${escapeHtml(m.serials.join('، '))}</small>` : ''}${m.note ? `<small>${escapeHtml(m.note)}</small>` : ''}</td>
      <td class="stock-kardex-delta" dir="ltr">${m.delta > 0 ? '+' : ''}${fa(m.delta)}</td>
      <td class="stock-kardex-after" dir="ltr">${fa(m.qty_after)}</td>
    </tr>`).join('');
  const body = moves.length
    ? `<div class="stock-kardex-now">موجودی فعلی: <strong>${fa(selected ? warehouseBalance(_db, pt.id, selected) : _stockQty(pt.stock_qty))} ${escapeHtml(_stockUnitLabel(pt))}</strong> ${_stockBadgeHtml(pt)}</div>
      <div class="stock-kardex-wrap"><table class="stock-kardex-table">
        <thead><tr><th>تاریخ</th><th>شرح</th><th>تغییر</th><th>${selected ? 'مانده کل' : 'مانده'}</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`
    : '<div class="empty" style="padding:20px">هنوز گردشی برای این کالا ثبت نشده است.</div>';
  openModal(`📜 کاردکس «${escapeHtml(pt.label)}»`, body, [
    { label: '± تعدیل', cls: 'btn-primary', action: `closeModal();openStockAdjustModal(${pt.id})` },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

async function _renderSuppliersStockTab(search) {
  const canFinance = typeof _canViewFinanceMargin === 'function' ? _canViewFinanceMargin() : !_teamAccessSession();
  PKG_TYPES = await window.api.packageTypes.getAll();
  if (typeof _reconcileStockFromMoves === 'function' && _reconcileStockFromMoves(_db)) PKG_TYPES = await window.api.packageTypes.getAll();
  const mainCur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const warehouse = typeof warehouseFilterId === 'function' ? warehouseFilterId() : '';
  const tracked = (PKG_TYPES || []).filter(pt => pt && pt.track_stock === true)
    .map(pt => warehouse ? warehouseStockType(pt, warehouse) : pt);
  // قیمت خرید واردشده از اکسل (هلو) تا وقتی خریدی ثبت نشده مبنای ارزش است.
  const valuePrices = canFinance ? _stockCostPrices(tracked) : new Map();
  const average = _costMethod() === 'average';
  const summary = _stockSummary(tracked, valuePrices);
  const filter = _suppliersStockFilter || 'all';
  const q = String(search || '').trim().toLowerCase();
  const qCode = _normalizeCatalogBarcode(q);
  // تا وقتی فروش‌ها کامل نرسیده یا پرسنل فروش را نمی‌بیند، به‌جای حدس چیزی درباره سرعت فروش گفته نمی‌شود.
  const salesReady = _canSellCatalogItem() && (_sbUser ? _businessPartCompleteAndFresh : _tpPartLoaded)('packages');
  const todayNum = _jalaliDayNum(_formatJalali(..._todayJalali()));
  const expirySummary = typeof expiryAlertsSummary === 'function'
    ? expiryAlertsSummary(tracked, _db.stock_moves || [], { warehouseId: warehouse, todayDay: todayNum, dayOf: _jalaliDayNum })
    : { trackedCount: 0, expiredItems: [], urgentItems: [], soonItems: [], alertItems: [], totalExpiredLots: 0, totalSoonLots: 0, byTypeId: new Map() };
  const pace = salesReady ? _salesPaceMap(_db.packages, _db.purchases, todayNum, _jalaliDayNum) : new Map();
  pace.forEach(entry => { entry.stale = todayNum - entry.firstDay >= 90; });
  const outlook = new Map(tracked.map(pt => [String(pt.id), salesReady ? _stockOutlook(_stockQty(pt.stock_qty), pace.get(String(pt.id))) : { days: null, text: '' }]));
  const urgency = pt => {
    if (filter === 'expiry') {
      const w = expirySummary.byTypeId.get(String(pt.id))?.worst;
      return w === 'expired' ? 0 : w === 'urgent' ? 1 : w === 'soon' ? 2 : 3;
    }
    return (_stockStatus(pt) === 'out' ? 0 : _stockStatus(pt) === 'low' || outlook.get(String(pt.id)).soon ? 1 : 2);
  };
  const daysLeft = pt => outlook.get(String(pt.id)).days ?? Infinity;
  const rows = tracked.filter(pt => {
    const hay = `${pt.label || ''} ${pt.sku || ''} ${pt.barcode || ''} ${pt.category || ''}`.toLowerCase();
    if (q && !hay.includes(q) && !(qCode.length >= 3 && hay.includes(qCode))) return false;
    const st = _stockStatus(pt);
    if (filter === 'low') return st === 'low';
    if (filter === 'out') return st === 'out';
    if (filter === 'alert') return st === 'low' || st === 'out';
    if (filter === 'expiry') return pt.track_expiry === true && (expirySummary.byTypeId.get(String(pt.id))?.worst !== 'ok');
    return true;
  }).sort((a, b) => (urgency(a) - urgency(b)) || (daysLeft(a) === daysLeft(b) ? 0 : daysLeft(a) - daysLeft(b)) || String(a.label || '').localeCompare(String(b.label || ''), 'fa'));

  const expiryAlertCount = expirySummary.alertItems.length;
  const kpi = `<div class="sup-cat-kpis stock-kpis">
    <button type="button" class="sup-cat-kpi${filter === 'all' ? ' is-active' : ''}" onclick="_setSuppliersStockFilter('all')">
      <span>کالاهای تحت پیگیری</span><strong>${fa(summary.tracked)}</strong><small>همه کالاهای انبار</small>
    </button>
    ${canFinance ? `<div class="sup-cat-kpi">
      <span>ارزش موجودی</span><strong>${summary.priced || !summary.tracked ? fmt(summary.value) : '—'}</strong>
      <small>${!summary.priced && summary.tracked ? 'قیمت خرید ثبت نشده' : summary.priced < summary.tracked ? `${average ? 'بر اساس میانگین موزون خریدها' : 'بر اساس آخرین خرید'} · ${fa(summary.tracked - summary.priced)} کالا بدون قیمت خرید` : `${escapeHtml(mainCur)} · ${average ? 'بر اساس میانگین موزون خریدها' : 'بر اساس آخرین قیمت خرید'}`}</small>
    </div>` : ''}
    <button type="button" class="sup-cat-kpi${summary.low ? ' is-warn' : ''}${filter === 'low' ? ' is-active' : ''}" onclick="_setSuppliersStockFilter('low')">
      <span>رو به اتمام</span><strong>${fa(summary.low)}</strong><small>${summary.low ? 'کلیک برای دیدن' : 'موردی نیست ✓'}</small>
    </button>
    <button type="button" class="sup-cat-kpi${summary.out ? ' is-danger' : ''}${filter === 'out' ? ' is-active' : ''}" onclick="_setSuppliersStockFilter('out')">
      <span>ناموجود</span><strong>${fa(summary.out)}</strong><small>${summary.out ? 'کلیک برای دیدن' : 'موردی نیست ✓'}</small>
    </button>
    ${expirySummary.trackedCount ? `<button type="button" class="sup-cat-kpi${expirySummary.expiredItems.length || expirySummary.urgentItems.length ? ' is-danger' : expirySummary.soonItems.length ? ' is-warn' : ''}${filter === 'expiry' ? ' is-active' : ''}" onclick="_setSuppliersStockFilter('expiry')">
      <span>📅 انقضا</span><strong>${fa(expiryAlertCount)}</strong><small>${expiryAlertCount ? `${expirySummary.expiredItems.length ? `${fa(expirySummary.expiredItems.length)} منقضی` : ''}${expirySummary.expiredItems.length && (expirySummary.urgentItems.length + expirySummary.soonItems.length) ? ' · ' : ''}${expirySummary.urgentItems.length + expirySummary.soonItems.length ? `${fa(expirySummary.urgentItems.length + expirySummary.soonItems.length)} نزدیک انقضا` : ''}` : 'همه سالم‌اند ✓'}</small>
    </button>` : ''}
  </div>`;

  const minStockCount = salesReady && !_teamAccessSession() ? _minStockCandidates(tracked, pace).length : 0;
  const showBuy = _suppliersModuleOn();
  const prodSupMap = showBuy ? _productSupplierSummaryMap(_db.purchases || [], _db.students || []) : new Map();
  const view = _supListView('stock', rows.map(pt => String(pt.id)), `${q}|${filter}`, !!q);
  const byId = new Map(rows.map(pt => [String(pt.id), pt]));
  _supLists.stock.body = id => {
    const pt = byId.get(id);
    if (!pt) return '';
    const buy = valuePrices.get(id);
    const qty = _stockQty(pt.stock_qty);
    const unit = escapeHtml(_stockUnitLabel(pt));
    const sales = pace.get(id);
    const canEdit = !_teamAccessSession();
    const lostQty = _canLogLostDemand() ? _recentLostDemand().filter(row => String(row.type_id) === id).reduce((sum, row) => sum + Number(row.qty), 0) : 0;
    const facts = [
      typeof warehouseBreakdown === 'function' ? warehouseBreakdown(PKG_TYPES.find(t => String(t.id) === id)) : '',
      canFinance ? _supFactHtml('ارزش موجودی', buy ? _supMoneyShort(Math.max(0, qty) * buy.price) : 'قیمت خرید ندارد') : '',
      canFinance && buy ? _supFactHtml(average ? 'میانگین خرید' : 'آخرین خرید', fmt(Math.round(buy.price))) : '',
      salesReady ? _supFactHtml('فروش ۹۰ روز اخیر', sales?.qty90 ? `${fa(_stockQty(sales.qty90))} ${unit}` : 'ندارد') : '',
      _supFactHtml('نقطه سفارش', pt.min_stock ? `${fa(pt.min_stock)} ${unit}` : 'تعیین نشده'),
    ].join('');
    const supplier = prodSupMap.get(id)?.mostFrequent?.name;
    const notes = [supplier ? `🏭 ${escapeHtml(supplier)}` : '', pt.sku ? `کد: <bdi>${escapeHtml(pt.sku)}</bdi>` : '', pt.barcode ? `بارکد: <bdi>${escapeHtml(pt.barcode)}</bdi>` : '', String(pt.category || '').trim() ? `📁 ${escapeHtml(pt.category)}` : ''].filter(Boolean);
    const more = [
      _canLogLostDemand() ? [`🙋 مشتری خواست، نداشتیم${lostQty ? ` (${fa(_stockQty(lostQty))})` : ''}`, `openLostDemandModal(${pt.id})`] : null,
      canEdit && _canBudgetPurchase() ? [`💡 تجربه فروش${pt.sale_notes?.length ? ` (${fa(pt.sale_notes.length)})` : ''}`, `openSaleNotes(${pt.id})`] : null,
      canEdit ? ['⏸ خاموش کردن پیگیری موجودی', `toggleStockTracking(${pt.id}, false)`] : null,
    ].filter(Boolean);
    const expInfo = expirySummary.byTypeId.get(id);
    const expLotsHtml = expInfo?.lots?.length ? `<div class="expiry-lots-list">${expInfo.lots.map(lot => {
      const disp = typeof _invoiceDisplayDate === 'function' ? _invoiceDisplayDate(lot.expiry_date) : lot.expiry_date;
      const badge = lot.status === 'expired' ? `منقضی (${fa(Math.abs(lot.daysLeft))} روز پیش)`
        : lot.daysLeft === 0 ? 'انقضا امروز'
        : lot.daysLeft != null ? `${fa(lot.daysLeft)} روز مانده` : '';
      return `<span class="expiry-chip is-${lot.status}">📅 ${escapeHtml(disp)}${lot.batch_no ? ` · سری ${escapeHtml(lot.batch_no)}` : ''} · <b>${fa(lot.qty)} ${unit}</b>${badge ? ` · ${badge}` : ''}</span>`;
    }).join('')}</div>` : '';
    const serInv = pt.track_serial === true && typeof computeSerialInventory === 'function'
      ? computeSerialInventory(_db.stock_moves || [], pt.id, { warehouseId: warehouse }) : null;
    const serHtml = serInv?.available?.length ? `<div class="expiry-lots-list">${serInv.available.slice(0, 12).map(s => `<span class="expiry-chip is-ok" dir="ltr">🔢 ${escapeHtml(s.serial)}</span>`).join('')}${serInv.available.length > 12 ? `<span class="expiry-chip">+${fa(serInv.available.length - 12)} سریال دیگر</span>` : ''}</div>` : '';
    return `<div class="sup-cat-facts">${facts}</div>
      ${expLotsHtml}
      ${serHtml}
      ${notes.length ? `<div class="sup-cat-notes">${notes.map(note => `<span>${note}</span>`).join('')}</div>` : ''}
      <div class="sup-cat-view-actions">
        ${showBuy ? `<button type="button" class="btn btn-ghost btn-sm" onclick="_quickBuyForCatalogItem(${pt.id}, ${Number(prodSupMap.get(id)?.defaultSupplierId || 0)})">+ ثبت خرید</button>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" onclick="openStockAdjustModal(${pt.id})">± تعدیل</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="openStockKardexModal(${pt.id})">📜 کاردکس</button>
        ${_supMoreMenuHtml(`stock-menu-${pt.id}`, more)}
      </div>`;
  };
  const listHtml = rows.length ? view.ids.map(id => {
    const pt = byId.get(id);
    const status = _stockStatus(pt);
    const look = outlook.get(id);
    const qty = _stockQty(pt.stock_qty);
    const img = _pkgTypeImage(pt.image);
    const expRow = expirySummary.byTypeId.get(id);
    const expBadge = expRow?.expired?.length ? `<span class="sup-danger">📅 ${fa(expRow.expired.length)} سری منقضی</span>`
      : (expRow?.urgent?.length || expRow?.soon?.length) ? `<span class="${expRow.urgent.length ? 'sup-danger' : 'sup-warn'}">📅 نزدیک انقضا (${fa(expRow.lots[0].daysLeft)} روز)</span>` : '';
    const parts = [
      status === 'low' ? '<span class="sup-warn">به نقطه سفارش رسیده</span>' : '',
      expBadge,
      look.text ? `<span${look.soon ? ' class="sup-danger"' : ''}>${look.text}</span>` : '', look.sold || '',
    ].filter(Boolean);
    return _supListRowHtml('stock', id, `is-${status}`, `data-stock-row="${pt.id}"`, `
      <span class="sup-cat-thumb${img ? ' has-img' : ''}" aria-hidden="true" style="background:${img ? 'transparent' : escapeHtml(pt.color || '#7c6af7')}">${img ? `<img src="${escapeHtml(img)}" alt="" class="sup-cat-thumb-img">` : `<span class="sup-cat-thumb-letter">${escapeHtml(String(pt.label || '').trim().slice(0, 1) || '•')}</span>`}</span>
      <span class="sup-cat-mini-text"><b>${escapeHtml(pt.label)}</b>${typeof warehouseBreakdown === 'function' ? warehouseBreakdown(PKG_TYPES.find(t => String(t.id) === id)) : ''}${parts.length ? `<small>${parts.map(part => `<span class="sup-cat-part">${part}</span>`).join('')}</small>` : ''}</span>
      <span class="sup-cat-mini-price">${status === 'out' ? `<span class="sup-danger">ناموجود</span>${qty < 0 ? ` <small>(<bdi>${fa(qty)}</bdi>)</small>` : ''}` : `${fa(qty)} <small>${escapeHtml(_stockUnitLabel(pt))}</small>`}</span>`);
  }).join('') : `<div class="empty" style="padding:24px 12px"><span>🏬</span>${tracked.length ? 'موردی با این فیلتر پیدا نشد' : 'هنوز پیگیری موجودی برای هیچ کالایی روشن نشده است.'}</div>`;

  const candidates = (PKG_TYPES || []).filter(pt => pt && pt.track_stock !== true && pt.item_kind === 'product');
  const candidatesHtml = candidates.length && filter === 'all' && !q ? `<details class="stock-candidates">
      <summary class="stock-candidates-title">کالاهایی که هنوز موجودی‌شان شمرده نمی‌شود (${fa(candidates.length)})</summary>
      <div class="stock-candidates-list">${candidates.slice(0, 30).map(pt =>
        `<button type="button" class="chip" onclick="toggleStockTracking(${pt.id}, true)">+ ${escapeHtml(pt.label)}</button>`).join('')}</div>
    </details>` : '';

  return `${suppliersTabsHtml('stock')}
    ${typeof warehouseToolbar === 'function' ? warehouseToolbar() : ''}
    ${typeof _migrationUndoBannerHtml === 'function' ? _migrationUndoBannerHtml() : ''}
    ${kpi}
    <div class="table-card stock-card">
      <div class="sup-cat-head">
        <div class="chip-bar sup-cat-chips">
          <button type="button" class="chip${filter === 'all' ? ' active' : ''}" onclick="_setSuppliersStockFilter('all')">همه (${fa(summary.tracked)})</button>
          <button type="button" class="chip${filter === 'alert' ? ' active' : ''}" onclick="_setSuppliersStockFilter('alert')">⚠️ رو به اتمام / ناموجود (${fa(summary.low + summary.out)})</button>
          ${expirySummary.trackedCount ? `<button type="button" class="chip${filter === 'expiry' ? ' active' : ''}" onclick="_setSuppliersStockFilter('expiry')">📅 انقضا (${fa(expiryAlertCount)})</button>` : ''}
        </div>
        <div class="stock-tools">
          ${summary.low + summary.out > 0 && showBuy ? '<button type="button" class="btn btn-primary btn-sm" onclick="openLowStockReorderModal()">🛒 سفارش خرید کم‌موجودی‌ها</button>' : ''}
          ${minStockCount ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openMinStockModal()">🎯 نقطه سفارش پیشنهادی (${fa(minStockCount)})</button>` : ''}
          ${window._tpMinStockUndo?.workspace === window._activeDBKey ? '<button type="button" class="btn btn-ghost btn-sm" onclick="undoMinStocks()">↩️ برگرداندن نقطه سفارش‌ها</button>' : ''}
          ${_canLogLostDemand() ? '<button type="button" class="btn btn-ghost btn-sm" onclick="openLostDemandModal()">🙋 مشتری خواست، نداشتیم</button>' : ''}
          ${summary.tracked > 0 ? '<button type="button" class="btn btn-ghost btn-sm" onclick="openBulkStocktakeModal()">📋 انبارگردانی سریع</button>' : ''}
          ${tracked.some(pt => pt.track_serial === true) ? '<button type="button" class="btn btn-ghost btn-sm" onclick="openSerialLookupModal()">🔍 جستجوی سریال / گارانتی</button>' : ''}
          ${_lastStocktakeUndo?.workspace === window._activeDBKey ? '<button type="button" class="btn btn-ghost btn-sm" onclick="undoLastStocktake()">↩️ بازگردانی آخرین انبارگردانی</button>' : ''}
        </div>
      </div>
      ${_supListFoldHtml(view, 'کالا')}
      <div class="sup-mini-list">${listHtml}</div>
      ${_supListPagerHtml('stock', view)}
      ${candidatesHtml}
    </div>`;
}

// ── نقطه سفارش پیشنهادی از روی فروش واقعی ──
// نقطه سفارش = فروش روزانه × روزهایی که طول می‌کشد کالای تازه برسد. با کمتر از ۳ فروش عددی ساخته نمی‌شود.
const MIN_STOCK_DAYS = [5, 7, 10, 15, 30];
const MIN_STOCK_LIST_MAX = 100;
function _suggestMinStock(pace, days) {
  if (!pace || pace.count < 3 || !(pace.daily > 0) || !(days > 0)) return 0;
  return Math.max(1, Math.ceil(Math.round(pace.daily * days * 1000) / 1000));
}

function _minStockDays() {
  let saved = 0;
  try { saved = Number(localStorage.getItem('tp_min_stock_days')); } catch (_) {}
  return MIN_STOCK_DAYS.includes(saved) ? saved : 10;
}

// فقط کالاهای تحت پیگیری که نقطه سفارش ندارند؛ پرفروش‌ها اول.
function _minStockCandidates(types, pace) {
  return (types || []).filter(pt => pt && pt.track_stock === true && !(Number(pt.min_stock) > 0) && _suggestMinStock(pace.get(String(pt.id)), 1))
    .sort((a, b) => pace.get(String(b.id)).daily - pace.get(String(a.id)).daily);
}

function _salesPaceNow() {
  return _salesPaceMap(_db.packages, _db.purchases, _jalaliDayNum(_formatJalali(..._todayJalali())), _jalaliDayNum);
}

async function openMinStockModal() {
  if (_teamAccessSession()) return;
  const workspace = window._activeDBKey;
  try { await _ensureCompleteBusinessParts(['packages', 'purchases']); } catch (e) { /* پیام پایین */ }
  if (workspace !== window._activeDBKey) return;
  // با فروش ناقص، عدد کمتر از واقعیت می‌شود و دیر هشدار می‌دهد.
  if (!['packages', 'purchases'].every(_sbUser ? _businessPartCompleteAndFresh : _tpPartLoaded)) { showToast('همه فروش‌ها هنوز نرسیده است. اینترنت را بررسی کن و دوباره بزن.', 'error'); return; }
  const pace = _salesPaceNow();
  const all = _minStockCandidates(_db.package_types, pace);
  if (!all.length) { showToast('کالایی با فروش کافی و بدون نقطه سفارش نیست ✓', 'success'); return; }
  const list = all.slice(0, MIN_STOCK_LIST_MAX);
  const days = _minStockDays();
  openModal('🎯 نقطه سفارش پیشنهادی', `<div class="reorder-wrap">
    <p class="reorder-intro">وقتی موجودی به نقطه سفارش برسد، کالا «رو به اتمام» می‌شود و پیش از تمام شدن در «سفارش خرید کم‌موجودی‌ها» می‌آید. عددها از فروش ۹۰ روز اخیر است؛ هر کدام را خواستی عوض کن یا خالی بگذار.</p>
    <label class="form-group"><span class="form-label">از سفارش تا رسیدن کالا چند روز طول می‌کشد؟ (با کمی احتیاط)</span>
      <select class="form-select" id="ms-days">${MIN_STOCK_DAYS.map(d => `<option value="${d}"${d === days ? ' selected' : ''}>${fa(d)} روز</option>`).join('')}</select></label>
    <section class="reorder-group"><div class="reorder-items">${list.map(pt => `<div class="reorder-item">
      <div class="reorder-item-main"><span class="reorder-item-name">${escapeHtml(pt.label)}</span>
        <small>${_monthlySalesText(pace.get(String(pt.id)).daily)} · موجودی ${fa(_stockQty(pt.stock_qty))} ${escapeHtml(_stockUnitLabel(pt))}</small></div>
      <label class="reorder-qty"><span>نقطه سفارش</span>
        <input class="form-input" type="text" data-num min="0" step="any" inputmode="decimal" data-ms-id="${escapeHtml(String(pt.id))}" value="${_suggestMinStock(pace.get(String(pt.id)), days)}"></label>
    </div>`).join('')}</div></section>
    ${all.length > list.length ? `<p class="reorder-intro">${fa(all.length - list.length)} کالای دیگر هم هست؛ بعد از ثبت این‌ها، دوباره همین پنجره را باز کن.</p>` : ''}
  </div>`, [
    { label: 'ثبت نقطه سفارش‌ها', cls: 'btn-primary', action: 'saveMinStocks()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  const select = document.getElementById('ms-days');
  const touched = new Set();
  const inputs = [...document.querySelectorAll('[data-ms-id]')];
  inputs.forEach(el => el.addEventListener('input', () => touched.add(el.dataset.msId)));
  select.addEventListener('change', () => {
    try { localStorage.setItem('tp_min_stock_days', select.value); } catch (_) {}
    // عددی که کاربر خودش نوشته با عوض شدن روزها پاک نمی‌شود.
    inputs.forEach(el => { if (!touched.has(el.dataset.msId)) el.value = String(_suggestMinStock(pace.get(el.dataset.msId), Number(select.value))); });
  });
}

// فقط کالایی که هنوز نقطه سفارش ندارد عوض می‌شود؛ شاید در این فاصله روی دستگاه دیگری تعیین شده باشد.
function _applyMinStocks(types, values) {
  const byId = new Map((types || []).map(pt => [String(pt.id), pt]));
  const done = [];
  for (const [id, value] of values) {
    const pt = byId.get(String(id));
    if (!pt || pt.track_stock !== true || Number(pt.min_stock) > 0 || !(value > 0)) continue;
    _applyPkgTypeStockPatch(pt, { min_stock: value });
    if (!(Number(pt.min_stock) > 0)) continue;
    pt.updated_at = new Date().toISOString();
    done.push({ id: String(pt.id), min: pt.min_stock });
  }
  return done;
}

async function saveMinStocks() {
  if (_teamAccessSession()) return;
  const values = [...document.querySelectorAll('[data-ms-id]')].map(el => [el.dataset.msId, _stockParseQty(el.value)]);
  const done = _applyMinStocks(_db.package_types, values);
  if (!done.length) { showToast('عددی برای ثبت وارد نشده است', 'error'); return; }
  window._tpMinStockUndo = { workspace: window._activeDBKey, rows: done };
  closeModal();
  await _stockAfterChange(`نقطه سفارش ${fa(done.length)} کالا ثبت شد ✓`);
}

async function undoMinStocks() {
  const undo = window._tpMinStockUndo;
  window._tpMinStockUndo = null;
  if (!undo || undo.workspace !== window._activeDBKey || _teamAccessSession()) return;
  let count = 0;
  for (const row of undo.rows) {
    const pt = (_db.package_types || []).find(item => String(item.id) === row.id);
    if (!pt || Number(pt.min_stock) !== Number(row.min)) continue; // بعداً دستی عوض شده
    _applyPkgTypeStockPatch(pt, { min_stock: null });
    pt.updated_at = new Date().toISOString();
    count++;
  }
  await _stockAfterChange(`نقطه سفارش ${fa(count)} کالا برداشته شد`);
}

// ── فاز ۳ انبار: سفارش خرید کم‌موجودی‌ها، انبارگردانی سریع، اسکن بارکد ──
function _reorderSuggestQty(pt) {
  const min = Number(pt?.min_stock) || 0;
  const qty = Number(pt?.stock_qty) || 0;
  return Math.max(1, Math.ceil((min > 0 ? min * 2 : 5) - Math.max(0, qty)));
}

// کالاهای رو به اتمام / ناموجود، گروه‌بندی‌شده بر اساس تأمین‌کننده پیش‌فرض.
// supplierMap: خروجی _productSupplierSummaryMap؛ prices: Map شناسه کالا → { price }.
function _lowStockReorderGroups(types, supplierMap, prices, warehouseId = '') {
  const groups = new Map();
  for (const pt of types || []) {
    if (!pt || pt.track_stock !== true) continue;
    const qty = warehouseId && typeof warehouseBalance === 'function'
      ? Number(warehouseBalance(_db, pt.id, warehouseId)) || 0
      : (Number(pt.stock_qty) || 0);
    const min = Number(pt.min_stock) || 0;
    if (!(qty <= 0 || (min > 0 && qty <= min))) continue;
    const sup = supplierMap && typeof supplierMap.get === 'function' ? supplierMap.get(String(pt.id)) : null;
    const supplierId = sup?.defaultSupplierId ?? (pt.supplier_id != null && pt.supplier_id !== '' ? pt.supplier_id : null);
    const key = supplierId == null ? '' : String(supplierId);
    if (!groups.has(key)) groups.set(key, { supplierId, supplierName: supplierId == null ? 'بدون تأمین‌کننده مشخص' : (sup?.mostFrequent?.name || _supplierDisplayName((_db.students || []).find(s => String(s.id) === key)) || ''), items: [] });
    const info = prices && typeof prices.get === 'function' ? prices.get(String(pt.id)) : null;
    const price = Number(info?.price) || Number(pt.buy_price) || 0;
    const suggest = Math.max(1, Math.ceil((min > 0 ? min * 2 : 5) - Math.max(0, qty)));
    groups.get(key).items.push({ type_id: pt.id, name: pt.label || '', unit: pt.unit || 'count', stock: qty, min, qty: suggest, unit_price: price });
  }
  return [...groups.values()]
    .map(g => ({ ...g, items: g.items.sort((a, b) => a.stock - b.stock || String(a.name).localeCompare(String(b.name), 'fa')) }))
    .sort((a, b) => (a.supplierId == null) - (b.supplierId == null) || b.items.length - a.items.length);
}

// counts: Map/Object شناسه کالا → متن واردشده. خالی، نامعتبر و بدون اختلاف رد می‌شود.
function refreshWarehouseCount() {
  const adjust = document.querySelector('[data-adjust-id]');
  const id = document.getElementById('adjust-warehouse')?.value || document.getElementById('stocktake-warehouse')?.value;
  if (!id) return;
  if (adjust) {
    const pt = _db.package_types.find(t => String(t.id) === adjust.dataset.adjustId);
    adjust.querySelector('strong').textContent = fa(warehouseBalance(_db, pt.id, id)) + ' ' + _stockUnitLabel(pt);
    adjust.querySelector('.stock-badge')?.remove();
  }
  for (const input of document.querySelectorAll('#stocktake-list [data-st-id]')) {
    const pt = _db.package_types.find(t => String(t.id) === input.dataset.stId);
    input.dataset.stBefore = String(warehouseBalance(_db, pt.id, id));
    input.closest('.stocktake-row').querySelector('small').textContent = 'سیستم: ' + fa(input.dataset.stBefore) + ' ' + _stockUnitLabel(pt);
    _onBulkStocktakeInput(input);
  }
}

function _bulkStocktakePlan(types, counts, warehouse_id) {
  const get = id => (counts && typeof counts.get === 'function' ? counts.get(String(id)) : counts?.[String(id)]);
  const plan = [];
  for (const pt of types || []) {
    if (!pt || pt.track_stock !== true) continue;
    const raw = get(pt.id);
    if (raw == null || String(raw).trim() === '') continue;
    const counted = typeof _stockParseQty === 'function' ? _stockParseQty(raw) : Number(raw);
    if (!Number.isFinite(counted) || counted < 0) continue;
    const before = warehouse_id ? warehouseBalance(_db, pt.id, warehouse_id) : Math.round((Number(pt.stock_qty) || 0) * 1000) / 1000;
    const diff = Math.round((counted - before) * 1000) / 1000;
    if (!diff) continue;
    plan.push({ ...(warehouse_id ? { warehouse_id } : {}), type_id: pt.id, before, counted: Math.round(counted * 1000) / 1000, diff });
  }
  return plan;
}

function _applyBulkStocktake(plan, batchId, note) {
  const moves = [];
  for (const row of plan || []) {
    const move = _recordStockMove(row.type_id, row.diff, { warehouse_id: row.warehouse_id, reason: 'adjust', ref_type: 'stocktake', ref_id: batchId, note: note || 'انبارگردانی سریع' });
    if (move) moves.push(move);
  }
  return moves;
}

// ── انبارگردانی حرفه‌ای: پیش‌نویس خودکار، شمارش کور، بارکد +۱، کارتن/تجمعی، صدا، فروش حین شمارش، بررسی مغایرت و بازگردانی ──
var _lastStocktakeUndo = null;
var _stSession = null;

function _stocktakeDraftKey(warehouseId) {
  const ws = String((typeof window !== 'undefined' && window._activeDBKey) || 'default');
  return `tp_stocktake_draft_v1:${ws}:${warehouseId || 'main'}`;
}

function _loadStocktakeDraft(warehouseId) {
  try {
    const raw = localStorage.getItem(_stocktakeDraftKey(warehouseId));
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || !data.entries || typeof data.entries !== 'object') return null;
    return data;
  } catch (_) { return null; }
}

function _saveStocktakeDraft(warehouseId, draft) {
  try {
    const entries = draft?.entries || {};
    if (!Object.keys(entries).length && !draft?.note) {
      localStorage.removeItem(_stocktakeDraftKey(warehouseId));
      return;
    }
    localStorage.setItem(_stocktakeDraftKey(warehouseId), JSON.stringify({
      warehouse_id: warehouseId || '',
      blind: !!draft.blind,
      scanPlusOne: !!draft.scanPlusOne,
      note: String(draft.note || ''),
      updated_at: new Date().toISOString(),
      entries,
    }));
  } catch (_) {}
}

function _clearStocktakeDraft(warehouseId) {
  try { localStorage.removeItem(_stocktakeDraftKey(warehouseId)); } catch (_) {}
}

function _parseStocktakeAddExpr(raw) {
  const clean = enDigits(String(raw || '').trim())
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) & 15))
    .replace(/[×xX*]/g, '*')
    .replace(/٫/g, '.')
    .replace(/\s+/g, '');
  if (!clean) return NaN;
  const mul = /^(\d+(?:\.\d+)?)\*(\d+(?:\.\d+)?)$/.exec(clean);
  if (mul) return Math.round(Number(mul[1]) * Number(mul[2]) * 1000) / 1000;
  if (/^\d+(?:\.\d+)?$/.test(clean)) return Math.round(Number(clean) * 1000) / 1000;
  return NaN;
}

function _stocktakePostCountDelta(stockMoves, typeId, warehouseId, countedAtIso) {
  const t0 = Date.parse(countedAtIso || '');
  if (!Number.isFinite(t0)) return 0;
  let delta = 0;
  for (const m of stockMoves || []) {
    if (!m || m.deleted_at || String(m.type_id) !== String(typeId)) continue;
    if (m.ref_type === 'stocktake') continue;
    if (warehouseId && String(m.warehouse_id || '') !== String(warehouseId)) continue;
    const tm = Date.parse(m.created_at || m.updated_at || '');
    if (Number.isFinite(tm) && tm > t0) delta += Number(m.delta) || 0;
  }
  return Math.round(delta * 1000) / 1000;
}

function _isStocktakeRowSuspicious(before, counted) {
  const b = Number(before) || 0;
  const c = Number(counted) || 0;
  const absDiff = Math.abs(c - b);
  if (absDiff === 0) return false;
  if (absDiff >= 100) return true;
  if (b >= 5 && (c >= b * 5 || c <= b * 0.2)) return true;
  return false;
}

function _buildStocktakeReviewPlan(types, entries, warehouseId, stockMoves = [], costMap = null) {
  const plan = [];
  for (const pt of types || []) {
    if (!pt || pt.track_stock !== true) continue;
    const entry = entries && entries[String(pt.id)];
    if (!entry || entry.qty == null || String(entry.qty).trim() === '') continue;
    const rawCounted = typeof _stockParseQty === 'function' ? _stockParseQty(entry.qty) : Number(entry.qty);
    if (!Number.isFinite(rawCounted) || rawCounted < 0) continue;
    const before = warehouseId ? warehouseBalance(_db, pt.id, warehouseId) : Math.round((Number(pt.stock_qty) || 0) * 1000) / 1000;
    const postDelta = entry.counted_at ? _stocktakePostCountDelta(stockMoves, pt.id, warehouseId, entry.counted_at) : 0;
    const effectiveCounted = Math.max(0, Math.round((rawCounted + postDelta) * 1000) / 1000);
    const diff = Math.round((effectiveCounted - before) * 1000) / 1000;
    if (!diff) continue;
    const mapped = costMap && typeof costMap.get === 'function' ? costMap.get(String(pt.id)) : null;
    const unitCost = Math.max(0, Number(mapped?.price ?? mapped) || Number(pt.buy_price) || 0);
    const valueDiff = Math.round(diff * unitCost);
    const suspicious = _isStocktakeRowSuspicious(before, rawCounted);
    plan.push({
      ...(warehouseId ? { warehouse_id: warehouseId } : {}),
      type_id: pt.id,
      label: pt.label || '',
      sku: pt.sku || '',
      unit: typeof _stockUnitLabel === 'function' ? _stockUnitLabel(pt) : '',
      before,
      rawCounted: Math.round(rawCounted * 1000) / 1000,
      postDelta,
      counted: effectiveCounted,
      diff,
      unitCost,
      valueDiff,
      suspicious,
      checked: !suspicious,
    });
  }
  return plan.sort((a, b) => Number(b.suspicious) - Number(a.suspicious) || Math.abs(b.valueDiff) - Math.abs(a.valueDiff) || Math.abs(b.diff) - Math.abs(a.diff));
}

function _parseStocktakeVoice(text, tracked) {
  const norm = s => enDigits(String(s || ''))
    .replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').replace(/\u200c/g, ' ')
    .replace(/[،,.!?؟]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const s = norm(text);
  if (!s) return null;
  const isAdd = /(?:اضافه|بعلاوه|به اضافه|\+)/.test(s);
  const numMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:عدد|تا|بسته|کارتن|متر|کیلو|جفت|دست)?\s*$/);
  if (!numMatch) return null;
  const qty = Math.round(Number(numMatch[1]) * 1000) / 1000;
  if (!Number.isFinite(qty) || qty < 0) return null;
  const query = s.slice(0, numMatch.index).replace(/(?:اضافه|بعلاوه|به اضافه|تعداد|موجودی|شمارش|شد|عدد|تا|\+)/g, ' ').replace(/\s+/g, ' ').trim();
  if (!query) return null;
  const tokens = query.split(' ').filter(w => w.length >= 2);
  let best = null, bestScore = 0;
  for (const pt of tracked || []) {
    const hay = norm(`${pt.label || ''} ${pt.sku || ''} ${pt.barcode || ''}`);
    if (!hay) continue;
    let score = hay === query ? 100 : (hay.includes(query) ? 50 : 0);
    for (const tk of tokens) if (hay.includes(tk)) score += 10;
    if (score > bestScore) { bestScore = score; best = pt; }
  }
  if (!best || bestScore < 10) return null;
  return { pt: best, qty, isAdd };
}

function _stocktakeBeep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.value = 0.06;
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.07);
    setTimeout(() => { try { ctx.close(); } catch (_) {} }, 140);
  } catch (_) {}
}

// اگر پول به همه سفارش‌ها نرسد، اول کدام؟ کالایی که هر روز نبودنش سود بیشتری از دست می‌دهد و زودتر تمام می‌شود.
// rows: [{ key, qty, stock, daily, price, sale }]؛ خروجی به ترتیب اولویت، بدون دست زدن به ورودی.
const REORDER_FIRST_DAYS = 14;
function _rankReorder(rows) {
  return rows.map(row => {
    const daily = Number(row.daily) || 0;
    const stock = Math.max(0, Number(row.stock) || 0);
    const daysLeft = daily > 0 ? stock / daily : Infinity;
    const profit = daily * Math.max(0, (Number(row.sale) || 0) - (Number(row.price) || 0));
    return { ...row, daily, daysLeft, score: daily > 0 ? profit / (1 + daysLeft) : 0,
      need: daily > 0 ? Math.min(row.qty, Math.max(1, Math.ceil(daily * REORDER_FIRST_DAYS - stock))) : 0 };
  }).sort((a, b) => (b.daily > 0) - (a.daily > 0) || b.score - a.score || a.daysLeft - b.daysLeft || b.daily - a.daily);
}

// دور اول: نیاز دو هفته کالاهای پرفروش؛ دور دوم: تا تعداد پیشنهادی؛ کالای بی‌فروش آخر از همه.
// کالای بدون قیمت خرید پول نامعلومی می‌خواهد، پس صفر می‌ماند و جدا گفته می‌شود.
function _fitReorderToMoney(rows, money) {
  const ranked = _rankReorder(rows);
  const qty = new Map(ranked.map(row => [row.key, 0]));
  let left = Math.max(0, Number(money) || 0);
  for (const target of ['need', 'qty']) for (const row of ranked) {
    if (!(row.price > 0)) continue;
    const have = qty.get(row.key);
    const add = Math.min(row[target] - have, Math.floor(left / row.price));
    if (!(add > 0)) continue;
    qty.set(row.key, have + add);
    left -= add * row.price;
  }
  return { qty, left };
}

async function _showReorderMoney(groups) {
  const panel = document.getElementById('ro-money');
  if (!panel || !_teamCan('dashboard')) return;
  const workspace = window._activeDBKey;
  let loaded = false;
  try { loaded = await _loadCashForecastData(); } catch (e) { console.warn('[TeamPulse] reorder money load failed', e); }
  if (!loaded || !panel.isConnected || workspace !== window._activeDBKey) return;
  const safe = _safePurchaseBudget();
  const pace = _salesPaceMap(_db.packages, _db.purchases, _jalaliDayNum(_formatJalali(..._todayJalali())), _jalaliDayNum);
  const products = new Map((_db.package_types || []).map(pt => [String(pt.id), pt]));
  const input = key => panel.parentElement.querySelector(`[data-ro-key="${key}"]`);
  const rows = groups.flatMap((g, gi) => g.items.map((it, ii) => ({ key: `${gi}-${ii}`, name: it.name, qty: it.qty, stock: it.stock,
    price: Number(it.unit_price) || 0, daily: pace.get(String(it.type_id))?.daily || 0, sale: Number(products.get(String(it.type_id))?.price) || 0 })));
  const ranked = _rankReorder(rows);
  const money = value => `${fmt(value)} ${escapeHtml(_curShort())}`;
  const current = row => _stockParseQty(input(row.key)?.value) || 0;
  const setAll = qtyOf => {
    rows.forEach(row => { const el = input(row.key); if (el) el.value = String(qtyOf(row)); });
    render();
  };
  ranked.forEach((row, i) => {
    const el = panel.parentElement.querySelector(`[data-ro-why="${row.key}"]`);
    if (el) el.textContent = row.daily > 0 ? `اولویت ${fa(i + 1)} · ${_monthlySalesText(row.daily)}` : 'فروش اخیر ندارد؛ آخر از همه';
  });

  function render() {
    const total = Math.round(rows.reduce((sum, row) => sum + current(row) * row.price, 0));
    const unpriced = rows.filter(row => !(row.price > 0));
    const over = total - safe.safe;
    const changed = rows.some(row => current(row) !== row.qty);
    const hopeful = safe.hopeful > safe.safe;
    const button = (mode, text) => `<button type="button" class="chip" data-ro-fit="${mode}">${text}</button>`;
    panel.hidden = false;
    if (!safe.hasAccounts) {
      panel.innerHTML = `<strong>جمع سفارش‌ها: ${money(total)}</strong><p>اگر موجودی بانک و صندوق را در «حساب‌های مالی» ثبت کنی، می‌گویم پول به کدام‌ها می‌رسد.</p>`;
      return;
    }
    panel.className = `cheque-liquidity-panel budget-buy-safe is-${over <= 0 ? 'ok' : total <= safe.hopeful ? 'warn' : 'danger'}`;
    panel.innerHTML = `<strong>${over <= 0 ? `✓ پول این سفارش‌ها هست: جمع ${money(total)}` : `جمع سفارش‌ها ${money(total)} است؛ ${money(over)} بیشتر از پول آزاد`}</strong>
      <p>پول آزاد بعد از تعهدهای ${fa(_SAFE_PURCHASE_DAYS)} روز آینده: ${money(safe.safe)}${hopeful ? ` · اگر دریافتی‌ها برسد: ${money(safe.hopeful)}` : ''}${safe.limitedBy ? ` · محدود به سقف بودجه ${escapeHtml(safe.limitedBy)}` : ''}</p>
      ${over > 0 && !(safe.safe > 0) && !hopeful ? '<p>برای خرید نقدی پول آزادی نیست. از اولویت ۱ شروع کن و در فرم خرید، سررسید پیشنهادی را ببین.</p>' : ''}
      ${unpriced.length ? `<p>${fa(unpriced.length)} کالا قیمت خرید ندارد؛ در جمع نیامده و تعدادش را خودت تعیین کن: ${escapeHtml(unpriced.slice(0, 3).map(row => row.name).join('، '))}${unpriced.length > 3 ? ' و…' : ''}</p>` : ''}
      <div class="cheque-date-options">${over > 0 && safe.safe > 0 ? button('safe', 'اول مهم‌ترین‌ها، با پول آزاد') : ''}${over > 0 && hopeful && total > safe.hopeful ? button('hopeful', 'اول مهم‌ترین‌ها، اگر دریافتی‌ها برسد') : ''}${changed ? button('reset', 'برگرداندن تعداد پیشنهادی') : ''}</div>`;
    panel.querySelectorAll('[data-ro-fit]').forEach(el => { el.onclick = () => {
      if (el.dataset.roFit === 'reset') return setAll(row => row.qty);
      const fit = _fitReorderToMoney(rows, el.dataset.roFit === 'safe' ? safe.safe : safe.hopeful);
      setAll(row => fit.qty.get(row.key));
    }; });
  }
  panel.parentElement.addEventListener('input', event => { if (event.target.matches('[data-ro-key]')) render(); });
  render();
}

function _stockPricesForReorder() {
  const canFinance = typeof _canViewFinanceMargin === 'function' ? _canViewFinanceMargin() : !_teamAccessSession();
  if (!canFinance) return { canFinance, prices: new Map() };
  const prices = typeof _lastPurchasePrices === 'function' ? new Map(_lastPurchasePrices()) : new Map();
  return { canFinance, prices };
}

async function openLowStockReorderModal() {
  try { if (typeof _ensureCompleteBusinessParts === 'function') await _ensureCompleteBusinessParts(['students', 'purchases']); } catch (e) { /* offline */ }
  const { canFinance, prices } = _stockPricesForReorder();
  const wh = typeof warehouseFilterId === 'function' ? (warehouseFilterId() || '') : '';
  const groups = _lowStockReorderGroups(_db.package_types || [], _productSupplierSummaryMap(_db.purchases || [], _db.students || []), prices, wh);
  window._tpReorderGroups = groups;
  window._tpReorderWarehouse = wh;
  if (!groups.length) { showToast('کالای رو به اتمام یا ناموجودی نیست ✓', 'success'); return; }
  const whNote = wh && typeof warehouseName === 'function' ? ` (انبار: ${escapeHtml(warehouseName(wh))})` : '';
  const body = `<div class="reorder-wrap">
    <p class="reorder-intro">تعداد پیشنهادی تا دو برابر نقطه سفارش است${whNote} (بدون نقطه سفارش: ۵ عدد). عددها را عوض کن و برای هر تأمین‌کننده «ساخت خرید» را بزن؛ ذخیره نهایی در فرم خرید با خودت است.</p>
    <div class="cheque-liquidity-panel budget-buy-safe" id="ro-money" hidden aria-live="polite"></div>
    ${groups.map((g, gi) => `<section class="reorder-group">
      <div class="reorder-group-head">
        <strong>${g.supplierId == null ? '❔' : '🏭'} ${escapeHtml(g.supplierName || 'تأمین‌کننده')}</strong>
        <small>${fa(g.items.length)} کالا</small>
        ${_suppliersModuleOn() ? `<button type="button" class="btn btn-primary btn-sm" onclick="_createReorderPurchase(${gi})">+ ساخت خرید برای این تأمین‌کننده</button>` : ''}
      </div>
      <div class="reorder-items">${g.items.map((it, ii) => {
        const pt = (_db.package_types || []).find(t => String(t.id) === String(it.type_id));
        return `<div class="reorder-item">
          <div class="reorder-item-main"><span class="reorder-item-name">${escapeHtml(it.name)}</span>
            <small>${pt ? _stockBadgeHtml(pt) : ''}${it.min ? ` · نقطه سفارش ${fa(it.min)}` : ''}${canFinance && it.unit_price ? ` · آخرین خرید ${fmt(it.unit_price)}` : ''}</small>
            ${canFinance ? `<small data-ro-why="${gi}-${ii}"></small>` : ''}</div>
          <label class="reorder-qty"><span>سفارش</span>
            <input class="form-input" type="text" data-num min="0" step="any" inputmode="decimal" data-ro-group="${gi}" data-ro-item="${ii}" data-ro-key="${gi}-${ii}" value="${it.qty ?? ''}"></label>
        </div>`;
      }).join('')}</div>
    </section>`).join('')}
  </div>`;
  openModal('🛒 سفارش خرید کم‌موجودی‌ها', body, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
  if (canFinance) void _showReorderMoney(groups);
}

function _createReorderPurchase(groupIndex) {
  const group = (window._tpReorderGroups || [])[groupIndex];
  if (!group) return;
  const items = group.items.map((it, ii) => {
    const input = document.querySelector(`[data-ro-group="${groupIndex}"][data-ro-item="${ii}"]`);
    const qty = typeof _stockParseQty === 'function' ? _stockParseQty(input?.value) : Number(input?.value);
    return { type_id: it.type_id, name: it.name, unit: it.unit, qty: Number.isFinite(qty) ? qty : it.qty, unit_price: it.unit_price || '' };
  }).filter(it => it.qty > 0);
  if (!items.length) { showToast('تعداد سفارش همه اقلام صفر است', 'error'); return; }
  const wh = window._tpReorderWarehouse || '';
  return openSupplierPurchaseModal(group.supplierId, null, { items, ...(wh ? { warehouse_id: wh } : {}) });
}

// ── «مشتری خواست، نداشتیم»: ثبت و فهرست ۹۰ روز اخیر ──
const LOST_DEMAND_DAYS = 90;
function _recentLostDemand() {
  const today = _jalaliDayNum(_stockToday());
  return (_db.lost_demand || []).filter(row => row && !row.removed && today - (_jalaliDayNum(row.date_jalali) ?? -Infinity) < LOST_DEMAND_DAYS)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

async function openLostDemandModal(typeId = null) {
  if (!_canLogLostDemand()) return;
  let ready = false;
  try { await _ensureDocumentParts(['package_types']); ready = await _ensureOptionalPart('lost_demand'); } catch (e) { /* پیام پایین */ }
  if (!ready) { showToast('داده‌ها کامل نرسیده است. اینترنت را بررسی کن و دوباره بزن.', 'error'); return; }
  const products = (_db.package_types || []).filter(pt => pt && !pt.archived && _pkgTypeItemKind(pt.item_kind) !== 'service');
  const picked = products.find(pt => String(pt.id) === String(typeId));
  openModal('🙋 مشتری خواست، نداشتیم', `
    <p class="reorder-intro">هر وقت مشتری کالایی خواست و نداشتید یا کم بود، اینجا ثبت کنید. «🎯 خرید با بودجه» این تعداد را کنار فروش حساب می‌کند. روی موجودی و فروش اثری ندارد.</p>
    <div class="lost-demand-form">
      <label class="form-group"><span class="form-label">کالا *</span>
        <input class="form-input" id="ld-name" list="ld-products" maxlength="80" autocomplete="off" placeholder="نام کالا؛ حتی اگر در فهرست نیست" value="${escapeHtml(picked?.label || '')}">
        <datalist id="ld-products">${products.map(pt => `<option value="${escapeHtml(pt.label || '')}"></option>`).join('')}</datalist></label>
      <label class="form-group"><span class="form-label">تعداد</span>
        <input class="form-input" id="ld-qty" type="text" inputmode="decimal" data-num min="0" step="any" value="1"></label>
      <label class="form-group lost-demand-note"><span class="form-label">نام مشتری یا توضیح (اختیاری)</span>
        <input class="form-input" id="ld-note" maxlength="200"></label>
    </div>
    <div id="ld-list">${_lostDemandListHtml()}</div>
  `, [
    { label: 'ثبت', cls: 'btn-primary', action: 'saveLostDemandForm()' },
    { label: 'بستن', cls: 'btn-ghost', action: '_closeLostDemand()' },
  ]);
}

function _lostDemandListHtml() {
  const rows = _recentLostDemand();
  if (!rows.length) return '<div class="empty" style="padding:12px">در ۹۰ روز اخیر چیزی ثبت نشده است.</div>';
  const typeOf = id => (id == null ? null : _resolvePackageType(id));
  const groups = new Map();
  for (const row of rows) {
    const pt = typeOf(row.type_id);
    const key = pt ? 'id:' + pt.id : 'n:' + _serviceMergeKey(row.name);
    if (!groups.has(key)) groups.set(key, { pt, name: pt?.label || row.name, qty: 0, rows: [] });
    const group = groups.get(key);
    group.qty += Number(row.qty) || 0;
    group.rows.push(row);
  }
  return `<h4 class="lost-demand-title">۹۰ روز اخیر</h4>${[...groups.values()].sort((a, b) => b.qty - a.qty).slice(0, 60).map(group => {
    const uLbl = group.pt ? escapeHtml(_stockUnitLabel(group.pt)) : 'عدد';
    return `<details class="budget-buy-skip">
      <summary><b>${escapeHtml(group.name)}</b> · ${fa(_stockQty(group.qty))} ${uLbl} در ${fa(group.rows.length)} بار ${group.pt ? _stockBadgeHtml(group.pt) : '<span class="stock-badge is-low">در فهرست کالا نیست</span>'}</summary>
      ${group.rows.slice(0, 30).map(row => `<div class="budget-buy-skip-row"><span>${fa(row.qty)} ${uLbl}${row.note ? ` · ${escapeHtml(row.note)}` : ''}</span>
        <small>${fa(row.date_jalali)} <button type="button" class="btn btn-ghost btn-sm" aria-label="حذف این ثبت" onclick="removeLostDemand('${escapeHtml(row.id)}')">🗑</button></small></div>`).join('')}</details>`;
  }).join('')}`;
}

function _refreshLostDemandList() {
  const list = document.getElementById('ld-list');
  if (list) list.innerHTML = _lostDemandListHtml();
}

function saveLostDemandForm() {
  const input = document.getElementById('ld-name');
  const name = String(input?.value || '').replace(/\s+/g, ' ').trim();
  const qty = _stockParseQty(document.getElementById('ld-qty')?.value);
  if (!name) { showToast('نام کالا را وارد کن', 'error'); input?.focus(); return; }
  if (!(qty > 0)) { showToast('تعداد معتبر نیست', 'error'); document.getElementById('ld-qty')?.focus(); return; }
  const key = _serviceMergeKey(name);
  const pt = (_db.package_types || []).find(row => !row.archived && _serviceMergeKey(row.label) === key);
  _saveLostDemand({ type_id: pt?.id ?? null, name: pt?.label || name, qty, note: document.getElementById('ld-note')?.value });
  window._tpLostDemandChanged = true;
  input.value = '';
  document.getElementById('ld-qty').value = '1';
  document.getElementById('ld-note').value = '';
  _refreshLostDemandList();
  const uLbl = pt ? _stockUnitLabel(pt) : 'عدد';
  showToast(`${fa(qty)} ${uLbl} «${pt?.label || name}» ثبت شد ✓`, 'success');
}

function removeLostDemand(id) {
  const row = (_db.lost_demand || []).find(item => item.id === id);
  if (!row || !_canLogLostDemand()) return;
  Object.assign(row, { removed: true, updated_at: new Date().toISOString() });
  window._tpLostDemandChanged = true;
  _save(true, { urgent: true });
  _refreshLostDemandList();
}

function _closeLostDemand() {
  closeModal();
  if (window._tpLostDemandChanged && currentPage === 'suppliers') renderPage();
  window._tpLostDemandChanged = false;
}

// ── «تجربه فروش»: دانسته فروشنده درباره یک کالا در یک موقع سال ──
// روی خود کالا: sale_notes: [{ id, when, factor, text }]. factor = چند برابر معمول (۰ یعنی نمی‌رود).
// فقط «خرید با بودجه» از آن استفاده می‌کند. مناسبت‌های قمری با تقویم رسمی ایران (app-todos.js) هر سال جابه‌جا می‌شوند.
const _SALE_NOTE_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const SALE_NOTE_WHEN = {
  nowruz: { label: 'شب عید نوروز (اسفند)', days: 29, solar: (m) => m === 12 },
  nowruz_holiday: { label: 'تعطیلات نوروز', days: 13, solar: (m, d) => m === 1 && d <= 13 },
  school: { label: 'بازگشایی مدارس', days: 27, solar: (m, d) => (m === 6 && d >= 15) || (m === 7 && d <= 10) },
  yalda: { label: 'شب یلدا (۲۰ تا ۳۰ آذر)', days: 11, solar: (m, d) => m === 9 && d >= 20 },
  ramadan: { label: 'رمضان', days: 30, lunar: (m) => m === 9 },
  muharram: { label: 'محرم', days: 30, lunar: (m) => m === 1 },
  safar: { label: 'ماه صفر', days: 30, lunar: (m) => m === 2 },
  spring: { label: 'بهار', days: 93, solar: (m) => m <= 3 },
  summer: { label: 'تابستان', days: 93, solar: (m) => m >= 4 && m <= 6 },
  autumn: { label: 'پاییز', days: 90, solar: (m) => m >= 7 && m <= 9 },
  winter: { label: 'زمستان', days: 89, solar: (m) => m >= 10 },
  ...Object.fromEntries(_SALE_NOTE_MONTHS.map((name, i) => ['m' + (i + 1), { label: name, days: 30, solar: (m) => m === i + 1 }])),
};

function _saleNoteFactorText(factor) {
  if (factor === 0) return 'فروش نمی‌رود';
  if (factor === 1) return 'مثل همیشه';
  if (factor === 0.5) return 'نصف همیشه';
  return `${fa(factor)} برابر همیشه`;
}

// خواندن «شب عید دو برابر می‌رود»، «رمضان نمی‌رود»، «تابستون ۳۰ درصد کمتر». چیزی که معلوم نباشد خالی می‌ماند.
function _parseSaleNote(text) {
  const clean = ' ' + _serviceLabelKey(enDigits(String(text || ''))).replace(/٫/g, '.').replace(/[^\p{L}\p{N}.٪%]+/gu, ' ') + ' ';
  const has = pattern => new RegExp(`(?<=\\s)(?:${pattern})(?=\\s)`, 'u').test(clean);
  const whenRules = [
    ['nowruz_holiday', '(?:تعطیلات|ایام) (?:عید|نوروز)|سیزده ?بدر'],
    ['ramadan', '(?:ماه )?(?:رمضان|رمضون)|ماه مبارک'],
    ['', 'عید (?:فطر|قربان|غدیر)'],
    ['nowruz', '(?:شب|دم|قبل|نزدیک)(?: از)? (?:عید|نوروز)|عید|نوروز'],
    ['muharram', 'محرم|عاشورا|تاسوعا'],
    ['safar', 'ماه صفر'],
    ['yalda', 'یلدا|شب چله'],
    ['school', 'مدرسه|مدرسه ها|مدارس|بازگشایی|اول مهر'],
    ['spring', 'بهار'], ['summer', 'تابستان|تابستون'], ['autumn', 'پاییز'], ['winter', 'زمستان|زمستون'],
    ..._SALE_NOTE_MONTHS.map((name, i) => ['m' + (i + 1), `(?:ماه )?${name}`]),
  ];
  const when = whenRules.find(([, pattern]) => has(pattern))?.[0] || '';
  const words = { یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, ده: 10, بیست: 20, سی: 30, چهل: 40, پنجاه: 50, شصت: 60, هفتاد: 70, هشتاد: 80, نود: 90 };
  const number = `\\d+(?:\\.\\d+)?|${Object.keys(words).join('|')}`;
  const value = word => words[word] ?? Number(word);
  let factor = null;
  const times = clean.match(new RegExp(`\\s(${number})( و نیم)? برابر`, 'u'));
  const percent = clean.match(new RegExp(`\\s(${number}) ?(?:درصد|٪|%) (بیشتر|کمتر|بیش|کم|زیاد|افزایش|کاهش)`, 'u'));
  if (times) factor = value(times[1]) + (times[2] ? 0.5 : 0);
  else if (percent) factor = 1 + (/^(?:ک)/.test(percent[2]) ? -1 : 1) * value(percent[1]) / 100;
  else if (has('نمی (?:رود|ره|رن|روند|فروشد|فروشه|فروشم|فروشیم|خرند|خرن)|نمی(?:رود|ره|فروشد|فروشه|خرند|خرن)|فروش (?:ندارد|نداره|نمی رود)|نفروش')) factor = 0;
  else if (has('نصف|نیم')) factor = 0.5;
  else if (has('خیلی کم|خیلی کمتر')) factor = 0.3;
  else if (has('کم|کمتر|کساد')) factor = 0.5;
  else if (has('خیلی زیاد|خیلی بیشتر')) factor = 2;
  else if (has('بیشتر|زیاد|پرفروش|خوب')) factor = 1.5;
  if (factor != null) factor = Math.min(5, Math.max(0, Math.round(factor * 100) / 100));
  return { when, factor, guessed: factor != null && !times && !percent && factor !== 0 && !has('نصف|نیم') };
}

// تجربه هر روز. اگر چند تجربه روی یک روز بیفتد، دقیق‌ترین (کوتاه‌ترین بازه) ملاک است: «شب عید» پیش از «زمستان».
function _saleNoteResolver() {
  const days = new Map();
  const partsOf = dayNum => {
    if (!days.has(dayNum)) {
      const date = new Date(dayNum * 86400000);
      const [gy, gm, gd] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
      const [jy, jm, jd] = gregorianToJalali(gy, gm, gd);
      const [, hm] = typeof _todoOfficialIranIslamicParts === 'function' ? _todoOfficialIranIslamicParts(jy, gy, gm, gd) : [0, 0];
      days.set(dayNum, { jm, jd, hm });
    }
    return days.get(dayNum);
  };
  return (product, dayNum) => {
    if (!product?.sale_notes?.length) return null;
    const { jm, jd, hm } = partsOf(dayNum);
    let best = null;
    for (const note of product.sale_notes) {
      const rule = SALE_NOTE_WHEN[note?.when];
      if (!rule || !Number.isFinite(Number(note.factor)) || !(rule.lunar ? rule.lunar(hm) : rule.solar(jm, jd))) continue;
      if (!best || rule.days < best.span) best = { span: rule.days, factor: Number(note.factor), lunar: !!rule.lunar, label: `${rule.label}: ${_saleNoteFactorText(Number(note.factor))}` };
    }
    return best;
  };
}

function _saleNoteNextDates(when) {
  const rule = SALE_NOTE_WHEN[when];
  if (!rule) return '';
  const resolve = _saleNoteResolver();
  const probe = { sale_notes: [{ when, factor: 1 }] };
  const today = _jalaliDayNum(_stockToday());
  let start = null;
  for (let day = today; day < today + 400; day++) {
    const on = !!resolve(probe, day);
    if (on && start == null) start = day;
    if (!on && start != null) {
      const text = n => { const d = new Date(n * 86400000); return fa(_formatJalali(...gregorianToJalali(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()))); };
      return start === today ? `الان در همین روزهاییم، تا ${text(day - 1)}` : `نوبت بعدی: ${text(start)} تا ${text(day - 1)}`;
    }
  }
  return '';
}

async function openSaleNotes(typeId) {
  if (_teamAccessSession()) return;
  try { await _tpEnsureChunk('app-todos.js'); } catch (e) { showToast('این بخش بارگذاری نشد. اینترنت را بررسی کن.', 'error'); return; }
  const pt = (_db.package_types || []).find(row => String(row.id) === String(typeId));
  if (!pt) return;
  const group = (_db.package_types || []).filter(row => row.category && row.category === pt.category && !row.archived && _pkgTypeItemKind(row.item_kind) !== 'service');
  openModal('💡 تجربه فروش', `
    <p class="reorder-intro">چیزی را که خودت از فروش «${escapeHtml(pt.label)}» می‌دانی بنویس یا بگو. «🎯 خرید با بودجه» آن را در همان روزها حساب می‌کند.</p>
    <div id="sn-list">${_saleNotesListHtml(pt)}</div>
    <div class="form-group"><label class="form-label" for="sn-text">تجربه تازه</label>
      <div class="tp-voice-field"><textarea class="form-textarea" id="sn-text" data-voice rows="2" maxlength="200" placeholder="مثلاً: شب عید دو برابر می‌رود · رمضان نمی‌رود · تابستان ۳۰ درصد کمتر" oninput="_onSaleNoteText()"></textarea></div></div>
    <div class="lost-demand-form sale-note-form">
      <label class="form-group"><span class="form-label">چه موقع؟</span>
        <select class="form-select" id="sn-when" onchange="_onSaleNoteFields()"><option value="">انتخاب کن</option>${Object.entries(SALE_NOTE_WHEN).map(([key, rule]) => `<option value="${key}">${escapeHtml(rule.label)}</option>`).join('')}</select></label>
      <label class="form-group"><span class="form-label">چند برابر؟</span>
        <input class="form-input" id="sn-factor" type="text" inputmode="decimal" data-num min="0" max="5" step="any" placeholder="۲" oninput="_onSaleNoteFields()"></label>
    </div>
    <p class="reorder-intro" id="sn-preview" role="status">۰ یعنی نمی‌رود، ۰٫۵ یعنی نصف همیشه، ۲ یعنی دو برابر.</p>
    ${group.length > 1 ? `<label class="sale-note-group"><input type="checkbox" id="sn-group"> برای همه ${fa(group.length)} کالای دسته «${escapeHtml(pt.category)}» ثبت شود</label>` : ''}
  `, [
    { label: 'ثبت تجربه', cls: 'btn-primary', action: `saveSaleNote(${Number(pt.id)})` },
    { label: 'بستن', cls: 'btn-ghost', action: '_closeSaleNotes()' },
  ]);
}

function _saleNotesListHtml(pt) {
  return (pt.sale_notes || []).map(note => `<div class="budget-buy-skip-row"><span><b>${escapeHtml(SALE_NOTE_WHEN[note.when]?.label || '')}</b> · ${_saleNoteFactorText(Number(note.factor))}${note.text ? ` <small>«${escapeHtml(note.text)}»</small>` : ''}</span>
    <small>${_saleNoteNextDates(note.when)} <button type="button" class="btn btn-ghost btn-sm" aria-label="حذف این تجربه" onclick="removeSaleNote(${Number(pt.id)}, '${escapeHtml(note.id)}')">🗑</button></small></div>`).join('');
}

function _onSaleNoteText() {
  const parsed = _parseSaleNote(document.getElementById('sn-text')?.value);
  if (parsed.when) document.getElementById('sn-when').value = parsed.when;
  if (parsed.factor != null) document.getElementById('sn-factor').value = String(parsed.factor);
  _onSaleNoteFields(parsed.guessed);
}

function _readSaleNoteFields() {
  const when = document.getElementById('sn-when')?.value || '';
  const factor = _stockParseQty(document.getElementById('sn-factor')?.value);
  return { when, factor: factor >= 0 && factor <= 5 ? Math.round(factor * 100) / 100 : null };
}

function _onSaleNoteFields(guessed = false) {
  const box = document.getElementById('sn-preview');
  if (!box) return;
  const { when, factor } = _readSaleNoteFields();
  if (!when && factor == null) { box.textContent = '۰ یعنی نمی‌رود، ۰٫۵ یعنی نصف همیشه، ۲ یعنی دو برابر.'; return; }
  box.textContent = [when ? SALE_NOTE_WHEN[when].label : 'موقعش را انتخاب کن', factor == null ? 'بنویس چند برابر (۰ تا ۵)' : _saleNoteFactorText(factor),
    when ? _saleNoteNextDates(when) : '', guessed === true ? 'عدد را حدس زدم؛ اگر دقیق‌تر می‌دانی عوضش کن' : ''].filter(Boolean).join(' · ');
}

function _storeSaleNotes(pt, notes) {
  if (notes.length) pt.sale_notes = notes;
  else delete pt.sale_notes;
  pt.updated_at = new Date().toISOString();
}

function saveSaleNote(typeId) {
  if (_teamAccessSession()) return;
  const pt = (_db.package_types || []).find(row => String(row.id) === String(typeId));
  const { when, factor } = _readSaleNoteFields();
  if (!pt) return;
  if (!when) { showToast('بگو چه موقع از سال', 'error'); return; }
  if (factor == null) { showToast('بنویس چند برابر همیشه (۰ تا ۵)', 'error'); return; }
  const text = String(document.getElementById('sn-text')?.value || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const all = !!document.getElementById('sn-group')?.checked;
  const targets = all ? (_db.package_types || []).filter(row => row.category === pt.category && !row.archived && _pkgTypeItemKind(row.item_kind) !== 'service') : [pt];
  const id = 'sn' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  // برای هر موقع یک تجربه می‌ماند؛ ثبت تازه جای قبلی را می‌گیرد.
  targets.forEach(row => _storeSaleNotes(row, [...(row.sale_notes || []).filter(note => note.when !== when), { id, when, factor, text }]));
  _save(true, { urgent: true });
  window._tpSaleNotesChanged = true;
  document.getElementById('sn-text').value = '';
  document.getElementById('sn-when').value = '';
  document.getElementById('sn-factor').value = '';
  if (all) document.getElementById('sn-group').checked = false;
  document.getElementById('sn-list').innerHTML = _saleNotesListHtml(pt);
  _onSaleNoteFields();
  showToast(all ? `برای ${fa(targets.length)} کالا ثبت شد ✓` : 'تجربه ثبت شد ✓', 'success');
}

function removeSaleNote(typeId, noteId) {
  const pt = (_db.package_types || []).find(row => String(row.id) === String(typeId));
  if (!pt || _teamAccessSession()) return;
  _storeSaleNotes(pt, (pt.sale_notes || []).filter(note => note.id !== noteId));
  _save(true, { urgent: true });
  window._tpSaleNotesChanged = true;
  document.getElementById('sn-list').innerHTML = _saleNotesListHtml(pt);
}

function _closeSaleNotes() {
  closeModal();
  if (window._tpSaleNotesChanged && currentPage === 'suppliers') renderPage();
  window._tpSaleNotesChanged = false;
}

// ── خرید با بودجه: پیشنهاد کالا و تعداد از یک تأمین‌کننده تا سقف مبلغ ──
// فقط پیشنهاد است و چیزی ذخیره نمی‌کند؛ عددها از planBudgetPurchase (app-allocations.js).
function _canBudgetPurchase() {
  return _suppliersModuleOn() && _suppliersSeeMoney() && (typeof _canViewFinanceMargin !== 'function' || _canViewFinanceMargin())
    && typeof planBudgetPurchase === 'function';
}

const _BUDGET_PURCHASE_PARTS = ['students', 'purchases', 'packages'];
function _budgetPurchaseReady() {
  return _BUDGET_PURCHASE_PARTS.every(_sbUser ? _businessPartCompleteAndFresh : _tpPartLoaded) && _tpPartLoaded('package_types');
}

function openBudgetPurchaseModal(supplierId) {
  if (!_canBudgetPurchase()) return;
  const supplier = (_db.students || []).find(s => String(s.id) === String(supplierId));
  if (!supplier) return;
  window._tpBudgetPlan = null;
  openModal('🎯 خرید با بودجه', `<div class="budget-buy">
    <p class="reorder-intro">بگو تا چه مبلغی می‌خواهی از «${escapeHtml(_supplierDisplayName(supplier))}» بخری. از کالاهایی که قبلاً از او خریده‌ای، بر اساس فروش ۹۰ روز اخیر، موجودی و سود پیشنهاد می‌دهم.</p>
    <div class="budget-buy-form">
      <label class="form-group"><span class="form-label">حداکثر مبلغ خرید (${escapeHtml(_mainCurrency())})</span>
        <input class="form-input amount-input" id="bb-budget" type="text" inputmode="numeric" data-num placeholder="مثلاً ۵۰٬۰۰۰٬۰۰۰" onkeydown="if(event.key==='Enter'){event.preventDefault();runBudgetPurchase(${Number(supplier.id)})}"></label>
      <label class="form-group"><span class="form-label">برای فروش چند روز؟</span>
        <select class="form-select" id="bb-days">${[15, 30, 45, 60, 90].map(d => `<option value="${d}"${d === 30 ? ' selected' : ''}>${fa(d)} روز</option>`).join('')}</select></label>
      <button type="button" class="btn btn-primary" id="bb-run" onclick="runBudgetPurchase(${Number(supplier.id)})">پیشنهاد بده</button>
    </div>
    <div class="cheque-liquidity-panel budget-buy-safe" id="bb-safe" hidden aria-live="polite"></div>
    <div id="bb-result" role="status"></div>
  </div>`, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
  void _showSafePurchaseBudget();
}

// سقف پیشنهادی خرید، تا بودجه خرید از پول چک‌ها و بدهی‌های نزدیک برداشته نشود. مبلغ نهایی با کاربر است.
async function _showSafePurchaseBudget() {
  const panel = document.getElementById('bb-safe');
  const input = document.getElementById('bb-budget');
  if (!panel || !input || !_teamCan('dashboard')) return;
  const workspace = window._activeDBKey;
  let loaded = false;
  try { loaded = await _loadCashForecastData(); } catch (e) { console.warn('[TeamPulse] safe budget load failed', e); }
  if (!loaded || !panel.isConnected || workspace !== window._activeDBKey) return;
  const s = _safePurchaseBudget();
  const money = value => `${fmt(value)} ${escapeHtml(_curShort())}`;
  const render = () => {
    const typed = _stockParseQty(input.value) || 0;
    const chip = (value, label) => `<button type="button" class="chip" data-bb-safe="${value}">${label}: ${money(value)}</button>`;
    const hopeful = s.hopeful > s.safe;
    const over = typed > s.safe ? typed > s.hopeful ? 'danger' : 'warn' : '';
    panel.hidden = false;
    if (!s.hasAccounts) {
      panel.innerHTML = '<p>اگر موجودی بانک و صندوق را در «حساب‌های مالی» ثبت کنی، می‌گویم با تعهدهای پیش رو تا چه مبلغی می‌توانی خرید کنی.</p>';
      return;
    }
    panel.className = `cheque-liquidity-panel budget-buy-safe is-${over || (s.safe ? 'ok' : 'warn')}`;
    panel.innerHTML = `<strong>${s.safe ? `با تعهدهای ${fa(_SAFE_PURCHASE_DAYS)} روز آینده، تا ${money(s.safe)} می‌توانی نقد خرید کنی`
        : s.missing ? `موجودی برای تعهدهای ${fa(_SAFE_PURCHASE_DAYS)} روز آینده ${money(s.missing)} کم است` : 'فعلاً پول آزادی برای خرید نقدی نیست'}</strong>
      <p>موجودی ${money(s.cash)} · تعهد ${money(s.committed)}${s.limitedBy ? ` · محدود به سقف بودجه ${escapeHtml(s.limitedBy)}` : ''}</p>
      ${s.safe || hopeful ? `<div class="cheque-date-options">${s.safe ? chip(s.safe, 'مبلغ امن') : ''}${hopeful ? chip(s.hopeful, 'اگر دریافتی‌ها برسد') : ''}</div>` : ''}
      ${over ? `<p>مبلغی که نوشته‌ای ${money(typed - s.safe)} بیشتر از مبلغ امن است${over === 'warn' ? '؛ به رسیدن دریافتی‌ها وابسته می‌شود' : ''}. برای خرید نسیه، فرم خرید سررسید مناسب را پیشنهاد می‌دهد.</p>` : ''}`;
    panel.querySelectorAll('[data-bb-safe]').forEach(button => { button.onclick = () => {
      input.value = button.dataset.bbSafe;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    }; });
  };
  input.addEventListener('input', render);
  render();
}

async function runBudgetPurchase(supplierId) {
  const box = document.getElementById('bb-result');
  const button = document.getElementById('bb-run');
  if (!box || button?.disabled) return;
  const budget = _stockParseQty(document.getElementById('bb-budget')?.value);
  if (!(budget > 0)) { showToast('مبلغ خرید را وارد کن', 'error'); document.getElementById('bb-budget')?.focus(); return; }
  const coverDays = Number(document.getElementById('bb-days')?.value) || 30;
  const workspace = window._activeDBKey;
  if (!_budgetPurchaseReady()) {
    button.disabled = true;
    box.innerHTML = '<p class="reorder-intro">در حال جمع‌کردن خریدها و فروش‌ها…</p>';
    try {
      await _ensureDocumentParts(['package_types', 'stock_moves']);
      await _ensureCompleteBusinessParts(_BUDGET_PURCHASE_PARTS);
    } catch (e) { /* پیام پایین */ }
    button.disabled = false;
    if (!box.isConnected || workspace !== window._activeDBKey) return;
    // با فروش ناقص، پیشنهاد کمتر از نیاز واقعی می‌شود؛ پس عددی نشان داده نمی‌شود.
    if (!_budgetPurchaseReady()) { box.innerHTML = '<div class="empty">همه خریدها و فروش‌ها هنوز نرسیده است. اینترنت را بررسی کن و دوباره بزن.</div>'; return; }
  }
  button.disabled = true;
  const historyReady = await _ensureSalesHistory() && await _ensureOptionalPart('lost_demand');
  button.disabled = false;
  if (!box.isConnected || workspace !== window._activeDBKey) return;
  const hasNotes = (_db.package_types || []).some(pt => pt?.sale_notes?.length);
  if (hasNotes) {
    // تقویم قمری در همین فایل است؛ بدون آن «رمضان نمی‌رود» بی‌صدا نادیده می‌ماند.
    try { await _tpEnsureChunk('app-todos.js'); } catch (e) { box.innerHTML = '<div class="empty">تقویم بارگذاری نشد. اینترنت را بررسی کن و دوباره بزن.</div>'; return; }
    if (!box.isConnected || workspace !== window._activeDBKey) return;
  }
  if (!historyReady) { box.innerHTML = '<div class="empty">فروش سال گذشته و درخواست مشتری‌ها هنوز نرسیده است. اینترنت را بررسی کن و دوباره بزن.</div>'; return; }
  const plan = planBudgetPurchase({
    supplierId, budget, coverDays,
    products: _db.package_types || [], purchases: _db.purchases || [], packages: _db.packages || [], salesHistory: _db.sales_history || [],
    lostDemand: _db.lost_demand || [], saleNoteFn: hasNotes ? _saleNoteResolver() : null,
    todayDayNum: _jalaliDayNum(_formatJalali(..._todayJalali())), mainCurrency: _mainCurrency(), jalaliDayNumFn: _jalaliDayNum,
    resolveProductIdFn: row => { const pt = _resolvePackageType(row?.type_id); return pt ? String(pt.id) : ''; },
  });
  window._tpBudgetPlan = { ...plan, supplierId };
  box.innerHTML = _budgetPlanHtml(plan);
  _recalcBudgetPlan();
}

function _budgetPlanHtml(plan) {
  const typeOf = id => (_db.package_types || []).find(t => String(t.id) === String(id));
  const unitOf = it => escapeHtml(_stockUnitLabel(typeOf(it.type_id)));
  const num = n => fa(n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);
  if (!plan.supplierProducts) {
    return '<div class="empty">هنوز خریدی با کالای مشخص از این تأمین‌کننده ثبت نشده. بعد از اولین خرید، پیشنهاد می‌دهم.</div>';
  }
  const confidence = { high: ['is-ok', 'اطمینان زیاد'], medium: ['is-low', 'اطمینان متوسط'], low: ['is-out', 'اطمینان کم'] };
  const times = n => fa(Math.round(n * 10) / 10);
  const why = it => [
    it.seasonStarts ? `این روزها فروش ندارد، ولی پارسال در همین ${fa(plan.coverDays)} روز ${fa(it.lastYearQty)} ${unitOf(it)} فروش رفت`
      : it.monthly > 0 ? `ماهی ${num(it.monthly)} ${unitOf(it)} فروش`
        : it.unmetQty > 0 ? 'فروش اخیر ندارد' : `فروش اخیر ندارد؛ فقط تا نقطه سفارش (${fa(it.minStock)})`,
    it.unmetQty > 0 ? `${fa(it.unmetQty)} ${unitOf(it)} خواستند و نبود` : '',
    ...it.notes.map(note => `💡 ${escapeHtml(note.label)}${note.days < plan.coverDays ? ` (${fa(note.days)} روز از این ${fa(plan.coverDays)} روز)` : ''}`),
    it.stock == null ? 'موجودی نامعلوم (پیگیری خاموش است)' : `موجودی ${fa(it.stock)}`,
    it.marginPct == null ? '' : `سود روی خرید ${fa(Math.round(it.marginPct))}٪`,
    !it.seasonStarts && it.monthly > 0 && it.seasonFrom && Math.abs(it.season - 1) >= 0.1
      ? `پارسال این موقع فروش ${it.seasonFrom === 'category' ? 'این دسته ' : ''}${times(it.season)} برابر شد` : '',
    it.qty < it.need ? `لازم ${fa(it.need)}؛ بودجه به همه‌اش نرسید` : '',
  ].filter(Boolean).join(' · ');
  const rows = plan.items.map((it, i) => `<div class="reorder-item">
      <div class="reorder-item-main"><span class="reorder-item-name">${escapeHtml(it.name)}</span>
        <small>${why(it)}</small>
        <small><span class="stock-badge ${confidence[it.confidence][0]}">${confidence[it.confidence][1]}</span> هر ${unitOf(it)} ${fmt(it.price)} · <b data-bb-amount="${i}"></b></small></div>
      <label class="reorder-qty"><span>تعداد</span>
        <input class="form-input" type="text" data-num min="0" step="any" inputmode="decimal" data-bb-item="${i}" value="${it.qty}" oninput="_recalcBudgetPlan()" aria-label="تعداد ${escapeHtml(it.name)}"></label>
    </div>`).join('');
  const reasons = {
    over_budget: ['بودجه نرسید', it => `لازم ${fa(it.need)} · هر ${unitOf(it)} ${fmt(it.price)}`],
    no_price: ['قیمت خرید ندارد', it => `لازم ${fa(it.need)}؛ دستی در فرم خرید اضافه کن`],
    no_recent_sale: ['فعلاً نخر', it => (it.neverSold ? `هنوز فروش نرفته · ${fa(it.idleDays)} روز از خرید گذشته` : `${fa(it.idleDays)} روز فروش نداشته`)],
    note_none: ['فعلاً نخر', it => `به گفته خودت در این روزها فروش نمی‌رود (${it.notes.map(note => escapeHtml(note.label)).join('، ')})`],
    note_no_base: ['خودت تصمیم بگیر', it => `${it.notes.map(note => escapeHtml(note.label)).join('، ')}؛ ولی فروشی ثبت نیست که تعداد را حساب کنم`],
    no_profit: ['فعلاً نخر', () => 'قیمت فروش از قیمت خرید بیشتر نیست'],
    too_new: ['هنوز معلوم نیست', () => 'تازه خریده شده و هنوز فروشی ندارد'],
    enough: ['موجودی کافی', it => `برای حدود ${fa(it.daysLeft)} روز`],
  };
  const order = Object.keys(reasons);
  const skipped = plan.skipped.slice().sort((a, b) => order.indexOf(a.reason) - order.indexOf(b.reason));
  const skippedHtml = skipped.length ? `<details class="budget-buy-skip"${plan.items.length ? '' : ' open'}><summary>چه چیزهایی پیشنهاد نشد (${fa(skipped.length)})</summary>
      ${skipped.map(it => `<div class="budget-buy-skip-row"><span>${escapeHtml(it.name)}</span><small><b>${reasons[it.reason][0]}:</b> ${reasons[it.reason][1](it)}</small></div>`).join('')}</details>` : '';
  if (!plan.items.length) {
    const short = plan.skipped.some(it => it.reason === 'over_budget');
    return `<div class="empty">${short ? 'این مبلغ به خرید حتی یک عدد از کالاهای لازم نمی‌رسد.' : `برای ${fa(plan.coverDays)} روز آینده خریدی از این تأمین‌کننده لازم نیست.`}</div>${skippedHtml}`;
  }
  return `<section class="reorder-group"><div class="reorder-items">${rows}</div></section>
    <p class="budget-buy-total" id="bb-total"></p>
    ${plan.needTotal > plan.budget ? `<p class="reorder-intro" id="bb-left-note">برای ${fa(plan.coverDays)} روز کامل، حدود ${fmt(plan.needTotal)} لازم است. اول نیاز روزهای نزدیک‌تر همه کالاها پر شد.</p>`
      : plan.left > 0 ? `<p class="reorder-intro" id="bb-left-note">با این مقدار، ${fa(plan.coverDays)} روز پوشش داده می‌شود. لازم نیست بقیه بودجه خرج شود؛ برای خرید بیشتر، روزها را زیاد کن.</p>` : ''}
    <button type="button" class="btn btn-primary budget-buy-create" onclick="createBudgetPurchase()">+ ساخت خرید با این اقلام</button>
    ${skippedHtml}
    ${_budgetSeasonNoteHtml(plan)}`;
}

function _budgetSeasonNoteHtml(plan) {
  const importButton = _teamAccessSession() ? '' : ' <button type="button" class="btn btn-ghost btn-sm" onclick="openSalesHistoryFromBudget()">📥 ورود فروش سال گذشته از اکسل</button>';
  return `<p class="reorder-intro">${plan.seasonReady ? 'اثر فصل از فروش سال گذشته حساب شده است.' : `اثر فصل حساب نشده، چون فروش همین روزها در سال گذشته ثبت نیست.${importButton}`}
    برای مناسبت‌ها و چیزهایی که خودت می‌دانی (رمضان، شب عید)، در «کالا و خدمات» روی کالا «💡 تجربه فروش» را بزن. تقاضای بی‌جواب فقط وقتی حساب می‌شود که «🙋 نداشتیم» را زده باشید. قیمت‌ها آخرین قیمت خرید است.</p>`;
}

async function openSalesHistoryFromBudget() {
  try { await _tpEnsureChunk('app-finance.js'); } catch (e) { showToast('این بخش بارگذاری نشد. اینترنت را بررسی کن.', 'error'); return; }
  return openSalesHistoryImport();
}

function _budgetPlanItems() {
  return (window._tpBudgetPlan?.items || []).map((it, i) => {
    const qty = _stockParseQty(document.querySelector(`[data-bb-item="${i}"]`)?.value);
    return { ...it, qty: qty > 0 ? qty : 0 };
  });
}

function _recalcBudgetPlan() {
  const plan = window._tpBudgetPlan;
  const totalEl = document.getElementById('bb-total');
  if (!plan || !totalEl) return;
  let total = 0;
  _budgetPlanItems().forEach((it, i) => {
    const amount = Math.round(it.qty * it.price);
    total += amount;
    const el = document.querySelector(`[data-bb-amount="${i}"]`);
    if (el) el.textContent = `جمع ${fmt(amount)}`;
  });
  const diff = plan.budget - total;
  totalEl.classList.toggle('is-over', diff < 0);
  totalEl.textContent = `جمع: ${fmt(total)} از ${fmt(plan.budget)} ${_mainCurrency()}${diff > 0 ? ` · ${fmt(diff)} می‌ماند` : diff < 0 ? ` · ${fmt(-diff)} بیشتر از بودجه` : ''}`;
  const leftNote = document.getElementById('bb-left-note');
  if (leftNote) leftNote.hidden = diff < 0;
}

function createBudgetPurchase() {
  const plan = window._tpBudgetPlan;
  if (!plan) return;
  const items = _budgetPlanItems().filter(it => it.qty > 0)
    .map(it => ({ type_id: it.type_id, name: it.name, unit: it.unit, qty: it.qty, unit_price: it.price }));
  if (!items.length) { showToast('تعداد همه اقلام صفر است', 'error'); return; }
  return openSupplierPurchaseModal(plan.supplierId, null, { items });
}

function openBulkStocktakeModal() {
  const tracked = (_db.package_types || []).filter(pt => pt && pt.track_stock === true)
    .sort((a, b) => String(a.label || '').localeCompare(String(b.label || ''), 'fa'));
  if (!tracked.length) { showToast('هنوز کالایی تحت پیگیری موجودی نیست', 'error'); return; }
  const initialWh = typeof warehouseFilterId === 'function' ? (warehouseFilterId() || '') : '';
  const draft = _loadStocktakeDraft(initialWh) || { warehouse_id: initialWh, blind: false, scanPlusOne: false, note: '', entries: {} };
  const canCommit = typeof _stockWritable !== 'function' || _stockWritable();
  _stSession = {
    warehouse_id: initialWh,
    blind: !!draft.blind,
    scanPlusOne: !!draft.scanPlusOne,
    note: String(draft.note || ''),
    entries: { ...(draft.entries || {}) },
    filterStatus: 'all',
    filterCat: '',
    filterSup: '',
    search: '',
    step: 'count',
    reviewPlan: null,
    canCommit,
  };
  const cats = [...new Set(tracked.map(pt => String(pt.category || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fa'));
  const supIds = [...new Set(tracked.map(pt => pt.supplier_id).filter(v => v != null && v !== '').map(String))];
  const supMap = new Map((_db.students || []).map(s => [String(s.id), _supplierDisplayName(s)]));
  const supOpts = supIds.map(id => [id, supMap.get(id) || '']).filter(([, name]) => name).sort((a, b) => a[1].localeCompare(b[1], 'fa'));

  const body = `<div class="stocktake-wrap${_stSession.blind ? ' is-blind' : ''}" id="stocktake-wrap">
    <div id="stocktake-step-count">
      <div class="st-top-controls">
        ${typeof warehouseField === 'function' ? warehouseField('stocktake', initialWh, '_onStocktakeWarehouseChange()') : ''}
        ${cats.length ? `<select class="form-select st-filter-sel" id="st-cat-filter" aria-label="فیلتر دسته" onchange="_onStocktakeFilterChange()">
          <option value="">همه دسته‌ها</option>
          ${cats.map(c => `<option value="${escapeHtml(c)}">📁 ${escapeHtml(c)}</option>`).join('')}
        </select>` : ''}
        ${supOpts.length ? `<select class="form-select st-filter-sel" id="st-sup-filter" aria-label="فیلتر تأمین‌کننده" onchange="_onStocktakeFilterChange()">
          <option value="">همه برندها / تأمین‌کنندگان</option>
          ${supOpts.map(([id, name]) => `<option value="${escapeHtml(id)}">🏭 ${escapeHtml(name)}</option>`).join('')}
        </select>` : ''}
      </div>
      <div class="st-mode-bar">
        <label class="st-toggle-chk"><input type="checkbox" id="st-blind-toggle"${_stSession.blind ? ' checked' : ''} onchange="_onStocktakeBlindToggle(this.checked)"><span>🙈 شمارش کور (مخفی کردن موجودی سیستم)</span></label>
        <label class="st-toggle-chk"><input type="checkbox" id="st-scan-plus-toggle"${_stSession.scanPlusOne ? ' checked' : ''} onchange="_onStocktakeScanPlusToggle(this.checked)"><span>⚡ اسکن بارکد = +۱ خودکار</span></label>
      </div>
      <div class="st-progress-bar-wrap">
        <div class="st-progress-head">
          <span id="st-progress-text">۰ از ${fa(tracked.length)} کالا شمرده شده</span>
          <button type="button" class="btn btn-ghost btn-sm st-clear-draft-btn" id="st-clear-draft-btn" onclick="_clearBulkStocktakeDraftUI()" hidden>🗑 پاک‌کردن پیش‌نویس</button>
        </div>
        <div class="st-progress-track"><span id="st-progress-fill" style="inline-size:0%"></span></div>
      </div>
      <div class="chip-bar st-status-chips" id="st-status-chips">
        <button type="button" class="chip active" data-st-status="all" onclick="_setStocktakeStatusFilter('all')">همه</button>
        <button type="button" class="chip" data-st-status="uncounted" onclick="_setStocktakeStatusFilter('uncounted')">شمارش‌نشده</button>
        <button type="button" class="chip" data-st-status="counted" onclick="_setStocktakeStatusFilter('counted')">شمارش‌شده</button>
        <button type="button" class="chip st-diff-chip" data-st-status="diff" onclick="_setStocktakeStatusFilter('diff')">دارای اختلاف</button>
      </div>
      <div class="stocktake-find">
        <input class="form-input stocktake-search" id="stocktake-search" placeholder="جستجوی نام، کد یا بارکد…" oninput="_filterBulkStocktake(this.value)" onkeydown="_onStocktakeSearchKey(event)">
        <button type="button" class="btn btn-ghost tp-scan-btn" onclick="scanStocktakeBarcode()" title="اسکن بارکد" aria-label="اسکن بارکد">📷</button>
        <button type="button" class="btn btn-ghost tp-scan-btn" id="st-voice-btn" onclick="_stocktakeVoiceStart()" title="شمارش با صدا (مثلاً: مته ۸، ۳۵ عدد)" aria-label="شمارش با صدا">🎙</button>
      </div>
      <div class="stocktake-list" id="stocktake-list">${tracked.map(pt => {
        const ent = _stSession.entries[String(pt.id)];
        const val = ent && ent.qty != null ? String(ent.qty) : '';
        return `<div class="stocktake-row" data-st-row="${pt.id}" data-st-cat="${escapeHtml(String(pt.category || '').trim())}" data-st-sup="${escapeHtml(String(pt.supplier_id ?? ''))}" data-st-key="${escapeHtml(`${pt.label || ''} ${pt.sku || ''} ${pt.barcode || ''}`.toLowerCase())}">
          <div class="stocktake-name"><strong>${escapeHtml(pt.label)}</strong><small>سیستم: ${fa(_stockQty(pt.stock_qty))} ${escapeHtml(_stockUnitLabel(pt))}</small></div>
          <div class="st-input-group">
            <input class="form-input stocktake-input" type="text" data-num step="any" min="0" inputmode="decimal" data-st-id="${pt.id}" data-st-before="${_stockQty(pt.stock_qty)}" value="${escapeHtml(val)}" placeholder="شمارش" aria-label="شمارش واقعی ${escapeHtml(pt.label)}" oninput="_onBulkStocktakeInput(this)">
            <button type="button" class="btn btn-ghost btn-sm st-add-btn" onclick="_stocktakeAddQty(${pt.id})" title="افزودن به شمارش (مثلاً +۱۲ یا 3*24)" aria-label="افزودن به شمارش">+</button>
          </div>
          <span class="stocktake-diff" data-st-diff="${pt.id}"></span>
        </div>`;
      }).join('')}</div>
      <input class="form-input" id="stocktake-note" maxlength="200" value="${escapeHtml(_stSession.note)}" placeholder="یادداشت (اختیاری) — مثلاً: انبارگردانی قفسه ابزار برقی" oninput="_onStocktakeNoteInput(this.value)">
      <p class="stocktake-summary" id="stocktake-summary" role="status">هنوز عددی وارد نشده</p>
    </div>
    <div id="stocktake-step-review" hidden></div>
  </div>`;
  openModal('📋 انبارگردانی حرفه‌ای', body, [
    { label: canCommit ? 'بررسی مغایرت‌ها و ثبت ←' : 'ذخیره پیش‌نویس برای مدیر', cls: 'btn-primary', action: canCommit ? '_stocktakeOpenReview()' : '_stocktakeSaveDraftOnly()' },
    { label: 'بستن (با حفظ پیش‌نویس)', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  if (typeof refreshWarehouseCount === 'function') refreshWarehouseCount();
  _syncStocktakeProgressUI();
}

function _onStocktakeWarehouseChange() {
  if (!_stSession) return;
  const wh = document.getElementById('stocktake-warehouse')?.value || '';
  _stSession.warehouse_id = wh;
  const draft = _loadStocktakeDraft(wh);
  _stSession.entries = draft?.entries ? { ...draft.entries } : {};
  document.querySelectorAll('#stocktake-list .stocktake-input').forEach(input => {
    const ent = _stSession.entries[String(input.dataset.stId)];
    input.value = ent && ent.qty != null ? String(ent.qty) : '';
  });
  if (typeof refreshWarehouseCount === 'function') refreshWarehouseCount();
  _syncStocktakeProgressUI();
}

function _onStocktakeBlindToggle(on) {
  if (!_stSession) return;
  _stSession.blind = !!on;
  document.getElementById('stocktake-wrap')?.classList.toggle('is-blind', _stSession.blind);
  if (_stSession.blind && _stSession.filterStatus === 'diff') _setStocktakeStatusFilter('all');
  _saveStocktakeDraft(_stSession.warehouse_id, _stSession);
  _syncStocktakeProgressUI();
}

function _onStocktakeScanPlusToggle(on) {
  if (!_stSession) return;
  _stSession.scanPlusOne = !!on;
  _saveStocktakeDraft(_stSession.warehouse_id, _stSession);
}

function _onStocktakeNoteInput(val) {
  if (!_stSession) return;
  _stSession.note = String(val || '');
  _saveStocktakeDraft(_stSession.warehouse_id, _stSession);
}

function _onStocktakeFilterChange() {
  if (!_stSession) return;
  _stSession.filterCat = document.getElementById('st-cat-filter')?.value || '';
  _stSession.filterSup = document.getElementById('st-sup-filter')?.value || '';
  _filterBulkStocktake(document.getElementById('stocktake-search')?.value || '');
}

function _setStocktakeStatusFilter(status) {
  if (!_stSession) return;
  _stSession.filterStatus = status || 'all';
  document.querySelectorAll('#st-status-chips .chip').forEach(b => b.classList.toggle('active', b.dataset.stStatus === _stSession.filterStatus));
  _filterBulkStocktake(document.getElementById('stocktake-search')?.value || '');
}

function _filterBulkStocktake(q) {
  const key = String(q || '').trim().toLowerCase();
  const code = _normalizeCatalogBarcode(key);
  const cat = _stSession?.filterCat || '';
  const sup = _stSession?.filterSup || '';
  const st = _stSession?.filterStatus || 'all';
  document.querySelectorAll('#stocktake-list .stocktake-row').forEach(row => {
    const hay = String(row.dataset.stKey || '');
    const matchQ = !key || hay.includes(key) || (code.length >= 3 && hay.includes(code));
    const matchCat = !cat || row.dataset.stCat === cat;
    const matchSup = !sup || row.dataset.stSup === sup;
    const inp = row.querySelector('.stocktake-input');
    const raw = String(inp?.value || '').trim();
    const counted = raw === '' ? NaN : _stockParseQty(raw);
    const hasVal = Number.isFinite(counted);
    const diff = hasVal ? Math.round((counted - Number(inp?.dataset.stBefore || 0)) * 1000) / 1000 : 0;
    const matchSt = st === 'all' || (st === 'counted' && hasVal) || (st === 'uncounted' && !hasVal) || (st === 'diff' && hasVal && diff !== 0);
    row.hidden = !(matchQ && matchCat && matchSup && matchSt);
  });
}

function _syncStocktakeProgressUI() {
  const inputs = [...document.querySelectorAll('#stocktake-list .stocktake-input')];
  const total = inputs.length;
  let countedN = 0;
  for (const inp of inputs) {
    const raw = String(inp.value || '').trim();
    if (raw !== '' && Number.isFinite(_stockParseQty(raw))) countedN++;
  }
  const txt = document.getElementById('st-progress-text');
  const fill = document.getElementById('st-progress-fill');
  const clr = document.getElementById('st-clear-draft-btn');
  if (txt) txt.textContent = `${fa(countedN)} از ${fa(total)} کالا شمرده شده${countedN ? ' · پیش‌نویس ذخیره شد' : ''}`;
  if (fill) fill.style.inlineSize = `${total ? Math.round((countedN / total) * 100) : 0}%`;
  if (clr) clr.hidden = countedN === 0;
  const plan = _bulkStocktakePlan(_db.package_types || [], _bulkStocktakeCounts(), document.getElementById('stocktake-warehouse')?.value);
  const summary = document.getElementById('stocktake-summary');
  if (summary) {
    if (!countedN) summary.textContent = 'هنوز عددی وارد نشده';
    else if (_stSession?.blind) summary.textContent = `${fa(countedN)} کالا در حالت شمارش کور ثبت شد — اختلاف‌ها در مرحله بررسی مدیر دیده می‌شود.`;
    else summary.textContent = plan.length ? `${fa(countedN)} کالا شمرده شده · ${fa(plan.length)} کالا اختلاف دارد.` : `${fa(countedN)} کالا شمرده شده · بدون اختلاف ✓`;
  }
}

async function _clearBulkStocktakeDraftUI() {
  if (!await tpConfirm('همه اعداد پیش‌نویس این انبارگردانی پاک شود؟')) return;
  if (_stSession) {
    _stSession.entries = {};
    _stSession.note = '';
    _clearStocktakeDraft(_stSession.warehouse_id);
  }
  document.querySelectorAll('#stocktake-list .stocktake-input').forEach(inp => {
    inp.value = '';
    const d = document.querySelector(`[data-st-diff="${inp.dataset.stId}"]`);
    if (d) { d.textContent = ''; d.className = 'stocktake-diff'; }
  });
  const noteEl = document.getElementById('stocktake-note');
  if (noteEl) noteEl.value = '';
  _syncStocktakeProgressUI();
}

async function _stocktakeAddQty(id) {
  const input = document.querySelector(`#stocktake-list [data-st-id="${id}"]`);
  if (!input) return;
  const cur = String(input.value || '').trim() === '' ? 0 : (_stockParseQty(input.value) || 0);
  const res = typeof tpPrompt === 'function'
    ? await tpPrompt(`افزودن به شمارش فعلی (${fa(cur)}) — عدد یا کارتن×تعداد (مثلاً 12 یا 3*24):`, '')
    : window.prompt(`افزودن به شمارش فعلی (${cur}) — عدد یا 3*24:`, '');
  if (res == null || !String(res).trim()) return;
  const add = _parseStocktakeAddExpr(res);
  if (!Number.isFinite(add) || add <= 0) { showToast('مقدار معتبر نیست (مثلاً 12 یا 3*24)', 'error'); return; }
  const next = Math.round((cur + add) * 1000) / 1000;
  input.value = String(next);
  _onBulkStocktakeInput(input);
  showToast(`+${fa(add)} اضافه شد ← جمع: ${fa(next)}`, 'success');
}

// اسکن در انبارگردانی: در حالت +۱ خودکار ۱ عدد اضافه و بوق می‌زند؛ در حالت عادی روی کادر شمارش فوکوس می‌کند.
function _stocktakeFocusByCode(code) {
  const pt = _findProductByBarcode(code);
  const input = pt ? document.querySelector(`#stocktake-list [data-st-id="${pt.id}"]`) : null;
  if (!input) { showToast(pt ? `پیگیری موجودی «${pt.label}» روشن نیست` : 'کالایی با این بارکد پیدا نشد: ' + code, 'error'); return false; }
  const search = document.getElementById('stocktake-search');
  if (search) search.value = '';
  if (_stSession) { _stSession.filterCat = ''; _stSession.filterSup = ''; _stSession.filterStatus = 'all'; }
  _filterBulkStocktake('');
  input.scrollIntoView({ block: 'center' });
  if (_stSession?.scanPlusOne) {
    const cur = String(input.value || '').trim() === '' ? 0 : (_stockParseQty(input.value) || 0);
    const next = Math.round((cur + 1) * 1000) / 1000;
    input.value = String(next);
    _onBulkStocktakeInput(input);
    _stocktakeBeep();
    const row = input.closest('.stocktake-row');
    if (row) { row.classList.add('is-flash'); setTimeout(() => row.classList.remove('is-flash'), 650); }
    showToast(`✓ ${pt.label}: ${fa(next)}`, 'success');
    return true;
  }
  input.focus();
  input.select?.();
  return true;
}

function _onStocktakeSearchKey(event) {
  if (event.key !== 'Enter' || !_findProductByBarcode(event.target.value)) return;
  event.preventDefault();
  _stocktakeFocusByCode(event.target.value);
}

function scanStocktakeBarcode() {
  openBarcodeScannerModal({ title: '📷 اسکن بارکد برای شمارش', onDetect: _stocktakeFocusByCode });
}

function _stocktakeVoiceStart() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { showToast('مرورگر این دستگاه از تشخیص صدای مستقیم پشتیبانی نمی‌کند', 'info'); return; }
  const btn = document.getElementById('st-voice-btn');
  const rec = new SR();
  rec.lang = 'fa-IR';
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  if (btn) btn.classList.add('is-listening');
  rec.onresult = ev => {
    const transcript = ev.results?.[0]?.[0]?.transcript || '';
    const tracked = (_db.package_types || []).filter(pt => pt && pt.track_stock === true);
    const parsed = _parseStocktakeVoice(transcript, tracked);
    if (!parsed) { showToast(`متوجه نشدم: «${transcript}» — مثلاً بگو: مته ۸، ۲۵ عدد`, 'error'); return; }
    const input = document.querySelector(`#stocktake-list [data-st-id="${parsed.pt.id}"]`);
    if (!input) return;
    const cur = String(input.value || '').trim() === '' ? 0 : (_stockParseQty(input.value) || 0);
    const next = parsed.isAdd ? Math.round((cur + parsed.qty) * 1000) / 1000 : parsed.qty;
    input.value = String(next);
    _onBulkStocktakeInput(input);
    input.scrollIntoView({ block: 'center' });
    _stocktakeBeep();
    showToast(`🎙 ${parsed.pt.label}: ${fa(next)}`, 'success');
  };
  rec.onerror = () => showToast('صدا دریافت نشد، دوباره تلاش کن', 'error');
  rec.onend = () => { if (btn) btn.classList.remove('is-listening'); };
  try { rec.start(); showToast('🎙 بگو: نام کالا و تعداد…', 'info'); } catch (_) { if (btn) btn.classList.remove('is-listening'); }
}

function _bulkStocktakeCounts() {
  const counts = new Map();
  document.querySelectorAll('#stocktake-list .stocktake-input').forEach(input => counts.set(String(input.dataset.stId), input.value));
  return counts;
}

function _onBulkStocktakeInput(input) {
  const id = String(input.dataset.stId);
  const diffEl = document.querySelector(`[data-st-diff="${id}"]`);
  const raw = String(input.value || '').trim();
  const counted = raw === '' ? NaN : _stockParseQty(raw);
  const diff = Number.isFinite(counted) ? Math.round((counted - Number(input.dataset.stBefore || 0)) * 1000) / 1000 : NaN;
  if (_stSession) {
    if (Number.isFinite(counted) && counted >= 0) {
      _stSession.entries[id] = { qty: Math.round(counted * 1000) / 1000, counted_at: new Date().toISOString() };
    } else {
      delete _stSession.entries[id];
    }
    _saveStocktakeDraft(_stSession.warehouse_id, _stSession);
  }
  if (diffEl) {
    diffEl.className = 'stocktake-diff' + (Number.isFinite(diff) && diff ? (diff > 0 ? ' is-plus' : ' is-minus') : '');
    diffEl.textContent = !Number.isFinite(diff) ? '' : diff ? `${diff > 0 ? '+' : ''}${fa(diff)}` : '✓';
    diffEl.setAttribute('dir', 'ltr');
  }
  _syncStocktakeProgressUI();
}

function _stocktakeSaveDraftOnly() {
  if (_stSession) _saveStocktakeDraft(_stSession.warehouse_id, _stSession);
  closeModal();
  showToast('پیش‌نویس شمارش ذخیره شد ✓ (تأیید نهایی با مدیر است)', 'success');
}

function _stocktakeOpenReview() {
  if (!_stSession) return;
  if (typeof _stockWritable === 'function' && !_stockWritable()) { _stocktakeSaveDraftOnly(); return; }
  const wh = document.getElementById('stocktake-warehouse')?.value || _stSession.warehouse_id || '';
  const costMap = typeof _lastPurchasePrices === 'function' ? _lastPurchasePrices() : null;
  const plan = _buildStocktakeReviewPlan(_db.package_types || [], _stSession.entries, wh, _db.stock_moves || [], costMap);
  if (!plan.length) { showToast('هیچ اختلافی برای ثبت وجود ندارد ✓', 'info'); return; }
  _stSession.reviewPlan = plan;
  _stSession.step = 'review';
  const shortages = plan.filter(r => r.diff < 0);
  const surpluses = plan.filter(r => r.diff > 0);
  const shortVal = shortages.reduce((s, r) => s + Math.abs(r.valueDiff), 0);
  const surpVal = surpluses.reduce((s, r) => s + r.valueDiff, 0);
  const netVal = surpVal - shortVal;
  const unknownCostCount = plan.filter(r => !(r.unitCost > 0)).length;
  const suspCount = plan.filter(r => r.suspicious).length;
  const cur = _curShort();
  const reviewEl = document.getElementById('stocktake-step-review');
  const countEl = document.getElementById('stocktake-step-count');
  if (!reviewEl || !countEl) return;
  reviewEl.innerHTML = `
    <div class="st-rev-head">
      <button type="button" class="btn btn-ghost btn-sm" onclick="_stocktakeBackToCount()">→ بازگشت به شمارش</button>
      <div class="st-rev-export">
        <button type="button" class="btn btn-ghost btn-sm" onclick="_exportStocktakeReviewCsv()">📊 اکسل</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="_printStocktakeReview()">🖨 چاپ صورت‌جلسه</button>
      </div>
    </div>
    <div class="st-rev-kpis">
      <div class="st-rev-kpi is-minus"><small>کسری (${fa(shortages.length)} کالا)</small><strong>−${fmt(shortVal)} ${cur}</strong></div>
      <div class="st-rev-kpi is-plus"><small>اضافه (${fa(surpluses.length)} کالا)</small><strong>+${fmt(surpVal)} ${cur}</strong></div>
      <div class="st-rev-kpi"><small>خالص ارزش اختلاف</small><strong style="color:${netVal < 0 ? 'var(--red)' : netVal > 0 ? 'var(--green)' : 'var(--text)'}">${netVal >= 0 ? '+' : '−'}${fmt(Math.abs(netVal))} ${cur}</strong></div>
    </div>
    ${suspCount ? `<div class="st-rev-warn">⚠️ ${fa(suspCount)} ردیف اختلاف غیرعادی دارد و برای جلوگیری از اشتباه تایپی به‌صورت پیش‌فرض بدون تیک است؛ در صورت اطمینان تیکش را بزنید.</div>` : ''}
    <div class="st-rev-list">${plan.map((r, i) => `
      <label class="st-rev-row${r.suspicious ? ' is-suspicious' : ''}">
        <input type="checkbox" ${r.checked ? 'checked' : ''} onchange="_toggleStocktakeReviewRow(${i}, this.checked)">
        <div class="st-rev-info">
          <strong>${escapeHtml(r.label)}${r.sku ? ` <small class="st-rev-sku">${escapeHtml(r.sku)}</small>` : ''}</strong>
          <div class="st-rev-meta">
            <span>سیستم: ${fa(r.before)}</span>
            <span>شمارش: ${fa(r.rawCounted)}</span>
            ${r.postDelta ? `<span class="st-rev-post">🔄 ${fa(Math.abs(r.postDelta))} ${r.postDelta < 0 ? 'خروج/فروش' : 'ورود'} پس از شمارش ← مؤثر: ${fa(r.counted)}</span>` : ''}
            ${r.suspicious ? '<span class="st-rev-flag">⚠️ نیاز به بازشماری</span>' : ''}
          </div>
        </div>
        <div class="st-rev-nums">
          <span class="stocktake-diff ${r.diff > 0 ? 'is-plus' : 'is-minus'}" dir="ltr">${r.diff > 0 ? '+' : ''}${fa(r.diff)} ${escapeHtml(r.unit)}</span>
          ${r.unitCost > 0 ? `<small>${r.valueDiff > 0 ? '+' : '−'}${fmt(Math.abs(r.valueDiff))} ${cur}</small>` : '<small>قیمت خرید نامشخص</small>'}
        </div>
      </label>`).join('')}</div>
    <div class="st-rev-actions">
      <button type="button" class="btn btn-primary" id="st-confirm-commit-btn" onclick="saveBulkStocktake()">✓ تأیید و ثبت قطعی (${fa(plan.filter(r => r.checked).length)} کالا)</button>
    </div>`;
  countEl.hidden = true;
  reviewEl.hidden = false;
  const footerPrimary = document.querySelector('.modal-footer .btn-primary');
  if (footerPrimary) footerPrimary.hidden = true;
}

function _toggleStocktakeReviewRow(idx, checked) {
  if (!_stSession?.reviewPlan?.[idx]) return;
  _stSession.reviewPlan[idx].checked = !!checked;
  const n = _stSession.reviewPlan.filter(r => r.checked).length;
  const btn = document.getElementById('st-confirm-commit-btn');
  if (btn) {
    btn.disabled = n === 0;
    btn.textContent = `✓ تأیید و ثبت قطعی (${fa(n)} کالا)`;
  }
}

function _stocktakeBackToCount() {
  const reviewEl = document.getElementById('stocktake-step-review');
  const countEl = document.getElementById('stocktake-step-count');
  if (reviewEl) reviewEl.hidden = true;
  if (countEl) countEl.hidden = false;
  const footerPrimary = document.querySelector('.modal-footer .btn-primary');
  if (footerPrimary) footerPrimary.hidden = false;
  if (_stSession) _stSession.step = 'count';
}

function _exportStocktakeReviewCsv() {
  const plan = _stSession?.reviewPlan || [];
  if (!plan.length) return;
  const header = ['نام کالا', 'کد کالا', 'موجودی سیستم', 'شمارش', 'تغییر پس از شمارش', 'شمارش مؤثر', 'اختلاف', 'قیمت خرید', 'ارزش اختلاف', 'وضعیت'];
  const rows = plan.map(r => [r.label, r.sku, r.before, r.rawCounted, r.postDelta, r.counted, r.diff, r.unitCost, r.valueDiff, r.suspicious ? 'نیاز به بازشماری' : 'عادی']);
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + [header, ...rows].map(r => r.map(esc).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `stocktake-${typeof _todayJalali === 'function' ? _formatJalali(..._todayJalali()).replace(/\//g, '-') : 'report'}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function _printStocktakeReview() {
  const plan = _stSession?.reviewPlan || [];
  if (!plan.length) return;
  const today = typeof _todayJalali === 'function' ? DateService.disp(_formatJalali(..._todayJalali())) : '';
  const cur = _curShort();
  const win = window.open('', '_blank', 'width=820,height=640');
  if (!win) { showToast('پنجره چاپ مسدود شد', 'error'); return; }
  win.document.write(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>صورت‌جلسه انبارگردانی</title>
    <style>body{font-family:tahoma,sans-serif;padding:20px;color:#111}h2{margin:0 0 6px}p{margin:0 0 14px;font-size:12px;color:#555}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #ccc;padding:6px 8px;text-align:right}th{background:#f3f4f6}.num{direction:ltr;text-align:left}</style></head><body>
    <h2>صورت‌جلسه مغایرت‌های انبارگردانی</h2>
    <p>تاریخ: ${escapeHtml(today)}${_stSession?.note ? ` · یادداشت: ${escapeHtml(_stSession.note)}` : ''}</p>
    <table><thead><tr><th>نام کالا</th><th>کد</th><th>سیستم</th><th>شمارش مؤثر</th><th>اختلاف</th><th>ارزش اختلاف (${cur})</th></tr></thead><tbody>
    ${plan.map(r => `<tr><td>${escapeHtml(r.label)}</td><td>${escapeHtml(r.sku || '—')}</td><td class="num">${fa(r.before)}</td><td class="num">${fa(r.counted)}</td><td class="num">${r.diff > 0 ? '+' : ''}${fa(r.diff)}</td><td class="num">${r.valueDiff > 0 ? '+' : '−'}${fmt(Math.abs(r.valueDiff))}</td></tr>`).join('')}
    </tbody></table><script>window.print()</script></body></html>`);
  win.document.close();
}

async function saveBulkStocktake() {
  if (typeof _stockWritable === 'function' && !_stockWritable()) { showToast('ثبت موجودی فقط با حساب مدیر ممکن است', 'error'); return; }
  const wh = document.getElementById('stocktake-warehouse')?.value || _stSession?.warehouse_id || '';
  const plan = _stSession?.reviewPlan
    ? _stSession.reviewPlan.filter(r => r.checked)
    : _bulkStocktakePlan(_db.package_types || [], _bulkStocktakeCounts(), wh);
  if (!plan.length) { showToast('اختلافی برای ثبت انتخاب نشده است', 'info'); return; }
  const note = String(document.getElementById('stocktake-note')?.value || _stSession?.note || '').trim() || 'انبارگردانی سریع';
  const batchId = 'st' + Date.now().toString(36);
  const moves = _applyBulkStocktake(plan, batchId, note);
  _lastStocktakeUndo = { batchId, moves: moves.map(m => ({ id: m.id, type_id: m.type_id, warehouse_id: m.warehouse_id, delta: m.delta })), workspace: window._activeDBKey };
  _clearStocktakeDraft(wh);
  _stSession = null;
  _save(true, { urgent: true });
  closeModal();
  await _stockAfterChange(`انبارگردانی ثبت شد: ${fa(moves.length)} کالا اصلاح شد ✓`);
}

async function undoLastStocktake() {
  if (!_lastStocktakeUndo || _lastStocktakeUndo.workspace !== window._activeDBKey) return;
  if (typeof _stockWritable === 'function' && !_stockWritable()) { showToast('فقط مدیر می‌تواند انبارگردانی را برگرداند', 'error'); return; }
  if (!await tpConfirm(`آخرین انبارگردانی (${fa(_lastStocktakeUndo.moves.length)} کالا) به حالت قبل برگردد؟`)) return;
  const undo = _lastStocktakeUndo;
  for (const m of undo.moves) {
    _recordStockMove(m.type_id, -m.delta, { warehouse_id: m.warehouse_id, reason: 'adjust', ref_type: 'stocktake_undo', ref_id: undo.batchId, note: 'بازگردانی انبارگردانی' });
  }
  _lastStocktakeUndo = null;
  _save(true, { urgent: true });
  await _stockAfterChange('آخرین انبارگردانی به حالت قبل برگردانده شد ↩');
}

// اسکن بارکد در تب‌های «کالا و خدمات» و «انبار و موجودی»
// ── ثبت سریع بارکد: جعبه را اسکن کن، کالا را پیدا کن، بعدی. (یا برعکس: اول کالا، بعد اسکن) ──
let _bcr = null; // { code, itemId, stockOnly, log, busy, timer }

function _barcodeRegisterStats(types = _packageTypesList()) {
  const all = (types || []).filter(_canHaveBarcode);
  const left = all.filter(pt => !pt.barcode);
  return { total: all.length, done: all.length - left.length, left: left.length, leftStock: left.filter(pt => pt.track_stock === true && Number(pt.stock_qty) > 0).length };
}

function openBarcodeRegisterModal() {
  if (_teamAccessSession()) { showToast('ثبت بارکد فقط با حساب مدیر انجام می‌شود', 'error'); return; }
  const stats = _barcodeRegisterStats();
  if (!stats.total) { showToast('اول کالاها را وارد کن یا بساز', 'error'); return; }
  _bcr = { code: '', itemId: '', stockOnly: stats.leftStock > 0, log: [], busy: false, timer: 0 };
  openModal('⚡ ثبت سریع بارکد', `<div class="bcr-wrap">
    <p class="reorder-intro">بارکد روی جعبه را بزن، بعد کالایش را انتخاب کن. برعکسش هم می‌شود: اول کالا، بعد بارکد. هر ثبت همان لحظه ذخیره می‌شود.</p>
    <div class="bcr-progress" id="bcr-progress"></div>
    <div class="stocktake-find"><input class="form-input" id="bcr-code" dir="ltr" inputmode="numeric" autocomplete="off" placeholder="بارکد + Enter" aria-label="بارکد جعبه">
      <button type="button" class="btn btn-ghost tp-scan-btn" onclick="scanBarcodeRegister()" title="اسکن با دوربین" aria-label="اسکن با دوربین">📷</button></div>
    <p class="bcr-status" id="bcr-status" role="status"></p>
    <input class="form-input" id="bcr-search" autocomplete="off" placeholder="چند حرف از نام یا کد کالا…" aria-label="جستجوی کالا">
    <label class="bcr-stock"><input type="checkbox" id="bcr-stock-only"${_bcr.stockOnly ? ' checked' : ''}> فقط کالاهای موجودی‌دار</label>
    <div class="bcr-list" id="bcr-list"></div>
    <div class="bcr-log" id="bcr-log"></div>
  </div>`, [{ label: 'پایان', cls: 'btn-primary', action: 'closeBarcodeRegister()' }]);
  const code = document.getElementById('bcr-code'), search = document.getElementById('bcr-search');
  code.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const value = code.value;
    code.value = '';
    void _barcodeRegisterScan(value, true);
  });
  search.addEventListener('input', () => { clearTimeout(_bcr.timer); _bcr.timer = setTimeout(_renderBarcodeRegister, 120); });
  search.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const { items } = _barcodeRegisterItems();
    if (items.length === 1) void _barcodeRegisterPick(items[0].id);
  });
  document.getElementById('bcr-stock-only').addEventListener('change', event => { _bcr.stockOnly = event.target.checked; _renderBarcodeRegister(); });
  document.getElementById('bcr-list').addEventListener('click', event => {
    const row = event.target.closest('[data-bcr-id]');
    if (row) void _barcodeRegisterPick(row.dataset.bcrId);
  });
  document.getElementById('bcr-log').addEventListener('click', event => {
    const btn = event.target.closest('[data-bcr-undo]');
    if (btn) void _barcodeRegisterUndo(Number(btn.dataset.bcrUndo));
  });
  _barcodeRegisterStatus('');
  _renderBarcodeRegister();
  code.focus();
}

function _barcodeRegisterItems() {
  return _barcodeItemMatches(document.getElementById('bcr-search')?.value || '', { limit: 40, stockOnly: _bcr.stockOnly });
}

function _barcodeRegisterStatus(text, kind = '') {
  const el = document.getElementById('bcr-status');
  if (!el) return;
  const picked = _bcr.itemId ? _packageTypesList().find(pt => String(pt.id) === _bcr.itemId) : null;
  el.className = 'bcr-status' + (kind ? ' is-' + kind : '');
  el.textContent = text || (_bcr.code ? `بارکد ${_bcr.code} تازه است؛ کالایش را از فهرست انتخاب کن.`
    : picked ? `«${picked.label}» انتخاب شد؛ حالا بارکد جعبه‌اش را بزن.` : 'منتظر بارکد…');
}

function _renderBarcodeRegister() {
  const list = document.getElementById('bcr-list');
  if (!_bcr || !list) return;
  const { items, total } = _barcodeRegisterItems();
  list.innerHTML = items.length ? items.map(pt => {
    const on = String(pt.id) === _bcr.itemId;
    const info = [pt.sku ? `کد <bdi dir="ltr">${escapeHtml(pt.sku)}</bdi>` : 'بدون کد', pt.track_stock === true ? `موجودی ${fa(_stockQty(pt.stock_qty))}` : '', pt.barcode ? `بارکد <bdi dir="ltr">${escapeHtml(pt.barcode)}</bdi>` : ''].filter(Boolean).join(' · ');
    return `<button type="button" class="bcr-row${on ? ' is-on' : ''}${pt.barcode ? ' has-barcode' : ''}" data-bcr-id="${escapeHtml(String(pt.id))}" aria-pressed="${on}"><strong>${escapeHtml(pt.label)}</strong><small>${info}</small></button>`;
  }).join('') + (total > items.length ? `<p class="bcr-more">${fa(total - items.length)} کالای دیگر؛ نام را دقیق‌تر بنویس.</p>` : '')
    : `<p class="bcr-more">کالایی پیدا نشد.${_bcr.stockOnly ? ' شاید موجودی ندارد؛ تیک «فقط کالاهای موجودی‌دار» را بردار.' : ''}</p>`;
  const s = _barcodeRegisterStats();
  document.getElementById('bcr-progress').innerHTML = `<div class="bcr-bar"><span style="inline-size:${s.total ? Math.round(s.done / s.total * 100) : 0}%"></span></div>
    <small>${fa(s.done)} کالا بارکد دارد · ${fa(s.left)} مانده${s.leftStock ? ` (${fa(s.leftStock)} موجودی‌دار)` : ''}</small>`;
  document.getElementById('bcr-log').innerHTML = _bcr.log.length ? `<b>ثبت‌های همین بار (${fa(_bcr.log.length)})</b>${_bcr.log.slice(-8).reverse().map(row =>
    `<div class="bcr-log-row"><span>${escapeHtml(row.label)}</span><bdi dir="ltr">${escapeHtml(row.code)}</bdi><button type="button" class="btn btn-ghost btn-sm" data-bcr-undo="${row.n}">↩ برگردان</button></div>`).join('')}` : '';
}

// بارکد از هر راهی: بارکدخوان، دوربین یا تایپ. پیش از ثبت با بارکد و کد همه کالاها سنجیده می‌شود.
async function _barcodeRegisterScan(value, typed = false) {
  const state = _bcr;
  const code = _normalizeCatalogBarcode(value);
  if (!state || state.busy || !code) return;
  if (code.length < 3) { _barcodeRegisterStatus('این عدد برای بارکد خیلی کوتاه است.', 'bad'); return; }
  const owner = _barcodeOwner(code);
  if (owner) {
    const same = String(owner.pt.id) === state.itemId;
    if (state.itemId && !same) {
      const picked = _packageTypesList().find(pt => String(pt.id) === state.itemId);
      _playScanBeep(false);
      if (owner.by === 'sku') {
        _barcodeRegisterStatus(`⚠️ ${code} کد کالای «${owner.pt.label}» است، نه «${picked?.label || ''}». ثبت نشد.`, 'bad');
        return;
      }
      state.busy = true;
      let move = false;
      try { move = await tpConfirm(`این بارکد قبلاً برای «${owner.pt.label}» ثبت شده است.\n\nاز آن برداشته و برای «${picked?.label || ''}» ثبت شود؟`, { okText: 'بله، جابه‌جا کن', cancelText: 'نه' }); } finally { state.busy = false; }
      if (_bcr !== state) return;
      if (!move) { _barcodeRegisterStatus('چیزی عوض نشد.', ''); return; }
      return _barcodeRegisterLink(state.itemId, code, owner.pt);
    }
    state.code = '';
    if (same) state.itemId = '';
    _playScanBeep(true);
    _barcodeRegisterStatus(owner.by === 'sku' ? `✓ این برچسب، کد کالای «${owner.pt.label}» است و در فروش شناخته می‌شود؛ کاری لازم نیست.` : `✓ این بارکد قبلاً برای «${owner.pt.label}» ثبت شده است.`, 'ok');
    _renderBarcodeRegister();
    return;
  }
  if (typed && _ean13Mistyped(code)) {
    state.busy = true;
    let sure = false;
    try { sure = await tpConfirm(`رقم‌های ${code} با هم نمی‌خوانند؛ شاید یک رقم اشتباه نوشته شده. همین ثبت شود؟`, { okText: 'همین درست است', cancelText: 'دوباره می‌نویسم' }); } finally { state.busy = false; }
    if (_bcr !== state || !sure) return;
  }
  state.code = code;
  if (state.itemId) return _barcodeRegisterLink(state.itemId, code);
  _playScanBeep(true);
  _barcodeRegisterStatus('');
  const search = document.getElementById('bcr-search');
  if (search) { search.value = ''; search.focus(); }
  _renderBarcodeRegister();
}

async function _barcodeRegisterPick(id) {
  if (!_bcr || _bcr.busy) return;
  if (_bcr.code) return _barcodeRegisterLink(String(id), _bcr.code);
  _bcr.itemId = _bcr.itemId === String(id) ? '' : String(id);
  _barcodeRegisterStatus('');
  _renderBarcodeRegister();
}

async function _barcodeRegisterLink(id, code, takenFrom = null) {
  const state = _bcr;
  const pt = _packageTypesList().find(x => String(x.id) === String(id));
  if (!state || state.busy || !pt) return;
  state.busy = true;
  try {
    const before = pt.barcode || '';
    if (before && !await tpConfirm(`«${pt.label}» بارکد دیگری دارد (${before}).\n\nبا ${code} عوض شود؟`, { okText: 'عوض شود', cancelText: 'نه' })) return;
    if (_bcr !== state) return;
    if (takenFrom) await _linkBarcodeToItem(takenFrom.id, '');
    await _linkBarcodeToItem(id, code);
    state.log.push({ n: state.log.length ? state.log.at(-1).n + 1 : 1, id: String(id), label: pt.label, code, before, from: takenFrom ? { id: String(takenFrom.id), code: takenFrom.barcode || code } : null });
    state.code = '';
    state.itemId = '';
    _suppliersListRenderKey = '';
    _playScanBeep(true);
  } finally { state.busy = false; }
  if (_bcr !== state) return;
  _barcodeRegisterStatus(`✓ بارکد ${code} برای «${pt.label}» ثبت شد. بعدی را بزن.`, 'ok');
  const search = document.getElementById('bcr-search');
  if (search) search.value = '';
  _renderBarcodeRegister();
  document.getElementById('bcr-code')?.focus();
}

// فقط اگر بارکد هنوز همانی است که این‌جا ثبت شد؛ وگرنه ویرایش بعدی کاربر پاک می‌شد.
async function _barcodeRegisterUndo(n) {
  const state = _bcr;
  const row = state?.log.find(item => item.n === n);
  if (!row || state.busy) return;
  const pt = _packageTypesList().find(x => String(x.id) === row.id);
  state.busy = true;
  try {
    if (pt && _skuKey(pt.barcode) === _skuKey(row.code)) {
      await _linkBarcodeToItem(row.id, row.before);
      if (row.from) await _linkBarcodeToItem(row.from.id, row.from.code);
      _barcodeRegisterStatus(`↩ ثبت «${row.label}» برگردانده شد.`, '');
    } else _barcodeRegisterStatus(`بارکد «${row.label}» بعداً عوض شده و دست نخورد.`, 'bad');
    state.log = state.log.filter(item => item !== row);
    _suppliersListRenderKey = '';
  } finally { state.busy = false; }
  if (_bcr === state) _renderBarcodeRegister();
}

function scanBarcodeRegister() {
  openBarcodeScannerModal({ title: '📷 اسکن بارکد جعبه', onDetect: code => _barcodeRegisterScan(code) });
}

async function closeBarcodeRegister() {
  const changed = !!_bcr?.log.length;
  closeModal();
  _bcr = null;
  if (changed && currentPage === 'suppliers') await renderSuppliers(currentSuppliersSearch());
}

function _suppliersScanBarcode() {
  openBarcodeScannerModal({ title: '📷 اسکن بارکد کالا', onDetect: _suppliersHandleScannedCode });
}

async function _suppliersHandleScannedCode(code) {
  const pt = _findProductByBarcode(code);
  if (pt) {
    if (_suppliersTab !== 'stock' || pt.track_stock !== true) _suppliersTab = 'catalog';
    window._tpScanHighlightId = pt.id;
    _suppliersListRenderKey = '';
    await renderSuppliers(pt.barcode || pt.sku || pt.label);
    return;
  }
  if (_teamAccessSession()) { showToast('کالا با این بارکد پیدا نشد: ' + code, 'error'); return; }
  if (!await tpConfirm(`کالا با این بارکد پیدا نشد (${code}) — افزودن کالای جدید با این بارکد؟`)) return;
  _suppliersTab = 'catalog';
  _supCatAddOpen = true;
  _suppliersListRenderKey = '';
  await renderSuppliers('');
  const kind = document.getElementById('svc-cat-new-kind');
  if (kind && !kind.value) kind.value = 'product';
  // بارکد جعبه در فیلد خودش می‌نشیند و کد داخلی همان پیشنهاد کوتاه و منظم می‌ماند.
  _syncNewItemSku();
  const field = _scannedCodeField(code);
  const box = document.getElementById(field.barcode ? 'svc-cat-new-barcode' : 'svc-cat-new-sku');
  if (box) box.value = field.barcode || field.sku;
  document.getElementById('svc-cat-new-label')?.focus();
}

// دکمه 📷 کنار «بارکد کارخانه‌ای»: بدون شناسه، فرم مورد جدید؛ با شناسه، ویرایش همان کالا (بی‌درنگ ذخیره می‌شود).
function scanCatalogBarcodeField(id) {
  openBarcodeScannerModal({ title: '📷 اسکن بارکد جعبه', onDetect: async code => {
    const barcode = _normalizeCatalogBarcode(code);
    if (id == null) {
      const input = document.getElementById('svc-cat-new-barcode');
      if (input) input.value = barcode;
      const owner = _findDuplicateBarcodeItem(barcode);
      if (owner) showToast(`این بارکد قبلاً برای «${owner.label}» ثبت شده`, 'warning');
      document.getElementById('svc-cat-new-label')?.focus();
      return;
    }
    await saveServiceProductBarcode(id, barcode);
    const input = document.querySelector(`.sup-cat-row[data-service-row="${id}"] .sup-barcode-inline`);
    if (input) input.value = barcode;
  } });
}

function _highlightScannedRow() {
  const id = window._tpScanHighlightId;
  if (id == null) return;
  window._tpScanHighlightId = null;
  const row = document.querySelector(`[data-service-row="${id}"], [data-stock-row="${id}"]`);
  if (!row) return;
  row.classList.add('is-scan-hit');
  row.scrollIntoView({ block: 'center', behavior: 'smooth' });
  setTimeout(() => row.classList.remove('is-scan-hit'), 2600);
}

// فرم خرید از تأمین‌کننده: اسکن هر بارکد ردیف تازه با آخرین قیمت خرید یا +۱ روی ردیف موجود.
async function addSupplierPurchaseItemByBarcode(code) {
  const pt = _findProductByBarcode(code);
  if (!pt) { showToast('کالایی با این بارکد پیدا نشد: ' + code, 'error'); return; }
  const box = document.getElementById('sp-items');
  if (!box) return;
  const findSame = () => [...box.querySelectorAll('.sp-item-row')].find(row => row.querySelector('[data-invoice-lookup]')?.dataset.selected === String(pt.id));
  const step = await _askPackStep(pt, findSame(), 0, 'کدام خریده شده؟');
  if (!step) return;
  const rows = [...box.querySelectorAll('.sp-item-row')];
  const same = findSame();
  if (same) {
    const qty = same.querySelector('.sp-item-qty');
    qty.value = String(Math.round(((_stockParseQty(qty.value) || 0) + step) * 1000) / 1000);
    _rememberPackStep(same, pt, step);
    _recalcSupplierPurchaseTotal();
    showToast(`${pt.label} × ${fa(qty.value)}`, 'success');
    return;
  }
  let row = rows.find(r => { const i = r.querySelector('[data-invoice-lookup]'); return i && !i.dataset.selected && !i.value.trim(); });
  if (!row) { _addSupplierPurchaseItemRow(); row = box.querySelector('.sp-item-row:last-child'); }
  const input = row?.querySelector('[data-invoice-lookup]');
  if (!input) return;
  await selectInvoiceLookup(input, pt.id);
  if (step !== 1) { row.querySelector('.sp-item-qty').value = String(step); _recalcSupplierPurchaseTotal(); }
  _rememberPackStep(row, pt, step);
  showToast(step === 1 ? `${pt.label} اضافه شد ✓` : `${pt.label} × ${fa(step)} ✓`, 'success');
}

function scanSupplierPurchaseBarcode() {
  openBarcodeScannerModal({ title: '📷 اسکن بارکد کالای خرید', onDetect: addSupplierPurchaseItemByBarcode });
}

// ── چاپ اتیکت قیمت و بارکد ─────────────────────────────────────────────
// بارکد Code-128 خالص (بدون کتابخانه بیرونی) تا بدون اینترنت هم چاپ شود. فقط نمایش و چاپ است؛ چیزی ذخیره نمی‌کند.
// هر رشته پهنای میله و فاصله‌های یک نویسه است؛ ۱۰۳ تا ۱۰۵ شروع A/B/C و ۱۰۶ پایان.
const CODE128_WIDTHS = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 '
  + '223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 '
  + '112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 '
  + '311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 '
  + '122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 '
  + '214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112').split(' ');

// شماره نویسه‌ها با شروع، رقم کنترل و پایان. رقم‌های پشت‌سرهم دوتا‌دوتا (حالت C) فشرده می‌شوند تا بارکد کوتاه و خوانا بماند.
// نویسه غیر لاتین (مثل حرف فارسی) در Code-128 جا ندارد: خروجی null.
function _code128Values(text) {
  const s = String(text ?? '');
  if (!s || !/^[\x20-\x7e]+$/.test(s)) return null;
  const run = i => s.slice(i).match(/^\d*/)[0].length;
  let i = 0;
  let inC = run(0) >= 4 || (s.length === 2 && run(0) === 2);
  const values = [inC ? 105 : 104];
  while (i < s.length) {
    const digits = run(i);
    if (inC) {
      if (digits >= 2) { values.push(Number(s.slice(i, i + 2))); i += 2; continue; }
      values.push(100); inC = false;
    }
    if (digits % 2 === 0 && digits >= (i + digits === s.length ? 4 : 6)) { values.push(99); inC = true; continue; }
    values.push(s.charCodeAt(i) - 32);
    i++;
  }
  values.push(values.reduce((sum, value, at) => sum + value * (at || 1), 0) % 103, 106);
  return values;
}

// d: مسیر SVG میله‌ها؛ modules: پهنای کل با ۱۰ خانه حاشیه سفید در هر طرف (بدون آن بارکدخوان نمی‌خواند).
function _code128Bars(text) {
  const values = _code128Values(text);
  if (!values) return null;
  let x = 10;
  let d = '';
  for (const value of values) {
    [...CODE128_WIDTHS[value]].forEach((width, at) => {
      if (at % 2 === 0) d += `M${x} 0h${width}v1h-${width}z`;
      x += Number(width);
    });
  }
  return { d, modules: x + 10 };
}

const LABEL_PAPERS = {
  '50x30': { name: 'لیبل حرارتی ۵۰×۳۰ میلی‌متر', w: 50, h: 30, pad: 1.5, bar: 9.5, lines: 2, font: 8.5 },
  '40x20': { name: 'لیبل حرارتی ۴۰×۲۰ میلی‌متر', w: 40, h: 20, pad: 1, bar: 6.8, lines: 1, font: 7 },
  'a4-24': { name: 'برگه A4 — ۲۴ برچسب (۳×۸)', w: 70, h: 37, pad: 4, bar: 11, lines: 2, font: 9.5, cols: 3, rows: 8 },
  'a4-32': { name: 'برگه A4 — ۳۲ برچسب (۴×۸)', w: 52.5, h: 37, pad: 3.5, bar: 11, lines: 2, font: 9, cols: 4, rows: 8 },
};
const LABEL_PRINT_MAX = 2000;

// پهنای هر خانه بارکد به میلی‌متر. چاپگر حرارتی ۲۰۳ نقطه‌ای فقط مضرب ۰٫۱۲۵ را صاف چاپ می‌کند.
// زیر ۰٫۱۹ برای بارکدخوان‌های معمولی ریز است و کاربر پیش از چاپ خبردار می‌شود.
function _labelBarModule(modules, paper) {
  const fit = Math.min(0.5, (paper.w - 2 * paper.pad) / modules);
  return fit >= 0.25 ? Math.floor(fit / 0.125 + 1e-9) * 0.125 : fit;
}

// بارکد کارخانه‌ای اول است؛ با انتخاب «کد داخلی» همان sku. هر کدام نبود، دیگری چاپ می‌شود.
function _catalogLabelCode(pt, source) {
  const sku = _normalizeCatalogSku(pt?.sku), barcode = _normalizeCatalogBarcode(pt?.barcode);
  return source === 'sku' ? sku || barcode : barcode || sku;
}

// ok: چاپ می‌شود · small: چاپ می‌شود ولی ریز است · nocode: کد ندارد · badcode: نویسه‌ای دارد که بارکد نمی‌شود
function _catalogLabelState(pt, paper, source) {
  const code = _catalogLabelCode(pt, source);
  if (!code) return { code, state: 'nocode' };
  const bars = _code128Bars(code);
  if (!bars) return { code, state: 'badcode' };
  return { code, state: _labelBarModule(bars.modules, paper) < 0.19 ? 'small' : 'ok' };
}

function _catalogLabelHtml(pt, paper, opts) {
  const e = escapeHtml;
  const code = _catalogLabelCode(pt, opts.source);
  const bars = _code128Bars(code);
  const price = _pkgTypePrice(pt.price);
  const width = Math.round(bars.modules * _labelBarModule(bars.modules, paper) * 1000) / 1000;
  return `<div class="label">
    ${opts.showShop && opts.shop ? `<div class="shop">${e(opts.shop)}</div>` : ''}
    <div class="name">${e(pt.label)}</div>
    <svg class="bars" xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${paper.bar}mm" viewBox="0 0 ${bars.modules} 1" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="${e(code)}"><path d="${bars.d}" fill="#000"/></svg>
    <div class="code" dir="ltr">${e(code)}</div>
    ${opts.showPrice && price > 0 ? `<div class="price">${e(fmt(price))} <small>${e(opts.currency)}</small></div>` : ''}
  </div>`;
}

// rows: [{ pt, copies }]. کالای بدون کد یا با تعداد صفر چاپ نمی‌شود.
function _catalogLabelsDocHtml(rows, opts = {}) {
  const paper = LABEL_PAPERS[opts.paper] || LABEL_PAPERS['50x30'];
  const labels = [];
  for (const { pt, copies } of rows || []) {
    if (!['ok', 'small'].includes(_catalogLabelState(pt, paper, opts.source).state)) continue;
    const html = _catalogLabelHtml(pt, paper, opts);
    for (let n = Math.max(0, Math.floor(Number(copies) || 0)); n > 0 && labels.length < LABEL_PRINT_MAX; n--) labels.push(html);
  }
  const perSheet = paper.cols ? paper.cols * paper.rows : 1;
  const pages = [];
  for (let i = 0; i < labels.length; i += perSheet) pages.push(`<section class="page">${labels.slice(i, i + perSheet).join('')}</section>`);
  // ارتفاع صفحه کمی کمتر از کاغذ است تا گرد شدن عددها یک برچسب خالی اضافه بیرون ندهد.
  const page = paper.cols
    ? `@page{size:A4 portrait;margin:0}.page{width:210mm;height:296mm;display:grid;grid-template-columns:repeat(${paper.cols},${paper.w}mm);grid-auto-rows:${paper.h}mm;align-content:start}`
    : `@page{size:${paper.w}mm ${paper.h}mm;margin:0}.page{width:${paper.w}mm;height:${paper.h - 0.2}mm}`;
  return `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/fonts/vazirmatn.css">
<title>${escapeHtml(opts.title || 'چاپ اتیکت')}</title>
<style>
${page}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff;color:#000}
body{font-family:Vazirmatn,Tahoma,Arial,sans-serif;font-size:${paper.font}pt;line-height:1.25;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{overflow:hidden;break-after:page;break-inside:avoid;page-break-inside:avoid}
.page:last-child{break-after:auto}
.label{width:${paper.w}mm;height:${paper.cols ? paper.h : paper.h - 0.2}mm;padding:${paper.pad}mm;overflow:hidden;break-inside:avoid;page-break-inside:avoid;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.3mm;text-align:center}
.shop{font-size:.78em;max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;flex:none}
.name{font-weight:700;max-width:100%;overflow:hidden;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${paper.lines};flex:none}
.bars{display:block;flex:none}
.code{font-family:Consolas,"Courier New",monospace;font-size:.88em;line-height:1.1;letter-spacing:.04em;max-width:100%;overflow:hidden;white-space:nowrap;flex:none}
.price{font-size:1.25em;font-weight:700;line-height:1.2;white-space:nowrap;flex:none}
.price small{font-size:.68em;font-weight:400}
@media screen{html,body{background:#e9e9ee}body{padding:8px}.page{margin:0 auto 8px;background:#fff;box-shadow:0 0 0 1px #c9c9d2}}
</style></head><body>${pages.join('')}</body></html>`;
}

const _LABEL_PREFS_KEY = 'tp_label_print';
let _labelPrint = null;

function _labelPrefs() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(_LABEL_PREFS_KEY)) || {}; } catch (e) { /* storage blocked */ }
  return { paper: LABEL_PAPERS[saved.paper] ? saved.paper : '50x30', showShop: saved.showShop !== false, showPrice: saved.showPrice !== false };
}

// «به تعداد موجودی» فقط برای کالای تحت پیگیری معنی دارد؛ بقیه همان تعداد مشترک را می‌گیرند.
function _labelCopies(pt, state) {
  const own = state.copies.get(String(pt.id));
  if (own != null) return own;
  if (state.byStock && pt.track_stock === true) return Math.max(0, Math.floor(_stockQty(pt.stock_qty)));
  return state.common;
}

function _openSupCatLabels() { return openCatalogLabelModal([..._supCatSelectedIds]); }

// از منوی ابزارها: موارد انتخاب‌شده، وگرنه همه کالاهایی که کد دارند.
function _openSupCatLabelsFromTools() {
  if (_supCatSelectedIds.size) return _openSupCatLabels();
  const coded = (PKG_TYPES || []).filter(pt => pt && !pt.archived && _catalogLabelCode(pt));
  if (!coded.length) { showToast('هنوز هیچ کالایی کد ندارد؛ اول از «⋯ ابزارها» کدگذاری کن', 'error'); return; }
  const goods = coded.filter(pt => pt.item_kind !== 'service');
  return openCatalogLabelModal((goods.length ? goods : coded).map(pt => pt.id));
}

async function openCatalogLabelModal(ids) {
  PKG_TYPES = await window.api.packageTypes.getAll();
  const wanted = new Set((Array.isArray(ids) ? ids : [ids]).map(String));
  const items = PKG_TYPES.filter(pt => wanted.has(String(pt.id)));
  if (!items.length) { showToast('کالایی برای چاپ انتخاب نشده است', 'error'); return; }
  if (items.length === 1 && !_catalogLabelCode(items[0])) {
    showToast(`«${items[0].label}» هنوز کد ندارد؛ اول با «ویرایش» برایش کد یا بارکد ثبت کن`, 'error');
    return;
  }
  const hasBoth = items.some(pt => pt.barcode && pt.sku);
  _labelPrint = { items, ..._labelPrefs(), source: 'barcode', common: 1, byStock: false, copies: new Map(), search: '' };
  const tracked = items.filter(pt => pt.track_stock === true).length;
  const single = items.length === 1;
  openModal('🏷️ چاپ اتیکت و بارکد', `
    <div class="label-print">
      <div class="label-opts">
        <label class="form-group"><span class="form-label">اندازه کاغذ</span>
          <select class="form-select" id="lbl-paper" onchange="_labelPrintSet()">${Object.entries(LABEL_PAPERS).map(([key, p]) => `<option value="${key}"${key === _labelPrint.paper ? ' selected' : ''}>${p.name}</option>`).join('')}</select></label>
        <label class="form-group"><span class="form-label">${single ? 'تعداد کپی' : 'تعداد کپی برای هر کالا'}</span>
          <input class="form-input" id="lbl-common" type="text" inputmode="numeric" data-num value="1" oninput="_labelPrintSet(true)"></label>
        ${hasBoth ? `<label class="form-group"><span class="form-label">بارکد روی برچسب</span>
          <select class="form-select" id="lbl-source" onchange="_labelPrintSet()"><option value="barcode">بارکد کارخانه‌ای</option><option value="sku">کد داخلی</option></select></label>` : ''}
      </div>
      <div class="svc-upd-fields">
        <label class="svc-upd-chip"><input type="checkbox" id="lbl-shop"${_labelPrint.showShop ? ' checked' : ''} onchange="_labelPrintSet()"><span>نام فروشگاه</span></label>
        <label class="svc-upd-chip"><input type="checkbox" id="lbl-price"${_labelPrint.showPrice ? ' checked' : ''} onchange="_labelPrintSet()"><span>قیمت</span></label>
        ${tracked ? `<label class="svc-upd-chip"><input type="checkbox" id="lbl-stock" onchange="_labelPrintSet(true)"><span>به تعداد موجودی فعلی کالا</span></label>` : ''}
      </div>
      <div id="lbl-notes"></div>
      <div class="label-preview" id="lbl-preview"></div>
      ${single ? '' : `${items.length > 12 ? '<input class="form-input" type="search" id="lbl-search" placeholder="جستجوی نام یا کد…" oninput="_labelPrintSearch(this.value)">' : ''}
      <div class="label-rows" id="lbl-rows"></div>`}
      <p class="tp-field-hint" id="lbl-hint"></p>
    </div>
  `, [
    { label: '🖨️ چاپ اتیکت', cls: 'btn-primary', action: 'printCatalogLabels()' },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  const frame = document.createElement('iframe');
  frame.id = 'lbl-frame';
  frame.title = 'پیش‌نمایش اتیکت';
  frame.setAttribute('sandbox', 'allow-same-origin');
  document.getElementById('lbl-preview').append(frame);
  _labelPrintRows();
  _labelPrintRefresh();
}

function _labelPrintOpts() {
  const s = _labelPrint;
  return { paper: s.paper, showShop: s.showShop, showPrice: s.showPrice, source: s.source, currency: _mainCurrency(), shop: _thermalReceiptBrand().name };
}

function _labelPrintList() {
  return _labelPrint.items.map(pt => ({ pt, copies: _labelCopies(pt, _labelPrint) }));
}

function _labelPrintSet(resetCopies) {
  const s = _labelPrint;
  if (!s) return;
  const val = id => document.getElementById(id);
  s.paper = LABEL_PAPERS[val('lbl-paper')?.value] ? val('lbl-paper').value : '50x30';
  s.showShop = !!val('lbl-shop')?.checked;
  s.showPrice = !!val('lbl-price')?.checked;
  s.byStock = !!val('lbl-stock')?.checked;
  s.source = val('lbl-source')?.value === 'sku' ? 'sku' : 'barcode';
  const common = _stockParseQty(val('lbl-common')?.value);
  s.common = Number.isFinite(common) ? Math.min(LABEL_PRINT_MAX, Math.max(0, Math.floor(common))) : 0;
  if (resetCopies) s.copies.clear();
  try { localStorage.setItem(_LABEL_PREFS_KEY, JSON.stringify({ paper: s.paper, showShop: s.showShop, showPrice: s.showPrice })); } catch (e) { /* storage blocked */ }
  _labelPrintRows();
  _labelPrintRefresh();
}

function _labelPrintSearch(q) {
  _labelPrint.search = _invoiceSearchKey(q);
  _labelPrintRows();
}

function _labelPrintCopies(id, value) {
  const n = _stockParseQty(value);
  _labelPrint.copies.set(String(id), Number.isFinite(n) ? Math.min(LABEL_PRINT_MAX, Math.max(0, Math.floor(n))) : 0);
  _labelPrintRefresh();
}

const _LABEL_ROWS_SHOWN = 100;
function _labelPrintRows() {
  const box = document.getElementById('lbl-rows');
  if (!box) return;
  const paper = LABEL_PAPERS[_labelPrint.paper];
  const rank = { nocode: 0, badcode: 0, small: 1, ok: 2 };
  const rows = _labelPrint.items.map(pt => ({ pt, ..._catalogLabelState(pt, paper, _labelPrint.source) }))
    .filter(r => !_labelPrint.search || _invoiceSearchKey(`${r.pt.label || ''} ${r.code}`).includes(_labelPrint.search))
    .sort((a, b) => rank[a.state] - rank[b.state]);
  const why = { nocode: '⚠️ کد ندارد؛ چاپ نمی‌شود', badcode: '⚠️ کد حرف غیرلاتین دارد و بارکد نمی‌شود', small: '⚠️ کد بلند است؛ روی این اندازه شاید اسکن نشود' };
  box.innerHTML = rows.slice(0, _LABEL_ROWS_SHOWN).map(({ pt, code, state }) => `<div class="label-row${rank[state] ? '' : ' is-off'}">
      <span class="label-row-text"><b>${escapeHtml(pt.label)}</b><small>${code ? `<bdi dir="ltr">${escapeHtml(code)}</bdi>` : ''}${why[state] ? `<span class="sup-warn">${why[state]}</span>` : ''}</small></span>
      ${rank[state] ? `<input class="form-input" type="text" inputmode="numeric" data-num value="${_labelCopies(pt, _labelPrint)}" aria-label="تعداد برچسب ${escapeHtml(pt.label)}" oninput="_labelPrintCopies(${pt.id}, this.value)">` : ''}
    </div>`).join('') + (rows.length > _LABEL_ROWS_SHOWN ? `<p class="tp-field-hint">و ${fa(rows.length - _LABEL_ROWS_SHOWN)} کالای دیگر؛ برای تغییر تعدادشان نام را جستجو کن.</p>` : '')
    || '<p class="tp-field-hint">موردی پیدا نشد.</p>';
}

function _labelPrintRefresh() {
  const frame = document.getElementById('lbl-frame');
  if (!frame || !_labelPrint) return;
  const opts = _labelPrintOpts();
  const paper = LABEL_PAPERS[opts.paper];
  const list = _labelPrintList().map(r => ({ ...r, state: _catalogLabelState(r.pt, paper, opts.source).state }));
  const usable = list.filter(r => ['ok', 'small'].includes(r.state));
  const total = usable.reduce((sum, r) => sum + r.copies, 0);
  const count = state => list.filter(r => r.state === state).length;
  const noCode = count('nocode'), bad = count('badcode'), small = count('small');
  const note = (text, extra = '') => `<div class="svc-imp-warn-banner">⚠️ ${text}${extra}</div>`;
  document.getElementById('lbl-notes').innerHTML = [
    noCode ? note(`${fa(noCode)} کالا کد ندارد و چاپ نمی‌شود.`, _teamAccessSession() ? '' : ' <button type="button" class="btn btn-ghost btn-sm" onclick="_labelPrintGiveCodes()">🔢 به همه کد بده</button>') : '',
    bad ? note(`کد ${fa(bad)} کالا حرف فارسی یا نشانه غیرلاتین دارد و بارکد نمی‌شود؛ کدش را با حرف و عدد انگلیسی بنویس.`) : '',
    small ? note(`کد ${fa(small)} کالا برای این کاغذ بلند است و شاید اسکن نشود؛ کاغذ بزرگ‌تر یا کد کوتاه‌تر بهتر است.`) : '',
    total > LABEL_PRINT_MAX ? note(`در هر بار حداکثر ${fa(LABEL_PRINT_MAX)} برچسب چاپ می‌شود؛ بقیه را جدا چاپ کن.`) : '',
  ].join('');
  const printed = Math.min(total, LABEL_PRINT_MAX);
  document.getElementById('lbl-hint').textContent = !printed ? 'برچسبی برای چاپ نیست.'
    : `${fa(printed)} برچسب${paper.cols ? ` در ${fa(Math.ceil(printed / (paper.cols * paper.rows)))} برگه` : ''}. در پنجره چاپ، اندازه کاغذ را ${paper.cols ? 'A4' : `${fa(paper.w)}×${fa(paper.h)} میلی‌متر`}، حاشیه را «هیچ» و مقیاس را ۱۰۰٪ بگذار.`;
  // پیش‌نمایش فقط چند برچسب اول را می‌سازد تا با هزاران کالا کند نشود.
  let left = paper.cols ? paper.cols * paper.rows : 3;
  const sample = [];
  for (const r of usable) {
    if (left <= 0) break;
    const copies = Math.min(left, r.copies);
    if (copies > 0) { sample.push({ pt: r.pt, copies }); left -= copies; }
  }
  frame.className = paper.cols ? 'is-sheet' : '';
  frame.srcdoc = _catalogLabelsDocHtml(sample, opts);
}

function _labelPrintGiveCodes() {
  const paper = LABEL_PAPERS[_labelPrint.paper];
  return openBulkAutoSkuModal(_labelPrint.items.filter(pt => _catalogLabelState(pt, paper, _labelPrint.source).state === 'nocode').map(pt => pt.id));
}

async function printCatalogLabels() {
  if (!_labelPrint) return;
  const html = _catalogLabelsDocHtml(_labelPrintList(), _labelPrintOpts());
  if (!html.includes('class="label"')) { showToast('برچسبی برای چاپ نیست؛ کد و تعداد را بررسی کن', 'error'); return; }
  const popup = window.open('', '_blank', 'width=720,height=760');
  if (!popup) { showToast('مرورگر پنجره چاپ را مسدود کرد', 'error'); return; }
  popup.opener = null;
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  // چاپ پیش از آماده شدن فونت، نام کالا را با فونت دیگری می‌زند.
  await Promise.race([Promise.resolve(popup.document.fonts?.ready).catch(() => {}), new Promise(done => setTimeout(done, 1500))]);
  setTimeout(() => { if (!popup.closed) popup.print(); }, 200);
}

// ── تحلیل فروش و کالاهای راکد ──────────────────────────────────────────
// فقط از فروش‌ها، خریدها و موجودی ثبت‌شده حساب می‌کند و چیزی ذخیره نمی‌کند.
// costs: Map شناسه کالا → بهای امروز (روش «سیاست مالی»). days=0 یعنی کل زمان.
// book: createCostBook. بهای هر فروش از روز خودش می‌آید و مرجوعی فاکتور با بهای روز همان فروش برمی‌گردد، دقیقاً مثل مرکز گزارش‌ها.
// canMoney=false: هیچ مبلغ، سود یا ارزشی در خروجی نیست، نه اینکه فقط نشان داده نشود.
function _computeCatalogInsights({ types = [], packages = [], purchases = [], costs = new Map(), book = null, today, days = 30, dayOf, resolveId, inMain = () => true, canMoney = true } = {}) {
  const goods = new Map(types.filter(pt => pt && !pt.archived).map(pt => [String(pt.id), pt]));
  const cache = new Map();
  const idOf = raw => {
    const id = String(raw ?? '');
    if (goods.has(id)) return id;
    if (!cache.has(id)) cache.set(id, id && resolveId ? String(resolveId(raw) ?? '') : '');
    return cache.get(id);
  };
  const costOf = id => Number(costs.get(id)?.price ?? costs.get(id)) || Number(goods.get(id)?.buy_price) || 0;
  const rows = new Map([...goods].map(([id, pt]) => [id, { id: pt.id, pt, label: pt.label || '', qty: 0, count: 0, revenue: 0, lines: [], ever: false, lastDays: null, lastBuyDays: null }]));
  const addLine = (row, sale, qty, back) => {
    const unit = book?.saleCost(sale) || null;
    const amount = (Number(sale.total_amount) || 0) - (Number(sale.tax_amount) || 0); // مالیات، فروش نیست
    row.revenue += amount;
    row.lines.push({ qty, sale: amount, unit, back, cost: Math.round((unit?.price ?? costOf(String(row.id))) * qty) });
  };
  for (const sale of packages) {
    if (!sale || sale.deleted_at || sale.voided || sale.status === 'void' || sale.opening_balance) continue;
    const row = rows.get(idOf(sale.type_id));
    if (!row) continue;
    const day = dayOf(sale.start_date);
    if (day != null && day > today) continue;
    const ago = day == null ? null : today - day;
    if (sale.sale_return) {
      if (!days || (ago != null && ago < days)) {
        row.qty += Number(sale.quantity) || 0;
        if (inMain(sale)) addLine(row, sale, Number(sale.quantity) || 0, true);
      }
      continue;
    }
    row.ever = true;
    if (ago != null && (row.lastDays == null || ago < row.lastDays)) row.lastDays = ago;
    if (days && (ago == null || ago >= days)) continue;
    const qty = Number(sale.quantity) > 0 ? Number(sale.quantity) : 1;
    row.qty += qty;
    row.count += 1;
    // فروش بدون مبلغ یا با ارز دیگر در سود نمی‌آید؛ وگرنه قیمت خریدش زیان ساختگی می‌سازد.
    if (inMain(sale) && Number(sale.total_amount) > 0) addLine(row, sale, qty, false);
  }
  for (const buy of purchases) {
    if (!buy || buy.deleted_at || buy.status === 'cancelled') continue;
    const day = dayOf(buy.date_jalali);
    if (day == null || day > today) continue;
    for (const item of Array.isArray(buy.items) ? buy.items : []) {
      const row = item?.type_id != null && item.type_id !== '' ? rows.get(idOf(item.type_id)) : null;
      if (row && (row.lastBuyDays == null || today - day < row.lastBuyDays)) row.lastBuyDays = today - day;
    }
  }
  const round = n => Math.round(n * 1000) / 1000;
  const base = r => ({ id: r.id, label: r.label, qty: round(r.qty), count: r.count });
  const all = [...rows.values()];
  const sold = all.filter(r => r.count > 0);
  const withCost = sold.filter(r => r.revenue > 0 && costOf(String(r.id)) > 0).map(r => {
    const revenue = Math.round(r.revenue);
    const profit = revenue - r.lines.reduce((sum, line) => sum + line.cost, 0);
    return { ...base(r), revenue, profit, marginPct: profitOnCostPct(revenue, revenue - profit), lines: r.lines };
  });
  const isGoods = r => r.pt.track_stock === true || r.pt.item_kind === 'product';
  const profitable = canMoney ? withCost.sort((a, b) => b.profit - a.profit || b.revenue - a.revenue) : [];
  const best = sold.map(r => (canMoney ? { ...base(r), revenue: Math.round(r.revenue) } : base(r)))
    .sort((a, b) => (canMoney ? b.revenue - a.revenue : 0) || b.qty - a.qty || b.count - a.count);

  const dead = all.filter(r => isGoods(r) && !r.count).map(r => {
    const stock = r.pt.track_stock === true ? round(Number(r.pt.stock_qty) || 0) : null;
    const out = { id: r.id, label: r.label, stock, lastDays: r.lastDays, neverSold: !r.ever, lastBuyDays: r.lastBuyDays };
    if (!canMoney) return out;
    const cost = costOf(String(r.id));
    const price = cost || Number(r.pt.price) || 0;
    return { ...out, value: stock == null || !(price > 0) ? null : Math.round(Math.max(0, stock) * price), valueFrom: cost > 0 ? 'cost' : 'price' };
  }).sort((a, b) => ((b.stock == null || b.stock > 0) - (a.stock == null || a.stock > 0))
    || ((b.value ?? -1) - (a.value ?? -1)) || ((b.lastDays ?? Infinity) === (a.lastDays ?? Infinity) ? 0 : (b.lastDays ?? Infinity) - (a.lastDays ?? Infinity)));

  // «فروش خوب»: دست‌کم ۲ بار یا ۳ واحد در بازه. «رو به اتمام»: به نقطه سفارش رسیده یا نزدیکش است، یا با سرعت ۹۰ روز اخیر تا یک هفته تمام می‌شود.
  const pace = _salesPaceMap(packages, purchases, today, dayOf);
  const hot = sold.filter(r => r.pt.track_stock === true && (r.count >= 2 || r.qty >= 3)).map(r => {
    const stock = round(Number(r.pt.stock_qty) || 0);
    const min = Number(r.pt.min_stock) || 0;
    const speed = pace.get(String(r.id));
    const daysLeft = speed?.daily > 0 && speed.count >= 3 ? Math.floor(Math.max(0, stock) / speed.daily) : null;
    const state = stock <= 0 ? 'out' : min > 0 && stock <= min ? 'low' : (min > 0 && stock <= min * 1.5) || (daysLeft != null && daysLeft <= 7) ? 'near' : '';
    return { ...base(r), stock, min, daysLeft, state };
  }).filter(r => r.state).sort((a, b) => ['out', 'low', 'near'].indexOf(a.state) - ['out', 'low', 'near'].indexOf(b.state) || b.qty - a.qty);

  return { days, profitable, best, dead, hot,
    totals: { sold: sold.length, ...(canMoney ? { noCost: sold.filter(r => isGoods(r) && r.revenue > 0 && !(costOf(String(r.id)) > 0)).length,
      revenue: sold.reduce((sum, r) => sum + Math.round(r.revenue), 0), profit: withCost.reduce((sum, r) => sum + r.profit, 0), deadValue: dead.reduce((sum, r) => sum + (r.value || 0), 0) } : {}) } };
}

const INSIGHT_RANGES = [[30, '۳۰ روز اخیر'], [90, '۹۰ روز اخیر'], [180, '۶ ماه اخیر'], [0, 'کل']];
const _insightView = { days: 30, open: new Set(), why: new Set() };

// همان دسترسی خواندن فروش در سرور؛ بدون آن، «بی‌فروش» نشان دادن کالاها غلط بود.
function _canReadSales() {
  return !_teamAccessSession() || ['students', 'families', 'payments', 'reminders', 'dashboard', 'archive'].some(key => _teamPerm(key));
}

async function openCatalogInsightsModal(days = 30) {
  if (!_canReadSales()) { showToast('برای این گزارش دسترسی دیدن فروش‌ها لازم است', 'error'); return; }
  _insightView.days = INSIGHT_RANGES.some(([d]) => d === Number(days)) ? Number(days) : 30;
  _insightView.open.clear();
  _insightView.why.clear();
  const workspace = window._activeDBKey;
  try {
    await _ensureDocumentParts(['package_types']);
    await _ensureCompleteBusinessParts(['packages', 'students', ...(_suppliersModuleOn() ? ['purchases'] : [])]);
    await _ensureCostParts();
  } catch (e) { /* offline: پایین‌تر گفته می‌شود که کامل نیست */ }
  if (workspace !== window._activeDBKey) return;
  PKG_TYPES = await window.api.packageTypes.getAll();
  const canMoney = _canViewFinanceMargin();
  const main = _mainCurrency();
  const book = canMoney ? _costBook() : null;
  const result = _computeCatalogInsights({
    types: PKG_TYPES, packages: _db.packages || [], purchases: _db.purchases || [], costs: canMoney ? _stockCostPrices(PKG_TYPES) : new Map(), book,
    today: _jalaliDayNum(_formatJalali(..._todayJalali())), days: _insightView.days, dayOf: _jalaliDayNum,
    resolveId: id => _resolvePackageType(id)?.id, inMain: sale => _moneyCurrency(sale.currency) === main, canMoney,
  });
  const complete = ['packages', ...(_suppliersModuleOn() ? ['purchases'] : [])].every(_sbUser ? _businessPartCompleteAndFresh : _tpPartLoaded);
  _insightView.html = () => _catalogInsightsHtml(result, { canMoney, complete, currency: main, open: _insightView.open, openWhy: _insightView.why, book });
  openModal('📊 تحلیل فروش و کالاهای راکد', `<div class="insights" id="insights">${_insightView.html()}</div>`, [
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ], { overlayClass: 'fam-sum-modal' });
}

function _insightShowAll(key) {
  _insightView.open.add(key);
  const box = document.getElementById('insights');
  if (box && _insightView.html) box.innerHTML = _insightView.html();
}

// زدن روی عدد سود: ریز محاسبه همان کالا زیر ردیفش باز و بسته می‌شود.
function _insightWhy(id) {
  if (!_insightView.why.delete(String(id))) _insightView.why.add(String(id));
  const box = document.getElementById('insights');
  if (box && _insightView.html) box.innerHTML = _insightView.html();
}

function _insightReorder(id) {
  if (!_suppliersModuleOn()) { closeModal(); return openStockTab('alert'); }
  const supplier = _productSupplierSummaryMap(_db.purchases || [], _db.students || []).get(String(id))?.defaultSupplierId;
  return _quickBuyForCatalogItem(id, Number(supplier || 0));
}

function _catalogInsightsHtml(r, { canMoney, complete = true, currency = 'تومان', open = new Set(), openWhy = new Set(), book = null }) {
  const e = escapeHtml;
  const byId = new Map((PKG_TYPES || []).map(pt => [String(pt.id), pt]));
  const amount = (n, id) => `${fa(_stockQty(n))} ${e(_stockUnitLabel(byId.get(String(id))))}`;
  const money = n => `${fmt(n)} ${e(currency)}`;
  const range = INSIGHT_RANGES.find(([d]) => d === r.days)?.[1] || '';
  const row = (item, side, parts, action = '') => `<div class="insight-row">
      <span class="insight-text"><b>${e(item.label)}</b><small>${parts.filter(Boolean).map(p => `<span class="sup-cat-part">${p}</span>`).join('')}</small></span>
      <span class="insight-side">${side}</span>${action}</div>`;
  const average = book?.method === 'average';
  const whyHtml = item => (openWhy.has(String(item.id)) ? _profitWhyHtml(explainProductProfit({ lines: item.lines, book, profit: item.profit }),
    { unit: _stockUnitLabel(byId.get(String(item.id))), skipped: item.count - item.lines.filter(line => !line.back).length }) : '');
  const section = (key, title, hint, list, html, empty) => {
    const max = open.has(key) ? 200 : 8;
    return `<section class="insight-sec"><h3>${title}${list.length ? ` <small>(${fa(list.length)})</small>` : ''}</h3>
      ${hint ? `<p class="tp-field-hint">${hint}</p>` : ''}
      ${list.length ? list.slice(0, max).map(html).join('') : `<p class="insight-empty">${empty}</p>`}
      ${list.length > max ? (open.has(key) ? `<p class="tp-field-hint">و ${fa(list.length - max)} کالای دیگر</p>` : `<button type="button" class="btn btn-ghost btn-sm" onclick="_insightShowAll('${key}')">نمایش همه (${fa(list.length)})</button>`) : ''}</section>`;
  };
  const chips = INSIGHT_RANGES.map(([d, label]) => `<button type="button" class="chip${d === r.days ? ' active' : ''}" onclick="openCatalogInsightsModal(${d})">${label}</button>`).join('');
  const soldParts = item => [`فروش: ${amount(item.qty, item.id)}`, item.count > 1 ? `${fa(item.count)} بار` : ''];
  const showProfit = canMoney && r.profitable.length > 0;
  const top = showProfit
    ? section('profit', '🏆 پرسودترین کالاها', `سود تقریبی = مبلغ فروش منهای ${average ? 'میانگین موزون خریدها' : 'آخرین قیمت خرید'} تا روز فروش. روی عدد سود بزن تا ریز محاسبه‌اش را ببینی.${r.totals.noCost ? ` ${fa(r.totals.noCost)} کالای فروخته‌شده قیمت خرید ندارد و اینجا نیست.` : ''}`, r.profitable,
      item => row(item, `${_profitNumHtml(`${item.profit < 0 ? 'زیان ' : ''}${money(Math.abs(item.profit))}`, { open: openWhy.has(String(item.id)), bad: item.profit < 0, action: `_insightWhy(${Number(item.id)})` })}<small>سود روی خرید ${item.marginPct < 0 ? '−' : ''}${fa(Math.abs(Math.round(item.marginPct)))}٪</small>`,
        [...soldParts(item), `مبلغ: ${money(item.revenue)}`]) + whyHtml(item), '')
    : section('best', '🏆 پرفروش‌ترین کالاها و خدمات', canMoney && r.best.length ? 'برای دیدن سود، قیمت خرید کالاها را ثبت کن (با خرید از تأمین‌کننده یا ورود از اکسل).' : '', r.best,
      item => row(item, canMoney && item.revenue > 0 ? money(item.revenue) : amount(item.qty, item.id), canMoney ? soldParts(item) : [item.count > 1 ? `${fa(item.count)} بار فروش` : '']), 'در این بازه فروشی ثبت نشده است.');
  const dead = section('dead', '💤 کالاهای راکد (خواب سرمایه)', r.dead.length && canMoney && r.totals.deadValue > 0 ? `ارزش تقریبی موجودی این کالاها: <b>${money(r.totals.deadValue)}</b>` : '', r.dead,
    item => row(item, item.stock == null ? '<small>موجودی پیگیری نمی‌شود</small>'
      : `${amount(item.stock, item.id)}${canMoney && item.value > 0 ? `<small>${money(item.value)}${item.valueFrom === 'price' ? ' (با قیمت فروش)' : ''}</small>` : ''}`,
    [item.neverSold ? 'هرگز فروش نرفته' : item.lastDays == null ? 'تاریخ آخرین فروش معلوم نیست' : `آخرین فروش: ${fa(item.lastDays)} روز پیش`, item.lastBuyDays != null && item.lastBuyDays < 14 ? 'تازه خریده شده' : '']),
    'همه کالاها در این بازه فروش داشته‌اند ✓');
  const why = item => (item.state === 'out' ? '<span class="sup-danger">ناموجود</span>' : item.state === 'low' ? '<span class="sup-warn">به نقطه سفارش رسیده</span>' : item.daysLeft != null && item.daysLeft <= 7 ? `<span class="sup-warn">حدود ${fa(Math.max(1, item.daysLeft))} روز دیگر تمام می‌شود</span>` : '<span class="sup-warn">نزدیک نقطه سفارش</span>');
  const hot = section('hot', '🔥 پرفروش‌های رو به اتمام', '', r.hot,
    item => row(item, `${amount(item.stock, item.id)}<small>موجودی</small>`, [why(item), ...soldParts(item)],
      `<button type="button" class="btn btn-ghost btn-sm" onclick="_insightReorder(${Number(item.id)})">${_suppliersModuleOn() ? '🛒 خرید' : '🏬 انبار'}</button>`),
    'کالای پرفروشی که رو به اتمام باشد نیست. (فقط کالاهایی که پیگیری موجودی‌شان روشن است بررسی می‌شوند.)');
  return `<div class="chip-bar" role="group" aria-label="بازه گزارش">${chips}</div>
    ${complete ? '' : '<div class="svc-imp-warn-banner">⚠️ همه فروش‌ها یا خریدها هنوز از سرور نرسیده‌اند؛ عددها ممکن است ناقص باشند.</div>'}
    ${canMoney && r.totals.revenue > 0 ? `<div class="sup-cat-facts"><div class="sup-cat-fact"><span>فروش (${e(range)})</span><b>${money(r.totals.revenue)}</b></div>${showProfit ? `<div class="sup-cat-fact"><span>سود تقریبی</span><b>${r.totals.profit < 0 ? '−' : ''}${money(Math.abs(r.totals.profit))}</b></div>` : ''}</div>` : ''}
    ${top}${hot}${dead}`;
}

// لیست قیمت تأمین‌کننده
var _priceSupplierFilter = '';
var _priceUndo = null;
var _priceSession = null;

function _supplierMarginRule(s) {
  const n = Number(s?.default_margin_pct);
  const pct = Number.isFinite(n) && n > 0 && n <= 1000 ? Math.round(n * 100) / 100 : 0;
  const r = Number(s?.default_margin_round);
  const round = [1000, 5000, 10000].includes(r) ? r : 1000;
  return { pct, round };
}

function _purchaseSalePriceSuggestions(items, supplier, types) {
  const byId = new Map((types || []).map(pt => [String(pt.id), pt]));
  const rule = _supplierMarginRule(supplier);
  const seen = new Set();
  const out = [];
  for (const it of items || []) {
    const tid = it?.type_id != null ? String(it.type_id) : '';
    const newBuy = Math.round(Number(it?.unit_price) || 0);
    if (!tid || !(newBuy > 0) || seen.has(tid)) continue;
    seen.add(tid);
    const pt = byId.get(tid);
    if (!pt) continue;
    const oldBuy = Math.round(Number(pt.buy_price) || 0);
    const oldSale = Math.round(Number(pt.price) || 0);
    const lossRisk = oldSale > 0 && newBuy >= oldSale;
    if (!(newBuy > oldBuy || lossRisk)) continue;
    let suggested = 0;
    let reason = '';
    if (rule.pct > 0) {
      suggested = Math.round((newBuy * (1 + rule.pct / 100)) / rule.round) * rule.round;
      reason = `قانون سود برند (+${fa(rule.pct)}٪)`;
    } else if (oldBuy > 0 && oldSale > oldBuy) {
      suggested = Math.round((newBuy * (oldSale / oldBuy)) / 1000) * 1000;
      reason = 'حفظ درصد سود قبلی';
    } else if (lossRisk) {
      suggested = Math.ceil((newBuy * 1.2) / 1000) * 1000;
      reason = 'جلوگیری از فروش زیر قیمت خرید';
    }
    if (!(suggested > oldSale)) continue;
    out.push({ type_id: pt.id, label: pt.label || it.name || '', oldBuy, newBuy, oldSale, suggested, lossRisk, reason });
  }
  return out;
}

function _openPurchaseSalePriceUpdateModal(suggestions, supplier) {
  window._tpPurSaleSug = suggestions;
  const cur = _curShort();
  const supName = supplier ? _supplierDisplayName(supplier) : '';
  const body = `<div class="st-rev-list">
    <p class="reorder-intro">قیمت خرید این کالاها در فاکتور جدید${supName ? ` (${escapeHtml(supName)})` : ''} افزایش یافته است. در صورت تمایل قیمت فروش آن‌ها را همین الان به‌روز کن:</p>
    ${suggestions.map((r, i) => `
      <div class="st-rev-row${r.lossRisk ? ' is-suspicious' : ''}">
        <input type="checkbox" id="psug-chk-${i}" checked>
        <div class="st-rev-info">
          <strong>${escapeHtml(r.label)}</strong>
          <div class="st-rev-meta">
            <span>خرید: ${r.oldBuy ? `${fmt(r.oldBuy)} ← ` : ''}<b>${fmt(r.newBuy)} ${cur}</b></span>
            <span>فروش فعلی: ${r.oldSale ? `${fmt(r.oldSale)} ${cur}` : 'ثبت‌نشده'}</span>
            ${r.lossRisk ? '<span class="st-rev-flag">⚠️ خرید جدید از فروش فعلی بیشتر است</span>' : `<span>${escapeHtml(r.reason)}</span>`}
          </div>
        </div>
        <div class="st-rev-nums">
          <input class="form-input" id="psug-val-${i}" type="text" inputmode="numeric" data-num value="${r.suggested}" style="inline-size:112px;text-align:end" aria-label="قیمت فروش جدید ${escapeHtml(r.label)}">
        </div>
      </div>`).join('')}
  </div>`;
  openModal('💡 پیشنهاد آپدیت قیمت فروش', body, [
    { label: '✓ اعمال قیمت‌های جدید', cls: 'btn-primary', action: '_applyPurchaseSalePriceSuggestions()' },
    { label: 'فعلاً نه', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

async function _applyPurchaseSalePriceSuggestions() {
  const list = window._tpPurSaleSug || [];
  if (!list.length) { closeModal(); return; }
  const nowIso = new Date().toISOString();
  let updated = 0;
  for (let i = 0; i < list.length; i++) {
    if (!document.getElementById(`psug-chk-${i}`)?.checked) continue;
    const raw = enDigits(String(document.getElementById(`psug-val-${i}`)?.value || '').replace(/[\s,٬،]/g, ''));
    const nextSale = Math.round(Number(raw) || 0);
    if (!(nextSale > 0)) continue;
    const pt = (_db.package_types || []).find(t => String(t.id) === String(list[i].type_id));
    if (!pt) continue;
    const prevSale = Number(pt.price) || 0;
    pt.buy_price = list[i].newBuy;
    pt.price = nextSale;
    pt.updated_at = nowIso;
    if (prevSale !== nextSale) {
      pt.price_history = [{ at: nowIso, from: prevSale, to: nextSale, note: 'آپدیت پس از خرید جدید' }, ...(Array.isArray(pt.price_history) ? pt.price_history : [])].slice(0, 30);
    }
    updated++;
  }
  window._tpPurSaleSug = null;
  closeModal();
  if (!updated) return;
  _save(true, { urgent: true });
  await _stockAfterChange(`قیمت فروش ${fa(updated)} کالا به‌روز شد ✓`);
}

function _findAtRiskCatalogItems(types, policy, students) {
  const list = Array.isArray(types) ? types : (_db?.package_types || []);
  const pol = policy || (typeof _belowCostPolicy === 'function' ? _belowCostPolicy() : { minMarginPct: 0 });
  const supList = Array.isArray(students) ? students : (_db?.students || []);
  const supById = new Map(supList.map(s => [String(s?.id), s]));
  const out = [];
  for (const pt of list) {
    if (!pt || pt.archived || pt.deleted_at || pt.item_kind === 'service') continue;
    const price = Math.max(0, Number(pt.price || 0) || 0);
    const buy = Math.max(0, Number(pt.buy_price ?? pt.purchase_price ?? pt.cost_price ?? 0) || 0);
    const rep = Math.max(0, Number(pt.replacement_cost ?? 0) || 0);
    const baseCost = Math.max(buy, rep);
    if (!(baseCost > 0) || !(price > 0)) continue;
    const minPct = Math.max(0, Math.min(MIN_PROFIT_MAX_PCT, Number(typeof pol.minMarginFor === 'function' ? pol.minMarginFor(pt) : pol.minMarginPct) || 0));
    const floorPrice = minPct > 0 ? Math.round(priceForProfitPct(baseCost, minPct)) : baseCost;
    const isBelowCost = price < baseCost;
    const isLowMargin = !isBelowCost && minPct > 0 && price < floorPrice;
    if (!isBelowCost && !isLowMargin) continue;
    const sup = pt.supplier_id != null ? supById.get(String(pt.supplier_id)) : null;
    const rule = typeof _supplierMarginRule === 'function' ? _supplierMarginRule(sup) : { pct: 0, round: 1000 };
    const targetPct = rule.pct > 0 ? Math.max(rule.pct, minPct) : Math.max(minPct, 15);
    const step = [1000, 5000, 10000].includes(Number(rule.round)) ? Number(rule.round) : 1000;
    const rawTarget = priceForProfitPct(baseCost, targetPct);
    const suggestedPrice = Math.max(price, Math.ceil(rawTarget / step) * step);
    const marginPct = Math.round(profitOnCostPct(price, baseCost) * 10) / 10;
    out.push({
      id: pt.id,
      label: String(pt.label || 'کالا'),
      sku: String(pt.sku || ''),
      price,
      baseCost,
      floorPrice,
      isBelowCost,
      isLowMargin,
      marginPct,
      targetPct,
      suggestedPrice,
      lossPerUnit: isBelowCost ? Math.round(baseCost - price) : 0,
    });
  }
  out.sort((a, b) => (Number(b.isBelowCost) - Number(a.isBelowCost)) || (a.marginPct - b.marginPct));
  return out;
}

function _atRiskPricesBannerHtml() {
  if (_teamAccessSession() || !_canViewFinanceMargin()) return '';
  const items = _findAtRiskCatalogItems();
  if (!items.length) return '';
  const belowCount = items.filter(x => x.isBelowCost).length;
  const lowCount = items.length - belowCount;
  const detail = [
    belowCount ? `${fa(belowCount)} کالا زیر قیمت جایگزینی (زیان مستقیم)` : '',
    lowCount ? `${fa(lowCount)} کالا زیر حداقل سود روی خرید` : '',
  ].filter(Boolean).join(' · ');
  return `<div class="tp-at-risk-banner${belowCount ? ' is-danger' : ' is-warn'}" role="status">
    <div class="tp-stale-price-info">
      <strong>🛡 ${fa(items.length)} کالا در خطر فروش با ضرر یا سود پایین است</strong>
      <span>${detail}</span>
    </div>
    <div class="tp-stale-price-actions">
      <button type="button" class="btn btn-primary btn-sm" onclick="openAtRiskPricesModal()">بررسی و اصلاح یک‌کلیکی</button>
    </div>
  </div>`;
}

function openAtRiskPricesModal() {
  if (typeof _closeSupCatToolsMenu === 'function') _closeSupCatToolsMenu();
  if (_teamAccessSession() || !_canViewFinanceMargin()) return;
  const items = _findAtRiskCatalogItems();
  if (!items.length) {
    showToast('سود همه کالاها امن است ✓', 'success');
    return;
  }
  const cur = _curShort();
  const rowsHtml = items.map(it => `
    <div class="tp-at-risk-row${it.isBelowCost ? ' is-danger' : ' is-warn'}" data-risk-id="${Number(it.id)}">
      <label class="tp-at-risk-check"><input type="checkbox" class="tp-risk-cb" value="${Number(it.id)}" checked></label>
      <div class="tp-at-risk-info">
        <div class="tp-at-risk-name">${escapeHtml(it.label)}${it.sku ? ` <small class="st-rev-sku">(${escapeHtml(it.sku)})</small>` : ''}</div>
        <div class="tp-at-risk-meta">
          <span>قیمت جایگزینی: <b>${fmt(it.baseCost)}</b> ${cur}</span>
          <span>فروش فعلی: <b>${fmt(it.price)}</b> ${cur}</span>
          <span class="${it.isBelowCost ? 'is-loss' : 'is-low'}">${it.isBelowCost ? `زیان ${fmt(it.lossPerUnit)} ${cur}` : `سود روی خرید ${fa(it.marginPct)}٪`}</span>
        </div>
      </div>
      <div class="tp-at-risk-new">
        <label class="form-label" style="font-size:10.5px;margin-bottom:2px">قیمت پیشنهادی (${fa(it.targetPct)}٪ سود روی خرید)</label>
        <input type="text" inputmode="numeric" class="form-input tp-risk-price" data-risk-id="${Number(it.id)}" value="${fmt(it.suggestedPrice)}" dir="ltr">
      </div>
    </div>`).join('');
  openModal('🛡 کالاهای در خطر ضرر — اصلاح یک‌کلیکی قیمت فروش', `
    <div class="tp-at-risk-modal">
      <p style="font-size:12px;color:var(--text2);margin-bottom:10px;line-height:1.7">این کالاها نسبت به <strong>قیمت جایگزینی امروز</strong> در خطر زیان یا کمتر از حداقل سود روی خرید هستند. قیمت پیشنهادی با گرد کردن رو به بالا محاسبه شده و قبل از اعمال قابل ویرایش است.</p>
      <div class="tp-at-risk-list">${rowsHtml}</div>
    </div>
  `, [
    { label: `✓ اعمال قیمت‌های انتخاب‌شده (${fa(items.length)})`, cls: 'btn-primary', action: '_applyAtRiskPrices()' },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

async function _applyAtRiskPrices() {
  if (_teamAccessSession() || !_canViewFinanceMargin()) return;
  const rows = [...document.querySelectorAll('.tp-at-risk-row')];
  const changes = [];
  for (const row of rows) {
    const cb = row.querySelector('.tp-risk-cb');
    if (!cb || !cb.checked) continue;
    const id = Number(row.dataset.riskId);
    const raw = enDigits(String(row.querySelector('.tp-risk-price')?.value || '').replace(/[,٬،\s]/g, ''));
    const nextPrice = Number(raw);
    if (!Number.isSafeInteger(nextPrice) || nextPrice <= 0) {
      showToast('یکی از قیمت‌های پیشنهادی نامعتبر است', 'error');
      row.querySelector('.tp-risk-price')?.focus();
      return;
    }
    const pt = (_db.package_types || []).find(x => Number(x.id) === id);
    if (!pt) continue;
    if (Number(pt.price) !== nextPrice) changes.push({ pt, prevPrice: Number(pt.price) || 0, nextPrice });
  }
  if (!changes.length) {
    closeModal();
    showToast('تغییری برای اعمال انتخاب نشد', 'info');
    return;
  }
  // هر پیام «بازگردانی» عکس قیمت‌های همان اصلاح را نگه می‌دارد؛ اصلاح بعدی یا به‌روز شدن صفحه آن را عوض نمی‌کند.
  const undo = { workspace: window._activeDBKey, items: changes.map(c => ({ id: c.pt.id, from: c.prevPrice, to: c.nextPrice, history: Array.isArray(c.pt.price_history) ? c.pt.price_history.slice() : null })) };
  for (const c of changes) {
    if (typeof _recordPkgPriceHistory === 'function') _recordPkgPriceHistory(c.pt, c.prevPrice, c.nextPrice, 'اصلاح کالاهای در خطر ضرر');
    c.pt.price = c.nextPrice;
    _stampPkgType(c.pt);
  }
  closeModal();
  _tpShowActionToast(`قیمت فروش ${fa(changes.length)} کالا اصلاح شد ✓`, 'بازگردانی', () => _undoAtRiskPrices(undo), 15000);
  await _persistPkgTypePrices(changes.map(c => c.pt));
}

// زمان ویرایش همیشه از قبلی جلوتر است؛ وگرنه با ساعت عقب گوشی، سرور ویرایش را کنار می‌گذارد و قیمت قبلی برمی‌گردد.
function _stampPkgType(pt) {
  pt.updated_at = new Date(Math.max(Date.now(), (Date.parse(pt.updated_at || '') || 0) + 1)).toISOString();
}

async function _persistPkgTypePrices(rows) {
  rows.forEach(pt => _enqueueDurableBusinessDelta('package_types', pt, 'upsert'));
  _save(true, { urgent: true });
  PKG_TYPES = await window.api.packageTypes.getAll();
  if (currentPage === 'suppliers') await renderSuppliers(currentSuppliersSearch());
  try { await _syncToServer(); } catch (_) {}
}

async function _undoAtRiskPrices(undo) {
  if (!undo?.items?.length) return;
  if (undo.workspace !== window._activeDBKey) { showToast('این اصلاح برای میزکار دیگری بود؛ اول به همان میزکار برگرد', 'error'); return; }
  const restored = [];
  let skipped = 0;
  for (const item of undo.items) {
    const pt = (_db.package_types || []).find(x => String(x.id) === String(item.id));
    if (!pt || Number(pt.price) !== item.to) { skipped++; continue; } // بعد از اصلاح، دستی عوض یا حذف شده
    pt.price = item.from;
    if (item.history) pt.price_history = item.history; else delete pt.price_history;
    _stampPkgType(pt);
    restored.push(pt);
  }
  if (restored.length) await _persistPkgTypePrices(restored);
  showToast(!restored.length ? 'قیمت این کالاها بعد از اصلاح دوباره عوض شده و برگردانده نشد'
    : skipped ? `قیمت ${fa(restored.length)} کالا برگشت؛ ${fa(skipped)} کالا بعداً عوض شده بود و دست نخورد` : 'قیمت‌های قبلی بازگردانده شد ✓', restored.length ? 'success' : 'error');
}

function _supplierPriceListAgeInfo(s, todayJalali = null) {
  const jDate = String(s?.price_list_updated_jalali || '').trim();
  const iso = String(s?.price_list_updated_at || '').trim();
  if (!jDate && !iso) return null;
  let days = null;
  if (iso) {
    const ms = Date.parse(iso);
    if (Number.isFinite(ms)) days = Math.max(0, Math.floor((Date.now() - ms) / 86400000));
  }
  if (days == null && jDate && typeof _jalaliToGregorian === 'function') {
    try {
      const today = todayJalali || (typeof _todayJalali === 'function' ? _formatJalali(..._todayJalali()) : '');
      const p1 = _jalaliParse(jDate), p2 = _jalaliParse(today);
      if (p1 && p2) {
        const g1 = _jalaliToGregorian(p1[0], p1[1], p1[2]);
        const g2 = _jalaliToGregorian(p2[0], p2[1], p2[2]);
        days = Math.max(0, Math.round((Date.UTC(g2[0], g2[1] - 1, g2[2]) - Date.UTC(g1[0], g1[1] - 1, g1[2])) / 86400000));
      }
    } catch (_) {}
  }
  const limitDays = Number(s?.price_validity_days) > 0
    ? Number(s.price_validity_days)
    : (typeof _belowCostPolicy === 'function' ? _belowCostPolicy().validityDays : 14);
  return { date: jDate || iso.slice(0, 10), days, limitDays, stale: days != null && days >= limitDays };
}

async function saveCatalogSupplier(id, value) {
  if (!_priceAllowed() || (value && !_isSupplierAvailableForEntry(value))) return;
  const pt = _db.package_types.find(item => String(item.id) === String(id));
  if (!pt || pt.item_kind === 'service') return;
  if (value) pt.supplier_id = Number(value);
  else delete pt.supplier_id;
  pt.updated_at = new Date().toISOString();
  await _stockAfterChange('تأمین‌کننده اصلی ذخیره شد');
}

function setPriceSupplierFilter(value) {
  _priceSupplierFilter = value;
  _suppliersListRenderKey = '';
  renderSuppliers(currentSuppliersSearch());
}

function _priceAllowed() {
  return !_teamAccessSession() && _suppliersModuleOn() && _canViewFinanceMargin();
}

function _priceUndoAvailable() {
  return _priceAllowed() && _priceUndo?.workspace === window._activeDBKey && _priceUndo?.db === _db;
}

function _priceName(value) {
  return _serviceLabelKey(value).replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15));
}

function _priceSku(value) {
  return _normalizeCatalogSku(value).toLowerCase();
}

function _priceMatch(row, types, supplier) {
  const sku = _priceSku(row.sku);
  const name = _priceName(row.name);
  const products = types.filter(pt => !pt.archived && pt.item_kind !== 'service');
  const codes = sku ? products.filter(pt => _priceSku(pt.sku) === sku) : [];
  const names = products.filter(pt => _priceName(pt.label) === name);
  const matches = codes.length ? codes : names;
  const own = matches.filter(pt => String(pt.supplier_id) === String(supplier));
  const candidates = own.length ? own : matches;
  const match = candidates.length === 1 ? candidates[0] : null;
  const conflict = !match || (codes.length > 1 && own.length !== 1) || (match.supplier_id && String(match.supplier_id) !== String(supplier))
    || (sku && match.sku && _priceSku(match.sku) !== sku)
    || (codes.length && names.length && !names.includes(match));
  const words = name.split(' ').filter(word => word.length > 1);
  const similar = products.find(pt => String(pt.supplier_id) === String(supplier)
    && words.some(word => _priceName(pt.label).includes(word)))
    || products.find(pt => words.some(word => _priceName(pt.label).includes(word)));
  return { match: conflict ? null : match, suggestion: match || candidates[0] || similar,
    reason: codes.length ? 'کد دقیق' : names.length ? 'نام دقیق' : 'پیشنهاد مشابه' };
}

function _priceAmount(value, from, to) {
  const text = String(value ?? '').trim().replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15));
  if (!/^(?:\d+|\d{1,3}(?:[,٬، ]\d{3})+)$/.test(text)) return 0;
  const amount = Number(text.replace(/[,٬، ]/g, ''));
  if (!Number.isSafeInteger(amount)) return 0;
  const result = from === to ? amount : from === 'rial' ? amount / 10 : amount * 10;
  return Number.isSafeInteger(result) && result > 0 && result <= 1e13 ? result : 0;
}

function _parseSupplierPriceText(rawText, targetCurrency = '') {
  const lines = String(rawText || '')
    .split(/\r?\n|(?:\s+\/\s+)/)
    .map(l => l.trim())
    .filter(Boolean);
  const out = [];
  const rejected = [];
  const nonProductRe = /^(?:شماره\s*(?:پیگیری|رهگیری|کارت|حساب|تماس|تلفن|موبایل)|کد\s*(?:پیگیری|رهگیری)|تلفن|موبایل|تماس|تاریخ|ساعت|آدرس|شبا)(?:\s|[:：\-–=]|$)/u;
  const amtRe = /([-−–])?\s*(\d[\d,٬،.\u066B]*)\s*(میلیون|ملیون|هزار)?\s*(تومان|تومن|ریال|ت)?\s*$/;
  for (const rawLine of lines) {
    let line = rawLine
      .replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15))
      .replace(/^[\s•·▪▫✅🔹🔸⚡📌\-–—*]+/, '')
      .replace(/^\d{1,3}\s*[).\-–]\s+/, '')
      .trim();
    if (!line) continue;
    if (nonProductRe.test(line)) {
      rejected.push({ line: rawLine, reason: 'متن غیرکالایی' });
      continue;
    }
    const m = amtRe.exec(line);
    if (!m) {
      rejected.push({ line: rawLine, reason: 'بدون مبلغ معتبر' });
      continue;
    }
    const signBefore = m[1] || '';
    const charBeforeSign = m.index > 0 ? line[m.index - 1] : '';
    const isNegative = signBefore && (m.index === 0 || /[\s:：=،,]/.test(charBeforeSign)) && !/\s[-–]\s+\d/.test(line.slice(Math.max(0, m.index - 1), m.index + m[0].length));
    if (isNegative) {
      rejected.push({ line: rawLine, reason: 'مبلغ منفی نامعتبر است' });
      continue;
    }
    const numStr = m[2].replace(/[,٬،]/g, '').replace(/\u066B/g, '.');
    const baseNum = Number(numStr);
    if (!Number.isFinite(baseNum) || baseNum <= 0) {
      rejected.push({ line: rawLine, reason: 'مبلغ باید بیشتر از صفر باشد' });
      continue;
    }
    const scaleWord = m[3] || '';
    const curWord = m[4] || '';
    const explicitCurrency = curWord === 'ریال' ? 'rial' : (/^(?:تومان|تومن|ت)$/.test(curWord) ? 'toman' : '');
    const mult = /میلیون|ملیون/.test(scaleWord) ? 1e6 : /هزار/.test(scaleWord) ? 1e3 : 1;
    let price = Math.round(baseNum * mult);
    let note = '';
    if (explicitCurrency && targetCurrency && explicitCurrency !== targetCurrency) {
      if (explicitCurrency === 'rial' && targetCurrency === 'toman') {
        price = Math.round(price / 10);
        note = 'تبدیل خودکار از ریال به تومان';
      } else if (explicitCurrency === 'toman' && targetCurrency === 'rial') {
        price = price * 10;
        note = 'تبدیل خودکار از تومان به ریال';
      }
    }
    if (!Number.isSafeInteger(price) || price <= 0 || price > 1e13) {
      rejected.push({ line: rawLine, reason: 'مبلغ خارج از محدوده مجاز' });
      continue;
    }
    let rest = line.slice(0, m.index)
      .replace(/(?:^|\s)(?:قیمت|فی|شد|شده|جدید|نرخ)\s*[:：\-–—=]*\s*$/u, '')
      .replace(/[:：\-–—=،,]+\s*$/u, '')
      .trim();
    let sku = '';
    const skuPrefix = rest.match(/^(?:کد\s*[:：]?\s*)?([A-Za-z0-9][A-Za-z0-9\-_]{1,20})\s+(.+)$/);
    if (skuPrefix && /\d/.test(skuPrefix[1])) {
      sku = skuPrefix[1].trim();
      rest = skuPrefix[2].trim();
    } else {
      const skuTag = rest.match(/(?:^|\s)کد\s*[:：]?\s*([A-Za-z0-9][A-Za-z0-9\-_]{1,20})/);
      if (skuTag && /\d/.test(skuTag[1])) {
        sku = skuTag[1].trim();
        rest = rest.replace(skuTag[0], '').replace(/\s{2,}/g, ' ').trim();
      } else {
        const alphaNumSku = rest.match(/\b([A-Za-z][A-Za-z0-9\-_]{1,20})\b/);
        if (alphaNumSku && /\d/.test(alphaNumSku[1])) {
          sku = alphaNumSku[1].trim();
        }
      }
    }
    const name = rest.replace(/^[:：\-–—=\s]+|[:：\-–—=\s]+$/g, '').trim();
    if (!name && !sku) {
      rejected.push({ line: rawLine, reason: 'نام کالا مشخص نیست' });
      continue;
    }
    out.push({ sku, name: name || sku, price: String(price), unit: '', ...(explicitCurrency ? { explicitCurrency } : {}), ...(note ? { note } : {}) });
  }
  out.rejected = rejected;
  return out;
}

function _pricePlan(row, pt, options) {
  const amount = _priceAmount(row.price, options.currency, options.account);
  const purchase = options.kind === 'buy';
  const catalogBuy = Number(pt?.buy_price) || 0;
  const lastBuy = (!catalogBuy && pt?.id != null && typeof _lastPurchasePrices === 'function')
    ? Number(_lastPurchasePrices().get(String(pt.id))?.price || 0)
    : 0;
  const repBuy = (!catalogBuy && !lastBuy) ? Number(pt?.replacement_cost || 0) : 0;
  const oldBuy = catalogBuy || lastBuy || repBuy;
  const oldBuySource = catalogBuy ? 'کاتالوگ' : lastBuy ? 'آخرین خرید' : repBuy ? 'جایگزینی' : '';
  const oldSale = Number(pt?.price) || 0;
  const buy = purchase ? amount : oldBuy;
  let sale = purchase ? oldSale : amount;
  const warnings = [];
  if (row.unsure) warnings.push('خواندن نام، کد یا قیمت نیاز به بررسی دارد');
  if (pt && !pt.supplier_id) warnings.push('تأمین‌کننده اصلی برای این کالا ثبت می‌شود');
  if (pt && _priceName(row.name) !== _priceName(pt.label)) warnings.push('نام فایل با نام فعلی فرق دارد');
  if (pt && row.sku && !pt.sku) warnings.push('کد فایل روی کالا ثبت می‌شود');
  if (row.currency && row.currency !== 'unknown' && row.currency !== options.currency)
    warnings.push('واحد پول روی فایل با انتخاب شما فرق دارد');
  if (purchase && options.auto) {
    const factor = options.auto === 'keep' ? oldSale / oldBuy : 1 + options.profit / 100;
    sale = Math.round(buy * factor / options.round) * options.round;
  }
  const old = purchase ? oldBuy : oldSale;
  const change = old ? (amount / old - 1) * 100 : null;
  if (old && (amount > old * 1.5 || amount < old * 0.5)) warnings.push('تغییر بیش از ۵۰٪');
  if (old && (amount >= old * 9 || amount <= old / 9)) warnings.push('احتمال اشتباه ریال و تومان یا صفر اضافه');
  if (pt && !old) warnings.push('قیمت قبلی ثبت نشده');
  if (pt && purchase && options.auto && oldSale && (sale > oldSale * 1.5 || sale < oldSale / 2))
    warnings.push('تغییر فروش بیش از ۵۰٪');
  if (pt && row.unit && pt.unit) {
    const unit = _svcImportUnit(row.unit);
    if (unit.unit !== pt.unit || (unit.unit === 'custom' && unit.unit_label !== pt.unit_label))
      warnings.push('واحد کالا را بررسی کن');
  }
  if (pt?.supplier_id && String(pt.supplier_id) !== String(options.supplier))
    warnings.push('تأمین‌کننده اصلی عوض می‌شود');
  if (pt && row.sku && pt.sku && _priceSku(row.sku) !== _priceSku(pt.sku))
    warnings.push('کد متفاوت است. کد فعلی حفظ می‌شود');
  const error = !amount ? 'مبلغ نامعتبر یا تبدیل غیردقیق'
    : !row.name || row.sku.length > 40 || row.kind === 'service' ? 'نام، کد یا نوع کالا را بررسی کن'
    : !Number.isSafeInteger(sale) || sale > 1e13 || (options.auto && sale <= 0)
      ? 'قیمت فروش قابل محاسبه نیست. سود دلخواه را انتخاب کن' : '';
  return { buy, sale, oldBuy, oldBuySource, change, warnings, error };
}

function _pricePrepare(items, types, options) {
  const counts = new Map();
  const rows = items.map(item => {
    const row = { ...item, name: String(item.name ?? '').trim(), sku: String(item.sku ?? '').trim() };
    if (typeof item.sku === 'number' && (!Number.isSafeInteger(item.sku) || row.sku.length > 15))
      row.unsure = true;
    const { match, suggestion, reason } = _priceMatch(row, types, options.supplier);
    const target = match ? String(match.id) : '';
    if (target) counts.set(target, (counts.get(target) || 0) + 1);
    return { ...row, target, reason, suggestion, plan: _pricePlan(row, match, options) };
  });
  for (const row of rows) {
    if (counts.get(row.target) > 1) row.plan.warnings.push('چند ردیف برای همین کالا');
    row.checked = !!row.target && !row.plan.error && !row.plan.warnings.length;
  }
  return rows;
}

function _priceApply(types, rows, options, nextId, stamp) {
  const before = new Map();
  const after = new Map();
  const names = new Set(types.map(pt => _serviceMergeKey(pt.label)));
  const codes = new Set(types.flatMap(pt => [_skuKey(pt.sku), _skuKey(pt.barcode)]).filter(Boolean));
  for (const row of rows.filter(row => row.checked)) {
    const old = types.find(pt => String(pt.id) === row.target);
    const plan = _pricePlan(row, old, options);
    if (plan.error || (row.target && (!old || old.archived || old.item_kind === 'service')))
      throw Error(plan.error || 'کالای انتخاب‌شده در دسترس نیست');
    if (old && before.has(row.target)) throw Error('برای هر کالا فقط یک ردیف انتخاب کن');
    const code = _skuKey(row.sku);
    if (!old && !_serviceMergeKey(row.name)) throw Error('نام کالا معتبر نیست');
    if (!old && names.has(_serviceMergeKey(row.name))) throw Error('نام تکراری است. کالای موجود را انتخاب کن');
    if (code && !old?.sku && codes.has(code) && _skuKey(old?.barcode) !== code) throw Error('کد تکراری است. کالای موجود را انتخاب کن');
    const id = old ? old.id : nextId();
    const pt = old ? { ...old } : {
      id, key: 'pt' + id, label: row.name, color: '#7c6af7', item_kind: 'product',
      unit: 'count', ..._svcImportUnit(row.unit || 'عدد'), price: 0
    };
    if (old) before.set(String(id), structuredClone(old));
    if (!pt.sku && row.sku) pt.sku = _normalizeCatalogSku(row.sku);
    if (code) codes.add(code);
    names.add(_serviceMergeKey(pt.label));
    pt.supplier_id = options.supplier;
    if (options.kind === 'buy') {
      pt.buy_price = plan.buy;
      pt.replacement_cost = plan.buy;
      pt.replacement_cost_updated_at = stamp;
    }
    if (options.kind === 'sale' || options.auto) {
      _recordPkgPriceHistory(pt, pt.price, plan.sale, 'لیست تأمین‌کننده');
      pt.price = plan.sale;
    }
    if (row.image) pt.image = row.image;
    pt.updated_at = stamp;
    after.set(String(id), pt);
  }
  const result = types.map(pt => after.get(String(pt.id)) || pt);
  for (const [id, pt] of after) if (!before.has(id)) result.push(pt);
  return { result, before, after: structuredClone(after) };
}

function _priceRestore(types, undo, stamp) {
  const removed = [];
  const result = [];
  for (const pt of types) {
    const id = String(pt.id);
    if (!undo.after.has(id)) result.push(pt);
    else if (undo.before.has(id)) result.push({ ...undo.before.get(id), updated_at: stamp });
    else removed.push(pt.id);
  }
  for (const [id, saved] of undo.after) {
    if (JSON.stringify(types.find(pt => String(pt.id) === id)) !== JSON.stringify(saved))
      throw Error('کالا بعد از ثبت تغییر کرده است. ابتدا تغییرات را بررسی کن');
  }
  return { result, removed };
}

function _priceActive(session) {
  return session && session === _priceSession && session.db === _db &&
    session.workspace === window._activeDBKey && _priceAllowed() && session.box.isConnected;
}

function _priceMessage(text) {
  showToast(text, 'error');
}

async function openSupplierPrices(presetSupplierId = null) {
  if (!_priceAllowed()) return;
  _closeSupCatToolsMenu();
  const db = _db;
  try {
    await _tpEnsureChunk('app-finance.js');
    if (!await _ensureDocumentParts(['package_types']) || !_tpPartLoaded('package_types') ||
        db !== _db || !_priceAllowed() || window._initialServerLoadPending) throw Error();
  } catch {
    return _priceMessage('کاتالوگ کامل بارگیری نشد. دوباره تلاش کن');
  }
  const currency = _mainCurrency();
  if (!['ریال', 'تومان'].includes(currency)) return _priceMessage('واحد حساب باید تومان یا ریال باشد');
  const initialSupplier = presetSupplierId != null && presetSupplierId !== '' ? String(presetSupplierId) : _priceSupplierFilter;
  openModal('📄 ورود و آپدیت از لیست قیمت تأمین‌کننده', `<div id="price-import" class="price-import">
    <div class="price-source-tabs" role="tablist" aria-label="روش ورود قیمت">
      <button type="button" class="price-source-tab is-active" data-src-mode="file" role="tab" aria-selected="true">📄 فایل (PDF / اکسل / عکس)</button>
      <button type="button" class="price-source-tab" data-src-mode="text" role="tab" aria-selected="false">💬 متن پیام (واتساپ / تلگرام)</button>
    </div>
    <div class="price-fields">
      <label>تأمین‌کننده<select name="supplier" class="form-select"><option value="">انتخاب کن</option>${_supplierPickerOptionsHtml(initialSupplier)}</select></label>
      <label>واحد پول<select name="currency" class="form-select"><option value="">انتخاب کن</option><option value="toman"${currency === 'تومان' ? ' selected' : ''}>تومان</option><option value="rial"${currency === 'ریال' ? ' selected' : ''}>ریال</option></select></label>
      <label>نوع قیمت<select name="kind" class="form-select"><option value="buy">قیمت خرید</option><option value="sale">قیمت فروش</option></select></label>
      <label data-file-wrap>فایل<input type="file" name="file" class="form-input" accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.csv"></label>
    </div>
    <div class="price-text-wrap" data-text-wrap hidden>
      <label class="form-label" for="price-paste-text">متن لیست یا پیام تغییر قیمت تأمین‌کننده (هر خط یک کالا)</label>
      <textarea id="price-paste-text" name="pasteText" class="form-textarea" rows="5" placeholder="مثلاً:&#10;دریل ۷۵۰ وات شد ۲٬۶۵۰٬۰۰۰&#10;الکترود E6013 - ۱۹۵ هزار&#10;صفحه برش ۱۱۵: ۸۵٬۰۰۰ تومان"></textarea>
    </div>
    <div class="price-brand-hint" data-brand-hint hidden></div>
    <div class="price-fields" data-sale>
      <label>آپدیت خودکار قیمت فروش<select name="auto" class="form-select"><option value="">خاموش</option><option value="keep">حفظ درصد سود قبلی</option><option value="profit">درصد سود روی خرید</option></select></label>
      <label>درصد سود<input type="text" name="profit" inputmode="decimal" data-num min="0" value="20" class="form-input"></label>
      <label>گرد کردن به ${currency}<select name="round" class="form-select"><option value="1000">۱٬۰۰۰</option><option value="5000">۵٬۰۰۰</option><option value="10000">۱۰٬۰۰۰</option></select></label>
      <label class="price-save-margin" data-save-margin hidden><input type="checkbox" name="saveMargin"> <span>ذخیره این درصد سود به‌عنوان قانون پیش‌فرض این برند</span></label>
    </div>
    <div data-source></div>
    <p data-source-note>واحد حساب ${currency} است. برای خواندن عکس و PDF، تصویر صفحه‌های انتخابی به هوش مصنوعی ارسال می‌شود.</p>
    <button class="btn btn-primary" data-preview>پیش‌نمایش</button>
    <div data-list></div>
  </div>`, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
  const box = document.getElementById('price-import');
  const session = _priceSession = { box, db, workspace: window._activeDBKey, currency, mode: 'file' };
  const observer = new MutationObserver(() => {
    if (box.isConnected) return;
    observer.disconnect();
    session.pdf?.destroy();
    if (_priceSession === session) _priceSession = null;
  });
  observer.observe(document.body, { childList: true, subtree: true });
  const field = name => box.querySelector(`[name="${name}"]`);
  session.field = field;
  const list = box.querySelector('[data-list]');
  const source = box.querySelector('[data-source]');
  const button = box.querySelector('[data-preview]');
  const brandHint = box.querySelector('[data-brand-hint]');
  const saveMarginWrap = box.querySelector('[data-save-margin]');
  const applyBrandPreset = () => {
    const sid = field('supplier').value;
    const sup = sid ? (_db.students || []).find(s => String(s.id) === String(sid)) : null;
    const rule = _supplierMarginRule(sup);
    const plInfo = _supplierPriceListAgeInfo(sup);
    if (rule.pct > 0) {
      field('auto').value = 'profit';
      field('profit').value = String(rule.pct);
      field('round').value = String(rule.round);
    } else {
      field('auto').value = '';
    }
    if (field('saveMargin')) field('saveMargin').checked = false;
    const parts = [];
    if (rule.pct > 0) parts.push(`📈 قانون سود پیش‌فرض این برند: +${fa(rule.pct)}٪ روی خرید (قابل تغییر در همین نوبت)`);
    if (plInfo) parts.push(`📋 آخرین آپدیت لیست قیمت: ${DateService.disp(plInfo.date)}${plInfo.days != null && plInfo.days > 0 ? ` (${_supDaysAgo(plInfo.days)})` : ''}`);
    brandHint.textContent = parts.join(' · ');
    brandHint.hidden = !parts.length;
  };
  const refresh = () => {
    list.replaceChildren();
    session.rows = null;
    const isText = session.mode === 'text';
    const fileWrap = box.querySelector('[data-file-wrap]');
    const textWrap = box.querySelector('[data-text-wrap]');
    const noteEl = box.querySelector('[data-source-note]');
    if (fileWrap) fileWrap.hidden = isText;
    if (textWrap) textWrap.hidden = !isText;
    if (source) source.hidden = isText;
    if (noteEl) {
      noteEl.textContent = isText
        ? `واحد حساب ${currency} است. متن پیام بدون ارسال به بیرون و روی همین دستگاه خوانده می‌شود.`
        : `واحد حساب ${currency} است. برای خواندن عکس و PDF، تصویر صفحه‌های انتخابی به هوش مصنوعی ارسال می‌شود.`;
    }
    const saleHidden = field('kind').value === 'sale';
    box.querySelector('[data-sale]').hidden = saleHidden;
    field('profit').disabled = field('auto').value !== 'profit';
    field('round').disabled = !field('auto').value;
    if (saveMarginWrap) saveMarginWrap.hidden = saleHidden || field('auto').value !== 'profit';
  };
  box.querySelectorAll('[data-src-mode]').forEach(tabBtn => {
    tabBtn.addEventListener('click', () => {
      session.mode = tabBtn.dataset.srcMode === 'text' ? 'text' : 'file';
      box.querySelectorAll('[data-src-mode]').forEach(b => {
        const on = b.dataset.srcMode === session.mode;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      refresh();
      if (session.mode === 'text') field('pasteText')?.focus();
    });
  });
  applyBrandPreset();
  refresh();
  box.onchange = event => {
    if (list.contains(event.target)) return;
    if (event.target === field('supplier')) applyBrandPreset();
    refresh();
    if (event.target === field('file')) {
      source.replaceChildren();
      session.file = field('file').files[0];
      session.pdf?.destroy();
      session.pdf = null;
      session.sheets = null;
      if (session.file) _priceReadSource(session, source, button);
    }
    if (event.target.name === 'sheet') _priceColumns(session, source);
  };
  button.onclick = async () => {
    if (!_priceActive(session) || button.disabled) return;
    refresh();
    const supplier = field('supplier').value;
    const currency = field('currency').value;
    const kind = field('kind').value;
    const auto = kind === 'buy' ? field('auto').value : '';
    const isText = session.mode === 'text';
    const rawPaste = isText ? String(field('pasteText')?.value || '').trim() : '';
    if (!supplier || !_isSupplierAvailableForEntry(supplier) || !currency || (!isText && !session.file) || (isText && !rawPaste))
      return _priceMessage(isText ? 'تأمین‌کننده، واحد پول و متن پیام قیمت را وارد کن' : 'تأمین‌کننده، واحد پول و فایل را انتخاب کن');
    const profit = enDigits(field('profit').value.trim()).replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) & 15)).replace('٫', '.');
    if (auto === 'profit' && (!/^\d+(?:\.\d+)?$/.test(profit) || Number(profit) > 1000))
      return _priceMessage('درصد سود را بررسی کن');
    session.options = { supplier: Number(supplier), currency, kind, auto, profit: Number(profit),
      round: Number(field('round').value), account: session.currency === 'ریال' ? 'rial' : 'toman' };
    button.disabled = true;
    const controls = [...box.querySelectorAll('input,select,textarea')].filter(el => !el.disabled);
    controls.forEach(el => { el.disabled = true; });
    try {
      const items = isText
        ? _parseSupplierPriceText(rawPaste, currency)
        : (session.sheets ? _priceSheetRows(session) : await _priceImages(session, button));
      if (!_priceActive(session)) return;
      if (!items.length) throw Error('ردیف معتبری برای بررسی پیدا نشد');
      if (items.length > 2000) throw Error('حداکثر ۲۰۰۰ ردیف در هر نوبت. فایل را به چند بخش تقسیم کن');
      session.snapshot = JSON.stringify(_db.package_types);
      session.rows = _pricePrepare(items, _db.package_types, session.options);
      _pricePreview(session, list);
      if (isText && Array.isArray(items.rejected) && items.rejected.length) {
        const warn = document.createElement('div');
        warn.className = 'tp-floor-alert is-warn';
        warn.textContent = `⚠️ ${fa(items.rejected.length)} خط نامعتبر یا بدون قیمت نادیده گرفته شد (${items.rejected.slice(0, 3).map(r => r.reason).join('، ')})`;
        list.prepend(warn);
      }
    } catch (error) {
      _priceMessage(error.importText || error.message || 'خواندن فایل ممکن نشد');
    } finally {
      button.disabled = false;
      button.textContent = 'پیش‌نمایش';
      controls.forEach(el => { el.disabled = false; });
    }
  };
  refresh();
}

async function _priceReadSource(session, source, button) {
  const file = session.file;
  button.disabled = true;
  try {
    if (file.size > 12 * 1024 * 1024) throw Error('حداکثر حجم فایل ۱۲ مگابایت است');
    if (/\.pdf$/i.test(file.name)) {
      const pdfjs = await import(_tpFileUrl('pdf.min.mjs'));
      pdfjs.GlobalWorkerOptions.workerSrc = _tpFileUrl('pdf.worker.min.mjs');
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false,
        useWasm: false, useSystemFonts: true }).promise;
      if (!_priceActive(session) || file !== session.file) return pdf.destroy();
      session.pdf = pdf;
      source.innerHTML = `<label>صفحه‌های دلخواه از ${fa(pdf.numPages)} صفحه (مثلاً ۲-۴، ۷)
        <input class="form-input" name="pages" dir="ltr" placeholder="2-4,7"></label>`;
    } else if (/\.(xlsx|csv)$/i.test(file.name)) {
      const { sheets } = await _importReadFiles([file], _svcImportHeaderMap);
      if (!_priceActive(session) || file !== session.file) return;
      session.sheets = sheets;
      source.innerHTML = `<label>برگه<select class="form-select" name="sheet">${sheets.map((sheet, i) =>
        `<option value="${i}">${escapeHtml(sheet.name)}</option>`).join('')}</select></label><div class="price-fields" data-columns></div>`;
      _priceColumns(session, source);
    } else if (!/\.(jpe?g|png|webp)$/i.test(file.name)) throw Error('فرمت فایل پشتیبانی نمی‌شود');
  } catch (error) {
    if (session.file === file) {
      session.file = null;
      _priceMessage(error.importText || error.message || 'فایل خوانده نشد');
    }
  } finally {
    if (session.file === file || !session.file) button.disabled = false;
  }
}

function _priceColumns(session, source) {
  const rows = session.sheets[Number(session.field('sheet').value)].rows;
  const index = Math.max(0, _svcImportHeaderIndex(rows));
  const header = rows[index] || [];
  const map = _svcImportHeaderMap(header) || {};
  if (map.price < 0 && map.buy_price >= 0) map.price = map.buy_price;
  const priceColumns = [map.price, map.buy_price, map.partner_price].filter(i => i >= 0);
  if (new Set(priceColumns).size > 1) map.price = -1;
  session.data = rows.slice(index + 1);
  source.querySelector('[data-columns]').innerHTML = [['name', 'نام کالا'], ['sku', 'کد فنی'], ['price', 'مبلغ'], ['unit', 'واحد کالا']]
    .map(([key, title]) => `<label>${title}<select class="form-select" name="${key}"><option value="">انتخاب ستون</option>
      ${header.map((cell, i) => `<option value="${i}" ${map[key] === i ? 'selected' : ''}>${escapeHtml(String(cell || i + 1))}</option>`).join('')}</select></label>`).join('');
}

function _priceSheetRows(session) {
  const fields = ['name', 'sku', 'price', 'unit'];
  const columns = fields.map(key => session.field(key).value);
  const selected = columns.filter(Boolean);
  if (!columns[0] || !columns[2] || new Set(selected).size !== selected.length)
    throw Error('ستون نام و مبلغ را جداگانه انتخاب کن');
  return session.data.map(row => Object.fromEntries(fields.map((key, i) => [key, row[columns[i]] ?? ''])))
    .filter(row => String(row.name).trim() || row.sku || row.price);
}

function _pricePages(input, count) {
  const pages = new Set();
  const text = input.trim().replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15));
  for (const part of text.split(/[,،]/)) {
    const range = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(part.trim());
    const start = Number(range?.[1]);
    const end = Number(range?.[2] || start);
    if (!start || end < start || end > count) throw Error('شماره صفحه‌ها را بررسی کن');
    for (let page = start; page <= end; page++) {
      pages.add(page);
      if (pages.size > 10) throw Error('در هر نوبت حداکثر ۱۰ صفحه انتخاب کن');
    }
  }
  return [...pages];
}

async function _pricePageCanvas(session, number) {
  const canvas = document.createElement('canvas');
  if (session.pdf) {
    const page = await session.pdf.getPage(number);
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 2400 / Math.max(size.width, size.height) });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    page.cleanup();
  } else {
    const image = await createImageBitmap(session.file);
    const scale = Math.min(1, 2400 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
  }
  return canvas;
}

async function _priceImages(session, button) {
  const pages = session.pdf ? _pricePages(session.field('pages').value, session.pdf.numPages) : [1];
  await _tpEnsureChunk('app-ai.js');
  const items = [];
  for (const page of pages) {
    if (!_priceActive(session)) return [];
    button.textContent = `خواندن صفحه ${fa(page)}…`;
    const canvas = await _pricePageCanvas(session, page);
    const image = canvas.toDataURL('image/jpeg', 0.9);
    if (!_priceActive(session)) return [];
    const result = await _aiJob('/catalog-from-image', { image }, () => _priceActive(session));
    if (!result.ok || !result.body?.items?.length) throw Error(`صفحه ${fa(page)} خوانده نشد. دوباره تلاش کن`);
    items.push(...result.body.items.map(row => ({ ...row, page, currency: result.body.currency })));
  }
  return items;
}

function _pricePreview(session, list) {
  const types = _db.package_types.filter(pt => !pt.archived && pt.item_kind !== 'service');
  const targets = document.createElement('select');
  targets.className = 'form-select';
  targets.setAttribute('aria-label', 'مقصد ردیف');
  targets.innerHTML = '<option value="">ثبت به‌عنوان کالای جدید</option>' + types.map(pt =>
    `<option value="${pt.id}">آپدیت ${escapeHtml(pt.label)} · ${escapeHtml(pt.sku || 'بدون کد')}</option>`).join('');
  list.innerHTML = `<h3>پیش‌نمایش به ${session.currency}</h3>
    <p>کالاهای جدید و ردیف‌های زرد را بعد از بررسی تیک بزن. برای تغییر مقصد، کالا را از فهرست انتخاب کن.</p>
    <div class="price-table">${session.rows.map((row, i) => `<article data-row="${i}">
      <label><input type="checkbox" data-check> <strong>${escapeHtml(row.name)}</strong> · <bdi>${escapeHtml(row.sku || 'بدون کد')}</bdi>
        ${escapeHtml(row.unit || '')} ${row.page ? ' · صفحه ' + fa(row.page) : ''}</label>
      <label>مبلغ فایل<input class="form-input" inputmode="numeric" data-amount value="${escapeHtml(String(row.price ?? ''))}"></label>
      <button class="btn btn-ghost" data-target>تغییر مقصد</button>
      <div data-info></div>
      ${row.page ? '<button class="btn btn-ghost" data-crop hidden>📷 انتخاب عکس از صفحه</button><img hidden alt="تصویر انتخاب‌شده">' : ''}
    </article>`).join('')}</div>
    <button class="btn btn-primary" data-apply>تأیید و ثبت موارد انتخاب‌شده</button>`;
  for (const article of list.querySelectorAll('article')) {
    const row = session.rows[Number(article.dataset.row)];
    const check = article.querySelector('[data-check]');
    const amount = article.querySelector('[data-amount]');
    const target = article.querySelector('[data-target]');
    const crop = article.querySelector('[data-crop]');
    const info = article.querySelector('[data-info]');
    check.checked = row.checked;
    const update = () => {
      const pt = types.find(pt => String(pt.id) === row.target);
      const plan = row.plan = _pricePlan(row, pt, session.options);
      if (session.rows.some(other => other !== row && row.target && row.target === other.target))
        plan.warnings.push('چند ردیف برای همین کالا');
      check.disabled = !!plan.error;
      if (check.disabled) check.checked = false;
      row.checked = check.checked;
      if (crop) crop.hidden = !row.checked;
      const change = plan.change == null ? '' : ` · ${fa(Number(plan.change.toFixed(1)))}٪`;
      const buyBasis = plan.oldBuySource && plan.oldBuySource !== 'کاتالوگ' ? ` (${plan.oldBuySource})` : '';
      const suggestion = !pt && row.suggestion ? ' · پیشنهاد برای بررسی ' + escapeHtml(row.suggestion.label) : '';
      info.innerHTML = `<strong>${pt ? '🟡 کالای موجود · ' + escapeHtml(pt.label) + ' · ' + escapeHtml(pt.sku || 'بدون کد') : '🟢 کالای جدید'}${suggestion}</strong>
        <div>خرید ${fmt(plan.oldBuy || 0)}${buyBasis} ← ${fmt(plan.buy)} · فروش ${fmt(pt?.price || 0)} ← ${fmt(plan.sale)}${change}</div>
        ${plan.error || plan.warnings.length ? `<div class="price-warning">⚠️ ${[plan.error, ...plan.warnings].filter(Boolean).join(' · ')}</div>` : ''}`;
    };
    check.onchange = update;
    amount.oninput = () => {
      row.price = amount.value;
      check.checked = false;
      update();
    };
    target.onclick = () => {
      const picker = targets.cloneNode(true);
      picker.value = row.target;
      picker.onchange = () => {
        row.target = picker.value;
        check.checked = false;
        update();
      };
      target.replaceWith(picker);
      picker.focus();
    };
    if (crop) crop.onclick = () => _priceCrop(session, row, article);
    update();
  }
  list.querySelector('[data-apply]').onclick = () => _priceCommit(session);
}

async function _priceCrop(session, row, article) {
  if (!_priceActive(session) || !row.checked) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'price-crop';
  dialog.innerHTML = '<p>روی عکس کالا کادر بکش</p><div></div><button class="btn btn-primary" disabled>تأیید برش</button> <button class="btn btn-ghost">انصراف</button>';
  const [accept, cancel] = dialog.querySelectorAll('button');
  cancel.onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  session.box.append(dialog);
  dialog.showModal();
  try {
    const canvas = await _pricePageCanvas(session, row.page);
    const area = dialog.querySelector('div');
    const outline = document.createElement('span');
    area.append(canvas, outline);
    let start, rect;
    const point = event => {
      const bounds = canvas.getBoundingClientRect();
      return [Math.max(0, Math.min(bounds.width, event.clientX - bounds.left)),
        Math.max(0, Math.min(bounds.height, event.clientY - bounds.top))];
    };
    canvas.onpointerdown = event => {
      canvas.setPointerCapture(event.pointerId);
      start = point(event);
      accept.disabled = true;
    };
    canvas.onpointermove = event => {
      if (!start) return;
      const [x, y] = point(event);
      rect = [Math.min(x, start[0]), Math.min(y, start[1]), Math.abs(x - start[0]), Math.abs(y - start[1])];
      const [left, top, width, height] = rect;
      Object.assign(outline.style, { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' });
      accept.disabled = width < 8 || height < 8;
    };
    canvas.onpointerup = canvas.onpointercancel = () => { start = null; };
    accept.onclick = async () => {
      accept.disabled = true;
      const scale = canvas.width / canvas.getBoundingClientRect().width;
      const [x, y, width, height] = rect.map(value => Math.round(value * scale));
      const cut = document.createElement('canvas');
      cut.width = width;
      cut.height = height;
      cut.getContext('2d').drawImage(canvas, x, y, width, height, 0, 0, width, height);
      try {
        const blob = await new Promise(resolve => cut.toBlob(resolve, 'image/jpeg', 0.94));
        const image = await _compressCatalogItemImage(blob);
        if (!_priceActive(session) || !dialog.open || !row.checked) return;
        row.image = image;
        const thumb = article.querySelector('img');
        thumb.src = image;
        thumb.hidden = false;
        dialog.close();
      } catch {
        accept.disabled = false;
        _priceMessage('برش عکس انجام نشد');
      }
    };
  } catch {
    dialog.close();
    _priceMessage('صفحه باز نشد');
  }
}

function _priceChangedSaleIds(undo) {
  if (!undo?.after) return [];
  const ids = [];
  for (const [id, pt] of undo.after) {
    if (!pt || pt.item_kind === 'service') continue;
    const prev = undo.before?.get(id);
    const oldSale = Number(prev?.price || 0);
    const newSale = Number(pt.price || 0);
    if (newSale > 0 && (!prev || oldSale !== newSale)) ids.push(pt.id);
  }
  return ids;
}

function printLastUpdatedPriceLabels() {
  const ids = Array.isArray(window._lastUpdatedPriceLabelIds) ? window._lastUpdatedPriceLabelIds : [];
  closeModal();
  if (!ids.length) { showToast('کالایی با قیمت فروش جدید برای چاپ اتیکت وجود ندارد', 'info'); return; }
  openCatalogLabelModal(ids);
}

async function _priceCommit(session) {
  if (!_priceActive(session) || !session.rows) return;
  const count = session.rows.filter(row => row.checked).length;
  if (!count) return _priceMessage('حداقل یک ردیف را انتخاب کن');
  if (!await tpConfirm(`قیمت و مشخصات ${fa(count)} کالا طبق پیش‌نمایش ثبت شود؟`)) return;
  if (!_priceActive(session) || !session.rows || !_isSupplierAvailableForEntry(session.options.supplier)
    || session.currency !== _mainCurrency() || session.snapshot !== JSON.stringify(_db.package_types))
    return _priceMessage('کاتالوگ یا تنظیمات تغییر کرده است. پیش‌نمایش تازه بگیر');
  try {
    const nowIso = new Date().toISOString();
    const todayJalali = typeof _todayJalali === 'function' ? _formatJalali(..._todayJalali()) : '';
    const undo = _priceApply(_db.package_types, session.rows, session.options,
      () => _nextId('package_types'), nowIso);
    const sup = (_db.students || []).find(s => String(s.id) === String(session.options.supplier));
    const saveMargin = !!(session.field?.('saveMargin')?.checked && session.options.kind === 'buy' && session.options.auto === 'profit' && session.options.profit > 0);
    const supplierUndo = sup ? {
      id: sup.id,
      prev: {
        price_list_updated_at: sup.price_list_updated_at ?? null,
        price_list_updated_jalali: sup.price_list_updated_jalali ?? '',
        ...(saveMargin ? {
          default_margin_pct: sup.default_margin_pct ?? null,
          default_margin_round: sup.default_margin_round ?? 1000,
        } : {}),
      },
    } : null;
    _priceUndo = { ...undo, db: _db, workspace: session.workspace, supplierUndo };
    _db.package_types = undo.result;
    delete _priceUndo.result;
    if (sup && window.api?.students?.update) {
      await window.api.students.update({
        id: sup.id,
        supplierProfile: true,
        price_list_updated_at: nowIso,
        price_list_updated_jalali: todayJalali,
        ...(saveMargin ? {
          default_margin_pct: session.options.profit,
          default_margin_round: session.options.round || 1000,
        } : {}),
      });
    }
    _priceSession = null;
    closeModal();
    const changedSaleIds = _priceChangedSaleIds(undo);
    window._lastUpdatedPriceLabelIds = changedSaleIds;
    await _stockAfterChange(`${fa(count)} کالا ثبت شد`);
    if (changedSaleIds.length > 0 && typeof openModal === 'function') {
      openModal(`✅ ${fa(count)} کالا ثبت شد`, `
        <p style="font-size:13.5px;line-height:1.8;margin:0 0 8px">
          قیمت فروش <strong>${fa(changedSaleIds.length)} کالا</strong> به‌روز شد. می‌توانید همین الان اتیکت قیمت قفسه آن‌ها را با قیمت جدید چاپ کنید تا قیمت قدیم روی قفسه نماند.
        </p>
      `, [
        { label: `🏷️ چاپ اتیکت کالاهای تغییرقیمت‌کرده (${fa(changedSaleIds.length)})`, cls: 'btn-primary', action: 'printLastUpdatedPriceLabels()' },
        { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
      ]);
    }
  } catch (error) {
    _priceMessage(error.message);
  }
}

async function undoSupplierPrices() {
  if (!_priceUndoAvailable()) return;
  const undo = _priceUndo;
  try {
    const parts = ['packages', 'purchases', 'invoices', 'stock_moves'];
    if (undo.after.size > undo.before.size && _sbUser) {
      if (!await _ensureDocumentParts(parts)) throw Error('سوابق کالا کامل بارگیری نشد');
      await _ensureCompleteBusinessParts(parts);
      if (!parts.every(key => _tpPartLoaded(key) && _businessPartCompleteAndFresh(key)))
        throw Error('سوابق کالا کامل بارگیری نشد');
    }
    if (!_priceUndoAvailable() || undo !== _priceUndo) return;
    const { result, removed } = _priceRestore(_db.package_types, undo, new Date().toISOString());
    const ids = new Set(removed.map(String));
    const used = row => ids.has(String(row.type_id)) || (row.items || []).some(item => ids.has(String(item.type_id)));
    if (ids.size && parts.some(key => (_db[key] || []).some(used)))
      throw Error('برای کالای تازه سابقه ثبت شده است. بازگردانی متوقف شد');
    _recordDeletedItems('package_types', removed);
    _db.package_types = result;
    if (undo.supplierUndo && window.api?.students?.update) {
      await window.api.students.update({
        id: undo.supplierUndo.id,
        supplierProfile: true,
        ...undo.supplierUndo.prev,
      });
    }
    _priceUndo = null;
    await _stockAfterChange('آخرین آپدیت لیست قیمت بازگردانده شد');
  } catch (error) {
    _priceMessage(error.message);
  }
}

function openSerialLookupModal(initialQuery = '') {
  const body = `<div class="serial-lookup-wrap">
    <div class="form-group">
      <label class="form-label" for="serial-lookup-input">شماره سریال یا IMEI را بنویسید یا اسکن کنید</label>
      <input class="form-input" id="serial-lookup-input" dir="ltr" placeholder="مثلاً 354829104829101" value="${escapeHtml(initialQuery)}" oninput="_renderSerialLookupResults(this.value)">
    </div>
    <div id="serial-lookup-results" class="serial-lookup-results"></div>
  </div>`;
  openModal('🔍 جستجوی شماره سریال (IMEI) و گارانتی', body, [
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  setTimeout(() => {
    const inp = document.getElementById('serial-lookup-input');
    if (inp) { inp.focus(); if (initialQuery) _renderSerialLookupResults(initialQuery); }
  }, 30);
}

function _renderSerialLookupResults(query) {
  const box = document.getElementById('serial-lookup-results');
  if (!box) return;
  const q = String(query || '').trim();
  if (!q) {
    box.innerHTML = '<div class="tp-field-hint">حداقل چند رقم از شماره سریال یا IMEI را وارد کنید تا وضعیت انبار، خریدار و تاریخ گارانتی نمایش داده شود.</div>';
    return;
  }
  const rows = typeof searchSerialHistory === 'function' ? searchSerialHistory(q, _db) : [];
  if (!rows.length) {
    box.innerHTML = '<div class="empty" style="padding:16px">سریالی با این مشخصات پیدا نشد.</div>';
    return;
  }
  const todayDay = typeof _jalaliDayNum === 'function' && typeof _stockToday === 'function' ? _jalaliDayNum(_stockToday()) : null;
  box.innerHTML = rows.slice(0, 30).map(r => {
    const stLabel = r.status === 'sold' ? 'فروخته شده' : r.status === 'removed' ? 'خروج / ضایعات' : 'موجود در انبار';
    const stCls = r.status === 'sold' ? 'is-soon' : r.status === 'removed' ? 'is-expired' : 'is-ok';
    const wDay = r.warranty_until && typeof _jalaliDayNum === 'function' ? _jalaliDayNum(r.warranty_until) : null;
    const wStatus = wDay != null && todayDay != null ? (wDay >= todayDay ? 'فعال ✓' : 'منقضی') : '';
    const disp = d => (d && typeof _invoiceDisplayDate === 'function' ? _invoiceDisplayDate(d) : d);
    return `<div class="serial-lookup-card">
      <div class="serial-lookup-head">
        <strong dir="ltr">${escapeHtml(r.serial)}</strong>
        <span class="expiry-chip ${stCls}">${stLabel}</span>
      </div>
      <div class="serial-lookup-meta">
        <span>📦 ${escapeHtml(r.product_label || '—')}</span>
        ${r.customer_name ? `<span>👤 ${r.returned ? 'خریدار قبلی (مرجوع شده)' : 'خریدار'}: <b>${escapeHtml(r.customer_name)}</b>${r.sale_date ? ` (${escapeHtml(disp(r.sale_date))})` : ''}${r.invoice_number ? ` · فاکتور #${fa(r.invoice_number)}` : ''}</span>` : ''}
        ${r.warranty_until ? `<span>🛡 گارانتی (${fa(r.warranty_months)} ماهه) تا <b>${escapeHtml(disp(r.warranty_until))}</b>${wStatus ? ` · ${wStatus}` : ''}</span>` : ''}
        ${r.supplier_name ? `<span>🏭 تأمین‌کننده: ${escapeHtml(r.supplier_name)}${r.purchase_date ? ` (${escapeHtml(disp(r.purchase_date))})` : ''}</span>` : ''}
      </div>
    </div>`;
  }).join('');
}
