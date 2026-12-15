import { test } from 'node:test';
import assert from 'node:assert/strict';

// Bộ nhớ tạm thay localStorage (store/sync đọc ghi qua đây)
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear(),
};

const cc = { ...await import('../js/calc-credit-cards.js'), ...await import('../js/calc-card-pick.js') };
const rem = await import('../js/calc-card-reminders.js');
const bal = await import('../js/calc-account-balances.js');
const { parseQuick } = await import('../js/quick-parse.js');
const { monthStats } = await import('../js/calc-month.js');
const core = await import('../js/core.js');

const VIB = { id: 'c_vib', ten: 'VIB mùng 5', han: 5, mien_lai: 55, chot: 10, ten_cu: [], bat_dau: '2026-11-11' };
const TCB = { id: 'c_tcb', ten: 'Techcombank mùng 10', han: 10, mien_lai: 45, chot: 25, ten_cu: [], bat_dau: '2026-10-26' };
const tx = (ngay, so_tien, nguon = 'VIB mùng 5', extra = {}) => ({ id: `t${ngay}${so_tien}`, ngay, so_tien, nguon, nhom: 'Ăn trưa', ...extra });

test('ngày chốt gợi ý = ngày tất toán − (miễn lãi − 30), quay vòng trong tháng', () => {
  assert.equal(cc.suggestCloseDay(5, 55), 10);
  assert.equal(cc.suggestCloseDay(10, 45), 25);
  assert.equal(cc.suggestCloseDay(25, 45), 10);
  assert.equal(cc.suggestCloseDay(15, 45), 30);
});

test('kỳ sao kê, hạn tất toán và số ngày miễn lãi theo ngày quẹt', () => {
  assert.equal(cc.closeOf(VIB, '2026-12-09'), '2026-12-10');
  assert.equal(cc.closeOf(VIB, '2026-12-10'), '2026-12-10', 'quẹt đúng ngày chốt vẫn vào kỳ đang chốt');
  assert.equal(cc.closeOf(VIB, '2026-12-11'), '2027-01-10');
  assert.equal(cc.dueOf(VIB, '2026-12-10'), '2027-01-05');
  assert.equal(cc.graceDays(VIB, '2026-12-09'), 27);
  assert.equal(cc.graceDays(VIB, '2026-12-11'), 56, 'quẹt ngay sau ngày chốt được miễn lãi lâu nhất');
  assert.equal(cc.graceDays(TCB, '2026-12-09'), 32);
  // Ngày chốt 31 ở tháng 2 lùi về cuối tháng
  const end = { ...VIB, chot: 31, han: 20 };
  assert.equal(cc.closeOf(end, '2027-02-15'), '2027-02-28');
  assert.equal(cc.dueOf(end, '2027-02-28'), '2027-03-20');
  assert.equal(cc.bestCard([VIB, TCB], '2026-12-09').id, 'c_tcb');
  assert.equal(cc.bestCard([VIB, TCB], '2026-12-11').id, 'c_vib');
});

test('dư nợ tách bạch: đã chốt chờ tất toán / đang tích lũy; tất toán đưa phần đã chốt về 0', () => {
  const data = {
    tx: [tx('2026-11-05', 999000), tx('2026-11-20', 1500000), tx('2026-12-08', 400000), tx('2026-12-12', 250000),
      tx('2026-12-12', 90000, 'Tiền mặt')],
    debts: [{ ngay: '2026-12-01', so_tien: 300000, nguon: 'VIB mùng 5' }], // quẹt hộ người khác vẫn phải trả
    payments: [],
  };
  const s = cc.cardStatus(VIB, data, '2026-12-20');
  assert.equal(s.lastClose, '2026-12-10');
  assert.equal(s.pending, 1500000 + 400000 + 300000, 'trước ngày bắt đầu theo dõi bị bỏ qua');
  assert.equal(s.accumulating, 250000);
  assert.equal(s.pendingDue, '2027-01-05');
  assert.equal(s.daysToDue, 16);
  assert.equal(s.nextClose, '2027-01-10');
  const paid = cc.cardStatus(VIB, { ...data, payments: [{ the: 'c_vib', ky: '2026-12-10', so_tien: 2200000 }] }, '2026-12-20');
  assert.equal(paid.pending, 0);
  assert.equal(paid.accumulating, 250000);
  assert.equal(paid.lastPayment.so_tien, 2200000);
});

test('kỳ chưa trả quá hạn được báo; khoản ghi bằng tên cũ của thẻ vẫn thuộc thẻ', () => {
  const card = { ...VIB, ten: 'VIB', ten_cu: ['Thẻ tín dụng'] };
  const s = cc.cardStatus(card, { tx: [tx('2026-11-20', 500000, 'Thẻ tín dụng')], debts: [] }, '2027-01-07');
  assert.equal(s.pending, 500000);
  assert.equal(s.overdue, true);
  assert.equal(s.daysToDue, -2);
  assert.deepEqual(cc.dueSoon([s]).map((x) => x.card.id), ['c_vib']);
});

test('thẻ mới: bắt đầu theo dõi sau kỳ đã quá hạn trả, kỳ đã chốt mà chưa tới hạn vẫn chờ tất toán', () => {
  // Hôm nay 20/12: kỳ chốt 10/12 hạn 05/01 chưa tới → theo dõi từ 11/11
  assert.equal(cc.defaultStart(VIB, '2026-12-20'), '2026-11-11');
  // Hôm nay 08/01: kỳ chốt 10/12 đã quá hạn 05/01 → theo dõi từ 11/12
  assert.equal(cc.defaultStart(VIB, '2027-01-08'), '2026-12-11');
});

test('dữ liệu cũ: nguồn "Thẻ tín dụng" thành thẻ tạm id cố định; lưu rồi đọc lại không đổi', () => {
  const legacy = cc.parseCreditCards({ danh_sach_nguon: 'Tài khoản chính, Thẻ tín dụng, Tiền mặt' });
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].id, 'c_thetindung');
  assert.equal(legacy[0].legacy, true);
  const text = cc.serializeCreditCards([{ ...VIB, ten_cu: ['Thẻ cũ'], han_muc: 30000000, mau: 'xanh', viet_tat: 'VIB' }]);
  const [back] = cc.parseCreditCards({ the_tin_dung: text, danh_sach_nguon: 'Thẻ tín dụng' });
  assert.equal(back.ten, 'VIB mùng 5');
  assert.equal(back.chot, 10);
  assert.equal(back.han_muc, 30000000);
  assert.deepEqual(back.ten_cu, ['Thẻ cũ']);
  assert.equal(back.bat_dau, '2026-11-11');
  assert.deepEqual(cc.parseCreditCards({ the_tin_dung: '', danh_sach_nguon: 'Thẻ tín dụng' }), [], 'đã xoá hết thẻ thì không tạo lại thẻ tạm');
});

test('ngân sách tháng tính khoản quẹt thẻ ngay ngày quẹt (theo tên thẻ mới)', () => {
  const settings = { thu_nhap: 21000000, tiet_kiem: 5000000, the_tin_dung: cc.serializeCreditCards([VIB]) };
  const s = monthStats({ tx: [tx('2026-12-08', 400000), tx('2026-12-09', 50000, 'Tiền mặt')], debts: [], settings }, '2026-12', '2026-12-10');
  assert.equal(s.spent, 450000);
  assert.equal(s.credit, 400000);
});

test('mốc nhắc: 2 ngày trước chốt 9:00, 3 ngày trước hạn 9:00, đúng hạn 8:30; mỗi mốc nhắc một lần', () => {
  const s = cc.cardStatus(VIB, { tx: [tx('2026-12-08', 2850000), tx('2026-12-12', 100000)], debts: [] }, '2026-12-20');
  const list = rem.cardMilestones(s);
  assert.deepEqual(list.map((m) => m.kind), ['close', 'due3', 'due0']);
  const [close, due3, due0] = list;
  assert.equal(close.at.toString(), new Date(2027, 0, 8, 9, 0).toString());
  assert.equal(due3.at.toString(), new Date(2027, 0, 2, 9, 0).toString());
  assert.equal(due0.at.toString(), new Date(2027, 0, 5, 8, 30).toString());
  assert.match(due3.body, /Cần chuẩn bị 2\.850\.000đ/);
  assert.match(close.body, /chốt sao kê ngày 10\/01\. Dư nợ hiện tại: 100\.000đ/);
  const now = new Date(2027, 0, 3, 10, 0);
  assert.deepEqual(rem.dueMilestones(list, now, new Set()).map((m) => m.kind), ['due3']);
  assert.deepEqual(rem.dueMilestones(list, now, new Set([due3.key])), []);
  assert.equal(rem.nextMilestone(list, now).kind, 'due0');
  assert.deepEqual(rem.dueMilestones(list, new Date(2027, 0, 6, 9, 0), new Set()), [], 'qua ngày tất toán thì thôi nhắc');
});

test('số dư: khoản chi và khoản trả thẻ ghi sau lúc nhập tự trừ; tiền khả dụng', () => {
  const list = bal.parseBalances('VCB | 25000000 | 2026-12-10 08:00:00\nTiền mặt | 2000000 | 2026-12-01 00:00:00');
  const data = {
    tx: [{ nguon: 'VCB', so_tien: 300000, tao_luc: '2026-12-10 09:00:00' }, { nguon: 'VCB', so_tien: 999, tao_luc: '2026-12-09 23:00:00' }],
    debts: [], payments: [{ nguon: 'VCB', so_tien: 2850000, tao_luc: '2026-12-11 07:00:00' }],
  };
  assert.equal(bal.currentBalance(list[0], data), 25000000 - 300000 - 2850000);
  const cash = bal.availableCash(list.map((b) => ({ ...b, current: bal.currentBalance(b, data) })), [{ total: 3000000 }], 5000000);
  assert.equal(cash.cash, 21850000 + 2000000);
  assert.equal(cash.value, 23850000 - 3000000 - 5000000);
  assert.equal(bal.serializeBalances(list), 'VCB | 25000000 | 2026-12-10 08:00:00\nTiền mặt | 2000000 | 2026-12-01 00:00:00');
});

test('gõ nhanh: viết tắt của thẻ chọn đúng thẻ; "thẻ" chung chung chọn thẻ miễn lãi lâu nhất', () => {
  const cards = cc.parseCreditCards({ the_tin_dung: cc.serializeCreditCards([{ ...VIB, viet_tat: 'VIB' }, { ...TCB, viet_tat: 'TCB' }]) });
  const ctx = { categories: ['Cà phê, nước uống'], sources: ['Tiền mặt', 'VIB mùng 5', 'Techcombank mùng 10'], cardRules: cc.cardSourceRules(cards) };
  assert.equal(parseQuick('cafe 35 tcb', ctx).nguon, 'Techcombank mùng 10');
  assert.equal(parseQuick('cafe 35 vib', ctx).ghi_chu, 'Cafe');
  const p = parseQuick('cafe 35 thẻ', { ...ctx, creditFallback: 'VIB mùng 5' });
  assert.equal(p.nguon, 'VIB mùng 5');
  assert.equal(p.ghi_chu, 'Cafe');
  assert.equal(parseQuick('cafe 35 thẻ', ctx).nguon, null, 'không có thẻ mặc định thì để app tự đoán');
});

test('thêm / đổi tên / tất toán thẻ: lưu vào the_tin_dung + sheet TatToan, không tạo khoản chi', () => {
  core.setData({ tx: [], debts: [], settings: { danh_sach_nguon: 'VCB, Thẻ tín dụng, Tiền mặt' } });
  assert.deepEqual(core.accounts(), ['VCB', 'Tiền mặt']);
  assert.deepEqual(core.sources(), ['VCB', 'Tiền mặt', 'Thẻ tín dụng'], 'thẻ kiểu cũ vẫn chọn được');
  const today = core.todayISO();
  const legacy = core.creditCards()[0];
  // Lịch theo ngày chạy test: chốt 3 ngày trước, hạn trả 15 ngày sau → kỳ vừa chốt đang chờ tất toán
  const day = (n) => Number(core.addDays(today, n).slice(8));
  // Đổi tên thẻ cũ: khoản đã ghi bằng "Thẻ tín dụng" vẫn thuộc thẻ
  const { card } = core.upsertCard({ ...legacy, ten: 'VIB', han: day(15), mien_lai: 48, chot: day(-3) });
  assert.equal(card.id, 'c_thetindung');
  assert.deepEqual(card.ten_cu, ['Thẻ tín dụng']);
  assert.equal(typeof core.state.settings.the_tin_dung, 'string');
  assert.deepEqual(core.sources(), ['VCB', 'Tiền mặt', 'VIB']);
  assert.equal(core.nameTaken('vcb'), true);
  assert.equal(core.nameTaken('VIB', card.id), false);
  // Một khoản trong kỳ đã chốt → tất toán từ VCB
  const closedDay = cc.lastCloseBefore(card, today);
  assert.equal(closedDay, core.addDays(today, -3));
  const s0 = cc.cardStatus(core.creditCards()[0], core.state, today);
  core.addTx({ ngay: closedDay, so_tien: 700000, nhom: 'Ăn trưa', nguon: 'Thẻ tín dụng' });
  const before = core.state.tx.length;
  const pending = cc.cardStatus(core.creditCards()[0], core.state, today).pending;
  assert.equal(pending, s0.pending + 700000);
  const r = core.payCard(card.id, 'VCB');
  assert.equal(r.amount, pending);
  assert.equal(core.state.tx.length, before, 'tất toán không cộng trùng vào chi tiêu');
  assert.equal(core.state.payments.length, 1);
  assert.equal(core.state.payments[0].nguon, 'VCB');
  assert.equal(cc.cardStatus(core.creditCards()[0], core.state, today).pending, 0);
  assert.equal(core.lastPaySource(), 'VCB');
  r.undo();
  assert.equal(core.state.payments.length, 0);
  assert.equal(core.payCard('khong-co', 'VCB'), null);
});

test('viết tắt và từ khoá gõ nhanh: bỏ từ chung chung, từ khoá trùng giữa hai thẻ không dùng', () => {
  assert.equal(cc.autoShort('Thẻ VIB'), 'VIB');
  assert.equal(cc.autoShort('HSBC Visa'), 'HSBC');
  const a = { ...VIB, ten: 'Thẻ tín dụng VIB', viet_tat: 'VIB' };
  const b = { ...TCB, ten: 'Thẻ tín dụng TCB', viet_tat: 'TCB', ten_cu: ['Visa'] };
  const rules = Object.fromEntries(cc.cardSourceRules([a, b]));
  assert.ok(rules['Thẻ tín dụng VIB'].includes('vib'));
  assert.ok(!rules['Thẻ tín dụng TCB'].includes('visa'), 'tên chỉ gồm từ chung chung không thành từ khoá');
  const twin = Object.fromEntries(cc.cardSourceRules([{ ...a, viet_tat: 'TD' }, { ...b, viet_tat: 'TD' }]));
  assert.ok(!twin['Thẻ tín dụng VIB'].includes('td') && !twin['Thẻ tín dụng TCB'].includes('td'));
});

test('đã có danh sách thẻ thì nguồn tên kiểu "tín dụng" không bị đoán là thẻ', () => {
  const legacy = cc.creditMatcher({ danh_sach_nguon: 'Tiền mặt\nThẻ tín dụng' });
  assert.equal(legacy('Thẻ tín dụng'), true);
  const s = { the_tin_dung: cc.serializeCreditCards([VIB]) };
  const m = cc.creditMatcher(s);
  assert.equal(m('VIB mùng 5'), true);
  assert.equal(m('Quỹ tín dụng nhân dân'), false);
  assert.equal(cc.creditMatcher({ the_tin_dung: '' })('Thẻ tín dụng'), false, 'xoá hết thẻ: không còn thẻ tạm');
});

test('kỳ cũ chưa trả còn sót: hạn hiển thị là hạn của kỳ chốt gần nhất, không phải kỳ cũ', () => {
  const s = cc.cardStatus(VIB, { tx: [tx('2026-11-12', 300000), tx('2026-11-20', 200000)], payments: [] }, '2026-12-20');
  assert.equal(s.lastClose, '2026-12-10');
  assert.equal(s.currentDue, '2027-01-05');
  const none = cc.cardStatus(VIB, { tx: [tx('2026-12-15', 100000)], payments: [] }, '2026-12-20');
  assert.equal(none.pending, 0);
  assert.equal(none.currentDue, '');
});
