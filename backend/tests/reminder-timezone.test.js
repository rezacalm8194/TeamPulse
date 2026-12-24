// یادآوری کار و عادت با ساعت منطقه زمانی حساب می‌آید، نه همیشه تهران
const test = require('node:test');
const assert = require('node:assert/strict');
const { computePushDueIndex, zonedTodayParts } = require('../utils/pushDueIndex');

const DAY = '۱۴۰۵/۱۰/۰۵'; // 2026-12-26
const run = (timezone, data, now = '2026-12-26T06:00:00Z') =>
  computePushDueIndex('o', { meta: { timezone }, ...data }, new Date(now), new Set());
const times = r => r.items.map(i => new Date(i.dueMs).toISOString().slice(0, 16));

test('a task reminder follows the account zone; Iran, empty, unknown and hidden zones stay on Tehran', () => {
  const todos = [{ id: 1, title: 'نوبت', scheduled_date: DAY, time: '14:00', remind_min: 60 }];
  assert.deepEqual(times(run('Asia/Dubai', { todos })), ['2026-12-26T09:00']);
  for (const zone of ['Asia/Tehran', '', undefined, 'Not/AZone', 'UTC', 'Etc/UTC']) assert.deepEqual(times(run(zone, { todos })), ['2026-12-26T09:30'], String(zone));
  // ساعت تابستانی: نیویورک در تیر چهار ساعت و در دی پنج ساعت عقب‌تر است
  const summer = [{ id: 1, title: 'x', scheduled_date: '1405/04/10', time: '14:00', remind_min: 60 }];
  assert.deepEqual(times(run('America/New_York', { todos: summer }, '2026-07-01T06:00:00Z')), ['2026-07-01T17:00']);
  assert.deepEqual(times(run('America/New_York', { todos })), ['2026-12-26T18:00']);
});

test('habits, custom habit reminders and the form warning follow the zone too', () => {
  const habits = [{ id: 2, title: 'ورزش', time: '18:00', remind_min: 15, custom_reminders: [{ id: 'a', date: DAY, time: '20:00' }, { id: 'b', date: DAY, time: '21:00', repeat: 'weekly' }] }];
  assert.deepEqual(times(run('Asia/Dubai', { habits })), ['2026-12-26T16:00', '2026-12-26T17:00', '2027-01-02T17:00', '2026-12-26T13:45', '2026-12-27T13:45']);
  const form = [{ id: 3, title: 'x', scheduled_date: '1405/10/06', time: '10:00', remind_min: 0, form: { fields: [{ id: 'f', label: 'نام', required: true }] } }];
  assert.deepEqual(times(run('Asia/Dubai', { todos: form })), ['2026-12-26T16:00']);
});

test('the day changes at the account midnight', () => {
  const now = '2026-12-26T20:15:00Z'; // دبی ۰۰:۱۵ روز ۲۷، تهران ۲۳:۴۵ روز ۲۶
  assert.equal(zonedTodayParts(new Date(now), 'Asia/Dubai').key, '2026-12-27');
  assert.equal(zonedTodayParts(new Date(now), 'Asia/Tehran').key, '2026-12-26');
  const habits = [{ id: 2, title: 'ورزش', time: '18:00', remind_min: 15 }];
  const done = { habits, habit_logs: [{ habit_id: 2, date: '1405/10/05', done: true }] };
  assert.deepEqual(times(run('Asia/Dubai', done, now)), ['2026-12-27T13:45', '2026-12-28T13:45']);
  // نمایه از نیمه‌شب هر کدام که زودتر برسد دوباره ساخته می‌شود
  assert.equal(new Date(run('Asia/Dubai', {}).validUntilMs).toISOString(), '2026-12-26T20:01:00.000Z');
  assert.equal(new Date(run('Asia/Tokyo', {}).validUntilMs).toISOString(), '2026-12-26T15:01:00.000Z');
  assert.equal(new Date(run('America/Los_Angeles', {}).validUntilMs).toISOString(), '2026-12-26T08:01:00.000Z');
});

test('daily 09:00 payment reminders keep their Tehran time', () => {
  const reminders = [{ id: 9, title: 'قسط', source: 'cheque_due', due_date_jalali: DAY }];
  assert.deepEqual(times(run('Asia/Dubai', { reminders }, '2026-12-25T06:00:00Z')), ['2026-12-26T05:30']);
});

test('five thousand tasks are still indexed quickly', () => {
  const todos = Array.from({ length: 5000 }, (_, i) => ({ id: i, title: 'x', scheduled_date: DAY, time: '14:00', remind_min: 60 }));
  const start = process.hrtime.bigint();
  assert.equal(run('Asia/Dubai', { todos }).items.length, 5000);
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  console.log('# 5000 tasks:', Math.round(ms), 'ms');
  assert.ok(ms < 3000, `${ms}ms`);
});
