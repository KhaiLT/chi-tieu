// Chuyển tiền giữa các tài khoản của mình và đối soát số dư thật: số dư từng tài khoản đúng, không lẫn vào chi tiêu.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear(),
};
mem.set('ct.session', JSON.stringify({ token: 't', uid: 'u1', email: 'a@example.com', onboarded: true }));

const { currentBalance, reconcile, withBalance, parseBalances, isReconcileTx } = await import('../js/calc-account-balances.js');
const { monthStats } = await import('../js/calc-month.js');
const { state } = await import('../js/store.js');
const { addTransfer, deleteTransfer, lastTransfer, setBalance, recordUnknownSpend } = await import('../js/account-actions.js');
const { balances } = await import('../js/credit-cards.js');

const xfer = (id, tu, den, so_tien, tao_luc) => ({ id, tu, den, so_tien, ghi_chu: '', ngay: tao_luc.slice(0, 10), tao_luc });

test('chuyển tiền: trừ tài khoản đi, cộng tài khoản đến, chỉ tính các lần sau lúc nhập số dư', () => {
  const bidv = { nguon: 'BIDV', so_du: 20000000, luc: '2027-01-10 08:00:00' };
  const tec = { nguon: 'TEC', so_du: 1000000, luc: '2027-01-10 08:00:00' };
  const transfers = [
    xfer('x0', 'BIDV', 'TEC', 5000000, '2027-01-09 20:00:00'), // trước lúc nhập: số dư nhập tay đã gồm
    xfer('x1', 'BIDV', 'TEC', 12000000, '2027-01-10 09:00:00'),
    xfer('x2', 'BIDV', 'TP', 6000000, '2027-01-10 09:01:00'),
  ];
  assert.equal(currentBalance(bidv, { transfers }), 2000000);
  assert.equal(currentBalance(tec, { transfers }), 13000000);
  const tx = [{ id: 't1', nguon: 'TEC', so_tien: 2740000, tao_luc: '2027-01-27 10:00:00' }];
  assert.equal(currentBalance(tec, { tx, transfers }), 10260000, 'chi tiền nhà từ TEC sau khi chuyển');
});

test('chuyển tiền không phải khoản chi: chi tiêu kỳ không đổi', () => {
  const settings = { thu_nhap: 20000000, tiet_kiem: 0 };
  const base = { tx: [], debts: [], settings, budgets: [] };
  const withX = { ...base, transfers: [xfer('x1', 'BIDV', 'TEC', 12000000, '2027-01-10 09:00:00')] };
  assert.equal(monthStats(withX, '2027-01', '2027-01-15').spent, monthStats(base, '2027-01', '2027-01-15').spent);
});

test('đối soát: khớp / thiếu (chi chưa ghi) / dư (tiền vào chưa ghi) / tài khoản chưa có số dư', () => {
  assert.deepEqual(reconcile(2300000, 2300000), { kind: 'match', diff: 0 });
  assert.deepEqual(reconcile(2300000, 1850000), { kind: 'missing', diff: -450000 });
  assert.deepEqual(reconcile(2300000, 3300000), { kind: 'extra', diff: 1000000 });
  assert.deepEqual(reconcile(null, 500000), { kind: 'new', diff: 0 });
  assert.equal(reconcile(0, 0).kind, 'match', 'ví rỗng vẫn đối soát được');
});

test('đặt số dư: thay đúng dòng của tài khoản đó, thêm dòng mới nếu chưa có, giữ các dòng khác', () => {
  const list = [{ nguon: 'BIDV', so_du: 1, luc: 'a' }, { nguon: 'TEC', so_du: 2, luc: 'b' }];
  assert.deepEqual(withBalance(list, 'TEC', 5, 'z'), [list[0], { nguon: 'TEC', so_du: 5, luc: 'z' }]);
  assert.deepEqual(withBalance(list, 'TP', 0, 'z').map((b) => b.nguon), ['BIDV', 'TEC', 'TP']);
});

test('thao tác: chuyển / xoá có hoàn tác; ghi chi chưa rõ làm số app tính khớp số thật; đặt số dư', () => {
  state.tx = []; state.debts = []; state.payments = []; state.transfers = [];
  state.settings = { ...state.settings, danh_sach_nguon: 'BIDV, TEC, TP', so_du: 'BIDV | 20000000 | 2026-01-10 08:00:00\nTP | 500000 | 2026-01-10 08:00:00', the_tin_dung: '' };
  const undo = addTransfer({ tu: 'BIDV', den: 'TP', so_tien: 6000000 });
  assert.equal(state.transfers.length, 1);
  assert.deepEqual(balances().map((b) => [b.nguon, b.current]), [['BIDV', 14000000], ['TP', 6500000]]);
  assert.equal(lastTransfer().den, 'TP');
  undo();
  assert.equal(state.transfers.length, 0);

  addTransfer({ tu: 'BIDV', den: 'TP', so_tien: 6000000, ghi_chu: ' lương ' });
  const id = state.transfers[0].id;
  assert.equal(state.transfers[0].ghi_chu, 'lương');
  const restore = deleteTransfer(id);
  assert.equal(state.transfers.length, 0);
  restore();
  assert.equal(state.transfers[0].id, id);

  // TP app tính 6.500.000, số thật 6.050.000 → ghi 450.000 chi chưa rõ
  recordUnknownSpend('TP', 450000);
  const unknown = state.tx.find(isReconcileTx);
  assert.deepEqual([unknown.nguon, unknown.so_tien, unknown.nhom], ['TP', 450000, 'Khác']);
  assert.equal(balances().find((b) => b.nguon === 'TP').current, 6050000);

  const undoBal = setBalance('TEC', 3000000);
  assert.equal(parseBalances(state.settings.so_du).find((b) => b.nguon === 'TEC').so_du, 3000000);
  assert.equal(balances().find((b) => b.nguon === 'TEC').current, 3000000);
  undoBal();
  assert.equal(parseBalances(state.settings.so_du).some((b) => b.nguon === 'TEC'), false);
});
