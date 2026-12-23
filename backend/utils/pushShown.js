// کدام اعلان روی کدام دستگاه نشان داده شده، تا بعد از انجام شدن کار روی همان دستگاه بسته شود.
// متن اعلان اینجا نگه داشته نمی‌شود؛ ردیف‌ها بعد از بسته شدن یا سه روز پاک می‌شوند.
const { jalaliDayKey, todoFormMissing } = require('./pushDueIndex');

const KEEP_MS = 3 * 24 * 60 * 60 * 1000;

function ensurePushShownSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS push_shown (
      endpoint TEXT NOT NULL,
      storage_key TEXT NOT NULL,
      tag TEXT NOT NULL,
      kind TEXT NOT NULL,
      item_id TEXT NOT NULL,
      occurrence TEXT NOT NULL DEFAULT '',
      shown_ms INTEGER NOT NULL,
      PRIMARY KEY (endpoint, storage_key, tag)
    );
    CREATE INDEX IF NOT EXISTS idx_push_shown_storage ON push_shown(storage_key);
  `);
}

function recordPushShown(db, endpoint, tag, shown, nowMs) {
  if (!endpoint || !tag || !shown?.storageKey || shown.itemId == null) return;
  db.prepare(`
    INSERT OR REPLACE INTO push_shown (endpoint, storage_key, tag, kind, item_id, occurrence, shown_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(endpoint, shown.storageKey, tag, shown.kind, String(shown.itemId), String(shown.occurrence || ''), nowMs);
}

const scheduledDate = todo => todo?.scheduled_date || todo?.scheduledDate || todo?.date_jalali || '';

// کار تکراری با تیک «انجام‌شده» نمی‌ماند؛ تاریخش به نوبت بعد می‌رود. عقب انداختن کار هم همین‌طور است.
function pushedItemFinished(row, data) {
  if (row.kind === 'habit') {
    if (!Array.isArray(data?.habits)) return false;
    const habit = data.habits.find(h => String(h?.id) === row.item_id);
    if (!habit || habit.archived) return true;
    const day = jalaliDayKey(row.occurrence);
    return !!day && (data.habit_logs || []).some(log =>
      log && log.done && String(log.habit_id) === row.item_id && jalaliDayKey(String(log.date || '')) === day);
  }
  if (!Array.isArray(data?.todos)) return false;
  const todo = data.todos.find(t => String(t?.id) === row.item_id);
  if (!todo || todo.done || todo.archived) return true;
  if (row.kind === 'todo-form' && !todoFormMissing(todo).length) return true;
  const shownDay = jalaliDayKey(row.occurrence);
  return !!shownDay && jalaliDayKey(scheduledDate(todo)) > shownDay;
}

function listFinishedPushes(db, storageKey, data) {
  return db.prepare('SELECT * FROM push_shown WHERE storage_key=?').all(storageKey)
    .filter(row => pushedItemFinished(row, data));
}

function forgetPushShown(db, row) {
  db.prepare('DELETE FROM push_shown WHERE endpoint=? AND storage_key=? AND tag=?').run(row.endpoint, row.storage_key, row.tag);
}

function prunePushShown(db, now) {
  return db.prepare('DELETE FROM push_shown WHERE shown_ms < ?').run(now.getTime() - KEEP_MS).changes || 0;
}

module.exports = { ensurePushShownSchema, recordPushShown, pushedItemFinished, listFinishedPushes, forgetPushShown, prunePushShown };
