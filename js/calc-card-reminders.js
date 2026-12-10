// Mốc nhắc thẻ tín dụng (hàm thuần): trước ngày chốt 2 ngày, trước hạn tất toán 3 ngày, đúng ngày tất toán.
// Mỗi mốc có khoá riêng theo thẻ + kỳ, nên nhắc đúng một lần dù mở app nhiều lần.
import { addDays, fmtVND, parseISO } from './format.js';

const ddmm = (iso) => { const d = parseISO(iso); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };

/** "2026-12-08" + "09:00" → Date giờ địa phương */
export function atTime(iso, hhmm) {
  const d = parseISO(iso);
  const [h, m] = hhmm.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

/**
 * Các mốc của một thẻ trong kỳ hiện tại.
 * @returns {{key:string, at:Date, until:Date, title:string, body:string, cardId:string, kind:string}[]}
 */
export function cardMilestones(s) {
  const { card } = s;
  const out = [];
  if (s.accumulating > 0) {
    out.push({
      kind: 'close', key: `close:${card.id}:${s.nextClose}`,
      at: atTime(addDays(s.nextClose, -2), '09:00'), until: atTime(addDays(s.nextClose, 1), '00:00'),
      title: `${card.ten} sắp chốt sao kê`,
      body: `Thẻ ${card.ten} sắp chốt sao kê ngày ${ddmm(s.nextClose)}. Dư nợ hiện tại: ${fmtVND(s.accumulating)}.`,
    });
  }
  const due = s.currentDue; // hạn của kỳ chốt gần nhất (kể cả khi còn kỳ cũ quá hạn chưa bấm tất toán)
  if (s.pending > 0 && due) {
    out.push({
      kind: 'due3', key: `due3:${card.id}:${due}`,
      at: atTime(addDays(due, -3), '09:00'), until: atTime(due, '08:30'),
      title: `Sắp đến hạn tất toán ${card.ten}`,
      body: `Sắp đến hạn tất toán ${card.ten} vào ${ddmm(due)}. Cần chuẩn bị ${fmtVND(s.pending)} trong tài khoản.`,
    }, {
      kind: 'due0', key: `due0:${card.id}:${due}`,
      at: atTime(due, '08:30'), until: atTime(addDays(due, 1), '00:00'),
      title: `Hôm nay là hạn tất toán ${card.ten}`,
      body: `Hôm nay là hạn tất toán ${card.ten}: ${fmtVND(s.pending)}. Bấm để xác nhận đã thanh toán.`,
    });
  }
  return out.map((m) => ({ ...m, cardId: card.id }));
}

/** Mốc đã tới giờ, còn trong hạn và chưa nhắc. */
export const dueMilestones = (list, now, sent) => list.filter((m) => m.at <= now && now < m.until && !sent.has(m.key));

/** Mốc sắp tới gần nhất (để hẹn giờ khi app đang mở). */
export const nextMilestone = (list, now) => list.filter((m) => m.at > now).sort((a, b) => a.at - b.at)[0] || null;
