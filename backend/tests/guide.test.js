// راهنمای نرم‌افزار (app-guide.js): باید با خود برنامه یکی بماند.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '../..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const { TP_GUIDE, TP_GUIDE_GROUPS } = require('../../app-guide.js');
const app = read('app.js');
const html = read('app.html');
const SOURCE = ['app.html', 'app.js', 'app-todos.js', 'app-extra.js', 'app-finance.js', 'app-sessions.js', 'app-suppliers.js', 'app-partylinks.js', 'app-partners.js', 'app-banksms.js', 'app-ai.js']
  .map(read).join('\n')
  // دکمه‌های خود صفحه راهنما؛ نه متن مطالب، وگرنه هر نامی قبول می‌شد.
  + read('app-guide.js').split('// ── جستجو و دسترسی ──')[1];
const squeeze = text => String(text).replace(/<[^>]+>/g, '').replace(/[\s\u200c]+/g, '');
const source = squeeze(SOURCE);
// نام مشتری و جلسه در کد با ${} ساخته می‌شود؛ تکه‌های دو طرفش باید در کد باشند.
const inApp = label => label.split(/\{[^}]+\}/).map(squeeze).filter(Boolean).every(part => source.includes(part));

test('each topic is complete and unique', () => {
  const groups = new Set(TP_GUIDE_GROUPS.map(group => group.id));
  assert.equal(new Set(TP_GUIDE.map(topic => topic.id)).size, TP_GUIDE.length);
  for (const topic of TP_GUIDE) {
    assert.match(topic.id, /^[a-z-]+$/);
    assert.ok(groups.has(topic.group), topic.id);
    assert.ok(topic.icon && topic.title && topic.desc && topic.keys && topic.steps?.length, topic.id);
  }
});

test('every menu page, settings tab and finance tool has a guide', () => {
  const shown = new Set(TP_GUIDE.flatMap(topic => [topic.page, topic.go?.page, topic.perm]).filter(Boolean));
  const pages = [...html.matchAll(/data-page="([^"]+)"/g)].map(match => match[1]).filter(page => page !== 'tutorial');
  assert.deepEqual([...new Set(pages)].filter(page => !shown.has(page)), [], 'صفحه بدون راهنما');
  const tabs = vm.runInNewContext(app.match(/const SETTINGS_TAB_IDS = (\[[^\]]+\])/)[1]);
  const guideTabs = new Set(TP_GUIDE.filter(topic => topic.go?.page === 'settings').map(topic => topic.go.tab));
  // دسترسی هم‌تیمی‌ها در راهنمای «پرسنل و همکاران» است.
  assert.deepEqual([...tabs].filter(tab => tab !== 'team' && !guideTabs.has(tab)), []);
  const text = squeeze(JSON.stringify(TP_GUIDE));
  const tools = app.match(/function openFinanceTools\(\) \{[\s\S]*?const meta/)[0];
  const labels = [...tools.matchAll(/\['[^']+', ?'([^']+)'/g)].map(match => match[1]);
  assert.ok(labels.length >= 10);
  const elsewhere = { 'حقوق و پرسنل': 'salary', 'ورود داده‌های مالی از اکسل': 'finance-excel' };
  assert.deepEqual(labels.filter(label => !elsewhere[label] && !text.includes(squeeze(label))), [], 'ابزار مالی بدون راهنما');
});

test('button names written in the guide still exist in the app', () => {
  const missing = [];
  for (const topic of TP_GUIDE) {
    const text = [topic.desc, ...topic.steps, ...(topic.tips || [])].join('\n');
    for (const [, label] of text.matchAll(/«([^»]+)»/g)) if (!inApp(label)) missing.push(`${topic.id}: ${label}`);
    const find = topic.go?.find;
    if (find && !/[.#[]/.test(find[0]) && !inApp(find)) missing.push(`${topic.id} → ${find}`);
  }
  assert.deepEqual(missing, []);
});

test('"show me" only opens things: real pages and known read-only openers', () => {
  const allowed = new Set(['_tpSearchOpen', 'openShortcutsModal', 'openAddTodo', 'openStudentsToolsSheet', 'openFinanceTools', '_tpSuppliersTab', 'openStockTab', 'setStaffHubTab', '_setTodoTab', '_tpWalletNav']);
  const pages = vm.runInNewContext(app.match(/const _SAFE_RESTORE_PAGES = (\[[\s\S]*?\]);/)[1]);
  for (const { id, go } of TP_GUIDE) {
    if (!go) continue;
    if (go.page) assert.ok(pages.includes(go.page), id);
    if (go.run) assert.ok(allowed.has(go.run[0]) && SOURCE.includes(go.run[0]), id);
    assert.ok(go.find, id);
  }
});

function runtime(session, modules = {}) {
  const context = vm.createContext({
    META: { sessionSingular: 'مراجعه', sessionPlural: 'مراجعه‌ها' }, escapeHtml: value => String(value),
    _entityWordPlain: plural => (plural ? 'بیماران' : 'بیمار'),
    _isTeamGuest: () => !!session, _teamPerm: key => !session || session.includes(key),
    _teamCan: page => page === 'my-page' ? !!session : !session || ['settings', 'tutorial'].includes(page) || session.includes(page),
    _moduleEnabled: key => modules[key] !== false,
  });
  vm.runInContext(app.match(/^function _tpSearchNormalize\([\s\S]*?\n\}/m)[0] + '\n' + read('app-guide.js'), context);
  return context;
}

test('everyday questions find the right topic first', () => {
  const context = runtime(null);
  const first = query => vm.runInContext(`_tpGuideSearch(${JSON.stringify(query)}).map(t => t.id)`, context)[0];
  const cases = {
    'چطور چک ثبت کنم؟': 'cheques', 'حقوق کارمندم رو چجوری بدم': 'salary', 'اعلان نمیاد': 'notifications',
    'می‌خوام فاکتور چاپ کنم': 'invoice', 'اطلاعاتم از هلو بیارم': 'migration', 'رمزم رو فراموش کردم': 'security',
    'عادت جدید': 'habits', 'انبارگردانی': 'stocktake', 'چطوری هزینه ثبت کنم': 'expenses', 'پشتیبان بگیرم': 'backup',
    'گوگل کلندر': 'google-calendar', 'مرخصی': 'leave-manager', 'سود و زیان': 'profit-loss', 'نصب روی آیفون': 'install',
  };
  for (const [query, id] of Object.entries(cases)) assert.equal(first(query), id, query);
  assert.equal(first('ققققق'), undefined);
  assert.equal(first('چطور'), undefined);
});

test('staff see only topics of sections they can open; own words replace the placeholders', () => {
  const staff = runtime(['todolist']);
  const ids = vm.runInContext('_tpGuideTopics().map(t => t.id)', staff);
  assert.ok(ids.includes('todo-new') && ids.includes('my-page') && ids.includes('security'));
  for (const hidden of ['cheques', 'salary', 'team-access', 'backup', 'staff-tasks', 'sessions-board', 'finance-overview']) assert.ok(!ids.includes(hidden), hidden);
  const owner = runtime(null);
  assert.ok(!vm.runInContext('_tpGuideTopics().map(t => t.id)', owner).includes('my-page'));
  assert.equal(vm.runInContext("_tpGuideText('{مشتری} {مشتریان} {جلسه} {جلسات}')", owner), 'بیمار بیماران مراجعه مراجعه‌ها');
  assert.doesNotMatch(vm.runInContext('TP_GUIDE.map(t => _tpGuideText(JSON.stringify([t.title, t.desc, t.steps, t.tips]))).join()', owner), /\{(مشتری|جلس)/);
});

test('the module is served, cached and loaded like the other lazy files', () => {
  assert.equal(require('../utils/staticServing').isAllowedStaticPath('/app-guide.js'), true);
  assert.match(app, /TP_OFFLINE_CHUNKS = \[[^\]]*'app-guide\.js'/);
  assert.match(app, /TP_FILE_V = \{[^}]*'app-guide\.js'/);
  assert.match(read('sw.js'), /pathname === '\/app-guide\.js'/);
  assert.match(read('scripts/precompress-assets.js'), /'app-guide\.js'/);
  assert.match(read('app-extra.js'), /_tpEnsureChunk\('app-guide\.js'\)/);
});

test('the tutorial video is saved on the server and only the link is given to users', () => {
  const admin = read('backend/routes/admin.js');
  const route = admin.match(/router\.get\('\/tutorial-video', auth, \(req, res\) => \{[\s\S]*?\n\}\);/)[0];
  assert.match(route, /res\.json\(\{ url:/);
  assert.doesNotMatch(route, /bale|card_number|\.\.\./);
  assert.match(admin, /router\.put\('\/settings', auth, adminOnly/);
  assert.match(read('app-guide.js'), /'\/api\/admin\/settings', \{ method: 'PUT'/);
});
