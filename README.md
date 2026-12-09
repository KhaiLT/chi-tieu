# Chi tiêu — ghi chi tiêu cá nhân siêu nhanh, lưu vào Google Sheets

Web app dùng trên iPhone (Safari → "Thêm vào Màn hình chính"), dữ liệu nằm trong Google Sheet của bạn.
Mục tiêu: ghi một khoản chi trong **1 chạm** hoặc **gõ 1 dòng** (`cafe 35 thẻ` → Enter).

- 4 tab dưới đáy (Tổng quan · Nợ · Lịch sử · Cài đặt) và nút **+** ở giữa để ghi, dùng một tay được.
- Ô **Hôm nay** cho biết hôm nay còn được tiêu bao nhiêu; tiêu dư hay vượt thì ngày mai tự chia lại.
- Giao diện cập nhật ngay khi bấm lưu, đồng bộ lên Sheet ở nền.
- Mất mạng vẫn ghi được: thao tác nằm trong hàng đợi trên máy và tự gửi khi có mạng lại.
- Mọi lần lưu/xoá đều có nút **Hoàn tác** trong 6 giây.

---

## Cài đặt từng bước (khoảng 15 phút)

### 1. Tạo Google Sheet và dán mã Apps Script

1. Vào <https://sheets.new> để tạo một Google Sheet mới, đặt tên ví dụ **Chi tiêu**.
2. Trên thanh menu chọn **Tiện ích mở rộng → Apps Script**.
3. Xoá hết nội dung có sẵn trong file `Code.gs`, rồi dán **toàn bộ** nội dung file
   [`apps-script/Code.gs`](apps-script/Code.gs) trong thư mục này vào.
4. Bấm biểu tượng **Lưu** (hình đĩa mềm).

### 2. Chạy `setup()` và cấp quyền

1. Ở thanh trên cùng của Apps Script, chọn hàm **`setup`** trong ô chọn hàm, rồi bấm **Chạy**.
2. Google hỏi quyền truy cập → **Xem xét quyền** → chọn tài khoản của bạn.
3. Nếu thấy "Google chưa xác minh ứng dụng này": bấm **Nâng cao → Đi tới … (không an toàn)** → **Cho phép**.
   (Đây là mã do chính bạn dán vào, chỉ truy cập Sheet của bạn.)
4. Quay lại Google Sheet: sẽ có các trang **GiaoDich, CongNo, CaiDat, NganSach, TongHop** với dữ liệu mặc định.

Chạy lại `setup()` bao nhiêu lần cũng được, không mất dữ liệu.

### 3. Đặt SECRET_TOKEN (mật khẩu riêng giữa điện thoại và Sheet)

1. Tạo một token: trong Apps Script chọn hàm **`taoTokenNgauNhien`** → **Chạy** → mở **Nhật ký thực thi**
   ở dưới và chép chuỗi token (hoặc tự nghĩ một chuỗi dài ≥ 24 ký tự, không dấu).
2. Bấm biểu tượng **bánh răng (Project Settings / Cài đặt dự án)** ở cột bên trái.
3. Kéo xuống **Script Properties (Thuộc tính tập lệnh)** → **Add script property**:
   - Property: `SECRET_TOKEN`
   - Value: token vừa chép
4. Bấm **Save script properties**. Giữ token này bí mật; **không** đưa vào GitHub.

### 4. Deploy thành Web App

1. Bấm **Deploy (Triển khai) → New deployment (Tùy chọn triển khai mới)**.
2. Bấm bánh răng cạnh "Select type" → chọn **Web app**.
3. Thiết lập:
   - **Execute as:** *Me* (chính bạn)
   - **Who has access:** *Anyone* (Bất kỳ ai)
4. Bấm **Deploy** → chép **Web app URL** (dạng `https://script.google.com/macros/s/…/exec`).

> "Anyone" nghĩa là ai có URL đều gọi tới được, nhưng không có token đúng thì bị từ chối hết.

### 5. Đưa giao diện lên GitHub Pages (miễn phí)

1. Tạo tài khoản <https://github.com> nếu chưa có → **New repository**, đặt tên ví dụ `chi-tieu`,
   chọn **Public** (GitHub Pages miễn phí cần repo công khai; repo chỉ chứa mã giao diện,
   **không** chứa dữ liệu hay token của bạn).
2. Trong repo mới, bấm **Add file → Upload files**, kéo thả **toàn bộ** các file và thư mục của dự án:
   `index.html`, `manifest.json`, `sw.js`, `css/`, `js/`, `icons/`
   (các thư mục `apps-script/`, `design/`, `tests/`, `tools/` không bắt buộc). Bấm **Commit changes**.
3. Vào **Settings → Pages** → mục *Build and deployment*: Source = **Deploy from a branch**,
   Branch = **main**, thư mục **/ (root)** → **Save**.
4. Đợi 1–2 phút, trang Pages hiện địa chỉ dạng `https://<tên-bạn>.github.io/chi-tieu/`.

### 6. Cài lên iPhone

1. Mở địa chỉ GitHub Pages bằng **Safari** (không dùng Chrome trên iPhone).
2. Bấm nút **Chia sẻ** → **Thêm vào Màn hình chính** → **Thêm**.
3. Mở app từ màn hình chính → tab **Cài đặt** → **Google Sheet**:
   - **URL Web App**: dán URL ở bước 4
   - **Token**: dán token ở bước 3
   - Bấm **Kiểm tra** (thấy "Kết nối tốt") rồi **Lưu kết nối**. Nhãn trên cùng báo "Đã đồng bộ" là xong.

Chưa kết nối vẫn ghi được: dữ liệu lưu trên máy, khi nhập URL + token sẽ tự gửi lên Sheet.

### 7. Khi sửa mã Apps Script

Sửa `Code.gs` xong phải tạo **phiên bản mới**, nếu không Web App vẫn chạy mã cũ:

1. **Deploy → Manage deployments (Quản lý các lần triển khai)**.
2. Chọn bản đang dùng → biểu tượng **bút chì (Edit)**.
3. Ở ô **Version** chọn **New version** → **Deploy**.

URL giữ nguyên, không cần nhập lại trên điện thoại.
(Đừng dùng "New deployment" — cách đó tạo URL mới.)

**Khi sửa giao diện** (file trong `css/`, `js/`, `index.html`): tải file mới lên GitHub và tăng số
`VERSION` ở đầu file `sw.js` (ví dụ `chi-tieu-v2` → `chi-tieu-v3`). Thêm file mới thì nhớ thêm vào
danh sách `SHELL` trong `sw.js`. App trên điện thoại nhận bản mới từ lần mở thứ hai trở đi.

---

## Cách dùng nhanh

### Ghi một khoản
Bấm **+** ở giữa thanh dưới. Sheet ghi có 3 tab: **Chi tiêu · Chia bill · Cho vay**.

- **1 chạm:** chạm một thẻ trong lưới là lưu ngay (có Hoàn tác).
- **Gõ 1 dòng:** gõ câu rồi Enter, dòng xem trước cho biết app hiểu thế nào.
- **Nhập chi tiết:** ô số tiền lớn, chọn nhóm, nguồn, ngày, ghi chú.

| Bạn gõ | App hiểu |
|---|---|
| `cơm 90` | 90.000đ · Ăn trưa |
| `cafe 35 thẻ` | 35.000đ · Cà phê, nước uống · Thẻ tín dụng |
| `đi chợ 150 tiền mặt` | 150.000đ · Ăn tối, đi chợ · Tiền mặt |
| `shopee 320k momo` | 320.000đ · Mua online · Ví điện tử |
| `quà cưới 1.5tr` | 1.500.000đ · Phát sinh |

- **Số tiền** (câu gõ nhanh và ô số tiền đọc giống nhau):
  - Số dưới 1000 tính theo nghìn: `35` = 35.000đ.
  - Từ 1000 trở lên là đúng số đồng: `200000` = 200.000đ, `1.500.000` = 1.500.000đ.
  - Có đơn vị: `450k`, `1.5tr`, `2tr5`, `35000đ`.
  - Dải gợi ý dưới ô đưa các cách hiểu khác (35K · 350K · 3,5tr) và số tiền bạn hay dùng.
- Gõ không dấu vẫn được: `ca phe 30`, `xang 50`.
- Không nhận ra nhóm → vào **Khác**. Không ghi nguồn → dùng nguồn bạn trả gần nhất cho nhóm đó.
- Phần chữ còn lại thành ghi chú.

### Thẻ ghi nhanh
- **Chưa sửa lần nào:** lưới tự học. Khoản nào bạn ghi giống nhau (cùng nhóm, số tiền, ghi chú) từ 2 lần trong 60 ngày sẽ tự lên lưới.
- **Muốn tự quản:** bấm **+ → Sửa thẻ** (hoặc **Cài đặt → Thẻ ghi nhanh**).
  - Thêm, sửa hoặc xoá thẻ; xoá nhầm có Hoàn tác. Tối đa 8 thẻ.
  - Từ lần sửa đầu, lưới dùng đúng danh sách của bạn.
  - Danh sách lưu lên Sheet (khoá `the_nhanh`), nên mọi máy dùng chung một bộ thẻ.

### Mức tiêu hôm nay
- **Cách tính:** (được tiêu cả tháng − khoản cố định − đã chi trước hôm nay − cho mượn chưa thu) ÷ số ngày còn lại, tính cả hôm nay.
- Mức này chốt từ đầu ngày, nên không tụt theo từng khoản bạn ghi trong ngày.
- Tiêu ít hơn thì phần dư được chia vào các ngày sau; tiêu quá thì các ngày sau bớt lại. Dòng **Mai** cho biết mức của ngày mai.
- Khoản cố định trừ thẳng vào cả tháng; khoản cố định chưa thêm cũng được giữ chỗ trước.

### Chia bill / cho vay / nhắc nợ
- **Chia bill**: nhập tổng hoá đơn, chọn người ăn cùng. Chia đều, làm tròn đến nghìn, phần lẻ tính vào phần của bạn.
  Phần của bạn là chi tiêu, phần người khác vào tab **Nợ**. Hoàn tác bill xoá cả phần chi tiêu lẫn các khoản nợ.
- Tab **Nợ**:
  - Vuốt thẻ một người sang phải = đã trả hết.
  - **Nhắc nợ** chép sẵn tin nhắn lịch sự để dán vào Zalo hoặc Messenger.

### Sửa trực tiếp trên Google Sheet
- **CaiDat**: `thu_nhap`, `tiet_kiem`, `danh_sach_nguon` (cách nhau bằng dấu phẩy),
  `khoan_co_dinh` và `the_nhanh` (thẻ ghi nhanh), mỗi dòng `Tên | số tiền | nhóm | nguồn`.
  Cũng sửa được trong màn Cài đặt của app. Dòng `the_nhanh` xuất hiện sau lần đầu bạn sửa thẻ trong app.
- **NganSach**: thêm/đổi tên/xoá nhóm chi và ngân sách tháng. (Màn Cài đặt của app chỉ sửa số tiền
  ngân sách, và chỉ gửi những ô bạn thật sự đổi — nên không xoá nhóm bạn vừa thêm trên Sheet.)
- **TongHop**: bảng công thức theo tháng × nhóm, tháng × nguồn, công nợ chưa trả theo người;
  đổi ô **B1** để xem năm khác.

Sau khi sửa trên Sheet, trong app bấm **Cài đặt → Tải lại từ Sheet** (hoặc chỉ cần mở lại app).

---

## Gặp lỗi?

| Thông báo | Cách xử lý |
|---|---|
| **Sai token** | Token trong app khác `SECRET_TOKEN` trong Script Properties. Kiểm tra dấu cách thừa. |
| **Chưa đặt SECRET_TOKEN…** | Làm lại bước 3. |
| **Không kết nối được Web App** | Kiểm tra URL kết thúc bằng `/exec`, và bước 4 đã chọn *Who has access: Anyone*. |
| **Thiếu sheet … hãy chạy setup()** | Chạy lại `setup()` (bước 2). |
| Sửa `Code.gs` nhưng không thấy thay đổi | Làm bước 7 (New version). |
| Nhãn trên cùng báo "… chờ đồng bộ" | Đang mất mạng hoặc Apps Script chậm; app tự gửi lại, không cần làm gì. |

**Bảo mật token:** token nằm trong bộ nhớ của Safari trên điện thoại, gắn với địa chỉ
`<tên-bạn>.github.io`. Mọi trang GitHub Pages khác **của cùng tài khoản** dùng chung địa chỉ này nên về lý
thuyết đọc được token. Nếu tài khoản GitHub đó chỉ có app này thì không sao; nếu có nhiều trang khác
(đặc biệt có mã của người khác), hãy dùng một tài khoản GitHub riêng hoặc tên miền riêng.
Lỡ lộ token: đổi `SECRET_TOKEN` trong Script Properties rồi nhập token mới trong app.

**Phím tắt `#ghi`:** địa chỉ `https://<tên-bạn>.github.io/chi-tieu/#ghi` mở thẳng sheet ghi chi tiêu.
Trên iPhone, Safari thường không tự bật bàn phím khi chưa chạm, nên bạn vẫn cần chạm 1 lần vào ô.
Có thể tạo phím tắt bằng app **Phím tắt (Shortcuts)** → hành động *Mở URL* → thêm vào màn hình chính.

---

## Cho người muốn sửa mã

```
index.html, manifest.json, sw.js   khung app (4 tab + nút +, sheet, toast), PWA, cache offline
css/tokens.css                     design token sáng/tối, mọi màu khai báo một lần
css/{base,shell,overview,entry,lists,screens}.css
js/main.js                         khởi động, điều hướng #tong-quan #no #lich-su #cai-dat #ghi
js/core.js                         cổng duy nhất giao diện dùng để gọi dữ liệu và logic
js/store.js · sync.js              dữ liệu + cache · hàng đợi offline, đồng bộ Apps Script
js/actions.js                      thao tác nghiệp vụ, mỗi thao tác trả về hàm hoàn tác
js/quick-parse.js · defaults.js    tách câu gõ nhanh · từ khoá, ngân sách, nút mặc định
js/calc-*.js                       tính toán thuần (tháng, thói quen, công nợ, gợi ý số tiền, mức tiêu theo ngày)
js/quick-cards.js                  thẻ ghi nhanh tự quản
js/ui/                             dom, icon, chip, toast, bottom sheet, vuốt, ô số tiền
js/sheets/                         sheet Ghi: 1 chạm / gõ nhanh / chi tiết / chia bill / cho vay / quản lý thẻ
js/screens/                        Tổng quan, Nợ, Lịch sử, Cài đặt, Báo cáo, Hướng dẫn lần đầu
js/demo-seed.js                    dữ liệu mẫu cho ?demo
design/                            trang tài liệu thiết kế (luồng, màn hình, token, component)
apps-script/Code.gs                backend (doGet/doPost/setup)
tools/                             máy chủ thử nghiệm + Apps Script giả + vẽ icon
tests/                             kiểm thử đơn vị và đầu-cuối
```

Khoá `localStorage`:

| Khoá | Chứa |
|---|---|
| `ct.cache.v1` | bản sao dữ liệu |
| `ct.queue` | hàng đợi thao tác chờ gửi |
| `ct.config` | URL Web App và token |
| `ct.ui.onboarded` | đã xem hướng dẫn lần đầu |
| `ct.ui.quick-cards` | thẻ ghi nhanh khi chưa kết nối Sheet |

Cần Node.js ≥ 20.

```bash
npm install          # chỉ cần cho kiểm thử trên trình duyệt (puppeteer-core)
npm test             # kiểm thử đơn vị: gõ nhanh, ô số tiền, tính toán, mức tiêu theo ngày, thẻ, Code.gs trên Sheet giả
npm run dev          # chạy thử tại http://localhost:8787 với Web App giả
                     #   Cài đặt → Google Sheet: URL http://localhost:8787/exec · token dev-token
npm run e2e          # trên Chrome: 11 bước đồng bộ với Web App giả + 12 luồng giao diện (tự bật máy chủ)
python3 tools/generate-icons.py   # vẽ lại icon (cần Pillow)
```

**Chế độ mẫu `?demo`** chạy hoàn toàn trong bộ nhớ tạm, không đọc/ghi dữ liệu thật và không đồng bộ.
Ví dụ: `index.html?demo&screen=entry-type&kb=1&theme=dark`. Trang `design/` dùng chế độ này để hiện từng màn.

| Tham số | Giá trị |
|---|---|
| `demo` | (trống) · `empty` · `over` · `offline` · `error` · `syncing` · `onboarding` |
| `screen` | `overview` · `entry` · `entry-type` · `entry-detail` · `cards` · `card-edit` · `bill` · `loan` · `debts` · `history` · `edit` · `report` · `settings` · `set-plan` · `set-budgets` · `set-sources` · `set-fixed` · `set-sync` · `toast` |
| `theme` | `light` · `dark` |
| khác | `kb=1` giả lập bàn phím iOS · `wire=1` xem dạng wireframe · `step=0..2` bước onboarding |
