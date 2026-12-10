// Form thêm / sửa thẻ tín dụng. Ngày chốt sao kê tự gợi ý = ngày tất toán − (số ngày miễn lãi − 30),
// sửa tay được (ngân hàng lệch 1 ngày); đã sửa tay thì không tự đổi nữa.
import {
  creditCards, upsertCard, deleteCard, nameTaken, suggestCloseDay, autoShort, graceDays, dueOf, closeOf,
  todayISO, fmtDayMonth, fmtShort, cardStatuses, CARD_COLORS, GRACE_PRESETS,
} from '../core.js';
import { $, esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet, sheetBody } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { dots, undots } from '../screens/settings-sections.js';

const COLOR_NAMES = { cam: 'Cam', do: 'Đỏ', xanh: 'Xanh dương', luc: 'Xanh lá', tim: 'Tím', xam: 'Xám' };
let f = null; // bản nháp
let back = () => {};

const num = (id, value, attrs = '') => `<input class="input" id="${id}" inputmode="numeric" autocomplete="off" value="${value}" ${attrs}>`;

function formHTML() {
  const presets = [...GRACE_PRESETS.map((g) => [String(g), `${g} ngày`]), ['khac', 'Khác']];
  const custom = !GRACE_PRESETS.includes(f.mien_lai);
  const graceBtns = presets.map(([k, label]) => `<button type="button" data-act="ccf-grace" data-g="${k}"
      aria-pressed="${k === 'khac' ? custom : !custom && Number(k) === f.mien_lai}">${label}</button>`).join('');
  const colors = CARD_COLORS.map((c) => `<button type="button" class="ccf-color" data-act="ccf-color" data-c="${c}"
      aria-pressed="${c === f.mau}" aria-label="Màu ${COLOR_NAMES[c]}"><i></i></button>`).join('');
  return `<div class="sheet-head"><h2 id="sheet-title">${f.id ? 'Sửa thẻ' : 'Thêm thẻ tín dụng'}</h2>
      <button class="icon-btn" type="button" data-act="ccf-back" aria-label="Quay lại">${icon('close')}</button></div>
    <form id="ccf" novalidate autocomplete="off">
    <div class="group-box">
      <div class="set-row--stack"><label class="field"><span>Tên thẻ</span>
        <input class="input" id="ccf-ten" value="${esc(f.ten)}" placeholder="VIB mùng 5" enterkeyhint="next"></label></div>
      <div class="set-row"><label for="ccf-vt">Viết tắt</label>
        <input class="input" id="ccf-vt" maxlength="4" value="${esc(f.viet_tat)}" placeholder="${esc(autoShort(f.ten) || 'VIB')}" autocapitalize="characters"></div>
    </div>
    <div class="group-box">
      <div class="set-row"><label for="ccf-han">Ngày tất toán</label>${num('ccf-han', f.han, 'maxlength="2" aria-describedby="ccf-hint"')}</div>
      <div class="set-row--stack"><span class="small" id="ccf-g-l">Số ngày miễn lãi tối đa</span>
        <div class="seg" role="group" aria-labelledby="ccf-g-l">${graceBtns}</div>
        ${custom ? `<label class="sr-only" for="ccf-ml">Số ngày miễn lãi</label>${num('ccf-ml', f.mien_lai, 'maxlength="2"')}` : ''}</div>
      <div class="set-row"><label for="ccf-chot">Ngày chốt sao kê</label>${num('ccf-chot', f.chot, 'maxlength="2" aria-describedby="ccf-hint"')}</div>
      <p class="ccf-hint" id="ccf-hint" aria-live="polite"></p>
    </div>
    <div class="group-box">
      <div class="set-row"><label for="ccf-hm">Hạn mức <small class="muted">(tuỳ chọn)</small></label>${num('ccf-hm', dots(f.han_muc), 'placeholder="0"')}</div>
      <div class="set-row"><span id="ccf-c-l">Màu</span><div class="ccf-colors" role="group" aria-labelledby="ccf-c-l">${colors}</div></div>
    </div>
    <p class="small" id="ccf-msg" role="alert" hidden></p>
    <div class="sheet-foot">
      ${f.id ? `<button type="button" class="btn btn--danger" data-act="ccf-del">${icon('trash')}<span>Xoá</span></button>` : ''}
      <button type="submit" class="btn btn--primary btn--lg">${f.id ? 'Lưu thay đổi' : 'Thêm thẻ'}</button>
    </div></form>`;
}

/** Dòng gợi ý dưới ngày chốt: công thức + ví dụ quẹt hôm nay thì trả ngày nào. */
function hint() {
  const el = $('#ccf-hint');
  if (!el || !f.han || !f.chot || !f.mien_lai) return;
  const s = suggestCloseDay(f.han, f.mien_lai);
  const today = todayISO();
  const due = dueOf(f, closeOf(f, today));
  el.textContent = `Gợi ý chốt ngày ${s}${f.chot !== s ? ' (đang sửa tay)' : ''}. Quẹt hôm nay → trả ${fmtDayMonth(due)}, miễn lãi ${graceDays(f, today)} ngày.`;
}

const digits = (v, max) => Math.min(max, Number(String(v).replace(/\D/g, '')) || 0);

function draw(focusSel) {
  const y = sheetBody().scrollTop;
  sheetBody().innerHTML = formHTML();
  sheetBody().scrollTop = y;
  bind();
  hint();
  if (focusSel) $(focusSel)?.focus({ preventScroll: true });
}

function onInput(e) {
  const t = e.target;
  if (t.id === 'ccf-ten') { f.ten = t.value; $('#ccf-vt').placeholder = autoShort(t.value) || 'VIB'; return; }
  if (t.id === 'ccf-vt') { f.viet_tat = t.value.toUpperCase(); return; }
  if (t.id === 'ccf-hm') { f.han_muc = undots(t.value); t.value = dots(f.han_muc); return; }
  const v = digits(t.value, t.id === 'ccf-ml' ? 90 : 31); // số ngày miễn lãi tới 90, ngày trong tháng tới 31
  t.value = v || '';
  if (t.id === 'ccf-chot') { f.chot = v; f.manual = v !== suggestCloseDay(f.han, f.mien_lai); } else {
    if (t.id === 'ccf-han') f.han = v;
    if (t.id === 'ccf-ml') f.mien_lai = v;
    if (!f.manual && f.han && f.mien_lai) { f.chot = suggestCloseDay(f.han, f.mien_lai); $('#ccf-chot').value = f.chot; }
  }
  hint();
}

function bind() {
  const form = $('#ccf');
  form.addEventListener('input', onInput);
  form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
}

function fail(msg, focusId) {
  const m = $('#ccf-msg');
  m.textContent = msg; m.hidden = false; m.style.color = 'var(--danger)';
  $(`#${focusId}`)?.focus();
}

function save() {
  const ten = f.ten.replace(/[|,;]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!ten) { fail('Đặt tên cho thẻ, ví dụ: VIB mùng 5.', 'ccf-ten'); return; }
  if (nameTaken(ten, f.id)) { fail(`"${ten}" đã là tên một nguồn tiền khác.`, 'ccf-ten'); return; }
  if (f.han < 1) { fail('Ngày tất toán từ 1 đến 31.', 'ccf-han'); return; }
  if (f.mien_lai < 15 || f.mien_lai > 90) { fail('Số ngày miễn lãi từ 15 đến 90.', 'ccf-ml'); return; }
  if (f.chot < 1) { fail('Ngày chốt sao kê từ 1 đến 31.', 'ccf-chot'); return; }
  const { manual: _m, ...card } = f;
  const r = upsertCard({ ...card, ten, viet_tat: f.viet_tat.trim() || autoShort(ten) });
  closeSheet();
  back();
  toast(`${f.id ? 'Đã lưu' : 'Đã thêm'} thẻ <b>${esc(ten)}</b>`, { undo: r.undo, ms: 4000 });
}

/** @param {string|null} id thẻ cần sửa (null = thêm mới) @param {{back?:Function}} opt mở lại màn trước khi xong */
export function openCardForm(id, opt = {}) {
  back = opt.back || (() => {});
  const cur = id ? creditCards().find((c) => c.id === id) : null;
  f = cur ? { ...cur, manual: cur.chot !== suggestCloseDay(cur.han, cur.mien_lai) }
    : { id: '', ten: '', viet_tat: '', han: 5, mien_lai: 55, chot: suggestCloseDay(5, 55), han_muc: 0, mau: CARD_COLORS[creditCards().length % CARD_COLORS.length], manual: false };
  openSheet('', { size: 'tall', label: f.id ? 'Sửa thẻ' : 'Thêm thẻ tín dụng' });
  draw(cur ? null : '#ccf-ten');
}

export function initCardForm() {
  onAct({
    'ccf-back': () => { closeSheet(); back(); },
    'ccf-grace': (el) => {
      const custom = el.dataset.g === 'khac';
      f.mien_lai = custom ? (GRACE_PRESETS.includes(f.mien_lai) ? 50 : f.mien_lai) : Number(el.dataset.g);
      if (!f.manual) f.chot = suggestCloseDay(f.han || 1, f.mien_lai);
      draw(custom ? '#ccf-ml' : `[data-act=ccf-grace][data-g="${el.dataset.g}"]`);
    },
    'ccf-color': (el) => { f.mau = el.dataset.c; draw(`[data-act=ccf-color][data-c="${f.mau}"]`); },
    'ccf-del': (el) => {
      // Thẻ còn dư nợ: chạm lần hai mới xoá (khoản đã quẹt sẽ không còn tính vào dư nợ thẻ)
      const s = cardStatuses().find((x) => x.card.id === f.id);
      if (s?.total > 0 && !el.dataset.confirm) {
        el.dataset.confirm = '1';
        el.querySelector('span').textContent = `Xoá dù còn nợ ${fmtShort(s.total)}?`;
        return;
      }
      const name = f.ten;
      const undo = deleteCard(f.id);
      closeSheet();
      back();
      toast(`Đã xoá thẻ <b>${esc(name)}</b>. Các khoản đã ghi vẫn giữ nguyên.`, { undo });
    },
  });
}
