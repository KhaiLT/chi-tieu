// Bộ gợi ý cho bước thiết lập ban đầu: danh mục nhóm chi, kiểu sống, nguồn tiền, khoản cố định (dữ liệu + hàm thuần).

/**
 * Danh mục nhóm, theo thứ tự hiện trên màn hình.
 * quick: thẻ ghi nhanh gợi ý [ghi chú, số tiền]. Từ khoá gõ nhanh nằm ở CATEGORY_RULES (defaults.js).
 */
export const CATALOG = [
  { nhom: 'Ăn uống', quick: [['Ăn sáng', 30000], ['Cơm trưa', 50000], ['Ăn tối', 60000]] },
  { nhom: 'Cà phê, nước uống', quick: [['Cà phê', 30000], ['Trà sữa', 45000]] },
  { nhom: 'Đi chợ, siêu thị', quick: [['Đi chợ', 150000]] },
  { nhom: 'Đi lại, xăng xe', quick: [['Đổ xăng', 80000], ['Grab', 40000]] },
  { nhom: 'Nhà, điện nước', quick: [] },
  { nhom: 'Học tập', quick: [['Photo tài liệu', 10000]] },
  { nhom: 'Con cái', quick: [['Bỉm sữa', 300000]] },
  { nhom: 'Thú cưng', quick: [['Đồ ăn thú cưng', 100000]] },
  { nhom: 'Thể thao', quick: [['Tập thể thao', 100000]] },
  { nhom: 'Mua sắm', quick: [['Shopee', 200000]] },
  { nhom: 'Giải trí', quick: [['Xem phim', 100000]] },
  { nhom: 'Bạn bè', quick: [['Đi chơi với bạn', 200000]] },
  { nhom: 'Sức khoẻ', quick: [['Thuốc', 80000]] },
  { nhom: 'Hiếu hỉ, quà', quick: [['Mừng cưới', 500000]] },
  { nhom: 'Dịch vụ, đăng ký', quick: [] },
  { nhom: 'Trả góp', quick: [] },
  { nhom: 'Khác', quick: [] },
];

/** Thẻ ghi nhanh gợi ý từ danh mục (lọc theo nhóm người dùng đang có ở chỗ dùng). */
export const CATALOG_QUICK = CATALOG.flatMap((c) => c.quick.map(([ghi_chu, so_tien]) => ({ ghi_chu, so_tien, nhom: c.nhom })));

/** Kiểu sống: nhóm chọn sẵn kèm trọng số chia ngân sách (nhóm thêm tay nhận trọng số mặc định). */
export const LIFESTYLES = [
  {
    id: 'student', ten: 'Sinh viên', mo_ta: 'Tiền trọ, ăn uống, học tập',
    weights: { 'Ăn uống': 35, 'Nhà, điện nước': 25, 'Cà phê, nước uống': 6, 'Đi lại, xăng xe': 8, 'Học tập': 10, 'Giải trí': 6, 'Mua sắm': 5, 'Khác': 5 },
  },
  {
    id: 'single', ten: 'Đi làm, sống một mình', mo_ta: 'Nhà, ăn uống, bạn bè, thể thao',
    weights: {
      'Ăn uống': 22, 'Cà phê, nước uống': 5, 'Đi chợ, siêu thị': 10, 'Đi lại, xăng xe': 7, 'Nhà, điện nước': 25, 'Mua sắm': 8,
      'Bạn bè': 7, 'Thể thao': 4, 'Dịch vụ, đăng ký': 3, 'Hiếu hỉ, quà': 5, 'Khác': 4,
    },
  },
  {
    id: 'family', ten: 'Có gia đình', mo_ta: 'Đi chợ, con cái, nhà cửa, sức khoẻ',
    weights: {
      'Đi chợ, siêu thị': 25, 'Ăn uống': 8, 'Nhà, điện nước': 22, 'Con cái': 15, 'Đi lại, xăng xe': 6, 'Sức khoẻ': 6,
      'Hiếu hỉ, quà': 6, 'Dịch vụ, đăng ký': 3, 'Mua sắm': 5, 'Khác': 4,
    },
  },
];

export const lifestyleOf = (id) => LIFESTYLES.find((l) => l.id === id) || null;

/** Nhóm chọn sẵn theo kiểu sống, giữ thứ tự danh mục; chưa chọn kiểu thì chỉ có "Khác". */
export function presetCategories(id) {
  const ls = lifestyleOf(id);
  return ls ? CATALOG.map((c) => c.nhom).filter((n) => n in ls.weights) : ['Khác'];
}

export const SUGGESTED_SOURCES = ['Tài khoản ngân hàng', 'Tiền mặt', 'Ví điện tử'];

/** Khoản cố định gợi ý: [tên, số tiền gợi ý, nhóm]. */
export const SUGGESTED_FIXED = [
  ['Tiền nhà / trọ', 3000000, 'Nhà, điện nước'],
  ['Tiền điện', 500000, 'Nhà, điện nước'],
  ['Tiền nước', 100000, 'Nhà, điện nước'],
  ['Internet', 220000, 'Nhà, điện nước'],
  ['Cước điện thoại', 100000, 'Dịch vụ, đăng ký'],
  ['Netflix', 110000, 'Dịch vụ, đăng ký'],
  ['Spotify', 60000, 'Dịch vụ, đăng ký'],
  ['YouTube Premium', 80000, 'Dịch vụ, đăng ký'],
  ['iCloud', 45000, 'Dịch vụ, đăng ký'],
  ['Trả góp', 1000000, 'Trả góp'],
].map(([ten, so_tien, nhom]) => ({ ten, so_tien, nhom }));

const STEP = 10000;
const DEFAULT_WEIGHT = 5;

/**
 * Chia số tiền tiêu được cho các nhóm theo trọng số của kiểu sống.
 * floors: số tối thiểu từng nhóm (vd. tổng khoản cố định trong nhóm) được giữ trước, phần còn lại mới chia.
 * Mỗi phần làm tròn bội 10.000đ (chia phần dư theo phần lẻ lớn nhất); số lẻ dưới 10.000đ dồn vào "Khác"
 * (hoặc nhóm cuối) để tổng luôn đúng bằng số tiêu được, trừ khi riêng các khoản tối thiểu đã vượt quá.
 * @returns {Array<{nhom:string, ngan_sach_thang:number}>}
 */
export function budgetSplit(names, spendable, lifestyleId, floors = {}) {
  if (!names.length) return [];
  const total = Math.max(0, Math.round(Number(spendable) || 0));
  const weights = lifestyleOf(lifestyleId)?.weights || {};
  const base = names.map((n) => Math.max(0, Math.round(Number(floors[n]) || 0)));
  const rest = total - base.reduce((a, b) => a + b, 0);
  if (rest <= 0) return names.map((nhom, i) => ({ nhom, ngan_sach_thang: base[i] }));

  const w = names.map((n) => weights[n] ?? DEFAULT_WEIGHT);
  const wSum = w.reduce((a, b) => a + b, 0);
  const units = Math.floor(rest / STEP);
  const exact = w.map((x) => (units * x) / wSum);
  const got = exact.map(Math.floor);
  let left = units - got.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k++, left--) got[order[k][1]]++;

  const out = names.map((nhom, i) => ({ nhom, ngan_sach_thang: base[i] + got[i] * STEP }));
  const sink = out.find((b) => b.nhom === 'Khác') || out[out.length - 1];
  sink.ngan_sach_thang += rest - units * STEP;
  return out;
}
