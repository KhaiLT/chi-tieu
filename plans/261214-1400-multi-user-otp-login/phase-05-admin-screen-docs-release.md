# Phase 05 — Màn quản trị, tài liệu, phát hành

**Ưu tiên:** trung bình · **Trạng thái:** xong · **Phụ thuộc:** phase 02

## Thiết kế
- Backend: `admin_users` (danh sách: email, tên, trạng thái, ngày tạo, lần cuối dùng, link Sheet), `admin_set` (khoá/mở; khoá → giữ phiên để người đó thấy "tài khoản đã bị khoá"; mở khoá → xoá phiên, phải đăng nhập lại). Chỉ vai trò admin gọi được.
- App: Cài đặt → **Người dùng** (chỉ admin thấy): danh sách, đếm `n / MAX_USERS`, nút khoá/mở có xác nhận.
- README: viết lại phần cài đặt (Script Properties `ADMIN_EMAIL`, `MAX_USERS`; nhiều file .gs; `js/app-config.js`; thứ tự nâng cấp; ghi chú quyền riêng tư; quota).
- `sw.js`: thêm file mới vào SHELL, tăng VERSION.
- `design/`: màn đăng nhập, onboarding mới, mục Tài khoản/Người dùng.

## Danh sách việc
- [x] API admin + test quyền (người thường gọi → `forbidden`)
- [x] Màn Người dùng
- [x] README + hướng dẫn nâng cấp từng bước cho Sheet hiện tại
- [x] Toàn bộ test + e2e xanh, review code

## Tiêu chí xong
Admin khoá được tài khoản lạ và người đó bị đăng xuất ngay ở lần gọi tiếp theo; người mới làm theo README nâng cấp mà không mất dữ liệu.
