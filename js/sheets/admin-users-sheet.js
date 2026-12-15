// Sheet "Người dùng" (chỉ quản trị viên): ai đang dùng app, giới hạn số tài khoản, khoá/mở tài khoản.
// Khoá có bước xác nhận ngay tại dòng đó; người bị khoá bị đăng xuất ở lần gọi máy chủ tiếp theo.
import { esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, sheetBody, isSheetOpen } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { callApi } from '../sync.js';

let data = null; // { users, max } | { error }
let confirming = '';
let busy = '';
let shown = false; // sheet này đang mở (tải xong muộn thì không vẽ đè lên sheet khác)

const day = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '');

function rowHTML(u) {
  const meta = [u.role === 'admin' ? 'Quản trị viên' : '', `Tạo ${day(u.created)}`, u.lastLogin ? `đăng nhập ${day(u.lastLogin)}` : 'chưa đăng nhập lại',
    u.onboarded ? '' : 'chưa thiết lập'].filter(Boolean).join(' · ');
  const locked = u.status === 'locked';
  const wait = busy === u.email ? ' disabled' : '';
  let actions = '';
  if (u.role !== 'admin' && confirming === u.email) {
    actions = `<div class="adm-confirm" role="group" aria-label="Xác nhận khoá ${esc(u.email)}">
        <span>Khoá và đăng xuất người này trên mọi máy?</span>
        <button class="btn btn--sm" type="button" data-act="adm-cancel">Huỷ</button>
        <button class="btn btn--sm btn--danger" type="button" data-act="adm-set" data-email="${esc(u.email)}" data-status="locked"${wait}>Khoá</button></div>`;
  } else if (u.role !== 'admin') {
    actions = locked
      ? `<button class="btn btn--sm" type="button" data-act="adm-set" data-email="${esc(u.email)}" data-status="active"${wait}>Mở khoá</button>`
      : `<button class="btn btn--sm" type="button" data-act="adm-ask" data-email="${esc(u.email)}">Khoá</button>`;
  }
  const sheet = /^https:\/\/docs\.google\.com\//.test(u.sheetUrl)
    ? `<a class="icon-btn" href="${esc(u.sheetUrl)}" target="_blank" rel="noopener" aria-label="Mở Google Sheet của ${esc(u.email)}">${icon('external')}</a>` : '';
  return `<li class="adm-row${locked ? ' is-locked' : ''}">
      <div class="adm-main"><b>${esc(u.ten || u.email)}</b>${locked ? '<span class="tag tag--over">Đã khoá</span>' : ''}
        <small>${u.ten ? `${esc(u.email)} · ` : ''}${esc(meta)}</small></div>
      ${sheet}${actions}</li>`;
}

function bodyHTML() {
  const head = `<div class="sheet-head"><h2 id="sheet-title">Người dùng</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>`;
  if (!data) return `${head}<p class="group-note" aria-live="polite">Đang tải danh sách…</p>`;
  if (data.error) {
    return `${head}<div class="credit-note">${icon('alert')}<span>${esc(data.error)}</span></div>
      <div class="sheet-foot"><button class="btn btn--primary" type="button" data-act="adm-reload">Thử lại</button></div>`;
  }
  const users = [...data.users].sort((a, b) => (a.role === 'admin' ? -1 : b.role === 'admin' ? 1 : String(b.created).localeCompare(a.created)));
  const locked = users.filter((u) => u.status === 'locked').length;
  return `${head}
    <p class="adm-count" aria-live="polite"><b>${users.length} / ${data.max}</b> tài khoản${locked ? ` · ${locked} đã khoá` : ''}</p>
    <ul class="adm-list">${users.map(rowHTML).join('')}</ul>
    <p class="group-note">Ai có email cũng tự đăng ký được cho tới khi đủ ${data.max} tài khoản (Script Property MAX_USERS).
      Mỗi người có một Google Sheet riêng trong Drive của bạn; khoá chỉ chặn đăng nhập, dữ liệu vẫn giữ.</p>`;
}

const redraw = (focusSel) => {
  if (!shown || !isSheetOpen()) return;
  const y = sheetBody().scrollTop;
  sheetBody().innerHTML = bodyHTML();
  sheetBody().scrollTop = y;
  if (focusSel) sheetBody().querySelector(focusSel)?.focus({ preventScroll: true });
};

async function load() {
  try {
    const r = await callApi({ action: 'admin_users' });
    data = { users: r.users || [], max: r.max };
  } catch (e) {
    data = { error: e.code === 'forbidden' ? 'Chỉ quản trị viên xem được danh sách này.' : `Không tải được danh sách: ${e.message || 'lỗi kết nối'}` };
  }
  redraw();
}

/** @param {{users:Array, max:number}} [preset] dữ liệu dựng sẵn (bản thiết kế, không gọi máy chủ) */
export function openAdminUsers(preset) {
  data = preset || null; confirming = ''; busy = '';
  shown = true;
  openSheet(bodyHTML(), { size: 'tall', label: 'Người dùng', onClose: () => { shown = false; } });
  if (!preset) load();
}

async function setStatus(email, status) {
  busy = email; redraw();
  try {
    await callApi({ action: 'admin_set', email, status });
    const u = data.users.find((x) => x.email === email);
    if (u) u.status = status;
    toast(status === 'locked' ? `Đã khoá ${esc(email)}` : `Đã mở khoá ${esc(email)}`);
  } catch (e) {
    toast(`Không đổi được: ${esc(e.message || 'lỗi kết nối')}`);
  }
  busy = ''; confirming = '';
  redraw(`[data-email="${CSS.escape(email)}"]`);
}

export function initAdminUsers() {
  onAct({
    'open-admin-users': () => openAdminUsers(),
    'adm-reload': () => { data = null; redraw(); load(); },
    'adm-ask': (el) => { confirming = el.dataset.email; redraw('[data-act=adm-cancel]'); },
    'adm-cancel': () => { const e = confirming; confirming = ''; redraw(`[data-act=adm-ask][data-email="${CSS.escape(e)}"]`); },
    'adm-set': (el) => setStatus(el.dataset.email, el.dataset.status),
  });
}
