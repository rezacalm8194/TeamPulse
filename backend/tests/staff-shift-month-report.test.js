const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.resolve(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const block = source.slice(source.indexOf('const SHIFT_LONG_MINUTES'), source.indexOf('// One line of worked hours in the salary windows'));

// Month = Gregorian UTC month here: the calendar itself is covered by the calendar tests.
function load(list) {
  const calls = [];
  const sb = {
    fa: String, Date, calls,
    _jalaliFromInstant: v => new Date(v).toISOString().slice(0, 10).split('-').map(Number),
    _formatJalali: (...p) => p.join('/'),
    DateService: {
      monthOf: s => { const [y, m] = s.split('/').map(Number); return { y, m }; },
      inMonth(s, ym) { const a = this.monthOf(s); return a.y === ym.y && a.m === ym.m; },
    },
    async shiftRequest(action, staff, { before }) {
      calls.push(before);
      const rows = list.filter(r => r.id < (before || Infinity)).sort((a, b) => b.id - a.id);
      return { rows: rows.slice(0, 20), more: rows.length > 20 };
    },
  };
  vm.createContext(sb);
  vm.runInContext(block, sb);
  return sb;
}
const row = (id, started, finished, decision = 'approved') => ({ id, started, finished, decision });

test('only approved finished shifts count; the rest is reported separately', async () => {
  const sb = load([
    row(1, '2026-11-30T08:00:00Z', '2026-11-30T16:00:00Z'),
    row(2, '2026-12-01T08:00:00Z', '2026-12-01T12:30:00Z'),
    row(3, '2026-12-01T13:00:00Z', '2026-12-01T15:00:00Z'),
    row(4, '2026-12-02T08:00:00Z', '2026-12-02T09:00:00Z', 'pending'),
    row(5, '2026-12-03T08:00:00Z', null, 'rejected'),
    row(6, '2026-12-04T08:00:00Z', '2026-12-05T08:00:00Z'),
    row(7, '2026-12-06T08:00:00Z', null),
  ]);
  const sum = await sb.loadShiftMonth(7, { y: 2026, m: 12 });
  assert.equal(sum.minutes, 270 + 120 + 1440);
  assert.equal(sum.days, 3);
  assert.deepEqual([sum.pending, sum.pendingMinutes, sum.open, sum.long], [1, 60, 1, 1]);
  assert.equal(sb.shiftMonthNotes(sum).length, 3);
});

test('a shift past midnight at month end stays in the month it started', async () => {
  const sb = load([row(1, '2026-11-30T22:00:00Z', '2026-12-01T02:00:00Z')]);
  assert.equal((await sb.loadShiftMonth(7, { y: 2026, m: 11 })).minutes, 240);
  assert.equal((await sb.loadShiftMonth(7, { y: 2026, m: 12 })).rows.length, 0);
});

test('reads every page of a busy month and stops once the month is covered', async () => {
  const list = [];
  for (let i = 0; i < 150; i++) {
    const start = Date.UTC(2026, 11, 28, 8) - (149 - i) * 12 * 3600000;
    list.push(row(i + 1, new Date(start).toISOString(), new Date(start + 3600000).toISOString()));
  }
  const sb = load(list);
  const expected = list.filter(r => r.started.startsWith('2026-12')).length;
  assert.ok(expected > 40);
  assert.equal((await sb.loadShiftMonth(7, { y: 2026, m: 12 })).minutes, expected * 60);
  assert.ok(sb.calls.length < 8, 'older months are not downloaded');
});

test('duration text', () => {
  const sb = load([]);
  assert.equal(sb.shiftDuration(0), '0 دقیقه');
  assert.equal(sb.shiftDuration(120), '2 ساعت');
  assert.equal(sb.shiftDuration(135), '2 ساعت و 15 دقیقه');
});
