// Mảnh giao diện dùng lại giữa các màn: trạng thái đồng bộ, chuyển tháng, chip chọn.
import { syncStatus, rejectedOps, fmtShort, fmtDayMonth, todayISO, addDays, view, monthOf } from '../core.js';
import { esc } from './dom.js';
import { icon } from './icons.js';

/* Trạng thái đồng bộ; bản thiết kế có thể ép một trạng thái để chụp màn hình. */
let statusOverride = null;
export const setStatusOverride = (s) => { statusOverride = s; };
export const getStatus = () => statusOverride || syncStatus();

export function syncPill() {
  const s = getStatus();
  const text = s.kind === 'ok' ? 'Đã đồng bộ' : s.short || s.text;
  return `<button class="sync" type="button" data-kind="${s.kind}" data-act="sync-now" aria-label="Trạng thái đồng bộ: ${esc(s.text)}"><span>${esc(text)}</span></button>`;
}

/** Nhãn ở dòng chưa có trên Sheet vì bị từ chối. */
export const REJECTED_TAG = '<span class="tag tag--over">Chưa lưu</span>';

function rejectedName({ row }) {
  if (!row) return 'thay đổi';
  const name = `“${row.ghi_chu || row.nguoi || row.ten_the || row.nhom || 'khoản'}” ${fmtShort(row.so_tien)}`;
  return row.ngay ? `${name} ngày ${fmtDayMonth(row.ngay)}` : name;
}

/** Khoản Sheet từ chối: nói rõ khoản nào, vì nó có thể nằm ở tháng khác hay màn khác. */
function rejectedBanner() {
  const list = rejectedOps();
  if (!list.length) return '';
  const names = list.slice(0, 3).map(rejectedName).join(', ') + (list.length > 3 ? '…' : '');
  return `<div class="banner banner--error" role="alert">${icon('alert')}<p>${list.length} khoản chưa lưu được lên Google Sheet: ${esc(names)}
      (${esc(list[0].err)}). Vẫn còn trên máy này; hãy sửa, xoá hoặc thử lại.</p>
      <button class="btn btn--sm" type="button" data-act="sync-now">Thử lại</button></div>`;
}

/** Dải báo khoản chưa lưu được + trạng thái ngoại tuyến / lỗi / chưa kết nối, đặt đầu màn hình. */
export function statusBanner() {
  const s = getStatus();
  return rejectedBanner() + (s.onlyRejected ? '' : connectionBanner(s));
}

function connectionBanner(s) {
  if (s.kind === 'offline') {
    return `<div class="banner">${icon('cloudoff')}<p>Đang ngoại tuyến. Cứ ghi bình thường, app sẽ tự gửi khi có mạng${s.pending ? ` (${s.pending} khoản đang chờ)` : ''}.</p></div>`;
  }
  if (s.kind === 'error') {
    return `<div class="banner banner--error">${icon('alert')}<p>${esc(s.text)}. Dữ liệu vẫn nằm trên máy.</p>
      <button class="btn btn--sm" data-act="sync-now">Thử lại</button></div>`;
  }
  if (s.kind === 'unconfigured') {
    return `<div class="banner">${icon('info')}<p>Đang lưu trên máy này. Đăng nhập để lưu lên Google Sheet và không mất dữ liệu.</p>
      <button class="btn btn--sm" type="button" data-act="open-login">Đăng nhập</button></div>`;
  }
  return '';
}

/** Tiêu đề có nút chuyển tháng (dùng chung cho Tổng quan và Lịch sử). */
export function monthSwitch() {
  const [y, m] = view.ym.split('-');
  const isNow = view.ym === monthOf(todayISO());
  const year = Number(y) !== new Date().getFullYear() ? `<small>${y}</small>` : '';
  return `<div class="month-switch">
    <button class="icon-btn" type="button" data-act="month" data-step="-1" aria-label="Tháng trước">${icon('chev-l')}</button>
    <h1 aria-live="polite">Tháng ${Number(m)}${year}</h1>
    <button class="icon-btn" type="button" data-act="month" data-step="1" aria-label="Tháng sau">${icon('chev-r')}</button>
    ${isNow ? '' : '<button class="btn btn--sm btn--ghost" type="button" data-act="month" data-step="0">Về tháng này</button>'}
  </div>`;
}

const options = (list, value) => list.map((o) => `<option value="${esc(o)}"${o === value ? ' selected' : ''}>${esc(o)}</option>`).join('');

/** Chip phủ <select> trong suốt: chạm là mở bánh xe chọn gốc của iOS ở đáy màn hình. */
export function selectChip({ id, k = '', name = k, value, list, placeholder = '', set = false, ic = '' }) {
  const shown = value || placeholder;
  // Giá trị cũ không còn trong danh sách (nhóm/nguồn đã đổi tên) vẫn hiện đúng, chọn mục đầu vẫn phát change
  const first = !value ? `<option value="" selected>${esc(placeholder)}</option>`
    : list.includes(value) ? '' : `<option value="${esc(value)}" selected>${esc(value)}</option>`;
  return `<label class="chip${set ? ' is-on' : ''}">${ic ? icon(ic) : ''}${k ? `<span class="chip-k">${esc(k)}</span>` : ''}
    <span class="chip-v">${esc(shown)}</span>${icon('chev-d')}
    <select id="${id}" aria-label="${esc(name)}">${first}${options(list, value)}</select></label>`;
}

export function dayLabel(iso) {
  const t = todayISO();
  if (iso === t) return 'Hôm nay';
  if (iso === addDays(t, -1)) return 'Hôm qua';
  return fmtDayMonth(iso);
}

export function dateChip({ id, value, set = false }) {
  return `<label class="chip${set ? ' is-on' : ''}">${icon('calendar')}<span class="chip-v">${dayLabel(value)}</span>
    <input id="${id}" type="date" value="${esc(value)}" max="${todayISO()}" aria-label="Ngày chi"></label>`;
}

export function selectOptions(list, value) { return options(list, value); }

/** Gắn sự kiện cho chip chọn: cập nhật chữ hiển thị + trạng thái "đã chọn", rồi báo giá trị mới. */
export function bindChip(id, onChange, show = (v) => v) {
  const input = document.getElementById(id);
  if (!input) return;
  input.addEventListener('change', () => {
    const isDate = input.type === 'date';
    if (isDate && !input.value) input.value = todayISO(); // iOS cho phép "Xoá" ngày
    const v = input.value;
    const chip = input.closest('.chip');
    chip.querySelector('.chip-v').textContent = isDate ? dayLabel(v) : show(v);
    chip.classList.toggle('is-on', isDate ? v !== todayISO() : Boolean(v));
    onChange(v);
  });
}

/** Cập nhật chip theo giá trị đoán được (khi người dùng chưa tự chọn). */
export function showChipGuess(id, text, chosen) {
  const chip = document.getElementById(id)?.closest('.chip');
  if (!chip) return;
  chip.querySelector('.chip-v').textContent = text;
  chip.classList.toggle('is-on', Boolean(chosen));
}
