// Báo cáo cuối tháng / kỳ lương (sheet cao): để dành được bao nhiêu so với mục tiêu, tiền đi đâu, nhóm vượt nhiều nhất.
import { state, view, monthStats, monthReport, byCategory, todayISO, fmtShort, fmtVND, activePayday, periodRange, inPeriod, fmtDayMonth, withRepaidSource } from '../core.js';
import { periodWord } from '../ui/parts.js';
import { esc, readout, money } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet } from '../ui/sheet.js';

function verdict(r, { phase, daysLeft }) {
  if (!r.spent) return 'Chưa có khoản chi nào.';
  if (phase === 'current') {
    const target = r.savingDiff >= 0 ? `Mục tiêu để dành ${fmtShort(r.target)}` : `Đã thấp hơn mục tiêu ${fmtShort(-r.savingDiff)}`;
    return `Tạm tính, còn ${daysLeft} ngày. ${target}.`;
  }
  if (r.savingDiff >= 0) return `Hơn mục tiêu ${fmtShort(r.savingDiff)}. Làm tốt lắm.`;
  if (r.actualSaving > 0) return `Thiếu ${fmtShort(-r.savingDiff)} so với mục tiêu ${fmtShort(r.target)}.`;
  return `Chi nhiều hơn thu nhập ${fmtShort(-r.actualSaving)}.`;
}

const newestFirst = (a, b) => b.ngay.localeCompare(a.ngay) || String(b.tao_luc).localeCompare(String(a.tao_luc));

function expenseHTML(r) {
  const title = r.ghi_chu || r.nhom;
  return `<li class="rank-tx"><span class="rank-tx-date">${fmtDayMonth(r.ngay)}</span>
    <span class="rank-tx-main">${esc(title)}${r.nguon ? `<small>${esc([r.nguon, r.tra_ho].filter(Boolean).join(' · '))}</small>` : ''}</span>${money(r.so_tien)}</li>`;
}

function categoryHTML(nhom, txs, summary) {
  const rows = txs.filter((r) => r.nhom === nhom).sort(newestFirst);
  return `<details class="rank-item" data-category="${esc(nhom)}"><summary class="rank-row">${summary}</summary>
    <ul class="rank-txs" aria-label="Các khoản chi ${esc(nhom)}">${rows.map(expenseHTML).join('')}</ul></details>`;
}

const categoryName = (nhom, note) => `<span><span class="rank-name">${esc(nhom)}${icon('chev-d')}</span><small>${note}</small></span>`;

const savingLabel = (r, { phase }) => {
  if (r.actualSaving < 0) return 'Chi vượt thu nhập';
  return phase === 'current' ? 'Đang còn lại' : 'Để dành được';
};

const overBudgetHTML = (c, txs) => categoryHTML(c.nhom, txs, `${categoryName(c.nhom, `${fmtShort(c.spent)} / ${fmtShort(c.budget)}`)}
        <span class="money" style="color:var(--danger)">+${fmtShort(c.spent - c.budget)}</span>`);

function overBudgetSectionHTML({ topOver, moreOver }, txs) {
  if (!topOver.length) return '';
  const more = moreOver.length ? `<details class="more rank-more"><summary><span>Còn ${moreOver.length} danh mục khác</span>${icon('chev-d')}</summary>
      ${moreOver.map((c) => overBudgetHTML(c, txs)).join('')}</details>` : '';
  return `<section class="block"><div class="block-head"><h2>Vượt ngân sách nhiều nhất</h2><span class="small">${topOver.length + moreOver.length} danh mục</span></div>
      <div class="rank" id="report-over">${topOver.map((c) => overBudgetHTML(c, txs)).join('')}${more}</div></section>`;
}

export function openReport(ym = view.ym) {
  const payday = activePayday();
  const r = monthReport(state, ym, state.budgets, payday);
  const range = periodRange(ym, payday);
  const period = monthStats(state, ym, todayISO(), payday);
  const txs = withRepaidSource(inPeriod(state.tx, range), state.debts);
  const [y, m] = ym.split('-');
  const title = `${periodWord()} ${Number(m)}/${y}`;
  const cats = byCategory(state, ym, state.budgets, payday).filter((c) => c.spent > 0).sort((a, b) => b.spent - a.spent);
  const max = cats[0]?.spent || 1;
  const p = r.income ? Math.min(1, r.spent / r.income) : 0;
  const t = r.income ? Math.max(0, Math.min(1, (r.income - r.target) / r.income)) : 0;
  const overIncome = r.actualSaving < 0;
  const owed = r.owedAll > 0
    ? `<p class="credit-note">${icon('people')}<span>Còn chờ thu <b class="money">${fmtVND(r.owedAll)}</b></span>
       <a class="btn btn--sm" href="#no" data-act="close-sheet-go" data-to="no">Xem</a></p>` : '';

  openSheet(`<div class="sheet-head"><h2>Báo cáo ${title}<small class="period-range"> · ${fmtDayMonth(range.start)} – ${fmtDayMonth(range.end)}</small></h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    <section class="report-hero">
      <p class="eyebrow">${savingLabel(r, period)}</p>
      <p class="hero-num${overIncome ? ' is-over' : ''}">${readout(Math.abs(r.actualSaving))}</p>
      <p class="hero-sub">${verdict(r, period)}</p>
      <div class="report-split" role="img" aria-label="Đã chi ${fmtShort(r.spent)} trên thu nhập ${fmtShort(r.income)}; mốc để dành ${fmtShort(r.target)}">
        <i class="${overIncome ? 'is-over' : ''}" style="--p:${p}"></i><b style="--t:${t}"></b></div>
      <div class="report-legend"><span>Đã chi <b>${fmtShort(r.spent)}</b></span><span>Mốc để dành <b>${fmtShort(r.target)}</b></span><span>Thu nhập <b>${fmtShort(r.income)}</b></span></div>
    </section>
    <button class="link-btn cf-open" type="button" data-act="open-cashflow" data-ym="${ym}">${icon('wallet')}<span>Dòng tiền từng tài khoản</span></button>
    ${owed}${overBudgetSectionHTML(r, txs)}
    <section class="block"><div class="block-head"><h2>Tiền đi đâu</h2><span class="small">${cats.length} danh mục</span></div>
      <div class="rank">${cats.map((c) => categoryHTML(c.nhom, txs, `${categoryName(c.nhom, `${Math.round((c.spent / (r.spent || 1)) * 100)}%`)}${money(c.spent)}
        <div class="bud-bar" style="--p:${c.spent / max}" aria-hidden="true"><i></i></div>`)).join('')}</div></section>
    <div class="sheet-foot report-foot"><button class="btn" type="button" data-act="export-csv">${icon('download')}Xuất CSV</button>
      <button class="btn" type="button" data-act="close-sheet">Xong</button></div>`,
  { size: 'tall', label: `Báo cáo ${title}` });
}
