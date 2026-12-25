'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { computePushDueIndex } = require('../utils/pushDueIndex');

test('cheque reminders schedule both advance and due-day pushes and resolve supplier names for outgoing cheques', () => {
  const now = new Date('2026-12-25T05:00:00Z'); // ~1405/10/04
  const userData = {
    meta: { mainCurrency: 'تومان', timezone: 'Asia/Tehran' },
    students: [{ id: 10, name: 'علی', lname: 'محمدی' }],
    suppliers: [{ id: 77, name: 'شرکت', lname: 'تأمین‌پارس' }],
    reminders: [
      {
        id: 1,
        source: 'cheque_due',
        cheque_collection: 'payments',
        cheque_record_id: 100,
        student_id: 10,
        title: 'سررسید چک دریافتی مشتری',
        note: 'سررسید چک: 1405/10/07 · شناسه: 1234567890123456',
        amount: 5000000,
        currency: 'تومان',
        due_date_jalali: '1405/10/04',
        cheque_due_jalali: '1405/10/07',
        cheque_sayad_pending: true,
        done: false,
      },
      {
        id: 2,
        source: 'cheque_due',
        cheque_collection: 'expenses',
        cheque_record_id: 200,
        student_id: 77,
        title: 'سررسید چک پرداختی (تأمین موجودی)',
        note: 'سررسید چک: 1405/10/07 · شناسه: 9999888877776666',
        amount: 8000000,
        currency: 'تومان',
        due_date_jalali: '1405/10/04',
        cheque_due_jalali: '1405/10/07',
        cheque_sayad_pending: true,
        done: false,
      },
    ],
  };

  const out = computePushDueIndex('acc1', userData, now, new Set());
  const items = out.items || [];

  // Incoming cheque: advance push + due-day push
  const inAdvance = items.find(i => i.deliveryKey === 'financial:acc1:1:1405/10/04');
  const inDueDay = items.find(i => i.deliveryKey === 'cheque-due-day:acc1:1:1405/10/07');
  assert.ok(inAdvance, 'incoming advance reminder should be indexed');
  assert.ok(inDueDay, 'incoming due-day reminder should be indexed');
  assert.equal(inAdvance.payload.personName, 'علی محمدی');
  assert.match(inDueDay.payload.title, /چک دریافتی/);
  assert.match(inDueDay.payload.note, /صیاد تأیید نشده/);

  // Outgoing cheque: advance push + due-day push + supplier name resolved
  const outAdvance = items.find(i => i.deliveryKey === 'financial:acc1:2:1405/10/04');
  const outDueDay = items.find(i => i.deliveryKey === 'cheque-due-day:acc1:2:1405/10/07');
  assert.ok(outAdvance, 'outgoing advance reminder should be indexed');
  assert.ok(outDueDay, 'outgoing due-day reminder should be indexed');
  assert.equal(outAdvance.payload.personName, 'شرکت تأمین‌پارس');
  assert.equal(outDueDay.payload.personName, 'شرکت تأمین‌پارس');
  assert.match(outDueDay.payload.title, /چک پرداختی/);
});
