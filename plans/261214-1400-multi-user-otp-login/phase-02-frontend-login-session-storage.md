# Phase 02 — App: đăng nhập, đăng xuất, tách dữ liệu theo người

**Ưu tiên:** cao · **Trạng thái:** ✅ xong 2026-12-14 · **Phụ thuộc:** phase 01

> Sau review: tab khác đổi tài khoản thì tải lại + không gửi bằng phiên người khác; đăng xuất khoá ghi localStorage trước khi xoá; flush() trả về lần gửi đang chạy; "Để sau" không làm đơ hướng dẫn; bản mẫu không gọi mạng; cảnh báo khi đăng nhập email khác lúc còn khoản chờ. Còn tồn tại từ trước: 2 luồng e2e thẻ tín dụng phụ thuộc ngày (lỗi cả trên main).

## Bối cảnh
- Mọi localStorage đi qua `readJSON/writeJSON` (`js/store.js:8`) → tách theo người ở một chỗ.
- `js/sync.js` đọc hàng đợi ngay khi import, gửi `token` (GET có token trên URL).
- Cài đặt → "Google Sheet" có ô URL + token (`js/screens/settings.js`, `settings-sections.js`).

## Thiết kế
- `js/app-config.js`: `API_URL` (URL Web App của chủ, ghi 1 lần khi deploy). Dev server trả bản trỏ `/exec`.
- `js/auth.js`: phiên `ct.session = {token, email, uid, role, ten, onboarded, sheetUrl}`; `startLogin(email)`, `verifyLogin(email, code)`, `logout()`, `currentUser()`.
- **Khoá theo người:** `store.setStorageScope(uid)` → mọi khoá `ct.*` (trừ `ct.session`) thành `ct.u.<uid>.*`. `uid` = 12 ký tự hash email.
- **Nhận dữ liệu cũ:** lần đầu đăng nhập bằng tài khoản **admin** mà vùng `ct.u.<uid>.*` còn trống → chuyển các khoá cũ (`ct.cache.v1`, `ct.queue`, `ct.ui.*`, `ct.cal`, khoá nhắc hạn) vào vùng đó, rồi xoá `ct.config`. Hàng đợi chưa gửi được gửi tiếp.
- `sync.js`: `initSync()` gọi sau khi có phiên (đọc queue lúc đó); mọi request POST kèm `session`; `session_expired`/`account_locked` → giữ dữ liệu, hiện màn đăng nhập (đăng nhập lại đúng người → gửi tiếp hàng đợi).
- **Màn đăng nhập** `js/screens/login.js` (toàn màn như onboarding, nút chính ở đáy):
  1. Email (`type=email`, `autocomplete=email`) → "Gửi mã".
  2. Mã 6 số (`inputmode=numeric`, `autocomplete=one-time-code`), gửi lại sau 60 giây, đổi email, báo lỗi ngay dưới ô.
  3. Dòng nhỏ: "Dữ liệu lưu trong Google Sheet do quản trị viên quản lý."
  - Lần đầu tạo tài khoản: hiện "Đang tạo sổ chi tiêu…" (≤ 60 giây).
- **Đăng xuất** (Cài đặt → Tài khoản): còn thao tác chưa gửi → hỏi xác nhận ("X khoản chưa lưu lên Sheet sẽ mất"). Xong: gọi `logout`, xoá vùng `ct.u.<uid>.*`, về màn đăng nhập.
- Cài đặt: thay mục "Google Sheet" bằng **Tài khoản**: email, "Mở Google Sheet của tôi" (sheetUrl), Tải lại dữ liệu, Đăng xuất.
- Không có mạng + chưa đăng nhập → màn đăng nhập báo "Cần mạng để đăng nhập". Đã đăng nhập → dùng offline như cũ.

## Các file
- Tạo: `js/app-config.js`, `js/auth.js`, `js/screens/login.js`, `css/login.css` (hoặc thêm vào `screens.css` nếu nhỏ)
- Sửa: `js/store.js`, `js/sync.js`, `js/main.js`, `js/core.js`, `js/screens/settings.js`, `js/screens/settings-sections.js`, `js/card-calendar.js`, `index.html`, `sw.js` (SHELL + VERSION), `tools/dev-server.mjs` (`/__otp?email=` đọc mã từ MailApp giả), `js/demo-seed.js`
- Xoá: `js/sync-api-compat.js` (chỉ phục vụ Code.gs cũ chạy với token) + `tests/sync-old-backend.test.mjs`
- Test: `tests/storage-scope.test.mjs`, sửa `sync-refresh-race.test.mjs`, e2e `sync-flow` đăng nhập bằng OTP giả

## Danh sách việc
- [x] app-config + dev server
- [x] auth.js + scope localStorage + nhận dữ liệu cũ cho admin
- [x] sync.js theo phiên, POST, xử lý hết phiên
- [x] Màn đăng nhập + đăng xuất + mục Tài khoản
- [x] Test đơn vị + e2e

## Tiêu chí xong
Hai người đăng nhập lần lượt trên cùng máy không thấy dữ liệu của nhau; admin đăng nhập lần đầu thấy đủ dữ liệu cũ và hàng đợi cũ được gửi; mất mạng vẫn ghi được.

## Rủi ro
- iOS PWA và Safari có localStorage riêng → người dùng cài lại "Thêm vào MH chính" phải đăng nhập lại (chấp nhận được).
- Thao tác đang chờ của người A khi phiên hết hạn: giữ trong vùng của A, không gửi bằng phiên người khác.
