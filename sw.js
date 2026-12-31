const CACHE = 'team-pulse-static-va5394fdb0d';
// متن پیامک بانک که از برنامه‌ی پیامک به تیم‌پالس فرستاده شده؛ فقط روی همین دستگاه.
const SHARED_SMS_CACHE = 'team-pulse-shared-sms';
// Keep install tiny. Versioned JS/CSS are cached on first fetch via cacheFirst.
const CORE_ASSETS = [
  '/app',
  '/favicon.png',
  '/app-icon-192-v3.png',
  '/notification-badge.png',
  '/logo.png',
];

// نشانی فایل‌های همین نسخه (scripts/bump-asset-version.js می‌نویسد). از نسخه قبل فقط همین‌ها نگه داشته می‌شود.
const CURRENT_ASSETS = ['/app.js?v=tpa5394fdb0d','/app-ai.js?v=tpcd1d8bab4f','/app-allocations.js?v=tp8d2b4cafdf','/app-banksms.js?v=tp1b19c5a14a','/app-extra.js?v=tp12315017fd','/app-finance.js?v=tp0ca78ddc68','/app-guide.js?v=tpdd70659b8b','/app-ltr.css?v=tp3bdfd48c7e','/app-partners.js?v=tp5a5431a25b','/app-partylinks.js?v=tpa4f5477900','/app-sessions.js?v=tp0d0cae0788','/app-suppliers.js?v=tpdbeae66cc9','/app-todos.js?v=tp49d49b21d7','/app.css?v=tp78b07ad6c9','/i18n-en.js?v=tp7ad3a315e7','/tp-inline-bind.js?v=tpe43527fa51','/xlsx.full.min.js?v=tpcc015130aa'];

// فایلی که با انتشار تازه عوض نشده، از کش قبلی برداشته می‌شود تا گوشی دوباره دانلودش نکند.
async function keepUnchangedAssets(oldKeys) {
  const wanted = new Set(CURRENT_ASSETS);
  const fresh = await caches.open(CACHE);
  for (const key of oldKeys) {
    const old = await caches.open(key);
    for (const request of await old.keys()) {
      const url = new URL(request.url);
      if (!wanted.has(url.pathname + url.search) || await fresh.match(request)) continue;
      const response = await old.match(request);
      if (response) await fresh.put(request, response);
    }
  }
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(CORE_ASSETS))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const oldKeys = keys.filter(key => key !== CACHE && key !== SHARED_SMS_CACHE);
    try { await keepUnchangedAssets(oldKeys); } catch (e) {}
    await Promise.all(oldKeys.map(key => caches.delete(key)));
    await self.clients.claim();
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    clients.forEach(client => {
      if (client.postMessage) client.postMessage({ type: 'TP_SW_ACTIVATED', cache: CACHE });
    });
  })());
});

function isSameOrigin(request) {
  return new URL(request.url).origin === self.location.origin;
}

function isAppShellPath(pathname) {
  return pathname === '/app' || pathname.startsWith('/app/');
}

function shouldSkip(request) {
  const url = new URL(request.url);
  return request.method !== 'GET' ||
    !isSameOrigin(request) ||
    url.pathname === '/sw.js' ||
    url.pathname === '/oauth_callback.html' ||
    url.pathname === '/oauth_callback.js' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/share/') ||
    url.pathname.startsWith('/blog');
}

function cacheableResponse(response) {
  return response && response.ok && response.type === 'basic';
}

async function networkFirstAppShell(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (cacheableResponse(response)) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    return cached || new Response('', {
      status: 503,
      statusText: 'Service Unavailable',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (cacheableResponse(response)) cache.put(request, response.clone());
    return response;
  } catch {
    return new Response('', {
      status: 503,
      statusText: 'Service Unavailable',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const fresh = fetch(request)
    .then(response => {
      if (cacheableResponse(response)) cache.put(request, response.clone());
      return response;
    })
    // event.respondWith() must always resolve to an actual Response. When the
    // browser is offline and this asset has never been cached, `cached` is
    // undefined; returning it makes Chrome report:
    // "Failed to convert value to 'Response'".
    .catch(() => cached || new Response('', {
      status: 503,
      statusText: 'Service Unavailable',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    }));
  return cached || fresh;
}

function isVersionedAppBundle(url) {
  return url.pathname === '/app-allocations.js' || url.pathname === '/app-banksms.js' || url.pathname === '/app-ai.js' || url.pathname === '/app-guide.js' || url.pathname === '/app.js' || url.pathname === '/app-extra.js' || url.pathname === '/app-sessions.js' || url.pathname === '/app-finance.js' || url.pathname === '/app-todos.js' || url.pathname === '/app-suppliers.js' || url.pathname === '/app-partylinks.js' || url.pathname === '/app-partners.js' || url.pathname === '/xlsx.full.min.js' || url.pathname === '/i18n-en.js' || url.pathname === '/app-ltr.css' || url.pathname === '/app.css' || url.pathname === '/tp-inline-bind.js';
}

// manifest.share_target: the message is kept here and never goes to the server or into a URL.
async function receiveSharedSms(request) {
  try {
    const form = await request.formData();
    const text = ['title', 'text', 'url'].map(key => String(form.get(key) || '').trim()).filter(Boolean).join('\n').slice(0, 4000);
    const cache = await caches.open(SHARED_SMS_CACHE);
    await cache.put('/__shared-bank-sms', new Response(JSON.stringify({ at: Date.now(), text })));
  } catch (e) {}
  return Response.redirect('/app?bank_sms=1', 303);
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method === 'POST' && isSameOrigin(request) && new URL(request.url).pathname === '/app/share-sms') {
    event.respondWith(receiveSharedSms(request));
    return;
  }
  if (shouldSkip(request)) return;
  const url = new URL(request.url);
  if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
    // صفحه معرفی و بلاگ را از کش اپ جدا نگه دار؛ وگرنه HTML بدون استایل می‌آید.
    if (!isAppShellPath(url.pathname)) return;
    event.respondWith(networkFirstAppShell(request));
    return;
  }
  if (isVersionedAppBundle(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  event.respondWith(staleWhileRevalidate(request));
});

const _t = new Map();
const NOTIFICATION_ICON = new URL('/app-icon-192-v3.png', self.location.origin).href;
const NOTIFICATION_BADGE = new URL('/notification-badge.png', self.location.origin).href;
// اعلان «ساعت حرکت»: فقط نشانی مسیر گوگل‌مپ باز می‌شود، نه هر نشانی دیگری.
function routeMapUrl(data) {
  const url = String(data?.map || '');
  return data?.kind === 'todo-leave' && url.startsWith('https://www.google.com/maps/dir/?') ? url : '';
}
// کلیک روی خود اعلان برنامه را باز می‌کند؛ پس دکمه‌ی «مشاهده» لازم نیست.
function notificationActionsFor(data) {
  if (routeMapUrl(data)) return [{ action: 'map', title: '🗺 ترافیک مسیر' }];
  return data?.kind === 'todo' && data?.todoId
    ? [
        { action: 'done', title: 'انجام شد' },
        { action: 'snooze', title: '۱۰ دقیقه بعد' },
      ]
    : [];
}

const SNOOZE_MINUTES = 10;
const IS_MOBILE_DEVICE = !!(self.navigator?.userAgentData?.mobile)
  || /Android|iPhone|iPad|iPod|Mobile/i.test(self.navigator?.userAgent || '');

function faDigits(value) {
  return String(value || '').replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
}

// «📋 عنوان» + «ساعت 09:00 — یادداشت» → «📋 عنوان — ۰۹:۰۰» + «یادداشت»
// (جداکننده «·» نیست: کنار صفر فارسی «۰» شبیه یک صفر اضافه دیده می‌شد.)
function compactTodoNotification(title, body, data) {
  if (data?.kind !== 'todo') return { title, body };
  const m = String(body || '').match(/^(?:ساعت|زمان)\s+([0-9۰-۹:\s\-–]+?)\s*(?:—\s*([\s\S]*))?$/);
  if (!m) return { title, body };
  const time = faDigits(m[1].replace(/\s+/g, ' ').trim());
  const startTime = (time.match(/[۰-۹]{1,2}:[۰-۹]{2}/) || [time])[0];
  const text = (m[2] || '').trim();
  // نام مشتری («👤 نام — …») در اعلان گروهی کنار عنوان همان کار می‌ماند.
  const customer = (text.match(/^👤 (.+?)(?: — |$)/u) || [])[1];
  return { title: `${title} — ${time}`, body: text, startTime, itemTitle: customer ? `${title} — ${customer}` : title };
}

const GROUP_WINDOW_MS = 30 * 60 * 1000;

function notificationActionsForGroup() {
  return [{ action: 'snooze', title: `${faDigits(SNOOZE_MINUTES)} دقیقه بعد` }];
}

// چند کار با یک ساعت شروع → یک اعلان: «📋 ۲ کار — ۰۹:۰۰» و اسم کارها در خط‌های بعد.
// اعلان‌های قبلی همان ساعت (که هنوز روی صفحه یا در مرکز اعلان‌اند) بسته می‌شوند.
async function mergeWithSameTimeTodos(compact, data, tag) {
  if (data?.kind !== 'todo' || !compact.startTime) return null;
  let existing = [];
  try { existing = await self.registration.getNotifications(); } catch (_) { return null; }
  const now = Date.now();
  const peers = existing.filter(n => {
    const d = n.data || {};
    if (d.kind !== 'todo' && d.kind !== 'todo-group') return false;
    if (d.startTime !== compact.startTime) return false;
    if (!d.shownAt || now - d.shownAt > GROUP_WINDOW_MS) return false;
    return n.tag !== tag; // همان کار دوباره آمده: جایگزین می‌شود، گروه نمی‌شود.
  });
  if (!peers.length) return null;
  const items = [];
  const seen = new Set();
  const add = item => {
    const key = String(item.todoId || item.title || '');
    if (!key || seen.has(key)) return;
    seen.add(key);
    items.push(item);
  };
  peers.forEach(n => {
    const d = n.data || {};
    if (d.kind === 'todo-group') (d.items || []).forEach(add);
    else add({ title: d.itemTitle || n.title, todoId: d.todoId || null, date: d.date || '', scope: d.scope || '' });
  });
  add({ title: compact.itemTitle, todoId: data.todoId || null, date: data.date || '', scope: data.scope || '' });
  if (items.length < 2) return null;
  peers.forEach(n => { try { n.close(); } catch (_) {} });
  return todoGroupNotification(items, compact.startTime, now);
}

function todoGroupNotification(items, startTime, now) {
  const clean = t => String(t || '').replace(/^[⏰📋🔥💳💼🌟🔔]\s*/u, '');
  return {
    title: `📋 ${faDigits(items.length)} کار — ${startTime}`,
    body: items.slice(0, 5).map(i => '• ' + clean(i.title)).join('\n') + (items.length > 5 ? `\n+${faDigits(items.length - 5)} کار دیگر` : ''),
    tag: 'todo-group-' + startTime,
    data: { kind: 'todo-group', startTime, items, shownAt: now, url: '/app#todolist' },
  };
}

// کار یا عادت انجام شد (روی هر دستگاهی): اعلانش بسته می‌شود. در اعلان گروهی فقط همان کار کم می‌شود.
async function dismissNotifications(tags, scope) {
  const wanted = new Set((Array.isArray(tags) ? tags : []).map(String));
  if (!wanted.size) return;
  const sameScope = value => !scope || !value || value === scope;
  for (const n of await self.registration.getNotifications()) {
    const d = n.data || {};
    if (d.kind !== 'todo-group') {
      if (wanted.has(n.tag) && sameScope(d.scope)) n.close();
      continue;
    }
    const items = d.items || [];
    const left = items.filter(i => !(wanted.has('todo-' + i.todoId) && sameScope(i.scope)));
    if (left.length === items.length) continue;
    if (!left.length) { n.close(); continue; }
    const group = todoGroupNotification(left, d.startTime, d.shownAt);
    await self.registration.showNotification(group.title, {
      body: group.body, tag: n.tag, data: group.data, badge: NOTIFICATION_BADGE,
      ...(IS_MOBILE_DEVICE ? { icon: NOTIFICATION_ICON } : {}),
      requireInteraction: IS_MOBILE_DEVICE, silent: true, dir: 'rtl', lang: 'fa', actions: notificationActionsForGroup(),
    });
  }
}

const DISMISS_RECEIPT_TAG = 'tp-dismiss-receipt';

// کروم اگر بعد از یک پیام سرور هیچ اعلانی نبیند، ممکن است خودش اعلان نامربوط «سایت به‌روز شد» بگذارد.
// پس روی گوشی، وقتی اعلان دیگری نمانده، «انجام شد» بی‌صدا می‌آید و خودش جمع می‌شود.
async function dismissFromPush(data) {
  await dismissNotifications(data.tags, data.scope);
  if (!IS_MOBILE_DEVICE) return;
  if ((await self.registration.getNotifications()).length) return;
  if ((await listWindowClients()).some(client => client.visibilityState === 'visible')) return;
  await self.registration.showNotification('✅ انجام شد', { tag: DISMISS_RECEIPT_TAG, badge: NOTIFICATION_BADGE, silent: true, dir: 'rtl', lang: 'fa' });
  setTimeout(() => {
    self.registration.getNotifications({ tag: DISMISS_RECEIPT_TAG }).then(list => list.forEach(n => n.close())).catch(() => {});
  }, 1500);
}

function assetUrl(value, fallback) {
  const raw = String(value || '').trim();
  if (!raw || raw.endsWith('.svg')) return fallback;
  try { return new URL(raw, self.location.origin).href; } catch { return fallback; }
}

async function displayAppNotification(rawTitle, options = {}) {
  let data = options.data || {};
  const compact = compactTodoNotification(rawTitle, options.body || '', data);
  let title = compact.title;
  options = { ...options, body: compact.body };
  if (data.kind === 'todo') {
    data = { ...data, startTime: compact.startTime || '', itemTitle: compact.itemTitle || rawTitle, shownAt: Date.now() };
    const group = await mergeWithSameTimeTodos(compact, data, options.tag || 'tp');
    if (group) {
      title = group.title;
      data = group.data;
      options = { ...options, body: group.body, tag: group.tag, actions: notificationActionsForGroup() };
    }
  }
  // دسکتاپ: اعلان چند ثانیه می‌ماند و خودش به مرکز اعلان‌های ویندوز می‌رود؛
  // موبایل مثل قبل تا وقتی کاربر کاری نکند می‌ماند.
  const stayOnScreen = IS_MOBILE_DEVICE;
  // دسکتاپ: بدون لوگوی بزرگ، اعلان جمع‌وجورتر می‌شود. موبایل همان آیکون را نگه می‌دارد.
  const bigIcon = IS_MOBILE_DEVICE ? { icon: assetUrl(options.icon, NOTIFICATION_ICON) } : {};
  const attempts = [
    {
      body: options.body || '',
      ...bigIcon,
      badge: NOTIFICATION_BADGE,
      tag: options.tag || 'tp',
      data,
      requireInteraction: stayOnScreen,
      renotify: true,
      silent: false,
      dir: 'rtl',
      lang: 'fa',
      vibrate: options.vibrate || [300, 100, 300],
      actions: options.actions || notificationActionsFor(data),
    },
    {
      body: options.body || '',
      ...(IS_MOBILE_DEVICE ? { icon: NOTIFICATION_ICON } : {}),
      badge: NOTIFICATION_BADGE,
      tag: options.tag || 'tp',
      data,
      requireInteraction: stayOnScreen,
      renotify: true,
    },
    {
      body: options.body || '',
      ...(IS_MOBILE_DEVICE ? { icon: NOTIFICATION_ICON } : {}),
      tag: options.tag || 'tp',
      data,
    },
  ];
  let lastError = null;
  for (const opts of attempts) {
    try {
      await self.registration.showNotification(title, opts);
      return;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('showNotification failed');
}

async function listWindowClients() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
}

function hasFocusedAppWindow(clientList) {
  return clientList.some(client => client.focused && client.visibilityState === 'visible');
}

async function notifyOpenClients(payload, clientList) {
  const clients = clientList || await listWindowClients();
  clients.forEach(client => {
    if (client.postMessage) client.postMessage(payload);
  });
  return clients;
}

self.addEventListener('message', event => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (event.data.type === 'DISMISS_NOTIFICATIONS') {
    event.waitUntil(dismissNotifications([...(event.data.tags || []), DISMISS_RECEIPT_TAG], event.data.scope).catch(() => {}));
    return;
  }
  if (event.data.type === 'SHOW_NOTIFICATION') {
    const data = event.data.data || {};
    event.waitUntil(displayAppNotification(event.data.title, {
      body: event.data.body || '',
      tag: event.data.tag || 'tp',
      data,
      vibrate: [200, 100, 200],
      actions: notificationActionsFor(data),
    }));
  }
  if (event.data.type === 'SCHEDULE_NOTIFICATIONS') {
    _t.forEach(timer => clearTimeout(timer));
    _t.clear();
    (event.data.notifications || []).forEach(notification => {
      if (notification.delayMs > 0 && notification.delayMs < 86400000) {
        _t.set(notification.id, setTimeout(() => {
          const data = notification.data || { todoId: notification.id, kind: 'todo' };
          displayAppNotification(notification.title, {
            body: notification.body || '',
            tag: notification.tag,
            data,
            actions: notificationActionsFor(data),
          }).catch(() => {});
          _t.delete(notification.id);
        }, notification.delayMs));
      }
    });
  }
});

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let data = { title: 'یادآور TeamPulse', body: '' };
    try {
      if (event.data) data = event.data.json();
    } catch {
      data = { title: 'یادآور TeamPulse', body: event.data ? event.data.text() : '' };
    }
    if (data.kind === 'dismiss') {
      await dismissFromPush(data);
      return;
    }
    const notificationData = {
      date: data.date || '',
      scope: data.scope || '',
      todoId: data.todoId || null,
      kind: data.kind || '',
      map: data.map || '',
      url: data.url || '/app#todolist',
    };
    const title = data.title || 'یادآور TeamPulse';
    const body = data.body || '';
    const tag = data.tag || 'push-' + Date.now();
    const clientList = await listWindowClients();
    const appInForeground = hasFocusedAppWindow(clientList);

    // Chrome requires a user-visible notification in every push event.
    // Always show the OS toast first; a focused tab may still hide it, and the
    // page then paints the in-app card. A background/closed window keeps the toast.
    await displayAppNotification(title, {
      body,
      icon: data.icon,
      badge: data.badge,
      tag,
      data: notificationData,
      actions: notificationActionsFor(notificationData),
    });

    await notifyOpenClients({
      type: 'PUSH_RECEIVED',
      title,
      body,
      tag,
      icon: data.icon,
      data: notificationData,
      appInForeground,
    }, clientList);
  })());
});

// The browser may rotate the subscription while the app is closed. Re-create
// it here and move the server rows from the old endpoint, otherwise reminders
// stop until the user happens to open the app again.
async function renewPushSubscription(event) {
  const oldSubscription = event.oldSubscription || null;
  let newSubscription = event.newSubscription || null;
  if (!newSubscription) {
    const key = oldSubscription?.options?.applicationServerKey;
    if (key) {
      newSubscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
    }
  }
  if (oldSubscription?.endpoint && newSubscription) {
    await fetch('/api/reminders/resubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldEndpoint: oldSubscription.endpoint, subscription: newSubscription.toJSON() }),
    });
  }
}

self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil((async () => {
    try { await renewPushSubscription(event); } catch (_) { /* app re-registers on next open */ }
    await notifyOpenClients({ type: 'PUSH_SUBSCRIPTION_CHANGED' });
  })());
});

async function focusOrOpenApp(targetUrl = '/app', navigateExisting = true, newWindowUrl = null) {
  const absoluteUrl = new URL(targetUrl, self.location.origin).href;
  const clientList = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clientList) {
    if (client.url.includes('/app') && 'focus' in client) {
      // پنجره‌ای که هنوز زیر کنترل این Service Worker نیست navigate را رد می‌کند؛ آن‌وقت پنجره تازه باز می‌شود.
      if (navigateExisting && 'navigate' in client && client.url !== absoluteUrl) {
        try { await client.navigate(absoluteUrl); } catch (_) { break; }
      }
      await client.focus();
      return client;
    }
  }
  // پنجره‌ی تازه ممکن است پیام را پیش از آماده‌شدن برنامه بگیرد؛ کار لازم در آدرس هم می‌رود.
  return clients.openWindow(newWindowUrl ? new URL(newWindowUrl, self.location.origin).href : absoluteUrl);
}

// «۱۰ دقیقه بعد»: سرور همین اعلان را ۱۰ دقیقه بعد دوباره به همین دستگاه می‌فرستد
// (Service Worker نمی‌تواند ۱۰ دقیقه بیدار بماند). endpoint همین دستگاه کافی است،
// مثل /resubscribe.
async function snoozeNotification(notification) {
  const data = notification.data || {};
  const sub = await self.registration.pushManager.getSubscription();
  if (!sub?.endpoint) return;
  await fetch('/api/reminders/snooze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint: sub.endpoint,
      title: notification.title || '',
      body: notification.body || '',
      tag: notification.tag || '',
      todoId: data.todoId || null,
      url: data.url || '/app#todolist',
      minutes: SNOOZE_MINUTES,
    }),
  });
}

self.addEventListener('notificationclick', event => {
  event.notification.close();
  if (event.action === 'snooze') {
    event.waitUntil(snoozeNotification(event.notification).catch(() => {}));
    return;
  }
  const data = event.notification.data || {};
  if (event.action === 'map' && routeMapUrl(data)) {
    event.waitUntil(self.clients.openWindow(routeMapUrl(data)));
    return;
  }
  const tag = event.notification.tag || '';
  const todoId = data.todoId || (tag.startsWith('todo-') ? tag.slice(5) : null);
  const targetUrl = data.url || (data.kind === 'todo' ? '/app#todolist' : '/app');
  const isTodoKind = data.kind === 'todo' || data.kind === 'todo-group' || data.kind === 'todo-leave';
  const viewIds = data.kind === 'todo-group'
    ? (data.items || []).map(item => item && item.todoId).filter(Boolean).map(String).slice(0, 10)
    : (todoId ? [String(todoId)] : []);
  const doneUrl = data.kind === 'todo' && event.action === 'done' && todoId
    ? '/app?notif_done=' + encodeURIComponent(todoId) + '#todolist'
    : null;
  const newWindowUrl = doneUrl || (isTodoKind && viewIds.length
    ? '/app?notif_view=' + viewIds.map(encodeURIComponent).join(',') + '#todolist'
    // بدون shortcut، اگر آخرین صفحه همان باشد برنامه آن را «باز شدن دوباره» می‌بیند و به فهرست کارها می‌رود.
    : /^\/app#[\w-]+$/.test(targetUrl) ? targetUrl.replace('#', '?shortcut=1#') : null);
  event.waitUntil(
    // پنجره‌ی باز برنامه ری‌لود نمی‌شود (پیام از دست می‌رفت)؛ خود برنامه به کار می‌رود.
    focusOrOpenApp(targetUrl, !isTodoKind, newWindowUrl).then(client => {
      if (!client || !client.postMessage) return;
      if (data.kind === 'todo' && event.action === 'done' && todoId) {
        client.postMessage({ type: 'TODO_NOTIFICATION_DONE', todoId });
        return;
      }
      if (isTodoKind) client.postMessage({ type: 'TODO_NOTIFICATION_VIEW', todoId: viewIds[0] || null, todoIds: viewIds });
    })
  );
});
