// ۱۴۰۵/۱۰/۰۲: پیش‌نویس محلی فرم خرید، برای وقتی که گوشی برنامه را وسط پر کردن می‌بندد.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.resolve(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const sup = read('app-suppliers.js');
const cut = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
const code = cut(app, 'const _SES_DRAFT_MAX_AGE', 'const _SES_DRAFT_TEXTS') + cut(app, 'function _readSesDraft(', '// بدون مشتری مشخص')
  + cut(sup, 'let _openPurDraft', 'function _capturePurDraft(') + cut(sup, 'function _persistOpenPurDraft(', 'function _applyPurDraft(');

function setup() {
  const store = {};
  const localStorage = new Proxy(store, { get: (t, k) => ({
    getItem: key => (key in t ? t[key] : null), setItem: (key, v) => { t[key] = v; }, removeItem: key => { delete t[key]; },
  }[k] || t[k]) });
  const overlay = { isConnected: true, contains: () => false, querySelector: () => null, addEventListener() {} };
  const toasts = [];
  let seq = 0;
  const c = vm.createContext({
    localStorage, window: { addEventListener() {} }, Date, Object, workspace: 'A', crypto: { randomUUID: () => 'r' + (++seq) },
    form: { supplier: '51', date: 'd', items: [{ text: '', qty: '1' }], total: '', invoice: '', note: '', voiceText: '' },
    _capturePurDraft: () => JSON.parse(JSON.stringify(c.form)), _applyPurDraft: (overlay, saved) => { c.form = saved.data; },
    document: { getElementById: id => (id === 'modal-overlay' ? overlay : {}), querySelectorAll: () => [], addEventListener() {}, activeElement: null },
    _sbUser: { id: 'u' }, _workspaceOwnerId: () => 'o', _currentAccountId: () => c.workspace,
    showToast: (text, kind) => toasts.push(kind), setInterval() {}, clearInterval() {},
  });
  vm.runInContext(code, c);
  return { c, store, toasts };
}

test('a new purchase draft returns only for the same workspace and supplier', () => {
  const { c, store } = setup();
  c._startPurDraft(null, null, false);
  c.form.supplier = '52';
  c._persistOpenPurDraft();
  assert.equal(Object.keys(store).length, 0, 'a supplier alone is not a draft');
  c.form.items[0].text = 'لیوان';
  c._persistOpenPurDraft();
  assert.equal(c._findPurDraft(null, 52).data.items[0].text, 'لیوان');
  assert.ok(c._findPurDraft(null, null));
  assert.equal(c._findPurDraft(null, 51), null);
  assert.equal(c._findPurDraft(7, null), null);
  c.workspace = 'B';
  assert.equal(c._findPurDraft(null, null), null);
});

test('restoring keeps one draft and warns when an edited purchase changed meanwhile', () => {
  const { c, store, toasts } = setup();
  c._startPurDraft({ id: 7, updated_at: 'u1' }, null, false);
  c.form.note = 'ن';
  c._persistOpenPurDraft();
  c.form = { ...c.form, note: '' }; // فرم تازه از روی خرید ثبت‌شده
  c._startPurDraft({ id: 7, updated_at: 'u2' }, c._findPurDraft(7), false);
  c._persistOpenPurDraft();
  assert.deepEqual(toasts, ['warning']);
  assert.equal(Object.keys(store).length, 1);
  c._clearOpenPurDraft();
  assert.equal(Object.keys(store).length, 0);
});

test('prefilled reorder items are kept even before the first edit', () => {
  const { c, store } = setup();
  c._startPurDraft(null, null, true);
  c._persistOpenPurDraft();
  assert.equal(Object.keys(store).length, 1);
});

test('the draft is cleared right after the purchase is recorded, before waiting for the server', () => {
  const save = cut(sup, 'async function saveSupplierPurchase(', '\n}\n');
  const added = save.indexOf('purchases.add(payload)');
  const cleared = save.indexOf('_clearOpenPurDraft()', added);
  assert.ok(added > 0 && cleared > added && cleared < save.indexOf('_syncToServer'));
  assert.match(save, /purchases\.update\([^\n]+\n\s+_clearOpenPurDraft\(\);/);
});
