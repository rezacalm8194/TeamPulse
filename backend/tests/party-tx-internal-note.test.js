const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');

function extract(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  let i = src.indexOf(') {', start) + 2, depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
}
const labelsLine = src.match(/const _PARTY_TX_GENERIC_PAY_LABELS = [^\n]+/)[0];
const ctx = {
  escapeHtml: s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  fmt: n => String(n),
  DateService: { disp: d => d },
  Set,
  jalaliKey: d => Number(String(d).replace(/\D/g, '')) || 0,
};
vm.createContext(ctx);
vm.runInContext([
  labelsLine.replace('const ', 'var '),
  extract('_partyTxSortKey'), extract('_partyTxPaymentLabel'), extract('_partyTxPublicDesc'),
  extract('_buildPartyTxItems'), extract('_partyTxRowsHtml'),
].join('\n'), ctx);

const payload = {
  sales: [{ id: 1, start_date: '1405/09/07', type_label: 'سرور سایت', note: 'هزینه‌ی تمدید ۱۵ تومن', public_note: 'تمدید ۶ ماهه', total_amount: 24000000, member: { name: 'رضا', lname: 'حسن' } }],
  payments: [{ id: 2, date_jalali: '1405/09/06', pkg_label: 'مانده فعلی', method: 'کارت', amount: 78000000, note: 'یادداشت محرمانه', member: { name: 'رضا', lname: 'حسن' } }],
};

test('customer output never contains internal notes', () => {
  const items = ctx._buildPartyTxItems(payload);
  const html = ctx._partyTxRowsHtml({ items, isGroup: true }, { forCustomer: true });
  assert.doesNotMatch(html, /تمدید ۱۵ تومن/);
  assert.doesNotMatch(html, /یادداشت محرمانه/);
  assert.match(html, /سرور سایت — تمدید ۶ ماهه/);
});

test('generic payment label «مانده فعلی» is dropped', () => {
  const items = ctx._buildPartyTxItems(payload);
  const pay = items.find(x => x.kind === 'payment');
  assert.equal(pay.title, 'کارت');
});

test('owner modal shows internal note marked as internal', () => {
  const items = ctx._buildPartyTxItems(payload);
  const html = ctx._partyTxRowsHtml({ items, isGroup: true });
  assert.match(html, /tx-internal-note[^>]*>🔒 هزینه‌ی تمدید/);
});

test('print/plain-text paths request the customer view', () => {
  assert.match(src, /_partyTxRowsHtml\(view, \{ forCustomer: true \}\)/);
  const plain = extract('_partyTxPlainText');
  assert.doesNotMatch(plain, /it\.note/);
});
