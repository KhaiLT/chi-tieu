// Sheet "Nhắc hạn thẻ": bật quyền thông báo, hướng dẫn thêm ra Màn hình chính, gửi thử, các mốc sắp tới,
// và đồng bộ Google Lịch (nhắc đúng giờ kể cả khi không mở app).
import { fmtDayMonth, isoDate } from '../core.js';
import { $, esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, sheetBody } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import {
  reminderSupport, enableReminders, disableReminders, testReminder, upcomingMilestones,
} from '../card-reminders.js';
import { calendarSectionHTML, initCalendarSection } from './calendar-section.js';

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function stateHTML(s) {
  if (s.ios && !s.standalone) {
    return `<div class="credit-note">${icon('info')}<span>Thêm app ra Màn hình chính trước: trong Safari bấm <b>Chia sẻ</b> → <b>Thêm vào MH chính</b>, rồi mở app từ biểu tượng (cần iOS 16.4 trở lên).</span></div>`;
  }
  if (!s.api) return `<div class="credit-note">${icon('info')}<span>Trình duyệt này không hỗ trợ thông báo.</span></div>`;
  if (s.permission === 'denied') {
    return `<div class="credit-note">${icon('alert')}<span>Thông báo đang bị chặn. Mở <b>Cài đặt iPhone → Thông báo → Chi tiêu</b> và bật Cho phép.</span></div>`;
  }
  return '';
}

function bodyHTML() {
  const s = reminderSupport();
  const list = upcomingMilestones();
  const rows = list.map((m) => `<li><span class="rem-when">${fmtDayMonth(isoDate(m.at))} · ${hhmm(m.at)}</span><span>${esc(m.title)}</span></li>`).join('');
  const canAsk = s.api && s.permission !== 'denied';
  return `<div class="sheet-head"><h2 id="sheet-title">Nhắc hạn thẻ</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    ${stateHTML(s)}
    <div class="group-box rem-steps">
      <p><b>2 ngày trước ngày chốt</b>9:00</p>
      <p><b>3 ngày trước hạn tất toán</b>9:00</p>
      <p><b>Đúng ngày tất toán</b>8:30</p>
    </div>
    <p class="group-note">iPhone không cho web chạy nền: nhắc hiện khi bạn mở app vào hoặc sau giờ hẹn. Muốn nhắc đúng giờ, bật thêm Google Lịch bên dưới.</p>
    ${rows ? `<h3 class="rem-h">Mốc gần nhất</h3><ul class="rem-list">${rows}</ul>` : ''}
    ${calendarSectionHTML()}
    <div class="sheet-foot">
      ${s.on ? '<button class="btn" type="button" data-act="rem-off">Tắt nhắc</button>' : ''}
      ${s.permission === 'granted' ? '<button class="btn" type="button" data-act="rem-test">Gửi thử</button>' : ''}
      ${s.on ? '' : `<button class="btn btn--primary btn--lg" type="button" data-act="rem-on"${canAsk ? '' : ' disabled'}>Cho phép nhắc hạn thẻ</button>`}
    </div>`;
}

const redraw = (focusSel) => {
  const y = sheetBody().scrollTop;
  sheetBody().innerHTML = bodyHTML();
  sheetBody().scrollTop = y;
  if (focusSel) $(focusSel)?.focus({ preventScroll: true });
};

export const openReminders = () => openSheet(bodyHTML(), { size: 'tall', label: 'Nhắc hạn thẻ' });

export function initReminders() {
  initCalendarSection(redraw);
  onAct({
    'open-reminders': openReminders,
    'rem-on': async () => {
      const p = await enableReminders();
      redraw('[data-act=rem-test]');
      toast(p === 'granted' ? 'Đã bật nhắc hạn thẻ' : 'Chưa được cấp quyền thông báo');
    },
    'rem-off': () => { disableReminders(); redraw('[data-act=rem-on]'); toast('Đã tắt nhắc hạn thẻ'); },
    'rem-test': async () => {
      try { await testReminder(); toast('Đã gửi thông báo thử'); } catch { toast('Không gửi được thông báo thử'); }
    },
  });
}
