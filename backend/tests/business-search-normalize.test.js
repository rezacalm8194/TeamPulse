'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const {
  ensureBusinessStoreSchema,
  upsertRows,
  loadRowsPage,
  normalizeSearchText,
} = require('../utils/businessStore');

test('server normalizeSearchText unifies آ/ا/أ/إ, ی/ي/ئ, ک/ك, و/ؤ, ه/ۀ/ة, ZWNJ and digits', () => {
  assert.equal(normalizeSearchText('آرش'), normalizeSearchText('ارش'));
  assert.equal(normalizeSearchText('آزاده'), normalizeSearchText('ازاده'));
  assert.equal(normalizeSearchText('رئیس'), normalizeSearchText('رییس'));
  assert.equal(normalizeSearchText('مؤمن'), normalizeSearchText('مومن'));
  assert.equal(normalizeSearchText('فاطمة'), normalizeSearchText('فاطمه'));
  assert.equal(normalizeSearchText('تأمین‌کننده'), normalizeSearchText('تامینکننده'));
  assert.equal(normalizeSearchText('۰۹۱۲'), '0912');
});

test('server loadRowsPage matches Persian variants and out-of-order multi-token queries', (t) => {
  const db = new Database(':memory:');
  t.after(() => db.close());
  ensureBusinessStoreSchema(db);

  upsertRows(db, 'ws1', 'students', [
    { id: 1, name: 'آرش', lname: 'محمدی', organization_name: 'کافه رؤیا', customer_category: 'همکار', phone: '09121234567' },
    { id: 2, name: 'آزاده', lname: 'رئیسی', organization_name: 'فروشگاه فاطمة', customer_category: 'شخصی', phone: '09351112233' },
  ]);

  // آ vs ا
  const r1 = loadRowsPage(db, 'ws1', 'students', { search: 'ارش' });
  assert.equal(r1.items.length, 1);
  assert.equal(r1.items[0].id, 1);

  // Out-of-order multi-token + partial word
  const r2 = loadRowsPage(db, 'ws1', 'students', { search: 'محمدی ارش' });
  assert.equal(r2.items.length, 1);
  assert.equal(r2.items[0].id, 1);

  // Cross-field multi-token (organization + category + normalized ؤ -> و)
  const r3 = loadRowsPage(db, 'ws1', 'students', { search: 'رویا همکار' });
  assert.equal(r3.items.length, 1);
  assert.equal(r3.items[0].id, 1);

  // ئ -> ی and ة -> ه
  const r4 = loadRowsPage(db, 'ws1', 'students', { search: 'رییسی فاطمه' });
  assert.equal(r4.items.length, 1);
  assert.equal(r4.items[0].id, 2);
});
