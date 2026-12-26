// فیش پرینت حرارتی ۵۸ و ۸۰ میلی‌متر، مشتری گذری، و اسکن پیوسته بارکد با بوق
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

test('thermal receipt HTML supports both 80mm and 58mm widths, itemized totals, and settlement status', () => {
  const ctx = vm.createContext({
    escapeHtml: String,
    fmt: n => Number(n).toLocaleString('en-US'),
    fa: String,
    _mainCurrency: () => 'تومان',
    _db: { invoice_settings: { store_name: 'فروشگاه نمونه', phone: '09120000000', address: 'تهران', footer: 'ممنون از خرید شما' } },
  });
  vm.runInContext([
    extractFn(appSrc, '_formatReceiptNo'),
    extractFn(appSrc, '_thermalReceiptBrand'),
    extractFn(appSrc, '_thermalReceiptHtml'),
    extractFn(appSrc, '_thermalReceiptPlainText'),
  ].join('\n'), ctx);

  assert.equal(ctx._formatReceiptNo('S-1798191785960423'), '#960423');
  assert.equal(ctx._formatReceiptNo('INV-104'), 'INV-104');

  const data = {
    receiptNo: 'S-105',
    date: '1405/10/04',
    time: '12:30',
    customer: 'مشتری گذری',
    currency: 'تومان',
    lines: [
      { name: 'کابل شارژ', quantity: 2, unit_price: 150000, total_amount: 300000 },
      { name: 'محافظ صفحه', quantity: 1, unit_price: 100000, total_amount: 100000 },
    ],
    total: 400000,
    paid: 400000,
  };

  const html80 = ctx._thermalReceiptHtml(data, '80');
  assert.match(html80, /size:80mm 297mm/);
  assert.match(html80, /فروشگاه نمونه/);
  assert.match(html80, /مشتری گذری/);
  assert.match(html80, /کابل شارژ/);
  assert.match(html80, /400,000 تومان/);
  assert.match(html80, /تعداد اقلام:/);
  assert.match(html80, /✓ تسویه شد/);

  const htmlZero = ctx._thermalReceiptHtml({ ...data, total: 0, paid: 0 }, '80');
  assert.doesNotMatch(htmlZero, /نسیه \/ در انتظار پرداخت/);

  const html58 = ctx._thermalReceiptHtml({ ...data, paid: 100000 }, '58');
  assert.match(html58, /size:58mm 297mm/);
  assert.match(html58, /max-width:52mm/);
  assert.match(html58, /300,000 تومان/);
  assert.match(html58, /پرداخت جزئی/);

  const txt = ctx._thermalReceiptPlainText(data);
  assert.match(txt, /فروشگاه نمونه/);
  assert.match(txt, /S-105/);
  assert.match(txt, /400,000 تومان/);
});

test('invoice document HTML supports 58mm paper size alongside 80mm, A5, and A4', () => {
  const ctx = vm.createContext({
    escapeHtml: String,
    _invoiceTemplateColors: ['#222222'],
  });
  vm.runInContext(extractFn(appSrc, '_invoiceDocumentHtml'), ctx);
  const view = {
    lang: 'fa',
    title: 'فاکتور فروش',
    merchant: [['فروشگاه', 'تست']],
    customer: 'مشتری تست',
    dateLabel: 'تاریخ',
    date: '1405/10/04',
    currency: 'تومان',
    labels: { name: 'قلم', quantity: 'تعداد', price: 'فی', discount: 'تخفیف', net: 'خالص' },
    lines: [{ name: 'کالا ۱', quantity: '1', price: '100', discount: '', net: '100' }],
    totals: [['مبلغ نهایی', '100 تومان']],
  };
  const html58 = ctx._invoiceDocumentHtml(view, '58');
  assert.match(html58, /size:58mm 297mm/);
  assert.match(html58, /max-width:50mm/);
});

test('walk-in customer helper reuses existing «مشتری گذری» or creates one when missing', async () => {
  const picked = [];
  const added = [];
  const ctx = vm.createContext({
    allStudents: [{ id: 9, name: 'مشتری', lname: 'گذری', archived: false }],
    _db: { students: [] },
    _npSelectStudent: id => picked.push(id),
    showToast() {},
    window: { api: { students: {
      add: async row => { added.push(row); return { id: 12 }; },
      getAll: async () => [{ id: 12, name: 'مشتری', lname: 'گذری' }],
    } } },
  });
  vm.runInContext([
    extractFn(appSrc, '_isWalkInStudent'),
    extractFn(appSrc, '_npSelectWalkInStudent'),
  ].join('\n'), ctx);

  await ctx._npSelectWalkInStudent();
  assert.deepEqual(picked, [9]);
  assert.equal(added.length, 0);

  ctx.allStudents = [];
  ctx.window.api.students.getAll = async () => added.length ? [{ id: 12, name: 'مشتری', lname: 'گذری' }] : [];
  await ctx._npSelectWalkInStudent();
  assert.equal(added.length, 1);
  assert.deepEqual(picked, [9, 12]);
});

test('_findSameOrderPackages groups co-purchased basket items and _saleMatchesSearchQuery matches product, barcode, and receipt #', () => {
  const pkg1 = { id: 1798191785960423, student_id: 9, name: 'مشتری', lname: 'گذری', type_id: 5, type_label: 'کمربند ایمنی دو قلاب', date_jalali: '1405/10/05', created_at: '2026-12-26T10:00:00.000Z' };
  const pkg2 = { id: 1798191785960424, student_id: 9, name: 'مشتری', lname: 'گذری', type_id: 6, type_label: 'دستکش کار', date_jalali: '1405/10/05', created_at: '2026-12-26T10:00:02.000Z' };
  const pkgOther = { id: 1798191785999999, student_id: 9, name: 'مشتری', lname: 'گذری', type_id: 7, type_label: 'کلاه ایمنی', date_jalali: '1405/10/05', created_at: '2026-12-26T10:05:00.000Z' };
  const ptById = new Map([
    ['5', { id: 5, label: 'کمربند ایمنی دو قلاب', sku: 'BELT-202' }],
    ['6', { id: 6, label: 'دستکش کار', sku: 'GLV-101' }],
  ]);
  const ctx = vm.createContext({
    _db: { packages: [pkg1, pkg2, pkgOther], package_types: [...ptById.values()] },
    enDigits: s => String(s || '').replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))),
  });
  vm.runInContext([
    extractFn(appSrc, '_formatReceiptNo'),
    extractFn(appSrc, '_findSameOrderPackages'),
    extractFn(appSrc, '_saleMatchesSearchQuery'),
  ].join('\n'), ctx);

  const basket = ctx._findSameOrderPackages(pkg2);
  assert.deepEqual(basket.map(x => x.id), [pkg1.id, pkg2.id]);
  assert.equal(ctx._saleMatchesSearchQuery(pkg1, 'کمربند ایمنی', ptById), true);
  assert.equal(ctx._saleMatchesSearchQuery(pkg1, 'BELT-202', ptById), true);
  assert.equal(ctx._saleMatchesSearchQuery(pkg2, '#960423', ptById), true); // canonical receipt # of co-purchased basket!
  assert.equal(ctx._saleMatchesSearchQuery(pkgOther, '#960423', ptById), false);
});

test('continuous barcode scanner, walk-in button, print receipt menu items, and logical CSS are wired', () => {
  assert.match(appSrc, /function _playScanBeep\(/);
  assert.match(appSrc, /continuous:\s*true/);
  assert.match(appSrc, /id="tp-scan-quick-add"/);
  assert.match(appSrc, /id="tp-scan-cart-bar"/);
  assert.match(appSrc, /_npSelectWalkInStudent\(\)/);
  assert.match(appSrc, /id="np-auto-print-receipt"/);
  assert.match(appSrc, /onclick="_npFillFullPayment\(\)"/);
  assert.match(financeSrc, /printSaleThermalReceipt\(/);
  assert.match(financeSrc, /printInvoiceThermalReceipt\(/);
  assert.match(cssSrc, /\.rc-preview-wrap/);
  assert.match(cssSrc, /\.tp-scan-cart-bar/);
  assert.match(cssSrc, /\.tp-scan-quick-add\[hidden\]/);
  assert.match(appSrc, /function printThermalReceiptBluetooth\(/);
  assert.match(appSrc, /function _canvasToEscPosRaster\(/);
  assert.match(appSrc, /چاپ مستقیم بلوتوث/);
});

test('_canvasToEscPosRaster encodes a valid ESC/POS GS v 0 raster command with init, feed, and cut', () => {
  const ctx = vm.createContext({ Uint8Array });
  vm.runInContext(extractFn(appSrc, '_canvasToEscPosRaster'), ctx);
  // 16x2 canvas: first 8 pixels black (0xFF), next 8 pixels white (0x00) on row 0; all white on row 1
  const rgba = new Uint8ClampedArray(16 * 2 * 4);
  for (let i = 0; i < 16 * 2; i++) {
    const isBlack = i < 8;
    rgba[i * 4] = isBlack ? 0 : 255;
    rgba[i * 4 + 1] = isBlack ? 0 : 255;
    rgba[i * 4 + 2] = isBlack ? 0 : 255;
    rgba[i * 4 + 3] = 255;
  }
  const fakeCanvas = {
    width: 16,
    height: 2,
    getContext: () => ({ getImageData: () => ({ data: rgba }) }),
  };
  const bytes = ctx._canvasToEscPosRaster(fakeCanvas);
  // Header: ESC @ (1B 40) + GS v 0 0 (1D 76 30 00) + xL=2 xH=0 yL=2 yH=0
  assert.deepEqual(Array.from(bytes.slice(0, 10)), [0x1b, 0x40, 0x1d, 0x76, 0x30, 0x00, 2, 0, 2, 0]);
  // Raster payload: row0 = [0xFF, 0x00], row1 = [0x00, 0x00]
  assert.deepEqual(Array.from(bytes.slice(10, 14)), [0xff, 0x00, 0x00, 0x00]);
  // Footer: ESC d 4 (1B 64 04) + GS V 65 3 (1D 56 41 03)
  assert.deepEqual(Array.from(bytes.slice(14)), [0x1b, 0x64, 0x04, 0x1d, 0x56, 0x41, 0x03]);
});
