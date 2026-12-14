// Dữ liệu mẫu cho Sheet chính của quản trị viên trên máy chủ thử nghiệm: giống một Sheet đã dùng từ bản một người dùng
// (nhóm, nguồn, khoản cố định riêng), để thử đúng đường nâng cấp. Người dùng mới vẫn nhận Sheet trống.
export const OWNER_SETTINGS = {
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

export const OWNER_BUDGETS = [
  ['Nhà, điện nước', 2900000], ['Ăn trưa', 1890000], ['Ăn tối, đi chợ', 1800000],
  ['Ăn với bạn gái', 1350000], ['Bạn bè', 600000], ['Cà phê, nước uống', 460000],
  ['Xăng xe', 520000], ['Cầu lông', 870000], ['Mèo', 430000],
  ['Mua online (Shopee/TikTok)', 1000000], ['Trả góp', 720000], ['Dịch vụ, đăng ký', 300000],
  ['Phát sinh (quà, đám cưới…)', 2000000],
].map(([nhom, ngan_sach_thang]) => ({ nhom, ngan_sach_thang }));

/** Ghi dữ liệu mẫu vào Sheet chính của một dự án Apps Script giả (sau setup()). */
export function seedOwnerSheet(app) {
  app.ctx.writeSettings_(app.ss, OWNER_SETTINGS);
  app.ctx.writeBudgets_(app.ss, OWNER_BUDGETS);
}
