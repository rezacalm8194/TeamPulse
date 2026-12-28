// ۱۴۰۵/۱۰/۰۳: «نگاه سریع به مشتری» در فرم فاکتور، جزئیات مشتری و آمادگی جلسه.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.resolve(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const start = app.indexOf('function _glanceAgo(');
const code = app.slice(start, app.indexOf('function _renderInvoiceCustomerMeta(', start));

const TODAY = 14051003;
const key = s => Number(String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\D/g, '')) || 0;
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function setup({ perms = null, db = {} } = {}) {
  const can = k => !perms || perms.includes(k);
  const _db = {
    students: [{ id: 1, name: 'سارا', pinned_note: 'پوست <b>حساس</b>', contact_history: [
      { type: 'call', result: 'پاسخ داد', note: 'قیمت پرسید', at: '1405/10/01' }] }],
    packages: [
      { id: 1, student_id: 1, type_id: 7, invoice_id: 'a', start_date: '1405/09/20', total_amount: 100, quantity: 1 },
      { id: 2, student_id: 1, type_id: 8, invoice_id: 'a', start_date: '1405/09/20', total_amount: 50, quantity: 2 },
      { id: 3, student_id: 1, type_id: 9, start_date: '1405/08/01', total_amount: 30, quantity: 1 },
      { id: 4, student_id: 1, type_id: 7, opening_balance: true, start_date: '1405/10/02', total_amount: 999 },
    ],
    package_types: [{ id: 7, label: 'کرم' }, { id: 8, label: 'صابون' }],
    sessions: [
      { id: 1, student_id: 1, date_jalali: '1405/09/25', note: 'از کرم راضی نبود', rating: 'dislike',
        followups: [{ id: 1, text: 'نمونه بیاورم', done: false, due_date_jalali: '1405/09/30' }, { id: 2, text: 'تمام', done: true }] },
      { id: 2, student_id: 1, date_jalali: '1405/10/20', note: 'نوبت آینده' },
    ],
    todos: [{ id: 1, title: 'تماس برای رنگ', date_jalali: '1405/10/05' }, { id: 2, title: 'خودکار', source: 'auto_x' }],
    ...db,
  };
  const label = id => ({ 7: 'کرم', 8: 'صابون', 9: 'قدیمی' }[id]);
  const c = vm.createContext({
    _db, META: { sessionSingular: 'مراجعه' }, CONTACT_TYPES: { call: 'تماس' }, console,
    _invoiceText: v => v, fmt: String, fa: String, escapeHtml: esc, escapeAttr: v => esc(JSON.stringify(v)),
    _jalaliKey: key, _jalaliToday: () => TODAY, _daysUntil: d => key(d) - TODAY, DateService: { disp: v => v },
    excerpt: (s, n) => s.trim().slice(0, n), studentIsoJalali: v => v || '',
    _teamCanWriteOwnerStudents: () => can('students') || can('sessions'), _teamPerm: can, _moduleEnabled: () => true,
    _teamCanSeeFinanceAmounts: () => can('payments'), _sessionRatingValue: v => (v === 'like' || v === 'dislike' ? v : ''),
    _rowsForStudent: (col, id) => (_db[col] || []).filter(r => r.student_id === id),
    _studentListSummary: s => ({ packages: _db.packages.filter(p => p.student_id === s.id).map(p => ({ id: p.id, type_label: label(p.type_id), quantity: p.quantity })) }),
    customerContactHistory: s => s.contact_history || [], _studentTodoRows: () => _db.todos,
    _studentTodoDone: t => !!t.done, _studentTodoDate: t => t.date_jalali || '',
    _moneyCurrency: v => v || 'تومان', _moneyLabel: n => `${n} تومان`, _invoiceQuantityInput: String,
  });
  vm.runInContext(code, c);
  return c;
}
const summary = html => html.match(/<summary>([\s\S]*?)<\/summary>/)[1];

test('closed line shows only the last purchase and the last conversation date', () => {
  const html = setup().customerGlanceHtml(1, 'invoice');
  assert.doesNotMatch(html, /<details[^>]*open/);
  assert.match(summary(html), /آخرین خرید: .*کرم · آخرین صحبت: 2 روز پیش/);
  assert.doesNotMatch(summary(html), /حساس|قیمت|تومان|ناراضی|راضی/);
});

test('invoice lines are one purchase, opening balance is not a purchase, future sessions are not conversations', () => {
  const data = setup()._customerGlanceData(1);
  assert.deepEqual(Array.from(data.buys, b => b.items.length), [2, 1]);
  assert.deepEqual(Array.from(data.talks, x => x.kind), ['contact', 'session']);
  assert.deepEqual(Array.from(data.promises, x => x.text), ['نمونه بیاورم', 'تماس برای رنگ']);
  assert.equal(data.rating.value, 'dislike');
});

test('only catalog products get an add button, only in the invoice, and notes are escaped', () => {
  const c = setup();
  const html = c.customerGlanceHtml(1, 'invoice');
  assert.equal(html.match(/addInvoiceGlanceItem\(/g).length, 2);
  assert.match(html, /150 تومان/);
  assert.match(html, /پوست &lt;b&gt;حساس/);
  assert.doesNotMatch(c.customerGlanceHtml(1, 'detail'), /addInvoiceGlanceItem/);
});

test('staff see only what their access allows', () => {
  const sessions = setup({ perms: ['sessions'] }).customerGlanceHtml(1, 'detail');
  assert.doesNotMatch(sessions, /تومان/);
  assert.match(sessions, /از کرم راضی نبود/);
  const finance = setup({ perms: ['payments'] }).customerGlanceHtml(1, 'invoice');
  assert.match(finance, /تومان/);
  assert.doesNotMatch(finance, /حساس|قیمت پرسید|راضی|نمونه بیاورم/);
});

test('prep window gets purchases and contacts without repeating its own sections', () => {
  const html = setup().customerGlanceHtml(1, 'prep');
  assert.match(html, /کرم[\s\S]*قیمت پرسید/);
  assert.doesNotMatch(html, /<details|حساس|از کرم راضی نبود|نمونه بیاورم/);
});

test('a customer without history never looks new while history is loading or incomplete', () => {
  const c = setup({ db: { students: [{ id: 1 }], packages: [], sessions: [], todos: [] } });
  assert.match(c.customerGlanceHtml(1, 'invoice', { loading: true }), /در حال آوردن/);
  assert.match(c.customerGlanceHtml(1, 'invoice'), /هنوز خرید یا صحبتی/);
  assert.doesNotMatch(c.customerGlanceHtml(1, 'invoice', { partial: true }), /هنوز خرید/);
  assert.match(c.customerGlanceHtml(1, 'invoice', { partial: true }), /کامل بار نشد/);
  assert.equal(c.customerGlanceHtml(1, 'detail'), '');
});

test('late history of a previous customer never replaces the current one', async () => {
  const c = setup({ db: { students: [{ id: 1, name: 'الف' }, { id: 2, name: 'ب' }] } });
  const waits = [];
  Object.assign(c, { _ensureCompleteBusinessParts: () => new Promise(r => waits.push(r)), _ensureDocumentParts: async () => {},
    _businessPartCompleteAndFresh: () => true, document: { activeElement: null } });
  const box = { dataset: {}, innerHTML: '', isConnected: true, contains: () => false, querySelector: () => null };
  const first = c._fillCustomerGlance(box, 1, 'invoice');
  const second = c._fillCustomerGlance(box, 2, 'invoice');
  waits[1](); await second;
  const shown = box.innerHTML;
  waits[0](); await first;
  assert.equal(box.innerHTML, shown);
  assert.doesNotMatch(shown, /کرم/);
});

test('the card is wired into all three places', () => {
  assert.match(app, /id="invoice-customer-glance"/);
  assert.match(app, /id="student-glance"/);
  assert.match(read('app-sessions.js'), /customerGlanceHtml\(sid,'prep'\)/);
});

test('the last sale note stays visible after later messages, also in the prep window', () => {
  const contacts = [
    { type: 'message', result: 'ارسال پیام', note: 'دوم', at: '1405/10/02' },
    { type: 'message', result: 'ارسال پیام', note: 'اول', at: '1405/10/01' },
    { type: 'sale', result: 'یادداشت فروش', note: 'رنگ روشن دوست دارد', at: '1405/09/29' },
  ];
  const c = setup({ db: { students: [{ id: 1, contact_history: contacts }] } });
  for (const place of ['invoice', 'detail', 'prep']) assert.match(c.customerGlanceHtml(1, place), /یادداشت فروش[\s\S]*رنگ روشن دوست دارد/, place);
  assert.doesNotMatch(summary(c.customerGlanceHtml(1, 'invoice')), /رنگ روشن/);
});

test('the purchase form shows the same history with its own add button', () => {
  const c = setup();
  const html = c.customerGlanceHtml(1, 'purchase');
  assert.equal(html.match(/addPurchaseGlanceItem\(/g).length, 2);
  assert.doesNotMatch(html, /addInvoiceGlanceItem|<details[^>]*open/);
  assert.match(html, /نکته مهم/);
  assert.match(app, /_fillCustomerGlance\(document\.getElementById\('np-customer-glance'\), studentId, 'purchase'\)/);
});

test('the add button ticks the product once, then only raises its quantity', () => {
  const c = setup();
  const cb = { checked: false }, qty = { value: '1' };
  const row = { dataset: { typeId: '7', label: 'کرم' }, style: { display: 'none' }, querySelector: q => (q === '.np-svc-cb' ? cb : qty) };
  Object.assign(c, { document: { querySelectorAll: () => [row] }, enDigits: String, showToast() {}, updateNewPurchaseSummary() {}, _npRow: () => null,
    setNewPurchaseServiceChecked: (_, on) => { cb.checked = on; } });
  c.addPurchaseGlanceItem('7');
  assert.deepEqual([cb.checked, qty.value, row.style.display], [true, '1', '']);
  c.addPurchaseGlanceItem('7');
  assert.equal(qty.value, '2');
  c.addPurchaseGlanceItem('404');
  assert.equal(qty.value, '2');
});
