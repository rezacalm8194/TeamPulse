'use strict';

// پرسش از داده خود کسب‌وکار در «راهنمای هوشمند». مدل فقط نوع گزارش و پارامترها را از جمله کاربر جدا می‌کند؛
// هیچ عددی از حساب اینجا نیست و محاسبه فقط روی دستگاه کاربر (app-guide.js) انجام می‌شود.

const { readJson } = require('./aiExpenseVoice');
const { normalize, spokenNumbers } = require('./spokenNumbers');
const { _tpLocalReportQuery } = require('../../app-guide');

const QUERIES = {
  sales_summary: { ranges: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year'], fallback: 'this_month', metric: ['all', 'sales', 'payments', 'expenses'] },
  customer_balance: { name: true },
  top_debtors: {},
  top_customers: { ranges: ['all', 'today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year'], fallback: 'all' },
  top_products: { ranges: ['all', 'today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year'], fallback: 'all', metric: ['sales', 'profit'] },
  account_balances: {},
  net_worth: {},
  monthly_profit: { ranges: ['this_month', 'last_month'], fallback: 'this_month' },
  low_stock: {},
  schedule_agenda: { ranges: ['today', 'tomorrow', 'this_week', 'overdue'], fallback: 'today', scope: ['all', 'todos', 'sessions'] },
  upcoming_cheques: { ranges: ['today', 'this_week', 'this_month', 'overdue', 'bounced'], fallback: 'this_week', direction: ['all', 'incoming', 'outgoing'] },
  payment_reminders: { ranges: ['today', 'this_week', 'this_month', 'overdue'], fallback: 'today' },
  session_notes: { name: true, ranges: ['all', 'today', 'yesterday', 'this_week', 'this_month'], fallback: 'all' },
  knowledge_search: { topic: true },
  trace_cheque: { cheque: true },
};

const PROMPT = [
  'اگر کاربر درباره وضعیت خود کسب‌وکارش می‌پرسد (عدد، مانده یا فهرست)، نه درباره طرز کار برنامه، جواب را خودت نده و فقط یکی از این شکل‌ها را برگردان؛ برنامه خودش حساب می‌کند:',
  '- فروش، دریافت یا هزینه یک دوره: {"query":"sales_summary","params":{"range":null,"metric":"all"}}',
  '- مانده، بدهی یا وضعیت حساب یک مشتری: {"query":"customer_balance","params":{"customer_name":null}}',
  '- چه کسانی بدهکارند یا بدهکارترین‌ها: {"query":"top_debtors","params":{}}',
  '- مشتریان یا شاگردان برتر، پرخریدترین‌ها، چه کسی بیشترین پول یا درآمد را ساخته: {"query":"top_customers","params":{"range":null}}',
  '- پرفروش‌ترین یا پرسودترین کالاها و خدمات: {"query":"top_products","params":{"range":null,"metric":"sales"}}؛ برای پرسودترین metric برابر profit است.',
  '- موجودی فعلی حساب‌های مالی، کارت‌ها و صندوق: {"query":"account_balances","params":{}}',
  '- ارزش خالص کسب‌وکار یا جمع کل دارایی‌ها منهای بدهی‌ها: {"query":"net_worth","params":{}}',
  '- سود و زیان کل کسب‌وکار در این ماه یا ماه قبل: {"query":"monthly_profit","params":{"range":null}}',
  '- کالاهای ناموجود یا رو به اتمام: {"query":"low_stock","params":{}}',
  '- کارها، قرارها یا جلسه‌های پیش رو یا عقب‌افتاده: {"query":"schedule_agenda","params":{"range":null,"scope":"all"}}',
  '- چک‌های نزدیک سررسید، عقب‌افتاده یا برگشتی: {"query":"upcoming_cheques","params":{"range":null,"direction":"all"}}',
  '- یادآوری‌های پرداخت یا سررسید تمدید مشتری‌ها (امروز، این هفته، این ماه یا عقب‌افتاده): {"query":"payment_reminders","params":{"range":null}}',
  '- یادداشت، نکات یا موضوع آخرین جلسه یا صحبت‌های یک مشتری یا شاگرد (مثل «تو جلسه آخر با رضا چی گفتیم؟» یا «مهدیه امروز در مورد سیستمش چی بهم گفت؟»): {"query":"session_notes","params":{"customer_name":null,"range":null}}',
  '- خواندن یا جستجوی یک یادداشت، دستورالعمل یا مطلب از «مرکز دانش» کاربر (مثل «دستورالعمل سحرخیزی که توی مرکز دانش نوشتم چیه؟»): {"query":"knowledge_search","params":{"topic":null}}',
  '- استعلام یا ردیابی یک چک خاص (با شناسه صیاد، سریال، مبلغ یا نام طرف حساب، مثل «چک با صیادی ۵۸۲۳... مال کیه؟» یا «چک سریال ۱۲۳۴ از کی گرفتیم و به کی دادیم؟»): {"query":"trace_cheque","params":{"sayad_id":null,"serial":null,"amount":null,"party_name":null}}',
  'metric: فروش sales، پول دریافت‌شده payments، خرج expenses، و اگر چند تا یا کلی all. scope: فقط کارها todos، فقط جلسه و قرار sessions، وگرنه all.',
  'direction: چکی که از مشتری گرفته incoming، چکی که خودش داده outgoing، وگرنه all.',
  `range یکی از: ${[...new Set(Object.values(QUERIES).flatMap(spec => spec.ranges || []))].join('، ')}؛ اگر نگفته null.`,
  'customer_name عین کلمه‌های خود کاربر و فقط نام.',
  'برای ورود یا به‌روزرسانی قیمت از PDF، عکس یا اکسل تأمین‌کننده، مطلب «ورود و آپدیت از لیست قیمت تأمین‌کننده» را در اولویت بگذار.',
  'اگر می‌خواهد فاکتور، فیش واریزی، چک یا لیست قیمت را از روی عکس وارد کند یا می‌پرسد عکس را چطور بفرستد، این نه گزارش است نه دستور؛ جواب راهنما را از مطلب «فاکتور، فیش، چک و لیست کالا از روی عکس» بده؛ اگر داخل خود فرم خرید از تأمین‌کننده می‌پرسد، از مطلب «خرید از تأمین‌کننده با عکس فاکتور».',
  'اگر می‌پرسد چطور یک یا چند قلم از فاکتور را پس بگیرد، مرجوع کند یا پولش را برگرداند بدون اینکه کل فاکتور باطل شود، یا مرجوعی اشتباه را لغو کند، این نه گزارش است نه دستور؛ جواب راهنما را از مطلب «مرجوعی چند قلم از فاکتور» بده.',
  'اگر می‌پرسد چطور فروش تکی را مرجوع یا تعویض کند یا مرجوعی اشتباه فروش تکی را لغو کند، این نه گزارش است نه دستور؛ جواب راهنما را از مطلب «مرجوعی، تعویض و لغو مرجوعی فروش تکی» بده.',
  'اگر می‌پرسد فروش باز، بلاتکلیف یا فروشی را که کارت کشیده شده ولی دریافتش ثبت نشده چطور درست کند، یا چرا جمع صندوق با کارت‌خوان نمی‌خواند، این نه گزارش است نه دستور؛ جواب راهنما را از مطلب «صندوق امروز (گزارش روزانه)» بده.',
  'اگر می‌پرسد چه کسی یک دریافت، هزینه، فروش یا فاکتور را ثبت، عوض یا حذف کرده، یا تاریخچه تغییر سندهای مالی را می‌خواهد، این نه گزارش است نه دستور؛ جواب راهنما را از مطلب «گزارش تغییرات مالی» بده.',
  'اگر می‌پرسد چطور یک ماه، سال یا دوره مالی را قفل یا قفلش را باز کند، یا چرا سندی با تاریخ قدیمی ثبت، ویرایش یا حذف نمی‌شود، این نه گزارش است نه دستور؛ جواب راهنما را از مطلب «قفل دوره مالی» بده.',
  'اگر می‌پرسد چرا موجودی حساب با بانک نمی‌خواند، یا چطور صورتحساب بانک یا گزارش کارت‌خوان و شاپرک را وارد و مغایرت‌گیری کند، این نه گزارش است نه دستور؛ جواب راهنما را از مطلب «مغایرت‌گیری با فایل بانک یا کارت‌خوان» بده.',
  'اگر درباره فروش اقساطی، ثبت دریافت قسط، دفترچه اقساط، یادآوری قسط یا اقساط معوق می‌پرسد، راهنمای «فروش اقساطی و دفترچه اقساط» را بده.',
  'اگر می‌پرسد چطور برای مشتری سقف اعتبار، حد نسیه یا نسیه مجاز بگذارد، چرا فروش یا فاکتور نسیه قفل شده یا هشدار قرمز می‌دهد، یا مدیر چطور استثنا بدهد، این نه گزارش است نه دستور؛ جواب راهنما را از مطلب «سقف اعتبار و نسیه مجاز» بده.',
  'اگر درباره چند انبار، انبار شعبه، انتقال بین انبارها، انبار پیش‌فرض یا بایگانی انبار می‌پرسد، راهنمای «مدیریت انبارها و انتقال بین انبارها» را بده.',
  'اگر درباره تعریف تیپ قیمتی، چند قیمت برای کالا، قیمت عمده یا ویژه، انتخاب تیپ مشتری یا تغییر گروهی قیمت یک تیپ می‌پرسد، راهنمای «تیپ‌های قیمتی» را بده.',
  'اگر می‌پرسد سود یک کالا چطور یا با کدام قیمت خرید حساب شده، ریز محاسبه سود را کجا ببیند، یا بهای تمام‌شده، میانگین موزون و آخرین قیمت خرید چیست و چطور عوض می‌شود، این نه گزارش است نه دستور؛ جواب راهنما را از مطلب «سود کالا چطور حساب می‌شود؟ (آخرین خرید یا میانگین موزون)» بده.',
  'اگر درباره کالای معاف، معافیت مالیاتی خدمت، فاکتور ترکیبی مشمول و معاف یا ستون معاف از مالیات اکسل می‌پرسد، راهنمای «مالیات بر ارزش افزوده روی فاکتور» را بده.',
  'اگر می‌پرسد مالیات بر ارزش افزوده را چطور روی فاکتور روشن، خاموش یا نرخش را عوض کند، یا کد ملی و کد اقتصادی مشتری را کجا بنویسد، این نه گزارش است نه دستور؛ جواب راهنما را از مطلب «مالیات بر ارزش افزوده روی فاکتور» بده.',
  'اگر فایل اکسل برای حسابدار یا اظهارنامه می‌خواهد (بسته حسابدار)، یا می‌پرسد چه ستون‌هایی دارد، این نه گزارش است نه دستور؛ جواب راهنما را از مطلب «مرکز گزارش‌ها» بده.',
  'اگر پرسیده کجا یا چطور ببیند، سؤال راهنماست؛ جواب راهنما را بده.',
].join('\n');

// بازه از کلمه‌های خود کاربر خوانده می‌شود تا «هفته پیش» با عدد «این هفته» جواب نگیرد.
const RANGE_WORDS = [
  ['', /(?:هفته|سال) ?(?:ی )?(?:پیش|قبل|گذشته)|پارسال|پریروز|(?:ماه|هفته|سال) ?(?:ی )?(?:بعد|بعدی|آینده|دیگه|دیگر)|(?:\d+|دو|سه|چهار|پنج|شش|هفت|ده|سی|چند) (?:روز|هفته|ماه|سال)|1[34]\d\d|فروردین|اردیبهشت|خرداد|(?:^| )تیر(?: |$)|مرداد|شهریور|(?:^| )مهر(?: |$)|آبان|آذر|(?:^| )دی(?: |$)|بهمن|اسفند|(?:^| )(?:یک|دو|سه|چهار|پنج)? ?شنبه|جمعه|فصل|پس ?فردا/],
  ['bounced', /برگشت/],
  ['overdue', /عقب ?افتاده|معوق|سررسید ?گذشته|گذشته از سررسید|جا ?مانده/],
  ['yesterday', /دیروز|دیشب/],
  ['tomorrow', /فردا/],
  ['today', /امروز|امشب|الان/],
  ['last_month', /ماه ?(?:ی )?(?:پیش|قبل|قبلی|گذشته)/],
  ['this_week', /هفته/],
  ['this_month', /ماه/],
  ['this_year', /امسال|سال/],
];

const squeeze = text => normalize(text).replace(/\s+/g, '');

function readRange(text, spec, given) {
  const found = RANGE_WORDS.find(([, words]) => words.test(text));
  if (!found) return { range: spec.ranges.includes(given) ? given : spec.fallback, clear: true };
  // «الان چک برگشتی داریم؟» و «بدهی الان» بازه نیستند؛ فقط اگر گزارش آن بازه را ندارد کنار می‌رود.
  if (found[0] && spec.ranges.includes(found[0])) return { range: found[0], clear: true };
  return { range: spec.fallback, clear: found[0] === 'today' && /الان/.test(text) };
}

// null یعنی گزارش نیست.
function parseQueryReply(reply, text) {
  const local = _tpLocalReportQuery(text);
  if (local) return local;
  const data = readJson(reply);
  const spec = typeof data?.query === 'string' && Object.hasOwn(QUERIES, data.query) ? QUERIES[data.query] : null;
  if (!spec) return null;
  const given = data.params && typeof data.params === 'object' && !Array.isArray(data.params) ? data.params : {};
  const params = {};
  const issues = [];
  if (spec.ranges) {
    const { range, clear } = readRange(normalize(text), spec, given.range);
    params.range = range;
    if (!clear) issues.push('range_unsupported');
  }
  for (const key of ['metric', 'scope', 'direction']) if (spec[key]) params[key] = spec[key].includes(given[key]) ? given[key] : spec[key][0];
  if (spec.name) {
    const name = typeof given.customer_name === 'string' ? given.customer_name.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 80) : '';
    params.customer_name = name && squeeze(text).includes(squeeze(name)) ? name : null;
  }
  if (spec.topic) {
    const topic = typeof given.topic === 'string' ? given.topic.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 80) : '';
    params.topic = topic && squeeze(text).includes(squeeze(topic)) ? topic : null;
  }
  if (spec.cheque) {
    const cleanStr = v => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 80) : '');
    const srcDigits = normalize(text).replace(/[\s-]/g, '');
    const rawSayad = normalize(cleanStr(given.sayad_id)).replace(/[\s-]/g, '');
    params.sayad_id = /^\d{4,16}$/.test(rawSayad) && srcDigits.includes(rawSayad) ? rawSayad : null;
    const rawSerial = cleanStr(given.serial);
    params.serial = rawSerial && squeeze(text).includes(squeeze(rawSerial)) ? rawSerial : null;
    const rawParty = cleanStr(given.party_name);
    params.party_name = rawParty && squeeze(text).includes(squeeze(rawParty)) ? rawParty : null;
    const spans = spokenNumbers(text).filter(s => !s.split && !s.percent && (s.currency || s.scaled));
    const rawAmt = cleanStr(given.amount);
    const own = rawAmt ? spokenNumbers(rawAmt).filter(s => !s.split) : [];
    const wanted = own.length === 1 ? own[0].value : 0;
    const hit = wanted > 0 ? spans.find(s => Math.abs(s.value - wanted) < 1e-9 * Math.max(1, wanted)) : null;
    params.amount = hit ? Math.round(hit.currency === 'ریال' ? hit.value / 10 : hit.value) : null;
  }
  return { kind: 'query', query: data.query, params, issues };
}

module.exports = { QUERY_PROMPT: PROMPT, QUERIES, parseQueryReply };
