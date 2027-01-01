'use strict';

// همگام‌سازی پایگاه محلی مغازه با سایت. سایت مرجع است: هر دور، اول تغییرات سایت خوانده می‌شود، بعد تغییرات مغازه
// فرستاده می‌شود، و در آخر نسخه‌ای که سایت پذیرفته روی مغازه می‌نشیند. برای هر ردیف آخرین نسخه سایت و هش ردیف محلی
// نگه داشته می‌شود؛ ردیفی که هش محلی‌اش عوض شده یعنی هنوز فرستاده نشده است.
const { createHash } = require('node:crypto');
const { withPersistLock } = require('../utils/workspacePersistLock');
const { BUSINESS_COLLECTIONS, upsertRows, deleteRows, collectionState } = require('../utils/businessStore');
const { upsertTodos, deleteTodos, todoState } = require('../utils/todoStore');
const { ensureDocumentStoreSchema, loadWorkspaceMeta, loadDocumentParts, writeWorkspaceDocument } = require('../utils/documentStore');
const { getTodoHighWater, writeTodoHighWater } = require('../utils/todoAuditStore');
const { readFinanceLock } = require('../utils/financeAudit');
const { CloudUnreachable } = require('./cloud');

const SCALARS = '__scalars__', META = '__meta__', WHOLE = '*';
const OVERLAP_MS = 5000, FULL_EVERY_MS = 24 * 3600 * 1000, TODOS_FULL_EVERY_MS = 3600 * 1000;
const MAX_CHUNK_ROWS = 400, MAX_CHUNK_CHARS = 2 * 1024 * 1024;
// شمارنده‌ها، توکن‌ها و نشانه‌های داخلی هر سرور مال خودش است.
const OWN_SCALARS = new Set(['meta', '_lastSaved', '_workspaceId', '_nextId', '_todoIdHighWater', '_todoTombstones', '_deletedTodoIds', '_metaKeys',
  '_user_wallet', '_gdrive_token', '_gdrive_token_expiry', '_gcal_token', '_gcal_token_expiry', '_deletedItems', '_restoredItems', '_todosPartial', 'todos']);
const hash = text => createHash('sha256').update(text).digest('hex');
const parse = text => { try { return JSON.parse(text); } catch (_) { return null; } };
const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const content = row => { const { updated_at, created_at, logged_at, ...rest } = row || {}; return JSON.stringify(rest); };
const hasIds = rows => rows.every(row => isObject(row) && row.id != null);

function createMirror({ db, storageKey, ownerId, cloud, logger = null, now = () => Date.now() }) {
  ensureDocumentStoreSchema(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS lan_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS lan_mirror (
      coll TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, local_hash TEXT NOT NULL, PRIMARY KEY (coll, id)
    );
    CREATE TABLE IF NOT EXISTS lan_events (
      n INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, kind TEXT NOT NULL, coll TEXT NOT NULL, id TEXT NOT NULL, detail TEXT NOT NULL
    );
  `);
  const state = (key, fallback = null) => parse(db.prepare('SELECT value FROM lan_state WHERE key=?').get(key)?.value ?? '') ?? fallback;
  const setState = (key, value) => db.prepare('INSERT INTO lan_state VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value));
  const putMirror = db.prepare('INSERT INTO lan_mirror VALUES (?,?,?,?) ON CONFLICT(coll,id) DO UPDATE SET payload=excluded.payload, local_hash=excluded.local_hash');
  const dropMirror = db.prepare('DELETE FROM lan_mirror WHERE coll=? AND id=?');
  const event = (kind, coll, id, row) => {
    db.prepare('INSERT INTO lan_events (at,kind,coll,id,detail) VALUES (?,?,?,?,?)').run(now(), kind, coll, String(id),
      JSON.stringify({ amount: row?.total_amount ?? row?.amount ?? null, name: row?.customer_name || row?.type_label || row?.title || row?.label || [row?.name, row?.lname].filter(Boolean).join(' ') || '' }));
    db.prepare('DELETE FROM lan_events WHERE n <= (SELECT MAX(n) FROM lan_events) - 200').run();
  };
  const base = '/api/data/' + encodeURIComponent(ownerId);
  const status = { phase: 'starting', lastSyncAt: state('lastSyncAt', 0), error: '' };

  async function call(path, options) {
    const answer = await cloud.request(base + path + (path.includes('?') ? '&' : '?') + 'workspace=default', options);
    return answer;
  }
  async function get(path) {
    const answer = await call(path);
    if (!answer.ok) throw new Error(answer.data?.error || 'cloud_error_' + answer.status);
    return answer.data;
  }
  async function cloudStatus() {
    const answer = await get('/status');
    if (!isObject(answer.part_hashes)) throw new Error('cloud_workspace_empty');
    return answer;
  }

  // ── وضعیت محلی ──
  const localScalars = () => loadDocumentParts(db, storageKey, []).scalars;
  const arrayKeys = () => db.prepare('SELECT part_key FROM user_data_parts WHERE account_id=?').all(storageKey).map(row => row.part_key)
    .filter(key => key !== SCALARS && !key.startsWith('_') && key !== 'todos' && !BUSINESS_COLLECTIONS.includes(key));
  const entries = rows => new Map(rows.map(([id, payload]) => [String(id), { payload, hash: hash(payload) }]));
  function localRows(coll) {
    if (BUSINESS_COLLECTIONS.includes(coll)) {
      return new Map(db.prepare('SELECT row_id,payload,payload_hash FROM workspace_business_rows WHERE storage_key=? AND collection_key=?')
        .all(storageKey, coll).map(row => [String(row.row_id), { payload: row.payload, hash: row.payload_hash }]));
    }
    if (coll === 'todos') {
      return new Map(db.prepare('SELECT todo_id,payload,payload_hash FROM workspace_todos WHERE storage_key=?')
        .all(storageKey).map(row => [String(row.todo_id), { payload: row.payload, hash: row.payload_hash }]));
    }
    if (coll === META) return entries(Object.entries(localScalars().meta || {}).map(([key, value]) => [key, JSON.stringify(value ?? null)]));
    if (coll === SCALARS) return entries(Object.entries(localScalars()).filter(([key]) => !OWN_SCALARS.has(key)).map(([key, value]) => [key, JSON.stringify(value ?? null)]));
    const rows = loadDocumentParts(db, storageKey, [coll]).collections[coll] || [];
    // فهرست بی‌شناسه‌ای که خالی شده هنوز «یکجا»ست؛ وگرنه خالی‌کردنش به سایت نمی‌رسید.
    const whole = !rows.length && db.prepare('SELECT 1 FROM lan_mirror WHERE coll=? AND id=?').get(coll, WHOLE);
    return hasIds(rows) && !whole ? entries(rows.map(row => [row.id, JSON.stringify(row)])) : entries([[WHOLE, JSON.stringify(rows)]]);
  }
  const partHash = key => db.prepare('SELECT data_hash FROM user_data_parts WHERE account_id=? AND part_key=?').get(storageKey, key)?.data_hash;
  const localHash = coll => (BUSINESS_COLLECTIONS.includes(coll) ? collectionState(db, storageKey, coll)?.data_hash
    : coll === 'todos' ? todoState(db, storageKey)?.data_hash : partHash(coll === META ? SCALARS : coll)) || '';
  const clean = new Map(); // بخشی که از آخرین بررسی عوض نشده دوباره ردیف‌به‌ردیف خوانده نمی‌شود
  const mirrorRows = coll => new Map(db.prepare('SELECT id,payload,local_hash FROM lan_mirror WHERE coll=?').all(coll).map(row => [row.id, row]));
  const allColls = () => [...new Set([...BUSINESS_COLLECTIONS, 'todos', META, SCALARS, ...arrayKeys(),
    ...db.prepare('SELECT DISTINCT coll FROM lan_mirror').all().map(row => row.coll)])];

  // ── خواندن از سایت ──
  async function readPages(path, stop = null) {
    const listKey = 'items';
    const rows = [];
    let cursor = null, first = null;
    do {
      const page = await get(path + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
      if (!Array.isArray(page[listKey])) throw new Error('unexpected_cloud_answer');
      first ||= page;
      rows.push(...page[listKey]);
      cursor = stop && stop(page[listKey]) ? null : page.next_cursor || null;
    } while (cursor);
    return { rows, first };
  }

  // rows: شناسه → متن ردیف. complete یعنی فهرست کامل است و نبودن ردیف، یعنی حذف شده.
  async function fetchChanges(cloudNow, { full = false, removed = new Map() } = {}) {
    const seen = full ? {} : state('hashes', {});
    const since = state('since', {});
    const hashes = cloudNow.part_hashes;
    const out = { colls: new Map(), hashes: { ...hashes }, since: { ...since }, scalars: null, highWater: Number(cloudNow.todo_id_high_water) || 0, lock: cloudNow.finance_lock || '' };
    const put = (coll, rows, complete) => out.colls.set(coll, { rows: new Map(rows.map(([id, value]) => [String(id), JSON.stringify(value)])), complete });
    const mirrorIds = key => new Set(db.prepare("SELECT id FROM lan_mirror WHERE coll=? AND payload<>'null'").all(key).map(row => row.id));
    for (const key of BUSINESS_COLLECTIONS) {
      if (!hashes[key] || (seen[key] === hashes[key] && !removed.has(key))) continue;
      const from = full ? 0 : Math.max(0, (Number(since[key]) || 0) - OVERLAP_MS);
      let { rows, first } = await readPages(`/${key}?changed_since=${from}&limit=500`);
      if (first.server_time == null) throw new Error('cloud_too_old');
      let complete = from === 0;
      if (!complete) {
        // فهرست تغییرات، حذف‌ها را نمی‌گوید؛ تعداد می‌گوید. فقط وقتی جور نیست همه ردیف‌ها خوانده می‌شود.
        const expected = mirrorIds(key);
        for (const id of removed.get(key) || []) expected.delete(id);
        rows.forEach(row => expected.add(String(row?.id)));
        if (expected.size !== Number(first.total)) {
          ({ rows, first } = await readPages(`/${key}?changed_since=0&limit=500`));
          complete = true;
        }
      }
      put(key, rows.filter(row => row?.id != null).map(row => [row.id, row]), complete);
      out.since[key] = Number(first.server_time);
    }
    if (hashes.todos && (seen.todos !== hashes.todos || removed.has('todos'))) {
      // تازه‌ترین‌ها اول می‌آیند: وقتی یک صفحه کامل تکراری بود و تعداد جور بود، بقیه خوانده نمی‌شود؛ ساعتی یک بار همه.
      const known = mirrorRows('todos'), quick = !full && !removed.has('todos') && now() - Number(state('todosFullAt', 0)) < TODOS_FULL_EVERY_MS;
      const stop = quick ? page => page.every(row => known.get(String(row?.id))?.payload === JSON.stringify(row)) : null;
      const read = async early => [...(await readPages('/todos?archived=0&limit=500', early)).rows, ...(await readPages('/todos?archived=1&limit=500', early)).rows];
      let rows = await read(stop), complete = !quick;
      if (quick) {
        const expected = mirrorIds('todos');
        rows.forEach(row => expected.add(String(row.id)));
        if (expected.size !== Number(cloudNow.collections?.todos)) { rows = await read(null); complete = true; }
      }
      if (complete) out.todosFull = true;
      put('todos', rows.map(row => [row.id, row]), complete);
    }
    const parts = Object.keys(hashes).filter(key => key !== SCALARS && key !== 'todos' && !key.startsWith('_') && !BUSINESS_COLLECTIONS.includes(key) && (seen[key] !== hashes[key] || removed.has(key)));
    if (parts.length || seen[SCALARS] !== hashes[SCALARS] || removed.has(META)) {
      for (let i = 0; i < Math.max(1, parts.length); i += 20) {
        const wanted = parts.slice(i, i + 20);
        const { data } = await get('?include=' + encodeURIComponent((wanted.length ? wanted : ['session_order']).join(',')));
        if (!isObject(data)) throw new Error('unexpected_cloud_answer');
        for (const key of wanted) {
          const rows = Array.isArray(data[key]) ? data[key] : [];
          put(key, hasIds(rows) && (rows.length || !mirrorRows(key).has(WHOLE)) ? rows.map(row => [row.id, row]) : [[WHOLE, rows]], true);
        }
        out.scalars = Object.fromEntries(Object.entries(data).filter(([, value]) => !Array.isArray(value)));
      }
      put(META, Object.entries(out.scalars.meta || {}), true);
      put(SCALARS, Object.entries(out.scalars).filter(([key]) => !OWN_SCALARS.has(key)), false);
    }
    return out;
  }

  // ── تغییرات مغازه که سایت هنوز ندارد ──
  function collectDirty(incoming) {
    const dirty = new Map();
    const tombs = localScalars()._deletedItems || {};
    for (const coll of allColls()) {
      const mark = localHash(coll);
      if (clean.get(coll) === mark) continue;
      const local = localRows(coll), mirror = mirrorRows(coll), cloudRows = incoming.colls.get(coll)?.rows;
      const upsert = new Map(), remove = [];
      for (const [id, row] of local) {
        const known = mirror.get(id);
        if (known && known.local_hash === row.hash) continue;
        const value = parse(row.payload), before = known ? parse(known.payload) : null;
        // فاکتور شماره‌دار و فروشِ داخل آن را فقط سایت می‌سازد یا عوض می‌کند.
        if (coll === 'invoices' && (value?.status !== 'draft' || (before && before.status !== 'draft'))) continue;
        if (coll === 'packages' && (value?.invoice_id != null || before?.invoice_id != null)) continue;
        if (coll === 'reminders' && !before && value?.invoice_id) continue;
        let send = value;
        // ردیف بی‌زمان (کالا، پرسنل، حساب): فقط خانه‌ای که در مغازه عوض شده روی آخرین نسخه سایت می‌نشیند.
        if (before && isObject(value) && !value.updated_at && coll !== 'todos') {
          const latest = parse(cloudRows?.get(id) ?? known.payload) || {};
          send = { ...latest };
          for (const key of new Set([...Object.keys(before), ...Object.keys(value)])) {
            if (JSON.stringify(before[key]) === JSON.stringify(value[key])) continue;
            if (key === 'stock_qty' && value.track_stock === true) continue; // جمع کاردکس را خود سایت حساب می‌کند
            if (key in value) send[key] = value[key]; else delete send[key];
          }
        }
        upsert.set(id, { send, hash: row.hash });
      }
      for (const [id, known] of mirror) {
        if (local.has(id) || coll === SCALARS) continue;
        const before = parse(known.payload);
        if (before === null && coll !== META) { dropMirror.run(coll, id); continue; }
        if ((coll === 'invoices' && before?.status !== 'draft') || (coll === 'packages' && before?.invoice_id != null)) continue;
        remove.push(id);
      }
      // پایگاه محلی خراب یا خالی نباید داده سایت را پاک کند. حذف کاربر نشانه دارد؛ ناپدیدشدن گروهیِ بی‌نشانه از سایت برگردانده می‌شود.
      const unexplained = coll === META || coll === 'todos' ? remove : remove.filter(id => !Object.hasOwn(tombs[coll] || {}, id));
      if (unexplained.length >= 20 && unexplained.length > mirror.size / 2) {
        unexplained.forEach(id => dropMirror.run(coll, id));
        setState('hashes', {}); setState('since', {}); setState('fullAt', 1);
        clean.clear();
        throw new Error('local_rows_missing_restoring');
      }
      if (!upsert.size && !remove.length) clean.set(coll, mark); else clean.delete(coll);
      if (upsert.size || remove.length) dirty.set(coll, { upsert, remove });
    }
    return dirty;
  }

  let cloudHighWater = 0;
  async function postWithEtag(path, body) {
    for (let attempt = 0; ; attempt += 1) {
      const fresh = await cloudStatus();
      cloudHighWater = Math.max(cloudHighWater, Number(fresh.todo_id_high_water) || 0);
      if (body.todo_id_high_water != null) body.todo_id_high_water = Math.max(body.todo_id_high_water, cloudHighWater);
      const answer = await call(path, { method: 'POST', body: { ...body, base_etag: fresh.etag } });
      if (answer.status === 409 && answer.data?.error === 'sync_conflict' && attempt < 4) continue;
      return answer;
    }
  }

  // پیامی که سایت به‌خاطر یک ردیف نپذیرد، نصف می‌شود تا همان ردیف پیدا شود و بقیه بروند.
  const SPLIT = new Set([400, 409, 413, 422, 500]);
  async function sendUnits(units, send) {
    if (!units.length) return;
    const answer = await send(units);
    if (answer.ok) return;
    if (!SPLIT.has(answer.status) || answer.data?.error === 'sync_conflict' || answer.data?.error === 'document_identity_mismatch') throw new Error(answer.data?.error || 'cloud_error_' + answer.status);
    if (units.length > 1) {
      const half = Math.ceil(units.length / 2);
      await sendUnits(units.slice(0, half), send);
      return sendUnits(units.slice(half), send);
    }
    if (answer.status >= 500) units[0].retry = true; // شاید گذرا باشد؛ دور بعد دوباره
    logger?.warn('lan_row_refused', { error: answer.data?.error, collection: units[0].coll, id: units[0].id });
  }

  async function push(dirty) {
    const tombs = localScalars()._deletedItems || {};
    const units = [], todoUnits = [];
    const order = ['students', 'package_types', 'stock_moves'];
    const colls = [...dirty.keys()].filter(key => key !== 'todos').sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    for (const coll of colls) {
      const { upsert, remove } = dirty.get(coll);
      for (const id of remove) units.push({ coll, id, size: 60 });
      for (const [id, { send }] of upsert) units.push({ coll, id, row: send, size: JSON.stringify(send ?? null).length });
    }
    const sendDelta = list => {
      const patch = { collections: {}, scalars: {} };
      for (const { coll, id, row } of list) {
        const gone = row === undefined;
        if (coll === META) {
          patch.scalars.meta ||= {};
          (patch.scalars._metaKeys ||= []).push(id);
          if (!gone) patch.scalars.meta[id] = row;
        } else if (coll === SCALARS) patch.scalars[id] = row;
        else if (id === WHOLE) patch.scalars[coll] = gone ? [] : row;
        else {
          const change = (patch.collections[coll] ||= { upsert: [], delete: [] });
          if (!gone) { change.upsert.push(row); continue; }
          change.delete.push(id);
          const marks = (patch.scalars._deletedItems ||= {});
          (marks[coll] ||= {})[id] = tombs[coll]?.[id] || new Date(now()).toISOString();
          const replaced = tombs.selective_replace?.[coll + '|' + id];
          if (replaced) (marks.selective_replace ||= {})[coll + '|' + id] = replaced;
        }
      }
      return postWithEtag('/delta', { ...patch, workspace: 'default', client_now: now(), client_saved_at: now() });
    };
    for (let at = 0; at < units.length;) {
      let end = at, chars = 0;
      while (end < units.length && end - at < MAX_CHUNK_ROWS && (end === at || chars + units[end].size < MAX_CHUNK_CHARS)) chars += units[end++].size;
      await sendUnits(units.slice(at, end), sendDelta);
      at = end;
    }
    const todos = dirty.get('todos');
    if (todos) {
      const number = id => (/^\d+$/.test(id) && Number.isSafeInteger(Number(id)) ? Number(id) : id);
      for (const [id, { send }] of todos.upsert) todoUnits.push({ coll: 'todos', id, row: send });
      for (let at = 0; at < todoUnits.length; at += 50) {
        await sendUnits(todoUnits.slice(at, at + 50), list => postWithEtag('/todos/delta', { operation: 'upsert', todos: list.map(unit => unit.row), workspace: 'default',
          // شناسه کارِ ثبت‌شده در قطعی از آخرین شناسه سایت کوچک‌تر است؛ بدون این اعلام، سایت آن را تکراری می‌داند.
          client_now: now(), todo_id_high_water: Math.max(getTodoHighWater(db, storageKey), cloudHighWater) }));
      }
      for (const id of todos.remove) {
        const unit = { coll: 'todos', id };
        todoUnits.push(unit);
        await sendUnits([unit], () => postWithEtag('/todos/delta', { operation: 'delete', todo: { id: number(id) }, workspace: 'default' })
          .then(answer => (answer.status === 403 ? { ok: true } : answer)));
      }
    }
    // ردیفی که سایت موقتاً نگرفت، «فرستاده‌نشده» می‌ماند.
    for (const unit of [...units, ...todoUnits]) {
      if (!unit.retry) continue;
      const change = dirty.get(unit.coll);
      change.upsert.delete(unit.id);
      change.remove = change.remove.filter(id => id !== unit.id);
    }
  }

  // ── نشاندن نسخه سایت روی مغازه ──
  function apply(incoming, dirty, { full }) {
    // انبار ردیفی فقط بعد از یک نوشتن کامل «آماده» حساب می‌شود؛ وگرنه ردیف‌ها نوشته می‌شوند ولی خوانده نمی‌شوند.
    if (!loadWorkspaceMeta(db, storageKey)) {
      writeWorkspaceDocument(db, storageKey, { _workspaceId: 'default', todos: [], ...Object.fromEntries(BUSINESS_COLLECTIONS.map(key => [key, []])) });
    }
    db.transaction(() => {
      const scalars = localScalars();
      const arrays = {};
      const cloudTombs = isObject(incoming.scalars?._deletedItems) ? incoming.scalars._deletedItems : null;
      for (const coll of new Set([...incoming.colls.keys(), ...dirty.keys()])) {
        clean.delete(coll);
        const change = incoming.colls.get(coll), sent = dirty.get(coll);
        const local = localRows(coll), mirror = mirrorRows(coll);
        const write = new Map(), remove = new Set();
        const unchanged = id => (local.get(id)?.hash) === (sent?.upsert.get(id)?.hash ?? (sent?.remove.includes(id) ? undefined : mirror.get(id)?.local_hash));
        for (const [id, payload] of change?.rows || []) {
          if (local.get(id)?.payload === payload || unchanged(id)) {
            // مشتری‌ها در سایت خانه‌به‌خانه ادغام می‌شوند؛ در بقیه، زمان متفاوت یعنی سایت نسخه تازه‌تر خودش را نگه داشته.
            const mine = sent?.upsert.get(id)?.send;
            const theirs = mine?.updated_at ? parse(payload) : null;
            // پیش‌نویسی که در سایت قطعی شده، از دست رفتن نیست.
            if (theirs && coll !== 'students' && theirs.updated_at !== mine.updated_at && content(theirs) !== content(mine) &&
                !(coll === 'invoices' && theirs.status !== 'draft')) event('kept_cloud', coll, id, mine);
            if (sent?.remove.includes(id)) event('delete_refused', coll, id, theirs || parse(payload));
            write.set(id, payload);
          }
          // همین حالا در مغازه عوض شده؛ نسخه سایت یاد گرفته می‌شود و ردیف برای دور بعد «فرستاده‌نشده» می‌ماند.
          else putMirror.run(coll, id, payload, 'changed-during-sync');
        }
        for (const [id, item] of sent?.upsert || []) {
          if (write.has(id) || change?.rows.has(id) || !unchanged(id)) continue;
          const known = mirror.get(id);
          if (known && known.payload !== 'null') {
            // سایت این تغییر را نپذیرفته (نسخه تازه‌تر یا دوره قفل‌شده)؛ نسخه سایت برمی‌گردد.
            if (known.payload !== JSON.stringify(item.send)) event('kept_cloud', coll, id, item.send);
            write.set(id, known.payload);
          } else {
            event('refused', coll, id, item.send);
            putMirror.run(coll, id, 'null', item.hash);
          }
        }
        for (const id of sent?.remove || []) if (!change?.rows.has(id) && !local.has(id)) dropMirror.run(coll, id);
        if (change?.complete) {
          const missing = [...mirror.keys()].filter(id => !change.rows.has(id) && mirror.get(id).payload !== 'null');
          if (missing.length >= 20 && missing.length > mirror.size / 2 && !full) throw new Error('suspicious_cloud_listing');
          missing.forEach(id => remove.add(id));
        }
        for (const id of remove) {
          if (local.has(id) && mirror.has(id) && local.get(id).hash !== mirror.get(id).local_hash) event('deleted_in_cloud', coll, id, parse(local.get(id).payload));
          dropMirror.run(coll, id);
        }
        if (!write.size && !remove.size) continue;
        if (BUSINESS_COLLECTIONS.includes(coll)) {
          upsertRows(db, storageKey, coll, [...write.values()].map(parse), { authoritative: true });
          if (remove.size) deleteRows(db, storageKey, coll, [...remove]);
        } else if (coll === 'todos') {
          upsertTodos(db, storageKey, [...write.values()].map(parse));
          if (remove.size) deleteTodos(db, storageKey, [...remove]);
        } else if (coll === META || coll === SCALARS) {
          const target = coll === META ? (scalars.meta = { ...(scalars.meta || {}) }) : scalars;
          for (const [id, payload] of write) target[id] = parse(payload);
          for (const id of remove) delete target[id];
        } else if (write.has(WHOLE)) arrays[coll] = parse(write.get(WHOLE)) || [];
        else {
          const rows = (loadDocumentParts(db, storageKey, [coll]).collections[coll] || []).filter(row => row?.id != null && !remove.has(String(row.id)));
          const place = new Map(rows.map((row, i) => [String(row.id), i]));
          for (const [id, payload] of write) { if (place.has(id)) rows[place.get(id)] = parse(payload); else rows.push(parse(payload)); }
          // ترتیب هم از سایت می‌آید؛ ردیف تازه مغازه آخر می‌ماند.
          const rank = new Map([...(change?.rows.keys() || [])].map((id, i) => [id, i]));
          arrays[coll] = rows.map((row, i) => [rank.get(String(row.id)) ?? rank.size + i, row]).sort((a, b) => a[0] - b[0]).map(pair => pair[1]);
        }
        // هش بعد از نوشتن خوانده می‌شود، چون انبار کارها تاریخچه محلی را به ردیف اضافه می‌کند.
        if (BUSINESS_COLLECTIONS.includes(coll) || coll === 'todos') {
          const stored = localRows(coll);
          for (const [id, payload] of write) putMirror.run(coll, id, payload, stored.get(id)?.hash || '');
        } else for (const [id, payload] of write) putMirror.run(coll, id, payload, hash(JSON.stringify(parse(payload))));
      }
      if (cloudTombs) {
        scalars._deletedItems ||= {};
        for (const [coll, ids] of Object.entries(cloudTombs)) scalars._deletedItems[coll] = { ...(scalars._deletedItems[coll] || {}), ...(isObject(ids) ? ids : {}) };
      }
      if (incoming.scalars) {
        if (incoming.scalars._restoredItems) scalars._restoredItems = incoming.scalars._restoredItems;
        // ردیفی که سایت دوباره زنده کرده، نباید با نشانه حذف قدیمی مغازه پاک شود.
        for (const [coll, change] of incoming.colls) for (const id of change.rows.keys()) if (scalars._deletedItems?.[coll]) delete scalars._deletedItems[coll][id];
      }
      scalars._workspaceId = 'default';
      writeWorkspaceDocument(db, storageKey, { ...scalars, ...arrays }, { replaceAll: false });
      writeTodoHighWater(db, storageKey, Math.max(getTodoHighWater(db, storageKey), incoming.highWater));
      if ((readFinanceLock(db, storageKey)?.date || '') !== incoming.lock) {
        db.prepare('DELETE FROM workspace_finance_lock WHERE storage_key=?').run(storageKey);
        if (incoming.lock) db.prepare('INSERT INTO workspace_finance_lock (storage_key,lock_date,updated_at) VALUES (?,?,?)').run(storageKey, incoming.lock, now());
      }
      setState('hashes', incoming.hashes);
      setState('since', incoming.since);
      if (incoming.scalars) setState('restored', hash(JSON.stringify(incoming.scalars._restoredItems ?? null)));
      if (full) setState('fullAt', now());
      if (incoming.todosFull) setState('todosFullAt', now());
      setState('lastSyncAt', now());
    }).immediate();
  }

  async function round() {
    let cloudNow = await cloudStatus();
    let full = now() - Number(state('fullAt', 0)) > FULL_EVERY_MS;
    let incoming = await fetchChanges(cloudNow, { full });
    if (!full && incoming.scalars && hash(JSON.stringify(incoming.scalars._restoredItems ?? null)) !== state('restored')) {
      full = true; // نسخه‌ای در سایت بازگردانی شده؛ همه ردیف‌ها دوباره مقایسه می‌شوند
      incoming = await fetchChanges(cloudNow, { full });
    }
    // بار اول مغازه چیزی برای فرستادن ندارد.
    const dirty = state('fullAt') ? collectDirty(incoming) : new Map();
    if (dirty.size) {
      await push(dirty);
      cloudNow = await cloudStatus();
      // نسخه‌های خوانده‌شده پیش از ارسال هم لازم‌اند؛ هنوز روی مغازه ننشسته‌اند.
      // برای بخشی که از آن حذف فرستاده شده، باید معلوم شود سایت حذف را پذیرفته است.
      const removed = new Map([...dirty].filter(([, change]) => change.remove.length).map(([coll, change]) => [coll, change.remove]));
      const again = await fetchChanges(cloudNow, { removed });
      // ردیفی که همین حالا حذفش به سایت رسید، با نسخه خوانده‌شده پیش از حذف زنده نشود.
      for (const [coll, { remove }] of dirty) for (const id of remove) incoming.colls.get(coll)?.rows.delete(id);
      for (const [coll, change] of again.colls) {
        const first = incoming.colls.get(coll);
        incoming.colls.set(coll, change.complete || !first ? change : { rows: new Map([...first.rows, ...change.rows]), complete: first.complete });
      }
      Object.assign(incoming, { hashes: again.hashes, since: { ...incoming.since, ...again.since }, scalars: again.scalars || incoming.scalars, highWater: again.highWater, lock: again.lock, todosFull: again.todosFull || incoming.todosFull });
    }
    await withPersistLock(storageKey, () => apply(incoming, dirty, { full }));
  }

  let running = null;
  function sync() {
    return (running ||= (async () => {
      try {
        await round();
        Object.assign(status, { phase: 'online', lastSyncAt: now(), error: '' });
      } catch (error) {
        status.phase = error instanceof CloudUnreachable ? 'offline' : error.name === 'CloudAuthError' ? 'auth' : 'error';
        status.error = error.message;
        if (status.phase === 'error') logger?.warn('lan_sync_failed', { error });
        throw error;
      }
    })().finally(() => { running = null; }));
  }
  // دوری که همین حالا در جریان است شاید پیش از ثبت اخیر کاربر خوانده شده باشد.
  async function syncFresh() {
    if (running) await running.catch(() => {});
    return sync();
  }

  // ردیف‌هایی که سایت هنوز ندارد. بخش‌های آرایه‌ای فقط وقتی عوض شده باشند دوباره شمرده می‌شوند، چون هر دستگاه هر چند ثانیه می‌پرسد.
  const partCounts = new Map();
  const staleRows = (table, idColumn, coll) => db.prepare(`SELECT COUNT(*) AS n FROM ${table} r LEFT JOIN lan_mirror m ON m.coll=? AND m.id=r.${idColumn}
    WHERE r.storage_key=? ${table === 'workspace_business_rows' ? 'AND r.collection_key=?' : ''} AND (m.id IS NULL OR m.local_hash<>r.payload_hash)`)
    .get(coll, storageKey, ...(table === 'workspace_business_rows' ? [coll] : [])).n;
  function pendingCount() {
    let total = staleRows('workspace_todos', 'todo_id', 'todos');
    for (const coll of BUSINESS_COLLECTIONS) total += staleRows('workspace_business_rows', 'row_id', coll);
    for (const { part_key: key, data_hash: mark } of db.prepare('SELECT part_key,data_hash FROM user_data_parts WHERE account_id=?').all(storageKey)) {
      const coll = key === SCALARS ? META : key;
      if (coll !== META && !arrayKeys().includes(key)) continue;
      const seen = partCounts.get(coll), stamp = mark + ':' + status.lastSyncAt;
      if (seen?.stamp !== stamp) {
        const mirror = mirrorRows(coll);
        partCounts.set(coll, { stamp, n: [...localRows(coll)].filter(([id, row]) => mirror.get(id)?.local_hash !== row.hash).length });
      }
      total += partCounts.get(coll).n;
    }
    return total;
  }
  const events = () => db.prepare('SELECT at,kind,coll,id,detail FROM lan_events ORDER BY n DESC LIMIT 50').all().map(row => ({ ...row, detail: parse(row.detail) }));
  const idle = async () => { await running?.catch(() => {}); };
  return { sync, syncFresh, idle, status, pendingCount, events, state, setState, call, ready: () => !!state('fullAt') };
}

module.exports = { createMirror };
