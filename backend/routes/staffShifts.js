function validPoint(p) {
  return Number.isFinite(p?.lat) && Math.abs(p.lat)<=90 && Number.isFinite(p.lon) && Math.abs(p.lon)<=180;
}

function locationError(site, point) {
  if (!site) return 'unconfigured';
  if (!validPoint(point) || !Number.isFinite(point.timestamp) || Math.abs(Date.now()-point.timestamp)>60000) return 'stale';
  if (!Number.isFinite(point.accuracy) || point.accuracy<=0 || point.accuracy>Math.min(100,site.radius)) return 'accuracy';
  const rad = Math.PI/180;
  const a = Math.sin((site.lat-point.lat)*rad/2)**2 +
    Math.cos(site.lat*rad)*Math.cos(point.lat*rad)*Math.sin((site.lon-point.lon)*rad/2)**2;
  const distance = 12742000*Math.asin(Math.sqrt(Math.min(1,a)));
  if (distance>site.radius) return 'outside';
  if (distance+point.accuracy>site.radius) return 'accuracy';
}

// Keep attendance evidence out of replicated team documents and client clocks.
module.exports = (router, { db, auth, resolveWorkspace, canAccessWorkspace, getTeamGrant, loadWorkspaceMetaAsync, loadDocumentPartsAsync }) => {
  db.prepare('CREATE TABLE IF NOT EXISTS staff_portraits (space TEXT, staff TEXT, photo TEXT, PRIMARY KEY(space,staff))').run();
  db.prepare(`CREATE TABLE IF NOT EXISTS staff_shifts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, space TEXT, staff TEXT, member TEXT,
    started TEXT, selfie TEXT, decision TEXT DEFAULT 'pending', reviewed TEXT,
    finished TEXT, report TEXT, evidence TEXT)`).run();
  const columns = db.prepare('PRAGMA table_info(staff_shifts)').all().map(c => c.name);
  // corrected: when the manager last set the end; finished_original: what the staff member had recorded.
  // mode: 'remote' when it was started without a location and a selfie; empty for on-site.
  for (const name of ['corrected','finished_original','mode']) {
    if (!columns.includes(name)) db.prepare(`ALTER TABLE staff_shifts ADD COLUMN ${name} TEXT`).run();
  }
  db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS one_active_shift ON staff_shifts(space,staff) WHERE finished IS NULL AND decision!='rejected'").run();
  db.prepare('CREATE INDEX IF NOT EXISTS staff_shift_history ON staff_shifts(space,staff,id)').run();

  db.prepare('CREATE TABLE IF NOT EXISTS staff_worksites (space TEXT PRIMARY KEY, lat REAL, lon REAL, radius INTEGER)').run();
  const jpeg = s => typeof s === 'string' && s.length < 500000 && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(s);
  router.post('/:accountId/staff-shifts', auth, async (req,res,next) => {
    try {
      res.set('Cache-Control','no-store');
      const target = req.params.accountId;
      const ws = resolveWorkspace(req,res,target);
      if (!ws) return;
      const deny = () => res.sendStatus(403);
      const invalid = () => res.sendStatus(400);
      if (!canAccessWorkspace(req,target,ws.workspaceId)) return deny();
      const owner = req.user.id === target || req.user.role === 'admin';
      const grant = !owner && getTeamGrant(req,target,ws.workspaceId);
      const { action, staff, id, photo, report, evidence, decision, before } = req.body;
      const space = ws.storageKey;
      if (!owner && ['worksite','setWorksite'].includes(action)) return deny();
      const readSite = () => db.prepare('SELECT lat,lon,radius FROM staff_worksites WHERE space=?').get(space);
      if (owner && action === 'worksite') return res.json({site:readSite() || null});
      if (owner && action === 'setWorksite') {
        const site = req.body.site;
        if (!validPoint(site) || !Number.isInteger(site.radius) || site.radius<30 || site.radius>5000) return invalid();
        db.prepare('INSERT OR REPLACE INTO staff_worksites(space,lat,lon,radius) VALUES(?,?,?,?)').run(space,site.lat,site.lon,site.radius);
        return res.json({ok:true});
      }
      const member = String(req.user.id);
      const sid = String(staff || '');
      if (!owner && (!grant?.staffId || String(grant.staffId) !== sid)) return deny();
      if (owner && action === 'overview') {
        const rows = db.prepare('SELECT staff,photo FROM staff_portraits WHERE space=?').all(space);
        const latest = db.prepare('SELECT staff,started,finished,decision,corrected,mode FROM staff_shifts WHERE id IN (SELECT MAX(id) FROM staff_shifts WHERE space=? GROUP BY staff)').all(space);
        return res.json({ rows, latest });
      }
      if (!sid) return invalid();
      const meta = await loadWorkspaceMetaAsync(db,space);
      if (!meta) return res.sendStatus(409);
      const data = meta.layout === 'parts' ? (await loadDocumentPartsAsync(db,space,['staff'])).data : JSON.parse(meta.serialized);
      const person = data.staff?.find(p => String(p.id) === sid && ['personnel', 'partner'].includes(p.person_type || 'personnel'));
      if (!person || (!owner && [false,0].includes(person.is_active))) return deny();
      // Read from the owner's stored document: teammates cannot write staff rows, so nobody can exempt themselves.
      // همکار پروژه‌ای ساعت ثبت نمی‌کند؛ فقط عکس پروفایل و سابقه قبلی‌اش اینجاست.
      const workMode = person.person_type === 'partner' ? 'project' : ['remote','project'].includes(person.work_mode) ? person.work_mode : 'onsite';
      const now = new Date().toISOString();
      const ok = result => result.changes ? res.json({ok:true}) : res.sendStatus(409);
      if (owner && action === 'portrait') {
        if (!jpeg(photo)) return invalid();
        return ok(db.prepare('INSERT OR REPLACE INTO staff_portraits(space,staff,photo) VALUES(?,?,?)').run(space,sid,photo));
      }
      if (action === 'list') {
        const rows = db.prepare('SELECT id,started,decision,finished,reviewed,corrected,mode FROM staff_shifts WHERE space=? AND staff=? AND (?=1 OR member=?) AND id<? ORDER BY id DESC LIMIT 21')
          .all(space,sid,Number(owner),member,Number(before)||Number.MAX_SAFE_INTEGER);
        return res.json({rows:rows.slice(0,20),more:rows.length>20,workMode});
      }
      if (!owner && (action === 'checkLocation' || action === 'start')) {
        if (workMode === 'project') return res.status(422).json({error:'noHours'});
        if (workMode === 'remote') {
          if (action === 'checkLocation') return res.json({ok:true});
          return ok(db.prepare("INSERT OR IGNORE INTO staff_shifts(space,staff,member,started,mode) VALUES(?,?,?,?,'remote')").run(space,sid,member,now));
        }
        const error = locationError(readSite(),req.body.point);
        if (error) return res.status(422).json({error});
        if (action === 'checkLocation') return res.json({ok:true});
        if (!jpeg(photo)) return invalid();
        return ok(db.prepare('INSERT OR IGNORE INTO staff_shifts(space,staff,member,started,selfie) VALUES(?,?,?,?,?)').run(space,sid,member,now,photo));
      }
      if (!Number.isSafeInteger(id)) return invalid();
      if (action === 'detail') {
        const row = db.prepare('SELECT id,started,selfie,decision,reviewed,finished,report,evidence,corrected,finished_original,mode FROM staff_shifts WHERE space=? AND staff=? AND id=? AND (?=1 OR member=?)').get(space,sid,id,Number(owner),member);
        return row ? res.json(row) : deny();
      }
      if (owner && action === 'review' && ['approved','rejected'].includes(decision)) {
        // A remote start proves nothing by itself: the manager approves the hours with the report in hand.
        if (decision === 'approved' && db.prepare("SELECT 1 FROM staff_shifts WHERE space=? AND staff=? AND id=? AND mode='remote' AND finished IS NULL").get(space,sid,id)) {
          return res.status(422).json({error:'remoteOpen'});
        }
        return ok(db.prepare("UPDATE staff_shifts SET decision=?,reviewed=? WHERE space=? AND staff=? AND id=? AND decision='pending'").run(decision,now,space,sid,id));
      }
      if (owner && action === 'setFinish') {
        const end = typeof req.body.finished === 'string' ? Date.parse(req.body.finished) : NaN;
        if (!Number.isFinite(end)) return invalid();
        const row = db.prepare("SELECT started,finished FROM staff_shifts WHERE space=? AND staff=? AND id=? AND decision!='rejected'").get(space,sid,id);
        if (!row) return res.sendStatus(409);
        const length = end-Date.parse(row.started);
        const error = length<=0 ? 'finishBefore' : end>Date.now() ? 'finishFuture' : length>24*3600000 ? 'finishLong' : '';
        if (error) return res.status(422).json({error});
        // The first correction keeps the staff member's own time; later ones must not replace it.
        return ok(db.prepare("UPDATE staff_shifts SET finished_original=CASE WHEN corrected IS NULL THEN finished ELSE finished_original END, finished=?, corrected=? WHERE space=? AND staff=? AND id=? AND decision!='rejected'")
          .run(new Date(end).toISOString(),now,space,sid,id));
      }
      if (!owner && action === 'finish') {
        if (typeof report !== 'string' || report.length>4000 || !Array.isArray(evidence) || evidence.length>3 || (!report.trim() && !evidence.length)) return invalid();
        const files = [];
        for (const f of evidence) {
          if (typeof f?.name !== 'string' || typeof f.data !== 'string' || !/^data:(image\/(jpeg|png|webp)|audio\/(mpeg|mp4|ogg|wav|webm|x-m4a)|application\/pdf);base64,[A-Za-z0-9+/]+=*$/.test(f.data)) return invalid();
          files.push({name:f.name.slice(0,150),data:f.data});
        }
        return ok(db.prepare("UPDATE staff_shifts SET finished=?, report=?, evidence=? WHERE space=? AND staff=? AND id=? AND member=? AND finished IS NULL AND decision!='rejected'").run(now,report,JSON.stringify(files),space,sid,id,member));
      }
      return deny();
    } catch (e) { next(e); }
  });
};
