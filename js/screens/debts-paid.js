import {
  state, paidByMonth, repayAccountOf, debtKindLabel, isMyDebt, deletePaidDebts, markUnpaid, fmtShort, fmtVND, fmtDayMonth,
} from '../core.js';
import { esc, money, onAct } from '../ui/dom.js';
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

function openPaidDetail(id) {
  const d = state.debts.find((x) => x.id === id && x.da_tra);
  if (!d) return;
  const account = isMyDebt(d) ? repayAccountOf(d) : '';
  const effect = d.loai === 'tra_ho' ? `Khoản chi vẫn còn ở Lịch sử, nguồn tiền là ${esc(account)}.` : 'Khoản này chỉ biến mất khỏi danh sách nợ.';
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">${who(d)} ${fmtVND(d.so_tien)}</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    <p class="muted">${debtKindLabel(d.loai)} ngày ${fmtDayMonth(d.ngay)}${d.ghi_chu ? ` · ${esc(d.ghi_chu)}` : ''}${d.ngay_tra ? ` · trả ${paidDay(d)}` : ''}${account ? ` từ ${esc(account)}` : ''}</p>
    <div class="form-grid paid-acts">
      <button class="btn btn--danger btn--lg" type="button" data-act="paid-delete" data-id="${esc(d.id)}">${icon('trash')}Xoá khoản đã trả</button>
      <p class="small muted">${effect} Số dư tài khoản không đổi.</p>
      <button class="btn" type="button" data-act="paid-undo" data-id="${esc(d.id)}">Chưa trả, đưa lại vào danh sách nợ</button>
    </div>`, { label: 'Khoản đã trả' });
}

export function initPaidDebts() {
  onAct({
    'paid-detail': (el) => openPaidDetail(el.dataset.id),
    'paid-delete': (el) => { const result = deletePaidDebts([el.dataset.id]); closeSheet(); reportDeleted(result); },
    'paid-month-delete': (el) => {
      const month = paidByMonth(state.debts).find((m) => m.ym === el.dataset.ym);
      if (month) reportDeleted(deletePaidDebts(month.items.map((d) => d.id)));
    },
    'paid-undo': (el) => {
      const undo = markUnpaid(el.dataset.id);
      closeSheet();
      if (undo) toast('Đã đưa lại vào danh sách nợ', { undo });
    },
  });
}
