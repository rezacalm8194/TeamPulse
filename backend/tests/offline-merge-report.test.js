'use strict';
// ۱۴۰۵/۱۰/۱۱، فاز ۳: یادآور بکاپ روزانه در قطعی و گزارش ادغام بعد از وصل شدن اینترنت.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const fn = name => {
  const match = app.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^}|^function ' + name + '\\(.*}$', 'm'));
  assert.ok(match, name);
  return match[0] + '\n';
};
const constants = app.slice(app.indexOf('const _OFFLINE_EPISODE_MIN_MS'), app.indexOf('function _offlineEpisodeKey('));
const plain = value => JSON.parse(JSON.stringify(value));
const NAMES = ['_offlineEpisodeKey', '_offlineReportsKey', '_readOfflineJson', '_writeOfflineJson', '_readOfflineReports', '_markOfflineEpisode', '_captureOfflineChanges', '_fetchChangedRows',
  '_offlineRowsDiffer', '_offlinePick', '_buildOfflineReport', '_finishOfflineReport', '_offlineReportCount', '_unseenOfflineReport', '_offlineReportSections', '_offlineBackupDue'];
const START = Date.parse('2027-01-01T06:00:00Z'), HOUR = 3600000;
const iso = ms => new Date(ms).toISOString();

function device({ db = {}, queue = [], server = {}, since = {} } = {}) {
  const store = new Map(), calls = [];
  const c = vm.createContext({ console: { warn: (...args) => calls.push(['warn', ...args]) }, now: START, offline: false, calls, server, queue,
    Date: class extends Date { static now() { return c.now; } },
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key) },
    DB_KEY: 'db', _sbUser: { id: 'owner' }, _sbSession: { token: 't' }, _teamAccessSession: () => null, _workspaceQuery: () => '?workspace=default',
    _tpBrowserOffline: () => c.offline, _tpReadSyncState: () => ({ business: Object.fromEntries(Object.entries(since).map(([key, value]) => [key, { since: value }])) }),
    _tpLocalEditTime: ms => ms, _readDurableBusinessDeltaQueue: () => c.queue, _cloneData: plain, _isAnonymousStudent: row => row?.name === 'مشتری گذری', _updateOfflineStatusBanner() {},
    _db: { students: [], packages: [], payments: [], purchases: [], invoices: [], expenses: [], package_types: [{ id: 1, label: 'کفش', track_stock: true, stock_qty: -1 }, { id: 2, label: 'مشاوره' }], ...db },
    _apiFetch: async url => {
      calls.push(url);
      const [, key, after] = url.match(/owner\/(\w+)\?.*changed_since=(\d+)/);
      if (c.server.fail) return { ok: false, status: c.server.fail };
      return { ok: true, json: async () => ({ items: (c.server[key] || []).filter(row => row.at > Number(after)).map(row => plain(row.row)), next_cursor: null, server_time: c.now }) };
    },
    _invoiceText: value => value, fmt: String, fa: String, _moneyLabel: value => `${value} تومان`, _mainCurrency: () => 'تومان', _canViewFinanceMargin: () => true,
    _resolveStudentFinanceSummary: () => ({ balance: 90 }), _teamPerm: () => true });
  c.window = c;
  c._activeDBKey = 'ws';
  vm.runInContext(constants + NAMES.map(fn).join(''), c);
  return { c, store, calls };
}
const entry = (collection, item, operation = 'upsert') => ({ collection, id: String(item.id), operation, item, enqueuedAt: START + HOUR });
const reports = item => plain(item.c._readOfflineReports());

test('the same product, customer and record touched on two devices are all reported; the rest is not', async () => {
  const sale = (id, type, quantity, student, at, more) => ({ id, type_id: type, quantity, student_id: student, total_amount: 100, created_at: iso(at), ...more });
  const mine = { sale: sale(10, 1, 2, 7, START + HOUR), edit: { id: 3, student_id: 7, amount: 50, method: 'نقدی', date_jalali: '1405/10/01', created_at: iso(START - 99 * HOUR), updated_at: iso(START + HOUR) } };
  const d = device({ since: { payments: START - 1000, packages: START - 1000 },
    db: { students: [{ id: 7, name: 'سارا' }, { id: 8, name: 'علی' }], packages: [mine.sale, sale(5, 1, 1, 7, START - 5 * HOUR)], payments: [mine.edit] },
    queue: [entry('packages', mine.sale), entry('payments', mine.edit)],
    server: {
      packages: [{ at: START + HOUR, row: sale(20, 1, 3, 7, START + HOUR) }, { at: START + HOUR, row: sale(21, 2, 1, 8, START + HOUR) },
        { at: START + 2, row: sale(5, 1, 1, 7, START - 5 * HOUR) }],
      payments: [{ at: START + HOUR, row: { ...mine.edit, amount: 70, updated_at: iso(START + 2 * HOUR) } }],
    } });
  d.c._markOfflineEpisode();
  d.c.now += 5 * HOUR;
  await d.c._captureOfflineChanges();
  const [report] = reports(d);
  assert.deepEqual(report.rows.map(row => [row.key, row.id, row.mine.amount, row.theirs.amount]), [['payments', 3, 50, 70]]);
  assert.deepEqual(report.products, [{ id: '1', label: 'کفش', mine: { out: 2, in: 0 }, theirs: { out: 3, in: 0 } }]); // فروش شماره ۵ از قبل روی دستگاه بود
  assert.deepEqual(report.customers.map(row => [row.id, row.mine.sales, row.theirs.sales]), [['7', 100, 100]]);
  assert.equal(d.store.has('tp_offline_episode:ws'), false);
  assert.equal(d.c._unseenOfflineReport(), null, 'not shown before the final version is known');

  // صف خالی شد؛ نسخه نهایی سرور پرسیده می‌شود
  d.c.queue = [];
  d.c.now += 1000;
  d.c.server.payments = [{ at: d.c.now, row: mine.edit }];
  await d.c._finishOfflineReport();
  assert.equal(reports(d)[0].rows[0].winner, 'mine');
  assert.equal(d.c._offlineReportCount(d.c._unseenOfflineReport()), 3);
  const text = JSON.stringify(d.c._offlineReportSections(reports(d)[0]));
  assert.match(text, /مبلغ: این دستگاه 50 · دستگاه دیگر 70/);
  assert.match(text, /نسخه این دستگاه ماند/);
  assert.match(text, /موجودی منفی شده: -1/);
});

test('the winner is what the server really holds: the other device, a merge, a deletion, or plainly unknown', async () => {
  const run = async (final, { deleted, theirs = { phone: '2' } } = {}) => {
    const row = { id: 7, name: 'سارا', phone: '1', updated_at: iso(START + HOUR) };
    const d = device({ db: { students: [row] }, queue: [entry('students', row)], server: { students: [{ at: START + 1, row: { ...row, ...theirs } }] } });
    d.c._markOfflineEpisode();
    d.c.now += HOUR;
    await d.c._captureOfflineChanges();
    d.c.queue = [];
    d.c.now += 1000;
    d.c.server.students = final ? [{ at: d.c.now, row: final }] : [];
    if (deleted) d.c._db._deletedItems = { students: { 7: 'x' } };
    await d.c._finishOfflineReport();
    return reports(d)[0].rows[0].winner;
  };
  assert.equal(await run(null), 'theirs'); // نوشته این دستگاه پذیرفته نشده است
  assert.equal(await run({ id: 7, name: 'سارا نو', phone: '1' }), 'merged');
  assert.equal(await run(null, { deleted: true }), 'deleted');
  assert.equal(await run(null, { theirs: { note: 'x' } }), 'unknown');
});

test('a record deleted here but edited elsewhere is reported, and provisional invoices count as sales', async () => {
  const draft = { id: 'inv', status: 'draft', offline_pending_finalize: true, student_id: 7, total_amount: 300, lines: [{ type_id: 1, quantity: 2 }], created_at: iso(START + 1) };
  const d = device({ db: { invoices: [draft] }, queue: [entry('invoices', draft), entry('expenses', { id: 4 }, 'delete')],
    server: { expenses: [{ at: START + 1, row: { id: 4, title: 'قبض', amount: 9 } }], purchases: [{ at: START + 1, row: { id: 2, items: [{ type_id: 1, qty: 5 }] } }] } });
  d.c._markOfflineEpisode();
  d.c.now += HOUR;
  await d.c._captureOfflineChanges();
  const [report] = reports(d);
  assert.deepEqual([report.rows[0].kind, report.rows[0].theirs.title], ['deleted', 'قبض']);
  assert.deepEqual([report.products[0].mine, report.products[0].theirs], [{ out: 2, in: 0 }, { out: 0, in: 5 }]);
});

test('short blips, nothing waiting, own rows, timestamps and walk-in customers make no noise', async () => {
  const pay = (id, more) => ({ id, student_id: 9, amount: 5, created_at: iso(START + 1), ...more });
  const setup = options => { const d = device({ db: { students: [{ id: 9, name: 'مشتری گذری' }], payments: [pay(1)] }, queue: [entry('payments', pay(1))], ...options }); d.c._markOfflineEpisode(); return d; };
  const blip = setup();
  blip.c.now += 60000;
  await blip.c._captureOfflineChanges({ online: true });
  assert.deepEqual([blip.calls.length, blip.store.size], [0, 0]);
  const idle = setup({ queue: [] });
  idle.c.now += HOUR;
  await idle.c._captureOfflineChanges({ online: true });
  assert.deepEqual([idle.calls.length, idle.store.size], [0, 0]);
  const quiet = setup({ server: { payments: [{ at: START + 1, row: pay(1, { updated_at: iso(START + HOUR) }) }, { at: START + 1, row: pay(2) }] } });
  quiet.c.now += HOUR;
  await quiet.c._captureOfflineChanges();
  assert.deepEqual([reports(quiet).length, quiet.store.size], [0, 0]);
});

test('an unstable connection keeps the marker and its first time; a broken answer never blocks the save', async () => {
  const d = device({ queue: [entry('payments', { id: 1 })], server: { fail: 503 }, since: { payments: 42 } });
  d.c._markOfflineEpisode();
  d.c.now += HOUR;
  d.c._markOfflineEpisode();
  assert.deepEqual([JSON.parse(d.store.get('tp_offline_episode:ws')).startedAt, JSON.parse(d.store.get('tp_offline_episode:ws')).since.payments], [START, 42]);
  await d.c._captureOfflineChanges();
  assert.equal(d.store.has('tp_offline_episode:ws'), true);
  d.c.server.fail = 403; // همکاری که به این بخش دسترسی ندارد
  await d.c._captureOfflineChanges();
  assert.equal(d.store.has('tp_offline_episode:ws'), false);
  d.c._markOfflineEpisode();
  d.c.now += HOUR;
  d.c._apiFetch = async () => { throw new Error('boom'); };
  await d.c._captureOfflineChanges();
  assert.equal(d.store.has('tp_offline_episode:ws'), false);
  // مقایسه باید پیش از فرستادن صف و پیش از ادغام تغییرات سرور باشد
  for (const [name, before] of [['_syncToServer', '_syncToServerOnce(conflictAttempt)'], ['_pollServerStatus', '_tpCatchUpServerChanges(status)'], ['_loadFromServer', '_loadFromServerImpl(options)']]) {
    const body = fn(name);
    assert.ok(body.indexOf('await _captureOfflineChanges(') > 0 && body.indexOf('await _captureOfflineChanges(') < body.indexOf(before), name);
  }
});

test('the backup reminder comes at the end of the day or the next day, only for records newer than the last backup', () => {
  const d = device({ queue: [entry('payments', { id: 1 })] });
  const due = (hoursLater, minutes) => d.c._offlineBackupDue({ offline: true, now: START + hoursLater * HOUR, dayMinutes: minutes });
  assert.equal(due(2, 12 * 60), false);
  assert.equal(due(8, 17 * 60), true);
  assert.equal(due(20, 5 * 60), true); // فردا صبح
  assert.equal(d.c._offlineBackupDue({ offline: false, now: START + 20 * HOUR, dayMinutes: 1200 }), false);
  d.store.set('tp_backup_at:ws', String(START + 9 * HOUR));
  assert.equal(due(20, 5 * 60), false);
  d.c.queue.push({ ...entry('payments', { id: 2 }), enqueuedAt: START + 10 * HOUR });
  assert.equal(due(11, 18 * 60), true);
  assert.match(fn('_recordBackupTime'), /tp_backup_at:/);
});

test('the top bar shows the report and the backup warning without hiding the finalize button', () => {
  const c = vm.createContext({ fa: String });
  vm.runInContext(fn('_tpOfflineBannerModel'), c);
  const both = c._tpOfflineBannerModel({ provisionalCount: 2, reportCount: 3 });
  assert.ok(both.finalizeLabel && both.reportLabel);
  const alone = c._tpOfflineBannerModel({ reportCount: 3 });
  assert.deepEqual([alone.visible, alone.tone, alone.reportLabel], [true, 'report', '🔀 مشاهده گزارش ادغام']);
  assert.equal(c._tpOfflineBannerModel({}).visible, false);
  const offline = c._tpOfflineBannerModel({ offline: true, pendingCount: 1, reportCount: 1, backupDue: true });
  assert.match(offline.hint, /بکاپ نگرفته‌ای/);
  assert.deepEqual([offline.backupDue, offline.reportLabel], [true, undefined]);
});

test('two identical sales from two tills both survive the merge; an old double submission is still cleaned', () => {
  const c = vm.createContext({ _packageQuantity: row => row.quantity, _moneyCurrency: value => value });
  vm.runInContext(['_packageExactKey', '_dedupeExactPackages'].map(fn).join(''), c);
  const sale = (id, at) => ({ id, student_id: 1, type_id: 1, quantity: 2, total_amount: 100, start_date: '1405/10/11', created_at: iso(START + at) });
  const a = sale(1798818131177773, 0), b = sale(1798818133123947, 2000);
  for (const packages of [[a, b], [b, a]]) {
    const doc = { packages: packages.map(row => ({ ...row })) };
    assert.equal(c._dedupeExactPackages(doc), 0);
    assert.deepEqual([doc.packages.length, Object.keys(doc._deletedItems.packages).length], [2, 0]);
  }
  const old = { packages: [sale(4, 0), sale(5, 2000)] };
  assert.equal(c._dedupeExactPackages(old), 1);
});

test('reconnect after long outage: _captureOfflineChanges uses parallel bounded fetches and online resets sync backoff', () => {
  assert.match(app, /Promise\.all\(_OFFLINE_REPORT_KEYS\.map/);
  assert.match(app, /timeoutMs:\s*4500/);
  assert.match(app, /Promise\.race\(\[run\.then\(\(\)\s*=>\s*'done'\),\s*ceiling\]\)/);
  assert.match(app, /window\._serverSyncRetryAttempt = 0;\s*window\._serverSyncConflictBackoffUntil = 0;/);
  assert.match(app, /const recovered = !opts\.skipAuthRecover && await _tpHandleUnauthorized\(\);/);
});

test('overlapping async hydrations never leave _tpHydratingFromServer stuck true', () => {
  assert.doesNotMatch(app, /window\._tpHydratingFromServer\s*=\s*wasHydrating/);
  const c = vm.createContext({ window: {} });
  vm.runInContext('let _tpHydrateDepth = 0;\n' + ['_tpBeginHydrating', '_tpEndHydrating'].map(fn).join('\n'), c);
  // Simulate interleaved hydration: A starts, B starts, A ends, B ends -> must be false!
  c._tpBeginHydrating();
  assert.equal(c.window._tpHydratingFromServer, true);
  c._tpBeginHydrating();
  assert.equal(c.window._tpHydratingFromServer, true);
  c._tpEndHydrating();
  assert.equal(c.window._tpHydratingFromServer, true);
  c._tpEndHydrating();
  assert.equal(c.window._tpHydratingFromServer, false);
  // Extra end never goes negative
  c._tpEndHydrating();
  assert.equal(c.window._tpHydratingFromServer, false);
});
