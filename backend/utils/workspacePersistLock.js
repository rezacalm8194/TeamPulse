'use strict';

const persistLocks = new Map();

function withPersistLock(storageKey, fn) {
  const previous = persistLocks.get(storageKey) || Promise.resolve();
  const next = previous.catch(() => {}).then(fn);
  persistLocks.set(storageKey, next);
  return next.finally(() => {
    if (persistLocks.get(storageKey) === next) persistLocks.delete(storageKey);
  });
}

module.exports = { withPersistLock };
