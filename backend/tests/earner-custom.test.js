// معیار دلخواه رتبه‌بندی: وزن‌های خام اسلایدر → درصد با جمع ۱۰۰، و رتبه‌بندی با آن
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extra = fs.readFileSync(path.join(__dirname, '../../app-extra.js'), 'utf8');

function load() {
  const ctx = { fa: x => String(x), fmt: x => String(x), Math, Number, Object, String, JSON, isFinite, window: {} };
  vm.createContext(ctx);
  const start = extra.indexOf('const _EARNER_METRICS = {');
  const end = extra.indexOf('function _earnerSplitFamilies(');
  vm.runInContext(extra.slice(start, end).replace(/^const /gm, 'var '), ctx);
  return ctx;
}

test('raw slider weights become whole percents that add up to 100', () => {
  const c = load();
  assert.deepEqual({ ...c._earnerPercents({ paid: 50, speed: 25, noDebt: 25 }) }, { paid: 50, speed: 25, noDebt: 25 });
  const thirds = c._earnerPercents({ paid: 1, speed: 1, noDebt: 1 });
  assert.equal(Object.values(thirds).reduce((a, b) => a + b, 0), 100);
  assert.deepEqual({ ...c._earnerPercents({ paid: 0, speed: 0 }) }, {});
});

test('custom formula is cleaned: unknown metrics dropped, values clamped, name defaulted', () => {
  const c = load();
  const clean = c._earnerCleanCustom({ name: '', w: { paid: 150, speed: -5, hack: 99 } });
  assert.equal(clean.name, 'معیار من');
  assert.equal(clean.w.paid, 100);
  assert.equal(clean.w.speed, 0);
  assert.equal(clean.w.hack, undefined);
  assert.equal(c._earnerCleanCustom(null), null);
});

test('a custom preset ranks by its own weights', () => {
  const c = load();
  c._EARNER_PRESETS.mine = c._earnerBuildPreset(c._earnerCleanCustom({ name: 'جلسه‌محور', w: { sessions: 100 } }));
  const rows = [
    { id: 'rich', paid: 900, sessions: 2 },
    { id: 'loyal', paid: 100, sessions: 40 },
    { id: 'mid', paid: 300, sessions: 10 },
  ];
  assert.deepEqual(c._rankEarners(rows, 'mine').map(r => r.id), ['loyal', 'mid', 'rich']);
  assert.deepEqual({ ...c._EARNER_PRESETS.mine.w }, { sessions: 100 });
});
