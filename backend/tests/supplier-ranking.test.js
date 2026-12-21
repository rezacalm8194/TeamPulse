const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../../app-suppliers.js'), 'utf8');

function extractBlock(startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  const e = src.indexOf(endMarker, s + startMarker.length);
  assert.ok(s >= 0 && e > s, `Block not found: ${startMarker}`);
  return src.slice(s, e);
}

function loadRankings() {
  const ctx = vm.createContext({ fa: String, escapeHtml: String });
  vm.runInContext(extractBlock('const SUPPLIER_TIER_META =', 'let _suppliersTierFilter ='), ctx);
  return ctx;
}

test('openSupplierTransactions resolves supplier from _suppliersForFinance and _db.students, not only allStudents', () => {
  const fn = extractBlock('async function openSupplierTransactions(', 'if (typeof _openPartyTransactions');
  assert.match(fn, /_suppliersForFinance\(\)/);
  assert.match(fn, /_db\.students/);
});

test('_computeSupplierRankings ranks suppliers by volume, price, terms, variety and character rating', () => {
  const ctx = loadRankings();
  const suppliers = [
    { id: 1, name: 'پخش طلایی', payment_terms: '۳۰ روزه', supplier_rating: 5 },
    { id: 2, name: 'پخش بدقول', payment_terms: '۳۰ روزه', supplier_rating: 2 },
    { id: 3, name: 'پخش جدید', payment_terms: 'نقدی', supplier_rating: 0 },
    { id: 4, name: 'پخش معمولی بدون ستاره', payment_terms: '۱۵ روزه', supplier_rating: 0 },
  ];
  const purchases = [
    { supplier_id: 1, date_jalali: '1405/09/01', total_amount: 5000000, items: [{ type_id: 10, unit_price: 90000 }, { type_id: 11, unit_price: 50000 }] },
    { supplier_id: 1, date_jalali: '1405/09/15', total_amount: 4000000, items: [{ type_id: 10, unit_price: 90000 }] },
    { supplier_id: 2, date_jalali: '1405/09/10', total_amount: 5000000, items: [{ type_id: 10, unit_price: 85000 }, { type_id: 11, unit_price: 48000 }] },
    { supplier_id: 2, date_jalali: '1405/09/18', total_amount: 5000000, items: [{ type_id: 10, unit_price: 85000 }] },
    { supplier_id: 4, date_jalali: '1405/09/12', total_amount: 2500000, items: [{ type_id: 10, unit_price: 110000 }] },
  ];

  const map = ctx._computeSupplierRankings(suppliers, purchases);
  assert.equal(map.get('1').tier, 'gold');
  assert.ok(map.get('1').score >= 72);
  assert.ok(map.get('1').reasons.some(r => r.includes('شخصیت')));

  // Bad character (rating 1 or 2) caps tier at bronze even with high volume & low prices
  assert.equal(map.get('2').tier, 'bronze');
  assert.ok(map.get('2').reasons.some(r => r.includes('احتیاط')));

  // Brand-new supplier with no purchases and no rating has null tier
  assert.equal(map.get('3').tier, null);

  // Unrated supplier with purchases still gets ranked from the 4 automatic criteria
  assert.ok(['silver', 'bronze', 'gold'].includes(map.get('4').tier));
});
