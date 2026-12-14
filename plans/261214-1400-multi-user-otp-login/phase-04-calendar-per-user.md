# Phase 04 — Nhắc hạn thẻ trên lịch cho từng người

**Ưu tiên:** trung bình · **Trạng thái:** chờ · **Phụ thuộc:** phase 02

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
- [ ] Spike ICS trên iPhone thật (cần người dùng thử 1 lần)
- [ ] Làm cách thắng cuộc + test
- [ ] UI mục lịch theo vai trò

## Tiêu chí xong
Người dùng không phải admin nhận nhắc hạn thẻ trong lịch iPhone của chính họ; lịch admin không có sự kiện của người khác.
