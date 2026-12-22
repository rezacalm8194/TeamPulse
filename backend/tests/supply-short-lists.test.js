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
