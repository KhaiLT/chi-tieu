// Quản lý thẻ ghi nhanh: danh sách (chạm = sửa, thùng rác = xoá, hoàn tác ngay trong danh sách), form thêm/sửa, gợi ý từ lịch sử.
// Mở từ sheet Ghi (nút "Sửa thẻ") hoặc từ Cài đặt; mọi thay đổi lưu ngay, không cần nút Lưu chung.
import { categories, sources, parseQuick, fmtVND } from '../core.js';
import {
  MAX_CARDS, editableCards, gridCards, cardSuggestions, saveCards, hasDuplicate,
} from '../quick-cards.js';
import { $, esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { amountFieldHTML, bindAmountField, readAmount, fmtAmount } from '../ui/amount-field.js';
import { openSheet, closeSheet } from '../ui/sheet.js';
import { selectChip, bindChip, selectOptions } from '../ui/parts.js';

let list = [];
let origin = 'settings'; // 'entry': nút quay lại về sheet Ghi
let removed = null; // { card, i } khoản vừa xoá, hiện dòng Hoàn tác tại chỗ
let form = null; // { i, nhom, nhomPicked, nguon }
let reopenEntry = () => {};

const head = (title, back) => `<div class="sheet-head">
    ${back ? `<button class="icon-btn" type="button" data-act="${back}" aria-label="Quay lại">${icon('chev-l')}</button>` : ''}
    <h2 id="sheet-title">${title}</h2>
    <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>`;

/** Dòng phụ: nhóm (bỏ nếu trùng tên thẻ) · nguồn riêng nếu có. */
const sub = (c) => esc([c.nhom.toLowerCase() === c.ghi_chu.toLowerCase() ? '' : c.nhom, c.nguon].filter(Boolean).join(' · '));

function rowHTML(c, i) {
  return `<li class="card-row">
    <button type="button" class="card-main" data-act="card-edit" data-i="${i}" aria-label="Sửa thẻ ${esc(c.ghi_chu)}, ${fmtVND(c.so_tien)}">
      <span class="card-txt"><span class="card-name">${esc(c.ghi_chu)}</span>${sub(c) ? `<span class="card-sub">${sub(c)}</span>` : ''}</span>
      <b class="money">${fmtAmount(c.so_tien)}</b></button>
    <button type="button" class="icon-btn" data-act="card-del" data-i="${i}" aria-label="Xoá thẻ ${esc(c.ghi_chu)}">${icon('trash')}</button>
  </li>`;
}

const undoHTML = () => `<li class="card-undo" role="status"><span>Đã xoá <b>${esc(removed.card.ghi_chu)}</b></span>
    <button type="button" class="btn btn--sm" data-act="card-undo">Hoàn tác</button></li>`;

function drawList() {
  form = null;
  const full = list.length >= MAX_CARDS;
  const rows = list.map(rowHTML);
  if (removed) rows.splice(Math.min(removed.i, rows.length), 0, undoHTML());
  const sugs = full ? [] : cardSuggestions(list, categories());
  openSheet(`${head(`Thẻ ghi nhanh <span class="card-count">${list.length}/${MAX_CARDS}</span>`, origin === 'entry' ? 'cards-back' : '')}
    ${rows.length ? `<ul class="cards">${rows.join('')}</ul>` : '<p class="cards-empty">Chưa có thẻ nào</p>'}
    ${sugs.length ? `<div class="card-sugs" role="group" aria-label="Gợi ý từ lịch sử"><span class="eyebrow">Hay ghi</span>
      ${sugs.map((c, i) => `<button type="button" class="sug" data-act="card-sug" data-i="${i}" aria-label="Thêm thẻ ${esc(c.ghi_chu)} ${fmtVND(c.so_tien)}">${icon('plus')}${esc(c.ghi_chu)} ${fmtAmount(c.so_tien)}</button>`).join('')}</div>` : ''}
    <div class="sheet-foot">${full ? `<p class="cards-full">Đủ ${MAX_CARDS} thẻ · xoá bớt để thêm</p>`
      : `<button type="button" class="btn btn--primary btn--lg" data-act="card-new">${icon('plus')}Thêm thẻ</button>`}</div>`, { size: 'tall', label: 'Thẻ ghi nhanh' });
}

function sourceChip(value) {
  return `<label class="chip${value ? ' is-on' : ''}">${icon('wallet')}<span class="chip-v">${esc(value || 'Nguồn hay dùng')}</span>${icon('chev-d')}
    <select id="c-nguon" aria-label="Nguồn tiền"><option value="">Nguồn hay dùng</option>${selectOptions(sources(), value)}</select></label>`;
}

function drawForm(i) {
  const c = i >= 0 ? list[i] : { ghi_chu: '', so_tien: 0, nhom: '', nguon: '' };
  form = { i, nhom: c.nhom, nhomPicked: Boolean(c.nhom), nguon: c.nguon };
  openSheet(`${head(i >= 0 ? 'Sửa thẻ' : 'Thẻ mới', 'cards-list')}
    <form class="entry" id="c-form" autocomplete="off" novalidate>
      <label class="field"><span>Tên thẻ</span>
        <input class="input" id="c-name" maxlength="40" enterkeyhint="next" placeholder="Bánh mì" value="${esc(c.ghi_chu)}"></label>
      ${amountFieldHTML({ id: 'c-amt', value: c.so_tien })}
      <div class="entry-chips">
        ${selectChip({ id: 'c-nhom', name: 'Nhóm', value: c.nhom, list: categories(), placeholder: 'Chọn nhóm', set: Boolean(c.nhom), ic: 'tag' })}
        ${sourceChip(c.nguon)}
      </div>
      <p class="small form-msg" id="c-msg" role="alert" hidden></p>
      <div class="sheet-foot">
        ${i >= 0 ? `<button type="button" class="btn btn--danger" data-act="card-del" data-i="${i}">${icon('trash')}<span>Xoá</span></button>` : ''}
        <button type="submit" class="btn btn--primary btn--lg">Lưu thẻ</button></div>
    </form>`, { size: 'tall', label: i >= 0 ? 'Sửa thẻ' : 'Thẻ mới' });
  bindForm();
}

function showMsg(text, focusId) {
  const m = $('#c-msg');
  m.textContent = text; m.hidden = !text;
  if (focusId) $(`#${focusId}`).focus();
}

function bindForm() {
  const field = bindAmountField('c-amt', { getNhom: () => form.nhom || null, empty: '' });
  bindChip('c-nhom', (v) => { form.nhom = v; form.nhomPicked = Boolean(v); field.refresh(); showMsg(''); });
  bindChip('c-nguon', (v) => { form.nguon = v; }, (v) => v || 'Nguồn hay dùng');
  // Gõ tên "cafe" → tự chọn nhóm Cà phê (chỉ khi người dùng chưa tự chọn nhóm)
  $('#c-name').addEventListener('input', (e) => {
    if (form.nhomPicked) return;
    const guess = parseQuick(e.target.value, { categories: categories(), sources: sources() }).nhom;
    if (!guess || guess === form.nhom) return;
    form.nhom = guess;
    const sel = $('#c-nhom');
    sel.value = guess;
    sel.closest('.chip').querySelector('.chip-v').textContent = guess;
    field.refresh();
  });
  $('#c-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form) return;
    const card = {
      ghi_chu: $('#c-name').value.replace(/[|\n]/g, ' ').trim(), so_tien: readAmount('c-amt'), nhom: form.nhom, nguon: form.nguon || '',
    };
    if (!card.ghi_chu) return showMsg('Đặt tên cho thẻ', 'c-name');
    if (!card.so_tien) return showMsg('Nhập số tiền', 'c-amt');
    if (!card.nhom) return showMsg('Chọn nhóm', 'c-nhom');
    if (hasDuplicate(list, card, form.i)) return showMsg('Đã có thẻ giống hệt', 'c-name');
    if (form.i >= 0) list[form.i] = card; else list.push(card);
    removed = null;
    saveCards(list);
    return drawList();
  });
  if (form.i < 0) $('#c-name').focus({ preventScroll: true });
}

/** @param {{from?: 'entry'|'settings'}} opt */
export function openCards({ from = 'settings' } = {}) {
  origin = from;
  removed = null;
  list = editableCards(categories());
  drawList();
}

export function initQuickCards({ openEntry }) {
  reopenEntry = openEntry;
  onAct({
    'open-cards': (el) => openCards({ from: el.dataset.from || 'settings' }),
    'cards-back': () => reopenEntry(),
    'cards-list': drawList,
    'card-new': () => { if (list.length < MAX_CARDS) drawForm(-1); },
    'card-edit': (el) => drawForm(Number(el.dataset.i)),
    'card-del': (el) => {
      const i = Number(el.dataset.i);
      const [card] = list.splice(i, 1);
      if (!card) return;
      saveCards(list);
      removed = { card, i };
      drawList();
      $('[data-act=card-undo]')?.focus({ preventScroll: true });
    },
    'card-undo': () => {
      if (!removed) return;
      list.splice(removed.i, 0, removed.card);
      removed = null;
      saveCards(list);
      drawList();
    },
    'card-sug': (el) => {
      const c = cardSuggestions(list, categories())[Number(el.dataset.i)];
      if (!c || list.length >= MAX_CARDS || hasDuplicate(list, c)) return;
      list.push(c); removed = null; saveCards(list); drawList();
    },
  });
}

/** Số thẻ đang hiện trên lưới (thẻ của nhóm đã xoá không tính). */
export const cardsCount = () => gridCards(categories()).length;
