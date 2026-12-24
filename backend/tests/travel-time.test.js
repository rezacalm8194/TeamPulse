const test = require('node:test');
const assert = require('node:assert/strict');
const { createTravelService, mapUrl, coordsIn } = require('../utils/travelTime');

const NOW = Date.parse('2026-12-25T06:00:00Z');
const MARINA = 'https://www.google.com/maps/@25.0805,55.1403,15z';
const redirect = to => ({ status: 302, ok: false, headers: { get: () => to } });
const route = (sec, m) => ({ status: 200, ok: true, json: async () => ({ routes: [{ duration: `${sec}s`, staticDuration: '2400s', distanceMeters: m }] }) });
function make({ key = '', reply, calls = [], cap = 4500, daily = 80 } = {}) {
  const count = {};
  return { calls, count, ...createTravelService({
    usage: { get: m => count[m] || 0, add: m => { count[m] = (count[m] || 0) + 1; } },
    now: () => NOW, apiKey: () => key, monthlyCap: () => cap, dailyPerUser: daily,
    fetchImpl: async (url, opts) => { calls.push({ url, opts }); return reply(url, opts); },
  }) };
}

test('without a key a short Google link is resolved and the time is estimated', async () => {
  const s = make({ reply: url => (url === 'https://maps.app.goo.gl/UAQ?g_st=ac' ? redirect('https://www.google.com/maps/place/X/@25.5,55.5,15z/data=!3d25.5647!4d55.5532') : assert.fail(url)) });
  const r = await s.estimateTravel({ userId: 'u', from: MARINA, to: 'https://maps.app.goo.gl/UAQ?g_st=ac' });
  assert.equal(r.source, 'estimate');
  assert.ok(r.min >= 80 && r.min <= 100, String(r.min));
  assert.deepEqual(r.to_ll, [25.5647, 55.5532]);
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].opts.redirect, 'manual');
});

test('with a key Google gets the leaving time and the answer includes traffic', async () => {
  const s = make({ key: 'k', reply: () => route(3301, 62340) });
  const r = await s.estimateTravel({ userId: 'u', from: MARINA, to: '25.5647, 55.5532', arriveAt: NOW + 5 * 3600000 });
  assert.deepEqual([r.min, r.km, r.free_min, r.source], [56, 62.3, 40, 'google']);
  const body = JSON.parse(s.calls[0].opts.body);
  assert.equal(body.routingPreference, 'TRAFFIC_AWARE_OPTIMAL');
  const left = Date.parse(body.departureTime);
  assert.ok(left > NOW && left < NOW + 5 * 3600000);
  await s.estimateTravel({ userId: 'u', from: MARINA, to: '25.5647, 55.5532', arriveAt: NOW + 5 * 3600000 });
  assert.equal(s.calls.length, 1); // همان پرسش تا ۱۰ دقیقه دوباره پول نمی‌خواهد
  const near = make({ key: 'k', reply: () => route(600, 5000) });
  await near.estimateTravel({ userId: 'u', from: MARINA, to: 'تالار پارسیان دبی', arriveAt: NOW + 60000 });
  const soon = JSON.parse(near.calls[0].opts.body);
  assert.equal('departureTime' in soon, false); // گذشته فرستاده نشود
  assert.deepEqual(soon.destination, { address: 'تالار پارسیان دبی' });
});

test('Google errors and the monthly cap fall back to the estimate', async () => {
  const failed = make({ key: 'k', reply: () => ({ status: 403, ok: false, json: async () => ({ error: { status: 'PERMISSION_DENIED' } }) }) });
  assert.equal((await failed.estimateTravel({ userId: 'u', from: MARINA, to: '25.5647,55.5532' })).source, 'estimate');
  const capped = make({ key: 'k', cap: 0, reply: () => assert.fail('no call') });
  assert.equal((await capped.estimateTravel({ userId: 'u', from: MARINA, to: '25.5647,55.5532' })).source, 'estimate');
  await assert.rejects(make({ reply: () => assert.fail() }).estimateTravel({ userId: 'u', from: MARINA, to: 'سالن سارا' }), { message: 'destination_unknown' });
  const busy = make({ daily: 1, reply: () => assert.fail() });
  await busy.estimateTravel({ userId: 'u', from: MARINA, to: '25.5647,55.5532' });
  await assert.rejects(busy.estimateTravel({ userId: 'u', from: MARINA, to: '25.5647,55.5532' }), { status: 429 });
});

test('only map links are opened by the server, also after a redirect', async () => {
  for (const bad of ['https://127.0.0.1/maps/', 'https://google.com.evil.ir/maps', 'https://evil.ir/?u=google.com', 'https://goo.gl/abc', 'https://user@www.google.com/maps', 'https://www.google.com:8443/maps', 'file:///etc/passwd']) assert.equal(mapUrl(bad), null, bad);
  for (const good of ['https://maps.app.goo.gl/x', 'https://www.google.ae/maps/place/a', 'https://maps.google.com/?q=1', 'https://goo.gl/maps/x', 'https://nshn.ir/x']) assert.ok(mapUrl(good), good);
  const s = make({ reply: () => redirect('http://169.254.169.254/latest') });
  await assert.rejects(s.estimateTravel({ userId: 'u', from: MARINA, to: 'https://maps.app.goo.gl/x' }), { message: 'destination_unknown' });
  assert.equal(s.calls.length, 1);
  assert.deepEqual(coordsIn('https://www.google.com/maps/dir/?api=1&destination=25.1,55.2&query=25.12345%2C55.23456'), [25.12345, 55.23456]);
});

test('the map key is stored encrypted and never returned; the panel and the client are wired', () => {
  const rows = {};
  const db = { exec() {}, prepare: sql => ({ get: () => rows.row, run: (api_key, monthly_cap) => { if (/travel_config/.test(sql)) rows.row = { api_key, monthly_cap }; } }) };
  process.env.TOKEN_ENCRYPTION_KEY = process.env.TOKEN_ENCRYPTION_KEY || 'travel-test';
  const config = require('../utils/travelTime').createTravelConfig(db);
  assert.equal(config.apiKey(), '');
  config.save({ key: 'FAKE-test-key-0123456789', cap: 4000 });
  assert.match(rows.row.api_key, /^tp1\./);
  assert.equal(config.apiKey(), 'FAKE-test-key-0123456789');
  config.save({ cap: 3000 });
  assert.deepEqual([config.apiKey(), config.monthlyCap()], ['FAKE-test-key-0123456789', 3000]);
  assert.throws(() => config.save({ key: 'short' }), { message: 'invalid_key' });
  config.save({ clear: true });
  assert.equal(config.apiKey(), '');
  const read = f => require('node:fs').readFileSync(require('node:path').join(__dirname, f), 'utf8');
  assert.match(read('../routes/travel.js'), /router\.put\('\/config', auth, adminOnly/);
  assert.match(read('../../app.js'), /onclick="openTravelAdmin\(\)"/);
});

test('the leaving time is the same text from the phone and from the server', () => {
  const read = f => require('node:fs').readFileSync(require('node:path').join(__dirname, f), 'utf8');
  const app = read('../../app.js').replace(/\r/g, '');
  const at = app.indexOf('function _todoTravelLine(t)');
  const line = new Function(app.slice(at, app.indexOf('\n}', at) + 2) + '; return _todoTravelLine;')();
  const { buildEventBody } = require('../utils/teamGcalSync');
  const t = { title: 'سارا', date_jalali: '1405/10/09', time: '00:30', duration_min: 60, travel: { min: 55, from_label: 'آیشه' } };
  assert.equal(line(t), '🚗 حرکت 23:35 · 55 دقیقه راه از آیشه');
  assert.ok(buildEventBody(t, 'Asia/Dubai').description.endsWith(line(t)));
  assert.equal(line({ ...t, travel: undefined }), '');
});

test('rush hour lengthens only the part of the estimate that falls in it, and never a Google answer', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const todos = fs.readFileSync(path.join(__dirname, '../../app-todos.js'), 'utf8').replace(/\r/g, '');
  const cut = name => { const at = todos.indexOf('function ' + name + '('); return todos.slice(at, todos.indexOf('\n}\n', at) + 3); };
  const adjust = new Function('const _tpRush = () => ({ from: 17, to: 20, pct: 50 });' + 'const _tpTravelLearned = () => null;' + cut('_quickTodoMinutes') + cut('_tpTravelRushMin') + cut('_tpTravelAdjust') + 'return _tpTravelAdjust;')();
  const est = { min: 60, source: 'estimate' };
  const min = (v, time, rush) => adjust(v, time, rush).min;
  assert.equal(min(est, '14:00'), 60);
  assert.equal(min(est, '17:00'), 60); // راه پیش از شلوغی تمام می‌شود
  assert.equal(min(est, '19:00'), 90);
  assert.equal(min(est, '17:30'), 75); // نصف راه در شلوغی
  assert.equal(min(est, '20:30'), 75);
  assert.equal(min({ min: 60, source: 'google' }, '19:00'), 60);
  assert.equal(min(est, '19:00', { from: 17, to: 20, pct: 0 }), 60);
  assert.equal(min(est, '00:30', { from: 22, to: 24, pct: 100 }), 90); // از شب قبل
  const once = adjust(est, '19:00');
  assert.equal(adjust(once, '19:00').min, 90); // دوباره حساب کردن روی هم جمع نمی‌شود
  assert.equal(adjust(once, '14:00').min, 60);
});

test('a real time typed once is reused on that route and corrects other routes after three samples', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const { estimate } = require('../utils/travelTime');
  // زمان‌های گوگل‌مپ برای دبی: تخمین نباید از بدترین حالت معمول کمتر و از دو برابر معمول بیشتر باشد
  assert.equal(estimate([25.0805, 55.1403], [25.1972, 55.2744]).min, 35);
  assert.equal(estimate([25.0805, 55.1403], [25.5647, 55.5532]).min, 90);
  const todos = fs.readFileSync(path.join(__dirname, '../../app-todos.js'), 'utf8').replace(/\r/g, '');
  const cut = name => { const at = todos.indexOf('function ' + name + '('); return todos.slice(at, todos.indexOf('\n}\n', at) + 3); };
  const db = { todos: [] };
  const adjust = new Function('_db', 'const _tpRush = () => ({ from: 17, to: 20, pct: 50 });' + ['_quickTodoMinutes', '_tpTravelNear', '_tpTravelLearned', '_tpTravelRushMin', '_tpTravelAdjust'].map(cut).join('') + 'return _tpTravelAdjust;')(db);
  const A = [25.08, 55.14], B = [25.56, 55.55], C = [25.2, 55.27], X = [25.35, 55.42];
  const est = (from_ll, to_ll, extra) => ({ min: 60, source: 'estimate', from_ll, to_ll, ...extra });
  const typed = adjust(est(A, B, { actual: 85 }), '14:00');
  assert.deepEqual([typed.min, typed.est, typed.rush], [85, 60, false]);
  db.todos.push({ travel: { ...typed, at: '1' } });
  assert.deepEqual([adjust(est(A, B), '12:00').min, adjust(est(A, B), '12:00').learned], [85, 'route']);
  assert.equal(adjust(est(B, A), '12:00').min, 85); // برگشت همان مسیر
  assert.equal(adjust(est(A, B), '19:00').min, 90); // غروب جداست
  assert.equal(adjust(est(A, X), '12:00').min, 60); // یک نمونه برای بقیه مسیرها کافی نیست
  db.todos.push({ travel: { actual: 72, est: 60, from_ll: A, to_ll: C, at: '2' } }, { travel: { actual: 66, est: 60, from_ll: B, to_ll: C, at: '3' } });
  assert.deepEqual([adjust(est(A, X), '12:00').min, adjust(est(A, X), '12:00').learned], [75, 'habit']); // میانه ۱٫۲
  assert.equal(adjust(est(A, B, { source: 'google' }), '12:00').min, 60);
});
