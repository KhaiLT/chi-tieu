// Sheet "Thẻ tín dụng": mỗi thẻ tách bạch số đã chốt chờ tất toán và số đang chạy kỳ mới,
// nút "Đã tất toán kỳ này" (chọn tài khoản trả), tiền thực sự khả dụng, thêm / sửa thẻ.
import {
  cardStatuses, cashPosition, accounts, payCard, lastPaySource, paymentsOf, state, subscribe,
  fmtVND, fmtShort, fmtDayMonth, dueLabel,
} from '../core.js';
import { $, esc, onAct, renderKeepingOpen } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet, sheetBody } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { openCardForm } from './credit-card-form.js';

let payOpen = ''; // id thẻ đang mở phần chọn tài khoản trả
let payFrom = '';
let shown = ''; // HTML đang hiển thị, để chỉ vẽ lại khi số liệu thật sự đổi

export function dueText(s) {
  if (!s.pendingDue) return 'Không có kỳ chờ trả';
  if (s.overdue) return `Quá hạn ${-s.daysToDue} ngày`;
  if (s.daysToDue === 0) return 'Hạn hôm nay';
  return `Hạn ${fmtDayMonth(s.pendingDue)} · còn ${s.daysToDue} ngày`;
}

/** Tiền thực sự khả dụng = số dư − dư nợ thẻ − để dành − tiền đang nợ người khác (dùng chung với Tổng quan). */
export function cashHTML(pos) {
  if (!pos) return '';
  const neg = pos.value < 0;
  return `<details class="cash" data-key="cash"><summary><span class="eyebrow">Tiền khả dụng</span>
      <b class="cash-v${neg ? ' is-over' : ''}">${fmtVND(pos.value)}</b>${icon('chev-d')}</summary>
    <dl class="cash-eq"><div><dt>Số dư tài khoản</dt><dd>${fmtVND(pos.cash)}</dd></div>
      <div><dt>Nợ thẻ tín dụng</dt><dd>−${fmtVND(pos.debt)}</dd></div><div><dt>Để dành</dt><dd>−${fmtVND(pos.saving)}</dd></div>
      ${pos.owing ? `<div><dt>Đang nợ người khác</dt><dd>−${fmtVND(pos.owing)}</dd></div>` : ''}</dl>
    <button class="link-btn cash-accts" type="button" data-act="open-accounts">${icon('wallet')}<span>Từng tài khoản · Chuyển tiền · Đối soát</span></button>
  </details>`;
}

function payHTML(s) {
  const c = s.card;
  if (s.pending <= 0) return '';
  if (payOpen !== c.id) {
    return `<button class="btn btn--ink btn--block cc-pay" type="button" data-act="cc-pay-open" data-id="${esc(c.id)}">
      ${icon('check')}<span>Đã tất toán kỳ này <b class="money">${fmtVND(s.pending)}</b></span></button>`;
  }
  const list = accounts();
  if (!list.length) return '<p class="cc-note">Thêm một tài khoản ở Cài đặt → Nguồn tiền để chọn nơi trả.</p>';
  const chips = list.map((a) => `<button type="button" class="chip" data-act="cc-pay-src" data-src="${esc(a)}" aria-pressed="${a === payFrom}">${esc(a)}</button>`).join('');
  return `<div class="cc-paybox" role="group" aria-label="Trả ${fmtVND(s.pending)} từ tài khoản">
    <p class="small">Trả từ</p><div class="chip-row">${chips}</div>
    <div class="cc-paybtns"><button class="btn" type="button" data-act="cc-pay-cancel">Huỷ</button>
      <button class="btn btn--primary" type="button" data-act="cc-pay-ok" data-id="${esc(c.id)}">Xác nhận ${fmtShort(s.pending)}</button></div>
  </div>`;
}

function historyHTML(c) {
  const list = paymentsOf(c, state.payments).slice(0, 3);
  if (!list.length) return '';
  const rows = list.map((p) => `<li><span>${fmtDayMonth(p.ngay)} · ${esc(p.nguon)}</span><span class="money">${fmtVND(p.so_tien)}</span></li>`).join('');
  return `<details class="cc-hist" data-key="cc-hist-${esc(c.id)}"><summary><span>Đã tất toán</span>${icon('chev-d')}</summary><ul>${rows}</ul></details>`;
}

function cardHTML(s) {
  const c = s.card;
  const urgent = s.pending > 0 && (s.overdue || s.daysToDue <= 5);
  const limit = s.usedPct === null ? '' : `<div class="cc-limit" style="--p:${Math.min(1, s.usedPct).toFixed(3)}"
      role="img" aria-label="Đã dùng ${Math.round(s.usedPct * 100)}% hạn mức ${fmtShort(c.han_muc)}"><i></i></div>
    <p class="cc-limit-t" aria-hidden="true">${Math.round(s.usedPct * 100)}% hạn mức ${fmtShort(c.han_muc)}</p>`;
  return `<article class="cc" id="cc-${esc(c.id)}" data-c="${c.mau}" aria-labelledby="cc-t-${esc(c.id)}">
    <header class="cc-head"><i class="cc-badge" aria-hidden="true">${esc(c.viet_tat)}</i>
      <div class="cc-name"><h3 id="cc-t-${esc(c.id)}">${esc(c.ten)}</h3>
        <p>${dueLabel(c.han)} · chốt ngày ${c.chot} · ${c.mien_lai} ngày</p></div>
      <button class="icon-btn" type="button" data-act="cc-edit" data-id="${esc(c.id)}" aria-label="Sửa thẻ ${esc(c.ten)}">${icon('pencil')}</button></header>
    <dl class="cc-rows">
      <div class="cc-row${urgent ? ' is-urgent' : ''}${s.overdue ? ' is-overdue' : ''}"><dt>Chờ tất toán<small>${dueText(s)}</small></dt>
        <dd class="money">${fmtVND(s.pending)}</dd></div>
      <div class="cc-row"><dt>Đang tích lũy<small>Chốt ${fmtDayMonth(s.nextClose)} · trả ${fmtDayMonth(s.nextDue)}</small></dt>
        <dd class="money">${fmtVND(s.accumulating)}</dd></div>
    </dl>${limit}
    ${c.legacy ? '<p class="cc-note">Thẻ chuyển từ dữ liệu cũ: kiểm tra ngày tất toán và ngày chốt.</p>' : ''}
    ${payHTML(s)}${historyHTML(c)}
  </article>`;
}

function bodyHTML() {
  const list = cardStatuses();
  const pending = list.reduce((a, s) => a + s.pending, 0);
  const total = list.reduce((a, s) => a + s.total, 0);
  const pos = cashPosition(list);
  const cash = pos ? cashHTML(pos)
    : '<button class="link-btn cc-setbal" type="button" data-act="set-open" data-kind="sources">Nhập số dư tài khoản để tính tiền khả dụng</button>';
  const cards = list.length ? list.map(cardHTML).join('')
    : `<div class="empty">${icon('card')}<h2>Chưa có thẻ tín dụng</h2><p>Thêm thẻ để biết ngày nào cần trả bao nhiêu.</p></div>`;
  return `<div class="sheet-head"><h2 id="sheet-title">Thẻ tín dụng</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    ${list.length ? `<div class="cc-sum"><div><span class="eyebrow">Chờ tất toán</span><b class="money">${fmtVND(pending)}</b></div>
      <div><span class="eyebrow">Tổng dư nợ</span><b class="money">${fmtVND(total)}</b></div></div>` : ''}
    ${list.length ? cash : ''}
    <div class="cc-list">${cards}</div>
    <div class="sheet-foot"><button class="btn btn--lg${list.length ? '' : ' btn--primary'}" type="button" data-act="cc-add">${icon('plus')}<span>Thêm thẻ</span></button></div>`;
}

function redraw(focusSel) {
  const y = sheetBody().scrollTop;
  renderKeepingOpen(sheetBody(), shown = bodyHTML()); // "Tiền khả dụng" đang mở thì vẫn mở sau khi tất toán / đồng bộ
  sheetBody().scrollTop = y;
  if (focusSel) $(focusSel)?.focus({ preventScroll: true });
}

/** Giữ focus (VoiceOver/bàn phím) trên đúng nút sau khi vẽ lại. */
const focusOf = (el) => (el?.dataset?.act
  ? `[data-act="${el.dataset.act}"]${['id', 'src'].map((k) => (el.dataset[k] ? `[data-${k}="${CSS.escape(el.dataset[k])}"]` : '')).join('')}`
  : '');

/** Phần chọn tài khoản trả mở ở cuối thẻ: cuộn lên khỏi thanh nút ghim ở đáy sheet. */
const showPayBox = () => $('.cc-paybox')?.scrollIntoView({ block: 'nearest' });

/** @param {{cardId?:string, pay?:boolean}} opt cardId: cuộn tới thẻ đó; pay: mở sẵn phần xác nhận tất toán */
export function openCreditSheet({ cardId = '', pay = false } = {}) {
  payOpen = pay ? cardId : '';
  payFrom = lastPaySource();
  shown = bodyHTML();
  // Dữ liệu đồng bộ về trong lúc đang mở (máy khác vừa ghi, tất toán vừa gửi xong) thì vẽ lại tại chỗ
  const stop = subscribe(() => { if (bodyHTML() !== shown) redraw(focusOf(document.activeElement)); });
  openSheet(shown, { size: 'tall', label: 'Thẻ tín dụng', onClose: stop });
  if (cardId) $(`#cc-${CSS.escape(cardId)}`)?.scrollIntoView({ block: 'start' });
  if (pay) showPayBox();
}

export function initCreditSheet() {
  onAct({
    'open-credit': (el) => openCreditSheet({ cardId: el.dataset.id || '' }),
    'cc-add': () => openCardForm(null, { back: openCreditSheet }),
    'cc-edit': (el) => openCardForm(el.dataset.id, { back: () => openCreditSheet({ cardId: el.dataset.id }) }),
    'cc-pay-open': (el) => { payOpen = el.dataset.id; payFrom = payFrom || lastPaySource(); redraw('[data-act=cc-pay-ok]'); showPayBox(); },
    'cc-pay-cancel': () => { payOpen = ''; redraw(); },
    'cc-pay-src': (el) => { payFrom = el.dataset.src; redraw(`[data-act=cc-pay-src][data-src="${CSS.escape(payFrom)}"]`); },
    'cc-pay-ok': (el) => {
      if (!payFrom) { toast('Chọn tài khoản dùng để trả'); return; }
      const card = cardStatuses().find((s) => s.card.id === el.dataset.id)?.card;
      const r = payCard(el.dataset.id, payFrom);
      payOpen = '';
      closeSheet();
      if (!r) { toast('Kỳ này không còn khoản nào chờ tất toán'); return; }
      toast(`Đã tất toán <b>${esc(card?.ten || '')}</b> · ${fmtShort(r.amount)} từ ${esc(payFrom)}`, { undo: r.undo });
    },
  });
}
