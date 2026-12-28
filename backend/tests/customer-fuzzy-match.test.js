const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../../app-ai.js'), 'utf8');
const match = vm.runInNewContext(source.slice(source.indexOf('function _matchCustomerFuzzy'),
  source.indexOf('async function applyInvoiceVoice')) + '_matchCustomerFuzzy');

test('voice typo with parenthetical surname', () => {
  const student = { name: 'محمد', lname: 'علافیان (نوبریان)' };
  assert.equal(match('محمد علوفیان', [student]).winner, student);
});

test('phonetic match and direct priority', () => {
  const student = { label: 'صفري (۱۲)' };
  const direct = { label: 'سفری' };
  assert.equal(match('سفری', [student]).winner, student);
  assert.equal(match('سفری', [student, direct]).winner, direct);
});

test('duplicate and nearby names require selection', () => {
  for (const names of [['صفری', 'صفری'], ['صفری', 'سفاری']]) {
    const result = match('سفری', names.map(name => ({ name })));
    assert.equal(result.winner, null);
    assert.equal(result.suggestions.length, 2);
  }
});

test('moderate similarity only suggests', () => {
  const student = { name: 'احمدی' };
  const result = match('احمدی', [{ name: 'احمدی' }, student]);
  assert.equal(result.winner, null);
  const moderate = match('احمری', [{ name: 'احمدن' }]);
  assert.equal(moderate.winner, null);
  assert.equal(moderate.suggestions.length, 1);
});

test('unrelated or empty query', () => {
  for (const query of ['کاظمی', '۱۲۳']) {
    const result = match(query, [{ name: 'صفری' }]);
    assert.equal(result.winner, null);
    assert.equal(result.suggestions.length, 0);
  }
});
