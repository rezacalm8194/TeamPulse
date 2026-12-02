'use strict';

// ورود با گوگل: بررسی id_token و اتصال به حساب موجود فقط با رمز همان حساب.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fetchGoogleIdentity } = require('../utils/googleLogin');

const enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function fakeFetch(claims, { ok = true, error } = {}) {
  return async (url, opts) => {
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    const b = new URLSearchParams(opts.body);
    assert.equal(b.get('client_secret'), 'sec');
    assert.equal(b.get('code_verifier'), 'ver');
    return { ok, json: async () => (ok ? { id_token: 'h.' + enc(claims) + '.s' } : { error }) };
  };
}
const base = { code: 'c', redirectUri: 'https://teampulse.ir/oauth_callback.html', codeVerifier: 'ver', clientId: 'cid', clientSecret: 'sec', allowedRedirect: u => u.startsWith('https://teampulse.ir/') };
const good = { iss: 'https://accounts.google.com', aud: 'cid', exp: Math.floor(Date.now() / 1000) + 300, sub: '123', email: 'A@Gmail.com', email_verified: true, name: 'Ali' };

test('valid id_token gives sub, lower-cased email and name', async () => {
  const id = await fetchGoogleIdentity({ ...base, fetchImpl: fakeFetch(good) });
  assert.deepEqual(id, { sub: '123', email: 'a@gmail.com', name: 'Ali' });
});

test('rejects wrong audience, issuer, expired token, unverified email, bad redirect, missing secret', async () => {
  const bad = async (claims, code, extra = {}) => assert.rejects(fetchGoogleIdentity({ ...base, fetchImpl: fakeFetch(claims), ...extra }), e => e.code === code);
  await bad({ ...good, aud: 'other' }, 'bad_audience');
  await bad({ ...good, iss: 'https://evil.com' }, 'bad_issuer');
  await bad({ ...good, exp: 1 }, 'expired_id_token');
  await bad({ ...good, email_verified: false }, 'email_not_verified');
  await bad(good, 'invalid_redirect_uri', { redirectUri: 'https://evil.com/oauth_callback.html' });
  await bad(good, 'google_oauth_not_configured', { clientSecret: '' });
  await assert.rejects(fetchGoogleIdentity({ ...base, fetchImpl: fakeFetch(null, { ok: false, error: 'invalid_grant' }) }), e => e.code === 'invalid_grant');
});

test('routes: existing email needs the account password; oauth callback accepts glogin state', () => {
  const auth = fs.readFileSync(path.join(__dirname, '..', 'routes', 'auth.js'), 'utf8');
  assert.ok(auth.includes("router.post('/google'"));
  assert.ok(auth.includes("router.post('/google/link'"));
  assert.match(auth, /link_required: true/);
  assert.match(auth, /bcrypt\.compare\(String\(req\.body\.password \|\| ''\), user\.password\)/);
  const cb = fs.readFileSync(path.join(__dirname, '..', '..', 'oauth_callback.js'), 'utf8');
  assert.match(cb, /\(gcal\|gdrive\|glogin\)_/);
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'app.js'), 'utf8');
  assert.match(app, /scope: 'openid email profile'/);
  assert.match(app, /function _doGoogleLink\(\)/);
});

test('oauth_callback.js is versioned past the cached pre-Google-login copy', () => {
  // ?v=tp402 is served immutable for a year; browsers kept the old callback that rejected "glogin_" states.
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'oauth_callback.html'), 'utf8');
  assert.match(html, /oauth_callback\.js\?v=/);
  assert.doesNotMatch(html, /oauth_callback\.js\?v=tp402/);
});
