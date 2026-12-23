const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = resolve(__dirname, '../..');
const suppliers = readFileSync(resolve(root, 'app-suppliers.js'), 'utf8');
const app = readFileSync(resolve(root, 'app.js'), 'utf8');
const css = readFileSync(resolve(root, 'app.css'), 'utf8');
function client(overrides = {}) {
  const runtime = vm.createContext({ window: {}, _tpOncePerForm: save => save, ...overrides });
  for (const name of ['enDigits', 'escapeHtml', '_pkgTypeUnitKind', '_pkgTypeUnitLabel']) {
    const source = app.match(new RegExp(`^function ${name}\\(.*?(?:\\n\\}|\\}\\r?$)`, 'ms'))[0];
    vm.runInContext(source, runtime);
  }
  vm.runInContext(suppliers, runtime);
  return runtime;
}

const runtime = client();
const sku = '6260123456789';
const order = runtime._supplierOrderDetails({
  date_jalali: '1405/09/29',
  total_amount: 850001,
  note: 'internal note',
  items: [
    { type_id: 7, name: 'قهوه <ویژه>', qty: 3, unit: 'kg', unit_price: 790001 },
    { type_id: '8', name: 'لیوان', qty: 5, unit: 'count', unit_price: 790002 },
    { name: 'محصول بدون کد', qty: 1 },
  ],
}, { name: 'شرکت پخش' }, { name: 'فروشگاه & دوستان', phone: '۰۲۱-۸۸۰۰۰۰۰۰' }, [
  { id: '7', sku },
  { id: 8, sku: '</script><img src=x onerror="alert(1)">' },
]);

test('order text contains the header and numbered items with copyable codes and no purchase prices', () => {
  const text = runtime._supplierOrderText(order, { codeTicks: true });
  assert.match(text, /فروشگاه & دوستان\n۰۲۱-۸۸۰۰۰۰۰۰\nتاریخ سفارش: 1405\/09\/29\nتأمین‌کننده: شرکت پخش/);
  assert.ok(text.includes(`1. قهوه <ویژه> | 3 کیلو | \`${sku}\``));
  assert.match(text, /3\. محصول بدون کد \| 1 عدد \| —/);
  assert.doesNotMatch(text, /79000[12]|850001|internal note/);
});

test('standalone order escapes data and provides phone, code copy and print controls', () => {
  const html = runtime._supplierOrderHtml(order);
  assert.match(html, /<html lang="fa" dir="rtl">/);
  assert.match(html, /href="tel:02188000000"/);
  assert.match(html, /فروشگاه &amp; دوستان/);
  assert.match(html, /قهوه &lt;ویژه&gt;/);
  assert.match(html, /&lt;\/script&gt;&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.doesNotMatch(html, /<img|79000[12]|850001|internal note/);
  assert.equal((html.match(/<button type="button" data-copy-code>/g) || []).length, 2);
  assert.match(html, /id="copy-all">📋 کپی همه کدها/);
  assert.match(html, /id="print-order">🖨 چاپ/);
  assert.equal((html.match(/<th scope="col">/g) || []).length, 4);
});

test('offline file copies one code or all codes and restores the button after two seconds', async () => {
  const codeButton = value => ({
    previousElementSibling: { textContent: value },
    addEventListener(_type, listener) { this.click = () => listener({ currentTarget: this }); },
  });
  const buttons = [codeButton(sku), codeButton('001')];
  const all = codeButton();
  const print = codeButton();
  const status = {};
  const copied = [];
  let selected;
  let restore;
  let printed = false;
  const nodes = { 'copy-all': all, 'print-order': print, 'copy-status': status };
  const document = {
    querySelectorAll: () => buttons,
    getElementById: id => nodes[id],
    body: { append() {} },
    createElement: () => ({ style: {}, select() { selected = this.value; }, setSelectionRange() {}, remove() {} }),
    execCommand(command) {
      assert.equal(command, 'copy');
      copied.push(selected);
      return true;
    },
  };
  const script = runtime._supplierOrderHtml(order).match(/<script>([\s\S]+)<\/script>/)[1];
  vm.runInNewContext(script, {
    document,
    navigator: {},
    window: { print() { printed = true; } },
    clearTimeout() {},
    setTimeout(callback, ms) { assert.equal(ms, 2000); restore = callback; },
  });
  await buttons[0].click();
  assert.deepEqual(copied, [sku]);
  assert.equal(buttons[0].textContent, '✓ کپی شد');
  restore();
  assert.equal(buttons[0].textContent, '📋 کپی');
  await all.click();
  assert.deepEqual(copied, [sku, `${sku}\n001`]);
  print.click();
  assert.equal(printed, true);
});

test('Telegram and WhatsApp get quoted codes and SMS gets compact plain text', () => {
  const links = runtime._supplierOrderLinks(order, '۰۹۱۲ ۳۴۵ ۶۷۸۹');
  const telegram = new URL(links.telegram);
  const whatsapp = new URL(links.whatsapp);
  const sms = new URL(links.sms);
  assert.equal(telegram.origin + telegram.pathname, 'https://t.me/share/url');
  assert.equal(telegram.searchParams.get('url'), '');
  assert.equal(whatsapp.origin + whatsapp.pathname, 'https://wa.me/989123456789');
  for (const link of [telegram, whatsapp]) assert.ok(link.searchParams.get('text').includes(`\`${sku}\``));
  assert.equal(sms.protocol + sms.pathname, 'sms:09123456789');
  assert.ok(sms.searchParams.get('body').includes(sku));
  assert.doesNotMatch(sms.searchParams.get('body'), /`|\n\n/);
  assert.match(runtime._supplierOrderLinks(order, '02188888888').whatsapp, /^https:\/\/wa\.me\/\?text=/);
  assert.match(runtime._supplierOrderLinks(order, '').sms, /^sms:\?body=/);
  assert.match(runtime._supplierOrderLinks(order, '00989123456789').whatsapp, /^https:\/\/wa\.me\/989123456789\?/);
});

test('unsaved purchase opens a preview from live form data even when branding is offline', async () => {
  const form = { isConnected: true };
  const dialog = {
    setAttribute() {},
    querySelector() { return { addEventListener() {} }; },
    addEventListener() {},
    showModal() { this.open = true; },
  };
  const draft = client({
    META: { appTitle: 'فروشگاه آزمایشی' },
    _db: { students: [{ id: 2, name: 'پخش نمونه', phone: '09123456789' }], package_types: [{ id: 7, sku }] },
    _requestInvoiceAction: async () => { throw new Error('offline'); },
    readCalendarDateField: () => '1405/09/29',
    showToast: message => assert.fail(message),
    document: {
      getElementById: id => ({ 'sp-items': form, 'sp-supplier': { value: '2' } })[id],
      createElement: () => dialog,
      body: { append() {} },
    },
  });
  draft._readSupplierPurchaseItems = () => [{ name: 'محصول آزمایشی', qty: 6, type_id: 7, unit_price: 790001 }];
  await draft.openSupplierOrderShareModal();
  assert.equal(dialog.open, true);
  assert.equal(form.isConnected, true);
  assert.match(dialog.innerHTML, /فروشگاه آزمایشی[\s\S]*پخش نمونه[\s\S]*محصول آزمایشی[\s\S]*6 عدد/);
  assert.match(dialog.innerHTML, /https:\/\/wa\.me\/989123456789/);
  assert.doesNotMatch(dialog.innerHTML, /790001/);
});

test('file action shares where supported and downloads the same dated HTML otherwise', async () => {
  let shared;
  let downloaded;
  const fileClient = client({
    File,
    navigator: {
      canShare: ({ files }) => files[0].type === 'text/html',
      share: async ({ files }) => { [shared] = files; },
    },
    URL: { createObjectURL: () => 'blob:order', revokeObjectURL() {} },
    document: {
      createElement: () => ({ click() { downloaded = this.download; }, remove() {} }),
      body: { append() {} },
    },
    setTimeout: callback => callback(),
  });
  await fileClient._shareSupplierOrderFile(order);
  assert.equal(shared.name, 'order-1405-09-29.html');
  assert.match(await shared.text(), /<!doctype html>/);
  assert.equal(downloaded, undefined);
  fileClient.navigator.canShare = () => false;
  await fileClient._shareSupplierOrderFile(order);
  assert.equal(downloaded, shared.name);
});

test('both purchase entry points connect to the preview and responsive styles use logical properties', () => {
  assert.match(runtime._purchaseRowActionsHtml({ id: 17 }), /onclick="openSupplierOrderShareModal\(17\)">📤 ارسال سفارش به تأمین‌کننده/);
  assert.match(runtime.openSupplierPurchaseModal.toString(), /label: '📤 ارسال سفارش'.*action: 'openSupplierOrderShareModal\(\)'/);
  assert.match(runtime.openSupplierOrderShareModal.toString(), /items: _readSupplierPurchaseItems\(\)/);
  assert.match(runtime.openSupplierOrderShareModal.toString(), /dialog\.showModal\(\)/);
  const styles = css.match(/\.supplier-order-share\s*\{[\s\S]*?@media \(max-width: 768px\) \{[\s\S]+?\n\}/)[0];
  assert.match(styles, /inline-size:/);
  assert.match(styles, /padding-inline:/);
  assert.match(styles, /max-block-size:/);
  assert.doesNotMatch(styles, /(?:padding|margin)-(?:left|right)|(?:^|[;{])\s*(?:width|height):/m);
});
