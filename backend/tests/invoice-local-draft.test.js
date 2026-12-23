// ۱۴۰۵/۱۰/۰۲: پیش‌نویس محلی فرم فاکتور، برای وقتی که گوشی برنامه را وسط پر کردن می‌بندد.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.resolve(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const cut = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));
const code = cut('const _SES_DRAFT_MAX_AGE', 'const _SES_DRAFT_TEXTS') + cut('function _readSesDraft(', '// بدون مشتری مشخص')
  + cut('let _openInvDraft', 'function _invChequeInputs(') + cut('function _persistOpenInvDraft(', 'function _applyInvDraft(');

function setup() {
  const store = {};
  const localStorage = new Proxy(store, { get: (t, k) => ({
    getItem: key => (key in t ? t[key] : null), setItem: (key, v) => { t[key] = v; }, removeItem: key => { delete t[key]; },
  }[k] || t[k]) });
  const overlay = { isConnected: true, contains: () => false, querySelector: () => null, addEventListener() {} };
  const toasts = [], applied = [];
  const blank = () => ({ customer: { id: '', text: '' }, lines: [{ type_id: '', quantity: '1' }], initial: '0', discount: '0', internal: '', description: '', cheque: {}, voiceText: '', date: 'd' });
  const c = vm.createContext({
    localStorage, window: { addEventListener() {} }, Date, Object, workspace: 'A', _invoiceEditingId: 'inv-1', form: blank(),
    _captureInvDraft: () => JSON.parse(JSON.stringify(c.form)), _db: { invoices: [] },
    document: { getElementById: id => (id === 'modal-overlay' ? overlay : {}), querySelectorAll: () => [], addEventListener() {}, activeElement: null },
    _sbUser: { id: 'u' }, _workspaceOwnerId: () => 'o', _currentAccountId: () => c.workspace, _invoiceText: v => v,
    showToast: (text, kind) => toasts.push(kind), setInterval() {}, clearInterval() {}, _applyInvDraft: (o, saved) => applied.push(saved),
  });
  vm.runInContext(code, c);
  return { c, store, toasts, applied, blank };
}

test('a new invoice survives with its own id, only for the same workspace and customer', () => {
  const { c, store } = setup();
  c._startInvDraft('new', '', '', null);
  c.form.date = 'other';
  c._persistOpenInvDraft();
  assert.equal(Object.keys(store).length, 0, 'a date alone is not a draft');
  c.form.customer = { id: '51', text: 'سارا' };
  c._persistOpenInvDraft();
  assert.equal(c._findInvDraft('new', '', '').id, 'inv-1');
  assert.equal(c._findInvDraft('new', '', 51).id, 'inv-1');
  assert.equal(c._findInvDraft('new', '', 52), null);
  assert.equal(c._findInvDraft('edit', 'inv-1', ''), null);
  c.workspace = 'B';
  assert.equal(c._findInvDraft('new', '', ''), null);
});

test('an invoice that already got its number never comes back as a draft', () => {
  for (const status of ['final', 'quote', 'void']) {
    const { c, store } = setup();
    c._startInvDraft('new', '', '', null);
    c.form.initial = '5';
    c._persistOpenInvDraft();
    c._db.invoices = [{ id: 'inv-1', status: 'draft' }];
    assert.equal(c._findInvDraft('new', '', '').id, 'inv-1');
    c._db.invoices = [{ id: 'inv-1', status }];
    assert.equal(c._findInvDraft('new', '', ''), null, status);
    assert.equal(Object.keys(store).length, 0);
  }
});

test('an interrupted submission is marked and warned about', () => {
  const { c, store, toasts, applied } = setup();
  c._startInvDraft('new', '', '', null);
  c.form.initial = '5';
  c._markInvDraftSent(true);
  const saved = c._findInvDraft('new', '', '');
  assert.equal(saved.sent, true);
  c._startInvDraft('new', '', '', saved);
  assert.equal(applied.length, 1);
  assert.deepEqual(toasts, ['warning']);
  c._clearOpenInvDraft();
  assert.equal(Object.keys(store).length, 0);
});

test('the form reuses the drafted id, and saving or finalizing clears the draft', () => {
  const open = cut('async function openInvoiceForm(', '\n}\n');
  assert.match(open, /_invoiceEditingId = savedDraft\?\.id \|\|/);
  const save = cut('async function saveInvoiceForm(', '\n}\n');
  assert.match(save, /if \(action === 'draft'\) \{\n\s+_clearOpenInvDraft\(\);/);
  assert.match(save, /_requestInvoiceAction\(action, draft\);\n\s+_clearOpenInvDraft\(\);/);
  assert.match(save, /catch \(error\) \{\n\s+_markInvDraftSent\(false\);/);
});
