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
  data.meta.modules = { invoices: false };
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
  const shares = require('../routes/share');
  app.use('/api/share', shares);
  app.get('/share/:token', shares.serveShare);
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
  assert.equal((await request('can-sell', '/invoice-actions', 'POST', { action: 'save-branding', name: 'Staff edit', voice_product_names: false })).status, 403);
  assert.equal((await request('can-sell', '/invoice-actions', 'POST', { action: 'set-next-number', kind: 'final', number: 40 })).status, 403);
  const branding = await request(workspace, '/invoice-actions', 'POST', { action: 'save-branding', name: 'Test store', voice_product_names: false });
  assert.equal(branding.status, 200);
  assert.equal(branding.data.branding.name, 'Test store');
  assert.equal(branding.data.branding.voice_product_names, false);
  const origin = 'http://127.0.0.1:' + server.address().port;
  const share = await fetch(origin + '/api/share', { method: 'POST',
    headers: { authorization: 'Bearer ' + sign({ id: workspace }), 'content-type': 'application/json' },
    body: JSON.stringify({ html: '<p>Public invoice preview</p>', revocable: true }) });
  assert.equal(share.status, 200);
  const { token } = await share.json();
  const publicLink = origin + '/share/' + token;
  const preview = await fetch(publicLink);
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('cache-control'), 'no-store');
  assert.match(preview.headers.get('content-security-policy'), /script-src 'none'/);
  assert.match(await preview.text(), /Public invoice preview/);
  const revoke = id => fetch(origin + '/api/share/' + token, { method: 'DELETE', headers: { authorization: 'Bearer ' + sign({ id }) } });
  assert.equal((await revoke('can-sell')).status, 404);
  assert.equal((await revoke(workspace)).status, 200);
  assert.equal((await fetch(publicLink)).status, 404);
  assert.equal((await submit('cannot-sell')).status, 403);
  const results = await Promise.all([submit('can-sell'), submit('can-sell'), submit(workspace, sale('invoice-request-2'))]);
  assert.deepEqual(results.map(result => result.status), [200, 200, 200]);
  assert.equal(results[0].data.invoice.number, results[1].data.invoice.number);
  assert.notEqual(results[0].data.invoice.number, results[2].data.invoice.number);
  const invoice = results[0].data.invoice;
  assert.equal((await request('can-sell', '/invoice-actions', 'POST', { action: 'void', id: invoice.id })).status, 403);
  // «نسیه است» با دسترسی دریافت مجاز است، ولی سررسیدی که هست عوض نمی‌شود.
  const setDue = id => request(id, '/invoice-actions', 'POST', { action: 'set-due', id: invoice.id, due_date_jalali: '1405/12/01' });
  assert.equal((await setDue('cannot-sell')).status, 403);
  assert.equal((await setDue('can-sell')).status, 409);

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
  act('save-branding', { template: { theme: 'modern', color: '#1d4ed8' } });
  act('final');
  const backup = collectAccountAppBackup(db, { id: workspace });
  const cleanDb = new Database(':memory:');
  const changedDb = new Database(':memory:');
  t.after(() => { cleanDb.close(); changedDb.close(); });
  restoreAccountAppBackup(cleanDb, workspace, backup);
  const restored = loadWorkspaceDocument(cleanDb, workspace).data;
  assert.equal(restored.invoices[0].number, 1);
  assert.equal(restored.invoices[0].branding.template.theme, 'modern');
  assert.equal(transactInvoice(cleanDb, workspace, 'owner', 'branding', {}).branding.template.color, '#1d4ed8');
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
  assert.throws(() => act('final', { ...input, payment_method: 'روش‌نامعتبر' }), /invalid_invoice_payment_method/);
  assert.throws(() => act('final', { ...input, payment_method: 'چک' }), /invalid_invoice_cheque/);
  const { invoice } = act('final', input);
  const allocations = read().payments.filter(row => row.invoice_id === invoice.id);
  assert.deepEqual(allocations.map(row => [row.package_id, row.amount, row.account_id, row.method]),
    [[invoice.package_ids[0], 100, null, 'کارت'], [invoice.package_ids[1], 50, null, 'کارت']]);
});

test('invoice quantity uses localized thousandths, rounds half up and enforces catalog units', t => {
  const { act, db, read } = fixture(t);
  const old = read();
  old.package_types.push({ id: 2, label: 'Cable', unit: 'custom', unit_label: 'm' });
  writeWorkspaceDocument(db, workspace, old);
  const request = { ...sale(), currency: 'USD', initial_payment: 0, account_id: null, discount: 0 };
  assert.throws(() => act('final', { ...request, lines: [{ type_id: 1, unit: 'kg', quantity: '۲٫۵', unit_price: 101 }] }),
    /invalid_invoice_quantity/);
  const { invoice } = act('final', { ...request, lines: [{ type_id: 2, quantity: '٢٫٥٠٠', unit_price: 101 }] });
  assert.equal(invoice.total_amount, 253);
  const row = read().packages.find(packageRow => packageRow.invoice_id === invoice.id);
  assert.deepEqual([row.quantity, row.unit_label, row.total_amount], [2.5, 'm', 253]);
  assert.throws(() => act('final', { ...request, id: 'invoice-bad-quantity', lines: [{ type_id: 2, quantity: '2.5001', unit_price: 101 }] }),
    /invalid_invoice_quantity/);
});

test('server accepts the last day of a leap Esfand and rejects it in a common year', t => {
  const { act } = fixture(t);
  assert.throws(() => act('final', { ...sale(), date_jalali: '1404/12/30', due_date_jalali: '' }), /invalid_invoice_date/);
  const { invoice } = act('final', { ...sale(), date_jalali: '1403/12/30', due_date_jalali: '1404/01/07' });
  assert.equal(invoice.date_jalali, '1403/12/30');
});

test('branding snapshots do not change with settings and repeated logos are stored once per workspace', t => {
  const { db, act, read } = fixture(t);
  const logo = 'data:image/png;base64,iVBORw0KGgo=';
  assert.throws(() => act('save-branding', { card: '123' }), /invalid_invoice_card/);
  assert.throws(() => act('save-branding', { iban: 'GB000000000000000000000000' }), /invalid_invoice_iban/);
  act('save-branding', { name: 'Store A', card: '1234-5678-0000-1111', show_card: false, logo });
  const first = act('final').invoice;
  act('save-branding', { name: 'Store B', logo });
  assert.equal(read().invoices.find(row => row.id === first.id).branding.name, 'Store A');
  assert.equal(db.prepare('SELECT count(*) AS n FROM workspace_invoice_logos').get().n, 1);
  assert.equal(act('logo', { id: first.id }).logo, logo);
  assert.doesNotMatch(JSON.stringify(read()), /data:image/);
});

test('permanent deletion removes only that account\'s invoice branding, logos, counters and public links', t => {
  const { db, act } = fixture(t);
  const { deleteWorkspaceDocumentsForAccount } = require('../utils/documentStore');
  const { hardDeleteAccount } = require('../utils/accountTrash');
  const logo = 'data:image/png;base64,iVBORw0KGgo=';
  for (const key of ['owner::workspace::b', 'other']) {
    writeWorkspaceDocument(db, key, base);
    transactInvoice(db, key, key, 'save-branding', { name: key, logo });
  }
  act('save-branding', { name: 'Store', card: '1234567800001111', logo });
  act('final');
  db.exec(`CREATE TABLE share_pages (token TEXT PRIMARY KEY, html TEXT, created_by TEXT);
    INSERT INTO share_pages VALUES ('a','x','owner'),('b','x','other'),('c','x',NULL);
    CREATE TABLE accounts (id TEXT PRIMARY KEY, email TEXT, deleted_at TEXT);
    INSERT INTO accounts VALUES ('owner','a@example.com',datetime('now')),('other','b@example.com',NULL)`);
  hardDeleteAccount(db, 'owner', { deleteWorkspaceDocumentsForAccount, skipPrePurgeBackup: true });
  for (const table of ['workspace_invoice_branding', 'workspace_invoice_logos']) {
    assert.deepEqual(db.prepare(`SELECT storage_key FROM ${table}`).pluck().all(), ['other'], table);
  }
  assert.equal(db.prepare('SELECT count(*) FROM workspace_invoice_counters').pluck().get(), 0);
  assert.deepEqual(db.prepare('SELECT token FROM share_pages ORDER BY token').pluck().all(), ['b', 'c']);
});

test('split receipt revision, void, late device update and backup preserve the other share', t => {
  const { act, db, read } = fixture(t);
  const a = act('final', { ...sale(), initial_payment: 0 }).invoice;
  const b = act('final', { ...sale('invoice-request-2'), initial_payment: 0 }).invoice;
  const current = read();
  const receipt = { id: 100, student_id: 1, currency: a.currency, package_id: null, amount: 50,
    allocations: [{ invoice_id: a.id, amount: 30 }, { invoice_id: b.id, amount: 15 }] };
  current.payments.push(receipt);
  writeWorkspaceDocument(db, workspace, current);
  const preview = act('preview', { id: a.id });
  assert.equal(preview.receipts[0].detached_amount, 30);

  receipt.allocations[1].amount = 14;
  receipt.updated_at = new Date().toISOString();
  writeWorkspaceDocument(db, workspace, current);
  assert.throws(() => act('void', { id: a.id, reason: 'Correct the invoice', receipt_revision: preview.receipt_revision }),
    { status: 409 });

  const fresh = act('preview', { id: a.id });
  const { invoice } = act('void', { id: a.id, reason: 'Correct the invoice', receipt_revision: fresh.receipt_revision });
  assert.equal(invoice.detached_receipts[0].amount, 30);
  const after = read();
  const saved = after.payments.find(row => row.id === receipt.id);
  assert.equal(saved.amount, 50);
  assert.equal(saved.package_id, null);
  assert.deepEqual(saved.allocations, [{ invoice_id: b.id, amount: 14 }]);

  const { applyDocumentPatch } = require('../utils/documentPatch');
  const stale = { ...structuredClone(receipt), updated_at: '2099-01-01T00:00:00.000Z' };
  const patched = applyDocumentPatch(structuredClone(after), { collections: { payments: { upsert: [stale] } } });
  assert.equal(patched.payments.find(row => row.id === receipt.id).allocations.length, 2);
  const late = protectInvoiceRows(after, patched);
  assert.deepEqual(late.payments.find(row => row.id === receipt.id).allocations, saved.allocations);
  writeWorkspaceDocument(db, workspace, late);
  const { loadRowsPage } = require('../utils/businessStore');
  const page = loadRowsPage(db, workspace, 'payments', { order: 'id_desc', limit: 1 });
  assert.equal(page.items[0].id, receipt.id);
  assert.deepEqual(page.items[0].allocations, saved.allocations);
  const backup = JSON.parse(JSON.stringify(current));
  const { restoreInvoiceRows } = require('../utils/invoices');
  restoreInvoiceRows(db, workspace, after, backup, true);
  assert.deepEqual(backup.payments.find(row => row.id === receipt.id), saved);
});
