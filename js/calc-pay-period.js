// Kỳ tính chi tiêu: tháng dương lịch, hoặc kỳ lương (từ ngày nhận lương tới hôm trước kỳ lương sau). Hàm thuần.
// Mỗi kỳ gọi theo tháng bắt đầu: ngày lương 10 thì kỳ "2026-12" là 10/12 – 9/1.
import { monthOf, addMonths, addDays, daysInMonth, daysBetween } from './format.js';

/** Ngày nhận lương trong cài đặt (1–31); không đặt / sai → 1, tức tính theo tháng dương lịch. */
export function paydayOf(settings = {}) {
  const n = Math.round(Number(settings.ngay_luong));
  return n >= 1 && n <= 31 ? n : 1;
}

/** Ngày `d` của tháng `ym`; tháng ngắn hơn thì lấy ngày cuối tháng (lương ngày 31 → 28/2). */
const dayOf = (ym, d) => `${ym}-${String(Math.min(d, daysInMonth(ym))).padStart(2, '0')}`;

/** Khoảng ngày của kỳ `ym`: { ym, start, end, days, cycle } (start/end tính cả hai đầu). */
export function periodRange(ym, payday = 1) {
  if (payday <= 1) return { ym, start: `${ym}-01`, end: dayOf(ym, 31), days: daysInMonth(ym), cycle: false };
  const start = dayOf(ym, payday);
  const end = addDays(dayOf(addMonths(ym, 1), payday), -1);
  return { ym, start, end, days: daysBetween(start, end) + 1, cycle: true };
}

/** Kỳ chứa ngày `iso`. */
export function periodOf(iso, payday = 1) {
  const ym = monthOf(iso);
  return iso >= periodRange(ym, payday).start ? ym : addMonths(ym, -1);
}

/**
 * Ngày trả `day` (1–31) trong kỳ p: từ ngày lương trở đi thuộc tháng đầu kỳ, trước ngày lương thuộc tháng sau; tháng ngắn thì
 * lấy ngày cuối tháng. So với ngày lương đã đặt, không so với ngày đầu kỳ: lương 31 thì kỳ tháng 2 bắt đầu 28/2, khoản
 * ngày 30 vẫn là 30/3; nếu tính là 28/2 thì trùng tháng với kỳ trước và bị coi là đã thêm.
 */
export function dueDateIn(p, day, payday = Number(p.start.slice(8))) {
  const ym = p.start.slice(0, 7);
  const due = dayOf(day >= payday ? ym : addMonths(ym, 1), day);
  return due > p.end ? p.end : due;
}

export const inPeriod = (rows, p) => rows.filter((r) => r.ngay >= p.start && r.ngay <= p.end);

/** Ngày thứ mấy của kỳ (ngày đầu kỳ = 1). */
export const dayOfPeriod = (p, iso) => daysBetween(p.start, iso) + 1;

/*
 * Lương thực nhận từng kỳ (cài đặt thu_nhap_ky): mỗi dòng "yyyy-mm | số tiền". Kỳ không có dòng → thu nhập mặc định.
 * Khoá yyyy-mm dùng chung cho tháng ym và kỳ lương ym: lương nhận ngày P tháng ym thuộc cả hai cách xem.
 */
const MAX_INCOME_ROWS = 36; // giữ 3 năm gần nhất, ô Sheet có giới hạn độ dài

export function periodIncomes(settings = {}) {
  const out = new Map();
  String(settings.thu_nhap_ky || '').split('\n').forEach((line) => {
    const [ym, v] = line.split('|').map((s) => s.trim());
    const n = Math.round(Number(String(v || '').replace(/[^\d]/g, '')));
    if (/^\d{4}-\d{2}$/.test(ym) && v && Number.isFinite(n)) out.set(ym, n);
  });
  return out;
}

/** Thu nhập của kỳ `ym`: lương thực nhận nếu đã nhập, không thì thu nhập mặc định. */
export function incomeFor(settings = {}, ym = '') {
  const m = periodIncomes(settings);
  return m.has(ym) ? m.get(ym) : Number(settings.thu_nhap) || 0;
}

/** Văn bản cài đặt mới sau khi đặt (amount là số) hoặc bỏ (null) lương của kỳ `ym`. */
export function withPeriodIncome(settings, ym, amount) {
  const m = periodIncomes(settings);
  if (amount === null || amount === undefined) m.delete(ym); else m.set(ym, Math.max(0, Math.round(amount)));
  return [...m].sort((a, b) => b[0].localeCompare(a[0])).slice(0, MAX_INCOME_ROWS)
    .reverse().map(([k, v]) => `${k} | ${v}`).join('\n');
}
