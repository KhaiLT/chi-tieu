import { test } from 'node:test';
import assert from 'node:assert/strict';

// Bộ nhớ tạm thay localStorage (store/auth đọc ghi qua đây)
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear(),
};
const setSession = (s) => mem.set('ct.session', JSON.stringify({ token: 't', uid: 'u1', email: 'a@example.com', ...s }));
setSession({ onboarded: false, ten: '' });

const { state } = await import('../js/core.js');
const { sourcesDraft: sourcesDraft_ } = await import('../js/screens/settings-sources.js');
const { onboardingOps, finalBudgets, isFreshBook, snapshot } = await import('../js/onboarding-result.js');
/** Bản nháp như lúc mở màn: ảnh chụp lấy từ dữ liệu khi đó (trước khi người dùng sửa). */
const opened = (d) => ({ ...d, base: snapshot(d) });
const { presetCategories, SUGGESTED_FIXED } = await import('../js/onboarding-presets.js');
const { DEFAULT_SETTINGS, DEFAULT_BUDGETS } = await import('../js/defaults.js');
const { DEMO_SETTINGS, DEMO_BUDGETS } = await import('../js/demo-sample-data.js');
const { fixedItems } = await import('../js/store.js');

const opOf = (ops, name) => ops.find((o) => o.op === name)?.data;

test('người mới: gửi cài đặt, ngân sách chia đủ số tiêu được, hồ sơ đã thiết lập', () => {
  state.settings = { ...DEFAULT_SETTINGS };
  state.budgets = DEFAULT_BUDGETS.map((b) => ({ ...b }));
  setSession({ onboarded: false, ten: '' });
  assert.ok(isFreshBook());
  const rent = { ...SUGGESTED_FIXED[0], nguon: '', on: false };
  const d = opened({
    fresh: true, resplit: true, lifestyle: null, ten: '', thu_nhap: 0, tiet_kiem: 0,
    cats: presetCategories(null), src: sourcesDraft_(), fixed: [rent],
  });
  Object.assign(d, { lifestyle: 'single', ten: ' Lan ', thu_nhap: 15000000, tiet_kiem: 3000000 });
  d.cats = presetCategories('single').filter((n) => n !== 'Nhà, điện nước');
  d.src.sources = ['Tài khoản ngân hàng', 'Tiền mặt'];
  d.src.bal['Tiền mặt'] = 500000; d.src.balTouched.add('Tiền mặt');
  Object.assign(rent, { so_tien: 4000000, on: true });
  const ops = onboardingOps(d);
  const s = opOf(ops, 'settings');
  assert.equal(s.thu_nhap, 15000000);
  assert.equal(s.tiet_kiem, 3000000);
  assert.equal(s.danh_sach_nguon, 'Tài khoản ngân hàng, Tiền mặt');
  assert.match(s.so_du, /^Tiền mặt \| 500000 \| \d{4}-/);
  assert.equal(s.khoan_co_dinh, 'Tiền nhà / trọ | 4000000 | Nhà, điện nước | Tài khoản ngân hàng');
  const b = opOf(ops, 'budgets');
  assert.equal(b.reduce((a, x) => a + x.ngan_sach_thang, 0), 12000000);
  const rentBudget = b.find((x) => x.nhom === 'Nhà, điện nước');
  assert.ok(rentBudget && rentBudget.ngan_sach_thang >= 4000000, 'nhóm của khoản cố định được tự thêm, đủ tiền trả');
  assert.equal(b[b.length - 1].nhom, 'Khác');
  assert.deepEqual(opOf(ops, 'profile'), { ten: 'Lan', onboarded: true });
});

test('chủ Sheet cũ chạy lại mà không đổi gì: không gửi thao tác nào', () => {
  state.settings = { ...DEMO_SETTINGS };
  state.budgets = [...DEMO_BUDGETS, { nhom: 'Khác', ngan_sach_thang: 0 }].map((b) => ({ ...b }));
  setSession({ onboarded: true, ten: 'Chủ' });
  assert.ok(!isFreshBook());
  const d = opened({
    fresh: false, resplit: false, lifestyle: 'single', ten: 'Chủ',
    thu_nhap: state.settings.thu_nhap, tiet_kiem: state.settings.tiet_kiem,
    cats: state.budgets.map((b) => b.nhom), src: sourcesDraft_(),
    fixed: fixedItems().map((f) => ({ ...f, on: true })),
  });
  assert.deepEqual(onboardingOps(d), []);
  // Thẻ tín dụng kiểu cũ ("Thẻ tín dụng" trong danh sách nguồn) không bị bỏ khi chỉ thêm một tài khoản
  d.src.sources = [...d.src.sources, 'VCB'];
  const s = opOf(onboardingOps(d), 'settings');
  assert.ok(s.danh_sach_nguon.includes('VCB'));
  assert.ok(s.the_tin_dung, 'thẻ kiểu cũ được ghi sang danh sách thẻ trước khi đổi danh sách nguồn');
});

test('chạy lại không chia lại: giữ ngân sách cũ, nhóm mới 0đ, chỉ gửi nhóm mới', () => {
  state.settings = { ...DEMO_SETTINGS };
  state.budgets = DEMO_BUDGETS.map((b) => ({ ...b }));
  setSession({ onboarded: true, ten: '' });
  const d = opened({
    fresh: false, resplit: false, lifestyle: null, ten: '', thu_nhap: 21000000, tiet_kiem: 5000000,
    cats: [...state.budgets.map((b) => b.nhom), 'Học tập'], src: sourcesDraft_(),
    fixed: fixedItems().map((f) => ({ ...f, on: true })),
  });
  const budgets = finalBudgets(d);
  assert.equal(budgets.find((b) => b.nhom === 'Ăn trưa').ngan_sach_thang, 1890000);
  assert.deepEqual(opOf(onboardingOps(d), 'budgets'), [
    { nhom: 'Học tập', ngan_sach_thang: 0 }, { nhom: 'Khác', ngan_sach_thang: 0 },
  ]);
});

test('bản nháp mở trước khi tải lại: máy khác đã thiết lập xong thì phần không chạm vào không bị ghi đè', () => {
  state.settings = { ...DEFAULT_SETTINGS };
  state.budgets = DEFAULT_BUDGETS.map((b) => ({ ...b }));
  setSession({ onboarded: false, ten: '' });
  const d = opened({
    fresh: true, resplit: true, lifestyle: 'single', ten: '', thu_nhap: 0, tiet_kiem: 0,
    cats: presetCategories('single'), src: sourcesDraft_(), fixed: [],
  });
  // Lần tải lại đưa về dữ liệu máy kia vừa lập
  state.settings = { ...DEFAULT_SETTINGS, danh_sach_nguon: 'VCB, Tiền mặt', khoan_co_dinh: 'Nhà | 5000000 | Nhà, điện nước | VCB', thu_nhap: 30000000 };
  d.thu_nhap = 20000000;
  const s = opOf(onboardingOps(d), 'settings');
  assert.equal(s.thu_nhap, 20000000, 'chỉ gửi phần người dùng sửa');
  assert.ok(!('khoan_co_dinh' in s) && !('danh_sach_nguon' in s), 'khoản cố định và nguồn của máy kia còn nguyên');
});

test('dòng cố định thiếu nhóm/nguồn: chạy lại không sửa gì thì không ghi lại', () => {
  state.settings = { ...DEMO_SETTINGS, khoan_co_dinh: 'Netflix | 65000' };
  state.budgets = DEMO_BUDGETS.map((b) => ({ ...b }));
  setSession({ onboarded: true, ten: '' });
  const d = opened({
    fresh: false, resplit: false, lifestyle: null, ten: '', thu_nhap: state.settings.thu_nhap, tiet_kiem: state.settings.tiet_kiem,
    cats: [...state.budgets.map((b) => b.nhom), 'Khác'], src: sourcesDraft_(), fixed: fixedItems().map((f) => ({ ...f, on: true })),
  });
  assert.equal(opOf(onboardingOps(d), 'settings'), undefined);
});

test('máy khác đổi kế hoạch / tài khoản trong lúc sheet Cài đặt đang mở: chỉ gửi ô đã sửa, không trả phần kia về số cũ', async () => {
  const { planDraft, planPatch } = await import('../js/screens/settings-plan.js');
  const { sourcesPatch } = await import('../js/screens/settings-sources.js');
  state.settings = { ...state.settings, thu_nhap: 20000000, tiet_kiem: 2000000, danh_sach_nguon: 'TEC, BIDV', the_tin_dung: '', so_du: 'TEC | 1000000 | 2026-12-01 00:00:00' };
  const open = () => ({ thu_nhap: state.settings.thu_nhap, tiet_kiem: state.settings.tiet_kiem, ...planDraft() });
  const plan = open();
  const src = sourcesDraft_();
  Object.assign(state.settings, { thu_nhap: 25000000, ngay_luong: 10, danh_sach_nguon: 'TEC, BIDV, VCB', so_du: 'TEC | 1000000 | 2026-12-01 00:00:00\nVCB | 7000000 | 2026-12-02 00:00:00' });
  assert.deepEqual(planPatch({ ...plan, tiet_kiem: 3000000 }, plan), { tiet_kiem: 3000000 });
  assert.deepEqual(sourcesPatch(src), {}, 'không sửa gì thì không gửi gì');
  src.sources = ['TEC', 'Momo'];
  const patch = sourcesPatch(src);
  assert.equal(patch.danh_sach_nguon, 'TEC, VCB, Momo', 'bỏ BIDV, thêm Momo, giữ VCB vừa thêm ở máy khác');
  assert.equal(patch.so_du, undefined, 'số dư VCB nhập ở máy khác còn nguyên');
});
