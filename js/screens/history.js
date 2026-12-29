// Màn Lịch sử: sổ ghi theo ngày, tìm kiếm, vuốt trái để xoá, chạm để sửa, xuất CSV.
import {
  state, view, sumAmount, activePayday, periodRange, inPeriod, fmtDayHeader, fmtShort, stripAccents, toCSV, deleteTx, isRejected,
} from '../core.js';
import { $, esc, money, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { syncPill, monthSwitch, periodToggle, periodWord, statusBanner, REJECTED_TAG } from '../ui/parts.js';

const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
/** Giao dịch của tháng / kỳ lương đang xem. */
const viewRows = () => inPeriod(state.tx, periodRange(view.ym, activePayday()));
import { bindSwipe } from '../ui/swipe.js';
import { toast } from '../ui/toast.js';

let query = '';

const timeOf = (r) => (r.co_dinh ? 'cố định' : esc(String(r.tao_luc || '').slice(11, 16)) || '—');

function matches(r, q) {
  if (!q) return true;
  const hay = stripAccents(`${r.ghi_chu} ${r.nhom} ${r.nguon} ${r.so_tien} ${fmtShort(r.so_tien)}`);
  return q.split(/\s+/).every((w) => hay.includes(w));
}

export function rowHTML(r) {
  const unsaved = isRejected('tx', r.id);
  const meta = (unsaved ? `${REJECTED_TAG} ` : '') + [r.nhom, r.nguon].filter(Boolean).map(esc).join(' · ') + (r.nhom_bill ? ' · chia bill' : '');
  return `<li class="swipe" data-id="${esc(r.id)}">
    <div class="swipe-under swipe-under--del" aria-hidden="true">Xoá${icon('trash')}</div>
    <button class="swipe-face tx" type="button" data-act="edit-tx" data-id="${esc(r.id)}"
      aria-label="${esc(r.ghi_chu || r.nhom)}, ${fmtShort(r.so_tien)}, ${esc(r.nhom)}${unsaved ? ', chưa lưu được lên Sheet' : ''}. Chạm để sửa">
      <span class="tx-time">${timeOf(r)}</span>
      <span class="tx-main"><span class="tx-title">${esc(r.ghi_chu || r.nhom)}</span><span class="tx-meta">${meta}</span></span>
      ${money(r.so_tien, 'tx-amt')}
    </button></li>`;
}

function listHTML() {
  const q = stripAccents(query.trim());
  const rows = viewRows().filter((r) => matches(r, q))
    .sort((a, b) => b.ngay.localeCompare(a.ngay) || String(b.tao_luc).localeCompare(String(a.tao_luc)));
  if (!rows.length) {
    return q
      ? `<div class="empty">${icon('search')}<h2>Không tìm thấy “${esc(query.trim())}”</h2><p>Thử từ khác, hoặc tìm theo số tiền như 35K.</p></div>`
      : `<div class="empty">${icon('ledger')}<h2>${cap(periodWord())} này chưa có khoản nào</h2><p>Các khoản bạn ghi sẽ hiện ở đây, mới nhất ở trên.</p>
         <button class="btn btn--primary" data-act="open-entry">${icon('plus')}Ghi khoản chi</button></div>`;
  }
  const days = new Map();
  rows.forEach((r) => { if (!days.has(r.ngay)) days.set(r.ngay, []); days.get(r.ngay).push(r); });
  const sum = `<p class="hist-sum"><span>${rows.length} khoản${q ? ' khớp' : ''}</span><b>${money(sumAmount(rows))}</b></p>`;
  return sum + [...days].map(([day, list]) => `<section class="day" aria-label="${fmtDayHeader(day)}">
      <h2 class="day-head"><span>${fmtDayHeader(day)}</span>${money(sumAmount(list))}</h2>
      <ul class="rows">${list.map(rowHTML).join('')}</ul></section>`).join('')
    + `<div class="hist-foot"><button class="btn" data-act="export-csv">${icon('download')}Xuất CSV ${periodWord()} này</button></div>`;
}

export function renderHistory(root) {
  if (!$('#hist-list', root)) {
    root.innerHTML = `<header class="vhead" id="hist-head"></header><div id="hist-banner"></div>
      <div class="search" role="search">
        <div class="search-box">${icon('search')}<label class="sr-only" for="hist-q">Tìm giao dịch</label>
          <input class="input" id="hist-q" type="search" placeholder="Tìm: cà phê, shopee, 35K…" autocomplete="off" enterkeyhint="search"></div>
      </div><div id="hist-list"></div>`;
    $('#hist-q', root).addEventListener('input', (e) => { query = e.target.value; $('#hist-list', root).innerHTML = listHTML(); });
  }
  $('#hist-head', root).innerHTML = `${monthSwitch()}${syncPill()}`;
  $('#hist-banner', root).innerHTML = periodToggle() + statusBanner();
  $('#hist-list', root).innerHTML = listHTML();
}

function exportCSV() {
  const rows = viewRows();
  if (!rows.length) { toast(`${cap(periodWord())} này chưa có khoản nào để xuất`); return; }
  const blob = new Blob([`﻿${toCSV(rows)}`], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `chi-tieu-${periodWord() === 'kỳ' ? 'ky-luong-' : ''}${view.ym}.csv` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(`Đã xuất <b>${rows.length} khoản</b> ra file CSV`);
}

export function initHistory(root) {
  bindSwipe(root, {
    left: (row) => {
      const r = state.tx.find((x) => x.id === row.dataset.id);
      const undo = deleteTx(row.dataset.id);
      if (undo) toast(`Đã xoá <b>${fmtShort(r.so_tien)}</b> · ${esc(r.ghi_chu || r.nhom)}`, { undo });
    },
  });
  onAct({ 'export-csv': exportCSV });
}
