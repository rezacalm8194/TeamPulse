const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const financeSource = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8').replace(/\r\n/g, '\n');
const cssSource = fs.readFileSync(path.join(root, 'app.css'), 'utf8').replace(/\r\n/g, '\n');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `missing ${name}`);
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

test('_invoiceLineDiscountAmount converts percentage mode to exact integer amount and keeps amount mode unchanged', () => {
  const sb = {
    enDigits: s => String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),
    _invoiceInteger: s => Number(String(s).replace(/[^\d-]/g, '') || 0),
  };
  vm.createContext(sb);
  vm.runInContext(extractFunction(appSource, '_invoiceLineDiscountAmount'), sb);

  const makeItem = (raw, mode) => ({
    querySelector(sel) {
      if (sel === '[data-invoice-line="discount"]') return { value: raw };
      if (sel === '[data-discount-mode]') return { dataset: { discountMode: mode } };
      return null;
    },
  });

  sb.itemAmt = makeItem('250000', 'amount');
  assert.equal(vm.runInContext('_invoiceLineDiscountAmount(itemAmt, 2000000)', sb), 250000);

  sb.itemPct = makeItem('۱۰', 'percent');
  assert.equal(vm.runInContext('_invoiceLineDiscountAmount(itemPct, 2000000)', sb), 200000);

  sb.itemPctDec = makeItem('۱۲٫۵', 'percent');
  assert.equal(vm.runInContext('_invoiceLineDiscountAmount(itemPctDec, 1000000)', sb), 125000);

  sb.itemPctBad = makeItem('120', 'percent');
  assert.ok(Number.isNaN(vm.runInContext('_invoiceLineDiscountAmount(itemPctBad, 1000000)', sb)));
});

test('_lastCustomerSaleInvoice picks latest non-void sale invoice for customer and excludes current draft', () => {
  const sb = {
    _invoiceEditingId: 'inv-current',
    _db: {
      invoices: [
        { id: 'inv-1', type: 'sale', status: 'final', student_id: 5, created_at: '2026-01-01', lines: [{ type_id: 1 }] },
        { id: 'inv-2', type: 'sale', status: 'final', student_id: 5, created_at: '2026-02-01', lines: [{ type_id: 2 }, { type_id: 3 }] },
        { id: 'inv-3', type: 'sale', status: 'void', student_id: 5, created_at: '2026-03-01', lines: [{ type_id: 4 }] },
        { id: 'inv-current', type: 'sale', status: 'draft', student_id: 5, created_at: '2026-04-01', lines: [{ type_id: 5 }] },
        { id: 'inv-other', type: 'sale', status: 'final', student_id: 9, created_at: '2026-05-01', lines: [{ type_id: 6 }] },
      ],
    },
  };
  vm.createContext(sb);
  vm.runInContext(extractFunction(appSource, '_lastCustomerSaleInvoice'), sb);

  const picked = vm.runInContext('_lastCustomerSaleInvoice(5)', sb);
  assert.equal(picked.id, 'inv-2');
  assert.equal(vm.runInContext('_lastCustomerSaleInvoice(99)', sb), null);
});

test('_receiptMethodChipsHtml defaults to کارت‌به‌کارت and selectReceiptMethodChip switches method and account', () => {
  const chips = [
    { dataset: { method: 'کارت‌به‌کارت' }, classList: { state: new Set(['is-active']), toggle(c, on) { on ? this.state.add(c) : this.state.delete(c); } } },
    { dataset: { method: 'نقدی' }, classList: { state: new Set(), toggle(c, on) { on ? this.state.add(c) : this.state.delete(c); } } },
    { dataset: { method: 'cheque' }, classList: { state: new Set(), toggle(c, on) { on ? this.state.add(c) : this.state.delete(c); } } },
    { dataset: { method: 'other' }, classList: { state: new Set(), toggle(c, on) { on ? this.state.add(c) : this.state.delete(c); } } },
  ];
  const modeSel = { value: 'other' };
  const methodInput = { value: 'کارت‌به‌کارت', hidden: true, focused: false, focus() { this.focused = true; } };
  const chequeFields = { hidden: true };
  let synced = 0;

  const sb = {
    _RECEIPT_METHOD_PRESETS: ['کارت‌به‌کارت', 'کارت‌خوان', 'نقدی'],
    document: {
      getElementById(id) {
        if (id === 'gp-method-chips') return { querySelectorAll: () => chips };
        if (id === 'gp-cheque-mode') return modeSel;
        if (id === 'gp-method') return methodInput;
        if (id === 'gp-cheque-fields') return chequeFields;
        return null;
      },
    },
    toggleChequeFields() { chequeFields.hidden = modeSel.value !== 'cheque'; },
    _syncReceiptAccountSelection() { synced++; },
  };
  vm.createContext(sb);
  vm.runInContext(extractFunction(appSource, '_receiptMethodChipsHtml') + '\n' + extractFunction(appSource, 'selectReceiptMethodChip'), sb);

  const html = vm.runInContext("_receiptMethodChipsHtml('gp', { chequeOnly: false, includeCheque: true })", sb);
  assert.match(html, /data-method="کارت‌به‌کارت"/);
  assert.match(html, /class="tp-method-chip is-active" data-method="کارت‌به‌کارت"/);

  vm.runInContext("selectReceiptMethodChip('gp', 'نقدی')", sb);
  assert.equal(methodInput.value, 'نقدی');
  assert.equal(methodInput.hidden, true);
  assert.equal(modeSel.value, 'other');

  vm.runInContext("selectReceiptMethodChip('gp', 'other')", sb);
  assert.equal(methodInput.hidden, false);
  assert.equal(methodInput.value, '');
  assert.equal(methodInput.focused, true);

  vm.runInContext("selectReceiptMethodChip('gp', 'cheque')", sb);
  assert.equal(modeSel.value, 'cheque');
  assert.equal(chequeFields.hidden, false);
  assert.equal(methodInput.hidden, true);
  assert.ok(synced >= 3);
});

test('_updateReceiptAmountPreview shows Persian words and live remaining / settled / overpayment balance', () => {
  const wordsEl = { hidden: true, textContent: '' };
  const afterEl = { hidden: true, textContent: '', className: '' };
  const amountEl = { value: '20,000,000' };
  const sb = {
    document: {
      getElementById(id) {
        if (id === 'gp-amount') return amountEl;
        if (id === 'gp-amount-words') return wordsEl;
        if (id === 'gp-after-balance') return afterEl;
        if (id === 'gp-currency') return { value: 'تومان' };
        if (id === 'gp-student') return { value: '7' };
        return null;
      },
    },
    _receiptAmountNumber: v => Number(String(v).replace(/,/g, '')),
    _mainCurrency: () => 'تومان',
    _formatMoneyWordsText: (a, c) => `${a} ${c}`,
    _resolveStudentFinanceSummary: () => ({ id: 7, balance: 50000000 }),
    fmt: n => Number(n).toLocaleString('en'),
    _syncReceiptAccountWarn: () => {},
  };
  vm.createContext(sb);
  vm.runInContext(extractFunction(appSource, '_updateReceiptAmountPreview'), sb);

  vm.runInContext("_updateReceiptAmountPreview('gp')", sb);
  assert.equal(wordsEl.hidden, false);
  assert.equal(afterEl.hidden, false);
  assert.match(afterEl.textContent, /30,000,000/);

  amountEl.value = '50,000,000';
  vm.runInContext("_updateReceiptAmountPreview('gp')", sb);
  assert.match(afterEl.className, /is-settled/);
  assert.match(afterEl.textContent, /تسویه کامل/);

  amountEl.value = '60,000,000';
  vm.runInContext("_updateReceiptAmountPreview('gp')", sb);
  assert.match(afterEl.className, /is-over/);
  assert.match(afterEl.textContent, /بستانکار/);
});

test('invoice and receipt compact layout hooks and logical CSS are wired cleanly', () => {
  assert.match(appSource, /class="invoice-ai-bar"/);
  assert.match(appSource, /class="invoice-lookup-row"/);
  assert.match(appSource, /setInvoiceInitialShare\(1\)/);
  assert.match(appSource, /copyLastCustomerInvoice\(\)/);
  assert.match(financeSource, /class="form-group full np-student-picker" id="gp-student-picker"/);
  assert.match(financeSource, /class="tp-amount-currency"/);
  assert.match(financeSource, /fillReceiptFullBalance\('gp'\)/);
  assert.match(financeSource, /openBankSms\(\)/);
  assert.match(cssSource, /\.invoice-ai-bar/);
  assert.match(cssSource, /\.tp-method-chips/);
});
