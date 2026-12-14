// Only store identifiers. Re-read the current task and destination for every attempt.
function createTeamGcalQueue(db, run, logger) {
  db.exec(`CREATE TABLE IF NOT EXISTS team_gcal_jobs (
    workspace TEXT NOT NULL, todo TEXT NOT NULL, insert_key TEXT NOT NULL,
    attempts INTEGER NOT NULL, due INTEGER NOT NULL, PRIMARY KEY(workspace,todo)
  );
  CREATE INDEX IF NOT EXISTS team_gcal_due ON team_gcal_jobs(due)`);
  const drop = db.prepare('DELETE FROM team_gcal_jobs WHERE workspace=? AND todo=?');
  const find = db.prepare('SELECT * FROM team_gcal_jobs WHERE workspace=? AND todo=?');
  const put = db.prepare(`INSERT OR REPLACE INTO team_gcal_jobs
    (workspace,todo,insert_key,attempts,due) VALUES(?,?,?,?,?)`);
  function schedule(key, row, attempts = 0) {
    if (row.gcal_delivery !== 'pending' || !row.sync_gcal || !row.gcal_insert_key) {
      drop.run(key, String(row.id));
      return;
    }
    put.run(key, String(row.id), row.gcal_insert_key, attempts,
      Date.now() + Math.min(3600000, 30000 * 2 ** attempts));
  }
  function reconcile(key, rows, ids) {
    const wanted = ids && new Set(ids.map(String));
    for (const t of rows || []) {
      if (!t || (wanted && !wanted.has(String(t.id)))) continue;
      if (t.gcal_delivery !== 'pending') continue;
      const job = find.get(key, String(t.id));
      if (!job || job.insert_key !== t.gcal_insert_key) schedule(key, t);
    }
  }
  let busy = false;
  async function drain() {
    if (busy) return;
    busy = true;
    try {
      for (const job of db.prepare('SELECT * FROM team_gcal_jobs WHERE due<=? ORDER BY due LIMIT 10').all(Date.now())) {
        const lease = Date.now() + 120000;
        if (!db.prepare('UPDATE team_gcal_jobs SET due=? WHERE workspace=? AND todo=? AND due=?')
          .run(lease, job.workspace, job.todo, job.due).changes) continue;
        try { await run(job, lease); }
        catch (e) { logger.warn('team_gcal_job_error', { error: e.message, todo: job.todo }); }
      }
    } finally { busy = false; }
  }
  setInterval(() => drain().catch(e => logger.warn('team_gcal_queue_error', { error: e.message })), 15000).unref();
  return { schedule, reconcile, find, drop };
}
module.exports = { createTeamGcalQueue };
