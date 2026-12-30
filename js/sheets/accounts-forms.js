// Hai form trong sheet "Tài khoản": chuyển tiền giữa hai tài khoản của mình, và đối soát số dư thật của một tài khoản.
import {
  accounts, balances, addTransfer, lastTransfer, setBalance, recordUnknownSpend, reconcile, fmtVND, fmtShort,
} from '../core.js';
import { $, $$, esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { amountFieldHTML, bindAmountField, readAmount } from '../ui/amount-field.js';
import { parseAmountInput } from '../calc-amount-suggest.js';
import { isSheetOpen } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';

let from = '';
let to = '';
let recon = ''; // tài khoản đang đối soát
let nav = { back: () => {}, done: () => {} };

const currentOf = (name) => balances().find((b) => b.nguon === name)?.current ?? null;

export const paneHeadHTML = (title) => `<div class="sheet-head">
    <button class="icon-btn" type="button" data-act="acct-back" aria-label="Quay lại">${icon('chev-l')}</button>
    <h2 id="sheet-title">${esc(title)}</h2>
    <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>`;

export function accountChipsHTML(act, chosen, off = '') {
  return accounts().map((a) => {
    const cur = currentOf(a);
    return `<button type="button" class="chip" data-act="${act}" data-src="${esc(a)}" aria-pressed="${a === chosen}"
      ${a === off ? 'disabled' : ''}>${esc(a)}${cur === null ? '' : `<span class="chip-k">${fmtShort(cur)}</span>`}</button>`;
  }).join('');
}

/** Chọn lại tài khoản mà không vẽ lại cả form (giữ số tiền, ghi chú đang gõ). */
function syncChips() {
  $$('[data-act=x-from]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.src === from)));
  $$('[data-act=x-to]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.src === to));
    b.disabled = b.dataset.src === from;
  });
}

export function transferPaneHTML() {
  const last = lastTransfer();
  const names = accounts();
  from = last?.tu || names[0] || '';
  to = last?.den || names.find((a) => a !== from) || '';
  return `${paneHeadHTML('Chuyển tiền')}
  <form class="entry" id="x-form" autocomplete="off" novalidate>
    <p class="small muted">Tiền chuyển giữa các tài khoản của bạn (nhận lương rồi chia, rút tiền mặt…) không tính là chi tiêu.</p>
    <fieldset class="xfer-pick"><legend class="eyebrow">Từ</legend><div class="chip-row">${accountChipsHTML('x-from', from)}</div></fieldset>
    <fieldset class="xfer-pick"><legend class="eyebrow">Đến</legend><div class="chip-row">${accountChipsHTML('x-to', to, from)}</div></fieldset>
    ${amountFieldHTML({ id: 'x-amt', label: 'Số tiền' })}
    <label class="field"><span>Ghi chú</span><input class="input" id="x-note" type="text" placeholder="Không bắt buộc"></label>
    <p class="small" id="x-msg" role="alert" hidden></p>
    <div class="sheet-foot"><button type="submit" class="btn btn--primary btn--lg">Chuyển</button></div>
  </form>`;
}

function showMsg(id, text, focus) {
  const m = $(id);
  m.textContent = text; m.hidden = !text;
  if (focus) $(focus)?.focus();
}

export function bindTransferPane() {
  bindAmountField('x-amt', { habits: false });
  $('#x-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isSheetOpen()) return;
    const so_tien = readAmount('x-amt');
    if (!from || !to || from === to) { showMsg('#x-msg', 'Chọn hai tài khoản khác nhau.'); return; }
    if (!so_tien) { showMsg('#x-msg', 'Nhập số tiền trước nhé.', '#x-amt'); return; }
    const undo = addTransfer({ tu: from, den: to, so_tien, ghi_chu: $('#x-note').value });
    nav.done();
    toast(`Đã chuyển ${fmtShort(so_tien)} từ <b>${esc(from)}</b> sang <b>${esc(to)}</b>`, { undo });
  });
}

export function reconcilePaneHTML(name) {
  recon = name;
  const cur = currentOf(name);
  return `${paneHeadHTML(`Đối soát ${name}`)}
  <div class="entry">
    <p class="small muted">Mở app ngân hàng (hoặc đếm ví) rồi nhập đúng số dư đang có. App so với số nó tự tính để tìm khoản chưa ghi.</p>
    <dl class="cash-eq recon-now"><div><dt>App đang tính</dt><dd id="r-now">${cur === null ? 'Chưa có' : fmtVND(cur)}</dd></div></dl>
    ${amountFieldHTML({ id: 'r-amt', label: 'Số dư thật' })}
    <p class="recon-diff" id="r-diff" aria-live="polite"></p>
    <div class="sheet-foot recon-btns" id="r-btns"></div>
  </div>`;
}

/**
 * Số dư thật đang gõ; null khi còn trống hoặc không đọc được ("1.150.00", "1,150,000.00"…), để một lỗi gõ không
 * bị hiểu thành 0đ rồi ghi cả số dư thành khoản chi hoặc xoá trắng số dư. Gõ "0" là ví rỗng thật.
 */
function realBalance() {
  const raw = $('#r-amt')?.value.trim() || '';
  if (/^0+$/.test(raw)) return 0;
  return parseAmountInput(raw)?.value ?? null;
}

/** Câu giải thích và các nút theo độ lệch giữa số thật và số app tính. */
function reconView(real) {
  const r = reconcile(currentOf(recon), real);
  const btn = (act, label, primary) => `<button class="btn btn--lg${primary ? ' btn--primary' : ''}" type="button" data-act="${act}">${label}</button>`;
  if (r.kind === 'new') return { text: '', btns: btn('r-set', 'Lưu số dư', true) };
  if (r.kind === 'match') return { text: `${icon('check')}Khớp với app`, btns: btn('r-set', 'Xong', true) };
  if (r.kind === 'extra') {
    return { text: `Nhiều hơn app <b class="money">${fmtVND(r.diff)}</b>: có tiền vào chưa ghi (lương, hoàn tiền, lãi…).`, btns: btn('r-set', 'Cập nhật số dư', true) };
  }
  return {
    text: `Ít hơn app <b class="money">${fmtVND(-r.diff)}</b>: có khoản chi chưa ghi. Nhớ ra khoản nào thì ghi khoản đó; không thì ghi là chi chưa rõ.`,
    btns: btn('r-spend', `Ghi ${fmtShort(-r.diff)} là chi chưa rõ`, true) + btn('r-set', 'Chỉ sửa số dư', false),
  };
}

/** Vẽ lại số app tính, độ lệch và các nút (gõ số, hoặc dữ liệu vừa đồng bộ về trong lúc người dùng xem app ngân hàng). */
export function refreshReconcile() {
  if (!$('#r-diff')) return;
  const cur = currentOf(recon);
  $('#r-now').textContent = cur === null ? 'Chưa có' : fmtVND(cur);
  const real = realBalance();
  const view = real === null ? { text: '', btns: '' } : reconView(real);
  $('#r-diff').innerHTML = view.text;
  $('#r-btns').innerHTML = view.btns;
}

export function bindReconcilePane() {
  bindAmountField('r-amt', { habits: false, onChange: refreshReconcile });
  $('#r-amt').focus({ preventScroll: true });
}

export function initAccountForms(handlers) {
  nav = handlers;
  onAct({
    'x-from': (el) => { from = el.dataset.src; if (to === from) to = ''; syncChips(); },
    'x-to': (el) => { to = el.dataset.src; syncChips(); },
    'r-set': () => {
      const real = realBalance();
      if (real === null) return;
      const undo = setBalance(recon, real);
      nav.done();
      toast(`Đã cập nhật số dư <b>${esc(recon)}</b> ${fmtShort(real)}`, undo ? { undo } : {});
    },
    'r-spend': () => {
      const real = realBalance();
      const r = real === null ? null : reconcile(currentOf(recon), real);
      if (r?.kind !== 'missing') { refreshReconcile(); return; } // số app tính vừa đổi: hiện lại đúng các nút
      const undo = recordUnknownSpend(recon, -r.diff);
      nav.done();
      toast(`Đã ghi ${fmtShort(-r.diff)} chi chưa rõ từ <b>${esc(recon)}</b>`, { undo });
    },
  });
}
