// Hàng chip chọn thẻ tín dụng trong sheet Ghi: mỗi thẻ kèm số ngày miễn lãi nếu quẹt vào ngày đang chọn,
// cảnh báo cam khi thẻ đang chọn sắp chốt sao kê (quẹt lúc này thì phải trả sớm).
import {
  creditCards, cardOfSource, graceDays, bestCard, closeOf, daysBetween, parseISO, cardSourceRules,
} from '../core.js';
import { $, esc } from './dom.js';

export const cardPickHTML = (id) => `<div class="cc-pick" id="${id}" role="group" aria-label="Chọn thẻ tín dụng" hidden></div>
  <p class="cc-warn" id="${id}-warn" role="status" hidden></p>`;

/** Ngữ cảnh cho parseQuick: từ khoá của từng thẻ + thẻ dùng khi chỉ gõ "thẻ". */
export function cardParseCtx(ngay) {
  const cards = creditCards();
  return { cardRules: cardSourceRules(cards), creditFallback: bestCard(cards, ngay)?.ten || '' };
}

/** Vẽ lại theo nguồn đang chọn; nguồn không phải thẻ thì ẩn. */
export function updateCardPick(id, nguon, ngay) {
  const el = $(`#${id}`);
  const warn = $(`#${id}-warn`);
  if (!el) return;
  const cards = creditCards();
  const card = cardOfSource(cards, nguon);
  el.hidden = !card;
  warn.hidden = true;
  if (!card) { el.innerHTML = ''; return; }
  el.innerHTML = cards.map((c) => {
    const g = graceDays(c, ngay);
    const on = c.id === card.id;
    return `<button type="button" class="cc-chip" data-card="${esc(c.ten)}" aria-pressed="${on}" data-c="${c.mau}"
        aria-label="${esc(c.ten)}, miễn lãi ${g} ngày">
      <i class="cc-badge" aria-hidden="true">${esc(c.viet_tat)}</i>
      <span class="cc-chip-t"><b>${esc(c.ten)}</b><small>Miễn lãi ${g} ngày</small></span></button>`;
  }).join('');
  const close = closeOf(card, ngay);
  if (daysBetween(ngay, close) <= 2) {
    const better = bestCard(cards, ngay);
    warn.textContent = `Sắp chốt sao kê ngày ${parseISO(close).getDate()}`
      + (better && better.id !== card.id ? `, cân nhắc dùng ${better.ten} để kéo dài kỳ thanh toán.` : '.');
    warn.hidden = false;
  }
}

/** Chạm một chip: báo tên thẻ, đồng thời đặt luôn giá trị cho chip chọn nguồn (select) đi kèm. */
export function bindCardPick(id, selectId, onPick) {
  $(`#${id}`)?.addEventListener('click', (e) => {
    const b = e.target.closest('.cc-chip');
    if (!b) return;
    const sel = $(`#${selectId}`);
    if (sel && [...sel.options].some((o) => o.value === b.dataset.card)) sel.value = b.dataset.card;
    onPick(b.dataset.card);
  });
}
