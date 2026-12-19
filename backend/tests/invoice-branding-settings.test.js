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
const css = fs.readFileSync(path.join(root, 'app.css'), 'utf8');

function functionText(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start >= 0, `function ${name} not found`);
  let depth = 0;
  let started = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') { depth++; started = true; }
    else if (ch === '}') {
      depth--;
      if (started && depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated function ${name}`);
}

function makeDb(t) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  writeWorkspaceDocument(db, 'owner', {
    meta: { modules: { invoices: true }, mainCurrency: 'تومان' },
    students: [{ id: 1, name: 'مشتری تست' }],
    package_types: [{ id: 1, label: 'طراحی سایت', unit: 'count' }],
    packages: [],
    payments: [],
    financial_accounts: [],
  });
  return db;
}

test('saveInvoiceBranding stores extended business, legal, bank fields and returns current logo', (t) => {
  const db = makeDb(t);
  const act = (action, input = {}) => transactInvoice(db, 'owner', 'owner', action, input);
  const sampleLogo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+f1sAAAAASUVORK5CYII=';

  const saved = act('save-branding', {
    name: 'استودیو نمونه',
    tagline: 'طراحی و مشاوره تخصصی',
    phone: '021-88001234',
    website: 'example.ir',
    postal_code: '۱۴۱۳۶-۵۵۱۱۱',
    address: 'تهران، ولیعصر',
    tax_id: '14001234567',
    reg_no: '55123',
    bank_name: 'بانک ملت',
    account_name: 'رضا صفری',
    account_number: '۱۲۳۴-۵۶۷۸۹۰',
    card: '۶۱۰۴ ۳۳۷۸ ۱۲۳۴ ۵۶۷۸',
    iban: 'IR062960000000100324200001',
    show_account: true,
    show_card: true,
    show_iban: false,
    footer: 'اعتبار پیش‌فاکتور ۷ روز است.',
    logo: sampleLogo,
  }).branding;

  assert.equal(saved.name, 'استودیو نمونه');
  assert.equal(saved.tagline, 'طراحی و مشاوره تخصصی');
  assert.equal(saved.website, 'example.ir');
  assert.equal(saved.postal_code, '1413655111');
  assert.equal(saved.reg_no, '55123');
  assert.equal(saved.bank_name, 'بانک ملت');
  assert.equal(saved.account_number, '1234-567890');
  assert.equal(saved.show_account, true);
  assert.equal(saved.show_card, true);
  assert.equal(saved.show_iban, false);
  assert.ok(saved.logo_hash);

  const fetched = act('branding', {});
  assert.equal(fetched.branding.tagline, 'طراحی و مشاوره تخصصی');
  assert.equal(fetched.branding.postal_code, '1413655111');
  assert.equal(fetched.logo, sampleLogo);

  assert.throws(() => act('save-branding', { postal_code: '12345' }), /invalid_invoice_postal_code/);
  assert.throws(() => act('save-branding', { account_number: 'abc' }), /invalid_invoice_account_number/);
});

test('_invoicePublicView includes extended branding fields and gates account_number/card/iban', () => {
  const ctx = vm.createContext({
    _getAppLanguage: () => 'fa',
    fmt: String,
    _invoiceDisplayDate: String,
    _moneyLabel: (value, currency) => value + ' ' + currency,
    numberToPersianWords: () => '',
    escapeHtml: (v) => String(v ?? ''),
  });
  for (const fn of [
    '_invoiceText', '_invoiceStatus', '_invoiceNumber', '_invoiceDocumentLabel',
    'invoiceQuantityThousandths', 'invoiceLineGross', '_invoiceQuantityLabel',
    '_invoicePublicView', '_invoicePublicText',
  ]) {
    vm.runInContext(functionText(app, fn), ctx);
  }
  const invoice = {
    status: 'final',
    number: 9,
    currency: 'تومان',
    customer_name: 'مشتری نمونه',
    date_jalali: '1405/09/20',
    subtotal: 100000,
    total_amount: 100000,
    lines: [{ name: 'مشاوره', quantity: 1, unit: 'count', unit_price: 100000, gross: 100000, discount: 0 }],
    branding: {
      name: 'استودیو نمونه',
      tagline: 'مشاوره تخصصی',
      phone: '02188001234',
      website: 'example.ir',
      postal_code: '1413655111',
      address: 'تهران',
      tax_id: '14001234567',
      reg_no: '55123',
      bank_name: 'بانک ملت',
      account_name: 'رضا صفری',
      account_number: '1234-567890',
      show_account: false,
      card: '6104337812345678',
      show_card: false,
      iban: 'IR062960000000100324200001',
      show_iban: true,
    },
  };

  const viewHidden = ctx._invoicePublicView(invoice, { settled: 0 });
  const textHidden = ctx._invoicePublicText(viewHidden);
  assert.match(textHidden, /مشاوره تخصصی/);
  assert.match(textHidden, /وب‌سایت: example\.ir/);
  assert.match(textHidden, /کد پستی: 1413655111/);
  assert.match(textHidden, /شماره ثبت: 55123/);
  assert.match(textHidden, /بانک: بانک ملت/);
  assert.match(textHidden, /شبا: IR062960000000100324200001/);
  assert.doesNotMatch(textHidden, /1234-567890/);
  assert.doesNotMatch(textHidden, /6104/);

  invoice.branding.show_account = true;
  const viewShown = ctx._invoicePublicView(invoice, { settled: 0 });
  const textShown = ctx._invoicePublicText(viewShown);
  assert.match(textShown, /شماره حساب: 1234-567890/);
});

test('Business settings uses collapsible accordion for services and structured invoice card', () => {
  assert.match(app, /<details class="detail-section settings-collapsible" id="settings-services"/);
  assert.match(app, /ontoggle="_onSettingsServicesToggle\(this\)"/);
  assert.match(app, /class="settings-count-pill"/);
  assert.match(app, /class="detail-section settings-invoice-card"/);
  assert.match(functionText(app, 'switchSettingsTab'), /sec\.tagName === 'DETAILS'[\s\S]*sec\.open = true/);
  assert.match(functionText(app, 'refreshInvoiceTemplate'), /invoice-show-account[\s\S]*invoice-show-card[\s\S]*invoice-show-iban/);
  assert.match(css, /\.settings-collapsible-head/);
  assert.match(css, /\.invoice-brand-sec/);
});
