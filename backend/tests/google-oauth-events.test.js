// ۱۴۰۵/۰۹/۲۰ — تاریخچه‌ی وصل/قطع شدن گوگل: علت قطع شدن دیگر حدس زده نمی‌شود.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ev = require('../utils/googleOauthEvents');

test('records connect, revoke and disconnect; newest first; keeps the last 50', () => {
  const db = new DatabaseSync(':memory:');
  ev.recordGoogleOauthEvent({ accountId: 'f', service: 'calendar', event: 'connected', email: 'f@gmail.com' }, db);
  ev.recordGoogleOauthEvent({ accountId: 'f', service: 'calendar', event: 'revoked', reason: 'invalid_grant: Token has been expired or revoked.' }, db);
  assert.equal(ev.lastGoogleOauthEvent('f', 'calendar', db).event, 'revoked');
  ev.recordGoogleOauthEvent({ accountId: 'f', service: 'calendar', event: 'undecryptable' }, db);
  ev.recordGoogleOauthEvent({ accountId: 'f', service: 'calendar', event: 'undecryptable' }, db);
  assert.equal(ev.listGoogleOauthEvents('f', {}, db).filter(e => e.event === 'undecryptable').length, 1, 'undecryptable logged once');
  for (let i = 0; i < 60; i++) ev.recordGoogleOauthEvent({ accountId: 'f', service: 'drive', event: 'connected' }, db);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM google_oauth_events WHERE account_id=?').get('f').n, 50);
  assert.equal(ev.lastGoogleOauthEvent('other', 'calendar', db), null);
});

test('every place that removes a Google connection leaves a record', () => {
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  for (const f of ['utils/googleCalendarOauth.js', 'utils/googleDriveOauth.js']) {
    const s = read(f);
    assert.match(s, /event: 'revoked'/, f);
    assert.match(s, /event: 'connected'/, f);
  }
  const routes = read('routes/google.js');
  assert.equal((routes.match(/event: 'disconnected'/g) || []).length, 2);
  assert.match(routes, /lost: st\.connected \? null : lostInfo\(accountId, 'calendar'\)/);
  assert.match(read('routes/admin.js'), /listGoogleOauthEvents/);
});

test('the disconnect button asks first; a lost calendar shows a clear banner', () => {
  const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8');
  const ui = app.slice(app.indexOf('async function gcalConnectUI('), app.indexOf('async function gcalSelectCalendarUI('));
  assert.ok(ui.indexOf('tpConfirm(') >= 0 && ui.indexOf('tpConfirm(') < ui.indexOf('_gcal.disconnect()'));
  assert.match(app, /function _tpGcalLostBanner\(lost\)/);
  assert.match(app, /_markDisconnected\(message\) \{\n    try \{ setTimeout\(\(\) => _tpGcalLostBanner\(this\._lost\)/);
});

test('a connection without the "create events" permission is detected', () => {
  const src = fs.readFileSync(path.join(__dirname, '../utils/googleCalendarOauth.js'), 'utf8');
  const start = src.indexOf('function scopeCanWriteEvents(');
  const fn = new Function(src.slice(start, src.indexOf('\n}\n', start) + 2) + '; return scopeCanWriteEvents;')();
  assert.equal(fn('https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly'), true);
  assert.equal(fn('https://www.googleapis.com/auth/calendar'), true);
  assert.equal(fn('https://www.googleapis.com/auth/calendar.calendarlist.readonly'), false);
  assert.equal(fn('https://www.googleapis.com/auth/calendar.events.readonly'), false);
  const sync = fs.readFileSync(path.join(__dirname, '../utils/teamGcalSync.js'), 'utf8');
  assert.match(sync, /owner_no_write_scope/);
});
