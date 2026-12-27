// ۱۴۰۵/۱۰/۰۶: ویرایشگر یادداشت — Enter در فهرست، تمام‌صفحه، چسباندن و کشیدن فایل، مرتب‌سازی هوشمند، جای میکروفون.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.resolve(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const extra = read('app-extra.js');
const css = read('app.css');
const between = (src, from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, from);
  return src.slice(a, b);
};
const code = [
  between(extra, 'function _instrAttachSectionHtml(', '// ── ویرایشگر یادداشت: پیش‌نویس'),
  between(extra, "const _INSTR_DRAFT_PREFIX = 'tp_instr_draft:'", 'function openAddInstruction('),
  between(app, 'async function _appendUploadedAttachments(', 'function _attachKindOpts('),
  between(app, 'function _refreshInstrAttachPreview(', 'async function _applyInstructionCapturedFiles('),
  between(app, 'function insertChecklistItem(', 'function insertNumberedItem('),
].join('\n') + '\nthis.ed = () => _instrEd;';
const plain = value => JSON.parse(JSON.stringify(value));
const wait = () => new Promise(resolve => setImmediate(resolve));

function setup({ id = 7, content = '', attachments = [] } = {}) {
  const els = {}, toasts = [], requests = [], updates = [], on = {};
  const classes = () => { const set = new Set(); return { set, toggle: (name, value) => (value ? set.add(name) : set.delete(name)) }; };
  const node = (key, value = '') => ({ id: key, value, tagName: 'TEXTAREA', selectionStart: 0, selectionEnd: 0, textContent: '', innerHTML: '', dataset: {}, attrs: {}, children: [],
    focus() {}, addEventListener() {}, setAttribute(k, v) { this.attrs[k] = v; }, dispatchEvent() {}, insertAdjacentHTML() {}, insertAdjacentElement() {},
    prepend(el) { this.children.unshift(el); }, after(el) { els['.note-ed-foot'].children.splice(1, 0, el); } });
  const prefix = id == null ? 'instr-' : 'ei-';
  const text = els[prefix + 'content'] = node(prefix + 'content', content);
  const mic = node('mic'), label = node('label');
  text.parentElement = { querySelector: sel => (sel.includes('mic') ? mic : label) };
  for (const key of ['title', 'extra']) els[prefix + key] = node(prefix + key);
  for (const key of ['.note-ed-foot', '.note-ed-full-btn', 'note-ed-ai', 'note-ed-count', 'note-ed-pop-emoji', 'note-ed-pop-more', 'instr-attach-count', 'instr-attach-preview']) els[key] = node(key);
  els['.note-ed-foot'].children.push(els['note-ed-count']);
  const fold = els['.instr-attach-fold'] = { open: false, querySelector: () => els['instr-attach-count'] };
  els['instr-attach-preview'].closest = () => fold;
  const overlay = els['modal-overlay'] = { isConnected: true, classList: classes(), contains: el => el === text,
    addEventListener: (type, fn, capture) => { if (!capture) on[type] = fn; }, querySelector: sel => els[sel.replace('#', '')] || null };
  const c = vm.createContext({
    console, Date, Map, Set, Event: class {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    _db: { instructions: [{ id: 7, type: 'note', title: '', content, attachments }] }, _sbUser: { id: 'u' }, workspace: 'A',
    _workspaceOwnerId: () => 'o', _currentAccountId: () => c.workspace, _teamCanInstructionNode: () => true,
    window: { _pendingInstructionAttachments: [], addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: true }),
      api: { instructions: { update: async p => { updates.push(p); return { ok: true }; } } } },
    document: { getElementById: key => els[key] || null, querySelector: () => null, addEventListener() {}, createElement: () => node('x') },
    history: { state: null, pushState() {} }, location: { href: '#' }, setTimeout: () => 0, clearTimeout() {},
    escapeHtml: String, fa: String, _relTime: () => '', showToast: message => toasts.push(message), renderAttachmentsGrid: list => list.map(a => a.name).join(), _instrAttachOnDelete: () => '',
    _attachVoiceButton() {}, _aiConsent: async () => c.consent, consent: true, _goalAiErrorText: body => 'خطا:' + body?.error, renderRich: value => '<rich>' + value + '</rich>',
    _apiFetch: (url, options) => new Promise(resolve => requests.push({ url, body: JSON.parse(options.body), reply: (body, ok = true) => resolve({ ok, status: ok ? 200 : 422, json: async () => body }) })),
    TP_MAX_ATTACHMENT_BYTES: 10 * 1024 * 1024, _fileId: () => 'f' + Math.random(), _readFileAsDataURL: async () => 'data:', _IDB: { save: async () => {} }, _makeThumbnail: async () => '', _uploadSharedAttachment: async () => true,
  });
  vm.runInContext(code, c);
  c._instrEdStart({ id, prefix });
  return { c, els, on, text, mic, label, fold, overlay, toasts, requests, updates, ed: c.ed() };
}
const press = (t, extraKeys = {}) => {
  const e = { key: 'Enter', target: t.text, preventDefault() { this.stopped = true; }, ...extraKeys };
  t.on.keydown(e);
  return !!e.stopped;
};
const caret = (t, at = t.text.value.length, end = at) => { t.text.selectionStart = at; t.text.selectionEnd = end; };

test('Enter continues every list marker, and a finished row starts an unfinished one', () => {
  for (const [marker, next] of [['☐ ', '☐ '], ['☑ ', '☐ '], ['- [ ] ', '- [ ] '], ['- [x] ', '- [ ] '], ['[ ] ', '[ ] '], ['• ', '• '], ['- ', '- '], ['  - ', '  - ']]) {
    const t = setup({ content: 'بالا\n' + marker + 'متن\nپایین' });
    caret(t, t.text.value.indexOf('\nپایین'));
    assert.ok(press(t), marker);
    assert.equal(t.text.value, `بالا\n${marker}متن\n${next}\nپایین`);
    assert.equal(t.text.selectionStart, `بالا\n${marker}متن\n${next}`.length);
    assert.ok(press(t)); // ردیف خالی ← خط عادی
    assert.equal(t.text.value, `بالا\n${marker}متن\n\nپایین`);
  }
});

test('Enter splits a row at the caret and stays ordinary everywhere else', () => {
  const t = setup({ content: '• یک دو' });
  caret(t, 5);
  press(t);
  assert.equal(t.text.value, '• یک \n• دو');
  for (const [value, at, end, keys] of [['متن', 3], ['', 0], ['\n', 0], ['---', 3], ['-متن', 4], ['• یک', 1], ['• یک', 0, 4], ['• یک', 4, 4, { shiftKey: true }], ['• یک', 4, 4, { ctrlKey: true }], ['• یک', 4, 4, { isComposing: true }]]) {
    const u = setup({ content: value });
    caret(u, at, end);
    assert.equal(press(u, keys), false, JSON.stringify([value, at, keys]));
    assert.equal(u.text.value, value);
  }
  // کیبوردی که نام کلید را نمی‌گوید
  const u = setup({ content: '• یک' });
  caret(u);
  assert.equal(press(u, { key: 'Unidentified' }), false);
  u.on.beforeinput({ target: u.text, inputType: 'insertLineBreak', preventDefault() {} });
  assert.equal(u.text.value, '• یک\n• ');
});

test('heading and list buttons change the current or selected lines and undo themselves', () => {
  const t = setup({ content: 'یک\n- دو\n\nسه' });
  t.ed.last = t.text;
  caret(t, 1);
  t.c._instrEdTool(t.ed, 'heading');
  assert.equal(t.text.value, '# یک\n- دو\n\nسه');
  assert.equal(t.text.selectionStart, 3);
  t.c._instrEdTool(t.ed, 'heading');
  caret(t, 0, t.text.value.length);
  t.c._instrEdTool(t.ed, 'bullet');
  assert.equal(t.text.value, '• یک\n• دو\n\n• سه');
  t.c._instrEdTool(t.ed, 'bullet');
  assert.equal(t.text.value, 'یک\nدو\n\nسه');
  const u = setup({ content: 'متن قبلی\n' }); // هنوز داخل متن نرفته: آخر یادداشت
  u.c._instrEdTool(u.ed, 'bullet');
  assert.equal(u.text.value, 'متن قبلی\n• ');
});

test('full screen is one button; Esc and phone back leave it before leaving the note', () => {
  const t = setup();
  const button = t.els['.note-ed-full-btn'];
  assert.match(button.innerHTML, /⛶[\s\S]*تمام‌صفحه/);
  t.c._instrEdTool(t.ed, 'full');
  assert.ok(t.overlay.classList.set.has('note-ed-full'));
  assert.match(button.innerHTML, /خروج از تمام‌صفحه/);
  assert.equal(button.attrs['aria-pressed'], 'true');
  t.c._instrOnBack({ stopImmediatePropagation() {} });
  assert.ok(!t.overlay.classList.set.has('note-ed-full'));
  assert.equal(t.c.ed(), t.ed, 'the note is still open');
  assert.equal(t.c._instrEdStepBack(t.ed), false);
  assert.match(extra, /if \(!_instrEdStepBack\(open\)\) void _instrEdRequestClose\(\)/);
  assert.match(extra, /\.modal-close'\)\?\.insertAdjacentHTML\('beforebegin'/);
  assert.match(css, /\.note-ed-full \.note-ed-box > textarea\.note-content-textarea \{ flex:1 1 180px !important/);
  assert.match(css, /@media\(min-width:769px\)\{\n  \.note-editor-modal\.note-ed-full\.modal-overlay \{ padding:12px/);
});

const image = (size = 10) => ({ name: 'image.png', type: 'image/png', size });
const clip = (files, text = '') => ({ clipboardData: { files, getData: () => text }, preventDefault() { this.stopped = true; } });

test('a pasted screenshot becomes an attachment of this note and opens the section', async () => {
  const t = setup();
  assert.match(t.c._instrAttachSectionHtml(7, false, true), /<details class="[^"]*instr-attach-fold">/, 'closed while empty');
  const e = clip([image()]);
  t.on.paste(e);
  assert.ok(e.stopped);
  await t.ed.attaching;
  assert.deepEqual(plain(t.c._db.instructions[0].attachments.map(a => a.name)), ['image.png']);
  assert.deepEqual(plain(t.updates), [{ id: 7 }], 'stamped and queued for the other devices');
  assert.equal(t.fold.open, true);
  assert.match(t.toasts.at(-1), /پیوست به یادداشت اضافه شد/);
  assert.match(t.c._instrAttachSectionHtml(7, false, true), /instr-attach-fold" open>/);
});

test('copied text wins over its picture; a file over 10 MB is refused with a message', async () => {
  const t = setup();
  const word = clip([image()], 'متن از اکسل');
  t.on.paste(word);
  assert.ok(!word.stopped && !t.ed.attaching);
  const items = { clipboardData: { files: [], items: [{ kind: 'string' }, { kind: 'file', getAsFile: () => image(11 * 1024 * 1024) }], getData: () => '' }, preventDefault() {} };
  t.on.paste(items);
  await t.ed.attaching;
  assert.equal(t.c._db.instructions[0].attachments.length, 0);
  assert.match(t.toasts.join(), /۱۰ مگابایت/);
  assert.ok(!t.toasts.some(x => /اضافه شد/.test(x)));
});

test('dropping files highlights the box, keeps every file and ignores dragged text', async () => {
  const t = setup({ id: null });
  const drag = (files, types = ['Files']) => ({ dataTransfer: { types, files }, preventDefault() { this.stopped = true; } });
  const words = drag([], ['text/plain']);
  t.on.dragover(words);
  assert.ok(!words.stopped && !t.overlay.classList.set.has('note-ed-drop'));
  const over = drag([]);
  t.on.dragover(over);
  assert.ok(over.stopped && t.overlay.classList.set.has('note-ed-drop'));
  t.on.dragleave({ relatedTarget: t.text });
  assert.ok(t.overlay.classList.set.has('note-ed-drop'), 'moving inside keeps the highlight');
  t.on.drop(drag([image(), { name: 'a.pdf', type: 'application/pdf', size: 5 }]));
  t.on.drop(drag([{ name: 'b.txt', type: 'text/plain', size: 5 }]));
  assert.ok(!t.overlay.classList.set.has('note-ed-drop'));
  assert.equal(t.c._instrEdDirty(t.ed), true, 'closing now would ask');
  await t.ed.attaching;
  assert.deepEqual(plain(t.c.window._pendingInstructionAttachments.map(a => a.name)), ['image.png', 'a.pdf', 'b.txt']);
  assert.match(between(extra, 'async function saveAddInstruction(', 'let title ='), /if \(ed\?\.attaching\) await ed\.attaching;[^\n]*\n  const pending/);
});

test('a file still uploading never lands in another note or workspace', async () => {
  for (const leave of [t => vm.runInContext('_instrEd = null', t.c), t => { t.c.workspace = 'B'; }]) {
    const t = setup({ id: null });
    t.on.paste(clip([image()]));
    leave(t);
    await t.ed.attaching;
    assert.equal(t.c.window._pendingInstructionAttachments.length, 0);
  }
});

const SOURCE = 'امروز با علی حرف زدم';
test('tidy shows a preview first; the text changes only after «جایگزین کن» and can come back', async () => {
  const t = setup({ content: SOURCE });
  t.c._instrEdTool(t.ed, 'tidy');
  await wait();
  assert.deepEqual(t.requests.map(r => [r.url, r.body.text]), [['/api/ai/note-tidy', SOURCE]]);
  t.c._instrEdTool(t.ed, 'tidy');
  await wait();
  assert.equal(t.requests.length, 1, 'one request at a time');
  t.requests[0].reply({ text: '- مرتب', missing: ['25'], new_numbers: false, shorter: true });
  await wait();
  const box = t.els['note-ed-ai'];
  assert.match(box.innerHTML, /25[\s\S]*کوتاه‌تر[\s\S]*<rich>- مرتب<\/rich>[\s\S]*جایگزین کن[\s\S]*انصراف/);
  assert.equal(t.text.value, SOURCE);
  t.c._instrEdTool(t.ed, 'tidy-apply');
  assert.equal(t.text.value, '- مرتب');
  assert.match(box.innerHTML, /برگرداندن متن قبلی/);
  t.text.value += ' و بیشتر';
  t.c._instrEdTool(t.ed, 'tidy-undo');
  assert.equal(t.text.value, SOURCE);
  t.c._instrEdTool(t.ed, 'tidy-undo');
  assert.equal(t.text.value, '- مرتب و بیشتر', 'nothing written later is lost');
});

test('tidy can take only the selected lines and leaves the rest of the note untouched', async () => {
  const value = 'بالا بماند\n\nبا علی حرف زدم\nشنبه زنگ بزنم\n\n' + 'پایین '.repeat(1500);
  const t = setup({ content: value });
  const run = async () => { t.c._instrEdTool(t.ed, 'tidy'); await wait(); };
  await run();
  assert.equal(t.requests.length, 0);
  assert.match(t.toasts.at(-1), /بخشی از متن[\s\S]*انتخاب کن/);
  caret(t, value.indexOf('حرف'), value.indexOf('زنگ')); // وسط دو خط
  await run();
  assert.equal(t.requests.length, 0, 'an old selection in an inactive box does not count');
  t.c.document.activeElement = t.text;
  await run();
  assert.equal(t.requests[0].body.text, 'با علی حرف زدم\nشنبه زنگ بزنم', 'whole lines');
  t.requests[0].reply({ text: '- علی\n- شنبه' });
  await wait();
  assert.match(t.els['note-ed-ai'].innerHTML, /فقط برای خط‌های انتخاب‌شده/);
  t.c._instrEdTool(t.ed, 'tidy-apply');
  assert.equal(t.text.value, value.replace('با علی حرف زدم\nشنبه زنگ بزنم', '- علی\n- شنبه'));
  t.c._instrEdTool(t.ed, 'tidy-undo');
  assert.equal(t.text.value, value);
  const range = (...args) => plain(t.c._instrTidyRange(...args));
  assert.deepEqual(range('الف\nب\nج', 4, 6), { start: 4, end: 5, partial: true }, 'the line after the break is not included');
  assert.deepEqual(range('\n الف ب \n', 0, 0), { start: 2, end: 7, partial: false });
  assert.deepEqual(range('الف ب', 0, 5), { start: 0, end: 5, partial: false });
  assert.deepEqual(range('الف\n\nب', 3, 5), { start: 0, end: 6, partial: false }, 'a blank selection means the whole note');
});

test('cancel, an error, a changed text and a missing consent all leave the text alone', async () => {
  const start = async t => { t.c._instrEdTool(t.ed, 'tidy'); await wait(); };
  let t = setup({ content: SOURCE });
  await start(t);
  t.c._instrEdTool(t.ed, 'tidy-cancel');
  t.requests[0].reply({ text: 'دیر رسید' });
  await wait();
  assert.equal(t.els['note-ed-ai'].innerHTML, '');
  await start(t);
  t.requests[1].reply({ error: 'daily_limit' }, false);
  await wait();
  assert.equal(t.toasts.at(-1), 'خطا:daily_limit');
  await start(t);
  t.requests[2].reply({ text: 'مرتب' });
  await wait();
  t.text.value = SOURCE + ' ادامه';
  t.c._instrEdTool(t.ed, 'tidy-apply');
  assert.equal(t.text.value, SOURCE + ' ادامه');
  assert.match(t.toasts.at(-1), /عوض شد/);
  for (const [content, consent] of [[SOURCE, false], ['کوتاه', true], ['کلمه '.repeat(2000), true]]) {
    t = setup({ content });
    t.c.consent = consent;
    await start(t);
    assert.equal(t.requests.length, 0);
    assert.equal(t.text.value, content);
  }
});

test('the microphone sits inside the box, at the start of the bottom strip, away from text and counter', () => {
  const t = setup();
  assert.deepEqual(t.els['.note-ed-foot'].children.map(el => el.id), ['mic', 'label', 'note-ed-count']);
  const box = t.c._instrEdBoxHtml('<textarea></textarea>');
  assert.match(box, /<div class="note-ed-box"><textarea><\/textarea>\s*<div class="note-ed-foot"><div class="note-ed-count"/);
  assert.match(css, /\.note-ed-foot > \.voice-mic-btn \{ position:static/, 'takes its own room instead of floating over the text');
  assert.match(css, /\.note-ed-count \{[^}]*margin-inline-start:auto/);
  const block = between(css, '.note-ed-bar {', '.note-ed-leave .tp-dialog-actions .btn');
  assert.doesNotMatch(block, /(?:^|[\s;{])(?:(?:min|max|margin|padding|border)-)?(?:left|right|width|height)\s*:/, 'logical properties only');
});

test('one tool row: stickers and secondary tools are in menus, once in each form', () => {
  const tools = between(extra, 'function _instrEdToolsHtml(', 'function _instrEdBoxHtml(');
  const row = tools.slice(0, tools.indexOf('note-ed-pop note-ed-emojis'));
  for (const label of ['چک‌لیست', 'تیتر', '• فهرست', '✨ مرتب‌سازی', '😊', '⋯']) assert.ok(row.includes(label), label);
  for (const label of ['کپی تمیز', 'چاپ / PDF']) assert.ok(!row.includes(label) && tools.includes(label), label);
  assert.match(row, /data-ned="tidy" data-ai-text\$\{_aiTextHidden\(\)\}/, 'hidden when AI is off for the user');
  assert.doesNotMatch(extra, /richToolbar\('(?:instr|ei)-content'\)/);
  for (const id of ['instr-content', 'ei-content']) assert.ok(extra.includes(`_instrEdToolsHtml('${id}')`));
});
