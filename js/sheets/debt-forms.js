// Chia bill và Cho vay trong cùng sheet ghi. Kết quả chia hiện ngay khi gõ.
import {
  state, knownPeople, parseNames, splitBill, addBill, addLoan, fmtVND, FRIENDS_CATEGORY,
  sources, lastSourceFor,
} from '../core.js';
import { $, esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { amountFieldHTML, bindAmountField, readAmount, fmtAmount } from '../ui/amount-field.js';
import { closeSheet, isSheetOpen } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { pick, chipsHTML, bindChips } from './spend-quick.js';
import { showChipGuess } from '../ui/parts.js';

let people = []; // tên đã chọn (theo thứ tự chọn)

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const has = (list, n) => list.some((x) => same(x, n));

function peopleHTML(single) {
  const all = [];
  [...people, ...knownPeople(state.debts).slice(0, 8)].forEach((n) => { if (!has(all, n)) all.push(n); });
  if (!all.length) return '<span class="small muted">Chưa có ai. Gõ tên ở dưới.</span>';
  return all.map((n) => {
    const on = has(people, n);
    return `<button type="button" class="chip" aria-pressed="${on}" data-act="${single ? 'loan-person' : 'bill-person'}" data-name="${esc(n)}">
      ${on ? icon('check') : ''}${esc(n)}</button>`;
  }).join('');
}

function personPicker(single) {
  return `<fieldset class="form-grid" style="border:0;padding:0;margin:0">
    <legend class="eyebrow" style="margin-bottom:8px">${single ? 'Cho ai vay' : 'Ăn cùng ai (không tính bạn)'}</legend>
    <div class="people" id="people">${peopleHTML(single)}</div>
    <div class="add-person">
      <label class="sr-only" for="p-name">Thêm tên</label>
      <input class="input" id="p-name" type="text" autocapitalize="words" enterkeyhint="done" placeholder="${single ? 'Tên người vay' : 'Thêm tên, cách nhau dấu phẩy'}">
      <button type="button" class="btn" data-act="add-person" data-single="${single ? 1 : ''}">Thêm</button>
    </div></fieldset>`;
}

export function billPaneHTML() {
  people = [];
  pick.nhom = pick.nhom || FRIENDS_CATEGORY;
  return `<form class="entry" id="b-form" autocomplete="off" novalidate>
    ${amountFieldHTML({ id: 'b-amt', label: 'Tổng hoá đơn bạn đã trả' })}
    ${personPicker(false)}
    <label class="switch"><span>Tính cả phần của tôi</span><input type="checkbox" id="b-me" checked></label>
    ${chipsHTML('b')}
    <label class="field"><span>Ghi chú</span><input class="input" id="b-note" type="text" placeholder="Ví dụ: Lẩu tối thứ Sáu"></label>
    <div class="split" id="b-split" aria-live="polite"></div>
    <div class="sheet-foot"><button type="submit" class="btn btn--primary btn--lg" id="b-save">Lưu bill</button></div>
  </form>`;
}

export function loanPaneHTML() {
  people = [];
  return `<form class="entry" id="l-form" autocomplete="off" novalidate>
    ${personPicker(true)}
    ${amountFieldHTML({ id: 'l-amt', label: 'Số tiền cho vay' })}
    ${chipsHTML('l', {}, { nhom: false })}
    <label class="field"><span>Ghi chú</span><input class="input" id="l-note" type="text" placeholder="Tuỳ chọn"></label>
    <p class="credit-note" id="l-info">${icon('info')}<span>Tạm trừ vào số còn được tiêu, tới khi được trả.</span></p>
    <div class="sheet-foot"><button type="submit" class="btn btn--primary btn--lg" id="l-save">Ghi cho vay</button></div>
  </form>`;
}

function cell(label, value, note = '') {
  return `<div><span class="eyebrow">${label}</span><b>${value}</b>${note ? `<div class="split-note">${note}</div>` : ''}</div>`;
}

function renderSplit() {
  showChipGuess('b-nguon', pick.nguon || lastSourceFor(state, pick.nhom, sources()), pick.nguon);
  const total = readAmount('b-amt');
  const me = $('#b-me').checked;
  const s = splitBill(total, people.length, me);
  $('#b-split').innerHTML = s
    ? cell('Mỗi người trả bạn', fmtVND(s.per)) + cell('Số người', `${s.n}`, me ? 'gồm cả bạn' : 'không tính bạn')
      + cell('Thu về', fmtVND(s.collect), `${people.length} khoản nợ`) + cell('Phần của bạn', fmtVND(s.mine), s.mine ? `vào chi tiêu · ${esc(pick.nhom)}` : 'không tính vào chi tiêu')
    : cell('Mỗi người trả bạn', '—') + cell('Số người', '—') + cell('Thu về', '—') + cell('Phần của bạn', '—', !total ? 'Nhập tổng hoá đơn' : 'Chọn người ăn cùng');
  $('#b-save').textContent = s ? `Lưu bill · thu ${fmtAmount(s.collect)}` : 'Lưu bill';
  $('#b-save').disabled = !s;
}

function redrawPeople(single) { $('#people').innerHTML = peopleHTML(single); if (!single) renderSplit(); }

export function togglePerson(el, single) {
  const n = el.dataset.name;
  if (single) people = people.includes(n) ? [] : [n];
  else people = has(people, n) ? people.filter((x) => !same(x, n)) : [...people, n];
  redrawPeople(single);
}

export function addPerson(el) {
  const single = Boolean(el.dataset.single);
  const input = $('#p-name');
  const names = parseNames(input.value);
  if (!names.length) { input.focus(); return; }
  // "minh" gõ tay trùng chip "Minh" → giữ một người, tránh chia bill sai
  const known = knownPeople(state.debts);
  const canon = names.map((n) => known.find((k) => same(k, n)) || n);
  people = single ? [canon[0]] : [...people, ...canon.filter((n) => !has(people, n))];
  input.value = '';
  redrawPeople(single);
}

export function bindBillPane() {
  bindAmountField('b-amt', { getNhom: () => null, onChange: () => renderSplit() });
  bindChips('b', renderSplit);
  $('#b-me').addEventListener('change', renderSplit);
  $('#p-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addPerson({ dataset: {} }); } });
  $('#b-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isSheetOpen()) return;
    const res = addBill({
      total: readAmount('b-amt'), names: people, includeMe: $('#b-me').checked,
      nhom: pick.nhom, nguon: pick.nguon || lastSourceFor(state, pick.nhom, sources()),
      ghi_chu: $('#b-note').value.trim(), ngay: pick.ngay,
    });
    if (!res) return;
    closeSheet();
    toast(`Đã chia bill · <b>${people.length} người</b> nợ bạn ${fmtAmount(res.split.per)} mỗi người`, { undo: res.undo });
  });
  renderSplit();
}

export function bindLoanPane() {
  bindAmountField('l-amt', { getNhom: () => null, empty: 'Tính theo nghìn: gõ 500 là 500.000đ' });
  bindChips('l', () => showChipGuess('l-nguon', pick.nguon || sources()[0], pick.nguon));
  showChipGuess('l-nguon', sources()[0], false);
  $('#p-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addPerson({ dataset: { single: 1 } }); } });
  $('#l-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isSheetOpen()) return;
    const so_tien = readAmount('l-amt');
    if (!people.length) { $('#p-name').focus(); return; }
    if (!so_tien) { $('#l-amt').focus(); return; }
    const nguon = pick.nguon || sources()[0];
    const undo = addLoan({ nguoi: people[0], so_tien, ghi_chu: $('#l-note').value.trim(), nguon, ngay: pick.ngay });
    closeSheet();
    toast(`Đã ghi <b>${esc(people[0])}</b> vay ${fmtAmount(so_tien)}`, { undo });
  });
}
