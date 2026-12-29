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
  const match = new RegExp(`(?:async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`).exec(source);
  assert.ok(match, name + ' not found');
  return match[0];
}

function boot({ dashboard = true, payments = true, reminders = payments, invoices = false, tab = 'purchases' } = {}) {
  const context = vm.createContext({
    currentPage: 'payments', _paymentsTab: tab,
    _teamCan: page => page === 'dashboard' ? dashboard : true,
    _teamPerm: key => key === 'payments' ? payments : key === 'reminders' ? reminders : true,
    _moduleEnabled: key => key === 'invoices' ? invoices : true,
    _invoiceText: fa => fa,
  });
  for (const name of ['_chequesUnderFinance', '_leaveChequesForSales', '_menuPageFor', '_isFinancePage', '_bnBadgeHtml']) {
    vm.runInContext(fn(app, name), context);
  }
  vm.runInContext(fn(finance, 'salesRecordButtonsHtml'), context);
  return context;
}

test('«فروش و دریافت» is visible in the menu and «مرکز دانش» follows «مدیریت مالی»', () => {
  const pages = [...read('app.html').matchAll(/class="nav-item[^"]*" data-page="([^"]+)"/g)].map(m => m[1]);
  assert.ok(pages.indexOf('instructions') > pages.indexOf('dashboard'));
  assert.equal(pages.filter(page => page === 'payments').length, 1);
  assert.doesNotMatch(read('app.css'), /\.nav-item\[data-page="payments"\][^{]*\{ display:none/);
});

test('sales tabs stay under their own item; cheques, reminders and balances belong to finance', () => {
  const sales = boot();
  assert.equal(sales._menuPageFor('payments'), 'payments');
  assert.equal(sales._isFinancePage('payments'), false);
  for (const tab of ['cheques', 'reminders', 'families']) {
    const fin = boot({ tab });
    assert.equal(fin._menuPageFor('payments'), 'dashboard');
    assert.equal(fin._isFinancePage('payments'), true);
    fin._leaveChequesForSales('payments');
    assert.equal(fin._paymentsTab, 'purchases');
  }
});

test('staff without the finance page keep the bar that leads to receivables and expenses', () => {
  const staff = boot({ dashboard: false, tab: 'cheques' });
  assert.equal(staff._menuPageFor('payments'), 'payments');
  assert.equal(staff._isFinancePage('payments'), true);
  assert.equal(boot({ dashboard: false, payments: false, reminders: true })._isFinancePage('payments'), true);
  assert.equal(boot({ dashboard: false, payments: false, reminders: false })._isFinancePage('payments'), false);
});

test('recording buttons keep only sale and receipt in the top bar and require payments permission', () => {
  const count = context => (context.salesRecordButtonsHtml().match(/<button/g) || []).length;
  assert.equal(count(boot()), 2);
  assert.equal(count(boot({ invoices: true })), 2);
  assert.equal(count(boot({ payments: false })), 0);
  assert.match(finance, /invoice-add" onclick="openInvoiceForm\(\)">\+ \$\{t\('فاکتور جدید'/);
});

test('the reminder count shows on one bottom button only', () => {
  const context = boot();
  assert.match(context._bnBadgeHtml('dashboard', ['home', 'dashboard']), /bn-reminder-badge/);
  assert.match(context._bnBadgeHtml('dashboard', ['payments', 'dashboard']), /bn-reminder-badge/);
  assert.equal(context._bnBadgeHtml('payments', ['payments', 'dashboard']), '');
  assert.match(context._bnBadgeHtml('payments', ['home', 'payments']), /bn-reminder-badge/);
  assert.match(app, /const BN_FILL_POOL = \[[^\]]*'payments'/);
});

test('the summary counts only this month, leaves unsettled cheques out and adds up what is owed', () => {
  const context = vm.createContext({
    DateService: {
      currentMonth: () => ({ y: 1405, m: 10 }),
      monthOf: date => { const [y, m] = String(date).split('/').map(Number); return y && m ? { y, m } : null; },
    },
    _moneyCurrency: currency => currency || 'تومان', _mainCurrency: () => 'تومان',
    _studentsForFinance: () => [{ balance: 700, fxBooks: [] }, { balance: -50, fxBooks: [{ currency: 'USD', balance: 20 }] }, { balance: 0 }],
    _db: {
      packages: [
        { start_date: '1405/10/01', total_amount: 1000, initial_cost: 200 }, { start_date: '1405/10/02', total_amount: 30, currency: 'USD' },
        { start_date: '1405/09/30', total_amount: 9000 }, { start_date: '1404/10/01', total_amount: 9000 }, { total_amount: 9000 }],
      payments: [
        { date_jalali: '1405/10/03', amount: 400 }, { date_jalali: '1405/10/03', amount: 50, cheque: { status: 1 } },
        { date_jalali: '1405/10/03', amount: 9000, cheque: { status: 0 } }, { date_jalali: '1405/09/03', amount: 9000 }],
    },
  });
  vm.runInContext(fn(finance, '_receiptState'), context);
  vm.runInContext(fn(finance, 'salesSummaryFigures'), context);
  const figures = context.salesSummaryFigures();
  assert.equal(JSON.stringify([...figures.sales]), JSON.stringify([['تومان', 1200], ['USD', 30]]));
  assert.equal(JSON.stringify([...figures.receipts]), JSON.stringify([['تومان', 450]]));
  assert.equal(JSON.stringify([...figures.debt]), JSON.stringify([['تومان', 700], ['USD', 20]]));
  });

test('the summary is hidden from staff without the payments permission and on the balances tab', () => {
  const context = boot({ payments: false });
  Object.assign(context, { window: {}, salesSummaryInnerHtml: () => 'x' });
  vm.runInContext(fn(finance, 'salesSummaryHtml'), context);
  assert.equal(context.salesSummaryHtml('purchases'), '');
  context._teamPerm = () => true;
  assert.match(context.salesSummaryHtml('purchases'), /id="sales-summary"/);
  assert.equal(context.salesSummaryHtml('families'), '');
});

test('sale and receipt have their own shortcuts and no two defaults clash', () => {
  const block = app.slice(app.indexOf('const _TP_SHORTCUT_DEFS'), app.indexOf('const _TP_SHORTCUT_MOD_CODES'));
  const combos = [...block.matchAll(/id: '(\w+)'.*?combo: \{ (\w+): true, code: '(\w+)'/g)].map(m => [m[1], m[2] + m[3]]);
  assert.ok(combos.some(([id]) => id === 'sale') && combos.some(([id]) => id === 'receipt'));
  assert.equal(new Set(combos.map(([, combo]) => combo)).size, combos.length);
});

test('finance expense nav says «هزینه و بدهی» and shows supplier debts tab only when suppliers are enabled and accessible', () => {
  const extra = read('app-extra.js');
  const sb = vm.createContext({
    currentPage: 'expenses', _paymentsTab: 'purchases', _expensesMainTab: 'expenses',
    _db: { loans: [] }, canSup: true, supMod: true,
    _teamCan: p => p === 'suppliers' ? sb.canSup : true,
    _teamPerm: () => true,
    _moduleEnabled: k => k === 'suppliers' ? sb.supMod : true,
    document: { getElementById: () => null }, fa: String,
  });
  vm.runInContext(fn(app, '_canSeeSupplierDebts'), sb);
  vm.runInContext(fn(app, '_financeNavHtml'), sb);
  vm.runInContext(fn(extra, '_expensesMainTabsHtml'), sb);
  assert.match(sb._financeNavHtml(), /هزینه و بدهی/);
  assert.match(sb._expensesMainTabsHtml(2), /بدهی به تأمین‌کنندگان \(2\)/);
  sb.supMod = false;
  assert.doesNotMatch(sb._financeNavHtml(), /هزینه و بدهی/);
  assert.match(sb._expensesMainTabsHtml(2), /وام‌ها و اقساط/);
  assert.doesNotMatch(sb._expensesMainTabsHtml(2), /بدهی به تأمین‌کنندگان/);
  sb.supMod = true; sb.canSup = false;
  assert.doesNotMatch(sb._financeNavHtml(), /هزینه و بدهی/);
  assert.match(sb._expensesMainTabsHtml(2), /وام‌ها و اقساط/);
  assert.doesNotMatch(sb._expensesMainTabsHtml(2), /بدهی به تأمین‌کنندگان/);
});

test('page back history restores previous page and tab, and modal back returns to previous modal', async () => {
  const btn = { hidden: true };
  let rendered = 0;
  const sb = vm.createContext({
    window: {},
    location: { hash: '' },
    currentPage: 'payments',
    _paymentsTab: 'purchases',
    _studentsTab: 'sessions',
    _expensesMainTab: 'expenses',
    document: { getElementById: id => id === 'topbar-back-btn' ? btn : null },
    updatePageTitle() {},
    setActiveMenu() {},
    renderPage() { rendered++; sb._tpRecordPageVisit(); },
    closeModal() {},
  });
  for (const name of ['_tpCurrentRouteState', '_tpRouteKey', '_tpUpdateBackBtn', '_tpRecordPageVisit', '_tpGoBackPage', '_tpModalGoBack']) {
    vm.runInContext(fn(app, name), sb);
  }
  sb._tpRecordPageVisit();
  assert.equal(btn.hidden, true);
  sb._paymentsTab = 'families';
  sb._tpRecordPageVisit();
  assert.equal(btn.hidden, false);
  sb.currentPage = 'suppliers';
  sb._tpRecordPageVisit();
  sb._tpGoBackPage();
  assert.equal(sb.currentPage, 'payments');
  assert.equal(sb._paymentsTab, 'families');
  assert.equal(btn.hidden, false);
  sb._tpGoBackPage();
  assert.equal(sb.currentPage, 'payments');
  assert.equal(sb._paymentsTab, 'purchases');
  assert.equal(btn.hidden, true);
  assert.equal(rendered, 2);

  let restored = false;
  sb.window._tpModalBackStack = [{ label: 'بازگشت به ثبت فروش', fn: () => { restored = true; } }];
  await sb._tpModalGoBack();
  assert.equal(restored, true);
  assert.equal(sb.window._tpModalBackStack.length, 0);
});
