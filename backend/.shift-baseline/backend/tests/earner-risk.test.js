// «در خطر ریزش»: دیس‌لایک جلسات ۴۰ + پرداخت کم ۳۰ + پرداخت دیر ۳۰ (بی‌فعالیتی دیگر معیار نیست)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extra = fs.readFileSync(path.join(__dirname, '../../app-extra.js'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8');

function load() {
  const ctx = { fa: x => String(x), fmt: x => String(x), Math, Number, Object, isFinite };
  vm.createContext(ctx);
  const start = extra.indexOf('const _EARNER_METRICS = {');
  const end = extra.indexOf('function _earnerSplitFamilies(');
  vm.runInContext(extra.slice(start, end).replace(/^const /gm, 'var ') + '\nglobalThis.R = _rankEarners;', ctx);
  return ctx;
}

test('risk ranks dislikes, low and slow payment; inactivity no longer counts', () => {
  const c = load();
  const rows = [
    { id: 'good', paid: 900, delay: 0, dislikes: 0, sessions: 10, sinceLast: 200 }, // long inactive but fine
    { id: 'meh', paid: 300, delay: 10, dislikes: 1, sessions: 6, sinceLast: 1 },
    { id: 'bad', paid: 100, delay: 40, dislikes: 4, sessions: 8, sinceLast: 0 },
    { id: 'nopay', paid: 0, delay: null, dislikes: 0, sessions: 2, sinceLast: 3 },
    { id: 'lead', paid: 0, delay: null, dislikes: 0, sessions: 0, sinceLast: null }, // never a customer
  ];
  const ranked = c.R(rows, 'risk').map(r => r.id);
  assert.deepEqual(ranked, ['bad', 'nopay', 'meh', 'good']);
  const good = c.R(rows, 'risk').find(r => r.id === 'good');
  assert.equal(Math.round(good.rankScore), 0, 'pays most, fastest, no dislikes → no risk');
  const parts = c.R(rows, 'risk')[0].parts.map(p => p.label);
  assert.deepEqual([...parts], ['دیس‌لایک جلسات', 'پرداخت کم', 'پرداخت دیر']);
});

test('sessions carry a 👍/👎 rating end to end', () => {
  assert.match(app, /id="f-ses-rating"/);
  assert.match(app, /rating:_sessionRatingValue\(p\.rating\)/);
  assert.match(app, /rating:p\.rating!==undefined\?_sessionRatingValue\(p\.rating\):\(s\.rating\|\|''\)/);
  assert.match(app, /dislikes:ses\.filter\(x=>x\.rating==='dislike'\)\.length/);
  assert.match(app, /_sessionRatingDetailHtml\(session\)/);
  assert.match(extra, /dislikes: ms\.reduce/);
});
