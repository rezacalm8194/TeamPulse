'use strict';

// Each device sends the customer row with its own idea of the wallet balance, so two devices
// (or one offline phone) used to overwrite each other's balance while both transactions stayed.
// The server owns the balance: it starts from the stored one and applies only the transactions
// this save really adds, edits or deletes. The balance inside an incoming customer row is ignored.

const amount = value => Number(value) || 0;
const round = value => Math.round(value * 100) / 100;
const byId = rows => new Map((Array.isArray(rows) ? rows : [])
  .filter(row => row && row.id != null).map(row => [String(row.id), row]));

function newerStamp(...rows) {
  const last = Math.max(0, ...rows.map(row => Date.parse(row?.updated_at || row?.created_at || '') || 0));
  return new Date(Math.max(Date.now(), last + 1)).toISOString();
}

// Returns true when a stored transaction was removed: the caller must then write wallet_tx as a
// whole, otherwise the deleted row would stay in the store and be subtracted again next time.
function settleWallets(previous, next) {
  if (!next || !Array.isArray(next.students)) return false;
  const before = byId(previous?.wallet_tx);
  const after = byId(next.wallet_tx);
  const change = new Map();
  const total = new Map();
  const add = (map, id, value) => map.set(String(id), (map.get(String(id)) || 0) + value);

  for (const [id, tx] of after) {
    if (tx.student_id == null) continue;
    add(total, tx.student_id, amount(tx.delta));
    add(change, tx.student_id, amount(tx.delta) - amount(before.get(id)?.delta));
  }
  let removed = false;
  if (Array.isArray(next.wallet_tx)) {
    const deleted = next._deletedItems?.wallet_tx || {};
    for (const [id, tx] of before) {
      if (after.has(id) || !Object.prototype.hasOwnProperty.call(deleted, id)) continue;
      removed = true;
      if (tx.student_id != null) add(change, tx.student_id, -amount(tx.delta));
    }
  }

  const stored = byId(previous?.students);
  next.students = next.students.map(row => {
    if (!row || row.id == null) return row;
    const id = String(row.id);
    const old = stored.get(id);
    // A new customer: wallet_base is the balance without any transaction, so a transaction that
    // arrives in a later request is not counted twice.
    const wallet = round(old
      ? amount(old.wallet) + (change.get(id) || 0)
      : row.wallet_base == null ? amount(row.wallet) : amount(row.wallet_base) + (total.get(id) || 0));
    if (round(amount(row.wallet)) === wallet) return row;
    return { ...row, wallet, updated_at: newerStamp(row, old) };
  });
  return removed;
}

module.exports = { settleWallets };
