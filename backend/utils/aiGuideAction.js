'use strict';

// دستور در «راهنمای هوشمند». مدل فقط عبارت‌های خود کاربر را جدا می‌کند و فهرست مشتری و کالا را نمی‌بیند؛
// مبلغ دوباره از متن کاربر خوانده می‌شود، و نام و تاریخی که در متن نباشد کنار می‌رود. اینجا چیزی ثبت نمی‌شود.

const { readJson, toman } = require('./aiExpenseVoice');
const { parseVoiceReply } = require('./aiInvoiceVoice');
const { normalize, spokenNumbers } = require('./spokenNumbers');

const RECEIPT_METHODS = ['کارت‌به‌کارت', 'کارت‌خوان', 'نقدی', 'چک', 'سایر'];
const EXPENSE_METHODS = ['کارت', 'انتقال بانکی', 'نقدی', 'چک', 'کیف پول', 'سایر'];

// quote: باید عیناً در متن کاربر باشد · text: مدل می‌تواند کوتاهش کند · money و count: از متن خوانده می‌شود · sayad: ۱۶ رقم متن کاربر
const ACTIONS = {
  record_payment: { fields: { customer_name: 'quote', amount: 'money', date_jalali: 'quote', method: RECEIPT_METHODS, note: 'text' }, required: ['customer_name', 'amount'] },
  record_sale: { fields: { customer_name: 'quote', item_name: 'quote', total_amount: 'money', initial_payment: 'money', date_jalali: 'quote', due_date: 'quote', note: 'text' }, required: ['customer_name', 'item_name', 'total_amount'] },
  record_expense: { fields: { title: 'text', amount: 'money', category: 'category', date_jalali: 'quote', method: EXPENSE_METHODS }, required: ['title', 'amount'] },
  create_todo: { fields: { title: 'text', date_jalali: 'quote', time: 'quote', duration: 'count', customer_name: 'quote', note: 'text' }, required: ['title'] },
  complete_todo: { fields: { title: 'text', customer_name: 'quote', date_jalali: 'quote' }, required: [] },
  create_session: { fields: { customer_name: 'quote', date_jalali: 'quote', title: 'text', note: 'text' }, required: ['customer_name', 'note'] },
  record_cheque: { fields: { direction: ['incoming', 'outgoing'], party_name: 'quote', amount: 'money', due_date: 'quote', bank: 'quote', sayad_id: 'sayad', note: 'text' }, required: ['party_name', 'amount', 'due_date'] },
  create_invoice: { fields: { customer_name: 'quote', items: 'items', date_jalali: 'quote', due_date: 'quote', discount: 'discount', initial_payment: 'money', payment_method: RECEIPT_METHODS, note: 'text' }, required: ['customer_name', 'items'] },
  record_supplier_buy: { fields: { supplier_name: 'quote', item_name: 'quote', qty: 'count', unit_price: 'money', total_amount: 'money', date_jalali: 'quote', note: 'text' }, required: ['supplier_name', 'item_name', 'qty', 'unit_price'] },
  create_reminder: { fields: { customer_name: 'quote', amount: 'money', date_jalali: 'quote', title: 'text', note: 'text' }, required: ['customer_name', 'date_jalali'] },
  record_supplier_payment: { fields: { supplier_name: 'quote', amount: 'money', date_jalali: 'quote', method: EXPENSE_METHODS, note: 'text' }, required: ['supplier_name', 'amount'] },
  prepare_customer_message: { fields: { customer_name: 'quote', topic: 'text', note: 'text' }, required: ['customer_name'] },
};

const ITEMS_SHAPE = '[{"name":"","qty":null,"unit_price":null,"total":null}]';
const shape = name => `{"action":"${name}","fields":{${Object.keys(ACTIONS[name].fields).map(key => `"${key}":${key === 'items' ? ITEMS_SHAPE : 'null'}`).join(',')}},"more":false}`;

function actionPrompt(categories) {
  return [
    'اگر پیام سؤال نیست و کاربر می‌خواهد چیزی ثبت شود (دستور، یا خبری مثل «مریم ۵ میلیون واریز کرد»)، به‌جای جواب راهنما فقط یکی از این شکل‌ها را برگردان:',
    `- پولی که مشتری به کاربر داده: ${shape('record_payment')}`,
    `- فروش یک کالا یا خدمت به مشتری: ${shape('record_sale')}`,
    `- پولی که کاربر برای کسب‌وکار خرج کرده: ${shape('record_expense')}`,
    `- کار، قرار، تماس، یادآوری یا جلسه‌ای که قرار است انجام شود (نه موعد پول یا تمدید مشتری): ${shape('create_todo')}`,
    `- یادآوری موعد پولی که مشتری باید بدهد، یا موعد تمدید او (مثل «یادم بنداز ۱۵ بهمن ۲ میلیون از علی بگیرم»): ${shape('create_reminder')}`,
    `- تیک زدن یا انجام‌شده کردن یک کار یا جلسه که از قبل در فهرست کارهاست (مثل «تیک جلسه امروز مهدی را بزن» یا «کار فلانی انجام شد»): ${shape('complete_todo')}`,
    `- گزارش جلسه یا گفتگویی که با مشتری انجام شده: ${shape('create_session')}`,
    `- چکی که گرفته یا داده: ${shape('record_cheque')}`,
    `- فاکتور، یا فروش بیش از یک کالا به یک مشتری: ${shape('create_invoice')}`,
    `- جنسی که کاربر از تأمین‌کننده خریده: ${shape('record_supplier_buy')}`,
    `- پولی که کاربر به تأمین‌کننده داده یا با او تسویه کرده (نه هزینه عادی؛ اگر با چک داده record_cheque): ${shape('record_supplier_payment')}`,
    `- آماده کردن متن پیام برای یک مشتری (فقط متن آماده می‌شود و فرستاده نمی‌شود): ${shape('prepare_customer_message')}`,
    'مبلغ، تاریخ، ساعت، نام مشتری و نام کالا را عین کلمه‌های خود کاربر بنویس (مبلغ همراه واحد پولش، ساعت همراه کلمه «ساعت»)؛ حساب و تبدیل نکن. چیزی که نگفته null بماند و حدس نزن.',
    'customer_name، party_name و supplier_name فقط نام است، بدون «به»، «از» و «برای».',
    'direction: چکی که از کسی گرفته incoming، چک پرداختی یا چکی که به کسی داده outgoing. due_date در چک همان سررسید است. sayad_id فقط شناسه ۱۶ رقمی صیاد. اگر کاربر کلمه «چک» یا «صیاد» را آورده، حتماً record_cheque برگردان، نه record_payment با کارت‌به‌کارت (حتی اگر نام بانک در جمله باشد).',
    'items: هر کالا یک عضو، به همان ترتیب. name بدون تعداد و قیمت. qty و unit_price و total عین عبارت کاربر؛ unit_price قیمت یک واحد و total جمع همان ردیف است. discount تخفیف کل فاکتور. در create_invoice، اگر کاربر بخشی یا همه مبلغ را همان موقع گرفته (مثلاً «۲ میلیون نقد گرفته‌ام»)، آن را در initial_payment و روشش را در payment_method بگذار.',
    'در create_todo، اگر کاربر مدت کار را گفته (مثل «۴۵ دقیقه» یا «یک ساعت و نیم»)، عدد دقیقه را در duration بگذار (مثلاً 45 یا 90).',
    'در خرید، qty تعداد، unit_price قیمت یک واحد («دونه»، «هر کدام») و total_amount جمع خرید است؛ هر کدام را نگفته null.',
    'initial_payment فقط پولی است که همان موقع فروش گرفته شده؛ اگر گفته همه را داده، بنویس «کامل».',
    `method در دریافت یکی از: ${RECEIPT_METHODS.join('، ')}. در هزینه و پرداخت به تأمین‌کننده یکی از: ${EXPENSE_METHODS.join('، ')}. اگر نگفته null.`,
    categories.length ? `category دقیقاً یکی از: ${categories.join('، ')}؛ اگر هیچ‌کدام نمی‌خورد null.` : 'category را null بگذار.',
    'در create_reminder، date_jalali همان موعد است و title بابت چیست. در prepare_customer_message، topic نوع پیام است (مثل یادآوری بدهی، تشکر، یادآوری نوبت) و note فقط حرفی که کاربر خواسته در متن بیاید؛ مبلغ بدهی را خودت ننویس.',
    'title کوتاه و بدون تاریخ، ساعت و مبلغ. note توضیح اضافه کاربر است؛ در گزارش جلسه، همه حرف‌های کاربر درباره جلسه با جمله‌های خودش.',
    'اگر کاربر در یک پیام ۲ یا ۳ دستور مختلف گفت (مثلاً دو کار، یا یک فروش و یک هزینه)، می‌توانی به‌جای یک دستور، آرایه برگردان: {"actions":[{"action":"...","fields":{...}}, ...]} (حداکثر ۳ مورد). اگر بیشتر از ۳ مورد بود ۳ تای اول را برگردان و more را true کن.',
    'حذف، ویرایش، فرستادن خودکار پیام، پیام گروهی به چند مشتری، دیدن فهرست یادآوری‌ها و هر کار دیگر جزو این شکل‌ها نیست؛ برای آن‌ها و برای هر سؤال، جواب راهنما را بده.',
  ].join('\n');
}

// سؤال روشنِ «چطور…؟» اصلاً به بخش دستور نمی‌رسد و رفتار راهنما همان قبلی می‌ماند.
// «وضعیت حساب رضا چیه؟» سؤال از داده است؛ پس «چیه» به‌تنهایی اینجا نیست.
const HOW_TO = /^(?:\S+\s+){0,3}?(?:چطور|چطوری|چجوری|چه جوری|چگونه|از کجا|کجا|کجاست|کجاس|راهنمایی)(?=\s|[؟?.!،]|$)(?!\s+(?:بود|بوده|است|هست|پیش رفت|گذشت)(?=\s|[؟?.!،]|$))/;
// «بدهکارترین مشتری‌ها رو از کجا ببینم؟»: پرسش آخر جمله و از زبان خود کاربر است.
const HOW_TO_END = /(?:^|\s)(?:چطور|چطوری|چجوری|چه جوری|چگونه|کجا)\s+(?:\S+\s+){0,3}\S*م\s*[؟?.!]*$/;
const isHowTo = text => HOW_TO.test(normalize(text)) || HOW_TO_END.test(normalize(text));

const clean = (value, max) => (typeof value === 'string' || typeof value === 'number'
  ? String(value).replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max).trim() : '');
const squeeze = text => normalize(text).replace(/[\s\u200c]+/g, '');

function readMoney(raw, spans, main) {
  const own = spokenNumbers(raw).filter(span => !span.split);
  const wanted = own.length === 1 ? own[0].value : 0;
  const match = wanted > 0 ? spans.find(span => !span.percent && Math.abs(span.value - wanted) < 1e-9 * Math.max(1, wanted)) : null;
  if (!match) return null;
  if (main === 'ریال') {
    const fromToman = match.currency === 'تومان';
    const currency = fromToman ? 'ریال' : (match.currency || main);
    const value = Math.round(fromToman ? match.value * 10 : match.value);
    return value > 0 && Number.isSafeInteger(value) ? { value, currency, rial: false, guessed: false } : null;
  }
  const rial = match.currency === 'ریال';
  const currency = rial ? 'تومان' : match.currency || main;
  const read = !rial && currency === 'تومان' ? toman(match) : { value: match.value, guessed: false };
  const value = Math.round(rial ? match.value / 10 : read.value);
  return value > 0 && Number.isSafeInteger(value) ? { value, currency, rial, guessed: read.guessed } : null;
}

function readCount(raw, spans) {
  const own = spokenNumbers(raw).filter(span => !span.split);
  const match = own.length === 1 && own[0].value > 0 && own[0].value <= 1e6 ? spans.find(span => span.value === own[0].value && !span.currency && !span.percent) : null;
  return match ? match.value : null;
}
// چند قلم فاکتور: همان خواننده «فاکتور با صدا»؛ عددها دوباره از متن کاربر خوانده می‌شوند.
function readItems(list, discount, text, main) {
  const lines = (Array.isArray(list) ? list : []).filter(row => row && typeof row === 'object')
    .map(row => ({ name: row.name, quantity: row.qty == null ? null : String(row.qty), unit_price: row.unit_price == null ? null : String(row.unit_price), total: row.total == null ? null : String(row.total) }));
  let parsed;
  try { parsed = parseVoiceReply(JSON.stringify({ lines, discount: discount == null ? null : String(discount) }), text, main); }
  catch (error) { if (error.code !== 'no_voice_lines') throw error; return { items: [], discount: null, issues: [] }; }
  const issues = [...parsed.issues.map(code => (code === 'discount' ? 'unclear_discount' : code)), ...parsed.lines.flatMap(line => line.issues.filter(code => code === 'price_scaled'))];
  if (lines.length && main === 'تومان' && spokenNumbers(text).some(span => span.currency === 'ریال')) issues.push('rial_converted');
  return { discount: parsed.discount, issues,
    items: parsed.lines.filter(line => line.name && !line.issues.includes('name_changed')).map(line => ({
      name: line.name, qty: line.quantity, unit_price: line.unit_price,
      // «گفته نشده» با «روشن نبود» فرق دارد: اولی را قیمت فهرست پر می‌کند، دومی را فقط کاربر.
      unclear: [...(line.quantity === null && lines.some(row => row.name === line.name && row.quantity) ? ['qty'] : []), ...(line.unit_price === null && !line.priceMissing ? ['unit_price'] : [])],
    })) };
}

function _parseSingleAction(data, text, { currency: main = 'تومان', categories = [] } = {}) {
  const spec = typeof data?.action === 'string' && Object.hasOwn(ACTIONS, data.action) ? ACTIONS[data.action] : null;
  if (!spec) return null;
  const given = data.fields && typeof data.fields === 'object' && !Array.isArray(data.fields) ? data.fields : {};
  const source = squeeze(text);
  const spans = spokenNumbers(text);
  const issues = new Set();
  const fields = {};
  const money = {};
  for (const [key, kind] of Object.entries(spec.fields)) {
    fields[key] = null;
    if (kind === 'items' || kind === 'discount') continue;
    if (kind === 'sayad') {
      const digits = normalize(given[key] ?? '').replace(/[\s-]/g, '');
      if (/^\d{16}$/.test(digits) && source.replace(/-/g, '').includes(digits)) fields[key] = digits;
      else if (digits) issues.add('unclear_sayad_id');
      continue;
    }
    const raw = clean(given[key], kind === 'text' ? (key === 'note' ? 1500 : 200) : 80);
    if (Array.isArray(kind)) fields[key] = kind.includes(raw) ? raw : null;
    else if (kind === 'category') fields[key] = categories.includes(raw) ? raw : null;
    else if (kind === 'text') fields[key] = raw || null;
    else if (kind === 'quote' && raw) {
      if (source.includes(squeeze(raw))) fields[key] = raw;
      else issues.add('unclear_' + key);
    } else if (kind === 'count' && raw) {
      if ((fields[key] = readCount(raw, spans)) === null) issues.add('unclear_' + key);
    } else if (kind === 'money' && raw) {
      if (key === 'initial_payment' && /^(کامل|همه|تمام)/.test(normalize(raw))) money[key] = 'all';
      else if (!(money[key] = readMoney(raw, spans, main))) issues.add('unclear_' + key);
    }
  }
  if (spec.fields.items) {
    const read = readItems(given.items, given.discount, text, main);
    Object.assign(fields, { items: read.items.length ? read.items : null, discount: read.discount || null });
    read.issues.forEach(code => issues.add(code));
    const invoiceTotal = (read.items || []).reduce((s, r) => s + (r.qty || 1) * (r.unit_price || 0), 0) - (read.discount || 0);
    let first = money.initial_payment;
    if (first === 'all') {
      first = invoiceTotal > 0 && /کامل|تمام|همه|تسویه|نقد/.test(normalize(text)) ? { value: Math.round(invoiceTotal), currency: main } : null;
      if (!first) issues.add('unclear_initial_payment');
    }
    if (first && invoiceTotal > 0 && first.value > invoiceTotal) { issues.add('initial_over_total'); first = null; }
    if ('initial_payment' in fields) fields.initial_payment = first ? first.value : null;
    if (first?.rial) issues.add('rial_converted');
    if (first?.guessed) issues.add('price_scaled');
    if (!fields.payment_method && first) {
      const normText = normalize(text);
      if (/نقد|نقدی/.test(normText)) fields.payment_method = 'نقدی';
      else if (/کارت.?خوان|پوز/.test(normText)) fields.payment_method = 'کارت‌خوان';
      else if (/کارت.?به.?کارت|واریز|انتقال/.test(normText)) fields.payment_method = 'کارت‌به‌کارت';
    }
  }
  if (data.action === 'create_todo') {
    if (fields.duration == null) {
      const normText = normalize(text);
      const minMatch = normText.match(/(?:مدت|به\s*مدت|طول)?\s*(\d{1,4})\s*دقیقه/);
      const hrMatch = !minMatch && normText.match(/(?:مدت|به\s*مدت|طول)\s*(\d+(?:\.\d+)?)\s*ساعت/);
      if (minMatch) fields.duration = Number(minMatch[1]);
      else if (hrMatch) fields.duration = Math.round(Number(hrMatch[1]) * 60);
    }
    if (fields.duration != null && (fields.duration < 5 || fields.duration > 1440)) fields.duration = null;
  }
  if (data.action === 'record_cheque' && !fields.direction) fields.direction = 'incoming';
  if (data.action === 'record_supplier_buy') {
    const { unit_price: unit, total_amount: sum } = money;
    for (const part of [unit, sum]) {
      if (part?.rial) issues.add('rial_converted');
      if (part?.guessed) issues.add('price_scaled');
    }
    fields.total_amount = sum ? sum.value : null;
    fields.unit_price = unit ? unit.value : sum && fields.qty && Number.isInteger(sum.value / fields.qty) ? sum.value / fields.qty : null;
    if (unit && sum && fields.qty && Math.abs(unit.value * fields.qty - sum.value) > 1) issues.add('total_mismatch');
    money.total_amount = sum || unit;
  }
  const mainKey = data.action === 'record_supplier_buy' ? '' : spec.fields.total_amount ? 'total_amount' : spec.fields.amount ? 'amount' : '';
  if (mainKey) {
    // مدل مبلغ را جا انداخته ولی در متن فقط یک مبلغ روشن هست.
    const sums = spans.filter(span => !span.split && !span.percent && !span.counted && (span.currency || span.scaled));
    if (!money[mainKey] && !issues.has('unclear_' + mainKey) && sums.length === 1 && !money.initial_payment) {
      money[mainKey] = readMoney(String(sums[0].value), [sums[0]], main);
    }
    const sum = money[mainKey];
    let first = money.initial_payment;
    if (first === 'all') {
      first = sum && /کامل|تمام|همه|تسویه|نقد/.test(normalize(text)) ? sum : null;
      if (!first) issues.add('unclear_initial_payment');
    }
    if (first && sum && (first.currency !== sum.currency || first.value > sum.value)) { issues.add('initial_over_total'); first = null; }
    fields[mainKey] = sum ? sum.value : null;
    if ('initial_payment' in fields) fields.initial_payment = first ? first.value : null;
    for (const part of [sum, first]) {
      if (part?.rial) issues.add('rial_converted');
      if (part?.guessed) issues.add('price_scaled');
    }
    if (data.action === 'record_sale' && /هر ?(?:کدام|کدوم|عدد|یک|یکی|دونه|دانه)(?=\s)|(?:دونه|دانه) ?ای(?=\s)/.test(normalize(text))) issues.add('per_unit');
    if (fields[mainKey] == null) {
      const normText = normalize(text);
      if (/(?:^|[\s،,])(?:-\s*\d+|منفی\s+(?:\d+|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|بیست|سی|چهل|پنجاه|صد|هزار|میلیون))/.test(normText)) {
        issues.add('negative_amount');
      } else if (/(?:^|[\s،,])(?:0|صفر)\s*(?:توم[اآ]ن|ریال|دلار|یورو|درهم|مبلغ)?(?=$|[\s،.!؟])/.test(normText) && /(?:مبلغ|به‌مبلغ|به مبلغ|توم[اآ]ن|ریال|دلار|دریافت|پرداخت|هزینه|فروش|چک)/.test(normText)) {
        issues.add('zero_amount');
      }
    }
  }
  if (data.action === 'record_expense' && !fields.title) fields.title = clean(text, 200) || null;
  if (data.action === 'create_todo' && !fields.title) fields.title = clean(text, 200) || null;
  if (data.action === 'complete_todo' && !fields.title && !fields.customer_name && !fields.date_jalali) fields.title = clean(text, 200) || null;
  if (data.more === true) issues.add('more_than_one');
  if (/\[(?:شماره|ایمیل)\]/.test(text)) issues.add('masked');
  return {
    kind: 'action', action: data.action, fields,
    currency: money[mainKey || 'total_amount']?.currency || main,
    missing: spec.required.filter(key => fields[key] == null),
    issues: [...issues],
  };
}

// null یعنی دستور نیست و باید مثل سؤال راهنما خوانده شود.
function parseActionReply(reply, text, opts = {}) {
  const data = readJson(reply);
  if (Array.isArray(data?.actions) && data.actions.length) {
    const list = data.actions.slice(0, 3).map(item => _parseSingleAction(item, text, opts)).filter(Boolean);
    if (!list.length) return null;
    if (list.length === 1) return list[0];
    return { kind: 'actions', actions: list };
  }
  return _parseSingleAction(data, text, opts);
}

module.exports = { ACTIONS, actionPrompt, isHowTo, parseActionReply };
