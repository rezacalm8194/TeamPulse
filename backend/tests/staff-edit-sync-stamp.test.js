const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { applyDocumentPatch } = require('../utils/documentPatch');

const source = fs.readFileSync(path.resolve(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const stamp = source.match(/function _stampStaffEdit\(row\) \{[\s\S]*?\n\}/)[0];
const start = source.indexOf('\n  staff: {\n');
const end = source.indexOf('\n  instructions: {\n', start);
assert.ok(start > 0 && end > start);

const created = '2026-08-05T18:07:30.315Z';
function seed() {
  return {
    staff: [{ id: 6, name: 'الف', lname: 'ب', salary: 20, roles: [], created_at: created }],
    staff_roles: [], staff_payments: [], staff_role_entries: [],
    staff_reminders: [{ id: 3, staff_id: 6, due_date_jalali: '1405/10/04', repeat_months: 1, amount: 20, done: false, created_at: created }],
    staff_adjustments: [{ id: 2, staff_id: 6, type: 'bonus', amount: 5, created_at: created }],
    staff_monthly: [{ id: 9, staff_id: 6, jy: 1405, jm: 8, total: 20, paid: true, created_at: created }],
  };
}
function client() {
  const sb = {
    _db: seed(), _P: value => value, _save() {}, _forceNextServerSync() {}, _recordDeletedItems() {},
    _formatJalali: (...p) => p.join('/'), _todayJalali: () => [1405, 10, 1],
    _jalaliParse: d => String(d).split('/').map(Number), _addMonths: (y, m, d, n) => [y, m + n, d],
    _tpPhoneCanonical: v => v || '', _staffRolePayTotal: () => 0,
  };
  vm.createContext(sb);
  vm.runInContext(`${stamp}\nvar api = {${source.slice(start, end)}\n};`, sb);
  return sb;
}
// What the server keeps after this device uploads the rows.
function upload(server, sb, key) {
  const upsert = JSON.parse(JSON.stringify(sb._db[key]));
  return applyDocumentPatch(server, { collections: { [key]: { upsert, delete: [] } } })[key];
}

test('ended cooperation is stored by the server and survives adding a new person', () => {
  const sb = client();
  sb.api.staff.setActive({ id: 6, active: false });
  sb._db.staff.push({ id: 7, name: 'تازه', created_at: new Date().toISOString() });
  const stored = upload(seed(), sb, 'staff');
  assert.equal(stored.length, 2);
  assert.equal(stored[0].is_active, false);
  assert.equal(stored[0].ended_at, '1405/10/1');
});

test('editing salary, reminder, adjustment and payroll month reaches the server', () => {
  const sb = client();
  sb.api.staff.update({ id: 6, name: 'الف', salary: 35, repeat_months: 1 });
  assert.equal(upload(seed(), sb, 'staff')[0].salary, 35);
  assert.equal(upload(seed(), sb, 'staff_reminders')[0].amount, 35);
  sb.api.staffAdjustments.update({ id: 2, amount: 8 });
  assert.equal(upload(seed(), sb, 'staff_adjustments')[0].amount, 8);
  sb.api.staffMonthly.updateMonth({ id: 9, jy: 1405, jm: 7 });
  assert.equal(upload(seed(), sb, 'staff_monthly')[0].jm, 7);
});

test('an old copy on another device cannot undo the ended state', () => {
  const sb = client();
  sb.api.staff.setActive({ id: 6, active: false });
  const server = { ...seed(), staff: upload(seed(), sb, 'staff') };
  assert.equal(upload(server, client(), 'staff')[0].is_active, false);
});
