// Ô "Hôm nay": mức được tiêu trong ngày (chốt từ đầu ngày), đã tiêu bao nhiêu, và mức của ngày mai sau khi chia lại.
import { state, view, fixedForView, todayISO, fmtShort, activePayday } from '../core.js';
import { periodWord } from '../ui/parts.js';
import { dailyBudget } from '../calc-daily-budget.js';

/** Khoản cố định tháng đang xem chưa ghi: giữ chỗ trước để mức ngày không bị thổi phồng. */
export const missingFixedTotal = () => fixedForView()
  .filter((f) => !f.added).reduce((a, f) => a + f.so_tien, 0);

export function todayStats() {
  return dailyBudget(state, todayISO(), { reserve: missingFixedTotal(), payday: activePayday() });
}

const signed = (n) => `${n > 0 ? '+' : '−'}${fmtShort(Math.abs(n))}`;

export function todayHTML(d) {
  const over = d.leftToday < 0;
  const p = d.base > 0 ? Math.min(1, d.spentToday / d.base) : 1;
  const main = over ? `Vượt ${fmtShort(-d.leftToday)}` : fmtShort(d.leftToday);
  const delta = Math.round(d.carry / 1000) * 1000; // dưới 500đ coi như không đổi
  const next = d.tomorrow === null ? `<span>Ngày cuối ${periodWord()}</span>`
    : `<span>Mai <b class="money">${fmtShort(d.tomorrow)}</b></span>${delta ? `<span class="today-delta${delta < 0 ? ' is-down' : ''}">${signed(delta)}</span>` : ''}`;
  const say = `Hôm nay ${over ? `đã vượt ${fmtShort(-d.leftToday)}` : `còn được tiêu ${fmtShort(d.leftToday)}`} trên mức ${fmtShort(d.base)}`
    + `${d.tomorrow === null ? '' : `. Mai được khoảng ${fmtShort(d.tomorrow)} mỗi ngày`}.`;
  return `<section class="today${over ? ' is-over' : ''}" aria-label="${say}">
    <div class="today-top" aria-hidden="true"><span class="eyebrow">Hôm nay</span>${d.tomorrow === null ? '' : `<span class="today-days">${d.daysLeft} ngày nữa</span>`}</div>
    <p class="today-num" aria-hidden="true"><span id="today-num">${main}</span><span class="today-of">/ ${fmtShort(d.base)}</span></p>
    <div class="today-bar" style="--p:${p.toFixed(3)}" aria-hidden="true"><i></i></div>
    <p class="today-next" aria-hidden="true">${next}</p>
  </section>`;
}
