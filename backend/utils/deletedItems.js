const TOMBSTONE_COLLECTIONS = [
  'students',
  'packages',
  'invoices',
  'purchases',
  'payments',
  'sessions',
  'wallet_tx',
  'reminders',
  'topics',
  'key_events',
  'staff',
  'staff_payments',
  'staff_reminders',
  'staff_adjustments',
  'staff_monthly',
  'staff_role_entries',
  'partner_jobs',
  // Finance rows: a stale device must not bring back a deleted expense or
  // shared account and silently change the totals.
  'loans',
  'assets',
  'register_closings',
  'expenses',
  'families',
  // Knowledge-center parts are synced as whole arrays (not 200-row pages).
  // Track explicit deletes so a stale empty cache cannot wipe them silently.
  'instructions',
  'guide_categories',
  'guide_items',
  'case_forms',
];

// Knowledge collections are small (often <10 rows), so the generic
// >=10-row destructive heuristics never catch a stale wipe of them.
const KNOWLEDGE_DELETE_COLLECTIONS = [
  'instructions',
  'guide_categories',
  'guide_items',
  'case_forms',
];

// مجموعه‌های کوچکی که حذفشان باید نام برده شود: حذف نام‌برده همیشه پذیرفته می‌شود و خالی شدن بی‌نام رد.
const EXPLICIT_DELETE_COLLECTIONS = [...KNOWLEDGE_DELETE_COLLECTIONS, 'assets', 'partner_jobs', 'register_closings'];

// These collections are served in pages of 200. A client that only loaded the
// first page still sends a shorter array; missing ids are not user deletions.
const PAGINATED_COLLECTIONS = [
  'invoices',
  'students',
  'sessions',
  'payments',
  'packages',
  'purchases',
  'families',
  'reminders',
  'loans',
  'assets',
  'register_closings',
  'expenses',
  'wallet_tx',
  // Staff is loaded as a workspace part, not a 200-row page. Treat it the same
  // so an unloaded empty array is not inferred as "delete everyone".
  'staff',
  'staff_payments',
  'staff_reminders',
  'staff_adjustments',
  'staff_monthly',
  'staff_role_entries',
  'partner_jobs',
];

const MAX_TOMBSTONES_PER_COLLECTION = 4000;

function cloneTombstoneMap(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const next = {};
  Object.entries(value).forEach(([id, deletedAt]) => {
    if (id == null || id === '') return;
    next[String(id)] = deletedAt || '';
  });
  return next;
}

function mergeDeletedItemMaps(previous, incoming) {
  const merged = {};
  const keys = new Set([
    ...Object.keys(previous && typeof previous === 'object' ? previous : {}),
    ...Object.keys(incoming && typeof incoming === 'object' ? incoming : {}),
  ]);
  keys.forEach(key => {
    const prevCol = previous?.[key] && typeof previous[key] === 'object' ? previous[key] : {};
    const nextCol = incoming?.[key] && typeof incoming[key] === 'object' ? incoming[key] : {};
    const col = cloneTombstoneMap(prevCol);
    // The earliest known deletion time wins. With "newest wins", a device
    // that re-stamps an existing tombstone with "now" changed the stored
    // value on every sync and every other device pulled and re-sent it
    // (seen 2026-11-24: 937 todo tombstones re-stamped every ~30 s).
    Object.entries(cloneTombstoneMap(nextCol)).forEach(([id, deletedAt]) => {
      const prevAt = col[id] || '';
      if (!prevAt || (deletedAt && String(deletedAt) < String(prevAt))) col[id] = deletedAt || prevAt;
    });
    merged[key] = col;
  });
  return merged;
}

function collectionIds(data, key) {
  return (Array.isArray(data?.[key]) ? data[key] : [])
    .filter(item => item && item.id != null)
    .map(item => String(item.id));
}

function capTombstones(map) {
  const entries = Object.entries(map || {});
  if (entries.length <= MAX_TOMBSTONES_PER_COLLECTION) return map || {};
  entries.sort((a, b) => String(a[1] || '').localeCompare(String(b[1] || '')));
  return Object.fromEntries(entries.slice(entries.length - MAX_TOMBSTONES_PER_COLLECTION));
}

function filterCollectionByTombstones(items, tombstones) {
  if (!Array.isArray(items) || !tombstones || typeof tombstones !== 'object') return items;
  return items.filter(item => (
    !item || item.id == null || !Object.prototype.hasOwnProperty.call(tombstones, String(item.id))
  ));
}

function resurrectPresentIds(tombstones, nextData, removedByRestore) {
  TOMBSTONE_COLLECTIONS.concat(PAGINATED_COLLECTIONS).forEach(key => {
    if (!Array.isArray(nextData?.[key]) || !tombstones[key]) return;
    collectionIds(nextData, key).forEach(id => {
      if (!removedByRestore || !Object.hasOwn(removedByRestore, `${key}|${id}`)) delete tombstones[key][id];
    });
  });
}

function retainUnsentPaginatedRows(previousData, nextData) {
  if (!nextData || typeof nextData !== 'object') return nextData;
  PAGINATED_COLLECTIONS.forEach(key => {
    if (!Array.isArray(nextData[key]) || !Array.isArray(previousData?.[key])) return;
    const tombstones = nextData._deletedItems?.[key] && typeof nextData._deletedItems[key] === 'object'
      ? nextData._deletedItems[key]
      : {};
    const nextIds = new Set(collectionIds(nextData, key));
    const extras = previousData[key].filter(item => {
      if (!item || item.id == null) return false;
      const id = String(item.id);
      if (nextIds.has(id)) return false;
      return !Object.prototype.hasOwnProperty.call(tombstones, id);
    });
    if (extras.length) nextData[key] = nextData[key].concat(extras);
  });
  return nextData;
}

function mergeAndApplyDeletedItems(previousData, nextData, {
  inferRemovals = true,
  resurrectPresent = false,
  // خود این سند یک بازگردانی است، نه ارسال معمولی یک دستگاه.
  isRestore = false,
} = {}) {
  if (!nextData || typeof nextData !== 'object') return nextData;
  if (Array.isArray(previousData?.loans)) {
    const { mergeLoanRows } = require('./documentPatch');
    const loans = new Map(previousData.loans.map(row => [String(row.id), row]));
    for (const row of nextData.loans || []) {
      const old = loans.get(String(row.id));
      loans.set(String(row.id), old ? mergeLoanRows(old, row) : row);
    }
    nextData.loans = [...loans.values()];
  }
  // سهم و امتیاز همکار: ارسال کامل یک دستگاه هم فیلدهای تازه‌ترِ دستگاه دیگر را پاک نمی‌کند.
  if (!isRestore && Array.isArray(previousData?.partner_jobs) && Array.isArray(nextData.partner_jobs)) {
    const { mergePartnerJob } = require('../../app-allocations');
    const stored = new Map(previousData.partner_jobs.map(row => [String(row?.id), row]));
    nextData.partner_jobs = nextData.partner_jobs.map(row => (row && stored.has(String(row.id)) ? mergePartnerJob(stored.get(String(row.id)), row) : row));
  }
  // پیش از ادغام پاک می‌شود، چون در ادغام زمان قدیمی‌تر می‌ماند و حذف تازه کاربر گم می‌شد.
  if (previousData?._restoredItems) {
    const revived = { ...previousData._restoredItems };
    for (const [name, at] of Object.entries(nextData._restoredItems || {})) if (!revived[name] || at > revived[name]) revived[name] = at;
    nextData._restoredItems = revived;
    dropRevivedTombstones(nextData._deletedItems, nextData._restoredItems);
  }
  if (!isRestore) keepRevivedRows(previousData, nextData);
  const tombstones = mergeDeletedItemMaps(previousData?._deletedItems, nextData._deletedItems);
  // ارسال اجباری دستگاهی که داده پیش از بازگردانی را دارد، ردیف‌های کنار رفته را برنمی‌گرداند.
  if (resurrectPresent) resurrectPresentIds(tombstones, nextData, isRestore ? null : previousData?._deletedItems?.selective_replace);
  if (inferRemovals) {
    const now = new Date().toISOString();
    TOMBSTONE_COLLECTIONS.forEach(key => {
      // Paginated business collections are often sent as a first page. Never
      // treat the unloaded remainder as a user delete.
      if (PAGINATED_COLLECTIONS.includes(key)) return;
      // A missing key means the client did not send this collection (partial
      // pagination / unloaded part), not that every row was deleted.
      if (!Array.isArray(nextData[key])) return;
      const previousIds = collectionIds(previousData, key);
      const nextIds = new Set(collectionIds(nextData, key));
      const missing = previousIds.filter(id => !nextIds.has(id));
      if (previousIds.length >= 10 && missing.length > Math.max(5, Math.ceil(previousIds.length * 0.1))) return;
      missing.forEach(id => {
        tombstones[key] = tombstones[key] || {};
        if (!tombstones[key][id]) tombstones[key][id] = now;
      });
    });
  }
  TOMBSTONE_COLLECTIONS.forEach(key => {
    const blocked = tombstones[key] || {};
    if (Array.isArray(nextData[key])) {
      nextData[key] = filterCollectionByTombstones(nextData[key], blocked);
    }
    if (blocked && Object.keys(blocked).length) tombstones[key] = capTombstones(blocked);
  });
  if (tombstones.selective_replace) tombstones.selective_replace = capNamedRows(tombstones.selective_replace);
  nextData._deletedItems = tombstones;
  return retainUnsentPaginatedRows(previousData, nextData);
}

const DESTRUCTIVE_COUNT_KEYS = [
  'students', 'packages', 'payments', 'sessions', 'expenses', 'families',
  'todos', 'staff', 'instructions', 'team_members', 'goals', 'habits',
  'reminders', 'wallet_tx', 'purchases', 'habit_logs', 'goal_achievements', 'assets', 'partner_jobs', 'register_closings',
];
// مجموعه‌های کوچک شخصی: ۱۱ عادت و ۲۴۶ تیک (۱۴۰۵/۰۹/۱۱) با یک سند خالی پاک شد چون
// آستانه‌ی «۱۰ ردیف» برای عادت‌ها بالا بود و تیک‌ها اصلاً محافظت نداشتند.
const SMALL_WIPE_GUARD_COLLECTIONS = ['habits', 'habit_logs', 'goals', 'goal_achievements'];

function collectionLength(data, key) {
  return Array.isArray(data?.[key]) ? data[key].length : 0;
}

const STUDENT_DELETE_COLLECTIONS = ['students', 'packages', 'payments', 'purchases', 'sessions', 'wallet_tx', 'reminders', 'topics', 'key_events'];

function hasExplicitStudentDeletion(data, key, id) {
  const map = data?._deletedItems?.[key];
  return STUDENT_DELETE_COLLECTIONS.includes(key) && map && !Array.isArray(map)
    && Object.prototype.hasOwnProperty.call(map, String(id));
}

function hasExplicitKnowledgeDeletion(data, key, id) {
  const map = data?._deletedItems?.[key];
  return EXPLICIT_DELETE_COLLECTIONS.includes(key) && map && !Array.isArray(map)
    && Object.prototype.hasOwnProperty.call(map, String(id));
}

const FINANCE_IMPORT_DELETE_COLLECTIONS = ['expenses', 'payments', 'reminders', 'students', 'packages', 'purchases', 'wallet_tx'];

function hasExplicitFinanceImportDeletion(data, key, row) {
  if (!FINANCE_IMPORT_DELETE_COLLECTIONS.includes(key)) return false;
  const map = data?._deletedItems?.[key];
  return row?.import_source === 'excel_finance' && !!row.import_batch_id &&
    map && !Array.isArray(map) && Object.hasOwn(map, String(row.id));
}

// برگرداندن ورود اکسل کالا یا پرسنلی که با ورود/انتقال گروهی ساخته شده (فقط ردیف‌هایی که خود ورود ساخته و کلاینت صریحاً حذفشان را ثبت کرده).
function hasExplicitCatalogImportDeletion(data, key, row) {
  const imported = ['package_types', 'staff'].includes(key) ? !!row?.import_batch
    : key === 'stock_moves' && row?.ref_type === 'excel_import';
  const map = data?._deletedItems?.[key];
  return imported && map && !Array.isArray(map) && Object.hasOwn(map, String(row.id));
}

// «انتقال انتخابی از فایل پشتیبان» در حالت جایگزینی: مدیر دو بار تأیید کرده و کلاینت تک‌تک ردیف‌های حذف‌شده را نام برده است.
const SELECTIVE_REPLACE_COLLECTIONS = ['families', 'expenses', 'expense_reminders', 'package_types', 'staff', 'staff_roles', 'todos', 'goals', 'habits', 'habit_logs', 'financial_accounts', 'invoices', 'assets'];

function hasExplicitSelectiveReplace(data, key, id) {
  const map = data?._deletedItems?.selective_replace;
  return SELECTIVE_REPLACE_COLLECTIONS.includes(key) && map && typeof map === 'object' && !Array.isArray(map)
    && Object.hasOwn(map, `${key}|${id}`);
}

// بازگشت به نسخه قبلی باید روی همه دستگاه‌ها همان نتیجه را بدهد. دستگاهی که داده قبل از برگرداندن را دارد:
// ۱) حذف‌های قدیمی را دوباره می‌فرستاد و ردیف‌های برگشته را پاک می‌کرد؛ این ردیف‌ها در _restoredItems نام برده می‌شوند.
// ۲) ردیف‌هایی را که در نسخه برگشته نیستند دوباره می‌آورد؛ برای آن‌ها نشانه حذف گذاشته می‌شود.
function settleRestoredVersion(current, restored, now = new Date().toISOString()) {
  const deleted = { ...(restored._deletedItems || {}) };
  const named = { ...deleted.selective_replace };
  const nextIds = { ...restored._nextId };
  for (const [key, rows] of Object.entries(current || {})) {
    if (!Array.isArray(rows) || !Array.isArray(restored[key] ?? [])) continue;
    const kept = new Set((restored[key] || []).map(row => String(row?.id)));
    const gone = { ...deleted[key] };
    let found = false;
    for (const row of rows) {
      // شناسه تیک عادت از عادت و روز ساخته می‌شود؛ با نشانه حذف، تیک دوباره همان روز هم ناپدید می‌شد.
      if (row?.id == null || kept.has(String(row.id)) || (key === 'habit_logs' && !row.backup_ref)) continue;
      gone[row.id] = named[`${key}|${row.id}`] = now;
      found = true;
    }
    if (found) Object.assign(deleted, { [key]: gone, selective_replace: named });
  }
  // شماره ردیف حذف‌شده دوباره به ردیف تازه داده نشود، وگرنه ردیف تازه هم حذف‌شده حساب می‌شود.
  for (const [key, next] of Object.entries(current?._nextId || {})) nextIds[key] = Math.max(Number(next) || 0, Number(nextIds[key]) || 0);
  if (Object.keys(nextIds).length) restored._nextId = nextIds;
  restored._deletedItems = deleted;
  return reviveRestoredRows(current, restored, now);
}

// فقط بخش ۱. فایل پشتیبانی که کاربر وارد می‌کند شاید کامل نباشد، پس نبودن یک ردیف در آن به معنی حذف نیست.
function reviveRestoredRows(current, restored, now = new Date().toISOString()) {
  const revived = { ...(current?._restoredItems || {}) };
  const marks = current?._deletedItems || {};
  for (const [key, tombstones] of Object.entries(marks)) {
    if (!Array.isArray(restored[key]) || !tombstones || typeof tombstones !== 'object') continue;
    for (const row of restored[key]) {
      const name = `${key}|${row?.id}`;
      if (row?.id == null || !Object.hasOwn(tombstones, String(row.id))) continue;
      // ساعت دستگاهی که حذف کرده شاید جلو بوده باشد.
      revived[name] = [now, String(tombstones[row.id] || ''), String(marks.selective_replace?.[name] || '')].sort().at(-1);
    }
  }
  if (Object.keys(revived).length) restored._restoredItems = capNamedRows(revived);
  dropRevivedTombstones(restored._deletedItems, restored._restoredItems);
  return restored;
}

// نام‌ها «بخش|شناسه» هستند؛ سقف برای هر بخش جداست تا بخش بزرگ جای بقیه را نگیرد.
function capNamedRows(map) {
  const groups = {};
  for (const [name, at] of Object.entries(map || {})) (groups[name.slice(0, name.indexOf('|'))] ||= {})[name] = at;
  return Object.assign({}, ...Object.values(groups).map(capTombstones));
}

function dropRevivedTombstones(deletedItems, revived) {
  for (const [name, at] of Object.entries(revived || {})) {
    const cut = name.indexOf('|'), key = name.slice(0, cut), id = name.slice(cut + 1);
    if (deletedItems?.[key]?.[id] && deletedItems[key][id] <= at) delete deletedItems[key][id];
    if (deletedItems?.selective_replace?.[name] && deletedItems.selective_replace[name] <= at) delete deletedItems.selective_replace[name];
  }
  return deletedItems;
}

// دستگاهی که خبر برگرداندن نسخه را هنوز ندارد، حذف قدیمی را دوباره می‌فرستد؛ آن حذف نادیده گرفته می‌شود.
function withoutStaleDeletes(patch, revived) {
  if (!revived || !Object.keys(revived).length) return patch;
  const collections = Object.fromEntries(Object.entries(patch.collections || {}).map(([key, change]) => [key, !Array.isArray(change?.delete) ? change
    : { ...change, delete: change.delete.filter(id => {
      const at = revived[`${key}|${id}`];
      return !at || String(patch.scalars?._deletedItems?.[key]?.[id] || '') > at;
    }) }]));
  return { ...patch, collections };
}

// سند کامل از دستگاهی که خبر برگرداندن را ندارد: نبودن ردیف برگشته، بدون زمان حذف تازه، حذف حساب نمی‌شود.
// کارها قاعده ادغام خودشان را دارند.
function keepRevivedRows(previousData, nextData) {
  const names = new Map();
  for (const name of Object.keys(previousData?._restoredItems || {})) {
    const cut = name.indexOf('|'), key = name.slice(0, cut), id = name.slice(cut + 1);
    if (key === 'todos' || !Array.isArray(nextData[key]) || !Array.isArray(previousData[key]) || nextData._deletedItems?.[key]?.[id]) continue;
    names.set(key, (names.get(key) || new Set()).add(id));
  }
  for (const [key, ids] of names) {
    const have = new Set(collectionIds(nextData, key));
    const back = previousData[key].filter(row => row?.id != null && ids.has(String(row.id)) && !have.has(String(row.id)));
    if (back.length) nextData[key] = nextData[key].concat(back);
  }
}

function countWithoutExplicitStudentDeletes(previousData, nextData, key) {
  return (Array.isArray(previousData?.[key]) ? previousData[key] : [])
    .filter(row => !hasExplicitStudentDeletion(nextData, key, row?.id) && !hasExplicitKnowledgeDeletion(nextData, key, row?.id)
      && !hasExplicitFinanceImportDeletion(nextData, key, row) && !hasExplicitCatalogImportDeletion(nextData, key, row)
      && !hasExplicitSelectiveReplace(nextData, key, row?.id)).length;
}

function looksLikeDestructiveCollectionOverwrite(previousData, nextData) {
  if (!previousData || !nextData) return false;
  return DESTRUCTIVE_COUNT_KEYS.some(key => {
    if (!Object.prototype.hasOwnProperty.call(nextData, key) || !Array.isArray(nextData[key])) return false;
    const prev = countWithoutExplicitStudentDeletes(previousData, nextData, key);
    const next = collectionLength(nextData, key);
    // Knowledge parts are tiny (often 1-9 rows): any unexplained wipe to
    // empty is a stale cache, not a user action. Explicit deletes (which the
    // client stamps into _deletedItems) are already subtracted above.
    if ((EXPLICIT_DELETE_COLLECTIONS.includes(key) || SMALL_WIPE_GUARD_COLLECTIONS.includes(key))
      && key in nextData && Array.isArray(nextData[key])) {
      if (prev >= 3 && next === 0) return true;
    }
    if (prev >= 10 && next === 0) return true;
    return prev >= 20 && next < Math.ceil(prev * 0.5);
  });
}

function looksLikeDestructiveOverwrite(previousData, nextData) {
  const previousCount = DESTRUCTIVE_COUNT_KEYS.reduce((sum, key) => sum + countWithoutExplicitStudentDeletes(previousData, nextData, key), 0);
  const nextCount = DESTRUCTIVE_COUNT_KEYS.reduce((sum, key) => sum + collectionLength(nextData, key), 0);
  if (previousCount < 3) return false;
  if (nextCount === 0) return true;
  return previousCount >= 10 && nextCount < Math.ceil(previousCount * 0.1);
}

function stampPatchDeletesAsTombstones(data, patch) {
  if (!data || typeof data !== 'object') return data;
  const collections = patch?.collections && typeof patch.collections === 'object' ? patch.collections : {};
  const now = new Date().toISOString();
  data._deletedItems = data._deletedItems && typeof data._deletedItems === 'object' && !Array.isArray(data._deletedItems)
    ? data._deletedItems
    : {};
  Object.entries(collections).forEach(([key, change]) => {
    const deletes = Array.isArray(change?.delete) ? change.delete : [];
    if (!deletes.length) return;
    const col = data._deletedItems[key] && typeof data._deletedItems[key] === 'object' && !Array.isArray(data._deletedItems[key])
      ? data._deletedItems[key]
      : {};
    deletes.forEach(id => {
      if (id == null || id === '') return;
      const sid = String(id);
      if (!col[sid]) col[sid] = now;
    });
    data._deletedItems[key] = col;
  });
  return data;
}

function patchLooksDestructive(previousData, patch) {
  const collections = patch?.collections && typeof patch.collections === 'object' ? patch.collections : {};
  return Object.keys(collections).some(key => {
    const change = collections[key];
    const rows = ['expenses', 'package_types', 'stock_moves', 'staff'].includes(key) && change?.delete?.length
      ? new Map((previousData?.[key] || []).map(row => [String(row.id), row])) : null;
    const deletes = Array.isArray(change?.delete)
      ? change.delete.filter(id => !hasExplicitStudentDeletion(patch?.scalars, key, id) && !hasExplicitKnowledgeDeletion(patch?.scalars, key, id)
        && !hasExplicitFinanceImportDeletion(patch?.scalars, key, rows?.get(String(id)))
        && !hasExplicitCatalogImportDeletion(patch?.scalars, key, rows?.get(String(id)))
        && !hasExplicitSelectiveReplace(patch?.scalars, key, id)).length : 0;
    const prev = collectionLength(previousData, key);
    if (EXPLICIT_DELETE_COLLECTIONS.includes(key) || SMALL_WIPE_GUARD_COLLECTIONS.includes(key)) {
      if (prev >= 3 && deletes >= prev && !(Array.isArray(change?.upsert) && change.upsert.length)) return true;
    }
    if (prev >= 10 && deletes >= prev && !(Array.isArray(change?.upsert) && change.upsert.length)) return true;
    return prev >= 20 && deletes > Math.ceil(prev * 0.5);
  });
}

module.exports = {
  TOMBSTONE_COLLECTIONS,
  KNOWLEDGE_DELETE_COLLECTIONS,
  PAGINATED_COLLECTIONS,
  MAX_TOMBSTONES_PER_COLLECTION,
  mergeAndApplyDeletedItems,
  stampPatchDeletesAsTombstones,
  retainUnsentPaginatedRows,
  filterCollectionByTombstones,
  looksLikeDestructiveOverwrite,
  looksLikeDestructiveCollectionOverwrite,
  patchLooksDestructive,
  hasExplicitSelectiveReplace,
  settleRestoredVersion,
  reviveRestoredRows,
  withoutStaleDeletes,
  dropRevivedTombstones,
};
