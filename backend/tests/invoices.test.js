'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { calculateInvoice, protectInvoiceRows, transactInvoice } = require('../utils/invoices');
const { loadWorkspaceDocument, writeWorkspaceDocument } = require('../utils/documentStore');

const workspace = 'owner';
const base = {
  meta: { modules: { invoices: true }, mainCurrency: 'تومان' },
  students: [{ id: 1, name: 'Customer' }],
  package_types: [{ id: 1, label: 'Product', unit: 'count' }],
  packages: [{ id: 8, type_id: 1, student_id: 1, total_amount: 70 }],
  payments: [{ id: 3, student_id: 1, package_id: 8, amount: 20 }],
  financial_accounts: [{ id: 1, currency: 'تومان' }],
};

const sale = (id = 'invoice-request-1') => ({
  id, student_id: 1, currency: 'تومان', date_jalali: '1405/09/20', due_date_jalali: '1405/10/20',
  lines: [{ type_id: 1, quantity: 1, unit_price: 101 }, { type_id: 1, quantity: 2, unit_price: 50 }],
  discount: 1, initial_payment: 20, account_id: 1,
});

function fixture(t) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  writeWorkspaceDocument(db, workspace, base);
  return {
    db,
    read: () => loadWorkspaceDocument(db, workspace).data,
    act: (action, input = sale()) => transactInvoice(db, workspace, 'owner', action, input),
  };
}

test('invoice arithmetic allocates an integer remainder and rejects invalid amounts', () => {
  const items = [1, 2, 3].map(type_id => ({ type_id, quantity: 1, unit_price: 10, discount: 1 }));
  const invoice = calculateInvoice(items, 2);
  assert.deepEqual(invoice.lines.map(row => row.net), [8, 8, 9]);
  assert.equal(invoice.total_amount, invoice.lines.reduce((sum, row) => sum + row.net, 0));
  assert.throws(() => calculateInvoice(items, 28), /invalid_invoice_discount/);
  assert.throws(() => calculateInvoice([{ ...items[0], unit_price: -1 }]), /invalid_invoice_amount/);
  assert.throws(() => calculateInvoice([{ ...items[0], discount: 11 }]), /invalid_invoice_discount/);
});

test('server issues one number per request and separates quotes from final sales', async t => {
  const { act, read } = fixture(t);
  const old = read();
  const quote = act('quote', { ...sale('invoice-quote-001'), initial_payment: 0 }).invoice;
  assert.equal(quote.number, 1);
  assert.deepEqual(read().payments, old.payments);
  assert.deepEqual(read().packages, old.packages);
  const [a, b, retry] = await Promise.all([
    Promise.resolve().then(() => act('final')),
    Promise.resolve().then(() => act('final', sale('invoice-request-2'))),
    Promise.resolve().then(() => act('final')),
  ]);
  assert.equal(a.invoice.number, 1);
  assert.equal(b.invoice.number, 2);
  assert.deepEqual(retry.invoice, a.invoice);
  const after = read();
  assert.equal(after.invoices.length, 3);
  assert.equal(after.reminders.length, 2);
  assert.equal(after.payments.length, 3);
  assert.deepEqual(after.packages.find(row => row.id === 8), old.packages[0]);
  for (const invoice of [a.invoice, b.invoice]) {
    const rows = after.packages.filter(row => row.invoice_id === invoice.id);
    assert.equal(rows.reduce((sum, row) => sum + row.total_amount, 0), invoice.total_amount);
    assert.equal(invoice.lines[0].name, 'Product');
  }
});

test('failure writing a reminder rolls back sales, receipts and the invoice number', t => {
  const { act, db, read } = fixture(t);
  db.exec(`CREATE TRIGGER fail_reminder BEFORE INSERT ON workspace_business_rows
    WHEN NEW.collection_key='reminders' BEGIN SELECT RAISE(ABORT, 'test_failure'); END`);
  assert.throws(() => act('final'), /test_failure/);
  assert.deepEqual(read().packages, base.packages);
  assert.deepEqual(read().payments, base.payments);
  assert.equal((read().invoices || []).length, 0);
  db.exec('DROP TRIGGER fail_reminder');
  assert.equal(act('final').invoice.number, 1);
});

test('voiding detaches cash and pending cheques, closes the reminder and protects against old saves', t => {
  const { act, db, read } = fixture(t);
  const invoice = act('final').invoice;
  const current = read();
  current.payments.push({ id: 100, student_id: 1, package_id: invoice.package_ids[1], amount: 0,
    cheque: { status: 0, amount: 35, due: '1405/10/12' } });
  writeWorkspaceDocument(db, workspace, current);
  assert.throws(() => act('void', { id: invoice.id, reason: 'Correction', receipt_revision: '[]' }), /invoice_receipts_changed/);
  const preview = act('preview', { id: invoice.id });
  assert.equal(preview.receipts.length, 2);
  assert.equal(preview.receipts.find(row => row.id === 100).cheque.amount, 35);
  const { invoice: voided } = act('void', { id: invoice.id, reason: 'Correction', receipt_revision: preview.receipt_revision });
  const after = read();
  assert.equal(voided.status, 'void');
  assert.equal(voided.detached_receipts.length, 2);
  assert.deepEqual(voided.lines, invoice.lines);
  assert.deepEqual(after.packages, base.packages);
  assert.equal(after.reminders[0].done, true);
  assert.equal(after.payments.find(row => row.id === 100).package_id, null);
  assert.equal(after.payments.find(row => row.id === 100).cheque.status, 0);
  assert.equal(after.payments.find(row => row.invoice_id === invoice.id).amount, 20);
  assert.ok(after._deletedItems.packages[invoice.package_ids[0]]);
  const restored = protectInvoiceRows(after, structuredClone(current));
  assert.equal(restored.invoices[0].status, 'void');
  assert.equal(restored.packages.length, 1);
  assert.equal(restored.payments.find(row => row.id === 100).package_id, null);
});

test('old clients cannot modify, remove or resurrect finalized rows and restoring does not rewind numbering', t => {
  const { act, db, read } = fixture(t);
  const invoice = act('final').invoice;
  const current = read();
  const old = { ...structuredClone(base), _deletedItems: { packages: { [invoice.package_ids[0]]: 'old' } } };
  old.packages.push({ id: invoice.package_ids[0], total_amount: 1 }, { id: 777, invoice_id: invoice.id });
  protectInvoiceRows(current, old);
  assert.equal(old.invoices[0].id, invoice.id);
  assert.deepEqual(old.packages.filter(row => row.invoice_id === invoice.id), current.packages.filter(row => row.invoice_id === invoice.id));
  assert.equal(old._deletedItems.packages[invoice.package_ids[0]], undefined);
  writeWorkspaceDocument(db, workspace, old, { replaceBusinessCollections: ['invoices', 'packages'] });
  assert.equal(act('final', sale('invoice-request-2')).invoice.number, 2);
});

test('invoice transactions require the optional module on the server', t => {
  const { act, db, read } = fixture(t);
  const data = read();
  data.meta.modules = {};
  writeWorkspaceDocument(db, workspace, data);
  assert.throws(() => act('final'), { status: 403, message: 'invoice_module_disabled' });
});

test('HTTP invoice actions enforce team access, serialize concurrent requests and ignore legacy row edits', async t => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { once } = require('node:events');
  const express = require('express');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-invoice-test-'));
  process.env.DB_PATH = path.join(tmp, 'invoices.db');
  process.env.JWT_SECRET = 'invoice-tests-only';
  process.env.NODE_ENV = 'test';
  const db = require('../config/database');
  const schema = fs.readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8');
  db.exec(schema);
  require('../utils/todoAuditStore').initTodoAuditStore(db);
  const routes = require('../routes/data');
  const { sign } = require('../utils/jwt');
  const app = express();
  app.use(express.json());
  app.use('/api/data', routes);
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await require('../utils/documentStoreThread').shutdownDocumentStoreWorkers();
    db.close();
    fs.unlinkSync(process.env.DB_PATH);
    fs.rmdirSync(tmp);
  });
  await once(server, 'listening');

  const members = [
    { id: 'can-sell', email: 'invoice-seller@example.test', permissions: ['payments'] },
    { id: 'cannot-sell', email: 'invoice-staff@example.test', permissions: ['sessions'] },
  ];
  const insertAccount = db.prepare('INSERT INTO accounts (id,email,password,name) VALUES (?,?,?,?)');
  insertAccount.run(workspace, 'invoice-owner@example.test', '-', 'Owner');
  const insertGrant = db.prepare(`INSERT INTO team_access_grants
    (owner_account_id,workspace_id,member_email,status,permissions) VALUES (?, 'default', ?, 'active', ?)`);
  for (const member of members) {
    insertAccount.run(member.id, member.email, '-', member.id);
    insertGrant.run(workspace, member.email, JSON.stringify(member.permissions));
  }
  writeWorkspaceDocument(db, workspace, { ...base, team_members: members.map(row => ({ ...row, status: 'active' })) });

  const { saveVersionSnapshotParts } = require('../utils/versionSnapshots');
  assert.equal(saveVersionSnapshotParts(db, workspace, { force: true }), true);
  const oldVersion = db.prepare('SELECT max(id) AS id FROM user_data_versions WHERE account_id=?').get(workspace).id;

  const request = async (id, suffix, method, body) => {
    const url = `http://127.0.0.1:${server.address().port}/api/data/${workspace}${suffix}`;
    const res = await fetch(url, { method, headers: { authorization: 'Bearer ' + sign({ id }),
      'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const bodyText = await res.text();
    assert.match(res.headers.get("content-type") || "", /application\/json/, bodyText);
    return { status: res.status, data: JSON.parse(bodyText) };
  };
  const submit = (id, fields = sale()) => request(id, '/invoice-actions', 'POST', { ...fields, action: 'final' });
  assert.equal((await submit('cannot-sell')).status, 403);
  const results = await Promise.all([submit('can-sell'), submit('can-sell'), submit(workspace, sale('invoice-request-2'))]);
  assert.deepEqual(results.map(result => result.status), [200, 200, 200]);
  assert.equal(results[0].data.invoice.number, results[1].data.invoice.number);
  assert.notEqual(results[0].data.invoice.number, results[2].data.invoice.number);
  const invoice = results[0].data.invoice;
  assert.equal((await request('can-sell', '/invoice-actions', 'POST', { action: 'void', id: invoice.id })).status, 403);

  const loaded = loadWorkspaceDocument(db, workspace);
  const changedId = invoice.package_ids[0];
  const deletedId = invoice.package_ids[1];
  const delta = await request(workspace, '/delta', 'POST', {
    base_etag: loaded.etag,
    collections: { packages: { upsert: [{ id: changedId, total_amount: 1 }], delete: [deletedId] } },
    scalars: { _lastSaved: Date.now() },
  });
  assert.equal(delta.status, 200, JSON.stringify(delta.data));
  const after = loadWorkspaceDocument(db, workspace).data;
  assert.deepEqual(after.packages, loaded.data.packages);
  assert.equal(after.invoices.length, 2);
  const restore = await request(workspace, '/versions/' + oldVersion + '/restore', 'POST');
  assert.equal(restore.status, 200, JSON.stringify(restore.data));
  const following = await submit(workspace, sale('invoice-request-3'));
  assert.equal(following.status, 200, JSON.stringify(following.data));
  assert.equal(following.data.invoice.number, 3);
});

test('server-signed invoice backup restores numbers and rejects edited invoice rows', t => {
  const { db, act } = fixture(t);
  const { collectAccountAppBackup, restoreAccountAppBackup } = require('../utils/userBackup');
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'invoice-backup-test-secret';
  t.after(() => {
    if (oldSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = oldSecret;
  });
  db.exec(`CREATE TABLE account_workspaces (
    owner_account_id TEXT NOT NULL, workspace_id TEXT NOT NULL, name TEXT NOT NULL,
    created_at TEXT, updated_at TEXT, PRIMARY KEY (owner_account_id, workspace_id)
  )`);
  act('final');
  const backup = collectAccountAppBackup(db, { id: workspace });
  const cleanDb = new Database(':memory:');
  const changedDb = new Database(':memory:');
  t.after(() => { cleanDb.close(); changedDb.close(); });
  restoreAccountAppBackup(cleanDb, workspace, backup);
  const restored = loadWorkspaceDocument(cleanDb, workspace).data;
  assert.equal(restored.invoices[0].number, 1);
  assert.equal(transactInvoice(cleanDb, workspace, 'owner', 'final', sale('invoice-request-2')).invoice.number, 2);

  const edited = structuredClone(backup);
  edited.workspaces[0].data.invoices[0].total_amount = 1;
  restoreAccountAppBackup(changedDb, workspace, edited);
  assert.deepEqual(loadWorkspaceDocument(changedDb, workspace).data.invoices, []);
});

test('finalization wins over an existing draft with a future client timestamp', t => {
  const { db, act, read } = fixture(t);
  const data = read();
  data.invoices = [{ ...sale(), status: 'draft', updated_at: '2099-01-01T00:00:00.000Z' }];
  writeWorkspaceDocument(db, workspace, data);
  assert.equal(act('final').invoice.number, 1);
  assert.equal(read().invoices.find(row => row.id === sale().id).status, 'final');
  assert.equal(act('final').invoice.number, 1);
});

test('legacy staging balances are identical after storing a draft and issuing a quote', t => {
  const { partyBalances } = require('../scripts/staging-balances');
  const { fixture: seed } = require('../scripts/seed-staging');
  const { db, read, act } = fixture(t);
  const data = seed();
  const before = partyBalances(data, 14050924);
  data.invoices = [{ ...sale(), status: 'draft' }];
  writeWorkspaceDocument(db, workspace, data);
  act('quote', { ...sale('invoice-request-2'), initial_payment: 0 });
  assert.deepEqual(partyBalances(read(), 14050924), before);
});

test('a quote converts once, retains its number and links to the separately numbered reviewed sale', t => {
  const { act, read } = fixture(t);
  const quote = act('quote', { ...sale('invoice-quote-101'), initial_payment: 0 }).invoice;
  const reviewed = { ...sale('invoice-convert-a'), source_quote_id: quote.id, initial_payment: 0,
    lines: [{ type_id: 1, quantity: 2, unit_price: 130 }], discount: 10 };
  const final = act('final', reviewed).invoice;
  assert.equal(final.number, 1);
  assert.equal(final.total_amount, 250);
  assert.equal(final.source_quote_id, quote.id);
  assert.equal(act('final', reviewed).invoice.id, final.id);
  assert.equal(act('final', { ...reviewed, id: 'invoice-convert-b' }).invoice.id, final.id);
  const source = read().invoices.find(row => row.id === quote.id);
  assert.equal(source.status, 'quote');
  assert.equal(source.number, quote.number);
  assert.equal(source.converted_invoice_id, final.id);
  assert.equal(act('final', sale('invoice-request-next')).invoice.number, 2);
});

test('initial receipt uses optional same-currency account and allocates in package order', t => {
  const { act, read } = fixture(t);
  const input = { ...sale(), initial_payment: 150, account_id: '', payment_method: 'کارت' };
  assert.throws(() => act('final', { ...input, account_id: 99 }), /invalid_invoice_account/);
  assert.throws(() => act('final', { ...input, account_id: 1, currency: 'USD' }), /invalid_invoice_account/);
  assert.throws(() => act('final', { ...input, payment_method: 'چک' }), /invalid_invoice_payment_method/);
  const { invoice } = act('final', input);
  const allocations = read().payments.filter(row => row.invoice_id === invoice.id);
  assert.deepEqual(allocations.map(row => [row.package_id, row.amount, row.account_id, row.method]),
    [[invoice.package_ids[0], 100, null, 'کارت'], [invoice.package_ids[1], 50, null, 'کارت']]);
});
