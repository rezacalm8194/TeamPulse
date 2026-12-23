const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.resolve(__dirname, '../../app.js'), 'utf8');
const start = app.indexOf('function _tpPlacePageSearch(');
const body = app.slice(start, app.indexOf('let isDark', start));

class Element {
  constructor(tag = '', name = '') {
    Object.assign(this, { tag, name, children: [], dataset: {}, attrs: {}, events: {}, value: '', hidden: false });
    const classes = new Set();
    this.classList = { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c),
      toggle: (c, on = !classes.has(c)) => { if (on) classes.add(c); else classes.delete(c); return on; } };
  }
  remove() {
    if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(child => child !== this);
    this.parentNode = null;
  }
  append(...nodes) {
    for (const node of nodes) {
      node.remove();
      node.parentNode = this;
      this.children.push(node);
    }
  }
  insertBefore(node, ref) {
    node.remove();
    node.parentNode = this;
    this.children.splice(this.children.indexOf(ref), 0, node);
  }
  replaceChildren(...nodes) {
    for (const child of [...this.children]) child.remove();
    this.append(...nodes);
  }
  querySelector(selector) {
    const matches = selector === 'input'
      ? node => node.tag === 'input'
      : node => selector.includes('.' + node.name);
    return this.children.find(matches) || null;
  }
  setAttribute(name, value) { this.attrs[name] = value; }
  getAttribute(name) { return this.attrs[name]; }
  addEventListener(type, fn) { (this.events[type] ||= []).push(fn); }
  dispatchEvent(event) { for (const fn of this.events[event.type] || []) fn(event); }
  focus() {}
}

function setup() {
  const parent = new Element();
  const content = new Element();
  const actions = new Element();
  const header = new Element();
  header.append(actions);
  parent.append(header, content);
  const slot = () => header.children.find(node => node.id === 'tp-page-search');
  const document = {
    getElementById: id => ({ 'topbar-actions': actions, content, 'tp-page-search': slot() })[id],
    createElement: tag => new Element(tag),
  };
  const ctx = vm.createContext({ document, Event, currentPage: 'payments' });
  vm.runInContext(body, ctx);
  return { ctx, header, content, actions, slot };
}

function search(name = 'table-search') {
  const box = new Element('div', name);
  const input = new Element('input');
  box.append(input);
  return { box, input };
}

test('one search sits in the header before page actions and clear triggers the original input handler', () => {
  const { ctx, header, actions, slot } = setup();
  const { box, input } = search();
  actions.append(box);
  input.value = 'query';
  let calls = 0;
  input.addEventListener('input', () => calls++);
  ctx._tpPlacePageSearch();
  assert.equal(header.children[0], slot());
  assert.equal(header.children[1], actions);
  assert.equal(actions.children.length, 0);
  assert.equal(slot().children[0].children[1], input);
  const clear = slot().children[0].children[2];
  clear.dispatchEvent(new Event('click'));
  assert.equal(input.value, '');
  assert.equal(clear.hidden, true);
  assert.equal(calls, 1);
});

test('inline search replaces a topbar duplicate and leaving the page clears the slot', () => {
  const { ctx, actions, content, slot } = setup();
  const top = search();
  const inline = search('income-inline-search');
  actions.append(top.box);
  content.append(inline.box);
  ctx._tpPlacePageSearch();
  ctx._tpPlacePageSearch(true);
  assert.equal(slot().children[0].children[1], inline.input);
  assert.equal(actions.children.length, 0);
  assert.equal(content.children.length, 0);
  ctx.currentPage = 'home';
  ctx._tpPlacePageSearch(true);
  assert.equal(slot().hidden, true);
});
