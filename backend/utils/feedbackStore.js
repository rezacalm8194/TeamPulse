'use strict';

// جدول نظرسنجی کارها؛ هم دکمه «گرفتن نظر مشتری» از آن استفاده می‌کند، هم پیام خودکار فردای نوبت.
const { randomBytes } = require('node:crypto');

const SHORT_CODE = /^[A-Za-z0-9_-]{12}$/;
const ready = new WeakSet();

function ensureFeedbackSchema(db) {
  if (ready.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS todo_feedback_surveys (
      token TEXT PRIMARY KEY NOT NULL,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL,
      todo_id TEXT NOT NULL,
      staff_id TEXT NOT NULL DEFAULT '',
      staff_name TEXT NOT NULL DEFAULT '',
      student_id TEXT NOT NULL DEFAULT '',
      customer_name TEXT NOT NULL DEFAULT '',
      business_name TEXT NOT NULL DEFAULT '',
      task_title TEXT NOT NULL,
      rating INTEGER CHECK (rating BETWEEN 1 AND 5),
      comment TEXT CHECK (length(comment) <= 500),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      submitted_at TEXT,
      UNIQUE (account_id, workspace_id, todo_id)
    );
  `);
  const columns = db.prepare('PRAGMA table_info(todo_feedback_surveys)').all().map(c => c.name);
  if (!columns.includes('short_code')) db.exec('ALTER TABLE todo_feedback_surveys ADD COLUMN short_code TEXT');
  // عنوانی که مشتری می‌بیند؛ task_title عنوان داخلی کار است و فقط در گزارش خود کسب‌وکار می‌آید.
  if (!columns.includes('public_title')) db.exec("ALTER TABLE todo_feedback_surveys ADD COLUMN public_title TEXT NOT NULL DEFAULT ''");
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_short_code ON todo_feedback_surveys(short_code) WHERE short_code IS NOT NULL');
  ready.add(db);
}

function siteOrigin() {
  return process.env.TP_ENV === 'staging' ? 'https://staging.teampulse.ir' : 'https://teampulse.ir';
}

// نظرسنجی این کار را می‌سازد یا همان قبلی را برمی‌گرداند؛ کد کوتاه فقط برای جا شدن لینک در پیامک است.
function ensureSurvey(db, s) {
  ensureFeedbackSchema(db);
  const find = db.prepare('SELECT * FROM todo_feedback_surveys WHERE account_id=? AND workspace_id=? AND todo_id=?');
  db.prepare(`INSERT INTO todo_feedback_surveys
    (token,account_id,workspace_id,todo_id,staff_id,staff_name,student_id,customer_name,business_name,task_title)
    VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(account_id,workspace_id,todo_id) DO NOTHING`)
    .run(randomBytes(24).toString('base64url'), s.accountId, s.workspaceId, s.todoId, s.staffId || '',
      s.staffName || '', s.studentId || '', s.customerName || '', s.businessName || '', s.taskTitle || 'خدمت انجام‌شده');
  let row = find.get(s.accountId, s.workspaceId, s.todoId);
  const studentId = String(s.studentId || '');
  if (!row.submitted_at && row.student_id !== studentId) {
    // نوبت به مشتری دیگری رسیده: لینک قبلی از کار می‌افتد و نظرسنجی به نام مشتری تازه می‌شود.
    db.prepare(`UPDATE todo_feedback_surveys SET token=?, short_code=NULL, student_id=?, customer_name=? WHERE token=? AND submitted_at IS NULL`)
      .run(randomBytes(24).toString('base64url'), studentId, s.customerName || '', row.token);
    row = find.get(s.accountId, s.workspaceId, s.todoId);
  }
  if (!row.submitted_at && row.public_title !== (s.publicTitle || '')) {
    db.prepare('UPDATE todo_feedback_surveys SET public_title=? WHERE token=?').run(s.publicTitle || '', row.token);
    row = find.get(s.accountId, s.workspaceId, s.todoId);
  }
  if (!row.short_code) {
    db.prepare('UPDATE todo_feedback_surveys SET short_code=? WHERE token=? AND short_code IS NULL')
      .run(randomBytes(9).toString('base64url'), row.token);
    row = find.get(s.accountId, s.workspaceId, s.todoId);
  }
  return row;
}

// نام خدمت برای مشتری: فقط فیلد «خدمت» یا نام فرم. عنوان و یادداشت کار ممکن است نوشته داخلی باشد.
function publicServiceName(todo) {
  const text = value => String(value ?? '').trim().slice(0, 80);
  const field = (todo?.form?.fields || []).find(f => /خدمت|خدمات|سرویس|service/i.test(String(f?.label || ''))
    && ['text', 'select', undefined, ''].includes(f.type) && text(todo.form_values?.[f.id]));
  return field ? text(todo.form_values[field.id]) : text(todo?.form?.name);
}

function surveyByShortCode(db, code) {
  return SHORT_CODE.test(String(code || ''))
    ? db.prepare('SELECT * FROM todo_feedback_surveys WHERE short_code=?').get(String(code)) : undefined;
}

module.exports = { ensureFeedbackSchema, ensureSurvey, surveyByShortCode, publicServiceName, siteOrigin };
