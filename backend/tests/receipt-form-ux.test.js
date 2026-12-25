const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const app = read('app.js');
const finance = read('app-finance.js');
const fn = (source, name) => {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, name);
  const rest = source.slice(start);
  const line = rest.slice(0, rest.indexOf('\n'));
  return line.endsWith('}') ? line : rest.slice(0, rest.indexOf('\n}') + 2);
};
const load = (ctx, source, names) => vm.runInContext(names.map(name => fn(source, name)).join('\n'), ctx);

function dom(ids) {
  const els = Object.fromEntries(ids.map(id => [id, { id, value: '', hidden: false, innerHTML: '', textContent: '', focused: 0, focus() { this.focused++; } }]));
  return { els, document: { getElementById: id => els[id] || null } };
}

const people = [
  { id: 7, name: 'سارا', lname: 'نمونه', phone: '0912000' },
  { id: 8, name: 'علی', lname: '<b>', phone: '' },
  { id: 9, name: 'قدیمی', lname: 'نمونه', phone: '', archived: true },
];

function picker(rows = people) {
  const { els, document } = dom(['gp-student', 'gp-student-search', 'gp-student-clear', 'gp-student-results', 'gp-pkg-info']);
  const ctx = vm.createContext({
    document, refreshed: [], toasts: [], _entityWord: () => 'شاگرد',
    escapeHtml: s => String(s).replace(/</g, '&lt;'), _tpSearchNormalize: s => String(s || '').toLowerCase(),
    _studentsForFinance: () => rows, _resolveStudentFinanceSummary: id => rows.find(r => r.id === Number(id)) || null,
    updateGeneralPaymentPkgs: () => ctx.refreshed.push(els['gp-student'].value),
    showToast: (...args) => ctx.toasts.push(args),
  });
  load(ctx, finance, ['financeCustomerSearchMatch', '_gpRenderStudentResults', '_gpSetStudent', '_gpSelectStudent', '_gpOnStudentSearchInput', '_gpClearStudent', 'saveGeneralPayment']);
  return { ctx, els };
}

test('receipt form keeps #gp-student as a hidden field and preselects only a prefilled party', () => {
  const modal = fn(finance, 'openGeneralPaymentModal');
  assert.match(modal, /<input type="hidden" id="gp-student" value="">/);
  assert.doesNotMatch(modal, /<select[^>]*id="gp-student"/);
  assert.match(modal, /_gpSetStudent\(prefill\?\.party_name \? chequePrefillParty\(financeStudents, prefill\.party_name\) : null\)/);
});

test('picker searches, selects, drops the choice when the name changes, and clears', () => {
  const { ctx, els } = picker();
  ctx._gpSetStudent(null);
  assert.equal(els['gp-student'].value, '');
  assert.equal(els['gp-pkg-info'].hidden, true);

  ctx._gpOnStudentSearchInput('سارا');
  assert.match(els['gp-student-results'].innerHTML, /_gpSelectStudent\(7\)/);
  assert.doesNotMatch(els['gp-student-results'].innerHTML, /_gpSelectStudent\(8\)/);
  assert.equal(els['gp-student'].value, '', 'a single match is not chosen by itself');

  ctx._gpSelectStudent(7);
  assert.equal(els['gp-student'].value, '7');
  assert.equal(els['gp-student-search'].value, 'سارا نمونه');
  assert.equal(els['gp-student-results'].hidden, true);
  assert.equal(els['gp-student-clear'].hidden, false);
  assert.equal(els['gp-pkg-info'].hidden, false);
  assert.equal(ctx.refreshed.at(-1), '7');

  ctx._gpOnStudentSearchInput('سارا نمون');
  assert.equal(els['gp-student'].value, '');
  assert.equal(ctx.refreshed.at(-1), '');

  ctx._gpSelectStudent(7);
  ctx._gpClearStudent();
  assert.equal(els['gp-student'].value, '');
  assert.equal(els['gp-student-search'].value, '');
  assert.equal(els['gp-student-search'].focused, 1);
});

test('results escape names, mark archived customers and say when the list is cut', () => {
  const { ctx, els } = picker();
  ctx._gpRenderStudentResults('');
  assert.match(els['gp-student-results'].innerHTML, /&lt;b>/);
  assert.match(els['gp-student-results'].innerHTML, /بایگانی‌شده/);
  ctx._gpRenderStudentResults('ناموجود');
  assert.match(els['gp-student-results'].innerHTML, /شاگرد پیدا نشد/);
  const many = picker(Array.from({ length: 40 }, (_, i) => ({ id: i + 1, name: 'م' + i })));
  many.ctx._gpRenderStudentResults('');
  assert.equal(many.els['gp-student-results'].innerHTML.match(/np-stu-opt/g).length, 15);
  assert.match(many.els['gp-student-results'].innerHTML, /برای دیدن بقیه/);
});

test('saving without a customer explains the problem and focuses the search box', async () => {
  const { ctx, els } = picker();
  await ctx.saveGeneralPayment();
  assert.equal(ctx.toasts[0][0], 'ابتدا شاگرد را انتخاب کنید');
  assert.equal(els['gp-student-search'].focused, 1);
});

test('labels follow the receipt method and the account hint only shows for a pending cheque', () => {
  const { els, document } = dom(['gp-cheque-mode', 'gp-cheque-status', 'gp-amount-label', 'gp-date-label', 'gp-account-cheque-hint']);
  const ctx = vm.createContext({ document });
  load(ctx, app, ['_syncReceiptChequeLabels', 'toggleChequeFields']);
  const state = (mode, status) => {
    els['gp-cheque-mode'].value = mode;
    els['gp-cheque-status'].value = status;
    ctx.toggleChequeFields('gp');
    return [els['gp-amount-label'].textContent, els['gp-date-label'].textContent, !els['gp-account-cheque-hint'].hidden];
  };
  assert.deepEqual(state('cheque', '0'), ['مبلغ روی چک *', 'تاریخ دریافت چک (شمسی) *', true]);
  assert.deepEqual(state('cheque', '1'), ['مبلغ روی چک *', 'تاریخ دریافت چک (شمسی) *', false]);
  assert.deepEqual(state('other', '0'), ['مبلغ دریافتی الان *', 'تاریخ (شمسی) *', false]);
});

test('Sayad counter reads Persian, Arabic and Latin digits and flags wrong input', () => {
  const ctx = vm.createContext({});
  load(ctx, app, ['enDigits', 'fa', '_sayadCounter']);
  const at = value => { const s = ctx._sayadCounter(value); return [s.cls, s.text]; };
  assert.deepEqual(at(''), ['', '۰ / ۱۶ رقم']);
  assert.deepEqual(at('۱۲٣4'), ['', '۴ / ۱۶ رقم']);
  assert.deepEqual(at('۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶'), ['is-ok', '✓ ۱۶ رقم کامل']);
  assert.deepEqual(at('12345678901234567'), ['is-warn', '⚠️ ۱۷ / ۱۶ رقم — ۱ رقم اضافه']);
  assert.equal(at('1234-5678-9012-3456')[0], 'is-bad');
  assert.equal(at('12a')[0], 'is-bad');
});

test('cheque section has no primary button, so the form keeps a single main action', () => {
  const html = fn(app, 'chequeFieldsHtml');
  assert.doesNotMatch(html, /btn-primary/);
  assert.match(html, /updateSayadCounter\(this\)/);
  assert.match(fn(app, 'readChequeFields'), /\^\\d\{16\}\$/);
});
