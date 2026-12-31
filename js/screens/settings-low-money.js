import { fmtVND } from '../core.js';
import { undots } from './settings-sections.js';

const SMALLEST_LIKELY = 1000;

const isTooLow = (input, touchedBalances) => {
  const value = undots(input.value);
  const untouchedBalance = input.dataset.bal && !touchedBalances.has(input.dataset.bal);
  return value > 0 && value < SMALLEST_LIKELY && !untouchedBalance;
};

export function clearLowMoney(root) {
  root.querySelectorAll('.money-low').forEach((note) => note.remove());
  root.querySelectorAll('.money-in > .input[aria-invalid]').forEach((input) => {
    input.removeAttribute('aria-invalid');
    if (input.dataset.describedby !== undefined) input.setAttribute('aria-describedby', input.dataset.describedby);
    else input.removeAttribute('aria-describedby');
  });
}

export function markLowMoney(root, touchedBalances) {
  clearLowMoney(root);
  const low = [...root.querySelectorAll('.money-in > .input')].filter((input) => isTooLow(input, touchedBalances));
  low.forEach((input) => {
    const value = undots(input.value);
    const note = Object.assign(document.createElement('p'), {
      id: `${input.id}-low`, className: 'money-low small',
      textContent: `Đang là ${fmtVND(value)}. Ô này gõ đủ số, ví dụ ${fmtVND(value * 1000)}.`,
    });
    note.setAttribute('role', 'alert');
    const before = input.getAttribute('aria-describedby');
    if (before) input.dataset.describedby = before;
    input.setAttribute('aria-describedby', [before, note.id].filter(Boolean).join(' '));
    input.setAttribute('aria-invalid', 'true');
    input.closest('.set-row, .field').after(note);
    const row = input.closest('details');
    if (row) row.open = true;
  });
  low[0]?.focus();
  return low.length;
}
