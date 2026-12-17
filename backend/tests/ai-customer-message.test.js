// پیام آماده به مشتری: نشانه‌ها، عدد ساختگی و پر شدن مبلغ و تاریخ در خود برنامه
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { customerMessage, parseMessageReply, readMessageRequest } = require('../utils/aiMessage');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const code = expected => error => error.code === expected;
const parse = (text, body) => parseMessageReply(JSON.stringify({ text }), readMessageRequest(body));

test('a message keeps every placeholder exactly once', () => {
  const body = { purpose: 'pay_late' };
  const good = 'سلام { نام } عزیز\nپرداخت {مبلغ} با سررسید {تاریخ} را یادآوری می‌کنم.';
  assert.equal(parse(good, body).text, good.replace('{ نام }', '{نام}'));
  for (const bad of ['سلام {نام} عزیز، پرداخت شما مانده است.', good + ' {مبلغ}', good + ' {شماره کارت}', good + ' {']) assert.throws(() => parse(bad, body), code('ai_bad_answer'), bad);
  assert.throws(() => parse('سلام {نام} عزیز. قرار ما {تاریخ}، ساعت {ساعت} است.', { purpose: 'meet' }), code('ai_bad_answer'));
  assert.ok(parse('سلام {نام} عزیز. قرار ما {تاریخ}، ساعت {ساعت} است.', { purpose: 'meet', time: true }));
});

test('numbers and links pass only when the user wrote them', () => {
  const text = 'سلام {نام} عزیز، برای شما ۱۰ درصد تخفیف گذاشته‌ام.';
  assert.throws(() => parse(text, { purpose: 'follow' }), code('ai_bad_answer'));
  assert.ok(parse(text, { purpose: 'follow', note: '10 درصد تخفیف بده' }));
  assert.throws(() => parse('سلام {نام} عزیز، اینجا را ببینید www.x.com', { purpose: 'follow' }), code('ai_bad_answer'));
  assert.throws(() => readMessageRequest({ purpose: 'constructor' }), code('invalid_purpose'));
});

test('the model never receives the name, amount or date', async () => {
  let sent;
  const ai = { run: async (user, input) => { sent = JSON.stringify(input.messages); return { text: '{"text":"سلام {نام} عزیز، پرداخت {مبلغ} تا {تاریخ} یادتان باشد."}' }; } };
  await customerMessage(ai, { id: 'a' }, { purpose: 'pay_next', note: 'مؤدبانه', name: 'مینا کریمی', amount: '2500000', date: '1405/10/01' });
  assert.doesNotMatch(sent, /مینا|2500000|1405/);
  const source = read('app-ai.js');
  const rewrite = source.slice(source.indexOf('async function _messageRewrite('), source.indexOf('function _messageSend('));
  assert.match(rewrite, /body: JSON\.stringify\(\{\s+purpose: option\.key, note: [^\n]+, word: _visitWord\(\), time: [^\n]+,\s+\}\)/);
  assert.ok(rewrite.indexOf('_aiConsent()') < rewrite.indexOf('_apiFetch('));
});

test('the app fills the ready texts itself, with and without a time', () => {
  const source = read('app-ai.js');
  const context = vm.createContext({ _visitWord: () => 'جلسه', META: { appTitle: 'ابزار سپید' }, _message: { name: 'مینا کریمی' } });
  vm.runInContext(source.slice(source.indexOf('const MESSAGE_TEXTS'), source.indexOf('// فقط کاری که واقعاً قرار')).replace('const ', 'var ') + source.slice(source.indexOf('function _messageFill('), source.indexOf('async function openCustomerMessage(')), context);
  const { _messageFill: fill, MESSAGE_TEXTS: texts } = context;
  assert.match(fill(texts.meet, { values: { تاریخ: 'شنبه ۱۴۰۵/۰۹/۲۸', ساعت: '۱۰:۰۰' } }), /یادآوری جلسه ما: شنبه ۱۴۰۵\/۰۹\/۲۸، ساعت ۱۰:۰۰\./);
  assert.match(fill(texts.meet, { values: { تاریخ: 'شنبه ۱۴۰۵/۰۹/۲۸', ساعت: '' } }), /۲۸\./);
  for (const [key, text] of Object.entries(texts)) {
    const out = fill(text, { values: { مبلغ: '۲٬۵۰۰٬۰۰۰ تومان', تاریخ: 'شنبه', ساعت: '' } });
    assert.doesNotMatch(out, /[{}]/, key);
    assert.match(out, /مینا کریمی[\s\S]*\nابزار سپید$/, key);
  }
});

test('nothing is sent from the staging site', () => {
  const source = read('app-ai.js');
  const send = source.slice(source.indexOf('function _messageSend('));
  assert.ok(send.indexOf('_tpIsStaging()') < send.indexOf('window.open('));
  assert.ok(send.indexOf('_tpIsStaging()') < send.indexOf('sms:'));
});
