// Thông báo ngắn phía trên thanh tab, có nút Hoàn tác.
import { $, esc } from './dom.js';

let timer = 0;
let undoFn = null;
let shownAt = 0;
let hideAfter = 0;
const UNDO_MS = 10000;
const MESSAGE_MS = 5000;
/** Nút Hoàn tác hiện đúng chỗ nút Ghi vừa bấm: chạm đúp vào Ghi không được tính là hoàn tác. */
const UNDO_GUARD_MS = 700;

function scheduleHide() {
  clearTimeout(timer);
  timer = setTimeout(hideToast, hideAfter);
}

function resumeHide() {
  const el = $('#toast');
  if (el.classList.contains('is-on') && !el.contains(document.activeElement)) scheduleHide();
}

export function initToast() {
  const el = $('#toast');
  el.addEventListener('focusin', () => clearTimeout(timer));
  el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') clearTimeout(timer); });
  ['pointerleave', 'focusout'].forEach((type) => el.addEventListener(type, () => setTimeout(resumeHide)));
  $('#toast-undo').addEventListener('click', () => {
    if (performance.now() - shownAt < UNDO_GUARD_MS) return;
    const fn = undoFn;
    hideToast();
    if (fn) { fn(); toast('Đã hoàn tác', { ms: 1800 }); }
  });
}

/**
 * @param {string} html nội dung (đã escape phần dữ liệu người dùng)
 * @param {{undo?:Function, ms?:number}} opt
 */
export function toast(html, { undo = null, ms = undo ? UNDO_MS : MESSAGE_MS } = {}) {
  const el = $('#toast');
  $('#toast-msg').innerHTML = html;
  undoFn = typeof undo === 'function' ? undo : null;
  $('#toast-undo').hidden = !undoFn;
  el.classList.add('is-on');
  shownAt = performance.now();
  hideAfter = ms;
  scheduleHide();
}

export const isToastShown = () => $('#toast').classList.contains('is-on');

export function hideToast() {
  clearTimeout(timer);
  undoFn = null;
  $('#toast')?.classList.remove('is-on');
}

/** Toast chuẩn sau khi ghi: "Đã ghi 35K · Cà phê" */
export function savedToast(label, detail, undo) {
  toast(`Đã ghi <b>${esc(label)}</b> · ${esc(detail)}`, { undo });
}
