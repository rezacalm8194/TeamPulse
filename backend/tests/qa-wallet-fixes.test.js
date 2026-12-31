'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadWalletHelpers() {
  const src = read('app.js');
  const start = src.indexOf('const _WALLET_MIN_TOMAN = 10000;');
  const end = src.indexOf('function openWalletPanel() {', start);
  assert.ok(start > 0 && end > start, 'wallet helpers block not found');
  const ctx = {
    fmt: n => Number(n).toLocaleString('en-US'),
    window: {},
    document: { getElementById: () => null },
    _formatCardNumber: d => d.replace(/(.{4})/g, '$1-').replace(/-$/, ''),
    copyToClipboard: (txt, msg) => { ctx.copied = [txt, msg]; },
    showToast: (msg, type) => { ctx.toast = [msg, type]; },
  };
  vm.runInNewContext(
    src.slice(start, end) + '; this.parseToman = _parseWalletTomanAmount; this.parseUsd = _parseWalletUsdAmount; this.copyCard = _walletCopyCardNumber;',
    ctx
  );
  return ctx;
}

test('WAL-01 & WAL-04: _parseWalletUsdAmount handles Persian decimal U+066B and rejects negative/comma/scientific/huge', () => {
  const { parseUsd } = loadWalletHelpers();

  // Valid decimals: Latin dot, Persian digits + dot, Persian digits + Persian decimal (U+066B)
  assert.equal(parseUsd('12.5').ok, true);
  assert.equal(parseUsd('12.5').value, 12.5);
  assert.equal(parseUsd('۱۲.۵').ok, true);
  assert.equal(parseUsd('۱۲.۵').value, 12.5);
  assert.equal(parseUsd('۱۲٫۵').ok, true);
  assert.equal(parseUsd('۱۲٫۵').value, 12.5); // 12.5 * 310000 = 3,875,000 (NOT 38,750,000!)
  assert.equal(parseUsd('1.234567').value, 1.234567);

  // Invalid inputs must be rejected, NEVER silently mutated
  for (const bad of ['-5', '−5', '5,5', '1e2', '123456789012345678', '5001', 'abc']) {
    const r = parseUsd(bad);
    assert.equal(r.ok, false, `expected reject for ${bad}`);
    assert.ok(r.error.length > 0, `expected error message for ${bad}`);
  }
});

test('WAL-02 & WAL-04: _parseWalletTomanAmount rejects negative, scientific, decimals, bad commas, and overflow', () => {
  const { parseToman } = loadWalletHelpers();

  for (const [good, expected] of [
    ['10000', 10000],
    ['10001', 10001],
    ['50000', 50000],
    ['۵۰٬۰۰۰', 50000],
    ['50,000', 50000],
    ['25 000', 25000],
    ['10000000', 10000000],
  ]) {
    const r = parseToman(good);
    assert.equal(r.ok, true, `expected ok for ${good}`);
    assert.equal(r.value, expected);
  }

  for (const bad of ['-50000', '-۱۰۰۰۰', '−۱۰۰۰۰', '10000,5', '1e5', '10000.5', '9999', '10000001', '999999999999999999', '0', 'abc']) {
    const r = parseToman(bad);
    assert.equal(r.ok, false, `expected reject for ${bad}`);
    assert.ok(r.error.length > 0, `expected error message for ${bad}`);
  }
});

test('WAL-03: card copy refuses loading/empty text and GET /api/wallet returns card_number for all users', () => {
  const ctx = loadWalletHelpers();
  ctx.window._walletCardNumber = '';
  ctx.copyCard();
  assert.equal(ctx.copied, undefined);
  assert.equal(ctx.toast[1], 'error');

  ctx.window._walletCardNumber = '6037991122334455';
  ctx.copyCard();
  assert.equal(ctx.copied[0], '6037-9911-2233-4455');

  const route = read('backend/routes/wallet.js');
  assert.match(route, /card_number:\s*cardNumber/);
});

test('WAL-05: BalePay input clears stale validation errors on edit and USDT shows 1 USD minimum upfront', () => {
  const app = read('app.js');
  assert.match(app, /id="wallet-bale-amount"[^>]*oninput="_walletBaleOnInput\(\)"/);
  assert.match(app, /delete st\.dataset\.validationError/);
  assert.match(app, /حداقل ۱ دلار/);
});
