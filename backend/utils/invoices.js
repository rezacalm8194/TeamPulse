'use strict';

const { paymentAllocationParts, paymentInvoiceShare, detachPaymentInvoice, invoiceReturnState, invoiceReturnSplit, invoiceReturnAmount,
  warehouseList, invoiceReturnTax, invoiceReturnedCredit, invoiceLineAmounts, normalizeInvoiceTaxRate, customerTaxIds,
  buildInstallmentSchedule, sanitizeFinancePolicy, customerCreditPosition, evaluateCreditLimit, parseSerialList, addJalaliMonths,
  computeSerialInventory, invoiceReturnableSerials, pickReturnSerials } = require('../../app-allocations');
const { randomUUID, createHash } = require('node:crypto');
const { loadWorkspaceDocument, writeWorkspaceDocument } = require('./documentStore');
const { upsertRows, deleteRows } = require('./businessStore');
const { recordTeamInvoice, recordInvoiceReturn, undoInvoiceReturn, undoInvoiceStock, todayJalali } = require('./stockLedger');
const { assertGoodsAvailable, assertStaffPriceFloor } = require('./saleGuard');
const { ensureFinanceAuditSchema, snapshotInvoiceDocs, finishInvoiceAction } = require('./financeAudit');

function invalid(code, status = 400) {
  throw Object.assign(new Error(code), { status });
}

function integer(value) {
  if (!Number.isSafeInteger(value) || value < 0) invalid('invalid_invoice_amount');
  return value;
}

function invoiceQuantityThousandths(value, unit) {
  const clean = String(value ?? '').trim().replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) % 16))
    .replace(/[٫/]/, '.');
  const match = /^(\d+|\d{1,3}(?:[,٬،]\d{3})+)(?:\.(\d{1,3}))?$/.exec(clean);
  if (!match) return null;
  const quantity = BigInt(match[1].replace(/[,٬،]/g, '')) * 1000n + BigInt((match[2] || '').padEnd(3, '0'));
  if (!quantity || quantity > BigInt(Number.MAX_SAFE_INTEGER) || (unit === 'count' && quantity % 1000n)) return null;
  return quantity;
}

function invoiceLineGross(quantity, price, unit) {
  const thousandths = invoiceQuantityThousandths(quantity, unit);
  if (thousandths === null || !Number.isSafeInteger(price) || price < 0) return NaN;
  return Number((thousandths * BigInt(price) + 500n) / 1000n);
}

// یک مبلغ صحیح را به نسبت وزن‌ها پخش می‌کند (بزرگ‌ترین باقی‌مانده)؛ جمع سهم‌ها همیشه دقیقاً همان مبلغ است.
// taxRate: درصد مالیات بر ارزش افزوده روی مبلغ پس از همه تخفیف‌ها. بدون نرخ، خروجی عین فاکتورهای قدیمی است.
function calculateInvoice(lines, discount = 0, taxRate = 0) {
  if (!Array.isArray(lines) || !lines.length || lines.length > 200) invalid('invalid_invoice_lines');
  const rows = lines.map(line => {
    const thousandths = invoiceQuantityThousandths(line?.quantity, line?.unit);
    if (thousandths === null) invalid('invalid_invoice_quantity');
    const quantity = Number(thousandths) / 1000;
    const unit_price = integer(line?.unit_price);
    const gross = integer(Number((thousandths * BigInt(unit_price) + 500n) / 1000n));
    const discount = integer(line.discount ?? 0);
    if (discount > gross) invalid('invalid_invoice_discount');
    return { type_id: line.type_id, quantity, unit_price, gross, discount, net: gross - discount,
      ...(line.tax_exempt === true ? { tax_exempt: true } : {}) };
  });
  const subtotal = integer(rows.reduce((sum, row) => sum + row.gross, 0));
  const eligible = integer(rows.reduce((sum, row) => sum + row.net, 0));
  integer(discount);
  if (discount > eligible) invalid('invalid_invoice_discount');
  const rate = taxRate ? normalizeInvoiceTaxRate(taxRate) : 0;
  if (rate === null) invalid('invalid_invoice_tax_rate');
  const amounts = invoiceLineAmounts(rows, discount, rate);
  rows.forEach((row, i) => Object.assign(row, amounts.rows[i]));
  const net = eligible - discount;
  const totals = { lines: rows, subtotal, line_discount: subtotal - eligible, discount, total_amount: net };
  if (!taxRate) return totals;
  const tax_amount = integer(amounts.tax);
  return { ...totals, tax_rate: rate, tax_amount, total_amount: integer(net + tax_amount) };
}

function ensureInvoiceSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workspace_invoice_counters (
      storage_key TEXT NOT NULL, kind TEXT NOT NULL, number INTEGER NOT NULL,
      PRIMARY KEY (storage_key, kind)
    );
    CREATE TABLE IF NOT EXISTS workspace_invoice_branding (
      storage_key TEXT PRIMARY KEY, payload TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workspace_invoice_logos (
      storage_key TEXT NOT NULL, hash TEXT NOT NULL, image TEXT NOT NULL,
      PRIMARY KEY (storage_key, hash)
    );
  `);
}

const lockedInvoice = row => ['final', 'quote', 'void'].includes(row?.status);
const sameId = (a, b) => String(a) === String(b);

function protectInvoiceRows(current, incoming) {
  const invoices = (Array.isArray(current?.invoices) ? current.invoices : []).filter(lockedInvoice);
  const invoiceIds = new Set(invoices.map(row => String(row.id)));
  const packageIds = new Set(invoices.flatMap(row => (row.package_ids || []).map(String)));
  const reminderInvoices = new Map(invoices.filter(row => row.reminder_id != null)
    .map(row => [String(row.reminder_id), row]));
  const incomingReminders = new Map((Array.isArray(incoming.reminders) ? incoming.reminders : [])
    .filter(Boolean).map(row => [String(row.id), row]));
  const voidInvoices = invoices.filter(row => row.status === 'void');
  const validInvoices = new Map(invoices.filter(row => row.status === 'final').map(row => [String(row.id), row]));
  for (const payment of Array.isArray(incoming.payments) ? incoming.payments : []) {
    if (!payment) continue;
    for (const invoice of voidInvoices) detachPaymentInvoice(payment, invoice);
    if (current && !payment.package_id && Array.isArray(payment.allocations)) {
      payment.allocations = paymentAllocationParts(payment).shares.filter(share => {
        const invoice = validInvoices.get(share.invoice_id);
        return invoice && sameId(invoice.student_id, payment.student_id) && invoice.currency === payment.currency;
      });
    }
  }
  const protectedRows = {
    invoices: row => row.status !== 'draft' || invoiceIds.has(String(row.id)),
    packages: row => row.invoice_id != null || packageIds.has(String(row.id)),
    reminders: row => reminderInvoices.has(String(row.id)) || !!row.invoice_id || packageIds.has(String(row.package_id)),
  };
  for (const [key, isProtected] of Object.entries(protectedRows)) {
    let original = (Array.isArray(current?.[key]) ? current[key] : [])
      .filter(row => row && (key === 'invoices' ? lockedInvoice(row) : isProtected(row)));
    if (key === 'reminders') {
      original = original.filter(row => reminderInvoices.has(String(row.id))).map(row => {
        const update = incomingReminders.get(String(row.id));
        const invoice = reminderInvoices.get(String(row.id));
        if (invoice.status === 'void' || !update || typeof update.done !== 'boolean') return row;
        return { ...row, done: update.done, updated_at: update.updated_at || row.updated_at,
          notified_levels: Array.isArray(update.notified_levels) ? update.notified_levels : row.notified_levels };
      });
    }
    if (Array.isArray(incoming[key]) || original.length) {
      incoming[key] = [...(Array.isArray(incoming[key]) ? incoming[key] : []).filter(row => row && !isProtected(row)), ...original];
    }
    const tombstones = incoming._deletedItems?.[key];
    if (tombstones) {
      for (const row of original) delete tombstones[String(row.id)];
    }
  }
  if (voidInvoices.length) {
    incoming._deletedItems ||= {};
    incoming._deletedItems.packages ||= {};
    for (const invoice of invoices.filter(row => row.status === 'void')) {
      for (const id of invoice.package_ids) incoming._deletedItems.packages[id] = invoice.voided_at;
    }
  }
  return incoming;
}

function nextRowId(data, key) {
  const ids = [...(data[key] || []).map(row => row.id), ...Object.keys(data._deletedItems?.[key] || {})];
  const next = ids.reduce((max, id) => Math.max(max, Number(id) || 0), Number(data._nextId?.[key] || 1) - 1) + 1;
  data._nextId ||= {};
  data._nextId[key] = next + 1;
  return next;
}

function restoreInvoiceRows(db, storageKey, current, restored, trusted = false) {
  const authoritative = (Array.isArray(current?.invoices) ? current.invoices : []).filter(lockedInvoice);
  if (!trusted || authoritative.length) {
    protectInvoiceRows(current, restored);
    if (!authoritative.length) return;
    const invoiceIds = new Set(authoritative.map(row => String(row.id)));
    const packageIds = new Set(authoritative.flatMap(row => (row.package_ids || []).map(String)));
    const receiptIds = new Set(authoritative.flatMap(row => (row.detached_receipts || []).map(item => String(item.id))));
    const receipts = (current.payments || []).filter(row => receiptIds.has(String(row.id)) ||
      packageIds.has(String(row.package_id)) || invoiceIds.has(String(row.invoice_id)) ||
      paymentAllocationParts(row).shares.some(share => invoiceIds.has(share.invoice_id)));
    const reminders = (current.reminders || []).filter(row => invoiceIds.has(String(row.invoice_id)));
    for (const [key, rows] of [['payments', receipts], ['reminders', reminders]]) {
      const rowIds = new Set(rows.map(row => String(row.id)));
      restored[key] = [...(restored[key] || []).filter(row => !rowIds.has(String(row.id))), ...rows];
      for (const row of rows) {
        if (restored._deletedItems?.[key]) delete restored._deletedItems[key][row.id];
      }
    }
    return;
  }
  const numbered = (restored.invoices || []).filter(lockedInvoice);
  for (const payment of restored.payments || []) {
    if (!payment) continue;
    for (const invoice of numbered) if (invoice.status === 'void') detachPaymentInvoice(payment, invoice);
  }
  if (!numbered.length) return;
  ensureInvoiceSchema(db);
  const raiseCounter = db.prepare(`
    INSERT INTO workspace_invoice_counters (storage_key, kind, number) VALUES (?, ?, ?)
    ON CONFLICT(storage_key, kind) DO UPDATE SET number = max(number, excluded.number)
  `);
  for (const [kind, matches] of [['final', row => row.status !== 'quote'], ['quote', row => row.status === 'quote']]) {
    const highest = numbered.filter(matches).reduce((max, row) => Math.max(max, row.number || 0), 0);
    if (highest) raiseCounter.run(storageKey, kind, highest);
  }
}

const CHEQUE_TEXT_KEYS = [
  'serial', 'bank', 'branch', 'account', 'issuer', 'issuer_id',
  'beneficiary', 'beneficiary_id', 'amount_words', 'purpose', 'tracking',
];

function jalaliToGregorian(jy, jm, jd) {
  const div = (a, b) => Math.floor(a / b);
  const mod = (a, b) => a - div(a, b) * b;
  let gy = (jy <= 979) ? 621 : 1600;
  jy -= (jy <= 979) ? 0 : 979;
  let days = (365 * jy) + (div(jy, 33) * 8) + div(mod(jy, 33) + 3, 4) + 78 + jd
    + ((jm < 7) ? (jm - 1) * 31 : ((jm - 7) * 30 + 186));
  gy += 400 * div(days, 146097);
  days = mod(days, 146097);
  if (days > 36524) { gy += 100 * div(--days, 36524); days = mod(days, 36524); if (days >= 365) days++; }
  gy += 4 * div(days, 1461);
  days = mod(days, 1461);
  if (days > 365) { gy += div(days - 1, 365); days = mod(days - 1, 365); }
  let gd = days + 1;
  const sal_a = [0, 31, ((gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  for (gm = 1; gm <= 12 && gd > sal_a[gm]; gm++) gd -= sal_a[gm];
  return [gy, gm, gd];
}

function gregorianToJalali(gy, gm, gd) {
  const div = (a, b) => Math.floor(a / b);
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = (gm > 2) ? (gy + 1) : gy;
  let days = 355666 + (365 * gy) + div(gy2 + 3, 4) - div(gy2 + 99, 100) + div(gy2 + 399, 400) + gd + gdm[gm - 1];
  let jy = -1595 + (33 * div(days, 12053));
  days %= 12053;
  jy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) { jy += div(days - 1, 365); days = (days - 1) % 365; }
  const jm = (days < 186) ? 1 + div(days, 31) : 7 + div(days - 186, 30);
  const jd = 1 + ((days < 186) ? (days % 31) : ((days - 186) % 30));
  return [jy, jm, jd];
}

// شماره روز برای مقایسه تاریخ‌های شمسی (همان _jalaliDayNum برنامه).
function jalaliDayNumber(value) {
  const parts = String(value || '').split('/').map(Number);
  if (parts.length !== 3 || parts.some(part => !part)) return null;
  const [gy, gm, gd] = jalaliToGregorian(...parts);
  const time = Date.UTC(gy, gm - 1, gd);
  return Number.isFinite(time) ? Math.round(time / 86400000) : null;
}

function shiftJalaliDays(jalaliStr, deltaDays) {
  const parts = String(jalaliStr || '').split('/').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const [gy, gm, gd] = jalaliToGregorian(parts[0], parts[1], parts[2]);
  const d = new Date(Date.UTC(gy, gm - 1, gd, 12, 0, 0));
  if (!Number.isFinite(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + deltaDays);
  const [jy, jm, jd] = gregorianToJalali(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  return [jy, String(jm).padStart(2, '0'), String(jd).padStart(2, '0')].join('/');
}

function sanitizeInvoiceCheque(raw, amount, recorded, existingPayments) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalid('invalid_invoice_cheque');
  const normDigits = value => String(value ?? '')
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
  const sayad_id = normDigits(raw.sayad_id).replace(/[\s-]/g, '');
  if (!/^\d{16}$/.test(sayad_id)) invalid('invalid_invoice_cheque_sayad');
  if ((existingPayments || []).some(row => row?.cheque?.sayad_id === sayad_id)) {
    invalid('duplicate_invoice_cheque_sayad');
  }
  let due;
  try { due = invoiceDate(raw.due, true); } catch (_) { invalid('invalid_invoice_cheque_due'); }
  const status = raw.status === undefined || raw.status === null || raw.status === '' ? 0 : Number(raw.status);
  const sayad = raw.sayad === undefined || raw.sayad === null || raw.sayad === '' ? 0 : Number(raw.sayad);
  if (!Number.isInteger(status) || status < 0 || status > 3) invalid('invalid_invoice_cheque');
  if (!Number.isInteger(sayad) || sayad < 0 || sayad > 4) invalid('invalid_invoice_cheque');
  let cleared = '';
  if (status === 1) {
    try { cleared = invoiceDate(raw.cleared, true); } catch (_) { invalid('invalid_invoice_cheque_cleared'); }
  }
  let remind_days = null;
  if (raw.remind_days !== null && raw.remind_days !== undefined && raw.remind_days !== '') {
    const num = Number(raw.remind_days);
    if (![0, 1, 3, 7].includes(num)) invalid('invalid_invoice_cheque');
    remind_days = num;
  }
  const fields = {};
  for (const key of CHEQUE_TEXT_KEYS) {
    fields[key] = typeof raw[key] === 'string' ? raw[key].trim().slice(0, 160) : '';
  }
  return { sayad_id, ...fields, amount, recorded, due, status, sayad, cleared, remind_days };
}

function invoiceDate(value, required) {
  if (!value && !required) return '';
  const date = String(value || '').trim().replace(/[۰-۹]/g, digit => '۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))
    .replace(/[٠-٩]/g, digit => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit));
  const parts = /^(1[2345]\d\d)\/(\d{1,2})\/(\d{1,2})$/.exec(date);
  const month = Number(parts?.[2]), day = Number(parts?.[3]);
  if (!parts || month < 1 || month > 12 || day < 1 || day > (month <= 6 ? 31 : 30)) invalid('invalid_invoice_date');
  if (month === 12 && day === 30) {
    const calendar = new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });
    const year = Number(parts[1]);
    const leap = [18, 19, 20, 21, 22, 23].some(marchDay => {
      const fields = Object.fromEntries(calendar.formatToParts(new Date(Date.UTC(year + 622, 2, marchDay)))
        .map(part => [part.type, Number(part.value)]));
      return fields.year === year && fields.month === 12 && fields.day === 30;
    });
    if (!leap) invalid('invalid_invoice_date');
  }
  return [parts[1], String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('/');
}

function invoiceReceipts(data, invoice) {
  const ids = new Set((invoice.package_ids || []).map(String));
  return (data.payments || []).filter(row => ids.has(String(row.package_id)) ||
    (!row.package_id && Array.isArray(row.allocations) && row.allocations.some(share => share?.invoice_id === String(invoice.id))));
}

const settledReceipt = row => !row.cheque || Number(row.cheque.status) === 1;

// همان قاعده _invoiceCoverage در app.js: دریافت قطعی، چک در جریان و مرجوعیِ کم‌شده، مانده را می‌پوشانند.
function invoiceBalance(data, invoice, main) {
  let settled = 0, pending = 0;
  for (const row of invoiceReceipts(data, invoice)) {
    if ((row.currency || main) !== invoice.currency) continue;
    if (settledReceipt(row)) settled += row.package_id ? Number(row.amount) || 0 : paymentInvoiceShare(row, invoice);
    else if (Number(row.cheque.status) === 0) pending += paymentInvoiceShare(row, invoice);
  }
  const owed = Number(invoice.total_amount || 0) - settled - invoiceReturnedCredit(invoice);
  return { owed: Math.max(0, owed), uncovered: Math.max(0, owed - pending) };
}

// سقف اعتبار مشتری با آخرین داده سرور سنجیده می‌شود، نه با مانده‌ای که دستگاه می‌فرستد.
// پرسنل در حالت سخت‌گیرانه رد می‌شود؛ صاحب حساب فقط با دلیل. خروجی، سند استثناست (یا null).
function invoiceCreditOverride(data, customer, { currency, unpaid, input, isStaff, actorId, now }) {
  const main = data.meta?.mainCurrency || 'تومان';
  if (currency !== main) return null;
  const mine = row => row && sameId(row.student_id, customer.id);
  const state = evaluateCreditLimit({ limit: customer.credit_limit, newUnpaid: unpaid, isStaff,
    mode: sanitizeFinancePolicy(data.meta?.finance_policy)?.credit_limit_mode,
    position: customerCreditPosition({ wallet: customer.wallet, packages: (data.packages || []).filter(mine),
      payments: (data.payments || []).filter(mine), isMain: value => (value || main) === main }) });
  if (state?.action === 'block') throw Object.assign(new Error('invoice_credit_limit_exceeded'), { status: 403, credit: state });
  if (state?.action !== 'override') return null;
  const reason = typeof input?.reason === 'string' ? input.reason.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
  if (!reason) throw Object.assign(new Error('invoice_credit_override_required'), { status: 409, credit: state });
  return { reason, by: actorId, at: now, limit: state.limit, after: state.after };
}

const RETURN_REFUND_METHODS = ['کارت‌به‌کارت', 'کارت‌خوان', 'نقدی'];

// مرجوعی بخشی از یک فاکتور قطعی. فاکتور، شماره و ردیف‌های فروشش دست نمی‌خورند؛ برای هر قلم یک ردیف فروش منفی به تاریخ مرجوعی ساخته می‌شود.
function returnInvoiceLines(db, storageKey, data, invoice, input, actorId, now) {
  if (!/^[\w-]{16,100}$/.test(input.return_id || '')) invalid('invalid_invoice_request');
  invoice.returns ||= [];
  const done = invoice.returns.find(row => row.id === input.return_id);
  if (done) return { invoice, return: done };
  const main = data.meta?.mainCurrency || 'تومان';
  const state = invoiceReturnState(invoice);
  const seen = new Set();
  const lines = (Array.isArray(input.lines) ? input.lines : []).map(row => {
    const line = invoice.lines[row?.line];
    if (!Number.isInteger(row?.line) || !line || seen.has(row.line)) invalid('invalid_invoice_return_line');
    seen.add(row.line);
    const thousandths = invoiceQuantityThousandths(row.quantity, line.unit);
    if (thousandths === null) invalid('invalid_invoice_quantity');
    const quantity = Number(thousandths) / 1000;
    if (quantity > state[row.line].remaining) invalid('invoice_return_too_many', 409);
    const tax = integer(invoiceReturnTax(line, state[row.line], quantity));
    const serials = pickReturnSerials(invoiceReturnableSerials(invoice, row.line), quantity, row.serials);
    if (!serials) throw Object.assign(new Error('invoice_return_serials_required'), { status: 409, detail: { label: line.name || '', requested: quantity } });
    return { line: row.line, type_id: line.type_id, name: line.name || '', unit: line.unit, unit_label: line.unit_label || '',
      ...(line.tax_exempt === true ? { tax_exempt: true } : {}),
      quantity, amount: integer(invoiceReturnAmount(line, state[row.line], quantity)), ...(tax ? { tax } : {}),
      ...(serials.length ? { serials } : {}) };
  });
  if (!lines.length) invalid('invalid_invoice_return_line');
  const amount = integer(lines.reduce((sum, row) => sum + row.amount, 0));
  const tax_amount = lines.reduce((sum, row) => sum + (row.tax || 0), 0);
  const reason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 500) : '';
  const today = invoiceDate(input.date_jalali, true);
  const date_jalali = today < invoice.date_jalali ? invoice.date_jalali : today;
  const settlement = input.settlement;
  if (!['deduct', 'credit', 'refund'].includes(settlement)) invalid('invalid_invoice_return_settlement');
  const { uncovered } = invoiceBalance(data, invoice, main);
  if (settlement === 'deduct' && amount && !uncovered) invalid('invoice_return_no_balance', 409);
  const { deducted, credited, refunded } = invoiceReturnSplit(state, lines, amount, uncovered, settlement);
  const entry = { ...(invoice.warehouse_id ? { warehouse_id: invoice.warehouse_id } : {}), id: input.return_id, number: invoice.returns.length + 1, date_jalali, reason, settlement, amount, ...(tax_amount ? { tax_amount } : {}), deducted,
    credited, refunded,
    lines, created_by: actorId, created_at: now };

  data.payments ||= [];
  let refund = null;
  if (entry.refunded) {
    if (!RETURN_REFUND_METHODS.includes(input.method)) invalid('invalid_invoice_payment_method');
    const account = (data.financial_accounts || []).find(row => sameId(row.id, input.account_id));
    if (input.account_id != null && input.account_id !== '' && (!account || (account.currency || main) !== invoice.currency)) invalid('invalid_invoice_account');
    // پولی که اصلاً دریافت نشده قابل عودت نیست.
    const received = data.payments.reduce((sum, row) => sameId(row.student_id, invoice.student_id) &&
      (row.currency || main) === invoice.currency && settledReceipt(row) ? sum + (Number(row.amount) || 0) : sum, 0);
    if (entry.refunded > received) invalid('invoice_refund_exceeds_receipts', 409);
    refund = { id: nextRowId(data, 'payments'), invoice_id: invoice.id, invoice_return_id: entry.id, student_id: invoice.student_id,
      package_id: null, amount: -entry.refunded, account_id: account?.id ?? null, currency: invoice.currency, date_jalali, method: input.method,
      note: `عودت وجه مرجوعی فاکتور ${invoice.number}${reason ? ` — ${reason}` : ''}`, created_at: now, updated_at: now };
    data.payments.push(refund);
    entry.payment_id = refund.id;
  }

  let left = deducted;
  data.packages ||= [];
  const packages = lines.map(row => {
    const invoice_credit = Math.min(left, row.amount);
    left -= invoice_credit;
    return { id: nextRowId(data, 'packages'), sale_return: true, invoice_id: invoice.id, invoice_number: invoice.number, invoice_return_id: entry.id,
      invoice_credit, student_id: invoice.student_id, type_id: row.type_id, type_label: 'مرجوعی: ' + row.name, unit: row.unit, unit_label: row.unit_label,
      quantity: -row.quantity, unit_price: Math.round((row.amount - (row.tax || 0)) / row.quantity), total_amount: -row.amount, ...(row.tax_exempt ? { tax_exempt: true } : {}), ...(row.tax ? { tax_amount: -row.tax } : {}), currency: invoice.currency, defer_until_due: false,
      start_date: date_jalali, payment_due_date: '', note: reason, updated_at: now, created_at: now };
  });
  data.packages.push(...packages);
  invoice.returns.push(entry);
  invoice.updated_at = now;
  recordInvoiceReturn(data, invoice, entry);

  const options = { authoritative: true };
  const reminder = (data.reminders || []).find(row => sameId(row.invoice_id, invoice.id) && !row.done);
  if (reminder && !invoiceBalance(data, invoice, main).owed) {
    Object.assign(reminder, { done: true, updated_at: now });
    entry.closed_reminder = true;
    upsertRows(db, storageKey, 'reminders', [reminder], options);
  }
  upsertRows(db, storageKey, 'packages', packages, options);
  if (refund) upsertRows(db, storageKey, 'payments', [refund], options);
  upsertRows(db, storageKey, 'invoices', [invoice], options);
  const { etag } = writeWorkspaceDocument(db, storageKey, data);
  return { invoice, return: entry, etag, nextIds: data._nextId };
}

// لغو مرجوعیِ اشتباه: ردیف‌های مرجوعی، عودت وجه و حرکت انبارش با هم برمی‌گردند؛ خود سند با تاریخ لغو در تاریخچه فاکتور می‌ماند.
function cancelInvoiceReturn(db, storageKey, data, invoice, input, actorId, now, canRefund) {
  const entry = (invoice.returns || []).find(row => row.id === input.return_id);
  if (!entry) invalid('invoice_return_not_found', 404);
  if (entry.cancelled_at) return { invoice, return: entry };
  if (entry.refunded && !canRefund) invalid('invoice_refund_owner_only', 403);
  // دستگاهی که برگشته و دوباره فروخته شده، با لغو مرجوعی نمی‌تواند نزد خریدار اول هم باشد.
  for (const row of entry.lines || []) {
    const stock = row.serials?.length ? computeSerialInventory(data.stock_moves, row.type_id) : null;
    const gone = stock && row.serials.find(serial => stock.bySerial.get(serial.toLowerCase())?.status === 'sold');
    if (gone) throw Object.assign(new Error('invoice_return_resold'), { status: 409, detail: { label: row.name || '', serial: gone } });
  }
  const mine = row => sameId(row.invoice_id, invoice.id) && row.invoice_return_id === entry.id;
  data._deletedItems ||= {};
  for (const key of ['packages', 'payments']) {
    const ids = (data[key] || []).filter(mine).map(row => row.id);
    if (!ids.length) continue;
    data._deletedItems[key] ||= {};
    for (const id of ids) data._deletedItems[key][id] = now;
    data[key] = data[key].filter(row => !mine(row));
    deleteRows(db, storageKey, key, ids);
  }
  Object.assign(entry, { cancelled_at: now, cancelled_by: actorId });
  invoice.updated_at = now;
  undoInvoiceReturn(data, invoice, entry);
  const options = { authoritative: true };
  const reminder = entry.closed_reminder && (data.reminders || []).find(row => sameId(row.invoice_id, invoice.id) && row.done);
  if (reminder && invoiceBalance(data, invoice, data.meta?.mainCurrency || 'تومان').owed) {
    Object.assign(reminder, { done: false, notified_levels: [], updated_at: now });
    upsertRows(db, storageKey, 'reminders', [reminder], options);
  }
  upsertRows(db, storageKey, 'invoices', [invoice], options);
  const { etag } = writeWorkspaceDocument(db, storageKey, data);
  return { invoice, return: entry, etag, nextIds: data._nextId };
}

function receiptRevision(receipts) {
  return JSON.stringify(receipts.map(row => ({
    id: row.id, package_id: row.package_id, amount: row.amount, cheque: row.cheque, allocations: row.allocations,
  })));
}

const { chosenInvoiceTemplate } = require('./invoiceTemplate');

function invoiceNextNumbers(db, storageKey, invoices) {
  const counters = db.prepare('SELECT kind, number FROM workspace_invoice_counters WHERE storage_key=?').all(storageKey);
  const numbers = { final: 1, quote: 1 };
  for (const { kind, number } of counters) {
    if (Object.hasOwn(numbers, kind)) numbers[kind] = number + 1;
  }
  for (const row of invoices || []) {
    if (lockedInvoice(row)) {
      const kind = row.status === 'quote' ? 'quote' : 'final';
      numbers[kind] = Math.max(numbers[kind], Number(row.number || 0) + 1);
    }
  }
  return numbers;
}

function invoiceBranding(db, storageKey) {
  const row = db.prepare('SELECT payload FROM workspace_invoice_branding WHERE storage_key=?').get(storageKey);
  return row ? JSON.parse(row.payload) : {};
}

function _brandingProfileFields(raw) {
  const out = { ...(raw || {}) };
  delete out.profiles;
  delete out.voice_product_names;
  delete out.vat_enabled;
  delete out.vat_rate;
  return out;
}

// تنظیم مالیات مال کل کسب‌وکار است، نه یک پروفایل؛ ۰ یعنی خاموش.
function workspaceTaxRate(branding) {
  return branding?.vat_enabled === true ? normalizeInvoiceTaxRate(branding.vat_rate) || 0 : 0;
}

function listInvoiceProfiles(branding) {
  const root = branding && typeof branding === 'object' ? branding : {};
  const defaultProfile = {
    ..._brandingProfileFields(root),
    id: 'default',
    label: root.profile_label || '',
    customer_category: root.customer_category || '',
    price_tier: root.price_tier === 'partner' ? 'partner' : 'retail',
    default_discount_pct: Number(root.default_discount_pct) > 0 ? Number(root.default_discount_pct) : 0,
    default_due_days: Number(root.default_due_days) > 0 ? Number(root.default_due_days) : 0,
  };
  const extras = Array.isArray(root.profiles)
    ? root.profiles.filter(p => p && typeof p === 'object' && p.id && p.id !== 'default').map(p => ({
        ..._brandingProfileFields(p),
        id: String(p.id),
        label: String(p.label || ''),
        customer_category: String(p.customer_category || ''),
        price_tier: p.price_tier === 'partner' ? 'partner' : 'retail',
        default_discount_pct: Number(p.default_discount_pct) > 0 ? Number(p.default_discount_pct) : 0,
        default_due_days: Number(p.default_due_days) > 0 ? Number(p.default_due_days) : 0,
      }))
    : [];
  return [defaultProfile, ...extras];
}

function collectProfileLogos(db, storageKey, profiles) {
  const logos = {};
  const stmt = db.prepare('SELECT image FROM workspace_invoice_logos WHERE storage_key=? AND hash=?');
  for (const profile of profiles) {
    const hash = profile?.logo_hash;
    if (hash && !Object.hasOwn(logos, hash)) {
      const row = stmt.get(storageKey, hash);
      if (row?.image) logos[hash] = row.image;
    }
  }
  return logos;
}

function readWorkspaceInvoiceTemplate(db, storageKey) {
  ensureInvoiceSchema(db);
  const template = invoiceBranding(db, storageKey).template;
  return template ? chosenInvoiceTemplate(template) : undefined;
}

function restoreWorkspaceInvoiceTemplate(db, storageKey, template) {
  if (!template || typeof template !== 'object' || Array.isArray(template)) return;
  ensureInvoiceSchema(db);
  const branding = { ...invoiceBranding(db, storageKey), template: chosenInvoiceTemplate(template) };
  db.prepare(`INSERT INTO workspace_invoice_branding VALUES (?,?)
    ON CONFLICT(storage_key) DO UPDATE SET payload=excluded.payload`).run(storageKey, JSON.stringify(branding));
}

function sanitizeBrandingFields(db, storageKey, input, current = {}) {
  const details = {};
  if (Object.hasOwn(input, 'template')) details.template = chosenInvoiceTemplate(input.template);
  else if (current.template) details.template = current.template;
  for (const key of ['name', 'tagline', 'phone', 'website', 'address', 'tax_id', 'reg_no', 'bank_name', 'account_name', 'footer']) {
    const value = typeof input[key] === 'string' ? input[key].trim().slice(0, 1000) : '';
    if (value) details[key] = value;
  }
  const customerCategory = typeof input.customer_category === 'string' ? input.customer_category.trim().slice(0, 80) : '';
  if (customerCategory) details.customer_category = customerCategory;
  if (input.price_tier === 'partner') details.price_tier = 'partner';
  const rawDiscPct = Number(input.default_discount_pct);
  if (Number.isFinite(rawDiscPct) && rawDiscPct > 0) {
    if (rawDiscPct > 100) invalid('invalid_invoice_profile_discount');
    details.default_discount_pct = Math.round(rawDiscPct * 10) / 10;
  }
  const rawDueDays = Number(input.default_due_days);
  if (Number.isFinite(rawDueDays) && rawDueDays > 0) {
    if (!Number.isInteger(rawDueDays) || rawDueDays > 365) invalid('invalid_invoice_profile_due_days');
    details.default_due_days = rawDueDays;
  }
  const postalCode = String(input.postal_code || '').replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) % 16))
    .replace(/[\s-]/g, '');
  if (postalCode && !/^\d{10}$/.test(postalCode)) invalid('invalid_invoice_postal_code');
  if (postalCode) details.postal_code = postalCode;
  const accountNumber = String(input.account_number || '').replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) % 16))
    .replace(/\s+/g, '');
  if (accountNumber && !/^[\d./-]{4,40}$/.test(accountNumber)) invalid('invalid_invoice_account_number');
  if (accountNumber) details.account_number = accountNumber;
  for (const key of ['card', 'iban']) {
    const value = String(input[key] || '').replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) % 16))
      .replace(/[\s-]/g, '').toUpperCase();
    const pattern = key === 'card' ? /^\d{16}$/ : /^IR\d{24}$/;
    if (value && !pattern.test(value)) invalid('invalid_invoice_' + key);
    if (value) details[key] = value;
  }
  details.show_account = input.show_account === true;
  details.show_card = input.show_card === true;
  details.show_iban = input.show_iban === true;
  if (!input.remove_logo) {
    const keepHash = typeof input.copy_logo_hash === 'string' && input.copy_logo_hash
      ? input.copy_logo_hash
      : current.logo_hash;
    if (keepHash) {
      const exists = db.prepare('SELECT 1 FROM workspace_invoice_logos WHERE storage_key=? AND hash=?').get(storageKey, keepHash);
      if (exists) details.logo_hash = keepHash;
    }
  }
  if (input.logo) {
    if (typeof input.logo !== 'string' || input.logo.length > 200000 ||
        !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(input.logo)) invalid('invalid_invoice_logo');
    details.logo_hash = createHash('sha256').update(input.logo).digest('hex');
    db.prepare('INSERT OR IGNORE INTO workspace_invoice_logos VALUES (?,?,?)').run(storageKey, details.logo_hash, input.logo);
  }
  return details;
}

function saveInvoiceBranding(db, storageKey, input) {
  const current = invoiceBranding(db, storageKey);
  const profileId = typeof input.profile_id === 'string' ? input.profile_id.trim() : '';
  const profileLabel = typeof input.profile_label === 'string' ? input.profile_label.trim().slice(0, 60) : '';
  const existingProfiles = Array.isArray(current.profiles) ? current.profiles.filter(p => p && p.id && p.id !== 'default') : [];

  if (profileId && profileId !== 'default') {
    if (!profileLabel) invalid('invalid_invoice_profile_label');
    const isNew = profileId === '__new__';
    const prev = isNew ? {} : existingProfiles.find(p => String(p.id) === profileId);
    if (!isNew && !prev) invalid('invalid_invoice_profile');
    if (isNew && existingProfiles.length >= 10) invalid('too_many_invoice_profiles');
    const id = isNew ? 'p_' + randomUUID().replace(/-/g, '').slice(0, 10) : String(prev.id);
    const fields = sanitizeBrandingFields(db, storageKey, input, prev);
    const savedProfile = { id, label: profileLabel, ...fields };
    const nextProfiles = isNew
      ? [...existingProfiles, savedProfile]
      : existingProfiles.map(p => (String(p.id) === id ? savedProfile : p));
    const updated = { ...current, profiles: nextProfiles };
    db.prepare(`INSERT INTO workspace_invoice_branding VALUES (?,?)
      ON CONFLICT(storage_key) DO UPDATE SET payload=excluded.payload`).run(storageKey, JSON.stringify(updated));
    return { branding: updated, profile: savedProfile };
  }

  const details = sanitizeBrandingFields(db, storageKey, input, current);
  if (typeof input.voice_product_names === 'boolean') details.voice_product_names = input.voice_product_names;
  else if (typeof current.voice_product_names === 'boolean') details.voice_product_names = current.voice_product_names;
  // برنامه قدیمی‌تر این دو خانه را نمی‌فرستد؛ تنظیم قبلی نباید پاک شود.
  details.vat_enabled = typeof input.vat_enabled === 'boolean' ? input.vat_enabled : current.vat_enabled === true;
  const rawRate = input.vat_rate === undefined ? current.vat_rate : input.vat_rate;
  const rate = rawRate === undefined || rawRate === '' ? null : normalizeInvoiceTaxRate(rawRate);
  if (rate !== null) details.vat_rate = rate;
  else if (details.vat_enabled) invalid('invalid_invoice_tax_rate');
  if (!details.vat_enabled) delete details.vat_enabled;
  if (profileLabel) details.profile_label = profileLabel;
  if (existingProfiles.length) details.profiles = existingProfiles;
  db.prepare(`INSERT INTO workspace_invoice_branding VALUES (?,?)
    ON CONFLICT(storage_key) DO UPDATE SET payload=excluded.payload`).run(storageKey, JSON.stringify(details));
  return { branding: details, profile: listInvoiceProfiles(details)[0] };
}

function deleteInvoiceProfile(db, storageKey, profileId) {
  const id = typeof profileId === 'string' ? profileId.trim() : '';
  if (!id || id === 'default') invalid('invalid_invoice_profile');
  const current = invoiceBranding(db, storageKey);
  const existingProfiles = Array.isArray(current.profiles) ? current.profiles : [];
  if (!existingProfiles.some(p => p && String(p.id) === id)) invalid('invalid_invoice_profile');
  const nextProfiles = existingProfiles.filter(p => p && String(p.id) !== id);
  const updated = { ...current };
  if (nextProfiles.length) updated.profiles = nextProfiles;
  else delete updated.profiles;
  db.prepare(`INSERT INTO workspace_invoice_branding VALUES (?,?)
    ON CONFLICT(storage_key) DO UPDATE SET payload=excluded.payload`).run(storageKey, JSON.stringify(updated));
  return updated;
}

function resolveInvoiceProfileBranding(db, storageKey, profileId) {
  const root = invoiceBranding(db, storageKey);
  const id = typeof profileId === 'string' ? profileId.trim() : '';
  if (id && id !== 'default' && Array.isArray(root.profiles)) {
    const found = root.profiles.find(p => p && String(p.id) === id);
    if (found) {
      const snap = _brandingProfileFields(found);
      delete snap.id;
      delete snap.label;
      delete snap.customer_category;
      delete snap.price_tier;
      delete snap.default_discount_pct;
      delete snap.default_due_days;
      return { branding: snap, profile_id: String(found.id), profile_label: String(found.label || '') };
    }
  }
  const snap = _brandingProfileFields(root);
  delete snap.profile_label;
  delete snap.customer_category;
  delete snap.price_tier;
  delete snap.default_discount_pct;
  delete snap.default_due_days;
  return { branding: snap, profile_id: 'default', profile_label: String(root.profile_label || '') };
}

const MONEY_ACTIONS = new Set(['quote', 'final', 'void', 'return', 'cancel-return', 'set-due', 'close-quote', 'reopen-quote', 'delete']);

function transactInvoice(db, storageKey, actorId, action, input, { recordStock = true, canRefund = true, isStaff = false } = {}) {
  ensureInvoiceSchema(db);
  ensureFinanceAuditSchema(db);
  const run = data => {
    if (data?.meta?.modules?.invoices === false) invalid('invoice_module_disabled', 403);
    if (action === 'branding') {
      const branding = invoiceBranding(db, storageKey);
      const profiles = listInvoiceProfiles(branding);
      const logos = collectProfileLogos(db, storageKey, profiles);
      const logo = branding.logo_hash ? (logos[branding.logo_hash] || '') : '';
      return { branding, logo, profiles, logos, tax_rate: workspaceTaxRate(branding), next: invoiceNextNumbers(db, storageKey, data.invoices) };
    }
    if (action === 'profiles') {
      const branding = invoiceBranding(db, storageKey);
      const profiles = listInvoiceProfiles(branding).map(({ id, label, customer_category, price_tier, default_discount_pct, default_due_days }) => ({
        id, label, customer_category, price_tier, default_discount_pct, default_due_days,
      }));
      return { profiles, tax_rate: workspaceTaxRate(branding) };
    }
    if (action === 'set-next-number') {
      const { kind, number } = input;
      if (!['final', 'quote'].includes(kind) || !Number.isSafeInteger(number) || number > 999999999 ||
          number <= invoiceNextNumbers(db, storageKey, data.invoices)[kind]) invalid('invalid_invoice_next_number');
      db.prepare(`INSERT INTO workspace_invoice_counters (storage_key, kind, number) VALUES (?, ?, ?)
        ON CONFLICT(storage_key, kind) DO UPDATE SET number=excluded.number`).run(storageKey, kind, number - 1);
      return { next: invoiceNextNumbers(db, storageKey, data.invoices) };
    }
    if (action === 'save-branding') {
      const { branding, profile } = saveInvoiceBranding(db, storageKey, input);
      const profiles = listInvoiceProfiles(branding);
      const logos = collectProfileLogos(db, storageKey, profiles);
      return { branding, profile, profiles, logos, tax_rate: workspaceTaxRate(branding) };
    }
    if (action === 'delete-profile') {
      const branding = deleteInvoiceProfile(db, storageKey, input.profile_id);
      const profiles = listInvoiceProfiles(branding);
      const logos = collectProfileLogos(db, storageKey, profiles);
      return { branding, profiles, logos, tax_rate: workspaceTaxRate(branding) };
    }
    data.invoices ||= [];
    const existing = data.invoices.find(row => sameId(row.id, input.id));
    if (action === 'logo') {
      const hash = existing?.branding?.logo_hash;
      const logo = hash && db.prepare('SELECT image FROM workspace_invoice_logos WHERE storage_key=? AND hash=?').get(storageKey, hash)?.image;
      return { logo: logo || '' };
    }
    if (action === 'preview') {
      if (existing?.status !== 'final') invalid('invoice_not_final', 409);
      const receipts = invoiceReceipts(data, existing);
      return {
        receipts: receipts.map(row => ({ ...row, detached_amount: paymentInvoiceShare(row, existing) })),
        receipt_revision: receiptRevision(receipts),
      };
    }
    const now = new Date().toISOString();
    if (action === 'void') {
      if (existing?.status === 'void') return { invoice: existing };
      if (existing?.status !== 'final') invalid('invoice_not_final', 409);
      const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
      if (!reason || reason.length > 2000) invalid('invoice_void_reason_required');
      const receipts = invoiceReceipts(data, existing);
      if (input.receipt_revision !== receiptRevision(receipts)) invalid('invoice_receipts_changed', 409);
      const links = receipts.map(row => ({
        id: row.id, package_id: row.package_id, amount: paymentInvoiceShare(row, existing), cheque: row.cheque,
      }));
      for (const row of receipts) {
        detachPaymentInvoice(row, existing);
        row.updated_at = now;
      }
      data._deletedItems ||= {};
      data._deletedItems.packages ||= {};
      // ردیف‌های مرجوعی هم با فاکتور می‌روند؛ وجه عودت‌شده در دریافت‌ها می‌ماند تا اعتبار مشتری درست بماند.
      const packageIds = [...new Set([...existing.package_ids,
        ...(data.packages || []).filter(row => sameId(row.invoice_id, existing.id)).map(row => row.id)])];
      for (const id of packageIds) data._deletedItems.packages[id] = now;
      data.packages = (data.packages || []).filter(row => !sameId(row.invoice_id, existing.id));
      for (const row of data.reminders || []) {
        if (sameId(row.invoice_id, existing.id)) Object.assign(row, { done: true, updated_at: now });
      }
      Object.assign(existing, { status: 'void', voided_at: now, updated_at: now, voided_by: actorId, void_reason: reason, detached_receipts: links });
      if (recordStock) undoInvoiceStock(data, existing, 'ابطال فاکتور');
      const options = { authoritative: true };
      upsertRows(db, storageKey, 'payments', receipts, options);
      upsertRows(db, storageKey, 'reminders', (data.reminders || []).filter(row => sameId(row.invoice_id, existing.id)), options);
      upsertRows(db, storageKey, 'invoices', [existing], options);
      deleteRows(db, storageKey, 'packages', packageIds);
      const { etag } = writeWorkspaceDocument(db, storageKey, data);
      return { invoice: existing, etag };
    }
    if (action === 'return') {
      if (existing?.status !== 'final') invalid('invoice_not_final', 409);
      if (input.settlement === 'refund' && !canRefund) invalid('invoice_refund_owner_only', 403);
      return returnInvoiceLines(db, storageKey, data, existing, input, actorId, now);
    }
    if (action === 'cancel-return') {
      if (existing?.status !== 'final') invalid('invoice_not_final', 409);
      return cancelInvoiceReturn(db, storageKey, data, existing, input, actorId, now, canRefund);
    }
    // سررسید فاکتور قطعی فقط وقتی خالی است پر می‌شود («نسیه است» در بستن صندوق)؛ باقی فاکتور عوض نمی‌شود.
    if (action === 'set-due') {
      if (existing?.status !== 'final') invalid('invoice_not_final', 409);
      const due = invoiceDate(input.due_date_jalali, true);
      if (existing.due_date_jalali === due) return { invoice: existing };
      if (existing.due_date_jalali) invalid('invoice_due_already_set', 409);
      if (due < existing.date_jalali) invalid('invalid_invoice_date');
      const packages = (data.packages || []).filter(row => sameId(row.invoice_id, existing.id));
      for (const row of packages) Object.assign(row, { payment_due_date: due, updated_at: now });
      data.reminders ||= [];
      const reminder = { id: nextRowId(data, 'reminders'), invoice_id: existing.id, student_id: existing.student_id,
        title: 'فاکتور ' + existing.number, kind: 'payment', amount: existing.total_amount, currency: existing.currency,
        due_date: due, due_date_jalali: due, done: !invoiceBalance(data, existing, data.meta?.mainCurrency || 'تومان').owed, updated_at: now };
      data.reminders.push(reminder);
      Object.assign(existing, { due_date_jalali: due, reminder_id: reminder.id, updated_at: now });
      const options = { authoritative: true };
      upsertRows(db, storageKey, 'packages', packages, options);
      upsertRows(db, storageKey, 'reminders', [reminder], options);
      upsertRows(db, storageKey, 'invoices', [existing], options);
      const { etag } = writeWorkspaceDocument(db, storageKey, data);
      return { invoice: existing, etag, nextIds: data._nextId };
    }
    // «انصراف مشتری»: پیش‌فاکتور با شماره و تاریخچه می‌ماند و فقط از فهرست باز بیرون می‌رود؛ انبار، بدهی و دریافت دست نمی‌خورند.
    if (action === 'close-quote' || action === 'reopen-quote') {
      if (existing?.status !== 'quote') invalid('invoice_not_quote', 409);
      if (existing.converted_invoice_id) invalid('invoice_quote_already_converted', 409);
      const closing = action === 'close-quote';
      if (!!existing.quote_closed_at === closing) return { invoice: existing };
      if (closing) Object.assign(existing, { quote_closed_at: now, quote_closed_by: actorId });
      else { delete existing.quote_closed_at; delete existing.quote_closed_by; }
      existing.updated_at = now;
      upsertRows(db, storageKey, 'invoices', [existing], { authoritative: true });
      const { etag } = writeWorkspaceDocument(db, storageKey, data);
      return { invoice: existing, etag };
    }
    if (action === 'delete') {
      if (!existing) return { deleted: true, id: input.id };
      const options = { authoritative: true };
      data._deletedItems ||= {};
      data._deletedItems.invoices ||= {};
      if (existing.status === 'final') {
        const receipts = invoiceReceipts(data, existing);
        for (const row of receipts) {
          detachPaymentInvoice(row, existing);
          row.updated_at = now;
        }
        if (receipts.length) upsertRows(db, storageKey, 'payments', receipts, options);

        const pkgIdSet = new Set([
          ...(Array.isArray(existing.package_ids) ? existing.package_ids : []),
          ...(data.packages || []).filter(row => sameId(row.invoice_id, existing.id)).map(row => row.id),
        ].filter(v => v != null).map(String));
        const pkgIds = [...pkgIdSet];
        data._deletedItems.packages ||= {};
        for (const pid of pkgIds) data._deletedItems.packages[pid] = now;
        data.packages = (data.packages || []).filter(row => !pkgIdSet.has(String(row.id)) && !sameId(row.invoice_id, existing.id));
        if (pkgIds.length) deleteRows(db, storageKey, 'packages', pkgIds);

        const remRows = (data.reminders || []).filter(row => sameId(row.invoice_id, existing.id));
        const remIds = remRows.map(row => row.id).filter(v => v != null);
        data._deletedItems.reminders ||= {};
        for (const rid of remIds) data._deletedItems.reminders[String(rid)] = now;
        data.reminders = (data.reminders || []).filter(row => !sameId(row.invoice_id, existing.id));
        if (remIds.length) deleteRows(db, storageKey, 'reminders', remIds);
        if (recordStock) undoInvoiceStock(data, existing, 'حذف فاکتور');
      }
      data.invoices = (data.invoices || []).filter(row => !sameId(row.id, existing.id));
      data._deletedItems.invoices[String(existing.id)] = now;
      deleteRows(db, storageKey, 'invoices', [existing.id]);
      const { etag } = writeWorkspaceDocument(db, storageKey, data);
      return { deleted: true, id: existing.id, deleted_invoice: existing, etag };
    }
    if (!/^[\w-]{16,100}$/.test(input.id || '') || !['quote', 'final'].includes(action)) invalid('invalid_invoice_request');
    if (lockedInvoice(existing)) {
      if (existing.status === action || (existing.status === 'void' && action === 'final')) return { invoice: existing };
      invalid('invoice_already_numbered', 409);
    }
    const source = input.source_quote_id == null ? null : data.invoices.find(row =>
      row.status === 'quote' && sameId(row.id, input.source_quote_id));
    if (input.source_quote_id != null && (!source || action !== 'final')) invalid('invalid_source_quote', 409);
    if (source?.converted_invoice_id) {
      const converted = data.invoices.find(row => sameId(row.id, source.converted_invoice_id));
      if (!converted) invalid('invoice_quote_already_converted', 409);
      return { invoice: converted, source_quote: source };
    }
    if (source?.quote_closed_at) invalid('invoice_quote_closed', 409);
    const customer = (data.students || []).find(row => sameId(row.id, input.student_id) && !row.archived && row.is_client !== false);
    if (!customer) invalid('invalid_invoice_customer');
    const currency = typeof input.currency === 'string' ? input.currency.trim() : '';
    if (!/^(?:[A-Z]{3}|تومان|درهم|دلار|یورو)$/.test(currency)) invalid('invalid_invoice_currency');
    const date_jalali = invoiceDate(input.date_jalali, true);
    const due_date_jalali = invoiceDate(input.due_date_jalali, false);
    if (due_date_jalali && due_date_jalali < date_jalali) invalid('invalid_invoice_date');
    const lines = Array.isArray(input.lines) && input.lines.map(line => {
      const type = (data.package_types || []).find(type => sameId(type.id, line?.type_id));
      if (!type) invalid('invalid_invoice_product');
      const tax_exempt = typeof line.tax_exempt === 'boolean' ? line.tax_exempt : type.tax_exempt === true;
      const serials = parseSerialList(line.serials);
      const rawW = line.warranty_months != null ? Math.round(Number(line.warranty_months) || 0) : (type.track_serial === true ? Math.round(Number(type.warranty_months) || 0) : 0);
      const warranty_months = rawW > 0 && rawW <= 120 ? rawW : 0;
      const warranty_until = warranty_months && date_jalali ? addJalaliMonths(date_jalali, warranty_months) : '';
      return { ...line, tax_exempt, type_id: type.id, unit: type.unit || 'count', unit_label: type.unit_label || '',
        name: type.label || type.name || '',
        ...(serials.length ? { serials } : {}),
        ...(warranty_months ? { warranty_months, warranty_until } : {}) };
    });
    // نرخ از تنظیم حساب می‌آید. اگر فرم کاربر نرخ دیگری نشان داده یا از روشن شدن مالیات خبر نداشته، مبلغی که دیده درست نیست.
    const taxRate = workspaceTaxRate(invoiceBranding(db, storageKey));
    const shownRate = Number(input.tax_rate) || 0;
    const exempt = taxRate > 0 && !shownRate && input.tax_exempt === true;
    if (shownRate !== taxRate && !exempt) invalid('invoice_tax_changed', 409);
    const totals = calculateInvoice(lines, input.discount, shownRate);
    totals.lines.forEach((row, i) => Object.assign(row, {
      unit: lines[i].unit, unit_label: lines[i].unit_label, name: lines[i].name,
      ...(lines[i].serials?.length ? { serials: lines[i].serials } : {}),
      ...(lines[i].warranty_months ? { warranty_months: lines[i].warranty_months, warranty_until: lines[i].warranty_until } : {}),
    }));
    const payment = integer(input.initial_payment ?? 0);
    if (payment > totals.total_amount || (payment && action !== 'final')) invalid('invalid_invoice_payment');
    const account = (data.financial_accounts || []).find(row => sameId(row.id, input.account_id));
    if (input.account_id != null && input.account_id !== '' &&
        (!account || (account.currency || data.meta.mainCurrency || 'تومان') !== currency)) invalid('invalid_invoice_account');
    const method = input.payment_method || 'نقدی';
    if (payment && !['کارت‌به‌کارت', 'کارت‌خوان', 'نقدی', 'کارت', 'انتقال', 'چک', 'سایر'].includes(method)) invalid('invalid_invoice_payment_method');
    let installments;
    if (input.installments) {
      const first = invoiceDate(input.installments.first, true);
      const initial = integer(input.installments.initial);
      installments = buildInstallmentSchedule(totals.total_amount, initial,
        { ...input.installments, first }, shiftJalaliDays);
      if (!installments || first < date_jalali || due_date_jalali || action === 'quote' ||
          (action === 'final' && (initial !== payment || (payment && method === 'چک')))) {
        invalid('invalid_invoice_payment');
      }
    }
    const cheque = payment && method === 'چک'
      ? sanitizeInvoiceCheque(input.cheque, payment, date_jalali, data.payments)
      : null;
    const warehouse_id = input.warehouse_id;
    if (warehouse_id && !warehouseList(data.meta).some(row => row.id === warehouse_id)) invalid('invalid_invoice_warehouse');
    if (action === 'final') {
      assertGoodsAvailable(data, lines.map((line, i) => ({ ...line, quantity: totals.lines[i].quantity })),
        { warehouseId: warehouse_id || '', dayOf: jalaliDayNumber, todayDay: jalaliDayNumber(todayJalali()) });
      if (isStaff) assertStaffPriceFloor(data, totals.lines, { discount: totals.discount, currency });
    }
    const creditOverride = action === 'final' ? invoiceCreditOverride(data, customer, { currency, isStaff, actorId, now,
      unpaid: totals.total_amount - (cheque && cheque.status !== 1 ? 0 : payment), input: input.credit_override }) : null;

    const { number } = db.prepare(`
      INSERT INTO workspace_invoice_counters (storage_key, kind, number) VALUES (?, ?, 1)
      ON CONFLICT(storage_key, kind) DO UPDATE SET number = number + 1 RETURNING number
    `).get(storageKey, action);
    const resolved = resolveInvoiceProfileBranding(db, storageKey, input.profile_id);
    const taxIds = customerTaxIds(customer);
    const invoice = {
      ...(warehouse_id ? { warehouse_id } : {}),
      id: input.id, type: 'sale', status: action, number, student_id: customer.id,
      customer_name: [customer.name, customer.lname].filter(Boolean).join(' '),
      ...(taxIds.national_id ? { customer_national_id: taxIds.national_id } : {}),
      ...(taxIds.economic_code ? { customer_economic_code: taxIds.economic_code } : {}),
      branding: resolved.branding,
      ...(resolved.profile_id !== 'default' ? { profile_id: resolved.profile_id, profile_label: resolved.profile_label } : {}),
      ...(installments ? { installments } : {}),
      date_jalali, due_date_jalali, currency, ...totals, ...(exempt ? { tax_exempt: true } : {}), package_ids: [],
      internal_note: String(input.internal_note || '').slice(0, 4000),
      description: String(input.description || '').slice(0, 4000),
      created_by: existing?.created_by || actorId, created_at: existing?.created_at || now, updated_at: now,
    };
    if (action === 'final') {
      invoice.finalized_at = now;
      // رسید موقتِ زمان قطعی اینترنت دست مشتری است؛ شماره‌اش می‌ماند تا فاکتور رسمی با آن پیدا شود.
      if (/^OFF-\d{8}-\d{4,10}$/.test(input.offline_number || '')) invoice.offline_number = input.offline_number;
      if (creditOverride) invoice.credit_override = creditOverride;
      if (source) invoice.source_quote_id = source.id;
      data.packages ||= [];
      let unallocated = cheque || installments ? 0 : payment;
      for (const row of invoice.lines) {
        const id = nextRowId(data, 'packages');
        invoice.package_ids.push(id);
        // بدهی مشتری با مالیات است؛ tax_amount جدا می‌ماند تا گزارش‌ها آن را فروش حساب نکنند.
        const due = row.net + (row.tax || 0);
        data.packages.push({ id, invoice_id: invoice.id, invoice_number: number, student_id: customer.id,
          ...(warehouse_id ? { warehouse_id } : {}),
          type_id: row.type_id, type_label: row.name, unit: row.unit, unit_label: row.unit_label, quantity: row.quantity, defer_until_due: false,
          unit_price: row.unit_price, total_amount: due, ...(row.tax_exempt ? { tax_exempt: true } : {}), ...(row.tax ? { tax_amount: row.tax } : {}),
          ...(row.serials?.length ? { serials: row.serials } : {}),
          ...(row.warranty_months ? { warranty_months: row.warranty_months, warranty_until: row.warranty_until } : {}),
          currency, start_date: date_jalali,
          payment_due_date: due_date_jalali, updated_at: now, created_at: now });
        const amount = Math.min(due, unallocated);
        if (amount > 0) {
          data.payments ||= [];
          data.payments.push({ id: nextRowId(data, 'payments'), invoice_id: invoice.id, student_id: customer.id,
            package_id: id, amount, account_id: account?.id ?? null, currency,
            date_jalali, method, created_at: now, updated_at: now });
          unallocated -= amount;
        }
      }
      if (cheque) {
        data.payments ||= [];
        const isCleared = cheque.status === 1;
        const singlePkgId = invoice.package_ids.length === 1 ? invoice.package_ids[0] : null;
        const payRow = {
          id: nextRowId(data, 'payments'),
          invoice_id: invoice.id,
          student_id: customer.id,
          package_id: singlePkgId,
          ...(singlePkgId == null ? { allocations: [{ invoice_id: invoice.id, amount: payment }] } : {}),
          amount: isCleared ? payment : 0,
          account_id: account?.id ?? null,
          currency,
          date_jalali: isCleared ? cheque.cleared : date_jalali,
          method: 'چک',
          cheque,
          created_at: now,
          updated_at: now,
        };
        data.payments.push(payRow);
        if (cheque.status === 0 && [0, 1, 3, 7].includes(cheque.remind_days)) {
          const reminderDate = shiftJalaliDays(cheque.due, -cheque.remind_days);
          if (reminderDate) {
            data.reminders ||= [];
            data.reminders.push({
              id: nextRowId(data, 'reminders'),
              source: 'cheque_due',
              cheque_collection: 'payments',
              cheque_record_id: payRow.id,
              package_id: null,
              repeat_months: 0,
              student_id: customer.id,
              amount: cheque.amount,
              currency,
              title: 'سررسید چک مشتری',
              note: 'سررسید چک: ' + cheque.due + ' · شناسه: ' + cheque.sayad_id,
              due_date_jalali: reminderDate,
              done: false,
              cheque_closed: false,
              notified_levels: [],
              created_at: now,
              updated_at: now,
            });
          }
        }
      }
      if (installments && payment) {
        data.payments ||= [];
        data.payments.push({ id: nextRowId(data, 'payments'), invoice_id: invoice.id, student_id: customer.id,
          allocations: [{ invoice_id: invoice.id, amount: payment }], amount: payment,
          account_id: account?.id ?? null, currency, date_jalali, method, created_at: now, updated_at: now });
      }
      if (due_date_jalali) {
        data.reminders ||= [];
        invoice.reminder_id = nextRowId(data, 'reminders');
        const settledPayment = cheque ? (cheque.status === 1 ? payment : 0) : payment;
        data.reminders.push({ id: invoice.reminder_id, invoice_id: invoice.id, student_id: customer.id,
          title: 'فاکتور ' + number, kind: 'payment', amount: totals.total_amount, currency,
          due_date: due_date_jalali, due_date_jalali, done: settledPayment === totals.total_amount, updated_at: now });
      }
    }
    data.invoices = data.invoices.filter(row => !sameId(row.id, invoice.id));
    data.invoices.push(invoice);
    if (source) Object.assign(source, { converted_invoice_id: invoice.id, converted_at: now, updated_at: now });
    upsertRows(db, storageKey, 'invoices', source ? [invoice, source] : [invoice], { authoritative: true });
    if (recordStock) recordTeamInvoice(data, invoice, { byOwner: !isStaff });
    const { etag } = writeWorkspaceDocument(db, storageKey, data);
    return { invoice, ...(source ? { source_quote: source } : {}), etag, nextIds: data._nextId };
  };
  return db.transaction(() => {
    const data = loadWorkspaceDocument(db, storageKey)?.data;
    const before = MONEY_ACTIONS.has(action) ? snapshotInvoiceDocs(data) : null;
    const result = run(data);
    // اگر سند در دوره قفل باشد خطا می‌دهد و همه این تراکنش، حتی شماره فاکتور، برمی‌گردد.
    if (before) finishInvoiceAction(db, storageKey, { id: actorId }, before, data);
    return result;
  }).immediate();
}

module.exports = { jalaliDayNumber, calculateInvoice, protectInvoiceRows, restoreInvoiceRows, transactInvoice,
  readWorkspaceInvoiceTemplate, restoreWorkspaceInvoiceTemplate };
