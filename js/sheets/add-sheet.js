// Sheet "Ghi": một chỗ duy nhất cho mọi cách nhập — Chi tiêu (1 chạm / gõ nhanh / chi tiết), Chia bill, Cho vay, Tôi nợ.
import { $, $$, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet } from '../ui/sheet.js';
import { quickPaneHTML, bindQuickPane, quickSave, resetPick } from './spend-quick.js';
import { initQuickCards } from './quick-cards-sheet.js';
import { detailPaneHTML, bindDetailPane, openEdit, deleteEditing, cancelEditingBill } from './spend-detail.js';
import {
  billPaneHTML, bindBillPane, loanPaneHTML, bindLoanPane, togglePerson, addPerson,
} from './debt-forms.js';
import { owePaneHTML, bindOwePane, setOweKind } from './owe-form.js';

const MODES = [['chi', 'Chi tiêu'], ['bill', 'Chia bill'], ['loan', 'Cho vay'], ['owe', 'Tôi nợ']];

function headHTML(mode) {
  const tabs = MODES.map(([k, label]) => `<button type="button" role="tab" id="tab-${k}" aria-selected="${k === mode}" tabindex="${k === mode ? 0 : -1}"
    aria-controls="add-pane" data-act="add-mode" data-mode="${k}">${label}</button>`).join('');
  return `<div class="sheet-head">
    <div class="seg" role="tablist" aria-label="Loại khoản ghi">${tabs}</div>
    <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button>
  </div><div id="add-pane" role="tabpanel"></div>`;
}

/**
 * Hiện một chế độ trong sheet.
 * focus: mở sẵn bàn phím — chỉ có tác dụng trên iOS khi gọi ngay trong cú chạm của người dùng.
 */
function showMode(mode, { focus = false, detail = false } = {}) {
  $$('#sheet [role=tab]').forEach((t) => {
    t.setAttribute('aria-selected', String(t.dataset.mode === mode));
    t.tabIndex = t.dataset.mode === mode ? 0 : -1;
  });
  $('#add-pane').setAttribute('aria-labelledby', `tab-${mode}`);
  $('#sheet').dataset.size = mode === 'chi' ? 'auto' : 'tall';
  const pane = $('#add-pane');
  if (mode === 'bill') { pane.innerHTML = billPaneHTML(); bindBillPane(); }
  else if (mode === 'loan') { pane.innerHTML = loanPaneHTML(); bindLoanPane(); }
  else if (mode === 'owe') { pane.innerHTML = owePaneHTML(); bindOwePane(); }
  else if (detail) { pane.innerHTML = detailPaneHTML(null); bindDetailPane({ focus }); }
  else {
    pane.innerHTML = quickPaneHTML();
    bindQuickPane();
    if (focus) $('#q').focus({ preventScroll: true });
  }
}

function chooseMode(mode) {
  resetPick();
  showMode(mode);
}

function moveBetweenTabs(e) {
  const index = MODES.findIndex(([k]) => k === e.target.dataset.mode);
  const last = MODES.length - 1;
  const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[e.key];
  if (next === undefined) return;
  e.preventDefault();
  chooseMode(MODES[next][0]);
  $(`#tab-${MODES[next][0]}`).focus();
}

export function openAdd(mode = 'chi', opt = {}) {
  resetPick();
  openSheet(headHTML(mode), { label: 'Ghi khoản mới' });
  $('#sheet [role=tablist]').addEventListener('keydown', moveBetweenTabs);
  showMode(mode, opt);
}

export function initAddSheet() {
  initQuickCards({ openEntry: () => openAdd('chi') });
  onAct({
    'open-entry': () => openAdd('chi', { focus: true }),
    'open-bill': () => openAdd('bill'),
    'open-loan': () => openAdd('loan'),
    'open-owe': () => openAdd('owe'),
    'owe-kind': setOweKind,
    'add-mode': (el) => chooseMode(el.dataset.mode),
    'spend-detail': () => showMode('chi', { detail: true, focus: true }),
    'spend-quick': () => showMode('chi', { focus: true }),
    'quick-save': quickSave,
    'close-sheet': closeSheet,
    'edit-tx': (el) => openEdit(el.dataset.id),
    'tx-delete': deleteEditing,
    'bill-cancel': cancelEditingBill,
    'bill-person': (el) => togglePerson(el, false),
    'loan-person': (el) => togglePerson(el, true),
    'add-person': addPerson,
  });
}

export { openEdit };
