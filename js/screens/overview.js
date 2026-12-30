// Màn Tổng quan: "Còn được tiêu" là nhân vật chính, rồi ô Hôm nay, thanh đo, dải chỉ số, nhắc việc, ngân sách, nguồn tiền.
import {
  state, view, monthStats, streakInfo, fixedForView, debtorGroups, isLoading, owedToMe,
  fmtShort, sumAmount, cardStatuses, dueSoon, cashPosition, dueLabel, todayISO, activePayday, inPeriod, salaryNudge,
} from '../core.js';
import { cashHTML } from '../sheets/credit-cards-sheet.js';
import { $, esc, countTo, readout, renderKeepingOpen } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { syncPill, monthSwitch, periodToggle, periodWord, statusBanner, getStatus } from '../ui/parts.js';
import { budgetsHTML, sourcesHTML } from './overview-sections.js';
import { todayHTML, todayStats, missingFixedTotal } from './overview-today.js';

const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(1, a / b)) : 0);

function heroText(s, exhausted = false) {
  const over = s.remaining < 0;
  const w = periodWord();
  const W = w === 'kỳ' ? 'Kỳ' : 'Tháng';
  const label = {
    current: over ? 'Đã tiêu quá kế hoạch' : 'Còn được tiêu',
    past: over ? `${W} này đã tiêu quá` : `${W} này còn dư`,
    future: `Được tiêu ${w} này`,
  }[s.phase];
  // Tháng hiện tại chưa vượt: ô Hôm nay nói thay dòng phụ, không lặp chữ
  const sub = {
    current: over ? `Đang lấy vào tiền để dành · còn ${s.daysLeft} ngày` : (exhausted ? 'Phần còn lại dành cho khoản cố định chưa thêm' : ''),
    past: `Dùng <b>${fmtShort(s.used)}</b> / ${fmtShort(s.allowed)}`,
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

export function gaugeHTML(s, over) {
  const p = pct(s.used, s.allowed);
  const plan = s.phase === 'current' ? planToDate(s) : 0;
  const t = pct(plan, s.allowed);
  const align = t < 0.22 ? 'start' : t > 0.78 ? 'end' : 'mid';
  const needle = s.phase === 'current'
    ? `<div class="gauge-needle" style="--p:${t}" data-align="${align}"><span>Kế hoạch ${fmtShort(plan)}</span></div>` : '';
  const lent = s.unpaidMonth > 0 ? ` (gồm ${fmtShort(s.unpaidMonth)} cho mượn)` : '';
  return `<figure class="gauge${over ? ' is-over' : ''}" role="img"
      aria-label="Đã dùng ${fmtShort(s.used)}${lent} trên ${fmtShort(s.allowed)} được tiêu${needle ? `, kế hoạch đến hôm nay ${fmtShort(plan)}` : ''}">
    <div class="gauge-ticks"></div>
    <div class="gauge-track"><div class="gauge-fill" style="--p:${p}"></div></div>${needle}
    <figcaption aria-hidden="true"><div class="gauge-legend"><span>Đã dùng <b>${fmtShort(s.used)}</b></span><span>Được tiêu <b>${fmtShort(s.allowed)}</b></span></div></figcaption>
  </figure>`;
}

const countdown = (x) => (x.overdue ? `quá hạn ${-x.daysToDue} ngày` : x.daysToDue === 0 ? 'hạn hôm nay' : `còn ${x.daysToDue} ngày`);

/**
 * Ô thẻ tín dụng. Tháng hiện tại: góc nhìn dòng tiền (tổng phải trả kỳ tới, đếm ngược thẻ sắp tới hạn).
 * Tháng khác: góc nhìn ngân sách (đã quẹt thẻ bao nhiêu trong tháng đó).
 */
function creditReadout(s, cards) {
  if (s.phase !== 'current' || !cards.length) {
    const forOthers = s.creditForOthers ? `, gồm ${fmtShort(s.creditForOthers)} quẹt hộ người khác` : '';
    return `<button class="readout" type="button" data-act="open-credit" aria-label="Quẹt thẻ tín dụng ${periodWord()} này ${fmtShort(s.credit)}${forOthers}">
      <span class="eyebrow">Thẻ tín dụng</span><span class="readout-v">${fmtShort(s.credit)}</span></button>`;
  }
  const pending = cards.reduce((a, x) => a + x.pending, 0);
  const value = pending || cards.reduce((a, x) => a + x.accumulating, 0);
  const soon = dueSoon(cards)[0];
  const badge = soon
    ? `<span class="readout-due${soon.overdue || soon.daysToDue <= 1 ? ' is-hot' : ''}"><b>${dueLabel(soon.card.han)}: ${fmtShort(soon.pending)}</b> ${countdown(soon)}</span>`
    : `<span class="readout-sub">${pending ? 'chờ tất toán' : 'đang tích lũy'}</span>`;
  const say = `Thẻ tín dụng: ${pending ? `phải trả kỳ tới ${fmtShort(pending)}` : `đang tích lũy ${fmtShort(value)}`}`
    + (soon ? `. ${soon.card.ten} ${fmtShort(soon.pending)}, ${countdown(soon)}` : '');
  return `<button class="readout" type="button" data-act="open-credit" data-id="${soon ? esc(soon.card.id) : ''}" aria-label="${esc(say)}">
    <span class="eyebrow">Thẻ tín dụng</span><span class="readout-v">${fmtShort(value)}</span>${badge}</button>`;
}

/** Chỉ nhãn + số; chi tiết dành cho VoiceOver và màn đích khi chạm. */
function readoutsHTML(s, cards) {
  const st = streakInfo(state);
  const people = debtorGroups(state.debts).length;
  return `<div class="readouts">
    ${creditReadout(s, cards)}
    <a class="readout" href="#no" aria-label="${people} người đang nợ bạn, tổng ${fmtShort(s.owedAll)}">
      <span class="eyebrow">Đang chờ thu</span><span class="readout-v">${fmtShort(s.owedAll)}</span></a>
    <div class="readout" aria-label="Chuỗi ghi ${st.count} ngày${st.loggedToday ? ', hôm nay đã ghi' : ''}">
      <span class="eyebrow">Chuỗi ghi</span><span class="readout-v">${st.count}<small class="small muted"> ngày</small></span></div>
  </div>`;
}

function nudgesHTML(s, cards = []) {
  const out = [];
  // Thẻ chuyển từ nguồn "Thẻ tín dụng" kiểu cũ đang dùng lịch mặc định: nhắc đặt đúng ngày của ngân hàng
  const legacy = cards.find((x) => x.card.legacy);
  if (legacy) {
    out.push(`<div class="nudge"><p><b>${esc(legacy.card.ten)}</b>: đặt ngày tất toán, ngày chốt</p>
      <button class="btn btn--sm" data-act="cc-edit" data-id="${esc(legacy.card.id)}">${icon('card')}Đặt</button></div>`);
  }
  const salaryYm = s.phase === 'current' ? salaryNudge() : '';
  if (salaryYm) {
    out.push(`<div class="nudge nudge--two"><p><b>Lương kỳ tháng ${Number(salaryYm.slice(5))}</b> đã về?</p>
      <button class="btn btn--sm" data-act="salary-skip" data-ym="${salaryYm}">Để sau</button>
      <button class="btn btn--sm" data-act="salary-open" data-ym="${salaryYm}">${icon('wallet')}Chia lương</button></div>`);
  }
  const missing = s.phase === 'future' ? [] : fixedForView().filter((f) => !f.added);
  if (missing.length) {
    const total = missing.reduce((a, f) => a + f.so_tien, 0);
    out.push(`<div class="nudge"><p><b>${missing.length} khoản cố định</b> chưa thêm · ${fmtShort(total)}</p>
      <button class="btn btn--sm" data-act="add-fixed">${icon('repeat')}Thêm</button></div>`);
  }
  // Khoản thay đổi mỗi tháng đang ghi số tạm tính: mở sheet Sửa để nhập số trên hoá đơn
  fixedForView().filter((f) => f.estimate).forEach(({ ten, estimate }) => {
    out.push(`<div class="nudge"><p><b>${esc(ten)}</b> tháng ${Number(estimate.ngay.slice(5, 7))} đang tạm tính ${fmtShort(estimate.so_tien)}</p>
      <button class="btn btn--sm" data-act="edit-tx" data-id="${esc(estimate.id)}">${icon('pencil')}Nhập số thật</button></div>`);
  });
  if (s.phase === 'past' || (s.phase === 'current' && s.daysLeft <= 3)) {
    out.push(`<div class="nudge"><p><b>Báo cáo ${periodWord()} ${Number(view.ym.slice(5))}</b></p>
      <button class="btn btn--sm" data-act="open-report">${icon('report')}Báo cáo</button></div>`);
  }
  return out.join('');
}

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
  const day = s.phase === 'current' ? todayStats() : null;
  const h = heroText(s, Boolean(day?.exhausted));
  const cards = s.phase === 'current' ? cardStatuses() : [];
  const pos = s.phase === 'current' ? cashPosition(cards) : null;
  // Chưa nhập số dư nào: không có ô Tiền khả dụng, vẫn chừa lối vào để nhập số dư / chuyển tiền
  const cash = s.phase !== 'current' ? '' : pos ? cashHTML(pos)
    : `<button class="link-btn cash-accts" type="button" data-act="open-accounts">${icon('wallet')}<span>Theo dõi số dư từng tài khoản</span></button>`;
  const isEmpty = !s.txs.length && s.phase === 'current' && !inPeriod(owedToMe(state.debts), s.period).length;
  renderKeepingOpen(root, `${head}
    <section class="hero" aria-labelledby="hero-label">
      <p class="eyebrow" id="hero-label">${h.label}</p>
      <p class="hero-num${h.over ? ' is-over' : ''}" id="hero-num">${readout(h.value)}</p>
      ${h.sub ? `<p class="hero-sub">${h.sub}</p>` : ''}
    </section>
    ${day && !day.exhausted ? todayHTML(day) : ''}
    ${gaugeHTML(s, h.over)}
    ${readoutsHTML(s, cards)}
    ${cash}
    ${nudgesHTML(s, cards)}
    ${isEmpty ? emptyHTML() : budgetsHTML(s) + sourcesHTML(s)}`);
  countTo($('#hero-num', root), h.value, `hero:${h.label}`);
  if (day && !day.exhausted && day.leftToday >= 0) countTo($('#today-num', root), day.leftToday, 'today', fmtShort);
}
