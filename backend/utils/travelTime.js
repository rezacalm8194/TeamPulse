// زمان رفت‌وآمد بین دو آدرس (۱۴۰۵/۱۰/۰۴)
// با کلید گوگل‌مپ (پنل مدیر ← «نقشه و ترافیک»، رمزشده): Google Routes با ترافیک ساعت حرکت. بدون کلید یا وقتی گوگل جواب ندهد: تخمین از فاصله مستقیم،
// فقط اگر مکان دقیق هر دو سر معلوم باشد. آدرس‌ها ذخیره یا لاگ نمی‌شوند.
const { encryptSecret, decryptSecret, canEncryptSecrets } = require('./secretBox');

const ROUTES_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const TIMEOUT_MS = 7000;
// سهمیه رایگان این سرویس گوگل ۵۰۰۰ درخواست در ماه است
const DEFAULT_CAP = 4500;
const GOOGLE_HOST = /^(?:www\.|maps\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/;
// فقط لینک نقشه باز می‌شود؛ وگرنه سرور را می‌شد وادار به باز کردن هر آدرسی کرد
const SHORT_HOSTS = new Set(['maps.app.goo.gl', 'goo.gl', 'nshn.ir']);
const MAP_HOSTS = new Set(['neshan.org', 'www.neshan.org', 'balad.ir', 'www.balad.ir', 'consent.google.com']);

class TravelError extends Error {
  constructor(code, status = 422) { super(code); this.status = status; }
}

function latinDigits(value) {
  return String(value || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
}
function decode(value) {
  try { return decodeURIComponent(String(value).replace(/\+/g, ' ')); } catch (_) { return String(value); }
}
function coordsIn(value) {
  const v = latinDigits(decode(value));
  const num = '(-?\\d{1,3}\\.\\d{3,})';
  const m = v.match(new RegExp(`!3d${num}!4d${num}`))
    || v.match(new RegExp(`[?&](?:q|query|ll|destination|daddr)=(?:loc:)?\\s*${num}\\s*,\\s*${num}`))
    || v.match(new RegExp(`${num}\\s*[,،|]\\s*${num}`));
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}
// نام یا آدرسی که در لینک کامل گوگل‌مپ آمده، وقتی مختصات ندارد
function addressIn(url) {
  const place = url.pathname.match(/\/maps\/(?:place|search)\/([^/]+)/);
  const text = place ? decode(place[1]) : (url.searchParams.get('q') || url.searchParams.get('query') || '');
  return text.trim().slice(0, 300);
}
function mapUrl(raw) {
  let url;
  try { url = new URL(raw); } catch (_) { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return null;
  const host = url.hostname.toLowerCase();
  if (host === 'goo.gl' && !url.pathname.startsWith('/maps/')) return null;
  return SHORT_HOSTS.has(host) || MAP_HOSTS.has(host) || GOOGLE_HOST.test(host) ? url : null;
}

// راه = فاصله مستقیم × ۱٫۴؛ زمان = ۱۲ دقیقه (شروع، شهر، پارک) + ۰٫۸ دقیقه برای هر کیلومتر. همان فرمول _tpTravelNeed در app-todos.js
// سنجیده با گوگل‌مپ، دبی ۱۴۰۵/۱۰/۰۴: مارینا–داون‌تاون ظهر ۲۲ (۱۸ تا ۳۰)، مارینا–ام‌القوین شب ۶۳ تا ۸۰ دقیقه
function estimate(a, b) {
  const rad = d => d * Math.PI / 180;
  const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
  const km = 12742 * Math.asin(Math.sqrt(h)) * 1.4;
  return { min: km < 0.4 ? 0 : Math.ceil((km * 0.8 + 12) / 5) * 5, km: Math.round(km * 10) / 10 };
}

function createTravelService({ usage, fetchImpl = (...a) => fetch(...a), now = () => Date.now(), apiKey = () => '',
  monthlyCap = () => DEFAULT_CAP, dailyPerUser = 80, onGoogleError = () => {} } = {}) {
  const resolved = new Map();
  const answers = new Map();
  const daily = new Map();
  const remember = (map, key, value, max) => {
    map.set(key, value);
    if (map.size > max) map.delete(map.keys().next().value);
    return value;
  };
  const timed = (url, opts) => fetchImpl(url, { ...opts, signal: AbortSignal.timeout(TIMEOUT_MS) });

  async function resolvePlace(raw) {
    const text = String(raw || '').trim();
    if (!text || text.length > 2000) throw new TravelError('invalid_place', 400);
    const link = (text.match(/https?:\/\/\S+/i) || [''])[0];
    const words = text.replace(link, '').trim();
    const direct = coordsIn(text);
    if (direct) return { ll: direct };
    if (!link) return { address: words };
    if (resolved.has(link)) return { ...resolved.get(link) };
    let url = mapUrl(link.replace(/^http:/i, 'https:'));
    if (!url) return words ? { address: words } : { unknown: true };
    for (let hop = 0; hop < 6; hop++) {
      const ll = coordsIn(url.href);
      if (ll) return remember(resolved, link, { ll }, 1000);
      if (url.hostname === 'consent.google.com') {
        url = mapUrl(url.searchParams.get('continue') || '');
        if (!url) break;
        continue;
      }
      const address = GOOGLE_HOST.test(url.hostname) ? addressIn(url) : '';
      if (address) return remember(resolved, link, { address }, 1000);
      let res;
      try { res = await timed(url.href, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 TeamPulse' } }); }
      catch (_) { return words ? { address: words } : { unreachable: true }; }
      const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : '';
      try { await res.body?.cancel(); } catch (_) {}
      if (!next) break;
      url = mapUrl(new URL(next, url).href);
      if (!url) break;
    }
    return words ? { address: words } : { unknown: true };
  }

  const waypoint = p => (p.ll ? { location: { latLng: { latitude: p.ll[0], longitude: p.ll[1] } } } : { address: p.address });
  async function google(from, to, departMs) {
    const month = new Date(now()).toISOString().slice(0, 7);
    if (usage.get(month) >= monthlyCap()) return null;
    usage.add(month);
    const res = await timed(ROUTES_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey(), 'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.distanceMeters' },
      body: JSON.stringify({
        origin: waypoint(from), destination: waypoint(to), travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE_OPTIMAL',
        // گذشته پذیرفته نمی‌شود؛ بدون این فیلد یعنی همین حالا
        ...(departMs > now() + 60000 ? { departureTime: new Date(departMs).toISOString() } : {}),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      onGoogleError({ status: res.status, reason: String(json?.error?.status || '').slice(0, 60) });
      return null;
    }
    const route = json.routes?.[0];
    const sec = Number.parseFloat(route?.duration);
    if (!Number.isFinite(sec)) return { none: true };
    return { min: Math.ceil(sec / 60), km: Math.round((route.distanceMeters || 0) / 100) / 10, free_min: Math.ceil(Number.parseFloat(route.staticDuration) / 60) || null };
  }

  async function estimateTravel({ userId, from, to, arriveAt = null }) {
    const day = new Date(now()).toISOString().slice(0, 10) + '|' + userId;
    const used = daily.get(day) || 0;
    if (used >= dailyPerUser) throw new TravelError('travel_daily_limit', 429);
    remember(daily, day, used + 1, 5000);
    const [a, b] = await Promise.all([resolvePlace(from), resolvePlace(to)]);
    if (a.unreachable || b.unreachable) throw new TravelError('map_unreachable', 502);
    if (a.unknown) throw new TravelError('origin_unknown');
    if (b.unknown) throw new TravelError('destination_unknown');
    const rough = a.ll && b.ll ? estimate(a.ll, b.ll) : null;
    const arrive = Number(arriveAt) || 0;
    const depart = arrive ? arrive - (rough ? rough.min : 45) * 60000 : now();
    const places = { from_ll: a.ll || null, to_ll: b.ll || null };
    const key = JSON.stringify([a.ll || a.address, b.ll || b.address, Math.floor(Math.max(depart, now()) / 600000)]);
    const cached = answers.get(key);
    if (cached && cached.until > now()) return { ...cached.value };
    if (apiKey()) {
      let hit = null;
      try { hit = await google(a, b, depart); } catch (e) { onGoogleError({ status: 0, reason: e.name || 'network' }); }
      if (hit?.none) throw new TravelError('no_route');
      if (hit) {
        const value = { ...hit, source: 'google', ...places };
        remember(answers, key, { value, until: now() + 600000 }, 1000);
        return { ...value };
      }
    }
    if (rough) return { ...rough, source: 'estimate', ...places };
    throw new TravelError(a.ll ? 'destination_unknown' : 'origin_unknown');
  }
  return { estimateTravel, resolvePlace };
}

// کلید فقط رمزشده ذخیره می‌شود و هیچ‌وقت به مرورگر برنمی‌گردد
function createTravelConfig(db) {
  db.exec('CREATE TABLE IF NOT EXISTS travel_config (id INTEGER PRIMARY KEY CHECK(id=1), api_key TEXT NOT NULL DEFAULT \'\', monthly_cap INTEGER NOT NULL)');
  const read = () => db.prepare('SELECT api_key, monthly_cap FROM travel_config WHERE id=1').get() || { api_key: '', monthly_cap: DEFAULT_CAP };
  return {
    apiKey: () => decryptSecret(read().api_key),
    monthlyCap: () => read().monthly_cap,
    save({ key, clear = false, cap }) {
      const row = read();
      const next = String(key || '').trim();
      if (next && !/^[\x21-\x7e]{20,200}$/.test(next)) throw new TravelError('invalid_key', 400);
      if (next && !canEncryptSecrets()) throw new TravelError('encryption_unavailable', 409);
      const limit = cap == null || cap === '' ? row.monthly_cap : Number(cap);
      if (!Number.isInteger(limit) || limit < 0 || limit > 1000000) throw new TravelError('invalid_cap', 400);
      db.prepare('INSERT INTO travel_config(id,api_key,monthly_cap) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET api_key=excluded.api_key, monthly_cap=excluded.monthly_cap')
        .run(clear ? '' : next ? encryptSecret(next) : row.api_key, limit);
    },
  };
}

function createUsageStore(db) {
  db.exec('CREATE TABLE IF NOT EXISTS travel_usage (month TEXT PRIMARY KEY, calls INTEGER NOT NULL DEFAULT 0)');
  const get = db.prepare('SELECT calls FROM travel_usage WHERE month=?');
  const add = db.prepare('INSERT INTO travel_usage(month,calls) VALUES(?,1) ON CONFLICT(month) DO UPDATE SET calls=calls+1');
  return { get: month => get.get(month)?.calls || 0, add: month => { add.run(month); } };
}

module.exports = { createTravelService, createTravelConfig, createUsageStore, TravelError, coordsIn, mapUrl, estimate };
