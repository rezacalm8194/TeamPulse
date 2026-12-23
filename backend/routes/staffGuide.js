'use strict';

// Business rules, role/person expectations and rule acknowledgements («صفحهٔ من»).
// They live in their own tables, never in the synced workspace document: teammates
// must not receive anyone else's expectations through a document download.

const LIMITS = { rules: 40, expectations: 20, title: 120, rule: 1000, expectation: 300, keys: 300 };
const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const plainObject = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};

function withIds(items) {
  const used = new Set();
  return items.map(item => {
    let id = /^[\w-]{1,40}$/.test(String(item.id ?? '')) ? String(item.id) : '';
    for (let n = items.length + 1; !id || used.has(id); n++) id = `i${n}`;
    used.add(id);
    return { ...item, id };
  });
}

function cleanRules(items) {
  if (!Array.isArray(items) || items.length > LIMITS.rules) return null;
  return withIds(items.map(item => ({ id: item?.id, title: text(item?.title, LIMITS.title), text: text(item?.text, LIMITS.rule) }))
    .filter(item => item.title || item.text));
}

function cleanExpectations(map) {
  const out = {};
  const entries = Object.entries(plainObject(map));
  if (entries.length > LIMITS.keys) return null;
  for (const [key, items] of entries) {
    if (!/^[\w-]{1,40}$/.test(key) || key === '__proto__' || !Array.isArray(items) || items.length > LIMITS.expectations) return null;
    const list = withIds(items.map(item => {
      const link = /^[\w-]{1,40}$/.test(String(item?.instruction_id ?? '')) ? { instruction_id: String(item.instruction_id) } : {};
      return { id: item?.id, text: text(item?.text, LIMITS.expectation), ...link };
    }).filter(item => item.text));
    if (list.length) out[key] = list;
  }
  return out;
}

module.exports = (router, { db, auth, resolveWorkspace, canAccessWorkspace, getTeamGrant, loadWorkspaceMetaAsync, loadDocumentPartsAsync, staffPush }) => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS staff_guides (
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL,
      doc TEXT NOT NULL,
      revision INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (account_id, workspace_id)
    );
    CREATE TABLE IF NOT EXISTS staff_rule_acks (
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL,
      member_email TEXT NOT NULL,
      staff_id TEXT NOT NULL DEFAULT '',
      member_name TEXT NOT NULL DEFAULT '',
      version INTEGER NOT NULL,
      acknowledged_at TEXT NOT NULL,
      PRIMARY KEY (account_id, workspace_id, member_email)
    );
  `);
  const selectGuide = db.prepare('SELECT doc,revision FROM staff_guides WHERE account_id=? AND workspace_id=?');
  const saveGuide = db.prepare(`INSERT INTO staff_guides(account_id,workspace_id,doc,revision,updated_at) VALUES(?,?,?,?,?)
    ON CONFLICT(account_id,workspace_id) DO UPDATE SET doc=excluded.doc,revision=excluded.revision,updated_at=excluded.updated_at`);
  const selectAck = db.prepare('SELECT version,acknowledged_at FROM staff_rule_acks WHERE account_id=? AND workspace_id=? AND member_email=?');
  const selectAcks = db.prepare(`SELECT member_email,staff_id,member_name,version,acknowledged_at FROM staff_rule_acks
    WHERE account_id=? AND workspace_id=? ORDER BY acknowledged_at DESC`);
  const saveAck = db.prepare(`INSERT INTO staff_rule_acks(account_id,workspace_id,member_email,staff_id,member_name,version,acknowledged_at)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(account_id,workspace_id,member_email) DO UPDATE SET
    staff_id=excluded.staff_id,member_name=excluded.member_name,version=excluded.version,acknowledged_at=excluded.acknowledged_at`);

  function readGuide(owner, workspaceId) {
    const row = selectGuide.get(owner, workspaceId);
    const doc = row ? JSON.parse(row.doc) : {};
    return {
      revision: row ? row.revision : 0,
      rules: { version: 1, updated_at: '', items: [], ...plainObject(doc.rules) },
      roles: plainObject(doc.roles),
      staff: plainObject(doc.staff),
    };
  }

  // grant is null only for the owner (or a platform admin); teammates always carry one.
  function scope(req, res) {
    res.set('Cache-Control', 'no-store');
    const owner = req.query.account_id || req.user.id;
    if (typeof owner !== 'string') { res.sendStatus(400); return null; }
    const ws = resolveWorkspace(req, res, owner);
    if (!ws) return null;
    if (!canAccessWorkspace(req, owner, ws.workspaceId)) { res.sendStatus(403); return null; }
    return { owner, ws, isOwner: req.user.id === owner, grant: req.user.id === owner ? null : getTeamGrant(req, owner, ws.workspaceId) };
  }

  async function memberContext(req, res) {
    const ctx = scope(req, res);
    if (!ctx) return null;
    if (!ctx.grant?.email) { res.sendStatus(403); return null; }
    const load = async parts => {
      const meta = await loadWorkspaceMetaAsync(db, ctx.ws.storageKey);
      if (!meta) return {};
      return meta.layout === 'parts' ? (await loadDocumentPartsAsync(db, ctx.ws.storageKey, parts)).data : JSON.parse(meta.serialized);
    };
    const data = await load(['staff', 'staff_roles']);
    const person = ctx.grant.staffId ? (data.staff || []).find(row => String(row?.id) === String(ctx.grant.staffId)) : null;
    if (person && [false, 0].includes(person.is_active)) { res.sendStatus(403); return null; }
    return { ...ctx, data, person, load, email: String(ctx.grant.email).trim().toLowerCase() };
  }

  const nameOf = person => [person?.name, person?.lname].filter(Boolean).join(' ').slice(0, 150);
  const ackState = (guide, ack) => ({
    ack: ack ? { version: ack.version, acknowledged_at: ack.acknowledged_at } : null,
    needs_ack: guide.rules.items.length > 0 && ack?.version !== guide.rules.version,
  });

  router.get('/api/staff/my-profile', auth, async (req, res, next) => {
    try {
      const ctx = await memberContext(req, res);
      if (!ctx) return;
      const { owner, ws, person, data, email, load } = ctx;
      const guide = readGuide(owner, ws.workspaceId);
      const own = key => Object.prototype.hasOwnProperty.call(guide.staff, key) ? guide.staff[key] : [];
      const roleIds = [...new Set((person?.roles || []).map(role => String(role?.role_id ?? '')).filter(Boolean))];
      const roles = roleIds.map(id => ({
        label: String((data.staff_roles || []).find(role => String(role?.id) === id)?.label || ''),
        expectations: Object.prototype.hasOwnProperty.call(guide.roles, id) ? guide.roles[id] : [],
      })).filter(role => role.label);
      const personal = person ? own(String(person.id)) : [];
      const linked = new Set([...roles.flatMap(role => role.expectations), ...personal].map(item => item.instruction_id).filter(Boolean));
      const notes = new Map();
      if (linked.size) {
        for (const note of (await load(['instructions'])).instructions || []) {
          if (linked.has(String(note?.id)) && !['category', 'kcategory'].includes(note.type)) {
            notes.set(String(note.id), { title: String(note.title || ''), content: String(note.content || '') });
          }
        }
      }
      const view = item => ({ id: item.id, text: item.text, guide: notes.get(item.instruction_id) || null });
      return res.json({
        person: { id: person ? String(person.id) : '', name: nameOf(person) },
        rules: guide.rules,
        ...ackState(guide, selectAck.get(owner, ws.workspaceId, email)),
        roles: roles.map(role => ({ label: role.label, expectations: role.expectations.map(view) })),
        expectations: personal.map(view),
      });
    } catch (error) { next(error); }
  });

  router.post('/api/staff/ack-rules', auth, async (req, res, next) => {
    try {
      const ctx = await memberContext(req, res);
      if (!ctx) return;
      const { owner, ws, person, email } = ctx;
      const guide = readGuide(owner, ws.workspaceId);
      // Accept only the exact text this person was looking at.
      if (!guide.rules.items.length || req.body?.version !== guide.rules.version || req.body?.updated_at !== guide.rules.updated_at) {
        return res.status(409).json({ error: 'rules_changed' });
      }
      const previous = selectAck.get(owner, ws.workspaceId, email);
      if (previous?.version !== guide.rules.version) {
        saveAck.run(owner, ws.workspaceId, email, person ? String(person.id) : '', nameOf(person) || email, guide.rules.version, new Date().toISOString());
      }
      return res.json({ ok: true, ...ackState(guide, selectAck.get(owner, ws.workspaceId, email)) });
    } catch (error) { next(error); }
  });

  require('./staffRequests')(router, { db, auth, scope, memberContext, nameOf, staffPush });

  router.get('/api/staff/guide', auth, (req, res, next) => {
    try {
      const ctx = scope(req, res);
      if (!ctx) return;
      if (!ctx.isOwner) return res.sendStatus(403);
      return res.json({ ...readGuide(ctx.owner, ctx.ws.workspaceId), acks: selectAcks.all(ctx.owner, ctx.ws.workspaceId) });
    } catch (error) { next(error); }
  });

  router.post('/api/staff/guide', auth, (req, res, next) => {
    try {
      const ctx = scope(req, res);
      if (!ctx) return;
      if (!ctx.isOwner) return res.sendStatus(403);
      const { owner, ws } = ctx;
      const current = readGuide(owner, ws.workspaceId);
      // Another device saved in between: never overwrite it silently.
      if (req.body?.revision !== current.revision) return res.status(409).json({ error: 'guide_changed' });
      const items = cleanRules(req.body.rules);
      const roles = cleanExpectations(req.body.roles);
      const staff = cleanExpectations(req.body.staff);
      if (!items || !roles || !staff) return res.sendStatus(400);
      const now = new Date().toISOString();
      const changed = JSON.stringify(items) !== JSON.stringify(current.rules.items);
      const acked = selectAcks.all(owner, ws.workspaceId).some(ack => ack.version === current.rules.version);
      // The first publication is version 1; a new version only matters once someone could have read the old one.
      const bump = req.body.request_ack === true && items.length > 0 && (current.rules.items.length > 0 || acked);
      const rules = {
        version: current.rules.version + (bump ? 1 : 0),
        updated_at: changed || bump ? now : current.rules.updated_at,
        items,
      };
      saveGuide.run(owner, ws.workspaceId, JSON.stringify({ rules, roles, staff }), current.revision + 1, now);
      return res.json({ ...readGuide(owner, ws.workspaceId), acks: selectAcks.all(owner, ws.workspaceId) });
    } catch (error) { next(error); }
  });
};
