const router = require('express').Router();
const auth = require('../middleware/auth');
const db = require('../config/database');
const { logger } = require('../utils/logger');
const { createTravelService, createTravelConfig, createUsageStore } = require('../utils/travelTime');

const usage = createUsageStore(db);
const config = createTravelConfig(db);
let lastError = null;
const service = createTravelService({
  usage, apiKey: config.apiKey, monthlyCap: config.monthlyCap,
  onGoogleError: info => { lastError = info; logger.warn('travel_google_failed', info); },
});
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  next();
}
const overview = () => ({ key_ok: !!config.apiKey(), monthly_cap: config.monthlyCap(), calls: usage.get(new Date().toISOString().slice(0, 7)) });
router.get('/config', auth, adminOnly, (req, res) => res.json(overview()));
router.put('/config', auth, adminOnly, (req, res) => {
  try {
    config.save({ key: req.body?.key, clear: req.body?.clear === true, cap: req.body?.monthly_cap });
    res.json(overview());
  } catch (error) {
    if (!error.status) logger.error('travel_config_failed', { requestId: req.requestId, error: error.message });
    res.status(error.status || 500).json({ error: error.status ? error.message : 'travel_failed' });
  }
});
// یک مسیر ثابت در دبی؛ نشان می‌دهد کلید کار می‌کند و سرور به گوگل می‌رسد
router.post('/config/test', auth, adminOnly, async (req, res) => {
  lastError = null;
  try {
    const result = await service.estimateTravel({ userId: 'admin-test', from: '25.0805,55.1403', to: '25.1972,55.2744' });
    res.json({ ...overview(), source: result.source, min: result.min, detail: lastError });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : 'travel_failed' });
  }
});

router.post('/estimate', auth, async (req, res) => {
  try {
    const { from, to, arrive_at: arriveAt } = req.body || {};
    if (typeof from !== 'string' || typeof to !== 'string') return res.status(400).json({ error: 'invalid_place' });
    res.json(await service.estimateTravel({ userId: String(req.user.id), from, to, arriveAt: Date.parse(arriveAt) || null }));
  } catch (error) {
    if (!error.status) logger.error('travel_failed', { requestId: req.requestId, error: error.message });
    res.status(error.status || 500).json({ error: error.status ? error.message : 'travel_failed' });
  }
});

module.exports = router;
