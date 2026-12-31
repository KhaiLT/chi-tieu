// Số chính của Tổng quan: hôm nay còn được tiêu bao nhiêu; tháng khác hoặc đã hết tiền thì là số của cả tháng / kỳ.
import { state, fixedForView, todayISO, fmtShort, sumAmount, activePayday } from '../core.js';
import { periodWord, viewedPeriod } from '../ui/parts.js';
import { dailyBudget } from '../calc-daily-budget.js';

/** Khoản cố định tháng đang xem chưa ghi: giữ chỗ trước để mức ngày không bị thổi phồng. */
export const missingFixedTotal = () => fixedForView()
  .filter((f) => !f.added).reduce((a, f) => a + f.so_tien, 0);

export function todayStats() {
  return dailyBudget(state, todayISO(), { reserve: missingFixedTotal(), payday: activePayday() });
}

const toThousand = (v) => Math.round(v / 1000) * 1000;

export function todayHero(d) {
  const left = toThousand(d.leftToday);
  const over = left < 0;
  return {
    over,
    label: over ? 'Hôm nay đã tiêu quá' : 'Hôm nay còn được tiêu',
    sub: `Đã tiêu <b>${fmtShort(d.spentToday)}</b> trên mức <span id="today-base">${fmtShort(d.base)}</span>`,
    value: Math.abs(left),
  };
}

export function periodHero(s, exhausted = false) {
  const over = s.remaining < 0;
  const name = viewedPeriod();
  const Name = name.charAt(0).toUpperCase() + name.slice(1);
  const label = {
    current: over ? 'Đã tiêu quá kế hoạch' : 'Còn được tiêu',
    past: over ? `${Name} đã tiêu quá` : `${Name} còn dư`,
    future: `Được tiêu ${name}`,
  }[s.phase];
  const sub = {
    current: over ? `Đang lấy vào tiền để dành · còn ${s.daysLeft} ngày` : (exhausted ? 'Phần còn lại dành cho khoản cố định chưa thêm' : ''),
    past: '',
    future: `${fmtShort(s.income)} thu nhập − ${fmtShort(state.settings.tiet_kiem)} để dành`,
  }[s.phase];
  return { over, label, sub, value: s.phase === 'future' ? s.allowed : Math.abs(s.remaining) };
}

/**
 * Mức nên dùng tới hôm nay: khoản cố định tính trọn từ ngày 1, phần còn lại rải đều theo ngày.
 * (Rải đều cả khoản cố định khiến đầu tháng lúc nào cũng như đang chi quá nhanh.)
 */
function planToDate(s) {
  const fixed = sumAmount(s.txs.filter((r) => r.co_dinh)) + missingFixedTotal();
  return Math.min(s.allowed, fixed + Math.max(0, s.allowed - fixed) * (s.dayNum / s.dim));
}

function paceText(diff) {
  if (Math.abs(diff) < 1000) return 'Đúng kế hoạch';
  return `${diff > 0 ? 'Ít' : 'Nhiều'} hơn kế hoạch <b>${fmtShort(Math.abs(diff))}</b>`;
}

const share = (a, b) => (b > 0 ? Math.max(0, Math.min(1, a / b)) : 0);

export function periodBarHTML(s, showUsed = true) {
  const plan = s.phase === 'current' ? planToDate(s) : null;
  const lent = s.unpaidMonth > 0 ? ` (gồm ${fmtShort(s.unpaidMonth)} đang chờ thu)` : '';
  const used = `Đã dùng <b>${fmtShort(s.used)}</b> / ${fmtShort(s.allowed)}`;
  const pace = plan === null ? '' : paceText(plan - s.used);
  const legend = showUsed ? [used, pace] : [pace, `còn ${s.daysLeft} ngày`];
  const say = `Đã dùng ${fmtShort(s.used)}${lent} trên ${fmtShort(s.allowed)} được tiêu${plan === null ? '' : `, kế hoạch đến hôm nay ${fmtShort(plan)}`}`;
  return `<div class="plan${s.used > s.allowed ? ' is-over' : ''}">
    <div class="plan-bar" role="img" aria-label="${say}"><i style="--p:${share(s.used, s.allowed)}"></i>${plan === null ? '' : `<b style="--p:${share(plan, s.allowed)}"></b>`}</div>
    <p class="plan-legend">${legend.filter(Boolean).map((t) => `<span>${t}</span>`).join('')}</p>
    ${s.unpaidMonth > 0 ? `<p class="plan-legend plan-lent"><span>${showUsed ? 'Gồm' : 'Đã trừ'} <b>${fmtShort(s.unpaidMonth)}</b> trả trước, đang chờ thu</span></p>` : ''}</div>`;
}

export function periodCardHTML(s) {
  const over = s.remaining < 0;
  return `<section class="period-card" aria-labelledby="h-period">
    <div class="period-card-top"><h2 id="h-period">${periodWord() === 'kỳ' ? 'Kỳ' : 'Tháng'} này ${over ? 'đã tiêu quá' : 'còn'}</h2>
      <b class="money${over ? ' is-over' : ''}" id="period-left">${fmtShort(Math.abs(s.remaining))}</b></div>
    ${periodBarHTML(s, false)}</section>`;
}
