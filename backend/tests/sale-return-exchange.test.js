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
      ...require('../../app-allocations'), _pickedReturnSerials: () => [],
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
      _ensureOptionalPart: async () => true, _save() {}, _cloneData: v => JSON.parse(JSON.stringify(v)),
      renderPayments: async () => log.push(['renderPayments']),
      openNewPurchase: async (sid, preset) => log.push(['openNewPurchase', sid, preset.note]),
    });
    vm.runInContext([
      extractFn(appSrc, '_canRefundMoney'),
      extractFn(appSrc, '_computeSaleReturnPlan'),
      extractFn(appSrc, '_addSaleReturn'),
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

// داده واقعی‌تر: api روی همان _db کار می‌کند تا «مرجوعی + لغو = همان قبلی» سنجیده شود.
function returnsApp({ staff = false, confirm = true } = {}) {
  const queue = [], toasts = [], stock = [];
  let mode = 'credit', qty = 1, seq = 500;
  const sale = { id: 1, student_id: 9, type_id: 5, quantity: 3, unit_price: 400, total_amount: 1100, initial_cost: 50, currency: 'تومان', start_date: '1405/10/01', note: 'یادداشت · من', created_at: '2026-12-20T10:00:00Z', sale_group_id: 'g1' };
  const db = {
    students: [{ id: 9, name: 'سارا' }], package_types: [{ id: 5, label: 'کفش', track_stock: true }], packages: [sale], sale_returns: [],
    payments: [{ id: 1, student_id: 9, package_id: 1, amount: 700 }, { id: 2, student_id: 9, package_id: null, amount: 5 }],
    reminders: [{ id: 1, package_id: 1, student_id: 9, amount: 400, done: false }, { id: 2, package_id: 8 }],
  };
  const byId = (key, id) => db[key].find(row => row.id === id);
  const ctx = vm.createContext({
    ...require('../../app-allocations'), _pickedReturnSerials: () => ctx.picked || [],
    window: { api: {
      packages: {
        delete: async id => { db.packages = db.packages.filter(row => row.id !== id); db.reminders = db.reminders.filter(row => row.package_id !== id); },
        update: async p => { Object.assign(byId('packages', p.id), p); },
      },
      payments: {
        add: async p => { const id = ++seq; db.payments.push({ id, student_id: p.student_id, package_id: p.package_id, amount: p.amount }); return { id }; },
        delete: async id => { db.payments = db.payments.filter(row => row.id !== id); },
      },
    } },
    _db: db, currentPage: '', allStudents: db.students, Date, Math, JSON, console,
    document: {
      getElementById: id => ({ 'ret-qty': { value: String(qty) }, 'ret-reason': { value: 'سایز · کوچک' }, 'ret-method': { value: 'نقدی' }, 'ret-account': { value: '10' } })[id] || null,
      querySelector: () => ({ value: mode }),
    },
    _packageQuantity: p => Math.max(1, Number(p.quantity || 1)), enDigits: String, _moneyCurrency: c => c || 'تومان', fa: String, fmt: String, escapeHtml: String,
    todayJalali: () => [1405, 10, 8], formatJalali: (...p) => p.join('/'), studentIsoJalali: v => v.slice(0, 10), DateService: { disp: v => v },
    closeModal() {}, openNewPurchase: async () => {}, openSaleReturns: async () => {}, showToast: (msg, kind) => toasts.push([kind, msg]), tpConfirm: async msg => { ctx.asked = msg; return confirm; },
    _teamAccessSession: () => (staff ? {} : null), _teamPerm: () => true, _ensureOptionalPart: async () => ctx.ready !== false, _ensureFinancePartsFreshForDecision: async () => true,
    _save() {}, _cloneData: v => JSON.parse(JSON.stringify(v)), _nextId: () => ++seq, _enqueueDurableBusinessDelta: (key, row, op) => queue.push([key, row.id, op]),
    _stockLinesFromPackage: row => [{ type_id: row.type_id, qty: -row.quantity }], _stockSyncRef: (...args) => stock.push(args),
  });
  vm.runInContext(['_canRefundMoney', '_computeSaleReturnPlan', 'saveSaleReturn', '_addSaleReturn', '_canCancelSaleReturn', '_resoldSerial', '_saleReturnProblem', '_restoreReturnedSale', 'cancelSaleReturn', '_saleReturnRowHtml']
    .map(name => extractFn(appSrc, name)).join('\n'), ctx);
  return { ctx, db, queue, toasts, stock, view: v => JSON.parse(JSON.stringify(v)),
    giveBack: async (id, n, how) => { qty = n; mode = how; await ctx.saveSaleReturn(id); return db.sale_returns.at(-1); } };
}

test('cancelling a partial return puts quantity, amount, note and the refund back; doing it twice changes nothing', async () => {
  for (const how of ['credit', 'exchange', 'refund']) {
    const { ctx, db, view, giveBack } = returnsApp();
    const before = view(db);
    const entry = await giveBack(1, 2, how);
    assert.deepEqual([db.packages[0].quantity, db.packages[0].total_amount, db.payments.length], [1, 300, how === 'refund' ? 3 : 2]);
    assert.match(db.packages[0].note, /مرجوعی 2 عدد/);
    await ctx.cancelSaleReturn(entry.id);
    const after = view(db);
    assert.deepEqual(after.packages, [{ ...before.packages[0], cancelled_returns: [entry.id] }]);
    assert.deepEqual([after.payments, after.reminders], [before.payments, before.reminders]);
    assert.ok(after.sale_returns[0].cancelled_at);
    assert.match(ctx.asked, how === 'refund' ? /استرداد 800/ : /به حساب مشتری برمی‌گردد/);
    await ctx.cancelSaleReturn(entry.id);
    assert.deepEqual(view(db), after);
  }
});

test('cancelling a full return brings the sale back under a new number with its receipts, reminder, stock and earlier returns', async () => {
  const { ctx, db, view, queue, stock, toasts, giveBack } = returnsApp();
  const before = view(db);
  const first = await giveBack(1, 1, 'credit');
  const second = await giveBack(1, 2, 'refund');
  assert.deepEqual([db.packages.length, second.full, second.amount, db.payments.at(-1).amount], [0, true, 700, -700]);
  await ctx.cancelSaleReturn(first.id); // تا کل فروش برنگشته، مرجوعی قبلی جایی برای برگشت ندارد
  assert.match(toasts.at(-1)[1], /اول همان مرجوعی را لغو کنید/);
  await ctx.cancelSaleReturn(second.id);
  const back = db.packages[0];
  assert.notEqual(back.id, 1);
  assert.deepEqual([back.quantity, back.total_amount, back.initial_cost, back.created_at, back.sale_group_id], [2, 700, 50, before.packages[0].created_at, 'g1']);
  assert.deepEqual(view(db.payments), [{ ...before.payments[0], package_id: back.id, updated_at: db.payments[0].updated_at }, before.payments[1]]);
  assert.deepEqual(db.reminders.map(row => [row.package_id, row.amount]), [[8, undefined], [back.id, 400]]);
  assert.deepEqual(view(stock.at(-1).slice(0, 3)), ['package', back.id, [{ type_id: 5, qty: -2 }]]);
  assert.equal(stock.at(-1)[3].refCreatedAt, before.packages[0].created_at);
  assert.deepEqual(view(queue).map(row => row[0]).sort(), ['packages', 'payments', 'reminders']);
  await ctx.cancelSaleReturn(first.id);
  assert.deepEqual([back.quantity, back.total_amount, back.note], [3, 1100, before.packages[0].note]);
});

test('a return cancelled on another device is not restored twice, and blocked cases change nothing', async () => {
  const other = returnsApp();
  const entry = await other.giveBack(1, 3, 'credit');
  other.db.packages.push({ id: 77, student_id: 9, type_id: 5, quantity: 3, total_amount: 1100, cancelled_returns: [entry.id] });
  await other.ctx.cancelSaleReturn(entry.id);
  assert.equal(other.db.packages.length, 1);
  assert.ok(entry.cancelled_at);

  for (const [spoil, text] of [[db => { db.packages[0].type_id = 6; }, /عوض شده/], [db => { db.packages[0].invoice_id = 'x'; }, /فاکتور/], [db => { db.packages = []; }, /حذف شده/], [db => { db.students = []; }, /مشتری/]]) {
    const { ctx, db, view, toasts, giveBack } = returnsApp();
    const row = await giveBack(1, 1, 'credit');
    spoil(db);
    const before = view(db);
    await ctx.cancelSaleReturn(row.id);
    assert.match(toasts.at(-1)[1], text);
    assert.deepEqual(view(db), before);
  }
  const no = returnsApp({ confirm: false });
  const kept = await no.giveBack(1, 1, 'credit');
  await no.ctx.cancelSaleReturn(kept.id);
  assert.equal(kept.cancelled_at, undefined);
  // سند این بخش هنوز به دستگاه نرسیده: مرجوعی مثل قبل ثبت می‌شود ولی سندی که همگام نمی‌شود ساخته نمی‌شود
  const offline = returnsApp();
  offline.ctx.ready = false;
  await offline.giveBack(1, 1, 'credit');
  assert.deepEqual([offline.db.packages[0].quantity, offline.db.sale_returns.length], [2, 0]);
});

test('staff may cancel returns without money; refunds stay with the owner on the button and in the action', async () => {
  const { ctx, db, giveBack } = returnsApp({ staff: true });
  const row = await giveBack(1, 1, 'credit');
  const has = item => ctx._saleReturnRowHtml(item).includes(`cancelSaleReturn('${row.id}')`);
  assert.deepEqual([has(row), has({ ...row, mode: 'refund' }), has({ ...row, cancelled_at: '2026-12-29T10:00:00Z' })], [true, false, false]);
  row.mode = 'refund';
  await ctx.cancelSaleReturn(row.id);
  assert.deepEqual([db.packages[0].quantity, row.cancelled_at], [2, undefined]);
  const { teamWritableCollections, teamCanReadCollection } = require('../utils/teamTodoMerge');
  assert.ok(teamWritableCollections(['payments']).includes('sale_returns'));
  assert.ok(!teamWritableCollections(['families', 'students', 'dashboard']).includes('sale_returns'));
  assert.deepEqual([teamCanReadCollection(['payments'], 'sale_returns'), teamCanReadCollection(['sessions'], 'sale_returns')], [true, false]);
  assert.match(appSrc, /'assets','sale_returns'\]\.forEach/); // پیش‌فرض، همگام‌سازی و ادغام
  assert.equal(appSrc.match(/'sale_returns','goals','goal_achievements'/g).length, 2);
});

test('serialized goods: a partial return asks which one came back, and cancelling is refused once it is resold', async () => {
  const { ctx, db, toasts, giveBack } = returnsApp();
  Object.assign(db.packages[0], { quantity: 2, serials: ['S1', 'S2'] });
  await giveBack(1, 1, 'credit');
  assert.match(toasts.at(-1)[1], /سریال 1 دستگاه برگشتی را انتخاب کنید/);
  assert.equal(db.sale_returns.length, 0);
  ctx.picked = ['S2'];
  const row = await giveBack(1, 1, 'credit');
  assert.deepEqual([[...row.serials], [...db.packages[0].serials]], [['S2'], ['S1']]);
  db.stock_moves = [{ type_id: 5, delta: 1, serials: ['S2'] }, { type_id: 5, delta: -1, serials: ['S2'], reason: 'sale' }];
  await ctx.cancelSaleReturn(row.id);
  assert.match(toasts.at(-1)[1], /S2.*دوباره فروخته شده/);
  db.stock_moves.pop();
  await ctx.cancelSaleReturn(row.id);
  assert.deepEqual([...db.packages[0].serials].sort(), ['S1', 'S2']);
});
