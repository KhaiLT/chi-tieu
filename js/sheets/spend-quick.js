// Chế độ ghi nhanh trong sheet: lưới 1 chạm, chip nhóm/nguồn/ngày, xem trước, gợi ý số tiền, ô gõ 1 dòng (neo đáy, sát bàn phím).
import {
  state, categories, sources, lastSourceFor, parseQuick, addTx, todayISO,
  fmtVND, OTHER_CATEGORY, readJSON, writeJSON,
} from '../core.js';
import { amountSuggestions, amountToken, lastBareNumber, parseAmountInput } from '../calc-amount-suggest.js';
import { gridCards } from '../quick-cards.js';
import { icon } from '../ui/icons.js';
import { $, esc } from '../ui/dom.js';
import { selectChip, dateChip, bindChip, showChipGuess } from '../ui/parts.js';
import { suggestHTML, fmtAmount } from '../ui/amount-field.js';
import { closeSheet, isSheetOpen } from '../ui/sheet.js';
import { savedToast } from '../ui/toast.js';
import { cardPickHTML, updateCardPick, bindCardPick, cardParseCtx } from '../ui/card-pick.js';

/** Lựa chọn tay của người dùng trong lần mở sheet này (null = để app tự đoán). */
export const pick = { nhom: null, nguon: null, ngay: todayISO() };
export const resetPick = () => Object.assign(pick, { nhom: null, nguon: null, ngay: todayISO() });

/** Chưa chọn nhóm: ô gõ nhanh tự đoán được, các form khác phải chọn. */
const noGroup = (prefix) => (prefix === 'q' ? 'Tự nhận' : 'Chọn danh mục');

export function chipsHTML(prefix, guess = {}, { nhom = true, nguonLabel = 'Nguồn tiền', nguonList = sources() } = {}) {
  return `<div class="entry-chips">
    ${nhom ? selectChip({ id: `${prefix}-nhom`, k: 'Danh mục', name: 'Danh mục chi', value: pick.nhom || guess.nhom, list: categories(), placeholder: noGroup(prefix), set: Boolean(pick.nhom) }) : ''}
    ${selectChip({ id: `${prefix}-nguon`, k: nguonLabel, name: nguonLabel, value: pick.nguon || guess.nguon, list: nguonList, placeholder: 'Chọn', set: Boolean(pick.nguon) })}
    ${dateChip({ id: `${prefix}-ngay`, k: 'Ngày', value: pick.ngay, set: pick.ngay !== todayISO() })}
  </div>`;
}

export function bindChips(prefix, after = () => {}) {
  bindChip(`${prefix}-nhom`, (v) => { pick.nhom = v || null; after(); }, (v) => v || noGroup(prefix));
  bindChip(`${prefix}-nguon`, (v) => { pick.nguon = v || null; after(); }, (v) => v || 'Chọn');
  bindChip(`${prefix}-ngay`, (v) => { pick.ngay = v || todayISO(); after(); });
}

const KEYS_KEY = 'ct.ui.quick-keys';
const KEYBOARDS = {
  number: { mode: 'decimal', hint: '35 = 35.000đ', button: 'ABC', say: 'ABC, đổi sang bàn phím chữ', next: 'text' },
  text: { mode: 'text', hint: 'cafe 35 thẻ', button: '123', say: '123, đổi sang bàn phím số', next: 'number' },
};
const keyboardKind = () => (readJSON(KEYS_KEY, '') === 'text' ? 'text' : 'number');

function showKeyboard(kind) {
  const { mode, hint, button, say } = KEYBOARDS[kind];
  Object.assign($('#q'), { inputMode: mode, placeholder: hint });
  $('#q-keys').textContent = button;
  $('#q-keys').setAttribute('aria-label', say);
}

function switchKeyboard() {
  const kind = KEYBOARDS[keyboardKind()].next;
  const input = $('#q');
  writeJSON(KEYS_KEY, kind);
  input.blur();
  showKeyboard(kind);
  input.focus({ preventScroll: true });
  input.setSelectionRange(input.value.length, input.value.length);
}

let shownButtons = []; // danh sách lúc vẽ: dữ liệu đổi giữa chừng (đồng bộ, hoàn tác) không làm lưu nhầm nút
let saving = false; // chặn chạm 2 lần / chạm 2 nút liên tiếp

function quickGridHTML() {
  shownButtons = gridCards(categories());
  saving = false;
  if (!shownButtons.length) {
    return `<button type="button" class="qbtn qbtn--add" data-act="open-cards" data-from="entry">${icon('plus')}<span>Tạo thẻ ghi nhanh</span></button>`;
  }
  return shownButtons.map((b, i) => `<button type="button" class="qbtn${b.learned ? ' is-learned' : ''}" data-act="quick-save" data-i="${i}"
      aria-label="Ghi ${esc(b.ghi_chu || b.nhom)} ${fmtVND(b.so_tien)}">
      <span class="qbtn-name">${esc(b.ghi_chu || b.nhom)}</span><span class="qbtn-amt money">${fmtAmount(b.so_tien)}</span></button>`).join('');
}

export function quickPaneHTML() {
  return `<div class="entry">
    <div class="qgrid" role="group" aria-label="Ghi nhanh 1 chạm">${quickGridHTML()}</div>
    ${chipsHTML('q')}
    ${cardPickHTML('q-cc')}
    <p class="preview sr-only" id="q-preview" aria-live="polite"></p>
    <div class="suggest" id="q-sug" role="group" aria-label="Gợi ý số tiền"></div>
    <form class="composer" id="q-form" autocomplete="off">
      <label class="sr-only" for="q">Gõ khoản chi, ví dụ cafe 35 thẻ</label>
      <button class="btn composer-keys" type="button" id="q-keys"></button>
      <input class="input" id="q" type="text" enterkeyhint="done" autocapitalize="off" autocorrect="off" spellcheck="false">
      <button class="btn btn--primary" type="submit" id="q-save">Ghi</button>
    </form>
    <div class="entry-foot">
      <button type="button" class="link-btn" data-act="spend-detail">Nhập chi tiết</button>
      <button type="button" class="link-btn" data-act="open-cards" data-from="entry">${icon('pencil')}Sửa thẻ</button>
    </div>
  </div>`;
}

const parsed = () => parseQuick($('#q').value, { categories: categories(), sources: sources(), ...cardParseCtx(pick.ngay) });

/** Kết quả cuối cùng sẽ lưu: lựa chọn tay > từ khoá trong câu > mặc định. */
function resolve(p) {
  const nhom = pick.nhom || p.nhom || OTHER_CATEGORY;
  return { ...p, nhom, nguon: pick.nguon || p.nguon || lastSourceFor(state, nhom, sources()), ngay: pick.ngay };
}

function refresh() {
  const text = $('#q').value.trim();
  const p = parsed();
  const r = resolve(p);
  showChipGuess('q-nhom', pick.nhom || p.nhom || (p.so_tien ? r.nhom : noGroup('q')), pick.nhom);
  showChipGuess('q-nguon', r.nguon, pick.nguon);
  updateCardPick('q-cc', r.nguon, pick.ngay);
  const prev = $('#q-preview');
  // Đủ số tiền thì ô Danh mục / Nguồn tiền và nút Ghi đã nói hết: dòng này chỉ còn cho VoiceOver
  prev.classList.toggle('sr-only', !text || Boolean(p.so_tien));
  if (!text) prev.innerHTML = '';
  else if (!p.so_tien) prev.innerHTML = '<span class="is-missing">Thêm số tiền nữa nhé</span>';
  else {
    const guessNhom = pick.nhom || p.nhom ? '' : ' is-guess';
    prev.innerHTML = `<b>${fmtVND(p.so_tien)}</b><span class="${guessNhom}">${esc(r.nhom)}</span><span>${esc(r.nguon)}</span>`;
  }
  $('#q-save').textContent = p.so_tien ? `Ghi ${fmtAmount(p.so_tien)}` : 'Ghi';
  // Gợi ý: theo số trần đang gõ; chưa có số thì đưa số hay dùng của nhóm đoán được
  // Câu đã có số kèm đơn vị ("cafe 35k 2 ly") thì số đó được lưu: không gợi ý theo số trần "2"
  const lastBare = lastBareNumber($('#q').value);
  const bare = lastBare && parseAmountInput(lastBare.raw)?.value === p.so_tien ? lastBare : null;
  const nhom = pick.nhom || p.nhom;
  const list = bare || (text && !p.so_tien && nhom)
    ? amountSuggestions(bare?.raw || '', { tx: state.tx, nhom, today: todayISO() }) : [];
  $('#q-sug').innerHTML = suggestHTML(list, bare ? '' : (list.length ? 'Hay dùng' : ''));
}

function applySuggestion(v) {
  const input = $('#q');
  const bare = lastBareNumber(input.value);
  input.value = bare
    ? input.value.slice(0, bare.start) + amountToken(v) + input.value.slice(bare.end)
    : `${input.value.trim()} ${amountToken(v)}`;
  refresh();
}

function showSaved(row, label, undo) {
  if ($('#q-form')) closeSheet();
  savedToast(fmtAmount(row.so_tien), label, undo);
}

export function bindQuickPane() {
  const input = $('#q');
  showKeyboard(keyboardKind());
  $('#q-keys').addEventListener('click', switchKeyboard);
  input.addEventListener('input', refresh);
  bindChips('q', refresh);
  bindCardPick('q-cc', 'q-nguon', (name) => { pick.nguon = name; refresh(); });
  $('#q-sug').addEventListener('pointerdown', (e) => { if (e.target.closest('.sug')) e.preventDefault(); });
  $('#q-sug').addEventListener('click', (e) => {
    const b = e.target.closest('.sug');
    if (b) { applySuggestion(Number(b.dataset.value)); input.focus({ preventScroll: true }); }
  });
  $('#q-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isSheetOpen()) return; // Enter lần 2 khi sheet đang đóng
    const r = resolve(parsed());
    if (!r.so_tien) {
      const f = $('#q-form');
      f.classList.remove('is-shake'); void f.offsetWidth; f.classList.add('is-shake');
      refresh(); input.focus(); return;
    }
    const row = { so_tien: r.so_tien, nhom: r.nhom, nguon: r.nguon, ngay: r.ngay, ghi_chu: r.ghi_chu };
    showSaved(row, r.ghi_chu || r.nhom, addTx(row));
  });
  refresh();
}

/** 1 chạm: lưu ngay. Nguồn: chọn tay trên chip > nguồn gắn với thẻ > nguồn hay dùng của nhóm. */
export function quickSave(el) {
  const b = shownButtons[Number(el.dataset.i)];
  if (!b || saving) return;
  saving = true;
  el.classList.add('is-saved');
  const own = b.nguon && sources().includes(b.nguon) ? b.nguon : '';
  const nguon = pick.nguon || own || lastSourceFor(state, b.nhom, sources());
  const row = { so_tien: b.so_tien, nhom: b.nhom, nguon, ngay: pick.ngay, ghi_chu: b.ghi_chu };
  const undo = addTx(row); // lưu ngay; chỉ phần đóng sheet mới chờ hiệu ứng nhấn, đóng app giữa chừng không mất khoản
  setTimeout(() => showSaved(row, b.ghi_chu || b.nhom, undo), 140);
}
