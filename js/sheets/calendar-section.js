// Phần lịch trong sheet Nhắc hạn thẻ: bật/tắt, trạng thái lần gửi gần nhất, cách sửa lỗi.
// Quản trị viên: Google Lịch của tài khoản chạy Apps Script. Người khác: link lịch đăng ký để thêm vào lịch của chính họ.
import { fmtDayMonth, isoDate } from '../core.js';
import { esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { isConfigured } from '../sync.js';
import { isAdmin } from '../auth.js';
import {
  calendarState, isCalendarBusy, enableCalendar, disableCalendar, syncCalendar, webcalUrl, renewIcsLink,
} from '../card-calendar.js';

let confirmingNew = false; // đang hỏi lại trước khi đổi link: lịch đã đăng ký trên mọi máy phải thêm lại

const hhmm = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const when = (t) => `${hhmm(t)} ${fmtDayMonth(isoDate(new Date(t)))}`;

/** Lỗi thường gặp kèm cách sửa ngay tại chỗ. */
function fixHTML(st) {
  if (st.code === 'calendar_auth') {
    return `<ol class="cal-fix"><li>Mở Google Sheet → <b>Tiện ích mở rộng → Apps Script</b>.</li>
      <li>Chọn hàm <b>setupCalendar</b> ở thanh trên, bấm <b>Chạy</b>, đồng ý cấp quyền Lịch.</li>
      <li><b>Triển khai → Quản lý → Sửa → Phiên bản mới</b>, rồi bấm Thử lại ở đây.</li></ol>`;
  }
  if (st.code === 'outdated' && !isAdmin()) return '';
  if (st.code === 'outdated') {
    return '<p class="cal-fix">Dán Code.gs mới vào Apps Script, chạy <b>setupCalendar</b> một lần, rồi Deploy phiên bản mới.</p>';
  }
  return '';
}

function statusHTML(st) {
  if (isCalendarBusy()) return `<p class="cal-status">Đang đồng bộ…</p>`;
  if (st.err) {
    return `<div class="credit-note">${icon('alert')}<span><b>${esc(st.err)}</b>${fixHTML(st)}</span></div>`;
  }
  if (st.at) {
    const n = st.n ? `${st.n} sự kiện sắp tới` : 'Không có hạn nào sắp tới';
    return `<p class="cal-status">${icon('check')}<span>${n} trong lịch “${esc(st.name || 'Hạn thẻ tín dụng')}” · ${when(st.at)}</span></p>`
      + (st.ics ? icsHTML(st.ics) : '');
  }
  return '';
}

/** Link lịch đăng ký: mở thẳng app Lịch, hoặc sao chép để dán vào Google Lịch. */
const icsHTML = (url) => `<div class="cal-actions">
    <a class="btn btn--primary" href="${esc(webcalUrl(url))}">${icon('calendar')}<span>Thêm vào Lịch iPhone</span></a>
    <button class="btn" type="button" data-act="cal-copy" data-url="${esc(url)}">Sao chép link</button></div>
    ${confirmingNew ? `<div role="group" aria-label="Xác nhận tạo link mới">
      <p class="group-note">Link cũ sẽ ngừng hoạt động. Bạn cần thêm lại lịch trên mọi máy và xoá lịch cũ.</p>
      <div class="cal-actions"><button class="btn" type="button" data-act="cal-new-cancel">Huỷ</button>
        <button class="btn btn--danger" type="button" data-act="cal-new-ok">Tạo link mới</button></div></div>`
    : `<p class="group-note">Link là của riêng bạn, đừng chia sẻ. Lỡ để lộ?
      <button class="link-btn" type="button" data-act="cal-new">Tạo link mới</button></p>`}`;

const guide = (title, body, open = false) => `<details class="more guide"${open ? ' open' : ''}><summary><span>${title}</span>${icon('chev-d')}</summary><div>${body}</div></details>`;
const ADMIN_GUIDE = guide('Xem lịch trên iPhone', `<p>Dùng app Google Lịch, hoặc:</p>
  <ol><li>Vào <b>Cài đặt → Lịch → Tài khoản</b>, thêm tài khoản Google.</li><li>Bật lịch “Hạn thẻ tín dụng”.</li></ol>
  <p>Lịch tự cập nhật mỗi khi bạn ghi chi hay tất toán.</p>`);
// Mở sẵn: bỏ qua bước này thì lịch đã đăng ký không nhắc gì cả
const ICS_GUIDE = guide('Bật nhắc trên iPhone', `<ol><li>Vào <b>Cài đặt → Lịch → Tài khoản → Lịch đã đăng ký → Hạn thẻ tín dụng</b>.</li>
    <li>Tắt <b>Xoá cảnh báo</b>.</li></ol><p>Lịch tự tải lại khoảng mỗi giờ.</p>`, true)
  + guide('Dùng với Google Lịch', `<ol><li>Chọn <b>Thêm lịch → Từ URL</b>, dán link.</li>
    <li>Trong cài đặt lịch “Hạn thẻ tín dụng”, đặt <b>thông báo mặc định</b> (Google bỏ qua nhắc có sẵn trong link).</li></ol><p>Có thể cập nhật chậm tới 1 ngày.</p>`);

export function calendarSectionHTML() {
  const st = calendarState();
  const admin = isAdmin();
  const busy = isCalendarBusy() ? ' disabled' : '';
  const actions = !isConfigured()
    ? '<p class="group-note">Cần đăng nhập trước.</p>'
    : st.on
      ? `<div class="cal-actions"><button class="btn" type="button" data-act="cal-sync"${busy}>${st.err ? 'Thử lại' : 'Đồng bộ lại'}</button>
          <button class="btn" type="button" data-act="cal-off"${busy}>Gỡ khỏi lịch</button></div>`
      : `<div class="cal-actions"><button class="btn btn--primary" type="button" data-act="cal-on"${busy}>${icon('calendar')}<span>${admin ? 'Thêm vào Google Lịch' : 'Tạo lịch nhắc hạn thẻ'}</span></button></div>`;
  return `<h3 class="rem-h">${admin ? 'Google Lịch' : 'Lịch trên điện thoại'}</h3>
    <div class="group-box cal-box">
      <p class="cal-lead">Nhắc đúng giờ ngày chốt và hạn trả, kể cả khi không mở app.</p>
      ${st.on ? statusHTML(st) : ''}
      ${actions}
    </div>
    ${!st.on ? '' : admin ? ADMIN_GUIDE : ICS_GUIDE}`;
}

/** @param {(focusSel?:string)=>void} redraw vẽ lại sheet chứa phần này */
export function initCalendarSection(redraw) {
  const after = async (p, ok, focus) => {
    redraw(); // hiện "Đang đồng bộ…"
    const done = await p;
    redraw(focus);
    if (done) toast(ok); else if (calendarState().err) toast(esc(calendarState().err));
  };
  onAct({
    'cal-on': () => after(enableCalendar(), isAdmin() ? 'Đã thêm hạn thẻ vào Google Lịch' : 'Đã tạo lịch. Bấm "Thêm vào Lịch iPhone" để đăng ký', '[data-act=cal-sync]'),
    'cal-copy': async (el) => {
      try { await navigator.clipboard.writeText(el.dataset.url); toast('Đã sao chép link lịch'); } catch { toast('Không sao chép được, hãy giữ vào nút "Thêm vào Lịch iPhone" để sao chép'); }
    },
    'cal-new': () => { confirmingNew = true; redraw('[data-act=cal-new-cancel]'); },
    'cal-new-cancel': () => { confirmingNew = false; redraw('[data-act=cal-new]'); },
    'cal-new-ok': async () => {
      confirmingNew = false;
      const p = renewIcsLink();
      redraw();
      const err = await p;
      redraw('[data-act=cal-new]');
      toast(err ? `Chưa đổi được link: ${esc(err)}` : 'Đã tạo link mới. Hãy thêm lại lịch trên các máy');
    },
    'cal-sync': () => after(syncCalendar({ force: true }), isAdmin() ? 'Đã đồng bộ Google Lịch' : 'Đã cập nhật lịch', '[data-act=cal-sync]'),
    'cal-off': async () => {
      confirmingNew = false;
      const removed = await disableCalendar();
      redraw('[data-act=cal-on]');
      toast(removed ? 'Đã gỡ các hạn sắp tới khỏi lịch' : 'Đã tắt; chưa gỡ được sự kiện cũ (không kết nối được)');
    },
  });
}
