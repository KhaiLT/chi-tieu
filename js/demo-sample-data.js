// Dữ liệu mẫu giống một Sheet đã dùng từ bản một người dùng (nhóm, nguồn, khoản cố định riêng).
// Dùng cho bản thiết kế (?demo) và máy chủ thử nghiệm, để xem và thử đúng đường nâng cấp.
export const DEMO_SETTINGS = {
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

export const DEMO_BUDGETS = [
  ['Nhà, điện nước', 2900000], ['Ăn trưa', 1890000], ['Ăn tối, đi chợ', 1800000],
  ['Ăn với bạn gái', 1350000], ['Bạn bè', 600000], ['Cà phê, nước uống', 460000],
  ['Xăng xe', 520000], ['Cầu lông', 870000], ['Mèo', 430000],
  ['Mua online (Shopee/TikTok)', 1000000], ['Trả góp', 720000], ['Dịch vụ, đăng ký', 300000],
  ['Phát sinh (quà, đám cưới…)', 2000000],
].map(([nhom, ngan_sach_thang]) => ({ nhom, ngan_sach_thang }));
