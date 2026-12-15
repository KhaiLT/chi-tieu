// Chọn thẻ tín dụng lúc ghi: thẻ miễn lãi lâu nhất, từ khoá riêng của từng thẻ cho ô gõ nhanh (hàm thuần).
import { graceDays, cardNames, isGeneric } from './calc-credit-cards.js';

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
