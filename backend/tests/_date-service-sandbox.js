// برای تست‌هایی که چند تابع از app.js را داخل sandbox اجرا می‌کنند: DateService واقعی
// (با توابع تقویمِ لازمش) را با تقویم دلخواه در sandbox نصب می‌کند.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.resolve(__dirname, '../../app.js'), 'utf8');

function extractBlock(re, label) {
  const match = re.exec(appSource);
  if (!match) throw new Error(`${label} missing in app.js`);
  let depth = 0;
  for (let i = appSource.indexOf('{', match.index); i < appSource.length; i++) {
    if (appSource[i] === '{') depth++;
    if (appSource[i] === '}' && --depth === 0) return appSource.slice(match.index, i + 1);
  }
  throw new Error(`unclosed ${label}`);
}
const fnSrc = name => extractBlock(new RegExp(`function ${name}\\(`), name);
const lineSrc = re => { const m = re.exec(appSource); if (!m) throw new Error(String(re)); return m[0]; };

function installDateService(ctx, calendarType = 'jalali', today = { year: 2026, month: 11, day: 30 }) {
  if (!ctx.META) ctx.META = {};
  ctx.META.calendarType = calendarType;
  for (const name of ['div', 'mod', 'gregorianToJalali', 'jalaliToGregorian', '_jalaliParse', '_jalaliKey', '_jalaliDaysInMonth', '_formatJalali']) {
    if (typeof ctx[name] !== 'function') vm.runInContext(fnSrc(name), ctx);
  }
  if (!Array.isArray(ctx.JMONTHS)) vm.runInContext(lineSrc(/const JMONTHS = \[[^\]]*\];/).replace('const ', 'var '), ctx);
  vm.runInContext(lineSrc(/const GMONTHS = \[[^\]]*\];/).replace('const ', 'var '), ctx);
  vm.runInContext(lineSrc(/function _faDigits\(n\) \{[^\n]*\}/), ctx);
  if (typeof ctx._appTodayGregorianParts !== 'function') ctx._appTodayGregorianParts = () => today;
  if (typeof ctx._todayJalali !== 'function') ctx._todayJalali = () => ctx.gregorianToJalali(today.year, today.month, today.day);
  vm.runInContext(extractBlock(/const DateService = \{/, 'DateService').replace('const DateService', 'var DateService'), ctx);
  return ctx.DateService;
}

module.exports = { installDateService };
