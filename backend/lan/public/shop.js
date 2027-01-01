(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var fa = function (n) { return String(n).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }); };
  var phases = { starting: 'در حال شروع…', online: 'وصل و همگام با سایت', offline: 'اینترنت قطع است؛ مغازه کار می‌کند', auth: 'ورود به سایت منقضی شده؛ دوباره وصل کن', error: 'همگام‌سازی مشکل دارد', unlinked: 'هنوز به حسابی وصل نیست' };
  var errors = { 'invalid credentials': 'ایمیل، شماره یا رمز درست نیست.', network_unavailable: 'سایت در دسترس نیست؛ اینترنت را بررسی کن.', another_account_linked: 'این سرور به حساب دیگری وصل است.', too_many_login_attempts: 'تلاش زیاد بود؛ کمی بعد دوباره امتحان کن.' };
  var parts = { packages: 'فروش', payments: 'دریافت', students: 'مشتری', expenses: 'هزینه', purchases: 'خرید', package_types: 'کالا', invoices: 'فاکتور', todos: 'کار' };
  var kinds = { kept_cloud: 'نسخه سایت ماند', refused: 'سایت این ثبت را نپذیرفت؛ فقط در مغازه مانده', deleted_in_cloud: 'در سایت حذف شده بود', delete_refused: 'سایت حذف را نپذیرفت؛ ردیف برگشت' };
  function line(tag, value, cls) { var el = document.createElement(tag); el.textContent = value; if (cls) el.className = cls; return el; }
  function api(path, body) {
    return fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (data) { if (!r.ok) throw new Error(data.error); return data; }); });
  }
  var lastAddrKey = '';
  function addrCard(addr) {
    var card = document.createElement('div');
    card.className = 'addr-card';
    var info = document.createElement('div');
    info.append(line('p', addr, 'addr'));
    var copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'ghost';
    copyBtn.textContent = '📋 کپی آدرس';
    copyBtn.addEventListener('click', function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(addr).then(function () {
          copyBtn.textContent = 'کپی شد ✓';
          setTimeout(function () { copyBtn.textContent = '📋 کپی آدرس'; }, 1800);
        }).catch(function () {});
      }
    });
    info.append(copyBtn);
    var qrWrap = document.createElement('div');
    qrWrap.className = 'qr-box';
    var img = document.createElement('img');
    img.src = '/api/shop/qr?addr=' + encodeURIComponent(addr);
    img.alt = 'کد QR اتصال به ' + addr;
    qrWrap.append(img);
    card.append(info, qrWrap);
    return card;
  }
  function draw(s) {
    var box = $('state');
    box.replaceChildren(line('h2', phases[s.phase] || s.phase, s.phase === 'online' ? 'ok' : s.phase === 'error' || s.phase === 'auth' ? 'bad' : ''));
    if (s.linked) {
      box.append(line('p', 'حساب: ' + ((s.owner && (s.owner.name || s.owner.email)) || '') + ' · ' + s.cloud));
      box.append(line('p', !s.ready ? 'در حال گرفتن اطلاعات برای بار اول؛ تا تمام شدن، گوشی‌ها وارد نمی‌شوند.' : 'منتظر ارسال به سایت: ' + fa(s.pending) + ' سند'));
      if (s.phase === 'error') box.append(line('p', 'کد خطا: ' + s.error, 'bad'));
      box.append(line('small', 'محل داده: ' + s.data_dir));
    }
    $('link').hidden = s.linked && s.phase !== 'auth';
    $('devices').hidden = !s.ready;
    var addrKey = (s.addresses || []).join('|');
    if (addrKey !== lastAddrKey) {
      lastAddrKey = addrKey;
      $('addresses').replaceChildren.apply($('addresses'), s.addresses.length ? s.addresses.map(addrCard) : [line('p', 'این کامپیوتر به شبکه‌ای وصل نیست.', 'bad')]);
    }
    $('events').hidden = !s.events.length;
    $('list').replaceChildren.apply($('list'), s.events.map(function (e) {
      return line('li', (parts[e.coll] || 'اطلاعات') + ' ' + ((e.detail && e.detail.name) || '') + (e.detail && e.detail.amount != null ? ' · ' + fa(Number(e.detail.amount).toLocaleString('en')) : '') + ' — ' + (kinds[e.kind] || e.kind) + ' · ' + new Date(e.at).toLocaleString('fa-IR'));
    }));
  }
  function load() { return api('/api/shop/details').then(draw).catch(function () { $('state').replaceChildren(line('p', 'سرور مغازه جواب نمی‌دهد.', 'bad')); }); }
  $('form').addEventListener('submit', function (event) {
    event.preventDefault();
    $('go').disabled = true; $('message').textContent = '';
    api('/api/shop/link', { cloud: $('cloud').value, email: $('email').value.trim(), password: $('password').value })
      .then(function () { $('password').value = ''; return load(); })
      .catch(function (error) { $('message').textContent = errors[error.message] || 'اتصال انجام نشد (' + error.message + ')'; $('message').className = 'bad'; })
      .finally(function () { $('go').disabled = false; });
  });
  $('sync').addEventListener('click', function () { $('sync').disabled = true; api('/api/shop/sync', {}).finally(function () { $('sync').disabled = false; load(); }); });
  load(); setInterval(load, 4000);
})();
