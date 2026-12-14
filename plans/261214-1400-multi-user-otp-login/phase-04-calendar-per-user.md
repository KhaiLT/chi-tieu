# Phase 04 — Nhắc hạn thẻ trên lịch cho từng người

**Ưu tiên:** trung bình · **Trạng thái:** ✅ xong phần code · còn thử trên iPhone thật khi nâng cấp · **Phụ thuộc:** phase 02

## Vấn đề
Apps Script chạy dưới tài khoản admin → `CalendarApp` chỉ ghi được vào lịch của admin.

## Thiết kế
- **Admin:** giữ nguyên đồng bộ Google Lịch hiện tại.
- **Người khác — thử trước (spike):** link lịch đăng ký ICS riêng
  `GET ?action=ics&k=<khoá bí mật theo người>` → `text/calendar` sinh từ danh sách sự kiện máy gửi lên (lưu ở CaiDat người đó).
  iPhone: Cài đặt → Lịch → Thêm lịch đăng ký (hoặc mở `webcal://`). Cần kiểm tra iOS chấp nhận chuyển hướng 302 của `script.google.com` → `googleusercontent.com` và `ContentService` trả đúng MIME.
- **Nếu ICS không chạy:** Calendar API nâng cao — tạo lịch riêng cho người đó trong tài khoản admin và chia sẻ (ACL reader) cho email của họ.
- Trong lúc chưa xong: người không phải admin thấy mục lịch kèm ghi chú "Sắp có"; nhắc trên máy (thông báo PWA) vẫn dùng được.

## Danh sách việc
- [ ] Thử ICS trên iPhone thật (cần người dùng thử 1 lần sau khi deploy bản mới; hướng dẫn nâng cấp ở phase 05)
- [x] Làm cách thắng cuộc + test (ICS)
- [x] UI mục lịch theo vai trò

## Tiêu chí xong
Người dùng không phải admin nhận nhắc hạn thẻ trong lịch iPhone của chính họ; lịch admin không có sự kiện của người khác.

## Ghi chú sau khi làm
- Sự kiện lưu trong sheet ẩn `_LichThe` của Sheet riêng từng người (A1 khoá, A2 JSON), không ở CaiDat (ô CaiDat giới hạn 5.000 ký tự).
- Khoá giữ nguyên qua các lần bật/tắt (tắt chỉ làm rỗng lịch) để lịch đã đăng ký trên mọi máy vẫn dùng tiếp; tắt lúc mất mạng thì tự gửi lại.
- UID kèm phần băm email; bộ nhớ đệm 5 phút xoá sau khi ghi (flush); lỗi GET trả 'error' không chi tiết.
- Google Lịch bỏ qua VALARM của lịch URL → hướng dẫn đặt thông báo mặc định; iPhone cần tắt "Xoá cảnh báo".
- Chấp nhận: khoá tài khoản thì lịch rỗng sau tối đa 5 phút (bộ nhớ đệm).
- Kiểm thử: npm test 120/120, e2e sync 17/17 (có bước lịch đăng ký của người thường), e2e ui 14/16 (2 lỗi có sẵn từ main).
