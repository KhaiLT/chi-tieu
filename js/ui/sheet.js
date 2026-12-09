// Bottom sheet dùng chung: mở/đóng, kéo thanh grip xuống để đóng, né bàn phím iOS, trả focus.
import { $ } from './dom.js';
import { hideToast } from './toast.js';

let onCloseFn = null;
let lastFocus = null;

export const sheetBody = () => $('#sheet-body');
export const isSheetOpen = () => $('#sheet').classList.contains('is-open');

/**
 * @param {string} html nội dung
 * @param {{size?:'auto'|'tall', label:string, onClose?:Function}} opt
 */
export function openSheet(html, { size = 'auto', label = '', onClose = null } = {}) {
  const sheet = $('#sheet');
  if (!isSheetOpen()) lastFocus = document.activeElement;
  else onCloseFn?.();
  onCloseFn = onClose;
  sheet.dataset.size = size;
  sheet.setAttribute('aria-label', label);
  sheetBody().innerHTML = html;
  sheetBody().scrollTop = 0;
  document.documentElement.classList.add('has-sheet');
  document.querySelectorAll('.app-main, .tabbar').forEach((el) => el.setAttribute('inert', ''));
  sheet.classList.add('is-open');
  hideToast(); // toast nằm đè lên vùng nút Ghi/Lưu của sheet: chạm nhầm "Hoàn tác" sẽ xoá khoản trước
  // VoiceOver: nếu nơi gọi không tự focus ô nhập nào, đưa focus vào hộp thoại
  queueMicrotask(() => { if (!sheet.contains(document.activeElement)) sheet.focus({ preventScroll: true }); });
  return sheetBody();
}

export function closeSheet() {
  const sheet = $('#sheet');
  if (!isSheetOpen()) return;
  document.activeElement?.blur?.();
  sheet.classList.remove('is-open');
  sheet.style.removeProperty('--drag');
  document.documentElement.classList.remove('has-sheet');
  document.querySelectorAll('.app-main, .tabbar').forEach((el) => el.removeAttribute('inert'));
  const fn = onCloseFn; onCloseFn = null;
  fn?.();
  if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
}

/** Kéo grip: theo ngón tay, thả quá 90px (hoặc vuốt nhanh) thì đóng. */
function bindDrag() {
  const sheet = $('#sheet');
  const grip = $('#sheet-grip');
  let y0 = 0; let t0 = 0; let dy = 0; let active = false;
  grip.addEventListener('pointerdown', (e) => {
    active = true; y0 = e.clientY; t0 = performance.now(); dy = 0;
    grip.setPointerCapture(e.pointerId);
    sheet.classList.add('is-dragging');
  });
  grip.addEventListener('pointermove', (e) => {
    if (!active) return;
    dy = Math.max(0, e.clientY - y0);
    sheet.style.setProperty('--drag', `${dy}px`);
  });
  const end = () => {
    if (!active) return;
    active = false;
    sheet.classList.remove('is-dragging');
    const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
    if (dy > 90 || (fast && dy > 24)) closeSheet();
    else sheet.style.removeProperty('--drag');
  };
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
  grip.addEventListener('click', () => { if (dy < 4) closeSheet(); });
}

/** Bàn phím iOS thu nhỏ visualViewport: đẩy sheet lên đúng bằng chiều cao bàn phím. */
function bindKeyboard() {
  const vv = window.visualViewport;
  if (!vv) return;
  const update = () => {
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    const open = kb > 80;
    document.documentElement.style.setProperty('--kb', `${open ? Math.round(kb) : 0}px`);
    document.documentElement.classList.toggle('has-kb', open);
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
}

export function initSheet() {
  bindDrag();
  bindKeyboard();
  $('#scrim').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isSheetOpen()) closeSheet(); });
}
