# Chuyển tiền giữa tài khoản và đối soát số dư

**Status:** implemented, chờ commit · **Branch:** `feat/transfers-reconcile`

## Vấn đề
Người dùng có nhiều tài khoản: BIDV (nhận lương) → TEC (tiết kiệm, tiền nhà, trả thẻ) và TP (chi hằng ngày), rút tiền
mặt từ TP. App chỉ biết khoản chi trừ tài khoản nào; tiền đi giữa các tài khoản và khoản quên ghi đều không thấy, nên
số dư sai và tiền "tản mạn".

## Quyết định (người dùng chọn: làm chuyển tiền + đối soát trước; chia lương và màn dòng tiền để sau)
- Chuyển tiền lưu ở trang mới **ChuyenTien** (`id, tu, den, so_tien, ghi_chu, ngay, tao_luc`), tuỳ chọn như TatToan:
  tự tạo lần ghi đầu, Sheet cũ không cần `setup()`. Không phải khoản chi.
- `currentBalance`: − chuyển đi + chuyển đến, chỉ các lần có `tao_luc` sau lúc nhập số dư.
- Đối soát: nhập số dư thật → khớp / ít hơn (chi chưa ghi) / nhiều hơn (tiền vào chưa ghi) / chưa có số dư.
  - Ít hơn: tuỳ người dùng ghi thành khoản chi nhóm Khác, ghi chú `Chi chưa rõ (đối soát)` (không đổi số dư nhập tay,
    nên số app tính = số thật), hoặc chỉ sửa số dư.
  - Nhiều hơn / chưa có / khớp: đặt số dư mới, mốc = bây giờ.
- Sheet **Tài khoản** mở từ Tiền khả dụng (hoặc nút riêng khi chưa có số dư nào): số dư từng tài khoản, chuyển gần đây
  (xoá được), tổng chi chưa rõ kỳ này.

## Todo
- [x] Apps Script: bảng `xfer` / ChuyenTien, đọc trong `readAll_`
- [x] store / cache: `state.transfers`
- [x] calc: chuyển tiền trong `currentBalance`; `reconcile`, `withBalance`, `RECONCILE_NOTE`
- [x] account-actions: addTransfer, deleteTransfer, lastTransfer, setBalance, recordUnknownSpend
- [x] UI: accounts-sheet, accounts-forms, lối vào từ Tiền khả dụng / Tổng quan, CSS 390 & 320px
- [x] sw.js v16, SHELL + modulepreload
- [x] Test đơn vị, Apps Script, e2e luồng Tài khoản
- [x] README

## Để sau
- Chia lương một chạm theo mẫu (BIDV → TEC/TP).
- Màn "Dòng tiền kỳ này" (vào / ra từng tài khoản, sơ đồ luồng).
