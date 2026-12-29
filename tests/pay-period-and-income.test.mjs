// Kỳ lương (ngày nhận lương khác ngày 1) và lương thực nhận từng kỳ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  paydayOf, periodRange, periodOf, inPeriod, dayOfPeriod, incomeFor, periodIncomes, withPeriodIncome,
} from '../js/calc-pay-period.js';
import { monthStats, byCategory, monthReport } from '../js/calc-month.js';
import { dailyBudget } from '../js/calc-daily-budget.js';

const tx = (ngay, so_tien, extra = {}) => ({ id: `t${ngay}${so_tien}`, ngay, so_tien, nhom: 'Ăn uống', nguon: 'Tiền mặt', co_dinh: false, ...extra });

test('ngày nhận lương: mặc định 1, ngoài 1–31 coi như 1', () => {
  assert.equal(paydayOf({}), 1);
  assert.equal(paydayOf({ ngay_luong: '10' }), 10);
  assert.equal(paydayOf({ ngay_luong: 0 }), 1);
  assert.equal(paydayOf({ ngay_luong: 40 }), 1);
});

test('khoảng ngày của kỳ: tháng dương lịch, kỳ lương qua năm, tháng ngắn hơn ngày lương', () => {
  assert.deepEqual(periodRange('2026-02', 1), { ym: '2026-02', start: '2026-02-01', end: '2026-02-28', days: 28, cycle: false });
  assert.deepEqual(periodRange('2026-12', 10), { ym: '2026-12', start: '2026-12-10', end: '2027-01-09', days: 31, cycle: true });
  const feb = periodRange('2026-02', 31);
  assert.deepEqual([feb.start, feb.end], ['2026-02-28', '2026-03-30'], 'lương ngày 31: tháng 2 nhận ngày 28');
  assert.equal(periodRange('2026-01', 31).end, '2026-02-27');
});

test('ngày thuộc kỳ nào; lọc dòng theo kỳ; ngày thứ mấy của kỳ', () => {
  assert.equal(periodOf('2026-12-09', 10), '2026-11');
  assert.equal(periodOf('2026-12-10', 10), '2026-12');
  assert.equal(periodOf('2027-01-05', 10), '2026-12');
  assert.equal(periodOf('2027-01-05', 1), '2027-01');
  const p = periodRange('2026-12', 10);
  assert.deepEqual(inPeriod([tx('2026-12-09', 1), tx('2026-12-10', 2), tx('2027-01-09', 3), tx('2027-01-10', 4)], p).map((r) => r.so_tien), [2, 3]);
  assert.equal(dayOfPeriod(p, '2026-12-10'), 1);
  assert.equal(dayOfPeriod(p, '2027-01-09'), 31);
});

test('lương thực nhận từng kỳ: có thì dùng, không thì thu nhập mặc định; sửa và bỏ', () => {
  const settings = { thu_nhap: 20000000, thu_nhap_ky: '2026-11 | 18000000\n2026-12 | 26000000\nrác' };
  assert.equal(incomeFor(settings, '2026-12'), 26000000);
  assert.equal(incomeFor(settings, '2027-01'), 20000000);
  assert.equal(periodIncomes(settings).size, 2);
  const text = withPeriodIncome(settings, '2027-01', 21000000);
  assert.equal(text, '2026-11 | 18000000\n2026-12 | 26000000\n2027-01 | 21000000');
  assert.equal(withPeriodIncome({ thu_nhap_ky: text }, '2026-12', null), '2026-11 | 18000000\n2027-01 | 21000000');
  const many = Array.from({ length: 40 }, (_, i) => `${2020 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')} | ${i}`).join('\n');
  const kept = withPeriodIncome({ thu_nhap_ky: many }, '2026-12', 1).split('\n');
  assert.equal(kept.length, 36, 'chỉ giữ 36 kỳ gần nhất');
  assert.equal(kept.at(-1), '2026-12 | 1');
});

const data = {
  tx: [tx('2026-12-05', 500000), tx('2026-12-10', 300000), tx('2026-12-20', 200000), tx('2027-01-08', 100000)],
  debts: [],
  settings: { thu_nhap: 20000000, tiet_kiem: 5000000, ngay_luong: 10, thu_nhap_ky: '2026-12 | 26000000' },
};

test('tổng quan theo kỳ lương: khoản trước ngày lương thuộc kỳ trước; dùng lương thực nhận của kỳ', () => {
  const s = monthStats(data, '2026-12', '2026-12-20', 10);
  assert.equal(s.spent, 600000, '10/12 – 9/1');
  assert.equal(s.income, 26000000);
  assert.equal(s.allowed, 21000000);
  assert.deepEqual([s.phase, s.dim, s.dayNum, s.daysLeft], ['current', 31, 11, 21]);
  const m = monthStats(data, '2026-12', '2026-12-20', 1);
  assert.equal(m.spent, 1000000, 'theo tháng: 1/12 – 31/12');
  assert.equal(m.allowed, 21000000, 'cùng khoá 2026-12');
  assert.equal(monthStats(data, '2026-11', '2026-12-05', 10).phase, 'current', 'ngày 5/12 vẫn trong kỳ 11');
  assert.equal(byCategory(data, '2026-12', [{ nhom: 'Ăn uống', ngan_sach_thang: 1000000 }], 10)[0].spent, 600000);
  assert.equal(monthReport(data, '2026-12', [], 10).income, 26000000);
});

test('mức tiêu hôm nay theo kỳ lương: chia phần còn lại cho các ngày tới hết kỳ', () => {
  const d = dailyBudget(data, '2026-12-20', { payday: 10 });
  assert.equal(d.daysLeft, 21, '20/12 → 9/1');
  assert.equal(d.pool, 21000000 - 300000 - 100000, 'khoản 5/12 thuộc kỳ trước; khoản ghi trước cho 8/1 thuộc kỳ này');
  assert.equal(d.spentToday, 200000);
  const m = dailyBudget(data, '2026-12-20', {});
  assert.equal(m.daysLeft, 12, 'theo tháng: 20/12 → 31/12');
});
