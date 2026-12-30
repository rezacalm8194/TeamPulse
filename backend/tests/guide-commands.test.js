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
    { title: 'تماس با علی', date_jalali: 'فردا', time: 'ساعت ۵', duration: null, customer_name: 'علی', note: null }],
  create_session: ['امروز با مریم جلسه داشتم درباره بودجه حرف زدیم', { customer_name: 'مریم', date_jalali: 'امروز', title: 'بودجه', note: 'درباره بودجه حرف زدیم' },
    { customer_name: 'مریم', date_jalali: 'امروز', title: 'بودجه', note: 'درباره بودجه حرف زدیم' }],
  create_reminder: ['یادم بنداز ۱۵ بهمن ۲ میلیون تومان بابت تمدید از علی بگیرم', { customer_name: 'علی', amount: '۲ میلیون تومان', date_jalali: '۱۵ بهمن', title: 'تمدید', note: null },
    { customer_name: 'علی', amount: 2000000, date_jalali: '۱۵ بهمن', title: 'تمدید', note: null }],
  record_supplier_payment: ['دیروز به پخش البرز ۳ میلیون تومان نقدی دادم', { supplier_name: 'پخش البرز', amount: '۳ میلیون تومان', date_jalali: 'دیروز', method: 'نقدی', note: null },
    { supplier_name: 'پخش البرز', amount: 3000000, date_jalali: 'دیروز', method: 'نقدی', note: null }],
  prepare_customer_message: ['برای مریم پیام یادآوری بدهی آماده کن', { customer_name: 'مریم', topic: 'یادآوری بدهی', note: null },
    { customer_name: 'مریم', topic: 'یادآوری بدهی', note: null }],
};

// سه دستور فاز ۲ در guide-queries.test.js سنجیده می‌شوند.
const LATER = ['record_cheque', 'create_invoice', 'record_supplier_buy', 'complete_todo'];
test('each command comes back as a structured action', async t => {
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
    openAddReminder: async (...args) => calls.push(['reminder', ...args]), openSupplierPaymentModal: async (...args) => calls.push(['supplierPayment', ...args]),
    openCustomerMessageModal: (...args) => calls.push(['message', ...args]), closeModal: () => calls.push(['close']),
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

// ── چیپ‌های زنده، برگرداندن، سه دستور تازه، کتابچه و «تأیید همه» ──
const plain = value => JSON.parse(JSON.stringify(value));
const jkey = value => Number(String(value || '').replace(/\D/g, '')) || 0;
// همان تعریف‌های برنامه برای کار باز، عقب‌افتاده و یادآوری پرداخت؛ امروز ۱۴۰۵/۱۰/۰۵ است.
function live(options = {}, data = {}, guide = true) {
  const r = runtime(options);
  Object.assign(r.context._db, data);
  Object.assign(r.context, {
    _jalaliToday: () => 14051005, _jalaliKey: jkey, _todoCanView: row => row.hidden !== true, _todoIsMineScope: row => !row.staff_id,
    _daysUntil: value => (jkey(value) ? jkey(value) - 14051005 : 9999), _reminderPausedByArchive: row => row.paused === true,
    _homeNavigate: (...args) => r.calls.push(['page', ...args]), openFinanceDestination: (...args) => r.calls.push(['finance', ...args]),
  });
  r.run(['_todoScheduledDate', '_todoIsOverdue', '_isPaymentReminder'].map(name => fn(app, name)).join('\n'));
  r.run(`_tpGuideAi = { text: ${guide}, image: false, guide: ${guide}, speech: false }`);
  r.chips = () => plain(r.run('_tpGuideQuickPrompts().map(({ label, q }) => ({ label, q }))'));
  return r;
}
const TODAY_DATA = {
  students: [{ id: 1, name: 'مشتری محرمانه', phone: '09121234567' }],
  todos: [
    { id: 1, title: 'تماس با مشتری محرمانه', date_jalali: '1405/10/05', student_id: 1 }, { id: 2, title: 'بی‌تاریخ' }, { id: 3, title: 'قدیمی', date_jalali: '1405/10/01' },
    { id: 4, title: 'تمام', date_jalali: '1405/10/05', done: true }, { id: 5, title: 'فردا', date_jalali: '1405/10/06' }, { id: 6, title: 'مال پرسنل', date_jalali: '1405/10/05', staff_id: 3 },
    { id: 7, title: 'پنهان', date_jalali: '1405/10/05', hidden: true },
  ],
  payments: [
    { id: 1, student_id: 1, cheque: { status: 0, amount: 98765432, due: '1405/10/05' } }, { id: 2, student_id: 1, cheque: { status: '0', amount: 98765432, due: '1405/10/08' } },
    { id: 3, cheque: { status: 0, due: '1405/10/09' } }, { id: 4, cheque: { status: 0, due: '1405/10/04' } }, { id: 5, cheque: { status: 1, due: '1405/10/06' } }, { id: 6, amount: 5 },
  ],
  expenses: [{ id: 1, source: 'supplier_payment', cheque: { status: 0, due: '1405/10/06' } }, { id: 2, source: 'supplier_payment', cheque_handoff: { payment_id: 1 }, cheque: { status: 0, due: '1405/10/06' } }],
  reminders: [
    { id: 1, student_id: 1, title: 'قسط مشتری محرمانه', amount: 98765432, due_date_jalali: '1405/10/05' }, { id: 2, due_date_jalali: '1405/10/02' }, { id: 3, due_date_jalali: '1405/10/06' },
    { id: 4, due_date_jalali: '1405/10/05', done: true }, { id: 5, due_date_jalali: '1405/10/05', source: 'cheque_due' }, { id: 6, due_date_jalali: '1405/10/05', paused: true },
  ],
};

test('live chips count today\'s own data, come first, and stop at five', () => {
  const r = live({}, TODAY_DATA);
  const chips = r.chips();
  assert.deepEqual(chips.slice(0, 3), [
    { label: '⏰ 2 کار امروز و 1 عقب‌افتاده مونده — نشون بده', q: 'امروز چه کارهایی دارم؟' },
    { label: '🧾 4 چک تا ۷ روز آینده', q: 'چک‌های این هفته را نشان بده' },
    { label: '🔔 2 یادآوری پرداخت امروز و عقب‌افتاده', q: 'یادآوری‌های پرداخت امروز را نشان بده' },
  ]);
  assert.equal(chips.length, 5);
  assert.equal(new Set(chips.map(row => row.q)).size, 5);
  const late = live({}, { todos: [TODAY_DATA.todos[2]] }).chips()[0];
  assert.match(late.label, /1 کار عقب‌افتاده/);
  assert.match(late.q, /عقب‌افتاده/);
  assert.doesNotMatch(JSON.stringify(live({}, {}).chips()), /⏰|چک تا ۷ روز|یادآوری پرداخت امروز/);
});

test('live chips carry no name, phone, title or amount, and make no request', () => {
  assert.doesNotMatch(JSON.stringify(live({}, TODAY_DATA).chips()), /محرمانه|0912|۰۹۱۲|98765432|98,765|تماس با|قسط/);
  const source = fn(read('app-guide.js'), '_tpGuideLivePrompts');
  assert.doesNotMatch(source, /fetch|\/api\/|\.(?:name|lname|phone|title|amount)\b/);
});

test('live chips follow permissions and switched-off sections', () => {
  const shown = options => { const text = JSON.stringify(live(options, TODAY_DATA).chips()); return [/⏰/.test(text), /چک تا ۷ روز/.test(text), /یادآوری پرداخت (?:امروز|عقب)/.test(text)]; };
  assert.deepEqual(shown({}), [true, true, true]);
  assert.deepEqual(shown({ perms: ['todolist'] }), [true, false, false]);
  assert.deepEqual(shown({ perms: ['payments'] }), [false, true, false]);
  assert.deepEqual(shown({ perms: ['reminders'] }), [false, false, true]);
  assert.deepEqual(shown({ modules: { todolist: false } }), [false, true, true]);
  assert.deepEqual(shown({ modules: { dashboard: false } }), [true, false, false]);
  // چک پرداختی فقط برای کسی که بخش تأمین‌کنندگان را می‌بیند.
  assert.match(JSON.stringify(live({ perms: ['payments'] }, TODAY_DATA).chips()), /3 چک تا ۷ روز/);
});

test('chips hide once a chat starts and come back after clearing; without AI a live chip opens the page itself', () => {
  const r = live({}, TODAY_DATA, false);
  const box = { hidden: false, innerHTML: '' };
  r.context.document.getElementById = id => (id === 'tp-guide-chips' ? box : null);
  r.run('_tpGuidePaintChips()');
  assert.equal(box.hidden, false);
  assert.equal((box.innerHTML.match(/<button/g) || []).length, 5);
  for (const i of [0, 1, 2]) r.run(`tpGuidePickPrompt(${i})`);
  assert.deepEqual(r.calls, [['page', 'todolist'], ['finance', 'cheques'], ['finance', 'reminders']]);
  r.run("_tpGuideTurns().push({ q: 'x', a: 'y', topics: [], state: 'info' }); _tpGuidePaintChips()");
  assert.equal(box.hidden, true);
  r.run('tpGuideClear(); _tpGuidePaintChips()');
  assert.equal(box.hidden, false);
});

// ── تیک و برگرداندن ──
function ticker(r) {
  // همان رفتار _toggleTodo واقعی: کار تکراری نوبت انجام‌شده را جدا می‌کند و خودش به نوبت بعد می‌رود.
  r.context._todoCompletionRequiresForm = row => !row.done && row.requires_report === 'required';
  r.context._todoCanComplete = () => true;
  r.context._toggleTodo = async id => {
    const row = r.context._db.todos.find(item => item.id == id);
    r.calls.push(['toggle', id]);
    if (r.context._todoCompletionRequiresForm(row)) return;
    row.done = !row.done;
    if (row.done && row.subtasks) row.subtasks = row.subtasks.map(step => ({ ...step, done: true }));
    if (row.done && row.repeat) { r.context._db.todos.push({ ...row, id: 900, _snapshot: true, archived: true }); row.done = false; row.date_jalali = 'بعدی'; }
  };
  r.context._undoTodoTick = row => {
    r.calls.push(['undo', row.id]);
    r.context._db.todos = r.context._db.todos.filter(item => item !== row);
    r.context._db.todos[0].date_jalali = row.date_jalali;
  };
  return r;
}

test('a ticked task can be undone from its card, with its steps as they were', async () => {
  const steps = [{ id: 1, done: true }, { id: 2, done: false }];
  const r = ticker(await card({ todos: [{ id: 5, title: 'خرید کاغذ', subtasks: steps }] }, 'complete_todo', { title: 'خرید کاغذ' }));
  assert.match(r.html(), /تأیید و تیک زدن ✓/);
  assert.doesNotMatch(r.html(), /tpGuideActUndo/);
  await r.run('tpGuideActUndo(0)'); // هنوز چیزی تیک نخورده
  assert.equal(r.calls.length, 0);
  await r.run('tpGuideActOpen(0)');
  assert.equal(r.context._db.todos[0].done, true);
  assert.match(r.html(), /انجام شد ✓[\s\S]*data-tp-onclick="tpGuideActUndo\(0\)">↩️ برگرداندن/);
  assert.doesNotMatch(r.html(), /tpGuideActOpen\(0\)/);
  await r.run('tpGuideActOpen(0)'); // لمس دوباره نباید تیک را بردارد
  assert.equal(r.context._db.todos[0].done, true);
  await r.run('tpGuideActUndo(0)');
  assert.deepEqual([r.context._db.todos[0].done, plain(r.context._db.todos[0].subtasks)], [false, steps]);
  assert.deepEqual(r.calls, [['toggle', 5], ['toggle', 5], ['toast', 'برگردانده شد']]);
  assert.match(r.html(), /tpGuideActOpen\(0\)">تأیید و تیک زدن ✓/);
});

test('undo of a repeating task reopens that turn and never closes the next one', async () => {
  const r = ticker(await card({ todos: [{ id: 5, title: 'گزارش روزانه', repeat: 'daily', date_jalali: 'امروز' }] }, 'complete_todo', { title: 'گزارش روزانه' }));
  await r.run('tpGuideActOpen(0)');
  assert.equal(r.context._db.todos.length, 2);
  await r.run('tpGuideActUndo(0)');
  assert.deepEqual(r.calls, [['toggle', 5], ['undo', 900], ['toast', 'برگردانده شد']]);
  assert.deepEqual(plain(r.context._db.todos), [{ id: 5, title: 'گزارش روزانه', repeat: 'daily', date_jalali: 'امروز', done: false }]);
});

test('a task that needs a report, or was closed elsewhere, is never shown as done', async () => {
  const form = ticker(await card({ todos: [{ id: 5, title: 'نصب', requires_report: 'required' }] }, 'complete_todo', { title: 'نصب' }));
  await form.run('tpGuideActOpen(0)');
  assert.doesNotMatch(form.html(), /انجام شد ✓|tpGuideActUndo/);
  assert.match(form.html(), /فرم نتیجه این کار باز شد/);
  const closed = ticker(await card({ todos: [{ id: 5, title: 'نصب' }] }, 'complete_todo', { title: 'نصب' }));
  closed.context._db.todos[0].done = true;
  await closed.run('tpGuideActOpen(0)');
  assert.deepEqual([closed.calls.length, closed.calls[0][0], closed.context._db.todos[0].done], [1, 'toast', true]);
});

test('ticking from the assistant keeps the assistant on screen', () => {
  const list = fn(todos, 'renderTodoList');
  const guard = list.indexOf("currentPage === 'tutorial'");
  assert.ok(guard > 0 && guard < list.indexOf('setContent('));
});

// ── سه دستور تازه ──
test('the new commands: invented names, dates and amounts are dropped and required parts are reported', () => {
  const reminder = parse({ action: 'create_reminder', fields: { customer_name: 'رضا', amount: '۹ میلیون', date_jalali: '۲۰ بهمن' } }, 'یادم بنداز از علی ۲ میلیون بگیرم');
  assert.deepEqual([reminder.fields.customer_name, reminder.fields.amount, reminder.fields.date_jalali, reminder.missing], [null, null, null, ['customer_name', 'date_jalali']]);
  const paid = parse({ action: 'record_supplier_payment', fields: { supplier_name: 'البرز', amount: '۳۰ میلیون ریال', method: 'طلا' } }, 'به البرز ۳۰ میلیون ریال دادم');
  assert.deepEqual([paid.fields.amount, paid.fields.method, paid.issues, paid.missing], [3000000, null, ['rial_converted'], []]);
  assert.deepEqual(parse({ action: 'prepare_customer_message', fields: { topic: 'تشکر' } }, 'یک پیام تشکر آماده کن').missing, ['customer_name']);
  const prompt = guideMessages(readGuideRequest(body('به مریم پیام بده')))[0].content;
  for (const action of ['create_reminder', 'record_supplier_payment', 'prepare_customer_message']) assert.match(prompt, new RegExp(`"action":"${action}"`));
});

test('the new commands: who may use them', () => {
  const block = (options, type) => runtime(options).run(`_tpActBlock('${type}')`);
  assert.equal(block({ perms: ['reminders'] }, 'create_reminder'), '');
  assert.match(block({ perms: ['payments'] }, 'create_reminder'), /دسترسی نداری/);
  assert.match(block({ modules: { dashboard: false } }, 'create_reminder'), /خاموش است/);
  assert.match(block({ perms: ['suppliers', 'payments', 'dashboard'] }, 'record_supplier_payment'), /فقط از حساب صاحب/);
  assert.match(block({ modules: { suppliers: false } }, 'record_supplier_payment'), /خاموش است/);
  assert.equal(block({ perms: ['sessions'] }, 'prepare_customer_message'), '');
  assert.equal(block({ perms: ['payments'] }, 'prepare_customer_message'), '');
  assert.match(block({ perms: ['todolist', 'students'] }, 'prepare_customer_message'), /دسترسی نداری/);
});

test('a reminder opens its own form for the right customer, filled and unsaved', async () => {
  const r = await card({ students: PEOPLE }, 'create_reminder', { customer_name: 'مریم احمدی', amount: 2000000, date_jalali: null, title: 'تمدید', note: null });
  r.context._visitWhen = () => ({ date: '1405/11/15' });
  r.run("_tpGuideTurns()[0].act.date = '1405/11/15'");
  assert.match(r.html(), /تمدید[\s\S]*2,000,000 تومان[\s\S]*موعد/);
  const set = {};
  r.context.fields = set;
  const field = id => ({ dispatchEvent() {}, get value() { return id === 'r-student' ? r.person : ''; }, set value(v) { set[id] = v; } });
  r.context.document.getElementById = id => (/^r-/.test(id) ? field(id) : null);
  r.context.writeCalendarDateField = (id, value) => { set[id] = value; };
  r.person = '1';
  await r.run('tpGuideActOpen(0)');
  assert.deepEqual(r.calls, [['reminder', 1]]);
  assert.deepEqual(set, { 'r-title': 'تمدید', 'r-date': '1405/11/15', 'r-amount': '2,000,000', 'r-repeat': '0' });
  // فرم اگر این شخص را نداشته باشد نفر اول را انتخاب می‌کند؛ آن‌وقت بسته می‌شود.
  r.person = '4';
  r.calls.length = 0;
  await r.run('tpGuideActOpen(0)');
  assert.deepEqual(r.calls.map(call => call[0]), ['reminder', 'close', 'toast']);
  const nobody = await card({ students: PEOPLE }, 'create_reminder', { customer_name: 'بهروز' });
  await nobody.run('tpGuideActOpen(0)');
  assert.deepEqual(nobody.calls.map(call => call[0]), ['toast']);
});

test('a supplier payment loads the suppliers file and opens the form, never for a customer', async () => {
  const people = [...PEOPLE, { id: 9, name: 'پخش البرز', is_client: false, is_supplier: true }];
  const make = async supplier_name => {
    const r = runtime({ students: people });
    r.context._isSupplierStudent = row => row.is_supplier === true;
    r.context._visitWhen = () => ({ date: '', time: '' });
    r.context._normalizeQuickTodoText = String;
    r.context._tpEnsureChunk = async file => { r.files = [...(r.files || []), file]; };
    r.context.__body = { action: 'record_supplier_payment', fields: { supplier_name, amount: 3000000, method: 'نقدی', note: null }, currency: 'تومان', issues: [] };
    await r.run(`(async () => { const turn = { q: 'x', a: '', topics: [], state: 'action' }; _tpGuideTurns().push(turn); await _tpActPrepare(turn, __body); })()`);
    return r;
  };
  const r = await make('پخش البرز');
  assert.match(r.run('_tpActCardHtml(_tpGuideTurns()[0], 0)'), /تأمین‌کننده[\s\S]*3,000,000[\s\S]*روش پرداخت[\s\S]*نقدی/);
  await r.run('tpGuideActOpen(0)');
  assert.ok(r.files.includes('app-suppliers.js'));
  assert.deepEqual(plain(r.calls), [['supplierPayment', 9, null, false, { amount: 3000000, note: '', method: 'نقدی', date: '' }]]);
  const wrong = await make('مریم احمدی');
  await wrong.run('tpGuideActOpen(0)');
  assert.deepEqual(wrong.calls.map(call => call[0]), ['toast']);
  // فرم واقعی تاریخ و روش پیش‌پرشده را می‌خواند.
  const form = fn(read('app-suppliers.js'), 'openSupplierPaymentModal');
  assert.match(form, /prefill\?\.date \|\| today/);
  assert.match(form, /prefill\?\.method/);
});

test('a customer message only opens the message window; the debt figure comes from the device', async () => {
  const message = async (fields, options = {}) => {
    const r = await card({ students: PEOPLE, ...options }, 'prepare_customer_message', { customer_name: 'مریم احمدی', topic: null, note: null, ...fields });
    r.context._businessPartCompleteAndFresh = () => options.whole !== false;
    r.context._tpLocalPartsWhole = () => false;
    r.context._resolveStudentFinanceSummary = () => ({ balance: options.balance ?? 700000 });
    r.context._crmMessageTemplates = () => [{ id: 'debt_reminder', body: 'سلام {نام}، مانده {مانده}' }];
    r.context._crmMessageVarsForStudent = row => ({ name: row.name, balance: '700,000 تومان' });
    r.run(fn(app, '_crmRenderMessageTemplate'));
    assert.match(r.html(), /خودکار فرستاده نمی‌شود/);
    await r.run('tpGuideActOpen(0)');
    return r.calls;
  };
  assert.deepEqual(await message({ topic: 'یادآوری بدهی' }), [['message', 1, 'debt_reminder', '']]);
  assert.deepEqual(await message({ topic: 'یادآوری بدهی', note: 'تا پنجشنبه' }), [['message', 1, 'debt_reminder', 'سلام مریم، مانده 700,000 تومان\nتا پنجشنبه']]);
  assert.deepEqual(await message({ topic: 'فردا تعطیلیم' }), [['message', 1, '', 'سلام مریم عزیز\nفردا تعطیلیم']]);
  assert.deepEqual((await message({ topic: 'یادآوری بدهی' }, { balance: 0 })).map(call => call[0]), ['toast', 'message']);
  assert.deepEqual((await message({ topic: 'یادآوری بدهی' }, { whole: false })).map(call => call[0]), ['toast', 'message']);
  const { run } = runtime();
  const topics = { 'تشکر بابت پرداخت': 'thanks_buy', 'یادآوری نوبت': 'session_reminder', 'یادآوری قرار فردا': 'session_reminder', 'امضای قرارداد': '', 'لغو جلسه': '', 'شماره حساب برای واریز': '', 'خوش‌آمدگویی': 'welcome', 'پیگیری پرداخت': 'debt_reminder' };
  for (const [topic, id] of Object.entries(topics)) assert.equal(run(`_tpMsgTemplate(${JSON.stringify(topic)})`), id, topic);
  const opener = read('app-guide.js').match(/async prepare_customer_message\([\s\S]*?\n  \},/)[0];
  assert.doesNotMatch(opener, /_crmConfirmSend|_apiFetch|sms:|wa\.me|window\.open/);
});

// ── «تأیید همه» ──
async function group(items, todos) {
  const r = ticker(runtime({ students: PEOPLE, todos }));
  r.context._visitWhen = () => ({ date: '', time: '' });
  r.context._normalizeQuickTodoText = String;
  r.context.__items = items.map(([action, fields]) => ({ action, fields, currency: 'تومان', issues: [] }));
  await r.run(`(async () => { const group = {}; for (const item of __items) { const turn = { q: '', a: '', topics: [], state: 'action', group }; _tpGuideTurns().push(turn); await _tpActPrepare(turn, item); } })()`);
  const box = { innerHTML: '' };
  r.context.document.getElementById = id => (id === 'tp-guide-chat' ? box : null);
  r.chat = () => { r.run('_tpGuidePaintChat()'); return box.innerHTML; };
  return r;
}
const TODOS = () => [{ id: 1, title: 'خرید کاغذ' }, { id: 2, title: 'تماس بیمه' }, { id: 3, title: 'ارسال نمونه', requires_report: 'required' }];
const tick = title => ['complete_todo', { title }];

test('"confirm all" ticks the ready tasks in order and leaves every form to its own button', async () => {
  const r = await group([tick('خرید کاغذ'), tick('تماس بیمه'), ['record_payment', { customer_name: 'مریم احمدی', amount: 5000 }]], TODOS());
  const html = r.chat();
  assert.equal((html.match(/tpGuideActOpenAll\(0\)/g) || []).length, 1);
  assert.match(html, /✓ تأیید همه \(2\)/);
  await r.run('tpGuideActOpenAll(0)');
  assert.deepEqual(r.calls, [['toggle', 1], ['toggle', 2], ['toast', '2 کار تیک خورد ✓']]);
  assert.equal(r.run('_tpGuideTurns()[2].act.opened'), false);
  assert.doesNotMatch(r.chat(), /tpGuideActOpenAll/);
  await r.run('tpGuideActOpenAll(0)');
  assert.equal(r.calls.length, 3);
});

test('"confirm all" is not offered for forms, a single ready card, the same task twice, or a task with a report', async () => {
  const pay = ['record_payment', { customer_name: 'مریم احمدی', amount: 5000 }];
  for (const items of [[pay, pay], [tick('خرید کاغذ'), pay], [tick('خرید کاغذ'), tick('خرید کاغذ')], [tick('خرید کاغذ'), tick('ارسال نمونه')], [tick('خرید کاغذ'), tick('چیزی که نیست')]]) {
    const r = await group(items, TODOS());
    assert.doesNotMatch(r.chat(), /tpGuideActOpenAll/, JSON.stringify(items));
    await r.run('tpGuideActOpenAll(0)');
    assert.equal(r.calls.length, 0);
  }
  // کارت‌هایی که از یک پاسخ نیستند با هم گروه نمی‌شوند.
  const apart = await group([tick('خرید کاغذ'), tick('تماس بیمه')], TODOS());
  apart.run('_tpGuideTurns()[1].group = {}');
  assert.doesNotMatch(apart.chat(), /tpGuideActOpenAll/);
});

// ── کتابچه ──
test('the guide book stays closed and opens by itself for a search, a topic, or when AI is off', () => {
  const make = guide => {
    const r = live({}, {}, guide);
    const nodes = { 'tp-guide-book': { open: false }, 'tp-guide-list': { innerHTML: '' }, 'tp-guide-q': { value: '' } };
    r.context.document.getElementById = id => nodes[id] || null;
    r.context.fa = String;
    r.book = nodes['tp-guide-book'];
    return r;
  };
  const r = make(true);
  r.run('_tpGuideAiKnown = true; _tpGuideSyncBook()');
  assert.equal(r.book.open, false);
  r.run("tpGuideQuery('فاکتور')");
  assert.equal(r.book.open, false); // هنگام تایپ در چتِ هوشمند، کتابچه ناخواسته باز نشود
  r.run("tpGuideQuery('')");
  assert.equal(r.book.open, false);
  r.run("tpGuideOpen('install')");
  assert.equal(r.book.open, true);
  const mine = make(true);
  mine.book.open = true; // خود کاربر بازش کرده
  mine.run("tpGuideQuery('')");
  assert.equal(mine.book.open, true);
  const off = make(false);
  off.run('_tpGuideSyncBook()');
  assert.equal(off.book.open, false); // هنوز معلوم نیست هوش مصنوعی روشن است یا نه
  off.run('_tpGuideAiKnown = true; _tpGuideSyncBook()');
  assert.equal(off.book.open, true);
  off.run("tpGuideQuery('')");
  assert.equal(off.book.open, true);
  const guide = read('app-guide.js');
  assert.match(guide, /<details class="tp-guide-book" id="tp-guide-book">\s*<summary>[\s\S]*?کتابچهٔ راهنمای همهٔ بخش‌ها[\s\S]*?<div id="tp-guide-list"><\/div>\s*<\/details>/);
  assert.ok(guide.indexOf('id="tp-guide-chat"') < guide.indexOf('id="tp-guide-book"'));
});
