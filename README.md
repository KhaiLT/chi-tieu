# Chi tiêu — ghi chi tiêu cá nhân siêu nhanh, lưu vào Google Sheets

Web app dùng trên iPhone (Safari → "Thêm vào Màn hình chính"), dữ liệu nằm trong Google Sheet.
Mục tiêu: ghi một khoản chi trong **1 chạm** hoặc **gõ 1 dòng** (`cafe 35 thẻ` → Enter).

- Nhiều người dùng chung một bản cài: đăng nhập bằng **email + mã 6 số** (không mật khẩu), mỗi người một Google Sheet riêng.
- Lần đầu đăng nhập: 6 bước thiết lập theo **kiểu sống** (sinh viên / đi làm / có gia đình) để có sẵn danh mục chi, ngân sách, nguồn tiền.
- 4 tab dưới đáy (Tổng quan · Nợ · Lịch sử · Cài đặt) và nút **+** ở giữa để ghi, dùng một tay được.
- **Lịch sử** có ô tìm và bộ lọc **Danh mục · Nguồn tiền · Ngày** (mỗi lựa chọn kèm số khoản, kết hợp với ô tìm, **Bỏ lọc** ở dòng tổng). Đổi tháng / kỳ thì bỏ lọc ngày, giữ lọc danh mục và nguồn tiền. Xuất CSV vẫn xuất cả tháng / kỳ.
- **Báo cáo**: mở lúc nào cũng được từ **Xem báo cáo** dưới phần ngân sách ở Tổng quan (kỳ chưa hết thì ghi rõ là tạm tính). Chạm một danh mục ở **Vượt ngân sách nhiều nhất** hoặc **Tiền đi đâu** để xem từng khoản chi kèm ngày.
- **Tổng quan** mở ra là thấy **hôm nay còn được tiêu** bao nhiêu (tiêu dư hay vượt thì ngày mai tự chia lại), rồi cả tháng còn bao nhiêu, **việc cần làm**, ngân sách và **Tiền của tôi**. Xem tháng khác thì số lớn là của cả tháng.
- Giao diện cập nhật ngay khi bấm lưu, đồng bộ lên Sheet ở nền. Mất mạng vẫn ghi được, có mạng lại tự gửi.
- Mọi lần lưu/xoá đều có nút **Hoàn tác** trong 10 giây.

---

## Cách hoạt động (đọc trước khi cài)

- **Một người cài, nhiều người dùng.** Bạn (quản trị viên) dán mã Apps Script vào **một** Google Sheet và đưa giao diện
  lên GitHub Pages. Ai có địa chỉ app đều đăng ký được bằng email, cho tới khi đủ số tài khoản tối đa (mặc định 30).
- **Sheet chính** (Sheet có gắn Apps Script) là Sheet chi tiêu của quản trị viên. Mỗi người dùng khác được tạo một
  Google Sheet riêng tên `Chi tiêu – <email>` trong **Drive của quản trị viên**, và được chia sẻ quyền xem.
- **Quyền riêng tư:** quản trị viên đọc được dữ liệu của mọi người (các Sheet nằm trong Drive của bạn). Chỉ mời người tin
  tưởng bạn; nói rõ điều này với họ.
- **Thư mã đăng nhập** gửi từ Gmail của quản trị viên. Gmail cá nhân gửi được khoảng 100 thư/ngày qua Apps Script;
  app chặn gửi dồn dập (1 mã/phút, 5 mã/giờ và 8 mã/6 giờ mỗi email, tổng 10 mã/giờ cho mọi email chưa đăng ký) và luôn chừa quota cho người đã có tài khoản.
- **Phiên đăng nhập** dùng 90 ngày và tự gia hạn khi bạn dùng app; tối đa 10 máy mỗi người.
- Quy mô phù hợp: khoảng 20–30 người (gia đình, bạn bè). Apps Script khoá ghi tuần tự nên nhiều người ghi cùng lúc sẽ chờ nhau vài giây.

---

## Cài mới từ đầu (khoảng 20 phút)

> Đang dùng bản một người dùng (đăng nhập bằng URL + token)? Đọc mục **Nâng cấp từ bản một người dùng** bên dưới.

### 1. Tạo Google Sheet và dán mã Apps Script

1. Vào <https://sheets.new> để tạo một Google Sheet mới, đặt tên ví dụ **Chi tiêu**.
2. Trên thanh menu chọn **Tiện ích mở rộng → Apps Script**.
3. Dự án có **9 file** `.gs` trong thư mục [`apps-script/`](apps-script/). Với mỗi file:
   - `Code.gs`: xoá hết nội dung có sẵn trong file `Code.gs` của dự án rồi dán toàn bộ nội dung vào.
   - Các file còn lại: bấm **+ → Tập lệnh**, đặt **đúng tên** (không cần gõ `.gs`), dán toàn bộ nội dung:
     `auth-otp-sessions`, `users-registry`, `data-tables`, `data-read`, `setup-summary`, `calendar-sync`, `calendar-ics`, `admin-users`.
4. Bấm **Lưu** (hình đĩa mềm).

### 2. Đặt email quản trị viên (Script Properties)

1. Bấm biểu tượng **bánh răng (Cài đặt dự án)** ở cột bên trái.
2. Kéo xuống **Thuộc tính tập lệnh (Script Properties)** → **Thêm thuộc tính**:
   - `ADMIN_EMAIL` = email bạn sẽ dùng để đăng nhập app (bắt buộc). Email này dùng Sheet chính.
   - `MAX_USERS` = số tài khoản tối đa (tuỳ chọn, mặc định `30`, tính cả quản trị viên).
3. Bấm **Lưu thuộc tính tập lệnh**.

### 3. Chạy `setup()` và cấp quyền

1. Ở thanh trên của Apps Script, chọn hàm **`setup`** → **Chạy**.
2. Google hỏi quyền → **Xem xét quyền** → chọn tài khoản → **đánh dấu tất cả các ô quyền**. Ứng dụng cần quyền **Google Sheets**, **Google Drive**
   (tạo Sheet cho người dùng mới) và **gửi email** (thư mã đăng nhập).
3. Nếu thấy "Google chưa xác minh ứng dụng này": **Nâng cao → Đi tới … (không an toàn)** → **Cho phép**.
   (Đây là mã do chính bạn dán vào, chạy dưới tài khoản của bạn.)
4. Quay lại Sheet: có các trang **GiaoDich, CongNo, TatToan, ChuyenTien, CaiDat, NganSach, TongHop**, và hai trang ẩn
   **_NguoiDung** (danh sách người dùng), **_PhienDangNhap** (phiên đăng nhập, chỉ lưu bản băm).

Chạy lại `setup()` bao nhiêu lần cũng được, không mất dữ liệu.

### 4. Deploy thành Web App

1. **Triển khai (Deploy) → Tùy chọn triển khai mới (New deployment)**.
2. Bánh răng cạnh "Chọn loại" → **Ứng dụng web (Web app)**.
3. **Thực thi bằng (Execute as):** *Tôi* · **Ai có quyền truy cập (Who has access):** *Bất kỳ ai (Anyone)*.
4. **Triển khai** → chép **URL ứng dụng web** (dạng `https://script.google.com/macros/s/…/exec`).

> "Bất kỳ ai" chỉ nghĩa là gọi tới được; mọi thao tác dữ liệu đều cần phiên đăng nhập hợp lệ.

### 5. Đưa giao diện lên GitHub Pages (miễn phí)

1. Mở file [`js/app-config.js`](js/app-config.js), dán URL ở bước 4:
   ```js
   export const API_URL = 'https://script.google.com/macros/s/…/exec';
   ```
   URL này không phải bí mật (không có nó cũng không đọc được dữ liệu của ai).
2. Tạo repo trên <https://github.com> (ví dụ `chi-tieu`, **Public** để dùng Pages miễn phí; repo không chứa dữ liệu).
3. **Add file → Upload files**, kéo thả: `index.html`, `manifest.json`, `sw.js`, `css/`, `js/`, `icons/`
   (`apps-script/`, `design/`, `tests/`, `tools/`, `plans/` không bắt buộc) → **Commit changes**.
4. **Settings → Pages**: Source = **Deploy from a branch**, Branch = **main**, **/ (root)** → **Save**.
5. Đợi 1–2 phút, trang Pages có địa chỉ dạng `https://<tên-bạn>.github.io/chi-tieu/`.

### 6. Cài lên iPhone và đăng nhập

1. Mở địa chỉ GitHub Pages bằng **Safari** → **Chia sẻ** → **Thêm vào Màn hình chính**.
2. Mở app → nhập `ADMIN_EMAIL` → **Gửi mã** → mở Gmail, nhập mã 6 số (iPhone thường tự gợi ý mã trên bàn phím).
3. Làm 6 bước thiết lập (hoặc **Để sau**). Nhãn trên cùng báo "Đã đồng bộ" là xong.
4. Gửi địa chỉ app cho người khác: họ đăng nhập bằng email của họ, app tự tạo Sheet riêng (lần đầu mất khoảng 10 giây).

### 7. Khi sửa mã Apps Script

Sửa file `.gs` xong phải tạo **phiên bản mới**, nếu không Web App vẫn chạy mã cũ:

1. **Triển khai → Quản lý các lần triển khai**.
2. Chọn bản đang dùng → **bút chì (Chỉnh sửa)** → **Phiên bản: Phiên bản mới** → **Triển khai**.

**Thứ tự khi bản cập nhật có file `.gs` mới:** thêm file mới trước (**+ → Tập lệnh**, đặt đúng tên, dán nội dung),
rồi mới dán đè các file cũ, sau cùng mới tạo phiên bản mới. Các file dùng chung hàm của nhau; dán file cũ trước khi
có file mới thì app báo lỗi kiểu `readAll_ is not defined`. Gặp lỗi đó: thêm file còn thiếu, **Lưu**, tạo phiên bản
mới. Dữ liệu không mất, khoản chờ gửi trên điện thoại tự gửi lại. Cột trái của Apps Script phải có đủ các file trong
thư mục `apps-script/`.

**Bản cập nhật có sửa `setup-summary.gs`** (bảng **TongHop**): sau khi tạo phiên bản mới, chạy lại `setup()` một lần
để dựng lại TongHop. Hàm này chỉ thêm phần còn thiếu và dựng lại TongHop, không đụng vào dữ liệu. Chưa chạy thì app vẫn
dùng bình thường, chỉ bảng TongHop trên Sheet còn theo công thức cũ.

URL giữ nguyên. (Đừng dùng "Tùy chọn triển khai mới" — cách đó tạo URL mới, phải sửa lại `js/app-config.js`.)

**Khi sửa giao diện** (file trong `css/`, `js/`, `index.html`): tải file mới lên GitHub và tăng `VERSION` ở đầu
`sw.js` và trong `js/app-version.js` (ví dụ `0.0.27` → `0.0.28`, hai nơi giống nhau). Thêm file `.js` mới thì thêm vào danh sách `SHELL` trong `sw.js` **và** một dòng
`<link rel="modulepreload">` trong `index.html` (`npm test` báo nếu hai nơi lệch nhau).
App trên điện thoại nhận bản mới từ lần mở thứ hai trở đi.

---

## Nâng cấp từ bản một người dùng (giữ nguyên dữ liệu)

Bản cũ kết nối bằng URL + token. Bản mới dùng đăng nhập email; Sheet đang dùng trở thành **Sheet chính của quản trị
viên**, mọi giao dịch, thẻ, cài đặt giữ nguyên. Làm theo đúng thứ tự:

**0. Sao lưu và đồng bộ hết**
1. Trên điện thoại, mở app bản cũ, chờ nhãn báo **Đã đồng bộ** (không còn khoản chờ gửi).
2. Google Sheet → **Tệp → Tạo bản sao** (bản dự phòng; không cần đụng tới nếu mọi thứ ổn).
3. Trong Apps Script, chép nội dung `Code.gs` cũ ra một file trên máy (để quay lại nếu cần).

**1. Thay mã Apps Script** — làm như bước 1 phần *Cài mới*: thay `Code.gs`, thêm 8 file còn lại.
Các khoá `SECRET_TOKEN`, `CALENDAR_ID` cũ trong Script Properties cứ để nguyên (`CALENDAR_ID` vẫn được dùng;
`SECRET_TOKEN` không còn dùng, xoá sau khi nâng cấp xong).

**2. Thêm `ADMIN_EMAIL`** (bước 2 phần *Cài mới*) = email bạn sẽ đăng nhập. Email này được gắn với Sheet đang dùng.

**3. Chạy `setup()`** và đồng ý các quyền mới (Drive, gửi email). Hàm chỉ thêm hai trang ẩn và dòng quản trị viên,
không sửa dữ liệu. Kiểm tra: trang ẩn `_NguoiDung` có một dòng với email của bạn, vai trò `admin`.

**4. Tạo phiên bản mới** của Web App (bước 7). URL giữ nguyên.

**5. Cập nhật giao diện:** dán URL Web App vào `js/app-config.js`, tải **toàn bộ** `index.html`, `sw.js`, `css/`, `js/`
lên GitHub (ghi đè bản cũ; có nhiều file mới).

**6. Trên điện thoại:** mở app hai lần (lần hai mới chạy bản mới) → màn **Đăng nhập** → nhập `ADMIN_EMAIL` → mã trong Gmail.
Dữ liệu cũ trên máy được giữ và gắn với tài khoản của bạn; không bị hỏi thiết lập lại. Làm tương tự trên từng máy.

**7. Kiểm tra với người thứ hai:** đăng nhập bằng một email khác (máy khác, hoặc đăng xuất rồi đăng nhập lại) →
có Sheet mới `Chi tiêu – <email>` trong Drive, không thấy dữ liệu của bạn. Thử luôn **Nhắc hạn thẻ → Tạo lịch nhắc hạn thẻ →
Thêm vào Lịch iPhone** trên iPhone thật để chắc lịch đăng ký chạy.

**Quay lại bản cũ nếu có lỗi:** trong Apps Script xoá 8 file mới, dán lại `Code.gs` cũ, tạo phiên bản mới; tải lại giao
diện cũ lên GitHub (thẻ git `backup-truoc-nhieu-nguoi-dung`). Dữ liệu ghi bằng bản mới vẫn đọc được ở bản cũ
(cùng các trang, cùng cột); hai trang ẩn thừa không ảnh hưởng.

---

## Quản lý người dùng (quản trị viên)

**Cài đặt → Tài khoản → Người dùng** (chỉ quản trị viên thấy):
- Danh sách tài khoản, số đã dùng / tối đa, ngày tạo, lần đăng nhập cuối, đã thiết lập chưa, nút mở Sheet của từng người.
- **Khoá:** bấm Khoá → xác nhận. Lần gọi máy chủ tiếp theo, người đó (trên mọi máy) thấy "Tài khoản đã bị khoá" và không
  đăng nhập lại được; lịch đăng ký của họ thành rỗng (chậm nhất vài phút). Dữ liệu vẫn giữ.
- **Mở khoá:** người đó phải đăng nhập lại bằng mã mới (phiên cũ bị huỷ).
- Muốn nhận thêm người: tăng `MAX_USERS`. Không xoá dòng trong trang `_NguoiDung` bằng tay — hãy khoá.
- Đổi `ADMIN_EMAIL`: email cũ mất quyền quản trị ngay; chạy lại `setup()` để chuyển Sheet chính sang email mới (email cũ bị khoá).
  Email mới phải là email **chưa có Sheet riêng**.

---

## Cách dùng nhanh

### Ghi một khoản
Bấm **+** ở giữa thanh dưới. Sheet ghi có 4 tab: **Chi tiêu · Chia bill · Cho vay · Tôi nợ**.

- **1 chạm:** chạm một thẻ trong lưới là lưu ngay (có Hoàn tác).
- **Gõ 1 dòng:** gõ câu rồi Enter, dòng xem trước cho biết app hiểu thế nào.
- **Nhập chi tiết:** ô số tiền lớn, chọn danh mục, nguồn, ngày, ghi chú.

| Bạn gõ | App hiểu (với danh mục chọn sẵn kiểu "Đi làm, sống một mình") |
|---|---|
| `cơm 90` | 90.000đ · Ăn uống |
| `cafe 35 thẻ` | 35.000đ · Cà phê, nước uống · thẻ tín dụng nên dùng hôm nay (khi đã thêm thẻ) |
| `đi chợ 150 tiền mặt` | 150.000đ · Đi chợ, siêu thị · Tiền mặt |
| `shopee 320k momo` | 320.000đ · Mua sắm · Ví điện tử |
| `quà cưới 1.5tr` | 1.500.000đ · Hiếu hỉ, quà |

App chỉ dò những danh mục bạn đang có, nên cùng một câu có thể vào danh mục khác nhau với từng người
(Sheet lập từ bản một người dùng vẫn nhận `cơm 90` là "Ăn trưa", `cát mèo` là "Mèo").

- Bấm **+** là bàn phím số mở sẵn: gõ `35` rồi **Ghi**. Muốn gõ cả tên khoản thì bấm **ABC**, bấm **123** để về bàn phím số; app nhớ lựa chọn trên máy này.
- **Số tiền** (câu gõ nhanh và ô số tiền đọc giống nhau):
  - Số dưới 1000 tính theo nghìn: `35` = 35.000đ.
  - Từ 1000 trở lên là đúng số đồng: `200000` = 200.000đ, `1.500.000` = 1.500.000đ.
  - Có đơn vị: `450k`, `1.5tr`, `2tr5`, `35000đ`.
  - Dải gợi ý dưới ô đưa các cách hiểu khác (35K · 350K · 3,5tr) và số tiền bạn hay dùng.
- Gõ không dấu vẫn được: `ca phe 30`, `xang 50`.
- Không nhận ra danh mục (hoặc bạn không có danh mục đó) → vào **Khác**. Không ghi nguồn → dùng nguồn bạn trả gần nhất cho danh mục đó.
- Phần chữ còn lại thành ghi chú.

### Thẻ ghi nhanh
- **Chưa sửa lần nào:** lưới tự học. Khoản nào bạn ghi giống nhau (cùng danh mục, số tiền, ghi chú) từ 2 lần trong 60 ngày sẽ tự lên lưới.
- **Muốn tự quản:** bấm **+ → Sửa thẻ** (hoặc **Cài đặt → Thẻ ghi nhanh**).
  - Thêm, sửa hoặc xoá thẻ; xoá nhầm có Hoàn tác. Tối đa 8 thẻ.
  - Từ lần sửa đầu, lưới dùng đúng danh sách của bạn.
  - Danh sách lưu lên Sheet (khoá `the_nhanh`), nên mọi máy dùng chung một bộ thẻ.

### Mức tiêu hôm nay
- **Cách tính:** (được tiêu cả tháng − khoản cố định − đã chi trước hôm nay − cho mượn chưa thu) ÷ số ngày còn lại, tính cả hôm nay.
- Mức này chốt từ đầu ngày, nên không tụt theo từng khoản bạn ghi trong ngày.
- Tiêu ít hơn thì phần dư được chia vào các ngày sau; tiêu quá thì các ngày sau bớt lại. Dòng **Mai** cho biết mức của ngày mai.
- Khoản cố định trừ thẳng vào cả tháng; khoản cố định chưa thêm cũng được giữ chỗ trước.
- Xem theo kỳ lương thì "tháng" ở trên là kỳ lương, và số ngày còn lại tính tới hết kỳ.

### Kỳ lương và lương từng tháng
- **Đặt ngày nhận lương:** **Cài đặt → Kế hoạch tháng → Ngày nhận lương** (ví dụ `10`). Để `1` là tính theo tháng như bình thường.
- Đặt ngày khác 1 thì **Tổng quan** và **Lịch sử** có thêm nút **Tháng | Kỳ lương** ngay dưới tiêu đề, kèm khoảng ngày đang tính.
  - **Kỳ lương** chạy từ ngày nhận lương tới hôm trước kỳ lương sau: lương ngày 10 thì **Kỳ 12** là 10/12 – 9/1
    (gọi theo tháng bắt đầu). Tháng ngắn hơn ngày lương (lương ngày 31, tháng 2) thì lấy ngày cuối tháng.
  - Theo kỳ lương: số còn được tiêu, mức hôm nay, ngân sách danh mục, theo nguồn, Lịch sử, CSV, Báo cáo đều tính trong kỳ.
  - Mỗi máy nhớ cách xem riêng. Bảng **TongHop** trên Sheet và kỳ sao kê thẻ tín dụng không đổi.
- **Lương thực nhận từng tháng:** tháng nào lương cao hơn hay thấp hơn (thưởng, tăng ca, nghỉ không lương…), mở
  **Kế hoạch tháng** khi đang xem tháng / kỳ đó và nhập **Lương thực nhận**. Để trống là dùng thu nhập mỗi tháng.
  Lương nhận ngày 10/12 thuộc cả *Tháng 12* lẫn *Kỳ 12*, nên nhập một lần là đúng cho cả hai cách xem.
- Khoản cố định được thêm vào ngày trả của nó, chưa đặt thì ngày nhận lương (trước đây là ngày 1).

### Khoản cố định thay đổi mỗi tháng

- Thêm khoản mới: gõ tên tới đâu app đoán danh mục tới đó ("Điện nước", "Tiền nhà" → "Nhà, điện nước"; "Netflix" → "Dịch vụ, đăng ký"), cùng bộ từ khoá với ô gõ nhanh. Tự chọn danh mục khác thì app thôi đoán.
- Khoản như điện nước: trong Cài đặt → Khoản cố định, bật **Thay đổi mỗi tháng**. Số tiền nhập ở đó là số tạm tính.
- Bấm **Thêm** thì khoản này được ghi theo số tạm tính, ghi chú có đuôi `(tạm tính)`, nên tiền vẫn được giữ chỗ.
- Tổng quan nhắc "Điện nước tháng 12 đang tạm tính 597K". Bấm **Nhập số thật**, sửa số theo hoá đơn rồi Lưu: đuôi `(tạm tính)` tự bỏ và hết nhắc.
- **Ngày trả hằng tháng** (ví dụ 27): bấm Thêm thì khoản được ghi vào ngày đó trong tháng / kỳ đang xem, kể cả khi ngày đó chưa tới. Để trống là ngày nhận lương. Ngày trả trước ngày lương (ví dụ ngày 5, lương ngày 10) thì khi xem theo kỳ, khoản thuộc tháng sau vì được trả bằng lương kỳ này.

### Thẻ tín dụng
Mỗi khoản quẹt thẻ được nhìn theo hai cách:
- **Ngân sách tháng:** trừ ngay vào số còn được tiêu của tháng quẹt, không chờ tới lúc trả thẻ.
- **Dòng tiền:** gom theo kỳ sao kê của từng thẻ, để biết ngày nào cần chuẩn bị bao nhiêu tiền.

Thêm thẻ ở **Cài đặt → Nguồn tiền → Thẻ tín dụng** (hoặc chạm **Thẻ tín dụng** trong **Tiền của tôi** ở Tổng quan). Mỗi thẻ cần:
- **Ngày tất toán** và **số ngày miễn lãi** (45, 55 hoặc tự nhập).
- **Ngày chốt sao kê:** app tự gợi ý = ngày tất toán − (miễn lãi − 30). Ví dụ mùng 5 + 55 ngày → chốt ngày 10. Ngân hàng lệch thì sửa tay.
- **Tuỳ chọn:** hạn mức (hiện % đã dùng), màu, chữ viết tắt.

Khi dùng:
- Mỗi thẻ hiện riêng hai số:
  - **Chờ tất toán:** khoản đã chốt sao kê, kèm hạn trả.
  - **Đang tích lũy:** khoản quẹt sau ngày chốt, sẽ trả ở kỳ sau.
- Khi ghi một khoản bằng thẻ, sheet Ghi hiện hàng chip các thẻ kèm **số ngày miễn lãi** nếu quẹt hôm đó. Thẻ sắp chốt sao kê (còn ≤ 2 ngày) có cảnh báo cam.
- Gõ nhanh:
  - Gõ "thẻ" mà không nói thẻ nào: app chọn thẻ được miễn lãi lâu nhất.
  - Gõ chữ viết tắt (`cafe 35 vib`): app chọn đúng thẻ đó.
- **Đã tất toán kỳ này:** chọn tài khoản trả. Số dư tài khoản đó bị trừ, phần đã chốt về 0đ.
  Lần trả này không tính thêm vào chi tiêu tháng, vì khoản quẹt đã được tính lúc quẹt.
- **Tiền khả dụng** = số dư tài khoản − dư nợ mọi thẻ − tiền để dành.
  - Nhập số dư ở **Cài đặt → Tài khoản & số dư**.
  - Khoản chi ghi sau lúc nhập tự trừ. Khi có tiền vào (lương…), nhập lại số dư hoặc **Đối soát** (xem dưới).
- **Dữ liệu cũ:** nguồn "Thẻ tín dụng" tự thành một thẻ, và Tổng quan nhắc bạn đặt ngày tất toán cho thẻ đó.
  Đổi tên thẻ thì các khoản đã ghi bằng tên cũ vẫn thuộc thẻ.

**Nhắc hạn thẻ** (**Cài đặt → Nhắc hạn thẻ**, cần iOS 16.4+ và app đã thêm ra Màn hình chính):
- **Ba mốc nhắc:**
  - 2 ngày trước ngày chốt (9:00).
  - 3 ngày trước hạn tất toán (9:00).
  - Đúng ngày tất toán (8:30). Chạm vào thông báo này sẽ mở sẵn phần xác nhận đã trả.
- **Giới hạn:** iPhone không cho web chạy nền. Nhắc chỉ hiện khi bạn mở app vào hoặc sau giờ hẹn, nếu app đang mở thì hiện đúng giờ. Mỗi mốc chỉ nhắc một lần.
- **Luôn có trong app:** khi còn ≤ 5 ngày tới hạn, thẻ hiện ở đầu **việc cần làm** trên Tổng quan kèm số phải trả và số ngày còn lại.
- **Gửi thử:** dùng nút **Gửi thử** để xem thông báo hiện ra thế nào.

**Nhắc trên lịch điện thoại** (đúng giờ kể cả khi không mở app): **Cài đặt → Nhắc hạn thẻ**, phần cuối.
- **Có gì trong lịch:** lịch riêng **Hạn thẻ tín dụng**, mỗi thẻ có:
  - ngày chốt sao kê lúc 9:00, nhắc trước 2 ngày;
  - hạn tất toán của kỳ đã chốt, lúc 8:30, kèm số tiền; nhắc 9:00 ba ngày trước và 8:30 đúng ngày;
  - hạn của kỳ đang tích lũy với số **tạm tính** (tự sửa thành số chính xác khi kỳ chốt và bạn mở app).
- **Quản trị viên — Google Lịch:** Apps Script ghi thẳng vào Google Lịch của tài khoản sở hữu Sheet.
  1. Trong Apps Script chọn hàm **`setupCalendar`** → **Chạy** → đồng ý quyền **Google Lịch** (tạo lịch riêng).
  2. Tạo phiên bản mới (mục *Khi sửa mã Apps Script*).
  3. Trong app: **Thêm vào Google Lịch**. Trên iPhone: dùng app Google Lịch, hoặc thêm tài khoản Google ở
     **Cài đặt → Lịch → Tài khoản** rồi bật lịch "Hạn thẻ tín dụng".
- **Người dùng khác — lịch đăng ký:** Apps Script không ghi được vào lịch của người khác, nên app tạo một
  link lịch riêng (có khoá bí mật) để họ đăng ký. Không cần cấp thêm quyền nào.
  1. Bấm **Tạo lịch nhắc hạn thẻ** → **Thêm vào Lịch iPhone** → iPhone hỏi đăng ký lịch → **Đăng ký**.
  2. Để iPhone nhắc: **Cài đặt → Lịch → Tài khoản → Lịch đã đăng ký → Hạn thẻ tín dụng**, tắt **Xoá cảnh báo**.
  3. Google Lịch (Android, máy tính): **Sao chép link** → Google Lịch → **Thêm lịch → Từ URL** → dán.
     Google Lịch bỏ qua nhắc trong link: vào cài đặt lịch đó đặt **thông báo mặc định**.
  - Lịch đăng ký tự tải lại định kỳ (iPhone khoảng mỗi giờ, Google Lịch có thể chậm tới 1 ngày), nên số mới hiện chậm hơn.
  - Link giữ nguyên qua các lần bật/tắt, kể cả bật từ máy khác. Đừng chia sẻ link: ai có link đều xem được hạn thẻ của bạn.
  - Lỡ để lộ link: bấm **Tạo link mới**. Link cũ thành rỗng (máy đã tải trước đó có thể còn bản cũ), rồi thêm lại lịch trên các máy của bạn.
    Máy khác đang mở app vẫn hiện link cũ cho tới khi bấm **Đồng bộ lại**.
- **Tự cập nhật:** mỗi lần ghi chi bằng thẻ, tất toán, sửa thẻ, app gửi lại danh sách hạn (chỉ khi có đổi).
  Đã tất toán thì sự kiện hạn đó tự biến mất. Sự kiện đã qua được giữ lại làm lịch sử (Google Lịch).
- **Tắt:** bấm **Gỡ khỏi lịch** để xoá các hạn sắp tới (lịch đăng ký thành rỗng). Muốn bỏ hẳn, xoá lịch
  "Hạn thẻ tín dụng" trong app lịch.

### Chia bill / cho vay / nhắc nợ
- **Chia bill**: nhập tổng hoá đơn, chọn người ăn cùng. Chia đều, làm tròn đến nghìn, phần lẻ tính vào phần của bạn.
  Phần của bạn là chi tiêu, phần người khác vào tab **Nợ**. Hoàn tác bill xoá cả phần chi tiêu lẫn các khoản nợ.
- Tab **Nợ**:
  - Vuốt thẻ một người sang phải = đã trả hết.
  - **Nhắc nợ** chép sẵn tin nhắn lịch sự để dán vào Zalo hoặc Messenger.

### Tôi nợ người khác
Tab **Tôi nợ** trong sheet ghi (hoặc nút **Tôi nợ** ở tab Nợ) có hai loại:

| | Người khác trả hộ | Tôi vay tiền |
|---|---|---|
| Ví dụ | Bạn trả bữa trưa giúp, mình trả lại sau | Mượn 2 triệu |
| Là khoản chi? | Có: ghi luôn khoản chi vào danh mục đã chọn, nguồn "Minh trả hộ" | Không |
| Số dư tài khoản | Không đổi lúc ghi | Tăng ở tài khoản "Nhận vào" |
| Khi trả | App hỏi trả bằng tài khoản nào, chạm để trừ tài khoản đó | Như bên |

- Tab **Nợ** có thêm phần **Tôi đang nợ**: bấm "Tôi đã trả hết" hoặc vuốt thẻ sang phải khi đã trả.
- Trả xong khoản "trả hộ", Lịch sử, báo cáo và Chi theo nguồn tiền hiện **tài khoản bạn đã trả** thay cho "Minh trả hộ". Chọn nhầm thì mở khoản chi ở Lịch sử, đổi **Đã trả bằng**; số dư tính lại theo. Trong Google Sheet, tài khoản đã trả nằm ở cột `nguon` của bảng `CongNo`.
- **Đã trả** ở cuối tab Nợ gom theo tháng trả. Chạm một khoản để xoá hoặc đưa lại vào danh sách nợ; mở một tháng để xoá cả tháng. Xoá không đổi số dư, khoản chi đi kèm vẫn còn ở Lịch sử. Khoản chi ghi nhầm đã xoá ở Lịch sử thì có thêm nút **Ghi nhầm** để trả tiền về tài khoản. Khoản còn nằm trong dư nợ thẻ tín dụng thì tất toán thẻ xong mới xoá được.
- Phần còn nợ được trừ sẵn vào **Tiền khả dụng** (dòng "Đang nợ người khác"), không đụng tới "Còn được tiêu".
- Chỉ chọn được tài khoản, không chọn thẻ tín dụng (thẻ không có số dư để trừ). Tài khoản đã nhập số dư đứng đầu danh sách.
- Khoản "trả hộ" và khoản chi đi kèm luôn khớp nhau: xoá khoản nợ ghi nhầm thì xoá luôn khoản chi; sửa số tiền, ngày của khoản chi ở Lịch sử thì khoản nợ đổi theo, kể cả khi đã trả (số dư tính lại); xoá khoản chi thì xoá cả khoản nợ chưa trả.
- Lúc trả nợ được lưu cả giờ, nên nhập lại số dư ngay sau khi trả cũng không bị trừ hai lần.

### Nhiều tài khoản: chia lương, chuyển tiền, đối soát và dòng tiền
Mở **Tiền khả dụng** trên Tổng quan → **Từng tài khoản · Chuyển tiền · Đối soát**. Chưa nhập số dư nào thì bấm
**Theo dõi số dư từng tài khoản**. Mỗi tài khoản hiện số dư app đang tính.

- **Chuyển tiền**: chọn **Từ**, **Đến**, nhập số tiền. Dùng cho mọi lần tiền đi giữa các tài khoản của bạn, ví dụ:
  - nhận lương ở BIDV rồi chuyển sang TEC (tiết kiệm, tiền nhà, trả thẻ) và TP (chi hằng ngày);
  - rút tiền mặt từ TP: chuyển TP → Tiền mặt.

  Không tính là chi tiêu. App trừ tài khoản đi, cộng tài khoản đến, không phải nhập lại số dư. Ghi nhầm thì xoá ở
  **Chuyển gần đây**.
- **Chia lương**: từ ngày lương, Tổng quan hỏi **Lương kỳ tháng … đã về?** (bấm **Để sau** thì ẩn đến hết kỳ); trong
  màn Tài khoản cũng có nút **Chia lương**. Chọn tài khoản nhận lương, nhập lương thực nhận, nhập số chuyển sang từng
  tài khoản khác; dòng **Còn lại ở …** tự tính, chia quá lương thì không lưu được. Bấm **Ghi lương và chia**:
  - tài khoản nhận tăng đúng số lương, rồi ghi các lần chuyển sang tài khoản khác;
  - số này thành lương thực nhận của kỳ (như ô ở Cài đặt → Kế hoạch);
  - hoàn tác bỏ cả lượt. Ghi lại trong cùng kỳ thì thay lượt cũ (đã đối soát sau lượt cũ thì không cộng thêm lần nữa).
  - xoá dòng **Lương → …** ở **Chuyển gần đây** thì xoá cả các lần chia của kỳ đó.

  Tháng sau app điền sẵn cách chia của lần trước. Lương về sớm (trong 3 ngày trước ngày lương): form cho chọn kỳ tới
  (mặc định) hoặc kỳ hiện tại, và Tổng quan chưa nhắc. Số dư tài khoản nhận đã được nhập trong kỳ thì form nhắc: số đó
  có thể đã gồm lương, ghi lương nữa là cộng hai lần.
- **Đối soát**: mở app ngân hàng (hoặc đếm ví), nhập số dư thật. App so với số nó tính:
  - **Khớp**: bấm Xong.
  - **Ít hơn app**: có khoản chi chưa ghi. Nhớ ra thì ghi khoản đó; không thì bấm **Ghi … là chi chưa rõ**, app ghi
    một khoản danh mục **Khác**, ghi chú "Chi chưa rõ (đối soát)", trừ vào ngân sách. Hoặc **Chỉ sửa số dư** nếu không
    muốn tính là chi tiêu.
  - **Nhiều hơn app**: có tiền vào chưa ghi (lương, hoàn tiền, lãi…). Bấm **Cập nhật số dư**.
  - Tài khoản chưa có số dư: lần đối soát đầu là nhập số dư.
- **Dòng tiền**: trong màn Tài khoản bấm **Dòng tiền kỳ này** (hoặc từ Báo cáo). Nút ‹ › xem các kỳ trước.
  - **Luồng tiền**: lương vào đâu, rồi chuyển đi đâu bao nhiêu (gom theo cặp tài khoản).
  - Mỗi tài khoản: **Vào** (lương, chuyển đến, tiền vay), **Ra** (3 danh mục chi lớn nhất + danh mục khác, chi chưa rõ, trả thẻ,
    chuyển đi, cho vay, trả nợ) và chênh lệch trong kỳ.
  - Tài khoản đã nhập số dư có **đầu kỳ ≈ / cuối kỳ ≈**: ước tính, tính lùi từ số dư hiện tại theo các khoản đã ghi;
    quên ghi hoặc dùng "Chỉ sửa số dư" trong kỳ thì lệch.
  - **Thẻ tín dụng**: chi bằng thẻ trong kỳ và đã trả từ tài khoản nào (chi bằng thẻ chưa trừ tài khoản nào cho tới khi trả).
- Dòng **Chi chưa rõ kỳ này** cho biết bạn quên ghi bao nhiêu. Đối soát mỗi tuần, nhất là tiền mặt, để con số này nhỏ.
- Cập nhật từ bản cũ: tạo **phiên bản mới** cho Apps Script (mục *Khi sửa mã Apps Script*) trước khi đưa giao diện mới lên.
  Web App cũ không biết trang ChuyenTien: lần chuyển vẫn hiện trên máy nhưng mang nhãn **Chưa lưu**.

### Sửa trực tiếp trên Google Sheet
- **CaiDat**: các khoá cài đặt, cũng sửa được trong màn Cài đặt của app:
  - `thu_nhap`, `tiet_kiem`.
  - `danh_sach_nguon`: các tài khoản, cách nhau bằng dấu phẩy; thẻ tín dụng nằm ở khoá riêng.
  - `khoan_co_dinh` và `the_nhanh` (thẻ ghi nhanh): mỗi dòng `Tên | số tiền | nhóm | nguồn`. Khoản cố định có thể thêm cột thứ năm `thay đổi` (số tiền là tạm tính) và cột thứ sáu là ngày trả, ví dụ `Điện nước | 597000 | Nhà, điện nước | Tài khoản | thay đổi | 27`.
  - `the_tin_dung`: mỗi dòng `id | tên | ngày tất toán | miễn lãi | ngày chốt | hạn mức | màu | viết tắt | bắt đầu theo dõi | tên cũ`.
  - `so_du`: mỗi dòng `Nguồn | số dư | lúc cập nhật`.
  - `ngay_luong`: ngày nhận lương (1–31); `thu_nhap_ky`: lương thực nhận từng tháng / kỳ, mỗi dòng `yyyy-mm | số tiền`.

  Các dòng `the_nhanh`, `the_tin_dung`, `so_du` chỉ xuất hiện sau lần đầu bạn sửa trong app.
- **CongNo**: cột `loai` là `chia_bill`, `cho_vay` (người khác nợ mình) hoặc `tra_ho`, `di_vay` (mình nợ người khác).
- **TatToan**: các lần tất toán thẻ (`setup()` tạo sẵn). Xoá một dòng ở đây thì kỳ đó lại hiện là chờ tất toán.
- **ChuyenTien**: các lần chuyển tiền giữa tài khoản của bạn (cột `tu`, `den`). Dòng tiền lương vào có `tu` trống,
  ghi chú `Lương kỳ yyyy-mm`; các lần chia ghi chú `Chia lương kỳ yyyy-mm`. Sheet cũ tự có trang này ở lần chuyển
  đầu tiên, không cần chạy lại `setup()`.
- **NganSach**: thêm/đổi tên/xoá danh mục chi và ngân sách tháng. (Màn Cài đặt của app chỉ sửa số tiền
  ngân sách, và chỉ gửi những ô bạn thật sự đổi — nên không xoá danh mục bạn vừa thêm trên Sheet.)
- **TongHop**: bảng công thức theo tháng × danh mục, tháng × nguồn, công nợ chưa trả theo người (ai nợ mình, mình nợ ai — Sheet tạo trước khi có phần "Tôi nợ" thì chạy lại `setup()` để có bảng mới);
  đổi ô **B1** để xem năm khác.

Chỉ quản trị viên sửa trực tiếp được Sheet (mọi Sheet nằm trong Drive của quản trị viên). Người dùng khác chỉ có
quyền **xem** Sheet của mình (**Cài đặt → Mở Google Sheet của tôi**) và đổi mọi thứ ngay trong app.
Sau khi sửa trên Sheet, trong app bấm **Cài đặt → Tải lại từ Sheet** (hoặc chỉ cần mở lại app).

---

## Gặp lỗi?

| Thông báo | Cách xử lý |
|---|---|
| **Bạn không có quyền thực hiện lệnh gọi MailApp…** (khi gửi mã) | Lúc cấp quyền, ô *Gửi email* chưa được chọn. Chạy lại `setup()` và đánh dấu **tất cả** các ô quyền; nhật ký phải có dòng "Quyền gửi thư: OK". Google không hỏi lại thì vào myaccount.google.com/connections, xoá quyền của dự án rồi chạy lại `setup()`. |
| Không nhận được thư mã | Xem thư mục Spam/Quảng cáo; thư gửi từ Gmail của quản trị viên. Đợi 1 phút rồi bấm **Gửi lại mã**. |
| **Vừa gửi mã, đợi 1 phút** / **Đã gửi quá nhiều mã** / **Đang có nhiều lượt đăng ký** | Giới hạn chống spam: 1 mã/phút, 5 mã/giờ và 8 mã/6 giờ mỗi email, tổng 10 mã/giờ cho email chưa đăng ký. Đợi rồi thử lại. |
| **Hôm nay đã gửi quá nhiều mã** | Gmail của quản trị viên sắp hết quota gửi thư trong ngày; thử lại ngày mai. |
| **Đã đủ số người dùng** | Quản trị viên tăng `MAX_USERS` trong Script Properties. |
| **Tài khoản đã bị khoá** | Liên hệ quản trị viên (Cài đặt → Người dùng → Mở khoá). |
| **Cần đăng nhập lại** / phiên đã hết | Bấm vào nhãn trên cùng để đăng nhập; khoản chờ gửi vẫn giữ và tự gửi sau khi đăng nhập. |
| **Chưa đặt ADMIN_EMAIL** (khi chạy `setup` hoặc đăng nhập) | Làm bước 2 phần *Cài mới* rồi chạy lại `setup()`. |
| **Không kết nối được** | Kiểm tra `js/app-config.js` có đúng URL kết thúc bằng `/exec`, và Web App chọn *Ai có quyền truy cập: Bất kỳ ai*. |
| **Thiếu sheet … hãy chạy setup()** | Chạy lại `setup()`. |
| **… is not defined** (ví dụ `readAll_ is not defined`) | Thiếu một file `.gs` trong Apps Script: thêm file còn thiếu theo thư mục `apps-script/`, **Lưu**, tạo phiên bản mới (bước 7). |
| Sửa mã nhưng không thấy thay đổi / báo thao tác không hỗ trợ | Tạo phiên bản mới (bước 7). |
| **Apps Script chưa được cấp quyền Google Lịch** | Chạy hàm `setupCalendar`, đồng ý quyền, tạo phiên bản mới. |
| **Quản trị viên cần cập nhật Apps Script để dùng lịch** | Web App còn bản cũ: dán các file `.gs` mới, tạo phiên bản mới. |
| Lịch iPhone có sự kiện nhưng không nhắc | **Cài đặt → Lịch → Tài khoản → Lịch đã đăng ký → Hạn thẻ tín dụng**, tắt **Xoá cảnh báo**. |
| Không có nút **Cho phép nhắc hạn thẻ** | Mở app từ biểu tượng ở Màn hình chính (không phải từ Safari), iOS 16.4 trở lên. |
| Nhãn trên cùng báo "… chờ đồng bộ" | Đang mất mạng hoặc Apps Script chậm; app tự gửi lại, không cần làm gì. |

**Dữ liệu trên máy:** mỗi tài khoản có vùng lưu riêng trong Safari. **Đăng xuất** xoá dữ liệu của tài khoản đó khỏi máy
(app hỏi lại nếu còn khoản chưa gửi lên Sheet). Phiên đăng nhập lưu trong Safari gắn với địa chỉ `<tên-bạn>.github.io`;
các trang GitHub Pages khác của **cùng tài khoản GitHub** dùng chung địa chỉ này nên về lý thuyết đọc được phiên. Nếu tài
khoản GitHub đó có trang của người khác, hãy dùng tài khoản GitHub riêng hoặc tên miền riêng.

**Phím tắt `#ghi`:** địa chỉ `https://<tên-bạn>.github.io/chi-tieu/#ghi` mở thẳng sheet ghi chi tiêu.
Có thể tạo phím tắt bằng app **Phím tắt (Shortcuts)** → hành động *Mở URL* → thêm vào màn hình chính.

---

## Cho người muốn sửa mã

```
index.html, manifest.json, sw.js   khung app (4 tab + nút +, sheet, toast), PWA, cache offline
css/tokens.css                     design token sáng/tối, mọi màu khai báo một lần
css/{base,shell,overview,entry,lists,screens,cards}.css
js/main.js                         khởi động (chưa đăng nhập → màn đăng nhập), điều hướng #tong-quan #no #lich-su #cai-dat #ghi
js/app-config.js                   URL Web App (quản trị viên điền khi cài)
js/core.js                         cổng duy nhất giao diện dùng để gọi dữ liệu và logic
js/api.js · auth.js                gọi Web App · phiên đăng nhập, đăng xuất, chuyển dữ liệu bản cũ
js/store.js · sync.js              dữ liệu + cache theo từng tài khoản · hàng đợi offline, đồng bộ
js/actions.js                      thao tác nghiệp vụ, mỗi thao tác trả về hàm hoàn tác
js/account-actions.js              chuyển tiền giữa tài khoản, đối soát số dư thật
js/salary-actions.js               ghi lương và chia sang các tài khoản, thẻ nhắc lương
js/quick-parse.js · defaults.js    tách câu gõ nhanh · từ khoá danh mục/nguồn, thẻ ghi nhanh mặc định
js/onboarding-presets.js           danh mục danh mục, kiểu sống, chia ngân sách (hàm thuần)
js/onboarding-result.js            kết quả thiết lập ban đầu → thao tác gửi lên Sheet (chỉ phần đã đổi)
js/calc-*.js                       tính toán thuần (tháng, thói quen, công nợ, gợi ý số tiền, mức tiêu theo ngày,
                                   kỳ sao kê thẻ tín dụng, mốc nhắc hạn, sự kiện lịch, số dư & tiền khả dụng,
                                   chia lương, dòng tiền từng tài khoản)
js/quick-cards.js · credit-cards.js · card-reminders.js · card-calendar.js
js/ui/                             dom, icon, chip, toast, bottom sheet, vuốt, ô số tiền
js/sheets/                         sheet Ghi, quản lý thẻ, thẻ tín dụng, Tài khoản (chia lương, chuyển tiền, đối soát), Dòng tiền, nhắc hạn + lịch, Người dùng (quản trị viên)
js/screens/                        Đăng nhập, Thiết lập ban đầu, Tổng quan, Nợ, Lịch sử, Cài đặt, Báo cáo
js/demo-seed.js · demo-sample-data.js   dữ liệu mẫu cho ?demo
design/                            trang tài liệu thiết kế (luồng, màn hình, token, component)
apps-script/Code.gs                điều phối yêu cầu (danh sách thao tác ở đầu file)
apps-script/auth-otp-sessions.gs   mã OTP qua email, phiên đăng nhập
apps-script/users-registry.gs      bảng người dùng, tạo Sheet cho người mới
apps-script/data-tables.gs         ghi các trang dữ liệu (gộp các dòng liền nhau thành một lần ghi)
apps-script/data-read.gs           đọc toàn bộ dữ liệu một người dùng
apps-script/setup-summary.gs       setup(), trang TongHop
apps-script/calendar-sync.gs       Google Lịch của quản trị viên
apps-script/calendar-ics.gs        lịch đăng ký (ICS) cho người dùng khác
apps-script/admin-users.gs         danh sách, khoá/mở tài khoản
tools/                             máy chủ thử nghiệm + Apps Script giả + vẽ icon
tests/                             kiểm thử đơn vị và đầu-cuối
```

Khoá `localStorage` (phần `<uid>` là mã của tài khoản đang đăng nhập; mỗi tài khoản một vùng riêng):

| Khoá | Chứa |
|---|---|
| `ct.session` | phiên đăng nhập (token, email, vai trò, tên, đã thiết lập) |
| `ct.config` | (bản cũ) URL Web App — chỉ dùng khi `js/app-config.js` để trống |
| `ct.u.<uid>.cache.v2` | bản sao dữ liệu, dạng gọn (tên cột một lần + mảng từng dòng); bộ nhớ đầy thì bị bỏ trước để hàng đợi luôn lưu được |
| `ct.u.<uid>.queue` | hàng đợi thao tác chờ gửi |
| `ct.u.<uid>.ui.onboarded` | đã xong thiết lập ban đầu trên máy này |
| `ct.u.<uid>.ui.pay-cycle` | máy này đang xem theo kỳ lương (`true`) hay theo tháng |
| `ct.u.<uid>.ui.quick-cards` | thẻ ghi nhanh khi chưa tải được từ Sheet |
| `ct.u.<uid>.remind.on` · `.remind.sent` | nhắc hạn thẻ trên máy này · mốc đã nhắc |
| `ct.u.<uid>.cal` | lịch: bật trên máy này, link lịch đăng ký, dấu của lần gửi gần nhất |

Cần Node.js ≥ 20.

```bash
npm install          # chỉ cần cho kiểm thử trên trình duyệt (puppeteer-core)
npm test             # kiểm thử đơn vị: gõ nhanh, tính toán, thiết lập ban đầu, đăng nhập, Apps Script trên Sheet giả
npm run dev          # chạy thử tại http://localhost:8787 với Web App giả
                     #   đăng nhập dev@example.com (quản trị viên, có dữ liệu mẫu); email khác = người dùng mới
                     #   mã 6 số in ra terminal, hoặc mở http://localhost:8787/__otp?email=…
                     #   DEV_FRESH=1 npm run dev  → Sheet chính trống
npm run e2e          # trên Chrome: 18 bước đồng bộ/đăng nhập với Web App giả + 27 luồng giao diện (tự bật máy chủ)
python3 tools/generate-icons.py   # vẽ lại icon (cần Pillow)
```

**Chế độ mẫu `?demo`** chạy hoàn toàn trong bộ nhớ tạm, không đọc/ghi dữ liệu thật và không gọi máy chủ.
Ví dụ: `index.html?demo&screen=entry-type&kb=1&theme=dark`. Trang `design/` dùng chế độ này để hiện từng màn.

| Tham số | Giá trị |
|---|---|
| `demo` | (trống) · `empty` · `over` · `offline` · `error` · `syncing` · `onboarding` (người mới) |
| `screen` | `overview` · `entry` · `entry-type` · `entry-detail` · `cards` · `card-edit` · `bill` · `loan` · `owe` · `debts` · `history` · `edit` · `report` · `settings` · `set-plan` · `set-budgets` · `set-sources` · `set-fixed` · `toast` · `credit` · `credit-form` · `credit-new` · `accounts` · `transfer` · `salary` · `reconcile` · `cashflow` · `reminders` · `login` · `login-expired` · `onboarding` · `admin-users` |
| `theme` | `light` · `dark` |
| khác | `kb=1` giả lập bàn phím iOS · `wire=1` xem dạng wireframe · `step=0..5` bước thiết lập ban đầu · `admin` đăng nhập mẫu là quản trị viên · `confirm` mở sẵn xác nhận khoá (màn `admin-users`) · `legacy` dữ liệu cũ (một nguồn "Thẻ tín dụng") · `card=c_tcb&pay` mở sẵn tất toán thẻ · `payday=10` đặt ngày nhận lương 10 · `cycle` mở sẵn cách xem theo kỳ lương |
