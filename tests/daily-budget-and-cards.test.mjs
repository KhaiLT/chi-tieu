import { test } from 'node:test';
import assert from 'node:assert/strict';

// Bộ nhớ tạm thay localStorage (store/sync đọc ghi qua đây)
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear(),
};

const { dailyBudget } = await import('../js/calc-daily-budget.js');
const cards = await import('../js/quick-cards.js');
const { state } = await import('../js/core.js');
const { OWNER_BUDGETS } = await import('../tools/dev-owner-sample-data.mjs');
const { presetCategories } = await import('../js/onboarding-presets.js');
state.budgets = OWNER_BUDGETS.map((b) => ({ ...b })); // Sheet lập từ bản một người dùng

const settings = { thu_nhap: 21000000, tiet_kiem: 5000000 }; // được tiêu 16tr
const t = (ngay, so_tien, extra = {}) => ({ ngay, so_tien, nhom: 'Ăn trưa', ...extra });

test('chia đều phần còn lại cho các ngày còn lại, tính cả hôm nay', () => {
  // Tháng 12 có 31 ngày; ngày 1 còn 31 ngày; cố định 3,1tr không tính là tiêu trong ngày
  const d = dailyBudget({ tx: [t('2026-12-01', 3100000, { co_dinh: true })], debts: [], settings }, '2026-12-01');
  assert.equal(d.daysLeft, 31);
  assert.equal(d.pool, 12900000);
  assert.equal(Math.round(d.base), Math.round(12900000 / 31));
  assert.equal(d.spentToday, 0);
});

test('mức hôm nay chốt từ đầu ngày: ghi thêm khoản hôm nay không làm mức tụt', () => {
  const tx = [t('2026-12-10', 200000)];
  const a = dailyBudget({ tx: [], debts: [], settings }, '2026-12-10');
  const b = dailyBudget({ tx, debts: [], settings }, '2026-12-10');
  assert.equal(a.base, b.base);
  assert.equal(b.spentToday, 200000);
  assert.equal(Math.round(b.leftToday), Math.round(a.base - 200000));
});

test('tiêu ít hơn mức → mai được nhiều hơn; vượt → mai bớt lại', () => {
  const day = '2026-12-10'; // còn 22 ngày
  const base = 16000000 / 22;
  const under = dailyBudget({ tx: [t(day, 100000)], debts: [], settings }, day);
  assert.ok(under.carry > 0);
  assert.equal(Math.round(under.tomorrow), Math.round((16000000 - 100000) / 21));
  const over = dailyBudget({ tx: [t(day, 2000000)], debts: [], settings }, day);
  assert.ok(over.carry < 0);
  assert.ok(over.leftToday < 0);
  assert.equal(Math.round(over.base), Math.round(base));
});

test('hôm qua vượt thì hôm nay mức thấp hơn (dồn ngày)', () => {
  const yesterday = dailyBudget({ tx: [t('2026-12-09', 3000000)], debts: [], settings }, '2026-12-09');
  const today = dailyBudget({ tx: [t('2026-12-09', 3000000)], debts: [], settings }, '2026-12-10');
  assert.equal(Math.round(today.base), Math.round(yesterday.tomorrow));
});

test('cho mượn hôm nay tính vào hôm nay; tiền trả về hôm nay dồn sang mai', () => {
  const debts = [
    { ngay: '2026-12-10', so_tien: 300000, da_tra: false },
    { ngay: '2026-12-02', so_tien: 500000, da_tra: true, ngay_tra: '2026-12-10' },
  ];
  const d = dailyBudget({ tx: [], debts, settings }, '2026-12-10');
  assert.equal(d.spentToday, 300000);
  assert.equal(d.pool, 16000000 - 500000); // khoản 500K vừa trả hôm nay vẫn tính như chưa về lúc đầu ngày
  const next = dailyBudget({ tx: [], debts, settings }, '2026-12-11');
  assert.equal(next.pool, 16000000 - 300000);
});

test('khoản ghi trước cho ngày sau trừ trước; tiền nợ về hôm nay vào mức ngày mai', () => {
  const future = dailyBudget({ tx: [t('2026-12-20', 3000000)], debts: [], settings }, '2026-12-09');
  assert.equal(future.pool, 13000000);
  assert.equal(future.spentToday, 0);
  const debts = [{ ngay: '2026-12-02', so_tien: 460000, da_tra: true, ngay_tra: '2026-12-10' }];
  const d = dailyBudget({ tx: [], debts, settings }, '2026-12-10');
  assert.equal(Math.round(d.tomorrow), Math.round(16000000 / 21));
});

test('giữ chỗ khoản cố định chưa ghi; hết tiền thì mức về 0', () => {
  const r = dailyBudget({ tx: [], debts: [], settings }, '2026-12-01', { reserve: 3100000 });
  assert.equal(r.pool, 12900000);
  const broke = dailyBudget({ tx: [t('2026-12-05', 17000000)], debts: [], settings }, '2026-12-10');
  assert.equal(broke.base, 0);
  assert.ok(broke.exhausted);
  const last = dailyBudget({ tx: [], debts: [], settings }, '2026-12-31');
  assert.equal(last.daysLeft, 1);
  assert.equal(last.tomorrow, null);
});

test('thẻ nhanh: đọc/ghi dòng "Tên | tiền | nhóm | nguồn", bỏ ký tự phân cách', () => {
  const list = [{ ghi_chu: 'Cà | phê', so_tien: 35000, nhom: 'Cà phê, nước uống', nguon: '' }];
  const text = cards.serializeCards(list);
  assert.equal(text, 'Cà phê | 35000 | Cà phê, nước uống | ');
  assert.deepEqual(cards.parseCards(text), [{ ghi_chu: 'Cà phê', so_tien: 35000, nhom: 'Cà phê, nước uống', nguon: '' }]);
  assert.deepEqual(cards.parseCards('Thiếu tiền |  | Ăn trưa\n\n'), []);
});

test('thẻ nhanh: chưa tuỳ chỉnh → lưới tự học; lưu → dùng thẻ riêng', () => {
  mem.clear(); delete state.settings.the_nhanh;
  const cats = state.budgets.map((b) => b.nhom);
  assert.equal(cards.customCards(), null);
  assert.equal(cards.gridCards(cats).length, 8);
  cards.saveCards([{ ghi_chu: 'Bánh mì', so_tien: 25000, nhom: 'Ăn trưa', nguon: 'Tiền mặt' }]);
  assert.deepEqual(cards.gridCards(cats).map((c) => c.ghi_chu), ['Bánh mì']);
  assert.equal(state.settings.the_nhanh, 'Bánh mì | 25000 | Ăn trưa | Tiền mặt');
});

test('thẻ nhanh: người mới chỉ thấy thẻ gợi ý của nhóm mình đã chọn', () => {
  mem.clear(); delete state.settings.the_nhanh;
  const cats = presetCategories('student');
  const grid = cards.gridCards(cats);
  assert.ok(grid.length > 0);
  assert.ok(grid.every((c) => cats.includes(c.nhom)), 'không lộ thẻ của nhóm cũ như "Mèo", "Ăn trưa"');
  assert.ok(grid.some((c) => c.nhom === 'Ăn uống'));
});

test('thẻ nhanh: nút tự học không ghi chú không bị mất khi sửa lần đầu, gợi ý không lặp', () => {
  mem.clear(); delete state.settings.the_nhanh;
  const cats = state.budgets.map((b) => b.nhom);
  const saved = state.tx;
  state.tx = [1, 2].map((i) => ({ id: `t${i}`, ngay: '2026-12-0' + i, so_tien: 20000, nhom: 'Ăn trưa', ghi_chu: '', tao_luc: `2026-12-0${i} 12:00:00` }));
  try {
    const list = cards.editableCards(cats);
    const learned = list.find((c) => c.so_tien === 20000);
    assert.equal(learned.ghi_chu, 'Ăn trưa');
    cards.saveCards(list.slice(1));
    assert.equal(cards.customCards().length, list.length - 1);
    state.settings.the_nhanh = 'Ăn trưa | 20000 | Ăn trưa | ';
    assert.deepEqual(cards.cardSuggestions(cards.customCards(), cats), []);
  } finally { state.tx = saved; delete state.settings.the_nhanh; }
});

test('thẻ nhanh: danh sách rỗng là hợp lệ, nhóm đã xoá thì ẩn, trùng thì báo', () => {
  mem.clear(); delete state.settings.the_nhanh;
  cards.saveCards([]);
  assert.deepEqual(cards.customCards(), []);
  state.settings.the_nhanh = 'A | 1000 | Nhóm không còn | \nB | 2000 | Ăn trưa | ';
  assert.deepEqual(cards.gridCards(['Ăn trưa']).map((c) => c.ghi_chu), ['B']);
  const list = cards.parseCards(state.settings.the_nhanh);
  assert.ok(cards.hasDuplicate(list, { ghi_chu: 'b', so_tien: 2000, nhom: 'Ăn trưa' }));
  assert.ok(!cards.hasDuplicate(list, { ghi_chu: 'b', so_tien: 2000, nhom: 'Ăn trưa' }, 1));
});
