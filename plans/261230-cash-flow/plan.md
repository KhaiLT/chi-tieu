# Màn Dòng tiền

**Status:** implemented, chờ commit · **Branch:** `feat/cash-flow`

## Vấn đề
Đã có chuyển tiền, chia lương, đối soát nhưng chưa có chỗ trả lời "tiền kỳ này đi đâu" theo từng tài khoản.

## Quyết định (người dùng duyệt)
- Sheet riêng, mở từ màn Tài khoản và từ Báo cáo; nút ‹ › xem kỳ trước, không xem kỳ tương lai.
- Luồng tiền gom theo cặp tài khoản (lương trước, rồi theo thứ tự tài khoản).
- Mỗi tài khoản: vào (lương, chuyển đến, tiền vay), ra (3 nhóm chi lớn nhất + nhóm khác, chi chưa rõ, trả thẻ,
  chuyển đi, cho vay / trả trước, trả nợ), chênh lệch. Lọc theo `ngay` (trả nợ theo `ngay_tra`).
- Có đầu kỳ / cuối kỳ ước tính cho tài khoản đã nhập số dư: cuối kỳ = số dư hiện tại (kỳ hiện tại) hoặc số dư hiện tại
  trừ ngược các khoản ghi sau kỳ; đầu kỳ = cuối kỳ − chênh lệch. Ghi rõ là ước tính.
- Thẻ tín dụng tách riêng: chi bằng thẻ và đã trả từ tài khoản nào.
- Chỉ đọc dữ liệu, không sửa Apps Script.

## Todo
- [x] calc-cash-flow (hàm thuần) + test
- [x] cash-flow-sheet, lối vào từ Tài khoản và Báo cáo, demo `cashflow`, CSS 390 & 320px
- [x] sw.js v19, SHELL + modulepreload
- [x] e2e luồng Dòng tiền
- [x] README

## Để sau
- Quỹ tiết kiệm riêng trong TEC.
