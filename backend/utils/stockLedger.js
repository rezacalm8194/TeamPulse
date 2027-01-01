'use strict';

// موجودی انبار در سرور: همه فاکتورها (از مدیر و همکار، داخل همان تراکنش فاکتور) و فروش تکی همکار.
// فروش تکی خود مدیر را برنامه‌ی او ثبت می‌کند (_syncStockForRef در app.js)، پس آن اینجا ثبت نمی‌شود؛
// وگرنه یک فروش دوبار کم می‌شود. حرکت فاکتور در پاسخ به برنامه مدیر می‌رسد و آنجا دوباره ثبت نمی‌شود. قاعده‌ها باید با app.js یکی بمانند (staff-sale-stock.test.js).
const { randomBytes } = require('node:crypto');
const { warehouseOpening, parseSerialList, docMoveSerials, invoiceReturnedSerials } = require('../../app-allocations');

const quantity = value => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
};
const same = (a, b) => String(a) === String(b);

function todayJalali() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map(part => [part.type, part.value]));
  return `${parts.year}/${parts.month}/${parts.day}`;
}

function linesFromPackage(row) {
  if (!row || row.invoice_id || row.sale_return || row.type_id == null || row.type_id === '') return [];
  const qty = Number(row.quantity);
  const serials = parseSerialList(row.serials);
  return [{ type_id: row.type_id, qty: -(qty > 0 ? qty : 1), ...(serials.length ? { serials } : {}) }];
}

function linesFromInvoice(invoice) {
  if (invoice?.status !== 'final') return [];
  return (invoice.lines || []).filter(line => line && line.type_id != null && line.type_id !== '')
    .map(line => {
      const serials = parseSerialList(line.serials);
      return { type_id: line.type_id, qty: -(Number(line.quantity) || 0), ...(serials.length ? { serials } : {}) };
    });
}

// موجودی یک سند را به مقدار خواسته‌شده می‌رساند؛ تکرار همان سند ردیف تازه نمی‌سازد.
// stock = { package_types, stock_moves } و همان‌جا تغییر می‌کند. خروجی: ردیف‌های تازه.
function syncStockForRef(stock, refType, refId, lines, opts = {}) {
  const types = Array.isArray(stock?.package_types) ? stock.package_types : [];
  if (refId == null || refId === '' || !types.some(type => type?.track_stock === true)) return [];
  if (!Array.isArray(stock.stock_moves)) stock.stock_moves = [];
  const wanted = new Map();
  const serialsById = new Map();
  for (const line of lines || []) {
    const id = String(line.type_id);
    wanted.set(id, quantity((wanted.get(id) || 0) + line.qty));
    const list = parseSerialList(line.serials);
    if (list.length) serialsById.set(id, parseSerialList([...(serialsById.get(id) || []), ...list]));
  }
  const existing = new Map();
  const existingMoves = new Map();
  const onHand = new Map();
  for (const move of stock.stock_moves) {
    if (!move || move.type_id == null) continue;
    const id = String(move.type_id);
    const delta = Number(move.delta) || 0;
    onHand.set(id, quantity((onHand.get(id) || 0) + delta));
    if (move.ref_type === refType && same(move.ref_id, refId)) {
      existing.set(id, quantity((existing.get(id) || 0) + delta));
      existingMoves.set(id, [...(existingMoves.get(id) || []), move]);
    }
  }
  const refTime = Date.parse(opts.refCreatedAt || '');
  const moves = [];
  const previous = stock.stock_moves.find(m => m.ref_type === refType && same(m.ref_id, refId));
  const warehouse_id = previous ? previous.warehouse_id : opts.warehouse_id;
  for (const id of new Set([...wanted.keys(), ...existing.keys()])) {
    const index = types.findIndex(type => same(type?.id, id));
    const type = types[index];
    if (type?.track_stock !== true) continue;
    const had = existing.has(id);
    // فروشی که پیش از روشن شدن پیگیری ثبت شده، موجودی را عوض نمی‌کند.
    if (!had && refTime < Date.parse(type.track_stock_since || '')) continue;
    const target = wanted.get(id) || 0;
    const delta = quantity(target - (existing.get(id) || 0));
    if (!delta) continue;
    // کاردکس ملاک است، نه stock_qty که شاید از دستگاه عقب‌مانده‌ای آمده باشد.
    const qtyAfter = quantity((onHand.has(id) ? onHand.get(id) : quantity(type.stock_qty)) + delta);
    const now = new Date();
    if (warehouse_id && !onHand.has(id)) {
      const opening = warehouseOpening(stock, type);
      if (opening) stock.stock_moves.push(opening);
    }
    const skip = new Set((opts.skipSerials || []).map(serial => serial.toLowerCase()));
    const moveSerials = docMoveSerials(existingMoves.get(id), serialsById.get(id), delta).filter(serial => !skip.has(serial.toLowerCase()));
    const move = {
      ...(warehouse_id ? { warehouse_id } : {}),
      ...(moveSerials?.length ? { serials: moveSerials } : {}),
      id: 'sm' + now.getTime().toString(36) + randomBytes(4).toString('hex'),
      type_id: type.id, delta, qty_after: qtyAfter,
      reason: opts.reason || (had && !target ? 'void_return' : 'sale'),
      ref_type: refType, ref_id: refId,
      date_jalali: opts.date_jalali || todayJalali(),
      note: opts.note || (!target ? 'حذف فروش توسط همکار' : had ? 'ویرایش فروش توسط همکار' : 'فروش ثبت‌شده توسط همکار'),
      created_at: now.toISOString(),
    };
    // عمداً updated_at نمی‌گیرد؛ وگرنه ویرایشی که مدیر پیش از این فروش روی کالا کرده و هنوز
    // نرسیده (مثلاً قیمت) «قدیمی» حساب و رد می‌شد.
    types[index] = { ...type, stock_qty: qtyAfter };
    stock.stock_moves.push(move);
    moves.push(move);
  }
  return moves;
}

// فروش‌هایی که این ذخیره واقعاً عوض کرده: تازه، حذف‌شده، یا با کالا/تعداد متفاوت.
function changedSales(previousPackages, nextPackages, deletedStudents = {}) {
  const before = new Map((previousPackages || []).filter(row => row?.id != null).map(row => [String(row.id), row]));
  const after = new Map((nextPackages || []).filter(row => row?.id != null).map(row => [String(row.id), row]));
  const changes = [];
  for (const [id, row] of after) {
    const lines = linesFromPackage(row);
    if (JSON.stringify(lines) !== JSON.stringify(linesFromPackage(before.get(id)))) changes.push({ row, lines });
  }
  for (const [id, row] of before) {
    // حذف پرونده‌ی مشتری یعنی کالا برنگشته؛ برنامه‌ی مدیر هم در این حالت موجودی را برنمی‌گرداند.
    if (after.has(id) || row.invoice_id || Object.hasOwn(deletedStudents || {}, String(row.student_id))) continue;
    changes.push({ row, lines: [] });
  }
  return changes;
}

// data را برای ذخیره کامل می‌کند. loadStock فقط وقتی صدا زده می‌شود که فروشی عوض شده باشد.
function recordTeamSales(previousData, data, loadStock) {
  if (!Array.isArray(data?.packages)) return [];
  const changes = changedSales(previousData?.packages, data.packages, data._deletedItems?.students);
  if (!changes.length) return [];
  const loaded = loadStock();
  const stock = { package_types: [...(loaded?.package_types || [])], stock_moves: [...(loaded?.stock_moves || [])] };
  const moves = changes.flatMap(({ row, lines }) => syncStockForRef(stock, 'package', row.id, lines, {
    warehouse_id: row.warehouse_id, date_jalali: lines.length ? row.start_date : '', refCreatedAt: row.created_at,
  }));
  if (moves.length) Object.assign(data, stock);
  return moves;
}

// ذخیره‌ی مدیر: عدد موجودی از جمع کاردکس نوشته می‌شود، نه از ردیف کالایی که دستگاه فرستاده. حرکت انبار
// updated_at کالا را عوض نمی‌کند، پس ردیف کالا رد می‌شد و همکار (که کاردکس را نمی‌بیند) موجودی قدیمی می‌دید.
function reconcileOwnerStock(previousData, data, loadStock) {
  const changed = key => Array.isArray(data?.[key]) && data[key] !== previousData?.[key];
  if (!changed('stock_moves') && !changed('package_types')) return false;
  const missing = !Array.isArray(data.stock_moves) || !Array.isArray(data.package_types) ? loadStock() : {};
  const moves = data.stock_moves || missing.stock_moves || [];
  const types = data.package_types || missing.package_types || [];
  if (!moves.length || !types.some(type => type?.track_stock === true)) return false;
  const onHand = new Map();
  for (const move of moves) {
    if (move?.type_id != null) onHand.set(String(move.type_id), quantity((onHand.get(String(move.type_id)) || 0) + (Number(move.delta) || 0)));
  }
  let fixed = false;
  const next = types.map(type => {
    const qty = onHand.get(String(type?.id));
    if (type?.track_stock !== true || qty === undefined || quantity(type.stock_qty) === qty) return type;
    fixed = true;
    return { ...type, stock_qty: qty };
  });
  if (fixed) data.package_types = next;
  return fixed;
}

// مرجوعی فاکتور سند انبار خودش را دارد، پس کالایی هم که پیگیری‌اش بعد از فروش روشن شده درست برمی‌گردد.
// برخلاف فروش، مرجوعی مدیر را هم سرور ثبت می‌کند (همان تراکنش فاکتور) و برنامه دوباره ثبت نمی‌کند.
function recordInvoiceReturn(data, invoice, entry) {
  return syncStockForRef(data, 'invoice_return', entry.id, entry.lines.map(row => ({ type_id: row.type_id, qty: row.quantity, serials: row.serials })), {
    warehouse_id: invoice.warehouse_id, date_jalali: entry.date_jalali, refCreatedAt: entry.created_at, reason: 'void_return', note: 'مرجوعی فاکتور ' + invoice.number,
  });
}

function undoInvoiceReturn(data, invoice, entry) {
  return syncStockForRef(data, 'invoice_return', entry.id, [], { reason: 'void_return', note: 'لغو مرجوعی فاکتور ' + invoice.number });
}

// ابطال یا حذف فاکتور: کل فروش به انبار برمی‌گردد و مرجوعی‌های قبلی خنثی می‌شوند. سریالی که قبلاً با مرجوعی
// برگشته دست نمی‌خورد، چون شاید همان دستگاه دوباره به کس دیگری فروخته شده باشد.
function undoInvoiceStock(data, invoice, note) {
  const skipSerials = invoiceReturnedSerials(invoice);
  return [
    ...(invoice.returns || []).flatMap(entry => syncStockForRef(data, 'invoice_return', entry.id, [], { reason: 'adjust', note: `${note} · برگشت مرجوعی قبلی`, skipSerials })),
    ...syncStockForRef(data, 'invoice', invoice.id, [], { reason: 'void_return', note, skipSerials }),
  ];
}

function recordTeamInvoice(data, invoice, { byOwner = false } = {}) {
  return syncStockForRef(data, 'invoice', invoice.id, linesFromInvoice(invoice), {
    warehouse_id: invoice.warehouse_id, date_jalali: invoice.date_jalali, refCreatedAt: invoice.finalized_at || invoice.created_at,
    ...(byOwner ? { note: 'فاکتور ' + invoice.number } : {}),
  });
}

module.exports = { syncStockForRef, recordTeamSales, reconcileOwnerStock, recordTeamInvoice, recordInvoiceReturn, undoInvoiceReturn, undoInvoiceStock, todayJalali, linesFromPackage, linesFromInvoice };
