const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const extraSrc = fs.readFileSync(path.join(root, 'app-extra.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'app.css'), 'utf8');

function extractSlice(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.ok(s >= 0, 'missing start marker: ' + startMarker);
  const e = src.indexOf(endMarker, s);
  assert.ok(e > s, 'missing end marker: ' + endMarker);
  return src.slice(s, e);
}

test('collapsible staff payroll hub starts collapsed, renders sparkline, team chart, and 6-row capped history', () => {
  const slice = extractSlice(extraSrc, 'let _staffPayrollHubTab =', '// ── Salary report card');
  const ctx = {
    _staffTrendSelectedId: null,
    fa: s => String(s),
    fmt: n => Number(n || 0).toLocaleString('en-US'),
    _curLabel: () => 'تومان',
    escapeHtml: s => String(s ?? ''),
    escapeAttr: s => JSON.stringify(String(s ?? '')),
    staffPayRolesHtml: () => '',
    buildSalaryReportCard: t => `<div class="mock-card">${t.name}</div>`,
  };
  vm.createContext(ctx);
  vm.runInContext(slice, ctx);

  const paidHistory = [
    { id: 1, staff_id: 1, name: 'هستی', lname: 'صفری', jy: 1405, jm: 7, label: 'مهر ۱۴۰۵', grand_total: 10000000, total: 10000000, adj_total: 0 },
    { id: 2, staff_id: 2, name: 'امیر', lname: 'بازچی', jy: 1405, jm: 7, label: 'مهر ۱۴۰۵', grand_total: 8000000, total: 8000000, adj_total: 0 },
    { id: 3, staff_id: 1, name: 'هستی', lname: 'صفری', jy: 1405, jm: 8, label: 'آبان ۱۴۰۵', grand_total: 12000000, total: 12000000, adj_total: 0 },
    { id: 4, staff_id: 2, name: 'امیر', lname: 'بازچی', jy: 1405, jm: 8, label: 'آبان ۱۴۰۵', grand_total: 9000000, total: 9000000, adj_total: 0 },
    { id: 5, staff_id: 1, name: 'هستی', lname: 'صفری', jy: 1405, jm: 9, label: 'آذر ۱۴۰۵', grand_total: 15000000, total: 15000000, adj_total: 0 },
    { id: 6, staff_id: 2, name: 'امیر', lname: 'بازچی', jy: 1405, jm: 9, label: 'آذر ۱۴۰۵', grand_total: 9000000, total: 9000000, adj_total: 0 },
    { id: 7, staff_id: 1, name: 'هستی', lname: 'صفری', jy: 1405, jm: 6, label: 'شهریور ۱۴۰۵', grand_total: 9000000, total: 9000000, adj_total: 0 },
  ];
  const trends = [
    { staff_id: 1, name: 'هستی', lname: 'صفری', months: [{ jy: 1405, jm: 8, label: 'آبان ۱۴۰۵', total: 12000000 }, { jy: 1405, jm: 9, label: 'آذر ۱۴۰۵', total: 15000000 }] },
  ];

  const series = ctx._staffTeamMonthlySeries(paidHistory, trends);
  assert.equal(series.length, 4);
  assert.equal(series[series.length - 1].total, 24000000);

  const html = ctx._buildStaffPayrollHubHtml(paidHistory, trends);
  assert.match(html, /<details class="table-card staff-pay-hub" id="staff-pay-hub">/);
  assert.doesNotMatch(html, /<details[^>]*staff-pay-hub[^>]*\bopen\b/);
  assert.match(html, /staff-pay-spark/);
  assert.match(html, /روند پرداخت و نمودار/);
  assert.match(html, /تاریخچه پرداخت‌ها/);
  assert.match(html, /کل تیم/);
  assert.match(html, /نمایش همه \(7 پرداخت\)/);
});

test('staff payroll hub CSS uses logical inline properties only', () => {
  const idx = cssSrc.indexOf('/* ── Collapsible Staff Payroll Hub');
  assert.ok(idx >= 0);
  const block = cssSrc.slice(idx);
  assert.doesNotMatch(block, /(?:padding|margin)-(?:left|right)\s*:/);
  assert.match(block, /padding-inline:/);
  assert.match(block, /margin-inline-start:/);
});
