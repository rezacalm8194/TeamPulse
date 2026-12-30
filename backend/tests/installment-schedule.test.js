const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildInstallmentSchedule, installmentLedger, installmentDocuments } = require('../../app-allocations');
const { transactInvoice } = require('../utils/invoices');
const { writeWorkspaceDocument, loadWorkspaceDocument } = require('../utils/documentStore');
const Database = require('better-sqlite3');

const options = { first: '1405/10/01', count: 3, intervalDays: 10 };
const shift = (_, days) => '1405/10/' + String(days + 1).padStart(2, '0');
const plan = buildInstallmentSchedule(401, 100, options, shift);
const sale = { id: 8, student_id: 7, total_amount: 401, installments: plan };
const pay = (amount, installment_index) => ({ student_id: 7, package_id: 8, amount, installment_index });
const ledger = (payments, doc = sale) => installmentLedger(doc, payments, '1405/10/05', 'تومان');
const balances = rows => rows.map(row => row.remaining);

test('schedule preserves every unit and rejects invalid terms', () => {
  assert.deepEqual(plan.rows.map(row => row.amount), [101, 100, 100]);
  assert.equal(plan.rows[2].dueDate, '1405/10/21');
  for (const bad of [{ count: 1 }, { count: 37 }, { intervalDays: 0 }, { count: 2.5 }]) {
    assert.equal(buildInstallmentSchedule(401, 100, { ...options, ...bad }, shift), null);
  }
  assert.equal(buildInstallmentSchedule(401, 400, options, shift), null);
});

test('partial, late, selected and bulk payments use the same receipts', () => {
  const payments = [pay(100), pay(40, 2)];
  const rows = ledger(payments);
  assert.deepEqual(balances(rows), [101, 60, 100]);
  assert.deepEqual(rows.map(row => row.status), ['overdue', 'partial', 'waiting']);
  payments.push(pay(161, 1));
  assert.deepEqual(balances(ledger(payments)), [0, 0, 100]);
  payments.push(pay(100, 3));
  assert.ok(ledger(payments).every(row => row.status === 'paid'));
  payments.pop();
  assert.equal(ledger(payments)[2].remaining, 100);
});

test('returns reduce the open balance and void removes the document', () => {
  assert.deepEqual(balances(ledger([pay(100)], { ...sale, total_amount: 250 })), [101, 49, 0]);
  const invoice = { ...sale, package_ids: [8], status: 'final', returns: [{ deducted: 200 }] };
  assert.deepEqual(balances(ledger([pay(100)], invoice)), [101, 0, 0]);
  assert.deepEqual(ledger([], { ...invoice, status: 'void' }), []);
  assert.deepEqual(installmentDocuments({ invoices: [{ ...invoice, status: 'void' }] }), []);
});

test('final invoice stores the server schedule and one standard receipt, enforcing credit', t => {
  const db = new Database(':memory:');
  t.after(() => db.close());
  const data = { meta: { mainCurrency: 'تومان', finance_policy: { credit_limit_mode: 'block' } },
    students: [{ id: 7, name: 'سارا', credit_limit: 300 }], package_types: [{ id: 1, label: 'کالا', unit: 'count' }] };
  writeWorkspaceDocument(db, 'k', data, { replaceAll: true });
  const input = { id: 'installment-invoice-001', student_id: 7, currency: 'تومان', date_jalali: '1405/09/20',
    lines: [{ type_id: 1, quantity: 1, unit_price: 401 }], initial_payment: 100,
    installments: { ...options, initial: 100, rows: [] } };
  const finalize = () => transactInvoice(db, 'k', 'seller', 'final', input, { isStaff: true });
  assert.throws(finalize, /invoice_credit_limit_exceeded/);
  data.students[0].credit_limit = 301;
  writeWorkspaceDocument(db, 'k', data, { replaceAll: true });
  const { invoice } = finalize();
  const saved = loadWorkspaceDocument(db, 'k').data;
  assert.deepEqual(invoice.installments, plan);
  assert.equal(saved.payments.length, 1);
  assert.equal(saved.payments[0].amount, 100);
  assert.deepEqual(balances(ledger(saved.payments, invoice)), [101, 100, 100]);
  assert.equal(saved.reminders?.length || 0, 0);
});

test('forecast counts each open installment once, including a pending cheque and a linked reminder', () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const source = fs.readFileSync(require.resolve('./cash-forecast.test'), 'utf8');
  const setup = vm.runInNewContext(source.slice(0, source.indexOf('const day =')) + '\nsetup',
    { require, __dirname });
  const cheque = { ...pay(0, 2), cheque: { amount: 50, status: 0, due: '1405/10/04' } };
  const { forecast } = setup({ students: [{ id: 7 }], packages: [sale], payments: [pay(100), pay(40, 1), cheque],
    reminders: [{ student_id: 7, package_id: 8, kind: 'payment', amount: 301, due_date_jalali: options.first }] });
  const result = forecast(60);
  assert.deepEqual(Array.from(result.incoming, row => row.amount), [61, 50, 100]);
  assert.equal(result.cheques.length, 1);
});
