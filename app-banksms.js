// ثبت دریافت یا هزینه از روی پیامک بانک (۱۴۰۵/۰۹/۲۵).
// کاربر متن را می‌چسباند یا از برنامه‌ی پیامک به اشتراک می‌گذارد؛ نوع تراکنش را خودش
// انتخاب می‌کند و فرم معمولی دریافت/هزینه با مبلغ، تاریخ و حساب پر باز می‌شود.
// متن پیامک فقط در همین دستگاه خوانده می‌شود: نه ذخیره می‌شود و نه به سرور می‌رود.

const BANK_SMS_SHARE_CACHE = 'team-pulse-shared-sms';
const BANK_SMS_SHARE_KEY = '/__shared-bank-sms';
const BANK_SMS_SHARE_MAX_AGE = 60 * 60 * 1000;
const BANK_SMS_IN = /واریز|دریافت|نشست|بستانکار|افزایش/;
const BANK_SMS_OUT = /برداشت|خرید|پرداخت|کسر|بدهکار|قبض|کارمزد|کاهش/;
const BANK_SMS_NAMES = ['ملت', 'ملی', 'صادرات', 'تجارت', 'سپه', 'پاسارگاد', 'سامان', 'پارسیان', 'رفاه',
  'کشاورزی', 'مسکن', 'اقتصاد نوین', 'آینده', 'شهر', 'سینا', 'کارآفرین', 'گردشگری', 'ایران زمین',
  'خاورمیانه', 'رسالت', 'مهر ایران', 'پست بانک', 'توسعه تعاون', 'صنعت و معدن', 'سرمایه', 'دی'];

function _bankSmsNormalize(text) {
  return String(text || '').slice(0, 4000)
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[‎‏‪-‮⁦-⁩﻿]/g, '')
    .replace(/‌/g, ' ')
    .replace(/[−–—]/g, '-').replace(/＋/g, '+')
    .replace(/(\d)[٬،](?=\d{3})/g, '$1,')
    .replace(/\r\n?/g, '\n');
}

function _bankSmsKind(text) {
  // «انتقال از حساب» برداشت است و «انتقال به حساب شما» واریز.
  const income = BANK_SMS_IN.test(text) || /انتقال\s+به\s+(?:حساب|کارت)\s*(?:شما|تان)/.test(text);
  const expense = BANK_SMS_OUT.test(text) || /انتقال\s+(?:وجه\s+)?از/.test(text);
  return income === expense ? null : income ? 'in' : 'out';
}

// today = [jy, jm, jd]
function _bankSmsDate(text, today) {
  const valid = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= (m <= 6 ? 31 : 30);
  const key = (y, m, d) => y * 10000 + m * 100 + d;
  const now = key(...today);
  const build = (y, m, d) => (valid(y, m, d) && key(y, m, d) <= now ? [y, m, d] : null);
  // بعضی بانک‌ها سال را نمی‌نویسند؛ تاریخی که هنوز نرسیده مال سال قبل است (پیامک اسفند در فروردین).
  const yearless = (m, d) => build(today[0], m, d) || build(today[0] - 1, m, d);
  let m = text.match(/(?:^|\D)(1[34]\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})(?!\d)/);
  if (m) return build(+m[1], +m[2], +m[3]);
  m = text.match(/(?:^|[^\d/.\-*])(\d{2})\/(\d{1,2})\/(\d{1,2})(?![\d/])/);
  if (m) return build(1400 + +m[1], +m[2], +m[3]);
  m = text.match(/(?:^|[^\d,.*])(1[34]\d{2}|\d{2})?(\d{2})(\d{2})[-_ ]{1,3}\d{1,2}:\d{2}/);
  if (m) return m[1] ? build(m[1].length === 2 ? 1400 + +m[1] : +m[1], +m[2], +m[3]) : yearless(+m[2], +m[3]);
  m = text.match(/(?:^|[^\d/.,*])(\d{1,2})\/(\d{1,2})[-_ ]{1,3}\d{1,2}:\d{2}/);
  if (m) return yearless(+m[1], +m[2]);
  return null;
}

function _bankSmsAccountTail(text) {
  const read = raw => {
    const groups = String(raw).match(/\d+/g) || [];
    const digits = groups.join('');
    // «6037**1234»: رقم‌های بعد از ستاره؛ وگرنه چهار رقم آخر کل شماره.
    const tail = /[*xX]/.test(raw) ? groups[groups.length - 1] || '' : digits;
    return tail.length >= 3 ? tail.slice(-4) : '';
  };
  const labelled = text.match(/(?:حساب|کارت|سپرده)[^\d\n,*]{0,20}((?:\d|[*xX](?=[*xX\d]))[\d*xX.\-]{2,30})(?![\d,])/);
  if (labelled) return read(labelled[1]);
  const dotted = text.match(/(?:^|\s)(\d{2,}(?:[.\-]\d+){2,})(?=\s|$)/);
  if (dotted && !/^1[34]\d{2}[.\-]\d{1,2}[.\-]\d{1,2}$/.test(dotted[1])) return read(dotted[1]);
  return '';
}

function _bankSmsAmounts(text) {
  const rows = [];
  const re = /([+-]?)[ ]?(\d{1,3}(?:,\d{3})+|\d{4,})(?:([+-])(?!\d))?/g;
  let match;
  let previousEnd = 0;
  while ((match = re.exec(text))) {
    const number = match[2];
    const start = match.index + match[0].indexOf(number);
    const end = start + number.length;
    const grouped = number.includes(',');
    const before = text.slice(previousEnd, start);
    previousEnd = end;
    const lines = before.split('\n').map(line => line.trim()).filter(line => /[؀-ۿ]/.test(line));
    const label = lines.length ? lines[lines.length - 1] : '';
    const after = text.slice(re.lastIndex, re.lastIndex + 12);
    const unit = (after.match(/^\s*(ریال|تومان|تومن)/) || [])[1] || '';
    if (/مانده|موجودی/.test(label)) continue;
    if (!grouped) {
      // شماره‌ی حساب، کارت، پیگیری، تاریخ و ساعت مبلغ نیستند.
      if (/[\d*./:_,]$/.test(text.slice(0, start)) || /^[*./:_]?\d|^[*./:_]/.test(text.slice(end))) continue;
      if (/^[-_ ]{1,3}\d{1,2}:\d{2}/.test(text.slice(end))) continue;
      if (/(?:حساب|کارت|سپرده|پیگیری|ارجاع|شماره|سند|کد|شبا|پایانه|تلفن)[^\d]*$/.test(label) && !unit) continue;
      if (number.length > 13) continue;
    }
    const sign = match[1] || match[3] || '';
    const named = /مبلغ|واریز|برداشت|انتقال|خرید|پرداخت|حواله|پایا|ساتنا|قبض|سود|دریافت/.test(label);
    const score = (named ? 5 : 0) + (unit ? 4 : 0) + (sign ? 3 : 0) + (grouped ? 3 : 0) - (/کارمزد/.test(label) ? 6 : 0);
    const value = Number(number.replace(/,/g, ''));
    if (!score || !(value > 0)) continue;
    rows.push({ value, unit: unit ? (unit === 'ریال' ? 'rial' : 'toman') : '', sign, label, score });
  }
  return rows.sort((a, b) => b.score - a.score)
    .filter((row, index, list) => list.findIndex(other => other.value === row.value) === index);
}

function parseBankSms(raw, today) {
  const text = _bankSmsNormalize(raw);
  const result = { ok: false, secret: false, kind: null, amounts: [], unit: 'rial', unitKnown: false,
    date: null, accountTail: '', bank: '', transfer: false };
  if (!text.trim()) return result;
  if (/(?<!کا)رمز(?!\s*ارز)|کد\s*(?:تایید|تأیید|ورود|فعال)|\bOTP\b|password/i.test(text)) {
    result.secret = true;
    return result;
  }
  result.amounts = _bankSmsAmounts(text);
  const main = result.amounts[0];
  result.ok = !!main;
  if (main) {
    result.kind = main.sign ? (main.sign === '+' ? 'in' : 'out') : _bankSmsKind(main.label) || _bankSmsKind(text);
    const unit = main.unit || (/ریال/.test(text) ? 'rial' : /توم[اآ]?ن/.test(text) ? 'toman' : '');
    result.unit = unit || 'rial';
    result.unitKnown = !!unit;
  }
  result.date = _bankSmsDate(text, today);
  result.accountTail = _bankSmsAccountTail(text);
  const compact = text.replace(/\s+/g, ' ');
  result.bank = BANK_SMS_NAMES.find(name => new RegExp('بانک ?' + name + '(?![\\u0600-\\u06FF])').test(compact) ||
    (name === 'پست بانک' && compact.includes(name))) || (/بلو ?بانک|بانک ?بلو/.test(compact) ? 'بلو' : '');
  result.transfer = /انتقال|پایا|ساتنا|حواله|پل /.test(text);
  return result;
}

function _bankSmsToman(value, unit, targetCur) {
  const main = targetCur || (typeof _mainCurrency === 'function' ? _mainCurrency() : 'تومان');
  if (main === 'ریال') return unit === 'toman' ? Math.round(value * 10) : value;
  return unit === 'toman' ? value : Math.round(value / 10);
}

// ── پنجره ─────────────────────────────────────────────────────────────────────
let _bankSms = null;

function _bankSmsCan(kind) {
  if (typeof _teamCan !== 'function') return true;
  return kind === 'in' ? _teamCan('payments') : _teamCan('dashboard');
}

async function openBankSms(text = '', note = '') {
  if (!_bankSmsCan('in') && !_bankSmsCan('out')) {
    showToast('برای ثبت دریافت یا هزینه اجازه ندارید', 'error');
    return;
  }
  _bankSms = { parsed: null, amount: 0, unit: 'rial', unitPicked: false, amountPicked: false, accountPicked: null, ready: false };
  openModal('📩 ثبت از پیامک بانک', `
    ${note ? `<p class="bank-sms-warn">${escapeHtml(note)}</p>` : ''}
    <div class="form-group">
      <label class="form-label" for="bank-sms-text">متن پیامک</label>
      <textarea class="form-textarea" id="bank-sms-text" rows="5" data-no-voice dir="auto" oninput="_bankSmsRefresh()" placeholder="متن پیامک واریز یا برداشت بانک را اینجا بچسبانید"></textarea>
      <div class="bank-sms-tools">
        <button type="button" class="btn btn-ghost btn-sm" onclick="_bankSmsPaste()">📋 چسباندن</button>
        <span class="tp-field-hint">متن پیامک ذخیره نمی‌شود و به سرور نمی‌رود</span>
      </div>
    </div>
    <div id="bank-sms-result" aria-live="polite"></div>`,
  [{ label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' }]);
  const state = _bankSms;
  const field = document.getElementById('bank-sms-text');
  field.value = String(text || '');
  _bankSmsRefresh();
  // حساب‌ها، سررسیدها و تراکنش‌های قبلی برای پیشنهاد و هشدار تکراری لازم‌اند.
  try {
    await Promise.all([
      _ensureCompleteBusinessParts(['students', 'packages', 'payments', 'reminders', 'expenses']),
      _ensureDocumentParts(['financial_accounts']),
    ]);
  } catch (e) {}
  if (_bankSms !== state) return;
  state.ready = true;
  if (document.getElementById('bank-sms-result')) _bankSmsRender();
}

async function _bankSmsPaste() {
  const field = document.getElementById('bank-sms-text');
  if (!field) return;
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch (e) {}
  if (!text) { field.focus(); showToast('روی کادر نگه دارید و «چسباندن» را بزنید', 'info'); return; }
  field.value = text;
  _bankSmsRefresh();
}

function _bankSmsRefresh() {
  const field = document.getElementById('bank-sms-text');
  if (!field || !_bankSms) return;
  const parsed = parseBankSms(field.value, _todayJalali());
  Object.assign(_bankSms, { parsed, amount: parsed.amounts[0]?.value || 0, unit: parsed.unit, accountPicked: null });
  _bankSmsRender();
}

function _bankSmsSetAmount(value) { _bankSms.amount = Number(value) || 0; _bankSmsRender(); }
function _bankSmsSetUnit(value) { _bankSms.unit = value === 'toman' ? 'toman' : 'rial'; _bankSmsRender(); }
function _bankSmsSetAccount(value) { _bankSms.accountPicked = String(value || ''); }

function _bankSmsAccountId() {
  if (_bankSms.accountPicked != null) return _bankSms.accountPicked;
  const tail = _bankSms.parsed?.accountTail;
  const accounts = _db.financial_accounts || [];
  const found = tail ? accounts.filter(row => (row.sms_tails || []).includes(tail)) : [];
  return found.length === 1 ? String(found[0].id) : '';
}

// رقم‌های آخر حساب در پیامک به حساب انتخاب‌شده وصل می‌ماند تا دفعه‌ی بعد خودش انتخاب شود.
function _bankSmsRememberAccount(accountId) {
  const tail = _bankSms.parsed?.accountTail;
  if (!tail || !accountId || (typeof _isTeamGuest === 'function' && _isTeamGuest())) return;
  let changed = false;
  for (const row of _db.financial_accounts || []) {
    const tails = Array.isArray(row.sms_tails) ? row.sms_tails : [];
    const mine = String(row.id) === String(accountId);
    if (mine === tails.includes(tail)) continue;
    row.sms_tails = mine ? [...tails, tail] : tails.filter(item => item !== tail);
    row.updated_at = new Date().toISOString();
    changed = true;
  }
  if (changed) _save();
}

function _bankSmsDateText() {
  return _formatJalali(...(_bankSms.parsed?.date || _todayJalali()));
}

function _bankSmsStudentName(id) {
  const row = (_db.students || []).find(student => String(student.id) === String(id));
  return row ? [row.name, row.lname].filter(Boolean).join(' ') : '';
}

function _bankSmsDuplicates(toman, dateText) {
  const key = _jalaliKey(dateText);
  const same = row => Number(row.amount) === toman && _isTomanCurrency(row.currency || _mainCurrency()) && _jalaliKey(row.date_jalali) === key;
  return [
    ...(_bankSmsCan('in') ? (_db.payments || []).filter(same).map(row => `دریافتی از ${_bankSmsStudentName(row.student_id) || 'مشتری'}`) : []),
    ...(_bankSmsCan('out') ? (_db.expenses || []).filter(same).map(row => `هزینه «${row.description || row.category || 'بدون شرح'}»`) : []),
  ];
}

// مشتری‌هایی که سررسید باز یا مانده‌ی بدهی‌شان دقیقاً همین مبلغ است.
function _bankSmsSuggestions(toman, currency = 'تومان') {
  const sameCurrency = value => (currency === 'تومان' ? _isTomanCurrency(value) : value === currency);
  const rows = [];
  const clients = new Map(_studentsForFinance().map(student => [String(student.id), student]));
  (_db.reminders || []).filter(row => !row.done && _isPaymentReminder(row) && Number(row.amount) === toman &&
    sameCurrency(row.currency || _mainCurrency()) && clients.has(String(row.student_id)))
    .sort((a, b) => _jalaliKey(a.due_date_jalali) - _jalaliKey(b.due_date_jalali))
    .forEach(row => {
      if (rows.some(item => item.sid === Number(row.student_id))) return;
      rows.push({ sid: Number(row.student_id), reminder: row, why: `سررسید ${DateService.disp(row.due_date_jalali)}` });
    });
  for (const student of clients.values()) {
    if (Math.round(Number(student.balance || 0)) !== toman || rows.some(item => item.sid === Number(student.id))) continue;
    rows.push({ sid: Number(student.id), reminder: null, why: 'مانده‌ی بدهی همین مبلغ است' });
  }
  return rows.slice(0, 4);
}

function _bankSmsRender() {
  const root = document.getElementById('bank-sms-result');
  const field = document.getElementById('bank-sms-text');
  if (!root || !field || !_bankSms) return;
  const { parsed } = _bankSms;
  if (!field.value.trim()) { root.innerHTML = ''; return; }
  if (parsed.secret) {
    root.innerHTML = '<p class="bank-sms-warn">این پیامک رمز یا کد تأیید است، نه تراکنش انجام‌شده. بعد از رسیدن پیامک برداشت، همان را ثبت کنید.</p>';
    return;
  }
  if (!parsed.ok) {
    root.innerHTML = '<p class="bank-sms-warn">در این متن مبلغ تراکنش پیدا نشد. می‌توانید دریافت یا هزینه را دستی ثبت کنید.</p>';
    return;
  }
  const toman = _bankSmsToman(_bankSms.amount, _bankSms.unit);
  const dateText = _bankSmsDateText();
  const duplicates = _bankSms.ready ? _bankSmsDuplicates(toman, dateText) : [];
  const source = [parsed.bank ? 'بانک ' + parsed.bank : '', parsed.accountTail ? 'حساب …' + fa(parsed.accountTail) : ''].filter(Boolean).join(' · ');
  const kinds = [['in', '💰 دریافتی'], ['out', '🧾 هزینه']].filter(([kind]) => _bankSmsCan(kind));
  const accounts = (_db.financial_accounts || []).length;
  root.innerHTML = `
    <div class="bank-sms-card">
      <div class="bank-sms-amount">${fmt(toman)} <small>تومان</small></div>
      <div class="bank-sms-meta">${parsed.date ? DateService.disp(dateText) : 'تاریخ در پیامک نبود؛ امروز'}${source ? ' · ' + escapeHtml(source) : ''}</div>
      <div class="form-grid">
        ${parsed.amounts.length > 1 ? `<div class="form-group"><label class="form-label" for="bank-sms-amount">کدام مبلغ؟</label>
          <select class="form-select" id="bank-sms-amount" onchange="_bankSmsSetAmount(this.value)">${parsed.amounts.map(row =>
            `<option value="${row.value}" ${row.value === _bankSms.amount ? 'selected' : ''}>${fmt(row.value)}</option>`).join('')}</select></div>` : ''}
        <div class="form-group"><label class="form-label" for="bank-sms-unit">واحد مبلغ در پیامک</label>
          <select class="form-select" id="bank-sms-unit" onchange="_bankSmsSetUnit(this.value)">
            <option value="rial" ${_bankSms.unit === 'rial' ? 'selected' : ''}>ریال</option>
            <option value="toman" ${_bankSms.unit === 'toman' ? 'selected' : ''}>تومان</option>
          </select></div>
        ${accounts ? `<div class="form-group"><label class="form-label" for="bank-sms-account">حساب مالی</label>
          <select class="form-select" id="bank-sms-account" onchange="_bankSmsSetAccount(this.value)">${financialAccountOptionsHtml(_bankSmsAccountId())}</select></div>` : ''}
      </div>
      ${duplicates.length ? `<p class="bank-sms-warn">⚠️ همین مبلغ در همین تاریخ قبلاً ثبت شده: ${escapeHtml(duplicates.slice(0, 3).join('، '))}</p>` : ''}
    </div>
    <div class="bank-sms-question">این تراکنش چیست؟</div>
    <div class="bank-sms-kinds">${kinds.map(([kind, label]) =>
      `<button type="button" class="btn ${parsed.kind === kind ? 'btn-primary' : 'btn-ghost'}" onclick="_bankSmsChoose('${kind}')">${label}</button>`).join('')}</div>`;
}

async function _bankSmsChoose(kind) {
  if (!_bankSms?.parsed?.ok || !_bankSmsCan(kind)) return;
  const state = _bankSms;
  Object.assign(state, { toman: _bankSmsToman(state.amount, state.unit), dateText: _bankSmsDateText(), accountId: _bankSmsAccountId() });
  if (!(state.toman > 0)) { showToast('مبلغ تراکنش معتبر نیست', 'error'); return; }
  _bankSmsRememberAccount(state.accountId);
  if (kind === 'out') return _bankSmsOpenExpense(state);
  try { await _ensureCompleteBusinessParts(['students', 'packages', 'payments', 'reminders']); } catch (e) {}
  if (_bankSms !== state || !document.getElementById('bank-sms-result')) return;
  _bankSmsPickCustomer(state);
}

function _bankSmsPickCustomer(state) {
  if (!_studentsForFinance().length) { showToast('ابتدا مشتری اضافه کنید', 'error'); return; }
  state.suggestions = _bankSmsSuggestions(state.toman, state.currency);
  openModal('💰 دریافتی از کدام مشتری؟', `
    <div class="bank-sms-card"><div class="bank-sms-amount">${fmt(state.toman)} <small>${escapeHtml(state.currency || 'تومان')}</small></div>
      <div class="bank-sms-meta">${DateService.disp(state.dateText)}</div></div>
    ${state.suggestions.length ? `<div class="bank-sms-question">با این مبلغ جور است:</div>
      <div class="bank-sms-suggestions">${state.suggestions.map((row, index) =>
        `<button type="button" class="btn btn-ghost" onclick="_bankSmsUseSuggestion(${index})"><b>${escapeHtml(_bankSmsStudentName(row.sid))}</b><small>${escapeHtml(row.why)}</small></button>`).join('')}</div>` : ''}
    <div class="form-group"><label class="form-label" for="bank-sms-customer">مشتری</label>
      <select class="form-select" id="bank-sms-customer"><option value="">انتخاب کنید</option>${_financeStudentPickerOptionsHtml()}</select></div>`, [
    { label: 'ادامه', cls: 'btn-primary', action: '_bankSmsUseCustomer()' },
    { label: 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
}

function _bankSmsUseCustomer() {
  const id = Number(document.getElementById('bank-sms-customer')?.value);
  if (!id) { showToast('مشتری را انتخاب کنید', 'error'); return; }
  _bankSmsOpenPayment(_bankSms, id, null);
}

function _bankSmsUseSuggestion(index) {
  const row = _bankSms?.suggestions?.[index];
  if (row) _bankSmsOpenPayment(_bankSms, row.sid, row.reminder);
}

function _bankSmsFill(id, value) {
  const field = document.getElementById(id);
  if (!field || value == null) return;
  field.value = String(value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
}

function _bankSmsOpenPayment(state, studentId, reminder) {
  if (!state.fromFile) closeModal();
  // سررسید انتخاب‌شده بعد از ذخیره بسته می‌شود؛ مثل «ثبت دریافت» در بُرد جلسات.
  window._tpPayTargetReminder = reminder
    ? { sid: studentId, reminderId: reminder.id, due: reminder.due_date_jalali, at: Date.now() } : null;
  const linked = reminder?.package_id != null && (_db.packages || []).some(row => String(row.id) === String(reminder.package_id))
    ? reminder.package_id : null;
  openAddPayment(studentId, linked, state.currency || 'تومان', state.toman);
  if (state.pos) selectReceiptMethodChip('f-pay', 'کارت‌خوان');
  if (state.tracking) _bankSmsFill('f-pay-track', state.tracking);
  _bankSmsFill('f-pay-date', state.dateText);
  if (state.accountId) _bankSmsFill('f-pay-account', state.accountId);
}

// ردیف واریزِ فایل بانک (مغایرت‌گیری): همان انتخاب مشتری و همان فرم دریافت.
async function openBankRowReceipt({ amount, currency, dateText, accountId, tracking, pos }) {
  const state = _bankSms = { toman: amount, currency, dateText, accountId, tracking, pos, fromFile: true };
  try { await _ensureCompleteBusinessParts(['students', 'packages', 'payments', 'reminders']); } catch (e) {}
  if (_bankSms === state && document.getElementById('bank-rec')) _bankSmsPickCustomer(state);
}

async function _bankSmsOpenExpense(state) {
  closeModal();
  await _tpEnsureChunk('app-extra.js');
  openExpenseForm();
  // ثبت گروهی اینجا کاربردی ندارد و اگر پر شود مبلغ پیامک نادیده گرفته می‌شود.
  document.getElementById('expense-quick')?.closest('.form-group')?.remove();
  if (_mainCurrency() === 'تومان') _bankSmsFill('expense-amount', fmt(state.toman));
  else showToast(`هزینه‌ها با ${_curLabel()} ثبت می‌شوند؛ معادل ${fmt(state.toman)} تومان را وارد کنید`, 'info');
  _bankSmsFill('expense-date', state.dateText);
  _bankSmsFill('expense-category', 'سایر');
  _bankSmsFill('expense-method', state.parsed.transfer ? 'انتقال بانکی' : 'کارت');
  if (state.accountId) _bankSmsFill('expense-account', state.accountId);
}

// متنی که از برنامه‌ی پیامک به تیم‌پالس فرستاده شده (sw.js آن را در همین دستگاه نگه می‌دارد).
async function _tpOpenSharedBankSms() {
  let text = '';
  try {
    const cache = await caches.open(BANK_SMS_SHARE_CACHE);
    const response = await cache.match(BANK_SMS_SHARE_KEY);
    if (response) {
      const row = await response.json();
      if (Date.now() - Number(row.at) < BANK_SMS_SHARE_MAX_AGE) text = String(row.text || '');
      await cache.delete(BANK_SMS_SHARE_KEY);
    }
  } catch (e) {}
  return openBankSms(text, text ? '' : 'متن پیامک نرسید؛ آن را کپی کنید و اینجا بچسبانید.');
}
