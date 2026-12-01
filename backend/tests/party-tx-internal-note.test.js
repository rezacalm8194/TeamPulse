const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');

function extract(name) {
  const m = new RegExp(`^(async )?function ${name}\\(`, 'm').exec(src);
  assert.ok(m, name);
  const end = src.indexOf('\n}\n', m.index) + 2;
  return src.slice(m.index, end);
}
function extractConst(name) {
  const start = src.indexOf(`const ${name} =`);
  assert.ok(start >= 0, name);
  const end = src.indexOf(';\n', start) + 1;
  return src.slice(start, end).replace(/^const /, 'var ');
}

const store = {};
const ctx = {
  escapeHtml: s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  fmt: n => String(n),
  fa: n => String(n),
  DateService: { disp: d => d },
  parseJalali: s => { const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(String(s || '')); return m ? [+m[1], +m[2], +m[3]] : null; },
  formatJalali: (y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`,
  addJalaliMonths: (y, m, d, n) => { const t = m - 1 + n; return [y + Math.floor(t / 12), (t % 12) + 1, d]; },
  todayJalali: () => [1405, 9, 10],
  jalaliKey: d => Number(String(d || '').replace(/\D/g, '')) || 0,
  localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
  window: {},
  Set, Object, Array, Number, String, JSON, console,
};
vm.createContext(ctx);
vm.runInContext([
  extractConst('_PARTY_TX_GENERIC_PAY_LABELS'),
  extractConst('_PARTY_TX_COLS'), extractConst('_PARTY_TX_TEMPLATES'), extractConst('_PARTY_TX_COLS_LS'),
  ...['_partyTxSortKey', '_partyTxPaymentLabel', '_partyTxPublicDesc', '_buildPartyTxItems', '_partyTxPeriodRange',
    '_refreshPartyTxView', '_partyTxColsAllowed', '_partyTxSavedCols', '_partyTxColsFor', '_partyTxVisibleCols',
    '_partyTxHasInternal', '_partyTxBalanceText', '_partyTxStatusTitle', '_partyTxPayWord', '_partyTxKindLabel', '_partyTxCellText',
    '_partyTxCellClass', '_partyTxHeadHtml', '_partyTxBalanceRowHtml', '_partyTxRowsHtml', '_partyTxPlainText'].map(extract),
].join('\n'), ctx);

const member = { name: 'رضا', lname: 'حسن' };
const payload = {
  sales: [
    { id: 1, start_date: '1405/08/01', type_label: 'کوچینگ', total_amount: 10000000, quantity: 2, unit_price: 5000000, repeat_months: 1, member },
    { id: 3, start_date: '1405/09/07', type_label: 'سرور سایت', note: 'هزینه‌ی تمدید ۱۵ تومن', public_note: 'تمدید ۶ ماهه', total_amount: 24000000, member },
  ],
  payments: [{ id: 2, date_jalali: '1405/09/06', pkg_label: 'مانده فعلی', method: 'کارت', amount: 78000000, note: 'یادداشت محرمانه', member }],
};
function makeView(template, extra = {}) {
  const view = { ...payload, isGroup: true, period: 'all', allItems: ctx._buildPartyTxItems(payload), template, balance: -44000000, ...extra };
  view.cols = ctx._partyTxColsFor(view, template);
  ctx._refreshPartyTxView(view);
  return view;
}

test('customer template: default columns, oldest first, no internal note', () => {
  const view = makeView('customer');
  assert.deepEqual([...view.cols], ['date', 'member', 'kind', 'item', 'amount']);
  assert.equal(view.items[0].id, 1);
  const html = ctx._partyTxRowsHtml(view, { forCustomer: true });
  assert.doesNotMatch(html, /تمدید ۱۵ تومن|یادداشت محرمانه|مانده فعلی/);
  assert.match(html, /سرور سایت — تمدید ۶ ماهه/);
  // همه‌ی ردیف‌ها مال یک عضو است → ستون عضو پنهان
  assert.doesNotMatch(ctx._partyTxHeadHtml(view), /عضو/);
});

test('internal template shows notes only in owner view unless explicitly allowed', () => {
  const view = makeView('internal');
  assert.ok(view.cols.includes('internal'));
  assert.match(ctx._partyTxRowsHtml(view), /هزینه‌ی تمدید/);
  assert.doesNotMatch(ctx._partyTxRowsHtml(view, { forCustomer: true }), /هزینه‌ی تمدید/);
  assert.match(ctx._partyTxRowsHtml(view, { forCustomer: true, allowInternal: true }), /هزینه‌ی تمدید/);
});

test('internal column is never allowed outside the internal template', () => {
  const view = makeView('customer');
  store.tp_tx_cols_v1 = JSON.stringify({ customer: ['date', 'internal', 'amount'] });
  assert.deepEqual([...ctx._partyTxColsFor(view, 'customer')], ['date', 'amount']);
  delete store.tp_tx_cols_v1;
});

test('running balance uses labels instead of minus sign', () => {
  const view = makeView('internal');
  const html = ctx._partyTxRowsHtml(view);
  assert.match(html, /68000000 بستانکار/);
  assert.match(html, /44000000 بستانکار/);
  assert.doesNotMatch(html, />-\d/);
});

test('custom period adds opening and closing balance rows', () => {
  const view = makeView('internal', { period: 'custom', periodFrom: '1405/09/01', periodTo: '1405/09/30' });
  assert.equal(view.items.length, 2);
  assert.equal(view.openingBalance, 10000000);
  assert.equal(view.closingBalance, -44000000);
  const html = ctx._partyTxRowsHtml(view);
  assert.match(html, /مانده از قبل/);
  assert.match(html, /10000000 بدهکار/);
  assert.match(html, /مانده پایان دوره/);
});

test('service period and quantity columns', () => {
  const view = makeView('customer');
  const it = view.items[0];
  assert.equal(ctx._partyTxCellText(view, it, 'period', ['period']), '1405/08/01 تا 1405/09/01');
  assert.equal(ctx._partyTxCellText(view, it, 'qty', ['qty']), '2 × 5000000');
});

test('payment shows method in item when method column is hidden', () => {
  const view = makeView('customer');
  const pay = view.items.find(x => x.kind === 'payment');
  assert.equal(ctx._partyTxCellText(view, pay, 'item', view.cols), 'پرداخت وجه · کارت');
  assert.equal(ctx._partyTxCellText(view, pay, 'item', [...view.cols, 'method']), 'پرداخت وجه');
});

// صورتحسابی که به مشتری می‌رود از دید مشتری است («پرداخت»)؛ فقط قالب داخلی «دریافت» می‌گوید.
test('customer-facing statement says پرداخت, internal template says دریافت', () => {
  const view = makeView('customer');
  const pay = view.items.find(x => x.kind === 'payment');
  assert.equal(ctx._partyTxKindLabel(view, pay), 'پرداخت');
  const txt = ctx._partyTxPlainText(view);
  assert.match(txt, /صورتحساب خرید و پرداخت/);
  assert.doesNotMatch(txt, /دریافت/);
  const internal = makeView('internal');
  assert.equal(ctx._partyTxKindLabel(internal, internal.items.find(x => x.kind === 'payment')), 'دریافت');
});

test('plain text copy follows selected columns and hides notes', () => {
  const view = makeView('customer');
  const txt = ctx._partyTxPlainText(view);
  assert.doesNotMatch(txt, /یادداشت محرمانه|تمدید ۱۵ تومن/);
  assert.match(txt, /بستانکار/);
});

test('print/download/copy/share warn on the internal template; auto-print script is valid', () => {
  assert.match(extract('downloadPartyTransactions'), /_partyTxConfirmInternalOut/);
  assert.match(extract('copyPartyTransactions'), /_partyTxConfirmInternalOut/);
  const doc = extract('_partyTxDocumentHtml');
  assert.match(doc, /forCustomer: true, allowInternal: internal/);
  assert.match(doc, /300\);\};<\//);
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(app, /_partyTxConfirmInternalOut\(view\)/);
});
