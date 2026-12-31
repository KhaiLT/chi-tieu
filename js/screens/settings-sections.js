// HTML của màn Cài đặt: danh sách tóm tắt (mỗi dòng một giá trị) và nội dung từng sheet sửa.
import { fmtVND, fmtShort, parseQuick, VARIABLE_FIXED, categories } from '../core.js';
import { sheetBody } from '../ui/sheet.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { selectOptions } from '../ui/parts.js';
import { versionHTML } from './settings-version.js';
import { helpBtn, helpText } from '../ui/help-tip.js';

/** 21000000 → "21.000.000" (ô tiền trong cài đặt gõ đủ số, tự thêm dấu chấm) */
export const dots = (n) => (n ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '');
export const undots = (s) => Number(String(s).replace(/\D/g, '')) || 0;

/** Ô tiền gõ đủ số đồng luôn có đuôi "đ", để phân biệt với ô lớn tính theo nghìn ở sheet Ghi. */
export const withDong = (input) => `<div class="money-in">${input}<i aria-hidden="true">đ</i></div>`;
export const moneyInput = (id, value, attrs = '', placeholder = '0') => withDong(`<input class="input" id="${id}" inputmode="numeric" autocomplete="off" value="${dots(value)}" placeholder="${placeholder}" ${attrs}>`);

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
      ${versionHTML()}
    </div></section>
    <section class="group"><div class="group-box">
      <button class="set-link set-link--danger" type="button" data-act="logout">${icon('logout')}<span class="set-link-k">Đăng xuất</span></button>
    </div></section>`;
}

/** @param {{allowed:number, cards:number, budgets:number, unassigned:number, sources:number, fixedTotal:number, credit:number, remind:string, user:object}} v */
export function summaryHTML(v) {
  const bud = v.unassigned < 0 ? `<span class="is-over">vượt ${fmtShort(-v.unassigned)}</span>` : `${v.budgets} danh mục`;
  return `<section class="group"><div class="group-box">
      ${linkRow('set-open', 'gauge', 'Kế hoạch tháng', `${fmtShort(v.allowed)}/tháng`, 'data-kind="plan"')}
    </div></section>
    <section class="group" aria-labelledby="g-spend"><h2 id="g-spend">Chi tiêu</h2><div class="group-box">
      ${linkRow('open-cards', 'tally', 'Thẻ ghi nhanh', `${v.cards} thẻ`, 'data-from="settings"')}
      ${linkRow('set-open', 'tag', 'Ngân sách theo danh mục', bud, 'data-kind="budgets"')}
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
  return `<div class="set-total" id="s-bud-total" aria-live="polite"></div><div class="group-box">${rows}</div>`;
}

const pickOptions = (list, value) => (value && !list.includes(value)
  ? `<option value="${esc(value)}" selected>${esc(value)}</option>` : '') + selectOptions(list, value);

/** Dòng phụ khi thu gọn: "Nhà, điện nước · ngày 27 · tạm tính". */
const fixedSub = (f, d) => [f.nhom, `ngày ${f.han || d.ngay_luong}`, f.bien_dong ? 'tạm tính' : ''].filter(Boolean).join(' · ');
const fixedAmount = (f) => (f.so_tien > 0 ? fmtVND(f.so_tien) : 'Chưa nhập tiền');

/** Mỗi khoản là một dòng gọn, chạm để mở ra sửa; f.open chỉ nằm trong bản nháp. */
function fixedRow(f, i, d, cats) {
  const at = (k) => `data-fx="${i}" data-k="${k}"`;
  return `<details class="set-row--fixed" name="fx" data-fx-row="${i}"${f.open ? ' open' : ''}>
      <summary><span class="fx-t"><b>${esc(f.ten || 'Khoản mới')}</b><small>${esc(fixedSub(f, d))}</small></span>
        <span class="money">${fixedAmount(f)}</span>${icon('chev-d')}</summary>
      <div class="fx-edit">
        <label class="field"><span>Tên khoản</span><input class="input" id="s-fx-name-${i}" value="${esc(f.ten)}" ${at('ten')} placeholder="Tiền điện"></label>
        <div class="field"><label for="s-fx-amt-${i}">Số tiền mỗi tháng</label>${moneyInput(`s-fx-amt-${i}`, f.so_tien, at('so_tien'))}</div>
        <label class="field"><span>Danh mục</span><select ${at('nhom')}>${pickOptions(cats, f.nhom)}</select></label>
        <label class="field"><span>Nguồn tiền</span><select ${at('nguon')}>${pickOptions(d.allSources, f.nguon)}</select></label>
        <div class="fx-line"><label for="s-fx-due-${i}">Ngày trả</label>${helpBtn(`s-fx-due-h-${i}`, 'Ngày trả')}
          <input class="input" id="s-fx-due-${i}" inputmode="numeric" maxlength="2" autocomplete="off" value="${f.han || ''}" placeholder="${d.ngay_luong}" ${at('han')} aria-describedby="s-fx-due-h-${i}"></div>
        ${helpText(`s-fx-due-h-${i}`, `Khoản được ghi vào ngày này. Để trống là ngày nhận lương (ngày ${d.ngay_luong}).`)}
        <div class="fx-line switch"><label for="s-fx-var-${i}">Mỗi tháng một khác</label>${helpBtn(`s-fx-var-h-${i}`, 'Mỗi tháng một khác')}
          <input type="checkbox" id="s-fx-var-${i}" ${at('bien_dong')}${f.bien_dong ? ' checked' : ''} aria-describedby="s-fx-var-h-${i}"></div>
        ${helpText(`s-fx-var-h-${i}`, 'Như tiền điện: ghi trước số tạm tính, app nhắc nhập số thật khi có hoá đơn.')}
        <button class="btn btn--sm btn--danger" type="button" data-act="set-fx-del" data-i="${i}" aria-label="Xoá khoản ${esc(f.ten)}">${icon('trash')}Xoá khoản</button>
      </div></details>`;
}

export function fixedBody(d, cats) {
  return `<div class="set-total"><span>Mỗi tháng</span><b class="money" id="s-fx-total"></b></div>
    ${d.fixed.length ? `<div class="group-box">${d.fixed.map((f, i) => fixedRow(f, i, d, cats)).join('')}</div>` : ''}
    <button class="btn btn--block" type="button" data-act="set-fx-add">${icon('plus')}Thêm khoản</button>`;
}

/** Đang gõ trong một khoản: cập nhật dòng tóm tắt của nó mà không vẽ lại ô nhập. */
export function updateFixedRow(d, i) {
  const f = d.fixed[i];
  const sum = sheetBody()?.querySelector(`[data-fx-row="${i}"] > summary`);
  if (!f || !sum) return;
  sum.querySelector('b').textContent = f.ten || 'Khoản mới';
  sum.querySelector('small').textContent = fixedSub(f, d);
  sum.querySelector('.money').textContent = fixedAmount(f);
}

/** Dòng lưu vào khoan_co_dinh: `tên | số tiền | nhóm | nguồn [| thay đổi | ngày trả]`. */
export const fixedLines = (list) => list.filter((f) => f.ten.trim() && f.so_tien > 0)
  .map((f) => {
    const han = Math.min(31, Math.max(0, f.han || 0)); // 0 = ngày nhận lương
    const extra = han ? [f.bien_dong ? VARIABLE_FIXED : '', han] : f.bien_dong ? [VARIABLE_FIXED] : [];
    return [f.ten.trim(), f.so_tien, f.nhom, f.nguon, ...extra].join(' | ');
  }).join('\n');

/** Đoán nhóm từ tên khoản bằng cùng bộ từ khoá với ô gõ nhanh, chỉ trong các nhóm người dùng đang có. */
// Tên khoản cố định gõ ở Cài đặt thường có dấu, và đoán sai thì sai mỗi tháng: chỉ nhận từ khoá khớp đúng dấu ("Phí an ninh" không thành "Ăn uống").
export const guessFixedGroup = (name, cats) => parseQuick(name, { categories: cats, sources: [], strictAccents: true }).nhom || null;

/** Khoản mới thêm: gõ tên tới đâu đoán nhóm tới đó ("Điện nước" → "Nhà, điện nước"), cập nhật luôn ô chọn nhóm. */
export function autoGroup(f, i) {
  const g = guessFixedGroup(f.ten, categories());
  if (!g || g === f.nhom) return;
  f.nhom = g;
  const sel = sheetBody()?.querySelector(`select[data-fx="${i}"][data-k="nhom"]`);
  if (sel) sel.value = g;
}
