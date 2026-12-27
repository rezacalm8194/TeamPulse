// «✨ مرتب‌سازی» یادداشت: متن بریده نمی‌شود، چیزی بی‌خبر گم نمی‌شود و از سهمیه معمول هوش مصنوعی می‌گذرد.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { MAX_TEXT, noteTidy, parseTidyReply, readTidyRequest, tidyMessages } = require('../utils/aiNoteTidy');

const code = expected => error => error.code === expected;
const TEXT = 'با علی حرف زدم قیمت ۲,۵۰۰,۰۰۰ شد\n1. نمونه بفرستم https://a.ir/x\nشنبه زنگ بزنم';
const parse = (reply, text = TEXT) => parseTidyReply(reply, { text });

test('a long note is refused, never cut', () => {
  assert.throws(() => readTidyRequest(undefined), code('text_required'));
  assert.throws(() => readTidyRequest({ text: 'یک دو' }), code('text_required'));
  assert.throws(() => readTidyRequest({ text: 'کلمه '.repeat(MAX_TEXT) }), code('text_too_long'));
  assert.equal(readTidyRequest({ text: ' یک\r\nدو سه ' }).text, 'یک\nدو سه');
  const client = fs.readFileSync(path.join(__dirname, '../../app-extra.js'), 'utf8');
  assert.equal(Number(client.match(/_INSTR_TIDY_MAX = (\d+)/)[1]), MAX_TEXT);
});

test('a faithful answer passes without a warning, in any digit style', () => {
  const out = parse('```markdown\n# قیمت\n- با علی حرف زدم؛ قیمت 2500000 شد.\n[ ] نمونه بفرستم https://a.ir/x\n[ ] شنبه زنگ بزنم\n```');
  assert.match(out.text, /^# قیمت\n/);
  assert.deepEqual([out.missing, out.new_numbers, out.shorter], [[], false, false]);
});

test('a lost or invented detail is reported', () => {
  const out = parse('- با علی حرف زدم، قیمت ۳,۵۰۰,۰۰۰ شد\n- نمونه بفرستم\n- شنبه زنگ بزنم');
  assert.deepEqual(out.missing, ['2500000', 'https://a.ir/x']);
  assert.equal(out.new_numbers, true);
  assert.equal(parse('1. با علی حرف زدم قیمت ۲,۵۰۰,۰۰۰ شد\n2. نمونه بفرستم https://a.ir/x\n3. شنبه زنگ بزنم').new_numbers, false, 'list numbers are not data');
  const colored = 'متن {{c:#ff0000}}مهم{{/c}} و معمولی';
  assert.deepEqual(parse('متن مهم و معمولی', colored).missing, ['{{c:#ff0000}}', '{{/c}}']);
});

test('an empty or summarized answer is not even offered', () => {
  for (const bad of ['', '```\n```', 'علی زنگ']) assert.throws(() => parse(bad), code('ai_bad_answer'), bad);
});

test('it runs through the shared quota path and treats the note as data', async () => {
  const calls = [];
  const ai = { run: async (user, request) => { calls.push([user, request]); return { text: TEXT }; } };
  assert.equal((await noteTidy(ai, { id: 'u' }, { text: TEXT })).text, TEXT);
  assert.equal(calls[0][1].feature, 'note_tidy');
  assert.equal(calls[0][1].messages[1].content, TEXT);
  assert.match(tidyMessages({ text: TEXT })[0].content, /حذف، خلاصه یا اضافه نکن[\s\S]*انجامش نده/);
  const route = fs.readFileSync(path.join(__dirname, '../routes/ai.js'), 'utf8');
  assert.match(route, /router\.post\('\/note-tidy', auth, handle\(req => noteTidy\(ai, req\.user, req\.body\)\)\)/);
});
