'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  readHabitCoachRequest,
  parseHabitCoachReply,
  habitCoach,
} = require('../utils/aiHabitCoach');

const root = path.resolve(__dirname, '..', '..');
const appAiSource = fs.readFileSync(path.join(root, 'app-ai.js'), 'utf8').replace(/\r\n/g, '\n');
const extraSource = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8').replace(/\r\n/g, '\n');
const routeSource = fs.readFileSync(path.join(root, 'backend', 'routes', 'ai.js'), 'utf8').replace(/\r\n/g, '\n');

function extractFn(source, name) {
  const re = new RegExp(`^(?:async )?function ${name}\\(`, 'm');
  const m = re.exec(source);
  assert.ok(m, `missing ${name}`);
  const start = m.index;
  let p = source.indexOf('(', start);
  let pDepth = 0;
  for (; p < source.length; p++) {
    if (source[p] === '(') pDepth++;
    else if (source[p] === ')') {
      pDepth--;
      if (pDepth === 0) break;
    }
  }
  let i = source.indexOf('{', p);
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed ${name}`);
}

test('readHabitCoachRequest rejects short text and phone numbers and filters valid codes', () => {
  assert.throws(() => readHabitCoachRequest({ summary_text: 'کوتاه' }), err => err.code === 'text_required');
  assert.throws(
    () => readHabitCoachRequest({ summary_text: 'عادت تماس با 09123456789 هر روز ساعت ۸ صبح' }),
    err => err.code === 'pii_not_allowed'
  );
  const req = readHabitCoachRequest({
    summary_text: 'تعداد عادت‌های فعال: 2\n- H1: مطالعه | استمرار 5 روز | ساعت 22:00',
    habit_codes: ['H1', 'bad', 'H2', 'H1'],
    goal_codes: ['G1', 'X9'],
  });
  assert.deepEqual(req.habit_codes, ['H1', 'H2']);
  assert.deepEqual(req.goal_codes, ['G1']);
});

test('parseHabitCoachReply validates actions, drops invalid codes/times, caps at 4, and flags unknown numbers', () => {
  const summary_text = '- H1: مطالعه | استمرار 3 روز | ساعت 22:00 | روزهای ضعیف: پنج‌شنبه و جمعه\n- G1: یادگیری زبان';
  const rawReply = JSON.stringify({
    summary: 'استمرار مطالعه 3 روز است و آخر هفته‌ها ضعیف است.',
    tips: [
      { habit_code: 'H1', title: 'ساعت مطالعه را صبح بگذار', reason: 'چون ساعت 22:00 خسته‌ای، صبح بهتر است.', action_type: 'set_time', suggested_time: '08:30' },
      { habit_code: 'H1', title: 'نسخه کوتاه‌تر بساز', reason: 'برای روزهای پنج‌شنبه و جمعه ۵ دقیقه‌ای کن.', action_type: 'rename_smaller', suggested_title: 'مطالعه ۵ دقیقه‌ای' },
      { habit_code: 'H1', title: 'به هدف زبان وصل کن', reason: 'اتصال به هدف انگیزه را بالا می‌برد.', action_type: 'link_goal', suggested_goal_code: 'G1' },
      { habit_code: 'H99', title: 'پیشنهاد با کد نامعتبر', reason: 'باید اکشنش به none تبدیل شود.', action_type: 'set_time', suggested_time: '99:99' },
      { habit_code: 'H1', title: 'پنجمی باید حذف شود', reason: 'بیش از ۴ مورد است.', action_type: 'none' },
    ],
  });
  const parsed = parseHabitCoachReply(rawReply, { summary_text, habit_codes: ['H1'], goal_codes: ['G1'] });
  assert.equal(parsed.tips.length, 4);
  assert.equal(parsed.tips[0].action_type, 'set_time');
  assert.equal(parsed.tips[0].suggested_time, '08:30');
  assert.equal(parsed.tips[1].action_type, 'rename_smaller');
  assert.equal(parsed.tips[1].suggested_title, 'مطالعه ۵ دقیقه‌ای');
  assert.equal(parsed.tips[2].action_type, 'link_goal');
  assert.equal(parsed.tips[2].suggested_goal_code, 'G1');
  assert.equal(parsed.tips[3].habit_code, '');
  assert.equal(parsed.tips[3].action_type, 'none');
  // 5 was not in summary_text
  assert.equal(parsed.new_numbers, true);
  assert.ok(parsed.unknown_numbers.includes('5'));
});

test('habitCoach calls ai.run with habit_coach feature and json mode', async () => {
  let called = null;
  const mockAi = {
    async run(user, opts) {
      called = { user, opts };
      return {
        text: JSON.stringify({
          summary: 'روند عادت‌ها خوب است.',
          tips: [{ habit_code: 'H1', title: 'زمان صبح را امتحان کن', reason: 'موفقیت 40 درصد بیشتر می‌شود.', action_type: 'set_time', suggested_time: '07:30' }],
        }),
      };
    },
  };
  const result = await habitCoach(mockAi, { id: 'u1' }, {
    summary_text: 'تعداد عادت‌های فعال: 1\n- H1: پیاده‌روی | موفقیت ماهانه 40%',
    habit_codes: ['H1'],
    goal_codes: [],
  });
  assert.equal(called.opts.feature, 'habit_coach');
  assert.equal(called.opts.json, true);
  assert.equal(result.tips[0].suggested_time, '07:30');
});

test('client wiring enforces _aiConsent gate, topbar button visibility, and optional one-click apply', () => {
  assert.match(routeSource, /router\.post\('\/habit-coach'/);
  assert.match(extraSource, /data-ai-text\$\{_aiTextHidden\(\)\} onclick="openHabitAiCoach\(\)"/);
  const submitFn = extractFn(appAiSource, '_submitHabitAiCoach');
  assert.ok(submitFn.indexOf('_aiConsent()') > 0 && submitFn.indexOf('_aiConsent()') < submitFn.indexOf("_apiFetch('/api/ai/habit-coach'"));

  const habit = { id: 7, title: 'مطالعه ۱ ساعته', time: '22:00', goal_id: null };
  const goal = { id: 3, title: 'رشد فردی' };
  let saved = 0;
  let rendered = 0;
  const sb = {
    _db: { habits: [habit] },
    currentPage: 'habits',
    _habitCoachState: {
      codeToHabit: { H1: habit },
      codeToGoal: { G1: goal },
      tips: [
        { habit_code: 'H1', action_type: 'set_time', suggested_time: '08:15' },
        { habit_code: 'H1', action_type: 'rename_smaller', suggested_title: 'مطالعه ۱۰ دقیقه‌ای' },
        { habit_code: 'H1', action_type: 'link_goal', suggested_goal_code: 'G1' },
      ],
    },
    _save: () => { saved++; },
    renderHabits: () => { rendered++; },
    showToast: () => {},
  };
  vm.createContext(sb);
  vm.runInContext(extractFn(appAiSource, '_applyHabitCoachTip'), sb);

  const btn = { disabled: false, textContent: '' };
  sb._applyHabitCoachTip(0, btn);
  assert.equal(habit.time, '08:15');
  assert.equal(btn.disabled, true);

  sb._applyHabitCoachTip(1, {});
  assert.equal(habit.title, 'مطالعه ۱۰ دقیقه‌ای');

  sb._applyHabitCoachTip(2, {});
  assert.equal(habit.goal_id, 3);
  assert.equal(saved, 3);
  assert.equal(rendered, 3);
});
