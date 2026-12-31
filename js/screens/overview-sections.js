// Phần dưới của Tổng quan: ngân sách theo nhóm (nhóm cần chú ý lên đầu) và thống kê nguồn tiền.
import { withRepaidSource, state, view, byCategory, bySource, sources, debtorGroups, fmtShort, activePayday } from '../core.js';
import { periodWord, viewedPeriod } from '../ui/parts.js';
import { esc, money } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { cashHTML } from '../sheets/credit-cards-sheet.js';

export function budRow(r, t) {
  const left = r.budget > 0
    ? (r.left < 0 ? `vượt ${fmtShort(-r.left)}` : `còn ${fmtShort(r.left)}`)
    : `${fmtShort(r.spent)} ngoài ngân sách`;
  const p = r.budget > 0 ? r.spent / r.budget : 1;
  const tick = t > 0 && r.budget > 0 ? `<b style="--t:${t}" aria-hidden="true"></b>` : '';
  const level = { warn: ', sắp hết', over: ', đã vượt' }[r.level] || '';
  return `<li class="bud bud--${r.level}">
    <div class="bud-top"><span class="bud-name">${esc(r.nhom)}</span><span class="bud-left">${left}</span></div>
    <div class="bud-bar" style="--p:${p.toFixed(3)}" role="img" aria-label="${esc(r.nhom)}: đã chi ${fmtShort(r.spent)} trên ${fmtShort(r.budget)}${level}">${tick}<i></i></div>
  </li>`;
}

const reportLinkHTML = (s) => (s.phase === 'future' ? ''
  : `<button class="link-btn report-link" type="button" data-act="open-report">${icon('report')}<span>Xem báo cáo ${periodWord()} ${Number(view.ym.slice(5))}</span></button>`);

export function budgetsHTML(s) {
  const rows = byCategory(state, view.ym, state.budgets, activePayday());
  const t = s.phase === 'current' ? s.dayNum / s.dim : 0;
  const rank = { over: 0, warn: 1, ok: 2 };
  const ratio = (r) => (r.budget ? r.spent / r.budget : 9);
  const attention = rows.filter((r) => r.level !== 'ok').sort((a, b) => rank[a.level] - rank[b.level] || ratio(b) - ratio(a));
  const rest = rows.filter((r) => r.level === 'ok').sort((a, b) => ratio(b) - ratio(a));
  const head = attention.length
    ? `<ul class="bud-list">${attention.map((r) => budRow(r, t)).join('')}</ul>`
    : `<p class="bud" style="color:var(--ink-2)">${s.spent ? `${icon('check')} Các danh mục đều ổn` : `${s.phase === 'future' ? 'Chưa tới' : 'Chưa chi khoản nào trong'} ${viewedPeriod()}`}</p>`;
  const more = rest.length ? `<details class="more" data-key="buds-rest">
      <summary><span>${rest.length} danh mục${s.spent ? ' còn ổn' : ''}</span>${icon('chev-d')}</summary>
      <ul class="bud-list">${rest.map((r) => budRow(r, t)).join('')}</ul></details>` : '';
  const total = rows.reduce((a, r) => a + r.budget, 0);
  return `<section class="block" aria-labelledby="h-bud">
    <div class="block-head"><h2 id="h-bud">Ngân sách theo danh mục</h2><span class="small">tổng ${fmtShort(total)}</span></div>
    <div class="buds">${head}${more}</div>
    ${s.spent ? reportLinkHTML(s) : ''}
  </section>`;
}

function creditAmount(s, cards) {
  if (s.phase !== 'current' || !cards.length) return { value: s.credit, note: `Đã quẹt ${viewedPeriod()}` };
  const pending = cards.reduce((a, x) => a + x.pending, 0);
  return pending ? { value: pending, note: 'Chờ tất toán' }
    : { value: cards.reduce((a, x) => a + x.accumulating, 0), note: 'Đang tích lũy' };
}

function cashRowHTML(s, pos) {
  if (s.phase !== 'current') return '';
  return pos ? cashHTML(pos)
    : `<button class="mine-row" type="button" data-act="open-accounts">${icon('wallet')}<span>Theo dõi số dư từng tài khoản</span>${icon('chev-r')}</button>`;
}

export function myMoneyHTML(s, cards, pos) {
  const credit = creditAmount(s, cards);
  const people = debtorGroups(state.debts).length;
  return `<section class="block" aria-labelledby="h-mine"><div class="block-head"><h2 id="h-mine">Tiền của tôi</h2></div>
    <div class="mine">${cashRowHTML(s, pos)}
      <button class="mine-row" type="button" data-act="open-credit">${icon('card')}<span>Thẻ tín dụng<small>${credit.note}</small></span>${money(credit.value)}${icon('chev-r')}</button>
      <a class="mine-row" href="#no">${icon('people')}<span>Đang chờ thu<small>${people ? `${people} người` : 'Không ai nợ bạn'}</small></span>${money(s.owedAll)}${icon('chev-r')}</a>
    </div></section>`;
}

const SHADES = [88, 58, 36, 22, 14];

export function sourcesHTML(s) {
  const list = bySource({ ...state, tx: withRepaidSource(state.tx, state.debts) }, view.ym, sources(), activePayday()).filter((x) => x.total > 0);
  if (!list.length) return '';
  let shade = 0;
  const colored = list.map((x) => ({ ...x, c: x.credit ? '' : `color-mix(in srgb, var(--ink) ${SHADES[shade++ % SHADES.length]}%, var(--surface-2))` }));
  const bar = colored.map((x) => `<i class="${x.credit ? 'is-credit' : ''}" style="--p:${x.pct.toFixed(3)};--c:${x.c}"></i>`).join('');
  const rows = colored.map((x) => `<li class="src">
      <i class="${x.credit ? 'is-credit' : ''}" style="--c:${x.c}" aria-hidden="true"></i>
      <span>${esc(x.nguon)}</span>${money(x.total, 'src-v')}</li>`).join('');
  return `<details class="more by-source" data-key="by-source">
    <summary><span>Chi theo nguồn tiền<small>đã chi ${fmtShort(s.spent)}</small></span>${icon('chev-d')}</summary>
    <div class="by-source-body"><div class="src-bar" aria-hidden="true">${bar}</div>
    <ul class="srcs">${rows}</ul></div>
  </details>`;
}
