const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSrc = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8');

function loadCrmMessaging() {
  const start = appSrc.indexOf('const CRM_DEFAULT_MESSAGE_TEMPLATES =');
  const end = appSrc.indexOf('function openCustomerMessageModal(', start);
  assert.ok(start >= 0 && end > start, 'CRM messaging block not found');
  const queued = [];
  let savedCount = 0;
  const ctx = vm.createContext({
    enDigits: v => String(v).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)),
    fmt: n => Number(n).toLocaleString('en-US'),
    _curLabel: () => 'تومان',
    _teamEmail: () => 'admin@test.ir',
    _queueStudentRow: s => queued.push(s.id),
    _save: () => { savedCount++; },
    META: { businessName: 'آکادمی تیم‌پالس' },
    _db: {
      meta: {},
      students: [{ id: 12, name: 'علی', lname: 'رضایی', phone: '۰۹۱۲۱۲۳۴۵۶۷', balance: 2500000, contact_history: [] }],
      sessions: [],
    },
  });
  vm.runInContext(appSrc.slice(start, end), ctx);
  ctx._queued = queued;
  ctx._getSavedCount = () => savedCount;
  return ctx;
}

test('normalizes Iranian mobile numbers for WhatsApp and SMS links', () => {
  const ctx = loadCrmMessaging();
  assert.deepEqual(JSON.parse(JSON.stringify(ctx._crmNormalizePhoneForLinks('۰۹۱۲-۱۲۳-۴۵۶۷'))), { sms: '09121234567', wa: '989121234567' });
  assert.deepEqual(JSON.parse(JSON.stringify(ctx._crmNormalizePhoneForLinks('+98 912 123 4567'))), { sms: '09121234567', wa: '989121234567' });
  assert.deepEqual(JSON.parse(JSON.stringify(ctx._crmNormalizePhoneForLinks('00989121234567'))), { sms: '09121234567', wa: '989121234567' });
  assert.deepEqual(JSON.parse(JSON.stringify(ctx._crmNormalizePhoneForLinks('9121234567'))), { sms: '09121234567', wa: '989121234567' });
});

test('renders message templates with student variables and supports custom templates', () => {
  const ctx = loadCrmMessaging();
  const vars = ctx._crmMessageVarsForStudent(ctx._db.students[0]);
  const msg = ctx._crmRenderMessageTemplate('سلام {نام} از {فروشگاه} — مانده: {مانده}', vars);
  assert.match(msg, /علی رضایی/);
  assert.match(msg, /آکادمی تیم‌پالس/);
  assert.match(msg, /2,500,000 تومان/);

  const created = ctx._crmSaveCustomTemplate('شماره کارت', 'سلام {نام}، شماره کارت ما: 6037');
  assert.ok(created && created.id);
  assert.ok(ctx._crmMessageTemplates().some(t => t.id === created.id && t.custom));
  ctx._crmDeleteCustomTemplate(created.id);
  assert.ok(!ctx._crmMessageTemplates().some(t => t.id === created.id));
});

test('logs sent messages into student contact_history and queues sync', () => {
  const ctx = loadCrmMessaging();
  const entry = ctx._crmLogSentMessage(12, 'واتساپ', 'سلام علی عزیز');
  assert.ok(entry);
  assert.equal(entry.type, 'message');
  assert.equal(entry.result, 'ارسال پیام (واتساپ)');
  assert.equal(ctx._db.students[0].contact_history.length, 1);
  assert.ok(ctx._db.students[0].last_activity_at);
  assert.deepEqual(ctx._queued, [12]);
  assert.ok(ctx._getSavedCount() >= 1);
});
