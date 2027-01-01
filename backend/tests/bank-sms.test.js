// ثبت دریافت/هزینه از پیامک بانک (app-banksms.js) — متن‌ها ساختگی‌اند.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const ctx = vm.createContext({ window: {}, console });
vm.runInContext(read('app-banksms.js'), ctx);
const TODAY = [1405, 9, 25];
const parse = (text, today = TODAY) => {
  const row = JSON.parse(JSON.stringify(ctx.parseBankSms(text, today)));
  return { ...row, amount: row.amounts[0]?.value, toman: ctx._bankSmsToman(row.amounts[0]?.value || 0, row.unit) };
};
const check = (text, expected, today) => {
  const row = parse(text, today);
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(row[key], value, `${key}\n${text}\n${JSON.stringify(row)}`);
};

test('common bank message shapes give amount, direction, date and account', () => {
  check('حساب1234567890\nواریز2,500,000\nمانده12,345,678\n05/09/24-14:32',
    { amount: 2500000, toman: 250000, kind: 'in', date: [1405, 9, 24], accountTail: '7890' });
  check('برداشت:1,200,000-\nحساب:12345\nمانده:8,000,000\n0923-09:05',
    { amount: 1200000, kind: 'out', date: [1405, 9, 23], accountTail: '2345' });
  check('123.456.7890.1\n+2,500,000\n09/25_14:32\nمانده: 12,345,000',
    { amount: 2500000, kind: 'in', date: [1405, 9, 25], accountTail: '8901' });
  check('بانک سامان\nبرداشت مبلغ 1,500,000 ریال از حساب 8234-810-123-1\nمانده 4,000,000 ریال\n1405/9/20 18:20',
    { amount: 1500000, kind: 'out', unitKnown: true, date: [1405, 9, 20], bank: 'سامان', accountTail: '1231' });
  check('خرید 850,000 ریال\nکارت 6037**4821\nموجودی 3,150,000\n050925-21:10',
    { amount: 850000, kind: 'out', date: [1405, 9, 25], accountTail: '4821' });
  check('علی عزیز، ۲٬۰۰۰٬۰۰۰ ریال به حساب شما نشست.\nموجودی: ۵٬۰۰۰٬۰۰۰ ریال', { amount: 2000000, kind: 'in', date: null });
  check('مبلغ 300,000 تومان واریز شد', { amount: 300000, toman: 300000, unit: 'toman', kind: 'in' });
});

test('Arabic letters and digits and invisible marks are read the same', () => {
  check('‏واريز:٢٬٥٠٠٬٠٠٠‎+ ريال\nمانده:٣٬٠٠٠٬٠٠٠', { amount: 2500000, kind: 'in' });
});

test('balance, account, tracking, date and time are never taken as the amount', () => {
  const only = text => assert.equal(parse(text).amounts.length, 0, text);
  only('مانده حساب شما 12,000,000 ریال');
  only('موجودی:\n12,000,000');
  only('حساب: 1234567890\n1405/09/25 14:32');
  only('شماره پیگیری 123456');
  only('جلسه فردا ساعت 14:30 یادت نره');
  check('مانده:9,000,000\nواریز:700,000\nپیگیری:998877', { amount: 700000, kind: 'in' });
});

test('a fee does not replace the main amount but stays selectable', () => {
  const row = parse('کارمزد 5,000 ریال\nانتقال از حساب 1234567\nمبلغ 2,000,000 ریال');
  assert.equal(row.amount, 2000000);
  assert.equal(row.kind, 'out');
});

test('one-time password messages are refused', () => {
  for (const text of ['خرید\nمبلغ 2,000,000 ریال\nرمز پویا: 12345678', 'کد تایید: 48213', 'رمز دوم 993812 مبلغ:500,000']) {
    const row = parse(text);
    assert.equal(row.secret, true);
    assert.equal(row.amounts.length, 0);
  }
});

test('unclear direction is left to the user', () => {
  check('انتقال 1,000,000 ریال', { amount: 1000000, kind: null });
  check('مبلغ 1,000,000 ریال واریز شد. برداشت ممکن است', { amount: 1000000, kind: null });
});

test('dates without a year roll back, future and impossible dates are ignored', () => {
  check('واریز 100,000\n1228-10:00', { date: [1404, 12, 28] }, [1405, 1, 3]);
  check('واریز 100,000\n1406/01/01 10:00', { date: null });
  check('واریز 100,000\n1405/13/01 10:00', { date: null });
});

function ui({ accounts = [], payments = [], expenses = [], reminders = [], students = [], currency = 'تومان', guest = false } = {}) {
  const calls = { save: 0 };
  const box = vm.createContext({
    window: {}, console, calls,
    _db: { financial_accounts: accounts, payments, expenses, reminders, students },
    _save: () => { calls.save += 1; }, _isTeamGuest: () => guest, _teamCan: () => true,
    _mainCurrency: () => currency, _isTomanCurrency: value => (value || 'تومان') === 'تومان',
    _jalaliKey: value => Number(String(value || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\D/g, '')),
    _isPaymentReminder: () => true, DateService: { disp: value => value },
    _studentsForFinance: () => students,
  });
  vm.runInContext(read('app-banksms.js'), box);
  return box;
}

test('the chosen account is remembered for the next message and moves when changed', () => {
  const accounts = [{ id: 1, name: 'ملت' }, { id: 2, name: 'ملی' }];
  const box = ui({ accounts });
  vm.runInContext("_bankSms = { accountPicked: null, parsed: { accountTail: '7890' } }", box);
  assert.equal(box._bankSmsAccountId(), '');
  box._bankSmsRememberAccount('1');
  assert.equal(box._bankSmsAccountId(), '1');
  box._bankSmsRememberAccount('1');
  assert.equal(box.calls.save, 1);
  box._bankSmsRememberAccount('2');
  assert.equal(box._bankSmsAccountId(), '2');
  assert.equal(accounts[0].sms_tails.length, 0);
});

test('staff signed in to an owner account do not change the owner bank accounts', () => {
  const accounts = [{ id: 1 }];
  const box = ui({ accounts, guest: true });
  vm.runInContext("_bankSms = { accountPicked: null, parsed: { accountTail: '7890' } }", box);
  box._bankSmsRememberAccount('1');
  assert.equal(accounts[0].sms_tails, undefined);
  assert.equal(box.calls.save, 0);
});

test('same amount on the same day is reported as a possible duplicate', () => {
  const box = ui({
    students: [{ id: 5, name: 'علی', lname: 'محمدی' }],
    payments: [{ student_id: 5, amount: 250000, date_jalali: '۱۴۰۵/۰۹/۲۴' }, { student_id: 5, amount: 250000, currency: 'دلار', date_jalali: '۱۴۰۵/۰۹/۲۴' }],
    expenses: [{ amount: 250000, date_jalali: '۱۴۰۵/۰۹/۲۳', description: 'کاغذ' }],
  });
  assert.deepEqual([...box._bankSmsDuplicates(250000, '۱۴۰۵/۰۹/۲۴')], ['دریافتی از علی محمدی']);
  assert.equal(box._bankSmsDuplicates(250001, '۱۴۰۵/۰۹/۲۴').length, 0);
});

test('customers whose due amount or balance matches are suggested once', () => {
  const box = ui({
    students: [{ id: 5, balance: 250000 }, { id: 6, balance: 250000 }, { id: 7, balance: 10 }],
    reminders: [
      { id: 2, student_id: 5, amount: 250000, due_date_jalali: '1405/10/01' },
      { id: 1, student_id: 5, amount: 250000, due_date_jalali: '1405/09/01' },
      { id: 3, student_id: 7, amount: 250000, due_date_jalali: '1405/09/01', done: true },
      { id: 4, student_id: 99, amount: 250000, due_date_jalali: '1405/09/01' },
    ],
  });
  const rows = box._bankSmsSuggestions(250000);
  assert.deepEqual([...rows].map(row => [row.sid, row.reminder?.id ?? null]), [[5, 1], [6, null]]);
});

test('shared text stays on the device: POST target, intercepted by the service worker', async () => {
  const target = JSON.parse(read('manifest.json')).share_target;
  assert.equal(target.action, '/app/share-sms');
  assert.equal(target.method, 'POST');
  const handlers = {};
  const stored = new Map();
  const deleted = [];
  const box = vm.createContext({
    console, URL, setTimeout, clearTimeout, fetch: () => { throw new Error('the shared text must not be sent'); },
    Response: class { constructor(body) { this.body = body; } static redirect(url, status) { return { url, status }; } },
    caches: {
      open: async name => ({ put: async (key, value) => stored.set(name + key, value.body) }),
      keys: async () => ['team-pulse-static-vold', 'team-pulse-shared-sms'],
      delete: async key => deleted.push(key),
    },
  });
  box.self = { location: { origin: 'https://x.test' }, navigator: {}, addEventListener: (type, fn) => { (handlers[type] ||= []).push(fn); },
    clients: { claim: async () => {}, matchAll: async () => [] }, registration: {}, skipWaiting() {} };
  vm.runInContext(read('sw.js'), box);
  let reply;
  const request = { method: 'POST', url: 'https://x.test/app/share-sms', headers: { get: () => '' },
    formData: async () => new Map([['title', ''], ['text', 'واریز 1,000,000']]) };
  for (const fn of handlers.fetch) fn({ request, respondWith: value => { reply = value; } });
  const redirect = await reply;
  assert.equal(redirect.status, 303);
  assert.equal(redirect.url, '/app?bank_sms=1');
  assert.equal(redirect.url.includes('1,000,000'), false);
  assert.equal(JSON.parse(stored.get('team-pulse-shared-sms/__shared-bank-sms')).text, 'واریز 1,000,000');
  let done;
  handlers.activate[0]({ waitUntil: value => { done = value; } });
  await done;
  assert.deepEqual(deleted, ['team-pulse-static-vold']);
});

test('the module is served, precached by version and reachable from the app', () => {
  const { isAllowedStaticPath } = require('../utils/staticServing');
  assert.equal(isAllowedStaticPath('/app-banksms.js'), true);
  const app = read('app.js');
  assert.match(app, /_tpLazyFor\('app-banksms\.js'/);
  assert.match(app, /urlParams\.has\('bank_sms'\)/);
  assert.match(read('sw.js'), /'\/app-banksms\.js'/);
  assert.match(read('scripts/precompress-assets.js'), /'app-banksms\.js'/);
  assert.match(read('backend/server.js'), /app\.post\('\/app\/share-sms'/);
});

function quickUi({kind='out', guest=false} = {}) {
  const box=ui({accounts:[{id:1,currency:'\u062a\u0648\u0645\u0627\u0646',sms_tails:['7890']}],students:[{id:5,name:'QA A'},{id:6,name:'QA B'}],guest});
  box.window._activeDBKey='qa';
  box.navigator={onLine:true}; box._sbSession={token:'qa'};
  box._todayJalali=()=>[1405,10,11]; box._formatJalali=(...p)=>p.map(x=>String(x).padStart(2,'0')).join('/');
  box.fmt=String; box.showToast=()=>{}; box.closeModal=()=>{}; box.renderPage=async()=>{};
  box.fields={'bank-sms-customer':{value:'6'},'bank-sms-receipt-account':{value:'1'}};
  box.document={getElementById:id=>box.fields[id]};
  box.posts=[]; box._bankInboxCall=async(route,method,payload)=>{box.posts.push({route,method,payload:JSON.parse(JSON.stringify(payload))});return {payment:{id:'qa-payment'}};};
  box._bankInboxPull=async()=>{}; box._bankInboxError=e=>{throw e;};
  box.state={workspace:'qa',ready:true,amount:2500000,unit:'rial',currency:'\u062a\u0648\u0645\u0627\u0646',toman:250000,dateText:'1405/10/11',parsed:{ok:true,kind,accountTail:'7890',amounts:[{value:2500000,score:8}],date:[1405,10,11],raw:'PRIVATE'},quickAllowed:kind==='in'};
  vm.runInContext('_bankSms=state',box);
  return box;
}

test('quick bank SMS interface refuses unknown, ambiguous, duplicate, offline, cheque and staff entries',()=>{
  const b=quickUi();
  assert.equal(b._bankSmsQuickExpenseEligible(b.state),true);
  assert.equal(b._bankSmsQuickExpenseEligible(b.state,['duplicate']),false);
  b.state.parsed.amounts.push({value:123,score:8});
  assert.equal(b._bankSmsQuickExpenseEligible(b.state),false);
  b.state.parsed.amounts.pop();b.navigator.onLine=false;
  assert.equal(b._bankSmsQuickExpenseEligible(b.state),false);
  b.navigator.onLine=true;b.state.chequeLike=true;
  assert.equal(b._bankSmsQuickExpenseEligible(b.state),false);
  b.state.chequeLike=false;b.state.parsed.accountTail='0000';
  assert.equal(b._bankSmsQuickExpenseEligible(b.state),false);
  const staff=quickUi({guest:true}); assert.equal(staff._bankSmsQuickExpenseEligible(staff.state),false);
});
test('one click shared debit posts structured amount only even on rapid second tap',async()=>{
  const b=quickUi();
  await Promise.all([b._bankSmsConfirmSharedExpense(), b._bankSmsConfirmSharedExpense()]);
  assert.equal(b.posts.length,1);
  assert.deepEqual(b.posts[0].payload,{kind:'out',amount:2500000,unit:'rial',date:'1405/10/11',account_id:'1',account_tail:'7890',transfer:false});
  assert.equal(JSON.stringify(b.posts).includes('PRIVATE'),false);
});
test('deposit notification requires explicit customer choice and posts the correct customer only once',async()=>{
  const b=quickUi({kind:'in'});
  b.state.inboxId='6c65a077-0dd8-4d01-8f74-f9ec2a913fe2';
  b.fields['bank-sms-customer'].value='';
  await b._bankSmsUseCustomer();
  assert.equal(b.posts.length,0);
  b.fields['bank-sms-customer'].value='6';
  await Promise.all([b._bankSmsUseCustomer(),b._bankSmsUseCustomer()]);
  assert.equal(b.posts.length,1);
  assert.deepEqual(b.posts[0],{route:'/items/'+b.state.inboxId+'/receipt',method:'POST',payload:{customer_id:6,account_id:'1'}});
});
test('Android deposit notices are sent individually with a validated item link',()=>{
  const sender=read('android/src/ir/teampulse/app/Sender.java');
  assert.match(sender,/itemId\.matches\(/);
  assert.match(sender,/bank_sms_item=/);
  assert.match(sender,/Notify\.show\(context, item\.uid, title, reply\.body\.optString\("body"\), itemPath\)/);
  assert.match(read('android/src/ir/teampulse/app/LaunchActivity.java'),/bank_sms_item=/);
  assert.match(read('android/build.sh'),/VERSION_CODE=4; VERSION_NAME=1\.3/);
});
