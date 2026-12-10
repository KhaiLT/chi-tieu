// Sự kiện Google Lịch cho hạn thẻ (hàm thuần). Máy tính sẵn danh sách rồi gửi cả danh sách cho Apps Script,
// nên Apps Script không cần biết cách tính kỳ sao kê. Mỗi sự kiện có khoá cố định theo thẻ + ngày,
// để lần gửi sau sửa đúng sự kiện cũ (ví dụ số tiền "tạm tính" thành số đã chốt) thay vì tạo trùng.
import { fmtVND, fmtShort, fmtDayMonth } from './format.js';
import { atTime } from './calc-card-reminders.js';

const MIN = 60e3;
/** Nhắc của Google Lịch tính bằng phút trước giờ sự kiện. */
const CLOSE_REMIND = [2 * 24 * 60]; // sự kiện 9:00 ngày chốt → nhắc 9:00 hai ngày trước
const DUE_REMIND = [0, 3 * 24 * 60 - 30]; // sự kiện 8:30 ngày hạn → nhắc 8:30 hôm đó và 9:00 ba ngày trước

function event(key, title, iso, hhmm, desc, rem) {
  const start = atTime(iso, hhmm).getTime();
  return { key, title, start, end: start + 15 * MIN, desc, rem };
}

/**
 * Sự kiện sắp tới của mọi thẻ: ngày chốt kỳ đang tích lũy, hạn của kỳ đã chốt chưa trả,
 * và hạn của kỳ đang tích lũy (số tạm tính, tự sửa khi kỳ chốt).
 * @param {object[]} statuses kết quả cardStatus của từng thẻ
 * @param {Date} now bỏ sự kiện đã qua
 * @param {string} appUrl địa chỉ app, để chạm link trong sự kiện mở thẳng phần tất toán
 */
export function calendarEvents(statuses, now, appUrl = '') {
  const out = [];
  for (const s of statuses) {
    const { card } = s;
    const link = appUrl ? `\n\nMở app: ${appUrl}#the-tin-dung/${encodeURIComponent(card.id)}/tra` : '';
    if (s.accumulating > 0) {
      out.push(event(`${card.id}:close:${s.nextClose}`, `Chốt sao kê ${card.ten}`, s.nextClose, '09:00',
        `Kỳ này đang tích lũy ${fmtVND(s.accumulating)}. Khoản quẹt sau ngày chốt sang kỳ sau, được miễn lãi lâu hơn.${link}`,
        CLOSE_REMIND));
    }
    if (s.pending > 0 && s.currentDue) {
      out.push(event(`${card.id}:due:${s.currentDue}`, `Tất toán ${card.ten}: ${fmtShort(s.pending)}`, s.currentDue, '08:30',
        `Hạn tất toán ${fmtDayMonth(s.currentDue)}: cần trả ${fmtVND(s.pending)} (kỳ chốt ${fmtDayMonth(s.lastClose)}).${link}`,
        DUE_REMIND));
    }
    if (s.accumulating > 0 && s.nextDue !== s.currentDue) {
      out.push(event(`${card.id}:due:${s.nextDue}`, `Tất toán ${card.ten}: ~${fmtShort(s.accumulating)} (tạm tính)`, s.nextDue, '08:30',
        `Số tạm tính tới hôm nay. Kỳ chốt ${fmtDayMonth(s.nextClose)}; sau ngày chốt mở app một lần để lịch cập nhật số chính xác.${link}`,
        DUE_REMIND));
    }
  }
  return out.filter((e) => e.end > now.getTime()).sort((a, b) => a.start - b.start || a.key.localeCompare(b.key));
}

/** Băm ngắn để biết danh sách có đổi so với lần gửi trước không. */
export function hashEvents(events) {
  const s = JSON.stringify(events);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${events.length}:${h.toString(36)}`;
}
