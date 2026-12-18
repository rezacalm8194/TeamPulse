'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const Database = require('better-sqlite3');
const { transactInvoice } = require('../utils/invoices');
const { writeWorkspaceDocument } = require('../utils/documentStore');
const { normalizeInvoiceTemplate } = require('../utils/invoiceTemplate');

test('photo template drops extra financial and personal fields', () => {
  const { parseInvoiceTemplateReply } = require('../utils/aiInvoiceTemplate');
  const result = parseInvoiceTemplateReply(JSON.stringify({ title: 'فروش', theme: 'modern', card: '1234567890123456',
    customer: 'sample buyer', name: 'فروشگاه نمونه', footer: 'شماره کارت 1234567890123456' }));
  assert.deepEqual(result, { template: { title: 'فروش', theme: 'modern' }, name: 'فروشگاه نمونه', footer: '' });
});

const view = { lang: 'fa', title: 'فاکتور ۱', customer: 'خریدار', dateLabel: 'تاریخ', date: '1405/09/20',
  merchant: [['', 'فروشگاه']], currency: 'تومان', labels: { name: 'قلم', quantity: 'تعداد', price: 'فی', net: 'خالص' },
  lines: [{ name: 'کیک', quantity: '۱', price: '۱۰۰', net: '۱۰۰' }], totals: [['جمع', '۱۰۰']] };
const app = fs.readFileSync(path.resolve(__dirname, '../../app.js'), 'utf8');
const renderer = app.slice(app.indexOf('function _invoiceDocumentHtml('), app.indexOf('function _invoicePublicText('));
const context = { escapeHtml: value => String(value ?? ''), view, _invoiceTemplateColors: ['#222222', '#1d4ed8'] };

test('legacy invoice HTML matches the original markup byte for byte', () => {
  const html = vm.runInNewContext(renderer + "\n_invoiceDocumentHtml(view, 'A4')", context);
  assert.equal(crypto.createHash('sha256').update(html).digest('hex'), '604410904fb7f927a2f5552e615f5e2ee0ddc2ba240cebcb7b77c59ca6d9e930');
});

test('layout options enter both full-page and receipt HTML using a fixed color', () => {
  for (const paper of ['A4', 'A5', '80']) {
    const html = vm.runInNewContext(renderer + '\n_invoiceDocumentHtml(view, paper)', { ...context, paper,
      view: { ...view, template: normalizeInvoiceTemplate({ theme: 'modern', color: '#1d4ed8', title: 'سفارش', row_number: true, discount: 'always' }) } });
    assert.match(html, /#1d4ed8/);
    assert.match(html, /<h1>سفارش<\/h1><p>فاکتور ۱<\/p>/);
    assert.match(html, /class="row_number">1<\/td>/);
    assert.match(html, /class="discount"/);
  }
});

test('template allowlist, legacy writer, issued snapshot and independent numbering', t => {
  const db = new Database(':memory:');
  t.after(() => db.close());
  writeWorkspaceDocument(db, 'owner', { meta: { modules: { invoices: true }, mainCurrency: 'تومان' },
    students: [{ id: 1, name: 'Customer' }], package_types: [{ id: 1, label: 'Cake', unit: 'count' }] });
  const act = (action, input = {}) => transactInvoice(db, 'owner', 'owner', action, input);
  const { branding } = act('save-branding', { template: { color: 'url(https://example.test)', title: '<script>', theme: 'modern' } });
  assert.equal(branding.template.color, '#222222');
  assert.equal(branding.template.title, 'script');
  assert.deepEqual(act('save-branding', { name: 'Shop' }).branding.template, branding.template);
  assert.deepEqual(act('set-next-number', { kind: 'quote', number: 30 }).next, { final: 1, quote: 30 });
  for (const number of [2, 30, 30.2, '31']) assert.throws(() => act('set-next-number', { kind: 'quote', number }), /invalid_invoice_next_number/);
  const quote = act('quote', { id: 'template-quote-001', student_id: 1, currency: 'تومان',
    date_jalali: '1405/09/20', lines: [{ type_id: 1, quantity: 1, unit_price: 320000 }] }).invoice;
  assert.equal(quote.number, 30);
  act('save-branding', { template: { theme: 'compact' } });
  const { loadWorkspaceDocument } = require('../utils/documentStore');
  assert.deepEqual(loadWorkspaceDocument(db, 'owner').data.invoices[0].branding.template, branding.template);
});

test('saving untouched appearance keeps the usual invoice and its markup', t => {
  const db = new Database(':memory:');
  t.after(() => db.close());
  writeWorkspaceDocument(db, 'owner', { meta: { modules: { invoices: true }, mainCurrency: 'تومان' } });
  const act = (action, input = {}) => transactInvoice(db, 'owner', 'owner', action, input);
  assert.equal(act('save-branding', { name: 'Shop', template: normalizeInvoiceTemplate(null) }).branding.template, undefined);
  act('save-branding', { template: { theme: 'modern' } });
  assert.equal(act('save-branding', { template: normalizeInvoiceTemplate(null) }).branding.template, undefined);
  assert.throws(() => act('set-next-number', { kind: 'final', number: 99999999999 }), /invalid_invoice_next_number/);
});

test('receipt paper keeps stacked rows and a coloured header survives printing', () => {
  const html = paper => vm.runInNewContext(renderer + '\n_invoiceDocumentHtml(view, paper)', { ...context, paper,
    view: { ...view, template: normalizeInvoiceTemplate({ theme: 'modern', row_number: true, title: view.title }) } });
  assert.match(html('80'), /thead\{display:none\}/);
  assert.match(html('A4'), /print-color-adjust:exact/);
  assert.match(html('A4'), /<th class="row_number"/);
  assert.equal(html('A4').split('فاکتور ۱').length, 3);
});
