// ۱۴۰۵/۰۹/۲۰ — ارز اصلی حساب (META.mainCurrency) به‌جای تومانِ ثابت.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '../..');
const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
function fn(src, name) {
  const start = src.search(new RegExp('^function ' + name + '\\(', 'm'));
  assert.ok(start >= 0, 'missing ' + name);
  let depth = 0, i = src.indexOf('{', start);
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
  return src.slice(start, i + 1);
}
function sandbox(meta) {
  const ctx = { META: meta, _db: { meta }, Intl, escapeHtml: s => String(s), CURRENCIES: [] };
  vm.createContext(ctx);
  const consts = app.match(/^const _ALL_CURRENCIES[\s\S]*?^const _COMMON_CURRENCY_CODES[^\n]*\n/m)[0];
  vm.runInContext(consts.replace(/^const /gm, 'var '), ctx);
  vm.runInContext('var _curNamesFa = null;', ctx);
  ['_isKnownCurrency', '_mainCurrency', '_curLabel', '_curShort', '_worldCurrencyCodes', '_currencyDisplayName',
   '_moneyCurrency', '_isTomanCurrency', '_fxBooksFrom', 'currencyOptions']
    .forEach(n => vm.runInContext(fn(app, n), ctx));
  vm.runInContext('var _curNamesFa = null; var _isPackageChargeable = () => true;', ctx);
  return ctx;
}

test('default account keeps Toman as the main currency', () => {
  const c = sandbox({});
  assert.equal(c._mainCurrency(), 'تومان');
  assert.equal(c._curShort(), 'ت');
  assert.equal(c._moneyCurrency(''), 'تومان');
  assert.equal(c._isTomanCurrency('درهم'), false);
});

test('a dirham account totals dirham and books Toman separately', () => {
  const c = sandbox({ mainCurrency: 'درهم' });
  assert.equal(c._mainCurrency(), 'درهم');
  assert.equal(c._curLabel(), 'درهم');
  assert.equal(c._curShort(), 'درهم');
  assert.equal(c._moneyCurrency(''), 'درهم');           // blank → main
  assert.equal(c._isTomanCurrency('درهم'), true);       // «is main» now
  assert.equal(c._isTomanCurrency('تومان'), false);
  const books = c._fxBooksFrom(
    [{ currency: 'درهم', total_amount: 500 }, { currency: 'تومان', total_amount: 9000000 }],
    [{ currency: 'درهم', amount: 100 }, { currency: 'تومان', amount: 1000000 }],
  );
  assert.equal(books.length, 1);
  assert.equal(books[0].currency, 'تومان');
  assert.equal(books[0].balance, 8000000);
});

test('ISO currencies are accepted and listed after the main one', () => {
  const c = sandbox({ mainCurrency: 'GBP' });
  assert.equal(c._mainCurrency(), 'GBP');
  assert.equal(c._moneyCurrency('TRY'), 'TRY');
  assert.equal(c._isKnownCurrency('gbp'), false);
  const html = c.currencyOptions();
  assert.match(html, /^<option value="GBP" selected>/);
  assert.match(html, /value="تومان"/);
  assert.ok((html.match(/<option/g) || []).length > 20, 'world currencies listed');
});

test('dirham/dollar/euro show their ISO code and popular currencies come next', () => {
  const c = sandbox({});
  const html = c.currencyOptions();
  const values = [...html.matchAll(/value="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(values.slice(0, 8), ['تومان', 'ریال', 'درهم', 'دلار', 'یورو', 'GBP', 'TRY', 'SAR']);
  assert.match(html, />درهم — AED</);
  assert.match(html, />دلار — USD</);
  assert.match(html, />تومان</);
  assert.match(html, />ریال</);
  assert.equal(new Set(values).size, values.length, 'no duplicates');
});

test('backend debt uses the account main currency', () => {
  const { studentHasFinanceDebt, mainCurrencyOf } = require('../utils/studentFinanceSummary');
  const data = (main, payCur) => ({
    meta: main ? { mainCurrency: main } : {},
    students: [{ id: 1 }],
    packages: [{ id: 1, student_id: 1, total_amount: 500, currency: 'درهم' }],
    payments: [{ id: 1, student_id: 1, amount: 500, currency: payCur }],
  });
  assert.equal(mainCurrencyOf({ meta: { mainCurrency: 'درهم' } }), 'درهم');
  assert.equal(mainCurrencyOf({}), 'تومان');
  assert.equal(studentHasFinanceDebt(data('درهم', 'درهم'), 1), false);
  assert.equal(studentHasFinanceDebt(data('درهم', 'تومان'), 1), true);
});

test('settings let the owner pick the main currency and confirm a change', () => {
  assert.match(app, /id="set-main-currency"/);
  assert.match(app, /META\.mainCurrency = _newCur/);
  assert.doesNotMatch(app.slice(app.indexOf('async function saveLocaleSettings('), app.indexOf('async function saveLocaleSettings(') + 1500), /set-main-currency/);
});
