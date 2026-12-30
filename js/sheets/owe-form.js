// Form "Tôi nợ" trong sheet Ghi: người khác trả hộ một khoản chi của tôi, hoặc tôi vay tiền.
import { state, addMyDebt, accounts, balances, lastSourceFor, knownPeople } from '../core.js';
import { $, esc } from '../ui/dom.js';
import { amountFieldHTML, bindAmountField, readAmount, fmtAmount } from '../ui/amount-field.js';
import { closeSheet, isSheetOpen } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { showChipGuess } from '../ui/parts.js';
import { pick, chipsHTML, bindChips } from './spend-quick.js';
import { personPicker, chosenPeople, resetPeople, addPerson } from './debt-forms.js';

const KINDS = {
  tra_ho: {
    label: 'Người khác trả hộ', source: 'Trả lại bằng',
    note: 'Ai đó trả tiền giúp bạn. Tính là khoản chi của bạn ngay; trả lại thì trừ tài khoản đã chọn.',
  },
  di_vay: {
    label: 'Tôi vay tiền', source: 'Nhận vào',
    note: 'Không phải chi tiêu. Số dư tài khoản tăng lúc vay, giảm lúc trả; tiền khả dụng trừ sẵn phần còn nợ.',
  },
};
let kind = 'tra_ho';

const kindsHTML = () => Object.entries(KINDS).map(([k, v]) => `<button type="button" data-act="owe-kind" data-kind="${k}"
  aria-pressed="${k === kind}">${v.label}</button>`).join('');

/**
 * Chỉ tài khoản, không có thẻ tín dụng: trả nợ / nhận tiền vay bằng thẻ không có số dư để trừ, tiền sẽ "biến mất".
 * Tài khoản đã nhập số dư đứng trước, vì chỉ chúng mới làm tiền khả dụng đổi đúng.
 */
function oweSources() {
  const tracked = new Set(balances().map((b) => b.nguon));
  return [...accounts()].sort((a, b) => Number(tracked.has(b)) - Number(tracked.has(a)));
}

function detailsHTML() {
  return `<p class="small muted owe-note">${KINDS[kind].note}</p>
    ${chipsHTML('o', {}, { nhom: kind === 'tra_ho', nguonLabel: KINDS[kind].source, nguonList: oweSources() })}`;
}

export function owePaneHTML() {
  resetPeople();
  kind = 'tra_ho';
  return `<form class="entry" id="o-form" autocomplete="off" novalidate>
    <div class="seg owe-kind" role="group" aria-label="Loại khoản nợ" id="o-kind">${kindsHTML()}</div>
    ${personPicker(true, 'Nợ ai', 'Tên người')}
    ${amountFieldHTML({ id: 'o-amt', label: 'Số tiền' })}
    <div id="o-details">${detailsHTML()}</div>
    <label class="field"><span>Ghi chú</span><input class="input" id="o-note" type="text" placeholder="Không bắt buộc"></label>
    <p class="small" id="o-msg" role="alert" hidden></p>
    <div class="sheet-foot"><button type="submit" class="btn btn--primary btn--lg" id="o-save">Ghi khoản nợ</button></div>
  </form>`;
}

function sourceGuess() {
  const list = oweSources();
  if (pick.nguon && list.includes(pick.nguon)) return pick.nguon;
  return kind === 'tra_ho' && pick.nhom ? lastSourceFor(state, pick.nhom, list) : list[0];
}

function bindDetails() {
  const show = () => showChipGuess('o-nguon', sourceGuess(), pick.nguon);
  bindChips('o', show);
  show();
}

/** Đổi loại nợ: vẽ lại phần nhóm / nguồn, giữ người, số tiền, ghi chú đã nhập. */
export function setOweKind(el) {
  kind = el.dataset.kind in KINDS ? el.dataset.kind : 'tra_ho';
  $('#o-kind').innerHTML = kindsHTML(); // nhóm đã chọn vẫn giữ: đổi qua lại không phải chọn lại (vay tiền bỏ qua nhóm)
  $('#o-details').innerHTML = detailsHTML();
  bindDetails();
  $(`#o-kind [data-kind="${kind}"]`)?.focus(); // vẽ lại nút thì đưa tiêu điểm về nút vừa chạm
}

function showMsg(text, focus) {
  const m = $('#o-msg');
  m.textContent = text; m.hidden = !text;
  if (focus) $(focus)?.focus();
}

export function bindOwePane() {
  bindAmountField('o-amt', { habits: false });
  bindDetails();
  $('#p-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addPerson({ dataset: { single: 1 } }); } });
  $('#o-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isSheetOpen()) return;
    // Gõ tên mà chưa bấm "Thêm" vẫn nhận; trùng người đã có thì dùng đúng cách viết cũ
    const typed = $('#p-name').value.trim().replace(/\s+/g, ' ');
    const nguoi = chosenPeople()[0] || knownPeople(state.debts).find((k) => k.toLowerCase() === typed.toLowerCase()) || typed;
    const so_tien = readAmount('o-amt');
    if (!nguoi) { showMsg('Chọn hoặc gõ tên người bạn nợ.', '#p-name'); return; }
    if (!so_tien) { showMsg('Nhập số tiền trước nhé.', '#o-amt'); return; }
    if (kind === 'tra_ho' && !pick.nhom) { showMsg('Chọn danh mục cho khoản chi này.', '#o-nhom'); return; }
    const undo = addMyDebt({
      kind, nguoi, so_tien, nhom: kind === 'tra_ho' ? pick.nhom : '', nguon: sourceGuess(), ngay: pick.ngay, ghi_chu: $('#o-note').value.trim(),
    });
    closeSheet();
    toast(`Đã ghi bạn nợ <b>${esc(nguoi)}</b> ${fmtAmount(so_tien)}`, { undo });
  });
}
