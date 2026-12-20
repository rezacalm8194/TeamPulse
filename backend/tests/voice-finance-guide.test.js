'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { readPrompt, cleanTranscript } = require('../utils/aiVoice');
const { parseExpenseVoiceReply } = require('../utils/aiExpenseVoice');

const root = path.resolve(__dirname, '../..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const aiJs = fs.readFileSync(path.join(root, 'app-ai.js'), 'utf8');
const extraJs = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8');
const suppliersJs = fs.readFileSync(path.join(root, 'app-suppliers.js'), 'utf8');
const aiRoute = fs.readFileSync(path.join(root, 'backend/routes/ai.js'), 'utf8');
const aiProviders = fs.readFileSync(path.join(root, 'backend/utils/aiProviders.js'), 'utf8');

function functionText(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, `function ${name} not found`);
  const bodyStart = source.indexOf('{', source.indexOf(')', start));
  let depth = 0;
  for (let i = bodyStart; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated function ${name}`);
}

test('aiVoice.readPrompt strips PII (phones, card numbers, emails) and caps length', () => {
  const cleaned = readPrompt('کوچینگ، 09123456789، 6037991122334455، test@example.com، طراحی سایت');
  assert.doesNotMatch(cleaned, /09123456789/);
  assert.doesNotMatch(cleaned, /6037991122334455/);
  assert.doesNotMatch(cleaned, /test@example\.com/);
  assert.match(cleaned, /کوچینگ/);
  assert.match(cleaned, /طراحی سایت/);
  assert.ok(readPrompt('الف '.repeat(300)).length <= 450);
});

test('parseExpenseVoiceReply parses spoken Persian amounts, flags colloquial scaling, and matches user categories/accounts', () => {
  const text = 'پانصد تومن پیک موتوری دیروز از بانک ملت';
  const reply = JSON.stringify({
    amount: 'پانصد تومن',
    date: 'دیروز',
    category: 'پیک و حمل‌ونقل',
    payment_method: 'انتقال بانکی',
    account: 'بانک ملت',
    description: 'پیک موتوری',
  });
  const parsed = parseExpenseVoiceReply(reply, text, {
    currency: 'تومان',
    categories: ['اجاره', 'پیک و حمل‌ونقل', 'سایر'],
    accounts: ['بانک ملت', 'صندوق'],
  });
  assert.equal(parsed.amount, 500000);
  assert.ok(parsed.issues.includes('price_scaled'));
  assert.equal(parsed.date, 'دیروز');
  assert.equal(parsed.category, 'پیک و حمل‌ونقل');
  assert.equal(parsed.payment_method, 'انتقال بانکی');
  assert.equal(parsed.account, 'بانک ملت');

  // Unknown category or account is never injected
  const bad = parseExpenseVoiceReply(
    JSON.stringify({ amount: '۲۰۰۰۰۰۰ ریال', date: null, category: 'دسته خیالی', payment_method: 'نامعتبر', account: 'حساب خیالی', description: 'خرید' }),
    '۲۰۰۰۰۰۰ ریال خرید',
    { currency: 'تومان', categories: ['اجاره'], accounts: ['صندوق'] }
  );
  assert.equal(bad.amount, 200000);
  assert.equal(bad.category, null);
  assert.equal(bad.account, null);
  assert.equal(bad.payment_method, null);
});

test('_numToPersianWords formats Persian amounts and voice guide/finance wiring is connected across all 4 surfaces', () => {
  const ctx = vm.createContext({});
  vm.runInContext(functionText(appJs, '_numToPersianWords'), ctx);
  assert.equal(ctx._numToPersianWords(320000), 'سیصد و بیست هزار');
  assert.equal(ctx._numToPersianWords(1200000), 'یک میلیون و دویست هزار');
  assert.equal(ctx._numToPersianWords(15000000), 'پانزده میلیون');
  assert.equal(ctx._numToPersianWords(0), '');

  assert.match(aiProviders, /form\.append\('prompt'/);
  assert.match(aiRoute, /\/expense-voice/);
  assert.match(appJs, /data-voice-hint="invoice"/);
  assert.match(extraJs, /data-voice-hint="expense"/);
  assert.match(extraJs, /applyExpenseVoice\(this\)/);
  assert.match(suppliersJs, /data-voice-hint="purchase"/);
  assert.match(suppliersJs, /applySupplierPurchaseVoice\(this\)/);
  assert.match(suppliersJs, /openVoiceSetupGuideModal\('catalog'\)/);
  assert.match(aiJs, /async function openVoiceSetupGuideModal/);
  assert.match(aiJs, /async function _openVoiceGuideAccounts/);
  assert.match(aiJs, /✓ قیمت از کاتالوگ پر شد/);

  assert.equal(cleanTranscript('[صدای کشیدن صندلی] کوچینگ نوین‌ها (صدای محیط)'), 'کوچینگ نوین‌ها');
  assert.equal(cleanTranscript('♪ موسیقی ♪ [BLANK_AUDIO] سلام [خنده]'), 'سلام');
  assert.equal(cleanTranscript('کوچینگ (۳ جلسه)'), 'کوچینگ (۳ جلسه)');
});
