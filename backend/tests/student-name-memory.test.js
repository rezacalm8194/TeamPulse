'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const APP_JS = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8').replace(/\r\n/g, '\n');

function pick(name) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\b[\\s\\S]*?\\n\\}`);
  const m = APP_JS.match(re);
  assert.ok(m, `function ${name} not found in app.js`);
  return m[0];
}

test('student memory cue: search matches memory_cue and flashcard deck prioritizes today and re-queues misses', () => {
  const students = [
    { id: 1, name: 'مهدی', lname: 'اسرافیلیان', memory_cue: 'مغازه یراق لاله‌زار · عینک گرد', organization_name: 'یراق‌آلات مهدی', is_client: true },
    { id: 2, name: 'رضا', lname: 'حسن تبار', memory_cue: 'عاشق ورزش صبحگاهی', is_client: true },
    { id: 3, name: 'مشتری', lname: 'گذری', is_client: true },
  ];
  const todos = [
    { id: 10, student_id: 1, title: 'تماس با مهدی', date_jalali: '1405/10/09' },
  ];
  const sessions = [
    { id: 20, student_id: 1, date_jalali: '1405/10/05', title: 'بررسی سیستم حسابداری' },
  ];
  const ctx = vm.createContext({
    _db: { students, todos, sessions },
    window: {},
    _todayJalaliStr: () => '1405/10/09',
    _jalaliKey: s => Number(String(s || '').replace(/\D/g, '')) || 0,
    enDigits: s => String(s || ''),
    fa: n => String(n),
    _tpPhoneCanonical: s => String(s || ''),
    _tpSearchNormalize: s => String(s || '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\u200d]/g, ''),
    _isClientStudent: s => s.is_client !== false,
    _isAnonymousStudent: s => `${s.name} ${s.lname}`.trim() === 'مشتری گذری',
    _paintNameMemoryTrainer: () => {},
  });

  vm.runInContext([
    pick('_tpPersonNameMatches'),
    pick('_tpStudentSearchMatches'),
    pick('_buildNameMemoryDeck'),
    pick('_answerNameMemoryCard'),
  ].join('\n'), ctx);

  // Search by memory cue finds student even without typing their name
  assert.equal(ctx._tpStudentSearchMatches(students[0], 'لاله‌زار'), true);
  assert.equal(ctx._tpStudentSearchMatches(students[0], 'عینک'), true);
  assert.equal(ctx._tpStudentSearchMatches(students[1], 'لاله‌زار'), false);

  // Today deck picks student #1 (scheduled today) and includes cue + latest session clue
  const todayDeck = ctx._buildNameMemoryDeck('today');
  assert.equal(todayDeck.usedFallback, false);
  assert.equal(todayDeck.cards.length, 1);
  assert.equal(todayDeck.cards[0].id, 1);
  assert.ok(todayDeck.cards[0].clues.some(c => c.includes('لاله‌زار')));
  assert.ok(todayDeck.cards[0].clues.some(c => c.includes('بررسی سیستم حسابداری')));

  // Recent deck excludes anonymous walk-in customer
  const recentDeck = ctx._buildNameMemoryDeck('recent');
  assert.equal(recentDeck.cards.length, 2);
  assert.ok(!recentDeck.cards.some(c => c.id === 3));

  // Re-queuing a missed card appends it and does not inflate first-pass known count
  ctx.window._tpMemTrainer = { mode: 'recent', queue: [...recentDeck.cards], index: 0, revealed: true, known: 0, total: 2 };
  ctx._answerNameMemoryCard(false);
  assert.equal(ctx.window._tpMemTrainer.known, 0);
  assert.equal(ctx.window._tpMemTrainer.queue.length, 3);
  ctx._answerNameMemoryCard(true);
  assert.equal(ctx.window._tpMemTrainer.known, 1);
  ctx._answerNameMemoryCard(true); // retried card does not add to first-pass known
  assert.equal(ctx.window._tpMemTrainer.known, 1);
});
