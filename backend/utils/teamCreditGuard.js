'use strict';

// سقف اعتبار مشتری را فقط صاحب حساب یا همکاری با دسترسی «تعیین سقف اعتبار مشتری» عوض می‌کند، و استثنای «با مسئولیت مدیر»
// روی فروش فقط کار صاحب حساب است. بقیه ذخیره همکار رد نمی‌شود؛ همین دو فیلد به مقدار ثبت‌شده برمی‌گردند.
function keepField(row, old, key) {
  if (JSON.stringify(row?.[key]) === JSON.stringify(old?.[key])) return row;
  const out = { ...row };
  if (old?.[key] === undefined) delete out[key];
  else out[key] = old[key];
  return out;
}

function restore(previousData, data, collection, fix) {
  if (!Array.isArray(data[collection])) return;
  const stored = new Map((previousData?.[collection] || []).filter(row => row?.id != null).map(row => [String(row.id), row]));
  data[collection] = data[collection].map(row => row && fix(row, stored.get(String(row.id))));
}

function keepOwnerCredit(previousData, data, permissions) {
  if (!data || typeof data !== 'object') return data;
  if (!(Array.isArray(permissions) && permissions.includes('credit_limit'))) {
    restore(previousData, data, 'students', (row, old) => {
      const kept = keepField(row, old, 'credit_limit');
      // زمان ویرایش ردشده هم نباید بماند، وگرنه در ادغام بعدی از ویرایش مدیر جلو می‌زند.
      const times = row.field_times && keepField(row.field_times, old?.field_times, 'credit_limit');
      return times === row.field_times ? kept : { ...kept, field_times: times };
    });
  }
  restore(previousData, data, 'packages', (row, old) => keepField(row, old, 'credit_override'));
  return data;
}

module.exports = { keepOwnerCredit };
