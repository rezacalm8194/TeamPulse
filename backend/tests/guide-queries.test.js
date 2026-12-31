// راهنمای هوشمند، فاز ۲: گزارش از داده خود حساب و سه دستور تازه (چک، فاکتور، خرید از تأمین‌کننده).
// پاسخ مدل ساختگی است. محاسبه‌ها با خود تابع‌های برنامه و داده ساختگی سنجیده می‌شود، نه با نسخه دوم فرمول‌ها.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');
const { createAiService } = require('../utils/aiProviders');
const { guideChat, readGuideRequest } = require('../utils/aiGuide');
const { isHowTo, parseActionReply } = require('../utils/aiGuideAction');
const { QUERIES, parseQueryReply } = require('../utils/aiGuideQuery');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const USER = { id: 'u1', role: 'owner' };
const act = (action, fields, text, options) => parseActionReply(JSON.stringify({ action, fields }), text, options);
const ask = (query, params, text) => parseQueryReply(JSON.stringify({ query, params }), text);
const body = (question, extra) => ({ question, topics: ['cheques'], ...extra });
const plain = value => JSON.parse(JSON.stringify(value));

function service(t, reply) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  const sent = [];
  const ai = createAiService(db, { fetchImpl: async (url, init) => {
    sent.push(init.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] }));
  } });
  const main = ai.saveProvider({ name: 'AvalAI', base_url: 'https://api.avalai.ir/v1', api_key: 'aa-secret-key-1234567890' });
  ai.saveSettings({ enabled: true, audience: 'admin', daily_per_user: 5, monthly_total: 50, guide_for_all: true, guide_daily_per_user: 9, routes: { text: { provider: main.id, model: 'm1' } } });
  return { ai, sent };
}

// ── سمت سرور ──
const QUESTIONS = {
  sales_summary: ['این ماه چقدر دریافتی داشتیم؟', { range: 'this_month', metric: 'payments' }],
  customer_balance: ['مریم احمدی چقدر بدهکاره؟', { customer_name: 'مریم احمدی' }],
  top_debtors: ['بدهکارترین مشتری‌ها کیان؟', {}],
  top_customers: ['بهترین مشتری‌هام که بیشترین پول رو برام ساختن کیا بودن', { range: 'all' }],
  top_products: ['پرفروش‌ترین خدمات امسال', { range: 'this_year', metric: 'sales' }],
  account_balances: ['موجودی حساب‌هام چقدره؟', {}],
  net_worth: ['ارزش خالص کسب‌وکارم چقدره؟', {}],
  monthly_profit: ['سود ماه قبل چقدر شد؟', { range: 'last_month' }],
  low_stock: ['چی داره تموم میشه؟', {}],
  session_notes: ['نکات جلسه آخر با مریم احمدی چی بود؟', { customer_name: 'مریم احمدی', range: 'all' }],
  knowledge_search: ['دستورالعمل سحرخیزی که توی مرکز دانش نوشتم چیه؟', { topic: 'دستورالعمل سحرخیزی' }],
  schedule_agenda: ['فردا چه جلساتی دارم؟', { range: 'tomorrow', scope: 'sessions' }],
  upcoming_cheques: ['چک‌های این هفته چیا هستن؟', { range: 'this_week', direction: 'all' }],
  payment_reminders: ['یادآوری‌های پرداخت امروز چیا هستن؟', { range: 'today' }],
  stock_item: ['موجودی الکترود چقدره؟', { item_name: 'الکترود' }],
  goals_progress: ['پیشرفت اهدافم چقدره؟', {}],
  staff_performance: ['درصد انجام کارهای پرسنل چقدره؟', { customer_name: null }],
  trace_cheque: ['چک با صیادی 1234567890123456 مال کیه؟', { sayad_id: '1234567890123456', serial: null, amount: null, party_name: null }],
};

test('each question comes back as a structured query, without any figure', async t => {
  assert.deepEqual(Object.keys(QUESTIONS).sort(), Object.keys(QUERIES).sort());
  for (const [query, [text, params]] of Object.entries(QUESTIONS)) {
    assert.equal(isHowTo(text), false, text);
    // عدد و جوابی که مدل از خودش بسازد دور ریخته می‌شود.
    const { ai } = service(t, { query, params, answer: '۵ میلیون', total: 5000000 });
    assert.deepEqual(await guideChat(ai, USER, body(text)), { kind: 'query', query, params, issues: [] }, query);
  }
});

test('how-to questions stay with the guide; questions about the business do not', async t => {
  for (const q of ['چطور چک ثبت کنم؟', 'بدهکارترین مشتری‌ها رو از کجا ببینم؟', 'فاکتور را چجوری بزنم؟', 'گزارش فروش کجاست؟']) assert.equal(isHowTo(q), true, q);
  for (const q of ['وضعیت حساب رضا چیه؟', 'این هفته فروش چطور بود؟', 'فروش امروز چطوره؟', 'چک برگشتی داریم؟']) assert.equal(isHowTo(q), false, q);
  const { ai, sent } = service(t, { query: 'top_debtors', params: {} });
  assert.deepEqual(await guideChat(ai, USER, body('بدهکارترین مشتری‌ها رو از کجا ببینم؟')), { kind: 'guide', found: false, answer: '', topics: [] });
  assert.doesNotMatch(sent[0], /top_debtors/);
});

test('the range comes from the user\'s own words; an unknown one is said out loud', () => {
  const range = (query, text, given) => { const out = ask(query, { range: given }, text); return [out.params.range, out.issues.length > 0]; };
  assert.deepEqual(range('sales_summary', 'امروز چقدر فروش داشتیم؟', 'this_month'), ['today', false]);
  assert.deepEqual(range('sales_summary', 'ماه قبل چقدر فروختیم؟', 'this_month'), ['last_month', false]);
  assert.deepEqual(range('sales_summary', 'دیروز چقدر گرفتیم؟', null), ['yesterday', false]);
  assert.deepEqual(range('sales_summary', 'امسال چقدر فروختیم؟', null), ['this_year', false]);
  assert.deepEqual(range('sales_summary', 'چقدر فروختیم؟', 'drop table'), ['this_month', false]);
  assert.deepEqual(range('sales_summary', 'هفته پیش چقدر فروختیم؟', 'this_week'), ['this_month', true]);
  assert.deepEqual(range('schedule_agenda', 'کارهای عقب‌افتاده‌ام چیا هستن؟', 'today'), ['overdue', false]);
  assert.deepEqual(range('schedule_agenda', 'چه کارهایی دارم؟', null), ['today', false]);
  assert.deepEqual(range('upcoming_cheques', 'چک برگشتی داریم؟', null), ['bounced', false]);
  assert.deepEqual(range('upcoming_cheques', 'چک‌های این ماه', null), ['this_month', false]);
  // نامی که کاربر نگفته، پذیرفته نمی‌شود.
  assert.equal(ask('customer_balance', { customer_name: 'مریم رضایی' }, 'مریم چقدر بدهکاره؟').params.customer_name, null);
  assert.deepEqual(ask('sales_summary', { metric: 'x' }, 'این ماه چطور بود').params.metric, 'all');
  for (const query of ['constructor', '__proto__', 'delete_all', 5, null]) assert.equal(ask(query, {}, 'امروز'), null);
});

test('a cheque command: direction, rial, relative due date and the sayad number', () => {
  const text = 'یه چک ۵۰ میلیون تومنی از مریم گرفتم برای ۲۰ بهمن بانک ملت صیاد ۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶';
  const got = act('record_cheque', { direction: 'incoming', party_name: 'مریم', amount: '۵۰ میلیون تومن', due_date: '۲۰ بهمن', bank: 'ملت', sayad_id: '1234567890123456' }, text);
  assert.deepEqual(got.fields, { direction: 'incoming', party_name: 'مریم', amount: 50000000, due_date: '۲۰ بهمن', bank: 'ملت', sayad_id: '1234567890123456', note: null });
  assert.deepEqual([got.missing, got.issues], [[], []]);
  const out = act('record_cheque', { direction: 'outgoing', party_name: 'شرکت البرز', amount: '۱۲۰ میلیون ریال', due_date: 'اول اسفند' }, 'چک ۱۲۰ میلیون ریالی دادم به شرکت البرز برای اول اسفند');
  assert.deepEqual([out.fields.direction, out.fields.amount, out.fields.due_date, out.issues], ['outgoing', 12000000, 'اول اسفند', ['rial_converted']]);
  const bad = act('record_cheque', { direction: 'incoming', party_name: 'مریم', amount: '۵ میلیون', sayad_id: '1234' }, 'چک ۵ میلیونی از مریم گرفتم صیاد ۱۲۳۴');
  assert.equal(bad.fields.sayad_id, null);
  assert.ok(bad.issues.includes('unclear_sayad_id'));
  assert.equal(act('record_cheque', { sayad_id: '1234567890123456' }, 'یک چک ثبت کن').fields.sayad_id, null); // کاربر نگفته بود
});

test('an invoice command: several lines, quantities, unit prices and a discount', () => {
  const text = 'برای شرکت البرز فاکتور بزن ۲ تا دوره آموزش ۵۰ میلیونی و ۱ طراحی سایت ۲۰ میلیون با ۵ میلیون تخفیف';
  const got = act('create_invoice', { customer_name: 'شرکت البرز', items: [{ name: 'دوره آموزش', qty: '۲', unit_price: '۵۰ میلیون' }, { name: 'طراحی سایت', qty: '۱', unit_price: '۲۰ میلیون' }], discount: '۵ میلیون' }, text);
  assert.deepEqual(got.fields.items.map(row => [row.name, row.qty, row.unit_price]), [['دوره آموزش', 2, 50000000], ['طراحی سایت', 1, 20000000]]);
  assert.deepEqual([got.fields.customer_name, got.fields.discount, got.missing], ['شرکت البرز', 5000000, []]);
  const invented = act('create_invoice', { customer_name: 'علی', items: [{ name: 'میز', qty: '۳', unit_price: '۹ میلیون' }] }, 'برای علی فاکتور میز بزن');
  assert.ok(!invented.fields.items?.[0]?.unit_price);
  assert.deepEqual(act('create_invoice', { items: 'x' }, 'یک فاکتور بزن').missing.includes('items'), true);
});

test('a supplier purchase: unit price, or a total split by the quantity', () => {
  const unit = act('record_supplier_buy', { supplier_name: 'علی', item_name: 'کاغذ', qty: '۱۰', unit_price: '۲۰۰ هزار تومن' }, 'از علی ۱۰ تا کاغذ خریدم دونه‌ای ۲۰۰ هزار تومن');
  assert.deepEqual([unit.fields.supplier_name, unit.fields.item_name, unit.fields.qty, unit.fields.unit_price, unit.missing], ['علی', 'کاغذ', 10, 200000, []]);
  const total = act('record_supplier_buy', { supplier_name: 'علی', item_name: 'کارتن', qty: '۴', total_amount: '۲۰ میلیون ریال' }, 'از علی ۴ تا کارتن خریدم جمعا ۲۰ میلیون ریال');
  assert.deepEqual([total.fields.qty, total.fields.unit_price, total.issues], [4, 500000, ['rial_converted']]);
});

test('only the sayad number of a cheque survives the masking; phones, cards and accounts never leave', async t => {
  const { ai, sent } = service(t, { action: 'record_cheque', fields: {} });
  await guideChat(ai, USER, body('چک مریم ۰۹۱۲۳۴۵۶۷۸۹ صیاد ۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶ کارت ۶۰۳۷۹۹۷۵۱۲۳۴۵۶۷۸ شبا IR820540102680020817909002 m@x.com', { customers: ['محرمانه'], _db: { payments: ['محرمانه'] } }));
  assert.match(sent[0], /1234567890123456/);
  assert.doesNotMatch(sent[0], /محرمانه|0912|6037|8205|0817909|m@x/);
  assert.doesNotMatch(readGuideRequest(body('به شماره ۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶ زنگ بزن')).question, /1234567890123456/);
  assert.doesNotMatch(readGuideRequest(body('کارت ۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶ برای چک')).question, /1234567890123456/);
});

test('figures and names of an answer are never sent out: not in a request, not to the voice service', () => {
  const guide = read('app-guide.js');
  const request = guide.match(/async function tpGuideAsk[\s\S]*?\n\}/)[0];
  assert.match(request, /state === 'ok'/); // فقط جواب‌های راهنما در تاریخچه می‌رود
  const generic = request.match(/turn\.a = turn\.query\.view[^\n]*/)[0];
  assert.doesNotMatch(generic, /\$\{|say|local/);
  const section = guide.split('// ── گزارش‌ها')[1].split('// ── خواندن جواب')[0];
  assert.doesNotMatch(section, /_apiFetch|fetch\(|\/api\//);
  const speak = guide.split('// ── خواندن جواب')[1];
  for (const call of speak.match(/_apiFetch\([^\n]*/g)) assert.doesNotMatch(call, /local/);
  assert.match(speak, /localService === true/);
});

// ── سمت برنامه: محاسبه با تابع‌های واقعی ──
const FILES = ['app.js', 'app-extra.js', 'app-finance.js', 'app-todos.js', 'app-suppliers.js'].map(read);
// تعریف‌ها به ترتیب خود فایل‌ها چیده می‌شوند، چون بعضی ثابت‌ها از ثابت قبلی ساخته شده‌اند.
function pick(name) {
  const fnRe = new RegExp(`^(?:async )?function ${name}\\([^\\n]*\\}$|^(?:async )?function ${name}\\([\\s\\S]*?\\)\\s*\\{[\\s\\S]*?\\n\\}`, 'm');
  const varRe = new RegExp(`^(?:const|let) ${name} = [^\\n]*;(?=\\s|$)|^(?:const|let) ${name} = [\\s\\S]*?\\n[\\]})]+;`, 'm');
  for (const [n, source] of FILES.entries()) {
    const found = source.match(fnRe) || source.match(varRe);
    if (found) return { at: n * 1e8 + found.index, code: found[0].replace(/^(?:const|let) /, 'var ') };
  }
  throw new Error('not found in the app: ' + name);
}
const NEEDS = ['escapeHtml', 'fa', 'faDigits', 'fmt', 'DateService', 'GMONTHS', 'JMONTHS', '_tpSearchNormalize', '_formatJalali', '_isClientStudent', '_mainCurrency', '_todayJalaliStr', 'chequeQueueRows', '_plPeriodLabel', '_moneyCurrency', '_addDays', '_partyRoles', '_isKnownCurrency', '_jalaliKey', 'chequeQueueDueDate', 'salesSummaryFigures', 'jalaliToGregorian', '_studentSummary', '_ALL_CURRENCIES', '_jalaliParse', 'parseJalali', '_plInPeriod', 'div', '_studentSummaryCache', '_studentsForFinance', '_todoCanView', 'enDigits', '_receiptState', '_normalizeQuickTodoText', '_numToPersianWords', '_isSupplierStudent', 'mod', '_studentRelMaps', '_studentListSummary', '_todoBelongsToActiveAccount', '_jalaliDaysInMonth', '_faNumWordAlt', 'gregorianToJalali', '_studentRelIndex', '_studentListSummaryCache', '_todoActiveOwnerId', '_daysUntil', '_FA_NUM_WORDS', 'jalaliWeekdayName', '_groupRowsByStudentId', '_rowsForStudent', '_todoIsMineScope', '_appTodayGregorianParts', '_quickTodoDayWordsToDigits', 'JWEEKDAY_FULL', '_resolvePackageType', '_todoIsOwnAssigned', '_timeZoneParts', '_quickTodoDayWordRe', '_packageTypeDisplayFields', '_teamEmail', '_appTimeZone', '_QUICK_TODO_ALL_MONTHS', '_QUICK_TODO_MONTHS', '_QUICK_TODO_GREGORIAN_NAMES', '_QUICK_TODO_GREGORIAN_MONTHS', 'PACKAGE_TYPE_ORPHAN_LABEL', '_todoOwnStaffIds', 'sortChequeQueueRows', '_QUICK_TODO_MONTH_END', 'PACKAGE_TYPE_ORPHAN_COLOR', '_todoOwnIdsCache', '_faDigits', '_isPackageChargeable', '_packagePaymentDueDate', '_todoSessionStaff', '_packageDefersUntilDue', '_todoCurrentTeamMember', '_packageQuantity', '_isTomanCurrency', '_todoIsStaffAssignedTask', '_fxBooksFrom', '_todoIsOverdue', '_jalaliToday', '_customerOwes', '_todoScheduledDate', '_tpTodoItemsForDay', '_homeIsAutoTodo', '_tpTodoWeekStartOf', '_expensePrevMonth'];
NEEDS.push('_canViewFinanceMargin', '_stockQty', '_stockStatus', '_computeCatalogInsights', '_salesPaceMap',
  '_jalaliDayNum', '_lastPurchasePrices', '_costMethod', '_costMethodLabel', '_costBook', '_averageCostBook', '_stockCostPrices', '_ensureCostParts', '_financePolicy', '_sortPurchasesNewestFirst', '_serviceMergeKey', '_serviceLabelKey',
  '_financialAccountBalance', 'loanDebit', 'loanAmountIn', '_computeProfitLossReport', '_rpCosts', '_rpMain',
  '_rpDay', '_forecastDate');
const APP = NEEDS.map(pick).sort((a, b) => a.at - b.at).map(row => row.code).join('\n');
const TODAY = [1405, 10, 5]; // شنبه
const d = value => value.replace(/\d/g, x => '۰۱۲۳۴۵۶۷۸۹'[x]);
const cheque = (status, amount, due) => ({ status, amount, due: d(due), recorded: d('1405/09/20'), sayad_id: '1', cleared: status === 1 ? d(due) : '' });
const DATA = () => ({
  students: [
    { id: 1, name: 'مریم', lname: 'احمدی', wallet: 500000 }, { id: 2, name: 'مريم', lname: 'رضایی' }, { id: 3, name: 'علی', lname: 'کاظمی', wallet: 0 },
    { id: 4, name: 'سارا', lname: 'محمودی' }, { id: 5, name: 'پخش', lname: 'البرز', is_client: false, is_supplier: true }, { id: 6, name: 'رضا', lname: 'قدیمی', archived: true },
  ],
  packages: [
    { id: 1, student_id: 1, type_id: 7, total_amount: 7000000, start_date: d('1405/10/05') }, { id: 2, student_id: 1, type_id: 7, total_amount: 3000000, initial_cost: 200000, start_date: d('1405/10/04') },
    { id: 3, student_id: 2, type_id: 7, total_amount: 9000000, start_date: d('1405/09/29') }, { id: 4, student_id: 3, type_id: 7, total_amount: 500, currency: 'دلار', start_date: d('1405/10/01') },
    { id: 5, student_id: 4, type_id: 7, total_amount: 1000000, start_date: d('1404/12/29') }, { id: 6, student_id: 6, type_id: 7, total_amount: 400000, start_date: d('1405/01/01') },
  ],
  payments: [
    { id: 1, student_id: 1, amount: 2500000, date_jalali: d('1405/10/05') }, { id: 2, student_id: 2, amount: 1000000, date_jalali: d('1405/09/30') },
    { id: 3, student_id: 3, amount: 100, currency: 'دلار', date_jalali: d('1405/10/03') }, { id: 4, student_id: 4, amount: 1000000, date_jalali: d('1405/10/02') },
    { id: 5, student_id: 1, amount: 0, date_jalali: d('1405/10/01'), cheque: cheque(0, 6000000, '1405/10/08') }, { id: 6, student_id: 2, amount: 0, date_jalali: d('1405/10/01'), cheque: cheque(0, 8000000, '1405/10/02') },
    { id: 7, student_id: 3, amount: 0, date_jalali: d('1405/10/01'), cheque: cheque(2, 5000000, '1405/09/30') }, { id: 8, student_id: 4, amount: 0, date_jalali: d('1405/10/01'), cheque: cheque(0, 700000, '1405/10/05') },
    { id: 9, student_id: 4, amount: 0, date_jalali: d('1405/10/01'), cheque: cheque(0, 900000, '1405/11/20') },
  ],
  expenses: [
    { id: 1, amount: 350000, date_jalali: d('1405/10/05') }, { id: 2, amount: 650000, date_jalali: d('1405/09/10') }, { id: 3, amount: 20, currency: 'دلار', date_jalali: d('1405/10/01') },
    { id: 4, supplier_id: 5, source: 'supplier_payment', supplier_payment_id: 4, amount: 0, date_jalali: d('1405/10/01'), cheque: cheque(0, 4000000, '1405/10/25') },
  ],
  sessions: [{ id: 1, student_id: 3, date_jalali: d('1405/10/05'), title: 'بازدید' }, { id: 2, student_id: 1, date_jalali: d('1405/09/28'), title: 'مشاوره' }],
  todos: [
    { id: 1, title: 'جلسه با مریم احمدی', date_jalali: d('1405/10/05'), time: '17:00', student_id: 1 }, { id: 2, title: 'خرید کاغذ', date_jalali: d('1405/10/05') },
    { id: 3, title: 'تماس با بیمه', date_jalali: d('1405/10/06'), time: '09:30' }, { id: 4, title: 'ارسال نمونه', date_jalali: d('1405/10/01'), student_id: 2 },
    { id: 5, title: 'تمام‌شده', date_jalali: d('1405/10/05'), done: true }, { id: 6, title: 'هفته بعد', date_jalali: d('1405/10/14') },
  ],
  staff: [], purchases: [], invoices: [],
});

function runtime({ perms = null, modules = {}, complete = true, data = DATA() } = {}) {
  const calls = [];
  const opener = name => async (...args) => { calls.push([name, ...args]); };
  const context = vm.createContext({
    console: { warn() {}, log: console.log }, META: {}, _db: data, allStudents: [], calls, document: { getElementById: () => null, querySelector: () => null }, setTimeout, Event, setInterval, clearInterval, Intl,
    _sbUser: { id: 'u' }, _teamAccessSession: () => (perms ? { ownerUserId: 'o', staffId: 1 } : null), _isTeamGuest: () => !!perms,
    _teamPerm: key => !perms || perms.includes(key), _teamCan: key => !perms || perms.includes(key) || (key === 'suppliers' && perms.includes('payments')), _moduleEnabled: key => modules[key] !== false,
    _tpEnsureChunk: async () => {}, _ensureCompleteBusinessParts: async () => {}, _ensureDocumentParts: async () => {},
    _tpPartLoaded: () => complete, _businessPartCompleteAndFresh: () => complete, _tpLocalPartsWhole: () => false, _loadTodoPage: async () => complete, _todoPagingState: () => ({ done: complete }),
    _packageTypesList: () => [{ id: 7, label: 'طراحی سایت' }, { id: 8, label: 'دوره آموزش' }], packageTypeDefaultPrice: () => 1500000, _saleCustomerPriceTier: () => 'retail',
    _entityWordPlain: plural => (plural ? 'مشتریان' : 'مشتری'), showToast: (...args) => calls.push(['toast', ...args]), currentPage: 'tutorial',
    openGeneralPaymentModal: opener('payment'), openSupplierPaymentModal: opener('supplierPayment'), openInvoiceForm: opener('invoice'), openSupplierPurchaseModal: opener('purchase'),
    openStudentDetail: opener('student'), openFinanceDestination: opener('finance'), _homeNavigate: opener('page'),
  });
  context.window = { api: { students: { getAll: async () => data.students } } };
  vm.runInContext([APP, '_todayJalali = () => [1405, 10, 5]; _nowMinutes = () => 600; _appTodayGregorianParts = () => ({ year: 2026, month: 12, day: 26 });', read('app-allocations.js'), read('app-guide.js')].join('\n'), context);
  const r = { context, calls, run: source => vm.runInContext(source, context) };
  r.query = async (query, params, issues = []) => {
    context.__turn = { q: 'x', a: '', topics: [], state: 'query', query: { type: query, params, issues, view: null } };
    await r.run('_tpGuideTurns().push(__turn); _tpQueryRun(__turn)');
    return context.__turn;
  };
  r.html = () => r.run('_tpQueryCardHtml(_tpGuideTurns().at(-1), 0)');
  return r;
}
const money = view => Object.fromEntries(view.stats.map(row => [row.label, plain([...row.money])]));

test('sales summary: exact sums and counts for every range, other currencies apart', async () => {
  const r = runtime();
  const figures = async (range, metric = 'all') => { const { view } = (await r.query('sales_summary', { range, metric })).query; return [money(view), plain(view.stats.map(row => row.count))]; };
  assert.deepEqual(await figures('today'), [{ فروش: [['تومان', 7000000]], دریافت: [['تومان', 2500000]], هزینه: [['تومان', 350000]], 'خالص گردش نقد (دریافت − هزینه)': [['تومان', 2150000]] }, ['۱ فروش', '۱ دریافت', '۱ هزینه', null]]);
  assert.deepEqual(await figures('yesterday', 'sales'), [{ فروش: [['تومان', 3200000]] }, ['۱ فروش']]);
  // هفته از شنبه است؛ ۱۴۰۵/۱۰/۰۴ جمعه هفته قبل بود.
  assert.deepEqual(await figures('this_week', 'sales'), [{ فروش: [['تومان', 7000000]] }, ['۱ فروش']]);
  assert.deepEqual(await figures('this_month'), [{ فروش: [['تومان', 10200000], ['دلار', 500]], دریافت: [['تومان', 3500000], ['دلار', 100]], هزینه: [['تومان', 350000], ['دلار', 20]], 'خالص گردش نقد (دریافت − هزینه)': [['تومان', 3150000], ['دلار', 80]] }, ['۳ فروش', '۳ دریافت', '۲ هزینه', null]]);
  assert.deepEqual(await figures('last_month'), [{ فروش: [['تومان', 9000000]], دریافت: [['تومان', 1000000]], هزینه: [['تومان', 650000]], 'خالص گردش نقد (دریافت − هزینه)': [['تومان', 350000]] }, ['۱ فروش', '۱ دریافت', '۱ هزینه', null]]);
  assert.deepEqual((await figures('this_year', 'sales'))[0], { فروش: [['تومان', 19600000], ['دلار', 500]] });
  assert.match(r.html(), /19,600,000 تومان|۱۹,۶۰۰,۰۰۰ تومان/);
  assert.match(r.html(), /500 دلار|۵۰۰ دلار/);
});

test('customer balance: wallet included, foreign currency apart, one chosen from several', async () => {
  const r = runtime();
  const turn = await r.query('customer_balance', { customer_name: 'مریم احمدی' });
  assert.deepEqual(money(turn.query.view), { 'بدهکار است': [['تومان', 7200000]], 'کیف پول (در مانده حساب شده)': [['تومان', 500000]] }); // 10٬200٬000 − 2٬500٬000 − 500٬000
  assert.match(r.html(), /مشاوره/);
  assert.match(turn.local, /مریم احمدی .* تومان بدهکار است/);
  const fx = await r.query('customer_balance', { customer_name: 'علی کاظمی' });
  assert.deepEqual(plain(fx.query.view.stats.map(row => [...row.money])).at(-1), [['دلار', 400]]);
  assert.match(fx.local, /دلار بدهکار/);
  const many = await r.query('customer_balance', { customer_name: 'مریم' });
  assert.equal(many.query.view, null);
  assert.equal((r.html().match(/<option value="\d/g) || []).length, 2);
  assert.match(r.html(), /tpGuideQueryPick/);
  await r.run("tpGuideQueryPick(_tpGuideTurns().length - 1, 'customer', '2')");
  assert.deepEqual(money(many.query.view), { 'بدهکار است': [['تومان', 8000000]] });
  await r.query('customer_balance', { customer_name: 'بهروز' });
  assert.match(r.html(), /«بهروز» در فهرست .* پیدا نشد/);
});

test('local reports recognize Persian variants and keep how-to questions in the guide', () => {
  const cases = [
    ['top_products', { range: 'all', metric: 'sales' }, ['پرفروش‌ترین کالاها', 'کدوم کالا بیشتر فروخته']],
    ['top_products', { range: 'all', metric: 'profit' }, ['پرسودترین کالاهام کدومان', 'چی بیشتر سود داده']],
    ['top_products', { range: 'this_month', metric: 'sales' }, ['پرفروش‌ترین خدمات این ماه']],
    ['account_balances', {}, ['توی بانک چقدر پول دارم', 'توی صندوق چقدر پول دارم', 'چقدر نقد دارم', 'موجودی کارت‌هام']],
    ['monthly_profit', { range: 'this_month' }, ['این ماه چقدر سود کردم', 'سود این ماه چقدر شد', 'تراز سود و زیان این ماه']],
    ['low_stock', {}, ['کالاهای ناموجود', 'کالاهای رو به اتمام', 'موجودی انبار چی کمه', 'چی باید بخرم']],
  ];
  for (const [query, params, questions] of cases) {
    for (const q of questions) assert.deepEqual(ask('other', {}, q), { kind: 'query', query, params, issues: [] }, q);
  }
  for (const q of ['موجودی حساب‌ها رو کجا ببینم؟', 'چطور پرفروش‌ترین کالاها را ببینم؟']) assert.equal(ask('other', {}, q), null);
});

test('local reports enforce staff access and module visibility before loading data', async () => {
  const denied = runtime({ perms: ['todolist'] });
  denied.context._apiFetch = () => assert.fail('local reports must not send a request');
  for (const key of ['top_products', 'account_balances', 'monthly_profit', 'low_stock']) {
    await denied.run('tpGuideAsk(' + JSON.stringify(QUESTIONS[key][0]) + ')');
    assert.match(denied.run('_tpGuideTurns().at(-1).a'), /دسترسی نداری/, key);
  }
  const stock = runtime({ perms: ['suppliers'] });
  assert.equal(stock.run("_tpQueryBlock('low_stock', {})"), '');
  assert.match(stock.run("_tpQueryBlock('top_products', {})"), /دسترسی نداری/);
  const sales = runtime({ perms: ['payments'] });
  assert.equal(sales.run("_tpQueryBlock('top_products', { metric: 'profit' })"), '');
  for (const type of ['monthly_profit', 'account_balances']) assert.match(sales.run("_tpQueryBlock('" + type + "', {})"), /دسترسی نداری/);
  assert.match(runtime({ modules: { suppliers: false } }).run("_tpQueryBlock('low_stock', {})"), /خاموش است/);
});

test('local report cards use real sales, purchase costs, settled cash and tracked stock', async () => {
  const data = DATA();
  data.package_types = [
    { id: 7, label: 'کالا', track_stock: true, min_stock: 2, stock_qty: 2, buy_price: 1000000 },
    { id: 8, label: 'ناموجود', track_stock: true, stock_qty: 0 },
    { id: 9, label: 'خدمت', stock_qty: 0 },
  ];
  data.financial_accounts = [{ id: 1, name: 'صندوق', opening_balance: 1000000 }];
  data.payments[0].account_id = data.payments[4].account_id = 1;
  data.expenses[0].account_id = 1;
  const r = runtime({ data });
  r.context._apiFetch = () => assert.fail('local report must not send a request');
  r.run('_tpGuideAi.guide = true');
  for (const type of ['top_products', 'account_balances', 'monthly_profit', 'low_stock']) {
    const q = type === 'monthly_profit' ? 'سود این ماه چقدره؟' : QUESTIONS[type][0];
    await r.run('tpGuideAsk(' + JSON.stringify(q) + ')');
    const turn = r.run('_tpGuideTurns().at(-1)');
    assert.equal(turn.query.type, type);
    assert.ok(turn.query.view, type);
    assert.match(r.html(), /رفتن به/);
    if (type === 'top_products') {
      assert.match(r.html(), /سود تقریبی/);
      assert.equal(r.run('_tpGuideFollowUps(_tpGuideTurns().at(-1))').match(/<button/g).length, 3);
    }
    if (type === 'account_balances') assert.deepEqual(money(turn.query.view)['جمع نقدینگی حساب‌ها و صندوق'], [['تومان', 3150000]]);
    if (type === 'monthly_profit') assert.deepEqual(money(turn.query.view)['سود تقریبی'], [['تومان', 7850000]]);
    if (type === 'low_stock') assert.deepEqual(plain(turn.query.view.rows.map(row => row.main)), ['ناموجود', 'کالا']);
  }
  const limited = runtime({ data, perms: ['students', 'suppliers'] });
  await limited.query('top_products', { range: 'all', metric: 'sales' });
  assert.doesNotMatch(limited.html(), /تومان|سود تقریبی/);
  assert.match(limited.run("_tpQueryBlock('top_products', { metric: 'profit' })"), /دسترسی نداری/);
});

test('top customers: colloquial questions, explicit periods and how-to exclusion', () => {
  for (const [q, range] of [
    [QUESTIONS.top_customers[0], 'all'], ['کی بیشترین پول رو برام ساخته؟', 'all'],
    ['پرخریدترین شاگردها امسال', 'this_year'], ['مشتری‌های برتر این ماه', 'this_month'],
    ['پرفروش‌ترین مشتری‌ها در کل', 'all'], ['کدام مشتری بیشترین پرداخت را داشت؟', 'all'],
    ['کیا بیشترین درآمد رو ساختن؟', 'all'], ['بیشترین خرید رو کی داشته؟', 'all'],
  ]) {
    assert.deepEqual(ask('other', {}, q), { kind: 'query', query: 'top_customers', params: { range }, issues: [] }, q);
  }
  assert.equal(ask('other', {}, 'بهترین مشتری‌ها را از کجا ببینم؟'), null);
});

test('top customers: local report ranks sales, shows settled receipts and respects permissions', async () => {
  const r = runtime({ perms: ['payments'] });
  r.context._db.students.push({ id: 7, name: 'هفتم' }, { id: 8, name: 'هشتم' });
  for (const id of [7, 8]) r.context._db.packages.push({ student_id: id, total_amount: 100000 * id });
  r.context._apiFetch = () => assert.fail('local report must not send a request');
  r.run('_tpGuideAi.guide = true');
  await r.run('tpGuideAsk(' + JSON.stringify(QUESTIONS.top_customers[0]) + ')');
  const rows = r.run('_tpGuideTurns().at(-1).query.view.rows');
  assert.deepEqual(plain(rows.map(row => row.main)), ['مریم احمدی', 'مريم رضایی', 'سارا محمودی', 'هشتم', 'هفتم']);
  assert.equal(rows[0].side, 'فروش ' + r.run('fmt(10200000)') + ' تومان');
  assert.equal(rows[0].meta, 'دریافت ' + r.run('fmt(2500000)') + ' تومان');
  assert.match(r.html(), /رفتن به پرونده‌ها/);
  assert.match(r.run('_tpGuideFollowUps(_tpGuideTurns().at(-1))'), /بدهکاران اصلی/);
  await r.run('tpGuideQueryGo(0)');
  assert.deepEqual(plain(r.calls.at(-1)), ['page', 'students']);
  const month = await r.query('top_customers', { range: 'this_month' });
  assert.equal(month.query.view.rows.length, 1);
  const denied = runtime({ perms: ['todolist'] });
  assert.match(denied.run("_tpQueryBlock('top_customers', {})"), /دسترسی نداری/);
});

test('top debtors: sorted, totalled and the same people as the balances page', async () => {
  const r = runtime();
  const { query, local } = await r.query('top_debtors', {});
  assert.deepEqual(plain(query.view.rows.map(row => row.main)), ['مريم رضایی', 'مریم احمدی', 'رضا قدیمی', 'علی کاظمی']);
  assert.deepEqual(money(query.view), { 'جمع مانده تسویه‌نشده': [['تومان', 15600000], ['دلار', 400]] });
  assert.match(local, /مريم رضایی/);
  await r.run('tpGuideQueryGo(0)');
  assert.deepEqual(plain(r.calls.at(-1)), ['finance', 'families']);
  assert.equal(r.run('stuChip'), 'debt');
});

test('agenda: today, tomorrow, week, overdue; done tasks stay out and meetings can be asked alone', async () => {
  const r = runtime();
  const list = async (range, scope = 'all') => plain((await r.query('schedule_agenda', { range, scope })).query.view.rows.map(row => row.main));
  assert.deepEqual(await list('today'), ['جلسه با مریم احمدی', 'خرید کاغذ', 'بازدید']);
  assert.deepEqual(await list('today', 'todos'), ['جلسه با مریم احمدی', 'خرید کاغذ']);
  assert.deepEqual(await list('today', 'sessions'), ['جلسه با مریم احمدی', 'بازدید']);
  assert.deepEqual(await list('tomorrow'), ['تماس با بیمه']);
  assert.match(r.html(), /۰۹:۳۰/);
  assert.deepEqual(await list('this_week'), ['جلسه با مریم احمدی', 'خرید کاغذ', 'بازدید', 'تماس با بیمه']);
  assert.deepEqual(await list('overdue'), ['ارسال نمونه']);
  assert.match(r.html(), /مريم رضایی/);
  const busy = DATA();
  busy.todos = Array.from({ length: 14 }, (_, i) => ({ id: i + 1, title: 'کار ' + i, date_jalali: d('1405/10/05') }));
  const full = runtime({ data: busy });
  assert.deepEqual(plain((({ rows, more }) => [rows.length, more])((await full.query('schedule_agenda', { range: 'today', scope: 'todos' })).query.view)), [10, 4]);
});

test('cheques: the asked range and direction, with a total for each side', async () => {
  const r = runtime();
  const cheques = async (range, direction = 'all') => { const { view } = (await r.query('upcoming_cheques', { range, direction })).query; return [money(view), view.rows.length]; };
  assert.deepEqual(await cheques('today'), [{ دریافتی: [['تومان', 700000]] }, 1]);
  assert.deepEqual(await cheques('this_week'), [{ دریافتی: [['تومان', 6700000]] }, 2]);
  assert.deepEqual(await cheques('this_month'), [{ دریافتی: [['تومان', 14700000]], پرداختی: [['تومان', 4000000]], 'تراز خالص چک‌ها (دریافتی − پرداختی)': [['تومان', 10700000]] }, 4]);
  assert.deepEqual(await cheques('this_month', 'outgoing'), [{ پرداختی: [['تومان', 4000000]] }, 1]);
  assert.deepEqual(await cheques('overdue'), [{ دریافتی: [['تومان', 8000000]] }, 1]);
  assert.match(r.html(), /۳ روز گذشته/);
  assert.deepEqual(await cheques('bounced'), [{ دریافتی: [['تومان', 5000000]] }, 1]);
  assert.deepEqual(await cheques('bounced', 'outgoing'), [{}, 0]);
  assert.match(r.html(), /چکی نیست/);
});

test('incomplete data gives an error, never a partial number', async () => {
  const r = runtime({ complete: false });
  for (const [query, [, params]] of Object.entries(QUESTIONS)) {
    if (query === 'schedule_agenda') r.context._db.todos = [];
    const turn = await r.query(query, params);
    assert.equal(turn.query.view, null, query);
    assert.equal(turn.local, null, query);
    assert.match(r.html(), /عدد ناقص نشان نمی‌دهم/, query);
    assert.doesNotMatch(r.html(), /tp-ask-stat/, query);
  }
});

test('staff without finance access see only "no access"; sections that are off say so', () => {
  const block = (options, type, params = {}) => runtime(options).run(`_tpQueryBlock('${type}', ${JSON.stringify(params)})`);
  for (const [type, [, params]] of Object.entries(QUESTIONS)) assert.equal(block({}, type, params), '', type);
  const seller = { perms: ['todolist', 'todo_create_self'] };
  for (const type of ['sales_summary', 'customer_balance', 'top_debtors', 'upcoming_cheques']) assert.match(block(seller, type), /دسترسی نداری/, type);
  assert.equal(block(seller, 'schedule_agenda'), '');
  assert.equal(block({ perms: ['payments'] }, 'sales_summary', { metric: 'sales' }), '');
  assert.match(block({ perms: ['payments'] }, 'sales_summary', { metric: 'expenses' }), /دسترسی نداری/);
  assert.match(block({ perms: ['payments'] }, 'upcoming_cheques', { direction: 'outgoing' }), /دسترسی نداری/);
  assert.match(block({ modules: { dashboard: false } }, 'top_debtors'), /خاموش است/);
  assert.match(block({}, 'nope'), /بلد نیستم/);
  const source = read('app-guide.js').match(/async function tpGuideAsk[\s\S]*?\n\}/)[0];
  assert.ok(source.indexOf('_tpQueryBlock') < source.indexOf('_tpQueryRun'));
});

test('staff with payments only: the summary leaves expenses out instead of showing a wrong zero', async () => {
  const r = runtime({ perms: ['payments'] });
  assert.deepEqual(Object.keys(money((await r.query('sales_summary', { range: 'this_month', metric: 'all' })).query.view)), ['فروش', 'دریافت']);
  await r.query('upcoming_cheques', { range: 'this_month', direction: 'all' });
  assert.match(r.html(), /چک‌های پرداختی در این جواب نیست/);
});

test('names and titles are escaped, and the buttons work under the page security policy', async () => {
  const data = DATA();
  const evil = '<img src=x onerror=alert(1)>"';
  data.students[1].name = evil; data.todos[1].title = evil; data.sessions[0].title = evil;
  const r = runtime({ data });
  for (const [query, params] of [['top_debtors', {}], ['schedule_agenda', { range: 'today', scope: 'all' }], ['upcoming_cheques', { range: 'overdue', direction: 'all' }], ['customer_balance', { customer_name: evil }], ['customer_balance', { customer_name: evil + 'x' }]]) {
    await r.query(query, params);
    assert.doesNotMatch(r.html(), /<img|\sonclick=|\sonchange=/, query);
  }
});

// ── سه فرم تازه ──
async function card(action, fields, options = {}, extra = {}) {
  const r = runtime(options);
  r.context._visitWhen = () => ({ date: d('1405/11/20') });
  r.context.__body = { action, fields: plain(fields), currency: 'تومان', issues: [], ...extra };
  r.context.readField = {};
  r.context.document.getElementById = id => ({ dataset: {}, dispatchEvent() {}, focus() {}, set value(v) { r.context.readField[id] = v; } });
  r.context.writeCalendarDateField = (id, value) => { r.context.readField[id] = value; };
  await r.run(`(async () => { const turn = { q: 'x', a: 'y', topics: [], state: 'action' }; _tpGuideTurns().push(turn); await _tpActPrepare(turn, __body); })()`);
  r.card = () => r.run('_tpActCardHtml(_tpGuideTurns()[0], 0)');
  r.open = async () => { await r.run('tpGuideActOpen(0)'); return plain(r.calls.at(-1)); };
  return r;
}

test('a cheque opens the receipt form or the supplier payment form, filled and unsaved', async () => {
  const fields = { direction: 'incoming', party_name: 'مریم احمدی', amount: 50000000, due_date: '۲۰ بهمن', bank: 'ملت', sayad_id: '1234567890123456', note: null };
  const r = await card('record_cheque', fields);
  assert.match(r.card(), /دریافتی[\s\S]*ملت[\s\S]*۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶/);
  assert.equal(r.calls.length, 0);
  const cheque = { due: d('1405/11/20'), bank: 'ملت', sayad_id: '1234567890123456' };
  assert.deepEqual(await r.open(), ['payment', true, { student_id: 1, amount: 50000000, currency: 'تومان', note: '', cheque }]);
  // تأمین‌کننده فقط بین تأمین‌کننده‌ها جستجو می‌شود.
  const out = await card('record_cheque', { ...fields, direction: 'outgoing', party_name: 'پخش البرز' });
  assert.match(out.card(), /تأمین‌کننده[\s\S]*پرداختی/);
  assert.deepEqual(await out.open(), ['supplierPayment', 5, null, true, { amount: 50000000, note: '', cheque }]);
  const none = await card('record_cheque', { ...fields, direction: 'outgoing', party_name: 'مریم احمدی' });
  assert.match(none.card(), /در فهرست تأمین‌کننده‌ها پیدا نشد/);
});

test('an invoice opens as a draft form with its lines; the listed price fills only a missing one', async () => {
  const r = await card('create_invoice', { customer_name: 'سارا', items: [{ name: 'دوره آموزش', qty: 2, unit_price: 50000000 }, { name: 'طراحی سایت', qty: null, unit_price: null }, { name: 'میز', qty: 1, unit_price: null }], discount: 5000000, note: 'فوری' });
  assert.match(r.card(), /قیمت فهرست/);
  assert.match(r.card(), /«میز» در فهرست کالا و خدمات نبود/);
  const [name, ...args] = await r.open();
  assert.deepEqual([name, ...args], ['invoice', '', false, false, 4, { student_id: 4, date_jalali: '', due_date_jalali: '', currency: 'تومان', internal_note: 'فوری',
    lines: [{ type_id: 8, name: 'دوره آموزش', quantity: 2, unit_price: 50000000 }, { type_id: 7, name: 'طراحی سایت', quantity: 1, unit_price: 1500000 }, { type_id: '', name: 'میز', quantity: 1, unit_price: 0 }] }]);
  assert.ok(r.context.readField['invoice-discount']);
  const unclear = await card('create_invoice', { customer_name: 'سارا', items: [{ name: 'طراحی سایت', qty: 1, unit_price: null, unclear: ['unit_price'] }] });
  assert.equal((await unclear.open())[5].lines[0].unit_price, 0); // قیمت گفته‌شده ولی ناروشن، با قیمت فهرست جایگزین نمی‌شود
});

test('a purchase needs a real supplier first; otherwise no form opens', async () => {
  const fields = { supplier_name: 'پخش البرز', item_name: 'کاغذ', qty: 10, unit_price: 200000, total_amount: null, date_jalali: 'دیروز', note: null };
  const r = await card('record_supplier_buy', fields);
  assert.deepEqual(await r.open(), ['purchase', 5, null, { items: [{ name: 'کاغذ', qty: 10, unit_price: 200000 }] }]);
  assert.ok(r.context.readField['sp-date']);
  const known = await card('record_supplier_buy', { ...fields, item_name: 'طراحی سایت' });
  assert.equal((await known.open())[3].items[0].type_id, 7);
  const none = await card('record_supplier_buy', { ...fields, supplier_name: 'بهروز' });
  assert.equal((await none.open())[0], 'toast');
});

test('new forms: permission, module and owner-only rules', () => {
  const block = (options, type, fields = {}) => runtime(options).run(`_tpActBlock('${type}', ${JSON.stringify(fields)})`);
  for (const type of ['record_cheque', 'create_invoice', 'record_supplier_buy']) {
    assert.equal(block({}, type), '', type);
    assert.match(block({ perms: ['todolist'] }, type), /دسترسی نداری|فقط از حساب صاحب/, type);
  }
  const seller = { perms: ['payments', 'suppliers'] };
  assert.equal(block(seller, 'record_cheque', { direction: 'incoming' }), '');
  assert.match(block(seller, 'record_cheque', { direction: 'outgoing' }), /پرداختی فقط از حساب صاحب/);
  assert.match(block(seller, 'record_supplier_buy'), /فقط از حساب صاحب/);
  assert.match(block({ modules: { invoices: false } }, 'create_invoice'), /خاموش است/);
  assert.match(block({ modules: { suppliers: false } }, 'record_supplier_buy'), /خاموش است/);
});

test('outgoing cheques follow what the server really sends to staff', () => {
  const { TEAM_COLLECTION_READ_PERMISSIONS } = require('../utils/teamTodoMerge');
  const keys = read('app-guide.js').match(/function _tpActSuppliersOn\(\)[^\n]*_tpAnyPerm\(([^)]*)\)/)[1].match(/\w+/g);
  assert.deepEqual(keys.sort(), [...TEAM_COLLECTION_READ_PERMISSIONS.expenses].sort());
  assert.equal(runtime({ perms: ['payments', 'suppliers'] }).run('_tpActSuppliersOn()'), true);
  assert.equal(runtime({ perms: ['payments'] }).run('_tpActSuppliersOn()'), false);
});

test('payment_reminders: parses ranges, totals open payment reminders and respects reminders permission', async () => {
  const parsed = parseQueryReply(JSON.stringify({ query: 'payment_reminders', params: { range: null } }), 'یادآوری‌های پرداخت عقب‌افتاده را نشان بده');
  assert.equal(parsed.query, 'payment_reminders');
  assert.equal(parsed.params.range, 'overdue');

  const data = DATA();
  data.reminders = [
    { id: 1, student_id: 1, title: 'قسط اول', amount: 2000000, due_date: d('1405/10/05'), done: false },
    { id: 2, student_id: 2, title: 'تمدید پکیج', amount: 3000000, due_date: d('1405/10/02'), done: false },
    { id: 3, student_id: 1, title: 'قسط هفته', amount: 1500000, due_date: d('1405/10/09'), done: false },
    { id: 4, student_id: 1, title: 'انجام‌شده', amount: 9000000, due_date: d('1405/10/05'), done: true },
  ];
  const r = runtime({ data });
  r.context._isPaymentReminder = () => true;
  const todayView = (await r.query('payment_reminders', { range: 'today' })).query.view;
  assert.deepEqual(money(todayView), { 'جمع یادآوری‌ها': [['تومان', 2000000]] });
  assert.equal(todayView.rows.length, 1);
  assert.match(todayView.notes[0], /عقب‌افتاده/);
  assert.equal(todayView.go[0], 'reminders');

  const lateView = (await r.query('payment_reminders', { range: 'overdue' })).query.view;
  assert.deepEqual(money(lateView), { 'جمع یادآوری‌ها': [['تومان', 3000000]] });
  assert.equal(lateView.rows.length, 1);

  const weekView = (await r.query('payment_reminders', { range: 'this_week' })).query.view;
  assert.deepEqual(money(weekView), { 'جمع یادآوری‌ها': [['تومان', 3500000]] });
  assert.equal(weekView.rows.length, 2);

  assert.match(runtime({ perms: ['todolist'] }).run("_tpQueryBlock('payment_reminders', { range: 'today' })"), /دسترسی نداری/);
  assert.equal(runtime({ perms: ['reminders'] }).run("_tpQueryBlock('payment_reminders', { range: 'today' })"), '');
});

test('session_notes: local query detects colloquial session questions, matches phonetically, and returns newest notes', async () => {
  const q1 = parseQueryReply('', 'نکاتی که تو جلسه آخر من با رضا حسن تبار گفته شده رو برام بفرست');
  assert.equal(q1?.query, 'session_notes');
  assert.equal(q1?.params?.customer_name, 'رضا حسن تبار');

  const q2 = parseQueryReply('', 'امروز توی جلسه‌ام با رضا حسن توار در مورد چی صحبت کردم؟');
  assert.equal(q2?.query, 'session_notes');
  assert.equal(q2?.params?.customer_name, 'رضا حسن توار');
  assert.equal(q2?.params?.range, 'today');

  const q3 = parseQueryReply('', 'ایراداتی که مهدیه داداش پور در مورد سیستم حسابداریشون بهم گفت امروز چی بود؟');
  assert.equal(q3?.query, 'session_notes');
  assert.equal(q3?.params?.customer_name, 'مهدیه داداش پور');
  assert.equal(q3?.params?.range, 'today');

  const data = DATA();
  data.students.push({ id: 20, name: 'رضا', lname: 'حسن تبار' }, { id: 21, name: 'مهدیه', lname: 'داداش پور' });
  data.sessions.push(
    { id: 10, student_id: 20, date_jalali: d('1405/10/01'), title: 'جلسه اول', notes: 'بررسی اهداف فصل زمستان' },
    { id: 11, student_id: 20, date_jalali: d('1405/10/05'), title: 'جلسه فروش', notes: 'تمرکز روی پیگیری سرنخ‌ها و افزایش نرخ تبدیل' },
    { id: 12, student_id: 21, date_jalali: d('1405/09/20'), title: 'جلسه قبل', notes: 'صحبت کلی' },
    { id: 13, student_id: 21, date_jalali: d('1405/10/05'), title: 'بررسی هلو', notes: 'ایراد اصلی گزارش سود و موجودی انبار بود' }
  );
  const r = runtime({ data });
  const turn = await r.query('session_notes', { customer_name: 'رضا حسن توار' });
  assert.equal(turn.query.customerId, 20);
  assert.equal(turn.query.view.rows.length, 2);
  assert.equal(turn.query.view.rows[0].main, 'جلسه فروش');
  assert.match(turn.query.view.rows[0].meta, /پیگیری سرنخ‌ها/);

  const todayTurn = await r.query('session_notes', { customer_name: 'مهدیه داداش پور', range: 'today' });
  assert.equal(todayTurn.query.customerId, 21);
  assert.equal(todayTurn.query.view.rows.length, 1);
  assert.equal(todayTurn.query.view.rows[0].main, 'بررسی هلو');
  assert.match(todayTurn.query.view.rows[0].meta, /موجودی انبار/);

  const noPerm = runtime({ perms: ['todolist'], data });
  assert.match(noPerm.run("_tpQueryBlock('session_notes', {})"), /دسترسی نداری/);
});

test('knowledge_search: local query finds fuzzy-matched Knowledge Center notes and enforces permissions', async () => {
  const q1 = parseQueryReply('', 'دستورالعمل سرخیزی من که توی مرکزی دانش نوشتم چیه؟');
  assert.equal(q1?.query, 'knowledge_search');
  assert.equal(q1?.params?.topic, 'دستورالعمل سرخیزی');

  assert.equal(parseQueryReply('{}', 'تو به بخش مرکز دانش تیمپالس هم دسترسی داری؟'), null);

  const data = DATA();
  data.instructions = [
    { id: 1, type: 'category', title: 'عادت‌ها', content: '' },
    { id: 2, parent_id: 1, type: 'note', title: 'دستورالعمل سحرخیزی', content: '<p>ساعت ۵ بیدار شو و اول ۲ لیوان آب بخور.</p>', tags: ['روتین'] },
    { id: 3, parent_id: 1, type: 'note', title: 'چک‌لیست فروش', content: 'تماس با مشتریان قدیمی' },
    { id: 4, type: 'category', title: 'دستورالعمل های جسمی', content: '' },
    { id: 5, parent_id: 4, type: 'note', title: 'جسم سر حال و آماده', content: 'من صبح ها که میرم دریا همون اول صبح به عنوان اولین کار چشم هام خیلی بهتر عمل میکنه' },
    { id: 6, type: 'note', title: 'دستورالعمل ادیتور', content: '--- title: x --- از نظر من یک ادیتور باید این کار را انجام دهد و دستورالعمل داشته باشد' },
  ];
  const r = runtime({ data });
  const turn = await r.query('knowledge_search', { topic: 'دستورالعمل سرخیزی' });
  assert.equal(turn.query.view.rows[0].main, 'دستورالعمل سحرخیزی');
  assert.equal(turn.query.view.rows[0].side, 'عادت‌ها');
  assert.match(turn.query.view.rows[0].meta, /ساعت ۵ بیدار شو/);

  // سؤال طولانی محاوره‌ای + فاصله متفاوت («سرحال» vs «سر حال») نباید مغلوب متن‌های طولانی دارای کلمات عمومی شود
  const q2 = parseQueryReply('', 'از نظر من یک جسم سرحال چه دستورالعملی باید داشته باشه؟ این چیزیه که من قبلاً ثبتش کردم توی مرکز دانش');
  assert.equal(q2?.query, 'knowledge_search');
  const turn2 = await r.query('knowledge_search', q2.params);
  assert.equal(turn2.query.view.rows[0].main, 'جسم سر حال و آماده');
  assert.equal(turn2.query.view.rows[0].side, 'دستورالعمل های جسمی');

  const noPerm = runtime({ perms: ['todolist'], data });
  assert.match(noPerm.run("_tpQueryBlock('knowledge_search', { topic: 'سحرخیزی' })"), /دسترسی نداری/);
});

test('universal_search: searches across Knowledge Center, sessions, todos, students and catalog while enforcing permissions', async () => {
  const data = DATA();
  data.instructions = [
    { id: 2, type: 'note', title: 'دستورالعمل سحرخیزی', content: 'ساعت ۵ بیدار شو و ورزش کن' },
  ];
  data.students.push({ id: 30, name: 'مهدیه', lname: 'داداش پور' });
  data.sessions.push({ id: 31, student_id: 30, date_jalali: d('1405/10/05'), title: 'بررسی هلو', notes: 'ایراد گزارش موجودی در سیستم حسابداری' });

  const r = runtime({ data });
  // سؤال آزاد بدون بردن نام «مرکز دانش» و با غلط املایی «سرخیزی»
  const kbTurn = await r.query('universal_search', { q: 'در مورد سرخیزی چی داشتم؟' });
  assert.equal(kbTurn.query.view.rows.length, 1);
  assert.match(kbTurn.query.view.rows[0].main, /سحرخیزی/);
  assert.equal(kbTurn.query.view.rows[0].side, 'مرکز دانش');

  // سؤال آزاد درباره یادداشت جلسه بدون کلمه «جلسه»
  const sessTurn = await r.query('universal_search', { q: 'قضیه سیستم حسابداری مهدیه چی بود؟' });
  assert.ok(sessTurn.query.view.rows.some(row => /بررسی هلو/.test(row.main)));

  // پرسنل بدون دسترسی مرکز دانش نباید یادداشت مرکز دانش را در جستجوی سراسری ببیند
  const staff = runtime({ perms: ['todolist'], data });
  const staffTurn = await staff.query('universal_search', { q: 'در مورد سحرخیزی چی داشتم؟' });
  assert.equal(staffTurn.query.view.rows.length, 0);

  // سؤال بی‌ربط هیچ نتیجه الکی برنمی‌گرداند
  const emptyTurn = await r.query('universal_search', { q: 'آب و هوای تهران فردا چطوره؟' });
  assert.equal(emptyTurn.query.view.rows.length, 0);
});
