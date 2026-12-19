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

  sb.setGoalsStatusFilter('active');
  assert.equal(sb._goalsStatusFilter, 'active');
  assert.equal(rendered, 1);

  sb.setGoalsStatusFilter('invalid');
  assert.equal(sb._goalsStatusFilter, 'all');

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

test('habits fix broken $borderColor2 template literal, render daily progress bar, and CSS uses logical rules', () => {
  assert.doesNotMatch(extraSource, /'\$borderColor2'/);
  assert.match(extraSource, /onmouseleave="_tpStyle\(this,'borderColor','\$\{borderColor2\}'\)"/);
  assert.match(extraSource, /class="habits-today-bar/);
  assert.match(extraSource, /class="goals-filter-bar"/);
  assert.match(cssSource, /\.archive-quick-bar/);
  assert.match(cssSource, /\.habits-today-bar/);
  assert.match(cssSource, /\.goals-filter-bar/);
});
