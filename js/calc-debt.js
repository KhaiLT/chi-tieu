// Chia bill, công nợ, tin nhắn nhắc nợ (hàm thuần).
import { fmtVND, fmtDayMonth, daysBetween, todayISO } from './format.js';

/**
 * Chia đều, làm tròn đến nghìn; phần lẻ do làm tròn tính vào phần của tôi.
 * @returns {{n:number, per:number, mine:number, collect:number}|null}
 */
export function splitBill(total, peopleCount, includeMe) {
  if (!(total > 0) || !(peopleCount > 0)) return null;
  const n = peopleCount + (includeMe ? 1 : 0);
  let per = Math.round(total / n / 1000) * 1000;
  // Không để tổng phần người khác vượt hoá đơn (khi không tính tôi, hoặc bill rất nhỏ).
  if (!includeMe || per * peopleCount > total) per = Math.floor(total / n / 1000) * 1000;
  if (per <= 0) return null; // bill quá nhỏ để chia theo nghìn
  const collect = per * peopleCount;
  return { n, per, mine: total - collect, collect };
}

/** "An, Bình ,, an" → ["An", "Bình"] (bỏ trùng, không phân biệt hoa thường). */
export function parseNames(str) {
  const seen = new Set();
  return String(str || '').split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter((s) => {
    const k = s.toLowerCase();
    if (!s || seen.has(k)) return false;
    seen.add(k); return true;
  });
}

/** Những người từng ghi nợ, người hay gặp đứng trước. */
export function knownPeople(debts) {
  const m = new Map();
  debts.forEach((d) => {
    const k = String(d.nguoi || '').trim().toLowerCase();
    if (!k) return;
    const e = m.get(k) || { name: d.nguoi.trim(), n: 0, last: '' };
    e.n++;
    if (String(d.tao_luc) > e.last) e.last = String(d.tao_luc);
    m.set(k, e);
  });
  return [...m.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last)).map((e) => e.name);
}

/** Gom khoản chưa trả theo người, người nợ nhiều nhất đứng trước. */
export function debtorGroups(debts, today = todayISO()) {
  const m = new Map();
  debts.filter((d) => !d.da_tra).forEach((d) => {
    const k = String(d.nguoi || '').trim().toLowerCase();
    const g = m.get(k) || { nguoi: String(d.nguoi || '').trim(), total: 0, items: [] };
    g.total += d.so_tien;
    g.items.push({ ...d, age: daysBetween(d.ngay, today) });
    m.set(k, g);
  });
  return [...m.values()]
    .map((g) => ({ ...g, items: g.items.sort((a, b) => a.ngay.localeCompare(b.ngay)) }))
    .sort((a, b) => b.total - a.total);
}

export function recentlyPaid(debts, limit = 20) {
  return debts.filter((d) => d.da_tra)
    .sort((a, b) => String(b.ngay_tra || '').localeCompare(String(a.ngay_tra || ''))
      || String(b.tao_luc).localeCompare(String(a.tao_luc)))
    .slice(0, limit);
}

export const debtKindLabel = (loai) => (loai === 'cho_vay' ? 'Cho vay' : 'Chia bill');

function debtPhrase(d) {
  const base = d.loai === 'cho_vay' ? 'tiền vay' : 'tiền ăn';
  const note = d.ghi_chu ? ` (${d.ghi_chu})` : '';
  return `${base}${note} ngày ${fmtDayMonth(d.ngay)} ${fmtVND(d.so_tien)}`;
}

/** Tin nhắn nhắc nợ lịch sự để dán vào Zalo/Messenger. */
export function reminderText(group) {
  const parts = group.items.map(debtPhrase).join('; ');
  return `Hi ${group.nguoi}, mình nhắc nhẹ khoản còn nợ nha: ${parts}. `
    + `Tổng ${fmtVND(group.total)}. Cảm ơn nhé!`;
}
