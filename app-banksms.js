// ثبت دریافت یا هزینه از روی پیامک بانک (۱۴۰۵/۰۹/۲۵).
// کاربر متن را می‌چسباند یا از برنامه‌ی پیامک به اشتراک می‌گذارد؛ نوع تراکنش را خودش
// انتخاب می‌کند و فرم معمولی دریافت/هزینه با مبلغ، تاریخ و حساب پر باز می‌شود.
// متنی که اینجا چسبانده یا به اشتراک گذاشته شود فقط در همین دستگاه خوانده می‌شود: نه ذخیره می‌شود و نه به سرور می‌رود.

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
    .replace(/[‌\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, ' ')
    .replace(/\b(?:balance|bal|available|avbl)\b/gi, 'مانده') // مانده انگلیسی هم مبلغ تراکنش نیست
    .replace(/[−–—]/g, '-').replace(/＋/g, '+')
    .replace(/(\d)[٬،](?=\d{3})/g, '$1,')
    // «برداشت 1 200 000»: جداکننده فاصله، فقط کنار نام مبلغ؛ شماره حساب فاصله‌دار مبلغ نمی‌شود.
    .replace(/((?:مبلغ|واریز|برداشت|خرید|انتقال|مانده|موجودی)[^\d\n]{0,15}\d{1,3})((?: \d{3}(?!\d))+)/g, (_, head, rest) => head + rest.replace(/ /g, ','))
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
  if (/(?<!کا)رمز(?!\s*ارز)|کلمه\s*ی?\s*عبور|گذر\s*واژه|پس\s*ورد|(?<![\u0600-\u06FF])کد\s*(?:تایید|تأیید|ورود|فعال|امنیت|محرمانه|احراز|شما|یک)|یک\s*بار\s*مصرف|password|passcode|one[\s-]*time|\b(?:OTP|PIN|CVV2?)\b|(?:verification|security|login)\s+code/i.test(text)) {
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

async function openBankSms(text = '', note = '', shared = false) {
  if (!_bankSmsCan('in') && !_bankSmsCan('out')) {
    showToast('برای ثبت دریافت یا هزینه اجازه ندارید', 'error');
    return;
  }
  _bankSms = { parsed: null, amount: 0, unit: 'rial', unitPicked: false, amountPicked: false, accountPicked: null, ready: false };
  openModal('📩 ثبت از پیامک بانک', `
    ${_bankInboxAllowed() ? '<button type="button" class="btn btn-ghost btn-sm bank-sms-auto" onclick="openBankSmsInbox()">⚡ ثبت خودکار و پیامک‌های منتظر</button>' : ''}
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
  if (!document.getElementById('bank-sms-result')) return;
  _bankSmsRender();
  // واریزی که از برنامه پیامک آمده و مبلغش روشن است، یک‌راست می‌پرسد از طرف کی بود.
  const { parsed } = state;
  if (shared && parsed?.ok && parsed.kind === 'in' && parsed.amounts.length === 1 && _bankSmsCan('in') && _mainCurrency() === 'تومان') await _bankSmsChoose('in');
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
  const kinds = [['in', '💰 دریافت؛ از کی بود؟'], ['out', '✓ ثبت هزینه']].filter(([kind]) => _bankSmsCan(kind));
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
    ${parsed.kind ? '' : '<div class="bank-sms-question">این تراکنش چیست؟</div>'}
    <div class="bank-sms-kinds">${kinds.map(([kind, label]) =>
      `<button type="button" class="btn ${parsed.kind === kind ? 'btn-primary' : 'btn-ghost'}" onclick="_bankSmsChoose('${kind}')">${label}</button>`).join('')}</div>
    ${_bankSmsCan('out') ? '<button type="button" class="btn btn-ghost btn-sm" onclick="_bankSmsChoose(\'out\', true)">هزینه با فرم کامل</button>' : ''}`;
}

async function _bankSmsChoose(kind, fullForm = false) {
  if (!_bankSms?.parsed?.ok || !_bankSmsCan(kind)) return;
  const state = _bankSms;
  Object.assign(state, { toman: _bankSmsToman(state.amount, state.unit), dateText: _bankSmsDateText(), accountId: _bankSmsAccountId() });
  if (!(state.toman > 0)) { showToast('مبلغ تراکنش معتبر نیست', 'error'); return; }
  state.text = document.getElementById('bank-sms-text')?.value || '';
  if (kind === 'out' && !fullForm && _mainCurrency() === 'تومان') {
    if (!state.accountId && (_db.financial_accounts || []).length) {
      document.getElementById('bank-sms-account')?.focus();
      showToast('از کدام حساب کم شده؟ یک بار انتخاب کنید', 'error');
      return;
    }
    _bankSmsRememberAccount(state.accountId);
    await _bankSmsOpenExpense(state);
    const before = new Set((_db.expenses || []).map(row => String(row.id)));
    saveExpense();
    const saved = (_db.expenses || []).find(row => !before.has(String(row.id)));
    if (saved) _tpShowActionToast(`هزینه ${fmt(saved.amount)} ثبت شد ✓`, 'نوشتن دسته', () => openExpenseForm(saved.id), 6500);
    return;
  }
  _bankSmsRememberAccount(state.accountId);
  if (kind === 'out') return _bankSmsOpenExpense(state);
  const complete = await _bankSmsLoadPeople();
  if (_bankSms !== state || !document.getElementById('bank-sms-result')) return;
  _bankSmsPickCustomer(state, complete);
}

// در اولین بار شدن روی یک دستگاه، پرچم «کامل است» می‌تواند جلوتر از خود ردیف‌ها باشد؛ تعداد واقعی هم سنجیده می‌شود.
// بدون فهرست کامل، شخصِ موجود دیده نمی‌شود و ممکن است دوباره ساخته شود.
async function _bankSmsLoadPeople() {
  const keys = ['students', 'packages', 'payments', 'reminders'];
  if (!_sbSession?.token) return true;
  for (let tries = 0; tries < 6; tries += 1) {
    try {
      await _ensureCompleteBusinessParts(keys);
      const short = keys.filter(key => !_paginatedCollectionFullyLoaded(key));
      if (!short.length) return true;
      for (const key of short) await _loadBusinessPage(key, { reset: true });
      if (keys.every(key => _paginatedCollectionFullyLoaded(key))) return true;
    } catch (e) {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return false;
}
const _bankSmsPersonName = row => [row.name, row.lname].filter(Boolean).join(' ');

// پیشنهادها به ترتیب: سررسید یا مانده هم‌مبلغ، نامی که در خود پیامک آمده، کسی که قبلاً همین مبلغ را داده است.
function _bankSmsPeople(state) {
  const people = _studentsForFinance();
  const rows = _bankSmsSuggestions(state.toman, state.currency).map(row => ({ ...row }));
  const add = (sid, why) => { if (rows.length < 6 && people.some(row => Number(row.id) === Number(sid)) && !rows.some(row => row.sid === Number(sid))) rows.push({ sid: Number(sid), reminder: null, why }); };
  const text = state.text ? ' ' + _tpSearchNormalize(state.text) + ' ' : '';
  if (text) for (const row of people) {
    const name = _tpSearchNormalize(_bankSmsPersonName(row));
    if (name.includes(' ') && text.includes(' ' + name + ' ')) add(row.id, 'نامش در پیامک هست');
  }
  const currency = state.currency || _mainCurrency();
  (_db.payments || []).filter(row => Number(row.amount) === state.toman && _moneyCurrency(row.currency) === _moneyCurrency(currency))
    .sort((x, y) => _jalaliKey(y.date_jalali) - _jalaliKey(x.date_jalali)).slice(0, 20).forEach(row => add(row.student_id, 'قبلاً همین مبلغ را داده'));
  return { people, rows };
}

// «از طرف کی بود؟»: یک انتخاب و یک تأیید. ردیف فایل بانک (fromFile) مثل قبل فرم کامل را باز می‌کند.
function _bankSmsPickCustomer(state, complete = true) {
  const { people, rows } = _bankSmsPeople(state);
  Object.assign(state, { people, suggestions: rows, picked: null, complete });
  const accounts = state.fromFile ? [] : _db.financial_accounts || [];
  const duplicates = state.fromFile ? [] : _bankSmsDuplicates(state.toman, state.dateText);
  openModal('💰 از طرف کی بود؟', `
    <div class="bank-sms-card" id="bank-sms-who"><div class="bank-sms-amount">${fmt(state.toman)} <small>${escapeHtml(state.currency || 'تومان')}</small></div>
      <div class="bank-sms-meta">${DateService.disp(state.dateText)}</div>
      ${accounts.length ? `<label class="form-label" for="bank-sms-to">واریز به حساب</label>
        <select class="form-select" id="bank-sms-to">${financialAccountOptionsHtml(state.accountId)}</select>` : ''}
      ${duplicates.length ? `<p class="bank-sms-warn">⚠️ همین مبلغ در همین تاریخ قبلاً ثبت شده: ${escapeHtml(duplicates.slice(0, 3).join('، '))}</p>` : ''}</div>
    <div class="form-group"><input class="form-input" id="bank-sms-search" autocomplete="off" aria-label="جست‌وجوی نام یا تلفن" placeholder="جست‌وجوی نام یا تلفن…" oninput="_bankSmsPeopleRender()"></div>
    ${complete ? '' : '<p class="bank-sms-warn">فهرست اشخاص کامل نرسیده؛ اینترنت را بررسی کنید و دوباره باز کنید.</p>'}
    <div class="bank-sms-suggestions" id="bank-sms-people" role="group" aria-label="اشخاص"></div>`, [
    { label: 'شخص را انتخاب کنید', cls: 'btn-primary bank-sms-save', action: '_bankSmsConfirmPerson()' },
    ...(state.fromFile ? [] : [{ label: 'فرم کامل', cls: 'btn-ghost', action: '_bankSmsConfirmPerson(true)' }]),
    { label: state.inboxId ? 'بعداً' : 'انصراف', cls: 'btn-ghost', action: 'closeModal()' },
  ]);
  _bankSmsPeopleRender();
}

function _bankSmsPeopleRender() {
  const root = document.getElementById('bank-sms-people');
  const state = _bankSms;
  if (!root || !state?.people) return;
  const typed = (document.getElementById('bank-sms-search')?.value || '').trim().replace(/\s+/g, ' ');
  const query = _tpSearchNormalize(typed);
  let rows;
  if (query) {
    const words = query.split(' ');
    rows = state.people.filter(row => { const text = _tpSearchNormalize([_bankSmsPersonName(row), row.phone, row.organization_name].join(' ')); return words.every(word => text.includes(word)); })
      .map(row => ({ sid: Number(row.id), why: '' }));
  } else {
    rows = [...state.suggestions, ...state.people.filter(row => !row.archived && !state.suggestions.some(item => item.sid === Number(row.id))).map(row => ({ sid: Number(row.id), why: '' }))];
  }
  const names = new Map(state.people.map(row => [Number(row.id), row]));
  const shown = rows.slice(0, 8);
  if (state.picked && !shown.some(row => row.sid === state.picked.sid)) shown.unshift(state.picked);
  const exact = state.people.some(row => _tpSearchNormalize(_bankSmsPersonName(row)) === query);
  const canAdd = query && !exact && state.complete && !(typeof _isTeamGuest === 'function' && _isTeamGuest());
  root.innerHTML = shown.map(row => {
    const on = state.picked?.sid === row.sid;
    const balance = Number(names.get(row.sid)?.balance || 0);
    return `<button type="button" class="btn ${on ? 'btn-primary' : 'btn-ghost'}" aria-pressed="${on}" onclick="_bankSmsPickPerson(${row.sid})"><b>${on ? '✓ ' : ''}${escapeHtml(_bankSmsPersonName(names.get(row.sid) || {}))}</b><small>${escapeHtml(row.why || (balance > 0 ? `مانده ${fmt(balance)}` : ''))}</small></button>`;
  }).join('') + (rows.length > shown.length ? `<p class="tp-field-hint">${fa(rows.length - shown.length)} نفر دیگر؛ نام را بنویسید</p>` : '')
    + (canAdd ? '<button type="button" class="btn btn-ghost" onclick="_bankSmsAddPerson()"><b>+ شخص تازه با همین نام</b></button>' : '')
    + (!shown.length && !canAdd ? '<p class="tp-field-hint">نام کسی که پول را فرستاده بنویسید.</p>' : '');
  const save = document.querySelector('.modal-overlay.open .bank-sms-save');
  if (save) {
    save.disabled = !state.picked;
    save.textContent = state.picked ? `${state.fromFile ? 'ادامه با' : '✓ ثبت برای'} ${_bankSmsPersonName(names.get(state.picked.sid) || {})}` : 'شخص را انتخاب کنید';
  }
}

function _bankSmsPickPerson(sid) {
  const found = _bankSms.suggestions.find(row => row.sid === Number(sid));
  _bankSms.picked = found || { sid: Number(sid), reminder: null, why: '' };
  _bankSmsPeopleRender();
}

async function _bankSmsAddPerson() {
  const state = _bankSms;
  const typed = (document.getElementById('bank-sms-search')?.value || '').trim().replace(/\s+/g, ' ');
  if (!typed || state.adding) return;
  state.adding = true;
  const [name, ...rest] = typed.split(' ');
  try {
    const added = await window.api.students.add({ name, lname: rest.join(' '), phone: '', date: formatJalali(...todayJalali()),
      customer_category: 'شخصی', referral_source: 'متفرقه', packages: [] });
    if (added?.id == null) return;
    state.people = _studentsForFinance();
    if (_bankSms === state && document.getElementById('bank-sms-people')) _bankSmsPickPerson(added.id);
  } finally { state.adding = false; }
}

async function _bankSmsConfirmPerson(fullForm = false) {
  const state = _bankSms;
  if (!state?.picked) { showToast('اول شخص را انتخاب کنید', 'error'); return; }
  const account = document.getElementById('bank-sms-to');
  if (account) {
    state.accountId = account.value;
    if (!state.accountId && !fullForm) { account.focus(); showToast('پول به کدام حساب آمده؟ یک بار انتخاب کنید', 'error'); return; }
    _bankSmsRememberAccount(state.accountId);
  }
  const claimed = state.inboxId && !fullForm;
  if (claimed) {
    if (state.saving) return;
    state.saving = true;
    try { await _bankInboxCall('/items/' + state.inboxId + '/status', 'POST', { status: 'done', claim: true }); }
    catch (e) {
      state.saving = false;
      _bankInboxError(e);
      if (e.code === 'item_already_done') await openBankSmsInbox();
      return;
    }
  }
  _bankSmsOpenPayment(state, state.picked.sid, state.picked.reminder);
  if (fullForm || state.fromFile) return;
  // همان فرم پر و همان ذخیره معمولی؛ اگر ذخیره ایرادی بگیرد، فرم باز می‌ماند تا کاربر درستش کند.
  await savePayment(state.picked.sid);
  // ذخیره نشد: واریز دوباره منتظر می‌شود تا گم نشود.
  if (claimed && window._tpBankSmsTarget) await _bankInboxStatus(state.inboxId, 'pending').catch(() => {});
  if (state.inboxId && !window._tpBankSmsTarget && (_bankInbox?.pending || []).some(row => row.id !== state.inboxId)) {
    await window._tpBankSmsClosing;
    await openBankSmsInbox();
  }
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
  // واریزی که از گوشی رسیده، بعد از ذخیره همین فرم از فهرست منتظر بیرون می‌رود.
  window._tpBankSmsTarget = state.inboxId
    ? { id: state.inboxId, sid: studentId, amount: state.toman, key: state.parsed.accountTail, at: Date.now() } : null;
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
  const complete = await _bankSmsLoadPeople();
  if (_bankSms === state && document.getElementById('bank-rec')) _bankSmsPickCustomer(state, complete);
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
  return openBankSms(text, text ? '' : 'متن پیامک نرسید؛ آن را کپی کنید و اینجا بچسبانید.', !!text);
}

// ── ثبت خودکار با نسخه اندروید (۱۴۰۵/۱۰/۱۱) ─────────────────────────────────────
// گوشی پیامک بانک را به سرور می‌دهد (backend/utils/bankSms.js). برداشت روشن خودش هزینه می‌شود؛
// واریز و موردهای مشکوک اینجا منتظر تأیید می‌مانند.
let _bankInbox = null;
const BANK_INBOX_REASON = {
  unknown_account: 'این برداشت از کدام حساب است؟ بعد از این خودش شناخته می‌شود.',
  maybe_recorded: 'همین مبلغ نزدیک همین تاریخ قبلاً از همین حساب ثبت شده است.',
  cheque: 'این پیامک درباره چک است؛ اگر چک را اینجا ثبت کرده‌اید، همان‌جا وصولش کنید و این را رد کنید.',
  locked: 'تاریخ این پیامک در دوره مالی قفل‌شده است.',
  currency: 'ارز اصلی شما تومان یا ریال نیست؛ دستی ثبت کنید.',
  unclear: 'نوع تراکنش از متن پیامک روشن نبود.',
};

function _bankInboxAllowed() {
  return !(typeof _isTeamGuest === 'function' && _isTeamGuest()) && !!_sbSession?.token;
}

async function _bankInboxCall(path, method = 'GET', body = null) {
  const response = await _apiFetch('/api/bank-sms' + path + _workspaceQuery(), { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.error || 'bank_sms_failed'), { code: payload.error || '' });
  return payload;
}

function _bankInboxError(error) {
  const text = {
    finance_period_locked: 'تاریخ این پیامک در دوره مالی قفل‌شده است',
    unsupported_currency: 'ارز اصلی شما تومان یا ریال نیست؛ دستی ثبت کنید',
    account_not_found: 'این حساب هنوز به سرور نرسیده؛ چند لحظه بعد دوباره بزنید',
    item_already_done: 'این مورد قبلاً ثبت شده است',
  }[error?.code] || 'انجام نشد؛ اینترنت را بررسی کنید و دوباره بزنید';
  showToast(text, 'error');
}

async function openBankSmsInbox(fromNotice = false) { // شناسه پیامک، یا true برای تازه‌ترین
  if (!_bankInboxAllowed()) {
    showToast('ثبت خودکار فقط برای صاحب حساب و بعد از ورود است', 'error');
    return;
  }
  const state = _bankInbox = { pending: [], recorded: [], devices: [], code: null };
  openModal('⚡ ثبت خودکار پیامک بانک', '<div id="bank-inbox" aria-live="polite"><p class="tp-field-hint">در حال دریافت…</p></div>',
    [{ label: 'بستن', cls: 'btn-ghost', action: 'closeModal()' }]);
  try {
    await Promise.all([_ensureCompleteBusinessParts(['expenses']), _ensureDocumentParts(['financial_accounts', 'account_transfers'])]);
  } catch (e) {}
  await _bankInboxReload(state);
  if (!fromNotice || _bankInbox !== state || state.failed) return;
  const row = fromNotice === true ? state.pending[0] : state.pending.find(item => item.id === fromNotice);
  if (row?.kind === 'in') await _bankInboxReceipt(row.id);
  else if (!row && fromNotice !== true && !state.recorded.some(item => item.id === fromNotice) && state.pending.length === state.pending_total) showToast('این پیامک قبلاً رسیدگی شده است', 'info');
}

async function _bankInboxReload(state = _bankInbox) {
  if (!state) return;
  try {
    Object.assign(state, await _bankInboxCall('/inbox'));
    state.failed = false;
  } catch (e) { state.failed = true; }
  if (_bankInbox === state) _bankInboxRender();
}

// ثبتِ سرور باید همین حالا روی این دستگاه هم دیده شود، نه در نوبت بعدی همگام‌سازی.
async function _bankInboxPull() {
  try { await _pollServerStatus({ fromResume: true }); } catch (e) {}
  if (currentPage === 'expenses' || currentPage === 'dashboard' || currentPage === 'transactions') renderPage();
}

const _bankInboxItem = id => [...(_bankInbox?.pending || []), ...(_bankInbox?.recorded || [])].find(row => row.id === id);
function _bankInboxHead(row) {
  const toman = _bankSmsToman(row.amount, row.unit);
  const source = [row.bank ? 'بانک ' + row.bank : '', row.account_tail ? 'حساب …' + fa(row.account_tail) : ''].filter(Boolean).join(' · ');
  const label = row.kind === 'in' ? 'واریز' : row.kind === 'out' ? 'برداشت' : 'تراکنش';
  return `<div class="bank-inbox-head"><b>${label} ${fmt(toman)} <small>${_curShort()}</small></b>
    <span class="bank-sms-meta">${DateService.disp(row.date_jalali)}${source ? ' · ' + escapeHtml(source) : ''}</span></div>`;
}

// واریزی که هم‌مبلغ یک برداشتِ خودکار است، بیشتر وقت‌ها جابه‌جایی بین حساب‌های خود کاربر است.
function _bankInboxTwin(row) {
  const amount = _bankSmsToman(row.amount, row.unit);
  const day = _jalaliDayNum(row.date_jalali);
  return (_db.expenses || []).find(item => item.source === 'bank_sms' && item.bank_sms_review && Number(item.amount) === amount &&
    Math.abs(_jalaliDayNum(item.date_jalali) - day) <= 1) || null;
}
function _bankInboxAccountOf(row) {
  const found = (_db.financial_accounts || []).filter(item => (item.sms_tails || []).includes(row.account_key));
  return found.length === 1 ? found[0] : null;
}

function _bankInboxPendingHtml(row) {
  const accounts = _db.financial_accounts || [];
  const buttons = [];
  let extra = '';
  if (row.kind !== 'out') {
    buttons.push(`<button type="button" class="btn btn-primary btn-sm" onclick="_bankInboxReceipt('${row.id}')">💰 از طرف کی بود؟</button>`);
    const twin = _bankInboxTwin(row);
    if (twin) extra += `<p class="tp-field-hint">برداشتی با همین مبلغ هم ثبت شده؛ اگر پول را بین حساب‌های خودتان جابه‌جا کرده‌اید:</p>`;
    if (twin) buttons.push(`<button type="button" class="btn btn-ghost btn-sm" onclick="_bankInboxTransfer('${row.id}','${twin.id}')">🔄 انتقال بین حساب‌های خودم</button>`);
  }
  if (row.kind !== 'in') {
    const known = _bankInboxAccountOf(row);
    if (accounts.length) {
      extra += `<select class="form-select" id="bank-inbox-acc-${row.id}" aria-label="حساب مالی">${known ? '' : '<option value="">کدام حساب؟</option>'}${accounts.map(item =>
        `<option value="${escapeHtml(String(item.id))}" ${known === item ? 'selected' : ''}>${escapeHtml(item.name || '')}</option>`).join('')}</select>`;
      buttons.push(`<button type="button" class="btn ${row.kind ? 'btn-primary' : 'btn-ghost'} btn-sm" onclick="_bankInboxRecord('${row.id}')">🧾 ثبت هزینه</button>`);
    } else {
      extra += '<p class="bank-sms-warn">اول حساب بانکی خود را بسازید تا برداشت از آن کم شود.</p>';
      buttons.push('<button type="button" class="btn btn-primary btn-sm" onclick="openFinancialAccounts()">ساخت حساب</button>');
    }
  }
  buttons.push(`<button type="button" class="btn btn-ghost btn-sm" onclick="_bankInboxDismiss('${row.id}')">لازم نیست</button>`);
  return `<div class="bank-sms-card">${_bankInboxHead(row)}
    ${BANK_INBOX_REASON[row.reason] ? `<p class="tp-field-hint">${BANK_INBOX_REASON[row.reason]}</p>` : ''}${extra}
    <div class="bank-inbox-actions">${buttons.join('')}</div></div>`;
}

function _bankInboxRecordedHtml(row) {
  const expense = (_db.expenses || []).find(item => String(item.id) === String(row.expense_id));
  if (!expense || !expense.bank_sms_review) return '';
  const account = (_db.financial_accounts || []).find(item => String(item.id) === String(expense.account_id));
  return `<div class="bank-sms-card">${_bankInboxHead(row)}<p class="tp-field-hint">از «${escapeHtml(account?.name || '')}» کم شده است.</p>
    <div class="bank-inbox-actions"><button type="button" class="btn btn-primary btn-sm" onclick="_bankInboxEdit('${expense.id}')">نوشتن دسته و شرح</button>
    ${(_db.financial_accounts || []).length > 1 ? `<button type="button" class="btn btn-ghost btn-sm" onclick="_bankInboxPickTransfer('${row.id}')">به حساب خودم رفته</button>` : ''}</div></div>`;
}

function _bankInboxRender() {
  const root = document.getElementById('bank-inbox');
  const state = _bankInbox;
  if (!root || !state) return;
  if (state.failed) {
    root.innerHTML = '<p class="bank-sms-warn">فهرست از سرور نرسید؛ این بخش اینترنت لازم دارد.</p><button type="button" class="btn btn-ghost btn-sm" onclick="_bankInboxReload()">تلاش دوباره</button>';
    return;
  }
  const review = state.recorded.map(_bankInboxRecordedHtml).filter(Boolean);
  const list = state.pending.length || review.length ? `
    ${state.pending.length ? `<div class="bank-sms-question">منتظر تأیید شما (${fa(state.pending_total || state.pending.length)})</div>${state.pending_total > state.pending.length ? `<p class="tp-field-hint">${fa(state.pending.length)} مورد تازه‌تر اینجاست؛ با رسیدگی به آن‌ها، قدیمی‌ترها می‌آید.</p>` : ''}${state.pending.map(_bankInboxPendingHtml).join('')}` : ''}
    ${review.length ? `<div class="bank-sms-question">خودکار ثبت شد؛ دسته‌اش مانده (${fa(review.length)})</div>${review.join('')}` : ''}`
    : state.devices.length ? '<p class="tp-field-hint">چیزی منتظر شما نیست.</p>' : '';
  root.innerHTML = list + _bankInboxDevicesHtml(state);
}

function _bankInboxDevicesHtml(state) {
  const android = /Android/i.test(navigator.userAgent);
  const pkg = 'ir.teampulse.app' + (_tpIsStaging() ? '.staging' : '');
  const code = state.code ? `
    <div class="bank-sms-card"><div class="bank-sms-amount" dir="ltr">${state.code.slice(0, 4)}-${state.code.slice(4)}</div>
      <p class="tp-field-hint">این کد ۱۰ دقیقه اعتبار دارد. در گوشی، برنامه اندروید تیم‌پالس را باز کنید و همین کد را بنویسید.</p>
      ${android ? `<a class="btn btn-primary" href="intent://pair?code=${state.code}#Intent;scheme=teampulse;package=${pkg};end">وصل کردن همین گوشی</a>` : ''}</div>` : '';
  return `<div class="bank-sms-question">گوشی‌های وصل‌شده</div>
    ${state.devices.length ? state.devices.map(row => `<div class="bank-inbox-device"><span>📱 ${escapeHtml(row.name)}</span>
      <button type="button" class="btn btn-ghost btn-sm" onclick="_bankInboxUnpair('${escapeHtml(row.id)}')">قطع اتصال</button></div>`).join('')
      : '<p class="tp-field-hint">با برنامه اندروید تیم‌پالس، پیامک بانک همان لحظه ثبت می‌شود: برداشت خودکار، واریز با تأیید شما. آیفون این اجازه را به هیچ برنامه‌ای نمی‌دهد.</p>'}
    ${android && state.devices.length ? `<a class="btn btn-ghost" href="intent://settings#Intent;scheme=teampulse;package=${pkg};end">فرستنده‌های بانک در همین گوشی</a>` : ''}
    ${code || '<button type="button" class="btn btn-ghost" onclick="_bankInboxPairCode()">+ وصل کردن گوشی اندروید</button>'}
    <p class="tp-field-hint">فقط پیامک فرستنده‌هایی که خودتان اضافه کنید فرستاده می‌شود. پیامک رمز فرستاده نمی‌شود، متن پیامک روی سرور خوانده می‌شود ولی ذخیره نمی‌شود.</p>`;
}

async function _bankInboxPairCode() {
  const state = _bankInbox;
  try { state.code = (await _bankInboxCall('/pair-code', 'POST', {})).code; } catch (e) { return _bankInboxError(e); }
  if (_bankInbox === state) _bankInboxRender();
}

async function _bankInboxUnpair(id) {
  if (!await tpConfirm('اتصال این گوشی قطع شود؟ پیامک‌های بعدی دیگر خودکار ثبت نمی‌شود.')) return;
  try { await _bankInboxCall('/devices/' + encodeURIComponent(id), 'DELETE'); } catch (e) { return _bankInboxError(e); }
  await openBankSmsInbox();
}

async function _bankInboxRecord(id) {
  if (_bankInbox?.busy) return;
  const accountId = document.getElementById('bank-inbox-acc-' + id)?.value || '';
  if (!accountId) { showToast('حساب را انتخاب کنید', 'error'); return; }
  const state = _bankInbox;
  state.busy = true;
  try {
    const result = await _bankInboxCall('/items/' + id + '/record', 'POST', { account_id: accountId });
    showToast(result.recorded > 1 ? `${fa(result.recorded)} برداشت این حساب ثبت شد ✓` : 'برداشت ثبت شد ✓', 'success');
  } catch (e) { _bankInboxError(e); }
  state.busy = false;
  await _bankInboxPull();
  await _bankInboxReload(state);
}

async function _bankInboxStatus(id, status) {
  await _bankInboxCall('/items/' + id + '/status', 'POST', { status });
}
async function _bankInboxDismiss(id) {
  try { await _bankInboxStatus(id, 'ignored'); } catch (e) { return _bankInboxError(e); }
  const state = _bankInbox;
  await _bankInboxReload(state);
  _tpShowActionToast('از فهرست کنار رفت', 'بازگردانی', async () => {
    try { await _bankInboxStatus(id, 'pending'); } catch (e) { return _bankInboxError(e); }
    await _bankInboxReload(state);
  }, 6000);
}

function _bankInboxEdit(expenseId) {
  closeModal();
  openExpenseForm(Number(expenseId));
}

async function _bankInboxReceipt(id) {
  const row = _bankInboxItem(id);
  if (!row) return;
  const main = _mainCurrency();
  if (main !== 'تومان' && main !== 'ریال') { showToast(BANK_INBOX_REASON.currency, 'error'); return; }
  const account = _bankInboxAccountOf(row);
  const state = _bankSms = { toman: _bankSmsToman(row.amount, row.unit), currency: main, dateText: row.date_jalali,
    accountId: account ? String(account.id) : '', parsed: { accountTail: row.account_key }, inboxId: id };
  const complete = await _bankSmsLoadPeople();
  if (_bankSms === state && document.getElementById('bank-inbox')) _bankSmsPickCustomer(state, complete);
}

// بعد از ذخیره دریافت (savePayment): همان واریز از فهرست منتظر بیرون می‌رود و حسابش به خاطر سپرده می‌شود.
function _bankSmsReceiptSaved({ studentId, amount, accountId }) {
  const target = window._tpBankSmsTarget;
  window._tpBankSmsTarget = null;
  if (!target || String(target.sid) !== String(studentId) || Number(target.amount) !== Number(amount) || Date.now() - target.at > 30 * 60 * 1000) return;
  _bankSms = { parsed: { accountTail: target.key } };
  _bankSmsRememberAccount(accountId);
  window._tpBankSmsClosing = _bankInboxStatus(target.id, 'done').catch(() => showToast('دریافت ثبت شد؛ ولی این واریز هنوز در فهرست پیامک‌ها مانده است', 'info'));
}

function _bankInboxPickTransfer(id) {
  const row = _bankInboxItem(id);
  const expense = row && (_db.expenses || []).find(item => String(item.id) === String(row.expense_id));
  if (!expense) return;
  const others = (_db.financial_accounts || []).filter(item => String(item.id) !== String(expense.account_id));
  openModal('🔄 پول به کدام حساب خودتان رفته؟', `<div class="bank-sms-card">${_bankInboxHead(row)}</div>
    <p class="tp-field-hint">این برداشت از هزینه‌ها برداشته و «انتقال بین حساب‌ها» ثبت می‌شود.</p>
    <select class="form-select" id="bank-inbox-to" aria-label="حساب مقصد">${others.map(item => `<option value="${escapeHtml(String(item.id))}">${escapeHtml(item.name || '')}</option>`).join('')}</select>`, [
    { label: 'ثبت انتقال', cls: 'btn-primary', action: `_bankInboxSaveTransfer('${expense.id}')` },
    { label: 'بازگشت', cls: 'btn-ghost', action: 'openBankSmsInbox()' },
  ]);
}
function _bankInboxSaveTransfer(expenseId) {
  const to = document.getElementById('bank-inbox-to')?.value;
  if (to && _bankInboxToTransfer(expenseId, to)) void openBankSmsInbox();
}

async function _bankInboxTransfer(id, expenseId) {
  const row = _bankInboxItem(id);
  const expense = (_db.expenses || []).find(item => String(item.id) === String(expenseId));
  if (!row || !expense) return;
  const account = _bankInboxAccountOf(row);
  if (!account || String(account.id) === String(expense.account_id)) {
    const out = _bankInbox.recorded.find(item => String(item.expense_id) === String(expenseId));
    return out ? _bankInboxPickTransfer(out.id) : undefined;
  }
  if (!_bankInboxToTransfer(expenseId, account.id)) return;
  try { await _bankInboxStatus(id, 'done'); } catch (e) { _bankInboxError(e); }
  await _bankInboxReload();
}

// هزینه‌ی خودکار به انتقال تبدیل می‌شود؛ پول از جمع هزینه‌ها بیرون می‌رود ولی موجودی حساب مبدأ عوض نمی‌شود.
function _bankInboxToTransfer(expenseId, toAccountId) {
  const expense = (_db.expenses || []).find(item => String(item.id) === String(expenseId));
  if (!expense) return false;
  if (window._financeLockStopsAny?.([['expenses', expense, null], ['account_transfers', null, { date_jalali: expense.date_jalali }]])) return false;
  const now = new Date().toISOString();
  _db.account_transfers = _db.account_transfers || [];
  _db.account_transfers.push({ id: _nextId('account_transfers'), from_account_id: expense.account_id, to_account_id: Number(toAccountId) || toAccountId,
    amount: expense.amount, date_jalali: expense.date_jalali, note: expense.description || '', created_at: now, updated_at: now });
  _db.expenses = _db.expenses.filter(item => item !== expense);
  _recordDeletedItems('expenses', expense.id);
  if (typeof _enqueueDurableBusinessDelta === 'function') _enqueueDurableBusinessDelta('expenses', expense, 'delete');
  _save();
  if (expense.bank_sms_id) void _bankInboxStatus(expense.bank_sms_id, 'done').catch(() => {});
  showToast('انتقال بین حساب‌ها ثبت شد ✓', 'success');
  return true;
}

// سرور هم متن پیامک را با همین خواننده می‌خواند.
if (typeof module !== 'undefined' && module.exports) module.exports = { parseBankSms };
