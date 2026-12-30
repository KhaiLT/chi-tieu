import { test } from 'node:test';
import assert from 'node:assert/strict';

const { cashFlowReport, accountFlow, transferEdges, inPeriodBy } = await import('../js/calc-cash-flow.js');

const period = { start: '2026-12-10', end: '2027-01-09' };
const xfer = (tu, den, so_tien, ngay, ghi_chu = '') => ({ id: `${tu}-${den}-${ngay}`, tu, den, so_tien, ngay, ghi_chu, tao_luc: `${ngay} 09:00:00` });
const tx = (nguon, nhom, so_tien, ngay, ghi_chu = '') => ({ id: `${nguon}-${nhom}-${ngay}-${so_tien}`, nguon, nhom, so_tien, ngay, ghi_chu, tao_luc: `${ngay} 10:00:00` });

const data = {
  transfers: [
    xfer('', 'BIDV', 18000000, '2026-12-10', 'Lương kỳ 2026-12'),
    xfer('BIDV', 'TEC', 12000000, '2026-12-10', 'Chia lương kỳ 2026-12'),
    xfer('BIDV', 'TP', 6000000, '2026-12-10', 'Chia lương kỳ 2026-12'),
    xfer('TP', 'Tiền mặt', 1000000, '2026-12-15'),
    xfer('TP', 'Tiền mặt', 500000, '2026-12-28'),
    xfer('', 'BIDV', 17000000, '2026-11-10', 'Lương kỳ 2026-11'),
  ],
  tx: [
    tx('TEC', 'Nhà, điện nước', 2740000, '2026-12-27'),
    tx('TP', 'Ăn uống', 1200000, '2026-12-12'),
    tx('TP', 'Đi lại', 300000, '2026-12-13'),
    tx('TP', 'Cà phê', 200000, '2026-12-14'),
    tx('TP', 'Mua sắm', 150000, '2026-12-16'),
    tx('TP', 'Giải trí', 100000, '2026-12-17'),
    tx('Tiền mặt', 'Khác', 450000, '2026-12-30', 'Chi chưa rõ (đối soát)'),
    tx('Visa', 'Mua sắm', 900000, '2026-12-20'),
    tx('TP', 'Ăn uống', 99000, '2027-01-12'),
  ],
  payments: [{ id: 'p1', the: 'c1', ten_the: 'Visa', so_tien: 4100000, nguon: 'TEC', ngay: '2026-12-25' }],
  debts: [
    { id: 'd1', loai: 'cho_vay', nguoi: 'An', nguon: 'TP', so_tien: 500000, ngay: '2026-12-18' },
    { id: 'd2', loai: 'di_vay', nguoi: 'Bình', nguon: 'TEC', so_tien: 2000000, ngay: '2026-12-11', da_tra: true, ngay_tra: '2026-12-29 20:00:00' },
  ],
};

test('luồng tiền: lương vào trước, rồi theo thứ tự tài khoản; gom các lần chuyển cùng cặp', () => {
  const edges = transferEdges(data.transfers, inPeriodBy(period), ['BIDV', 'TEC', 'TP', 'Tiền mặt']);
  assert.deepEqual(edges, [
    { from: '', tos: [{ to: 'BIDV', amount: 18000000 }] },
    { from: 'BIDV', tos: [{ to: 'TEC', amount: 12000000 }, { to: 'TP', amount: 6000000 }] },
    { from: 'TP', tos: [{ to: 'Tiền mặt', amount: 1500000 }] },
  ]);
});

test('từng tài khoản: vào, ra theo loại; 3 nhóm chi lớn nhất rồi gộp phần còn lại; chi chưa rõ tách riêng', () => {
  const keep = inPeriodBy(period);
  const tp = accountFlow('TP', data, keep);
  assert.deepEqual(tp.ins.map((l) => [l.label, l.amount]), [['Từ BIDV', 6000000]]);
  assert.deepEqual(tp.outs.map((l) => [l.label, l.amount]), [
    ['Ăn uống', 1200000], ['Đi lại', 300000], ['Cà phê', 200000], ['2 danh mục khác', 250000],
    ['Sang Tiền mặt', 1500000], ['Cho vay, trả trước cho người khác', 500000],
  ]);
  assert.equal(tp.net, 6000000 - 3950000);

  const tec = accountFlow('TEC', data, keep);
  assert.deepEqual(tec.ins.map((l) => l.label), ['Từ BIDV', 'Tiền vay']);
  assert.deepEqual(tec.outs.map((l) => [l.label, l.amount]), [['Nhà, điện nước', 2740000], ['Trả thẻ tín dụng', 4100000], ['Trả nợ', 2000000]]);

  const cash = accountFlow('Tiền mặt', data, keep);
  assert.deepEqual(cash.outs.map((l) => [l.kind, l.amount]), [['unknown', 450000]]);
  assert.deepEqual(accountFlow('BIDV', data, keep).ins.map((l) => [l.kind, l.amount]), [['salary', 18000000]]);
});

test('đầu kỳ, cuối kỳ ước tính: kỳ hiện tại lấy số dư hiện tại; kỳ trước trừ ngược các khoản sau kỳ', () => {
  const ctx = {
    accounts: ['BIDV', 'TEC', 'TP', 'Tiền mặt', 'Ví'],
    balances: [{ nguon: 'TP', current: 1500000 }],
    cards: [{ id: 'c1', ten: 'Visa', ten_cu: [] }],
    today: '2027-01-15',
  };
  const now = cashFlowReport(data, { start: '2027-01-10', end: '2027-02-09' }, ctx);
  const tpNow = now.accounts.find((a) => a.name === 'TP');
  assert.deepEqual(tpNow.edges, { start: 1599000, end: 1500000 });

  const dec = cashFlowReport(data, period, ctx);
  const tp = dec.accounts.find((a) => a.name === 'TP');
  assert.deepEqual(tp.edges, { start: 1599000 - 2050000, end: 1599000 });
  assert.equal(dec.accounts.some((a) => a.name === 'Ví'), false, 'không có khoản, không có số dư thì ẩn');
  assert.equal(dec.accounts.find((a) => a.name === 'BIDV').edges, null);
  assert.deepEqual(dec.cards, [{ name: 'Visa', spent: 900000, paid: [{ name: 'TEC', amount: 4100000 }] }]);
});
