// Ô số tiền lớn + dải gợi ý số tiền. "35" hiện "35.000đ"; gõ đủ "200000" hay "1.500.000" thì lưu đúng số đó.
// Chip gợi ý đổi bậc hoặc lấy số hay dùng.
import { fmtVND, fmtShort, state, todayISO } from '../core.js';
import { amountSuggestions, parseAmountInput, amountInputText } from '../calc-amount-suggest.js';
import { $, esc } from './dom.js';
import { helpBtn, helpText } from './help-tip.js';

const SUFFIX = { 1000: '.000đ', 1000000: ' triệu' };
const UNIT_SAY = { 1000: 'Tính theo nghìn đồng', 1000000: 'Tính theo triệu đồng' };

/** Số tiền ngắn gọn mà không làm tròn: 45K, 1,5tr; không rút gọn được chính xác thì hiện đủ
 * (fmtShort làm tròn 1.500đ thành "2K", 1.550.000đ thành "1,6tr"). */
export const fmtAmount = (v) => (v % (Math.abs(v) >= 1e6 ? 1e5 : 1000) ? fmtVND(v) : fmtShort(v));

/** Dải chip gợi ý; chip đậm = con số sẽ được lưu nếu không chọn gì thêm. */
export function suggestHTML(list, hint = '') {
  if (!list.length) return '';
  const chips = list.map((s) => {
    const cls = `sug${s.primary ? ' is-primary' : ''}${s.learned ? ' is-learned' : ''}`;
    const label = `${fmtVND(s.value)}${s.learned ? ', hay dùng' : ''}${s.primary ? ', đang chọn' : ''}`;
    return `<button type="button" class="${cls}" data-value="${s.value}" aria-label="${label}">${fmtAmount(s.value)}</button>`;
  }).join('');
  return (hint ? `<span class="sug-hint">${esc(hint)}</span>` : '') + chips;
}

export function amountFieldHTML({ id, value = 0, label = 'Số tiền', unit = 1000, help = '' }) {
  const shown = amountInputText(value, unit);
  return `<div class="amt">
    <div class="lbl"><label class="eyebrow" for="${id}">${esc(label)}</label>${help ? helpBtn(`${id}-help`, label) : ''}</div>
    ${help ? helpText(`${id}-help`, help) : ''}
    <div class="amt-box" data-for="${id}">
      <input id="${id}" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="0" value="${shown}" maxlength="15" aria-describedby="${help ? `${id}-help ` : ''}${id}-unit ${id}-out">
      <span class="amt-unit" aria-hidden="true">${SUFFIX[unit] || ''}</span>
      <span class="amt-mirror" aria-hidden="true"></span>
    </div>
    <span class="sr-only" id="${id}-unit">${UNIT_SAY[unit] || ''}</span>
    <output class="amt-out" id="${id}-out" for="${id}"></output>
    <div class="suggest" id="${id}-sug" role="group" aria-label="Gợi ý số tiền"></div>
  </div>`;
}

/** Đọc số tiền (đồng) từ ô; 0 nếu trống/không hợp lệ. */
export function readAmount(id, unit = 1000) {
  return parseAmountInput($(`#${id}`)?.value, unit)?.value || 0;
}

/**
 * Gắn hành vi cho ô số tiền.
 * @param {{unit?:number, getNhom?:()=>string|null, onChange?:(v:number)=>void, habits?:boolean}} opt
 * habits: ô còn trống thì gợi ý số hay chi (tắt cho hoá đơn chung, cho vay: số hay chi không liên quan)
 */
export function bindAmountField(id, { unit = 1000, getNhom = () => null, onChange = () => {}, habits = true } = {}) {
  const input = $(`#${id}`);
  const box = input.closest('.amt-box');
  const unitEl = box.querySelector('.amt-unit');
  const out = $(`#${id}-out`);
  const sug = $(`#${id}-sug`);
  const mirror = box.querySelector('.amt-mirror');

  // Ô co giãn theo chữ để phần đuôi dính sát con số. Đo bằng một bản sao ẩn cùng font với ô
  // (số đều nhau, font web), nên không lệch như khi đo bằng canvas lúc font chưa tải xong.
  const fit = () => {
    mirror.textContent = input.value || input.placeholder;
    const w = mirror.getBoundingClientRect().width;
    if (w) input.style.setProperty('--w', `${Math.ceil(w) + 4}px`); // ô đang ẩn thì đo ra 0: giữ bề rộng cũ
  };

  const update = () => {
    // Chỉ bỏ ký tự lạ (chữ, dấu cách); giữ nguyên mọi dấu chấm/phẩy để "1.500.000" không bị cắt
    const clean = input.value.replace(/[^\d.,]/g, '');
    if (clean !== input.value) input.value = clean;
    const t = parseAmountInput(clean, unit);
    // Đuôi ".000đ" chỉ đúng khi số đang gõ được nhân theo đơn vị; gõ đủ số đồng thì đuôi là "đ"
    const suffix = !clean || t?.kind === 'unit' ? SUFFIX[unit] || '' : t?.kind === 'dong' && /^\d+$/.test(clean) ? 'đ' : '';
    unitEl.textContent = suffix;
    unitEl.hidden = !suffix;
    fit();
    const v = t?.value || 0;
    // Ô đã hiện "35.000đ"; dòng quy đổi chỉ cần khi số trên ô chưa tự nói lên số tiền
    const plain = t?.kind === 'unit' && unit === 1000;
    out.textContent = v ? (plain ? '' : `= ${fmtVND(v)}`) : (clean ? 'Chưa đọc được số tiền' : '');
    // Số hay dùng lấy từ chi tiêu: chỉ hợp với ô nhập khoản chi (theo nghìn), không hợp ô thu nhập/tiết kiệm
    const list = !clean && !habits ? [] : amountSuggestions(clean, { tx: unit === 1000 ? state.tx : [], nhom: getNhom(), unit, today: todayISO() });
    sug.innerHTML = suggestHTML(list, clean ? '' : (list.length ? 'Hay dùng' : ''));
    onChange(v);
  };

  // Ô chỉ rộng vừa con số nên phần lớn cú chạm rơi vào khung: đặt con trỏ ở CUỐI số đang có,
  // nếu không iOS/Chrome để con trỏ ở đầu và số gõ tiếp bị chèn lên trước ("200" + "00" thành "00200").
  box.addEventListener('click', (e) => {
    if (e.target === input) return; // chạm thẳng vào chữ: giữ vị trí con trỏ người dùng chọn
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  });
  input.addEventListener('input', update);
  // Giữ bàn phím mở khi chạm gợi ý
  sug.addEventListener('pointerdown', (e) => { if (e.target.closest('.sug')) e.preventDefault(); });
  sug.addEventListener('click', (e) => {
    const b = e.target.closest('.sug');
    if (!b) return;
    input.value = amountInputText(Number(b.dataset.value), unit);
    update();
  });
  update();
  document.fonts?.ready.then(fit); // font web tải xong sau lần vẽ đầu: đo lại
  return { update, refresh: update };
}
