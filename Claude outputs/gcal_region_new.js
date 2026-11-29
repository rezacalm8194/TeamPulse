  // ── Outbox: every change for Google waits here until Google confirms it ────
  // Jobs survive reloads (localStorage, per workspace) and are retried when the
  // connection comes back, so a todo saved offline still reaches the calendar.
  _queueKey() {
    return 'tp_gcal_queue::' + String((typeof window !== 'undefined' && window._activeDBKey) || 'default');
  },

  _readQueue() {
    try {
      const rows = JSON.parse(localStorage.getItem(this._queueKey()) || '[]');
      return Array.isArray(rows) ? rows.filter(j => j && j.k) : [];
    } catch (e) { return []; }
  },

  _writeQueue(rows) {
    try {
      if (rows && rows.length) localStorage.setItem(this._queueKey(), JSON.stringify(rows.slice(-500)));
      else localStorage.removeItem(this._queueKey());
    } catch (e) {}
  },

  _enqueue(job) {
    if (!job || !job.k) return;
    const rows = this._readQueue();
    const same = r => {
      if (r.k !== job.k) return false;
      if (job.k === 'upsert') return String(r.id) === String(job.id);
      if (job.k === 'delete') return r.eventId === job.eventId;
      if (job.k === 'mark') return r.seriesId === job.seriesId && r.date === job.date;
      return false;
    };
    const prev = rows.find(same);
    const next = rows.filter(r => !same(r));
    // a plain upsert must not cancel an earlier full upsert
    if (job.k === 'upsert' && job.ifNeeded && prev && !prev.ifNeeded) job.ifNeeded = false;
    if (job.k === 'upsert' && prev && prev.notify) job.notify = true;
    next.push({ ...job, at: Date.now() });
    this._writeQueue(next);
    this._scheduleFlush();
  },

  _hasPendingUpsert(id) {
    return this._readQueue().some(j => j.k === 'upsert' && !j.ifNeeded && String(j.id) === String(id));
  },

  _scheduleFlush(delay = 400) {
    clearTimeout(this._flushTimer);
    this._flushTimer = setTimeout(() => { this.flushQueue().catch(() => {}); }, delay);
  },

  _clearQueue() {
    clearTimeout(this._flushTimer);
    this._writeQueue([]);
  },

  async flushQueue() {
    if (this._suspended || !this.enabled) return { sent: 0, left: this._readQueue().length };
    if (this._flushing) { this._flushAgain = true; return { sent: 0, left: this._readQueue().length }; }
    this._flushing = true;
    let sent = 0;
    try {
      this._migrateOnce();
      do {
        this._flushAgain = false;
        let rows = this._readQueue();
        while (rows.length) {
          const job = rows[0];
          let outcome;
          try {
            outcome = await this._runJob(job);
          } catch (e) {
            if (e && e.transient) {
              if (job.notify && !job.warned) {
                showToast('روی دستگاه ذخیره شد؛ هر وقت ارتباط با گوگل برقرار شد به Google Calendar فرستاده می‌شود', '');
                job.warned = true;
                const cur = this._readQueue();
                const idx = cur.findIndex(r => r.at === job.at && r.k === job.k);
                if (idx >= 0) { cur[idx] = job; this._writeQueue(cur); }
              }
              this._renderQueueState();
              return { sent, left: this._readQueue().length };
            }
            showToast('خطا در سینک با Google Calendar: ' + (e?.message || e), 'error');
            outcome = 'dropped';
          }
          // remove exactly this job (new jobs may have been queued meanwhile)
          rows = this._readQueue();
          const idx = rows.findIndex(r => r.at === job.at && r.k === job.k &&
            String(r.id ?? '') === String(job.id ?? '') && (r.eventId || '') === (job.eventId || '') &&
            (r.seriesId || '') === (job.seriesId || '') && (r.date || '') === (job.date || ''));
          if (idx >= 0) rows.splice(idx, 1); else rows.shift();
          this._writeQueue(rows);
          if (outcome === 'ok') {
            sent++;
            if (job.notify) showToast('در Google Calendar ثبت شد ✓ (' + this.calendarName() + ')', 'success');
          }
          rows = this._readQueue();
        }
      } while (this._flushAgain);
    } finally {
      this._flushing = false;
    }
    this._renderQueueState();
    return { sent, left: 0 };
  },

  _renderQueueState() {
    const left = this._readQueue().length;
    if (left && this.enabled) {
      this.setStatusUI('error', `${fa(left)} تغییر هنوز به Google Calendar نرسیده؛ خودکار دوباره تلاش می‌شود`);
    }
  },

  _transient(message) {
    const err = new Error(message || 'ارتباط با گوگل موقتاً برقرار نشد');
    err.transient = true;
    return err;
  },

  // fetch for background work: never opens a Google window, retries once on 401
  async _bgFetch(url, opts = {}) {
    let token = await this.backgroundToken();
    if (!token) throw this._transient(this._lastRefreshFatal
      ? 'اتصال Google Calendar منقضی شده؛ یک‌بار «اتصال با گوگل» را بزن'
      : 'ارتباط با گوگل موقتاً برقرار نشد');
    const go = tk => fetch(url, { ...opts, headers: { 'Authorization': 'Bearer ' + tk, ...(opts.headers || {}) } });
    let res;
    try { res = await go(token); } catch (e) { throw this._transient(); }
    if (res.status === 401) {
      this.clearToken();
      token = await this.backgroundToken();
      if (!token) throw this._transient();
      try { res = await go(token); } catch (e) { throw this._transient(); }
      if (res.status === 401) throw this._transient('نیاز به ورود مجدد');
    }
    if (res.status === 429 || res.status >= 500) throw this._transient('گوگل فعلاً پاسخ نمی‌دهد (کد ' + res.status + ')');
    return res;
  },

  async _googleError(res) {
    let why = '';
    try {
      const e = (await res.clone().json())?.error || {};
      why = [e.status, (e.errors || []).map(x => x.reason).join(','), (e.details || []).map(x => x.reason).join(','), e.message].join(' ');
    } catch (err) {}
    if (/SERVICE_DISABLED|accessNotConfigured|has not been used|is disabled/i.test(why)) {
      return 'Google Calendar API در پروژهٔ گوگل فعال نیست؛ در Google Cloud Console آن را Enable کن';
    }
    if (res.status === 403) return 'گوگل اجازهٔ این کار را نداد (کد 403)';
    return 'کد ' + res.status;
  },

  _eventsUrl(calendarId, path = '') {
    return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId || this.calendarId())}/events${path}`;
  },

  // 'primary' and the primary calendar's own id are the same calendar
  _calId(x) {
    const v = String(x || '');
    if (v && v !== 'primary') return v;
    const p = (_db._gcal_calendars || []).find(c => c && c.primary);
    return (p && p.id) || this.email || v || 'primary';
  },

  _todoById(id) {
    return (_db.todos || []).find(x => x && String(x.id) === String(id)) || null;
  },

  // an event id still used by a todo that exists must never be deleted
  _eventStillUsed(eventId) {
    return (_db.todos || []).some(x => x && (x.gcal_event_id === eventId || x.gcal_instance_of === eventId));
  },

  async _runJob(job) {
    if (job.k === 'upsert') {
      const t = this._todoById(job.id);
      if (!t) return 'skip';
      return this._pushTodoNow(t, { ifNeeded: !!job.ifNeeded });
    }
    if (job.k === 'delete') {
      if (!job.eventId || this._eventStillUsed(job.eventId)) return 'skip';
      return this._deleteNow(job.eventId, job.calendarId);
    }
    if (job.k === 'mark') return this._markInstanceNow(job);
    return 'skip';
  },

  async _deleteNow(eventId, calendarId) {
    const res = await this._bgFetch(this._eventsUrl(calendarId, '/' + encodeURIComponent(eventId)), { method: 'DELETE' });
    if (res.ok || res.status === 404 || res.status === 410) return 'ok';
    throw new Error(await this._googleError(res));
  },

  // ✓ / un-✓ (or cancel) one day of a repeating Google event
  async _markInstanceNow(job) {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || _appTimeZone();
    const { from, to } = _gcalDayBounds(job.date, tz);
    const params = new URLSearchParams({ timeMin: from, timeMax: to, maxResults: '5', showDeleted: 'false', fields: 'items(id,summary,start,status)' });
    const res = await this._bgFetch(this._eventsUrl(job.calendarId, '/' + encodeURIComponent(job.seriesId) + '/instances?' + params.toString()));
    if (res.status === 404 || res.status === 410) return 'skip';
    if (!res.ok) throw new Error(await this._googleError(res));
    const items = ((await res.json()).items || []).filter(x => x.status !== 'cancelled');
    const inst = items[0];
    if (!inst) return 'skip';
    const url = this._eventsUrl(job.calendarId, '/' + encodeURIComponent(inst.id));
    if (job.action === 'cancel') {
      const del = await this._bgFetch(url, { method: 'DELETE' });
      if (del.ok || del.status === 404 || del.status === 410) return 'ok';
      throw new Error(await this._googleError(del));
    }
    const base = _gcalStripDone(inst.summary || '');
    const summary = job.action === 'done' ? _gcalDoneTitle(base) : base;
    if (summary === (inst.summary || '')) return 'ok';
    const up = await this._bgFetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ summary }) });
    if (up.status === 404 || up.status === 410) return 'skip';
    if (!up.ok) throw new Error(await this._googleError(up));
    return 'ok';
  },

  // Sends one todo to Google: create, update, move calendar, or split a series.
  async _pushTodoNow(t, { ifNeeded = false } = {}) {
    if (!t.sync_gcal || !t.date_jalali) return 'skip';
    const targetCalendarId = this.calendarId();
    if (this.requiresTeamOwnerCalendar() && targetCalendarId === 'primary') {
      throw new Error('در دسترسی هم‌تیمی، ثبت در تقویم خودت مجاز نیست. در تنظیمات Google Calendar ایمیل تقویم صاحب حساب را وارد/انتخاب کن یا لینک دعوت را دوباره باز کن.');
    }
    // A copied row (one occurrence, a moved copy) must not take over the
    // series' event; it gets its own.
    if (t.gcal_event_id && (t._occurrence || t._snapshot || t.recurrence_parent_id != null)) {
      const owner = (_db.todos || []).find(o => o && o !== t && String(o.id) !== String(t.id) &&
        o.gcal_event_id === t.gcal_event_id && !o._snapshot && !o._occurrence);
      if (owner) { t.gcal_event_id = null; _gcalForgetSeries(t); }
    }
    const rrule = _gcalRecurrenceRule(t);
    const sig = rrule ? _gcalSeriesSig(t) : '';
    let seriesStart = null;
    let keepRule = false;
    if (t.gcal_event_id && t.gcal_calendar_id && this._calId(t.gcal_calendar_id) !== this._calId(targetCalendarId)) {
      await this._deleteNow(t.gcal_event_id, t.gcal_calendar_id).catch(e => { if (e.transient) throw e; });
      t.gcal_event_id = null;
      _gcalForgetSeries(t);
    }
    if (t.gcal_event_id) {
      const hadSeries = !!t.gcal_series_sig;
      if (hadSeries && !rrule) {
        // no longer repeating in Google terms: replace the series with one event
        await this._deleteNow(t.gcal_event_id, targetCalendarId).catch(e => { if (e.transient) throw e; });
        t.gcal_event_id = null;
        _gcalForgetSeries(t);
      } else if (hadSeries && rrule) {
        const diff = t.gcal_series_start ? _gcalDayDiff(t.gcal_series_start, t.date_jalali) : 0;
        const changed = t.gcal_series_sig !== sig;
        const aligned = _gcalSeriesAligned(t);
        if (diff > 0 && (changed || !aligned)) {
          // keep the past days as they were: end the old series yesterday
          await this._endSeriesBefore(t, targetCalendarId);
          t.gcal_event_id = null;
          _gcalForgetSeries(t);
        } else if (!changed && aligned) {
          if (ifNeeded) return 'skip';
          seriesStart = t.gcal_series_start || null;
          keepRule = true; // don't overwrite Google's rule (exceptions, end date)
        }
      } else if (ifNeeded && !rrule) {
        return 'skip';
      }
    }
    const body = this._buildEventBody(t, { seriesStart });
    if (rrule && !keepRule) body.recurrence = [rrule];
    let res;
    if (t.gcal_event_id) {
      res = await this._bgFetch(this._eventsUrl(targetCalendarId, '/' + encodeURIComponent(t.gcal_event_id)),
        { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (res.status === 404 || res.status === 410) {
        // removed in Google meanwhile: create it again
        t.gcal_event_id = null;
        _gcalForgetSeries(t);
        return this._pushTodoNow(t, {});
      }
    } else {
      res = await this._bgFetch(this._eventsUrl(targetCalendarId),
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    }
    if (!res.ok) {
      if ((res.status === 403 || res.status === 404) && targetCalendarId !== 'primary') {
        throw new Error('به تقویم ' + targetCalendarId + ' دسترسی نوشتن نداریم؛ صاحب حساب باید این تقویم را با دسترسی Make changes to events برای اکانت گوگل تو Share کند.');
      }
      throw new Error(await this._googleError(res));
    }
    const j = await res.json();
    t.gcal_event_id = j.id;
    t.gcal_calendar_id = targetCalendarId;
    t.gcal_updated = j.updated || '';
    if (rrule) {
      t.gcal_series_start = seriesStart || t.date_jalali;
      t.gcal_series_sig = sig;
      if (!keepRule) {
        t.gcal_series_rrule = rrule;
        t.gcal_series_allday = !t.time;
      }
    } else {
      _gcalForgetSeries(t);
    }
    _save(false);
    return 'ok';
  },

  async _endSeriesBefore(t, calendarId) {
    const until = _gcalUntil(t.date_jalali, !!t.gcal_series_allday);
    const rule = String(t.gcal_series_rrule || '').replace(/;(UNTIL|COUNT)=[^;]*/g, '');
    if (!rule) return;
    const res = await this._bgFetch(this._eventsUrl(calendarId, '/' + encodeURIComponent(t.gcal_event_id)),
      { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recurrence: [rule + ';UNTIL=' + until] }) });
    if (res.ok || res.status === 404 || res.status === 410) return;
    throw new Error(await this._googleError(res));
  },

  // One-time repair for data written by the old sync: copies of a todo that
  // carried the series' event id, and repeating todos sent as a single event.
  _migrateOnce() {
    const key = 'tp_gcal_mig1::' + String((typeof window !== 'undefined' && window._activeDBKey) || 'default');
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) { return; }
    const todos = _db.todos || [];
    const owners = new Map();
    todos.forEach(x => { if (x && x.gcal_event_id && !x._snapshot && !x._occurrence) owners.set(x.gcal_event_id, x); });
    let changed = false;
    todos.forEach(x => {
      if (!x || !x.gcal_event_id || !(x._snapshot || x._occurrence)) return;
      const owner = owners.get(x.gcal_event_id);
      if (owner && owner !== x) { x.gcal_event_id = null; x.gcal_import_id = null; changed = true; }
    });
    if (changed) _save(false);
    todos.forEach(x => {
      if (x && x.sync_gcal && x.gcal_event_id && !x._snapshot && !x._occurrence && !x.archived &&
          !x.gcal_series_sig && _gcalRecurrenceRule(x)) {
        this._enqueue({ k: 'upsert', id: x.id });
      }
    });
  },

  // Called by todo code for every change that should reach Google.
  upsertEvent(t, { quiet = false } = {}) {
    if (!t || t.id == null) return;
    if (!this.enabled && !_db._gcal_enabled) return;
    this._enqueue({ k: 'upsert', id: t.id, notify: !quiet });
  },

  deleteEvent(eventId, calendarId = null) {
    if (!eventId) return;
    if (!this.enabled && !_db._gcal_enabled) return;
    this._enqueue({ k: 'delete', eventId, calendarId: calendarId || this.calendarId() });
  },

  // A repeating todo was ticked/skipped: `record` is the closed day.
  onOccurrenceCreated(t, record, status) {
    if (!t || !record) return;
    record.gcal_import_id = null;
    if (!t.sync_gcal || !t.gcal_event_id) { record.gcal_event_id = null; return; }
    const completed = status === 'completed' || status === 'late_completed';
    if (t.gcal_series_sig) {
      record.gcal_event_id = null;
      record.sync_gcal = false;
      record.gcal_instance_of = t.gcal_event_id;
      record.gcal_calendar_id = t.gcal_calendar_id;
      _gcalForgetSeries(record);
      if (completed) {
        this._enqueue({ k: 'mark', seriesId: t.gcal_event_id, calendarId: t.gcal_calendar_id, date: _todoScheduledDate(record), action: 'done' });
      }
      // the next open day may not fit the series any more (late tick)
      this._enqueue({ k: 'upsert', id: t.id, ifNeeded: true });
      return;
    }
    // single-event todo (e.g. Jalali monthly): the closed day keeps the event,
    // the next day gets a new one
    record.gcal_event_id = t.gcal_event_id;
    record.gcal_calendar_id = t.gcal_calendar_id;
    record.gcal_updated = t.gcal_updated || '';
    t.gcal_event_id = null;
    t.gcal_updated = '';
    if (completed) this._enqueue({ k: 'upsert', id: record.id });
    else {
      const ev = record.gcal_event_id;
      record.gcal_event_id = null;
      record.sync_gcal = false;
      this._enqueue({ k: 'delete', eventId: ev, calendarId: record.gcal_calendar_id });
    }
    this._enqueue({ k: 'upsert', id: t.id });
  },

  // The tick of a closed day was undone.
  onOccurrenceUndone(snapshot, template) {
    if (!snapshot) return;
    const occDate = _todoScheduledDate(snapshot);
    if (snapshot.gcal_instance_of) {
      this._enqueue({ k: 'mark', seriesId: snapshot.gcal_instance_of, calendarId: snapshot.gcal_calendar_id, date: occDate, action: 'undone' });
      return;
    }
    if (!snapshot.gcal_event_id) return;
    if (template && template.sync_gcal) {
      if (template.gcal_event_id && template.gcal_event_id !== snapshot.gcal_event_id) {
        this._enqueue({ k: 'delete', eventId: template.gcal_event_id, calendarId: template.gcal_calendar_id });
      }
      template.gcal_event_id = snapshot.gcal_event_id;
      template.gcal_calendar_id = snapshot.gcal_calendar_id;
      snapshot.gcal_event_id = null;
      this._enqueue({ k: 'upsert', id: template.id, notify: false });
    } else if (!template) {
      this._enqueue({ k: 'upsert', id: snapshot.id });
    } else {
      this._enqueue({ k: 'delete', eventId: snapshot.gcal_event_id, calendarId: snapshot.gcal_calendar_id });
    }
  },

  // Non-repeating todo ticked or un-ticked: refresh the ✓ in its title.
  onTodoStateChanged(t) {
    if (!t || _isTodoRecurring(t) || !t.sync_gcal) return;
    if (!t.gcal_event_id && !this._hasPendingUpsert(t.id)) return;
    this._enqueue({ k: 'upsert', id: t.id, notify: false });
  },

  // "Edit only this day" of a repeating todo: hide that day in the series.
  onOccurrenceDetached(t, date) {
    if (!t || !t.gcal_event_id || !t.gcal_series_sig || !date) return;
    this._enqueue({ k: 'mark', seriesId: t.gcal_event_id, calendarId: t.gcal_calendar_id, date, action: 'cancel' });
  },

  startAutoImport() {
    if(this.importTimer)clearInterval(this.importTimer);
    this.importTimer=setInterval(()=>this.importEvents({silent:true}),10*60*1000);
  },

  async importEvents({silent=true, forceAuth=false} = {}) {
    if(this._suspended)return {created:0,updated:0};
    if(!this.enabled&&!_db._gcal_enabled)return {created:0,updated:0};
    const token = forceAuth ? await this.ensureToken() : await this.backgroundToken();
    if(!token){
      if(this._lastRefreshFatal){
        this._markDisconnected('اتصال Google Calendar منقضی یا لغو شده؛ یک‌بار «اتصال با گوگل» را بزن');
      }else if(!silent){
        this.setStatusUI('error','ارتباط با گوگل موقتاً برقرار نشد؛ دوباره تلاش می‌شود');
      }
      return {created:0,updated:0};
    }
    // local changes first, so Google never overwrites an edit that was not sent yet
    try { await this.flushQueue(); } catch (e) {}
    if(!silent)this.setStatusUI('syncing','در حال وارد کردن رویدادهای Google Calendar...');
    try{
      _todosInit();
      const calendarId = this.calendarId();
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || _appTimeZone();
      const now = new Date();
      const timeMin = new Date(now.getTime() - 183*24*60*60*1000).toISOString();
      const timeMax = new Date(now.getTime() + 548*24*60*60*1000).toISOString();
      const todayStart = _gcalDayBounds(_todayJalaliStr(), tz).from;
      let pageToken = '';
      let created = 0, updated = 0, removed = 0;
      const seen = new Set();
      do{
        // singleEvents=false: a repeating event comes once, with its rule
        const params = new URLSearchParams({
          singleEvents:'false',
          showDeleted:'false',
          maxResults:'2500',
          timeMin,
          timeMax,
          timeZone:tz,
          fields:'items(id,summary,description,start,end,updated,status,htmlLink,recurrence,recurringEventId),nextPageToken'
        });
        if(pageToken)params.set('pageToken',pageToken);
        const res = await this._bgFetch(`${this._eventsUrl(calendarId)}?${params.toString()}`);
        if(!res.ok){
          const msg = await this._googleError(res);
          throw new Error(res.status===403 && !/API/.test(msg)
            ? 'گوگل اجازهٔ خواندن این تقویم را نداد (کد 403)؛ «قطع» و دوباره «اتصال با گوگل» را بزن و Select all را تیک بزن'
            : msg);
        }
        const data = await res.json();
        for(const ev of (data.items||[])){
          if(!ev || !ev.id || ev.status==='cancelled' || ev.recurringEventId)continue;
          seen.add(ev.id);
          let next = null;
          if(Array.isArray(ev.recurrence) && ev.recurrence.length){
            next = await this._nextInstance(calendarId, ev.id, todayStart);
          }
          const result = this._upsertImportedTodo(ev, { calendarId, next });
          if(result==='created')created++;
          if(result==='updated')updated++;
        }
        pageToken = data.nextPageToken || '';
      }while(pageToken);
      removed = this._applyGoogleDeletions(calendarId, seen, timeMin, timeMax);
      _db._gcal_last_import_at = Date.now();
      _save();
      _syncToServer();
      if(!silent){
        const removedTxt = removed ? `، ${fa(removed)} حذف` : '';
        this.setStatusUI('ok',`وارد شد: ${fa(created)} جدید، ${fa(updated)} به‌روزرسانی${removedTxt}`);
        showToast(`Google Calendar وارد شد: ${fa(created)} جدید، ${fa(updated)} به‌روزرسانی${removedTxt}`,'success');
      }
      if(currentPage==='todolist')renderTodoList();
      return {created,updated,removed};
    }catch(e){
      if(!silent){
        this.setStatusUI('error',e.message);
        showToast('خطا در وارد کردن Google Calendar: '+e.message,'error');
      }
      return {created:0,updated:0,error:e};
    }
  },

  // next day (today or later) of a repeating Google event; null if it ended
  async _nextInstance(calendarId, eventId, fromIso) {
    const params = new URLSearchParams({ timeMin: fromIso, maxResults: '3', showDeleted: 'false', fields: 'items(id,start,end,status)' });
    const res = await this._bgFetch(this._eventsUrl(calendarId, '/' + encodeURIComponent(eventId) + '/instances?' + params.toString()));
    if (!res.ok) return null;
    const items = ((await res.json()).items || []).filter(x => x && x.status !== 'cancelled' && (x.start?.dateTime || x.start?.date));
    items.sort((a, b) => Date.parse(a.start.dateTime || a.start.date) - Date.parse(b.start.dateTime || b.start.date));
    return items[0] || null;
  },

  _eventDateToTodoFields(ev) {
    const startRaw = ev?.start?.dateTime || ev?.start?.date;
    if(!startRaw)return null;
    const isAllDay = !!ev.start.date;
    if(isAllDay){
      const [gy,gm,gd] = startRaw.split('-').map(Number);
      const [jy,jm,jd] = gregorianToJalali(gy,gm,gd);
      return {date_jalali:_formatJalali(jy,jm,jd), time:'', duration_min:0};
    }
    const startDate = new Date(startRaw);
    if(isNaN(startDate.getTime()))return null;
    const eventTz = ev.start.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || _appTimeZone();
    const p = _timeZoneParts(startDate,eventTz);
    const [jy,jm,jd] = gregorianToJalali(p.year,p.month,p.day);
    const time = String(p.hour).padStart(2,'0') + ':' + String(p.minute).padStart(2,'0');
    let durationMin = 30;
    if(ev.end?.dateTime){
      const endDate = new Date(ev.end.dateTime);
      if(!isNaN(endDate.getTime())){
        durationMin = Math.max(5,Math.round((endDate.getTime()-startDate.getTime())/60000));
      }
    }
    return {date_jalali:_formatJalali(jy,jm,jd), time, duration_min:durationMin};
  },

  _upsertImportedTodo(ev, { calendarId = this.calendarId(), next = null } = {}) {
    if(!ev||!ev.id||ev.status==='cancelled'||ev.recurringEventId)return null;
    const isSeries = Array.isArray(ev.recurrence) && ev.recurrence.length > 0;
    const mapped = isSeries ? _gcalRepeatFromRule(ev.recurrence, ev) : null;
    const fields = this._eventDateToTodoFields(isSeries && next ? next : ev);
    if(!fields)return null;
    const title = _gcalStripDone(ev.summary || '').trim() || 'بدون عنوان';
    const note = _gcalNoteWithLink(ev.description || '', ev.htmlLink || '');
    const nowIso = new Date().toISOString();
    const matches = (_db.todos||[]).filter(t =>
      t && (t.gcal_event_id === ev.id || t.gcal_import_id === ev.id) &&
      (!t.gcal_calendar_id || this._calId(t.gcal_calendar_id) === this._calId(calendarId))
    );
    // a closed day that owns this event (or any copy) is history: leave it
    if(matches.length && matches.every(t => t._snapshot || t._occurrence || (t.done && t.archived)))return 'unchanged';
    const existing = matches.find(t => !t._snapshot && !t._occurrence) || matches[0];
    if(existing){
      // repeating Google event without a Jalali equivalent: reopen it for the next day
      if(isSeries && !mapped && next && existing.done && _jalaliKey(fields.date_jalali) > _jalaliKey(_todoScheduledDate(existing) || '')){
        Object.assign(existing,{
          date_jalali:fields.date_jalali, scheduled_date:fields.date_jalali, scheduledDate:fields.date_jalali,
          time:fields.time, duration_min:fields.duration_min,
          done:false, done_at:null, completedAt:null, completed_at:null, archived:false, status:'pending',
          updated_at:nowIso,
        });
        return 'updated';
      }
      // unchanged in Google, or a local edit is still on its way: keep TeamPulse's version
      if(existing.gcal_updated && existing.gcal_updated === ev.updated)return 'unchanged';
      if(this._hasPendingUpsert(existing.id))return 'unchanged';
      if(isSeries && !next)return 'unchanged';
      const patch = {
        title,
        note,
        date_jalali:fields.date_jalali,
        scheduled_date:fields.date_jalali,
        scheduledDate:fields.date_jalali,
        time:fields.time,
        duration_min:fields.duration_min,
        sync_gcal:true,
        gcal_event_id:ev.id,
        gcal_import_id: existing.gcal_import_id || (existing.source==='google_calendar' ? ev.id : null),
        gcal_calendar_id:calendarId,
        gcal_updated:ev.updated || '',
        category:existing.category || 'general',
        priority:existing.priority || 'medium',
        updated_at:ev.updated || nowIso,
      };
      if(isSeries && mapped){
        patch.repeat = mapped.repeat;
        patch.weekdays = mapped.weekdays;
        patch.gcal_series_rrule = String(ev.recurrence.find(r => /^RRULE:/i.test(r)) || '');
        patch.gcal_series_sig = _gcalSeriesSig({ ...existing, ...patch });
        patch.gcal_series_start = _gcalSeriesStartJalali(ev) || fields.date_jalali;
        patch.gcal_series_allday = !!ev.start?.date;
      }else if(isSeries){
        patch.repeat = 'none';
        patch.weekdays = '';
        _gcalForgetSeries(patch, true);
      }else if(existing.source === 'google_calendar'){
        patch.repeat = 'none';
        patch.weekdays = '';
        _gcalForgetSeries(patch, true);
      }else if(existing.gcal_series_sig){
        // a TeamPulse series that is now a single event in Google
        patch.repeat = 'none';
        patch.weekdays = '';
        _gcalForgetSeries(patch, true);
      }
      // otherwise (e.g. Jalali monthly sent as one event) keep the TeamPulse rule
      Object.assign(existing, patch);
      return 'updated';
    }
    if(isSeries && !next)return null; // ended series: nothing to do
    const id = _allocateTodoId();
    const row = {
      id,
      title,
      note,
      date_jalali:fields.date_jalali,
      scheduled_date:fields.date_jalali,
      scheduledDate:fields.date_jalali,
      time:fields.time,
      duration_min:fields.duration_min,
      repeat: mapped ? mapped.repeat : 'none',
      weekdays: mapped ? mapped.weekdays : '',
      priority:'medium',
      category:'general',
      goal_id:null,
      remind_min:0,
      sync_gcal:true,
      gcal_event_id:ev.id,
      gcal_import_id:ev.id,
      gcal_calendar_id:calendarId,
      gcal_updated:ev.updated || '',
      done:false,
      done_at:null,
      archived:false,
      created_at:nowIso,
      updated_at:ev.updated || nowIso,
      source:'google_calendar',
    };
    if(mapped){
      row.gcal_series_rrule = String(ev.recurrence.find(r => /^RRULE:/i.test(r)) || '');
      row.gcal_series_sig = _gcalSeriesSig(row);
      row.gcal_series_start = _gcalSeriesStartJalali(ev) || fields.date_jalali;
      row.gcal_series_allday = !!ev.start?.date;
    }
    _db.todos.push(row);
    return 'created';
  },

  // Events deleted in Google: imported todos go away, TeamPulse todos are unlinked.
  _applyGoogleDeletions(calendarId, seen, timeMinIso, timeMaxIso) {
    const minKey = _jalaliKeyFromIso(timeMinIso);
    const maxKey = _jalaliKeyFromIso(timeMaxIso);
    const candidates = (_db.todos || []).filter(t => {
      if (!t || t.done || t.archived || t._snapshot || t._occurrence) return false;
      const evId = t.gcal_event_id || t.gcal_import_id;
      if (!evId || seen.has(evId)) return false;
      if (t.gcal_calendar_id && this._calId(t.gcal_calendar_id) !== this._calId(calendarId)) return false;
      if (!t.gcal_calendar_id && t.source !== 'google_calendar') return false;
      // only rows Google has confirmed before (never a todo still being sent)
      if (!t.gcal_updated && t.source !== 'google_calendar') return false;
      if (this._hasPendingUpsert(t.id)) return false;
      if (!_isTodoRecurring(t)) {
        const k = _jalaliKey(_todoScheduledDate(t) || '');
        if (!k || (minKey && k < minKey) || (maxKey && k > maxKey)) return false;
      }
      return true;
    });
    // an empty answer with many linked todos looks like a Google hiccup, not a cleanup
    if (!seen.size && candidates.length > 3) return 0;
    let removed = 0;
    const gone = [];
    candidates.forEach(t => {
      if (t.source === 'google_calendar') {
        gone.push(t.id);
      } else {
        t.gcal_event_id = null;
        t.gcal_import_id = null;
        t.sync_gcal = false;
        _gcalForgetSeries(t);
        t.updated_at = new Date().toISOString();
      }
      removed++;
    });
    if (gone.length) {
      _rememberDeletedTodos(gone);
      const goneSet = new Set(gone.map(String));
      _db.todos = _db.todos.filter(x => !goneSet.has(String(x.id)));
    }
    return removed;
  },

  _buildEventBody(t, { seriesStart = null } = {}) {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Tehran';
    const pad = n => String(n).padStart(2,'0');
    const parts = _jalaliParse(seriesStart || t.date_jalali);
    const [gy,gm,gd] = jalaliToGregorian(parts[0],parts[1],parts[2]);
    let start, end;
    if (t.time) {
      const [hh,mm] = t.time.split(':').map(Number);
      const startDate = _zonedWallTimeToLocalDate(gy, gm, gd, hh, mm, 0, tz);
      const durationMin = _todoDurationMinutes(t) || 30;
      const endParts = _timeZoneParts(new Date(startDate.getTime() + durationMin*60000), tz);
      const startIso = `${gy}-${pad(gm)}-${pad(gd)}T${pad(hh)}:${pad(mm)}:00`;
      const endIso = `${endParts.year}-${pad(endParts.month)}-${pad(endParts.day)}T${pad(endParts.hour)}:${pad(endParts.minute)}:00`;
      start = {dateTime: startIso, timeZone: tz};
      end = {dateTime: endIso, timeZone: tz};
    } else {
      const dateStr = `${gy}-${pad(gm)}-${pad(gd)}`;
      const endDateObj = new Date(Date.UTC(gy, gm-1, gd+1));
      const endStr = `${endDateObj.getUTCFullYear()}-${pad(endDateObj.getUTCMonth()+1)}-${pad(endDateObj.getUTCDate())}`;
      start = {date: dateStr};
      end = {date: endStr};
    }
    const title = String(t.title || '');
    const summary = t.done ? _gcalDoneTitle(title) : title;
    const body = { summary, description: _gcalCleanNote(t.note || ''), start, end };
    if (t.remind_min>0) {
      body.reminders = { useDefault:false, overrides:[{method:'popup', minutes:t.remind_min}] };
    }
    return body;
  },

