import { state, accounts, balances, markPaid, fmtShort, fmtVND } from '../core.js';
import { esc, onAct } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';

let paying = null;

const totalOf = (list) => list.reduce((sum, d) => sum + d.so_tien, 0);
const accountsOf = (list) => [...new Set(list.map((d) => d.nguon).filter(Boolean))];

function finish({ nguoi, ids, all }, account = '') {
  const debts = state.debts.filter((d) => ids.includes(d.id) && !d.da_tra);
  closeSheet();
  if (!debts.length) { toast('Khoản này đã trả hoặc không còn nữa'); return; }
  const undo = markPaid(debts.map((d) => d.id), account);
  const from = (account ? [account] : accountsOf(debts)).map(esc).join(', ');
  toast(`Đã trả <b>${esc(nguoi)}</b> ${all ? 'hết ' : ''}${fmtShort(totalOf(debts))}${from ? ` từ <b>${from}</b>` : ''}`, { undo });
}

function accountButtons(planned) {
  const current = new Map(balances().map((b) => [b.nguon, b.current]));
  return accounts().map((name) => `<button type="button" class="chip" data-act="repay-from" data-src="${esc(name)}" aria-pressed="${name === planned}">
      ${esc(name)}${current.has(name) ? `<span class="chip-k">${fmtShort(current.get(name))}</span>` : ''}</button>`).join('');
}

export function payMyDebts(nguoi, debts, { all = false } = {}) {
  const request = { nguoi, all, ids: debts.map((d) => d.id) };
  if (accounts().length < 2) { finish(request, accounts()[0]); return; }
  paying = request;
  openSheet(`<div class="sheet-head"><h2 id="sheet-title">Trả ${esc(nguoi)} ${fmtVND(totalOf(debts))}</h2>
      <button class="icon-btn" type="button" data-act="close-sheet" aria-label="Đóng">${icon('close')}</button></div>
    <div class="form-grid">
      <p id="repay-q">Bạn trả bằng tài khoản nào? Chạm để ghi đã trả.</p>
      <div class="people repay-accounts" role="group" aria-labelledby="repay-q">${accountButtons(debts[0].nguon)}</div>
    </div>`, { label: `Trả nợ ${nguoi}` });
}

export function initRepay() {
  onAct({
    'repay-from': (el) => {
      if (!paying) return;
      const request = paying;
      paying = null;
      finish(request, el.dataset.src);
    },
  });
}
