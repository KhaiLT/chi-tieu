// Màn Lịch sử: sổ ghi theo ngày, tìm kiếm, vuốt trái để xoá, chạm để sửa, xuất CSV.
import {
  state, view, sumAmount, activePayday, periodRange, inPeriod, fmtDayHeader, fmtShort, stripAccents, toCSV, deleteTx, isRejected,
  withRepaidSource, emptyFilters, hasFilters, applyFilters, filterOptions,
} from '../core.js';
import { filtersHTML, showChosenFilter } from './history-filters.js';
import { $, esc, money, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { syncPill, monthSwitch, periodToggle, periodWord, viewedPeriod, statusBanner, REJECTED_TAG } from '../ui/parts.js';

const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
/** Giao dịch của tháng / kỳ lương đang xem. */
const viewRows = () => withRepaidSource(inPeriod(state.tx, periodRange(view.ym, activePayday())), state.debts);
import { bindSwipe } from '../ui/swipe.js';
import { toast } from '../ui/toast.js';

let query = '';
let filters = emptyFilters();
let filtersYm = '';

const timeOf = (r) => (r.co_dinh ? 'cố định' : esc(String(r.tao_luc || '').slice(11, 16)) || '—');

function matches(r, q) {
  if (!q) return true;
  const hay = stripAccents(`${r.ghi_chu} ${r.nhom} ${r.nguon} ${r.tra_ho || ''} ${r.so_tien} ${fmtShort(r.so_tien)}`);
  return q.split(/\s+/).every((w) => hay.includes(w));
}

export function rowHTML(r) {
  const unsaved = isRejected('tx', r.id);
  const meta = (unsaved ? `${REJECTED_TAG} ` : '') + [r.nhom, r.nguon, r.tra_ho].filter(Boolean).map(esc).join(' · ') + (r.nhom_bill ? ' · chia bill' : '');
  return `<li class="swipe" data-id="${esc(r.id)}">
    <div class="swipe-under swipe-under--del" aria-hidden="true">Xoá${icon('trash')}</div>
    <button class="swipe-face tx" type="button" data-act="edit-tx" data-id="${esc(r.id)}"
      aria-label="${esc(r.ghi_chu || r.nhom)}, ${fmtShort(r.so_tien)}, ${esc(r.nhom)}${unsaved ? ', chưa lưu được lên Sheet' : ''}. Chạm để sửa">
      <span class="tx-time">${timeOf(r)}</span>
      <span class="tx-main"><span class="tx-title">${esc(r.ghi_chu || r.nhom)}</span><span class="tx-meta">${meta}</span></span>
      ${money(r.so_tien, 'tx-amt')}
    </button></li>`;
}

const searchText = () => stripAccents(query.trim());
const matchingRows = () => applyFilters(viewRows(), filters).filter((r) => matches(r, searchText()));

function redrawList(root) {
  const rows = matchingRows();
  $('#hist-list', root).innerHTML = listHTML();
  $('#hist-status', root).textContent = rows.length ? `${rows.length} khoản, tổng ${fmtShort(sumAmount(rows))}` : 'Không có khoản nào khớp';
}

function listHTML() {
  const q = searchText();
  if (!viewRows().length) {
    return `<div class="empty">${icon('ledger')}<h2>${cap(viewedPeriod())} chưa có khoản nào</h2><p>Các khoản bạn ghi sẽ hiện ở đây, mới nhất ở trên.</p>
         <button class="btn btn--primary" data-act="open-entry">${icon('plus')}Ghi khoản chi</button></div>`;
  }
  const narrowed = Boolean(q) || hasFilters(filters);
  const rows = matchingRows()
    .sort((a, b) => b.ngay.localeCompare(a.ngay) || String(b.tao_luc).localeCompare(String(a.tao_luc)));
  if (!rows.length && hasFilters(filters)) {
    return `<div class="empty">${icon('search')}<h2>Không có khoản nào khớp bộ lọc</h2><p>Bỏ bớt điều kiện lọc${q ? ' hoặc từ tìm' : ''} để xem thêm.</p>
      <button class="btn" type="button" data-act="hist-clear">Bỏ lọc</button></div>`;
  }
  if (!rows.length) {
    return `<div class="empty">${icon('search')}<h2>Không tìm thấy “${esc(query.trim())}”</h2><p>Thử từ khác, hoặc tìm theo số tiền như 35K.</p></div>`;
  }
  const days = new Map();
  rows.forEach((r) => { if (!days.has(r.ngay)) days.set(r.ngay, []); days.get(r.ngay).push(r); });
  const sum = `<p class="hist-sum"><span>${rows.length} khoản${narrowed ? ' khớp' : ''}${hasFilters(filters)
    ? ' <button class="link-btn hist-clear" type="button" data-act="hist-clear">Bỏ lọc</button>' : ''}</span><b>${money(sumAmount(rows))}</b></p>`;
  return sum + [...days].map(([day, list]) => `<section class="day" aria-label="${fmtDayHeader(day)}">
      <h2 class="day-head"><span>${fmtDayHeader(day)}</span>${money(sumAmount(list))}</h2>
      <ul class="rows">${list.map(rowHTML).join('')}</ul></section>`).join('')
    + `<div class="hist-foot"><button class="btn" data-act="export-csv">${icon('download')}Xuất CSV ${viewedPeriod()}</button></div>`;
}

export function renderHistory(root) {
  if (!$('#hist-list', root)) {
    root.innerHTML = `<header class="vhead" id="hist-head"></header><div id="hist-banner"></div>
      <div class="search" role="search">
        <div class="search-box">${icon('search')}<label class="sr-only" for="hist-q">Tìm giao dịch</label>
          <input class="input" id="hist-q" type="search" placeholder="Tìm: cà phê, shopee, 35K…" autocomplete="off" enterkeyhint="search"></div>
        <div class="chip-row hist-filters" id="hist-filters" role="group" aria-label="Bộ lọc"></div>
      </div><p class="sr-only" id="hist-status" role="status"></p><div id="hist-list" tabindex="-1"></div>`;
    $('#hist-q', root).addEventListener('input', (e) => { query = e.target.value; redrawList(root); });
    $('#hist-filters', root).addEventListener('change', (e) => {
      const key = e.target.dataset.filter;
      if (!key) return;
      filters = { ...filters, [key]: e.target.value };
      showChosenFilter(e.target);
      redrawList(root);
    });
  }
  if (filtersYm !== view.ym) { filters = { ...filters, ngay: '' }; filtersYm = view.ym; }
  renderFilters(root);
  $('.search', root).hidden = !viewRows().length;
  $('#hist-head', root).innerHTML = `${monthSwitch()}${syncPill()}`;
  $('#hist-banner', root).innerHTML = periodToggle() + statusBanner();
  $('#hist-list', root).innerHTML = listHTML();
}

function renderFilters(root) {
  $('#hist-filters', root).innerHTML = filtersHTML(filterOptions(viewRows()), filters, `Cả ${periodWord()}`);
}

function clearFilters(root) {
  filters = emptyFilters();
  renderFilters(root);
  redrawList(root);
  $('#hist-list', root).focus({ preventScroll: true });
}

function exportCSV() {
  const rows = viewRows();
  if (!rows.length) { toast(`${cap(viewedPeriod())} chưa có khoản nào để xuất`); return; }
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
  onAct({
    'export-csv': exportCSV,
    'hist-clear': () => clearFilters(root),
  });
}
