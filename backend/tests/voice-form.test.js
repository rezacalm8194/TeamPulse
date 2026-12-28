const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = file => fs.readFileSync(require('node:path').join(__dirname, '../..', file), 'utf8');
const app = read('app.js');

test('recording labels and four form actions', () => {
  const css = read('app.css');
  assert.match(css, /voice-recording::after.*پایان ضبط/);
  assert.doesNotMatch(css + read('app-ai.js') + read('app-guide.js'), /⏹ تمام شد|«تمام شد»|content: 'تمام شد'/);
  for (const name of ['Sale', 'Invoice', 'Expense', 'SupplierPurchase']) {
    assert.match(app + read('app-extra.js') + read('app-suppliers.js'),
      new RegExp('voice-form-field[^]*?</textarea>\\s*<button data-voice-apply [^>]*apply' + name + 'Voice'));
  }
});

for (const result of ['success', 'empty', 'error', 'closed']) {
  test('voice form after stop: ' + result, () => {
    let events, stops = 0;
    const calls = [];
    const apply = { isConnected: true, click() { calls.push(input.value); } };
    const parentElement = { querySelector: () => apply };
    const input = { parentElement, value: 'قبلی', isConnected: true, dispatchEvent() {} };
    const classList = { add() {}, remove() {}, toggle() {} };
    const mic = { parentElement, classList, setAttribute() {} };
    const status = { classList, style: {} };
    const ctx = {
      Event, _voiceSessions: new WeakMap(), _voiceLangCode() {}, _voiceIsAndroid() {},
      _buildVoiceHint() {}, _voiceHideDebugPanel() {}, setInterval() {}, setTimeout() {},
      _createVoiceEngine: () => ({
        isSupported: () => true, start(callbacks) { events = callbacks; }, stop() { stops++; }
      })
    };
    vm.runInNewContext(app.slice(app.indexOf('const _VOICE_ICON_MIC'), app.indexOf('function _voiceDebugVal')) +
      app.slice(app.indexOf('function _startVoiceTimer'), app.indexOf('function _attachVoiceButton')), ctx);
    const toggle = () => ctx._toggleVoiceInput(input, mic, status);
    toggle();
    assert.equal(apply.hidden, true);
    assert.equal(status.textContent, '🔴 در حال ضبط · 00:00');
    toggle();
    toggle();
    assert.equal(stops, 1);
    assert.equal(calls.length, 0);
    if (result === 'error') events.onError('no-speech');
    if (result === 'closed') input.isConnected = false;
    events.onFinal(result === 'empty' ? ' ' : 'دو کالا');
    events.onEnd();
    events.onEnd();
    assert.equal(apply.hidden, false);
    assert.deepEqual(calls, result === 'success' ? ['قبلی دو کالا'] : []);
    if (result === 'error' || result === 'empty') assert.ok(status.textContent);
  });
}
