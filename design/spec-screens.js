// Danh sách màn hình trong bản thiết kế: mỗi màn = app thật chạy ở chế độ ?demo, hiện trong khung iPhone 390×844.
const APP = document.documentElement.dataset.app || '../index.html';

export const SCREENS = [
  { id: 'overview', title: 'Tổng quan', q: 'demo', wire: true,
    desc: '"Còn được tiêu" là con số lớn nhất. Ngay dưới là ô Hôm nay: còn được tiêu bao nhiêu trong ngày, và mai được bao nhiêu sau khi chia lại.',
    bullets: ['Mức ngày chốt từ đầu ngày; dư hay vượt đều dồn sang ngày mai', 'Kim cam = kế hoạch đến hôm nay, khoản cố định tính trọn từ ngày 1', 'Dải chỉ số chỉ còn nhãn + số', 'Nhóm vượt / sắp hết lên đầu, các nhóm còn lại thu gọn'] },
  { id: 'entry', title: 'Sheet ghi · 1 chạm', q: 'demo&screen=entry', wire: true,
    desc: 'Nút + mở sheet. Lưới 8 thẻ: chạm một lần là lưu, sheet đóng, toast có Hoàn tác. "Sửa thẻ" ở đáy mở trang quản lý thẻ.',
    bullets: ['Chip nhóm / nguồn / ngày mở bộ chọn gốc của iOS ở đáy màn hình', 'Mặc định nguồn = nguồn hay dùng của nhóm đó', 'Chuyển Chia bill / Cho vay ngay trên đầu sheet'] },
  { id: 'entry-type', title: 'Gõ nhanh + gợi ý số tiền', q: 'demo&screen=entry-type&kb=1', wire: true,
    desc: 'Ô gõ nằm ở đáy sheet, sát bàn phím. Gõ "cafe 4": app hiểu nhóm, nguồn, và gợi ý số tiền ngay.',
    bullets: ['Chip đậm = con số sẽ lưu (4K)', 'Chấm nhỏ = số hay dùng của nhóm (45K)', 'Các bậc khác: ×10, ×100; gõ "1,5" gợi ý 1,5tr', 'Bàn phím mở: lưới, xem trước, gợi ý và ô gõ vẫn nằm gọn phía trên'] },
  { id: 'cards', title: 'Thẻ ghi nhanh · quản lý', q: 'demo&screen=cards', wire: true,
    desc: 'Chưa sửa lần nào thì lưới tự học từ lịch sử; sửa một lần là lưới dùng đúng danh sách của bạn.',
    bullets: ['Chạm dòng = sửa, thùng rác = xoá, Hoàn tác ngay tại dòng đó', 'Gợi ý "Hay ghi": tổ hợp lặp lại ≥ 2 lần, thêm bằng một chạm', 'Tối đa 8 thẻ để lưới luôn 2 hàng'] },
  { id: 'card-edit', title: 'Thẻ ghi nhanh · sửa', q: 'demo&screen=card-edit',
    desc: 'Tên, số tiền (có gợi ý), nhóm, nguồn. Gõ tên "cafe" là tự chọn nhóm Cà phê. Nguồn để "hay dùng" thì lấy nguồn gần nhất của nhóm.' },
  { id: 'entry-detail', title: 'Sheet ghi · Chi tiết', q: 'demo&screen=entry-detail',
    desc: 'Ô số tiền lớn nhập theo nghìn: gõ 35, đuôi ".000đ" hiện mờ ngay sau. Gợi ý số tiền theo nhóm đã chọn.',
    bullets: ['Nút lưu ghi rõ số tiền: "Lưu 35K"', 'Thiếu nhóm/số tiền: nhắc bằng một dòng, không chặn bằng hộp thoại'] },
  { id: 'bill', title: 'Chia bill', q: 'demo&screen=bill',
    desc: 'Chọn người từ danh sách hay gặp (hoặc gõ tên mới), bật/tắt "tính cả phần của tôi". Kết quả chia hiện trước khi lưu.',
    bullets: ['Phần của bạn vào chi tiêu, phần mỗi người vào Nợ', 'Làm tròn đến nghìn, phần lẻ tính vào phần của bạn'] },
  { id: 'loan', title: 'Cho vay', q: 'demo&screen=loan',
    desc: 'Chọn một người, nhập số tiền. Giải thích ngắn vì sao khoản vay tạm trừ vào số còn được tiêu.' },
  { id: 'debts', title: 'Tab Nợ', q: 'demo&screen=debts', wire: true,
    desc: 'Tổng đang chờ thu ở đầu. Mỗi người một thẻ: từng khoản có nút ✓, khoản ≥ 14 ngày gắn nhãn.',
    bullets: ['Vuốt thẻ sang phải = đã trả hết (có Hoàn tác)', '"Nhắc nợ" chép tin nhắn lịch sự để dán vào Zalo', 'Chạm vào một khoản: xoá nếu ghi nhầm, huỷ cả bill'] },
  { id: 'history', title: 'Lịch sử', q: 'demo&screen=history', wire: true,
    desc: 'Sổ ghi theo ngày, có giờ ghi kiểu nhật ký. Tìm không dấu: "ca phe" vẫn ra "Cà phê", tìm được cả "35K".',
    bullets: ['Vuốt trái = xoá (Hoàn tác trong toast)', 'Chạm = mở sheet Sửa', 'Xuất CSV tháng đang xem ở cuối danh sách'] },
  { id: 'edit', title: 'Sửa giao dịch', q: 'demo&screen=edit',
    desc: 'Cùng sheet Chi tiết, điền sẵn. Khoản thuộc bill có thêm "Huỷ cả bill".' },
  { id: 'report', title: 'Báo cáo cuối tháng', q: 'demo&screen=report',
    desc: 'Để dành được bao nhiêu so với mục tiêu, nhóm vượt nhiều nhất, tiền đi đâu. Hiện nút ở Tổng quan từ 3 ngày cuối tháng.' },
  { id: 'credit', title: 'Thẻ tín dụng', q: 'demo&screen=credit', wire: true,
    desc: 'Chạm ô Thẻ tín dụng ở Tổng quan. Mỗi thẻ tách bạch số đã chốt chờ tất toán (kèm hạn trả) và số đang tích lũy cho kỳ sau.',
    bullets: ['Ô Tổng quan: tổng phải trả kỳ tới, đếm ngược khi còn ≤ 5 ngày', 'Tiền khả dụng = số dư − dư nợ thẻ − để dành', 'Quẹt thẻ trừ ngân sách ngay ngày quẹt; tất toán không tính thêm vào chi tiêu'] },
  { id: 'credit-pay', title: 'Thẻ tín dụng · tất toán', q: 'demo&screen=credit&card=c_tcb&pay',
    desc: '"Đã tất toán kỳ này" mở phần chọn tài khoản trả. Xác nhận: trừ số dư tài khoản đó, phần đã chốt về 0đ, có Hoàn tác.' },
  { id: 'credit-form', title: 'Thẻ tín dụng · sửa thẻ', q: 'demo&screen=credit-form',
    desc: 'Ngày chốt tự gợi ý = ngày tất toán − (miễn lãi − 30); sửa tay nếu ngân hàng lệch, đã sửa tay thì không tự đổi.',
    bullets: ['Chọn nhanh 45 / 55 ngày hoặc Khác', 'Dòng gợi ý: quẹt hôm nay thì trả ngày nào, miễn lãi bao nhiêu ngày', 'Màu + viết tắt để nhận ra thẻ trong chip chọn'] },
  { id: 'entry-card', title: 'Sheet ghi · chọn thẻ', q: 'demo&screen=entry-type&typed=cafe%2035%20vib',
    desc: 'Nguồn là thẻ tín dụng: hàng chip các thẻ kèm số ngày miễn lãi nếu quẹt hôm nay. Gõ "thẻ" chung chung thì chọn thẻ miễn lãi lâu nhất.',
    bullets: ['Thẻ sắp chốt sao kê (≤ 2 ngày): cảnh báo cam, gợi ý thẻ khác', 'Gõ viết tắt ("vib") chọn đúng thẻ'] },
  { id: 'reminders', title: 'Nhắc hạn thẻ', q: 'demo&screen=reminders',
    desc: 'Bật quyền thông báo (PWA ở Màn hình chính, iOS 16.4+), gửi thử, xem các mốc gần nhất. Nhắc hiện khi mở app vào hoặc sau giờ hẹn.' },
  { id: 'settings', title: 'Cài đặt', q: 'demo&screen=settings', wire: true,
    desc: 'Mỗi dòng một giá trị tóm tắt. Chạm mở sheet sửa riêng phần đó; không còn form dài một trang.' },
  { id: 'set-budgets', title: 'Cài đặt · Ngân sách nhóm', q: 'demo&screen=set-budgets',
    desc: 'Sheet sửa có nút Lưu ở đáy, dòng tổng cho biết còn bao nhiêu chưa chia. Lưu xong có Hoàn tác.' },
  { id: 'login', title: 'Đăng nhập', q: 'demo=onboarding&screen=login',
    desc: 'Chỉ cần email: app gửi mã 6 số, không mật khẩu. Nút chính ở đáy, nói rõ dữ liệu nằm ở đâu.' },
  { id: 'login-expired', title: 'Đăng nhập lại (phiên hết hạn)', q: 'demo&screen=login-expired',
    desc: 'Nói lý do và số khoản đang chờ; "Để sau" cho dùng tiếp trên máy, dữ liệu không mất.' },
  { id: 'onboarding', title: 'Onboarding · bước 1/3', q: 'demo=onboarding&typed=21',
    desc: 'Ba bước: thu nhập, để dành, khoản cố định. Nhập theo triệu, có gợi ý. Nút chính luôn ở đáy.' },
  { id: 'onboarding-2', title: 'Onboarding · bước 2/3', q: 'demo=onboarding&step=1',
    desc: 'Tính ngay số được tiêu mỗi tháng và mỗi ngày để người dùng thấy ý nghĩa của con số.' },
  { id: 'onboarding-3', title: 'Onboarding · bước 3/3', q: 'demo=onboarding&step=2',
    desc: 'Chọn khoản cố định đúng với mình. Sau này mỗi đầu tháng chỉ cần một nút.' },
  { id: 'toast', title: 'Phản hồi khi lưu', q: 'demo&screen=toast',
    desc: 'Toast ngay trên thanh tab: "Đã ghi 35K · Cà phê · Hoàn tác". Số "Còn được tiêu" đếm về giá trị mới.' },
  { id: 'empty', title: 'Trạng thái trống', q: 'demo=empty',
    desc: 'Đầu tháng chưa ghi gì: vẫn có số được tiêu, nhắc thêm khoản cố định, lời mời ghi khoản đầu tiên.' },
  { id: 'offline', title: 'Ngoại tuyến / chờ đồng bộ', q: 'demo=offline',
    desc: 'Ghi vẫn chạy bình thường. Dải báo nói rõ số khoản đang chờ, không cảnh báo đáng sợ.' },
  { id: 'error', title: 'Lỗi đồng bộ', q: 'demo=error',
    desc: 'Nói lỗi cụ thể (phiên đăng nhập hết hạn), dữ liệu vẫn ở trên máy, nút Thử lại ngay tại chỗ.' },
  { id: 'over', title: 'Vượt ngân sách', q: 'demo=over',
    desc: 'Màu đỏ chỉ xuất hiện khi vượt. Câu chữ nêu hệ quả (đang lấy vào tiền để dành), không trách.' },
  { id: 'loading', title: 'Đang tải', q: 'demo=syncing',
    desc: 'Khung xương giữ đúng bố cục, không dùng vòng xoay.' },
];

const frame = (q, theme, label) => `<figure class="frame"><div class="phone"><div class="phone-screen">
  <iframe loading="lazy" title="${label}" src="${APP}?${q}&theme=${theme}"></iframe></div></div><figcaption>${label}</figcaption></figure>`;

export function renderScreens(root) {
  root.innerHTML = SCREENS.map((s) => `<article class="screen-row" id="m-${s.id}">
    <div><h3>${s.title}</h3><p>${s.desc}</p>${s.bullets ? `<ul>${s.bullets.map((b) => `<li>${b}</li>`).join('')}</ul>` : ''}</div>
    <div class="frames">
      ${s.wire ? frame(`${s.q}&wire=1`, 'light', 'Wireframe') : ''}
      ${frame(s.q, 'light', 'Sáng')}${frame(s.q, 'dark', 'Tối')}
    </div></article>`).join('');
}
