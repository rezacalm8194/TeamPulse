// پیش از app.js در صفحه‌ای که سرور محلی مغازه می‌دهد بارگذاری می‌شود.
(function () {
  'use strict';
  // مرورگر این توابع را فقط روی HTTPS دارد و شبکه داخلی HTTP است.
  if (window.crypto && !crypto.randomUUID) {
    crypto.randomUUID = function () {
      var b = crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
      var h = Array.from(b, function (x) { return x.toString(16).padStart(2, '0'); }).join('');
      return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
    };
  }
  if (!navigator.clipboard) {
    try {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: function (text) {
        var box = document.createElement('textarea');
        box.value = text; box.style.position = 'fixed'; box.style.opacity = '0';
        document.body.appendChild(box); box.select();
        var ok = document.execCommand('copy'); box.remove();
        return ok ? Promise.resolve() : Promise.reject(new Error('copy'));
      } } });
    } catch (_) { /* دکمه‌های کپی پیام خطای خودشان را دارند */ }
  }
  var fa = function (n) { return String(n).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }); };
  function text(s) {
    var at = s.last_sync_at ? fa(new Date(s.last_sync_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })) : '—';
    if (s.phase === 'online') return '🏪 سرور مغازه · با سایت یکی است' + (s.pending ? ' · ' + fa(s.pending) + ' سند در حال ارسال' : '');
    if (s.phase === 'auth') return '🏪 سرور مغازه · ورود به سایت لازم است؛ روی کامپیوتر اصلی صفحه راه‌اندازی را باز کن';
    if (s.phase === 'error') return '🏪 سرور مغازه · همگام‌سازی با سایت مشکل دارد · ' + fa(s.pending) + ' سند منتظر';
    return '🏪 سرور مغازه · اینترنت قطع است، کار ادامه دارد · ' + fa(s.pending) + ' سند منتظر سایت · آخرین همگام‌سازی ' + at;
  }
  function show() {
    fetch('/api/shop/status').then(function (r) { return r.json(); }).then(function (s) {
      var bar = document.getElementById('tp-shop-bar');
      if (!bar) {
        var anchor = document.getElementById('tp-offline-banner');
        if (!anchor) return;
        bar = document.createElement('div');
        bar.id = 'tp-shop-bar';
        bar.setAttribute('role', 'status');
        bar.style.cssText = 'padding-block:4px;padding-inline:16px;font-size:11.5px;color:var(--text2);border-block-end:1px solid var(--border)';
        anchor.after(bar);
      }
      var line = text(s);
      if (bar.textContent !== line) bar.textContent = line;
      bar.style.background = s.phase === 'online' ? '' : 'rgba(245,158,11,.14)';
    }).catch(function () { /* قطع بودن خود سرور مغازه را نوار آفلاین برنامه می‌گوید */ });
  }
  document.addEventListener('DOMContentLoaded', function () { show(); setInterval(show, 15000); });
})();
