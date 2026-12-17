// وضعیت هدف: هدف تازه نباید «در خطر» دیده شود و قضاوت فقط از پیشرفت و زمان بیاید.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../app-extra.js'), 'utf8');
const body = source.match(/^function _goalPace\([\s\S]*?^}/m)[0];
const NOW = Date.UTC(2026, 11, 17);
function pace(goal, daysLeft, daysGone) {
  const ctx = vm.createContext({
    _isGoalAchieved: g => g.status === 'done' || g.progress >= 100,
    _goalDaysLeft: () => daysLeft,
    _formatDaysLeft: n => n + ' روز',
  });
  vm.runInContext(body, ctx);
  const created_at = daysGone == null ? '' : new Date(NOW - daysGone * 86400000).toISOString();
  return ctx._goalPace({ progress: 0, status: 'active', created_at, ...goal }, NOW).label;
}

test('goal status follows progress against elapsed time', () => {
  assert.equal(pace({}, 90, 0), 'تازه شروع شده');
  assert.equal(pace({}, 90, 8), 'تازه شروع شده');
  assert.equal(pace({ progress: 5 }, 45, 45), 'عقب‌تر از برنامه');
  assert.equal(pace({ progress: 45 }, 45, 45), 'طبق برنامه');
  assert.equal(pace({ progress: 50 }, 0, 0), 'عقب‌تر از برنامه');
  assert.equal(pace({ progress: 50 }, -2, 30), 'مهلت گذشته');
  assert.equal(pace({}, null, 30), 'پایان باز');
  assert.equal(pace({}, 30, null), 'در جریان');
  assert.equal(pace({ status: 'paused' }, -2, 30), 'متوقف');
  assert.equal(pace({ progress: 100 }, -2, 30), 'تکمیل شد');
});
