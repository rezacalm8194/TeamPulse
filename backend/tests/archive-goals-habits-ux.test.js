'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', '..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const extraSource = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8').replace(/\r\n/g, '\n');
const cssSource = fs.readFileSync(path.join(root, 'app.css'), 'utf8').replace(/\r\n/g, '\n');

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

test('archive quick chips compute due, uncontacted and stale counts and filter rows accurately', () => {
  const rows = [
    { id: 1, name: 'علی', relationship_status: 'نیازمند پیگیری', next_activity_date: '1405/09/20', archived: true },
    { id: 2, name: 'سارا', relationship_status: '', next_activity_date: '', archived: true },
    { id: 3, name: 'رضا', relationship_status: 'تماس نگرفته', next_activity_date: '1405/10/01', archived: true },
    { id: 4, name: 'مینا', relationship_status: 'جلسه', next_activity_date: '', archived: true, stale: true },
  ];
  const sb = {
    archiveStudents: rows,
    archiveColumns: ['نام'],
    archiveSearchQuery: '',
    archiveCategoryFilter: '',
    archiveStaleFilter: '',
    archiveQuickFilter: '',
    archiveHeaderKey: s => String(s || '').trim().toLowerCase(),
    archiveColumnValue: s => s.name || '',
    archiveViewMode: () => 'table',
    followupBucket: d => d === '1405/09/20' ? 'today' : d === '1405/10/01' ? 'future' : '',
    isArchiveStale: s => !!s.stale,
    fa: n => String(n),
    applyArchiveFilters: () => {},
  };
  vm.createContext(sb);
  vm.runInContext([
    extractFn(appSource, '_archiveIsDue'),
    extractFn(appSource, '_archiveIsUncontacted'),
    extractFn(appSource, '_archiveQuickChipsHtml'),
    extractFn(appSource, 'setArchiveQuickFilter'),
    extractFn(appSource, 'filteredArchiveRows'),
  ].join('\n'), sb);

  const html = sb._archiveQuickChipsHtml();
  assert.match(html, /🔔 پیگیری امروز\/عقب‌افتاده <span class="archive-chip-cnt">1<\/span>/);
  assert.match(html, /📞 تماس نگرفته <span class="archive-chip-cnt">2<\/span>/);
  assert.match(html, /⏳ راکد <span class="archive-chip-cnt">1<\/span>/);
  assert.match(html, /setArchiveViewMode\('pipeline'\)/);

  sb.setArchiveQuickFilter('due');
  assert.deepEqual(sb.filteredArchiveRows().map(r => r.id), [1]);

  sb.setArchiveQuickFilter('uncontacted');
  assert.deepEqual(sb.filteredArchiveRows().map(r => r.id), [2, 3]);

  sb.setArchiveQuickFilter('stale');
  assert.equal(sb.archiveStaleFilter, 'stale');
  assert.deepEqual(sb.filteredArchiveRows().map(r => r.id), [4]);

  sb.setArchiveQuickFilter('');
  assert.equal(sb.archiveStaleFilter, '');
  assert.equal(sb.filteredArchiveRows().length, 4);
});

test('setArchiveActivityDueDays writes shifted Jalali date and archive follow-up & pipeline expose quick chips and tel links', () => {
  let written = null;
  const sb = {
    _todayJalaliStr: () => '1405/09/28',
    _invoiceDueFromDate: (base, days) => `${base}+${days}`,
    writeCalendarDateField: (id, val) => { written = [id, val]; },
  };
  vm.createContext(sb);
  vm.runInContext(extractFn(appSource, 'setArchiveActivityDueDays'), sb);
  sb.setArchiveActivityDueDays(7);
  assert.deepEqual(written, ['ar-activity-date', '1405/09/28+7']);

  assert.match(appSource, /archive-followup-chips[\s\S]*پاسخ نداد/);
  assert.match(appSource, /setArchiveActivityDueDays\(1\)/);
  assert.match(appSource, /class="archive-tel-link" href="tel:/);
});

test('goals status filter, one-click quickGoalStepToday, and persisted view toggles work cleanly', () => {
  let saved = 0;
  let rendered = 0;
  let lastToast = '';
  let stopped = false;
  const storage = {};
  const goal = { id: 10, title: 'هدف اول', status: 'active', progress: 20, step_log: [] };
  const sb = {
    _db: { goals: [goal] },
    currentPage: 'goals',
    _goalsStatusFilter: 'all',
    _goalsViewMode: 'compact',
    _habitsViewMode: 'compact',
    localStorage: { setItem: (k, v) => { storage[k] = v; } },
    document: { getElementById: () => null },
    _isGoalAchieved: g => g.status === 'done' || g.progress >= 100,
    _recordGoalStep: (g) => {
      const dup = g.step_log.length > 0;
      if (!dup) g.step_log.push({ date_jalali: '1405/09/28' });
      return { dup };
    },
    _save: () => { saved++; },
    renderGoals: () => { rendered++; },
    showToast: (msg) => { lastToast = msg; },
  };
  vm.createContext(sb);
  vm.runInContext([
    extractFn(extraSource, 'setGoalsStatusFilter'),
    extractFn(extraSource, 'quickGoalStepToday'),
    extractFn(extraSource, '_toggleGoalsView'),
    extractFn(extraSource, '_toggleHabitsView'),
  ].join('\n'), sb);

  sb.setGoalsStatusFilter('done');
  assert.equal(sb._goalsStatusFilter, 'done');
  assert.equal(rendered, 1);

  sb.setGoalsStatusFilter('invalid');
  assert.equal(sb._goalsStatusFilter, 'active');

  sb.quickGoalStepToday(10, { stopPropagation: () => { stopped = true; } });
  assert.equal(stopped, true);
  assert.equal(saved, 1);
  assert.equal(goal.step_log.length, 1);
  assert.match(lastToast, /گام امروز ثبت شد/);

  sb._toggleGoalsView();
  sb._toggleHabitsView();
  assert.equal(storage.tp_goals_view, 'full');
  assert.equal(storage.tp_habits_view, 'full');
});

test('goal card renders direct habit/todo execution strip, supports weekly repeat linked todos, and auto-records goal step on habit/todo completion', () => {
  const todos = [];
  const goals = [{ id: 5, title: 'بدن سالم', status: 'active', progress: 30, step_log: [] }];
  const habits = [{ id: 12, title: '۲۰ دقیقه پیاده‌روی', icon: '🚶', goal_id: 5, archived: false }];
  const habit_logs = [{ id: '12__1405/09/28', habit_id: 12, date: '1405/09/28', done: true }];
  let nextTodoId = 100;
  let saved = 0;

  const sb = {
    _db: { goals, habits, habit_logs, todos },
    _GOAL_WEEKDAYS: [['sat', 'ش'], ['sun', 'ی'], ['mon', 'د'], ['tue', 'س'], ['wed', 'چ'], ['thu', 'پ'], ['fri', 'ج']],
    _todayJalaliStr: () => '1405/09/28',
    _allocateTodoId: () => nextTodoId++,
    _todosInit: () => {},
    _todoActiveOwnerId: () => 'owner-1',
    _sbUser: { id: 'owner-1', name: 'رضا' },
    _isGoalAchieved: g => g.status === 'done' || g.progress >= 100,
    _goalHasStepToday: g => (g.step_log || []).some(s => s.date_jalali === '1405/09/28'),
    _recordGoalStep: (g) => { g.step_log.push({ date_jalali: '1405/09/28' }); return { dup: false }; },
    _save: () => { saved++; },
    escapeHtml: s => String(s ?? ''),
  };
  vm.createContext(sb);
  vm.runInContext([
    extractFn(extraSource, '_goalPathTitleKey'),
    extractFn(extraSource, '_goalLinkedTasks'),
    extractFn(extraSource, '_goalRepeatLabel'),
    extractFn(extraSource, '_createLinkedGoalTodo'),
    extractFn(extraSource, '_goalCardExecutionHtml'),
    extractFn(extraSource, '_syncGoalProgressFromLinkedWork'),
  ].join('\n'), sb);

  const created = sb._createLinkedGoalTodo(5, 'تمرین قدرتی', 'action', { repeat: 'custom_weekdays', weekdays: 'sat,mon,wed' });
  assert.equal(created.repeat, 'custom_weekdays');
  assert.equal(created.weekdays, 'sat,mon,wed');
  assert.equal(created.goal_id, 5);

  const html = sb._goalCardExecutionHtml(goals[0], true);
  assert.match(html, /_toggleGoalCardHabit\(5,12,event\)/);
  assert.match(html, /goal-exec-chip is-done/);
  assert.match(html, /_toggleGoalCardTodo\(5,100,event\)/);
  assert.match(html, /🔁 ش، د، چ/);
  assert.match(html, /openQuickGoalTodo\(5,event\)/);
  assert.match(html, /openQuickGoalHabit\(5,event\)/);

  // Ticking a linked todo automatically records today's goal step
  created.done = true;
  sb._syncGoalProgressFromLinkedWork(5);
  assert.equal(goals[0].step_log.length, 1);
  assert.equal(saved, 1);

  // Completed goal shows green completion badge instead of overdue warning, and form exposes manual habit add
  assert.match(extraSource, /✓ تکمیل شد/);
  assert.match(extraSource, /function _goalHabitsComposerHtml\(/);
  assert.match(extraSource, /function addGoalFormHabitRow\(/);
  assert.match(cssSource, /\.goals-clean-grid/);
  assert.match(cssSource, /\.goal-exec-strip/);
  assert.match(cssSource, /\.goal-wd-picker/);
});

test('habits use unified clean toolbar, 7-day strip on grid cards, and logical CSS without broken $borderColor2', () => {
  assert.doesNotMatch(extraSource, /'\$borderColor2'/);
  assert.match(extraSource, /class="habits-top-toolbar"/);
  assert.match(extraSource, /class="habits-today-bar/);
  assert.match(extraSource, /class="habits-clean-grid"/);
  assert.match(extraSource, /class="habit-week-strip"/);
  assert.match(extraSource, /class="habit-goal-link"/);
  assert.match(extraSource, /class="goals-filter-bar"/);
  assert.match(cssSource, /\.archive-quick-bar/);
  assert.match(cssSource, /\.habits-top-toolbar/);
  assert.match(cssSource, /\.habits-clean-grid/);
  assert.match(cssSource, /\.habit-week-strip/);
  assert.match(cssSource, /\.goals-filter-bar/);
});
