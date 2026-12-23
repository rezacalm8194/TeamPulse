'use strict';

// Two people can edit different fields of one customer at the same time. Rows used to be compared
// as a whole, so the later save erased the earlier one. Every edit now records when each field
// changed (field_times, server clock) and the two copies are merged field by field.
// app.js has the same function (_mergeStudentRows); student-field-merge.test.js keeps them equal.

const MAX_AHEAD_MS = 60 * 1000;

function mergeStudentRows(first, second) {
  if (!first || !second) return first || second;
  const time = row => Date.parse(row.updated_at || row.created_at || '') || 0;
  const newer = time(second) >= time(first) ? second : first;
  const older = newer === second ? first : second;
  const newTimes = newer.field_times || {};
  const oldTimes = older.field_times || {};
  const out = { ...newer };
  const times = { ...oldTimes, ...newTimes };
  const extra = { ...(newer.archive_data || {}) };
  let extraChanged = false;
  for (const key of Object.keys(oldTimes)) {
    if (!((Number(oldTimes[key]) || 0) > (Number(newTimes[key]) || 0))) continue;
    times[key] = oldTimes[key];
    if (key.startsWith('archive_data.')) {
      const name = key.slice(13);
      extra[name] = older.archive_data?.[name] ?? '';
      extraChanged = true;
    } else if (older[key] === undefined) delete out[key];
    else out[key] = older[key];
  }
  if (extraChanged) out.archive_data = extra;
  if (Object.keys(times).length) out.field_times = times;
  // Contact history is only ever added to: keep the entries of both copies.
  const history = [newer.contact_history, older.contact_history].map(list => Array.isArray(list) ? list : []);
  const entryKey = entry => [entry?.at, entry?.type, entry?.result, entry?.note].join('|');
  const known = new Set(history[0].map(entryKey));
  const missing = history[1].filter(entry => !known.has(entryKey(entry)));
  if (missing.length) {
    out.contact_history = [...history[0], ...missing]
      .sort((a, b) => String(b?.at || '').localeCompare(String(a?.at || '')));
  }
  const plain = row => JSON.stringify(Object.keys(row).sort().map(key =>
    [key, key === 'field_times' || key === 'archive_data' ? Object.entries(row[key] || {}).sort() : row[key]]));
  if (plain(out) === plain(newer)) return newer;
  // Newer than both copies, so every device takes the merged row.
  out.updated_at = new Date(Math.max(time(newer), time(older)) + 1).toISOString();
  return out;
}

// A device with a clock ahead of the server must not block later edits of the same field.
function clampFieldTimes(row, now = Date.now()) {
  const times = row?.field_times;
  if (!times) return row;
  if (typeof times !== 'object' || Array.isArray(times)) {
    const { field_times: _drop, ...rest } = row;
    return rest;
  }
  if (!Object.values(times).some(value => !(Number(value) <= now + MAX_AHEAD_MS))) return row;
  return { ...row, field_times: Object.fromEntries(Object.entries(times)
    .map(([key, value]) => [key, Number(value) > now ? now : Number(value) || 0])) };
}

function mergeIncomingStudent(stored, incoming) {
  const row = clampFieldTimes(incoming);
  // Very old rows have no timestamp at all: there the incoming row wins, as in every collection.
  if (stored && !stored.updated_at && !stored.created_at) return row;
  return mergeStudentRows(row, stored);
}

module.exports = { mergeStudentRows, mergeIncomingStudent, clampFieldTimes };
