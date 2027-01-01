'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  catalogFromImage,
  catalogAdvisor,
  parseCatalogImageReply,
  readCatalogAdvisorRequest,
  parseCatalogAdvisorReply,
} = require('../utils/aiCatalogTools');

const root = path.resolve(__dirname, '../..');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const aiJs = fs.readFileSync(path.join(root, 'app-ai.js'), 'utf8');
const financeJs = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
const suppliersJs = fs.readFileSync(path.join(root, 'app-suppliers.js'), 'utf8');
const aiRouteJs = fs.readFileSync(path.join(root, 'backend/routes/ai.js'), 'utf8');

function functionText(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, `function ${name} not found`);
  const bodyStart = source.indexOf('{', source.indexOf(')', start));
  assert.ok(bodyStart >= 0, `body of ${name} not found`);
  let depth = 0;
  for (let i = bodyStart; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated function ${name}`);
}

const VALID_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+f1sAAAAASUVORK5CYII=';

test('catalogFromImage validates image bytes and parses structured price-list items', async () => {
  await assert.rejects(() => catalogFromImage({}, {}, {}), /image_required/);
  await assert.rejects(() => catalogFromImage({}, {}, { image: 'data:image/png;base64,AAAA' }), /invalid_image/);

  const fakeAi = {
    run: async (_user, opts) => {
      assert.equal(opts.kind, 'image');
      assert.equal(opts.feature, 'catalog_from_image');
      return {
        text: JSON.stringify({
          is_price_list: true,
          currency: 'rial',
          items: [
            { name: 'قهوه عربیکا', price: '۱۲,۰۰۰,۰۰۰', unit: 'کیلو', kind: 'product', sku: 'CF-1' },
            { name: 'کوچینگ', price: 750000000, unit: '', kind: 'service', sku: '' },
            { name: '', price: 100 },
          ],
        }),
      };
    },
  };
  const out = await catalogFromImage(fakeAi, { id: 1 }, { image: VALID_PNG });
  assert.equal(out.currency, 'rial');
  assert.equal(out.items.length, 2);
  assert.equal(out.items[0].name, 'قهوه عربیکا');
  assert.equal(out.items[0].price, 12000000);
  assert.equal(out.items[0].sku, 'CF-1');
  assert.equal(out.items[1].kind, 'service');

  assert.throws(() => parseCatalogImageReply('{"is_price_list":false}'), /not_a_price_list/);
  assert.throws(() => parseCatalogImageReply('{"is_price_list":true,"items":[]}'), /no_catalog_items/);
});

test('catalogAdvisor blocks PII, validates item codes, and returns actionable pricing tips', async () => {
  assert.throws(() => readCatalogAdvisorRequest({ summary_text: 'خیلی کوتاه' }), /text_required/);
  assert.throws(() => readCatalogAdvisorRequest({ summary_text: 'لیست اقلام با شماره تماس 09123456789 برای فروش' }), /pii_not_allowed/);
  assert.throws(() => readCatalogAdvisorRequest({ summary_text: 'لیست اقلام با ایمیل user@example.com برای فروش' }), /pii_not_allowed/);

  const fakeAi = {
    run: async (_user, opts) => {
      assert.equal(opts.feature, 'catalog_advisor');
      return {
        text: JSON.stringify({
          summary: 'دو قلم سود پایینی دارند و یک خدمت پرفروش است.',
          tips: [
            { item_code: 'P1', category: 'margin', title: 'افزایش قیمت قهوه', reason: 'زیر حداقل سود است.', suggested_price: 1450000 },
            { item_code: 'P999', category: 'star', title: 'پیشنهاد کلی', reason: 'کد نامعتبر باید پاک شود.', suggested_price: 500000 },
          ],
        }),
      };
    },
  };
  const out = await catalogAdvisor(fakeAi, { id: 1 }, {
    summary_text: 'ارز اصلی: تومان | تعداد کل اقلام: 2\n- P1: قهوه | قیمت فروش: 1100000 | آخرین خرید: 1050000 | سود: 5% | تعداد فروش: 12',
    item_codes: ['P1', 'P2'],
  });
  assert.equal(out.tips.length, 2);
  assert.equal(out.tips[0].item_code, 'P1');
  assert.equal(out.tips[0].suggested_price, 1450000);
  assert.equal(out.tips[1].item_code, '');
  assert.equal(out.tips[1].suggested_price, 0);
});

test('frontend _buildCatalogAdvisorPayload strips PII and wires both AI tools cleanly', () => {
  const ctx = vm.createContext({
    profitOnCostPct: require('../../app-allocations').profitOnCostPct,
    PKG_TYPES: [
      { id: 1, label: 'قهوه 09121112233 test@mail.com', price: 1100000, item_kind: 'product' },
    ],
    _db: { packages: [{ type_id: 1, total_amount: 1100000 }], students: [{ id: 5, name: 'علی رضایی' }] },
    _mainCurrency: () => 'تومان',
    _moduleEnabled: () => true,
    _lastPurchasePrices: () => new Map([['1', { price: 1000000, supplier_id: 5 }]]),
    policyMinMarginFor: p => p?.min_margin_pct,
    _financePolicy: () => ({ min_margin_pct: 20 }),
    _pkgTypePrice: (v) => Math.max(0, Math.round(Number(v) || 0)),
    _pkgTypeItemKindLabel: () => 'کالا',
  });
  vm.runInContext(functionText(aiJs, '_sanitizeCatalogItemLabel'), ctx);
  vm.runInContext(functionText(aiJs, '_buildCatalogAdvisorPayload'), ctx);

  const payload = ctx._buildCatalogAdvisorPayload();
  assert.equal(payload.itemCodes.length, 1);
  assert.equal(payload.itemCodes[0], 'P1');
  assert.doesNotMatch(payload.summaryText, /09121112233|test@mail\.com|علی رضایی/);
  assert.match(payload.summaryText, /P1: قهوه/);

  assert.match(appJs, /'pickCatalogImageForImport', 'openCatalogAiAdvisor'/);
  assert.match(financeJs, /pickCatalogImageForImport\(this\)/);
  assert.match(suppliersJs, /openCatalogAiAdvisor\(\)/);
  assert.match(aiRouteJs, /\/catalog-from-image/);
  assert.match(aiRouteJs, /\/catalog-advisor/);
});
