import {
  state, paidByMonth, repayAccountOf, debtKindLabel, isMyDebt, deletePaidDebts, markUnpaid,
  isExpenseGone, deleteMistakenRepayment, fmtShort, fmtVND, fmtDayMonth,
} from '../core.js';
import { $, $$, esc, money, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';

const paidDay = (d) => fmtDayMonth(String(d.ngay_tra).slice(0, 10));
const monthName = (ym) => (ym ? `Tháng ${Number(ym.slice(5))}/${ym.slice(0, 4)}` : 'Không rõ ngày');
const who = (d) => (isMyDebt(d) ? `Bạn trả ${esc(d.nguoi)}` : `${esc(d.nguoi)} trả`);

function paidRowHTML(d) {
  const from = isMyDebt(d) && repayAccountOf(d) ? ` · từ ${esc(repayAccountOf(d))}` : '';
  return `<li><button class="paid-row" type="button" data-act="paid-detail" data-id="${esc(d.id)}">
      <span>${who(d)}<small>${d.ngay_tra ? `${paidDay(d)} · ` : ''}${esc(d.ghi_chu || debtKindLabel(d.loai))}${from}</small></span>
      ${money(d.so_tien)}${icon('chev-r')}</button></li>`;
}

function monthHTML({ ym, items, received, repaid }) {
  const totals = [received ? `đã thu ${fmtShort(received)}` : '', repaid ? `đã trả ${fmtShort(repaid)}` : ''].filter(Boolean).join(' · ');
  return `<details class="more paid-month" data-key="paid-${ym}">
    <summary><span>${monthName(ym)} · ${items.length} khoản<small>${totals}</small></span>${icon('chev-d')}</summary>
    <ul>${items.map(paidRowHTML).join('')}</ul>
    <button class="btn btn--sm btn--danger" type="button" data-act="paid-month-delete" data-ym="${ym}">${icon('trash')}Xoá ${items.length} khoản ${monthName(ym).toLowerCase()}</button>
  </details>`;
}

export function paidHTML() {
  const months = paidByMonth(state.debts);
  if (!months.length) return '';
  return `<section class="block paid-list" aria-labelledby="h-paid"><div class="block-head"><h2 id="h-paid">Đã trả</h2></div>
    ${months.map(monthHTML).join('')}</section>`;
}

function reportDeleted({ count, kept, undo }) {
  const why = kept ? `${kept} khoản còn trong dư nợ thẻ tín dụng, tất toán thẻ xong mới xoá được` : '';
  if (!count) { toast(why || 'Khoản này không còn nữa', { ms: 6000 }); return; }
  toast(`Đã xoá <b>${count} khoản</b> đã trả${why ? `. Giữ lại ${why}` : ''}`, { undo });
}

const mistakeHTML = (d, account) => `<button class="btn btn--danger btn--lg" type="button" data-act="paid-mistake" data-id="${esc(d.id)}" aria-describedby="paid-mistake-note">${icon('trash')}Ghi nhầm, xoá và trả tiền về ${esc(account)}</button>
      <p class="small muted" id="paid-mistake-note">Khoản chi đi kèm không còn ở Lịch sử. Số dư tính lại như chưa từng trả khoản này.</p>`;

function effectOf(d, account) {
  if (d.loai !== 'tra_ho') return 'Khoản này chỉ biến mất khỏi danh sách nợ. ';
  return isExpenseGone(d) ? '' : `Khoản chi vẫn còn ở Lịch sử, nguồn tiền là ${esc(account)}. `;
}

function deleteHTML(d, account) {
  const gone = isExpenseGone(d);
  return `<button class="btn btn--lg${gone ? '' : ' btn--danger'}" type="button" data-act="paid-delete" data-id="${esc(d.id)}" aria-describedby="paid-delete-note">${icon('trash')}${gone ? 'Đã trả thật, chỉ xoá khỏi danh sách' : 'Xoá khoản đã trả'}</button>
      <p class="small muted" id="paid-delete-note">${effectOf(d, account)}Số dư tài khoản không đổi.</p>`;
}

const visibleRows = () => $$('.paid-month[open] [data-act=paid-detail]');

function focusHeading() {
  const heading = $('#h-paid') || $('#h-no');
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function changeAndKeepFocus(id, change) {
  const index = visibleRows().findIndex((row) => row.dataset.id === id);
  const result = change(id);
  closeSheet();
  requestAnimationFrame(() => {
    const rows = visibleRows();
    const next = index < 0 ? null : rows[Math.min(index, rows.length - 1)];
    if (next) next.focus({ preventScroll: true }); else focusHeading();
  });
  return result;
}

function openPaidDetail(id) {
  const d = state.debts.find((x) => x.id === id && x.da_tra);
  if (!d) return;
  const account = isMyDebt(d) ? repayAccountOf(d) : '';
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">${who(d)} ${fmtVND(d.so_tien)}</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    <p class="muted">${debtKindLabel(d.loai)} ngày ${fmtDayMonth(d.ngay)}${d.ghi_chu ? ` · ${esc(d.ghi_chu)}` : ''}${d.ngay_tra ? ` · trả ${paidDay(d)}` : ''}${account ? ` từ ${esc(account)}` : ''}</p>
    <div class="form-grid paid-acts">
      ${account && isExpenseGone(d) ? mistakeHTML(d, account) : ''}
      ${deleteHTML(d, account)}
      <button class="btn" type="button" data-act="paid-undo" data-id="${esc(d.id)}">Chưa trả, đưa lại vào danh sách nợ</button>
    </div>`, { label: 'Khoản đã trả' });
}

export function initPaidDebts() {
  onAct({
    'paid-detail': (el) => openPaidDetail(el.dataset.id),
    'paid-delete': (el) => reportDeleted(changeAndKeepFocus(el.dataset.id, (id) => deletePaidDebts([id]))),
    'paid-mistake': (el) => {
      const undo = changeAndKeepFocus(el.dataset.id, deleteMistakenRepayment);
      if (undo) toast('Đã xoá khoản trả ghi nhầm', { undo });
    },
    'paid-month-delete': (el) => {
      const month = paidByMonth(state.debts).find((m) => m.ym === el.dataset.ym);
      if (!month) return;
      reportDeleted(deletePaidDebts(month.items.map((d) => d.id)));
      requestAnimationFrame(focusHeading);
    },
    'paid-undo': (el) => {
      const undo = changeAndKeepFocus(el.dataset.id, markUnpaid);
      if (undo) toast('Đã đưa lại vào danh sách nợ', { undo });
    },
  });
}
