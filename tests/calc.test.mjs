import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthStats, byCategory, bySource, monthReport, fixedStatus, toCSV, budgetLevel } from '../js/calc-month.js';
import { streakInfo, quickButtons, lastSourceFor } from '../js/calc-habits.js';
import { splitBill, parseNames, debtorGroups, reminderText, knownPeople, recentlyPaid } from '../js/calc-debt.js';
// Sheet lập từ bản một người dùng: nhóm và nguồn riêng của chủ Sheet.
import { OWNER_BUDGETS, OWNER_SETTINGS as DEFAULT_SETTINGS } from '../tools/dev-owner-sample-data.mjs';

const DEFAULT_BUDGETS = [...OWNER_BUDGETS, { nhom: 'Khác', ngan_sach_thang: 0 }];

const tx = (ngay, so_tien, nhom, nguon = 'Tài khoản chính', extra = {}) =>
  ({ id: `t${Math.random()}`, ngay, so_tien, nhom, nguon, ghi_chu: '', co_dinh: false, nhom_bill: '', tao_luc: `${ngay} 12:00:00`, ...extra });
const debt = (nguoi, so_tien, ngay, extra = {}) =>
  ({ id: `n${Math.random()}`, nhom_bill: '', nguoi, so_tien, ghi_chu: '', ngay, loai: 'chia_bill', nguon: 'Thẻ tín dụng', da_tra: false, ngay_tra: '', tao_luc: `${ngay} 20:00:00`, ...extra });
const categories = DEFAULT_BUDGETS.map((b) => b.nhom);

test('tổng quan tháng: còn được tiêu, nhịp chi, thẻ tín dụng', () => {
  const data = {
    settings: DEFAULT_SETTINGS,
    tx: [tx('2026-12-01', 2900000, 'Nhà, điện nước'), tx('2026-12-05', 450000, 'Ăn với bạn gái', 'Thẻ tín dụng'),
      tx('2026-11-30', 999000, 'Khác')],
    debts: [debt('An', 150000, '2026-12-09'), debt('Bình', 200000, '2026-12-03', { da_tra: true }), debt('Chi', 50000, '2026-10-01')],
  };
  const s = monthStats(data, '2026-12', '2026-12-10');
  assert.equal(s.allowed, 16000000);
  assert.equal(s.spent, 3350000);
  assert.equal(s.unpaidMonth, 150000);
  assert.equal(s.remaining, 16000000 - 3350000 - 150000);
  assert.equal(s.phase, 'current');
  assert.equal(s.daysLeft, 22);
  assert.equal(Math.round(s.expected), Math.round(16000000 * 10 / 31));
  assert.equal(s.owedAll, 200000, 'gồm cả nợ tháng trước chưa trả');
  assert.equal(s.credit, 450000 + 150000 + 200000, 'thẻ: chi của tôi + bill trả hộ bằng thẻ');
  assert.equal(monthStats(data, '2026-11', '2026-12-10').phase, 'past');
  assert.equal(monthStats(data, '2027-01', '2026-12-10').daysLeft, 31);
});

test('mức cảnh báo ngân sách', () => {
  assert.equal(budgetLevel(800, 1000), 'ok');
  assert.equal(budgetLevel(860, 1000), 'warn');
  assert.equal(budgetLevel(1001, 1000), 'over');
  assert.equal(budgetLevel(1, 0), 'over');
});

test('theo nhóm, theo nguồn, báo cáo tháng', () => {
  const data = {
    settings: DEFAULT_SETTINGS,
    tx: [tx('2026-12-02', 700000, 'Cà phê, nước uống'), tx('2026-12-02', 400000, 'Cà phê, nước uống', 'Thẻ tín dụng'),
      tx('2026-12-03', 900000, 'Bạn bè', 'Tiền mặt'), tx('2026-12-04', 50000, 'Nhóm lạ')],
    debts: [debt('An', 100000, '2026-11-01')],
  };
  const cats = byCategory(data, '2026-12', DEFAULT_BUDGETS);
  const cafe = cats.find((c) => c.nhom === 'Cà phê, nước uống');
  assert.equal(cafe.spent, 1100000);
  assert.equal(cafe.level, 'over');
  assert.ok(cats.some((c) => c.nhom === 'Nhóm lạ'), 'nhóm không có ngân sách vẫn hiện');
  assert.ok(!cats.some((c) => c.nhom === 'Khác'), 'nhóm 0đ và chưa chi thì ẩn');

  const src = bySource(data, '2026-12', ['Tài khoản chính', 'Thẻ tín dụng', 'Tiền mặt']);
  assert.equal(src.find((r) => r.nguon === 'Tiền mặt').total, 900000);
  assert.ok(src.find((r) => r.nguon === 'Thẻ tín dụng').credit);

  const rep = monthReport(data, '2026-12', DEFAULT_BUDGETS);
  assert.equal(rep.spent, 2050000);
  assert.equal(rep.actualSaving, 21000000 - 2050000);
  assert.deepEqual(rep.topOver.map((r) => r.nhom), ['Cà phê, nước uống', 'Bạn bè', 'Nhóm lạ']);
  assert.deepEqual(rep.moreOver, []);
  assert.equal(rep.owedAll, 100000);
});

test('báo cáo: ba danh mục vượt nhiều nhất, phần còn lại nằm ở moreOver theo thứ tự', () => {
  const over = [['A', 100], ['B', 500], ['C', 300], ['D', 400], ['E', 200]];
  const rep = monthReport({
    tx: over.map(([nhom, extra]) => tx('2026-12-05', 1000 + extra, nhom)), debts: [], settings: DEFAULT_SETTINGS,
  }, '2026-12', over.map(([nhom]) => ({ nhom, ngan_sach_thang: 1000 })));
  assert.deepEqual(rep.topOver.map((r) => r.nhom), ['B', 'D', 'C']);
  assert.deepEqual(rep.moreOver.map((r) => r.nhom), ['E', 'A']);
});

test('khoản cố định không thêm trùng', () => {
  const items = [{ ten: 'Netflix', so_tien: 65000 }, { ten: 'iCloud', so_tien: 100000 }];
  const data = { tx: [tx('2026-12-01', 65000, 'Dịch vụ, đăng ký', 'x', { co_dinh: true, ghi_chu: 'Netflix' })] };
  assert.deepEqual(fixedStatus(data, '2026-12', items).map((f) => f.added), [true, false]);
  assert.deepEqual(fixedStatus(data, '2027-01', items).map((f) => f.added), [false, false]);
});

test('CSV có tiêu đề và thoát dấu phẩy', () => {
  const csv = toCSV([tx('2026-12-02', 35000, 'Cà phê, nước uống', 'Tiền mặt', { ghi_chu: 'Trà "sữa"' })]);
  const [head, line] = csv.split('\n');
  assert.equal(head, 'ngay,so_tien,nhom,nguon,ghi_chu,co_dinh,nhom_bill');
  assert.equal(line, '2026-12-02,35000,"Cà phê, nước uống",Tiền mặt,"Trà ""sữa""",FALSE,');
});

test('chuỗi ngày ghi liên tục', () => {
  const data = { tx: [tx('2026-12-07', 1, 'a'), tx('2026-12-08', 1, 'a'), tx('2026-12-01', 1, 'a', 'x', { co_dinh: true, tao_luc: '2026-12-09 08:00:00' })], debts: [] };
  assert.deepEqual(streakInfo(data, '2026-12-09'), { count: 2, loggedToday: false });
  data.debts.push(debt('An', 1, '2026-12-09'));
  assert.deepEqual(streakInfo(data, '2026-12-09'), { count: 3, loggedToday: true });
});

test('nút nhanh tự học đẩy tổ hợp lặp lại lên đầu', () => {
  const data = { tx: [
    tx('2026-12-01', 25000, 'Cà phê, nước uống', 'Tiền mặt', { ghi_chu: 'Bạc xỉu' }),
    tx('2026-12-05', 25000, 'Cà phê, nước uống', 'Tiền mặt', { ghi_chu: 'bạc xỉu ' }),
    tx('2026-08-01', 99000, 'Mèo', 'x', { ghi_chu: 'Cũ' }), tx('2026-08-02', 99000, 'Mèo', 'x', { ghi_chu: 'Cũ' }),
    tx('2026-12-06', 90000, 'Ăn trưa', 'x', { ghi_chu: 'Cơm trưa' }), tx('2026-12-07', 90000, 'Ăn trưa', 'x', { ghi_chu: 'Cơm trưa' }),
  ] };
  const btns = quickButtons(data, categories, '2026-12-09');
  assert.equal(btns.length, 8);
  assert.deepEqual(btns.slice(0, 2).map((b) => b.ghi_chu), ['Cơm trưa', 'bạc xỉu ']);
  assert.ok(!btns.some((b) => b.ghi_chu === 'Cũ'), 'quá 60 ngày thì không học');
  assert.equal(btns.filter((b) => b.ghi_chu === 'Cơm trưa').length, 1, 'không trùng với nút mặc định');
});

test('nguồn tự chọn = nguồn dùng gần nhất của nhóm', () => {
  const data = { tx: [tx('2026-12-01', 1, 'Mèo', 'Tiền mặt'), tx('2026-12-05', 1, 'Mèo', 'Ví điện tử')] };
  const srcs = ['Tài khoản chính', 'Tiền mặt', 'Ví điện tử'];
  assert.equal(lastSourceFor(data, 'Mèo', srcs), 'Ví điện tử');
  assert.equal(lastSourceFor(data, 'Xăng xe', srcs), 'Tài khoản chính');
});

test('chia bill: làm tròn đến nghìn, phần lẻ vào phần của tôi', () => {
  assert.deepEqual(splitBill(600000, 3, true), { n: 4, per: 150000, mine: 150000, collect: 450000 });
  assert.deepEqual(splitBill(1000000, 2, true), { n: 3, per: 333000, mine: 334000, collect: 666000 });
  assert.deepEqual(splitBill(1000000, 3, false), { n: 3, per: 333000, mine: 1000, collect: 999000 });
  assert.deepEqual(splitBill(600000, 3, false), { n: 3, per: 200000, mine: 0, collect: 600000 });
  assert.equal(splitBill(1000, 3, true), null, 'bill quá nhỏ → không tạo khoản nợ 0đ');
  assert.equal(splitBill(0, 3, true), null);
  assert.equal(splitBill(500000, 0, true), null);
  assert.deepEqual(parseNames('An, Bình ,, an,  Chi  Lan'), ['An', 'Bình', 'Chi Lan']);
});

test('công nợ: gom theo người, nhắc nợ đúng mẫu', () => {
  const debts = [
    debt('An', 150000, '2026-12-09'),
    debt('Bình', 500000, '2026-11-20'),
    debt('An', 200000, '2026-12-09', { loai: 'cho_vay', tao_luc: '2026-12-09 21:00:00' }),
    debt('An', 90000, '2026-12-01', { da_tra: true, ngay_tra: '2026-12-05' }),
  ];
  const groups = debtorGroups(debts, '2026-12-10');
  assert.deepEqual(groups.map((g) => [g.nguoi, g.total]), [['Bình', 500000], ['An', 350000]]);
  assert.equal(groups[0].items[0].age, 20);
  assert.equal(reminderText(groups[1]),
    'Hi An, mình nhắc nhẹ khoản còn nợ nha: tiền ăn ngày 9/12 150.000đ; tiền vay ngày 9/12 200.000đ. Tổng 350.000đ. Cảm ơn nhé!');
  assert.deepEqual(knownPeople(debts), ['An', 'Bình']);
  assert.equal(recentlyPaid(debts).length, 1);
});
