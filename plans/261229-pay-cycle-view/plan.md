# Xem chi tiêu theo kỳ lương

Ngày: 2026-12-29 · Trạng thái: **Đang làm**

## Quyết định của người dùng (2026-12-29)
- Có cả hai cách xem; **nút chuyển "Tháng | Kỳ lương" trên màn hình** (không phải cài đặt cố định).
- Tên kỳ theo **tháng bắt đầu**: kỳ 10/12 – 9/1 là "Kỳ 12".
- Thêm **lương thực nhận từng tháng/kỳ** (có tháng cao hơn, có tháng thấp hơn); không nhập thì dùng thu nhập mặc định.

## Thiết kế
- Cài đặt mới `ngay_luong` (1–31, mỗi người một giá trị, lưu trong CaiDat). Không đặt / = 1 → không hiện nút, mọi thứ như cũ.
- Kỳ `ym` với ngày lương P: từ ngày P tháng ym tới ngày P−1 tháng sau; tháng ngắn hơn P thì lấy ngày cuối tháng.
- Chế độ xem (tháng / kỳ lương) nhớ trên từng máy (`ct.ui.pay-cycle`).
- Theo chế độ đang xem: số còn được tiêu, mức hôm nay, ngân sách nhóm, theo nguồn, Lịch sử, CSV, Báo cáo.
- Khoản cố định ghi vào ngày nhận lương (thuộc cả tháng ym lẫn kỳ ym); kiểm tra "đã thêm" vẫn theo tháng ym để không nhân đôi với khoản cũ ghi ngày 1.
- Lương từng kỳ: cài đặt `thu_nhap_ky`, mỗi dòng "yyyy-mm | số tiền". Khoá yyyy-mm dùng chung cho tháng ym và kỳ ym (lương nhận ngày P tháng ym thuộc cả hai). Sửa ở sheet Kế hoạch (cho tháng/kỳ đang xem).
- Không đổi: bảng TongHop trên Sheet (theo tháng), kỳ sao kê thẻ tín dụng.
- Apps Script: thêm `ngay_luong` vào SETTING_KEYS / NUMBER_SETTINGS (dán lại data-tables.gs).

## Việc
- [ ] calc-pay-period.js + test
- [ ] calc-month / calc-daily-budget nhận ngày lương
- [ ] store: chế độ xem, kỳ hiện tại; main/parts: nút chuyển, tiêu đề kỳ
- [ ] Màn hình: overview, history, report, chữ "tháng/kỳ"
- [ ] Lương từng kỳ: tính toán + sửa ở sheet Kế hoạch
- [ ] Cài đặt Kế hoạch + thiết lập ban đầu: ngày nhận lương
- [ ] Apps Script, README, sw.js, e2e

## Review follow-up (2026-12-29)
- [x] Toggle tap area 44px; helper text linked to payday / period-income inputs
- [x] sw.js VERSION v12; view.atNow re-syncs when browsed period becomes current
- [x] Typing 0 in period income keeps "0" visible; plan label shows m/yyyy; demo report keeps last month
- [ ] Switch-over month: December fixed items dated 1/12 fall outside cycle 10/12–9/1 (needs user decision)
- [ ] Settings summary row shows default income, not actual (left as is: it describes the standing plan)

## Variable fixed items (2026-12-29)
User asked to split "Tiền nhà, điện nước": rent fixed (~2.74tr), utilities vary monthly (Dec: 597.000). Decisions: estimate + reminder to enter the real amount; split December's existing row too.
- [x] Fifth column `thay đổi` in khoan_co_dinh; estimate rows carry " (tạm tính)" in ghi_chu (no Sheet schema change)
- [x] Overview nudge "Nhập số thật" opens edit sheet; saving drops the mark
- [x] Unit tests + UI flow
- [x] Per-item due day (sixth column); rows recorded on the due day inside the viewed month / cycle; status checked by the calendar month of that date
- [ ] Not done: calendar reminder before the due day (would need Apps Script calendar changes)
