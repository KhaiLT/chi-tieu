// Dữ liệu mặc định (dùng khi chưa tải được từ Google Sheet).
import { CATALOG_QUICK } from './onboarding-presets.js';

export const DEFAULT_SETTINGS = {
  thu_nhap: 0,
  tiet_kiem: 0,
  danh_sach_nguon: 'Tài khoản ngân hàng, Tiền mặt, Ví điện tử',
  khoan_co_dinh: '',
};

export const DEFAULT_BUDGETS = [{ nhom: 'Khác', ngan_sach_thang: 0 }];

export const OTHER_CATEGORY = 'Khác';
export const FRIENDS_CATEGORY = 'Bạn bè';

// Thẻ ghi nhanh mặc định, chỉ hiện thẻ có nhóm người dùng đang có. Bộ đầu giữ cho các Sheet lập từ trước
// (nhóm "Ăn trưa", "Mèo"…), bộ sau theo danh mục nhóm của bước thiết lập ban đầu.
const LEGACY_QUICK = [
  ['Cơm trưa', 90000, 'Ăn trưa'],
  ['Ăn tối', 80000, 'Ăn tối, đi chợ'],
  ['Cà phê', 35000, 'Cà phê, nước uống'],
  ['Nước uống', 40000, 'Cà phê, nước uống'],
  ['Cầu lông', 100000, 'Cầu lông'],
  ['Đổ xăng', 80000, 'Xăng xe'],
  ['Cát mèo', 65000, 'Mèo'],
  ['Ăn với bạn gái', 450000, 'Ăn với bạn gái'],
].map(([ghi_chu, so_tien, nhom]) => ({ ghi_chu, so_tien, nhom }));
const quickKey = (q) => `${q.nhom}|${q.ghi_chu}`;
export const DEFAULT_QUICK = [...LEGACY_QUICK, ...CATALOG_QUICK]
  .filter((q, i, all) => all.findIndex((x) => quickKey(x) === quickKey(q)) === i);

export const QUICK_AMOUNTS = [30, 35, 40, 80, 90, 100, 200, 450];

// Từ khoá → nhóm. Thứ tự quan trọng: quy tắc cụ thể đứng trước. Gõ không dấu khớp cả từ có dấu ("cho" khớp "chợ",
// "qua" khớp "quà"), nên nhóm có cụm dễ trùng như vậy phải đứng sau nhóm có cụm rõ nghĩa hơn. Chỉ dò quy tắc của nhóm người dùng đang có,
// nên một từ chung ("cơm", "nước") rơi đúng vào nhóm của từng người. Danh sách gồm cả nhóm của Sheet lập từ trước
// ("Ăn trưa", "Mèo"…, giữ nguyên thứ tự cũ với nhau) lẫn nhóm trong danh mục của bước thiết lập ban đầu.
export const CATEGORY_RULES = [
  ['Trả góp', ['trả góp']],
  ['Ăn với bạn gái', ['bạn gái', 'người yêu']],
  ['Dịch vụ, đăng ký', ['điện thoại']], // trước "Nhà, điện nước": "tiền điện thoại" không phải tiền điện
  ['Nhà, điện nước', ['tiền nhà', 'điện nước', 'tiền điện', 'tiền nước', 'wifi', 'internet', 'tiền trọ', 'thuê nhà', 'phòng trọ', 'gas']],
  ['Con cái', ['sữa bột', 'sữa cho con', 'bỉm', 'tã', 'đồ chơi', 'học thêm', 'cho con']],
  ['Ăn tối, đi chợ', ['tối', 'đi chợ', 'chợ', 'siêu thị']],
  ['Đi chợ, siêu thị', ['đi chợ', 'ra chợ', 'siêu thị', 'winmart', 'bách hoá xanh', 'coopmart']],
  ['Ăn trưa', ['cơm', 'phở', 'bún', 'trưa']],
  ['Cà phê, nước uống', ['cafe', 'cà phê', 'coffee', 'cf', 'trà sữa', 'trà', 'nước', 'sinh tố']],
  ['Thú cưng', ['thú cưng', 'mèo', 'cát', 'pate', 'thú y']], // không có "chó": gõ không dấu "cho" sẽ khớp nhầm
  ['Ăn uống', ['ăn sáng', 'ăn trưa', 'ăn tối', 'cơm', 'phở', 'bún', 'bánh mì', 'hủ tiếu', 'miến', 'sáng', 'trưa', 'tối', 'ăn']],
  ['Xăng xe', ['xăng', 'grab', 'gửi xe']],
  ['Đi lại, xăng xe', ['xăng', 'grab', 'taxi', 'xanh sm', 'gửi xe', 'xe buýt', 'vé xe', 'sửa xe']],
  ['Cầu lông', ['cầu lông', 'cầu', 'sân', 'vợt']],
  ['Thể thao', ['gym', 'cầu lông', 'bóng đá', 'yoga', 'bơi', 'sân', 'vợt']],
  ['Mèo', ['mèo', 'cát', 'pate']],
  ['Mua online (Shopee/TikTok)', ['shopee', 'tiktok', 'lazada', 'tiki']],
  ['Mua sắm', ['shopee', 'tiktok', 'lazada', 'tiki', 'quần áo', 'giày']],
  ['Giải trí', ['phim', 'cgv', 'karaoke', 'game', 'du lịch', 'vé']],
  ['Dịch vụ, đăng ký', ['netflix', 'icloud', 'google', 'spotify', 'youtube', 'điện thoại', 'nạp tiền', '4g', 'cước']],
  ['Hiếu hỉ, quà', ['đám cưới', 'mừng', 'cưới', 'quà', 'sinh nhật', 'biếu', 'đám']],
  ['Phát sinh (quà, đám cưới…)', ['quà', 'cưới', 'đám cưới', 'sinh nhật', 'thuốc']],
  ['Sức khoẻ', ['thuốc', 'khám', 'bệnh viện', 'nha khoa', 'vitamin']],
  ['Học tập', ['học phí', 'khoá học', 'photo', 'sách', 'vở', 'học']],
  ['Bạn bè', ['bạn', 'nhậu', 'đi chơi']],
];

// Từ khoá → nguồn tiền. "shopeepay" đứng trước để không bị nhầm sang Shopee.
export const SOURCE_RULES = [
  ['Ví điện tử', ['momo', 'zalopay', 'zalo pay', 'shopeepay', 'vnpay', 'ví điện tử', 'ví']],
  ['Thẻ tín dụng', ['thẻ tín dụng', 'thẻ', 'tín dụng', 'visa', 'credit']],
  ['Tiền mặt', ['tiền mặt', 'cash']],
  ['Tài khoản chính', ['chuyển khoản', 'ck', 'tài khoản']],
  ['Tài khoản ngân hàng', ['chuyển khoản', 'ck', 'tài khoản', 'ngân hàng', 'bank']],
];
