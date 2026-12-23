'use strict';

// Many users share one address: an office Wi-Fi, a mobile operator, or a reverse proxy. Counting
// requests by address locked all of them together, so a signed-in request counts against its own
// user and only anonymous requests count against the address.

const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { verify } = require('./jwt');

const MINUTE = 60 * 1000;

function bearerToken(req) {
  const header = req.headers?.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice(7);
  // sendBeacon puts the token in the body; middleware/auth.js reads and removes it later.
  return req.method === 'POST' && typeof req.body?.token === 'string' ? req.body.token : '';
}

// Only a token signed by this server names a user. A made-up one still counts by address, so it
// cannot be used to get a fresh limit.
function requestKey(req) {
  if (req._rateLimitKey) return req._rateLimitKey;
  let key = '';
  const token = bearerToken(req);
  if (token) {
    try { key = 'user:' + verify(token).id; } catch (_) { /* expired or invalid: by address */ }
  }
  req._rateLimitKey = key || 'ip:' + ipKeyGenerator(req.ip || '');
  return req._rateLimitKey;
}

function limiter({ minutes = 15, max, error, ...options }) {
  return rateLimit({
    windowMs: minutes * MINUTE,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: requestKey,
    ...(error ? { message: { error } } : {}),
    ...options,
  });
}

// Before sign-in there is no user yet. Only failed tries are counted, so a whole office can sign in
// from one address while password guessing stays limited.
function failedTriesLimiter(options) {
  return limiter({
    ...options,
    keyGenerator: req => 'ip:' + ipKeyGenerator(req.ip || ''),
    skipSuccessfulRequests: true,
  });
}

module.exports = { limiter, failedTriesLimiter, requestKey };
