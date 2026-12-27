// ۱۴۰۵/۱۰/۰۶: مرکز دانش — پیش‌نویس، ذخیره خودکار، جلوگیری از بستن اشتباهی، یادداشت سریع و تبدیل به کار.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.resolve(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const extra = read('app-extra.js');
const between = (src, from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, from);
  return src.slice(a, b);
};
const code = [
  between(extra, "const _INSTR_DRAFT_PREFIX = 'tp_instr_draft:'", 'function openAddInstruction('),
  between(extra, 'function _setInstructionSaveBusy(', 'function openEditInstruction('),
  between(extra, 'async function _instrEdSaveNow(', 'async function deleteInstruction('),
  between(extra, 'function _parseTags(', 'function _instrTagsHtml('),
  between(extra, 'function _instrIsContainerNode(', 'function _instrIsDescendantOf('),
  between(extra, 'const INSTR_DEFAULT_CATEGORIES', 'function _instrSameParent('),
  between(extra, "let _instrView = 'list'", 'let _instrFilter'),
  between(app, 'function insertChecklistItem(', 'function insertNumberedItem('),
  between(app, 'async function _toggleChecklistItem(', 'function _updateChecklistAnswer('),
  between(app, 'function _instrAncestors(', 'function _instrDescendants('),
].join('\n') + '\nthis.ed = () => _instrEd; this.view = () => _instrView;';

const FIELDS = ['title', 'content', 'extra', 'importance', 'status', 'date', 'tags', 'icon', 'color'];
const NODES = () => [
  { id: 1, parent_id: null, type: 'kcategory', kcat_key: 'personal', title: 'شخصی', updated_at: '2026-01-01T00:00:00Z' },
  { id: 2, parent_id: null, type: 'kcategory', title: 'کسب‌وکار', updated_at: '2026-01-01T00:00:00Z' },
  { id: 3, parent_id: 2, type: 'category', title: 'قراردادها', updated_at: '2026-01-02T00:00:00Z' },
  { id: 7, parent_id: 3, type: 'note', title: 'یادداشت', content: 'متن', tags: ['الف'], updated_at: '2026-01-05T00:00:00Z' },
  { id: 8, parent_id: 3, type: 'file', title: 'فایل', updated_at: '2026-01-04T00:00:00Z' },
  { id: 9, parent_id: 1, type: 'note', title: 'قدیمی', content: '', updated_at: '2026-01-03T00:00:00Z' },
];

function setup({ store = {}, desktop = true } = {}) {
  const localStorage = new Proxy(store, { get: (t, k) => ({
    getItem: key => (key in t ? t[key] : null), setItem: (key, v) => { t[key] = String(v); }, removeItem: key => { delete t[key]; },
  }[k] || t[k]) });
  const els = {}, listeners = {}, timers = [], calls = [], toasts = [];
  let answer = 'cancel', timerId = 0;
  const node = (id, value = '') => ({
    id, value, tagName: /title/.test(id) ? 'INPUT' : 'TEXTAREA', selectionStart: 0, selectionEnd: 0, scrollTop: 0, textContent: '', innerHTML: '', isConnected: true,
    focus() {}, addEventListener() {}, setAttribute() {}, dispatchEvent() {}, click() { calls.push('click:' + id); },
  });
  const c = vm.createContext({
    localStorage, console, Date, Map, Set, Event: class {}, workspace: 'A',
    _db: { instructions: NODES() }, _sbUser: { id: 'u' }, _sbSession: null, _staffInstructionContext: null, currentPage: 'instructions',
    _workspaceOwnerId: () => 'o', _currentAccountId: () => c.workspace, _teamCanCreateInstruction: () => true, _teamCanInstructionNode: () => true,
    window: {
      _pendingInstructionAttachments: [], matchMedia: () => ({ matches: desktop }),
      addEventListener: (type, fn) => { listeners[type] = fn; }, removeEventListener: type => { delete listeners[type]; },
    },
    document: { getElementById: id => els[id] || null, querySelector: () => null, addEventListener() {}, createElement: () => node('note-ed-status') },
    history: { state: null, pushState(s) { this.state = s; calls.push('push'); }, back() { calls.push('back'); } }, location: { href: '#' },
    setTimeout: (fn, ms) => { timers.push({ id: ++timerId, fn, ms }); return timerId; },
    clearTimeout: id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); },
    escapeHtml: v => String(v), escapeAttr: v => String(v), fa: String, _relTime: () => 'الان', _save: () => calls.push('_save'),
    _enqueueDurableBusinessDelta: (col, item) => calls.push('delta:' + col + ':' + item.id),
    showToast: text => toasts.push(text), renderInstructions() {}, copyToClipboard: text => calls.push('copy:' + text),
    _tpDialog: async options => { calls.push('ask:' + options.buttons.map(b => b.value).join()); return answer; },
    closeModal() { c._instrEdLeaving(null); delete els['modal-overlay']; calls.push('closed'); },
  });
  c.window.api = { instructions: {
    update: async p => {
      const item = c._db.instructions.find(n => n.id === +p.id);
      if (item) Object.assign(item, p, { id: item.id, updated_at: new Date().toISOString() });
      calls.push('update'); return { ok: true };
    },
    add: async p => { const id = 100 + calls.length; c._db.instructions.push({ ...p, id, updated_at: new Date().toISOString() }); calls.push('add'); return { ok: true, id }; },
  } };
  vm.runInContext(code, c);
  // فرم ساختگی: همان شناسه‌هایی که openAddInstruction و openEditInstruction می‌سازند
  const open = (opts = {}) => {
    const n = opts.id == null ? null : c._db.instructions.find(x => x.id === opts.id);
    const prefix = n ? 'ei-' : 'instr-';
    for (const key of Object.keys(els)) delete els[key];
    const value = { title: n?.title, content: n?.content, tags: (n?.tags || []).join('، '), importance: 'normal', status: 'active', icon: '📝', color: '#7c6af7' };
    FIELDS.forEach(name => { els[prefix + name] = node(prefix + name, value[name] || ''); });
    ['note-ed-draft', 'note-ed-count', 'note-ed-status'].forEach(id => { els[id] = node(id); });
    if (opts.quick) els['instr-folder'] = { ...node('instr-folder', String(opts.parentId)), options: c._instrQuickFolders().map(f => ({ value: String(f.id) })) };
    els['modal-overlay'] = { isConnected: true, addEventListener() {}, remove() { delete els['modal-overlay']; this.isConnected = false; },
      querySelector: sel => els[sel.replace('#', '')] || (sel.includes('btn-primary') ? node('save') : null) };
    c._instrEdStart({ prefix, ...opts });
    return c.ed();
  };
  const type = (id, value) => { els[id].value = value; c._instrEdTouched(c.ed()); };
  const run = async ms => {
    for (const t of timers.filter(t => t.ms <= ms)) { timers.splice(timers.indexOf(t), 1); await t.fn(); }
    await new Promise(resolve => setImmediate(resolve));
  };
  const autosave = async () => { await run(3000); await run(3000); await run(3000); };
  return { c, els, store, listeners, timers, calls, toasts, open, type, run, autosave, answer: v => { answer = v; } };
}
const drafts = store => Object.keys(store).filter(key => key.startsWith('tp_instr_draft:'));
const plain = value => JSON.parse(JSON.stringify(value));

test('a new note is kept on the device per workspace and folder, and comes back only there', async () => {
  const t = setup();
  t.open({ parentId: 3 });
  t.type('instr-content', 'نیمه‌کاره');
  assert.deepEqual(t.timers.map(x => x.ms), [1500], 'draft only; a new note is never saved by itself');
  assert.equal(drafts(t.store).length, 0);
  await t.run(1500);
  assert.deepEqual(drafts(t.store), ['tp_instr_draft:u~o~A:new:3']);

  const again = setup({ store: t.store }); // برنامه بسته و دوباره باز شد
  let ed = again.open({ parentId: 3 });
  assert.match(again.els['note-ed-draft'].innerHTML, /پیش‌نویس ذخیره‌نشده از الان پیدا شد[\s\S]*بازیابی پیش‌نویس[\s\S]*حذف پیش‌نویس/);
  assert.equal(again.els['instr-content'].value, '', 'nothing is restored without asking');
  again.c._instrEdResolveDraft(ed, true);
  assert.equal(again.els['instr-content'].value, 'نیمه‌کاره');

  const other = setup({ store: t.store });
  other.c.workspace = 'B';
  assert.equal(other.open({ parentId: 3 }).found, null, 'another workspace');
  other.c.workspace = 'A';
  assert.equal(other.open({ parentId: 1 }).found, null, 'another folder');
  ed = other.open({ parentId: 3 });
  other.c._instrEdResolveDraft(ed, false);
  assert.equal(drafts(t.store).length, 0);
});

test('switching workspace while the editor is open writes nothing into either workspace', async () => {
  const t = setup();
  t.open({ parentId: 3 });
  t.type('instr-content', 'متن');
  t.c.workspace = 'B';
  await t.run(1500);
  assert.equal(drafts(t.store).length, 0);
});

test('typing before answering the draft bar loses neither text', async () => {
  const t = setup();
  t.open({ parentId: 3 });
  t.type('instr-content', 'قدیمی');
  await t.run(1500);
  let u = setup({ store: t.store });
  u.open({ parentId: 3 });
  u.type('instr-content', 'تازه');
  await u.run(1500); // همان کلید؛ پیش‌نویس قبلی باید داخلش بماند
  u = setup({ store: t.store });
  const ed = u.open({ parentId: 3 });
  assert.equal(ed.found.draft.values.content, 'تازه');
  u.c._instrEdResolveDraft(ed, false);
  assert.equal(ed.found.draft.values.content, 'قدیمی');
  u.type('instr-content', 'سومی');
  u.c._instrEdResolveDraft(ed, true);
  assert.equal(u.els['instr-content'].value, 'قدیمی');
  assert.equal(ed.found.draft.values.content, 'سومی', 'text in the form becomes the next offer');
});

test('auto-save stores only what changed, stamps it, keeps the window and clears the draft', async () => {
  const t = setup();
  const ed = t.open({ id: 7, parentId: 3 });
  t.c._db.instructions[3].color = '#remote'; // تغییر دستگاه دیگر در بخشی که اینجا دست نخورده
  t.type('ei-content', 'متن بیشتر');
  await t.run(1500);
  assert.deepEqual(drafts(t.store), ['tp_instr_draft:u~o~A:7']);
  await t.autosave();
  const note = t.c._db.instructions[3];
  assert.equal(note.content, 'متن بیشتر');
  assert.equal(note.color, '#remote');
  assert.ok(note.updated_at > '2026-06');
  assert.equal(t.els['note-ed-status'].textContent, 'ذخیره شد ✓');
  assert.equal(t.c.ed(), ed);
  assert.ok(!t.calls.includes('closed'));
  assert.equal(drafts(t.store).length, 0);
  assert.equal(t.listeners.beforeunload, undefined);
  // مسیر واقعی ذخیره هم زمان می‌زند، در صف می‌گذارد و _save می‌کند
  assert.match(between(app, "instructions: {\n    getAll", 'delete: (id) =>'), /item\.updated_at = new Date\(\)\.toISOString\(\);\s*if \(typeof _enqueueDurableBusinessDelta[\s\S]*?_save\(\); return _P/);
});

test('text typed while a save is running stays unsaved and is saved next', async () => {
  const t = setup();
  const ed = t.open({ id: 7 });
  t.type('ei-content', 'یک');
  const update = t.c.window.api.instructions.update;
  t.c.window.api.instructions.update = async p => { t.els['ei-content'].value = 'یک دو'; return update(p); };
  await t.autosave();
  assert.equal(t.c._db.instructions[3].content, 'یک');
  assert.equal(t.c._instrEdDirty(ed), true);
  assert.equal(JSON.parse(t.store[drafts(t.store)[0]]).values.content, 'یک دو');
});

test('auto-save never overwrites another device, an empty title or a deleted note', async () => {
  for (const [prepare, status] of [
    [t => { t.c._db.instructions[3] = { ...t.c._db.instructions[3], content: 'از دستگاه دیگر' }; }, /دستگاه دیگری/],
    [t => { t.els['ei-title'].value = ' '; }, /عنوان خالی/],
    [t => { t.c._db.instructions.splice(3, 1); }, /حذف شده/],
  ]) {
    const t = setup();
    t.open({ id: 7 });
    prepare(t);
    t.type('ei-content', 'متن من');
    await t.autosave();
    assert.ok(!t.calls.includes('update'));
    assert.match(t.els['note-ed-status'].textContent, status);
    t.c._instrEdFlushDraft(t.c.ed());
    assert.equal(drafts(t.store).length, 1, 'the text is still safe on the device');
  }
});

test('manual save on a conflict asks and can keep both versions', async () => {
  const t = setup();
  t.open({ id: 7, parentId: 3 });
  t.c._db.instructions[3] = { ...t.c._db.instructions[3], content: 'از دستگاه دیگر' };
  t.type('ei-content', 'متن من');
  await t.c.saveEditInstruction(7, 'note');
  assert.ok(t.c.ed() && !t.calls.includes('update'), 'continue writing changes nothing');
  t.answer('copy');
  await t.c.saveEditInstruction(7, 'note');
  assert.equal(t.c._db.instructions[3].content, 'از دستگاه دیگر');
  assert.equal(t.c._db.instructions.at(-1).content, 'متن من');
  assert.equal(t.c._db.instructions.at(-1).parent_id, 3);
  assert.equal(drafts(t.store).length, 0);
});

test('an unsaved note does not close silently: ×, Esc, backdrop and phone back all ask', async () => {
  const t = setup();
  let ed = t.open({ id: 7 });
  assert.ok(t.calls.includes('push'), 'an extra history step catches the back button');
  t.type('ei-content', 'عوض شد');
  assert.ok(t.listeners.beforeunload);
  const leaving = { preventDefault() { this.stopped = true; } };
  t.listeners.beforeunload(leaving);
  assert.ok(leaving.stopped);

  await t.c._instrEdRequestClose(); // ادامه نوشتن
  assert.deepEqual(t.calls.filter(x => x.startsWith('ask')), ['ask:save,cancel,discard']);
  assert.equal(t.c.ed(), ed);
  let stopped = 0;
  t.c._instrOnBack({ stopImmediatePropagation: () => { stopped += 1; } });
  await t.run(0);
  assert.equal(stopped, 1);
  assert.equal(t.calls.filter(x => x === 'push').length, 2, 'the step is put back');
  assert.equal(t.calls.filter(x => x.startsWith('ask')).length, 2);

  t.answer('save');
  await t.c._instrEdRequestClose();
  assert.ok(t.calls.includes('click:save'));
  t.answer('discard');
  await t.c._instrEdRequestClose();
  assert.equal(t.c.ed(), null);
  assert.equal(t.c._db.instructions[3].content, 'متن');
  assert.equal(drafts(t.store).length, 0);
  assert.equal(t.listeners.beforeunload, undefined);

  ed = t.open({ id: 7 }); // بدون تغییر، بدون پرسش
  const asked = t.calls.filter(x => x.startsWith('ask')).length;
  t.c._instrOnBack({ stopImmediatePropagation() {} });
  assert.equal(t.c.ed(), null);
  assert.equal(t.calls.filter(x => x.startsWith('ask')).length, asked);

  const start = between(extra, 'function _instrEdStart(', 'async function _instrEdRequestClose(');
  assert.match(start, /\.modal-close, \.modal-actions \.btn-ghost/);
  assert.match(start, /e\.target === overlay && ed\.downOutside && _instrEdDirty\(ed\)/);
  assert.match(start, /e\.key !== 'Escape'/);
  assert.ok(extra.indexOf("addEventListener('popstate', _instrOnBack)") < extra.indexOf("addEventListener('popstate', function (e)"));
  assert.match(app, /function closeModal\(\) \{\n  if \(typeof _instrEdLeaving === 'function'\) _instrEdLeaving\(null\);/);
  assert.match(app, /function openModal\([^\n]*\n  if \(typeof _instrEdLeaving === 'function'\) _instrEdLeaving\(opts\);/);
});

test('saving a new note removes its draft at once, so a crash cannot create it twice', async () => {
  const t = setup();
  t.open({ parentId: 1, quick: true });
  t.type('instr-content', '**ایده اول**\nادامه');
  t.els['instr-folder'].value = '3';
  await t.run(1500);
  assert.deepEqual(drafts(t.store), ['tp_instr_draft:u~o~A:new:3']);
  let during;
  t.c._sbSession = { token: 'x' };
  t.c._syncToServer = async () => { during = drafts(t.store).length; t.els['instr-content'].value += '\nحین همگام‌سازی'; return { ok: true }; };
  await t.c.saveAddInstruction(1, 'note');
  assert.equal(during, 0);
  const saved = t.c._db.instructions.at(-1);
  assert.equal(saved.title, 'ایده اول', 'title comes from the first line');
  assert.equal(saved.parent_id, 3);
  assert.match(saved.content, /حین همگام‌سازی$/);
  assert.equal(t.calls.filter(x => x === 'add').length, 1);
  assert.equal(drafts(t.store).length, 0);
  assert.equal(t.c._instrDefaultFolder(t.c._instrQuickFolders()), 3, 'the last folder is the next default');
});

test('quick note: starts in «شخصی», shows full paths and finds its draft from any folder', async () => {
  const t = setup();
  const folders = t.c._instrQuickFolders();
  assert.equal(t.c._instrDefaultFolder(folders), 1);
  assert.ok(folders.some(f => f.label === '📁 کسب‌وکار / 📁 قراردادها'), plain(folders.map(f => f.label)));
  t.open({ parentId: 3, quick: true });
  t.type('instr-content', 'سریع');
  await t.run(1500);
  const u = setup({ store: t.store });
  const ed = u.open({ parentId: 1, quick: true });
  u.c._instrEdResolveDraft(ed, true);
  assert.equal(u.els['instr-folder'].value, '3');
  assert.match(extra, /onclick="openQuickInstruction\(\)"[^>]*>\+ یادداشت سریع</);
});

test('latest notes and category numbers come from the whole subtree', () => {
  const { c } = setup();
  const flat = c._db.instructions;
  assert.deepEqual(plain(c._instrRecentNotes(flat).map(n => n.id)), [7, 9]);
  flat.push(...Array.from({ length: 9 }, (_, i) => ({ id: 50 + i, parent_id: 1, type: 'note', title: 'n', updated_at: '2026-02-0' + (i + 1) + 'T00:00:00Z' })));
  assert.deepEqual(plain(c._instrRecentNotes(flat).map(n => n.id)), [58, 57, 56, 55, 54]);
  assert.match(c._instrRecentHtml(flat), /⏱ آخرین یادداشت‌ها[\s\S]*openNoteDetail\(58\)/);
  assert.equal(c._instrRecentHtml(flat.filter(n => n.type !== 'note')), '');
  assert.deepEqual(plain(c._instrFolderStats(flat).get(2)), { folders: 1, notes: 1, files: 1, last: Date.parse('2026-01-05T00:00:00Z') });
  flat.push({ id: 70, parent_id: 71, type: 'category', title: 'a' }, { id: 71, parent_id: 70, type: 'category', title: 'b' });
  assert.ok(c._instrFolderStats(flat).has(70), 'a broken loop does not hang');
  assert.match(extra, /!_instrParentId && !instrSearch && _instrFilter === 'all' \? _instrRecentHtml\(flat\)/);
});

test('cards are the desktop default, a list on phones, and the user choice always wins', () => {
  const view = (options, saved) => {
    const { c } = setup(options);
    if (saved) c._db.preferences = { knowledgeView: saved };
    c._instrLoadViewPreference();
    return c.view();
  };
  assert.equal(view({ desktop: true }), 'gallery');
  assert.equal(view({ desktop: false }), 'list');
  assert.equal(view({ desktop: true }, 'list'), 'list');
  assert.equal(view({ desktop: true, store: { teampulse_knowledge_view: 'compact' } }), 'compact');
});

test('send to tasks takes the selection, then the current line, then the title', () => {
  const { c } = setup();
  const value = '# طرح\n- [ ] **تماس** با چاپخانه\nدو\nسه';
  const values = { title: 'عنوان', content: value };
  const at = (start, end = start) => ({ tagName: 'TEXTAREA', value, selectionStart: start, selectionEnd: end });
  assert.equal(c._instrTodoText(at(value.indexOf('دو'), value.length), values), 'دو\nسه');
  assert.equal(c._instrTodoText(at(value.indexOf('چاپ')), values), 'تماس با چاپخانه');
  assert.equal(c._instrTodoText(null, values), 'عنوان');
  assert.equal(c._instrTodoText(null, { title: '', content: value }), 'طرح');
});

test('opening the task form sets the note aside and brings the same window back', async () => {
  const t = setup();
  const ed = t.open({ id: 7 });
  t.type('ei-content', 'ذخیره‌نشده');
  t.c.openAddTodo = async () => { t.c._instrEdLeaving({ overlayClass: 'tp-new-todo' }); t.els['modal-overlay'] = {}; t.els['todo-quick'] = { value: '', dispatchEvent() {}, focus() {} }; };
  t.els['ei-title'].value = 'عنوان کار';
  await t.c._instrEdToTodo(ed);
  assert.equal(t.els['todo-quick'].value, 'عنوان کار');
  assert.equal(ed.parked, true);
  assert.equal(drafts(t.store).length, 1);
  await t.autosave();
  assert.ok(!t.calls.includes('update'), 'no auto-save while it is aside');
  let back;
  t.els.modals = { appendChild: el => { back = el; } };
  delete t.els['modal-overlay'];
  t.c._instrEdReturn();
  await t.run(250);
  assert.equal(back, ed.overlay);
  assert.equal(ed.parked, false);
  assert.equal(t.els['ei-content'].value, 'ذخیره‌نشده');
});

test('checklist rows, clean copy and word count', async () => {
  const t = setup();
  const ed = t.open({ id: 7 });
  t.els['ei-content'].value = 'خط یک\nخط دو';
  ed.last = t.els['ei-content'];
  t.els['ei-content'].selectionStart = t.els['ei-content'].selectionEnd = 2;
  t.c._instrEdTool(ed, 'check');
  assert.equal(t.els['ei-content'].value, 'خط یک\n[ ] \nخط دو');
  assert.equal(t.c._instrPlainText('## تیتر\n- [ ] **یک**\n[x] {{c:#ff0000}}دو{{/c}}\n- سه ==چهار==\n[سایت](https://a.ir)'),
    'تیتر\n☐ یک\n☑ دو\n• سه چهار\nسایت (https://a.ir)');
  assert.deepEqual(plain(t.c._instrTextCount('☐ یک دو\n---\nمی‌روم')), { words: 3, chars: 18 });
  // تیک زدن در نمایش یادداشت باید زمان بخورد تا به دستگاه دیگر برسد
  const note = t.c._db.instructions[3];
  note.content = '- [ ] کار';
  await t.c._toggleChecklistItem(7, 'content', { checked: true, closest: () => null }, 0);
  assert.equal(note.content, '- [x] کار');
  assert.ok(note.updated_at > '2026-06' && t.calls.includes('delta:instructions:7'));
});

test('a new device never duplicates or revives default categories', () => {
  const t = setup();
  const list = () => t.c._db.instructions;
  t.c._nextId = () => 500 + list().length;
  t.c._sbSession = { token: 'x' };
  t.c._db = { instructions: [] };
  t.c._instrEnsureKnowledgeStructure();
  assert.equal(list().length, 0, 'waits until the server list has arrived');
  t.c.window._tpSessionFetchedParts = new Set(['instructions']);
  t.c._db = { instructions: [...NODES(), { id: 30, parent_id: null, staff_id: '4', type: 'note', title: 'پرسنل' }] };
  t.c._instrEnsureKnowledgeStructure();
  assert.equal(list().length, 7, 'deleted defaults stay deleted');
  assert.equal(list().at(-1).parent_id, null, 'staff notes stay where they are');
  assert.equal(t.c._db._knowledgeSchemaVersion, 3);
  t.c._db = { instructions: [...NODES(), { id: 31, parent_id: null, type: 'note', title: 'بی‌پوشه' }] };
  t.c._instrEnsureKnowledgeStructure();
  assert.deepEqual(plain(list().slice(7).map(n => n.title)), ['عمومی', 'یادداشت‌های عمومی'], 'only the place for loose notes');
  t.c._db = { instructions: [] };
  t.c._instrEnsureKnowledgeStructure();
  assert.equal(list().filter(n => n.type === 'kcategory').length, 6, 'a really new account still gets the defaults');
});
