// Màn Nợ: ai đang nợ tôi (tổng chờ thu, Nhắc nợ) và tôi đang nợ ai. Thẻ theo người: vuốt phải = đã trả hết, từng khoản có nút đã trả.
import {
  state, debtorGroups, recentlyPaid, debtKindLabel, reminderText, markPaid, deleteDebt, deleteBill, isMyDebt,
  fmtShort, fmtDayMonth, fmtVND, isRejected,
} from '../core.js';
import { openSheet, closeSheet } from '../ui/sheet.js';
import { $, esc, money, readout, countTo, copyText, onAct, initial, renderKeepingOpen } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { syncPill, statusBanner, REJECTED_TAG } from '../ui/parts.js';
import { payMyDebts } from '../sheets/repay-sheet.js';
import { bindSwipe } from '../ui/swipe.js';
import { toast } from '../ui/toast.js';

// Khoá thẻ: tên viết thường; thẻ "tôi nợ" có tiền tố "me:" để không lẫn với cùng người đang nợ tôi
const keyOf = (name, mine = false) => `${mine ? 'me:' : ''}${String(name).trim().toLowerCase()}`;
const groupByKey = (k) => {
  const mine = k.startsWith('me:');
  return debtorGroups(state.debts, undefined, { mine }).find((g) => keyOf(g.nguoi, mine) === k);
};
const paidText = (nguoi, amount, all = false) => `<b>${esc(nguoi)}</b> đã trả ${all ? 'hết ' : ''}${amount}`;

function itemHTML(d, who, mine) {
  const desc = d.ghi_chu ? esc(d.ghi_chu) : debtKindLabel(d.loai);
  return `<li class="ditem">
    <span class="ditem-date">${fmtDayMonth(d.ngay)}</span>
    <button class="ditem-desc" type="button" data-act="debt-detail" data-id="${esc(d.id)}" aria-label="${desc}, ${debtKindLabel(d.loai)}, ${d.age} ngày">${desc}${d.ghi_chu ? `<small>${debtKindLabel(d.loai)}</small>` : ''}${isRejected('debt', d.id) ? REJECTED_TAG : ''}</button>
    ${money(d.so_tien)}
    <button class="paid-btn" type="button" data-act="pay-one" data-id="${esc(d.id)}"
      aria-label="${mine ? `Đã trả ${esc(who)}` : `${esc(who)} đã trả`} ${fmtShort(d.so_tien)} ngày ${fmtDayMonth(d.ngay)}">${icon('check')}</button>
  </li>`;
}

export function cardHTML(g, mine = false) {
  const oldest = g.items[0]?.age || 0;
  const ageTag = oldest >= 14 ? `<span class="tag tag--warn age-tag">${oldest} ngày</span>` : '';
  const k = esc(keyOf(g.nguoi, mine));
  const label = mine ? `Bạn nợ ${esc(g.nguoi)} ${fmtShort(g.total)}` : `${esc(g.nguoi)} nợ ${fmtShort(g.total)}`;
  return `<li class="swipe" data-key="${k}">
    <div class="swipe-under swipe-under--paid" aria-hidden="true">${icon('check')}Đã trả hết</div>
    <article class="swipe-face debtor" aria-label="${label}">
      <header class="debtor-head">
        <span class="avatar" aria-hidden="true">${initial(g.nguoi)}</span>
        <div><h3>${esc(g.nguoi)}${ageTag}</h3><p class="small muted">${g.items.length} khoản</p></div>
        ${money(g.total, 'debtor-total')}
      </header>
      <ul class="ditems">${g.items.map((d) => itemHTML(d, g.nguoi, mine)).join('')}</ul>
      <footer class="debtor-foot">
        ${mine ? '' : `<button class="btn" type="button" data-act="remind" data-key="${k}">${icon('chat')}Nhắc nợ</button>`}
        <button class="btn btn--ok" type="button" data-act="pay-all" data-key="${k}">${icon('check')}${mine ? 'Tôi đã trả hết' : 'Đã trả hết'}</button>
      </footer>
    </article></li>`;
}

function paidHTML() {
  const list = recentlyPaid(state.debts, 15);
  if (!list.length) return '';
  return `<details class="more paid-list" data-key="paid">
    <summary><span>Đã trả gần đây · ${list.length}</span>${icon('chev-d')}</summary>
    <ul class="rows">${list.map((d) => `<li class="paid-row">
      <span>${isMyDebt(d) ? `Bạn trả ${esc(d.nguoi)}` : esc(d.nguoi)} <span class="small muted">· ${esc(d.ghi_chu || debtKindLabel(d.loai))} · trả ${d.ngay_tra ? fmtDayMonth(String(d.ngay_tra).slice(0, 10)) : ''}${isMyDebt(d) && d.nguon ? ` từ ${esc(d.nguon)}` : ''}</span></span>
      ${money(d.so_tien)}</li>`).join('')}</ul></details>`;
}

/** Phần "Tôi đang nợ": tổng và thẻ theo người, đặt dưới phần người nợ tôi. */
function mineHTML(mine) {
  if (!mine.length) return '';
  const total = mine.reduce((a, g) => a + g.total, 0);
  return `<section class="owe-mine" aria-labelledby="owe-h">
    <div class="block-head"><h2 id="owe-h">Tôi đang nợ</h2><b class="money">${fmtVND(total)}</b></div>
    <p class="small muted">Đã trừ sẵn vào tiền khả dụng. Trả xong thì bấm "Tôi đã trả hết" hoặc vuốt sang phải.</p>
    <ul class="debtors" id="my-debts">${mine.map((g) => cardHTML(g, true)).join('')}</ul></section>`;
}

export function renderDebts(root) {
  const groups = debtorGroups(state.debts);
  const mine = debtorGroups(state.debts, undefined, { mine: true });
  const total = groups.reduce((a, g) => a + g.total, 0);
  const hero = groups.length
    ? `<section class="hero"><p class="eyebrow">Đang chờ thu</p><p class="hero-num hero-num--md" id="debt-num">${readout(total)}</p>
       <p class="hero-sub">${groups.length} người</p></section>`
    : `<div class="empty">${icon('people')}<h2>Không ai đang nợ bạn</h2>
       <p>Chia bill xong, app nhớ hộ ai còn nợ.</p></div>`;
  renderKeepingOpen(root, `<header class="vhead"><h1>Nợ</h1>${syncPill()}</header>${statusBanner()}
    ${hero}
    <div class="debt-actions">
      <button class="btn" type="button" data-act="open-bill">${icon('split')}Chia bill</button>
      <button class="btn" type="button" data-act="open-loan">${icon('hand')}Cho vay</button>
      <button class="btn" type="button" data-act="open-owe">${icon('wallet')}Tôi nợ</button>
    </div>
    ${groups.length ? `<ul class="debtors" id="debtors">${groups.map((g) => cardHTML(g)).join('')}</ul>` : ''}
    ${mineHTML(mine)}
    ${paidHTML()}`);
  if (groups.length) countTo($('#debt-num', root), total, 'debt-total');
}

function payGroup(k) {
  const g = groupByKey(k);
  if (!g) return;
  if (k.startsWith('me:')) { payMyDebts(g.nguoi, g.items, { all: true }); return; }
  const undo = markPaid(g.items.map((d) => d.id));
  toast(paidText(g.nguoi, fmtShort(g.total), true), { undo });
}

/** Sheet nhỏ cho một khoản nợ: đã trả, xoá khoản ghi nhầm, huỷ cả bill. */
function openDebtDetail(id) {
  const d = state.debts.find((x) => x.id === id);
  if (!d) return;
  const mine = isMyDebt(d);
  const billPeople = d.nhom_bill && !mine ? state.debts.filter((x) => x.nhom_bill === d.nhom_bill).length : 0;
  const how = mine ? `${d.loai === 'di_vay' ? 'nhận vào' : 'trả lại bằng'} ${esc(d.nguon || '')}` : `trả bằng ${esc(d.nguon || '')}`;
  openSheet(`<div class="sheet-head"><h2>${esc(d.nguoi)} · ${fmtVND(d.so_tien)}</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    <p class="muted">${mine ? 'Bạn nợ · ' : ''}${debtKindLabel(d.loai)} ngày ${fmtDayMonth(d.ngay)}${d.ghi_chu ? ` · ${esc(d.ghi_chu)}` : ''} · ${how}</p>
    <div class="form-grid" style="margin-top:16px">
      <button class="btn btn--ok btn--lg" type="button" data-act="pay-one" data-id="${esc(d.id)}">${icon('check')}Đánh dấu đã trả</button>
      <button class="btn btn--danger" type="button" data-act="debt-delete" data-id="${esc(d.id)}">${icon('trash')}Xoá khoản này (ghi nhầm)${d.loai === 'tra_ho' ? ', cả khoản chi đi kèm' : ''}</button>
      ${billPeople ? `<button class="btn btn--danger" type="button" data-act="debt-bill-cancel" data-bill="${esc(d.nhom_bill)}">Huỷ cả bill (${billPeople} người)</button>` : ''}
    </div>`, { label: `Khoản nợ của ${d.nguoi}` });
}

export function initDebts(root) {
  bindSwipe(root, {
    right: (row) => {
      row.classList.remove('is-gone');
      row.style.removeProperty('--dx');
      payGroup(row.dataset.key);
    },
  });
  onAct({
    'pay-all': (el) => payGroup(el.dataset.key),
    'pay-one': (el) => {
      const d = state.debts.find((x) => x.id === el.dataset.id);
      if (!d) return;
      if (isMyDebt(d)) { payMyDebts(d.nguoi, [d]); return; }
      const undo = markPaid([d.id]);
      closeSheet();
      toast(paidText(d.nguoi, fmtShort(d.so_tien)), { undo });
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
