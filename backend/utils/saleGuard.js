'use strict';

// آخرین کنترل فروش پیش از قطعی‌شدن فاکتور. همین بررسی‌ها در فرم برنامه هم هست، ولی فرم با داده همان
// دستگاه کار می‌کند؛ اینجا با داده سرور و داخل همان تراکنشی انجام می‌شود که موجودی را کم می‌کند، پس
// دو فروشنده هم‌زمان نمی‌توانند یک کالا یا یک سریال را بفروشند.
const { warehouseBalance, evaluateExpirySaleStock, validateSerialSaleSelection, normalizeSerial,
  parseSerialList, invoiceReturnableSerials, sanitizeFinancePolicy, policyMinMarginFor, evaluateReplacementFloor } = require('../../app-allocations');

const same = (a, b) => String(a) === String(b);
const refuse = (code, status, detail) => { throw Object.assign(new Error(code), { status, detail }); };

// کاردکس ملاک است؛ stock_qty فقط وقتی کالا هنوز هیچ حرکتی ندارد.
function onHand(data, type, warehouseId) {
  if (warehouseId) return warehouseBalance(data, type.id, warehouseId);
  const moves = (data.stock_moves || []).filter(row => row && same(row.type_id, type.id));
  if (!moves.length) return Number(type.stock_qty) || 0;
  return moves.reduce((sum, row) => sum + Math.round((Number(row.delta) || 0) * 1000), 0) / 1000;
}

// کالایی که سریال دارد ولی موجودی‌اش پیگیری نمی‌شود کاردکس ندارد؛ سریال‌های فروخته‌شده از خود سندها خوانده می‌شود.
function soldSerials(data, typeId) {
  const sold = [];
  for (const invoice of data.invoices || []) {
    if (invoice?.status !== 'final') continue;
    (invoice.lines || []).forEach((line, i) => { if (same(line.type_id, typeId)) sold.push(...invoiceReturnableSerials(invoice, i)); });
  }
  for (const row of data.packages || []) {
    if (row && !row.invoice_id && !row.sale_return && same(row.type_id, typeId)) sold.push(...parseSerialList(row.serials));
  }
  return new Set(sold.map(serial => serial.toLowerCase()));
}

// جمع هر کالا در همه ردیف‌ها؛ وگرنه دو ردیف از یک کالا یا یک سریال جدا جدا درست به نظر می‌رسند.
function assertGoodsAvailable(data, lines, { warehouseId = '', dayOf, todayDay }) {
  const wanted = new Map();
  for (const line of lines) {
    const key = String(line.type_id);
    const row = wanted.get(key) || { thousandths: 0, serials: [] };
    row.thousandths += Math.round((Number(line.quantity) || 0) * 1000);
    row.serials.push(...(Array.isArray(line.serials) ? line.serials : []).map(normalizeSerial).filter(Boolean));
    wanted.set(key, row);
  }
  const moves = data.stock_moves || [];
  for (const [key, row] of wanted) {
    const type = (data.package_types || []).find(item => same(item?.id, key));
    if (!type) continue;
    const requested = row.thousandths / 1000;
    const label = type.label || type.name || '';
    if (type.track_stock === true) {
      const available = onHand(data, type, warehouseId);
      const expiry = evaluateExpirySaleStock(type, moves, requested, { warehouseId, dayOf, todayDay, totalQty: available });
      if (expiry?.blocked) refuse('invoice_stock_expired', 409, { label, requested, available: expiry.usableQty, expired: expiry.expiredQty });
      if (requested > available + 1e-6) refuse('invoice_stock_short', 409, { label, requested, available });
    }
    const serial = validateSerialSaleSelection({ ...type, label }, moves, requested, row.serials, { warehouseId });
    if (serial && !serial.ok) refuse('invoice_serial_invalid', 409, { label, text: serial.error });
    if (type.track_serial === true && type.track_stock !== true) {
      const sold = soldSerials(data, type.id);
      const again = row.serials.find(item => sold.has(item.toLowerCase()));
      if (again) refuse('invoice_serial_invalid', 409, { label, text: `سریال «${again}» قبلاً فروخته شده است و قابل فروش مجدد نیست.` });
    }
  }
}

// سپر فروش زیر قیمت برای پرسنل. محاسبه همان _findBelowCostLines برنامه است (سهم هر ردیف از تخفیف کل،
// بزرگ‌ترینِ قیمت جایگزینی و خرید). مبلغ کف در پاسخ نمی‌آید، چون پرسنل شاید اجازه دیدن قیمت خرید نداشته باشد.
function assertStaffPriceFloor(data, lines, { discount = 0, currency }) {
  const policy = sanitizeFinancePolicy(data.meta?.finance_policy) || {};
  if (!['block_staff', 'strict'].includes(policy.below_cost_mode)) return;
  if (currency !== (data.meta?.mainCurrency || 'تومان')) return;
  const total = lines.reduce((sum, row) => sum + row.gross - row.discount, 0);
  for (const row of lines) {
    const type = (data.package_types || []).find(item => same(item?.id, row.type_id));
    if (!type || type.item_kind === 'service') continue;
    const net = row.gross - row.discount;
    const check = evaluateReplacementFloor({
      unitPrice: row.unit_price, quantity: row.quantity, lineDiscount: row.discount,
      invoiceDiscountShare: total > 0 ? (net / total) * discount : 0,
      replacementCost: type.replacement_cost, buyPrice: type.buy_price ?? type.purchase_price ?? type.cost_price,
      // تا «حداقل سود هر دسته» به این پوشه برسد، عدد عمومی ملاک است.
      minMarginPct: policyMinMarginFor ? policyMinMarginFor(policy, type.category) : policy.min_margin_pct,
    });
    if (check.belowCost || check.belowMargin) refuse('invoice_below_floor', 403, { label: type.label || type.name || '' });
  }
}

module.exports = { assertGoodsAvailable, assertStaffPriceFloor };
