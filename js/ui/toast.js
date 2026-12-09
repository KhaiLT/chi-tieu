// Thông báo ngắn phía trên thanh tab, có nút Hoàn tác.
import { $, esc } from './dom.js';

let timer = 0;
let undoFn = null;

export function initToast() {
  $('#toast-undo').addEventListener('click', () => {
    const fn = undoFn;
    hideToast();
    if (fn) { fn(); toast('Đã hoàn tác', { ms: 1800 }); }
  });
}

/**
 * @param {string} html nội dung (đã escape phần dữ liệu người dùng)
 * @param {{undo?:Function, ms?:number}} opt
 */
export function toast(html, { undo = null, ms = 5000 } = {}) {
  const el = $('#toast');
  $('#toast-msg').innerHTML = html;
  undoFn = typeof undo === 'function' ? undo : null;
  $('#toast-undo').hidden = !undoFn;
  el.classList.add('is-on');
  clearTimeout(timer);
  timer = setTimeout(hideToast, ms);
}

export function hideToast() {
  clearTimeout(timer);
  undoFn = null;
  $('#toast')?.classList.remove('is-on');
}

/** Toast chuẩn sau khi ghi: "Đã ghi 35K · Cà phê" */
export function savedToast(label, detail, undo) {
  toast(`Đã ghi <b>${esc(label)}</b> · ${esc(detail)}`, { undo });
}
