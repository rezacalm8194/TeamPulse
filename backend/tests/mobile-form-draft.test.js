'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', '..');
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const cssSrc = fs.readFileSync(path.join(root, 'app.css'), 'utf8').replace(/\r\n/g, '\n');

const fn = name => appSrc.match(new RegExp(`^function ${name}\\([\\s\\S]*?\\n\\}`, 'm'))[0];

const ctx = vm.createContext({
  enDigits: v => String(v || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),
  fa: v => String(v),
});
vm.runInContext([
  fn('_tpDraftHasValue'),
  fn('_tpMobileDraftSummary'),
  fn('_tpMobileDraftIsMeaningful'),
].join('\n'), ctx);

test('mobile form draft: selecting only a customer name does not save a draft', () => {
  const onlyCustomer = {
    'np-student-id': { value: '42' },
    'np-student-search': { value: 'رضا حسن‌تبار' },
    'np-pay-currency': { value: 'تومان' },
    'np-new-service-qty': { value: '1' },
    'np-new-service-color': { value: '#7c6af7' },
    'np-repeat': { value: '0' },
    'np-current': { value: '' },
    'np-initial': { value: '' },
    'np-note': { value: '' },
  };
  assert.equal(ctx._tpMobileDraftIsMeaningful({ form: 'sale' }, onlyCustomer, []), false);

  const onlyPaymentCustomer = {
    'gp-student': { value: '42' },
    'gp-student-search': { value: 'رضا حسن‌تبار' },
    'gp-amount': { value: '0' },
    'gp-note': { value: '' },
  };
  assert.equal(ctx._tpMobileDraftIsMeaningful({ form: 'payment' }, onlyPaymentCustomer, []), false);
});

test('mobile form draft: items, amount, or note make the draft meaningful with summary', () => {
  const withItems = {
    'np-student-search': { value: 'مریم رضایی' },
    'np-current': { value: '' },
  };
  const items = [{ id: '1', qty: '1', price: '500000' }, { id: '2', qty: '2', price: '100000' }];
  assert.equal(ctx._tpMobileDraftIsMeaningful({ form: 'sale' }, withItems, items), true);
  assert.equal(ctx._tpMobileDraftSummary({ form: 'sale' }, withItems, items), 'برای مریم رضایی · 2 قلم');

  assert.equal(ctx._tpMobileDraftIsMeaningful({ form: 'sale' }, { 'np-current': { value: '۵۰۰٬۰۰۰' } }, []), true);
  assert.equal(ctx._tpMobileDraftIsMeaningful({ form: 'expense' }, { 'expense-amount': { value: '200000' } }, []), true);
});

test('new sale modal UI: multi-column chip list, hidden voice toggle fix, and live pay bar', () => {
  assert.match(cssSrc, /\.np-svc-list\s*\{[\s\S]*flex-wrap:\s*wrap/);
  assert.match(cssSrc, /\.np-svc-row\.is-on\s*\{[\s\S]*flex:\s*1 0 100%/);
  assert.match(cssSrc, /\.np-voice-toggle\[hidden\]\s*\{\s*display:\s*none\s*!important;/);
  assert.match(cssSrc, /\.np-pay-live\s*\{/);
  assert.match(appSrc, /id="np-pay-live"/);
});

test('new sale service sorting: best sellers first, then Persian alphabetical', () => {
  const sortCtx = vm.createContext({
    _db: {
      packages: [
        { type_id: 3 },
        { type_id: 3 },
        { type_id: 2, voided: true },
      ],
      invoices: [
        { status: 'final', lines: [{ type_id: 1 }] },
        { status: 'void', lines: [{ type_id: 2 }, { type_id: 2 }, { type_id: 2 }] },
      ],
    },
    _packageTypesList: () => [
      { id: 4, label: 'کوچینگ' },
      { id: 2, label: 'ادیتور' },
      { id: 1, label: 'سایت' },
      { id: 3, label: 'متفرقه' },
    ],
  });
  vm.runInContext(fn('_npSortedPackageTypes'), sortCtx);
  const ordered = Array.from(sortCtx._npSortedPackageTypes(), x => x.label);
  assert.deepEqual(ordered, ['متفرقه', 'سایت', 'ادیتور', 'کوچینگ']);
});

test('new sale letter filter: normalizes Persian/Arabic first letters cleanly', () => {
  const letterCtx = vm.createContext({});
  vm.runInContext(fn('_npFirstLetter'), letterCtx);
  assert.equal(letterCtx._npFirstLetter('آرایش'), 'ا');
  assert.equal(letterCtx._npFirstLetter('ادیتور'), 'ا');
  assert.equal(letterCtx._npFirstLetter('پشتیبانی سایت'), 'پ');
  assert.equal(letterCtx._npFirstLetter('كوچينگ'), 'ک');
  assert.equal(letterCtx._npFirstLetter('seo'), 'S');
});
