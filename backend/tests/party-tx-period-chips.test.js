const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('path');

const root = path.resolve(__dirname, '../..');
const finance = fs.readFileSync(path.join(root, 'app-finance.js'), 'utf8');

test('every party tx period chip calls setPartyTxPeriod with a plain value, and the change is painted', () => {
  // tp-inline-bind.js فقط صدا زدن تابع با مقدار ساده را اجرا می‌کند؛ شرط یا ${} داخل onclick دکمه را بی‌اثر می‌کند
  for (const period of ['all', 'week', 'this_month', 'last_month', 'year', 'custom']) {
    assert.ok(finance.includes(`onclick="setPartyTxPeriod('${period}')"`), period);
  }
  const start = finance.indexOf('function setPartyTxPeriod(period) {');
  const body = finance.slice(start, finance.indexOf('\n}\n', start));
  assert.match(body, /view\.period = period;/);
  assert.match(body, /_rerenderPartyTxModal\(\);/);
});