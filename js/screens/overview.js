// Màn Tổng quan: hôm nay còn được tiêu, cả tháng / kỳ còn bao nhiêu, việc cần làm, ngân sách, tiền của tôi, chi theo nguồn.
import {
  state, view, monthStats, isLoading, owedToMe, cardStatuses, cashPosition, todayISO, activePayday, inPeriod,
} from '../core.js';
import { $, countTo, readout, renderKeepingOpen } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { syncPill, monthSwitch, periodToggle, statusBanner, getStatus } from '../ui/parts.js';
import { budgetsHTML, myMoneyHTML, sourcesHTML } from './overview-sections.js';
import { todayHero, todayStats, periodHero, periodBarHTML, periodCardHTML } from './overview-today.js';
import { todoHTML } from './overview-todo.js';

function emptyHTML() {
  return `<div class="empty">${icon('ledger')}<h2>Chưa có khoản nào</h2>
    <button class="btn btn--primary" data-act="open-entry">${icon('plus')}Ghi khoản đầu tiên</button></div>`;
}

function skeletonHTML() {
  return `<div class="hero" aria-busy="true" aria-label="Đang tải dữ liệu">
    <div class="skel" style="width:40%;height:14px"></div><div class="skel" style="width:78%;height:56px;margin-top:10px"></div>
    <div class="skel" style="width:60%;height:16px;margin-top:12px"></div></div>
    <div class="skel" style="height:44px;margin:40px 0 20px"></div><div class="skel" style="height:88px"></div>`;
}

export function renderOverview(root) {
  const head = `<header class="vhead">${monthSwitch()}${syncPill()}</header>${periodToggle()}${statusBanner()}`;
  if (!state.hasData && (isLoading() || getStatus().kind === 'syncing')) { root.innerHTML = head + skeletonHTML(); return; }
  const s = monthStats(state, view.ym, todayISO(), activePayday());
  const isCurrent = s.phase === 'current';
  const day = isCurrent ? todayStats() : null;
  const showsToday = Boolean(day && !day.exhausted);
  const h = showsToday ? todayHero(day) : periodHero(s, Boolean(day?.exhausted));
  const cards = isCurrent ? cardStatuses() : [];
  const pos = isCurrent ? cashPosition(cards) : null;
  const isEmpty = !s.txs.length && isCurrent && !inPeriod(owedToMe(state.debts), s.period).length;
  renderKeepingOpen(root, `${head}
    <section class="hero" aria-labelledby="hero-label">
      <p class="eyebrow" id="hero-label">${h.label}</p>
      <p class="hero-num${h.over ? ' is-over' : ''}" id="hero-num">${readout(h.value)}</p>
      ${h.sub ? `<p class="hero-sub">${h.sub}</p>` : ''}
    </section>
    ${showsToday ? periodCardHTML(s) : periodBarHTML(s)}
    ${todoHTML(s, cards)}
    ${isEmpty ? emptyHTML() : budgetsHTML(s)}
    ${myMoneyHTML(s, cards, pos)}
    ${isEmpty ? '' : sourcesHTML(s)}`);
  countTo($('#hero-num', root), h.value, `hero:${h.label}`);
}
