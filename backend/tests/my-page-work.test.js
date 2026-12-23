// «کار من» در «صفحهٔ من» پرسنل (قدم ۲): چیدمان، کارهای خود فرد، ساعت ماه و نبودن اطلاعات دیگران
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const installShifts = require('../routes/staffShifts');

const read = name => fs.readFileSync(path.resolve(__dirname, '../..', name), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const extra = read('app-extra.js');
const page = extra.slice(extra.indexOf('let _myPage = null;'), extra.indexOf('function openMyPageGuide('));
const shiftCode = app.slice(app.indexOf('const SHIFT_LONG_MINUTES'), app.indexOf('// One line of worked hours in the salary windows'));
const fnOf = (source, name) => source.match(new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n}`))[0];

const RULES = { version: 2, updated_at: 't', items: [{ id: 'a', title: 'قانون یک', text: 'متن' }] };
const NOW = Date.now();
const iso = ms => new Date(ms).toISOString();
const dayOf = v => iso(Date.parse(v)).slice(0, 10).replace(/-/g, '/');
const TODAY = dayOf(iso(NOW));

function load({ acked = true, shifts = { rows: [], more: false, workMode: 'remote' }, feedback = { byStaff: {} }, todos = [], person = { id: '1', name: 'الف' }, sentRequests = [] } = {}) {
  const requests = [];
  const content = { html: '' };
  const reply = body => ({ ok: true, status: 200, json: async () => structuredClone(body) });
  const sb = {
    console, Date, requests, content, currentPage: 'my-page', _db: { todos },
    fa: String, escapeHtml: v => String(v ?? ''),
    _teamCan: () => true, _tpPartLoaded: () => true, _todosInit() {}, updateTopbarActions() {}, showToast() {},
    _tpEnsureChunk: async () => {}, requestAnimationFrame() {},
    _feedbackScope: () => 'account_id=boss&workspace=default',
    setContent: html => { content.html = html; }, document: { querySelector: () => null },
    _jalaliToday: () => TODAY, _jalaliKey: v => v, _todoScheduledDate: t => t.date || '',
    _todoIsDoneToday: t => !!t.done, _todoIsOverdue: t => !t.done && !t.archived && !!t.date && t.date < TODAY,
    _todoIsOwnAssigned: t => t.assignee_id === 1, _todoCanView: () => true, _todoCanComplete: () => true,
    _todoPartnerStageChipHtml: t => `[stage:${t.partner_stage || 'new'}]`,
    _sortByTime: (a, b) => (a.time || '99').localeCompare(b.time || '99'),
    _timeZoneParts: d => ({ hour: d.getUTCHours(), minute: d.getUTCMinutes() }),
    _jalaliFromInstant: v => dayOf(v).split('/').map(Number),
    _formatJalali: (y, m, d) => [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('/'),
    DateService: {
      currentMonth: () => ({ y: +TODAY.slice(0, 4), m: +TODAY.slice(5, 7) }), monthLabel: () => 'ماه', disp: String,
      monthOf: v => ({ y: +v.slice(0, 4), m: +v.slice(5, 7) }),
      inMonth(v, ym) { const a = this.monthOf(v); return a.y === ym.y && a.m === ym.m; },
      fromInstant: v => dayOf(iso(+v)),
    },
    async shiftRequest(action, staff) { requests.push([action, staff]); if (shifts instanceof Error) throw shifts; return structuredClone(shifts); },
    async _apiFetch(url) {
      requests.push([url]);
      if (url.includes('my-profile')) return reply({
        person, rules: RULES, ack: acked ? { version: 2, acknowledged_at: iso(NOW) } : null, needs_ack: !acked,
        roles: [{ label: 'ادیتور', expectations: [] }], expectations: [],
      });
      if (url.includes('ack-rules')) return reply({ ack: { version: 2, acknowledged_at: iso(NOW) }, needs_ack: false });
      if (url.includes('staff/requests')) return reply({ rows: sentRequests });
      return reply(feedback);
    },
  };
  vm.createContext(sb);
  vm.runInContext(`${shiftCode}\n${fnOf(app, '_feedbackReviewHtml')}\n${fnOf(app, '_feedbackStaffHtml')}\n${page}`, sb);
  return sb;
}
const order = (html, ...parts) => {
  const at = parts.map(part => html.indexOf(part));
  assert.ok(at.every(i => i >= 0), `missing: ${parts[at.indexOf(-1)]}`);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
};

test('rules come first until they are accepted, then daily work moves to the top', async () => {
  const sb = load({ acked: false });
  await sb.renderMyPage();
  order(sb.content.html, 'خواندم و قبول دارم', 'نقش و انتظارات من', 'کار من</h2>');
  assert.doesNotMatch(sb.content.html, /<details/);
  await sb.ackMyRules();
  order(sb.content.html, 'کار من</h2>', 'شروع و پایان کار', 'کارهای امروز من', '<details', 'قوانین نسخه 2');
  assert.doesNotMatch(sb.content.html, /خواندم و قبول دارم/);
});

test('only own open tasks of today are listed; overdue ones are only counted', async () => {
  const todos = [
    { id: 1, title: 'دیرتر', time: '12:00', date: TODAY, assignee_id: 1, partner_stage: 'accepted' },
    { id: 2, title: 'زودتر', time: '09:00', date: TODAY, assignee_id: 1 },
    { id: 3, title: 'تمام‌شده', date: TODAY, assignee_id: 1, done: true },
    { id: 4, title: 'عقب‌مانده', date: '2000/01/01', assignee_id: 1 },
    { id: 5, title: 'آینده', date: '2999/01/01', assignee_id: 1 },
    { id: 6, title: 'مال همکار', date: TODAY, assignee_id: 2 },
    { id: 7, title: 'شخصی مدیر', date: TODAY },
    { id: 8, title: 'بایگانی', date: TODAY, assignee_id: 1, archived: true },
  ];
  const sb = load({ todos });
  await sb.renderMyPage();
  const { html } = sb.content;
  order(html, '1 از 3 انجام شد', '1 کار عقب‌افتاده', 'زودتر', '[stage:new]', 'دیرتر', '[stage:accepted]', 'مشاهده همه کارها');
  assert.match(html, /_toggleTodo\(2\)/);
  assert.doesNotMatch(html, /تمام‌شده<|عقب‌مانده|آینده|مال همکار|شخصی مدیر|بایگانی/);
  sb._db.todos = [];
  sb._paintMyPage();
  assert.match(sb.content.html, /برای امروز کاری ثبت نشده ✓/);
});

test('hours of this month include pending ones, never rejected ones', async () => {
  const h = 3600000;
  const start = Date.parse(`${TODAY.replace(/\//g, '-')}T00:00:00Z`);
  const row = (id, decision, from, to) => ({ id, decision, started: iso(start + from * h), finished: to == null ? null : iso(start + to * h) });
  const sb = load({ shifts: { rows: [row(4, 'pending', 9), row(3, 'approved', 4, 6), row(2, 'pending', 2, 3), row(1, 'rejected', 0, 1)], more: false, workMode: 'onsite' } });
  await sb.renderMyPage();
  const { html } = sb.content;
  order(html, 'در حال کار از ساعت 09:00', 'پایان کار</button>', '1 روز', '3 ساعت', '1 ساعت از این مقدار منتظر تأیید');
  assert.deepEqual(sb.requests.filter(r => r.length === 2), [['list', '1']], 'only the own staff id is asked for');
  assert.match(html, /openStaffShifts\('1'\)/);
});

test('project staff have no hours card, and a failed shift request leaves the rest usable', async () => {
  const project = load({ shifts: { rows: [], more: false, workMode: 'project' } });
  await project.renderMyPage();
  assert.doesNotMatch(project.content.html, /شروع و پایان کار/);
  const broken = load({ shifts: new Error('x') });
  await broken.renderMyPage();
  order(broken.content.html, 'بارگیری نشد', 'تلاش دوباره', 'کارهای امروز من', 'قوانین مجموعه');
  const unlinked = load({ person: { id: '', name: '' } });
  await unlinked.renderMyPage();
  assert.equal(unlinked.requests.length, 1, 'no person linked: nothing else is requested');
});

test('customer ratings show only for the person, at most three, and stay hidden without any', async () => {
  const review = (task_title, rating = 5) => ({ task_title, rating, comment: '' });
  const stats = { average: 4.8, count: 6, lowCount: 0, recent: ['یک', 'دو', 'سه', 'چهار'].map(t => review(`کار ${t}`)), recentLow: [] };
  const sb = load({ feedback: { byStaff: { 1: stats, 2: { ...stats, recent: [review('نظر همکار', 1)] } } } });
  await sb.renderMyPage();
  order(sb.content.html, 'رضایت مشتریان از کارهای من', '⭐ 4.8 از ۵ (6 نظر)', 'کار یک', 'کار سه');
  assert.doesNotMatch(sb.content.html, /کار چهار|نظر همکار/);
  const none = load({ feedback: { byStaff: { 2: stats } } });
  await none.renderMyPage();
  assert.doesNotMatch(none.content.html, /رضایت مشتریان/);
});

test('own requests show their state, the answer of the manager, and cancel only while pending', async () => {
  const base = { kind: 'leave_day', date_jalali: '1405/10/05', from_time: '', to_time: '', reason: '', manager_note: '' };
  const sb = load({ sentRequests: [
    { ...base, id: 9, status: 'pending', kind: 'late', to_time: '10:30' }, { ...base, id: 8, status: 'approved', manager_note: 'خوش بگذرد' },
    { ...base, id: 7, status: 'rejected', kind: 'leave_hour', from_time: '09:00', to_time: '11:00' },
    ...[6, 5, 4].map(id => ({ ...base, id, status: 'approved', reason: `دلیل ${id}` })),
  ] });
  await sb.renderMyPage();
  const { html } = sb.content;
  order(html, 'کارهای امروز من', 'مرخصی و هماهنگی با مدیر', 'رسیدن ساعت 10:30', 'در انتظار بررسی', 'cancelMyRequest(9)', '✓ تأیید شد', 'خوش بگذرد', 'از 09:00 تا 11:00', '✕ رد شد', 'دلیل 5', '+ ثبت درخواست');
  assert.equal(html.split('cancelMyRequest(').length, 2);
  assert.doesNotMatch(html, /دلیل 4/, 'at most five');
  assert.ok(sb.requests.some(([url]) => /staff\/requests\?.*mine=1/.test(url)), 'a manager-teammate sees only their own here');
});

test('no salary or money on the page', () => {
  assert.doesNotMatch(page, /salary|حقوق|پاداش|جریمه|staff_payments|staff_adjustments|fmt\(|_cur(Short|Label)|تومان/);
});

test('ticking or accepting a task refreshes this page instead of opening the task list', () => {
  const todos = read('app-todos.js');
  const calls = [];
  const sb = { currentPage: 'my-page', _todosInit: () => calls.push('init'), _paintMyPage: () => calls.push('paint') };
  vm.createContext(sb);
  vm.runInContext(fnOf(todos, 'renderTodoList'), sb);
  sb.renderTodoList({});
  assert.deepEqual(calls, ['init', 'paint']);
  assert.match(app, /else if \(currentPage === 'my-page'\) void renderMyPage\(\);/, 'saving a shift refreshes the page');
});

test('the server refuses a teammate who asks for the shifts of somebody else', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  let handler;
  installShifts({ post: (p, auth, fn) => { handler = fn; } }, {
    db, resolveWorkspace: () => ({ storageKey: 'a' }), canAccessWorkspace: () => true, getTeamGrant: () => ({ staffId: 1 }),
    loadWorkspaceMetaAsync: () => ({ serialized: JSON.stringify({ staff: [{ id: 1, work_mode: 'remote' }, { id: 2, work_mode: 'remote' }] }) }),
  });
  const send = (action, staff) => handler({ params: { accountId: 'boss' }, user: { id: 'worker' }, body: { action, staff } },
    { set() {}, status() { return this; }, sendStatus: code => code, json: data => data }, e => { throw e; });
  db.exec("INSERT INTO staff_shifts(space,staff,member,started) VALUES('a','2','other','2026-12-01T08:00:00Z')");
  assert.equal(await send('list', '2'), 403);
  assert.equal(await send('overview', '1'), 400);
  assert.deepEqual((await send('list', '1')).rows, []);
});

test('my page asks for the task list itself and repaints when it arrives', async () => {
  const file = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../app-extra.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = file.indexOf('async function _loadMyPageTodos(');
  const source = file.slice(start, file.indexOf('\n}', start) + 2);
  const run = async arrives => {
    const log = [];
    let loaded = false;
    const page = {};
    await new Function('_teamCan', '_tpPartLoaded', '_loadTodoPage', '_paintMyPage', '_myPage', 'currentPage', 'setTimeout',
      source + '\nreturn _loadMyPageTodos(_myPage);')(
      () => true, () => loaded, async (archived, options) => { log.push(options.reset); loaded = arrives; },
      () => log.push('paint'), page, 'my-page', resolve => resolve());
    return { log, page };
  };
  assert.deepEqual((await run(true)).log, [true, 'paint']);
  const failed = await run(false);
  assert.equal(failed.page.todosFailed, true);
  assert.equal(failed.log.at(-1), 'paint');
});
