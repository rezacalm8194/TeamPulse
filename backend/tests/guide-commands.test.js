// راهنمای هوشمند: سؤال یا دستور، مبلغ و تاریخ از متن خود کاربر، نبود داده حساب در درخواست، دسترسی و تطبیق نام روی دستگاه.
// پاسخ مدل ساختگی است؛ اینجا رفتار سرور و برنامه با هر پاسخ سنجیده می‌شود، نه دقت مدل واقعی.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');
const { createAiService } = require('../utils/aiProviders');
const { guideChat, guideMessages, readGuideRequest } = require('../utils/aiGuide');
const { ACTIONS, isHowTo, parseActionReply } = require('../utils/aiGuideAction');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const USER = { id: 'u1', role: 'owner' };
const code = expected => error => error.code === expected;
const parse = (reply, text, options) => parseActionReply(JSON.stringify(reply), text, options);
const body = (question, extra) => ({ question, topics: ['cheques', 'expenses'], ...extra });

function service(t, reply) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  const sent = [];
  const ai = createAiService(db, { fetchImpl: async (url, init) => {
    sent.push(init.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: typeof reply === 'string' ? reply : JSON.stringify(reply) } }] }));
  } });
  const main = ai.saveProvider({ name: 'AvalAI', base_url: 'https://api.avalai.ir/v1', api_key: 'aa-secret-key-1234567890' });
  ai.saveSettings({ enabled: true, audience: 'admin', daily_per_user: 5, monthly_total: 50, guide_for_all: true, guide_daily_per_user: 9, routes: { text: { provider: main.id, model: 'm1' } } });
  return { ai, sent };
}

const COMMANDS = {
  record_payment: ['مریم احمدی دیروز ۵ میلیون تومان کارت به کارت واریز کرد', { customer_name: 'مریم احمدی', amount: '۵ میلیون تومان', date_jalali: 'دیروز', method: 'کارت‌به‌کارت', note: null },
    { customer_name: 'مریم احمدی', amount: 5000000, date_jalali: 'دیروز', method: 'کارت‌به‌کارت', note: null }],
  record_sale: ['طراحی سایت رو ۲۰ میلیون به علی فروختم ۵ میلیون داد بقیه ۱۵ بهمن', { customer_name: 'علی', item_name: 'طراحی سایت', total_amount: '۲۰ میلیون', initial_payment: '۵ میلیون', date_jalali: null, due_date: '۱۵ بهمن', note: null },
    { customer_name: 'علی', item_name: 'طراحی سایت', total_amount: 20000000, initial_payment: 5000000, date_jalali: null, due_date: '۱۵ بهمن', note: null }],
  record_expense: ['سیصد هزار تومن پیک موتوری دادم', { title: 'پیک موتوری', amount: 'سیصد هزار تومن', category: 'حمل‌ونقل', date_jalali: null, method: 'نقدی' },
    { title: 'پیک موتوری', amount: 300000, category: 'حمل‌ونقل', date_jalali: null, method: 'نقدی' }],
  create_todo: ['فردا ساعت ۵ با علی تماس بگیرم', { title: 'تماس با علی', date_jalali: 'فردا', time: 'ساعت ۵', customer_name: 'علی', note: null },
    { title: 'تماس با علی', date_jalali: 'فردا', time: 'ساعت ۵', customer_name: 'علی', note: null }],
  create_session: ['امروز با مریم جلسه داشتم درباره بودجه حرف زدیم', { customer_name: 'مریم', date_jalali: 'امروز', title: 'بودجه', note: 'درباره بودجه حرف زدیم' },
    { customer_name: 'مریم', date_jalali: 'امروز', title: 'بودجه', note: 'درباره بودجه حرف زدیم' }],
};

// سه دستور فاز ۲ در guide-queries.test.js سنجیده می‌شوند.
const LATER = ['record_cheque', 'create_invoice', 'record_supplier_buy', 'complete_todo'];
test('each of the five commands comes back as a structured action', async t => {
  assert.deepEqual([...Object.keys(COMMANDS), ...LATER].sort(), Object.keys(ACTIONS).sort());
  for (const [action, [text, fields, expected]] of Object.entries(COMMANDS)) {
    const { ai } = service(t, { action, fields, more: false });
    const out = await guideChat(ai, USER, body(text, { categories: ['حمل‌ونقل'] }));
    assert.deepEqual([out.kind, out.action, out.missing, out.issues], ['action', action, [], []], action);
    assert.deepEqual(out.fields, expected, action);
  }
});

test('a how-to question keeps the old guide behaviour, even if the model answers with an action', async t => {
  for (const q of ['چطور چک ثبت کنم؟', 'چک رو چجوری ثبت کنم', 'هزینه را از کجا وارد کنم', 'گزارش سود کجاست؟']) assert.equal(isHowTo(q), true, q);
  for (const [text] of Object.values(COMMANDS)) assert.equal(isHowTo(text), false, text);
  assert.equal(isHowTo('جلسه مریم: گفت بلد نیست چطور تبلیغ کند'), false);

  const asked = service(t, { found: true, answer: 'بزن', topics: ['cheques'] });
  assert.deepEqual(await guideChat(asked.ai, USER, body('چطور چک ثبت کنم؟')), { kind: 'guide', found: true, answer: 'بزن', topics: ['cheques'] });
  assert.doesNotMatch(asked.sent[0], /record_payment/);
  const wrong = service(t, { action: 'record_payment', fields: { amount: '۵ میلیون' } });
  assert.deepEqual(await guideChat(wrong.ai, USER, body('چطور ۵ میلیون دریافت ثبت کنم؟')), { kind: 'guide', found: false, answer: '', topics: [] });
  // سؤالی که «چطور» ندارد هم می‌تواند جواب راهنما بگیرد.
  const plain = service(t, { found: true, answer: 'بزن', topics: ['cheques'] });
  assert.equal((await guideChat(plain.ai, USER, body('می‌شود چک را بعداً وصول کرد؟'))).kind, 'guide');
  assert.match(plain.sent[0], /record_payment/);
});

test('amounts are read from the user\'s own words: rial, informal toman, invented numbers', () => {
  const pay = (text, amount, options) => parse({ action: 'record_payment', fields: { customer_name: 'مریم', amount } }, text, options);
  const rial = pay('مریم ۵۰ میلیون ریال داد', '۵۰ میلیون ریال');
  assert.deepEqual([rial.fields.amount, rial.currency, rial.issues], [5000000, 'تومان', ['rial_converted']]);
  // مدل «ریال» را جا انداخته؛ واحد از متن کاربر خوانده می‌شود.
  assert.deepEqual(pay('مریم ۵۰ میلیون ریال داد', '50000000').fields.amount, 5000000);
  const slang = pay('مریم پونصد تومن داد', 'پونصد تومن');
  assert.deepEqual([slang.fields.amount, slang.issues], [500000, ['price_scaled']]);
  const invented = pay('مریم ۵ میلیون داد', '۷ میلیون');
  assert.deepEqual([invented.fields.amount, invented.issues, invented.missing], [null, ['unclear_amount'], ['amount']]);
  // فقط وقتی یک مبلغ روشن هست، جای خالی مدل پر می‌شود.
  assert.equal(pay('مریم ۵ میلیون داد', null).fields.amount, 5000000);
  assert.equal(pay('مریم ۵ میلیون داد و ۲ میلیون ماند', null).fields.amount, null);
  assert.equal(pay('مریم ۲۰۰ درهم داد', '۲۰۰ درهم').currency, 'درهم');
  assert.equal(pay('مریم ۲۰۰ داد', '۲۰۰', { currency: 'درهم' }).fields.amount, 200);
});

test('sale: paid in full, more than the total, and a price per unit', () => {
  const sale = (text, total_amount, initial_payment) => parse({ action: 'record_sale', fields: { customer_name: 'علی', item_name: 'هدفون', total_amount, initial_payment } }, text);
  assert.equal(sale('هدفون ۹۰۰ هزار تومن به علی فروختم نقد همه را داد', '۹۰۰ هزار تومن', 'کامل').fields.initial_payment, 900000);
  assert.deepEqual(sale('هدفون ۹۰۰ هزار تومن به علی فروختم', '۹۰۰ هزار تومن', 'کامل').issues, ['unclear_initial_payment']);
  const over = sale('هدفون ۲ میلیون به علی فروختم ۵ میلیون داد', '۲ میلیون', '۵ میلیون');
  assert.deepEqual([over.fields.initial_payment, over.issues], [null, ['initial_over_total']]);
  assert.deepEqual(sale('سه هدفون هر کدام ۹۰۰ هزار تومن به علی فروختم', '۹۰۰ هزار تومن').issues, ['per_unit']);
});

test('names and dates the user never said are dropped; broken or partial JSON is safe', async t => {
  const out = parse({ action: 'record_payment', fields: { customer_name: 'مریم رضایی', amount: '۵ میلیون', date_jalali: '۱۴۰۵/۱۰/۰۱', method: '<b>' }, more: true }, 'مریم ۵ میلیون داد');
  assert.deepEqual([out.fields.customer_name, out.fields.date_jalali, out.fields.method], [null, null, null]);
  assert.deepEqual(out.missing, ['customer_name']);
  assert.ok(out.issues.includes('more_than_one'));
  // دستور بدون جزئیات: همان فرم خالی، نه خطا.
  for (const fields of [undefined, null, [], 'x']) assert.deepEqual(parse({ action: 'record_payment', fields }, 'یک دریافت ثبت کن').missing, ['customer_name', 'amount']);
  for (const action of ['delete_customer', 'constructor', '__proto__', 5, null]) assert.equal(parse({ action, fields: {} }, 'حذف کن'), null);
  assert.throws(() => parseActionReply('سلام', 'x'), code('ai_bad_answer'));
  assert.throws(() => parseActionReply('{"action":"record_payment","fields":{', 'x'), code('ai_bad_answer'));
  await assert.rejects(guideChat(service(t, 'متوجه نشدم').ai, USER, body('مریم ۵ میلیون داد')), code('ai_bad_answer'));
  assert.deepEqual(await guideChat(service(t, { action: 'delete_customer' }).ai, USER, body('مریم را حذف کن')), { kind: 'guide', found: false, answer: '', topics: [] });
});

test('no customer list, phone, card or email leaves; amounts and dates still do', async t => {
  const { ai, sent } = service(t, { action: 'record_payment', fields: {} });
  const out = await guideChat(ai, USER, body('مریم ۰۹۱۲۳۴۵۶۷۸۹ از کارت ۶۰۳۷۹۹۷۵۱۲۳۴۵۶۷۸ مبلغ ۵۰۰۰۰۰۰۰ تومان در ۱۴۰۵-۱۰-۰۵ داد m@x.com', {
    // حتی اگر برنامه‌ای قدیمی یا دستکاری‌شده بفرستد، به سرویس بیرونی نمی‌رسد.
    customers: [{ name: 'مشتری محرمانه', phone: '09350001122' }], students: ['مشتری محرمانه'], accounts: ['بانک محرمانه'],
  }));
  assert.equal(sent.length, 1);
  assert.doesNotMatch(sent[0], /محرمانه|0935|0912|6037|m@x|6789/);
  assert.match(sent[0], /50000000 تومان/);
  assert.match(sent[0], /1405-10-05/);
  assert.ok(out.issues.includes('masked'));
  assert.equal(out.fields.amount, 50000000);
  assert.doesNotMatch(readGuideRequest(body('زنگ بزن به 88776655')).question, /88776655/);
  assert.equal(readGuideRequest(body('گزارش جلسه ' + 'الف '.repeat(300))).question.length > 1000, true);
  assert.equal(guideMessages(readGuideRequest(body('مریم ۵ میلیون داد'))).length, 2);

  const guide = read('app-guide.js');
  const ask = guide.match(/async function tpGuideAsk[\s\S]*?\n\}/)[0];
  const request = ask.match(/JSON\.stringify\(\{[\s\S]*?\}\) \}\)/)[0];
  assert.doesNotMatch(request, /_db|allStudents|_packageTypesList|phone|account/);
  // جمله‌ای که شاید با صدای سرویس بیرونی خوانده شود، نام و مبلغ ندارد.
  assert.doesNotMatch(ask.match(/turn\.a = `فرم[^\n]*/)[0], /customer|amount|fields|act\./);
});

// ── سمت برنامه ──
const app = read('app.js');
const todos = read('app-todos.js');
const fn = (source, name) => source.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?\\n\\}`, 'm'))[0];
function runtime({ perms = null, modules = {}, students = [], todos = [] } = {}) {
  const calls = [];
  const context = vm.createContext({
    console, META: {}, calls, _db: { students, todos }, allStudents: [],
    escapeHtml: vm.runInNewContext(`(${fn(app, 'escapeHtml')})`), faDigits: value => String(value).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]), fa: String,
    fmt: value => Number(value).toLocaleString('en'), _numToPersianWords: () => 'حروف', DateService: { disp: value => value }, jalaliWeekdayName: () => 'شنبه',
    _entityWordPlain: plural => (plural ? 'مشتریان' : 'مشتری'), _mainCurrency: () => 'تومان', _moneyCurrency: value => value || 'تومان',
    _isTeamGuest: () => !!perms, _teamPerm: key => !perms || perms.includes(key), _teamCan: key => !perms || perms.includes(key),
    _todoCanCreateForStaff: () => !perms || perms.includes('todo_create_self'), _moduleEnabled: key => modules[key] !== false,
    _isClientStudent: row => row.is_client !== false, _teamAccessSession: () => null, _sbUser: { id: 'u' },
    _packageTypesList: () => [{ id: 7, label: 'طراحی سایت' }, { id: 8, label: 'مشاوره شغلی' }, { id: 9, label: 'مشاوره خانواده' }],
    _tpEnsureChunk: async () => {}, _ensureCompleteBusinessParts: async () => {}, _ensureDocumentParts: async () => {},
    window: { api: { students: { getAll: async () => students } } }, document: { getElementById: () => null, querySelector: () => null },
    showToast: message => calls.push(['toast', message]), setTimeout, clearInterval, setInterval, Event,
    openGeneralPaymentModal: async (...args) => calls.push(['payment', ...args]), openNewPurchase: async (...args) => calls.push(['sale', ...args]),
    openExpenseForm: async (...args) => calls.push(['expense', ...args]), openAddTodo: async (...args) => calls.push(['todo', ...args]),
    openAddSessionGeneral: async (...args) => calls.push(['session', ...args]), _findNewSesDraft: () => null, selectReceiptMethodChip: () => {},
  });
  vm.runInContext([fn(app, '_tpSearchNormalize'), read('app-guide.js')].join('\n'), context);
  return { context, calls, run: source => vm.runInContext(source, context) };
}
const PEOPLE = [
  { id: 1, name: 'مریم', lname: 'احمدی', phone: '09121111111' }, { id: 2, name: 'مريم', lname: 'رضایی' }, { id: 3, name: 'علی‌رضا', lname: 'کاظمی' },
  { id: 4, name: 'سارا', lname: 'محمودی' }, { id: 5, name: 'نگار', lname: 'قدیمی', archived: true }, { id: 6, name: 'شرکت پخش', is_client: false },
  { id: 7, name: 'رضا<img src=x onerror=1>', lname: 'کریمی' },
];

test('customers are matched on the device: one, several, near and none', () => {
  const { run } = runtime({ students: PEOPLE });
  const find = (name, type = 'record_payment') => { const out = run(`_tpActFindCustomer('${type}', ${JSON.stringify(name)})`); return [out.status, [...out.rows].map(row => row.id)]; };
  assert.deepEqual(find('مریم احمدی'), ['one', [1]]);
  assert.deepEqual(find('خانم احمدي'), ['one', [1]]);
  assert.deepEqual(find('مریم'), ['many', [1, 2]]); // ی و ي یکی است
  assert.deepEqual(find('علی رضا كاظمی'), ['one', [3]]); // نیم‌فاصله، فاصله و ك
  assert.deepEqual(find('سارا محمدی'), ['near', [4]]); // نزدیک است ولی خودکار انتخاب نمی‌شود
  assert.deepEqual(find('بهروز وثوقی'), ['none', []]);
  assert.deepEqual(find(''), ['empty', []]);
  assert.deepEqual(find('شرکت پخش'), ['none', []]); // تأمین‌کننده مشتری نیست
  assert.deepEqual(find('نگار قدیمی'), ['many', [5]]); // بایگانی‌شده بدون پرسیدن انتخاب نمی‌شود
  assert.deepEqual(find('نگار قدیمی', 'create_session'), ['none', []]);
  const item = name => run(`_tpActMatch(${JSON.stringify(name)}, _packageTypesList().map(r => ({ id: r.id, text: r.label })))`).status;
  assert.deepEqual([item('طراحی سایت'), item('مشاوره'), item('عکاسی')], ['one', 'many', 'none']);
});

test('staff without permission and switched-off sections get a clear message, never a button', () => {
  const block = (options, type) => runtime(options).run(`_tpActBlock('${type}')`);
  for (const type of Object.keys(ACTIONS)) assert.equal(block({}, type), '', type);
  for (const type of ['record_payment', 'record_sale', 'record_expense', 'create_session']) assert.match(block({ perms: ['todolist', 'todo_create_self'] }, type), /دسترسی نداری/, type);
  assert.equal(block({ perms: ['todolist', 'todo_create_self'] }, 'create_todo'), '');
  assert.match(block({ perms: ['todolist'] }, 'create_todo'), /دسترسی نداری/);
  assert.equal(block({ perms: ['payments', 'expenses'] }, 'record_sale'), '');
  assert.match(block({ modules: { dashboard: false } }, 'record_payment'), /خاموش است.*روشنش کن/);
  assert.match(block({ modules: { todolist: false }, perms: ['todolist', 'todo_create_self'] }, 'create_todo'), /صاحب حساب/);
  assert.match(block({}, 'nope'), /بلد نیستم/);
  const ask = read('app-guide.js').match(/async function tpGuideAsk[\s\S]*?\n\}/)[0];
  assert.ok(ask.indexOf('_tpActBlock') < ask.indexOf('_tpActPrepare'));
});

async function card(options, action, fields, extra = {}) {
  const r = runtime(options);
  r.context._visitWhen = () => ({ date: '', time: '' });
  r.context._normalizeQuickTodoText = String;
  r.context.__body = { action, fields, currency: 'تومان', issues: [], ...extra };
  await r.run(`(async () => { const turn = { q: 'x', a: 'y', topics: [], state: 'action' }; _tpGuideTurns().push(turn); await _tpActPrepare(turn, __body); })()`);
  r.html = () => r.run('_tpActCardHtml(_tpGuideTurns()[0], 0)');
  return r;
}

test('the card shows what was understood and saves nothing; the real form opens only on tap', async () => {
  const r = await card({ students: PEOPLE }, 'record_payment', { customer_name: 'مریم احمدی', amount: 5000000 });
  const html = r.html();
  assert.match(html, /پیش‌نمایش ثبت دریافت/);
  assert.match(html, /مریم احمدی/);
  assert.match(html, /5,000,000 تومان/);
  assert.match(html, /باز کردن فرم پرشده برای تأیید و ثبت/);
  assert.match(html, /انصراف/);
  assert.doesNotMatch(html, /\sonclick=|\sonchange=/);
  assert.equal(r.calls.length, 0);
  await r.run('tpGuideActOpen(0)');
  assert.deepEqual([r.calls.length, r.calls[0][0], r.calls[0][2].student_id, r.calls[0][2].amount], [1, 'payment', 1, 5000000]);
  assert.match(r.html(), /دوباره ثبت نکن/);
  r.run('tpGuideActCancel(0)');
  assert.equal(r.run('_tpGuideTurns()[0].state'), 'info');
  // فقط فرم‌ها صدا زده می‌شوند؛ هیچ ذخیره‌ای در بخش دستورها نیست.
  const section = read('app-guide.js').split('// ── دستورها:')[1].split('// ── خواندن جواب')[0];
  assert.doesNotMatch(section, /\b(?:save[A-Z]\w*|_save|_syncToServer)\(|\.(?:payments|packages|expenses|todos|sessions)\.(?:add|update|push)\(/);
});

test('several same-named customers: nothing opens until one is chosen', async () => {
  const r = await card({ students: PEOPLE }, 'record_sale', { customer_name: 'مریم', item_name: 'مشاوره', total_amount: 900000 });
  assert.equal((r.html().match(/<select/g) || []).length, 2);
  await r.run('tpGuideActOpen(0)');
  assert.deepEqual(r.calls.map(call => call[0]), ['toast']);
  r.run("tpGuideActPick(0,'customer','2'); tpGuideActPick(0,'item','8')");
  await r.run('tpGuideActOpen(0)');
  assert.deepEqual([r.calls[1][0], r.calls[1][1], r.calls[1][2].type_id, r.calls[1][2].amount], ['sale', 2, 8, 900000]);
});

test('customer not found: clear warning; a session never falls on someone else', async () => {
  const r = await card({ students: PEOPLE }, 'create_session', { customer_name: 'بهروز', note: 'متن' });
  assert.match(r.html(), /پیدا نشد/);
  await r.run('tpGuideActOpen(0)');
  assert.deepEqual(r.calls.map(call => call[0]), ['toast']);
  const pay = await card({ students: PEOPLE }, 'record_payment', { customer_name: 'بهروز', amount: 1000 });
  assert.match(pay.html(), /پیدا نشد/);
  await pay.run('tpGuideActOpen(0)');
  assert.deepEqual([pay.calls[0][0], pay.calls[0].length], ['payment', 1]); // فرم باز می‌شود ولی هیچ‌کس انتخاب نشده
});

test('every text from the model or the device is escaped in the card', async () => {
  const evil = '<img src=x onerror=alert(1)>"';
  const r = await card({ students: PEOPLE }, 'record_sale', { customer_name: evil, item_name: evil, note: evil, total_amount: 5 });
  assert.doesNotMatch(r.html(), /<img/);
  const named = await card({ students: PEOPLE }, 'create_todo', { title: evil, customer_name: 'کریمی', note: evil, date_jalali: evil, time: evil });
  assert.match(named.html(), /رضا/);
  assert.doesNotMatch(named.html(), /<img/);
});

test('dates: money that arrived is in the past, tasks and due dates are ahead', () => {
  const r = runtime();
  r.run(['div', 'mod', 'enDigits', 'jalaliToGregorian', 'gregorianToJalali', '_jalaliParse', '_jalaliKey', '_formatJalali', '_addDays', '_jalaliDaysInMonth', '_addMonths'].map(name => fn(app, name)).join('\n')
    + '\nfaDigits = value => String(value).replace(/[0-9]/g, d => "۰۱۲۳۴۵۶۷۸۹"[d]);');
  r.run(todos.slice(todos.indexOf('const _QUICK_TODO_NEAR_MIN'), todos.indexOf('function openAddTodo(')));
  r.run(fn(read('app-ai.js'), '_visitWhen') + '\n_todayJalali = () => [1405, 10, 5]; _jalaliToday = () => 14051005;');
  const date = (phrase, past) => r.run(`enDigits(_tpActDate(${JSON.stringify(phrase)}, ${past}))`);
  // ۱۴۰۵/۱۰/۰۵ شنبه است.
  const past = { 'امروز': '1405/10/05', 'دیروز': '1405/10/04', 'پریروز': '1405/10/03', '۳ روز پیش': '1405/10/02', 'هفته پیش': '1405/09/28', 'پنجشنبه': '1405/10/03', '۱۵ آذر': '1405/09/15', '۲۰ بهمن': '1404/11/20', '۱۴۰۵/۹/۱': '1405/09/01', 'فردا': '', '۱۴۰۵/۱۳/۱': '', 'یه وقتی': '' };
  for (const [phrase, expected] of Object.entries(past)) assert.equal(date(phrase, true), expected, phrase);
  const ahead = { 'فردا': '1405/10/06', 'پس‌فردا': '1405/10/07', 'دوشنبه': '1405/10/07', '۱۵ بهمن': '1405/11/15', '۱۴۰۵/۱۱/۰۱': '1405/11/01' };
  for (const [phrase, expected] of Object.entries(ahead)) assert.equal(date(phrase, false), expected, phrase);
});

test('saving a receipt, task or session opened from the guide leaves the guide on screen', () => {
  assert.match(read('app-finance.js'), /else if \(currentPage === 'tutorial' \|\|[^\n]*renderPage\(\);\n  else await renderPayments\(\)/);
  assert.match(fn(app, 'saveSessionGeneral'), /currentPage === 'tutorial'\) \{ await renderPage\(\); return; \}/);
  assert.match(fn(todos, '_commitNewTodos'), /currentPage === 'tutorial' \? renderPage\(\) : renderTodoList\(\)/);
});

test('voice chat ends at the card, and the page speaks of commands only when AI is on', () => {
  const guide = read('app-guide.js');
  assert.match(guide, /if \(!said \|\| turn\.state === 'action'\) return;/);
  assert.match(guide, /<h2>✨ دستیار هوشمند<\/h2>/);
  assert.match(read('app.html'), /data-page="tutorial" title="دستیار هوشمند"/);
  assert.match(read('i18n-en.js'), /'دستیار هوشمند': 'Smart Assistant'/);
  for (const file of ['app.html', 'i18n-en.js']) assert.doesNotMatch(read(file), /راهنمای نرم‌افزار/);
  assert.match(guide, /_tpGuideAi\.guide\s*\? 'بپرس چطور/);
});

test('complete_todo action parses customer, title and date', () => {
  const parsed = parseActionReply(
    JSON.stringify({ action: 'complete_todo', fields: { title: 'جلسه', customer_name: 'مهدی داداش‌پور', date_jalali: 'امروز' }, more: false }),
    'امروز یک جلسه با مهدی داداش‌پور دارم. تیکش رو بزن که برگزار شده',
  );
  assert.equal(parsed.kind, 'action');
  assert.equal(parsed.action, 'complete_todo');
  assert.equal(parsed.fields.customer_name, 'مهدی داداش‌پور');
  assert.equal(parsed.fields.date_jalali, 'امروز');
  assert.deepEqual(parsed.missing, []);
});

test('Persian phonetic matching resolves common voice-to-text spelling variants', () => {
  const { run } = runtime({
    students: [
      { id: 1, name: 'محمد', lname: 'علافیان' },
      { id: 2, name: 'مصطفی', lname: 'داداش پور' },
      { id: 3, name: 'مریم', lname: 'اسرافیلیان' },
    ],
  });
  const m1 = run(`_tpActFindCustomer('record_payment', 'محمد الافیان')`);
  assert.equal(m1.status, 'one');
  assert.equal(m1.rows[0].id, 1);
  const m2 = run(`_tpActFindCustomer('record_payment', 'مستفا داداش پور')`);
  assert.equal(m2.status, 'one');
  assert.equal(m2.rows[0].id, 2);
});

test('multi-action reply parses up to 3 independent actions in one turn', () => {
  const parsed = parseActionReply(
    JSON.stringify({
      actions: [
        { action: 'record_payment', fields: { customer_name: 'مریم', amount: '۵ میلیون تومان', date_jalali: null, method: null, note: null } },
        { action: 'record_expense', fields: { title: 'اینترنت', amount: '۲ میلیون تومان', category: null, date_jalali: null, method: null } },
      ],
    }),
    'مریم ۵ میلیون تومان واریز کرد و ۲ میلیون تومان هزینه اینترنت دادیم',
  );
  assert.equal(parsed.kind, 'actions');
  assert.equal(parsed.actions.length, 2);
  assert.equal(parsed.actions[0].action, 'record_payment');
  assert.equal(parsed.actions[0].fields.amount, 5000000);
  assert.equal(parsed.actions[1].action, 'record_expense');
  assert.equal(parsed.actions[1].fields.amount, 2000000);
});

test('complete_todo prefers exact personal todo title over unrelated student todo with same first name', async () => {
  const r = await card(
    {
      students: [{ id: 10, name: 'هستی', lname: 'صفری' }],
      todos: [
        { id: 101, title: 'هستی صفری', student_id: 10, date_jalali: '1405/10/07', time: '10:40' },
        { id: 102, title: 'بررسی وظایف هستی', student_id: null, date_jalali: '1405/10/05', time: '08:00' },
      ],
    },
    'complete_todo',
    { title: 'بررسی وظایف هستی', customer_name: 'هستی' },
  );
  const act = r.run('_tpGuideTurns()[0].act');
  assert.equal(act.todoId, 102);
  assert.equal(act.customerId, null);
  assert.match(r.html(), /بررسی وظایف هستی/);
  assert.doesNotMatch(r.html(), /هستی صفری/);
});
