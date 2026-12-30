'use strict';

// گزارش تغییرات مالی و قفل دوره. خواندن گزارش و باز و بسته کردن قفل فقط برای خود صاحب حساب است؛ حتی همکار با دسترسی مالی نه.
const { readFinanceLock, setFinanceLock, listFinanceAudit, listFinanceActors } = require('../utils/financeAudit');
const { withPersistLock } = require('../utils/workspacePersistLock');
const { logger } = require('../utils/logger');

const publicLock = lock => (lock ? { date: lock.date, by: lock.by, at: lock.at } : null);

module.exports = function mountFinanceAudit(router, { db, auth, resolveWorkspace }) {
  const ownerWorkspace = (req, res) => {
    if (req.user.id !== req.params.accountId) { res.status(403).json({ error: 'finance_audit_owner_only' }); return null; }
    return resolveWorkspace(req, res, req.params.accountId);
  };

  router.get('/:accountId/finance-audit', auth, (req, res) => {
    const workspace = ownerWorkspace(req, res);
    if (!workspace) return;
    try {
      const { type, actor, from, to, cursor, docs } = req.query;
      const one = value => (typeof value === 'string' ? value.slice(0, 100) : '');
      const page = listFinanceAudit(db, workspace.storageKey, { type: one(type), actor: one(actor), from: one(from), to: one(to), cursor: one(cursor),
        docs: typeof docs === 'string' ? docs.slice(0, 4000) : '' });
      res.json({ ...page, ...(one(cursor) || docs ? {} : { actors: listFinanceActors(db, workspace.storageKey) }), lock: publicLock(readFinanceLock(db, workspace.storageKey)) });
    } catch (error) {
      logger.error('finance_audit_read_failed', { error });
      res.status(500).json({ error: 'finance_audit_failed' });
    }
  });

  router.post('/:accountId/finance-lock', auth, async (req, res) => {
    const workspace = ownerWorkspace(req, res);
    if (!workspace) return;
    try {
      const date = typeof req.body?.date === 'string' ? req.body.date.trim().slice(0, 20) : null;
      if (date === null) return res.status(400).json({ error: 'invalid_finance_lock_date' });
      // پشت همان قفل ذخیره، تا سندی که همین لحظه در حال ذخیره است از لای آن رد نشود.
      const lock = await withPersistLock(workspace.storageKey, async () =>
        setFinanceLock(db, workspace.storageKey, { date, confirm: req.body.confirm === true, actor: { id: req.user.id } }));
      return res.json({ success: true, lock: publicLock(lock) });
    } catch (error) {
      if (!error.status) logger.error('finance_lock_failed', { error });
      return res.status(error.status || 500).json({ error: error.status ? error.message : 'finance_lock_failed' });
    }
  });
};
module.exports.publicLock = publicLock;
