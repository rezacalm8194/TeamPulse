// ۱۴۰۵/۱۰/۰۲: پیش‌نویس فرم جلسه، برای وقتی که گوشی برنامه را وسط نوشتن می‌بندد.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.resolve(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const code = app.slice(app.indexOf("const _SES_DRAFT_PREFIX"), app.indexOf('function _applySesDraft('))
  + app.slice(app.indexOf('function _sessNoteDraftRead('), app.indexOf('async function openAddSessionGeneral('));

function setup() {
  const store = {};
  const localStorage = new Proxy(store, { get: (t, k) => ({
    getItem: key => (key in t ? t[key] : null), setItem: (key, v) => { t[key] = v; }, removeItem: key => { delete t[key]; },
  }[k] || t[k]) });
  const els = {};
  ['f-ses-title', 'f-ses-note', 'f-ses-extra', 'f-ses-achievements', 'f-ses-date', 'f-ses-importance', 'f-ses-rating', 'f-ses-student'].forEach(id => { els[id] = { value: '' }; });
  els['f-ses-student'].value = '51';
  els['modal-overlay'] = { isConnected: true, contains: () => false, querySelector: () => null, addEventListener() {} };
  const applied = [];
  const c = vm.createContext({
    localStorage, window: { addEventListener() {} }, Date, Object, workspace: 'A',
    document: { getElementById: id => els[id] || null, addEventListener() {}, activeElement: null },
    _sbUser: { id: 'u' }, _workspaceOwnerId: () => 'o', _currentAccountId: () => c.workspace, allStudents: [{ id: 51 }, { id: 52 }],
    _collectSessionCaseForm: () => ({ case_form_id: null, case_form_responses: [] }), _getCheckedAchievementTags: () => [], _sessionTimerTotalSeconds: () => 0,
    _dataFingerprint: v => v, showToast() {}, setInterval() {}, clearInterval() {}, _applySesDraft: (o, saved) => applied.push(saved),
  });
  vm.runInContext(code, c);
  return { c, els, store, applied };
}

test('typing survives a killed app and returns only for the same customer and workspace', () => {
  const { c, els, store } = setup();
  c._startSesDraft(null, 51, null);
  els['f-ses-date'].value = '۱۴۰۵/۱۰/۰۱';
  c._persistOpenSesDraft();
  assert.equal(Object.keys(store).length, 0, 'a date alone is not a draft');
  els['f-ses-note'].value = 'یادداشت';
  c._persistOpenSesDraft();
  assert.equal(c._findNewSesDraft(51).data.fields.note, 'یادداشت');
  assert.equal(c._findNewSesDraft(51).data.fields.date, '۱۴۰۵/۱۰/۰۱');
  assert.equal(c._findNewSesDraft(52), null);
  assert.equal(c._findNewSesDraft(null).student, 51);
  c.workspace = 'B';
  assert.equal(c._findNewSesDraft(null), null);
  c._persistOpenSesDraft();
  assert.equal(Object.keys(store).length, 1, 'nothing is written into another workspace');
  c.workspace = 'A';
  c._clearOpenSesDraft();
  assert.equal(Object.keys(store).length, 0);
});

test('changing the customer inside the form moves the draft', () => {
  const { c, els, store } = setup();
  c._startSesDraft(null, 51, null);
  els['f-ses-note'].value = 'اول';
  c._persistOpenSesDraft();
  els['f-ses-student'].value = '52';
  c._persistOpenSesDraft();
  assert.equal(Object.keys(store).length, 1);
  assert.equal(c._findNewSesDraft(52).data.fields.note, 'اول');
});

test('editing keeps only the changed fields', () => {
  const { c, els, applied } = setup();
  els['f-ses-title'].value = 'قدیمی';
  els['f-ses-note'].value = 'متن';
  c._startSesDraft(9, 51, null);
  els['f-ses-note'].value = 'متن تازه';
  c._persistOpenSesDraft();
  const saved = c._readSesDraft(c._sesDraftKey('edit', 9));
  assert.deepEqual(Object.keys(saved.data.fields), ['note']);
  c._startSesDraft(9, 51, saved);
  assert.equal(applied.length, 1);
});

test('quick note text is stored per customer and old drafts expire', () => {
  const { c, store } = setup();
  c._sessNoteDraftSave(51, 'سریع');
  assert.equal(c._sessNoteDraftRead(51), 'سریع');
  assert.equal(c._sessNoteDraftRead(52), '');
  store[Object.keys(store)[0]] = JSON.stringify({ text: 'کهنه', at: Date.now() - 31 * 864e5 });
  assert.equal(c._sessNoteDraftRead(51), '');
  assert.equal(Object.keys(store).length, 0);
});

test('restored visit text is never sent to the AI service by itself', () => {
  const ai = read('app-ai.js');
  const open = ai.slice(ai.indexOf('function openAiVisit('), ai.indexOf('function _visitAiForm('));
  assert.match(open, /if \(_visitAi\.text\.length >= 5\)/);
  assert.doesNotMatch(open, /_sessNoteDraftRead/);
});
