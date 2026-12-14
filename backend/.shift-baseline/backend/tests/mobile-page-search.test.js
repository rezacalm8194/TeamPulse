// روی موبایل فقط یک ذره‌بین بالای صفحه: جستجوی مخصوص صفحه به نوار کامل زیر topbar می‌رود
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function extract(name) {
  const m = new RegExp(`function ${name}\\(`).exec(app);
  assert.ok(m, `missing ${name}`);
  let depth = 0;
  for (let i = app.indexOf('{', m.index); i < app.length; i++) {
    if (app[i] === '{') depth++;
    if (app[i] === '}' && --depth === 0) return app.slice(m.index, i + 1);
  }
  throw new Error(`unclosed ${name}`);
}

// DOM خیلی کوچک: فقط آنچه _tpPlacePageSearch لازم دارد
class El {
  constructor(id = '', classes = []) { this.id = id; this.classList = new Set(classes); this.children = []; this.parentNode = null; this.hidden = false; this.className = ''; }
  get firstChild() { return this.children[0] || null; }
  get innerHTML() { return this.children.length ? 'x' : ''; }
  _detach(n) { if (n.parentNode) n.parentNode.children = n.parentNode.children.filter(c => c !== n); }
  insertBefore(n, ref) { this._detach(n); n.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; i < 0 ? this.children.push(n) : this.children.splice(i, 0, n); return n; }
  replaceChildren(...nodes) { this.children.forEach(c => { c.parentNode = null; }); this.children = []; nodes.forEach(n => this.insertBefore(n, null)); }
  querySelector(sel) {
    const want = sel.startsWith('.table-search');
    const notIncome = sel.includes(':not(.income-topbar-search)');
    const walk = node => { for (const c of node.children) { if (want && c.classList.has('table-search') && !(notIncome && c.classList.has('income-topbar-search'))) return c; const r = walk(c); if (r) return r; } return null; };
    return walk(this);
  }
}
El.prototype.classList = null;

function setup() {
  const main = new El('main');
  const actions = new El('topbar-actions');
  const content = new El('content');
  main.insertBefore(content, null);
  const doc = {
    getElementById: id => (id === 'topbar-actions' ? actions : id === 'content' ? content : main.children.find(c => c.id === id) || null),
    createElement: () => new El(),
  };
  const ctx = { document: doc, window: { matchMedia: () => ({ matches: ctx.mobile }), innerWidth: 400 }, mobile: true, _TP_PAGE_SEARCH_MQ: '(max-width: 768px)' };
  for (const set of [Set.prototype]) { set.remove = set.delete; set.add = set.add; set.contains = set.has; }
  vm.createContext(ctx);
  vm.runInContext(extract('_tpPageSearchIsMobile') + extract('_tpPlacePageSearch'), ctx);
  return { ctx, main, actions, content, slot: () => main.children.find(c => c.id === 'tp-page-search') };
}
const search = (extra = []) => new El('', ['table-search', 'tb-search-open', ...extra]);

test('mobile: the page search leaves the top bar and sits in a full bar above the content', () => {
  const { ctx, main, actions, content, slot } = setup();
  const box = search();
  actions.insertBefore(new El('add-btn'), null);
  actions.insertBefore(box, actions.firstChild);
  ctx._tpPlacePageSearch();
  assert.equal(actions.querySelector('.table-search'), null);     // در topbar فقط ذره‌بینِ جستجوی سریع می‌ماند
  assert.equal(slot().children[0], box);
  assert.equal(slot().hidden, false);
  assert.equal(main.children.indexOf(slot()) + 1, main.children.indexOf(content)); // درست بالای محتوا
  assert.equal(box.classList.has('tb-search-open'), false);
});

test('a page without its own search clears the bar; the income page keeps its own inline search', () => {
  const { ctx, actions, slot } = setup();
  actions.insertBefore(search(), null);
  ctx._tpPlacePageSearch();
  actions.replaceChildren(new El('only-buttons'));
  ctx._tpPlacePageSearch();
  assert.equal(slot().children.length, 0);
  assert.equal(slot().hidden, true);
  actions.replaceChildren(search(['income-topbar-search']));
  ctx._tpPlacePageSearch();
  assert.equal(slot().children.length, 0);
});

test('desktop: nothing moves, and rotating back to desktop returns the box to the top bar', () => {
  const { ctx, actions, slot } = setup();
  ctx.mobile = false;
  const box = search();
  actions.insertBefore(box, null);
  ctx._tpPlacePageSearch();
  assert.equal(actions.querySelector('.table-search'), box);
  ctx.mobile = true; ctx._tpPlacePageSearch();
  assert.equal(slot().children[0], box);
  ctx.mobile = false; ctx._tpPlacePageSearch();
  assert.equal(actions.querySelector('.table-search'), box);
  assert.equal(slot().hidden, true);
});

test('pages read the search text from either place, and the bar is styled only on mobile', () => {
  for (const f of ['app.js', 'app-extra.js', 'app-finance.js', 'app-sessions.js', 'app-suppliers.js']) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    assert.doesNotMatch(src, /'#topbar-actions \.table-search input'/, f);
  }
  assert.match(extract('updateTopbarActions'), /_tpPlacePageSearch\(\);/);
  const css = fs.readFileSync(path.join(root, 'app.css'), 'utf8');
  assert.match(css, /\.tp-page-search\{display:none\}/);
  assert.match(css, /@media\(max-width:768px\)\{\s*\.tp-page-search:not\(\[hidden\]\)\{display:block/);
});
