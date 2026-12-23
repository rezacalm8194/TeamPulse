'use strict';

// Phone notifications about staff requests and low customer ratings.
// Every function runs in the background and never rejects: a push problem must not touch the API answer.

const KIND_LABELS = { leave_day: 'مرخصی روزانه', leave_hour: 'مرخصی ساعتی', late: 'اعلام تأخیر', other: 'هماهنگی کاری' };
const fa = value => String(value ?? '').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const lower = value => String(value || '').trim().toLowerCase();
const clip = (value, limit) => {
  const line = String(value || '').replace(/\s+/g, ' ').trim();
  return line.length > limit ? line.slice(0, limit - 1).trimEnd() + '…' : line;
};

function requestSummary(row) {
  const time = row.kind === 'leave_hour' ? ` از ${row.from_time} تا ${row.to_time}`
    : row.kind === 'late' && row.to_time ? ` رسیدن ساعت ${row.to_time}` : '';
  return `${KIND_LABELS[row.kind] || 'درخواست'} · ${fa(row.date_jalali + time)}`;
}

// reminders.js starts the reminder cron when loaded, so it is only touched when something is really sent.
function defaultTransport() {
  if (process.env.TP_ENV === 'staging' || process.env.NODE_ENV === 'test') return null;
  const { isOwnerSubscription, sendPushSubscriptions } = require('../routes/reminders');
  return { isOwnerSubscription, send: sendPushSubscriptions };
}

module.exports = function createStaffPush({ db, canAccessWorkspace, getTeamGrant, loadStaff, transport = defaultTransport }) {
  const background = task => new Promise(resolve => setImmediate(resolve)).then(async () => {
    const push = transport();
    if (push) await task(push);
  }).catch(error => console.error('[Push] staff notification failed:', error.message));

  const subscriptions = (owner, workspaceId) => db.prepare(`
    SELECT id, endpoint, subscription, subscriber_user_id, subscriber_email, member_email, scope
    FROM push_subscriptions WHERE account_id=? AND COALESCE(workspace_id,'default')=?
  `).all(owner, workspaceId);
  const emailOf = sub => lower(sub.member_email || sub.subscriber_email);

  // The owner and teammates who may open the staff page, by the same rules the API applies right now.
  async function managers(push, owner, workspaceId, requester) {
    const subs = subscriptions(owner, workspaceId);
    const isRequester = sub => !!requester && sub.scope === 'team' && emailOf(sub) === lower(requester.member_email);
    // A device the requester uses gets nothing, even if an old manager login is still registered on it.
    const blocked = new Set(subs.filter(isRequester).map(sub => sub.endpoint));
    const ownerEmail = lower(db.prepare('SELECT email FROM accounts WHERE id=?').get(owner)?.email);
    let staff;
    const out = [];
    for (const sub of subs) {
      if (blocked.has(sub.endpoint)) continue;
      if (push.isOwnerSubscription(sub, owner, ownerEmail)) { out.push(sub); continue; }
      const email = emailOf(sub);
      if (sub.scope !== 'team' || !email || String(sub.subscriber_user_id || '') === owner) continue;
      const req = { user: { id: String(sub.subscriber_user_id || ''), email } };
      if (!canAccessWorkspace(req, owner, workspaceId)) continue;
      const grant = getTeamGrant(req, owner, workspaceId);
      if (!grant?.permissions?.includes('staff')) continue;
      const staffId = String(grant.staffId || '');
      if (requester && staffId && staffId === requester.staff_id) continue;
      if (staffId) {
        staff ||= await loadStaff(owner, workspaceId);
        if (staff.some(person => String(person?.id) === staffId && [false, 0].includes(person.is_active))) continue;
      }
      out.push(sub);
    }
    return out;
  }

  const staffEmails = (owner, workspaceId, staffId, email) => new Set([lower(email), ...(staffId
    ? db.prepare("SELECT member_email FROM team_access_grants WHERE owner_account_id=? AND workspace_id=? AND staff_id=? AND status='active'")
      .all(owner, workspaceId, String(staffId)).map(row => lower(row.member_email)) : [])].filter(Boolean));

  return {
    // «بررسی همکار»: the reviewer hears about finished work, the doer about returned work, the owner about final approvals.
    taskReview: (owner, workspaceId, { kind, todo }, actorId) => background(async push => {
      const subs = subscriptions(owner, workspaceId);
      const title = clip(todo.title, 80) || 'کار';
      let to, head, body = title;
      if (kind === 'approval') {
        if (actorId === String(owner)) return;
        const ownerEmail = lower(db.prepare('SELECT email FROM accounts WHERE id=?').get(owner)?.email);
        to = subs.filter(sub => push.isOwnerSubscription(sub, owner, ownerEmail));
        head = '⏳ یک کار منتظر تأیید نهایی شماست';
      } else {
        const emails = kind === 'review'
          ? staffEmails(owner, workspaceId, todo.reviewer_id, todo.reviewer_email)
          : staffEmails(owner, workspaceId, todo.assignee_id || todo.staff_id, todo.assignee_email);
        to = subs.filter(sub => sub.scope === 'team' && emails.has(emailOf(sub)));
        head = kind === 'review' ? '⏳ یک کار منتظر بررسی توست' : '↩ یک کار برای اصلاح برگشت';
        if (kind === 'returned') body += ` — ${clip(todo.return_reason, 120)}`;
      }
      await push.send(to, head, body, { kind: 'task-review', tag: `task-review-${kind}-${workspaceId}-${todo.id}`, url: '/app#todolist', exactTitle: true });
    }),
    requestCreated: row => background(async push => {
      const subs = await managers(push, row.account_id, row.workspace_id, row);
      const reason = clip(row.reason, 100);
      await push.send(subs, `📩 درخواست جدید از ${clip(row.staff_name, 60) || 'پرسنل'}`, requestSummary(row) + (reason ? ` — ${reason}` : ''),
        { kind: 'staff-request', tag: `staff-request-${row.id}`, url: '/app#staff', exactTitle: true });
    }),
    requestDecided: row => background(async push => {
      const subs = subscriptions(row.account_id, row.workspace_id).filter(sub => sub.scope === 'team' && emailOf(sub) === lower(row.member_email));
      const note = clip(row.manager_note, 120);
      await push.send(subs, row.status === 'approved' ? '✓ درخواست شما تأیید شد' : '✕ درخواست شما رد شد',
        requestSummary(row) + (note ? `\nپاسخ مدیر: ${note}` : ''),
        { kind: 'staff-answer', tag: `staff-answer-${row.id}`, url: '/app#my-page', exactTitle: true });
    }),
    lowRating: (row, rating, comment) => background(async push => {
      const subs = await managers(push, row.account_id, row.workspace_id);
      const text = clip(comment, 120);
      await push.send(subs, `⚠️ نظر با امتیاز ${fa(rating)} از ۵ ثبت شد`, (clip(row.staff_name || row.task_title, 80) || 'نظر مشتری') + (text ? ` — ${text}` : ''),
        { kind: 'staff-feedback', tag: `staff-feedback-${row.workspace_id}-${row.todo_id}`, url: '/app#staff', exactTitle: true });
    }),
  };
};
