'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');
const { transactInvoice } = require('../utils/invoices');
const { loadWorkspaceDocument, writeWorkspaceDocument } = require('../utils/documentStore');

const root = path.resolve(__dirname, '..', '..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const financeSource = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8').replace(/\r\n/g, '\n');
const allocSource = fs.readFileSync(path.join(root, 'app-allocations.js'), 'utf8').replace(/\r\n/g, '\n');

function extractFn(source, name) {
  const re = new RegExp(`^(?:async )?function ${name}\\(`, 'm');
  const m = re.exec(source);
  assert.ok(m, `missing ${name}`);
  const start = m.index;
  let p = source.indexOf('(', start);
  let pDepth = 0;
  for (; p < source.length; p++) {
    if (source[p] === '(') pDepth++;
    else if (source[p] === ')') {
      pDepth--;
      if (pDepth === 0) break;
    }
  }
  let i = source.indexOf('{', p);
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed ${name}`);
}

const workspace = 'owner';
const baseData = () => ({
  meta: { modules: { invoices: true }, mainCurrency: 'تومان' },
  students: [{ id: 1, name: 'رضا', lname: 'صفری' }],
  package_types: [
    { id: 1, label: 'کالای اول', unit: 'count' },
    { id: 2, label: 'کالای دوم', unit: 'count' },
  ],
  packages: [],
  payments: [],
  reminders: [],
  financial_accounts: [{ id: 1, name: 'ملت', currency: 'تومان' }],
});

function fixture(t) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  writeWorkspaceDocument(db, workspace, baseData());
  return {
    db,
    read: () => loadWorkspaceDocument(db, workspace).data,
    act: (action, input) => transactInvoice(db, workspace, 'owner', action, input),
  };
}

test('pending Sayadi cheque on multi-line invoice creates ONE allocated cheque with amount=0, leaves invoice reminder open, and adds cheque_due reminder', t => {
  const { act, read } = fixture(t);
  const { invoice } = act('final', {
    id: 'inv-cheque-multi-01',
    student_id: 1,
    currency: 'تومان',
    date_jalali: '1405/09/20',
    due_date_jalali: '1405/10/20',
    lines: [
      { type_id: 1, quantity: 1, unit_price: 1000000 },
      { type_id: 2, quantity: 2, unit_price: 500000 },
    ],
    discount: 0,
    initial_payment: 2000000,
    payment_method: 'چک',
    account_id: '',
    cheque: {
      sayad_id: '۱۲۳۴-۵۶۷۸-۹۰۱۲-۳۴۵۶',
      due: '1405/10/20',
      bank: 'ملت',
      serial: 'A-123',
      status: 0,
      sayad: 2,
      remind_days: 3,
    },
  });

  const data = read();
  assert.equal(invoice.total_amount, 2000000);
  assert.equal(invoice.package_ids.length, 2);

  // Exactly ONE cheque payment row allocated to the invoice
  assert.equal(data.payments.length, 1);
  const pay = data.payments[0];
  assert.equal(pay.method, 'چک');
  assert.equal(pay.amount, 0);
  assert.equal(pay.package_id, null);
  assert.deepEqual(pay.allocations, [{ invoice_id: invoice.id, amount: 2000000 }]);
  assert.equal(pay.account_id, null);
  assert.equal(pay.date_jalali, '1405/09/20');
  assert.equal(pay.cheque.sayad_id, '1234567890123456');
  assert.equal(pay.cheque.amount, 2000000);
  assert.equal(pay.cheque.due, '1405/10/20');
  assert.equal(pay.cheque.recorded, '1405/09/20');
  assert.equal(pay.cheque.status, 0);
  assert.equal(pay.cheque.sayad, 2);
  assert.equal(pay.cheque.bank, 'ملت');
  assert.equal(pay.cheque.cleared, '');
  assert.equal(pay.cheque.remind_days, 3);

  // Invoice payment reminder MUST remain open (done: false) because cheque is pending
  const invRem = data.reminders.find(r => r.id === invoice.reminder_id);
  assert.ok(invRem);
  assert.equal(invRem.done, false);

  // Cheque due reminder created 3 days before 1405/10/20 -> 1405/10/17, without invoice_id so syncChequeReminder can close it later
  const chequeRem = data.reminders.find(r => r.source === 'cheque_due');
  assert.ok(chequeRem);
  assert.equal(chequeRem.cheque_collection, 'payments');
  assert.equal(chequeRem.cheque_record_id, pay.id);
  assert.equal(chequeRem.invoice_id, undefined);
  assert.equal(chequeRem.due_date_jalali, '1405/10/17');
  assert.equal(chequeRem.amount, 2000000);
  assert.equal(chequeRem.done, false);

  // Verify frontend _invoiceCoverage and reminderBalances recognize the pending cheque accurately
  const sb = {
    _mainCurrency: () => 'تومان',
    _moneyCurrency: c => c || 'تومان',
    jalaliKey: s => Number(String(s || '').replaceAll('/', '') || 0),
    _db: data,
  };
  vm.createContext(sb);
  vm.runInContext(allocSource, sb);
  vm.runInContext(extractFn(appSource, '_settledInvoiceShare') + '\n' + extractFn(appSource, '_invoiceCoverage'), sb);
  vm.runInContext(extractFn(financeSource, 'reminderBalances'), sb);

  const cov = JSON.parse(JSON.stringify(sb._invoiceCoverage(invoice, data.payments)));
  assert.deepEqual(cov, { settled: 0, pending: 2000000, returned: 0, uncovered: 0, excess: 0 });

  const remMap = sb.reminderBalances(data.reminders, data.packages, data.payments);
  const invBal = JSON.parse(JSON.stringify(remMap.get(String(invRem.id))));
  assert.equal(invBal.remaining, 2000000);
  assert.equal(invBal.pending, 2000000);

  // Voiding the invoice detaches the cheque allocation cleanly and preserves the cheque as customer credit
  const preview = act('preview', { id: invoice.id });
  assert.equal(preview.receipts.length, 1);
  assert.equal(preview.receipts[0].detached_amount, 2000000);
  act('void', { id: invoice.id, reason: 'اصلاح فاکتور', receipt_revision: preview.receipt_revision });
  const afterVoid = read();
  assert.deepEqual(afterVoid.payments[0].allocations, []);
  assert.equal(afterVoid.payments[0].cheque.sayad_id, '1234567890123456');
});

test('cleared Sayadi cheque on single-line invoice links to package_id, records cash amount, and marks full invoice reminder done', t => {
  const { act, read } = fixture(t);
  const { invoice } = act('final', {
    id: 'inv-cheque-cleared-01',
    student_id: 1,
    currency: 'تومان',
    date_jalali: '1405/09/20',
    due_date_jalali: '1405/09/25',
    lines: [{ type_id: 1, quantity: 1, unit_price: 750000 }],
    discount: 0,
    initial_payment: 750000,
    payment_method: 'چک',
    account_id: 1,
    cheque: {
      sayad_id: '9999888877776666',
      due: '1405/09/20',
      status: 1,
      sayad: 3,
      cleared: '1405/09/20',
      remind_days: 1,
    },
  });

  const data = read();
  assert.equal(data.payments.length, 1);
  const pay = data.payments[0];
  assert.equal(pay.package_id, invoice.package_ids[0]);
  assert.equal(pay.allocations, undefined);
  assert.equal(pay.amount, 750000);
  assert.equal(pay.account_id, 1);
  assert.equal(pay.date_jalali, '1405/09/20');
  assert.equal(pay.cheque.status, 1);
  assert.equal(pay.cheque.cleared, '1405/09/20');
  assert.equal(data.reminders.find(r => r.id === invoice.reminder_id).done, true);
  assert.equal(data.reminders.some(r => r.source === 'cheque_due'), false);
});

test('cheque validation rejects missing/invalid Sayadi ID, duplicate Sayadi ID, bad due date, or missing cleared date', t => {
  const { act } = fixture(t);
  const baseReq = {
    id: 'inv-cheque-val-01',
    student_id: 1,
    currency: 'تومان',
    date_jalali: '1405/09/20',
    due_date_jalali: '',
    lines: [{ type_id: 1, quantity: 1, unit_price: 500000 }],
    discount: 0,
    initial_payment: 500000,
    payment_method: 'چک',
    account_id: '',
  };

  assert.throws(() => act('final', { ...baseReq, cheque: null }), /invalid_invoice_cheque/);
  assert.throws(() => act('final', { ...baseReq, cheque: { sayad_id: '1234', due: '1405/10/10' } }), /invalid_invoice_cheque_sayad/);
  assert.throws(() => act('final', { ...baseReq, cheque: { sayad_id: '1111222233334444', due: '' } }), /invalid_invoice_cheque_due/);
  assert.throws(() => act('final', { ...baseReq, cheque: { sayad_id: '1111222233334444', due: '1405/10/10', status: 1, cleared: '' } }), /invalid_invoice_cheque_cleared/);

  act('final', { ...baseReq, cheque: { sayad_id: '1111222233334444', due: '1405/10/10', status: 0 } });
  assert.throws(
    () => act('final', { ...baseReq, id: 'inv-cheque-val-02', cheque: { sayad_id: '1111222233334444', due: '1405/10/12', status: 0 } }),
    /duplicate_invoice_cheque_sayad/
  );
});

test('backend accepts new chip payment methods (کارت‌به‌کارت and کارت‌خوان) alongside legacy methods', t => {
  const { act, read } = fixture(t);
  for (const [idx, method] of ['کارت‌به‌کارت', 'کارت‌خوان'].entries()) {
    const { invoice } = act('final', {
      id: 'inv-method-chip-0' + (idx + 1),
      student_id: 1,
      currency: 'تومان',
      date_jalali: '1405/09/20',
      due_date_jalali: '',
      lines: [{ type_id: 1, quantity: 1, unit_price: 200000 }],
      discount: 0,
      initial_payment: 200000,
      payment_method: method,
      account_id: 1,
    });
    const pay = read().payments.find(p => p.invoice_id === invoice.id);
    assert.equal(pay.method, method);
    assert.equal(pay.amount, 200000);
  }
});

test('frontend invoice form renders one-click method chips matching receipt form, toggles cheque panel, and suppresses unlinked-account warning for pending cheques', async () => {
  assert.match(appSource, /_invoiceMethodChipsHtml\(initialMethod\)/);
  assert.match(appSource, /\{ id: 'چک', name: t\('چک صیادی', 'Sayadi cheque'\) \}/);
  assert.match(appSource, /chequeFieldsHtml\('invoice',/);

  // Test _invoiceMethodChipsHtml & selectInvoiceMethodChip
  const chipBtns = ['کارت‌به‌کارت', 'کارت‌خوان', 'نقدی', 'چک', 'سایر'].map(id => ({
    dataset: { method: id },
    attrs: {},
    classList: {
      set: new Set(id === 'کارت‌به‌کارت' ? ['is-active'] : []),
      toggle(cls, on) { on ? this.set.add(cls) : this.set.delete(cls); },
    },
    setAttribute(k, v) { this.attrs[k] = v; },
  }));
  let dispatched = 0;
  const hiddenSel = {
    value: 'کارت‌به‌کارت',
    dispatchEvent() { dispatched++; },
  };
  const chipSb = {
    _invoiceText: (fa) => fa,
    _invoiceOptions: (items, selected, label) => items.map(i => `<option value="${i.id}"${i.id === selected ? ' selected' : ''}>${label(i)}</option>`).join(''),
    Event: class { constructor(type) { this.type = type; } },
    document: {
      getElementById(id) {
        if (id === 'invoice-method-chips') return { querySelectorAll: () => chipBtns };
        if (id === 'invoice-method') return hiddenSel;
        return null;
      },
    },
  };
  vm.createContext(chipSb);
  vm.runInContext(extractFn(appSource, '_invoiceMethodChipsHtml') + '\n' + extractFn(appSource, 'selectInvoiceMethodChip'), chipSb);
  const chipsHtml = chipSb._invoiceMethodChipsHtml('انتقال');
  assert.match(chipsHtml, /id="invoice-method-chips"/);
  assert.match(chipsHtml, /class="tp-method-chip is-active"[^>]*data-method="کارت‌به‌کارت"/);
  assert.match(chipsHtml, /data-method="چک"[^>]*>چک صیادی</);
  chipSb.selectInvoiceMethodChip('چک');
  assert.equal(hiddenSel.value, 'چک');
  assert.equal(dispatched, 1);
  assert.equal(chipBtns.find(b => b.dataset.method === 'چک').classList.set.has('is-active'), true);
  assert.equal(chipBtns.find(b => b.dataset.method === 'کارت‌به‌کارت').classList.set.has('is-active'), false);

  // Test _bindInvoiceAccountDefaults behavior when switching to cheque
  const listeners = {};
  const makeEl = (id, init = {}) => ({
    id,
    value: '',
    hidden: false,
    dataset: {},
    classList: {
      set: new Set(),
      toggle(cls, on) { on ? this.set.add(cls) : this.set.delete(cls); },
      remove(cls) { this.set.delete(cls); },
    },
    addEventListener(ev, fn) { (listeners[id + ':' + ev] ||= []).push(fn); },
    ...init,
  });

  const els = {
    'invoice-account': makeEl('invoice-account', { value: '1' }),
    'invoice-method': makeEl('invoice-method', { value: 'نقدی' }),
    'invoice-currency': makeEl('invoice-currency', { value: 'تومان' }),
    'invoice-initial': makeEl('invoice-initial', { value: '500000' }),
    'invoice-account-warn': makeEl('invoice-account-warn', { hidden: true }),
    'invoice-initial-words': makeEl('invoice-initial-words', { hidden: true }),
    'invoice-method-group': makeEl('invoice-method-group'),
    'invoice-account-group': makeEl('invoice-account-group'),
    'invoice-customer': makeEl('invoice-customer'),
    'invoice-cheque-fields': makeEl('invoice-cheque-fields', { hidden: true }),
    'invoice-cheque-status': makeEl('invoice-cheque-status', { value: '0' }),
  };

  let lastWarnOpts = null;
  let writtenChequeDue = '';
  let creditScheduled = 0;
  const sb = {
    _db: { financial_accounts: [{ id: 1, currency: 'تومان' }] },
    document: { getElementById: id => els[id] || null },
    _invoiceInteger: v => Number(String(v).replace(/,/g, '')),
    _mainCurrency: () => 'تومان',
    _syncAccountUnlinkedWarn: (_a, _w, opts) => { lastWarnOpts = opts; },
    _formatMoneyWordsText: () => 'پانصد هزار تومان',
    _pickDefaultFinancialAccountId: () => '1',
    readCalendarDateField: id => id === 'invoice-due' ? '1405/10/25' : writtenChequeDue,
    writeCalendarDateField: (id, v) => { if (id === 'invoice-cheque-due') writtenChequeDue = v; },
    _scheduleInvoiceCreditCalc: () => { creditScheduled++; },
    refreshInvoiceTotals: () => {},
    _renderInvoiceCustomerMeta: () => {},
  };
  vm.createContext(sb);
  vm.runInContext(extractFn(appSource, '_bindInvoiceAccountDefaults'), sb);
  sb._bindInvoiceAccountDefaults(false);

  assert.equal(els['invoice-cheque-fields'].hidden, true);
  assert.equal(lastWarnOpts.amount, 500000);

  // Switch method to چک (pending status = 0)
  els['invoice-method'].value = 'چک';
  listeners['invoice-method:change'].forEach(fn => fn());

  assert.equal(els['invoice-cheque-fields'].hidden, false);
  assert.equal(writtenChequeDue, '1405/10/25');
  assert.equal(els['invoice-account'].value, '');
  assert.equal(lastWarnOpts.amount, 0);
  assert.equal(els['invoice-account-group'].classList.set.has('is-dimmed'), true);
  assert.ok(creditScheduled >= 1);

  // Switch cheque status to 1 (cleared) -> account auto-picks and warning activates
  els['invoice-cheque-status'].value = '1';
  listeners['invoice-cheque-status:change'].forEach(fn => fn());
  assert.equal(els['invoice-account'].value, '1');
  assert.equal(lastWarnOpts.amount, 500000);
  assert.equal(els['invoice-account-group'].classList.set.has('is-dimmed'), false);
});
