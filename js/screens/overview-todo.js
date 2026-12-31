import { fixedForView, salaryNudge, dueSoon, dueLabel, fmtShort } from '../core.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';

const countdown = (x) => {
  if (x.overdue) return `quá hạn ${-x.daysToDue} ngày`;
  return x.daysToDue === 0 ? 'hạn hôm nay' : `còn ${x.daysToDue} ngày`;
};

function cardDueHTML(x) {
  const urgent = x.overdue || x.daysToDue <= 1;
  return `<li class="nudge nudge--due${urgent ? ' is-hot' : ''}"><p><b>${esc(x.card.ten)}</b><small>${dueLabel(x.card.han)}: ${fmtShort(x.pending)}, ${countdown(x)}</small></p>
    <button class="btn btn--sm" type="button" data-act="open-credit" data-id="${esc(x.card.id)}" aria-label="Xem thẻ ${esc(x.card.ten)}">Xem</button></li>`;
}

const legacyCardHTML = ({ card }) => `<li class="nudge"><p><b>${esc(card.ten)}</b>: đặt ngày tất toán, ngày chốt</p>
  <button class="btn btn--sm" type="button" data-act="cc-edit" data-id="${esc(card.id)}">${icon('card')}Đặt</button></li>`;

const salaryHTML = (ym) => `<li class="nudge nudge--two"><p><b>Lương kỳ tháng ${Number(ym.slice(5))}</b> đã về?</p>
  <button class="btn btn--sm" type="button" data-act="salary-skip" data-ym="${ym}">Để sau</button>
  <button class="btn btn--sm" type="button" data-act="salary-open" data-ym="${ym}">${icon('wallet')}Chia lương</button></li>`;

const missingFixedHTML = (missing) => `<li class="nudge"><p><b>${missing.length} khoản cố định</b> chưa thêm · ${fmtShort(missing.reduce((a, f) => a + f.so_tien, 0))}</p>
  <button class="btn btn--sm" type="button" data-act="add-fixed">${icon('repeat')}Thêm</button></li>`;

const estimateHTML = ({ ten, estimate }) => `<li class="nudge"><p><b>${esc(ten)}</b> tháng ${Number(estimate.ngay.slice(5, 7))} đang tạm tính ${fmtShort(estimate.so_tien)}</p>
  <button class="btn btn--sm" type="button" data-act="edit-tx" data-id="${esc(estimate.id)}">${icon('pencil')}Nhập số thật</button></li>`;

export function todoHTML(s, cards) {
  const salaryYm = s.phase === 'current' ? salaryNudge() : '';
  const fixed = fixedForView();
  const missing = s.phase === 'current' ? fixed.filter((f) => !f.added) : [];
  const items = [
    ...dueSoon(cards).map(cardDueHTML),
    ...cards.filter((x) => x.card.legacy).slice(0, 1).map(legacyCardHTML),
    ...(salaryYm ? [salaryHTML(salaryYm)] : []),
    ...(missing.length ? [missingFixedHTML(missing)] : []),
    ...fixed.filter((f) => f.estimate).map(estimateHTML),
  ];
  if (!items.length) return '';
  return `<section class="todo" aria-labelledby="h-todo"><h2 id="h-todo">${items.length} việc cần làm</h2><ul>${items.join('')}</ul></section>`;
}
