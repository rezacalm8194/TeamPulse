const { mergeIncomingStudent, clampFieldTimes } = require('./studentMerge');
const { mergePartnerJob } = require('../../app-allocations');

function mergeLoanRows(previous, incoming) {
  const latest = Date.parse(incoming.updated_at) >= Date.parse(previous.updated_at) ? incoming : previous;
  const payments = new Map();
  for (const payment of [...(previous.payments || []), ...(incoming.payments || [])]) {
    const number = Number(payment.installment_no);
    const old = payments.get(number);
    if (!old || String(payment.created_at) + payment.id < String(old.created_at) + old.id) {
      payments.set(number, payment);
    }
  }
  const history = [...payments.values()].sort((a, b) => a.installment_no - b.installment_no);
  const settled = Number(latest.paid_before_count || 0) + history.length >= Number(latest.total_installments);
  const furthest = (previous.payments || []).length > (incoming.payments || []).length ? previous : incoming;
  return { ...latest, payments: history, status: settled ? 'settled' : 'active',
    next_due_date: history.length > (latest.payments || []).length ? furthest.next_due_date : latest.next_due_date };
}

const SERVER_OWNED_KEYS = new Set([
  '_gdrive_token',
  '_gdrive_token_expiry',
  '_gcal_token',
  '_gcal_token_expiry',
  '_todoTombstones',
  '_workspaceId',
  '_deletedTodoIds',
  '_metaKeys',
]);

const MAX_PATCH_COLLECTIONS = 80;
const MAX_PATCH_ITEMS_PER_COLLECTION = 20000;

function isIdCollection(value) {
  if (!Array.isArray(value) || !value.length) return Array.isArray(value);
  return value.every(item => item == null || (typeof item === 'object' && item.id != null));
}

function isAllowedScalarKey(key) {
  return typeof key === 'string' && key.length && !SERVER_OWNED_KEYS.has(key);
}

function normalizeIdList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(id => String(id)).filter(Boolean))];
}

function rowTimestamp(row) {
  return Date.parse(row?.updated_at || row?.created_at || row?.logged_at || '') || 0;
}

function incomingIsNotNewer(existing, incoming) {
  const prevTs = rowTimestamp(existing);
  const nextTs = rowTimestamp(incoming);
  if (!nextTs) return prevTs > 0;
  if (!prevTs) return false;
  return nextTs <= prevTs;
}

function applyCollectionChange(previousItems, change = {}, collection = '') {
  const deleted = new Set(normalizeIdList(change.delete));
  const upserts = Array.isArray(change.upsert) ? change.upsert : [];
  if (deleted.size > MAX_PATCH_ITEMS_PER_COLLECTION || upserts.length > MAX_PATCH_ITEMS_PER_COLLECTION) {
    const error = new Error('patch_too_large');
    error.code = 'patch_too_large';
    throw error;
  }
  const next = (Array.isArray(previousItems) ? previousItems : []).filter(item => {
    if (item == null || item.id == null) return !deleted.size;
    return !deleted.has(String(item.id));
  });
  upserts.forEach(item => {
    if (!item || typeof item !== 'object' || item.id == null) return;
    const id = String(item.id);
    const index = next.findIndex(row => String(row?.id) === id);
    if (collection === 'loans' && index >= 0) {
      next[index] = mergeLoanRows(next[index], item);
    } else if (collection === 'partner_jobs' && index >= 0) {
      next[index] = mergePartnerJob(next[index], item);
    } else if (collection === 'students') {
      if (index >= 0) next[index] = mergeIncomingStudent(next[index], item);
      else next.push(clampFieldTimes(item));
    } else if (index >= 0) {
      if (incomingIsNotNewer(next[index], item)) return;
      next[index] = item;
    } else next.push(item);
  });
  return next;
}

// The client names the settings it really changed; every other key keeps the server's
// value, so a device with old settings cannot erase what another device saved.
function mergeMetaKeys(previousMeta, incomingMeta, keys) {
  const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
  if (!Array.isArray(keys) || !isObject(previousMeta) || !isObject(incomingMeta)) return incomingMeta;
  const merged = new Map(Object.entries(previousMeta));
  keys.slice(0, 500).map(String).forEach(key => {
    if (Object.prototype.hasOwnProperty.call(incomingMeta, key)) merged.set(key, incomingMeta[key]);
    else merged.delete(key);
  });
  return Object.fromEntries(merged);
}

function applyDocumentPatch(previousData, patch = {}) {
  const previous = previousData && typeof previousData === 'object' ? previousData : {};
  const next = { ...previous };
  const collections = patch.collections && typeof patch.collections === 'object' ? patch.collections : {};
  const keys = Object.keys(collections);
  if (keys.length > MAX_PATCH_COLLECTIONS) {
    const error = new Error('patch_too_large');
    error.code = 'patch_too_large';
    throw error;
  }
  keys.forEach(key => {
    if (!isAllowedScalarKey(key)) return;
    const change = collections[key];
    if (!change || typeof change !== 'object') return;
    const current = next[key];
    if (current != null && !Array.isArray(current) && current !== undefined) return;
    next[key] = applyCollectionChange(Array.isArray(current) ? current : [], change, key);
    // habit_logs gained stable ids (`habitId__date`) after shipping id-less.
    // A delta upsert would otherwise leave the legacy id-less row next to the
    // new one. Collapse by habit+date so the toggle stays single.
    if (key === 'habit_logs' && Array.isArray(next[key])) {
      const seen = new Map();
      next[key].forEach(row => {
        if (!row || row.habit_id == null || !row.date) return;
        if (row.id == null) row.id = String(row.habit_id) + '__' + String(row.date);
        const dedupeKey = String(row.habit_id) + '__' + String(row.date);
        const prev = seen.get(dedupeKey);
        if (!prev) { seen.set(dedupeKey, row); return; }
        const prevTs = Date.parse(prev.logged_at || '') || 0;
        const nextTs = Date.parse(row.logged_at || '') || 0;
        if (nextTs >= prevTs) seen.set(dedupeKey, row);
      });
      if (seen.size !== next[key].length) next[key] = [...seen.values()];
    }
  });
  const scalars = patch.scalars && typeof patch.scalars === 'object' ? patch.scalars : {};
  Object.keys(scalars).forEach(key => {
    if (!isAllowedScalarKey(key) || Object.prototype.hasOwnProperty.call(collections, key)) return;
    next[key] = key === 'meta' ? mergeMetaKeys(previous.meta, scalars.meta, scalars._metaKeys) : scalars[key];
  });
  return next;
}

function candidateTodosFromPatch(previousData, patch = {}) {
  const previousTodos = Array.isArray(previousData?.todos) ? previousData.todos : [];
  const change = patch.collections?.todos;
  if (!change) return previousTodos;
  return applyCollectionChange(previousTodos, change);
}

module.exports = {
  mergeLoanRows,
  SERVER_OWNED_KEYS,
  applyDocumentPatch,
  mergeMetaKeys,
  candidateTodosFromPatch,
  isIdCollection,
  isAllowedScalarKey,
  normalizeIdList,
};
