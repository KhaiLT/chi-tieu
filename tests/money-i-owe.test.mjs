// Khoản tôi nợ người khác (người khác trả hộ, tôi vay tiền): không lẫn vào "đang chờ thu", tính đúng số dư và tiền khả dụng.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear(),
};
mem.set('ct.session', JSON.stringify({ token: 't', uid: 'u1', email: 'a@example.com', onboarded: true }));

const { debtorGroups, owedToMe, owedByMe, isMyDebt, debtKindLabel } = await import('../js/calc-debt.js');
const { monthStats, monthReport } = await import('../js/calc-month.js');
const { dailyBudget } = await import('../js/calc-daily-budget.js');
const { currentBalance, availableCash } = await import('../js/calc-account-balances.js');
const { cardStatus, parseCreditCards } = await import('../js/calc-credit-cards.js');

const debt = (id, loai, so_tien, extra = {}) => ({
  id, loai, so_tien, nguoi: 'Minh', ngay: '2026-12-20', nguon: 'TK', da_tra: false, ngay_tra: '', nhom_bill: '',
  ghi_chu: '', tao_luc: '2026-12-20 12:00:00', ...extra,
});
const lent = debt('n1', 'cho_vay', 500000, { nguoi: 'Hà' });
const paidFor = debt('n2', 'tra_ho', 300000);
const borrowed = debt('n3', 'di_vay', 2000000, { nguoi: 'Lan' });
const debts = [lent, paidFor, borrowed];
const settings = { thu_nhap: 20000000, tiet_kiem: 0 };

test('phân loại: trả hộ, vay tiền là khoản tôi nợ; chia bill, cho vay là khoản người khác nợ tôi', () => {
  assert.deepEqual(owedToMe(debts).map((d) => d.id), ['n1']);
  assert.deepEqual(owedByMe(debts).map((d) => d.id), ['n2', 'n3']);
  assert.equal(isMyDebt({ loai: 'chia_bill' }), false);
  assert.deepEqual(['tra_ho', 'di_vay', 'cho_vay', 'chia_bill'].map(debtKindLabel), ['Trả hộ', 'Vay tiền', 'Cho vay', 'Chia bill']);
});

test('nhóm theo người: mặc định chỉ người nợ tôi; mine chỉ người tôi nợ; khoản đã trả không hiện', () => {
  assert.deepEqual(debtorGroups(debts, '2026-12-30').map((g) => g.nguoi), ['Hà']);
  const mine = debtorGroups(debts, '2026-12-30', { mine: true });
  assert.deepEqual(mine.map((g) => [g.nguoi, g.total]), [['Lan', 2000000], ['Minh', 300000]]);
  assert.deepEqual(debtorGroups([{ ...borrowed, da_tra: true }], '2026-12-30', { mine: true }), []);
});

test('còn được tiêu và mức ngày: chỉ cho vay chưa thu bị trừ; khoản tôi nợ không trừ thêm (trả hộ đã là khoản chi)', () => {
  const tx = [{ id: 't1', ngay: '2026-12-20', so_tien: 300000, nhom: 'Ăn uống', nguon: 'Minh trả hộ', co_dinh: false }];
  const s = monthStats({ tx, debts, settings }, '2026-12', '2026-12-30');
  assert.equal(s.remaining, 20000000 - 300000 - 500000);
  assert.equal(s.owedAll, 500000, 'đang chờ thu không gồm khoản tôi nợ');
  assert.equal(monthReport({ tx, debts, settings }, '2026-12', []).owedAll, 500000);
  const withMine = dailyBudget({ tx, debts, settings }, '2026-12-30');
  const without = dailyBudget({ tx, debts: [lent], settings }, '2026-12-30');
  assert.deepEqual(withMine, without);
});

test('số dư: cho vay trừ, vay tiền cộng khi ghi sau lúc nhập số dư; trả nợ trừ từ ngày trả', () => {
  const b = { nguon: 'TK', so_du: 10000000, luc: '2026-12-15 08:00:00' };
  assert.equal(currentBalance(b, { debts }), 10000000 - 500000 + 2000000);
  const repaid = [lent, { ...borrowed, da_tra: true, ngay_tra: '2026-12-28' }, { ...paidFor, da_tra: true, ngay_tra: '2026-12-29' }];
  assert.equal(currentBalance(b, { debts: repaid }), 10000000 - 500000 + 2000000 - 2000000 - 300000);
  // Nhập lại số dư sau khi trả: tiền vay và tiền trả đều đã nằm trong số mới
  const later = { nguon: 'TK', so_du: 7000000, luc: '2026-12-30 09:00:00' };
  assert.equal(currentBalance(later, { debts: repaid }), 7000000);
  assert.equal(currentBalance({ ...b, nguon: 'Khác' }, { debts: repaid }), 10000000, 'nguồn khác không đổi');
});

test('tiền khả dụng trừ thêm tiền tôi còn nợ', () => {
  const r = availableCash([{ current: 10000000 }], [{ total: 1000000 }], 2000000, 2300000);
  assert.deepEqual(r, { cash: 10000000, debt: 1000000, saving: 2000000, owing: 2300000, value: 4700000 });
  assert.equal(availableCash([{ current: 5 }], [], 0).owing, 0);
});

test('thẻ tín dụng: khoản tôi nợ ghi nguồn là thẻ không cộng vào dư nợ thẻ', () => {
  const [card] = parseCreditCards({ the_tin_dung: 'c1 | VIB | 5 | 55 | 10 | 30000000 | xanh | VIB |  | ' });
  const onCard = { ...borrowed, nguon: 'VIB' };
  const a = cardStatus(card, { tx: [], debts: [onCard] }, '2026-12-30');
  const b = cardStatus(card, { tx: [], debts: [] }, '2026-12-30');
  assert.equal(a.total, b.total);
});

test('ghi "trả hộ": thêm khoản chi nguồn "<người> trả hộ" và khoản nợ trỏ tới nó; xoá khoản nợ xoá cả khoản chi', async () => {
  const { state } = await import('../js/store.js');
  const { addMyDebt, deleteDebt } = await import('../js/actions.js');
  state.tx = []; state.debts = [];
  const undo = addMyDebt({ kind: 'tra_ho', nguoi: 'Minh', so_tien: 250000, nguon: 'TK', ngay: '2026-12-30', nhom: 'Ăn uống' });
  assert.equal(state.tx.length, 1);
  assert.equal(state.tx[0].nguon, 'Minh trả hộ');
  assert.equal(state.debts[0].loai, 'tra_ho');
  assert.equal(state.debts[0].nhom_bill, state.tx[0].id);
  const restore = deleteDebt(state.debts[0].id);
  assert.deepEqual([state.tx.length, state.debts.length], [0, 0]);
  restore();
  assert.deepEqual([state.tx.length, state.debts.length], [1, 1]);
  undo();
  assert.deepEqual([state.tx.length, state.debts.length], [0, 0]);
  addMyDebt({ kind: 'di_vay', nguoi: 'Lan', so_tien: 2000000, nguon: 'TK', ngay: '2026-12-30' });
  assert.deepEqual([state.tx.length, state.debts[0].loai, state.debts[0].nhom_bill], [0, 'di_vay', '']);
});

test('trả nợ cùng ngày nhập lại số dư: so theo giờ trả, không trừ hai lần', () => {
  const repaidAt = (t) => [{ ...borrowed, tao_luc: '2026-12-01 08:00:00', da_tra: true, ngay_tra: t }];
  const b = { nguon: 'TK', so_du: 10000000, luc: '2026-12-30 15:00:00' };
  assert.equal(currentBalance(b, { debts: repaidAt('2026-12-30 14:00:00') }), 10000000, 'trả trước lúc nhập: số mới đã gồm');
  assert.equal(currentBalance(b, { debts: repaidAt('2026-12-30 16:00:00') }), 8000000, 'trả sau lúc nhập: trừ');
  assert.equal(currentBalance(b, { debts: repaidAt('2026-12-30') }), 8000000, 'dữ liệu chỉ có ngày: coi như trả cuối ngày');
  assert.equal(currentBalance(b, { debts: repaidAt('2026-12-29') }), 10000000);
});

test('sửa / xoá khoản chi "trả hộ" ở Lịch sử: khoản nợ đổi theo, nguồn giữ nguyên; đã trả rồi thì xoá khoản chi vẫn giữ khoản nợ', async () => {
  const { state } = await import('../js/store.js');
  const { addMyDebt, updateTx, deleteTx, markPaid } = await import('../js/actions.js');
  state.tx = []; state.debts = [];
  addMyDebt({ kind: 'tra_ho', nguoi: 'Minh', so_tien: 300000, nguon: 'TK', ngay: '2026-12-30', nhom: 'Ăn uống' });
  const txId = state.tx[0].id;
  const undo = updateTx(txId, { so_tien: 350000, ngay: '2026-12-29', nguon: 'TK' });
  assert.deepEqual([state.tx[0].so_tien, state.tx[0].nguon], [350000, 'Minh trả hộ']);
  assert.deepEqual([state.debts[0].so_tien, state.debts[0].ngay], [350000, '2026-12-29']);
  undo();
  assert.deepEqual([state.tx[0].so_tien, state.debts[0].so_tien], [300000, 300000]);
  const restore = deleteTx(txId);
  assert.deepEqual([state.tx.length, state.debts.length], [0, 0]);
  restore();
  markPaid([state.debts[0].id]);
  assert.match(state.debts[0].ngay_tra, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/, 'khoản tôi nợ lưu cả giờ trả');
  deleteTx(txId);
  assert.deepEqual([state.tx.length, state.debts.length], [0, 1], 'khoản nợ đã trả giữ lại làm lịch sử');
});

test('thẻ 1 chạm không học khoản "trả hộ" (sẽ ghi thành chi thường, mất khoản nợ)', async () => {
  const { quickButtons } = await import('../js/calc-habits.js');
  const row = (id) => ({ id, ngay: '2026-12-29', so_tien: 250000, nhom: 'Ăn uống', nguon: 'Minh trả hộ', ghi_chu: 'Minh trả hộ', co_dinh: false, tao_luc: `2026-12-29 1${id}:00:00` });
  const learned = quickButtons({ tx: [row(1), row(2), row(3)] }, ['Ăn uống'], '2026-12-30');
  assert.equal(learned.some((b) => b.ghi_chu === 'Minh trả hộ' && b.learned), false);
  const normal = quickButtons({ tx: [1, 2, 3].map((i) => ({ ...row(i), nguon: 'TK' })) }, ['Ăn uống'], '2026-12-30');
  assert.equal(normal.some((b) => b.ghi_chu === 'Minh trả hộ' && b.learned), true, 'đối chứng: nguồn thường thì vẫn học');
});

test('trả lại khoản "trả hộ": lưu tài khoản thật đã trả, trừ đúng số dư, khoản chi hiện tài khoản đó; đổi lại được', async () => {
  const { state } = await import('../js/store.js');
  const { addMyDebt, markPaid, updateTx } = await import('../js/actions.js');
  const { withRepaidSource } = await import('../js/calc-debt.js');
  const { bySource } = await import('../js/calc-month.js');
  state.tx = []; state.debts = [];
  addMyDebt({ kind: 'tra_ho', nguoi: 'Minh', so_tien: 300000, nguon: 'BIDV', ngay: '2026-12-30', nhom: 'Ăn uống' });
  addMyDebt({ kind: 'di_vay', nguoi: 'Minh', so_tien: 1000000, nguon: 'BIDV', ngay: '2026-12-30' });
  const shown = () => withRepaidSource(state.tx, state.debts)[0];
  const balance = (nguon) => currentBalance({ nguon, so_du: 5000000, luc: '2020-01-01 00:00:00' }, state);
  assert.equal(shown().nguon, 'Minh trả hộ', 'chưa trả thì chưa có tài khoản nào');

  const undoPay = markPaid(state.debts.map((d) => d.id), 'TEC');
  assert.deepEqual([shown().nguon, shown().tra_ho], ['TEC', 'Minh trả hộ']);
  assert.equal(state.tx[0].nguon, 'Minh trả hộ', 'dữ liệu gốc giữ nguyên để số dư không bị trừ hai lần');
  assert.deepEqual([balance('TEC'), balance('BIDV')], [3700000, 6000000], 'vay vào BIDV, trả cả hai khoản bằng TEC');
  const sources = bySource({ ...state, tx: withRepaidSource(state.tx, state.debts) }, '2026-12', ['TEC', 'BIDV']);
  assert.deepEqual(sources.map((x) => [x.nguon, x.total]), [['TEC', 300000], ['BIDV', 0]]);

  const undoMove = updateTx(state.tx[0].id, { nguon: 'BIDV' });
  assert.deepEqual([shown().nguon, balance('TEC'), balance('BIDV')], ['BIDV', 4000000, 5700000]);
  undoMove();
  assert.deepEqual([shown().nguon, balance('TEC'), balance('BIDV')], ['TEC', 3700000, 6000000]);
  undoPay();
  assert.deepEqual([shown().nguon, state.debts[0].nguon], ['Minh trả hộ', 'BIDV']);
});

test('khoản đã trả gom theo tháng trả, mới nhất trước, tách tiền thu và tiền trả', async () => {
  const { paidByMonth } = await import('../js/calc-debt.js');
  const months = paidByMonth([
    { ...lent, da_tra: true, ngay_tra: '2026-11-30' },
    { ...paidFor, da_tra: true, ngay_tra: '2026-12-02 09:00:00' },
    { ...borrowed, da_tra: true, ngay_tra: '2026-12-20 09:00:00' }, debt('n9', 'cho_vay', 1),
  ]);
  assert.deepEqual(months.map((m) => [m.ym, m.items.map((d) => d.id), m.received, m.repaid]),
    [['2026-12', ['n3', 'n2'], 0, 2300000], ['2026-11', ['n1'], 500000, 0]]);
});

test('xoá khoản đã trả: số dư giữ nguyên dù nhập số dư lúc nào, khoản chi còn lại với tài khoản đã trả; hoàn tác đủ', async () => {
  const { state } = await import('../js/store.js');
  const { deletePaidDebts } = await import('../js/debt-cleanup.js');
  const { balances } = await import('../js/credit-cards.js');
  const cases = ['2026-12-01 00:00:00', '2026-12-21 00:00:00', '2026-12-31 00:00:00'];
  for (const luc of cases) {
    state.settings = { ...state.settings, danh_sach_nguon: 'TK, TEC', the_tin_dung: '', so_du: `TK | 5000000 | ${luc}\nTEC | 3000000 | ${luc}` };
    state.tx = [{ id: 't1', ngay: '2026-12-20', so_tien: 300000, nhom: 'Ăn uống', nguon: 'Minh trả hộ', ghi_chu: '', co_dinh: false, nhom_bill: '', tao_luc: '2026-12-20 12:00:00' }];
    state.debts = [
      { ...paidFor, nhom_bill: 't1', nguon: 'TEC', da_tra: true, ngay_tra: '2026-12-25 09:00:00' },
      { ...borrowed, nhom_bill: 'tra_tu:TEC', da_tra: true, ngay_tra: '2026-12-25 09:00:00' },
      { ...lent, da_tra: true, ngay_tra: '2026-12-26' }, debt('n8', 'cho_vay', 70000),
    ];
    const snapshot = () => structuredClone({ tx: state.tx, debts: [...state.debts].sort((a, b) => a.id.localeCompare(b.id)), so_du: state.settings.so_du });
    const now = () => balances().map((b) => [b.nguon, b.current]);
    const [start, money] = [snapshot(), now()];
    const { count, undo } = deletePaidDebts(state.debts.map((d) => d.id));
    assert.equal(count, 3, 'khoản chưa trả không bị xoá');
    assert.deepEqual(state.debts.map((d) => d.id), ['n8']);
    assert.deepEqual(state.tx.map((t) => [t.id, t.nguon]), [['t1', 'TEC']]);
    assert.deepEqual(now(), money, `số dư nhập lúc ${luc}`);
    undo();
    assert.deepEqual(snapshot(), start);
  }
});

test('khoản trả trước bằng thẻ còn trong dư nợ thẻ thì chưa cho xoá', async () => {
  const { state } = await import('../js/store.js');
  const { deletePaidDebts } = await import('../js/debt-cleanup.js');
  const { todayISO } = await import('../js/format.js');
  state.settings = { ...state.settings, danh_sach_nguon: 'TK', the_tin_dung: 'c1 | VIB | 5 | 55 | 10 | 30000000 | xanh | VIB |  | ' };
  state.tx = [];
  state.debts = [{ ...lent, nguon: 'VIB', ngay: todayISO(), da_tra: true, ngay_tra: todayISO() }];
  const { count, kept } = deletePaidDebts(['n1']);
  assert.deepEqual([count, kept, state.debts.length], [0, 1, 1]);
});

const repaidByTec = async () => {
  const { state } = await import('../js/store.js');
  const { addMyDebt, markPaid } = await import('../js/actions.js');
  const { balances } = await import('../js/credit-cards.js');
  state.settings = { ...state.settings, danh_sach_nguon: 'TEC, BIDV', the_tin_dung: '', so_du: 'TEC | 5000000 | 2020-01-01 00:00:00' };
  state.tx = []; state.debts = []; state.payments = []; state.transfers = [];
  addMyDebt({ kind: 'tra_ho', nguoi: 'Minh', so_tien: 300000, nguon: 'BIDV', ngay: '2026-12-30', nhom: 'Ăn uống' });
  markPaid([state.debts[0].id], 'TEC');
  return { state, tec: () => balances().find((b) => b.nguon === 'TEC').current };
};

test('sửa số tiền, ngày khoản "trả hộ" đã trả: khoản nợ và số dư đổi theo, hoàn tác đủ', async () => {
  const { updateTx } = await import('../js/actions.js');
  const { markUnpaid } = await import('../js/debt-cleanup.js');
  const { state, tec } = await repaidByTec();
  const before = structuredClone(state.debts);
  assert.equal(tec(), 4700000);
  const undo = updateTx(state.tx[0].id, { so_tien: 500000, ngay: '2026-12-29', nguon: 'TEC' });
  assert.deepEqual([state.debts[0].so_tien, state.debts[0].ngay, state.debts[0].nguon, tec()], [500000, '2026-12-29', 'TEC', 4500000]);
  undo();
  assert.deepEqual(state.debts, before);
  assert.equal(tec(), 4700000);
  updateTx(state.tx[0].id, { so_tien: 500000 });
  markUnpaid(state.debts[0].id);
  assert.deepEqual([state.debts[0].so_tien, state.tx[0].so_tien], [500000, 500000]);
});

test('khoản chi ghi nhầm đã xoá: xoá khoản đã trả như chưa từng trả thì tiền về tài khoản, hoàn tác được', async () => {
  const { deleteTx } = await import('../js/actions.js');
  const { isExpenseGone, deleteMistakenRepayment } = await import('../js/debt-cleanup.js');
  const { state, tec } = await repaidByTec();
  const [debt] = state.debts;
  assert.equal(isExpenseGone(debt), false);
  deleteTx(state.tx[0].id);
  assert.equal(isExpenseGone(debt), true);
  assert.equal(tec(), 4700000);
  const undo = deleteMistakenRepayment(debt.id);
  assert.deepEqual([state.debts.length, tec()], [0, 5000000]);
  undo();
  assert.deepEqual([state.debts.length, tec()], [1, 4700000]);
  assert.equal(deleteMistakenRepayment('khong-co'), null);
});
