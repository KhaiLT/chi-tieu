// Sheet "Tài khoản": số dư từng tài khoản, các lần chuyển tiền gần đây, mở form chuyển tiền / đối soát.
import {
  state, accounts, balances, deleteTransfer, isReconcileTx, inPeriod, periodRange, currentPeriod, activePayday,
  subscribe, fmtVND, fmtShort, fmtDayMonth, isRejected, skipSalaryNudge, transferNoteText, deleteSalary, salaryYmOf,
} from '../core.js';
import { $, esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet, sheetBody, isSheetOpen } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { REJECTED_TAG } from '../ui/parts.js';
import {
  transferPaneHTML, bindTransferPane, reconcilePaneHTML, bindReconcilePane, refreshReconcile, initAccountForms,
} from './accounts-forms.js';
import { salaryPaneHTML, bindSalaryPane, initSalaryForm } from './salary-form.js';

let mode = 'list'; // list | xfer | recon | salary: chỉ màn danh sách tự vẽ lại khi dữ liệu đổi (form đang gõ thì giữ nguyên)
let shown = '';

const balanceOf = (name) => balances().find((b) => b.nguon === name) || null;

/** Khoản "chi chưa rõ" ghi lúc đối soát trong kỳ hiện tại: con số cho biết mình quên ghi bao nhiêu. */
function unknownThisPeriod() {
  const p = periodRange(currentPeriod(), activePayday());
  return inPeriod(state.tx.filter(isReconcileTx), p).reduce((s, r) => s + r.so_tien, 0);
}

function accountHTML(name) {
  const b = balanceOf(name);
  const when = b?.luc ? ` · cập nhật ${fmtDayMonth(b.luc.slice(0, 10))}` : '';
  const line = b ? `<span><span class="money acct-v${b.current < 0 ? ' is-over' : ''}">${fmtVND(b.current)}</span><small>${when}</small></span>`
    : '<small>Chưa nhập số dư</small>';
  return `<li class="acct">
    <div class="acct-main"><b>${esc(name)}</b>${line}</div>
    <button class="btn btn--sm" type="button" data-act="acct-recon" data-src="${esc(name)}"
      aria-label="${b ? 'Đối soát' : 'Nhập số dư'} ${esc(name)}">${b ? 'Đối soát' : 'Nhập số dư'}</button></li>`;
}

const fromName = (t) => t.tu || 'Lương';

function transfersHTML() {
  const list = [...state.transfers].sort((a, b) => String(b.tao_luc).localeCompare(String(a.tao_luc))).slice(0, 8);
  if (!list.length) return '';
  const rows = list.map((t) => `<li class="xfer">
      <span class="xfer-t">${fmtDayMonth(t.ngay)} · ${esc(fromName(t))} → ${esc(t.den)}${isRejected('xfer', t.id) ? REJECTED_TAG : ''}${t.ghi_chu ? `<small>${esc(transferNoteText(t.ghi_chu))}</small>` : ''}</span>
      <span class="money">${fmtVND(t.so_tien)}</span>
      <button class="icon-btn" type="button" data-act="acct-xfer-del" data-id="${esc(t.id)}"
        aria-label="Xoá lần chuyển ${fmtVND(t.so_tien)} từ ${esc(fromName(t))} sang ${esc(t.den)}">${icon('trash')}</button></li>`).join('');
  return `<section class="block" aria-labelledby="h-xfer"><div class="block-head"><h3 id="h-xfer">Chuyển gần đây</h3></div>
    <ul class="xfers">${rows}</ul></section>`;
}

function listHTML() {
  const names = accounts();
  const tracked = balances();
  const total = tracked.reduce((s, b) => s + b.current, 0);
  const unknown = unknownThisPeriod();
  const canMove = names.length >= 2;
  return `<div class="sheet-head"><h2 id="sheet-title">Tài khoản</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    ${tracked.length ? `<div class="acct-sum"><span class="eyebrow">Tổng số dư</span><b class="money">${fmtVND(total)}</b>
      ${unknown ? `<p class="small">Chi chưa rõ kỳ này <b class="money">${fmtShort(unknown)}</b></p>` : ''}</div>` : ''}
    <p class="small muted acct-tip">Chuyển tiền giữa các tài khoản của bạn không tính là chi tiêu. Thỉnh thoảng bấm
      <b>Đối soát</b> và nhập số dư thật để tìm khoản quên ghi.</p>
    <ul class="accts">${names.map(accountHTML).join('')}</ul>
    <button class="link-btn cf-open" type="button" data-act="open-cashflow">${icon('report')}<span>Dòng tiền kỳ này</span></button>
    ${transfersHTML()}
    <div class="sheet-foot acct-foot">${canMove
    ? `<button class="btn btn--lg" type="button" data-act="salary-open">${icon('wallet')}<span>Chia lương</span></button>
      <button class="btn btn--primary btn--lg" type="button" data-act="acct-xfer">${icon('repeat')}<span>Chuyển tiền</span></button>`
    : '<button class="btn btn--lg" type="button" data-act="set-open" data-kind="sources">Thêm tài khoản để chuyển tiền</button>'}</div>`;
}

function show(next, arg) {
  mode = next;
  if (next === 'xfer') { sheetBody().innerHTML = transferPaneHTML(); bindTransferPane(); }
  else if (next === 'salary') { sheetBody().innerHTML = salaryPaneHTML(arg); bindSalaryPane(); }
  else if (next === 'recon') { sheetBody().innerHTML = reconcilePaneHTML(arg); bindReconcilePane(arg); }
  else sheetBody().innerHTML = shown = listHTML();
  sheetBody().scrollTop = 0;
  // Nút vừa bấm đã bị thay: giữ tiêu điểm trong hộp thoại (form đối soát tự đưa vào ô số dư)
  if (!$('#sheet').contains(document.activeElement)) focusTitle();
}

function focusTitle() {
  const h = $('#sheet-title');
  h?.setAttribute('tabindex', '-1');
  h?.focus({ preventScroll: true });
}

/** Bộ chọn đúng nút đang có tiêu điểm (theo cả id / tài khoản), để vẽ lại không đưa tiêu điểm sang nút xoá khác. */
const focusSel = (el) => (el?.dataset?.act
  ? `[data-act="${el.dataset.act}"]${['id', 'src'].map((k) => (el.dataset[k] ? `[data-${k}="${CSS.escape(el.dataset[k])}"]` : '')).join('')}`
  : '');

function redrawList() {
  const html = listHTML();
  if (html === shown) return;
  const y = sheetBody().scrollTop;
  const sel = focusSel(document.activeElement);
  sheetBody().innerHTML = shown = html;
  sheetBody().scrollTop = y;
  const target = sel && $(sel);
  if (target) target.focus({ preventScroll: true });
  else if (sel) focusTitle(); // nút đó đã mất (vừa xoá): không nhảy sang nút xoá khác
}

/** @param {{mode?:'list'|'xfer'|'recon'|'salary', src?:string}} opt */
export function openAccounts({ mode: start = 'list', src = '' } = {}) {
  mode = 'list';
  shown = listHTML();
  // Dữ liệu đổi khi đang mở (đồng bộ, hoàn tác, vừa xoá): danh sách vẽ lại; form đối soát cập nhật số, giữ ô đang gõ
  const stop = subscribe(() => {
    if (!isSheetOpen()) return;
    if (mode === 'list') redrawList();
    else if (mode === 'recon') refreshReconcile();
  });
  openSheet(shown, { size: 'tall', label: 'Tài khoản', onClose: stop });
  if (start !== 'list') show(start, src);
}

export function initAccountsSheet() {
  initAccountForms({ back: () => show('list'), done: closeSheet });
  initSalaryForm(closeSheet);
  onAct({
    'open-accounts': () => openAccounts(),
    'acct-xfer': () => (isSheetOpen() && mode === 'list' ? show('xfer') : openAccounts({ mode: 'xfer' })),
    'salary-open': (el) => (isSheetOpen() && mode === 'list' ? show('salary') : openAccounts({ mode: 'salary', src: el?.dataset?.ym })),
    'salary-skip': (el) => skipSalaryNudge(el.dataset.ym),
    'acct-recon': (el) => show('recon', el.dataset.src),
    'acct-back': () => show('list'),
    'acct-xfer-del': (el) => {
      const t = state.transfers.find((x) => x.id === el.dataset.id);
      if (t && salaryYmOf(t)) {
        const res = deleteSalary(t.id);
        if (res) toast(`Đã xoá lương ${fmtShort(t.so_tien)} vào ${esc(t.den)}${res.splits ? ` và ${res.splits} lần chia` : ''}`, { undo: res.undo });
        return;
      }
      const undo = deleteTransfer(el.dataset.id);
      if (undo) toast(`Đã xoá lần chuyển ${fmtShort(t.so_tien)} ${esc(fromName(t))} → ${esc(t.den)}`, { undo });
    },
  });
}
