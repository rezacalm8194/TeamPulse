'use strict';

// تاریخچه تغییرات مالی و قفل دوره مالی.
// هر دو در جدول جدای سرور می‌مانند، نه در سند همگام‌شونده: حجم همگام‌سازی گوشی‌ها عوض نمی‌شود و هیچ دستگاهی
// نمی‌تواند تاریخچه یا قفل را با یک ذخیره معمولی بازنویسی کند. قاعده «قفل است یا نه» در app-allocations.js با برنامه مشترک است.
const { FINANCE_LOCK_DATE_FIELD, financeDateKey, financeFieldValue, financeEditLocked } = require('../../app-allocations');

const MAX_ROWS_PER_WORKSPACE = 50000;
// ورود اکسل با هزاران سند، یک ردیف خلاصه می‌شود؛ حذف تا سقف بالاتری تک‌تک می‌ماند چون مهم‌تر است.
const GROUP_LIMIT = { create: 50, update: 100, delete: 300 };
const LOCKED_COLLECTIONS = ['payments', 'expenses', 'packages', 'purchases', 'account_transfers', 'sale_returns', 'staff_payments', 'loans'];
// پرداخت حقوق اینجا نیست، چون همان لحظه یک هزینه با همان مبلغ ساخته می‌شود و دو بار نوشته می‌شد.
const AUDITED_COLLECTIONS = ['payments', 'expenses', 'packages', 'purchases', 'account_transfers', 'sale_returns'];
const DOC_TYPES = [...AUDITED_COLLECTIONS, 'invoices', 'invoice_returns', 'period_lock', 'backup'];
const BUSINESS_ROWS = new Set(['payments', 'expenses', 'packages', 'purchases']);
const AUDIT_FIELDS = {
  payments: ['amount', 'currency', 'account_id', 'student_id', 'method', 'note'],
  expenses: ['amount', 'currency', 'account_id', 'category', 'supplier_id', 'payment_method', 'tracking', 'description', 'note'],
  packages: ['total_amount', 'initial_cost', 'quantity', 'currency', 'student_id', 'type_id', 'note'],
  purchases: ['total_amount', 'currency', 'supplier_id', 'invoice_no', 'note'],
  account_transfers: ['amount', 'from_account_id', 'to_account_id', 'note'],
  sale_returns: ['amount', 'mode', 'quantity', 'cancelled_at'],
};

const ready = new WeakSet();
function ensureFinanceAuditSchema(db) {
  if (ready.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS workspace_finance_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      storage_key TEXT NOT NULL,
      at INTEGER NOT NULL,
      actor_id TEXT NOT NULL DEFAULT '',
      actor_name TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      doc_type TEXT NOT NULL,
      doc_id TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT '',
      amount REAL,
      currency TEXT NOT NULL DEFAULT '',
      doc_date TEXT NOT NULL DEFAULT '',
      before_json TEXT,
      after_json TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_workspace_finance_audit ON workspace_finance_audit(storage_key,id);
    CREATE INDEX IF NOT EXISTS idx_workspace_finance_audit_doc ON workspace_finance_audit(storage_key,doc_type,doc_id,id);
    CREATE TABLE IF NOT EXISTS workspace_finance_lock (
      storage_key TEXT PRIMARY KEY,
      lock_date TEXT NOT NULL,
      actor_id TEXT NOT NULL DEFAULT '',
      actor_name TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    );
  `);
  ready.add(db);
}

const dateText = key => (key ? [Math.floor(key / 10000), String(Math.floor(key / 100) % 100).padStart(2, '0'), String(key % 100).padStart(2, '0')].join('/') : '');
const text = (value, max = 120) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const rowsById = rows => new Map((Array.isArray(rows) ? rows : []).filter(row => row?.id != null).map(row => [String(row.id), row]));

// ── قفل ──
function readFinanceLock(db, storageKey) {
  ensureFinanceAuditSchema(db);
  const row = db.prepare('SELECT * FROM workspace_finance_lock WHERE storage_key=?').get(storageKey);
  return row ? { date: row.lock_date, key: financeDateKey(row.lock_date), by: row.actor_name, at: row.updated_at } : null;
}

const fail = (code, status) => { throw Object.assign(new Error(code), { status }); };

// date خالی یعنی باز کردن کامل. باز کردن یا عقب بردن قفل فقط با تأیید صریح انجام می‌شود.
function setFinanceLock(db, storageKey, { date, confirm = false, actor }) {
  const current = readFinanceLock(db, storageKey);
  const key = date ? financeDateKey(date) : 0;
  if (date && (!key || !/^1[345]\d\d/.test(dateText(key)))) fail('invalid_finance_lock_date', 400);
  // شرقی‌ترین منطقه زمانی، تا «امروز» هیچ حسابی رد نشود.
  if (key > financeDateKey(new Date(Date.now() + 14 * 3600000).toISOString())) fail('finance_lock_future', 400);
  if (key === (current?.key || 0)) return current;
  const opening = key < (current?.key || 0);
  if (opening && confirm !== true) fail('finance_lock_confirm_required', 400);
  const at = Date.now();
  db.transaction(() => {
    if (!key) db.prepare('DELETE FROM workspace_finance_lock WHERE storage_key=?').run(storageKey);
    else db.prepare(`INSERT INTO workspace_finance_lock (storage_key,lock_date,actor_id,actor_name,updated_at) VALUES (?,?,?,?,?)
      ON CONFLICT(storage_key) DO UPDATE SET lock_date=excluded.lock_date,actor_id=excluded.actor_id,actor_name=excluded.actor_name,updated_at=excluded.updated_at`)
      .run(storageKey, dateText(key), String(actor?.id || ''), actorName(db, actor), at);
    insertEvents(db, storageKey, actor, [{ action: opening ? 'unlock' : 'lock', doc_type: 'period_lock', doc_date: dateText(key),
      before: { lock_date: current?.date || '' }, after: { lock_date: dateText(key) } }], at);
  })();
  return readFinanceLock(db, storageKey);
}

// ردیف‌هایی که دوره قفل را عوض می‌کنند به حالت ذخیره‌شده برمی‌گردند و بقیه همان ذخیره پذیرفته می‌شود؛ رد کردن کل
// ذخیره، صف همگام‌سازی دستگاه را برای همیشه گیر می‌انداخت. خروجی را برنامه نشان می‌دهد و روی دستگاه هم اعمال می‌کند.
function enforceFinanceLock(previousData, data, lock, { replaceAll = false } = {}) {
  const rejected = [];
  if (!lock?.key || !data || typeof data !== 'object') return rejected;
  const refuse = (collection, id, action, row) => rejected.push({ collection, id, action, row });
  for (const collection of LOCKED_COLLECTIONS) {
    const previous = previousData?.[collection];
    // سند کاملی که یک بخش را اصلاً ندارد، آن بخش را پاک می‌کند.
    if (replaceAll && !BUSINESS_ROWS.has(collection) && data[collection] === undefined && previous?.length) data[collection] = [];
    if (!Array.isArray(data[collection]) || data[collection] === previous) continue;
    const stored = rowsById(previous);
    const seen = new Set();
    const before = rejected.length;
    const rows = [];
    for (const row of data[collection]) {
      const id = String(row?.id);
      const old = stored.get(id);
      seen.add(id);
      if (row === old || row?.id == null || !financeEditLocked(collection, old, row, lock.key)) { rows.push(row); continue; }
      if (old) rows.push(old);
      refuse(collection, id, old ? 'update' : 'create', old || null);
    }
    for (const [id, old] of stored) {
      if (seen.has(id) || !financeEditLocked(collection, old, null, lock.key)) continue;
      rows.push(old);
      if (data._deletedItems?.[collection]) delete data._deletedItems[collection][id];
      refuse(collection, id, 'delete', old);
    }
    if (rejected.length > before) data[collection] = rows;
  }
  if (!rejected.length) return rejected;

  // پرونده‌ای که سندش در دوره قفل مانده، خودش هم می‌ماند تا سند بی‌صاحب نشود.
  if (Array.isArray(data.students) && Array.isArray(previousData?.students)) {
    const people = rowsById(data.students), known = rowsById(previousData.students);
    for (const item of rejected.slice()) {
      for (const id of [item.row?.student_id, item.row?.supplier_id].filter(value => value != null).map(String)) {
        if (people.has(id) || !known.has(id)) continue;
        people.set(id, known.get(id));
        data.students = [...data.students, known.get(id)];
        if (data._deletedItems?.students) delete data._deletedItems.students[id];
        rejected.push({ collection: 'students', id, action: 'delete', row: known.get(id), related: true });
      }
    }
  }
  // حرکت انبار و یادآوری همان سندِ ردشده هم نباید بماند.
  const docs = new Set(rejected.map(item => item.collection + '|' + item.id));
  const dropNew = (collection, belongs) => {
    if (!Array.isArray(data[collection]) || data[collection] === previousData?.[collection]) return;
    const known = rowsById(previousData?.[collection]);
    data[collection] = data[collection].filter(row => {
      if (row?.id == null || known.has(String(row.id)) || !belongs(row)) return true;
      rejected.push({ collection, id: String(row.id), action: 'create', row: null, related: true });
      return false;
    });
  };
  dropNew('stock_moves', row => docs.has((row.ref_type === 'purchase' ? 'purchases|' : row.ref_type === 'package' ? 'packages|' : '|') + row.ref_id));
  const refusedSales = new Set(rejected.filter(item => item.collection === 'packages' && item.action === 'create').map(item => item.id));
  if (refusedSales.size) dropNew('reminders', row => refusedSales.has(String(row.package_id)));
  return rejected;
}

// ── تغییرها ──
const isInvoiceRow = (collection, row) => collection === 'packages' && row?.invoice_id != null; // خود فاکتور یک رویداد دارد

function collectionChanges(collection, previousRows, nextRows) {
  const changes = [];
  if (!Array.isArray(nextRows) || nextRows === previousRows) return changes;
  const before = rowsById(previousRows);
  const fields = AUDIT_FIELDS[collection];
  const dateField = FINANCE_LOCK_DATE_FIELD[collection];
  const seen = new Set();
  for (const row of nextRows) {
    if (row?.id == null) continue;
    const id = String(row.id);
    const old = before.get(id);
    seen.add(id);
    if (old === row || isInvoiceRow(collection, row) || (old && isInvoiceRow(collection, old))) continue;
    if (old && financeDateKey(old[dateField]) === financeDateKey(row[dateField]) &&
        String(old.cheque?.status ?? '') === String(row.cheque?.status ?? '') && Number(old.cheque?.amount || 0) === Number(row.cheque?.amount || 0) &&
        fields.every(field => financeFieldValue(old, field) === financeFieldValue(row, field))) continue;
    changes.push({ collection, id, before: old || null, after: row });
  }
  for (const [id, old] of before) if (!seen.has(id) && !isInvoiceRow(collection, old)) changes.push({ collection, id, before: old, after: null });
  return changes;
}

function financeChanges(previousData, data) {
  return AUDITED_COLLECTIONS.flatMap(collection => collectionChanges(collection, previousData?.[collection], data?.[collection]));
}

// ذخیره سند کامل ممکن است ردیف کهنه یا حذف بی‌نام را در عمل نپذیرد؛ فقط چیزی نوشته می‌شود که واقعاً در پایگاه‌داده نشسته است.
function keepStored(db, storageKey, changes) {
  const read = db.prepare('SELECT payload FROM workspace_business_rows WHERE storage_key=? AND collection_key=? AND row_id=?');
  return changes.filter(change => {
    if (!BUSINESS_ROWS.has(change.collection)) return true;
    const row = read.get(storageKey, change.collection, change.id);
    if (!row || !change.after) return !row && !change.after;
    return !collectionChanges(change.collection, [JSON.parse(row.payload)], [change.after]).length;
  });
}

// نام‌ها همان لحظه نوشته می‌شوند تا بعد از حذف مشتری یا حساب هم گزارش خوانا بماند. فقط شناسه‌های لازم خوانده می‌شوند.
function nameReader(db, storageKey, sources) {
  const cache = new Map();
  const label = row => text([row.name || row.label, row.lname].filter(Boolean).join(' '), 80);
  const fromDb = (part, id) => {
    try {
      const row = part === 'students'
        ? db.prepare("SELECT payload v FROM workspace_business_rows WHERE storage_key=? AND collection_key='students' AND row_id=?").get(storageKey, id)
        : db.prepare(`SELECT j.value v FROM user_data_parts p, json_each(p.data) j
            WHERE p.account_id=? AND p.part_key=? AND CAST(json_extract(j.value,'$.id') AS TEXT)=? LIMIT 1`).get(storageKey, part, id);
      return row ? JSON.parse(row.v) : null;
    } catch (_) { return null; }
  };
  return (part, value) => {
    if (value == null || value === '') return '';
    const id = String(value), key = part + '|' + id;
    if (!cache.has(key)) {
      const row = sources.map(data => (Array.isArray(data?.[part]) ? data[part].find(item => String(item?.id) === id) : null)).find(Boolean) || fromDb(part, id);
      cache.set(key, (row && label(row)) || '#' + id);
    }
    return cache.get(key);
  };
}

function describe(collection, row, name) {
  if (!row) return null;
  const cheque = row.cheque ? { cheque: Number(row.cheque.status) || 0 } : {};
  const amount = Number(row.cheque && !Number(row.amount) ? row.cheque.amount : row.amount ?? row.total_amount) || 0;
  const base = { amount, currency: text(row.currency, 20), date: dateText(financeDateKey(row[FINANCE_LOCK_DATE_FIELD[collection]])) };
  const shape = {
    payments: () => ({ ...base, party: name('students', row.student_id), account: name('financial_accounts', row.account_id), method: text(row.method, 40), ...cheque, note: text(row.note) }),
    expenses: () => ({ ...base, category: text(row.category, 60), party: name('students', row.supplier_id), account: name('financial_accounts', row.account_id),
      method: text(row.payment_method, 40), ...cheque, note: text(row.description || row.note) }),
    packages: () => ({ ...base, amount: amount + (Number(row.initial_cost) || 0), party: name('students', row.student_id), item: name('package_types', row.type_id), quantity: Number(row.quantity) || 1, note: text(row.note) }),
    purchases: () => ({ ...base, party: name('students', row.supplier_id), number: text(row.invoice_no, 40), note: text(row.note) }),
    account_transfers: () => ({ ...base, account: name('financial_accounts', row.from_account_id), to_account: name('financial_accounts', row.to_account_id), note: text(row.note) }),
    sale_returns: () => ({ ...base, party: name('students', row.student_id), item: text(row.item, 80), quantity: Number(row.quantity) || 0, mode: text(row.mode, 20), note: text(row.reason) }),
    invoices: () => ({ ...base, party: text(row.customer_name, 80), number: String(row.number || ''), due: text(row.due_date_jalali, 10), status: row.status, note: text(row.void_reason || row.description) }),
  }[collection]();
  for (const key of Object.keys(shape)) if (shape[key] === '') delete shape[key];
  return shape;
}

const titleOf = (collection, view) => {
  if (collection === 'account_transfers') return `${view.account || '—'} ← ${view.to_account || '—'}`;
  if (collection === 'invoices') return [`${view.status === 'quote' ? 'پیش‌فاکتور' : 'فاکتور'} ${view.number || ''}`.trim(), view.party].filter(Boolean).join(' — ');
  if (collection === 'expenses') return [view.category, view.party || view.note].filter(Boolean).join(' — ');
  return [view.party, view.item].filter(Boolean).join(' — ');
};

function toEvents(changes, name) {
  const groups = new Map();
  for (const change of changes) {
    const action = !change.before ? 'create' : !change.after ? 'delete' : !change.before.cancelled_at && change.after.cancelled_at ? 'cancel' : 'update';
    const key = change.collection + '|' + action;
    if (!groups.has(key)) groups.set(key, { action, collection: change.collection, list: [] });
    groups.get(key).list.push(change);
  }
  const events = [];
  for (const { action, collection, list } of groups.values()) {
    const limit = GROUP_LIMIT[action] || Infinity;
    // ثبت گروهی کلاً یک ردیف است؛ در حذف و ویرایش، بقیه بعد از سقف خلاصه می‌شوند.
    const single = list.length <= limit ? list : action === 'create' ? [] : list.slice(0, limit);
    const rest = list.slice(single.length);
    for (const change of single) {
      const before = describe(collection, change.before, name), after = describe(collection, change.after, name);
      const view = after || before;
      const event = { action, doc_type: collection, doc_id: change.id, title: titleOf(collection, view), amount: view.amount, currency: view.currency, doc_date: view.date };
      if (before && after && action === 'update') {
        const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(key => before[key] !== after[key]);
        if (!changed.length) continue;
        // خالی شدن یک خانه هم باید دیده شود.
        const pick = side => Object.fromEntries(changed.map(key => [key, side[key] ?? '']));
        Object.assign(event, { before: pick(before), after: pick(after) });
      } else Object.assign(event, { before: action === 'create' ? null : before, after: action === 'delete' ? null : after });
      events.push(event);
    }
    if (rest.length) {
      const rows = rest.map(change => change.after || change.before);
      const dates = rows.map(row => financeDateKey(row[FINANCE_LOCK_DATE_FIELD[collection]])).filter(Boolean).sort((a, b) => a - b);
      const currencies = new Set(rows.map(row => text(row.currency, 20)));
      const amount = currencies.size === 1 ? rows.reduce((sum, row) => sum + (Number(row.amount ?? row.total_amount) || 0), 0) : null;
      events.push({ action, doc_type: collection, title: '', amount, currency: [...currencies][0] || '', doc_date: dateText(dates[dates.length - 1]),
        after: { count: rest.length, from: dateText(dates[0]), to: dateText(dates[dates.length - 1]) } });
    }
  }
  return events;
}

// ── نوشتن و خواندن ──
function actorName(db, actor) {
  if (actor?.name) return text(actor.name, 80);
  try {
    const row = db.prepare('SELECT name,email FROM accounts WHERE id=?').get(String(actor?.id || ''));
    return text(row?.name || row?.email, 80);
  } catch (_) { return ''; }
}

function insertEvents(db, storageKey, actor, events, at = Date.now()) {
  if (!events.length) return;
  ensureFinanceAuditSchema(db);
  const put = db.prepare(`INSERT INTO workspace_finance_audit
    (storage_key,at,actor_id,actor_name,action,doc_type,doc_id,title,amount,currency,doc_date,before_json,after_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const name = actorName(db, actor);
  const json = value => (value && Object.keys(value).length ? JSON.stringify(value) : null);
  db.transaction(() => {
    let last = 0;
    for (const event of events) {
      last = Number(put.run(storageKey, at, String(actor?.id || ''), name, event.action, event.doc_type, String(event.doc_id ?? ''), text(event.title, 160),
        event.amount ?? null, event.currency || '', event.doc_date || '', json(event.before), json(event.after)).lastInsertRowid);
    }
    if (Math.floor(last / 500) !== Math.floor((last - events.length) / 500)) {
      db.prepare(`DELETE FROM workspace_finance_audit WHERE storage_key=? AND id<=(
        SELECT id FROM workspace_finance_audit WHERE storage_key=? ORDER BY id DESC LIMIT 1 OFFSET ?)`).run(storageKey, storageKey, MAX_ROWS_PER_WORKSPACE);
    }
  })();
}

// تاریخچه هیچ‌وقت نباید جلوی ذخیره پول را بگیرد.
function safely(write) {
  try { write(); }
  catch (error) { require('./logger').logger.error('finance_audit_failed', { error }); }
}

function recordFinanceChanges(db, storageKey, actor, previousData, data) {
  safely(() => {
    const changes = financeChanges(previousData, data);
    if (!changes.length) return;
    insertEvents(db, storageKey, actor, toEvents(keepStored(db, storageKey, changes), nameReader(db, storageKey, [data, previousData])));
  });
}

function recordFinanceRow(db, storageKey, actor, collection, row) {
  safely(() => insertEvents(db, storageKey, actor, toEvents([{ collection, id: String(row.id), before: null, after: row }], nameReader(db, storageKey, []))));
}

function recordFinanceRestore(db, storageKey, actor, title) {
  safely(() => insertEvents(db, storageKey, actor, [{ action: 'restore', doc_type: 'backup', title }]));
}

// ── فاکتور ──
// عمل فاکتور همه‌چیز را در همان سند عوض می‌کند، پس حالت قبل پیش از شروع نگه داشته می‌شود.
function snapshotInvoiceDocs(data) {
  const copy = rows => (Array.isArray(rows) ? rows : []).filter(Boolean).map(row => ({ ...row }));
  return { packages: copy(data?.packages), payments: copy(data?.payments), financial_accounts: data?.financial_accounts, students: data?.students,
    invoices: copy(data?.invoices).map(row => ({ ...row, returns: (row.returns || []).map(entry => ({ ...entry })) })) };
}

function finishInvoiceAction(db, storageKey, actor, before, data) {
  const lock = readFinanceLock(db, storageKey);
  const oldInvoices = rowsById(before.invoices), nextInvoices = rowsById(data.invoices);
  const ids = new Set([...oldInvoices.keys(), ...nextInvoices.keys()]);
  if (lock) {
    const blocked = collection => {
      const old = rowsById(before[collection]), next = rowsById(data[collection]);
      return [...new Set([...old.keys(), ...next.keys()])].some(id => financeEditLocked(collection, old.get(id), next.get(id), lock.key));
    };
    if ([...ids].some(id => financeEditLocked('invoices', oldInvoices.get(id), nextInvoices.get(id), lock.key)) || blocked('packages') || blocked('payments')) {
      fail('finance_period_locked', 409);
    }
  }
  safely(() => {
    const name = nameReader(db, storageKey, [data, before]);
    const events = [];
    for (const id of ids) {
      const old = oldInvoices.get(id), next = nextInvoices.get(id);
      const wasReal = old && old.status !== 'draft' ? old : null, isReal = next && next.status !== 'draft' ? next : null;
      if (!wasReal && !isReal) continue;
      const beforeView = describe('invoices', wasReal, name), afterView = describe('invoices', isReal, name);
      const view = afterView || beforeView;
      const head = { doc_type: 'invoices', doc_id: id, title: titleOf('invoices', view), amount: view.amount, currency: view.currency, doc_date: view.date };
      if (!wasReal) events.push({ ...head, action: 'create', after: afterView });
      else if (!isReal) events.push({ ...head, action: 'delete', before: beforeView });
      else if (wasReal.status !== 'void' && isReal.status === 'void') events.push({ ...head, action: 'void', before: { status: 'final' }, after: { status: 'void', note: text(isReal.void_reason) } });
      else if ((wasReal.due_date_jalali || '') !== (isReal.due_date_jalali || '')) events.push({ ...head, action: 'update', before: { due: wasReal.due_date_jalali || '' }, after: { due: isReal.due_date_jalali } });
      else if (!!wasReal.quote_closed_at !== !!isReal.quote_closed_at) {
        const word = row => ({ status: row.quote_closed_at ? 'quote_closed' : 'quote' });
        events.push({ ...head, action: 'update', before: word(wasReal), after: word(isReal) });
      }
      const oldReturns = rowsById(wasReal?.returns);
      for (const entry of isReal?.returns || []) {
        const known = oldReturns.get(String(entry.id));
        if (known && (known.cancelled_at || !entry.cancelled_at)) continue;
        const detail = { amount: entry.amount, date: entry.date_jalali, party: text(isReal.customer_name, 80), mode: entry.settlement, note: text(entry.reason) };
        if (!detail.note) delete detail.note;
        events.push({ action: known ? 'cancel' : 'create', doc_type: 'invoice_returns', doc_id: entry.id, title: titleOf('invoices', view), amount: entry.amount, currency: view.currency,
          doc_date: entry.date_jalali, ...(known ? { before: detail } : { after: detail }) });
      }
    }
    // دریافت هنگام صدور برای هر قلم یک ردیف می‌سازد؛ در گزارش یک دریافت است.
    const merged = new Map();
    const changes = [];
    for (const change of collectionChanges('payments', before.payments, data.payments)) {
      const row = change.after;
      if (change.before || !row?.invoice_id || row.invoice_return_id || row.cheque) { changes.push(change); continue; }
      const known = merged.get(row.invoice_id);
      if (known) known.after.amount += Number(row.amount) || 0;
      else { const first = { ...change, after: { ...row } }; merged.set(row.invoice_id, first); changes.push(first); }
    }
    insertEvents(db, storageKey, actor, [...events, ...toEvents(changes, name)]);
  });
}

function listFinanceAudit(db, storageKey, { type = '', actor = '', from = 0, to = 0, cursor = 0, limit = 50, docs = '' } = {}) {
  ensureFinanceAuditSchema(db);
  const where = ['storage_key=?'], params = [storageKey];
  if (type) {
    const types = type === 'returns' ? ['sale_returns', 'invoice_returns'] : DOC_TYPES.includes(type) ? [type] : [];
    if (!types.length) return { items: [], next_cursor: null };
    where.push(`doc_type IN (${types.map(() => '?').join(',')})`);
    params.push(...types);
  }
  // تاریخچه یک سند: «payments:12» یا فاکتور همراه مرجوعی‌هایش، «invoices:a,invoice_returns:b».
  if (docs) {
    const pairs = String(docs).split(',').slice(0, 30).map(item => /^([a-z_]+):([\w-]{1,100})$/.exec(item)).filter(match => match && DOC_TYPES.includes(match[1]));
    if (!pairs.length) return { items: [], next_cursor: null };
    where.push(`(${pairs.map(() => '(doc_type=? AND doc_id=?)').join(' OR ')})`);
    pairs.forEach(match => params.push(match[1], match[2]));
  }
  if (actor) { where.push('actor_id=?'); params.push(String(actor)); }
  if (Number(from) > 0) { where.push('at>=?'); params.push(Number(from)); }
  if (Number(to) > 0) { where.push('at<?'); params.push(Number(to)); }
  if (Number(cursor) > 0) { where.push('id<?'); params.push(Number(cursor)); }
  const size = Math.min(200, Math.max(1, Number(limit) || 50));
  const rows = db.prepare(`SELECT * FROM workspace_finance_audit WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`).all(...params, size + 1);
  const items = rows.slice(0, size).map(({ storage_key, before_json, after_json, ...row }) => ({
    ...row, before: before_json ? JSON.parse(before_json) : null, after: after_json ? JSON.parse(after_json) : null }));
  return { items, next_cursor: rows.length > size ? items[items.length - 1].id : null };
}

function listFinanceActors(db, storageKey) {
  ensureFinanceAuditSchema(db);
  // نام از آخرین ردیف هر نفر؛ اگر نامش را عوض کرده باشد همان تازه می‌آید.
  return db.prepare(`SELECT a.actor_id id, a.actor_name name FROM workspace_finance_audit a
    JOIN (SELECT MAX(id) id FROM workspace_finance_audit WHERE storage_key=? GROUP BY actor_id) m ON m.id=a.id ORDER BY a.actor_name`).all(storageKey);
}

module.exports = { ensureFinanceAuditSchema, readFinanceLock, setFinanceLock, enforceFinanceLock, financeChanges, recordFinanceChanges,
  recordFinanceRow, recordFinanceRestore, snapshotInvoiceDocs, finishInvoiceAction, listFinanceAudit, listFinanceActors, DOC_TYPES, MAX_ROWS_PER_WORKSPACE };
