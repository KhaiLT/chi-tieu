// Tiện ích DOM dùng chung: chọn phần tử, sự kiện uỷ quyền data-act, định dạng tiền, đếm số.
import { fmtVND, fmtShort, escapeHtml } from '../core.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = escapeHtml;
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Hành động uỷ quyền: <button data-act="ten"> → acts.ten(el, event) */
const acts = {};
export function onAct(map) { Object.assign(acts, map); }
export function initActs() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    const fn = acts[el.dataset.act];
    if (!fn) return;
    e.preventDefault();
    try { fn(el, e); } catch (err) { console.error('Lỗi thao tác', el.dataset.act, err); }
  });
}
export const runAct = (name, el = document.body) => acts[name]?.(el);

export const money = (v, cls = '') => `<span class="money ${cls}">${fmtVND(v)}</span>`;
export const short = (v, cls = '') => `<span class="money ${cls}">${fmtShort(v)}</span>`;

/** Số lớn kiểu đồng hồ: "9.412" đậm + ".000đ" mờ, để mắt đọc phần có nghĩa trước. */
export function readout(v) {
  const m = fmtVND(v).match(/^(.*?)((?:\.\d{3})?)đ$/);
  return `<span class="ro-main">${m[1]}</span><span class="ro-tail">${m[2]}đ</span>`;
}

/** Đếm từ giá trị lần trước (theo key) đến giá trị mới; tắt khi giảm chuyển động. */
const lastValues = new Map();
export function countTo(el, to, key, fmt = readout) {
  if (!el) return;
  const from = lastValues.has(key) ? lastValues.get(key) : to;
  lastValues.set(key, to);
  if (from === to || reducedMotion()) { el.innerHTML = fmt(to); return; }
  const dur = 650;
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - t0) / dur);
    const eased = 1 - (1 - p) ** 3;
    el.innerHTML = fmt(Math.round(from + (to - from) * eased));
    if (p < 1 && el.isConnected) requestAnimationFrame(step);
  };
  el.innerHTML = fmt(from);
  requestAnimationFrame(step);
}

function selectorOf(el) {
  if (el.id) return `#${CSS.escape(el.id)}`;
  const data = (node) => [...node.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
  if (el.tagName === 'SUMMARY') return data(el.parentElement) && `details${data(el.parentElement)} > summary`;
  return data(el);
}

function focusAgain(el) {
  if (el.tabIndex < 0) el.tabIndex = -1;
  el.focus({ preventScroll: true });
}

/** Giữ trạng thái mở của <details data-key> và tiêu điểm khi vẽ lại. */
export function renderKeepingOpen(root, html) {
  const open = new Set($$('details[data-key][open]', root).map((d) => d.dataset.key));
  const focused = root.contains(document.activeElement) && document.activeElement !== root ? selectorOf(document.activeElement) : '';
  root.innerHTML = html;
  open.forEach((k) => { const d = root.querySelector(`details[data-key="${CSS.escape(k)}"]`); if (d) d.open = true; });
  const target = focused && root.querySelector(focused);
  if (target) focusAgain(target);
}

export const initial = (name) => esc(String(name || '?').trim().charAt(0).toUpperCase());

/** Chép chữ vào bộ nhớ tạm; dự phòng cho trình duyệt cũ. */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* thử cách cũ */ }
  const ta = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  ta.style.cssText = 'position:fixed;opacity:0;font-size:16px';
  document.body.append(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}
