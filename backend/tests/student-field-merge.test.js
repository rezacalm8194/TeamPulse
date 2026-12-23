const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { mergeStudentRows, mergeIncomingStudent, clampFieldTimes } = require('../utils/studentMerge');
const { applyDocumentPatch } = require('../utils/documentPatch');

const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const block = app.slice(app.indexOf('function _mergeStudentRows('), app.indexOf('function _mergeIdList('));
const client = new Function('_cloneData', '_tpLocalEditTime',
  block + '\nreturn { merge: _mergeStudentRows, before: _studentBeforeEdit, stamp: _stampStudentEdit };'
)(value => JSON.parse(JSON.stringify(value)), ms => ms);

const at = second => new Date(Date.UTC(2026, 11, 23, 4, 0, second)).toISOString();
const ms = second => Date.parse(at(second));
const base = { id: 1, name: 'مینا', phone: '0912', note: '', archive_data: { شهر: 'تهران' }, updated_at: at(0) };
const edit = (row, second, change) => ({ ...row, ...change, updated_at: at(second),
  field_times: { ...(row.field_times || {}), ...Object.fromEntries(Object.keys(change).map(key => [key, ms(second)])) } });

test('app and server use the same merge', () => {
  const server = fs.readFileSync(path.join(__dirname, '../utils/studentMerge.js'), 'utf8').replace(/\r\n/g, '\n');
  const body = server.slice(server.indexOf('function mergeStudentRows('), server.indexOf('// A device with a clock')).trim();
  assert.ok(block.startsWith(body.replace('function mergeStudentRows', 'function _mergeStudentRows')));
});

test('edits of different fields both stay, in either order', () => {
  const a = edit(base, 1, { phone: '0935' });
  const b = edit(base, 2, { note: 'تماس گرفت' });
  for (const merged of [mergeStudentRows(a, b), mergeStudentRows(b, a), client.merge(a, b)]) {
    assert.equal(merged.phone, '0935');
    assert.equal(merged.note, 'تماس گرفت');
    assert.ok(merged.updated_at > at(2), 'every device must accept the merged row');
  }
  assert.deepEqual(mergeStudentRows(a, b), mergeStudentRows(b, a));
});

test('merging again changes nothing', () => {
  const a = edit(base, 1, { phone: '0935' });
  const merged = mergeStudentRows(a, edit(base, 2, { note: 'x' }));
  assert.equal(mergeStudentRows(a, merged), merged);
  assert.equal(mergeStudentRows(merged, merged), merged);
});

test('the later edit of the same field wins, also when it empties the field', () => {
  const merged = mergeStudentRows(edit(base, 5, { phone: '' }), edit(base, 3, { phone: '0935' }));
  assert.equal(merged.phone, '');
});

test('rows without field times keep the old rule: the newer row wins', () => {
  assert.equal(mergeStudentRows({ ...base, note: 'old' }, { ...base, note: 'new', updated_at: at(9) }).note, 'new');
});

test('custom columns merge one by one and contact history keeps both calls', () => {
  const a = { ...base, archive_data: { شهر: 'قم' }, contact_history: [{ type: 'call', at: at(1) }], field_times: { 'archive_data.شهر': ms(1) }, updated_at: at(1) };
  const b = { ...base, archive_data: { شهر: 'تهران', سن: '۳۰' }, contact_history: [{ type: 'call', at: at(2) }], field_times: { 'archive_data.سن': ms(2) }, updated_at: at(2) };
  const merged = mergeStudentRows(a, b);
  assert.deepEqual(merged.archive_data, { شهر: 'قم', سن: '۳۰' });
  assert.deepEqual(merged.contact_history.map(row => row.at), [at(2), at(1)]);
});

test('the server merges an offline edit that arrives late', () => {
  const stored = edit(base, 9, { note: 'جدید' });
  const next = applyDocumentPatch({ students: [stored] }, { collections: { students: { upsert: [edit(base, 4, { phone: '0935' })] } } });
  assert.equal(next.students[0].phone, '0935');
  assert.equal(next.students[0].note, 'جدید');
});

test('a clock far ahead cannot block later edits', () => {
  const ahead = clampFieldTimes({ id: 1, field_times: { phone: Date.now() + 1e9, note: 5 } });
  assert.ok(ahead.field_times.phone <= Date.now());
  assert.equal(ahead.field_times.note, 5);
  assert.equal('field_times' in clampFieldTimes({ id: 1, field_times: 'x' }), false);
  assert.equal(mergeIncomingStudent(null, base), base);
});

test('an edit stamps only the fields it really changed', () => {
  const row = { ...base, email: undefined, wallet: 5 };
  const before = client.before(row);
  Object.assign(row, { phone: '0935', email: '', wallet: 9, archive_data: { شهر: 'تهران', سن: '۳۰' } });
  client.stamp(row, before);
  assert.deepEqual(Object.keys(row.field_times).sort(), ['archive_data.سن', 'phone']);
});

test('saving the customer form keeps purchases it does not show', () => {
  const cut = name => app.slice(app.indexOf('function ' + name + '('), app.indexOf('\n}', app.indexOf('function ' + name + '(')) + 2);
  const run = (rows, start, now) => new Function('_db', 'collectPackagesFromForm',
    cut('_studentFormPackages') + '\nreturn _studentFormPackages;')({ packages: rows }, () => now)({ id: 1 }, start);
  const rows = [
    { id: 10, student_id: 1, type_id: 5 }, { id: 11, student_id: 1, type_id: 5 },
    { id: 12, student_id: 1, type_id: 6 }, { id: 13, student_id: 2, type_id: 5 },
  ];
  // Purchase 12 was added by a colleague after the form was opened.
  const start = { packages: [{ type_id: 5, total_amount: 100 }], packageIds: ['10', '11'], shown: { 5: 10 } };
  assert.deepEqual(run(rows, start, [{ type_id: 5, total_amount: 100 }]), { packages: [], keep_package_ids: [10, 11, 12] });
  const edited = run(rows, start, [{ type_id: 5, total_amount: 150 }]);
  assert.equal(edited.packages[0].id, 10);
  assert.deepEqual(edited.keep_package_ids, [10, 11, 12]);
  assert.deepEqual(run(rows, start, []).keep_package_ids, [12]);
});
