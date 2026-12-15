# Nhiều người dùng · Đăng nhập OTP · Thiết lập ban đầu theo kiểu sống

Ngày: 2026-12-14 · Trạng thái: **Xong, chờ deploy và thử iPhone thật** (kế hoạch đã duyệt 2026-12-14; backup: tag `backup-truoc-nhieu-nguoi-dung`, `.backup/truoc-nhieu-nguoi-dung-2026-12-14.tar.gz`)

## Quyết định đã chốt với người dùng
| # | Quyết định | Nguồn |
|---|---|---|
| D1 | Đăng nhập bằng email + mã OTP 6 số (không mật khẩu) | user trả lời "OK sử dụng OTP" |
| D2 | Ai có link cũng đăng ký được → bù bằng giới hạn số người (`MAX_USERS`, mặc định 30) + chống spam + khoá tài khoản | user: "tất cả" |
| D3 | Giữ Google Sheets: 1 backend Apps Script chung, mỗi người 1 Spreadsheet riêng trong Drive của chủ | user: "dùng Google Sheets" |
| D4 | Thiết lập ban đầu: chọn **kiểu sống** → chọn sẵn nhóm, rồi chỉnh | user: "chọn theo kiểu sống" |
| D5 | Bỏ chế độ URL + token; **giữ nguyên Sheet hiện tại** làm Sheet của tài khoản admin | user: "ok… giữ data sheet hiện tại" |
| D6 | Email admin không ghi cứng: Script Property `ADMIN_EMAIL` | Claude đề xuất (không lộ email trong repo) |

## Kiến trúc
```
PWA (GitHub Pages) ──POST text/plain──▶ Apps Script (Execute as: chủ)
  js/app-config.js: API_URL              ├─ _NguoiDung   (email, sheet_id, vai_tro, trang_thai, da_thiet_lap…)
  ct.session (token phiên)               ├─ _PhienDangNhap (hash SHA-256 của token, hạn 90 ngày)
  ct.u.<uid>.* (cache/queue theo người)  ├─ OTP + giới hạn tần suất: CacheService
                                         └─ openById(sheet_id) → GiaoDich/CongNo/… của đúng người
```
Sheet đang bound (hiện tại) = Sheet của admin + chứa 2 bảng quản trị `_NguoiDung`, `_PhienDangNhap`.

## Các giai đoạn
| Phase | Nội dung | Trạng thái |
|---|---|---|
| [01](phase-01-backend-multi-user-auth.md) | Backend: OTP, phiên, bảng người dùng, mỗi người 1 Sheet, tách Code.gs | ✅ Xong (91 test, đã review + sửa 4 điểm) |
| [02](phase-02-frontend-login-session-storage.md) | App: màn đăng nhập, đăng xuất, tách localStorage theo người, bỏ URL+token | ✅ Xong (98 test + e2e 15/15, đã review + sửa 6 điểm) |
| [03](phase-03-onboarding-lifestyle-presets.md) | Thiết lập ban đầu theo kiểu sống, bỏ dữ liệu cá nhân khỏi mặc định | ✅ Xong |
| [04](phase-04-calendar-per-user.md) | Nhắc hạn thẻ trên lịch cho từng người (admin giữ Google Lịch; người khác: thử ICS) | ✅ Xong (chờ thử iPhone) |
| [05](phase-05-admin-screen-docs-release.md) | Màn admin (khoá/mở người dùng), README, sw.js, hướng dẫn nâng cấp | Xong |

Thứ tự bắt buộc: 01 → 02 → 03; 04, 05 sau 02.

## Thứ tự triển khai khi nâng cấp thật (quan trọng)
1. Dán Code.gs mới (nhiều file .gs) → đặt `ADMIN_EMAIL` → chạy `setup()` → Deploy **New version** (URL giữ nguyên).
2. Ghi URL vào `js/app-config.js` → đẩy giao diện lên GitHub Pages.
3. Mở app → đăng nhập bằng email admin → dữ liệu + hàng đợi cũ trên máy được nhận về tài khoản admin.
Trong lúc chuyển, app cũ gửi bằng token sẽ bị từ chối nhưng thao tác **vẫn nằm trong hàng đợi**, không mất.

## Giới hạn đã chấp nhận
- ~20–30 người (Apps Script: ~30 lượt chạy đồng thời, khoá ghi chung, MailApp ~100 người nhận/ngày).
- Admin xem được dữ liệu mọi người (file nằm trong Drive admin) — ghi rõ ở màn đăng nhập/README.

## Câu hỏi mở
- Không có (các quyết định đã chốt ở trên). Điểm cần làm thử: link ICS với iOS Lịch (phase 04).
