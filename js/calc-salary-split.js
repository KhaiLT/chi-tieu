import { addDays } from './format.js';
import { periodOf } from './calc-pay-period.js';

export const SALARY_NOTE = 'Lương kỳ ';
export const SPLIT_NOTE = 'Chia lương kỳ ';
const EARLY_DAYS = 3;

export function salaryPeriods(today, payday) {
  const now = periodOf(today, payday);
  const next = periodOf(addDays(today, EARLY_DAYS), payday);
  return next === now ? [now] : [next, now];
}

export const isSalaryIn = (t) => !t.tu && String(t.ghi_chu || '').startsWith(SALARY_NOTE);

export const salaryIn = (transfers, ym) => transfers.find((t) => !t.tu && t.ghi_chu === SALARY_NOTE + ym) || null;

export const groupOf = (transfers, head) => (head
  ? [head, ...transfers.filter((t) => t.tu === head.den && t.ghi_chu === SPLIT_NOTE + salaryYmOf(head))] : []);

export const salaryGroup = (transfers, ym) => groupOf(transfers, salaryIn(transfers, ym));

export const salaryYmOf = (t) => (isSalaryIn(t) ? t.ghi_chu.slice(SALARY_NOTE.length) : '');

const newestFirst = (list) => [...list].sort((a, b) => String(b.tao_luc).localeCompare(String(a.tao_luc)));

export function lastSplit(transfers) {
  const last = newestFirst(transfers.filter(isSalaryIn))[0];
  if (!last) return { src: '', parts: new Map() };
  const [, ...splits] = groupOf(transfers, last);
  return { src: last.den, parts: new Map(splits.map((t) => [t.den, t.so_tien])) };
}

export function salaryRows({ src, amount, parts, ym, ngay }) {
  const row = (tu, den, so_tien, note) => ({ tu, den, so_tien: Math.round(so_tien), ghi_chu: note + ym, ngay });
  return [row('', src, amount, SALARY_NOTE),
    ...[...parts].filter(([den, v]) => den !== src && v > 0).map(([den, v]) => row(src, den, v, SPLIT_NOTE))];
}

export const splitLeft = (amount, parts) => amount - [...parts.values()].reduce((s, v) => s + (v > 0 ? v : 0), 0);

export const transferNoteText = (note = '') => String(note).replace(/^((?:Chia l|L)ương kỳ )(\d{4})-(\d{2})$/, (_, head, y, m) => `${head}tháng ${Number(m)}/${y}`);
