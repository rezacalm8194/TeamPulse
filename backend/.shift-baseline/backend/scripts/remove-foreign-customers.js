// backend/scripts/remove-foreign-customers.js
//
// پاک کردن مشتریانِ یک حساب که اشتباهاً در حساب شخص دیگری ذخیره شده‌اند
// (۱۴۰۵/۰۹/۱۰: مشتریان مدیر در حساب شخصی فاطمه، از باگ ذخیره‌ی بستن صفحه
// هنگام خروج هم‌تیمی از حساب کارفرما).
//
// فقط ردیفی پاک می‌شود که در حساب منبع با «همان شناسه و همان نام» وجود دارد،
// به‌اضافه‌ی نوبت/پرداخت/بسته/... همان مشتری‌ها در حساب آلوده. برای هر ردیف
// حذف‌شده tombstone ثبت می‌شود تا کشِ گوشیِ صاحب حساب آن را برنگرداند.
// قبل از تغییر، یک نسخه‌ی پشتیبان (version) از حساب آلوده ساخته می‌شود.
//
// اجرا (روی سرور، داخل پوشه‌ی backend):
//   node scripts/remove-foreign-customers.js --victim fatemeh@x.com --source manager@x.com            → فقط گزارش
//   node scripts/remove-foreign-customers.js --victim fatemeh@x.com --source manager@x.com --apply    → اعمال
// اختیاری: --victim-workspace <id> --source-workspace <id> (پیش‌فرض default)
// --todos: کارها و موارد مرکز دانشِ کپی‌شده (همان شناسه و همان عنوان) هم پاک شوند.
//          بدون آن فقط فهرستشان چاپ می‌شود. سابقه‌ی همان کارها هم پاک می‌شود.

const path = require('path');
const db = require(path.join(__dirname, '..', 'config', 'database'));
const { loadWorkspaceDocument, writeWorkspaceDocument } = require('../utils/documentStore');
const { saveVersionSnapshot, saveVersionSnapshotParts } = require('../utils/versionSnapshots');
const { workspaceStorageKey } = require('../utils/teamAccessSchema');
const { BUSINESS_COLLECTIONS } = require('../utils/businessStore');

const RELATED = ['sessions', 'payments', 'packages', 'purchases', 'wallet_tx', 'reminders', 'topics', 'key_events'];

function arg(name, fallback = '') {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const APPLY = process.argv.includes('--apply');
const WITH_TODOS = process.argv.includes('--todos');
const victimEmail = arg('--victim').trim().toLowerCase();
const sourceEmail = arg('--source').trim().toLowerCase();
if (!victimEmail || !sourceEmail) {
  console.error('استفاده: --victim <ایمیل حساب آلوده> --source <ایمیل صاحب واقعی مشتریان> [--apply]');
  process.exit(1);
}

function accountId(email) {
  const row = db.prepare('SELECT id, email FROM accounts WHERE lower(trim(email))=?').get(email);
  if (!row) { console.error('حسابی با این ایمیل نیست: ' + email); process.exit(1); }
  return String(row.id);
}
const norm = v => String(v || '').replace(/\s+/g, ' ').replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').trim().toLowerCase();
const studentName = s => norm([s?.name, s?.lname || s?.last_name || s?.family].filter(Boolean).join(' '));
const studentIdOf = row => {
  const v = row?.student_id ?? row?.studentId ?? row?.client_id ?? row?.customer_id;
  return v == null || v === '' ? '' : String(v);
};

const victimKey = workspaceStorageKey(accountId(victimEmail), arg('--victim-workspace', 'default'));
const sourceKey = workspaceStorageKey(accountId(sourceEmail), arg('--source-workspace', 'default'));
if (victimKey === sourceKey) { console.error('حساب آلوده و منبع یکی هستند'); process.exit(1); }

const victim = loadWorkspaceDocument(db, victimKey);
const source = loadWorkspaceDocument(db, sourceKey);
if (!victim?.data) { console.error('حساب آلوده داده‌ای ندارد'); process.exit(1); }
if (!source?.data) { console.error('حساب منبع داده‌ای ندارد'); process.exit(1); }

const sourceById = new Map((source.data.students || []).map(s => [String(s?.id), s]));
const foreignIds = new Set();
const ownStudents = [];
(victim.data.students || []).forEach(s => {
  const match = sourceById.get(String(s?.id));
  if (match && studentName(match) && studentName(match) === studentName(s)) foreignIds.add(String(s.id));
  else ownStudents.push(s);
});

console.log(`\nحساب آلوده: ${victimEmail} (${victimKey})`);
console.log(`حساب منبع:  ${sourceEmail} (${sourceKey})`);
console.log(`مشتریان حساب آلوده: ${(victim.data.students || []).length} — کپی‌شده از منبع: ${foreignIds.size} — متعلق به خودش (دست نمی‌خورد): ${ownStudents.length}`);
(victim.data.students || []).filter(s => foreignIds.has(String(s.id))).forEach(s => console.log('  ✗ ' + (studentName(s) || '(بی‌نام)') + '  #' + s.id));
if (ownStudents.length) {
  console.log('مشتریانی که می‌مانند:');
  ownStudents.forEach(s => console.log('  ✓ ' + (studentName(s) || '(بی‌نام)') + '  #' + s.id));
}

const removed = { students: [...foreignIds] };
RELATED.forEach(key => {
  const rows = Array.isArray(victim.data[key]) ? victim.data[key] : [];
  removed[key] = rows.filter(r => foreignIds.has(studentIdOf(r))).map(r => String(r.id)).filter(Boolean);
  if (removed[key].length) console.log(`  ${key}: ${removed[key].length} ردیف وابسته`);
});

// بخش‌های دیگر: ردیف‌هایی با همان شناسه و همان عنوانِ حساب منبع.
// staff/expenses/families فقط گزارش می‌شوند؛ todos/instructions با --todos پاک می‌شوند.
const label = r => norm(r?.title || r?.name || r?.description || '');
const similar = {};
['staff', 'todos', 'instructions', 'expenses', 'families'].forEach(key => {
  const src = new Map((Array.isArray(source.data[key]) ? source.data[key] : []).map(r => [String(r?.id), label(r)]));
  similar[key] = (Array.isArray(victim.data[key]) ? victim.data[key] : []).filter(r => src.has(String(r?.id)) && label(r) && src.get(String(r?.id)) === label(r));
  if (!similar[key].length) return;
  const removable = key === 'todos' || key === 'instructions';
  console.log(`\n  ⚠️ ${key}: ${similar[key].length} ردیف مشابه حساب منبع` + (removable ? (WITH_TODOS ? ' (پاک می‌شود)' : ' (برای پاک کردن: --todos)') : ' (دست نمی‌خورد؛ جدا بررسی شود)'));
  similar[key].slice(0, 25).forEach(r => {
    const bits = [];
    if (key === 'todos') {
      bits.push(r.done ? 'انجام‌شده' : 'باز');
      if (r.archived) bits.push('بایگانی');
      if (r.date_jalali) bits.push(r.date_jalali);
      if (r.assigned_to || r.assignee) bits.push('مسئول: ' + (r.assigned_to || r.assignee));
      if (r.category) bits.push(r.category);
    }
    console.log('     - ' + String(r?.title || r?.name || '').slice(0, 70) + (bits.length ? '  [' + bits.join('، ') + ']' : ''));
  });
  if (similar[key].length > 25) console.log(`     … و ${similar[key].length - 25} مورد دیگر`);
});
if (WITH_TODOS) {
  removed.todos = similar.todos.map(r => String(r.id));
  // موردی از مرکز دانش که زیرمجموعه‌ی خودِ حساب آلوده دارد پاک نمی‌شود (یتیم نشوند)
  const instrIds = new Set(similar.instructions.map(r => String(r.id)));
  const victimInstr = Array.isArray(victim.data.instructions) ? victim.data.instructions : [];
  removed.instructions = [...instrIds].filter(id => {
    const ownChild = victimInstr.some(r => String(r?.parent_id ?? '') === id && !instrIds.has(String(r.id)));
    if (ownChild) console.log(`  ↳ مرکز دانش #${id} زیرمجموعه‌ی خود حساب دارد؛ دست نمی‌خورد`);
    return !ownChild;
  });
}
const todoIdsRemoved = new Set(removed.todos || []);
const historyRemoved = todoIdsRemoved.size && Array.isArray(victim.data.todo_history)
  ? victim.data.todo_history.filter(h => todoIdsRemoved.has(String(h?.task_id ?? h?.todo_id ?? ''))).length : 0;
if (historyRemoved) console.log(`  todo_history: ${historyRemoved} ردیف سابقه‌ی همان کارها`);

const total = Object.values(removed).reduce((n, ids) => n + ids.length, 0);
if (!total) { console.log('\nچیزی برای پاک کردن نیست.'); process.exit(0); }
if (!APPLY) { console.log(`\n(فقط گزارش) ${total} ردیف پاک می‌شود. برای اعمال، همین دستور را با --apply اجرا کنید.`); process.exit(0); }

// نسخه‌ی پشتیبان قبل از تغییر
if (victim.layout === 'parts') saveVersionSnapshotParts(db, victimKey, { force: true });
else saveVersionSnapshot(db, victimKey, victim.serialized || JSON.stringify(victim.data), { force: true });

const data = victim.data;
const now = new Date().toISOString();
data._deletedItems = data._deletedItems && typeof data._deletedItems === 'object' && !Array.isArray(data._deletedItems) ? data._deletedItems : {};
Object.entries(removed).forEach(([key, ids]) => {
  if (!ids.length) return;
  const drop = new Set(ids);
  data[key] = (Array.isArray(data[key]) ? data[key] : []).filter(r => !drop.has(String(r?.id)));
  data._deletedItems[key] = { ...(data._deletedItems[key] || {}) };
  ids.forEach(id => { data._deletedItems[key][id] = now; });
});
if (historyRemoved) {
  data.todo_history = data.todo_history.filter(h => !todoIdsRemoved.has(String(h?.task_id ?? h?.todo_id ?? '')));
}
data._lastSaved = Date.now();
const touched = Object.keys(removed).filter(key => removed[key].length && BUSINESS_COLLECTIONS.includes(key));
const result = writeWorkspaceDocument(db, victimKey, data, { replaceAll: true, replaceTodoCollection: todoIdsRemoved.size > 0, replaceBusinessCollections: touched });
console.log(`\n✓ ${total} ردیف پاک شد. etag جدید: ${result?.etag || '?'}`);
console.log('نسخه‌ی قبلی در «نسخه‌ها» ذخیره شد و قابل بازگردانی است.');
