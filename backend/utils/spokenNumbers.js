'use strict';

// عددهای یک متن گفتاری، با رقم یا حروف. هر عدد کامل برداشته می‌شود؛ «دو میلیون» از وسط «دو میلیون و پانصد هزار» پذیرفته نیست.

const WORDS = new Map(Object.entries({
  صفر: 0, یک: 1, یه: 1, دو: 2, سه: 3, چهار: 4, چار: 4, پنج: 5, شش: 6, شیش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10,
  یازده: 11, دوازده: 12, سیزده: 13, چهارده: 14, چارده: 14, پانزده: 15, پونزده: 15, شانزده: 16, شونزده: 16, هفده: 17, هیفده: 17, هجده: 18, هیجده: 18, نوزده: 19,
  بیست: 20, سی: 30, چهل: 40, پنجاه: 50, شصت: 60, هفتاد: 70, هشتاد: 80, نود: 90,
  یکصد: 100, دویست: 200, سیصد: 300, چهارصد: 400, چارصد: 400, پانصد: 500, پونصد: 500, ششصد: 600, شیشصد: 600, هفتصد: 700, هفصد: 700, هشتصد: 800, هشصد: 800, نهصد: 900,
}));
const SCALES = new Map(Object.entries({ هزار: 1e3, میلیون: 1e6, ملیون: 1e6, میلیارد: 1e9, ملیارد: 1e9 }));
const MONEY = new Map(Object.entries({ تومان: 'تومان', تومن: 'تومان', تومنه: 'تومان', تمن: 'تومان', ریال: 'ریال', دلار: 'دلار', یورو: 'یورو', درهم: 'درهم', پوند: 'پوند', لیر: 'لیر' }));
const COUNTERS = new Set('تا تاش عدد دونه دانه کیلو کیلوگرم گرم متر سانت سانتی سانتیمتر لیتر بسته کارتن جعبه جفت دست ساعت جلسه نفر تن شاخه رول ورق برگ پاکت قوطی بطری سری'.split(' '));

const normalize = value => String(value).normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
  .replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) % 16)).replace(/[\u064b-\u0652\u0640]/g, '').replace(/\u200c/g, ' ').replace(/\s+/g, ' ').trim();

function tokenize(text) {
  return normalize(text)
    // «چک ۳۰ میلیونی» همان ۳۰ میلیون است و عدد همان‌جا تمام می‌شود: «۵۰ میلیونی و ۱ طراحی» پنجاه میلیون و یک نیست.
    .replace(/(هزار|میلیون|ملیون|میلیارد|ملیارد|تومان|تومن|تمن|ریال)ی(?![آ-ی])/g, '$1 ؛ ')
    .replace(/(\d)[,٬،](?=\d{3}(?!\d))/g, '$1').replace(/(\d)[٫/](?=\d)/g, '$1.')
    .replace(/(\d)(?=[آ-ی])/g, '$1 ').replace(/(هزار|میلیون|میلیارد|صد|[آ-ی])(تومان|تومن|ریال)(?![آ-ی])/g, '$1 $2')
    .match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+|[^\s\p{L}\p{N}]/gu) || [];
}

const digits = token => /^\d/.test(token);
const isNumber = token => token !== undefined && (digits(token) || WORDS.has(token) || SCALES.has(token) || token === 'صد' || token === 'نیم');

// از start تا جایی که یک عدد واحد ادامه دارد.
function readSpan(tokens, start, limit = tokens.length) {
  let total = 0, group = null, floor = Infinity, scale = 0, i = start, last = start;
  while (i < limit) {
    let token = tokens[i];
    let at = i;
    if (token === 'و' && i > start) { token = tokens[++at]; if (at >= limit) break; }
    if (token === 'نیم') {
      if (group === null && scale) total += scale / 2;
      else group = (group ?? 0) + .5;
      floor = 0;
    } else if (SCALES.has(token)) {
      const next = SCALES.get(token);
      if (scale && (next >= scale || group === null)) break;
      total += (group ?? 1) * next;
      group = null; scale = next; floor = Infinity;
    } else if (token === 'صد') {
      if (group !== null && !(group >= 1 && group <= 9 && at === i)) break;
      group = (group ?? 1) * 100; floor = 100;
    } else if (digits(token) || WORDS.has(token)) {
      const value = digits(token) ? Number(token) : WORDS.get(token);
      if (group !== null && (digits(token) && at === i || value >= floor || value === 0)) break;
      group = (group ?? 0) + value;
      floor = digits(token) ? 0 : value >= 100 ? 100 : value >= 20 ? 10 : 0;
    } else break;
    i = at + 1;
    last = i;
  }
  if (last === start) return null;
  const tail = group ?? 0;
  return { value: total + tail, scaled: scale > 0, scale, tail, start, end: last };
}

function spokenNumbers(text) {
  const tokens = tokenize(text);
  // «دو کیلو و نیم» همان «دو و نیم کیلو» است.
  for (let i = 1; i + 2 < tokens.length; i++) {
    if (COUNTERS.has(tokens[i]) && isNumber(tokens[i - 1]) && tokens[i + 1] === 'و' && tokens[i + 2] === 'نیم' && !SCALES.has(tokens[i + 3])) {
      tokens.splice(i, 3, 'و', 'نیم', tokens[i]);
    }
  }
  const found = [];
  const add = (span, split = false) => {
    if (!span) return;
    const next = tokens[span.end];
    const before = tokens[span.start - 1];
    const negative = before === 'منفی' || (before === '-' || before === '−') && digits(tokens[span.start]);
    if (!negative) found.push({ ...span, split, currency: MONEY.get(next) || '', counted: COUNTERS.has(next), percent: next === 'درصد' || next === '%' || next === '٪' });
  };
  for (let i = 0; i < tokens.length;) {
    const span = isNumber(tokens[i]) ? readSpan(tokens, i) : null;
    if (!span) { i++; continue; }
    add(span);
    // «نهصد و دو تا چای»: آخرین عدد ممکن است تعداد قلم بعدی باشد.
    if (span.end - span.start > 1 && COUNTERS.has(tokens[span.end])) {
      for (let cut = span.end - 1; cut > span.start; cut--) {
        if (tokens[cut] === 'و' || tokens[cut] === 'نیم') continue;
        const head = readSpan(tokens, span.start, tokens[cut - 1] === 'و' ? cut - 1 : cut);
        if (head) found.push({ ...head, currency: '', counted: false, percent: false, split: true });
        add(readSpan(tokens, cut), true);
      }
    }
    i = span.end;
  }
  return found;
}

module.exports = { normalize, spokenNumbers };
