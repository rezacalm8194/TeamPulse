const { createHash } = require('crypto');
const { isMainThread } = require('worker_threads');
const {
  ensureTodoStoreSchema,
  migrateTodosFromDocumentPart,
  hasMigratedTodos,
  todoState,
  loadAllTodos,
  upsertTodos,
  replaceTodos,
  deleteTodoWorkspace,
} = require('./todoStore');
const {
  BUSINESS_COLLECTIONS,
  ensureBusinessStoreSchema,
  migrateBusinessParts,
  hasMigratedCollection,
  collectionState,
  loadAllRows,
  upsertRows,
  replaceRows,
  deleteBusinessWorkspace,
} = require('./businessStore');

const SCALARS_PART = '__scalars__';
const PARTS_MARKER = '{"_layout":"parts"}';
const ADMIN_SETTINGS_ID = '__admin_settings__';

const readyDbs = new WeakSet();

function partHash(serialized) {
  return createHash('sha256').update(String(serialized || '')).digest('hex');
}

function blobEtag(serialized) {
  return partHash(serialized);
}

function documentEtagFromHashes(hashes) {
  const canonical = Object.keys(hashes || {})
    .sort()
    .map(key => `${key}:${hashes[key]}`)
    .join('|');
  return partHash(canonical);
}

function isSafePartKey(key) {
  if (key === SCALARS_PART) return true;
  return typeof key === 'string' && key.length > 0 && key.length <= 80 && /^[A-Za-z0-9_]+$/.test(key);
}

const INTERNAL_ARRAY_PARTS = new Set(['_todoTombstones', '_deletedTodoIds']);

function mergeInternalIdList(previous, incoming) {
  const ids = new Set();
  (Array.isArray(previous) ? previous : []).forEach(id => {
    if (id != null && id !== '') ids.add(String(id));
  });
  (Array.isArray(incoming) ? incoming : []).forEach(id => {
    if (id != null && id !== '') ids.add(String(id));
  });
  return [...ids];
}

function assignLoadedPart(scalars, collections, partKey, value) {
  if (partKey === SCALARS_PART) {
    if (value && typeof value === 'object' && !Array.isArray(value)) Object.assign(scalars, value);
    return;
  }
  if (INTERNAL_ARRAY_PARTS.has(partKey)) {
    scalars[partKey] = mergeInternalIdList(scalars[partKey], value);
    return;
  }
  collections[partKey] = value;
}

function parseCollectionInclude(raw) {
  if (raw == null) return null;
  const text = String(raw).trim();
  if (!text || text === '*') return null;
  const keys = [];
  const seen = new Set();
  text.split(/[,+\s]+/).forEach(part => {
    const key = String(part || '').trim();
    if (!key || key === SCALARS_PART || !isSafePartKey(key) || seen.has(key)) return;
    seen.add(key);
    keys.push(key);
  });
  return keys.length ? keys : null;
}

function isPartsMarker(raw) {
  const text = String(raw || '').trim();
  return text === PARTS_MARKER || text === '{"_layout": "parts"}';
}

function splitDocument(data) {
  const scalars = {};
  const collections = {};
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { scalars, collections };
  }
  Object.keys(data).forEach(key => {
    if (!isSafePartKey(key) && key !== SCALARS_PART) {
      scalars[key] = data[key];
      return;
    }
    if (typeof key === 'string' && key.startsWith('_') && key !== SCALARS_PART) {
      scalars[key] = data[key];
      return;
    }
    if (Array.isArray(data[key])) collections[key] = data[key];
    else scalars[key] = data[key];
  });
  return { scalars, collections };
}

function assembleDocument(scalars, collections) {
  return { ...(scalars && typeof scalars === 'object' ? scalars : {}), ...(collections || {}) };
}

// سند میزکار دوم با کلید «حساب::workspace::شناسه» ذخیره می‌شود که در accounts نیست. پایگاه‌هایی که از schema.sql
// ساخته شده‌اند روی user_data کلید خارجی داشتند و هر ذخیره میزکار دوم خطای ۵۰۰ می‌گرفت (۱۴۰۵/۱۰/۰۳).
// همه‌چیز در یک تراکنش است؛ اگر ستون ناشناخته‌ای باشد یا حتی یک ردیف فرق کند، جدول قبلی دست‌نخورده می‌ماند.
function dropUserDataForeignKey(db) {
  const linked = db.prepare("SELECT 1 FROM pragma_foreign_key_list('user_data') WHERE \"table\"='accounts'").get();
  if (!linked || db.inTransaction) return false;
  const extra = db.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='user_data' AND type IN ('index','trigger') AND sql IS NOT NULL").all();
  const columns = db.prepare("SELECT name FROM pragma_table_info('user_data') ORDER BY name").all().map(row => row.name).join();
  if (columns !== 'account_id,data,data_etag,updated_at') throw new Error('unexpected user_data columns: ' + columns);
  const count = table => db.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n;
  const enforced = Number(db.prepare('PRAGMA foreign_keys').get().foreign_keys) === 1;
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`
        CREATE TABLE user_data_rebuilt (
          account_id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          data_etag TEXT,
          updated_at TEXT DEFAULT (datetime('now'))
        );
        INSERT INTO user_data_rebuilt (account_id,data,data_etag,updated_at)
          SELECT account_id,data,data_etag,updated_at FROM user_data;
      `);
      const changed = db.prepare(`SELECT 1 FROM user_data o LEFT JOIN user_data_rebuilt n ON n.account_id IS o.account_id
        WHERE n.data IS NOT o.data OR n.data_etag IS NOT o.data_etag OR n.updated_at IS NOT o.updated_at LIMIT 1`).get();
      if (changed || count('user_data') !== count('user_data_rebuilt')) throw new Error('user_data copy mismatch');
      db.exec('DROP TABLE user_data; ALTER TABLE user_data_rebuilt RENAME TO user_data;');
      extra.forEach(row => db.exec(row.sql));
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    if (enforced) db.exec('PRAGMA foreign_keys = ON');
  }
  return true;
}

function ensureDocumentStoreSchema(db) {
  if (readyDbs.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_data (
      account_id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      data_etag TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS user_data_parts (
      account_id TEXT NOT NULL,
      part_key TEXT NOT NULL,
      data TEXT NOT NULL,
      data_hash TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (account_id, part_key)
    );
    CREATE INDEX IF NOT EXISTS idx_user_data_parts_account
      ON user_data_parts(account_id);
  `);
  try {
    const cols = db.prepare('PRAGMA table_info(user_data)').all();
    if (cols.length && !cols.some(col => col.name === 'data_etag')) {
      db.exec('ALTER TABLE user_data ADD COLUMN data_etag TEXT');
    }
  } catch (_) { /* user_data may not exist in isolated unit tests */ }
  try { dropUserDataForeignKey(db); }
  catch (error) { console.error('[documentStore] user_data foreign key kept:', error.message); }
  ensureTodoStoreSchema(db);
  migrateTodosFromDocumentPart(db);
  ensureBusinessStoreSchema(db);
  migrateBusinessParts(db);
  readyDbs.add(db);
}

function parsePartValue(partKey, raw) {
  try {
    const parsed = JSON.parse(raw || (partKey === SCALARS_PART ? '{}' : '[]'));
    if (partKey === SCALARS_PART) {
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    }
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return partKey === SCALARS_PART ? {} : [];
  }
}

function loadPartHashes(db, accountId) {
  ensureDocumentStoreSchema(db);
  const rows = db.prepare(
    'SELECT part_key, data_hash FROM user_data_parts WHERE account_id=?'
  ).all(accountId);
  const hashes = {};
  rows.forEach(row => { hashes[row.part_key] = row.data_hash; });
  const todoMeta = todoState(db, accountId);
  if (todoMeta) hashes.todos = todoMeta.data_hash;
  BUSINESS_COLLECTIONS.forEach(key => {
    const state = collectionState(db, accountId, key);
    if (state) hashes[key] = state.data_hash;
  });
  return hashes;
}

// Everything the task list of a device depends on: the tasks, plus the staff and team lists that decide
// what a teammate may see. Same key = the list the device already has is still current.
function loadTodoViewKey(db, accountId) {
  if (!hasDocumentParts(db, accountId)) return null;
  const hashes = loadPartHashes(db, accountId);
  return hashes.todos ? ['todos', 'staff', 'team_members'].map(key => String(hashes[key] || '').slice(0, 20)).join('.') : null;
}

function hasDocumentParts(db, accountId) {
  ensureDocumentStoreSchema(db);
  return !!db.prepare(
    'SELECT 1 FROM user_data_parts WHERE account_id=? LIMIT 1'
  ).get(accountId);
}

function loadWorkspaceMeta(db, accountId) {
  ensureDocumentStoreSchema(db);
  const row = db.prepare(
    'SELECT account_id,data,data_etag,updated_at FROM user_data WHERE account_id=?'
  ).get(accountId);
  if (!row) return null;
  const parts = hasDocumentParts(db, accountId);
  const layout = parts || isPartsMarker(row.data) ? 'parts' : 'blob';
  let etag = row.data_etag || null;
  if (!etag) {
    etag = layout === 'parts'
      ? documentEtagFromHashes(loadPartHashes(db, accountId))
      : blobEtag(row.data);
  }
  return {
    accountId,
    layout,
    etag,
    updated_at: row.updated_at || null,
    serialized: layout === 'blob' ? row.data : null,
  };
}

function loadDocumentParts(db, accountId, collectionKeys = []) {
  ensureDocumentStoreSchema(db);
  const wanted = new Set([SCALARS_PART, ...INTERNAL_ARRAY_PARTS]);
  (collectionKeys || []).forEach(key => {
    if (isSafePartKey(key) && key !== SCALARS_PART) wanted.add(key);
  });
  const keys = [...wanted];
  const placeholders = keys.map(() => '?').join(',');
  const rows = db.prepare(
    `SELECT part_key, data FROM user_data_parts WHERE account_id=? AND part_key IN (${placeholders})`
  ).all(accountId, ...keys);
  const scalars = {};
  const collections = {};
  rows.forEach(row => {
    assignLoadedPart(scalars, collections, row.part_key, parsePartValue(row.part_key, row.data));
  });
  if (wanted.has('todos') && hasMigratedTodos(db, accountId)) {
    collections.todos = loadAllTodos(db, accountId);
  }
  BUSINESS_COLLECTIONS.forEach(key => {
    if (wanted.has(key) && hasMigratedCollection(db, accountId, key)) {
      collections[key] = loadAllRows(db, accountId, key);
    }
  });
  collectionKeys.forEach(key => {
    if (!isSafePartKey(key) || key === SCALARS_PART || INTERNAL_ARRAY_PARTS.has(key)) return;
    if (!Object.prototype.hasOwnProperty.call(collections, key)) collections[key] = [];
  });
  return { scalars, collections, data: assembleDocument(scalars, collections) };
}

function loadWorkspaceDocument(db, accountId) {
  const meta = loadWorkspaceMeta(db, accountId);
  if (!meta) return null;
  if (meta.layout === 'parts') {
    const rows = db.prepare(
      'SELECT part_key, data FROM user_data_parts WHERE account_id=?'
    ).all(accountId);
    const scalars = {};
    const collections = {};
    rows.forEach(row => {
      assignLoadedPart(scalars, collections, row.part_key, parsePartValue(row.part_key, row.data));
    });
    if (hasMigratedTodos(db, accountId)) collections.todos = loadAllTodos(db, accountId);
    BUSINESS_COLLECTIONS.forEach(key => {
      if (hasMigratedCollection(db, accountId, key)) collections[key] = loadAllRows(db, accountId, key);
    });
    return {
      ...meta,
      data: assembleDocument(scalars, collections),
    };
  }
  let data = null;
  try { data = JSON.parse(meta.serialized || 'null'); } catch { data = null; }
  return { ...meta, data };
}

function serializeWorkspaceDocument(db, accountId) {
  const loaded = loadWorkspaceDocument(db, accountId);
  if (!loaded) return '{}';
  if (loaded.serialized) return loaded.serialized;
  return JSON.stringify(loaded.data || {});
}

function upsertPartRow(db, accountId, partKey, json) {
  const hash = partHash(json);
  const prev = db.prepare(
    'SELECT data_hash FROM user_data_parts WHERE account_id=? AND part_key=?'
  ).get(accountId, partKey);
  if (prev?.data_hash === hash) return hash;
  db.prepare(`
    INSERT INTO user_data_parts (account_id, part_key, data, data_hash, updated_at)
    VALUES (?,?,?,?,datetime('now'))
    ON CONFLICT(account_id, part_key) DO UPDATE SET
      data=excluded.data,
      data_hash=excluded.data_hash,
      updated_at=datetime('now')
  `).run(accountId, partKey, json, hash);
  return hash;
}

function dropMigratedInternalArrayParts(db, accountId, hashes) {
  INTERNAL_ARRAY_PARTS.forEach(key => {
    db.prepare('DELETE FROM user_data_parts WHERE account_id=? AND part_key=?').run(accountId, key);
    if (hashes) delete hashes[key];
  });
}

function upsertUserDataMeta(db, accountId, etag) {
  const existing = db.prepare('SELECT account_id FROM user_data WHERE account_id=?').get(accountId);
  if (existing) {
    db.prepare(
      "UPDATE user_data SET data=?, data_etag=?, updated_at=datetime('now') WHERE account_id=?"
    ).run(PARTS_MARKER, etag, accountId);
  } else {
    db.prepare(
      "INSERT INTO user_data (account_id, data, data_etag, updated_at) VALUES (?,?,?,datetime('now'))"
    ).run(accountId, PARTS_MARKER, etag);
  }
}

function writeWorkspaceDocument(db, accountId, data, {
  replaceAll = true,
  replaceTodoCollection = false,
  replaceBusinessCollections = [],
} = {}) {
  ensureDocumentStoreSchema(db);
  const persist = db.transaction(() => {
    if (accountId === ADMIN_SETTINGS_ID) {
      const serialized = JSON.stringify(data || {});
      const etag = blobEtag(serialized);
      const existing = db.prepare('SELECT account_id FROM user_data WHERE account_id=?').get(accountId);
      if (existing) {
        db.prepare("UPDATE user_data SET data=?, data_etag=?, updated_at=datetime('now') WHERE account_id=?").run(serialized, etag, accountId);
      } else {
        db.prepare("INSERT INTO user_data (account_id, data, data_etag, updated_at) VALUES (?,?,?,datetime('now'))").run(accountId, serialized, etag);
      }
      return { etag, layout: 'blob' };
    }

    const { scalars, collections } = splitDocument(data);
    const hashes = replaceAll ? {} : loadPartHashes(db, accountId);
    hashes[SCALARS_PART] = upsertPartRow(db, accountId, SCALARS_PART, JSON.stringify(scalars));
    dropMigratedInternalArrayParts(db, accountId, hashes);
    const writtenCollections = Object.keys(collections);
    writtenCollections.forEach(key => {
      if (key === 'todos') {
        if (!hasMigratedTodos(db, accountId) || replaceTodoCollection) {
          hashes.todos = replaceTodos(db, accountId, collections.todos);
        } else {
          upsertTodos(db, accountId, collections.todos);
          hashes.todos = todoState(db, accountId)?.data_hash;
        }
      } else if (BUSINESS_COLLECTIONS.includes(key)) {
        if (!hasMigratedCollection(db, accountId, key) || replaceBusinessCollections.includes(key)) {
          hashes[key] = replaceRows(db, accountId, key, collections[key]);
        } else {
          upsertRows(db, accountId, key, collections[key]);
          hashes[key] = collectionState(db, accountId, key)?.data_hash;
        }
      } else hashes[key] = upsertPartRow(db, accountId, key, JSON.stringify(collections[key]));
    });
    if (replaceAll) {
      const keep = new Set([SCALARS_PART, ...writtenCollections.filter(key =>
        key !== 'todos' && !BUSINESS_COLLECTIONS.includes(key))]);
      db.prepare(
        'SELECT part_key FROM user_data_parts WHERE account_id=?'
      ).all(accountId).forEach(row => {
        if (keep.has(row.part_key)) return;
        db.prepare('DELETE FROM user_data_parts WHERE account_id=? AND part_key=?').run(accountId, row.part_key);
        delete hashes[row.part_key];
      });
    }
    const etag = documentEtagFromHashes(hashes);
    upsertUserDataMeta(db, accountId, etag);
    return { etag, layout: 'parts', hashes };
  });
  // این تراکنش اول می‌خواند و بعد می‌نویسد. بدون immediate، نوشتن هم‌زمان رشته اصلی باعث خطای فوری
  // «database is locked» می‌شود و busy_timeout هم کمکی نمی‌کند.
  return persist.immediate();
}

function deleteWorkspaceDocument(db, accountId) {
  ensureDocumentStoreSchema(db);
  db.prepare('DELETE FROM user_data_parts WHERE account_id=?').run(accountId);
  db.prepare('DELETE FROM user_data WHERE account_id=?').run(accountId);
  deleteTodoWorkspace(db, accountId);
  deleteBusinessWorkspace(db, accountId);
}

function deleteWorkspaceDocumentsForAccount(db, accountId) {
  ensureDocumentStoreSchema(db);
  db.prepare('DELETE FROM user_data_parts WHERE account_id=? OR account_id LIKE ?')
    .run(accountId, `${accountId}::workspace::%`);
  db.prepare('DELETE FROM user_data WHERE account_id=? OR account_id LIKE ?')
    .run(accountId, `${accountId}::workspace::%`);
  const keys = db.prepare(
    'SELECT storage_key FROM workspace_todo_state WHERE storage_key=? OR storage_key LIKE ?'
  ).all(accountId, `${accountId}::workspace::%`);
  keys.forEach(row => deleteTodoWorkspace(db, row.storage_key));
  const businessKeys = db.prepare(
    'SELECT DISTINCT storage_key FROM workspace_business_state WHERE storage_key=? OR storage_key LIKE ?'
  ).all(accountId, `${accountId}::workspace::%`);
  businessKeys.forEach(row => deleteBusinessWorkspace(db, row.storage_key));
}

function yieldEventLoop() {
  return new Promise(resolve => setImmediate(resolve));
}

function documentStoreThread() {
  return require('./documentStoreThread');
}

function shouldOffload(db) {
  return isMainThread && documentStoreThread().canOffloadDocumentStore(db);
}

function isWorkerInfrastructureError(err) {
  const msg = String(err && err.message || '');
  return err?.code === 'ERR_DLOPEN_FAILED'
    || msg.startsWith('document_store_worker')
    || msg.includes('unknown_document_store_method');
}

async function offloadOrInline(db, method, args, inline) {
  if (shouldOffload(db)) {
    try {
      return await documentStoreThread().callDocumentWorker(db, method, args);
    } catch (err) {
      if (isWorkerInfrastructureError(err)) return inline();
      throw err;
    }
  }
  return inline();
}

async function loadWorkspaceMetaAsync(db, accountId) {
  return offloadOrInline(db, 'loadWorkspaceMeta', [accountId], async () => {
    await yieldEventLoop();
    return loadWorkspaceMeta(db, accountId);
  });
}

async function loadDocumentPartsAsync(db, accountId, collectionKeys = []) {
  return offloadOrInline(db, 'loadDocumentParts', [accountId, collectionKeys], async () => {
    ensureDocumentStoreSchema(db);
    const wanted = new Set([SCALARS_PART, ...INTERNAL_ARRAY_PARTS]);
    (collectionKeys || []).forEach(key => {
      if (isSafePartKey(key) && key !== SCALARS_PART) wanted.add(key);
    });
    const keys = [...wanted];
    const placeholders = keys.map(() => '?').join(',');
    const rows = db.prepare(
      `SELECT part_key, data FROM user_data_parts WHERE account_id=? AND part_key IN (${placeholders})`
    ).all(accountId, ...keys);
    const scalars = {};
    const collections = {};
    for (const row of rows) {
      assignLoadedPart(scalars, collections, row.part_key, parsePartValue(row.part_key, row.data));
      await yieldEventLoop();
    }
    if (wanted.has('todos') && hasMigratedTodos(db, accountId)) {
      collections.todos = loadAllTodos(db, accountId);
    }
    BUSINESS_COLLECTIONS.forEach(key => {
      if (wanted.has(key) && hasMigratedCollection(db, accountId, key)) {
        collections[key] = loadAllRows(db, accountId, key);
      }
    });
    collectionKeys.forEach(key => {
      if (!isSafePartKey(key) || key === SCALARS_PART || INTERNAL_ARRAY_PARTS.has(key)) return;
      if (!Object.prototype.hasOwnProperty.call(collections, key)) collections[key] = [];
    });
    return { scalars, collections, data: assembleDocument(scalars, collections) };
  });
}

async function loadWorkspaceDocumentAsync(db, accountId) {
  return offloadOrInline(db, 'loadWorkspaceDocument', [accountId], async () => {
    const meta = loadWorkspaceMeta(db, accountId);
    if (!meta) return null;
    if (meta.layout === 'parts') {
      const rows = db.prepare(
        'SELECT part_key, data FROM user_data_parts WHERE account_id=?'
      ).all(accountId);
      const scalars = {};
      const collections = {};
      for (const row of rows) {
        assignLoadedPart(scalars, collections, row.part_key, parsePartValue(row.part_key, row.data));
        await yieldEventLoop();
      }
      if (hasMigratedTodos(db, accountId)) collections.todos = loadAllTodos(db, accountId);
      BUSINESS_COLLECTIONS.forEach(key => {
        if (hasMigratedCollection(db, accountId, key)) collections[key] = loadAllRows(db, accountId, key);
      });
      return { ...meta, data: assembleDocument(scalars, collections) };
    }
    await yieldEventLoop();
    let data = null;
    try { data = JSON.parse(meta.serialized || 'null'); } catch { data = null; }
    return { ...meta, data };
  });
}

async function serializeWorkspaceDocumentAsync(db, accountId) {
  return offloadOrInline(db, 'serializeWorkspaceDocument', [accountId], async () => {
    const loaded = await loadWorkspaceDocumentAsync(db, accountId);
    if (!loaded) return '{}';
    if (loaded.serialized) return loaded.serialized;
    await yieldEventLoop();
    return JSON.stringify(loaded.data || {});
  });
}

async function writeWorkspaceDocumentAsync(db, accountId, data, {
  replaceAll = true,
  replaceTodoCollection = false,
  replaceBusinessCollections = [],
} = {}) {
  return offloadOrInline(db, 'writeWorkspaceDocument', [accountId, data, {
    replaceAll, replaceTodoCollection, replaceBusinessCollections,
  }], async () => {
    ensureDocumentStoreSchema(db);
    if (accountId === ADMIN_SETTINGS_ID) {
      await yieldEventLoop();
      return writeWorkspaceDocument(db, accountId, data, {
        replaceAll, replaceTodoCollection, replaceBusinessCollections,
      });
    }
    const { scalars, collections } = splitDocument(data);
    const hashes = replaceAll ? {} : loadPartHashes(db, accountId);
    await yieldEventLoop();
    hashes[SCALARS_PART] = upsertPartRow(db, accountId, SCALARS_PART, JSON.stringify(scalars));
    dropMigratedInternalArrayParts(db, accountId, hashes);
    const writtenCollections = Object.keys(collections);
    for (const key of writtenCollections) {
      if (key === 'todos') {
        if (!hasMigratedTodos(db, accountId) || replaceTodoCollection) {
          hashes.todos = replaceTodos(db, accountId, collections.todos);
        } else {
          upsertTodos(db, accountId, collections.todos);
          hashes.todos = todoState(db, accountId)?.data_hash;
        }
      } else if (BUSINESS_COLLECTIONS.includes(key)) {
        if (!hasMigratedCollection(db, accountId, key) || replaceBusinessCollections.includes(key)) {
          hashes[key] = replaceRows(db, accountId, key, collections[key]);
        } else {
          upsertRows(db, accountId, key, collections[key]);
          hashes[key] = collectionState(db, accountId, key)?.data_hash;
        }
      } else hashes[key] = upsertPartRow(db, accountId, key, JSON.stringify(collections[key]));
      await yieldEventLoop();
    }
    if (replaceAll) {
      const keep = new Set([SCALARS_PART, ...writtenCollections.filter(key =>
        key !== 'todos' && !BUSINESS_COLLECTIONS.includes(key))]);
      const extra = db.prepare(
        'SELECT part_key FROM user_data_parts WHERE account_id=?'
      ).all(accountId);
      for (const row of extra) {
        if (keep.has(row.part_key)) continue;
        db.prepare('DELETE FROM user_data_parts WHERE account_id=? AND part_key=?').run(accountId, row.part_key);
        delete hashes[row.part_key];
      }
    }
    const etag = documentEtagFromHashes(hashes);
    upsertUserDataMeta(db, accountId, etag);
    return { etag, layout: 'parts', hashes };
  });
}

module.exports = {
  SCALARS_PART,
  PARTS_MARKER,
  blobEtag,
  documentEtagFromHashes,
  isSafePartKey,
  parseCollectionInclude,
  splitDocument,
  assembleDocument,
  ensureDocumentStoreSchema,
  loadPartHashes,
  loadTodoViewKey,
  hasDocumentParts,
  loadWorkspaceMeta,
  loadWorkspaceMetaAsync,
  loadDocumentParts,
  loadDocumentPartsAsync,
  loadWorkspaceDocument,
  loadWorkspaceDocumentAsync,
  serializeWorkspaceDocument,
  serializeWorkspaceDocumentAsync,
  writeWorkspaceDocument,
  writeWorkspaceDocumentAsync,
  deleteWorkspaceDocument,
  deleteWorkspaceDocumentsForAccount,
};
