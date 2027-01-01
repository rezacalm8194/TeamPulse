/* Shared by the browser and the invoice transaction code. */
function paymentAllocationParts(payment) {
  const face = Number(payment.cheque?.amount ?? payment.amount) || 0;
  if (payment.package_id != null && payment.package_id !== '') {
    return { shares: [], unallocated: 0 };
  }
  const shares = [];
  const seen = new Set();
  let unallocated = Number.isFinite(face) ? Math.max(0, face) : 0;
  for (const entry of Array.isArray(payment.allocations) ? payment.allocations : []) {
    const id = typeof entry?.invoice_id === 'string' ? entry.invoice_id : '';
    if (!id || seen.has(id) || !Number.isSafeInteger(entry.amount) || entry.amount <= 0) continue;
    seen.add(id);
    const amount = Math.min(entry.amount, Math.floor(unallocated));
    if (amount > 0) shares.push({ invoice_id: id, amount });
    unallocated -= amount;
  }
  return { shares, unallocated };
}

function _reminderDateKey(value) {
  const parts = _fpNormalizeDigits(value).split('/').map(Number);
  return parts.length === 3 && parts.every(Number.isFinite) ? parts[0] * 10000 + parts[1] * 100 + parts[2] : 0;
}

// مانده واقعی پشت هر یادآوری پرداخت؛ جدول یادآوری‌ها، خانه، بُرد جلسات، متن پیگیری و اعلان گوشی همه از همین می‌خوانند.
// قدم اول: دریافت و مرجوعیِ وصل به همان فاکتور یا فروش. قدم دوم (وقتی مشتری‌ها داده شود): دریافت‌های کلی، اعتبار و
// اضافه‌پرداخت هم مثل مانده پرونده از قدیمی‌ترین سررسید کم می‌شود. تجدید دوره، مبلغ دوره بعد است و کم نمی‌شود.
function reminderBalances(reminders, packages, payments, { students = null, mainCurrency = '', today = '' } = {}) {
  const same = value => String(value || '').trim() || mainCurrency;
  const sales = new Map(packages.map(row => [String(row.id), row]));
  const invoices = new Map(reminders.filter(row => row.invoice_id).map(row => [String(row.invoice_id), row]));
  const received = new Map();
  const book = (key, payment, amount) => {
    const sum = received.get(key) || { settled: 0, pending: 0 };
    received.set(key, sum);
    if (!payment.cheque || Number(payment.cheque.status) === 1) sum.settled += amount(true);
    else if (Number(payment.cheque.status) === 0) sum.pending += amount(false);
  };
  for (const payment of payments) {
    if (!payment || payment.deleted_at) continue;
    const sale = sales.get(String(payment.package_id));
    if (!payment.package_id && payment.allocations?.length) {
      for (const share of paymentAllocationParts(payment).shares) {
        const target = invoices.get(String(share.invoice_id));
        if (target && String(target.student_id) === String(payment.student_id) && same(target.currency) === same(payment.currency)) {
          book('i' + share.invoice_id, payment, () => share.amount);
        }
      }
    }
    if (!sale || same(payment.currency) !== same(sale.currency)) continue;
    book(sale.invoice_id ? 'i' + sale.invoice_id : 'p' + sale.id, payment,
      cleared => Number(cleared ? payment.amount : payment.cheque.amount) || 0);
  }
  for (const row of packages) {
    if (!row.sale_return || !(Number(row.invoice_credit) > 0)) continue;
    book('i' + row.invoice_id, {}, () => Number(row.invoice_credit));
  }

  const people = new Map((students || []).map(row => [String(row.id), row]));
  const wanted = new Set(reminders.filter(row => !row.done && people.has(String(row.student_id))).map(row => String(row.student_id)));
  const owned = new Map();
  const group = (map, rows) => { for (const row of rows) if (row && wanted.has(String(row.student_id))) {
    const key = String(row.student_id); if (!map.has(key)) map.set(key, []); map.get(key).push(row); } return map; };
  const salesOf = wanted.size ? group(new Map(), packages) : new Map();
  const paymentsOf = wanted.size ? group(new Map(), payments) : new Map();
  const todayKey = _reminderDateKey(today);
  const account = (sid, currency) => {
    const key = sid + '|' + currency;
    if (!owned.has(key)) owned.set(key, _openSalesAccount(people.get(sid), salesOf.get(sid) || [], paymentsOf.get(sid) || [], currency, mainCurrency, todayKey));
    return owned.get(key);
  };

  const result = new Map();
  const left = new Map();
  for (const reminder of [...reminders].sort((a, b) => _reminderDateKey(a.due_date_jalali) - _reminderDateKey(b.due_date_jalali))) {
    const amount = Number(reminder.amount) || 0;
    const sale = sales.get(String(reminder.package_id));
    const balance = { amount, remaining: amount, pending: 0, currency: same(reminder.currency || sale?.currency) };
    const repeats = Number(reminder.repeat_months) > 0 || Number(sale?.repeat_months) > 0;
    const renewal = repeats || reminder.source === 'auto_repeat' || /^(تجدید|تمدید)/.test(String(reminder.title || '').trim());
    const ownDue = sale && !reminder.invoice_id && !repeats && _reminderDateKey(sale.payment_due_date) &&
      _reminderDateKey(sale.payment_due_date) === _reminderDateKey(reminder.due_date_jalali) && same(sale.currency) === balance.currency;
    const key = reminder.invoice_id ? 'i' + reminder.invoice_id : ownDue ? 'p' + sale.id : '';
    const sid = String(reminder.student_id);
    const book = !reminder.done && reminder.source !== 'cheque_due' && people.has(sid) ? account(sid, balance.currency) : null;
    if (key && !reminder.done) {
      const sum = received.get(key) || { settled: 0, pending: 0 };
      if (!left.has(key)) {
        const own = Math.max(0, (reminder.invoice_id ? amount
          : (Number(sale.total_amount) || 0) + (Number(sale.initial_cost) || 0)) - sum.settled);
        left.set(key, book?.sales.has(key) ? Math.min(own, book.sales.get(key)) : own);
      }
      balance.remaining = Math.min(amount, left.get(key));
      balance.pending = Math.min(balance.remaining, sum.pending);
      left.set(key, left.get(key) - balance.remaining);
    } else if (book && !renewal && amount > 0) {
      const due = _reminderDateKey(reminder.due_date_jalali);
      if (sale && book.sales.has('p' + sale.id)) balance.remaining = Math.min(amount, book.sales.get('p' + sale.id));
      else {
        // یادآوری دستی و قرار پرداخت: آنچه بعد از ثبتش رسیده کم می‌شود و از بدهی باز مشتری بیشتر خواسته نمی‌شود.
        const promise = reminder.source === 'payment_promise';
        const since = String((promise && reminder.promised_at) || reminder.updated_at || reminder.created_at || '');
        const paid = since ? book.receipts.reduce((sum, row) => row.at > since && (promise || !row.linked) ? sum + row.amount : sum, 0) : 0;
        const asked = Math.max(0, amount - paid);
        balance.remaining = book.known && (book.open > 0 || (due && due <= todayKey)) ? Math.min(asked, book.open) : asked;
      }
    }
    result.set(String(reminder.id), balance);
  }
  return result;
}

// بدهی باز یک مشتری در یک ارز به تفکیک فروش و فاکتور؛ همان قاعده _saleBalances در app.js.
function _openSalesAccount(customer, packages, payments, currency, mainCurrency, todayKey) {
  const same = row => (String(row.currency || '').trim() || mainCurrency) === currency;
  const deferred = row => [true, 1, '1'].includes(row.defer_until_due);
  const dueOf = row => row.payment_due_date || row.first_payment_due_date || row.due_date_jalali;
  const dateOf = row => _reminderDateKey((deferred(row) && row.charge_date) || dueOf(row));
  const billed = packages.filter(row => same(row) && (!deferred(row) || (dateOf(row) && dateOf(row) <= todayKey)));
  const credit = new Map();
  let pool = currency === mainCurrency ? Number(customer.wallet) || 0 : 0;
  const keyOf = row => row.invoice_id ? 'i' + row.invoice_id : 'p' + row.id;
  const add = (key, amount) => credit.set(key, (credit.get(key) || 0) + amount);
  const rows = billed.filter(row => !row.sale_return)
    .map(row => ({ id: Number(row.id), key: keyOf(row), due: dateOf(row) || _reminderDateKey(row.start_date || row.date_jalali),
      left: (Number(row.total_amount) || 0) + (Number(row.initial_cost) || 0) }))
    .sort((a, b) => a.due - b.due || a.id - b.id);
  const byId = new Map(billed.filter(row => !row.sale_return).map(row => [String(row.id), row]));
  for (const row of billed.filter(item => item.sale_return)) {
    const own = row.invoice_id ? Number(row.invoice_credit) || 0 : 0;
    if (own) add('i' + row.invoice_id, own);
    pool += -(Number(row.total_amount) || 0) - own;
  }
  const receipts = [];
  for (const payment of payments) {
    if (payment.deleted_at || !same(payment)) continue;
    const amount = Number(payment.amount) || 0;
    const linked = byId.get(String(payment.package_id ?? ''));
    if (amount > 0) receipts.push({ at: String(payment.created_at || ''), amount, linked: !!linked || !!payment.allocations?.length });
    if (linked) { add(keyOf(linked), amount); continue; }
    let rest = amount;
    if (amount > 0) for (const share of paymentAllocationParts(payment).shares) {
      const used = Math.min(rest, share.amount);
      add('i' + share.invoice_id, used);
      rest -= used;
    }
    pool += rest;
  }
  const take = (row, amount) => { const used = Math.max(0, Math.min(row.left, amount)); row.left -= used; return used; };
  for (const row of rows) credit.set(row.key, (credit.get(row.key) || 0) - take(row, credit.get(row.key) || 0));
  credit.forEach(rest => { pool += rest; });
  for (const row of rows) pool -= take(row, pool);
  const free = Math.max(0, pool); // اعتباری که بعد از همه بدهی‌ها هنوز نزد ما مانده
  const sales = new Map();
  let open = 0;
  for (const row of rows) { sales.set(row.key, (sales.get(row.key) || 0) + row.left); open += row.left; }
  return { sales, open, receipts, free, known: rows.length > 0 };
}

function paymentInvoiceShare(payment, invoice) {
  if (payment.package_id != null && payment.package_id !== '') {
    return (invoice.package_ids || []).some(id => String(id) === String(payment.package_id))
      ? Number(payment.cheque?.amount ?? payment.amount) || 0 : 0;
  }
  if (String(payment.student_id) !== String(invoice.student_id)) return 0;
  return paymentAllocationParts(payment).shares.find(row => row.invoice_id === String(invoice.id))?.amount || 0;
}

/* مرجوعی فاکتور قطعی: فاکتور و قلم‌هایش عوض نمی‌شوند؛ هر مرجوعی یک سند در invoice.returns است. سرور و برنامه از همین محاسبه استفاده می‌کنند. */
function invoiceReturnState(invoice) {
  const lines = (invoice?.lines || []).map(line => ({ sold: Math.round((Number(line.quantity) || 0) * 1000), returned: 0, amount: 0, tax: 0 }));
  for (const entry of invoice?.returns || []) {
    if (entry.cancelled_at) continue; // مرجوعیِ لغوشده فقط در تاریخچه می‌ماند
    for (const row of entry.lines || []) {
      const line = lines[row.line];
      if (!line) continue;
      line.returned += Math.round((Number(row.quantity) || 0) * 1000);
      line.amount += Number(row.amount) || 0;
      line.tax += Number(row.tax) || 0;
    }
  }
  return lines.map(line => ({ quantity: line.sold / 1000, returned: line.returned / 1000,
    remaining: Math.max(0, line.sold - line.returned) / 1000, amount: line.amount, tax: line.tax }));
}

function invoiceFullyReturned(invoice) {
  const state = invoice?.status === 'final' ? invoiceReturnState(invoice) : [];
  return state.length > 0 && state.every(line => !(line.remaining > 0));
}

// تکلیف مبلغ مرجوعی. وقتی هیچ قلمی باقی نمی‌ماند، با هر انتخابی اول مانده همان فاکتور صفر می‌شود و فقط بقیه‌اش بستانکاری یا عودت است.
function invoiceReturnSplit(state, lines, amount, uncovered, settlement) {
  const back = new Map(lines.map(row => [row.line, row.quantity]));
  const whole = state.every((line, i) => !(line.remaining - (back.get(i) || 0) > 1e-9));
  const deducted = settlement === 'deduct' || whole ? Math.min(amount, Math.floor(uncovered)) : 0;
  const rest = amount - deducted;
  return { whole, deducted, credited: settlement === 'refund' ? 0 : rest, refunded: settlement === 'refund' ? rest : 0, left: uncovered - deducted };
}

// سهم مرجوعی از یک مبلغ قلم، به شکل تجمعی؛ تا جمع چند مرجوعی دقیقاً همان مبلغ فروش شود.
function _invoiceReturnShare(line, state, quantity, total, done) {
  const sold = BigInt(Math.round((Number(line?.quantity) || 0) * 1000));
  if (sold <= 0n) return 0;
  const back = BigInt(Math.round(state.returned * 1000) + Math.round(quantity * 1000));
  return Number((BigInt(Number(total) || 0) * back + sold / 2n) / sold) - done;
}

// سهم مالیات بر ارزش افزوده قلم برگشتی؛ فاکتور بدون مالیات صفر می‌دهد.
function invoiceReturnTax(line, state, quantity) {
  return _invoiceReturnShare(line, state, quantity, line?.tax, state.tax || 0);
}

// مبلغ مرجوعی = خالص قلم (پس از همه تخفیف‌ها) + سهم مالیاتش.
function invoiceReturnAmount(line, state, quantity) {
  return _invoiceReturnShare(line, state, quantity, line?.net, state.amount - (state.tax || 0)) + invoiceReturnTax(line, state, quantity);
}

/* مالیات بر ارزش افزوده فاکتور: نرخ درصد است، حداکثر با دو رقم اعشار. فرم و سرور از همین محاسبه استفاده می‌کنند. */
function normalizeInvoiceTaxRate(value) {
  const text = _fpNormalizeDigits(value).replace(/[٫/]/g, '.').replace(/[%٪\s]/g, '');
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(text)) return null;
  const rate = Number(text);
  return rate > 0 && rate <= 100 ? rate : null;
}

function invoiceTaxAmount(base, rate) {
  if (!Number.isSafeInteger(base) || base <= 0 || !(Number(rate) > 0)) return 0;
  return Number((BigInt(base) * BigInt(Math.round(Number(rate) * 100)) + 5000n) / 10000n);
}

function spreadInvoiceAmount(amount, weights) {
  const denominator = weights.reduce((sum, weight) => sum + BigInt(weight), 0n) || 1n;
  const parts = weights.map((weight, index) => {
    const product = BigInt(weight) * BigInt(amount);
    return { index, share: Number(product / denominator), remainder: product % denominator };
  });
  const shares = parts.map(part => part.share);
  const remaining = amount - shares.reduce((sum, share) => sum + share, 0);
  parts.sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
  parts.slice(0, remaining).forEach(({ index }) => { shares[index]++; });
  return shares;
}

// تخفیف کل بین همه اقلام تقسیم می‌شود. مالیات فقط بین اقلام مشمول پخش می‌شود.
function invoiceLineAmounts(lines, discount, rate) {
  const bases = lines.map(line => line.gross - line.discount);
  const discounts = spreadInvoiceAmount(discount, bases);
  const nets = bases.map((base, i) => base - discounts[i]);
  const taxable = nets.map((net, i) => lines[i].tax_exempt === true ? 0 : net);
  const tax = invoiceTaxAmount(taxable.reduce((sum, amount) => sum + amount, 0), rate);
  const taxes = spreadInvoiceAmount(tax, taxable);
  return { tax, rows: nets.map((net, i) => ({
    net, invoice_discount: discounts[i], ...(rate ? { tax: taxes[i] } : {}),
  })) };
}

/* کد ملی/شناسه ملی و کد اقتصادی طرف حساب؛ اگر خانه‌اش خالی است، از ستون اختصاصی اکسلِ واردشده خوانده می‌شود. */
function customerTaxIds(person) {
  const digits = value => {
    const text = _fpNormalizeDigits(value).replace(/[\s-]/g, '');
    return /^\d{8,16}$/.test(text) ? text : '';
  };
  const extra = pattern => digits((Object.entries(person?.archive_data || {})
    .find(([key]) => pattern.test(String(key).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200c_/-]/g, ''))) || [])[1]);
  return {
    national_id: digits(person?.national_id) || extra(/^(?:کد|شناسه|شماره)ملی/),
    economic_code: digits(person?.economic_code) || extra(/^(?:کد|شناسه|شماره)اقتصادی/),
  };
}

// بخشی از مرجوعی‌ها که از مانده خود فاکتور کم شده؛ اعتبار و عودت وجه در آن نیست.
function invoiceReturnedCredit(invoice) {
  return (invoice?.returns || []).reduce((sum, entry) => entry.cancelled_at ? sum : sum + (Number(entry.deducted) || 0), 0);
}

function detachPaymentInvoice(payment, invoice) {
  if (payment.package_id != null && payment.package_id !== '') {
    if ((invoice.package_ids || []).some(id => String(id) === String(payment.package_id))) {
      payment.package_id = null;
      delete payment.allocations;
    }
  } else if (Array.isArray(payment.allocations) && payment.allocations.some(row => row?.invoice_id === String(invoice.id))) {
    payment.allocations = paymentAllocationParts(payment).shares.filter(row => row.invoice_id !== String(invoice.id));
  }
}

/* بهای تمام‌شده کالا: تنها جای محاسبه برای گزارش‌ها، تحلیل کالا و ارزش انبار. چیزی ذخیره نمی‌کند.
   last = آخرین قیمت خرید (پیش‌فرض). average = میانگین موزون متحرک: با هر خرید، کالای مانده در انبار و خرید تازه به نسبت تعداد
   میانگین گرفته می‌شود؛ پس خریدهای قدیمیِ فروخته‌شده دیگر قیمت را پایین نمی‌کشند. کالای بدون خرید به buy_price برمی‌گردد.
   dayOf: تاریخ → شماره روز. resolveId: ردیف خرید/فروش → شناسه کالا (نام قدیمی یا کالای ادغام‌شده). inMain: ارز اصلی است؟ */
// بدون شناسه، گردش متعلق به انبار اصلی است. موجودی کل همچنان از جمع کاردکس به دست می‌آید.
function warehouseList(meta, includeArchived = false) {
  const saved = Array.isArray(meta?.warehouses) ? meta.warehouses : [];
  const main = saved.find(row => row?.id === 'main');
  return [{ id: 'main', name: main?.name || 'انبار اصلی' }, ...saved.filter(row =>
    /^wh_[a-z0-9-]+$/.test(row?.id) && (includeArchived || !row.archived))];
}

function warehouseBalance(data, typeId, warehouseId = 'main') {
  let total = 0;
  let found = false;
  for (const move of data.stock_moves || []) {
    if (String(move?.type_id) !== String(typeId)) continue;
    found = true;
    if ((move.warehouse_id || 'main') === warehouseId) total += Math.round((Number(move.delta) || 0) * 1000);
  }
  if (!found && warehouseId === 'main') {
    const pt = (data.package_types || []).find(pt => String(pt.id) === String(typeId));
    return Number(pt?.stock_qty) || 0;
  }
  return total / 1000;
}

function warehouseOpening(data, pt) {
  if (!pt?.stock_qty || (data.stock_moves || []).some(m => String(m.type_id) === String(pt.id))) return null;
  return { id: 'wh_open_' + pt.id, type_id: pt.id, delta: Number(pt.stock_qty), qty_after: Number(pt.stock_qty),
    warehouse_id: 'main', reason: 'opening', ref_type: 'warehouse_opening', ref_id: pt.id,
    date_jalali: '', created_at: pt.track_stock_since || pt.created_at || '1970-01-01T00:00:00.000Z',
    note: 'موجودی پیش از تفکیک انبارها' };
}

function warehouseHasStock(data, warehouseId) {
  const totals = new Map();
  for (const move of data.stock_moves || []) {
    if ((move.warehouse_id || 'main') !== warehouseId) continue;
    const id = String(move.type_id);
    totals.set(id, (totals.get(id) || 0) + Math.round(Number(move.delta) * 1000));
  }
  return [...totals.values()].some(qty => qty !== 0);
}

function warehouseTransferPlan(data, from, to, lines) {
  const active = warehouseList(data.meta);
  if (from === to || !active.some(w => w.id === from) || !active.some(w => w.id === to) || !lines.length) return null;
  const quantities = new Map();
  for (const row of lines) {
    const id = String(row.type_id);
    const qty = Number(row.qty);
    if (!Number.isFinite(qty) || qty <= 0 || Math.round(qty * 1000) / 1000 !== qty) return null;
    quantities.set(id, (quantities.get(id) || 0) + Math.round(qty * 1000));
  }
  const plan = [];
  for (const [id, units] of quantities) {
    const pt = (data.package_types || []).find(row => String(row.id) === id && row.track_stock === true);
    if (!pt || !Number.isSafeInteger(units) || units > Math.round(warehouseBalance(data, id, from) * 1000)) return null;
    plan.push({ type_id: pt.id, qty: units / 1000 });
  }
  return plan;
}

const _COST_DOC_REFS = ['purchase', 'package', 'invoice', 'invoice_return'];
function createCostBook({ method = 'last', types = [], purchases = [], packages = [], moves = [], dayOf = () => null, resolveId = null, inMain = () => true } = {}) {
  const average = method === 'average';
  const goods = new Map((types || []).filter(Boolean).map(pt => [String(pt.id), pt]));
  const resolved = new Map();
  const has = value => value != null && value !== '';
  const idOf = row => {
    if (has(row?.type_id) && goods.has(String(row.type_id))) return String(row.type_id);
    const key = has(row?.type_id) ? 'i' + row.type_id : has(row?.name) ? 'n' + row.name : '';
    if (!key) return '';
    if (!resolved.has(key)) resolved.set(key, String((resolveId ? resolveId(row) : row.type_id) ?? ''));
    return resolved.get(key);
  };
  const early = day => (day === null || day === undefined ? -Infinity : day);
  const basePrice = id => { const price = Number(goods.get(id)?.buy_price); return price > 0 ? price : 0; };

  // خریدهای هر کالا از قدیم به جدید. اگر یک کالا دو بار در یک خرید باشد، ردیف اول «آخرین» است.
  const buys = new Map();
  const events = new Map();
  const event = (id, row) => { if (!events.has(id)) events.set(id, []); events.get(id).push(row); };
  const dated = (purchases || []).filter(row => row && !row.deleted_at && row.status !== 'cancelled')
    .map(row => ({ row, day: dayOf(row.date_jalali) }))
    .sort((a, b) => early(a.day) - early(b.day) || (Number(a.row.id) || 0) - (Number(b.row.id) || 0) || 0);
  for (const { row, day } of dated) {
    const main = inMain(row);
    for (const item of (Array.isArray(row.items) ? row.items : []).slice().reverse()) {
      const id = idOf(item), price = Number(item?.unit_price) || 0, qty = Math.max(0, Number(item?.qty) || 0);
      if (!id) continue;
      let index = -1;
      if (main && price > 0) {
        if (!buys.has(id)) buys.set(id, []);
        index = buys.get(id).push({ day, date: row.date_jalali || '', qty, price }) - 1;
      }
      if (average) event(id, { kind: 'buy', day, order: 1, qty, price: index < 0 ? 0 : price, index, ref: 'purchase:' + row.id });
    }
  }

  const lastAt = (list, day) => {
    for (let i = list.length - 1; i >= 0; i--) if (day === null || day === undefined || (list[i].day !== null && list[i].day <= day)) return i;
    return -1;
  };

  const points = new Map(); // average: تغییرهای میانگین هر کالا به ترتیب روز
  const soldDay = new Map(); // فاکتور و کالا → روز فروش؛ در هر دو روش، مرجوعی با بهای همان فروش برمی‌گردد
  for (const row of packages || []) {
    if (!row || row.deleted_at || row.voided || row.status === 'void' || row.opening_balance || !has(row.type_id)) continue;
    const id = idOf(row);
    if (!id) continue;
    const day = dayOf(row.start_date || row.date_jalali), amount = Number(row.quantity);
    if (row.invoice_id && !row.sale_return) soldDay.set(row.invoice_id + '|' + id, day);
    if (!average) continue;
    if (row.sale_return) event(id, { kind: 'back', day, order: 3, qty: Math.abs(amount) || 0, invoice: row.invoice_id, ref: 'invoice_return:' + row.invoice_return_id });
    else event(id, { kind: 'sell', day, order: 2, qty: amount > 0 ? amount : 1, ref: row.invoice_id ? 'invoice:' + row.invoice_id : 'package:' + row.id });
  }
  if (average) {
    // کاردکس فقط برای «موجودی اول دوره» و شمارش انبار؛ خود خرید و فروش از سندها خوانده می‌شود.
    const recorded = new Set(), opened = new Set();
    for (const move of moves || []) {
      const id = has(move?.type_id) ? idOf(move) : '';
      if (!id) continue;
      if (move.ref_type === 'warehouse_transfer') continue;
      if (_COST_DOC_REFS.includes(move.ref_type)) { recorded.add(id + '|' + move.ref_type + ':' + move.ref_id); continue; }
      const day = dayOf(move.date_jalali), opening = move.reason === 'opening';
      const counted = Number(move.qty_after);
      if (!Number.isFinite(counted) || !has(move.qty_after)) continue;
      if (opening) opened.add(id + '|' + day);
      event(id, { kind: 'count', day, order: opening ? 0 : 4, qty: counted, date: move.date_jalali || '' });
    }
    for (const [id, list] of events) {
      // سندی که همان روز ولی پیش از روشن شدن پیگیری ثبت شده، داخل موجودی اول دوره است و دوباره جمع نمی‌شود.
      for (const row of list) if (row.ref && opened.has(id + '|' + row.day) && !recorded.has(id + '|' + row.ref)) row.order -= 10;
      list.sort((a, b) => (early(a.day) === early(b.day) ? 0 : early(a.day) - early(b.day)) || a.order - b.order);
      const line = [];
      let hand = 0, unit = null, from = 0, to = -1, opening = null, counted = false;
      const mark = day => line.push({ day: day ?? null, price: unit, from, to, opening });
      for (const row of list) {
        const before = Math.max(0, hand);
        if (row.kind === 'count') {
          hand = row.qty;
          counted = true;
          if (unit === null && hand > 0 && basePrice(id)) {
            unit = basePrice(id);
            opening = { opening: true, day: row.day, date: row.date, qty: hand, price: unit };
            mark(row.day);
          }
          continue;
        }
        if (row.kind === 'sell') hand -= row.qty;
        else if (row.kind === 'back') {
          const at = lastAt(line, soldDay.get(row.invoice + '|' + id));
          const own = at < 0 ? unit : line[at].price;
          if (unit !== null && row.qty > 0 && own !== unit) { unit = (before * unit + row.qty * own) / (before + row.qty); mark(row.day); }
          hand += row.qty;
        } else {
          hand = (counted ? hand : before) + row.qty;
          if (row.price > 0) {
            if (unit === null || before <= 0 || !(row.qty > 0)) {
              if (unit === null || before <= 0) { unit = row.price; from = row.index; opening = null; }
            } else unit = (before * unit + row.qty * row.price) / (before + row.qty);
            to = row.index;
            mark(row.day);
          }
        }
        // کالایی که شمرده نشده، موجودی منفی‌اش یعنی خریدهای قبلی ثبت نشده؛ از صفر ادامه می‌دهد.
        if (!counted) hand = Math.max(0, hand);
        hand = Math.round(hand * 1000) / 1000;
      }
      if (line.length) points.set(id, line);
    }
  }

  // خروجی: { price, id, from, to, opening, base, later } یا null. day خالی یعنی همین حالا.
  function unitCost(rawId, day) {
    const id = String(rawId ?? '');
    const list = buys.get(id) || [];
    const line = average ? points.get(id) || [] : list;
    const at = lastAt(line, day);
    if (at >= 0) return average ? { id, ...line[at] } : { id, price: list[at].price, from: at, to: at };
    if (basePrice(id)) return { id, price: basePrice(id), base: true, from: 0, to: -1 };
    return list.length ? { id, price: list[0].price, later: true, from: 0, to: 0 } : null;
  }

  function saleCost(row) {
    const id = idOf(row);
    if (!id) return null;
    const own = row.sale_return ? soldDay.get(row.invoice_id + '|' + id) : undefined;
    return unitCost(id, own !== undefined ? own : dayOf(row.start_date || row.date_jalali || row.date));
  }

  // خریدهایی که در بهای این فروش‌ها اثر داشته‌اند، جدیدترین اول.
  function buysOf(units) {
    const picked = new Map();
    for (const unit of units || []) {
      if (!unit) continue;
      if (unit.opening) picked.set(unit.id + '|o', unit.opening);
      for (let i = unit.from; i <= unit.to; i++) picked.set(unit.id + '|' + i, buys.get(unit.id)[i]);
    }
    return [...picked.values()].reverse().sort((a, b) => (early(a.day) === early(b.day) ? 0 : early(b.day) - early(a.day)));
  }

  return { method: average ? 'average' : 'last', idOf, unitCost, saleCost, buysOf };
}

// ریز محاسبه سود یک کالا. lines: { qty, sale, cost, unit, back }؛ مرجوعی تعداد و مبلغ منفی دارد.
// profit: همان عددی که در گزارش نوشته شده، تا خلاصه همیشه با آن بخواند.
function explainProductProfit({ lines = [], book = null, profit } = {}) {
  const sum = (list, key) => list.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  const tidy = value => Math.round(value * 1000) / 1000 || 0;
  const back = lines.filter(row => row.back), sold = lines.filter(row => !row.back);
  const netSale = Math.round(sum(lines, 'sale'));
  const gain = Number.isFinite(profit) ? profit : netSale - Math.round(sum(lines, 'cost'));
  const qty = tidy(sum(lines, 'qty')), soldQty = tidy(sum(sold, 'qty')), soldAmount = Math.round(sum(sold, 'sale'));
  const cost = netSale - gain;
  return {
    method: book?.method || 'last',
    soldQty, soldAmount, soldUnit: soldQty > 0 ? soldAmount / soldQty : null,
    returnedQty: tidy(-sum(back, 'qty')), returnedAmount: Math.round(-sum(back, 'sale')),
    qty, netSale, cost, unitCost: qty > 0 && cost >= 0 ? cost / qty : null,
    profit: gain, marginPct: netSale > 0 ? profitOnCostPct(netSale, cost) : null,
    buys: book ? book.buysOf(lines.map(row => row.unit)) : [],
    base: lines.some(row => row.unit?.base), later: lines.filter(row => row.unit?.later).length,
  };
}

/* Finance policy validation & deferred/installment credit math (shared by browser and Node). */
function _fpNormalizeDigits(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function _fpHasAtMostOneDecimal(num) {
  return Math.abs(num * 10 - Math.round(num * 10)) < 1e-9;
}

// سود روی خرید سقف طبیعی ۱۰۰ ندارد (کالای ۱۰۰ تومانی که ۲۵۰ فروخته شود = ۱۵۰٪)؛ سقف فقط جلوی اشتباه تایپی را می‌گیرد.
const MIN_PROFIT_MAX_PCT = 1000;
const FP_CATEGORY_MAX = 200;
function _fpCategoryKey(name) {
  return String(name ?? '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200e\u200f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
}
function sanitizeCategoryMargins(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out = new Map();
  for (const [name, value] of Object.entries(raw)) {
    const key = _fpCategoryKey(name);
    if (!key || key === '__proto__' || out.size >= FP_CATEGORY_MAX) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MIN_PROFIT_MAX_PCT) continue;
    out.set(key, Math.round(value * 10) / 10);
  }
  return out.size ? Object.fromEntries(out) : undefined;
}
// حداقل سود همین دسته؛ اگر جدا تعیین نشده، عدد عمومی (یا undefined).
function policyMinMarginFor(policy, category) {
  const map = policy?.category_margins, key = _fpCategoryKey(category);
  return key && map && Object.hasOwn(map, key) ? map[key] : policy?.min_margin_pct;
}
// هزینه ثابت ماه برای سربه‌سر: عدد تنظیمات وقتی هزینه‌های ثبت‌شده از آن کمتر است (یعنی هنوز کامل ثبت نشده).
function effectiveFixedCost(recorded, policyValue) {
  const real = Math.max(0, Number(recorded) || 0), set = Math.max(0, Number(policyValue) || 0);
  return set > real ? { amount: set, fromPolicy: true } : { amount: real, fromPolicy: false };
}

function sanitizeFinancePolicy(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out = {};
  if (typeof raw.money_cost_monthly_pct === 'number' && Number.isFinite(raw.money_cost_monthly_pct)) {
    const v = raw.money_cost_monthly_pct;
    if (v >= 0 && v <= 20 && _fpHasAtMostOneDecimal(v)) {
      const clean = Math.round(v * 10) / 10;
      out.money_cost_monthly_pct = clean === 0 ? 0 : clean;
    }
  }
  if (typeof raw.min_margin_pct === 'number' && Number.isFinite(raw.min_margin_pct)) {
    const v = raw.min_margin_pct;
    if (v >= 0 && v <= MIN_PROFIT_MAX_PCT) {
      out.min_margin_pct = v === 0 ? 0 : (_fpHasAtMostOneDecimal(v) ? Math.round(v * 10) / 10 : v);
    }
  }
  if (typeof raw.fixed_monthly_cost === 'number' && Number.isSafeInteger(raw.fixed_monthly_cost) && raw.fixed_monthly_cost >= 0) {
    out.fixed_monthly_cost = raw.fixed_monthly_cost === 0 ? 0 : raw.fixed_monthly_cost;
  }
  // پیش‌فرض (آخرین قیمت خرید) ذخیره نمی‌شود تا حساب‌های موجود هیچ تغییری نکنند.
  if (raw.cost_method === 'average') out.cost_method = 'average';
  const categoryMargins = sanitizeCategoryMargins(raw.category_margins);
  if (categoryMargins) out.category_margins = categoryMargins;
  // فقط حالت سخت‌گیرانه ذخیره می‌شود؛ نبودنش یعنی پیش‌فرض «فقط هشدار».
  if (raw.credit_limit_mode === 'block') out.credit_limit_mode = 'block';
  if (['off', 'block_staff', 'strict'].includes(raw.below_cost_mode)) out.below_cost_mode = raw.below_cost_mode;
  if (typeof raw.price_validity_days === 'number' && Number.isSafeInteger(raw.price_validity_days)
      && raw.price_validity_days >= 1 && raw.price_validity_days <= 365 && raw.price_validity_days !== 14) {
    out.price_validity_days = raw.price_validity_days;
  }
  return Object.keys(out).length ? out : undefined;
}

function stripFinancePolicyForStaff(raw) {
  const clean = sanitizeFinancePolicy(raw);
  if (!clean) return undefined;
  delete clean.fixed_monthly_cost;
  return Object.keys(clean).length ? clean : undefined;
}

function parseFinancePolicyInput(fields = {}) {
  const out = {};
  const parseDecimal = (val) => {
    const s = _fpNormalizeDigits(val).replace(/[٫/]/g, '.').replace(/\s+/g, '');
    if (!s) return { empty: true };
    if (!/^-?\d+(?:\.\d+)?$/.test(s)) return { invalid: true };
    const n = Number(s);
    if (!Number.isFinite(n)) return { invalid: true };
    const dec = s.includes('.') ? s.split('.')[1].length : 0;
    return { value: n, decimals: dec };
  };
  const parseIntAmount = (val) => {
    const s = _fpNormalizeDigits(val).replace(/[,،٬\s]/g, '');
    if (!s) return { empty: true };
    if (!/^-?\d+$/.test(s)) return { invalid: true };
    const n = Number(s);
    if (!Number.isSafeInteger(n)) return { invalid: true };
    return { value: n };
  };

  const mc = parseDecimal(fields.money_cost_monthly_pct);
  if (!mc.empty) {
    if (mc.invalid || mc.value < 0 || mc.value > 20 || mc.decimals > 1) {
      return { ok: false, error: 'invalid_money_cost', field: 'money_cost_monthly_pct' };
    }
    const clean = Math.round(mc.value * 10) / 10;
    out.money_cost_monthly_pct = clean === 0 ? 0 : clean;
  }

  const mm = parseDecimal(fields.min_margin_pct);
  if (!mm.empty) {
    if (mm.invalid || mm.value < 0 || mm.value > MIN_PROFIT_MAX_PCT) {
      return { ok: false, error: 'invalid_min_margin', field: 'min_margin_pct' };
    }
    out.min_margin_pct = mm.value === 0 ? 0 : (_fpHasAtMostOneDecimal(mm.value) ? Math.round(mm.value * 10) / 10 : mm.value);
  }

  const categories = {};
  for (const [name, raw] of Object.entries(fields.category_margins || {})) {
    const cm = parseDecimal(raw);
    if (cm.empty) continue;
    if (cm.invalid || cm.value < 0 || cm.value > MIN_PROFIT_MAX_PCT) {
      return { ok: false, error: 'invalid_category_margin', field: 'category_margins', category: name };
    }
    categories[name] = cm.value;
  }
  const categoryMargins = sanitizeCategoryMargins(categories);
  if (categoryMargins) out.category_margins = categoryMargins;

  const fc = parseIntAmount(fields.fixed_monthly_cost);
  if (!fc.empty) {
    if (fc.invalid || fc.value < 0) {
      return { ok: false, error: 'invalid_fixed_cost', field: 'fixed_monthly_cost' };
    }
    out.fixed_monthly_cost = fc.value === 0 ? 0 : fc.value;
  }
  if (fields.cost_method === 'average') out.cost_method = 'average';

  if (fields.credit_limit_mode === 'block') out.credit_limit_mode = 'block';

  if (['off', 'warn', 'block_staff', 'strict'].includes(fields.below_cost_mode) && fields.below_cost_mode !== 'warn') {
    out.below_cost_mode = fields.below_cost_mode;
  }

  const pv = parseIntAmount(fields.price_validity_days);
  if (!pv.empty) {
    if (pv.invalid || pv.value < 1 || pv.value > 365) {
      return { ok: false, error: 'invalid_price_validity', field: 'price_validity_days' };
    }
    if (pv.value !== 14) out.price_validity_days = pv.value;
  }
  return { ok: true, value: Object.keys(out).length ? out : undefined };
}

// درصد سود در کل برنامه فقط همین است: «سود روی خرید» = (فروش − خرید یا جایگزینی) ÷ خرید یا جایگزینی.
// سود روی فروش عدد دیگری است (۳۵٪ روی خرید = ۲۵٫۹٪ از فروش) و نباید کنار حداقل سود نشان داده شود.
function profitOnCostPct(sale, cost) {
  const base = Number(cost), price = Number(sale);
  return base > 0 && Number.isFinite(price) ? ((price - base) / base) * 100 : null;
}
function priceForProfitPct(cost, pct) {
  return (Number(cost) || 0) * (100 + (Number(pct) || 0)) / 100;
}

// اثر «حداقل سود» روی قیمت فعلی کالاها؛ فقط برای نمایش پیش از ذخیره. rows: { id, label, category, price, cost }
function financePolicyImpact(rows, policy) {
  const out = { total: 0, belowCost: 0, low: 0, items: [] };
  for (const row of rows || []) {
    const pct = Number(policyMinMarginFor(policy, row?.category)) || 0;
    const price = Number(row?.price) || 0, cost = Number(row?.cost) || 0;
    if (!(price > 0) || !(cost > 0)) continue;
    out.total++;
    const floor = Math.round(priceForProfitPct(cost, pct));
    const below = price + 0.01 < cost;
    if (!below && price + 0.01 >= priceForProfitPct(cost, pct)) continue;
    if (below) out.belowCost++; else out.low++;
    out.items.push({ id: row.id, label: row.label, price, cost, pct, floor, below });
  }
  out.items.sort((a, b) => b.floor / b.price - a.floor / a.price);
  return out;
}

function evaluateReplacementFloor({
  unitPrice = 0,
  quantity = 1,
  lineDiscount = 0,
  invoiceDiscountShare = 0,
  replacementCost = 0,
  buyPrice = 0,
  minMarginPct = 0,
} = {}) {
  const qtyRaw = typeof quantity === 'string'
    ? _fpNormalizeDigits(quantity).replace(/[٫/]/g, '.').replace(/[,،٬\s]/g, '')
    : quantity;
  const qty = Number(qtyRaw) > 0 ? Number(qtyRaw) : 0;
  const rep = Math.max(0, Number(replacementCost) || 0);
  const buy = Math.max(0, Number(buyPrice) || 0);
  const baseCost = Math.max(rep, buy);
  if (!(baseCost > 0) || !(qty > 0)) {
    return { active: false, baseCost: 0, floorPrice: 0, effectiveUnitPrice: Number(unitPrice) || 0, belowCost: false, belowMargin: false, lossTotal: 0, marginPct: null };
  }
  const gross = Math.max(0, Number(unitPrice) || 0) * qty;
  const net = Math.max(0, gross - Math.max(0, Number(lineDiscount) || 0) - Math.max(0, Number(invoiceDiscountShare) || 0));
  const totalBaseCost = baseCost * qty;
  const effectiveUnitPrice = net / qty;
  const minPct = Math.max(0, Math.min(MIN_PROFIT_MAX_PCT, Number(minMarginPct) || 0));
  const floorPrice = minPct > 0 ? Math.round(priceForProfitPct(baseCost, minPct)) : baseCost;
  const totalFloor = priceForProfitPct(totalBaseCost, minPct);
  const belowCost = net + 0.01 < totalBaseCost;
  const belowMargin = !belowCost && minPct > 0 && net + 0.01 < totalFloor;
  const lossTotal = belowCost ? Math.max(1, Math.round(totalBaseCost - net)) : 0;
  // زیر حداقل، درصد رو به پایین گرد می‌شود تا «۱۵۰٪ کمتر از ۱۵۰٪» نوشته نشود.
  const rawPct = profitOnCostPct(effectiveUnitPrice, baseCost) * 10;
  const marginPct = (belowMargin ? Math.floor(rawPct + 1e-9) : Math.round(rawPct)) / 10;
  const shortTotal = belowMargin ? Math.max(1, Math.ceil(totalFloor - net - 1e-6)) : 0;
  return {
    active: true,
    baseCost,
    replacementCost: rep,
    buyPrice: buy,
    floorPrice,
    effectiveUnitPrice: Math.round(effectiveUnitPrice),
    belowCost,
    belowMargin,
    lossTotal,
    shortTotal,
    marginPct,
  };
}

function creditRoundStep(currency) {
  const c = String(currency || '').trim();
  if (c === 'تومان' || c === 'IRT') return 1000;
  if (c === 'ریال' || c === 'IRR') return 10000;
  return 1;
}

function roundUpToStep(amount, step) {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const s = Number.isFinite(step) && step > 0 ? step : 1;
  const ratio = amount / s;
  const nearest = Math.round(ratio);
  return (Math.abs(ratio - nearest) < 1e-9 ? nearest : Math.ceil(ratio)) * s;
}

function shouldShowCreditCalc({ currency, mainCurrency, days } = {}) {
  const cur = String(currency || '').trim();
  const main = String(mainCurrency || '').trim();
  if (cur && main && cur !== main) return false;
  // فقط فروش واقعاً مدت‌دار: سررسید فاکتور پر و بعد از تاریخ آن باشد.
  return Number.isFinite(days) && days > 0;
}

function calculateDeferredSale({ principal, monthlyRatePct, days, currency = 'تومان', initialPayment = 0 } = {}) {
  const P = Math.max(0, Number(principal) || 0);
  const init = Math.max(0, Number(initialPayment) || 0);
  const d = Number(days);
  const ratePct = Number(monthlyRatePct);
  if (!Number.isFinite(d) || d <= 0) return null;
  if (!Number.isFinite(ratePct) || ratePct < 0) return null;
  const r = ratePct / 100;
  const growth = Math.pow(1 + r, d / 30);
  const factor = growth - 1;
  const cashDiscountFactor = growth > 0 ? 1 - 1 / growth : 0;
  const step = creditRoundStep(currency);
  const rawExtra = P * factor;
  const extra = roundUpToStep(rawExtra, step);
  const rawMaxCashDiscount = P * cashDiscountFactor;
  const maxCashDiscount = Math.min(P, Math.floor((rawMaxCashDiscount + 1e-9) / step) * step);
  return {
    principal: P,
    initialPayment: init,
    days: d,
    monthlyRatePct: ratePct,
    factor,
    markupPct: factor * 100,
    rawExtra,
    extra,
    suggestedDeferredTotal: P + extra,
    suggestedTotal: init + P + extra,
    cashDiscountFactor,
    cashDiscountPct: cashDiscountFactor * 100,
    rawMaxCashDiscount,
    maxCashDiscount,
    step,
  };
}

function calculateInstallmentPlan({
  principal,
  monthlyRatePct,
  count = 3,
  intervalDays = 30,
  currency = 'تومان',
  initialPayment = 0,
  startDateJalali = '',
  addDaysFn = null,
} = {}) {
  const P = Math.max(0, Number(principal) || 0);
  const init = Math.max(0, Number(initialPayment) || 0);
  const n = Math.floor(Number(count));
  const interval = Math.floor(Number(intervalDays));
  const ratePct = Number(monthlyRatePct);
  if (!Number.isFinite(n) || n < 2 || n > 36) return null;
  if (!Number.isFinite(interval) || interval <= 0) return null;
  if (!Number.isFinite(ratePct) || ratePct < 0) return null;
  const r = ratePct / 100;
  const periodRate = Math.pow(1 + r, interval / 30) - 1;
  const rawInstallment = periodRate === 0
    ? (P / n)
    : (P * periodRate / (1 - Math.pow(1 + periodRate, -n)));
  const rawTotal = rawInstallment * n;
  const step = creditRoundStep(currency);
  const totalInstallments = roundUpToStep(rawTotal, step);
  let regularAmount = roundUpToStep(rawInstallment, step);
  if (regularAmount * (n - 1) > totalInstallments) {
    regularAmount = Math.floor(totalInstallments / (n * step)) * step;
  }
  const lastAmount = totalInstallments - regularAmount * (n - 1);
  const rows = [];
  for (let k = 1; k <= n; k++) {
    const dueDate = typeof addDaysFn === 'function' && startDateJalali
      ? addDaysFn(startDateJalali, k * interval)
      : '';
    rows.push({
      index: k,
      dueDate,
      amount: k === n ? lastAmount : regularAmount,
    });
  }
  const extraOverCash = Math.max(0, totalInstallments - P);
  return {
    principal: P,
    initialPayment: init,
    count: n,
    intervalDays: interval,
    monthlyRatePct: ratePct,
    periodRate,
    rawInstallment,
    regularAmount,
    lastAmount,
    totalInstallments,
    totalWithInitial: init + totalInstallments,
    extraOverCash,
    extraPct: P > 0 ? (extraOverCash / P) * 100 : 0,
    step,
    rows,
  };
}

// مبلغ سند مبناست. نرخ سیاست مالی برای پیشنهاد قیمت به کار می‌رود.
function buildInstallmentSchedule(total, initial, options, addDays) {
  const count = Number(options?.count);
  const intervalDays = Number(options?.intervalDays);
  const first = options?.first;
  const principal = total - initial;
  if (![total, initial, count, intervalDays].every(Number.isSafeInteger) ||
      initial < 0 || count < 2 || count > 36 || principal < count ||
      intervalDays < 1 || intervalDays > 365 || !first || financeDateKey(addDays(first, 0)) !== financeDateKey(first)) return null;
  const base = Math.floor(principal / count);
  const rows = Array.from({ length: count }, (_, i) => ({
    index: i + 1,
    dueDate: addDays(first, i * intervalDays),
    amount: base + (i < principal % count ? 1 : 0),
  }));
  return rows.every(row => row.dueDate) ? { count, intervalDays, first, initial, rows } : null;
}

function installmentLedger(document, payments, today, mainCurrency, reserveCheques = false) {
  const plan = document.installments;
  if (!plan?.rows?.length || (document.status && document.status !== 'final')) return [];
  const invoice = Array.isArray(document.package_ids);
  const total = Number(document.total_amount) + Number(document.initial_cost || 0);
  let balance = Math.max(0, total - (invoice ? invoiceReturnedCredit(document) : 0));
  const rows = plan.rows.map(row => ({ ...row, paid: 0, remaining: row.amount }));
  const receipts = [];
  for (const payment of payments) {
    if (String(payment.student_id) !== String(document.student_id) ||
        (payment.currency || mainCurrency) !== (document.currency || mainCurrency)) continue;
    const pending = payment.cheque && Number(payment.cheque.status) === 0;
    if (payment.cheque && Number(payment.cheque.status) !== 1 && !(pending && reserveCheques)) continue;
    const linked = invoice ? paymentInvoiceShare(payment, document) : String(payment.package_id) === String(document.id);
    if (!linked) continue;
    const amount = pending ? Number(payment.cheque.amount) :
      invoice && !payment.package_id ? linked : Number(payment.amount);
    balance -= amount;
    if (amount > 0) receipts.push({ amount, target: Number(payment.installment_index) });
  }
  // دریافتی‌های بدون شماره ابتدا پیش‌پرداخت را پوشش می‌دهند.
  let initial = plan.initial;
  for (const receipt of receipts) {
    if (receipt.target) continue;
    const used = Math.min(initial, receipt.amount);
    initial -= used;
    receipt.amount -= used;
  }
  for (const receipt of receipts) {
    const target = rows[receipt.target - 1];
    if (!target) continue;
    const used = Math.min(target.remaining, receipt.amount);
    target.paid += used;
    target.remaining -= used;
    receipt.amount -= used;
  }
  let rest = receipts.reduce((sum, receipt) => sum + receipt.amount, 0);
  for (const row of rows) {
    const used = Math.min(row.remaining, rest);
    row.paid += used;
    row.remaining -= used;
    rest -= used;
  }
  // مرجوعی از آخرین مانده‌ها کم می‌شود. در صورت حذف پیش‌پرداخت، کسری به قسط اول برمی‌گردد.
  let left = Math.max(0, balance);
  rows[0].remaining += initial;
  for (const row of rows) {
    row.remaining = Math.min(left, row.remaining);
    left -= row.remaining;
    row.status = !row.remaining ? (row.paid >= row.amount ? 'paid' : 'closed') :
      financeDateKey(row.dueDate) < financeDateKey(today) ? 'overdue' : row.paid ? 'partial' : 'waiting';
  }
  return rows;
}

function installmentDocuments(data) {
  return [...(data.packages || []), ...(data.invoices || [])].filter(row => row.installments &&
    (!row.status || row.status === 'final'));
}

function formatInstallmentPlanText({
  plan,
  currency = 'تومان',
  initialPayment = 0,
  customerName = '',
  lang = 'fa',
  fmtNum = String,
  fmtDate = d => d,
} = {}) {
  if (!plan || !Array.isArray(plan.rows) || !plan.rows.length) return '';
  const en = lang === 'en';
  const lines = [];
  lines.push(en
    ? (customerName ? `Installment schedule — ${customerName}` : 'Installment schedule')
    : (customerName ? `برنامه اقساط — ${customerName}` : 'برنامه اقساط'));
  if (initialPayment > 0) {
    lines.push(en
      ? `Initial payment: ${fmtNum(initialPayment)} ${currency}`
      : `دریافت اولیه: ${fmtNum(initialPayment)} ${currency}`);
  }
  plan.rows.forEach(row => {
    const datePart = row.dueDate ? ` — ${fmtDate(row.dueDate)}` : '';
    lines.push(en
      ? `${fmtNum(row.index)}.${datePart ? ' ' + fmtDate(row.dueDate) + ':' : ''} ${fmtNum(row.amount)} ${currency}`
      : `قسط ${fmtNum(row.index)}${datePart}: ${fmtNum(row.amount)} ${currency}`);
  });
  lines.push(en
    ? `Total installments: ${fmtNum(plan.totalInstallments)} ${currency}`
    : `جمع اقساط: ${fmtNum(plan.totalInstallments)} ${currency}`);
  if (initialPayment > 0) {
    lines.push(en
      ? `Grand total: ${fmtNum(plan.totalWithInitial)} ${currency}`
      : `جمع کل با دریافت اولیه: ${fmtNum(plan.totalWithInitial)} ${currency}`);
  }
  return lines.join('\n');
}

function calculateDiscountExtraSalesPct(prevMargin, nextMargin) {
  if (!Number.isFinite(prevMargin) || !Number.isFinite(nextMargin)) return null;
  if (prevMargin <= 0 || nextMargin <= 0 || nextMargin >= prevMargin - 1e-9) return null;
  return ((prevMargin / nextMargin) - 1) * 100;
}

function calculateProductMargin({ unitCost, sellingPrice = 0, minMarginPct, currency = 'تومان' } = {}) {
  const cost = Number(unitCost);
  if (!Number.isFinite(cost) || cost <= 0) return null;
  const price = Number(sellingPrice);
  const validPrice = Number.isFinite(price) && price > 0 ? price : 0;
  const hasMinMargin = typeof minMarginPct === 'number' && Number.isFinite(minMarginPct) && minMarginPct >= 0 && minMarginPct <= MIN_PROFIT_MAX_PCT;
  const marginPct = validPrice > 0 ? profitOnCostPct(validPrice, cost) : null;
  const rawSuggestedPrice = hasMinMargin ? priceForProfitPct(cost, minMarginPct) : null;
  const step = creditRoundStep(currency);
  const suggestedPrice = rawSuggestedPrice != null ? roundUpToStep(rawSuggestedPrice, step) : null;
  const belowCost = validPrice > 0 && validPrice < cost;
  const belowMin = validPrice > 0 && hasMinMargin && marginPct < minMarginPct - 1e-9;
  const status = belowCost ? 'loss' : (belowMin ? 'low' : 'ok');
  return {
    unitCost: cost,
    sellingPrice: validPrice,
    marginPct,
    hasMinMargin,
    minMarginPct: hasMinMargin ? minMarginPct : undefined,
    rawSuggestedPrice,
    suggestedPrice,
    belowCost,
    belowMin,
    status,
    step,
  };
}

// lines[].minMarginPct (اختیاری): حداقل سود دسته همان کالا. حداقل کل فاکتور، میانگین به نسبت بهای خرید ردیف‌هاست.
function calculateInvoiceProfit({ lines = [], invoiceDiscount = 0, minMarginPct: defaultMinPct, currency = 'تومان' } = {}) {
  const validMin = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MIN_PROFIT_MAX_PCT;
  const lineMins = (Array.isArray(lines) ? lines : []).map(row => validMin(row?.minMarginPct) ? row.minMarginPct : validMin(defaultMinPct) ? defaultMinPct : null);
  const normalized = (Array.isArray(lines) ? lines : []).map((row) => {
    const gross = Number.isFinite(Number(row?.gross)) && Number(row.gross) >= 0 ? Math.round(Number(row.gross)) : 0;
    const lineDiscount = Number.isFinite(Number(row?.discount)) && Number(row.discount) >= 0 ? Math.min(gross, Math.round(Number(row.discount))) : 0;
    const eligible = Math.max(0, gross - lineDiscount);
    const qty = Number(row?.quantity);
    const unitCost = Number(row?.unitCost);
    return { gross, lineDiscount, eligible, qty, unitCost, invoiceDiscountShare: 0 };
  });
  const totalEligible = normalized.reduce((sum, r) => sum + r.eligible, 0);
  const clampedDiscount = Math.max(0, Math.min(totalEligible, Math.round(Number(invoiceDiscount) || 0)));
  if (clampedDiscount > 0 && totalEligible > 0) {
    const denom = BigInt(totalEligible);
    const discBig = BigInt(clampedDiscount);
    const shares = normalized.map((row, index) => {
      const weight = BigInt(row.eligible) * discBig;
      row.invoiceDiscountShare = Number(weight / denom);
      return { index, remainder: weight % denom };
    });
    const remaining = clampedDiscount - normalized.reduce((sum, r) => sum + r.invoiceDiscountShare, 0);
    shares.sort((a, b) => (a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1));
    shares.slice(0, remaining).forEach(({ index }) => { normalized[index].invoiceDiscountShare++; });
  }

  let pricedLineCount = 0;
  let unpricedLineCount = 0;
  let pricedGrossRevenue = 0;
  let pricedRevenue = 0;
  let pricedCost = 0;

  const pricedMins = [];
  const analyzedLines = normalized.map((row, index) => {
    const netRevenue = Math.max(0, row.eligible - row.invoiceDiscountShare);
    const hasCost = Number.isFinite(row.unitCost) && row.unitCost > 0 && Number.isFinite(row.qty) && row.qty > 0;
    if (!hasCost) {
      if (row.gross > 0) unpricedLineCount++;
      return {
        hasCost: false,
        gross: row.gross,
        lineDiscount: row.lineDiscount,
        invoiceDiscountShare: row.invoiceDiscountShare,
        netRevenue,
        cost: null,
        profit: null,
        margin: null,
        marginPct: null,
        prevMargin: null,
        prevMarginPct: null,
        extraSalesPct: null,
        status: 'none',
      };
    }
    const cost = Math.round(row.qty * row.unitCost);
    const profit = netRevenue - cost;
    // نسبت سود به فروش فقط برای محاسبه «چقدر بیشتر بفروشی» است؛ درصد نمایشی marginPct است.
    const margin = netRevenue > 0 ? profit / netRevenue : (cost > 0 ? -Infinity : null);
    const marginPct = netRevenue > 0 ? profitOnCostPct(netRevenue, cost) : null;
    const prevMargin = row.gross > 0 ? (row.gross - cost) / row.gross : null;
    const lineTotalDiscount = row.gross - netRevenue;
    const extraSalesPct = lineTotalDiscount > 0 ? calculateDiscountExtraSalesPct(prevMargin, margin) : null;
    const status = profit < 0
      ? 'loss'
      : (lineMins[index] != null && marginPct != null && marginPct < lineMins[index] - 1e-9 ? 'low' : 'ok');
    pricedMins.push({ pct: lineMins[index], cost });

    pricedLineCount++;
    pricedGrossRevenue += row.gross;
    pricedRevenue += netRevenue;
    pricedCost += cost;

    return {
      hasCost: true,
      gross: row.gross,
      lineDiscount: row.lineDiscount,
      invoiceDiscountShare: row.invoiceDiscountShare,
      netRevenue,
      cost,
      profit,
      margin,
      marginPct,
      ...(lineMins[index] != null ? { minMarginPct: lineMins[index] } : {}),
      prevMargin,
      extraSalesPct,
      status,
    };
  });
  const known = pricedMins.filter(row => row.pct != null);
  const sameMin = known.every(row => row.pct === known[0].pct);
  const minMarginPct = !known.length ? (validMin(defaultMinPct) ? defaultMinPct : undefined)
    : sameMin && known.length === pricedMins.length ? known[0].pct
    : known.length && pricedCost > 0 ? known.reduce((sum, row) => sum + row.pct * row.cost, 0) / pricedCost : known[0].pct;
  const hasMinMargin = minMarginPct !== undefined;

  const totalProfit = pricedLineCount > 0 ? pricedRevenue - pricedCost : null;
  const totalMargin = pricedLineCount > 0
    ? (pricedRevenue > 0 ? totalProfit / pricedRevenue : (pricedCost > 0 ? -Infinity : null))
    : null;
  const totalMarginPct = pricedLineCount > 0 && pricedRevenue > 0 ? profitOnCostPct(pricedRevenue, pricedCost) : null;
  const totalPrevMargin = pricedLineCount > 0 && pricedGrossRevenue > 0
    ? (pricedGrossRevenue - pricedCost) / pricedGrossRevenue
    : null;
  const totalDiscount = pricedLineCount > 0 ? pricedGrossRevenue - pricedRevenue : 0;
  const totalExtraSalesPct = totalDiscount > 0
    ? calculateDiscountExtraSalesPct(totalPrevMargin, totalMargin)
    : null;
  const status = pricedLineCount === 0
    ? 'none'
    : (totalProfit < 0
      ? 'loss'
      : (hasMinMargin && totalMarginPct != null && totalMarginPct < minMarginPct - 1e-9 ? 'low' : 'ok'));

  return {
    lines: analyzedLines,
    hasMinMargin,
    minMarginPct: hasMinMargin ? minMarginPct : undefined,
    currency,
    pricedLineCount,
    unpricedLineCount,
    pricedGrossRevenue,
    pricedRevenue,
    pricedCost,
    totalProfit,
    totalMargin,
    totalMarginPct,
    totalPrevMargin,
    totalDiscount,
    totalExtraSalesPct,
    status,
  };
}

// ── سقف اعتبار عددی مشتری ──
// خالی = بدون سقف؛ صفر = فقط نقدی. مرورگر و سرور از همین توابع استفاده می‌کنند.
function sanitizeCreditLimit(raw) {
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0 ? raw : undefined;
}

function parseCreditLimitInput(raw) {
  const text = _fpNormalizeDigits(raw).replace(/[,،٬\s]/g, '');
  if (!text) return { ok: true, value: undefined };
  const value = /^\d+$/.test(text) ? sanitizeCreditLimit(Number(text)) : undefined;
  return value === undefined ? { ok: false } : { ok: true, value };
}

// چک وصول‌نشده در برنامه با مبلغ صفر ثبت می‌شود، پس مانده بدهی خودش آن را دارد؛ جمع دوباره‌اش بدهی را دو برابر نشان می‌داد.
// اگر ردیفی قدیمی مبلغ چک وصول‌نشده را «دریافت‌شده» حساب کرده باشد، اینجا دریافت حساب نمی‌شود.
function customerCreditPosition({ wallet = 0, packages = [], payments = [], isMain = () => true, isChargeable = () => true } = {}) {
  let due = 0, later = 0, paid = 0, cheques = 0;
  for (const row of packages) {
    if (!row || !isMain(row.currency)) continue;
    const amount = (Number(row.total_amount) || 0) + (Number(row.initial_cost) || 0);
    due += amount;
    if (!isChargeable(row)) later += amount;
  }
  for (const row of payments) {
    if (!row || !isMain(row.currency)) continue;
    if (!row.cheque || Number(row.cheque.status) === 1) paid += Number(row.amount) || 0;
    else if ((Number(row.cheque.status) || 0) === 0) cheques += Number(row.cheque.amount) || Number(row.amount) || 0;
  }
  const net = due - paid - (Number(wallet) || 0);
  const used = Math.max(0, net);
  const pendingCheques = Math.min(Math.max(0, cheques), used);
  const notDueYet = Math.min(Math.max(0, later), used - pendingCheques);
  return { net, used, pendingCheques, notDueYet, openDebt: used - pendingCheques - notDueYet };
}

// action: ok، warn (فقط هشدار)، block (پرسنل)، override (مدیر باید با دلیل تأیید کند).
// فروشی که چیزی به بدهی اضافه نمی‌کند (نقدی) هیچ‌وقت متوقف نمی‌شود، حتی اگر مشتری از قبل از سقف رد شده باشد.
function evaluateCreditLimit({ limit, position, newUnpaid = 0, mode, isStaff = false } = {}) {
  const cap = sanitizeCreditLimit(limit);
  if (cap === undefined || !position) return null;
  const added = Number(newUnpaid) || 0;
  const after = Math.max(0, position.net + added);
  const over = Math.max(0, after - cap);
  const exceeded = added > 0 && over > 0;
  const action = !exceeded ? 'ok' : mode !== 'block' ? 'warn' : isStaff ? 'block' : 'override';
  return { ...position, limit: cap, newUnpaid: Math.max(0, added), after, over, exceeded, action, remaining: Math.max(0, cap - after) };
}

// اگر history سقف و وضعیت اعتبار داشته باشد، پیشنهاد هم آن را در نظر می‌گیرد؛ بدون سقف چیزی عوض نمی‌شود.
function evaluateCustomerCreditTerms(history) {
  const terms = _creditTermsFromHistory(history);
  const credit = history && typeof history === 'object'
    ? evaluateCreditLimit({ limit: history.creditLimit, position: history.creditPosition }) : null;
  if (!credit) return terms;
  if (!(credit.over > 0)) return { ...terms, credit };
  const reasons = [{ kind: 'limit', limit: credit.limit, used: credit.used, over: credit.over }, ...terms.reasons.filter(row => row.kind !== 'clean')];
  return { ...terms, level: 'strict', maxDays: 0, minUpfrontPct: 50, hasHistory: true, reasons, credit };
}

function _creditTermsFromHistory(history) {
  if (!history || typeof history !== 'object') {
    return {
      level: 'none',
      maxDays: null,
      minUpfrontPct: null,
      reasons: [],
      hasHistory: false,
    };
  }
  const delayDays = history.delayDays != null && Number.isFinite(Number(history.delayDays))
    ? Math.max(0, Number(history.delayDays))
    : null;
  const bouncedCheques = Number.isFinite(Number(history.bouncedCheques))
    ? Math.max(0, Math.floor(Number(history.bouncedCheques)))
    : 0;
  const openBalance = Number.isFinite(Number(history.openBalance))
    ? Math.max(0, Number(history.openBalance))
    : 0;
  const hasHistory = Boolean(history.hasHistory || delayDays != null || bouncedCheques > 0 || openBalance > 0);
  if (!hasHistory) {
    return {
      level: 'none',
      maxDays: null,
      minUpfrontPct: null,
      reasons: [],
      hasHistory: false,
    };
  }
  const reasons = [];
  if (bouncedCheques > 0) reasons.push({ kind: 'bounced', count: bouncedCheques });
  if (delayDays != null && delayDays > 15) reasons.push({ kind: 'delay', days: delayDays });
  if (openBalance > 0) reasons.push({ kind: 'balance', amount: openBalance });

  if (bouncedCheques > 0) {
    return {
      level: 'strict',
      maxDays: 0,
      minUpfrontPct: 50,
      reasons,
      hasHistory: true,
    };
  }
  if ((delayDays != null && delayDays > 15) || openBalance > 0) {
    return {
      level: 'caution',
      maxDays: 30,
      minUpfrontPct: 30,
      reasons,
      hasHistory: true,
    };
  }
  return {
    level: 'free',
    maxDays: null,
    minUpfrontPct: 0,
    reasons: [{ kind: 'clean', delayDays, bouncedCheques: 0, openBalance: 0 }],
    hasHistory: true,
  };
}

function analyzeSupplierProfile({
  supplierId,
  purchases = [],
  products = [],
  mainCurrency = 'تومان',
  jalaliDayNumFn = null,
  resolveProductIdFn = null,
} = {}) {
  const targetId = String(supplierId ?? '').trim();
  if (!targetId) {
    return { supplierId: '', avgPaymentTermDays: null, termSampleCount: 0, comparisons: [], bestCheaperHighlight: null, priceTrends: [] };
  }
  const dayOf = d => (typeof jalaliDayNumFn === 'function' ? jalaliDayNumFn(d) : null);
  const nameById = new Map();
  const idByKey = new Map();
  const normKey = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  for (const pt of Array.isArray(products) ? products : []) {
    if (!pt || pt.id == null) continue;
    const pid = String(pt.id);
    const label = String(pt.label || pt.name || '').trim();
    nameById.set(pid, label || pid);
    if (label) idByKey.set(normKey(label), pid);
  }
  const resolvePid = (item) => {
    if (typeof resolveProductIdFn === 'function') {
      const resolved = resolveProductIdFn(item);
      if (resolved) return String(resolved);
    }
    if (item?.type_id != null && item.type_id !== '') return String(item.type_id);
    const k = normKey(item?.name);
    return k && idByKey.has(k) ? idByKey.get(k) : '';
  };

  const validPurchases = (Array.isArray(purchases) ? purchases : [])
    .filter(p => p && p.status !== 'cancelled' && (String(p.currency || '').trim() || mainCurrency) === mainCurrency)
    .map((p, idx) => ({ row: p, day: dayOf(p.date_jalali), idx }))
    .sort((a, b) => {
      const da = a.day != null ? a.day : -Infinity;
      const db = b.day != null ? b.day : -Infinity;
      if (da !== db) return db - da;
      return (Number(b.row.id) || 0) - (Number(a.row.id) || 0) || (b.idx - a.idx);
    });

  const termSamples = [];
  const productSupplierPrices = new Map();

  for (const { row, day } of validPurchases) {
    const sid = String(row.supplier_id ?? '').trim();
    if (!sid) continue;
    if (sid === targetId) {
      const dueStr = row.due_date_jalali || row.due_date || '';
      const dueDay = dueStr ? dayOf(dueStr) : null;
      if (day != null && dueDay != null && dueDay >= day) {
        termSamples.push(dueDay - day);
      }
    }
    for (const item of Array.isArray(row.items) ? row.items : []) {
      const price = Number(item?.unit_price);
      if (!Number.isFinite(price) || price <= 0) continue;
      const pid = resolvePid(item);
      if (!pid) continue;
      if (!nameById.has(pid) && item?.name) nameById.set(pid, String(item.name).trim());
      if (!productSupplierPrices.has(pid)) productSupplierPrices.set(pid, new Map());
      const bySupplier = productSupplierPrices.get(pid);
      if (!bySupplier.has(sid)) bySupplier.set(sid, []);
      bySupplier.get(sid).push({ price, date: row.date_jalali || '', day });
    }
  }

  const avgPaymentTermDays = termSamples.length
    ? Math.round(termSamples.reduce((a, b) => a + b, 0) / termSamples.length)
    : null;

  const comparisons = [];
  const priceTrends = [];

  for (const [pid, bySupplier] of productSupplierPrices.entries()) {
    const ownHistory = bySupplier.get(targetId);
    if (!ownHistory || !ownHistory.length) continue;
    const productName = nameById.get(pid) || pid;
    const ownLatest = ownHistory[0];

    const otherPrices = [];
    for (const [sid, hist] of bySupplier.entries()) {
      if (sid === targetId || !hist.length) continue;
      otherPrices.push(hist[0].price);
    }
    if (otherPrices.length > 0) {
      const otherAvgPrice = otherPrices.reduce((a, b) => a + b, 0) / otherPrices.length;
      const diffPct = otherAvgPrice > 0 ? ((ownLatest.price - otherAvgPrice) / otherAvgPrice) * 100 : 0;
      const relation = diffPct < -0.05 ? 'cheaper' : (diffPct > 0.05 ? 'pricier' : 'same');
      comparisons.push({
        productId: pid,
        productName,
        supplierPrice: ownLatest.price,
        otherAvgPrice: Math.round(otherAvgPrice),
        otherSupplierCount: otherPrices.length,
        diffPct,
        cheaperPct: diffPct < -0.05 ? Math.abs(diffPct) : 0,
        relation,
      });
    }

    if (ownHistory.length >= 2) {
      const prev = ownHistory[1];
      if (prev.price > 0) {
        const changePct = ((ownLatest.price - prev.price) / prev.price) * 100;
        const direction = changePct > 0.05 ? 'up' : (changePct < -0.05 ? 'down' : 'flat');
        priceTrends.push({
          productId: pid,
          productName,
          prevPrice: prev.price,
          latestPrice: ownLatest.price,
          prevDate: prev.date,
          latestDate: ownLatest.date,
          changePct,
          direction,
        });
      }
    }
  }

  comparisons.sort((a, b) => a.diffPct - b.diffPct);
  const cheaperList = comparisons.filter(c => c.relation === 'cheaper');
  const bestCheaperHighlight = cheaperList.length ? cheaperList[0] : null;
  priceTrends.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));

  return {
    supplierId: targetId,
    avgPaymentTermDays,
    termSampleCount: termSamples.length,
    comparisons,
    bestCheaperHighlight,
    priceTrends,
  };
}

function findSlowMovingProducts({
  products = [],
  purchases = [],
  packages = [],
  todayDayNum,
  thresholdDays = 90,
  mainCurrency = 'تومان',
  jalaliDayNumFn = null,
  resolveProductIdFn = null,
} = {}) {
  const threshold = Math.max(1, Math.floor(Number(thresholdDays) || 90));
  if (!Number.isFinite(Number(todayDayNum))) return [];
  const today = Number(todayDayNum);
  const dayOf = d => (typeof jalaliDayNumFn === 'function' ? jalaliDayNumFn(d) : null);
  const normKey = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

  const nameById = new Map();
  const idByKey = new Map();
  for (const pt of Array.isArray(products) ? products : []) {
    if (!pt || pt.id == null) continue;
    const pid = String(pt.id);
    const label = String(pt.label || pt.name || '').trim();
    nameById.set(pid, label || pid);
    if (label) idByKey.set(normKey(label), pid);
  }
  const resolvePid = (item) => {
    if (typeof resolveProductIdFn === 'function') {
      const resolved = resolveProductIdFn(item);
      if (resolved) return String(resolved);
    }
    if (item?.type_id != null && item.type_id !== '') return String(item.type_id);
    const k = normKey(item?.name);
    return k && idByKey.has(k) ? idByKey.get(k) : '';
  };

  const validPurchases = (Array.isArray(purchases) ? purchases : [])
    .filter(p => p && p.status !== 'cancelled' && (String(p.currency || '').trim() || mainCurrency) === mainCurrency)
    .map((p, idx) => ({ row: p, day: dayOf(p.date_jalali), idx }))
    .sort((a, b) => {
      const da = a.day != null ? a.day : -Infinity;
      const db = b.day != null ? b.day : -Infinity;
      if (da !== db) return db - da;
      return (Number(b.row.id) || 0) - (Number(a.row.id) || 0) || (b.idx - a.idx);
    });

  const lastBuyByProduct = new Map();
  for (const { row, day } of validPurchases) {
    for (const item of Array.isArray(row.items) ? row.items : []) {
      const price = Number(item?.unit_price);
      if (!Number.isFinite(price) || price <= 0) continue;
      const pid = resolvePid(item);
      if (!pid || lastBuyByProduct.has(pid)) continue;
      lastBuyByProduct.set(pid, {
        price,
        date: row.date_jalali || '',
        day,
        supplierId: row.supplier_id != null ? String(row.supplier_id) : '',
      });
    }
  }

  const salesByProduct = new Map();
  for (const pkg of Array.isArray(packages) ? packages : []) {
    if (!pkg || pkg.sale_return || pkg.type_id == null || pkg.type_id === '') continue;
    const pid = resolvePid(pkg);
    if (!pid || !lastBuyByProduct.has(pid)) continue;
    const saleDay = dayOf(pkg.start_date);
    if (!salesByProduct.has(pid)) {
      salesByProduct.set(pid, { lastSaleDay: null, lastSaleDate: '', buyers: new Map() });
    }
    const entry = salesByProduct.get(pid);
    if (saleDay != null && (entry.lastSaleDay == null || saleDay > entry.lastSaleDay)) {
      entry.lastSaleDay = saleDay;
      entry.lastSaleDate = pkg.start_date || '';
    }
    if (pkg.student_id != null && pkg.student_id !== '') {
      const sid = String(pkg.student_id);
      const prevDay = entry.buyers.get(sid);
      if (prevDay == null || (saleDay != null && saleDay > prevDay)) {
        entry.buyers.set(sid, saleDay != null ? saleDay : -Infinity);
      }
    }
  }

  const slow = [];
  for (const [pid, buy] of lastBuyByProduct.entries()) {
    if (!nameById.has(pid)) continue;
    const sale = salesByProduct.get(pid);
    const hasSale = !!(sale && sale.lastSaleDay != null);
    const daysSinceLastSale = hasSale ? (today - sale.lastSaleDay) : null;
    const daysSinceLastBuy = buy.day != null ? (today - buy.day) : null;
    const isSlow = hasSale
      ? daysSinceLastSale >= threshold
      : (daysSinceLastBuy != null && daysSinceLastBuy >= threshold);
    if (!isSlow) continue;
    const buyerStudentIds = sale
      ? [...sale.buyers.entries()].sort((a, b) => b[1] - a[1]).map(([sid]) => sid)
      : [];
    slow.push({
      productId: pid,
      productName: nameById.get(pid),
      lastBuyPrice: buy.price,
      lastBuyDate: buy.date,
      lastSupplierId: buy.supplierId,
      lastSaleDate: sale ? sale.lastSaleDate : '',
      daysSinceLastSale,
      neverSold: !hasSale,
      daysSinceLastBuy,
      inactiveDays: hasSale ? daysSinceLastSale : daysSinceLastBuy,
      buyerStudentIds,
      minLossPrice: buy.price,
      isApproximate: true,
    });
  }

  slow.sort((a, b) => (b.inactiveDays || 0) - (a.inactiveDays || 0));
  return slow;
}

// «خرید با بودجه»: از یک تأمین‌کننده با سقف مبلغ، چه کالایی و چند عدد بخریم.
// تقاضا = میانگین فروش روزانه ۹۰ روز اخیر (برای کالای تازه، از اولین خرید یا فروشش).
// بودجه پله‌پله خرج می‌شود: اول نیاز روزهای نزدیک همه کالاها، بعد روزهای دورتر؛ در هر پله
// کالای پرسودتر جلوتر است. پس یک کالای پرفروش همه بودجه را نمی‌برد.
// salesHistory: فروش ماهانه واردشده از نرم‌افزار قبلی، [{ type_id, months: {'1404/07': تعداد}, from, to }].
// lostDemand: «مشتری خواست، نداشتیم»؛ به فروش ۹۰ روز اخیر اضافه می‌شود، چون آن هم تقاضاست.
// saleNoteFn(product, dayNum): تجربه فروشنده برای آن روز، { factor, lunar, label } یا null.
//   روزهای گذشته هم با همان ضریب اصلاح می‌شود (رمضانِ بی‌فروش، فروش عادی را کم نشان ندهد).
//   تجربه‌ای با تاریخ شمسی ثابت، جای «فصل پارسال» می‌نشیند تا یک چیز دو بار حساب نشود.
// فصل = فروش همین روزها در سال گذشته نسبت به ۹۰ روز پیش از آن؛ فقط وقتی هر دو بازه داده دارند.
function planBudgetPurchase({
  supplierId,
  budget,
  coverDays = 30,
  products = [],
  purchases = [],
  packages = [],
  salesHistory = [],
  lostDemand = [],
  saleNoteFn = null,
  todayDayNum,
  mainCurrency = 'تومان',
  jalaliDayNumFn = null,
  resolveProductIdFn = null,
  windowDays = 90,
} = {}) {
  const cap = Math.max(0, Math.floor(Number(budget) || 0));
  const cover = Math.min(365, Math.max(1, Math.round(Number(coverDays) || 30)));
  const today = Number(todayDayNum);
  const result = { budget: cap, coverDays: cover, total: 0, left: cap, needTotal: 0, items: [], skipped: [], supplierProducts: 0, seasonReady: false };
  if (!Number.isFinite(today)) return result;
  const dayOf = value => {
    const day = typeof jalaliDayNumFn === 'function' && value ? jalaliDayNumFn(value) : null;
    return Number.isFinite(day) ? day : null;
  };
  const normKey = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const byId = new Map();
  const idByName = new Map();
  for (const product of products || []) {
    if (product?.id == null) continue;
    byId.set(String(product.id), product);
    if (product.label) idByName.set(normKey(product.label), String(product.id));
  }
  const resolve = row => (typeof resolveProductIdFn === 'function' && resolveProductIdFn(row))
    || (row?.type_id != null && row.type_id !== '' ? String(row.type_id) : idByName.get(normKey(row?.name)) || '');
  const inMain = row => (String(row?.currency || '').trim() || mainCurrency) === mainCurrency;
  const qtyOf = row => (row?.sale_return || Number(row?.quantity) > 0 ? Number(row.quantity) : 1);

  const buys = new Map();
  for (const purchase of purchases || []) {
    if (!purchase || purchase.status === 'cancelled' || purchase.deleted_at) continue;
    const day = dayOf(purchase.date_jalali);
    for (const item of Array.isArray(purchase.items) ? purchase.items : []) {
      const id = resolve(item);
      if (!byId.has(id)) continue;
      const entry = buys.get(id) || { firstDay: null, mine: false, price: 0, priceDay: -Infinity, priceRow: -Infinity };
      if (day != null && (entry.firstDay == null || day < entry.firstDay)) entry.firstDay = day;
      if (String(purchase.supplier_id) === String(supplierId)) {
        entry.mine = true;
        const price = Number(item.unit_price) || 0;
        const at = day ?? -Infinity;
        const rowId = Number(purchase.id) || 0;
        if (price > 0 && inMain(purchase) && (at > entry.priceDay || (at === entry.priceDay && rowId >= entry.priceRow))) {
          Object.assign(entry, { price, priceDay: at, priceRow: rowId });
        }
      }
      buys.set(id, entry);
    }
  }

  // ── فروش واردشده: هر ماه بین روزهای همان ماه (تا مرز فایل) یکنواخت پخش می‌شود ──
  const history = new Map();
  let historyFrom = Infinity;
  let historyTo = -Infinity;
  for (const row of salesHistory || []) {
    const id = resolve({ type_id: row?.type_id });
    if (!byId.has(id) || !row.months) continue;
    const rowFrom = dayOf(row.from) ?? -Infinity;
    const rowTo = dayOf(row.to) ?? Infinity;
    for (const [month, value] of Object.entries(row.months)) {
      const [year, m] = month.split('/').map(Number);
      const first = dayOf(`${month}/01`);
      const next = dayOf(m === 12 ? `${year + 1}/01/01` : `${year}/${String(m + 1).padStart(2, '0')}/01`);
      if (first == null || next == null) continue;
      const start = Math.max(first, rowFrom);
      const end = Math.min(next - 1, rowTo, today);
      if (end < start) continue;
      historyFrom = Math.min(historyFrom, start);
      historyTo = Math.max(historyTo, end);
      if (!(Number(value) > 0)) continue;
      if (!history.has(id)) history.set(id, []);
      history.get(id).push({ start, end, qty: Number(value) });
    }
    if (Object.keys(row.months).length) {
      if (Number.isFinite(rowFrom)) historyFrom = Math.min(historyFrom, rowFrom);
      if (Number.isFinite(rowTo)) historyTo = Math.max(historyTo, Math.min(rowTo, today));
    }
  }

  const sales = new Map();
  const daily = new Map();
  let appFrom = Infinity;
  for (const sale of packages || []) {
    if (!sale || sale.type_id == null || sale.type_id === '') continue;
    const id = resolve(sale);
    const day = dayOf(sale.start_date);
    if (day == null || day > today || !byId.has(id)) continue;
    appFrom = Math.min(appFrom, day);
    if (!daily.has(id)) daily.set(id, []);
    daily.get(id).push({ day, qty: qtyOf(sale) });
    if (!buys.get(id)?.mine) continue;
    if (sale.sale_return) { // کالای برگشته از تعداد فروش کم می‌شود ولی خودش «فروش» نیست
      const sold = sales.get(id);
      if (sold && today - day < windowDays) {
        const qty = Math.min(sold.qty, -qtyOf(sale));
        sold.qty -= qty;
        if (inMain(sale)) { sold.amount = Math.max(0, sold.amount + Number(sale.total_amount) - (Number(sale.tax_amount) || 0)); sold.pricedQty = Math.max(0, sold.pricedQty - qty); }
      }
      continue;
    }
    const entry = sales.get(id) || { firstDay: day, lastDay: day, qty: 0, count: 0, amount: 0, pricedQty: 0 };
    entry.firstDay = Math.min(entry.firstDay, day);
    entry.lastDay = Math.max(entry.lastDay, day);
    if (today - day < windowDays) {
      entry.qty += qtyOf(sale);
      entry.count += 1;
      if (inMain(sale) && Number(sale.total_amount) > 0) {
        entry.amount += Number(sale.total_amount) - (Number(sale.tax_amount) || 0);
        entry.pricedQty += qtyOf(sale);
      }
    }
    sales.set(id, entry);
  }

  const recorded = (id, from, to) => Math.max(0, (daily.get(id) || []).reduce((sum, row) => sum + (row.day >= from && row.day <= to ? row.qty : 0), 0));
  const imported = (id, from, to) => (history.get(id) || []).reduce((sum, row) => {
    const days = Math.min(to, row.end) - Math.max(from, row.start) + 1;
    return days > 0 ? sum + (row.qty * days) / (row.end - row.start + 1) : sum;
  }, 0);
  // روزهایی که هم در فایل هست و هم در برنامه، یک فروش است نه دو فروش؛ پس بیشینه گرفته می‌شود.
  const soldBetween = (id, from, to) => {
    const split = Math.min(to, historyTo);
    if (!(split >= from)) return recorded(id, from, to);
    return Math.max(imported(id, from, split), recorded(id, from, split)) + (split < to ? recorded(id, split + 1, to) : 0);
  };
  const covered = (from, to) => to <= today && (from >= appFrom || (from >= historyFrom && (to <= historyTo || appFrom <= historyTo + 31)));

  const yearAgo = today - 365;
  const nextFrom = yearAgo + 1;
  const nextTo = yearAgo + cover;
  const baseFrom = yearAgo - windowDays + 1;
  result.seasonReady = covered(baseFrom, yearAgo) && covered(nextFrom, nextTo);
  const lastYear = id => ({ next: soldBetween(id, nextFrom, nextTo), usual: (soldBetween(id, baseFrom, yearAgo) / windowDays) * cover });
  const byCategory = new Map();
  if (result.seasonReady) {
    for (const [id, product] of byId) {
      if (!product.category) continue;
      const sum = byCategory.get(product.category) || { next: 0, usual: 0 };
      const own = lastYear(id);
      byCategory.set(product.category, { next: sum.next + own.next, usual: sum.usual + own.usual });
    }
  }
  // با فروش کم، نسبت دو عدد کوچک معنی ندارد: اول خود کالا، بعد دسته‌اش، وگرنه بدون اثر فصل.
  const seasonOf = (id, product) => {
    if (!result.seasonReady) return { factor: 1, from: '' };
    const own = lastYear(id);
    const group = byCategory.get(product.category);
    const pick = own.next + own.usual >= 10 ? [own, 'product'] : group && group.next + group.usual >= 20 ? [group, 'category'] : null;
    if (!pick) return { factor: 1, from: '', own };
    return { factor: Math.min(3, Math.max(0.4, (pick[0].next + 3) / (pick[0].usual + 3))), from: pick[1], own };
  };

  const unmet = new Map();
  for (const row of lostDemand || []) {
    if (!row || row.removed || row.type_id == null || !(Number(row.qty) > 0)) continue;
    const id = resolve({ type_id: row.type_id });
    const day = dayOf(row.date_jalali);
    if (day == null || day > today || today - day >= windowDays) continue;
    const entry = unmet.get(id) || { qty: 0, count: 0, firstDay: day };
    unmet.set(id, { qty: entry.qty + Number(row.qty), count: entry.count + 1, firstDay: Math.min(entry.firstDay, day) });
  }

  const candidates = [];
  for (const [id, buy] of buys) {
    if (!buy.mine) continue;
    const product = byId.get(id);
    if (product.archived) continue;
    result.supplierProducts += 1;
    const sold = sales.get(id);
    const price = buy.price || Number(product.buy_price) || 0;
    const tracked = product.track_stock === true;
    const stock = tracked ? Number(product.stock_qty) || 0 : null;
    const minStock = tracked ? Math.max(0, Number(product.min_stock) || 0) : 0;
    const sellPrice = sold?.pricedQty > 0 ? sold.amount / sold.pricedQty : Number(product.price) || 0;
    const marginPct = sellPrice > 0 ? profitOnCostPct(sellPrice, price) : null;
    const past = history.get(id) || [];
    const lastSale = Math.max(sold?.lastDay ?? -Infinity, ...past.map(row => row.end));
    const first = Math.min(buy.firstDay ?? today, sold?.firstDay ?? today, unmet.get(id)?.firstDay ?? today, ...past.map(row => row.start));
    const historyDays = Math.min(windowDays, Math.max(1, today - first + 1));
    // کمتر از دو هفته سابقه، فروش یک روز شلوغ را چند برابر نشان می‌دهد.
    const recentQty = soldBetween(id, today - windowDays + 1, today);
    const missed = unmet.get(id) || { qty: 0, count: 0 };
    const recentRate = recentQty / Math.max(14, historyDays);
    const noteOn = day => (typeof saleNoteFn === 'function' ? saleNoteFn(product, day) : null);
    let usualDays = 0;
    for (let i = 0; i < historyDays; i++) usualDays += noteOn(today - i)?.factor ?? 1;
    const demandRate = (recentQty + missed.qty) / Math.max(14, usualDays);
    const notes = new Map();
    const ahead = Array.from({ length: cover }, (_, i) => {
      const note = noteOn(today + 1 + i);
      if (note) notes.set(note.label, { label: note.label, factor: note.factor, days: (notes.get(note.label)?.days || 0) + 1 });
      return note;
    });
    const season = seasonOf(id, product);
    if (ahead.some(note => note && !note.lunar)) season.factor = 1;
    // کالای فصلی: این روزها فروشی ندارد، ولی پارسال فروشش از همین روزها شروع شده بود.
    const seasonStarts = !(recentRate > 0) && season.own?.next >= 3 && season.own.usual < season.own.next * 0.2;
    const usual = Math.max(seasonStarts ? season.own.next / cover : 0, demandRate * season.factor);
    // جمع فروش مورد انتظار تا هر روز؛ ahead[i] تجربه همان روز است.
    const expected = [0];
    ahead.forEach(note => {
      const perDay = !note ? usual : seasonStarts && note.factor > 0 ? Math.max(usual, demandRate * note.factor) : demandRate * note.factor;
      expected.push(expected.at(-1) + perDay);
    });
    const demandBy = days => {
      const whole = Math.min(cover, Math.floor(days));
      return expected[whole] + (days - whole) * ((expected[whole + 1] ?? expected[whole]) - expected[whole]);
    };
    const rate = expected[cover] / cover;
    const base = { type_id: product.id, name: product.label || '', unit: product.unit || 'count', price, stock, minStock,
      monthly: recentRate * 30, marginPct, historyDays, seasonStarts, unmetQty: missed.qty, notes: [...notes.values()],
      season: seasonStarts ? 1 : season.factor, seasonFrom: seasonStarts ? 'product' : season.from,
      lastYearQty: season.own ? Math.round(season.own.next) : null,
      // فروش واردشده فقط جمع ماهانه است؛ تعداد دفعه‌اش معلوم نیست و «زیاد» حساب نمی‌شود.
      saleCount: (sold?.count || 0) + (recentQty > (sold?.qty || 0) ? 3 : 0) + missed.count };
    const skip = (reason, extra = {}) => result.skipped.push({ ...base, reason, ...extra });
    const onHand = Math.max(0, stock || 0);
    const target = days => Math.max(demandBy(days), days >= cover ? minStock : 0);
    const needFor = days => Math.max(0, Math.ceil(Math.round((target(days) - onHand) * 1e6) / 1e6));
    const need = needFor(cover);
    if (notes.size && !(rate > 0) && usual > 0) skip('note_none');
    else if (!(recentRate > 0) && !(rate > 0) && [...notes.values()].some(note => note.factor > 1) && !(need > 0)) skip('note_no_base');
    else if (!(rate > 0) && !(need > 0)) {
      const everSold = Number.isFinite(lastSale);
      const idleDays = today - (everSold ? lastSale : buy.firstDay ?? today);
      skip(everSold || idleDays >= windowDays ? 'no_recent_sale' : 'too_new', { idleDays, neverSold: !everSold });
    } else if (marginPct != null && marginPct <= 0) skip('no_profit');
    else if (!need) skip('enough', { daysLeft: Math.floor(onHand / rate) });
    else if (!(price > 0)) skip('no_price', { need });
    else {
      const confidence = seasonStarts ? (tracked ? 'medium' : 'low') : !tracked || base.saleCount < 3 || historyDays < 21 ? 'low'
        : base.saleCount >= 8 && historyDays >= 60 ? 'high' : 'medium';
      candidates.push({ ...base, need, needFor, confidence, qty: 0 });
    }
  }

  candidates.sort((a, b) => (b.marginPct ?? 0) - (a.marginPct ?? 0) || b.monthly - a.monthly || String(a.name).localeCompare(String(b.name), 'fa'));
  const steps = 10;
  for (let step = 1; step <= steps; step++) {
    const days = step === steps ? cover : (cover * step) / steps;
    for (const item of candidates) {
      const add = Math.min(item.needFor(days) - item.qty, Math.floor(result.left / item.price));
      if (!(add > 0)) continue;
      item.qty += add;
      result.left -= add * item.price;
    }
  }
  for (const { needFor, ...item } of candidates) {
    result.needTotal += item.need * item.price;
    if (item.qty > 0) result.items.push({ ...item, amount: item.qty * item.price });
    else result.skipped.push({ ...item, reason: 'over_budget' });
  }
  result.items.sort((a, b) => b.amount - a.amount);
  result.total = result.items.reduce((sum, item) => sum + item.amount, 0);
  result.left = cap - result.total;
  return result;
}

function _anonAlphaCode(index) {
  let n = Math.max(0, Math.floor(Number(index) || 0));
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

function _formatSummaryNum(n) {
  const v = Math.round(Number(n) || 0);
  return v.toLocaleString('en-US');
}

function _formatSummaryPct(n) {
  const v = Math.round((Number(n) || 0) * 10) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function buildWeeklyFinanceSummary({
  policy,
  includeFixedCost = true,
  currency = 'تومان',
  products = [],
  purchases = [],
  packages = [],
  customerHistories = [],
  suppliers = [],
  todayDayNum = null,
  slowThresholdDays = 90,
  jalaliDayNumFn = null,
  resolveProductIdFn = null,
  fxOpenBalances = [],
  liquiditySnapshot = null,
} = {}) {
  const rawPolicy = sanitizeFinancePolicy(policy);
  const cleanPolicy = (includeFixedCost ? rawPolicy : stripFinancePolicyForStaff(rawPolicy)) || {};
  const missingPolicyFields = [];
  if (cleanPolicy.money_cost_monthly_pct == null) missingPolicyFields.push('money_cost_monthly_pct');
  if (cleanPolicy.min_margin_pct == null) missingPolicyFields.push('min_margin_pct');
  if (includeFixedCost && cleanPolicy.fixed_monthly_cost == null) missingPolicyFields.push('fixed_monthly_cost');

  const normKey = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const dayOf = d => (typeof jalaliDayNumFn === 'function' ? jalaliDayNumFn(d) : null);

  const productNameById = new Map();
  const productIdByKey = new Map();
  for (const pt of Array.isArray(products) ? products : []) {
    if (!pt || pt.id == null) continue;
    const pid = String(pt.id);
    const label = String(pt.label || pt.name || '').trim();
    productNameById.set(pid, label || pid);
    if (label) productIdByKey.set(normKey(label), pid);
  }
  const resolvePid = (item) => {
    if (typeof resolveProductIdFn === 'function') {
      const resolved = resolveProductIdFn(item);
      if (resolved) return String(resolved);
    }
    if (item?.type_id != null && item.type_id !== '') return String(item.type_id);
    const k = normKey(item?.name);
    return k && productIdByKey.has(k) ? productIdByKey.get(k) : '';
  };

  // نقشه‌های بی‌نام‌سازی ثابت؛ نام واقعی فقط در localLegend می‌ماند و هرگز وارد summaryText نمی‌شود.
  const customerCodeMap = new Map();
  const supplierCodeMap = new Map();
  const productCodeMap = new Map();
  const localLegend = { customers: [], suppliers: [], products: [] };

  const codeForCustomer = (id, realName) => {
    const key = String(id ?? '').trim();
    if (!customerCodeMap.has(key)) {
      const code = `مشتری ${_anonAlphaCode(customerCodeMap.size)}`;
      customerCodeMap.set(key, code);
      localLegend.customers.push({ code, id: key, name: String(realName || '').trim() || code });
    }
    return customerCodeMap.get(key);
  };
  const codeForSupplier = (id, realName) => {
    const key = String(id ?? '').trim();
    if (!supplierCodeMap.has(key)) {
      const code = `تأمین‌کننده ${_anonAlphaCode(supplierCodeMap.size)}`;
      supplierCodeMap.set(key, code);
      localLegend.suppliers.push({ code, id: key, name: String(realName || '').trim() || code });
    }
    return supplierCodeMap.get(key);
  };
  const codeForProduct = (id, realName) => {
    const key = String(id ?? '').trim();
    if (!productCodeMap.has(key)) {
      const code = `کالا ${productCodeMap.size + 1}`;
      productCodeMap.set(key, code);
      localLegend.products.push({ code, id: key, name: String(realName || productNameById.get(key) || '').trim() || code });
    }
    return productCodeMap.get(key);
  };

  // قدم ۲: معیار فروش مدت‌دار (فقط اگر هزینه ماهانه پول در سیاست مالی وارد شده باشد)
  const deferredBenchmarks = [];
  if (cleanPolicy.money_cost_monthly_pct != null) {
    for (const days of [30, 60]) {
      const res = calculateDeferredSale({
        principal: 1000000,
        monthlyRatePct: cleanPolicy.money_cost_monthly_pct,
        days,
        currency,
      });
      if (res && Number.isFinite(res.markupPct)) {
        deferredBenchmarks.push({ days, markupPct: res.markupPct, cashDiscountPct: res.cashDiscountPct });
      }
    }
  }

  // قدم ۳: آخرین قیمت خرید و بررسی سود روی خرید کالاهای فهرست
  const validPurchases = (Array.isArray(purchases) ? purchases : [])
    .filter(p => p && p.status !== 'cancelled' && (String(p.currency || '').trim() || currency) === currency)
    .map((p, idx) => ({ row: p, day: dayOf(p.date_jalali), idx }))
    .sort((a, b) => {
      const da = a.day != null ? a.day : -Infinity;
      const db = b.day != null ? b.day : -Infinity;
      if (da !== db) return db - da;
      return (Number(b.row.id) || 0) - (Number(a.row.id) || 0) || (b.idx - a.idx);
    });

  const lastBuyByProduct = new Map();
  for (const { row } of validPurchases) {
    for (const item of Array.isArray(row.items) ? row.items : []) {
      const price = Number(item?.unit_price);
      if (!Number.isFinite(price) || price <= 0) continue;
      const pid = resolvePid(item);
      if (!pid || lastBuyByProduct.has(pid)) continue;
      lastBuyByProduct.set(pid, price);
    }
  }

  const lossProducts = [];
  const lowMarginProducts = [];
  for (const pt of Array.isArray(products) ? products : []) {
    if (!pt || pt.id == null) continue;
    const pid = String(pt.id);
    const cost = lastBuyByProduct.get(pid);
    if (!cost) continue;
    const rawPrice = Number(String(pt.price == null ? '' : pt.price).replace(/,/g, '').trim());
    const sellingPrice = Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice) : 0;
    if (sellingPrice <= 0) continue;
    const info = calculateProductMargin({
      unitCost: cost,
      sellingPrice,
      minMarginPct: policyMinMarginFor(cleanPolicy, pt.category),
      currency,
    });
    if (!info) continue;
    const entry = {
      productId: pid,
      productName: productNameById.get(pid) || pid,
      unitCost: cost,
      sellingPrice,
      marginPct: info.marginPct,
      suggestedPrice: info.suggestedPrice,
      status: info.status,
    };
    if (info.status === 'loss') lossProducts.push(entry);
    else if (info.status === 'low') lowMarginProducts.push(entry);
  }
  lossProducts.sort((a, b) => (a.marginPct ?? 0) - (b.marginPct ?? 0));
  lowMarginProducts.sort((a, b) => (a.marginPct ?? 0) - (b.marginPct ?? 0));

  // قدم ۴: ارزیابی شرایط فروش مدت‌دار مشتریان
  let totalOpenBalance = 0;
  let totalBouncedCheques = 0;
  let strictCount = 0;
  let cautionCount = 0;
  const riskyCustomers = [];
  for (const hist of Array.isArray(customerHistories) ? customerHistories : []) {
    if (!hist || typeof hist !== 'object') continue;
    const openBal = Math.max(0, Math.round(Number(hist.openBalance) || 0));
    const bounced = Math.max(0, Math.floor(Number(hist.bouncedCheques) || 0));
    totalOpenBalance += openBal;
    totalBouncedCheques += bounced;
    const advice = evaluateCustomerCreditTerms(hist);
    if (advice.level === 'strict') strictCount++;
    else if (advice.level === 'caution') cautionCount++;
    if (advice.level === 'strict' || advice.level === 'caution') {
      riskyCustomers.push({
        studentId: String(hist.studentId ?? hist.id ?? ''),
        customerName: String(hist.customerName || hist.name || '').trim(),
        level: advice.level,
        maxDays: advice.maxDays,
        minUpfrontPct: advice.minUpfrontPct,
        openBalance: openBal,
        bouncedCheques: bounced,
        creditLimit: hist.creditLimit != null && Number.isFinite(Number(hist.creditLimit)) ? Number(hist.creditLimit) : null,
        delayDays: hist.delayDays != null && Number.isFinite(Number(hist.delayDays)) ? Math.round(Number(hist.delayDays)) : null,
      });
    }
  }
  riskyCustomers.sort((a, b) => {
    if (a.level !== b.level) return a.level === 'strict' ? -1 : 1;
    if (a.bouncedCheques !== b.bouncedCheques) return b.bouncedCheques - a.bouncedCheques;
    if (a.openBalance !== b.openBalance) return b.openBalance - a.openBalance;
    return (b.delayDays || 0) - (a.delayDays || 0);
  });

  // قدم ۵ (الف): تحلیل تأمین‌کنندگان
  const supplierNameById = new Map();
  for (const sup of Array.isArray(suppliers) ? suppliers : []) {
    if (!sup || sup.id == null) continue;
    supplierNameById.set(String(sup.id), String(sup.name || '').trim());
  }
  for (const { row } of validPurchases) {
    if (row.supplier_id != null && !supplierNameById.has(String(row.supplier_id))) {
      supplierNameById.set(String(row.supplier_id), '');
    }
  }
  const cheaperDeals = [];
  const priceIncreases = [];
  for (const [sid, sname] of supplierNameById.entries()) {
    const profile = analyzeSupplierProfile({
      supplierId: sid,
      purchases,
      products,
      mainCurrency: currency,
      jalaliDayNumFn,
      resolveProductIdFn,
    });
    for (const cmp of profile.comparisons) {
      if (cmp.relation === 'cheaper' && cmp.cheaperPct >= 1) {
        cheaperDeals.push({
          supplierId: sid,
          supplierName: sname,
          productId: cmp.productId,
          productName: cmp.productName,
          cheaperPct: cmp.cheaperPct,
          supplierPrice: cmp.supplierPrice,
          otherAvgPrice: cmp.otherAvgPrice,
          avgPaymentTermDays: profile.avgPaymentTermDays,
        });
      }
    }
    for (const tr of profile.priceTrends) {
      if (tr.direction === 'up' && tr.changePct >= 1) {
        priceIncreases.push({
          supplierId: sid,
          supplierName: sname,
          productId: tr.productId,
          productName: tr.productName,
          changePct: tr.changePct,
          prevPrice: tr.prevPrice,
          latestPrice: tr.latestPrice,
        });
      }
    }
  }
  cheaperDeals.sort((a, b) => b.cheaperPct - a.cheaperPct);
  priceIncreases.sort((a, b) => b.changePct - a.changePct);

  // قدم ۵ (ب): کالاهای کم‌فروش (تقریبی)
  const slowItems = findSlowMovingProducts({
    products,
    purchases,
    packages,
    todayDayNum,
    thresholdDays: slowThresholdDays,
    mainCurrency: currency,
    jalaliDayNumFn,
    resolveProductIdFn,
  });

  // ساخت متن خلاصه بی‌نام برای ارسال به هوش مصنوعی
  const lines = [];
  lines.push(`خلاصه عددی مالی (واحد پول: ${currency}؛ همه نام‌ها با کد بی‌نام جایگزین شده‌اند):`);

  // بخش سیاست مالی و فروش مدت‌دار
  const policyParts = [];
  if (cleanPolicy.money_cost_monthly_pct != null) policyParts.push(`هزینه ماهانه پول ${_formatSummaryPct(cleanPolicy.money_cost_monthly_pct)} درصد`);
  if (cleanPolicy.min_margin_pct != null) policyParts.push(`حداقل سود روی خرید هدف ${_formatSummaryPct(cleanPolicy.min_margin_pct)} درصد`);
  if (includeFixedCost && cleanPolicy.fixed_monthly_cost != null) policyParts.push(`هزینه ثابت ماهانه ${_formatSummaryNum(cleanPolicy.fixed_monthly_cost)} ${currency}`);
  if (policyParts.length) {
    lines.push(`۱. سیاست مالی: ${policyParts.join('، ')}.`);
  } else {
    lines.push('۱. سیاست مالی: هنوز در تنظیمات وارد نشده است.');
  }
  if (deferredBenchmarks.length) {
    const benchText = deferredBenchmarks.map(b => `${b.days} روزه +${_formatSummaryPct(b.markupPct)} درصد`).join('، ');
    lines.push(`- نرخ فروش مدت‌دار محاسبه‌شده: ${benchText}.`);
  }

  // بخش سود روی خرید کالاها
  lines.push(`۲. سود روی خرید کالاها: ${lossProducts.length} کالای زیان‌ده (فروش زیر قیمت خرید)، ${lowMarginProducts.length} کالای زیر حداقل سود.`);
  lossProducts.slice(0, 5).forEach(item => {
    const pCode = codeForProduct(item.productId, item.productName);
    const sug = item.suggestedPrice != null ? `، قیمت پیشنهادی ${_formatSummaryNum(item.suggestedPrice)} ${currency}` : '';
    lines.push(`- ${pCode}: زیان‌ده، قیمت فروش ${_formatSummaryNum(item.sellingPrice)}، خرید ${_formatSummaryNum(item.unitCost)} ${currency} (سود روی خرید ${_formatSummaryPct(item.marginPct)} درصد${sug}).`);
  });
  lowMarginProducts.slice(0, 5).forEach(item => {
    const pCode = codeForProduct(item.productId, item.productName);
    const sug = item.suggestedPrice != null ? `، قیمت پیشنهادی ${_formatSummaryNum(item.suggestedPrice)} ${currency}` : '';
    lines.push(`- ${pCode}: کم‌سود، سود روی خرید ${_formatSummaryPct(item.marginPct)} درصد (فروش ${_formatSummaryNum(item.sellingPrice)}، خرید ${_formatSummaryNum(item.unitCost)} ${currency}${sug}).`);
  });

  // بخش مشتریان و اعتبار
  const policyConfigured = missingPolicyFields.length === 0;
  const fxList = (Array.isArray(fxOpenBalances) ? fxOpenBalances : []).filter(x => x && Number(x.amount) > 0 && x.currency);
  const fxText = fxList.length ? `؛ مطالبات ارزی باز: ${fxList.map(x => `${_formatSummaryNum(x.amount)} ${x.currency}`).join('، ')}` : '';
  const strictDesc = policyConfigured ? 'شرایط سخت (نقدی یا پیش‌پرداخت بیشتر)' : 'ریسک بالا (نیاز به بازبینی اعتبار)';
  const cautionDesc = policyConfigured ? 'شرایط احتیاطی' : 'نیاز به احتیاط';
  lines.push(`۳. وضعیت مشتریان: جمع مانده باز ${_formatSummaryNum(totalOpenBalance)} ${currency}${fxText}، چک برگشتی ${totalBouncedCheques} فقره، ${strictCount} مشتری با ${strictDesc}، ${cautionCount} مشتری با ${cautionDesc}.`);
  riskyCustomers.slice(0, 8).forEach(c => {
    const cCode = codeForCustomer(c.studentId, c.customerName);
    const parts = [];
    if (c.creditLimit === 0) parts.push('سقف اعتبار صفر (بدون نسیه)');
    if (c.bouncedCheques > 0) parts.push(`${c.bouncedCheques} چک برگشتی`);
    if (c.delayDays != null && c.delayDays > 15) parts.push(`میانگین دیرکرد ${c.delayDays} روز`);
    if (c.openBalance > 0) parts.push(`مانده باز ${_formatSummaryNum(c.openBalance)} ${currency}`);
    const rule = c.creditLimit === 0
      ? 'محدودیت ثبت‌شده: فقط نقدی (سقف اعتبار صفر)'
      : !policyConfigured
        ? (c.level === 'strict' ? 'نیاز به بازبینی اعتبار (سیاست مالی تنظیم نشده)' : 'نیاز به احتیاط در نسیه (سیاست مالی تنظیم نشده)')
        : (c.level === 'strict' ? 'پیشنهاد: نقد یا پیش‌پرداخت 50 درصد' : 'پیشنهاد: حداکثر 30 روز، پیش‌پرداخت 30 درصد');
    lines.push(`- ${cCode}: ${parts.join('، ')} (${rule}).`);
  });

  if (liquiditySnapshot && (liquiditySnapshot.payableCheques7d > 0 || liquiditySnapshot.receivableCheques7d > 0)) {
    const netCh = Number(liquiditySnapshot.netCheques7d) || 0;
    const netLabel = netCh < 0 ? `کسری ${_formatSummaryNum(Math.abs(netCh))}` : `مازاد ${_formatSummaryNum(netCh)}`;
    lines.push(`۳-ب. نقدینگی کوتاه‌مدت (۷ روز آینده): چک پرداختی ${_formatSummaryNum(liquiditySnapshot.payableCheques7d || 0)} ${currency}، چک دریافتی ${_formatSummaryNum(liquiditySnapshot.receivableCheques7d || 0)} ${currency} (تراز چک‌ها: ${netLabel} ${currency})، نقدینگی حساب‌ها ${_formatSummaryNum(liquiditySnapshot.totalCash || 0)} ${currency}.`);
  }

  // بخش تأمین‌کنندگان
  if (cheaperDeals.length || priceIncreases.length) {
    lines.push(`۴. تأمین‌کنندگان: ${cheaperDeals.length} فرصت خرید ارزان‌تر، ${priceIncreases.length} مورد افزایش قیمت اخیر.`);
    cheaperDeals.slice(0, 5).forEach(d => {
      const sCode = codeForSupplier(d.supplierId, d.supplierName);
      const pCode = codeForProduct(d.productId, d.productName);
      const term = d.avgPaymentTermDays != null ? `، میانگین مهلت پرداخت ${d.avgPaymentTermDays} روز` : '';
      lines.push(`- ${pCode} از ${sCode}: ${_formatSummaryPct(d.cheaperPct)} درصد ارزان‌تر از میانگین بقیه (${_formatSummaryNum(d.supplierPrice)} در برابر ${_formatSummaryNum(d.otherAvgPrice)} ${currency}${term}).`);
    });
    priceIncreases.slice(0, 5).forEach(tr => {
      const sCode = codeForSupplier(tr.supplierId, tr.supplierName);
      const pCode = codeForProduct(tr.productId, tr.productName);
      lines.push(`- ${pCode} از ${sCode}: ${_formatSummaryPct(tr.changePct)} درصد گران‌تر شده (از ${_formatSummaryNum(tr.prevPrice)} به ${_formatSummaryNum(tr.latestPrice)} ${currency}).`);
    });
  } else {
    lines.push('۴. تأمین‌کنندگان: داده مقایسه‌ای یا افزایش قیمت قابل توجهی ثبت نشده است.');
  }

  // بخش کالاهای کم‌فروش
  const threshold = Math.max(1, Math.floor(Number(slowThresholdDays) || 90));
  if (slowItems.length) {
    lines.push(`۵. کالاهای کم‌فروش (تقریبی، چون موجودی ثبت نمی‌شود؛ بیش از ${threshold} روز بدون فروش): ${slowItems.length} کالا.`);
    slowItems.slice(0, 5).forEach(item => {
      const pCode = codeForProduct(item.productId, item.productName);
      const dur = item.neverSold
        ? `${item.inactiveDays} روز از آخرین خرید و بدون فروش ثبت‌شده`
        : `${item.inactiveDays} روز از آخرین فروش گذشته`;
      const buyers = item.buyerStudentIds.length > 0 ? `، ${item.buyerStudentIds.length} مشتری قبلی برای پیگیری` : '';
      lines.push(`- ${pCode}: ${dur}، آخرین خرید ${_formatSummaryNum(item.lastBuyPrice)} ${currency}${buyers}.`);
    });
  } else {
    lines.push(`۵. کالاهای کم‌فروش (تقریبی): کالایی با بیش از ${threshold} روز بدون فروش دیده نشد.`);
  }

  const hasAnyData =
    lossProducts.length > 0 ||
    lowMarginProducts.length > 0 ||
    riskyCustomers.length > 0 ||
    totalOpenBalance > 0 ||
    totalBouncedCheques > 0 ||
    cheaperDeals.length > 0 ||
    priceIncreases.length > 0 ||
    slowItems.length > 0 ||
    deferredBenchmarks.length > 0;

  return {
    currency,
    policy: cleanPolicy,
    missingPolicyFields,
    deferredBenchmarks,
    marginStats: {
      lossCount: lossProducts.length,
      lowCount: lowMarginProducts.length,
      lossProducts,
      lowMarginProducts,
    },
    customerStats: {
      totalOpenBalance,
      totalBouncedCheques,
      strictCount,
      cautionCount,
      riskyCustomers,
    },
    supplierStats: {
      cheaperDeals,
      priceIncreases,
    },
    slowStats: {
      count: slowItems.length,
      thresholdDays: threshold,
      items: slowItems,
    },
    summaryText: lines.join('\n'),
    localLegend,
    hasAnyData,
  };
}

/* قفل دوره مالی: برنامه پیش از ذخیره و سرور هنگام پذیرش، از همین قاعده استفاده می‌کنند تا یک سند جایی آزاد و جایی قفل نباشد. */
const FINANCE_LOCK_DATE_FIELD = { payments: 'date_jalali', expenses: 'date_jalali', packages: 'start_date', purchases: 'date_jalali',
  account_transfers: 'date_jalali', sale_returns: 'date_jalali', staff_payments: 'date_jalali', invoices: 'date_jalali' };
// فقط فیلدهایی که عدد یا معنای دوره را عوض می‌کنند. وصل شدن دریافت به فاکتور، سررسید و وضعیت یادآوری در دوره قفل هم آزاد است.
const FINANCE_LOCK_FIELDS = {
  payments: ['amount', 'currency', 'account_id', 'student_id', 'method', 'note'],
  expenses: ['amount', 'currency', 'account_id', 'category', 'supplier_id', 'payment_method', 'description', 'note'],
  packages: ['total_amount', 'initial_cost', 'quantity', 'currency', 'student_id', 'note'],
  purchases: ['total_amount', 'currency', 'supplier_id', 'invoice_no', 'note'],
  account_transfers: ['amount', 'from_account_id', 'to_account_id', 'note'],
  sale_returns: ['amount', 'mode', 'quantity', 'cancelled_at'],
  staff_payments: ['amount', 'staff_id', 'account_id', 'note'],
  invoices: ['total_amount', 'currency', 'student_id', 'status'],
};
const _FINANCE_NUMBER_FIELDS = new Set(['amount', 'total_amount', 'initial_cost', 'quantity']);

// «۱۴۰۵/۹/۱» و «2026-11-22» → عدد شمسی قابل مقایسه (14050901)؛ تاریخ ناخوانا صفر است.
function financeDateKey(value) {
  const match = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(_fpNormalizeDigits(value));
  if (!match) return 0;
  let [year, month, day] = match.slice(1).map(Number);
  if (!month || month > 12 || !day || day > 31) return 0;
  if (year > 1700) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' })
      .formatToParts(new Date(Date.UTC(year, month - 1, day))).map(part => [part.type, Number(part.value)]));
    [year, month, day] = [parts.year, parts.month, parts.day];
  }
  return year * 10000 + month * 100 + day;
}

function financeFieldValue(row, field) {
  const value = row?.[field];
  if (_FINANCE_NUMBER_FIELDS.has(field)) return Number(value ?? (field === 'quantity' ? 1 : 0)) || 0;
  return String(value ?? '');
}

function _financeLoanPaid(loan, lockKey) {
  return JSON.stringify((loan?.payments || []).filter(row => { const key = financeDateKey(row?.date_jalali); return key && key <= lockKey; })
    .map(row => [Number(row.installment_no) || 0, Number(row.amount) || 0, financeDateKey(row.date_jalali), String(row.account_id ?? '')])
    .sort((a, b) => a[0] - b[0]));
}

// before خالی یعنی سند تازه، after خالی یعنی حذف.
function financeEditLocked(collection, before, after, lockKey) {
  if (!lockKey) return false;
  if (collection === 'loans') return _financeLoanPaid(before, lockKey) !== _financeLoanPaid(after, lockKey);
  const dateField = FINANCE_LOCK_DATE_FIELD[collection];
  // پیش‌نویس و پیش‌فاکتور سند مالی نیستند.
  const counts = row => !!row && !(collection === 'invoices' && !['final', 'void'].includes(row.status));
  const inside = row => { if (!counts(row)) return false; const key = financeDateKey(row[dateField]); return key > 0 && key <= lockKey; };
  const wasIn = inside(before), isIn = inside(after);
  if (!dateField || (!wasIn && !isIn)) return false;
  if (!before || !after) return true;
  if (financeDateKey(before[dateField]) === financeDateKey(after[dateField]) &&
      FINANCE_LOCK_FIELDS[collection].every(field => financeFieldValue(before, field) === financeFieldValue(after, field))) return false;
  // چکی که هنوز وصول نشده در جمع‌های دوره نیست؛ وصولش با تاریخ دوره باز باید ممکن بماند.
  const waiting = row => !!row.cheque && !Number(row.amount);
  return (wasIn && !waiting(before)) || (isIn && !waiting(after));
}

/* ── همکار پروژه‌ای: کار، سهم، امتیاز، تسویه ──
   هر کار یک ردیف partner_jobs است، جدا از خود کار یا فروش؛ چون کار برای همکار فرستاده می‌شود و سهم و امتیاز محرمانه است.
   شناسه ردیف از شناسه کار ساخته می‌شود تا دو دستگاه آفلاین یک ردیف بسازند، نه دو تا. */
const PARTNER_CRITERIA = [['quality', 'کیفیت'], ['precision', 'دقت'], ['speed', 'سرعت / خوش‌قولی'], ['satisfaction', 'رضایت مشتری']];
const PARTNER_PRIVATE_FIELDS = ['partner_note', 'settle_type', 'settle_value', 'availability', 'availability_note', 'skills', 'type_history'];
// هر گروه زمان خودش را دارد: سهمی که روی یک دستگاه و امتیازی که روی دستگاه دیگر ثبت شده، هر دو می‌مانند.
const PARTNER_JOB_GROUPS = {
  work_at: ['staff_id', 'source', 'ref_id', 'root_id', 'package_id', 'title', 'customer_id', 'customer_name', 'date_jalali', 'done_date', 'status', 'on_time', 'template', 'void'],
  share_at: ['share', 'share_auto', 'share_type', 'share_value', 'share_base', 'share_set', 'share_set_returned', 'share_returned'],
  review_at: ['ratings', 'review_note'],
};
const _pjTime = value => Date.parse(value || '') || 0;
const _pjSame = (a, b) => String(a ?? '') === String(b ?? '');

function mergePartnerJob(previous, incoming) {
  if (!previous) return incoming;
  if (!incoming) return previous;
  const out = { ...previous, ...incoming };
  for (const [stamp, fields] of Object.entries(PARTNER_JOB_GROUPS)) {
    const from = _pjTime(incoming[stamp]) >= _pjTime(previous[stamp]) ? incoming : previous;
    for (const key of [stamp, ...fields]) {
      if (from[key] === undefined) delete out[key];
      else out[key] = from[key];
    }
  }
  out.created_at = [previous.created_at, incoming.created_at].filter(Boolean).sort()[0] || '';
  out.updated_at = _pjTime(incoming.updated_at) >= _pjTime(previous.updated_at) ? incoming.updated_at : previous.updated_at;
  return out;
}

// تیک خورده ولی منتظر تأیید: هنوز انجام‌شده و قابل تسویه نیست.
function partnerTodoDone(todo) {
  return !!todo?.done && !['pending_review', 'pending_approval', 'skipped'].includes(todo.status);
}
function partnerJobFromTodo(todo, ctx = {}) {
  const done = partnerTodoDone(todo);
  const due = todo.scheduled_date || todo.date_jalali || '';
  const doneDate = done ? ctx.doneDate || due : '';
  const template = !!todo.repeat && todo.repeat !== 'none' && !todo._snapshot && !todo._occurrence;
  const dueKey = financeDateKey(due), doneKey = financeDateKey(doneDate);
  return {
    id: `pj-t-${todo.id}`, source: 'todo', ref_id: todo.id, root_id: todo.recurrence_parent_id ?? null,
    package_id: todo.form_package_id ?? null, staff_id: todo.assignee_id ?? todo.staff_id ?? null,
    title: String(todo.title || '').slice(0, 200), customer_id: todo.student_id ?? null, customer_name: ctx.customerName || '',
    date_jalali: due, done_date: doneDate, status: done ? 'done' : 'open',
    on_time: !done ? null : todo.status === 'late_completed' ? false : dueKey && doneKey ? doneKey <= dueKey : null,
    template, void: todo.status === 'skipped',
  };
}
function partnerJobFromPackage(pkg, ctx = {}) {
  return {
    id: `pj-p-${pkg.id}`, source: 'package', ref_id: pkg.id, root_id: null, package_id: pkg.id, staff_id: pkg.staff_id ?? null,
    title: String(ctx.title || '').slice(0, 200), customer_id: pkg.student_id ?? null, customer_name: ctx.customerName || '',
    date_jalali: pkg.start_date || '', done_date: pkg.start_date || '', status: 'done', on_time: null, template: false, void: false,
  };
}
// ردیف بعدی، یا null یعنی چیزی برای ذخیره نیست. نسخه قدیمی‌ترِ یک کار هرگز ردیف تازه‌تر را عقب نمی‌برد،
// وگرنه دو دستگاه بی‌وقفه نوشته هم را برمی‌گرداندند.
function partnerSyncRow(previous, built, stamp, now = new Date().toISOString()) {
  if (!built) {
    if (!previous || previous.void) return null;
    return { ...previous, void: true, work_at: now, updated_at: now };
  }
  const at = stamp || now;
  if (!previous) return built.void ? null : { ...built, created_at: at, work_at: at, updated_at: at };
  if (PARTNER_JOB_GROUPS.work_at.every(key => _pjSame(previous[key], built[key]))) return null;
  const newer = _pjTime(at) > _pjTime(previous.work_at);
  if (!newer && !(previous.void && !built.void)) return null;
  const workAt = newer ? at : now;
  return { ...previous, ...built, created_at: previous.created_at, work_at: workAt,
    updated_at: _pjTime(workAt) > _pjTime(previous.updated_at) ? workAt : previous.updated_at };
}

// فروش و کاری که به همان فروش وصل است یک کارند؛ سهمش یک بار حساب می‌شود.
// فروشی که با لغو مرجوعی کامل برگشته شماره تازه دارد؛ سهم و امتیاز ردیف قبلی‌اش را نگه می‌دارد.
function partnerRestoredRow(pkg, old) {
  if (!old || String(old.staff_id ?? '') !== String(pkg.staff_id ?? '')) return null;
  return { ...old, id: `pj-p-${pkg.id}`, ref_id: pkg.id, package_id: pkg.id, void: true };
}
// مبلغ مرجوع‌شده هر فروش: فروش تکی از سند مرجوعی، قلم فاکتور از ردیف‌های مرجوعی همان فاکتور و کالا.
function partnerReturnedAmounts(packages, saleReturns) {
  const out = new Map();
  for (const row of saleReturns || []) {
    if (!row || row.full || row.cancelled_at) continue;
    const key = String(row.package_id);
    out.set(key, (out.get(key) || 0) + (Number(row.amount) || 0));
  }
  const back = new Map();
  for (const row of packages || []) if (row?.sale_return && row.invoice_id) {
    const key = row.invoice_id + '|' + row.type_id;
    back.set(key, (back.get(key) || 0) - (Number(row.total_amount) || 0));
  }
  if (back.size) for (const row of packages) {
    if (!row || row.sale_return || !row.invoice_id) continue;
    const key = row.invoice_id + '|' + row.type_id;
    const used = Math.min(back.get(key) || 0, Number(row.total_amount) || 0);
    if (used > 0) { out.set(String(row.id), used); back.set(key, back.get(key) - used); }
  }
  return out;
}
// سهم = سهمی که گذاشته شده × (فروشِ مانده ÷ فروشِ مانده در لحظه گذاشتن سهم). با هر بار اجرا همان نتیجه می‌آید.
function partnerSharesAfterReturns(jobs, packages, saleReturns, now = new Date().toISOString()) {
  const returned = partnerReturnedAmounts(packages, saleReturns);
  const sales = new Map((packages || []).filter(row => row && !row.sale_return).map(row => [String(row.id), row]));
  const out = [];
  for (const row of jobs || []) {
    if (!row || row.void || row.source !== 'package' || row.share == null) continue;
    const sale = sales.get(String(row.ref_id));
    const back = returned.get(String(row.ref_id)) || 0;
    if (!sale || back === (Number(row.share_returned) || 0)) continue;
    // فروش تکی خودش کم شده است؛ مبلغ قلم فاکتور همان می‌ماند.
    const total = (Number(sale.total_amount) || 0) + (sale.invoice_id ? 0 : back);
    const setAt = Number(row.share_set_returned) || 0;
    if (!(total - setAt > 0)) continue;
    const base = Number(row.share_set ?? row.share) || 0;
    out.push({ ...row, share: Math.round(base * Math.max(0, total - back) / (total - setAt)), share_set: base, share_set_returned: setAt, share_returned: back, share_at: now, updated_at: now });
  }
  return out;
}

function partnerActiveJobs(jobs, staffId) {
  const rows = (jobs || []).filter(row => row && !row.void && !row.template && _pjSame(row.staff_id, staffId));
  const bySale = new Map();
  rows.forEach(row => { if (row.source === 'todo' && row.package_id != null && !bySale.has(String(row.package_id))) bySale.set(String(row.package_id), row); });
  const filled = new Map();
  const out = rows.filter(row => {
    const task = row.source === 'package' ? bySale.get(String(row.ref_id)) : null;
    if (!task) return true;
    const siblings = rows.filter(item => item.source === 'todo' && _pjSame(item.package_id, row.ref_id));
    const extra = filled.get(task.id) || {};
    if (row.share != null && !siblings.some(item => item.share != null)) Object.assign(extra, { share: row.share, share_type: row.share_type, share_value: row.share_value, share_base: row.share_base, share_auto: row.share_auto });
    if (row.ratings && !siblings.some(item => item.ratings)) Object.assign(extra, { ratings: row.ratings, review_note: row.review_note });
    filled.set(task.id, extra);
    return false;
  });
  return out.map(row => (filled.has(row.id) ? { ...row, ...filled.get(row.id) } : row));
}

function partnerRowScore(row) {
  const marks = PARTNER_CRITERIA.map(([key]) => Number(row?.ratings?.[key])).filter(n => n >= 1 && n <= 5);
  return marks.length ? marks.reduce((sum, n) => sum + n, 0) / marks.length : null;
}
// امتیاز کل = میانگین چهار معیار (هر معیار فقط از کارهایی که به آن امتیاز داده شده).
function partnerScore(rows) {
  const out = { overall: null, count: 0 };
  for (const [key] of PARTNER_CRITERIA) {
    const marks = (rows || []).map(row => Number(row?.ratings?.[key])).filter(n => n >= 1 && n <= 5);
    out[key] = marks.length ? marks.reduce((sum, n) => sum + n, 0) / marks.length : null;
  }
  const averages = PARTNER_CRITERIA.map(([key]) => out[key]).filter(n => n != null);
  out.overall = averages.length ? averages.reduce((sum, n) => sum + n, 0) / averages.length : null;
  out.count = (rows || []).filter(row => partnerRowScore(row) != null).length;
  return out;
}
const partnerPayments = (payments, staffId) => (payments || []).filter(row => row && row.purpose === 'partner' && _pjSame(row.staff_id, staffId));

// سهم کار باز هنوز بدهی نیست؛ جدا گزارش می‌شود.
function partnerLedger(rows, payments, staffId) {
  const done = (rows || []).filter(row => row.status === 'done');
  const sum = (list, key) => list.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  const earned = sum(done, 'share');
  const paid = sum(partnerPayments(payments, staffId), 'amount');
  return { earned, paid, balance: earned - paid, pending: sum((rows || []).filter(row => row.status !== 'done'), 'share'),
    missing: done.filter(row => row.share == null).length };
}
// پرداخت‌ها از قدیمی‌ترین کار پر می‌شوند تا معلوم باشد هر کار تسویه شده یا نه.
function partnerSettlement(rows, payments, staffId) {
  let left = partnerLedger(rows, payments, staffId).paid;
  const out = new Map();
  (rows || []).slice().sort((a, b) => financeDateKey(a.done_date) - financeDateKey(b.done_date) || String(a.id).localeCompare(String(b.id))).forEach(row => {
    if (row.status !== 'done') return out.set(row.id, 'open');
    if (row.share == null) return out.set(row.id, 'unset');
    const share = Number(row.share) || 0;
    const covered = Math.min(left, share);
    left -= covered;
    return out.set(row.id, covered >= share ? 'paid' : covered > 0 ? 'partial' : 'unpaid');
  });
  return out;
}
// visits: همه فروش‌های کسب‌وکار؛ مشتری «برگشته» است اگر بعد از اولین کارش با این همکار، روز دیگری هم آمده باشد.
function partnerStats(rows, visits = null) {
  const done = (rows || []).filter(row => row.status === 'done');
  const timed = done.filter(row => row.on_time === true || row.on_time === false);
  const onTime = timed.filter(row => row.on_time).length;
  const linked = new Set(done.map(row => String(row.package_id ?? '')).filter(Boolean));
  const first = new Map();
  const days = done.filter(row => row.customer_id != null && financeDateKey(row.done_date || row.date_jalali))
    .map(row => ({ customer: String(row.customer_id), day: financeDateKey(row.done_date || row.date_jalali) }));
  days.forEach(({ customer, day }) => { if (!first.has(customer) || day < first.get(customer)) first.set(customer, day); });
  const back = new Set(days.filter(({ customer, day }) => day > first.get(customer)).map(row => row.customer));
  (visits || []).forEach(visit => {
    const customer = String(visit.customer_id ?? '');
    if (first.has(customer) && !linked.has(String(visit.id ?? '')) && financeDateKey(visit.date) > first.get(customer)) back.add(customer);
  });
  return { done: done.length, timed: timed.length, onTime, onTimeRate: timed.length ? onTime / timed.length : null,
    customers: first.size, returned: back.size, returnRate: first.size ? back.size / first.size : null };
}

function partnerShareSuggestion(staff, base) {
  const type = staff?.settle_type;
  const value = Number(staff?.settle_value) || 0;
  if (!(value > 0) || !['percent', 'fixed'].includes(type)) return null;
  if (type === 'fixed') return { type, value, base: null, amount: Math.round(value) };
  const total = Number(base) || 0;
  return { type, value: Math.min(100, value), base: total || null, amount: total > 0 ? Math.round(total * Math.min(100, value) / 100) : null };
}
// سهم یک فروش چندقلمی به نسبت مبلغ قلم‌ها پخش می‌شود و جمعش همان سهم می‌ماند.
function splitPartnerShare(share, amounts) {
  const list = (amounts || []).map(n => Math.max(0, Number(n) || 0));
  const total = list.reduce((sum, n) => sum + n, 0);
  let left = Math.round(Number(share) || 0);
  return list.map((n, i) => {
    const part = i === list.length - 1 ? left : Math.min(left, Math.round((Number(share) || 0) * (total ? n / total : 1 / list.length)));
    left -= part;
    return part;
  });
}

const PARTNER_SORTS = {
  score: row => row.score?.overall,
  satisfaction: row => row.score?.satisfaction,
  punctual: row => row.stats?.onTimeRate ?? (row.score?.speed != null ? row.score.speed / 5 : null),
  free: row => -(Number(row.openToday) || 0),
  balance: row => row.ledger?.balance,
};
function rankPartners(rows, sort = 'score') {
  const value = PARTNER_SORTS[sort] || PARTNER_SORTS.score;
  const order = (a, b) => (a == null ? (b == null ? 0 : 1) : b == null ? -1 : b - a);
  return (rows || []).slice().sort((a, b) => order(value(a), value(b)) || order(a.score?.overall, b.score?.overall)
    || (b.score?.count || 0) - (a.score?.count || 0) || (b.stats?.done || 0) - (a.stats?.done || 0)
    || String(a.name || '').localeCompare(String(b.name || ''), 'fa'));
}

// تبدیل نوع همکاری فقط روی خود ردیف پرسنل می‌نشیند؛ هیچ کار، پرداخت یا امتیازی دست نمی‌خورد.
function convertStaffRow(staff, to, options = {}, now = new Date().toISOString()) {
  const from = staff.person_type || 'personnel';
  if (!['personnel', 'partner'].includes(to) || from === to) return null;
  const next = { ...staff, person_type: to, updated_at: now, type_history: [...(Array.isArray(staff.type_history) ? staff.type_history : []), { from, to, at: now }].slice(-20) };
  if (to === 'partner') {
    next.personnel_work_mode = staff.work_mode || 'onsite';
    next.work_mode = 'project';
  } else {
    next.work_mode = ['onsite', 'remote', 'project'].includes(options.work_mode) ? options.work_mode : staff.personnel_work_mode || 'onsite';
    if (Number.isFinite(options.salary) && options.salary >= 0) next.salary = options.salary;
  }
  return next;
}

// ── سمت سرور ──
// همکار، حتی با دسترسی «پرسنل»، یادداشت و قرارداد و امتیاز خودش را نمی‌گیرد؛ کسی که این دسترسی را ندارد مال هیچ‌کس را.
function hidePartnerFields(staff, { ownIds, canSee }) {
  if (canSee && !ownIds.has(String(staff?.id))) return staff;
  if (!staff || !PARTNER_PRIVATE_FIELDS.some(key => key in staff)) return staff;
  const out = { ...staff };
  PARTNER_PRIVATE_FIELDS.forEach(key => delete out[key]);
  return out;
}
// ذخیره هم‌تیمی: ردیفی که مال خودش است یا به نام خودش می‌زند به نسخه ثبت‌شده برمی‌گردد و هیچ ردیفی حذف نمی‌شود.
function guardTeamPartnerJobs(previousRows, incomingRows, ownIds) {
  const own = row => ownIds.has(String(row?.staff_id));
  const rows = new Map((previousRows || []).filter(row => row?.id != null).map(row => [String(row.id), row]));
  (incomingRows || []).forEach(row => {
    if (row?.id == null) return;
    const old = rows.get(String(row.id));
    if (own(row) || (old && own(old))) return;
    rows.set(String(row.id), old ? mergePartnerJob(old, row) : row);
  });
  return [...rows.values()];
}

function normalizeExpiryDate(value) {
  const raw = String(value ?? '').trim()
    .replace(/[۰-۹]/g, ch => String(ch.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, ch => String(ch.charCodeAt(0) - 1632))
    .replace(/[-.\s]+/g, '/');
  const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(raw);
  if (!m) return '';
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < 1300 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return `${y}/${String(mo).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
}

function normalizeBatchNo(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
}

function computeExpiryLots(moves, typeId, { warehouseId = '', dayOf = null, todayDay = null } = {}) {
  if (typeId == null || typeId === '') return [];
  const targetId = String(typeId);
  const filtered = [];
  (moves || []).forEach((m, index) => {
    if (!m || String(m.type_id) !== targetId) return;
    if (warehouseId && (m.warehouse_id || 'main') !== warehouseId) return;
    const units = Math.round((Number(m.delta) || 0) * 1000);
    if (!units) return;
    filtered.push({ m, units, index, ts: String(m.created_at || '') });
  });
  filtered.sort((a, b) => (a.ts === b.ts ? a.index - b.index : a.ts < b.ts ? -1 : 1));
  const lots = new Map();
  const keyOf = (exp, batch) => `${exp}|${batch}`;
  const dayVal = exp => {
    if (typeof dayOf === 'function') {
      const n = dayOf(exp);
      if (Number.isFinite(n)) return n;
    }
    return null;
  };
  const sortLots = () => [...lots.values()]
    .filter(l => l.units > 0)
    .sort((a, b) => {
      if (a.day != null && b.day != null && a.day !== b.day) return a.day - b.day;
      if (a.expiry_date !== b.expiry_date) return a.expiry_date < b.expiry_date ? -1 : 1;
      return a.batch_no < b.batch_no ? -1 : a.batch_no > b.batch_no ? 1 : 0;
    });
  for (const { m, units } of filtered) {
    const exp = normalizeExpiryDate(m.expiry_date);
    const batch = normalizeBatchNo(m.batch_no);
    if (units > 0) {
      if (!exp) continue;
      const k = keyOf(exp, batch);
      const cur = lots.get(k) || { expiry_date: exp, batch_no: batch, units: 0, day: dayVal(exp) };
      cur.units += units;
      lots.set(k, cur);
    } else {
      let rem = -units;
      if (exp) {
        const exact = lots.get(keyOf(exp, batch));
        if (exact && exact.units > 0) {
          const take = Math.min(exact.units, rem);
          exact.units -= take;
          rem -= take;
        }
      }
      if (rem > 0) {
        const isSale = m.reason === 'sale' || m.ref_type === 'package' || m.ref_type === 'invoice';
        const moveDay = isSale
          ? (dayVal(normalizeExpiryDate(m.date_jalali)) ?? (Number.isFinite(todayDay) ? todayDay : null))
          : null;
        for (const lot of sortLots()) {
          if (rem <= 0) break;
          // خروج فروش هرگز از سری منقضی‌شده کم نمی‌شود؛ خروج کالای منقضی فقط با ضایعات/تعدیل یا ذکر صریح سری مجاز است.
          if (isSale && Number.isFinite(moveDay) && lot.day != null && lot.day < moveDay) continue;
          const take = Math.min(lot.units, rem);
          lot.units -= take;
          rem -= take;
        }
      }
    }
  }
  return sortLots().map(l => ({
    expiry_date: l.expiry_date,
    batch_no: l.batch_no,
    qty: Math.round(l.units) / 1000,
    day: l.day,
  }));
}

function evaluateExpirySaleStock(pt, moves, requestedQty, { warehouseId = '', todayDay = null, dayOf = null, totalQty = null } = {}) {
  if (!pt || pt.track_stock !== true || pt.track_expiry !== true) return null;
  const raw = computeExpiryLots(moves, pt.id, { warehouseId, dayOf, todayDay });
  const lots = classifyExpiryLots(raw, { todayDay, dayOf });
  const expiredUnits = lots.filter(l => l.status === 'expired').reduce((s, l) => s + Math.round(l.qty * 1000), 0);
  const datedHealthyUnits = lots.filter(l => l.status !== 'expired').reduce((s, l) => s + Math.round(l.qty * 1000), 0);
  const totalUnits = Math.round((totalQty != null ? Number(totalQty) : Number(pt.stock_qty || 0)) * 1000);
  const usableUnits = Math.max(0, totalUnits - expiredUnits);
  const reqUnits = Math.round((Number(requestedQty) || 0) * 1000);
  const hasExpired = expiredUnits > 0;
  const shortageUnits = reqUnits > usableUnits ? reqUnits - usableUnits : 0;
  return {
    hasExpired,
    expiredQty: expiredUnits / 1000,
    totalQty: totalUnits / 1000,
    usableQty: usableUnits / 1000,
    datedHealthyQty: datedHealthyUnits / 1000,
    shortage: shortageUnits / 1000,
    blocked: hasExpired && reqUnits > 0 && reqUnits > usableUnits,
  };
}

function classifyExpiryLots(lots, { todayDay = null, dayOf = null, warnDays = 60, urgentDays = 30 } = {}) {
  return (lots || []).map(lot => {
    const day = lot.day != null ? lot.day : (typeof dayOf === 'function' ? dayOf(lot.expiry_date) : null);
    const daysLeft = (Number.isFinite(day) && Number.isFinite(todayDay)) ? (day - todayDay) : null;
    const status = daysLeft === null ? 'ok'
      : daysLeft < 0 ? 'expired'
      : daysLeft <= urgentDays ? 'urgent'
      : daysLeft <= warnDays ? 'soon'
      : 'ok';
    return { ...lot, day, daysLeft, status };
  });
}

function nextFefoLot(lots, opts = {}) {
  const classified = classifyExpiryLots(lots, opts);
  const expired = classified.filter(l => l.status === 'expired');
  const usable = classified.find(l => l.status !== 'expired') || null;
  return { next: usable || expired[0] || null, expired, lots: classified };
}

function expiryAlertsSummary(types, moves, opts = {}) {
  const tracked = (types || []).filter(pt => pt && pt.track_stock === true && pt.track_expiry === true);
  const expiredItems = [];
  const urgentItems = [];
  const soonItems = [];
  const alertItems = [];
  const byTypeId = new Map();
  let totalExpiredLots = 0;
  let totalSoonLots = 0;
  for (const pt of tracked) {
    const raw = computeExpiryLots(moves, pt.id, opts);
    const lots = classifyExpiryLots(raw, opts);
    const expired = lots.filter(l => l.status === 'expired');
    const urgent = lots.filter(l => l.status === 'urgent');
    const soon = lots.filter(l => l.status === 'soon');
    const worst = expired.length ? 'expired' : urgent.length ? 'urgent' : soon.length ? 'soon' : 'ok';
    const info = { pt, lots, expired, urgent, soon, worst };
    byTypeId.set(String(pt.id), info);
    totalExpiredLots += expired.length;
    totalSoonLots += urgent.length + soon.length;
    if (expired.length) expiredItems.push(info);
    else if (urgent.length) urgentItems.push(info);
    else if (soon.length) soonItems.push(info);
    if (worst !== 'ok') alertItems.push(info);
  }
  return { trackedCount: tracked.length, expiredItems, urgentItems, soonItems, alertItems, totalExpiredLots, totalSoonLots, byTypeId };
}

function normalizeSerial(value) {
  return String(value ?? '').trim()
    .replace(/[۰-۹]/g, ch => String(ch.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, ch => String(ch.charCodeAt(0) - 1632))
    .replace(/\s+/g, '')
    .slice(0, 64);
}

function parseSerialList(input) {
  const rawList = Array.isArray(input)
    ? input
    : String(input ?? '').split(/[\n,،;؛\s]+/);
  const seen = new Set();
  const out = [];
  for (const raw of rawList) {
    const s = normalizeSerial(raw);
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

function addJalaliMonths(dateJalali, months) {
  const norm = normalizeExpiryDate(dateJalali);
  const add = Math.round(Number(months) || 0);
  if (!norm || !(add > 0)) return '';
  const [y0, m0, d0] = norm.split('/').map(Number);
  const totalMonths = (y0 * 12 + (m0 - 1)) + add;
  const y = Math.floor(totalMonths / 12);
  const m = (totalMonths % 12) + 1;
  const maxDay = m <= 6 ? 31 : m <= 11 ? 30 : 29;
  const d = Math.min(d0, maxDay);
  return `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
}

// سریال‌های یک حرکت انبار برای رساندن سند به حالت تازه: وقتی تعداد سند بیشتر می‌شود سریال‌های تازه‌اش، و وقتی
// کم یا حذف می‌شود همان سریال‌هایی که سند گرفته بود و دیگر ندارد. existing: حرکت‌های قبلی همین سند.
function docMoveSerials(existing, wantedSerials, delta) {
  const held = new Map();
  let net = 0;
  for (const move of existing || []) {
    const change = Number(move?.delta) || 0;
    net += change;
    for (const serial of parseSerialList(move?.serials)) {
      const key = serial.toLowerCase();
      const old = held.get(key);
      if (old && old.sign !== Math.sign(change)) held.delete(key);
      else held.set(key, { serial, sign: Math.sign(change) });
    }
  }
  const wanted = parseSerialList(wantedSerials);
  const reducing = Math.abs(net) > 1e-6 && Math.sign(net) !== Math.sign(Number(delta) || 0);
  if (!reducing) return wanted.filter(serial => !held.has(serial.toLowerCase()));
  const keep = new Set(wanted.map(serial => serial.toLowerCase()));
  return [...held].filter(([key]) => !keep.has(key)).map(([, row]) => row.serial);
}

// سریال‌هایی که از این فاکتور برگشته‌اند؛ lineIndex خالی یعنی همه ردیف‌ها. مرجوعی لغوشده حساب نیست.
function invoiceReturnedSerials(invoice, lineIndex = null) {
  return parseSerialList((invoice?.returns || []).filter(entry => !entry.cancelled_at)
    .flatMap(entry => (entry.lines || []).filter(row => lineIndex === null || row.line === lineIndex).flatMap(row => parseSerialList(row.serials))));
}

// سریال‌های یک ردیف فاکتور که هنوز نزد مشتری است.
function invoiceReturnableSerials(invoice, lineIndex) {
  const gone = new Set(invoiceReturnedSerials(invoice, lineIndex).map(serial => serial.toLowerCase()));
  return parseSerialList(invoice?.lines?.[lineIndex]?.serials).filter(serial => !gone.has(serial.toLowerCase()));
}

// سریال‌های مرجوعی: اگر همه باقی‌مانده برگردد انتخاب لازم نیست؛ وگرنه باید دقیقاً به تعداد انتخاب شود. null یعنی انتخاب درست نیست.
function pickReturnSerials(left, quantity, picked) {
  if (left.length <= quantity) return left;
  const keys = new Set(left.map(serial => serial.toLowerCase()));
  const chosen = parseSerialList(picked);
  return chosen.length === quantity && chosen.every(serial => keys.has(serial.toLowerCase())) ? chosen : null;
}

function computeSerialInventory(moves, typeId, { warehouseId = '' } = {}) {
  if (typeId == null || typeId === '') return { available: [], sold: [], bySerial: new Map() };
  const targetId = String(typeId);
  const filtered = [];
  (moves || []).forEach((m, index) => {
    if (!m || String(m.type_id) !== targetId) return;
    if (warehouseId && (m.warehouse_id || 'main') !== warehouseId) return;
    const serials = parseSerialList(m.serials);
    if (!serials.length) return;
    filtered.push({ m, serials, index, ts: String(m.created_at || '') });
  });
  filtered.sort((a, b) => (a.ts === b.ts ? a.index - b.index : a.ts < b.ts ? -1 : 1));
  const bySerial = new Map();
  // اگر یک سریال دو بار فروخته شده باشد (فروش تکی هم‌زمان)، با برگشت یکی از آن دو هنوز نزد مشتری دیگر است.
  const onHand = new Map();
  for (const { m, serials } of filtered) {
    const delta = Number(m.delta) || 0;
    const wh = m.warehouse_id || 'main';
    for (const serial of serials) {
      const key = serial.toLowerCase();
      const prev = bySerial.get(key) || { serial, type_id: m.type_id, status: 'in_stock', warehouse_id: wh };
      if (delta) onHand.set(key, Math.min(1, (onHand.get(key) ?? (delta < 0 ? 1 : 0)) + Math.sign(delta)));
      if (delta > 0) {
        bySerial.set(key, {
          ...prev,
          serial,
          status: onHand.get(key) > 0 ? 'in_stock' : 'sold',
          warehouse_id: wh,
          in_date: m.date_jalali || prev.in_date || '',
          in_ref_type: m.ref_type || prev.in_ref_type || '',
          in_ref_id: m.ref_id ?? prev.in_ref_id ?? null,
        });
      } else if (delta < 0) {
        bySerial.set(key, {
          ...prev,
          serial,
          status: m.reason === 'adjust' ? 'removed' : 'sold',
          warehouse_id: wh,
          out_date: m.date_jalali || '',
          out_ref_type: m.ref_type || '',
          out_ref_id: m.ref_id ?? null,
        });
      }
    }
  }
  const all = [...bySerial.values()];
  return {
    available: all.filter(x => x.status === 'in_stock'),
    sold: all.filter(x => x.status === 'sold'),
    bySerial,
  };
}

// فروش‌هایی که با هم نمی‌خوانند و مدیر باید تعیین تکلیف کند: یک سریال نزد دو مشتری، یا فروش بیش از موجودی.
// چیزی ذخیره نمی‌شود؛ با مرجوعی، حذف یا اصلاح موجودی، مورد خودش از فهرست می‌رود.
// فروش بیش از موجودی فقط اگر آخرین فروشش از sinceIso تازه‌تر باشد می‌آید تا منفی‌های قدیمی فهرست را پر نکنند.
function saleConflicts(data = {}, { sinceIso = '' } = {}) {
  const types = new Map((data.package_types || []).filter(Boolean).map(row => [String(row.id), row]));
  const packages = (data.packages || []).filter(row => row && !row.invoice_id && !row.sale_return);
  const invoices = (data.invoices || []).filter(row => row?.status === 'final');
  const fromPackage = row => ({ kind: 'package', id: row.id, student_id: row.student_id, staff_id: row.staff_id ?? null, date: row.start_date || '', number: null, at: String(row.created_at || '') });
  const fromInvoice = row => ({ kind: 'invoice', id: row.id, student_id: row.student_id, staff_id: null, date: row.date_jalali || '', number: row.number, at: String(row.finalized_at || row.created_at || '') });
  const byTime = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
  const label = id => types.get(String(id))?.label || '';
  const out = [];

  const holders = new Map();
  const hold = (typeId, serials, sale) => {
    for (const serial of serials) {
      const key = String(typeId) + '|' + serial.toLowerCase();
      const row = holders.get(key) || { type_id: typeId, serial, sales: [] };
      row.sales.push(sale);
      holders.set(key, row);
    }
  };
  for (const row of packages) if (row.serials?.length) hold(row.type_id, parseSerialList(row.serials), fromPackage(row));
  for (const invoice of invoices) {
    if (!(invoice.lines || []).some(line => line?.serials?.length)) continue;
    const state = invoiceReturnState(invoice);
    invoice.lines.forEach((line, i) => {
      const left = invoiceReturnableSerials(invoice, i);
      // مرجوعی قدیمی سریال نداشت؛ وقتی معلوم نیست کدام برگشته، تهمت فروش تکراری زده نمی‌شود.
      if (left.length && left.length <= state[i].remaining) hold(line.type_id, left, fromInvoice(invoice));
    });
  }
  const serialTypes = new Set();
  for (const row of holders.values()) {
    if (row.sales.length < 2) continue;
    serialTypes.add(String(row.type_id));
    out.push({ kind: 'serial', type_id: row.type_id, label: label(row.type_id), serial: row.serial, sales: row.sales.sort(byTime) });
  }

  const balances = new Map();
  for (const move of data.stock_moves || []) {
    const id = String(move?.type_id ?? '');
    if (types.get(id)?.track_stock !== true || serialTypes.has(id)) continue;
    const key = id + '|' + (move.warehouse_id || 'main');
    const row = balances.get(key) || { type_id: move.type_id, warehouse_id: move.warehouse_id || 'main', units: 0, moves: [] };
    row.units += Math.round((Number(move.delta) || 0) * 1000);
    row.moves.push(move);
    balances.set(key, row);
  }
  for (const row of balances.values()) {
    if (row.units >= 0) continue;
    const docs = { package: packages, invoice: invoices };
    const sales = [];
    let units = 0;
    const moves = row.moves.map((move, i) => ({ move, i })).sort((a, b) => {
      const x = String(a.move.created_at || ''), y = String(b.move.created_at || '');
      return x < y ? -1 : x > y ? 1 : a.i - b.i;
    });
    for (const { move } of moves) {
      const delta = Math.round((Number(move.delta) || 0) * 1000);
      units += delta;
      if (units >= 0) { sales.length = 0; continue; }
      if (delta >= 0 || !docs[move.ref_type]) continue;
      const doc = docs[move.ref_type].find(item => String(item.id) === String(move.ref_id));
      if (doc && !sales.some(sale => sale.kind === move.ref_type && String(sale.id) === String(doc.id))) {
        sales.push({ ...(move.ref_type === 'package' ? fromPackage(doc) : fromInvoice(doc)), at: String(move.created_at || '') });
      }
    }
    if (!sales.length || sales[sales.length - 1].at < sinceIso) continue;
    out.push({ kind: 'stock', type_id: row.type_id, label: label(row.type_id), warehouse_id: row.warehouse_id, short: -row.units / 1000, sales: sales.slice(-5) });
  }
  return out;
}

function validateSerialSaleSelection(pt, moves, requestedQty, selectedInput, { warehouseId = '' } = {}) {
  if (!pt || pt.track_serial !== true) return null;
  const rawList = Array.isArray(selectedInput)
    ? selectedInput.map(normalizeSerial).filter(Boolean)
    : String(selectedInput ?? '').split(/[\n,،;؛\s]+/).map(normalizeSerial).filter(Boolean);
  const unique = parseSerialList(rawList);
  if (rawList.length !== unique.length) {
    return { ok: false, error: `شماره سریال تکراری برای «${pt.label}» وارد شده است.` };
  }
  const inv = computeSerialInventory(moves, pt.id, { warehouseId });
  const availKeys = new Set(inv.available.map(x => x.serial.toLowerCase()));
  const qty = Math.round((Number(requestedQty) || 0) * 1000) / 1000;
  if (!unique.length) {
    if (inv.available.length > 0 && qty > 0) {
      return { ok: false, error: `برای «${pt.label}» شماره سریال (IMEI) را انتخاب یا وارد کنید.` };
    }
    return { ok: true, serials: [] };
  }
  if (!Number.isInteger(qty) || unique.length !== qty) {
    return { ok: false, error: `تعداد سریال‌های «${pt.label}» (${unique.length}) باید با تعداد فروش (${qty}) برابر باشد.` };
  }
  if (inv.bySerial.size > 0) {
    for (const s of unique) {
      const k = s.toLowerCase();
      if (!availKeys.has(k)) {
        const rec = inv.bySerial.get(k);
        if (rec?.status === 'sold') {
          return { ok: false, error: `سریال «${s}» قبلاً فروخته شده است و قابل فروش مجدد نیست.` };
        }
        return { ok: false, error: `سریال «${s}» در موجودی قابل فروش این انبار نیست.` };
      }
    }
  }
  return { ok: true, serials: unique };
}

function searchSerialHistory(query, data = {}) {
  const q = normalizeSerial(query).toLowerCase();
  if (!q) return [];
  const types = new Map((data.package_types || []).filter(Boolean).map(t => [String(t.id), t]));
  const students = new Map((data.students || []).filter(Boolean).map(s => [String(s.id), s]));
  const personName = id => {
    const s = students.get(String(id ?? ''));
    return s ? [s.name, s.lname].filter(Boolean).join(' ').trim() : '';
  };
  const results = new Map();
  const upsert = (serial, patch) => {
    const k = serial.toLowerCase();
    results.set(k, { serial, ...(results.get(k) || {}), ...patch });
  };
  for (const pt of (data.package_types || [])) {
    if (!pt) continue;
    const inv = computeSerialInventory(data.stock_moves || [], pt.id);
    for (const [k, rec] of inv.bySerial) {
      if (!k.includes(q)) continue;
      upsert(rec.serial, {
        type_id: pt.id,
        product_label: pt.label || '',
        status: rec.status,
        warehouse_id: rec.warehouse_id || 'main',
        in_date: rec.in_date || '',
        out_date: rec.out_date || '',
      });
    }
  }
  for (const pkg of (data.packages || [])) {
    if (!pkg || pkg.sale_return) continue;
    const list = parseSerialList(pkg.serials);
    for (const s of list) {
      if (!s.toLowerCase().includes(q)) continue;
      const pt = types.get(String(pkg.type_id ?? ''));
      upsert(s, {
        type_id: pkg.type_id,
        product_label: pt?.label || pkg.type_label || '',
        status: results.get(s.toLowerCase())?.status || 'sold',
        customer_id: pkg.student_id,
        customer_name: personName(pkg.student_id),
        sale_date: pkg.start_date || pkg.date_jalali || '',
        invoice_number: pkg.invoice_number || null,
        sale_id: pkg.id,
        warranty_months: Number(pkg.warranty_months) || 0,
        warranty_until: pkg.warranty_until || '',
      });
    }
  }
  for (const inv of (data.invoices || [])) {
    if (!inv || inv.status !== 'final') continue;
    for (const line of (inv.lines || [])) {
      const list = parseSerialList(line?.serials);
      for (const s of list) {
        if (!s.toLowerCase().includes(q)) continue;
        const pt = types.get(String(line.type_id ?? ''));
        upsert(s, {
          type_id: line.type_id,
          product_label: pt?.label || line.label || '',
          status: results.get(s.toLowerCase())?.status || 'sold',
          customer_id: inv.student_id,
          customer_name: personName(inv.student_id),
          sale_date: inv.date_jalali || '',
          invoice_number: inv.number || null,
          invoice_id: inv.id,
          warranty_months: Number(line.warranty_months) || 0,
          warranty_until: line.warranty_until || '',
        });
      }
    }
  }
  for (const pur of (data.purchases || [])) {
    if (!pur || pur.status === 'cancelled') continue;
    for (const it of (pur.items || [])) {
      const list = parseSerialList(it?.serials);
      for (const s of list) {
        if (!s.toLowerCase().includes(q)) continue;
        const pt = types.get(String(it.type_id ?? ''));
        upsert(s, {
          type_id: it.type_id,
          product_label: results.get(s.toLowerCase())?.product_label || pt?.label || it.name || '',
          status: results.get(s.toLowerCase())?.status || 'in_stock',
          supplier_name: personName(pur.supplier_id),
          purchase_date: pur.date_jalali || '',
          purchase_id: pur.id,
        });
      }
    }
  }
  // دستگاهی که برگشته و در انبار است گارانتی فعال ندارد؛ با فروش بعدی، گارانتی تازه می‌گیرد.
  for (const row of results.values()) {
    if (row.status !== 'in_stock' || !row.warranty_until) continue;
    row.returned = true;
    row.warranty_months = 0;
    row.warranty_until = '';
  }
  return [...results.values()];
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PARTNER_CRITERIA, PARTNER_PRIVATE_FIELDS, mergePartnerJob, partnerTodoDone, partnerJobFromTodo, partnerJobFromPackage, partnerSyncRow,
    partnerRestoredRow, partnerReturnedAmounts, partnerSharesAfterReturns,
    partnerActiveJobs, partnerRowScore, partnerScore, partnerPayments, partnerLedger, partnerSettlement, partnerStats, partnerShareSuggestion,
    splitPartnerShare, rankPartners, convertStaffRow, hidePartnerFields, guardTeamPartnerJobs,
    FINANCE_LOCK_DATE_FIELD,
    financeDateKey,
    financeFieldValue,
    financeEditLocked,
    paymentAllocationParts,
    paymentInvoiceShare,
    invoiceReturnState,
    invoiceFullyReturned,
    invoiceReturnSplit,
    invoiceReturnAmount,
    invoiceReturnTax,
    normalizeInvoiceTaxRate,
    warehouseList, warehouseBalance, warehouseHasStock, warehouseTransferPlan, warehouseOpening,
    normalizeExpiryDate, normalizeBatchNo, computeExpiryLots, classifyExpiryLots, nextFefoLot, expiryAlertsSummary, evaluateExpirySaleStock,
    saleConflicts, docMoveSerials, invoiceReturnedSerials, invoiceReturnableSerials, pickReturnSerials,
    normalizeSerial, parseSerialList, addJalaliMonths, computeSerialInventory, validateSerialSaleSelection, searchSerialHistory,
    invoiceTaxAmount, invoiceLineAmounts,
    customerTaxIds,
    invoiceReturnedCredit,
    reminderBalances,
    detachPaymentInvoice,
    createCostBook,
    explainProductProfit,
    sanitizeFinancePolicy,
    stripFinancePolicyForStaff,
    parseFinancePolicyInput,
    evaluateReplacementFloor,
    MIN_PROFIT_MAX_PCT,
    sanitizeCategoryMargins,
    policyMinMarginFor,
    effectiveFixedCost,
    financePolicyImpact,
    creditRoundStep,
    roundUpToStep,
    shouldShowCreditCalc,
    calculateDeferredSale,
    calculateInstallmentPlan, buildInstallmentSchedule, installmentLedger, installmentDocuments,
    formatInstallmentPlanText,
    calculateDiscountExtraSalesPct,
    profitOnCostPct,
    priceForProfitPct,
    calculateProductMargin,
    calculateInvoiceProfit,
    evaluateCustomerCreditTerms,
    sanitizeCreditLimit,
    parseCreditLimitInput,
    customerCreditPosition,
    evaluateCreditLimit,
    analyzeSupplierProfile,
    findSlowMovingProducts,
    planBudgetPurchase,
    buildWeeklyFinanceSummary,
  };
}
