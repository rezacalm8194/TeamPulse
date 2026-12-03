'use strict';

// ۱۴۰۵/۰۹/۱۱: یک سند خالی ۱۱ عادت و ۲۴۶ تیک را پاک کرد. سرور حالا جلویش را می‌گیرد.
const test = require('node:test');
const assert = require('node:assert/strict');
const { looksLikeDestructiveCollectionOverwrite, patchLooksDestructive } = require('../utils/deletedItems');

const prev = {
  habits: Array.from({ length: 11 }, (_, i) => ({ id: i + 1 })),
  habit_logs: Array.from({ length: 246 }, (_, i) => ({ id: 'l' + i })),
  goals: Array.from({ length: 5 }, (_, i) => ({ id: i + 1 })),
};

test('an empty document cannot wipe habits, habit logs or goals', () => {
  assert.equal(looksLikeDestructiveCollectionOverwrite(prev, { habits: [] }), true);
  assert.equal(looksLikeDestructiveCollectionOverwrite(prev, { habit_logs: [] }), true);
  assert.equal(looksLikeDestructiveCollectionOverwrite(prev, { goals: [] }), true);
});

test('deleting one habit is still allowed', () => {
  assert.equal(looksLikeDestructiveCollectionOverwrite(prev, { habits: prev.habits.slice(1), habit_logs: prev.habit_logs }), false);
  assert.equal(patchLooksDestructive(prev, { collections: { habits: { upsert: [], delete: [1] } } }), false);
});

test('a delta that deletes every habit is refused', () => {
  assert.equal(patchLooksDestructive(prev, { collections: { habits: { upsert: [], delete: prev.habits.map(h => h.id) } } }), true);
});
