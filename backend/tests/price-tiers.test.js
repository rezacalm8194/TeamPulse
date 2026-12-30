const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), finance = read('app-finance.js');
function fn(text, name) {
  const match = text.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?\\n}', 'm'));
  assert.ok(match, name);
  return match[0];
}

function setup() {
  const meta = { price_tiers: [{ id: 'tier_bulk', name: 'عمده' }, { id: 'tier_vip', name: 'ویژه' }] };
  const students = [{ id: 1, default_price_tier: 'tier_bulk', customer_category: 'همکار' }, { id: 2, customer_category: 'همکار' }];
  const types = [{ id: 7, label: 'کالا', price: 1000, partner_price: 900, tier_prices: { tier_bulk: 750, tier_vip: 500 } },
    { id: 8, label: 'خدمت', price: 2000 }];
  const db = { meta, students, package_types: types, packages: [{ id: 4, total_amount: 750 }], invoices: [{ id: 'old', total_amount: 750 }] };
  const fields = { 'np-student-id': { value: '1' }, 'invoice-customer': { dataset: { selected: '1' } },
    'bpu-target': { value: 'tier_bulk' }, 'bpu-value': { value: '۱۰' }, 'bpu-mode': { value: 'percent' } };
  const c = vm.createContext({ _db: db, META: meta, allStudents: [], PKG_TYPES: types, _invoiceProfilesCache: { profiles: [] },
    document: { getElementById: id => fields[id], querySelectorAll: () => [] },
    _npPriceTierOverride: '', _invoicePriceTierOverride: '', _bulkPriceUnchecked: new Set(),
    _teamAccessSession: () => null, _tpSearchNormalize: String, _save() {}, openPriceTiers() {},
    _ensureCompleteBusinessParts: async () => {}, tpConfirm: async () => true,
    _studentBeforeEdit: () => ({}), _stampStudentEdit() {}, _queueStudentRow() {}, _enqueueDurableBusinessDelta() {},
    escapeHtml: s => String(s).replace(/</g, '&lt;'), fmt: String, fa: String, _invoiceInteger: Number,
    _packQty: () => 0, _packageTypesList: () => types, _curLabel: () => 'تومان', enDigits: String,
    _maybeShowInvoiceTierRefresh() {}, refreshInvoiceTotals() {}, updateNewPurchaseSummary() {},
    _syncToServer: async () => {}, closeModal() {}, showToast() {}, currentPage: '',
    window: { api: { packageTypes: { getAll: async () => types } } },
  });
  const names = ['_pkgTypePrice', 'customPriceTiers', 'priceTierOptions', 'customerPriceTierField', 'priceTierButtons',
    'savePriceTier', 'deletePriceTier', '_pkgTypeEffectivePrice', '_saleCustomerPriceTier', '_npActivePriceTier',
    '_syncNpPriceTierToggle', '_npApplyPriceTierToUi', 'setNewPurchasePriceTier', '_invoiceActivePriceTier',
    '_syncInvoicePriceTierToggle', 'setInvoicePriceTier', 'applyAutomaticInvoicePrices'];
  const tools = ['catalogTierPricesHtml', '_priceListUnitText', '_buildCustomerPriceListText',
    '_calcBulkNewPrice', '_bulkPriceMatchedItems', '_recordCatalogBulkUndo', 'applyBulkPriceUpdate'];
  vm.runInContext([...names.map(n => fn(app, n)), ...tools.map(n => fn(finance, n))].join('\n'), c);
  return { c, fields, db, types };
}

test('no extra controls until a tier exists, legacy partner pricing still works', () => {
  const { c, db, types } = setup();
  db.meta.price_tiers = [];
  assert.equal(c.customerPriceTierField({}), '');
  assert.equal(c.catalogTierPricesHtml(types[0]), '');
  assert.equal(c.priceTierButtons('retail', false), '');
  assert.equal(c._saleCustomerPriceTier(2), 'partner');
  assert.equal(c._pkgTypeEffectivePrice(types[0], 'partner'), 900);
  assert.equal(c._saleCustomerPriceTier(1), 'retail');
});

test('customer default, price fallback and manual override work in both forms', () => {
  const { c, types } = setup();
  assert.equal(c._npActivePriceTier(), 'tier_bulk');
  assert.equal(c._invoiceActivePriceTier(), 'tier_bulk');
  assert.equal(c._pkgTypeEffectivePrice(types[0], c._npActivePriceTier()), 750);
  assert.equal(c._pkgTypeEffectivePrice(types[1], c._invoiceActivePriceTier()), 2000);
  assert.equal(c._pkgTypePrice('۱٬۲۰۰'), 1200);
  const input = { value: '750', dataset: { autoPrice: '750' } };
  const row = { dataset: {}, querySelector: key => key.includes('type_id') ? { dataset: { selected: '7' } } : input };
  c.document.querySelectorAll = key => key.includes('fieldset') ? [row] : [];
  c.setInvoicePriceTier('tier_vip');
  assert.equal(input.value, '500');
  input.value = '650';
  c.setInvoicePriceTier('retail');
  assert.equal(input.value, '650');
  c.setNewPurchasePriceTier('tier_vip');
  assert.equal(c._npActivePriceTier(), 'tier_vip');
});

test('renaming preserves links and deleting resets only the affected tier', async () => {
  const { c, fields, db, types } = setup();
  fields.tier_bulk = { value: 'پخش' };
  c.savePriceTier('tier_bulk');
  assert.match(c.customerPriceTierField(db.students[0]), /پخش/);
  const history = JSON.stringify([db.packages, db.invoices]);
  await c.deletePriceTier('tier_bulk');
  assert.equal(c._saleCustomerPriceTier(1), 'retail');
  assert.equal(types[0].tier_prices.tier_bulk, undefined);
  assert.equal(types[0].tier_prices.tier_vip, 500);
  assert.equal(JSON.stringify([db.packages, db.invoices]), history);
});

test('shared list and bulk change use the chosen tier, including missing prices', async () => {
  const { c, types } = setup();
  const text = c._buildCustomerPriceListText(types, { tier: 'tier_bulk', currency: 'تومان' });
  assert.match(text, /کالا: 750 تومان/);
  assert.match(text, /خدمت: 2000 تومان/);
  let request;
  c.window.api.packageTypes.addMany = async data => { request = data; return { updated: 2 }; };
  await c.applyBulkPriceUpdate();
  assert.deepEqual(JSON.parse(JSON.stringify(request.items)), [
    { label: 'کالا', tier_prices: { tier_bulk: 825 } }, { label: 'خدمت', tier_prices: { tier_bulk: 2200 } },
  ]);
  assert.equal(c.window._tpCatalogPriceUndo.snapshot[0].tier_prices.tier_bulk, 750);
});
