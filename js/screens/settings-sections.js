// HTML của màn Cài đặt: danh sách tóm tắt (mỗi dòng một giá trị) và nội dung từng sheet sửa.
import { fmtVND, fmtShort } from '../core.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { selectOptions } from '../ui/parts.js';

/** 21000000 → "21.000.000" (ô tiền trong cài đặt gõ đủ số, tự thêm dấu chấm) */
export const dots = (n) => (n ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '');
export const undots = (s) => Number(String(s).replace(/\D/g, '')) || 0;

export const moneyInput = (id, value, attrs = '') => `<input class="input" id="${id}" inputmode="numeric" autocomplete="off" value="${dots(value)}" placeholder="0" ${attrs}>`;
const delBtn = (act, i, label) => `<button class="icon-btn" type="button" data-act="${act}" data-i="${i}" aria-label="${esc(label)}">${icon('close')}</button>`;

/* ───── Danh sách tóm tắt ───── */

const linkRow = (act, ic, label, value, extra = '') => `<button class="set-link" type="button" data-act="${act}" ${extra}>
    ${icon(ic)}<span class="set-link-k">${label}</span><span class="set-link-v">${value}</span>${icon('chev-r', 'set-chev')}</button>`;

/** Tài khoản đang đăng nhập: tên/email, mở Google Sheet riêng, tải lại, đăng xuất (tách riêng vì là thao tác huỷ). */
function accountHTML(user) {
  const name = user.ten || user.email || 'Tài khoản';
  const sub = [user.ten ? user.email : '', user.role === 'admin' ? 'Quản trị viên' : ''].filter(Boolean).join(' · ');
  return `<section class="group" aria-labelledby="g-acc"><h2 id="g-acc">Tài khoản</h2><div class="group-box">
      <div class="set-link set-account">${icon('mail')}<span class="set-link-k">${esc(name)}</span><span class="set-link-v">${esc(sub)}</span></div>
      ${/^https:\/\/docs\.google\.com\//.test(user.sheetUrl || '') ? `<a class="set-link" href="${esc(user.sheetUrl)}" target="_blank" rel="noopener">${icon('external')}<span class="set-link-k">Mở Google Sheet của tôi</span></a>` : ''}
      <button class="set-link" type="button" data-act="sync-reload">${icon('download')}<span class="set-link-k">Tải lại từ Sheet</span></button>
      ${user.role === 'admin' ? `<button class="set-link" type="button" data-act="open-admin-users">${icon('people')}<span class="set-link-k">Người dùng</span>${icon('chev-r', 'set-chev')}</button>` : ''}
      <button class="set-link" type="button" data-act="onboard-again">${icon('info')}<span class="set-link-k">Xem lại hướng dẫn</span></button>
    </div></section>
    <section class="group"><div class="group-box">
      <button class="set-link set-link--danger" type="button" data-act="logout">${icon('logout')}<span class="set-link-k">Đăng xuất</span></button>
    </div></section>`;
}

/** @param {{allowed:number, cards:number, budgets:number, unassigned:number, sources:number, fixedTotal:number, credit:number, remind:string, user:object}} v */
export function summaryHTML(v) {
  const bud = v.unassigned < 0 ? `<span class="is-over">vượt ${fmtShort(-v.unassigned)}</span>` : `${v.budgets} nhóm`;
  return `<section class="group"><div class="group-box">
      ${linkRow('set-open', 'gauge', 'Kế hoạch tháng', `${fmtShort(v.allowed)}/tháng`, 'data-kind="plan"')}
    </div></section>
    <section class="group" aria-labelledby="g-spend"><h2 id="g-spend">Chi tiêu</h2><div class="group-box">
      ${linkRow('open-cards', 'tally', 'Thẻ ghi nhanh', `${v.cards} thẻ`, 'data-from="settings"')}
      ${linkRow('set-open', 'tag', 'Ngân sách nhóm', bud, 'data-kind="budgets"')}
      ${linkRow('set-open', 'repeat', 'Khoản cố định', fmtShort(v.fixedTotal), 'data-kind="fixed"')}
    </div></section>
    <section class="group" aria-labelledby="g-src"><h2 id="g-src">Nguồn tiền</h2><div class="group-box">
      ${linkRow('set-open', 'wallet', 'Tài khoản & số dư', `${v.sources} tài khoản`, 'data-kind="sources"')}
      ${linkRow('open-credit', 'card', 'Thẻ tín dụng', v.credit ? `${v.credit} thẻ` : 'Chưa có')}
      ${linkRow('open-reminders', 'bell', 'Nhắc hạn thẻ', v.remind)}
    </div></section>
    ${accountHTML(v.user)}`;
}

/* ───── Nội dung các sheet sửa (đọc từ bản nháp d) ───── */

export function budgetsBody(d) {
  const rows = d.budgets.map((b, i) => `<div class="set-row"><label for="s-bud-${i}">${esc(b.nhom)}</label>
      ${moneyInput(`s-bud-${i}`, b.ngan_sach_thang, `data-bud="${i}"`)}</div>`).join('');
  return `<div class="group-box">${rows}</div><div class="set-total" id="s-bud-total" aria-live="polite"></div>`;
}

const pickOptions = (list, value) => (value && !list.includes(value)
  ? `<option value="${esc(value)}" selected>${esc(value)}</option>` : '') + selectOptions(list, value);

export function fixedBody(d, cats) {
  const rows = d.fixed.map((f, i) => `<div class="set-row--fixed">
      <label class="sr-only" for="s-fx-name-${i}">Tên khoản cố định</label>
      <input class="input" id="s-fx-name-${i}" value="${esc(f.ten)}" data-fx="${i}" data-k="ten" placeholder="Tên khoản">
      ${moneyInput(`s-fx-amt-${i}`, f.so_tien, `data-fx="${i}" data-k="so_tien" aria-label="Số tiền ${esc(f.ten)}"`)}
      ${delBtn('set-fx-del', i, `Bỏ khoản ${f.ten}`)}
      <div class="sub">
        <select class="input" data-fx="${i}" data-k="nhom" aria-label="Nhóm của ${esc(f.ten)}">${pickOptions(cats, f.nhom)}</select>
        <select class="input" data-fx="${i}" data-k="nguon" aria-label="Nguồn của ${esc(f.ten)}">${pickOptions(d.allSources, f.nguon)}</select>
        <label class="fx-var"><input type="checkbox" data-fx="${i}" data-k="bien_dong"${f.bien_dong ? ' checked' : ''}>
          <span>Thay đổi mỗi tháng <small>số trên là tạm tính, nhắc nhập số thật</small></span></label>
        <label class="fx-due">Ngày trả hằng tháng <input class="input" inputmode="numeric" maxlength="2" autocomplete="off"
          value="${f.han || ''}" placeholder="${d.ngay_luong}" data-fx="${i}" data-k="han" aria-describedby="s-fx-due-note"></label>
      </div></div>`).join('');
  return `<div class="group-box">${rows}
      <div class="set-row"><button class="btn btn--ghost" type="button" data-act="set-fx-add">${icon('plus')}Thêm khoản</button></div>
    </div><p class="group-note" id="s-fx-due-note">Bấm Thêm ở Tổng quan thì mỗi khoản được ghi vào ngày trả của nó; để trống là ngày nhận lương (ngày ${d.ngay_luong}).</p>
    <div class="set-total"><span>Mỗi tháng</span><b class="money" id="s-fx-total"></b></div>`;
}
