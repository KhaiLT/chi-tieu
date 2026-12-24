// Đăng xuất: gửi nốt hàng đợi nếu được; còn khoản chưa gửi thì nói rõ sẽ mất.
import { flush, pendingCount, rejectedOps, logout } from '../core.js';
import { onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';

let warned = 0; // số khoản chưa lưu đã nói với người dùng
const unsavedCount = () => pendingCount() + rejectedOps().length;

async function openLogout() {
  if (window.__demo) { toast('Bản mẫu không đăng xuất'); return; }
  if (pendingCount() && navigator.onLine !== false) await flush();
  const n = unsavedCount();
  warned = n;
  const msg = n
    ? `<b>${n} khoản</b> chưa lưu lên Google Sheet sẽ bị xoá khỏi máy này. Muốn giữ lại thì ở lại và đợi tới khi app báo “Đã đồng bộ”.`
    : 'Dữ liệu đã nằm trên Google Sheet của bạn; đăng nhập lại là thấy đủ. Dữ liệu trên máy này sẽ được xoá.';
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Đăng xuất?</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    <div class="set-row--stack"><p>${msg}</p></div>
    <div class="sheet-foot"><button class="btn" type="button" data-act="close-sheet">Ở lại</button>
      <button class="btn btn--danger btn--lg" type="button" data-act="logout-confirm">${icon('logout')}<span>Đăng xuất</span></button></div>`,
  { size: 'auto', label: 'Đăng xuất' });
}

export function initLogout() {
  onAct({
    logout: openLogout,
    'logout-confirm': async (el) => {
      if (unsavedCount() > warned) { await openLogout(); return; } // tab khác vừa ghi thêm: hỏi lại với số mới
      el.disabled = true;
      el.textContent = 'Đang đăng xuất…';
      await logout();
      location.reload();
    },
  });
}
