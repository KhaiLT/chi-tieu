import { test } from 'node:test';
import assert from 'node:assert/strict';

const { applyFilters, filterOptions, hasFilters, emptyFilters } = await import('../js/calc-history-filter.js');

const rows = [
  { id: 1, nhom: 'Ăn uống', nguon: 'TP', ngay: '2026-12-20' },
  { id: 2, nhom: 'Ăn uống', nguon: 'Tiền mặt', ngay: '2026-12-20' },
  { id: 3, nhom: 'Đi lại', nguon: 'TP', ngay: '2026-12-21' },
  { id: 4, nhom: 'Cà phê', nguon: 'Visa', ngay: '2026-12-19' },
];

test('lọc: kết hợp nhóm, trả bằng, ngày; bộ lọc trống giữ nguyên', () => {
  assert.equal(applyFilters(rows, emptyFilters()).length, 4);
  assert.equal(hasFilters(emptyFilters()), false);
  assert.deepEqual(applyFilters(rows, { ...emptyFilters(), nhom: 'Ăn uống' }).map((r) => r.id), [1, 2]);
  assert.deepEqual(applyFilters(rows, { nhom: 'Ăn uống', nguon: 'TP', ngay: '' }).map((r) => r.id), [1]);
  assert.deepEqual(applyFilters(rows, { nhom: '', nguon: 'TP', ngay: '2026-12-21' }).map((r) => r.id), [3]);
  assert.equal(hasFilters({ nhom: '', nguon: '', ngay: '2026-12-21' }), true);
});

test('lựa chọn: chỉ giá trị có trong kỳ, kèm số khoản; nhiều khoản trước, ngày mới nhất trước', () => {
  const o = filterOptions(rows);
  assert.deepEqual(o.nhom, [{ value: 'Ăn uống', count: 2 }, { value: 'Cà phê', count: 1 }, { value: 'Đi lại', count: 1 }]);
  assert.deepEqual(o.nguon.map((x) => x.value), ['TP', 'Tiền mặt', 'Visa']);
  assert.deepEqual(o.ngay.map((x) => [x.value, x.count]), [['2026-12-21', 1], ['2026-12-20', 2], ['2026-12-19', 1]]);
});
