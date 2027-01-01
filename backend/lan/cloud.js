'use strict';

// ارتباط سرور محلی مغازه با سایت، با نشست صاحب حساب. رمز هیچ‌وقت ذخیره نمی‌شود؛ فقط توکن چرخشی دستگاه.
class CloudUnreachable extends Error {
  constructor(message = 'network_unavailable') { super(message); this.name = 'CloudUnreachable'; }
}
class CloudAuthError extends Error {
  constructor() { super('cloud_login_required'); this.name = 'CloudAuthError'; }
}

const TIMEOUT_MS = 20000;

async function cloudFetch(origin, path, { method = 'GET', body, token, timeoutMs = TIMEOUT_MS, fetchImpl = fetch } = {}) {
  let response, text;
  try {
    response = await fetchImpl(origin + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    text = await response.text();
  } catch (_) { throw new CloudUnreachable(); }
  let data;
  // صفحه HTML یعنی پاسخ از خود برنامه نیست (درگاه، فیلتر، صفحه ورود وای‌فای).
  try { data = JSON.parse(text); } catch (_) { throw new CloudUnreachable('invalid_cloud_answer'); }
  if ([502, 503, 504].includes(response.status)) throw new CloudUnreachable();
  return { status: response.status, ok: response.ok, data };
}

// session: { refresh_token, token } در پایگاه محلی؛ save پیش از استفاده از توکن تازه صدا زده می‌شود، چون توکن قبلی بعد از چرخش از کار می‌افتد.
function createCloudClient({ origin, session, save, fetchImpl }) {
  let refreshing = null;
  const refresh = () => (refreshing ||= (async () => {
    const answer = await cloudFetch(origin, '/api/auth/refresh', { method: 'POST', body: { refresh_token: session.refresh_token }, fetchImpl });
    if (answer.status === 401 || answer.status === 403) throw new CloudAuthError();
    if (!answer.ok || !answer.data?.token) throw new CloudUnreachable();
    session.token = answer.data.token;
    session.refresh_token = answer.data.refresh_token || session.refresh_token;
    save(session);
  })().finally(() => { refreshing = null; }));
  async function request(path, options = {}) {
    if (!session.token) await refresh();
    let answer = await cloudFetch(origin, path, { ...options, token: session.token, fetchImpl });
    if (answer.status === 401) {
      await refresh();
      answer = await cloudFetch(origin, path, { ...options, token: session.token, fetchImpl });
      if (answer.status === 401) throw new CloudAuthError();
    }
    return answer;
  }
  return { request, origin };
}

module.exports = { CloudUnreachable, CloudAuthError, cloudFetch, createCloudClient };
