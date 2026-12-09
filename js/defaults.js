// Dữ liệu mặc định (dùng khi chưa tải được từ Google Sheet).

export const DEFAULT_SETTINGS = {
  thu_nhap: 21000000,
  tiet_kiem: 5000000,
  danh_sach_nguon: 'Tài khoản chính, Thẻ tín dụng, Tiền mặt, Ví điện tử',
  khoan_co_dinh: [
    'Tiền nhà, điện nước | 2900000 | Nhà, điện nước | Tài khoản chính',
    'Netflix | 65000 | Dịch vụ, đăng ký | Tài khoản chính',
    'iCloud gia đình (2/5) | 100000 | Dịch vụ, đăng ký | Tài khoản chính',
    'Google AI Plus | 132000 | Dịch vụ, đăng ký | Tài khoản chính',
    'Trả góp TikTok | 720000 | Trả góp | Tài khoản chính',
  ].join('\n'),
};

export const DEFAULT_BUDGETS = [
  ['Nhà, điện nước', 2900000],
  ['Ăn trưa', 1890000],
  ['Ăn tối, đi chợ', 1800000],
  ['Ăn với bạn gái', 1350000],
  ['Bạn bè', 600000],
  ['Cà phê, nước uống', 460000],
  ['Xăng xe', 520000],
  ['Cầu lông', 870000],
  ['Mèo', 430000],
  ['Mua online (Shopee/TikTok)', 1000000],
  ['Trả góp', 720000],
  ['Dịch vụ, đăng ký', 300000],
  ['Phát sinh (quà, đám cưới…)', 2000000],
  ['Khác', 0],
].map(([nhom, ngan_sach_thang]) => ({ nhom, ngan_sach_thang }));

export const OTHER_CATEGORY = 'Khác';
export const FRIENDS_CATEGORY = 'Bạn bè';

export const DEFAULT_QUICK = [
  ['Cơm trưa', 90000, 'Ăn trưa'],
  ['Ăn tối', 80000, 'Ăn tối, đi chợ'],
  ['Cà phê', 35000, 'Cà phê, nước uống'],
  ['Nước uống', 40000, 'Cà phê, nước uống'],
  ['Cầu lông', 100000, 'Cầu lông'],
  ['Đổ xăng', 80000, 'Xăng xe'],
  ['Cát mèo', 65000, 'Mèo'],
  ['Ăn với bạn gái', 450000, 'Ăn với bạn gái'],
].map(([ghi_chu, so_tien, nhom]) => ({ ghi_chu, so_tien, nhom }));

export const QUICK_AMOUNTS = [30, 35, 40, 80, 90, 100, 200, 450];

// Từ khoá → nhóm. Thứ tự quan trọng: quy tắc cụ thể đứng trước.
export const CATEGORY_RULES = [
  ['Trả góp', ['trả góp']],
  ['Ăn với bạn gái', ['bạn gái', 'người yêu']],
  ['Nhà, điện nước', ['tiền nhà', 'điện nước', 'tiền điện', 'tiền nước', 'wifi', 'internet']],
  ['Ăn tối, đi chợ', ['tối', 'đi chợ', 'chợ', 'siêu thị']],
  ['Ăn trưa', ['cơm', 'phở', 'bún', 'trưa']],
  ['Cà phê, nước uống', ['cafe', 'cà phê', 'coffee', 'cf', 'trà sữa', 'trà', 'nước']],
  ['Xăng xe', ['xăng', 'grab', 'gửi xe']],
  ['Cầu lông', ['cầu lông', 'cầu', 'sân', 'vợt']],
  ['Mèo', ['mèo', 'cát', 'pate']],
  ['Mua online (Shopee/TikTok)', ['shopee', 'tiktok', 'lazada', 'tiki']],
  ['Dịch vụ, đăng ký', ['netflix', 'icloud', 'google', 'spotify', 'youtube']],
  ['Phát sinh (quà, đám cưới…)', ['quà', 'cưới', 'đám cưới', 'sinh nhật', 'thuốc']],
  ['Bạn bè', ['bạn', 'nhậu']],
];

// Từ khoá → nguồn tiền. "shopeepay" đứng trước để không bị nhầm sang Shopee.
export const SOURCE_RULES = [
  ['Ví điện tử', ['momo', 'zalopay', 'zalo pay', 'shopeepay', 'vnpay', 'ví điện tử', 'ví']],
  ['Thẻ tín dụng', ['thẻ tín dụng', 'thẻ', 'tín dụng', 'visa', 'credit']],
  ['Tiền mặt', ['tiền mặt', 'cash']],
  ['Tài khoản chính', ['chuyển khoản', 'ck', 'tài khoản']],
];

/** Nguồn có phải thẻ tín dụng không (dùng cho ô "Quẹt thẻ tín dụng"). */
export const isCreditSource = (name) => /tín dụng|credit/i.test(String(name || ''));
