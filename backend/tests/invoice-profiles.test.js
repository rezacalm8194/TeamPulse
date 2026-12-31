'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');
const { transactInvoice } = require('../utils/invoices');
const { writeWorkspaceDocument } = require('../utils/documentStore');

const root = path.resolve(__dirname, '../..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const finance = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
const dataRoute = fs.readFileSync(path.join(root, 'backend/routes/data.js'), 'utf8');

const LOGO_A = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+f1sAAAAASUVORK5CYII=';
const LOGO_B = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function makeDb(t) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  writeWorkspaceDocument(db, 'owner', {
    meta: { modules: { invoices: true }, mainCurrency: 'تومان' },
    students: [
      { id: 1, name: 'مشتری عادی', customer_category: 'شخصی' },
      { id: 2, name: 'فروشگاه همکار', customer_category: 'همکار' },
    ],
    package_types: [{ id: 1, label: 'کالای نمونه', unit: 'count' }],
    packages: [],
    payments: [],
    financial_accounts: [],
  });
  return db;
}

test('multiple invoice profiles store separate branding/logo/template and snapshot onto issued invoices with shared numbering', (t) => {
  const db = makeDb(t);
  const act = (action, input = {}) => transactInvoice(db, 'owner', 'owner', action, input);

  const def = act('save-branding', {
    profile_id: 'default',
    profile_label: 'فروش مشتریان',
    customer_category: 'شخصی',
    name: 'فروشگاه خرده‌فروشی',
    bank_name: 'ملت',
    card: '6104337812345678',
    show_card: true,
    footer: 'گارانتی ۷ روزه مصرف‌کننده',
    logo: LOGO_A,
  });
  assert.equal(def.profiles.length, 1);
  assert.equal(def.profiles[0].id, 'default');
  assert.equal(def.profiles[0].label, 'فروش مشتریان');

  const partner = act('save-branding', {
    profile_id: '__new__',
    profile_label: 'فاکتور همکاران',
    customer_category: 'همکار',
    price_tier: 'partner',
    default_discount_pct: 10,
    default_due_days: 30,
    name: 'پخش عمده همکاران',
    bank_name: 'سامان',
    iban: 'IR062960000000100324200001',
    show_iban: true,
    footer: 'تسویه همکاران حداکثر ۱۵ روزه',
    template: { theme: 'modern', color: '#1d4ed8', discount: 'always', title: 'فاکتور همکاری', row_number: true, amount_words: true, seller_signature: false, buyer_signature: false },
    logo: LOGO_B,
  });
  assert.equal(partner.profiles.length, 2);
  const partnerId = partner.profile.id;
  assert.ok(partnerId && partnerId !== 'default');
  assert.equal(partner.profile.label, 'فاکتور همکاران');
  assert.equal(partner.profile.customer_category, 'همکار');
  assert.notEqual(partner.profile.logo_hash, def.profiles[0].logo_hash);

  const listed = act('profiles', {});
  assert.deepEqual(listed.profiles, [
    { id: 'default', label: 'فروش مشتریان', customer_category: 'شخصی', price_tier: 'retail', default_discount_pct: 0, default_due_days: 0 },
    { id: partnerId, label: 'فاکتور همکاران', customer_category: 'همکار', price_tier: 'partner', default_discount_pct: 10, default_due_days: 30 },
  ]);

  const inv1 = act('final', {
    id: 'inv-default-000001',
    student_id: 1,
    date_jalali: '1405/10/01',
    currency: 'تومان',
    lines: [{ type_id: 1, quantity: 1, unit_price: 100000, discount: 0 }],
    discount: 0,
  }).invoice;
  assert.equal(inv1.number, 1);
  assert.equal(inv1.branding.name, 'فروشگاه خرده‌فروشی');
  assert.equal(inv1.branding.footer, 'گارانتی ۷ روزه مصرف‌کننده');
  assert.equal(act('logo', { id: inv1.id }).logo, LOGO_A);

  const inv2 = act('final', {
    id: 'inv-partner-000002',
    student_id: 2,
    profile_id: partnerId,
    date_jalali: '1405/10/01',
    currency: 'تومان',
    lines: [{ type_id: 1, quantity: 5, unit_price: 80000, discount: 0 }],
    discount: 0,
  }).invoice;
  assert.equal(inv2.number, 2);
  assert.equal(inv2.profile_id, partnerId);
  assert.equal(inv2.profile_label, 'فاکتور همکاران');
  assert.equal(inv2.branding.name, 'پخش عمده همکاران');
  assert.equal(inv2.branding.bank_name, 'سامان');
  assert.equal(inv2.branding.template.title, 'فاکتور همکاری');
  assert.equal(inv2.branding.price_tier, undefined);
  assert.equal(inv2.branding.default_discount_pct, undefined);
  assert.equal(inv2.branding.default_due_days, undefined);
  assert.equal(act('logo', { id: inv2.id }).logo, LOGO_B);

  const afterDelete = act('delete-profile', { profile_id: partnerId });
  assert.equal(afterDelete.profiles.length, 1);
  assert.equal(act('logo', { id: inv2.id }).logo, LOGO_B);
  assert.throws(() => act('delete-profile', { profile_id: 'default' }), /invalid_invoice_profile/);
});

test('invoice profile validation rejects missing label, copies logo hash safely, and enforces max 10 extra profiles', (t) => {
  const db = makeDb(t);
  const act = (action, input = {}) => transactInvoice(db, 'owner', 'owner', action, input);

  const def = act('save-branding', { name: 'اصلی', logo: LOGO_A });
  assert.throws(() => act('save-branding', { profile_id: '__new__', name: 'بی‌نام' }), /invalid_invoice_profile_label/);
  assert.throws(() => act('save-branding', { profile_id: '__new__', profile_label: 'تست', default_discount_pct: 120 }), /invalid_invoice_profile_discount/);
  assert.throws(() => act('save-branding', { profile_id: '__new__', profile_label: 'تست', default_due_days: 400 }), /invalid_invoice_profile_due_days/);

  const cloned = act('save-branding', {
    profile_id: '__new__',
    profile_label: 'پروفایل ۱',
    name: 'شعبه دو',
    copy_logo_hash: def.branding.logo_hash,
  });
  assert.equal(cloned.profile.logo_hash, def.branding.logo_hash);

  for (let i = 2; i <= 10; i++) {
    act('save-branding', { profile_id: '__new__', profile_label: 'پروفایل ' + i, name: 'شعبه ' + i });
  }
  assert.throws(() => act('save-branding', { profile_id: '__new__', profile_label: 'یازدهم', name: 'اضافی' }), /too_many_invoice_profiles/);
});

test('frontend _matchInvoiceProfileForCustomer auto-selects by customer category and teammates can read profiles only', () => {
  const start = app.indexOf('function _matchInvoiceProfileForCustomer(');
  assert.ok(start >= 0);
  const end = app.indexOf('\n}', start) + 2;
  const ctx = vm.createContext({
    allStudents: [
      { id: 1, customer_category: 'شخصی' },
      { id: 2, customer_category: 'همکار' },
      { id: 3, customer_category: 'شرکتی' },
    ],
    _db: { students: [] },
  });
  vm.runInContext(app.slice(start, end), ctx);
  const profiles = [
    { id: 'default', label: 'مشتریان', customer_category: 'شخصی' },
    { id: 'p_partner', label: 'همکاران', customer_category: 'همکار' },
  ];
  assert.equal(ctx._matchInvoiceProfileForCustomer(2, profiles), 'p_partner');
  assert.equal(ctx._matchInvoiceProfileForCustomer(1, profiles), 'default');
  assert.equal(ctx._matchInvoiceProfileForCustomer(3, profiles), 'default');

  assert.match(dataRoute, /\['quote', 'final', 'set-due', 'return', 'cancel-return', 'close-quote', 'reopen-quote', 'logo', 'profiles'\]\.includes\(action\)/);
});

test('partner pricing falls back to retail when unset, resolves by profile/category, and maps Excel partner price column', () => {
  const extract = (src, name) => {
    const start = src.indexOf('function ' + name + '(');
    assert.ok(start >= 0, name + ' not found');
    const bodyStart = src.indexOf(') {', start);
    assert.ok(bodyStart >= 0, name + ' body not found');
    let depth = 0; let started = false;
    for (let i = bodyStart + 2; i < src.length; i++) {
      if (src[i] === '{') { depth++; started = true; }
      else if (src[i] === '}') { depth--; if (started && depth === 0) return src.slice(start, i + 1); }
    }
    throw new Error('unterminated ' + name);
  };
  const ctx = vm.createContext({
    _pkgTypePrice: v => Math.max(0, Math.round(Number(v) || 0)),
    allStudents: [
      { id: 1, customer_category: 'شخصی' },
      { id: 2, customer_category: 'همکار' },
      { id: 3, customer_category: 'پخش' },
    ],
    _db: { students: [] },
    _invoiceProfilesCache: {
      profiles: [
        { id: 'default', label: 'مشتریان', customer_category: 'شخصی', price_tier: 'retail' },
        { id: 'p_dist', label: 'پخش', customer_category: 'پخش', price_tier: 'partner' },
      ],
    },
  });
  vm.runInContext(extract(app, '_pkgTypeEffectivePrice'), ctx);
  vm.runInContext(extract(app, '_saleCustomerPriceTier'), ctx);
  vm.runInContext(extract(finance, '_svcImportHeadText') + '\n' + extract(finance, '_svcImportHeaderMap'), ctx);

  assert.equal(ctx._pkgTypeEffectivePrice({ price: 100000, partner_price: 80000 }, 'retail'), 100000);
  assert.equal(ctx._pkgTypeEffectivePrice({ price: 100000, partner_price: 80000 }, 'partner'), 80000);
  assert.equal(ctx._pkgTypeEffectivePrice({ price: 100000 }, 'partner'), 100000);
  assert.equal(ctx._saleCustomerPriceTier(1), 'retail');
  assert.equal(ctx._saleCustomerPriceTier(2), 'partner');
  assert.equal(ctx._saleCustomerPriceTier(3), 'partner');

  const mapped = ctx._svcImportHeaderMap(['نام کالا', 'قیمت فروش', 'قیمت همکاری', 'قیمت خرید']);
  assert.equal(mapped.name, 0);
  assert.equal(mapped.price, 1);
  assert.equal(mapped.partner_price, 2);
  assert.equal(mapped.buy_price, 3);
});

test('price list text supports partner tier, bulk update supports partner_from_retail, and invoice list has profile filter', () => {
  const extract = (src, name) => {
    const start = src.indexOf('function ' + name + '(');
    assert.ok(start >= 0, name + ' not found');
    const bodyStart = src.indexOf(') {', start);
    assert.ok(bodyStart >= 0, name + ' body not found');
    let depth = 0; let started = false;
    for (let i = bodyStart + 2; i < src.length; i++) {
      if (src[i] === '{') { depth++; started = true; }
      else if (src[i] === '}') { depth--; if (started && depth === 0) return src.slice(start, i + 1); }
    }
    throw new Error('unterminated ' + name);
  };
  const ctx = vm.createContext({
    _pkgTypePrice: v => Math.max(0, Math.round(Number(v) || 0)),
    _pkgTypeItemKind: k => k || '',
    _pkgTypeItemKindLabel: k => k === 'product' ? 'کالا' : '',
    fmt: n => String(n),
    PKG_TYPES: [
      { id: 1, label: 'قهوه', price: 1000000, partner_price: 850000, item_kind: 'product' },
      { id: 2, label: 'ماگ', price: 200000, item_kind: 'product' },
    ],
    _bulkPriceOnlyIds: null,
    _calcBulkNewPrice: (old, mode, delta, step) => {
      const raw = mode === 'fixed' ? old + delta : Math.round(old * (1 + delta / 100));
      return step > 0 ? Math.round(raw / step) * step : raw;
    },
    document: {
      getElementById: id => ({
        'bpu-target': { value: 'partner_from_retail' },
        'bpu-scope': { value: 'priced' },
        'bpu-mode': { value: 'percent' },
        'bpu-value': { value: '-15' },
        'bpu-round': { value: '10000' },
      }[id] || null),
    },
  });
  vm.runInContext(extract(app, '_pkgTypeEffectivePrice'), ctx);
  vm.runInContext(extract(finance, '_priceListUnitText'), ctx);
  vm.runInContext(extract(finance, '_buildCustomerPriceListText'), ctx);
  vm.runInContext(extract(finance, '_bulkPriceMatchedItems'), ctx);

  const partnerText = ctx._buildCustomerPriceListText(ctx.PKG_TYPES, { title: 'لیست قیمت همکاری', tier: 'partner', currency: 'تومان' });
  assert.match(partnerText, /قهوه: 850000 تومان/);
  assert.match(partnerText, /ماگ: 200000 تومان/);

  const bulkRows = ctx._bulkPriceMatchedItems();
  assert.equal(bulkRows.length, 2);
  assert.equal(bulkRows[0].nextPrice, 850000);
  assert.equal(bulkRows[0].changed, false); // already 850000
  assert.equal(bulkRows[1].oldPrice, 0);
  assert.equal(bulkRows[1].nextPrice, 170000);
  assert.equal(bulkRows[1].changed, true);

  assert.match(finance, /function _setInvoiceListProfile\(/);
  assert.match(fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8'), /بر اساس پروفایل فاکتور/);
});

test('partner margin warns when below cost, profit report breaks down by profile, voice uses active tier, and quick share includes profile bank details', () => {
  const extract = (src, name) => {
    const start = src.indexOf('function ' + name + '(');
    assert.ok(start >= 0, name + ' not found');
    const bodyStart = src.indexOf(') {', start);
    assert.ok(bodyStart >= 0, name + ' body not found');
    let depth = 0; let started = false;
    for (let i = bodyStart + 2; i < src.length; i++) {
      if (src[i] === '{') { depth++; started = true; }
      else if (src[i] === '}') { depth--; if (started && depth === 0) return src.slice(start, i + 1); }
    }
    throw new Error('unterminated ' + name);
  };
  const ctx = vm.createContext({
    _pkgTypePrice: v => Math.max(0, Math.round(Number(v) || 0)),
    _mainCurrency: () => 'تومان',
    _invoiceText: fa => fa,
    _fmtMarginPct: n => String(Math.round(n)),
    fmt: n => String(n),
    calculateProductMargin: ({ unitCost, sellingPrice, minMarginPct }) => {
      const marginPct = sellingPrice > 0 ? ((sellingPrice - unitCost) / sellingPrice) * 100 : -100;
      return {
        sellingPrice,
        marginPct,
        status: sellingPrice < unitCost ? 'loss' : 'ok',
        belowMin: minMarginPct != null && marginPct < minMarginPct,
        hasMinMargin: minMarginPct != null,
        suggestedPrice: null,
      };
    },
    _invoiceDocumentLabel: inv => `فاکتور #${inv.number}`,
    _invoiceDisplayDate: d => d,
    _moneyLabel: (n, c) => `${n} ${c}`,
    META: { appTitle: 'تیم‌پالس' },
  });
  vm.runInContext(extract(finance, '_serviceCatalogMarginState'), ctx);
  vm.runInContext(extract(app, '_invoiceQuickShareMessage'), ctx);

  const lossState = ctx._serviceCatalogMarginState(1, 120000, { price: 100000 }, 15, 90000);
  assert.equal(lossState.rowClass, ' is-loss');
  assert.match(lossState.html, /همکاری زیر قیمت خرید/);

  const okState = ctx._serviceCatalogMarginState(1, 150000, { price: 100000 }, 15, 130000);
  assert.equal(okState.rowClass, '');
  assert.match(okState.html, /سود همکاری/);

  const msg = ctx._invoiceQuickShareMessage({
    number: 42,
    status: 'final',
    customer_name: 'فروشگاه همکار',
    date_jalali: '1405/10/05',
    due_date_jalali: '1405/11/05',
    total_amount: 5000000,
    currency: 'تومان',
    branding: {
      name: 'پخش عمده نمونه',
      bank_name: 'سامان',
      account_name: 'رضا',
      card: '6104337812345678',
      show_card: true,
      iban: 'IR062960000000100324200001',
      show_iban: false,
    },
  }, { settled: 2000000, uncovered: 3000000 });
  assert.match(msg, /پخش عمده نمونه — فاکتور #42/);
  assert.match(msg, /مانده قابل پرداخت: 3000000 تومان/);
  assert.match(msg, /6104337812345678/);
  assert.doesNotMatch(msg, /IR062960000000100324200001/);

  assert.match(fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8'), /سود بر اساس پروفایل فاکتور/);
  assert.match(fs.readFileSync(path.join(root, 'app-ai.js'), 'utf8'), /_invoiceActivePriceTier/);
});
