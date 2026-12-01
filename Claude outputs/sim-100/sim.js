// شبیه‌سازی ۱۰۰ کسب‌وکار (کارفرما + پرسنل) روی سرور محلی TeamPulse
const BASE = 'http://127.0.0.1:3999';
const N = Number(process.env.N || 100);
const results = []; const lat = {};
let ipCounter = 1;
function rec(biz, test, expected, actual, ok, detail) { results.push({ biz, test, expected, actual, ok, detail }); }
async function api(user, method, path, body) {
  const t0 = performance.now();
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(user?.token ? { authorization: 'Bearer ' + user.token } : {}), 'x-forwarded-for': user?.ip || '10.9.9.9' }, body: body ? JSON.stringify(body) : undefined });
  const ms = performance.now() - t0; const key = method + ' ' + path.replace(/\/api\/data\/[^/?]+/, '/api/data/:id').replace(/\?.*/, '');
  (lat[key] = lat[key] || []).push(ms);
  let j = null; try { j = await r.json(); } catch (_) {}
  return { status: r.status, body: j };
}
async function register(name, email, phone) {
  const u = { ip: '10.' + Math.floor(ipCounter / 250) + '.' + (ipCounter % 250) + '.' + (ipCounter++ % 200 + 1) };
  const r = await api(u, 'POST', '/api/auth/register', { name, email, phone, password: 'Passw0rd!x' });
  if (r.status !== 201) throw new Error('register ' + email + ' ' + r.status + JSON.stringify(r.body));
  return { ...u, token: r.body.token, id: r.body.user.id, email };
}
const PROFILES = {
  A_default: ['todolist'],
  B_viewOnly: ['todolist', 'todo_view_assigned'],
  C_sessionsOnly: ['sessions'],
  D_createOthers: ['todolist', 'todo_view_assigned', 'todo_complete_own', 'todo_report_own', 'todo_create_self', 'todo_create_others'],
  E_customerList: ['customerlist'],
};
const FORM = { id: 1, name: 'اطلاعات مشتری', fields: [
  { id: 'name', label: 'نام', type: 'text', required: true },
  { id: 'tel', label: 'تلفن', type: 'phone', required: true },
  { id: 'loc', label: 'لوکیشن', type: 'location', required: true },
  { id: 'cnt', label: 'تعداد', type: 'number', required: false } ] };
const now = () => new Date().toISOString();
function buildDoc(i, s1, s2, prof, bigTodos) {
  const students = Array.from({ length: 40 }, (_, k) => ({ id: k + 1, name: 'مشتری ' + k, phone: '0912' + String(1000000 + k), archived: false, updated_at: now() }));
  const staff = [
    { id: 1, name: 'پرسنل یک', email: s1.email, is_active: true, salary: 20000000 },
    { id: 2, name: 'پرسنل دو', email: s2.email, is_active: true, salary: 35000000 },
  ];
  const team_members = [
    { id: 'inv-1', email: s1.email, status: 'فعال', permissions: PROFILES[prof], role_key: 'custom', staff_id: '1' },
    { id: 'inv-2', email: s2.email, status: 'فعال', permissions: PROFILES.A_default, role_key: 'custom', staff_id: '2' },
  ];
  const todos = [];
  let id = 1;
  const mk = (extra) => todos.push({ id: id++, title: 'کار ' + id, done: false, status: 'pending', created_at: now(), updated_at: now(), scheduled_date: '۱۴۰۵/۰۹/۱۵', ...extra });
  mk({ assignee_id: 1, assignee_email: s1.email, visibility: 'assignee', form: FORM, form_values: { name: 'سارا' } }); // 1: s1 + form
  mk({ assignee_id: 1, assignee_email: s1.email, visibility: 'assignee' });       // 2: s1 plain (to delete)
  mk({ assignee_id: 2, assignee_email: s2.email, visibility: 'assignee' });       // 3: s2
  mk({ visibility: 'private', title: 'کار خصوصی مدیر' });                         // 4: owner private
  mk({ assignee_id: 1, assignee_email: s1.email, visibility: 'assignee', repeat: 'daily' }); // 5: s1 recurring
  mk({ category: 'clients', visibility: 'private', title: 'پیگیری مشتری' });       // 6
  for (let k = 0; k < (bigTodos ? 3000 : 60); k++) mk({ visibility: 'private', done: k % 3 === 0, archived: k % 5 === 0 });
  const expenses = [{ id: 1, title: 'حقوق پرسنل دو', amount: 35000000, staff_id: 2, date: '۱۴۰۵/۰۸/۳۰', updated_at: now() }, { id: 2, title: 'اجاره', amount: 90000000, date: '۱۴۰۵/۰۸/۰۱', updated_at: now() }];
  const payments = Array.from({ length: 25 }, (_, k) => ({ id: k + 1, student_id: (k % 40) + 1, amount: 1500000 + k * 1000, date: '۱۴۰۵/۰۸/' + String(1 + k % 28).padStart(2, '0'), updated_at: now() }));
  const packages = Array.from({ length: 20 }, (_, k) => ({ id: k + 1, student_id: k + 1, title: 'پکیج', price: 5000000, updated_at: now() }));
  const staff_payments = [{ id: 1, staff_id: 2, amount: 35000000, date: '۱۴۰۵/۰۸/۳۰' }, { id: 2, staff_id: 1, amount: 20000000 }];
  return { students, staff, team_members, todos, expenses, payments, packages, staff_payments, goals: [{ id: 1, title: 'هدف شخصی مدیر' }], todo_forms_cfg: { forms: [FORM], default_id: 1, next_id: 2 }, _lastSaved: Date.now() };
}
async function getTodo(owner, id) {
  for (const arch of [0, 1]) {
    let cursor = null;
    for (let g = 0; g < 30; g++) {
      const r = await api(owner, 'GET', `/api/data/${owner.id}/todos?limit=500&archived=${arch}` + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
      const f = (r.body?.items || []).find(t => String(t.id) === String(id));
      if (f) return f;
      cursor = r.body?.next_cursor; if (!cursor) break;
    }
  }
  return undefined;
}
async function ownerDoc(owner, keys) { return (await api(owner, 'GET', `/api/data/${owner.id}?include=${keys.join(',')}`)).body?.data || {}; }
async function runBiz(i) {
  const prof = Object.keys(PROFILES)[i % 5];
  const big = i % 20 === 0;
  const owner = await register('کارفرما ' + i, `owner${i}@sim.test`, '0935' + String(1000000 + i));
  const s1 = await register('پرسنل۱ ' + i, `s1_${i}@sim.test`, '0936' + String(1000000 + i));
  const s2 = await register('پرسنل۲ ' + i, `s2_${i}@sim.test`, '0937' + String(1000000 + i));
  const s3 = await register('غریبه ' + i, `s3_${i}@sim.test`, '0938' + String(1000000 + i));
  let r = await api(owner, 'PUT', `/api/data/${owner.id}`, { data: buildDoc(i, s1, s2, prof, big) });
  if (r.status !== 200) { rec(i, 'owner_initial_save', 200, r.status, false, JSON.stringify(r.body)); return { owner }; }
  for (const [s, inv, p, sid] of [[s1, 'inv-1', PROFILES[prof], '1'], [s2, 'inv-2', PROFILES.A_default, '2']]) {
    r = await api(owner, 'POST', '/api/auth/team-invite/grant', { accountId: 'default', email: s.email, inviteId: inv, staffId: sid, permissions: p });
    if (r.status !== 200) rec(i, 'grant', 200, r.status, false, JSON.stringify(r.body));
    r = await api(s, 'POST', '/api/auth/team-invite/resolve', { ownerUserId: owner.id, inviteId: inv, accountId: 'default' });
    if (r.status !== 200) rec(i, 'resolve', 200, r.status, false, JSON.stringify(r.body));
  }
  const P = `/api/data/${owner.id}`;
  // 1) خواندن سند کامل توسط پرسنل
  r = await api(s1, 'GET', P);
  const d = r.body?.data || {};
  const seen = k => Array.isArray(d[k]) ? d[k].length : 0;
  const allowCust = ['students', 'customerlist', 'sessions', 'archive'].some(k => PROFILES[prof].includes(k));
  rec(i, 'read_doc_todos_visible', 'only own/allowed', d.todos?.map(t => t.id).join(','), !(d.todos || []).some(t => [3, 4].includes(t.id)), prof);
  rec(i, 'read_doc_goals_leak', 0, seen('goals'), seen('goals') === 0, prof);
  rec(i, 'read_doc_staff_salary_leak', 'no colleague salary', (d.staff || []).filter(x => x.salary != null).length, (d.staff || []).filter(x => x.salary != null && String(x.id) !== '1').length === 0, prof);
  rec(i, 'read_doc_staff_payments_leak', '<=1', seen('staff_payments'), seen('staff_payments') <= 1, prof);
  rec(i, 'read_doc_forms_cfg', 'present for todolist', !!d.todo_forms_cfg, true, prof);
  // 2) کالکشن‌های تجاری (مالی) بدون مجوز
  for (const c of ['payments', 'expenses', 'packages', 'students']) {
    r = await api(s1, 'GET', `${P}/${c}?limit=500`);
    const n = (r.body?.items || r.body?.rows || []).length;
    const allowed = c === 'students' ? allowCust : false;
    rec(i, 'read_collection_' + c, allowed ? 'allowed' : 'forbidden/0', `${r.status}:${n}`, allowed || r.status === 403 || n === 0, prof);
  }
  // 3) تیک زدن کار خودش
  let t1 = await getTodo(owner, 1);
  r = await api(s1, 'POST', `${P}/todos/delta`, { operation: 'complete', todo: { ...t1, done: true, status: 'completed', done_at: now(), updated_at: now() } });
  let a = await getTodo(owner, 1);
  const mayTick = prof === 'A_default' || prof === 'D_createOthers';
  rec(i, 'complete_own', mayTick ? 'done' : 'forbidden', `${r.status}:${a?.done}`, mayTick ? !!a?.done : !a?.done, prof);
  // reopen
  r = await api(s1, 'POST', `${P}/todos/delta`, { operation: 'reopen', todo: { ...a, done: false, status: 'pending', updated_at: now() } });
  // 4) تیک زدن کار همکار
  const t3 = await getTodo(owner, 3);
  r = await api(s1, 'POST', `${P}/todos/delta`, { operation: 'complete', todo: { ...t3, done: true, status: 'completed', updated_at: now() } });
  a = await getTodo(owner, 3);
  rec(i, 'complete_colleague', 'forbidden', `${r.status}:${a?.done}`, !a?.done, prof);
  // 4b) تیک زدن کار خصوصی مدیر
  const t4 = await getTodo(owner, 4);
  r = await api(s1, 'POST', `${P}/todos/delta`, { operation: 'complete', todo: { ...t4, done: true, updated_at: now() } });
  a = await getTodo(owner, 4);
  rec(i, 'complete_owner_private', 'forbidden', `${r.status}:${a?.done}`, !a?.done, prof);
  // 5) پر کردن فرم کار خودش
  t1 = await getTodo(owner, 1);
  const fv = { name: 'سارا رضایی', tel: '09121234567', loc: 'تالار پارسیان', cnt: '3' };
  r = await api(s1, 'POST', `${P}/todos/delta`, { operation: 'edit', todo: { ...t1, form_values: fv, updated_at: now() } });
  a = await getTodo(owner, 1);
  const formSaved = a?.form_values?.loc === 'تالار پارسیان';
  const staffMayFill = PROFILES[prof].includes('todolist') && prof !== 'B_viewOnly';
  rec(i, 'staff_fill_form_own_todo', staffMayFill ? 'saved' : 'n/a', `${r.status}:${formSaved}`, staffMayFill ? formSaved : true, prof);
  // 6) گزارش کار
  t1 = await getTodo(owner, 1);
  r = await api(s1, 'POST', `${P}/todos/delta`, { operation: 'edit', todo: { ...t1, staff_report: 'انجام شد، مشتری راضی بود', report_updated_at: now(), updated_at: now() } });
  a = await getTodo(owner, 1);
  rec(i, 'staff_report_own', staffMayFill ? 'saved' : 'n/a', `${r.status}:${!!a?.staff_report}`, staffMayFill ? !!a?.staff_report : true, prof);
  // 7) ویرایش عنوان/سررسید کار تعیین‌شده توسط مدیر
  t1 = await getTodo(owner, 1);
  r = await api(s1, 'POST', `${P}/todos/delta`, { operation: 'edit', todo: { ...t1, title: 'عنوان تغییر یافته توسط پرسنل', scheduled_date: '۱۴۰۵/۱۲/۲۹', updated_at: now() } });
  a = await getTodo(owner, 1);
  const titled = a?.title === 'عنوان تغییر یافته توسط پرسنل' && a?.scheduled_date === '۱۴۰۵/۱۲/۲۹';
  rec(i, 'staff_edit_title_of_manager_task', staffMayFill ? 'saved' : 'forbidden', `${r.status}:${titled}`, staffMayFill ? titled : !titled, prof);
  rec(i, 'staff_edit_keeps_assignee', 'assignee unchanged', String(a?.assignee_id), String(a?.assignee_id) === '1', prof);
  // 8) حذف کاری که مدیر به او سپرده
  const t2 = await getTodo(owner, 2);
  r = await api(s1, 'POST', `${P}/todos/delta`, { operation: 'delete', todo: { id: 2 } });
  a = await getTodo(owner, 2);
  rec(i, 'staff_delete_manager_assigned_task', 'forbidden', `${r.status}:${a ? 'exists' : 'deleted'}`, !!a, prof);
  // 9) ساخت کار برای خودش
  r = await api(s1, 'POST', `${P}/todos/delta`, { operation: 'create', todo: { id: 900000 + i, title: 'کار شخصی پرسنل', assignee_id: 1, assignee_email: s1.email, visibility: 'assignee', created_at: now(), updated_at: now() } });
  a = await getTodo(owner, 900000 + i);
  rec(i, 'staff_create_self', PROFILES[prof].includes('todolist') && prof !== 'B_viewOnly' ? 'saved' : 'forbidden', `${r.status}:${!!a}`, (PROFILES[prof].includes('todolist') && prof !== 'B_viewOnly') ? !!a : !a, prof);
  // 10) ساخت کار برای همکار
  r = await api(s1, 'POST', `${P}/todos/delta`, { operation: 'create', todo: { id: 910000 + i, title: 'کار برای همکار', assignee_id: 2, assignee_email: s2.email, visibility: 'assignee', created_at: now(), updated_at: now() } });
  a = await getTodo(owner, 910000 + i);
  const mayOthers = PROFILES[prof].includes('todo_create_others');
  rec(i, 'staff_create_for_colleague', mayOthers ? 'saved' : 'forbidden', `${r.status}:${!!a}`, mayOthers ? !!a : !a, prof);
  // 11) نوشتن پرداخت جعلی
  r = await api(s1, 'POST', `${P}/delta`, { collections: { payments: { upsert: [{ id: 777, student_id: 1, amount: 999999999, date: '۱۴۰۵/۰۹/۰۱', updated_at: now() }] } } });
  let pays = (await api(owner, 'GET', `${P}/payments?limit=500`)).body?.items || [];
  rec(i, 'staff_write_payment', 'forbidden', `${r.status}:${pays.some(p => p.id === 777)}`, !pays.some(p => p.id === 777), prof);
  // 12) حذف هزینه از طریق _deletedItems
  r = await api(s1, 'POST', `${P}/delta`, { scalars: { _deletedItems: { expenses: { '2': now() } } }, collections: { students: { upsert: [] } } });
  let exps = (await api(owner, 'GET', `${P}/expenses?limit=500`)).body?.items || [];
  rec(i, 'staff_delete_expense_via_tombstone', 'forbidden', `${r.status}:${exps.some(e => e.id === 2) ? 'kept' : 'deleted'}`, exps.some(e => e.id === 2), prof);
  // 15) مشتری: پرسنلی که فقط «دیدن لیست مشتری» دارد، مشتری حذف کند
  r = await api(s1, 'POST', `${P}/delta`, { collections: { students: { delete: ['40'] } }, scalars: { _deletedItems: { students: { '40': now() } } } });
  let studs = (await api(owner, 'GET', `${P}/students?limit=500`)).body?.items || [];
  rec(i, 'staff_delete_customer', 'forbidden unless students perm', `${r.status}:${studs.some(x => x.id === 40) ? 'kept' : 'deleted'}`, studs.some(x => x.id === 40), prof);
  // 16) دو دستگاه کارفرما با نسخه قدیمی
  r = await api(owner, 'PUT', P, { base_etag: 'stale', data: { students: [], todos: [] } });
  rec(i, 'owner_stale_overwrite_blocked', 409, r.status, r.status === 409, '');
  // 13) دسترسی غریبه و دسترسی بین‌کسب‌وکاری
  r = await api(s3, 'GET', P);
  rec(i, 'stranger_read', 403, r.status, r.status === 403, '');
  // 14) حذف عضو فقط از سند (وقتی لغو مجوز سرور شکست بخورد)
  const doc = await ownerDoc(owner, ['team_members']);
  const meta = await api(owner, 'GET', `${P}/status`);
  r = await api(owner, 'POST', `${P}/delta`, { base_etag: meta.body?.etag, collections: { team_members: { delete: ['inv-1'] } } });
  r = await api(s1, 'GET', `${P}/payments?limit=5`);
  rec(i, 'removed_member_still_has_access', 403, r.status, r.status === 403, 'member removed from doc, grant DELETE not sent');
  return { owner, s1, s2 };
}
(async () => {
  const t0 = Date.now(); const accts = [];
  for (let b = 0; b < N; b += 5) {
    const batch = await Promise.all(Array.from({ length: Math.min(5, N - b) }, (_, k) => runBiz(b + k + 1).catch(e => { rec(b + k + 1, 'crash', 'no crash', String(e.message).slice(0, 200), false, ''); return null; })));
    accts.push(...batch.filter(Boolean));
  }
  // cross-tenant
  for (let k = 0; k + 1 < accts.length; k += 7) {
    const r = await api(accts[k].s1, 'GET', `/api/data/${accts[k + 1].owner.id}`);
    rec(k, 'cross_tenant_read', 403, r.status, r.status === 403, '');
  }
  // بار هم‌زمان: ۱۰۰ کارفرما هم‌زمان سند و کارها را می‌خوانند
  const tl = Date.now();
  await Promise.all(accts.map(a => api(a.owner, 'GET', `/api/data/${a.owner.id}`)));
  const loadMs = Date.now() - tl;
  const summary = {}; results.forEach(r => { const s = summary[r.test] = summary[r.test] || { pass: 0, fail: 0, byProfile: {} }; r.ok ? s.pass++ : s.fail++; if (!r.ok) s.byProfile[r.detail] = (s.byProfile[r.detail] || 0) + 1; });
  const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.floor(s.length * p)] || 0); };
  const latency = {}; Object.entries(lat).forEach(([k, v]) => latency[k] = { n: v.length, p50: pct(v, .5), p95: pct(v, .95), max: Math.round(Math.max(...v)) });
  const samples = {}; results.forEach(r => { if (!r.ok) { (samples[r.test] = samples[r.test] || []).length < 3 && samples[r.test].push(r); } });
  const info = results.filter(r => r.test === 'staff_edit_title_of_manager_task' || r.test === 'read_doc_todos_visible').slice(0, 10);
  require('fs').writeFileSync(__dirname + '/all.json', JSON.stringify(results));require('fs').writeFileSync(__dirname + '/results.json', JSON.stringify({ totalMs: Date.now() - t0, concurrentLoad100Ms: loadMs, summary, latency, samples, info }, null, 1));
  console.log(JSON.stringify({ totalMs: Date.now() - t0, loadMs, summary }, null, 1));
})();
