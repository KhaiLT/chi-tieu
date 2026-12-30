# Bộ lọc Lịch sử

**Status:** implemented, chờ commit · **Branch:** `feat/history-filters`

## Yêu cầu
Xem nhanh khoản chi theo nhóm, theo nguồn trả, theo ngày trong màn Lịch sử.

## Quyết định
- Ba chip dưới ô tìm: **Nhóm**, **Trả bằng**, **Ngày** (giữ chữ như form ghi khoản cho thống nhất). Chip chưa chọn chỉ
  hiện tên để cả ba vừa một hàng ở 390px.
- Lựa chọn lấy từ các khoản của tháng / kỳ đang xem, kèm số khoản; ngày mới nhất trước, còn lại nhiều khoản trước.
- Kết hợp với ô tìm; **Bỏ lọc** nằm ở dòng tổng để luôn thấy. Hết kết quả thì có thông báo riêng và nút Bỏ lọc.
- Đổi tháng / kỳ: bỏ lọc ngày, giữ nhóm và trả bằng.
- Xuất CSV giữ nguyên: cả tháng / kỳ.

## Todo
- [x] calc-history-filter (hàm thuần) + test
- [x] history-filters (chip), tích hợp history.js, CSS
- [x] sw.js v20, SHELL + modulepreload
- [x] e2e luồng lọc Lịch sử
- [x] README
