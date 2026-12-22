'use strict';

// Leave, lateness and coordination requests from staff, answered by the manager («صفحهٔ من»، قدم ۳).
// Like the staff guide they stay out of the synced workspace document, so nobody receives a colleague's requests.

const KINDS = ['leave_day', 'leave_hour', 'late', 'other'];
const MAX_PENDING = 20;
const latin = value => (typeof value === 'string' ? value.trim() : '')
  .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

// null = not usable. Dates are stored Jalali (yyyy/mm/dd) like the rest of the app, whatever calendar is shown.
function cleanRequest(body) {
  const kind = KINDS.includes(body?.kind) ? body.kind : null;
  const [, y, m, d] = /^(1[34]\d\d)\/(\d{1,2})\/(\d{1,2})$/.exec(latin(body?.date_jalali)) || [];
  if (!kind || !y || +m < 1 || +m > 12 || +d < 1 || +d > (+m <= 6 ? 31 : 30)) return null;
  const time = value => {
    const t = latin(value);
    return !t ? '' : /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : null;
  };
  const from = kind === 'leave_hour' ? time(body.from_time) : '';
  const to = kind === 'leave_hour' || kind === 'late' ? time(body.to_time) : '';
  if (from === null || to === null || (kind === 'leave_hour' && !(from && to && from < to))) return null;
  const reason = text(body.reason, 400);
  if (kind === 'other' && !reason) return null;
  return { kind, date: `${y}/${m.padStart(2, '0')}/${d.padStart(2, '0')}`, from, to, reason };
}

module.exports = (router, { db, auth, scope, memberContext, nameOf, staffPush }) => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS staff_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL,
      staff_id TEXT NOT NULL,
      staff_name TEXT NOT NULL DEFAULT '',
      member_email TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('leave_day','leave_hour','late','other')),
      date_jalali TEXT NOT NULL,
      from_time TEXT NOT NULL DEFAULT '',
      to_time TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL DEFAULT '' CHECK (length(reason) <= 400),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
      manager_note TEXT NOT NULL DEFAULT '' CHECK (length(manager_note) <= 300),
      created_at TEXT NOT NULL,
      decided_at TEXT,
      decided_by TEXT
    );
    CREATE INDEX IF NOT EXISTS staff_requests_scope ON staff_requests(account_id, workspace_id, staff_id, status);
  `);
  const ORDER = "ORDER BY status='pending' DESC, id DESC LIMIT 300";
  const listAll = db.prepare(`SELECT * FROM staff_requests WHERE account_id=? AND workspace_id=? AND (?='' OR staff_id=?) ${ORDER}`);
  const listOwn = db.prepare(`SELECT * FROM staff_requests WHERE account_id=? AND workspace_id=? AND staff_id=? AND member_email=? ${ORDER}`);
  const find = db.prepare('SELECT * FROM staff_requests WHERE account_id=? AND workspace_id=? AND id=?');
  const insert = db.prepare(`INSERT INTO staff_requests
    (account_id,workspace_id,staff_id,staff_name,member_email,kind,date_jalali,from_time,to_time,reason,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`);
  const decide = db.prepare('UPDATE staff_requests SET status=?,manager_note=?,decided_at=?,decided_by=? WHERE id=? AND status=?');
  const remove = db.prepare('DELETE FROM staff_requests WHERE id=?');
  const removePending = db.prepare("DELETE FROM staff_requests WHERE id=? AND status='pending'");

  // Managers: the owner and teammates who were given the staff page. memberContext refuses ended staff.
  async function access(req, res) {
    const owner = req.query.account_id || req.user.id;
    if (owner === req.user.id) {
      const ctx = scope(req, res);
      return ctx && { ...ctx, manager: true };
    }
    const ctx = await memberContext(req, res);
    return ctx && { ...ctx, manager: !!ctx.grant.permissions?.includes('staff') };
  }
  const isOwn = (ctx, row) => !!ctx.person && row.staff_id === String(ctx.person.id) && row.member_email === ctx.email;
  // Deciding is refused on either match, so a manager-teammate cannot approve themselves after an e-mail change.
  const concerns = (ctx, row) => !ctx.isOwner && (row.staff_id === String(ctx.grant.staffId || '') || row.member_email === ctx.email);
  function view(ctx, row) {
    const { id, kind, date_jalali, from_time, to_time, reason, status, manager_note, created_at, decided_at } = row;
    const base = { id, kind, date_jalali, from_time, to_time, reason, status, manager_note, created_at, decided_at };
    return ctx.manager ? { ...base, staff_id: row.staff_id, staff_name: row.staff_name, own: concerns(ctx, row) } : base;
  }
  const route = handler => async (req, res, next) => {
    try {
      const ctx = await access(req, res);
      if (ctx) await handler(req, res, ctx);
    } catch (error) { next(error); }
  };
  const byId = (req, ctx) => /^\d{1,15}$/.test(req.params.id) ? find.get(ctx.owner, ctx.ws.workspaceId, Number(req.params.id)) : undefined;

  router.get('/api/staff/requests', auth, route((req, res, ctx) => {
    const { owner, ws, person, email } = ctx;
    if (ctx.manager && req.query.mine !== '1') {
      const staffId = typeof req.query.staff_id === 'string' ? req.query.staff_id : '';
      return res.json({ rows: listAll.all(owner, ws.workspaceId, staffId, staffId).map(row => view(ctx, row)) });
    }
    return res.json({ rows: person ? listOwn.all(owner, ws.workspaceId, String(person.id), email).map(row => view(ctx, row)) : [] });
  }));

  router.post('/api/staff/requests', auth, route((req, res, ctx) => {
    const { owner, ws, person, email } = ctx;
    // Always for the caller: a staff_id in the body is never read.
    if (!person) return res.sendStatus(403);
    const item = cleanRequest(req.body);
    if (!item) return res.status(400).json({ error: 'invalid_request' });
    const pending = listOwn.all(owner, ws.workspaceId, String(person.id), email).filter(row => row.status === 'pending');
    if (pending.some(row => row.kind === item.kind && row.date_jalali === item.date && row.from_time === item.from && row.to_time === item.to && row.reason === item.reason)) {
      return res.status(409).json({ error: 'duplicate' });
    }
    if (pending.length >= MAX_PENDING) return res.status(409).json({ error: 'too_many_pending' });
    const { lastInsertRowid } = insert.run(owner, ws.workspaceId, String(person.id), nameOf(person), email,
      item.kind, item.date, item.from, item.to, item.reason, new Date().toISOString());
    const row = find.get(owner, ws.workspaceId, Number(lastInsertRowid));
    void staffPush?.requestCreated(row);
    return res.status(201).json(view(ctx, row));
  }));

  router.patch('/api/staff/requests/:id', auth, route((req, res, ctx) => {
    if (!ctx.manager) return res.sendStatus(403);
    const { status, manager_note, from = 'pending' } = req.body || {};
    if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'invalid_status' });
    const row = byId(req, ctx);
    if (!row) return res.sendStatus(404);
    if (concerns(ctx, row)) return res.sendStatus(403);
    // `from` is what the manager was looking at; an answer given meanwhile by somebody else is not overwritten.
    if (!decide.run(status, text(manager_note, 300), new Date().toISOString(), String(req.user.id), row.id, String(from)).changes) {
      return res.status(409).json({ error: 'already_decided' });
    }
    const decided = byId(req, ctx);
    if (decided && decided.status !== row.status) void staffPush?.requestDecided(decided);
    return res.json(view(ctx, decided || row));
  }));

  router.delete('/api/staff/requests/:id', auth, route((req, res, ctx) => {
    const row = byId(req, ctx);
    const own = row && !ctx.isOwner && concerns(ctx, row);
    if (!row || (!ctx.manager && !isOwn(ctx, row))) return res.sendStatus(404);
    const { changes } = own ? removePending.run(row.id) : remove.run(row.id);
    return changes ? res.json({ ok: true }) : res.status(409).json({ error: 'already_decided' });
  }));
};
