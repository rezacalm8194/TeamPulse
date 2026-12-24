'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { planBudgetPurchase } = require('../../app-allocations');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const suppliers = read('app-suppliers.js');
const todos = read('app-todos.js');
const extract = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  const rest = source.slice(start);
  const line = rest.slice(0, rest.indexOf('\n'));
  return /\}\s*$/.test(line) ? line : rest.slice(0, rest.indexOf('\n}', rest.indexOf('\n')) + 2);
};
const ctx = vm.createContext({ console, Date, Intl, fa: String });
vm.runInContext(app.match(/^function (?:div|mod)\(.+$/gm).join('\n') + '\n' +
  ['jalaliToGregorian', 'gregorianToJalali', '_jalaliParse', '_jalaliDayNum', '_formatJalali', 'enDigits', '_serviceLabelKey'].map(name => extract(app, name)).join('\n') +
  '\nlet _todoIslamicPartsFormatter = null;\n' + todos.match(/^const _IRAN_OFFICIAL_HIJRI_DAY_OFFSETS = .+$/m)[0] + '\n' +
  ['_todoIslamicParts', '_todoOfficialIranIslamicParts'].map(name => extract(todos, name)).join('\n') + '\n' +
  suppliers.slice(suppliers.indexOf('const _SALE_NOTE_MONTHS'), suppliers.indexOf('function _saleNoteNextDates')) +
  '\nthis.resolver = _saleNoteResolver; this.WHEN = SALE_NOTE_WHEN;', ctx);
const day = ctx._jalaliDayNum;

test('reads what a seller would write or say', () => {
  const cases = {
    'شب عید دو برابر می‌رود': ['nowruz', 2], 'رمضان نمی‌رود': ['ramadan', 0], 'تو ماه رمضون نمیره': ['ramadan', 0],
    'تابستون ۳۰ درصد کمتر': ['summer', 0.7], 'زمستان ۵۰٪ بیشتر': ['winter', 1.5], 'محرم نصف می‌شود': ['muharram', 0.5],
    'یلدا یک و نیم برابر': ['yalda', 1.5], 'اسفند ۲٫۵ برابر': ['m12', 2.5], 'مهر سه برابر': ['m7', 3], 'اول مهر سه برابر': ['school', 3],
    'تعطیلات عید خیلی کم': ['nowruz_holiday', 0.3], 'قبل از عید بیست درصد زیاد': ['nowruz', 1.2], 'دی ماه ۹ برابر': ['m10', 5],
    'عید فطر دو برابر': ['', 2], 'مشتری مهربان بود': ['', null], 'بد نیست': ['', null], '': ['', null], 'پاييز بیشتر': ['autumn', 1.5],
  };
  for (const [text, [when, factor]] of Object.entries(cases)) {
    const got = ctx._parseSaleNote(text);
    assert.deepEqual([got.when, got.factor], [when, factor], text);
  }
  assert.equal(ctx._parseSaleNote('زمستان بیشتر').guessed, true);
  assert.equal(ctx._parseSaleNote('زمستان دو برابر').guessed, false);
});

test('lunar months move every year; the most specific note wins', () => {
  const resolve = ctx.resolver();
  const firstDay = (when, from) => { for (let d = day(from); ; d++) if (resolve({ sale_notes: [{ when, factor: 1 }] }, d)) return d; };
  const [y1, y2] = [firstDay('ramadan', '1405/06/01'), firstDay('ramadan', '1406/06/01')];
  assert.equal(y1, day('1405/11/19')); // تقویم رسمی ایران
  assert.ok([354, 355].includes(y2 - y1) || Math.abs(y2 - y1 - 354.5) <= 2, String(y2 - y1));
  const both = { sale_notes: [{ when: 'winter', factor: 1.2 }, { when: 'nowruz', factor: 2 }, { when: 'gone', factor: 9 }] };
  assert.equal(resolve(both, day('1405/11/05')).factor, 1.2);
  assert.equal(resolve(both, day('1405/12/05')).factor, 2);
  assert.equal(resolve(both, day('1406/01/20')), null);
  assert.equal(resolve({}, day('1405/12/05')), null);
});

const TODAY = '1405/11/15';
const at = n => { const d = new Date((day(TODAY) + n) * 86400000); return ctx._formatJalali(...ctx.gregorianToJalali(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())); };
const plan = (sale_notes, over = {}) => planBudgetPurchase({
  supplierId: 5, budget: 1e9, coverDays: 30, todayDayNum: day(TODAY), jalaliDayNumFn: day, saleNoteFn: ctx.resolver(),
  products: [{ id: 1, label: 'چای', price: 1000, track_stock: true, stock_qty: 0, sale_notes }],
  purchases: [{ id: 1, supplier_id: 5, date_jalali: '1405/01/01', items: [{ type_id: 1, unit_price: 500, qty: 1 }] }],
  packages: Array.from({ length: 90 }, (_, i) => ({ type_id: 1, quantity: 2, total_amount: 2000, start_date: at(-i) })), ...over,
});

test('the plan uses the note only on its own days', () => {
  assert.equal(plan(undefined).items[0].qty, 60);
  assert.deepEqual(plan(undefined).items[0].notes, []);
  // ۱۵ روز از ۳۰ روز آینده در اسفند است
  const nowruz = plan([{ when: 'nowruz', factor: 2 }]).items[0];
  assert.equal(nowruz.qty, 90);
  assert.deepEqual([nowruz.notes[0].days, nowruz.notes[0].factor], [15, 2]);
  const ramadan = plan([{ when: 'ramadan', factor: 0 }]).items[0];
  assert.equal(ramadan.qty, 6); // فقط سه روز پیش از رمضان
  const none = plan([{ when: 'winter', factor: 0 }]);
  assert.equal(none.items.length, 0);
  assert.equal(none.skipped[0].reason, 'note_none');
});

test('past days with a note do not distort the usual rate', () => {
  // در بهمن (روزهای گذشته) دو برابر فروخته؛ فروش عادی همان ۲ در روز است
  const packages = Array.from({ length: 90 }, (_, i) => ({ type_id: 1, quantity: ctx.enDigits(at(-i)).slice(5, 7) === '11' ? 4 : 2, total_amount: 2000, start_date: at(-i) }));
  assert.equal(plan([{ when: 'm11', factor: 2 }], { packages, coverDays: 15 }).items[0].qty, 60); // ۱۵ روز باقی بهمن × ۴
  assert.equal(plan([{ when: 'm11', factor: 2 }], { packages }).items[0].qty, 90); // + ۱۵ روز اسفند × ۲
});

test('a fixed-date note replaces last year’s season instead of adding to it', () => {
  const months = Object.fromEntries(['1404/08', '1404/09', '1404/10', '1404/11', '1404/12'].map(m => [m, m >= '1404/11' ? 120 : 60]));
  const salesHistory = [{ id: 'sh1', type_id: 1, from: '1404/08/01', to: '1404/12/29', months }];
  const season = plan(undefined, { salesHistory });
  assert.equal(season.seasonReady, true);
  assert.ok(season.items[0].season > 1.4);
  assert.equal(plan([{ when: 'nowruz', factor: 2 }], { salesHistory }).items[0].qty, 90);
  const lunar = plan([{ when: 'ramadan', factor: 1 }], { salesHistory }).items[0];
  assert.ok(lunar.season > 1.4);
});

test('no sales to multiply: says so instead of inventing a number', () => {
  const plain = plan([{ when: 'nowruz', factor: 3 }], { packages: [] });
  assert.equal(plain.items.length, 0);
  assert.equal(plain.skipped[0].reason, 'note_no_base');
});

test('owner only, stored on the product with a new edit time', () => {
  const flow = suppliers.slice(suppliers.indexOf('function _saleNoteButtonHtml'), suppliers.indexOf('// ── خرید با بودجه: پیشنهاد'));
  assert.equal((flow.match(/_teamAccessSession\(\)/g) || []).length, 4);
  assert.match(flow, /pt\.updated_at = new Date\(\)\.toISOString\(\)/);
  assert.match(suppliers, /hasNotes[\s\S]{0,300}_tpEnsureChunk\('app-todos\.js'\)/);
});
