// ۱۴۰۵/۰۹/۲۰: ارز اصلی حساب — همان منطق app.js برای sandboxهای تست
// (_isKnownCurrency، _mainCurrency، _curLabel، _curShort). اگر sandbox خودش تعریف کرده باشد دست نمی‌خورد.
const FA = ['تومان', 'درهم', 'دلار', 'یورو'];
function installCurrency(c) {
  if (!c || typeof c !== 'object') return c;
  const known = v => { const s = String(v || '').trim(); return FA.includes(s) || /^[A-Z]{3}$/.test(s); };
  if (typeof c._isKnownCurrency !== 'function') c._isKnownCurrency = known;
  if (typeof c._mainCurrency !== 'function') c._mainCurrency = () => {
    const m = (c.META && c.META.mainCurrency) || (c._db && c._db.meta && c._db.meta.mainCurrency) || '';
    return known(m) ? String(m).trim() : 'تومان';
  };
  if (typeof c._curLabel !== 'function') c._curLabel = cur => (cur == null || cur === '' ? c._mainCurrency() : String(cur));
  if (typeof c._curShort !== 'function') c._curShort = () => (c._mainCurrency() === 'تومان' ? 'ت' : c._mainCurrency());
  return c;
}
function patchVm(vm) {
  if (vm.__tpCurrencyPatched) return;
  const orig = vm.createContext.bind(vm);
  vm.createContext = (o, ...r) => { const ctx = orig(installCurrency(o || {}), ...r); return ctx; };
  vm.__tpCurrencyPatched = true;
}
module.exports = { installCurrency, patchVm };
