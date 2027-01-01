'use strict';
// فاز ۴ آفلاین (۱۴۰۵/۱۰/۱۱): سرور محلی مغازه. یک «سایت» واقعی (server.js) و یک سرور مغازه (lan-server.js) کنار هم اجرا می‌شوند.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const { writeWorkspaceDocument, loadWorkspaceDocument } = require('../utils/documentStore');
const { ensureTeamAccessSchema } = require('../utils/teamAccessSchema');

const backend = path.resolve(__dirname, '..'), root = path.resolve(backend, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const PASSWORD = 'owner-pass-1', STAFF_PASSWORD = 'staff-pass-1';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const stamp = (() => { let at = Date.now(); return () => new Date(at += 5).toISOString(); })();

async function world(t, { extra = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-lan-'));
  const cloudFile = path.join(dir, 'cloud.db'), shopDir = path.join(dir, 'shop');
  const cloudPort = 20000 + Math.floor(Math.random() * 20000), shopPort = cloudPort + 1;
  const cloudUrl = `http://127.0.0.1:${cloudPort}`, shopUrl = `http://127.0.0.1:${shopPort}`;
  const children = {};
  const start = async (name, script, url, env) => {
    const log = fs.openSync(path.join(dir, name + '.log'), 'a');
    children[name] = spawn(process.execPath, [script], { cwd: backend, stdio: ['ignore', log, log], env: { ...process.env, NODE_ENV: 'test', ...env } });
    fs.closeSync(log);
    for (let i = 0; i < 150; i++) {
      if (await fetch(url).then(res => res.ok, () => false)) return;
      await wait(100);
    }
    assert.fail(name + ' did not start: ' + fs.readFileSync(path.join(dir, name + '.log'), 'utf8').slice(-1500));
  };
  const stop = async name => {
    const child = children[name];
    if (!child || child.exitCode != null || child.signalCode != null) return;
    const gone = new Promise(resolve => child.once('exit', resolve));
    child.kill('SIGKILL');
    await gone;
  };
  const startCloud = () => start('cloud', 'server.js', cloudUrl + '/api/health', { PORT: String(cloudPort), JWT_SECRET: 'cloud-secret-for-lan-tests-0123456789', DB_PATH: cloudFile,
    DB_SNAPSHOT_DISABLED: '1', STORAGE_ROOT: path.join(dir, 'storage'), LOG_DIR: path.join(dir, 'logs') });
  const startShop = () => start('shop', 'lan-server.js', shopUrl + '/api/shop/status', { TP_SHOP_DATA: shopDir, TP_SHOP_PORT: String(shopPort), TP_SHOP_TEST_CLOUD: cloudUrl });
  t.after(async () => { await stop('shop'); await stop('cloud'); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

  const seedDb = new Database(cloudFile);
  seedDb.exec(fs.readFileSync(path.join(backend, 'database', 'schema.sql'), 'utf8'));
  const add = seedDb.prepare('INSERT INTO accounts (id,name,email,password) VALUES (?,?,?,?)');
  add.run('owner', 'مدیر', 'owner@example.test', bcrypt.hashSync(PASSWORD, 4));
  add.run('staff', 'همکار', 'seller@example.test', bcrypt.hashSync(STAFF_PASSWORD, 4));
  add.run('stranger', 'غریبه', 'stranger@example.test', bcrypt.hashSync('stranger-pass', 4));
  ensureTeamAccessSchema(seedDb);
  seedDb.prepare(`INSERT INTO team_access_grants (owner_account_id,workspace_id,member_email,staff_id,invite_id,permissions,status,updated_at)
    VALUES ('owner','default','seller@example.test','1','inv','["payments","dashboard","students"]','active','2026-01-01 00:00:00')`).run();
  writeWorkspaceDocument(seedDb, 'owner', {
    team_members: [{ id: 'inv', email: 'seller@example.test', staff_id: '1', status: 'فعال', permissions: ['payments', 'dashboard', 'students'] }],
    students: [{ id: 1, name: 'سارا', lname: 'رضایی', phone: '1' }, { id: 2, name: 'علی', lname: 'کریمی', phone: '2' }],
    package_types: [{ id: 6, label: 'چای', unit: 'count', base_price: 100, track_stock: true, stock_qty: 10 }],
    stock_moves: [{ id: 'open-6', type_id: 6, delta: 10, qty_after: 10, reason: 'opening', at: '2026-12-01T00:00:00.000Z' }],
    financial_accounts: [{ id: 3, name: 'صندوق', currency: 'تومان' }], packages: [], payments: [], invoices: [], expenses: [],
    todos: [{ id: 11, title: 'سفارش چای', date: '2027-01-02' }], meta: { modules: { invoices: true }, shop_name: 'نمونه' }, ...extra,
  }, { replaceAll: true });
  seedDb.close();
  await startCloud();
  await startShop();

  const http_ = async (base, method, route, body, token) => {
    const res = await fetch(base + route, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const shop = (method, route, body, token) => http_(shopUrl, method, route, body, token);
  const cloud = (method, route, body, token) => http_(cloudUrl, method, route, body, token);
  const login = async (call, email = 'owner@example.test', password = PASSWORD) => call('POST', '/api/auth/login', { email, password });
  const doc = file => { const own = new Database(file, { readonly: true }); try { return loadWorkspaceDocument(own, 'owner').data; } finally { own.close(); } };
  const stored = { cloud: () => doc(cloudFile), shop: () => doc(path.join(shopDir, 'shop.db')) };
  const delta = async (call, token, collections, scalars = {}) => {
    const { body } = await call('GET', '/api/data/owner/status', null, token);
    return call('POST', '/api/data/owner/delta', { base_etag: body.etag, client_now: Date.now(), collections, scalars }, token);
  };
  const upsert = (name, ...rows) => ({ [name]: { upsert: rows.map(row => ({ ...row, updated_at: stamp() })), delete: [] } });
  const sync = async () => (await shop('POST', '/api/shop/sync', {})).body;
  const link = async () => {
    const answer = await shop('POST', '/api/shop/link', { cloud: 'test', email: 'owner@example.test', password: PASSWORD });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const state = await sync();
    assert.deepEqual([state.ready, state.phase, state.pending], [true, 'online', 0], JSON.stringify((await shop('GET', '/api/shop/details')).body.error));
    return (await login(shop)).body.token;
  };
  return { dir, cloudFile, shopDir, shopUrl, shopPort, shop, cloud, login, stored, delta, upsert, sync, link, startCloud, startShop, stop };
}
const ids = rows => (rows || []).map(row => String(row.id)).sort();
const find = (rows, id) => rows.find(row => String(row.id) === String(id));

test('linking copies the account, stores no readable password, and keeps strangers out', async t => {
  const w = await world(t);
  assert.equal((await w.login(w.shop)).status, 503); // پیش از اتصال کسی وارد نمی‌شود
  assert.equal((await w.shop('POST', '/api/shop/link', { cloud: 'test', email: 'owner@example.test', password: 'wrong' })).status, 401);
  const token = await w.link();
  const copy = w.stored.shop(), site = w.stored.cloud();
  for (const key of ['students', 'package_types', 'stock_moves', 'financial_accounts', 'todos', 'team_members']) assert.deepEqual(ids(copy[key]), ids(site[key]), key);
  assert.deepEqual([copy.meta.shop_name, copy._workspaceId], ['نمونه', 'default']);
  assert.equal((await w.shop('GET', '/api/data/owner/status', null, token)).status, 200);
  assert.equal((await w.login(w.shop, 'stranger@example.test', 'stranger-pass')).status, 403);
  assert.equal((await w.login(w.shop, 'owner@example.test', 'wrong')).status, 401);
  const files = fs.readdirSync(w.shopDir).filter(name => name.startsWith('shop.db'));
  for (const name of files) assert.equal(fs.readFileSync(path.join(w.shopDir, name)).includes(PASSWORD), false, name);
  // پوشه داده پشت هیچ آدرسی نیست و فایل‌های سرور هم بیرون نمی‌آیند.
  for (const route of ['/backend/lan-server.js', '/start-shop-server.bat', '/AGENTS.md', '/backend/.env']) assert.equal((await fetch(w.shopUrl + route)).status, 404, route);
  for (const [method, route] of [['POST', '/api/auth/register'], ['PUT', '/api/auth/password'], ['POST', '/api/data/owner/versions/1/restore'], ['DELETE', '/api/data/owner/workspaces/x'], ['POST', '/api/sms/send']]) {
    assert.equal((await w.shop(method, route, {}, token)).body.error, 'not_available_on_shop_server', route);
  }
});

test('only this network, its own pages and its own address are served', async t => {
  const w = await world(t);
  const raw = headers => new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port: w.shopPort, path: '/api/shop/status', headers }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject));
  assert.equal(await raw({}), 200);
  assert.equal(await raw({ host: 'evil.example' }), 403);
  assert.equal(await raw({ origin: 'https://evil.example' }), 403);
  const { isPrivateAddress, isLocalHostName, isLoopback } = require('../lan-server');
  for (const ip of ['127.0.0.1', '::1', '::ffff:192.168.1.5', '10.0.0.2', '172.20.1.1', 'fd12::1']) assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '192.169.1.1', '', '2001:db8::1']) assert.equal(isPrivateAddress(ip), false, ip);
  assert.deepEqual([isLocalHostName('192.168.1.9:3010'), isLocalHostName('10.evil.example'), isLocalHostName('localhost:3010'), isLoopback('192.168.1.9')], [true, false, true, false]);
  const page = await (await fetch(w.shopUrl + '/app')).text();
  assert.match(page, /<meta name="tp-shop-server" content="1">\s*<script src="\/shop-client\.js">/);
  assert.doesNotMatch(page, /upgrade-insecure-requests/);
  const script = page.match(/src="\/(app\.js[^"]*)"/)[1];
  assert.equal((await fetch(w.shopUrl + '/' + script)).status, 200);
});

test('changes flow both ways, field by field, and deletes stay deleted', async t => {
  const w = await world(t);
  const token = await w.link(), site = (await w.login(w.cloud)).body.token;
  // مغازه: فروش و دریافت؛ سایت: مشتری تازه
  assert.equal((await w.delta(w.shop, token, { ...w.upsert('packages', { id: 501, student_id: 1, type_id: 6, total_amount: 100 }), ...w.upsert('payments', { id: 601, student_id: 1, amount: 40, account_id: 3 }) })).status, 200);
  assert.equal((await w.delta(w.cloud, site, w.upsert('expenses', { id: 701, amount: 9 }))).status, 200);
  assert.equal((await w.sync()).pending, 0);
  assert.deepEqual([ids(w.stored.cloud().packages), ids(w.stored.cloud().payments), ids(w.stored.shop().expenses)], [['501'], ['601'], ['701']]);
  // یک مشتری هم‌زمان در دو جا: هر دو خانه می‌ماند
  const student = find(w.stored.shop().students, 1);
  await w.delta(w.shop, token, { students: { upsert: [{ ...student, phone: '0912' }], delete: [] } });
  await w.delta(w.cloud, site, { students: { upsert: [{ ...student, address: 'تهران' }], delete: [] } });
  await w.sync();
  for (const side of ['cloud', 'shop']) assert.deepEqual([find(w.stored[side]().students, 1).phone, find(w.stored[side]().students, 1).address], ['0912', 'تهران'], side);
  // حذف از هر دو سمت
  await w.delta(w.shop, token, { payments: { upsert: [], delete: [601] } }, { _deletedItems: { payments: { 601: stamp() } } });
  await w.delta(w.cloud, site, { expenses: { upsert: [], delete: [701] } }, { _deletedItems: { expenses: { 701: stamp() } } });
  await w.sync(); await w.sync();
  for (const side of ['cloud', 'shop']) assert.deepEqual([ids(w.stored[side]().payments), ids(w.stored[side]().expenses), ids(w.stored[side]().packages)], [[], [], ['501']], side);
  // تنظیمات
  await w.delta(w.shop, token, {}, { meta: { shop_name: 'تازه' }, _metaKeys: ['shop_name'] });
  await w.sync();
  assert.deepEqual([w.stored.cloud().meta.shop_name, w.stored.cloud().meta.modules], ['تازه', { invoices: true }]);
});

test('the shop keeps working while the site is unreachable and catches up afterwards', async t => {
  const w = await world(t);
  const token = await w.link();
  assert.equal((await w.login(w.shop, 'seller@example.test', STAFF_PASSWORD)).status, 200);
  await w.stop('cloud');
  const offline = await w.login(w.shop, 'seller@example.test', STAFF_PASSWORD);
  assert.equal(offline.status, 200);
  assert.deepEqual((await w.shop('GET', '/api/auth/team-memberships', null, offline.body.token)).body.memberships.map(row => [row.ownerUserId, row.accountId]), [['owner', 'default']]); // ورود با رمزی که قبلاً همین‌جا پذیرفته شده
  assert.equal((await w.login(w.shop, 'seller@example.test', 'wrong')).status, 401);
  const staff = offline.body.token;
  // دو دستگاه هم‌زمان: هر کدام ثبت دیگری را می‌بیند
  assert.equal((await w.delta(w.shop, staff, { ...w.upsert('packages', { id: 511, student_id: 2, total_amount: 70 }) })).status, 200);
  assert.equal((await w.delta(w.shop, token, { ...w.upsert('packages', { id: 512, student_id: 1, total_amount: 80 }) })).status, 200);
  assert.deepEqual(ids((await w.shop('GET', '/api/data/owner/packages?changed_since=0', null, staff)).body.items), ['511', '512']);
  // کالای کاردکس‌دار
  await w.delta(w.shop, token, { stock_moves: { upsert: [{ id: 'sale-512', type_id: 6, delta: -2, qty_after: 8, reason: 'sale', at: stamp() }], delete: [] } });
  const todo = await w.shop('POST', '/api/data/owner/todos/delta', { operation: 'upsert', base_etag: (await w.shop('GET', '/api/data/owner/status', null, token)).body.etag, todo: { id: 12, title: 'کار آفلاین', date: '2027-01-03' } }, token);
  assert.equal(todo.status, 200, JSON.stringify(todo.body));
  // شماره رسمی فقط از سایت؛ برنامه با این خطا «فاکتور موقت آفلاین» می‌سازد
  const refused = await w.shop('POST', '/api/data/owner/invoice-actions', { action: 'final', id: 'x' }, token);
  assert.deepEqual([refused.status, refused.body.error], [503, 'network_unavailable']);
  const state = await w.sync();
  assert.equal(state.phase, 'offline');
  assert.ok(state.pending >= 3, String(state.pending));
  // برق هم برود، چیزی گم نمی‌شود
  await w.stop('shop'); await w.startShop(); await w.startCloud();
  assert.deepEqual([(await w.sync()).phase, (await w.sync()).pending], ['online', 0]);
  const cloud = w.stored.cloud();
  assert.deepEqual([ids(cloud.packages), ids(cloud.todos), find(cloud.package_types, 6).stock_qty, find(w.stored.shop().package_types, 6).stock_qty], [['511', '512'], ['11', '12'], 8, 8]);
});

test('an invoice made in the shop gets one official number from the site, with stock and debt once', async t => {
  const w = await world(t);
  const token = await w.link();
  const staff = (await w.login(w.shop, 'seller@example.test', STAFF_PASSWORD)).body.token;
  await w.delta(w.shop, token, w.upsert('students', { id: 30, name: 'مشتری', lname: 'تازه' })); // هنوز در سایت نیست
  const invoice = { id: '3f1c2b7a-1111-4222-8333-444455556666', type: 'sale', status: 'draft', student_id: 30, customer_name: 'مشتری تازه', currency: 'تومان',
    date_jalali: '1405/10/11', due_date_jalali: '1405/10/20', lines: [{ id: 'l1', type_id: 6, quantity: 3, unit_price: 100 }], discount: 0, initial_payment: 0 };
  const first = await w.shop('POST', '/api/data/owner/invoice-actions', { ...invoice, action: 'final' }, staff);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.invoice.status, 'final');
  assert.equal('stock_moves' in first.body, false);
  const again = await w.shop('POST', '/api/data/owner/invoice-actions', { ...invoice, action: 'final' }, token);
  assert.deepEqual([again.status, again.body.invoice.number], [200, first.body.invoice.number]);
  assert.equal((await w.shop('POST', '/api/data/owner/invoice-actions', { action: 'void', id: invoice.id }, staff)).status, 403); // ابطال با مدیر
  assert.equal((await w.sync()).pending, 0);
  for (const side of ['cloud', 'shop']) {
    const data = w.stored[side]();
    assert.deepEqual([data.invoices.length, data.packages.length, data.packages[0].total_amount, find(data.package_types, 6).stock_qty], [1, 1, 300, 7], side);
  }
  // فاکتور موقت آفلاین روی سرور مغازه: اول پیش‌نویس، بعد از وصل شدن با همان شناسه قطعی
  await w.stop('cloud');
  const off = { ...invoice, id: '9d0e1f2a-1111-4222-8333-444455557777', offline_number: 'OFF-14051011-123456', offline_pending_finalize: true };
  assert.equal((await w.delta(w.shop, staff, w.upsert('invoices', off))).status, 200);
  assert.equal((await w.shop('POST', '/api/data/owner/invoice-actions', { ...off, action: 'final' }, staff)).status, 503);
  await w.startCloud();
  const done = await w.shop('POST', '/api/data/owner/invoice-actions', { ...off, action: 'final' }, staff);
  assert.deepEqual([done.status, done.body.invoice?.status, done.body.invoice?.offline_number], [200, 'final', 'OFF-14051011-123456']);
  assert.notEqual(done.body.invoice.number, first.body.invoice.number);
  await w.sync();
  for (const side of ['cloud', 'shop']) {
    const data = w.stored[side]();
    assert.deepEqual([data.invoices.map(row => row.status), data.packages.length, find(data.package_types, 6).stock_qty], [['final', 'final'], 2, 4], side);
  }
});

test('a rewound cloud row wins over an older shop edit and the loss is reported', async t => {
  const w = await world(t);
  const token = await w.link(), site = (await w.login(w.cloud)).body.token;
  await w.delta(w.shop, token, w.upsert('payments', { id: 611, student_id: 1, amount: 10, account_id: 3 }));
  await w.sync();
  await w.stop('cloud');
  await w.delta(w.shop, token, w.upsert('payments', { id: 611, student_id: 1, amount: 20, account_id: 3 }));
  await w.startCloud();
  await wait(50);
  assert.equal((await w.cloud('GET', '/api/data/owner/status', null, site)).status, 200);
  const late = { id: 611, student_id: 1, amount: 30, account_id: 3, updated_at: new Date(Date.now() + 2000).toISOString() };
  await w.delta(w.cloud, site, { payments: { upsert: [late], delete: [] } });
  await w.sync(); await w.sync();
  assert.deepEqual([w.stored.cloud().payments[0].amount, w.stored.shop().payments[0].amount], [30, 30]);
  const { events } = (await w.shop('GET', '/api/shop/details')).body;
  assert.deepEqual([events.length, events[0]?.kind, events[0]?.coll, events[0]?.detail.amount], [1, 'kept_cloud', 'payments', 20]);
});

test('an emptied shop database never empties the site', async t => {
  const many = Array.from({ length: 60 }, (_, i) => ({ id: 1000 + i, amount: i + 1, updated_at: '2026-12-01T00:00:00.000Z' }));
  const w = await world(t, { extra: { expenses: many } });
  await w.link();
  await w.stop('shop');
  const own = new Database(path.join(w.shopDir, 'shop.db'));
  own.prepare("DELETE FROM workspace_business_rows WHERE collection_key='expenses'").run();
  own.close();
  await w.startShop();
  await w.sync(); await w.sync();
  assert.deepEqual([w.stored.cloud().expenses.length, w.stored.shop().expenses.length], [60, 60]); // و خودش از سایت ترمیم می‌شود
});

test('a teammate cannot reach beyond the shop, and changed access follows the site', async t => {
  const w = await world(t);
  const token = await w.link(), site = (await w.login(w.cloud)).body.token;
  const made = await w.cloud('POST', '/api/data/owner/workspaces', { id: 'acc_branch2x', name: 'شعبه محرمانه' }, site);
  const workspace = 'acc_branch2x';
  assert.ok(made.status < 300, JSON.stringify(made.body));
  const staff = (await w.login(w.shop, 'seller@example.test', STAFF_PASSWORD)).body.token;
  const asked = await w.shop('POST', '/api/data/owner/invoice-actions', { action: 'quote', workspace, id: 'aaaaaaaa-1111-4222-8333-444455556666', type: 'sale', student_id: 1, currency: 'تومان',
    date_jalali: '1405/10/11', due_date_jalali: '1405/10/20', lines: [{ type_id: 6, quantity: 1, unit_price: 100 }], discount: 0, initial_payment: 0 }, staff);
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
  await w.sync();
  assert.deepEqual(ids(w.stored.cloud().invoices), ['aaaaaaaa-1111-4222-8333-444455556666']); // در میزکار خود مغازه، نه آن‌که نام برده بود
  const member = w.stored.cloud().team_members[0];
  await w.delta(w.cloud, site, { team_members: { upsert: [{ ...member, permissions: ['dashboard'] }], delete: [] } });
  await w.sync();
  assert.equal((await w.shop('POST', '/api/data/owner/invoice-actions', { action: 'quote', id: 'x' }, staff)).status, 403);
  await w.delta(w.cloud, site, { team_members: { upsert: [{ ...member, status: 'حذف‌شده', updated_at: stamp() }], delete: [] } });
  await w.sync();
  assert.equal((await w.login(w.shop, 'seller@example.test', STAFF_PASSWORD)).status, 403);
  await w.stop('cloud');
  const offline = await w.login(w.shop, 'seller@example.test', STAFF_PASSWORD);
  if (offline.status === 200) assert.equal((await w.shop('GET', '/api/data/owner/status', null, offline.body.token)).status, 403);
  assert.equal((await w.shop('GET', '/api/data/owner/status', null, token)).status, 200);
});

test('what the site refuses comes back, and never blocks the rest', async t => {
  const at = '2026-12-01T00:00:00.000Z';
  const w = await world(t, { extra: { habits: [1, 2, 3, 4].map(id => ({ id, title: 'ع' + id })),
    payments: [{ id: 621, student_id: 1, amount: 5, account_id: 3, date_jalali: '1405/06/10', updated_at: at }, { id: 622, student_id: 1, amount: 6, account_id: 3, date_jalali: '1405/10/10', updated_at: at }] } });
  const token = await w.link();
  await w.stop('cloud');
  for (const id of [1, 2, 3, 4]) assert.equal((await w.delta(w.shop, token, { habits: { upsert: [], delete: [id] } }, { _deletedItems: { habits: { [id]: stamp() } } })).status, 200);
  for (const id of [621, 622]) assert.equal((await w.delta(w.shop, token, { payments: { upsert: [], delete: [id] } }, { _deletedItems: { payments: { [id]: stamp() } } })).status, 200);
  await w.delta(w.shop, token, w.upsert('packages', { id: 531, student_id: 1, total_amount: 10 }));
  const own = new Database(w.cloudFile); // مدیر همین حالا دوره مالی را در سایت قفل کرده است
  own.prepare("INSERT INTO workspace_finance_lock (storage_key,lock_date,updated_at) VALUES ('owner','1405/08/30',1)").run();
  own.close();
  await w.startCloud();
  const state = await w.sync();
  assert.deepEqual([state.phase, state.pending], ['online', 0], JSON.stringify((await w.shop('GET', '/api/shop/details')).body));
  for (const side of ['cloud', 'shop']) assert.deepEqual([ids(w.stored[side]().habits), ids(w.stored[side]().payments), ids(w.stored[side]().packages)], [[], ['621'], ['531']], side);
  const { events } = (await w.shop('GET', '/api/shop/details')).body;
  assert.deepEqual(events.map(row => [row.kind, row.coll, row.id]), [['delete_refused', 'payments', '621']]);
});

test('work dated before the latest cloud work still arrives, and plain lists can be emptied', async t => {
  const w = await world(t, { extra: { expense_categories: ['اجاره', 'حمل'] } });
  const token = await w.link(), site = (await w.login(w.cloud)).body.token;
  const add = async (call, auth, id) => call('POST', '/api/data/owner/todos/delta', { operation: 'upsert', base_etag: (await call('GET', '/api/data/owner/status', null, auth)).body.etag,
    todo_id_high_water: (await call('GET', '/api/data/owner/status', null, auth)).body.todo_id_high_water, todo: { id, title: 'کار ' + id, created_at: stamp(), updated_at: stamp() } }, auth);
  await w.stop('cloud');
  assert.equal((await add(w.shop, token, 1000)).status, 200);
  assert.equal((await w.delta(w.shop, token, {}, { expense_categories: [] })).status, 200);
  await w.startCloud();
  assert.equal((await add(w.cloud, site, 2000)).status, 200);
  await w.sync(); await w.sync();
  for (const side of ['cloud', 'shop']) assert.deepEqual([ids(w.stored[side]().todos), w.stored[side]().expense_categories], [['1000', '11', '2000'], []], side);
});

test('an invoice whose answer was lost keeps the official version', async t => {
  const w = await world(t);
  const token = await w.link(), site = (await w.login(w.cloud)).body.token;
  const invoice = { id: 'bbbbbbbb-1111-4222-8333-444455556666', type: 'sale', student_id: 1, currency: 'تومان', date_jalali: '1405/10/11', due_date_jalali: '1405/10/20',
    lines: [{ type_id: 6, quantity: 2, unit_price: 100 }], discount: 0, initial_payment: 0 };
  // سایت قطعی کرد ولی پاسخ نرسید؛ فروشنده همان را «موقت آفلاین» ذخیره کرد
  assert.equal((await w.cloud('POST', '/api/data/owner/invoice-actions', { ...invoice, action: 'final' }, site)).status, 200);
  await w.stop('cloud');
  await w.delta(w.shop, token, w.upsert('invoices', { ...invoice, status: 'draft', offline_number: 'OFF-14051011-654321', offline_pending_finalize: true }));
  await w.startCloud();
  assert.equal((await w.sync()).pending, 0);
  for (const side of ['cloud', 'shop']) {
    const data = w.stored[side]();
    assert.deepEqual([data.invoices.map(row => [row.status, row.number]), data.packages.length, find(data.package_types, 6).stock_qty], [[['final', 1]], 1, 8], side);
  }
  assert.deepEqual((await w.shop('GET', '/api/shop/details')).body.events, []);
});

test('stock and wallet add up when both sides worked during the outage', async t => {
  const at = '2026-12-01T00:00:00.000Z';
  const w = await world(t, { extra: { students: [{ id: 1, name: 'سارا', lname: 'رضایی', wallet: 100, updated_at: at }], wallet_tx: [{ id: 801, student_id: 1, delta: 100, created_at: at }] } });
  const token = await w.link(), site = (await w.login(w.cloud)).body.token;
  const work = async (call, auth, n, wallet, sold) => {
    assert.equal((await w.delta(call, auth, { ...w.upsert('wallet_tx', { id: 810 + n, student_id: 1, delta: wallet }),
      stock_moves: { upsert: [{ id: 'sale-' + n, type_id: 6, delta: -sold, reason: 'sale', at: stamp() }], delete: [] } })).status, 200);
  };
  await work(w.cloud, site, 1, 50, 1);
  await work(w.shop, token, 2, 25, 2); // شاید پیش از رسیدن تغییر بالا
  const type = find(w.stored.shop().package_types, 6);
  await w.delta(w.shop, token, { package_types: { upsert: [{ ...type, base_price: 130, updated_at: stamp() }], delete: [] } });
  await w.sync(); await w.sync();
  for (const side of ['cloud', 'shop']) {
    const data = w.stored[side](), item = find(data.package_types, 6);
    assert.deepEqual([find(data.students, 1).wallet, item.stock_qty, item.base_price], [175, 7, 130], side);
  }
});

test('the app talks only to the shop server when it is served from one', () => {
  const app = read('app.js');
  assert.match(app, /if \(_tpIsStaging\(\) \|\| _tpIsShopServer\(\)\) return window\.location\.origin;/);
  assert.match(app, /if \(!staging && !_tpIsShopServer\(\) && !isNetwork && url !== publicUrl\)/);
  // همکار روی سرور مغازه حساب شخصی ندارد؛ بدون این، صفحه‌اش خالی می‌ماند.
  const boot = app.slice(app.indexOf('async function _authOnSuccess()'));
  assert.ok(boot.indexOf('await _tpJoinShopTeam();') > 0 && boot.indexOf('await _tpJoinShopTeam();') < boot.indexOf('const teamSessionAtStart'));
  const launcher = read('start-shop-server.bat');
  assert.match(launcher, /node lan-server\.js/);
  const page = read('backend/lan/public/shop.html');
  assert.doesNotMatch(page, /\son\w+=|<script>/); // صفحه راه‌اندازی هم دستور درون‌خطی ندارد
  assert.match(page, /اتصال سریع گوشی‌ها/);
  const shopJs = read('backend/lan/public/shop.js');
  assert.match(shopJs, /\/api\/shop\/qr\?addr=/);
  const lanServer = read('backend/lan-server.js');
  assert.match(lanServer, /app\.get\('\/api\/shop\/qr', thisComputer/);
});
