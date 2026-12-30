const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rootDir = path.resolve(__dirname, '..', '..');
const appJs = fs.readFileSync(path.join(rootDir, 'app.js'), 'utf8');
const allocJs = fs.readFileSync(path.join(rootDir, 'app-allocations.js'), 'utf8');
const todosJs = fs.readFileSync(path.join(rootDir, 'app-todos.js'), 'utf8');
const sessionsJs = fs.readFileSync(path.join(rootDir, 'app-sessions.js'), 'utf8');

function extractFunction(src, name) {
  const idx = src.indexOf(`function ${name}(`);
  assert.notEqual(idx, -1, `Could not find function ${name}`);
  const bodyStart = src.indexOf('{', idx);
  let depth = 0;
  for (let i = bodyStart; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(idx, i + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

test('CRM-01 & CRM-03: credit limit 0 enforces override/block even in default mode, and family/project debt aggregates against parent limit', () => {
  const fnSrc = extractFunction(appJs, '_creditLimitState');
  const ctx = {
    _db: {
      students: [
        { id: 1, name: 'سامان', credit_limit: 0, wallet: 0 },
        { id: 2, name: 'آرمان', family_id: 99, credit_limit: 2000000, wallet: 60000 },
        { id: 3, name: 'پروژه خط ۲', family_id: 99, credit_limit: null, wallet: 0 },
      ],
      packages: [
        { id: 10, student_id: 2, total_amount: 575000, currency: 'تومان' },
        { id: 11, student_id: 3, total_amount: 2250000, currency: 'تومان' },
      ],
      payments: [
        { id: 20, student_id: 2, amount: 325000, currency: 'تومان' },
      ],
    },
    allStudents: [],
    _creditCustomer: id => ctx._db.students.find(s => String(s.id) === String(id)) || null,
    _rowsForStudent: (col, sid) => ctx._db[col].filter(r => String(r.student_id) === String(sid)),
    _isTomanCurrency: c => !c || c === 'تومان',
    _isPackageChargeable: () => true,
    _financePolicy: () => undefined, // default policy (unset)
    _isTeamGuest: () => false,
  };
  vm.createContext(ctx);
  vm.runInContext(allocJs + '\n' + fnSrc, ctx);

  // CRM-01: limit === 0 requires explicit override (owner) instead of silent warn
  const s0 = ctx._creditLimitState(1, 450000);
  assert.equal(s0.limit, 0);
  assert.equal(s0.exceeded, true);
  assert.equal(s0.over, 450000);
  assert.equal(s0.action, 'override');

  // CRM-03: parent (id=2) and project sub-account (id=3) both see combined family debt 2,440,000 vs 2,000,000 limit
  const parentState = ctx._creditLimitState(2, 0);
  assert.equal(parentState.openDebt, 2440000);
  assert.equal(parentState.over, 440000);
  const subState = ctx._creditLimitState(3, 100000);
  assert.equal(subState.limit, 2000000);
  assert.equal(subState.exceeded, true);
  assert.equal(subState.over, 540000);
});

test('CRM-02: wallet withdrawal exceeding balance is rejected and negative wallet is visible in table', () => {
  assert.match(appJs, /if\(Number\(p\.delta\)<0 && \(Number\(s\.wallet\|\|0\)\+Number\(p\.delta\)\)<-0\.005\) return _P\(\{ok:false/);
  assert.match(appJs, /if \(_wRes && _wRes\.ok === false\) \{ showToast\(_wRes\.error \|\| 'موجودی کیف پول کافی نیست', 'error'\); return; \}/);
  assert.match(appJs, /s\.wallet < 0 \? `<span class="wallet-badge is-negative"/);
});

test('CRM-04: _extractQuickTodoTime does not strip item counts like "15 قلم" or "18 فاکتور" into clock times', () => {
  const src = [
    extractFunction(todosJs, '_quickTodoRelDateRe'),
    extractFunction(todosJs, '_quickTodoGuessHour'),
    extractFunction(todosJs, '_extractQuickTodoTime'),
  ].join('\n');
  const ctx = {
    _extractQuickTodoRange: () => null,
    _quickTodoPadTime: (h, m) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);

  const r1 = ctx._extractQuickTodoTime('QA تطبیق 375000 بدهی مشتری و بررسی 15 قلم');
  assert.equal(r1.time, '');
  assert.match(r1.rest, /15 قلم/);

  const r2 = ctx._extractQuickTodoTime('بررسی 18 فاکتور و 14 کالا');
  assert.equal(r2.time, '');
  assert.match(r2.rest, /18 فاکتور/);
  assert.match(r2.rest, /14 کالا/);

  // Explicit clock time still works!
  const r3 = ctx._extractQuickTodoTime('جلسه ساعت 15 با مشتری');
  assert.equal(r3.time, '15:00');
});

test('CRM-06, CRM-10 & CRM-13: uncontacted lead preserved without contact, CSV unit defaults to toman, supplier-only excluded from sessions board', () => {
  // CRM-06
  assert.match(appJs, /if \(s\.archived&&activity\.next_activity_date&&contact&&\(!s\.relationship_status\|\|s\.relationship_status==='تماس نگرفته'\)\)/);
  // CRM-10
  assert.match(appJs, /در فایل واحد پول مشخص نبود و پیش‌فرض روی ریال است/);
  // CRM-13
  assert.match(sessionsJs, /if \(stu && typeof _isClientStudent === 'function' && !_isClientStudent\(stu\)\) return false;/);
});
