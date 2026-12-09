// Gợi ý số tiền khi đang nhập (hàm thuần, không đụng DOM).
// Gõ "35" → 35K · 350K · 3,5tr; kèm số tiền hay dùng của nhóm đang chọn, khớp theo phần đã gõ.
import { addDays, todayISO, fmtShort } from './core.js';

const MIN = 1000;
const MAX = 2e9;
const MAX_ALT = 100e6; // cách hiểu khác (×10, ×100) không vượt 100tr, tránh gợi ý vô lý như 900tr

/**
 * Đọc chữ trong ô số tiền theo đúng quy tắc của câu gõ nhanh (parseAmountToken), để ô số tiền,
 * gợi ý và câu gõ nhanh luôn lưu cùng một con số:
 *   số dưới 1000 tính theo đơn vị của ô ("35" → 35.000đ khi ô tính theo nghìn),
 *   từ 1000 trở lên là đồng ("200000" → 200.000đ), có dấu ngăn nghìn cũng là đồng ("1.500.000").
 * @returns {{value:number, raw:string, kind:'unit'|'decimal'|'dong'}|null}
 *   kind: 'unit' = số nguyên theo đơn vị ô, 'decimal' = số lẻ theo đơn vị ô, 'dong' = đúng số đồng đã gõ
 */
export function parseAmountInput(str, unit = 1000) {
  const raw = String(str ?? '').trim();
  let n; let kind;
  if (/^\d+$/.test(raw)) { n = Number(raw); kind = 'unit'; }
  else if (/^\d{1,3}(?:[.,]\d{3})+$/.test(raw)) { n = Number(raw.replace(/[.,]/g, '')); kind = 'dong'; }
  else if (/^\d+[.,]\d+$/.test(raw)) { n = parseFloat(raw.replace(',', '.')); kind = 'decimal'; }
  else return null;
  if (kind !== 'dong' && n >= 1000) kind = 'dong';
  const value = Math.round(kind === 'dong' ? n : n * unit);
  return value > 0 ? { value, raw, kind } : null;
}

const withDots = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Chữ hiện trong ô cho một số tiền (đồng) sao cho đọc lại ra đúng số đó: 35000 → "35", 1500 → "1,5", 2tr → "2.000.000". */
export function amountInputText(value, unit = 1000) {
  const v = Math.round(Number(value) || 0);
  if (v <= 0) return '';
  const q = v / unit;
  // Hơn 2 chữ số lẻ thì dễ bị đọc nhầm thành dấu ngăn nghìn ("1,234"): viết đủ số đồng.
  // Dưới 1000đ thì không viết đủ được (số trần dưới 1000 bị nhân đơn vị), nên luôn dùng số lẻ.
  if (v < 1000 || (q < 1000 && Math.abs(Math.round(q * 100) - q * 100) < 1e-6)) return String(q).replace('.', ',');
  return withDots(v);
}

/** Số tiền dùng nhiều nhất (theo nhóm nếu có) trong 90 ngày, bỏ khoản cố định. */
export function frequentAmounts(tx, nhom = null, today = todayISO(), limit = 6) {
  const since = addDays(today, -90);
  const count = new Map();
  for (const r of tx || []) {
    if (r.co_dinh || !(r.so_tien > 0) || r.ngay < since || r.ngay > today) continue;
    if (nhom && r.nhom !== nhom) continue;
    count.set(r.so_tien, (count.get(r.so_tien) || 0) + 1);
  }
  return [...count].filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, limit).map(([v]) => v);
}

/**
 * @param {string} typed phần số đang gõ
 * @param {{tx?:object[], nhom?:string|null, unit?:number, today?:string, limit?:number}} ctx
 *   unit: đơn vị khi gõ số trần (1000 = nhập theo nghìn, như ô số tiền và câu gõ nhanh)
 * @returns {{value:number, learned:boolean, primary:boolean}[]}
 *   primary = cách hiểu mặc định (đúng con số sẽ được lưu nếu không chọn gợi ý)
 */
export function amountSuggestions(typed, { tx = [], nhom = null, unit = 1000, today = todayISO(), limit = 4 } = {}) {
  const t = parseAmountInput(typed, unit);
  const freq = frequentAmounts(tx, nhom, today);
  if (!t) return freq.slice(0, limit).map((value) => ({ value, learned: true, primary: false }));

  const out = [];
  const add = (v, learned, primary = false) => {
    const value = Math.round(v);
    if (value < MIN || value > MAX || out.some((o) => o.value === value)) return;
    out.push({ value, learned, primary });
  };
  add(t.value, freq.includes(t.value), true);
  // Số hay dùng bắt đầu bằng phần đã gõ: gõ "4" → 45K nếu hay uống 45K.
  if (t.kind === 'unit') {
    freq.filter((v) => v % unit === 0 && String(v / unit).startsWith(t.raw)).slice(0, 2)
      .forEach((v) => add(v, true));
  }
  // Cách hiểu khác: số nguyên ×10, ×100; số lẻ ("1,5") gần như luôn là triệu nên ×1000 đứng trước;
  // số trần từ 1000 trở lên ("2000") có thể là đang gõ theo nghìn.
  const alts = { unit: [10, 100], decimal: [1000, 10, 100], dong: /^\d+$/.test(t.raw) ? [unit] : [] }[t.kind];
  alts.map((f) => t.value * f).filter((v) => v <= MAX_ALT)
    .forEach((v) => add(v, freq.includes(Math.round(v))));
  return out.slice(0, limit);
}

/** Viết lại số tiền thành token rõ đơn vị để parseQuick đọc đúng: 350000 → "350k", 3500000 → "3,5tr". */
export function amountToken(v) {
  if (v >= 1e6 && (v % 1e5 === 0)) return fmtShort(v);
  if (v % 1000 === 0) return `${v / 1000}k`;
  return `${v}đ`;
}

/** Vị trí token số trần cuối cùng trong câu gõ nhanh (để gợi ý & thay thế). */
export function lastBareNumber(text) {
  const re = /(^|\s)(\d+(?:[.,]\d+)?)(?=\s|$)/g;
  let m; let found = null;
  while ((m = re.exec(text))) found = { raw: m[2], start: m.index + m[1].length, end: m.index + m[0].length };
  return found;
}
