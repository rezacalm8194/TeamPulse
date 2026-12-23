const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const cut = name => { const at = app.indexOf('function ' + name + '('); return app.slice(at, app.indexOf('\n}', at) + 2); };
const plain = new Function(app.match(/^function enDigits\(.*$/m)[0] + '\n' + cut('_tpPlainNumber') + '\nreturn _tpPlainNumber;')();

test('Persian, Arabic and grouped numbers become plain digits', () => {
  for (const [typed, want] of [
    ['۵۰۰۰۰', '50000'], ['٥٠٠', '500'], ['50000', '50000'], ['۱٬۲۵۰٬۰۰۰', '1250000'], ['1,250,000 تومان', '1250000'],
    ['۱٫۵', '1.5'], ['۱/۵', '1.5'], ['.5', '0.5'], ['1.2.3', '1.23'], ['', ''], ['سلام', ''], ['-۱۰', '-10'], ['−10', '-10'], ['5-3', '53'],
  ]) assert.equal(plain(typed), want, typed);
  assert.equal(plain('-۱۰', false), '10');
});

test('no form uses a number box that drops Persian digits', () => {
  for (const file of fs.readdirSync(root).filter(name => /^app.*\.js$/.test(name))) {
    // The worksite coordinates are filled by the phone and checked by the browser.
    const boxes = (read(file).match(/<input[^\n]*?type="number"[^\n]*/g) || []).filter(tag => !/name="(lat|lon|radius)"/.test(tag));
    assert.deepEqual(boxes, [], file + ': use type="text" inputmode="decimal" data-num');
  }
});
