// مرجوعی و تعویض فروش تکی: برگشت موجودی، استرداد نقدی/بانکی، اعتبار و تعویض با کالای جایگزین
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const appSrc = read('app.js');
const financeSrc = read('app-finance.js');
const cssSrc = read('app.css');

const extractFn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `function ${name} not found`);
  return source.slice(start, source.indexOf('\n}', start) + 2);
};

test('_computeSaleReturnPlan calculates full and partial return amounts and quantities accurately', () => {
  const ctx = vm.createContext({
    _packageQuantity: pkg => Math.max(1, Number(pkg.quantity || 1)),
    enDigits: s => String(s || '').replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))),
  });
  vm.runInContext(extractFn(appSrc, '_computeSaleReturnPlan'), ctx);

  // Full return of 1 belt at 500,000
  const p1 = ctx._computeSaleReturnPlan({ id: 1, quantity: 1, unit_price: 500000, total_amount: 500000 }, '1', 'exchange');
  assert.equal(p1.fullReturn, true);
  assert.equal(p1.returnQty, 1);
  assert.equal(p1.remainingQty, 0);
  assert.equal(p1.refundAmount, 500000);
  assert.equal(p1.remainingTotal, 0);

  // Partial return of 1 out of 3 belts at 400,000
  const p2 = ctx._computeSaleReturnPlan({ id: 2, quantity: 3, unit_price: 400000, total_amount: 1200000 }, '۱', 'refund');
  assert.equal(p2.fullReturn, false);
  assert.equal(p2.returnQty, 1);
  assert.equal(p2.remainingQty, 2);
  assert.equal(p2.refundAmount, 400000);
  assert.equal(p2.remainingTotal, 800000);

  // Invalid 0 qty returns null
  assert.equal(ctx._computeSaleReturnPlan({ id: 3, quantity: 2, unit_price: 100, total_amount: 200 }, '0', 'credit'), null);
});

test('saveSaleReturn handles exchange (opens new sale), refund (negative payment on account), and partial return (updates package)', async () => {
  const log = [];
  const makeCtx = ({ pkg, qty, mode, accountId = '10', method = 'کارت‌به‌کارت', staff = false }) => {
    const db = { packages: [pkg], package_types: [{ id: 5, label: 'کمربند ایمنی دو قلاب', track_stock: true }] };
    const ctx = vm.createContext({
      _db: db, _teamAccessSession: () => staff ? { permissions: ['payments'] } : null,
      allStudents: [],
      currentPage: 'payments',
      window: {
        api: {
          packages: {
            delete: async id => { log.push(['deletePkg', id]); return { ok: true }; },
            update: async p => { log.push(['updatePkg', p.id, p.quantity, p.total_amount]); return { ok: true }; },
          },
          payments: {
            add: async p => { log.push(['addPay', p.student_id, p.amount, p.account_id, p.method]); return { ok: true }; },
          },
          students: { getAll: async () => [] },
        },
      },
      document: {
        getElementById: id => {
          if (id === 'ret-qty') return { value: String(qty) };
          if (id === 'ret-reason') return { value: 'سایز نامناسب' };
          if (id === 'ret-method') return { value: method };
          if (id === 'ret-account') return { value: accountId };
          return null;
        },
        querySelector: sel => sel === 'input[name="ret-mode"]:checked' ? { value: mode } : null,
      },
      _packageQuantity: p => Math.max(1, Number(p.quantity || 1)),
      enDigits: s => String(s || ''),
      _moneyCurrency: c => c || 'تومان',
      todayJalali: () => [1405, 10, 5],
      formatJalali: (y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`,
      fa: String,
      fmt: String,
      closeModal: () => log.push(['close']),
      showToast: (msg, kind) => log.push(['toast', kind, msg]),
      renderPayments: async () => log.push(['renderPayments']),
      openNewPurchase: async (sid, preset) => log.push(['openNewPurchase', sid, preset.note]),
    });
    vm.runInContext([
      extractFn(appSrc, '_canRefundMoney'),
      extractFn(appSrc, '_computeSaleReturnPlan'),
      extractFn(appSrc, 'saveSaleReturn'),
    ].join('\n'), ctx);
    return ctx;
  };

  // 1) Exchange mode: full return deletes package and opens openNewPurchase for replacement
  log.length = 0;
  const c1 = makeCtx({ pkg: { id: 101, student_id: 9, type_id: 5, quantity: 1, unit_price: 500000, total_amount: 500000 }, qty: 1, mode: 'exchange' });
  await c1.saveSaleReturn(101);
  assert.deepEqual(log[0], ['deletePkg', 101]);
  assert.equal(log.some(r => r[0] === 'addPay'), false);
  assert.equal(log.some(r => r[0] === 'openNewPurchase' && r[1] === 9), true);

  // 2) Refund mode: partial return updates package AND adds negative payment on chosen account
  log.length = 0;
  const c2 = makeCtx({ pkg: { id: 102, student_id: 9, type_id: 5, quantity: 3, unit_price: 400000, total_amount: 1200000 }, qty: 1, mode: 'refund', accountId: '10', method: 'نقدی' });
  await c2.saveSaleReturn(102);
  assert.deepEqual(log[0], ['updatePkg', 102, 2, 800000]);
  assert.deepEqual(log[1], ['addPay', 9, -400000, '10', 'نقدی']);
  assert.equal(log.some(r => r[0] === 'openNewPurchase'), false);

  // 3) پس دادن پول فقط با مدیر است: برای همکار هیچ چیز عوض نمی‌شود، ولی بستانکاری مجاز است
  const pkg = () => ({ id: 103, student_id: 9, type_id: 5, quantity: 3, unit_price: 400000, total_amount: 1200000 });
  log.length = 0;
  await makeCtx({ pkg: pkg(), qty: 1, mode: 'refund', staff: true }).saveSaleReturn(103);
  assert.deepEqual(log, [['toast', 'error', 'پس دادن پول به مشتری فقط با مدیر است']]);
  log.length = 0;
  await makeCtx({ pkg: pkg(), qty: 1, mode: 'credit', staff: true }).saveSaleReturn(103);
  assert.deepEqual([log[0], log.some(r => r[0] === 'addPay')], [['updatePkg', 103, 2, 800000], false]);
  const form = extractFn(appSrc, 'openSaleReturnModal');
  assert.match(form, /\$\{_canRefundMoney\(\) \? `<label class="sale-ret-mode">\s*<input type="radio" name="ret-mode" value="refund"/);
});

test('sale return/exchange entry points and logical CSS are wired', () => {
  assert.match(financeSrc, /openSaleReturnModal\(/);
  assert.match(appSrc, /openSaleReturnModal\(/);
  assert.match(cssSrc, /\.sale-ret-modes/);
  assert.match(cssSrc, /#ret-refund-account-box\[hidden\]/);
});
