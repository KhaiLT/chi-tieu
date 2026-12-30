import {
  state, accounts, balances, recordSalary, salaryPeriodChoices, salaryDefault, salaryIn, lastSplit, splitLeft,
  periodRange, paydayOf, fmtVND, fmtShort, fmtDayMonth,
} from '../core.js';
import { $, $$, esc, onAct } from '../ui/dom.js';
import { amountFieldHTML, bindAmountField, readAmount } from '../ui/amount-field.js';
import { parseAmountInput } from '../calc-amount-suggest.js';
import { isSheetOpen, sheetBody } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { paneHeadHTML, accountChipsHTML } from './accounts-forms.js';

let src = '';
let ym = '';
let names = [];
let typed = new Map();
let done = () => {};

const monthLabel = (k) => `tháng ${Number(k.slice(5))}`;
const partId = (name) => `s-p${names.indexOf(name)}`;
const others = () => names.filter((a) => a !== src);

function partsHTML() {
  return others().map((name) => amountFieldHTML({ id: partId(name), value: typed.get(name) || 0, label: `Sang ${name}` })).join('');
}

const readParts = () => new Map(others().map((name) => [name, readAmount(partId(name))]));

const unreadable = (id) => {
  const raw = $(`#${id}`)?.value.trim() || '';
  return raw !== '' && !/^0+$/.test(raw) && !parseAmountInput(raw);
};

function refreshLeft() {
  const left = splitLeft(readAmount('s-amt'), readParts());
  const el = $('#s-left');
  el.classList.toggle('is-over', left < 0);
  el.innerHTML = left < 0
    ? `Chia nhiều hơn lương <b class="money">${fmtVND(-left)}</b>`
    : `Còn lại ở <b>${esc(src)}</b> <b class="money">${fmtVND(left)}</b>`;
}

/** Số dư tài khoản nhận được nhập trong kỳ này: có thể đã gồm lương, ghi lương nữa là cộng hai lần. */
function refreshWarn() {
  const b = balances().find((x) => x.nguon === src);
  const start = periodRange(ym, paydayOf(state.settings)).start;
  const risky = !salaryIn(state.transfers, ym) && b?.luc && b.luc.slice(0, 10) >= start;
  const el = $('#s-warn');
  el.hidden = !risky;
  el.innerHTML = risky ? `Số dư <b>${esc(src)}</b> nhập ngày ${fmtDayMonth(b.luc.slice(0, 10))}. Nếu số đó đã gồm lương
    này thì đừng ghi lương nữa (sẽ cộng hai lần): dùng <b>Chuyển tiền</b> để ghi các lần chia.` : '';
}

function bindParts() {
  others().forEach((name) => bindAmountField(partId(name), { habits: false, onChange: refreshLeft }));
}

function periodPickHTML(choices) {
  if (choices.length < 2) return '';
  const chips = choices.map((k) => `<button type="button" class="chip" data-act="s-ym" data-ym="${k}" aria-pressed="${k === ym}">Kỳ ${monthLabel(k)}</button>`).join('');
  return `<fieldset class="xfer-pick"><legend class="eyebrow">Lương của kỳ</legend><div class="chip-row">${chips}</div></fieldset>`;
}

export function salaryPaneHTML(forYm) {
  const choices = salaryPeriodChoices();
  ym = forYm || choices[0];
  names = accounts();
  const tpl = lastSplit(state.transfers);
  src = names.includes(tpl.src) ? tpl.src : names[0] || '';
  typed = new Map(tpl.parts);
  const existing = salaryIn(state.transfers, ym);
  const amount = existing?.so_tien ?? salaryDefault(ym);
  return `${paneHeadHTML('Chia lương')}
  <form class="entry" id="s-form" autocomplete="off" novalidate>
    <p class="small muted">${existing ? `Kỳ ${monthLabel(ym)} đã ghi lương. Ghi lại sẽ thay lượt cũ.`
    : 'Ghi lương vừa nhận và chuyển sang các tài khoản khác trong một lần. Số chia điền sẵn theo lần trước.'}</p>
    ${periodPickHTML(choices.includes(ym) ? choices : [])}
    <fieldset class="xfer-pick"><legend class="eyebrow">Lương về</legend><div class="chip-row">${accountChipsHTML('s-src', src)}</div></fieldset>
    <p class="small salary-warn" id="s-warn" hidden></p>
    ${amountFieldHTML({ id: 's-amt', value: amount, label: `Lương thực nhận kỳ ${monthLabel(ym)}` })}
    <div id="s-parts">${partsHTML()}</div>
    <p class="recon-diff" id="s-left" aria-live="polite"></p>
    <p class="small" id="s-msg" role="alert" hidden></p>
    <div class="sheet-foot"><button type="submit" class="btn btn--primary btn--lg">Ghi lương và chia</button></div>
  </form>`;
}

function showMsg(text, focus) {
  const m = $('#s-msg');
  m.textContent = text; m.hidden = !text;
  if (focus) $(focus)?.focus();
}

function submit(e) {
  e.preventDefault();
  if (!isSheetOpen()) return;
  const amount = readAmount('s-amt');
  const parts = readParts();
  const bad = others().find((name) => unreadable(partId(name)));
  if (!src) { showMsg('Chọn tài khoản nhận lương.'); return; }
  if (!amount) { showMsg('Nhập số lương thực nhận.', '#s-amt'); return; }
  if (bad) { showMsg(`Chưa đọc được số chia sang ${bad}.`, `#${partId(bad)}`); return; }
  if (splitLeft(amount, parts) < 0) { showMsg('Số chia đang nhiều hơn lương, sửa lại nhé.'); return; }
  const undo = recordSalary({ src, amount, parts, ym });
  const moved = [...parts.values()].filter((v) => v > 0).length;
  done();
  toast(`Đã ghi lương ${fmtShort(amount)} vào <b>${esc(src)}</b>${moved ? ` và chia sang ${moved} tài khoản` : ''}`, { undo });
}

export function bindSalaryPane() {
  bindAmountField('s-amt', { habits: false, onChange: refreshLeft });
  bindParts();
  refreshLeft();
  refreshWarn();
  $('#s-form').addEventListener('submit', submit);
}

function changeSource(next) {
  if (next === src) return;
  typed = new Map([...typed, ...readParts()]);
  src = next;
  $$('[data-act=s-src]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.src === src)));
  $('#s-parts').innerHTML = partsHTML();
  bindParts();
  refreshLeft();
  refreshWarn();
}

function changePeriod(next) {
  if (next === ym) return;
  sheetBody().innerHTML = salaryPaneHTML(next);
  bindSalaryPane();
  $(`[data-act=s-ym][data-ym="${next}"]`)?.focus({ preventScroll: true });
}

export function initSalaryForm(onDone) {
  done = onDone;
  onAct({
    's-src': (el) => changeSource(el.dataset.src),
    's-ym': (el) => changePeriod(el.dataset.ym),
  });
}
