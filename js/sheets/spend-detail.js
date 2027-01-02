// Chế độ chi tiết: số tiền lớn (theo nghìn) + gợi ý, chip nhóm/nguồn/ngày, ghi chú. Dùng chung cho Sửa giao dịch.
import {
  state, sources, lastSourceFor, addTx, updateTx, deleteTx, deleteBill, todayISO, isEstimate, withoutEstimateMark, linkedMyDebt,
  repaidDebtOf, accounts,
} from '../core.js';
import { $, esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { amountFieldHTML, bindAmountField, readAmount, fmtAmount } from '../ui/amount-field.js';
import { openSheet, closeSheet, isSheetOpen } from '../ui/sheet.js';
import { savedToast, toast } from '../ui/toast.js';
import { pick, resetPick, chipsHTML, bindChips } from './spend-quick.js';
import { showChipGuess } from '../ui/parts.js';
import { cardPickHTML, updateCardPick, bindCardPick } from '../ui/card-pick.js';

let editing = null; // giao dịch đang sửa (null = thêm mới)

export function detailPaneHTML(tx = null) {
  editing = tx;
  const billNote = tx?.nhom_bill
    ? `<p class="credit-note">${icon('split')}<span>Phần của bạn trong bill chia. <b>Xoá</b> chỉ bỏ phần này.</span></p>` : '';
  const owe = tx ? linkedMyDebt(tx.id) : null;
  const oweNote = owe
    ? `<p class="credit-note">${icon('wallet')}<span><b>${esc(owe.nguoi)}</b> trả hộ, bạn còn nợ. Sửa số tiền, ngày thì khoản nợ đổi theo; nguồn giữ nguyên cho tới khi trả. <b>Xoá</b> thì xoá cả khoản nợ.</span></p>` : '';
  const repaid = tx ? repaidDebtOf(tx, state.debts) : null;
  const repaidNote = repaid
    ? `<p class="credit-note">${icon('wallet')}<span><b>${esc(repaid.nguoi)}</b> trả hộ, bạn đã trả lại. Sửa số tiền, ngày thì khoản đã trả đổi theo. Sai tài khoản thì đổi ở <b>Đã trả bằng</b>, số dư tính lại theo. Ghi nhầm thì xoá xong vào <b>Nợ</b> → <b>Đã trả</b> để trả tiền về tài khoản.</span></p>` : '';
  return `<form class="entry" id="d-form" autocomplete="off" novalidate>
    ${amountFieldHTML({ id: 'd-amt', value: tx?.so_tien || 0 })}
    ${chipsHTML('d', {}, repaid ? { nguonLabel: 'Đã trả bằng', nguonList: accounts() } : {})}
    ${cardPickHTML('d-cc')}
    <p class="small" id="d-msg" role="alert" hidden></p>
    <label class="field"><span>Ghi chú</span>
      <input class="input" id="d-note" type="text" placeholder="Không bắt buộc" value="${esc(withoutEstimateMark(tx?.ghi_chu || ''))}"></label>
    ${isEstimate(tx) ? `<p class="credit-note">${icon('repeat')}<span>Số đang là tạm tính, sửa theo hoá đơn rồi Lưu.</span></p>` : ''}
    ${billNote}${oweNote}${repaidNote}
    ${tx ? '' : '<div class="entry-foot"><button type="button" class="link-btn" data-act="spend-quick">Quay lại gõ nhanh</button></div>'}
    <div class="sheet-foot">
      ${tx ? `<button type="button" class="btn btn--danger" data-act="tx-delete">${icon('trash')}<span>Xoá</span></button>` : ''}
      ${tx?.nhom_bill ? '<button type="button" class="btn btn--danger" data-act="bill-cancel">Huỷ cả bill</button>' : ''}
      <button type="submit" class="btn btn--primary btn--lg" id="d-save">${tx ? 'Lưu thay đổi' : 'Lưu khoản chi'}</button>
    </div>
  </form>`;
}

function setSaveLabel(v) {
  const btn = $('#d-save');
  if (!btn) return;
  btn.textContent = editing ? 'Lưu thay đổi' : (v ? `Lưu ${fmtAmount(v)}` : 'Lưu khoản chi');
}

function showMsg(text) {
  const m = $('#d-msg');
  m.textContent = text; m.hidden = !text;
  m.style.color = 'var(--accent-text)';
}

export function bindDetailPane({ focus = true } = {}) {
  const field = bindAmountField('d-amt', { getNhom: () => pick.nhom, onChange: setSaveLabel });
  const showSource = () => {
    const nguon = pick.nguon || lastSourceFor(state, pick.nhom, sources());
    showChipGuess('d-nguon', nguon, pick.nguon);
    updateCardPick('d-cc', nguon, pick.ngay);
  };
  bindChips('d', () => { field.refresh(); showMsg(''); showSource(); });
  bindCardPick('d-cc', 'd-nguon', (name) => { pick.nguon = name; showSource(); });
  showSource();
  $('#d-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isSheetOpen()) return;
    const so_tien = readAmount('d-amt');
    if (!so_tien) { showMsg('Nhập số tiền trước nhé.'); $('#d-amt').focus(); return; }
    if (!pick.nhom) { showMsg('Chọn danh mục cho khoản này.'); $('#d-nhom').focus(); return; }
    const row = {
      so_tien, nhom: pick.nhom, ngay: pick.ngay, ghi_chu: $('#d-note').value.trim(),
      nguon: pick.nguon || lastSourceFor(state, pick.nhom, sources()),
    };
    if (editing) {
      const undo = updateTx(editing.id, row);
      closeSheet();
      if (!undo) { toast('Khoản này không còn nữa (có thể đã xoá ở máy khác)'); return; }
      toast(`Đã lưu <b>${fmtAmount(so_tien)}</b> · ${esc(row.ghi_chu || row.nhom)}`, { undo });
    } else {
      const undo = addTx(row);
      closeSheet();
      savedToast(fmtAmount(so_tien), row.ghi_chu || row.nhom, undo);
    }
  });
  if (focus && !editing) $('#d-amt').focus({ preventScroll: true });
}

/** Mở sheet Sửa giao dịch (chạm vào một dòng ở Lịch sử). */
export function openEdit(id) {
  const tx = state.tx.find((r) => r.id === id);
  if (!tx) return;
  resetPick();
  Object.assign(pick, { nhom: tx.nhom, nguon: repaidDebtOf(tx, state.debts)?.nguon || tx.nguon, ngay: tx.ngay || todayISO() });
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Sửa khoản chi</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    ${detailPaneHTML(tx)}`, { label: 'Sửa khoản chi' });
  bindDetailPane({ focus: false });
}

export function deleteEditing() {
  if (!editing) return;
  const t = editing;
  const undo = deleteTx(t.id);
  closeSheet();
  if (!undo) { toast('Khoản này không còn nữa (có thể đã xoá ở máy khác)'); return; }
  toast(`Đã xoá <b>${fmtAmount(t.so_tien)}</b> · ${esc(t.ghi_chu || t.nhom)}`, { undo });
}

export function cancelEditingBill() {
  if (!editing?.nhom_bill) return;
  const undo = deleteBill(editing.nhom_bill);
  closeSheet();
  toast('Đã huỷ cả bill và các khoản nợ đi kèm', { undo });
}
