'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcryptjs');
const { DATA_ROOT, loadStagingEnv, assertSafePath, withStagingDataLock } = require('../config/staging');

const USERS = [
  { id: 'staging-owner', name: 'مدیر ابزارگاه سپید', email: 'manager@toolshop.example', role: 'admin' },
  { id: 'staging-seller-1', name: 'فروشندهٔ صندوق', email: 'counter@toolshop.example', role: 'owner', permissions: ['students', 'payments'] },
  { id: 'staging-seller-2', name: 'فروشندهٔ پیگیری', email: 'followup@toolshop.example', role: 'owner', permissions: ['sessions', 'reminders'] },
];
const PRODUCTS = ['دریل', 'انبردست', 'آچار فرانسه', 'متر', 'پیچ‌گوشتی', 'آچار آلن', 'چکش', 'تراز',
  'فرز', 'مته', 'اره دستی', 'گیره', 'کاتر', 'چراغ کار', 'رابط بکس', 'سنبه', 'سوهان', 'ماسه‌ساب', 'جعبه ابزار', 'عینک ایمنی'];

function fixture() {
  const date = '۱۴۰۵/۰۹/۲۴';
  const due = '۱۴۰۵/۱۰/۱۰';
  const currency = 'تومان';
  const staff = USERS.slice(1).map((u, i) => ({ id: i + 1, name: u.name, email: u.email, is_active: true }));
  const students = Array.from({ length: 11 }, (_, i) => ({
    id: i + 1, name: i < 8 ? 'خریدار نمونه ' + (i + 1) : 'تأمین‌کننده نمونه ' + (i - 7),
    is_client: i < 8, is_supplier: i >= 8, wallet: i === 1 ? 30000 : 0,
  }));
  const package_types = PRODUCTS.map((label, i) => ({ id: i + 1, label, unit: 'count', price: 150000 + i * 25000 }));
  const packages = students.slice(0, 8).map((student, i) => ({
    id: i + 1, student_id: student.id, type_id: i + 1, staff_id: (i % 2) + 1,
    quantity: 2, unit_price: package_types[i].price, total_amount: 2 * package_types[i].price,
    currency, start_date: date, payment_due_date: due,
  }));
  const purchases = students.slice(8).map((supplier, i) => ({
    id: i + 1, supplier_id: supplier.id, date_jalali: date, due_date_jalali: due, currency,
    status: 'registered', items: [{ name: PRODUCTS[i + 8], qty: 6 + i, unit_price: 85000, unit: 'عدد' }],
    total_amount: (6 + i) * 85000,
  }));
  const cheque = (status, amount, n) => ({
    status, amount, recorded: date, due, sayad: status === 3 ? 0 : 3,
    sayad_id: String(1000000000000000 + n), cleared: status === 1 ? date : '',
  });
  const payments = [{ id: 1, student_id: 1, package_id: 1, amount: 100000, account_id: 1, currency, date_jalali: date }];
  const expenses = [{ id: 1, supplier_id: 9, purchase_id: 1, source: 'supplier_payment',
    supplier_payment_id: 1, amount: 85000, account_id: 1, currency, date_jalali: date }];
  for (const status of [0, 1, 2, 3]) {
    const id = status + 2;
    const amount = status === 1 ? 125000 : 0;
    payments.push({ id, student_id: id, package_id: id, date_jalali: date,
      amount, currency, account_id: 1, method: 'چک', cheque: cheque(status, 125000, id) });
    expenses.push({ id, supplier_id: 10, purchase_id: 2, source: 'supplier_payment',
      supplier_payment_id: id, date_jalali: date, amount, currency, account_id: 1,
      payment_method: 'چک', cheque: cheque(status, 125000, id + 20) });
  }
  for (const [i, status] of ['pending', 'confirmed', 'cleared', 'bounced', 'cancelled'].entries()) {
    const id = i + 6;
    const customer = 6 + i % 3;
    const receiptStatus = { cleared: 1, bounced: 2 }[status] ?? 0;
    const amount = status === 'cleared' ? 75000 : 0;
    const paper = cheque(receiptStatus, 75000, id);
    payments.push({ id, student_id: customer, package_id: customer, date_jalali: date, amount, currency, account_id: null,
      method: 'چک', cheque: { ...paper, handed_off: status !== 'cancelled', handoff_status: status } });
    expenses.push({ id, supplier_id: 11, purchase_id: 3, source: 'supplier_payment', supplier_payment_id: id,
      date_jalali: date, amount, currency, account_id: null, payment_method: 'واگذاری چک مشتری',
      cheque: { ...paper, status: status === 'cancelled' ? 3 : receiptStatus },
      cheque_handoff: { payment_id: id, status, route: 'transfer', started: date } });
  }
  return {
    meta: { businessName: 'ابزارگاه سپید', businessType: 'shop', jobId: 'shop', calendarType: 'jalali', mainCurrency: currency,
      entitySingular: 'مشتری', entityPlural: 'مشتریان', sessionSingular: 'مراجعه', sessionPlural: 'مراجعه‌ها',
      modules: { suppliers: true, invoices: true } },
    staff, students, package_types, packages, purchases, payments, expenses, todos: [],
    financial_accounts: [{ id: 1, name: 'صندوق آزمایشی', type: 'cash', currency, opening_balance: 1000000 }],
    reminders: packages.map(p => ({ id: p.id, student_id: p.student_id, package_id: p.id,
      title: 'یادآوری پرداخت فروش', amount: p.total_amount, currency, due_date_jalali: due, done: false })),
    team_members: staff.map((s, i) => ({ id: s.id, staff_id: s.id, email: s.email, name: s.name,
      status: 'active', permissions: USERS[i + 1].permissions })),
  };
}

function insertFixture(db, users, data = fixture()) {
  const { ensureTeamAccessSchema } = require('../utils/teamAccessSchema');
  const { writeWorkspaceDocument } = require('../utils/documentStore');
  if (db.prepare('SELECT 1 FROM accounts LIMIT 1').get()) throw new Error('Seed requires a fresh staging database');
  ensureTeamAccessSchema(db);
  const insertAccount = db.prepare('INSERT INTO accounts (id, name, email, password, role, business_name, business_type) VALUES (?,?,?,?,?,?,?)');
  const grant = db.prepare('INSERT INTO team_access_grants (owner_account_id, workspace_id, member_email, staff_id, permissions) VALUES (?, ?, ?, ?, ?)');
  db.transaction(() => {
    users.forEach((user, i) => {
      insertAccount.run(user.id, user.name, user.email, user.hash, user.role, 'ابزارگاه سپید', 'shop');
      if (i) grant.run(users[0].id, 'default', user.email, String(i), JSON.stringify(user.permissions));
    });
    writeWorkspaceDocument(db, users[0].id, data);
  })();
}

function main() {
  const config = loadStagingEnv();
  process.umask(0o077);
  withStagingDataLock();
  const credentials = assertSafePath(path.join(DATA_ROOT, 'credentials.json'));
  if (fs.existsSync(credentials)) throw new Error('Credentials file already exists');
  fs.mkdirSync(path.dirname(config.DB_PATH), { recursive: true, mode: 0o700 });
  const db = require('../config/database');
  const users = USERS.map(u => ({ ...u, password: randomBytes(24).toString('base64url') }));
  fs.writeFileSync(credentials, JSON.stringify(users.map(({ email, password }) => ({ email, password })), null, 2) + '\n',
    { flag: 'wx', mode: 0o600 });
  try {
    insertFixture(db, users.map(u => ({ ...u, hash: bcrypt.hashSync(u.password, 12) })));
  } catch (error) {
    fs.unlinkSync(credentials);
    throw error;
  } finally { db.close(); }
  console.log('Staging fixture created. Passwords are in credentials.json.');
}

if (require.main === module) main();
module.exports = { fixture, insertFixture, USERS };
