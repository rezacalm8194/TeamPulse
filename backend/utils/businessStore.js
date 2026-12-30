const { createHash } = require('crypto');

const PHASE5_COLLECTIONS = Object.freeze(['students', 'sessions', 'payments']);
const PHASE6_COLLECTIONS = Object.freeze(['packages', 'families', 'reminders', 'expenses', 'wallet_tx']);
const PHASE7_COLLECTIONS = Object.freeze(['purchases']);
const BUSINESS_COLLECTIONS = Object.freeze([...PHASE5_COLLECTIONS, ...PHASE6_COLLECTIONS, ...PHASE7_COLLECTIONS, 'invoices']);
const BUSINESS_MIGRATION_PHASE5 = 'phase5_business_rows_v1';
const BUSINESS_MIGRATION_PHASE6 = 'phase6_business_rows_v2';
const BUSINESS_MIGRATION_PHASE7 = 'phase7_business_rows_v1';
const BUSINESS_MIGRATION = BUSINESS_MIGRATION_PHASE5;

function hashText(value) {
  return createHash('sha256').update(String(value || '')).digest('hex');
}

function assertCollection(collection) {
  if (!BUSINESS_COLLECTIONS.includes(collection)) throw new Error('invalid_business_collection');
  return collection;
}

function rowId(row) {
  const value = row?.id;
  return value == null ? '' : String(value);
}

function dateKey(row, collection) {
  let raw = row?.date_jalali || row?.date || row?.created_at || '';
  if (collection === 'packages') raw = row?.start_date || row?.payment_due_date || raw;
  if (collection === 'purchases') raw = row?.date_jalali || raw;
  if (collection === 'reminders') raw = row?.due_date || row?.date_jalali || raw;
  const value = String(raw).replace(/\D/g, '').slice(0, 8);
  return Number(value) || 0;
}

// شماره با ارقام فارسی/عربی یا با فاصله و خط تیره هم پیدا شود (۱۴۰۵/۰۹/۱۹).
function phoneDigits(value) {
  const raw = String(value || '')
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  let d = raw.replace(/\D/g, '');
  const intl = /^\s*(\+|00)/.test(raw);
  // هم‌شکل با _tpPhoneCanonical در app.js: ‎+98/0098/98 و موبایل بدون صفر → 0…
  if (d.startsWith('0098')) d = d.slice(4);
  else if (d.startsWith('98') && (intl || d.length === 12)) d = d.slice(2);
  else if (intl) return d;
  if (d.length === 10 && (d.startsWith('9') || intl)) d = '0' + d;
  return d;
}
// ستون‌های اختصاصی اکسل سرنخ‌ها (archive_data) هم در جستجوی پرونده‌ها/بایگانی پیدا شوند.
function archiveDataValues(row) {
  const data = row && row.archive_data && typeof row.archive_data === 'object' ? row.archive_data : null;
  return data ? Object.values(data).map(v => String(v ?? '').trim()).filter(Boolean) : [];
}

function normalizeSearchText(str) {
  return String(str || '')
    .normalize('NFKC')
    .replace(/[يىئ]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u200B-\u200F\u2060]/g, '')
    .replace(/[ۀة]/g, 'ه')
    .replace(/[آأإٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/[۰-۹٠-٩]/g, d => {
      const fa = '۰۱۲۳۴۵۶۷۸۹';
      const ar = '٠١٢٣٤٥٦٧٨٩';
      const i = fa.indexOf(d);
      if (i >= 0) return String(i);
      const j = ar.indexOf(d);
      return j >= 0 ? String(j) : d;
    })
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function searchableText(row, collection) {
  const fieldsByCollection = {
    students: [
      row?.name, row?.lname, row?.phone, ...String(row?.phone || '').split(/[,،;\/|\n]+|\s+-\s+/).map(phoneDigits), row?.organization_name, row?.supplier_category,
      row?.customer_category, ...archiveDataValues(row),
    ],
    sessions: [row?.title, row?.note, row?.type],
    payments: [row?.note, row?.method],
    packages: [row?.note, row?.type_label],
    invoices: [row?.number, row?.customer_name, row?.description, ...(Array.isArray(row?.lines) ? row.lines.map(line => line?.name) : [])],
    purchases: [
      row?.note,
      row?.invoice_no,
      ...(Array.isArray(row?.items) ? row.items.map((it) => it?.name) : []),
    ],
    families: [row?.name],
    reminders: [row?.title, row?.text, row?.note],
    expenses: [row?.category, row?.description, row?.payment_method, row?.note],
    wallet_tx: [row?.note],
  };
  const fields = fieldsByCollection[collection] || [row?.name, row?.lname, row?.title, row?.note];
  return normalizeSearchText(fields.filter(Boolean).join(' ')).slice(0, 1200);
}

const changeColumnReady = new WeakSet();

// Server-assigned change clock. Rows carry a client `updated_at`, which can be
// missing or skewed per device; `changed_at` is stamped by the server on every
// accepted write so phones can ask "what changed since my last pull" for any
// collection, independent of page order or which screen is open.
function ensureChangeColumn(db) {
  if (changeColumnReady.has(db)) return;
  const cols = db.prepare('PRAGMA table_info(workspace_business_rows)').all();
  if (!cols.some(col => col.name === 'changed_at')) {
    db.exec('ALTER TABLE workspace_business_rows ADD COLUMN changed_at INTEGER NOT NULL DEFAULT 0');
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_workspace_business_changed
    ON workspace_business_rows(storage_key,collection_key,changed_at,row_id)`);
  reindexStudentSearchText(db);
  reindexNormalizedSearchText(db);
  changeColumnReady.add(db);
}

// یک‌بار: یکسان‌سازی search_text همه ردیف‌ها (آ/ا، ئ/ی، ؤ/و، ۀ/ة/ه، نیم‌فاصله و اعداد)
function reindexNormalizedSearchText(db) {
  const name = 'business_search_text_norm_v1';
  try {
    db.exec('CREATE TABLE IF NOT EXISTS app_migrations (name TEXT PRIMARY KEY, applied_at TEXT DEFAULT (datetime(\'now\')))');
    if (db.prepare('SELECT 1 FROM app_migrations WHERE name=?').get(name)) return;
    const rows = db.prepare('SELECT storage_key,collection_key,row_id,payload FROM workspace_business_rows').all();
    const update = db.prepare('UPDATE workspace_business_rows SET search_text=? WHERE storage_key=? AND collection_key=? AND row_id=?');
    db.transaction(() => {
      for (const r of rows) {
        let payload = null;
        try { payload = JSON.parse(r.payload); } catch (_) { continue; }
        update.run(searchableText(payload, r.collection_key), r.storage_key, r.collection_key, r.row_id);
      }
      db.prepare('INSERT OR IGNORE INTO app_migrations(name) VALUES (?)').run(name);
    })();
  } catch (e) {
    console.warn('[businessStore] normalized search reindex skipped:', e && e.message);
  }
}

// یک‌بار: search_text ردیف‌های قدیمی students با فیلدهای جدید (شماره بدون فاصله، دسته‌بندی، ستون‌های اختصاصی)
// دوباره ساخته می‌شود. ردیف‌های جدید هنگام ذخیره خودشان درست ساخته می‌شوند.
function reindexStudentSearchText(db) {
  const name = 'students_search_text_v3';
  try {
    db.exec('CREATE TABLE IF NOT EXISTS app_migrations (name TEXT PRIMARY KEY, applied_at TEXT DEFAULT (datetime(\'now\')))');
    if (db.prepare('SELECT 1 FROM app_migrations WHERE name=?').get(name)) return;
    const rows = db.prepare("SELECT storage_key,row_id,payload FROM workspace_business_rows WHERE collection_key='students'").all();
    const update = db.prepare("UPDATE workspace_business_rows SET search_text=? WHERE storage_key=? AND collection_key='students' AND row_id=?");
    db.transaction(() => {
      for (const r of rows) {
        let payload = null;
        try { payload = JSON.parse(r.payload); } catch (_) { continue; }
        update.run(searchableText(payload, 'students'), r.storage_key, r.row_id);
      }
      db.prepare('INSERT OR IGNORE INTO app_migrations(name) VALUES (?)').run(name);
    })();
  } catch (e) {
    console.warn('[businessStore] students search reindex skipped:', e && e.message);
  }
}

let lastChangeStamp = 0;
function nextChangeStamp() {
  const now = Date.now();
  lastChangeStamp = now > lastChangeStamp ? now : lastChangeStamp + 1;
  return lastChangeStamp;
}

function ensureBusinessStoreSchema(db) {
  if (changeColumnReady.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS workspace_business_rows (
      storage_key TEXT NOT NULL,
      collection_key TEXT NOT NULL,
      row_id TEXT NOT NULL,
      payload TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0,
      date_key INTEGER NOT NULL DEFAULT 0,
      search_text TEXT NOT NULL DEFAULT '',
      updated_at TEXT,
      PRIMARY KEY(storage_key,collection_key,row_id)
    );
    CREATE INDEX IF NOT EXISTS idx_workspace_business_page
      ON workspace_business_rows(storage_key,collection_key,archived,date_key,row_id);
    CREATE INDEX IF NOT EXISTS idx_workspace_business_date
      ON workspace_business_rows(storage_key,collection_key,date_key,row_id);
    CREATE TABLE IF NOT EXISTS workspace_business_state (
      storage_key TEXT NOT NULL,
      collection_key TEXT NOT NULL,
      data_hash TEXT NOT NULL,
      row_count INTEGER NOT NULL DEFAULT 0,
      archived_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY(storage_key,collection_key)
    );
    CREATE TABLE IF NOT EXISTS workspace_business_migrations (
      storage_key TEXT NOT NULL,
      collection_key TEXT NOT NULL,
      migrated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY(storage_key,collection_key)
    );
  `);
  ensureChangeColumn(db);
}

function refreshState(db, storageKey, collection) {
  assertCollection(collection);
  const rows = db.prepare(`
    SELECT row_id,payload_hash,archived FROM workspace_business_rows
    WHERE storage_key=? AND collection_key=? ORDER BY row_id
  `).all(storageKey, collection);
  const dataHash = hashText(rows.map(row => `${row.row_id}:${row.payload_hash}`).join('|'));
  const archivedCount = rows.reduce((n, row) => n + (row.archived ? 1 : 0), 0);
  db.prepare(`
    INSERT INTO workspace_business_state(storage_key,collection_key,data_hash,row_count,archived_count,updated_at)
    VALUES (?,?,?,?,?,datetime('now'))
    ON CONFLICT(storage_key,collection_key) DO UPDATE SET
      data_hash=excluded.data_hash,row_count=excluded.row_count,
      archived_count=excluded.archived_count,updated_at=datetime('now')
  `).run(storageKey, collection, dataHash, rows.length, archivedCount);
  return dataHash;
}

function collectionState(db, storageKey, collection) {
  ensureBusinessStoreSchema(db);
  assertCollection(collection);
  return db.prepare(`
    SELECT data_hash,row_count,archived_count,updated_at FROM workspace_business_state
    WHERE storage_key=? AND collection_key=?
  `).get(storageKey, collection) || null;
}

function hasMigratedCollection(db, storageKey, collection) {
  ensureBusinessStoreSchema(db);
  assertCollection(collection);
  return !!db.prepare(`
    SELECT 1 FROM workspace_business_migrations WHERE storage_key=? AND collection_key=?
  `).get(storageKey, collection);
}

function upsertRows(db, storageKey, collection, rows, { refresh = true, authoritative = false } = {}) {
  ensureBusinessStoreSchema(db);
  assertCollection(collection);
  const find = db.prepare(`
    SELECT payload,payload_hash FROM workspace_business_rows
    WHERE storage_key=? AND collection_key=? AND row_id=?
  `);
  const put = db.prepare(`
    INSERT INTO workspace_business_rows(
      storage_key,collection_key,row_id,payload,payload_hash,archived,date_key,search_text,updated_at,changed_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(storage_key,collection_key,row_id) DO UPDATE SET
      payload=excluded.payload,payload_hash=excluded.payload_hash,archived=excluded.archived,
      date_key=excluded.date_key,search_text=excluded.search_text,updated_at=excluded.updated_at,
      changed_at=excluded.changed_at
  `);
  let changed = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = rowId(row);
    if (!id) continue;
    const payload = JSON.stringify(row);
    const payloadHash = hashText(payload);
    const existing = find.get(storageKey, collection, id);
    if (existing?.payload_hash === payloadHash) continue;
    if (existing?.payload && !authoritative) {
      try {
        const prev = JSON.parse(existing.payload);
        const prevTs = Date.parse(prev?.updated_at || prev?.created_at || '') || 0;
        const nextTs = Date.parse(row?.updated_at || row?.created_at || '') || 0;
        if (prevTs && (!nextTs || nextTs <= prevTs)) continue;
      } catch (_) {}
    }
    put.run(storageKey, collection, id, payload, payloadHash, row?.archived ? 1 : 0,
      dateKey(row, collection), searchableText(row, collection), row?.updated_at || row?.created_at || null,
      nextChangeStamp());
    changed++;
  }
  if (refresh && changed) refreshState(db, storageKey, collection);
  return changed;
}

function deleteRows(db, storageKey, collection, ids, { refresh = true } = {}) {
  ensureBusinessStoreSchema(db);
  assertCollection(collection);
  const remove = db.prepare(`
    DELETE FROM workspace_business_rows WHERE storage_key=? AND collection_key=? AND row_id=?
  `);
  let changed = 0;
  for (const id of new Set((ids || []).map(String).filter(Boolean))) {
    changed += remove.run(storageKey, collection, id).changes || 0;
  }
  if (refresh && changed) refreshState(db, storageKey, collection);
  return changed;
}

function replaceRows(db, storageKey, collection, rows) {
  ensureBusinessStoreSchema(db);
  assertCollection(collection);
  return db.transaction(() => {
    db.prepare('DELETE FROM workspace_business_rows WHERE storage_key=? AND collection_key=?')
      .run(storageKey, collection);
    upsertRows(db, storageKey, collection, rows, { refresh: false });
    db.prepare(`
      INSERT OR IGNORE INTO workspace_business_migrations(storage_key,collection_key) VALUES (?,?)
    `).run(storageKey, collection);
    return refreshState(db, storageKey, collection);
  })();
}

function loadAllRows(db, storageKey, collection) {
  ensureBusinessStoreSchema(db);
  assertCollection(collection);
  return db.prepare(`
    SELECT payload FROM workspace_business_rows
    WHERE storage_key=? AND collection_key=? ORDER BY date_key,row_id
  `).all(storageKey, collection).map(row => {
    try { return JSON.parse(row.payload); } catch (_) { return null; }
  }).filter(Boolean);
}

function encodeCursor(row) {
  return Buffer.from(JSON.stringify([row.date_key, row.row_id]), 'utf8').toString('base64url');
}

function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const value = JSON.parse(Buffer.from(String(cursor), 'base64url').toString('utf8'));
    return Array.isArray(value) && value.length === 2 ? value : null;
  } catch (_) { return null; }
}

function loadRowsPage(db, storageKey, collection, options = {}) {
  ensureBusinessStoreSchema(db);
  assertCollection(collection);
  const limit = Math.min(500, Math.max(1, Number(options.limit) || 200));
  const cursor = decodeCursor(options.cursor);
  const params = [storageKey, collection];
  const where = [];
  if (options.archived != null) {
    where.push('archived=?');
    params.push(options.archived ? 1 : 0);
  }
  if (options.dateFrom) { where.push('date_key>=?'); params.push(Number(String(options.dateFrom).replace(/\D/g, '').slice(0, 8)) || 0); }
  if (options.dateTo) { where.push('date_key<=?'); params.push(Number(String(options.dateTo).replace(/\D/g, '').slice(0, 8)) || 99999999); }
  if (options.search) {
    const tokens = normalizeSearchText(String(options.search).slice(0, 100)).split(' ').filter(Boolean).slice(0, 6);
    for (const tok of tokens) {
      where.push('search_text LIKE ?');
      params.push(`%${tok}%`);
    }
  }
  if (options.studentId) { where.push("json_extract(payload,'$.student_id')=?"); params.push(String(options.studentId)); }
  const order = String(options.order || '').toLowerCase();
  const desc = order === 'desc';
  const idDesc = order === 'id_desc';
  if (cursor) {
    if (idDesc) {
      where.push('CAST(row_id AS INTEGER) < CAST(? AS INTEGER)');
      params.push(String(cursor[1]));
    } else if (desc) {
      where.push('(date_key<? OR (date_key=? AND row_id<?))');
      params.push(Number(cursor[0]) || 0, Number(cursor[0]) || 0, String(cursor[1]));
    } else {
      where.push('(date_key>? OR (date_key=? AND row_id>?))');
      params.push(Number(cursor[0]) || 0, Number(cursor[0]) || 0, String(cursor[1]));
    }
  }
  let orderSql = 'date_key ASC,row_id ASC';
  if (idDesc) orderSql = 'CAST(row_id AS INTEGER) DESC,row_id DESC';
  else if (desc) orderSql = 'date_key DESC,row_id DESC';
  const rows = db.prepare(`
    SELECT row_id,payload,date_key FROM workspace_business_rows
    WHERE storage_key=? AND collection_key=?${where.length ? ` AND ${where.join(' AND ')}` : ''}
    ORDER BY ${orderSql} LIMIT ?
  `).all(...params, limit + 1);
  const page = rows.slice(0, limit);
  return {
    items: page.map(row => { try { return JSON.parse(row.payload); } catch (_) { return null; } }).filter(Boolean),
    next_cursor: rows.length > limit && page.length ? encodeCursor(page[page.length - 1]) : null,
  };
}

// Rows written after `since` (server ms clock), oldest change first. Rows that
// predate the change clock have changed_at=0 and are covered by normal paging.
function loadChangedRows(db, storageKey, collection, options = {}) {
  ensureBusinessStoreSchema(db);
  assertCollection(collection);
  const limit = Math.min(500, Math.max(1, Number(options.limit) || 200));
  const since = Math.max(0, Number(options.since) || 0);
  const cursor = decodeCursor(options.cursor);
  const params = [storageKey, collection];
  let where = 'changed_at>?';
  params.push(since);
  if (cursor) {
    where += ' AND (changed_at>? OR (changed_at=? AND row_id>?))';
    params.push(Number(cursor[0]) || 0, Number(cursor[0]) || 0, String(cursor[1]));
  }
  const rows = db.prepare(`
    SELECT row_id,payload,changed_at FROM workspace_business_rows
    WHERE storage_key=? AND collection_key=? AND ${where}
    ORDER BY changed_at ASC,row_id ASC LIMIT ?
  `).all(...params, limit + 1);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: page.map(row => { try { return JSON.parse(row.payload); } catch (_) { return null; } }).filter(Boolean),
    next_cursor: rows.length > limit && last
      ? Buffer.from(JSON.stringify([last.changed_at, last.row_id]), 'utf8').toString('base64url')
      : null,
  };
}

function refreshWorkspaceEtag(db, storageKey) {
  const hashes = db.prepare(
    'SELECT part_key,data_hash FROM user_data_parts WHERE account_id=?'
  ).all(storageKey);
  const hasTodoState = db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='workspace_todo_state'"
  ).get();
  const todo = hasTodoState ? db.prepare(
    'SELECT data_hash FROM workspace_todo_state WHERE storage_key=?'
  ).get(storageKey) : null;
  if (todo) hashes.push({ part_key: 'todos', data_hash: todo.data_hash });
  db.prepare(`
    SELECT collection_key AS part_key,data_hash FROM workspace_business_state WHERE storage_key=?
  `).all(storageKey).forEach(row => hashes.push(row));
  const etag = hashText(hashes.sort((a, b) => a.part_key.localeCompare(b.part_key))
    .map(part => `${part.part_key}:${part.data_hash}`).join('|'));
  db.prepare('UPDATE user_data SET data_etag=? WHERE account_id=?').run(etag, storageKey);
}

function migrateCollectionParts(db, migrationName, collections) {
  ensureBusinessStoreSchema(db);
  if (db.prepare('SELECT 1 FROM app_migrations WHERE name=?').get(migrationName)) {
    return { applied: false, collections: 0, rows: 0 };
  }
  const placeholders = collections.map(() => '?').join(',');
  const parts = db.prepare(`
    SELECT account_id,part_key,data FROM user_data_parts WHERE part_key IN (${placeholders})
  `).all(...collections);
  let migratedRows = 0;
  const affected = new Set(parts.map(part => part.account_id));
  db.transaction(() => {
    for (const part of parts) {
      let rows = [];
      try { rows = JSON.parse(part.data || '[]'); } catch (_) { rows = []; }
      if (!Array.isArray(rows)) rows = [];
      replaceRows(db, part.account_id, part.part_key, rows);
      migratedRows += rows.length;
      db.prepare('DELETE FROM user_data_parts WHERE account_id=? AND part_key=?')
        .run(part.account_id, part.part_key);
    }
    for (const storageKey of affected) refreshWorkspaceEtag(db, storageKey);
    db.prepare('INSERT INTO app_migrations(name) VALUES (?)').run(migrationName);
  })();
  return { applied: true, collections: parts.length, rows: migratedRows };
}

function migrateBusinessParts(db) {
  migrateCollectionParts(db, 'invoice_business_rows_v1', ['invoices']);
  const phase5 = migrateCollectionParts(db, BUSINESS_MIGRATION_PHASE5, PHASE5_COLLECTIONS);
  const phase6 = migrateCollectionParts(db, BUSINESS_MIGRATION_PHASE6, PHASE6_COLLECTIONS);
  const phase7 = migrateCollectionParts(db, BUSINESS_MIGRATION_PHASE7, PHASE7_COLLECTIONS);
  return {
    applied: phase5.applied || phase6.applied || phase7.applied,
    collections: phase5.collections + phase6.collections + phase7.collections,
    rows: phase5.rows + phase6.rows + phase7.rows,
    phase5,
    phase6,
    phase7,
  };
}

function deleteBusinessWorkspace(db, storageKey) {
  ensureBusinessStoreSchema(db);
  db.prepare('DELETE FROM workspace_business_rows WHERE storage_key=?').run(storageKey);
  db.prepare('DELETE FROM workspace_business_state WHERE storage_key=?').run(storageKey);
  db.prepare('DELETE FROM workspace_business_migrations WHERE storage_key=?').run(storageKey);
  for (const table of ['workspace_invoice_counters', 'workspace_invoice_branding', 'workspace_invoice_logos', 'workspace_finance_audit', 'workspace_finance_lock']) {
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)) {
      db.prepare(`DELETE FROM ${table} WHERE storage_key=?`).run(storageKey);
    }
  }
}

module.exports = {
  BUSINESS_COLLECTIONS,
  PHASE5_COLLECTIONS,
  PHASE6_COLLECTIONS,
  PHASE7_COLLECTIONS,
  BUSINESS_MIGRATION,
  BUSINESS_MIGRATION_PHASE5,
  BUSINESS_MIGRATION_PHASE6,
  BUSINESS_MIGRATION_PHASE7,
  ensureBusinessStoreSchema,
  migrateBusinessParts,
  hasMigratedCollection,
  collectionState,
  loadAllRows,
  loadRowsPage,
  loadChangedRows,
  upsertRows,
  deleteRows,
  replaceRows,
  deleteBusinessWorkspace,
  normalizeSearchText,
};
