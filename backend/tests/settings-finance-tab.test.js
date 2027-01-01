'use strict';
// تنظیمات ← فروش و مالی: ذخیره یکجا، جست‌وجو، نمایش اثر پیش از ذخیره (۱۴۰۵/۱۰/۱۱)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = rel => fs.readFileSync(path.join(__dirname, '../..', rel), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const { financePolicyImpact, parseFinancePolicyInput } = require('../../app-allocations.js');
const fn = name => {
  const m = new RegExp('^(?:async )?function ' + name + '\\(', 'm').exec(app);
  assert.ok(m, name);
  return app.slice(m.index, app.indexOf('\n}', m.index) + 2);
};
const fieldIds = /^const _FP_FIELD_IDS = \{[\s\S]*?\n\};/m.exec(app)[0];

function form(values, { confirm = true, guest = false, hasMoney = true } = {}) {
  const els = Object.fromEntries(Object.entries({ 'set-fp-error': '', ...values }).map(([id, value]) => [id, { value, textContent: '', focus() { ctx.focused = id; } }]));
  const ctx = vm.createContext({
    saves: 0, renders: 0, asked: 0, toasts: [], META: { mainCurrency: 'تومان' },
    _db: { meta: { mainCurrency: 'تومان', appTitle: 'فروشگاه' }, payments: hasMoney ? [{}] : [] },
    document: { getElementById: id => els[id] || null, querySelectorAll: () => [] },
    parseFinancePolicyInput, _isTeamGuest: () => guest, _isKnownCurrency: () => true,
    _mainCurrency: () => ctx.META.mainCurrency, _financePolicyErrorText: code => code,
    tpConfirm: async () => { ctx.asked++; return confirm; }, _save: () => { ctx.saves++; },
    _settingsClearDirty() {}, applyMetaToUI() {}, _invoiceText: a => a, showToast: m => ctx.toasts.push(m),
    renderSettings: async () => { ctx.renders++; },
  });
  vm.runInContext([fieldIds, ...['_financePolicyFormFields', 'saveFinancePolicySettings', '_applyMainCurrencyChoice', 'saveFinanceSettings'].map(fn)].join('\n'), ctx);
  ctx.els = els;
  return ctx;
}

test('one save stores both the currency and the policy', async () => {
  const c = form({ 'set-main-currency': 'ریال', 'set-fp-min-margin': '۳۵', 'set-fp-money-cost': '۸' });
  await c.saveFinanceSettings();
  assert.equal(c.saves, 1);
  assert.equal(c._db.meta.mainCurrency, 'ریال');
  assert.equal(c._db.meta.finance_policy.min_margin_pct, 35);
  assert.equal(c._db.meta.finance_policy.money_cost_monthly_pct, 8);
  assert.equal(c._db.meta.appTitle, 'فروشگاه');
});

test('declining the currency change still saves the policy', async () => {
  const c = form({ 'set-main-currency': 'ریال', 'set-fp-min-margin': '20' }, { confirm: false });
  await c.saveFinanceSettings();
  assert.equal(c.asked, 1);
  assert.equal(c._db.meta.mainCurrency, 'تومان');
  assert.equal(c._db.meta.finance_policy.min_margin_pct, 20);
});

test('an invalid number saves nothing, not even the currency', async () => {
  const c = form({ 'set-main-currency': 'ریال', 'set-fp-money-cost': '99' });
  await c.saveFinanceSettings();
  assert.equal(c.saves, 0);
  assert.equal(c._db.meta.mainCurrency, 'تومان');
  assert.equal(c.focused, 'set-fp-money-cost');
  assert.equal(c.els['set-fp-error'].textContent, 'invalid_money_cost');
});

test('staff cannot save finance settings', async () => {
  const c = form({ 'set-main-currency': 'ریال', 'set-fp-min-margin': '20' }, { guest: true });
  await c.saveFinanceSettings();
  assert.equal(c.saves, 0);
  assert.equal(c._db.meta.finance_policy, undefined);
});

test('the two old buttons are gone and discarding really restores the fields', () => {
  assert.doesNotMatch(app, />ذخیره ارز اصلی</);
  assert.doesNotMatch(app, /onclick="saveFinancePolicySettings\(\)"/);
  assert.match(fn('switchSettingsTab'), /if \(discarded\) \{ void renderSettings\(\)/);
});

test('policy links open the finance tab', () => {
  assert.match(fn('openFinancePolicySettings'), /switchSettingsTab\('finance', 'settings-finance-policy'\)/);
});

test('search finds the shield, replacement price, price list and email still finds nothing', () => {
  const box = { hidden: true, innerHTML: '' };
  const ctx = vm.createContext({ document: { getElementById: () => box }, escapeHtml: String });
  vm.runInContext(app.slice(app.indexOf('const _TP_SETTINGS_SEARCH_INDEX'), app.indexOf('\n];', app.indexOf('const _TP_SETTINGS_SEARCH_INDEX')) + 3) + '\n' + fn('_tpSettingsSearch'), ctx);
  const find = q => { ctx._tpSettingsSearch(q); return box.innerHTML; };
  for (const q of ['سپر', 'جایگزینی', 'لیست قیمت', 'تامین‌کنندگان', 'تأمین کنندگان', 'حداقل سود', 'سياست مالي']) assert.match(find(q), /settings-fp-price/, q);
  assert.match(find('سقف اعتبار'), /settings-fp-credit/);
  assert.match(find('سربه‌سر'), /settings-fp-fixed/);
  assert.match(find('a@b.com'), /پیدا نشد/);
  for (const id of ['settings-fp-price', 'settings-fp-credit', 'settings-fp-fixed']) assert.ok(app.includes(`id="${id}"`), id);
});

test('impact counts products against the unsaved number', () => {
  const rows = [
    { id: 1, label: 'الف', price: 3800000, cost: 2000000 }, // دقیقاً ۹۰٪
    { id: 2, label: 'ب', price: 2700000, cost: 2000000 },   // ۳۵٪
    { id: 3, label: 'پ', price: 1500000, cost: 2000000 },   // زیر خرید
    { id: 4, label: 'ت', price: 0, cost: 100 }, { id: 5, label: 'ث', price: 100, cost: 0 },
  ];
  const at90 = financePolicyImpact(rows, { min_margin_pct: 90 });
  assert.deepEqual([at90.total, at90.low, at90.belowCost], [3, 1, 1]);
  assert.equal(at90.items[0].id, 3);
  assert.equal(at90.items[1].floor, 3800000);
  const at35 = financePolicyImpact(rows, { min_margin_pct: 35 });
  assert.deepEqual([at35.low, at35.belowCost], [0, 1]);
  assert.deepEqual([financePolicyImpact(rows, {}).low, financePolicyImpact([], {}).total], [0, 0]);
});

test('the shield has three choices and the old staff lock keeps working', () => {
  const select = app.slice(app.indexOf('id="set-fp-below-cost-mode"'), app.indexOf('</select>', app.indexOf('id="set-fp-below-cost-mode"')));
  assert.deepEqual([...select.matchAll(/<option value="(\w+)"/g)].map(m => m[1]), ['warn', 'strict', 'off']);
  assert.match(select, /\['block_staff', 'strict'\]\.includes\(fp\.below_cost_mode\)/);
  assert.match(fn('_belowCostPolicy'), /fp\.below_cost_mode === 'block_staff' \? 'strict'/);
});
