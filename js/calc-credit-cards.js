// Thẻ tín dụng: đọc cấu hình thẻ, tính kỳ sao kê, hạn tất toán, số ngày miễn lãi và các mốc nhắc (hàm thuần).
// Hai góc nhìn tách bạch: khoản quẹt thẻ trừ vào ngân sách tháng ngay ngày quẹt (calc-month),
// còn ở đây khoản đó được gom theo kỳ sao kê để biết ngày nào cần chuẩn bị bao nhiêu tiền.
import { parseISO, isoDate, addDays, daysBetween, stripAccents } from './format.js';

/** Tên nguồn kiểu cũ ("Thẻ tín dụng") trước khi có danh sách thẻ riêng. */
export const LEGACY_CREDIT = /tín dụng|credit/i;
export const CARD_COLORS = ['cam', 'do', 'xanh', 'luc', 'tim', 'xam'];
export const GRACE_PRESETS = [45, 55];

const clampDay = (n, fallback) => Math.min(31, Math.max(1, Math.round(Number(n)) || fallback));
/** Ngày `day` của tháng (y, m0), lùi về cuối tháng nếu tháng ngắn hơn (31 → 28/2). */
function dateOn(y, m0, day) {
  const last = new Date(y, m0 + 1, 0).getDate();
  return isoDate(new Date(y, m0, Math.min(day, last)));
}
const ym0 = (iso) => { const d = parseISO(iso); return [d.getFullYear(), d.getMonth()]; };

/** Ngày chốt gợi ý = ngày tất toán − (số ngày miễn lãi − 30), quay vòng trong tháng: (5, 55) → 10, (10, 45) → 25. */
export function suggestCloseDay(dueDay, graceDays) {
  const v = Number(dueDay) - (Number(graceDays) - 30);
  return ((((v - 1) % 30) + 30) % 30) + 1;
}

export const slugId = (name) => `c_${stripAccents(name).replace(/[^a-z0-9]+/g, '') || 'the'}`;
/** Từ chung chung không dùng làm viết tắt / từ khoá riêng của một thẻ ("Thẻ VIB" → VIB, không phải THẺ). */
const GENERIC = new Set(['the', 'tin', 'dung', 'visa', 'master', 'mastercard', 'credit', 'card', 'jcb']);
const isGeneric = (w) => GENERIC.has(stripAccents(w));
export const autoShort = (name) => {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  const w = words.find((x) => !isGeneric(x) && !/^\d+$/.test(x)) || words[0] || '';
  return (w.length <= 4 ? w : w.slice(0, 3)).toUpperCase();
};
export const dueLabel = (day) => (day <= 10 ? `Mùng ${day}` : `Ngày ${day}`);

const clean = (s) => String(s ?? '').replace(/[|\n;]/g, ' ').replace(/\s+/g, ' ').trim();

function normCard(c) {
  const han = clampDay(c.han, 5);
  const mien_lai = Math.min(90, Math.max(15, Math.round(Number(c.mien_lai)) || 45));
  const ten = clean(c.ten);
  return {
    id: clean(c.id) || slugId(ten), ten, han, mien_lai,
    chot: clampDay(c.chot, suggestCloseDay(han, mien_lai)),
    han_muc: Math.max(0, Math.round(Number(c.han_muc)) || 0),
    mau: CARD_COLORS.includes(c.mau) ? c.mau : CARD_COLORS[0],
    viet_tat: clean(c.viet_tat).slice(0, 4) || autoShort(ten),
    bat_dau: /^\d{4}-\d{2}-\d{2}$/.test(String(c.bat_dau)) ? c.bat_dau : '',
    ten_cu: (Array.isArray(c.ten_cu) ? c.ten_cu : String(c.ten_cu || '').split(';')).map(clean).filter(Boolean).slice(-10),
    legacy: Boolean(c.legacy),
  };
}

const COLS = ['id', 'ten', 'han', 'mien_lai', 'chot', 'han_muc', 'mau', 'viet_tat', 'bat_dau', 'ten_cu'];

/** Mỗi dòng "id | tên | ngày tất toán | miễn lãi | ngày chốt | hạn mức | màu | viết tắt | bắt đầu theo dõi | tên cũ;…". */
export function serializeCreditCards(list) {
  return list.map((c) => COLS.map((k) => (k === 'ten_cu' ? c.ten_cu.map(clean).join(';') : clean(c[k]))).join(' | ')).join('\n');
}

function parseLines(text) {
  return String(text).split('\n').map((line) => {
    const cells = line.split('|').map((s) => s.trim());
    return Object.fromEntries(COLS.map((k, i) => [k, cells[i] ?? '']));
  }).filter((c) => clean(c.ten)).map(normCard);
}

let memo = { key: null, list: [] };
/**
 * Danh sách thẻ từ cài đặt "the_tin_dung". Chưa từng lưu khoá này (dữ liệu cũ) thì mỗi nguồn kiểu
 * "Thẻ tín dụng" trong danh_sach_nguon thành một thẻ tạm (legacy) với id cố định, để mọi máy ra cùng một thẻ.
 */
export function parseCreditCards(settings = {}) {
  const raw = settings.the_tin_dung;
  const key = typeof raw === 'string' ? `s:${raw}` : `l:${settings.danh_sach_nguon || ''}`;
  if (memo.key === key) return memo.list;
  const list = typeof raw === 'string' ? parseLines(raw)
    : String(settings.danh_sach_nguon || '').split(',').map((s) => s.trim())
      .filter((s) => LEGACY_CREDIT.test(s))
      .map((ten) => normCard({ ten, han: 5, mien_lai: 45, legacy: true }));
  const seen = new Set();
  const unique = list.filter((c) => !seen.has(c.id) && seen.add(c.id));
  memo = { key, list: unique };
  return unique;
}

export const cardNames = (c) => [c.ten, ...c.ten_cu];

/** Dữ liệu chưa từng lưu danh sách thẻ (dạng cũ, chỉ có nguồn "Thẻ tín dụng"). */
export const isLegacySettings = (settings = {}) => typeof settings.the_tin_dung !== 'string';

/**
 * Hàm kiểm tra một nguồn có phải thẻ tín dụng không: tên thẻ hoặc tên cũ của thẻ.
 * Dữ liệu dạng cũ thì mọi nguồn kiểu "Thẻ tín dụng" đều tính là thẻ; đã có danh sách thẻ thì không đoán theo tên nữa
 * (tài khoản "Quỹ tín dụng…" không bị nhầm là thẻ).
 */
export function creditMatcher(settings = {}) {
  const names = new Set(parseCreditCards(settings).flatMap(cardNames));
  const legacy = isLegacySettings(settings);
  return (name) => names.has(name) || (legacy && LEGACY_CREDIT.test(String(name || '')));
}

/** Thẻ tạm từ dữ liệu cũ thành thẻ thật: chốt luôn ngày bắt đầu theo dõi. */
export const materializeCards = (cards, today) => cards
  .map((c) => ({ ...c, legacy: false, bat_dau: c.bat_dau || defaultStart(c, today) }));

export const cardOfSource = (cards, nguon) => cards.find((c) => cardNames(c).includes(nguon)) || null;

/* ───── Lịch sao kê ───── */

/** Kỳ sao kê chứa ngày `iso`: ngày chốt đầu tiên ≥ iso (ngày chốt tính vào kỳ đang chốt). */
export function closeOf(card, iso) {
  const [y, m] = ym0(iso);
  const c = dateOn(y, m, card.chot);
  return iso <= c ? c : dateOn(y, m + 1, card.chot);
}

/** Hạn tất toán của kỳ chốt ngày `closeISO`: ngày tất toán đầu tiên sau ngày chốt. */
export function dueOf(card, closeISO) {
  const [y, m] = ym0(closeISO);
  const d = dateOn(y, m, card.han);
  return d > closeISO ? d : dateOn(y, m + 1, card.han);
}

/** Ngày chốt gần nhất đã qua (trước hôm nay). */
export function lastCloseBefore(card, today) {
  const [y, m] = ym0(today);
  const c = dateOn(y, m, card.chot);
  return c < today ? c : dateOn(y, m - 1, card.chot);
}

const prevClose = (card, closeISO) => { const [y, m] = ym0(closeISO); return dateOn(y, m - 1, card.chot); };

/** Số ngày miễn lãi thực tế nếu quẹt thẻ ngày `iso`. */
export const graceDays = (card, iso) => daysBetween(iso, dueOf(card, closeOf(card, iso)));

/**
 * Ngày bắt đầu theo dõi khi mới thêm thẻ: sau kỳ gần nhất đã quá hạn trả (coi như đã trả xong),
 * để kỳ đã chốt mà chưa tới hạn vẫn hiện là "chờ tất toán".
 */
export function defaultStart(card, today) {
  let k = lastCloseBefore(card, today);
  for (let i = 0; i < 3 && dueOf(card, k) >= today; i++) k = prevClose(card, k);
  return addDays(k, 1);
}

/* ───── Dư nợ theo kỳ ───── */

const sum = (rows) => rows.reduce((s, r) => s + (Number(r.so_tien) || 0), 0);
const maxStr = (a, b) => (a > b ? a : b);

/** Lần tất toán của thẻ, mới nhất trước. */
export const paymentsOf = (card, payments = []) => payments
  .filter((p) => p.the === card.id).sort((a, b) => String(b.ky).localeCompare(String(a.ky)) || String(b.tao_luc).localeCompare(String(a.tao_luc)));

/**
 * @param {object} card
 * @param {{tx:object[], debts:object[], payments?:object[]}} data
 * @param {string} today yyyy-mm-dd
 */
export function cardStatus(card, { tx = [], debts = [], payments = [] }, today) {
  const names = new Set(cardNames(card));
  const start = card.bat_dau || defaultStart(card, today);
  const paid = paymentsOf(card, payments);
  const settled = maxStr(addDays(start, -1), paid[0]?.ky || ''); // mọi khoản tới ngày này đã trả
  // Quẹt cho cả bill (phần người khác nằm ở Công nợ) vẫn là tiền thẻ phải trả
  const rows = [...tx, ...debts].filter((r) => names.has(r.nguon) && String(r.ngay) > settled);
  const lastClose = lastCloseBefore(card, today);
  const closed = rows.filter((r) => r.ngay <= lastClose);
  const pending = sum(closed);
  const accumulating = sum(rows) - pending;
  const firstDay = closed.reduce((m, r) => (m && m < r.ngay ? m : r.ngay), '');
  const pendingDue = pending > 0 ? dueOf(card, closeOf(card, firstDay)) : '';
  // Hạn của kỳ chốt gần nhất: lỡ quên bấm tất toán một kỳ cũ thì vẫn nhắc theo hạn này, không im lặng mãi
  const currentDue = pending > 0 ? maxStr(pendingDue, dueOf(card, lastClose)) : '';
  const nextClose = closeOf(card, today);
  return {
    card, start, settled, lastClose, pending, accumulating, total: pending + accumulating,
    pendingDue, currentDue, daysToDue: pendingDue ? daysBetween(today, pendingDue) : null,
    overdue: Boolean(pendingDue) && pendingDue < today,
    nextClose, daysToClose: daysBetween(today, nextClose), nextDue: dueOf(card, nextClose),
    usedPct: card.han_muc > 0 ? (pending + accumulating) / card.han_muc : null,
    lastPayment: paid[0] || null,
  };
}

/** Thẻ sắp tới hạn (còn ≤ `within` ngày hoặc đã quá hạn) và còn tiền chờ tất toán, gần nhất trước. */
export const dueSoon = (statuses, within = 5) => statuses
  .filter((s) => s.pending > 0 && s.daysToDue <= within).sort((a, b) => a.daysToDue - b.daysToDue);

/* ───── Chọn thẻ lúc ghi ───── */

/** Thẻ được miễn lãi lâu nhất nếu quẹt ngày `iso` (gõ "thẻ" mà không nói thẻ nào thì dùng thẻ này). */
export function bestCard(cards, iso) {
  return cards.reduce((best, c) => (!best || graceDays(c, iso) > graceDays(best, iso) ? c : best), null);
}

/**
 * Quy tắc từ khoá cho ô gõ nhanh: viết tắt và tên (kể cả tên cũ) của từng thẻ, chữ thường.
 * Bỏ từ chung chung ("thẻ", "visa") và từ khoá trùng giữa nhiều thẻ, để "thẻ" vẫn chọn thẻ miễn lãi lâu nhất.
 */
export function cardSourceRules(cards) {
  const keysOf = (c) => [...new Set([c.viet_tat, ...cardNames(c)].map((s) => s.toLowerCase().trim())
    .filter((s) => s.length >= 2 && !s.split(/\s+/).every(isGeneric)))];
  const count = new Map();
  cards.forEach((c) => keysOf(c).forEach((k) => count.set(k, (count.get(k) || 0) + 1)));
  return cards.map((c) => [c.ten, keysOf(c).filter((k) => count.get(k) === 1)]);
}
