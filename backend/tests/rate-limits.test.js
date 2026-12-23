process.env.JWT_SECRET = process.env.JWT_SECRET || 'rate-limit-test-secret-rate-limit-test';
const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const { sign } = require('../utils/jwt');
const { limiter, failedTriesLimiter } = require('../utils/rateLimits');

async function withApp(setup, run) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  setup(app);
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const call = async (path, { token, ip = '5.5.5.5', body, method = 'POST' } = {}) => (await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: method === 'POST' ? JSON.stringify(body || {}) : undefined,
  })).status;
  try { await run(call); } finally { server.close(); }
}
const ok = (req, res) => res.json({ ok: true });

test('users on one address do not use up each other\'s limit', () => withApp(app => {
  app.use('/api', limiter({ max: 3 }), ok);
}, async call => {
  const a = sign({ id: 'a' }), b = sign({ id: 'b' });
  for (let i = 0; i < 3; i++) assert.equal(await call('/api/x', { token: a }), 200);
  assert.equal(await call('/api/x', { token: a }), 429);
  assert.equal(await call('/api/x', { token: b }), 200);
  assert.equal(await call('/api/x', { token: a, ip: '6.6.6.6' }), 429, 'the limit follows the user to another network');
  assert.equal(await call('/api/x', { token: sign({ id: 'a' }) }), 429, 'a new token of the same user shares it');
  assert.equal(await call('/api/x', { body: { token: a } }), 429, 'sendBeacon token in the body');
}));

test('made-up tokens and anonymous requests still count by address', () => withApp(app => {
  app.use('/api', limiter({ max: 3 }), ok);
}, async call => {
  for (let i = 0; i < 3; i++) assert.equal(await call('/api/x', { token: 'fake' + i }), 200);
  assert.equal(await call('/api/x', { token: 'fake9' }), 429);
  assert.equal(await call('/api/x'), 429);
  assert.equal(await call('/api/x', { ip: '6.6.6.6' }), 200);
}));

test('successful sign-ins are free, failed ones are limited', () => withApp(app => {
  app.use('/login', failedTriesLimiter({ max: 3, error: 'too_many_login_attempts' }));
  app.post('/login', (req, res) => req.body.good ? res.json({}) : res.status(401).json({}));
}, async call => {
  for (let i = 0; i < 10; i++) assert.equal(await call('/login', { body: { good: 1 } }), 200);
  for (let i = 0; i < 3; i++) assert.equal(await call('/login', { token: sign({ id: 'u' + i }) }), 401);
  assert.equal(await call('/login', { body: { good: 1 }, token: sign({ id: 'z' }) }), 429, 'a token does not reset the guess limit');
  assert.equal(await call('/login', { ip: '6.6.6.6' }), 401);
}));
