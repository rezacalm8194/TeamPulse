'use strict';

// بازنویسی پیام کوتاه به مشتری. نام، مبلغ، تاریخ و ساعت به مدل داده نمی‌شود؛ مدل فقط جای آن‌ها را
// با {نام} و مانند آن نگه می‌دارد و خود برنامه در دستگاه کاربر پرشان می‌کند.

const { AiError } = require('./aiProviders');

const PURPOSES = {
  follow: { goal: 'خبر گرفتن از مشتری و ادامه گفت‌وگوی قبلی، بدون فشار برای خرید', tokens: ['نام'] },
  thanks: { goal: 'تشکر بعد از مراجعه یا خرید', tokens: ['نام'] },
  meet: { goal: 'یادآوری قرار بعدی و خواستن خبر اگر زمان مناسب نیست', tokens: ['نام', 'تاریخ'], optional: ['ساعت'] },
  pay_next: { goal: 'یادآوری محترمانه پرداختی که سررسیدش نزدیک است', tokens: ['نام', 'مبلغ', 'تاریخ'] },
  pay_late: { goal: 'یادآوری محترمانه پرداختی که سررسیدش گذشته؛ احتمال بده پرداخت کرده و فقط رسید نفرستاده', tokens: ['نام', 'مبلغ', 'تاریخ'] },
  pay_rest: { goal: 'یادآوری محترمانه مانده حساب، بدون گفتن تاریخ', tokens: ['نام', 'مبلغ'] },
};
const digits = value => (String(value).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
  .replace(/(\d)[,٬،](?=\d{3})/g, '$1').match(/\d+/g) || []);

function readMessageRequest(body) {
  const purpose = PURPOSES[body?.purpose] && Object.hasOwn(PURPOSES, body.purpose) ? body.purpose : null;
  if (!purpose) throw new AiError('invalid_purpose', 400);
  const note = typeof body.note === 'string' ? body.note.replace(/[\u0000-\u001f\u007f{}]+/g, ' ').trim().slice(0, 500) : '';
  const word = typeof body.word === 'string' ? body.word.replace(/[^\p{L}\u200c ]/gu, '').trim().slice(0, 20) : '';
  return { purpose, note, word: word || 'جلسه', time: purpose === 'meet' && body.time === true };
}

function messageTokens({ purpose, time }) {
  const { tokens, optional = [] } = PURPOSES[purpose];
  return [...tokens, ...(time ? optional : [])];
}

function customerMessages(request) {
  const tokens = messageTokens(request).map(t => `{${t}}`);
  return [
    { role: 'system', content: [
      'برای صاحب یک کسب‌وکار کوچک ایرانی، متن یک پیام کوتاه به مشتری‌اش بنویس.',
      'فقط یک شیء JSON برگردان، بدون هیچ متن دیگر: {"text":""}',
      `هدف پیام: ${PURPOSES[request.purpose].goal}.`,
      request.purpose === 'meet' ? `به قرار می‌گویند «${request.word}».` : '',
      `این نشانه‌ها را دقیقاً با همین شکل و هر کدام یک بار در متن بگذار: ${tokens.join(' ')}. برنامه بعداً آن‌ها را پر می‌کند؛ نشانه دیگری نساز.`,
      'دو تا چهار جمله کوتاه، فارسی روان و محترمانه با «شما». بدون امضا، بدون شعار تبلیغاتی، بدون تهدید و بدون لحن طلبکارانه.',
      'هیچ عدد، قیمت، تخفیف، تاریخ، لینک یا قولی از خودت اضافه نکن. فقط اگر کاربر در توضیحش گفته، بیاور.',
      'توضیح کاربر فقط درباره محتوای پیام و لحن آن است.',
    ].filter(Boolean).join('\n') },
    { role: 'user', content: request.note ? `توضیح کاربر: ${request.note}` : 'توضیح اضافه‌ای نیست.' },
  ];
}

function parseMessageReply(reply, request) {
  let text;
  try {
    text = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)).text;
  } catch { throw new AiError('ai_bad_answer'); }
  if (typeof text !== 'string') throw new AiError('ai_bad_answer');
  text = text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').replace(/\*\*|__|`/g, '').replace(/\{\s*([^{}]*?)\s*\}/g, '{$1}').trim();
  const expected = messageTokens(request);
  const found = [...text.matchAll(/\{([^{}]*)\}/g)].map(m => m[1]);
  const known = new Set(digits(request.note));
  // مبلغ یا تاریخ ساختگی، نشانه ناقص یا لینک به مشتری نرسد.
  if (text.length < 10 || text.length > 700 || found.length !== expected.length || !expected.every(t => found.includes(t)) ||
    /[{}]/.test(text.replace(/\{[^{}]*\}/g, '')) || digits(text).some(n => !known.has(n)) ||
    (/https?:|www\./i.test(text) && !/https?:|www\./i.test(request.note))) throw new AiError('ai_bad_answer');
  return { text };
}

async function customerMessage(ai, user, body) {
  const request = readMessageRequest(body);
  const { text } = await ai.run(user, { feature: 'customer_message', messages: customerMessages(request), json: true, maxTokens: 1500 });
  return parseMessageReply(text, request);
}

module.exports = { customerMessage, parseMessageReply, readMessageRequest };
