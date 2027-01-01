'use strict';

// ثبت خودکار تراکنش از پیامک بانک (۱۴۰۵/۱۰/۱۱).
// نسخه اندروید تیم‌پالس فقط پیامک فرستنده‌هایی را می‌فرستد که خود کاربر اضافه کرده است.
// متن همین‌جا خوانده می‌شود و نه ذخیره می‌شود و نه در لاگ می‌آید؛ فقط مبلغ، نوع، تاریخ، نام بانک و رقم‌های آخر حساب می‌ماند.
// برداشتِ روشن همان لحظه هزینه می‌شود؛ واریز و هر مورد مشکوک منتظر تأیید کاربر می‌ماند.

const crypto = require('crypto');
const { parseBankSms } = require('../../app-banksms');
const { financeDateKey, financeEditLocked } = require('../../app-allocations');
const { loadWorkspaceMeta, loadDocumentParts, loadWorkspaceDocument, writeWorkspaceDocument } = require('./documentStore');
const { hasMigratedCollection } = require('./businessStore');
const { readFinanceLock, recordFinanceRow, ensureFinanceAuditSchema } = require('./financeAudit');
const { jalaliDayNumber } = require('./invoices');
const { workspaceStorageKey } = require('./teamAccessSchema');

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_DEVICES = 5;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const KEEP_DAYS = 120;

const fail = (code, status = 400) => { throw Object.assign(new Error(code), { status }); };
const hash = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
const fa = value => String(value).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const money = value => fa(Math.round(Number(value) || 0).toLocaleString('en-US'));

const ready = new WeakSet();
function ensureBankSmsSchema(db) {
  // Initialize outside any transaction that might roll back the lazily-created audit tables.
  ensureFinanceAuditSchema(db);
  if (ready.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS bank_sms_pair_codes (
      code_hash TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bank_sms_devices (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bank_sms_devices_account ON bank_sms_devices(account_id, workspace_id);
    CREATE TABLE IF NOT EXISTS bank_sms_items (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      uid TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT '',
      amount REAL NOT NULL,
      unit TEXT NOT NULL DEFAULT 'rial',
      date_jalali TEXT NOT NULL,
      account_key TEXT NOT NULL DEFAULT '',
      account_tail TEXT NOT NULL DEFAULT '',
      bank TEXT NOT NULL DEFAULT '',
      transfer INTEGER NOT NULL DEFAULT 0,
      clear INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      expense_id TEXT NOT NULL DEFAULT '',
      received_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(account_id, workspace_id, uid)
    );
    CREATE INDEX IF NOT EXISTS idx_bank_sms_items_status ON bank_sms_items(account_id, workspace_id, status, received_at);
  `);
  ready.add(db);
}

// ── گوشی‌ها ──
function createPairCode(db, accountId, workspaceId, now = Date.now()) {
  ensureBankSmsSchema(db);
  const code = Array.from({ length: 8 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join('');
  db.prepare('DELETE FROM bank_sms_pair_codes WHERE expires_at<? OR (account_id=? AND workspace_id=?)').run(now, accountId, workspaceId);
  db.prepare('INSERT INTO bank_sms_pair_codes VALUES (?,?,?,?)').run(hash(code), accountId, workspaceId, now + CODE_TTL_MS);
  return { code, expires_at: now + CODE_TTL_MS };
}

function pairDevice(db, rawCode, name, now = Date.now()) {
  ensureBankSmsSchema(db);
  const code = clean(rawCode, 40).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return db.transaction(() => {
    const row = code.length === 8 && db.prepare('SELECT * FROM bank_sms_pair_codes WHERE code_hash=?').get(hash(code));
    if (!row || row.expires_at < now) fail('invalid_pair_code', 400);
    db.prepare('DELETE FROM bank_sms_pair_codes WHERE code_hash=?').run(row.code_hash);
    const token = crypto.randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO bank_sms_devices VALUES (?,?,?,?,?,?,?)')
      .run(crypto.randomUUID(), row.account_id, row.workspace_id, hash(token), clean(name, 60) || 'گوشی اندروید', now, now);
    // بیشتر از سقف: قدیمی‌ترین‌ها جدا می‌شوند.
    for (const old of db.prepare('SELECT id FROM bank_sms_devices WHERE account_id=? AND workspace_id=? ORDER BY last_seen_at DESC LIMIT -1 OFFSET ?')
      .all(row.account_id, row.workspace_id, MAX_DEVICES)) db.prepare('DELETE FROM bank_sms_devices WHERE id=?').run(old.id);
    return { token, account_id: row.account_id, workspace_id: row.workspace_id };
  })();
}

function deviceByToken(db, token) {
  ensureBankSmsSchema(db);
  if (!/^[A-Za-z0-9_-]{43}$/.test(String(token || ''))) return null;
  return db.prepare('SELECT * FROM bank_sms_devices WHERE token_hash=?').get(hash(token)) || null;
}

const listDevices = (db, accountId, workspaceId) => {
  ensureBankSmsSchema(db);
  return db.prepare('SELECT id,name,created_at,last_seen_at FROM bank_sms_devices WHERE account_id=? AND workspace_id=? ORDER BY last_seen_at DESC').all(accountId, workspaceId);
};
const ownerKey = (accountId, workspaceId) => hash(`bank-sms-owner:${accountId}:${workspaceId}`).slice(0, 32);
const removeDevice = (db, accountId, id) => {
  ensureBankSmsSchema(db);
  return db.prepare('DELETE FROM bank_sms_devices WHERE id=? AND account_id=?').run(String(id), accountId).changes > 0;
};

// ── ثبت در حساب ──
function tehranToday(at) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'Asia/Tehran' })
    .formatToParts(new Date(at)).map(part => [part.type, Number(part.value)]));
  return [parts.year, parts.month, parts.day];
}
const dateText = ([y, m, d]) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;

const WRITE_PARTS = ['expenses', 'account_transfers', 'financial_accounts'];
function openWorkspace(db, storageKey, extraParts = []) {
  const meta = loadWorkspaceMeta(db, storageKey);
  if (!meta) return null;
  // بخش‌به‌بخش فقط وقتی هزینه‌ها ردیفی ذخیره شده‌اند؛ سند قدیمی یک‌جا خوانده و نوشته می‌شود.
  const parts = meta.layout === 'parts' && hasMigratedCollection(db, storageKey, 'expenses');
  const data = (parts ? loadDocumentParts(db, storageKey, [...new Set([...WRITE_PARTS, ...extraParts])]) : loadWorkspaceDocument(db, storageKey))?.data;
  return data ? { data, save: () => writeWorkspaceDocument(db, storageKey, data, { replaceAll: !parts }) } : null;
}

const mainCurrency = data => clean(data.meta?.mainCurrency, 20) || 'تومان';
function amountInMain(item, currency) {
  if (currency === 'تومان') return item.unit === 'toman' ? item.amount : Math.round(item.amount / 10);
  if (currency === 'ریال') return item.unit === 'toman' ? Math.round(item.amount * 10) : item.amount;
  return 0;
}
const accountsFor = (data, key) => (key ? (data.financial_accounts || []).filter(row => (row?.sms_tails || []).includes(key)) : []);

// چرا این برداشت خودکار ثبت نمی‌شود؛ خالی یعنی ثبت شود.
function holdReason(db, storageKey, data, item, accountId) {
  const currency = mainCurrency(data);
  const amount = amountInMain(item, currency);
  if (!(amount > 0)) return 'currency';
  if (!accountId) return 'unknown_account';
  const lock = readFinanceLock(db, storageKey);
  if (lock && financeEditLocked('expenses', null, { date_jalali: item.date_jalali }, lock.key)) return 'locked';
  const day = jalaliDayNumber(item.date_jalali);
  const near = row => Number(row?.amount) === amount && Math.abs((jalaliDayNumber(dateText(splitKey(financeDateKey(row.date_jalali)))) ?? -9) - day) <= 1;
  const sameAccount = value => value == null || value === '' || String(value) === String(accountId);
  // همان برداشت را شاید کسی پیش از رسیدن پیامک دستی ثبت کرده باشد (هزینه، پرداخت به تأمین‌کننده، حقوق یا انتقال).
  if ((data.expenses || []).some(row => (row?.source !== 'bank_sms' || row.bank_sms_shared === true) && near(row) && sameAccount(row.account_id))) return 'maybe_recorded';
  if ((data.account_transfers || []).some(row => near(row) && String(row.from_account_id) === String(accountId))) return 'maybe_recorded';
  return '';
}
const splitKey = key => [Math.floor(key / 10000), Math.floor(key / 100) % 100, key % 100];

function addExpense(db, storageKey, workspace, item, accountId, actorId, now, shared = false) {
  const { data } = workspace;
  const account = (data.financial_accounts || []).find(row => String(row?.id) === String(accountId));
  if (!account) fail('account_not_found', 404);
  data.expenses ||= [];
  const used = new Set(data.expenses.map(row => String(row?.id)));
  const gone = data._deletedItems?.expenses || {};
  let id = now * 1000 + crypto.randomInt(1000); // هم‌شکل شناسه‌های خود برنامه
  while (used.has(String(id)) || Object.hasOwn(gone, String(id))) id += 1;
  const stamp = new Date(now).toISOString();
  const source = [item.bank && `بانک ${item.bank}`, item.account_tail && `حساب …${fa(item.account_tail)}`].filter(Boolean).join(' · ');
  const expense = {
    id, created_at: stamp, updated_at: stamp, amount: amountInMain(item, mainCurrency(data)), date_jalali: item.date_jalali,
    category: 'سایر', payment_method: item.transfer ? 'انتقال بانکی' : 'کارت', account_id: account.id,
    description: `برداشت از پیامک بانک${source ? ` (${source})` : ''}`,
    repeat_months: 0, reminder_days: 0, receipts: [], source: 'bank_sms', bank_sms_id: item.id, bank_sms_review: true, ...(shared ? { bank_sms_shared: true } : {}),
  };
  data.expenses.push(expense);
  db.prepare("UPDATE bank_sms_items SET status='recorded', reason='', expense_id=? WHERE id=?").run(String(id), item.id);
  recordFinanceRow(db, storageKey, { id: actorId }, 'expenses', expense);
  return expense;
}

const accountName = (data, id) => clean((data?.financial_accounts || []).find(row => String(row?.id) === String(id))?.name, 40);
const itemAmountText = item => `${money(item.amount)} ${item.unit === 'toman' ? 'تومان' : 'ریال'}`;
const PENDING_TEXT = {
  unknown_account: 'این پیامک مال کدام حساب است؟ یک بار انتخاب کنید تا دفعه‌های بعد خودش ثبت شود.',
  maybe_recorded: 'همین مبلغ نزدیک همین تاریخ قبلاً ثبت شده؛ برای دوبار نشدن، تأیید شما لازم است.',
  cheque: 'درباره چک است؛ اگر چک را در تیم‌پالس دارید همان‌جا وصولش کنید.',
  locked: 'تاریخش در دوره مالی قفل‌شده است.',
  currency: 'ارز اصلی حساب شما تومان یا ریال نیست.',
  unclear: 'نوع یا مبلغ پیامک روشن نبود.',
};

// نتیجه برای اعلان گوشی؛ متن‌ها اینجاست تا عوض کردنشان نصب دوباره برنامه نخواهد.
function notice(item, data) {
  const where = accountName(data, item.recorded_account);
  if (item.status === 'recorded') return { title: `برداشت ${itemAmountText(item)} ثبت شد`, body: `${where ? `از «${where}» کم شد. ` : ''}برای نوشتن دسته هزینه بزنید.` };
  if (item.kind === 'in') return { title: `واریز ${itemAmountText(item)}؛ از طرف چه کسی؟`, body: 'نام مشتری را انتخاب و دریافت را در مانده حسابش ثبت کنید.' };
  return { title: `${item.kind === 'out' ? 'برداشت' : 'تراکنش'} ${itemAmountText(item)} منتظر شماست`, body: PENDING_TEXT[item.reason] || PENDING_TEXT.unclear };
}

function ingestBankSms(db, device, { uid, sender, text, received_at: receivedAt }, now = Date.now()) {
  ensureBankSmsSchema(db);
  const key = clean(uid, 80);
  if (!/^[a-f0-9]{64}$/.test(key) || typeof text !== 'string' || !text.trim() || text.length > 2000) fail('invalid_sms');
  const received = Number(receivedAt) > now - 400 * 86400000 && Number(receivedAt) < now + 86400000 ? Number(receivedAt) : now;
  const storageKey = workspaceStorageKey(device.account_id, device.workspace_id);
  const parsed = parseBankSms(text, tehranToday(received));
  if (parsed.secret) return { status: 'ignored' };
  if (!parsed.ok) return { status: 'unreadable', title: 'پیامک بانک خوانده نشد', body: 'مبلغ تراکنش در متن پیدا نشد؛ اگر تراکنش است دستی ثبتش کنید.' };
  return db.transaction(() => {
    db.prepare('UPDATE bank_sms_devices SET last_seen_at=? WHERE id=?').run(now, device.id);
    const known = db.prepare('SELECT * FROM bank_sms_items WHERE account_id=? AND workspace_id=? AND uid=?').get(device.account_id, device.workspace_id, key);
    if (known) return { status: known.status, duplicate: true };
    const [main, second] = parsed.amounts;
    const item = {
      id: crypto.randomUUID(), account_id: device.account_id, workspace_id: device.workspace_id, uid: key,
      kind: parsed.kind || '', amount: main.value, unit: parsed.unit, date_jalali: dateText(parsed.date || tehranToday(received)),
      // بانکی که شماره حساب را در پیامک نمی‌نویسد، با نام فرستنده شناخته می‌شود.
      account_key: parsed.accountTail || `sender:${clean(sender, 40)}`, account_tail: parsed.accountTail, bank: parsed.bank,
      transfer: parsed.transfer ? 1 : 0, clear: parsed.kind && main.score >= 5 && !(second && second.score >= main.score) ? 1 : 0,
      status: 'pending', reason: '', expense_id: '', received_at: received, created_at: now,
    };
    if (item.kind === 'out' && /چک/.test(text)) item.reason = 'cheque';
    else if (!item.clear) item.reason = 'unclear';
    db.prepare(`INSERT INTO bank_sms_items (${Object.keys(item).join(',')}) VALUES (${Object.keys(item).map(name => '@' + name).join(',')})`).run(item);
    db.prepare("DELETE FROM bank_sms_items WHERE account_id=? AND workspace_id=? AND status<>'pending' AND created_at<?")
      .run(device.account_id, device.workspace_id, now - KEEP_DAYS * 86400000);
    const workspace = openWorkspace(db, storageKey);
    const data = workspace?.data;
    if (item.kind === 'out' && !item.reason) tryAutoRecord(db, storageKey, workspace, item, device.account_id, now) && workspace.save();
    return { status: item.status, kind: item.kind, item_id: item.id, ...notice(item, data) };
  }).immediate();
}

function tryAutoRecord(db, storageKey, workspace, item, actorId, now) {
  const accounts = workspace ? accountsFor(workspace.data, item.account_key) : [];
  const accountId = accounts.length === 1 ? accounts[0].id : null;
  const reason = workspace ? holdReason(db, storageKey, workspace.data, item, accountId) : 'unknown_account';
  if (reason) {
    item.reason = reason;
    db.prepare('UPDATE bank_sms_items SET reason=? WHERE id=?').run(reason, item.id);
    return null;
  }
  const expense = addExpense(db, storageKey, workspace, item, accountId, actorId, now);
  Object.assign(item, { status: 'recorded', reason: '', expense_id: String(expense.id), recorded_account: accountId });
  return expense;
}

// تأیید کاربر برای یک برداشت منتظر. حساب انتخاب‌شده به رقم‌های آخر پیامک وصل می‌ماند و بقیه منتظرهای همان حساب هم ثبت می‌شوند.
function recordBankSmsItem(db, accountId, workspaceId, id, financialAccountId, now = Date.now()) {
  ensureBankSmsSchema(db);
  const storageKey = workspaceStorageKey(accountId, workspaceId);
  return db.transaction(() => {
    const item = db.prepare('SELECT * FROM bank_sms_items WHERE id=? AND account_id=? AND workspace_id=?').get(String(id), accountId, workspaceId);
    if (!item) fail('item_not_found', 404);
    if (item.status !== 'pending') fail('item_already_done', 409);
    if (item.kind === 'in') fail('invalid_kind', 400); // deposit can never be posted as expense
    const workspace = openWorkspace(db, storageKey);
    const account = (workspace?.data.financial_accounts || []).find(row => String(row?.id) === String(financialAccountId));
    if (!account) fail('account_not_found', 404);
    const blocked = holdReason(db, storageKey, workspace.data, item, account.id);
    if (blocked === 'locked') fail('finance_period_locked', 409);
    if (blocked === 'currency') fail('unsupported_currency', 409);
    const learned = !accountsFor(workspace.data, item.account_key).some(row => row === account);
    for (const row of workspace.data.financial_accounts) {
      const tails = Array.isArray(row?.sms_tails) ? row.sms_tails : [];
      if (row === account ? tails.includes(item.account_key) : !tails.includes(item.account_key)) continue;
      row.sms_tails = row === account ? [...tails, item.account_key] : tails.filter(tail => tail !== item.account_key);
      row.updated_at = new Date(now).toISOString();
    }
    const expenses = [addExpense(db, storageKey, workspace, item, account.id, accountId, now)];
    if (learned) {
      const waiting = db.prepare("SELECT * FROM bank_sms_items WHERE account_id=? AND workspace_id=? AND status='pending' AND kind='out' AND reason='unknown_account' AND account_key=? ORDER BY received_at")
        .all(accountId, workspaceId, item.account_key);
      for (const row of waiting) {
        const expense = tryAutoRecord(db, storageKey, workspace, row, accountId, now);
        if (expense) expenses.push(expense);
      }
    }
    workspace.save();
    return { expenses, recorded: expenses.length };
  }).immediate();
}


/** Only parsed financial metadata crosses the network for shared SMS, never its original text.
 * Quick posting is owner-only and performed in the same workspace lock/DB transaction as bank ingestion. */
function quickAccount(data, selectedId) {
  const account = (data.financial_accounts || []).find(row => String(row?.id) === String(selectedId));
  if (!account || account.archived || account.deleted_at) fail('account_not_found', 404);
  const currency = mainCurrency(data);
  if (!['تومان','ریال'].includes(currency)) fail('unsupported_currency', 409);
  if (account.currency && account.currency !== currency) fail('account_currency_mismatch', 409);
  return account;
}
function quickDate(date, now) {
  if (typeof date !== 'string' || !/^1[34]\d{2}\/\d{2}\/\d{2}$/.test(date)) fail('invalid_date');
  const [y,m,d] = date.split('/').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > (m <= 6 ? 31 : 30) || !Number.isFinite(jalaliDayNumber(date)) || financeDateKey(date) > financeDateKey(dateText(tehranToday(now)))) fail('invalid_date');
  return date;
}
function quickDuplicate(data, item, accountId) {
  const amount = amountInMain(item, mainCurrency(data));
  const day = jalaliDayNumber(item.date_jalali);
  const near = row => Number(row?.amount) === amount && (!row.currency || row.currency === mainCurrency(data)) &&
    Math.abs((jalaliDayNumber(dateText(splitKey(financeDateKey(row.date_jalali)))) ?? -100000) - day) <= 1;
  const accountMatches = row => !row.account_id || String(row.account_id) === String(accountId);
  if (item.kind === 'in') return (data.payments || []).some(row => near(row) && accountMatches(row) && (!row.cheque || row.amount > 0)) ||
    (data.account_transfers || []).some(row => near(row) && String(row.to_account_id) === String(accountId));
  return (data.expenses || []).some(row => near(row) && accountMatches(row)) ||
    (data.account_transfers || []).some(row => near(row) && String(row.from_account_id) === String(accountId));
}
function ensureQuickDateUnlocked(db, storageKey, collection, date) {
  const lock = readFinanceLock(db, storageKey);
  if (lock && financeEditLocked(collection, null, { date_jalali: date }, lock.key)) fail('finance_period_locked', 409);
}
function quickPayment(db, storageKey, workspace, item, account, customerId, actorId, now, confirmDuplicate = false) {
  const { data } = workspace;
  const customer = (data.students || []).find(row => String(row.id) === String(customerId) && !row.archived && !row.deleted_at);
  if (!customer) fail('customer_not_found', 404);
  data.payments ||= [];
  const existing = data.payments.find(row => row.bank_sms_id === item.id);
  if (existing) fail('item_already_done', 409);
  ensureQuickDateUnlocked(db, storageKey, 'payments', item.date_jalali);
  if (!confirmDuplicate && quickDuplicate(data, item, account.id)) fail('possible_duplicate', 409);
  const amount = amountInMain(item, mainCurrency(data));
  if (!Number.isSafeInteger(amount) || amount <= 0) fail('invalid_amount');
  const used = new Set(data.payments.map(row => String(row.id)));
  const gone = data._deletedItems?.payments || {};
  let id = now * 1000 + crypto.randomInt(1000);
  while (used.has(String(id)) || Object.hasOwn(gone, String(id))) id++;
  const stamp = new Date(now).toISOString();
  // This is a general receipt against the selected customer's balance, not an inferred invoice allocation.
  const payment = { id, package_id: null, student_id: customer.id, amount, currency: mainCurrency(data),
    date_jalali: item.date_jalali, method: 'کارت‌به‌کارت', account_id: account.id, note: 'واریز از پیامک بانک',
    source: 'bank_sms', bank_sms_id: item.id, created_at: stamp, updated_at: stamp };
  data.payments.push(payment);
  db.prepare("UPDATE bank_sms_items SET status='done', reason='' WHERE id=?").run(item.id);
  recordFinanceRow(db, storageKey, { id: actorId }, 'payments', payment);
  return payment;
}
function recordBankSmsReceipt(db, accountId, workspaceId, id, financialAccountId, customerId, now = Date.now(), confirmDuplicate = false) {
  ensureBankSmsSchema(db);
  const storageKey = workspaceStorageKey(accountId, workspaceId);
  return db.transaction(() => {
    const item = db.prepare('SELECT * FROM bank_sms_items WHERE id=? AND account_id=? AND workspace_id=?').get(String(id), accountId, workspaceId);
    if (!item) fail('item_not_found', 404);
    if (item.status !== 'pending') fail('item_already_done', 409);
    if (item.kind !== 'in' || !item.clear || item.reason) fail('unclear_transaction', 409);
    const workspace = openWorkspace(db, storageKey, ['students', 'payments']);
    if (!workspace) fail('workspace_not_found', 404);
    const account = quickAccount(workspace.data, financialAccountId);
    const payment = quickPayment(db, storageKey, workspace, item, account, customerId, accountId, now, confirmDuplicate === true);
    workspace.save();
    return { payment };
  }).immediate();
}
function recordSharedBankSms(db, accountId, workspaceId, input, now = Date.now()) {
  ensureBankSmsSchema(db);
  const storageKey = workspaceStorageKey(accountId, workspaceId);
  const { kind, unit } = input || {};
  const amount = Number(input?.amount), tail = String(input?.account_tail || '');
  if (!['in','out'].includes(kind) || !['rial','toman'].includes(unit) || !Number.isSafeInteger(amount) || amount <= 0 || amount > 1e15 ||
      (tail && !/^\d{3,4}$/.test(tail))) fail('invalid_sms');
  const date = quickDate(input.date, now);
  return db.transaction(() => {
    const workspace = openWorkspace(db, storageKey, ['students', 'payments']);
    if (!workspace) fail('workspace_not_found', 404);
    const account = quickAccount(workspace.data, input.account_id);
    const known = accountsFor(workspace.data, tail);
    // Only the known account gets the one-tap withdrawal; a different account must use the detailed form.
    if (kind === 'out' && (known.length !== 1 || String(known[0].id) !== String(account.id))) fail('unknown_account', 409);
    const item = { id: crypto.randomUUID(), account_id: accountId, workspace_id: workspaceId,
      uid: '', kind, amount, unit, date_jalali: date, account_key: tail, account_tail: tail, bank: '', transfer: input.transfer === true ? 1 : 0,
      clear: 1, status: 'pending', reason: '', expense_id: '', received_at: now, created_at: now };
    const exact = amountInMain(item, mainCurrency(workspace.data));
    if (!Number.isSafeInteger(exact) || exact <= 0) fail('invalid_amount');
    // Fingerprint of non-secret structured data. Exact repeats are blocked in this workspace; same day/amount
    // real distinct transactions can still be entered via the detailed form after the duplicate warning.
    item.uid = hash(JSON.stringify(['shared-bank-sms', kind, date, exact, mainCurrency(workspace.data), String(account.id)]));
    if (db.prepare('SELECT 1 FROM bank_sms_items WHERE account_id=? AND workspace_id=? AND uid=?').get(accountId, workspaceId, item.uid)) fail('item_already_done', 409);
    if (quickDuplicate(workspace.data, item, account.id)) fail('possible_duplicate', 409);
    ensureQuickDateUnlocked(db, storageKey, kind === 'in' ? 'payments' : 'expenses', date);
    db.prepare('INSERT INTO bank_sms_items (' + Object.keys(item).join(',') + ') VALUES (' + Object.keys(item).map(name => '@' + name).join(',') + ')').run(item);
    const result = kind === 'in'
      ? { payment: quickPayment(db, storageKey, workspace, item, account, input.customer_id, accountId, now) }
      : { expense: addExpense(db, storageKey, workspace, item, account.id, accountId, now, true) };
    workspace.save();
    return result;
  }).immediate();
}
function getBankSmsItem(db, accountId, workspaceId, id) {
  ensureBankSmsSchema(db);
  const fields = 'id,kind,amount,unit,date_jalali,account_key,account_tail,bank,transfer,status,reason,expense_id,received_at';
  const item = db.prepare('SELECT ' + fields + ' FROM bank_sms_items WHERE id=? AND account_id=? AND workspace_id=?').get(String(id), accountId, workspaceId);
  if (!item) fail('item_not_found', 404);
  return item;
}

function closeBankSmsItem(db, accountId, workspaceId, id, status) {
  ensureBankSmsSchema(db);
  if (!['done', 'ignored', 'pending'].includes(status)) fail('invalid_status');
  // ثبت‌شده فقط به «انجام شد» می‌رود (وقتی برداشت به انتقال بین حساب‌ها تبدیل می‌شود).
  const changed = db.prepare(`UPDATE bank_sms_items SET status=? WHERE id=? AND account_id=? AND workspace_id=? AND (status<>'recorded' OR ?='done')`)
    .run(status, String(id), accountId, workspaceId, status).changes;
  if (!changed) fail('item_not_found', 404);
}

function bankSmsInbox(db, accountId, workspaceId) {
  ensureBankSmsSchema(db);
  const fields = 'id,kind,amount,unit,date_jalali,account_key,account_tail,bank,transfer,status,reason,expense_id,received_at';
  const pending = db.prepare(`SELECT ${fields} FROM bank_sms_items WHERE account_id=? AND workspace_id=? AND status='pending' ORDER BY received_at DESC LIMIT 200`).all(accountId, workspaceId);
  const recorded = db.prepare(`SELECT ${fields} FROM bank_sms_items WHERE account_id=? AND workspace_id=? AND status='recorded' ORDER BY received_at DESC LIMIT 30`).all(accountId, workspaceId);
  const pendingTotal = pending.length < 200 ? pending.length
    : db.prepare("SELECT COUNT(*) AS n FROM bank_sms_items WHERE account_id=? AND workspace_id=? AND status='pending'").get(accountId, workspaceId).n;
  return { devices: listDevices(db, accountId, workspaceId), pending, pending_total: pendingTotal, recorded };
}

function deleteBankSmsForAccount(db, accountId) {
  ensureBankSmsSchema(db);
  for (const table of ['bank_sms_pair_codes', 'bank_sms_devices', 'bank_sms_items']) db.prepare(`DELETE FROM ${table} WHERE account_id=?`).run(accountId);
}

module.exports = { ensureBankSmsSchema, createPairCode, pairDevice, deviceByToken, removeDevice, ownerKey, ingestBankSms,
  recordBankSmsItem, recordBankSmsReceipt, recordSharedBankSms, getBankSmsItem, closeBankSmsItem, bankSmsInbox, deleteBankSmsForAccount, PENDING_TEXT };
