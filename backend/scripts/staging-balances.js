'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { DATA_ROOT, assertSafePath, loadStagingEnv } = require('../config/staging');

const parties = ['students', 'packages', 'payments', 'purchases', 'expenses'];
const jalaliDate = new Intl.DateTimeFormat('en-CA-u-ca-persian', {
  timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
});

function dateKey(value) {
  const parts = String(value || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).match(/\d+/g);
  return parts?.length === 3 ? Number(parts[0]) * 10000 + Number(parts[1]) * 100 + Number(parts[2]) : 0;
}

function todayKey() {
  const parts = Object.fromEntries(jalaliDate.formatToParts().map(({ type, value }) => [type, value]));
  return dateKey([parts.year, parts.month, parts.day].join('/'));
}

function partyBalances(data, asOf) {
  const main = String(data.meta?.mainCurrency || '').trim() || 'تومان';
  const keyed = (rows, key, id) => (rows || []).filter(r => String(r[key]) === String(id));
  const amount = value => Number(value) || 0;
  const balancesFor = (charges, payments, opening, total) => {
    const balances = { [main]: opening };
    for (const [rows, sign, money] of [[charges, 1, total], [payments, -1, r => amount(r.amount)]]) {
      for (const row of rows) {
        const cur = row.currency || main;
        balances[cur] = (balances[cur] || 0) + sign * money(row);
      }
    }
    return Object.fromEntries(Object.entries(balances).sort(([a], [b]) => a.localeCompare(b)));
  };
  return (data.students || []).map(p => {
    const row = { id: String(p.id) };
    if (p.is_client ?? !p.is_supplier) {
      const sales = keyed(data.packages, 'student_id', p.id).filter(pkg => {
        if (![true, 1, '1'].includes(pkg.defer_until_due)) return true;
        const due = dateKey(pkg.charge_date || pkg.payment_due_date || pkg.first_payment_due_date || pkg.due_date_jalali);
        return due > 0 && due <= asOf;
      });
      row.customer = balancesFor(sales, keyed(data.payments, 'student_id', p.id), -amount(p.wallet),
        pkg => amount(pkg.total_amount) + amount(pkg.initial_cost));
    }
    if (p.is_supplier) {
      const expenses = keyed(data.expenses, 'supplier_id', p.id).filter(e => e.source === 'supplier_payment');
      row.supplier = balancesFor(keyed(data.purchases, 'supplier_id', p.id), expenses, 0,
        purchase => {
          const computed = (purchase.items || []).reduce((sum, item) => sum + amount(item.qty) * amount(item.unit_price), 0);
          return computed > 0 ? computed : amount(purchase.total_amount);
        });
    }
    return row;
  }).sort((a, b) => a.id.localeCompare(b.id));
}

function snapshot(db, asOf) {
  // Read the legacy document and current persisted parts without invoking schema or migration helpers.
  const table = name => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  const documents = db.prepare("SELECT account_id,data FROM user_data WHERE account_id != '__admin_settings__' ORDER BY account_id");
  const parts = table('user_data_parts') && db.prepare('SELECT part_key,data FROM user_data_parts WHERE account_id=?');
  const migrated = table('workspace_business_migrations') && db.prepare(
    'SELECT 1 FROM workspace_business_migrations WHERE storage_key=? AND collection_key=?');
  const rows = migrated && db.prepare(
    'SELECT payload FROM workspace_business_rows WHERE storage_key=? AND collection_key=? ORDER BY date_key,row_id');
  const workspaces = db.transaction(() => documents.all().map(doc => {
    const data = JSON.parse(doc.data || '{}');
    for (const part of parts ? parts.all(doc.account_id) : []) {
      if (part.part_key === '__scalars__') Object.assign(data, JSON.parse(part.data));
      if (parties.includes(part.part_key)) data[part.part_key] = JSON.parse(part.data);
    }
    for (const key of parties) {
      if (migrated && migrated.get(doc.account_id, key)) {
        data[key] = rows.all(doc.account_id, key).map(row => JSON.parse(row.payload));
      }
    }
    return { workspace: doc.account_id, parties: partyBalances(data, asOf) };
  }))();
  return { asOf, workspaces };
}

function main() {
  const { DB_PATH } = loadStagingEnv();
  const [mode, name = 'balance-baseline.json'] = process.argv.slice(2);
  if (!['capture', 'compare'].includes(mode) || !/^[a-z0-9][a-z0-9_-]*\.json$/i.test(name)) {
    throw new Error('Use staging-balances.js capture|compare [report.json]');
  }
  const report = assertSafePath(path.join(DATA_ROOT, name));
  const before = mode === 'compare' ? JSON.parse(fs.readFileSync(report, 'utf8')) : null;
  const db = new Database(DB_PATH, { readonly: true, fileMustExist: true });
  try {
    const after = snapshot(db, before?.asOf ?? todayKey());
    if (before) assert.deepEqual(after, before, 'Staging party balances changed');
    else fs.writeFileSync(report, JSON.stringify(after, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  } finally { db.close(); }
  console.log(mode === 'capture' ? 'Saved staging balances.' : 'Staging party balances match.');
}

if (require.main === module) main();
module.exports = { partyBalances, snapshot };
