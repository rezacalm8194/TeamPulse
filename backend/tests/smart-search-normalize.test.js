'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function extractFn(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.ok(start >= 0, `${name} not found`);
  const bodyStart = src.indexOf(') {', start);
  assert.ok(bodyStart >= 0, `${name} body not found`);
  let depth = 0;
  let started = false;
  for (let i = bodyStart + 2; i < src.length; i++) {
    if (src[i] === '{') { depth++; started = true; }
    else if (src[i] === '}') {
      depth--;
      if (started && depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated ${name}`);
}

test('smart search normalizes آ/ا/أ/إ, ی/ي/ئ, ک/ك, و/ؤ, ه/ۀ/ة, ZWNJ and digits consistently', () => {
  const ctx = vm.createContext({
    enDigits: s => String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),
    _tpPhoneCanonical: s => String(s || '').replace(/\D/g, ''),
  });
  for (const fn of ['_tpSearchNormalize', '_tpSearchHayFields', '_tpSearchRowMatches', '_tpPersonNameMatches', '_tpStudentSearchMatches', '_invoiceSearchKey']) {
    vm.runInContext(extractFn(app, fn), ctx);
  }

  // آ / أ / إ / ا equivalence
  assert.equal(ctx._tpSearchNormalize('آرش'), ctx._tpSearchNormalize('ارش'));
  assert.equal(ctx._tpSearchNormalize('آزاده'), ctx._tpSearchNormalize('ازاده'));
  assert.equal(ctx._tpSearchNormalize('أحمد'), ctx._tpSearchNormalize('احمد'));
  assert.equal(ctx._invoiceSearchKey('آرش'), ctx._invoiceSearchKey('ارش'));

  // Other similar Persian/Arabic characters
  assert.equal(ctx._tpSearchNormalize('رئیس'), ctx._tpSearchNormalize('رییس'));
  assert.equal(ctx._tpSearchNormalize('مؤمن'), ctx._tpSearchNormalize('مومن'));
  assert.equal(ctx._tpSearchNormalize('فاطمة'), ctx._tpSearchNormalize('فاطمه'));
  assert.equal(ctx._tpSearchNormalize('خانۀ'), ctx._tpSearchNormalize('خانه'));
  assert.equal(ctx._tpSearchNormalize('تأمین‌کننده'), ctx._tpSearchNormalize('تامینکننده'));
  assert.equal(ctx._invoiceSearchKey('رئیس مؤمن'), ctx._invoiceSearchKey('رییسمومن'));

  // Partial words and out-of-order multi-token matching in quick search
  const row = ctx._tpSearchHayFields('آرش محمدی — خرید دانه قهوه عربیکا');
  assert.equal(ctx._tpSearchRowMatches(row, ctx._tpSearchNormalize('ارش'), 'ارش'), true);
  assert.equal(ctx._tpSearchRowMatches(row, ctx._tpSearchNormalize('محمدی ارش'), 'محمدیارش'), true);
  assert.equal(ctx._tpSearchRowMatches(row, ctx._tpSearchNormalize('قهوه عربیکا'), 'قهوهعربیکا'), true);
  assert.equal(ctx._tpSearchRowMatches(row, ctx._tpSearchNormalize('خر قهو'), 'خرقهو'), true);
  assert.equal(ctx._tpSearchRowMatches(row, ctx._tpSearchNormalize('چای سبز'), 'چایسبز'), false);

  // Customer name & combined fields multi-token matching
  const customer = { name: 'آزاده', lname: 'حسینی', organization_name: 'کافه رؤیا', customer_category: 'همکار', phone: '09121234567' };
  assert.equal(ctx._tpPersonNameMatches(customer, 'ازاده'), true);
  assert.equal(ctx._tpPersonNameMatches(customer, 'حسینی ازاد'), true);
  assert.equal(ctx._tpStudentSearchMatches(customer, 'ازاده همکار'), true);
  assert.equal(ctx._tpStudentSearchMatches(customer, 'رویا ازاده'), true);
});
