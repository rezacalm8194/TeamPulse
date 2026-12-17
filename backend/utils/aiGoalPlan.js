'use strict';

// تبدیل یک خواسته به پیش‌نویس هدف. مدل فقط پیشنهاد می‌دهد؛ اینجا شکل و اندازه پاسخ بررسی می‌شود
// و ثبت هدف و عادت فقط در برنامه و با تأیید کاربر انجام می‌شود.

const { AiError } = require('./aiProviders');

const MAX_WISH = 500;

const clean = (value, max) => (typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim().slice(0, max).trim() : '');

const cleanList = (value, count, max) => {
  const seen = new Set();
  return (Array.isArray(value) ? value : []).map(item => clean(item, max))
    .filter(item => item && !seen.has(item) && seen.add(item)).slice(0, count);
};

function readGoalRequest(body) {
  const wish = clean(body?.wish, MAX_WISH);
  if (wish.length < 5) throw new AiError('wish_required', 400);
  const answers = (Array.isArray(body.answers) ? body.answers : []).slice(0, 2)
    .map(a => ({ question: clean(a?.question, 200), answer: clean(a?.answer, 300) || 'نمی‌دانم' }))
    .filter(a => a.question);
  return { wish, answers, categories: cleanList(body.categories, 20, 40) };
}

function goalMessages({ wish, answers, categories }) {
  const canAsk = !answers.length;
  return [
    { role: 'system', content: [
      'تو به صاحب یک کسب‌وکار کوچک ایرانی کمک می‌کنی خواسته‌اش را به یک هدف قابل اجرا تبدیل کند.',
      'فقط یک شیء JSON برگردان، بدون هیچ متن دیگر. همه متن‌ها فارسی روان، کوتاه و خودمانی باشند.',
      canAsk
        ? 'اگر برای یک هدف قابل اندازه‌گیری، عدد یا اطلاع مهمی کم است (مثل فروش فعلی یا زمان آزاد)، اول بپرس: {"questions":["..."]} با یک یا دو سؤال کوتاه؛ هر سؤال فقط یک چیز بپرسد و با «تو» باشد، نه «شما». اگر خواسته روشن است نپرس و برنامه بده.'
        : 'پاسخ سؤال‌ها را گرفته‌ای؛ دیگر سؤال نپرس و برنامه بده.',
      'شکل برنامه: {"plan":{"title":"","days":90,"category":"","stages":["","",""],"first_action":"","habits":[{"title":"","icon":""}],"note":""}}',
      'title: هدف قابل اندازه‌گیری، حداکثر ۱۲ کلمه. عددی از وضعیت فعلی کاربر از خودت نساز؛ اگر نمی‌دانی، هدف را با تعداد کاری که دست خودش است بسنج.',
      'days: تعداد روز از امروز تا پایان هدف. اگر کاربر مدتی گفته همان را بگذار.',
      categories.length ? 'category: فقط یکی از این‌ها یا خالی: ' + categories.join('، ') : 'category: خالی بگذار.',
      'stages: سه تا پنج مرحله به ترتیب زمان، هر کدام حداکثر ۱۲ کلمه و بدون شماره.',
      'first_action: یک کار مشخص که همین امروز یا این هفته در کمتر از یک ساعت انجام می‌شود.',
      'habits: یک یا دو عادت کوچک که هر روز قابل انجام باشد، نه هفتگی. icon یک ایموجی است.',
      'note: اگر فرضی کرده‌ای در یک جمله بگو؛ وگرنه خالی.',
      'برای هدف‌های سلامت، حقوقی یا سرمایه‌گذاری، دارو، رژیم، عدد وزن یا توصیه خرید و فروش نده و در note مشورت با متخصص را یادآوری کن.',
    ].join('\n') },
    { role: 'user', content: JSON.stringify({ خواسته: wish, ...(answers.length ? { پاسخ‌ها: answers } : {}) }) },
  ];
}

function parseGoalReply(text, { answers, categories }) {
  let data;
  try {
    // بعضی مدل‌ها JSON را داخل ```json می‌گذارند.
    data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  } catch { throw new AiError('ai_bad_answer'); }
  const plan = data?.plan || (data?.title ? data : null);
  if (!plan) {
    const questions = cleanList(data?.questions, 2, 200);
    if (answers.length || !questions.length) throw new AiError('ai_bad_answer');
    return { questions };
  }
  const title = clean(plan.title, 150);
  const stages = cleanList(plan.stages, 5, 150);
  if (!title || !stages.length) throw new AiError('ai_bad_answer');
  const days = Math.round(Number(plan.days));
  const seen = new Set();
  const habits = (Array.isArray(plan.habits) ? plan.habits : [])
    .map(h => ({ title: clean(typeof h === 'string' ? h : h?.title, 100), icon: clean(h?.icon, 16) }))
    .filter(h => h.title && !seen.has(h.title) && seen.add(h.title)).slice(0, 2)
    .map(h => ({ ...h, icon: /^\p{Extended_Pictographic}/u.test(h.icon) ? h.icon : '🔥' }));
  const category = clean(plan.category, 40);
  return { plan: {
    title,
    days: days >= 1 && days <= 1825 ? days : 90,
    category: categories.includes(category) ? category : '',
    stages,
    first_action: clean(plan.first_action, 150),
    habits,
    note: clean(plan.note, 250),
  } };
}

async function goalPlan(ai, user, body) {
  const request = readGoalRequest(body);
  const { text } = await ai.run(user, { feature: 'goal_plan', messages: goalMessages(request), json: true, maxTokens: 3000 });
  return parseGoalReply(text, request);
}

module.exports = { goalPlan, parseGoalReply, readGoalRequest };
