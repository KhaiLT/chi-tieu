// Màn Nợ: tổng đang chờ thu, thẻ theo người (vuốt phải = đã trả hết), từng khoản có nút đã trả, nút Nhắc nợ.
import {
  state, debtorGroups, recentlyPaid, debtKindLabel, reminderText, markPaid, deleteDebt, deleteBill,
  fmtShort, fmtDayMonth, fmtVND, isRejected,
} from '../core.js';
import { openSheet, closeSheet } from '../ui/sheet.js';
import { $, esc, money, readout, countTo, copyText, onAct, initial, renderKeepingOpen } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { syncPill, statusBanner, REJECTED_TAG } from '../ui/parts.js';
import { bindSwipe } from '../ui/swipe.js';
import { toast } from '../ui/toast.js';

const keyOf = (name) => String(name).trim().toLowerCase();
const groupByKey = (k) => debtorGroups(state.debts).find((g) => keyOf(g.nguoi) === k);

function itemHTML(d, who) {
  const desc = d.ghi_chu ? esc(d.ghi_chu) : debtKindLabel(d.loai);
  return `<li class="ditem">
    <span class="ditem-date">${fmtDayMonth(d.ngay)}</span>
    <button class="ditem-desc" type="button" data-act="debt-detail" data-id="${esc(d.id)}" aria-label="${desc}, ${debtKindLabel(d.loai)}, ${d.age} ngày">${desc}${d.ghi_chu ? `<small>${debtKindLabel(d.loai)}</small>` : ''}${isRejected('debt', d.id) ? REJECTED_TAG : ''}</button>
    ${money(d.so_tien)}
    <button class="paid-btn" type="button" data-act="pay-one" data-id="${esc(d.id)}"
      aria-label="${esc(who)} đã trả ${fmtShort(d.so_tien)} ngày ${fmtDayMonth(d.ngay)}">${icon('check')}</button>
  </li>`;
}

export function cardHTML(g) {
  const oldest = g.items[0]?.age || 0;
  const ageTag = oldest >= 14 ? `<span class="tag tag--warn age-tag">${oldest} ngày</span>` : '';
  const k = esc(keyOf(g.nguoi));
  return `<li class="swipe" data-key="${k}">
    <div class="swipe-under swipe-under--paid" aria-hidden="true">${icon('check')}Đã trả hết</div>
    <article class="swipe-face debtor" aria-label="${esc(g.nguoi)} nợ ${fmtShort(g.total)}">
      <header class="debtor-head">
        <span class="avatar" aria-hidden="true">${initial(g.nguoi)}</span>
        <div><h3>${esc(g.nguoi)}${ageTag}</h3><p class="small muted">${g.items.length} khoản</p></div>
        ${money(g.total, 'debtor-total')}
      </header>
      <ul class="ditems">${g.items.map((d) => itemHTML(d, g.nguoi)).join('')}</ul>
      <footer class="debtor-foot">
        <button class="btn" type="button" data-act="remind" data-key="${k}">${icon('chat')}Nhắc nợ</button>
        <button class="btn btn--ok" type="button" data-act="pay-all" data-key="${k}">${icon('check')}Đã trả hết</button>
      </footer>
    </article></li>`;
}

function paidHTML() {
  const list = recentlyPaid(state.debts, 15);
  if (!list.length) return '';
  return `<details class="more paid-list" data-key="paid">
    <summary><span>Đã trả gần đây · ${list.length}</span>${icon('chev-d')}</summary>
    <ul class="rows">${list.map((d) => `<li class="paid-row">
      <span>${esc(d.nguoi)} <span class="small muted">· ${esc(d.ghi_chu || debtKindLabel(d.loai))} · trả ${d.ngay_tra ? fmtDayMonth(d.ngay_tra) : ''}</span></span>
      ${money(d.so_tien)}</li>`).join('')}</ul></details>`;
}

export function renderDebts(root) {
  const groups = debtorGroups(state.debts);
  const total = groups.reduce((a, g) => a + g.total, 0);
  const hero = groups.length
    ? `<section class="hero"><p class="eyebrow">Đang chờ thu</p><p class="hero-num hero-num--md" id="debt-num">${readout(total)}</p>
       <p class="hero-sub">${groups.length} người</p></section>`
    : `<div class="empty">${icon('people')}<h2>Không ai đang nợ bạn</h2>
       <p>Trả trước cho cả bàn? Chia bill ngay lúc đó, app sẽ nhớ hộ ai còn nợ.</p></div>`;
  renderKeepingOpen(root, `<header class="vhead"><h1>Ai đang nợ</h1>${syncPill()}</header>${statusBanner()}
    ${hero}
    <div class="debt-actions">
      <button class="btn" type="button" data-act="open-bill">${icon('split')}Chia bill</button>
      <button class="btn" type="button" data-act="open-loan">${icon('hand')}Cho vay</button>
    </div>
    ${groups.length ? `<ul class="debtors" id="debtors">${groups.map(cardHTML).join('')}</ul>
      <p class="small muted" style="margin-top:10px">Vuốt thẻ sang phải để đánh dấu đã trả hết.</p>` : ''}
    ${paidHTML()}`);
  if (groups.length) countTo($('#debt-num', root), total, 'debt-total');
}

function payGroup(k) {
  const g = groupByKey(k);
  if (!g) return;
  const undo = markPaid(g.items.map((d) => d.id));
  toast(`<b>${esc(g.nguoi)}</b> đã trả hết ${fmtShort(g.total)}`, { undo });
}

/** Sheet nhỏ cho một khoản nợ: đã trả, xoá khoản ghi nhầm, huỷ cả bill. */
function openDebtDetail(id) {
  const d = state.debts.find((x) => x.id === id);
  if (!d) return;
  const billPeople = d.nhom_bill ? state.debts.filter((x) => x.nhom_bill === d.nhom_bill).length : 0;
  openSheet(`<div class="sheet-head"><h2>${esc(d.nguoi)} · ${fmtVND(d.so_tien)}</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    <p class="muted">${debtKindLabel(d.loai)} ngày ${fmtDayMonth(d.ngay)}${d.ghi_chu ? ` · ${esc(d.ghi_chu)}` : ''} · trả bằng ${esc(d.nguon || '')}</p>
    <div class="form-grid" style="margin-top:16px">
      <button class="btn btn--ok btn--lg" type="button" data-act="pay-one" data-id="${esc(d.id)}">${icon('check')}Đánh dấu đã trả</button>
      <button class="btn btn--danger" type="button" data-act="debt-delete" data-id="${esc(d.id)}">${icon('trash')}Xoá khoản này (ghi nhầm)</button>
      ${billPeople ? `<button class="btn btn--danger" type="button" data-act="debt-bill-cancel" data-bill="${esc(d.nhom_bill)}">Huỷ cả bill (${billPeople} người)</button>` : ''}
    </div>`, { label: `Khoản nợ của ${d.nguoi}` });
}

export function initDebts(root) {
  bindSwipe(root, { right: (row) => payGroup(row.dataset.key) });
  onAct({
    'pay-all': (el) => payGroup(el.dataset.key),
    'pay-one': (el) => {
      const d = state.debts.find((x) => x.id === el.dataset.id);
      if (!d) return;
      const undo = markPaid([d.id]);
      closeSheet();
      toast(`<b>${esc(d.nguoi)}</b> đã trả ${fmtShort(d.so_tien)}`, { undo });
    },
    'debt-detail': (el) => openDebtDetail(el.dataset.id),
    'debt-delete': (el) => {
      const undo = deleteDebt(el.dataset.id);
      closeSheet();
      if (undo) toast('Đã xoá khoản nợ', { undo });
    },
    'debt-bill-cancel': (el) => {
      const undo = deleteBill(el.dataset.bill);
      closeSheet();
      toast('Đã huỷ cả bill: các khoản nợ và phần chi của bạn', { undo });
    },
    remind: async (el) => {
      const g = groupByKey(el.dataset.key);
      if (!g) return;
      const ok = await copyText(reminderText(g));
      toast(ok ? `Đã chép tin nhắn cho <b>${esc(g.nguoi)}</b>. Dán vào Zalo hoặc Messenger.` : 'Không chép được, thử lại nhé', { ms: 4000 });
    },
  });
}
