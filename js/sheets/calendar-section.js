// Phần "Google Lịch" trong sheet Nhắc hạn thẻ: bật/tắt đồng bộ, trạng thái lần gửi gần nhất, cách cấp quyền.
import { fmtDayMonth, isoDate } from '../core.js';
import { esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { isConfigured } from '../sync.js';
import { isAdmin } from '../auth.js';
import {
  calendarState, isCalendarBusy, enableCalendar, disableCalendar, syncCalendar,
} from '../card-calendar.js';

const hhmm = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const when = (t) => `${hhmm(t)} ${fmtDayMonth(isoDate(new Date(t)))}`;

/** Lỗi thường gặp kèm cách sửa ngay tại chỗ. */
function fixHTML(st) {
  if (st.code === 'calendar_auth') {
    return `<ol class="cal-fix"><li>Mở Google Sheet → <b>Tiện ích mở rộng → Apps Script</b>.</li>
      <li>Chọn hàm <b>setupCalendar</b> ở thanh trên, bấm <b>Chạy</b>, đồng ý cấp quyền Lịch.</li>
      <li><b>Triển khai → Quản lý → Sửa → Phiên bản mới</b>, rồi bấm Thử lại ở đây.</li></ol>`;
  }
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
    return `<p class="cal-status">${icon('check')}<span>${n} trong lịch “${esc(st.name || 'Hạn thẻ tín dụng')}” · ${when(st.at)}</span></p>`;
  }
  return '';
}

export function calendarSectionHTML() {
  const st = calendarState();
  const busy = isCalendarBusy() ? ' disabled' : '';
  const actions = !isConfigured()
    ? '<p class="group-note">Cần đăng nhập trước.</p>'
    : !isAdmin()
      ? '<p class="group-note">Hiện chỉ tài khoản quản trị viên thêm được vào Google Lịch. Nhắc bằng thông báo trên máy ở trên vẫn dùng được.</p>'
      : st.on
      ? `<div class="cal-actions"><button class="btn" type="button" data-act="cal-sync"${busy}>${st.err ? 'Thử lại' : 'Đồng bộ lại'}</button>
          <button class="btn" type="button" data-act="cal-off"${busy}>Gỡ khỏi lịch</button></div>`
      : `<div class="cal-actions"><button class="btn btn--primary" type="button" data-act="cal-on"${busy}>${icon('calendar')}<span>Thêm vào Google Lịch</span></button></div>`;
  return `<h3 class="rem-h">Google Lịch</h3>
    <div class="group-box cal-box">
      <p class="cal-lead">Ngày chốt và hạn tất toán (kèm số tiền) vào lịch riêng <b>Hạn thẻ tín dụng</b>. Google Lịch tự nhắc đúng giờ kể cả khi không mở app.</p>
      ${st.on ? statusHTML(st) : ''}
      ${actions}
    </div>
    <p class="group-note">Trên iPhone: dùng app Google Lịch, hoặc thêm tài khoản Google ở <b>Cài đặt → Lịch → Tài khoản</b> và bật lịch “Hạn thẻ tín dụng”. App tự cập nhật lịch mỗi khi bạn ghi chi hay tất toán.</p>`;
}

/** @param {(focusSel?:string)=>void} redraw vẽ lại sheet chứa phần này */
export function initCalendarSection(redraw) {
  const after = async (p, ok, focus) => {
    redraw(); // hiện "Đang đồng bộ…"
    const done = await p;
    redraw(focus);
    if (done) toast(ok); else if (calendarState().err) toast(calendarState().err);
  };
  onAct({
    'cal-on': () => after(enableCalendar(), 'Đã thêm hạn thẻ vào Google Lịch', '[data-act=cal-sync]'),
    'cal-sync': () => after(syncCalendar({ force: true }), 'Đã đồng bộ Google Lịch', '[data-act=cal-sync]'),
    'cal-off': async () => {
      const removed = await disableCalendar();
      redraw('[data-act=cal-on]');
      toast(removed ? 'Đã gỡ các hạn sắp tới khỏi Google Lịch' : 'Đã tắt; chưa gỡ được sự kiện cũ (không kết nối được)');
    },
  });
}
