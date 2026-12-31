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

/**
 * Khoản tôi nợ người khác, cùng bảng CongNo với khoản người khác nợ tôi, phân biệt bằng `loai`:
 * tra_ho = người khác trả hộ (đã là khoản chi của tôi), di_vay = tôi vay tiền (không phải chi tiêu).
 */
export const MY_DEBT_KINDS = ['tra_ho', 'di_vay'];
export const isMyDebt = (d) => MY_DEBT_KINDS.includes(d?.loai);
/** Khoản người khác nợ tôi (chia bill, cho vay): mọi phép tính "đang chờ thu" chỉ dùng phần này. */
export const owedToMe = (debts = []) => debts.filter((d) => !isMyDebt(d));
export const owedByMe = (debts = []) => debts.filter(isMyDebt);

const PAID_FOR_ME = / trả hộ$/;

export const repaidDebtOf = (tx, debts = []) => (PAID_FOR_ME.test(tx?.nguon || '')
  ? debts.find((d) => d.loai === 'tra_ho' && d.da_tra && d.nguon && d.nhom_bill === tx.id) || null : null);

export function withRepaidSource(rows, debts = []) {
  const repaid = new Map(debts.filter((d) => d.loai === 'tra_ho' && d.da_tra && d.nguon).map((d) => [d.nhom_bill, d]));
  return rows.map((r) => {
    const d = PAID_FOR_ME.test(r.nguon || '') ? repaid.get(r.id) : null;
    return d ? { ...r, nguon: d.nguon, tra_ho: r.nguon } : r;
  });
}

/** Gom khoản chưa trả theo người, nhiều nhất đứng trước. Mặc định người nợ tôi; mine: những người tôi đang nợ. */
export function debtorGroups(debts, today = todayISO(), { mine = false } = {}) {
  const m = new Map();
  (mine ? owedByMe(debts) : owedToMe(debts)).filter((d) => !d.da_tra).forEach((d) => {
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

const REPAID_FROM = 'tra_tu:';
export const repaidFromMark = (d, account) => (account && account !== d.nguon ? REPAID_FROM + account : '');
export const repayAccountOf = (d) => (d.loai === 'di_vay' && String(d.nhom_bill || '').startsWith(REPAID_FROM)
  ? d.nhom_bill.slice(REPAID_FROM.length) : d.nguon || '');

export function paidByMonth(debts) {
  const months = new Map();
  debts.filter((d) => d.da_tra)
    .sort((a, b) => String(b.ngay_tra || '').localeCompare(String(a.ngay_tra || ''))
      || String(b.tao_luc).localeCompare(String(a.tao_luc)))
    .forEach((d) => {
      const ym = String(d.ngay_tra || '').slice(0, 7);
      const month = months.get(ym) || { ym, items: [], received: 0, repaid: 0 };
      month.items.push(d);
      month[isMyDebt(d) ? 'repaid' : 'received'] += d.so_tien;
      months.set(ym, month);
    });
  return [...months.values()];
}

const KIND_LABELS = { cho_vay: 'Cho vay', tra_ho: 'Trả hộ', di_vay: 'Vay tiền' };
export const debtKindLabel = (loai) => KIND_LABELS[loai] || 'Chia bill';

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
