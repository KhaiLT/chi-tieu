import { state, accounts, writeJSON, readJSON, notify } from './store.js';
import { enqueue } from './sync.js';
import { saveSettings } from './actions.js';
import { uid, todayISO } from './format.js';
import { nowStamp } from './calc-habits.js';
import { paydayOf, withPeriodIncome, incomeFor } from './calc-pay-period.js';
import { salaryPeriods, salaryIn, salaryRows, salaryGroup, groupOf } from './calc-salary-split.js';

const SKIP_KEY = 'ct.salary-skip';

export const salaryDone = (ym) => Boolean(salaryIn(state.transfers, ym));

export const salaryPeriodChoices = () => salaryPeriods(todayISO(), paydayOf(state.settings));

export const salaryDefault = (ym) => incomeFor(state.settings, ym);

export function salaryNudge() {
  const choices = salaryPeriodChoices();
  const ym = choices[0];
  return choices.length === 1 && accounts().length >= 2 && !salaryDone(ym) && readJSON(SKIP_KEY, '') !== ym ? ym : '';
}

export function skipSalaryNudge(ym) {
  writeJSON(SKIP_KEY, ym);
  notify();
}

const swapOps = (remove, add) => [
  ...remove.map((t) => ({ op: 'delete', sheet: 'xfer', id: t.id })),
  ...add.map((row) => ({ op: 'upsert', sheet: 'xfer', row })),
];

/**
 * Ghi lại trong cùng kỳ giữ mốc tạo của lượt cũ: số dư đã đối soát sau lượt cũ đã gồm lương, không cộng lần nữa.
 * @returns {Function} hoàn tác
 */
export function recordSalary({ src, amount, parts, ym }) {
  const old = salaryGroup(state.transfers, ym).map((t) => ({ ...t }));
  const stamp = old[0]?.tao_luc || nowStamp();
  const ngay = old[0]?.ngay || todayISO();
  const rows = salaryRows({ src, amount, parts, ym, ngay }).map((r) => ({ ...r, id: uid('x'), tao_luc: stamp }));
  enqueue(swapOps(old, rows));
  const undoIncome = saveSettings({ ...state.settings, thu_nhap_ky: withPeriodIncome(state.settings, ym, amount) }, []);
  return () => {
    enqueue(swapOps(rows, old));
    undoIncome?.();
  };
}

/** @returns {{undo:Function, splits:number}|null} */
export function deleteSalary(id) {
  const old = groupOf(state.transfers, state.transfers.find((t) => t.id === id)).map((t) => ({ ...t }));
  if (!old.length) return null;
  enqueue(swapOps(old, []));
  return { undo: () => enqueue(swapOps([], old)), splits: old.length - 1 };
}
