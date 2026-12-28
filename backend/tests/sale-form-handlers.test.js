// فرم فروش: مبلغی که کاربر می‌نویسد، کالای تازه از بارکد، و برگشت از فاکتور
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = name => {
  const m = new RegExp(`^(?:async )?function ${name}\\(`, 'm').exec(app);
  assert.ok(m, name);
  return app.slice(m.index, app.indexOf('\n}\n', m.index) + 3);
};

test('a typed payment stops the automatic full payment', () => {
  let drawn = 0;
  const c = vm.createContext({ window: { _npAutoPayFull: true }, updateNewPurchaseSummary: () => { drawn++; } });
  vm.runInContext(fn('_onNewPurchasePaidInput'), c);
  c._onNewPurchasePaidInput();
  assert.deepEqual([c.window._npAutoPayFull, drawn], [false, 1]);
  assert.match(app, /id="np-current"[^\n]*oninput="_onNewPurchasePaidInput\(\)"/);
});

test('a product added from the scanner has the fields the sale is read from', () => {
  assert.match(fn('_npPickByBarcode'), /const row = _npRow\(found\.id\);/);
  assert.match(fn('_npRow'), /insertAdjacentHTML\('afterbegin', _npServiceRowHtml\(pt\)\)/);
  const row = fn('_npServiceRowHtml');
  for (const cls of ['np-svc-cb', 'np-svc-qty', 'np-svc-amount', 'np-svc-currency']) {
    assert.match(fn('collectNewPurchaseServices'), new RegExp(`\\.${cls}'`));
    assert.match(row, new RegExp(`class="[^"]*\\b${cls}"`), cls);
  }
  assert.match(row, /onNewPurchaseServiceToggle\(this\)/);
});

test('coming back from the invoice keeps the price and currency of each item', async () => {
  const cell = value => ({ value, dataset: {}, checked: false, classList: { toggle() {} } });
  const cells = { '.np-svc-cb': cell(''), '.np-svc-amount': cell('100'), '.np-svc-qty': cell('1'), '.np-svc-currency': cell('تومان'), '.pkg-check': cell('') };
  const row = { classList: { toggle() {} }, querySelector: s => cells[s] || null };
  const c = vm.createContext({
    window: {}, document: { getElementById: () => null, querySelector: s => (s.includes('data-type-id="11"') ? row : null) },
    openNewPurchase: async () => {}, updateNewPurchaseSummary() {}, enDigits: String, fmt: String, packageTypeDefaultPrice: () => 100,
  });
  vm.runInContext(['_npRow', 'setNewPurchaseServiceChecked', '_restoreNewPurchaseSnapshot'].map(fn).join('\n'), c);
  const back = async unit_price => { await c._restoreNewPurchaseSnapshot({ services: [{ type_id: 11, quantity: 3, unit_price, currency: 'USD' }] }); return Object.values(cells).slice(0, 4).map(x => x.value || x.checked); };
  assert.deepEqual(await back(250), [true, '250', '3', 'USD']);
  await back(0);
  assert.equal(cells['.np-svc-amount'].value, '', 'an empty price is not replaced by the catalog price');
});
