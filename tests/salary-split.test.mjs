import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear(),
};
mem.set('ct.session', JSON.stringify({ token: 't', uid: 'u1', email: 'a@example.com', onboarded: true }));

const { salaryPeriods, lastSplit, salaryRows, splitLeft, salaryIn, transferNoteText } = await import('../js/calc-salary-split.js');
const { state } = await import('../js/store.js');
const { recordSalary, deleteSalary, salaryNudge, skipSalaryNudge } = await import('../js/salary-actions.js');
const { balances } = await import('../js/credit-cards.js');
const { setBalance, addTransfer } = await import('../js/account-actions.js');
const { incomeFor } = await import('../js/calc-pay-period.js');
const { monthStats } = await import('../js/calc-month.js');

const reset = () => {
  state.tx = []; state.debts = []; state.payments = []; state.transfers = [];
  state.settings = {
    ...state.settings, danh_sach_nguon: 'BIDV, TEC, TP', the_tin_dung: '', thu_nhap: 15000000, thu_nhap_ky: '',
    ngay_luong: 10, so_du: 'BIDV | 0 | 2026-01-10 08:00:00\nTEC | 1000000 | 2026-01-10 08:00:00\nTP | 500000 | 2026-01-10 08:00:00',
  };
};

test('kỳ lương: trong 3 ngày trước ngày lương được chọn kỳ tới (mặc định) hoặc kỳ hiện tại', () => {
  assert.deepEqual(salaryPeriods('2026-12-10', 10), ['2026-12']);
  assert.deepEqual(salaryPeriods('2026-12-20', 10), ['2026-12']);
  assert.deepEqual(salaryPeriods('2026-12-07', 10), ['2026-12', '2026-11']);
  assert.deepEqual(salaryPeriods('2026-12-06', 10), ['2026-11']);
  assert.deepEqual(salaryPeriods('2026-12-29', 1), ['2027-01', '2026-12']);
});

test('dòng ghi: lương vào tài khoản nhận, chia sang tài khoản khác; bỏ số 0 và chính tài khoản nhận', () => {
  const parts = new Map([['TEC', 12000000], ['TP', 0], ['BIDV', 5]]);
  const rows = salaryRows({ src: 'BIDV', amount: 18000000, parts, ym: '2026-12', ngay: '2026-12-10' });
  assert.deepEqual(rows.map((r) => [r.tu, r.den, r.so_tien, r.ghi_chu]), [
    ['', 'BIDV', 18000000, 'Lương kỳ 2026-12'],
    ['BIDV', 'TEC', 12000000, 'Chia lương kỳ 2026-12'],
  ]);
  assert.equal(transferNoteText('Chia lương kỳ 2026-12'), 'Chia lương kỳ tháng 12/2026');
  assert.equal(transferNoteText('tiền nhà'), 'tiền nhà');
  assert.equal(splitLeft(18000000, new Map([['TEC', 12000000], ['TP', 7000000]])), -1000000);
});

test('ghi lương và chia: số dư từng tài khoản, lương thực nhận của kỳ, không tính là chi tiêu, hoàn tác cả lượt', () => {
  reset();
  const undo = recordSalary({ src: 'BIDV', amount: 18000000, parts: new Map([['TEC', 12000000], ['TP', 6000000]]), ym: '2026-12' });
  assert.deepEqual(balances().map((b) => [b.nguon, b.current]), [['BIDV', 0], ['TEC', 13000000], ['TP', 6500000]]);
  assert.equal(incomeFor(state.settings, '2026-12'), 18000000);
  assert.equal(monthStats(state, '2026-12', '2026-12-10', 10).spent, 0);

  const tpl = lastSplit(state.transfers);
  assert.equal(tpl.src, 'BIDV');
  assert.deepEqual([...tpl.parts], [['TEC', 12000000], ['TP', 6000000]]);

  undo();
  assert.equal(state.transfers.length, 0);
  assert.equal(incomeFor(state.settings, '2026-12'), 15000000);
});

test('ghi lại trong cùng kỳ thay lượt cũ; hoàn tác trả lại lượt cũ', () => {
  reset();
  recordSalary({ src: 'BIDV', amount: 18000000, parts: new Map([['TEC', 12000000]]), ym: '2026-12' });
  const first = state.transfers.map((t) => t.id).sort();
  const undo = recordSalary({ src: 'BIDV', amount: 20000000, parts: new Map([['TEC', 10000000], ['TP', 5000000]]), ym: '2026-12' });
  assert.equal(state.transfers.length, 3);
  assert.equal(salaryIn(state.transfers, '2026-12').so_tien, 20000000);
  assert.deepEqual(balances().map((b) => [b.nguon, b.current]), [['BIDV', 5000000], ['TEC', 11000000], ['TP', 5500000]]);
  undo();
  assert.deepEqual(state.transfers.map((t) => t.id).sort(), first);
  assert.equal(incomeFor(state.settings, '2026-12'), 18000000);
});

test('thẻ nhắc: hiện khi kỳ này chưa ghi lương, ẩn sau khi ghi hoặc bấm Để sau', () => {
  reset();
  state.settings = { ...state.settings, ngay_luong: Math.min(new Date().getDate(), 28) };
  const ym = salaryNudge();
  assert.match(ym, /^\d{4}-\d{2}$/);
  recordSalary({ src: 'BIDV', amount: 1, parts: new Map(), ym });
  assert.equal(salaryNudge(), '');
  reset();
  skipSalaryNudge(ym);
  assert.equal(salaryNudge(), '');
  state.settings = { ...state.settings, danh_sach_nguon: 'BIDV' };
  mem.clear();
  assert.equal(salaryNudge(), '');
});

test('ghi lại sau khi đối soát: số dư đã gồm lương thì không cộng lần nữa', () => {
  reset();
  recordSalary({ src: 'BIDV', amount: 18000000, parts: new Map([['TEC', 12000000]]), ym: '2026-12' });
  setBalance('BIDV', 6000000);
  setBalance('TEC', 13000000);
  recordSalary({ src: 'BIDV', amount: 18000000, parts: new Map([['TEC', 12000000]]), ym: '2026-12' });
  assert.deepEqual(balances().filter((b) => b.nguon !== 'TP').map((b) => [b.nguon, b.current]), [['BIDV', 6000000], ['TEC', 13000000]]);
});

test('xoá dòng lương xoá cả các lần chia của kỳ đó; lần chuyển tay trùng ghi chú không bị đụng tới', () => {
  reset();
  addTransfer({ tu: 'TP', den: 'TEC', so_tien: 100000, ghi_chu: 'Chia lương kỳ 2026-12' });
  recordSalary({ src: 'BIDV', amount: 18000000, parts: new Map([['TEC', 12000000], ['TP', 6000000]]), ym: '2026-12' });
  recordSalary({ src: 'BIDV', amount: 18000000, parts: new Map([['TEC', 12000000]]), ym: '2026-12' });
  assert.equal(state.transfers.filter((t) => t.tu === 'TP').length, 1, 'ghi lại không xoá lần chuyển tay');
  const head = salaryIn(state.transfers, '2026-12');
  const res = deleteSalary(head.id);
  assert.equal(res.splits, 1);
  assert.deepEqual(state.transfers.map((t) => t.tu), ['TP']);
  res.undo();
  assert.equal(state.transfers.length, 3);
});

