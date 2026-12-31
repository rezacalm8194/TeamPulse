const crypto = require('crypto');
const router = require('express').Router();
const db = require('../config/database');
const auth = require('../middleware/auth');
const baleCore = require('../utils/balePayCore');
const { decryptSecret } = require('../utils/secretBox');

const MIN_CHARGE_AMOUNT = 10000;
const MAX_CHARGE_AMOUNT = 50000000;
const DEFAULT_USDT_TRC20_ADDRESS = 'TRfuAL2iV3i6ahndZfMUF7JeiEk21TcRfS';
const DEFAULT_USD_RATE_TOMAN = 90000;

function ensureWalletTables() {
  db.prepare(`
    CREATE TABLE IF NOT EXISTS user_wallets (
      account_id TEXT PRIMARY KEY,
      balance REAL DEFAULT 0,
      daily_cost REAL DEFAULT 1000,
      gift_given INTEGER DEFAULT 0,
      last_charge_check INTEGER,
      created_at INTEGER DEFAULT (strftime('%s','now')),
      updated_at INTEGER DEFAULT (strftime('%s','now')),
      FOREIGN KEY (account_id) REFERENCES accounts(id)
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      type TEXT NOT NULL,
      amount REAL NOT NULL,
      description TEXT,
      created_at INTEGER DEFAULT (strftime('%s','now')),
      FOREIGN KEY (account_id) REFERENCES accounts(id)
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS wallet_charge_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      amount REAL NOT NULL,
      receipt_text TEXT,
      status TEXT DEFAULT 'pending',
      created_at INTEGER DEFAULT (strftime('%s','now')),
      updated_at INTEGER DEFAULT (strftime('%s','now')),
      FOREIGN KEY (account_id) REFERENCES accounts(id)
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS wallet_bale_topups (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      amount_toman INTEGER NOT NULL,
      amount_rial INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      bale_invoice_ref TEXT NOT NULL DEFAULT '',
      provider_charge_id TEXT NOT NULL DEFAULT '',
      telegram_charge_id TEXT NOT NULL DEFAULT '',
      paid_at INTEGER,
      created_at INTEGER DEFAULT (strftime('%s','now')),
      updated_at INTEGER DEFAULT (strftime('%s','now')),
      FOREIGN KEY (account_id) REFERENCES accounts(id)
    )
  `).run();
}

function getAdminSettings() {
  try {
    const row = db.prepare("SELECT data FROM user_data WHERE account_id='__admin_settings__'").get();
    const parsed = row ? JSON.parse(row.data) : {};
    return {
      ...parsed,
      bale_bot_token: decryptSecret(parsed.bale_bot_token),
      bale_provider_token: decryptSecret(parsed.bale_provider_token),
    };
  } catch {
    return {};
  }
}

// توکن پلتفرم برای شارژ کیف پول: اول تنظیمات ادمین، بعد env، بعد حالت تست
function getPlatformBaleCreds() {
  const settings = getAdminSettings();
  const botToken = String(
    settings.bale_bot_token ||
    process.env.BALE_PLATFORM_BOT_TOKEN ||
    process.env.BALE_BOT_TOKEN ||
    ''
  ).trim();
  const providerToken = String(
    settings.bale_provider_token ||
    process.env.BALE_PLATFORM_PROVIDER_TOKEN ||
    process.env.BALE_PROVIDER_TOKEN ||
    baleCore.TEST_PROVIDER_TOKEN
  ).trim() || baleCore.TEST_PROVIDER_TOKEN;
  return {
    bot_token: botToken,
    provider_token: providerToken,
    test_mode: providerToken === baleCore.TEST_PROVIDER_TOKEN,
  };
}

function ensureWallet(accountId) {
  ensureWalletTables();
  let wallet = db.prepare('SELECT * FROM user_wallets WHERE account_id=?').get(accountId);
  if (wallet) return wallet;

  const settings = getAdminSettings();
  const dailyCost = Number(settings.daily_cost || 1000);
  const now = Math.floor(Date.now() / 1000);

  db.prepare(`
    INSERT INTO user_wallets (account_id, balance, daily_cost, gift_given, last_charge_check, created_at, updated_at)
    VALUES (?, 0, ?, 1, ?, ?, ?)
  `).run(accountId, dailyCost, now, now, now);

  return db.prepare('SELECT * FROM user_wallets WHERE account_id=?').get(accountId);
}

function creditWalletBaleTopup(topup, successfulPayment) {
  const now = Math.floor(Date.now() / 1000);
  const amountToman = Number(topup.amount_toman || 0);
  const tx = db.transaction(() => {
    ensureWallet(topup.account_id);
    db.prepare('UPDATE user_wallets SET balance=balance+?, updated_at=? WHERE account_id=?')
      .run(amountToman, now, topup.account_id);
    try {
      db.prepare(`
        INSERT INTO wallet_transactions (id, account_id, type, amount, description, created_at)
        VALUES (?, ?, 'charge_bale', ?, ?, ?)
      `).run(
        crypto.randomUUID(),
        topup.account_id,
        amountToman,
        `شارژ با بله‌پی · ${topup.id}`,
        now
      );
    } catch (e) {
      // جدول قدیمی بدون ستون جدید نیست؛ خطای تکراری id را نادیده نگیر
      throw e;
    }
    db.prepare(`
      UPDATE wallet_bale_topups
      SET status='paid', provider_charge_id=?, telegram_charge_id=?, paid_at=?, updated_at=?
      WHERE id=?
    `).run(
      String(successfulPayment?.provider_payment_charge_id || ''),
      String(successfulPayment?.telegram_payment_charge_id || ''),
      now,
      now,
      topup.id
    );
  });
  tx();
  return db.prepare('SELECT * FROM wallet_bale_topups WHERE id=?').get(topup.id);
}

router.get('/', auth, (req, res) => {
  try {
    const wallet = ensureWallet(req.user.id);
    const transactions = db.prepare(`
      SELECT id, type, amount, description, created_at
      FROM wallet_transactions
      WHERE account_id=?
      ORDER BY created_at DESC
      LIMIT 50
    `).all(req.user.id);

    const creds = getPlatformBaleCreds();
    const adminCfg = getAdminSettings();
    const usdtAddr = String(adminCfg.usdt_trc20_address ?? DEFAULT_USDT_TRC20_ADDRESS).trim();
    const usdRate = Math.max(1000, Number(adminCfg.usd_rate_toman || DEFAULT_USD_RATE_TOMAN));
    const cardNumber = String(adminCfg.card_number || '').replace(/\D/g, '');
    res.json({
      balance: wallet.balance || 0,
      daily_cost: wallet.daily_cost || 1000,
      transactions,
      card_number: cardNumber,
      limits: { min_toman: MIN_CHARGE_AMOUNT, max_toman: MAX_CHARGE_AMOUNT },
      bale_pay: { enabled: !!creds.bot_token, test_mode: creds.test_mode },
      usdt_pay: { enabled: !!usdtAddr, address: usdtAddr, network: 'TRC20', usd_rate: usdRate },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/charge-request', auth, (req, res) => {
  try {
    ensureWallet(req.user.id);
    const amount = Number(req.body.amount);
    const receiptText = String(req.body.receipt_text || '').trim();
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount < MIN_CHARGE_AMOUNT) {
      return res.status(400).json({ error: 'minimum amount is 10000' });
    }
    if (amount > MAX_CHARGE_AMOUNT) {
      return res.status(400).json({ error: `maximum amount is ${MAX_CHARGE_AMOUNT}` });
    }

    const now = Math.floor(Date.now() / 1000);
    const info = db.prepare(`
      INSERT INTO wallet_charge_requests (id, account_id, amount, receipt_text, status, created_at, updated_at)
      VALUES (NULL, ?, ?, ?, 'pending', ?, ?)
    `).run(req.user.id, amount, receiptText, now, now);
    const id = Number(info.lastInsertRowid);

    res.status(201).json({
      success: true,
      request: { id, amount, receipt_text: receiptText, status: 'pending', created_at: now },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── شارژ آنی کیف پول با بله‌پی ──────────────────────────────────────────────
router.post('/bale-topup', auth, async (req, res) => {
  try {
    ensureWalletTables();
    ensureWallet(req.user.id);
    const rawAmount = Number(req.body?.amount ?? req.body?.amount_toman);
    if (!Number.isFinite(rawAmount) || !Number.isInteger(rawAmount) || rawAmount <= 0) {
      return res.status(400).json({ error: 'invalid_amount' });
    }
    const amountToman = rawAmount;
    const amountRial = baleCore.tomanToRial(amountToman);
    if (!amountRial) return res.status(400).json({ error: 'invalid_amount' });
    if (amountToman < MIN_CHARGE_AMOUNT) {
      return res.status(400).json({ error: 'minimum amount is 10000' });
    }
    if (amountToman > MAX_CHARGE_AMOUNT) {
      return res.status(400).json({ error: `maximum amount is ${MAX_CHARGE_AMOUNT}` });
    }

    const creds = getPlatformBaleCreds();
    if (!creds.bot_token) {
      return res.status(400).json({
        error: 'bale_not_configured',
        message: 'درگاه بله‌پی هنوز فعال نشده است. لطفاً از کارت‌به‌کارت استفاده کنید.',
      });
    }

    const id = 'wp_' + crypto.randomBytes(8).toString('hex');
    const title = 'شارژ کیف پول';
    const description = `شارژ کیف پول TeamPulse به مبلغ ${amountToman.toLocaleString('fa-IR')} تومان`;
    const prices = JSON.stringify([{ label: title.slice(0, 32), amount: amountRial }]);

    let baleRef = '';
    let invoiceRaw = null;
    try {
      const result = await baleCore.baleApi(creds.bot_token, 'createInvoiceLink', {
        title,
        description,
        payload: id,
        provider_token: creds.provider_token,
        prices,
      });
      invoiceRaw = result;
      if (typeof result === 'string') baleRef = result;
      else if (result && typeof result === 'object') {
        baleRef = String(result.url || result.link || result.invoice_link || result.invoiceLink || '');
      } else baleRef = String(result || '');
    } catch (e) {
      return res.status(400).json({ error: 'create_invoice_failed', message: e.message });
    }
    try {
      const rawPreview = typeof invoiceRaw === 'string'
        ? invoiceRaw.slice(0, 80)
        : String(JSON.stringify(invoiceRaw)).slice(0, 300);
      console.warn(`[wallet-bale] invoice kind=${typeof invoiceRaw} ref=${String(baleRef || '').slice(0, 80)} raw=${rawPreview} test=${creds.test_mode}`);
    } catch (e) {}
    if (!/^https?:\/\//i.test(baleRef)) {
      // بله در حالت واقعی به جای لینک وب، شناسهٔ invoice_id=... (مخصوص مینی‌اپ) برمی‌گرداند؛
      // برای پرداخت از مرورگر، لینک شروع بازو را می‌سازیم تا وب‌هوک فوراً sendInvoice بفرستد.
      let botUsername = '';
      try {
        const me = await baleCore.baleApi(creds.bot_token, 'getMe', {});
        botUsername = String(me?.username || '').replace(/^@/, '').trim();
      } catch {}
      if (!botUsername) {
        return res.status(400).json({
          error: 'create_invoice_failed',
          message: 'نام کاربری بازوی بله دریافت نشد. توکن بازو را بررسی کنید.',
        });
      }
      baleRef = `https://ble.ir/${encodeURIComponent(botUsername)}?start=topup_${id}`;
    }

    const now = Math.floor(Date.now() / 1000);
    db.prepare(`
      INSERT INTO wallet_bale_topups
        (id, account_id, amount_toman, amount_rial, status, bale_invoice_ref, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)
    `).run(id, req.user.id, amountToman, amountRial, baleRef, now, now);

    const shareUrl = baleRef;

    res.json({
      id,
      shareUrl,
      baleRef,
      amount_toman: amountToman,
      amount_rial: amountRial,
      status: 'pending',
      test_mode: creds.test_mode,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/bale-topup/:id', auth, (req, res) => {
  try {
    ensureWalletTables();
    const row = db.prepare('SELECT * FROM wallet_bale_topups WHERE id=?').get(req.params.id);
    if (!row || row.account_id !== req.user.id) return res.status(404).json({ error: 'not_found' });
    const wallet = ensureWallet(req.user.id);
    res.json({
      id: row.id,
      status: row.status,
      amount_toman: row.amount_toman,
      bale_invoice_ref: row.bale_invoice_ref,
      paid_at: row.paid_at,
      balance: wallet.balance || 0,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ثبت وب‌هوک بازوی پلتفرم (فقط ادمین) — ربات کیف پول باید جدا از ربات فروش باشد
router.post('/bale-webhook/register', auth, async (req, res) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    ensureWalletTables();
    const creds = getPlatformBaleCreds();
    if (!creds.bot_token) return res.status(400).json({ error: 'bale_not_configured' });
    const secretToken = baleCore.platformWebhookSecret();
    if (!secretToken) {
      return res.status(400).json({ error: 'webhook_failed', message: 'webhook secret is not configured' });
    }
    // بله پارامتر secret_token تلگرام را پشتیبانی نمی‌کند و هدر ارسال نمی‌کند؛
    // پس کلید محرمانه را در خود مسیر URL وب‌هوک قرار می‌دهیم تا هم امن باشد و هم در بله کار کند.
    const url = `${baleCore.publicBaseUrl(req)}/api/wallet/bale-webhook/${encodeURIComponent(secretToken)}`;
    if (!/^https:\/\//i.test(url)) {
      return res.status(400).json({
        error: 'webhook_failed',
        message: 'آدرس وب‌هوک باید https باشد. PUBLIC_BASE_URL را روی سرور تنظیم کنید.',
        url,
      });
    }
    await baleCore.baleApi(creds.bot_token, 'setWebhook', { url });
    res.json({ ok: true, url: `${baleCore.publicBaseUrl(req)}/api/wallet/bale-webhook/***`, test_mode: creds.test_mode });
  } catch (e) {
    res.status(400).json({ error: 'webhook_failed', message: e.message || String(e) });
  }
});

// وب‌هوک پلتفرم برای شارژ کیف پول — کلید محرمانه در مسیر URL (برای بله) یا در هدر
async function handleWalletBaleWebhook(req, res) {
  try {
    ensureWalletTables();
    const creds = getPlatformBaleCreds();
    if (!creds.bot_token) return res.sendStatus(200);
    const providedSecret = String(req.params?.secret || '').trim() || baleCore.webhookSecretFromRequest(req);
    if (!baleCore.verifyWebhookSecret(
      baleCore.platformWebhookSecret(),
      providedSecret
    )) {
      return res.sendStatus(401);
    }
    const update = req.body || {};

    if (update.pre_checkout_query) {
      const q = update.pre_checkout_query;
      const payload = String(q.invoice_payload || '');
      const topup = db.prepare('SELECT * FROM wallet_bale_topups WHERE id=?').get(payload);
      const ok = !!(topup && topup.status === 'pending' && Number(q.total_amount) === Number(topup.amount_rial));
      try {
        await baleCore.baleApi(creds.bot_token, 'answerPreCheckoutQuery', {
          pre_checkout_query_id: q.id,
          ok,
          ...(ok ? {} : { error_message: 'این درخواست شارژ معتبر نیست یا منقضی شده است' }),
        });
      } catch (e) {}
      return res.sendStatus(200);
    }

    const message = update.message || update.edited_message;
    const text = String(message?.text || '').trim();
    const chatId = message?.chat?.id != null ? String(message.chat.id) : '';
    const topupStart = text.match(/^(?:\/start(?:@\S+)?\s+(?:topup_)?)?(wp_[a-f0-9]{16})\b/i);
    const isPlainStart = /^\/start(?:@\S+)?$/i.test(text);
    if ((topupStart || isPlainStart) && chatId) {
      let topup = null;
      if (topupStart) {
        topup = db.prepare('SELECT * FROM wallet_bale_topups WHERE id=?').get(topupStart[1]);
      } else {
        // وب بله گاهی پارامتر ?start= را حذف می‌کند و فقط /start می‌فرستد؛
        // اگر در ۵ دقیقه اخیر دقیقاً یک درخواست شارژ در انتظار وجود دارد، قبض همان را می‌فرستیم.
        const recentCutoff = Math.floor(Date.now() / 1000) - 300;
        const recent = db.prepare(
          "SELECT * FROM wallet_bale_topups WHERE status='pending' AND created_at >= ? ORDER BY created_at DESC LIMIT 2"
        ).all(recentCutoff);
        if (recent.length === 1) topup = recent[0];
      }
      if (!topup || topup.status !== 'pending') {
        try {
          await baleCore.baleApi(creds.bot_token, 'sendMessage', {
            chat_id: chatId,
            text: topup?.status === 'paid'
              ? 'این فاکتور شارژ کیف پول قبلاً پرداخت و به حساب شما اضافه شده است ✓'
              : 'سلام! برای شارژ کیف پول، از داخل تیم‌پالس روی «پرداخت با بله‌پی» بزنید و سپس اینجا دکمه شروع را بزنید.',
          });
        } catch (e) {}
        return res.sendStatus(200);
      }
      try {
        const title = 'شارژ کیف پول تیم‌پالس';
        const description = `شارژ کیف پول TeamPulse به مبلغ ${Number(topup.amount_toman || 0).toLocaleString('fa-IR')} تومان`;
        await baleCore.baleApi(creds.bot_token, 'sendInvoice', {
          chat_id: chatId,
          title,
          description,
          payload: topup.id,
          provider_token: creds.provider_token,
          prices: JSON.stringify([{ label: 'شارژ کیف پول', amount: Number(topup.amount_rial) }]),
        });
      } catch (e) {
        try {
          await baleCore.baleApi(creds.bot_token, 'sendMessage', {
            chat_id: chatId,
            text: 'ارسال قبض پرداخت با خطا مواجه شد: ' + String(e?.message || ''),
          });
        } catch {}
      }
      return res.sendStatus(200);
    }

    const successful = message?.successful_payment;
    if (successful) {
      const payload = String(successful.invoice_payload || '');
      const topup = db.prepare('SELECT * FROM wallet_bale_topups WHERE id=?').get(payload);
      if (topup && topup.status === 'pending'
        && Number(successful.total_amount) === Number(topup.amount_rial)) {
        try {
          creditWalletBaleTopup(topup, successful);
        } catch (e) {}
      }
    }
    return res.sendStatus(200);
  } catch (e) {
    return res.sendStatus(200);
  }
}
router.post('/bale-webhook', handleWalletBaleWebhook);
router.post('/bale-webhook/:secret', handleWalletBaleWebhook);

router._internals = { getPlatformBaleCreds, creditWalletBaleTopup, ensureWalletTables };

module.exports = router;
