'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { transactInvoice } = require('../utils/invoices');
const { loadWorkspaceDocument, writeWorkspaceDocument } = require('../utils/documentStore');

function createTestDb() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE accounts (id TEXT PRIMARY KEY);
    CREATE TABLE user_data (
      account_id TEXT PRIMARY KEY,
      data TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);
  db.prepare("INSERT INTO accounts (id) VALUES ('owner')").run();
  writeWorkspaceDocument(db, 'owner', {
    meta: { modules: { invoices: true }, mainCurrency: 'تومان' },
    students: [{ id: 1, name: 'علی', lname: 'محمدی', is_client: true }],
    package_types: [{ id: 10, label: 'خدمات سایت', unit: 'count', default_price: 100000 }],
    packages: [],
    payments: [],
    reminders: [],
    invoices: [],
  });
  return db;
}

test('deleting a finalized invoice removes invoice, packages, and reminders while preserving receipts as customer credit', () => {
  const db = createTestDb();
  const invId = 'inv_delete_test_0001';
  const created = transactInvoice(db, 'owner', 'owner', 'final', {
    id: invId,
    student_id: 1,
    currency: 'تومان',
    date_jalali: '1405/10/04',
    due_date_jalali: '1405/10/20',
    lines: [{ type_id: 10, quantity: 1, unit_price: 100000 }],
    initial_payment: 40000,
    payment_method: 'کارت‌به‌کارت',
  });
  assert.equal(created.invoice.status, 'final');

  const before = loadWorkspaceDocument(db, 'owner').data;
  assert.equal(before.invoices.length, 1);
  assert.equal(before.packages.length, 1);
  assert.equal(before.payments.length, 1);
  assert.equal(before.reminders.length, 1);

  const res = transactInvoice(db, 'owner', 'owner', 'delete', { id: invId });
  assert.equal(res.deleted, true);
  assert.equal(res.id, invId);

  const after = loadWorkspaceDocument(db, 'owner').data;
  assert.equal(after.invoices.length, 0);
  assert.equal(after.packages.length, 0);
  assert.equal(after.reminders.length, 0);
  // Receipt is preserved as general customer credit (detached from deleted package/invoice)
  assert.equal(after.payments.length, 1);
  assert.equal(after.payments[0].amount, 40000);
  assert.equal(after.payments[0].package_id, null);
  assert.ok(after._deletedItems?.invoices?.[invId]);

  // Idempotent on second call
  const again = transactInvoice(db, 'owner', 'owner', 'delete', { id: invId });
  assert.equal(again.deleted, true);
});

test('deleting a quote invoice removes it cleanly', () => {
  const db = createTestDb();
  const qId = 'quote_delete_test_01';
  const created = transactInvoice(db, 'owner', 'owner', 'quote', {
    id: qId,
    student_id: 1,
    currency: 'تومان',
    date_jalali: '1405/10/04',
    lines: [{ type_id: 10, quantity: 2, unit_price: 50000 }],
  });
  assert.equal(created.invoice.status, 'quote');

  const res = transactInvoice(db, 'owner', 'owner', 'delete', { id: qId });
  assert.equal(res.deleted, true);
  const after = loadWorkspaceDocument(db, 'owner').data;
  assert.equal(after.invoices.length, 0);
  assert.ok(after._deletedItems?.invoices?.[qId]);
});

test('frontend invoice row menu and detail modal expose deleteInvoice', () => {
  const root = path.resolve(__dirname, '..', '..');
  const fin = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(fin, /onclick="deleteInvoice\('\$\{id\}'\)"/);
  assert.match(app, /async function deleteInvoice\(id\)/);
});
