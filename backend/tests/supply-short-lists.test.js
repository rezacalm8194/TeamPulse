// فهرست کوتاه «انبار و موجودی» و «تأمین‌کنندگان»
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../app-suppliers.js'), 'utf8').replace(/\r\n/g, '\n');
const code = src.slice(src.indexOf('const _SUP_CAT_PAGE_SIZE = 12;'), src.indexOf('let _supCatVisibleLimit'));
const load = () => new Function('fa', 'escapeHtml', '_tpOnclickStr', 'renderSuppliers', 'currentSuppliersSearch', 'document', 'window',
  `${code} return { lists: _supLists, view: _supListView, row: _supListRowHtml, fold: _supListFoldHtml, pager: _supListPagerHtml, set: _supListSet };`)(
  String, String, String, async () => {}, () => '', { querySelector: () => null }, win);
const win = {};
const ids = Array.from({ length: 300 }, (_, i) => String(i + 1));

test('300 rows start as 12; more, all, reset and fold work; a new filter starts short again', async () => {
  const { view, set, fold, pager } = load();
  const now = (sig = 'a') => view('stock', ids, sig);
  assert.equal(now().ids.length, 12);
  assert.match(pager('stock', now()), /288 مورد مانده/);
  await set('stock', 'more');
  assert.equal(now().ids.length, 36);
  await set('stock', 'all');
  assert.equal(now().ids.length, 300);
  assert.doesNotMatch(pager('stock', now()), /مورد مانده/);
  await set('stock', 'fold');
  assert.deepEqual([now().ids.length, pager('stock', now())], [0, '']);
  assert.match(fold(now(), 'کالا'), /300/);
  assert.equal(now('b').ids.length, 12, 'a new filter opens the list and shortens it');
  assert.equal(view('suppliers', ids.slice(0, 5), 'a').ids.length, 5);
  assert.equal(fold(view('suppliers', ids.slice(0, 5), 'a'), 'x'), '', 'a short list needs no controls');
});

test('details are built only for open rows; a single search hit opens itself', () => {
  const { lists, view, row } = load();
  const built = [];
  lists.stock.body = id => { built.push(id); return 'جزئیات'; };
  view('stock', ids, '');
  assert.match(row('stock', '1', '', '', 'x'), /aria-expanded="false"[\s\S]*hidden><\/div>/);
  assert.deepEqual(built, []);
  view('stock', ['7'], 'کد', true);
  assert.match(row('stock', '7', '', '', 'x'), /aria-expanded="true"[\s\S]*جزئیات/);
});

test('a new supplier is pinned first and never repeated', () => {
  const { lists, view } = load();
  lists.suppliers.newIds = ['250', '999'];
  const shown = view('suppliers', ids, 'a', false, true).ids;
  assert.deepEqual(shown.slice(0, 2), ['250', '1']);
  assert.equal(shown.length, 12);
  assert.equal(new Set(view('suppliers', ids, 'a', false, true).ids).size, 12);
  assert.equal(view('suppliers', ids, 'b').ids[0], '1', 'not while a filter is on');
});

test('a scanned item is first and open even when its code is part of other codes', () => {
  const { lists, view } = load();
  win._tpScanHighlightId = 200;
  assert.equal(view('stock', ids, 'k20', true).ids[0], '200');
  assert.ok(lists.stock.open.has('200'));
  delete win._tpScanHighlightId;
});

const fnSrc = name => {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  return src.slice(start, src.indexOf('\n}\n', start) + 3);
};
const names = ['_salesPaceMap', '_monthlySalesText', '_stockOutlook', '_supDaysAgo', '_supMoneyShort', '_supplierBuyStats', '_supplierBalanceShortHtml'];
const pure = new Function('fa', 'fmt', `${names.map(fnSrc).join('')} return { ${names.join(',')} };`)(String, String);
const sale = (type_id, day, quantity, more = {}) => ({ type_id, start_date: day, quantity, ...more });

test('stock outlook: pace counts live sales only, a new item is divided by its own days, thin data makes no forecast', () => {
  const pace = pure._salesPaceMap([
    sale(1, 1000, 30), sale(1, 950, 30), sale('1', 920, 30), sale(1, 905, 500), sale(1, 1001, 99),
    sale(1, 990, 99, { voided: true }), sale(1, 990, 99, { deleted_at: 'x' }),
    sale(2, 1000, 5), sale(2, 999, 5), sale(2, 998, 4), sale(3, 1000, 50), sale(4, 800, 5),
  ], [{ date_jalali: 700, items: [{ type_id: 5 }] }, { date_jalali: 600, status: 'cancelled', items: [{ type_id: 2 }] }], 1000, day => day);
  assert.equal(pace.get('1').qty90, 90);
  assert.equal(pace.get('1').daily, 1);
  assert.equal(pace.get('2').daily, 1, 'three days of history count as at least 14');
  const look = (qty, id) => pure._stockOutlook(qty, pace.get(id));
  assert.deepEqual([look(40, '1').days, look(40, '1').text, look(40, '1').sold], [40, 'برای حدود 40 روز کافی است', 'ماهی 30 فروش']);
  assert.match(look(3, '1').text, /حدود 3 روز دیگر تمام می‌شود/);
  assert.equal(look(3, '1').soon, true);
  assert.equal(look(0, '1').days, 0);
  assert.equal(look(10, '3').days, null, 'one sale is not a pace');
  assert.match(look(10, '4').text, /۹۰ روز بی‌فروش/);
  assert.equal(look(10, '5').text, 'هنوز فروشی ندارد');
  assert.equal(look(10, '99').text, 'هنوز فروشی ندارد');
});

test('supplier row: count, last purchase and balance; no purchase is never shown as settled', () => {
  const stats = pure._supplierBuyStats([
    { supplier_id: 7, date_jalali: 990, items: [{ type_id: 1 }, { name: 'کارتن' }] }, { supplier_id: '7', date_jalali: 980, items: [{ type_id: 1 }] },
    { supplier_id: 7, date_jalali: 999, status: 'cancelled' }, { supplier_id: 7, date_jalali: 999, deleted_at: 'x' },
  ], 1000, day => day).get('7');
  assert.deepEqual([stats.count, stats.lastDays, stats.items.size], [2, 10, 2]);
  assert.match(pure._supplierBalanceShortHtml(15e6, true), /15 میلیون[\s\S]*بدهی ما/);
  assert.match(pure._supplierBalanceShortHtml(-2e6, true), /2 میلیون[\s\S]*طلب ما/);
  assert.match(pure._supplierBalanceShortHtml(0, true), /تسویه/);
  assert.equal(pure._supplierBalanceShortHtml(0, false), '');
  // کسی که مبالغ را نمی‌بیند از ترتیب فهرست هم نباید بدهی را بفهمد
  assert.match(src, /const sortBy = !showMoney && \['debt', 'buy'\]\.includes\(_suppliersSortBy\) \? 'rank' : _suppliersSortBy;/);
});
