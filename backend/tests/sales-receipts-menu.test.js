const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const finance = read('app-finance.js');

function fn(source, name) {
  const match = new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`).exec(source);
  assert.ok(match, name + ' not found');
  return match[0];
}

function boot({ dashboard = true, payments = true, invoices = false, tab = 'purchases' } = {}) {
  const context = vm.createContext({
    currentPage: 'payments', _paymentsTab: tab,
    _teamCan: page => page === 'dashboard' ? dashboard : true,
    _teamPerm: key => key === 'payments' ? payments : true,
    _moduleEnabled: key => key === 'invoices' ? invoices : true,
    _invoiceText: fa => fa,
  });
  for (const name of ['_chequesUnderFinance', '_leaveChequesForSales', '_menuPageFor', '_isFinancePage', '_bnBadgeHtml']) {
    vm.runInContext(fn(app, name), context);
  }
  vm.runInContext(fn(finance, 'salesRecordButtonsHtml'), context);
  return context;
}

test('«فروش و دریافت» follows the knowledge base in the menu and is no longer hidden', () => {
  const pages = [...read('app.html').matchAll(/class="nav-item[^"]*" data-page="([^"]+)"/g)].map(m => m[1]);
  assert.equal(pages[pages.indexOf('instructions') + 1], 'payments');
  assert.equal(pages.filter(page => page === 'payments').length, 1);
  assert.doesNotMatch(read('app.css'), /\.nav-item\[data-page="payments"\][^{]*\{ display:none/);
});

test('sales tabs stay under their own item; the cheque list belongs to finance', () => {
  const sales = boot();
  assert.equal(sales._menuPageFor('payments'), 'payments');
  assert.equal(sales._isFinancePage('payments'), false);
  const cheques = boot({ tab: 'cheques' });
  assert.equal(cheques._menuPageFor('payments'), 'dashboard');
  assert.equal(cheques._isFinancePage('payments'), true);
  cheques._leaveChequesForSales('payments');
  assert.equal(cheques._paymentsTab, 'purchases');
});

test('staff without the finance page keep the bar that leads to expenses', () => {
  const staff = boot({ dashboard: false, tab: 'cheques' });
  assert.equal(staff._menuPageFor('payments'), 'payments');
  assert.equal(staff._isFinancePage('payments'), true);
  assert.equal(boot({ dashboard: false, payments: false })._isFinancePage('payments'), false);
});

test('recording buttons need the payments permission, and the invoice one needs its module', () => {
  const count = context => (context.salesRecordButtonsHtml().match(/<button/g) || []).length;
  assert.equal(count(boot()), 2);
  assert.equal(count(boot({ invoices: true })), 3);
  assert.equal(count(boot({ payments: false })), 0);
});

test('the reminder count shows on one bottom button only', () => {
  const context = boot();
  assert.match(context._bnBadgeHtml('dashboard', ['home', 'dashboard']), /bn-reminder-badge/);
  assert.equal(context._bnBadgeHtml('dashboard', ['payments', 'dashboard']), '');
  assert.match(context._bnBadgeHtml('payments', ['payments', 'dashboard']), /bn-reminder-badge/);
  assert.match(app, /const BN_FILL_POOL = \[[^\]]*'payments'/);
});
