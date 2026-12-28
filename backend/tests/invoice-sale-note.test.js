// ۱۴۰۵/۱۰/۰۳: یادداشت «برای دفعه بعد» بعد از قطعی شدن فاکتور.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.resolve(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const start = app.indexOf('function _invoiceSaleNote(');
const code = app.slice(start, app.indexOf('async function openInvoiceDetail(', start));

function setup({ canWrite = true, value = '  رنگ روشن \n دوست دارد ' } = {}) {
  const calls = { queued: [], saved: 0, toasts: [], focused: 0 };
  const input = { value, focus() { calls.focused++; } };
  const box = { outerHTML: '' };
  const c = vm.createContext({
    window: { _invoiceJustFinal: 'inv-1' }, Date, String,
    _db: { students: [{ id: 5, contact_history: [{ type: 'call', result: 'قبلی', at: 'x' }] }],
      invoices: [{ id: 'inv-1', status: 'final', student_id: '5' }, { id: 'inv-2', status: 'quote', student_id: '5' }] },
    document: { getElementById: id => (id === 'invoice-sale-note-text' ? input : box) },
    customerContactHistory: s => s.contact_history || [], _teamCanWriteOwnerStudents: () => canWrite, _teamEmail: () => 'a@b.c',
    _invoiceText: v => v, escapeHtml: s => String(s).replace(/</g, '&lt;'), showToast: (_, kind) => calls.toasts.push(kind),
    _isAnonymousStudent: s => s.name === 'مشتری گذری', _queueStudentRow: s => calls.queued.push(s.id), _save: () => { calls.saved++; },
  });
  vm.runInContext(code, c);
  return { c, calls, input, box };
}

test('the box shows only right after finalizing, and only for people who may write customer notes', () => {
  const { c } = setup();
  const [final, quote] = c._db.invoices;
  assert.match(c._invoiceSaleNoteHtml(final), /برای دفعه بعد چه یادمان بماند/);
  assert.equal(c._invoiceSaleNoteHtml(quote), '');
  c.window._invoiceJustFinal = null;
  assert.equal(c._invoiceSaleNoteHtml(final), '');
  assert.equal(setup({ canWrite: false }).c._invoiceSaleNoteHtml(final), '');
});

test('one note is added to the customer history, once, and the invoice itself never changes', () => {
  const { c, calls, box } = setup();
  const before = JSON.stringify(c._db.invoices);
  c.saveInvoiceSaleNote('inv-1');
  c.saveInvoiceSaleNote('inv-1');
  const [entry, old] = c._db.students[0].contact_history;
  assert.equal(c._db.students[0].contact_history.length, 2);
  assert.deepEqual([entry.type, entry.note, entry.invoice_id, entry.actor, old.result], ['sale', 'رنگ روشن دوست دارد', 'inv-1', 'a@b.c', 'قبلی']);
  assert.deepEqual(calls.queued, [5]);
  assert.equal(calls.saved, 1);
  assert.equal(JSON.stringify(c._db.invoices), before);
  assert.match(box.outerHTML, /is-saved[\s\S]*رنگ روشن/);
});

test('an empty note or a user without access saves nothing', () => {
  for (const options of [{ value: '  ' }, { canWrite: false }]) {
    const { c, calls } = setup(options);
    c.saveInvoiceSaleNote('inv-1');
    assert.equal(c._db.students[0].contact_history.length, 1);
    assert.equal(calls.saved, 0);
  }
});

test('a sale note is not a debt follow-up', () => {
  assert.match(read('app-extra.js'), /\.find\(row => row\?\.type !== 'sale'\)/);
});

test('a purchase without an invoice keeps the same note, tied to the purchase', () => {
  const { c, calls } = setup();
  assert.equal(c._addCustomerSaleNote(5, ' هدیه \n تولد ', { package_id: 9 }), true);
  const entry = c._db.students[0].contact_history[0];
  assert.deepEqual([entry.type, entry.note, entry.package_id, entry.invoice_id], ['sale', 'هدیه تولد', 9, undefined]);
  assert.deepEqual([calls.queued.length, calls.saved], [1, 1]);
  assert.equal(c._addCustomerSaleNote(5, '  '), false);
  assert.equal(c._addCustomerSaleNote(77, 'x'), false);
  assert.equal(calls.saved, 1);
  assert.match(c._purchaseSaleNoteFieldHtml(), /<details(?![^>]*open)[\s\S]*np-sale-note/);
  assert.equal(setup({ canWrite: false }).c._purchaseSaleNoteFieldHtml(), '');
});

test('the purchase form reads the note before closing and saves it only after the purchase rows', () => {
  const body = app.slice(app.indexOf('async function saveNewPurchase('), app.indexOf('closeModal();\n  const units'));
  const order = ["getElementById('np-sale-note')", 'window.api.packages.add(', '_addCustomerSaleNote('].map(x => body.indexOf(x));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2], String(order));
});
