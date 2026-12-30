const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '../..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const cut = name => {
  const at = app.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.ok(at >= 0, name);
  return app.slice(at, app.indexOf('\n}', at) + 2);
};
const people = new Function('_db', '_sbUser', app.match(/^function enDigits\(.*$/m)[0] + '\n'
  + ['_tpPhoneCanonical', '_tpPhoneCanonicalOne', '_tpPhoneList', '_tpPeopleWithPhone'].map(cut).join('\n')
  + '\nreturn _tpPeopleWithPhone;')({ students: [
  { id: 1, name: 'مینا', phone: '09121234567' },
  { id: 2, name: 'سرنخ', phone: '09350000000، 09360000000', archived: true },
  { id: 3, name: 'بی‌شماره', phone: '' },
] }, null);

test('the same number is found however it is written, but never on the row itself', async () => {
  const ids = async (phone, except) => (await people(phone, except)).map(row => row.id);
  assert.deepEqual(await ids('+98 912 123 4567'), [1]);
  assert.deepEqual(await ids('۰۹۱۲۱۲۳۴۵۶۷'), [1]);
  assert.deepEqual(await ids('09360000000'), [2]);
  assert.deepEqual(await ids('09121234567', '1'), []);
  assert.deepEqual(await ids(''), []);
  assert.deepEqual(await ids('09130000001'), []);
});

test('the login page speaks plainly without internet and its logo is a public file', () => {
  assert.doesNotMatch(app, /_authMsg\([^)]*DevTools/);
  const logo = app.match(/^\s*const logo = '<img src="\/([^"]+)"/m)[1];
  assert.ok(require('../utils/staticServing').PUBLIC_STATIC_ROOT_FILES.has(logo), logo);
});
