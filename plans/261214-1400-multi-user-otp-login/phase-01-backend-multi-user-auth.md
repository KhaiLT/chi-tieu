# Phase 01 — Backend nhiều người dùng + đăng nhập OTP

**Ưu tiên:** cao · **Trạng thái:** ✅ xong 2026-12-14 · **Phụ thuộc:** không

> Sau review: quota Gmail chừa cho người đã có tài khoản + tối đa 10 mã/giờ cho email lạ; ghi dấu chờ trước khi gửi thư; đổi ADMIN_EMAIL hạ quyền + khoá quản trị viên cũ, không trỏ email đã có Sheet riêng sang Sheet chính; chống công thức mỗi lần ghi bảng người dùng.

## Bối cảnh
- `apps-script/Code.gs` (527 dòng) dùng `getActiveSpreadsheet()` ở mọi nơi, 1 `SECRET_TOKEN`.
- Kiểm thử chạy Code.gs trong Node qua `tools/fake-apps-script.mjs` (vm). Dev server dùng chung bộ giả này.

## Thiết kế
### Tách file (Apps Script cho phép nhiều file .gs, dùng chung global)
| File | Nội dung |
|---|---|
| `apps-script/Code.gs` | doGet/doPost, router action, respond_, lock, lỗi |
| `apps-script/data-tables.gs` | openTable_, upsert/remove, đọc/ghi CaiDat, NganSach (nhận `ss` làm tham số) |
| `apps-script/auth-otp-sessions.gs` | OTP, phiên, giới hạn tần suất |
| `apps-script/users-registry.gs` | bảng `_NguoiDung`, tạo Sheet cho người mới, admin |
| `apps-script/setup-summary.gs` | setup(), tạo bảng, TongHop |
| `apps-script/calendar-sync.gs` | Google Lịch (giữ nguyên logic) |
Loader giả và README đổi theo: đọc mọi `apps-script/*.gs`.

### API (mọi thứ POST `text/plain`, GET chỉ còn `ping`)
| action | Vào | Ra |
|---|---|---|
| `login_start` | email | `{ok}` luôn như nhau (không lộ email có tồn tại); `rate_limited`, `closed` (đủ MAX_USERS, email mới) |
| `login_verify` | email, code, device | `{session, user:{email,ten,role,onboarded,sheetUrl}}`; người mới → tạo Sheet |
| `logout` | session | xoá phiên |
| `all` | session | `{data:{tx,debts,payments,settings,budgets}, user}` |
| (ops) | session, ops | như cũ + op mới `{op:'profile', data:{ten, onboarded}}` |
| `calendar` | session, events | admin: như cũ; người khác: lỗi `calendar_unavailable` (phase 04) |

### OTP
- Mã 6 số `Math.random` không đủ ngẫu nhiên → lấy từ `Utilities.getUuid()` (crypto) đổi ra số.
- CacheService: `otp:<sha(email)>` = `{h: sha(code+email), n: số lần sai}`, TTL 10 phút; sai 5 lần → huỷ mã.
- Giới hạn: 1 mã / 60 giây / email; 5 mã / giờ / email; dừng gửi khi `MailApp.getRemainingDailyQuota() < 5`.
- Email chuẩn hoá: trim + lowercase, kiểm tra định dạng, ≤ 254 ký tự.
- Nội dung mail: mã + "hết hạn sau 10 phút" + "bỏ qua nếu không phải bạn"; tiêu đề có mã để iOS gợi ý tự điền.

### Phiên
- Token = 2 UUID ghép (≈244 bit). Chỉ lưu `sha256(token)` trong `_PhienDangNhap` (hash, email, tao_luc, het_han, thiet_bi).
- Hạn 90 ngày, tự gia hạn khi còn < 30 ngày (ghi tối đa 1 lần/ngày).
- Tra cứu: CacheService `ses:<hash>` → email (6 giờ); logout xoá cả cache. Phiên hết hạn → `session_expired`.
- Mỗi request: phiên → bản ghi người dùng (cache 5 phút theo email, xoá cache khi admin đổi trạng thái) → `locked` thì `account_locked`.
- Tối đa 10 phiên / người (vượt thì xoá phiên cũ nhất).

### Bảng người dùng & Sheet riêng
- `_NguoiDung`: email, ten, sheet_id, vai_tro (admin|user), trang_thai (active|locked), da_thiet_lap, tao_luc, lan_cuoi.
- `setup()` / lần gọi đầu: tạo 2 bảng quản trị; nếu có `ADMIN_EMAIL` mà chưa có dòng admin → thêm dòng admin với `sheet_id` = Sheet đang bound, `da_thiet_lap = true` (**giữ nguyên dữ liệu hiện tại**).
- Người mới (sau `login_verify` đúng): kiểm tra `MAX_USERS` (Script Property, mặc định 30) → `SpreadsheetApp.create('Chi tiêu – <email>')` → tạo bảng dữ liệu + CaiDat/NganSach **trống** (chỉ nhóm "Khác") + TongHop → `addViewer(email)` trong try/catch (email không phải Google vẫn đăng ký được).
- Mọi hàm dữ liệu nhận `ss` = `SpreadsheetApp.openById(sheet_id)` thay cho `getActiveSpreadsheet()`.
- Bỏ `SECRET_TOKEN` (D5). Giá trị mặc định cá nhân (Ăn với bạn gái, Mèo…) bỏ khỏi Code.gs.

## Các bước
1. Mở rộng `fake-apps-script.mjs`: nhiều spreadsheet (`create`, `openById`, `getId`, `getUrl`, `addViewer`), `MailApp` (ghi lại thư), `CacheService` (TTL), `Utilities.computeDigest/getUuid/base64Encode`, đọc mọi file .gs.
2. Tách Code.gs thành các file trên; dữ liệu nhận `ss`.
3. Viết `users-registry.gs`, `auth-otp-sessions.gs`; router mới trong `Code.gs`; `API_VERSION = 4`.
4. Viết lại `tests/apps-script.test.mjs` theo luồng đăng nhập; thêm `tests/apps-script-auth.test.mjs`.
5. `node --test` xanh.

## Danh sách việc
- [x] Fake env mở rộng
- [x] Tách file .gs (mỗi file < 200 dòng)
- [x] OTP + rate limit + phiên + logout
- [x] Bảng người dùng, admin từ Sheet hiện tại, tạo Sheet người mới, MAX_USERS, khoá
- [x] Op `profile`; `all` trả `user`
- [x] Test: OTP đúng/sai/hết hạn/5 lần sai, rate limit, không lộ email, 2 người không thấy dữ liệu nhau, khoá tài khoản, đủ MAX_USERS, admin giữ dữ liệu cũ, logout vô hiệu phiên

## Tiêu chí xong
Toàn bộ test cũ (đã chuyển sang phiên) + test mới xanh; người A không đọc/ghi được Sheet người B qua bất kỳ action nào.

## Rủi ro
| Rủi ro | Giảm thiểu |
|---|---|
| Tạo Sheet mới mất 10–20 giây, đang giữ khoá chung | Chỉ xảy ra 1 lần/người; client timeout riêng 60 giây cho `login_verify` |
| Spam đăng ký tốn quota mail / Drive | rate limit theo email + MAX_USERS + quota check |
| Cache Apps Script bị xoá bất chợt | Cache chỉ để tăng tốc; nguồn thật là Sheet |

## Bảo mật
Chỉ lưu hash của token & OTP; so sánh hằng thời gian; không trả lỗi khác nhau theo email tồn tại; người dùng không bao giờ gửi `sheet_id`.
