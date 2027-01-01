// TeamPulse deferred UI — income, families, reminders.
// Loaded when those pages open.
async function renderPurchases(search = '') {
  updateTopbarActions(`
    <div class="table-search"><svg width="14" height="14" viewBox="0 0 20 20" fill="none"><circle cx="9" cy="9" r="6" stroke="currentColor" stroke-width="2"/><path d="M15 15l3 3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      <input placeholder="جستجو با نام ${_entityWord()}..." oninput="renderPurchases(this.value)" value="${escapeHtml(search)}">
    </div>`);
  let packages = await window.api.packages.getAll();
  if (search.trim()) {
    const q = search.trim().toLowerCase();
    packages = packages.filter(p => `${p.name} ${p.lname}`.toLowerCase().includes(q));
  }
  const groupedInvoices = packages.some(row => row.invoice_id) ? _invoicePackageGroupsHtml(packages) : '';
  packages = packages.filter(row => !row.invoice_id);
  let html = `<div class="table-card">
    <div class="table-header"><span class="title">🛒 تاریخچه کل فروش‌ها (${fa(packages.length)} مورد)</span><div class="payment-header-actions"><button class="btn btn-ghost btn-sm payment-header-catalog" type="button" onclick="openServiceProductsCatalog()">کالاها و خدمات</button></div></div>
    <table><thead><tr><th>${_entityWord()}</th><th>خدمت / محصول</th><th>مجری</th><th>مبلغ کل</th><th>شروع / سررسید پرداخت</th><th>تکرار</th><th>توضیحات</th><th>عملیات</th></tr></thead><tbody>`;
  if (packages.length === 0) {
    html += `<tr><td colspan="8"><div class="empty"><span>🛒</span>خریدی ثبت نشده</div></td></tr>`;
  } else {
    packages.forEach(p => {
      html += `<tr class="student-record-row" onclick="openStudentDetail(${s.id})" title="مشاهده جزئیات پرونده ${escapeHtml(`${s.name} ${s.lname}`.trim())}">
        <td style="font-weight:500">${escapeHtml(p.name)} ${escapeHtml(p.lname)}</td>
        <td><span class="tag" style="background:${p.pkg_color}22;color:${p.pkg_color}">${escapeHtml(p.type_label)}</span></td>
        <td style="font-size:11px;color:var(--text2)">${escapeHtml(p.staff_name||'—')}</td>
        <td><span class="amount amount-paid">${_packageMoneyLabel(p)}</span></td>
        <td style="color:var(--text2)">
          <div>شروع: ${DateService.disp(p.start_date)||'—'}</div>
          <div style="font-size:10px;color:${_isPackageChargeable(p)?'var(--green)':'var(--amber)'};margin-top:2px">سررسید پرداخت: ${DateService.disp(p.payment_due_date)||'—'}${_isPackageChargeable(p)?'':' · آینده'}</div>
        </td>
        <td style="font-size:11px;color:var(--text2)">${p.repeat_months>0?(Number(p.repeat_months) === 1 ? 'ماهانه' : `هر ${fa(p.repeat_months)} ماه`):'یک‌بار'}</td>
        <td style="font-size:11px;color:var(--text3)">${escapeHtml(p.note||'')}</td>
        <td>
          <div style="display:flex;align-items:center;gap:5px">
            <button class="btn btn-ghost btn-sm" onclick="openEditPackage(${p.id})">✏️</button>
            <button class="btn btn-danger btn-sm" onclick="deletePackage(${p.id})">🗑</button>
          </div>
        </td>
      </tr>`;
    });
  }
  html += `</tbody></table></div>`;
  setContent(groupedInvoices + html);
  if (search) {
    requestAnimationFrame(() => {
      const sp = document.querySelector('#topbar-actions .table-search input, #tp-page-search input') ||
                 document.querySelector('.table-search input');
      if (sp) { sp.focus(); try { sp.setSelectionRange(search.length, search.length); } catch(e){} }
    });
  }
}


async function openEditPackage(id) {
  const packages = await window.api.packages.getAll();
  const p = packages.find(x => x.id === id);
  if (!p || p.invoice_id) return;
  const pts = await window.api.packageTypes.getAll();
  const typeOptions = pts.map(pt => `<option value="${pt.id}" ${pt.id===p.type_id?'selected':''}>${escapeHtml(pt.label)}</option>`).join('');
  const cur = _moneyCurrency(p.currency);
  const gross = (Number(p.total_amount) || 0) + (Number(p.initial_cost) || 0);
  const state = typeof _saleLeft === 'function' ? _saleLeft(p) : null;
  const left = state ? Math.max(0, Number(state.left) || 0) : null;
  const pending = state ? Math.max(0, Number(state.pending) || 0) : 0;
  const paid = left != null ? Math.max(0, gross - left) : null;
  const linkedPayments = (_db?.payments || [])
    .filter(pay => pay && !pay.deleted_at && !pay.voided && Number(pay.package_id) === Number(p.id) && Number(pay.amount) > 0 && (!pay.cheque || Number(pay.cheque.status) === 1))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const lastPay = linkedPayments[0] || null;
  const settledDateText = lastPay?.date ? (typeof DateService !== 'undefined' && DateService.disp ? DateService.disp(lastPay.date) : faDigits(lastPay.date)) : '';
  const canEditPay = !!lastPay && (typeof _teamPerm !== 'function' || _teamPerm('payments'));
  const editPayBtn = canEditPay
    ? `<button type="button" class="btn btn-ghost btn-sm ep-edit-pay-btn" onclick="openEditPayment(${Number(lastPay.id)})">✏️ ویرایش تاریخ دریافت</button>`
    : '';
  const statusBarHtml = state
    ? `<div class="form-group full cheque-sale-breakdown">
        <span>جمع فروش: <strong>${_moneyLabel(gross, cur)}</strong></span>
        ${paid > 0 ? `<span class="is-cash">دریافت‌شده: <strong>${_moneyLabel(paid, cur)}</strong></span>` : ''}
        ${pending > 0 ? `<span>چک در جریان: <strong>${_moneyLabel(pending, cur)}</strong></span>` : ''}
        ${left > 0
          ? `<span class="is-left">مانده: <strong>${_moneyLabel(left, cur)}</strong></span>${settledDateText ? `<span>آخرین دریافت: <strong>${escapeHtml(settledDateText)}</strong></span>` : ''}`
          : `<span class="is-cash"><strong>✓ تسویه‌شده${settledDateText ? ` در ${escapeHtml(settledDateText)}` : ''}</strong></span>`}
        ${editPayBtn}
      </div>` : '';
  const isSettledWithoutDue = left === 0 && !p.payment_due_date && !p.defer_until_due && !Number(p.repeat_months);
  const dueFieldHtml = `<div class="form-group${isSettledWithoutDue ? ' full' : ''}">
        ${calendarDateFieldHtml('ep-payment-due', p.payment_due_date || '', 'سررسید پرداخت', false)}
      </div>`;
  const hasAdvanced = !!(p.staff_id || Number(p.initial_cost) > 0 || Number(p.repeat_months) > 0 || p.defer_until_due || String(p.public_note || '').trim() || String(p.note || '').trim());
  const canPay = left > 0 && (typeof _teamPerm !== 'function' || _teamPerm('payments'));
  openModal(`✏️ ویرایش فروش — ${escapeHtml(p.name)} ${escapeHtml(p.lname)}`, `
    <div class="form-grid purchase-compact">
      ${statusBarHtml}
      <div class="form-group full">
        <label class="form-label" for="ep-type">خدمت / محصول</label>
        <select class="form-select" id="ep-type" onchange="onPurchaseTypeChange('ep')">${typeOptions}</select>
      </div>
      <div class="form-group">
        <label class="form-label" for="ep-qty">تعداد</label>
        <input class="form-input" id="ep-qty" type="text" inputmode="decimal" data-num min="1" step="1" value="${p.quantity || 1}">
      </div>
      <div class="form-group">
        <label class="form-label" for="ep-total">مبلغ کل</label>
        <div class="tp-amount-currency">
          <input class="form-input amount-input" id="ep-total" type="text" inputmode="decimal" data-num value="${p.total_amount ?? ''}">
          <select class="form-select tp-currency-compact" id="ep-currency" aria-label="واحد پول">${currencyOptions(cur)}</select>
        </div>
      </div>
      <div class="form-group${isSettledWithoutDue ? ' full' : ''}">
        ${calendarDateFieldHtml('ep-start', p.start_date||'', 'تاریخ فروش')}
      </div>
      ${isSettledWithoutDue ? '' : dueFieldHtml}
      ${p.credit_override ? _creditOverrideHtml(p.credit_override) : ''}
      <details class="form-group full np-adv-fields" ${hasAdvanced ? 'open' : ''}>
        <summary class="np-adv-summary">گزینه‌های بیشتر و یادداشت‌ها (مجری، تکرار، بدهی قبلی، یادداشت${isSettledWithoutDue ? '، سررسید' : ''})</summary>
        <div class="form-grid np-adv-grid">
          ${isSettledWithoutDue ? dueFieldHtml : ''}
          <div class="form-group">
            <label class="form-label" for="ep-staff">مجری خدمت / پرسنل</label>
            <select class="form-select" id="ep-staff">${purchaseStaffOptionsHtml(p.type_id, p.staff_id || '')}</select>
          </div>
          ${typeof _partnerShareFieldHtml === 'function' ? _partnerShareFieldHtml('ep', `pj-p-${p.id}`) : ''}
          <div class="form-group">
            <label class="form-label" for="ep-repeat">🔁 تکرار</label>
            <select class="form-select" id="ep-repeat">
              <option value="0" ${!p.repeat_months?'selected':''}>بدون تکرار</option>
              <option value="1" ${p.repeat_months===1?'selected':''}>ماهانه</option>
              <option value="3" ${p.repeat_months===3?'selected':''}>هر ۳ ماه</option>
              <option value="6" ${p.repeat_months===6?'selected':''}>هر ۶ ماه</option>
              <option value="12" ${p.repeat_months===12?'selected':''}>هر ۱۲ ماه</option>
            </select>
          </div>
          <div class="form-group full">
            <label class="form-label" for="ep-initial">بدهی قبلی</label>
            <input class="form-input amount-input" id="ep-initial" type="text" inputmode="decimal" data-num value="${p.initial_cost||0}">
          </div>
          <div class="form-group full">
            ${purchaseDeferUntilDueCheckboxHtml('ep-start','ep-payment-due','ep-repeat', !!p.defer_until_due)}
          </div>
          <div class="form-group full">
            <label class="form-label" for="ep-public-note">شرح برای مشتری</label>
            <input class="form-input" id="ep-public-note" value="${escapeHtml(p.public_note||'')}" placeholder="مثلاً: تمدید ۶ ماهه سرور، دی تا خرداد">
            <span class="tp-field-hint">در صورتحساب و فاکتور مشتری نمایش داده می‌شود</span>
          </div>
          <div class="form-group full">
            <label class="form-label" for="ep-note">🔒 یادداشت داخلی</label>
            <input class="form-input" id="ep-note" value="${escapeHtml(p.note||'')}">
            <span class="tp-field-hint">فقط برای خودتان؛ در صورتحساب، چاپ و لینک به مشتری نمی‌رود</span>
          </div>
        </div>
      </details>
    </div>
    ${window._financeDocHistoryHtml?.(['packages', id], ...(_db.sale_returns || []).filter(row => String(row.package_id) === String(id)).map(row => ['sale_returns', row.id])) || ''}
  `, [
    { label: 'ذخیره', cls: 'btn-primary', action: `saveEditPackage(${id}, ${p.student_id})` },
    ...(canPay ? [{ label: '💳 ثبت دریافت', cls: 'btn-ghost', action: `openSaleReceipt(${id})` }] : []),
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
  onPurchaseTypeChange('ep');
}

async function saveEditPackage(id, studentId) {
  const startDate = readCalendarDateField('ep-start');
  const deferUntilDue = readPurchaseDeferUntilDue('ep-payment-due');
  if (deferUntilDue) onPurchaseDeferUntilDueChange('ep-start','ep-payment-due','ep-repeat');
  const paymentDueDate = readCalendarDateField('ep-payment-due');
  const repeat_months = +(document.getElementById('ep-repeat')?.value||0);
  if (deferUntilDue && !paymentDueDate) {
    showToast('برای لحاظ از سررسید، تاریخ سررسید را وارد کنید', 'error');
    return;
  }
  if (repeat_months > 0 && !paymentDueDate) {
    showToast('برای تکرار، سررسید پرداخت را وارد کنید یا تکرار را روی «بدون تکرار» بگذارید', 'error');
    return;
  }
  const parseNum = raw => Number(String(typeof enDigits === 'function' ? enDigits(raw) : (raw ?? '')).replace(/[,٬\s]/g, '')) || 0;
  const quantity = _packageQuantity({ quantity: document.getElementById('ep-qty')?.value });
  const total_amount = parseNum(document.getElementById('ep-total')?.value);
  let credit = { ok: true };
  if (typeof _guardCreditLimit === 'function') {
    // فقط مقداری که این ویرایش به بدهی اضافه می‌کند با سقف اعتبار سنجیده می‌شود.
    const old = (_db.packages || []).find(row => row.id === id);
    const due = (currency, total, initial) => _isTomanCurrency(currency) ? (Number(total) || 0) + (Number(initial) || 0) : 0;
    credit = await _guardCreditLimit(studentId, due(document.getElementById('ep-currency')?.value, total_amount, parseNum(document.getElementById('ep-initial')?.value))
      - due(old?.currency, old?.total_amount, old?.initial_cost), { notice: true });
    if (!credit.ok) return;
  }
  await window.api.packages.update({
    ...(credit.override ? { credit_override: credit.override } : {}),
    id, type_id: +(document.getElementById('ep-type')?.value||0),
    staff_id: document.getElementById('ep-staff')?.value || null,
    quantity,
    unit_price: quantity ? total_amount / quantity : total_amount,
    currency: document.getElementById('ep-currency')?.value,
    total_amount,
    initial_cost: parseNum(document.getElementById('ep-initial')?.value),
    start_date: startDate,
    payment_due_date: paymentDueDate,
    defer_until_due: deferUntilDue,
    repeat_months,
    ensure_reminder: repeat_months > 0 && !!paymentDueDate,
    note: document.getElementById('ep-note')?.value,
    public_note: document.getElementById('ep-public-note')?.value || '',
  });
  if (typeof _partnerSavePackages === 'function') void _partnerSavePackages([id], _partnerReadShare());
  closeModal();
  showToast('ذخیره شد ✓', 'success');
  _paymentsTab = 'purchases';
  if (currentPage === 'payments') await renderPayments();
  else { allStudents = await window.api.students.getAll(); await openStudentDetail(studentId); }
}

// استردادی که مدیر ثبت کرده؛ سرور هم ویرایش یا حذف آن را از همکار نمی‌پذیرد (teamRefundGuard.js).
function _isLockedRefund(payment) {
  return Number(payment?.amount) < 0 && !_canRefundMoney();
}

async function deletePackage(id) {
  if ((_db.packages || []).some(row => String(row.id) === String(id) && row.invoice_id)) return;
  if (!await _ensureFinancePartsFreshForDecision()) return;
  const studentIdOfPackage = (_db.packages || []).find(p => String(p.id) === String(id))?.student_id;
  const relatedPayments = (_db.payments || []).filter(p => String(p.package_id) === String(id));
  if (relatedPayments.some(_isLockedRefund)) return showToast('این فروش استرداد وجه دارد؛ حذفش فقط با مدیر است', 'error');
  if (window._financeLockStops?.('packages', (_db.packages || []).find(p => String(p.id) === String(id)), null)) return;
  let deletePayments = false;
  if (relatedPayments.length) {
    const payTotal = relatedPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const choice = await _tpDialog({
      message: `این خرید ${fa(relatedPayments.length)} پرداخت به مبلغ ${fmt(payTotal)} ${_curLabel()} دارد. چه کاری انجام شود؟`,
      buttons: [
        { label: 'حذف خرید و پرداخت‌هایش', value: 'both', danger: true },
        { label: 'فقط خرید (پرداخت‌ها اعتبار مشتری بمانند)', value: 'pkg_only' },
        { label: 'انصراف', value: 'cancel' },
      ],
    });
    if (choice !== 'both' && choice !== 'pkg_only') return;
    deletePayments = choice === 'both';
    if (deletePayments && window._financeLockStopsAny?.(relatedPayments.map(p => ['payments', p, null]))) return;
  }
  const collections = deletePayments ? ['packages', 'reminders', 'payments'] : ['packages', 'reminders'];
  const relatedIds = deletePayments ? relatedPayments.map(p => p.id) : [];
  await _tpUndoableDelete({
    label: deletePayments ? 'خرید، یادآوری‌ها و پرداخت‌های مرتبط حذف شد' : 'خرید و یادآوری‌های مرتبط حذف شد',
    collections,
    run: async () => {
      if (deletePayments) {
        for (const payId of relatedIds) {
          await window.api.payments.delete(payId);
          if (typeof _cancelAutoMessage === 'function') void _cancelAutoMessage('payment', payId);
        }
      }
      await window.api.packages.delete(id);
      if (typeof _cancelAutoMessage === 'function') void _cancelAutoMessage('purchase', id);
    },
    refresh: async () => {
      allStudents = await window.api.students.getAll();
      if (currentPage === 'payments') await renderPayments();
      else if (studentIdOfPackage != null && typeof openStudentDetail === 'function') await openStudentDetail(studentIdOfPackage);
      else await renderPage();
    },
  });
  // حذف فوری از DOM بدون نیاز به رفرش
  const el = document.getElementById('pkg-row-' + id);
  if (el) {
    el.style.transition = 'opacity .2s, max-height .2s';
    el.style.opacity = '0';
    el.style.maxHeight = '0';
    el.style.overflow = 'hidden';
    setTimeout(() => el.remove(), 220);
  }
  _paymentsTab = 'purchases';
  // آپدیت آمار بدون re-render کامل
  if (currentPage === 'payments') await renderPayments();
  else if (typeof openStudentDetail === 'function') {
    // آپدیت modal جزئیات اگه باز است
    const sid = allStudents.find(s => s.packages?.some(p => p.id === id))?.id;
    if (sid) setTimeout(() => openStudentDetail(sid), 300);
  }
}

// ── Edit / Delete payment ──────────────────────────────────────────────────────

const CHEQUE_QUEUE_FILTERS = {
  pending: 'در جریان',
  today: 'سررسید امروز',
  week: '۷ روز آینده',
  overdue: 'عقب‌افتاده',
  sayad: 'در انتظار صیاد',
  cleared: 'وصول‌شده',
  bounced: 'برگشتی',
  all: 'همه',
};
let chequeQueueFilter = 'pending';
let chequeQueueSearch = '';
let chequeQueueDirection = 'all';
let chequeQueueMonth = '';
let chequeQueueSort = 'due';

function chequeQueueRows(payments, expenses, students, normalizeDate = date => date) {
  const people = new Map(students.map(person => [String(person.id), person]));
  const handoffs = new Map(expenses.filter(expense => expense.cheque_handoff)
    .map(expense => [String(expense.cheque_handoff.payment_id), expense]));
  const name = id => {
    const person = people.get(String(id));
    return [person?.name, person?.lname].filter(Boolean).join(' ');
  };
  const makeRow = (record, direction, expense) => {
    const transfer = expense?.cheque_handoff;
    const handoffStatus = transfer?.status || record.cheque.handoff_status;
    const handedOff = handoffStatus ? handoffStatus !== 'cancelled' : !!record.cheque.handed_off;
    const customer = direction === 'in' ? (name(record.student_id) || record.cheque.issuer || '') : '';
    const supplier = direction === 'out' ? (name(record.supplier_id) || record.cheque.beneficiary || '') : name(expense?.supplier_id);
    const pending = [0, '0'].includes(record.cheque.status);
    const due = normalizeDate(record.cheque.due);
    return {
      record, direction, customer, supplier, pending, handoffStatus, handedOff, due,
      days: _daysUntil(due),
      awaitingSayad: pending && (handedOff ? handoffStatus === 'pending' : [0, 1, 2, '0', '1', '2'].includes(record.cheque.sayad)),
    };
  };
  return [
    ...payments.filter(record => record.cheque).map(record => makeRow(record, 'in', handoffs.get(String(record.id)))),
    ...expenses.filter(record => record.cheque && record.source === 'supplier_payment' && !record.cheque_handoff)
      .map(record => makeRow(record, 'out')),
  ].sort((a, b) => Number(b.pending) - Number(a.pending) ||
    (a.pending ? a.days - b.days : String(b.record.updated_at || '').localeCompare(String(a.record.updated_at || ''))));
}

function chequeQueueMatches(row, filter, direction = 'all', month = '') {
  const kind = row.handedOff ? 'handoff' : row.direction;
  if ((direction !== 'all' && kind !== direction) || (month && row.monthKey !== month)) return false;
  if (filter === 'pending') return row.pending;
  if (filter === 'today') return row.pending && row.days === 0;
  if (filter === 'week') return row.pending && row.days > 0 && row.days <= 7;
  if (filter === 'overdue') return row.pending && row.days < 0;
  if (filter === 'sayad') return row.awaitingSayad;
  if (filter === 'cleared') return [1, '1'].includes(row.record.cheque.status);
  if (filter === 'bounced') return [2, '2'].includes(row.record.cheque.status);
  return true;
}

function chequeQueueUrgentSayad(row) {
  return row.pending && row.awaitingSayad && Number.isFinite(row.days) && row.days <= 3;
}

function sortChequeQueueRows(rows, sort = 'due') {
  const amount = row => Number(row.record.cheque.amount) || 0;
  const due = row => row.due && Number.isFinite(row.days) ? row.days : Infinity;
  return [...rows].sort((a, b) => (sort === 'amount' ? amount(b) - amount(a) : 0) ||
    due(a) - due(b) || String(b.record.updated_at || '').localeCompare(String(a.record.updated_at || '')));
}

function chequeQueueMonthlyDensity(rows, currentMonth) {
  const pending = rows.filter(row => row.pending);
  if (!pending.length) return [];
  const makeMonth = () => ({ incoming: 0, outgoing: 0, totals: new Map() });
  const months = new Map([[currentMonth, makeMonth()]]);
  for (const row of pending) {
    if (!row.monthKey || row.monthKey < currentMonth) continue;
    if (!months.has(row.monthKey)) months.set(row.monthKey, makeMonth());
    if (row.handedOff) continue;
    const month = months.get(row.monthKey);
    const direction = row.direction === 'in' ? 'incoming' : 'outgoing';
    month[direction]++;
    if (!month.totals.has(row.currency)) month.totals.set(row.currency, { incoming: 0, outgoing: 0, net: 0 });
    const total = month.totals.get(row.currency);
    total[direction] += Number(row.record.cheque.amount) || 0;
    total.net = total.incoming - total.outgoing;
  }
  return [...months.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function chequeQueueDueDate(due) {
  const parts = parseJalali(String(due || ''));
  if (!parts) return '';
  const [year, month, day] = parts;
  if (DateService.isGregorianYear(year)) {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
    return isoToJalaliStr(date.toISOString().slice(0, 10));
  }
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > _jalaliDaysInMonth(year, month)) return '';
  return _formatJalali(year, month, day);
}

function chequeQueueTimelineHtml(months, money) {
  if (!months.length) return '';
  const t = _invoiceText;
  const totals = (month, kind) => [...month.totals].map(([currency, total]) =>
    escapeHtml(_moneyLabel(total[kind], currency))).join(' · ');
  const heading = t('تراکم ماهانه چک‌ها', 'Monthly cheque density');
  return `<section class="cheque-month-timeline" aria-label="${heading}">
    <div class="cheque-month-heading"><strong>${heading}</strong>
      <button type="button" class="chip ${chequeQueueMonth ? '' : 'active'}" id="cheque-month-all"
        aria-pressed="${!chequeQueueMonth}" onclick="filterChequeQueueMonth('')">${t('همه ماه‌ها', 'All months')}</button>
    </div>
    <div class="cheque-month-cards">${months.map(([key, month]) => {
      const [y, m] = key.split('-').map(Number);
      const active = key === chequeQueueMonth;
      return `<button type="button" class="cheque-month-card" id="cheque-month-${key}" aria-pressed="${active}"
        onclick="filterChequeQueueMonth('${key}')">
        <strong>${escapeHtml(DateService.monthLabel({ y, m }))}</strong>
        <span>${t('دریافتی', 'Incoming')} ${fmt(month.incoming)}${money ? ` · ${totals(month, 'incoming') || '۰'}` : ''}</span>
        <span>${t('پرداختی', 'Outgoing')} ${fmt(month.outgoing)}${money ? ` · ${totals(month, 'outgoing') || '۰'}` : ''}</span>
        ${money ? `<span>${t('تراز خالص', 'Net')} <b>${totals(month, 'net') || '۰'}</b></span>` : ''}
      </button>`;
    }).join('')}</div>
  </section>`;
}

function _formatSayadId(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 16) return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
  return String(raw || '').trim();
}

async function copyChequeSayadId(sayadId) {
  const clean = String(sayadId || '').replace(/\D/g, '') || String(sayadId || '').trim();
  if (!clean) return;
  try {
    await navigator.clipboard.writeText(clean);
    showToast('شناسه صیادی کپی شد ✓', 'success');
  } catch {
    showToast('کپی انجام نشد', 'error');
  }
}

function _chequeRowBadgesHtml(row) {
  const t = _invoiceText;
  const ch = row.record?.cheque || {};
  const status = Number(ch.status || 0);
  const sayad = Number(ch.sayad || 0);
  const pills = [];
  if (status === 1) pills.push(`<span class="cheque-pill is-green">✓ ${t('وصول‌شده', 'Cleared')}</span>`);
  else if (status === 2) pills.push(`<span class="cheque-pill is-red">✕ ${t('برگشتی', 'Bounced')}</span>`);
  else if (status === 3) pills.push(`<span class="cheque-pill is-muted">↩ ${t('عودت', 'Returned')}</span>`);
  else pills.push(`<span class="cheque-pill is-amber">⏳ ${t('در انتظار وصول', 'Pending')}</span>`);
  if (row.pending) {
    if (sayad === 1) pills.push(`<span class="cheque-pill is-green">✓ ${t('صیاد ثبت شده', 'Sayad registered')}</span>`);
    else if (row.awaitingSayad || sayad === 0) pills.push(`<span class="cheque-pill is-warn">${t('صیاد: بررسی نشده', 'Sayad: unchecked')}</span>`);
  }
  if (row.handedOff) {
    const hLabel = row.handoffStatus === 'pending' ? t('واگذاری در انتظار تأیید', 'Handoff pending')
      : row.handoffStatus === 'cleared' ? t('واگذار و وصول‌شده', 'Handed over & cleared')
      : t('واگذارشده', 'Handed over');
    pills.push(`<span class="cheque-pill is-info">⇄ ${hLabel}</span>`);
  }
  return `<div class="cheque-row-badges">${pills.join('')}</div>`;
}

function _chequeQueueKpiHtml(rows, money) {
  const t = _invoiceText;
  const pending = rows.filter(r => r.pending);
  const inRows = pending.filter(r => r.direction === 'in' && !r.handedOff);
  const outRows = pending.filter(r => r.direction === 'out' && !r.handedOff);
  const urgentRows = pending.filter(r => r.awaitingSayad || (Number.isFinite(r.days) && r.days <= 0));
  const sumByCur = list => {
    const m = new Map();
    for (const r of list) {
      const cur = _moneyCurrency(r.record?.currency);
      m.set(cur, (m.get(cur) || 0) + (Number(r.record?.cheque?.amount) || 0));
    }
    return m;
  };
  const fmtMap = m => m.size ? [...m].map(([c, v]) => _moneyLabel(v, c)).join(' + ') : _moneyLabel(0);
  const inMap = sumByCur(inRows);
  const outMap = sumByCur(outRows);
  const mainCur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const netVal = (inMap.get(mainCur) || 0) - (outMap.get(mainCur) || 0);
  const urgentTarget = pending.some(r => Number.isFinite(r.days) && r.days < 0) ? 'overdue'
    : pending.some(r => r.days === 0) ? 'today' : 'sayad';
  return `<div class="cheque-kpi-grid">
    <button type="button" class="cheque-kpi-card" onclick="openChequeQueueKpi('in','pending')">
      <span class="cheque-kpi-label">${t('دریافتی در جریان', 'Pending incoming')}</span>
      <strong class="cheque-kpi-val is-green">${money ? fmtMap(inMap) : `${fmt(inRows.length)} ${t('چک', 'cheques')}`}</strong>
      <span class="cheque-kpi-sub">${fmt(inRows.length)} ${t('فقره چک', 'cheques')}</span>
    </button>
    <button type="button" class="cheque-kpi-card" onclick="openChequeQueueKpi('out','pending')">
      <span class="cheque-kpi-label">${t('پرداختی در جریان', 'Pending outgoing')}</span>
      <strong class="cheque-kpi-val is-amber">${money ? fmtMap(outMap) : `${fmt(outRows.length)} ${t('چک', 'cheques')}`}</strong>
      <span class="cheque-kpi-sub">${fmt(outRows.length)} ${t('فقره چک', 'cheques')}</span>
    </button>
    ${money ? `<div class="cheque-kpi-card">
      <span class="cheque-kpi-label">${t('تراز خالص چک‌ها', 'Net cheque balance')}</span>
      <strong class="cheque-kpi-val ${netVal >= 0 ? 'is-green' : 'is-red'}">${_moneyLabel(netVal, mainCur)}</strong>
      <span class="cheque-kpi-sub">${t('دریافتی منهای پرداختی', 'Incoming minus outgoing')}</span>
    </div>` : ''}
    <button type="button" class="cheque-kpi-card ${urgentRows.length ? 'is-alert' : ''}" onclick="openChequeQueueKpi('all','${urgentTarget}')">
      <span class="cheque-kpi-label">${t('نیاز به اقدام فوری', 'Needs attention')}</span>
      <strong class="cheque-kpi-val ${urgentRows.length ? 'is-amber' : 'is-green'}">${fmt(urgentRows.length)} ${t('چک', 'cheques')}</strong>
      <span class="cheque-kpi-sub">${urgentRows.length ? t('امروز، عقب‌افتاده یا در انتظار صیاد', 'Today, overdue, or awaiting Sayad') : t('همه چیز مرتب است ✓', 'All clear ✓')}</span>
    </button>
  </div>`;
}

function openChequeCustomerReminder(paymentId) {
  const p = (_db?.payments || []).find(row => Number(row.id) === Number(paymentId));
  if (!p?.cheque || !p.student_id) { showToast('چک یا مشتری پیدا نشد', 'error'); return; }
  const stu = (_db?.students || []).find(row => Number(row.id) === Number(p.student_id));
  const name = [stu?.name, stu?.lname].filter(Boolean).join(' ').trim() || 'مشتری';
  const cur = _moneyCurrency(p.currency || _mainCurrency());
  const due = fa(DateService.disp(p.cheque.due) || p.cheque.due || '');
  const sign = typeof _receiptMessageSign === 'function' ? _receiptMessageSign() : '';
  const lines = [
    `سلام ${name} عزیز`,
    `یادآوری سررسید چک شما به مبلغ ${fmt(p.cheque.amount)} ${cur}`,
    `تاریخ سررسید: ${due}${p.cheque.sayad_id ? ` · شناسه صیادی: ${fa(p.cheque.sayad_id)}` : ''}`,
    'لطفاً جهت جلوگیری از برگشت چک، موجودی حساب را بررسی فرمایید.',
    `ممنون از همراهی شما${sign ? ` — ${sign}` : ''}`,
  ];
  if (typeof openCustomerMessageModal === 'function') {
    openCustomerMessageModal(p.student_id, '', lines.join('\n'));
  }
}

function chequeQueueActionHtml(row, supplierAccess) {
  const id = Number(row.record.id);
  const quickClear = row.pending && canQuickClearCheque(row, supplierAccess)
    ? `<button type="button" class="btn btn-sm cheque-quick-clear is-primary" onclick="quickClearCheque('${row.direction}', ${id})">✓ پاس شد</button>` : '';
  const remindCustomer = row.pending && row.direction === 'in' && !row.handedOff && row.record.student_id && typeof openCustomerMessageModal === 'function'
    ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openChequeCustomerReminder(${id})">💬 یادآوری به مشتری</button>` : '';
  if (row.handedOff) {
    if (!supplierAccess) return '';
    const action = row.handoffStatus === 'pending' ? 'پیگیری تأیید'
      : row.pending ? 'ثبت نتیجه وصول' : 'سابقه واگذاری';
    return `${quickClear}<button type="button" class="btn btn-ghost btn-sm" onclick="openChequeHandoff(${id})">${action}</button>`;
  }
  const edit = row.direction === 'out'
    ? `openSupplierPaymentModal(${Number(row.record.supplier_id)}, ${id})` : `openEditPayment(${id})`;
  const handoff = row.pending && supplierAccess && row.direction === 'in'
    ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openChequeHandoff(${id})">واگذاری</button>` : '';
  if (row.awaitingSayad) {
    return `${quickClear}<button type="button" class="btn btn-ghost btn-sm" onclick="${edit}">ثبت وضعیت</button>${remindCustomer}
      <a class="btn btn-ghost btn-sm cheque-sayad-ext" href="https://cbi.ir/EstelamPichak/22036.aspx" target="_blank" rel="noopener noreferrer">استعلام صیاد ↗</a>${handoff}`;
  }
  const action = row.pending ? 'ثبت وضعیت' : 'جزئیات چک';
  const history = row.handoffStatus === 'cancelled' && supplierAccess
    ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openChequeHandoff(${id})">سابقه واگذاری</button>` : '';
  return `${quickClear}<button type="button" class="btn btn-ghost btn-sm" onclick="${edit}">${action}</button>${remindCustomer}${history || handoff}`;
}

function canSeeChequeSuppliers() {
  return _teamCan('suppliers') && _moduleEnabled('suppliers');
}

function canWriteChequeSuppliers() {
  return canSeeChequeSuppliers() && !_isTeamGuest();
}

function canQuickClearCheque(row, supplierAccess) {
  if ((row.direction === 'out' || row.handedOff) && (!supplierAccess || _isTeamGuest())) return false;
  return row.direction === 'out' || _teamPerm('payments');
}

let _quickClearModalResolve = null;

function _resolveQuickClearModal(confirmed) {
  const resolve = _quickClearModalResolve;
  _quickClearModalResolve = null;
  const accountId = confirmed ? (document.getElementById('qc-account')?.value || '') : '';
  closeModal();
  if (typeof resolve === 'function') resolve({ ok: !!confirmed, accountId });
}

function _promptQuickClearChequeAccount({ message, direction, currency }) {
  const defaultAccountId = typeof _pickDefaultFinancialAccountId === 'function'
    ? _pickDefaultFinancialAccountId('چک', currency)
    : '';
  const accLabel = direction === 'out' ? 'برداشت از حساب مالی' : 'واریز به حساب مالی';
  return new Promise(resolve => {
    _quickClearModalResolve = resolve;
    openModal('تأیید وصول چک', `
      <div class="form-grid">
        <p class="form-group full">${escapeHtml(message)}</p>
        <div class="form-group full">
          <label class="form-label" for="qc-account">${accLabel}</label>
          <select class="form-select" id="qc-account">${financialAccountOptionsHtml(defaultAccountId)}</select>
          <span class="tp-field-hint">این چک هنوز به حسابی وصل نیست؛ با انتخاب حساب، موجودی آن خودکار به‌روز می‌شود.</span>
        </div>
      </div>
    `, [
      { label: '✓ ثبت وصول', cls: 'btn-primary', action: '_resolveQuickClearModal(true)' },
      { label: 'انصراف', cls: 'btn-ghost', action: '_resolveQuickClearModal(false)' },
    ]);
  });
}

async function quickClearCheque(direction, id) {
  const find = () => chequeQueueRows(_db.payments || [], _db.expenses || [], _db.students || [])
    .find(row => row.direction === direction && String(row.record.id) === String(id));
  const workspace = window._activeDBKey;
  const row = find();
  if (!row?.pending || !canQuickClearCheque(row, canSeeChequeSuppliers())) return;
  const { record } = row;
  const amount = Number(record.cheque.amount);
  if (!Number.isFinite(amount) || amount <= 0) { showToast('مبلغ چک معتبر نیست', 'error'); return; }
  const today = formatJalali(...todayJalali());
  const handoff = row.handedOff ? chequeHandoffExpense(record.id) : null;
  const signature = (candidate, linked) => JSON.stringify([candidate.record, linked]);
  const original = signature(row, handoff);
  const party = [row.customer, row.supplier].filter(Boolean).join(' ← ') || 'طرف حساب چک';
  const amountLabel = _teamCanSeeFinanceAmounts() ? ` به مبلغ ${_moneyLabel(amount, record.currency)}` : '';
  const confirmMsg = `وصول چک ${party}${amountLabel} در تاریخ ${DateService.disp(today)} ثبت شود؟`;
  const hasActiveAccounts = ((_db.financial_accounts || []).some(a => a && !a.archived));
  const needsAccountPrompt = !row.handedOff && !record.account_id && hasActiveAccounts && typeof openModal === 'function' && typeof financialAccountOptionsHtml === 'function';
  let chosenAccountId = null;
  if (needsAccountPrompt) {
    const picked = await _promptQuickClearChequeAccount({ message: confirmMsg, direction, currency: record.currency });
    if (!picked?.ok) return;
    chosenAccountId = picked.accountId ? String(picked.accountId) : null;
  } else {
    if (!await tpConfirm(confirmMsg, { title: 'تأیید وصول چک', okText: 'ثبت وصول' })) return;
  }

  if (workspace !== window._activeDBKey) return;
  const current = find();
  const linked = current?.handedOff ? chequeHandoffExpense(current.record.id) : null;
  if (!current?.pending || !canQuickClearCheque(current, canSeeChequeSuppliers()) ||
      signature(current, linked) !== original) {
    showToast('وضعیت چک تغییر کرده است. فهرست را دوباره بررسی کن.', 'error');
    return;
  }
  const latest = current.record;
  const cheque = { ...latest.cheque, status: 1, cleared: today };
  try {
    if (current.handedOff) {
      if (!linked?.cheque_handoff) throw new Error('رکورد واگذاری این چک پیدا نشد');
      saveChequeHandoffRecord(latest.id, linked.supplier_id, linked.cheque_handoff.route,
        'cleared', today, linked.description || '', latest.cheque.remind_days);
    } else if (direction === 'out') {
      _syncSupplierPaymentExpense({ ...latest, id: latest.supplier_payment_id || latest.id, expense_id: latest.id,
        ...(chosenAccountId ? { account_id: chosenAccountId } : {}),
        amount, cheque, date_jalali: today, note: latest.description });
      _save(true, { urgent: true });
    } else {
      await window.api.payments.update({
        id: latest.id, amount, date: today, cheque,
        ...(chosenAccountId ? { account_id: chosenAccountId } : {}),
      });
    }
  } catch (error) {
    showToast(error.message, 'error');
    return;
  }
  showToast('چک وصول شد ✓', 'success');
  if (currentPage === 'payments' && _paymentsTab === 'cheques') renderChequeQueueResults();
  try { await _syncToServer(); } catch (error) { /* durable local changes retry on sync */ }
}

function eligibleChequeHandoffs(payments, expenses, amount, daysUntil) {
  const held = new Set(expenses.filter(row => row.cheque_handoff && row.cheque_handoff.status !== 'cancelled')
    .map(row => String(row.cheque_handoff.payment_id)));
  const target = Number(amount);
  const compareAmount = Number.isFinite(target) && target > 0;
  return payments.filter(({ id, cheque }) => [0, '0'].includes(cheque?.status) &&
    !cheque.handed_off && (!cheque.handoff_status || cheque.handoff_status === 'cancelled') && !held.has(String(id)))
    .map(payment => ({
      payment, days: daysUntil(payment.cheque.due),
      distance: compareAmount && Number.isFinite(Number(payment.cheque.amount))
        ? Math.abs(Number(payment.cheque.amount) - target) : compareAmount ? Infinity : 0,
    }))
    .sort((a, b) => a.distance - b.distance || a.days - b.days)
    .map(({ payment }) => payment);
}

function renderChequeQueueResults(value = chequeQueueSearch, filter = chequeQueueFilter) {
  if (typeof window !== 'undefined' && window._tpPendingChequeSearch) {
    value = String(window._tpPendingChequeSearch);
    filter = 'all';
    window._tpPendingChequeSearch = '';
    const inp = document.getElementById('cheque-queue-search');
    if (inp) inp.value = value;
  }
  const target = document.getElementById('cheque-queue-results');
  if (!target) return;
  const scroll = target.querySelector('.cheque-month-cards')?.scrollLeft || 0;
  chequeQueueSearch = value;
  chequeQueueFilter = Object.hasOwn(CHEQUE_QUEUE_FILTERS, filter) ? filter : 'pending';
  const supplierAccess = canSeeChequeSuppliers();
  const money = _teamCanSeeFinanceAmounts();
  if (!money) chequeQueueSort = 'due';
  const query = _tpSearchNormalize(value).trim();
  const rows = chequeQueueRows(_db.payments || [], supplierAccess ? _db.expenses || [] : [], _db.students || [], chequeQueueDueDate)
    .map(row => ({ ...row, monthKey: DateService.monthKey(DateService.monthOf(row.due)), currency: _moneyCurrency(row.record.currency) }));
  const search = document.getElementById('cheque-queue-search')?.closest('#tp-page-search, .tp-list-search-source');
  if (search) search.hidden = !rows.length;
  const t = _invoiceText;
  const directions = { all: t('همه', 'All'), in: t('دریافتی', 'Incoming'), out: t('پرداختی', 'Outgoing'), handoff: t('واگذارشده', 'Handed over') };
  const directionChips = `<div class="chip-bar cheque-queue-direction-row" role="group" aria-label="${t('جهت چک', 'Cheque direction')}">
    ${Object.entries(directions).map(([key, label]) => {
      const count = rows.filter(row => chequeQueueMatches(row, 'all', key)).length;
      return `<button type="button" class="chip ${key === chequeQueueDirection ? 'active' : ''}"
        id="cheque-direction-${key}" aria-pressed="${key === chequeQueueDirection}" onclick="filterChequeQueueDirection('${key}')">${label}${count ? ` <span class="cheque-queue-direction-count">${fmt(count)}</span>` : ''}</button>`;
    }).join('')}
  </div>`;
  if (!rows.length) {
    chequeQueueMonth = '';
    target.innerHTML = `${directionChips}<div class="cheque-queue-empty">
      <strong>${t('ثبت اولین چک', 'Record your first cheque')}</strong>
      <p>${t('چک مشتری را با «چک دریافتی» و چک صادرشده برای تأمین‌کننده را با «چک پرداختی» ثبت کن.', 'Use Incoming cheque for a customer cheque and Outgoing cheque for one issued to a supplier.')}</p>
      <p>${t('واگذاری به تأمین‌کننده هنگام ثبت چک دریافتی یا از ردیف همان چک انجام می‌شود.', 'Hand over a cheque to a supplier when recording it or from its row.')}</p>
    </div>`;
    return;
  }
  const months = chequeQueueMonthlyDensity(rows, DateService.monthKey(DateService.currentMonth()));
  if (!months.some(([key]) => key === chequeQueueMonth)) chequeQueueMonth = '';
  const searched = rows.filter(row => [row.customer, row.supplier, row.record.cheque.sayad_id, row.record.cheque.serial]
    .some(text => _tpSearchNormalize(text).includes(query)));
  const visible = sortChequeQueueRows(searched.filter(row =>
    chequeQueueMatches(row, chequeQueueFilter, chequeQueueDirection, chequeQueueMonth)), chequeQueueSort);
  const labels = { pending: t('در جریان', 'Pending'), all: t('همه', 'All'), today: t('امروز', 'Today'),
    week: t('۷ روز آینده', 'Next 7 days'), overdue: t('عقب‌افتاده', 'Overdue'), sayad: t('در انتظار صیاد', 'Awaiting Sayad'),
    cleared: t('وصول‌شده', 'Cleared'), bounced: t('برگشتی', 'Bounced') };
  const chips = Object.keys(CHEQUE_QUEUE_FILTERS).map(key => [key, searched.filter(row =>
    chequeQueueMatches(row, key, chequeQueueDirection, chequeQueueMonth)).length]);
  const sum = (label, matching, cls) => {
    const totals = new Map();
    for (const { record } of matching) {
      const currency = _moneyCurrency(record.currency);
      totals.set(currency, (totals.get(currency) || 0) + (Number(record.cheque.amount) || 0));
    }
    return totals.size ? `<span>${label} <strong class="${cls}">${[...totals].map(([currency, total]) => _moneyLabel(total, currency)).join(' + ')}</strong></span>` : '';
  };
  const pending = visible.filter(row => row.pending);
  const sums = money ? sum(t('دریافتی در جریان', 'Incoming'), pending.filter(row => row.direction === 'in' && !row.handedOff), 'receipt-settled') +
    sum(t('پرداختی در جریان', 'Outgoing'), pending.filter(row => row.direction === 'out' && !row.handedOff), 'receipt-pending') +
    sum(t('واگذارشده در جریان', 'Handed over'), pending.filter(row => row.handedOff), '') +
    sum(t('دریافتی برگشتی', 'Bounced incoming'), visible.filter(row => row.direction === 'in' && Number(row.record.cheque.status) === 2), 'receipt-bounced') +
    sum(t('پرداختی برگشتی', 'Bounced outgoing'), visible.filter(row => row.direction === 'out' && Number(row.record.cheque.status) === 2), 'receipt-bounced') : '';
  target.innerHTML = `${_chequeQueueKpiHtml(rows, money)}${directionChips}${chequeQueueTimelineHtml(months, money)}
  <div class="table-header cheque-queue-filters"><div class="cheque-queue-chip-groups"><div class="chip-bar" role="group" aria-label="${t('وضعیت چک', 'Cheque status')}">
    ${chips.map(([key, count]) => `<button type="button" class="chip ${key === chequeQueueFilter ? 'active' : ''}"
        id="cheque-time-${key}" aria-pressed="${key === chequeQueueFilter}" onclick="filterChequeQueue('${key}')">${labels[key]} ${fmt(count)}</button>`).join('')}
  </div>
    <select class="form-select cheque-queue-sort" id="cheque-queue-sort" aria-label="${t('مرتب‌سازی چک‌ها', 'Sort cheques')}" onchange="sortChequeQueue(this.value)">
      <option value="due">${t('نزدیک‌ترین سررسید', 'Nearest due date')}</option>
      ${money ? `<option value="amount" ${chequeQueueSort === 'amount' ? 'selected' : ''}>${t('بیشترین مبلغ', 'Highest amount')}</option>` : ''}
    </select>
  </div>${sums ? `<div class="sales-sums">${sums}</div>` : ''}</div>
  ${visible.length ? visible.map(row => {
    const cheque = row.record.cheque;
    const party = [row.customer, row.supplier].filter(Boolean).map(escapeHtml).join(' ← ');
    const kind = row.handedOff ? 'واگذارشده' : row.direction === 'out' ? 'پرداختی' : 'دریافتی';
    const rawSayad = String(cheque.sayad_id || '').trim();
    const sayadHtml = rawSayad
      ? `<bdi dir="ltr" class="cheque-sayad-num">${escapeHtml(_formatSayadId(rawSayad))}</bdi><button type="button" class="cheque-sayad-copy" onclick="copyChequeSayadId('${escapeHtml(rawSayad)}')" title="${t('کپی شناسه صیادی', 'Copy Sayad ID')}">📋 ${t('کپی', 'Copy')}</button>`
      : '';
    return `<article class="cheque-queue-row">
      <div><strong>${party || 'طرف حساب'}</strong><span class="cheque-queue-meta">${kind}${sayadHtml ? ` · ${sayadHtml}` : ''}</span></div>
      <div>${money ? `<span class="receipt-${_receiptState(row.record)}">${_moneyLabel(cheque.amount, row.record.currency)}</span>` : ''}
        <span class="cheque-queue-meta">سررسید ${escapeHtml(_invoiceDisplayDate(row.due) || '—')}${row.pending && row.due && Number.isFinite(row.days) ? ` · <span class="receipt-${_reminderWhen(row.days).state}">${_reminderWhen(row.days).label}</span>` : ''}</span>
        ${row.pending ? `<span class="cheque-queue-meta">${[0, 1, 3, 7].includes(cheque.remind_days) ? (cheque.remind_days === 0 ? '🔔 یادآور روز سررسید' : `🔔 یادآور ${fa(cheque.remind_days)} روز قبل + روز سررسید`) : '🔕 بدون یادآور'}</span>` : ''}</div>
      <div>${_chequeRowBadgesHtml(row)}${chequeQueueUrgentSayad(row)
        ? `<span class="cheque-sayad-urgent">${t('⚠️ صیاد نزدیک سررسید', '⚠️ Sayad action due soon')}</span>` : ''}</div>
      <div class="cheque-bank-actions">${chequeQueueActionHtml(row, supplierAccess)}${row.direction === 'in' && !row.handedOff && (row.pending || Number(cheque.status) === 2) && typeof openCollectionFollowupModal === 'function' ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openCollectionFollowupModal({studentId:${Number(row.record.student_id || 0)},customerName:'${_tpOnclickStr(row.customer || '')}',amount:${Math.round(Number(cheque.amount) || 0)},currency:'${_tpOnclickStr(_moneyCurrency(row.record.currency))}',dueDate:'${_tpOnclickStr(row.due || '')}',kind:'cheque',overdue:${Number(cheque.status) === 2 || (Number.isFinite(row.days) && row.days < 0) ? 'true' : 'false'},chequeInfo:'${_tpOnclickStr(rawSayad ? 'صیاد ' + rawSayad : '')}'})" title="ارسال پیام یادآوری چک در واتساپ">💬 یادآوری</button>` : ''}</div>
    </article>`;
  }).join('') : '<div class="empty">چکی برای این فیلتر پیدا نشد.</div>'}`;
  const cards = target.querySelector('.cheque-month-cards');
  if (cards) cards.scrollLeft = scroll;
}

function sortChequeQueue(sort) {
  chequeQueueSort = sort === 'amount' && _teamCanSeeFinanceAmounts() ? 'amount' : 'due';
  renderChequeQueueResults();
  document.getElementById('cheque-queue-sort')?.focus();
}

function filterChequeQueue(filter) {
  renderChequeQueueResults(chequeQueueSearch, filter);
  document.getElementById('cheque-time-' + chequeQueueFilter)?.focus();
}

function openChequeQueueKpi(direction, filter) {
  chequeQueueDirection = direction;
  filterChequeQueue(filter);
}

function filterChequeQueueDirection(direction) {
  chequeQueueDirection = ['in', 'out', 'handoff'].includes(direction) ? direction : 'all';
  renderChequeQueueResults();
  document.getElementById('cheque-direction-' + chequeQueueDirection)?.focus();
}

function filterChequeQueueMonth(month) {
  chequeQueueMonth = chequeQueueMonth === month ? '' : month;
  renderChequeQueueResults();
  document.getElementById('cheque-month-' + (month || 'all'))?.focus({ preventScroll: true });
}

async function renderChequeQueue() {
  updateTopbarActions('');
  const t = _invoiceText;
  setContent(`<section class="table-card cheque-queue">
      <header class="table-header cheque-queue-top">
        <div class="title-wrap">
          <h2 class="title">${t('چک‌ها', 'Cheques')}</h2>
          <span class="subtitle">${t('مدیریت چک‌های دریافتی، پرداختی و واگذارشده', 'Manage incoming, outgoing and handed-over cheques')}</span>
        </div>
        <div class="tp-list-search-source"><input class="form-input" type="search" id="cheque-queue-search" aria-label="جست‌وجوی چک‌ها" placeholder="نام طرف حساب یا شناسه صیادی"
          value="${escapeHtml(chequeQueueSearch)}" oninput="renderChequeQueueResults(this.value)"></div>
        <div class="cheque-queue-add-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="openGeneralPaymentModal(true)">+ ${t('چک دریافتی', 'Incoming cheque')}</button>
          ${canSeeChequeSuppliers() ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openSupplierPaymentModal(null,null,true)">+ ${t('چک پرداختی', 'Outgoing cheque')}</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm cheque-capture-btn" data-ai-cheque onclick="openChequeCapture()">${_aiChequeLabel()}</button>
          <button type="button" class="btn btn-ghost btn-sm" data-ai-cheque onclick="traceChequeFromPhoto()">🔎 ${t('استعلام با عکس چک', 'Trace by photo')}</button>
          ${_teamCanSeeFinanceAmounts() ? `<button type="button" class="btn btn-ghost btn-sm cheque-advisor-btn" data-ai-text${_aiTextHidden()} onclick="openChequeAdvisor()">✨ ${t('تحلیل هوشمند', 'Smart analysis')}</button>` : ''}
        </div>
      </header>
      <div id="cheque-queue-results">در حال بارگیری چک‌ها…</div>
    </section>`);
  try {
    await _ensureCompleteBusinessParts(['students', 'payments', ...(canSeeChequeSuppliers() ? ['expenses'] : [])]);
  } catch (error) {
    const target = document.getElementById('cheque-queue-results');
    if (target) target.innerHTML = '<div class="empty">بارگیری کامل نشد. <button class="btn btn-ghost btn-sm" onclick="renderPayments()">تلاش دوباره</button></div>';
    return;
  }
  if (currentPage === 'payments' && _paymentsTab === 'cheques') renderChequeQueueResults();
}

function chequeHandoffHistoryHtml(expense, customer, supplier) {
  const info = expense?.cheque_handoff;
  if (!info) return '';
  const events = info.history?.length ? info.history : [{
    status: info.status, supplier, route: info.route, legacyDate: info.started,
  }];
  const time = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' });
  return `<details class="form-group full cheque-details" open>
    <summary>سابقه واگذاری</summary>
    <p>مشتری: ${escapeHtml(customer || '—')} · تأمین‌کننده: ${escapeHtml(supplier || '—')}</p>
    <ol class="cheque-history">${[...events].reverse().map(event => {
      const date = event.at ? new Date(event.at) : null;
      const label = date && Number.isFinite(date.getTime()) ? time.format(date)
        : event.legacyDate ? 'شروع واگذاری: ' + (DateService.disp(event.legacyDate) || '') : '';
      return `<li><strong>${escapeHtml(CHEQUE_HANDOFF_STATUS[event.status] || '')}</strong>
        <span>${escapeHtml(event.supplier || '')}${label ? ' · ' + escapeHtml(label) : ''}</span></li>`;
    }).join('')}</ol>
  </details>`;
}

async function openChequeHandoff(id, presetSupplierId) {
  if (!canSeeChequeSuppliers()) { showToast('دسترسی به تأمین‌کنندگان لازم است', 'error'); return; }
  await _ensureBusinessPartLoaded('expenses');
  await _ensureBusinessPartLoaded('payments');
  await _ensureBusinessPartLoaded('students');
  const p = (_db.payments || []).find(row => String(row.id) === String(id));
  if (!p?.cheque) { showToast('چک دریافتی پیدا نشد', 'error'); return; }
  const expense = chequeHandoffExpense(id);
  const previous = expense?.cheque_handoff;
  const partyName = id => {
    const person = (_db.students || []).find(row => String(row.id) === String(id));
    return [person?.name, person?.lname].filter(Boolean).join(' ');
  };
  const locked = previous && previous.status !== 'cancelled';
  const suppliers = _suppliersForFinance({ existingSupplierId: locked ? expense.supplier_id : null });
  if (!suppliers.length) { showToast('ابتدا تأمین‌کننده را ثبت کن', 'error'); return; }
  const preset = !locked && suppliers.find(supplier => String(supplier.id) === String(presetSupplierId));
  const selectedSupplierId = preset ? preset.id : expense?.supplier_id;
  const route = previous?.route || (p.cheque.sayad === 3 ? 'transfer' : 'direct');
  const currentStatus = previous?.status || 'pending';
  const disable = locked ? 'disabled' : '';
  openModal('واگذاری چک مشتری به تأمین‌کننده', `
    <div class="form-grid">
      <div class="form-group full">
        <strong>${_teamCanSeeFinanceAmounts() ? `${_moneyLabel(p.cheque.amount, p.currency)} · ` : ''}سررسید ${escapeHtml(DateService.disp(p.cheque.due) || '')}</strong>
        <span dir="ltr">${escapeHtml(p.cheque.sayad_id)}</span>
      </div>
      <div class="form-group">
        <label class="form-label" for="ch-supplier">تأمین‌کننده</label>
        <select class="form-select" id="ch-supplier" ${disable}>
          <option value="">انتخاب تأمین‌کننده</option>
          ${suppliers.map(s => `<option value="${Number(s.id)}" ${String(s.id) === String(selectedSupplierId) ? 'selected' : ''}>${escapeHtml([s.name, s.lname].filter(Boolean).join(' '))}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="ch-route">مسیر واگذاری</label>
        <select class="form-select" id="ch-route" ${disable}>
          <option value="direct" ${route === 'direct' ? 'selected' : ''}>ثبت مستقیم مشتری به نام تأمین‌کننده</option>
          <option value="transfer" ${route === 'transfer' ? 'selected' : ''}>انتقال چک ثبت‌شده به نام ما</option>
        </select>
      </div>
      <div class="form-group full">
        <p class="tp-field-hint">اگر مشتری هنوز چک را ثبت نکرده، می‌تواند برگ چک و ثبت صیاد را به نام تأمین‌کننده انجام دهد. اگر چک به نام توست، ابتدا دریافت را تأیید کن و سپس از گزینه «انتقال چک» در صیاد استفاده کن. تأمین‌کننده در هر دو مسیر باید دریافت را در صیاد تأیید کند.</p>
        <div class="cheque-bank-actions"><a class="btn btn-ghost btn-sm" href="https://cbi.ir/page/20914.aspx" target="_blank" rel="noopener noreferrer">راهنمای بانک مرکزی ↗</a>
        <a class="btn btn-primary btn-sm" href="https://cbi.ir/EstelamPichak/22036.aspx" target="_blank" rel="noopener noreferrer">استعلام ثبت به نام ذی‌نفع ↗</a></div>
      </div>
      <div class="form-group">
        <label class="form-label" for="ch-status">وضعیت واگذاری (ثبت دستی)</label>
        <select class="form-select" id="ch-status" ${currentStatus === 'cleared' ? 'disabled' : ''}>${Object.entries(CHEQUE_HANDOFF_STATUS).map(([key, label]) =>
          `<option value="${key}" ${key === currentStatus ? 'selected' : ''}>${label}</option>`).join('')}</select>
        ${currentStatus === 'cleared' ? '<span class="tp-field-hint">چک وصول‌شده تغییر وضعیت مستقیم ندارد؛ در صورت نیاز سند اصلاحی ثبت کن.</span>' : ''}
      </div>
      ${chequeReminderOptionsHtml('ch-reminder', p.cheque.remind_days)}
      ${chequeHandoffHistoryHtml(expense, partyName(p.student_id), partyName(expense?.supplier_id))}
      <div class="form-group">${calendarDateFieldHtml('ch-date', escapeHtml(p.cheque.cleared || ''), 'تاریخ وصول', false)}</div>
      <div class="form-group full">
        <label class="form-label" for="ch-note">یادداشت یا شماره پیگیری انتقال</label>
        <input class="form-input" id="ch-note" value="${escapeHtml(expense?.description || '')}" maxlength="240">
        <span class="tp-field-hint">با ثبت وصول، مبلغ هم از مانده مشتری و هم از بدهی تأمین‌کننده کم می‌شود. حساب بانکی تیم‌پالس گردش نقدی ثبت نمی‌کند.</span>
      </div>
    </div>
  `, [
    { label: 'ذخیره واگذاری', cls: 'btn-primary', action: `saveChequeHandoff(${Number(id)})` },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}

async function saveChequeHandoff(id) {
  const get = key => document.getElementById('ch-' + key)?.value || '';
  try {
    saveChequeHandoffRecord(id, get('supplier'), get('route'), get('status'), readCalendarDateField('ch-date'), get('note').trim(), get('reminder') === '' ? null : Number(get('reminder')));
  } catch (error) {
    showToast(error.message, 'error');
    return;
  }
  closeModal();
  showToast('واگذاری چک ذخیره شد', 'success');
  try { await _syncToServer(); } catch (error) { /* durable local changes retry on sync */ }
  if (currentPage === 'payments') await renderPayments();
  else if (currentPage === 'suppliers') await renderSuppliers();
}

async function openEditPayment(id, split = false) {
  const payments = await window.api.payments.getAll();
  const p = payments.find(x => x.id === id);
  if (!p) return;
  if (_isLockedRefund(p)) return showToast('ویرایش استرداد وجه فقط با مدیر است', 'error');
  if (p.cheque?.handed_off) return openChequeHandoff(id);
  const packages = await window.api.packages.getByStudent(p.student_id);
  const pkgOptions = paymentPackageOptionsHtml(packages, { includeNew: false, selectedId: p.package_id || null });

  openModal(`✏️ ویرایش دریافت — ${escapeHtml(p.name)} ${escapeHtml(p.lname)}`, `
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">بابت</label>
        <select class="form-select" id="ep-pkg">${pkgOptions}</select>
      </div>
      <div class="form-group">
        <label class="form-label" for="ep-amount" id="ep-amount-label">مبلغ دریافتی الان *</label>
        <input class="form-input amount-input" id="ep-amount" inputmode="decimal" value="${Number(p.cheque?.amount ?? p.amount)}" oninput="_syncReceiptAccountWarn('ep')">
      </div>
      <div class="form-group">
        <label class="form-label">واحد پول</label>
        <select class="form-select" id="ep-currency">${currencyOptions(p.currency||_mainCurrency())}</select>
      </div>
      <div class="form-group">
        <label class="form-label" for="ep-date" id="ep-date-label">تاریخ (شمسی) *</label>
        <input class="form-input jdate" id="ep-date" value="${escapeHtml(p.cheque?.recorded || p.date_jalali || '')}">
      </div>
      <div class="form-group">
        <label class="form-label" for="ep-cheque-mode">روش دریافت</label>
        <select class="form-select" id="ep-cheque-mode" onchange="toggleChequeFields('ep')" ${p.cheque ? 'disabled' : ''}>
          <option value="other">سایر روش‌ها</option>
          <option value="cheque" ${p.cheque ? 'selected' : ''}>چک صیادی</option>
        </select>
        <input class="form-input" aria-label="شرح روش دریافت" id="ep-method" ${p.cheque ? 'hidden' : ''} value="${escapeHtml(p.method||'')}">
      </div>
      ${chequeFieldsHtml('ep', p.cheque, false)}
      <div class="form-group">
        <label class="form-label" for="ep-account">واریز به حساب</label>
        <select class="form-select" id="ep-account" onchange="_syncReceiptAccountWarn('ep')">${financialAccountOptionsHtml(p.account_id)}</select>
        <span class="tp-field-warn" id="ep-account-warn" hidden></span>
        ${_receiptChequeHintHtml('ep')}
      </div>
      <div class="form-group full">
        <label class="form-label">🔒 یادداشت داخلی</label>
        <input class="form-input" id="ep-note" value="${escapeHtml(p.note||'')}">
        <span class="tp-field-hint">فقط برای خودتان؛ در صورتحساب، چاپ و لینک به مشتری نمی‌رود</span>
      </div>
    </div>
    ${window._financeDocHistoryHtml?.(['payments', id]) || ''}
  `, [
    { label: 'ذخیره', cls: 'btn-primary', action: `savePaymentEdit(${id})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  _syncReceiptChequeLabels('ep');
  _mountReceiptAllocation('ep', p.student_id, p, split);
  if (typeof _syncReceiptAccountWarn === 'function') _syncReceiptAccountWarn('ep');
  initDatePickers();
}


async function savePaymentEdit(id) {
  const amountRaw = document.getElementById('ep-amount')?.value?.trim() ?? '';
  const amount = _receiptAmountNumber(amountRaw);
  const allocations = _readReceiptAllocations('ep');
  if (allocations === false) return;
  const date = document.getElementById('ep-date')?.value;
  if (amountRaw === '' || !Number.isFinite(amount) || amount < 0) { showToast('مبلغ معتبر وارد کنید (صفر مجاز است)', 'error'); return; }
  if (!date) { showToast('تاریخ را وارد کنید', 'error'); return; }
  const payments = await window.api.payments.getAll();
  const p = payments.find(x => x.id === id);
  if (p?.cheque?.handed_off) { showToast('این چک را از فرم واگذاری ویرایش کن', 'error'); return; }
  let cheque;
  if (p?.cheque || document.getElementById('ep-cheque-mode')?.value === 'cheque') {
    try {
      cheque = readChequeFields('ep', amount, date, payments, id);
      if (p?.cheque?.handoff_status) cheque.handoff_status = p.cheque.handoff_status;
    }
    catch (error) { showToast(error.message, 'error'); return; }
  }
  const pkgValue = document.getElementById('ep-pkg')?.value;
  // Only a form that showed the split may clear it.
  const clearsSplit = p?.allocations?.length && (pkgValue !== '__general__' || document.getElementById('ep-allocation'));
  await window.api.payments.update({
    id,
    amount: cheque && !cheque.cleared ? 0 : amount,
    date: cheque?.cleared || date,
    cheque,
    package_id: allocations || pkgValue === '__general__' ? null : +pkgValue,
    ...(allocations || clearsSplit ? { allocations: allocations || [] } : {}),
    currency: document.getElementById('ep-currency')?.value,
    method: cheque ? 'چک' : document.getElementById('ep-method')?.value,
    account_id: document.getElementById('ep-account')?.value || null,
    note: document.getElementById('ep-note')?.value,
  });
  try { await _syncToServer(); } catch (e) {}
  const fromBankRec = typeof _bankRecReturning === 'function' && _bankRecReturning();
  closeModal();
  showToast('ذخیره شد ✓', 'success');
  if (currentPage === 'payments') await renderPayments();
  else if (fromBankRec) await renderPage(); // از مغایرت‌گیری باز شده؛ به همان فهرست برمی‌گردد
  else { allStudents = await window.api.students.getAll(); await openStudentDetail(p.student_id); }
}


async function deletePayment(id, context) {
  // No confirm: the delete can be undone for a few seconds instead.
  const payments = await window.api.payments.getAll();
  const p = payments.find(x => x.id === id);
  if (_isLockedRefund(p)) return showToast('حذف استرداد وجه فقط با مدیر است', 'error');
  if (window._financeLockStops?.('payments', p, null)) return;
  if (p?.cheque?.handed_off || p?.cheque?.handoff_status) { showToast('این دریافت به سابقه واگذاری چک متصل است', 'error'); return; }
  const rerender = async () => {
    if (context === 'payments') await renderPayments();
    else { allStudents = await window.api.students.getAll(); if (p) await openStudentDetail(p.student_id); }
  };
  await _tpUndoableDelete({
    label: 'پرداخت حذف شد',
    collections: ['payments', 'reminders'],
    run: () => {
      if (typeof _cancelAutoMessage === 'function') void _cancelAutoMessage('payment', id);
      return window.api.payments.delete(id);
    },
    refresh: rerender,
  });
  await rerender();
}

// ── General "add payment" (from Payments page) ────────────────────────────────

async function openGeneralPurchaseModal() {
  allStudents = allStudents.length ? allStudents : await window.api.students.getAll();
  return openNewPurchase(null);
}

function confirmGeneralPurchaseStudent() {
  const id = +document.getElementById('gpur-student')?.value;
  closeModal();
  if (id) openNewPurchase(id);
}

function _serviceCatalogMarginState(ptId, sellingPrice, buyInfo, minMarginPct, partnerPrice = 0, pt = null) {
  const unitCost = typeof _catalogBaseCost === 'function' ? _catalogBaseCost(pt, buyInfo) : Number(buyInfo?.price) || 0;
  if (!(unitCost > 0) || typeof calculateProductMargin !== 'function') {
    return { rowClass: '', html: '' };
  }
  const currency = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const calc = calculateProductMargin({
    unitCost,
    sellingPrice,
    minMarginPct,
    currency,
  });
  if (!calc) return { rowClass: '', html: '' };
  const t = typeof _invoiceText === 'function' ? _invoiceText : (fa) => fa;
  const fmtPct = typeof _fmtMarginPct === 'function' ? _fmtMarginPct : n => String(Math.round(n * 10) / 10);
  const pctUnit = t('٪', '%');
  const parts = [];
  if (calc.hasMinMargin && calc.suggestedPrice != null) {
    parts.push(`<span>${t(
      `پیشنهاد با ${fmtPct(minMarginPct)}٪ سود روی خرید:`,
      `Suggested (${fmtPct(minMarginPct)}% on cost):`
    )} <strong>${fmt(calc.suggestedPrice)}</strong></span>`);
  }
  const underBuy = price => !(buyInfo?.price > 0) ? !(Number(pt?.replacement_cost) >= unitCost) : price < buyInfo.price;
  let rowClass = '';
  if (calc.sellingPrice > 0) {
    const mText = `${fmtPct(calc.marginPct, calc.belowMin ? minMarginPct : null)}${pctUnit}`;
    if (calc.status === 'loss') {
      rowClass = ' is-loss';
      parts.push(`<span class="service-margin-badge is-loss">${underBuy(calc.sellingPrice) ? t(`زیر قیمت خرید (${mText})`, `Below cost (${mText})`) : t(`زیر قیمت جایگزینی (${mText})`, `Below replacement cost (${mText})`)}</span>`);
    } else if (calc.belowMin) {
      rowClass = ' is-low';
      parts.push(`<span class="service-margin-badge is-low">${t(`کمتر از حداقل سود (${mText})`, `Below min margin (${mText})`)}</span>`);
    } else {
      parts.push(`<span class="service-margin-badge is-ok">${t(`سود روی خرید ${mText}`, `Profit on cost ${mText}`)}</span>`);
    }
  }
  const pPrice = _pkgTypePrice(partnerPrice);
  if (pPrice > 0) {
    const pCalc = calculateProductMargin({ unitCost, sellingPrice: pPrice, minMarginPct, currency });
    if (pCalc) {
      const pmText = `${fmtPct(pCalc.marginPct, pCalc.belowMin ? minMarginPct : null)}${pctUnit}`;
      if (pCalc.status === 'loss') {
        rowClass = ' is-loss';
        parts.push(`<span class="service-margin-badge is-loss">${underBuy(pPrice) ? t(`همکاری زیر قیمت خرید (${pmText})`, `Partner below cost (${pmText})`) : t(`همکاری زیر قیمت جایگزینی (${pmText})`, `Partner below replacement cost (${pmText})`)}</span>`);
      } else if (pCalc.belowMin) {
        if (!rowClass) rowClass = ' is-low';
        parts.push(`<span class="service-margin-badge is-low">${t(`سود همکاری کم (${pmText})`, `Low partner margin (${pmText})`)}</span>`);
      } else {
        parts.push(`<span class="service-margin-badge is-ok">${t(`سود همکاری روی خرید ${pmText}`, `Partner profit on cost ${pmText}`)}</span>`);
      }
    }
  }
  if (!parts.length) return { rowClass: '', html: '' };
  return {
    rowClass,
    html: `<div class="service-price-margin-bar" data-service-margin-row="${ptId}">${parts.join('')}</div>`,
  };
}

function _refreshServiceCatalogRowMargin(id, price, partnerPrice) {
  const rowEl = document.querySelector(`.service-price-row[data-service-row="${id}"]`);
  if (!rowEl) return;
  const canFinance = typeof _canViewFinanceMargin === 'function' ? _canViewFinanceMargin() : !_teamAccessSession();
  if (!canFinance) return;
  const lastBuys = typeof _lastPurchasePrices === 'function' ? _lastPurchasePrices() : new Map();
  const buyInfo = lastBuys.get(String(id));
  const policy = typeof _financePolicy === 'function' ? _financePolicy() : undefined;
  const pt = (PKG_TYPES || []).find(x => String(x.id) === String(id));
  const minMarginPct = policyMinMarginFor(policy, pt?.category);
  const effectivePrice = price !== undefined ? price : _pkgTypePrice(pt?.price);
  const effectivePartner = partnerPrice !== undefined ? partnerPrice : _pkgTypePrice(pt?.partner_price);
  const state = _serviceCatalogMarginState(id, effectivePrice, buyInfo, minMarginPct, effectivePartner, pt);
  rowEl.classList.remove('is-low', 'is-loss');
  if (state.rowClass) rowEl.classList.add(state.rowClass.trim());
  const existing = rowEl.querySelector('.service-price-margin-bar');
  if (!state.html) {
    if (existing) existing.remove();
    return;
  }
  if (existing) existing.outerHTML = state.html;
  else rowEl.insertAdjacentHTML('beforeend', state.html);
}

function _serviceCatalogSlowState(canFinance, lastBuys, thresholdDays) {
  if (!canFinance || !lastBuys || !lastBuys.size || typeof findSlowMovingProducts !== 'function') {
    return { items: [], byId: new Map(), html: '' };
  }
  const t = typeof _invoiceText === 'function' ? _invoiceText : (fa) => fa;
  const daysThreshold = Math.max(1, Math.floor(Number(thresholdDays) || 90));
  const todayDay = typeof _jalaliDayNum === 'function' && typeof _todayJalaliStr === 'function'
    ? _jalaliDayNum(_todayJalaliStr())
    : null;
  if (todayDay == null) return { items: [], byId: new Map(), html: '' };
  const mainCur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const items = findSlowMovingProducts({
    products: PKG_TYPES || [],
    purchases: _db.purchases || [],
    packages: _db.packages || [],
    todayDayNum: todayDay,
    thresholdDays: daysThreshold,
    mainCurrency: mainCur,
    jalaliDayNumFn: _jalaliDayNum,
    resolveProductIdFn: item => {
      if (item?.type_id != null && item.type_id !== '' && typeof _resolvePackageType === 'function') {
        const pt = _resolvePackageType(item.type_id);
        if (pt) return String(pt.id);
      }
      return '';
    },
  });
  const byId = new Map(items.map(it => [String(it.productId), it]));
  window._svcSlowCache = byId;
  const policy = typeof _financePolicy === 'function' ? _financePolicy() : undefined;
  const moneyRate = policy ? policy.money_cost_monthly_pct : undefined;
  const fmtPct = typeof _fmtMarginPct === 'function' ? _fmtMarginPct : n => String(n);
  const rateHint = typeof moneyRate === 'number' && Number.isFinite(moneyRate)
    ? `<div class="svc-slow-policy">${t(`هزینه ماهانه خواب سرمایه (سیاست مالی): ${fmtPct(moneyRate)}٪`, `Monthly capital holding cost (policy): ${fmtPct(moneyRate)}%`)}</div>`
    : `<div class="svc-slow-policy">${_isTeamGuest()
        ? t('هزینه ماهانه پول در تنظیمات وارد نشده است.', 'Monthly cost of money is not set in Settings.')
        : `${t('برای دیدن هزینه خواب سرمایه، هزینه ماهانه پول را', 'To see holding cost, set monthly cost of money')} <button type="button" class="invoice-credit-link" onclick="openFinancePolicySettings()">${t('در تنظیمات وارد کن', 'in Settings')}</button>.`
      }</div>`;
  const opts = [30, 60, 90, 180].map(d =>
    `<option value="${d}"${d === daysThreshold ? ' selected' : ''}>${fmt(d)} ${t('روز', 'days')}</option>`
  ).join('');
  const canFollowup = typeof _canCreateFollowups === 'function' ? _canCreateFollowups() : true;
  const activeBuyerCount = ids => {
    const set = new Set((ids || []).map(String));
    return (_db.students || []).filter(s => !s.archived && _isClientStudent(s) && set.has(String(s.id))).length;
  };
  const supplierNameOf = sid => {
    if (!sid) return '';
    const sup = (_db.students || []).find(s => String(s.id) === String(sid));
    return sup ? [sup.name, sup.lname].filter(Boolean).join(' ').trim() : '';
  };
  const listHtml = items.length
    ? items.map(it => {
        const buyers = activeBuyerCount(it.buyerStudentIds);
        const supName = supplierNameOf(it.lastSupplierId);
        const ageText = it.neverSold
          ? t(`از آخرین خرید (${fmt(it.daysSinceLastBuy)} روز پیش) فروشی ثبت نشده`, `No sales recorded since purchase (${fmt(it.daysSinceLastBuy)} days ago)`)
          : t(`${fmt(it.daysSinceLastSale)} روز از آخرین فروش گذشته`, `${fmt(it.daysSinceLastSale)} days since last sale`);
        return `<div class="svc-slow-item">
          <div class="svc-slow-head">
            <strong>${escapeHtml(it.productName)}</strong>
            <span class="service-margin-badge is-slow">${t('کم‌فروش (تقریبی)', 'Slow-moving (approx.)')} · ${escapeHtml(ageText)}</span>
          </div>
          <ul class="svc-slow-tips">
            <li>${buyers > 0
              ? `${t(`مشتری‌هایی که قبلاً این را خریده‌اند: ${fmt(buyers)} نفر`, `Previous buyers: ${fmt(buyers)} customer(s)`)} ${canFollowup ? `<button type="button" class="invoice-credit-link" onclick="_openSlowProductFollowup('${_tpOnclickStr(it.productId)}')">${t('پیگیری گروهی', 'Group follow-up')}</button>` : ''}`
              : t('مشتری قبلی فعالی برای این کالا ثبت نشده است.', 'No active past buyers recorded for this product.')
            }</li>
            <li>${t(`فروش تا قیمت خرید (حداقل ضرر): تا ${fmt(it.minLossPrice)} ${escapeHtml(mainCur)}`, `Sell down to purchase cost (min loss): down to ${fmt(it.minLossPrice)} ${escapeHtml(mainCur)}`)}</li>
            <li>${supName
              ? `${t(`تهاتر یا تعویض با تأمین‌کننده: ${escapeHtml(supName)}`, `Barter or exchange with supplier: ${escapeHtml(supName)}`)} <button type="button" class="invoice-credit-link" onclick="closeModal();openSupplierTransactions(${Number(it.lastSupplierId)})">${t('پرونده تأمین‌کننده', 'Supplier file')}</button>`
              : t('تهاتر یا تعویض با تأمین‌کننده را بررسی کن.', 'Consider barter or return with the supplier.')
            }</li>
          </ul>
        </div>`;
      }).join('')
    : `<p class="svc-slow-empty">${t(`در بازه ${fmt(daysThreshold)} روزه کالای کم‌فروشی پیدا نشد.`, `No slow-moving products found in the ${fmt(daysThreshold)}-day window.`)}</p>`;
  const html = `<details class="svc-slow-box" id="svc-slow-box"${items.length ? ' open' : ''}>
    <summary class="svc-slow-summary">
      <span>${t('کالاهای کم‌فروش (تقریبی)', 'Slow-moving products (approx.)')}</span>
      <span class="service-margin-badge ${items.length ? 'is-slow' : ''}">${fmt(items.length)}</span>
    </summary>
    <div class="svc-slow-body">
      <div class="svc-slow-meta-row">
        <span class="svc-slow-approx">${t('⚠️ تقریبی است — چون موجودی انبار ثبت نمی‌شود.', '⚠️ Approximate — inventory quantities are not tracked.')}</span>
        <label class="svc-slow-days-pick"><span>${t('آستانه:', 'Window:')}</span><select class="form-select" onchange="_setServiceCatalogSlowDays(this.value)">${opts}</select></label>
      </div>
      ${rateHint}
      ${listHtml}
    </div>
  </details>`;
  return { items, byId, html };
}

function _setServiceCatalogSlowDays(days) {
  window._svcSlowThresholdDays = Math.max(1, Math.floor(Number(days) || 90));
  if (currentPage === 'suppliers' && typeof _suppliersTab !== 'undefined' && _suppliersTab === 'catalog' && typeof renderSuppliers === 'function') {
    void renderSuppliers(typeof currentSuppliersSearch === 'function' ? currentSuppliersSearch() : '');
    return;
  }
  void openServiceProductsCatalog();
}

function _openSlowProductFollowup(productId) {
  const item = window._svcSlowCache?.get(String(productId));
  if (!item || !item.buyerStudentIds?.length) return;
  const t = typeof _invoiceText === 'function' ? _invoiceText : (fa) => fa;
  closeModal();
  void openBulkFollowup({
    studentIds: item.buyerStudentIds,
    defaultTitle: t(`پیشنهاد ${item.productName}`, `Offer for ${item.productName}`),
    defaultNote: t(`مشتری قبلی کالای «${item.productName}» — پیگیری برای فروش یا تخفیف ویژه`, `Past buyer of "${item.productName}" — follow up for repeat order or discount`),
  });
}

function catalogTierPricesHtml(pt) {
  if (typeof customPriceTiers !== 'function') return '';
  const tiers = customPriceTiers();
  if (!tiers.length) return '';
  return `<div class="catalog-tier-prices">${tiers.map(t => `<label>${escapeHtml(t.name)}
    <input class="form-input amount-input" data-num inputmode="numeric" placeholder="قیمت پایه"
      value="${pt?.tier_prices?.[t.id] ? fmt(pt.tier_prices[t.id]) : ''}"
      ${pt ? `onchange="saveCatalogTierPrice(${pt.id},'${t.id}',this)"` : `data-new-tier="${t.id}"`}>
  </label>`).join('')}</div>`;
}

async function saveCatalogTierPrice(id, tier, input) {
  const pt = (_db.package_types || []).find(row => String(row.id) === String(id));
  if (!pt || !customPriceTiers().some(t => t.id === tier)) return;
  const prices = { ...pt.tier_prices };
  const amount = _pkgTypePrice(input.value);
  if (amount > 0) prices[tier] = amount;
  else delete prices[tier];
  await window.api.packageTypes.update({ id, tier_prices: prices });
  PKG_TYPES = await window.api.packageTypes.getAll();
  input.value = amount ? fmt(amount) : '';
}

function catalogTaxExemptionHtml(pt) {
  if (typeof _invoiceTaxRate !== 'function' || !(_invoiceTaxRate() > 0)) return '';
  return `<label class="service-tax-exempt"><input type="checkbox" ${pt.tax_exempt === true ? 'checked' : ''}
    onchange="saveServiceTaxExemption(${pt.id}, this.checked)">معاف از مالیات بر ارزش افزوده</label>`;
}

async function saveServiceTaxExemption(id, tax_exempt) {
  await window.api.packageTypes.update({ id, tax_exempt });
  PKG_TYPES = await window.api.packageTypes.getAll();
}

function catalogExpiryTrackingHtml(pt) {
  if (!pt || pt.item_kind === 'service') return '';
  return `<label class="service-tax-exempt"><input type="checkbox" ${pt.track_expiry === true ? 'checked' : ''}
    onchange="saveServiceExpiryTracking(${pt.id}, this.checked)">📅 پیگیری تاریخ انقضا و شماره سری</label>`;
}

async function saveServiceExpiryTracking(id, track_expiry) {
  await window.api.packageTypes.update({ id, track_expiry: !!track_expiry });
  PKG_TYPES = await window.api.packageTypes.getAll();
  if (typeof showToast === 'function') showToast(track_expiry ? 'پیگیری تاریخ انقضا روشن شد ✓' : 'پیگیری تاریخ انقضا خاموش شد', 'info');
  if (currentPage === 'suppliers' && typeof renderSuppliers === 'function') await renderSuppliers(currentSuppliersSearch());
}

function catalogSerialTrackingHtml(pt) {
  if (!pt || pt.item_kind === 'service') return '';
  const on = pt.track_serial === true;
  return `<div class="serial-catalog-ctrl"><label class="service-tax-exempt"><input type="checkbox" ${on ? 'checked' : ''}
    onchange="saveServiceSerialTracking(${pt.id}, this.checked)">🔢 پیگیری شماره سریال (IMEI) و گارانتی</label>${on ? `<label class="serial-warranty-inline">گارانتی (ماه)
    <input class="form-input serial-warranty-inp" type="text" data-num inputmode="numeric" maxlength="3" placeholder="مثلاً 18" value="${Number(pt.warranty_months) > 0 ? Number(pt.warranty_months) : ''}" onchange="saveServiceWarrantyMonths(${pt.id}, this.value)">
  </label>` : ''}</div>`;
}

async function saveServiceSerialTracking(id, track_serial) {
  await window.api.packageTypes.update({ id, track_serial: !!track_serial });
  PKG_TYPES = await window.api.packageTypes.getAll();
  if (typeof showToast === 'function') showToast(track_serial ? 'پیگیری شماره سریال و گارانتی روشن شد ✓' : 'پیگیری شماره سریال خاموش شد', 'info');
  if (currentPage === 'suppliers' && typeof renderSuppliers === 'function') await renderSuppliers(currentSuppliersSearch());
}

async function saveServiceWarrantyMonths(id, raw) {
  const n = Math.round(Number(typeof enDigits === 'function' ? enDigits(String(raw || '')) : raw) || 0);
  const warranty_months = n > 0 && n <= 120 ? n : 0;
  await window.api.packageTypes.update({ id, warranty_months });
  PKG_TYPES = await window.api.packageTypes.getAll();
}

async function openServiceProductsCatalog() {
  if (typeof _loadInvoiceProfiles === 'function' && _moduleEnabled('invoices')) await _loadInvoiceProfiles();
  const canFinance = typeof _canViewFinanceMargin === 'function' ? _canViewFinanceMargin() : !_teamAccessSession();
  const showBuys = _moduleEnabled('suppliers') && canFinance;
  await _ensureCompleteBusinessParts(['packages', 'reminders', 'students', ...(showBuys ? ['purchases'] : [])]);
  PKG_TYPES = await window.api.packageTypes.getAll();
  const lastBuys = showBuys ? _lastPurchasePrices() : new Map();
  const policy = canFinance && typeof _financePolicy === 'function' ? _financePolicy() : undefined;
  const minMarginPct = policy ? policy.min_margin_pct : undefined;
  const slowState = _serviceCatalogSlowState(canFinance, lastBuys, window._svcSlowThresholdDays || 90);
  const orphanGroups = typeof _orphanPackageTypeGroups === 'function' ? _orphanPackageTypeGroups() : [];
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
        ? _invoiceText('حداقل سود قابل قبول در تنظیمات وارد نشده است.', 'Minimum acceptable margin is not set in Settings.')
        : `${_invoiceText('برای دیدن قیمت پیشنهادی کالاها، حداقل سود را', 'To see suggested product prices, set minimum margin')} <button type="button" class="invoice-credit-link" onclick="openFinancePolicySettings()">${_invoiceText('در تنظیمات وارد کن', 'in Settings')}</button>.`
      }</div>`
    : '';
  const rows = PKG_TYPES.length ? PKG_TYPES.map(pt => {
    const price = _pkgTypePrice(pt.price);
    const hint = _pkgTypeUnitHint(pt);
    const buyInfo = lastBuys.get(String(pt.id));
    const marginState = canFinance ? _serviceCatalogMarginState(pt.id, price, buyInfo, policyMinMarginFor(policy, pt.category), _pkgTypePrice(pt.partner_price), pt) : { rowClass: '', html: '' };
    const slowInfo = slowState.byId.get(String(pt.id));
    const slowChip = slowInfo
      ? `<div class="service-price-slow-tag"><span class="service-margin-badge is-slow">${_invoiceText(`کم‌فروش (تقریبی · ${fmt(slowInfo.inactiveDays)} روز)`, `Slow-moving (approx. · ${fmt(slowInfo.inactiveDays)}d)`)}</span></div>`
      : '';
    const kind = pt.item_kind === 'product' ? 'product' : 'service';
    return `<div class="service-price-row${marginState.rowClass}" data-service-row="${pt.id}" data-service-kind="${kind}">
      <input type="color" class="color-input" value="${escapeHtml(pt.color || '#7c6af7')}" title="رنگ کالا یا خدمت" onchange="saveServiceProductColor(${pt.id}, this.value)">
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
      <div class="service-price-amount">
        <input class="form-input amount-input sup-cat-partner-price" type="text" data-num min="0" inputmode="numeric" placeholder="قیمت همکاری (اختیاری)" title="قیمت همکاری / عمده (اختیاری)" value="${_pkgTypePrice(pt.partner_price) || ''}" oninput="_tpSyncFieldWords(this)" onchange="saveServiceProductPartnerPrice(${pt.id}, this.value)">
        <span class="tp-money-words sup-cat-field-words"${_pkgTypePrice(pt.partner_price) && typeof _tpFormatMoneyWords === 'function' ? '' : ' hidden'}>${_pkgTypePrice(pt.partner_price) && typeof _tpFormatMoneyWords === 'function' ? escapeHtml(_tpFormatMoneyWords(pt.partner_price)) : ''}</span>
        ${buyInfo ? `<small class="tp-field-hint">${_invoiceText('آخرین خرید', 'Last bought')}: ${fmt(buyInfo.price)}</small>` : ''}
      </div>
      ${typeof catalogTierPricesHtml === 'function' ? catalogTierPricesHtml(pt) : ''}
      ${typeof catalogTaxExemptionHtml === 'function' ? catalogTaxExemptionHtml(pt) : ''}
      ${typeof catalogExpiryTrackingHtml === 'function' ? catalogExpiryTrackingHtml(pt) : ''}
      ${typeof catalogSerialTrackingHtml === 'function' ? catalogSerialTrackingHtml(pt) : ''}
      ${marginState.html}
      ${slowChip}
    </div>`;
  }).join('') : `<div class="empty" style="padding:18px 12px"><span>📦</span>هنوز کالا یا خدمتی تعریف نشده</div>`;
  const productCount = PKG_TYPES.filter(pt => pt.item_kind === 'product').length;
  const serviceCount = PKG_TYPES.length - productCount;
  window._svcCatKindFilter = 'all';
  openModal('کالاها و خدمات', `
    ${orphanSection}
    ${unsetMarginBanner}
    ${slowState.html}
    <p class="tp-desc service-price-hint">نام، رنگ، واحد و قیمت پیش‌فرض — در فروش جدید همین مبلغ پیشنهاد می‌شود.</p>
    <div class="svc-cat-toolbar">
      ${PKG_TYPES.length > 5 ? `<input class="form-input" id="svc-cat-search" type="search" placeholder="جستجو در ${fa(PKG_TYPES.length)} کالا و خدمت…" oninput="_filterServiceCatalog(this.value)">` : '<span></span>'}
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" class="btn btn-ghost btn-sm" onclick="_openCatalogInSuppliers()">📦 مدیریت کامل در کالا و خدمات ↗</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="openServicesBulkImport()">📥 ورود گروهی از اکسل</button>
      </div>
    </div>
    ${PKG_TYPES.length > 1 ? `<div class="svc-cat-filter-row chip-bar" role="tablist" aria-label="فیلتر نوع کالا و خدمت">
      <button type="button" class="chip active" data-svc-kind-chip="all" onclick="_setServiceCatalogKindFilter('all')">همه (${fa(PKG_TYPES.length)})</button>
      <button type="button" class="chip" data-svc-kind-chip="product" onclick="_setServiceCatalogKindFilter('product')">📦 کالاها (${fa(productCount)})</button>
      <button type="button" class="chip" data-svc-kind-chip="service" onclick="_setServiceCatalogKindFilter('service')">✨ خدمات (${fa(serviceCount)})</button>
    </div>` : ''}
    <div class="service-price-list">${rows}<div id="svc-cat-filter-empty" class="empty" style="display:none;padding:14px">کالا یا خدمتی با این فیلتر پیدا نشد</div></div>
    <div class="service-price-add">
      <input type="color" class="color-input" id="svc-cat-new-color" value="#7c6af7" title="رنگ کالا یا خدمت">
      <input class="form-input" id="svc-cat-new-label" placeholder="نام کالا یا خدمت جدید">
      ${typeof _pkgItemKindSelectHtml === 'function' ? _pkgItemKindSelectHtml({}, { id: 'svc-cat-new-kind' }) : ''}
      ${_pkgUnitSelectHtml({}, { id: 'svc-cat-new-unit', customId: 'svc-cat-new-unit-label', onchange: 'onPkgUnitKindChange(this)' })}
      <div class="service-price-amount">
        <input class="form-input amount-input" id="svc-cat-new-price" type="text" inputmode="decimal" data-num min="0" placeholder="قیمت فروش (تومان)" oninput="_tpSyncFieldWords(this)">
        <span class="tp-money-words sup-cat-field-words" hidden></span>
      </div>
      <div class="service-price-amount">
        ${typeof catalogTierPricesHtml === 'function' ? catalogTierPricesHtml() : ''}
        <input class="form-input amount-input" id="svc-cat-new-partner-price" type="text" inputmode="decimal" data-num min="0" placeholder="قیمت همکاری (اختیاری)" title="قیمت همکاری / عمده (اختیاری)" oninput="_tpSyncFieldWords(this)">
        <span class="tp-money-words sup-cat-field-words" hidden></span>
      </div>
      <button class="btn btn-primary btn-sm" type="button" onclick="addServiceProductFromCatalog()">+ افزودن</button>
    </div>
  `, [
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function _openCatalogInSuppliers() {
  closeModal();
  _tpSuppliersTab('catalog');
}

function _setServiceCatalogKindFilter(kind) {
  window._svcCatKindFilter = ['product', 'service'].includes(kind) ? kind : 'all';
  document.querySelectorAll('[data-svc-kind-chip]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.svcKindChip === window._svcCatKindFilter);
  });
  _filterServiceCatalog(document.getElementById('svc-cat-search')?.value || '');
}

async function saveServiceProductPrice(id, price) {
  const next = _pkgTypePrice(price);
  await window.api.packageTypes.update({ id, price: next });
  const pt = PKG_TYPES.find(x => x.id === id);
  if (pt) pt.price = next;
  _refreshServiceCatalogRowMargin(id, next);
  showToast('قیمت ذخیره شد ✓', 'success');
}

async function saveServiceProductPartnerPrice(id, price) {
  const next = _pkgTypePrice(price);
  await window.api.packageTypes.update({ id, partner_price: next });
  const pt = PKG_TYPES.find(x => String(x.id) === String(id));
  if (pt) {
    if (next > 0) pt.partner_price = next;
    else delete pt.partner_price;
  }
  _refreshServiceCatalogRowMargin(id, undefined, next);
  const canFinance = typeof _canViewFinanceMargin === 'function' ? _canViewFinanceMargin() : !_teamAccessSession();
  const buy = canFinance && typeof _lastPurchasePrices === 'function' ? _lastPurchasePrices().get(String(id)) : null;
  if (next > 0 && buy && buy.price > 0 && next < buy.price) {
    showToast(`⚠️ قیمت همکاری ذخیره شد (زیر آخرین قیمت خرید: ${fmt(buy.price)})`, 'error');
  } else {
    showToast(next > 0 ? 'قیمت همکاری ذخیره شد ✓' : 'قیمت همکاری پاک شد ✓', 'success');
  }
}

async function saveServiceProductColor(id, color) {
  const next = color || '#7c6af7';
  await window.api.packageTypes.update({ id, color: next });
  const pt = PKG_TYPES.find(x => String(x.id) === String(id));
  if (pt) pt.color = next;
  _refreshCatalogRowThumb(id);
  showToast('رنگ ذخیره شد ✓', 'success');
}

function _catalogItemThumbInnerHtml(pt) {
  const img = typeof _pkgTypeImage === 'function' ? _pkgTypeImage(pt?.image) : (pt?.image || '');
  if (img) return `<img src="${escapeHtml(img)}" alt="" class="sup-cat-thumb-img">`;
  const kind = typeof _pkgTypeItemKind === 'function' ? _pkgTypeItemKind(pt?.item_kind) : '';
  const initial = String(pt?.label || '').trim().slice(0, 1) || (kind === 'product' ? '📦' : kind === 'service' ? '✨' : '•');
  return `<span class="sup-cat-thumb-letter">${escapeHtml(initial)}</span>`;
}

function _refreshCatalogRowThumb(id) {
  const pt = (PKG_TYPES || []).find(x => String(x.id) === String(id));
  if (!pt) return;
  const btn = document.querySelector(`.sup-cat-row[data-service-row="${pt.id}"] .sup-cat-thumb`);
  if (btn) {
    const hasImg = !!(typeof _pkgTypeImage === 'function' ? _pkgTypeImage(pt.image) : pt.image);
    btn.classList.toggle('has-img', hasImg);
    btn.style.background = hasImg ? 'transparent' : (pt.color || '#7c6af7');
    btn.innerHTML = _catalogItemThumbInnerHtml(pt);
  }
  const prev = document.getElementById('cat-media-preview');
  if (prev && String(prev.dataset.itemId || '') === String(pt.id)) {
    const hasImg = !!(typeof _pkgTypeImage === 'function' ? _pkgTypeImage(pt.image) : pt.image);
    prev.classList.toggle('has-img', hasImg);
    prev.style.background = hasImg ? 'transparent' : (pt.color || '#7c6af7');
    prev.innerHTML = _catalogItemThumbInnerHtml(pt);
    const delBtn = document.getElementById('cat-media-del-btn');
    if (delBtn) delBtn.hidden = !hasImg;
  }
}

function _compressCatalogItemImage(file) {
  return new Promise((resolve, reject) => {
    if (!file || !String(file.type || '').startsWith('image/')) {
      reject(new Error('لطفاً یک فایل تصویر انتخاب کنید'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error('حجم فایل تصویر بیش از حد مجاز است'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const render = (size, quality) => {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          const sw = img.naturalWidth || img.width || size;
          const sh = img.naturalHeight || img.height || size;
          const side = Math.min(sw, sh);
          const sx = Math.max(0, (sw - side) / 2);
          const sy = Math.max(0, (sh - side) / 2);
          ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
          let out = canvas.toDataURL('image/webp', quality);
          if (!out || !out.startsWith('data:image/webp')) {
            out = canvas.toDataURL('image/jpeg', quality);
          }
          return out;
        };
        let dataUrl = render(160, 0.78);
        if (dataUrl.length > 32000) dataUrl = render(128, 0.68);
        if (dataUrl.length > 46000) dataUrl = render(96, 0.62);
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(new Error('پردازش تصویر ممکن نشد'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('خواندن تصویر ممکن نشد'));
    };
    img.src = url;
  });
}

async function saveServiceProductImage(id, dataUrl) {
  const clean = typeof _pkgTypeImage === 'function' ? _pkgTypeImage(dataUrl) : String(dataUrl || '');
  await window.api.packageTypes.update({ id, image: clean });
  const pt = PKG_TYPES.find(x => String(x.id) === String(id));
  if (pt) {
    if (clean) pt.image = clean;
    else delete pt.image;
  }
  _refreshCatalogRowThumb(id);
  showToast(clean ? 'عکس ذخیره شد ✓' : 'عکس حذف شد و به رنگ برگشت ✓', 'success');
}

function openCatalogItemMediaModal(id) {
  const pt = (PKG_TYPES || []).find(x => String(x.id) === String(id));
  if (!pt) return;
  const hasImg = !!(typeof _pkgTypeImage === 'function' ? _pkgTypeImage(pt.image) : pt.image);
  const presets = ['#7c6af7', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#84cc16', '#64748b'];
  const presetHtml = presets.map(c =>
    `<button type="button" class="cat-media-dot${(pt.color || '#7c6af7').toLowerCase() === c ? ' is-active' : ''}" style="background:${c}" title="${c}" onclick="_pickCatalogItemPresetColor(${pt.id}, '${c}')"></button>`
  ).join('');
  openModal(`🖼 عکس و رنگ «${escapeHtml(pt.label)}»`, `
    <div class="cat-media-box">
      <div id="cat-media-preview" data-item-id="${pt.id}" class="cat-media-preview${hasImg ? ' has-img' : ''}" style="background:${hasImg ? 'transparent' : escapeHtml(pt.color || '#7c6af7')}">
        ${_catalogItemThumbInnerHtml(pt)}
      </div>
      <div class="cat-media-actions">
        <input type="file" id="cat-media-file" accept="image/*" hidden onchange="_onCatalogItemImageSelected(${pt.id}, this)">
        <button type="button" class="btn btn-primary btn-sm" onclick="_pickCatalogItemImageFile()">📷 انتخاب عکس</button>
        <button type="button" id="cat-media-del-btn" class="btn btn-ghost btn-sm" ${hasImg ? '' : 'hidden'} onclick="_removeCatalogItemImage(${pt.id})">🗑 حذف عکس</button>
        <small class="cat-media-hint">عکس خودکار کوچک و سبک ذخیره می‌شود (زیر ۱۵ کیلوبایت). پیش‌فرض همان رنگ سبک است.</small>
      </div>
    </div>
    <div class="cat-media-color-row">
      <span class="cat-media-color-label">رنگ پیش‌فرض:</span>
      <div class="cat-media-presets">${presetHtml}</div>
      <input type="color" id="cat-media-color-input" class="color-input" value="${escapeHtml(pt.color || '#7c6af7')}" title="رنگ دلخواه" onchange="saveServiceProductColor(${pt.id}, this.value)">
    </div>
  `, [
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function _pickCatalogItemImageFile() {
  document.getElementById('cat-media-file')?.click();
}

async function _onCatalogItemImageSelected(id, input) {
  const file = input?.files?.[0];
  if (!file) return;
  try {
    const dataUrl = await _compressCatalogItemImage(file);
    await saveServiceProductImage(id, dataUrl);
  } catch (err) {
    showToast(err?.message || 'ذخیره عکس ممکن نشد', 'error');
  } finally {
    if (input) input.value = '';
  }
}

async function _removeCatalogItemImage(id) {
  await saveServiceProductImage(id, '');
}

async function _pickCatalogItemPresetColor(id, color) {
  const inp = document.getElementById('cat-media-color-input');
  if (inp) inp.value = color;
  document.querySelectorAll('.cat-media-dot').forEach(el => {
    el.classList.toggle('is-active', el.getAttribute('title') === color);
  });
  await saveServiceProductColor(id, color);
}

async function saveServiceProductLabel(id, label) {
  const next = String(label || '').trim();
  if (!next) {
    showToast('نام خدمت را وارد کنید', 'error');
    await openServiceProductsCatalog();
    return;
  }
  const result = await window.api.packageTypes.update({ id, label: next });
  const pt = PKG_TYPES.find(x => x.id === id);
  if (pt) pt.label = next;
  if (result?.merged) {
    showToast(`${fa(result.merged)} مورد تکراری با حفظ سوابق ادغام شد ✓`, 'success');
    await openServiceProductsCatalog();
    return;
  }
  showToast('نام ذخیره شد ✓', 'success');
}

async function saveServiceProductKind(id, kind) {
  const next = typeof _pkgTypeItemKind === 'function' ? _pkgTypeItemKind(kind) : '';
  await window.api.packageTypes.update({ id, item_kind: next });
  const pt = PKG_TYPES.find(x => String(x.id) === String(id));
  if (pt) pt.item_kind = next;
  showToast('نوع ذخیره شد ✓', 'success');
  if (currentPage === 'suppliers' && typeof _suppliersTab !== 'undefined' && _suppliersTab === 'catalog' && typeof renderSuppliers === 'function') {
    await renderSuppliers(typeof currentSuppliersSearch === 'function' ? currentSuppliersSearch() : '');
  }
}

function _findDuplicateSkuItem(sku, excludeId, list) {
  const norm = (typeof _pkgTypeSku === 'function' ? _pkgTypeSku(sku) : String(sku || '').trim().slice(0, 40)).toUpperCase();
  if (!norm) return null;
  const arr = Array.isArray(list) ? list : (typeof PKG_TYPES !== 'undefined' && Array.isArray(PKG_TYPES) ? PKG_TYPES : []);
  return arr.find(pt => {
    if (!pt || (excludeId != null && String(pt.id) === String(excludeId))) return false;
    const cur = (typeof _pkgTypeSku === 'function' ? _pkgTypeSku(pt.sku) : String(pt.sku || '').trim()).toUpperCase();
    return cur === norm;
  }) || null;
}

// بارکد کالای قدیمی هنوز ممکن است در sku باشد؛ آن هم تکراری حساب می‌شود.
function _findDuplicateBarcodeItem(barcode, excludeId, list) {
  const key = _normalizeCatalogBarcode(barcode).toLowerCase();
  if (!key) return null;
  return (list || PKG_TYPES || []).find(pt => pt && (excludeId == null || String(pt.id) !== String(excludeId))
    && [pt.barcode, pt.sku].some(v => _normalizeCatalogBarcode(v).toLowerCase() === key)) || null;
}

// برنامه کدگذاری موارد بدون کد. به مورد کددار دست نمی‌زند و از شماره‌های گرفته‌شده می‌گذرد.
function _planMissingSkus(types, { scope = 'all', ids = null, prefix = '', start = 1001, width = 0 } = {}) {
  const taken = new Set((types || []).map(pt => _skuKey(_normalizeCatalogSku(pt?.sku))).filter(Boolean));
  const plan = [];
  let n = start;
  for (const pt of types || []) {
    if (!pt || _normalizeCatalogSku(pt.sku) || (ids && !ids.has(String(pt.id))) || (scope === 'product' && pt.item_kind !== 'product')) continue;
    let sku;
    do { sku = prefix + String(n++).padStart(width, '0'); } while (taken.has(_skuKey(sku)));
    taken.add(_skuKey(sku));
    plan.push({ id: pt.id, label: pt.label, sku });
  }
  return plan;
}

async function saveServiceProductCategory(id, category) {
  const next = typeof _pkgTypeCategory === 'function' ? _pkgTypeCategory(category) : String(category || '').trim().slice(0, 40);
  await window.api.packageTypes.update({ id, category: next });
  const pt = PKG_TYPES.find(x => String(x.id) === String(id));
  if (pt) {
    if (next) pt.category = next;
    else delete pt.category;
  }
  showToast(next ? 'دسته‌بندی ذخیره شد ✓' : 'دسته‌بندی حذف شد ✓', 'success');
  if (currentPage === 'suppliers' && typeof _suppliersTab !== 'undefined' && _suppliersTab === 'catalog' && typeof renderSuppliers === 'function') {
    await renderSuppliers(typeof currentSuppliersSearch === 'function' ? currentSuppliersSearch() : '');
  }
}

async function saveServiceProductSku(id, sku) {
  const next = typeof _pkgTypeSku === 'function' ? _pkgTypeSku(sku) : String(sku || '').trim().slice(0, 40);
  const dup = next ? _findDuplicateSkuItem(next, id) : null;
  await window.api.packageTypes.update({ id, sku: next });
  const pt = PKG_TYPES.find(x => x.id === id);
  if (pt) pt.sku = next;
  if (dup) {
    showToast(`کد ذخیره شد — توجه: قبلاً برای «${dup.label}» استفاده شده`, 'warning');
  } else {
    showToast('کد ذخیره شد ✓', 'success');
  }
  if (currentPage === 'suppliers' && typeof _suppliersTab !== 'undefined' && _suppliersTab === 'catalog') {
    const row = document.querySelector(`.sup-cat-row[data-service-row="${id}"]`);
    const genBtn = row?.querySelector('.sup-sku-inline-gen');
    if (genBtn) genBtn.hidden = !!next;
  }
}

async function saveServiceProductBarcode(id, value) {
  const barcode = _normalizeCatalogBarcode(value);
  const dup = _findDuplicateBarcodeItem(barcode, id);
  await window.api.packageTypes.update({ id, barcode });
  const pt = PKG_TYPES.find(x => String(x.id) === String(id));
  if (pt) _applyPkgTypeBarcode(pt, { barcode });
  if (dup) showToast(`بارکد ذخیره شد — توجه: قبلاً برای «${dup.label}» ثبت شده`, 'warning');
  else showToast(barcode ? 'بارکد ذخیره شد ✓' : 'بارکد برداشته شد ✓', 'success');
}

async function saveServiceProductPackQty(id, input) {
  const raw = String(input?.value ?? '').trim();
  const before = PKG_TYPES.find(x => String(x.id) === String(id));
  const next = _packQty({ unit: before?.unit, pack_qty: raw });
  if (raw && !next && _stockParseQty(raw) !== 1) {
    input.value = _packQty(before) || '';
    showToast('تعداد در بسته باید عددی بیشتر از ۱ باشد', 'error');
    return;
  }
  await window.api.packageTypes.update({ id, pack_qty: next });
  const pt = PKG_TYPES.find(x => String(x.id) === String(id));
  if (pt) _applyPkgTypePack(pt, { pack_qty: next });
  input.value = next || '';
  showToast(next ? `هر بسته ${fa(next)} تا؛ هنگام اسکن «بسته یا دانه» پرسیده می‌شود ✓` : 'تعداد در بسته برداشته شد ✓', 'success');
}

function fillSmartSkuForNewItem() {
  const inp = document.getElementById('svc-cat-new-sku');
  if (!inp) return;
  const kind = document.getElementById('svc-cat-new-kind')?.value || '';
  inp.value = inp.dataset.auto = _suggestNextCatalogSku(PKG_TYPES, { kind });
  inp.focus();
  inp.select?.();
}

async function generateSmartSkuForCatalogItem(id) {
  const pt = (PKG_TYPES || []).find(x => String(x.id) === String(id));
  if (!pt) return;
  const existing = typeof _pkgTypeSku === 'function' ? _pkgTypeSku(pt.sku) : String(pt.sku || '').trim();
  if (existing) {
    showToast('این مورد از قبل کد دارد', 'info');
    return;
  }
  const next = _suggestNextCatalogSku(PKG_TYPES, { kind: pt.item_kind || '' });
  await window.api.packageTypes.update({ id: pt.id, sku: next });
  pt.sku = next;
  const row = document.querySelector(`.sup-cat-row[data-service-row="${pt.id}"]`);
  const inp = row?.querySelector('.sup-sku-inline');
  if (inp) inp.value = next;
  const genBtn = row?.querySelector('.sup-sku-inline-gen');
  if (genBtn) genBtn.remove();
  showToast(`کد ${next} ثبت شد ✓`, 'success');
}

let _bulkSkuOnlyIds = null;

function _readBulkSkuOptions() {
  const val = id => document.getElementById(id)?.value || '';
  const digits = _normalizeCatalogSku(val('sku-gen-start'));
  return {
    scope: document.querySelector('input[name="sku-gen-scope"]:checked')?.value || 'all',
    ids: _bulkSkuOnlyIds,
    prefix: _normalizeCatalogSku(val('sku-gen-prefix')),
    start: /^\d{1,11}$/.test(digits) ? Number(digits) : null,
    width: Number(val('sku-gen-width')) || 0,
  };
}

function _renderBulkAutoSkuPreview() {
  const box = document.getElementById('sku-gen-preview');
  if (!box) return;
  const opts = _readBulkSkuOptions();
  const plan = opts.start == null ? [] : _planMissingSkus(PKG_TYPES, opts);
  const btn = document.querySelector('#modal-overlay .modal-actions .btn-primary');
  if (btn) { btn.disabled = !plan.length; btn.textContent = plan.length ? `ثبت کد برای ${fa(plan.length)} مورد` : 'ثبت کد'; }
  if (opts.start == null) { box.innerHTML = '<div class="import-check is-bad">شماره شروع باید فقط عدد باشد (حداکثر ۱۱ رقم).</div>'; return; }
  if (!plan.length) { box.innerHTML = '<div class="import-check">در این انتخاب مورد بدون کدی نیست.</div>'; return; }
  const more = plan.length - 5;
  box.innerHTML = `<div class="sku-preview-list">${plan.slice(0, 5).map(r => `
    <div class="sku-preview-row">
      <span class="sku-preview-name">${escapeHtml(r.label)}</span>
      <code class="sku-preview-code" dir="ltr">${escapeHtml(r.sku)}</code>
    </div>`).join('')}${more > 0 ? `<div class="sku-preview-more">و ${fa(more)} مورد دیگر، تا <bdi>${escapeHtml(plan.at(-1).sku)}</bdi></div>` : ''}</div>`;
}

async function openBulkAutoSkuModal(selectedIds) {
  PKG_TYPES = await window.api.packageTypes.getAll();
  const idArr = Array.isArray(selectedIds) ? selectedIds : (selectedIds instanceof Set ? [...selectedIds] : []);
  _bulkSkuOnlyIds = idArr.length ? new Set(idArr.map(String)) : null;
  const missing = _planMissingSkus(PKG_TYPES, { ids: _bulkSkuOnlyIds }).length;
  if (!missing) {
    showToast(_bulkSkuOnlyIds ? 'همه موارد انتخاب‌شده از قبل کد دارند ✓' : 'همه کالاها و خدمات از قبل کد دارند ✓', 'info');
    return;
  }
  const products = _planMissingSkus(PKG_TYPES, { ids: _bulkSkuOnlyIds, scope: 'product' }).length;
  const onlyProducts = products > 0 && !_bulkSkuOnlyIds;
  const [, prefix, digits] = _suggestNextCatalogSku(PKG_TYPES, { kind: onlyProducts ? 'product' : '' }).match(/^(.*?)(\d+)$/);
  const width = digits[0] === '0' ? digits.length : 0;
  const widths = [...new Set([0, 3, 4, 5, 6, width])].sort((a, b) => a - b);
  openModal('🔢 کدگذاری کالاهای بدون کد', `
    <p class="service-price-hint" style="margin-block-end:10px">کدهای قبلی عوض نمی‌شوند. شماره‌ها ادامه کدهای فعلی خودت است.</p>
    <div class="sku-mode-group" role="radiogroup" aria-label="برای چه مواردی">
      <label class="svc-upd-chip"><input type="radio" name="sku-gen-scope" value="product"${onlyProducts ? ' checked' : ''}${products ? '' : ' disabled'} onchange="_renderBulkAutoSkuPreview()"><span>فقط کالاها (${fa(products)} بدون کد)</span></label>
      <label class="svc-upd-chip"><input type="radio" name="sku-gen-scope" value="all"${onlyProducts ? '' : ' checked'} onchange="_renderBulkAutoSkuPreview()"><span>کالاها و خدمات (${fa(missing)} بدون کد)</span></label>
    </div>
    <div class="sku-gen-fields">
      <label>پیشوند (اختیاری)<input class="form-input" id="sku-gen-prefix" dir="ltr" maxlength="20" placeholder="K-" value="${escapeHtml(prefix)}" oninput="_renderBulkAutoSkuPreview()"></label>
      <label>شماره شروع<input class="form-input" id="sku-gen-start" dir="ltr" inputmode="numeric" maxlength="11" value="${Number(digits)}" oninput="_renderBulkAutoSkuPreview()"></label>
      <label>صفر اول<select class="form-select" id="sku-gen-width" onchange="_renderBulkAutoSkuPreview()">${widths.map(w => `<option value="${w}"${w === width ? ' selected' : ''}>${w ? `${fa(w)} رقمی` : 'بدون صفر'}</option>`).join('')}</select></label>
    </div>
    <div id="sku-gen-preview" aria-live="polite"></div>
  `, [
    { label: 'ثبت کد', cls: 'btn-primary', action: 'applyBulkAutoSku()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  _renderBulkAutoSkuPreview();
}

async function applyBulkAutoSku() {
  const opts = _readBulkSkuOptions();
  if (opts.start == null) { showToast('شماره شروع باید فقط عدد باشد', 'error'); return; }
  // فهرست تازه: شاید در این فاصله از دستگاه دیگری کدی ثبت شده باشد.
  PKG_TYPES = await window.api.packageTypes.getAll();
  const plan = _planMissingSkus(PKG_TYPES, opts);
  if (!plan.length) { closeModal(); return; }
  const res = await window.api.packageTypes.assignMissingSkus({ items: plan });
  try { await _syncToServer(); } catch (e) { /* در صف ارسال می‌ماند */ }
  PKG_TYPES = await window.api.packageTypes.getAll();
  _bulkSkuOnlyIds = null;
  closeModal();
  showToast(`برای ${fa(res?.updated || 0)} مورد کد ثبت شد ✓`, 'success');
  if (currentPage === 'suppliers' && typeof _suppliersTab !== 'undefined' && _suppliersTab === 'catalog' && typeof renderSuppliers === 'function') {
    await renderSuppliers(typeof currentSuppliersSearch === 'function' ? currentSuppliersSearch() : '');
  }
}

async function saveServiceProductUnit(id, el) {
  const row = el?.closest('.service-price-row, .service-price-add, .settings-pkg-row, .modal-actions');
  const select = row?.querySelector('.service-unit-select');
  const custom = row?.querySelector('.service-unit-custom');
  const unit = _pkgTypeUnitKind(select?.value);
  const unit_label = unit === 'custom' ? String(custom?.value || '').trim() : '';
  await window.api.packageTypes.update({ id, unit, unit_label });
  const pt = PKG_TYPES.find(x => x.id === id);
  if (pt) { pt.unit = unit; pt.unit_label = unit_label; }
  showToast('واحد ذخیره شد ✓', 'success');
}

async function openRelinkOrphanPackageType(fromTypeId) {
  if (!await _ensurePackageCatalogPartsFresh()) return;
  PKG_TYPES = await window.api.packageTypes.getAll();
  const group = (typeof _orphanPackageTypeGroups === 'function' ? _orphanPackageTypeGroups() : [])
    .find(g => String(g.type_id) === String(fromTypeId));
  if (!group) {
    showToast('این گروه دیگر پیدا نشد', 'error');
    return;
  }
  const opts = PKG_TYPES.map(pt =>
    `<option value="${pt.id}">${escapeHtml(pt.label)}</option>`).join('');
  openModal('وصل کردن فروش‌های بدون خدمت', `
    <p style="font-size:12px;color:var(--text2);line-height:1.7;margin-bottom:10px">
      ${fa(group.count)} فروش با شناسه ${escapeHtml(fromTypeId)} به خدمت انتخاب‌شده وصل می‌شوند. مبلغ و سوابق فروش تغییر نمی‌کند؛ فقط ارجاع خدمت اصلاح می‌شود.
    </p>
    <div class="form-group full">
      <label class="form-label">خدمت مقصد</label>
      <select class="form-select" id="svc-relink-target">${opts}</select>
    </div>
    <details style="margin-top:10px;font-size:12px;color:var(--text2)">
      <summary style="cursor:pointer">ساخت خدمت جدید</summary>
      <div class="form-group" style="margin-top:8px">
        <input class="form-input" id="svc-relink-new-label" placeholder="نام خدمت جدید">
      </div>
    </details>
  `, [
    { label: 'وصل کردن', cls: 'btn-primary', action: `confirmRelinkOrphanPackageType('${_tpOnclickStr(fromTypeId)}')` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

async function confirmRelinkOrphanPackageType(fromTypeId) {
  const newLabel = document.getElementById('svc-relink-new-label')?.value.trim();
  let targetId = document.getElementById('svc-relink-target')?.value;
  if (newLabel) {
    const created = await window.api.packageTypes.add({ label: newLabel, color: '#7c6af7' });
    PKG_TYPES = await window.api.packageTypes.getAll();
    targetId = created?.id ?? PKG_TYPES.find(pt => pt.label === newLabel)?.id;
  }
  if (!targetId) {
    showToast('خدمت مقصد را انتخاب کن', 'error');
    return;
  }
  const count = (_db.packages || []).filter(p => String(p.type_id) === String(fromTypeId)).length;
  if (!count) {
    showToast('فروشی برای وصل کردن نیست', 'error');
    closeModal();
    await openServiceProductsCatalog();
    return;
  }
  if (!await tpConfirm(`${fa(count)} فروش به خدمت جدید وصل شود؟`)) return;
  const coercedTarget = typeof _coercePackageTypeId === 'function' ? _coercePackageTypeId(targetId) : targetId;
  const rows = (_db.packages || []).filter(p => String(p.type_id) === String(fromTypeId));
  for (const row of rows) {
    await window.api.packages.update({ id: row.id, type_id: coercedTarget });
  }
  closeModal();
  showToast('فروش‌ها وصل شدند ✓', 'success');
  if (currentPage === 'payments') await renderPayments(currentStudentAccountSearch());
  if (currentPage === 'suppliers' && typeof _suppliersTab !== 'undefined' && _suppliersTab === 'catalog' && typeof renderSuppliers === 'function') {
    await renderSuppliers(typeof currentSuppliersSearch === 'function' ? currentSuppliersSearch() : '');
    return;
  }
  await openServiceProductsCatalog();
}

async function addServiceProductFromCatalog() {
  const label = document.getElementById('svc-cat-new-label')?.value.trim();
  const color = document.getElementById('svc-cat-new-color')?.value || '#7c6af7';
  const price = _pkgTypePrice(document.getElementById('svc-cat-new-price')?.value);
  const partner_price = _pkgTypePrice(document.getElementById('svc-cat-new-partner-price')?.value);
  const unit = _pkgTypeUnitKind(document.getElementById('svc-cat-new-unit')?.value);
  const unit_label = unit === 'custom' ? String(document.getElementById('svc-cat-new-unit-label')?.value || '').trim() : '';
  const item_kind = typeof _pkgTypeItemKind === 'function' ? _pkgTypeItemKind(document.getElementById('svc-cat-new-kind')?.value) : '';
  const skuEl = document.getElementById('svc-cat-new-sku');
  let sku = typeof _pkgTypeSku === 'function' ? _pkgTypeSku(skuEl?.value) : '';
  const skuIsAuto = !!sku && sku === skuEl?.dataset?.auto;
  const category = typeof _pkgTypeCategory === 'function' ? _pkgTypeCategory(document.getElementById('svc-cat-new-category')?.value) : '';
  if (!label) { showToast('نام کالا یا خدمت را وارد کنید', 'error'); return; }
  if (unit === 'custom' && !unit_label) { showToast('نام واحد سفارشی را وارد کنید', 'error'); return; }
  PKG_TYPES = await window.api.packageTypes.getAll();
  const same = PKG_TYPES.find(pt => _serviceMergeKey(pt.label) === _serviceMergeKey(label));
  if (skuIsAuto) {
    // نام تکراری یعنی همان کالای قبلی به‌روز می‌شود؛ کد پیشنهادی نباید جای کد خودش بنشیند.
    if (same?.sku) sku = '';
    else if (_findDuplicateSkuItem(sku)) sku = _suggestNextCatalogSku(PKG_TYPES, { kind: item_kind });
  }
  const dupSku = sku ? _findDuplicateSkuItem(sku, same?.id) : null;
  const barcode = _normalizeCatalogBarcode(document.getElementById('svc-cat-new-barcode')?.value);
  const dupBarcode = _findDuplicateBarcodeItem(barcode, same?.id);
  if (same && typeof tpConfirm === 'function') {
    const curPrice = _pkgTypePrice(same.price);
    const okSame = await tpConfirm(
      `کالا یا خدمتی با نام «${same.label}» از قبل وجود دارد${curPrice ? ` (قیمت فعلی: ${fmt(curPrice)} ${_curShort()})` : ''}.\nمشخصات همین مورد به‌روزرسانی شود؟`,
      { okText: 'به‌روزرسانی همان مورد', cancelText: 'انصراف' }
    );
    if (!okSame) return;
  }
  if (dupSku && typeof tpConfirm === 'function') {
    const okSku = await tpConfirm(
      `کد داخلی «${sku}» قبلاً برای «${dupSku.label}» استفاده شده است. برای جلوگیری از خطا در اسکن و اکسل بهتر است کد یکتا باشد.\nباز هم با همین کد ثبت شود؟`,
      { okText: 'ثبت با کد تکراری', cancelText: 'اصلاح کد' }
    );
    if (!okSku) { skuEl?.focus(); return; }
  }
  if (dupBarcode && typeof tpConfirm === 'function') {
    const okBar = await tpConfirm(
      `بارکد «${barcode}» قبلاً برای «${dupBarcode.label}» ثبت شده است.\nباز هم با همین بارکد ثبت شود؟`,
      { okText: 'ثبت با بارکد تکراری', cancelText: 'اصلاح بارکد' }
    );
    if (!okBar) { document.getElementById('svc-cat-new-barcode')?.focus(); return; }
  }
  const tier_prices = {};
  if (typeof customPriceTiers === 'function') {
    for (const tier of customPriceTiers()) {
      const amount = _pkgTypePrice(document.querySelector(`[data-new-tier="${tier.id}"]`)?.value);
      if (amount > 0) tier_prices[tier.id] = amount;
    }
  }
  const itemPayload = { label, color, price, ...(Object.keys(tier_prices).length ? { tier_prices } : {}), ...(partner_price > 0 ? { partner_price } : {}), unit, unit_label, ...(item_kind ? { item_kind } : {}), ...(sku ? { sku } : {}), ...(barcode ? { barcode } : {}), ...(category ? { category } : {}) };
  const added = same && typeof window.api?.packageTypes?.update === 'function'
    ? (await window.api.packageTypes.update({ id: same.id, ...itemPayload }), { id: same.id })
    : await window.api.packageTypes.add(itemPayload);
  PKG_TYPES = await window.api.packageTypes.getAll();
  if (dupSku) showToast(`${same ? 'به‌روزرسانی شد' : 'اضافه شد'} — توجه: کد ${sku} قبلاً برای «${dupSku.label}» استفاده شده`, 'warning');
  else if (dupBarcode) showToast(`${same ? 'به‌روزرسانی شد' : 'اضافه شد'} — توجه: این بارکد قبلاً برای «${dupBarcode.label}» ثبت شده`, 'warning');
  else showToast(same ? `مشخصات «${same.label}» به‌روزرسانی شد ✓` : 'اضافه شد ✓', 'success');
  if (currentPage === 'suppliers' && typeof _suppliersTab !== 'undefined' && _suppliersTab === 'catalog' && typeof renderSuppliers === 'function') {
    // فیلتر و جستجوی قبلی نباید مورد تازه را پنهان کند
    _suppliersCatalogFilter = 'all';
    _suppliersCatalogCategory = '';
    _supCatListCollapsed = false;
    if (added?.id != null) _supCatNewIds = [String(added.id), ..._supCatNewIds.filter(id => id !== String(added.id))];
    await renderSuppliers('');
    return;
  }
  await openServiceProductsCatalog();
}

// ── Bulk add services / products (Excel, CSV or pasted rows) ────────────────
// Rows are parsed and previewed first; nothing is saved until «افزودن». Names
// that already exist (same merge key as the single add) are skipped unless
// «به‌روز کردن قیمت» is ticked. One save for the whole batch.
let _svcImportRows = [];
const _SVC_IMPORT_COLORS = ['#7c6af7', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#84cc16', '#a855f7'];

function _svcImportNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
  const raw = String(v == null ? '' : v)
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .trim();
  if (/^[-−–]\s*\d/.test(raw) || /^\(\s*\d[\d,٬،.\s]*\)$/.test(raw)) return 0;
  const s = raw.replace(/[٫]/g, '.').replace(/[^0-9.]/g, '');
  const n = Number(s);
  return s && Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function _svcImportUnit(v) {
  const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  if (!s) return { unit: '', unit_label: '' };
  const low = s.toLowerCase();
  if (/^(کیلو|کیلوگرم|کیلو ?گرم|kg|kilo|kilogram)$/.test(low)) return { unit: 'kg', unit_label: '' };
  if (/^(عدد|تعداد|دانه|count|pcs|piece)$/.test(low)) return { unit: 'count', unit_label: '' };
  return { unit: 'custom', unit_label: s.slice(0, 24) };
}

// ستون‌های رایج هلو، محک، سپیدار، پارمیس و اکسل آزاد. هر ستون فقط به یک فیلد وصل می‌شود
// و ترتیب قانون‌ها مهم است (مثلاً «قیمت خرید» پیش از «قیمت»، «کد کالا» پیش از «کالا»).
const SVC_IMPORT_FIELDS = [
  ['name', 'نام کالا / خدمت'], ['barcode', 'بارکد'], ['sku', 'کد کالا'], ['category', 'دسته‌بندی / گروه اصلی'], ['subcategory', 'گروه فرعی'], ['price', 'قیمت فروش'],
  ['partner_price', 'قیمت همکاری'], ['buy_price', 'قیمت خرید'], ['stock', 'موجودی'], ['min_stock', 'حداقل موجودی'], ['unit', 'واحد'], ['kind', 'نوع (کالا/خدمت)'], ['pack_qty', 'تعداد در بسته'],
];

// متن یک خانه سرستون: ی و ک فارسی، رقم لاتین، بدون نیم‌فاصله، و «بار کد» مثل «بارکد».
function _svcImportHeadText(c) {
  return String(c == null ? '' : c).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[\u200c\u200e\u200f\s]+/g, ' ').trim().toLowerCase().replace(/بار کد/g, 'بارکد');
}

function _svcImportHeaderMap(row) {
  const cells = Array.from(row || [], _svcImportHeadText);
  // ردیفی که عدد دارد داده است، نه سرستون (مثل «کوچینگ | 75000000 | واحد | خدمت»)؛ مگر عنوان روشنی مثل «نام کالا» داشته باشد.
  if (cells.some(c => /^[\d.,٬٫]*\d[\d.,٬٫]*$/.test(c)) && !cells.some(c => /^(نام|عنوان|شرح|name|title)( |$)/.test(c))) return null;
  // «جمع بهای تمام شده» یا «مبلغ کل» قیمت یک دانه نیست.
  const total = c => /^(جمع|مجموع|ارزش|total)|(قیمت|مبلغ|بهای?) کل/.test(c);
  const rules = [
    // «تعداد بسته» یعنی چند جعبه داریم، نه هر جعبه چند تاست؛ عمداً شناخته نمی‌شود.
    ['pack_qty', c => (/(تعداد|مقدار|عدد).*( در | هر | داخل ).*(بسته|جعبه|کارتن|باکس)/.test(c) || /(pack[ _]?(qty|size)|(per|in) (pack|box|carton))/.test(c)) && !/(موجودی|قیمت|مبلغ)/.test(c)],
    ['tax_exempt', c => /^(معاف از مالیات( بر ارزش افزوده)?|معافیت مالیاتی|tax[ _]?exempt)$/.test(c)],
    ['min_stock', c => /(حداقل موجودی|نقطه سفارش|min_?stock|reorder)/.test(c)],
    ['stock', c => /(موجودی|^stock|^qty$|^quantity$|on ?hand)/.test(c) && !/(ارزش|مبلغ|ریال|قیمت|value)/.test(c)],
    ['buy_price', c => /(قیمت خرید|فی خرید|مبلغ خرید|بهای تمام|آخرین خرید|buy_?price|cost)/.test(c) && !total(c)],
    ['partner_price', c => /(قیمت همکار|نرخ همکار|قیمت عمده|فی عمده|فی همکار|همکاری|partner_?price|wholesale)/.test(c)],
    ['barcode', c => /(بارکد|barcode|ean|upc)/.test(c)],
    ['sku', c => /(کد|شناسه|sku|code)/.test(c) && !/(گروه|دسته|بارکد|barcode|انبار|مالیات)/.test(c)],
    ['subcategory', c => /(گروه فرعی|زیر ?گروه|زیر ?دسته|sub[ _]?(category|group))/.test(c) && !/^کد/.test(c)],
    ['category', c => /(دسته|گروه|category|group)/.test(c) && !/^کد/.test(c)],
    ['price', c => /(^فی|قیمت|مبلغ|price|amount)/.test(c) && !/(خرید|مرجع|cost|buy|همکار|عمده|partner|wholesale)/.test(c) && !total(c)],
    ['unit', c => /(واحد|unit)/.test(c)],
    ['kind', c => /(^نوع|kind|^type)/.test(c)],
    // در حساب‌پرداز «نام انبار» پیش از «نام کالا» می‌آید؛ قبلاً نام همه کالاها «مرکزی» می‌شد.
    ['name', c => /^(نام|عنوان|شرح|خدمت|محصول|کالا|name|title|product|service|description)/.test(c)
      && !/(انبار|گروه|دسته|شعبه|فروشگاه|واحد|مشتری|طرف حساب|ت[اأ]مین|کاربر|سازنده|برند|warehouse|store|brand|supplier|customer)/.test(c)],
  ];
  const map = { name: -1, price: -1, partner_price: -1, unit: -1, kind: -1, sku: -1, barcode: -1, category: -1, subcategory: -1, stock: -1, min_stock: -1, buy_price: -1, pack_qty: -1 };
  cells.forEach((c, i) => {
    if (!c) return;
    const hit = rules.find(([key, test]) => (map[key] ?? -1) < 0 && test(c));
    if (hit) map[hit[0]] = i;
  });
  // گزارش دوره‌ای (مثل «مرور» سپیدار) چند ستون موجودی دارد؛ موجودی امروز همان پایان دوره است.
  if (map.stock >= 0) {
    const stocks = cells.map((c, i) => [c, i]).filter(([c]) => c && rules.find(([, test]) => test(c))?.[0] === 'stock');
    const best = stocks.find(([c]) => /(پایان|فعلی|نهایی|جاری)/.test(c)) || stocks.find(([c]) => !/(اول|ابتدا)/.test(c));
    if (best) map.stock = best[1];
  }
  // «نام کالا» بر «نام لاتین»، «کد کالا» بر «کد فنی» و «بارکد» بر «بارکد 2» مقدم است، هر جای فایل که باشد.
  [['name', /^((نام|عنوان|شرح)( (کالا|محصول|جنس|خدمت|خدمات).*)?|(product|item)? ?name|title)$/], ['sku', /^کد( کالا| محصول| جنس)?$/], ['barcode', /^بارکد( کالا| ?1)?$/]].forEach(([key, test]) => {
    const i = map[key] >= 0 && !test.test(cells[map[key]]) ? cells.findIndex(c => test.test(c)) : -1;
    if (i >= 0) map[key] = i;
  });
  return map.name >= 0 ? map : null;
}

// سرستون واقعی در ۱۰ ردیف اول: بالای خروجی هلو نام فروشگاه، عنوان گزارش و تاریخ می‌آید. ‎-1 یعنی فایل سرستون ندارد.
function _svcImportHeaderIndex(rows) {
  let best = -1, top = 0;
  (rows || []).slice(0, 10).forEach((row, i) => {
    const map = _svcImportHeaderMap(row);
    const score = map ? Object.values(map).filter(col => col >= 0).length : 0;
    const named = score === 1 && /^(نام|عنوان|شرح) (کالا|محصول|خدمت|جنس)/.test(_svcImportHeadText(row[map.name]));
    if (score > top && (score > 1 || i === 0 || named)) { best = i; top = score; }
  });
  return best;
}

// کد یا بارکد یک خانه، با همه رقم‌ها: بدون اعشار و بدون نمایش علمی.
// bad یعنی رقم‌های آخر پیش از رسیدن فایل به ما از دست رفته (اکسل بعد از رقم پانزدهم صفر می‌گذارد و CSV را گرد ذخیره می‌کند).
// چنین عددی ثبت نمی‌شود: اسکنر پیدایش نمی‌کند و چند کالای متفاوت هم یکی می‌شوند.
// ruined: در همین فایل بارکد گردشده هست؛ آن وقت درست بودن رقم کنترل هم اتفاقی است (یک از هر ده تا).
function _svcImportCode(v, isBarcode = false, ruined = false) {
  const num = typeof v === 'number';
  let s = num && Number.isInteger(v) ? BigInt(v).toString() : _normalizeCatalogBarcode(v).replace(/^['’]/, '').replace('٫', '.');
  const sci = /^(\d+)(?:\.(\d*))?e(\+?)(\d{1,2})$/i.exec(s);
  if (sci && (num || sci[2] !== undefined || sci[3])) {
    const digits = sci[1] + (sci[2] || ''), size = sci[1].length + Number(sci[4]);
    if (digits.length < size) return { code: '', bad: s };
    s = digits.slice(0, size);
  } else if (/^\d{4,}\.0+$/.test(s) || /^\d{8,}\.\d+$/.test(s)) s = s.split('.')[0];
  else if (!num && !isBarcode) s = _normalizeCatalogSku(v).replace(/^['’]/, '');
  if (/^[0\-_.]+$/.test(s)) return { code: '', bad: '' };
  if (num && s.length > 15) return { code: '', bad: s };
  if ((num || isBarcode || sci) && /^[1-9]\d{6,}0{5}$/.test(s)) {
    // بارکد جهانی واقعی هم می‌تواند به صفر ختم شود؛ رقم کنترلش درست درمی‌آید.
    const sum = [...s.slice(0, -1)].reverse().reduce((n, d, i) => n + Number(d) * (i % 2 ? 1 : 3), 0);
    if (ruined || s.length > 14 || sum % 10) return { code: '', bad: s };
  }
  return { code: s, bad: '' };
}

// یکسان‌سازی و ترکیب گروه اصلی و گروه فرعی (مثلاً در خروجی هلو) بر اساس انتخاب کاربر
function _svcImportResolveCategory(mainRaw, subRaw, mode = 'sub') {
  const clean = v => String(v == null ? '' : v)
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[\u200e\u200f]/g, '')
    .replace(/\s+/g, ' ').trim();
  const main = clean(mainRaw);
  const sub = clean(subRaw);
  let out = '';
  if (mode === 'main') out = main || sub;
  else if (mode === 'both') out = main && sub && main.toLowerCase() !== sub.toLowerCase() ? `${main} / ${sub}` : (sub || main);
  else out = sub || main;
  return out.slice(0, 40);
}

// rows: array of arrays (first sheet, or pasted lines split into cells).
// mapOverride: نتیجه تطبیق دستی ستون‌ها (اندیس ستون برای هر فیلد، ‎-1 یعنی وصل نیست).
function _svcImportFromRows(rows, mapOverride, rial = false, catMode = 'sub') {
  const clean = (rows || []).filter(r => Array.isArray(r) && r.some(c => String(c == null ? '' : c).trim() !== ''));
  if (!clean.length) return [];
  const empty = { tax_exempt: -1, name: -1, price: -1, partner_price: -1, unit: -1, kind: -1, sku: -1, barcode: -1, category: -1, subcategory: -1, stock: -1, min_stock: -1, buy_price: -1, pack_qty: -1 };
  const headAt = _svcImportHeaderIndex(clean);
  const detected = headAt >= 0 ? _svcImportHeaderMap(clean[headAt]) : null;
  let map = mapOverride ? { ...empty, ...mapOverride } : detected;
  const body = clean.slice(headAt + 1);
  if (!map) map = { ...empty, name: 0, price: 1, unit: 2, kind: 3, sku: 4 };
  const at = (r, i) => (i >= 0 && i < r.length ? r[i] : '');
  // کد در sku و بارکد در barcode، چه هر دو ستون باشد چه یکی. اگر «بارکد» ردیفی خالی است، از «بارکد 2» یا «بارکد فنی» خوانده می‌شود.
  const used = Object.values(map);
  const barcodeCols = map.barcode < 0 ? [] : [map.barcode, ...(detected ? [...clean[headAt].keys()].filter(i =>
    !used.includes(i) && /(بارکد|barcode)/.test(_svcImportHeadText(clean[headAt][i])) && !/(گروه|دسته|نوع)/.test(_svcImportHeadText(clean[headAt][i]))) : [])];
  const ruined = body.some(r => barcodeCols.some(i => _svcImportCode(at(r, i), true).bad));
  // عدد اعشاری (۱٫۵ کیلو) یا صفر؛ خانه خالی null یعنی «مقدار ندارد».
  const qtyOf = v => {
    const raw = String(v == null ? '' : v).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/[٫]/g, '.').replace(/[,٬،\s]/g, '').replace(/[−–]/g, '-');
    if (!raw || !/^-?\d*\.?\d+$/.test(raw)) return null;
    return Math.round(Number(raw) * 1000) / 1000;
  };
  const existingByName = new Map((PKG_TYPES || []).map(t => [_serviceMergeKey(t.label), t]));
  const findByCode = _catalogCodeIndex(PKG_TYPES);
  const seen = new Set();
  const safePrice = v => (typeof _pkgTypePrice === 'function' ? _pkgTypePrice(v) : Math.max(0, Math.round(Number(v) || 0)));
  return body.map((r, i) => {
    const label = String(at(r, map.name) ?? '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim().slice(0, 120);
    const rawPrice = at(r, map.price);
    const _isNegCell = val => {
      if (typeof val === 'number') return Number.isFinite(val) && val < 0;
      const t = String(val == null ? '' : val).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
      return /^[-−–]\s*\d/.test(t) || /^\(\s*\d[\d,٬،.\s]*\)$/.test(t);
    };
    const hasNegativePrice = _isNegCell(rawPrice) || (map.buy_price >= 0 && _isNegCell(at(r, map.buy_price)));
    const moneyDiv = typeof rial === 'number' && rial > 0 ? rial : (rial ? 10 : 1);
    const money = v => { const n = _svcImportNumber(v); return moneyDiv === 1 ? n : Math.round(n / moneyDiv); };
    const price = money(rawPrice);
    const partner_price = map.partner_price >= 0 ? money(at(r, map.partner_price)) : 0;
    const { unit, unit_label } = _svcImportUnit(at(r, map.unit));
    const item_kind = typeof _pkgTypeItemKind === 'function' && map.kind >= 0 ? _pkgTypeItemKind(at(r, map.kind)) : '';
    const codes = barcodeCols.map(i => _svcImportCode(at(r, i), true, ruined));
    const readBarcode = codes.find(c => c.code) || codes.find(c => c.bad) || { code: '', bad: '' };
    const readSku = _svcImportCode(at(r, map.sku));
    let sku = _pkgTypeSku(readSku.code);
    let barcode = _normalizeCatalogBarcode(readBarcode.code);
    const category = (map.category >= 0 || map.subcategory >= 0)
      ? _svcImportResolveCategory(map.category >= 0 ? at(r, map.category) : '', map.subcategory >= 0 ? at(r, map.subcategory) : '', catMode)
      : '';
    const stock = map.stock >= 0 ? qtyOf(at(r, map.stock)) : null;
    const minRaw = map.min_stock >= 0 ? qtyOf(at(r, map.min_stock)) : null;
    const min_stock = minRaw != null && minRaw > 0 ? minRaw : null;
    // در هلو «۱» جای قیمت خریدِ نامعلوم نوشته می‌شود؛ قیمت واقعی نیست.
    const buy_price = map.buy_price >= 0 && _svcImportNumber(at(r, map.buy_price)) > 1 ? money(at(r, map.buy_price)) : 0;
    const byCode = findByCode(sku, barcode);
    // فایل تک‌ستونی که عددش بارکد یک کالای کددار است: کد داخلی آن کالا نباید با بارکد عوض شود.
    if (!barcodeCols.length && byCode.by === 'barcode') { barcode = _normalizeCatalogBarcode(sku); sku = ''; }
    const skuKey = sku ? sku.toLowerCase() : '';
    const nameKey = label ? _serviceMergeKey(label) : '';
    const exemption = _svcImportHeadText(at(r, map.tax_exempt));
    const tax_exempt = /^(1|بله|آری|بلی|معاف|yes|true|✓|✔)$/.test(exemption) ? true :
      /^(0|خیر|نه|مشمول|no|false)$/.test(exemption) ? false : undefined;
    const rawPack = map.pack_qty >= 0 ? at(r, map.pack_qty) : '';
    const exByName = nameKey ? existingByName.get(nameKey) : null;
    const ex = byCode.item || exByName || null;
    const matchedBy = byCode.by || (exByName ? 'name' : '');
    const packable = (item_kind || ex?.item_kind) !== 'service' || ex?.track_stock === true;
    const pack_qty = packable ? _packQty({ unit: ex?.unit || unit, pack_qty: rawPack }) : 0;
    const badPack = packable && !pack_qty && ![0, 1].includes(_stockParseQty(rawPack)) ? String(rawPack ?? '').trim().slice(0, 30) : '';
    const dedupeKey = ex ? ('id:' + ex.id) : (skuKey ? ('sku:' + skuKey) : (barcode ? ('bar:' + barcode.toLowerCase()) : (nameKey ? ('name:' + nameKey) : '')));
    let status = 'new';
    if ((!label && !ex) || hasNegativePrice) status = 'invalid';
    else if (dedupeKey && seen.has(dedupeKey)) status = 'dup';
    else if (ex) status = 'exists';
    if (dedupeKey) seen.add(dedupeKey);
    const priceWarn = String(rawPrice == null ? '' : rawPrice).trim() !== '' && !price;
    return {
      row: i + 1, label: label || ex?.label || '', price, partner_price, unit, unit_label, item_kind, sku, fileSku: sku, barcode, fileBarcode: barcode, category, stock, min_stock, buy_price, pack_qty, badPack,
      status, priceWarn, matchedBy, hasBarcode: !!(barcode || readBarcode.bad), badBarcode: readBarcode.bad, badSku: readSku.bad, key: dedupeKey, nameKey,
      ...(tax_exempt !== undefined ? { tax_exempt, existingTaxExempt: ex?.tax_exempt === true } : {}),
      existingId: ex?.id ?? null,
      existingLabel: ex?.label || '',
      existingPrice: ex ? safePrice(ex.price) : 0,
      existingPartnerPrice: ex ? safePrice(ex.partner_price) : 0,
      existingUnit: ex?.unit || '',
      existingUnitLabel: ex?.unit_label || '',
      existingKind: ex?.item_kind || '',
      existingSku: ex?.sku || '',
      existingBarcode: ex?.barcode || '',
      existingPack: _packQty(ex),
      existingCategory: ex?.category || '',
    };
  });
}

// در هلو یک کالا می‌تواند در چند گروه یا انبار بیاید و موجودی‌اش پخش باشد. یک کالا می‌شود با جمع موجودی‌ها؛
// قیمت از ردیفی که موجودی دارد. دو کد با یک نام فقط وقتی یکی می‌شود که یکی از آن‌ها خالی باشد.
function _svcImportMergeDups(rows) {
  const groups = new Map();
  const put = (key, r) => { const g = groups.get(key); if (g) g.push(r); else groups.set(key, [r]); };
  (rows || []).forEach(r => { if (r.status !== 'invalid' && r.key) put(r.key, r); });
  const live = r => !!r.stock || r.buy_price > 0;
  const merge = list => {
    const best = list.reduce((a, b) => (Math.abs(b.stock || 0) > Math.abs(a.stock || 0) || (!live(a) && live(b)) ? b : a));
    const head = list.find(r => r.status !== 'dup');
    if (!head) return null;
    if (best !== head) { best.status = head.status; head.status = 'dup'; }
    const stocks = list.map(r => r.stock).filter(n => n);
    if (list.some(r => r.stock != null)) {
      const same = stocks.length > 1 && stocks.every(n => n === stocks[0]);
      best.stock = Math.round((same ? stocks[0] : stocks.reduce((a, b) => a + b, 0)) * 1000) / 1000;
    }
    if (best.tax_exempt === undefined) best.tax_exempt = list.find(r => r.tax_exempt !== undefined)?.tax_exempt;
    if (!best.pack_qty) best.pack_qty = list.find(r => r.pack_qty)?.pack_qty || 0;
    best.merged = stocks.length > 1 ? stocks.length : 0;
    list.forEach(r => { if (r !== best) { r.status = 'dup'; r.mergedInto = best.row; } });
    return best;
  };
  const byName = new Map();
  for (const list of groups.values()) {
    const best = list.length > 1 ? merge(list) : list[0];
    if (best?.status === 'new' && best.nameKey) byName.set(best.nameKey, [...(byName.get(best.nameKey) || []), best]);
  }
  for (const list of byName.values()) {
    if (list.length < 2) continue;
    if (list.filter(live).length <= 1) merge(list);
    else list.forEach(r => { const code = r.sku || r.barcode; if (code) r.label = (r.label + ' (' + code + ')').slice(0, 120); });
  }
  return rows;
}

// ── انتقال از دو نرم‌افزار ──
// ورودهای نرم‌افزار دوم با «imp2-» و «pimp2-» شماره می‌خورند؛ همین برای جدا کردنشان بس است و فیلد تازه‌ای لازم نیست.
function _importSourceOf(batchId) { return /^p?imp2-/.test(String(batchId || '')) ? '2' : '1'; }

function _importNamesAlike(a, b) {
  const words = v => new Set(_importCellText(v).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).toLowerCase().split(/[\s()،,_\-./]+/).filter(Boolean));
  const x = words(a), y = words(b);
  const shared = [...x].filter(w => y.has(w)).length;
  return shared > 0 && shared * 2 >= Math.min(x.size, y.size);
}

// کد ۱۰۱ در دو نرم‌افزار می‌تواند دو کالای متفاوت باشد: نام همخوان نبود، کالای جدا با کد «2-101» ساخته می‌شود.
// apart: انتخاب دستی کاربر برای هر ردیف (true = جداست، false = همان است).
function _svcImportSecondSource(rows, types, apart = new Map(), slot = '2') {
  const byId = new Map((types || []).map(t => [String(t.id), t]));
  const foreign = id => _importSourceOf(byId.get(String(id))?.import_batch) !== slot;
  const bySku = new Map((types || []).filter(t => t?.sku).map(t => [_pkgTypeSku(t.sku).toLowerCase(), t]));
  const names = new Set((types || []).map(t => _serviceMergeKey(t.label)));
  // کالای بدون کد از همین نرم‌افزار، با بارکدش شناخته می‌شود تا ورود دوباره کالای تکراری نسازد.
  const byBarcode = new Map((types || []).filter(t => t?.barcode && t.import_batch && _importSourceOf(t.import_batch) === slot).map(t => [_normalizeCatalogBarcode(t.barcode).toLowerCase(), t]));
  const seen = new Set();
  const link = (r, ex, how) => Object.assign(r, { status: 'exists', matchedBy: how, existingId: ex.id, existingLabel: ex.label || '', existingPrice: _pkgTypePrice(ex.price),
    existingUnit: ex.unit || '', existingUnitLabel: ex.unit_label || '', existingKind: ex.item_kind || '', existingSku: ex.sku || '', existingBarcode: ex.barcode || '', existingPack: _packQty(ex), existingCategory: ex.category || '' });
  for (const r of rows || []) {
    if (r.status === 'invalid') continue;
    const mine = r.sku ? bySku.get(slot + '-' + r.sku.toLowerCase()) : r.barcode ? byBarcode.get(r.barcode.toLowerCase()) : null;
    if (mine) link(r, mine, r.sku ? 'sku' : 'barcode');
    else if (r.existingId != null && !foreign(r.existingId)) r.status = 'exists';
    else if (r.existingId != null) {
      r.linked = true;
      const sameName = r.nameKey && r.nameKey === _serviceMergeKey(r.existingLabel);
      r.apart = apart.has(r.row) ? apart.get(r.row) : !sameName && !_importNamesAlike(r.label, r.existingLabel);
      if (r.apart) {
        if (r.sku && bySku.has(r.sku.toLowerCase())) r.sku = slot + '-' + r.sku;
        if (names.has(r.nameKey)) { r.label = r.label.slice(0, 112) + (slot === '2' ? ' (۲)' : ' (۱)'); r.nameKey = _serviceMergeKey(r.label); }
        Object.assign(r, { status: 'new', matchedBy: '', existingId: null, existingPrice: 0, existingKind: '', existingSku: '', existingBarcode: '', existingPack: 0, existingCategory: '' });
      } else r.status = 'exists';
    } else r.status = 'new';
    r.key = r.existingId != null ? 'id:' + r.existingId : r.sku ? 'sku:' + r.sku.toLowerCase() : r.barcode ? 'bar:' + r.barcode.toLowerCase() : 'name:' + r.nameKey;
    if (seen.has(r.key)) r.status = 'dup';
    seen.add(r.key);
  }
  return rows;
}

// کد تکراری داخل فایل، و کدی که در تیم‌پالس مال کالایی با نام دیگر است. فقط گزارش می‌دهد؛ چیزی را عوض نمی‌کند.
// field='barcode': همین بررسی برای ستون بارکد. بارکد کالای قدیمی ممکن است در sku باشد.
function _svcImportSkuConflicts(rows, types, field = 'sku') {
  const isBarcode = field === 'barcode';
  const codeOf = r => (isBarcode ? r.fileBarcode : r.fileSku);
  const live = (rows || []).filter(r => r.status !== 'invalid' && codeOf(r));
  const groups = new Map();
  live.forEach(r => { const k = _skuKey(codeOf(r)); if (groups.has(k)) groups.get(k).push(r); else groups.set(k, [r]); });
  const inFile = [...groups.values()].filter(list => list.length > 1).map(list => ({
    sku: codeOf(list[0]), rows: list.map(r => ({ row: r.row, label: r.label })),
    sameName: new Set(list.map(r => r.nameKey).filter(Boolean)).size < 2,
    kept: list.filter(r => r.status !== 'dup').map(r => r.label),
  }));
  const owners = new Map();
  (isBarcode ? ['barcode', 'sku'] : ['sku']).forEach(key => (types || []).forEach(t => { const k = _skuKey(_pkgTypeSku(t?.[key])); if (k && !owners.has(k)) owners.set(k, t); }));
  const inCatalog = [];
  live.forEach(r => {
    if (r.status === 'dup' || !r.nameKey) return;
    // ردیف وصل‌شده با کالای خودش سنجیده می‌شود، ردیف تازه با صاحب فعلی کد.
    const owner = r.existingId != null ? (r.matchedBy === field ? r.existingLabel : '') : owners.get(_skuKey(codeOf(r)))?.label;
    if (owner && _serviceMergeKey(owner) !== r.nameKey) inCatalog.push({ row: r.row, label: r.label, sku: codeOf(r), owner, newSku: !isBarcode && r.existingId == null && r.sku !== r.fileSku ? r.sku : '', ...(isBarcode ? { apart: r.existingId == null } : {}) });
  });
  return { inFile, inCatalog };
}

function _svcImportSkuConflictsHtml({ inFile, inCatalog }, update) {
  const list = items => `<ul>${items.slice(0, 5).join('')}</ul>${items.length > 5 ? `<details><summary>${fa(items.length - 5)} مورد دیگر</summary><ul>${items.slice(5, 300).join('')}</ul>${items.length > 300 ? `<small>و ${fa(items.length - 300)} مورد دیگر</small>` : ''}</details>` : ''}`;
  const code = v => `<code dir="ltr">${escapeHtml(v)}</code>`;
  const differ = inFile.filter(g => !g.sameName), same = inFile.length - differ.length;
  const parts = [];
  if (differ.length) parts.push(`<div class="svc-imp-warn-banner svc-sku-warn">⚠️ <strong>${fa(differ.length)} کد در فایل برای چند کالای نامشابه آمده.</strong> هر کد یک کالا می‌شود و بقیه ردیف‌هایش جدا ثبت نمی‌شوند. اگر کالاها فرق دارند، کد را در فایل درست کن و دوباره انتخابش کن.
    ${list(differ.map(g => `<li>${code(g.sku)}: ${g.rows.slice(0, 6).map(r => `ردیف ${fa(r.row)} «${escapeHtml(r.label || '—')}»`).join('، ')}${g.rows.length > 6 ? ` و ${fa(g.rows.length - 6)} ردیف دیگر` : ''}${g.kept.length ? ` ← فقط «${escapeHtml(g.kept[0])}» می‌ماند` : ''}</li>`))}</div>`);
  if (inCatalog.length) parts.push(`<div class="svc-imp-warn-banner svc-sku-warn">⚠️ <strong>${fa(inCatalog.length)} کد در تیم‌پالس مال کالایی با نام دیگر است.</strong> پیش از ثبت بررسی کن.
    ${list(inCatalog.map(r => `<li>${code(r.sku)}: ردیف ${fa(r.row)} «${escapeHtml(r.label)}» با «${escapeHtml(r.owner)}» ← ${r.newSku ? `کالای جدا با کد ${code(r.newSku)}` : update ? 'همان کالای موجود به‌روز می‌شود' : 'کالای تازه ساخته نمی‌شود'}</li>`))}</div>`);
  if (same) parts.push(`<div class="import-check">🔁 ${fa(same)} کد در فایل بیش از یک بار با همان نام آمده؛ هر کدام یک کالا حساب شد.</div>`);
  return parts.join('');
}

// دو کالای نامشابه با یک بارکد حذف نمی‌شوند (کدشان فرق دارد)، ولی اسکن همیشه اولی را پیدا می‌کند.
function _svcImportBarcodeConflictsHtml({ inFile, inCatalog }, update) {
  const list = items => `<ul>${items.slice(0, 5).join('')}</ul>${items.length > 5 ? `<details><summary>${fa(items.length - 5)} مورد دیگر</summary><ul>${items.slice(5, 300).join('')}</ul></details>` : ''}`;
  const code = v => `<code dir="ltr">${escapeHtml(v)}</code>`;
  const differ = inFile.filter(g => !g.sameName);
  return [
    differ.length ? `<div class="svc-imp-warn-banner svc-sku-warn">⚠️ <strong>${fa(differ.length)} بارکد در فایل برای چند کالای نامشابه آمده.</strong> با اسکن، فقط یکی از آن‌ها پیدا می‌شود؛ بارکد را در فایل درست کن و دوباره انتخابش کن.
    ${list(differ.map(g => `<li>${code(g.sku)}: ${g.rows.slice(0, 6).map(r => `ردیف ${fa(r.row)} «${escapeHtml(r.label || '—')}»`).join('، ')}${g.rows.length > 6 ? ` و ${fa(g.rows.length - 6)} ردیف دیگر` : ''}</li>`))}</div>` : '',
    inCatalog.length ? `<div class="svc-imp-warn-banner svc-sku-warn">⚠️ <strong>${fa(inCatalog.length)} بارکد در تیم‌پالس مال کالایی با نام دیگر است.</strong> پیش از ثبت بررسی کن.
    ${list(inCatalog.map(r => `<li>${code(r.sku)}: ردیف ${fa(r.row)} «${escapeHtml(r.label)}» با «${escapeHtml(r.owner)}» ← ${r.apart ? 'کالای جدا با همان بارکد' : update ? 'همان کالای موجود به‌روز می‌شود' : 'کالای تازه ساخته نمی‌شود'}</li>`))}</div>` : '',
  ].join('');
}

// کالای موجودی که بارکد، کد یا «تعداد در بسته» ندارد و فایل آن را دارد؛ مثلاً کالاها قبلاً بدون بارکد آمده‌اند. کد یا بارکدی که کالا دارد عوض نمی‌شود.
// کالایی که فقط با کد وصل شده و نامش بی‌ربط است پر نمی‌شود؛ هشدارش جداست.
function _svcImportFills(r) {
  if (r?.status !== 'exists' || (!r.barcode && !r.sku && !r.pack_qty)) return null;
  if (r.matchedBy === 'sku' && r.nameKey && !_importNamesAlike(r.label, r.existingLabel)) return null;
  const old = _normalizeCatalogBarcode(r.existingSku).toLowerCase(), bar = (r.barcode || '').toLowerCase();
  const inSku = !!bar && old === bar; // کالای قدیمی که بارکدش جای کد نشسته
  const sku = !!r.sku && !r.linked && (!old || (inSku && r.sku.toLowerCase() !== old));
  const barcode = !!bar && !r.existingBarcode && (!inSku || sku);
  const pack = r.pack_qty > 0 && !r.existingPack;
  return sku || barcode || pack ? { sku, barcode, ...(pack ? { pack } : {}) } : null;
}
// «بارکد، کد و تعداد در بسته»: نام همان چیزهایی که واقعاً پر می‌شود.
function _svcImportFillText(fills) {
  const parts = [['barcode', 'بارکد'], ['sku', 'کد'], ['pack', 'تعداد در بسته']].filter(([k]) => fills.some(f => f?.[k])).map(([, text]) => text);
  return parts.length > 1 ? parts.slice(0, -1).join('، ') + ' و ' + parts.at(-1) : parts[0] || '';
}

// وقتی ستون نام اشتباه وصل شده (نام انبار، گروه یا شعبه)، صدها ردیف یک نام دارند.
function _svcImportSameNameHtml(rows) {
  const keys = (rows || []).map(r => r.nameKey).filter(Boolean);
  if (keys.length < 20 || new Set(keys).size > keys.length * 0.2) return '';
  return `<div class="svc-imp-warn-banner svc-same-name">⚠️ <strong>نام بیشتر ردیف‌ها یکی است؛ مثلاً «${escapeHtml(rows.find(r => r.nameKey)?.label || '')}».</strong> احتمالاً ستون «نام کالا / خدمت» اشتباه وصل شده. پیش از ثبت، در بالای همین صفحه ستون درست را انتخاب کن.</div>`;
}

function _svcImportBadCodesHtml(rows) {
  const bad = (rows || []).filter(r => r.badBarcode || r.badSku);
  if (!bad.length) return '';
  const item = r => `<li>ردیف ${fa(r.row)} «${escapeHtml(r.label || '—')}»: <code dir="ltr">${escapeHtml(r.badBarcode || r.badSku)}</code></li>`;
  return `<div class="svc-imp-warn-banner svc-bad-codes">⚠️ <strong>${bad.some(r => r.badBarcode) ? 'بارکد' : 'کد کالا'} ${fa(bad.length)} ردیف در خود فایل اکسل خراب یا گرد شده و رقم‌های آخرش از دست رفته است.</strong>
    خود کالا وارد می‌شود، ولی این عددها ثبت نمی‌شود، چون با اسکن پیدا نمی‌شوند. از برنامه قبلی دوباره خروجی بگیر و پیش از ورود، فایل را در اکسل باز و ذخیره نکن. با ورود دوباره، بارکدها روی همین کالاها می‌نشینند.
    <ul>${bad.slice(0, 5).map(item).join('')}</ul>${bad.length > 5 ? `<details><summary>${fa(bad.length - 5)} مورد دیگر</summary><ul>${bad.slice(5, 300).map(item).join('')}</ul></details>` : ''}</div>`;
}

function _svcImportPriceWarning(oldPrice, newPrice, lastBuyPrice) {
  const np = Math.max(0, Math.round(Number(newPrice) || 0));
  if (!(np > 0)) return null;
  const buy = Math.max(0, Math.round(Number(lastBuyPrice) || 0));
  if (buy > 0 && np < buy) {
    return { level: 'danger', text: '⚠️ زیر قیمت خرید' };
  }
  const op = Math.max(0, Math.round(Number(oldPrice) || 0));
  if (op > 0 && (np <= op * 0.5 || np >= op * 3)) {
    return { level: 'warn', text: '⚠️ تغییر شدید (بررسی صفرها)' };
  }
  return null;
}

function _svcImportSplitPaste(text) {
  return String(text || '').split(/\r?\n/).map(line => {
    if (line.includes('\t')) return line.split('\t');
    const m = line.match(/^(.*?)[,،;؛]\s*([\d۰-۹٠-٩,٬٫.\s]+)\s*(?:[,،;؛]\s*(.*))?$/);
    if (m) return [m[1], m[2], m[3] || ''];
    return [line];
  });
}

function openServicesBulkImport(opts = {}) {
  if (!opts.vatLoaded && typeof _loadInvoiceProfiles === 'function' && _moduleEnabled('invoices') && _invoiceTaxRate() === undefined) {
    return _loadInvoiceProfiles().then(() => openServicesBulkImport({ ...opts, vatLoaded: true }));
  }
  _svcImportRows = [];
  _svcImportRaw = [];
  _svcImportMap = null;
  _svcImportFile = null;
  _importListReset('catalog');
  if (!opts?.fromWizard) window._tpMigWizardOpen = false;
  const updateMode = !!opts?.updateMode;
  const fromHub = currentPage === 'suppliers' && typeof _suppliersTab !== 'undefined' && _suppliersTab === 'catalog';
  const wizard = !!opts?.fromWizard;
  openModal(wizard ? '📦 ورود کالاها، قیمت‌ها و موجودی' : updateMode ? 'آپدیت و ورود گروهی از اکسل' : 'ورود گروهی خدمات و محصولات', `
    <div class="svc-import-steps">${wizard ? `
      <div><b>۱.</b> فایل خروجی نرم‌افزار قبلی را انتخاب کن، یا ردیف‌ها را از اکسل کپی کن و در کادر پایین بچسبان. اگر هر انبار یک فایل دارد، <b>همه را با هم انتخاب کن</b>.</div>
      <div><b>۲.</b> در پیش‌نمایش بگو مبلغ‌ها ریال است یا تومان، و ستون‌ها را بررسی کن.</div>
      <div><b>۳.</b> تیک «ثبت موجودی اول دوره» را نگه دار و «ثبت کالاها» را بزن.</div>` : `
      <div><b>۱.</b> لیست فعلی خودت را دانلود کن (یا فایل نمونه بگیر) و قیمت‌ها، واحد، نوع یا کد را در اکسل ویرایش کن.</div>
      <div><b>۲.</b> فایل ویرایش‌شده را انتخاب کن، یا ردیف‌ها را از اکسل کپی کن و در کادر پایین بچسبان.</div>
      <div><b>۳.</b> در پیش‌نمایش تغییر قیمت‌ها (قدیم ← جدید) را ببین و «اعمال تغییرات» را بزن.</div>`}
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">
      ${wizard ? '' : '<button type="button" class="btn btn-ghost btn-sm" onclick="exportServicesCatalogExcel()">📤 دانلود لیست فعلی (اکسل)</button>'}
      <button type="button" class="btn btn-ghost btn-sm" onclick="downloadServicesTemplate()">⬇ فایل نمونه خالی</button>
      ${wizard ? '' : '<button type="button" class="btn btn-ghost btn-sm" onclick="exportPackQtyExcel()">📦 فایل تعداد در بسته</button>'}
      <label class="btn btn-primary btn-sm" style="cursor:pointer">📄 انتخاب فایل اکسل یا CSV
        <input type="file" id="svc-import-file" multiple accept=".xlsx,.xls,.csv,.ods" style="display:none" onchange="importServicesFile(this)">
      </label>
      <button type="button" class="btn btn-ghost btn-sm svc-ai-photo-btn" onclick="pickCatalogImageForImport(this)">📷 خواندن از عکس لیست قیمت</button>
    </div>
    <div id="svc-import-ai-status" class="svc-imp-ai-status" role="status"></div>
    <textarea class="form-input" id="svc-import-paste" rows="4" placeholder="یا اینجا بچسبان؛ هر خط یک قلم. مثلاً:&#10;کوچینگ	75000000	واحد	خدمت	SRV-01&#10;قهوه عربیکا	1200000	کیلو	کالا	PRD-02" style="width:100%;resize:vertical;font-size:13px"></textarea>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px">
      <button type="button" class="btn btn-ghost btn-sm" onclick="previewServicesPaste()">بررسی متن چسبانده‌شده</button>
      <label style="display:flex;gap:6px;align-items:center;font-size:12.5px;cursor:pointer">
        <input type="checkbox" id="svc-import-add-new" checked onchange="renderServicesImportPreview()">
        افزودن ردیف‌های جدید به فهرست
      </label>
    </div>
    ${wizard ? '<details class="svc-upd-details"><summary>اگر بعضی کالاها از قبل در تیم‌پالس هستند</summary>' : ''}<div class="svc-upd-box">
      <label style="display:flex;gap:6px;align-items:center;font-size:12.5px;font-weight:700;cursor:pointer">
        <input type="checkbox" id="svc-import-update"${updateMode ? ' checked' : ''} onchange="renderServicesImportPreview()">
        به‌روزرسانی موارد موجود (تطبیق با بارکد، کد کالا یا نام)
      </label>
      <div class="svc-upd-fields" id="svc-import-fields">
        <span style="font-size:11.5px;color:var(--text3)">ستون‌های قابل جایگزینی:</span>
        <label class="svc-upd-chip"><input type="checkbox" id="svc-upd-price" checked onchange="renderServicesImportPreview()"><span>قیمت</span></label>
        <label class="svc-upd-chip"><input type="checkbox" id="svc-upd-partner" checked onchange="renderServicesImportPreview()"><span>قیمت همکاری</span></label>
        <label class="svc-upd-chip"><input type="checkbox" id="svc-upd-unit"${updateMode ? '' : ' checked'} onchange="renderServicesImportPreview()"><span>واحد</span></label>
        <label class="svc-upd-chip"><input type="checkbox" id="svc-upd-kind" onchange="renderServicesImportPreview()"><span>نوع (خدمت/کالا)</span></label>
        <label class="svc-upd-chip"><input type="checkbox" id="svc-upd-sku" onchange="renderServicesImportPreview()"><span>کد کالا</span></label>
        <label class="svc-upd-chip"><input type="checkbox" id="svc-upd-barcode" onchange="renderServicesImportPreview()"><span>بارکد</span></label>
        ${typeof _invoiceTaxRate === 'function' && _invoiceTaxRate() > 0 ? '<label class="svc-upd-chip"><input type="checkbox" id="svc-upd-tax" onchange="renderServicesImportPreview()"><span>معاف از مالیات</span></label>' : ''}
        <label class="svc-upd-chip"><input type="checkbox" id="svc-upd-pack" onchange="renderServicesImportPreview()"><span>تعداد در بسته</span></label>
        <label class="svc-upd-chip"><input type="checkbox" id="svc-upd-category" onchange="renderServicesImportPreview()"><span>دسته‌بندی</span></label>
        <label class="svc-upd-chip"><input type="checkbox" id="svc-upd-buy" onchange="renderServicesImportPreview()"><span>قیمت خرید</span></label>
      </div>
    </div>${wizard ? '</details>' : ''}
    <label class="svc-opening-box" id="svc-import-opening-box" hidden>
      <input type="checkbox" id="svc-import-opening" onchange="renderServicesImportPreview()">
      <span><b>ثبت موجودی اول دوره و روشن کردن پیگیری موجودی</b><small>برای ردیف‌هایی که ستون «موجودی» دارند؛ موجودی هر کالا به عدد فایل می‌رسد و تکرار همان فایل دو بار جمع نمی‌شود.</small></span>
    </label>
    <label class="svc-opening-box" id="svc-import-zero-box" hidden>
      <input type="checkbox" id="svc-import-allow-zero" onchange="renderServicesImportPreview()">
      <span><b id="svc-import-zero-label">صفر کردن موجودیِ کالاهایی که قبلاً موجودی داشته‌اند</b><small>به‌طور پیش‌فرض خاموش است تا با ورود فایل انبار دوم (مثل چند خروجی هلو)، موجودی «۰» روی موجودی قبلی ننشیند.</small></span>
    </label>
    <label class="svc-opening-box" id="svc-import-fill-box" hidden>
      <input type="checkbox" id="svc-import-fill" checked onchange="renderServicesImportPreview()">
      <span><b id="svc-import-fill-label">گذاشتن بارکد و کد روی کالاهای موجودی که ندارند</b><small>کالای تکراری ساخته نمی‌شود. قیمت، و چیزی که کالا از قبل دارد، دست نمی‌خورد.</small></span>
    </label>
    <div id="svc-import-preview" style="margin-top:10px"></div>
  `, [
    { label: wizard ? 'ثبت کالاها' : updateMode ? 'اعمال تغییرات' : 'افزودن / به‌روزرسانی', cls: 'btn-primary', action: 'applyServicesImport()' },
    opts?.fromWizard
      ? { label: 'بازگشت به راهنما', cls: 'btn-ghost', action: 'openMigrationWizardModal()' }
      : { label: fromHub ? 'بستن' : 'بازگشت', cls: 'btn-ghost', action: fromHub ? 'closeModal()' : 'openServiceProductsCatalog()' },
  ]);
}

async function exportServicesCatalogExcel() {
  try {
    PKG_TYPES = await window.api.packageTypes.getAll();
    if (!PKG_TYPES.length) {
      showToast('هنوز کالا یا خدمتی برای دانلود ثبت نشده', 'error');
      return;
    }
    const X = await loadXlsxLibrary();
    const canFinance = typeof _canViewFinanceMargin === 'function' ? _canViewFinanceMargin() : !_teamAccessSession();
    const lastBuys = canFinance && _moduleEnabled('suppliers') && typeof _lastPurchasePrices === 'function'
      ? _lastPurchasePrices() : new Map();
    const hasBuys = lastBuys.size > 0;
    const hasBarcodes = PKG_TYPES.some(pt => pt.barcode);
    const hasPacks = PKG_TYPES.some(_packQty);
    const vat = typeof _invoiceTaxRate === 'function' && _invoiceTaxRate() > 0;
    const header = ['نام', 'قیمت', 'قیمت همکاری', 'واحد', 'نوع', 'دسته‌بندی', 'کد', ...(hasBarcodes ? ['بارکد'] : []), 'موجودی', 'حداقل موجودی', ...(hasBuys ? ['آخرین خرید (مرجع)'] : []), ...(hasPacks ? ['تعداد در بسته'] : []), ...(vat ? ['معاف از مالیات'] : [])];
    const rows = [header];
    for (const pt of PKG_TYPES) {
      const unitStr = pt.unit === 'kg' ? 'کیلو' : pt.unit === 'count' ? 'عدد' : (pt.unit_label || '');
      const kindStr = typeof _pkgTypeItemKindLabel === 'function' ? _pkgTypeItemKindLabel(pt.item_kind) : '';
      const buy = hasBuys ? lastBuys.get(String(pt.id)) : null;
      rows.push([
        pt.label || '',
        _pkgTypePrice(pt.price) || '',
        _pkgTypePrice(pt.partner_price) || '',
        unitStr,
        kindStr,
        pt.category || '',
        pt.sku || '',
        ...(hasBarcodes ? [pt.barcode || ''] : []),
        pt.track_stock === true ? _stockQty(pt.stock_qty) : '',
        pt.track_stock === true && pt.min_stock ? pt.min_stock : '',
        ...(hasBuys ? [buy?.price || ''] : []),
        ...(hasPacks ? [_packQty(pt) || ''] : []),
        ...(vat ? [pt.tax_exempt === true ? 'بله' : 'خیر'] : []),
      ]);
    }
    const wb = X.utils.book_new();
    const sheet = X.utils.aoa_to_sheet(rows);
    sheet['!cols'] = [{ wch: 34 }, { wch: 16 }, { wch: 16 }, { wch: 12 }, { wch: 10 }, { wch: 18 }, { wch: 14 }, ...(hasBarcodes ? [{ wch: 18 }] : []), { wch: 10 }, { wch: 12 }, ...(hasBuys ? [{ wch: 18 }] : []), ...(hasPacks ? [{ wch: 14 }] : [])];
    X.utils.book_append_sheet(wb, sheet, 'کالاها و خدمات');
    const help = X.utils.aoa_to_sheet([
      ['راهنمای ویرایش و آپدیت یکجا'],
      ['۱. قیمت‌های جدید را در ستون «قیمت» (به ' + _curLabel() + ' و بدون واحد) وارد کنید.'],
      ['۲. نام اقلام موجود را عوض نکنید تا هنگام بارگذاری مجدد، دقیقاً روی همان قلم جایگزین (Overwrite) شود.'],
      ['۳. می‌توانید در ردیف‌های جدید پایین جدول، کالا یا خدمت تازه هم اضافه کنید.'],
      ['۴. ستون «نوع»: اختیاری — «خدمت» یا «کالا». ستون «کد»: اختیاری.'],
      ['۵. ستون «موجودی» و «حداقل موجودی» فقط برای کالاهای تحت پیگیری پر می‌شود؛ با تیک «ثبت موجودی اول دوره» موجودی هر کالا به همین عدد می‌رسد.'],
      ...(hasBuys ? [['۶. ستون «آخرین خرید (مرجع)» فقط وقتی اعمال می‌شود که «قیمت خرید» را در ستون‌های قابل جایگزینی تیک بزنید.']] : []),
    ]);
    help['!cols'] = [{ wch: 80 }];
    X.utils.book_append_sheet(wb, help, 'راهنما');
    X.writeFile(wb, 'فهرست-کالا-و-خدمات.xlsx');
    showToast('فایل اکسل لیست فعلی دانلود شد ✓', 'success');
  } catch (e) {
    showToast(e?.message || 'ساخت فایل اکسل ممکن نشد', 'error');
  }
}

// فایل سبک برای پر کردن گروهی «تعداد در بسته». عمداً ستون قیمت و موجودی ندارد: پر کردنش ممکن است چند روز طول بکشد
// و عدد کهنه نباید روی قیمت یا موجودی امروز بنشیند. کالای ارزان با موجودی زیاد (احتمالاً جعبه‌ای) بالا می‌آید.
function _packQtySheetRows(types) {
  const guess = pt => (!_packQty(pt) && Number(pt.stock_qty) >= 100 ? 0 : 1);
  return (types || [])
    .filter(pt => (_pkgTypeItemKind(pt.item_kind) !== 'service' || pt.track_stock === true) && !/(بسته|جعبه|کارتن|باکس)/.test(pt.unit_label || ''))
    .sort((a, b) => guess(a) - guess(b) || (_pkgTypePrice(a.price) || Infinity) - (_pkgTypePrice(b.price) || Infinity) || 0)
    .map(pt => [pt.label || '', pt.sku || '', pt.barcode || '', pt.unit === 'kg' ? 'کیلو' : pt.unit === 'count' ? 'عدد' : pt.unit_label || '', _packQty(pt) || '']);
}
async function exportPackQtyExcel() {
  try {
    PKG_TYPES = await window.api.packageTypes.getAll();
    const rows = _packQtySheetRows(PKG_TYPES);
    if (!rows.length) { showToast('هنوز کالایی ثبت نشده', 'error'); return; }
    const X = await loadXlsxLibrary();
    const wb = X.utils.book_new();
    const sheet = X.utils.aoa_to_sheet([['نام کالا', 'کد کالا', 'بارکد', 'واحد', 'تعداد در بسته'], ...rows]);
    sheet['!cols'] = [{ wch: 44 }, { wch: 14 }, { wch: 18 }, { wch: 10 }, { wch: 16 }];
    X.utils.book_append_sheet(wb, sheet, 'تعداد در بسته');
    const help = X.utils.aoa_to_sheet([
      ['راهنما'],
      ['فقط ستون «تعداد در بسته» را پر کن: هر جعبه چند تاست؛ مثلاً 500. نام و کد را عوض نکن.'],
      ['ردیفی را که بسته ندارد خالی بگذار؛ لازم نیست پاکش کنی. می‌توانی فایل را چند بار، تکه‌تکه پر و وارد کنی.'],
      ['کالاهای ارزان با موجودی زیاد بالای فهرست آمده‌اند، چون بیشتر جعبه‌ای فروخته می‌شوند. این فقط حدس است.'],
      ['بعد در «ورود گروهی خدمات و محصولات» همین فایل را انتخاب کن.'],
    ]);
    help['!cols'] = [{ wch: 90 }];
    X.utils.book_append_sheet(wb, help, 'راهنما');
    X.writeFile(wb, 'تعداد-در-بسته.xlsx');
    showToast('ستون «تعداد در بسته» را پر کن و همین فایل را دوباره انتخاب کن ✓', 'success');
  } catch (e) {
    showToast(e?.message || 'ساخت فایل اکسل ممکن نشد', 'error');
  }
}

async function downloadServicesTemplate() {
  try {
    const X = await loadXlsxLibrary();
    const wb = X.utils.book_new();
    const sheet = X.utils.aoa_to_sheet([
      ['نام', 'کد کالا', 'بارکد', 'دسته‌بندی', 'واحد', 'قیمت فروش', 'قیمت همکاری', 'قیمت خرید', 'موجودی', 'حداقل موجودی', 'تعداد در بسته'],
      ['قهوه عربیکا', 'PRD-01', '6260000000011', 'نوشیدنی', 'کیلو', 1200000, 1080000, 950000, 12.5, 3, ''],
      ['ماگ سرامیکی', 'PRD-02', '', 'لوازم', 'عدد', 350000, 290000, 210000, 40, 10, 6],
      ['کوچینگ ۶ ماهه', '', '', 'خدمات', '', 75000000, '', '', '', ''],
    ]);
    sheet['!cols'] = [{ wch: 30 }, { wch: 12 }, { wch: 16 }, { wch: 14 }, { wch: 8 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 12 }, { wch: 14 }];
    X.utils.book_append_sheet(wb, sheet, 'کالاها و خدمات');
    const help = X.utils.aoa_to_sheet([
      ['راهنما'],
      ['هر ردیف یک کالا یا خدمت است. ردیف اول (عنوان ستون‌ها) را نگه دار؛ ردیف‌های نمونه را پاک یا جایگزین کن.'],
      ['نام: الزامی. کالای هم‌نام یا هم‌کد با فهرست فعلی دوباره اضافه نمی‌شود.'],
      [('قیمت‌ها: به ' + _curLabel() + ' و بدون واحد؛ مثل 1200000')],
      ['واحد: «عدد»، «کیلو» یا هر واحد دیگر مثل «بسته». موجودی می‌تواند اعشاری باشد (۱۲٫۵ کیلو).'],
      ['کد کالا و بارکد: هر دو اختیاری. «کد کالا» شماره داخلی خودت است و «بارکد» عدد روی جعبه.'],
      ['موجودی و حداقل موجودی: فقط برای کالاهایی که می‌خواهی موجودی‌شان شمرده شود؛ برای خدمات خالی بگذار.'],
      ['تعداد در بسته: اختیاری؛ هر جعبه چند تاست. قیمت و موجودی همیشه برای یک دانه است.'],
      ['ستون‌های هلو، محک و سپیدار (کد کالا، گروه اصلی، فی فروش، فی خرید، موجودی…) هم خودکار شناخته می‌شوند.'],
    ]);
    help['!cols'] = [{ wch: 90 }];
    X.utils.book_append_sheet(wb, help, 'راهنما');
    X.writeFile(wb, 'نمونه-کالا-و-خدمات.xlsx');
  } catch (e) {
    showToast(e?.message || 'ساخت فایل نمونه ممکن نشد', 'error');
  }
}

async function importServicesFile(input) {
  if (!input?.files?.length) return;
  try {
    const read = await _importReadFiles(input.files, _svcImportHeaderMap);
    PKG_TYPES = await window.api.packageTypes.getAll();
    _svcImportLoad(read.sheets, read.source);
  } catch (e) {
    showToast(e?.importText || 'خواندن فایل ممکن نشد؛ فرمت xlsx یا csv باشد', 'error');
  } finally {
    input.value = '';
  }
}

async function previewServicesPaste() {
  const text = document.getElementById('svc-import-paste')?.value || '';
  if (!text.trim()) { showToast('متنی چسبانده نشده', 'error'); return; }
  PKG_TYPES = await window.api.packageTypes.getAll();
  _svcImportLoad([{ name: '', rows: _svcImportSplitPaste(text) }], 'متن چسبانده‌شده');
}

function _readServicesImportOptions() {
  const updateEl = document.getElementById('svc-import-update');
  const addNewEl = document.getElementById('svc-import-add-new');
  const priceEl = document.getElementById('svc-upd-price');
  const partnerEl = document.getElementById('svc-upd-partner');
  const unitEl = document.getElementById('svc-upd-unit');
  const kindEl = document.getElementById('svc-upd-kind');
  const skuEl = document.getElementById('svc-upd-sku');
  const catEl = document.getElementById('svc-upd-category');
  const buyEl = document.getElementById('svc-upd-buy');
  const openingEl = document.getElementById('svc-import-opening');
  const allowZeroEl = document.getElementById('svc-import-allow-zero');
  return {
    opening: !!openingEl?.checked && !document.getElementById('svc-import-opening-box')?.hidden,
    allowZeroOverwrite: !!allowZeroEl?.checked && !document.getElementById('svc-import-zero-box')?.hidden,
    update: !!updateEl?.checked,
    fillCodes: !!document.getElementById('svc-import-fill')?.checked,
    addNew: addNewEl ? !!addNewEl.checked : true,
    fields: {
      price: priceEl ? !!priceEl.checked : true,
      partner_price: partnerEl ? !!partnerEl.checked : true,
      unit: unitEl ? !!unitEl.checked : true,
      item_kind: kindEl ? !!kindEl.checked : false,
      sku: skuEl ? !!skuEl.checked : false,
      barcode: !!document.getElementById('svc-upd-barcode')?.checked,
      tax_exempt: !!document.getElementById('svc-upd-tax')?.checked,
      pack_qty: !!document.getElementById('svc-upd-pack')?.checked,
      category: catEl ? !!catEl.checked : false,
      buy_price: buyEl ? !!buyEl.checked : false,
    },
  };
}

function _svcImportRowHasSelectedChange(r, fields) {
  if (!r || r.status !== 'exists') return false;
  const f = fields || { price: true, unit: true, item_kind: true, sku: true };
  if (f.price && r.price > 0 && r.price !== Number(r.existingPrice || 0)) return true;
  if (f.partner_price && r.partner_price > 0 && r.partner_price !== Number(r.existingPartnerPrice || 0)) return true;
  if (f.unit && r.unit && (r.unit !== (r.existingUnit || '') || (r.unit_label || '') !== (r.existingUnitLabel || ''))) return true;
  if (f.item_kind && r.item_kind && r.item_kind !== (r.existingKind || '')) return true;
  if (f.sku && r.sku && r.sku !== (r.existingSku || '')) return true;
  if (f.barcode && r.barcode && r.barcode !== (r.existingBarcode || '')) return true;
  if (f.tax_exempt && typeof r.tax_exempt === 'boolean' && r.tax_exempt !== r.existingTaxExempt) return true;
  if (f.pack_qty && r.pack_qty && r.pack_qty !== r.existingPack) return true;
  if (f.category && r.category && r.category !== (r.existingCategory || '')) return true;
  if (f.buy_price && r.buy_price > 0) return true;
  return false;
}

function _svcImportWillAdd(r, update, opts) {
  const addNew = opts && typeof opts.addNew === 'boolean' ? opts.addNew : true;
  if (r.status === 'new') return addNew;
  if (opts?.fillCodes && _svcImportFills(r)) return true;
  if (!update || r.status !== 'exists') return false;
  if (opts && opts.fields) return _svcImportRowHasSelectedChange(r, opts.fields);
  return !!(r.price > 0 || r.unit || r.item_kind || r.sku || r.barcode);
}

function renderServicesImportPreview(source) {
  const box = document.getElementById('svc-import-preview');
  if (!box) return;
  if (source) box.dataset.source = source;
  const rows = _svcImportRows;
  _svcImportClassify(rows);
  const opts = _readServicesImportOptions();
  const fieldsBox = document.getElementById('svc-import-fields');
  if (fieldsBox) fieldsBox.classList.toggle('is-disabled', !opts.update);
  const openingBox = document.getElementById('svc-import-opening-box');
  const hasStock = rows.some(r => r.stock != null);
  if (openingBox) {
    if (hasStock && openingBox.hidden && !openingBox.dataset.shown) { openingBox.dataset.shown = '1'; const cb = document.getElementById('svc-import-opening'); if (cb) cb.checked = true; }
    openingBox.hidden = !hasStock;
  }
  const fillRows = rows.filter(_svcImportFills);
  const fillBox = document.getElementById('svc-import-fill-box');
  if (fillBox) {
    fillBox.hidden = !fillRows.length;
    const label = document.getElementById('svc-import-fill-label');
    if (label) label.textContent = `گذاشتن ${_svcImportFillText(fillRows.map(_svcImportFills))} روی ${fa(fillRows.length)} کالای موجودی که ندارند`;
  }
  if (!rows.length) { box.innerHTML = `${_svcImportFileOptionsHtml()}${_svcImportMappingHtml()}<div class="empty" style="padding:12px">ردیفی پیدا نشد</div>`; return; }
  const { update, addNew, fields } = opts;
  const openingOn = !!_readServicesImportOptions().opening;
  const ptById = new Map(((_db?.package_types || [])).map(t => [String(t.id), t]));
  const zeroConflictCount = openingOn ? rows.filter(r =>
    r.status === 'exists' && (r.item_kind || r.existingKind) !== 'service'
    && _svcImportSkipZeroStockOverwrite(r, ptById.get(String(r.existingId)), { allowZeroOverwrite: false })
  ).length : 0;
  const zeroBox = document.getElementById('svc-import-zero-box');
  if (zeroBox) {
    zeroBox.hidden = zeroConflictCount === 0;
    const zLbl = document.getElementById('svc-import-zero-label');
    if (zLbl) zLbl.textContent = `صفر کردن موجودیِ کالاهایی که قبلاً موجودی داشته‌اند (${fa(zeroConflictCount)} کالا)`;
  }
  const allowZero = !!_readServicesImportOptions().allowZeroOverwrite;
  const stockCount = openingOn ? rows.filter(r =>
    r.stock != null && (r.item_kind || r.existingKind) !== 'service'
    && (r.status === 'exists' || (r.status === 'new' && addNew))
    && !(r.status === 'exists' && _svcImportSkipZeroStockOverwrite(r, ptById.get(String(r.existingId)), { allowZeroOverwrite: allowZero }))
  ).length : 0;
  const canFinance = typeof _canViewFinanceMargin === 'function' ? _canViewFinanceMargin() : !_teamAccessSession();
  const lastBuys = canFinance && _moduleEnabled('suppliers') && typeof _lastPurchasePrices === 'function'
    ? _lastPurchasePrices() : new Map();
  const c = { new: 0, exists: 0, dup: 0, invalid: 0 };
  rows.forEach(r => { c[r.status]++; });
  const newCount = addNew ? c.new : 0;
  const updCount = update ? rows.filter(r => _svcImportRowHasSelectedChange(r, fields)).length : 0;
  const fillCount = opts.fillCodes ? fillRows.length : 0;
  const sameCount = rows.filter(r => r.status === 'exists' && !_svcImportWillAdd(r, update, opts)).length;
  const otherBarcode = update && fields.barcode ? 0 : rows.filter(r => r.status === 'exists' && r.barcode && r.existingBarcode && r.barcode.toLowerCase() !== r.existingBarcode.toLowerCase()).length;
  const otherPack = update && fields.pack_qty ? 0 : rows.filter(r => r.status === 'exists' && r.pack_qty && r.existingPack && r.pack_qty !== r.existingPack).length;
  const badPacks = rows.filter(r => r.badPack && r.status !== 'invalid');
  const warnRows = [];
  const rowWarnings = new Map();
  rows.forEach(r => {
    if (!_svcImportWillAdd(r, update, opts)) return;
    if (r.status === 'exists' && (!update || !fields.price)) return;
    const buy = r.existingId != null ? lastBuys.get(String(r.existingId)) : null;
    const w = _svcImportPriceWarning(r.existingPrice, r.price, buy?.price || 0);
    if (w) {
      rowWarnings.set(r.row, w);
      warnRows.push(r);
    }
  });
  const tag = r => {
    if (r.status === 'new') return addNew
      ? `<span class="tag svc-imp-new">جدید</span>`
      : `<span class="tag svc-imp-skip">جدید (رد می‌شود)</span>`;
    if (r.status === 'exists') {
      const fill = opts.fillCodes ? _svcImportFills(r) : null;
      if (fill && !(update && _svcImportRowHasSelectedChange(r, fields))) return `<span class="tag svc-imp-upd" title="${escapeHtml(r.existingLabel)}">موجود است؛ ${_svcImportFillText([fill])} می‌گیرد</span>`;
      if (!update) return `<span class="tag svc-imp-skip" title="${escapeHtml(r.existingLabel)}">موجود است</span>`;
      if (_svcImportRowHasSelectedChange(r, fields)) {
        return `<span class="tag svc-imp-upd">به‌روزرسانی${r.matchedBy === 'sku' ? ' (کد)' : r.matchedBy === 'barcode' ? ' (بارکد)' : ''}</span>`;
      }
      return `<span class="tag svc-imp-skip">بدون تغییر</span>`;
    }
    if (r.status === 'dup') return `<span class="tag svc-imp-skip">${r.mergedInto ? `با ردیف ${fa(r.mergedInto)} یکی شد` : 'تکراری در فایل'}</span>`;
    return `<span class="tag svc-imp-bad">بدون نام</span>`;
  };
  const priceCell = r => {
    if (r.priceWarn) return '<span style="color:var(--amber)">نامعتبر</span>';
    if (!r.price) return '—';
    const w = rowWarnings.get(r.row);
    const wHtml = w ? ` <span class="bpu-warn is-${w.level}">${w.text}</span>` : '';
    if (update && fields.price && r.status === 'exists' && r.existingPrice > 0 && r.existingPrice !== r.price) {
      const pct = Math.round(((r.price - r.existingPrice) / r.existingPrice) * 100);
      const cls = pct > 0 ? 'is-up' : 'is-down';
      return `<span class="bpu-old">${fmt(r.existingPrice)}</span> ← <b>${fmt(r.price)}</b> <span class="bpu-pct ${cls}">${pct > 0 ? '+' : ''}${fa(pct)}٪</span>${wHtml}`;
    }
    return fmt(r.price) + wHtml;
  };
  const warnBanner = warnRows.length
    ? `<div class="svc-imp-warn-banner">⚠️ <strong>${fa(warnRows.length)} ردیف</strong> تغییر قیمت شدید یا زیر قیمت خرید دارد — پیش از اعمال، صفرها و ارقام را بررسی کنید.</div>`
    : '';
  const used = rows.filter(r => r.status === 'new' || r.status === 'exists');
  const summed = used.filter(r => r.merged).length;
  const negative = used.filter(r => r.stock < 0).length;
  const stockCol = (_svcImportMap || _svcImportHeaderMap(_svcImportRaw[0] || []) || {}).stock ?? -1;
  const stockNotes = !openingOn ? '' : `${_importFooterCheck(_svcImportFile, stockCol, used.reduce((n, r) => n + (r.stock || 0), 0))}
    ${summed ? `<div class="import-check">🔗 موجودی ${fa(summed)} کالا که در چند گروه یا انبار آمده بود، با هم جمع شد.</div>` : ''}
    ${negative ? `<div class="import-check is-bad">⚠️ موجودی ${fa(negative)} کالا در فایل منفی است و همان عدد ثبت می‌شود. بعد از انتقال، با انبارگردانی درستش کن.</div>` : ''}`;
  box.innerHTML = `${_importSourceHtml('catalog')}${_svcImportFileOptionsHtml()}${_svcImportMappingHtml()}${stockNotes}
    <div class="rpi-summary">
      ${escapeHtml(box.dataset.source || '')}: ${fa(rows.length)} ردیف ·
      <b style="color:var(--green)">${fa(newCount)} جدید</b>
      ${updCount ? ` · <b>${fa(updCount)} به‌روزرسانی</b>` : ''}
      ${!addNew && c.new ? ` · ${fa(c.new)} جدید (رد می‌شود)` : ''}
      ${fillCount ? ` · <b>🏷️ ${fa(fillCount)} کالای موجود ${_svcImportFillText(fillRows.map(_svcImportFills))} می‌گیرد</b>` : ''}
      ${sameCount ? ` · ${fa(sameCount)} موجود بدون تغییر` : ''}
      ${c.dup ? ` · ${fa(c.dup)} تکراری در فایل` : ''}
      ${c.invalid ? ` · ${fa(c.invalid)} بدون نام` : ''}
      ${stockCount ? ` · <b>📦 ${fa(stockCount)} موجودی اول دوره</b>` : ''}
    </div>
    ${_svcImportSameNameHtml(rows)}
    ${warnBanner}
    ${_svcImportBadCodesHtml(rows)}
    ${otherBarcode ? `<div class="import-check">🏷️ ${fa(otherBarcode)} کالا در تیم‌پالس بارکد دیگری دارد و همان می‌ماند. برای جایگزینی، «به‌روزرسانی موارد موجود» و «بارکد» را تیک بزن.</div>` : ''}
    ${otherPack ? `<div class="import-check">📦 «تعداد در بسته» ${fa(otherPack)} کالا در تیم‌پالس عدد دیگری است و همان می‌ماند. برای جایگزینی، «به‌روزرسانی موارد موجود» و «تعداد در بسته» را تیک بزن.</div>` : ''}
    ${badPacks.length ? `<div class="import-check is-bad">⚠️ «تعداد در بسته» ${fa(badPacks.length)} ردیف عدد درستی نیست و ثبت نمی‌شود: ${badPacks.slice(0, 5).map(r => `ردیف ${fa(r.row)} «${escapeHtml(r.badPack)}»`).join('، ')}${badPacks.length > 5 ? ' و …' : ''}</div>` : ''}
    ${_svcImportSkuConflictsHtml(_svcImportSkuConflicts(rows, PKG_TYPES), update)}
    ${_svcImportBarcodeConflictsHtml(_svcImportSkuConflicts(rows, PKG_TYPES, 'barcode'), update)}
    ${_importListHtml('catalog')}`;
  _importList.catalog.head = `<tr><th>ردیف</th><th>نام</th><th>نوع</th><th>واحد / دسته</th><th>قیمت</th>${hasStock ? '<th>موجودی</th>' : ''}<th>وضعیت</th></tr>`;
  _importList.catalog.rowHtml = r => `<tr class="${_svcImportWillAdd(r, update, opts) ? '' : 'rpi-row-off'}">
        <td style="color:var(--text3)">${fa(r.row)}</td>
        <td>${escapeHtml(r.label || '—')}${typeof r.tax_exempt === 'boolean' && typeof _invoiceTaxRate === 'function' && _invoiceTaxRate() > 0 ? (r.tax_exempt ? ' · معاف' : ' · مشمول') : ''}${_importLinkHtml('catalog', r, r.apart ? 'کالای جدا ساخته می‌شود' : `همان «${escapeHtml(r.existingLabel)}»`)}${r.sku || r.barcode ? ` <small style="color:var(--text3)">(${escapeHtml([r.sku, r.barcode].filter(Boolean).join(' · '))})</small>` : ''}${r.badBarcode || r.badSku ? ` <small style="color:var(--amber)">⚠️ ${r.badBarcode ? 'بارکد' : 'کد'} در فایل خراب است</small>` : ''}${r.pack_qty ? ` <small class="svc-imp-pack">📦 هر بسته ${fields.pack_qty && update && r.existingPack && r.existingPack !== r.pack_qty ? fa(r.existingPack) + ' ← ' : ''}${fa(r.pack_qty)} تا</small>` : ''}</td>
        <td>${_importTypeCellHtml('catalog', r)}</td>
        <td>${escapeHtml([r.unit === 'kg' ? 'کیلو' : r.unit === 'count' ? 'عدد' : (r.unit_label || ''), r.category].filter(Boolean).join(' · ') || '—')}</td>
        <td style="white-space:nowrap">${priceCell(r)}</td>
        ${hasStock ? `<td>${r.stock != null ? fa(r.stock) + (r.min_stock ? ` <small style="color:var(--text3)">(حداقل ${fa(r.min_stock)})</small>` : '') : '—'}</td>` : ''}
        <td>${tag(r)}</td>
      </tr>`;
  _importRenderList('catalog');
}

function _recordCatalogBulkUndo(source, idsToTrack) {
  const idSet = new Set((idsToTrack || []).map(String));
  if (!idSet.size) return;
  const snapshot = (PKG_TYPES || [])
    .filter(pt => idSet.has(String(pt.id)))
    .map(pt => ({
      id: pt.id,
      label: pt.label,
      price: _pkgTypePrice(pt.price),
      partner_price: _pkgTypePrice(pt.partner_price),
      tier_prices: { ...pt.tier_prices },
      unit: pt.unit || '',
      unit_label: pt.unit_label || '',
      item_kind: pt.item_kind || '',
      sku: pt.sku || '',
      barcode: pt.barcode || '',
      tax_exempt: pt.tax_exempt === true,
      pack_qty: _packQty(pt),
    }));
  if (snapshot.length) {
    window._tpCatalogPriceUndo = { at: Date.now(), source, snapshot };
  }
}

async function undoLastCatalogBulkUpdate() {
  const undo = window._tpCatalogPriceUndo;
  if (!undo || !Array.isArray(undo.snapshot) || !undo.snapshot.length) return;
  if (!await tpConfirm(`مقادیر قبلی ${fa(undo.snapshot.length)} مورد بازگردانی شود؟`)) return;
  for (const prev of undo.snapshot) {
    await window.api.packageTypes.update({
      id: prev.id,
      price: prev.price,
      ...(Object.prototype.hasOwnProperty.call(prev, 'partner_price') ? { partner_price: prev.partner_price } : {}),
      unit: prev.unit,
      unit_label: prev.unit_label,
      item_kind: prev.item_kind,
      sku: prev.sku,
      ...(Object.prototype.hasOwnProperty.call(prev, 'barcode') ? { barcode: prev.barcode } : {}),
      ...(typeof prev.tax_exempt === 'boolean' ? { tax_exempt: prev.tax_exempt } : {}),
      ...(Object.prototype.hasOwnProperty.call(prev, 'pack_qty') ? { pack_qty: prev.pack_qty } : {}),
      ...(prev.tier_prices ? { tier_prices: prev.tier_prices } : {}),
      price_source: 'بازگشت',
    });
  }
  window._tpCatalogPriceUndo = null;
  try { await _syncToServer(); } catch (e) {}
  PKG_TYPES = await window.api.packageTypes.getAll();
  showToast(`مقادیر قبلی ${fa(undo.snapshot.length)} مورد بازگردانی شد ✓`, 'success');
  if (currentPage === 'suppliers' && typeof _suppliersTab !== 'undefined' && _suppliersTab === 'catalog' && typeof renderSuppliers === 'function') {
    await renderSuppliers(typeof currentSuppliersSearch === 'function' ? currentSuppliersSearch() : '');
  }
}

function dismissCatalogBulkUndo() {
  window._tpCatalogPriceUndo = null;
  const el = document.getElementById('sup-undo-banner');
  if (el) el.remove();
}

async function applyServicesImport() {
  if (window._svcImportSaving) return;
  const opts = _readServicesImportOptions();
  const items = _svcImportRows.filter(r => _svcImportWillAdd(r, opts.update, opts));
  const openingRows = opts.opening ? _svcImportRows.filter(r => r.stock != null && (r.item_kind || r.existingKind) !== 'service' && (r.status === 'exists' || (r.status === 'new' && opts.addNew))
    && !(r.linked && r.status === 'exists' && _svcImportFile?.stockMode === 'keep')) : [];
  if (!items.length && !openingRows.length) { showToast('ردیف جدید یا تغییری برای اعمال نیست', 'error'); return; }
  if (_svcImportNeedsMoney()) { showToast('اول مشخص کن مبلغ‌های فایل ریال است یا تومان', 'error'); document.querySelector('#svc-import-preview .import-money')?.scrollIntoView({ block: 'center' }); return; }
  if (window._tpMigWizardOpen && opts.addNew && _importBlockedByUnknown('catalog')) return;
  if (_importNeedsSource('catalog')) return;
  window._svcImportSaving = true;
  if (_svcImportFile?.money) window._tpMigMoney = _svcImportFile.money;
  try {
    if (items.length + openingRows.length > 500) await _importProgress(`در حال ثبت ${fa(Math.max(items.length, openingRows.length))} کالا…`);
    const batchId = (_importSource('catalog') === '2' ? 'imp2-' : 'imp') + Date.now().toString(36);
    const existingIds = items.filter(r => r.status === 'exists' && r.existingId != null).map(r => r.existingId);
    _recordCatalogBulkUndo('آپدیت از اکسل', existingIds);
    const priceSnapshot = window._tpCatalogPriceUndo?.source === 'آپدیت از اکسل' ? window._tpCatalogPriceUndo.snapshot : [];
    let i = 0;
    const res = items.length ? await window.api.packageTypes.addMany({
      updateExisting: opts.update,
      addNew: opts.addNew,
      updateFields: opts.fields,
      price_source: 'اکسل',
      batchId,
      items: items.map(r => ({
        label: r.label,
        price: r.price,
        ...(r.partner_price > 0 ? { partner_price: r.partner_price } : {}),
        ...(r.unit ? { unit: r.unit, unit_label: r.unit_label } : {}),
        ...(r.item_kind ? { item_kind: r.item_kind } : (r.stock != null && opts.opening ? { item_kind: 'product' } : {})),
        ...(r.sku ? { sku: r.sku } : {}),
        ...(r.barcode ? { barcode: r.barcode } : {}),
        ...(typeof r.tax_exempt === 'boolean' ? { tax_exempt: r.tax_exempt } : {}),
        ...(r.pack_qty ? { pack_qty: r.pack_qty } : {}),
        ...(opts.fillCodes && _svcImportFills(r) ? { fill: _svcImportFills(r) } : {}),
        ...(r.apart && r.status === 'new' ? { apart: true } : {}),
        ...(r.category ? { category: r.category } : {}),
        ...(r.buy_price > 0 ? { buy_price: r.buy_price } : {}),
        color: _SVC_IMPORT_COLORS[(i++) % _SVC_IMPORT_COLORS.length],
      })),
    }) : { added: 0, updated: 0, ids: [] };
    if (!(res?.updated > 0)) window._tpCatalogPriceUndo = null;
    const idByRow = new Map(items.map((r, idx) => [r, res?.ids?.[idx] ?? null]));
    const opening = openingRows.length
      ? _applyImportOpeningStock(openingRows.map(r => ({ row: r, id: idByRow.get(r) ?? r.existingId })), batchId, { allowZeroOverwrite: opts.allowZeroOverwrite })
      : { moves: 0, tracked: 0, skippedZero: 0, trackEnabled: [], minPrev: [] };
    // مقدار بعد از ورود هم می‌ماند تا برگرداندن، ویرایش‌های بعدی کاربر را پاک نکند.
    const typeById = priceSnapshot.length ? new Map((_db.package_types || []).map(t => [String(t.id), t])) : null;
    const priceUndo = priceSnapshot.map(prev => ({ ...prev, after: _catalogUndoFields(typeById.get(String(prev.id))) }));
    if (res?.added || res?.updated || opening.moves || opening.trackEnabled.length) {
      _setMigrationUndo({ id: batchId, kind: 'catalog', at: Date.now(), added: res?.added || 0, moves: opening.moves,
        trackEnabled: opening.trackEnabled, minPrev: opening.minPrev, updated: res?.updated || 0, priceSnapshot: res?.updated ? priceUndo : [] });
    }
    if (opening.moves || opening.tracked || opening.minPrev.length) _save(true, { urgent: true });
    const sent = await _importPushToServer();
    PKG_TYPES = await window.api.packageTypes.getAll();
    const parts = [];
    if (res?.added) parts.push(`${fa(res.added)} مورد اضافه شد`);
    if (res?.updated) parts.push(`${fa(res.updated)} مورد به‌روز شد`);
    if (opening.moves) parts.push(`موجودی ${fa(opening.moves)} کالا ثبت شد`);
    if (opening.skippedZero) parts.push(`موجودی غیرصفر ${fa(opening.skippedZero)} کالا حفظ شد`);
    _importProgress('');
    _importDoneToast(parts.join(' · ') || 'تغییری لازم نبود', sent);
    _svcImportRows = [];
    _svcImportRaw = [];
    if (window._tpMigSource === '1') window._tpMigSource = '';
    if (window._tpMigWizardOpen) return openMigrationWizardModal();
    if (currentPage === 'suppliers' && typeof _suppliersTab !== 'undefined' && (_suppliersTab === 'catalog' || _suppliersTab === 'stock') && typeof renderSuppliers === 'function') {
      closeModal();
      await renderSuppliers(typeof currentSuppliersSearch === 'function' ? currentSuppliersSearch() : '');
      return;
    }
    await openServiceProductsCatalog();
  } finally {
    _importProgress('');
    window._svcImportSaving = false;
  }
}

// ── تغییر گروهی قیمت‌های کاتالوگ (درصدی یا مبلغی + رُند کردن) ─────────────────
let _bulkPriceUnchecked = new Set();

// Rounds a new price without spoiling cheap items: rounded to the nearest 10,000, a price of 1,000
// became 0, 5,500 became 10,000, and 12,000 raised by 10% became 10,000. When the chosen step moves
// the price by more than a fifth or the wrong way, a step that suits the price is used instead.
function _roundNewPrice(base, raw, step) {
  const at = s => Math.round(raw / s) * s;
  const chosen = at(step);
  if (chosen > 0 && Math.abs(chosen - raw) <= raw / 5 && (chosen - base) * (raw - base) >= 0) return chosen;
  for (let s = Math.floor(step / 10); s > 1; s = Math.floor(s / 10)) {
    if (s <= raw / 10 && (at(s) - base) * (raw - base) > 0) return at(s);
  }
  return Math.round(raw);
}

function _calcBulkNewPrice(oldPrice, mode, delta, roundStep) {
  const base = Math.max(0, Math.round(Number(oldPrice) || 0));
  const d = Number(delta);
  if (!Number.isFinite(d)) return base;
  let raw = mode === 'fixed' ? base + d : base * (1 + d / 100);
  raw = Math.max(0, Math.round(raw));
  const step = Math.max(0, Math.round(Number(roundStep) || 0));
  if (step > 1 && raw > 0) {
    raw = _roundNewPrice(base, raw, step);
  }
  return Math.max(0, Math.round(raw));
}

function _setBulkPricePreset(pct) {
  const modeEl = document.getElementById('bpu-mode');
  const valEl = document.getElementById('bpu-value');
  if (modeEl) modeEl.value = 'percent';
  if (valEl) valEl.value = String(pct);
  _renderBulkPricePreview();
}

function _toggleBulkPriceRow(id, checked) {
  const key = String(id);
  if (checked) _bulkPriceUnchecked.delete(key);
  else _bulkPriceUnchecked.add(key);
  _updateBulkPriceSummary();
}

let _bulkPriceOnlyIds = null;

function _bulkPriceMatchedItems() {
  const target = document.getElementById('bpu-target')?.value || 'price';
  const scope = document.getElementById('bpu-scope')?.value || 'priced';
  const mode = document.getElementById('bpu-mode')?.value || 'percent';
  const rawVal = String(document.getElementById('bpu-value')?.value ?? '').trim()
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[,٬،\s]/g, '');
  const delta = rawVal === '' ? NaN : Number(rawVal);
  const step = Number(document.getElementById('bpu-round')?.value || 0);
  const custom = target.startsWith('tier_');
  const baseOf = pt => custom ? _pkgTypeEffectivePrice(pt, target) : target === 'partner' ? _pkgTypePrice(pt.partner_price) : _pkgTypePrice(pt.price);
  const oldOf = pt => custom ? baseOf(pt) : target === 'price' ? _pkgTypePrice(pt.price) : _pkgTypePrice(pt.partner_price);
  return (PKG_TYPES || []).filter(pt => {
    const kind = typeof _pkgTypeItemKind === 'function' ? _pkgTypeItemKind(pt.item_kind) : '';
    const p = baseOf(pt);
    if (scope === 'selected') return _bulkPriceOnlyIds && _bulkPriceOnlyIds.has(String(pt.id)) && (mode === 'fixed' || p > 0);
    if (scope === 'service') return kind === 'service' && (mode === 'fixed' || p > 0);
    if (scope === 'product') return kind === 'product' && (mode === 'fixed' || p > 0);
    if (scope === 'all') return mode === 'fixed' || p > 0;
    return p > 0;
  }).map(pt => {
    const basePrice = baseOf(pt);
    const oldPrice = oldOf(pt);
    const nextPrice = Number.isFinite(delta) ? _calcBulkNewPrice(basePrice, mode, delta, step) : oldPrice;
    // A decrease of 100% or more would leave the item without a price: keep the old one.
    const wouldBeZero = basePrice > 0 && nextPrice <= 0;
    return { pt, oldPrice, nextPrice: wouldBeZero ? oldPrice : nextPrice, wouldBeZero,
      changed: !wouldBeZero && Number.isFinite(delta) && nextPrice !== oldPrice };
  });
}

function _updateBulkPriceSummary() {
  const el = document.getElementById('bpu-summary');
  if (!el) return;
  const rows = _bulkPriceMatchedItems();
  const active = rows.filter(r => r.changed && !_bulkPriceUnchecked.has(String(r.pt.id)));
  el.textContent = active.length
    ? `${fa(active.length)} مورد از ${fa(rows.length)} مورد تغییر قیمت خواهد داشت.`
    : 'مقدار تغییر را وارد کنید تا پیش‌نمایش قیمت‌های جدید نمایش داده شود.';
}

function _renderBulkPricePreview() {
  const box = document.getElementById('bpu-preview');
  if (!box) return;
  const rows = _bulkPriceMatchedItems();
  _updateBulkPriceSummary();
  if (!rows.length) {
    box.innerHTML = '<div class="empty" style="padding:16px">موردی در این دامنه پیدا نشد (در حالت درصدی فقط اقلام دارای قیمت محاسبه می‌شوند).</div>';
    return;
  }
  const cur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const canFinance = typeof _canViewFinanceMargin === 'function' ? _canViewFinanceMargin() : !_teamAccessSession();
  const lastBuys = canFinance && _moduleEnabled('suppliers') && typeof _lastPurchasePrices === 'function'
    ? _lastPurchasePrices() : new Map();
  box.innerHTML = `<div class="table-card rpi-table"><table>
    <thead><tr><th style="width:32px"></th><th>کالا / خدمت</th><th>قیمت فعلی</th><th>قیمت جدید (${escapeHtml(cur)})</th></tr></thead>
    <tbody>${rows.map(({ pt, oldPrice, nextPrice, changed, wouldBeZero }) => {
      const checked = !_bulkPriceUnchecked.has(String(pt.id));
      const diff = nextPrice - oldPrice;
      const pct = oldPrice > 0 ? Math.round((diff / oldPrice) * 100) : null;
      const buy = lastBuys.get(String(pt.id));
      const w = changed ? _svcImportPriceWarning(oldPrice, nextPrice, buy?.price || 0) : null;
      const wHtml = w ? ` <span class="bpu-warn is-${w.level}">${w.text}</span>` : '';
      const badge = changed
        ? `<span class="bpu-pct ${diff > 0 ? 'is-up' : 'is-down'}">${diff > 0 ? '+' : ''}${pct != null ? fa(pct) + '٪' : fmt(diff)}</span>${wHtml}`
        : wouldBeZero ? '<span class="bpu-warn is-danger">صفر می‌شد؛ تغییر نمی‌کند</span>'
        : '<span style="color:var(--text3);font-size:11px">بدون تغییر</span>';
      return `<tr class="${changed && checked ? '' : 'rpi-row-off'}">
        <td><input type="checkbox" ${checked ? 'checked' : ''} onchange="_toggleBulkPriceRow(${pt.id}, this.checked)"></td>
        <td>${escapeHtml(pt.label)}${pt.sku ? ` <small style="color:var(--text3)">(${escapeHtml(pt.sku)})</small>` : ''}</td>
        <td style="white-space:nowrap">${oldPrice ? fmt(oldPrice) : '۰'}</td>
        <td style="white-space:nowrap"><b>${fmt(nextPrice)}</b> ${badge}</td>
      </tr>`;
    }).join('')}</tbody>
  </table></div>`;
}

async function openBulkPriceUpdateModal(selectedIds) {
  PKG_TYPES = await window.api.packageTypes.getAll();
  _bulkPriceUnchecked = new Set();
  const idArr = Array.isArray(selectedIds) ? selectedIds : (selectedIds instanceof Set ? [...selectedIds] : []);
  _bulkPriceOnlyIds = idArr.length ? new Set(idArr.map(String)) : null;
  const selectedAllZero = !!_bulkPriceOnlyIds && (PKG_TYPES || [])
    .filter(pt => _bulkPriceOnlyIds.has(String(pt.id)))
    .every(pt => !(_pkgTypePrice(pt.price) > 0));
  const cur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  openModal('⚡ تغییر گروهی قیمت‌های کاتالوگ', `
    <p class="tp-desc" style="font-size:12px;color:var(--text2);line-height:1.75;margin-bottom:10px">
      قیمت پایه اقلام انتخاب‌شده یکجا به‌روز می‌شود. <strong>فروش‌ها و فاکتورهای ثبت‌شدهٔ گذشته هیچ تغییری نمی‌کنند.</strong>
    </p>
    <div class="form-grid">
      <div class="form-group invoice-brand-full">
        <label class="form-label" for="bpu-target">کدام قیمت عوض شود؟</label>
        <select class="form-select" id="bpu-target" onchange="_renderBulkPricePreview()">
          <option value="price">قیمت فروش عادی (مصرف‌کننده)</option>
          ${typeof priceTierOptions === 'function' ? priceTierOptions() : ''}
          <option value="partner">قیمت همکاری فعلی</option>
          <option value="partner_from_retail">ساخت / تنظیم قیمت همکاری از روی قیمت عادی (مثلاً ۱۵-٪)</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="bpu-scope">دامنه اقلام</label>
        <select class="form-select" id="bpu-scope" onchange="_renderBulkPricePreview()">
          ${_bulkPriceOnlyIds ? `<option value="selected" selected>موارد انتخاب‌شده (${fa(_bulkPriceOnlyIds.size)} مورد)</option>` : ''}
          <option value="priced">همه اقلام دارای قیمت</option>
          <option value="service">فقط خدمات (✨)</option>
          <option value="product">فقط کالاها (📦)</option>
          <option value="all">همه اقلام (حتی بدون قیمت)</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="bpu-mode">روش تغییر</label>
        <select class="form-select" id="bpu-mode" onchange="_renderBulkPricePreview()">
          <option value="percent"${selectedAllZero ? '' : ' selected'}>درصدی (٪ افزایش یا کاهش)</option>
          <option value="fixed"${selectedAllZero ? ' selected' : ''}>مبلغ ثابت (${escapeHtml(cur)})</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="bpu-value">مقدار تغییر (منفی برای کاهش)</label>
        <input class="form-input" id="bpu-value" type="text" inputmode="text" data-num step="any" placeholder="مثلاً 15 یا -10" oninput="_renderBulkPricePreview()">
      </div>
      <div class="form-group">
        <label class="form-label" for="bpu-round">رُند کردن قیمت جدید</label>
        <select class="form-select" id="bpu-round" onchange="_renderBulkPricePreview()">
          <option value="0">بدون گرد کردن</option>
          <option value="10000" selected>نزدیک‌ترین ۱۰,۰۰۰ ${escapeHtml(cur)}</option>
          <option value="50000">نزدیک‌ترین ۵۰,۰۰۰ ${escapeHtml(cur)}</option>
          <option value="100000">نزدیک‌ترین ۱۰۰,۰۰۰ ${escapeHtml(cur)}</option>
          <option value="500000">نزدیک‌ترین ۵۰۰,۰۰۰ ${escapeHtml(cur)}</option>
          <option value="1000000">نزدیک‌ترین ۱,۰۰۰,۰۰۰ ${escapeHtml(cur)}</option>
        </select>
      </div>
    </div>
    <div class="bpu-presets">
      <span>میانبر سریع:</span>
      ${[5, 10, 15, 20, 30, -10].map(p => `<button type="button" class="btn btn-ghost btn-sm" onclick="_setBulkPricePreset(${p})">${p > 0 ? '+' : ''}${fa(p)}٪</button>`).join('')}
    </div>
    <div id="bpu-summary" class="rpi-summary" style="margin:8px 0"></div>
    <div id="bpu-preview"></div>
  `, [
    { label: 'اعمال قیمت‌های جدید', cls: 'btn-primary', action: 'applyBulkPriceUpdate()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ], { fullPage: true });
  _renderBulkPricePreview();
}

async function applyBulkPriceUpdate() {
  const target = document.getElementById('bpu-target')?.value || 'price';
  const isPartner = target === 'partner' || target === 'partner_from_retail';
  const custom = target.startsWith('tier_');
  const tier = custom ? customPriceTiers().find(t => t.id === target) : null;
  if (custom && !tier) return showToast('این تیپ دیگر وجود ندارد', 'error');
  const title = tier ? 'قیمت ' + tier.name : isPartner ? 'قیمت همکاری' : 'قیمت';
  const rows = _bulkPriceMatchedItems().filter(r => r.changed && !_bulkPriceUnchecked.has(String(r.pt.id)));
  if (!rows.length) {
    showToast('موردی برای تغییر قیمت انتخاب نشده است', 'error');
    return;
  }
  if (!await tpConfirm(`${title} ${fa(rows.length)} کالا/خدمت به‌روزرسانی شود؟`)) return;
  _recordCatalogBulkUndo('تغییر گروهی ' + title, rows.map(r => r.pt.id));
  const res = await window.api.packageTypes.addMany({
    updateExisting: true,
    addNew: false,
    updateFields: custom ? { tier_prices: true } : isPartner ? { partner_price: true } : { price: true },
    price_source: 'تغییر گروهی',
    items: rows.map(r => ({
      label: r.pt.label,
      ...(custom ? { tier_prices: { [target]: r.nextPrice } } :
        isPartner ? { partner_price: r.nextPrice } : { price: r.nextPrice, allowZeroPrice: true }),
    })),
  });
  if (!(res?.updated > 0)) window._tpCatalogPriceUndo = null;
  try { await _syncToServer(); } catch (e) {}
  PKG_TYPES = await window.api.packageTypes.getAll();
  closeModal();
  showToast(`${title} ${fa(res?.updated || rows.length)} مورد به‌روزرسانی شد ✓`, 'success');
  if (currentPage === 'suppliers' && typeof _suppliersTab !== 'undefined' && _suppliersTab === 'catalog' && typeof renderSuppliers === 'function') {
    await renderSuppliers(typeof currentSuppliersSearch === 'function' ? currentSuppliersSearch() : '');
  }
}

// ── تاریخچه تغییر قیمت هر قلم (مورد ۲) ───────────────────────────────────────
async function openServicePriceHistory(id) {
  PKG_TYPES = await window.api.packageTypes.getAll();
  const pt = (PKG_TYPES || []).find(x => String(x.id) === String(id));
  if (!pt) { showToast('قلم پیدا نشد', 'error'); return; }
  const history = Array.isArray(pt.price_history) ? pt.price_history : [];
  const cur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const curPrice = _pkgTypePrice(pt.price);
  const rowsHtml = history.length ? history.map(h => {
    const from = Math.max(0, Math.round(Number(h.from) || 0));
    const to = Math.max(0, Math.round(Number(h.to) || 0));
    const diff = to - from;
    const pct = from > 0 ? Math.round((diff / from) * 100) : null;
    const badge = pct != null
      ? `<span class="bpu-pct ${diff > 0 ? 'is-up' : 'is-down'}">${diff > 0 ? '+' : ''}${fa(pct)}٪</span>`
      : '';
    return `<div class="svc-ph-row">
      <div class="svc-ph-date">${escapeHtml(DateService.disp(h.date) || h.date || '—')}</div>
      <div class="svc-ph-prices">
        <span class="bpu-old">${from ? fmt(from) : '۰'}</span> ← <strong>${fmt(to)} ${escapeHtml(cur)}</strong> ${badge}
      </div>
      <span class="svc-ph-src">${escapeHtml(h.source || 'تکی')}</span>
    </div>`;
  }).join('') : '<div class="empty" style="padding:20px">هنوز تغییر قیمتی برای این مورد ثبت نشده است.</div>';

  openModal(`🕒 تاریخچه قیمت: ${pt.label}`, `
    <div class="svc-ph-head">
      <span>قیمت فعلی:</span>
      <strong>${curPrice ? `${fmt(curPrice)} ${escapeHtml(cur)}` : 'تعیین‌نشده'}</strong>
    </div>
    <div class="svc-ph-list">${rowsHtml}</div>
  `, [
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

// ── لیست قیمت قابل ارسال برای مشتری (مورد ۳ — کاملاً بدون قیمت خرید و سود) ────
let _priceListShareState = { branding: {}, logo: '', unchecked: new Set() };

function _priceListUnitText(pt) {
  if (pt.unit === 'kg') return 'هر کیلو';
  if (pt.unit === 'count') return 'هر عدد';
  return pt.unit_label ? `هر ${pt.unit_label}` : '';
}

function _buildCustomerPriceListText(items, opts = {}) {
  const cur = opts.currency || 'تومان';
  const lines = [];
  if (opts.title) lines.push(`📋 ${opts.title}`);
  if (opts.date) lines.push(`📅 تاریخ: ${opts.date}`);
  if (opts.tagline) lines.push(opts.tagline);
  lines.push('');

  const showSku = !!opts.showSku;
  const showKind = !!opts.showKind;
  const tier = opts.tier || 'retail';
  const priceOf = pt => typeof _pkgTypeEffectivePrice === 'function' ? _pkgTypeEffectivePrice(pt, tier) : _pkgTypePrice(pt.price);
  const fmtRow = pt => {
    const unit = _priceListUnitText(pt);
    const kind = showKind && typeof _pkgTypeItemKindLabel === 'function' ? _pkgTypeItemKindLabel(pt.item_kind) : '';
    const sku = showSku && pt.sku ? ` [${pt.sku}]` : '';
    const extra = [kind, unit].filter(Boolean).join(' · ');
    return `• ${pt.label}${sku}: ${fmt(priceOf(pt))} ${cur}${extra ? ` (${extra})` : ''}`;
  };

  const hasCats = items.some(pt => String(pt?.category || '').trim());
  if (hasCats) {
    const groups = new Map();
    for (const pt of items) {
      const cat = String(pt?.category || '').trim() || 'سایر';
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(pt);
    }
    for (const [cat, list] of groups.entries()) {
      lines.push(`📁 ${cat}:`);
      list.forEach(pt => lines.push(fmtRow(pt)));
      lines.push('');
    }
  } else {
    const services = items.filter(pt => (typeof _pkgTypeItemKind === 'function' ? _pkgTypeItemKind(pt.item_kind) : '') === 'service');
    const products = items.filter(pt => (typeof _pkgTypeItemKind === 'function' ? _pkgTypeItemKind(pt.item_kind) : '') === 'product');
    const others = items.filter(pt => !services.includes(pt) && !products.includes(pt));

    if (services.length && (products.length || others.length)) {
      lines.push('✨ خدمات:');
      services.forEach(pt => lines.push(fmtRow(pt)));
      lines.push('');
    } else {
      services.forEach(pt => lines.push(fmtRow(pt)));
    }
    if (products.length && (services.length || others.length)) {
      lines.push('📦 کالاها و محصولات:');
      products.forEach(pt => lines.push(fmtRow(pt)));
      lines.push('');
    } else {
      products.forEach(pt => lines.push(fmtRow(pt)));
    }
    others.forEach(pt => lines.push(fmtRow(pt)));
  }

  if (opts.footer) { lines.push(''); lines.push(opts.footer); }
  const contact = [opts.phone ? `📞 ${opts.phone}` : '', opts.website ? `🌐 ${opts.website}` : '', opts.address ? `📍 ${opts.address}` : ''].filter(Boolean);
  if (contact.length) { lines.push(''); lines.push(contact.join('  |  ')); }
  return lines.join('\n').trim();
}

function _buildCustomerPriceListHtml(items, opts = {}) {
  const e = escapeHtml;
  const cur = opts.currency || 'تومان';
  const showSku = !!opts.showSku;
  const showKind = !!opts.showKind;
  const tier = opts.tier || 'retail';
  const priceOf = pt => typeof _pkgTypeEffectivePrice === 'function' ? _pkgTypeEffectivePrice(pt, tier) : _pkgTypePrice(pt.price);
  const logo = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(opts.logo || '') ? opts.logo : '';
  const hasCats = items.some(pt => String(pt?.category || '').trim());
  const colSpan = showKind ? 5 : 4;
  let rowIdx = 0;
  const renderRow = (pt) => {
    rowIdx++;
    const unit = _priceListUnitText(pt) || '—';
    const kind = showKind && typeof _pkgTypeItemKindLabel === 'function' ? (_pkgTypeItemKindLabel(pt.item_kind) || '—') : '';
    const thumb = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(pt?.image || '')
      ? `<img src="${pt.image}" alt="" style="width:26px;height:26px;border-radius:6px;object-fit:cover;vertical-align:middle;margin-inline-end:8px">`
      : '';
    return `<tr>
      <td class="num">${fa(rowIdx)}</td>
      <td class="name">${thumb}${e(pt.label)}${showSku && pt.sku ? ` <span class="sku">(${e(pt.sku)})</span>` : ''}</td>
      ${showKind ? `<td class="kind">${e(kind)}</td>` : ''}
      <td class="unit">${e(unit)}</td>
      <td class="price"><strong>${e(fmt(priceOf(pt)))}</strong> ${e(cur)}</td>
    </tr>`;
  };
  let rows = '';
  if (hasCats) {
    const groups = new Map();
    for (const pt of items) {
      const cat = String(pt?.category || '').trim() || 'سایر';
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(pt);
    }
    for (const [cat, list] of groups.entries()) {
      rows += `<tr style="background:#eef2ff"><td colspan="${colSpan}" style="font-weight:700;color:#312e81;padding:7px 10px">📁 ${e(cat)}</td></tr>`;
      rows += list.map(renderRow).join('');
    }
  } else {
    rows = items.map(renderRow).join('');
  }
  const contact = [
    opts.phone ? `تلفن: <bdi dir="ltr">${e(opts.phone)}</bdi>` : '',
    opts.website ? `وب‌سایت: <bdi dir="ltr">${e(opts.website)}</bdi>` : '',
    opts.address ? `آدرس: ${e(opts.address)}` : '',
  ].filter(Boolean).join(' · ');

  return `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${e(opts.title || 'لیست قیمت')}</title>
  <style>
    @page{size:A4;margin:14mm}
    body{font-family:Vazirmatn,Tahoma,sans-serif;color:#18181b;margin:0;padding:18px;background:#fff;line-height:1.7}
    header{display:flex;align-items:center;justify-content:space-between;gap:14px;padding-bottom:12px;border-bottom:2px solid #4f46e5;margin-bottom:14px}
    .brand{display:flex;align-items:center;gap:12px}
    .brand img{width:56px;height:56px;object-fit:contain;border-radius:8px}
    h1{margin:0;font-size:19px;color:#1e1b4b}
    .sub{font-size:12px;color:#52525b;margin-top:2px}
    .date{font-size:12px;color:#52525b;white-space:nowrap}
    table{width:100%;border-collapse:collapse;font-size:13px}
    th,td{padding:8px 10px;border-bottom:1px solid #e4e4e7;text-align:right}
    th{background:#f4f4f5;color:#27272a;font-weight:700}
    tr:nth-child(even) td{background:#fafafa}
    td.num{width:40px;color:#71717a}
    td.price{white-space:nowrap;font-size:13.5px}
    .sku{font-size:11px;color:#71717a}
    .photo-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:8px}
    .photo-card{border:1px solid #e4e4e7;border-radius:10px;overflow:hidden;background:#fff;break-inside:avoid;display:flex;flex-direction:column}
    .photo-box{height:135px;background:#f4f4f5;display:flex;align-items:center;justify-content:center;overflow:hidden}
    .photo-box img{width:100%;height:100%;object-fit:contain;background:#fff}
    .photo-empty{font-size:28px;color:#a1a1aa}
    .photo-body{padding:8px 10px;display:flex;flex-direction:column;gap:4px;flex:1}
    .photo-title{font-size:12.5px;font-weight:700;color:#18181b;line-height:1.45}
    .photo-meta{font-size:11px;color:#71717a}
    .photo-price{margin-top:auto;padding-top:6px;border-top:1px dashed #e4e4e7;font-size:13.5px;font-weight:800;color:#4338ca}
    footer{margin-top:16px;padding-top:10px;border-top:1px dashed #d4d4d8;font-size:12px;color:#52525b}
    .contact{margin-top:4px;font-size:11.5px;color:#3f3f46}
    @media print{.photo-grid{gap:10px}}
  </style></head><body>
    <header>
      <div class="brand">
        ${logo ? `<img src="${logo}" alt="">` : ''}
        <div>
          <h1>${e(opts.title || 'لیست قیمت')}</h1>
          ${opts.tagline ? `<div class="sub">${e(opts.tagline)}</div>` : ''}
        </div>
      </div>
      ${opts.date ? `<div class="date">تاریخ: ${e(opts.date)}</div>` : ''}
    </header>
    ${opts.showPhotos ? `<div class="photo-grid">${items.map(pt => {
      const p = priceOf(pt);
      const rawImg = String(pt.image || '').trim();
      const safeImg = /^(data:image\/(png|jpeg|jpg|webp|gif);base64,|\/api\/uploads\/|https?:\/\/)/i.test(rawImg) ? rawImg : '';
      const unitTxt = typeof _pkgTypeUnitLabel === 'function' ? _pkgTypeUnitLabel(pt) : 'عدد';
      const metaParts = [opts.showSku && pt.sku ? `کد ${pt.sku}` : '', unitTxt].filter(Boolean).join(' · ');
      return `<div class="photo-card">
        <div class="photo-box">${safeImg ? `<img src="${safeImg.replace(/"/g, '&quot;')}" alt="">` : '<span class="photo-empty">📦</span>'}</div>
        <div class="photo-body">
          <div class="photo-title">${e(pt.label)}</div>
          ${metaParts ? `<div class="photo-meta">${e(metaParts)}</div>` : ''}
          <div class="photo-price">${fmt(p)} ${e(cur)}</div>
        </div>
      </div>`;
    }).join('')}</div>` : `<table>
      <thead><tr><th>#</th><th>شرح کالا / خدمت</th>${showKind ? '<th>نوع</th>' : ''}<th>واحد</th><th>قیمت</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`}
    <footer>
      ${opts.footer ? `<div>${e(opts.footer)}</div>` : ''}
      ${contact ? `<div class="contact">${contact}</div>` : ''}
    </footer>
  </body></html>`;
}

// in: پیگیری روشن و موجودی بیشتر از صفر؛ out: پیگیری روشن و ناموجود؛ unknown: خدمت یا کالای بدون پیگیری موجودی.
function _priceListStockState(pt) {
  return pt?.track_stock !== true ? 'unknown' : Number(pt.stock_qty || 0) > 0 ? 'in' : 'out';
}

function _priceListSelectedItems() {
  const scope = document.getElementById('pls-scope')?.value || 'priced';
  const tier = document.getElementById('pls-tier')?.value || 'retail';
  const cat = document.getElementById('pls-category')?.value || '';
  const inStockOnly = !!document.getElementById('pls-in-stock-only')?.checked;
  const priceOf = pt => typeof _pkgTypeEffectivePrice === 'function' ? _pkgTypeEffectivePrice(pt, tier) : _pkgTypePrice(pt.price);
  const withUntracked = !!document.getElementById('pls-with-untracked')?.checked;
  let hidden = 0;
  const rows = (PKG_TYPES || []).filter(pt => {
    if (scope === 'selected') {
      if (!(_priceListShareState.onlyIds && _priceListShareState.onlyIds.has(String(pt.id)) && priceOf(pt) > 0)) return false;
    } else {
      const p = priceOf(pt);
      if (!(p > 0)) return false;
      const kind = typeof _pkgTypeItemKind === 'function' ? _pkgTypeItemKind(pt.item_kind) : '';
      if (scope === 'service' && kind !== 'service') return false;
      if (scope === 'product' && kind !== 'product') return false;
    }
    if (cat && String(pt.category || '').trim() !== cat) return false;
    if (inStockOnly) {
      const stock = _priceListStockState(pt);
      if (stock === 'unknown') { if (!withUntracked) { hidden++; return false; } }
      else if (stock !== 'in') return false;
    }
    return true;
  });
  _priceListShareState.untrackedHidden = hidden;
  return rows;
}

function _priceListCurrentOpts() {
  const b = _priceListShareState.branding || {};
  const today = typeof _todayJalaliStr === 'function' ? DateService.disp(_todayJalaliStr()) : '';
  const tier = document.getElementById('pls-tier')?.value || 'retail';
  return {
    title: document.getElementById('pls-title')?.value?.trim() || (tier === 'partner' ? 'لیست قیمت همکاری' : 'لیست قیمت'),
    tagline: b.tagline || '',
    phone: b.phone || '',
    website: b.website || '',
    address: b.address || '',
    footer: document.getElementById('pls-footer')?.value?.trim() || '',
    logo: _priceListShareState.logo || '',
    date: today,
    currency: typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان',
    showSku: !!document.getElementById('pls-show-sku')?.checked,
    showKind: !!document.getElementById('pls-show-kind')?.checked,
    showPhotos: !!document.getElementById('pls-show-photos')?.checked,
    tier,
  };
}

function _onPriceListTierChange() {
  const tier = document.getElementById('pls-tier')?.value || 'retail';
  const titleEl = document.getElementById('pls-title');
  if (titleEl && _priceListShareState) {
    const state = _priceListShareState;
    const custom = typeof customPriceTiers === 'function' ? customPriceTiers().find(t => t.id === tier) : null;
    const next = custom ? 'لیست قیمت ' + custom.name : tier === 'partner' ? state.partnerTitle : state.retailTitle;
    if (!titleEl.value.trim() || titleEl.value.trim() === (state.autoTitle || state.retailTitle)) titleEl.value = next;
    state.autoTitle = next;
  }
  _renderPriceListSharePreview();
}

function _togglePriceListRow(id, checked) {
  const key = String(id);
  if (checked) _priceListShareState.unchecked.delete(key);
  else _priceListShareState.unchecked.add(key);
  _renderPriceListSharePreview();
}

function _renderPriceListSharePreview() {
  const listBox = document.getElementById('pls-items');
  const countEl = document.getElementById('pls-count');
  const textBox = document.getElementById('pls-text-preview');
  const all = _priceListSelectedItems();
  const chosen = all.filter(pt => !_priceListShareState.unchecked.has(String(pt.id)));
  const untracked = _priceListShareState.untrackedHidden || 0;
  const untrackedBox = document.getElementById('pls-untracked-box');
  if (untrackedBox) untrackedBox.hidden = !document.getElementById('pls-in-stock-only')?.checked;
  if (countEl) countEl.textContent = `${fa(chosen.length)} مورد انتخاب شده (قیمت خرید و سود نمایش داده نمی‌شود)${untracked ? ` · ${fa(untracked)} مورد بدون پیگیری موجودی کنار گذاشته شد` : ''}`;
  if (listBox) {
    const cur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
    const tier = document.getElementById('pls-tier')?.value || 'retail';
    const priceOf = pt => typeof _pkgTypeEffectivePrice === 'function' ? _pkgTypeEffectivePrice(pt, tier) : _pkgTypePrice(pt.price);
    listBox.innerHTML = all.length ? all.map(pt => {
      const checked = !_priceListShareState.unchecked.has(String(pt.id));
      return `<label class="pls-row">
        <input type="checkbox" ${checked ? 'checked' : ''} onchange="_togglePriceListRow(${pt.id}, this.checked)">
        <span class="pls-name">${escapeHtml(pt.label)}${pt.sku ? ` <small>(${escapeHtml(pt.sku)})</small>` : ''}</span>
        <strong class="pls-price">${fmt(priceOf(pt))} ${escapeHtml(cur)}</strong>
      </label>`;
    }).join('') : '<div class="empty" style="padding:14px">قلم دارای قیمتی در این دسته نیست.</div>';
  }
  if (textBox) {
    textBox.value = chosen.length ? _buildCustomerPriceListText(chosen, _priceListCurrentOpts()) : '';
  }
}

async function openPriceListShareModal(selectedIds) {
  PKG_TYPES = await window.api.packageTypes.getAll();
  const idArr = Array.isArray(selectedIds) ? selectedIds : (selectedIds instanceof Set ? [...selectedIds] : []);
  const onlyIds = idArr.length ? new Set(idArr.map(String)) : null;
  let branding = {};
  let logo = '';
  if (_moduleEnabled('invoices') && !_teamAccessSession() && typeof _requestInvoiceAction === 'function') {
    try {
      const res = await _requestInvoiceAction('branding', {});
      branding = res?.branding || {};
      logo = res?.logo || '';
    } catch (e) {}
  }
  const bizName = branding.name || META?.appTitle || '';
  const defaultTitle = bizName ? `لیست قیمت ${bizName}` : 'لیست قیمت خدمات و محصولات';
  const partnerTitle = bizName ? `لیست قیمت همکاری ${bizName}` : 'لیست قیمت همکاری خدمات و محصولات';
  _priceListShareState = { branding, logo, unchecked: new Set(), onlyIds, retailTitle: defaultTitle, partnerTitle };
  const defaultFooter = branding.footer || 'جهت سفارش و مشاوره با ما در تماس باشید.';

  const categories = [...new Set((PKG_TYPES || []).map(pt => String(pt?.category || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fa'));
  const hasAnyPhoto = (PKG_TYPES || []).some(pt => !!String(pt?.image || '').trim());

  openModal('📋 اشتراک لیست قیمت و کاتالوگ عکس‌دار', `
    <p class="tp-desc" style="font-size:12px;color:var(--text2);line-height:1.75;margin-bottom:10px">
      فقط نام، عکس و قیمت فروش اقلام انتخاب‌شده نمایش داده می‌شود — <strong>قیمت خرید، قیمت جایگزینی، نام تأمین‌کننده و حاشیه سود هرگز در این لیست نمی‌آید.</strong>
    </p>
    <div class="form-grid">
      <div class="form-group">
        <label class="form-label" for="pls-tier">نرخ قیمت</label>
        <select class="form-select" id="pls-tier" onchange="_onPriceListTierChange()">
          <option value="retail">قیمت عادی (مشتریان)</option>
          <option value="partner">قیمت همکاری (عمده)</option>
          ${typeof priceTierOptions === 'function' ? priceTierOptions() : ''}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="pls-scope">اقلام داخل لیست</label>
        <select class="form-select" id="pls-scope" onchange="_renderPriceListSharePreview()">
          ${onlyIds ? `<option value="selected" selected>موارد انتخاب‌شده (${fa(onlyIds.size)} مورد)</option>` : ''}
          <option value="priced">همه اقلام دارای قیمت</option>
          <option value="service">فقط خدمات (✨)</option>
          <option value="product">فقط کالاها (📦)</option>
        </select>
      </div>
      ${categories.length ? `<div class="form-group invoice-brand-full">
        <label class="form-label" for="pls-category">فیلتر دسته کالا</label>
        <select class="form-select" id="pls-category" onchange="_renderPriceListSharePreview()">
          <option value="">همه دسته‌ها (${fa(categories.length)})</option>
          ${categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
        </select>
      </div>` : ''}
      <div class="form-group invoice-brand-full">
        <label class="form-label" for="pls-title">عنوان لیست قیمت / کاتالوگ</label>
        <input class="form-input" id="pls-title" value="${escapeHtml(defaultTitle)}" oninput="_renderPriceListSharePreview()">
      </div>
      <div class="form-group invoice-brand-full">
        <label class="form-label" for="pls-footer">یادداشت پایین لیست (اختیاری)</label>
        <input class="form-input" id="pls-footer" value="${escapeHtml(defaultFooter)}" oninput="_renderPriceListSharePreview()">
      </div>
    </div>
    <div class="svc-upd-fields" style="margin-bottom:10px">
      <label class="svc-upd-chip"><input type="checkbox" id="pls-show-photos" ${hasAnyPhoto ? 'checked' : ''} onchange="_renderPriceListSharePreview()"><span>🖼 کاتالوگ عکس‌دار (PDF)</span></label>
      <label class="svc-upd-chip"><input type="checkbox" id="pls-in-stock-only" onchange="_renderPriceListSharePreview()"><span>📦 فقط کالاهای موجود</span></label>
      <label class="svc-upd-chip" id="pls-untracked-box" hidden title="موجودی این موردها در برنامه شمرده نمی‌شود و معلوم نیست"><input type="checkbox" id="pls-with-untracked" onchange="_renderPriceListSharePreview()"><span>موارد بدون پیگیری موجودی هم بیاید</span></label>
      <label class="svc-upd-chip"><input type="checkbox" id="pls-show-kind" checked onchange="_renderPriceListSharePreview()"><span>نمایش نوع (خدمت/کالا)</span></label>
      <label class="svc-upd-chip"><input type="checkbox" id="pls-show-sku" onchange="_renderPriceListSharePreview()"><span>نمایش کد کالا</span></label>
    </div>
    <div id="pls-count" class="rpi-summary" style="margin-bottom:8px"></div>
    <div id="pls-items" class="pls-list"></div>
    <div class="form-group" style="margin-top:10px">
      <label class="form-label" for="pls-text-preview">پیش‌نمایش متن آماده (واتساپ / تلگرام)</label>
      <textarea class="form-input" id="pls-text-preview" rows="5" readonly style="font-size:12px;line-height:1.8"></textarea>
    </div>
  `, [
    { label: '📋 کپی متن آماده', cls: 'btn-primary', action: 'copyCustomerPriceList()' },
    { label: '🖨 چاپ / PDF', cls: 'btn-ghost', action: 'printCustomerPriceList()' },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ], { fullPage: true });
  _renderPriceListSharePreview();
}

async function copyCustomerPriceList() {
  const chosen = _priceListSelectedItems().filter(pt => !_priceListShareState.unchecked.has(String(pt.id)));
  if (!chosen.length) { showToast('هیچ قلمی انتخاب نشده است', 'error'); return; }
  const text = _buildCustomerPriceListText(chosen, _priceListCurrentOpts());
  try {
    await navigator.clipboard.writeText(text);
    showToast('متن لیست قیمت کپی شد ✓ آماده ارسال در واتساپ/تلگرام', 'success');
  } catch (e) {
    showToast('کپی خودکار انجام نشد؛ متن را از کادر پیش‌نمایش انتخاب و کپی کنید', 'error');
  }
}

function printCustomerPriceList() {
  const chosen = _priceListSelectedItems().filter(pt => !_priceListShareState.unchecked.has(String(pt.id)));
  if (!chosen.length) { showToast('هیچ قلمی انتخاب نشده است', 'error'); return; }
  const html = _buildCustomerPriceListHtml(chosen, _priceListCurrentOpts());
  const popup = window.open('', '_blank', 'width=900,height=760');
  if (!popup) { showToast('مرورگر پنجره چاپ را مسدود کرد', 'error'); return; }
  popup.opener = null;
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  setTimeout(() => { if (!popup.closed) popup.print(); }, 300);
}

function _filterServiceCatalog(q) {
  const key = String(q || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const kind = window._svcCatKindFilter || 'all';
  let shown = 0;
  document.querySelectorAll('.service-price-list .service-price-row').forEach(row => {
    const name = String(row.querySelector('.service-price-name')?.value || '').toLowerCase();
    const rowKind = row.dataset.serviceKind || 'service';
    const on = (!key || name.includes(key)) && (kind === 'all' || rowKind === kind);
    row.style.display = on ? '' : 'none';
    if (on) shown++;
  });
  const empty = document.getElementById('svc-cat-filter-empty');
  if (empty) empty.style.display = shown ? 'none' : '';
}


async function openGeneralPaymentModal(chequeOnly = false, prefill = null) {
  try { await _ensureBusinessPartLoaded('students'); } catch (e) {}
  const financeStudents = _studentsForFinance();
  if (!financeStudents.length) { showToast(`ابتدا ${_entityWord()} اضافه کنید`, 'error'); return; }
  const fromSale = !!prefill?.from_sale;
  const defaultAccountId = typeof _pickDefaultFinancialAccountId === 'function' ? _pickDefaultFinancialAccountId(chequeOnly ? 'چک' : 'کارت‌به‌کارت', prefill?.currency || (typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان')) : '';
  const saleBreakdownHtml = fromSale && Number(prefill?.sale_total) > 0
    ? `<div class="form-group full cheque-sale-breakdown">
        <span>کل فروش: <strong>${_moneyLabel(prefill.sale_total, prefill.currency)}</strong></span>
        ${Number(prefill.cash_paid) > 0 ? `<span class="is-cash">پرداخت نقدی ثبت‌شده: <strong>${_moneyLabel(prefill.cash_paid, prefill.currency)}</strong></span>` : ''}
        <span class="is-left">مانده برای چک: <strong>${_moneyLabel(prefill.amount || 0, prefill.currency)}</strong></span>
      </div>` : '';
  const prefillNote = fromSale
    ? 'فروش ثبت شد و این چک به همان فروش وصل می‌شود. شناسه صیادی و سررسید را وارد کن (یا با عکس چک / ویس پر کن).'
    : prefill && !prefill.student_id ? 'فرم از روی چک پر شد و هنوز ثبت نشده است. طرف حساب، مبلغ و سررسید را بررسی کن.' : '';
  const photoShortcut = !chequeOnly
    ? `<details class="tp-receipt-photo-menu" id="gp-receipt-photo-menu" hidden>
        <summary class="btn btn-ghost btn-sm tp-receipt-photo-btn" id="gp-receipt-photo-btn">📷 از عکس فیش</summary>
        <div class="tp-receipt-photo-drop" role="menu">
          <button type="button" role="menuitem" class="btn btn-ghost btn-sm" onclick="pickReceiptPhotoForModal('gp', true)">📷 گرفتن عکس با دوربین</button>
          <button type="button" role="menuitem" class="btn btn-ghost btn-sm" onclick="pickReceiptPhotoForModal('gp', false)">🖼 انتخاب از گالری / فایل</button>
        </div>
      </details>` : '';
  const smsShortcut = !chequeOnly && (typeof _teamCan !== 'function' || _teamCan('payments') || _teamCan('dashboard'))
    ? `<button type="button" class="btn btn-ghost btn-sm tp-receipt-sms-btn" onclick="openBankSms()">📩 از پیامک بانک</button>` : '';
  const quickShortcuts = (photoShortcut || smsShortcut)
    ? `<span class="tp-receipt-quick-btns">${photoShortcut}${smsShortcut}</span>` : '';
  const methodChipsHtml = typeof _receiptMethodChipsHtml === 'function'
    ? _receiptMethodChipsHtml('gp', { chequeOnly, includeCheque: true })
    : `<select class="form-select" id="gp-cheque-mode" onchange="toggleChequeFields('gp')" ${chequeOnly ? 'disabled' : ''}><option value="other">سایر روش‌ها</option><option value="cheque" ${chequeOnly ? 'selected' : ''}>چک صیادی</option></select><input class="form-input" aria-label="شرح روش دریافت" id="gp-method">`;
  openModal(chequeOnly ? 'چک دریافتی' : 'دریافت جدید', `
    <div class="form-grid">
      ${saleBreakdownHtml}
      ${prefillNote ? `<p class="form-group full tp-field-hint cheque-prefill-note">${prefillNote}</p>` : ''}
      <div class="form-group full np-student-picker" id="gp-student-picker">
        <div class="tp-label-row"><label class="form-label" for="gp-student-search">${_entityWord()} *</label>${quickShortcuts}</div>
        <input type="hidden" id="gp-student" value="">
        <div class="np-stu-input-wrap">
          <input class="form-input" id="gp-student-search" autocomplete="off" placeholder="جست‌وجوی نام، تلفن یا نام مجموعه..." onclick="_gpRenderStudentResults(this.value)" oninput="_gpOnStudentSearchInput(this.value)">
          <button type="button" class="np-stu-clear" id="gp-student-clear" hidden aria-label="پاک کردن انتخاب" onclick="_gpClearStudent()">×</button>
        </div>
        <div class="np-stu-results" id="gp-student-results" hidden></div>
      </div>
      <div class="form-group full" id="gp-pkg-info" style="margin-bottom:-4px" hidden></div>
      <div class="form-group full">
        <label class="form-label" for="gp-pkg">بابت کدام فروش / مانده؟</label>
        <select class="form-select" id="gp-pkg" onchange="onReceiptSaleChange('gp')"></select>
        ${_receiptSaleFillBtnHtml('gp')}
      </div>
      ${quickNewPackageFieldsHtml('gp')}
      <div class="form-group full">
        <label class="form-label" for="gp-amount" id="gp-amount-label">مبلغ دریافتی الان *</label>
        <div class="tp-amount-currency">
          <input class="form-input amount-input" id="gp-amount" inputmode="decimal" placeholder="۰" value="${prefill?.amount ? fmt(prefill.amount) : ''}" oninput="_updateReceiptAmountPreview('gp')">
          <select class="form-select tp-currency-compact" id="gp-currency" aria-label="واحد پول" onchange="_onReceiptCurrencyChange('gp')">${currencyOptions(prefill?.currency || undefined)}</select>
          <button type="button" class="btn btn-ghost btn-sm gp-full-pay-btn" id="gp-full-pay-btn" hidden onclick="fillReceiptFullBalance('gp')">تسویه کامل</button>
        </div>
        <span class="tp-money-words" id="gp-amount-words" hidden></span>
        <span class="tp-after-balance" id="gp-after-balance" hidden></span>
      </div>
      <div class="form-group full"${chequeOnly ? ' hidden' : ''}>
        <label class="form-label">روش دریافت</label>
        ${methodChipsHtml}
      </div>
      ${chequeFieldsHtml('gp', prefill?.cheque || null, false)}
      ${canWriteChequeSuppliers() ? `<div class="form-group full cheque-direct-handoff" id="gp-handoff" hidden>
        <label class="cheque-direct-handoff-toggle">
          <input type="checkbox" id="gp-handoff-enabled" onchange="updateGeneralPaymentHandoffFields()">
          واگذاری مستقیم این چک به تأمین‌کننده
        </label>
        <div class="form-grid" id="gp-handoff-fields" hidden>
          <div class="form-group">
            <label class="form-label" for="gp-handoff-supplier">تأمین‌کننده *</label>
            <select class="form-select" id="gp-handoff-supplier">
              <option value="">انتخاب تأمین‌کننده</option>
              ${_suppliersForFinance().map(row => `<option value="${Number(row.id)}">${escapeHtml([row.name, row.lname].filter(Boolean).join(' '))}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="gp-handoff-route">مسیر واگذاری</label>
            <select class="form-select" id="gp-handoff-route">
              <option value="direct">ثبت مستقیم مشتری به نام تأمین‌کننده</option>
              <option value="transfer">انتقال چک ثبت‌شده به نام ما</option>
            </select>
          </div>
        </div>
      </div>` : ''}
      ${chequeOnly ? '<details class="form-group full cheque-details"><summary>تاریخ ثبت، حساب و یادداشت داخلی</summary><div class="form-grid">' : ''}
      <div class="form-group">
        <label class="form-label" for="gp-date" id="gp-date-label">تاریخ (شمسی) *</label>
        <input class="form-input jdate" id="gp-date" placeholder="انتخاب تاریخ" value="${escapeHtml(prefill?.date || formatJalali(...todayJalali()))}">
      </div>
      <div class="form-group">
        <label class="form-label" for="gp-account">واریز به حساب</label>
        <select class="form-select" id="gp-account" onchange="_onReceiptAccountManualChange('gp')">${financialAccountOptionsHtml(defaultAccountId)}</select>
        <span class="tp-field-warn" id="gp-account-warn" hidden></span>
        ${_receiptChequeHintHtml('gp')}
      </div>
      ${chequeOnly ? `<div class="form-group full">
        <label class="form-label">یادداشت داخلی</label>
        <input class="form-input" id="gp-note" placeholder="مثلاً: دریافت نقدی امروز" value="${escapeHtml(prefill?.note || '')}">
      </div></div></details>` : `<details class="form-group full stu-more-box" ${prefill?.note ? 'open' : ''}>
        <summary class="stu-more-summary">یادداشت داخلی (اختیاری)</summary>
        <div style="margin-top:8px">
          <input class="form-input" id="gp-note" placeholder="فقط برای خودتان — در رسید مشتری نمی‌رود" value="${escapeHtml(prefill?.note || '')}">
        </div>
      </details>`}
      ${_receiptMessageToggleHtml('gp')}
    </div>
  `, [
    { label: chequeOnly ? 'ثبت چک' : 'ثبت دریافت', cls: 'btn-primary gp-submit-btn', action: 'saveGeneralPayment()' },
    { label: 'انصراف', cls: 'btn-ghost gp-cancel-btn', action: 'closeModal()' },
  ]);
  document.getElementById('gp-cheque-status')?.addEventListener('change', updateGeneralPaymentHandoffFields);
  toggleChequeFields('gp');
  window._gpSaleFlow = fromSale ? prefill : null;
  // بدون پیش‌پر، هیچ‌کس انتخاب نمی‌شود تا دریافت به نام مشتری اشتباه ثبت نشود.
  if (prefill?.student_id) _gpSetStudent(_resolveStudentFinanceSummary(prefill.student_id), prefill.package_id);
  else _gpSetStudent(prefill?.party_name ? chequePrefillParty(financeStudents, prefill.party_name) : null);
  if (!fromSale) _mountReceiptAllocation('gp');
  if (typeof _updateReceiptAmountPreview === 'function') _updateReceiptAmountPreview('gp');
  else if (typeof _syncReceiptAccountWarn === 'function') _syncReceiptAccountWarn('gp');
  initDatePickers();
  const gpOverlay = document.getElementById('modal-overlay');
  if (gpOverlay) {
    gpOverlay.addEventListener('click', ev => {
      const resEl = document.getElementById('gp-student-results');
      if (resEl && !resEl.hidden && !ev.target.closest('#gp-student-picker')) resEl.hidden = true;
    });
  }
  if (!chequeOnly) {
    if (typeof _showReceiptPhotoButton === 'function') void _showReceiptPhotoButton('gp');
    else if (typeof _tpEnsureChunk === 'function') _tpEnsureChunk('app-ai.js').then(() => { if (typeof _showReceiptPhotoButton === 'function') void _showReceiptPhotoButton('gp'); }).catch(() => {});
  }
}

function updateGeneralPaymentHandoffFields() {
  const section = document.getElementById('gp-handoff');
  if (section) {
    const enabled = document.getElementById('gp-handoff-enabled');
    const fields = document.getElementById('gp-handoff-fields');
    section.hidden = !canWriteChequeSuppliers() || document.getElementById('gp-cheque-mode')?.value !== 'cheque' ||
      document.getElementById('gp-cheque-status')?.value !== '0';
    if (fields) fields.hidden = section.hidden || !enabled?.checked;
    const supEl = document.getElementById('gp-handoff-supplier');
    if (supEl) supEl.required = !fields?.hidden;
  }
  if (typeof _updateReceiptAmountPreview === 'function') _updateReceiptAmountPreview('gp');
}


function financeCustomerSearchMatch(customer, query) {
  const normalized = _tpSearchNormalize(query).trim();
  const name = customer.lname === undefined ? customer.name : [customer.name, customer.lname].filter(Boolean).join(' ');
  return [name, customer.phone, customer.organization_name].some(value =>
    _tpSearchNormalize(value).includes(normalized));
}

// انتخاب مشتری در «دریافت جدید»؛ بدهکارترین‌ها اول لیست می‌آیند و مبلغ مانده کنار نامشان دیده می‌شود.
function _gpRenderStudentResults(query) {
  const box = document.getElementById('gp-student-results');
  if (!box) return;
  const curShort = (typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان') === 'تومان' ? 'ت' : _curLabel();
  const matches = _studentsForFinance()
    .filter(customer => financeCustomerSearchMatch(customer, query))
    .map(customer => {
      const summary = typeof _resolveStudentFinanceSummary === 'function' ? _resolveStudentFinanceSummary(customer.id) : null;
      return { customer, bal: Number(summary?.balance || 0) };
    })
    .sort((a, b) => {
      const aDebt = a.bal > 0 ? a.bal : 0;
      const bDebt = b.bal > 0 ? b.bal : 0;
      if (bDebt !== aDebt) return bDebt - aDebt;
      const aName = [a.customer.name, a.customer.lname].filter(Boolean).join(' ');
      const bName = [b.customer.name, b.customer.lname].filter(Boolean).join(' ');
      return aName.localeCompare(bName, 'fa');
    });
  box.innerHTML = matches.slice(0, 15).map(({ customer, bal }) => {
    const name = [customer.name, customer.lname].filter(Boolean).join(' ');
    const phone = customer.phone ? `<span class="np-stu-phone" dir="ltr">${escapeHtml(customer.phone)}</span>` : '';
    const debt = bal > 0 ? `<span class="np-stu-debt">مانده: ${fmt(bal)} ${escapeHtml(curShort)}</span>` : '';
    const archived = customer.archived ? ' <small class="np-stu-phone">بایگانی‌شده (دارای مانده)</small>' : '';
    return `<button type="button" class="np-stu-opt" onclick="_gpSelectStudent(${Number(customer.id)})"><span>${escapeHtml(name)}${archived}</span><span class="np-stu-meta">${debt}${phone}</span></button>`;
  }).join('') + (matches.length ? '' : `<div class="np-stu-empty">${_entityWord()} پیدا نشد</div>`) +
    (matches.length > 15 ? '<div class="np-stu-empty">برای دیدن بقیه، نام یا شماره را کامل‌تر بنویس</div>' : '');
  box.hidden = false;
}

function _gpSetStudent(customer, packageId = null) {
  document.getElementById('gp-student').value = customer ? String(customer.id) : '';
  if (customer) document.getElementById('gp-student-search').value = [customer.name, customer.lname].filter(Boolean).join(' ');
  document.getElementById('gp-student-clear').hidden = !customer;
  updateGeneralPaymentPkgs(packageId);
  document.getElementById('gp-pkg-info').hidden = !customer;
  if (typeof _syncReceiptSendToggle === 'function') _syncReceiptSendToggle('gp', customer ? customer.id : 0);
  if (customer) void _refreshReceiptSales('gp', customer.id);
}

function _gpSelectStudent(id) {
  const customer = _resolveStudentFinanceSummary(id);
  if (!customer) return;
  _gpSetStudent(customer);
  document.getElementById('gp-student-results').hidden = true;
}

function _gpOnStudentSearchInput(query) {
  // نام عوض شد، پس انتخاب قبلی دیگر معتبر نیست.
  if (document.getElementById('gp-student').value) _gpSetStudent(null);
  _gpRenderStudentResults(query);
}

function _gpClearStudent() {
  const search = document.getElementById('gp-student-search');
  search.value = '';
  _gpSetStudent(null);
  search.focus();
  _gpRenderStudentResults('');
}

function updateGeneralPaymentPkgs(packageId = null) {
  const sid = +document.getElementById('gp-student')?.value;
  const s = _resolveStudentFinanceSummary(sid);
  const sel = document.getElementById('gp-pkg');
  // فروشی که مال این مشتری نیست نادیده گرفته می‌شود و «مانده فعلی» انتخاب می‌ماند.
  const linked = packageId != null && (s?.packages || []).some(p => String(p.id) === String(packageId));
  const opts = paymentPackageOptionsHtml(s?.packages || [], { customer: s, ...(linked ? { selectedId: packageId } : {}) });
  sel.innerHTML = opts || '<option value="">— پکیجی ثبت نشده —</option>';
  onReceiptSaleChange('gp');
  const info = document.getElementById('gp-pkg-info');
  document.getElementById('gp-allocation')?.resetAllocations();
  const _pkgLabelCounts = new Map();
  for (const p of uniquePaymentPackageOptions(s?.packages || [])) {
    const lbl = String(p.type_label || '').trim();
    if (lbl) _pkgLabelCounts.set(lbl, (_pkgLabelCounts.get(lbl) || 0) + 1);
  }
  const pkgLabels = [..._pkgLabelCounts.entries()].map(([lbl, cnt]) => cnt > 1 ? `${lbl} (${fa(cnt)})` : lbl).join('، ') || '—';
  const bal = Number(s?.balance || 0);
  const fullBtn = document.getElementById('gp-full-pay-btn');
  if (fullBtn) {
    fullBtn.hidden = !(bal > 0);
    if (bal > 0) fullBtn.textContent = `تسویه کامل (${fmt(bal)})`;
  }
  const fillBtn = bal > 0
    ? `<button type="button" class="btn btn-ghost btn-sm tp-receipt-fill-btn" onclick="fillReceiptFullBalance('gp')">تسویه کامل (${fmt(bal)})</button>`
    : '';
  const balSummary = typeof _receiptBalanceSummaryHtml === 'function' ? _receiptBalanceSummaryHtml(s) : { html: balanceHtml(bal), creditNote: '' };
  if (info) info.innerHTML = `<div class="tp-receipt-bal-bar"><span style="font-size:11.5px;color:var(--text3)">خدمات فعال: ${pkgLabels} — مانده فعلی: ${balSummary.html}</span>${fillBtn}</div>${balSummary.creditNote}`;
  if (typeof _updateReceiptAmountPreview === 'function') _updateReceiptAmountPreview('gp');
}


async function saveGeneralPayment() {
  const handoffBox = document.getElementById('gp-handoff-enabled');
  if (handoffBox?.disabled) return;
  const studentId = +document.getElementById('gp-student')?.value;
  if (!studentId) {
    showToast(`ابتدا ${_entityWord()} را انتخاب کنید`, 'error');
    document.getElementById('gp-student-search')?.focus();
    return;
  }
  const pkgId = document.getElementById('gp-pkg')?.value;
  const amount = _receiptAmountNumber(document.getElementById('gp-amount')?.value);
  const allocations = _readReceiptAllocations('gp');
  if (allocations === false) return;
  const date = document.getElementById('gp-date')?.value;
  if (!allocations && !pkgId) { showToast('پکیج را انتخاب کنید', 'error'); return; }
  if (!Number.isFinite(amount) || amount <= 0) { showToast('مبلغ دریافتی را وارد کنید', 'error'); return; }
  if (!date) { showToast('تاریخ را وارد کنید', 'error'); return; }

  let cheque;
  if (document.getElementById('gp-cheque-mode')?.value === 'cheque') {
    try { cheque = readChequeFields('gp', amount, date, _db.payments || []); }
    catch (error) { showToast(error.message, 'error'); return; }
  }
  const handoff = cheque?.status === 0 && handoffBox?.checked ? {
    supplierId: document.getElementById('gp-handoff-supplier')?.value,
    route: document.getElementById('gp-handoff-route')?.value || 'direct',
  } : null;
  const payCurrency = document.getElementById('gp-currency')?.value || _mainCurrency();
  const payAccountId = document.getElementById('gp-account')?.value || null;
  if (typeof _receiptAccountCurrencyMismatch === 'function') {
    const accMismatch = _receiptAccountCurrencyMismatch(payAccountId, payCurrency);
    if (accMismatch) {
      showToast(`واحد پول حساب انتخاب‌شده (${accMismatch.accCur}) با ارز دریافت (${accMismatch.payCur}) یکی نیست. حساب هم‌ارز انتخاب کن یا بدون حساب ثبت کن.`, 'error');
      return;
    }
  }
  const payment = {
    package_id: allocations || pkgId === '__general__' ? null : +pkgId,
    allocations,
    student_id: studentId,
    amount: cheque && !cheque.cleared ? 0 : amount,
    cheque,
    currency: payCurrency,
    date: cheque?.cleared || date,
    method: cheque ? 'چک' : document.getElementById('gp-method')?.value,
    account_id: payAccountId,
    note: _noteWithTracking(document.getElementById('gp-note')?.value, _receiptTracking('gp')),
  };
  const saleNote = document.getElementById('gp-note')?.value || '';
  const sendReceipt = !!document.getElementById('gp-send-receipt')?.checked;
  const receipt = { amount, cheque, currency: payment.currency, method: payment.method, date: payment.date, tracking: _receiptTracking('gp') };
  const workspace = window._activeDBKey;
  let saved;
  let handoffError;
  if (handoff) handoffBox.disabled = true;
  try {
    if (handoff) {
      if (!canWriteChequeSuppliers()) throw new Error('ثبت واگذاری به دسترسی ویرایش پرداخت تأمین‌کننده نیاز دارد');
      if (!handoff.supplierId) throw new Error('تأمین‌کننده را انتخاب کن');
      if (_sbUser) await _ensureCompleteBusinessParts(['payments', 'expenses']);
      if (workspace !== window._activeDBKey || document.getElementById('gp-handoff-enabled') !== handoffBox ||
          !handoffBox.checked || !canWriteChequeSuppliers() ||
          document.getElementById('gp-cheque-mode')?.value !== 'cheque' ||
          document.getElementById('gp-cheque-status')?.value !== '0') return;
      if ((_db.payments || []).some(row => row.cheque?.sayad_id === cheque.sayad_id)) {
        throw new Error('این شناسه صیادی قبلاً در همین بخش ثبت شده است');
      }
      _validateChequeHandoff(payment, null, handoff.supplierId, handoff.route, 'pending', '');
    }
    if (!allocations && pkgId === '__new__') {
      const newTotal = +(document.getElementById('gp-new-total')?.value || 0) || amount;
      const paidNow = (!cheque || cheque.cleared) && _isTomanCurrency(payment.currency) ? amount : 0;
      const credit = typeof _guardCreditLimit === 'function' ? await _guardCreditLimit(studentId, newTotal - paidNow, { notice: true }) : { ok: true };
      if (!credit.ok) return;
      const res = await window.api.packages.add({
        ...(credit.override ? { credit_override: credit.override } : {}),
        student_id: studentId,
        type_id: +(document.getElementById('gp-new-type')?.value || 0),
        total_amount: newTotal,
        initial_cost: 0,
        current_payment: 0,
        repeat_months: 0,
        note: saleNote,
        date,
      });
      payment.package_id = +res?.id;
    }
    saved = await window.api.payments.add(payment);
    if (handoff) {
      saveChequeHandoffRecord(saved.id, handoff.supplierId, handoff.route, 'pending', '', payment.note || '', cheque.remind_days);
    }
    if (typeof _triggerAutoMessage === 'function' && !(cheque && Number(cheque.status) > 1)) {
      const payCur = _moneyCurrency(payment.currency || _mainCurrency());
      void _triggerAutoMessage('payment', {
        entityId: saved?.id != null ? String(saved.id) : '',
        studentId,
        amountText: `${fmt(amount)} ${payCur}`,
        currency: payCur,
      });
    }
  } catch (error) {
    if (!saved?.id) { showToast(error.message, 'error'); return; }
    handoffError = error;
  } finally {
    if (handoff && !saved?.id) handoffBox.disabled = false;
  }
  const saleFlow = window._gpSaleFlow;
  const nextCheque = saleFlow ? _nextSaleCheque(saleFlow, payment, amount) : null;
  try { await _syncToServer(); } catch (e) {}
  closeModal();
  if (handoffError) showToast(`دریافت ثبت شد ولی واگذاری انجام نشد. ${handoffError.message}`, 'error');
  else if (handoff) showToast('دریافت و واگذاری چک ثبت شد ✓', 'success');
  else if (!nextCheque) {
    const canOfferReceipt = !sendReceipt && workspace === window._activeDBKey && typeof _teamCanWriteOwnerStudents === 'function' && _teamCanWriteOwnerStudents() && !(receipt.cheque && Number(receipt.cheque.status) > 1);
    if (canOfferReceipt && typeof _tpShowActionToast === 'function') {
      _tpShowActionToast('دریافت ثبت شد ✓', '💬 ارسال رسید', () => _openReceiptMessage(studentId, receipt), 6500);
    } else {
      showToast('دریافت ثبت شد ✓', 'success');
    }
  }
  if (nextCheque) _offerNextSaleCheque(nextCheque);
  if (currentPage === 'dashboard') await renderDashboard();
  // از فروش آمده: همان صفحه‌ای که کاربر فروش را از آن شروع کرده بماند.
  else if (saleFlow && currentPage === 'students' && _studentsTab === 'sessions') await renderSessions(currentStudentAccountSearch());
  else if (currentPage === 'tutorial' || (saleFlow && currentPage !== 'payments')) await renderPage();
  else await renderPayments();
  if (!nextCheque && sendReceipt && workspace === window._activeDBKey) await _openReceiptMessage(studentId, receipt);
}
saveGeneralPayment = _tpOncePerForm(saveGeneralPayment);

// فروش چندچکی: مانده همان فروش بعد از این چک. چک تا وصول نشود از بدهی مشتری کم نمی‌شود،
// پس مبلغ روی چک‌ها همین‌جا از مانده فروش کم می‌شود.
function _nextSaleCheque(flow, payment, amount) {
  if (!payment.cheque || payment.allocations || String(payment.student_id) !== String(flow.student_id) ||
      payment.currency !== flow.currency) return null;
  const left = Math.round(((Number(flow.amount) || 0) - amount) * 100) / 100;
  return left > 0 ? { ...flow, amount: left } : null;
}

function _offerNextSaleCheque(next) {
  window._gpNextCheque = next;
  openModal('🧾 چک ثبت شد', `<p class="sale-next-cheque">
      <span>مانده بدون چک این فروش:</span> <strong>${_moneyLabel(next.amount, next.currency)}</strong></p>`, [
    { label: '🧾 ثبت چک بعدی', cls: 'btn-primary', action: 'openNextSaleCheque()' },
    { label: 'فعلاً کافی است', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function openNextSaleCheque() {
  const next = window._gpNextCheque;
  window._gpNextCheque = null;
  if (next) return openGeneralPaymentModal(true, next);
}

// ════════════════════════════════════════════════════════════════════════════
// PAYMENTS PAGE
// ════════════════════════════════════════════════════════════════════════════

// Recording is the daily job of this page, so these stay in the same place on every tab.
function salesRecordButtonsHtml() {
  if (!_teamPerm('payments')) return '';
  const t = _invoiceText;
  const button = (cls, action, label) => `<button type="button" class="btn ${cls}" onclick="${action}">+ ${label}</button>`;
  return `<div class="sales-record tp-mobile-fab" role="group" aria-label="${t('ثبت سریع', 'Quick record')}">
    ${button('btn-primary sales-add', 'openGeneralPurchaseModal()', t('فروش', 'Sale'))}
    ${button('receipt-add', 'openGeneralPaymentModal()', t('دریافت', 'Receipt'))}
  </div>`;
}

// Sales and receipts of the current month and what customers owe now. Each figure is worked out
// the way its own list does it, so tapping one opens a list with the same total.
// has: بازه دلخواه (گزارش «راهنمای هوشمند»)؛ بدون آن، همین ماه. rows تعداد ردیف‌هایی است که در جمع آمده‌اند.
function salesSummaryFigures(has = null) {
  const month = DateService.currentMonth();
  const inMonth = has || (date => {
    const at = DateService.monthOf(date || '');
    return !!at && at.y === month.y && at.m === month.m;
  });
  const figures = { sales: new Map(), receipts: new Map(), debt: new Map(), rows: { sales: 0, receipts: 0 } };
  const add = (map, currency, amount) => {
    const key = _moneyCurrency(currency);
    if (amount) map.set(key, (map.get(key) || 0) + amount);
  };
  for (const row of _db.packages || []) {
    const total = (Number(row.total_amount) || 0) + (Number(row.initial_cost) || 0);
    if (total && inMonth(row.start_date)) { add(figures.sales, row.currency, total); if (!row.sale_return) figures.rows.sales++; }
  }
  for (const row of _db.payments || []) {
    if (Number(row.amount) && _receiptState(row) === 'settled' && inMonth(row.date_jalali)) { add(figures.receipts, row.currency, Number(row.amount)); figures.rows.receipts++; }
  }
  for (const customer of _studentsForFinance()) {
    for (const { currency, balance } of [{ currency: _mainCurrency(), balance: customer.balance }, ...(customer.fxBooks || [])]) {
      add(figures.debt, currency, Math.max(0, Number(balance) || 0));
    }
  }
  return figures;
}

function _salesSummaryActiveTarget() {
  const tab = typeof _paymentsTab !== 'undefined' ? _paymentsTab : '';
  const range = window._paymentsHistoryView?.range || 'all';
  if (tab === 'purchases' && window._saleFilter === 'open') return 'debt';
  if (tab === 'purchases' && range === 'this_month') return 'sales';
  if (tab === 'payments' && range === 'this_month') return 'receipts';
  return '';
}

function salesSummaryInnerHtml(figures) {
  const t = _invoiceText;
  const main = _mainCurrency();
  const active = typeof _salesSummaryActiveTarget === 'function' ? _salesSummaryActiveTarget() : '';
  const cell = (target, label, sums, cls) => {
    const other = sums ? [...sums].filter(([currency]) => currency !== main).map(([currency, sum]) => _moneyLabel(sum, currency)).join(' + ') : '';
    const on = active === target ? ' is-active' : '';
    return `<button type="button" class="sales-summary-item ${cls}${on}" aria-pressed="${active === target}" onclick="openSalesSummary('${target}')">
      <span>${label}</span><strong>${sums ? `${fmt(sums.get(main) || 0)} <small>${_curShort()}</small>` : '…'}</strong>${other ? `<small>+ ${other}</small>` : ''}</button>`;
  };
  return cell('sales', t('فروش این ماه', 'Sales this month'), figures?.sales, '') +
    cell('receipts', t('دریافت این ماه', 'Received this month'), figures?.receipts, 'is-received') +
    cell('debt', t('کل طلب', 'Owed to you'), figures?.debt, 'is-owed') +
    `<button type="button" class="sales-summary-item is-register" onclick="openDailyRegisterModal('today')">
      <span>🧾 ${t('صندوق امروز', 'Today register')}</span><strong>${t('بستن صندوق', 'Daily report')} ←</strong></button>`;
}

// ── گزارش «بستن صندوق امروز» (Counter Sales / Daily Z-Report) ──
let _dailyRegisterRange = 'today';
let _dailyRegisterLastReport = null;

function _dailyRegisterDatePredicate(range, refJalali = null) {
  const [ty, tm, td] = Array.isArray(refJalali) ? refJalali : todayJalali();
  const todayStr = formatJalali(ty, tm, td);
  const todayKey = _jalaliKey(todayStr);
  const shiftDays = delta => {
    if (typeof jalaliToGregorian === 'function' && typeof isoToJalaliStr === 'function') {
      const [gy, gm, gd] = jalaliToGregorian(ty, tm, td);
      const dt = new Date(Date.UTC(gy, gm - 1, gd + delta));
      return isoToJalaliStr(dt.toISOString().slice(0, 10));
    }
    const nd = td + delta;
    if (nd >= 1) return formatJalali(ty, tm, nd);
    const pm = tm > 1 ? tm - 1 : 12;
    const py = tm > 1 ? ty : ty - 1;
    return formatJalali(py, pm, Math.max(1, 30 + nd));
  };
  if (range === 'yesterday') {
    const yStr = shiftDays(-1);
    const yKey = _jalaliKey(yStr);
    return { label: 'دیروز', sub: yStr, match: d => _jalaliKey(d) === yKey };
  }
  if (range === 'week') {
    const startStr = shiftDays(-6);
    const startKey = _jalaliKey(startStr);
    return { label: '۷ روز اخیر', sub: `${startStr} تا ${todayStr}`, match: d => { const k = _jalaliKey(d); return k >= startKey && k <= todayKey; } };
  }
  if (range === 'month') {
    const prefix = `${ty}/${String(tm).padStart(2, '0')}`;
    return { label: 'این ماه', sub: prefix, match: d => Math.floor(_jalaliKey(d) / 100) === Math.floor(todayKey / 100) }; // تاریخ ذخیره‌شده رقم فارسی دارد
  }
  return { label: 'امروز', sub: todayStr, match: d => _jalaliKey(d) === todayKey };
}

function _computeDailyRegisterReport(range = 'today', refJalali = null) {
  const scope = _dailyRegisterDatePredicate(range, refJalali);
  const mainCur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const isMain = c => !c || _moneyCurrency(c) === mainCur;
  const ptById = new Map(((_db.package_types || [])).map(t => [String(t.id), t]));
  const accById = new Map(((_db.financial_accounts || [])).map(a => [String(a.id), a]));
  // بهای هر فروش از روز خودش و مرجوعی با بهای روز همان فروش؛ همان محاسبه مرکز گزارش‌ها و تحلیل فروش.
  const book = _costBook();

  // 1) فروش‌ها: فاکتورهای قطعی + فروش‌های تکی بدون فاکتور
  const invoices = (_db.invoices || []).filter(inv => inv && inv.status === 'final' && !inv.voided_at && isMain(inv.currency) && scope.match(inv.date_jalali || inv.date));
  const packages = (_db.packages || []).filter(p => p && !p.invoice_id && isMain(p.currency) && scope.match(p.start_date || p.date_jalali || p.date));

  let salesTotal = 0;
  let salesCount = 0;
  let cogsTotal = 0;
  let pricedSalesTotal = 0;
  let pricedItemsCount = 0;
  let unpricedItemsCount = 0;
  const itemStats = new Map();
  const addItemStat = (name, qty, amount, typeId = '', source = {}) => {
    const key = String(name || 'کالا/خدمت').trim() || 'کالا/خدمت';
    const pt = typeId ? ptById.get(String(typeId)) : null;
    const unit = pt && typeof _stockUnitLabel === 'function' ? _stockUnitLabel(pt) : 'عدد';
    const cur = itemStats.get(key) || { name: key, qty: 0, total: 0, unit };
    cur.qty = Math.round((cur.qty + Number(qty || 1)) * 1000) / 1000;
    cur.total += Number(amount || 0);
    itemStats.set(key, cur);
    const cost = typeId ? book.saleCost({ ...source, type_id: typeId })?.price || 0 : 0;
    if (cost > 0) {
      cogsTotal += Math.round(Number(qty || 1) * cost);
      pricedSalesTotal += Math.round(Number(amount || 0));
      pricedItemsCount += 1;
    } else if (Number(amount || 0) > 0) {
      unpricedItemsCount += 1;
    }
  };

  for (const inv of invoices) {
    salesTotal += Math.round(Number(inv.total_amount || 0));
    salesCount += 1;
    for (const line of (inv.lines || [])) {
      const net = Number(line.net ?? ((Number(line.quantity || 1) * Number(line.unit_price || 0)) - Number(line.discount || 0)));
      addItemStat(line.name || ptById.get(String(line.type_id))?.label, Number(line.quantity || 1), net, line.type_id, { date: inv.date_jalali || inv.date });
    }
  }
  // گروه‌بندی فروش‌های تکی هم‌زمان به عنوان یک سفارش (اگر created_at نزدیک باشد)
  const seenSingleOrders = new Set();
  for (const p of packages) {
    const amt = Math.round(Number(p.total_amount || 0) + Number(p.initial_cost || 0));
    salesTotal += amt;
    const orderKey = p.created_at ? `${p.student_id}|${String(p.created_at).slice(0, 16)}` : `p-${p.id}`;
    if (!seenSingleOrders.has(orderKey)) { seenSingleOrders.add(orderKey); salesCount += 1; }
    const label = p.type_name || p.type_label || ptById.get(String(p.type_id))?.label || 'کالا/خدمت';
    addItemStat(label, _packageQuantity(p), Number(p.total_amount || 0), p.type_id, p);
  }

  // مرجوعی فاکتورها به تاریخ مرجوعی از فروش و سود همین بازه کم می‌شود؛ فاکتور روز فروش عوض نمی‌شود.
  let returnsTotal = 0;
  let returnsCount = 0;
  const seenReturns = new Set();
  for (const p of _db.packages || []) {
    if (!p?.sale_return || !isMain(p.currency) || !scope.match(p.start_date)) continue;
    returnsTotal -= Math.round(Number(p.total_amount || 0));
    if (!seenReturns.has(p.invoice_return_id)) { seenReturns.add(p.invoice_return_id); returnsCount += 1; }
    addItemStat(ptById.get(String(p.type_id))?.label || p.type_label, _packageQuantity(p), Number(p.total_amount || 0) - Number(p.tax_amount || 0), p.type_id, p);
  }
  salesTotal -= returnsTotal;

  // 2) دریافتی‌ها و تفکیک روش پرداخت (چک واگذارشده به تأمین‌کننده تسویه غیرنقدی است و وارد دخل نقدی نمی‌شود)
  const handedOffPayIds = new Set(
    (_db.expenses || [])
      .filter(e => e?.cheque_handoff && e.cheque_handoff.payment_id != null && !['cancelled', 'returned'].includes(e.cheque_handoff.status))
      .map(e => String(e.cheque_handoff.payment_id))
  );
  const payments = (_db.payments || []).filter(p => p && isMain(p.currency) && scope.match(p.date_jalali || p.date));
  let receivedTotal = 0;
  let refundTotal = 0;
  let pendingChequeTotal = 0;
  let pendingChequeCount = 0;
  let handoffChequeTotal = 0;
  let handoffChequeCount = 0;
  const methodTotals = new Map();
  const accountTotals = new Map();

  const normalizeMethod = p => {
    if (p.cheque) return 'چک وصول‌شده';
    const raw = String(p.method || '').trim();
    if (/پوز|کارت.?خوان|pos/i.test(raw)) return 'کارت‌خوان';
    if (/کارت.?به.?کارت|انتقال|واریز|کارت/i.test(raw)) return 'کارت‌به‌کارت';
    if (/نقد/i.test(raw)) return 'نقدی';
    return raw || 'سایر';
  };

  for (const p of payments) {
    const isHandoff = !!(p.cheque && (p.cheque.handed_off || handedOffPayIds.has(String(p.id))));
    if (isHandoff) {
      const hAmt = Math.round(Number(p.cheque?.amount || p.amount || 0));
      if (hAmt > 0 && Number(p.cheque.status || 0) !== 2) {
        handoffChequeTotal += hAmt;
        handoffChequeCount += 1;
      }
      continue;
    }
    if (p.cheque && Number(p.cheque.status || 0) !== 1) {
      if (Number(p.cheque.status || 0) === 0) {
        pendingChequeTotal += Math.round(Number(p.cheque.amount || 0));
        pendingChequeCount += 1;
      }
      continue;
    }
    const amt = Math.round(Number(p.amount || 0));
    if (amt < 0) {
      refundTotal += Math.abs(amt);
    } else if (amt > 0) {
      receivedTotal += amt;
      const m = normalizeMethod(p);
      methodTotals.set(m, (methodTotals.get(m) || 0) + amt);
    }
    if (p.account_id != null && String(p.account_id) !== '' && amt !== 0) {
      const acc = accById.get(String(p.account_id));
      const accName = acc?.name || `حساب #${p.account_id}`;
      accountTotals.set(accName, (accountTotals.get(accName) || 0) + amt);
    }
  }

  // 3) هزینه‌های روزانه (به‌جز واگذاری چک و چک‌های پرداختیِ وصول‌نشده)
  const expenses = (_db.expenses || []).filter(e => {
    if (!e || e.cheque_handoff || !isMain(e.currency)) return false;
    if (e.cheque && Number(e.cheque.status || 0) !== 1) return false;
    return scope.match(e.date_jalali || e.date);
  });
  const expenseTotal = expenses.reduce((s, e) => s + Math.round(Math.abs(Number(e.amount || 0))), 0);

  const methodOrder = ['کارت‌خوان', 'کارت‌به‌کارت', 'نقدی', 'چک وصول‌شده', 'سایر'];
  const methods = [...methodTotals.entries()]
    .map(([label, amount]) => ({ label, amount, pct: receivedTotal > 0 ? Math.round((amount / receivedTotal) * 100) : 0 }))
    .sort((a, b) => b.amount - a.amount || methodOrder.indexOf(a.label) - methodOrder.indexOf(b.label));
  const accounts = [...accountTotals.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
  const topItems = [...itemStats.values()].filter(it => it.qty > 0).sort((a, b) => b.total - a.total || b.qty - a.qty).slice(0, 5);

  const netRegister = receivedTotal - refundTotal - expenseTotal;
  const creditOrUnpaid = Math.max(0, salesTotal - Math.max(0, receivedTotal - refundTotal) - handoffChequeTotal);
  const hasProfitData = pricedItemsCount > 0;
  const grossProfit = pricedSalesTotal - cogsTotal;
  const profitMarginPct = Math.round(profitOnCostPct(pricedSalesTotal, pricedSalesTotal - grossProfit) || 0);

  return {
    range,
    label: scope.label,
    dateSub: scope.sub,
    cur: mainCur,
    salesTotal,
    salesCount,
    returnsTotal,
    returnsCount,
    receivedTotal,
    refundTotal,
    pendingChequeTotal,
    pendingChequeCount,
    expenseTotal,
    expenseCount: expenses.length,
    netRegister,
    creditOrUnpaid,
    handoffChequeTotal,
    handoffChequeCount,
    cogsTotal,
    pricedSalesTotal,
    grossProfit,
    profitMarginPct,
    hasProfitData,
    unpricedItemsCount,
    methods,
    accounts,
    topItems,
  };
}

function _dailyRegisterPlainText(r) {
  const brand = typeof _thermalReceiptBrand === 'function' ? _thermalReceiptBrand() : { name: '' };
  const lines = [
    brand.name ? `🧾 گزارش بستن صندوق — ${brand.name}` : '🧾 گزارش بستن صندوق',
    `بازه: ${r.label} (${r.dateSub})`,
    '──────────',
    `فروش کل (${fa(r.salesCount)} سفارش): ${fmt(r.salesTotal)} ${r.cur}`,
    r.returnsTotal > 0 ? `مرجوعی فاکتور (${fa(r.returnsCount)} مورد، از فروش کم شده): ${fmt(r.returnsTotal)} ${r.cur}` : '',
    `وصولی نقد و کارت: ${fmt(r.receivedTotal)} ${r.cur}`,
    r.pendingChequeTotal > 0 ? `چک دریافتی در جریان (${fa(r.pendingChequeCount)} فقره): ${fmt(r.pendingChequeTotal)} ${r.cur}` : '',
    r.handoffChequeTotal > 0 ? `چک واگذارشده به تأمین‌کننده (${fa(r.handoffChequeCount)} فقره، غیرنقدی): ${fmt(r.handoffChequeTotal)} ${r.cur}` : '',
    r.refundTotal > 0 ? `استرداد مرجوعی: ${fmt(r.refundTotal)} ${r.cur}` : '',
    r.expenseTotal > 0 ? `هزینه‌های بازه (${fa(r.expenseCount)} مورد): ${fmt(r.expenseTotal)} ${r.cur}` : '',
    `خالص دخل صندوق: ${fmt(r.netRegister)} ${r.cur}`,
    ...(r.closing || []).map(([label, value]) => `${label}: ${value}`),
    r.hasProfitData ? `سود تقریبی فروش: ${fmt(r.grossProfit)} ${r.cur} (سود روی خرید ${fa(r.profitMarginPct)}٪)` : '',
    r.methods.length ? '──────────\nتفکیک دریافتی‌ها:\n' + r.methods.map(m => `• ${m.label}: ${fmt(m.amount)} ${r.cur} (${fa(m.pct)}٪)`).join('\n') : '',
    r.topItems.length ? '──────────\nپرفروش‌ترین‌ها:\n' + r.topItems.map((it, i) => `${fa(i + 1)}. ${it.name} (${fa(it.qty)} ${it.unit || 'عدد'}) — ${fmt(it.total)} ${r.cur}`).join('\n') : '',
  ];
  return lines.filter(Boolean).join('\n');
}

function _dailyRegisterPrintHtml(r) {
  const e = escapeHtml;
  const brand = typeof _thermalReceiptBrand === 'function' ? _thermalReceiptBrand() : { name: '' };
  return `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>گزارش صندوق ${e(r.label)}</title>
<style>
@page{size:80mm 297mm;margin:3mm}
*{box-sizing:border-box}body{margin:0 auto;max-width:74mm;padding:6px;font:11px/1.5 Tahoma,Arial,sans-serif;color:#111;background:#fff}
h1{font-size:14px;text-align:center;margin:0 0 2px}.sub{text-align:center;font-size:10.5px;color:#444;border-bottom:1px dashed #333;padding-bottom:6px;margin-bottom:6px}
.row{display:flex;justify-content:space-between;gap:6px;padding:2px 0}.row.is-bold{font-weight:700;font-size:12px;border-top:1px solid #222;margin-top:4px;padding-top:4px}
.sec{border-bottom:1px dashed #333;padding-bottom:6px;margin-bottom:6px}.sec h2{font-size:11.5px;margin:0 0 4px}
@media print{body{padding:0;max-width:none}}
</style></head><body>
<h1>${e(brand.name || 'گزارش بستن صندوق')}</h1>
<div class="sub">${e(r.label)} · ${e(r.dateSub)}</div>
<div class="sec">
  <div class="row"><span>فروش کل (${fa(r.salesCount)} سفارش):</span><strong>${fmt(r.salesTotal)} ${e(r.cur)}</strong></div>
  ${r.returnsTotal > 0 ? `<div class="row"><span>مرجوعی فاکتور (${fa(r.returnsCount)}، کم شده):</span><span>${fmt(r.returnsTotal)} ${e(r.cur)}</span></div>` : ''}
  <div class="row"><span>وصولی نقد و کارت:</span><strong>${fmt(r.receivedTotal)} ${e(r.cur)}</strong></div>
  ${r.handoffChequeTotal > 0 ? `<div class="row"><span>چک واگذارشده (غیرنقدی، ${fa(r.handoffChequeCount)}):</span><span>${fmt(r.handoffChequeTotal)} ${e(r.cur)}</span></div>` : ''}
  ${r.pendingChequeTotal > 0 ? `<div class="row"><span>چک در جریان (${fa(r.pendingChequeCount)}):</span><span>${fmt(r.pendingChequeTotal)} ${e(r.cur)}</span></div>` : ''}
  ${r.refundTotal > 0 ? `<div class="row"><span>استرداد مرجوعی:</span><span>−${fmt(r.refundTotal)} ${e(r.cur)}</span></div>` : ''}
  ${r.expenseTotal > 0 ? `<div class="row"><span>هزینه‌ها (${fa(r.expenseCount)}):</span><span>−${fmt(r.expenseTotal)} ${e(r.cur)}</span></div>` : ''}
  <div class="row is-bold"><span>خالص دخل صندوق:</span><span>${fmt(r.netRegister)} ${e(r.cur)}</span></div>
  ${(r.closing || []).map(([label, value]) => `<div class="row"><span>${e(label)}:</span><strong>${e(value)}</strong></div>`).join('')}
</div>
${r.methods.length ? `<div class="sec"><h2>تفکیک روش دریافت</h2>${r.methods.map(m => `<div class="row"><span>${e(m.label)} (${fa(m.pct)}٪)</span><strong>${fmt(m.amount)}</strong></div>`).join('')}</div>` : ''}
${r.topItems.length ? `<div class="sec"><h2>پرفروش‌ترین‌ها</h2>${r.topItems.map((it, i) => `<div class="row"><span>${fa(i + 1)}. ${e(it.name)} (${fa(it.qty)} ${e(it.unit || 'عدد')})</span><strong>${fmt(it.total)}</strong></div>`).join('')}</div>` : ''}
</body></html>`;
}

// ── «فروش‌های باز» در بستن صندوق و تسویه سریع از فهرست فروش‌ها ──
// کلید هر ردیف: s + شناسه فروش (اقلام یک سبد با هم) یا i + شناسه فاکتور.
const _OPEN_SALE_METHODS = ['کارت‌خوان', 'کارت‌به‌کارت', 'نقدی'];
const _OPEN_SALE_PARTS = ['students', 'packages', 'payments', 'invoices', 'reminders'];
let _openSaleBusy = false;
let _openSaleToast = null;

function _openSaleKey(sale) {
  if (!sale?.invoice_id) return `s${Number(sale?.id)}`;
  return /^[\w-]+$/.test(sale.invoice_id) ? `i${sale.invoice_id}` : '';
}

function _openSaleMembers(key) {
  const id = String(key).slice(1);
  const rows = _db.packages || [];
  if (String(key)[0] === 'i') return rows.filter(row => String(row.invoice_id || '') === id && !row.sale_return);
  const lead = rows.find(row => String(row.id) === id && !row.invoice_id);
  if (!lead?.sale_group_id) return lead ? [lead] : [];
  return rows.filter(row => !row.invoice_id && row.sale_group_id === lead.sale_group_id && String(row.student_id) === String(lead.student_id) &&
    _moneyCurrency(row.currency) === _moneyCurrency(lead.currency));
}

// مانده یک فروش یا فاکتور پس از کسر چک در جریان، و سهم هر قلم از دریافت. اگر چیزی نمانده باشد null.
function _openSaleState(key) {
  const members = _openSaleMembers(key);
  const states = members.map(_saleLeft);
  const known = states.filter(Boolean);
  if (!known.length) return null;
  const round = amount => Math.round(amount * 100) / 100;
  const lead = members[0];
  const invoice = lead.invoice_id ? (_db.invoices || []).find(row => String(row.id) === String(lead.invoice_id)) : null;
  const left = known.reduce((sum, state) => sum + state.left, 0);
  // چک یک فاکتور چندقلمی به خود فاکتور وصل است، نه به یک قلم.
  const pending = invoice ? _invoiceCoverage(invoice).pending : known.reduce((sum, state) => sum + state.pending, 0);
  const need = round(left - pending);
  if (!(need > 0)) return null;
  const parts = [];
  if (lead.invoice_id) parts.push({ package_id: lead.id, amount: need });
  else {
    let rest = need;
    members.forEach((sale, i) => {
      const amount = states[i] ? round(Math.min(rest, Math.max(0, states[i].left - states[i].pending))) : 0;
      if (amount > 0) { parts.push({ package_id: sale.id, amount }); rest = round(rest - amount); }
    });
  }
  const due = String(invoice?.due_date_jalali || members.map(_packagePaymentDueDate).find(Boolean) || '');
  return { key: String(key), members, states, invoice, invoiceId: lead.invoice_id || '', student_id: lead.student_id, currency: _moneyCurrency(lead.currency),
    need, pending: round(pending), due, date: String(lead.start_date || lead.date_jalali || lead.date || ''), parts };
}

// همه فروش‌ها و فاکتورهای باز یک بازه؛ اول آن‌هایی که سررسید هم ندارند. «مانده اول دوره» فروش آن روز نیست.
function _dailyRegisterOpenSales(scope) {
  const seen = new Set();
  const rows = [];
  for (const sale of _db.packages || []) {
    if (!sale || sale.opening_balance || sale.sale_return || !scope.match(sale.start_date || sale.date_jalali || sale.date)) continue;
    const key = _openSaleKey(sale);
    if (!key || seen.has(key)) continue;
    const state = _openSaleState(key);
    (state?.members || [sale]).forEach(row => seen.add(_openSaleKey(row)));
    if (state) rows.push(state);
  }
  rows.sort((a, b) => !!a.due - !!b.due || b.need - a.need);
  return _openSalesSummary(rows);
}

function _openSalesSummary(rows) {
  const totals = new Map();
  rows.forEach(row => totals.set(row.currency, (totals.get(row.currency) || 0) + row.need));
  return { rows, undecided: rows.filter(row => !row.due).length,
    total: [...totals].sort(([a], [b]) => (b === _mainCurrency()) - (a === _mainCurrency())).map(([currency, sum]) => _moneyLabel(sum, currency)).join(' + ') };
}

// ── مشتری گذری در بستن صندوق: این مانده‌ها صاحب ندارند و باید همان شب بسته شوند ──
function _splitWalkInOpenSales(open) {
  const anonymous = new Set((_db.students || []).filter(row => _isAnonymousStudent(row)).map(row => String(row.id)));
  const mine = row => anonymous.has(String(row.student_id));
  return { used: anonymous.size > 0, walkIn: _openSalesSummary(open.rows.filter(mine)), others: _openSalesSummary(open.rows.filter(row => !mine(row))) };
}

function _dailyRegisterWalkInHtml({ used, walkIn }, range = 'today') {
  const when = { today: 'امروز', yesterday: 'دیروز', week: '۷ روز اخیر', month: 'این ماه' }[range] || 'این بازه';
  if (!walkIn.rows.length) return used ? `<div class="dreg-walkin-clear" id="dreg-walkin" role="status">✓ حساب مشتری گذری ${when} صفر است</div>` : '';
  const first = walkIn.rows.slice(0, 3);
  const more = walkIn.rows.slice(3);
  return `<div class="detail-section dreg-open dreg-walkin" id="dreg-walkin" role="alert">
    <h3>🚶 ${fa(walkIn.rows.length)} فروش مشتری گذری ${when} باز مانده</h3>
    <div class="dreg-open-sum"><span>این مانده‌ها صاحب ندارند؛ همین امشب تعیین تکلیف کن.</span><span>جمع مانده <strong>${walkIn.total}</strong></span></div>
    ${first.map(row => _openSaleRowHtml(row, true)).join('')}
    ${more.length ? `<details class="dreg-open-more"><summary>نمایش ${fa(more.length)} مورد دیگر</summary>${more.map(row => _openSaleRowHtml(row, true)).join('')}</details>` : ''}
  </div>`;
}

// خود سند را باز می‌کند و دکمه بازگشت به صندوق می‌گذارد.
async function openOpenSale(key) {
  if (!_canSettleOpenSales()) return;
  const state = _openSaleState(key);
  if (!state) return _refreshAfterOpenSale('register');
  const saleId = state.invoiceId ? null : await _pickOpenSaleItem(state, 'کدام قلم را باز کنم؟');
  if (!state.invoiceId && !saleId) return;
  const range = _dailyRegisterRange;
  window._tpPendingModalBack = { label: 'بازگشت به بستن صندوق', fn: () => openDailyRegisterModal(range) };
  if (state.invoiceId) await openInvoiceDetail(state.invoiceId);
  else await openEditPackage(saleId);
}

async function _pickOpenSaleItem(state, title) {
  if (state.members.length < 2) return state.members[0].id;
  const choice = await _tpDialog({ title, extraClass: 'tp-dialog-menu', buttons: [
    ...state.members.map(row => ({ label: `${_openSaleItemName(row)} × ${fa(_packageQuantity(row))}`, value: String(row.id) })),
    { label: 'انصراف', value: 'cancel' }] });
  return !choice || choice === 'cancel' ? null : Number(choice);
}

function _openSaleCustomer(state) {
  const customer = (_db.students || []).find(row => String(row.id) === String(state.student_id));
  return [customer?.name, customer?.lname].filter(Boolean).join(' ') || 'مشتری';
}

function _openSaleItemName(sale) {
  return sale.type_name || sale.type_label || (_db.package_types || []).find(row => String(row.id) === String(sale.type_id))?.label || 'کالا/خدمت';
}

function _openSaleTitle(state) {
  const names = state.members.map(_openSaleItemName);
  const items = names.slice(0, 2).join('، ') + (names.length > 2 ? ` و ${fa(names.length - 2)} قلم دیگر` : '');
  return state.invoiceId ? `${_invoiceNumber(state.invoice?.number ?? state.members[0].invoice_number)} · ${items}` : items;
}

function _openSaleRowHtml(state, openButton = false) {
  const invoicesOn = !state.invoiceId || _moduleEnabled('invoices');
  const preferred = typeof _preferredReceiptMethod === 'function' ? _preferredReceiptMethod() : '';
  const ordered = preferred && _OPEN_SALE_METHODS.includes(preferred)
    ? [preferred, ..._OPEN_SALE_METHODS.filter(m => m !== preferred)]
    : _OPEN_SALE_METHODS;
  const settle = ordered.map(method =>
    `<button type="button" class="btn btn-ghost btn-sm dreg-open-pay" onclick="settleOpenSale('${state.key}','${method}','register')">✓ ${method}</button>`).join('');
  return `<div class="dreg-open-row${state.due ? ' has-due' : ''}">
    <div class="dreg-open-head">
      <div class="dreg-open-who"><strong>${escapeHtml(_openSaleCustomer(state))}</strong><small>${escapeHtml(_openSaleTitle(state))} · ${escapeHtml(DateService.disp(state.date) || '')}</small></div>
      <div class="dreg-open-left"><strong>${_moneyLabel(state.need, state.currency)}</strong>${
        state.due ? `<small>نسیه · سررسید ${escapeHtml(DateService.disp(state.due))}</small>` : '<span class="sale-undecided">بلاتکلیف</span>'}${
        state.pending > 0 ? `<small>+ چک در جریان ${_moneyLabel(state.pending, state.currency)}</small>` : ''}</div>
    </div>
    <div class="dreg-open-actions">
      <span class="dreg-open-group" role="group" aria-label="تسویه کامل مانده">${settle}</span>
      ${!state.due && invoicesOn ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openOpenSaleDue('${state.key}')">نسیه است</button>` : ''}
      ${openButton === true && invoicesOn ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openOpenSale('${state.key}')">${state.invoiceId ? '🧾 باز کردن فاکتور' : '✏️ باز کردن و ویرایش'}</button>` : ''}
      ${invoicesOn ? `<button type="button" class="btn btn-ghost btn-sm" onclick="returnOpenSale('${state.key}')">↩ مرجوع / ابطال</button>` : ''}
    </div>
  </div>`;
}

function _dailyRegisterOpenHtml(open) {
  if (!open.rows.length) return '';
  const first = open.rows.slice(0, 30);
  const more = open.rows.slice(30);
  return `<div class="detail-section dreg-open" id="dreg-open">
    <h3>⚠️ فروش‌ها و فاکتورهای باز این روز (نیازمند تعیین تکلیف)</h3>
    <div class="dreg-open-sum"><span>${fa(open.rows.length)} مورد${open.undecided < open.rows.length ? ` · ${fa(open.undecided)} بلاتکلیف` : ''}</span><span>جمع مانده <strong>${open.total}</strong></span></div>
    <p class="tp-field-hint">اگر مشتری کارت کشیده یا نقد داده، روش را بزن؛ دریافت کامل به تاریخ همان فروش ثبت می‌شود.</p>
    ${first.map(_openSaleRowHtml).join('')}
    ${more.length ? `<details class="dreg-open-more"><summary>نمایش ${fa(more.length)} مورد دیگر</summary>${more.map(_openSaleRowHtml).join('')}</details>` : ''}
  </div>`;
}

function _canSettleOpenSales() {
  if (_teamPerm('payments')) return true;
  showToast('دسترسی ثبت دریافت ندارید', 'error');
  return false;
}

// مانده باید از همه فروش‌ها و دریافت‌ها حساب شود تا پولی دو بار ثبت نشود؛ نسخه کامل روی دستگاه بدون اینترنت هم کافی است.
async function _openSaleDataReady() {
  try { await _ensureCompleteBusinessParts(_OPEN_SALE_PARTS); } catch (e) {}
  if (_OPEN_SALE_PARTS.every(key => _businessPartCompleteAndFresh(key)) || _tpLocalPartsWhole(_OPEN_SALE_PARTS, { exact: true })) return true;
  await tpAlert('فروش‌ها و دریافت‌ها هنوز کامل بارگذاری نشده؛ اتصال را بررسی کن و دوباره امتحان کن.');
  return false;
}

// صفحه پشت پنجره و خود گزارش با عددهای تازه. اگر کاربر گزارش را بسته باشد دوباره باز نمی‌شود.
async function _refreshAfterOpenSale(from, force = false) {
  if (currentPage === 'payments') await renderPayments(currentStudentAccountSearch());
  else if (from === 'register') await renderPage();
  if (from !== 'register' || !(force || document.getElementById('dreg-report'))) return;
  const top = document.querySelector('#modals .modal-body')?.scrollTop || 0;
  await openDailyRegisterModal(_dailyRegisterRange);
  const body = document.querySelector('#modals .modal-body');
  if (body && !force) body.scrollTop = top;
}

async function settleOpenSale(key, method, from = 'list') {
  if (_openSaleBusy || !_OPEN_SALE_METHODS.includes(method) || !_canSettleOpenSales()) return;
  _openSaleBusy = true;
  try {
    if (!await _openSaleDataReady()) return;
    const state = _openSaleState(key);
    if (!state) {
      showToast('این فروش دیگر مانده‌ای ندارد', 'info');
      return await _refreshAfterOpenSale(from);
    }
    const today = formatJalali(...todayJalali());
    const date = _jalaliKey(state.date) && _jalaliKey(state.date) <= _jalaliKey(today) ? state.date : today;
    const amount = `${fmt(state.need)} ${state.currency}`;
    // در فهرست، فروش می‌تواند قدیمی باشد؛ تاریخ دریافت پیش از ثبت گفته می‌شود و کاربر می‌تواند روش دیگری انتخاب کند.
    if (from === 'list') {
      if (typeof _tpDialog === 'function') {
        const others = _OPEN_SALE_METHODS.filter(m => m !== method);
        const picked = await _tpDialog({
          title: `تسویه کامل ${amount}`,
          message: `دریافت کامل از «${_openSaleCustomer(state)}» به تاریخ همان فروش (${DateService.disp(date)}) ثبت شود؟ اگر پول امروز رسیده، «دریافت» را بزن.`,
          buttons: [
            { label: `✓ ثبت با ${method}`, value: method, primary: true },
            ...others.map(m => ({ label: `ثبت با ${m}`, value: m })),
          ],
          extraClass: 'tp-dialog-menu',
        });
        if (!picked || !_OPEN_SALE_METHODS.includes(picked)) return;
        method = picked;
      } else if (!await tpConfirm(`دریافت کامل ${amount} از «${_openSaleCustomer(state)}» با ${method}، به تاریخ همان فروش (${DateService.disp(date)}) ثبت شود؟ اگر پول امروز رسیده، «دریافت» را بزن.`,
        { danger: false, okText: 'ثبت دریافت' })) return;
    }
    const accountId = _pickDefaultFinancialAccountId(method, state.currency) || null;
    const reminders = (_db.reminders || []).filter(row => String(row.student_id) === String(state.student_id)).map(row => ({ row, before: { ...row } }));
    const dues = state.members.map(row => ({ row, before: row.payment_due_date }));
    const ids = [];
    for (const part of state.parts) {
      const saved = await window.api.payments.add({ student_id: state.student_id, package_id: part.package_id, amount: part.amount,
        currency: state.currency, date, method, account_id: accountId, note: from === 'register' ? 'تسویه سریع در بستن صندوق' : 'تسویه سریع از فهرست فروش' });
      if (saved?.id != null) ids.push(saved.id);
    }
    await _refreshAfterOpenSale(from);
    const unlinked = !accountId && (_db.financial_accounts || []).length ? ' (بدون حساب مالی)' : '';
    _openSaleToast?.remove(); // چند تسویه پشت هم نباید دکمه‌های پایین صفحه را بپوشاند
    _openSaleToast = _tpShowActionToast(`${amount} با ${method} ثبت شد ✓${unlinked}`, 'بازگردانی', () => _undoOpenSaleReceipts({ ids, reminders, dues, from }));
  } finally {
    _openSaleBusy = false;
  }
}

// دریافت‌ها حذف می‌شوند و یادآوری‌ای که با همین دریافت بسته یا جلو رفته بود به حال قبل برمی‌گردد.
async function _undoOpenSaleReceipts({ ids, reminders, dues, from }) {
  for (const id of ids) await window.api.payments.delete(id);
  const now = new Date().toISOString();
  for (const { row, before } of dues) {
    if (row.payment_due_date === before) continue;
    Object.assign(row, { payment_due_date: before, updated_at: now });
    if (!row.invoice_id) _enqueueDurableBusinessDelta('packages', row, 'upsert');
  }
  for (const { row, before } of reminders) {
    if (row.done === before.done && row.due_date_jalali === before.due_date_jalali) continue;
    Object.assign(row, { done: before.done, due_date_jalali: before.due_date_jalali, notified_levels: before.notified_levels || [], updated_at: now });
    _enqueueDurableBusinessDelta('reminders', row, 'upsert');
  }
  _save(true, { urgent: true });
  showToast('دریافت برگردانده شد', 'success');
  await _refreshAfterOpenSale(from);
}

async function openOpenSaleDue(key) {
  if (!_canSettleOpenSales()) return;
  const state = _openSaleState(key);
  if (!state) return _refreshAfterOpenSale('register');
  const today = formatJalali(...todayJalali());
  const [week, month] = [7, 30].map(days => _invoiceDueFromDate(today, days));
  const choice = await _tpDialog({
    title: 'نسیه است — سررسید پرداخت',
    message: `${_openSaleCustomer(state)} · مانده ${fmt(state.need)} ${state.currency}`,
    buttons: [
      { label: `۷ روز دیگر (${DateService.disp(week)})`, value: week, primary: true },
      { label: `۳۰ روز دیگر (${DateService.disp(month)})`, value: month },
      { label: 'انتخاب تاریخ…', value: 'pick' },
      { label: 'انصراف', value: 'cancel' },
    ],
    extraClass: 'tp-dialog-menu',
  });
  if (!choice || choice === 'cancel') return;
  if (choice !== 'pick') return saveOpenSaleDue(key, choice);
  openModal('سررسید پرداخت', `<p class="tp-field-hint">${escapeHtml(_openSaleCustomer(state))} · ${escapeHtml(_openSaleTitle(state))}</p>
    <div class="form-group">${calendarDateFieldHtml('open-sale-due', week, 'سررسید پرداخت', false)}</div>`, [
    { label: 'ثبت سررسید', cls: 'btn-primary', action: `saveOpenSaleDue('${state.key}')` },
    { label: 'بازگشت', cls: 'btn-ghost', action: `openDailyRegisterModal('${_dailyRegisterRange}')` },
  ]);
  initDatePickers();
}

async function saveOpenSaleDue(key, date = '') {
  if (_openSaleBusy || !_canSettleOpenSales()) return;
  const due = String(date || readCalendarDateField('open-sale-due') || '').trim();
  _openSaleBusy = true;
  try {
    if (!await _openSaleDataReady()) return;
    const state = _openSaleState(key);
    if (!state || state.due) {
      showToast(state ? 'این فروش از قبل سررسید دارد' : 'این فروش دیگر مانده‌ای ندارد', 'info');
      return await _refreshAfterOpenSale('register', true);
    }
    if (!_jalaliKey(due) || _jalaliKey(due) < _jalaliKey(state.date)) return showToast('سررسید باید یک تاریخ معتبر و بعد از تاریخ فروش باشد', 'error');
    if (state.invoiceId) {
      // فاکتور قطعی روی سرور قفل است؛ فقط خود سرور می‌تواند سررسیدِ خالی را پر کند.
      try {
        await _syncToServer();
        const result = await _requestInvoiceAction('set-due', { id: state.invoiceId, due_date_jalali: due });
        await _acceptInvoiceAction(result);
        for (const row of _openSaleMembers(key)) row.payment_due_date = result.invoice.due_date_jalali;
        _save(false, { scheduleServerSync: false });
      } catch (error) {
        return showToast(error.message === 'offline' ? 'برای ثبت سررسید فاکتور قطعی، اتصال اینترنت لازم است' : _invoiceError(error), 'error');
      }
    } else {
      for (const [i, sale] of state.members.entries()) {
        if (!(state.states[i]?.left > 0)) continue;
        await window.api.packages.update({ id: sale.id, total_amount: sale.total_amount, ...(sale.unit_price != null ? { unit_price: sale.unit_price } : {}), payment_due_date: due });
      }
    }
    showToast(`نسیه با سررسید ${DateService.disp(due)} ثبت شد ✓`, 'success');
    await _refreshAfterOpenSale('register', true);
  } finally {
    _openSaleBusy = false;
  }
}

async function returnOpenSale(key) {
  if (!_canSettleOpenSales()) return;
  const state = _openSaleState(key);
  if (!state) return _refreshAfterOpenSale('register');
  const saleId = state.invoiceId ? null : await _pickOpenSaleItem(state, 'کدام قلم مرجوع شده؟');
  if (!state.invoiceId && !saleId) return;
  const range = _dailyRegisterRange;
  window._tpPendingModalBack = { label: 'بازگشت به بستن صندوق', fn: () => openDailyRegisterModal(range) };
  if (state.invoiceId) await openInvoiceDetail(state.invoiceId);
  else openSaleReturnModal(saleId);
}

// ── بستن صندوق: پول شمرده‌شده هر روز ──
// هر بستن یک ردیف تازه است و ردیف قبلی عوض نمی‌شود؛ آخرین بستن هر روز معتبر است و قبلی‌ها در تاریخچه می‌مانند.
// همکاری که «مدیریت مالی» ندارد هزینه‌ها و انتقال‌ها را نمی‌بیند؛ فقط می‌شمارد و کسری یا اضافه را مدیر می‌بیند.
const _REGISTER_CLOSE_DOCS = ['financial_accounts', 'account_transfers', 'loans'];
let _registerCloseBusy = false;
function _canCloseRegister() { return _teamPerm('payments') && _tpPartLoaded('register_closings'); }
function _canSeeRegisterGap() { return _teamCan('dashboard') && _teamCanSeeFinanceAmounts(); }
function _registerDayKey(range) { return _jalaliKey(_dailyRegisterDatePredicate(range).sub); }
// با داده ناقص، کسری ساختگی نشان داده نمی‌شود.
function _registerCashReady() {
  const parts = ['payments', 'expenses'];
  return _canSeeRegisterGap() && _REGISTER_CLOSE_DOCS.every(_tpPartLoaded) &&
    (parts.every(key => _businessPartCompleteAndFresh(key)) || _tpLocalPartsWhole(parts, { exact: true }));
}

// فقط پول نقد واقعی: حساب نوع «صندوق»، یا روش «نقدی» وقتی حسابی انتخاب نشده است.
function _registerCashMoves(match) {
  const main = _mainCurrency();
  const accounts = new Map((_db.financial_accounts || []).map(a => [String(a.id), (a.type || 'other') === 'cash' && (a.currency || main) === main]));
  const cash = (accountId, method) => (accounts.has(String(accountId ?? '')) ? accounts.get(String(accountId)) : /نقد|cash/i.test(String(method || '')));
  const mine = (row, date, doc = row) => (row.currency || main) === main && match(date, doc);
  const out = { received: 0, paid: 0, moved: 0 };
  for (const p of _db.payments || []) {
    if (!p || (p.cheque && (Number(p.cheque.status || 0) !== 1 || p.cheque.handed_off)) || !mine(p, p.date_jalali || p.date) || !cash(p.account_id, p.method)) continue;
    const amount = Number(p.amount || 0);
    if (amount > 0) out.received += amount; else out.paid -= amount;
  }
  for (const e of _db.expenses || []) {
    if (!e || e.cheque_handoff || (e.cheque && Number(e.cheque.status || 0) !== 1) || !mine(e, e.date_jalali || e.date) || !cash(e.account_id, e.payment_method)) continue;
    out.paid += Number(e.amount || 0);
  }
  for (const loan of _db.loans || []) for (const p of loan.payments || []) {
    if (mine(loan, p.date_jalali, p) && accounts.get(String(p.account_id))) out.paid += Number(p.amount || 0);
  }
  for (const t of _db.account_transfers || []) {
    if (!t || !match(t.date_jalali, t)) continue;
    out.moved += (accounts.get(String(t.to_account_id)) ? 1 : 0) * Number(t.amount || 0) - (accounts.get(String(t.from_account_id)) ? 1 : 0) * Number(t.amount || 0);
  }
  Object.keys(out).forEach(key => { out[key] = Math.round(out[key] * 100) / 100; });
  out.net = Math.round((out.received - out.paid + out.moved) * 100) / 100;
  return out;
}

const _registerRows = () => (_db.register_closings || []).filter(row => row && row.id != null && _jalaliKey(row.date_jalali))
  .sort((a, b) => _jalaliKey(b.date_jalali) - _jalaliKey(a.date_jalali) || String(b.closed_at).localeCompare(String(a.closed_at)));
const _registerClosingsOf = dayKey => _registerRows().filter(row => _jalaliKey(row.date_jalali) === dayKey);

// آنچه باید در صندوق باشد، با سندهای همین لحظه؛ changed یعنی بعد از بستن، سندی از آن روز عوض شده است.
function _registerGap(row) {
  const key = _jalaliKey(row.date_jalali);
  const round = n => Math.round(n * 100) / 100;
  const expected = round(Number(row.opening || 0) + _registerCashMoves(d => _jalaliKey(d) === key).net);
  // شمارش همکار «باید باشد» ندارد؛ آنجا سندهایی که بعد از بستن ساخته شده‌اند حساب می‌شوند.
  const changed = row.expected == null ? _registerCashMoves((d, doc) => _jalaliKey(d) === key && String(doc?.created_at || '') > String(row.closed_at || '')).net : round(expected - Number(row.expected));
  return { expected, gap: round(Number(row.counted || 0) - expected), changed };
}

// نقد اول روز از آخرین شمارش پیش از آن روز. روزهای بسته‌نشده و سندهای بعد از بستن قبلی هم حساب می‌شوند.
function _registerOpening(dayKey, ready = _registerCashReady()) {
  const last = _registerRows().find(row => _jalaliKey(row.date_jalali) < dayKey);
  if (!last) return { amount: null, last: null };
  const lastKey = _jalaliKey(last.date_jalali);
  if (ready) {
    const between = _registerCashMoves(d => { const k = _jalaliKey(d); return k > lastKey && k < dayKey; }).net;
    return { amount: Math.round((Number(last.counted || 0) + between + _registerGap(last).changed) * 100) / 100, last };
  }
  return { amount: _jalaliDayNum(String(dayKey).replace(/^(\d+)(\d\d)(\d\d)$/, '$1/$2/$3')) - _jalaliDayNum(last.date_jalali) === 1 ? Number(last.counted || 0) : null, last };
}

function _registerGapHtml(gap, cur) {
  return gap === 0 ? '<strong class="dreg-gap is-ok">✓ برابر است</strong>'
    : `<strong class="dreg-gap ${gap < 0 ? 'is-short' : 'is-over'}">${gap < 0 ? 'کسری' : 'اضافه'} ${fmt(Math.abs(gap))} ${escapeHtml(cur)}</strong>`;
}
function _registerWhen(row) {
  // مثل «امروز»، با منطقه زمانی حساب؛ نه ساعت مرورگر.
  const at = new Date(row.closed_at);
  return Number.isNaN(at.getTime()) ? '' : at.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: _appTimeZone() });
}

function _registerCloseHtml(range) {
  if (range !== 'today' && range !== 'yesterday') return '';
  if (!_teamPerm('payments') && !_canSeeRegisterGap()) return '';
  if (!_tpPartLoaded('register_closings')) return '<p class="tp-field-hint" id="dreg-close">وضعیت بستن صندوق هنوز نرسیده؛ اینترنت را بررسی کن و «بروزرسانی» را بزن.</p>';
  const rows = _registerClosingsOf(_registerDayKey(range));
  const any = _registerRows().length;
  const day = range === 'today' ? 'امروز' : 'دیروز';
  const button = (label, cls) => (_canCloseRegister() ? `<button type="button" class="btn ${cls} btn-sm" onclick="openRegisterClose('${range}')">${label}</button>` : '');
  const history = any ? '<button type="button" class="btn btn-ghost btn-sm" onclick="openRegisterClosings()">بستن‌های قبلی</button>' : '';
  if (!rows.length) return `<div class="dreg-close" id="dreg-close"><div><strong>صندوق ${day} هنوز بسته نشده</strong><small>پول نقد را بشمار و ثبت کن.</small></div><div class="dreg-close-actions">${button('🔒 بستن صندوق', 'btn-primary')}${history}</div></div>`;
  const row = rows[0];
  const cur = _moneyCurrency(row.currency);
  const state = _registerCashReady() ? _registerGap(row) : null;
  return `<div class="dreg-close is-closed" id="dreg-close"><div><strong>🔒 صندوق ${day} بسته شد</strong>
      <small>ساعت ${_registerWhen(row)}${row.closed_by ? ` · ${escapeHtml(row.closed_by)}` : ''}${rows.length > 1 ? ` · ${fa(rows.length)} بار بسته شده` : ''}</small>
      <span>شمرده‌شده <b>${fmt(row.counted)} ${escapeHtml(cur)}</b>${state ? ` · ${_registerGapHtml(state.gap, cur)}` : ''}</span>
      ${state?.changed ? `<small class="dreg-close-warn">⚠️ بعد از بستن، نقد این روز ${fmt(Math.abs(state.changed))} ${escapeHtml(cur)} ${state.changed > 0 ? 'بیشتر' : 'کمتر'} شده است. اگر لازم است دوباره بشمار.</small>` : ''}
      ${row.note ? `<small>یادداشت: ${escapeHtml(row.note)}</small>` : ''}</div>
    <div class="dreg-close-actions">${button('دوباره بستن', 'btn-ghost')}${history}</div></div>`;
}

function openRegisterClose(range = 'today') {
  if (!_canCloseRegister() || !['today', 'yesterday'].includes(range)) return showToast('برای بستن صندوق، دسترسی دریافت و بارگیری کامل داده لازم است.', 'error');
  const scope = _dailyRegisterDatePredicate(range);
  const key = _jalaliKey(scope.sub);
  const ready = _registerCashReady();
  const previous = _registerClosingsOf(key)[0];
  const auto = _registerOpening(key, ready);
  const opening = previous ? Number(previous.opening || 0) : auto.amount;
  const cur = _mainCurrency();
  const open = _dailyRegisterOpenSales(scope).rows.length;
  const moves = ready ? _registerCashMoves(scope.match) : null;
  const money = (id, label, value, hint) => `<div class="form-group"><label class="form-label" for="${id}">${label} (${escapeHtml(cur)}) *</label>
    <input class="form-input" id="${id}" inputmode="decimal" autocomplete="off" value="${value == null ? '' : fmt(value)}" placeholder="۰" oninput="_registerClosePreview()" onblur="_registerMoneyBlur(this)"><span class="tp-field-hint">${hint}</span></div>`;
  openModal(`🔒 بستن صندوق ${range === 'today' ? 'امروز' : 'دیروز'} — ${escapeHtml(scope.sub)}`, `<div id="reg-close" data-day="${key}" data-range="${range}" data-net="${moves ? moves.net : ''}" data-auto="${auto.amount == null ? '' : auto.amount}">
    ${open ? `<p class="dreg-close-warn">⚠️ ${fa(open)} فروش این روز هنوز باز است. اگر پولش نقد رسیده، اول همان را تسویه کن.</p>` : ''}
    <div class="form-grid">
      ${money('reg-opening', 'نقد اول روز در صندوق', opening, previous ? 'از بستن قبلی همین روز' : auto.last && auto.amount != null ? `از شمارش ${escapeHtml(auto.last.date_jalali)}؛ اگر فرق دارد اصلاح کن` : 'پولی که پیش از اولین فروش در صندوق بود')}
      ${money('reg-counted', 'پول نقد شمرده‌شده', null, 'همه پول داخل صندوق، همراه نقد اول روز')}
      <div class="form-group full"><label class="form-label" for="reg-note">یادداشت (اختیاری)</label><input class="form-input" id="reg-note" maxlength="300" autocomplete="off" placeholder="مثلاً علت کسری یا اضافه"></div>
    </div>
    ${moves ? `<div class="dreg-close-sum"><div class="detail-row"><span>دریافت نقدی</span><strong>${fmt(moves.received)}</strong></div>
      <div class="detail-row"><span>پرداخت نقدی</span><strong>${fmt(moves.paid)}</strong></div>
      ${moves.moved ? `<div class="detail-row"><span>انتقال ${moves.moved > 0 ? 'به' : 'از'} صندوق</span><strong>${fmt(Math.abs(moves.moved))}</strong></div>` : ''}
      <div class="detail-row"><span>باید در صندوق باشد</span><strong id="reg-expected">—</strong></div>
      <div class="detail-row"><span>نتیجه</span><span id="reg-gap" aria-live="polite">—</span></div></div>`
    : `<p class="tp-field-hint">${_canSeeRegisterGap() ? 'داده‌های نقدی کامل نرسیده؛ کسری یا اضافه بعد از کامل شدن داده نشان داده می‌شود.' : 'فقط پول را بشمار و بنویس؛ کسری یا اضافه را مدیر می‌بیند.'}</p>`}
    <p class="tp-field-hint">اگر پولی از صندوق برداشته‌ای، اول هزینه یا انتقالش را با حساب صندوق ثبت کن. بستن صندوق جلوی ثبت سند تازه را نمی‌گیرد.</p>
  </div>`, [{ label: '🔒 ثبت و بستن صندوق', cls: 'btn-primary', action: 'saveRegisterClose()' }, { label: 'بازگشت', cls: 'btn-ghost', action: `openDailyRegisterModal('${range}')` }]);
  _registerClosePreview();
}
function _registerMoneyBlur(input) { const n = _receiptAmountNumber(input.value); if (String(input.value).trim() && n >= 0) input.value = fmt(n); }
function _registerMoneyValue(id) {
  const raw = String(document.getElementById(id)?.value || '').trim();
  const n = raw ? _receiptAmountNumber(raw) : NaN;
  return n >= 0 && Number.isFinite(n) ? n : null;
}
function _registerClosePreview() {
  const box = document.getElementById('reg-close');
  const expectedEl = document.getElementById('reg-expected');
  if (!box || !expectedEl) return;
  const opening = _registerMoneyValue('reg-opening'), counted = _registerMoneyValue('reg-counted');
  const cur = _mainCurrency();
  const expected = opening == null ? null : Math.round((opening + Number(box.dataset.net)) * 100) / 100;
  expectedEl.textContent = expected == null ? '—' : `${fmt(expected)} ${cur}`;
  document.getElementById('reg-gap').innerHTML = expected == null || counted == null ? '—' : _registerGapHtml(Math.round((counted - expected) * 100) / 100, cur);
}

// ردیف تازه یا متن خطا. ساعت عقب دستگاه نباید بستن تازه را پشت بستن قبلی همان روز ببرد.
function _registerCloseRow({ day, opening, counted, note, auto, expected }, now = new Date().toISOString()) {
  if (opening == null) return 'نقد اول روز را بنویس؛ اگر صندوق خالی بود صفر بزن';
  if (counted == null) return 'پول شمرده‌شده را بنویس؛ اگر صندوق خالی است صفر بزن';
  const last = _registerClosingsOf(_jalaliKey(day))[0];
  const at = last?.closed_at >= now ? new Date(Date.parse(last.closed_at) + 1).toISOString() : now;
  return { id: 'rc' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), date_jalali: day, opening, counted, expected, currency: _mainCurrency(),
    ...(auto != null && auto !== opening ? { opening_auto: auto } : {}), note: String(note || '').trim().slice(0, 300),
    closed_by: String(_sbUser?.name || _teamEmail() || _sbUser?.email || '').trim(), closed_at: at, created_at: at, updated_at: at };
}
async function saveRegisterClose() {
  const box = document.getElementById('reg-close');
  if (!box || _registerCloseBusy || !_canCloseRegister()) return;
  _registerCloseBusy = true;
  try {
    const range = box.dataset.range;
    // نیمه‌شب گذشته و پنجره باز مانده: «امروز»ِ پنجره، دیروز شده است.
    const day = ['today', 'yesterday'].map(key => _dailyRegisterDatePredicate(key).sub).find(date => String(_jalaliKey(date)) === box.dataset.day);
    if (!day) { showToast('روز عوض شده است؛ پنجره را دوباره باز کن', 'error'); return; }
    const key = _jalaliKey(day);
    const opening = _registerMoneyValue('reg-opening');
    const expected = opening != null && _registerCashReady() ? Math.round((opening + _registerCashMoves(d => _jalaliKey(d) === key).net) * 100) / 100 : null;
    const row = _registerCloseRow({ day, opening, counted: _registerMoneyValue('reg-counted'), note: document.getElementById('reg-note')?.value, auto: box.dataset.auto === '' ? null : Number(box.dataset.auto), expected });
    if (typeof row === 'string') { showToast(row, 'error'); return; }
    _db.register_closings = (_db.register_closings || []).concat(row);
    _enqueueDurableBusinessDelta('register_closings', row, 'upsert');
    _save(true, { urgent: true });
    showToast('صندوق بسته شد ✓', 'success');
    await openDailyRegisterModal(day === _dailyRegisterDatePredicate('today').sub ? 'today' : range === 'today' ? 'yesterday' : range);
  } finally { _registerCloseBusy = false; }
}

function openRegisterClosings() {
  if (!_teamPerm('payments') && !_canSeeRegisterGap()) return;
  const days = new Map();
  _registerRows().forEach(row => { const key = _jalaliKey(row.date_jalali); days.set(key, [...(days.get(key) || []), row]); });
  const ready = _registerCashReady();
  const owner = !_isTeamGuest();
  const line = (row, old) => {
    const cur = _moneyCurrency(row.currency);
    const state = ready ? _registerGap(row) : null;
    return `<div class="dreg-hist-row${old ? ' is-old' : ''}"><div><strong>${old ? 'بستن قبلی همین روز' : escapeHtml(row.date_jalali)}</strong><small>ساعت ${_registerWhen(row)}${row.closed_by ? ` · ${escapeHtml(row.closed_by)}` : ''}</small>
      ${ready && row.opening_auto != null ? `<small class="dreg-close-warn">نقد اول روز دستی عوض شده: ${fmt(row.opening_auto)} ← ${fmt(row.opening)}</small>` : ''}${row.note ? `<small>${escapeHtml(row.note)}</small>` : ''}</div>
      <div><span>${fmt(row.counted)} ${escapeHtml(cur)}</span>${state ? _registerGapHtml(state.gap, cur) : ''}${owner ? `<button type="button" class="btn btn-ghost btn-sm" aria-label="حذف بستن ${escapeAttr(row.date_jalali)}" onclick="deleteRegisterClose('${_tpOnclickStr(String(row.id))}')">حذف</button>` : ''}</div></div>`;
  };
  const list = [...days.values()].slice(0, 60);
  openModal('🔒 بستن‌های صندوق', list.length ? `<div class="dreg-hist">${list.map(rows => line(rows[0]) + rows.slice(1).map(row => line(row, true)).join('')).join('')}</div>` : '<div class="empty">هنوز صندوقی بسته نشده است.</div>',
    [{ label: 'بازگشت به صندوق', cls: 'btn-ghost', action: `openDailyRegisterModal('${_dailyRegisterRange}')` }]);
}
async function deleteRegisterClose(id) {
  const row = (_db.register_closings || []).find(item => String(item?.id) === String(id));
  if (!row || _isTeamGuest() || !_tpPartLoaded('register_closings') || !await tpConfirm(`بستن صندوق ${row.date_jalali} حذف شود؟ دریافت‌ها و هزینه‌ها عوض نمی‌شوند.`)) return;
  return _tpUndoableDelete({ label: 'بستن صندوق حذف شد', collections: ['register_closings'], refresh: () => openRegisterClosings(), run() {
    _recordDeletedItems('register_closings', id);
    _db.register_closings = _db.register_closings.filter(item => String(item?.id) !== String(id));
    _enqueueDurableBusinessDelta('register_closings', row, 'delete');
    _save(true, { urgent: true });
    openRegisterClosings();
  } });
}
// همان لحظه‌ای که سندی نقد یک روز بسته‌شده را عوض کند. هر تغییر یک بار گفته می‌شود؛ آخرین عدد گفته‌شده روی همین دستگاه می‌ماند.
// همکاری که کسری را نمی‌بیند فقط خبردار می‌شود، بدون مبلغ.
async function _registerLateNotice() {
  const sees = _canSeeRegisterGap();
  if (sees) { try { await Promise.all([_ensureDocumentParts(_REGISTER_CLOSE_DOCS), _ensureCompleteBusinessParts(['payments', 'expenses'])]); } catch (e) { /* آفلاین */ } }
  const ready = _registerCashReady();
  for (const range of ['today', 'yesterday']) {
    const key = _registerDayKey(range);
    const row = _registerClosingsOf(key)[0];
    if (!row) continue;
    const changed = ready ? _registerGap(row).changed
      : _registerCashMoves((d, doc) => _jalaliKey(d) === key && String(doc?.created_at || '') > String(row.closed_at || '')).net;
    const store = `tp_register_late:${row.id}:${ready ? 'all' : 'seen'}`;
    let told = 0;
    try { told = Number(localStorage.getItem(store)) || 0; } catch (e) { /* فقط یادآوری تکراری */ }
    if (changed === told) continue;
    try { localStorage.setItem(store, String(changed)); } catch (e) { /* همان */ }
    if (!changed) continue;
    const day = range === 'today' ? 'امروز' : 'دیروز';
    const text = sees && ready
      ? `⚠️ نقد صندوق ${day} ${fmt(Math.abs(changed))} ${_moneyCurrency(row.currency)} ${changed > 0 ? 'بیشتر' : 'کمتر'} از زمان بستن است (ساعت ${_registerWhen(row)} بسته شد).`
      : `⚠️ صندوق ${day} ساعت ${_registerWhen(row)} بسته شده و بعد از آن پول نقد ثبت شد. لازم است دوباره شمرده شود.`;
    _tpShowActionToast(text, 'دیدن صندوق', () => openDailyRegisterModal(range), 9000)?.classList?.add('tp-undo-long');
  }
}
// خط‌های بستن برای متن کپی و فیش چاپی
function _registerCloseLines(range) {
  const row = ['today', 'yesterday'].includes(range) ? _registerClosingsOf(_registerDayKey(range))[0] : null;
  if (!row) return [];
  const gap = _registerCashReady() ? _registerGap(row).gap : null;
  return [['پول نقد شمرده‌شده', `${fmt(row.counted)} ${_moneyCurrency(row.currency)}`],
    ...(gap == null ? [] : [[gap < 0 ? 'کسری صندوق' : gap > 0 ? 'اضافه صندوق' : 'نتیجه شمارش', gap ? `${fmt(Math.abs(gap))} ${_moneyCurrency(row.currency)}` : 'برابر است']]),
    ['بسته شد', [_registerWhen(row), row.closed_by].filter(Boolean).join(' · ')]];
}

async function openDailyRegisterModal(range = 'today') {
  if (typeof _teamPerm === 'function' && !_teamPerm('payments') && !_teamPerm('dashboard')) {
    showToast('دسترسی گزارش صندوق ندارید', 'error');
    return;
  }
  _dailyRegisterRange = ['today', 'yesterday', 'week', 'month'].includes(range) ? range : 'today';
  await _ensureCostParts();
  const canSettle = typeof _teamPerm !== 'function' || _teamPerm('payments');
  await _ensureCompleteBusinessParts(['packages', 'payments', 'expenses', 'invoices', 'purchases', ...(canSettle ? ['students'] : [])]);
  try {
    await _ensureOptionalPart('register_closings');
    if (_canSeeRegisterGap()) await _ensureDocumentParts(_REGISTER_CLOSE_DOCS);
  } catch (e) { /* آفلاین: گزارش می‌آید و وضعیت بستن گفته می‌شود */ }
  const r = _computeDailyRegisterReport(_dailyRegisterRange);
  r.closing = _registerCloseLines(_dailyRegisterRange);
  const openSales = canSettle ? _splitWalkInOpenSales(_dailyRegisterOpenSales(_dailyRegisterDatePredicate(_dailyRegisterRange))) : null;
  const openSalesHtml = canSettle ? _dailyRegisterOpenHtml(openSales.others) : '';
  const walkInHtml = canSettle ? _dailyRegisterWalkInHtml(openSales, _dailyRegisterRange) : '';
  _dailyRegisterLastReport = r;
  const canSeeProfit = typeof _canViewFinanceMargin === 'function' ? _canViewFinanceMargin() : (typeof _teamCanSeeFinanceAmounts !== 'function' || _teamCanSeeFinanceAmounts());
  const profitCardHtml = canSeeProfit && r.hasProfitData
    ? `<div class="dreg-kpi ${r.grossProfit >= 0 ? 'is-green' : 'is-red'}"><span>سود تقریبی فروش</span><strong>${fmt(r.grossProfit)} <small>${escapeHtml(r.cur)}</small></strong><em>سود روی خرید ${fa(r.profitMarginPct)}٪${r.unpricedItemsCount ? ` · ${fa(r.unpricedItemsCount)} قلم بدون قیمت خرید` : ''}</em></div>`
    : '';

  const chips = [
    ['today', 'امروز'],
    ['yesterday', 'دیروز'],
    ['week', '۷ روز اخیر'],
    ['month', 'این ماه'],
  ].map(([k, lbl]) => `<button type="button" class="chip ${k === _dailyRegisterRange ? 'active' : ''}" onclick="openDailyRegisterModal('${k}')">${lbl}</button>`).join('');

  const methodsHtml = r.methods.length
    ? r.methods.map(m => `<div class="dreg-mix-row">
        <div class="dreg-mix-head"><span>${escapeHtml(m.label)}</span><strong>${fmt(m.amount)} ${escapeHtml(r.cur)} <small>(${fa(m.pct)}٪)</small></strong></div>
        <div class="dreg-mix-bar"><i style="width:${Math.max(4, m.pct)}%"></i></div>
      </div>`).join('')
    : '<div class="tp-field-hint">هنوز دریافتی در این بازه ثبت نشده است.</div>';

  const accountsHtml = r.accounts.length
    ? `<div class="detail-section"><h3>🏦 تفکیک حساب‌های مالی</h3>${r.accounts.map(a =>
      `<div class="detail-row"><span>${escapeHtml(a.name)}</span><strong style="color:${a.amount >= 0 ? 'var(--green)' : 'var(--red)'}">${a.amount >= 0 ? '+' : '−'}${fmt(Math.abs(a.amount))} ${escapeHtml(r.cur)}</strong></div>`
    ).join('')}</div>` : '';

  const topHtml = r.topItems.length
    ? r.topItems.map((it, i) => `<div class="detail-row"><span>${fa(i + 1)}. <strong>${escapeHtml(it.name)}</strong> <small style="color:var(--text2)">(${fa(it.qty)} ${escapeHtml(it.unit || 'عدد')})</small></span><strong>${fmt(it.total)} ${escapeHtml(r.cur)}</strong></div>`).join('')
    : '<div class="tp-field-hint">هنوز فروشی در این بازه ثبت نشده است.</div>';

  openModal('🧾 بستن صندوق و گزارش روزانه', `
    <div class="dreg-top-bar" id="dreg-report">
      <div class="chip-bar" role="group" aria-label="بازه گزارش صندوق">${chips}</div>
      <span class="dreg-date-badge">${escapeHtml(r.dateSub)}</span>
    </div>
    ${_registerCloseHtml(_dailyRegisterRange)}
    ${walkInHtml}
    <div class="dreg-kpi-grid">
      <div class="dreg-kpi"><span>فروش کل</span><strong>${fmt(r.salesTotal)} <small>${escapeHtml(r.cur)}</small></strong><em>${fa(r.salesCount)} سفارش${r.returnsTotal > 0 ? ` · پس از کسر ${fmt(r.returnsTotal)} مرجوعی` : ''}</em></div>
      <div class="dreg-kpi is-green"><span>وصولی نقد و کارت</span><strong>${fmt(r.receivedTotal)} <small>${escapeHtml(r.cur)}</small></strong><em>دریافتی قطعی${r.handoffChequeTotal > 0 ? ` · چک واگذارشده (غیرنقدی): ${fmt(r.handoffChequeTotal)}` : ''}</em></div>
      <div class="dreg-kpi is-amber"><span>${r.pendingChequeTotal > 0 ? 'چک در جریان' : 'مانده نسیه بازه'}</span><strong>${fmt(r.pendingChequeTotal || r.creditOrUnpaid)} <small>${escapeHtml(r.cur)}</small></strong><em>${r.pendingChequeCount ? `${fa(r.pendingChequeCount)} چک در جریان${r.creditOrUnpaid > 0 ? ` · نسیه بازه: ${fmt(r.creditOrUnpaid)}` : ''}` : 'مانده فروش این بازه'}</em></div>
      <div class="dreg-kpi ${r.netRegister >= 0 ? 'is-net' : 'is-red'}"><span>خالص دخل صندوق</span><strong>${fmt(r.netRegister)} <small>${escapeHtml(r.cur)}</small></strong><em>${r.expenseTotal || r.refundTotal ? `پس از کسر ${fmt(r.expenseTotal + r.refundTotal)}` : 'بدون هزینه/استرداد'}</em></div>
      ${profitCardHtml}
    </div>
    ${openSalesHtml}
    <div class="detail-section">
      <h3>💳 تفکیک روش دریافت</h3>
      <div class="dreg-mix-list">${methodsHtml}</div>
    </div>
    ${accountsHtml}
    <div class="detail-section">
      <h3>🔥 پرفروش‌ترین کالاها و خدمات</h3>
      ${topHtml}
    </div>
  `, [
    { label: '📋 کپی گزارش شبانه', cls: 'btn-primary', action: 'copyDailyRegisterReport()' },
    { label: '🖨 چاپ فیش صندوق', cls: 'btn-ghost', action: 'printDailyRegisterReport()' },
    { label: '🔄 بروزرسانی', cls: 'btn-ghost', action: `openDailyRegisterModal('${_dailyRegisterRange}')` },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ], { overlayClass: 'fam-sum-modal' });
}

async function copyDailyRegisterReport() {
  if (!_dailyRegisterLastReport) return;
  try {
    await navigator.clipboard.writeText(_dailyRegisterPlainText(_dailyRegisterLastReport));
    showToast('گزارش بستن صندوق کپی شد ✓', 'success');
  } catch { showToast('کپی انجام نشد', 'error'); }
}

function printDailyRegisterReport() {
  if (!_dailyRegisterLastReport) return;
  const popup = window.open('', '_blank', 'width=420,height=680');
  if (!popup) return showToast('مرورگر پنجره چاپ را مسدود کرد', 'error');
  popup.opener = null;
  popup.document.open();
  popup.document.write(_dailyRegisterPrintHtml(_dailyRegisterLastReport));
  popup.document.close();
  popup.focus();
  setTimeout(() => { if (!popup.closed) popup.print(); }, 300);
}

// The balances tab opens with its own totals, so the strip is left out there.
function salesSummaryHtml(tab) {
  if (tab === 'families' || !_teamPerm('payments')) return '';
  const last = window._salesSummary;
  const active = typeof _salesSummaryActiveTarget === 'function' ? _salesSummaryActiveTarget() : '';
  return `<div class="sales-summary" id="sales-summary" role="group" aria-label="${_invoiceText('خلاصه فروش و دریافت', 'Sales summary')}">${
    last && last.workspace === window._activeDBKey && last.active === active ? last.html : salesSummaryInnerHtml(last && last.workspace === window._activeDBKey ? last.figures : null)}</div>`;
}

// Runs after the list is on screen. No figure is shown until all of its rows are on this device.
async function _fillSalesSummary() {
  if (!document.getElementById('sales-summary')) return;
  const keys = ['students', 'packages', 'payments'];
  const workspace = window._activeDBKey;
  const paint = () => {
    const box = document.getElementById('sales-summary');
    if (!box || workspace !== window._activeDBKey) return;
    _fillSaleStates();
    const figures = salesSummaryFigures();
    const active = typeof _salesSummaryActiveTarget === 'function' ? _salesSummaryActiveTarget() : '';
    const html = salesSummaryInnerHtml(figures);
    window._salesSummary = { workspace, active, figures, html };
    if (box.innerHTML !== html) box.innerHTML = html;
  };
  const fresh = () => keys.every(key => _businessPartCompleteAndFresh(key));
  if (fresh()) return paint();
  if (_tpLocalPartsWhole(keys)) paint();
  try { await _ensureCompleteBusinessParts(keys); } catch (e) { return; }
  if (fresh() || _tpLocalPartsWhole(keys)) paint();
}

// «تسویه» or what is left, on each single sale. Filled with the summary, once the receipts are here.
function saleStateHtml(sale, { left, pending, late, undecided }) {
  const t = _invoiceText;
  if (left <= 0) return `<span class="invoice-state invoice-state-settled">${t('تسویه', 'Paid')}</span>`;
  if (pending >= left) return `<span class="invoice-state invoice-state-cheque">${t('چک در جریان', 'Pending cheque')}</span>`;
  const key = undecided && _teamPerm('payments') ? _openSaleKey(sale) : '';
  const quickMethod = typeof _preferredReceiptMethod === 'function' ? _preferredReceiptMethod() : 'کارت‌به‌کارت';
  const netLeft = Math.max(0, left - pending);
  const badge = late
    ? `<span class="invoice-state receipt-bounced">${t('عقب‌افتاده', 'Overdue')}</span>`
    : (undecided ? `<span class="sale-undecided" title="${t('نه دریافتی دارد، نه چک، نه سررسید', 'No receipt, cheque or due date')}">${t('بلاتکلیف', 'Undecided')}</span>` : '');
  return `<div class="sale-state-stack">
    <div class="sale-state-top">${badge}<span class="sale-left-amount${late ? ' is-late' : ''}">${t('مانده', 'Left')} ${_moneyLabel(netLeft, sale.currency)}</span></div>
    <div class="sale-state-actions">
      <button type="button" class="sale-receive${late ? ' is-late' : ''}" onclick="openSaleReceipt(${Number(sale.id)})"><b>${t('دریافت', 'Receive')}</b></button>${key
        ? `<button type="button" class="sale-quick-settle" onclick="settleOpenSale('${key}','${quickMethod}')" title="${t('ثبت تسویه کامل با روش پیش‌فرض', 'Quick settle full amount')}">${t('⚡ تسویه سریع', '⚡ Quick settle')}</button>` : ''}
    </div>${pending > 0
      ? `<small class="receipt-pending">+ ${t('چک در جریان', 'pending cheque')} ${_moneyLabel(pending, sale.currency)}</small>` : ''}
  </div>`;
}

// What is left on a sale: { left, pending cheques, late, undecided }. Undecided: nothing received, no cheque and no due date. Null when it owes nothing by nature: no
// price, charged from a later date, or no customer. Each customer is worked out once per currency
// and kept until the sales or receipts change (_studentRelMaps is rebuilt then), a minute at most.
function _saleLeft(sale) {
  if (!sale || !((Number(sale.total_amount) || 0) + (Number(sale.initial_cost) || 0) > 0)) return null;
  const rel = _studentRelMaps();
  // The date is looked up once a minute, not once a sale.
  const minute = Math.floor(Date.now() / 60000);
  let cache = _saleLeft._cache;
  if (!cache || cache.rel !== rel || cache.minute !== minute) {
    cache = _saleLeft._cache = { rel, minute, today: _jalaliKey(_formatJalali(..._todayJalali())), done: new Map(), customers: new Map((_db.students || []).map(row => [String(row.id), row])) };
  }
  const currency = _moneyCurrency(sale.currency);
  const key = `${sale.student_id}|${currency}`;
  let states = cache.done.get(key);
  if (!states) {
    states = new Map();
    const customer = cache.customers.get(String(sale.student_id));
    for (const { p, left } of customer ? _saleBalances(customer, currency) : []) {
      const due = _jalaliKey(_packagePaymentDueDate(p));
      states.set(String(p.id), { left, pending: 0, late: left > 0 && due > 0 && due < cache.today,
        undecided: left > 0 && !due && !p.invoice_id && !p.opening_balance && left >= (Number(p.total_amount) || 0) + (Number(p.initial_cost) || 0) });
    }
    for (const payment of _rowsForStudent('payments', sale.student_id)) {
      const state = states.get(String(payment.package_id ?? ''));
      if (!state || _moneyCurrency(payment.currency) !== currency) continue;
      if (_receiptState(payment) === 'pending') state.pending += Number(payment.cheque.amount) || 0;
      if (_receiptState(payment) === 'pending' || Number(payment.amount) > 0) state.undecided = false;
    }
    cache.done.set(key, states);
  }
  return states.get(String(sale.id)) || null;
}

// A row of the list is one sale, or all the lines of an invoice while invoices have no view of their own.
const _saleFilters = {
  open: state => state.left > 0,
  overdue: state => state.late && state.left > state.pending,
  undecided: state => state.undecided,
  settled: state => state.left <= 0,
};
function _saleRowMatches(row, filter) {
  const states = (row.invoiceRows || row.saleGroupRows || [row]).map(_saleLeft).filter(Boolean);
  if (!states.length) return false;
  // A basket with a receipt or cheque on any of its lines is not undecided.
  return filter === 'settled' || filter === 'undecided' ? states.every(_saleFilters[filter]) : states.some(_saleFilters[filter]);
}

function _setSaleFilter(filter) {
  window._saleFilter = filter;
  _paymentsListShown.purchases = 0;
  return renderPayments(currentStudentAccountSearch());
}

function saleFilterChipsHtml(rows) {
  const t = _invoiceText;
  const active = _saleFilters[window._saleFilter] ? window._saleFilter : 'all';
  const counts = { all: rows.length };
  for (const key of Object.keys(_saleFilters)) counts[key] = rows.filter(row => _saleRowMatches(row, key)).length;
  const labels = { all: t('همه', 'All'), open: t('تسویه‌نشده', 'Open'), undecided: t('بلاتکلیف', 'Undecided'), overdue: t('سررسید گذشته', 'Overdue'), settled: t('تسویه', 'Paid') };
  return Object.keys(labels).filter(key => key === 'all' || key === active || counts[key]).map(key =>
    `<button type="button" class="chip ${key === active ? 'active' : ''}" aria-pressed="${key === active}" onclick="_setSaleFilter('${key}')">${labels[key]} ${fmt(counts[key])}</button>`).join('');
}

function saleOpenSumsHtml(rows) {
  const t = _invoiceText;
  const sum = (filter, amount) => {
    const sums = new Map();
    for (const sale of rows.flatMap(row => row.invoiceRows || row.saleGroupRows || [row])) {
      const state = _saleLeft(sale);
      const currency = _moneyCurrency(sale.currency);
      if (state && _saleFilters[filter](state)) sums.set(currency, (sums.get(currency) || 0) + amount(state));
    }
    return [...sums].sort(([a], [b]) => (b === _mainCurrency()) - (a === _mainCurrency()))
      .map(([currency, total]) => _moneyLabel(total, currency)).join(' + ');
  };
  const open = sum('open', state => state.left);
  const late = sum('overdue', state => state.left - state.pending);
  return (open ? `<span>${t('مانده تسویه‌نشده', 'Open balance')} <strong>${open}</strong></span>` : '') +
    (late ? `<span>${t('سررسید گذشته', 'Overdue')} <strong class="amount-debt">${late}</strong></span>` : '');
}

function _fillSaleStates() {
  const put = (box, html) => { if (box && box.innerHTML !== html) box.innerHTML = html; };
  const chips = document.getElementById('sale-state-chips');
  if (chips) {
    const rows = window._saleRowsInView || [];
    put(chips, saleFilterChipsHtml(rows));
    put(document.getElementById('sale-open-sums'), saleOpenSumsHtml(rows));
  }
  const slots = [...document.querySelectorAll('#content [data-sale-state]')];
  if (!slots.length) return;
  const sales = new Map((_db.packages || []).map(row => [String(row.id), row]));
  const conflicts = typeof _ownerSaleConflicts === 'function' ? _ownerSaleConflicts() : [];
  const marked = new Set(conflicts.flatMap(row => row.sales.filter(sale => sale.kind === 'package').map(sale => String(sale.id))));
  const mark = ids => (ids.some(id => marked.has(id))
    ? '<button type="button" class="sale-conflict-mark" onclick="openSaleConflicts()">⚠️ نیاز به تعیین تکلیف</button>' : '');
  for (const slot of slots) {
    const groupIds = (slot.dataset.saleGroupIds || '').split(',').filter(Boolean);
    if (groupIds.length > 1) {
      const members = groupIds.map(id => sales.get(id)).filter(Boolean);
      const states = members.map(_saleLeft).filter(Boolean);
      if (!states.length) { put(slot, mark(groupIds)); continue; }
      const combined = {
        left: states.reduce((a, s) => a + (Number(s.left) || 0), 0),
        pending: states.reduce((a, s) => a + (Number(s.pending) || 0), 0),
        late: states.some(s => s.late),
        undecided: states.every(s => s.undecided),
      };
      const lead = members.find((_, idx) => states[idx]?.left > 0) || members[0];
      put(slot, saleStateHtml(lead, combined) + mark(groupIds));
      continue;
    }
    const sale = sales.get(slot.dataset.saleState);
    const state = _saleLeft(sale);
    put(slot, (state ? saleStateHtml(sale, state) : '') + mark([slot.dataset.saleState]));
  }
}

function _saleConflictHtml(row) {
  const person = id => {
    const found = (_db.students || []).find(item => String(item.id) === String(id));
    return found ? [found.name, found.lname].filter(Boolean).join(' ') : 'مشتری حذف‌شده';
  };
  const seller = id => (id == null || id === '' ? '' : (_db.staff || []).find(item => String(item.id) === String(id))?.name || '');
  const time = iso => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? faDigits(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`) : ''; };
  const pt = (_db.package_types || []).find(item => String(item.id) === String(row.type_id));
  const unit = typeof _stockUnitLabel === 'function' ? _stockUnitLabel(pt) : 'عدد';
  const where = row.kind === 'stock' && activeWarehouses().length > 1 ? ` در ${escapeHtml(warehouseName(row.warehouse_id))}` : '';
  const head = row.kind === 'serial'
    ? `سریال <bdi dir="ltr">${escapeHtml(row.serial)}</bdi> به ${fa(row.sales.length)} مشتری فروخته شده`
    : `${fa(row.short)} ${escapeHtml(unit)} بیش از موجودی فروخته شده${where}`;
  const hint = row.kind === 'serial'
    ? 'ببین دستگاه واقعاً دست کدام مشتری است و فروش دیگر را مرجوع کن. اگر سریال اشتباه وارد شده، همان فروش را مرجوع و با سریال درست دوباره ثبت کن.'
    : 'اگر کالا واقعاً هست (مثلاً خریدش ثبت نشده)، موجودی را اصلاح کن؛ وگرنه فروشی را که تحویل نشده مرجوع کن.';
  const sales = row.sales.map(sale => {
    const meta = [sale.kind === 'invoice' ? `فاکتور ${fa(sale.number)}` : 'فروش تکی', _invoiceDisplayDate(sale.date), time(sale.at), escapeHtml(seller(sale.staff_id))].filter(Boolean).join(' · ');
    const action = sale.kind === 'invoice'
      ? (/^[\w-]+$/.test(sale.id) ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openInvoiceDetail('${sale.id}')">باز کردن فاکتور</button>` : '')
      : `<button type="button" class="btn btn-ghost btn-sm" onclick="openSaleReturnModal(${Number(sale.id)})">↩ مرجوعی</button>`;
    return `<div class="sale-conflict-sale"><div><b>${escapeHtml(person(sale.student_id))}</b><small>${meta}</small></div>${action}</div>`;
  }).join('');
  return `<section class="sale-conflict"><h3>${escapeHtml(row.label || 'کالا')}</h3><p class="sale-conflict-head">${head}</p>${sales}
    <p class="tp-field-hint">${hint}</p>${row.kind === 'stock' ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openStockAdjustModal(${Number(row.type_id)})">📦 اصلاح موجودی</button>` : ''}</section>`;
}

async function openSaleConflicts() {
  if (_teamAccessSession()) return showToast('تعیین تکلیف فروش‌ها فقط با مدیر است', 'error');
  await Promise.all([_ensureCompleteBusinessParts(['packages', 'invoices', 'students']), _ensureDocumentParts(['package_types', 'stock_moves', 'staff'])]);
  const rows = _ownerSaleConflicts();
  openModal('⚠️ فروش‌های نیازمند تعیین تکلیف', rows.slice(0, 50).map(_saleConflictHtml).join('')
    || '<p class="tp-field-hint">✓ فروش تکراری یا بیش از موجودی نیست.</p>', [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
}

function openSaleReceipt(id) {
  const sale = (_db.packages || []).find(row => String(row.id) === String(id));
  const state = sale && _saleLeft(sale);
  if (!state) return;
  openAddPayment(sale.student_id, sale.id, _moneyCurrency(sale.currency), Math.max(0, state.left - state.pending));
}

function openSalesSummary(target) {
  document.querySelectorAll('#tp-page-search input, #content .income-inline-search input').forEach(input => { input.value = ''; });
  if (target === 'debt') {
    // به جای انتقال به مدیریت مالی، همین‌جا فروش‌های تسویه‌نشده نمایش داده می‌شوند.
    _paymentsTab = 'purchases';
    _incomeQuickFilters.purchases = null;
    window._saleFilter = 'open';
    window._paymentsHistoryView = { ...(window._paymentsHistoryView || {}), studentId: '', range: 'all' };
  } else {
    _paymentsTab = target === 'sales' ? 'purchases' : 'payments';
    _incomeQuickFilters[_paymentsTab] = null;
    if (target === 'receipts') window._receiptFilter = 'all';
    else window._saleFilter = 'all';
    window._paymentsHistoryView = { ...(window._paymentsHistoryView || {}), studentId: '', range: 'this_month' };
  }
  _paymentsListRenderKey = '';
  return renderPayments('');
}

function accountCustomerTabsHtml(tab, search = '') {
  if (tab === 'reminders' || tab === 'families') {
    const canRem = typeof _teamPerm !== 'function' || _teamPerm('reminders');
    const canBal = typeof _teamPerm !== 'function' || _teamPerm('payments');
    return `
      <div class="payments-toolbar account-tabs-toolbar tp-page-head-bar">
        <div class="payments-segmented" role="tablist" aria-label="مطالبات و سررسیدها">
          ${canRem ? `<button class="${tab==='reminders'?'active':''}" role="tab" aria-selected="${tab==='reminders'}" onclick="_tpPaymentsTab('reminders')">🔔 یادآوری‌ها</button>` : ''}
          ${canBal ? `<button class="${tab==='families'?'active':''}" role="tab" aria-selected="${tab==='families'}" onclick="_tpPaymentsTab('families')">👤 مانده حساب‌ها</button>` : ''}
        </div>
        ${tab === 'families' ? familyAddButtonHtml() : ''}
      </div>`;
  }
  return `
    <div class="payments-toolbar account-tabs-toolbar tp-page-head-bar">
      <div class="payments-segmented" role="tablist" aria-label="فروش و دریافت">
        <button class="${tab==='purchases'?'active':''}" role="tab" aria-selected="${tab==='purchases'}" onclick="_tpPaymentsTab('purchases')">🛒 فروش‌ها</button>
        <button class="${tab==='payments'?'active':''}" role="tab" aria-selected="${tab==='payments'}" onclick="_tpPaymentsTab('payments')">💳 دریافتی‌ها</button>
      </div>
      ${salesRecordButtonsHtml()}
    </div>${salesSummaryHtml(tab)}`;
}

const _salesRanges = () => [['all', _invoiceText('همه تاریخ‌ها', 'All dates')], ['this_month', _invoiceText('این ماه', 'This month')],
  ['last_month', _invoiceText('ماه قبل', 'Last month')], ['last3', _invoiceText('۳ ماه اخیر', 'Last 3 months')], ['year', _invoiceText('امسال', 'This year')]];

function _toggleSalesMobileFilters(btn) {
  window._salesMobileFiltersOpen = !window._salesMobileFiltersOpen;
  const header = btn?.closest?.('.sales-header');
  if (header) header.classList.toggle('is-filters-open', !!window._salesMobileFiltersOpen);
  if (btn) btn.setAttribute('aria-expanded', window._salesMobileFiltersOpen ? 'true' : 'false');
}

// Shared top of the sales and receipts lists: name and add button, then filters, then sums.
function financeListHeaderHtml({ lead, add, search = '', placeholder = '', filters = '', sums = '', tools = '',
  searchHtml = incomeInlineSearchHtml(search, false, placeholder), dateRange = true, canAdd = _teamPerm('payments') }) {
  const range = window._paymentsHistoryView?.range || 'all';
  const activeFilterCount = (dateRange && range !== 'all' ? 1 : 0)
    + (window._paymentsHistoryView?.studentId ? 1 : 0)
    + (window._saleFilter && window._saleFilter !== 'all' ? 1 : 0)
    + (window._receiptFilter && window._receiptFilter !== 'all' ? 1 : 0)
    + (window._receiptMethodFilter && window._receiptMethodFilter !== 'all' ? 1 : 0);
  const filtersOpen = !!window._salesMobileFiltersOpen;
  return `<div class="table-header payments-history-header sales-header${filtersOpen ? ' is-filters-open' : ''}">
    ${searchHtml}
    ${lead}
    <button type="button" class="btn btn-ghost btn-sm sales-mobile-filter-btn${activeFilterCount ? ' is-active' : ''}" onclick="_toggleSalesMobileFilters(this)" aria-expanded="${filtersOpen ? 'true' : 'false'}">🎛 ${_invoiceText('فیلترها', 'Filters')}${activeFilterCount ? ` (${fa(activeFilterCount)})` : ''}</button>
    ${add && canAdd ? `<button class="btn btn-primary btn-sm sales-add" type="button" onclick="${add[0]}">+ ${add[1]}</button>` : ''}
    <div class="sales-filters">
      ${dateRange ? `<select class="form-select" aria-label="${_invoiceText('بازه تاریخ', 'Date range')}" onchange="_setSalesRange(this.value)">
        ${_salesRanges().map(([key, label]) => `<option value="${key}"${key === range ? ' selected' : ''}>${label}</option>`).join('')}</select>` : ''}
      ${filters}${tools}
    </div>
    ${sums ? `<div class="sales-sums">${sums}</div>` : ''}
  </div>`;
}

function _financeCustomerFilterHtml() {
  return `<select class="form-select" aria-label="${_invoiceText('فیلتر مشتری', 'Customer')}" onchange="_setPaymentsHistoryStudent(this.value)">${_paymentsHistoryStudentOptionsHtml()}</select>`;
}

function salesHeaderHtml(view, { search = '', filters = '', sums = '' } = {}) {
  const t = _invoiceText;
  const tab = (id, label) => `<button class="${view === id ? 'active' : ''}" role="tab" aria-selected="${view === id}" onclick="_setSalesView('${id}')">${label}</button>`;
  // Without the invoice module there is only one kind of sale, so no view switch.
  const split = _moduleEnabled('invoices');
  return financeListHeaderHtml({ search, filters, sums,
    lead: split ? `<div class="payments-segmented" role="tablist" aria-label="${t('نمای فروش', 'Sales view')}">
      ${tab('sales', t('فروش تکی', 'Single sales'))}${tab('invoices', t('فاکتورها', 'Invoices'))}
    </div>` : `<span class="title">${t('فروش‌ها', 'Sales')}</span>`,
    placeholder: view === 'invoices' ? t('نام مشتری، شماره یا کالا', 'Customer, number or product') : t('نام مشتری، کالا، بارکد یا شماره فیش', 'Customer, product, barcode or receipt #'),
    tools: `<button class="btn btn-ghost btn-sm sales-catalog" type="button" onclick="openServiceProductsCatalog()">${t('کالاها و خدمات', 'Goods and services')}</button>${
      view === 'sales' && _teamPerm('payments') ? `<button class="btn btn-ghost btn-sm sales-returns" type="button" onclick="openSaleReturns()">${t('↩ مرجوعی‌ها', '↩ Returns')}</button>` : ''}` });
}

// Only «settled» receipts are money in hand; a cheque counts after it clears.
function _receiptState(payment) {
  return payment.cheque ? ['pending', 'settled', 'bounced', 'returned'][Number(payment.cheque.status)] || 'pending' : 'settled';
}

function _receiptStateLabel(state) {
  const t = _invoiceText;
  return { settled: t('وصول‌شده', 'Received'), pending: t('چک در جریان', 'Pending cheques'), bounced: t('برگشتی', 'Bounced'), returned: t('عودت‌شده', 'Returned') }[state];
}

function _setReceiptFilter(state) {
  window._receiptFilter = state;
  _paymentsListRenderKey = '';
  return renderPayments(currentStudentAccountSearch());
}

function receiptSumsHtml(payments) {
  const sums = new Map();
  for (const payment of payments) {
    const state = _receiptState(payment);
    if (state === 'returned') continue;
    const amount = Number(state === 'settled' ? payment.amount : payment.cheque.amount) || 0;
    const currency = _moneyCurrency(payment.currency);
    if (!sums.has(state)) sums.set(state, new Map());
    sums.get(state).set(currency, (sums.get(state).get(currency) || 0) + amount);
  }
  return ['settled', 'pending', 'bounced'].filter(state => sums.has(state)).map(state =>
    `<span>${_receiptStateLabel(state)} <strong class="receipt-${state}">${[...sums.get(state)].map(([currency, sum]) => _moneyLabel(sum, currency)).join(' + ')}</strong></span>`).join('');
}

function _receiptMethodKey(p) {
  if (p?.cheque) return 'cheque';
  const m = String(p?.method || '').trim().toLowerCase();
  if (!m) return 'other';
  if (/چک|cheque/.test(m)) return 'cheque';
  if (/کارت[\u200c\s]?خوان|پوز|\bpos\b/.test(m)) return 'pos';
  if (/نقد|cash/.test(m)) return 'cash';
  if (/کارت|انتقال|حواله|واریز|شبا|بانک|card|transfer/.test(m)) return 'card';
  return 'other';
}

function _setReceiptMethodFilter(value) {
  window._receiptMethodFilter = ['card', 'pos', 'cash', 'cheque'].includes(value) ? value : 'all';
  _paymentsListRenderKey = '';
  renderPayments(currentStudentAccountSearch());
}

function receiptsHeaderHtml(payments, filter, search, methodFilter = 'all') {
  const t = _invoiceText;
  const methodCounts = { card: 0, pos: 0, cash: 0, cheque: 0 };
  for (const payment of payments) {
    const mk = _receiptMethodKey(payment);
    if (mk in methodCounts) methodCounts[mk]++;
  }
  const hasAnyMethod = Object.values(methodCounts).some(c => c > 0) || methodFilter !== 'all';
  const methodLabels = {
    card: t('کارت‌به‌کارت / انتقال', 'Bank transfer / card'),
    pos: t('کارت‌خوان', 'POS'),
    cash: t('نقدی', 'Cash'),
    cheque: t('چک', 'Cheque'),
  };
  const methodSelectHtml = hasAnyMethod ? `<select class="form-select sales-filter-select" aria-label="${t('روش دریافت', 'Payment method')}" onchange="_setReceiptMethodFilter(this.value)">
    <option value="all" ${methodFilter === 'all' ? 'selected' : ''}>${t('همه روش‌ها', 'All methods')}</option>
    ${Object.entries(methodLabels).filter(([k]) => methodCounts[k] > 0 || k === methodFilter).map(([k, lbl]) =>
      `<option value="${k}" ${methodFilter === k ? 'selected' : ''}>${lbl} (${fmt(methodCounts[k] || 0)})</option>`).join('')}
  </select>` : '';
  const scoped = methodFilter === 'all' ? payments : payments.filter(p => _receiptMethodKey(p) === methodFilter);
  const counts = { all: scoped.length };
  for (const payment of scoped) counts[_receiptState(payment)] = (counts[_receiptState(payment)] || 0) + 1;
  const chips = ['all', 'settled', 'pending', 'bounced', 'returned'].filter(key => key === 'all' || key === filter || counts[key]);
  return financeListHeaderHtml({ search, placeholder: t('نام مشتری یا شناسه چک', 'Customer or cheque ID'),
    lead: `<span class="title">${t('دریافتی‌ها', 'Receipts')}</span>`,
    filters: `${_financeCustomerFilterHtml()}${methodSelectHtml}<div class="chip-bar">${chips.map(key =>
      `<button type="button" class="chip ${key === filter ? 'active' : ''}" aria-pressed="${key === filter}" onclick="_setReceiptFilter('${key}')">${key === 'all' ? t('همه', 'All') : _receiptStateLabel(key)} ${fmt(counts[key] || 0)}</button>`).join('')}</div>`,
    sums: receiptSumsHtml(scoped) });
}

function _receiptAmountHtml(p) {
  return `<span class="amount receipt-${_receiptState(p)}">${_moneyLabel(p.cheque?.amount ?? p.amount, p.currency)}</span>`;
}

function _receiptMethodHtml(p) {
  const t = _invoiceText;
  if (!p.cheque) {
    const method = String(p.method || '').trim();
    return method ? `<span class="payment-method-chip">${escapeHtml(method)}</span>` : '';
  }
  const state = _receiptState(p);
  const due = _invoiceDisplayDate(p.cheque.due);
  const year = _invoiceDisplayDate(formatJalali(...todayJalali())).slice(0, 5);
  const label = [t('چک', 'Cheque'), p.cheque.handed_off ? t('واگذارشده', 'Handed over') : '',
    { settled: t('وصول‌شده', 'Cleared'), pending: t('در جریان', 'Pending'), bounced: t('برگشتی', 'Bounced'), returned: t('عودت‌شده', 'Returned') }[state],
    state === 'pending' && due ? (due.startsWith(year) ? due.slice(5) : due) : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="payment-method-chip receipt-cheque receipt-${state}" title="${t('جزئیات چک', 'Cheque details')}" onclick="openReceiptCheque(${Number(p.id)})">${escapeHtml(label)}</button>`;
}

function openReceiptCheque(id) {
  const payment = (_db.payments || []).find(row => Number(row.id) === Number(id));
  if (!payment?.cheque) return;
  const t = _invoiceText;
  const cheque = payment.cheque;
  const rows = [[t('مبلغ', 'Amount'), _moneyLabel(cheque.amount, payment.currency)], [t('وضعیت وصول', 'Status'), escapeHtml(CHEQUE_STATUS[cheque.status] || '')],
    ...(cheque.handoff_status ? [[t('واگذاری', 'Hand-over'), escapeHtml(CHEQUE_HANDOFF_STATUS[cheque.handoff_status] || '')]] : []),
    [t('صیاد', 'Sayad'), escapeHtml(CHEQUE_BANK_STATUS[cheque.sayad] || '')], [t('شناسه صیادی', 'Sayad ID'), `<bdi dir="ltr">${escapeHtml(cheque.sayad_id || '')}</bdi>`],
    [t('سررسید', 'Due date'), escapeHtml(_invoiceDisplayDate(cheque.due))], [t('تاریخ وصول', 'Cleared on'), escapeHtml(_invoiceDisplayDate(cheque.cleared))]];
  openModal(t('جزئیات چک', 'Cheque details'), rows.filter(row => row[1]).map(([label, value]) =>
    `<div class="detail-row"><span class="detail-key">${label}</span><span class="detail-val">${value}</span></div>`).join(''),
  [{ label: t('بستن', 'Close'), cls: 'btn-ghost', action: 'closeModal()' },
    ...(_teamPerm('payments') ? [{ label: t('ویرایش دریافت', 'Edit receipt'), cls: 'btn-primary', action: `closeModal();openEditPayment(${Number(id)})` }] : [])]);
}

function _setSalesRange(range) {
  _paymentsListShown.invoices = 0;
  return _setPaymentsHistoryRange(range);
}

// «فروش تکی + فاکتور = جمع» for the chosen dates, so neither view hides part of the sales.
function salesTotalHtml(packages, range = 'all') {
  const sums = new Map();
  for (const row of packages) {
    if (!_paymentsHistoryRangeMatch(row.start_date, range)) continue;
    const currency = _moneyCurrency(row.currency);
    if (!sums.has(currency)) sums.set(currency, { single: 0, invoice: 0 });
    sums.get(currency)[row.invoice_id ? 'invoice' : 'single'] += (Number(row.total_amount) || 0) + (Number(row.initial_cost) || 0);
  }
  const t = _invoiceText;
  const parts = [...sums].filter(([, sum]) => sum.single || sum.invoice).map(([currency, { single, invoice }]) =>
    (single && invoice ? `${t('تکی', 'Single sales')} ${fmt(single)} + ${t('فاکتور', 'Invoices')} ${fmt(invoice)} = ` : '') +
    `<strong>${_moneyLabel(single + invoice, currency)}</strong>`);
  if (!parts.length) return '';
  const period = range === 'all' ? '' : ' ' + (_salesRanges().find(([key]) => key === range)?.[1] || '');
  return `<span>${t('جمع فروش', 'Sales')}${period}: ${parts.join(' · ')}</span>`;
}

function _currentSalesView() {
  if (!_moduleEnabled('invoices')) return 'sales';
  // Opens on single sales; the choice lasts only until the app is opened again.
  return window._salesView === 'invoices' ? 'invoices' : 'sales';
}

function _setSalesView(view) {
  window._salesView = view;
  return renderPayments(currentStudentAccountSearch());
}

// Index the receipts once so the list only checks relevant receipts per invoice.
function _invoiceListRows(invoices, payments, todayKey) {
  const byPackage = new Map();
  const byInvoice = new Map();
  function add(index, key, payment) {
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(payment);
  }
  for (const payment of payments) {
    if (payment.package_id != null && payment.package_id !== '') {
      add(byPackage, String(payment.package_id), payment);
    } else if (payment.allocations?.length) {
      for (const share of paymentAllocationParts(payment).shares) add(byInvoice, share.invoice_id, payment);
    }
  }
  return invoices.filter(row => /^[\w-]+$/.test(row.id)).map(invoice => {
    if (invoice.status !== 'final') {
      if (invoice.status === 'draft' && invoice.offline_pending_finalize === true) return { invoice, state: 'offlinepending', remaining: 0 };
      const converted = invoice.status === 'quote' && invoice.converted_invoice_id;
      return { invoice, state: converted ? 'converted' : invoice.status === 'quote' && invoice.quote_closed_at ? 'quoteclosed' : invoice.status, remaining: 0 };
    }
    const receipts = new Set([
      ...(invoice.package_ids || []).flatMap(id => byPackage.get(String(id)) || []),
      ...(byInvoice.get(String(invoice.id)) || []),
    ]);
    const coverage = _invoiceCoverage(invoice, receipts);
    const remaining = Math.max(0, Number(invoice.total_amount || 0) - coverage.settled - (coverage.returned || 0));
    const due = jalaliKey(invoice.due_date_jalali);
    const state = !remaining ? invoiceFullyReturned(invoice) ? 'returned' : 'settled'
      : !coverage.uncovered ? 'cheque'
      : due && due < todayKey ? 'overdue'
      : coverage.settled ? 'partial' : 'unpaid';
    return { invoice, state, remaining };
  }).sort((a, b) => jalaliKey(b.invoice.date_jalali) - jalaliKey(a.invoice.date_jalali) ||
    String(b.invoice.created_at || '').localeCompare(String(a.invoice.created_at || '')));
}

function _invoiceStateLabel(state) {
  const t = _invoiceText;
  return { settled: t('تسویه', 'Paid'), cheque: t('چک در جریان', 'Cheque pending'), overdue: t('سررسید گذشته', 'Overdue'),
    covered: t('پوشیده با اعتبار', 'Covered by credit'), partial: t('بخشی پرداخت‌شده', 'Partly paid'), unpaid: t('پرداخت‌نشده', 'Unpaid'), converted: t('تبدیل‌شده به فاکتور', 'Converted'),
    offlinepending: t('📡 موقت آفلاین · در انتظار شماره رسمی', '📡 Offline · official number pending'),
    returned: t('کامل برگشت‌خورده', 'Fully returned'), quoteclosed: t('پیش‌فاکتور بسته‌شده', 'Closed quote') }[state] || _invoiceStatus(state);
}

const _invoiceListFilters = {
  all: () => true,
  open: row => row.remaining > 0 && row.state !== 'covered',
  overdue: row => row.state === 'overdue',
  quote: row => row.state === 'quote',
  settled: row => row.state === 'settled' || row.state === 'returned',
  quoteclosed: row => row.state === 'quoteclosed',
  offline: row => row.state === 'offlinepending',
  draft: row => row.state === 'draft',
  void: row => row.state === 'void',
};

function _setInvoiceListFilter(filter) {
  window._invoiceListFilter = filter;
  _paymentsListShown.invoices = 0;
  return renderPayments(currentStudentAccountSearch());
}

function _openQuoteActionsHtml(invoice) {
  const t = _invoiceText;
  return `<div class="quote-actions">
    <button type="button" class="btn btn-primary btn-sm" onclick="event.stopPropagation();openInvoiceForm('${invoice.id}',true,true)">${t('تبدیل به فاکتور قطعی', 'Convert to final invoice')}</button>
    <button type="button" class="btn btn-ghost btn-sm" onclick="event.stopPropagation();setQuoteClosed('${invoice.id}',true)">${t('بستن / انصراف مشتری', 'Close / customer declined')}</button></div>`;
}

function _invoiceListSum(rows) {
  const sums = new Map();
  for (const { invoice, remaining } of rows) {
    const currency = _moneyCurrency(invoice.currency);
    sums.set(currency, (sums.get(currency) || 0) + remaining);
  }
  return [...sums].filter(([, sum]) => sum > 0).map(([currency, sum]) => _moneyLabel(sum, currency)).join(' + ') || _moneyLabel(0);
}

function _invoiceListMenuHtml({ invoice, remaining }) {
  const t = _invoiceText;
  const id = invoice.id;
  const canDelete = _teamPerm('payments') && (invoice.status === 'draft' || !_teamAccessSession());
  const provisional = invoice.status === 'draft' && invoice.offline_pending_finalize === true;
  const items = invoice.status === 'draft' ? [
    ...(provisional ? [[t('✅ قطعی‌سازی و گرفتن شماره رسمی', '✅ Finalize and get official number'), `finalizeOfflineInvoices('${id}')`]] : []),
    [t('ویرایش', 'Edit'), `openInvoiceForm('${id}')`],
    ...(provisional ? [[t('چاپ و اشتراک', 'Print and share'), `openInvoiceExport('${id}')`], [t('🧾 چاپ فیش حرارتی', '🧾 Thermal receipt'), `printInvoiceThermalReceipt('${id}')`]] : []),
  ] : [
    ...(remaining > 0 ? [[t('ثبت دریافت', 'Record receipt'), `openInvoiceReceipt('${id}')`]] : []),
    ...(_isOpenQuote(invoice) ? [[t('تبدیل به فاکتور قطعی', 'Convert to final invoice'), `openInvoiceForm('${id}',true,true)`],
      [t('بستن / انصراف مشتری', 'Close / customer declined'), `setQuoteClosed('${id}',true)`]] : []),
    ...(_teamPerm('payments') && invoice.status === 'quote' && invoice.quote_closed_at ? [[t('باز کردن دوباره پیش‌فاکتور', 'Reopen quote'), `setQuoteClosed('${id}',false)`]] : []),
    [t('چاپ و اشتراک', 'Print and share'), `openInvoiceExport('${id}')`],
    [t('🧾 چاپ فیش حرارتی', '🧾 Thermal receipt'), `printInvoiceThermalReceipt('${id}')`],
    [t('پیش‌نویس از روی این فاکتور', 'Copy to draft'), `openInvoiceForm('${id}',true)`],
  ];
  const deleteItemHtml = canDelete
    ? `<div class="row-menu-divider"></div><div class="row-menu-item danger" role="menuitem" onclick="deleteInvoice('${id}')">🗑 ${invoice.status === 'draft' ? t('حذف پیش‌نویس', 'Delete draft') : t('حذف فاکتور', 'Delete invoice')}</div>`
    : '';
  return `<div class="row-menu">
    <button class="row-menu-btn" type="button" aria-label="${t('عملیات فاکتور', 'Invoice actions')}" aria-haspopup="menu" onclick="toggleRowMenu(event,'invoice-menu-${id}')">⋮</button>
    <div class="row-menu-panel" id="invoice-menu-${id}" role="menu">
      ${items.map(([label, action]) => `<div class="row-menu-item" role="menuitem" onclick="${action}">${label}</div>`).join('')}
      ${deleteItemHtml}
    </div></div>`;
}

function _setInvoiceListProfile(profileId) {
  window._invoiceListProfile = profileId || 'all';
  _paymentsListShown.invoices = 0;
  return renderPayments(currentStudentAccountSearch());
}

// همه فاکتورهای موقت، بیرون از فیلتر و جستجوی فهرست؛ تا فیلتر ماه یا مشتری، فاکتور بی‌شماره را پنهان نکند.
function _offlineInvoicesBarHtml() {
  const waiting = _offlineProvisionalInvoices();
  if (!waiting.length) return '';
  const t = _invoiceText;
  const offline = navigator.onLine === false;
  const total = _invoiceListSum(waiting.map(invoice => ({ invoice, remaining: Number(invoice.total_amount) || 0 })));
  return `<div class="invoice-offline-bar" role="status">
    <span>📡 ${t(`${fa(waiting.length)} فاکتور موقت آفلاین · جمع`, `${waiting.length} offline invoice(s) · total`)} <strong>${total}</strong>
      <small>${offline ? t('بعد از وصل شدن اینترنت، از همین‌جا شماره رسمی بگیر.', 'When you are back online, get official numbers here.')
    : t('موجودی، بدهی و دریافت آن‌ها هنوز ثبت نشده است.', 'Their stock, debt and receipts are not recorded yet.')}</small></span>
    ${offline ? '' : `<button type="button" class="btn btn-primary btn-sm" onclick="finalizeOfflineInvoices()">${t(`✅ قطعی‌سازی و شماره‌گذاری رسمی ${fa(waiting.length)} فاکتور آفلاین`, `✅ Finalize ${waiting.length} offline invoice(s)`)}</button>`}
  </div>`;
}

function invoiceListHtml(search = '', packages = []) {
  const t = _invoiceText;
  const today = todayJalali();
  const words = String(search || '').split(/[\s\u200c]+/).map(_invoiceSearchKey).filter(Boolean);
  const range = window._paymentsHistoryView?.range || 'all';
  const allRows = _invoiceListRows(_db.invoices || [], _db.payments || [], today[0] * 10000 + today[1] * 100 + today[2])
    .filter(({ invoice }) => {
      if (!_paymentsHistoryRangeMatch(invoice.date_jalali, range)) return false;
      if (!words.length) return true;
      const text = _invoiceSearchKey([_invoiceDocumentLabel(invoice), invoice.offline_number, invoice.customer_name, invoice.description, invoice.profile_label,
        ...(invoice.lines || []).map(line => line.name)].join(' '));
      return words.every(word => text.includes(word));
    });
  const accounts = new Map();
  for (const row of allRows) {
    if (!row.remaining) continue;
    row.credit = _invoiceCredit(row.invoice, _invoiceCoverage(row.invoice), accounts);
    if (row.credit && !row.credit.claim) row.state = 'covered';
  }
  const creditNote = row => row.credit ? `<small style="display:block;color:var(--text2)">${t('قابل مطالبه', 'Owed')} ${_moneyLabel(row.credit.claim, row.invoice.currency)}</small>` : '';
  const profileMap = new Map();
  for (const { invoice } of (_db.invoices || []).map(invoice => ({ invoice }))) {
    if (!invoice) continue;
    const pid = invoice.profile_id && invoice.profile_id !== 'default' ? String(invoice.profile_id) : 'default';
    if (!profileMap.has(pid)) profileMap.set(pid, pid === 'default' ? t('پیش‌فرض', 'Default') : (invoice.profile_label || pid));
  }
  const hasMultipleProfiles = profileMap.size > 1;
  const activeProfile = hasMultipleProfiles && window._invoiceListProfile && profileMap.has(window._invoiceListProfile)
    ? window._invoiceListProfile : 'all';
  const rows = activeProfile === 'all'
    ? allRows
    : allRows.filter(({ invoice }) => (invoice.profile_id && invoice.profile_id !== 'default' ? String(invoice.profile_id) : 'default') === activeProfile);
  const profileSelectHtml = hasMultipleProfiles
    ? `<select class="form-select" aria-label="${t('پروفایل فاکتور', 'Invoice profile')}" onchange="_setInvoiceListProfile(this.value)">
        <option value="all"${activeProfile === 'all' ? ' selected' : ''}>${t('همه پروفایل‌ها', 'All profiles')}</option>
        ${[...profileMap.entries()].map(([id, label]) => `<option value="${escapeHtml(id)}"${id === activeProfile ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}
      </select>`
    : '';
  const counts = Object.fromEntries(Object.entries(_invoiceListFilters).map(([key, match]) => [key, rows.filter(match).length]));
  const filter = _invoiceListFilters[window._invoiceListFilter] ? window._invoiceListFilter : 'all';
  const shown = rows.filter(_invoiceListFilters[filter]);
  const slice = _visiblePaymentsSlice('invoices', shown);
  const labels = { all: t('همه', 'All'), open: t('تسویه‌نشده', 'Open'), overdue: t('سررسید گذشته', 'Overdue'), settled: t('تسویه', 'Paid'),
    quote: t('پیش‌فاکتورهای باز', 'Open quotes'), quoteclosed: t('پیش‌فاکتورهای بسته‌شده', 'Closed quotes'), offline: t('📡 موقت آفلاین', '📡 Offline'), draft: _invoiceStatus('draft'), void: _invoiceStatus('void') };
  const date = value => _invoiceDisplayDate(value) || '—';
  const customer = invoice => escapeHtml(invoice.customer_name || t('بدون مشتری', 'No customer'));
  const state = row => `<span class="invoice-state invoice-state-${row.state}">${_invoiceStateLabel(row.state)}</span>`;
  const open = invoice => `<button type="button" class="invoice-open" onclick="event.stopPropagation();openInvoiceDetail('${invoice.id}')">${_invoiceDocumentLabel(invoice)}</button>${invoice.profile_label ? ` <span class="invoice-profile-tag">${escapeHtml(invoice.profile_label)}</span>` : ''}`;
  const canEdit = _teamPerm('payments');
  const compact = _isCompactStudentViewport();
  const list = !shown.length
    ? `<div class="empty">${rows.length || search || range !== 'all' ? t('فاکتوری با این شرایط پیدا نشد', 'No invoices match')
      : t('هنوز فاکتوری ثبت نشده است. فروش‌های قبلی در «فروش تکی» هستند.', 'No invoices yet. Earlier sales are under “Single sales”.')}</div>`
    : compact ? slice.rows.map(row => `<div class="mpay-card invoice-list-row" onclick="openInvoiceDetail('${row.invoice.id}')">
        <div class="mpay-top"><div class="mpay-name-amount"><div class="mpay-name">${customer(row.invoice)}</div>
          <span class="mpay-amount">${_moneyLabel(row.invoice.total_amount, row.invoice.currency)}</span></div>
          ${canEdit ? _invoiceListMenuHtml(row) : ''}</div>
        <div class="mpay-meta">${open(row.invoice)} ${['quote', 'draft'].includes(row.state) ? '' : state(row)}${row.state === 'quote' ? _quoteAgeHtml(row.invoice) : ''}
          <span>${date(row.invoice.date_jalali)}</span>
          ${row.remaining ? `<span>${t('مانده', 'Balance')} ${_moneyLabel(row.remaining, row.invoice.currency)}${creditNote(row)}</span>` : ''}
          ${row.remaining && row.invoice.due_date_jalali ? `<span>${t('سررسید', 'Due')} ${date(row.invoice.due_date_jalali)}</span>` : ''}</div>
        ${canEdit && row.state === 'quote' ? _openQuoteActionsHtml(row.invoice) : ''}
      </div>`).join('')
    : `<table><thead><tr><th>${t('مشتری', 'Customer')}</th><th>${t('شماره', 'Number')}</th><th>${t('تاریخ', 'Date')}</th><th>${t('سررسید', 'Due date')}</th>
        <th>${t('مبلغ', 'Amount')}</th><th>${t('مانده', 'Balance')}</th><th>${t('وضعیت', 'Status')}</th>${canEdit ? `<th>${t('عملیات', 'Actions')}</th>` : ''}</tr></thead>
        <tbody>${slice.rows.map(row => `<tr class="invoice-list-row" onclick="openInvoiceDetail('${row.invoice.id}')">
          <td style="font-weight:500">${customer(row.invoice)}</td><td>${open(row.invoice)}</td>
          <td>${date(row.invoice.date_jalali)}</td><td>${date(row.invoice.due_date_jalali)}</td>
          <td>${_moneyLabel(row.invoice.total_amount, row.invoice.currency)}</td>
          <td>${row.invoice.status === 'final' ? _moneyLabel(row.remaining, row.invoice.currency) + creditNote(row) : '—'}</td>
          <td>${state(row)}${row.state === 'quote' ? _quoteAgeHtml(row.invoice) + (canEdit ? _openQuoteActionsHtml(row.invoice) : '') : ''}</td>${canEdit ? `<td>${_invoiceListMenuHtml(row)}</td>` : ''}</tr>`).join('')}</tbody></table>`;
  const sum = (label, matching, cls = '') => matching.length ? `<span>${label} <strong class="${cls}">${_invoiceListSum(matching)}</strong></span>` : '';
  const header = salesHeaderHtml('invoices', { search,
    tools: canEdit ? `<button type="button" class="btn btn-primary btn-sm invoice-add" onclick="openInvoiceForm()">+ ${t('فاکتور جدید', 'New invoice')}</button>` : '',
    filters: `${profileSelectHtml}<div class="chip-bar">${Object.keys(_invoiceListFilters).filter(key => key === 'all' || key === filter || counts[key]).map(key =>
      `<button type="button" class="chip ${key === filter ? 'active' : ''}" aria-pressed="${key === filter}" onclick="_setInvoiceListFilter('${key}')">${labels[key]} ${fmt(counts[key])}</button>`).join('')}</div>`,
    // در گوشی فیلترها جمع شده‌اند؛ پیش‌فاکتورهای باز باید بدون باز کردنشان هم یک لمس فاصله داشته باشد.
    sums: (compact && (counts.quote || filter === 'quote') ? `<button type="button" class="chip quote-quick ${filter === 'quote' ? 'active' : ''}" aria-pressed="${filter === 'quote'}" onclick="_setInvoiceListFilter('${filter === 'quote' ? 'all' : 'quote'}')">📄 ${labels.quote} ${fmt(counts.quote)}${filter === 'quote' ? ' ×' : ''}</button>` : '') +
      (words.length || activeProfile !== 'all' ? '' : salesTotalHtml(packages, range)) +
      (activeProfile !== 'all' ? sum(t('جمع این پروفایل', 'Profile total'), rows.filter(r => r.invoice.status === 'final')) : '') +
      sum(t('مانده تسویه‌نشده', 'Open balance'), rows.filter(_invoiceListFilters.open)) +
      sum(t('سررسید گذشته', 'Overdue'), rows.filter(_invoiceListFilters.overdue), 'amount-debt') });
  return `<div class="table-card tbl-responsive invoice-list-card">${header}
    ${_offlineInvoicesBarHtml()}
    ${list}${_paymentsMoreButtonHtml('invoices', slice.remaining)}</div>`;
}

function reminderViewTabsHtml(view) {
  const t = _invoiceText;
  return `<span class="title">${t('یادآوری‌ها', 'Reminders')}</span>`;
}

// A small, client-side drill-down filter for the income tables.  Keeping it
// per tab lets a user inspect a group and return to the other tabs unchanged.
const _incomeQuickFilters = { purchases: null, payments: null, reminders: null };

function incomeQuickFilterHtml(tab) {
  const filter = _incomeQuickFilters[tab];
  if (!filter) return '';
  return `<div class="income-quick-filter" role="status">
    <span>فیلتر: ${escapeHtml(filter.label)}</span>
    <button type="button" onclick="clearIncomeQuickFilter('${tab}')" aria-label="حذف فیلتر">× حذف فیلتر</button>
  </div>`;
}

function filterIncomeRows(tab, rows) {
  const filter = _incomeQuickFilters[tab];
  if (!filter) return rows;
  const value = String(filter.value);
  return rows.filter(row => {
    if (filter.kind === 'student') return String(row.student_id) === value;
    if (filter.kind === 'type') return String(row.type_label || row.pkg_label || '') === value;
    if (filter.kind === 'staff') return String(row.staff_name || '') === value;
    if (filter.kind === 'title') return String(row.title || '') === value;
    return false;
  });
}

function setIncomeQuickFilter(kind, value, label) {
  const tab = _paymentsTab === 'reminders' ? 'reminders' : _paymentsTab;
  if (!Object.prototype.hasOwnProperty.call(_incomeQuickFilters, tab)) return;
  _incomeQuickFilters[tab] = { kind, value, label };
  _paymentsListRenderKey = '';
  const search = currentStudentAccountSearch();
  if (currentPage === 'payments') renderPayments(search);
  else if (tab === 'reminders') renderReminders(search);
}

function clearIncomeQuickFilter(tab = _paymentsTab) {
  if (!_incomeQuickFilters[tab]) return;
  _incomeQuickFilters[tab] = null;
  _paymentsListRenderKey = '';
  const search = currentStudentAccountSearch();
  if (currentPage === 'payments') renderPayments(search);
  else if (tab === 'reminders') renderReminders(search);
}

function incomeFilterButton(kind, value, label, content, className = '') {
  const attr = value => escapeHtml(String(value == null ? '' : value));
  return `<button type="button" class="income-filter-link ${className}" data-income-filter-kind="${attr(kind)}" data-income-filter-value="${attr(value)}" data-income-filter-label="${attr(label)}" onclick="setIncomeQuickFilter(this.dataset.incomeFilterKind,this.dataset.incomeFilterValue,this.dataset.incomeFilterLabel)">${content}</button>`;
}

function incomeStudentHistoryButton(studentId, content, kind) {
  return `<button type="button" class="income-filter-link" onclick="openStudentIncomeHistory(${Number(studentId)},'${kind}')">${content}</button>`;
}

async function openStudentIncomeHistory(studentId, kind) {
  if (!allStudents.length) allStudents = await window.api.students.getAll();
  const student = allStudents.find(s => String(s.id) === String(studentId));
  if (!student) return showToast(`${_entityWordPlain()} پیدا نشد`, 'error');
  const fullName = `${student.name || ''} ${student.lname || ''}`.trim();

  if (kind === 'sales') {
    const sales = await window.api.packages.getByStudent(studentId);
    const rows = sales.sort((a, b) => jalaliKey(b.start_date || '') - jalaliKey(a.start_date || '') || Number(b.id) - Number(a.id)).map(p => `<tr>
      <td>${DateService.disp(p.start_date) || '—'}</td>
      <td><span class="tag" style="background:${p.pkg_color}22;color:${p.pkg_color}">${escapeHtml(p.type_label || '—')}</span></td>
      <td>${escapeHtml(p.staff_name || '—')}</td>
      <td><span class="amount amount-paid">${_packageMoneyLabel(p)}</span></td>
      <td style="color:var(--text3);font-size:11px">${escapeHtml(p.note || '—')}</td>
    </tr>`).join('') || `<tr><td colspan="5"><div class="empty">فروشی برای این ${_entityWord()} ثبت نشده</div></td></tr>`;
    openModal(`🛒 فروش‌های ${escapeHtml(fullName)}`, `<div class="family-history-table"><table><thead><tr><th>تاریخ</th><th>خدمت / محصول</th><th>مجری</th><th>مبلغ</th><th>توضیحات</th></tr></thead><tbody>${rows}</tbody></table></div>`, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
    return;
  }

  const payments = await window.api.payments.getByStudent(studentId);
  const rows = payments.sort((a, b) => jalaliKey(b.date_jalali || '') - jalaliKey(a.date_jalali || '') || Number(b.id) - Number(a.id)).map(p => `<tr>
    <td>${DateService.disp(p.date_jalali) || '—'}</td>
    <td>${escapeHtml(p.pkg_label || '—')}</td>
    <td><span class="amount amount-paid">${fmt(p.amount)} ${escapeHtml(p.currency || _mainCurrency())}</span></td>
    <td>${escapeHtml(p.account_label || '—')}</td>
    <td style="color:var(--text3);font-size:11px">${escapeHtml([p.note, p.method].filter(Boolean).join(' · ') || '—')}</td>
  </tr>`).join('') || `<tr><td colspan="5"><div class="empty">دریافتی برای این ${_entityWord()} ثبت نشده</div></td></tr>`;
  openModal(`💳 دریافت‌های ${escapeHtml(fullName)}`, `<div class="family-history-table"><table><thead><tr><th>تاریخ</th><th>پکیج</th><th>مبلغ</th><th>واریز به حساب</th><th>یادداشت</th></tr></thead><tbody>${rows}</tbody></table></div>`, [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
}


window._paymentsHistoryView = window._paymentsHistoryView || { studentId: '', range: 'all' };

// ماهِ تاریخ در تقویم حساب (شمسی یا میلادی) — jy/jm یعنی سال/ماهِ همان تقویم
function _paymentHistoryMonthKey(dateJalali) {
  const mo = DateService.monthOf(dateJalali || '');
  if (!mo) return null;
  return { jy: mo.y, jm: mo.m, key: mo.y * 100 + mo.m };
}

function _paymentsHistoryRangeMatch(dateJalali, range) {
  if (!range || range === 'all') return true;
  const mk = _paymentHistoryMonthKey(dateJalali);
  if (!mk) return false;
  const cur = DateService.currentMonth();
  const at = d => DateService.shiftMonth(cur, d);
  const is = ym => mk.jy === ym.y && mk.jm === ym.m;
  if (range === 'this_month') return is(cur);
  if (range === 'last_month') return is(at(-1));
  if (range === 'last3') return is(cur) || is(at(-1)) || is(at(-2));
  if (range === 'year') return mk.jy === cur.y;
  return true;
}

function _filterPaymentsHistoryView(payments) {
  const view = window._paymentsHistoryView || {};
  let rows = payments || [];
  if (view.studentId) rows = rows.filter(p => String(p.student_id) === String(view.studentId));
  if (view.range && view.range !== 'all') {
    rows = rows.filter(p => _paymentsHistoryRangeMatch(p.date_jalali, view.range));
  }
  return rows;
}

function _paymentsHistoryShowAccountColumn(payments) {
  if ((_db.financial_accounts || []).length > 0) return true;
  return (payments || []).some(p => p.account_id != null && String(p.account_id).trim() !== '');
}

function _paymentHistoryPackageCell(p) {
  const pkgId = p?.package_id;
  if (p?.invoice_return_id && _moduleEnabled('invoices') && /^[\w-]+$/.test(p.invoice_id)) {
    const invoice = (_db.invoices || []).find(row => row.id === p.invoice_id);
    return `<button type="button" class="invoice-open" onclick="openInvoiceDetail('${p.invoice_id}')">↩ ${_invoiceText('عودت وجه', 'Refund')} · ${invoice ? _invoiceNumber(invoice.number) : _invoiceText('فاکتور', 'Invoice')}</button>`;
  }
  if (!pkgId && p?.allocations?.length && _moduleEnabled('invoices')) {
    const { shares, unallocated } = paymentAllocationParts(p);
    const invoices = new Map((_db.invoices || []).map(row => [String(row.id), row]));
    const links = shares.filter(share => /^[\w-]+$/.test(share.invoice_id)).map(share =>
      `<span><button type="button" class="invoice-open" onclick="openInvoiceDetail('${share.invoice_id}')">${_invoiceNumber(invoices.get(share.invoice_id)?.number || share.invoice_id)}</button>
        ${_moneyLabel(share.amount, p.currency)}</span>`);
    if (unallocated > 0) links.push(`<span>${_invoiceText('روی حساب', 'On account')} ${_moneyLabel(unallocated, p.currency)}</span>`);
    if (links.length) return `<div class="receipt-allocation-links">${links.join('')}</div>`;
  }
  if (pkgId == null || pkgId === '') {
    return `<span style="color:var(--text3);font-size:12px">${escapeHtml('پرداخت به حساب')}</span>`;
  }
  const sale = (_db.packages || []).find(row => String(row.id) === String(pkgId));
  if (sale?.invoice_id && _moduleEnabled('invoices') && /^[\w-]+$/.test(sale.invoice_id)) {
    return `<button type="button" class="invoice-open" onclick="openInvoiceDetail('${sale.invoice_id}')">${_invoiceNumber(sale.invoice_number)}</button>`;
  }
  const orphan = _paymentOrphanPackageBadgeHtml(p);
  if (orphan) return orphan;
  const label = p.pkg_label || 'بدون پکیج';
  return incomeFilterButton('type', label, label, `<span class="tag" style="background:${p.pkg_color || '#888'}22;color:${p.pkg_color || '#888'}">${escapeHtml(label)}</span>`, 'income-filter-tag');
}

function _paymentHistoryAmountCell(p) {
  return `<div class="payment-amount-cell">${_receiptAmountHtml(p)}${_receiptMethodHtml(p)}</div>`;
}

function _paymentsMonthHeaderStats(rowsInSlice, allInMonth) {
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

function _paymentsMonthHeaderLabel(mk, stats) {
  const partial = stats.partial ? ' (تا اینجا)' : '';
  let sum = `وصول‌شده ${fmt(stats.tomanSum)} ${_curLabel()}${partial}`;
  if (stats.fx.size) {
    sum += [...stats.fx.entries()].map(([cur, amt]) => ` · ${fmt(amt)} ${escapeHtml(cur)}`).join('');
  }
  return `${DateService.monthLabel({ y: mk.jy, m: mk.jm })} — ${fa(stats.count)} دریافت — ${sum}`;
}

function _buildPaymentsMonthLayout(visibleRows, allFiltered) {
  return _buildIncomeMonthLayout(visibleRows, allFiltered, 'date_jalali', _paymentsMonthHeaderStats);
}

function _buildIncomeMonthLayout(visibleRows, allFiltered, dateField, statsFn) {
  const layout = [];
  let lastKey = null;
  for (const p of visibleRows) {
    const mk = _paymentHistoryMonthKey(p[dateField]);
    const key = mk ? mk.key : 0;
    if (key !== lastKey) {
      lastKey = key;
      if (mk) {
        const allInMonth = allFiltered.filter(r => _paymentHistoryMonthKey(r[dateField])?.key === mk.key);
        const sliceInMonth = visibleRows.filter(r => _paymentHistoryMonthKey(r[dateField])?.key === mk.key);
        layout.push({ kind: 'month', mk, stats: statsFn(sliceInMonth, allInMonth) });
      }
    }
    layout.push({ kind: 'payment', p });
  }
  return layout;
}

function _filterPurchasesHistoryView(packages) {
  const view = window._paymentsHistoryView || {};
  let rows = packages || [];
  if (view.studentId) rows = rows.filter(p => String(p.student_id) === String(view.studentId));
  if (view.range && view.range !== 'all') {
    rows = rows.filter(p => _paymentsHistoryRangeMatch(p.start_date, view.range));
  }
  return rows;
}

function _groupPurchasesHistory(rows, allRows = rows) {
  const invMembers = new Map();
  const groupMembers = new Map();
  for (const row of allRows) {
    if (row.invoice_id) {
      if (!invMembers.has(row.invoice_id)) invMembers.set(row.invoice_id, []);
      invMembers.get(row.invoice_id).push(row);
    } else if (row.sale_group_id) {
      if (!groupMembers.has(row.sale_group_id)) groupMembers.set(row.sale_group_id, []);
      groupMembers.get(row.sale_group_id).push(row);
    }
  }
  const seenInv = new Set();
  const seenGroup = new Set();
  return rows.flatMap(row => {
    if (row.invoice_id) {
      if (seenInv.has(row.invoice_id)) return [];
      seenInv.add(row.invoice_id);
      const invoiceRows = invMembers.get(row.invoice_id);
      return [{ ...(invoiceRows.find(item => !item.sale_return) || row), invoiceRows, initial_cost: 0,
        total_amount: invoiceRows.reduce((total, item) => total + Number(item.total_amount || 0), 0) }];
    }
    if (row.sale_group_id) {
      const members = groupMembers.get(row.sale_group_id) || [];
      if (members.length <= 1) return [row];
      if (seenGroup.has(row.sale_group_id)) return [];
      seenGroup.add(row.sale_group_id);
      const totalAmount = members.reduce((total, item) => total + Number(item.total_amount || 0), 0);
      const initialCost = members.reduce((total, item) => total + Number(item.initial_cost || 0), 0);
      const uniqueNames = [...new Set(members.map(item => String(item.type_label || '').trim()).filter(Boolean))];
      const fmtCnt = n => (typeof fa === 'function' ? fa(n) : String(n));
      const groupSummaryLabel = uniqueNames.length === 2
        ? `${uniqueNames[0]} + ${uniqueNames[1]}`
        : uniqueNames.length > 2
          ? `${uniqueNames[0]} + ${fmtCnt(members.length - 1)} قلم دیگر`
          : (row.type_label || 'سفارش چندقلمی');
      return [{ ...row, saleGroupRows: members, total_amount: totalAmount, initial_cost: initialCost, quantity: 1, unit_price: 0, group_summary_label: groupSummaryLabel }];
    }
    return [row];
  });
}

function _sortPurchasesHistoryFirst(rows) {
  return (rows || []).slice().sort((a, b) => {
    const dateDiff = _jalaliKey(b.start_date) - _jalaliKey(a.start_date);
    if (dateDiff) return dateDiff;
    return (Number(b.id) || 0) - (Number(a.id) || 0);
  });
}

function _purchaseMonthTomanAmount(p) {
  if (!_isTomanCurrency(p.currency)) return 0;
  return (Number(p.total_amount) || 0) + (Number(p.initial_cost) || 0);
}

function _purchasesMonthHeaderStats(rowsInSlice, allInMonth) {
  const rows = (Array.isArray(allInMonth) && allInMonth.length) ? allInMonth : (rowsInSlice || []);
  let tomanSum = 0;
  const fx = new Map();
  for (const r of rows) {
    if (_isTomanCurrency(r.currency)) tomanSum += _purchaseMonthTomanAmount(r);
    else {
      const cur = _moneyCurrency(r.currency);
      const amt = (Number(r.total_amount) || 0) + (Number(r.initial_cost) || 0);
      fx.set(cur, (fx.get(cur) || 0) + amt);
    }
  }
  return { count: rows.length, tomanSum, fx, partial: false };
}

function _purchasesMonthHeaderLabel(mk, stats) {
  const partial = stats.partial ? ' (تا اینجا)' : '';
  let sum = `جمع ${fmt(stats.tomanSum)} ${_curLabel()}${partial}`;
  if (stats.fx.size) {
    sum += [...stats.fx.entries()].map(([cur, amt]) => ` · ${fmt(amt)} ${escapeHtml(cur)}`).join('');
  }
  return `${DateService.monthLabel({ y: mk.jy, m: mk.jm })} — ${fa(stats.count)} فروش — ${sum}`;
}

function _purchaseNoteDisplayHtml(note) {
  const raw = String(note || '').trim();
  if (!raw) return '<span style="color:var(--text3)">—</span>';
  const prefix = 'از یادآوری پرداخت:';
  if (!raw.startsWith(prefix)) return escapeHtml(raw);
  let tail = raw.slice(prefix.length).trim();
  let extra = '';
  if (tail.startsWith('سررسید پرداخت:')) {
    const sep = tail.indexOf(' · ');
    if (sep >= 0) {
      extra = tail.slice(sep + 3).trim();
    }
  } else {
    const sep = tail.indexOf(' · ');
    extra = sep >= 0 ? tail.slice(sep + 3).trim() : '';
  }
  const badge = '<span class="purchase-from-reminder-chip">از یادآوری</span>';
  return extra ? `${badge} <span class="purchase-note-extra">${escapeHtml(extra)}</span>` : badge;
}

function _purchaseMobileMetaParts(p) {
  const parts = [];
  const staff = String(p.staff_name || '').trim();
  if (staff) parts.push(escapeHtml(staff));
  if (Number(p.repeat_months) > 0) parts.push((Number(p.repeat_months) === 1 ? 'ماهانه' : `هر ${fa(p.repeat_months)} ماه`));
  else parts.push('یک‌بار');
  const startDisp = DateService.disp(p.start_date);
  if (startDisp) parts.push(`شروع: ${startDisp}`);
  const dueDisp = DateService.disp(p.payment_due_date);
  if (dueDisp) {
    parts.push(`سررسید: ${dueDisp}${_isPackageChargeable(p) ? '' : ' · آینده'}`);
  } else if (!_isPackageChargeable(p)) {
    parts.push('آینده');
  }
  return parts;
}

function _purchaseHistoryMobileCardHtml(p) {
  const saleMenuId = `sale-menu-${p.id}`;
  const displayLabel = (p.saleGroupRows && p.saleGroupRows.length > 1 && p.group_summary_label) ? p.group_summary_label : (p.type_label || 'بدون نوع');
  const typeBtn = p.type_orphan ? _orphanPackageTypeTagHtml() : incomeFilterButton('type', p.type_label || '', displayLabel, `<span class="tag" style="background:${p.pkg_color}22;color:${p.pkg_color}">${escapeHtml(displayLabel)}</span>`, 'income-filter-tag');
  const metaHtml = [typeBtn, ..._purchaseMobileMetaParts(p)]
    .join('<span class="mpay-meta-sep" aria-hidden="true">·</span>');
  const noteTrim = String(p.note || '').trim();
  return `<div class="mpay-card customer-sale-row">
    <div class="mpay-top">
      <div class="mpay-name-amount">
        <div class="mpay-name">${incomeStudentHistoryButton(p.student_id, `${escapeHtml(p.name)} ${escapeHtml(p.lname)}`, 'sales')}</div>
        <span class="mpay-amount amount amount-paid">${_packageMoneyLabel(p)}</span>
      </div>
      <div class="row-menu">
        <button class="row-menu-btn" type="button" aria-label="عملیات فروش" aria-haspopup="menu" onclick="toggleRowMenu(event,'${saleMenuId}')">⋮</button>
        <div class="row-menu-panel" id="${saleMenuId}" role="menu">
          ${p.repeat_months > 0 ? `<div class="row-menu-item" role="menuitem" onclick="savePurchaseFromSale(${p.id})">🛒 ثبت فروش این دوره</div>` : ''}
          <div class="row-menu-item" role="menuitem" onclick="openSaleOrderDetail(${p.id})">🔎 مشاهده سفارش / اقلام هم‌زمان</div>
          ${!p.invoice_id ? `<div class="row-menu-item" role="menuitem" onclick="openSaleReturnModal(${p.id})">↩ مرجوعی / تعویض</div>` : ''}
          <div class="row-menu-item" role="menuitem" onclick="printSaleThermalReceipt(${p.id})">🧾 چاپ فیش فروش</div>
          <div class="row-menu-item" role="menuitem" onclick="openEditPackage(${p.id})">✏️ ویرایش فروش</div>
          <div class="row-menu-divider"></div>
          <div class="row-menu-item danger" role="menuitem" onclick="deletePackage(${p.id})">🗑 حذف فروش</div>
        </div>
      </div>
    </div>
    <div class="mpay-meta">${metaHtml}</div>
    ${p.saleGroupRows && p.saleGroupRows.length > 1 ? _saleGroupLinesHtml(p.saleGroupRows) : ''}
    <div class="sale-state" data-sale-state="${p.id}"${p.saleGroupRows && p.saleGroupRows.length > 1 ? ` data-sale-group-ids="${p.saleGroupRows.map(x => x.id).join(',')}"` : ''}></div>
    ${noteTrim ? `<div class="mpay-note purchase-note-cell">${_purchaseNoteDisplayHtml(p.note)}</div>` : ''}
  </div>`;
}

function _purchaseHistoryRowMenuHtml(p) {
  const saleMenuId = `sale-menu-${p.id}`;
  const partyLabel = [p?.name, p?.lname].filter(Boolean).join(' ').trim();
  const ariaLabel = partyLabel ? `عملیات فروش ${escapeHtml(partyLabel)}` : 'عملیات فروش';
  return `<div class="row-menu">
    <button class="row-menu-btn" type="button" aria-label="${ariaLabel}" aria-haspopup="menu" onclick="toggleRowMenu(event,'${saleMenuId}')">⋮</button>
    <div class="row-menu-panel" id="${saleMenuId}" role="menu">
      ${p.repeat_months > 0 ? `<div class="row-menu-item" role="menuitem" onclick="savePurchaseFromSale(${p.id})">🛒 ثبت فروش این دوره</div>` : ''}
      <div class="row-menu-item" role="menuitem" onclick="openSaleOrderDetail(${p.id})">🔎 مشاهده سفارش / اقلام هم‌زمان</div>
      ${!p.invoice_id ? `<div class="row-menu-item" role="menuitem" onclick="openSaleReturnModal(${p.id})">↩ مرجوعی / تعویض</div>` : ''}
      <div class="row-menu-item" role="menuitem" onclick="printSaleThermalReceipt(${p.id})">🧾 چاپ فیش فروش</div>
      <div class="row-menu-item" role="menuitem" onclick="openEditPackage(${p.id})">✏️ ویرایش فروش</div>
      <div class="row-menu-divider"></div>
      <div class="row-menu-item danger" role="menuitem" onclick="deletePackage(${p.id})">🗑 حذف فروش</div>
    </div>
  </div>`;
}

function incomeInlineSearchHtml(search = '', reminderView = false, placeholder = '') {
  const labels = { purchases: 'نام مشتری، کالا، بارکد یا شماره فیش', payments: 'جست‌وجو در دریافت‌ها', families: 'جست‌وجو در گروه‌ها' };
  const label = placeholder || (reminderView ? 'جست‌وجوی مشتری یا یادآوری' : (labels[_paymentsTab] || 'جست‌وجو در همین فهرست'));
  return `<div class="table-search income-inline-search${reminderView ? ' reminder-inline-search' : ''}">
    <span style="color:var(--text3)">🔍</span>
    <input placeholder="${label}…" oninput="renderPayments(this.value)" value="${escapeHtml(search)}" aria-label="${label}">
  </div>`;
}

function _paymentsHistoryStudentOptionsHtml() {
  const view = window._paymentsHistoryView || {};
  const students = _studentsForFinance();
  return `<option value="">همه ${_entityWord(true)}</option>${students.map(s =>
    `<option value="${s.id}" ${String(view.studentId) === String(s.id) ? 'selected' : ''}>${escapeHtml(s.name)} ${escapeHtml(s.lname)}</option>`
  ).join('')}`;
}

function _setPaymentsHistoryStudent(id) {
  window._paymentsHistoryView = { ...(window._paymentsHistoryView || {}), studentId: id || '' };
  _paymentsListShown.payments = PAYMENTS_LIST_CHUNK;
  _paymentsListRenderKey = '';
  const search = document.querySelector('#content .income-inline-search input')?.value
    || document.querySelector('#topbar-actions .table-search input, #tp-page-search input')?.value || '';
  renderPayments(search);
}

function _setPaymentsHistoryRange(range) {
  window._paymentsHistoryView = { ...(window._paymentsHistoryView || {}), range: range || 'all' };
  _paymentsListShown.payments = PAYMENTS_LIST_CHUNK;
  _paymentsListRenderKey = '';
  const search = document.querySelector('#content .income-inline-search input')?.value
    || document.querySelector('#topbar-actions .table-search input, #tp-page-search input')?.value || '';
  renderPayments(search);
}

function _paymentHistoryRowMenuHtml(p) {
  const paymentMenuId = `payment-menu-${p.id}`;
  const partyLabel = [p?.name, p?.lname].filter(Boolean).join(' ').trim();
  const ariaLabel = partyLabel ? `عملیات دریافت ${escapeHtml(partyLabel)}` : 'عملیات دریافت';
  return `<div class="row-menu">
    <button class="row-menu-btn" type="button" aria-label="${ariaLabel}" aria-haspopup="menu" onclick="toggleRowMenu(event,'${paymentMenuId}')">⋮</button>
    <div class="row-menu-panel" id="${paymentMenuId}" role="menu">
      ${p.cheque && (p.cheque.status === 0 || p.cheque.handed_off) ? `<div class="row-menu-item" role="menuitem" onclick="openChequeHandoff(${Number(p.id)})">${p.cheque.handed_off ? 'پیگیری واگذاری' : 'واگذاری به تأمین‌کننده'}</div>` : ''}
      ${_teamCanWriteOwnerStudents() && !(p.cheque && Number(p.cheque.status) > 1) ? `<div class="row-menu-item" role="menuitem" onclick="openPaymentReceiptMessage(${Number(p.id)})">💬 ارسال رسید به مشتری</div>` : ''}
      <div class="row-menu-item" role="menuitem" onclick="openEditPayment(${p.id})">✏️ ویرایش دریافت</div>
      ${!p.package_id && !p.allocations?.length && !p.cheque?.handed_off && _moduleEnabled('invoices') &&
        _receiptAllocationCandidates(p.student_id, p.currency || _mainCurrency(), p.id).length
        ? `<div class="row-menu-item" role="menuitem" onclick="openEditPayment(${Number(p.id)},true)">${_invoiceText('تقسیم بین فاکتورها', 'Split across invoices')}</div>` : ''}
      <div class="row-menu-divider"></div>
      <div class="row-menu-item danger" role="menuitem" onclick="deletePayment(${p.id}, 'payments')">🗑 حذف دریافت</div>
    </div>
  </div>`;
}

function _paymentHistoryMobileCardHtml(p, showAccountColumn) {
  const accountBit = showAccountColumn && p.account_label
    ? `<span class="mpay-account">${escapeHtml(p.account_label)}</span>`
    : '';
  const metaParts = [
    _invoiceDisplayDate(p.date_jalali) || '—',
    _paymentHistoryPackageCell(p),
    _receiptMethodHtml(p),
    accountBit,
  ].filter(Boolean);
  return `<div class="mpay-card customer-payment-row">
    <div class="mpay-top">
      <div class="mpay-name-amount">
        <div class="mpay-name">${incomeStudentHistoryButton(p.student_id, `${escapeHtml(p.name)} ${escapeHtml(p.lname)}`, 'payments')}</div>
        <span class="mpay-amount">${_receiptAmountHtml(p)}</span>
      </div>
      ${_paymentHistoryRowMenuHtml(p)}
    </div>
    <div class="mpay-meta">${metaParts.join('<span class="mpay-meta-sep" aria-hidden="true">·</span>')}</div>
    ${p.note ? `<div class="mpay-note">${escapeHtml(p.note)}</div>` : ''}
  </div>`;
}

function familyAddButtonHtml() {
  return !_isTeamGuest() ? '<button class="btn btn-primary family-add-btn" onclick="openNewFamily()">+ گروه جدید</button>' : '';
}

function accountCustomerTopbarHtml(tab, search = '') {
  if (tab === 'families') {
    return `<div class="table-search income-topbar-search">
    <svg width="14" height="14" viewBox="0 0 20 20" fill="none"><circle cx="9" cy="9" r="6" stroke="currentColor" stroke-width="2"/><path d="M15 15l3 3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
    <input placeholder="جستجوی مشتری..." oninput="renderPayments(this.value)" value="${escapeHtml(search)}">
  </div>`;
  }
  if (!['purchases', 'payments'].includes(tab)) return '';
  const searchPlaceholder = 'جستجو با نام...';
  return `<div class="table-search income-topbar-search">
    <svg width="14" height="14" viewBox="0 0 20 20" fill="none"><circle cx="9" cy="9" r="6" stroke="currentColor" stroke-width="2"/><path d="M15 15l3 3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
    <input placeholder="${searchPlaceholder}" oninput="renderPayments(this.value)" value="${escapeHtml(search)}">
  </div>`;
}


// داده‌ی کامل روی دستگاه هست: همان لحظه نشان بده، پشت صحنه از سرور بگیر و فقط اگر
// چیزی عوض شده بود دوباره بکش. در غیر این صورت مثل قبل تا رسیدن همه‌ی داده صبر کن.
// true یعنی صفحه فعلاً از روی دستگاه است.
async function _ensurePaymentsTabParts(tab, keys) {
  const token = (window._paymentsPaintToken = (window._paymentsPaintToken || 0) + 1);
  if (keys.every(key => _businessPartCompleteAndFresh(key))) return false;
  if (!_tpLocalPartsWhole(keys)) { await _ensureCompleteBusinessParts(keys); return false; }
  const view = _currentSalesView();
  const seq = window._tpBusinessChangeSeq || 0;
  const mine = () => token === window._paymentsPaintToken && currentPage === 'payments' && _paymentsTab === tab && _currentSalesView() === view;
  let waits = 0;
  const settle = () => {
    if (!mine()) return;
    document.querySelectorAll('.payments-syncing').forEach(el => el.remove());
    if ((window._tpBusinessChangeSeq || 0) === seq) return;
    // فرم یا منوی باز بسته نشود؛ با بسته شدنش صفحه خودش تازه می‌شود.
    if ((document.body.classList.contains('modal-open') || document.querySelector('#content .open')) && waits++ < 40) { setTimeout(settle, 1500); return; }
    return renderPayments(currentStudentAccountSearch());
  };
  // بعد از کشیده شدن صفحه شروع شود تا دریافت، نمایش اول را کند نکند.
  setTimeout(() => _ensureCompleteBusinessParts(keys).then(settle, () => {
    if (mine()) document.querySelectorAll('.payments-syncing').forEach(el => el.remove());
  }), 60);
  return true;
}
function _paymentsSyncingHtml(syncing) {
  return syncing ? '<div class="payments-syncing" role="status">در حال به‌روزرسانی…</div>' : '';
}
async function renderPayments(search = '') {
  if (typeof _tpRecordPageVisit === 'function') _tpRecordPageVisit();
  // Moving between reminders and cheques crosses from one menu item to the other.
  if (typeof setActiveMenu === 'function' && currentPage === 'payments') { updatePageTitle(); setActiveMenu(currentPage); }
  if (_paymentsTab === 'cheques') {
    if (_teamPerm('payments')) return renderChequeQueue();
    _paymentsTab = _teamPerm('reminders') ? 'reminders' : 'families';
  }
  const tab = _paymentsTab;
  const reminderSearchFocused = tab === 'reminders' && document.activeElement?.matches('#tp-page-search input, .reminder-inline-search input');
  const view = window._paymentsHistoryView || {};
  _syncPaymentsListShown(tab, `${search}\x1e${view.studentId || ''}\x1e${view.range || 'all'}`);

  updateTopbarActions(accountCustomerTopbarHtml(tab, search));

  let syncing = false;
  if (tab === 'payments') {
    syncing = await _ensurePaymentsTabParts(tab, ['students', 'payments', 'financial_accounts', ...(_moduleEnabled('invoices') ? ['packages', 'invoices'] : [])]);
  } else if (tab === 'purchases' && _currentSalesView() === 'invoices') {
    syncing = await _ensurePaymentsTabParts(tab, ['students', 'packages', 'payments', 'invoices']);
  } else if (tab === 'purchases') {
    // Which sales are paid is only known with every receipt here.
    syncing = await _ensurePaymentsTabParts(tab, ['students', 'packages', ...(_saleFilters[window._saleFilter] ? ['payments'] : [])]);
  } else if (tab === 'families') {
    syncing = await _ensurePaymentsTabParts(tab, ['students', 'payments', 'families']);
    await renderFamilies(true, search, { preloaded: true, syncing });
    return;
  } else if (tab === 'reminders') {
    syncing = await _ensurePaymentsTabParts(tab, [
      'students', 'reminders', 'payments', 'packages',
      ...(_moduleEnabled('invoices') && _teamPerm('payments') ? ['invoices'] : []),
    ]);
    await renderReminders(search, true, accountCustomerTabsHtml(tab, search), { preloaded: true, syncing });
    if (search || reminderSearchFocused) {
      requestAnimationFrame(() => {
        if (currentPage !== 'payments' || _paymentsTab !== tab) return;
        const sp = document.querySelector('#content .income-inline-search input') ||
                   document.querySelector('#topbar-actions .table-search input, #tp-page-search input') ||
                   document.querySelector('.table-search input');
        if (sp) { sp.focus(); try { sp.setSelectionRange(search.length, search.length); } catch(e){} }
      });
    }
    return;
  }

  allStudents = await window.api.students.getAll();
  const financeStudents = _studentsForFinance();
  const financeById = new Map(financeStudents.map(s => [Number(s.id), s]));
  try {
    const remindersForBadge = await window.api.reminders.getAll();
    updateReminderBadges(_pendingPaymentReminderCount(remindersForBadge));
  } catch(e) {}
  const q = search.trim().toLowerCase();

  if (tab === 'purchases' && _currentSalesView() === 'invoices') {
    setContent(accountCustomerTabsHtml(tab, search) + invoiceListHtml(search, await window.api.packages.getAll()) + _paymentsSyncingHtml(syncing));
  } else if (tab === 'purchases') {
    let packages = await window.api.packages.getAll();
    // With the invoice module on, invoices have their own view and are left out here.
    const split = _moduleEnabled('invoices');
    const historyView = window._paymentsHistoryView || {};
    const totalHtml = !q && !historyView.studentId ? salesTotalHtml(packages, historyView.range || 'all') : '';
    if (split) packages = packages.filter(p => !p.invoice_id);
    if (q) {
      const ptById = new Map((_db.package_types || []).map(t => [String(t.id), t]));
      packages = packages.filter(p => typeof _saleMatchesSearchQuery === 'function'
        ? _saleMatchesSearchQuery(p, q, ptById)
        : `${p.name} ${p.lname}`.toLowerCase().includes(q));
    }
    const history = _filterPurchasesHistoryView(packages);
    packages = _sortPurchasesHistoryFirst(_groupPurchasesHistory(filterIncomeRows('purchases', history), history));
    window._saleRowsInView = packages;
    const saleFilter = _saleFilters[window._saleFilter] ? window._saleFilter : '';
    if (saleFilter) packages = packages.filter(row => _saleRowMatches(row, saleFilter));
    const compact = typeof _isCompactStudentViewport === 'function' && _isCompactStudentViewport();
    const purchaseSlice = _visiblePaymentsSlice('purchases', packages);
    const showColumn = { staff: purchaseSlice.rows.some(p => String(p.staff_name || '').trim()), repeat: packages.some(p => p.repeat_months > 0),
      note: packages.some(p => String(p.note || '').trim()) };
    const colSpan = 5 + Object.values(showColumn).filter(Boolean).length;
    const header = salesHeaderHtml('sales', { search, sums: `${totalHtml}<span class="sale-open-sums" id="sale-open-sums"></span>`,
      filters: `${_financeCustomerFilterHtml()}<div class="chip-bar" id="sale-state-chips" role="group" aria-label="${_invoiceText('وضعیت پرداخت', 'Payment state')}"></div>` });

    let html = `${accountCustomerTabsHtml(tab, search)}${incomeQuickFilterHtml('purchases')}<div class="table-card tbl-responsive customer-sales-table">${header}`;

    const layout = _buildIncomeMonthLayout(purchaseSlice.rows, packages, 'start_date', _purchasesMonthHeaderStats);

    if (packages.length === 0) {
      html += `<div class="empty"><span>🛒</span>${saleFilter ? _invoiceText('فروشی با این وضعیت پیدا نشد', 'No sales with this status') : split ? 'فروش تکی پیدا نشد' : 'فروشی پیدا نشد'}</div>`;
    } else if (compact) {
      html += '<div class="mpay-list">';
      for (const block of layout) {
        if (block.kind === 'month') {
          html += `<div class="payments-month-banner">${escapeHtml(_purchasesMonthHeaderLabel(block.mk, block.stats))}</div>`;
        } else {
          html += block.p.invoiceRows ? _invoicePackageGroupsHtml(block.p.invoiceRows) : _purchaseHistoryMobileCardHtml(block.p);
        }
      }
      html += '</div>';
    } else {
      html += `<table>
        <thead><tr><th>${_entityWord()}</th><th>خدمت / محصول</th>${showColumn.staff ? '<th>مجری</th>' : ''}<th>مبلغ کل</th><th>شروع / سررسید پرداخت</th>${showColumn.repeat ? '<th>تکرار</th>' : ''}${showColumn.note ? '<th>توضیحات</th>' : ''}<th>عملیات</th></tr></thead>
        <tbody>`;
      for (const block of layout) {
        if (block.kind === 'month') {
          html += `<tr class="payments-month-row"><td colspan="${colSpan}">${escapeHtml(_purchasesMonthHeaderLabel(block.mk, block.stats))}</td></tr>`;
          continue;
        }
        const p = block.p;
        if (p.invoiceRows) {
          html += `<tr class="customer-sale-row"><td colspan="${colSpan}">${_invoicePackageGroupsHtml(p.invoiceRows)}</td></tr>`;
          continue;
        }
        html += `<tr class="customer-sale-row">
          <td data-label="مشتری" style="font-weight:500">${incomeStudentHistoryButton(p.student_id, `${escapeHtml(p.name)} ${escapeHtml(p.lname)}`, 'sales')}</td>
          <td data-label="خدمت / محصول">${_purchaseTypeDisplayHtml(p)}</td>
          ${showColumn.staff ? `<td data-label="مجری" style="font-size:11px;color:var(--text2)">${p.staff_name ? incomeFilterButton('staff', p.staff_name, p.staff_name, escapeHtml(p.staff_name)) : '—'}</td>` : ''}
          <td data-label="مبلغ کل"><span class="amount amount-paid">${_packageMoneyLabel(p)}</span><div class="sale-state" data-sale-state="${p.id}"${p.saleGroupRows && p.saleGroupRows.length > 1 ? ` data-sale-group-ids="${p.saleGroupRows.map(x => x.id).join(',')}"` : ''}></div></td>
          <td data-label="تاریخ" style="color:var(--text2)">
            <div>شروع: ${DateService.disp(p.start_date) || '—'}</div>
            <div style="font-size:10px;color:${_isPackageChargeable(p) ? 'var(--green)' : 'var(--amber)'};margin-top:2px">سررسید پرداخت: ${DateService.disp(p.payment_due_date) || '—'}${_isPackageChargeable(p) ? '' : ' · آینده'}</div>
          </td>
          ${showColumn.repeat ? `<td data-label="تکرار" style="font-size:11px;color:var(--text2)">${p.repeat_months > 0 ? (Number(p.repeat_months) === 1 ? 'ماهانه' : `هر ${fa(p.repeat_months)} ماه`) : 'یک‌بار'}</td>` : ''}
          ${showColumn.note ? `<td data-label="توضیحات" class="purchase-note-cell" style="font-size:11px;color:var(--text3)">${_purchaseNoteDisplayHtml(p.note)}</td>` : ''}
          <td data-label="عملیات">${_purchaseHistoryRowMenuHtml(p)}</td>
        </tr>`;
      }
      html += '</tbody></table>';
    }
    html += `${_paymentsMoreButtonHtml('purchases', purchaseSlice.remaining)}</div>`;
    const packagePaging = _businessPagingState('packages');
    const morePackages = (purchaseSlice.remaining > 0 || packagePaging.done) ? '' :
      '<button class="todo-show-more" onclick="_loadMoreBusiness(\'packages\')">دریافت فروش‌های بیشتر</button>';
    html += _paymentsSyncingHtml(syncing);
    setContent(html + morePackages);

  } else if (tab === 'payments') {
    const allPayments = await window.api.payments.getAll();
    let payments = allPayments;
    if (q) {
      const customers = new Map((_db.students || []).map(customer => [String(customer.id), customer]));
      const normalized = _tpSearchNormalize(q);
      payments = payments.filter(p => financeCustomerSearchMatch(customers.get(String(p.student_id)) || p, q) ||
        [p.cheque?.sayad_id, p.cheque?.serial].some(value => _tpSearchNormalize(value).includes(normalized)));
    }
    payments = filterIncomeRows('payments', payments);
    payments = _filterPaymentsHistoryView(payments);
    payments = _sortPaymentsNewestFirst(payments);
    const showAccountColumn = _paymentsHistoryShowAccountColumn(allPayments);
    const filter = ['settled', 'pending', 'bounced', 'returned'].includes(window._receiptFilter) ? window._receiptFilter : 'all';
    const methodFilter = ['card', 'pos', 'cash', 'cheque'].includes(window._receiptMethodFilter) ? window._receiptMethodFilter : 'all';
    const header = receiptsHeaderHtml(payments, filter, search, methodFilter);
    if (methodFilter !== 'all') payments = payments.filter(p => _receiptMethodKey(p) === methodFilter);
    if (filter !== 'all') payments = payments.filter(p => _receiptState(p) === filter);
    const showNote = payments.some(p => String(p.note || '').trim());
    const colSpan = 5 + Number(showAccountColumn) + Number(showNote);
    const compact = typeof _isCompactStudentViewport === 'function' && _isCompactStudentViewport();

    let html = `${accountCustomerTabsHtml(tab, search)}${incomeQuickFilterHtml('payments')}<div class="table-card tbl-responsive customer-payments-table">${header}`;

    const paymentSlice = _visiblePaymentsSlice('payments', payments);
    const layout = _buildPaymentsMonthLayout(paymentSlice.rows, payments);

    if (payments.length === 0) {
      html += `<div class="empty"><span>💳</span>${filter === 'all' ? 'دریافتی ثبت نشده' : 'دریافتی با این وضعیت نیست'}</div>`;
    } else if (compact) {
      html += '<div class="mpay-list">';
      for (const block of layout) {
        if (block.kind === 'month') {
          html += `<div class="payments-month-banner">${escapeHtml(_paymentsMonthHeaderLabel(block.mk, block.stats))}</div>`;
        } else {
          html += _paymentHistoryMobileCardHtml(block.p, showAccountColumn);
        }
      }
      html += '</div>';
    } else {
      const accountTh = showAccountColumn ? '<th>واریز به حساب</th>' : '';
      html += `<table>
        <thead><tr><th>${_entityWord()}</th><th>بابت</th><th>مبلغ</th><th>تاریخ</th>${accountTh}${showNote ? '<th>یادداشت</th>' : ''}<th>عملیات</th></tr></thead>
        <tbody>`;
      for (const block of layout) {
        if (block.kind === 'month') {
          html += `<tr class="payments-month-row"><td colspan="${colSpan}">${escapeHtml(_paymentsMonthHeaderLabel(block.mk, block.stats))}</td></tr>`;
          continue;
        }
        const p = block.p;
        const accountTd = showAccountColumn
          ? `<td data-label="واریز به حساب" style="font-size:11px;color:${p.account_label ? 'var(--accent2)' : 'var(--text3)'}">${escapeHtml(p.account_label || '—')}</td>`
          : '';
        html += `<tr class="customer-payment-row">
          <td data-label="مشتری" style="font-weight:500">${incomeStudentHistoryButton(p.student_id, `${escapeHtml(p.name)} ${escapeHtml(p.lname)}`, 'payments')}</td>
          <td data-label="بابت">${_paymentHistoryPackageCell(p)}</td>
          <td data-label="مبلغ">${_paymentHistoryAmountCell(p)}</td>
          <td data-label="تاریخ" style="color:var(--text2);white-space:nowrap">${_invoiceDisplayDate(p.date_jalali)}</td>
          ${accountTd}
          ${showNote ? `<td data-label="یادداشت" style="color:var(--text3);font-size:11px">${escapeHtml(p.note || '')}</td>` : ''}
          <td data-label="عملیات">${_paymentHistoryRowMenuHtml(p)}</td>
        </tr>`;
      }
      html += '</tbody></table>';
    }
    html += `${_paymentsMoreButtonHtml('payments', paymentSlice.remaining)}</div>`;
    const paymentPaging = _businessPagingState('payments');
    const morePayments = (paymentSlice.remaining > 0 || paymentPaging.done) ? '' :
      '<button class="todo-show-more" onclick="_loadMoreBusiness(\'payments\')">دریافت دریافت‌های بیشتر</button>';
    html += _paymentsSyncingHtml(syncing);
    setContent(html + morePayments);
    // پرداخت‌هایی که مشتری‌ها در تیم‌پالس اعلام کرده‌اند (app-partylinks.js)
    try {
      if (typeof _tpEnsureChunk === 'function') {
        _tpEnsureChunk('app-partylinks.js').then(() => window._tpInjectClaimsBanner && window._tpInjectClaimsBanner()).catch(() => {});
      }
    } catch (e) {}
  } else {
    await renderReminders(search, true, accountCustomerTabsHtml(tab, search));
  }
  void _fillSalesSummary();

  if (search || reminderSearchFocused) {
    requestAnimationFrame(() => {
      if (currentPage !== 'payments' || _paymentsTab !== tab) return;
      const sp = document.querySelector('#content .income-inline-search input') ||
                 document.querySelector('#topbar-actions .table-search input, #tp-page-search input') ||
                 document.querySelector('.table-search input');
      if (sp) { sp.focus(); try { sp.setSelectionRange(search.length, search.length); } catch(e){} }
    });
  }
}

// ════════════════════════════════════════════════════════════════════════════
// SESSIONS PAGE
// ════════════════════════════════════════════════════════════════════════════

function familyActionsHtml(familyId) {
  return `<div class="family-actions" data-family-actions="${familyId}">
    <button type="button" class="family-actions-trigger" aria-label="عملیات گروه" aria-haspopup="menu" aria-expanded="false" onclick="toggleFamilyActions(event, ${familyId})">•••</button>
    <div class="family-actions-menu" role="menu" aria-label="عملیات گروه">
      <button role="menuitem" onclick="openFamilySummaryStatement(${familyId})">📊 صورتحساب تجمیعی (به تفکیک پروژه)</button>
      <button role="menuitem" onclick="openFamilyTransactions(${familyId})">📑 ریز همه تراکنش‌ها</button>
      <button role="menuitem" onclick="openFamilySalesHistory(${familyId})">🛒 تاریخچه فروش به گروه</button>
      <button role="menuitem" onclick="openFamilyPaymentsHistory(${familyId})">💳 تاریخچه دریافت از گروه</button>
      <button role="menuitem" onclick="openQuickNewFamilyProject(${familyId})">＋ افزودن زیرحساب / پروژه جدید</button>
      <button role="menuitem" onclick="openAddFamilyMemberById(${familyId})">＋ افزودن عضو موجود</button>
      <button role="menuitem" class="danger" onclick="deleteFamilyById(${familyId})">🗑 حذف گروه</button>
    </div>
  </div>`;
}


function closeFamilyActions() {
  document.querySelectorAll('.family-actions.open').forEach(wrap => {
    wrap.classList.remove('open');
    wrap.querySelector('.family-actions-trigger')?.setAttribute('aria-expanded', 'false');
  });
}


function toggleFamilyActions(event, familyId) {
  event.stopPropagation();
  const wrap = document.querySelector(`[data-family-actions="${familyId}"]`);
  const shouldOpen = wrap && !wrap.classList.contains('open');
  closeFamilyActions();
  if (shouldOpen) {
    wrap.classList.add('open');
    wrap.querySelector('.family-actions-trigger')?.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => wrap.querySelector('.family-actions-menu button')?.focus());
  }
}

document.addEventListener('click', event => {
  if (!event.target.closest('.family-actions')) closeFamilyActions();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    const trigger = document.querySelector('.family-actions.open .family-actions-trigger');
    closeFamilyActions();
    trigger?.focus();
  }
});


function familyGroupsSectionHtml(families, search = '', { showWalletColumn = true, accountBalanceView = false } = {}) {
  const q = String(search || '').trim().toLowerCase();
  let list = families;
  if (q) {
    list = list.filter(f => String(f.name || '').toLowerCase().includes(q) ||
      (f.members || []).some(m => `${m.name || ''} ${m.lname || ''}`.toLowerCase().includes(q)));
  }
  if (stuChip === 'debt') list = list.filter(f => f.totalBalance > 0);
  else if (stuChip === 'paid') list = list.filter(f => f.totalBalance <= 0);

  if (!families.length) {
    return `<div class="table-card" style="margin-top:16px">
      <div class="table-header"><span class="title">گروه‌های مشترک</span></div>
      <div class="empty"><span>👨‍👩‍👧</span>
        هنوز گروه مشترکی ساخته نشده. اگر چند ${_entityWord()} با هم (مثلاً زن و شوهر) پرداخت می‌کنند، یک گروه بسازید.
      </div>
    </div>`;
  }
  if (!list.length) {
    return `<div class="table-card" style="margin-top:16px">
      <div class="table-header"><span class="title">گروه‌های مشترک</span></div>
      <div class="empty"><span>🔎</span>گروهی با این فیلتر پیدا نشد</div>
    </div>`;
  }

  let html = `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin:18px 2px 10px">
    <div style="font-size:13px;font-weight:800;color:var(--text)">گروه‌های مشترک</div>
    <div style="font-size:11px;color:var(--text3)">${fa(list.length)} گروه</div>
  </div>`;
  const memberColSpan = 6 + (showWalletColumn ? 1 : 0) + (accountBalanceView ? 0 : 1);
  const walletTh = showWalletColumn ? '<th>کیف پول</th>' : '';
  const statusTh = accountBalanceView ? '' : '<th>وضعیت</th>';
  list.forEach(f => {
    const familyBalanceLabel = f.totalBalance > 0 ? 'بدهی مشترک' : f.totalBalance < 0 ? 'اعتبار مشترک' : 'مانده مشترک';
    const members = _sortAccountStudentsDefault(f.members || []);
    const walletSummary = showWalletColumn
      ? `<div><div style="font-size:10px;color:var(--text3);margin-bottom:3px">کیف پول کل</div><div style="font-size:13px;font-weight:800;color:var(--blue)">${fmt(f.totalWallet)} ${_curShort()}</div></div>`
      : '';
  const balanceCell = (m) => (accountBalanceView ? studentAccountBalanceHtml(m.balance) : balanceHtml(m.balance));
  const walletTd = (m) => (showWalletColumn
    ? `<td>${Number(m.wallet) !== 0 ? `<span class="wallet-badge">👛 ${fmt(m.wallet)}</span>` : '<span class="wallet-badge empty">—</span>'}</td>`
    : '');
  const statusTd = (m) => (accountBalanceView ? '' : `<td>${statusHtml(m.balance)}</td>`);
    html += `
    <div class="table-card family-card tbl-responsive">
      <div class="table-header family-card-header">
        <span class="title">👥 ${escapeHtml(f.name)}</span>
        ${familyActionsHtml(f.id)}
        <span class="family-card-total">${familyBalanceLabel}: ${familyBalanceHtml(f.totalBalance)}</span>
        <div class="family-card-quick-btns">
          <button type="button" class="btn btn-ghost btn-sm" onclick="openFamilySummaryStatement(${f.id})">📊 صورتحساب تجمیعی</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="openQuickNewFamilyProject(${f.id})">+ پروژه / زیرحساب</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;padding:10px 12px;border-bottom:1px solid var(--border);background:rgba(255,255,255,.015)">
        <div><div style="font-size:10px;color:var(--text3);margin-bottom:3px">قرارداد کل</div><div style="font-size:13px;font-weight:800;color:var(--text)">${fmt(f.totalAmount)} ${_curShort()}</div></div>
        <div><div style="font-size:10px;color:var(--text3);margin-bottom:3px">پرداخت‌شده کل</div><div style="font-size:13px;font-weight:800;color:var(--green)">${fmt(f.totalPaid)} ${_curShort()}</div></div>
        ${walletSummary}
        <div><div style="font-size:10px;color:var(--text3);margin-bottom:3px">${familyBalanceLabel}</div><div style="font-size:13px;font-weight:800">${familyBalanceHtml(f.totalBalance)}</div></div>
      </div>
      <table>
        <thead><tr><th>نام</th><th>پکیج‌ها</th><th>قرارداد کل</th><th>پرداخت‌شده</th>${walletTh}<th>مانده حساب</th>${statusTh}<th>عملیات</th></tr></thead>
        <tbody>
          ${members.length === 0
            ? `<tr><td colspan="${memberColSpan}"><div class="empty">عضوی ندارد — از ویرایش مشتری، عضو اضافه کن</div></td></tr>`
            : members.map(m => `
              <tr>
                <td style="font-weight:500">${escapeHtml(m.name)} ${escapeHtml(m.lname)}</td>
                <td>${pkgTagsHtml(m.packages)}</td>
                <td><span class="amount amount-neutral">${fmt(m.totalAmount)}</span>${fxBooksHtml(m.fxBooks, 'contract')}</td>
                <td><span class="amount amount-paid">${fmt(m.totalPaid)}</span>${fxBooksHtml(m.fxBooks, 'paid')}</td>
                ${walletTd(m)}
                <td>${balanceCell(m)}${accountBalanceView ? fxBooksHtml(m.fxBooks, 'balance') : ''}</td>
                ${statusTd(m)}
                <td>${studentAccountRowMenuHtml(m, `fam-${f.id}-menu-${m.id}`)}</td>
              </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
  });
  return html;
}


async function renderFamilies(embedded = currentPage === 'payments', search = '') {
  const opts = arguments[2] || {};
  if (!opts.preloaded) await _ensureCompleteBusinessParts(['students', 'payments', 'families']);
  const familyPaging = _businessPagingState('families');
  if (!embedded) updateTopbarActions('');
  else updateTopbarActions(accountCustomerTopbarHtml('families', search));
  FAMILIES = await window.api.families.getAll();
  allStudents = await window.api.students.getAll();
  const financeStudents = _studentsForFinance();
  { const _sb = document.getElementById('student-badge'); if (_sb) { _sb.textContent = fa(allStudents.length); _sb.style.display = allStudents.length ? '' : 'none'; } }
  const prefix = embedded ? accountCustomerTabsHtml('families') + incomeInlineSearchHtml(search)
    : `<div class="tp-page-head-bar">${familyAddButtonHtml()}</div>`;
  const filtered = _sortAccountStudentsDefault(filterAccountStudents(financeStudents, search));
  const totalReceivedToman = _totalTomanPaymentsReceived();
  const showWalletColumn = financeStudents.some(s => Number(s.wallet) !== 0)
    || (FAMILIES || []).some(f => (f.members || []).some(m => Number(m.wallet) !== 0));
  // Embedded inside renderPayments: the outer render already synced the
  // "show more" counter with its full key (search + filters). Re-syncing here
  // with a different key reset the counter on every render, so «موارد بیشتر»
  // never showed more rows.
  const familySlice = embedded ? _visiblePaymentsSlice('families', filtered) : null;
  const html = `${prefix}
  ${studentAccountOverviewHtml(financeStudents, filtered, {
    showSessions: false,
    menuPrefix: 'acct',
    totalReceivedToman,
    showWalletColumn,
    accountBalanceView: true,
    ...(familySlice ? { slice: familySlice, moreButtonHtml: _paymentsMoreButtonHtml('families', familySlice.remaining) } : {}),
  })}
  ${familyGroupsSectionHtml(FAMILIES, search, { showWalletColumn, accountBalanceView: true })}`;
  setContent(html + _paymentsSyncingHtml(opts.syncing) + (familyPaging.done ? '' :
    '<button class="todo-show-more" onclick="_loadMoreBusiness(\'families\')">دریافت گروه‌های بیشتر</button>'));
}


function openNewFamily() {
  const membersChecklist = allStudents.map(x => `
    <label class="pkg-check" for="fam-new-member-${x.id}" style="width:100%;justify-content:flex-start">
      <input type="checkbox" id="fam-new-member-${x.id}" class="fam-member-cb" value="${x.id}" onchange="_tpSyncPkgCheckFromInput(this)"> ${escapeHtml(`${x.name} ${x.lname}`.trim())}
    </label>`).join('');

  openModal('افزودن گروه / پروژه‌های مشترک', `
    <div class="form-group full">
      <label class="form-label">نام گروه یا مشتری اصلی *</label>
      <input class="form-input" id="f-fam-name" placeholder="مثلاً: مهندس سامان صفی یا خانواده محمدی">
    </div>
    <div class="form-section">اعضا یا پروژه‌های زیرمجموعه</div>
    <div class="pkg-row" style="flex-direction:column;align-items:stretch">${membersChecklist || '<span style="color:var(--text3);font-size:12px">موردی ثبت نشده</span>'}</div>
  `, [
    { label: 'ایجاد', cls: 'btn-primary', action: 'saveNewFamily()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  setTimeout(() => document.getElementById('f-fam-name')?.focus(), 50);
}

// ── صورتحساب تجمیعی گروه (به تفکیک پروژه / زیرحساب) و افزودن سریع زیرحساب ──
let _familySummaryState = null;

function _familySummaryData(fam) {
  const members = _sortAccountStudentsDefault(fam?.members || []);
  const rows = members.map((m, idx) => {
    const label = `${m.name || ''} ${m.lname || ''}`.trim() || `زیرحساب ${idx + 1}`;
    const total = Math.round(Number(m.totalAmount) || 0);
    const paid = Math.round(Number(m.totalPaid) || 0);
    const wallet = Math.round(Number(m.wallet) || 0);
    const balance = Math.round(Number(m.balance) || 0);
    return { id: m.id, idx: idx + 1, label, total, paid, wallet, balance };
  });
  const totalAmount = rows.reduce((s, r) => s + r.total, 0);
  const totalPaid = rows.reduce((s, r) => s + r.paid, 0);
  const totalWallet = rows.reduce((s, r) => s + r.wallet, 0);
  const totalBalance = rows.reduce((s, r) => s + r.balance, 0);
  const cur = typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان';
  const date = typeof formatJalali === 'function' && typeof todayJalali === 'function' ? formatJalali(...todayJalali()) : '';
  return { id: fam.id, name: fam.name || 'گروه', rows, totalAmount, totalPaid, totalWallet, totalBalance, cur, date };
}

function _familySummaryPlainText(summary) {
  const brand = typeof _thermalReceiptBrand === 'function' ? _thermalReceiptBrand() : { name: '' };
  const balLabel = summary.totalBalance > 0 ? 'جمع کل بدهی' : summary.totalBalance < 0 ? 'جمع کل بستانکاری' : 'وضعیت کل';
  const balVal = summary.totalBalance === 0
    ? 'تسویه کامل ✓'
    : `${fmt(Math.abs(summary.totalBalance))} ${summary.cur}`;
  const words = summary.totalBalance !== 0 && typeof _numToPersianWords === 'function'
    ? ` (${_numToPersianWords(Math.abs(summary.totalBalance))} ${summary.cur})`
    : '';
  const lines = [
    brand.name ? `${brand.name}` : '',
    `📊 صورتحساب تجمیعی: ${summary.name}`,
    summary.date ? `تاریخ: ${summary.date}` : '',
    '──────────',
    ...summary.rows.map(r => {
      const st = r.balance > 0 ? `مانده بدهی: ${fmt(r.balance)} ${summary.cur}`
        : r.balance < 0 ? `بستانکار: ${fmt(Math.abs(r.balance))} ${summary.cur}`
        : 'تسویه ✓';
      return `${fa(r.idx)}. ${r.label} — ${st}`;
    }),
    '──────────',
    `جمع کل فروش/قرارداد: ${fmt(summary.totalAmount)} ${summary.cur}`,
    `جمع کل پرداخت‌شده: ${fmt(summary.totalPaid)} ${summary.cur}`,
    `${balLabel}: ${balVal}${words}`,
  ];
  return lines.filter(Boolean).join('\n');
}

function _familySummaryPrintHtml(summary) {
  const e = escapeHtml;
  const brand = typeof _thermalReceiptBrand === 'function' ? _thermalReceiptBrand() : { name: '', phone: '', address: '', footer: '' };
  const balLabel = summary.totalBalance > 0 ? 'جمع کل بدهی' : summary.totalBalance < 0 ? 'جمع کل بستانکاری' : 'مانده کل';
  const words = summary.totalBalance !== 0 && typeof _numToPersianWords === 'function'
    ? `${_numToPersianWords(Math.abs(summary.totalBalance))} ${summary.cur}` : '';
  const rowsHtml = summary.rows.map(r => `<tr>
    <td>${fa(r.idx)}</td>
    <td><strong>${e(r.label)}</strong></td>
    <td>${fmt(r.total)}</td>
    <td>${fmt(r.paid)}</td>
    <td class="${r.balance > 0 ? 'is-debt' : r.balance < 0 ? 'is-credit' : 'is-ok'}">${r.balance === 0 ? 'تسویه ✓' : `${fmt(Math.abs(r.balance))}${r.balance < 0 ? ' (بستانکار)' : ''}`}</td>
  </tr>`).join('');
  return `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>صورتحساب تجمیعی ${e(summary.name)}</title>
<style>
@page{size:A4;margin:12mm}
*{box-sizing:border-box}body{font:13px/1.6 Tahoma,Arial,sans-serif;color:#111;background:#fff;max-width:190mm;margin:0 auto;padding:12px}
header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #222;padding-bottom:8px;margin-bottom:12px}
header h1{font-size:18px;margin:0 0 4px}header p{margin:2px 0;color:#444;font-size:12px}
table{width:100%;border-collapse:collapse;margin-top:8px}
th,td{border:1px solid #ccc;padding:7px 8px;text-align:start}th{background:#f3f4f6}
td.is-debt{color:#b91c1c;font-weight:700}td.is-credit{color:#1d4ed8;font-weight:700}td.is-ok{color:#15803d;font-weight:700}
.total-box{margin-top:14px;padding:10px 12px;border:2px solid #222;border-radius:8px;background:#fafafa}
.total-row{display:flex;justify-content:space-between;font-size:15px;font-weight:800}
.total-words{margin-top:4px;font-size:12px;color:#444}
@media print{body{padding:0;max-width:none}}
</style></head><body>
<header>
  <div><h1>${e(brand.name || 'صورتحساب تجمیعی')}</h1>${brand.phone ? `<p><bdi dir="ltr">${e(brand.phone)}</bdi></p>` : ''}${brand.address ? `<p>${e(brand.address)}</p>` : ''}</div>
  <div><strong>صورتحساب تجمیعی پروژه‌ها / زیرحساب‌ها</strong><p>طرف حساب: <strong>${e(summary.name)}</strong></p><p>تاریخ: ${e(summary.date)}</p></div>
</header>
<table>
  <thead><tr><th>ردیف</th><th>پروژه / زیرحساب</th><th>کل فروش (${e(summary.cur)})</th><th>پرداخت‌شده (${e(summary.cur)})</th><th>مانده (${e(summary.cur)})</th></tr></thead>
  <tbody>${rowsHtml}</tbody>
</table>
<div class="total-box">
  <div class="total-row"><span>${e(balLabel)} (${fa(summary.rows.length)} زیرحساب):</span><span>${summary.totalBalance === 0 ? 'تسویه کامل ✓' : `${fmt(Math.abs(summary.totalBalance))} ${e(summary.cur)}`}</span></div>
  ${words ? `<div class="total-words">به حروف: ${e(words)}</div>` : ''}
</div>
${brand.footer ? `<p style="margin-top:14px;text-align:center;color:#555;font-size:12px">${e(brand.footer)}</p>` : ''}
</body></html>`;
}

async function openFamilySummaryStatement(familyId) {
  await _ensureCompleteBusinessParts(['students', 'payments', 'families']);
  FAMILIES = await window.api.families.getAll();
  const fam = (FAMILIES || []).find(f => Number(f.id) === Number(familyId));
  if (!fam) { showToast('گروه پیدا نشد', 'error'); return; }
  const summary = _familySummaryData(fam);
  _familySummaryState = summary;
  const balLabel = summary.totalBalance > 0 ? 'جمع کل بدهی' : summary.totalBalance < 0 ? 'جمع کل بستانکاری' : 'وضعیت کل';
  const words = summary.totalBalance !== 0 && typeof _numToPersianWords === 'function'
    ? `<div class="fam-sum-words">به حروف: ${escapeHtml(_numToPersianWords(Math.abs(summary.totalBalance)))} ${escapeHtml(summary.cur)}</div>` : '';
  const rowsHtml = summary.rows.length
    ? summary.rows.map(r => `<tr>
        <td>${fa(r.idx)}</td>
        <td><button type="button" class="btn-link" onclick="closeModal();openStudentDetail(${r.id})"><strong>${escapeHtml(r.label)}</strong></button></td>
        <td>${fmt(r.total)}</td>
        <td style="color:var(--green)">${fmt(r.paid)}</td>
        <td>${balanceHtml(r.balance)}</td>
        <td class="fam-sum-row-acts">
          <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();openNewPurchase(${r.id})" title="ثبت فروش برای این پروژه">🛍 فروش</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();openAddPayment(${r.id})" title="ثبت دریافت برای این پروژه">💳 دریافت</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();openStudentTransactions(${r.id})" title="صورتحساب این پروژه" aria-label="صورتحساب">📑</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();openStudentModal(${r.id})" title="ویرایش نام یا مشخصات" aria-label="ویرایش">✏️</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();deleteStudent(${r.id})" title="حذف این زیرحساب" aria-label="حذف">🗑</button>
        </td>
      </tr>`).join('')
    : `<tr><td colspan="6"><div class="empty">هنوز پروژه یا زیرحسابی ثبت نشده است.</div></td></tr>`;
  const mobileCardsHtml = summary.rows.length
    ? summary.rows.map(r => `<div class="fam-sum-mcard">
        <div class="fam-sum-mcard-top">
          <button type="button" class="btn-link" onclick="closeModal();openStudentDetail(${r.id})"><strong>${fa(r.idx)}. ${escapeHtml(r.label)}</strong></button>
          <span>${balanceHtml(r.balance)}</span>
        </div>
        <div class="fam-sum-mcard-nums">
          <span>فروش: <b>${fmt(r.total)}</b></span>
          <span>پرداخت‌شده: <b style="color:var(--green)">${fmt(r.paid)}</b></span>
        </div>
        <div class="fam-sum-mcard-acts">
          <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();openNewPurchase(${r.id})">🛍 فروش</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();openAddPayment(${r.id})">💳 دریافت</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();openStudentTransactions(${r.id})" aria-label="صورتحساب">📑</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();openStudentModal(${r.id})" aria-label="ویرایش">✏️</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();deleteStudent(${r.id})" aria-label="حذف">🗑</button>
        </div>
      </div>`).join('')
    : '<div class="empty">هنوز پروژه یا زیرحسابی ثبت نشده است.</div>';
  openModal(`📂 پروژه‌ها و صورتحساب تجمیعی — ${escapeHtml(summary.name)}`, `
    <div class="fam-sum-banner">
      <div><span>تعداد زیرحساب / پروژه</span><strong>${fa(summary.rows.length)} مورد</strong></div>
      <div><span>کل فروش / قرارداد</span><strong>${fmt(summary.totalAmount)} ${escapeHtml(summary.cur)}</strong></div>
      <div><span>کل پرداخت‌شده</span><strong style="color:var(--green)">${fmt(summary.totalPaid)} ${escapeHtml(summary.cur)}</strong></div>
      <div><span>${balLabel}</span><strong>${familyBalanceHtml(summary.totalBalance)}</strong></div>
    </div>
    ${words}
    <div class="tbl-responsive fam-sum-table-wrap">
      <table>
        <thead><tr><th>#</th><th>پروژه / زیرحساب</th><th>کل فروش</th><th>پرداخت‌شده</th><th>مانده</th><th>عملیات سریع</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <div class="fam-sum-mcards">${mobileCardsHtml}</div>
  `, [
    { label: '＋ پروژه جدید', cls: 'btn-primary fam-sum-primary', action: `openQuickNewFamilyProject(${Number(familyId)})` },
    { label: '💬 ارسال به مشتری', cls: 'btn-ghost fam-sum-sec', action: 'sendFamilySummaryStatement()' },
    { label: '📋 کپی متن', cls: 'btn-ghost fam-sum-sec', action: 'copyFamilySummaryStatement()' },
    { label: '🖨 چاپ / PDF', cls: 'btn-ghost fam-sum-sec', action: 'printFamilySummaryStatement()' },
    { label: '📑 ریز تراکنش‌ها', cls: 'btn-ghost fam-sum-sec', action: `openFamilyTransactions(${Number(familyId)})` },
    { label: 'بستن', cls: 'btn-ghost fam-sum-close', action: 'closeModal()' },
  ], { overlayClass: 'fam-sum-modal' });
}

function sendFamilySummaryStatement() {
  if (!_familySummaryState) return;
  const text = _familySummaryPlainText(_familySummaryState);
  const memberIds = (_familySummaryState.rows || []).map(r => Number(r.id));
  const pool = [...(allStudents || []), ...((_db && _db.students) || [])];
  const withPhone = memberIds.map(id => pool.find(s => Number(s.id) === id)).find(s => s && String(s.phone || '').trim());
  const targetId = Number(withPhone?.id || memberIds[0] || 0);
  if (targetId && typeof openCustomerMessageModal === 'function') {
    closeModal();
    openCustomerMessageModal(targetId, '', text);
  } else {
    void copyFamilySummaryStatement();
  }
}

async function copyFamilySummaryStatement() {
  if (!_familySummaryState) return;
  try {
    await navigator.clipboard.writeText(_familySummaryPlainText(_familySummaryState));
    showToast('متن صورتحساب تجمیعی کپی شد ✓', 'success');
  } catch { showToast('کپی انجام نشد', 'error'); }
}

function printFamilySummaryStatement() {
  if (!_familySummaryState) return;
  const popup = window.open('', '_blank', 'width=860,height=720');
  if (!popup) return showToast('مرورگر پنجره چاپ را مسدود کرد', 'error');
  popup.opener = null;
  popup.document.open();
  popup.document.write(_familySummaryPrintHtml(_familySummaryState));
  popup.document.close();
  popup.focus();
  setTimeout(() => { if (!popup.closed) popup.print(); }, 300);
}

async function openQuickNewFamilyProject(familyId, fromStudentId = 0) {
  await _ensureCompleteBusinessParts(['students', 'families']);
  FAMILIES = await window.api.families.getAll();
  let fam = familyId ? (FAMILIES || []).find(f => Number(f.id) === Number(familyId)) : null;
  let baseName = fam?.name || '';
  if (!fam && fromStudentId) {
    const stu = (allStudents || []).find(x => Number(x.id) === Number(fromStudentId))
      || (_db.students || []).find(x => Number(x.id) === Number(fromStudentId));
    baseName = stu ? `${stu.name || ''} ${stu.lname || ''}`.trim() : '';
  }
  openModal(`+ افزودن پروژه / زیرحساب جدید${baseName ? ` برای «${escapeHtml(baseName)}»` : ''}`, `
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label" for="fam-proj-title">نام پروژه یا زیرحساب *</label>
        <input class="form-input" id="fam-proj-title" placeholder="مثلاً: پروژه ولنجک یا شعبه ۲">
        <span class="tp-field-hint">حساب، فاکتورها و پرداختی‌های این پروژه جدا ثبت می‌شود و جمع کل آن خودکار در گروه محاسبه می‌شود.</span>
      </div>
      <div class="form-group full">
        <label class="form-label" for="fam-proj-phone">شماره تماس مسئول پروژه (اختیاری)</label>
        <input class="form-input" id="fam-proj-phone" dir="ltr" inputmode="tel" placeholder="0912...">
      </div>
    </div>
  `, [
    { label: 'ثبت پروژه / زیرحساب', cls: 'btn-primary', action: `saveQuickNewFamilyProject(${Number(familyId || 0)}, ${Number(fromStudentId || 0)})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  setTimeout(() => document.getElementById('fam-proj-title')?.focus(), 50);
}

async function saveQuickNewFamilyProject(familyId, fromStudentId = 0) {
  const title = (document.getElementById('fam-proj-title')?.value || '').trim().replace(/\s+/g, ' ');
  if (!title) { showToast('نام پروژه یا زیرحساب را وارد کنید', 'error'); return; }
  const phone = (document.getElementById('fam-proj-phone')?.value || '').trim();
  let targetFamId = Number(familyId || 0);
  let famName = '';
  if (!targetFamId && fromStudentId) {
    const stu = (allStudents || []).find(x => Number(x.id) === Number(fromStudentId))
      || (_db.students || []).find(x => Number(x.id) === Number(fromStudentId));
    famName = stu ? `${stu.name || ''} ${stu.lname || ''}`.trim() : title;
    const createdFam = await window.api.families.add({ name: famName, member_ids: [Number(fromStudentId)] });
    targetFamId = Number(createdFam?.id || 0);
  } else {
    famName = (FAMILIES || []).find(f => Number(f.id) === targetFamId)?.name || '';
  }
  if (!targetFamId) { showToast('ساخت گروه انجام نشد', 'error'); return; }
  const res = await window.api.students.add({
    name: famName || title,
    lname: famName ? `(${title})` : '',
    phone,
    date: formatJalali(...todayJalali()),
    customer_category: 'پروژه',
    referral_source: 'متفرقه',
    packages: [],
  });
  const createdId = Number(res?.id || 0);
  if (createdId) {
    await window.api.students.setFamily({ id: createdId, family_id: targetFamId });
  }
  FAMILIES = await window.api.families.getAll();
  allStudents = await window.api.students.getAll();
  closeModal();
  showToast(`پروژه «${title}» ثبت شد ✓`, 'success');
  if (currentPage === 'payments' && _paymentsTab === 'families') {
    await renderFamilies(true, currentStudentAccountSearch());
  } else if (currentPage === 'families') {
    await renderFamilies(false, currentStudentAccountSearch());
  } else if (currentPage === 'students' && typeof renderStudents === 'function') {
    await renderStudents(typeof currentStudentAccountSearch === 'function' ? currentStudentAccountSearch() : '');
  }
  await openFamilySummaryStatement(targetFamId);
}


async function saveNewFamily() {
  const name = document.getElementById('f-fam-name')?.value.trim();
  if (!name) { showToast('نام گروه را وارد کنید', 'error'); return; }
  const memberIds = [...document.querySelectorAll('.fam-member-cb:checked')].map(cb => +cb.value);
  await window.api.families.add({ name, member_ids: memberIds });
  closeModal();
  showToast('گروه ایجاد شد ✓', 'success');
  await renderFamilies(currentPage === 'payments', currentStudentAccountSearch());
}


async function deleteFamily(id, name) {
  if (!await tpConfirm(`آیا مطمئن هستی به حذف حساب مشترک "${name}" یا خیر؟ (اعضا حذف نمی‌شوند، فقط اتصال‌شان قطع می‌شود)`)) return;
  await window.api.families.delete(id);
  showToast('گروه حذف شد', 'error');
  await renderFamilies(currentPage === 'payments', currentStudentAccountSearch());
}


function openAddFamilyMember(familyId, familyName) {
  allStudents = allStudents.length ? allStudents : [];
  const fam = FAMILIES.find(f => f.id === familyId);
  const memberIds = new Set((fam?.members || []).map(m => m.id));
  const candidates = allStudents.filter(s => !memberIds.has(s.id));

  if (candidates.length === 0) {
    showToast(`همه ${_entityWord(true)} ثبت‌شده عضو این گروه هستند`, '');
    return;
  }

  const list = candidates.map(s => `
    <label class="pkg-check" style="width:100%;justify-content:flex-start" onclick="this.classList.toggle('checked')">
      <input type="checkbox" class="fam-add-cb" value="${s.id}"> ${escapeHtml(s.name)} ${escapeHtml(s.lname)}
    </label>`).join('');

  openModal(`افزودن عضو به "${escapeHtml(familyName)}"`, `
    <div class="pkg-row" style="flex-direction:column;align-items:stretch">${list}</div>
  `, [
    { label: 'افزودن', cls: 'btn-primary', action: `saveAddFamilyMembers(${familyId}, ${escapeAttr(familyName)})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}


async function saveAddFamilyMembers(familyId, familyName) {
  const ids = [...document.querySelectorAll('.fam-add-cb:checked')].map(cb => +cb.value);
  if (ids.length === 0) { showToast('کسی را انتخاب نکردی', 'error'); return; }
  for (const id of ids) {
    await window.api.students.setFamily({ id, family_id: familyId });
  }
  closeModal();
  showToast('اضافه شد ✓', 'success');
  allStudents = await window.api.students.getAll();
  await renderFamilies(currentPage === 'payments', currentStudentAccountSearch());
}

// ════════════════════════════════════════════════════════════════════════════
// REMINDERS PAGE
// ════════════════════════════════════════════════════════════════════════════

const FINANCIAL_REMINDER_FILTERS = {
  open: 'انجام‌نشده', overdue: 'عقب‌افتاده', today: 'امروز',
  week: '۷ روز آینده', done: 'انجام‌شده',
};
let financialReminderFilter = 'open';

// What is still owed on each open reminder. Invoice reminders follow the invoice. A sale's
// own due-date reminder follows that sale. Renewals and repeating reminders are about a
// later purchase, so receipts for the current one do not reduce them.
function _reminderWhen(days) {
  const t = _invoiceText;
  if (!Number.isFinite(days)) return { label: t('بدون تاریخ', 'No date'), state: 'returned' };
  const count = Math.abs(days);
  const months = Math.floor(count / 30);
  const span = count < 60 ? `${fmt(count)} ${t('روز', 'days')}`
    : [`${fmt(months)} ${t('ماه', 'months')}`, count % 30 ? `${fmt(count % 30)} ${t('روز', 'days')}` : ''].filter(Boolean).join(t(' و ', ' '));
  if (days < 0) return { label: `${span} ${t('گذشته', 'overdue')}`, state: 'bounced' };
  if (days === 0) return { label: t('امروز', 'Today'), state: 'pending' };
  if (days === 1) return { label: t('فردا', 'Tomorrow'), state: 'pending' };
  return { label: `${span} ${t('دیگر', 'left')}`, state: days <= 7 ? 'pending' : 'later' };
}

function _reminderSubjectHtml(reminder) {
  const sale = (_db.packages || []).find(row => reminder.invoice_id
    ? row.invoice_id === reminder.invoice_id : String(row.id) === String(reminder.package_id));
  if (reminder.invoice_id && _moduleEnabled('invoices') && /^[\w-]+$/.test(reminder.invoice_id) && sale?.invoice_number) {
    return `<button type="button" class="invoice-open" onclick="openInvoiceDetail('${reminder.invoice_id}')">${_invoiceNumber(sale.invoice_number)}</button>`;
  }
  const title = _displayReminderTitle(reminder.title) || '';
  const generic = !title || ['یادآوری پرداخت فروش', 'سررسید پرداخت'].includes(title.trim());
  const product = generic && sale ? (_db.package_types || []).find(row => String(row.id) === String(sale.type_id))?.label : '';
  return incomeFilterButton('title', reminder.title || '', reminder.title || 'بدون عنوان', escapeHtml(product || title));
}

function _reminderSum(rows, balances) {
  const sums = new Map();
  for (const row of rows) {
    const { remaining, currency } = balances.get(String(row.id));
    sums.set(currency, (sums.get(currency) || 0) + remaining);
  }
  return [...sums].filter(([, sum]) => sum > 0).map(([currency, sum]) => _moneyLabel(sum, currency)).join(' + ');
}

function financialReminderMatches(reminder, filter) {
  // settled_now: پولش رسیده ولی خود یادآوری هنوز بسته نشده؛ بدهی باز نیست.
  if (filter === 'done') return !!(reminder.done || reminder.settled_now);
  if (reminder.done || reminder.settled_now) return false;
  if (filter === 'open') return true;
  if (!jalaliKey(reminder.due_date_jalali)) return false;
  const days = _daysUntil(reminder.due_date_jalali);
  if (filter === 'overdue') return days < 0;
  if (filter === 'today') return days === 0;
  return days >= 1 && days <= 7;
}

async function setFinancialReminderFilter(filter) {
  if (!Object.hasOwn(FINANCIAL_REMINDER_FILTERS, filter)) return;
  financialReminderFilter = filter;
  _paymentsListRenderKey = '';
  const embedded = currentPage === 'payments';
  const search = currentStudentAccountSearch();
  if (embedded) await renderPayments(search);
  else await renderReminders(search);
  document.querySelector('#financial-reminder-filters button[aria-pressed="true"]')?.focus();
}

async function renderReminders(search = '', embedded = false, contentPrefix = '') {
  const opts = arguments[3] || {};
  // See renderFamilies: when embedded, renderPayments owns the counter key.
  if (!embedded) _syncPaymentsListShown('reminders', search);
  if (!embedded) {
    updateTopbarActions(`
      <div class="payments-toolbar">
        <div class="payments-segmented" role="tablist" aria-label="تاریخچه مالی">
          <button role="tab" onclick="_tpPaymentsTab('purchases',1)">🛒 فروش</button>
          <button role="tab" onclick="_tpPaymentsTab('payments',1)">💳 دریافت</button>
          <button class="active" role="tab" aria-selected="true">🔔 یادآوری</button>
        </div>
        <div class="table-search">
          <span style="color:var(--text3)">🔍</span>
          <input placeholder="جستجوی یادآوری..." oninput="renderReminders(this.value)" value="${escapeHtml(search)}">
        </div>
      </div>
    `);
  }
  if (!opts.preloaded) {
    await _ensureCompleteBusinessParts(['students', 'reminders', 'payments', 'packages']);
    if (_moduleEnabled('invoices') && _teamPerm('payments')) await _ensureCompleteBusinessParts(['invoices']);
  }
  _reconcileOverdueRemindersForSettledCustomers();
  if (!window._tpDeferredAutoScanTimer) {
    window._tpDeferredAutoScanTimer = setTimeout(() => {
      window._tpDeferredAutoScanTimer = 0;
      try { _runAutomationScans(); } catch (e) {}
    }, 120);
  }
  const reminderPaging = _businessPagingState('reminders');
  allStudents = await window.api.students.getAll();
  const studentById = new Map(allStudents.map(s => [String(s.id), s]));
  const reminders = (await window.api.reminders.getAll()).filter(r => _isPaymentReminder(r) && (r.done || !_reminderPausedByArchive(r)));
  const balances = _liveReminderBalances(reminders);
  reminders.forEach(r => { const b = balances.get(String(r.id)); if (!r.done && b.amount > 0 && b.remaining <= 0) r.settled_now = true; });
  const today = jalaliKey(formatJalali(...todayJalali()));

  updateReminderBadges(_pendingPaymentReminderCount(reminders));

  const query = _tpSearchNormalize(search).trim();
  const filtered = (query
    ? reminders.filter(r => _tpSearchNormalize([r.name, r.lname, r.title, r.note].filter(Boolean).join(' ')).includes(query))
    : reminders).filter(r => {
      if (r.done) return true;
      if (Number(r.repeat_months || 0) > 0) return true;
      const student = studentById.get(String(r.student_id));
      if (!student) return true;
      const due = jalaliKey(r.due_date_jalali);
      return !(Number(student.balance || 0) <= 0 && due && due <= today);
    });
  const matching = filterIncomeRows('reminders', filtered);
  const quickFiltered = matching.filter(row => financialReminderMatches(row, financialReminderFilter))
    .sort((a, b) => {
      const aDue = jalaliKey(a.due_date_jalali) || Number.MAX_SAFE_INTEGER;
      const bDue = jalaliKey(b.due_date_jalali) || Number.MAX_SAFE_INTEGER;
      return financialReminderFilter === 'done' ? bDue - aDue : aDue - bDue;
    });
  const t = _invoiceText;
  const open = matching.filter(row => !row.done && !row.settled_now);
  const soon = open.filter(row => financialReminderMatches(row, 'today') || financialReminderMatches(row, 'week'));
  const sum = (label, rows, cls) => {
    const value = _reminderSum(rows, balances);
    return value ? `<span>${label} <strong class="${cls}">${value}</strong></span>` : '';
  };
  const filterLabels = { open: t('انجام‌نشده', 'Open'), overdue: t('عقب‌افتاده', 'Overdue'), today: t('امروز', 'Today'),
    week: t('۷ روز آینده', 'Next 7 days'), done: t('انجام‌شده', 'Done') };
  const chips = Object.keys(FINANCIAL_REMINDER_FILTERS).map(key => [key, matching.filter(row => financialReminderMatches(row, key)).length])
    .filter(([key, count]) => key === 'open' || key === financialReminderFilter || count);
  const header = financeListHeaderHtml({
    lead: reminderViewTabsHtml('reminders'),
    add: ['openAddReminder()', t('یادآوری جدید', 'New reminder')],
    canAdd: true, dateRange: false,
    searchHtml: embedded ? incomeInlineSearchHtml(search, true, t('مشتری یا یادآوری', 'Customer or reminder')) : '',
    filters: `<div class="chip-bar" id="financial-reminder-filters" aria-label="${t('فیلتر موعد یادآوری', 'Due filter')}">${chips.map(([key, count]) =>
      `<button type="button" class="chip ${key === financialReminderFilter ? 'active' : ''}" aria-pressed="${key === financialReminderFilter}"
        onclick="setFinancialReminderFilter('${key}')">${filterLabels[key]} ${fmt(count)}</button>`).join('')}</div>`,
    tools: `<button class="btn btn-ghost btn-sm sales-catalog" type="button" title="${t('افزایش قیمت تمدیدها', 'Raise renewal prices')}" onclick="openRenewalPriceIncrease()">↗ ${t('افزایش قیمت', 'Raise prices')}</button>`,
    sums: sum(t('عقب‌افتاده', 'Overdue'), open.filter(row => financialReminderMatches(row, 'overdue')), 'receipt-bounced') +
      sum(t('تا ۷ روز آینده', 'Due within 7 days'), soon, 'receipt-pending') + sum(t('کل در انتظار', 'Total expected'), open, ''),
  });
  const reminderSlice = _visiblePaymentsSlice('reminders', quickFiltered);
  const showRepeat = quickFiltered.some(row => Number(row.repeat_months) > 0);

  const dueInstallments = typeof installmentBooks === 'function' ? installmentBooks(null, null, true, search) : '';
  let html = `${contentPrefix}${dueInstallments ? '<details open class="installment-book"><summary>اقساط معوق و نزدیک · تا ۷ روز آینده</summary>' + dueInstallments + '</details>' : ''}${incomeQuickFilterHtml('reminders')}<div class="table-card tbl-responsive customer-reminders-table">${header}
    <table>
      <thead><tr><th>${_entityWord()}</th><th>${t('بابت', 'For')}</th><th>${t('سررسید', 'Due date')}</th><th>${t('مبلغ / مانده', 'Amount / Balance')}</th>${showRepeat ? `<th>${t('تکرار', 'Repeats')}</th>` : ''}<th>${t('وضعیت', 'Status')}</th><th>${t('عملیات', 'Actions')}</th></tr></thead>
      <tbody>`;

  if (quickFiltered.length === 0) {
    html += `<tr><td colspan="${showRepeat ? 7 : 6}"><div class="empty">${search.trim() ? 'یادآوری مطابق جست‌وجو پیدا نشد.' : 'یادآوری برای نمایش وجود ندارد.'}</div></td></tr>`;
  }

  reminderSlice.rows.forEach(r => {
    const reminderMenuId = `reminder-menu-${r.id}`;
    const { amount, remaining, pending, currency } = balances.get(String(r.id));
    const paid = amount > 0 && remaining === 0;
    const when = r.done || paid ? { label: t('پرداخت شد', 'Paid'), state: 'settled' } : _reminderWhen(jalaliKey(r.due_date_jalali) ? _daysUntil(r.due_date_jalali) : NaN);
    const isRenewal = !r.invoice_id && (r.source === 'auto_repeat' || /تجدید|تمدید/.test(String(r.title || '')));
    const stuSummary = isRenewal && !r.done ? (studentById.get(String(r.student_id)) || (typeof _resolveStudentFinanceSummary === 'function' ? _resolveStudentFinanceSummary(r.student_id) : null)) : null;
    const stuDebt = stuSummary && Number(stuSummary.balance) > 0 ? Number(stuSummary.balance) : 0;
    const notes = r.done ? [] : [
      isRenewal ? t('مبلغ تمدید دوره جدید', 'New cycle renewal') : '',
      isRenewal && stuDebt > 0 && Math.round(stuDebt) !== Math.round(remaining) ? `${t('مانده فعلی پرونده', 'Current balance')}: ${_moneyLabel(stuDebt, _mainCurrency())}` : '',
      remaining < amount ? `${t('از', 'of')} ${_moneyLabel(amount, currency)}` : '',
      pending ? `${_moneyLabel(pending, currency)} ${t('چک در جریان', 'in pending cheques')}` : ''].filter(Boolean);
    const receive = r.invoice_id ? `openInvoiceReceipt('${_tpOnclickStr(r.invoice_id)}')` : `markReminderPaid(${r.id})`;
    const canReceive = !r.done && !paid && (!r.invoice_id || _teamPerm('payments'));
    html += `<tr>
      <td data-label="مشتری" style="font-weight:500">${incomeFilterButton('student', r.student_id, `${r.name} ${r.lname}`.trim(), `${escapeHtml(r.name)} ${escapeHtml(r.lname)}`)}</td>
      <td data-label="بابت">${_reminderSubjectHtml(r)}${r.note ? `<div style="font-size:11px;color:var(--text3)">${escapeHtml(r.note)}</div>` : ''}</td>
      <td data-label="سررسید" style="white-space:nowrap">${_invoiceDisplayDate(r.due_date_jalali) || '—'}</td>
      <td data-label="مانده"><div class="reminder-amount">${amount ? _moneyLabel(r.done ? amount : remaining, currency) : '—'}${notes.map(note => `<small class="reminder-note">${note}</small>`).join('')}</div></td>
      ${showRepeat ? `<td data-label="تکرار" style="color:var(--text2);font-size:11px">${r.repeat_months > 0 ? (Number(r.repeat_months) === 1 ? t('ماهانه', 'Monthly') : `${t('هر', 'Every')} ${fmt(r.repeat_months)} ${t('ماه', 'months')}`) : t('یک‌بار', 'Once')}</td>` : ''}
      <td data-label="وضعیت"><span class="invoice-state receipt-${when.state}">${when.label}</span></td>
      <td data-label="عملیات"><div class="reminder-actions">
        ${canReceive ? `<button type="button" class="btn btn-ghost btn-sm" onclick="${receive}">${t('ثبت دریافت', 'Record receipt')}</button>` : ''}
        <div class="row-menu">
          <button class="row-menu-btn" onclick="toggleRowMenu(event,'${reminderMenuId}')" aria-label="عملیات یادآوری">⋮</button>
          <div class="row-menu-panel" id="${reminderMenuId}">
            ${!r.done && (r.invoice_id || paid) ? `<div class="row-menu-item" onclick="markReminderPaid(${r.id})">✓ پرداخت شد</div>` : ''}
            ${!r.done && remaining > 0 && typeof openCollectionFollowupModal === 'function' ? `<div class="row-menu-item" onclick="openCollectionFollowupModal({reminderId:${Number(r.id)},studentId:${Number(r.student_id || 0)},customerName:'${_tpOnclickStr(`${r.name || ''} ${r.lname || ''}`.trim())}',amount:${Math.round(remaining)},currency:'${_tpOnclickStr(currency)}',dueDate:'${_tpOnclickStr(r.due_date_jalali || '')}',kind:'reminder',overdue:${when.state === 'bounced' ? 'true' : 'false'}})">💬 پیگیری واتساپ / پیام</div>` : ''}
            ${!r.done && remaining > 0 ? `<div class="row-menu-item" onclick="openBalePaymentRequest({student_id:${r.student_id},reminder_id:${r.id},package_id:${r.package_id == null ? 'null' : `'${_tpOnclickStr(r.package_id)}'`},amount:${Math.round(remaining)},title:'${_tpOnclickStr(String(r.title || 'سررسید پرداخت').slice(0, 32))}'})">بله‌پی</div>` : ''}
            ${!r.done ? `<div class="row-menu-item" onclick="savePurchaseFromReminder(${r.id})">🛒 خرید جدید</div>` : ''}
            <div class="row-menu-item" onclick="openEditReminder(${r.id})">✏️ ویرایش</div>
            <div class="row-menu-divider"></div>
            <div class="row-menu-item danger" onclick="deleteReminder(${r.id})">🗑 حذف</div>
          </div>
        </div></div>
      </td>
    </tr>`;
  });

  html += `</tbody></table>${_paymentsMoreButtonHtml('reminders', reminderSlice.remaining)}</div>`;
  setContent(html + _paymentsSyncingHtml(opts.syncing) + ((reminderSlice.remaining > 0 || reminderPaging.done) ? '' :
    '<button class="todo-show-more" onclick="_loadMoreBusiness(\'reminders\')">دریافت یادآوری‌های بیشتر</button>'));
}


function openAddReminder(presetStudentId = null) {
  if (!allStudents.length) { showToast(`ابتدا ${_entityWord()} اضافه کنید`, 'error'); return; }
  const opts = allStudents.map(s => `<option value="${s.id}" ${s.id===presetStudentId?'selected':''}>${escapeHtml(s.name)} ${escapeHtml(s.lname)}</option>`).join('');

  openModal('یادآوری پرداخت جدید', `
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">${_entityWord()} *</label>
        <select class="form-select" id="r-student">${opts}</select>
      </div>
      <div class="form-group full">
        <label class="form-label">عنوان</label>
        <input class="form-input" id="r-title" placeholder="مثلاً: تجدید کوچینگ ۶ ماهه">
      </div>
      <div class="form-group">
        <label class="form-label">تاریخ سررسید (شمسی) *</label>
        <input class="form-input jdate" id="r-date" placeholder="انتخاب تاریخ">
      </div>
      <div class="form-group">
        <label class="form-label">مبلغ مورد انتظار (${_curLabel()})</label>
        <input class="form-input amount-input" id="r-amount" type="text" inputmode="decimal" data-num placeholder="0">
      </div>
      <div class="form-group full">
        <label class="form-label">تکرار</label>
        <select class="form-select" id="r-repeat">
          <option value="0">بدون تکرار (یک‌بار)</option>
          <option value="1">ماهانه</option>
          <option value="3">هر ۳ ماه</option>
          <option value="6" selected>هر ۶ ماه</option>
          <option value="12">هر ۱۲ ماه</option>
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label">یادداشت</label>
        <input class="form-input" id="r-note" placeholder="اختیاری">
      </div>
    </div>
  `, [
    { label: 'ثبت یادآوری', cls: 'btn-primary', action: 'saveReminder()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}


async function saveReminder() {
  const studentId = +document.getElementById('r-student')?.value;
  const due = document.getElementById('r-date')?.value;
  if (!due) { showToast('تاریخ سررسید را وارد کنید', 'error'); return; }
  await window.api.reminders.add({
    student_id: studentId,
    title: document.getElementById('r-title')?.value || 'یادآوری پرداخت',
    due_date: due,
    amount: +(document.getElementById('r-amount')?.value || 0),
    repeat_months: +(document.getElementById('r-repeat')?.value || 0),
    note: document.getElementById('r-note')?.value || '',
  });
  closeModal();
  showToast('یادآوری ثبت شد ✓', 'success');
  await refreshReminderSurface();
}


async function markReminderPaid(id) {
  const reminders = await window.api.reminders.getAll();
  const r = reminders.find(x => x.id === id);
  if (!r) return;

  openModal('تأیید پرداخت', `
    <p style="font-size:13px;margin-bottom:12px">آیا پرداخت "<b>${escapeHtml(typeof _displayReminderTitle === 'function' ? _displayReminderTitle(r.title) : (r.title || ''))}</b>" برای <b>${escapeHtml(r.name)} ${escapeHtml(r.lname)}</b> انجام شده؟</p>
    <div class="form-grid">
      <div class="form-group">
        <label class="form-label">مبلغ دریافتی (${_curLabel()})</label>
        <input class="form-input amount-input" id="rp-amount" type="text" inputmode="decimal" data-num value="${_liveReminderBalances(reminders).get(String(r.id)).remaining}">
      </div>
      <div class="form-group">
        <label class="form-label">تاریخ دریافت (شمسی)</label>
        <input class="form-input jdate" id="rp-date" value="${formatJalali(...todayJalali())}">
      </div>
    </div>
    <label class="pkg-check checked" style="width:100%;margin-top:8px" onclick="this.classList.toggle('checked')">
      <input type="checkbox" id="rp-record" checked> این مبلغ را به‌عنوان پرداخت در سیستم ثبت کن
    </label>
    ${r.repeat_months > 0 ? `<p class="tp-desc" style="font-size:11px;color:var(--text3);margin-top:8px">این یادآوری تکرارشونده است؛ بعد از تأیید، سررسید بعدی به‌صورت خودکار ${fa(r.repeat_months)} ماه بعد تنظیم می‌شود.</p>` : ''}
  `, [
    { label: 'تأیید', cls: 'btn-primary', action: `confirmReminderPaid(${id})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}


async function confirmReminderPaid(id) {
  const record = document.querySelector('#rp-record')?.checked;
  const amount = +(document.getElementById('rp-amount')?.value || 0);
  const date = document.getElementById('rp-date')?.value;
  await window.api.reminders.markPaid({ id, record_payment: record, amount, date });
  closeModal();
  showToast('ثبت شد ✓', 'success');
  await refreshReminderSurface();
}


function _packageTypeMatchesLabel(pt, label) {
  const clean = String(label || '').trim();
  if (String(pt?.label || '').trim() === clean) return true;
  if (typeof _serviceMergeKey === 'function') {
    return _serviceMergeKey(pt?.label) === _serviceMergeKey(clean);
  }
  return false;
}

function _saleGroupLinesHtml(members) {
  const rows = (members || []).map((item, idx) => {
    const qty = Number(item.quantity) || 1;
    const amt = (Number(item.total_amount) || 0) + (Number(item.initial_cost) || 0);
    const cur = _moneyCurrency(item.currency);
    const name = item.type_label || 'کالا/خدمت';
    return `<div class="sale-group-line"><span>${fa(idx + 1)}. ${escapeHtml(name)}${qty > 1 ? ` <small>(×${fa(qty)})</small>` : ''}</span><b>${fmt(amt)} ${escapeHtml(cur)}</b></div>`;
  }).join('');
  return `<details class="sale-group-details"><summary>+ ${fa(members.length - 1)} قلم دیگر (${fa(members.length)} قلم)</summary><div class="sale-group-lines">${rows}</div></details>`;
}

function _purchaseTypeDisplayHtml(p) {
  if (p.type_orphan) return _orphanPackageTypeTagHtml();
  const isGroup = p.saleGroupRows && p.saleGroupRows.length > 1;
  const displayLabel = (isGroup && p.group_summary_label) ? p.group_summary_label : (p.type_label || 'بدون نوع');
  const filterLabel = p.type_label || 'بدون نوع';
  const mainTag = incomeFilterButton('type', filterLabel, displayLabel, `<span class="tag" style="background:${p.pkg_color}22;color:${p.pkg_color}">${escapeHtml(displayLabel)}</span>`, 'income-filter-tag');
  if (isGroup) {
    return `<div class="sale-group-cell">${mainTag}${_saleGroupLinesHtml(p.saleGroupRows)}</div>`;
  }
  return mainTag;
}

async function _ensurePackageTypeByLabel(label) {
  const clean = (typeof _normalizePackageTypeTitle === 'function' ? _normalizePackageTypeTitle(label) : String(label || '').trim()) || 'خرید جدید';
  const find = (list) => (list || []).find(x => _packageTypeMatchesLabel(x, clean));
  PKG_TYPES = await window.api.packageTypes.getAll();
  let pt = find(PKG_TYPES);
  if (pt) return pt;
  const item = await window.api.packageTypes.add({ label: clean, color: '#7c6af7' });
  PKG_TYPES = await window.api.packageTypes.getAll();
  pt = find(PKG_TYPES);
  if (pt) return pt;
  if (item?.id != null) {
    return PKG_TYPES.find(x => String(x.id) === String(item.id)) || item;
  }
  return null;
}


async function _saveCyclePurchase(spec) {
  const date = spec.date || formatJalali(...todayJalali());
  const paymentDueDate = spec.payment_due_date;
  const repeat_months = Number(spec.repeat_months || 0);
  if (repeat_months > 0 && !_nextFuturePaymentReminderDate(paymentDueDate, repeat_months)) {
    showToast('تاریخ سررسید معتبر نیست؛ تاریخ را اصلاح کنید', 'error');
    return false;
  }
  const credit = typeof _guardCreditLimit === 'function' ? await _guardCreditLimit(spec.student_id, Number(spec.amount) || 0, { notice: true }) : { ok: true };
  if (!credit.ok) return false;
  const res = await window.api.packages.add({
    ...(credit.override ? { credit_override: credit.override } : {}),
    student_id: spec.student_id,
    type_id: spec.type_id,
    staff_id: spec.staff_id || null,
    total_amount: spec.amount || 0,
    initial_cost: 0,
    current_payment: 0,
    repeat_months,
    note: spec.note || '',
    date,
    payment_due_date: paymentDueDate,
    skip_reminder: !!spec.reminder_id,
  });
  if (spec.reminder_id) {
    const completed = await window.api.reminders.completePurchase({
      id: spec.reminder_id,
      package_id: res?.id,
      repeat_months,
      payment_due_date: paymentDueDate,
      ...(spec.next_amount > 0 ? { next_amount: spec.next_amount } : {}),
    });
    if (!completed?.ok) {
      showToast(completed?.error || 'فروش ثبت شد اما انتقال یادآوری انجام نشد؛ یادآوری را ویرایش کنید', 'error');
      return false;
    }
  }
  showToast('فروش این دوره ثبت شد ✓', 'success');
  if (typeof _tpPaymentsTab === 'function') _tpPaymentsTab('purchases');
  else {
    _paymentsTab = 'purchases';
    if (currentPage === 'payments') await renderPayments();
    else if (currentPage === 'reminders') await renderReminders();
  }
  return true;
}

// Renewal from a reminder / a past sale opens a short confirm with the amount,
// so a price increase can be entered for this cycle. Past sales keep their own
// amount; «از دوره‌های بعد هم همین مبلغ» moves the reminder to the new price.
let _cyclePurchaseDraft = null;

function _openCyclePurchaseConfirm(spec, ctx) {
  _cyclePurchaseDraft = spec;
  const prev = Number(spec.amount || 0);
  const recurring = Number(spec.repeat_months || 0) > 0 && !!spec.reminder_id;
  openModal(`🛒 ثبت فروش این دوره — ${escapeHtml(ctx.customer || '')}`, `
    <div class="form-grid">
      <div class="form-group full">
        <div style="font-size:12.5px;color:var(--text2);line-height:1.9">
          خدمت: <b>${escapeHtml(ctx.service || '—')}</b> · سررسید: ${escapeHtml(spec.payment_due_date ? DateService.disp(spec.payment_due_date) : '—')}
          ${prev ? `<br>مبلغ دوره قبل: ${fmt(prev)} ${_curLabel()}` : ''}
        </div>
      </div>
      <div class="form-group full">
        <label class="form-label">مبلغ این دوره (${_curLabel()}) *</label>
        <input class="form-input amount-input" id="cyc-amount" type="text" inputmode="decimal" data-num min="0" value="${prev || ''}">
      </div>
      ${recurring ? `<div class="form-group full">
        <label style="display:flex;gap:8px;align-items:center;font-size:13px;cursor:pointer">
          <input type="checkbox" id="cyc-carry" checked>
          اگر مبلغ را تغییر دادم، یادآوری دوره‌های بعد هم با همین مبلغ باشد
        </label>
      </div>` : ''}
    </div>
  `, [
    { label: 'ثبت فروش', cls: 'btn-primary', action: 'confirmCyclePurchase()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

async function confirmCyclePurchase() {
  const spec = _cyclePurchaseDraft;
  if (!spec || window._savingNewPurchase) return;
  const raw = document.getElementById('cyc-amount')?.value?.trim() ?? '';
  const amount = Number(raw);
  if (raw === '' || !Number.isFinite(amount) || amount < 0) { showToast('مبلغ معتبر وارد کنید', 'error'); return; }
  const changed = Math.round(amount) !== Math.round(Number(spec.amount || 0));
  const carry = !!document.getElementById('cyc-carry')?.checked;
  window._savingNewPurchase = true;
  try {
    const ok = await _saveCyclePurchase({
      ...spec,
      amount: Math.round(amount),
      next_amount: changed && carry && amount > 0 ? Math.round(amount) : 0,
    });
    if (ok) {
      _cyclePurchaseDraft = null;
      closeModal();
      if (changed && carry && amount > 0) showToast(`یادآوری دوره‌های بعد هم ${fmt(amount)} ${_curLabel()} شد`, 'success');
    }
  } finally {
    window._savingNewPurchase = false;
  }
}

async function savePurchaseFromReminder(id) {
  const reminders = await window.api.reminders.getAll();
  const r = reminders.find(x => String(x.id) === String(id));
  if (!r) {
    showToast('یادآوری پیدا نشد', 'error');
    return;
  }
  allStudents = allStudents.length ? allStudents : await window.api.students.getAll();
  let pt = null;
  let staffId = null;
  if (r.package_id) {
    const pkgs = await window.api.packages.getByStudent(r.student_id);
    const pkg = (pkgs || []).find(p => String(p.id) === String(r.package_id));
    if (pkg?.type_id) {
      const types = await window.api.packageTypes.getAll();
      const exists = types.find(t => String(t.id) === String(pkg.type_id));
      if (exists) {
        pt = exists;
        staffId = pkg.staff_id || null;
      }
    }
  }
  if (!pt?.id) pt = await _ensurePackageTypeByLabel(r.title);
  if (!pt?.id) {
    showToast('خدمت این یادآوری پیدا نشد', 'error');
    return;
  }
  _openCyclePurchaseConfirm({
    student_id: r.student_id,
    type_id: pt.id,
    staff_id: staffId,
    amount: r.amount || 0,
    repeat_months: r.repeat_months || 0,
    note: r.note || `از یادآوری پرداخت: ${r.title || ''}`,
    date: formatJalali(...todayJalali()),
    payment_due_date: r.due_date_jalali,
    reminder_id: r.id,
  }, { customer: `${r.name || ''} ${r.lname || ''}`.trim(), service: pt.label });
}

async function savePurchaseFromSale(packageId) {
  const packages = await window.api.packages.getAll();
  const pkg = packages.find(x => String(x.id) === String(packageId));
  if (!pkg) {
    showToast('فروش پیدا نشد', 'error');
    return;
  }
  if (!pkg.type_id) {
    showToast('خدمت این فروش پیدا نشد', 'error');
    return;
  }
  const date = formatJalali(...todayJalali());
  const todayKey = jalaliKey(date);
  const already = packages.some(p =>
    String(p.id) !== String(pkg.id)
    && String(p.student_id) === String(pkg.student_id)
    && String(p.type_id) === String(pkg.type_id)
    && jalaliKey(p.start_date) === todayKey
  );
  if (already) {
    showToast('فروش این دوره قبلاً ثبت شده', 'error');
    return;
  }
  const reminders = await window.api.reminders.getAll();
  const rem = reminders.find(r =>
    String(r.package_id) === String(pkg.id) && !r.done && (typeof _isPaymentReminder !== 'function' || _isPaymentReminder(r))
  );
  _openCyclePurchaseConfirm({
    student_id: pkg.student_id,
    type_id: pkg.type_id,
    staff_id: pkg.staff_id || null,
    // The open reminder carries the current price (it may have been raised
    // after this sale), so prefer it over the old sale's amount.
    amount: (rem && Number(rem.amount) > 0) ? Number(rem.amount) : (pkg.total_amount || 0),
    repeat_months: pkg.repeat_months || 0,
    note: pkg.note || '',
    date,
    payment_due_date: pkg.payment_due_date || rem?.due_date_jalali || date,
    reminder_id: rem?.id || 0,
  }, { customer: `${pkg.name || ''} ${pkg.lname || ''}`.trim(), service: pkg.type_label || '' });
}

// ── Bulk renewal price increase ─────────────────────────────────────────────
// Changes only the amount of OPEN recurring payment reminders. Past sales and
// payments are never touched. Every row stays editable: the same service can
// have a different price per customer, so a computed amount can be overridden
// or a customer left out.
let _renewalPriceRows = [];
let _renewalManual = {};
let _renewalUnchecked = new Set();

function _renewalServiceLabel(r, pkgById, typeById) {
  const clean = v => {
    let label = String(v || '').replace(/\s+/g, ' ').trim().replace(/^سررسید پرداخت:\s*/, '');
    if (label && typeof _normalizePackageTypeTitle === 'function') label = _normalizePackageTypeTitle(label);
    return label.trim();
  };
  const own = clean(r.title);
  if (own && own !== 'خرید جدید') return own;
  const pkg = r.package_id != null ? pkgById.get(String(r.package_id)) : null;
  const t = pkg ? typeById.get(String(pkg.type_id)) : null;
  return clean(t?.label) || 'بدون عنوان';
}

// Accepts Persian/Arabic digits, separators and decimals («۲۰», «1,500,000», «۷٫۵»).
function _renewalParseNumber(v) {
  const s = String(v == null ? '' : v)
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[٫]/g, '.')
    .replace(/[^0-9.]/g, '');
  if (!s) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

async function openRenewalPriceIncrease() {
  await _ensureCompleteBusinessParts(['students', 'reminders', 'packages']);
  const [reminders, packages, types] = await Promise.all([
    window.api.reminders.getAll(), window.api.packages.getAll(), window.api.packageTypes.getAll(),
  ]);
  const pkgById = new Map((packages || []).map(p => [String(p.id), p]));
  const typeById = new Map((types || []).map(t => [String(t.id), t]));
  _renewalPriceRows = (reminders || [])
    .filter(r => !r.done && Number(r.amount) > 0 && Number(r.repeat_months || 0) > 0
      && (typeof _isPaymentReminder !== 'function' || _isPaymentReminder(r))
      && !(typeof _reminderPausedByArchive === 'function' && _reminderPausedByArchive(r)))
    .map(r => ({
      id: r.id, amount: Number(r.amount), due: r.due_date_jalali, repeat: Number(r.repeat_months || 0),
      customer: `${r.name || ''} ${r.lname || ''}`.trim(), service: _renewalServiceLabel(r, pkgById, typeById),
    }));
  if (!_renewalPriceRows.length) { showToast('یادآوری دوره‌ای بازی برای تغییر قیمت نیست', 'error'); return; }
  _renewalManual = {};
  _renewalUnchecked = new Set();
  const counts = new Map();
  _renewalPriceRows.forEach(x => counts.set(x.service, (counts.get(x.service) || 0) + 1));
  const services = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fa'));
  openModal('↗ افزایش قیمت تمدیدها', `
    <div class="tp-desc" style="font-size:12.5px;color:var(--text2);line-height:1.9;margin-bottom:10px">
      فقط مبلغ یادآوری‌های بازِ دوره‌ای عوض می‌شود. فروش‌ها و دریافت‌های گذشته دست نمی‌خورند.
      مبلغ جدید هر نفر را می‌توانی دستی هم بنویسی.
    </div>
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">خدمت</label>
        <select class="form-select" id="rpi-service" onchange="_renewalServiceChanged()">
          ${services.map(([label, n]) => `<option value="${escapeHtml(label)}">${escapeHtml(label)} (${fa(n)} مورد)</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">نوع تغییر</label>
        <select class="form-select" id="rpi-mode" onchange="renderRenewalPricePreview()">
          <option value="percent">درصد افزایش</option>
          <option value="add">افزودن مبلغ ثابت</option>
          <option value="set">مبلغ جدید برای همه</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" id="rpi-value-label">درصد افزایش</label>
        <input class="form-input" id="rpi-value" type="text" inputmode="decimal" autocomplete="off" placeholder="مثلاً ۲۰" oninput="renderRenewalPricePreview()">
      </div>
      <div class="form-group full" id="rpi-quick" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:-4px">
        <button type="button" class="btn btn-ghost btn-sm" onclick="_renewalQuickPercent(10)">۱۰٪</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="_renewalQuickPercent(15)">۱۵٪</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="_renewalQuickPercent(20)">۲۰٪</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="_renewalQuickPercent(25)">۲۵٪</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="_renewalQuickPercent(30)">۳۰٪</button>
      </div>
      <div class="form-group full" id="rpi-round-group">
        <label class="form-label">گرد کردن مبلغ جدید</label>
        <select class="form-select" id="rpi-round" onchange="renderRenewalPricePreview()">
          <option value="100000">به نزدیک‌ترین ۱۰۰ هزار ${_curLabel()}</option>
          <option value="1000000">به نزدیک‌ترین ۱ میلیون ${_curLabel()}</option>
          <option value="1000">به نزدیک‌ترین هزار ${_curLabel()}</option>
        </select>
      </div>
    </div>
    <div id="rpi-summary" class="rpi-summary"></div>
    <div id="rpi-preview" style="margin-top:8px"></div>
  `, [
    { label: 'اعمال تغییرات', cls: 'btn-primary', action: 'applyRenewalPriceIncrease()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  renderRenewalPricePreview();
  setTimeout(() => document.getElementById('rpi-value')?.focus(), 50);
}

function _renewalNewAmount(old, mode, value, round) {
  let next = old;
  if (mode === 'percent') next = old * (1 + value / 100);
  else if (mode === 'add') next = old + value;
  else if (mode === 'set') next = value;
  if (round > 0 && mode !== 'set' && next > 0) next = _roundNewPrice(old, next, round);
  return Math.max(0, Math.round(next));
}

function _renewalParams() {
  const mode = document.getElementById('rpi-mode')?.value || 'percent';
  const value = _renewalParseNumber(document.getElementById('rpi-value')?.value);
  return {
    service: document.getElementById('rpi-service')?.value || '',
    mode,
    value,
    valid: Number.isFinite(value) && value > 0,
    round: Number(document.getElementById('rpi-round')?.value || 0),
  };
}

function _renewalTarget(row, params) {
  if (Object.prototype.hasOwnProperty.call(_renewalManual, row.id)) return _renewalManual[row.id];
  return params.valid ? _renewalNewAmount(row.amount, params.mode, params.value, params.round) : row.amount;
}

function _renewalServiceChanged() {
  _renewalManual = {};
  _renewalUnchecked = new Set();
  renderRenewalPricePreview();
}

function _renewalQuickPercent(n) {
  const mode = document.getElementById('rpi-mode');
  const input = document.getElementById('rpi-value');
  if (mode) mode.value = 'percent';
  if (input) input.value = fa(n);
  renderRenewalPricePreview();
}

function _renewalRepeatLabel(m) {
  if (m === 12) return 'سالانه';
  return `هر ${fa(m)} ماه`;
}

function renderRenewalPricePreview() {
  const box = document.getElementById('rpi-preview');
  if (!box) return;
  const params = _renewalParams();
  const label = document.getElementById('rpi-value-label');
  const input = document.getElementById('rpi-value');
  if (label) label.textContent = params.mode === 'percent' ? 'درصد افزایش' : params.mode === 'add' ? ('مبلغ افزایش ('+_curLabel()+')') : ('مبلغ جدید ('+_curLabel()+')');
  if (input) input.placeholder = params.mode === 'percent' ? 'مثلاً ۲۰' : 'مثلاً ۱,۰۰۰,۰۰۰';
  const quick = document.getElementById('rpi-quick');
  if (quick) quick.style.display = params.mode === 'percent' ? 'flex' : 'none';
  const roundGroup = document.getElementById('rpi-round-group');
  if (roundGroup) roundGroup.style.display = params.mode === 'set' ? 'none' : '';
  const rows = _renewalPriceRows.filter(x => x.service === params.service);
  const setNote = params.mode === 'set'
    ? `<div style="font-size:12px;color:var(--amber);margin-bottom:6px">در این حالت همه یک مبلغ می‌گیرند؛ برای مشتری‌هایی که قیمت متفاوت دارند «درصد» یا «افزودن مبلغ» مناسب‌تر است.</div>`
    : '';
  box.innerHTML = `${setNote}<div class="table-card rpi-table"><table>
    <thead><tr>
      <th style="width:34px"><input type="checkbox" id="rpi-all" title="انتخاب همه" onchange="_renewalToggleAll(this.checked)"></th>
      <th>${_entityWord()}</th><th>سررسید</th><th>تکرار</th><th>مبلغ فعلی</th><th>مبلغ جدید</th>
    </tr></thead>
    <tbody>${rows.map(x => {
      const next = _renewalTarget(x, params);
      const manual = Object.prototype.hasOwnProperty.call(_renewalManual, x.id);
      return `<tr data-rpi-row="${x.id}">
        <td><input type="checkbox" class="rpi-pick" data-id="${x.id}" onchange="_renewalRowPick(this)"></td>
        <td>${escapeHtml(x.customer || '—')}</td>
        <td>${escapeHtml(x.due || '—')}</td>
        <td style="color:var(--text3);white-space:nowrap">${_renewalRepeatLabel(x.repeat)}</td>
        <td style="white-space:nowrap">${fmt(x.amount)}</td>
        <td><input class="form-input rpi-new${manual ? ' rpi-manual' : ''}" type="text" inputmode="numeric" autocomplete="off" data-id="${x.id}" value="${fmt(next)}" oninput="_renewalRowEdit(this)" aria-label="مبلغ جدید ${escapeHtml(x.customer || '')}"></td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
  _renewalSyncChecks();
}

// Updates checkboxes and the summary without re-rendering (keeps input focus).
function _renewalSyncChecks() {
  const params = _renewalParams();
  const rows = _renewalPriceRows.filter(x => x.service === params.service);
  let picked = 0; let before = 0; let after = 0; let changedCount = 0;
  rows.forEach(x => {
    const next = _renewalTarget(x, params);
    const changed = next > 0 && next !== x.amount;
    if (changed) changedCount++;
    const on = changed && !_renewalUnchecked.has(x.id);
    const cb = document.querySelector(`#rpi-preview .rpi-pick[data-id="${x.id}"]`);
    if (cb) cb.checked = on;
    const tr = document.querySelector(`#rpi-preview tr[data-rpi-row="${x.id}"]`);
    if (tr) tr.classList.toggle('rpi-row-off', !on);
    if (on) { picked++; before += x.amount; after += next; }
  });
  const all = document.getElementById('rpi-all');
  if (all) {
    all.checked = changedCount > 0 && picked === changedCount;
    all.indeterminate = picked > 0 && picked < changedCount;
  }
  const summary = document.getElementById('rpi-summary');
  if (summary) {
    summary.innerHTML = picked
      ? `<b>${fa(picked)}</b> از ${fa(rows.length)} مورد تغییر می‌کند · جمع یک دوره: ${fmt(before)} ← <b>${fmt(after)}</b> ${_curLabel()} <span style="color:var(--green)">(${after >= before ? '+' : '−'}${fmt(Math.abs(after - before))})</span>`
      : (params.valid || Object.keys(_renewalManual).length
        ? 'موردی برای تغییر انتخاب نشده.'
        : 'مقدار افزایش را بنویس یا مبلغ جدید هر نفر را در جدول وارد کن.');
  }
}

function _renewalRowEdit(el) {
  const id = Number(el?.dataset?.id);
  if (!id) return;
  const n = _renewalParseNumber(el.value);
  if (Number.isFinite(n) && n > 0) {
    _renewalManual[id] = Math.round(n);
    _renewalUnchecked.delete(id);
  } else {
    delete _renewalManual[id];
  }
  el.classList.toggle('rpi-manual', Object.prototype.hasOwnProperty.call(_renewalManual, id));
  _renewalSyncChecks();
}

function _renewalRowPick(el) {
  const id = Number(el?.dataset?.id);
  if (!id) return;
  if (el.checked) _renewalUnchecked.delete(id); else _renewalUnchecked.add(id);
  _renewalSyncChecks();
}

function _renewalToggleAll(on) {
  const params = _renewalParams();
  _renewalPriceRows.filter(x => x.service === params.service).forEach(x => {
    if (on) _renewalUnchecked.delete(x.id); else _renewalUnchecked.add(x.id);
  });
  _renewalSyncChecks();
}

function _renewalPicks() {
  const params = _renewalParams();
  return _renewalPriceRows
    .filter(x => x.service === params.service && !_renewalUnchecked.has(x.id))
    .map(x => ({ id: x.id, amount: _renewalTarget(x, params), old: x.amount }))
    .filter(x => x.amount > 0 && x.amount !== x.old);
}

async function applyRenewalPriceIncrease() {
  const picks = _renewalPicks();
  if (!picks.length) { showToast('موردی برای تغییر انتخاب نشده', 'error'); return; }
  if (!await tpConfirm(`مبلغ ${fa(picks.length)} یادآوری عوض شود؟ فروش‌ها و دریافت‌های گذشته تغییری نمی‌کنند.`)) return;
  const res = await window.api.reminders.setAmounts(picks.map(({ id, amount }) => ({ id, amount })));
  try { await _syncToServer(); } catch (e) {}
  closeModal();
  showToast(`مبلغ ${fa(res?.updated || 0)} یادآوری به‌روز شد ✓`, 'success');
  if (currentPage === 'reminders') await renderReminders();
  else if (currentPage === 'payments') await renderPayments();
}

function openAddFamilyMemberById(familyId) {
  closeFamilyActions();
  const family = FAMILIES.find(f => f.id === familyId);
  if (family) openAddFamilyMember(family.id, family.name);
}


function deleteFamilyById(familyId) {
  closeFamilyActions();
  const family = FAMILIES.find(f => f.id === familyId);
  if (family) deleteFamily(family.id, family.name);
}


async function getFamilyFinancialHistory(familyId) {
  const family = FAMILIES.find(f => f.id === familyId);
  if (!family) return null;
  const members = family.members || [];
  const memberById = new Map(members.map(m => [m.id, m]));
  const [salesByMember, paymentsByMember] = await Promise.all([
    Promise.all(members.map(m => window.api.packages.getByStudent(m.id))),
    Promise.all(members.map(m => window.api.payments.getByStudent(m.id))),
  ]);
  const sales = salesByMember.flat().map(p => ({...p, member: memberById.get(p.student_id)}))
    .sort((a,b) => jalaliKey(b.start_date || '') - jalaliKey(a.start_date || '') || b.id - a.id);
  const payments = paymentsByMember.flat().map(p => ({...p, member: memberById.get(p.student_id)}))
    .sort((a,b) => jalaliKey(b.date_jalali || '') - jalaliKey(a.date_jalali || '') || b.id - a.id);
  return {family, sales, payments};
}


function _partyTxSortKey(date, createdAt, id) {
  return [jalaliKey(date || '') || 0, Date.parse(createdAt || '') || 0, Number(id) || 0];
}


// ─── قالب ستون‌های صورتحساب (مرحله ۲ — ۱۴۰۵/۰۹/۱۰) ───
// modes: در کدام صورتحساب این ستون معنا دارد. internalOnly: فقط در قالب «داخلی».
const _PARTY_TX_COLS = [
  { key: 'date', label: 'تاریخ' },
  { key: 'member', label: 'عضو', modes: ['customer'] },
  { key: 'kind', label: 'نوع' },
  { key: 'item', label: 'خدمت / محصول' },
  { key: 'invoice', label: 'شماره فاکتور', modes: ['supplier'] },
  { key: 'period', label: 'دوره خدمت', modes: ['customer'] },
  { key: 'qty', label: 'تعداد × فی' },
  { key: 'amount', label: 'مبلغ' },
  { key: 'debit', label: 'بدهکار' },
  { key: 'credit', label: 'بستانکار' },
  { key: 'method', label: 'روش / پیگیری پرداخت' },
  { key: 'due', label: 'سررسید' },
  { key: 'running', label: 'مانده' },
  { key: 'internal', label: '🔒 یادداشت داخلی', internalOnly: true },
];
const _PARTY_TX_TEMPLATES = {
  customer: { label: 'مشتری', cols: ['date', 'member', 'kind', 'item', 'amount'] },
  supplier: { label: 'تأمین‌کننده', cols: ['date', 'invoice', 'item', 'qty', 'amount', 'method', 'running'] },
  internal: { label: 'داخلی', cols: ['date', 'member', 'kind', 'item', 'debit', 'credit', 'running', 'internal'] },
};
const _PARTY_TX_COLS_LS = 'tp_tx_cols_v1';

function _partyTxColsAllowed(view, template) {
  const mode = view?.mode === 'supplier' ? 'supplier' : 'customer';
  return _PARTY_TX_COLS.filter(c => (!c.modes || c.modes.includes(mode)) && (!c.internalOnly || template === 'internal'));
}

function _partyTxSavedCols() {
  let saved = null;
  try { if (typeof _db !== 'undefined' && _db && _db.meta && _db.meta.tx_columns) saved = _db.meta.tx_columns; } catch (_) {}
  if (!saved) { try { saved = JSON.parse(localStorage.getItem(_PARTY_TX_COLS_LS) || 'null'); } catch (_) {} }
  return saved && typeof saved === 'object' ? saved : {};
}

// ستون‌های قالب: انتخاب ذخیره‌شده‌ی کاربر یا پیش‌فرض؛ ستون‌های نامجاز برای این حالت حذف می‌شوند.
function _partyTxColsFor(view, template) {
  const allowed = new Set(_partyTxColsAllowed(view, template).map(c => c.key));
  const saved = _partyTxSavedCols()[template];
  const base = Array.isArray(saved) && saved.length ? saved : (_PARTY_TX_TEMPLATES[template] || _PARTY_TX_TEMPLATES.customer).cols;
  const cols = base.filter(k => allowed.has(k));
  return cols.length ? cols : ['date', 'item', 'amount'];
}

function _partyTxPersistCols(template, cols) {
  const all = { ..._partyTxSavedCols(), [template]: cols.slice() };
  try { localStorage.setItem(_PARTY_TX_COLS_LS, JSON.stringify(all)); } catch (_) {}
  try { if (typeof _db !== 'undefined' && _db && _db.meta) _db.meta.tx_columns = all; } catch (_) {}
  try { if (window.api && window.api.meta && window.api.meta.update) window.api.meta.update({ tx_columns: all }); } catch (err) { console.warn('tx_columns save failed', err); }
}

// ستون‌هایی که واقعاً نمایش داده می‌شوند (عضو وقتی همه‌ی ردیف‌ها مال یک نفر است پنهان می‌شود).
function _partyTxVisibleCols(view) {
  const cols = (view.cols || _partyTxColsFor(view, view.template || 'customer')).slice();
  const members = new Set((view.items || []).map(it => it.memberName).filter(Boolean));
  return cols.filter(k => k !== 'member' || (view.isGroup && members.size > 1));
}

function _partyTxHasInternal(view) {
  return (view?.cols || []).includes('internal');
}

// مانده با برچسب به‌جای علامت منفی.
function _partyTxBalanceText(view, n) {
  const v = Number(n || 0);
  if (!v) return 'تسویه';
  const supplier = view?.mode === 'supplier';
  if (v > 0) return `${fmt(v)} ${supplier ? 'بدهی ما' : 'بدهکار'}`;
  return `${fmt(-v)} ${supplier ? 'طلب ما' : 'بستانکار'}`;
}

function _partyTxStatusTitle(view, n) {
  const v = Number(n || 0);
  if (!v) return 'حساب تسویه است';
  if (view?.mode === 'supplier') return v > 0 ? 'بدهی ما به تأمین‌کننده' : 'طلب ما از تأمین‌کننده';
  return v > 0 ? 'مبلغ قابل پرداخت' : 'اعتبار (طلب) شما';
}

// واژه‌ی پرداخت‌ها: صورتحسابی که به مشتری می‌رود از دید مشتری نوشته می‌شود («خرید» و «پرداخت»)،
// تا برای هر دو طرف یک معنی بدهد. فقط قالب «داخلی» (برای خود کسب‌وکار) «دریافت» می‌گوید.
function _partyTxPayWord(view) {
  if (view?.mode === 'supplier') return 'پرداخت';
  return view?.template === 'internal' ? 'دریافت' : 'پرداخت';
}

function _partyTxKindLabel(view, it) {
  if (it.isReturn) return 'مرجوعی';
  if (it.isRefund) return 'عودت وجه';
  if (it.kind === 'purchase') return view?.mode === 'supplier' ? 'خرید' : 'خرید';
  return _partyTxPayWord(view);
}

// مقدار متنی هر ستون (بدون HTML) — مشترک بین جدول، چاپ و کپی.
function _partyTxCellText(view, it, key, cols) {
  const money = (n, cur) => `${fmt(n)}${cur && cur !== _mainCurrency() ? ' ' + cur : ''}`;
  switch (key) {
    case 'date': return DateService.disp(it.date) || it.date || '—';
    case 'member': return it.memberName || '—';
    case 'kind': return _partyTxKindLabel(view, it);
    case 'item': {
      if (it.isReturn && cols.includes('kind')) return _partyTxPublicDesc(it).replace(/^مرجوعی: /, ''); // ستون «نوع» خودش مرجوعی می‌گوید
      if (it.kind === 'purchase') return _partyTxPublicDesc(it) || '—';
      const base = it.payLabel || (view?.mode === 'supplier' ? 'پرداخت' : `${_partyTxPayWord(view)} وجه`);
      const extra = cols.includes('method') ? '' : it.methodText;
      return [base, extra].filter(Boolean).join(' · ');
    }
    case 'invoice': return it.invoiceNo || '—';
    case 'period': return it.periodText || '—';
    case 'qty': return it.qtyText || '—';
    case 'amount': {
      const v = it.kind === 'purchase' ? money(it.debit, it.currency) : money(it.credit, it.currency);
      return it.kind === 'payment' && !cols.includes('kind') ? `${v} (${_partyTxKindLabel(view, it)})` : v;
    }
    // مرجوعی کالا در ستون بستانکار و عودت وجه در ستون بدهکار، نه عدد منفی در ستون مقابل
    case 'debit': return it.isRefund ? money(-it.credit, it.currency) : it.debit && !it.isReturn ? money(it.debit, it.currency) : '—';
    case 'credit': return it.isReturn ? money(-it.debit, it.currency) : it.credit && !it.isRefund ? money(it.credit, it.currency) : '—';
    case 'method': return it.kind === 'payment' ? (it.methodText || '—') : '—';
    case 'due': return it.kind === 'purchase' ? (DateService.disp(it.due) || it.due || '—') : '—';
    case 'running': return it.affectsBalance ? _partyTxBalanceText(view, it.running) : '—';
    case 'internal': return String(it.note || '').trim() || '—';
    default: return '';
  }
}

function _partyTxCellClass(it, key) {
  if (key === 'amount') return it.kind === 'purchase' ? 'tx-debit' : 'tx-credit';
  if (key === 'debit') return 'tx-debit';
  if (key === 'credit') return 'tx-credit';
  if (key === 'kind') return `tx-kind ${(it.kind === 'purchase') !== !!(it.isReturn || it.isRefund) ? 'buy' : 'pay'}`;
  if (key === 'internal') return 'tx-internal-note-cell';
  if (key === 'running' || key === 'qty' || key === 'date' || key === 'due') return 'tx-nowrap';
  return '';
}

function _partyTxHeadHtml(view) {
  const cols = _partyTxVisibleCols(view);
  const byKey = Object.fromEntries(_PARTY_TX_COLS.map(c => [c.key, c.label]));
  return `<tr>${cols.map(k => `<th>${escapeHtml(byKey[k] || k)}</th>`).join('')}</tr>`;
}

// ردیف «مانده از قبل» / «مانده پایان دوره» (فقط وقتی بازه محدود است و ستون مانده یا مبلغ هست).
function _partyTxBalanceRowHtml(view, cols, label, value) {
  if (!cols.length) return '';
  const idx = cols.includes('running') ? cols.indexOf('running') : -1;
  if (idx < 0) {
    return `<tr class="tx-balance-row"><td colspan="${cols.length}">${escapeHtml(label)}: <strong>${escapeHtml(_partyTxBalanceText(view, value))}</strong></td></tr>`;
  }
  const rest = cols.length - idx - 1;
  const before = idx > 0 ? `<td colspan="${idx}">${escapeHtml(label)}</td>` : '';
  const after = rest > 0 ? `<td colspan="${rest}">${idx === 0 ? escapeHtml(label) : ''}</td>` : '';
  return `<tr class="tx-balance-row">${before}<td class="tx-nowrap"><strong>${escapeHtml(_partyTxBalanceText(view, value))}</strong></td>${after}</tr>`;
}

async function _partyTxConfirmInternalOut(view) {
  if (!_partyTxHasInternal(view)) return true;
  const msg = 'قالب «داخلی» یادداشت‌های داخلی شما را هم دارد. اگر برای مشتری یا تأمین‌کننده می‌فرستید، اول قالب را عوض کنید. ادامه می‌دهید؟';
  if (typeof tpConfirm === 'function') return !!(await tpConfirm(msg));
  return true;
}

function _partyTxScrollToEnd() {
  requestAnimationFrame(() => {
    const box = document.querySelector('#tx-invoice-sheet .tx-invoice-table');
    if (box) box.scrollTop = box.scrollHeight;
  });
}

function setPartyTxTemplate(template) {
  const view = window._partyTxPrintPayload;
  if (!view || !_PARTY_TX_TEMPLATES[template]) return;
  view.template = template;
  view.cols = _partyTxColsFor(view, template);
  _rerenderPartyTxModal();
}

function togglePartyTxCol(key, on) {
  const view = window._partyTxPrintPayload;
  if (!view) return;
  const allowed = _partyTxColsAllowed(view, view.template).map(c => c.key);
  const set = new Set(view.cols || []);
  if (on) set.add(key); else set.delete(key);
  const cols = allowed.filter(k => set.has(k));
  if (!cols.length) { showToast('حداقل یک ستون لازم است', 'error'); _rerenderPartyTxModal(); return; }
  view.cols = cols;
  _partyTxPersistCols(view.template, cols);
  _rerenderPartyTxModal();
}

function resetPartyTxCols() {
  const view = window._partyTxPrintPayload;
  if (!view) return;
  const def = (_PARTY_TX_TEMPLATES[view.template] || _PARTY_TX_TEMPLATES.customer).cols;
  const allowed = new Set(_partyTxColsAllowed(view, view.template).map(c => c.key));
  view.cols = def.filter(k => allowed.has(k));
  _partyTxPersistCols(view.template, view.cols);
  _rerenderPartyTxModal();
}


function _partyTxShiftJalali(str, months, days) {
  const p = parseJalali(str) || todayJalali();
  if (months) return formatJalali(...addJalaliMonths(p[0], p[1], p[2], months));
  const [gy, gm, gd] = jalaliToGregorian(p[0], p[1], p[2]);
  const d = new Date(Date.UTC(gy, gm - 1, gd + (days || 0)));
  return formatJalali(...gregorianToJalali(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()));
}


function _partyTxPeriodRange(period, fromStr, toStr) {
  const today = formatJalali(...todayJalali());
  if (period === 'week') {
    const from = _partyTxShiftJalali(today, 0, -6);
    return { fromKey: jalaliKey(from), toKey: jalaliKey(today), fromStr: from, toStr: today, label: `یک هفته اخیر (${DateService.disp(from)} تا ${DateService.disp(today)})` };
  }
  // ماه و سال تقویمی در تقویم حساب (شمسی یا میلادی) برای صورتحساب ماهانه/سالانه — ۱۴۰۵/۰۹/۱۷
  const cur = ['this_month', 'last_month', 'year'].includes(period) ? DateService.currentMonth() : null;
  const norm = s => { const p = _jalaliParse(s); return p && p[0] ? formatJalali(...p) : s; };
  if (period === 'this_month') {
    const from = norm(DateService.monthRange(cur)[0]);
    return { fromKey: jalaliKey(from), toKey: jalaliKey(today), fromStr: from, toStr: today, label: `ماه ${DateService.monthLabel(cur)} (${DateService.disp(from)} تا ${DateService.disp(today)})` };
  }
  if (period === 'last_month') {
    const prev = DateService.shiftMonth(cur, -1);
    const [from, to] = DateService.monthRange(prev).map(norm);
    return { fromKey: jalaliKey(from), toKey: jalaliKey(to), fromStr: from, toStr: to, label: `ماه ${DateService.monthLabel(prev)} (${DateService.disp(from)} تا ${DateService.disp(to)})` };
  }
  if (period === 'year') {
    const from = norm(DateService.monthRange({ y: cur.y, m: 1 })[0]);
    return { fromKey: jalaliKey(from), toKey: jalaliKey(today), fromStr: from, toStr: today, label: `سال ${fa(cur.y)} (${DateService.disp(from)} تا ${DateService.disp(today)})` };
  }
  if (period === 'month') {
    const from = _partyTxShiftJalali(today, -1, 0);
    return { fromKey: jalaliKey(from), toKey: jalaliKey(today), fromStr: from, toStr: today, label: `یک ماه اخیر (${DateService.disp(from)} تا ${DateService.disp(today)})` };
  }
  if (period === 'custom') {
    const from = fromStr || '';
    const to = toStr || today;
    return {
      fromKey: jalaliKey(from) || 0,
      toKey: jalaliKey(to) || 99999999,
      fromStr: from,
      toStr: to,
      label: `از ${DateService.disp(from) || from || '—'} تا ${DateService.disp(to) || to || '—'}`,
    };
  }
  return { fromKey: 0, toKey: 0, fromStr: '', toStr: '', label: 'همه تراکنش‌ها' };
}


function _refreshPartyTxView(view) {
  const range = _partyTxPeriodRange(view.period, view.periodFrom, view.periodTo);
  view.periodLabel = range.label;
  const all = view.allItems || [];
  const inRange = it => {
    if (view.period === 'all') return true;
    const key = jalaliKey(it.date);
    if (!key) return false;
    if (range.fromKey && key < range.fromKey) return false;
    if (range.toKey && key > range.toKey) return false;
    return true;
  };
  // ترتیب صورتحساب: قدیم ← جدید، تا مانده‌ی هر ردیف از بالا به پایین خوانده شود.
  view.items = all.filter(inRange);
  view.hasOpening = view.period !== 'all' && !!range.fromKey;
  let opening = 0;
  if (view.hasOpening) {
    all.forEach(it => {
      const key = jalaliKey(it.date);
      if (key && key < range.fromKey && it.affectsBalance) opening = it.running;
    });
  }
  view.openingBalance = opening;
  const lastAffecting = view.items.filter(it => it.affectsBalance).pop();
  view.closingBalance = lastAffecting ? lastAffecting.running : opening;
  view.periodPurchases = view.items.reduce((sum, it) => sum + (it.kind === 'purchase' ? Number(it.debit || 0) : 0), 0);
  view.periodPaid = view.items.reduce((sum, it) => sum + (it.kind === 'payment' && it.currency === _mainCurrency() ? Number(it.credit || 0) : 0), 0);
  view.statPurchases = view.period === 'all' ? view.totalAmount : view.periodPurchases;
  view.statPaid = view.period === 'all' ? view.totalPaid : view.periodPaid;
  // مالیاتِ داخل جمع خرید همین بازه، پس از کسر مرجوعی؛ فقط ارز اصلی.
  view.statTax = view.items.reduce((sum, it) => sum + (it.tax && it.currency === _mainCurrency() ? it.tax : 0), 0);
}


function _bindPartyTxPeriodFields() {
  ['tx-period-from', 'tx-period-to'].forEach(id => {
    const el = document.getElementById(id);
    if (!el || el._partyTxBound) return;
    el._partyTxBound = true;
    el.addEventListener('change', applyPartyTxCustomPeriod);
  });
}


function _rerenderPartyTxModal() {
  const view = window._partyTxPrintPayload;
  if (!view) return;
  _refreshPartyTxView(view);
  const body = document.querySelector('#modal-overlay.tx-invoice-overlay .modal-body');
  if (!body) return;
  const openCols = !!body.querySelector('.tx-cols-pick[open]');
  body.innerHTML = _partyTxModalHtml(view);
  if (openCols) body.querySelector('.tx-cols-pick')?.setAttribute('open', '');
  if (typeof initDatePickers === 'function') initDatePickers();
  _bindPartyTxPeriodFields();
  _partyTxScrollToEnd();
}


function setPartyTxPeriod(period) {
  const view = window._partyTxPrintPayload;
  if (!view) return;
  view.period = period;
  if (['week', 'month', 'this_month', 'last_month', 'year'].includes(period)) {
    const range = _partyTxPeriodRange(period);
    view.periodFrom = range.fromStr;
    view.periodTo = range.toStr;
  }
  if (period === 'custom' && !view.periodFrom && !view.periodTo) {
    const range = _partyTxPeriodRange('month');
    view.periodFrom = range.fromStr;
    view.periodTo = range.toStr;
  }
  _rerenderPartyTxModal();
}


function applyPartyTxCustomPeriod() {
  const view = window._partyTxPrintPayload;
  if (!view) return;
  const from = readCalendarDateField('tx-period-from') || '';
  const to = readCalendarDateField('tx-period-to') || '';
  if (jalaliKey(from) && jalaliKey(to) && jalaliKey(from) > jalaliKey(to)) {
    showToast('تاریخ شروع نباید بعد از تاریخ پایان باشد', 'error');
    return;
  }
  view.period = 'custom';
  view.periodFrom = from;
  view.periodTo = to;
  _refreshPartyTxView(view);
  const periodNote = document.getElementById('tx-invoice-period');
  const purch = document.getElementById('tx-stat-purchases');
  const paid = document.getElementById('tx-stat-paid');
  const thead = document.querySelector('#tx-invoice-sheet thead');
  const tbody = document.querySelector('#tx-invoice-sheet tbody');
  if (periodNote) periodNote.textContent = view.periodLabel || '';
  if (purch) purch.textContent = `${fmt(view.statPurchases)} ${_curShort()}`;
  if (paid) paid.textContent = `${fmt(view.statPaid)} ${_curShort()}`;
  const taxBox = document.getElementById('tx-stat-tax-box');
  if (taxBox) {
    taxBox.hidden = !(view.statTax > 0);
    document.getElementById('tx-stat-tax').textContent = `${fmt(view.statTax || 0)} ${_curShort()}`;
  }
  if (thead) thead.innerHTML = _partyTxHeadHtml(view);
  if (tbody) tbody.innerHTML = _partyTxRowsHtml(view);
  _partyTxScrollToEnd();
}


// برچسب‌های عمومی مثل «مانده فعلی» برای مشتری معنایی ندارند.
const _PARTY_TX_GENERIC_PAY_LABELS = new Set(['مانده فعلی', 'مانده حساب', 'مانده']);
function _partyTxPaymentLabel(label) {
  const t = String(label || '').trim();
  return _PARTY_TX_GENERIC_PAY_LABELS.has(t) ? '' : t;
}

// شرح قابل نمایش به مشتری: عنوان خدمت + «شرح برای مشتری». یادداشت داخلی (note) هرگز اینجا نمی‌آید.
function _partyTxPublicDesc(it) {
  return [it.title, it.publicNote].filter(Boolean).join(' — ');
}

function _buildPartyTxItems(payload) {
  const items = [];
  const supplierMode = payload.mode === 'supplier';
  const money = (n, cur) => `${fmt(n)}${cur && cur !== _mainCurrency() ? ' ' + cur : ''}`;
  (payload.sales || []).forEach(p => {
    const amount = supplierMode
      ? Number(p.total_amount || 0)
      : Number(p.total_amount || 0) + Number(p.initial_cost || 0);
    const currency = supplierMode ? (p.currency || _mainCurrency()) : (p.currency || _mainCurrency());
    const start = (supplierMode ? p.date_jalali : p.start_date) || '';
    let periodText = '';
    const months = Number(p.repeat_months || 0);
    if (!supplierMode && months > 0 && parseJalali(start)) {
      const s = parseJalali(start);
      const end = formatJalali(...addJalaliMonths(s[0], s[1], s[2], months));
      periodText = `${DateService.disp(start) || start} تا ${DateService.disp(end) || end}`;
    }
    let qtyText = '';
    if (supplierMode) {
      const rows = Array.isArray(p.items) ? p.items.filter(x => x && (x.name || x.qty)) : [];
      if (rows.length === 1) {
        const r = rows[0];
        qtyText = `${fa(Number(r.qty) || 0)} ${r.unit || ''} × ${money(Number(r.unit_price) || 0, currency)}`.replace(/\s+/g, ' ').trim();
      } else if (rows.length > 1) qtyText = `${fa(rows.length)} قلم`;
    } else {
      const q = Number(p.quantity || 0);
      const up = Number(p.unit_price || 0);
      if (q && up) qtyText = `${fa(p.sale_return ? -q : q)} × ${money(up, currency)}`;
    }
    items.push({
      kind: 'purchase',
      date: start,
      created_at: p.created_at || '',
      id: p.id,
      memberName: `${p.member?.name || p.name || ''} ${p.member?.lname || p.lname || ''}`.trim(),
      ...(p.sale_return ? { isReturn: true } : {}),
      title: p.sale_return ? `${p.type_label} (${_invoiceNumber(p.invoice_number)})` : p.type_label || (supplierMode ? 'خرید از تامین‌کننده' : 'خرید'),
      publicNote: supplierMode ? '' : [String(p.public_note || '').trim(),
        Number(p.tax_amount) ? `شامل ${money(Math.abs(Number(p.tax_amount)), currency)} مالیات بر ارزش افزوده` : ''].filter(Boolean).join(' · '),
      ...(!supplierMode && Number(p.tax_amount) ? { tax: Number(p.tax_amount) } : {}),
      note: p.note || '',
      invoiceNo: supplierMode ? String(p.invoice_no || '').trim() : '',
      periodText,
      qtyText,
      due: (supplierMode ? (p.due_date || p.due_date_jalali) : p.payment_due_date) || '',
      debit: amount,
      credit: 0,
      currency,
      affectsBalance: supplierMode ? currency === _mainCurrency() : true,
    });
  });
  (payload.payments || []).forEach(p => {
    const currency = p.currency || _mainCurrency();
    const payLabel = _partyTxPaymentLabel(p.pkg_label);
    const methodText = [p.method, p.account_label].filter(Boolean).join(' · ');
    items.push({
      kind: 'payment',
      date: p.date_jalali || '',
      created_at: p.created_at || '',
      id: p.id,
      memberName: `${p.member?.name || p.name || ''} ${p.member?.lname || p.lname || ''}`.trim(),
      title: [payLabel, methodText].filter(Boolean).join(' · ')
        || (supplierMode ? 'پرداخت به تامین‌کننده' : 'دریافت'),
      ...(p.invoice_return_id ? { isRefund: true } : {}),
      payLabel: p.invoice_return_id ? 'عودت وجه مرجوعی' : payLabel,
      methodText,
      publicNote: '',
      note: p.note || '',
      debit: 0,
      credit: Number(p.amount || 0),
      currency,
      affectsBalance: currency === _mainCurrency(),
    });
  });
  items.sort((a, b) => {
    const ka = _partyTxSortKey(a.date, a.created_at, a.id);
    const kb = _partyTxSortKey(b.date, b.created_at, b.id);
    if (ka[0] !== kb[0]) return ka[0] - kb[0];
    if (ka[1] !== kb[1]) return ka[1] - kb[1];
    if (a.kind !== b.kind) return a.kind === 'purchase' ? -1 : 1;
    return ka[2] - kb[2];
  });
  let running = 0;
  items.forEach(it => {
    if (it.kind === 'purchase' && it.affectsBalance) running += it.debit;
    else if (it.kind === 'payment' && it.affectsBalance) running -= it.credit;
    it.running = running;
  });
  return items;
}


function _partyTxRowsHtml(view, opts = {}) {
  const cols = _partyTxVisibleCols(view);
  // یادداشت داخلی فقط وقتی ستونش در قالب «داخلی» انتخاب شده باشد؛ forCustomer آن را همیشه حذف می‌کند.
  const visible = opts.forCustomer && !opts.allowInternal ? cols.filter(k => k !== 'internal') : cols;
  if (!(view.items || []).length) {
    const empty = view.period && view.period !== 'all' ? 'در این بازه خرید یا پرداختی ثبت نشده' : 'خرید یا پرداختی ثبت نشده';
    const opening = view.hasOpening ? _partyTxBalanceRowHtml(view, visible, 'مانده از قبل', view.openingBalance) : '';
    return `${opening}<tr><td colspan="${visible.length || 1}" class="tx-invoice-empty">${empty}</td></tr>`;
  }
  const rows = view.items.map(it => `<tr>${visible.map(k => {
    const cls = _partyTxCellClass(it, k);
    return `<td${cls ? ` class="${cls}"` : ''}>${escapeHtml(_partyTxCellText(view, it, k, visible))}</td>`;
  }).join('')}</tr>`).join('');
  if (!view.hasOpening) return rows;
  return _partyTxBalanceRowHtml(view, visible, 'مانده از قبل', view.openingBalance)
    + rows
    + _partyTxBalanceRowHtml(view, visible, 'مانده پایان دوره', view.closingBalance);
}


function _partyTxModalHtml(view) {
  const groupLink = view.familyId
    ? `<button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();openFamilyTransactions(${view.familyId})">صورتحساب گروه «${escapeHtml(view.familyName || '')}»</button>`
    : '';
  const template = view.template || 'customer';
  const tplChips = Object.entries(_PARTY_TX_TEMPLATES)
    .filter(([key]) => !(key === 'supplier' && view.mode !== 'supplier') && !(key === 'customer' && view.mode === 'supplier'))
    .map(([key, t]) => `<button type="button" class="tx-period-chip ${template === key ? 'active' : ''}" onclick="setPartyTxTemplate('${key}')">${escapeHtml(t.label)}</button>`).join('');
  const colChecks = _partyTxColsAllowed(view, template).map(c => `
    <label class="tx-col-check"><input type="checkbox" ${(view.cols || []).includes(c.key) ? 'checked' : ''} onchange="togglePartyTxCol('${c.key}', this.checked)"> ${escapeHtml(c.label)}</label>`).join('');
  const internalWarn = _partyTxHasInternal(view)
    ? '<div class="tx-tpl-warn">🔒 این قالب یادداشت‌های داخلی شما را هم نشان می‌دهد؛ برای ارسال به مشتری نیست.</div>'
    : '';
  const walletCard = Number(view.wallet || 0)
    ? `<div class="tx-invoice-stat"><div class="k">کیف پول</div><div class="v">${fmt(view.wallet)} ${_curShort()}</div></div>`
    : '';
  const status = Number(view.balance || 0);
  return `
    <div class="tx-invoice" id="tx-invoice-sheet">
      <div class="tx-invoice-head">
        <div>
          <div class="tx-invoice-brand">${escapeHtml(view.brand)}</div>
          <div class="tx-invoice-kicker" id="tx-kicker">${view.mode === 'supplier' ? 'صورتحساب خرید و پرداخت به تامین‌کننده' : `صورتحساب خرید و ${_partyTxPayWord(view)}`}</div>
        </div>
        <div class="tx-invoice-issued">تاریخ صدور: ${DateService.disp(view.issued) || view.issued}</div>
      </div>
      <div class="tx-invoice-party">
        <div class="tx-invoice-party-name">${escapeHtml(view.partyName)}</div>
        ${view.partySub ? `<div class="tx-invoice-party-sub">${escapeHtml(view.partySub)}</div>` : ''}
        ${groupLink}
      </div>
      <div class="tx-tpl">
      <div class="tx-invoice-period">
        <div class="tx-tpl-row">
        <span class="tx-tpl-label" style="min-width:34px">دوره:</span>
        <div class="tx-invoice-period-chips" role="group" aria-label="بازه صورتحساب">
          <button type="button" class="tx-period-chip ${view.period === 'all' ? 'active' : ''}" onclick="setPartyTxPeriod('all')">همه</button>
          <button type="button" class="tx-period-chip ${view.period === 'week' ? 'active' : ''}" onclick="setPartyTxPeriod('week')">هفتگی</button>
          <button type="button" class="tx-period-chip ${view.period === 'this_month' ? 'active' : ''}" onclick="setPartyTxPeriod('this_month')">ماه جاری</button>
          <button type="button" class="tx-period-chip ${view.period === 'last_month' ? 'active' : ''}" onclick="setPartyTxPeriod('last_month')">ماه قبل</button>
          <button type="button" class="tx-period-chip ${view.period === 'year' ? 'active' : ''}" onclick="setPartyTxPeriod('year')">امسال</button>
          <button type="button" class="tx-period-chip ${view.period === 'custom' ? 'active' : ''}" onclick="setPartyTxPeriod('custom')">سفارشی</button>
        </div>
        </div>
        ${view.period === 'custom' ? `<div class="tx-invoice-period-custom">
          <div>${calendarDateFieldHtml('tx-period-from', view.periodFrom, 'از تاریخ', false)}</div>
          <div>${calendarDateFieldHtml('tx-period-to', view.periodTo, 'تا تاریخ', false)}</div>
        </div>` : `<div class="tx-invoice-period-label" id="tx-invoice-period">${escapeHtml(view.periodLabel || '')}</div>`}
      </div>
        <div class="tx-tpl-row">
          <span class="tx-tpl-label" style="min-width:34px">قالب:</span>
          <div class="tx-invoice-period-chips" role="group" aria-label="قالب صورتحساب">${tplChips}</div>
          <details class="tx-cols-pick">
            <summary>ستون‌ها ▾</summary>
            <div class="tx-cols-list">${colChecks}</div>
            <button type="button" class="btn btn-ghost btn-sm" onclick="resetPartyTxCols()">برگشت به پیش‌فرض این قالب</button>
          </details>
        </div>
        ${internalWarn}
      </div>
      <div class="tx-invoice-stats">
        <div class="tx-invoice-stat"><div class="k">جمع خرید</div><div class="v" id="tx-stat-purchases">${fmt(view.statPurchases)} ${_curShort()}</div></div>
        <div class="tx-invoice-stat" id="tx-stat-tax-box"${view.statTax > 0 ? '' : ' hidden'}><div class="k">مالیات بر ارزش افزوده (داخل جمع خرید)</div><div class="v" id="tx-stat-tax">${fmt(view.statTax || 0)} ${_curShort()}</div></div>
        <div class="tx-invoice-stat"><div class="k" id="tx-stat-paid-k">جمع ${_partyTxPayWord(view)}</div><div class="v" id="tx-stat-paid" style="color:var(--green)">${fmt(view.statPaid)} ${_curShort()}</div></div>
        ${walletCard}
        <div class="tx-invoice-stat tx-status ${status > 0 ? 'debt' : status < 0 ? 'credit' : 'settled'}"><div class="k">${view.period && view.period !== 'all' ? 'وضعیت کل حساب (امروز)' : 'وضعیت حساب'}</div><div class="v">${escapeHtml(_partyTxBalanceText(view, status))}</div><div class="k">${escapeHtml(_partyTxStatusTitle(view, status))}</div></div>
      </div>
      <div class="tx-invoice-table">
        <table>
          <thead>${_partyTxHeadHtml(view)}</thead>
          <tbody>${_partyTxRowsHtml(view)}</tbody>
        </table>
      </div>
      <div class="tx-invoice-foot">${escapeHtml(_partyTxStatusTitle(view, status))}${view.period && view.period !== 'all' ? ' (مانده کل امروز)' : ''}${Number(view.wallet || 0) ? ' (پس از کسر کیف پول)' : ''}: <strong>${escapeHtml(_partyTxBalanceText(view, status))}</strong></div>
    </div>
    ${view.supplierInsightsHtml || ''}
    <div class="row-menu-panel" id="tx-more-menu">
      <div class="row-menu-item" role="menuitem" onclick="sharePartyTransactionsLink()">↗ اشتراک لینک</div>
      <div class="row-menu-item" role="menuitem" onclick="downloadPartyTransactions()">⬇ دانلود فایل</div>
      <div class="row-menu-item" role="menuitem" onclick="copyPartyTransactions()">📋 کپی متن</div>
    </div>`;
}


function _partyTxDocumentHtml(view, autoPrint) {
  const printScript = autoPrint ? '<' + 'script>window.onload=()=>{window.focus();setTimeout(()=>window.print(),300);};</' + 'script>' : '';
  const internal = _partyTxHasInternal(view);
  const status = Number(view.balance || 0);
  const rows = _partyTxRowsHtml(view, { forCustomer: true, allowInternal: internal })
    .replaceAll('class="tx-kind buy"', 'style="color:#111827;font-weight:700"')
    .replaceAll('class="tx-kind pay"', 'style="color:#059669;font-weight:700"')
    .replaceAll('class="tx-debit"', 'style="color:#b91c1c;white-space:nowrap"')
    .replaceAll('class="tx-credit"', 'style="color:#059669;white-space:nowrap"')
    .replaceAll('class="tx-nowrap"', 'style="white-space:nowrap"')
    .replaceAll('class="tx-internal-note-cell"', 'style="color:#6b7280;font-size:11px"')
    .replaceAll('class="tx-balance-row"', 'style="background:#f9fafb;font-weight:700"')
    .replaceAll('class="tx-invoice-empty"', 'style="text-align:center;color:#6b7280;padding:28px 10px"');
  const headCols = _partyTxVisibleCols(view).filter(k => internal || k !== 'internal');
  const byKey = Object.fromEntries(_PARTY_TX_COLS.map(c => [c.key, c.label]));
  const kicker = view.mode === 'supplier' ? 'صورتحساب خرید و پرداخت به تامین‌کننده' : `صورتحساب خرید و ${_partyTxPayWord(view)}`;
  return `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(view.title)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{direction:rtl;font-family:Tahoma,Arial,sans-serif;color:#1f2937;background:#fff;max-width:860px;margin:0 auto;padding:28px 32px;font-size:12px;line-height:1.8}
.brand{font-size:18px;font-weight:800;color:#111827}
.kicker{font-size:11px;color:#6b7280;margin-top:2px}
.head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding-bottom:14px;border-bottom:2px solid #111827;margin-bottom:16px}
.issued{font-size:11px;color:#4b5563}
.party{margin-bottom:16px}
.party-name{font-size:16px;font-weight:800}
.party-sub{font-size:11px;color:#6b7280;margin-top:2px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:16px}
.stat{border:1px solid #e5e7eb;border-radius:8px;padding:8px 10px}
.stat .k{font-size:10px;color:#6b7280}
.stat .v{font-size:13px;font-weight:800;margin-top:2px}
.internal{border:1px dashed #9ca3af;color:#374151;border-radius:8px;padding:6px 10px;margin-bottom:12px;font-size:11px}
table{width:100%;border-collapse:collapse}
th,td{padding:7px 8px;border-bottom:1px solid #e5e7eb;text-align:right;vertical-align:top}
th{background:#f3f4f6;font-size:11px;color:#4b5563;border-bottom:1px solid #d1d5db}
.foot{margin-top:16px;padding-top:12px;border-top:2px solid #111827;display:flex;justify-content:space-between;font-size:13px}
.sign{margin-top:36px;display:flex;justify-content:space-between;gap:24px}
.sign div{flex:1;text-align:center;font-size:11px;color:#6b7280}
.sign span{display:block;margin-top:40px;border-top:1px dashed #d1d5db;padding-top:6px}
@page{size:A4;margin:14mm}
@media print{body{max-width:none;padding:0}}
</style></head><body>
<div class="head"><div><div class="brand">${escapeHtml(view.brand)}</div><div class="kicker">${kicker}</div></div><div class="issued">تاریخ صدور: ${DateService.disp(view.issued) || escapeHtml(view.issued || '')}${view.periodLabel ? `<div>دوره: ${escapeHtml(view.periodLabel)}</div>` : ''}</div></div>
<div class="party"><div class="party-name">${escapeHtml(view.partyName)}</div>${view.partySub ? `<div class="party-sub">${escapeHtml(view.partySub)}</div>` : ''}</div>
${internal ? '<div class="internal">نسخه‌ی داخلی — شامل یادداشت‌های داخلی؛ برای ارسال به مشتری نیست.</div>' : ''}
<div class="stats">
  <div class="stat"><div class="k">جمع خرید دوره</div><div class="v">${fmt(view.statPurchases)} ${_curLabel()}</div></div>
  ${view.statTax > 0 ? `<div class="stat"><div class="k">مالیات بر ارزش افزوده (داخل جمع خرید)</div><div class="v">${fmt(view.statTax)} ${_curLabel()}</div></div>` : ''}
  <div class="stat"><div class="k">جمع ${_partyTxPayWord(view)} دوره</div><div class="v">${fmt(view.statPaid)} ${_curLabel()}</div></div>
  ${Number(view.wallet || 0) ? `<div class="stat"><div class="k">کیف پول</div><div class="v">${fmt(view.wallet)} ${_curLabel()}</div></div>` : ''}
  <div class="stat"><div class="k">${view.period && view.period !== 'all' ? 'وضعیت کل حساب (امروز)' : 'وضعیت حساب'}</div><div class="v">${escapeHtml(_partyTxBalanceText(view, status))}</div></div>
</div>
<table><thead><tr>${headCols.map(k => `<th>${escapeHtml(byKey[k] || k)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
<div class="foot"><span>${escapeHtml(_partyTxStatusTitle(view, status))}${Number(view.wallet || 0) ? ' (پس از کسر کیف پول)' : ''}</span><strong>${escapeHtml(_partyTxBalanceText(view, status))} ${_curLabel()}</strong></div>
<div class="sign"><div>مهر و امضای صادرکننده<span></span></div><div>${view.mode === 'supplier' ? 'رسید تأمین‌کننده' : 'رسید مشتری'}<span></span></div></div>
${printScript}</body></html>`;
}


function _openPartyTransactions(payload) {
  const view = {
    ...payload,
    allItems: _buildPartyTxItems(payload),
    period: payload.period || 'all',
    periodFrom: payload.periodFrom || '',
    periodTo: payload.periodTo || '',
    issued: formatJalali(...todayJalali()),
    brand: (META && META.appTitle) || 'TeamPulse',
  };
  view.template = payload.template || (payload.mode === 'supplier' ? 'supplier' : 'customer');
  view.cols = _partyTxColsFor(view, view.template);
  _refreshPartyTxView(view);
  window._partyTxPrintPayload = view;
  const canSendToAccount = view.partyKind && view.partyId != null
    && (view.mode !== 'supplier' || view.partyKind === 'supplier')
    && !(typeof _teamAccessSession === 'function' && _teamAccessSession());
  const sendLabel = view.partyKind === 'supplier' ? '📤 ارسال به حساب تأمین‌کننده' : '📤 ارسال به حساب مشتری';
  // سه دکمه: کار اصلی (ارسال، یا چاپ وقتی ارسال ممکن نیست)، چاپ، و «بیشتر» برای لینک/دانلود/کپی.
  // بستن با × بالای پنجره.
  openModal('📑 صورتحساب', _partyTxModalHtml(view), [
    ...(canSendToAccount
      ? [{ label: sendLabel, cls: 'btn-primary', action: 'openPartyTxSendPanel()' },
         { label: '🖨 چاپ', cls: 'btn-ghost', action: 'printPartyTransactions()' }]
      : [{ label: '🖨 چاپ صورتحساب', cls: 'btn-primary', action: 'printPartyTransactions()' }]),
    { label: '⋯ بیشتر', cls: 'btn-ghost', action: "toggleRowMenu(event,'tx-more-menu')" },
  ], { overlayClass: 'tx-invoice-overlay' });
  if (typeof initDatePickers === 'function') initDatePickers();
  _bindPartyTxPeriodFields();
  _partyTxScrollToEnd();
}


function _partyTxFilename(view) {
  return String(view?.title || 'صورتحساب').trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').slice(0, 70) || 'صورتحساب';
}


function _partyTxPlainText(view) {
  const internal = _partyTxHasInternal(view);
  const cols = _partyTxVisibleCols(view).filter(k => internal || k !== 'internal');
  const status = Number(view.balance || 0);
  const lines = [
    view.brand,
    view.mode === 'supplier' ? 'صورتحساب خرید و پرداخت به تامین‌کننده' : `صورتحساب خرید و ${_partyTxPayWord(view)}`,
    view.partyName,
    view.partySub,
    `تاریخ صدور: ${DateService.disp(view.issued) || view.issued || ''}`,
    view.periodLabel ? `دوره: ${view.periodLabel}` : '',
    internal ? '(نسخه‌ی داخلی — برای ارسال به مشتری نیست)' : '',
    '',
  ];
  if (view.hasOpening) lines.push(`مانده از قبل: ${_partyTxBalanceText(view, view.openingBalance)}`);
  (view.items || []).forEach(it => {
    lines.push(cols.map(k => _partyTxCellText(view, it, k, cols)).join(' · '));
  });
  if (!(view.items || []).length) lines.push('خرید یا پرداختی ثبت نشده');
  if (view.hasOpening) lines.push(`مانده پایان دوره: ${_partyTxBalanceText(view, view.closingBalance)}`);
  if (view.statTax > 0) lines.push(`مالیات بر ارزش افزوده (داخل جمع خرید): ${fmt(view.statTax)} ${_curLabel()}`);
  if (Number(view.wallet || 0)) lines.push(`کیف پول: ${fmt(view.wallet)} ${_curLabel()}`);
  lines.push(`${_partyTxStatusTitle(view, status)}: ${_partyTxBalanceText(view, status)} ${_curLabel()}`);
  return lines.filter(line => line !== undefined && line !== null).join('\n');
}


function printPartyTransactions() {
  const view = window._partyTxPrintPayload;
  if (!view) { showToast('صورتحساب آماده چاپ نیست', 'error'); return; }
  // پنجره باید همزمان با کلیک باز شود (popup blocker)؛ هشدار نسخه‌ی داخلی داخل خود سند است.
  const popup = window.open('', '_blank', 'width=900,height=760');
  if (!popup) { showToast('مرورگر اجازه بازکردن پنجره پرینت را نداد', 'error'); return; }
  popup.document.open();
  popup.document.write(_partyTxDocumentHtml(view, true));
  popup.document.close();
}


async function downloadPartyTransactions() {
  const view = window._partyTxPrintPayload;
  if (!view) { showToast('صورتحساب آماده دانلود نیست', 'error'); return; }
  if (!await _partyTxConfirmInternalOut(view)) return;
  const blob = new Blob(['﻿' + _partyTxDocumentHtml(view, false)], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = _partyTxFilename(view) + '.doc';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast('فایل صورتحساب آماده دانلود شد ✓', 'success');
}


async function copyPartyTransactions() {
  const view = window._partyTxPrintPayload;
  if (!view) { showToast('صورتحساب آماده کپی نیست', 'error'); return; }
  if (!await _partyTxConfirmInternalOut(view)) return;
  copyToClipboard(_partyTxPlainText(view), 'متن صورتحساب کپی شد ✓');
}


async function openStudentTransactions(studentId) {
  if (!allStudents.length) allStudents = await window.api.students.getAll();
  if (!FAMILIES.length) FAMILIES = await window.api.families.getAll();
  const s = allStudents.find(x => x.id === studentId);
  if (!s) return showToast('مشتری پیدا نشد', 'error');
  const fam = FAMILIES.find(f => f.id === s.family_id);
  const [sales, payments] = await Promise.all([
    window.api.packages.getByStudent(studentId),
    window.api.payments.getByStudent(studentId),
  ]);
  const member = { id: s.id, name: s.name, lname: s.lname };
  _openPartyTransactions({
    partyKind: 'student',
    partyId: s.id,
    title: `صورتحساب ${s.name} ${s.lname}`.trim(),
    partyName: `${s.name} ${s.lname}`.trim(),
    partySub: [s.phone, s.organization_name].filter(Boolean).join(' · '),
    isGroup: false,
    familyId: fam ? fam.id : null,
    familyName: fam ? fam.name : '',
    sales: sales.map(p => ({ ...p, member })),
    payments: payments.map(p => ({ ...p, member })),
    totalAmount: s.totalAmount,
    totalPaid: s.totalPaid,
    wallet: s.wallet || 0,
    balance: s.balance,
  });
}


async function openFamilyTransactions(familyId) {
  closeFamilyActions();
  const data = await getFamilyFinancialHistory(familyId);
  if (!data) return showToast('گروه پیدا نشد', 'error');
  const f = data.family;
  _openPartyTransactions({
    partyKind: 'family',
    partyId: f.id,
    title: `صورتحساب گروه ${f.name}`,
    partyName: f.name,
    partySub: (f.members || []).map(m => `${m.name} ${m.lname}`.trim()).join('، '),
    isGroup: true,
    familyId: null,
    sales: data.sales,
    payments: data.payments,
    totalAmount: f.totalAmount,
    totalPaid: f.totalPaid,
    wallet: f.totalWallet,
    balance: f.totalBalance,
  });
}


async function openFamilySalesHistory(familyId) {
  closeFamilyActions();
  const data = await getFamilyFinancialHistory(familyId);
  if (!data) return showToast('گروه پیدا نشد', 'error');
  const totals = new Map();
  data.sales.forEach(p => totals.set(_moneyCurrency(p.currency), (totals.get(_moneyCurrency(p.currency)) || 0) + Number(p.total_amount || 0)));
  const totalLabel = [...totals].map(([currency, amount]) => `${fmt(amount)} ${escapeHtml(currency)}`).join(' + ') || ('۰ '+_curLabel()+'');
  const rows = data.sales.length ? data.sales.map(p => `<tr>
    <td>${escapeHtml(`${p.member?.name || ''} ${p.member?.lname || ''}`.trim())}</td>
    <td><span class="tag" style="background:${p.pkg_color}22;color:${p.pkg_color}">${escapeHtml(p.type_label || '—')}</span></td>
    <td><span class="amount amount-paid">${_packageMoneyLabel(p)}</span></td>
    <td>${DateService.disp(p.start_date) || '—'}</td>
    <td style="color:var(--text3);font-size:11px">${escapeHtml(p.note || '')}</td>
  </tr>`).join('') : `<tr><td colspan="5"><div class="empty">فروشی برای اعضای این گروه ثبت نشده</div></td></tr>`;
  openModal(`🛒 تاریخچه فروش به گروه «${escapeHtml(data.family.name)}»`, `
    <div class="family-history-summary">${fa(data.sales.length)} فروش · جمع کل: <strong>${totalLabel}</strong></div>
    <div class="family-history-table"><table><thead><tr><th>عضو</th><th>نوع فروش</th><th>مبلغ</th><th>تاریخ</th><th>توضیحات</th></tr></thead><tbody>${rows}</tbody></table></div>
  `, [{label:'بستن', cls:'btn-ghost', action:'closeModal()'}]);
}


async function openFamilyPaymentsHistory(familyId) {
  closeFamilyActions();
  const data = await getFamilyFinancialHistory(familyId);
  if (!data) return showToast('گروه پیدا نشد', 'error');
  const totals = new Map();
  data.payments.forEach(p => totals.set(p.currency || _mainCurrency(), (totals.get(p.currency || _mainCurrency()) || 0) + Number(p.amount || 0)));
  const totalLabel = [...totals].map(([currency, amount]) => `${fmt(amount)} ${escapeHtml(currency)}`).join(' + ') || ('۰ '+_curLabel()+'');
  const rows = data.payments.length ? data.payments.map(p => `<tr>
    <td>${escapeHtml(`${p.member?.name || ''} ${p.member?.lname || ''}`.trim())}</td>
    <td>${escapeHtml(p.pkg_label || 'مانده فعلی')}</td>
    <td><span class="amount amount-paid">${fmt(p.amount)} ${escapeHtml(p.currency || _mainCurrency())}</span></td>
    <td>${DateService.disp(p.date_jalali) || '—'}</td>
    <td style="color:var(--text3);font-size:11px">${escapeHtml([p.note, p.method].filter(Boolean).join(' · '))}</td>
  </tr>`).join('') : `<tr><td colspan="5"><div class="empty">دریافتی از اعضای این گروه ثبت نشده</div></td></tr>`;
  openModal(`💳 تاریخچه دریافت از گروه «${escapeHtml(data.family.name)}»`, `
    <div class="family-history-summary">${fa(data.payments.length)} دریافت · جمع کل: <strong>${totalLabel}</strong></div>
    <div class="family-history-table"><table><thead><tr><th>عضو</th><th>بابت</th><th>مبلغ</th><th>تاریخ</th><th>یادداشت / پیگیری</th></tr></thead><tbody>${rows}</tbody></table></div>
  `, [{label:'بستن', cls:'btn-ghost', action:'closeModal()'}]);
}


async function openEditReminder(id) {
  const reminders = await window.api.reminders.getAll();
  const r = reminders.find(x => x.id === id);
  if (!r) return;

  openModal(`✏️ ویرایش یادآوری — ${escapeHtml(r.name)} ${escapeHtml(r.lname)}`, `
    <div class="form-grid">
      <div class="form-group full">
        <label class="form-label">عنوان</label>
        <input class="form-input" id="er-title" value="${escapeHtml(r.title)}">
      </div>
      <div class="form-group">
        <label class="form-label">تاریخ سررسید (شمسی) *</label>
        <input class="form-input jdate" id="er-date" value="${r.due_date_jalali}">
      </div>
      <div class="form-group">
        <label class="form-label">مبلغ مورد انتظار (${_curLabel()})</label>
        <input class="form-input amount-input" id="er-amount" type="text" inputmode="decimal" data-num value="${r.amount || 0}">
      </div>
      <div class="form-group full">
        <label class="form-label">تکرار</label>
        <select class="form-select" id="er-repeat">
          <option value="0" ${r.repeat_months===0?'selected':''}>بدون تکرار (یک‌بار)</option>
          <option value="1" ${r.repeat_months===1?'selected':''}>ماهانه</option>
          <option value="3" ${r.repeat_months===3?'selected':''}>هر ۳ ماه</option>
          <option value="6" ${r.repeat_months===6?'selected':''}>هر ۶ ماه</option>
          <option value="12" ${r.repeat_months===12?'selected':''}>هر ۱۲ ماه</option>
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label">یادداشت</label>
        <input class="form-input" id="er-note" value="${escapeHtml(r.note||'')}">
      </div>
    </div>
  `, [
    { label: 'ذخیره', cls: 'btn-primary', action: `saveEditReminder(${id})` },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  initDatePickers();
}


async function saveEditReminder(id) {
  const due = document.getElementById('er-date')?.value;
  if (!due) { showToast('تاریخ سررسید را وارد کنید', 'error'); return; }
  await window.api.reminders.update({
    id,
    patch: {
      title: document.getElementById('er-title')?.value || 'یادآوری پرداخت',
      due_date_jalali: due,
      amount: +(document.getElementById('er-amount')?.value || 0),
      repeat_months: +(document.getElementById('er-repeat')?.value || 0),
      note: document.getElementById('er-note')?.value || '',
      notified_levels: [],
    },
  });
  closeModal();
  showToast('ذخیره شد ✓', 'success');
  await refreshReminderSurface();
}


async function deleteReminder(id) {
  if (!await tpConfirm('این یادآوری حذف شود؟')) return;
  await window.api.reminders.delete(id);
  showToast('حذف شد', 'error');
  if (typeof _applyDeletedItemTombstones === 'function') _applyDeletedItemTombstones(_db);
  await refreshReminderSurface();
}


// ── تطبیق دستی ستون‌ها (ورود اکسل کالا و اشخاص) ───────────────────────────
let _svcImportRaw = [];
let _svcImportMap = null;
let _svcImportFile = null; // { sheets, sheet, skipped, money: '' | 'toman' | 'rial' }

// چند فایل هم‌شکل (مثلاً هر انبار یک فایل) با هم یک فهرست می‌شوند تا کالای مشترک انبارها جمع بخورد.
async function _importReadFiles(fileList, detect) {
  const files = [...fileList].filter((f, i, all) => all.findIndex(x => x.name === f.name && x.size === f.size) === i);
  const fail = text => { throw Object.assign(new Error(text), { importText: text }); };
  if (files.reduce((n, f) => n + f.size, 0) > 10 * 1024 * 1024) fail('فایل بزرگ‌تر از ۱۰ مگابایت است');
  const X = await loadXlsxLibrary();
  const read = [];
  for (const f of files) read.push({ name: f.name.replace(/\.\w+$/, ''), sheets: _importSheets(X, X.read(await f.arrayBuffer(), { type: 'array' })) });
  if (read.length === 1) return { sheets: read[0].sheets, source: files[0].name };
  const tables = read.map(r => _importPickTable(r.sheets, detect));
  const head = t => JSON.stringify((t.rows[0] || []).map(_importCellText));
  const odd = read.filter((r, i) => !detect(tables[i].rows[0] || []) || head(tables[i]) !== head(tables[0]));
  if (odd.length) fail(`ستون‌های «${odd[0].name}» با «${read[0].name}» یکی نیست؛ آن را جدا وارد کن.`);
  const rows = [tables[0].rows[0]];
  tables.forEach((t, i) => t.rows.slice(1).forEach(r => { r._src = read[i].name; rows.push(r); }));
  return { source: `${fa(read.length)} فایل با هم`, sheets: [{ name: read.map(r => r.name).join('، '), rows, footers: tables.flatMap(t => t.footers),
    skipped: tables.reduce((n, t) => n + t.skipped, 0), hint: tables.map(t => t.hint).find(Boolean) || '' }] };
}

// سطر جمع خود گزارش با چیزی که خواندیم مقایسه می‌شود؛ یکی نبودن یعنی ردیفی جا افتاده.
function _importFooterCheck(file, col, total, unit = 1) {
  const cells = col >= 0 ? (file?.footers || []).map(r => r[col]).filter(v => typeof v === 'number') : [];
  if (!cells.length || cells.length !== file.footers.length) return '';
  const expected = cells.reduce((a, b) => a + b, 0) / unit;
  return Math.abs(expected - total) <= Math.max(1, Math.abs(expected) * 1e-7)
    ? '<div class="import-check is-ok">✓ جمع خوانده‌شده با سطر جمع خود فایل یکی است.</div>'
    : `<div class="import-check is-bad">⚠️ سطر جمع فایل ${fmt(Math.round(expected))} است ولی جمع خوانده‌شده ${fmt(Math.round(total))}. شاید ردیفی خوانده نشده؛ پیش از ثبت بررسی کن.</div>`;
}

function _importSheets(X, wb) {
  // کد 010002 در اکسل گاهی عدد 10002 با قالب صفردار است (در CSV همیشه)؛ همان چیزی خوانده شود که کاربر می‌بیند.
  Object.values(wb.Sheets).forEach(ws => Object.keys(ws).forEach(ref => {
    const cell = ref[0] === '!' ? null : ws[ref];
    if (cell?.t !== 'n') return;
    const w = String(cell.w || '');
    // در CSV متن اصلی فقط در w می‌ماند: عدد بیش از ۱۵ رقم گرد می‌شود و کد 12E4 عدد می‌شود.
    if (/^0\d+$/.test(w) || (/^\d{16,}$/.test(w) && w !== String(cell.v)) || /^\d+e\d+$/i.test(w)) { cell.t = 's'; cell.v = w; }
  }));
  return wb.SheetNames.map(name => ({ name, rows: X.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' }) }));
}

// قیمت فایل را با قیمت فعلی همان کالاها می‌سنجد؛ حدود ۱۰ برابر یعنی فایل ریالی است.
function _svcImportGuessMoney(rows) {
  const ratios = (rows || []).filter(r => r.status === 'exists' && r.price > 0 && r.existingPrice > 0).map(r => r.price / r.existingPrice).sort((a, b) => a - b);
  if (ratios.length < 3) return '';
  const mid = ratios[Math.floor(ratios.length / 2)];
  return mid > 0.4 && mid < 2.5 ? 'toman' : mid > 5 && mid < 20 ? 'rial' : '';
}

// واحد پولی که در همین راهنما برای فایل قبلی انتخاب شد؛ هر بار با یک نمونه هم نشان داده می‌شود.
function _importLastMoney() { return window._tpMigWizardOpen ? window._tpMigMoney || '' : ''; }

function _svcImportLoad(sheets, source, only = null) {
  const table = _importPickTable(sheets, _svcImportHeaderMap, only);
  // فایلی که فقط ستون «نام کالا» دارد هم ممکن است چند ردیف عنوان بالایش باشد؛ ردیف اول همیشه سرستون می‌ماند.
  const filled = table.rows.filter(r => Array.isArray(r) && r.some(c => _importCellText(c) !== ''));
  _svcImportRaw = filled.slice(Math.max(0, _svcImportHeaderIndex(filled)));
  _svcImportMap = null;
  _svcImportFile = { sheets, sheet: table.index, skipped: table.skipped, footers: table.footers, money: '' };
  _importListReset('catalog');
  _svcImportFile.money = table.hint || _svcImportGuessMoney(_svcImportFromRows(_svcImportRaw)) || _importLastMoney();
  _svcImportReparse(source);
}

// کالا یا خدمت، فقط برای ردیف تازه. موجودی، بارکد یا قیمت خرید یعنی کالا؛ نام و واحد فقط حدس است.
function _svcImportClassify(rows) {
  // گزارش موجودی انبار: ردیف با موجودی صفر هم کالاست، نه حدس.
  const fresh = (rows || []).filter(r => r.status === 'new');
  const stockList = fresh.length >= 10 && fresh.filter(r => r.stock || r.hasBarcode || r.buy_price > 0).length >= fresh.length * 0.2;
  for (const r of rows || []) {
    if (r.kindFrom !== undefined) continue;
    r.kindFrom = '';
    if (r.item_kind) { r.kindFrom = 'file'; continue; }
    if (r.status !== 'new') continue;
    const name = _importCellText(r.label);
    if (r.stock || r.hasBarcode || r.buy_price > 0) { r.item_kind = 'product'; r.kindFrom = 'stock'; }
    else if (/(^|\s)(خدمات|خدمت|اجرت|دستمزد|تعمیر|تعمیرات|نصب|کرایه|مشاوره|آموزش|پشتیبانی|طراحی|ویزیت|کوچینگ)(\s|$)/.test(name)
      || /^(ساعت|جلسه|ماه|ماهانه|نفر|نوبت|دوره)/.test(_importCellText(r.unit_label))) { r.item_kind = 'service'; r.kindFrom = 'name'; }
    else if (r.stock != null) { r.item_kind = 'product'; r.kindFrom = stockList ? 'stock' : 'zero'; }
  }
}

// ── فهرست پیش‌نمایش با نوع هر ردیف: فیلتر، جستجو و تغییر گروهی؛ فقط بخشی از ردیف‌ها ساخته می‌شود ──
const IMPORT_LIST_PAGE = 200;
const IMPORT_TYPES = {
  catalog: [['product', '📦 کالا'], ['service', '✨ خدمت']],
  party: [['client', '👤 مشتری'], ['supplier', '🏭 تأمین‌کننده'], ['both', '🤝 هر دو'], ['staff', '🧑‍💼 پرسنل'], ['skip', '🚫 وارد نشود']],
};
const _importList = {};
function _importListReset(kind) {
  _importList[kind] = { filter: '', q: '', limit: IMPORT_LIST_PAGE, picked: new Map(), apart: new Map(), selected: new Set(), lastRow: null, head: '', rowHtml: () => '' };
}
_importListReset('catalog');
_importListReset('party');
const _importListRows = kind => (kind === 'party' ? _partyImportRows : _svcImportRows);
const _importTypeKey = kind => (kind === 'party' ? ['role', 'roleFrom'] : ['item_kind', 'kindFrom']);
// کالای موجود نوع خودش را دارد؛ برای اشخاص، نقش شخص موجود هم می‌تواند کامل‌تر شود.
const _importCanType = (kind, r) => r.status === 'new' || (kind === 'party' && r.status === 'exists');
const _importIsUnknown = (kind, r) => _importCanType(kind, r) && !r[_importTypeKey(kind)[0]];
const _importIsGuess = (kind, r) => _importCanType(kind, r) && ['name', 'credit', 'zero', 'report'].includes(r[_importTypeKey(kind)[1]]);

// انتخاب‌های دستی بعد از عوض شدن ستون یا واحد پول هم می‌ماند.
function _importApplyPicked(kind) {
  const [key, from] = _importTypeKey(kind);
  const { picked } = _importList[kind];
  if (picked.size) _importListRows(kind).forEach(r => { if (picked.has(r.row)) { r[key] = picked.get(r.row); r[from] = 'user'; } });
}

// ── «این فایل از کدام نرم‌افزار است؟» فقط وقتی پرسیده می‌شود که از قبل چیزی وارد شده و مورد مشترک هست ──
function _importHasPrior(kind) {
  return kind === 'party' ? (_db.students || []).some(s => s?.import_batch) || ['packages', 'purchases', 'wallet_tx'].some(c => (_db[c] || []).some(r => r?.opening_balance && !r.opening_cheques))
    : (_db.package_types || []).some(t => t?.import_batch) || (_db.stock_moves || []).some(m => m?.ref_type === 'excel_import');
}
function _importSource(kind) {
  if (kind !== 'party' && !window._tpMigWizardOpen) return '';
  return window._tpMigSource === '2' || _importHasPrior(kind) ? window._tpMigSource || '' : '';
}
const _importLinkedRows = kind => _importListRows(kind).filter(r => r.linked && r.status === 'exists');
function _importNeedsStockMode() {
  return !!_importSource('catalog') && !_svcImportFile?.stockMode && _importLinkedRows('catalog').some(r => r.stock);
}

function _importSourceHtml(kind) {
  if (kind !== 'party' && !window._tpMigWizardOpen) return '';
  const source = _importSource(kind);
  if (!_importHasPrior(kind) || (source !== '2' && !_importListRows(kind).some(r => r.existingId != null))) return '';
  const chip = (on, label, click) => `<button type="button" class="chip${on ? ' active' : ''}" aria-pressed="${on}" onclick="${click}">${label}</button>`;
  const shared = _importLinkedRows(kind).length;
  const what = kind === 'party' ? 'نفر' : 'کالا';
  const apart = _importListRows(kind).filter(r => r.linked && r.apart && r.status !== 'dup').length;
  const info = source === '1' && !shared && !apart ? (kind === 'party' ? 'کسی که مانده‌اش قبلاً وارد شده، دوباره ثبت نمی‌شود.' : 'موجودی کالاهای قبلی با عدد همین فایل تطبیق داده می‌شود.')
    : source ? `${fa(shared)} ${what} در هر دو نرم‌افزار هست${kind === 'party' ? ' و مانده‌هایشان جمع می‌شود' : ''}.${apart ? ` ${fa(apart)} مورد مشابه، جدا حساب شد.` : ''} با دکمه «🔗 مشترک» نگاهشان کن.`
      : 'بعضی ردیف‌ها از قبل در تیم‌پالس هستند. تا انتخاب نکنی، ثبت نمی‌شود.';
  const stock = kind === 'catalog' && source && _importLinkedRows(kind).some(r => r.stock) ? `<div class="import-money${_svcImportFile?.stockMode ? '' : ' is-missing'}" role="group" aria-label="موجودی کالای مشترک">
      <b>موجودی کالاهای مشترک چه شود؟</b>
      ${chip(_svcImportFile?.stockMode === 'sum', 'دو انبار جداست؛ جمع شود', "_importSetStockMode('sum')")}${chip(_svcImportFile?.stockMode === 'keep', 'همان انبار است؛ موجودی قبلی بماند', "_importSetStockMode('keep')")}</div>` : '';
  return `<div class="import-file-opts"><div class="import-money import-source${source ? '' : ' is-missing'}" role="group" aria-label="نرم‌افزار مبدأ">
      <b>این فایل از کدام نرم‌افزار است؟</b>
      ${chip(source === '1', _migAppLabel('1') || 'همان نرم‌افزار قبلی', `_importSetSource('${kind}','1')`)}${chip(source === '2', _migAppLabel('2') || 'یک نرم‌افزار دیگر', `_importSetSource('${kind}','2')`)}
      <small>${info}</small></div>${stock}</div>`;
}
function _importReparse(kind) { if (kind === 'party') _partyImportRefresh(); else _svcImportReparse(); }
function _importSetSource(kind, value) {
  const st = _migApps();
  window._tpMigSource = value;
  st.cur = value;
  if (!st.app[value] && st.guide && st.guide !== st.app[value === '1' ? '2' : '1']) st.app[value] = st.guide;
  _migAppsSave();
  _importReparse(kind);
}

// ── راهنمای انتقال: کدام نرم‌افزار؟ حداکثر دو نرم‌افزار؛ نامشان فقط روی همین دستگاه می‌ماند ──
const MIG_APPS = { holoo: 'هلو', sepidar: 'سپیدار', mahak: 'محک', other: 'برنامه دیگر یا اکسل' };
function _migApps() {
  const key = _migrationUndoKey() + '_apps';
  if (window._tpMigApps?.key !== key) {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(key)); } catch (e) { /* storage blocked */ }
    const known = a => (Object.hasOwn(MIG_APPS, a) ? a : '');
    window._tpMigApps = { key, app: { 1: known(v?.app?.[1]), 2: known(v?.app?.[2]) }, cur: v?.cur === '2' ? '2' : v?.cur === '1' ? '1' : '', guide: known(v?.guide) };
    window._tpMigSource = window._tpMigApps.cur === '2' ? '2' : '';
  }
  return window._tpMigApps;
}
function _migAppsSave() {
  const { key, app, cur, guide } = _migApps();
  try { localStorage.setItem(key, JSON.stringify({ app, cur, guide })); } catch (e) { /* storage blocked */ }
}
function _migAppLabel(slot) {
  const { app } = _migApps();
  const name = app[slot] === 'other' ? 'برنامه دیگر' : MIG_APPS[app[slot]] || '';
  return name && app[1] === app[2] ? `${name} (${slot === '2' ? 'دوم' : 'اول'})` : name;
}
function _migSlotUsed(slot, kind = '') {
  const mine = id => id && _importSourceOf(id) === slot;
  const any = (c, test) => (_db[c] || []).some(test);
  return (kind !== 'parties' && (any('package_types', r => mine(r?.import_batch)) || any('stock_moves', m => m?.ref_type === 'excel_import' && mine(m.ref_id))))
    || (kind !== 'catalog' && (any('students', r => mine(r?.import_batch)) || ['packages', 'purchases', 'wallet_tx'].some(c => any(c, r => r?.opening_balance && !r.opening_cheques && mine(r.import_batch)))));
}
function _migPickApp(app) {
  const st = _migApps(), used = { 1: _migSlotUsed('1'), 2: _migSlotUsed('2') };
  let slot;
  if (!used[1] && !used[2]) { st.app = { 1: app, 2: '' }; slot = '1'; }
  else if (st.cur === '2' && !st.app[2]) slot = '2';
  else if (st.app[1] === app && st.app[2] === app) slot = st.cur === '1' ? '2' : '1';
  else if (st.app[1] === app) slot = '1';
  else if (st.app[2] === app) slot = '2';
  else if (!st.app[1]) slot = ''; // ورود قدیمی که نرم‌افزارش را نمی‌دانیم؛ هنگام ورود پرسیده می‌شود
  else if (!used[2]) slot = '2';
  else { showToast('از دو نرم‌افزار داده وارد شده است. نرم‌افزار سوم پشتیبانی نمی‌شود', 'error'); return; }
  if (slot === '2') st.app[2] = app;
  st.cur = slot;
  st.guide = app;
  window._tpMigSource = used[1] || used[2] ? slot : '';
  _migAppsSave();
  openMigrationWizardModal();
}
function _migAddSecondApp() {
  const st = _migApps();
  st.cur = '2';
  st.app[2] = '';
  st.guide = '';
  window._tpMigSource = '2';
  _migAppsSave();
  window._tpMigWizardScroll = 0;
  openMigrationWizardModal();
}
function _migAppPickerHtml() {
  const st = _migApps(), used = { 1: _migSlotUsed('1'), 2: _migSlotUsed('2') };
  if (!used[1] && !used[2] && st.cur === '2') Object.assign(st, { cur: st.guide ? '1' : '', app: { 1: st.guide, 2: '' } }), window._tpMigSource = '';
  const waiting = st.cur === '2' && !st.app[2];
  const first = _migAppLabel('1') || 'نرم‌افزار قبلی';
  const text = waiting ? 'نرم‌افزار دوم را انتخاب کن.'
    : !st.guide ? 'نرم‌افزارت را انتخاب کن تا راه گرفتن خروجی اکسل همان را ببینی.'
      : st.cur === '2' ? `حالا داری از نرم‌افزار دوم وارد می‌کنی. مواردی که با «${first}» مشترک است، پیش از ثبت نشانت داده می‌شود.`
        : used[1] || used[2] ? 'فایل‌های این نرم‌افزار را از قدم‌های پایین وارد کن. داده‌های قبلی پاک نمی‌شود.'
          : 'اول همه فایل‌های این نرم‌افزار را وارد کن. نرم‌افزار دوم را بعد از آن می‌توانی اضافه کنی.';
  const chips = Object.entries(MIG_APPS).map(([id, name]) => {
    const on = !waiting && st.guide === id, has = (used[1] && st.app[1] === id) || (used[2] && st.app[2] === id);
    return `<button type="button" class="chip${on ? ' active' : ''}" aria-pressed="${on}" onclick="_migPickApp('${id}')">${has ? '✓ ' : ''}${name}</button>`;
  }).join('');
  return `<div class="import-money mig-app${waiting || !st.guide ? ' is-missing' : ''}" role="group" aria-label="نرم‌افزار مبدأ">
      <b>${waiting ? 'نرم‌افزار دوم کدام است؟' : 'از کدام نرم‌افزار وارد می‌کنی؟'}</b>${chips}<small>${text}</small></div>`;
}
// مسیر دقیق فقط وقتی نوشته می‌شود که از منبعی دیده شده باشد؛ برای بقیه، نام گزارش و ستون‌های لازم.
function _migGuide(app) {
  const list = (...li) => `<ol class="mig-guide">${li.map(x => `<li>${x}</li>`).join('')}</ol>`;
  const give = 'فایل را اینجا بده؛ ستون‌ها خودکار شناخته می‌شوند و تیک «ثبت موجودی اول دوره» را بزن.';
  const many = 'چند انبار داری و هر کدام یک فایل است؟ همه را با هم انتخاب کن تا موجودی‌ها جمع شود.';
  const totals = 'پیش از ثبت، جمع بدهکاران و بستانکاران را با نرم‌افزار قبلی مقایسه کن.';
  const after = 'ستون «وضعیت» را نگه دار تا چک‌های وصول‌شده و خرج‌شده کنار گذاشته شوند. این قدم را بعد از ورود اشخاص انجام بده تا هر چک به صاحبش وصل شود.';
  if (app === 'holoo') return {
    note: 'اگر نسخه هلوی تو دکمه خروجی Excel ندارد، احتمالاً «کیت خروجی اکسل» لازم است.',
    catalog: list('در هلو: <b>گزارشات ← انبار ← موجودی کالا</b> را باز کن.', 'ستون‌های نام، بارکد (یا کد کالا)، گروه، قیمت فروش، قیمت خرید و موجودی را نگه دار و <b>خروجی Excel</b> بگیر.', give, many),
    parties: list('در هلو: <b>گزارشات ← طرف حساب ← بدهکاران / بستانکاران ← تهیه گزارش</b>.', 'ستون «همراه» را هم انتخاب کن و خروجی Excel بگیر.', totals),
    cheques: `در هلو: <b>گزارشات ← گزارش چک‌ها ← چک‌های دریافتی و خرج‌شده</b>، و بعد چک‌های پرداختی. ${after}`,
  };
  if (app === 'sepidar') return {
    note: 'در سپیدار گزارش‌های «مرور» دکمه «ارسال به اکسل» دارند. جای گزارش‌ها در نسخه‌های مختلف کمی فرق دارد.',
    catalog: list('در سپیدار گزارش <b>مرور تعدادی انبار</b> را باز کن.', 'ستون‌های نام کالا، کد کالا و موجودی پایان دوره را نگه دار و <b>ارسال به اکسل</b> را بزن.', give, many),
    parties: list('در سپیدار گزارش <b>مرور جامع طرف حساب</b> را باز کن.', 'ستون‌های نام، تلفن، مانده و نوع مانده (بدهکار یا بستانکار) را نگه دار و «ارسال به اکسل» را بزن.', totals),
    cheques: `از فهرست چک‌های دریافتی و بعد پرداختی، با ستون‌های شخص، شماره چک، تاریخ سررسید و مبلغ خروجی اکسل بگیر. ${after}`,
  };
  const where = app === 'mahak' ? 'در محک' : 'در نرم‌افزارت';
  return {
    note: 'نام گزارش‌ها در هر نسخه فرق دارد. اگر خروجی اکسل نداری، «فایل نمونه» را بگیر و پر کن.',
    catalog: list(`${where} گزارش <b>موجودی کالا</b> یا فهرست کالاها را باز کن.`, 'ستون‌های نام، بارکد (یا کد کالا)، قیمت فروش، قیمت خرید و موجودی را نگه دار و <b>خروجی Excel</b> بگیر.', give, many),
    parties: list(`${where} گزارش <b>بدهکاران و بستانکاران</b> یا مانده اشخاص را باز کن.`, 'ستون‌های نام، موبایل، بدهکار و بستانکار را نگه دار و خروجی Excel بگیر.', totals),
    cheques: `از گزارش چک‌های دریافتی و بعد پرداختی، با ستون‌های نام، شماره چک، تاریخ سررسید و مبلغ خروجی اکسل بگیر. ${after}`,
  };
}
function _importSetStockMode(value) { if (_svcImportFile) { _svcImportFile.stockMode = value; _importReparse('catalog'); } }
function _importToggleApart(kind, rowNo) {
  const r = _importListRows(kind).find(x => x.row === rowNo);
  if (!r) return;
  _importList[kind].apart.set(rowNo, !r.apart);
  const { filter, q, limit } = _importList[kind];
  _importReparse(kind);
  Object.assign(_importList[kind], { filter, q, limit });
  _importRenderList(kind);
}
function _importNeedsSource(kind) {
  const missing = _importSourceHtml(kind) && !_importSource(kind) ? 'اول بگو این فایل از همان نرم‌افزار قبلی است یا یک نرم‌افزار دیگر'
    : kind === 'catalog' && _importNeedsStockMode() ? 'بگو موجودی کالاهای مشترک جمع شود یا موجودی قبلی بماند' : '';
  if (!missing) return false;
  showToast(missing, 'error');
  document.querySelector('.import-money.is-missing')?.scrollIntoView({ block: 'center' });
  return true;
}
// زیر نام ردیف مشترک: با چه چیزی یکی گرفته شده، و دکمه جدا کردن.
function _importLinkHtml(kind, r, text) {
  if (!r.linked || r.status === 'dup') return '';
  return `<div class="import-link">${text} <button type="button" class="btn btn-ghost btn-sm" onclick="_importToggleApart('${kind}',${r.row})">${r.apart ? 'همان است' : 'جداست'}</button></div>`;
}

function _importVisibleRows(kind) {
  const { filter, q } = _importList[kind];
  const [key] = _importTypeKey(kind);
  const needle = _importCellText(q).toLowerCase();
  return _importListRows(kind).filter(r => (!filter
    || (filter === 'linked' ? !!r.linked && r.status !== 'dup' : filter === 'unknown' ? _importIsUnknown(kind, r) : filter === 'guess' ? _importIsGuess(kind, r) : (r[key] || r.existingKind) === filter && r.status !== 'dup'))
    && (!needle || _importCellText([r.label, r.name, r.lname, r.phone, r.sku, r.barcode, r.category].filter(Boolean).join(' ')).toLowerCase().includes(needle)));
}

function _importTypeCellHtml(kind, r) {
  const [key, from] = _importTypeKey(kind);
  if (!_importCanType(kind, r)) return escapeHtml((IMPORT_TYPES[kind].find(([v]) => v === (r[key] || r.existingKind)) || ['', '—'])[1]);
  const why = { name: 'از روی نام یا واحد حدس زده شد', credit: 'چون بستانکار است؛ شاید مشتریِ پیش‌پرداخت‌داده باشد', zero: 'موجودی صفر دارد؛ شاید خدمت باشد', report: 'مانده‌اش صفر است؛ از روی نام فایل حدس زده شد' }[r[from]] || '';
  return `<select class="form-select import-type${r[key] ? why ? ' is-guess' : '' : ' is-unknown'}" aria-label="نوع ${escapeHtml(r.label || r.name)}"${why ? ` title="${why}"` : ''} onchange="_importSetType('${kind}',${r.row},this.value)">
    ${r[key] ? '' : '<option value="" selected>؟ انتخاب کن</option>'}${IMPORT_TYPES[kind].map(([v, label]) => `<option value="${v}"${r[key] === v ? ' selected' : ''}>${label}</option>`).join('')}</select>`;
}

function _importListHtml(kind) {
  return `<div class="import-list">
    ${_importListRows(kind).length > 30 ? `<input class="form-input" type="search" placeholder="جستجو در فایل: نام، کد یا شماره" aria-label="جستجو در ردیف‌های فایل" value="${escapeHtml(_importList[kind].q)}" oninput="_importSearch('${kind}',this.value)">` : ''}
    <div id="import-bar-${kind}"></div><div id="import-rows-${kind}"></div></div>`;
}

function _importRenderList(kind, barOnly = false) {
  const bar = document.getElementById('import-bar-' + kind);
  const box = document.getElementById('import-rows-' + kind);
  if (!bar || !box) return;
  const view = _importList[kind];
  const [key] = _importTypeKey(kind);
  const rows = _importListRows(kind);
  const count = { unknown: 0, guess: 0, linked: 0 };
  rows.forEach(r => {
    if (r.status === 'dup' || r.status === 'invalid') return;
    const type = r[key] || r.existingKind;
    if (type) count[type] = (count[type] || 0) + 1;
    if (_importIsUnknown(kind, r)) count.unknown++;
    if (r.linked) count.linked++;
    if (_importIsGuess(kind, r)) count.guess++;
  });
  const shown = _importVisibleRows(kind);
  const chip = (value, label, n, cls = '') => `<button type="button" class="chip${view.filter === value ? ' active' : ''}${cls}" aria-pressed="${view.filter === value}" onclick="_importSetFilter('${kind}','${value}')">${label} (${fa(n)})</button>`;
  const editable = view.filter || view.q ? shown.filter(r => _importCanType(kind, r)).length : 0;
  const selCount = view.selected ? view.selected.size : 0;
  const selBar = kind === 'party' && selCount
    ? `<div class="import-bulk is-selected"><span><b>${fa(selCount)} نفر انتخاب‌شده</b> — تعیین نقش:</span>${IMPORT_TYPES[kind].map(([v, label]) => `<button type="button" class="btn btn-primary btn-sm" onclick="_importBulkSelectedType('${kind}','${v}')">${label}</button>`).join('')}<button type="button" class="btn btn-ghost btn-sm" onclick="_importClearSelection('${kind}')">لغو انتخاب</button></div>`
    : '';
  bar.innerHTML = `<div class="import-bar">
      ${chip('', 'همه', rows.length)}${IMPORT_TYPES[kind].filter(([v]) => count[v]).map(([v, label]) => chip(v, label, count[v])).join('')}
      ${count.linked ? chip('linked', '🔗 مشترک', count.linked) : ''}${count.unknown ? chip('unknown', '❓ نامشخص', count.unknown, ' is-unknown') : ''}${count.guess ? chip('guess', '⚠️ حدسی، نگاه کن', count.guess) : ''}</div>
    ${selBar}
    ${!selCount && editable ? `<div class="import-bulk"><span>نوع همین ${fa(editable)} ردیف:</span>${IMPORT_TYPES[kind].map(([v, label]) => `<button type="button" class="btn btn-ghost btn-sm" onclick="_importBulkType('${kind}','${v}')">همه ${label}</button>`).join('')}</div>` : ''}`;
  if (barOnly) return;
  box.innerHTML = `<div class="table-card rpi-table${kind === 'party' ? ' pi-table' : ''}"><table><thead>${view.head}</thead><tbody>${shown.slice(0, view.limit).map(view.rowHtml).join('')}</tbody></table></div>
    ${shown.length > view.limit ? `<div class="import-more"><span>${fa(view.limit)} ردیف از ${fa(shown.length)} نشان داده شد؛ همه ثبت می‌شوند.</span><button type="button" class="btn btn-ghost btn-sm" onclick="_importShowMore('${kind}')">نمایش ${fa(IMPORT_LIST_PAGE)} ردیف بیشتر</button></div>` : shown.length ? '' : '<div class="empty" style="padding:12px">ردیفی با این فیلتر نیست</div>'}`;
  if (kind === 'party') {
    const allCb = box.querySelector('.import-sel-all');
    if (allCb) {
      const pageEditable = shown.slice(0, view.limit).filter(r => _importCanType(kind, r));
      allCb.checked = pageEditable.length > 0 && pageEditable.every(r => view.selected.has(r.row));
      allCb.indeterminate = !allCb.checked && pageEditable.some(r => view.selected.has(r.row));
    }
  }
}

function _importToggleSelect(kind, rowNo, checked, shiftKey = false) {
  const view = _importList[kind];
  if (!view?.selected) return;
  const shown = _importVisibleRows(kind).slice(0, view.limit).filter(r => _importCanType(kind, r));
  if (shiftKey && view.lastRow != null) {
    const a = shown.findIndex(r => r.row === view.lastRow);
    const b = shown.findIndex(r => r.row === rowNo);
    if (a >= 0 && b >= 0) {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      for (let i = lo; i <= hi; i++) {
        if (checked) view.selected.add(shown[i].row);
        else view.selected.delete(shown[i].row);
      }
      view.lastRow = rowNo;
      _importRenderList(kind);
      return;
    }
  }
  if (checked) view.selected.add(rowNo); else view.selected.delete(rowNo);
  view.lastRow = rowNo;
  _importRenderList(kind);
}

function _importToggleSelectAll(kind, checked) {
  const view = _importList[kind];
  if (!view?.selected) return;
  const pageEditable = _importVisibleRows(kind).slice(0, view.limit).filter(r => _importCanType(kind, r));
  pageEditable.forEach(r => { if (checked) view.selected.add(r.row); else view.selected.delete(r.row); });
  _importRenderList(kind);
}

function _importClearSelection(kind) {
  const view = _importList[kind];
  if (!view?.selected) return;
  view.selected.clear();
  view.lastRow = null;
  _importRenderList(kind);
}

function _importBulkSelectedType(kind, value) {
  const view = _importList[kind];
  if (!view?.selected?.size || !value) return;
  view.selected.forEach(rowNo => view.picked.set(rowNo, value));
  view.selected.clear();
  view.lastRow = null;
  _importApplyPicked(kind);
  _importRenderList(kind);
  _importTypesChanged(kind);
}

function _importSetFilter(kind, value) { Object.assign(_importList[kind], { filter: value, limit: IMPORT_LIST_PAGE }); _importRenderList(kind); }
function _importShowMore(kind) { _importList[kind].limit += IMPORT_LIST_PAGE; _importRenderList(kind); }
function _importSearch(kind, value) {
  Object.assign(_importList[kind], { q: value, limit: IMPORT_LIST_PAGE });
  clearTimeout(window._tpImportSearch);
  window._tpImportSearch = setTimeout(() => _importRenderList(kind), 200);
}
function _importSetType(kind, rowNo, value) {
  if (!value) return;
  _importList[kind].picked.set(rowNo, value);
  _importApplyPicked(kind);
  _importRenderList(kind, true); // ردیف زیر دست کاربر از جلو چشمش نرود
  _importTypesChanged(kind);
}
function _importBulkType(kind, value) {
  const { picked } = _importList[kind];
  _importVisibleRows(kind).forEach(r => { if (_importCanType(kind, r)) picked.set(r.row, value); });
  _importApplyPicked(kind);
  _importList[kind].filter = '';
  _importRenderList(kind);
  _importTypesChanged(kind);
}
function _importTypesChanged(kind) {
  const el = kind === 'party' && document.getElementById('party-import-people');
  if (el) el.textContent = _partyImportPeopleText(_partyImportTotals(_partyImportRows));
}

// تا ردیف نامشخص هست ثبت نمی‌شود؛ همان ردیف‌ها نشان داده می‌شوند.
function _importBlockedByUnknown(kind) {
  const n = _importListRows(kind).filter(r => _importIsUnknown(kind, r)).length;
  if (!n) return false;
  _importList[kind].q = '';
  _importSetFilter(kind, 'unknown');
  document.getElementById('import-bar-' + kind)?.scrollIntoView({ block: 'center' });
  showToast(`${fa(n)} ردیف معلوم نیست ${kind === 'party' ? 'مشتری است یا تأمین‌کننده' : 'کالاست یا خدمت'}. نوعشان را انتخاب کن؛ یکجا هم می‌شود.`, 'error');
  return true;
}

// ── ثبت و فرستادن یک ورود بزرگ: کاربر بداند هنوز تمام نشده ──
function _importProgress(text) {
  let el = document.getElementById('import-progress');
  if (!text) { el?.remove(); return null; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'import-progress';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.innerHTML = `<div><b>⏳ ${escapeHtml(text)}</b><small>این صفحه را نبند.</small></div>`;
  return new Promise(resolve => setTimeout(resolve, 40)); // تا پیام روی صفحه بیاید
}

async function _importPushToServer() {
  if (!_sbUser) { try { await _syncToServer(); } catch (e) { /* offline */ } return true; }
  let etag = window._serverDataEtag;
  let lastMove = Date.now();
  for (let part = 1; Date.now() - lastMove < 45000; part++) {
    if (navigator.onLine === false) return false;
    try { await _syncToServer(); } catch (e) { /* retry below */ }
    // با پر بودن حافظه مرورگر نشانه «در انتظار» نوشته نمی‌شود؛ پس خود تفاوت با سرور هم بررسی می‌شود.
    if (!_readServerSyncPending() && !window._serverSyncInFlight && !_hasUnsyncedNonTodoChanges()) return true;
    if (window._serverDataEtag !== etag) { etag = window._serverDataEtag; lastMove = Date.now(); }
    await _importProgress(`در حال فرستادن به سرور… بخش ${fa(part)}`);
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  return false;
}

function _importDoneToast(text, sent) {
  if (sent) showToast(text + ' ✓', 'success');
  else showToast(text + '، ولی فعلاً فقط روی همین دستگاه؛ هنوز کامل به سرور نرسیده. با اینترنت وصل، برنامه را باز بگذار تا فرستاده شود.', 'info');
}

function _svcImportReparse(source) {
  const div = typeof _rialTomanDivisor === 'function' ? _rialTomanDivisor(_svcImportFile?.money) : (_svcImportFile?.money === 'rial' && _mainCurrency() === 'تومان' ? 10 : 1);
  _svcImportRows = _svcImportFromRows(_svcImportRaw, _svcImportMap || undefined, div, _svcImportFile?.catMode || 'sub');
  const slot = _importSource('catalog');
  if (slot) _svcImportSecondSource(_svcImportRows, PKG_TYPES, _importList.catalog.apart, slot);
  _svcImportMergeDups(_svcImportRows);
  _svcImportClassify(_svcImportRows);
  _importApplyPicked('catalog');
  renderServicesImportPreview(source);
}

function _svcImportSetMoney(value) {
  if (!_svcImportFile) return;
  _svcImportFile.money = value;
  _svcImportReparse();
}

function _svcImportSetSheet(index) {
  if (_svcImportFile) _svcImportLoad(_svcImportFile.sheets, undefined, Number(index));
}

function _svcImportNeedsMoney() {
  const ir = typeof _isIranianCurrency === 'function' ? _isIranianCurrency() : _mainCurrency() === 'تومان';
  return ir && _svcImportRaw.length > 0 && !_svcImportFile?.money && _svcImportRows.some(r => r.price > 0 || r.buy_price > 0);
}

// سؤال ریال یا تومان با یک نمونه از خود فایل، و انتخاب برگه وقتی فایل چند برگه دارد.
function _importSetMoney(kind, value) { return kind === 'party' ? _partyImportSetMoney(value) : _svcImportSetMoney(value); }
function _importSetSheet(kind, index) { return kind === 'party' ? _partyImportSetSheet(index) : _svcImportSetSheet(index); }

function _importFileOptionsHtml(file, kind, sample) {
  if (!file) return '';
  const mainCur = _mainCurrency();
  const ir = mainCur === 'تومان' || mainCur === 'ریال';
  const unitChoices = mainCur === 'ریال'
    ? [['rial', 'ریال'], ['toman', 'تومان (تبدیل به ریال)']]
    : [['toman', 'تومان'], ['rial', 'ریال (تبدیل به تومان)']];
  const money = ir && sample ? `<div class="import-money${file.money ? '' : ' is-missing'}" role="group" aria-label="واحد پول فایل">
      <b>مبلغ‌های این فایل به چه واحدی است؟</b>
      ${unitChoices.map(([key, label]) => `<button type="button" class="chip${file.money === key ? ' active' : ''}" aria-pressed="${file.money === key}" onclick="_importSetMoney('${kind}','${key}')">${label}</button>`).join('')}
      <small>${file.money ? `مثلاً «${escapeHtml(sample.name)}»: ${fmt(sample.value)} ${escapeHtml(mainCur)} ثبت می‌شود. درست است؟` : `«${escapeHtml(sample.name)}» در فایل ${fmt(sample.value)} نوشته شده. تا واحد را انتخاب نکنی، ثبت نمی‌شود.`}</small>
    </div>` : '';
  const sheets = file.sheets.length > 1 ? `<label class="import-sheet">برگه <select class="form-select" onchange="_importSetSheet('${kind}',this.value)">${file.sheets.map((s, i) => `<option value="${i}"${i === file.sheet ? ' selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select></label>` : '';
  const skipped = file.skipped ? `<small class="import-skipped">${fa(file.skipped)} ردیف «جمع» یا عنوان تکراری کنار گذاشته شد.</small>` : '';
  return money || sheets || skipped ? `<div class="import-file-opts">${money}${sheets}${skipped}</div>` : '';
}

function _svcImportSetCatMode(value) {
  if (!_svcImportFile) return;
  _svcImportFile.catMode = ['sub', 'both', 'main'].includes(value) ? value : 'sub';
  _svcImportReparse();
}

function _svcImportFileOptionsHtml() {
  if (!_svcImportRaw.length) return '';
  const row = _svcImportRows.find(r => r.price > 0) || _svcImportRows.find(r => r.buy_price > 0);
  const headAt = _svcImportHeaderIndex(_svcImportRaw);
  const detected = headAt >= 0 ? _svcImportHeaderMap(_svcImportRaw[headAt]) : null;
  const map = _svcImportMap || detected;
  const hasBothCats = !!(map && map.category >= 0 && map.subcategory >= 0);
  const curMode = _svcImportFile?.catMode || 'sub';
  const catPicker = hasBothCats
    ? `<div class="import-money" role="group" aria-label="نحوه خواندن دسته‌بندی"><b>دسته‌بندی از کدام ستون؟</b>${
      [['sub', 'گروه فرعی (پیشنهادی)'], ['both', 'هر دو (اصلی / فرعی)'], ['main', 'فقط گروه اصلی']]
        .map(([v, lbl]) => `<button type="button" class="chip${curMode === v ? ' active' : ''}" aria-pressed="${curMode === v}" onclick="_svcImportSetCatMode('${v}')">${lbl}</button>`)
        .join('')
    }</div>`
    : '';
  return _importFileOptionsHtml(_svcImportFile, 'catalog', row && { name: row.label, value: row.price || row.buy_price }) + catPicker;
}

function _importColumnHeaders(raw, detected) {
  const first = (raw || []).find(r => Array.isArray(r) && r.some(c => String(c ?? '').trim() !== '')) || [];
  const width = Math.max(first.length, ...(raw || []).slice(0, 20).map(r => (Array.isArray(r) ? r.length : 0)));
  return Array.from({ length: Math.min(width, 30) }, (_, i) => {
    const h = detected ? String(first[i] ?? '').trim() : '';
    return h || `ستون ${fa(i + 1)}`;
  });
}

function _importMappingHtml(headers, map, fields, handler) {
  if (!headers.length) return '';
  const fieldOf = i => (Object.entries(map || {}).find(([, idx]) => idx === i) || [''])[0];
  return `<div class="import-map" role="group" aria-label="تطبیق ستون‌ها">
    <div class="import-map-title">🔗 هر ستون فایل به کدام فیلد تیم‌پالس وصل شود؟ <small>(اگر اشتباه تشخیص داده شد، دستی عوض کن)</small></div>
    <div class="import-map-cols">${headers.map((h, i) => {
      const cur = fieldOf(i);
      return `<label class="import-map-col${cur ? ' is-mapped' : ''}"><span class="import-map-head" title="${escapeHtml(h)}">${escapeHtml(h)}</span>
        <select class="form-select" onchange="${handler}(${i}, this.value)">
          <option value="">— نادیده —</option>
          ${fields.map(([key, label]) => `<option value="${key}"${cur === key ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}
        </select></label>`;
    }).join('')}</div>
  </div>`;
}

function _importMapSet(map, col, field) {
  const next = { ...(map || {}) };
  Object.keys(next).forEach(key => { if (next[key] === col) next[key] = -1; });
  if (field) next[field] = col;
  return next;
}

function _svcImportSetMap(col, field) {
  if (!_svcImportRaw.length) return;
  const base = _svcImportMap || _svcImportHeaderMap(_svcImportRaw.find(r => Array.isArray(r) && r.some(c => String(c ?? '').trim())) || []) ||
    { name: 0, price: 1, unit: 2, kind: 3, sku: 4 };
  _svcImportMap = _importMapSet(base, col, field);
  _svcImportReparse();
}

function _svcImportMappingHtml() {
  if (!_svcImportRaw.length) return '';
  const first = _svcImportRaw.find(r => Array.isArray(r) && r.some(c => String(c ?? '').trim())) || [];
  const detected = _svcImportHeaderMap(first);
  const map = _svcImportMap || detected || { name: 0, price: 1, unit: 2, kind: 3, sku: 4 };
  const fields = typeof _invoiceTaxRate === 'function' && _invoiceTaxRate() > 0
    ? [...SVC_IMPORT_FIELDS, ['tax_exempt', 'معاف از مالیات']] : SVC_IMPORT_FIELDS;
  return _importMappingHtml(_importColumnHeaders(_svcImportRaw, detected), map, fields, '_svcImportSetMap');
}

// ── بازگشت‌پذیری ورود گروهی (تا ۳ روز، روی همین دستگاه) ─────────────────
function _migrationUndoKey() {
  return 'tp_migration_undo_' + (typeof _currentAccountId === 'function' ? _currentAccountId() : 'default');
}

function _migrationUndoList() {
  const key = _migrationUndoKey();
  if (window._tpMigrationUndo?.key !== key) {
    let list = [];
    try { list = JSON.parse(localStorage.getItem(key)); } catch (e) { /* storage blocked */ }
    window._tpMigrationUndo = { key, list: Array.isArray(list) ? list : [] };
  }
  return window._tpMigrationUndo.list.filter(b => b?.id && Date.now() - Number(b.at) < IMPORT_UNDO_MS);
}

function _saveMigrationUndoList(list) {
  const key = _migrationUndoKey();
  window._tpMigrationUndo = { key, list };
  try {
    // حافظه مرورگر محدود است و همگام‌سازی هم از آن استفاده می‌کند؛ قیمت‌های قبلیِ ورود خیلی بزرگ فقط تا پایان همین نشست می‌ماند.
    let text = JSON.stringify(list);
    if (text.length > 600000) text = JSON.stringify(list.map(b => ({ ...b, priceSnapshot: [] })));
    if (list.length) localStorage.setItem(key, text);
    else localStorage.removeItem(key);
  } catch (e) { /* storage blocked or full: stays in memory */ }
}

function _setMigrationUndo(batch) {
  if (batch) _saveMigrationUndoList([..._migrationUndoList(), batch].slice(-10));
}

function dismissMigrationUndo() {
  _saveMigrationUndoList(_migrationUndoList().map(b => ({ ...b, hidden: true })));
  document.querySelectorAll('.mig-undo-banner').forEach(el => el.remove());
}

function _migrationUndoLabel(batch) {
  const when = new Date(batch.at).toLocaleString('fa-IR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const what = batch.kind === 'parties'
    ? `${fa(batch.people ?? (batch.created?.length || 0))} شخص و ${fa(batch.openings ?? ((batch.packages?.length || 0) + (batch.purchases?.length || 0) + (batch.wallet?.length || 0)))} مانده`
    : [batch.added ? `${fa(batch.added)} کالای تازه` : '', batch.updated ? `${fa(batch.updated)} به‌روزرسانی` : '', batch.moves ? `${fa(batch.moves)} موجودی` : ''].filter(Boolean).join(' و ') || 'ورود کالاها';
  return `${what} · ${when}`;
}

// در راهنما همه ورودهای ۳ روز اخیر دیده می‌شود؛ بیرون از آن فقط آخرین، تا وقتی بسته نشده.
function _migrationUndoBannerHtml(all = false) {
  const list = _migrationUndoList();
  const shown = all ? list.slice().reverse() : list.filter(b => !b.hidden).slice(-1);
  return shown.map(batch => `<div class="sup-undo-banner mig-undo-banner" role="status">
    <span>📥 ${escapeHtml(_migrationUndoLabel(batch))}</span>
    <div class="sup-undo-actions">
      <button type="button" class="btn btn-ghost btn-sm" onclick="undoLastMigrationImport('${escapeHtml(batch.id)}')">↩ برگرداندن این ورود</button>
      ${all ? '' : '<button type="button" class="btn btn-ghost btn-sm" aria-label="بستن" onclick="dismissMigrationUndo()">×</button>'}
    </div>
  </div>`).join('');
}

function _catalogUndoFields(pt) {
  return pt ? { price: _pkgTypePrice(pt.price), unit: pt.unit || '', unit_label: pt.unit_label || '', item_kind: pt.item_kind || '', sku: pt.sku || '', barcode: pt.barcode || '', tax_exempt: pt.tax_exempt === true, pack_qty: _packQty(pt) } : null;
}

// فقط فیلدی برمی‌گردد که بعد از ورود دست نخورده باشد.
function _catalogUndoPatch(prev, pt) {
  const now = _catalogUndoFields(pt);
  if (!now) return null;
  const keys = Object.keys(now).filter(k => k in prev && prev[k] !== now[k] && (!prev.after || prev.after[k] === now[k]));
  return keys.length ? Object.fromEntries(keys.map(k => [k, prev[k]])) : null;
}

// آیا این شخص بعد از ورود، بیرون از همین ورود، کار مالی داشته؟ آن وقت مانده‌اش دست نمی‌خورد.
function _partyImportBusyIds(d, batch) {
  const busy = new Set();
  ['packages', 'payments', 'purchases', 'expenses', 'wallet_tx', 'invoices'].forEach(c => (d[c] || []).forEach(r => {
    if (!r || r.import_batch === batch.id || Date.parse(r.created_at) <= Number(batch.at)) return;
    if (r.opening_balance && !r.opening_cheques && r.import_batch) return; // مانده نرم‌افزار دیگر جلوی برگرداندن این یکی را نمی‌گیرد
    if (r.student_id != null) busy.add(String(r.student_id));
    if (r.supplier_id != null) busy.add(String(r.supplier_id));
  }));
  return busy;
}

// برگرداندن ورود اشخاص، یکجا: هزاران ردیف با یک بار ذخیره.
function _partyImportUndo(d, batch, enqueue) {
  const busy = _partyImportBusyIds(d, batch);
  const mine = r => r?.import_batch === batch.id;
  const drop = (c, test) => {
    const gone = (d[c] || []).filter(test);
    if (!gone.length) return gone;
    const set = new Set(gone);
    d[c] = d[c].filter(r => !set.has(r));
    _recordDeletedItems(c, gone.map(r => r.id));
    enqueue(c, gone, 'delete');
    return gone;
  };
  let removed = drop('packages', r => mine(r) && !busy.has(String(r.student_id))).length
    + drop('purchases', r => mine(r) && !busy.has(String(r.supplier_id))).length;
  const people = new Map((d.students || []).map(s => [String(s.id), s]));
  const touched = [];
  drop('wallet_tx', r => mine(r) && !busy.has(String(r.student_id))).forEach(tx => {
    removed++;
    const s = people.get(String(tx.student_id));
    if (s) { s.wallet = (Number(s.wallet) || 0) - (Number(tx.delta) || 0); s.updated_at = new Date().toISOString(); touched.push(s); }
  });
  enqueue('students', touched, 'upsert');
  const linked = new Set();
  ['packages', 'payments', 'sessions', 'wallet_tx', 'invoices', 'purchases', 'expenses', 'reminders', 'topics', 'key_events'].forEach(c => (Array.isArray(d[c]) ? d[c] : []).forEach(r => {
    if (r?.student_id != null) linked.add(String(r.student_id));
    if (r?.supplier_id != null) linked.add(String(r.supplier_id));
  }));
  removed += drop('students', s => mine(s) && !linked.has(String(s.id))).length;
  const busyStaff = new Set();
  ['staff_payments', 'staff_adjustments', 'staff_reminders'].forEach(c => (Array.isArray(d[c]) ? d[c] : []).forEach(r => {
    if (r?.staff_id != null) busyStaff.add(String(r.staff_id));
  }));
  removed += drop('staff', s => mine(s) && !busyStaff.has(String(s.id))).length;
  const left = new Set((d.students || []).filter(mine).map(s => String(s.id)));
  (d.staff || []).filter(mine).forEach(s => left.add('staff:' + s.id));
  ['packages', 'purchases', 'wallet_tx'].forEach(c => (d[c] || []).filter(mine).forEach(r => left.add(String(r.student_id ?? r.supplier_id))));
  return { removed, kept: left.size };
}

async function undoLastMigrationImport(id) {
  const list = _migrationUndoList();
  const batch = id ? list.find(b => b.id === id) : list.at(-1);
  if (!batch) { showToast('ورود تازه‌ای برای برگرداندن نیست', 'info'); return; }
  if (!await tpConfirm(batch.kind === 'parties'
    ? 'اشخاص و مانده‌های اول دوره همین ورود برگردانده شوند؟ کسانی که بعد از ورود فروش، خرید یا پرداخت داشته‌اند با مانده‌شان می‌مانند.'
    : 'کالاها و موجودی‌های اول دوره همین ورود برگردانده شوند؟ کالاهایی که در فروش یا خرید استفاده شده‌اند می‌مانند.')) return;
  // برگرداندن بعد از باز کردن دوباره برنامه: اول باید همه سابقه رسیده باشد تا چیزی که استفاده شده حذف نشود.
  const needed = ['students', 'packages', 'purchases', 'payments', 'expenses', 'wallet_tx', 'invoices', 'sessions'];
  try {
    await _ensureCompleteBusinessParts(needed);
    await _ensureDocumentParts(['package_types', 'stock_moves']);
  } catch (e) { /* checked below */ }
  if (_sbUser && !needed.every(_businessPartCompleteAndFresh)) {
    showToast('برای برگرداندن باید به اینترنت وصل باشی تا همه سابقه بررسی شود', 'error');
    return;
  }
  let kept = 0;
  let removed = 0;
  if (batch.kind === 'parties') {
    await _importProgress('در حال برگرداندن…');
    ({ removed, kept } = _partyImportUndo(_db, batch, _enqueueDurableBusinessDeltas));
  } else {
    const plan = _catalogImportUndoPlan(_db, batch);
    const moveIds = new Set(plan.moveIds);
    if (moveIds.size) {
      _db.stock_moves = (_db.stock_moves || []).filter(m => !moveIds.has(String(m.id)));
      _recordDeletedItems('stock_moves', plan.moveIds);
    }
    const nowIso = new Date().toISOString();
    const byId = new Map((_db.package_types || []).map(t => [String(t.id), t]));
    for (const r of plan.revert) {
      const pt = byId.get(String(r.type_id));
      if (pt) { pt.stock_qty = _stockQty(_stockQty(pt.stock_qty) + r.delta); pt.updated_at = nowIso; }
    }
    for (const id of plan.untrackIds) {
      const pt = byId.get(String(id));
      if (pt) { _applyPkgTypeStockPatch(pt, { track_stock: false }); delete pt.stock_qty; pt.updated_at = nowIso; }
    }
    for (const prev of batch.minPrev || []) {
      const pt = byId.get(String(prev.id));
      if (!pt) continue;
      if (prev.min) pt.min_stock = prev.min; else delete pt.min_stock;
      pt.updated_at = nowIso;
    }
    if (plan.deleteTypeIds.length) {
      const del = new Set(plan.deleteTypeIds.map(String));
      _recordDeletedItems('package_types', plan.deleteTypeIds);
      _db.package_types = (_db.package_types || []).filter(t => !del.has(String(t.id)));
    }
    let revertedPrice = false;
    for (const prev of batch.priceSnapshot || []) {
      const pt = byId.get(String(prev.id));
      const patch = _catalogUndoPatch(prev, pt);
      if (!patch) continue;
      if ('price' in patch) { _recordPkgPriceHistory(pt, _pkgTypePrice(pt.price), patch.price, 'بازگشت'); revertedPrice = true; }
      Object.entries(patch).forEach(([k, v]) => { if (v || k === 'price') pt[k] = v; else delete pt[k]; });
      pt.updated_at = nowIso;
    }
    if (revertedPrice && typeof dismissCatalogBulkUndo === 'function') {
      try { localStorage.removeItem('tp_catalog_bulk_undo_v1'); } catch (_) {}
    }
    kept = plan.keptTypeIds.length;
    removed = plan.deleteTypeIds.length + moveIds.size;
  }
  _saveMigrationUndoList(_migrationUndoList().filter(b => b.id !== batch.id));
  _save(true, { urgent: true });
  const sent = await _importPushToServer();
  _importProgress('');
  PKG_TYPES = await window.api.packageTypes.getAll();
  _importDoneToast(`ورود برگردانده شد${kept ? ` · ${fa(kept)} مورد چون استفاده شده بود ماند` : ''}`, sent);
  if (window._tpMigWizardOpen) return openMigrationWizardModal();
  closeModal();
  if (typeof renderPage === 'function') await renderPage();
}

// ── ثبت موجودی اول دوره هنگام ورود اکسل کالاها ─────────────────────────
function _svcImportSkipZeroStockOverwrite(row, pt, { allowZeroOverwrite = false } = {}) {
  if (allowZeroOverwrite) return false;
  if (!row || !pt) return false;
  return Number(row.stock) === 0 && pt.track_stock === true && Number(pt.stock_qty || 0) !== 0;
}

function _applyImportOpeningStock(rowsWithIds, batchId, opts = {}) {
  const out = { moves: 0, tracked: 0, skippedZero: 0, trackEnabled: [], minPrev: [] };
  if (typeof _stockWritable === 'function' && !_stockWritable()) return out;
  const types = new Map((_db.package_types || []).map(t => [String(t.id), t]));
  const movedIds = new Set((_db.stock_moves || []).map(m => String(m?.type_id)));
  // سهم هر نرم‌افزار از موجودی. با دو نرم‌افزار، هر فایل فقط سهم خودش را عوض می‌کند؛ ورود دوباره همان فایل چیزی اضافه نمی‌کند.
  const source = _importSourceOf(batchId);
  const share = { 1: new Map(), 2: new Map() };
  (_db.stock_moves || []).forEach(m => {
    if (m?.ref_type !== 'excel_import') return;
    const part = share[_importSourceOf(m.ref_id)], key = String(m.type_id);
    part.set(key, (part.get(key) || 0) + Number(m.delta || 0));
  });
  for (const { row, id } of rowsWithIds) {
    const pt = id == null || row.stock == null ? null : types.get(String(id));
    if (!pt) continue;
    const key = String(pt.id);
    const skipZero = typeof _svcImportSkipZeroStockOverwrite === 'function'
      ? _svcImportSkipZeroStockOverwrite(row, pt, opts)
      : (!opts?.allowZeroOverwrite && Number(row.stock) === 0 && pt.track_stock === true && Number(pt.stock_qty || 0) !== 0);
    if (source === '1' && !share[2].has(key) && skipZero) {
      out.skippedZero++;
      continue;
    }
    const own = pt.import_batch === batchId; // کالای تازه همین ورود با برگرداندن کامل حذف می‌شود
    if (pt.track_stock !== true) { _applyPkgTypeStockPatch(pt, { track_stock: true }); out.tracked++; if (!own) out.trackEnabled.push(pt.id); }
    if (row.min_stock != null && Number(pt.min_stock || 0) !== row.min_stock) {
      if (!own) out.minPrev.push({ id: pt.id, min: pt.min_stock || null });
      pt.min_stock = row.min_stock;
    }
    const target = source === '2' || share[2].has(key) ? Number(pt.stock_qty || 0) + row.stock - (share[source].get(key) || 0) : row.stock;
    if (_stockImportOpening(pt.id, target, batchId, { pt, movedIds })) { out.moves++; movedIds.add(String(pt.id)); }
  }
  return out;
}

// ── ویزارد «انتقال از نرم‌افزار قبلی» ─────────────────────────────────────
function _migrationSteps() {
  const types = _db.package_types || [];
  const own = p => p.opening_balance && !p.opening_cheques;
  const opening = (_db.packages || []).some(own) || (_db.purchases || []).some(own)
    || (_db.wallet_tx || []).some(t => t.opening_balance);
  return {
    // فقط ورود واقعی فایل؛ روشن کردن دستی پیگیری یک کالا یعنی کالاها منتقل نشده‌اند.
    catalog: types.some(pt => pt.import_batch) || (_db.stock_moves || []).some(m => m?.ref_type === 'excel_import'),
    parties: opening,
    cheques: [...(_db.payments || []), ...(_db.expenses || [])].some(r => r?.cheque && r.import_source === 'excel_finance'),
    accounts: (_db.financial_accounts || []).some(a => Number(a.opening_balance || 0) !== 0),
  };
}

function _migrationSummary() {
  const types = _db.package_types || [];
  const tracked = types.filter(pt => pt.track_stock === true);
  const stock = _stockSummary(tracked, _stockCostPrices(tracked));
  const people = (_db.students || []).filter(s => !s.archived);
  return {
    items: types.filter(pt => pt && !pt.deleted_at).length, tracked: tracked.length, value: stock.value, priced: stock.priced,
    cheques: [...(_db.payments || []), ...(_db.expenses || [])].filter(r => r?.cheque && !r.cheque_handoff && Number(r.cheque.status) === 0).length,
    clients: people.filter(s => _partyRoles(s).is_client).length,
    suppliers: people.filter(s => _partyRoles(s).is_supplier).length,
    accounts: (_db.financial_accounts || []).length,
  };
}

function _leaveMigrationWizard() {
  window._tpMigWizardScroll = 0;
  closeModal();
}

async function _migOpenSupplierPrices() {
  try { await _tpEnsureChunk('app-suppliers.js'); } catch (_) {}
  if (typeof openSupplierPrices === 'function') openSupplierPrices();
}

async function _migOpenAddSupplier() {
  try { await _tpEnsureChunk('app-suppliers.js'); } catch (_) {}
  if (typeof openSupplierForm === 'function') openSupplierForm();
}

function _migrationReadinessReport(sum, done, canFinance = true) {
  const types = (_db.package_types || []).filter(pt => pt && !pt.deleted_at && !pt.archived);
  const products = types.filter(pt => pt.item_kind !== 'service');
  const tracked = products.filter(pt => pt.track_stock === true);
  const unpricedStockCount = tracked.filter(pt => {
    const buy = Number(pt.buy_price ?? pt.purchase_price ?? pt.cost_price ?? 0) || 0;
    const rep = Number(pt.replacement_cost ?? 0) || 0;
    return !(Math.max(buy, rep) > 0);
  }).length;
  const noSalePriceCount = products.filter(pt => !(Number(pt.price || 0) > 0)).length;
  const noSupplierCount = products.filter(pt => pt.supplier_id == null || pt.supplier_id === '').length;

  const accounts = _db.financial_accounts || [];
  const cashTotal = accounts.reduce((s, a) => s + (typeof _financialAccountBalance === 'function' ? Number(_financialAccountBalance(a) || 0) : Number(a.opening_balance || 0)), 0);

  let receivablesTotal = 0;
  for (const st of (_db.students || [])) {
    if (!st || st.archived) continue;
    const info = typeof _studentListSummary === 'function' ? _studentListSummary(st) : st;
    const bal = Number(info?.balance || 0);
    if (bal > 0) receivablesTotal += bal;
  }

  let supplierDebtsTotal = 0;
  const supPurchases = (_db.purchases || []).filter(p => p && !p.deleted_at && (!p.currency || _isTomanCurrency(p.currency)));
  const supPayments = (_db.expenses || []).filter(e => e && !e.deleted_at && e.source === 'supplier_payment' && (!e.currency || _isTomanCurrency(e.currency)) && !(e.cheque && Number(e.cheque.status) === 2));
  const supBalMap = new Map();
  for (const p of supPurchases) {
    const sid = String(p.supplier_id || '');
    if (!sid) continue;
    supBalMap.set(sid, (supBalMap.get(sid) || 0) + (Number(p.total_amount || 0)));
  }
  for (const e of supPayments) {
    const sid = String(e.supplier_id || '');
    if (!sid) continue;
    supBalMap.set(sid, (supBalMap.get(sid) || 0) - (Number(e.amount || 0)));
  }
  for (const v of supBalMap.values()) if (v > 0) supplierDebtsTotal += v;

  const inventoryValue = Number(sum?.value || 0);
  const netOpeningCapital = cashTotal + inventoryValue + receivablesTotal - supplierDebtsTotal;

  const stepKeys = ['catalog', 'parties', ...(_canImportFinance() ? ['cheques'] : []), 'accounts'];
  const completedSteps = stepKeys.filter(k => done[k]).length;
  const totalSteps = stepKeys.length;
  const progressPct = totalSteps ? Math.round((completedSteps / totalSteps) * 100) : 0;
  const estMinutesLeft = Math.max(0, (totalSteps - completedSteps) * 2);

  const policy = typeof _belowCostPolicy === 'function' ? _belowCostPolicy() : { mode: 'warn', validityDays: 14 };
  const checks = [];
  if (unpricedStockCount > 0) {
    checks.push({ ok: false, text: `${fa(unpricedStockCount)} کالای موجودی‌پذیر بدون قیمت خرید/جایگزینی است (ارزش انبار و سپر فروش روی آن‌ها محاسبه نمی‌شود).`, actionLabel: 'آپدیت لیست قیمت', action: '_migOpenSupplierPrices()' });
  } else if (tracked.length > 0) {
    checks.push({ ok: true, text: 'همه کالاهای انبار دارای قیمت خرید/جایگزینی هستند.' });
  }
  if (noSalePriceCount > 0) {
    checks.push({ ok: false, text: `${fa(noSalePriceCount)} کالا هنوز قیمت فروش ندارد.`, actionLabel: 'رفتن به کالاها', action: '_leaveMigrationWizard();_homeNavigate(\'suppliers\')' });
  } else if (products.length > 0) {
    checks.push({ ok: true, text: 'همه کالاها قیمت فروش دارند.' });
  }
  if (products.length > 0 && noSupplierCount > 0) {
    checks.push({ ok: false, text: `${fa(noSupplierCount)} کالا هنوز به تأمین‌کننده اصلی وصل نشده است.`, actionLabel: 'اتصال با لیست قیمت', action: '_migOpenSupplierPrices()' });
  }
  if (!accounts.length) {
    checks.push({ ok: false, text: 'هنوز حساب بانکی یا صندوقی ثبت نشده است.', actionLabel: 'ثبت حساب‌ها', action: 'openFinancialAccounts()' });
  } else {
    checks.push({ ok: true, text: `${fa(accounts.length)} حساب مالی فعال با موجودی اولیه ثبت شده است.` });
  }
  checks.push({
    ok: policy.mode !== 'off',
    text: policy.mode === 'off'
      ? 'سپر فروش زیر قیمت جایگزینی خاموش است (توصیه می‌شود روشن باشد).'
      : `سپر فروش زیر قیمت فعال است · بازه اعتبار لیست قیمت: ${fa(policy.validityDays)} روز.`,
    actionLabel: 'سیاست مالی',
    action: 'openFinancePolicySettings()',
  });

  const cur = _curLabel();
  const reportText = [
    `📊 گزارش تراز و آمادگی راه‌اندازی فروشگاه (${META?.appTitle || 'تیم‌پالس'})`,
    `• پیشرفت راه‌اندازی: ${fa(completedSteps)} از ${fa(totalSteps)} مرحله (${fa(progressPct)}٪)`,
    `• کالا و خدمت: ${fa(sum.items)} (موجودی‌پذیر: ${fa(sum.tracked)})`,
    `• مشتری: ${fa(sum.clients)} | تأمین‌کننده: ${fa(sum.suppliers)} | حساب مالی: ${fa(sum.accounts)}`,
    ...(canFinance ? [
      `— تراز اول‌دوره (${cur}) —`,
      `• نقدینگی بانک و صندوق: ${fmt(cashTotal)}`,
      `• ارزش موجودی انبار: ${fmt(inventoryValue)}`,
      `• مطالبات از مشتریان: ${fmt(receivablesTotal)}`,
      `• بدهی به تأمین‌کنندگان: ${fmt(supplierDebtsTotal)}`,
      `• خالص سرمایه عملیاتی اول‌دوره: ${fmt(netOpeningCapital)} ${cur}`,
    ] : []),
    `— کنترل خطاها —`,
    ...checks.map(c => `${c.ok ? '✓' : '⚠️'} ${c.text}`),
  ].join('\n');

  return {
    cashTotal, inventoryValue, receivablesTotal, supplierDebtsTotal, netOpeningCapital,
    unpricedStockCount, noSalePriceCount, noSupplierCount,
    completedSteps, totalSteps, progressPct, estMinutesLeft,
    checks, reportText,
  };
}

function _copyMigrationReconciliationReport() {
  const txt = window._tpLastMigReportText || '';
  if (!txt) return;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(txt).then(() => showToast('گزارش تراز اول‌دوره کپی شد ✓', 'success')).catch(() => showToast('کپی انجام نشد', 'error'));
  }
}

async function openMigrationWizardModal() {
  window._tpMigWizardOpen = true;
  try { if (typeof _tpEnsureExtra === 'function') await _tpEnsureExtra(); } catch (e) { /* offline */ }
  try { if (typeof _ensureDocumentParts === 'function') await _ensureDocumentParts(['package_types', 'stock_moves', 'financial_accounts', 'account_transfers', 'loans']); } catch (e) { /* offline */ }
  try { if (typeof _ensureCompleteBusinessParts === 'function') await _ensureCompleteBusinessParts(['students', 'packages', 'purchases', 'payments', 'expenses', 'staff_payments']); } catch (e) { /* offline */ }
  const done = _migrationSteps();
  const sum = _migrationSummary();
  const canFinance = typeof _canViewFinanceMargin === 'function' ? _canViewFinanceMargin() : !_teamAccessSession();
  const readiness = _migrationReadinessReport(sum, done, canFinance);
  window._tpLastMigReportText = readiness.reportText;
  const optional = [
    _canImportFinance() ? '<button type="button" class="btn btn-ghost btn-sm" onclick="openFinanceImportModal(\'expenses\', true)">📥 درآمد و هزینه‌های گذشته</button>' : '',
    !_teamAccessSession() && sum.tracked ? '<button type="button" class="btn btn-ghost btn-sm" onclick="openSalesHistoryImport()">📅 فروش سال گذشته، برای خرید فصلی</button>' : '',
  ].join('');
  const step = (n, key, title, body) => `<li class="mig-step${done[key] ? ' is-done' : ''}">
      <span class="mig-step-num" aria-hidden="true">${done[key] ? '✓' : fa(n)}</span>
      <div class="mig-step-body"><div class="mig-step-title">${title}${done[key] ? ' <small class="mig-done">انجام شد</small>' : ''}</div>${body}</div>
    </li>`;
  const picker = _migAppPickerHtml();
  const guide = _migGuide(_migApps().guide);
  // تیک «انجام شد» برای نرم‌افزار دوم، فقط ورود خود همان را می‌شمارد.
  if (_migApps().cur === '2') ['catalog', 'parties'].forEach(k => { done[k] = _migSlotUsed('2', k); });
  const canAdd = (_migSlotUsed('1') || _migSlotUsed('2')) && !_migSlotUsed('2') && _migApps().cur !== '2';
  const addMore = key => (done[key] && canAdd ? '<button type="button" class="btn btn-ghost btn-sm" onclick="_migAddSecondApp()">➕ افزودن از یک نرم‌افزار دیگر</button>' : '');
  const progressCard = `<div class="mig-progress-card">
    <div class="mig-progress-top">
      <div><strong>🚀 راه‌اندازی سریع فروشگاه در ۱۰ دقیقه</strong><small>${readiness.completedSteps === readiness.totalSteps ? 'همه مراحل اصلی آماده است — فقط تراز پایین را چک کن!' : `${fa(readiness.completedSteps)} از ${fa(readiness.totalSteps)} مرحله انجام شده · حدود ${fa(readiness.estMinutesLeft)} دقیقه باقی‌مانده`}</small></div>
      <span class="mig-progress-pct">${fa(readiness.progressPct)}٪</span>
    </div>
    <div class="mig-progress-track" aria-hidden="true"><div class="mig-progress-fill" style="inline-size:${readiness.progressPct}%"></div></div>
  </div>`;
  const asOfDate = typeof _todayJalaliStr === 'function' && typeof DateService !== 'undefined' ? DateService.disp(_todayJalaliStr()) : '';
  const reconcileHtml = `<div class="mig-reconcile-box">
    ${canFinance ? `<div class="mig-reconcile-head"><span>⚖️ تراز جاری حساب‌ها${asOfDate ? ` (تا ${escapeHtml(asOfDate)})` : ''} — برای تطبیق با نرم‌افزار قبلی</span><button type="button" class="btn btn-ghost btn-sm" onclick="_copyMigrationReconciliationReport()">📋 کپی گزارش تراز</button></div>
    <div class="mig-reconcile-grid">
      <div><span>نقدینگی بانک و صندوق</span><strong>${fmt(readiness.cashTotal)}</strong></div>
      <div><span>ارزش موجودی انبار</span><strong>${fmt(readiness.inventoryValue)}</strong></div>
      <div><span>مطالبات مشتریان</span><strong style="color:var(--green)">${fmt(readiness.receivablesTotal)}</strong></div>
      <div><span>بدهی به تأمین‌کنندگان</span><strong style="color:var(--red)">${fmt(readiness.supplierDebtsTotal)}</strong></div>
      <div class="is-net"><span>خالص سرمایه عملیاتی اول‌دوره (${escapeHtml(_curLabel())})</span><strong>${fmt(readiness.netOpeningCapital)}</strong></div>
    </div>` : ''}
    <div class="mig-checks-title">کنترل خودکار خطاها و آمادگی</div>
    <ul class="mig-checks-list">
      ${readiness.checks.map(c => `<li class="mig-check-item ${c.ok ? 'is-ok' : 'is-warn'}">
        <span>${c.ok ? '✓' : '⚠️'} ${escapeHtml(c.text)}</span>
        ${!c.ok && c.action ? `<button type="button" class="btn btn-ghost btn-sm" onclick="${c.action}">${escapeHtml(c.actionLabel || 'اصلاح')}</button>` : ''}
      </li>`).join('')}
    </ul>
  </div>`;
  const body = `<div class="mig-wizard">
    ${progressCard}
    <p class="mig-intro">وضعیت امروز کسب‌وکارت را با فایل اکسل یا لیست قیمت تأمین‌کنندگان بیاور. هر ورود پیش‌نمایش دارد و تا ۳ روز، روی همین دستگاه، قابل برگرداندن است. نرم‌افزار قبلی را برای دیدن سابقه نگه دار.</p>
    ${picker}
    ${_migApps().guide ? `<p class="mig-intro">${guide.note}</p>` : ''}
    ${_migrationUndoBannerHtml(true)}
    <ol class="mig-steps">
      ${step(1, 'catalog', '📦 کالاها، قیمت‌ها و موجودی اول دوره', `
        ${guide.catalog}
        <div class="mig-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="openServicesBulkImport({updateMode:true,fromWizard:true})">📥 ورود اکسل کالاها</button>
          ${!_teamAccessSession() ? '<button type="button" class="btn btn-ghost btn-sm" onclick="_migOpenSupplierPrices()">📄 ورود لیست قیمت تأمین‌کننده (PDF / واتساپ)</button>' : ''}
          <button type="button" class="btn btn-ghost btn-sm" onclick="downloadServicesTemplate()">⬇ فایل نمونه استاندارد</button>${addMore('catalog')}
        </div>`)}
      ${step(2, 'parties', '👥 مشتریان، تأمین‌کنندگان و مانده اول دوره', `
        ${guide.parties}
        <div class="mig-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="openPartyImportModal()">📥 ورود اکسل اشخاص</button>
          ${!_teamAccessSession() ? '<button type="button" class="btn btn-ghost btn-sm" onclick="_migOpenAddSupplier()">🏭 افزودن سریع تأمین‌کننده</button>' : ''}
          <button type="button" class="btn btn-ghost btn-sm" onclick="downloadPartyTemplate()">⬇ فایل نمونه اشخاص</button>${addMore('parties')}
        </div>`)}
      ${_canImportFinance() ? step(3, 'cheques', '🧾 چک‌های وصول‌نشده', `
        <p class="mig-text">${guide.cheques}</p>
        <div class="mig-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="openFinanceImportModal('cheques', true)">📥 ورود اکسل چک‌ها</button>
        </div>`) : ''}
      ${step(_canImportFinance() ? 4 : 3, 'accounts', '🏦 موجودی اول دوره بانک‌ها و صندوق', `
        <p class="mig-text">برای هر حساب بانکی، کارت‌خوان یا صندوق، موجودی امروزش را در فیلد «موجودی اولیه» وارد کن.</p>
        <div class="mig-actions"><button type="button" class="btn btn-primary btn-sm" onclick="openFinancialAccounts()">🏦 حساب‌های مالی</button></div>`)}
      ${optional ? `<li class="mig-step is-optional"><span class="mig-step-num" aria-hidden="true">＋</span>
        <div class="mig-step-body"><div class="mig-step-title">سابقه گذشته <small>(اختیاری)</small></div>
          <p class="mig-text">برای نمودارها و پیشنهاد خرید. اگر مانده اشخاص را وارد کرده‌ای، «ریز درآمدها»ی قدیمی را به اسم مشتری وارد نکن، چون دوباره از بدهی‌اش کم می‌شود؛ «خلاصه ماهانه» کافی است.</p>
          <div class="mig-actions">${optional}</div></div></li>` : ''}
      <li class="mig-step is-summary">
        <span class="mig-step-num" aria-hidden="true">${fa(_canImportFinance() ? 5 : 4)}</span>
        <div class="mig-step-body"><div class="mig-step-title">🚀 بررسی نهایی، تراز اول‌دوره و شروع کار</div>
          <div class="mig-summary">
            <div><strong>${fa(sum.items)}</strong><span>کالا و خدمت</span></div>
            <div><strong>${fa(sum.tracked)}</strong><span>کالا با موجودی</span></div>
            ${canFinance ? `<div><strong>${sum.tracked && !sum.priced ? '—' : fmt(sum.value)}</strong><span>${sum.tracked && !sum.priced ? 'ارزش موجودی؛ قیمت خرید ثبت نشده' : `ارزش موجودی (${escapeHtml(_curLabel())})`}</span></div>` : ''}
            <div><strong>${fa(sum.clients)}</strong><span>مشتری</span></div>
            <div><strong>${fa(sum.suppliers)}</strong><span>تأمین‌کننده</span></div>
            ${canFinance && sum.cheques ? `<div><strong>${fa(sum.cheques)}</strong><span>چک باز</span></div>` : ''}
            <div><strong>${fa(sum.accounts)}</strong><span>حساب مالی</span></div>
          </div>
          ${reconcileHtml}
        </div>
      </li>
    </ol>
  </div>`;
  openModal('🚀 انتقال از نرم‌افزار قبلی (راه‌اندازی ۱۰ دقیقه‌ای)', body, [
    { label: 'شروع کار', cls: 'btn-primary', action: '_leaveMigrationWizard();renderPage()' },
    { label: 'بستن', cls: 'btn-ghost', action: '_leaveMigrationWizard()' },
  ], { isWizard: true });
  // برگشت از هر قدم، راهنما را همان‌جا نشان می‌دهد که بود.
  const scroller = document.querySelector('#modal-overlay .modal-body');
  if (scroller) {
    scroller.scrollTop = window._tpMigWizardScroll || 0;
    scroller.addEventListener('scroll', () => { window._tpMigWizardScroll = scroller.scrollTop; }, { passive: true });
  }
}

// ── ورود فروش سال گذشته (جمع ماهانه هر کالا) برای اثر فصل در «خرید با بودجه» ──
// فقط تعداد ماهانه ذخیره می‌شود؛ در فروش، درآمد، موجودی و گزارش‌ها هیچ اثری ندارد.
const SALES_HISTORY_FIELDS = [
  ['date', 'تاریخ فروش'], ['name', 'نام کالا'], ['sku', 'کد کالا'], ['barcode', 'بارکد'], ['qty', 'تعداد / مقدار'], ['kind', 'نوع سند (فروش/برگشت)'],
];
const SALES_HISTORY_MONTHS = 36;
let _salesHistoryRaw = [];
let _salesHistoryHeader = -1;
let _salesHistoryMap = null;
let _salesHistoryResult = null;

function _salesHistoryHeaderMap(row) {
  const cells = (row || []).map(c => String(c == null ? '' : c).replace(/[\u200c\u200d]/g, ' ').replace(/\s+/g, ' ').replace(/ي/g, 'ی').replace(/ك/g, 'ک').trim().toLowerCase());
  const rules = [
    ['date', c => /(تاریخ|date)/.test(c) && !/(سررسید|انقضا|تولید|تحویل|due|expir)/.test(c)],
    ['barcode', c => /(بارکد|barcode|ean|upc)/.test(c)],
    ['sku', c => /(کد|شناسه|sku|code)/.test(c) && !/(گروه|دسته|مشتری|طرف|شخص|خریدار|فاکتور|سند|انبار|ملی|customer|invoice)/.test(c)],
    ['qty', c => /(^تعداد|^مقدار|^qty|quantity)/.test(c) && !/(ردیف|قلم|اقلام|فاکتور|برگشت|موجودی)/.test(c)],
    ['kind', c => /(^نوع|عملیات|^type|kind)/.test(c)],
    ['name', c => (/(کالا|محصول|خدمت|product|item|goods)/.test(c) || /^(نام|عنوان|شرح|name|title)$/.test(c)) && !/(گروه|دسته|قیمت|مبلغ|واحد|group|price|unit)/.test(c)],
  ];
  const map = { date: -1, name: -1, sku: -1, barcode: -1, qty: -1, kind: -1 };
  cells.forEach((c, i) => {
    if (!c) return;
    const hit = rules.find(([key, test]) => map[key] < 0 && test(c));
    if (hit) map[hit[0]] = i;
  });
  return _salesHistoryMapReady(map) ? map : null;
}

function _salesHistoryMapReady(map) {
  return !!map && map.date >= 0 && map.qty >= 0 && (map.name >= 0 || map.sku >= 0 || map.barcode >= 0);
}

// تاریخ شمسی یا میلادی، با سال دو یا چهار رقمی، ۸ رقم پشت هم، یا تاریخ خود اکسل. خروجی: 1404/07/12 یا ''.
function _salesHistoryDate(value) {
  if (typeof value === 'number' && value > 30000 && value < 60000) value = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000 + 43200000);
  let y, m, d;
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) return '';
    // کتابخانه اکسل گاهی چند ثانیه کمتر از نیمه‌شب می‌دهد؛ یک ساعت جلو می‌رود تا روز عوض نشود.
    const local = new Date(value.getTime() + 3600000);
    [y, m, d] = [local.getFullYear(), local.getMonth() + 1, local.getDate()];
  } else {
    const text = _skuKey(String(value ?? '').trim().split(/[\sT]+/)[0]);
    const compact = text.match(/^(1[34]\d{2}|20\d{2})(\d{2})(\d{2})$/);
    const parts = compact || text.match(/^(\d{1,4})[/\-.](\d{1,2})[/\-.](\d{1,4})$/);
    if (!parts) return '';
    [y, m, d] = parts.slice(1).map(Number);
    if (parts[3].length === 4) [y, d] = [d, y];
    else if (parts[1].length <= 2) y += y >= 90 ? 1300 : 1400;
  }
  if (y >= 1900) [y, m, d] = gregorianToJalali(y, m, d);
  if (y < 1300 || y > 1500 || m < 1 || m > 12 || d < 1 || d > (m <= 6 ? 31 : 30)) return '';
  return [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('/');
}

function _salesHistoryFindHeader(matrix) {
  for (let i = 0; i < Math.min(20, matrix.length); i++) {
    if (Array.isArray(matrix[i]) && _salesHistoryHeaderMap(matrix[i])) return i;
  }
  return -1;
}

// matrix: ردیف‌های برگه؛ header: شماره ردیف عنوان‌ها (‎-1 یعنی ندارد).
function _salesHistoryParse(matrix, { map, header = -1, types = [], today = '' } = {}) {
  const out = { products: new Map(), unknown: new Map(), rows: 0, used: 0, badDate: 0, badQty: 0, otherDocs: 0, outOfRange: 0, from: '', to: '' };
  if (!_salesHistoryMapReady(map)) return out;
  const byCode = new Map();
  const byBarcode = new Map();
  const byName = new Map();
  for (const pt of types) {
    if (!pt) continue;
    const code = _skuKey(pt.sku), barcode = _skuKey(pt.barcode);
    if (code) byCode.set(code, pt);
    if (barcode) byBarcode.set(barcode, pt);
    const name = _serviceMergeKey(pt.label);
    if (name && !byName.has(name)) byName.set(name, pt);
  }
  const [ty, tm, td] = String(today).split('/').map(Number);
  const oldest = ty ? [ty - SALES_HISTORY_MONTHS / 12, String(tm).padStart(2, '0'), String(td).padStart(2, '0')].join('/') : '';
  const cell = (row, key) => (map[key] >= 0 ? row[map[key]] : '');
  matrix.slice(header + 1).forEach(row => {
    if (!Array.isArray(row) || !row.some(c => String(c ?? '').trim())) return;
    const name = String(cell(row, 'name') ?? '').replace(/\s+/g, ' ').trim();
    const codes = [_skuKey(cell(row, 'barcode')), _skuKey(cell(row, 'sku'))].filter(Boolean);
    // ردیف «جمع» و زیرعنوان‌ها کالا ندارند
    if (!name && !codes.length) return;
    out.rows++;
    const date = _salesHistoryDate(cell(row, 'date'));
    if (!date) { out.badDate++; return; }
    const kind = String(cell(row, 'kind') ?? '');
    const isReturn = /(برگشت|مرجوع|return)/i.test(kind);
    if (/(خرید|رسید|ورود|purchase|buy)/i.test(kind) && !(isReturn && /فروش/.test(kind))) { out.otherDocs++; return; }
    let qty = _stockParseQty(cell(row, 'qty'));
    if (!Number.isFinite(qty) || !qty) { out.badQty++; return; }
    if (isReturn) qty = -Math.abs(qty);
    if ((today && date > today) || (oldest && date < oldest)) { out.outOfRange++; return; }
    if (!out.from || date < out.from) out.from = date;
    if (!out.to || date > out.to) out.to = date;
    const pt = codes.map(code => byBarcode.get(code) || byCode.get(code)).find(Boolean) || byName.get(_serviceMergeKey(name));
    if (!pt) {
      const label = name || codes[0];
      out.unknown.set(label, (out.unknown.get(label) || 0) + 1);
      return;
    }
    out.used++;
    const id = String(pt.id);
    if (!out.products.has(id)) out.products.set(id, { type_id: pt.id, label: pt.label || '', months: {} });
    const months = out.products.get(id).months;
    const month = date.slice(0, 7);
    months[month] = _stockQty((months[month] || 0) + qty);
  });
  for (const product of out.products.values()) {
    for (const month of Object.keys(product.months)) if (!(product.months[month] > 0)) delete product.months[month];
  }
  return out;
}

// ورود دوباره همان فایل چیزی را دوبرابر نمی‌کند: ماه‌های فایل جایگزین می‌شوند، نه جمع.
// ماه ناقص اول یا آخر فایل، عدد کامل‌تر قبلی را کم نمی‌کند.
function _salesHistoryMerge(existing, parsed, now) {
  const rows = new Map((existing || []).filter(row => row?.id != null).map(row => [String(row.id), row]));
  const edges = [parsed.from.slice(0, 7), parsed.to.slice(0, 7)];
  const changed = [];
  for (const product of parsed.products.values()) {
    const id = 'sh' + product.type_id;
    const old = rows.get(id);
    const months = { ...(old?.months || {}) };
    for (const [month, qty] of Object.entries(product.months)) {
      months[month] = edges.includes(month) ? Math.max(qty, Number(months[month]) || 0) : qty;
    }
    changed.push({ id, type_id: product.type_id, months,
      from: old?.from && old.from < parsed.from ? old.from : parsed.from,
      to: old?.to && old.to > parsed.to ? old.to : parsed.to, updated_at: now });
  }
  changed.forEach(row => rows.set(row.id, row));
  return { rows: [...rows.values()], changed: changed.length };
}

function _salesHistorySummary() {
  const rows = (_db.sales_history || []).filter(row => Object.keys(row?.months || {}).length);
  return { count: rows.length, from: rows.map(r => r.from).filter(Boolean).sort()[0] || '', to: rows.map(r => r.to).filter(Boolean).sort().at(-1) || '' };
}

async function openSalesHistoryImport() {
  if (_teamAccessSession()) { showToast('ورود فروش گذشته فقط با حساب مدیر ممکن است', 'error'); return; }
  let ready = false;
  try { await _ensureDocumentParts(['package_types']); ready = await _ensureSalesHistory(); } catch (e) { /* پیام پایین */ }
  if (!ready) { showToast('داده‌ها کامل نرسیده است. اینترنت را بررسی کن و دوباره بزن.', 'error'); return; }
  _salesHistoryRaw = []; _salesHistoryHeader = -1; _salesHistoryMap = null; _salesHistoryResult = null;
  const now = _salesHistorySummary();
  openModal('📅 ورود فروش سال گذشته', `
    <p class="reorder-intro">با این فایل، «🎯 خرید با بودجه» می‌فهمد هر کالا پارسال در همین روزها چقدر فروش رفته. فقط جمع ماهانه هر کالا نگه داشته می‌شود و در فروش، درآمد، موجودی و گزارش‌ها اثری ندارد.</p>
    <div class="svc-import-steps">
      <div><b>۱.</b> در نرم‌افزار قبلی گزارش <b>ریز فروش کالا</b> را برای یک سال یا بیشتر بگیر و خروجی اکسل بده.</div>
      <div><b>۲.</b> فایل باید برای هر فروش یک ردیف با <b>تاریخ، نام یا کد کالا و تعداد</b> داشته باشد. ستون‌های دیگر نادیده گرفته می‌شوند.</div>
      <div><b>۳.</b> کالاها باید از قبل در «کالا و خدمات» باشند تا شناخته شوند.</div>
    </div>
    ${now.count ? `<div class="sup-undo-banner"><span>الان فروش ${fa(now.count)} کالا از ${fa(now.from)} تا ${fa(now.to)} ثبت است. ورود تازه، همان ماه‌ها را جایگزین می‌کند.</span>
      <button type="button" class="btn btn-ghost btn-sm" onclick="clearSalesHistory()">🗑 پاک کردن</button></div>` : ''}
    <div class="mig-actions" style="margin:10px 0">
      <button type="button" class="btn btn-ghost btn-sm" onclick="downloadSalesHistoryTemplate()">⬇ فایل نمونه</button>
      <label class="btn btn-primary btn-sm" style="cursor:pointer">📄 انتخاب فایل اکسل یا CSV
        <input type="file" accept=".xlsx,.xls,.csv,.ods" style="display:none" onchange="importSalesHistoryFile(this)">
      </label>
    </div>
    <div id="sales-history-preview" role="status"></div>
  `, [
    { label: 'ذخیره', cls: 'btn-primary', action: 'applySalesHistoryImport()' },
    { label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

async function downloadSalesHistoryTemplate() {
  try {
    const X = await loadXlsxLibrary();
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([
      ['تاریخ', 'کد کالا', 'نام کالا', 'تعداد', 'نوع'],
      ['1404/07/12', 'A-101', 'شامپو تقویتی', 3, 'فروش'],
      ['1404/07/15', 'A-101', 'شامپو تقویتی', 1, 'برگشت از فروش'],
    ]), 'ریز فروش');
    X.writeFile(wb, 'نمونه-فروش-سال-گذشته.xlsx');
  } catch (e) { showToast('ساخت فایل نمونه ممکن نشد', 'error'); }
}

async function importSalesHistoryFile(input) {
  const file = input?.files?.[0];
  if (!file) return;
  const box = document.getElementById('sales-history-preview');
  if (file.size > 25 * 1024 * 1024) { showToast('فایل بزرگ‌تر از ۲۵ مگابایت است؛ گزارش را در چند بازه بگیر', 'error'); input.value = ''; return; }
  if (box) box.innerHTML = '<p class="reorder-intro">در حال خواندن فایل…</p>';
  try {
    const X = await loadXlsxLibrary();
    const wb = /\.csv$/i.test(file.name)
      ? X.read(await file.text(), { type: 'string', raw: true })
      : X.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    const sheets = wb.SheetNames.map(name => X.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: false }));
    _salesHistoryRaw = sheets.find(rows => _salesHistoryFindHeader(rows) >= 0) || sheets.sort((a, b) => b.length - a.length)[0] || [];
    _salesHistoryHeader = _salesHistoryFindHeader(_salesHistoryRaw);
    _salesHistoryMap = _salesHistoryHeader >= 0 ? _salesHistoryHeaderMap(_salesHistoryRaw[_salesHistoryHeader]) : null;
    _refreshSalesHistoryPreview();
  } catch (e) {
    if (box) box.innerHTML = '';
    showToast('خواندن فایل ممکن نشد؛ فرمت xlsx یا csv باشد', 'error');
  } finally { input.value = ''; }
}

function _salesHistorySetMap(col, field) {
  _salesHistoryMap = _importMapSet(_salesHistoryMap || { date: -1, name: -1, sku: -1, barcode: -1, qty: -1, kind: -1 }, col, field);
  _refreshSalesHistoryPreview();
}

function _refreshSalesHistoryPreview() {
  const box = document.getElementById('sales-history-preview');
  if (!box) return;
  if (!_salesHistoryRaw.length) { box.innerHTML = '<div class="empty">فایل خالی است</div>'; return; }
  const r = _salesHistoryResult = _salesHistoryParse(_salesHistoryRaw, {
    map: _salesHistoryMap, header: _salesHistoryHeader, types: _db.package_types || [], today: _formatJalali(..._todayJalali()),
  });
  const detected = _salesHistoryHeader >= 0;
  const mapping = _importMappingHtml(_importColumnHeaders(_salesHistoryRaw.slice(Math.max(0, _salesHistoryHeader)), detected), _salesHistoryMap || {}, SALES_HISTORY_FIELDS, '_salesHistorySetMap');
  if (!_salesHistoryMapReady(_salesHistoryMap)) {
    box.innerHTML = `${mapping}<div class="empty">ستون تاریخ، تعداد و نام یا کد کالا را مشخص کن.</div>`;
    return;
  }
  const dropped = [[r.badDate, 'تاریخ خوانده نشد'], [r.badQty, 'تعداد ندارد'], [r.otherDocs, 'سند خرید بود'], [r.outOfRange, `آینده یا قدیمی‌تر از ${fa(SALES_HISTORY_MONTHS / 12)} سال`]].filter(([n]) => n);
  const unknown = [...r.unknown].sort((a, b) => b[1] - a[1]);
  const top = [...r.products.values()].map(p => ({ ...p, total: _stockQty(Object.values(p.months).reduce((a, b) => a + b, 0)) })).sort((a, b) => b.total - a.total);
  box.innerHTML = `${mapping}
    <div class="pi-totals">
      <div><span>کالای شناخته‌شده</span><strong>${fa(top.length)}</strong><small>${fa(r.used)} ردیف از ${fa(r.rows)}</small></div>
      <div><span>بازه فایل</span><strong>${r.from ? fa(r.from) : '—'}</strong><small>${r.to ? `تا ${fa(r.to)}` : ''}</small></div>
      <div><span>کالای ناشناس</span><strong>${fa(unknown.length)}</strong><small>وارد نمی‌شود</small></div>
    </div>
    ${dropped.length ? `<p class="reorder-intro">⚠️ وارد نمی‌شود: ${dropped.map(([n, text]) => `${fa(n)} ردیف (${text})`).join('، ')}</p>` : ''}
    ${top.length ? `<details class="budget-buy-skip" open><summary>پرفروش‌ها در فایل؛ یک نگاه کن که درست خوانده شده باشد</summary>${top.slice(0, 8).map(p =>
      `<div class="budget-buy-skip-row"><span>${escapeHtml(p.label)}</span><small>${fa(p.total)} در ${fa(Object.keys(p.months).length)} ماه</small></div>`).join('')}</details>` : ''}
    ${unknown.length ? `<details class="budget-buy-skip"><summary>کالاهایی که در «کالا و خدمات» پیدا نشد (${fa(unknown.length)})</summary>${unknown.slice(0, 50).map(([label, n]) =>
      `<div class="budget-buy-skip-row"><span>${escapeHtml(label)}</span><small>${fa(n)} ردیف</small></div>`).join('')}${unknown.length > 50 ? `<p class="reorder-intro">و ${fa(unknown.length - 50)} کالای دیگر</p>` : ''}</details>` : ''}`;
}

async function applySalesHistoryImport() {
  if (_teamAccessSession()) return;
  const parsed = _salesHistoryResult;
  if (!parsed?.products.size) { showToast(_salesHistoryRaw.length ? 'هیچ کالایی از فایل شناخته نشد' : 'اول فایل را انتخاب کن', 'error'); return; }
  const { rows, changed } = _salesHistoryMerge(_db.sales_history, parsed, new Date().toISOString());
  _db.sales_history = rows;
  _salesHistoryResult = null;
  _save(true, { urgent: true });
  const wizard = window._tpMigWizardOpen;
  closeModal();
  showToast(`فروش گذشته ${fa(changed)} کالا ثبت شد ✓`, 'success');
  if (wizard) return openMigrationWizardModal();
}

async function clearSalesHistory() {
  if (_teamAccessSession()) return;
  if (!await tpConfirm('فروش‌های واردشده سال گذشته پاک شود؟ فروش‌ها و موجودی خود تیم‌پالس دست نمی‌خورد.')) return;
  // ردیف خالی می‌ماند (نه حذف) تا دستگاهی که نسخه قبلی را دارد، آن را برنگرداند.
  const now = new Date().toISOString();
  _db.sales_history = (_db.sales_history || []).map(row => ({ id: row.id, type_id: row.type_id, months: {}, from: '', to: '', updated_at: now }));
  _save(true, { urgent: true });
  const wizard = window._tpMigWizardOpen;
  closeModal();
  showToast('فروش‌های واردشده پاک شد', 'success');
  if (wizard) return openMigrationWizardModal();
}

// ── ورود اکسل اشخاص با مانده اول دوره ────────────────────────────────
const PARTY_IMPORT_FIELDS = [
  ['name', 'نام / طرف حساب'], ['lname', 'نام خانوادگی'], ['phone', 'موبایل / تلفن'], ['role', 'نقش (مشتری/تأمین‌کننده)'],
  ['debit', 'مانده بدهکار'], ['credit', 'مانده بستانکار'], ['balance', 'مانده (با علامت)'], ['side', 'تشخیص (بد/بس)'],
];
let _partyImportRaw = [];
let _partyImportMap = null;
let _partyImportRows = [];
let _partyImportFile = null;

function openPartyImportModal() {
  _partyImportRaw = []; _partyImportMap = null; _partyImportRows = []; _partyImportFile = null;
  _importListReset('party');
  const today = _formatJalali(..._todayJalali());
  openModal('👥 ورود اکسل مشتریان و تأمین‌کنندگان', `
    <div class="svc-import-steps">
      <div><b>۱.</b> فایل اکسل اشخاص (خروجی نرم‌افزار قبلی) را انتخاب کن یا ردیف‌ها را بچسبان. فایل بدهکاران و بستانکاران را می‌توانی با هم انتخاب کنی.</div>
      <div><b>۲.</b> ستون‌ها را بررسی کن؛ «بدهکار» یعنی او به ما بدهکار است، «بستانکار» یعنی ما به او بدهکاریم.</div>
      <div><b>۳.</b> جمع بدهکاران و بستانکاران را با نرم‌افزار قبلی مقایسه کن و «ثبت» را بزن.</div>
    </div>
    <div class="mig-actions" style="margin:10px 0">
      <button type="button" class="btn btn-ghost btn-sm" onclick="downloadPartyTemplate()">⬇ فایل نمونه</button>
      <label class="btn btn-primary btn-sm" style="cursor:pointer">📄 انتخاب فایل اکسل یا CSV
        <input type="file" multiple accept=".xlsx,.xls,.csv,.ods" style="display:none" onchange="importPartyFile(this)">
      </label>
    </div>
    <textarea class="form-input" id="party-import-paste" rows="3" placeholder="یا اینجا بچسبان (از اکسل کپی کن)؛ هر خط یک شخص: نام	موبایل	بدهکار	بستانکار" style="width:100%;resize:vertical;font-size:13px"></textarea>
    <div class="party-import-opts">
      <button type="button" class="btn btn-ghost btn-sm" onclick="previewPartyPaste()">بررسی متن چسبانده‌شده</button>
      <label>اگر نقش در فایل نبود
        <select class="form-select" id="party-import-role" onchange="_partyImportRefresh()">
          <option value="">خودت تشخیص بده</option><option value="client">همه مشتری</option><option value="supplier">همه تأمین‌کننده</option><option value="both">همه هر دو (مشتری و تأمین‌کننده)</option><option value="staff">همه پرسنل</option>
        </select></label>
      <div class="party-import-date">${calendarDateFieldHtml('party-import-date', today, 'تاریخ مانده اول دوره')}</div>
    </div>
    <div id="party-import-preview" style="margin-top:10px"></div>
  `, [
    { label: 'ثبت اشخاص و مانده‌ها', cls: 'btn-primary', action: 'applyPartyImport()' },
    { label: window._tpMigWizardOpen ? 'بازگشت به راهنما' : 'بستن', cls: 'btn-ghost', action: window._tpMigWizardOpen ? 'openMigrationWizardModal()' : 'closeModal()' },
  ]);
}

async function _partyImportLoad(sheets, source, only = null) {
  try { if (typeof _ensureCompleteBusinessParts === 'function') await _ensureCompleteBusinessParts(['students']); } catch (e) { /* offline */ }
  const table = _importPickTable(sheets, _partyImportHeaderMap, only);
  _partyImportRaw = table.rows;
  _partyImportMap = null;
  _partyImportFile = { sheets, sheet: table.index, skipped: table.skipped, footers: table.footers, money: table.hint || _importLastMoney(), source: source || _partyImportFile?.source || '' };
  _importListReset('party');
  const box = document.getElementById('party-import-preview');
  if (box && source) box.dataset.source = source;
  _partyImportRefresh();
}

function _partyImportSetMoney(value) {
  if (!_partyImportFile) return;
  _partyImportFile.money = value;
  if (window._tpMigWizardOpen) window._tpMigMoney = value; // انتخاب دوباره فایل، واحد انتخاب‌شده را عوض نکند
  _partyImportRefresh();
}

function _partyImportSetSheet(index) {
  if (_partyImportFile) return _partyImportLoad(_partyImportFile.sheets, '', Number(index));
}

function _partyImportFileOptionsHtml() {
  const row = _partyImportRows.find(r => r.debit > 0 || r.credit > 0);
  return _importFileOptionsHtml(_partyImportFile, 'party', row && { name: [row.name, row.lname].filter(Boolean).join(' ') || '—', value: row.debit || row.credit });
}

// معنی عدد منفی: خروجی خود تیم‌پالس آن را در عنوان ستون نوشته؛ در بقیه فایل‌ها کاربر می‌گوید.
function _partyImportNegative() {
  if (_partyImportFile?.negative) return _partyImportFile.negative;
  return (_partyImportRaw[0] || []).some(c => /مثبت ?= ?بدهکار/.test(_importCellText(c))) ? 'credit' : '';
}
const _partyImportNeedsSign = () => !_partyImportNegative() && _partyImportRows.some(r => r.signed);
function _partyImportSetNegative(value) {
  if (!_partyImportFile) return;
  _partyImportFile.negative = value;
  _partyImportRefresh();
}
function _partyImportSignHtml() {
  const rows = _partyImportRows.filter(r => r.signed);
  if (!rows.length) return '';
  const value = _partyImportNegative();
  const chip = (key, label) => `<button type="button" class="chip${value === key ? ' active' : ''}" aria-pressed="${value === key}" onclick="_partyImportSetNegative('${key}')">${label}</button>`;
  const top = rows.reduce((a, b) => (b.debit + b.credit > a.debit + a.credit ? b : a));
  const name = escapeHtml([top.name, top.lname].filter(Boolean).join(' ') || '—');
  return `<div class="import-file-opts"><div class="import-money import-sign${value ? '' : ' is-missing'}" role="group" aria-label="معنی عدد منفی">
      <b>در این فایل، عدد منفی یعنی چه؟</b>
      ${chip('debit', 'به ما بدهکار است')}${chip('credit', 'از ما طلبکار است')}
      <small>${value ? `مثلاً «${name}» ${value === 'debit' ? 'به ما بدهکار' : 'از ما طلبکار'} ثبت می‌شود. درست است؟`
        : `مانده ${fa(rows.length)} نفر منفی است؛ مثلاً «${name}». از فروشگاه بپرس او بدهکار است یا طلبکار. تا انتخاب نکنی، ثبت نمی‌شود.`}</small></div></div>`;
}

function _partyImportRefresh() {
  const defaultRole = document.getElementById('party-import-role')?.value || '';
  const partyDiv = typeof _rialTomanDivisor === 'function' ? _rialTomanDivisor(_partyImportFile?.money) : (_partyImportFile?.money === 'rial' && _mainCurrency() === 'تومان' ? 10 : 1);
  _partyImportRows = _partyImportMergeDups(_partyImportFromRows(_partyImportRaw, { map: _partyImportMap || undefined, defaultRole, guess: true, existing: _db.students || [],
    source: _partyImportFile?.source, unit: partyDiv, negative: _partyImportNegative(),
    second: _importSource('party') ? { apart: _importList.party.apart, slot: _importSource('party') } : null }));
  _importApplyPicked('party');
  renderPartyImportPreview();
}

function _partyImportSetMap(col, field) {
  const first = _partyImportRaw.find(r => Array.isArray(r) && r.some(c => String(c ?? '').trim())) || [];
  const base = _partyImportMap || _partyImportHeaderMap(first) || { name: 0, lname: -1, phone: 1, role: -1, debit: 2, credit: 3, balance: -1 };
  _partyImportMap = _importMapSet(base, col, field);
  _partyImportRefresh();
}

async function importPartyFile(input) {
  if (!input?.files?.length) return;
  try {
    const read = await _importReadFiles(input.files, _partyImportHeaderMap);
    await _partyImportLoad(read.sheets, read.source);
  } catch (e) {
    showToast(e?.importText || 'خواندن فایل ممکن نشد؛ فرمت xlsx یا csv باشد', 'error');
  } finally { input.value = ''; }
}

async function previewPartyPaste() {
  const text = document.getElementById('party-import-paste')?.value || '';
  if (!text.trim()) { showToast('متنی چسبانده نشده', 'error'); return; }
  await _partyImportLoad([{ name: '', rows: text.split(/\r?\n/).map(line => line.includes('\t') ? line.split('\t') : line.split(/[,،;؛]/)) }], 'متن چسبانده‌شده');
}

// مانده‌ای که هر نفر از ورودهای قبلی دارد (مثبت = به ما بدهکار).
function _partyPriorBalances(slot) {
  const out = new Map();
  const add = (id, n) => { if (id != null && n) out.set(String(id), (out.get(String(id)) || 0) + n); };
  const own = r => r?.opening_balance && !r.opening_cheques && _importSourceOf(r.import_batch) !== slot;
  (_db.packages || []).filter(own).forEach(p => add(p.student_id, Number(p.initial_cost || 0)));
  (_db.wallet_tx || []).filter(own).forEach(t => add(t.student_id, -Number(t.delta || 0)));
  (_db.purchases || []).filter(own).forEach(p => add(p.supplier_id, -Number(p.total_amount || 0)));
  return out;
}

function renderPartyImportPreview() {
  const box = document.getElementById('party-import-preview');
  if (!box) return;
  const rows = _partyImportRows;
  if (!rows.length) { box.innerHTML = '<div class="empty" style="padding:12px">ردیفی پیدا نشد</div>'; return; }
  const first = _partyImportRaw.find(r => Array.isArray(r) && r.some(c => String(c ?? '').trim())) || [];
  const detected = _partyImportHeaderMap(first);
  const map = _partyImportMap || detected || { name: 0, lname: -1, phone: 1, role: -1, debit: 2, credit: 3, balance: -1 };
  const t = _partyImportTotals(rows);
  const statusTag = r => r.status === 'new' ? '<span class="tag svc-imp-new">جدید</span>'
    : r.status === 'exists' ? '<span class="tag svc-imp-upd" title="شخص ساخته نمی‌شود؛ فقط مانده اول دوره (اگر قبلاً ثبت نشده)">موجود</span>'
      : r.status === 'dup' ? `<span class="tag svc-imp-skip">${r.mergedInto ? `با ردیف ${fa(r.mergedInto)} جمع شد` : 'تکراری در فایل'}</span>` : '<span class="tag svc-imp-bad">بدون نام</span>';
  const prior = _importSource('party') ? _partyPriorBalances(_importSource('party')) : new Map();
  const side = n => (n ? `${fmt(Math.abs(n))} ${n > 0 ? 'بدهکار' : 'بستانکار'}` : 'بدون مانده');
  box.innerHTML = `${_importSourceHtml('party')}${_partyImportFileOptionsHtml()}${_partyImportSignHtml()}${_importMappingHtml(_importColumnHeaders(_partyImportRaw, detected), map, PARTY_IMPORT_FIELDS, '_partyImportSetMap')}
    <div class="pi-totals">
      <div><span>اشخاص</span><strong>${fa(t.count)}</strong><small id="party-import-people">${_partyImportPeopleText(t)}</small><small>${fa(t.newCount)} جدید · ${fa(t.existing)} موجود${t.skipped ? ` · ${fa(t.skipped)} رد` : ''}</small></div>
      <div class="is-debit"><span>جمع بدهکاران</span><strong>${fmt(t.debit)}</strong><small>${fa(t.debtors)} نفر به ما بدهکارند</small></div>
      <div class="is-credit"><span>جمع بستانکاران</span><strong>${fmt(t.credit)}</strong><small>${fa(t.creditors)} نفر طلبکارند</small></div>
      <div><span>خالص</span><strong>${fmt(Math.abs(t.net))}</strong><small>${t.net >= 0 ? 'به نفع ما' : 'به نفع اشخاص'} · ${escapeHtml(_curLabel())}</small></div>
    </div>
    ${_importFooterCheck(_partyImportFile, map.balance, rows.reduce((n, r) => (r.status === 'new' || r.status === 'exists' ? n + r.debit - r.credit : n), 0) * (_partyImportNegative() === 'debit' ? -1 : 1), typeof _rialTomanDivisor === 'function' ? _rialTomanDivisor(_partyImportFile?.money) : (_partyImportFile?.money === 'rial' && _mainCurrency() === 'تومان' ? 10 : 1))}
    ${t.unread ? `<div class="svc-imp-warn-banner">⚠️ <strong>مبلغ ${fa(t.unread)} ردیف</strong> خوانده نشد و مانده‌شان ثبت نمی‌شود. عدد را در فایل درست کن یا ستون دیگری انتخاب کن.</div>` : ''}
    ${_importListHtml('party')}`;
  _importList.party.head = '<tr><th class="import-sel-col"><input type="checkbox" class="import-sel-all" aria-label="انتخاب همه ردیف‌های این صفحه" onchange="_importToggleSelectAll(\'party\',this.checked)"></th><th>ردیف</th><th>نام</th><th>نقش</th><th>موبایل</th><th>بدهکار</th><th>بستانکار</th><th>وضعیت</th></tr>';
  _importList.party.rowHtml = r => {
    const canSel = _importCanType('party', r);
    const isSel = canSel && _importList.party.selected?.has(r.row);
    return `<tr class="${r.status === 'new' || r.status === 'exists' ? (isSel ? 'is-selected' : '') : 'rpi-row-off'}">
        <td class="import-sel-col">${canSel ? `<input type="checkbox" class="import-sel-row" aria-label="انتخاب ${escapeHtml(r.name || '')}"${isSel ? ' checked' : ''} onclick="_importToggleSelect('party',${r.row},this.checked,event.shiftKey)">` : ''}</td>
        <td style="color:var(--text3)">${fa(r.row)}</td>
        <td>${escapeHtml([r.name, r.lname].filter(Boolean).join(' ') || '—')}${_importLinkHtml('party', r, r.apart ? 'شخص جدا ساخته می‌شود' : `قبلی: ${side(prior.get(String(r.existingId)) || 0)} ← جمع: <b>${side((prior.get(String(r.existingId)) || 0) + r.debit - r.credit)}</b>`)}</td>
        <td>${_importTypeCellHtml('party', r)}</td>
        <td dir="ltr">${escapeHtml(r.phone || '—')}</td>
        <td>${r.debit ? fmt(r.debit) : '—'}</td>
        <td>${r.credit ? fmt(r.credit) : '—'}</td>
        <td>${statusTag(r)}${r.amountWarn ? ' <span class="tag svc-imp-bad">مبلغ نامعتبر</span>' : ''}</td>
      </tr>`;
  };
  _importRenderList('party');
}

function _partyImportPeopleText(t) {
  const parts = [`${fa(t.clients)} مشتری`, `${fa(t.suppliers)} تأمین‌کننده`];
  if (t.both) parts.push(`${fa(t.both)} هر دو`);
  if (t.staff) parts.push(`${fa(t.staff)} پرسنل`);
  if (t.unknown) parts.push(`${fa(t.unknown)} نامشخص`);
  return parts.join(' · ');
}

// همه اشخاص و مانده‌ها یکجا ساخته می‌شوند؛ ذخیره و صف سرور فقط یک بار (نه برای هر نفر).
function _partyImportCommit(rows, { date, note, batchId, currency, enqueue }) {
  const now = new Date().toISOString();
  const people = new Map((_db.students || []).map(s => [String(s.id), s]));
  const source = _importSourceOf(batchId);
  const own = r => r?.opening_balance && !r.opening_cheques && _importSourceOf(r.import_batch) === source;
  const has = {
    client_debit: new Set((_db.packages || []).filter(own).map(p => String(p.student_id))),
    client_credit: new Set((_db.wallet_tx || []).filter(own).map(t => String(t.student_id))),
    supplier: new Set((_db.purchases || []).filter(own).map(p => String(p.supplier_id))),
  };
  const ids = {};
  const next = c => (ids[c] ||= _idAllocator(c))();
  const out = { students: [], staff: [], packages: [], purchases: [], wallet_tx: [] };
  const changed = new Set();
  const existingStaff = Array.isArray(_db.staff) ? _db.staff : (_db.staff = []);
  const staffKey = (n, l) => _importCleanName([n, l].filter(Boolean).join(' ')).toLowerCase();
  const staffByName = new Set(existingStaff.map(st => staffKey(st?.name, st?.lname)).filter(Boolean));
  const staffByPhone = new Set(existingStaff.map(st => _tpPhoneCanonical(st?.phone)).filter(Boolean));
  let people_added = 0, staff_added = 0, skipped = 0;
  for (const r of rows) {
    if (r.role === 'staff') {
      const ph = _tpPhoneCanonical(r.phone);
      const nk = staffKey(r.name, r.lname);
      if ((ph && staffByPhone.has(ph)) || (nk && staffByName.has(nk))) { skipped++; continue; }
      const balNote = r.debit > 0 ? `مانده اول دوره: ${fmt(r.debit)} ${currency} بدهکار`
        : r.credit > 0 ? `مانده اول دوره: ${fmt(r.credit)} ${currency} بستانکار` : '';
      const stRow = {
        id: next('staff'),
        name: r.name,
        lname: r.lname || '',
        phone: ph || '',
        email: '',
        card_number: '',
        person_type: 'personnel',
        work_mode: 'onsite',
        role_id: null,
        roles: [],
        salary: 0,
        start_date: date,
        payment_timing: 'end',
        note: [note, balNote].filter(Boolean).join(' · '),
        import_batch: batchId,
        created_at: now,
        updated_at: now,
      };
      existingStaff.push(stRow);
      out.staff.push(stRow);
      if (ph) staffByPhone.add(ph);
      if (nk) staffByName.add(nk);
      staff_added++;
      people_added++;
      continue;
    }
    const supplier = r.role !== 'client', client = r.role !== 'supplier';
    let s = r.existingId == null ? null : people.get(String(r.existingId));
    if (!s) {
      if (r.status !== 'new') continue;
      s = { ..._newStudentRow({ name: r.name, lname: r.lname, phone: r.phone, is_supplier: supplier, is_client: client,
        ...(r.role === 'supplier' ? { relationship_status: '' } : {}) }, next('students'), now), import_batch: batchId };
      _db.students.push(s);
      out.students.push(s);
      people_added++;
    } else {
      const roles = _partyRoles(s);
      if ((supplier && !roles.is_supplier) || (client && !roles.is_client)) {
        s.is_supplier = roles.is_supplier || supplier;
        s.is_client = roles.is_client || client;
        s.updated_at = now;
        changed.add(s);
      }
    }
    const key = String(s.id);
    const asSupplier = r.role === 'supplier' || (r.role === 'both' && r.credit > 0);
    const kind = !r.debit && !r.credit ? '' : asSupplier ? 'supplier' : r.debit > 0 ? 'client_debit' : 'client_credit';
    if (!kind) continue;
    if (has[kind].has(key)) { skipped++; continue; }
    has[kind].add(key);
    const mark = { opening_balance: true, import_batch: batchId, created_at: now, updated_at: now };
    if (kind === 'client_debit') {
      out.packages.push({ id: next('packages'), student_id: s.id, type_id: null, staff_id: null, total_amount: 0, initial_cost: r.debit,
        quantity: 1, unit_price: 0, currency, repeat_months: 0, start_date: date, payment_due_date: '', note, public_note: '', type_label: 'مانده اول دوره', opening_balance: true, ...mark });
    } else if (kind === 'client_credit') {
      s.wallet = (Number(s.wallet) || 0) + r.credit;
      s.updated_at = now;
      if (r.status === 'exists') changed.add(s);
      out.wallet_tx.push({ id: next('wallet_tx'), student_id: s.id, delta: r.credit, date_jalali: date, note, ...mark });
    } else {
      // بستانکار = ما به تأمین‌کننده بدهکاریم (+)، بدهکار = او به ما بدهکار است (−).
      out.purchases.push({ id: next('purchases'), supplier_id: s.id, date_jalali: date, items: [], total_amount: r.credit > 0 ? r.credit : -r.debit,
        currency, due_date: '', invoice_no: '', note, status: 'registered', ...mark });
    }
  }
  for (const c of ['packages', 'purchases', 'wallet_tx']) if (out[c].length) _db[c] = (_db[c] || []).concat(out[c]);
  enqueue('students', [...out.students, ...changed]);
  if (out.staff.length) enqueue('staff', out.staff);
  for (const c of ['packages', 'purchases', 'wallet_tx']) enqueue(c, out[c]);
  return { people: people_added, staff: staff_added, openings: out.packages.length + out.purchases.length + out.wallet_tx.length, skipped,
    remind: rows.filter(r => r.role !== 'staff' && r.existingId != null && (r.debit || r.credit)).map(r => r.existingId) };
}

async function applyPartyImport() {
  if (window._partyImportSaving) return;
  const rows = _partyImportRows.filter(r => (r.status === 'new' || r.status === 'exists') && r.role !== 'skip');
  if (!rows.length) { showToast('ردیفی برای ثبت نیست', 'error'); return; }
  const t = _partyImportTotals(rows);
  if ((typeof _isIranianCurrency === 'function' ? _isIranianCurrency() : _mainCurrency() === 'تومان') && !_partyImportFile?.money && (t.debit || t.credit)) {
    showToast('اول مشخص کن مبلغ‌های فایل ریال است یا تومان', 'error');
    document.querySelector('#party-import-preview .import-money')?.scrollIntoView({ block: 'center' });
    return;
  }
  if (_partyImportNeedsSign()) {
    showToast('اول مشخص کن عدد منفی در این فایل یعنی بدهکار یا طلبکار', 'error');
    document.querySelector('#party-import-preview .import-sign')?.scrollIntoView({ block: 'center' });
    return;
  }
  if (_importNeedsSource('party')) return;
  if (_importBlockedByUnknown('party')) return;
  if ((t.debit || t.credit) && window._financeLockStops?.('packages', null, { start_date: readCalendarDateField('party-import-date') || _formatJalali(..._todayJalali()) })) return;
  if (!await tpConfirm(`${t.unread ? `⚠️ مانده ${fa(t.unread)} نفر خوانده نشد و ثبت نمی‌شود. ` : ''}${fa(t.newCount)} شخص جدید (${_partyImportPeopleText(t)}) ثبت شود و مانده اول دوره (بدهکار ${fmt(t.debit)} · بستانکار ${fmt(t.credit)} ${_curLabel()}) وارد شود؟`)) return;
  window._partyImportSaving = true;
  if (_partyImportFile?.money) window._tpMigMoney = _partyImportFile.money;
  const at = Date.now();
  const second = _importSource('party') === '2';
  const batchId = (second ? 'pimp2-' : 'pimp') + at.toString(36);
  const date = (typeof readCalendarDateField === 'function' && readCalendarDateField('party-import-date')) || _formatJalali(..._todayJalali());
  try {
    await _importProgress(`در حال ثبت ${fa(rows.length)} شخص…`);
    try { if (typeof _ensureCompleteBusinessParts === 'function') await _ensureCompleteBusinessParts(['students', 'packages', 'purchases', 'wallet_tx']); } catch (e) { /* offline */ }
    const done = _partyImportCommit(rows, { date, note: second ? 'مانده اول دوره (نرم‌افزار دوم، ورود از اکسل)' : 'مانده اول دوره (ورود از اکسل)', batchId, currency: _mainCurrency(), enqueue: _enqueueDurableBusinessDeltas });
    _invalidateStudentRelIndex();
    if (typeof _reconcileStudentPaymentReminders === 'function') done.remind.forEach(id => _reconcileStudentPaymentReminders(id));
    _setMigrationUndo({ id: batchId, kind: 'parties', at, people: done.people, openings: done.openings });
    _save(true, { urgent: true });
    const sent = await _importPushToServer();
    allStudents = await window.api.students.getAll();
    _importProgress('');
    _importDoneToast(`${fa(done.people)} شخص و ${fa(done.openings)} مانده اول دوره ثبت شد${done.skipped ? ` · ${fa(done.skipped)} مانده تکراری رد شد` : ''}`, sent);
    if (window._tpMigSource === '1') window._tpMigSource = '';
    if (window._tpMigWizardOpen) return openMigrationWizardModal();
    closeModal();
    if (typeof renderPage === 'function') await renderPage();
  } finally {
    _importProgress('');
    window._partyImportSaving = false;
  }
}

async function downloadPartyTemplate() {
  try {
    const X = await loadXlsxLibrary();
    const wb = X.utils.book_new();
    const sheet = X.utils.aoa_to_sheet([
      ['نام', 'نام خانوادگی', 'موبایل', 'نقش', 'مانده بدهکار', 'مانده بستانکار'],
      ['علی', 'رضایی', '09120000000', 'مشتری', 2500000, ''],
      ['پخش', 'نوین', '02100000000', 'تأمین‌کننده', '', 18000000],
    ]);
    sheet['!cols'] = [{ wch: 18 }, { wch: 18 }, { wch: 16 }, { wch: 14 }, { wch: 16 }, { wch: 16 }];
    X.utils.book_append_sheet(wb, sheet, 'اشخاص');
    const help = X.utils.aoa_to_sheet([
      ['راهنما'],
      ['نقش: «مشتری» یا «تأمین‌کننده». خالی = نقش پیش‌فرضی که در فرم انتخاب می‌کنی.'],
      ['مانده بدهکار: مبلغی که شخص به شما بدهکار است. مانده بستانکار: مبلغی که شما به او بدهکارید.'],
      ['مبلغ‌ها به ' + _curLabel() + ' و بدون واحد. شخص تکراری (هم‌شماره یا هم‌نام) دوباره ساخته نمی‌شود.'],
    ]);
    help['!cols'] = [{ wch: 80 }];
    X.utils.book_append_sheet(wb, help, 'راهنما');
    X.writeFile(wb, 'نمونه-اشخاص-و-مانده-اول-دوره.xlsx');
  } catch (e) {
    showToast(e?.message || 'ساخت فایل نمونه ممکن نشد', 'error');
  }
}

// اتاق فرمان مدیر
function _managerDeckSales(ref, previousStart, currentStart, currency) {
  const main = row => (row.currency || currency) === currency;
  const types = new Map((_db.package_types || []).map(pt => [String(pt.id), pt]));
  const month = () => ({ sales: 0, cost: 0, priced: 0, missing: 0, services: 0, pricedSales: 0, goods: 0 });
  const current = month(), previous = month();
  const invoicePackages = new Set((_db.invoices || []).flatMap(inv => (inv.package_ids || []).map(String)));
  const period = date => {
    const key = _jalaliKey(date);
    return key < previousStart || key > ref ? null : key < currentStart ? previous : current;
  };
  const book = _costBook(); // بهای روز هر فروش، مثل بقیه گزارش‌ها
  function add(row, item, net, quantity, source = item) {
    const id = String(item.type_id);
    const type = types.get(id);
    const price = book.saleCost({ ...source, type_id: item.type_id })?.price;
    if (price > 0) {
      row.priced++;
      row.cost += quantity * price;
      row.goods += net;
      row.pricedSales += net;
    } else if ((type?.item_kind || item.item_kind) === 'service') {
      row.services++;
      row.pricedSales += net;
    } else row.missing++;
  }
  for (const inv of _db.invoices || []) {
    if (!main(inv) || inv.status !== 'final' || inv.voided_at) continue;
    const row = period(inv.date_jalali || inv.date);
    if (!row) continue;
    let net = 0;
    const pricedBefore = row.pricedSales, goodsBefore = row.goods;
    for (const line of inv.lines || []) {
      const quantity = Number(line.quantity || 1);
      const amount = Number(line.net ?? (quantity * Number(line.unit_price || 0) - Number(line.discount || 0)));
      net += amount;
      add(row, line, amount, quantity, { date: inv.date_jalali || inv.date });
    }
    const total = Number(inv.total_amount ?? net) - Number(inv.tax_amount || 0); // مالیات، فروش و سود نیست
    row.sales += total;
    if (!inv.lines?.length) row.missing++;
    else if (net > 0) {
      row.pricedSales = pricedBefore + (row.pricedSales - pricedBefore) * total / net;
      row.goods = goodsBefore + (row.goods - goodsBefore) * total / net;
    }
  }
  for (const pkg of _db.packages || []) {
    if (!main(pkg) || pkg.invoice_id || invoicePackages.has(String(pkg.id)) || pkg.voided_at) continue;
    const row = period(pkg.start_date || pkg.date_jalali || pkg.date);
    if (!row) continue;
    const net = Number(pkg.total_amount || 0) + Number(pkg.initial_cost || 0);
    row.sales += net;
    add(row, pkg, net, _packageQuantity(pkg));
  }
  for (const back of _db.packages || []) {
    const row = back?.sale_return && back.invoice_id && main(back) ? period(back.start_date) : null;
    if (!row) continue;
    const backNet = Number(back.total_amount || 0) - Number(back.tax_amount || 0);
    row.sales += backNet;
    add(row, back, backNet, _packageQuantity(back));
  }
  for (const row of [current, previous]) {
    const base = row.missing ? row.pricedSales : row.sales;
    row.margin = base > 0 && row.priced ? 100 * (base - row.cost) / base : null;
    row.markup = profitOnCostPct(row.goods, row.cost); // فقط کالاهای دارای قیمت خرید؛ با حداقل سود سنجیده می‌شود
    row.serviceOnly = row.services > 0 && !row.priced && !row.missing;
  }
  return { current, previous };
}

function _managerDeckAging(ref, currency) {
  const main = row => (row.currency || currency) === currency;
  const age = date => {
    const due = _forecastDate(date);
    return due ? -_daysUntil(due, ref) : null;
  };
  const byCustomer = new Map();
  const sales = new Map();
  const links = new Map();
  const names = new Map((_db.students || []).map(s => [String(s.id), [s.name, s.lname].filter(Boolean).join(' ')]));
  const group = id => {
    const key = String(id ?? '');
    if (!byCustomer.has(key)) byCustomer.set(key, { id: key, rows: [], credit: 0, cheques: [] });
    return byCustomer.get(key);
  };
  function addSale(key, row, amount, due) {
    if (!main(row) || row.voided_at || age(row.start_date || row.date_jalali || row.date) < 0) return;
    const sale = { left: amount, days: age(due), owner: group(row.student_id) };
    sales.set(key, sale);
    sale.owner.rows.push(sale);
  }
  for (const inv of _db.invoices || []) {
    if (inv.status !== 'final') continue;
    const key = 'i' + inv.id;
    addSale(key, inv, Number(inv.total_amount || 0), inv.due_date_jalali || inv.date_jalali || inv.date);
    for (const id of inv.package_ids || []) links.set(String(id), key);
  }
  for (const pkg of _db.packages || []) {
    const key = pkg.invoice_id ? 'i' + pkg.invoice_id : 'p' + pkg.id;
    if (links.has(String(pkg.id))) continue;
    links.set(String(pkg.id), key);
    if (pkg.sale_return) {
      if (!main(pkg) || age(pkg.start_date) < 0) continue;
      const sale = sales.get(key), own = sale ? Number(pkg.invoice_credit) || 0 : 0;
      if (sale) sale.left -= own;
      group(pkg.student_id).credit += -(Number(pkg.total_amount) || 0) - own;
      continue;
    }
    if (!pkg.invoice_id) addSale(key, pkg, Number(pkg.total_amount || 0) + Number(pkg.initial_cost || 0),
      _packagePaymentDueDate(pkg) || pkg.start_date || pkg.date_jalali || pkg.date);
  }
  for (const payment of _db.payments || []) {
    if (!main(payment) || age(payment.date_jalali || payment.date) < 0) continue;
    const cheque = payment.cheque;
    const pending = cheque && [0, 2].includes(Number(cheque.status));
    if (cheque && !pending && Number(cheque.status) !== 1) continue;
    const linked = sales.get(links.get(String(payment.package_id)));
    const owner = linked?.owner || group(payment.student_id);
    let amount = Number(pending ? cheque.amount : payment.amount) || 0;
    if (pending && !cheque.handed_off && !['pending','confirmed'].includes(cheque.handoff_status)) {
      owner.cheques.push({ days: age(_forecastDate(cheque.due)), left: amount });
    }
    if (linked) linked.left -= amount;
    else {
      for (const share of paymentAllocationParts(payment).shares) {
        const sale = sales.get('i' + share.invoice_id);
        if (sale && sale.owner === owner) {
          sale.left -= share.amount;
          amount -= share.amount;
        }
      }
      owner.credit += amount;
    }
  }
  const buckets = { '0–30': 0, '31–60': 0, '60+': 0 };
  let total = 0;
  const debtors = [];
  for (const owner of byCustomer.values()) {
    const rows = owner.rows.sort((a,b) => (b.days ?? -Infinity) - (a.days ?? -Infinity));
    let credit = owner.credit + rows.reduce((sum, row) => sum + Math.max(0, -row.left), 0);
    let old = 0;
    for (const row of rows) {
      const used = Math.min(Math.max(0, row.left), Math.max(0, credit));
      credit -= used;
      row.left -= used;
    }
    for (const { days, left } of [...rows, ...owner.cheques]) {
      if (!(left > 0)) continue;
      total += left;
      if (!(days > 0)) continue;
      buckets[days <= 30 ? '0–30' : days <= 60 ? '31–60' : '60+'] += left;
      if (days > 30) old += left;
    }
    if (old) debtors.push({ id: owner.id, name: names.get(owner.id) || 'مشتری', amount: old });
  }
  const old = buckets['31–60'] + buckets['60+'];
  return { total, buckets, old, top: debtors.sort((a,b) => b.amount - a.amount).slice(0, 3) };
}

// حقوق ثابت پرسنل + میانگین هزینه‌های ثبت‌شده سه ماه اخیر؛ اتاق فرمان و تنظیمات «هزینه ثابت ماهانه».
function _managerRecordedCosts(refJalali = _formatJalali(..._todayJalali())) {
  const [year, month, day] = Array.isArray(refJalali) ? refJalali : _jalaliParse(refJalali);
  const currency = _mainCurrency(), ref = _jalaliKey(_formatJalali(year, month, day));
  const start = offset => _jalaliKey(_formatJalali(..._addMonths(year, month, 1, offset)));
  const main = row => (row.currency || currency) === currency;
  const recent = start(-3), thisMonth = start(0);
  const payroll = (_db.staff_payments || []).filter(main);
  const linked = new Set(payroll.filter(p => p.expense_id != null).map(p => String(p.expense_id)));
  const staffIds = new Set(payroll.filter(p => p.id != null).map(p => String(p.id)));
  // پول کالا در حاشیه سود حساب شده؛ در هزینه ثابت دوباره شمرده نمی‌شود، ولی در میانگین خروج پول می‌ماند.
  let costs = 0, paid = 0, currentCosts = 0, goods = 0;
  for (const expense of _db.expenses || []) {
    const key = _jalaliKey(expense.date_jalali || expense.date);
    if (!main(expense) || key > ref || key < recent || expense.cheque_handoff ||
        (expense.cheque && Number(expense.cheque.status) !== 1)) continue;
    const amount = Number(expense.amount) || 0;
    const salary = expense.source === 'staff_payment' || linked.has(String(expense.id));
    if (salary && (linked.has(String(expense.id)) || staffIds.has(String(expense.staff_payment_id)))) continue;
    if (expense.source === 'supplier_payment') {
      if (key < thisMonth) goods += amount;
    } else if (key >= thisMonth) {
      if (!salary) currentCosts += amount;
    } else if (salary) paid += amount;
    else costs += amount;
  }
  for (const payment of payroll) {
    const key = _jalaliKey(payment.date_jalali || payment.date);
    if (key >= recent && key < thisMonth) paid += Number(payment.amount) || 0;
  }
  const salary = (_db.staff || []).filter(s => main(s) && staffIsActive(s) && staffIsPersonnel(s) && s.person_type !== 'partner')
    .reduce((sum, s) => sum + (Number(s.salary) || 0), 0);
  const fixed = salary + (costs > 0 ? costs / 3 : currentCosts);
  const average = (costs + goods + paid) / 3;
  return { salary, fixed, average };
}

function _computeManagerCommandDeck(refJalali = _formatJalali(..._todayJalali())) {
  const parts = Array.isArray(refJalali) ? refJalali : _jalaliParse(refJalali);
  const [year, month, day] = parts;
  const date = _formatJalali(...parts);
  const currency = _mainCurrency();
  const ref = _jalaliKey(date);
  const start = offset => _jalaliKey(_formatJalali(..._addMonths(year, month, 1, offset)));
  const main = row => (row.currency || currency) === currency;
  const { current, previous } = _managerDeckSales(ref, start(-1), start(0), currency);
  const target = _financePolicy()?.min_margin_pct ?? _db.meta?.min_margin ?? _db.meta?.finance_policy?.min_margin;
  const money = n => fmt(Math.round(n)) + ' ' + currency;
  const pct = n => fa(Number(Number(n).toFixed(1))) + '٪';
  const card = (id, title, period, status, value, explanation, details) => ({
    id, title, period, status, value, explanation, details, reason: status === 'incomplete' ? explanation : ''
  });
  const weekly = 'هفتگی', monthly = 'ماهانه';
  const { salary, fixed: recordedFixed, average } = _managerRecordedCosts(parts);
  const { amount: fixed, fromPolicy } = effectiveFixedCost(recordedFixed, _financePolicy()?.fixed_monthly_cost);
  const forecast = _cashForecast(28, { refJalali: date, settledOnly: true });
  // پیش‌بینی تأمین‌کننده چک‌های هزینهٔ عادی را در فهرست تعهدها ندارد.
  const commitments = [...forecast.outgoing];
  for (const expense of _db.expenses || []) {
    if (!main(expense) || expense.source === 'supplier_payment' || expense.cheque_handoff ||
        ![0, '0'].includes(expense.cheque?.status)) continue;
    const due = _forecastDate(expense.cheque.due);
    if (!due) continue;
    const dueIn = _daysUntil(due, date);
    if (dueIn <= 28) commitments.push({ date: due, dueIn, amount: Number(expense.cheque.amount) || 0 });
  }
  commitments.sort((a, b) => a.dueIn - b.dueIn);
  const cash = forecast.cash;
  const incoming = forecast.cheques.filter(item => item.dueIn >= 0 && item.dueIn <= 14)
    .reduce((sum, item) => sum + item.amount, 0);
  const outgoing = commitments.filter(item => item.dueIn <= 14)
    .reduce((sum, item) => sum + item.amount - (item.handoffCoverage || 0), 0);
  const net = cash + incoming - outgoing;
  let balance = cash;
  let first = cash < 0 ? { date, amount: -cash } : null;
  for (const item of commitments) {
    balance -= item.amount;
    if (!first && balance < 0) first = { date: item.dueIn <= 0 ? date : item.date, amount: -balance };
  }
  const accountHint = 'اول موجودی حساب‌های مالی را ثبت کن';
  const liquidity = card('cash', 'مانده نقد و چک‌ها', weekly,
    !forecast.hasAccounts ? 'incomplete' : first ? 'danger' : net < (average || fixed) * 14 / 30 ? 'warn' : 'ok',
    forecast.hasAccounts ? net : null,
    !forecast.hasAccounts ? accountHint : first ? 'اولین کسری در ' + first.date + ' · ' + money(first.amount)
      : 'مانده ۱۴ روزه پس از چک‌ها و تعهدها' + (net < (average || fixed) * 14 / 30 ? ' کمتر از هزینه دو هفته است.' : '، بدون کسری در ۲۸ روز.'),
    { cash, incoming, outgoing, first, twoWeeks: (average || fixed) * 14 / 30 });
  const margin = current.margin;
  const rate = current.serviceOnly ? 100 : margin;
  const goal = rate > 0 && fixed > 0 ? fixed * 100 / rate : null;
  const expected = goal === null ? null : goal * day / _jalaliDaysInMonth(year, month);
  const lag = expected ? 100 * (expected - current.sales) / expected : null;
  const breakeven = card('breakeven', 'فروش در برابر سربه‌سر', weekly,
    !goal ? 'incomplete' : lag > 15 ? 'danger' : lag > 5 ? 'warn' : 'ok', goal ? current.sales : null,
    !goal ? (fixed > 0 ? 'برای محاسبه، فروش باید سود داشته باشد.' : 'حقوق یا هزینه ماهانه را ثبت کن.')
      : 'هدف تا امروز ' + money(expected) + ' · سربه‌سر ماه ' + money(goal) + (rate === 100 ? '، برابر هزینه ثابت' : '')
        + (fromPolicy ? ' · هزینه ثابت از تنظیمات: ' + money(fixed) + (recordedFixed > 0 ? ' (ثبت‌شده: ' + money(recordedFixed) + ')' : '') : ''),
    { sales: current.sales, fixed, salary, goal, expected, lag, fixedFromPolicy: fromPolicy, recordedFixed });
  const markup = current.markup;
  const drop = markup === null ? null : Math.max(0, ...[target, previous.markup].filter(n => n != null).map(n => n - markup));
  const profit = card('margin', 'سود روی خرید کالاها', monthly,
    markup === null ? 'incomplete' : markup < 0 || drop > 3 ? 'danger' : drop >= 1 ? 'warn' : 'ok', markup,
    markup === null ? (current.sales ? 'قیمت خرید کالاهای فروخته‌شده را ثبت کن.' : 'برای این ماه هنوز فروشی ثبت نشده است.')
      : 'پس از تخفیف و با ' + _costMethodLabel() + ' تا روز فروش' + (target != null ? ' · هدف ' + pct(target) : '') +
        (previous.markup != null ? ' · ماه قبل ' + pct(previous.markup) : '') +
        (current.missing ? ' · ' + fa(current.missing) + ' قلم بدون قیمت خرید حساب نشده' : ''),
    { current, previous, target, drop });
  const aging = _managerDeckAging(date, currency);
  const lastWeek = new Date(Date.parse(jalaliStrToISO(date) + 'T00:00:00Z') - 7 * 86400000);
  aging.previousOld = _managerDeckAging(isoToJalaliStr(lastWeek.toISOString().slice(0, 10)), currency).old;
  const overdue = Object.values(aging.buckets).reduce((sum, n) => sum + n, 0);
  const debt = card('debt', 'مطالبات سررسیدگذشته', weekly,
    aging.old && (aging.old > aging.previousOld || aging.old > aging.total * .3) ? 'danger' : overdue ? 'warn' : 'ok',
    overdue, 'بالای ۳۰ روز ' + money(aging.old) + ' · ' + (aging.top.map(p => p.name + ' ' + money(p.amount)).join('، ') || 'بدون بدهکار بالای ۳۰ روز'), aging);
  const months = forecast.hasAccounts && average > 0 ? Math.max(0, cash / average) : null;
  const runway = card('runway', 'دوام نقدینگی بدون فروش', monthly,
    months === null ? 'incomplete' : months < 4 ? 'danger' : months <= 6 ? 'warn' : 'ok', months,
    !forecast.hasAccounts ? accountHint : !average ? 'هزینه یا حقوق پرداختی سه ماه گذشته را ثبت کن.'
      : 'میانگین هزینه و حقوق سه ماه گذشته ' + money(average), { cash, average });
  return { date, currency, cards: [liquidity, breakeven, profit, debt, runway] };
}

const MANAGER_DECK_TITLE = '🎛️ اتاق فرمان ۵ عددی مدیر — گزارش شنبه صبح';
const MANAGER_DECK_STATUS = { ok: '🟢 امن', warn: '🟡 احتیاط', danger: '🔴 زنگ خطر', incomplete: '⚪ ناقص' };
const MANAGER_DECK_ACTIONS = {
  cash: ['پیش‌بینی نقدینگی', 'openCashForecast(28)'],
  breakeven: ['سود و زیان', "openProfitLossReport('this_month')"],
  margin: ['تحلیل سود و کالاها', 'openCatalogInsightsModal()'],
  debt: ['بدهکاران معوق', "_rp.open.add('aging');openDashboardFinanceSection('reports')"],
  runway: ['حساب‌های مالی', 'openFinancialAccounts()']
};

function _managerDeckSummary(report) {
  return Object.entries(MANAGER_DECK_STATUS).map(([key, label]) => {
    const count = report.cards.filter(c => c.status === key).length;
    return count ? fa(count) + ' شاخص ' + label : '';
  }).filter(Boolean).join(' · ');
}

function _managerDeckValue(card, currency) {
  if (card.value == null) return '—';
  if (card.id === 'margin') return fa(Number(card.value.toFixed(1))) + '٪';
  if (card.id === 'runway') return fa(Number(card.value.toFixed(1))) + ' ماه';
  return fmt(Math.round(card.value)) + ' ' + currency;
}

function _managerDeckDetail(card) {
  if (card.id !== 'debt') return card.explanation;
  const buckets = card.details.buckets;
  return card.explanation + ' · ۱ تا ۳۰ روز ' + fmt(buckets['0–30']) +
    ' · ۳۱ تا ۶۰ روز ' + fmt(buckets['31–60']) + ' · بیش از ۶۰ روز ' + fmt(buckets['60+']);
}

function _managerDeckText(report) {
  return [MANAGER_DECK_TITLE, report.date, _managerDeckSummary(report), ...report.cards.map(card =>
    MANAGER_DECK_STATUS[card.status] + ' | ' + card.title + ' (' + card.period + ') · ' +
    _managerDeckValue(card, report.currency) + '\n' + _managerDeckDetail(card))].join('\n\n');
}

function _managerDeckHtml(report, printing = false) {
  const cards = report.cards.map(card => {
    const [label, action] = card.id === 'cash' && card.status === 'incomplete'
      ? MANAGER_DECK_ACTIONS.runway : MANAGER_DECK_ACTIONS[card.id];
    const button = printing ? '' : `<button type="button" class="btn btn-ghost btn-sm" onclick="closeModal();${action}">${label} ←</button>`;
    return `<article class="manager-deck-card is-${card.status}">
      <header><b>${card.title}</b><small>${card.period}</small></header>
      <span>${MANAGER_DECK_STATUS[card.status]}</span>
      <strong>${escapeHtml(_managerDeckValue(card, report.currency))}</strong>
      <p>${escapeHtml(_managerDeckDetail(card))}</p>${button}
    </article>`;
  }).join('');
  return `<section class="manager-deck" dir="rtl"><header>${escapeHtml(report.date)} · ${_managerDeckSummary(report)}</header>
    <div class="manager-deck-grid">${cards}</div></section>`;
}

function _managerDeckPrintHtml(report) {
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${MANAGER_DECK_TITLE}</title>
    <style>@page{size:A4;margin:14mm}body{font:12pt/1.6 Tahoma,sans-serif;color:#142536}
    h1{font-size:17pt}article{border:1px solid #bbb;padding:3mm;margin-block:3mm;break-inside:avoid}
    article header,article span,article strong{display:inline-block;margin-inline-end:4mm}
    small{margin-inline-start:2mm}p{margin-block:1mm;font-size:10pt;overflow-wrap:anywhere}</style></head>
    <body><h1>${MANAGER_DECK_TITLE}</h1>${_managerDeckHtml(report, true)}</body></html>`;
}

function _managerDeckAllowed() {
  if (_canViewFinanceMargin() && _teamCanSeeFinanceAmounts()) return true;
  showToast('برای دیدن اتاق فرمان، دسترسی به مبالغ و حاشیه سود لازم است.', 'error');
  return false;
}

async function openManagerCommandDeckModal() {
  if (!_managerDeckAllowed()) return;
  const workspace = window._activeDBKey;
  try {
    await _tpEnsureExtra();
    await _ensureCostParts();
    const parts = ['students', 'packages', 'payments', 'expenses', 'invoices', 'purchases'];
    await Promise.all([
      _ensureDocumentParts([..._CASH_FORECAST_DOCUMENT_PARTS, ..._COMMITMENT_EXTRA_PARTS, 'package_types', 'reminders']),
      _ensureCompleteBusinessParts(parts)
    ]);
    if (workspace !== window._activeDBKey || !_managerDeckAllowed()) return;
    if (window._initialServerLoadPending || !parts.every(_sbUser ? _businessPartCompleteAndFresh : _tpPartLoaded)) {
      throw new Error('incomplete finance data');
    }
    const report = _computeManagerCommandDeck();
    openModal(MANAGER_DECK_TITLE, _managerDeckHtml(report), [
      { label: '📋 کپی خلاصه گزارش', cls: 'btn-primary', action: 'copyManagerCommandDeck()' },
      { label: '🖨️ چاپ / PDF یک‌صفحه‌ای', cls: 'btn-ghost', action: 'printManagerCommandDeck()' }
    ]);
    document.querySelector('.manager-deck').managerReport = { workspace, report };
  } catch {
    showToast('داده‌های مالی کامل بارگیری نشدند. دوباره تلاش کن.', 'error');
  }
}

function _managerDeckVisibleReport() {
  if (!_managerDeckAllowed()) return;
  const snapshot = document.querySelector('.manager-deck')?.managerReport;
  if (snapshot && snapshot.workspace === window._activeDBKey) return snapshot.report;
}

function copyManagerCommandDeck() {
  const report = _managerDeckVisibleReport();
  if (report) copyToClipboard(_managerDeckText(report), 'خلاصه گزارش کپی شد');
}

function printManagerCommandDeck() {
  const report = _managerDeckVisibleReport();
  if (!report) return;
  const popup = window.open('', '_blank');
  if (!popup) return showToast('مرورگر پنجره چاپ را مسدود کرد', 'error');
  popup.opener = null;
  popup.document.write(_managerDeckPrintHtml(report));
  popup.document.close();
  popup.focus();
  popup.print();
}

// ── دارایی‌ها و ارزش خالص ─────────────────────────────────────────────
// جاری‌ها و بدهی‌ها از همان محاسبه صفحه‌های خودشان می‌آید؛ فقط دارایی ثابت دستی ثبت می‌شود (_db.assets).
const ASSET_CATEGORIES = {
  equipment: ['🛠', 'تجهیزات و دستگاه'], property: ['🏠', 'ملک و رهن'], vehicle: ['🚗', 'خودرو'],
  gold_fx: ['🪙', 'طلا و ارز'], deposit: ['🏛', 'سپرده و سرمایه‌گذاری'], other: ['📁', 'سایر'],
};
const ASSET_SCOPES = { business: 'کسب‌وکار', personal: 'شخصی' };
const NW_SCOPES = [['business', 'کسب‌وکار'], ['personal', 'شخصی'], ['all', 'همه']];
const NW_STALE_DAYS = 90;
const NW_LABELS = {
  cash: ['🏦', 'موجودی نقد و حساب‌های مالی'], stock: ['📦', 'ارزش موجودی انبار'], cheques: ['🧾', 'چک‌های دریافتی وصول‌نشده'],
  receivables: ['👤', 'طلب از مشتریان'], payables: ['🏭', 'بدهی به تأمین‌کنندگان'], chequesOut: ['🧾', 'چک‌های پرداختی وصول‌نشده'], loans: ['🏦', 'مانده وام‌ها و اقساط'],
  customerCredit: ['💳', 'بستانکاری مشتریان'],
};
const NW_SEGMENTS = [['cash', 'نقدینگی'], ['stock', 'موجودی انبار'], ['cheques', 'چک‌های دریافتی'], ['receivables', 'طلب مشتریان'], ['fixed', 'دارایی‌های ثابت']];
const _nwView = { scope: 'business', workspace: '', report: null };

function _assetId() { return 'as' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
const _assetScope = asset => (asset?.scope === 'personal' ? 'personal' : 'business');
const _assetCategory = asset => ASSET_CATEGORIES[asset?.category] || ASSET_CATEGORIES.other;
function _assetStale(asset, today = _todayJalaliStr()) {
  const day = _jalaliDayNum(asset?.valued_at);
  return day === null || _jalaliDayNum(today) - day > NW_STALE_DAYS;
}
function _canSeeNetWorth() { return _teamCan('assets') && _canViewFinanceMargin() && _teamCanSeeFinanceAmounts(); }
function _canSeePersonalAssets() { return typeof _isTeamGuest !== 'function' || !_isTeamGuest(); }

// هیچ پولی دو بار شمرده نمی‌شود: مانده مشتری تا وصول چک کم نمی‌شود، پس چک در جریان از طلب همان مشتری کم و فقط در ردیف چک می‌آید؛
// چک پرداختی هم به همین شکل از بدهی همان تأمین‌کننده کم می‌شود.
function _computeNetWorth(scope = 'business', today = _todayJalaliStr()) {
  if (!_canSeePersonalAssets()) scope = 'business';
  const main = _mainCurrency();
  const auto = scope !== 'personal';
  const add = (map, currency, amount) => {
    const cur = _moneyCurrency(currency), value = Number(amount) || 0;
    // ریال و تومان یک پول‌اند؛ بقیه ارزها جدا می‌مانند.
    const inMain = loanAmountIn(value, cur, main);
    const key = inMain ? main : cur;
    if (value) map.set(key, (map.get(key) || 0) + (inMain || value));
  };
  const money = Object.fromEntries([...Object.keys(NW_LABELS), 'fixed', 'customerCredit', 'supplierCredit'].map(key => [key, new Map()]));
  const info = { accounts: 0, stockMissing: 0, stockCount: 0, cheques: 0, debtors: 0, creditors: 0, chequesOut: 0, loans: 0, handedOff: 0 };
  if (auto) {
    for (const account of _db.financial_accounts || []) {
      info.accounts++;
      add(money.cash, account.currency || main, _financialAccountBalance(account, { mainCurrencyOnly: true, settledOnly: true }));
    }
    const tracked = (_db.package_types || []).filter(pt => pt && pt.track_stock === true);
    const prices = _stockCostPrices(tracked);
    add(money.stock, main, _stockSummary(tracked, prices).value);
    info.stockCount = tracked.length;
    info.stockMissing = tracked.filter(pt => _stockQty(pt.stock_qty) > 0 && !(prices.get(String(pt.id))?.price > 0)).length;

    const waiting = { in: new Map(), out: new Map() };
    const reserve = (side, id, row) => {
      const left = Math.max(0, (Number(row.cheque.amount) || 0) - (Number(row.amount) || 0));
      const key = String(id ?? '');
      if (!waiting[side].has(key)) waiting[side].set(key, new Map());
      const own = waiting[side].get(key), cur = _moneyCurrency(row.currency);
      own.set(cur, (own.get(cur) || 0) + left);
    };
    const packageOwner = new Map((_db.packages || []).map(row => [String(row.id), row.student_id]));
    for (const { record, direction, pending, handedOff } of chequeQueueRows(_db.payments || [], _db.expenses || [], [])) {
      if (!pending) continue;
      if (direction === 'in') {
        // چک واگذارشده دیگر دست ما نیست: تا وصول، هم در طلب مشتری و هم در بدهی تأمین‌کننده می‌ماند و اثرش صفر است.
        if (handedOff) { info.handedOff++; continue; }
        info.cheques++;
        add(money.cheques, record.currency, record.cheque.amount);
        reserve('in', record.student_id ?? packageOwner.get(String(record.package_id)), record);
      } else {
        info.chequesOut++;
        add(money.chequesOut, record.currency, record.cheque.amount);
        reserve('out', record.supplier_id, record);
      }
    }
    // چک هزینه عادی (اجاره و…) در صف چک‌ها نیست، ولی هنوز از حساب نرفته است.
    for (const row of _db.expenses || []) {
      if (row?.source === 'supplier_payment' || row?.cheque_handoff || ![0, '0'].includes(row?.cheque?.status)) continue;
      info.chequesOut++;
      add(money.chequesOut, row.currency, Number(row.cheque.amount) || row.amount);
    }
    const settle = (books, reserved, owed, credit) => {
      let owes = false;
      for (const cur of new Set([...books.keys(), ...(reserved?.keys() || [])])) {
        const left = (books.get(cur) || 0) - (reserved?.get(cur) || 0);
        if (left > 0) { add(owed, cur, left); owes = true; } else if (left < 0) add(credit, cur, -left);
      }
      return owes;
    };
    for (const person of _studentsForFinance()) {
      const books = new Map([[main, Number(person.balance) || 0], ...(person.fxBooks || []).map(book => [book.currency, book.balance])]);
      if (settle(books, waiting.in.get(String(person.id)), money.receivables, money.customerCredit)) info.debtors++;
    }
    // مانده به ارز اصلی همان عدد تب «بدهی به تأمین‌کنندگان» است؛ آن تب ارزهای دیگر را ندارد، اینجا جدا جمع می‌شوند.
    const foreign = new Map();
    const bump = (row, amount) => {
      const cur = _moneyCurrency(row.currency), id = String(row.supplier_id);
      if (cur === main) return;
      if (!foreign.has(id)) foreign.set(id, new Map());
      foreign.get(id).set(cur, (foreign.get(id).get(cur) || 0) + amount);
    };
    (_db.purchases || []).forEach(row => bump(row, _supplierPurchaseTotal(row)));
    (_db.expenses || []).forEach(row => { if (row?.source === 'supplier_payment') bump(row, -(Number(row.amount) || 0)); });
    for (const supplier of _suppliersForFinance({ includeArchived: true })) {
      const books = new Map([[main, Number(supplier.balance) || 0], ...(foreign.get(String(supplier.id)) || [])]);
      if (settle(books, waiting.out.get(String(supplier.id)), money.payables, money.supplierCredit)) info.creditors++;
    }
    for (const loan of _db.loans || []) {
      const { balance } = loanSummary(loan);
      if (!(balance > 0) || loan.status === 'settled') continue;
      info.loans++;
      add(money.loans, loan.currency, balance);
    }
  }
  const fixed = (_db.assets || []).filter(row => row?.id != null && (scope === 'all' || _assetScope(row) === scope));
  fixed.forEach(row => add(money.fixed, row.currency, row.amount));
  const round = value => Math.round(value * 100) / 100;
  const sum = (keys, cur) => round(keys.reduce((total, key) => total + (money[key].get(cur) || 0), 0));
  const assetKeys = NW_SEGMENTS.map(([key]) => key), debtKeys = ['payables', 'chequesOut', 'loans', 'customerCredit'];
  const currencies = [...new Set([main, ...[...assetKeys, ...debtKeys].flatMap(key => [...money[key].keys()])])];
  const totals = currencies.map(currency => {
    const assets = sum(assetKeys, currency), debts = sum(debtKeys, currency);
    // حساب منفی سهمی از نوار ندارد.
    const parts = NW_SEGMENTS.map(([key, label]) => ({ key, label, amount: Math.max(0, sum([key], currency)) })).filter(part => part.amount);
    const whole = parts.reduce((total, part) => total + part.amount, 0);
    return { currency, assets, debts, net: round(assets - debts), parts: parts.map(part => ({ ...part, share: part.amount / whole * 100 })) };
  });
  return { scope, today, currency: main, totals, money, info, fixed };
}

const _nwMoney = (amount, currency) => `${fmt(Math.round((Number(amount) || 0) * 100) / 100)} ${currency}`;
function _nwSum(report, key) {
  const rows = [...report.money[key]].filter(([, amount]) => amount).sort(([a], [b]) => Number(b === report.currency) - Number(a === report.currency));
  return rows.length ? rows.map(([currency, amount]) => _nwMoney(amount, currency)) : [_nwMoney(0, report.currency)];
}
function _nwShare(share) { return share < 1 ? 'کمتر از ۱٪' : fa(Math.round(share)) + '٪'; }
function _nwNotes(report) {
  const { info, money, scope } = report;
  if (scope === 'personal') return ['بدهی شخصی در تیم‌پالس ثبت نمی‌شود؛ این عدد فقط جمع دارایی‌های شخصی است.'];
  const credit = key => _nwSum(report, key).join(' و ');
  return [
    info.stockMissing && `${fa(info.stockMissing)} کالای موجود قیمت خرید ندارد و در ارزش انبار نیامده است.`,
    !info.accounts && 'هنوز حساب مالی ثبت نشده؛ موجودی نقد صفر حساب شده است.',
    info.handedOff && `${fa(info.handedOff)} چک واگذارشده تا وصول، هم در طلب مشتری و هم در بدهی تأمین‌کننده است و ارزش خالص را عوض نمی‌کند.`,
    money.supplierCredit.size && `${credit('supplierCredit')} پیش‌پرداخت به تأمین‌کنندگان در این دارایی‌ها حساب نشده است.`,
  ].filter(Boolean);
}

function _nwHint(report, key) {
  const { info } = report;
  return {
    cash: info.accounts ? `${fa(info.accounts)} حساب، بدون چک وصول‌نشده` : 'حسابی ثبت نشده',
    stock: info.stockCount ? `${fa(info.stockCount)} کالا با ${_costMethodLabel()}` : 'موجودی هیچ کالایی پیگیری نمی‌شود',
    cheques: info.cheques ? `${fa(info.cheques)} چک در جریان` : 'چکی در جریان نیست',
    receivables: info.debtors ? `${fa(info.debtors)} نفر${info.cheques ? '، بدون مبلغ چک‌های در جریان' : ''}` : 'کسی بدهکار نیست',
    payables: info.creditors ? `${fa(info.creditors)} تأمین‌کننده${info.chequesOut ? '، بدون مبلغ چک‌های در جریان' : ''}` : 'بدهی بازی نیست',
    chequesOut: info.chequesOut ? `${fa(info.chequesOut)} چک در جریان` : 'چکی در جریان نیست',
    loans: info.loans ? `${fa(info.loans)} وام فعال` : 'وام فعالی نیست',
    customerCredit: report.money.customerCredit.size ? 'اعتبار و پیش‌پرداخت مشتریان نزد ما' : 'بستانکاری بازی نیست',
  }[key];
}
const NW_GO = {
  cash: () => true,
  stock: () => _moduleEnabled('suppliers') && _teamCan('suppliers'),
  cheques: () => _teamCan('payments'), receivables: () => _teamCan('payments'), chequesOut: () => _teamCan('payments'),
  payables: () => _canSeeSupplierDebts(), loans: () => _teamCan('expenses'),
  customerCredit: () => _teamCan('payments'),
};
async function openNetWorthSource(key) {
  if (!_canSeeNetWorth() || !NW_GO[key]?.()) return;
  if (key === 'cash') return openFinancialAccounts();
  if (key === 'stock') { await _tpEnsureChunk('app-suppliers.js'); await _homeNavigate('suppliers'); return openStockTab('all'); }
  if (key === 'cheques' || key === 'chequesOut') {
    chequeQueueSearch = ''; chequeQueueMonth = ''; chequeQueueFilter = 'pending'; chequeQueueDirection = key === 'cheques' ? 'in' : 'out';
    return openFinanceDestination('cheques');
  }
  if (key === 'receivables') {
    stuCatFilter = ''; stuLevelFilter = ''; stuQuietDays = 0; stuChip = 'debt'; stuSort = 'debt';
    return openFinanceDestination('families');
  }
  await _tpEnsureExtra();
  _expensesMainTab = key === 'loans' ? 'loans' : 'debts';
  return openFinanceDestination('expense');
}

function _nwBarHtml(total) {
  if (!total.parts.length) return '';
  const text = part => `${part.label}: ${_nwMoney(part.amount, total.currency)}، ${_nwShare(part.share)}`;
  return `<div class="nw-bar" aria-hidden="true">${total.parts.map(part =>
    `<span class="nw-seg is-${part.key}" style="flex-grow:${part.share.toFixed(3)}" title="${escapeAttr(text(part))}"></span>`).join('')}</div>
    <ul class="nw-legend">${total.parts.map(part => `<li><i class="is-${part.key}" aria-hidden="true"></i><span>${part.label}</span><b>${_nwShare(part.share)}</b></li>`).join('')}</ul>`;
}
function _nwHeroHtml(report) {
  const label = NW_SCOPES.find(([key]) => key === report.scope)[1];
  const heroTitle = report.scope === 'personal' ? '💎 جمع دارایی شخصی' : '💎 ارزش خالص';
  return `<section class="nw-hero" aria-label="${heroTitle}">
    <header><h2>${heroTitle}</h2><small>${label} · ${escapeHtml(DateService.disp(report.today))}</small></header>
    ${report.totals.map(total => `<div class="nw-total">
      <strong class="${total.net < 0 ? 'is-negative' : ''}"><bdi>${escapeHtml(_nwMoney(total.net, total.currency))}</bdi></strong>
      ${report.scope === 'personal' ? '' : `<p>کل دارایی‌ها <b>${escapeHtml(_nwMoney(total.assets, total.currency))}</b> − کل بدهی‌ها <b>${escapeHtml(_nwMoney(total.debts, total.currency))}</b></p>`}
      ${_nwBarHtml(total)}</div>`).join('')}
    ${_nwNotes(report).map(note => `<p class="nw-note">${escapeHtml(note)}</p>`).join('')}
  </section>`;
}
function _nwAutoHtml(report, title, keys, printing = false) {
  return `<section class="nw-section"><header><h3>${title}</h3><small>خودکار</small></header>
    <div class="nw-rows">${keys.map(key => `<div class="nw-row"><span class="nw-ic" aria-hidden="true">${NW_LABELS[key][0]}</span>
      <div class="nw-main"><b>${NW_LABELS[key][1]}</b><small>${_nwHint(report, key)}</small></div>
      <div class="nw-amount">${_nwSum(report, key).map(line => `<b><bdi>${escapeHtml(line)}</bdi></b>`).join('')}</div>
      ${!printing && NW_GO[key]() ? `<button type="button" class="btn btn-ghost btn-sm" onclick="openNetWorthSource('${key}')" aria-label="مشاهده ${NW_LABELS[key][1]}">مشاهده ←</button>` : ''}</div>`).join('')}</div></section>`;
}
function _nwFixedHtml(report, printing = false) {
  const value = row => loanAmountIn(row.amount, _moneyCurrency(row.currency), report.currency);
  const rows = [...report.fixed].sort((a, b) => value(b) - value(a) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return `<section class="nw-section"><header><h3>دارایی‌های ثابت و سرمایه‌ای</h3>
      ${printing ? '' : '<button type="button" class="btn btn-primary btn-sm" onclick="openAssetForm()">+ افزودن دارایی</button>'}</header>
    ${rows.length ? `<div class="nw-rows">${rows.map(row => {
      const id = _tpOnclickStr(String(row.id)), [icon, category] = _assetCategory(row), scope = _assetScope(row);
      return `<article class="nw-row nw-asset"><span class="nw-ic" aria-hidden="true">${icon}</span>
        <div class="nw-main"><b>${escapeHtml(row.title || 'بدون نام')}</b>
          <small>${category} · <span class="nw-tag is-${scope}">${ASSET_SCOPES[scope]}</span></small>
          <small>آخرین ارزیابی: ${escapeHtml(DateService.disp(row.valued_at) || 'ثبت نشده')}${_assetStale(row, report.today) ? ' <span class="nw-stale">نیاز به به‌روزرسانی قیمت</span>' : ''}</small>
          ${row.note ? `<small>${escapeHtml(row.note)}</small>` : ''}</div>
        <div class="nw-amount"><b><bdi>${escapeHtml(_nwMoney(row.amount, _moneyCurrency(row.currency)))}</bdi></b></div>
        ${printing ? '' : `<div class="nw-actions"><button type="button" class="btn btn-ghost btn-sm" onclick="openAssetPrice('${id}')">به‌روزرسانی قیمت</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="openAssetForm('${id}')">ویرایش</button>
          <button type="button" class="btn btn-ghost btn-sm nw-delete" onclick="deleteAsset('${id}')">حذف</button></div>`}</article>`;
    }).join('')}</div>` : `<p class="nw-empty">${report.scope === 'personal' ? 'هنوز دارایی شخصی ثبت نشده است.' : 'دستگاه، ملک، خودرو، طلا یا سپرده‌ات را اضافه کن تا در ارزش خالص بیاید.'}</p>`}
  </section>`;
}
function _nwSectionsHtml(report, printing = false) {
  const auto = report.scope !== 'personal';
  const debtList = ['payables', 'chequesOut', 'loans', ...(report.money.customerCredit.size ? ['customerCredit'] : [])];
  return (auto ? _nwAutoHtml(report, 'دارایی‌های جاری', ['cash', 'stock', 'cheques', 'receivables'], printing) : '')
    + _nwFixedHtml(report, printing) + (auto ? _nwAutoHtml(report, 'بدهی‌ها', debtList, printing) : '');
}

// 'fresh' تازه از سرور · 'offline' نسخه کامل روی دستگاه · '' ناقص؛ عدد ناقص نشان داده نمی‌شود.
async function _nwLoad() {
  await _tpEnsureExtra();
  const documents = ['assets', 'financial_accounts', 'account_transfers', 'loans', 'package_types'];
  const parts = ['students', 'packages', 'payments', 'expenses', 'purchases'];
  try {
    await Promise.all([_ensureDocumentParts(documents), _ensureCompleteBusinessParts(parts)]);
    for (const key of documents) if (!_tpPartLoaded(key)) await _ensureOptionalPart(key);
    await _ensureCostParts();
  } catch (e) { /* پایین سنجیده می‌شود */ }
  if (window._initialServerLoadPending || !documents.every(_tpPartLoaded)) return '';
  if (parts.every(_sbUser ? _businessPartCompleteAndFresh : _tpPartLoaded)) return 'fresh';
  return _tpLocalPartsWhole(parts) ? 'offline' : '';
}

function _paintNetWorth(state = 'fresh') {
  if (currentPage !== 'assets' || !_canSeeNetWorth()) return;
  const allowPersonal = _canSeePersonalAssets();
  if (!allowPersonal && _nwView.scope !== 'business') _nwView.scope = 'business';
  const report = _computeNetWorth(_nwView.scope);
  Object.assign(_nwView, { report, workspace: window._activeDBKey, state });
  const scopes = allowPersonal ? NW_SCOPES : NW_SCOPES.slice(0, 1);
  setContent(`<div class="nw">
    <div class="nw-top"><div class="payments-segmented" role="group" aria-label="نمای دارایی‌ها">${scopes.map(([key, label]) =>
      `<button type="button" class="${key === _nwView.scope ? 'active' : ''}" aria-pressed="${key === _nwView.scope}" onclick="setNetWorthScope('${key}')">${label}</button>`).join('')}</div>
      <div class="nw-tools"><button type="button" class="btn btn-ghost btn-sm" onclick="copyNetWorth()">📋 کپی خلاصه</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="printNetWorth()">🖨️ چاپ / PDF</button></div></div>
    ${state === 'offline' ? '<p class="nw-note" role="status">آفلاین حساب شد؛ شاید ثبت‌های دستگاه‌های دیگر هنوز نرسیده باشد.</p>' : ''}
    ${_nwHeroHtml(report)}${_nwSectionsHtml(report)}</div>`);
}

async function renderNetWorth() {
  updatePageTitle();
  updateTopbarActions('');
  if (!_canSeeNetWorth()) { setContent(_teamAccessDeniedHtml('dashboard')); return; }
  const workspace = window._activeDBKey;
  if (!_nwView.report || _nwView.workspace !== workspace) {
    _nwView.report = null;
    setContent('<div class="nw" role="status"><p class="nw-empty">در حال جمع‌کردن داده‌های مالی…</p></div>');
  }
  const state = await _nwLoad();
  if (currentPage !== 'assets' || workspace !== window._activeDBKey) return;
  if (!state) {
    _nwView.report = null;
    setContent('<div class="empty">همه داده‌های مالی هنوز نرسیده است؛ عدد ناقص نشان داده نمی‌شود. اینترنت را بررسی کن.<div style="margin-block-start:12px"><button type="button" class="btn btn-ghost" onclick="renderNetWorth()">تلاش دوباره</button></div></div>');
    return;
  }
  _paintNetWorth(state);
}
function setNetWorthScope(scope) {
  if (!NW_SCOPES.some(([key]) => key === scope)) return;
  if (!_canSeePersonalAssets() && scope !== 'business') return;
  _nwView.scope = scope;
  _paintNetWorth(_nwView.state);
}

// ── ثبت دارایی ──
function _assetById(id) { return (_db.assets || []).find(row => String(row?.id) === String(id)); }
function _assetReady() {
  if (_canSeeNetWorth() && _tpPartLoaded('assets')) return true;
  showToast('برای ثبت دارایی، دسترسی مدیریت مالی و بارگیری کامل داده لازم است.', 'error');
  return false;
}
function _assetWords() {
  const box = document.getElementById('asset-words');
  if (!box) return;
  const amount = _receiptAmountNumber(document.getElementById('asset-amount').value);
  const currency = document.getElementById('asset-currency')?.value || box.dataset.currency || _mainCurrency();
  box.textContent = amount >= 1 ? `${_numToPersianWords(amount)} ${currency}` : '';
}
function _assetAmountBlur(input) { const amount = _receiptAmountNumber(input.value); if (amount > 0) input.value = fmt(amount); }
function _assetAmountHtml(value, currency) {
  return `<input class="form-input" id="asset-amount" inputmode="decimal" autocomplete="off" value="${value ? fmt(value) : ''}" placeholder="۰" oninput="_assetWords()" onblur="_assetAmountBlur(this)">
    <span class="tp-money-words" id="asset-words" data-currency="${escapeAttr(currency)}" aria-live="polite"></span>`;
}
function openAssetForm(id = '') {
  if (!_assetReady()) return;
  const allowPersonal = _canSeePersonalAssets();
  const asset = id ? _assetById(id) : { scope: allowPersonal && _nwView.scope === 'personal' ? 'personal' : 'business' };
  if (!asset || (!allowPersonal && _assetScope(asset) === 'personal')) return;
  const currency = _moneyCurrency(asset.currency);
  const options = (list, selected) => list.map(([key, label]) => `<option value="${key}"${key === selected ? ' selected' : ''}>${label}</option>`).join('');
  const scopeEntries = allowPersonal ? Object.entries(ASSET_SCOPES) : [['business', ASSET_SCOPES.business]];
  openModal(id ? '✏️ ویرایش دارایی' : '💎 افزودن دارایی', `<div class="form-grid">
    <div class="form-group full"><label class="form-label" for="asset-title">نام دارایی *</label><input class="form-input" id="asset-title" maxlength="120" value="${escapeHtml(asset.title || '')}" placeholder="مثلاً: دستگاه قهوه‌ساز"></div>
    <div class="form-group"><label class="form-label" for="asset-category">دسته</label><select class="form-select" id="asset-category">${options(Object.entries(ASSET_CATEGORIES).map(([key, [, label]]) => [key, label]), ASSET_CATEGORIES[asset.category] ? asset.category : id ? 'other' : 'equipment')}</select></div>
    <div class="form-group"><label class="form-label" for="asset-scope">مربوط به</label><select class="form-select" id="asset-scope">${options(scopeEntries, _assetScope(asset))}</select></div>
    <div class="form-group"><label class="form-label" for="asset-amount">ارزش تقریبی *</label>${_assetAmountHtml(asset.amount, currency)}</div>
    <div class="form-group"><label class="form-label" for="asset-currency">واحد پول</label><select class="form-select" id="asset-currency" onchange="_assetWords()">${currencyOptions(currency)}</select></div>
    <div class="form-group full">${calendarDateFieldHtml('asset-date', asset.valued_at || '', 'تاریخ ارزیابی')}</div>
    <div class="form-group full"><label class="form-label" for="asset-note">یادداشت (اختیاری)</label><textarea class="form-textarea" id="asset-note" rows="2" maxlength="500">${escapeHtml(asset.note || '')}</textarea></div>
  </div>`, [{ label: 'ذخیره', cls: 'btn-primary', action: `saveAsset('${_tpOnclickStr(String(id))}')` }, { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' }]);
  initDatePickers();
  _assetWords();
}
function openAssetPrice(id) {
  const asset = _assetById(id);
  if (!asset || !_assetReady() || (!_canSeePersonalAssets() && _assetScope(asset) === 'personal')) return;
  const currency = _moneyCurrency(asset.currency);
  openModal('به‌روزرسانی قیمت', `<p class="nw-note">${escapeHtml(asset.title || '')} · ارزش قبلی ${escapeHtml(_nwMoney(asset.amount, currency))}</p><div class="form-grid">
    <div class="form-group"><label class="form-label" for="asset-amount">ارزش امروز (${escapeHtml(currency)}) *</label>${_assetAmountHtml(asset.amount, currency)}</div>
    <div class="form-group">${calendarDateFieldHtml('asset-date', '', 'تاریخ ارزیابی')}</div></div>`,
  [{ label: 'ذخیره قیمت', cls: 'btn-primary', action: `saveAsset('${_tpOnclickStr(String(id))}', true)` }, { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' }]);
  initDatePickers();
  _assetWords();
}
// ورودی را می‌سنجد و ردیف کامل را برمی‌گرداند؛ متن یعنی خطا.
function _assetRow(old, input, now = new Date().toISOString()) {
  const next = { ...old, ...input };
  const title = String(next.title || '').trim().slice(0, 120);
  const date = parseJalali(next.valued_at);
  if (!title) return 'نام دارایی را بنویس';
  if (!(Number(next.amount) > 0) || !Number.isFinite(Number(next.amount))) return 'ارزش تقریبی باید بیشتر از صفر باشد';
  if (!date || date[1] < 1 || date[1] > 12 || date[2] < 1 || date[2] > _jalaliDaysInMonth(date[0], date[1])) return 'تاریخ ارزیابی درست نیست';
  if (_jalaliDayNum(next.valued_at) > _jalaliDayNum(_todayJalaliStr())) return 'تاریخ ارزیابی نمی‌تواند در آینده باشد';
  // اگر ساعت دستگاه عقب باشد هم ویرایش تازه از نسخه قبلی جدیدتر است.
  const stamp = old?.updated_at >= now ? new Date(Date.parse(old.updated_at) + 1).toISOString() : now;
  return { ...next, id: old?.id ?? _assetId(), title, category: ASSET_CATEGORIES[next.category] ? next.category : 'other', scope: _assetScope(next),
    amount: Number(next.amount), currency: _moneyCurrency(next.currency), valued_at: _formatJalali(...date), note: String(next.note || '').trim().slice(0, 500),
    created_at: old?.created_at || now, updated_at: stamp };
}
function _storeAsset(row) {
  _db.assets = (_db.assets || []).filter(item => String(item?.id) !== String(row.id)).concat(row);
  _enqueueDurableBusinessDelta('assets', row, 'upsert');
  _save(true, { urgent: true });
}
function saveAsset(id = '', priceOnly = false) {
  if (!_assetReady()) return;
  const allowPersonal = _canSeePersonalAssets();
  const old = id ? _assetById(id) : null;
  if (id && !old) { closeModal(); showToast('این دارایی روی دستگاه دیگری حذف شده است.', 'error'); return _paintNetWorth(_nwView.state); }
  if (!allowPersonal && old && _assetScope(old) === 'personal') { closeModal(); return; }
  const value = key => document.getElementById('asset-' + key)?.value || '';
  const scopeVal = allowPersonal ? value('scope') : 'business';
  const row = _assetRow(old, { amount: _receiptAmountNumber(value('amount')), valued_at: readCalendarDateField('asset-date'),
    ...(priceOnly ? {} : { title: value('title'), category: value('category'), scope: scopeVal, currency: value('currency'), note: value('note') }) });
  if (typeof row === 'string') { showToast(row, 'error'); return; }
  _storeAsset(row);
  closeModal();
  showToast(priceOnly ? 'قیمت به‌روز شد ✓' : 'دارایی ذخیره شد ✓', 'success');
  // ثبتی که در نمای باز دیده نمی‌شود، گم‌شده به نظر می‌رسد.
  if (_nwView.scope !== 'all' && _nwView.scope !== row.scope) _nwView.scope = row.scope;
  _paintNetWorth(_nwView.state);
}
async function deleteAsset(id) {
  const asset = _assetById(id);
  if (!asset || !_assetReady() || (!_canSeePersonalAssets() && _assetScope(asset) === 'personal') || !await tpConfirm(`«${asset.title || 'دارایی'}» حذف شود؟`)) return;
  return _tpUndoableDelete({ label: 'دارایی حذف شد', collections: ['assets'], refresh: () => _paintNetWorth(_nwView.state), run() {
    _recordDeletedItems('assets', id);
    _db.assets = _db.assets.filter(row => String(row?.id) !== String(id));
    _enqueueDurableBusinessDelta('assets', asset, 'delete');
    _save(true, { urgent: true });
    _paintNetWorth(_nwView.state);
  } });
}

// ── کپی و چاپ ──
function _netWorthText(report) {
  const line = key => `${NW_LABELS[key][1]}: ${_nwSum(report, key).join(' و ')}`;
  const label = NW_SCOPES.find(([key]) => key === report.scope)[1];
  return [`💎 ارزش خالص (${label}) — ${DateService.disp(report.today)}`,
    ...report.totals.map(total => _nwMoney(total.net, total.currency) + (report.scope === 'personal' ? ''
      : `\nکل دارایی‌ها ${_nwMoney(total.assets, total.currency)} − کل بدهی‌ها ${_nwMoney(total.debts, total.currency)}`)),
    ...(report.scope === 'personal' ? [] : ['دارایی‌های جاری\n' + ['cash', 'stock', 'cheques', 'receivables'].map(line).join('\n')]),
    'دارایی‌های ثابت و سرمایه‌ای: ' + _nwSum(report, 'fixed').join(' و ') + report.fixed.map(row => `\n- ${row.title}: ${_nwMoney(row.amount, _moneyCurrency(row.currency))}`).join(''),
    ...(report.scope === 'personal' ? [] : ['بدهی‌ها\n' + ['payables', 'chequesOut', 'loans'].map(line).join('\n')]),
    ..._nwNotes(report)].join('\n\n');
}
function _nwVisibleReport() {
  if (_canSeeNetWorth() && _nwView.report && _nwView.workspace === window._activeDBKey) return _nwView.report;
}
function copyNetWorth() {
  const report = _nwVisibleReport();
  if (report) copyToClipboard(_netWorthText(report), 'خلاصه ارزش خالص کپی شد');
}
function _netWorthPrintHtml(report) {
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>ارزش خالص</title>
    <style>@page{size:A4;margin:14mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    body{font:11pt/1.7 Vazirmatn,Tahoma,sans-serif;color:#142536;margin:0}h1{font-size:16pt;margin:0 0 4mm}h2{font-size:13pt;margin:0}h3{font-size:12pt;margin:0}p,ul{margin-block:1mm;padding:0}
    header{display:flex;justify-content:space-between;gap:4mm;align-items:baseline;border-block-end:1px solid #bbb;margin-block:5mm 2mm}
    .nw-total strong{font-size:18pt}.nw-row{display:flex;gap:3mm;padding-block:2mm;border-block-end:1px solid #ddd;break-inside:avoid}.nw-main{flex:1;min-width:0;overflow-wrap:anywhere}
    .nw-main small{display:block;font-size:9pt;color:#455}.nw-amount b{display:block;white-space:nowrap}.nw-note{font-size:9pt;color:#455}
    .nw-bar{display:flex;gap:2px;height:5mm}.nw-seg{flex-basis:0;min-width:2px}.nw-legend{display:flex;flex-wrap:wrap;gap:1mm 5mm;list-style:none;font-size:9pt}.nw-legend i{display:inline-block;width:3mm;height:3mm;margin-inline-end:1mm}.nw-legend b{margin-inline-start:1mm}
    .is-cash{background:#7c6af7}.is-stock{background:#0d9488}.is-cheques{background:#d97706}.is-receivables{background:#3b82f6}.is-fixed{background:#db2777}</style></head>
    <body><h1>${escapeHtml(META?.appTitle || 'TeamPulse')}</h1>${_nwHeroHtml(report)}${_nwSectionsHtml(report, true)}</body></html>`;
}
function printNetWorth() {
  const report = _nwVisibleReport();
  if (!report) return;
  const popup = window.open('', '_blank');
  if (!popup) return showToast('مرورگر پنجره چاپ را مسدود کرد', 'error');
  popup.opener = null;
  popup.document.write(_netWorthPrintHtml(report));
  popup.document.close();
  popup.focus();
  popup.print();
}

// ── انتقال انتخابی از فایل پشتیبان ─────────────────────────────────────
// _sbiBuild فقط حساب می‌کند چه چیزی اضافه، عوض یا حذف می‌شود و به _db دست نمی‌زند؛ پیش‌نمایش و ثبت هر دو از همان می‌آیند.
// ثبت و همگام‌سازی همان مسیر «انتقال از نرم‌افزار قبلی» است (صف ردیف‌ها + _importPushToServer)، نه جایگزینی کل سند.
const SBI_SECTIONS = [
  { key: 'catalog', icon: '📦', title: 'کالاها و خدمات', parts: [['package_types', 'مورد']], money: true },
  { key: 'people', icon: '👥', title: 'مشتریان و تأمین‌کنندگان', parts: [['students', 'نفر'], ['families', 'حساب مشترک']] },
  { key: 'knowledge', icon: '💡', title: 'مرکز دانش و یادداشت‌ها', parts: [['instructions', 'پوشه و یادداشت'], ['guide_categories', 'دسته راهنما'], ['guide_items', 'راهنما']] },
  { key: 'settings', icon: '⚙️', title: 'تنظیمات کسب‌وکار و حساب‌های مالی', parts: [['settings', 'تنظیم'], ['financial_accounts', 'حساب مالی']], money: true },
  { key: 'assets', icon: '💎', title: 'دارایی‌های ثابت و سرمایه‌ای', parts: [['assets', 'دارایی']], money: true },
  { key: 'staff', icon: '🧑‍💼', title: 'پرسنل و نقش‌ها', parts: [['staff', 'نفر'], ['staff_roles', 'نقش']], money: true },
  { key: 'work', icon: '✅', title: 'کارها، اهداف و عادت‌ها', parts: [['todos', 'کار'], ['goals', 'هدف'], ['habits', 'عادت'], ['habit_logs', 'تیک عادت']] },
  { key: 'sales', icon: '🛒', title: 'فروش‌ها، فاکتورها و دریافت‌ها', parts: [['packages', 'فروش'], ['invoices', 'فاکتور'], ['payments', 'دریافت'], ['wallet_tx', 'گردش کیف پول']], needs: ['catalog', 'people'], tx: true, money: true },
  { key: 'costs', icon: '💸', title: 'هزینه‌ها و خریدها', parts: [['expenses', 'هزینه و پرداخت'], ['purchases', 'خرید'], ['expense_reminders', 'هزینه تکراری']], needs: ['catalog', 'people'], tx: true, money: true },
  { key: 'notes', icon: '📝', title: 'جلسات و یادآوری‌ها', parts: [['sessions', 'جلسه'], ['reminders', 'یادآوری']], needs: ['people'], tx: true, money: true },
];
// پدر همیشه پیش از فرزند، تا هنگام بررسی فرزند شناسه تازه پدر معلوم باشد.
const SBI_ORDER = ['families', 'package_types', 'financial_accounts', 'assets', 'staff_roles', 'staff', 'students', 'guide_categories', 'guide_items', 'instructions',
  'goals', 'habits', 'habit_logs', 'todos', 'packages', 'purchases', 'payments', 'invoices', 'expenses', 'wallet_tx', 'sessions', 'reminders', 'expense_reminders'];
const SBI_REFS = { student_id: 'students', supplier_id: 'students', handoff_supplier_id: 'students', family_id: 'families', type_id: 'package_types',
  staff_id: 'staff', assignee_id: 'staff', reviewer_id: 'staff', todo_reviewer_id: 'staff', role_id: 'staff_roles', account_id: 'financial_accounts',
  package_id: 'packages', form_package_id: 'packages', payment_id: 'payments', form_payment_id: 'payments', purchase_id: 'purchases', expense_id: 'expenses',
  supplier_payment_id: 'expenses', goal_id: 'goals', habit_id: 'habits', reminder_id: 'reminders', session_id: 'sessions', category_id: 'guide_categories',
  recurrence_parent_id: 'todos', recurring_parent_id: 'todos', parent_todo_id: 'todos', root: 'todos' };
// ردیفی که این ارجاعش پیدا نشود اصلاً وارد نمی‌شود، تا داده یتیم ساخته نشود.
const SBI_REQUIRED = { packages: ['student_id'], payments: ['student_id'], wallet_tx: ['student_id'], sessions: ['student_id'], purchases: ['supplier_id'],
  habit_logs: ['habit_id'], expense_reminders: ['expense_id'], reminders: ['student_id', 'package_id'] };
// رمز، توکن، شناسه کاربر، اتصال بیرونی و نشانه‌های ورود اکسل هیچ‌وقت کپی نمی‌شوند.
const SBI_SECRET_KEY = /token|passw|secret|credential|api_?key|refresh|(?:^|_)(?:jwt|otp)|^(?:gcal|gdrive|bale|push)_/i;
const SBI_DROP_KEYS = new Set(['owner_id', 'user_id', 'owner_account_id', 'account_email', 'assignee_email', 'created_by', 'created_by_name', 'updated_by', 'reviewed_by',
  'approved_by', 'returned_by', 'completed_by', 'done_by', 'completion_answered_by', 'shared_with', 'sharedWith', 'import_batch', 'import_batch_id', 'import_source',
  'party_claim_id', 'link_id', 'monthly_id', 'staff_payment_id', 'profile_id', 'source_quote_id', 'converted_invoice_id', 'invoice_id', 'eval_form_id', 'eval_period_id',
  'case_form_id', 'field_times', 'backup_ref']);
const SBI_FILE_KEYS = new Set(['attachments', 'receipts', 'report_attachments', 'vision_assets']);
const SBI_TERMS = ['entitySingular', 'entityPlural', 'sessionSingular', 'sessionPlural'];
const SBI_META = ['jobId', 'modules', 'automation', 'message_templates', 'voiceGlossary', 'archive_stale_days', 'customer_level_by', 'customer_table_columns', 'tx_columns', 'earner_custom', 'finance_policy'];
const SBI_RECEIPT = ['store_name', 'phone', 'address', 'footer', 'account_name', 'card', 'iban', 'show_card', 'show_iban'];
const SBI_NOT_MOVED = { topics: 'موضوع‌های پرونده', key_events: 'رویدادهای مهم', case_forms: 'فرم‌های پرونده', staff_payments: 'پرداخت‌های پرسنل', partner_jobs: 'سهم و امتیاز همکاران', register_closings: 'بستن‌های صندوق', staff_monthly: 'حقوق ماهانه',
  staff_adjustments: 'پاداش و جریمه', staff_reminders: 'یادآوری حقوق', loans: 'وام‌ها', account_transfers: 'انتقال بین حساب‌ها', financial_budgets: 'بودجه‌ها', team_members: 'دسترسی هم‌تیمی‌ها' };

// نام مشتری در هر حساب همان واژه خود کاربر است (شاگرد، مراجع، …).
const _sbiTitle = section => (section.key === 'people' ? `${_entityWordPlain(true)} و تأمین‌کنندگان` : section.title);
const _sbiRows = (data, key) => (Array.isArray(data?.[key]) ? data[key].filter(row => row && typeof row === 'object' && row.id != null) : []);
const _sbiBlank = value => value == null || value === '';
const _sbiFullName = row => _serviceLabelKey([row?.name, row?.lname].filter(Boolean).join(' '));
const _sbiPhones = row => _tpPhoneCanonical(row?.phone).split('، ').filter(phone => phone.replace(/\D/g, '').length >= 7);
// نشانه اصل ردیف: ورود دوباره همان فایل، یا فایل پشتیبان خود همین حساب، فروش و دریافت را دو برابر نمی‌کند.
function _sbiOrigin(row) {
  if (row.backup_ref) return String(row.backup_ref);
  if (row.created_at) return row.id + '|' + row.created_at;
  const when = row.date_jalali || row.start_date || row.date || row.due_date_jalali;
  return when ? [row.id, when, row.amount ?? row.total_amount ?? row.delta ?? ''].join('|') : '';
}

// خود سند، یا داخل data، یا خروجی سرور (app_data و workspaces).
function _sbiReadDocument(raw) {
  const plain = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : null);
  const root = plain(raw);
  const main = Array.isArray(root?.workspaces) ? root.workspaces.find(row => row?.id === 'default') || root.workspaces[0] : null;
  const known = [...SBI_ORDER, 'team_members'];
  for (const doc of [root, plain(root?.data), plain(root?.data?.data), plain(root?.app_data), plain(root?.data?.app_data), plain(main?.data)]) {
    if (!doc || !known.some(key => Array.isArray(doc[key]))) continue;
    if (known.some(key => doc[key] != null && !Array.isArray(doc[key]))) continue;
    return doc;
  }
  return null;
}

function _sbiSettingsCount(src) {
  const meta = src.meta && typeof src.meta === 'object' ? src.meta : {};
  return (SBI_TERMS.some(key => meta[key] && meta[key] !== DEFAULT_META[key]) ? 1 : 0)
    + SBI_META.filter(key => !_sbiBlank(meta[key]) && key !== 'archive_stale_days' && key !== 'automation').length
    + (src.invoice_settings && Object.keys(src.invoice_settings).length ? 1 : 0);
}
function _sbiCounts(src) {
  return Object.fromEntries(SBI_SECTIONS.map(section => [section.key, section.parts.map(([key, label]) =>
    ({ key, label, n: key === 'settings' ? _sbiSettingsCount(src) : _sbiRows(src, key).length })).filter(part => part.n)]));
}
// بخشی که موقع گرفتن پشتیبان روی آن دستگاه باز نشده بود؛ «خالی» نیست، پس در حالت جایگزینی هم چیزی را پاک نمی‌کند.
function _sbiMissing(src) {
  if (!Array.isArray(src._loadedParts) || !Array.isArray(src._availableParts)) return new Set();
  return new Set(SBI_ORDER.filter(key => src._availableParts.includes(key) && !src._loadedParts.includes(key) && !_sbiRows(src, key).length));
}
const _sbiCurrency = data => String(data?.meta?.mainCurrency || 'تومان');

// بخش لازم خودکار تیک می‌خورد؛ با برداشتن تیک یک بخش، بخش‌های وابسته به آن هم برداشته می‌شوند.
function _sbiPick(picked, key, on) {
  const next = new Set(picked);
  if (on) [key, ...(SBI_SECTIONS.find(section => section.key === key)?.needs || [])].forEach(item => next.add(item));
  else {
    next.delete(key);
    SBI_SECTIONS.filter(section => section.needs?.includes(key)).forEach(section => next.delete(section.key));
  }
  return next;
}

function _sbiMatcher(key, rows, maps) {
  const origin = new Map(rows.map(row => [_sbiOrigin(row), row]).filter(([ref]) => ref));
  const index = (keysOf, list = rows) => {
    const map = new Map();
    list.forEach(row => keysOf(row).filter(Boolean).forEach(item => { if (!map.has(item)) map.set(item, row); }));
    return map;
  };
  const by = keysOf => { const map = index(keysOf); return row => keysOf(row).map(item => item && map.get(item)).find(Boolean); };
  let natural = () => null;
  if (key === 'package_types') {
    const code = _catalogCodeIndex(rows), label = by(row => [_serviceMergeKey(row.label)]);
    natural = row => code(row.sku, row.barcode).item || label(row);
  } else if (key === 'students' || key === 'staff') {
    const phone = by(_sbiPhones), name = by(row => [_sbiFullName(row)]);
    natural = row => phone(row) || name(row);
  } else if (key === 'families') natural = by(row => [_serviceLabelKey(row.name)]);
  else if (key === 'staff_roles') natural = by(row => [_serviceMergeKey(row.label)]);
  else if (key === 'financial_accounts') natural = by(row => [_serviceLabelKey(row.name) && _serviceLabelKey(row.name) + '|' + (row.type || 'other')]);
  else if (key === 'assets') natural = by(row => [_serviceLabelKey(row.title) && [_serviceLabelKey(row.title), row.category || 'other', row.scope || 'business'].join('|')]);
  else if (key === 'goals' || key === 'habits') natural = by(row => [_serviceLabelKey(row.title)]);
  else if (key === 'habit_logs') natural = (row, moved) => rows.find(item => String(item.habit_id) === String(moved.habit_id) && item.date === row.date);
  else if (key === 'todos') {
    const same = row => [_serviceLabelKey(row.title), row.date_jalali || row.scheduled_date || '', row.time || '', row.assignee_id ?? ''].join('|');
    const map = index(row => [row.title && same(row)]);
    natural = (row, moved) => row.title && map.get(same(moved));
  } else if (['instructions', 'guide_categories', 'guide_items'].includes(key)) {
    // پوشه هم‌نام در همان جا یکی است؛ یادداشت فقط وقتی تکراری است که متنش هم یکی باشد.
    const folder = row => row.type === 'category' || row.type === 'kcategory' || key === 'guide_categories';
    const same = row => [row.parent_id ?? '', row.category_id ?? '', row.type || '', _serviceLabelKey(row.title || row.name || row.label), folder(row) ? '' : (row.content || '') + '\u001f' + (row.extra_note || '')].join('\u001e');
    const map = index(row => [row.type === 'kcategory' && row.kcat_key ? 'k|' + row.kcat_key : '', same(row)]);
    natural = (row, moved) => (row.type === 'kcategory' && row.kcat_key && map.get('k|' + row.kcat_key)) || map.get(same(moved));
  }
  return (row, moved) => origin.get(_sbiOrigin(row)) || natural(row, moved) || null;
}

// پوشه بالاتر پیش از زیرپوشه؛ پدر گمشده یا حلقه یعنی ریشه.
function _sbiTreeOrder(rows) {
  const byId = new Map(rows.map(row => [String(row.id), row]));
  const done = new Set(), out = [];
  const visit = (row, path) => {
    const id = String(row.id);
    if (done.has(id)) return;
    const parent = byId.get(String(row.parent_id));
    if (parent && !path.has(String(row.parent_id))) visit(parent, new Set([...path, id]));
    if (!done.has(id)) { done.add(id); out.push(row); }
  };
  rows.forEach(row => visit(row, new Set([String(row.id)])));
  return out;
}

function _sbiBuild(src, dst, { sections, mode = 'merge', zeroStock = false, now = new Date().toISOString(), batch = '', nextId, userId = '' }) {
  const replace = mode === 'replace';
  const counts = _sbiCounts(src);
  // بخشی که فقط به‌خاطر وابستگی تیک خورده و در فایل خالی است، در حالت جایگزینی نباید چیزی را پاک کند.
  const picked = new Set(sections.filter(key => counts[key]?.length));
  const chosen = new Set(SBI_SECTIONS.filter(section => picked.has(section.key)).flatMap(section => section.parts.map(([key]) => key)));
  const maps = Object.fromEntries(SBI_ORDER.map(key => [key, new Map()]));
  const add = {}, update = {}, remove = {}, stock = [], wallet = new Map(), scalars = {};
  const report = { add: {}, dup: {}, update: {}, remove: {}, kept: {}, orphan: 0, files: 0, finalInvoices: 0, sameName: [] };
  const count = (group, key, n = 1) => { report[group][key] = (report[group][key] || 0) + n; };
  const aliases = new Map((Array.isArray(src.service_type_aliases) ? src.service_type_aliases : []).filter(row => row?.merged_into_id != null).map(row => [String(row.id), String(row.merged_into_id)]));
  const knownFiles = new Set(JSON.stringify(SBI_ORDER.filter(key => ['instructions', 'expenses', 'sessions', 'todos', 'goals'].includes(key)).map(key => dst[key] || [])).match(/"f_[\w-]+"/g) || []);
  const invoices = new Map(_sbiRows(src, 'invoices').map(row => [String(row.id), row]));

  const lookup = (key, id) => {
    if (_sbiBlank(id)) return null;
    let ref = String(id);
    if (key === 'package_types') for (let i = 0; i < 20 && !maps[key].has(ref) && aliases.has(ref); i++) ref = aliases.get(ref);
    return maps[key].get(ref) ?? null;
  };
  const clean = value => {
    if (Array.isArray(value)) return value.map(clean);
    if (!value || typeof value !== 'object') return typeof value === 'string' && /^\/?api\/files\//.test(value) ? '' : value;
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (SBI_SECRET_KEY.test(key) || SBI_DROP_KEYS.has(key)) continue;
      if (SBI_FILE_KEYS.has(key) && Array.isArray(item)) {
        // خود فایل داخل پشتیبان نیست و حساب دیگر اجازه دیدنش را ندارد؛ فقط آنچه همراه متن آمده می‌ماند.
        const kept = item.filter(file => file && (/^data:|^https?:/.test(String(file.data || file.src || '')) || knownFiles.has(JSON.stringify(String(file.file_id || file.id || '')))));
        report.files += item.length - kept.length;
        out[key] = clean(kept);
      } else out[key] = SBI_REFS[key] && (typeof item !== 'object' || item === null) ? lookup(SBI_REFS[key], item) : clean(item);
    }
    return out;
  };
  // فروشِ فاکتور قطعی به شکل فروش معمولی می‌آید: شماره و خود فاکتور قطعی را فقط سرور می‌سازد.
  const shape = (key, row, id) => {
    const files = report.files;
    const out = clean(row);
    if (id === undefined) report.files = files;
    if (key === 'instructions' || key === 'guide_categories' || key === 'guide_items') out.parent_id = lookup(key, row.parent_id);
    if (key === 'instructions' && out.parent_id == null && row.type !== 'kcategory' && !out.staff_id) out.parent_id = publicFolder();
    if (key === 'instructions' && /@/.test(out.author || '')) out.author = '';
    if (key === 'package_types') {
      if (id !== undefined) out.key = 'pt' + id;
      delete out.stock_qty;
      if (row.track_stock === true) { out.track_stock_since = now; out.stock_qty = 0; } else delete out.track_stock_since;
    }
    if (key === 'todos') {
      Object.assign(out, { owner_id: userId || 'local-owner', created_by: userId || 'local-owner', created_by_name: '', assignee_email: '', shared_with: [], sync_gcal: false, gcal_event_id: null, gcal_calendar_id: null });
      if (out.source === 'google_calendar') out.source = '';
      if (out.assignee_id == null && out.visibility === 'assignee') out.visibility = 'private';
    }
    if (key === 'habit_logs' && id !== undefined) out.id = out.habit_id + '__' + out.date;
    if (['packages', 'payments', 'expenses', 'purchases', 'reminders', 'assets'].includes(key) && !out.currency) out.currency = _sbiCurrency(src);
    if (key === 'packages' && row.invoice_id) {
      const number = invoices.get(String(row.invoice_id))?.number;
      out.note = [out.note, 'از فاکتور ' + (number || 'قطعی') + ' حساب قبلی'].filter(Boolean).join(' · ');
    }
    if (key === 'payments' && Array.isArray(row.allocations)) {
      delete out.allocations;
      const invoice = row.allocations.length === 1 ? invoices.get(String(row.allocations[0]?.invoice_id)) : null;
      const amount = Number(row.cheque?.amount ?? row.amount);
      if (out.package_id == null && invoice?.package_ids?.length === 1 && Number(row.allocations[0].amount) === amount) out.package_id = lookup('packages', invoice.package_ids[0]);
    }
    if (key === 'expenses' && (row.source === 'staff_payment' || (row.source === 'supplier_payment' && out.supplier_id == null))) out.source = '';
    if (key === 'expenses' && out.source === 'supplier_payment' && out.supplier_payment_id == null && id !== undefined) out.supplier_payment_id = id;
    if (key === 'expenses' && out.cheque_handoff && out.cheque_handoff.payment_id == null) delete out.cheque_handoff;
    if (key === 'reminders' && row.cheque_record_id != null) out.cheque_record_id = lookup(row.cheque_collection === 'expenses' ? 'expenses' : 'payments', row.cheque_record_id);
    if (key === 'invoices') {
      const text = value => (value == null ? '' : String(value));
      return { type: 'sale', status: 'draft', student_id: text(out.student_id), date_jalali: out.date_jalali || '', due_date_jalali: out.due_date_jalali || '', currency: out.currency || _sbiCurrency(src),
        discount: Number(out.discount) || 0, initial_payment: Number(out.initial_payment) || 0, payment_method: out.payment_method || '', ...(out.cheque ? { cheque: out.cheque } : {}),
        account_id: text(out.account_id), internal_note: out.internal_note || '', description: out.description || '', created_at: row.created_at || now,
        lines: (out.lines || []).map(line => ({ type_id: text(line.type_id), name: line.name || '', unit_label: line.unit_label || '', unit: line.unit || 'count', quantity: String(line.quantity ?? 1), unit_price: Number(line.unit_price) || 0, discount: Number(line.discount) || 0 })) };
    }
    return out;
  };
  // صفحه مرکز دانش در ریشه فقط دسته‌ها را نشان می‌دهد؛ پوشه بی‌دسته حساب قدیمی زیر «عمومی» می‌رود تا دیده شود.
  const publicFolder = () => {
    const rows = [...(dst.instructions || []), ...(add.instructions || [])].filter(row => row?.type === 'kcategory');
    return (rows.find(row => row.kcat_key === 'public') || rows[0])?.id ?? null;
  };

  const todo = [];
  for (const key of SBI_ORDER) {
    const target = _sbiRows(dst, key);
    let rows = _sbiRows(src, key);
    if (!rows.length) continue;
    if (['instructions', 'guide_categories', 'guide_items'].includes(key)) rows = _sbiTreeOrder(rows);
    const match = _sbiMatcher(key, target, maps);
    const matched = new Set(), used = new Set();
    for (const row of rows) {
      if (key === 'invoices' && (row.status === 'final' || row.status === 'void')) { if (chosen.has(key)) report.finalInvoices++; continue; }
      const lost = (SBI_REQUIRED[key] || []).some(field => !_sbiBlank(row[field]) && lookup(SBI_REFS[field], row[field]) == null)
        || (key === 'wallet_tx' && _sbiBlank(row.student_id))
        || (key === 'reminders' && row.cheque_record_id != null && lookup(row.cheque_collection === 'expenses' ? 'expenses' : 'payments', row.cheque_record_id) == null);
      const old = lost ? null : match(row, shape(key, row));
      if (old) {
        maps[key].set(String(row.id), old.id);
        if (!chosen.has(key)) continue;
        if (key === 'students') {
          const mine = _sbiPhones(row), theirs = _sbiPhones(old);
          if (mine.length && theirs.length && !mine.some(phone => theirs.includes(phone))) report.sameName.push([row.name, row.lname].filter(Boolean).join(' '));
        }
        if (!replace || matched.has(String(old.id))) { count('dup', key); continue; }
        matched.add(String(old.id));
        todo.push({ key, row, old });
        continue;
      }
      if (!chosen.has(key)) continue;
      if (lost) { report.orphan++; continue; }
      if (key === 'habit_logs' && used.has(lookup('habits', row.habit_id) + '|' + row.date)) continue;
      used.add(key === 'habit_logs' && lookup('habits', row.habit_id) + '|' + row.date);
      const id = key === 'habit_logs' ? lookup('habits', row.habit_id) + '__' + row.date : key === 'invoices' ? crypto.randomUUID() : nextId(key);
      maps[key].set(String(row.id), id);
      const item = { key, row, id };
      todo.push(item);
      // پوشه تازه باید همین حالا دیده شود تا زیرپوشه‌ها جایش را پیدا کنند.
      if (key === 'instructions' && row.type === 'kcategory') (add.instructions ||= []).push(item.made = { id });
      if (item.made) Object.assign(item.made, { type: 'kcategory', kcat_key: row.kcat_key });
    }
  }
  // دور دوم: همه شناسه‌ها معلوم‌اند و ارجاع‌های رو به جلو (مثل اقدام جلسه به یادآوری) هم درست می‌شوند.
  for (const { key, row, old, id, made } of todo) {
    if (old) {
      const next = { ...old, ...shape(key, row, old.id), id: old.id, updated_at: now };
      if (old.created_at) next.created_at = old.created_at;
      if (key === 'package_types') {
        if (old.track_stock === true) Object.assign(next, { track_stock: true, stock_qty: old.stock_qty, track_stock_since: old.track_stock_since });
        if (next.track_stock === true) stock.push({ id: old.id, qty: zeroStock ? 0 : _stockQty(row.track_stock === true ? row.stock_qty : old.stock_qty) });
      }
      if (key === 'students') Object.assign(next, { wallet: old.wallet, wallet_base: old.wallet_base });
      (update[key] ||= []).push(next);
      count('update', key);
      continue;
    }
    const next = { id, ...shape(key, row, id) };
    if (key !== 'habit_logs') next.id = id;
    // همه ردیف‌های آمده نشانه دارند تا سرور هنگام برگشت به نسخه قبل، آن‌ها را از دستگاه‌های دیگر هم بردارد.
    next.backup_ref = _sbiOrigin(row) || batch + '|' + row.id;
    next.updated_at = now;
    if (key === 'package_types' && next.track_stock === true && !zeroStock) stock.push({ id, qty: _stockQty(row.stock_qty) });
    if (key === 'students') {
      // مانده کیف پول از گردش‌ها ساخته می‌شود؛ بدون بخش فروش‌ها، مانده آزمایشی هم نمی‌آید.
      const moves = _sbiRows(src, 'wallet_tx').filter(tx => String(tx.student_id) === String(row.id)).reduce((sum, tx) => sum + (Number(tx.delta) || 0), 0);
      next.wallet_base = chosen.has('wallet_tx') ? Math.round(((Number(row.wallet) || 0) - moves) * 100) / 100 : 0;
      next.wallet = next.wallet_base;
    }
    if (made) Object.assign(made, next);
    else (add[key] ||= []).push(next);
    count('add', key);
  }
  (add.wallet_tx || []).forEach(tx => wallet.set(String(tx.student_id), (wallet.get(String(tx.student_id)) || 0) + (Number(tx.delta) || 0)));
  if (chosen.has('financial_accounts')) Object.assign(scalars, _sbiSettings(src, dst, replace, clean));
  if (chosen.has('students')) for (const key of ['archive_columns', 'archive_categories', 'archive_relationship_statuses']) {
    const mine = Array.isArray(dst[key]) ? dst[key] : [];
    const extra = (Array.isArray(src[key]) ? src[key] : []).filter(item => typeof item === 'string' && item && !mine.includes(item));
    if (extra.length) scalars[key] = [...mine, ...extra];
  }
  if (replace) _sbiRemovals(src, dst, { chosen, update, add, remove, wallet, count });
  return { add, update, remove, stock, wallet, scalars, report, batch };
}

function _sbiSettings(src, dst, replace, clean) {
  const from = src.meta && typeof src.meta === 'object' ? src.meta : {}, mine = dst.meta || {}, meta = {}, out = {};
  if (SBI_TERMS.every(key => from[key]) && (replace || SBI_TERMS.every(key => !mine[key] || mine[key] === DEFAULT_META[key]))) SBI_TERMS.forEach(key => { meta[key] = String(from[key]).slice(0, 60); });
  for (const key of SBI_META) {
    if (_sbiBlank(from[key])) continue;
    const value = clean(from[key]);
    if (key === 'modules') meta.modules = replace ? { ...mine.modules, ...value } : { ...value, ...mine.modules };
    else if (key === 'message_templates') {
      const have = new Set((mine[key] || []).map(row => _serviceLabelKey(row?.title)));
      const extra = (Array.isArray(value) ? value : []).filter(row => row?.title && row.body && !have.has(_serviceLabelKey(row.title)));
      if (extra.length) meta[key] = [...(mine[key] || []), ...extra];
    } else if (key === 'finance_policy') {
      const policy = sanitizeFinancePolicy(value);
      if (policy && (replace || !mine[key])) meta[key] = policy;
    } else if (replace || _sbiBlank(mine[key])) meta[key] = value;
  }
  if (Object.keys(meta).some(key => JSON.stringify(meta[key]) !== JSON.stringify(mine[key]))) out.meta = { ...mine, ...meta };
  // مشخصات فیش یکجا می‌آید یا اصلاً نمی‌آید؛ وگرنه نام یک فروشگاه با شماره کارت دیگری روی فیش می‌نشست.
  const receipt = Object.fromEntries(SBI_RECEIPT.filter(key => !_sbiBlank(src.invoice_settings?.[key])).map(key => [key, src.invoice_settings[key]]));
  if (Object.keys(receipt).length && (replace || !Object.keys(dst.invoice_settings || {}).length)) out.invoice_settings = receipt;
  return out;
}

// حالت جایگزینی: ردیفی که در فایل نیست حذف می‌شود، مگر بخش دیگری که دست نمی‌خورد به آن وصل باشد یا به فاکتور قطعی تعلق داشته باشد.
function _sbiRemovals(src, dst, { chosen, update, add, remove, wallet, count }) {
  const locked = _sbiRows(dst, 'invoices').filter(row => row.status && row.status !== 'draft');
  const lockedIds = new Set(locked.map(row => String(row.id)));
  const lockedPackages = new Set(locked.flatMap(row => (row.package_ids || []).map(String)));
  const gone = Object.fromEntries(SBI_ORDER.map(key => [key, new Set()]));
  const protect = {
    invoices: row => lockedIds.has(String(row.id)),
    packages: row => !!row.invoice_id || lockedPackages.has(String(row.id)),
    payments: row => lockedPackages.has(String(row.package_id)) || (row.allocations || []).some(part => lockedIds.has(String(part?.invoice_id))),
    reminders: row => !!row.invoice_id || lockedPackages.has(String(row.package_id)),
    expenses: row => row.source === 'staff_payment' || row.staff_payment_id != null,
  };
  // پوشه‌ای که یادداشت‌های فایل زیرش رفته‌اند می‌ماند.
  const parents = new Map(_sbiRows(dst, 'instructions').map(row => [String(row.id), row.parent_id]));
  const holders = new Set();
  [...(add.instructions || []), ...(update.instructions || [])].forEach(row => {
    for (let id = row.parent_id; id != null && !holders.has(String(id)); id = parents.get(String(id))) holders.add(String(id));
  });
  protect.instructions = row => holders.has(String(row.id));
  const missing = _sbiMissing(src);
  const used = target => {
    const ids = new Set();
    const read = (value, own) => {
      if (Array.isArray(value)) return value.forEach(item => read(item, own));
      if (!value || typeof value !== 'object') return;
      for (const [field, item] of Object.entries(value)) {
        if (item && typeof item === 'object') read(item, own);
        else if (!_sbiBlank(item) && (SBI_REFS[field] === target || (target === 'financial_accounts' && /^(?:from|to)_account_id$/.test(field)))) ids.add(String(item));
      }
    };
    const updated = key => new Map((update[key] || []).map(row => [String(row.id), row]));
    for (const [key, rows] of Object.entries(dst)) {
      // فروش فقط با دریافتی که می‌ماند نگه داشته می‌شود؛ یادآوری‌اش پایین‌تر همراهش حذف می‌شود.
      if (!Array.isArray(rows) || key === target || (target === 'packages' && key !== 'payments') || key === 'stock_moves' || key === 'todo_history' || key === 'service_type_aliases') continue;
      const fresh = updated(key);
      rows.forEach(row => { if (row && !gone[key]?.has(String(row.id))) read(fresh.get(String(row.id)) || row); });
    }
    if (target === 'students') Object.entries(dst.eval_forms || {}).forEach(([id, forms]) => { if (forms?.length) ids.add(id); });
    return ids;
  };
  // فرزند پیش از پدر: مشتری وقتی حذف می‌شود که هیچ فروش مانده‌ای نداشته باشد.
  for (const key of [...SBI_ORDER].reverse()) {
    if (!chosen.has(key) || missing.has(key)) continue;
    const stay = new Set((update[key] || []).map(row => String(row.id)));
    const linked = used(key);
    for (const row of _sbiRows(dst, key)) {
      const id = String(row.id);
      if (stay.has(id) || gone[key].has(id)) continue;
      if (protect[key]?.(row) || linked.has(id)) { count('kept', key); continue; }
      gone[key].add(id);
    }
  }
  // همان کاری که حذف یک فروش در برنامه می‌کند: یادآوری همان فروش یا چک هم می‌رود.
  _sbiRows(dst, 'reminders').forEach(row => {
    if (gone.packages.has(String(row.package_id)) || (row.source === 'cheque_due' && gone[row.cheque_collection]?.has(String(row.cheque_record_id)))) gone.reminders.add(String(row.id));
  });
  if (update.reminders) update.reminders = update.reminders.filter(row => !gone.reminders.has(String(row.id)));
  for (const key of SBI_ORDER) {
    if (!gone[key].size) continue;
    remove[key] = _sbiRows(dst, key).filter(row => gone[key].has(String(row.id)));
    count('remove', key, remove[key].length);
  }
  (remove.wallet_tx || []).forEach(tx => wallet.set(String(tx.student_id), (wallet.get(String(tx.student_id)) || 0) - (Number(tx.delta) || 0)));
}

function _sbiCommit(plan) {
  const now = new Date().toISOString();
  for (const key of SBI_ORDER) {
    const gone = plan.remove[key] || [], fresh = new Map((plan.update[key] || []).map(row => [String(row.id), row]));
    if (!gone.length && !fresh.size && !plan.add[key]?.length) continue;
    const ids = new Set(gone.map(row => String(row.id)));
    if (gone.length) {
      if (key === 'todos') {
        _rememberDeletedTodos([...ids]);
        gone.forEach(row => { if (row.gcal_event_id && _gcal.enabled) _gcal.deleteEvent(row.gcal_event_id, row.gcal_calendar_id); });
      } else _recordDeletedItems(key, [...ids]);
      // سرور حذف گروهی بی‌نشانه را «پاک شدن ناگهانی» می‌داند و رد می‌کند؛ این نشانه فقط همین ردیف‌ها را مجاز می‌کند.
      _recordDeletedItems('selective_replace', [...ids].map(id => key + '|' + id));
      if (BUSINESS_PAGINATED_KEYS.includes(key)) _enqueueDurableBusinessDeltas(key, gone, 'delete');
    }
    _db[key] = (Array.isArray(_db[key]) ? _db[key] : []).filter(row => !ids.has(String(row?.id))).map(row => {
      const next = fresh.get(String(row?.id));
      if (!next) return row;
      if (key === 'students') _stampStudentEdit(next, _studentBeforeEdit(row));
      return next;
    }).concat(plan.add[key] || []);
  }
  const touched = new Set([...(plan.update.students || []), ...(plan.add.students || [])]);
  const suppliers = new Set([...(plan.add.purchases || []), ...(plan.add.expenses || [])].map(row => row.supplier_id).filter(id => id != null).map(String));
  _db.students.forEach(row => {
    const delta = plan.wallet.get(String(row?.id));
    const supplier = suppliers.has(String(row?.id)) && !_partyRoles(row).is_supplier;
    if (!delta && !supplier) return;
    if (delta) row.wallet = Math.round(((Number(row.wallet) || 0) + delta) * 100) / 100;
    if (supplier) { const { is_client } = _partyRoles(row); Object.assign(row, { is_supplier: true, is_client }); }
    row.updated_at = now;
    touched.add(row);
  });
  for (const { id, qty } of plan.stock) {
    const pt = _db.package_types.find(row => String(row.id) === String(id));
    if (pt) _recordStockMove(id, _stockQty(qty - _stockQty(pt.stock_qty)), { pt, reason: plan.update.package_types?.some(row => row.id === id) ? 'adjust' : 'opening', ref_type: 'backup_import', ref_id: plan.batch, allowRepeat: true, note: 'موجودی از فایل پشتیبان' });
  }
  Object.assign(_db, plan.scalars);
  _syncTodoIdAllocator(_db);
  for (const key of BUSINESS_PAGINATED_KEYS) _enqueueDurableBusinessDeltas(key, key === 'students' ? [...touched] : [...(plan.update[key] || []), ...(plan.add[key] || [])]);
  _invalidateStudentRelIndex();
}

// ── پنجره انتقال انتخابی ──
let _sbi = null;

async function openSelectiveBackupImport() {
  if (_teamAccessSession()) { showToast('این کار فقط برای صاحب حساب است', 'error'); return; }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,.gz,.json.gz,application/json,application/gzip';
  input.onchange = () => { if (input.files[0]) void _sbiOpenFile(input.files[0]); };
  input.click();
}

async function _sbiOpenFile(file) {
  let src = null;
  try { src = _sbiReadDocument(JSON.parse(await _readBackupFileText(file))); } catch (e) { /* پیام پایین */ }
  if (!src) { await tpAlert('این فایل پشتیبان تیم‌پالس نیست یا ناقص است. فایلی را انتخاب کن که با «گرفتن پشتیبان دستی» ساخته شده (‎.json یا ‎.json.gz). چیزی عوض نشد.', { title: 'فایل نامعتبر' }); return; }
  const counts = _sbiCounts(src);
  if (!Object.values(counts).some(parts => parts.length)) { await tpAlert('این فایل پشتیبان خالی است و چیزی برای انتقال ندارد.'); return; }
  const otherMoney = _sbiCurrency(src) !== _sbiCurrency(_db);
  const picked = new Set(SBI_SECTIONS.filter(section => !section.tx && counts[section.key].length && !(otherMoney && section.money)).map(section => section.key));
  _sbi = { src, name: file.name, counts, otherMoney, picked, zeroStock: true, mode: 'merge', busy: false };
  _sbiRender();
}

function _sbiCountText(parts) {
  return parts.map(part => `${fa(part.n)} ${part.label}`).join(' · ');
}

function _sbiRender() {
  const { src, counts, picked, mode, otherMoney } = _sbi;
  const need = key => SBI_SECTIONS.filter(section => picked.has(section.key) && section.needs?.includes(key)).map(_sbiTitle);
  const row = section => {
    const parts = counts[section.key], blocked = otherMoney && section.money, off = !parts.length || blocked;
    const forced = need(section.key);
    return `<div class="sbi-row${off ? ' is-off' : ''}">
      <label><input type="checkbox" ${picked.has(section.key) && !off ? 'checked' : ''} ${off ? 'disabled' : ''} onchange="_sbiToggle('${section.key}',this.checked)">
        <span><b>${section.icon} ${escapeHtml(_sbiTitle(section))}</b><small>${blocked && parts.length ? 'واحد پول فایل با این حساب فرق دارد' : parts.length ? _sbiCountText(parts) : 'در این فایل نیست'}</small></span></label>
      ${forced.length && !off ? `<p class="sbi-note">برای «${forced.join('» و «')}» لازم است. اگر برداری، آن هم برداشته می‌شود.</p>` : ''}
      ${section.key === 'catalog' && picked.has('catalog') ? `<label class="sbi-sub"><input type="checkbox" ${_sbi.zeroStock ? 'checked' : ''} onchange="_sbiSet('zeroStock',this.checked)"><span>صفر کردن موجودی کالاها هنگام انتقال</span></label>` : ''}
    </div>`;
  };
  const left = Object.entries(SBI_NOT_MOVED).map(([key, label]) => [label, _sbiRows(src, key).length]).filter(([, n]) => n).map(([label, n]) => `${label} (${fa(n)})`);
  openModal('📦 انتقال انتخابی از فایل پشتیبان', `<div class="sbi">
    <p class="sbi-intro">فایل <bdi>${escapeHtml(_sbi.name)}</bdi> به «${escapeHtml(META?.appTitle || 'این حساب')}» منتقل می‌شود. هر بخشی را که لازم داری تیک بزن.</p>
    ${_sbiMissing(src).size ? '<p class="sbi-warn">بعضی بخش‌های این فایل موقع گرفتن پشتیبان هنوز روی آن دستگاه باز نشده بود و در فایل نیست. اگر چیزی کم است، در حساب مبدأ همان بخش را یک بار باز کن و دوباره پشتیبان بگیر.</p>' : ''}
    ${otherMoney ? `<p class="sbi-warn">واحد پول فایل «${escapeHtml(_sbiCurrency(src))}» و واحد این حساب «${escapeHtml(_sbiCurrency(_db))}» است. برای اینکه مبلغ‌ها اشتباه نشود، بخش‌های پولی بسته شده‌اند.</p>` : ''}
    <h4>داده‌های پایه</h4>${SBI_SECTIONS.filter(section => !section.tx).map(row).join('')}
    <h4>تراکنش‌ها و سوابق <span class="tag">معمولاً در حساب تستی نیاز نیست</span></h4>${SBI_SECTIONS.filter(section => section.tx).map(row).join('')}
    ${picked.has('sales') || picked.has('costs') ? '<p class="sbi-note">فروش و خرید منتقل‌شده موجودی کالاها را کم یا زیاد نمی‌کند. فاکتور قطعی به شکل فروش معمولی می‌آید، چون شماره رسمی فاکتور فقط در همین حساب ساخته می‌شود.</p>' : ''}
    <h4>روش انتقال</h4>
    <label class="sbi-mode"><input type="radio" name="sbi-mode" ${mode === 'merge' ? 'checked' : ''} onchange="_sbiSet('mode','merge')"><span><b>ادغام هوشمند</b><small>داده‌های فعلی دست نمی‌خورد. مورد تکراری دوباره ساخته نمی‌شود.</small></span></label>
    <label class="sbi-mode"><input type="radio" name="sbi-mode" ${mode === 'replace' ? 'checked' : ''} onchange="_sbiSet('mode','replace')"><span><b>جایگزینی بخش‌های انتخاب‌شده</b><small>هر چه در این بخش‌ها داری و در فایل نیست، حذف می‌شود.</small></span></label>
    ${mode === 'replace' ? '<p class="sbi-warn">⚠️ داده فعلی بخش‌های تیک‌خورده با فایل جایگزین می‌شود. فاکتور قطعی و موردی که بخش دیگری به آن وصل است می‌ماند. بخش‌های بدون تیک عوض نمی‌شوند.</p>' : ''}
    <p class="sbi-note">رمز، توکن، ایمیل و شماره ورود، دسترسی هم‌تیمی‌ها، فایل‌های پیوست و لوگو و ظاهر فاکتور منتقل نمی‌شود.${left.length ? ` این‌ها هم در فایل هست ولی منتقل نمی‌شود: ${left.join('، ')}.` : ''}</p>
  </div>`, [
    { label: 'بررسی و ادامه', cls: 'btn-primary', action: '_sbiReview()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function _sbiRedraw() {
  const top = document.querySelector('#modal-overlay .modal-body')?.scrollTop || 0;
  _sbiRender();
  const body = document.querySelector('#modal-overlay .modal-body');
  if (body) body.scrollTop = top;
}
function _sbiToggle(key, on) {
  if (!_sbi) return;
  _sbi.picked = _sbiPick(_sbi.picked, key, on);
  _sbiRedraw();
}
function _sbiSet(key, value) {
  if (!_sbi) return;
  _sbi[key] = value;
  if (key === 'mode') _sbiRedraw();
}

function _sbiPlan() {
  const next = {};
  // شماره کار باید از بالاترین شماره‌ای که سرور دیده بزرگ‌تر باشد، وگرنه سرور آن را تکراری می‌داند.
  const nextId = key => (next[key] ||= key === 'assets' ? _assetId : key === 'todos' ? (() => { let id = _allocateTodoId() - 1; return () => { id += 1; return id; }; })() : _idAllocator(key))();
  return _sbiBuild(_sbi.src, _db, { sections: [..._sbi.picked], mode: _sbi.mode, zeroStock: _sbi.zeroStock, batch: 'sbi' + Date.now().toString(36), nextId, userId: _sbUser?.id || '' });
}

// تشخیص تکراری فقط وقتی درست است که همه داده حساب روی دستگاه باشد.
async function _sbiLoadTarget() {
  const status = await _apiFetch('/api/data/' + encodeURIComponent(_sbUser.id) + '/status' + _workspaceQuery());
  // حساب تازه‌ای که هنوز چیزی روی سرور ندارد؛ داده‌ای برای رسیدن نیست.
  if (status.ok && !(await status.json()).etag) return true;
  await _ensureCompleteBusinessParts(BUSINESS_PAGINATED_KEYS);
  if (!BUSINESS_PAGINATED_KEYS.every(_businessPartCompleteAndFresh)) return false;
  if (!await _reloadCompleteTodosFromServer()) return false;
  if (!await _ensureDocumentParts([...(window._tpAvailableParts || [])].filter(key => key !== '__scalars__' && key !== 'todos'))) return false;
  for (const key of [...SBI_ORDER, 'stock_moves']) if (key !== 'todos' && !BUSINESS_PAGINATED_KEYS.includes(key) && !await _ensureOptionalPart(key)) return false;
  return true;
}

async function _sbiSafetyVersion() {
  _saveVersion();
  const res = await _apiFetch('/api/data/' + encodeURIComponent(_sbUser.id) + '/versions' + _workspaceQuery(), { method: 'POST', body: '{}' });
  const body = await res.json().catch(() => ({}));
  if (res.ok) return body.version || {};
  return res.status === 404 && body.error === 'data_not_found' ? {} : null;
}

function _sbiReportLines(report) {
  const names = { settings: 'تنظیم' };
  SBI_SECTIONS.forEach(section => section.parts.forEach(([key, label]) => { names[key] = label; }));
  Object.assign(names, { package_types: 'کالا و خدمت', students: _entityWordPlain() + ' و تأمین‌کننده', instructions: 'پوشه و یادداشت مرکز دانش', staff: 'پرسنل' });
  const list = group => SBI_ORDER.filter(key => report[group][key]).map(key => `${fa(report[group][key])} ${names[key]}`).join('، ');
  const total = group => Object.values(report[group]).reduce((sum, n) => sum + n, 0);
  return [
    [list('add'), text => `➕ ${text} اضافه`],
    [list('update'), text => `✏️ ${text} با فایل به‌روز`],
    [list('remove'), text => `🗑 ${text} حذف`],
    [total('dup') && fa(total('dup')), text => `⏭ ${text} مورد تکراری رد`],
    [total('kept') && list('kept'), text => `🔒 ${text} چون جای دیگری استفاده شده حفظ`],
  ].filter(([text]) => text).map(([text, line]) => line(text));
}
function _sbiExtraLines(report) {
  return [
    report.sameName.length && `${fa(report.sameName.length)} نفر هم‌نام ولی با شماره متفاوت؛ یک نفر به حساب می‌آیند: ${report.sameName.slice(0, 5).join('، ')}${report.sameName.length > 5 ? ' و…' : ''}`,
    report.orphan && `${fa(report.orphan)} ردیف بدون انتقال می‌ماند، چون مشتری یا فروش مربوط به آن در این انتقال نیست`,
    report.finalInvoices && `${fa(report.finalInvoices)} فاکتور قطعی یا باطل خودش نمی‌آید؛ فروش و دریافت آن به شکل معمولی می‌آید`,
    report.files && `${fa(report.files)} فایل پیوست داخل پشتیبان نیست و باید دوباره گذاشته شود`,
  ].filter(Boolean);
}

async function _sbiReview() {
  if (!_sbi || _sbi.busy) return;
  if (!_sbi.picked.size) { showToast('حداقل یک بخش را انتخاب کن', 'warning'); return; }
  if (!_sbUser || !_sbSession?.token) { showToast('اول وارد حساب شو', 'error'); return; }
  const job = _sbi, workspace = window._activeDBKey;
  const stopped = () => _teamAccessSession() || window._activeDBKey !== workspace || _sbi !== job;
  job.busy = true;
  try {
    await _importProgress('در حال خواندن داده‌های فعلی حساب…');
    let ready = false;
    try { ready = await _sbiLoadTarget(); } catch (e) { console.warn('[TeamPulse] selective import load failed:', e.message); }
    _importProgress('');
    if (!ready) { showToast('برای تشخیص موارد تکراری باید همه داده حساب از سرور برسد؛ اینترنت را بررسی کن. چیزی عوض نشد.', 'error'); return; }
    if (stopped()) return;
    const preview = _sbiPlan();
    const lines = _sbiReportLines(preview.report);
    if (!Object.keys(preview.add).length && !Object.keys(preview.update).length && !Object.keys(preview.remove).length && !Object.keys(preview.scalars).length) {
      await tpAlert('چیز تازه‌ای برای انتقال نیست؛ همه موارد انتخاب‌شده از قبل در این حساب هست.'); return;
    }
    const known = key => new Map((_db[key] || []).map(row => [String(row?.id), row]));
    if (window._financeLockStopsAny?.(Object.keys(_FINANCE_LOCK_DOC_NAMES).flatMap(key => { const now = known(key); return [
      ...(preview.add[key] || []).map(row => [key, null, row]), ...(preview.update[key] || []).map(row => [key, now.get(String(row.id)) || null, row]),
      ...(preview.remove[key] || []).map(row => [key, row, null])]; }))) return;
    const extra = _sbiExtraLines(preview.report);
    const text = (lines.map(line => line + ' می‌شود').join('\n') || 'فقط تنظیمات منتقل می‌شود') + (extra.length ? '\n\n' + extra.join('\n') : '') + '\n\nپیش از ثبت، یک نسخه ایمنی از وضعیت فعلی روی سرور ذخیره می‌شود.';
    if (!await tpConfirm(text, { title: 'نتیجه انتقال', danger: false, okText: job.mode === 'replace' ? 'ادامه' : 'انتقال بده' }) || stopped()) return;
    if (job.mode === 'replace') {
      const removed = Object.values(preview.report.remove).reduce((sum, n) => sum + n, 0);
      if (!await tpConfirm(`داده فعلی این بخش‌ها جایگزین می‌شود و ${fa(removed)} مورد حذف می‌شود:\n${SBI_SECTIONS.filter(section => job.picked.has(section.key)).map(_sbiTitle).join('، ')}\n\nمطمئنی؟`, { title: '⚠️ تأیید دوم جایگزینی', danger: true, okText: 'بله، جایگزین کن' }) || stopped()) return;
    }
    await _importProgress('در حال ذخیره نسخه ایمنی…');
    // تغییرهای قبلی همین دستگاه هم باید در نسخه ایمنی باشد.
    let version = null;
    try { if (await _importPushToServer() && await _sbiLoadTarget()) version = await _sbiSafetyVersion(); } catch (e) { console.warn('[TeamPulse] safety version failed:', e.message); }
    if (!version || stopped()) { _importProgress(''); showToast('نسخه ایمنی روی سرور ساخته نشد؛ انتقال انجام نشد و چیزی عوض نشد. اینترنت را بررسی کن و دوباره بزن.', 'error'); return; }
    await _importProgress('در حال ثبت…');
    const plan = _sbiPlan();
    // بدون فهرست «چه چیزی روی سرور هست»، فرستادن تفاوت ناقص می‌شود؛ فقط آن وقت سند کامل (با بررسی نسخه) می‌رود.
    if (!_readServerSyncHashes()?.collections) _forceNextServerSync();
    _sbiCommit(plan);
    _save(true, { urgent: true });
    const sent = await _importPushToServer();
    _importProgress('');
    _sbi = null;
    await _sbiFinish(plan.report, sent, version);
  } finally {
    job.busy = false;
    _importProgress('');
  }
}

async function _sbiFinish(report, sent, version) {
  closeModal();
  allStudents = await window.api.students.getAll();
  await reloadAllData();
  const lines = [..._sbiReportLines(report).map(line => line + ' شد'), ..._sbiExtraLines(report)];
  const at = version.created_at ? DateService.fromInstantTime(new Date(version.created_at)) : '';
  openModal(sent ? '✅ انتقال انجام شد' : '⏳ انتقال روی این دستگاه ثبت شد', `<div class="sbi">
    <ul class="sbi-result">${(lines.length ? lines : ['تنظیمات منتقل شد']).map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
    ${sent ? '' : '<p class="sbi-warn">هنوز کامل به سرور نرسیده است. با اینترنت وصل، برنامه را باز بگذار تا فرستاده شود.</p>'}
    <p class="sbi-note">اگر پشیمان شدی، در همین تب از «بازگشت به نسخه‌های قبلی» نسخه سرور${at ? ` ${escapeHtml(at)}` : ' پیش از انتقال'} را انتخاب کن. تغییرهایی که بعد از انتقال ثبت کرده‌ای هم با آن برمی‌گردد.</p>
  </div>`, [{ label: 'باشه', cls: 'btn-primary', action: 'closeModal()' }]);
}
