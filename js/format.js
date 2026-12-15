// Định dạng tiền, ngày và các tiện ích nhỏ dùng chung.

/** 1250000 → "1.250.000đ" */
export function fmtVND(n) {
  const v = Math.round(Number(n) || 0);
  const s = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '−' : '') + s + 'đ';
}

/** Dạng rút gọn: 13900000 → "13,9tr", 450000 → "450K", 0 → "0" */
export function fmtShort(n) {
  const v = Math.round(Number(n) || 0);
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  if (a >= 1e6) {
    const tr = Math.round(a / 1e5) / 10;
    return sign + String(tr).replace('.', ',') + 'tr';
  }
  if (a >= 1000) return sign + Math.round(a / 1000) + 'K';
  return sign + a;
}

/** Ô nhập theo nghìn: "35" → 35000; rỗng/không hợp lệ → 0 */
export function parseThousands(str) {
  const clean = String(str || '').replace(/[^\d,.]/g, '').replace(',', '.');
  const v = parseFloat(clean);
  return Number.isFinite(v) && v > 0 ? Math.round(v * 1000) : 0;
}

/** Ngày địa phương dạng yyyy-mm-dd */
export function isoDate(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const todayISO = () => isoDate(new Date());
/** Tổng cột so_tien của các dòng (giao dịch, công nợ, tất toán). */
export const sumAmount = (rows) => rows.reduce((s, r) => s + (Number(r.so_tien) || 0), 0);
export const monthOf = (iso) => String(iso || '').slice(0, 7);

export function parseISO(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return isoDate(d).slice(0, 7);
}

export function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function daysBetween(fromISO, toISO) {
  return Math.round((parseISO(toISO) - parseISO(fromISO)) / 86400000);
}

/** "2026-12-09" → "9/12" */
export function fmtDayMonth(iso) {
  const d = parseISO(iso);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

/** "2026-12-09" → "Thứ Tư, 09/12" (hoặc "Hôm nay"/"Hôm qua") */
export function fmtDayHeader(iso, today = todayISO()) {
  if (iso === today) return 'Hôm nay';
  if (iso === addDays(today, -1)) return 'Hôm qua';
  const d = parseISO(iso);
  const p = (x) => String(x).padStart(2, '0');
  return `${WEEKDAYS[d.getDay()]}, ${p(d.getDate())}/${p(d.getMonth() + 1)}`;
}

/** "2026-12" → "Tháng 12/2026" */
export function fmtMonth(ym) {
  const [y, m] = ym.split('-');
  return `Tháng ${Number(m)}/${y}`;
}

export function uid(prefix) {
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/** Bỏ dấu tiếng Việt, chữ thường */
export function stripAccents(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}

export const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
