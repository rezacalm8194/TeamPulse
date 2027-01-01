'use strict';
// ۱۴۰۵/۱۰/۱۱: فاکتور موقت آفلاین (OFF-) و قطعی‌کردن آن بعد از وصل شدن اینترنت.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');
const { transactInvoice, protectInvoiceRows } = require('../utils/invoices');
const { loadWorkspaceDocument, writeWorkspaceDocument } = require('../utils/documentStore');

const read = file => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js'), finance = read('app-finance.js'), css = read('app.css'), guide = read('app-guide.js');
const fn = (source, name) => {
  const match = source.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^}', 'm'));
  assert.ok(match, name);
  return match[0] + '\n';
};
const plain = value => JSON.parse(JSON.stringify(value));
const ID = '3f1c2b7a-1111-4222-8333-444455556666', ID2 = '9d0e1f2a-1111-4222-8333-444455557777';
const TOMAN = 'تومان';

const HELPERS = ['_isOfflineProvisional', '_offlineProvisionalInvoices', '_offlineInvoiceNumber', '_offlineProvisionalLabel', '_offlineReservedLines',
  '_offlineInvoicePaid', '_offlineInvoicePrintRow', '_invoiceNetworkError'];
const BASE = ['_invoiceText', '_invoiceStatus', '_invoiceNumber', '_invoiceDocumentLabel', 'invoiceQuantityThousandths', 'invoiceLineGross'];

// مرورگر ساختگی: همان کد برنامه، با فرم و سرور جایگزین.
function client({ online = true, form = {}, db = {}, request, confirm = true, short, credit = { ok: true } } = {}) {
  const log = { queued: [], saved: [], toasts: [], confirms: [], errors: [], sent: [], order: [], modals: [], receipts: [], reloads: 0, fallback: 0 };
  let queue = [];
  const c = vm.createContext({
    console, Math, navigator: { onLine: online }, window: { _activeDBKey: 'ws' }, log,
    _getAppLanguage: () => 'fa', fa: String, fmt: String, escapeHtml: String, _moneyLabel: (n, cur) => `${n} ${cur}`, _mainCurrency: () => TOMAN,
    _moneyCurrency: value => value || TOMAN, todayJalali: () => [1405, 10, 1], _invoiceDisplayDate: value => value || '', _sbUser: { id: 'owner' },
    _moduleEnabled: () => true, _teamPerm: () => true, _invoiceSubmitting: false, _invoiceEditingId: form.id || ID,
    _db: { students: [{ id: 1, name: 'سارا', lname: 'رضایی' }], package_types: [{ id: 1, label: 'کالا', unit: 'count' }], packages: [], payments: [], stock_moves: [],
      reminders: [], invoices: [], financial_accounts: [], _nextId: { packages: 5 }, ...db },
    document: { getElementById: id => (/invoice-(customer|error)/.test(id) ? { dataset: {} } : null), querySelectorAll: () => [], querySelector: () => null },
    _readInvoiceForm: () => ({ id: ID, type: 'sale', status: 'draft', student_id: '1', currency: TOMAN, date_jalali: '1405/10/01', due_date_jalali: '', discount: 0,
      initial_payment: 20, payment_method: 'نقدی', account_id: '', lines: [{ type_id: '1', name: 'کالا', unit: 'count', quantity: '2', unit_price: 50, discount: 0 }], ...form }),
    refreshInvoiceTotals: () => ({ subtotal: 100, line_discount: 0, total_amount: 100 }), _invoiceTaxRate: () => 0, jalaliKey: value => Number(String(value).replaceAll('/', '')) || 0,
    _findInsufficientStockLines: lines => (short ? short(plain(lines)) : []), _guardCreditLimit: async (id, unpaid) => { log.credit = unpaid; return credit; },
    _invoiceFormError: message => { log.errors.push(message); }, _invoiceError: error => `خطا: ${error.message}`,
    tpConfirm: async text => { log.confirms.push(text); return confirm; }, showToast: text => log.toasts.push(text),
    _save: (...args) => log.saved.push(plain(args)), _enqueueDurableBusinessDelta: (...args) => { log.queued.push(plain(args)); queue.push({ collection: args[0], id: args[1].id, operation: args[2] }); },
    _readDurableBusinessDeltaQueue: () => queue, _writeDurableBusinessDeltaQueue: list => { queue = list; }, queue: () => queue,
    _clearOpenInvDraft() {}, _markInvDraftSent() {}, _refreshInvoiceList: async () => {}, openInvoiceDetail: async id => log.receipts.push(['detail', id]),
    _syncInvoiceOfflineButton: fallback => { if (fallback) log.fallback += 1; }, _updateOfflineStatusBanner() {}, _loadInvoiceProfiles: async () => [],
    _syncToServer: async () => { log.order.push('sync'); },
    _requestInvoiceAction: async (action, input) => { log.order.push(input.id); log.sent.push([action, plain(input)]); return request(action, plain(input)); },
    _reloadBusinessFirstPagesFromServer: async () => { log.reloads += 1; }, _dropCancelledReturnRows() {}, _stockWritable: () => false, _stockSyncRef: () => [], _stockLinesFromInvoice: () => [],
    openModal: (title, body, actions) => log.modals.push({ title, body, actions }), openThermalReceiptModal: data => log.receipts.push(['thermal', plain(data)]),
    _thermalReceiptBrand: () => ({ name: 'فروشگاه', phone: '021', address: '', footer: '' }), _receiptPayLines: () => [], formatJalali: (...args) => args.join('/'),
  });
  vm.runInContext(read('app-allocations.js') + [...BASE, ...HELPERS, 'saveInvoiceForm', 'printInvoiceThermalReceipt', '_acceptInvoiceAction', 'finalizeOfflineInvoices',
    '_showOfflineFinalizeResults', '_settledInvoiceShare', '_invoiceCoverage'].map(name => fn(app, name)).join(''), c);
  return { c, log };
}

function server(t) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  writeWorkspaceDocument(db, 'owner', { meta: { modules: { invoices: true }, mainCurrency: TOMAN }, students: [{ id: 1, name: 'سارا', lname: 'رضایی' }],
    package_types: [{ id: 1, label: 'کالا', unit: 'count', track_stock: true, stock_qty: 3 }], packages: [], payments: [], invoices: [],
    stock_moves: [{ id: 'o1', type_id: 1, delta: 3, qty_after: 3, reason: 'opening' }] });
  return { db, data: () => loadWorkspaceDocument(db, 'owner').data, act: (action, input) => transactInvoice(db, 'owner', 'owner', action, input),
    counters: () => { try { return db.prepare('SELECT kind, number FROM workspace_invoice_counters').all(); } catch { return []; } } };
}

const provisional = (id, more = {}) => ({ id, type: 'sale', status: 'draft', offline_pending_finalize: true, offline_number: id === ID ? 'OFF-14051001-100001' : 'OFF-14051001-100002',
  offline_at: id === ID ? '2027-01-01T08:00:00Z' : '2027-01-01T09:00:00Z', student_id: '1', customer_name: 'سارا رضایی', currency: TOMAN, date_jalali: '1405/10/01', due_date_jalali: '',
  discount: 0, initial_payment: 20, payment_method: 'نقدی', account_id: '', total_amount: 100, subtotal: 100, line_discount: 0,
  lines: [{ type_id: '1', name: 'کالا', unit: 'count', quantity: 2, unit_price: 50, discount: 0 }], ...more });

test('an offline save keeps a flagged OFF- draft, queues it, and creates no sale, receipt, stock or server number', async () => {
  const { c, log } = client({ online: false, request: () => assert.fail('offline must not call the server') });
  const before = plain({ packages: c._db.packages, payments: c._db.payments, stock_moves: c._db.stock_moves, reminders: c._db.reminders, _nextId: c._db._nextId });
  await c.saveInvoiceForm('offline');
  assert.deepEqual(log.errors, []);
  assert.equal(c._db.invoices.length, 1);
  const row = c._db.invoices[0];
  assert.match(row.offline_number, /^OFF-14051001-\d{6}$/);
  assert.deepEqual([row.id, row.status, row.offline_pending_finalize, row.number], [ID, 'draft', true, undefined]);
  assert.equal(row.package_ids, undefined);
  assert.deepEqual(plain({ packages: c._db.packages, payments: c._db.payments, stock_moves: c._db.stock_moves, reminders: c._db.reminders, _nextId: c._db._nextId }), before);
  assert.deepEqual([log.queued.length, log.queued[0][0], log.queued[0][1].offline_pending_finalize, log.queued[0][2]], [1, 'invoices', true, 'upsert']);
  assert.match(log.confirms[0], /فاکتور موقت آفلاین برای سارا رضایی[\s\S]*شماره رسمی ندارد/);
  const [kind, receipt] = log.receipts[0];
  assert.deepEqual([kind, receipt.receiptNo, receipt.total, receipt.paid], ['thermal', row.offline_number, 100, 20]);
  assert.equal(receipt.provisional, 'شماره موقت آفلاین (در انتظار ثبت شماره رسمی)');
});

test('editing keeps the number already handed to the customer; two invoices never share one', async () => {
  const { c } = client({ online: false });
  await c.saveInvoiceForm('offline');
  const number = c._db.invoices[0].offline_number;
  await c.saveInvoiceForm('offline');
  await c.saveInvoiceForm('draft');
  assert.deepEqual([c._db.invoices.length, c._db.invoices[0].offline_number, c._db.invoices[0].offline_pending_finalize], [1, number, true]);
  assert.notEqual(c._offlineInvoiceNumber(ID), number); // همین کد گرفته شده است
  assert.notEqual(c._offlineInvoiceNumber(ID2), c._offlineInvoiceNumber(ID));
});

test('a cancelled confirmation, a credit block and goods promised on another provisional invoice save nothing', async () => {
  const cancelled = client({ online: false, confirm: false });
  await cancelled.c.saveInvoiceForm('offline');
  const blocked = client({ online: false, credit: { ok: false } });
  await blocked.c.saveInvoiceForm('offline');
  for (const { c, log } of [cancelled, blocked]) assert.deepEqual([c._db.invoices.length, log.queued.length], [0, 0]);

  const short = lines => {
    const asked = lines.reduce((sum, row) => sum + Number(row.quantity), 0);
    return asked > 3 ? [{ type_id: 1, label: 'کالا', avail: 3, reqQty: asked, unit: 'عدد' }] : [];
  };
  const { c, log } = client({ online: false, short, db: { invoices: [provisional(ID2)] } });
  await c.saveInvoiceForm('offline');
  assert.match(log.errors[0], /موجودی: 3، درخواست: 4 عدد، با احتساب فاکتورهای موقت آفلاین/);
  assert.equal(c._db.invoices.length, 1);
  // نسیه فاکتور موقت قبلی همین مشتری هم در سقف اعتبار حساب می‌شود: ۸۰ + ۸۰
  const credit = client({ online: false, db: { invoices: [provisional(ID2)] } });
  await credit.c.saveInvoiceForm('offline');
  assert.equal(credit.log.credit, 160);
});

test('a lost connection while finalizing offers the provisional button; a server refusal does not', async () => {
  for (const [error, expected] of [['network_unavailable', 1], ['offline', 1], ['finance_period_locked', 0]]) {
    const { c, log } = client({ request: () => { throw new Error(error); } });
    await c.saveInvoiceForm('final');
    assert.equal(log.fallback, expected, error);
    assert.equal(/ذخیره و چاپ فاکتور موقت آفلاین/.test(log.errors[0]), !!expected, error);
    assert.equal(c._db.invoices[0].offline_pending_finalize, undefined); // بدون انتخاب کاربر موقت نمی‌شود
  }
  const form = fn(app, 'openInvoiceForm');
  assert.match(form, /📡 ذخیره و چاپ فاکتور موقت آفلاین[\s\S]*?invoice-offline-btn', action: "saveInvoiceForm\('offline'\)"/);
  assert.match(css, /\.invoice-form-modal\.is-offline \.invoice-final-btn \{ display: none; \}/);
});

test('print, receipt and list all carry the provisional label; an ordinary draft still cannot be printed', () => {
  const { c } = client();
  for (const name of ['_invoiceQuantityLabel', '_invoiceTaxLabel', '_invoicePublicView', '_invoicePublicText', '_invoiceDocumentHtml', '_formatReceiptNo', '_receiptAccountText', '_thermalReceiptHtml', '_thermalReceiptPlainText']) {
    vm.runInContext(fn(app, name), c);
  }
  const label = 'شماره موقت آفلاین (در انتظار ثبت شماره رسمی)';
  const row = c._offlineInvoicePrintRow(provisional(ID, { tax_rate: 10, tax_amount: 10, total_amount: 110 }));
  assert.deepEqual([row.lines[0].net, row.lines[0].tax, row.branding.name], [100, 10, 'فروشگاه']);
  const view = c._invoicePublicView(row, {});
  assert.equal(view.title, 'فاکتور موقت OFF-14051001-100001');
  assert.deepEqual(plain(view.totals.slice(-2)), [['دریافت‌شده', '20 تومان'], ['مانده', '90 تومان']]);
  assert.ok(c._invoiceDocumentHtml(view, 'A4').includes(label) && c._invoicePublicText(view).includes(label));
  const data = { provisional: label, receiptNo: row.offline_number, lines: [], total: 110, paid: 20 };
  assert.ok(c._thermalReceiptHtml(data, '58').includes(label) && c._thermalReceiptHtml(data).includes(row.offline_number) && c._thermalReceiptPlainText(data).includes(label));
  assert.match(fn(app, '_renderThermalReceiptCanvas'), /data\.provisional/);
  assert.equal(c._invoicePublicView({ ...provisional(ID), offline_pending_finalize: undefined }, {}), null);
  // چک وصول‌نشده پول دریافت‌شده نیست
  assert.equal(c._offlineInvoicePaid(provisional(ID, { payment_method: 'چک', cheque: { status: 0 } })), 0);
  // شماره دستکاری‌شده هرگز در صفحه نوشته نمی‌شود
  assert.equal(c._invoiceDocumentLabel(provisional(ID, { offline_number: '<img src=x>' })), 'پیش‌نویس');

  vm.runInContext(['_invoiceListRows', '_invoiceStateLabel', '_invoiceListSum', '_offlineInvoicesBarHtml'].map(name => fn(finance, name)).join('') +
    finance.match(/\nconst _invoiceListFilters = \{[\s\S]*?\n\};/)[0] + '\nthis.filters = _invoiceListFilters;', c);
  const rows = c._invoiceListRows([provisional(ID), { id: 'draft-1', status: 'draft' }], [], 14051001);
  assert.deepEqual(plain(rows.map(item => item.state)).sort(), ['draft', 'offlinepending']);
  assert.equal(c._invoiceStateLabel('offlinepending'), '📡 موقت آفلاین · در انتظار شماره رسمی');
  assert.deepEqual([rows.filter(c.filters.offline).length, rows.filter(c.filters.draft).length, rows.filter(c.filters.open).length], [1, 1, 0]);
  assert.match(css, /\.invoice-state-offlinepending \{/);
  c._db.invoices = [provisional(ID), provisional(ID2)];
  assert.match(c._offlineInvoicesBarHtml(), /200 تومان[\s\S]*finalizeOfflineInvoices\(\)[\s\S]*✅ قطعی‌سازی و شماره‌گذاری رسمی 2 فاکتور آفلاین/);
  c.navigator.onLine = false;
  assert.doesNotMatch(c._offlineInvoicesBarHtml(), /<button/);
});

test('the top bar offers finalizing only online, and only when something is waiting', () => {
  const c = vm.createContext({ fa: String });
  vm.runInContext(fn(app, '_tpOfflineBannerModel'), c);
  const model = c._tpOfflineBannerModel({ pendingCount: 0, provisionalCount: 3 });
  assert.deepEqual([model.visible, model.finalizeLabel], [true, '✅ قطعی‌سازی و شماره‌گذاری رسمی 3 فاکتور آفلاین']);
  const offline = c._tpOfflineBannerModel({ offline: true, pendingCount: 3, provisionalCount: 3 });
  assert.equal(offline.finalizeLabel, undefined);
  assert.match(offline.hint, /3 فاکتور موقت منتظر شماره رسمی/);
  assert.equal(c._tpOfflineBannerModel({ pendingCount: 2 }).finalizeLabel, undefined);
  // تنها راه قطعی شدن، کلیک کاربر است: هیچ رویداد یا زمان‌بندی این تابع را صدا نمی‌زند.
  const calls = [...(app + finance).matchAll(/.*finalizeOfflineInvoices\(.*/g)].map(match => match[0]).filter(line => !/async function/.test(line));
  assert.ok(calls.length >= 4 && calls.every(line => /onclick="|action: `|`finalizeOfflineInvoices/.test(line)), calls.join('\n'));
});

test('a synced provisional draft takes no number and no stock; finalizing once gives both, and a retry gives nothing more', t => {
  const s = server(t);
  const draft = provisional(ID);
  const doc = s.data();
  writeWorkspaceDocument(s.db, 'owner', protectInvoiceRows(doc, { ...doc, invoices: [draft] }));
  assert.equal(s.data().invoices[0].offline_pending_finalize, true);
  assert.deepEqual([s.counters().length, s.data().packages.length, s.data().payments.length, s.data().stock_moves.length], [0, 0, 0, 1]);

  const first = s.act('final', draft).invoice;
  assert.deepEqual([first.id, first.number, first.status, first.offline_number, first.total_amount], [ID, 1, 'final', 'OFF-14051001-100001', 100]);
  assert.equal('offline_pending_finalize' in first, false);
  const after = s.data();
  assert.deepEqual([after.invoices.length, after.packages.length, after.payments.length], [1, 1, 1]);
  assert.equal(after.package_types[0].stock_qty, 1);

  assert.deepEqual(s.act('final', draft).invoice, first);
  const again = s.data();
  assert.deepEqual([again.invoices.length, again.packages.length, again.payments.length, again.stock_moves.length, again.package_types[0].stock_qty],
    [1, 1, 1, after.stock_moves.length, 1]);
  // نسخه موقتِ جامانده روی دستگاه دیگر، فاکتور رسمی را برنمی‌گرداند
  const stale = protectInvoiceRows(again, { ...again, invoices: [draft] });
  assert.deepEqual(stale.invoices.map(row => [row.status, row.number]), [['final', 1]]);
  assert.equal(s.act('final', { ...provisional(ID2, { lines: [{ type_id: 1, quantity: 1, unit_price: 100, discount: 0 }] }), offline_number: '<b>' }).invoice.offline_number, undefined);
});

test('one click finalizes in order through the real server rules and reports each invoice on its own', async t => {
  const s = server(t);
  // موجودی ۳ است؛ دو فاکتور ۲تایی یعنی دومی کم می‌آورد.
  const { c, log } = client({ db: { invoices: [provisional(ID2), provisional(ID), { id: 'plain-draft-000001', status: 'draft' }] }, request: (action, input) => s.act(action, input) });
  c._enqueueDurableBusinessDelta('invoices', provisional(ID), 'upsert');
  await c.finalizeOfflineInvoices();
  assert.deepEqual(log.order, ['sync', ID, ID2]); // اول همگام‌سازی، بعد به ترتیب ثبت
  assert.deepEqual(log.sent.map(([action]) => action), ['final', 'final']);
  const byId = new Map(c._db.invoices.map(row => [row.id, row]));
  assert.deepEqual([byId.get(ID).status, byId.get(ID).number, byId.get(ID).offline_pending_finalize], ['final', 1, undefined]);
  assert.deepEqual([byId.get(ID2).status, byId.get(ID2).offline_pending_finalize], ['draft', true]);
  assert.equal(byId.get('plain-draft-000001').status, 'draft');
  assert.equal(c.queue().length, 0);
  const { body } = log.modals[0];
  assert.match(body, /1 از 2 فاکتور شماره رسمی گرفت/);
  assert.match(body, /is-ok[\s\S]*OFF-14051001-100001[\s\S]*✅ فاکتور 1[\s\S]*is-failed[\s\S]*OFF-14051001-100002[\s\S]*خطا: invoice_stock_short/);
  assert.deepEqual([log.reloads, c._invoiceSubmitting, s.data().package_types[0].stock_qty, s.counters()[0].number], [1, false, 1, 1]);
});

test('a lost answer is safe to repeat, a dead connection stops the batch, and nothing runs offline or unconfirmed', async t => {
  const s = server(t);
  let drop = true;
  const request = (action, input) => {
    const result = s.act(action, input);
    if (drop) { drop = false; throw new Error('network_unavailable'); }
    return result;
  };
  const { c, log } = client({ db: { invoices: [provisional(ID, { lines: [{ type_id: 1, quantity: 1, unit: 'count', unit_price: 100, discount: 0 }] }), provisional(ID2)] }, request });
  await c.finalizeOfflineInvoices();
  assert.equal(log.sent.length, 1);
  assert.match(log.modals[0].body, /خطا: network_unavailable[\s\S]*فرستاده نشد؛ اینترنت قطع شد/);
  await c.finalizeOfflineInvoices();
  assert.deepEqual(c._db.invoices.map(row => row.number).sort(), [1, 2]);
  assert.deepEqual([s.data().invoices.length, s.data().packages.length], [2, 2]);

  const offline = client({ online: false, db: { invoices: [provisional(ID)] } });
  await offline.c.finalizeOfflineInvoices();
  const unconfirmed = client({ confirm: false, db: { invoices: [provisional(ID)] } });
  await unconfirmed.c.finalizeOfflineInvoices();
  for (const item of [offline, unconfirmed]) assert.deepEqual([item.log.sent.length, item.log.order.length], [0, 0]);
});

test('the last known VAT rate survives offline, and the guide explains both steps', async () => {
  const store = {};
  const c = vm.createContext({ window: { _activeDBKey: 'ws' }, localStorage: { getItem: key => store[key] ?? null, setItem: (key, value) => { store[key] = value; } },
    _invoiceProfilesCache: { workspace: '', profiles: [] }, _syncInvoiceTaxRow() {}, _requestInvoiceAction: async () => ({ profiles: [{ id: 'default', label: 'پیش‌فرض' }], tax_rate: 10 }) });
  vm.runInContext(['_invoiceTaxRate', '_loadInvoiceProfiles', '_restoreInvoiceProfiles', '_invoiceProfileCacheList'].map(name => fn(app, name)).join(''), c);
  await c._loadInvoiceProfiles(true);
  c._invoiceProfilesCache = { workspace: '', profiles: [] };
  c._requestInvoiceAction = async () => { throw new Error('offline'); };
  await c._loadInvoiceProfiles(true);
  assert.equal(c._invoiceTaxRate(), 10);
  c._requestInvoiceAction = async () => ({ profiles: [{ id: 'default' }], tax_rate: 0 });
  await c._loadInvoiceProfiles(); // وصل که شد، نسخه ذخیره‌شده جای سرور را نمی‌گیرد
  assert.equal(c._invoiceTaxRate(), 0);
  const topic = guide.slice(guide.indexOf("id: 'offline-mode'"), guide.indexOf("id: 'security'"));
  assert.match(topic, /ذخیره و چاپ فاکتور موقت آفلاین[\s\S]*قطعی‌سازی و شماره‌گذاری رسمی/);
});
