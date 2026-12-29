'use strict';

// پس دادن پول به مشتری فقط با صاحب حساب است. فاکتور عمل جدای خودش را دارد (invoices.js)؛ استرداد فروش تکی یک
// «دریافت منفی» است که با ذخیره عادی می‌رسد، پس هر ذخیره همکار از اینجا می‌گذرد: استرداد تازه پذیرفته نمی‌شود و
// استرداد ثبت‌شده عوض یا حذف نمی‌شود. بقیه همان ذخیره رد نمی‌شود، وگرنه کارهای درست همکار هم گیر می‌کرد.
const isRefund = row => Number(row?.amount) < 0;
const isRefundReturn = row => row?.mode === 'refund';

function keepRows(previousData, data, key, guarded, relinkable) {
  if (!Array.isArray(data?.[key])) return;
  const stored = new Map((previousData?.[key] || []).filter(row => row?.id != null).map(row => [String(row.id), row]));
  const tombstones = data._deletedItems?.[key];
  const seen = new Set();
  const rows = [];
  for (const row of data[key]) {
    const id = String(row?.id);
    const old = stored.get(id);
    seen.add(id);
    if (old && guarded(old)) {
      // لغو یک مرجوعی دیگر، فروش را با شماره تازه برمی‌گرداند؛ فقط وصل شدن به همان شماره پذیرفته است.
      const relinked = String(row.package_id ?? '') !== String(old.package_id ?? '');
      rows.push(relinked ? { ...old, ...Object.fromEntries(relinkable.map(name => [name, row[name]])) } : old);
    } else if (!guarded(row)) rows.push(row);
    else if (old) rows.push(old);
  }
  const customersGone = data._deletedItems?.students || {};
  for (const [id, old] of stored) {
    if (seen.has(id) || !guarded(old)) continue;
    if (Object.hasOwn(customersGone, String(old.student_id))) continue; // همراه خود مشتری حذف شده
    rows.push(old);
    if (tombstones) delete tombstones[id];
  }
  data[key] = rows;
}

function keepOwnerRefunds(previousData, data) {
  if (!data || typeof data !== 'object') return data;
  keepRows(previousData, data, 'payments', isRefund, ['package_id', 'updated_at']);
  keepRows(previousData, data, 'sale_returns', isRefundReturn, ['package_id', 'updated_at']);
  return data;
}

module.exports = { keepOwnerRefunds };
