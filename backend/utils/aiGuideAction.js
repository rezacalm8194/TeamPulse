'use strict';

// دستور در «راهنمای هوشمند». مدل فقط عبارت‌های خود کاربر را جدا می‌کند و فهرست مشتری و کالا را نمی‌بیند؛
// مبلغ دوباره از متن کاربر خوانده می‌شود، و نام و تاریخی که در متن نباشد کنار می‌رود. اینجا چیزی ثبت نمی‌شود.

const { readJson, toman } = require('./aiExpenseVoice');
const { normalize, spokenNumbers } = require('./spokenNumbers');

const RECEIPT_METHODS = ['کارت‌به‌کارت', 'کارت‌خوان', 'نقدی', 'چک', 'سایر'];
const EXPENSE_METHODS = ['کارت', 'انتقال بانکی', 'نقدی', 'چک', 'کیف پول', 'سایر'];

// quote: باید عیناً در متن کاربر باشد · text: مدل می‌تواند کوتاهش کند · money: از متن خوانده می‌شود
const ACTIONS = {
  record_payment: { fields: { customer_name: 'quote', amount: 'money', date_jalali: 'quote', method: RECEIPT_METHODS, note: 'text' }, required: ['customer_name', 'amount'] },
  record_sale: { fields: { customer_name: 'quote', item_name: 'quote', total_amount: 'money', initial_payment: 'money', date_jalali: 'quote', due_date: 'quote', note: 'text' }, required: ['customer_name', 'item_name', 'total_amount'] },
  record_expense: { fields: { title: 'text', amount: 'money', category: 'category', date_jalali: 'quote', method: EXPENSE_METHODS }, required: ['title', 'amount'] },
  create_todo: { fields: { title: 'text', date_jalali: 'quote', time: 'quote', customer_name: 'quote', note: 'text' }, required: ['title'] },
  create_session: { fields: { customer_name: 'quote', date_jalali: 'quote', title: 'text', note: 'text' }, required: ['customer_name', 'note'] },
};

const shape = name => `{"action":"${name}","fields":{${Object.keys(ACTIONS[name].fields).map(key => `"${key}":null`).join(',')}},"more":false}`;

function actionPrompt(categories) {
  return [
    'اگر پیام سؤال نیست و کاربر می‌خواهد چیزی ثبت شود (دستور، یا خبری مثل «مریم ۵ میلیون واریز کرد»)، به‌جای جواب راهنما فقط یکی از این شکل‌ها را برگردان:',
    `- پولی که مشتری به کاربر داده: ${shape('record_payment')}`,
    `- فروش یک کالا یا خدمت به مشتری: ${shape('record_sale')}`,
    `- پولی که کاربر برای کسب‌وکار خرج کرده: ${shape('record_expense')}`,
    `- کار، قرار، تماس، یادآوری یا جلسه‌ای که قرار است انجام شود: ${shape('create_todo')}`,
    `- گزارش جلسه یا گفتگویی که با مشتری انجام شده: ${shape('create_session')}`,
    'مبلغ، تاریخ، ساعت، نام مشتری و نام کالا را عین کلمه‌های خود کاربر بنویس (مبلغ همراه واحد پولش، ساعت همراه کلمه «ساعت»)؛ حساب و تبدیل نکن. چیزی که نگفته null بماند و حدس نزن.',
    'customer_name فقط نام است، بدون «به»، «از» و «برای».',
    'initial_payment فقط پولی است که همان موقع فروش گرفته شده؛ اگر گفته همه را داده، بنویس «کامل».',
    `method در دریافت یکی از: ${RECEIPT_METHODS.join('، ')}. در هزینه یکی از: ${EXPENSE_METHODS.join('، ')}. اگر نگفته null.`,
    categories.length ? `category دقیقاً یکی از: ${categories.join('، ')}؛ اگر هیچ‌کدام نمی‌خورد null.` : 'category را null بگذار.',
    'title کوتاه و بدون تاریخ، ساعت و مبلغ. note توضیح اضافه کاربر است؛ در گزارش جلسه، همه حرف‌های کاربر درباره جلسه با جمله‌های خودش.',
    'اگر بیش از یک چیز برای ثبت گفته، اولی را برگردان و more را true کن.',
    'حذف، ویرایش، ارسال پیام، پرداخت به تأمین‌کننده و هر کار دیگر جزو این شکل‌ها نیست؛ برای آن‌ها و برای هر سؤال، جواب راهنما را بده.',
  ].join('\n');
}

// سؤال روشنِ «چطور…؟» اصلاً به بخش دستور نمی‌رسد و رفتار راهنما همان قبلی می‌ماند.
const HOW_TO = /^(?:\S+\s+){0,3}?(?:چطور|چطوری|چجوری|چه جوری|چگونه|از کجا|کجا|کجاست|کجاس|چیست|چیه|راهنمایی)(?=\s|[؟?.!،]|$)/;
const isHowTo = text => HOW_TO.test(normalize(text));

const clean = (value, max) => (typeof value === 'string' || typeof value === 'number'
  ? String(value).replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max).trim() : '');
const squeeze = text => normalize(text).replace(/[\s\u200c]+/g, '');

function readMoney(raw, spans, main) {
  const own = spokenNumbers(raw).filter(span => !span.split);
  const wanted = own.length === 1 ? own[0].value : 0;
  const match = wanted > 0 ? spans.find(span => !span.percent && Math.abs(span.value - wanted) < 1e-6 * Math.max(1, wanted)) : null;
  if (!match) return null;
  const rial = match.currency === 'ریال';
  const currency = rial ? 'تومان' : match.currency || main;
  const read = !rial && currency === 'تومان' ? toman(match) : { value: match.value, guessed: false };
  const value = Math.round(rial ? match.value / 10 : read.value);
  return value > 0 && Number.isSafeInteger(value) ? { value, currency, rial, guessed: read.guessed } : null;
}

// null یعنی دستور نیست و باید مثل سؤال راهنما خوانده شود.
function parseActionReply(reply, text, { currency: main = 'تومان', categories = [] } = {}) {
  const data = readJson(reply);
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
    const raw = clean(given[key], kind === 'text' ? (key === 'note' ? 1500 : 200) : 80);
    if (Array.isArray(kind)) fields[key] = kind.includes(raw) ? raw : null;
    else if (kind === 'category') fields[key] = categories.includes(raw) ? raw : null;
    else if (kind === 'text') fields[key] = raw || null;
    else if (kind === 'quote' && raw) {
      if (source.includes(squeeze(raw))) fields[key] = raw;
      else issues.add('unclear_' + key);
    } else if (kind === 'money' && raw) {
      if (key === 'initial_payment' && /^(کامل|همه|تمام)/.test(normalize(raw))) money[key] = 'all';
      else if (!(money[key] = readMoney(raw, spans, main))) issues.add('unclear_' + key);
    }
  }
  const mainKey = spec.fields.total_amount ? 'total_amount' : spec.fields.amount ? 'amount' : '';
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
  }
  if (data.action === 'record_expense' && !fields.title) fields.title = clean(text, 200) || null;
  if (data.action === 'create_todo' && !fields.title) fields.title = clean(text, 200) || null;
  if (data.more === true) issues.add('more_than_one');
  if (/\[(?:شماره|ایمیل)\]/.test(text)) issues.add('masked');
  return {
    kind: 'action', action: data.action, fields,
    currency: (mainKey && money[mainKey]?.currency) || main,
    missing: spec.required.filter(key => fields[key] == null),
    issues: [...issues],
  };
}

module.exports = { ACTIONS, actionPrompt, isHowTo, parseActionReply };
