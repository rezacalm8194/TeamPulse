const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { parseChequeFromImageReply } = require('../utils/aiChequeTools');
const { parseActionReply } = require('../utils/aiGuideAction');
const { parseExpenseVoiceReply } = require('../utils/aiExpenseVoice');

const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const bankSms = fs.readFileSync(path.join(__dirname, '../../app-banksms.js'), 'utf8').replace(/\r\n/g, '\n');

test('ریال is in _ALL_CURRENCIES and mapped to IRR', () => {
  assert.match(app, /const _ALL_CURRENCIES = \['تومان', 'ریال'/);
  assert.match(app, /'ریال': 'IRR'/);
});

test('cheque photo parser keeps Rial as-is when account currency is ریال and converts Toman x10', () => {
  const r1 = parseChequeFromImageReply(JSON.stringify({ is_cheque: true, amount_raw: '50000000', amount_unit: 'rial', sayad_id: '1234567890123456', due_date: '1405/11/15' }), 'ریال');
  assert.equal(r1.amount, 50000000);
  const r2 = parseChequeFromImageReply(JSON.stringify({ is_cheque: true, amount_raw: '5000000', amount_unit: 'toman', sayad_id: '1234567890123456', due_date: '1405/11/15' }), 'ریال');
  assert.equal(r2.amount, 50000000);
});

test('smart assistant and expense voice keep Rial without dividing by 10 when main currency is ریال', () => {
  const act = parseActionReply(
    JSON.stringify({ action: 'record_payment', fields: { customer_name: 'مریم', amount: '۵۰ میلیون ریال', date_jalali: null, method: null, note: null } }),
    'مریم ۵۰ میلیون ریال واریز کرد',
    { currency: 'ریال' },
  );
  assert.equal(act.fields.amount, 50000000);
  assert.equal(act.currency, 'ریال');

  const exp = parseExpenseVoiceReply(
    JSON.stringify({ amount: '۲ میلیون تومان', description: 'اینترنت' }),
    '۲ میلیون تومان هزینه اینترنت',
    { currency: 'ریال' },
  );
  assert.equal(exp.amount, 20000000);
});

test('_bankSmsToman keeps Rial when main currency is ریال and divides by 10 when تومان', () => {
  const m = bankSms.match(/^function _bankSmsToman\([\s\S]*?^}/m);
  assert.ok(m);
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(m[0], ctx);
  assert.equal(ctx._bankSmsToman(50000000, 'rial', 'ریال'), 50000000);
  assert.equal(ctx._bankSmsToman(5000000, 'toman', 'ریال'), 50000000);
  assert.equal(ctx._bankSmsToman(50000000, 'rial', 'تومان'), 5000000);
});

test('_rialTomanDivisor handles both Toman and Rial accounts for migration and Excel imports', () => {
  const m = app.match(/^function _rialTomanDivisor\([\s\S]*?^}/m);
  assert.ok(m);
  const ctx = { _mainCurrency: () => 'تومان' };
  vm.createContext(ctx);
  vm.runInContext(m[0], ctx);
  assert.equal(ctx._rialTomanDivisor('rial', 'تومان'), 10);
  assert.equal(ctx._rialTomanDivisor('toman', 'تومان'), 1);
  assert.equal(ctx._rialTomanDivisor('rial', 'ریال'), 1);
  assert.equal(ctx._rialTomanDivisor('toman', 'ریال'), 0.1);
  assert.equal(Math.round(5000000 / ctx._rialTomanDivisor('toman', 'ریال')), 50000000);
  assert.equal(Math.round(50000000 / ctx._rialTomanDivisor('rial', 'ریال')), 50000000);
});
