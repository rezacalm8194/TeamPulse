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

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { paymentAllocationParts, paymentInvoiceShare, detachPaymentInvoice };
}
