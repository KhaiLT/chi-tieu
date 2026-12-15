# Phase 03 — Thiết lập ban đầu theo kiểu sống

**Ưu tiên:** cao · **Trạng thái:** ✅ xong · **Phụ thuộc:** phase 02

## Bối cảnh
- `js/screens/onboarding.js`: 3 bước (thu nhập, để dành, khoản cố định) dựa trên mặc định cá nhân.
- `js/defaults.js`: `DEFAULT_SETTINGS/BUDGETS/QUICK`, `CATEGORY_RULES` toàn tên nhóm riêng của admin.

## Thiết kế
### Bộ gợi ý `js/onboarding-presets.js`
- **Danh mục nhóm** (catalog): mỗi nhóm có tên, từ khoá (cho gõ nhanh), thẻ ghi nhanh gợi ý (tên, số tiền).
  Ví dụ: Ăn uống, Cà phê & nước, Đi chợ, Đi lại/xăng xe, Nhà ở/điện nước, Học tập, Con cái, Thú cưng, Thể thao, Mua sắm online, Giải trí, Sức khoẻ, Hiếu hỉ/quà, Dịch vụ & đăng ký, Trả góp, Khác.
- **Kiểu sống** → nhóm chọn sẵn + tỷ lệ chia ngân sách:
  | Kiểu | Nhóm chọn sẵn (rút gọn) |
  |---|---|
  | Sinh viên | Ăn uống, Cà phê, Đi lại, Tiền trọ, Học tập, Giải trí, Mua sắm, Khác |
  | Đi làm độc thân | Ăn uống, Cà phê, Đi chợ, Đi lại, Nhà ở, Mua sắm, Bạn bè, Thể thao, Dịch vụ, Hiếu hỉ, Khác |
  | Có gia đình | Đi chợ, Ăn ngoài, Nhà ở, Con cái, Đi lại, Sức khoẻ, Hiếu hỉ, Dịch vụ, Mua sắm, Khác |
- **Nguồn tiền gợi ý:** Tài khoản ngân hàng, Tiền mặt, Ví điện tử (MoMo/ZaloPay); thẻ tín dụng thêm sau ở Cài đặt.
- **Khoản cố định gợi ý:** Tiền nhà/trọ, Điện, Nước, Internet, Điện thoại, Netflix, Spotify, YouTube Premium, iCloud, Trả góp.
- Hàm thuần `budgetSplit(nhóm, tiềnTiêuĐược, kiểu)` chia theo tỷ lệ, làm tròn 10.000đ, tổng = tiền tiêu được.

### Các bước (mỗi bước có "Bỏ qua", sửa lại được trong Cài đặt)
1. **Tên gọi + kiểu sống** (3 thẻ lớn, chạm 1 lần).
2. **Thu nhập + để dành** (1 màn, giữ ô "gõ 21 = 21 triệu", dòng "mỗi ngày tiêu ~X").
3. **Nhóm chi tiêu**: chip đã chọn sẵn theo kiểu sống, chạm để bỏ/thêm, "+ Nhóm khác" tự đặt tên; ngân sách tự chia hiện ngay cạnh.
4. **Nguồn tiền**: chip + số dư hiện có (không bắt buộc).
5. **Khoản cố định**: chọn gợi ý → nhập số tiền.
6. **Xong**: tóm tắt, gửi `settings` + `budgets` + `profile{ten, onboarded:true}` qua hàng đợi (offline vẫn được).

### Bỏ dữ liệu cá nhân khỏi mặc định
- `DEFAULT_SETTINGS`: thu nhập 0, nguồn chung, không khoản cố định. `DEFAULT_BUDGETS` → chỉ "Khác".
- `DEFAULT_QUICK` sinh từ catalog theo nhóm người dùng đang có.
- `CATEGORY_RULES` = từ khoá trong catalog **+** bộ từ khoá cũ (để Sheet admin vẫn nhận đúng "Ăn với bạn gái", "Mèo"…); chỉ áp quy tắc có nhóm tồn tại trong danh sách của người đó.
- `needsOnboarding()` = `user.onboarded === false` (admin = true từ phase 01).

## Các file
- Tạo: `js/onboarding-presets.js`, `js/screens/onboarding-steps.js` (HTML từng bước, giữ mỗi file < 200 dòng)
- Sửa: `js/screens/onboarding.js`, `js/defaults.js`, `js/calc-habits.js`, `js/quick-parse.js`, `css/screens.css`, `js/demo-seed.js`, `design/` (màn mới trong bản thiết kế)
- Test: `tests/onboarding-presets.test.mjs` (chia ngân sách, chọn sẵn theo kiểu, quy tắc từ khoá theo nhóm hiện có), cập nhật test quick-parse

## Danh sách việc
- [x] Catalog + kiểu sống + budgetSplit (+ test)
- [x] 6 bước onboarding, 44px chạm, nút chính ở đáy, aria-live cho số tính
- [x] Mặc định chung, quick/rules theo nhóm người dùng
- [x] Bản thiết kế `?demo` có màn mới

## Tiêu chí xong
Người mới đi hết 6 bước < 1 phút; admin không bị đổi dữ liệu; gõ nhanh "cafe 35" vẫn đúng nhóm với cả bộ nhóm cũ lẫn mới.

## Ghi chú sau khi làm
- Từ khoá gom vào một danh sách `CATEGORY_RULES` (defaults.js), chỉ dò nhóm người dùng đang có; catalog chỉ giữ tên + thẻ gợi ý.
- Gõ không dấu khớp từ có dấu ("cho"→"chợ", "qua"→"quà"): bỏ từ khoá trần dễ trùng ("chợ", "chó", "trọ", "rau", "thịt") khỏi nhóm mới.
- Gửi kết quả so với ảnh chụp lúc mở màn (không so dữ liệu hiện tại) + tự đóng nếu máy khác đã thiết lập xong → bản nháp cũ không đè dữ liệu máy khác.
- Chạy lại trên Sheet đang dùng: nhóm cũ khoá, ngân sách cũ giữ trừ khi bật "Chia lại"; không đổi gì thì không gửi gì (có test).
- Lỗi kiểm tra hiện ngay trong màn (toast nằm dưới lớp phủ). Sửa luôn nút "Xem lại hướng dẫn" ở Cài đặt (tên thao tác lệch, trước đây không mở được).
- Chỉ bước 1 có "Để sau"; các bước còn lại vốn không bắt buộc nhập (nguồn/số dư/khoản cố định để trống được).
- Còn lại (thấp): nhóm mới của người mới đứng sau "Khác" trong danh sách (máy chủ thêm dòng cuối sau "Khác" có sẵn).
- Kiểm thử: npm test 113/113, e2e sync 16/16 (có luồng 6 bước), e2e ui 14/16 (2 lỗi thẻ tín dụng có sẵn từ main).
