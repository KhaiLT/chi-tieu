import {
  state, accounts, balances, creditCards, cashFlowReport, periodRange, activePayday, currentPeriod, addMonths,
  todayISO, fmtVND, fmtShort, fmtDayMonth, subscribe,
} from '../core.js';
import { $, esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, sheetBody, isSheetOpen } from '../ui/sheet.js';
import { periodWord } from '../ui/parts.js';

let ym = '';

const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmtVND(Math.abs(v))}`;

function edgesHTML(edges) {
  if (!edges.length) return '<p class="small muted">Chưa có lần chuyển tiền nào trong kỳ.</p>';
  return `<ul class="cf-edges">${edges.map(({ from, tos }) => `<li><b>${esc(from || 'Lương')}</b><span aria-hidden="true">→</span>
    <span>${tos.map((t) => `${esc(t.to)} <b class="money">${fmtShort(t.amount)}</b>`).join('<span class="cf-sep"> · </span>')}</span></li>`).join('')}</ul>`;
}

const linesHTML = (title, lines, sum) => (lines.length ? `<div class="cf-lines"><p class="eyebrow">${title} <b class="money">${fmtShort(sum)}</b></p>
  <ul>${lines.map((l) => `<li class="cf-line cf-line--${l.kind}"><span>${esc(l.label)}</span><span class="money">${fmtVND(l.amount)}</span></li>`).join('')}</ul></div>` : '');

function accountHTML(a) {
  const edges = a.edges ? `<p class="cf-edge-bal small">Đầu kỳ ≈ <b class="money">${fmtVND(a.edges.start)}</b> → cuối kỳ ≈
    <b class="money${a.edges.end < 0 ? ' is-over' : ''}">${fmtVND(a.edges.end)}</b></p>` : '';
  return `<section class="cf-acct" aria-label="${esc(a.name)}">
    <div class="cf-acct-head"><h3>${esc(a.name)}</h3><span class="money cf-net${a.net < 0 ? ' is-out' : ''}">${signed(a.net)}</span></div>
    ${edges}${linesHTML('Vào', a.ins, a.totalIn)}${linesHTML('Ra', a.outs, a.totalOut)}
    ${!a.ins.length && !a.outs.length ? '<p class="small muted">Không có khoản nào trong kỳ.</p>' : ''}</section>`;
}

function cardsHTML(cards) {
  if (!cards.length) return '';
  return `<section class="block" aria-labelledby="h-cf-cards"><div class="block-head"><h3 id="h-cf-cards">Thẻ tín dụng</h3></div>
    <p class="small muted">Chi bằng thẻ chưa trừ tài khoản nào cho tới khi trả thẻ.</p>
    <ul class="cf-cards">${cards.map((c) => `<li><b>${esc(c.name)}</b><span>Chi <b class="money">${fmtShort(c.spent)}</b>${c.paid.length
    ? ` · đã trả ${c.paid.map((p) => `<b class="money">${fmtShort(p.amount)}</b> từ ${esc(p.name)}`).join(', ')}` : ''}</span></li>`).join('')}</ul></section>`;
}

function paneHTML() {
  const payday = activePayday();
  const range = periodRange(ym, payday);
  const r = cashFlowReport(state, range, { accounts: accounts(), balances: balances(), cards: creditCards(), today: todayISO() });
  const isNow = ym >= currentPeriod();
  const title = `${periodWord()} ${Number(ym.slice(5))}/${ym.slice(0, 4)}`;
  const anyEstimate = r.accounts.some((a) => a.edges);
  return `<div class="sheet-head">
      <button class="icon-btn" type="button" data-act="cf-step" data-step="-1" aria-label="Kỳ trước">${icon('chev-l')}</button>
      <h2 id="sheet-title">Dòng tiền ${title}<small class="period-range"> · ${fmtDayMonth(range.start)} – ${fmtDayMonth(range.end)}</small></h2>
      <button class="icon-btn" type="button" data-act="cf-step" data-step="1" aria-label="Kỳ sau" ${isNow ? 'disabled' : ''}>${icon('chev-r')}</button>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    <section class="block cf-flow" aria-labelledby="h-cf-flow"><div class="block-head"><h3 id="h-cf-flow">Luồng tiền</h3></div>${edgesHTML(r.edges)}</section>
    ${r.accounts.length ? r.accounts.map(accountHTML).join('') : '<p class="small muted">Chưa có tài khoản nào. Thêm ở Cài đặt → Nguồn tiền.</p>'}
    ${anyEstimate ? '<p class="small muted cf-note">Số đầu kỳ, cuối kỳ là ước tính: tính lùi từ số dư hiện tại theo các khoản đã ghi. Có khoản quên ghi hoặc đã sửa số dư trong kỳ thì sẽ lệch.</p>' : ''}
    ${cardsHTML(r.cards)}`;
}

function redraw(keepFocus) {
  const y = sheetBody().scrollTop;
  const step = document.activeElement?.dataset?.step;
  sheetBody().innerHTML = paneHTML();
  sheetBody().scrollTop = keepFocus ? y : 0;
  const again = step && $(`[data-act=cf-step][data-step="${step}"]`);
  if (again && !again.disabled) again.focus({ preventScroll: true });
  else if (step) $('[data-act=cf-step][data-step="-1"]')?.focus({ preventScroll: true });
}

export function openCashFlow(start = currentPeriod()) {
  ym = start;
  const stop = subscribe(() => { if (isSheetOpen() && $('.cf-flow')) redraw(true); });
  openSheet(paneHTML(), { size: 'tall', label: 'Dòng tiền', onClose: stop });
}

export function initCashFlowSheet() {
  onAct({
    'open-cashflow': (el) => openCashFlow(el?.dataset?.ym || currentPeriod()),
    'cf-step': (el) => {
      const next = addMonths(ym, Number(el.dataset.step));
      if (next > currentPeriod()) return;
      ym = next;
      redraw(false);
    },
  });
}
