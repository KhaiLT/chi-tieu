# Chia lương một chạm

**Status:** implemented, chờ commit · **Branch:** `feat/salary-split`

## Vấn đề
Lương về BIDV rồi mỗi kỳ chuyển 10–15tr sang TEC và một phần sang TP. Ghi từng lần chuyển và tự cộng lương vào BIDV
thì lâu và dễ quên, nên số dư các tài khoản sai.

## Quyết định (người dùng duyệt)
- Tiền lương vào là một dòng ChuyenTien có `tu` trống, ghi chú `Lương kỳ yyyy-mm`; các lần chia ghi chú
  `Chia lương kỳ yyyy-mm`. Không sửa Apps Script, không cần deploy lại backend.
- Không có màn cài mẫu: mẫu là cách chia của lần trước.
- Số lương nhập lúc chia ghi đè lương thực nhận của kỳ (`thu_nhap_ky`).
- Thẻ nhắc trên Tổng quan từ ngày lương khi kỳ hiện tại chưa ghi; "Để sau" ẩn đến hết kỳ (theo máy).
- Kỳ ghi: trong 3 ngày trước ngày lương form cho chọn kỳ tới (mặc định) hoặc kỳ hiện tại, thẻ nhắc chưa hiện;
  ngoài khoảng đó là kỳ hiện tại. Mở từ thẻ nhắc thì ghi đúng kỳ thẻ nhắc nêu.
- Ghi lại trong cùng kỳ thay lượt cũ và giữ mốc tạo của lượt cũ (số dư đối soát sau đó không bị cộng lương lần nữa);
  hoàn tác bỏ cả lượt và trả lại lượt cũ, lương kỳ cũ.
- Lượt lương = dòng lương vào + các lần chia từ đúng tài khoản nhận, cùng kỳ (lần chuyển tay trùng ghi chú không bị
  xoá). Xoá dòng lương xoá cả lượt, hoàn tác được; lương thực nhận của kỳ giữ nguyên.
- Số dư tài khoản nhận nhập trong kỳ: form cảnh báo có thể cộng hai lần, gợi ý dùng Chuyển tiền.
- Số chia gõ không đọc được thì chặn lưu.
- Chưa xử lý: hai máy cùng ngoại tuyến ghi lương một kỳ tạo hai dòng lương; phải xoá tay một dòng.

## Todo
- [x] calc-salary-split: kỳ ghi, mẫu lần trước, dòng ghi, phần còn lại, chữ ghi chú
- [x] salary-actions: recordSalary (thay lượt cũ, hoàn tác), thẻ nhắc, Để sau
- [x] UI: form chia lương trong sheet Tài khoản, nút ở chân sheet, thẻ nhắc Tổng quan; 390 & 320px
- [x] sw.js v18, SHELL + modulepreload
- [x] Test đơn vị, e2e luồng Chia lương
- [x] README

## Để sau
- Màn "Dòng tiền kỳ này".
- Quỹ tiết kiệm riêng trong TEC.
