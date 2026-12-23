const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = name => readFileSync(resolve(__dirname, '../..', name), 'utf8').replace(/\r\n/g, '\n');
const source = read('app.js').match(/^function _tpOncePerForm\(.*?\n\}/ms)[0];

function setup() {
  const makeForm = () => {
    const button = { disabled: false, innerHTML: 'ثبت', set textContent(value) { this.innerHTML = value; } };
    return { button, querySelectorAll: () => [button] };
  };
  const state = { form: makeForm() };
  const runtime = vm.createContext({ document: { getElementById: () => state.form } });
  vm.runInContext(source, runtime);
  return { state, makeForm, once: runtime._tpOncePerForm };
}

test('a second tap while the same form is saving adds nothing', async () => {
  const { state, makeForm, once } = setup();
  let runs = 0;
  let finish;
  const save = once(() => { runs++; return new Promise(done => { finish = done; }); });
  const first = save();
  await save();
  assert.equal(runs, 1);
  assert.equal(state.form.button.disabled, true);
  finish();
  await first;

  state.form = makeForm();
  const next = save();
  assert.equal(runs, 2);
  finish();
  await next;
});

test('the button comes back after a rejected or failed save', async () => {
  const { state, once } = setup();
  let runs = 0;
  const save = once(async () => { runs++; if (runs === 1) throw new Error('x'); });
  await assert.rejects(save());
  assert.equal(state.form.button.disabled, false);
  assert.equal(state.form.button.innerHTML, 'ثبت');
  await save();
  assert.equal(runs, 2);
});

test('every money form that waits for sync uses the lock', () => {
  for (const [file, names] of Object.entries({
    'app.js': ['savePayment'],
    'app-finance.js': ['saveGeneralPayment'],
    'app-suppliers.js': ['saveSupplierPurchase', 'saveSupplierPayment', 'saveSupplierForm'],
  })) for (const name of names) assert.ok(read(file).includes(`\n${name} = _tpOncePerForm(${name});\n`), name);
});
