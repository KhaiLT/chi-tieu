// Dữ liệu mẫu cho Sheet chính của quản trị viên trên máy chủ thử nghiệm: giống một Sheet đã dùng từ bản một người dùng
// (nhóm, nguồn, khoản cố định riêng), để thử đúng đường nâng cấp. Người dùng mới vẫn nhận Sheet trống.
import { DEMO_SETTINGS, DEMO_BUDGETS } from '../js/demo-sample-data.js';

export const OWNER_SETTINGS = DEMO_SETTINGS;
export const OWNER_BUDGETS = DEMO_BUDGETS;

/** Ghi dữ liệu mẫu vào Sheet chính của một dự án Apps Script giả (sau setup()). */
export function seedOwnerSheet(app) {
  app.ctx.writeSettings_(app.ss, OWNER_SETTINGS);
  app.ctx.writeBudgets_(app.ss, OWNER_BUDGETS);
}
