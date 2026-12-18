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

function paymentInvoiceShare(payment, invoice) {
  if (payment.package_id != null && payment.package_id !== '') {
    return (invoice.package_ids || []).some(id => String(id) === String(payment.package_id))
      ? Number(payment.cheque?.amount ?? payment.amount) || 0 : 0;
  }
  if (String(payment.student_id) !== String(invoice.student_id)) return 0;
  return paymentAllocationParts(payment).shares.find(row => row.invoice_id === String(invoice.id))?.amount || 0;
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
    if (v >= 0 && v <= 90) {
      out.min_margin_pct = v === 0 ? 0 : (_fpHasAtMostOneDecimal(v) ? Math.round(v * 10) / 10 : v);
    }
  }
  if (typeof raw.fixed_monthly_cost === 'number' && Number.isSafeInteger(raw.fixed_monthly_cost) && raw.fixed_monthly_cost >= 0) {
    out.fixed_monthly_cost = raw.fixed_monthly_cost === 0 ? 0 : raw.fixed_monthly_cost;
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
    if (mm.invalid || mm.value < 0 || mm.value > 90) {
      return { ok: false, error: 'invalid_min_margin', field: 'min_margin_pct' };
    }
    out.min_margin_pct = mm.value === 0 ? 0 : (_fpHasAtMostOneDecimal(mm.value) ? Math.round(mm.value * 10) / 10 : mm.value);
  }

  const fc = parseIntAmount(fields.fixed_monthly_cost);
  if (!fc.empty) {
    if (fc.invalid || fc.value < 0) {
      return { ok: false, error: 'invalid_fixed_cost', field: 'fixed_monthly_cost' };
    }
    out.fixed_monthly_cost = fc.value === 0 ? 0 : fc.value;
  }

  return { ok: true, value: Object.keys(out).length ? out : undefined };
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

function shouldShowCreditCalc({ currency, mainCurrency, days, paymentMethod, mode } = {}) {
  const cur = String(currency || '').trim();
  const main = String(mainCurrency || '').trim();
  if (cur && main && cur !== main) return false;
  if (mode === 'installment') return true;
  const method = String(paymentMethod || '').trim().toLowerCase();
  if (method === 'چک' || method === 'cheque' || method === 'check') return true;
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

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    paymentAllocationParts,
    paymentInvoiceShare,
    detachPaymentInvoice,
    sanitizeFinancePolicy,
    stripFinancePolicyForStaff,
    parseFinancePolicyInput,
    creditRoundStep,
    roundUpToStep,
    shouldShowCreditCalc,
    calculateDeferredSale,
    calculateInstallmentPlan,
    formatInstallmentPlanText,
  };
}
