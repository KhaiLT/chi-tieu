// Thói quen ghi chép: chuỗi ngày, nút nhanh tự học, nguồn tiền hay dùng.
import { addDays, todayISO } from './format.js';
import { DEFAULT_QUICK } from './defaults.js';

/** Thời điểm tạo theo giờ máy, dạng "yyyy-mm-dd HH:MM:SS" (sắp xếp được như chuỗi). */
export function nowStamp(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} `
    + `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

const recordDay = (r) => String(r.tao_luc || r.ngay || '').slice(0, 10);

/** Chuỗi ngày ghi liên tục (tính theo ngày bấm ghi, bỏ qua khoản cố định). */
export function streakInfo({ tx, debts }, today = todayISO()) {
  const days = new Set();
  tx.forEach((r) => { if (!r.co_dinh) days.add(recordDay(r)); });
  debts.forEach((r) => days.add(recordDay(r)));
  const loggedToday = days.has(today);
  let cursor = loggedToday ? today : addDays(today, -1);
  let count = 0;
  while (days.has(cursor)) { count++; cursor = addDays(cursor, -1); }
  return { count, loggedToday };
}

const comboKey = (r) => `${r.nhom}|${r.so_tien}|${String(r.ghi_chu || '').trim().toLowerCase()}`;

/**
 * Lưới nút nhanh: tổ hợp (nhóm + số tiền + ghi chú) lặp ≥ 2 lần trong 60 ngày
 * được đẩy lên đầu, phần còn lại lấy từ danh sách mặc định.
 */
export function quickButtons({ tx }, categories, today = todayISO(), size = 8) {
  const since = addDays(today, -60);
  const counts = new Map();
  tx.forEach((r) => {
    // "<người> trả hộ" đi kèm một khoản nợ: thẻ 1 chạm sẽ ghi thành chi thường, mất khoản nợ
    if (r.co_dinh || r.nhom_bill || / trả hộ$/.test(r.nguon || '') || r.ngay < since || r.ngay > today) return;
    const k = comboKey(r);
    const c = counts.get(k) || { n: 0, last: '', row: r };
    c.n++;
    if (String(r.tao_luc) >= c.last) { c.last = String(r.tao_luc); c.row = r; }
    counts.set(k, c);
  });
  const learned = [...counts.values()]
    .filter((c) => c.n >= 2)
    .sort((a, b) => b.n - a.n || b.last.localeCompare(a.last))
    .map((c) => ({ ghi_chu: c.row.ghi_chu || '', so_tien: c.row.so_tien, nhom: c.row.nhom, learned: true }));

  const out = [];
  const seen = new Set();
  for (const b of [...learned, ...DEFAULT_QUICK]) {
    const k = comboKey(b);
    if (seen.has(k) || !categories.includes(b.nhom)) continue;
    seen.add(k); out.push(b);
    if (out.length === size) break;
  }
  return out;
}

/** Nguồn tiền dùng gần nhất cho một nhóm; không có thì trả về nguồn mặc định. */
export function lastSourceFor({ tx }, nhom, sources) {
  let best = null;
  tx.forEach((r) => {
    if (r.nhom !== nhom || r.co_dinh || !sources.includes(r.nguon)) return;
    if (!best || String(r.tao_luc) > String(best.tao_luc)) best = r;
  });
  return best ? best.nguon : sources[0];
}
