// صورتحساب تجمیعی گروه به تفکیک پروژه / زیرحساب و افزودن سریع زیرحساب
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const appSrc = read('app.js');
const financeSrc = read('app-finance.js');
const cssSrc = read('app.css');

const extractFn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, `function ${name} not found`);
  return source.slice(start, source.indexOf('\n}', start) + 2);
};

test('_familySummaryData, _familySummaryPlainText and _familySummaryPrintHtml aggregate projects accurately without manual calculator', () => {
  const ctx = vm.createContext({
    escapeHtml: String,
    fmt: n => Number(n).toLocaleString('en-US'),
    fa: String,
    _mainCurrency: () => 'تومان',
    todayJalali: () => [1405, 10, 5],
    formatJalali: (y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`,
    _sortAccountStudentsDefault: list => list,
    _numToPersianWords: n => (n === 80000000 ? 'هشتاد میلیون' : String(n)),
    _thermalReceiptBrand: () => ({ name: 'مصالح‌فروشی نمونه', phone: '09120000000', address: '', footer: 'با تشکر' }),
  });
  vm.runInContext([
    extractFn(financeSrc, '_familySummaryData'),
    extractFn(financeSrc, '_familySummaryPlainText'),
    extractFn(financeSrc, '_familySummaryPrintHtml'),
  ].join('\n'), ctx);

  const fam = {
    id: 5,
    name: 'مهندس سامان صفی',
    members: [
      { id: 101, name: 'مهندس سامان صفی', lname: '(پروژه ولنجک)', totalAmount: 90000000, totalPaid: 40000000, wallet: 0, balance: 50000000 },
      { id: 102, name: 'مهندس سامان صفی', lname: '(پروژه نیاوران)', totalAmount: 60000000, totalPaid: 30000000, wallet: 0, balance: 30000000 },
      { id: 103, name: 'مهندس سامان صفی', lname: '(پروژه سعادت‌آباد)', totalAmount: 20000000, totalPaid: 20000000, wallet: 0, balance: 0 },
    ],
  };

  const sum = ctx._familySummaryData(fam);
  assert.equal(sum.rows.length, 3);
  assert.equal(sum.totalAmount, 170000000);
  assert.equal(sum.totalPaid, 90000000);
  assert.equal(sum.totalBalance, 80000000);

  const text = ctx._familySummaryPlainText(sum);
  assert.match(text, /مهندس سامان صفی/);
  assert.match(text, /پروژه ولنجک/);
  assert.match(text, /50,000,000/);
  assert.match(text, /پروژه نیاوران/);
  assert.match(text, /30,000,000/);
  assert.match(text, /80,000,000 تومان/);
  assert.match(text, /هشتاد میلیون تومان/);

  const html = ctx._familySummaryPrintHtml(sum);
  assert.match(html, /صورتحساب تجمیعی/);
  assert.match(html, /مصالح‌فروشی نمونه/);
  assert.match(html, /80,000,000 تومان/);
  assert.match(html, /هشتاد میلیون تومان/);
});

test('family project summary and quick sub-account entry points are wired and lazy-loaded', () => {
  assert.match(appSrc, /'openFamilySummaryStatement'/);
  assert.match(appSrc, /'openQuickNewFamilyProject'/);
  assert.match(appSrc, /openQuickNewFamilyProject\(0,/);
  assert.match(financeSrc, /openFamilySummaryStatement\(/);
  assert.match(financeSrc, /openQuickNewFamilyProject\(/);
  assert.match(cssSrc, /\.fam-sum-banner/);
  assert.match(cssSrc, /\.stu-fam-empty-bar/);
});
